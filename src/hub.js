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
const passOk = (p) => !!S.cfg.passHash && hashPass(p) === S.cfg.passHash;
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
async function notify(uid, title, body, tag) {
  if (!webpush || !S.vapid || !S.subs[uid] || !S.subs[uid].length) return;
  if (userActive(uid) && [...conns.values()].some((c) => c.userId === uid && c.device === "mobile" && c.visible)) return; // 폰을 보고 있으면 생략
  webpush.setVapidDetails("mailto:hyperstage2025@gmail.com", S.vapid.publicKey, S.vapid.privateKey);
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
    send(ws, { t: "welcome", me: pubUser(u), users: Object.values(S.users).map(pubUser), presence: presence(), unread: unreadFor(u.id), hub: info(), pos: posAll(), work: S.work });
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
const POS = {};
const posAll = () => { const o = {}; for (const [k, v] of Object.entries(POS)) if (Date.now() - v.ts < 10 * 60e3) o[k] = v; return o; };

// ---------- HTTP ----------
function info() { return { id: S.id, name: S.cfg.name, publicUrl: S.cfg.publicUrl || "", vapid: S.vapid ? S.vapid.publicKey : "", hasPass: !!S.cfg.passHash, avatars: AVATARS, kind: "office" }; }
function exportData() { load(); return { format: "hyperstage-team/1", exportedAt: Date.now(), name: S.cfg.name, passHash: S.cfg.passHash, users: S.users, messages: S.messages, reads: S.reads, work: S.work }; }
function importData(x, keepPass) {
  load();
  if (!x || x.format !== "hyperstage-team/1") throw new Error("하이퍼 팀 서버에서 내보낸 파일이 아닙니다.");
  S.users = x.users || {}; S.messages = (x.messages || []).slice(-MAX_MSG); S.reads = x.reads || {}; S.work = x.work || {}; S.subs = {};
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
    if (op === "configure") { if (d.name) S.cfg.name = String(d.name).trim().slice(0, 30); if (d.newPass) S.cfg.passHash = hashPass(d.newPass); save(true); return json(res, 200, { ok: true, info: info() }); }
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
function cloudflaredExe() { return findExe("cloudflared", isWin ? ["C:\\Program Files (x86)\\cloudflared\\cloudflared.exe", "C:\\Program Files\\cloudflared\\cloudflared.exe"] : ["/opt/homebrew/bin/cloudflared", "/usr/local/bin/cloudflared"]); }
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
    const exe = cloudflaredExe(); if (!exe) return { ok: false, error: "cloudflared가 설치되어 있지 않습니다." };
    if (!S.cfg.cfToken) return { ok: false, error: "Cloudflare 터널 토큰을 넣어 주세요." };
    tun = spawn(exe, ["tunnel", "--no-autoupdate", "run", "--token", S.cfg.cfToken], { stdio: "ignore", windowsHide: true });
    tun.on("exit", () => { tun = null; });
    return { ok: true, url: S.cfg.publicUrl };
  }
  return { ok: true, url: S.cfg.publicUrl };
}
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
    lan: lanAddrs().map((a) => "http://" + a + ":" + HUB_PORT), users: Object.keys(S.users).length,
    online: new Set([...conns.values()].filter((c) => c.userId).map((c) => c.userId)).size,
    tools: { tailscale: !!tailscaleExe(), cloudflared: !!cloudflaredExe() }, push: !!(webpush && S.vapid),
  };
}
function configure(p) {
  load();
  if (p.name !== undefined) S.cfg.name = String(p.name).trim().slice(0, 30) || S.cfg.name;
  if (p.pass) S.cfg.passHash = hashPass(p.pass);
  if (p.publicUrl !== undefined) S.cfg.publicUrl = String(p.publicUrl).trim().replace(/\/+$/, "");
  if (p.tunnel !== undefined) S.cfg.tunnel = ["none", "tailscale", "cloudflared"].includes(p.tunnel) ? p.tunnel : "none";
  if (p.cfToken) S.cfg.cfToken = String(p.cfToken).trim();
  save(true);
  if (server && (p.tunnel !== undefined || p.cfToken)) return startTunnel().then(() => status());
  return Promise.resolve(status());
}
function removeUser(id) { load(); delete S.users[id]; delete S.subs[id]; delete S.work[id]; save(true); pushPresence(); return status(); }
function listUsers() { load(); return Object.values(S.users).map(pubUser); }

module.exports = { start, stop, status, configure, removeUser, listUsers, exportData, importData, HUB_PORT, DISC_PORT, AVATARS };

if (require.main === module) {
  // 단독 실행: node src/hub.js [팀암호]
  load(); if (process.argv[2]) configure({ pass: process.argv[2] });
  start().then((s) => console.log("팀 허브 시작:", s.lan.join(", ")), (e) => { console.error(e.message); process.exit(1); });
}
