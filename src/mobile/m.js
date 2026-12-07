/* HYPER FACTORY (휴대폰 웹앱) — 사용자 골라 들어오기 · 접속 표시 · 노크 · 대화 · 푸시 알림
   팀 서버(허브)가 /m/ 에서 내려준다. 홈 화면에 추가하면 앱처럼 쓴다. */
/* global avatarSvg, AVATAR_LIST, STATUS_LABEL, presenceOf, agoText */
const $ = (s, r) => (r || document).querySelector(s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LS = { get: (k) => { try { return localStorage.getItem("hs_" + k) || ""; } catch { return ""; } }, set: (k, v) => { try { v ? localStorage.setItem("hs_" + k, v) : localStorage.removeItem("hs_" + k); } catch {} } };
const STG = { lab: "02 룩 개발", plan: "03 스토리보드", gen: "04 생성", review: "05 리뷰·셀렉", dock: "06 딜리버리" };
const workLine = (w) => (!w || !w.pid ? "" : (w.active ? (w.busy ? "● 생성 중 · " : "작업 중 · ") : "최근 · ") + w.name + " · " + (STG[w.stage] || "") + " " + (w.total || 0) + "%");
const A = { work: {}, info: null, pass: LS.get("pass"), meId: LS.get("me"), me: null, users: [], presence: {}, unread: {}, chats: {}, peerRead: {}, typing: {}, view: "boot", open: null, ws: null, retry: 0, tab: "team" };
const user = (id) => A.users.find((u) => u.id === id) || { id, name: "?", avatar: "worker-y" };
const others = () => A.users.filter((u) => A.me && u.id !== A.me.id);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const timeOf = (ts) => { const d = new Date(ts), h = d.getHours(); return (h < 12 ? "오전 " : "오후 ") + ((h % 12) || 12) + ":" + String(d.getMinutes()).padStart(2, "0"); };
const av = (id, mood, cls) => '<span class="av ' + (cls || "") + '">' + avatarSvg(id, mood) + "</span>";

async function api(op, body) {
  const r = await fetch("/api/hub/" + op, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ pass: A.pass }, body || {})) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "서버 오류");
  return d;
}
function toast(t) { const el = document.createElement("div"); el.className = "toast"; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 3000); }

// ---------- 시작 ----------
async function boot() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/m/sw.js", { scope: "/m/" }).catch(() => {});
  try { A.info = await (await fetch("/api/hub/info")).json(); } catch { A.view = "offline"; return draw(); }
  if (!A.pass) { A.view = "pass"; return draw(); }
  if (!A.meId) return showPick();
  connect();
}
async function showPick(err) {
  try { const r = await api("users"); A.users = r.users; A.presence = r.presence; A.view = "pick"; A.err = err || ""; draw(); }
  catch (e) { LS.set("pass", ""); A.pass = ""; A.view = "pass"; A.err = e.message; draw(); }
}

// ---------- 연결 ----------
function connect() {
  if (A.ws) return;
  A.view = A.view === "boot" || A.view === "pick" ? "connecting" : A.view; draw();
  const ws = (A.ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws"));
  ws.onopen = () => { ws.send(JSON.stringify({ t: "hello", pass: A.pass, userId: A.meId, device: "mobile" })); ws._keep = setInterval(() => { try { ws.readyState === 1 && ws.send("ping"); } catch {} }, 45000); };
  ws.onmessage = (e) => { if (e.data === "pong") return; let d; try { d = JSON.parse(e.data); } catch { return; } onData(d); };
  ws.onclose = () => { clearInterval(ws._keep); A.ws = null; if (A.view === "pick" || A.view === "pass") return; A.lost = true; drawBar(); setTimeout(connect, Math.min(20000, 1500 * Math.pow(1.6, A.retry++))); };
}
const sendWs = (o) => { if (A.ws && A.ws.readyState === 1) A.ws.send(JSON.stringify(o)); else toast("연결이 끊겼어요. 다시 연결하는 중…"); };
document.addEventListener("visibilitychange", () => { sendWs({ t: "visible", visible: document.visibilityState === "visible" }); if (document.visibilityState === "visible" && !A.ws && A.meId) connect(); });

function onData(d) {
  if (d.t === "error") {
    if (d.code === "pass") { LS.set("pass", ""); A.pass = ""; A.view = "pass"; A.err = d.error; try { A.ws.close(); } catch {} return draw(); }
    if (d.code === "user") { LS.set("me", ""); A.meId = ""; try { A.ws.close(); } catch {} return showPick(d.error); }
    return;
  }
  if (d.t === "welcome") { A.me = d.me; A.users = d.users; A.presence = d.presence; A.unread = d.unread || {}; A.work = d.work || {}; A.lost = false; A.retry = 0; if (A.view === "connecting") A.view = "home"; draw(); return; }
  if (d.t === "presence") { A.presence = d.presence; A.users = d.users; const m = A.users.find((u) => u.id === A.meId); if (m) A.me = m; refresh(); return; }
  if (d.t === "work") { A.work[d.id] = d.work; refresh(); return; }
  if (d.t === "knock") { add(d.msg); knock(d.from); return; }
  if (d.t === "msg") { onMsg(d.msg); return; }
  if (d.t === "read") { A.peerRead[d.by] = d.ts; if (A.view === "chat" && A.open === d.by) drawChat(); return; }
  if (d.t === "typing") { A.typing[d.from] = Date.now(); if (A.view === "chat" && A.open === d.from) drawTyping(); return; }
  if (d.t === "cheer") { pop(d.from, "📣 응원을 보냈어요! 힘내요 💪"); buzz([60, 40, 60]); return; }
  if (d.t === "emo" && d.to === A.meId) { pop(d.id, d.emo); return; }
}
const keyOf = (m) => (m.to === "all" ? "all" : m.from === A.meId ? m.to : m.from);
function add(m) { const k = keyOf(m), arr = (A.chats[k] = A.chats[k] || []); if (!arr.some((x) => x.id === m.id)) arr.push(m); return k; }
function onMsg(m) {
  const k = add(m);
  if (m.from === A.meId) { if (A.view === "chat" && A.open === k) drawChat(); return; }
  if (A.view === "chat" && A.open === k && document.visibilityState === "visible") { sendWs({ t: "read", with: k }); drawChat(); return; }
  A.unread[k] = (A.unread[k] || 0) + 1;
  pop(m.from, (k === "all" ? "[전체] " : "") + m.text, k);
  ding(); buzz([50]);
  refresh();
}

// ---------- 소리·진동 ----------
let AC = null;
const ac = () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); } catch {} return AC; };
document.addEventListener("touchstart", ac, { once: true, passive: true }); document.addEventListener("click", ac, { once: true });
function ding() { const a = ac(); if (!a) return; [880, 1320].forEach((f, i) => { const t = a.currentTime + i * 0.09, o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.32); }); }
function knockSound() { const a = ac(); if (!a) return; [0, 0.17, 0.6, 0.77].forEach((d) => { const t = a.currentTime + d, o = a.createOscillator(), g = a.createGain(); o.type = "triangle"; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.12); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.18); }); }
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

// ---------- 노크 받기 ----------
function knock(from) {
  const u = user(from);
  knockSound(); buzz([120, 80, 120, 300, 120, 80, 120]);
  document.body.classList.remove("shake"); void document.body.offsetWidth; document.body.classList.add("shake");
  const el = document.createElement("div"); el.className = "knock";
  el.innerHTML = '<div class="kc"><div class="door">🚪</div><div class="kav">' + avatarSvg(u.avatar, "happy") + '</div><em>똑똑!</em><b>' + esc(u.name) + '님이 노크했어요</b><div class="kb"><button class="b pri" data-k="open">대화하기</button><button class="b" data-k="wave">👋</button><button class="b" data-k="busy">⛔ 바빠요</button></div></div>';
  document.body.appendChild(el);
  const close = () => el.remove();
  el.onclick = (e) => {
    const k = e.target.closest("[data-k]"); if (!k) { if (e.target === el) close(); return; }
    close();
    if (k.dataset.k === "open") openChat(from);
    if (k.dataset.k === "wave") sendWs({ t: "msg", to: from, text: "👋", kind: "emo" });
    if (k.dataset.k === "busy") sendWs({ t: "msg", to: from, text: "⛔ 지금은 바빠요. 조금 있다가 연락할게요!" });
  };
  if (!(A.view === "chat" && A.open === from)) A.unread[from] = (A.unread[from] || 0) + 1;
  refresh();
}
function pop(uid, text, k) {
  const u = user(uid), box = $("#pops");
  const el = document.createElement("div"); el.className = "pop";
  el.innerHTML = av(u.avatar, "happy") + "<div><b>" + esc(u.name) + "</b><span>" + esc(String(text).slice(0, 80)) + "</span></div>";
  el.onclick = () => { el.remove(); openChat(k || uid); };
  box.appendChild(el); setTimeout(() => el.remove(), 4500);
}

// ---------- 그리기 ----------
function draw() {
  const app = $("#app");
  if (A.view === "offline") { app.innerHTML = '<div class="center"><div class="big">📡</div><h2>팀 서버에 연결할 수 없어요</h2><p>사무실 팀 서버 PC가 켜져 있는지 확인해 주세요.</p><button class="b pri" id="retry">다시 시도</button></div>'; $("#retry").onclick = () => location.reload(); return; }
  if (A.view === "pass") {
    app.innerHTML = '<div class="center">' + av("worker-y", "happy", "hero") + '<h2 class="brandh">HYPER<em>FACTORY</em></h2><p>' + esc((A.info && A.info.name) || "팀") + ' 메신저예요.<br>팀 암호를 넣어 주세요.</p>' + (A.err ? '<div class="err">' + esc(A.err) + "</div>" : "") +
      '<input id="pw" type="password" placeholder="팀 암호" autocomplete="current-password"><button class="b pri" id="go">들어가기</button></div>';
    const go = async () => { A.pass = $("#pw").value.trim(); try { await api("users"); LS.set("pass", A.pass); showPick(); } catch (e) { A.err = e.message; A.pass = ""; draw(); } };
    $("#go").onclick = go; $("#pw").onkeydown = (e) => { if (e.key === "Enter") go(); };
    return;
  }
  if (A.view === "pick") return drawPick();
  if (A.view === "connecting" || A.view === "boot") { app.innerHTML = '<div class="center"><div class="spin"></div><p>들어가는 중…</p></div>'; return; }
  if (A.view === "chat") return drawChat();
  drawHome();
}
let pickSel = "", pickAv = "worker-y";
function drawPick() {
  const app = $("#app");
  if (!pickSel && A.meId) pickSel = A.meId;
  app.innerHTML = '<div class="pick"><h2>누구로 들어갈까요? 👋</h2>' + (A.err ? '<div class="err">' + esc(A.err) + "</div>" : "") + '<div class="pgrid">' +
    A.users.map((u) => { const p = A.presence[u.id]; return '<button class="pc' + (pickSel === u.id ? " on" : "") + '" data-u="' + u.id + '">' + avatarSvg(u.avatar, pickSel === u.id ? "happy" : "idle") + "<b>" + esc(u.name) + "</b><span>" + (p && p.online ? "🟢 접속 중" : "⚪ " + (agoText(u.lastSeen) || "")) + "</span></button>"; }).join("") +
    '<button class="pc new' + (pickSel === "new" ? " on" : "") + '" data-u="new"><span class="plus">＋</span><b>새로 만들기</b><span>처음 왔어요</span></button></div>' +
    (pickSel === "new" ? '<div class="newbox"><input id="nm" maxlength="20" placeholder="이름 (예: 이여진)"><div class="avs">' + AVATAR_LIST.map((a) => '<button class="avp' + (pickAv === a.id ? " on" : "") + '" data-av="' + a.id + '">' + avatarSvg(a.id, pickAv === a.id ? "happy" : "idle") + "</button>").join("") + "</div></div>" : "") +
    '<button class="b pri wide" id="go"' + (pickSel ? "" : " disabled") + ">들어가기</button></div>";
  app.querySelectorAll("[data-u]").forEach((b) => (b.onclick = () => { pickSel = b.dataset.u; drawPick(); }));
  app.querySelectorAll("[data-av]").forEach((b) => (b.onclick = () => { const n = $("#nm").value; pickAv = b.dataset.av; drawPick(); $("#nm").value = n; }));
  $("#go").onclick = async () => {
    try {
      if (pickSel === "new") { const name = $("#nm").value.trim(); if (!name) return toast("이름을 입력하세요"); const r = await api("join", { name, avatar: pickAv }); A.meId = r.user.id; }
      else A.meId = pickSel;
      LS.set("me", A.meId); A.err = ""; A.view = "connecting"; draw(); connect();
    } catch (e) { A.err = e.message; drawPick(); }
  };
}
function drawBar() { const b = $(".bar"); if (b) b.classList.toggle("lost", !!A.lost); }
function drawHome() {
  const me = A.me || user(A.meId);
  const list = others().sort((a, b) => ((A.presence[b.id] || {}).online ? 1 : 0) - ((A.presence[a.id] || {}).online ? 1 : 0) || a.name.localeCompare(b.name));
  const row = (u) => {
    const p = A.presence[u.id] || {}, st = presenceOf(p), n = A.unread[u.id] || 0;
    return '<div class="row ' + st + '" data-open="' + u.id + '"><span class="avw">' + av(u.avatar, st === "offline" ? "idle" : "happy") + '<i class="dot ' + st + '"></i></span><div class="rt"><b>' + esc(u.name) + (p.devices && p.devices.includes("pc") ? " 💻" : "") + "</b><span>" + (st === "offline" ? "⚪ " + (agoText(p.lastSeen) ? agoText(p.lastSeen) + " 접속" : "오프라인") : STATUS_LABEL[st] + (p.statusText ? " · " + esc(p.statusText) : "")) + "</span>" + (A.work[u.id] && A.work[u.id].pid ? '<span class="wk' + (A.work[u.id].active && st !== "offline" ? " on" : "") + '">' + esc(workLine(A.work[u.id])) + "</span>" : "") + "</div>" + (n ? '<i class="badge">' + n + "</i>" : "") + '<button class="kn" data-knock="' + u.id + '">🚪<span>노크</span></button></div>';
  };
  const online = list.filter((u) => (A.presence[u.id] || {}).online).length;
  $("#app").innerHTML = '<div class="bar' + (A.lost ? " lost" : "") + '">' + av(me.avatar, "happy", "me") + '<div class="bt"><b>' + esc(me.name) + '</b><select id="st">' + ["online", "away", "field", "busy"].map((k) => '<option value="' + k + '"' + ((me.status || "online") === k ? " selected" : "") + ">" + STATUS_LABEL[k] + "</option>").join("") + '</select></div><button class="ic" id="sw" title="다른 사용자">⇄</button></div>' +
    '<div class="lostline">연결이 끊겼어요. 다시 연결하는 중…</div>' + installBanner() + pushBanner() +
    '<div class="list"><div class="row all" data-open="all"><span class="avw"><span class="av allv">🏭</span></span><div class="rt"><b>전체방</b><span>팀 모두에게 · 접속 ' + (online + 1) + "명</span></div>" + (A.unread.all ? '<i class="badge">' + A.unread.all + "</i>" : "") + "</div>" +
    '<div class="sec">팀원 ' + list.length + "명 · 접속 " + online + "명</div>" + (list.length ? list.map(row).join("") : '<div class="empty">아직 다른 팀원이 없어요.</div>') + "</div>";
  $("#st").onchange = () => sendWs({ t: "status", status: $("#st").value });
  $("#sw").onclick = () => { LS.set("me", ""); A.meId = ""; A.me = null; try { A.ws && A.ws.close(); } catch {} A.ws = null; pickSel = ""; showPick(); };
  $("#app").querySelectorAll("[data-open]").forEach((r) => (r.onclick = (e) => { if (e.target.closest("[data-knock]")) return; openChat(r.dataset.open); }));
  $("#app").querySelectorAll("[data-knock]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); doKnock(b.dataset.knock); }));
  const ib = $("#inst"); if (ib) ib.onclick = () => ib.classList.toggle("open");
  const pb = $("#push"); if (pb) pb.onclick = subscribePush;
}
function refresh() { if (A.view === "home") drawHome(); else if (A.view === "chat") drawChatHead(); }
function doKnock(to) {
  sendWs({ t: "knock", to }); buzz([30]);
  const u = user(to), on = (A.presence[to] || {}).online;
  toast("🚪 " + u.name + "님에게 노크했어요" + (on ? "" : " (오프라인 — 들어오면 알려 줘요)"));
}
function installBanner() {
  if (isStandalone()) return "";
  return '<div class="inst" id="inst"><b>📲 앱처럼 설치하기</b><span>' + (isIOS() ? "Safari 아래쪽 <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b>를 누르세요. 설치해야 아이폰에서 알림을 받을 수 있어요." : "크롬 오른쪽 위 <b>⋮ 메뉴</b> → <b>홈 화면에 추가</b>(또는 앱 설치)를 누르세요.") + "</span></div>";
}
function pushBanner() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !A.info || !A.info.vapid) return "";
  if (LS.get("push") === A.meId) return "";
  if (isIOS() && !isStandalone()) return "";
  if (location.protocol !== "https:") return '<div class="inst warn"><b>🔕 알림은 https 주소에서만 켤 수 있어요</b><span>밖에서 쓰는 외부 주소(https://…)로 열면 알림을 켤 수 있어요.</span></div>';
  return '<button class="pushb" id="push">🔔 알림 켜기 — 앱을 닫아도 노크·메시지가 와요</button>';
}
function b64(s) { const p = "=".repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); }
async function subscribePush() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return toast("알림이 허용되지 않았어요. 휴대폰 설정에서 허용해 주세요.");
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(A.info.vapid) }));
    await api("push", { userId: A.meId, sub: sub.toJSON() });
    LS.set("push", A.meId); toast("🔔 알림을 켰어요!"); drawHome();
  } catch (e) { toast("알림을 켜지 못했어요: " + e.message); }
}

// ---------- 대화 ----------
async function openChat(k) {
  A.view = "chat"; A.open = k; drawChat();
  try { const r = await api("history", { me: A.meId, with: k }); A.chats[k] = r.messages; if (k !== "all") A.peerRead[k] = r.peerRead; } catch {}
  A.unread[k] = 0; sendWs({ t: "read", with: k }); drawChat();
}
function drawChatHead() {
  const h = $(".chead .ct span"); if (!h || !A.open || A.open === "all") return;
  const p = A.presence[A.open] || {};
  h.textContent = presenceOf(p) === "offline" ? "⚪ " + (agoText(p.lastSeen) || "오프라인") : STATUS_LABEL[presenceOf(p)];
}
function drawChat() {
  const k = A.open, all = k === "all", u = all ? null : user(k), msgs = A.chats[k] || [];
  const keep = $("#msg") ? $("#msg").value : "";
  let lastDay = "";
  const body = msgs.map((m) => {
    const mine = m.from === A.meId, f = user(m.from);
    const day = new Date(m.ts).toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
    const sep = day !== lastDay ? '<div class="day">' + day + "</div>" : ""; lastDay = day;
    if (m.kind === "knock") return sep + '<div class="kline">🚪 ' + esc(mine ? "내가 노크했어요" : f.name + "님이 노크했어요") + " · " + timeOf(m.ts) + "</div>";
    const read = mine && !all && A.peerRead[k] >= m.ts;
    return sep + '<div class="m' + (mine ? " mine" : "") + (m.kind === "emo" ? " emo" : "") + '">' + (!mine ? av(f.avatar, "idle", "s") : "") + '<div class="mb">' + (!mine && all ? "<em>" + esc(f.name) + "</em>" : "") + '<div class="mx">' + esc(m.text) + '</div></div><span class="mt">' + (read ? "<i>읽음</i>" : "") + timeOf(m.ts) + "</span></div>";
  }).join("");
  const p = u ? A.presence[u.id] || {} : {};
  $("#app").innerHTML = '<div class="chead"><button class="ic" id="back">‹</button>' + (all ? '<span class="av allv">🏭</span>' : av(u.avatar, "happy")) + '<div class="ct"><b>' + (all ? "전체방" : esc(u.name)) + "</b><span>" + (all ? "팀 모두에게" : presenceOf(p) === "offline" ? "⚪ " + (agoText(p.lastSeen) || "오프라인") : STATUS_LABEL[presenceOf(p)]) + "</span></div>" + (all ? "" : '<button class="kn" id="kn">🚪<span>노크</span></button>') + "</div>" +
    '<div class="msgs" id="msgs">' + (body || '<div class="empty">' + (all ? "전체방에 첫 인사를 남겨 보세요 👋" : esc(u.name) + "님과의 첫 대화예요.") + "</div>") + '<div class="typing"></div></div>' +
    '<div class="quick">' + ["👍", "❤️", "🎉", "😂", "🙏", "👀", "☕", "🔥"].map((e) => '<button data-e="' + e + '">' + e + "</button>").join("") + "</div>" +
    '<div class="inp"><textarea id="msg" rows="1" placeholder="메시지">' + esc(keep) + '</textarea><button class="b pri" id="send">보내기</button></div>';
  const box = $("#msgs"); box.scrollTop = box.scrollHeight;
  $("#back").onclick = () => { A.view = "home"; A.open = null; drawHome(); };
  if ($("#kn")) $("#kn").onclick = () => doKnock(k);
  const send = () => { const t = $("#msg").value.trim(); if (!t) return; $("#msg").value = ""; sendWs({ t: "msg", to: k, text: t }); };
  $("#send").onclick = send;
  $("#msg").oninput = () => { if (!all && Date.now() - (A.lastTyping || 0) > 2500) { A.lastTyping = Date.now(); sendWs({ t: "typing", to: k }); } };
  $("#app").querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => sendWs({ t: "msg", to: k, text: b.dataset.e, kind: "emo" })));
  drawTyping();
}
function drawTyping() { const el = $(".typing"); if (!el) return; const t = A.typing[A.open]; const on = t && Date.now() - t < 4000; el.textContent = on ? user(A.open).name + "님이 입력 중…" : ""; if (on) setTimeout(drawTyping, 4100); }

boot();
