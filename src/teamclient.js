// 팀 메신저 클라이언트 — 각 PC의 하이퍼 플로우가 팀 허브에 붙는다.
// 사무실에서는 방송(UDP)으로 허브를 자동으로 찾고, 밖에서는 허브의 외부 주소(https)로 붙는다.
// 화면(렌더러)과는 기존 call()/SSE(progress type:"team")로 주고받는다.
const fs = require("fs");
const path = require("path");
const dgram = require("dgram");
const WebSocket = require("ws");
const { appDataDir } = require("./platform");
const hub = require("./hub");

const CFG = () => appDataDir("team.json");
// 웹 팀 서버(늘 켜져 있는 고정 주소). 주소를 따로 정하지 않은 PC도 여기로 붙는다
const DEFAULT_SERVER = "https://hyperstage-team.hyperstage2025.workers.dev";
// 하이퍼 메이트는 데이터 폴더가 따로라서, 같은 PC의 하이퍼 플로우가 쓰는 팀 접속 정보를 이어받는다
function flowCfg() {
  if ((process.env.HF_DATA || "HyperStudio") === "HyperStudio") return null;
  try { const p = path.join(path.dirname(appDataDir()), "HyperStudio", "team.json"); return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
}
let cfg = null;
function loadCfg() {
  if (cfg) return cfg;
  try { cfg = JSON.parse(fs.readFileSync(CFG(), "utf8")); } catch { cfg = {}; }
  cfg = Object.assign({ serverUrl: "", hubUrl: "", publicUrl: "", pass: "", meId: "", autoJoin: false, hubEnabled: false, cloud: null }, cfg);
  const fc = flowCfg();
  if (fc && fc.pass) {
    let ch = false;
    for (const k of ["pass", "serverUrl", "publicUrl", "hubUrl"]) if (fc[k] && cfg[k] !== fc[k]) { cfg[k] = fc[k]; ch = true; }
    if (!cfg.meId && fc.meId) { cfg.meId = fc.meId; cfg.autoJoin = true; ch = true; }
    if (ch) saveCfg();
  }
  return cfg;
}
function saveCfg() { try { fs.mkdirSync(path.dirname(CFG()), { recursive: true }); fs.writeFileSync(CFG(), JSON.stringify(cfg)); } catch {} }

module.exports = function teamclient({ handle, progress }) {
  loadCfg();
  try { hub.setAltPass(() => cfg.pass); } catch {}
  const found = new Map(); // 방송으로 찾은 허브 id -> {name, urls, at}
  let ws = null, wsUrl = "", state = "off", lastErr = "", welcome = null, retry = 0, retryT = null, wantOn = false;
  const emit = (d) => progress(Object.assign({ type: "team" }, d));

  // ---- 허브 자동 찾기 ----
  try {
    const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
    sock.on("error", () => {});
    sock.on("message", (buf) => {
      let d; try { d = JSON.parse(buf.toString("utf8")); } catch { return; }
      if (!d || d.hs !== "hub" || !d.id) return;
      const isNew = !found.has(d.id);
      found.set(d.id, { id: d.id, name: d.name, urls: (d.addrs || []).map((a) => "http://" + a + ":" + d.port), at: Date.now() });
      if (isNew) emit({ ev: "found", hubs: hubs() });
      if (wantOn && state !== "on" && !ws && cfg.pass && cfg.meId) connect();
    });
    sock.bind(hub.DISC_PORT);
  } catch {}
  const hubs = () => [...found.values()].filter((h) => Date.now() - h.at < 15000);

  // ---- 접속할 주소 고르기: 이 PC의 허브 → 저장된 사무실 주소 → 방송으로 찾은 주소 → 외부 주소 ----
  async function reachable(url) {
    try { const ctl = AbortSignal.timeout(2500); const r = await fetch(url + "/api/hub/info", { signal: ctl }); return r.ok ? await r.json() : null; } catch { return null; }
  }
  async function pickUrl() {
    const cands = [];
    // 주소를 정해 두었으면(웹 서버 등) 그 서버만 쓴다. 정하지 않았으면 이 PC 서버 → 사무실에서 찾은 서버 → 외부 주소
    if (cfg.serverUrl) { cands.push(cfg.serverUrl); if (cfg.publicUrl && cfg.publicUrl !== cfg.serverUrl && /^http:/.test(cfg.serverUrl)) cands.push(cfg.publicUrl); }
    else {
      if (cfg.hubEnabled) cands.push("http://127.0.0.1:" + hub.HUB_PORT);
      if (cfg.hubUrl) cands.push(cfg.hubUrl);
      for (const h of hubs()) cands.push(...h.urls);
      if (cfg.publicUrl) cands.push(cfg.publicUrl);
      if (!cfg.hubEnabled) cands.push(DEFAULT_SERVER);
    }
    for (const u of [...new Set(cands)]) { const inf = await reachable(u); if (inf) return { url: u, info: inf }; }
    return null;
  }
  async function api(op, body) {
    const p = await pickUrl();
    if (!p) throw new Error("팀 서버에 연결하지 못했습니다. 인터넷 연결을 확인하고, 팀 서버 주소를 직접 정했다면 주소가 맞는지 확인하세요.");
    const r = await fetch(p.url + "/api/hub/" + op, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ pass: cfg.pass }, body || {})), signal: AbortSignal.timeout(8000) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "팀 서버 오류 (" + r.status + ")");
    return { data: d, url: p.url, info: p.info };
  }

  async function connect() {
    wantOn = true;
    clearTimeout(retryT);
    if (ws) return;
    if (!cfg.pass || !cfg.meId) { state = "needLogin"; emit({ ev: "state", state }); return; }
    state = "connecting"; emit({ ev: "state", state });
    const p = await pickUrl();
    if (!p) { state = "noHub"; lastErr = "팀 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요."; emit({ ev: "state", state, error: lastErr }); return schedule(); }
    if (p.info.publicUrl && p.info.publicUrl !== cfg.publicUrl) { cfg.publicUrl = p.info.publicUrl; saveCfg(); }
    if (/^http:\/\/(?!127\.)/.test(p.url) && cfg.hubUrl !== p.url) { cfg.hubUrl = p.url; saveCfg(); }
    wsUrl = p.url.replace(/^http/, "ws") + "/ws";
    const sock = (ws = new WebSocket(wsUrl, { handshakeTimeout: 6000 }));
    sock.on("open", () => sock.send(JSON.stringify({ t: "hello", pass: cfg.pass, userId: cfg.meId, device: "pc" })));
    const keep = setInterval(() => { try { if (sock.readyState === 1) sock.send("ping"); } catch {} }, 45000);
    sock.on("close", () => clearInterval(keep));
    sock.on("message", (raw) => {
      if (String(raw) === "pong") return;
      let d; try { d = JSON.parse(raw); } catch { return; }
      if (d.t === "welcome") { welcome = d; state = "on"; retry = 0; lastErr = ""; emit({ ev: "welcome", data: d, via: p.url }); process.emit("hs-team-board", d.board, d.me); return; }
      if (d.t === "error") { lastErr = d.error; state = d.code === "pass" ? "badPass" : d.code === "user" ? "needLogin" : "error"; if (d.code === "user") { cfg.meId = ""; saveCfg(); } emit({ ev: "state", state, error: d.error }); try { sock.close(); } catch {} return; }
      if (d.t === "presence" && welcome) { welcome.presence = d.presence; welcome.users = d.users; }
      try { // 다른 사람이 보낸 메시지·노크 → 데스크톱 알림 (창이 내려가 있을 때만 main이 띄움)
        const me = welcome && welcome.me && welcome.me.id, m = d.msg;
        if (m && me && m.from !== me && (d.t === "knock" || d.t === "msg")) {
          const u = (welcome.users || []).find((x) => x.id === m.from) || {};
          const nm = u.name || "팀원";
          process.emit("hs-notify", Object.assign({ kind: "chat" }, d.t === "knock" || m.kind === "knock" ? { title: "✊ " + nm + "님이 노크했어요", body: "똑똑! 메신저를 열어 보세요" } : { title: "💬 " + nm + (m.to === "all" ? " (전체방)" : ""), body: String(m.text || "").slice(0, 120) }));
        }
      } catch {}
      if (d.t === "board" && welcome) welcome.board = d.board; // 새로 여는 창(휴대폰 등)도 최신 보드를 받게
      if (d.t === "board") process.emit("hs-team-board", d.board, welcome && welcome.me);
      if (d.t === "drop") { process.emit("hs-team-drop", d); return; }
      if (d.t === "work" && welcome) { welcome.work = welcome.work || {}; welcome.work[d.id] = d.work; }
      emit({ ev: "data", data: d });
    });
    sock.on("close", () => { if (ws === sock) { ws = null; if (state === "on" || state === "connecting") { state = "lost"; emit({ ev: "state", state }); } schedule(); } });
    sock.on("error", (e) => { lastErr = e.message; });
  }
  function schedule() {
    if (!wantOn || ["badPass", "needLogin"].includes(state)) return;
    clearTimeout(retryT);
    retryT = setTimeout(() => connect(), Math.min(30000, 2000 * Math.pow(1.6, retry++)));
  }
  function disconnect() { wantOn = false; clearTimeout(retryT); if (ws) { const s = ws; ws = null; try { s.close(); } catch {} } state = "off"; welcome = null; emit({ ev: "state", state }); }
  const sendWs = (obj) => { if (!ws || ws.readyState !== 1) throw new Error("팀 서버에 연결되어 있지 않습니다."); ws.send(JSON.stringify(obj)); return true; };

  // ---- 화면에서 부르는 것 ----
  handle("team:status", () => ({ state, error: lastErr, me: welcome && welcome.me, welcome, hubs: hubs(), via: wsUrl.replace(/^ws/, "http").replace(/\/ws$/, ""), cfg: { defaultServer: DEFAULT_SERVER, serverUrl: cfg.serverUrl, hubUrl: cfg.hubUrl, publicUrl: cfg.publicUrl, hasPass: !!cfg.pass, meId: cfg.meId, autoJoin: cfg.autoJoin, hubEnabled: cfg.hubEnabled, cloud: cfg.cloud ? { url: cfg.cloud.url, at: cfg.cloud.at, hasToken: !!cfg.cloud.token } : null }, hub: cfg.hubEnabled ? hub.status() : null }));
  handle("team:setServer", async ({ url, pass }) => {
    if (url !== undefined) {
      const u = String(url || "").trim().replace(/\/+$/, "");
      if (u && !/^https?:\/\//.test(u)) throw new Error("주소는 http:// 또는 https:// 로 시작해야 합니다.");
      cfg.serverUrl = u;
    }
    if (pass !== undefined) cfg.pass = String(pass || "").trim();
    saveCfg();
    // 아직 암호가 없는 새 서버면, 넣은 암호로 바로 정한다
    const p = await pickUrl();
    if (p && !p.info.hasPass && cfg.pass) await setupServer(p.url, cfg.pass);
    const r = await api("users", {});
    disconnect(); if (cfg.meId) connect();
    return { users: r.data.users, presence: r.data.presence, hub: r.info };
  });
  handle("team:users", async () => { const r = await api("users", {}); return { users: r.data.users, presence: r.data.presence, hub: r.info }; });
  handle("team:join", async ({ name, avatar }) => { const r = await api("join", { name, avatar }); cfg.meId = r.data.user.id; saveCfg(); disconnect(); connect(); return r.data.user; });
  handle("team:pick", async ({ userId, autoJoin }) => { cfg.meId = userId; if (autoJoin !== undefined) cfg.autoJoin = !!autoJoin; saveCfg(); disconnect(); connect(); return true; });
  handle("team:logout", () => { disconnect(); cfg.meId = ""; saveCfg(); return true; });
  // 읽음: 한 창(플로우 · 팩토리)에서 읽으면 같은 PC의 다른 창 숫자도 같이 지운다
  handle("team:send", (obj) => { const r = sendWs(obj); if (obj && obj.t === "read" && obj.with) { try { if (welcome && welcome.unread) welcome.unread[obj.with] = 0; } catch {} emit({ t: "readSelf", with: obj.with }); } return r; });
  // 다른 모듈(함께 작업·파일 보내기)이 팀 서버로 보낼 때
  process.on("hs-team-send", (obj, cb) => { let ok = false; try { sendWs(obj); ok = true; } catch {} if (typeof cb === "function") cb(ok); });
  process.on("hs-team-buffered", (cb) => cb(ws ? ws.bufferedAmount : 0));
  process.on("hs-team-me", (cb) => cb(welcome && state === "on" ? welcome.me : null, welcome ? welcome.users : []));
  handle("team:history", async ({ with: w, before }) => (await api("history", { me: cfg.meId, with: w, before })).data);

  // ---- 서버 사이 옮기기 ----
  async function postTo(url, op, body) {
    const r = await fetch(url.replace(/\/+$/, "") + "/api/hub/" + op, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "팀 서버 오류 (" + r.status + ")");
    return d;
  }
  async function setupServer(url, pass, name) { return postTo(url, "setup", { pass, name }); }
  async function infoOf(url) { const r = await fetch(url.replace(/\/+$/, "") + "/api/hub/info", { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error("그 주소에서 팀 서버를 찾지 못했습니다."); return r.json(); }
  handle("team:export", async () => (await api("export", {})).data);
  // 지금 서버의 팀원·대화 기록을 다른 서버로 옮기고, 그 서버로 갈아탄다
  handle("team:migrate", async ({ to, toPC }) => {
    const data = (await api("export", {})).data;
    let target;
    if (toPC) {
      hub.importData(data, true);
      await hub.start(); cfg.hubEnabled = true; process.emit("hs-hub", true);
      target = "http://127.0.0.1:" + hub.HUB_PORT;
      cfg.serverUrl = "";
    } else {
      target = String(to || "").trim().replace(/\/+$/, "");
      if (!/^https?:\/\//.test(target)) throw new Error("옮길 서버 주소를 넣어 주세요.");
      const inf = await infoOf(target);
      if (!inf.hasPass) await setupServer(target, cfg.pass, data.name);
      await postTo(target, "import", { pass: cfg.pass, data, keepPass: true });
      cfg.serverUrl = target;
    }
    saveCfg(); disconnect(); connect();
    return { users: Object.keys(data.users || {}).length, messages: (data.messages || []).length, to: target };
  });
  handle("team:import", async ({ data, keepPass }) => (await api("import", { data, keepPass: !!keepPass })).data);

  // ---- 웹 팀 서버 (Cloudflare Workers) 만들기·업데이트 ----
  const CF = "https://api.cloudflare.com/client/v4";
  async function cf(token, method, p, body, isForm) {
    const r = await fetch(CF + p, { method, headers: Object.assign({ Authorization: "Bearer " + token }, isForm || !body ? {} : { "content-type": "application/json" }), body: isForm ? body : body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
    const d = await r.json().catch(() => ({}));
    if (!d.success) {
      const e0 = (d.errors || [])[0] || {}, raw = String(e0.message || "");
      const ko = r.status === 401 || /invalid access token|authentication|invalid api token|9109|10000/i.test(raw + " " + e0.code)
        ? "Cloudflare 토큰이 올바르지 않아요. 'API Tokens'에서 'Cloudflare Workers 편집' 템플릿으로 새 토큰을 만들고, 만든 직후 한 번만 보이는 긴 문자열 전체를 복사해 붙여 넣어 주세요. (Global API Key나 토큰 이름은 안 돼요)"
        : r.status === 403 || /permission|not authorized|forbidden/i.test(raw) ? "Cloudflare 토큰에 권한이 부족해요. 'Cloudflare Workers 편집' 템플릿으로 다시 만들어 주세요."
        : raw ? "Cloudflare 오류: " + raw : "Cloudflare 오류 (" + r.status + ")";
      const e = new Error(ko); e.code = ((d.errors || [])[0] || {}).code; e.status = r.status; throw e; }
    return d.result;
  }
  function workerForm(withMigration) {
    const fs2 = require("fs"), dir = path.join(__dirname, "cloud");
    const meta = { main_module: "worker.js", compatibility_date: "2025-11-01", bindings: [{ type: "durable_object_namespace", name: "HUB", class_name: "Hub" }] };
    if (withMigration) meta.migrations = { new_tag: "v1", new_sqlite_classes: ["Hub"] };
    const fd = new FormData();
    fd.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
    for (const f of ["worker.js", "webpush-lite.js", "assets.gen.js"]) fd.append(f, new Blob([fs2.readFileSync(path.join(dir, f), "utf8")], { type: "application/javascript+module" }), f);
    return fd;
  }
  handle("cloud:deploy", async ({ token, name, pass }) => {
    token = String(token || (cfg.cloud && cfg.cloud.token) || "").trim();
    if (!token) throw new Error("Cloudflare API 토큰을 넣어 주세요.");
    const step = (t) => emit({ ev: "cloud", step: t });
    step("Cloudflare 계정 확인 중…");
    const accounts = await cf(token, "GET", "/accounts");
    if (!accounts || !accounts.length) throw new Error("이 토큰으로 접근할 수 있는 Cloudflare 계정이 없습니다. 토큰 권한(Workers 편집)을 확인하세요.");
    const acc = accounts[0].id, script = "hyperstage-team";
    step("팀 서버 코드 올리는 중…");
    try { await cf(token, "PUT", "/accounts/" + acc + "/workers/scripts/" + script, workerForm(true), true); }
    catch (e) { if (/migration|tag|already/i.test(e.message)) await cf(token, "PUT", "/accounts/" + acc + "/workers/scripts/" + script, workerForm(false), true); else throw e; }
    step("주소 만드는 중…");
    let sub = null;
    try { sub = (await cf(token, "GET", "/accounts/" + acc + "/workers/subdomain")).subdomain; } catch {}
    if (!sub) { const want = "hyperstage-" + Math.random().toString(36).slice(2, 7); sub = (await cf(token, "PUT", "/accounts/" + acc + "/workers/subdomain", { subdomain: want })).subdomain || want; }
    await cf(token, "POST", "/accounts/" + acc + "/workers/scripts/" + script + "/subdomain", { enabled: true, previews_enabled: false });
    const url = "https://" + script + "." + sub + ".workers.dev";
    step("서버가 켜지길 기다리는 중… (처음엔 1~2분 걸릴 수 있어요)");
    let inf = null;
    for (let i = 0; i < 40 && !inf; i++) { try { inf = await infoOf(url); } catch { await new Promise((r) => setTimeout(r, 4000)); } }
    if (!inf) throw new Error("서버는 올렸지만 아직 주소가 열리지 않았습니다. 1~2분 뒤 '다시 확인'을 눌러 주세요. 주소: " + url);
    if (!inf.hasPass) {
      const p = String(pass || cfg.pass || "").trim();
      if (p.length < 4) throw new Error("팀 암호(4자 이상)를 넣어 주세요.");
      await setupServer(url, p, name);
      cfg.pass = p;
    }
    cfg.cloud = { url, account: acc, script, token, at: Date.now() };
    saveCfg();
    step("완료!");
    return { url, fresh: !inf.hasPass };
  });
  handle("cloud:use", async () => { if (!cfg.cloud) throw new Error("웹 팀 서버가 아직 없습니다."); cfg.serverUrl = cfg.cloud.url; saveCfg(); disconnect(); connect(); return true; });

  // ---- 이 PC를 팀 서버로 ----
  handle("hub:status", () => hub.status());
  handle("hub:enable", async ({ on, name, pass }) => {
    if (on) {
      if (pass || name) await hub.configure({ name, pass });
      if (!hub.status().hasPass) throw new Error("팀 암호를 먼저 정해 주세요.");
      await hub.start();
      cfg.hubEnabled = true; if (pass) cfg.pass = String(pass).trim(); cfg.serverUrl = ""; saveCfg();
      process.emit("hs-hub", true);
      if (!ws) connect();
    } else {
      hub.stop(); cfg.hubEnabled = false; saveCfg(); process.emit("hs-hub", false);
    }
    return hub.status();
  });
  handle("hub:configure", (p) => hub.configure(p || {}));
  handle("hub:users", () => hub.listUsers());
  handle("hub:removeUser", ({ id }) => hub.removeUser(id));

  // 이 PC의 외부 주소를 웹 팀 서버에 알려 둔다 → 웹 팀 서버 주소/pc/ 가 언제나 이 PC로 이어진다
  let lastPc = "";
  async function reportPc(url) {
    if (!cfg.cloud || !cfg.cloud.url || !cfg.pass || !url) return;
    lastPc = url;
    for (let i = 0; i < 5; i++) {
      try { await postTo(cfg.cloud.url, "pcurl", { pass: cfg.pass, url }); return; }
      catch (e) { if (/없음|404/.test(e.message) && cfg.cloud.token) { try { await updateWorker(); } catch {} } await new Promise((r) => setTimeout(r, 4000 * (i + 1))); }
    }
  }
  process.on("hs-hub-url", (u) => { reportPc(u).catch(() => {}); });
  setInterval(() => { if (lastPc) reportPc(lastPc).catch(() => {}); }, 6 * 3600 * 1000).unref();
  // 웹 팀 서버 코드가 예전 것이면 저장된 토큰으로 새 코드로 바꿔 둔다 (팀원·대화 기록은 그대로)
  async function updateWorker() {
    if (!cfg.cloud || !cfg.cloud.token || !cfg.cloud.account) return;
    const script = cfg.cloud.script || "hyperstage-team";
    await cf(cfg.cloud.token, "PUT", "/accounts/" + cfg.cloud.account + "/workers/scripts/" + script, workerForm(false), true);
    cfg.cloud.ver = WORKER_VER; saveCfg();
  }
  const WORKER_VER = 7;
  if (cfg.cloud && cfg.cloud.token && cfg.cloud.ver !== WORKER_VER) setTimeout(() => updateWorker().catch((e) => console.log("웹 팀 서버 업데이트 실패:", e.message)), 5000);
  // ---- 터널 없이 밖에서 들어오기: 이 PC가 웹 팀 서버로 연결을 열어 두고, 휴대폰 요청을 이 연결로 받아 처리한다 ----
  const http = require("http");
  let rl = null, rlState = "off", rlErr = "", rlTry = 0, rlT = null;
  const rlReq = new Map();
  function relayStart() {
    clearTimeout(rlT);
    if (!cfg.cloud || !cfg.cloud.url || !cfg.pass || !cfg.hubEnabled) { rlState = "off"; return; }
    if (rl && (rl.readyState === 0 || rl.readyState === 1)) return;
    const u = cfg.cloud.url.replace(/^http/, "ws").replace(/\/+$/, "") + "/pc-relay";
    let sock; try { sock = new WebSocket(u, { handshakeTimeout: 10000 }); } catch (e) { rlErr = e.message; return relayLater(); }
    rl = sock; rlState = "connecting";
    let ping = null;
    sock.on("open", () => { sock.send(JSON.stringify({ t: "auth", pass: cfg.pass })); ping = setInterval(() => { try { sock.send("ping"); } catch {} }, 30000); });
    sock.on("message", (raw) => {
      const txt = String(raw); if (txt === "pong") return;
      let d; try { d = JSON.parse(txt); } catch { return; }
      if (d.t === "ok") { rlState = "on"; rlErr = ""; rlTry = 0; console.log("밖에서 들어오기 연결됨:", cfg.cloud.url + "/pc/"); return; }
      if (d.t === "error") { rlErr = d.error || "연결 거부"; return; }
      if (d.t === "rq") rlReq.set(d.id, { m: d.m, p: d.p, h: d.h || {}, b: [] });
      else if (d.t === "rb") { const r = rlReq.get(d.id); if (r) r.b.push(Buffer.from(d.d, "base64")); }
      else if (d.t === "re") { const r = rlReq.get(d.id); if (r) relayDo(sock, d.id, r); }
      else if (d.t === "rx") { const r = rlReq.get(d.id); if (r && r.req) { try { r.req.destroy(); } catch {} } rlReq.delete(d.id); }
    });
    sock.on("close", () => { clearInterval(ping); if (rl === sock) rl = null; rlState = "off"; for (const r of rlReq.values()) { if (r.req) try { r.req.destroy(); } catch {} } rlReq.clear(); relayLater(); });
    sock.on("error", (e) => { rlErr = e.message; });
  }
  function relayLater() { clearTimeout(rlT); if (!cfg.hubEnabled) return; rlTry = Math.min(rlTry + 1, 6); rlT = setTimeout(relayStart, 2000 * rlTry * rlTry); }
  function relayDo(sock, id, r) {
    const send = (o) => { try { sock.send(JSON.stringify(o)); } catch {} };
    const body = Buffer.concat(r.b); r.b = null;
    const h = Object.assign({}, r.h); if (body.length) h["content-length"] = String(body.length); else delete h["content-length"];
    const port = (hub.status() || {}).port || 4180;
    const req = http.request({ host: "127.0.0.1", port, method: r.m, path: r.p, headers: h }, (res) => {
      const hh = []; const raw = res.rawHeaders; for (let i = 0; i < raw.length; i += 2) hh.push([raw[i], raw[i + 1]]);
      send({ t: "sh", id, s: res.statusCode, h: hh, empty: res.headers["content-length"] === "0" });
      res.on("data", (c) => { for (let i = 0; i < c.length; i += 384e3) send({ t: "sd", id, d: c.subarray(i, i + 384e3).toString("base64") }); });
      res.on("end", () => { send({ t: "se", id }); rlReq.delete(id); });
      res.on("error", () => { send({ t: "se", id }); rlReq.delete(id); });
    });
    r.req = req;
    req.on("error", (e) => { send({ t: "sh", id, s: 502, h: [["content-type", "text/plain; charset=utf-8"]] }); send({ t: "sd", id, d: Buffer.from("PC 안에서 처리하지 못했어요: " + e.message).toString("base64") }); send({ t: "se", id }); rlReq.delete(id); });
    req.end(body.length ? body : undefined);
  }
  process.on("hs-hub", (on) => { if (on) setTimeout(relayStart, 1500); });
  setTimeout(relayStart, 8000);
  handle("relay:status", () => ({ state: rlState, error: rlErr, url: cfg.cloud && cfg.cloud.url ? cfg.cloud.url + "/pc/" : "" }));

  // 앱이 켜질 때
  if (cfg.hubEnabled) hub.start().then(() => process.emit("hs-hub", true), (e) => console.log("팀 서버 시작 실패:", e.message));
  if (cfg.pass && cfg.meId && cfg.autoJoin) setTimeout(connect, 600);
  return { cfg: () => cfg };
};
