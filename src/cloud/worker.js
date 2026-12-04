// 하이퍼 팀 서버 — Cloudflare Workers + Durable Objects 버전.
// 사무실 PC 허브(src/hub.js)와 같은 주소·같은 메시지 형식을 쓴다. 그래서 앱·휴대폰은 주소만 바꾸면 되고,
// 내보내기/가져오기로 팀원·대화 기록을 서로 옮길 수 있다.
import { DurableObject } from "cloudflare:workers";
import { makeVapid, sendPush } from "./webpush-lite.js";
import ASSETS from "./assets.gen.js";

const AVATARS = ["sora", "jihyun", "suho", "yeojin", "worker-y", "worker-p", "worker-b", "worker-g"];
const STAGES = ["lab", "plan", "gen", "review", "dock"];
const MAX_MSG = 20000;
const CSP = "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; style-src 'self'; script-src 'self'; manifest-src 'self'; worker-src 'self'";
const json = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" } });
const rid = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => b.toString(16).padStart(2, "0")).join("");
async function sha(s) { const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
const b64e = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
// ---------- 팀 보드: 캘린더 · 알림장 · 위시 리스트 · 공개 프로젝트 (hub.js 와 같은 규칙) ----------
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
// 작업 화면이 쓰는 주소 (사무실 PC로 그대로 전달)
const PC_ROOT = /^\/(pc(\/|$)|file$|events$|upload$|hf-version\.js$)/;
const hashPass = (p) => sha("hs-team:" + String(p || "").trim());

function asset(pathname) {
  let rel = pathname === "/m" || pathname === "/m/" ? "index.html" : pathname.slice(3);
  const a = ASSETS[rel];
  if (!a) return new Response("없음", { status: 404 });
  const body = a.b64 ? Uint8Array.from(atob(a.body), (c) => c.charCodeAt(0)) : a.body;
  const h = { "content-type": a.type, "cache-control": "no-cache", "content-security-policy": CSP };
  if (rel === "sw.js") h["service-worker-allowed"] = "/m/";
  return new Response(body, { headers: h });
}

const WORKER_VER = 6; // 앱(teamclient.js)의 WORKER_VER과 같게
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST", "access-control-allow-headers": "content-type" } });
    if (url.pathname === "/") return Response.redirect(url.origin + "/m/", 302);
    if (url.pathname === "/m" || url.pathname.startsWith("/m/")) return asset(url.pathname);
    if (url.pathname === "/ws" || url.pathname === "/pc-relay" || url.pathname.startsWith("/api/") || PC_ROOT.test(url.pathname) || url.pathname === "/pc" || url.pathname.startsWith("/pc/")) return env.HUB.get(env.HUB.idFromName("team")).fetch(req);
    return new Response("없음", { status: 404 });
  },
};

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx; this.env = env; this.pos = {};
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS msg (id TEXT PRIMARY KEY, ts INTEGER, sender TEXT, target TEXT, kind TEXT, text TEXT)");
      ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS msg_ts ON msg(ts)");
      const m = await ctx.storage.get(["users", "subs", "reads", "work", "board", "cfg", "vapid", "id"]);
      this.S = {
        users: m.get("users") || {}, subs: m.get("subs") || {}, reads: m.get("reads") || {}, work: m.get("work") || {}, board: Object.assign({ events: [], wish: [], notes: [], projects: {}, collab: {} }, m.get("board") || {}),
        cfg: Object.assign({ name: "HYPERSTAGE 팀", passHash: "", publicUrl: "" }, m.get("cfg") || {}),
        vapid: m.get("vapid") || null, id: m.get("id") || rid(),
      };
      if (!m.get("id")) await ctx.storage.put("id", this.S.id);
      if (!this.S.vapid) { this.S.vapid = await makeVapid(); await ctx.storage.put("vapid", this.S.vapid); }
    });
  }
  save(...keys) { const o = {}; for (const k of keys) o[k] = this.S[k]; return this.ctx.storage.put(o); }
  pub(u) { return { id: u.id, name: u.name, avatar: u.avatar, status: u.status || "online", statusText: u.statusText || "", lastSeen: u.lastSeen || 0 }; }
  info(origin) { return { id: this.S.id, name: this.S.cfg.name, publicUrl: this.S.cfg.publicUrl || origin || "", vapid: this.S.vapid ? this.S.vapid.publicKey : "", hasPass: !!this.S.cfg.passHash, avatars: AVATARS, kind: "cloud" }; }
  async passOk(p) { return !!this.S.cfg.passHash && (await hashPass(p)) === this.S.cfg.passHash; }
  socks() { return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1).map((ws) => ({ ws, c: ws.deserializeAttachment() || {} })); }
  presence() {
    const p = {};
    for (const u of Object.values(this.S.users)) p[u.id] = { online: false, devices: [], status: u.status || "online", statusText: u.statusText || "", lastSeen: u.lastSeen || 0 };
    for (const { c } of this.socks()) { if (!c.userId || !p[c.userId]) continue; p[c.userId].online = true; if (!p[c.userId].devices.includes(c.device)) p[c.userId].devices.push(c.device); }
    return p;
  }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch {} }
  toUser(id, o, except) { for (const { ws, c } of this.socks()) if (c.userId === id && ws !== except) this.send(ws, o); }
  toAll(o, except) { for (const { ws, c } of this.socks()) if (c.userId && ws !== except) this.send(ws, o); }
  pushPresence() { this.toAll({ t: "presence", presence: this.presence(), users: Object.values(this.S.users).map((u) => this.pub(u)) }); }
  addMsg(m) {
    this.ctx.storage.sql.exec("INSERT INTO msg (id, ts, sender, target, kind, text) VALUES (?, ?, ?, ?, ?, ?)", m.id, m.ts, m.from, m.to, m.kind, m.text);
    const n = this.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM msg").one().n;
    if (n > MAX_MSG) this.ctx.storage.sql.exec("DELETE FROM msg WHERE id IN (SELECT id FROM msg ORDER BY ts ASC LIMIT ?)", n - MAX_MSG);
  }
  rows(cur) { return [...cur].map((r) => ({ id: r.id, ts: r.ts, from: r.sender, to: r.target, kind: r.kind, text: r.text })); }
  unreadFor(uid) {
    const r = this.S.reads[uid] || {}, out = {};
    const since = Math.min(...Object.values(r).concat([Date.now() - 30 * 864e5]));
    for (const m of this.rows(this.ctx.storage.sql.exec("SELECT * FROM msg WHERE ts > ? AND sender != ? AND (target = 'all' OR target = ?)", since, uid, uid))) {
      const key = m.to === "all" ? "all" : m.from;
      if (m.ts > (r[key] || 0)) out[key] = (out[key] || 0) + 1;
    }
    return out;
  }
  async notify(uid, title, body, tag) {
    const subs = this.S.subs[uid]; if (!subs || !subs.length) return;
    if (this.socks().some(({ c }) => c.userId === uid && c.device === "mobile" && c.visible)) return;
    const keep = [];
    for (const sub of subs) {
      try { const st = await sendPush(sub, JSON.stringify({ title, body, tag: tag || "hs", url: "/m/" }), this.S.vapid, "mailto:hyperstage2025@gmail.com", 3600); if (st !== 404 && st !== 410) keep.push(sub); }
      catch { keep.push(sub); }
    }
    this.S.subs[uid] = keep; await this.save("subs");
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/ws") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ userId: null, device: "pc", visible: true });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    // 사무실 PC가 바깥으로 여는 연결 (터널 없이 이 연결로 작업 화면을 주고받는다)
    if (url.pathname === "/pc-relay") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ relayPending: true });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    // 고정 입구: 사무실 PC의 작업 화면 (PC 연결이 있으면 그걸로, 없으면 PC의 외부 주소로 보낸다)
    if ((url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/hub/")) || (PC_ROOT.test(url.pathname) && !url.pathname.startsWith("/pc"))) {
      const relay = this.socks().find((x) => x.c.relay);
      if (relay) return this.viaRelay(relay.ws, req, url);
      return json({ ok: false, error: "사무실 PC가 연결되어 있지 않아요." }, 503);
    }
    if (url.pathname === "/pc" || url.pathname.startsWith("/pc/")) {
      const relay = this.socks().find((x) => x.c.relay);
      if (relay) return this.viaRelay(relay.ws, req, url);
      const to = this.S.cfg.pcUrl, fresh = to && Date.now() - (this.S.cfg.pcAt || 0) < 30 * 864e5;
      if (fresh) return Response.redirect(to.replace(/\/+$/, "") + (url.pathname === "/pc" ? "/pc/" : url.pathname) + url.search, 302);
      return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0c0e;color:#ededef;font:15px/1.6 sans-serif;padding:24px"><div><h2 style="letter-spacing:.06em">HYPER<span style="color:#e6e15a">FLOW</span></h2><p>사무실 PC의 하이퍼 플로우가 아직 외부 주소를 알려 주지 않았어요.</p><p style="color:#9a9ea7">사무실 PC에서 하이퍼 플로우가 켜져 있고, 설정 → 이 PC를 팀 서버로 쓰기가 켜져 있어야 해요. 켜지면 1분 안에 이 주소로 들어올 수 있어요.</p></div></body>', { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    const op = url.pathname.slice(9);
    if (op === "info") return json(this.info(url.origin));
    if (req.method !== "POST") return json({ error: "없음" }, 404);
    let d = {}; try { d = await req.json(); } catch {}
    // 처음 한 번: 팀 암호 정하기 (암호가 아직 없을 때만)
    if (op === "setup") {
      if (this.S.cfg.passHash) return json({ error: "이미 팀 암호가 정해져 있습니다." }, 400);
      const p = String(d.pass || "").trim(); if (p.length < 4) return json({ error: "팀 암호는 4자 이상으로 정해 주세요." }, 400);
      this.S.cfg.passHash = await hashPass(p); if (d.name) this.S.cfg.name = String(d.name).slice(0, 30);
      this.S.cfg.publicUrl = url.origin; await this.save("cfg");
      return json({ ok: true, info: this.info(url.origin) });
    }
    if (!(await this.passOk(d.pass))) return json({ error: "팀 암호가 맞지 않습니다." }, 403);
    if (op === "pcurl") { const u = String(d.url || ""); if (!/^https:\/\//.test(u)) return json({ error: "https 주소가 아닙니다." }, 400); this.S.cfg.pcUrl = u.replace(/\/+$/, ""); this.S.cfg.pcAt = Date.now(); await this.save("cfg"); return json({ ok: true }); }
    if (op === "users") return json({ users: Object.values(this.S.users).map((u) => this.pub(u)), presence: this.presence() });
    if (op === "join") {
      const name = String(d.name || "").trim().slice(0, 20);
      if (!name) return json({ error: "이름을 입력하세요." }, 400);
      if (Object.values(this.S.users).some((x) => x.name === name)) return json({ error: "같은 이름이 이미 있습니다. 목록에서 골라 주세요." }, 400);
      const user = { id: rid(), name, avatar: AVATARS.includes(d.avatar) ? d.avatar : "worker-y", createdAt: Date.now(), status: "online" };
      this.S.users[user.id] = user; await this.save("users"); this.pushPresence();
      return json({ user: this.pub(user) });
    }
    if (op === "profile") {
      const user = this.S.users[d.userId]; if (!user) return json({ error: "사용자를 찾을 수 없습니다." }, 404);
      if (d.name) user.name = String(d.name).trim().slice(0, 20) || user.name;
      if (AVATARS.includes(d.avatar)) user.avatar = d.avatar;
      await this.save("users"); this.pushPresence(); return json({ user: this.pub(user) });
    }
    if (op === "history") {
      if (!this.S.users[d.me]) return json({ error: "사용자를 찾을 수 없습니다." }, 404);
      const before = Number(d.before) || 8.64e15, w = d.with, me = d.me;
      const cur = w === "all"
        ? this.ctx.storage.sql.exec("SELECT * FROM msg WHERE ts < ? AND target = 'all' ORDER BY ts DESC LIMIT 80", before)
        : this.ctx.storage.sql.exec("SELECT * FROM msg WHERE ts < ? AND ((sender = ? AND target = ?) OR (sender = ? AND target = ?)) ORDER BY ts DESC LIMIT 80", before, me, w, w, me);
      const rd = w !== "all" && this.S.reads[w] ? this.S.reads[w][me] || 0 : 0;
      return json({ messages: this.rows(cur).reverse(), peerRead: rd });
    }
    if (op === "push") {
      if (!this.S.users[d.userId] || !d.sub || !d.sub.endpoint) return json({ error: "잘못된 요청" }, 400);
      const arr = (this.S.subs[d.userId] = (this.S.subs[d.userId] || []).filter((s) => s.endpoint !== d.sub.endpoint));
      arr.push(d.sub); await this.save("subs"); return json({ ok: true });
    }
    if (op === "configure") {
      if (d.name) this.S.cfg.name = String(d.name).trim().slice(0, 30);
      if (d.newPass) { if (String(d.newPass).trim().length < 4) return json({ error: "팀 암호는 4자 이상" }, 400); this.S.cfg.passHash = await hashPass(d.newPass); }
      await this.save("cfg"); return json({ ok: true, info: this.info(url.origin) });
    }
    if (op === "removeUser") { delete this.S.users[d.id]; delete this.S.subs[d.id]; delete this.S.work[d.id]; await this.save("users", "subs", "work"); this.pushPresence(); return json({ ok: true }); }
    if (op === "export") {
      const messages = this.rows(this.ctx.storage.sql.exec("SELECT * FROM msg ORDER BY ts ASC"));
      return json({ format: "hyperstage-team/1", exportedAt: Date.now(), name: this.S.cfg.name, passHash: this.S.cfg.passHash, users: this.S.users, messages, reads: this.S.reads, work: this.S.work, board: this.S.board });
    }
    if (op === "import") {
      const x = d.data || {};
      if (x.format !== "hyperstage-team/1") return json({ error: "하이퍼 팀 서버에서 내보낸 파일이 아닙니다." }, 400);
      this.S.users = x.users || {}; this.S.reads = x.reads || {}; this.S.work = x.work || {}; this.S.subs = {}; if (x.board) { this.S.board = Object.assign({ events: [], wish: [], notes: [], projects: {}, collab: {} }, x.board); await this.save("board"); await this.armNotes(); }
      if (x.name) this.S.cfg.name = x.name;
      if (x.passHash && d.keepPass) this.S.cfg.passHash = x.passHash;
      this.ctx.storage.sql.exec("DELETE FROM msg");
      for (const m of (x.messages || []).slice(-MAX_MSG)) this.ctx.storage.sql.exec("INSERT OR IGNORE INTO msg (id, ts, sender, target, kind, text) VALUES (?, ?, ?, ?, ?, ?)", String(m.id), Number(m.ts) || 0, String(m.from), String(m.to), String(m.kind || "text"), String(m.text || ""));
      await this.save("users", "reads", "work", "subs", "cfg"); this.pushPresence();
      return json({ ok: true, users: Object.keys(this.S.users).length, messages: (x.messages || []).length });
    }
    return json({ error: "없음" }, 404);
  }

  async viaRelay(ws, req, url) {
    this.rq = this.rq || new Map();
    const id = rid() + rid(), h = {};
    for (const [k, v] of req.headers) if (!/^(host|cf-ray|cf-ipcountry|cdn-loop|x-real-ip|connection|upgrade)$/i.test(k)) h[k] = v;
    h.host = url.host; h["x-forwarded-proto"] = "https";
    let body = null;
    if (req.method !== "GET" && req.method !== "HEAD") { body = new Uint8Array(await req.arrayBuffer()); if (body.length > 60e6) return new Response("파일이 너무 큽니다 (60MB 까지)", { status: 413 }); }
    const head = new Promise((ok) => {
      const t = setTimeout(() => { this.rq.delete(id); ok(new Response("사무실 PC가 응답하지 않아요. 잠시 후 다시 시도해 주세요.", { status: 504, headers: { "content-type": "text/plain; charset=utf-8" } })); }, 30000);
      this.rq.set(id, { ok: (r) => { clearTimeout(t); ok(r); }, w: null });
    });
    this.send(ws, { t: "rq", id, m: req.method, p: url.pathname + url.search, h });
    if (body) for (let i = 0; i < body.length; i += 384e3) this.send(ws, { t: "rb", id, d: b64e(body.subarray(i, i + 384e3)) });
    this.send(ws, { t: "re", id });
    if (req.signal) req.signal.addEventListener("abort", () => { const r = this.rq.get(id); this.send(ws, { t: "rx", id }); if (r && r.w) { try { r.w.close(); } catch {} } this.rq.delete(id); });
    return head;
  }
  relayMsg(ws, d) {
    const r = (this.rq || new Map()).get(d.id); if (!r) { if (d.t === "sd") this.send(ws, { t: "rx", id: d.id }); return; }
    if (d.t === "sh") {
      const ts = new TransformStream(); r.w = ts.writable.getWriter();
      const hh = new Headers(); for (const [k, v] of d.h || []) { if (!/^(content-length|transfer-encoding|connection|keep-alive)$/i.test(k)) hh.append(k, v); }
      const nob = d.s === 204 || d.s === 304 || (d.s >= 300 && d.s < 400 && d.empty);
      r.ok(new Response(nob ? null : ts.readable, { status: d.s, headers: hh }));
      if (nob) { this.rq.delete(d.id); }
    } else if (d.t === "sd" && r.w) { r.w.write(b64d(d.d)).catch(() => { this.send(ws, { t: "rx", id: d.id }); this.rq.delete(d.id); }); }
    else if (d.t === "se") { if (r.w) r.w.close().catch(() => {}); this.rq.delete(d.id); }
  }
  async webSocketMessage(ws, raw) {
    let d; try { d = JSON.parse(raw); } catch { return; }
    const c = ws.deserializeAttachment() || {};
    if (c.relayPending || c.relay) {
      if (c.relay) return this.relayMsg(ws, d);
      if (d.t === "auth" && (await this.passOk(d.pass))) {
        for (const x of this.socks()) if (x.c.relay && x.ws !== ws) { try { x.ws.close(1000, "replaced"); } catch {} }
        ws.serializeAttachment({ relay: true, at: Date.now() }); this.send(ws, { t: "ok" });
      } else { this.send(ws, { t: "error", error: "팀 암호가 맞지 않습니다." }); try { ws.close(1008, "pass"); } catch {} }
      return;
    }
    if (d.t === "hello") {
      if (!(await this.passOk(d.pass))) { this.send(ws, { t: "error", code: "pass", error: "팀 암호가 맞지 않습니다." }); return; }
      const u = this.S.users[d.userId];
      if (!u) { this.send(ws, { t: "error", code: "user", error: "등록되지 않은 사용자입니다. 다시 골라 주세요." }); return; }
      c.userId = u.id; c.device = d.device === "mobile" ? "mobile" : "pc"; c.visible = true; ws.serializeAttachment(c);
      u.lastSeen = Date.now(); await this.save("users");
      const pos = {}; for (const [k, v] of Object.entries(this.pos)) if (Date.now() - v.ts < 10 * 60e3) pos[k] = v;
      this.send(ws, { t: "welcome", me: this.pub(u), users: Object.values(this.S.users).map((x) => this.pub(x)), presence: this.presence(), unread: this.unreadFor(u.id), hub: this.info(), pos, work: this.S.work, board: boardFor(this.S.board, u.id) });
      this.pushPresence();
      return;
    }
    if (!c.userId) return;
    const me = this.S.users[c.userId]; if (!me) return;
    switch (d.t) {
      case "visible": c.visible = !!d.visible; ws.serializeAttachment(c); break;
      case "pos": { const x = Number(d.x), y = Number(d.y); if (!isFinite(x) || !isFinite(y)) break; this.pos[c.userId] = { x, y, flip: !!d.flip, ts: Date.now() }; this.toAll({ t: "pos", id: c.userId, x, y, flip: !!d.flip }, ws); break; }
      case "emo": this.toAll({ t: "emo", id: c.userId, emo: String(d.emo || "").slice(0, 8), to: d.to || "" }, ws); break;
      case "cheer": if (this.S.users[d.to]) this.toUser(d.to, { t: "cheer", from: c.userId }); break;
      case "typing": if (this.S.users[d.to]) this.toUser(d.to, { t: "typing", from: c.userId }); break;
      case "status": me.status = ["online", "away", "field", "busy"].includes(d.status) ? d.status : "online"; me.statusText = String(d.text || "").slice(0, 40); await this.save("users"); this.pushPresence(); break;
      case "work": {
        const w = d.work || {}, P = {};
        for (const k of STAGES) P[k] = Math.max(0, Math.min(100, Number((w.P || {})[k]) || 0));
        const clean = { pid: String(w.pid || "").slice(0, 80), name: String(w.name || "").slice(0, 60), stage: STAGES.includes(w.stage) ? w.stage : "lab", P, total: Math.max(0, Math.min(100, Number(w.total) || 0)), busy: !!w.busy, active: !!w.active, at: Date.now() };
        if (!clean.pid) break;
        this.S.work[c.userId] = clean; await this.save("work"); this.toAll({ t: "work", id: c.userId, work: clean }, ws); break;
      }
      case "board:set": case "board:del": case "board:projects": {
        if (!boardApply(this.S.board, me.id, d, this.S.users)) break;
        await this.save("board"); this.sendBoard(); await this.armNotes(); break;
      }
      case "drop": { // 파일 보내기: 받는 사람의 PC 창에만 그대로 전달 (저장하지 않음)
        if (!this.S.users[d.to]) break;
        const o = Object.assign({}, d, { from: c.userId });
        for (const x of this.socks()) if (x.c.userId === d.to && x.c.device === "pc" && x.ws !== ws) this.send(x.ws, o);
        break;
      }
      case "collab:put": case "collab:item": case "collab:comment": case "collab:open": case "collab:del": case "collab:root": {
        if (!collabApply(this.S.board, me.id, d)) break;
        await this.save("board"); this.sendBoard(); break;
      }
      case "knock": {
        const to = this.S.users[d.to]; if (!to || to.id === me.id) break;
        const m = { id: rid(), from: me.id, to: to.id, kind: "knock", text: "", ts: Date.now() };
        this.addMsg(m); this.toUser(to.id, { t: "knock", from: me.id, msg: m }); this.toUser(me.id, { t: "msg", msg: m });
        this.ctx.waitUntil(this.notify(to.id, "🚪 똑똑!", me.name + "님이 노크했어요", "knock-" + me.id));
        break;
      }
      case "msg": {
        const text = String(d.text || "").trim().slice(0, 4000); if (!text) break;
        const to = d.to === "all" ? "all" : this.S.users[d.to] ? d.to : null; if (!to) break;
        const m = { id: rid(), from: me.id, to, kind: d.kind === "emo" ? "emo" : "text", text, ts: Date.now() };
        this.addMsg(m);
        if (to === "all") { this.toAll({ t: "msg", msg: m }); for (const u of Object.values(this.S.users)) if (u.id !== me.id) this.ctx.waitUntil(this.notify(u.id, "💬 " + me.name + " (전체방)", text.slice(0, 120), "all")); }
        else { this.toUser(to, { t: "msg", msg: m }); this.toUser(me.id, { t: "msg", msg: m }); this.ctx.waitUntil(this.notify(to, "💬 " + me.name, text.slice(0, 120), "dm-" + me.id)); }
        break;
      }
      case "read": {
        const key = d.with === "all" ? "all" : d.with;
        this.S.reads[me.id] = this.S.reads[me.id] || {}; this.S.reads[me.id][key] = Date.now(); await this.save("reads");
        if (key !== "all" && this.S.users[key]) this.toUser(key, { t: "read", by: me.id, ts: Date.now() });
        break;
      }
    }
  }
  sendBoard() { for (const x of this.socks()) if (x.c.userId) this.send(x.ws, { t: "board", board: boardFor(this.S.board, x.c.userId) }); }
  async armNotes() {
    const next = this.S.board.notes.filter((n) => !n.sent).reduce((a, n) => Math.min(a, n.sendAt), Infinity);
    if (isFinite(next)) await this.ctx.storage.setAlarm(Math.max(Date.now() + 1000, next)); else await this.ctx.storage.deleteAlarm();
  }
  // 알림장: 정한 시각이 되면 쓴 사람 이름으로 메신저에 보낸다
  async alarm() {
    const due = this.S.board.notes.filter((n) => !n.sent && n.sendAt <= Date.now() + 500);
    for (const n of due) {
      const from = this.S.users[n.by]; n.sent = true; n.sentAt = Date.now();
      if (!from) continue;
      const targets = n.to === "all" ? ["all"] : (Array.isArray(n.to) ? n.to : [n.to]).filter((u) => this.S.users[u]);
      for (const to of targets) {
        const m = { id: rid(), from: from.id, to, kind: "text", text: "📌 알림장\n" + n.text, ts: Date.now(), note: n.id };
        this.addMsg(m);
        if (to === "all") { this.toAll({ t: "msg", msg: m }); for (const u of Object.values(this.S.users)) if (u.id !== from.id) this.ctx.waitUntil(this.notify(u.id, "📌 알림장 · " + from.name, n.text.slice(0, 120), "note")); }
        else { this.toUser(to, { t: "msg", msg: m }); this.toUser(from.id, { t: "msg", msg: m }); this.ctx.waitUntil(this.notify(to, "📌 알림장 · " + from.name, n.text.slice(0, 120), "note-" + from.id)); }
      }
    }
    // 보낸 지 2주 지난 알림장은 정리
    this.S.board.notes = this.S.board.notes.filter((n) => !n.sent || Date.now() - n.sentAt < 14 * 864e5);
    await this.save("board"); this.sendBoard(); await this.armNotes();
  }
  async webSocketClose(ws) {
    const c = ws.deserializeAttachment() || {};
    try { ws.close(); } catch {}
    if (c.relay || c.relayPending) {
      if (this.rq && !this.socks().some((x) => x.ws !== ws && x.c.relay)) { for (const [id, r] of this.rq) { if (r.w) { try { r.w.close(); } catch {} } else r.ok(new Response("사무실 PC 연결이 끊겼어요.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } })); } this.rq.clear(); }
      return;
    }
    if (c.userId && this.S.users[c.userId]) {
      this.S.users[c.userId].lastSeen = Date.now();
      const still = this.socks().some((x) => x.ws !== ws && x.c.userId === c.userId && x.c.device === "pc");
      if (!still && this.S.work[c.userId] && this.S.work[c.userId].active) { this.S.work[c.userId] = Object.assign({}, this.S.work[c.userId], { active: false, busy: false }); await this.save("work"); this.toAll({ t: "work", id: c.userId, work: this.S.work[c.userId] }); }
      await this.save("users");
    }
    this.pushPresence();
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}
