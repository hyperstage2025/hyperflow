// 팀 허브 — 사무실 PC 한 대에서 켜 두는 팀 메신저 서버.
// 포트 4180을 사무실 네트워크에 열고, 팀원(PC 앱·휴대폰 웹앱)의 접속 표시·노크·메시지·공장 위치를 주고받는다.
// 휴대폰 웹앱(/m/)도 여기서 내려준다. 외부(현장)에서는 터널 주소(https)로 같은 서버에 들어온다.
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const dgram = require("dgram");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");
const { WebSocketServer } = require("ws");
let webpush = null;
try { webpush = require("web-push"); } catch {}
const { appDataDir, isWin, isMac } = require("./platform");

const HUB_PORT = Number(process.env.HS_HUB_PORT) || 4180;
const DISC_PORT = Number(process.env.HS_DISC_PORT) || 41799;
const MOBILE = path.join(__dirname, "mobile");
const SHARED = { "/m/chars.js": path.join(__dirname, "renderer", "chars.js"), "/m/avatars.js": path.join(__dirname, "renderer", "avatars.js") };
const AVATARS = ["sora", "jihyun", "suho", "yeojin", "worker-y", "worker-p", "worker-b", "worker-g"];
const MAX_MSG = 5000;

const FILE = () => appDataDir("hub.json");
let S = null; // 저장되는 상태
function load() {
  if (S) return S;
  try { S = JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch { S = {}; }
  S.users = S.users || {};
  S.messages = S.messages || [];
  S.subs = S.subs || {};
  S.reads = S.reads || {};
  S.work = S.work || {};
  S.board = Object.assign({ events: [], wish: [], notes: [], projects: {}, collab: {} }, S.board || {});
  S.cfg = Object.assign({ name: "HYPERSTAGE 팀", passHash: "", publicUrl: "", tunnel: "none", cfToken: "" }, S.cfg || {});
  if (!S.id) S.id = crypto.randomBytes(6).toString("hex");
  if (!S.vapid && webpush) { try { S.vapid = webpush.generateVAPIDKeys(); } catch {} }
  return S;
}
let saveT = null;
function save(now) {
  clearTimeout(saveT);
  const w = () => { try { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); fs.writeFileSync(FILE(), JSON.stringify(S)); } catch (e) { console.log("허브 저장 실패:", e.message); } };
  if (now) w(); else saveT = setTimeout(w, 400);
}
const hashPass = (p) => crypto.createHash("sha256").update("hs-team:" + String(p || "").trim()).digest("hex");
// 웹 팀 서버를 쓰는 PC: 이 PC 허브에 예전 암호가 남아 있어도, 지금 팀(웹 서버) 암호로 들어올 수 있게 한다
let altPass = () => "";
const setAltPass = (fn) => { altPass = typeof fn === "function" ? fn : () => ""; };
const sameStr = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const passOk = (p) => { p = String(p || "").trim(); if (!p) return false; const alt = String(altPass() || "").trim(); if (alt && sameStr(p, alt)) return true; return !!S.cfg.passHash && hashPass(p) === S.cfg.passHash; };
const newId = () => crypto.randomBytes(5).toString("hex");
const pubUser = (u) => ({ id: u.id, name: u.name, avatar: u.avatar, status: u.status || "online", statusText: u.statusText || "", lastSeen: u.lastSeen || 0 });

// ---------- 접속 ----------
const conns = new Map(); // ws -> { userId, device, visible }
function presence() {
  const p = {};
  for (const u of Object.values(S.users)) p[u.id] = { online: false, devices: [], status: u.status || "online", statusText: u.statusText || "", lastSeen: u.lastSeen || 0 };
  for (const c of conns.values()) {
    if (!c.userId || !p[c.userId]) continue;
    p[c.userId].online = true;
    if (!p[c.userId].devices.includes(c.device)) p[c.userId].devices.push(c.device);
  }
  return p;
}
function send(ws, obj) { try { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); } catch {} }
function toUser(id, obj, except) { for (const [ws, c] of conns) if (c.userId === id && ws !== except) send(ws, obj); }
function toAll(obj, except) { for (const [ws, c] of conns) if (c.userId && ws !== except) send(ws, obj); }
let presT = null;
function pushPresence() { clearTimeout(presT); presT = setTimeout(() => toAll({ t: "presence", presence: presence(), users: Object.values(S.users).map(pubUser) }), 80); }
const userActive = (id) => [...conns.values()].some((c) => c.userId === id && c.visible !== false);

// ---------- 메시지 ----------
const room = (a, b) => (b === "all" ? "all" : [a, b].sort().join(":"));
function unreadFor(uid) {
  const r = S.reads[uid] || {}, out = {};
  for (const m of S.messages) {
    if (m.from === uid) continue;
    const key = m.to === "all" ? "all" : m.to === uid ? m.from : null;
    if (!key) continue;
    if (m.ts > (r[key] || 0)) out[key] = (out[key] || 0) + 1;
  }
  return out;
}
function addMessage(m) {
  S.messages.push(m);
  if (S.messages.length > MAX_MSG) S.messages.splice(0, S.messages.length - MAX_MSG);
  save();
}
// 알림 서비스에 남기는 연락처: 설정값 → 팀 서버 외부 주소(https) → 휴대폰이 들어온 https 주소
function pushContact() {
  const ok = (u) => /^https:\/\//.test(u || "") && !/localhost|127\.0\.0\.1/.test(u);
  return process.env.HS_PUSH_CONTACT || S.cfg.pushContact || (ok(S.cfg.publicUrl) ? S.cfg.publicUrl : ok(S.cfg.pushOrigin) ? S.cfg.pushOrigin : "https://localhost");
}
async function notify(uid, title, body, tag) {
  if (!webpush || !S.vapid || !S.subs[uid] || !S.subs[uid].length) return;
  if (userActive(uid) && [...conns.values()].some((c) => c.userId === uid && c.device === "mobile" && c.visible)) return; // 폰을 보고 있으면 생략
  webpush.setVapidDetails(pushContact(), S.vapid.publicKey, S.vapid.privateKey);
  const payload = JSON.stringify({ title, body, tag: tag || "hs", url: "/m/" });
  const keep = [];
  for (const sub of S.subs[uid]) {
    try { await webpush.sendNotification(sub, payload, { TTL: 3600 }); keep.push(sub); }
    catch (e) { if (!(e && (e.statusCode === 404 || e.statusCode === 410))) keep.push(sub); }
  }
  S.subs[uid] = keep; save();
}

function onMessage(ws, c, raw) {
  if (String(raw) === "ping") { try { ws.send("pong"); } catch {} return; }
  let d; try { d = JSON.parse(raw); } catch { return; }
  if (d.t === "hello") {
    if (!passOk(d.pass)) return send(ws, { t: "error", code: "pass", error: "팀 암호가 맞지 않습니다." });
    const u = S.users[d.userId];
    if (!u) return send(ws, { t: "error", code: "user", error: "등록되지 않은 사용자입니다. 다시 골라 주세요." });
    c.userId = u.id; c.device = d.device === "mobile" ? "mobile" : "pc"; c.visible = true;
    u.lastSeen = Date.now(); save();
    send(ws, { t: "welcome", me: pubUser(u), users: Object.values(S.users).map(pubUser), presence: presence(), unread: unreadFor(u.id), hub: info(), pos: posAll(), work: S.work, board: boardFor(S.board, u.id) });
    pushPresence();
    return;
  }
  if (!c.userId) return;
  const me = S.users[c.userId]; if (!me) return;
  me.lastSeen = Date.now();
  switch (d.t) {
    case "ping": send(ws, { t: "pong" }); break;
    case "visible": c.visible = !!d.visible; break;
    case "pos": {
      const x = Number(d.x), y = Number(d.y);
      if (!isFinite(x) || !isFinite(y)) break;
      POS[c.userId] = { x, y, flip: !!d.flip, ts: Date.now() };
      toAll({ t: "pos", id: c.userId, x, y, flip: !!d.flip }, ws);
      break;
    }
    case "work": {
      const w = d.work || {};
      const P = {}; for (const k of ["lab", "plan", "gen", "review", "dock"]) P[k] = Math.max(0, Math.min(100, Number((w.P || {})[k]) || 0));
      const clean = { pid: String(w.pid || "").slice(0, 80), name: String(w.name || "").slice(0, 60), stage: ["lab", "plan", "gen", "review", "dock"].includes(w.stage) ? w.stage : "lab", P, total: Math.max(0, Math.min(100, Number(w.total) || 0)), busy: !!w.busy, active: !!w.active, at: Date.now() };
      if (!clean.pid) break;
      S.work[c.userId] = clean; save();
      toAll({ t: "work", id: c.userId, work: clean }, ws);
      break;
    }
    case "board:set": case "board:del": case "board:projects": {
      if (!boardApply(S.board, me.id, d, S.users)) break;
      save(); sendBoard(); break;
    }
    case "drop": { // 파일 보내기: 받는 사람의 PC 창에만 그대로 전달 (서버에는 저장하지 않음)
      if (!S.users[d.to]) break;
      const o = Object.assign({}, d, { from: c.userId });
      for (const [w, cc] of conns) if (cc.userId === d.to && cc.device === "pc" && w !== ws) send(w, o);
      break;
    }
    case "collab:put": case "collab:item": case "collab:comment": case "collab:open": case "collab:del": case "collab:root": {
      if (!collabApply(S.board, me.id, d)) break;
      save(); sendBoard(); break;
    }
    case "emo": toAll({ t: "emo", id: c.userId, emo: String(d.emo || "").slice(0, 8), to: d.to || "" }, ws); break;
    case "cheer": if (S.users[d.to]) toUser(d.to, { t: "cheer", from: c.userId }); break;
    case "typing": if (S.users[d.to]) toUser(d.to, { t: "typing", from: c.userId }); break;
    case "status": {
      me.status = ["online", "away", "field", "busy"].includes(d.status) ? d.status : "online";
      me.statusText = String(d.text || "").slice(0, 40); save(); pushPresence(); break;
    }
    case "knock": {
      const to = S.users[d.to]; if (!to || to.id === me.id) break;
      const m = { id: newId(), from: me.id, to: to.id, kind: "knock", text: "", ts: Date.now() };
      addMessage(m);
      toUser(to.id, { t: "knock", from: me.id, msg: m });
      toUser(me.id, { t: "msg", msg: m });
      notify(to.id, "🚪 똑똑!", me.name + "님이 노크했어요", "knock-" + me.id);
      break;
    }
    case "msg": {
      const text = String(d.text || "").trim().slice(0, 4000);
      if (!text) break;
      const to = d.to === "all" ? "all" : S.users[d.to] ? d.to : null;
      if (!to) break;
      const m = { id: newId(), from: me.id, to, kind: d.kind === "emo" ? "emo" : "text", text, ts: Date.now() };
      addMessage(m);
      if (to === "all") { toAll({ t: "msg", msg: m }); for (const u of Object.values(S.users)) if (u.id !== me.id) notify(u.id, "💬 " + me.name + " (전체방)", text.slice(0, 120), "all"); }
      else { toUser(to, { t: "msg", msg: m }); toUser(me.id, { t: "msg", msg: m }); notify(to, "💬 " + me.name, text.slice(0, 120), "dm-" + me.id); }
      break;
    }
    case "read": {
      const key = d.with === "all" ? "all" : d.with;
      S.reads[me.id] = S.reads[me.id] || {};
      S.reads[me.id][key] = Date.now(); save();
      if (key !== "all" && S.users[key]) toUser(key, { t: "read", by: me.id, ts: Date.now() });
      break;
    }
  }
}
// ---------- 팀 보드: 캘린더 · 알림장 · 위시 리스트 · 공개 프로젝트 (cloud/worker.js 와 같은 규칙) ----------
const bid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const str = (v, n) => String(v == null ? "" : v).slice(0, n);
const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
function boardFor(B, uid) { return { events: B.events, wish: B.wish, projects: B.projects, collab: B.collab || {}, teamRoot: B.teamRoot || "", notes: B.notes.filter((n) => n.by === uid) }; }
// ---------- 함께 작업: 팀 공개 프로젝트의 제작리스트 · 담당 · 상태 · 댓글 (hub.js 와 worker.js 가 같은 규칙) ----------
const CSTAT = ["대기", "진행 중", "검토", "완료", "보류"];
const cItem = (x) => ({ id: str(x.id, 16), name: str(x.name, 80), category: str(x.category, 30), status: str(x.status || "대기", 10), owner: str(x.owner, 30), due: str(x.due, 20), memo: str(x.memo, 300) });
function collabApply(B, uid, d) {
  if (!B.collab) B.collab = {};
  if (d.t === "collab:root") { B.teamRoot = str(d.path, 300); return true; }
  const pid = str(d.pid, 80); if (!pid) return false;
  let P = B.collab[pid];
  if (d.t === "collab:put") {
    const items = Array.isArray(d.items) ? d.items.slice(0, 400).map(cItem).filter((x) => x.id) : [];
    if (!P) { if (Object.keys(B.collab).length >= 300) return false; P = B.collab[pid] = { pid, by: uid, rev: 0, log: [], comments: [], seen: {}, at: Date.now() }; }
    // 아직 그 프로젝트 파일에 들어가지 않은 수정(rev가 더 큰 것)은 다시 얹는다
    const base = Number(d.rev) || 0;
    for (const e of P.log) if (e.rev > base) { const it = items.find((x) => x.id === e.id); if (it) Object.assign(it, e.patch); }
    Object.assign(P, { name: str(d.name, 60), mode: str(d.mode, 12), status: str(d.status, 30), due: ymd(d.due), shared: !!d.shared, items, at: Date.now(), putBy: uid });
    return true;
  }
  if (!P) return false;
  if (d.t === "collab:item") {
    const it = P.items.find((x) => x.id === d.id); if (!it) return false;
    const p = d.patch || {}, patch = {};
    if (p.status !== undefined && CSTAT.includes(p.status)) patch.status = p.status;
    for (const k of ["owner", "due", "memo"]) if (p[k] !== undefined) patch[k] = str(p[k], k === "memo" ? 300 : 30);
    if (!Object.keys(patch).length) return false;
    Object.assign(it, patch); P.rev++; P.at = Date.now();
    P.log.push({ rev: P.rev, id: it.id, patch, by: uid, at: Date.now() }); if (P.log.length > 300) P.log.shift();
    return true;
  }
  if (d.t === "collab:comment") {
    const text = str(d.text, 1000).trim(); if (!text) return false;
    P.comments.push({ id: bid(), by: uid, text, item: str(d.item, 16), at: Date.now() }); if (P.comments.length > 200) P.comments.shift();
    P.at = Date.now(); return true;
  }
  if (d.t === "collab:open") { P.seen[uid] = Date.now(); return true; }
  if (d.t === "collab:del") { delete B.collab[pid]; return true; }
  return false;
}

function boardApply(B, uid, d, users) {
  const kind = d.kind;
  if (d.t === "board:projects") {
    const list = Array.isArray(d.list) ? d.list.slice(0, 200).map((p) => ({ pid: str(p.pid, 80), name: str(p.name, 60), mode: str(p.mode, 12), status: str(p.status, 30), due: ymd(p.due), at: Number(p.at) || 0 })).filter((p) => p.pid) : [];
    B.projects[uid] = list; return true;
  }
  if (!["events", "wish", "notes"].includes(kind)) return false;
  const arr = B[kind];
  if (d.t === "board:del") {
    const i = arr.findIndex((x) => x.id === d.id); if (i < 0) return false;
    if (kind === "notes" && arr[i].by !== uid) return false;
    arr.splice(i, 1); return true;
  }
  const it = d.item || {}, old = it.id ? arr.find((x) => x.id === it.id) : null;
  if (old && kind === "notes" && old.by !== uid) return false;
  let v;
  if (kind === "events") { v = { title: str(it.title, 80), date: ymd(it.date), end: ymd(it.end), kind: ["deadline", "event", "off", "shoot"].includes(it.kind) ? it.kind : "event", pid: str(it.pid, 80), memo: str(it.memo, 400) }; if (!v.title || !v.date) return false; }
  else if (kind === "wish") { v = { text: str(it.text, 200), cat: ["물품", "메모", "할 일"].includes(it.cat) ? it.cat : "물품", done: !!it.done, qty: str(it.qty, 20) }; if (!v.text) return false; }
  else { const to = it.to === "all" ? "all" : (Array.isArray(it.to) ? it.to : [it.to]).filter((u) => users[u]); v = { to: to === "all" ? "all" : to, text: str(it.text, 2000), sendAt: Number(it.sendAt) || 0, sent: false }; if (!v.text || !v.sendAt || (v.to !== "all" && !v.to.length)) return false; }
  if (old) Object.assign(old, v, { upd: Date.now(), updBy: uid });
  else { if (arr.length > 1500) arr.shift(); arr.push(Object.assign({ id: bid(), by: uid, at: Date.now() }, v)); }
  return true;
}
function sendBoard() { for (const uid of Object.keys(S.users)) toUser(uid, { t: "board", board: boardFor(S.board, uid) }); }
// 알림장: 정한 시각이 되면 쓴 사람 이름으로 메신저에 보낸다
setInterval(() => {
  if (!S || !S.board) return;
  const due = S.board.notes.filter((n) => !n.sent && n.sendAt <= Date.now());
  if (!due.length) return;
  for (const n of due) {
    const from = S.users[n.by]; n.sent = true; n.sentAt = Date.now();
    if (!from) continue;
    const targets = n.to === "all" ? ["all"] : (Array.isArray(n.to) ? n.to : [n.to]).filter((u) => S.users[u]);
    for (const to of targets) {
      const m = { id: newId(), from: from.id, to, kind: "text", text: "📌 알림장\n" + n.text, ts: Date.now(), note: n.id };
      addMessage(m);
      if (to === "all") { toAll({ t: "msg", msg: m }); for (const u of Object.values(S.users)) if (u.id !== from.id) notify(u.id, "📌 알림장 · " + from.name, n.text.slice(0, 120), "note"); }
      else { toUser(to, { t: "msg", msg: m }); toUser(from.id, { t: "msg", msg: m }); notify(to, "📌 알림장 · " + from.name, n.text.slice(0, 120), "note-" + from.id); }
    }
  }
  S.board.notes = S.board.notes.filter((n) => !n.sent || Date.now() - n.sentAt < 14 * 864e5);
  save(); sendBoard();
}, 20000).unref();
const POS = {};
const posAll = () => { const o = {}; for (const [k, v] of Object.entries(POS)) if (Date.now() - v.ts < 10 * 60e3) o[k] = v; return o; };

// ---------- HTTP ----------
function info() { return { id: S.id, name: S.cfg.name, publicUrl: S.cfg.publicUrl || "", vapid: S.vapid ? S.vapid.publicKey : "", hasPass: !!S.cfg.passHash, avatars: AVATARS, kind: "office" }; }
function exportData() { load(); return { format: "hyperstage-team/1", exportedAt: Date.now(), name: S.cfg.name, passHash: S.cfg.passHash, users: S.users, messages: S.messages, reads: S.reads, work: S.work, board: S.board }; }
function importData(x, keepPass) {
  load();
  if (!x || x.format !== "hyperstage-team/1") throw new Error("하이퍼 팀 서버에서 내보낸 파일이 아닙니다.");
  S.users = x.users || {}; S.messages = (x.messages || []).slice(-MAX_MSG); S.reads = x.reads || {}; S.work = x.work || {}; S.subs = {}; if (x.board) S.board = Object.assign({ events: [], wish: [], notes: [], projects: {}, collab: {} }, x.board);
  if (x.name) S.cfg.name = x.name;
  if (keepPass && x.passHash) S.cfg.passHash = x.passHash;
  save(true); pushPresence();
  return { users: Object.keys(S.users).length, messages: S.messages.length };
}
function body(req) {
  return new Promise((ok, bad) => {
    let n = 0; const ch = [];
    req.on("data", (b) => { n += b.length; if (n > 1e6) { bad(new Error("too big")); req.destroy(); } else ch.push(b); });
    req.on("end", () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString("utf8")) : {}); } catch (e) { bad(e); } });
  });
}
const json = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };
const CSP = "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; style-src 'self'; script-src 'self'; manifest-src 'self'; worker-src 'self'";


// ---------- 휴대폰에서 전체 작업 화면 (/pc/) ----------
// 팀 암호로 한 번 들어오면 30일 동안 기억한다. 이 PC의 하이퍼 플로우 화면(127.0.0.1:4170)을 그대로 전달한다.
const APP_PORT = Number(process.env.HS_PORT) || 4170;
const PC_COOKIE = "hfpc";
const PC_DAYS = 30;
const tries = new Map(); // ip → [시각...] 암호 틀림 제한
function cookieOf(req, k) { const m = new RegExp("(?:^|;\\s*)" + k + "=([^;]+)").exec(req.headers.cookie || ""); return m ? decodeURIComponent(m[1]) : ""; }
function pcSession(req) {
  const t = cookieOf(req, PC_COOKIE); if (!t) return null;
  S.pc = S.pc || {};
  const x = S.pc[t]; if (!x) return null;
  if (Date.now() - x.at > PC_DAYS * 864e5) { delete S.pc[t]; save(); return null; }
  return x;
}
const ipOf = (req) => String(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
const isHttps = (req) => /https/i.test(String(req.headers["x-forwarded-proto"] || "")) || !!req.headers["cf-visitor"];
function pcLoginPage(res, msg, code) {
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HYPER FLOW</title>' +
    '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0c0e;color:#ededef;font:15px/1.5 -apple-system,"Malgun Gothic",sans-serif}form{width:min(340px,88vw);display:flex;flex-direction:column;gap:12px}' +
    'h1{font-size:20px;letter-spacing:.08em;margin:0 0 6px}h1 span{color:#e6e15a}p{color:#9a9ea7;margin:0;font-size:13px}input{font:inherit;padding:13px 14px;border-radius:11px;border:1px solid #2a2c33;background:#131417;color:#fff}button{font:inherit;font-weight:700;padding:13px;border-radius:11px;border:0;background:#fff;color:#111}.e{color:#ff8080}</style></head>' +
    '<body><form method="post" action="/pc/login"><h1>HYPER<span>FLOW</span></h1><p>사무실 PC의 하이퍼 플로우 작업 화면에 들어갑니다. 팀 암호를 넣어 주세요.</p>' +
    (msg ? '<p class="e">' + msg + "</p>" : "") +
    '<input name="pass" type="password" placeholder="팀 암호" autocomplete="current-password" autofocus required><button>들어가기</button></form></body></html>';
  res.writeHead(code || 200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" });
  res.end(html);
}
function formBody(req) {
  return new Promise((ok) => { let n = 0; const ch = []; req.on("data", (b) => { n += b.length; if (n < 4096) ch.push(b); }); req.on("end", () => ok(new URLSearchParams(Buffer.concat(ch).toString("utf8")))); });
}
// 이 PC의 하이퍼 플로우로 전달 (주소 맨 앞의 /pc 는 뗀다)
function pcProxy(req, res, pathname) {
  const u = new URL(req.url, "http://x");
  const headers = Object.assign({}, req.headers, { host: "localhost:" + APP_PORT });
  delete headers.cookie; delete headers.referer;
  if (headers.origin) headers.origin = "http://localhost:" + APP_PORT;
  const pr = http.request({ host: "127.0.0.1", port: APP_PORT, method: req.method, path: pathname + u.search, headers }, (r) => {
    const h = Object.assign({}, r.headers);
    res.writeHead(r.statusCode || 502, h);
    r.pipe(res);
  });
  pr.on("error", () => { if (!res.headersSent) { res.writeHead(502, { "content-type": "text/html; charset=utf-8" }); res.end("<meta name=viewport content='width=device-width'><p style='font:16px sans-serif;padding:24px'>사무실 PC의 하이퍼 플로우가 꺼져 있어요. PC에서 앱을 켜 주세요.</p>"); } });
  req.pipe(pr);
  res.on("close", () => pr.destroy());
}
async function pcRoute(req, res, u) {
  if (PC_PWA[u.pathname]) { const x = PC_PWA[u.pathname](); res.writeHead(200, { "content-type": x.type, "cache-control": "no-cache", "service-worker-allowed": "/pc/" }); return res.end(x.body); }
  if (u.pathname === "/pc/login" && req.method === "POST") {
    if (!S.cfg.passHash && !String(altPass() || "").trim()) return pcLoginPage(res, "PC 앱에서 팀 서버 암호를 먼저 정해 주세요.", 403);
    const ip = ipOf(req), now = Date.now(), list = (tries.get(ip) || []).filter((t) => now - t < 60000);
    if (list.length >= 6) return pcLoginPage(res, "암호를 여러 번 틀렸어요. 1분 뒤에 다시 해 주세요.", 429);
    const f = await formBody(req);
    if (!passOk(f.get("pass"))) { list.push(now); tries.set(ip, list); return pcLoginPage(res, "팀 암호가 맞지 않습니다.", 403); }
    const t = crypto.randomBytes(24).toString("hex");
    S.pc = S.pc || {}; S.pc[t] = { at: now, ua: String(req.headers["user-agent"] || "").slice(0, 120), ip };
    const keys = Object.keys(S.pc); if (keys.length > 60) for (const k of keys.sort((a, b) => S.pc[a].at - S.pc[b].at).slice(0, keys.length - 60)) delete S.pc[k];
    save(true);
    res.writeHead(302, { location: "/pc/", "set-cookie": PC_COOKIE + "=" + t + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + PC_DAYS * 86400 + (isHttps(req) ? "; Secure" : ""), "cache-control": "no-store" });
    return res.end();
  }
  if (u.pathname === "/pc/logout") {
    const t = cookieOf(req, PC_COOKIE); if (t && S.pc) { delete S.pc[t]; save(true); }
    res.writeHead(302, { location: "/pc/", "set-cookie": PC_COOKIE + "=; Path=/; Max-Age=0" }); return res.end();
  }
  if (!pcSession(req)) {
    if (u.pathname.startsWith("/pc")) return pcLoginPage(res);
    return json(res, 401, { ok: false, error: "다시 로그인해 주세요. (팀 암호)" });
  }
  // 다른 사이트에서 몰래 보내는 요청 막기
  if (req.method === "POST" && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { ok: false, error: "forbidden" });
  if (u.pathname === "/pc") { res.writeHead(302, { location: "/pc/" }); return res.end(); }
  // 알림 켜기: 이 휴대폰(로그인)의 푸시 구독 저장
  if (u.pathname === "/pc/push-key") return json(res, 200, { key: webpush && S.vapid ? S.vapid.publicKey : "", https: isHttps(req) });
  if (u.pathname === "/pc/push" && req.method === "POST") {
    const d = await body(req).catch(() => ({}));
    if (!d.sub || !d.sub.endpoint) return json(res, 400, { error: "잘못된 요청" });
    const tok = cookieOf(req, PC_COOKIE);
    S.pcSubs = S.pcSubs || {};
    const arr = (S.pcSubs[tok] = (S.pcSubs[tok] || []).filter((x) => x.endpoint !== d.sub.endpoint)); arr.push(d.sub);
    if (isHttps(req) && req.headers.host) S.cfg.pushOrigin = "https://" + req.headers.host;
    save(true);
    return json(res, 200, { ok: true });
  }
  if (u.pathname === "/pc/push-test" && req.method === "POST") { await pcPush({ title: "하이퍼 플로우", body: "알림이 잘 와요! 생성이 끝나거나 승인이 필요하면 여기로 알려 드려요.", tag: "test" }); return json(res, 200, { ok: true }); }
  return pcProxy(req, res, u.pathname.startsWith("/pc/") ? u.pathname.slice(3) : u.pathname);
}
// 홈 화면 앱(웹앱): 매니페스트·서비스 워커·아이콘은 로그인 없이 내려준다 (내용 없음)
const PC_PWA = {
  "/pc/manifest.webmanifest": () => ({ type: "application/manifest+json", body: JSON.stringify({ name: "하이퍼 플로우", short_name: "하이퍼 플로우", description: "HYPERSTAGE 작업 화면", start_url: "/pc/", scope: "/pc/", display: "standalone", background_color: "#0b0c0e", theme_color: "#0b0c0e", lang: "ko", icons: [{ src: "/m/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" }, { src: "/m/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }] }) }),
  "/pc/sw.js": () => ({ type: "text/javascript; charset=utf-8", body: [
    "// 하이퍼 플로우 작업 화면 — 푸시 알림만 (화면은 항상 PC에서 새로 받는다)",
    "self.addEventListener('install', () => self.skipWaiting());",
    "self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));",
    "self.addEventListener('push', (e) => { let d = {}; try { d = e.data.json(); } catch { d = { title: '하이퍼 플로우', body: e.data ? e.data.text() : '' }; }",
    "  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => { if (list.some((c) => c.visibilityState === 'visible' && c.url.includes('/pc/'))) return;",
    "    return self.registration.showNotification(d.title || '하이퍼 플로우', { body: d.body || '', tag: d.tag || 'hf', icon: '/m/icon-192.png', badge: '/m/icon-192.png', data: { url: d.url || '/pc/' }, vibrate: [80, 60, 80] }); })); });",
    "self.addEventListener('notificationclick', (e) => { e.notification.close(); const url = (e.notification.data && e.notification.data.url) || '/pc/';",
    "  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => { for (const c of list) if (c.url.includes('/pc/') && 'focus' in c) return c.focus(); return self.clients.openWindow(url); })); });",
  ].join("\n") }),
};
// 이 PC의 작업 알림(생성 완료·승인 요청·팀 보고)을 로그인한 휴대폰들로
async function pcPush(n) {
  if (!webpush || !S || !S.vapid || !S.pcSubs) return;
  webpush.setVapidDetails(pushContact(), S.vapid.publicKey, S.vapid.privateKey);
  const payload = JSON.stringify({ title: n.title || "하이퍼 플로우", body: n.body || "", tag: n.tag || "hf", url: "/pc/" });
  let changed = false;
  for (const [tok, subs] of Object.entries(S.pcSubs)) {
    if (!S.pc || !S.pc[tok]) { delete S.pcSubs[tok]; changed = true; continue; } // 로그아웃·암호 바뀜
    const keep = [];
    for (const sub of subs) { try { await webpush.sendNotification(sub, payload, { TTL: 3600 }); keep.push(sub); } catch (e) { if (!(e && (e.statusCode === 404 || e.statusCode === 410))) keep.push(sub); else changed = true; } }
    S.pcSubs[tok] = keep;
  }
  if (changed) save();
}
process.on("hs-notify", (n) => { if (n && n.kind !== "chat") pcPush(n).catch(() => {}); });
const PC_PATHS = /^\/(pc(\/|$)|api\/(?!hub\/)|file$|events$|upload$)/;

async function route(req, res) {
  const u = new URL(req.url, "http://x");
  try {
    if (u.pathname === "/" ) { res.writeHead(302, { location: "/m/" }); return res.end(); }
    if (u.pathname.startsWith("/m")) {
      let rel = u.pathname === "/m" || u.pathname === "/m/" ? "index.html" : u.pathname.slice(3);
      const file = SHARED[u.pathname] || path.join(MOBILE, path.normalize(rel).replace(/^(\.\.[/\\])+/, ""));
      if (!file.startsWith(MOBILE) && !SHARED[u.pathname]) return json(res, 404, { error: "없음" });
      if (!fs.existsSync(file)) return json(res, 404, { error: "없음" });
      const head = { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache", "content-security-policy": CSP };
      if (rel === "sw.js") head["service-worker-allowed"] = "/m/";
      res.writeHead(200, head);
      return fs.createReadStream(file).pipe(res);
    }
    if (PC_PATHS.test(u.pathname)) return pcRoute(req, res, u);
    if (u.pathname === "/api/hub/info") return json(res, 200, info());
    if (req.method !== "POST" || !u.pathname.startsWith("/api/hub/")) return json(res, 404, { error: "없음" });
    const d = await body(req);
    if (u.pathname === "/api/hub/setup") {
      if (S.cfg.passHash) return json(res, 400, { error: "이미 팀 암호가 정해져 있습니다." });
      if (String(d.pass || "").trim().length < 4) return json(res, 400, { error: "팀 암호는 4자 이상으로 정해 주세요." });
      S.cfg.passHash = hashPass(d.pass); if (d.name) S.cfg.name = String(d.name).slice(0, 30); save(true);
      return json(res, 200, { ok: true, info: info() });
    }
    if (!passOk(d.pass)) return json(res, 403, { error: "팀 암호가 맞지 않습니다." });
    const op = u.pathname.slice(9);
    if (op === "export") return json(res, 200, exportData());
    if (op === "import") { try { return json(res, 200, Object.assign({ ok: true }, importData(d.data, d.keepPass))); } catch (e) { return json(res, 400, { error: e.message }); } }
    if (op === "configure") { if (d.name) S.cfg.name = String(d.name).trim().slice(0, 30); if (d.newPass) { S.cfg.passHash = hashPass(d.newPass); S.pc = {}; } save(true); return json(res, 200, { ok: true, info: info() }); }
    if (op === "removeUser") { removeUser(d.id); return json(res, 200, { ok: true }); }
    if (op === "users") return json(res, 200, { users: Object.values(S.users).map(pubUser), presence: presence() });
    if (op === "join") {
      const name = String(d.name || "").trim().slice(0, 20);
      if (!name) return json(res, 400, { error: "이름을 입력하세요." });
      if (Object.values(S.users).some((x) => x.name === name)) return json(res, 400, { error: "같은 이름이 이미 있습니다. 목록에서 골라 주세요." });
      const user = { id: newId(), name, avatar: AVATARS.includes(d.avatar) ? d.avatar : "worker-y", createdAt: Date.now(), status: "online" };
      S.users[user.id] = user; save(true); pushPresence();
      return json(res, 200, { user: pubUser(user) });
    }
    if (op === "profile") {
      const user = S.users[d.userId]; if (!user) return json(res, 404, { error: "사용자를 찾을 수 없습니다." });
      if (d.name) user.name = String(d.name).trim().slice(0, 20) || user.name;
      if (AVATARS.includes(d.avatar)) user.avatar = d.avatar;
      save(); pushPresence();
      return json(res, 200, { user: pubUser(user) });
    }
    if (op === "history") {
      const me = d.me, w = d.with;
      if (!S.users[me]) return json(res, 404, { error: "사용자를 찾을 수 없습니다." });
      const before = Number(d.before) || Infinity;
      const list = S.messages.filter((m) => m.ts < before && (w === "all" ? m.to === "all" : (m.from === me && m.to === w) || (m.from === w && m.to === me)));
      const rd = w !== "all" && S.reads[w] ? S.reads[w][me] || 0 : 0;
      return json(res, 200, { messages: list.slice(-80), peerRead: rd });
    }
    if (op === "push") {
      if (!S.users[d.userId] || !d.sub || !d.sub.endpoint) return json(res, 400, { error: "잘못된 요청" });
      const arr = (S.subs[d.userId] = (S.subs[d.userId] || []).filter((s) => s.endpoint !== d.sub.endpoint));
      arr.push(d.sub); save();
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: "없음" });
  } catch (e) { return json(res, 500, { error: String(e.message || e) }); }
}

// ---------- 사무실 네트워크에서 자동으로 찾기 (UDP 방송) ----------
function lanAddrs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === "IPv4" && !a.internal) out.push(a.address);
  return out;
}
let disc = null, discT = null;
function startDiscovery() {
  try {
    disc = dgram.createSocket({ type: "udp4", reuseAddr: true });
    disc.on("error", () => {});
    disc.bind(0, () => {
      try { disc.setBroadcast(true); } catch {}
      const beat = () => {
        const msg = Buffer.from(JSON.stringify({ hs: "hub", id: S.id, name: S.cfg.name, port: HUB_PORT, addrs: lanAddrs() }));
        disc.send(msg, DISC_PORT, "255.255.255.255", () => {});
      };
      beat(); discT = setInterval(beat, 3000);
    });
  } catch {}
}

// ---------- 외부 연결(터널) ----------
let tun = null;
function findExe(names, extra) {
  for (const p of extra) if (p && fs.existsSync(p)) return p;
  const r = spawnSync(isWin ? "where" : "which", [names], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : "";
}
function tailscaleExe() { return findExe("tailscale", isWin ? ["C:\\Program Files\\Tailscale\\tailscale.exe"] : isMac ? ["/Applications/Tailscale.app/Contents/MacOS/Tailscale", "/usr/local/bin/tailscale", "/opt/homebrew/bin/tailscale"] : []); }
const CF_LOCAL = () => appDataDir("bin", isWin ? "cloudflared.exe" : "cloudflared");
function cloudflaredExe() { return findExe("cloudflared", [CF_LOCAL()].concat(isWin ? ["C:\\Program Files (x86)\\cloudflared\\cloudflared.exe", "C:\\Program Files\\cloudflared\\cloudflared.exe"] : ["/opt/homebrew/bin/cloudflared", "/usr/local/bin/cloudflared"])); }
// cloudflared(클라우드플레어 공식 터널 프로그램)가 없으면 공식 배포 파일을 앱 폴더에 받아 둔다
async function ensureCloudflared() {
  const have = cloudflaredExe(); if (have) return have;
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  const name = isWin ? "cloudflared-windows-" + arch + ".exe" : isMac ? "cloudflared-darwin-" + arch + ".tgz" : "cloudflared-linux-" + arch;
  const r = await fetch("https://github.com/cloudflare/cloudflared/releases/latest/download/" + name, { signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error("터널 프로그램을 받지 못했습니다 (" + r.status + ")");
  const buf = Buffer.from(await r.arrayBuffer()), out = CF_LOCAL();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (name.endsWith(".tgz")) { const tgz = out + ".tgz"; fs.writeFileSync(tgz, buf); spawnSync("tar", ["-xzf", tgz, "-C", path.dirname(out)]); try { fs.unlinkSync(tgz); } catch {} }
  else fs.writeFileSync(out, buf);
  if (!isWin) try { fs.chmodSync(out, 0o755); } catch {}
  return fs.existsSync(out) ? out : "";
}
let quickUrl = "", tunnelErr = "";
async function startTunnel() {
  stopTunnel();
  const kind = S.cfg.tunnel;
  if (kind === "tailscale") {
    const exe = tailscaleExe(); if (!exe) return { ok: false, error: "Tailscale이 설치되어 있지 않습니다." };
    const r = spawnSync(exe, ["funnel", "--bg", String(HUB_PORT)], { encoding: "utf8", timeout: 20000 });
    if (r.status !== 0) return { ok: false, error: (r.stderr || r.stdout || "Tailscale Funnel을 켜지 못했습니다.").trim().slice(0, 300) };
    const st = spawnSync(exe, ["status", "--json"], { encoding: "utf8", timeout: 10000 });
    try { const dns = JSON.parse(st.stdout).Self.DNSName.replace(/\.$/, ""); S.cfg.publicUrl = "https://" + dns; save(); } catch {}
    return { ok: true, url: S.cfg.publicUrl };
  }
  if (kind === "cloudflared") {
    let exe = cloudflaredExe();
    if (!exe) { try { exe = await ensureCloudflared(); } catch (e) { return { ok: false, error: e.message }; } }
    if (!exe) return { ok: false, error: "터널 프로그램(cloudflared)을 준비하지 못했습니다." };
    // 내 도메인을 연결한 터널(토큰 + 외부 주소)이면 그걸로, 아니면 계정 없이 바로 쓰는 임시 https 주소
    if (S.cfg.cfToken && S.cfg.publicUrl && !/trycloudflare\.com/.test(S.cfg.publicUrl)) {
      tun = spawn(exe, ["tunnel", "--no-autoupdate", "run", "--token", S.cfg.cfToken], { stdio: "ignore", windowsHide: true });
      tun.on("exit", () => { tun = null; });
      announce(S.cfg.publicUrl);
      return { ok: true, url: S.cfg.publicUrl };
    }
    return new Promise((ok) => {
      // 사용자 폴더의 cloudflared 설정(이름 있는 터널용)이 임시 주소를 막지 않도록 빈 설정 파일을 쓴다
      const emptyCfg = appDataDir("bin", "quick-tunnel.yml"); try { fs.writeFileSync(emptyCfg, "{}\n"); } catch {}
      const logF = appDataDir("bin", "tunnel.log"); try { fs.writeFileSync(logF, new Date().toISOString() + " start\n"); } catch {}
      let p;
      try { p = spawn(exe, ["tunnel", "--no-autoupdate", "--config", emptyCfg, "--url", "http://127.0.0.1:" + HUB_PORT], { windowsHide: true }); }
      catch (e) { tunnelErr = e.message; return ok({ ok: false, error: e.message }); }
      tun = p; let done = false; tunnelErr = "";
      p.on("error", (e) => { tunnelErr = e.message; try { fs.appendFileSync(logF, "spawn error: " + e.message + "\n"); } catch {} });
      const scan = (b) => { try { fs.appendFileSync(logF, String(b)); } catch {} const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(b)); if (m && !done) { done = true; quickUrl = m[0]; S.cfg.publicUrl = m[0]; save(true); announce(m[0]); ok({ ok: true, url: m[0] }); } };
      p.stdout.on("data", scan); p.stderr.on("data", scan);
      p.on("exit", (code) => { try { fs.appendFileSync(logF, "exit " + code + "\n"); } catch {} if (!done) tunnelErr = "터널 프로그램이 종료됨 (코드 " + code + ")"; if (tun === p) tun = null; if (!done) { done = true; ok({ ok: false, error: "임시 외부 주소를 만들지 못했습니다." }); } else setTimeout(() => { if (server && !tun) startTunnel().catch(() => {}); }, 15000); });
      setTimeout(() => { if (!done) { done = true; ok({ ok: false, error: "외부 주소를 기다리다 시간이 지났습니다." }); } }, 60000);
    });
  }
  return { ok: true, url: S.cfg.publicUrl };
}
// 외부 주소가 생기거나 바뀌면 알린다 (웹 팀 서버의 고정 입구가 이 주소로 보내 준다)
function announce(url) { try { process.emit("hs-hub-url", url); } catch {} }
function stopTunnel() { if (tun) { try { tun.kill(); } catch {} tun = null; } }

// ---------- 시작/정지 ----------
let server = null, wss = null, pingT = null;
function start() {
  if (server) return Promise.resolve(status());
  load();
  return new Promise((ok, bad) => {
    server = http.createServer(route);
    wss = new WebSocketServer({ server, path: "/ws", maxPayload: 256 * 1024 });
    wss.on("connection", (ws) => {
      const c = { userId: null, device: "pc", alive: true };
      conns.set(ws, c);
      ws.on("pong", () => (c.alive = true));
      ws.on("message", (raw) => onMessage(ws, c, raw));
      ws.on("close", () => {
        conns.delete(ws);
        if (c.userId && S.users[c.userId]) {
          S.users[c.userId].lastSeen = Date.now();
          const still = [...conns.values()].some((x) => x.userId === c.userId && x.device === "pc");
          if (!still && S.work[c.userId] && S.work[c.userId].active) { S.work[c.userId] = Object.assign({}, S.work[c.userId], { active: false, busy: false }); toAll({ t: "work", id: c.userId, work: S.work[c.userId] }); }
          save();
        }
        pushPresence();
      });
      ws.on("error", () => {});
    });
    pingT = setInterval(() => { for (const [ws, c] of conns) { if (!c.alive) { try { ws.terminate(); } catch {} continue; } c.alive = false; try { ws.ping(); } catch {} } }, 25000);
    server.once("error", (e) => { server = null; bad(new Error(e.code === "EADDRINUSE" ? HUB_PORT + " 포트를 다른 프로그램이 쓰고 있습니다." : e.message)); });
    server.listen(HUB_PORT, "0.0.0.0", () => { startDiscovery(); startTunnel().catch(() => {}); ok(status()); });
  });
}
function stop() {
  clearInterval(pingT); clearInterval(discT);
  try { disc && disc.close(); } catch {} disc = null;
  stopTunnel();
  if (wss) { for (const ws of conns.keys()) try { ws.close(); } catch {} wss.close(); wss = null; }
  if (server) { server.close(); server = null; }
  conns.clear(); save(true);
}
function status() {
  load();
  return {
    running: !!server, port: HUB_PORT, name: S.cfg.name, hasPass: !!S.cfg.passHash, publicUrl: S.cfg.publicUrl, tunnel: S.cfg.tunnel, hasCfToken: !!S.cfg.cfToken,
    lan: lanAddrs().map((a) => "http://" + a + ":" + HUB_PORT), users: Object.keys(S.users).length, pcSessions: Object.keys(S.pc || {}).length,
    online: new Set([...conns.values()].filter((c) => c.userId).map((c) => c.userId)).size,
    tools: { tailscale: !!tailscaleExe(), cloudflared: !!cloudflaredExe() }, push: !!(webpush && S.vapid), tunnelErr, tunnelOn: !!tun,
  };
}
function configure(p) {
  load();
  if (p.name !== undefined) S.cfg.name = String(p.name).trim().slice(0, 30) || S.cfg.name;
  if (p.pass) { S.cfg.passHash = hashPass(p.pass); S.pc = {}; }
  if (p.publicUrl !== undefined) S.cfg.publicUrl = String(p.publicUrl).trim().replace(/\/+$/, "");
  if (p.tunnel !== undefined) S.cfg.tunnel = ["none", "tailscale", "cloudflared"].includes(p.tunnel) ? p.tunnel : "none";
  if (p.cfToken) S.cfg.cfToken = String(p.cfToken).trim();
  save(true);
  if (server && (p.tunnel !== undefined || p.cfToken)) return startTunnel().then(() => status());
  return Promise.resolve(status());
}
function removeUser(id) { load(); delete S.users[id]; delete S.subs[id]; delete S.work[id]; save(true); pushPresence(); return status(); }
function listUsers() { load(); return Object.values(S.users).map(pubUser); }

module.exports = { setAltPass, start, stop, status, configure, removeUser, listUsers, exportData, importData, HUB_PORT, DISC_PORT, AVATARS };

if (require.main === module) {
  // 단독 실행: node src/hub.js [팀암호]
  load(); if (process.argv[2]) configure({ pass: process.argv[2] });
  start().then((s) => console.log("팀 허브 시작:", s.lan.join(", ")), (e) => { console.error(e.message); process.exit(1); });
}
