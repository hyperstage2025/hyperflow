/* 팀원 아바타 — 동물 친구 4종(charSvg) + 헬멧 작업자 4색. PC 앱과 휴대폰 웹앱이 같이 쓴다. */
/* global charSvg, ANIMALS */
// 이름은 사용자가 직접 붙인다 (여기 이름은 종류 설명일 뿐)
const AVATAR_LIST = [
  { id: "sora", name: "삼색 강아지" }, { id: "jihyun", name: "흰 고양이" }, { id: "suho", name: "검은 강아지" }, { id: "yeojin", name: "줄무늬 고양이" },
  ...["maltipoo", "rabbit", "bear", "panda", "fox", "raccoon", "hamster", "penguin", "koala", "tiger", "lion", "sheep", "deer", "mouse", "pig", "frog", "monkey", "otter", "owl", "duck", "seal", "chick"]
    .map((k) => ({ id: "a-" + k, name: (typeof ANIMALS !== "undefined" && ANIMALS[k] ? ANIMALS[k].label : k) })),
  { id: "worker-y", name: "노랑 헬멧" }, { id: "worker-p", name: "분홍 헬멧" }, { id: "worker-b", name: "파랑 헬멧" }, { id: "worker-g", name: "초록 헬멧" },
];
const WORKER = {
  "worker-y": { hat: "#ffd93b", brim: "#ffc21a", body: "#3fbf78", bib: "#5fd896", leg: "#2f8f5b" },
  "worker-p": { hat: "#ff8fc4", brim: "#ff6fae", body: "#8f86f5", bib: "#b3adff", leg: "#6a62d8" },
  "worker-b": { hat: "#6fb6ff", brim: "#4f9fe6", body: "#2fc4a8", bib: "#7de3c3", leg: "#22917c" },
  "worker-g": { hat: "#7de37d", brim: "#4fc75a", body: "#ff9f5a", bib: "#ffc08f", leg: "#d9773a" },
  // 공장 기본 도우미 4명 (사용자가 고르는 캐릭터가 아님)
  "npc-sora": { hat: "#6ee7ff", brim: "#3fc6e6", body: "#5a6fd8", bib: "#8fa2ff", leg: "#3f4fb0" },
  "npc-jihyun": { hat: "#9ff0c8", brim: "#5fd896", body: "#ff8fc4", bib: "#ffb6d9", leg: "#d65f96" },
  "npc-suho": { hat: "#ff7a6b", brim: "#e2463f", body: "#ffd93b", bib: "#fff09a", leg: "#c9a21a" },
  "npc-yeojin": { hat: "#ffe14d", brim: "#f2c22a", body: "#a98bff", bib: "#cbb8ff", leg: "#7a5fd8" },
};
function workerSvg(id, mood) {
  const c = WORKER[id] || WORKER["worker-y"], ink = "#2d2a5e";
  const eyes = mood === "happy" ? '<path d="M50 70 q4 -5 8 0 M62 70 q4 -5 8 0" stroke="' + ink + '" stroke-width="3" fill="none" stroke-linecap="round"/>'
    : '<ellipse cx="53" cy="70" rx="3.2" ry="4.2" fill="' + ink + '"/><ellipse cx="67" cy="70" rx="3.2" ry="4.2" fill="' + ink + '"/><circle cx="54" cy="68.5" r="1.1" fill="#fff"/><circle cx="68" cy="68.5" r="1.1" fill="#fff"/>';
  const mouth = mood === "alert" ? '<ellipse cx="60" cy="81" rx="3" ry="3.6" fill="' + ink + '"/>' : '<path d="M55 79 q5 5 10 0" stroke="' + ink + '" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
  return '<svg viewBox="0 0 120 136" xmlns="http://www.w3.org/2000/svg"><g stroke="' + ink + '" stroke-width="3" stroke-linejoin="round">' +
    '<rect x="44" y="112" width="13" height="18" rx="5" fill="' + c.leg + '"/><rect x="63" y="112" width="13" height="18" rx="5" fill="' + c.leg + '"/>' +
    '<rect x="40" y="126" width="18" height="8" rx="4" fill="' + ink + '"/><rect x="62" y="126" width="18" height="8" rx="4" fill="' + ink + '"/>' +
    '<rect x="34" y="88" width="52" height="34" rx="14" fill="' + c.body + '"/><rect x="45" y="92" width="30" height="16" rx="5" fill="' + c.bib + '"/>' +
    '<rect x="22" y="90" width="14" height="26" rx="7" fill="#ffe0c4"/><rect x="84" y="90" width="14" height="26" rx="7" fill="#ffe0c4"/>' +
    '<ellipse cx="60" cy="70" rx="30" ry="27" fill="#ffe0c4"/>' +
    '<path d="M28 58 a32 30 0 0 1 64 0 z" fill="' + c.hat + '"/><rect x="20" y="54" width="80" height="9" rx="4.5" fill="' + c.brim + '"/><ellipse cx="60" cy="31" rx="7" ry="4.5" fill="#fff6c8"/>' +
    "</g>" + eyes + mouth + '<ellipse cx="44" cy="79" rx="5" ry="3" fill="#ffb3c6"/><ellipse cx="76" cy="79" rx="5" ry="3" fill="#ffb3c6"/></svg>';
}
function avatarSvg(id, mood) { return WORKER[id] ? workerSvg(id, mood) : typeof charSvg === "function" ? charSvg(id, mood || "idle") : ""; }
const STATUS_LABEL = { online: "🟢 접속 중", away: "🌙 자리 비움", field: "🚚 현장 출동", busy: "⛔ 바쁨", offline: "⚪ 오프라인" };
function presenceOf(p) { if (!p || !p.online) return "offline"; return p.status || "online"; }
function agoText(ts) {
  if (!ts) return "";
  const m = Math.floor((Date.now() - ts) / 60000);
  return m < 1 ? "방금 전" : m < 60 ? m + "분 전" : m < 1440 ? Math.floor(m / 60) + "시간 전" : Math.floor(m / 1440) + "일 전";
}
// 내 메이트: 고른 캐릭터 + 내가 붙인 이름 (이 컴퓨터에 저장)
function hfMate() {
  let m = {}; try { m = JSON.parse(localStorage.getItem("hfMate") || "{}") || {}; } catch {}
  let c = m.char; if (!c) { try { c = localStorage.getItem("hfMyChar"); } catch {} }
  if (!c) { try { c = window.TM && TM.me && TM.me.avatar; } catch {} }
  const ok = AVATAR_LIST.some((a) => a.id === c);
  return { char: ok ? c : "sora", name: String(m.name || "").trim().slice(0, 12) || "메이트" };
}
function hfSetMate(o) {
  const cur = hfMate(), next = { char: o.char || cur.char, name: o.name != null ? String(o.name).trim().slice(0, 12) : cur.name };
  try { localStorage.setItem("hfMate", JSON.stringify(next)); localStorage.setItem("hfMyChar", next.char); } catch {}
  return next;
}
// 받침에 맞는 조사: josa("콩이", "가", "이") → "콩이가"
function josa(w, noB, withB) { w = String(w || ""); const c = w.charCodeAt(w.length - 1); const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0; return w + (has ? withB : noB); }
if (typeof window !== "undefined") Object.assign(window, { hfMate, hfSetMate, josa });
if (typeof window !== "undefined") Object.assign(window, { AVATAR_LIST, avatarSvg, workerSvg, STATUS_LABEL, presenceOf, agoText });
