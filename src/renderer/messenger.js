/* 팀 메신저 (PC) — 사용자 골라 들어오기 · 접속 표시 · 노크 · 1:1/전체 대화 · 이 PC를 팀 서버로
   네트워크는 로컬 프로그램(teamclient.js)이 맡고, 화면은 call("team:*")와 SSE(type:"team")로 주고받는다. */
/* global S, $, esc, ico, btn, call, toast, render, dialogBox, closeDialog, avatarSvg, AVATAR_LIST, STATUS_LABEL, presenceOf, agoText, ACT */

const TM = (window.TM = { state: "off", me: null, users: [], presence: {}, unread: {}, chats: {}, open: null, view: "list", hubs: [], cfg: {}, pos: {}, typing: {}, peerRead: {}, drawer: false, lastActive: Date.now(), autoAway: false });
const tmUser = (id) => TM.users.find((u) => u.id === id) || { id, name: "?", avatar: "worker-y" };
const tmOthers = () => TM.users.filter((u) => TM.me && u.id !== TM.me.id);
const tmOnline = () => tmOthers().filter((u) => TM.presence[u.id] && TM.presence[u.id].online);
const tmUnreadTotal = () => Object.values(TM.unread).reduce((a, b) => a + b, 0);
const av = (id, mood, cls) => '<span class="tav ' + (cls || "") + '">' + avatarSvg(id, mood) + "</span>";
const dot = (uid) => '<i class="tdot ' + presenceOf(TM.presence[uid]) + '"></i>';
const timeOf = (ts) => { const d = new Date(ts), h = d.getHours(); return (h < 12 ? "오전 " : "오후 ") + ((h % 12) || 12) + ":" + String(d.getMinutes()).padStart(2, "0"); };

// ---------- 시작 ----------
async function teamInit() {
  let st; try { st = await call("team:status"); } catch { return; }
  TM.cfg = st.cfg; TM.hubs = st.hubs || []; TM.state = st.state;
  if (st.welcome) applyWelcome(st.welcome);
  ensureDrawer();
  // 팀 서버를 쓰는 PC면 켤 때마다 "누구로 들어갈까요?"
  if (st.state !== "on" && (st.cfg.hasPass || st.cfg.hubEnabled) && !st.cfg.autoJoin) setTimeout(() => teamPicker(), 400);
  renderSideTeam();
}
window.addEventListener("DOMContentLoaded", () => setTimeout(teamInit, 300));

function applyWelcome(w) {
  TM.me = w.me; TM.users = w.users || []; TM.presence = w.presence || {}; TM.unread = w.unread || {}; TM.state = "on";
  TM.pos = w.pos || {};
  TM.work = w.work || {};
}
window.onTeamEvent = (d) => {
  if (d.ev === "found") { TM.hubs = d.hubs; renderSideTeam(); return; }
  if (d.ev === "state") {
    TM.state = d.state;
    if (d.state === "badPass") toast("팀 암호가 맞지 않습니다. 설정 → 팀 메신저에서 다시 넣어 주세요.", true);
    if (d.state === "needLogin") teamPicker();
    renderSideTeam(); renderDrawer(); return;
  }
  if (d.ev === "welcome") { applyWelcome(d.data); renderSideTeam(); renderDrawer(); renderWorkCards(); if (S.view === "factory") render(); sendVisible(); if (window.onTeamWelcome) window.onTeamWelcome(); return; }
  if (d.ev !== "data") return;
  const m = d.data;
  if (m.t === "presence") {
    const prev = TM.presence; TM.presence = m.presence; TM.users = m.users;
    for (const u of tmOthers()) { const was = prev[u.id] && prev[u.id].online, now = m.presence[u.id] && m.presence[u.id].online; if (!was && now && prev[u.id]) miniPop(u.id, "출근했어요 👋"); }
    renderSideTeam(); renderDrawer(); renderWorkCards(); return;
  }
  if (m.t === "work") { TM.work = TM.work || {}; TM.work[m.id] = m.work; renderWorkCards(); if (TM.view === "list") renderDrawer(); return; }
  if (m.t === "pos") { TM.pos[m.id] = { x: m.x, y: m.y, flip: m.flip, ts: Date.now() }; return; }
  if (m.t === "emo") { if (window.onTeamEmo) window.onTeamEmo(m.id, m.emo); return; }
  if (m.t === "cheer") { const u = tmUser(m.from); miniPop(m.from, "📣 응원을 보냈어요! 힘내요 💪"); if (window.onTeamEmo) window.onTeamEmo(m.from, "📣"); chimeT([660, 880, 1100]); notifyOs("📣 " + u.name, "응원을 보냈어요! 힘내요 💪"); return; }
  if (m.t === "typing") { TM.typing[m.from] = Date.now(); renderTyping(); return; }
  if (m.t === "read") { TM.peerRead[m.by] = m.ts; if (TM.open === m.by) renderChat(); return; }
  if (m.t === "readSelf") { if (TM.unread[m.with]) { TM.unread[m.with] = 0; renderSideTeam(); renderDrawer(); } return; }
  if (m.t === "knock") { addMsg(m.msg); knockFx(m.from); return; }
  if (m.t === "msg") { onMsg(m.msg); return; }
};

// ---------- 메시지 ----------
const keyOf = (msg) => (msg.to === "all" ? "all" : TM.me && msg.from === TM.me.id ? msg.to : msg.from);
function addMsg(msg) {
  const k = keyOf(msg);
  const arr = (TM.chats[k] = TM.chats[k] || []);
  if (!arr.some((x) => x.id === msg.id)) arr.push(msg);
  return k;
}
function onMsg(msg) {
  const k = addMsg(msg);
  const mine = TM.me && msg.from === TM.me.id;
  if (mine) { if (TM.open === k) renderChat(); return; }
  if (panelOpen() && TM.view === "chat" && TM.open === k && document.hasFocus()) { call("team:send", { t: "read", with: k }).catch(() => {}); renderChat(); return; }
  TM.unread[k] = (TM.unread[k] || 0) + 1;
  const u = tmUser(msg.from);
  miniPop(msg.from, (k === "all" ? "[전체] " : "") + msg.text, k);
  chimeT([880, 1320]);
  notifyOs("💬 " + u.name + (k === "all" ? " (전체방)" : ""), msg.text);
  renderSideTeam(); renderDrawer();
}
async function loadChat(k) {
  const r = await call("team:history", { with: k });
  TM.chats[k] = r.messages; if (k !== "all") TM.peerRead[k] = r.peerRead;
}

// ---------- 노크 ----------
let AC2 = null;
function audio() { if (window.HF_WIDGET) return null; AC2 = AC2 || new (window.AudioContext || window.webkitAudioContext)(); return AC2; }
function soundOk() { try { return localStorage.getItem("hsSound") !== "off"; } catch { return true; } }
function knockSound() {
  if (!soundOk()) return;
  try {
    const ac = audio();
    [0, 0.17, 0.6, 0.77].forEach((d) => {
      const t = ac.currentTime + d, o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      o.type = "triangle"; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
      f.type = "lowpass"; f.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(f).connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.18);
    });
  } catch {}
}
function chimeT(notes) {
  if (!soundOk()) return;
  try { const ac = audio(); notes.forEach((fq, i) => { const t = ac.currentTime + i * 0.09, o = ac.createOscillator(), g = ac.createGain(); o.type = "sine"; o.frequency.value = fq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.32); }); } catch {}
}
function notifyOs(title, body) {
  if (document.hasFocus() || !("Notification" in window)) return;
  try {
    if (Notification.permission === "granted") { const n = new Notification(title, { body: String(body || "").slice(0, 140), silent: true }); n.onclick = () => { window.focus(); }; }
    else if (Notification.permission !== "denied") Notification.requestPermission();
  } catch {}
}
function knockFx(from) {
  const u = tmUser(from);
  knockSound();
  document.body.classList.remove("tshake"); void document.body.offsetWidth; document.body.classList.add("tshake");
  setTimeout(() => document.body.classList.remove("tshake"), 900);
  notifyOs("🚪 똑똑!", u.name + "님이 노크했어요");
  const old = $("#tknock"); if (old) old.remove();
  const el = document.createElement("div");
  el.id = "tknock";
  el.innerHTML = '<div class="tk-door">🚪</div><div class="tk-av">' + avatarSvg(u.avatar, "happy") + '</div><div class="tk-t"><em>똑똑!</em><b>' + esc(u.name) + '님이 노크했어요</b></div><div class="tk-b"><button class="btn primary" data-tk="open">대화하기</button><button class="btn" data-tk="wave">👋 손 흔들기</button><button class="btn" data-tk="busy">⛔ 지금 바빠요</button></div>';
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("on"));
  const close = () => { el.classList.remove("on"); setTimeout(() => el.remove(), 300); };
  el.querySelector('[data-tk="open"]').onclick = () => { close(); teamOpen(from); };
  el.querySelector('[data-tk="wave"]').onclick = () => { close(); call("team:send", { t: "msg", to: from, text: "👋", kind: "emo" }).catch(() => {}); };
  el.querySelector('[data-tk="busy"]').onclick = () => { close(); call("team:send", { t: "msg", to: from, text: "⛔ 지금은 바빠요. 조금 있다가 연락할게요!" }).catch(() => {}); };
  setTimeout(() => { if (el.isConnected) close(); }, 15000);
  if (panelOpen() && TM.open === from) renderChat();
  TM.unread[from] = (TM.unread[from] || 0) + (panelOpen() && TM.open === from ? 0 : 1);
  renderSideTeam();
  if (window.onTeamEmo) window.onTeamEmo(from, "🚪");
}
async function teamKnock(to) {
  await call("team:send", { t: "knock", to });
  const u = tmUser(to);
  toast("🚪 " + u.name + "님에게 노크했어요" + (TM.presence[to] && TM.presence[to].online ? "" : " (지금 오프라인 — 들어오면 알림이 가요)"));
  if (window.onTeamKnockSent) window.onTeamKnockSent(to);
}
window.teamKnock = teamKnock;

// ---------- 작은 알림 ----------
function miniPop(uid, text, openKey) {
  const u = tmUser(uid);
  const box = $("#tpops") || (() => { const b = document.createElement("div"); b.id = "tpops"; document.body.appendChild(b); return b; })();
  const el = document.createElement("div");
  el.className = "tpop";
  el.innerHTML = av(u.avatar, "happy") + '<div><b>' + esc(u.name) + "</b><span>" + esc(String(text).slice(0, 90)) + "</span></div>";
  el.onclick = () => { el.remove(); teamOpen(openKey || uid); };
  box.appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, 5000);
}

// ---------- 사이드바 ----------
function teamSideHtml() {
  if (!TM.cfg.hasPass && !TM.cfg.hubEnabled && !TM.hubs.length) return "";
  if (TM.state !== "on" || !TM.me) {
    const label = TM.state === "connecting" ? "팀 서버에 연결 중…" : TM.state === "noHub" || TM.state === "lost" ? "팀 서버에 다시 연결하는 중…" : TM.hubs.length && !TM.cfg.hasPass ? "팀 서버를 찾았어요" : "팀 메신저 들어가기";
    return '<button class="tside off" data-act="teamPick"><span class="tside-i">💬</span><span>' + label + "</span></button>";
  }
  const on = tmOnline(), n = tmUnreadTotal();
  return '<button class="tside" data-act="teamToggle">' + av(TM.me.avatar, "happy", "me") + '<span class="tside-t"><b>' + esc(TM.me.name) + "</b><span>" + (STATUS_LABEL[TM.me.status] || STATUS_LABEL.online) + "</span></span>" +
    '<span class="tside-on">' + on.slice(0, 4).map((u) => av(u.avatar, "idle", "s")).join("") + "<em>" + on.length + "명</em></span>" + (n ? '<i class="tbadge">' + n + "</i>" : "") + "</button>";
}
window.teamSideHtml = teamSideHtml;
function renderSideTeam() { const s = $("#side .tside"); const html = teamSideHtml(); if (s) { const t = document.createElement("div"); t.innerHTML = html; if (t.firstChild) s.replaceWith(t.firstChild); else s.remove(); } else if (html && $("#side")) render(); }

// ---------- 서랍(목록·대화) ----------
const dockEl = () => document.getElementById("tdock");
const panelEl = () => dockEl() || $("#tdrawer");
// 하이퍼 메이트: 대화 목록(#tdock)과 대화방(#tchat2)을 나란히 (카카오톡처럼)
const splitEl = () => document.getElementById("tchat2");
const chatEl = () => splitEl() || panelEl();
const panelOpen = () => !!dockEl() || TM.drawer;
let tmBound = false;
function ensureDrawer() {
  if (!$("#tdrawer")) { const d = document.createElement("div"); d.id = "tdrawer"; document.body.appendChild(d); }
  if (tmBound) return; tmBound = true;
  const inChat = (e) => TM.view === "chat" && TM.open && e.target && e.target.closest && e.target.closest("#tdrawer, #tdock");
  document.addEventListener("paste", (e) => { if (!inChat(e)) return; const fs2 = [...((e.clipboardData && e.clipboardData.files) || [])]; if (!fs2.length) return; e.preventDefault(); e.stopPropagation(); chatFiles(fs2); }, true);
  document.addEventListener("dragover", (e) => { if (!inChat(e)) return; e.preventDefault(); const d = e.target.closest("#tdrawer, #tdock"); d && d.classList.add("tdragon"); }, true);
  document.addEventListener("dragleave", (e) => { const d = e.target && e.target.closest && e.target.closest("#tdrawer, #tdock"); if (d && !d.contains(e.relatedTarget)) d.classList.remove("tdragon"); }, true);
  document.addEventListener("drop", (e) => { if (!inChat(e) || !e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); const d = e.target.closest("#tdrawer, #tdock"); d && d.classList.remove("tdragon"); chatFiles(e.dataTransfer.files); }, true);
  document.addEventListener("click", (e) => { if (e.target.closest("#tdrawer, #tdock, #twork, #tchat2")) onDrawerClick(e); });
  document.addEventListener("keydown", (e) => {
    if (e.target.id === "tinput" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendInput(); }
  });
  document.addEventListener("input", (e) => { if (e.target.id === "tinput" && TM.open && TM.open !== "all") { const now = Date.now(); if (now - (TM.lastTyping || 0) > 2500) { TM.lastTyping = now; call("team:send", { t: "typing", to: TM.open }).catch(() => {}); } } });
}
function renderDrawer() {
  const dock = dockEl();
  const dr = $("#tdrawer"); if (dr) dr.classList.toggle("on", TM.drawer && !dock);
  const d = dock || dr; if (!d) return;
  if (!dock && !TM.drawer) return;
  if (TM.state !== "on" || !TM.me) { d.innerHTML = '<div class="tdh"><b>팀 메신저</b>' + (dock ? "" : '<button class="tx" data-t="close">✕</button>') + '</div><div class="tempty">팀 서버에 연결되어 있지 않아요.<br>' + '<button class="btn primary" data-t="pick">들어가기</button></div>'; return; }
  if (TM.view === "chat" && TM.open && !splitEl()) return renderChat();
  const me = TM.me;
  const row = (u) => {
    const p = TM.presence[u.id] || {}, st = presenceOf(p), n = TM.unread[u.id] || 0;
    const last = (TM.chats[u.id] || []).slice(-1)[0];
    return '<div class="trow ' + st + '" data-t="open" data-id="' + u.id + '">' + '<span class="tav-w">' + av(u.avatar, st === "offline" ? "idle" : "happy") + dot(u.id) + "</span>" +
      '<div class="tr-t"><b>' + esc(u.name) + (p.devices && p.devices.includes("mobile") ? ' <i class="tdev">📱</i>' : "") + "</b><span>" + (st === "offline" ? "⚪ " + (agoText(p.lastSeen) ? agoText(p.lastSeen) + " 접속" : "오프라인") : STATUS_LABEL[st] + (p.statusText ? " · " + esc(p.statusText) : "")) + "</span>" +
      (TM.work && TM.work[u.id] && TM.work[u.id].pid && window.workLine ? '<span class="tr-work' + (TM.work[u.id].active && st !== "offline" ? " on" : "") + '">' + esc(workLine(TM.work[u.id])) + "</span>" : "") +
      (last ? '<span class="tr-last">' + esc(last.kind === "knock" ? "🚪 노크" : last.text).slice(0, 40) + "</span>" : "") + "</div>" +
      '<div class="tr-r">' + (last ? '<span class="tr-tm">' + timeOf(last.ts) + "</span>" : "") + (n ? '<i class="tbadge">' + n + "</i>" : "") + "</div>" + '<button class="tknock" data-t="knock" data-id="' + u.id + '" title="노크하기">🚪<span>노크</span></button></div>';
  };
  const others = tmOthers().sort((a, b) => (TM.presence[b.id] && TM.presence[b.id].online ? 1 : 0) - (TM.presence[a.id] && TM.presence[a.id].online ? 1 : 0) || a.name.localeCompare(b.name));
  d.dataset.chat = ""; d.innerHTML = '<div class="tdh">' + av(me.avatar, "happy", "me") + '<div class="tdh-t"><b>' + esc(me.name) + '</b><select id="tstatus">' + ["online", "away", "field", "busy"].map((k) => '<option value="' + k + '"' + ((me.status || "online") === k ? " selected" : "") + ">" + STATUS_LABEL[k] + "</option>").join("") + "</select></div>" +
    '<button class="tx" data-t="pick" title="다른 사용자로">⇄</button>' + (dock ? "" : '<button class="tx" data-t="close">✕</button>') + "</div>" +
    '<div class="tlist"><div class="trow all" data-t="open" data-id="all"><span class="tav-w"><span class="tav allv">🏭</span></span><div class="tr-t"><b>전체방</b><span>팀 모두에게 · 접속 ' + (tmOnline().length + 1) + "명</span>" + ((TM.chats.all || []).length ? '<span class="tr-last">' + esc((() => { const l = TM.chats.all.slice(-1)[0], f = tmUser(l.from); return (f ? f.name + ": " : "") + (l.kind === "knock" ? "🚪 노크" : l.text); })()).slice(0, 44) + "</span>" : "") + "</div>" + '<div class="tr-r">' + ((TM.chats.all || []).length ? '<span class="tr-tm">' + timeOf(TM.chats.all.slice(-1)[0].ts) + "</span>" : "") + (TM.unread.all ? '<i class="tbadge">' + TM.unread.all + "</i>" : "") + "</div></div>" +
    '<div class="tsec">팀원 ' + others.length + "명</div>" + (others.length ? others.map(row).join("") : '<div class="tempty small">아직 다른 팀원이 없어요. 팀원 PC나 휴대폰에서 같은 팀 서버로 들어오면 여기 보여요.</div>') + "</div>";
  const sel = $("#tstatus", d); if (sel) sel.onchange = () => setStatus(sel.value);
  if (splitEl()) {
    d.querySelectorAll(".trow[data-id]").forEach((r) => r.classList.toggle("act", TM.view === "chat" && r.dataset.id === TM.open));
    if (TM.view === "chat" && TM.open) renderChat(); else if (window.fxRoomEmpty) fxRoomEmpty();
    if (window.fxListAfter) fxListAfter(d);
  }
}
function renderChat() {
  const d = chatEl(); if (!d || !TM.open) return;
  const k = TM.open, all = k === "all", u = all ? null : tmUser(k);
  const p = u ? TM.presence[u.id] || {} : {};
  const msgs = TM.chats[k] || [];
  let lastDay = "";
  const body = msgs.map((m) => {
    const mine = m.from === TM.me.id, from = tmUser(m.from);
    const day = new Date(m.ts).toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
    const sep = day !== lastDay ? '<div class="tday">' + day + "</div>" : ""; lastDay = day;
    if (m.kind === "knock") return sep + '<div class="tknockline">🚪 ' + esc(mine ? "내가 노크했어요" : from.name + "님이 노크했어요") + " · " + timeOf(m.ts) + "</div>";
    const read = mine && !all && TM.peerRead[k] >= m.ts;
    return sep + '<div class="tm ' + (mine ? "mine" : "") + (m.kind === "emo" ? " emo" : "") + '">' + (!mine ? av(from.avatar, "idle", "s") : "") + '<div class="tm-b">' + (!mine && all ? "<em>" + esc(from.name) + "</em>" : "") + '<div class="tm-x">' + esc(m.text) + '</div></div><span class="tm-time">' + (read ? "<i>읽음</i>" : "") + timeOf(m.ts) + "</span></div>";
  }).join("");
  // 같은 대화를 다시 그릴 때는 입력칸을 건드리지 않는다 (쓰던 글 · 한글 조합 그대로) — 말 목록만 새로
  const keepIn = d.querySelector("#tinput");
  if (keepIn && d.dataset.chat === k) {
    const box0 = $(".tmsgs", d), atEnd = box0.scrollHeight - box0.scrollTop - box0.clientHeight < 40;
    box0.innerHTML = (body || '<div class="tempty small">' + (all ? "전체방에 첫 인사를 남겨 보세요 👋" : esc(u.name) + "님과의 첫 대화예요. 노크로 먼저 불러도 좋아요!") + "</div>") + '<div class="ttyping"></div>';
    if (atEnd) box0.scrollTop = box0.scrollHeight; renderTyping(); return;
  }
  d.dataset.chat = k;
  d.innerHTML = '<div class="tdh"><button class="tx" data-t="back">‹</button>' + (all ? '<span class="tav allv">🏭</span>' : '<span class="tav-w">' + av(u.avatar, "happy") + dot(u.id) + "</span>") +
    '<div class="tdh-t"><b>' + (all ? "전체방" : esc(u.name)) + "</b><span>" + (all ? "팀 모두에게" : presenceOf(p) === "offline" ? "⚪ " + (agoText(p.lastSeen) || "오프라인") : STATUS_LABEL[presenceOf(p)]) + '</span></div>' +
    (all ? "" : '<button class="tknock" data-t="knock" data-id="' + u.id + '">🚪<span>노크</span></button>') + (dockEl() ? "" : '<button class="tx" data-t="close">✕</button>') + "</div>" +
    '<div class="tmsgs">' + (body || '<div class="tempty small">' + (all ? "전체방에 첫 인사를 남겨 보세요 👋" : esc(u.name) + "님과의 첫 대화예요. 노크로 먼저 불러도 좋아요!") + "</div>") + '<div class="ttyping"></div></div>' +
    '<div class="tquick">' + ["👍", "❤️", "🎉", "😂", "🙏", "👀", "☕", "🔥"].map((e) => '<button data-t="emo" data-e="' + e + '">' + e + "</button>").join("") + "</div>" +
    '<div class="tin"><button class="tclip" data-t="attach" title="파일 보내기 (여러 개 · 용량 제한 없음)" aria-label="파일 보내기">📎</button><textarea id="tinput" rows="1" placeholder="메시지 입력" title="파일은 Ctrl+V 붙여넣기나 끌어다 놓기 (용량 제한 없음)"></textarea><button class="btn primary tsend" data-t="send" title="전송 (Enter)" aria-label="전송">' + ico("send") + "</button></div>";
  const box = $(".tmsgs", d); box.scrollTop = box.scrollHeight;
  renderTyping();
  if (TM.focusChat || !dockEl()) { const want = TM.focusChat; setTimeout(() => { const i = $("#tinput"); if (i && i.offsetParent && (want || !(window.userBusyTyping && userBusyTyping(i)))) i.focus(); TM.focusChat = false; }, 30); }
}
function renderTyping() {
  const el = $("#tdrawer .ttyping, #tdock .ttyping"); if (!el || !TM.open) return;
  const t = TM.typing[TM.open];
  const on = t && Date.now() - t < 4000;
  el.textContent = on ? tmUser(TM.open).name + "님이 입력 중…" : "";
  if (on) setTimeout(renderTyping, 4100);
}
async function teamOpen(k) {
  if (TM.state !== "on") return teamPicker();
  TM.drawer = !dockEl(); TM.view = "chat"; TM.open = k; TM.focusChat = true;
  ensureDrawer(); renderDrawer();
  try { await loadChat(k); } catch {}
  TM.unread[k] = 0; call("team:send", { t: "read", with: k }).catch(() => {});
  renderChat(); renderSideTeam();
  try { if (window.dropShowQuiet) dropShowQuiet(k); } catch {} // 알림 없이 온 상자는 채팅을 볼 때 연다
}
window.teamOpen = teamOpen;
// 대화방에서 바로 파일 보내기 — 붙여넣기 · 끌어다 놓기 · 📎. 받는 사람이 받기를 누르면 팀 서버를 거쳐 바로 전송(서버에 남지 않음)
async function chatFiles(list) {
  const files = [...(list || [])]; if (!files.length || !TM.open) return;
  const k = TM.open, to = k === "all" ? tmOthers().map((u) => u.id) : [k];
  if (!to.length) return toast("보낼 팀원이 없어요.", true);
  const tot = files.reduce((a, f) => a + (f.size || 0), 0), mb = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + "GB" : n >= 1048576 ? Math.round(n / 1048576) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB");
  const notify = await askDropNotify(k === "all" ? "팀원 " + to.length + "명" : tmUser(k).name + "님", files.length, mb(tot)); if (notify == null) return;
  let paths = [];
  try { paths = await busy("파일 " + files.length + "개 (" + mb(tot) + ")를 보낼 준비 중…", () => Promise.all(files.map((f) => upload(f, f.name)))); } catch { return; }
  for (const id of to) { try { await call("drop:send", { to: id, paths, note: "", notify }); } catch (e) { toast((tmUser(id).name || "") + "님에게 보내지 못했어요: " + e.message, true); } }
  call("team:send", { t: "msg", to: k, text: "📦 파일 " + files.length + "개 보냄 · " + mb(tot) + (notify ? "" : " (채팅 확인할 때 받기)") + "\n" + files.slice(0, 5).map((f) => "· " + f.name).join("\n") + (files.length > 5 ? "\n외 " + (files.length - 5) + "개" : "") }).catch(() => {});
  toast((k === "all" ? "팀원 " + to.length + "명에게" : tmUser(k).name + "님에게") + (notify ? " 알림과 함께 보냈어요. 상자를 열면 전송돼요." : " 조용히 보냈어요. 채팅을 확인할 때 받게 돼요."));
}
// 채팅에서 파일을 보낼 때 — 받는 사람에게 바로 알릴지, 채팅을 확인할 때 받게 할지 보내는 사람이 고른다
function askDropNotify(who, n, sz) {
  return new Promise((res) => {
    let done = false; const fin = (v) => { if (done) return; done = true; closeDialog(); res(v); };
    const m = dialogBox('<h3>📦 파일 ' + n + '개 보내기 · ' + esc(sz) + '</h3><p class="muted">' + esc(who) + '에게 어떻게 보낼까요?</p>' +
      '<div class="dnoti big"><button class="dnb" data-v="1"><b>🔔 알림 주기</b><small>지금 바로 노크와 알림이 가요. 상대가 바로 받을 수 있어요.</small></button>' +
      '<button class="dnb" data-v="0"><b>🔕 알림 주지 않기</b><small>조용히 상자함에 넣어 둬요. 상대가 이 채팅을 열어 볼 때 받게 돼요.</small></button></div>' +
      '<div class="row end"><button class="btn ghost" data-v="x">취소</button></div>');
    m.querySelectorAll("[data-v]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); const v = b.dataset.v; fin(v === "x" ? null : v === "1"); }));
    const obs = setInterval(() => { if (done) return clearInterval(obs); if (m.classList.contains("hidden") || !m.querySelector(".dnb")) { clearInterval(obs); fin(null); } }, 300);
  });
}
window.chatFiles = chatFiles;
function sendInput() {
  const i = $("#tinput"); if (!i) return;
  const text = i.value.trim(); if (!text) return;
  i.value = "";
  call("team:send", { t: "msg", to: TM.open, text }).catch(() => {});
}
async function onDrawerClick(e) {
  const b = e.target.closest("[data-t]"); if (!b) return;
  const t = b.dataset.t;
  if (t === "close") { TM.drawer = false; renderDrawer(); }
  else if (t === "openpj") { const w = TM.work && TM.me ? TM.work[TM.me.id] : null; if (w && w.pid && window.openProject) openProject(w.pid); }
  else if (t === "back") { TM.view = "list"; TM.open = null; renderDrawer(); if (window.fxRoomEmpty && splitEl()) fxRoomEmpty(); }
  else if (t === "pick") { TM.drawer = false; renderDrawer(); teamPicker(); }
  else if (t === "knock") { e.stopPropagation(); teamKnock(b.dataset.id).catch(() => {}); }
  else if (t === "open") teamOpen(b.dataset.id);
  else if (t === "send") sendInput();
  else if (t === "attach") { const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.onchange = () => chatFiles(i.files); i.click(); }
  else if (t === "emo") call("team:send", { t: "msg", to: TM.open, text: b.dataset.e, kind: "emo" }).catch(() => {});
}
async function setStatus(s, auto) {
  TM.autoAway = !!auto;
  try { await call("team:send", { t: "status", status: s }); if (TM.me) TM.me.status = s; renderSideTeam(); } catch {}
}
function sendVisible() { if (TM.state === "on") call("team:send", { t: "visible", visible: document.hasFocus() }).catch(() => {}); }
window.addEventListener("focus", sendVisible); window.addEventListener("blur", sendVisible);
// 10분 동안 입력이 없으면 자동으로 '자리 비움', 돌아오면 다시 '접속 중'
["mousemove", "keydown", "mousedown"].forEach((ev) => window.addEventListener(ev, () => { TM.lastActive = Date.now(); if (TM.autoAway && TM.me && TM.me.status === "away") setStatus("online"); }, { passive: true }));
setInterval(() => { if (TM.state === "on" && TM.me && (TM.me.status || "online") === "online" && Date.now() - TM.lastActive > 10 * 60e3) setStatus("away", true); }, 30000);

// ---------- 누구로 들어갈까요? ----------
async function teamPicker(err) {
  let st; try { st = await call("team:status"); } catch { return; }
  TM.cfg = st.cfg; TM.hubs = st.hubs || [];
  let users = null, error = err || "";
  if (st.cfg.hasPass) { try { const r = await call("team:users"); users = r.users; TM.presence = Object.assign({}, r.presence, TM.presence); } catch (e) { error = e.message; } }
  const lastId = st.cfg.meId;
  if (!users) {
    const found = TM.hubs.map((h) => '<button class="btn" data-hub="' + esc(h.urls[0] || "") + '">' + esc(h.name) + " · " + esc((h.urls[0] || "").replace("http://", "")) + "</button>").join("");
    const m = dialogBox('<h2>팀 메신저 들어가기</h2><p class="sub">하이퍼 메이트 <b>팀 암호</b>를 넣으면 들어갈 수 있어요.</p>' +
      (error ? '<div class="note err">' + esc(error) + "</div>" : "") +
      (found ? '<div class="tfound"><span class="muted">찾은 팀 서버</span>' + found + "</div>" : '<div class="note">' + (TM.hubs.length ? "" : "웹 팀 서버 주소가 미리 들어가 있어요. 팀 암호만 넣으면 어디서든 들어갈 수 있어요.") + "</div>") +
      '<label class="f"><span>팀 서버 주소 (자동으로 찾으면 비워 둬도 돼요)</span><input id="tpUrl" placeholder="예: http://192.168.0.20:4180 또는 https://…ts.net" value="' + esc(st.cfg.serverUrl || st.cfg.publicUrl || st.cfg.hubUrl || st.cfg.defaultServer || "") + '"></label>' +
      '<label class="f"><span>팀 암호</span><input id="tpPass" type="password" placeholder="팀 서버를 켠 사람이 정한 암호"></label>' +
      '<div class="row end"><button class="btn" id="tpNo">나중에</button><button class="btn primary" id="tpGo">들어가기</button></div>', "");
    m.querySelectorAll("[data-hub]").forEach((b) => (b.onclick = () => { $("#tpUrl", m).value = b.dataset.hub; $("#tpPass", m).focus(); }));
    $("#tpNo", m).onclick = closeDialog;
    $("#tpGo", m).onclick = async () => {
      const go = $("#tpGo", m); go.disabled = true; go.textContent = "확인 중…";
      try { await call("team:setServer", { url: $("#tpUrl", m).value, pass: $("#tpPass", m).value }); closeDialog(); teamPicker(); }
      catch (e) { go.disabled = false; go.textContent = "들어가기"; let n = $(".note.err", m); if (!n) { n = document.createElement("div"); n.className = "note err"; $("#tpPass", m).closest("label").after(n); } n.textContent = e.message || "들어가지 못했어요."; }
    };
    return;
  }
  let sel = users.some((u) => u.id === lastId) ? lastId : "";
  let avPick = "worker-y";
  const draw = () => {
    const cards = users.map((u) => { const p = TM.presence[u.id]; const onl = p && p.online; return '<button class="tpick' + (sel === u.id ? " on" : "") + '" data-u="' + u.id + '">' + avatarSvg(u.avatar, sel === u.id ? "happy" : "idle") + "<b>" + esc(u.name) + "</b><span>" + (onl ? "🟢 접속 중" : "⚪ " + (agoText(u.lastSeen) || "처음")) + "</span></button>"; }).join("");
    const m = dialogBox('<h2>누구로 들어갈까요? 👋</h2><p class="sub">고른 사람으로 팀 메신저와 공장에 들어가요. 처음이면 <b>새로 만들기</b>로 이름과 캐릭터를 정해요.</p>' +
      '<div class="tpicks">' + cards + '<button class="tpick new' + (sel === "new" ? " on" : "") + '" data-u="new"><span class="plus">＋</span><b>새로 만들기</b><span>처음 왔어요</span></button></div>' +
      (sel === "new" ? '<div class="tnew"><label class="f"><span>이름 (팀에서 부르는 이름)</span><input id="tnName" maxlength="20" placeholder="예: 이여진"></label><div class="tavs">' +
        AVATAR_LIST.map((a) => '<button class="tavp' + (a.id === avPick ? " on" : "") + '" data-av="' + a.id + '" title="' + esc(a.name) + '">' + avatarSvg(a.id, a.id === avPick ? "happy" : "idle") + "</button>").join("") + "</div></div>" : "") +
      '<label class="chk"><input type="checkbox" id="tpAuto"' + (st.cfg.autoJoin ? " checked" : "") + '> 다음부터 묻지 않고 이 사람으로 바로 들어가기</label>' +
      '<div class="row spread"><button class="btn" id="tpServer">팀 서버·암호 바꾸기</button><div class="row"><button class="btn" id="tpNo">나중에</button><button class="btn primary" id="tpGo"' + (sel ? "" : " disabled") + '>들어가기</button></div></div>', "wide");
    m.querySelectorAll("[data-u]").forEach((b) => (b.onclick = () => { sel = b.dataset.u; draw(); }));
    m.querySelectorAll("[data-av]").forEach((b) => (b.onclick = () => { avPick = b.dataset.av; const name = $("#tnName", m).value; draw(); $("#tnName").value = name; }));
    $("#tpNo", m).onclick = closeDialog;
    $("#tpServer", m).onclick = () => { closeDialog(); users = null; teamPickerServer(); };
    $("#tpGo", m).onclick = async () => {
      const auto = $("#tpAuto", m).checked;
      try {
        if (sel === "new") { const name = $("#tnName", m).value.trim(); if (!name) return toast("이름을 입력하세요.", true); await call("team:join", { name, avatar: avPick }); await call("team:pick", { userId: (await call("team:status")).cfg.meId, autoJoin: auto }); }
        else await call("team:pick", { userId: sel, autoJoin: auto });
        closeDialog(); toast("팀 메신저에 들어가는 중…");
      } catch {}
    };
  };
  draw();
}
function teamPickerServer() { TM.cfg.hasPass = false; call("team:setServer", { pass: "" }).catch(() => {}).finally(() => teamPicker()); }
window.teamPicker = teamPicker;

Object.assign(ACT, {
  teamPick() { teamPicker(); },
  teamToggle() { if (dockEl()) { TM.view = "list"; TM.open = null; renderDrawer(); return; } if (S.view !== "factory" && S.view !== "project") { S.view = "factory"; render(); return; } TM.drawer = !TM.drawer; if (TM.drawer) { TM.view = "list"; TM.open = null; } ensureDrawer(); renderDrawer(); },
});

// ---------- 설정: 팀 메신저 / 이 PC를 팀 서버로 ----------
function teamSettingsHtml() {
  const c = TM.cfg || {};
  const conn = TM.state === "on" && TM.me ? "🟢 " + esc(TM.me.name) + "(으)로 접속 중" : { connecting: "연결 중…", noHub: "팀 서버에 연결 못 함 (인터넷 확인)", lost: "연결이 끊겨 다시 찾는 중", badPass: "팀 암호가 맞지 않음", needLogin: "사용자를 골라야 함" }[TM.state] || "꺼짐";
  return '<h2>팀 메신저</h2><div class="card"><div class="row spread"><div><b>' + conn + '</b><p class="muted">같은 네트워크면 팀 서버를 자동으로 찾고, 밖에서는 외부 주소로 들어갑니다.' + (c.publicUrl ? " 외부 주소: " + esc(c.publicUrl) : "") + '</p></div><div class="row">' +
    '<button class="btn" data-act="teamPick">사용자 고르기</button>' + (TM.state === "on" ? '<button class="btn" data-act="teamLogout">나가기</button>' : "") + "</div></div></div>" +
    '<div class="card thubcard" id="thubCard"><div class="row spread"><div><b>이 PC를 팀 서버로 쓰기</b><p class="muted">사무실에서 항상 켜 두는 PC 한 대만 켜면 됩니다. 켜 두면 창을 닫아도 트레이(맥은 메뉴 막대)에서 계속 돌아가고, 컴퓨터를 켜면 자동으로 시작해요.</p></div>' +
    '<button class="btn ' + (c.hubEnabled ? "danger" : "primary") + '" data-act="hubToggle">' + (c.hubEnabled ? "서버 끄기" : "서버 켜기") + '</button></div><div id="thubBody"></div></div>';
}
window.teamSettingsHtml = teamSettingsHtml;
// 휴대폰으로 전체 작업 화면 (팀 서버 주소 + /pc/) — 팀 암호로 들어간다
function qrImg(url) { try { const q = qrcode(0, "M"); q.addData(url); q.make(); return '<img class="pcqr" src="' + q.createDataURL(5, 2) + '" alt="QR">'; } catch { return ""; } }
function phoneBlock(h) {
  const urls = [].concat(h.publicUrl ? [h.publicUrl + "/pc/"] : [], (h.lan || []).map((u) => u + "/pc/"));
  if (!urls.length) return "";
  const main = urls[0];
  return '<div class="thub-addr pcbox"><b>📱 휴대폰으로 전체 작업 화면 쓰기</b>' +
    '<div class="pcrow">' + qrImg(main) + '<div class="grow"><span class="muted">휴대폰 카메라로 QR을 찍거나 주소를 열고 <b>팀 암호</b>를 넣으면, 이 PC의 하이퍼 플로우를 휴대폰에서 그대로 써요. 생성·Flow·파일은 모두 이 PC에서 돌아가요.</span>' +
    urls.map((u, i) => "<code>" + esc(u) + "</code>" + (i === 0 && h.publicUrl ? ' <span class="muted">밖에서도</span>' : i === (h.publicUrl ? 1 : 0) ? ' <span class="muted">같은 와이파이</span>' : "")).join("") +
    '<span class="muted">' + (h.publicUrl ? "외부 주소는 https라서 밖에서도 안전하게 들어와요." : "밖(현장)에서도 쓰려면 아래 '외부 연결 방법'을 켜 주세요.") + " 이 PC와 하이퍼 플로우가 켜져 있어야 해요." + (h.pcSessions ? " · 로그인한 휴대폰 " + h.pcSessions + "대" : "") + "</span></div></div></div>";
}
async function fillHubCard() {
  const el = $("#thubBody"); if (!el) return;
  if (!TM.cfg.hubEnabled) { el.innerHTML = ""; return; }
  let h; try { h = await call("hub:status"); } catch { return; }
  const users = await call("hub:users").catch(() => []);
  el.innerHTML = '<div class="thub">' +
    '<div class="thub-s"><span class="okc">● 실행 중</span> 팀원 ' + h.users + "명 · 지금 접속 " + h.online + "명" + (h.push ? " · 휴대폰 알림 가능" : "") + "</div>" +
    '<div class="cols"><label class="f"><span>팀 이름</span><input id="hbName" value="' + esc(h.name) + '"></label><label class="f"><span>팀 암호 바꾸기 (비워 두면 그대로)</span><input id="hbPass" type="password" placeholder="새 암호"></label></div>' +
    '<div class="thub-addr"><b>사무실 안 주소</b>' + h.lan.map((u) => "<code>" + esc(u) + "</code>").join("") + '<span class="muted">휴대폰을 같은 와이파이에 두고 주소 뒤에 <code>/m/</code>을 붙여 열면 휴대폰 메신저가 열려요.</span></div>' +
    phoneBlock(h) +
    '<div class="thub-addr"><b>밖(현장)에서 들어오는 외부 주소</b>' +
    '<label class="f"><span>외부 연결 방법</span><select id="hbTunnel"><option value="none"' + (h.tunnel === "none" ? " selected" : "") + '>사용 안 함 (사무실 안에서만)</option><option value="tailscale"' + (h.tunnel === "tailscale" ? " selected" : "") + ">Tailscale Funnel" + (h.tools.tailscale ? " (설치됨)" : " (설치 필요)") + '</option><option value="cloudflared"' + (h.tunnel === "cloudflared" ? " selected" : "") + ">Cloudflare 터널" + (h.tools.cloudflared ? " (설치됨)" : " (설치 필요)") + "</option></select></label>" +
    '<div id="hbCf" class="' + (h.tunnel === "cloudflared" ? "" : "hidden") + '"><label class="f"><span>Cloudflare 터널 토큰' + (h.hasCfToken ? " (저장됨)" : "") + '</span><input id="hbToken" type="password" placeholder="Cloudflare 대시보드에서 받은 토큰"></label></div>' +
    '<label class="f"><span>외부 주소 (https://…) — Tailscale은 자동으로 채워져요</span><input id="hbUrl" value="' + esc(h.publicUrl || "") + '" placeholder="https://"></label>' +
    (h.publicUrl ? '<span class="muted">휴대폰 메신저: <code>' + esc(h.publicUrl) + "/m/</code> — 이 주소를 팀원 휴대폰에서 열고 홈 화면에 추가하세요.</span>" : "") + "</div>" +
    '<div class="row end"><button class="btn primary" data-act="hubSave">저장</button></div>' +
    (users.length ? '<div class="thub-users"><b>등록된 팀원</b>' + users.map((u) => '<span class="thu">' + avatarSvg(u.avatar, "idle") + esc(u.name) + '<button class="tx" data-act="hubRemove" data-id="' + u.id + '" title="삭제">✕</button></span>').join("") + "</div>" : "") + "</div>";
  const sel = $("#hbTunnel"); if (sel) sel.onchange = () => $("#hbCf").classList.toggle("hidden", sel.value !== "cloudflared");
}
window.fillHubCard = fillHubCard;
Object.assign(ACT, {
  async teamLogout() { await call("team:logout"); TM.state = "off"; TM.me = null; render(); },
  async hubToggle() {
    if (TM.cfg.hubEnabled) { if (!confirm("팀 서버를 끄면 팀원 모두 연결이 끊깁니다. 끌까요?")) return; await call("hub:enable", { on: false }); TM.cfg.hubEnabled = false; render(); return; }
    const m = dialogBox('<h2>이 PC를 팀 서버로 켜기</h2><p class="sub">팀원들이 들어올 때 쓸 <b>팀 암호</b>를 정해 주세요. 사무실에서 항상 켜 두는 PC에서만 켜면 됩니다.</p>' +
      '<label class="f"><span>팀 이름</span><input id="hnName" value="우리 팀"></label><label class="f"><span>팀 암호 (팀원에게 알려 줄 암호, 4자 이상)</span><input id="hnPass" type="password"></label>' +
      '<div class="note">윈도우에서 "방화벽 허용" 창이 뜨면 <b>개인 네트워크 허용</b>을 눌러 주세요. 그래야 다른 PC가 이 서버를 찾을 수 있어요.</div>' +
      '<div class="row end"><button class="btn" id="hnNo">취소</button><button class="btn primary" id="hnGo">서버 켜기</button></div>');
    $("#hnNo", m).onclick = closeDialog;
    $("#hnGo", m).onclick = async () => {
      const pass = $("#hnPass", m).value.trim();
      if (pass.length < 4) return toast("팀 암호는 4자 이상으로 정해 주세요.", true);
      try { await call("hub:enable", { on: true, name: $("#hnName", m).value, pass }); closeDialog(); TM.cfg.hubEnabled = true; TM.cfg.hasPass = true; toast("팀 서버를 켰어요. 이제 이 PC에서 나를 고르세요."); render(); setTimeout(() => teamPicker(), 600); } catch {}
    };
  },
  async hubSave() {
    const p = { name: $("#hbName").value, tunnel: $("#hbTunnel").value, publicUrl: $("#hbUrl").value };
    const pass = $("#hbPass").value.trim(); if (pass) { if (pass.length < 4) return toast("팀 암호는 4자 이상으로 정해 주세요.", true); p.pass = pass; }
    const tok = $("#hbToken") && $("#hbToken").value.trim(); if (tok) p.cfToken = tok;
    await call("hub:configure", p);
    if (pass) await call("team:setServer", { pass });
    toast("팀 서버 설정을 저장했어요."); fillHubCard();
  },
  async hubRemove({ id }) { if (!confirm("이 팀원을 목록에서 지울까요? (대화 기록은 남아요)")) return; await call("hub:removeUser", { id }); fillHubCard(); },
});

// ---------- 하이퍼 메이트 아래: 팀원별 작업 카드 ----------
function teamWorkCardsHtml() {
  if (!(TM.state === "on" && TM.me)) return "";
  const users = TM.users.slice().sort((a, b) => (a.id === TM.me.id ? -1 : b.id === TM.me.id ? 1 : ((TM.presence[b.id] || {}).online ? 1 : 0) - ((TM.presence[a.id] || {}).online ? 1 : 0)));
  const ST5 = ["lab", "plan", "gen", "review", "dock"], NM = ["방향", "컷", "생성", "고르기", "보관"];
  return '<div class="twcards">' + users.map((u) => {
    const p = TM.presence[u.id] || {}, st = presenceOf(p), w = (TM.work || {})[u.id], me = u.id === TM.me.id;
    const steps = w && w.pid ? '<div class="twsteps">' + ST5.map((k, i) => { const v = (w.P || {})[k] || 0, cur = w.stage === k; return '<span class="tws' + (v >= 100 ? " done" : cur ? " cur" : "") + '"><i data-w="' + v + '"></i><b>' + NM[i] + "</b></span>"; }).join("") + "</div>" : "";
    return '<div class="twcard ' + st + (me ? " me" : "") + '"><div class="twh"><span class="tav-w">' + av(u.avatar, w && w.busy && w.active ? "work" : st === "offline" ? "idle" : "happy") + dot(u.id) + '</span><div class="twt"><b>' + esc(u.name) + (me ? " (나)" : "") + "</b><span>" + (st === "offline" ? "⚪ " + (agoText(p.lastSeen) || "오프라인") : STATUS_LABEL[st]) + "</span></div>" +
      (me ? (w && w.pid ? '<button class="tknock" data-t="openpj">열기</button>' : "") : '<button class="tknock" data-t="knock" data-id="' + u.id + '">🚪<span>노크</span></button><button class="tknock alt" data-t="open" data-id="' + u.id + '">💬</button>') + "</div>" +
      '<div class="twp">' + (w && w.pid ? "<b>" + esc(w.name) + "</b><span>" + (w.active && st !== "offline" ? (w.busy ? "🎨 그리는 중 · " : "작업 중 · ") : "최근 · ") + (STAGE_LABEL[w.stage] || "") + " · " + (w.total || 0) + "%</span>" : '<span class="muted">' + (me ? "프로젝트를 열면 여기와 팀원 화면에 작업 상황이 보여요." : "아직 공유된 작업이 없어요.") + "</span>") + "</div>" + steps + "</div>";
  }).join("") + "</div>";
}
function renderWorkCards() {
  const el = document.getElementById("twork"); if (!el) return;
  el.innerHTML = teamWorkCardsHtml();
  el.querySelectorAll("[data-w]").forEach((i) => i.style.setProperty("--w", i.dataset.w + "%"));
}
window.renderWorkCards = renderWorkCards;
window.teamWorkCardsHtml = teamWorkCardsHtml;
const _onWelcome = window.onTeamWelcome;
document.addEventListener("hs-team-refresh", renderWorkCards);
setInterval(() => { if (document.getElementById("twork")) renderWorkCards(); }, 30000);

// ---------- 하이퍼 메이트 화면 (앱 첫 화면, 팀 공간) ----------
function viewFactory() {
  const on = TM.state === "on" && TM.me;
  return '<div class="row spread hfhead"><div><h1>' + (arcadeOn() ? "하이퍼 메이트" : "팀 현황") + '</h1><p class="sub">팀 모두가 같이 쓰는 공간이에요. 팀원이 어떤 프로젝트를 몇 단계까지 했는지 보이고, 옆 메신저로 바로 대화하거나 노크할 수 있어요.</p></div>' +
    '<div class="row">' + '<button class="btn" data-nav="projects">📁 프로젝트 열기</button>' + "</div></div>" +
    '<div class="hfwrap' + (hfFolded() ? " fold" : "") + '"><div class="hfmain">' + (arcadeOn() ? teamFactory({ global: true }) : "") + '<h2 class="hfh2">팀원 작업 현황</h2><div id="twork">' + (on ? "" : '<div class="card muted">팀 메신저에 들어가면 팀원들의 작업 현황이 여기 보여요.</div>') + "</div></div>" +
    '<div class="hfside"><button class="hffold" data-act="hfFold" title="메신저 접기/펼치기">' + (hfFolded() ? "💬<span>메신저</span>" + (tmUnreadTotal() ? "<i>" + tmUnreadTotal() + "</i>" : "") : "»") + '</button><div id="tdock" class="tdock"></div></div></div>';
}
window.viewFactory = viewFactory;
function hfFolded() { try { return localStorage.getItem("hsHfFold") === "1"; } catch { return false; } }
ACT.hfFold = () => { try { localStorage.setItem("hsHfFold", hfFolded() ? "0" : "1"); } catch {} render(); };
window.renderDrawer = renderDrawer;

// ---------- 설정: 팀 서버 (웹 · 사무실 PC · 옮기기 · 백업) ----------
function teamSettingsHtml2() {
  const c = TM.cfg || {}, cl = c.cloud;
  const via = TM.via || c.serverUrl || "";
  const kind = /workers\.dev|^https:/.test(via) ? "☁️ 웹" : via ? "🏢 사무실 PC" : "";
  const conn = TM.state === "on" && TM.me ? "🟢 " + esc(TM.me.name) + "(으)로 접속 중" : { connecting: "연결 중…", noHub: "팀 서버에 연결 못 함 (인터넷 확인)", lost: "연결이 끊겨 다시 찾는 중", badPass: "팀 암호가 맞지 않음", needLogin: "사용자를 골라야 함" }[TM.state] || "꺼짐";
  const onCloud = cl && via && via.indexOf(cl.url) === 0;
  return '<h2>팀 메신저 · 팀 서버</h2>' +
    '<div class="card"><div class="row spread"><div><b>' + conn + "</b>" + (via ? '<p class="muted">' + kind + " 서버 · <code>" + esc(via) + "</code></p>" : '<p class="muted">아직 팀 서버에 연결하지 않았어요.</p>') + '</div><div class="row">' +
    '<button class="btn" data-act="teamPick">사용자 고르기</button><button class="btn" data-act="teamServerAddr">서버 주소 바꾸기</button>' + (TM.state === "on" ? '<button class="btn" data-act="teamLogout">나가기</button>' : "") + "</div></div></div>" +
    // 웹 서버
    '<div class="card tsrv"><div class="row spread"><div><b>☁️ 웹 팀 서버 <span class="pill">추천 · Cloudflare 무료</span></b><p class="muted">켜 둘 PC가 필요 없고, 사무실·현장·휴대폰 어디서나 같은 주소로 들어와요. 휴대폰 알림도 바로 돼요. 사용량이 많아지면 Cloudflare에서 유료(월 5달러~)로 바꾸면 되고, 앱은 그대로예요.</p></div></div>' +
    (cl ? '<div class="thub-addr"><b>웹 팀 서버 주소</b><code>' + esc(cl.url) + '</code><span class="muted">휴대폰: <code>' + esc(cl.url) + '/m/</code> — 팀원 폰에서 열고 홈 화면에 추가하세요.</span></div>' +
      '<div class="row end">' + (onCloud ? '<span class="okc">● 지금 이 서버 사용 중</span>' : '<button class="btn primary" data-act="cloudUse">이 서버로 연결</button>') + '<button class="btn" data-act="cloudUpdate">최신 버전으로 업데이트</button></div>'
      : '<ol class="tsteps"><li><button class="lnk" data-url="https://dash.cloudflare.com/sign-up">Cloudflare 무료 가입</button> (회사 메일로, 카드 등록 없음)</li>' +
        '<li><button class="lnk" data-url="https://dash.cloudflare.com/profile/api-tokens">API 토큰 만들기</button> → <b>토큰 생성</b> → <b>"Cloudflare Workers 편집"</b> 템플릿 사용 → 맨 아래 <b>요약 계속</b> → <b>토큰 생성</b> → 복사</li>' +
        "<li>아래에 붙여 넣고 팀 암호를 정한 뒤 <b>웹 팀 서버 만들기</b></li></ol>" +
        '<div class="cols"><label class="f"><span>Cloudflare API 토큰 (이 PC에만 저장돼요)</span><input id="cfToken" type="password" placeholder="붙여넣기"></label><label class="f"><span>팀 암호 (4자 이상' + (c.hasPass ? ", 비워 두면 지금 암호 그대로" : "") + ')</span><input id="cfPass" type="password"></label></div>' +
        (TM.state === "on" ? '<label class="chk"><input type="checkbox" id="cfMove" checked> 지금 서버의 팀원·대화 기록을 웹 서버로 옮기고 바로 갈아타기</label>' : "") +
        '<div class="row end"><span id="cfStep" class="muted"></span><button class="btn primary" data-act="cloudDeploy">웹 팀 서버 만들기</button></div>') +
    "</div>" +
    // 사무실 PC 서버 (기존)
    '<div class="card thubcard" id="thubCard"><div class="row spread"><div><b>🏢 이 PC를 팀 서버로 쓰기</b><p class="muted">인터넷 없이 사무실 안에서만 쓰거나, 나중에 내부 서버로 바꿀 때 써요. 켜 둔 PC가 꺼지면 팀 메신저도 멈춰요.</p></div>' +
    '<div class="row">' + (TM.state === "on" && !c.hubEnabled ? '<button class="btn" data-act="teamMoveToPC">지금 팀 기록을 이 PC로 옮기기</button>' : "") + '<button class="btn ' + (c.hubEnabled ? "danger" : "") + '" data-act="hubToggle">' + (c.hubEnabled ? "서버 끄기" : "서버 켜기") + '</button></div></div><div id="thubBody"></div></div>' +
    // 옮기기·백업
    '<div class="card"><b>🔁 다른 서버로 옮기기 · 백업</b><p class="muted">팀원·대화 기록·작업 현황을 그대로 다른 팀 서버(웹 ↔ 사무실)로 옮겨요. 옮긴 뒤 이 PC는 새 서버로 바로 연결되고, 다른 팀원은 설정에서 서버 주소만 바꾸면 돼요.</p>' +
    '<div class="row"><input id="mvTo" class="grow" placeholder="옮길 서버 주소 (https://… 또는 http://192.168.…:4180)"><button class="btn" data-act="teamMoveTo">옮기기</button></div>' +
    '<div class="row"><button class="btn" data-act="teamExport">⬇ 기록 내보내기 (.json)</button><button class="btn" data-act="teamImport">⬆ 파일에서 가져오기</button><input type="file" id="tmImportFile" accept=".json,application/json" class="hidden"></div></div>';
}
window.teamSettingsHtml = teamSettingsHtml2;
const _teamOnEvent0 = window.onTeamEvent;
window.onTeamEvent = (d) => { if (d.ev === "welcome") TM.via = d.via; if (d.ev === "cloud") { const el = document.getElementById("cfStep"); if (el) el.textContent = d.step; return; } return _teamOnEvent0(d); };
document.addEventListener("click", (e) => { const b = e.target.closest("[data-url]"); if (b) { e.preventDefault(); call("shell:url", { url: b.dataset.url }).catch(() => {}); } });
async function refreshTeamCfg() { try { const st = await call("team:status"); TM.cfg = st.cfg; TM.via = st.via; } catch {} }
Object.assign(ACT, {
  async teamServerAddr() {
    const m = dialogBox('<h2>팀 서버 주소 바꾸기</h2><p class="sub">웹 팀 서버(https://…workers.dev)나 사무실 서버 주소를 넣어요. 비워 두면 사무실 네트워크에서 자동으로 찾아요.</p>' +
      '<label class="f"><span>팀 서버 주소</span><input id="saUrl" value="' + esc((TM.cfg && TM.cfg.serverUrl) || "") + '" placeholder="https://hyperstage-team.….workers.dev"></label><label class="f"><span>팀 암호</span><input id="saPass" type="password" placeholder="그대로면 비워 두세요"></label>' +
      '<div class="row end"><button class="btn" id="saNo">취소</button><button class="btn primary" id="saGo">연결</button></div>');
    $("#saNo", m).onclick = closeDialog;
    $("#saGo", m).onclick = async () => { const p = $("#saPass", m).value.trim(); try { await call("team:setServer", Object.assign({ url: $("#saUrl", m).value }, p ? { pass: p } : {})); closeDialog(); await refreshTeamCfg(); toast("팀 서버를 바꿨어요."); render(); if (!TM.cfg.meId) teamPicker(); } catch (e) { toast(e.message || "팀 서버를 바꾸지 못했어요.", true); } };
  },
  async cloudDeploy() {
    const token = $("#cfToken").value.trim(), pass = $("#cfPass").value.trim();
    if (!token) return toast("Cloudflare API 토큰을 붙여 넣어 주세요.", true);
    if (!TM.cfg.hasPass && pass.length < 4) return toast("팀 암호를 4자 이상으로 정해 주세요.", true);
    const move = $("#cfMove") && $("#cfMove").checked;
    try {
      $("#cfStep").textContent = "시작…";
      const r = await call("cloud:deploy", { token, pass, name: "우리 팀" });
      if (move) { $("#cfStep").textContent = "기록 옮기는 중…"; const mv = await call("team:migrate", { to: r.url }); toast("웹 팀 서버로 옮겼어요 — 팀원 " + mv.users + "명, 메시지 " + mv.messages + "개"); }
      else { await call("team:setServer", Object.assign({ url: r.url }, pass ? { pass } : {})); toast("웹 팀 서버를 만들었어요!"); }
      await refreshTeamCfg(); render(); if (!TM.cfg.meId) setTimeout(() => teamPicker(), 500);
    } catch { const el = document.getElementById("cfStep"); if (el) el.textContent = ""; }
  },
  async cloudUpdate() { try { toast("웹 팀 서버를 업데이트하는 중…"); await call("cloud:deploy", {}); toast("웹 팀 서버를 최신 버전으로 업데이트했어요."); } catch {} },
  async cloudUse() { try { await call("cloud:use"); await refreshTeamCfg(); render(); } catch {} },
  async teamMoveTo() {
    const to = $("#mvTo").value.trim(); if (!to) return toast("옮길 서버 주소를 넣어 주세요.", true);
    if (!confirm("지금 팀 서버의 팀원·대화 기록을 " + to + " 로 옮기고 그 서버로 갈아탈까요?\n(옮길 서버에 원래 있던 기록은 덮어써집니다)")) return;
    try { const r = await call("team:migrate", { to }); toast("옮겼어요 — 팀원 " + r.users + "명, 메시지 " + r.messages + "개"); await refreshTeamCfg(); render(); } catch {}
  },
  async teamMoveToPC() {
    if (!confirm("지금 팀 서버의 팀원·대화 기록을 이 PC로 옮기고, 이 PC를 팀 서버로 켤까요?\n다른 팀원은 설정에서 서버 주소를 이 PC 주소로 바꾸면 돼요.")) return;
    try { const r = await call("team:migrate", { toPC: true }); toast("이 PC로 옮겼어요 — 팀원 " + r.users + "명, 메시지 " + r.messages + "개"); await refreshTeamCfg(); render(); } catch {}
  },
  async teamExport() {
    try {
      const data = await call("team:export");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
      const d = new Date(); a.download = "하이퍼팀_백업_" + d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") + ".json";
      document.body.appendChild(a); a.click(); a.remove();
      toast("기록을 내보냈어요 — 팀원 " + Object.keys(data.users || {}).length + "명, 메시지 " + (data.messages || []).length + "개");
    } catch {}
  },
  teamImport() {
    const inp = $("#tmImportFile");
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      let data; try { data = JSON.parse(await f.text()); } catch { return toast("백업 파일을 읽지 못했어요.", true); }
      if (!confirm("이 백업으로 지금 팀 서버의 팀원·대화 기록을 바꿀까요? (지금 기록은 덮어써집니다)")) return;
      try { const r = await call("team:import", { data }); toast("가져왔어요 — 팀원 " + r.users + "명, 메시지 " + r.messages + "개"); } catch {}
      inp.value = "";
    };
    inp.click();
  },
});
setTimeout(refreshTeamCfg, 800);
