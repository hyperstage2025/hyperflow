/* 하이퍼 공장 — 진행 지도 (귀여운 아이소메트릭 일러스트 공장)
   방향 연구소(룩 개발) → 컷 설계실(컷) → 생성 스테이지(그리기·Flow) → 검수 라인(고르기) → 출하장(납품), 옆에 휴게실.
   기계마다 진행률(%) 게이지, 공정 사이 하트 튜브 컨베이어는 진행률만큼 불이 켜지고 일하는 중이면 빨리 흐른다.
   방향키/WASD로 '나'를 움직여 기계 앞에서 Enter(들어가기)·Space(부탁/쓰다듬기), 1~8 이모티콘, C 응원하기.
   재미: 레벨·별조각·스티커북·친밀도·응원 부스트·피버 타임·이모티콘 반응·잡담·시간대·별조각 줍기·꾸미기 해금·효과음 */
/* global S, G, GEN, ACT, ICON, $, esc, ico, btn, call, toast, render, dialogBox, closeDialog, charSvg, CHARS, ROLES, teamRoles, rolesOf, roleState, say, MOOD, teamVillage */

Object.assign(ICON, {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  star: '<path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  sound: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="m17 10 4 4m0-4-4 4"/>',
});

// ---------- 좌표 (논리 400×225, 실제 캔버스는 K배로 선명하게) ----------
// 화면(뷰포트)은 CW×CH, 세계(방 6개)는 GW×GH 칸. 카메라가 '나'를 따라 움직인다.
const CW = 440, CH = 248, K = 4, GW = 55, GH = 37, OX = GH * 8 + 30, OY = 70;
const WW = (GW + GH) * 8 + 60, WH = (GW + GH) * 4 + 120;
let CAMX = 0, CAMY = 0;
const iso = (gx, gy, z) => [OX + (gx - gy) * 8, OY + (gx + gy) * 4 - (z || 0)];
const unIso = (sx, sy) => { const a = (sx - OX) / 8, b = (sy - OY) / 4; return [(a + b) / 2, (b - a) / 2]; };
// ---------- 방과 문 ----------
const ROOMS = [
  { id: "factory", name: "제작 공장", emo: "🏭", r: [0, 0, 22, 20], dark: ["#221f4a", "#272456"], light: ["#e7fbbe", "#dff5b0"] },
  { id: "office", name: "팀 사무실", emo: "💻", r: [23, 0, 39, 20], dark: ["#1c2b48", "#203152"], light: ["#e3f3ff", "#d8ecfb"] },
  { id: "gallery", name: "갤러리", emo: "🖼️", r: [40, 0, 55, 20], dark: ["#2c1f45", "#33244f"], light: ["#f6eaff", "#efdffb"] },
  { id: "lounge", name: "라운지", emo: "☕", r: [0, 21, 22, 37], dark: ["#33203d", "#3a2445"], light: ["#fff0e6", "#ffe6d8"] },
  { id: "meeting", name: "회의실", emo: "📋", r: [23, 21, 39, 37], dark: ["#1b3436", "#1f3b3d"], light: ["#e6fbf5", "#d9f5ec"] },
  { id: "arcade", name: "오락실", emo: "🕹️", r: [40, 21, 55, 37], dark: ["#261a4a", "#2d1f57"], light: ["#fff3fb", "#ffe8f6"] },
];
const DOORS = [
  { r: [21.6, 8.5, 23.4, 11], a: "factory", b: "office" }, { r: [38.6, 8.5, 40.4, 11], a: "office", b: "gallery" },
  { r: [9, 19.6, 12, 21.4], a: "factory", b: "lounge" }, { r: [30, 19.6, 33, 21.4], a: "office", b: "meeting" }, { r: [50, 19.6, 53, 21.4], a: "gallery", b: "arcade" },
  { r: [21.6, 27, 23.4, 30], a: "lounge", b: "meeting" }, { r: [38.6, 27, 40.4, 30], a: "meeting", b: "arcade" },
];
const ROOM = Object.fromEntries(ROOMS.map((x) => [x.id, x]));
const inR = (x, y, r, m) => x > r[0] + (m || 0) && x < r[2] - (m || 0) && y > r[1] + (m || 0) && y < r[3] - (m || 0);
function roomOf(x, y) { const r = ROOMS.find((q) => inR(x, y, q.r, -0.6)); if (r) return r.id; const d = DOORS.find((q) => inR(x, y, q.r)); return d ? d.a : null; }
const doorC = (d) => [(d.r[0] + d.r[2]) / 2, (d.r[1] + d.r[3]) / 2];
// 방 사이 길 찾기: 문 가운데를 차례로 지난다
function routeTo(from, tx, ty) {
  const a = roomOf(from.x, from.y), b = roomOf(tx, ty);
  if (!a || !b || a === b) return [[tx, ty]];
  const prev = { [a]: null }, q = [a];
  while (q.length) { const cur = q.shift(); if (cur === b) break; for (const d of DOORS) { const nx = d.a === cur ? d.b : d.b === cur ? d.a : null; if (nx && !(nx in prev)) { prev[nx] = { from: cur, door: d }; q.push(nx); } } }
  if (!(b in prev)) return [[tx, ty]];
  const pts = []; let cur = b;
  while (prev[cur]) { pts.unshift(doorC(prev[cur].door)); cur = prev[cur].from; }
  pts.push([tx, ty]); return pts;
}
function follow(a, sp, dt) {
  if (!a.path || !a.path.length) return false;
  const [tx, ty] = a.path[0];
  const moved = moveTo(a, tx, ty, sp, dt);
  if (Math.hypot(tx - a.x, ty - a.y) < 0.15) { a.path.shift(); a.stuck = 0; return a.path.length > 0; }
  if (!moved) { // 막히면 옆으로 비켜 돌아가기
    a.stuck = (a.stuck || 0) + dt; if (!a.side) a.side = Math.random() < 0.5 ? 1 : -1;
    const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy) || 1;
    if (!moveTo(a, a.x - (dy / d) * a.side * 2, a.y + (dx / d) * a.side * 2, sp, dt)) a.side = -a.side;
    if (a.stuck > 2.5) { a.stuck = 0; a.side = 0; a.path.shift(); }
  } else if (a.stuck) a.stuck = Math.max(0, a.stuck - dt);
  return true;
}
const INK = "#2d2a5e", LW = 0.55;

const ST = {
  lab: { fp: [2, 2, 6, 5], h: 18, name: "방향 연구소", sub: "방향 잡기", role: "direction", tab: "setup", spot: [4.2, 6.3], emo: "🎨" },
  plan: { fp: [9, 2, 13, 5], h: 16, name: "컷 설계실", sub: "01 스토리보드", role: "planning", tab: "scenes", spot: [11, 6.3], emo: "📖" },
  gen: { fp: [16, 3, 20, 8], h: 16, name: "생성 스테이지", sub: "02 생성 · Flow", role: "generate", tab: "queue", spot: [20.6, 9.6], emo: "⚡" },
  review: { fp: [15, 13, 19, 17], h: 12, name: "검수 라인", sub: "03 고르기", role: "review", tab: "pick", spot: [17, 18.3], emo: "🔍" },
  dock: { fp: [4, 13, 8, 17], h: 12, name: "보관함", sub: "채택 컷 · 영상", role: "review", tab: "acuts", spot: [6, 18.3], emo: "📦" },
};
const ORDER = ["lab", "plan", "gen", "review", "dock"];
const WANDER = [[4, 26.5], [12.5, 29], [16, 26.5], [35, 31], [33, 25], [44, 27], [48, 26.5], [46, 11], [49, 15]];
const LOUNGE = { spots: [[4, 26.5], [12.5, 29], [16, 26.5], [7.5, 31]] };
const BELTS = [
  { from: "lab", a: [6, 3.5], b: [9, 3.5] },
  { from: "plan", a: [13, 4.5], b: [16, 4.5] },
  { from: "gen", a: [18, 8], b: [18, 13] },
  { from: "review", a: [15, 15.5], b: [8, 15.5] },
];
const SOLID = [ST.lab.fp, ST.plan.fp, ST.gen.fp, ST.review.fp, ST.dock.fp,
  [2, 24, 6, 25], [14, 24, 18, 25], [9, 26.6, 11, 27.6], [19.5, 23, 20.7, 24.2], [2, 30, 3.2, 33], // 라운지 소파·탁자·커피·TV
  [25, 30, 33, 33], // 회의 테이블
  [42, 23.5, 43.4, 24.9], [44.4, 23.5, 45.8, 24.9], [46.8, 23.5, 48.2, 24.9], [49.2, 23.5, 50.6, 24.9], [51, 30, 52.6, 31.6], // 오락기 4대·뽑기
  [44, 8, 45.4, 9.4], [49, 8, 50.4, 9.4], [46.5, 13, 47.9, 14.4]]; // 갤러리 받침대
const EMOTES = ["👍", "❤️", "🎉", "😂", "😮", "😢", "🔥", "💪"];
// 오락실 게임기 4대 — 앞에 서서 Enter
const ARCADE = [{ gx: 42, key: "shooter", ic: "🚀", col: "#ff5fa2", lite: "#ffd0e6" }, { gx: 44.4, key: "blocks", ic: "🧱", col: "#6ee7ff", lite: "#d6f8ff" }, { gx: 46.8, key: "volley", ic: "🏐", col: "#ffe14d", lite: "#fff4b8" }, { gx: 49.2, key: "game", ic: "📦", col: "#a9a3ff", lite: "#e2dfff" }];

const FX = { theme: (() => { try { return localStorage.getItem("hsFxTheme") || "dark"; } catch { return "dark"; } })(), raf: 0, last: 0, rs: null, rsAt: 0, actors: {}, me: null, keys: {}, items: [], nextItem: 0, nextChat: 0, near: null, pop: null, visited: false, sprites: {}, t: 0, vac: { x: 8, y: 32, tx: 12, ty: 33 }, prevP: null, boost: {}, bgKey: "", bg: null };
const FUN = (window.FUN = { v: null });
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- 공정별 진행률 ----------
function stationInfo(rs) {
  const g = G(), items = g.items || [], b = g.bible || {}, n = items.length;
  const pj = S.cur.project || {};
  const hasRefs = (S.cur.refs || []).length + (S.cur.artworks || []).length > 0;
  const outs = (g.outputs || []).length;
  const withRes = items.filter((x) => x.results.length).length;
  const withA = items.filter((x) => x.results.some((r) => r.aFile)).length;
  const o = rs.o;
  const P = {
    lab: b.locked ? 100 : b.summary ? 70 : hasRefs || pj.intent ? 30 : 0,
    plan: n ? 100 : o.planning.busy ? 50 : 0,
    gen: n ? Math.round((withRes / n) * 100) : 0,
    review: n ? Math.round((withA / n) * 100) : 0,
    dock: n ? Math.round((withA / n) * 100) : 0,
  };
  const dockSt = n && withA === n ? { done: true, kind: "done", say: "채택 컷이 다 모였어요. 01_concept·03_video에 있어요.", act: ["채택 컷 보기", "tab", { tab: "acuts" }] }
    : { kind: "idle", say: "채택 컷이 모이면 여기 모아 둘게요." };
  const S2 = { lab: o.direction, plan: o.planning, gen: o.generate, review: Object.assign({}, o.review, o.review.done && !outs ? { done: false } : {}), dock: dockSt };
  const cnt = { lab: b.locked ? "고정" : b.summary ? "초안" : "", plan: n ? n + "컷" : "", gen: n ? withRes + "/" + n : "", review: n ? "채택 컷 " + withA + "/" + n : "", dock: outs ? outs + "개" : "" };
  return { P, st: S2, cnt, total: Math.round(ORDER.reduce((s, k) => s + P[k], 0) / ORDER.length) };
}

// ---------- 하이퍼 메이트(팀 전체): 팀원들의 프로젝트가 어느 공정에 있는지 ----------
const STAGE_KEYS = ["lab", "plan", "gen", "review", "dock"];
function teamWorks() {
  if (!(window.TM && TM.state === "on" && TM.me)) return [];
  return TM.users.map((u) => ({ u, w: (TM.work || {})[u.id] })).filter((x) => x.w && x.w.pid && Date.now() - (x.w.at || 0) < 14 * 864e5);
}
function globalRs() {
  const idle = { kind: "idle", say: "" };
  return { o: { direction: idle, planning: idle, generate: idle, review: idle }, order: ["direction", "planning", "generate", "review"], baton: null, errs: [] };
}
function globalInfo() {
  const works = teamWorks(), n = works.length;
  const P = {}, st = {}, cnt = {};
  STAGE_KEYS.forEach((k, i) => {
    const here = works.filter((x) => x.w.stage === k);
    const passed = works.filter((x) => STAGE_KEYS.indexOf(x.w.stage) > i || (x.w.P && x.w.P[k] >= 100)).length;
    P[k] = n ? Math.round((passed / n) * 100) : 0;
    const busy = here.some((x) => x.w.busy && x.w.active);
    st[k] = { busy, kind: busy ? "busy" : here.length ? "idle" : "idle", done: n && passed === n, here, say: here.length ? here.map((x) => x.u.name).join(", ") + "님 작업 중" : "지금 이 공정에 있는 프로젝트가 없어요." };
    cnt[k] = here.length ? here.map((x) => x.u.name).join("·") : "";
  });
  const act = works.filter((x) => x.w.active);
  const total = act.length ? Math.round(act.reduce((a, x) => a + (x.w.total || 0), 0) / act.length) : 0;
  return { P, st, cnt, total, works };
}
const STAGE_LABEL = { lab: "방향 잡기", plan: "01 스토리보드", gen: "02 생성", review: "03 고르기", dock: "보관함" };
const STAGE_TAB = { lab: "setup", plan: "scenes", gen: "queue", review: "pick", dock: "acuts" };
function workLine(w) {
  if (!w || !w.pid) return "작업 중인 프로젝트 없음";
  return (w.active ? "" : "최근 · ") + w.name + " · " + (STAGE_LABEL[w.stage] || "") + " · " + (w.total || 0) + "%" + (w.busy && w.active ? " · 🎨 그리는 중" : "");
}
window.workLine = workLine;
// 내 작업 상황을 팀에 알리기 (프로젝트를 열어 둔 동안)
let lastWorkSig = "", lastWorkAt = 0;
function myWork() {
  if (!(S.cur && typeof G === "function" && G())) return window.TM && TM.me && TM.work && TM.work[TM.me.id] ? Object.assign({}, TM.work[TM.me.id], { active: false, busy: false }) : null;
  const info = stationInfo(roleState());
  const stage = STAGE_KEYS.find((k) => info.P[k] < 100) || "dock";
  const g = G();
  // 비공개 프로젝트는 이름을 팀에 보이지 않는다
  const priv = S.cur.project.visibility === "private";
  return { pid: priv ? "private" : S.cur.id, name: priv ? "🔒 비공개 작업" : S.cur.project.name || "이름 없는 프로젝트", stage, P: info.P, total: info.total, busy: !!(g.state && g.state.running), active: true };
}
setInterval(() => {
  if (!(window.TM && TM.state === "on" && TM.me)) { lastWorkSig = ""; return; }
  const w = myWork(); if (!w) return;
  const sig = JSON.stringify(w);
  if (sig === lastWorkSig && Date.now() - lastWorkAt < 120000) return;
  lastWorkSig = sig; lastWorkAt = Date.now();
  call("team:send", { t: "work", work: w }).catch(() => {});
  TM.work = TM.work || {}; TM.work[TM.me.id] = Object.assign({}, w, { at: Date.now() });
  if (window.renderWorkCards) renderWorkCards();
}, 2500);

// ---------- 그리기 도구 (채우기 + 남색 외곽선) ----------
let ctx = null;
function path(pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }
function poly(pts, col, noStroke) { path(pts); ctx.fillStyle = col; ctx.fill(); if (!noStroke) { ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.stroke(); } }
function shade(h, f) { const c = h.replace("#", ""); const v = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)); return "rgb(" + v.map((x) => Math.max(0, Math.min(255, Math.round(f >= 1 ? x + (255 - x) * (f - 1) : x * f)))).join(",") + ")"; }
function block(x1, y1, x2, y2, z0, h, col, opt) {
  opt = opt || {};
  poly([iso(x1, y2, z0), iso(x2, y2, z0), iso(x2, y2, z0 + h), iso(x1, y2, z0 + h)], opt.left || shade(col, 0.9), opt.ns);
  poly([iso(x2, y1, z0), iso(x2, y2, z0), iso(x2, y2, z0 + h), iso(x2, y1, z0 + h)], opt.right || shade(col, 0.76), opt.ns);
  poly([iso(x1, y1, z0 + h), iso(x2, y1, z0 + h), iso(x2, y2, z0 + h), iso(x1, y2, z0 + h)], opt.top || shade(col, 1.1), opt.ns);
}
function panelL(x1, y2, z0, u1, u2, h1, h2, col, ns) { poly([iso(x1 + u1, y2, z0 + h1), iso(x1 + u2, y2, z0 + h1), iso(x1 + u2, y2, z0 + h2), iso(x1 + u1, y2, z0 + h2)], col, ns); }
function panelR(x2, y1, z0, u1, u2, h1, h2, col, ns) { poly([iso(x2, y1 + u1, z0 + h1), iso(x2, y1 + u2, z0 + h1), iso(x2, y1 + u2, z0 + h2), iso(x2, y1 + u1, z0 + h2)], col, ns); }
// 원기둥(바닥 위 원) — 동전 탑, 받침, 화분
function cyl(gx, gy, r, z0, h, col, noTop) {
  const [cx, cy] = iso(gx, gy, z0), rx = r * 11.3, ry = r * 5.66;
  ctx.beginPath(); ctx.moveTo(cx - rx, cy - h); ctx.lineTo(cx - rx, cy); ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true); ctx.lineTo(cx + rx, cy - h); ctx.closePath();
  ctx.fillStyle = shade(col, 0.82); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.stroke();
  if (!noTop) { ctx.beginPath(); ctx.ellipse(cx, cy - h, rx, ry, 0, 0, 7); ctx.fillStyle = shade(col, 1.08); ctx.fill(); ctx.stroke(); }
}
function ell(x, y, rx, ry, col, ns) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fillStyle = col; ctx.fill(); if (!ns) { ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.stroke(); } }
function heart(x, y, s, col, ns) {
  ctx.beginPath(); ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.4, y - s * 0.1, x - s * 0.7, y - s * 1.2, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.4, y - s * 0.1, x, y + s * 0.9);
  ctx.fillStyle = col; ctx.fill(); if (!ns) { ctx.strokeStyle = INK; ctx.lineWidth = LW * 0.8; ctx.stroke(); }
}
function bolt(x, y, s, col) { poly([[x + 2 * s, y - 8 * s], [x - 3 * s, y + 1 * s], [x, y + 1 * s], [x - 2 * s, y + 8 * s], [x + 3.5 * s, y - 1.5 * s], [x + 0.5 * s, y - 1.5 * s]], col); }
function star(x, y, r, col) { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; p.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); } poly(p, col); }
function cloud(x, y, s) {
  const c = [[0, 0, 7], [-7, 2, 5], [7, 2, 5.5], [-3, -4, 5], [4, -4, 4.5], [-11, 4, 3.5], [11, 4, 3.5]];
  ctx.strokeStyle = INK; ctx.lineWidth = LW * 2.2; ctx.fillStyle = "#fff";
  c.forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, 7); ctx.stroke(); });
  c.forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, 7); ctx.fill(); });
  ctx.fillStyle = "#eef0ff"; c.slice(0, 3).forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(x + dx * s + 1 * s, y + dy * s + 2 * s, r * s * 0.55, 0, 7); ctx.fill(); });
}

// ---------- 시간대 ----------
function timeOfDay() { const h = new Date().getHours(); return h >= 5 && h < 9 ? "morning" : h >= 9 && h < 17 ? "day" : h >= 17 && h < 19 ? "evening" : "night"; }
function clock() { const d = new Date(), h = d.getHours(); return (h < 12 ? "오전 " : "오후 ") + ((h % 12) || 12) + ":" + String(d.getMinutes()).padStart(2, "0"); }

// ---------- 배경(정적, 한 번 그려서 재사용) — 어두운(밤) / 밝은 테마 ----------
const darkTheme = () => FX.theme !== "light";
const BANDS = [ // 방 사이 칸막이 (문 자리는 비워 둠)
  [22, 0, 23, 8.5], [22, 11, 23, 20], [39, 0, 40, 8.5], [39, 11, 40, 20], [22, 21, 23, 27], [22, 30, 23, 37], [39, 21, 40, 27], [39, 30, 40, 37],
  [0, 20, 9, 21], [12, 20, 30, 21], [33, 20, 50, 21], [53, 20, 55, 21],
];
function drawBackground(stars) {
  const D = darkTheme();
  ctx.fillStyle = D ? "#0b0a1c" : "#d6f59e"; ctx.fillRect(0, 0, WW, WH);
  for (let i = 0; i < 260; i++) {
    const x = (i * 97.31) % WW, y = (i * 53.77) % WH;
    if (D) { ctx.fillStyle = i % 7 ? "rgba(255,255,255,.45)" : "#ffe9a0"; ctx.fillRect(x, y, i % 5 ? 0.6 : 1.1, i % 5 ? 0.6 : 1.1); }
    else { ctx.fillStyle = "#c8ee8a"; ctx.beginPath(); ctx.arc(x, y, 1.2 + (i % 3) * 0.6, 0, 7); ctx.fill(); }
  }
  // 바닥판
  block(0, 0, GW, GH, -6, 6, D ? "#2a2660" : "#c4ec86", D ? { top: "#15132e", left: "#2a2660", right: "#1f1c4c" } : { top: "#e7fbbe", left: "#9fd86c", right: "#8cc95e" });
  // 방 바닥(체크 타일)
  for (const rm of ROOMS) {
    const [x1, y1, x2, y2] = rm.r, [ca, cb] = D ? rm.dark : rm.light;
    poly([iso(x1, y1), iso(x2, y1), iso(x2, y2), iso(x1, y2)], ca, true);
    for (let gx = x1; gx < x2; gx++) for (let gy = y1; gy < y2; gy++) if ((gx + gy) % 2) poly([iso(gx, gy), iso(gx + 1, gy), iso(gx + 1, gy + 1), iso(gx, gy + 1)], cb, true);
  }
  // 문턱
  for (const d of DOORS) poly([iso(d.r[0], d.r[1]), iso(d.r[2], d.r[1]), iso(d.r[2], d.r[3]), iso(d.r[0], d.r[3])], D ? "#3d3780" : "#fff3c4", true);
  // 뒤쪽 큰 벽 + 창문
  const WH2 = 30;
  poly([iso(0, 0, 0), iso(GW, 0, 0), iso(GW, 0, WH2), iso(0, 0, WH2)], D ? "#262257" : "#c9c4ff");
  poly([iso(0, 0, 0), iso(0, GH, 0), iso(0, GH, WH2), iso(0, 0, WH2)], D ? "#1f1c4a" : "#b8b2f5");
  for (let gx = 2; gx < GW - 2; gx += 5) {
    if (gx > 21 && gx < 24 || gx > 38 && gx < 41) continue;
    poly([iso(gx, 0, 9), iso(gx + 3, 0, 9), iso(gx + 3, 0, 24), iso(gx, 0, 24)], D ? "#0d1b3d" : "#bfe9ff");
    if (D) { const [mx, my] = iso(gx + 1, 0, 19); ctx.fillStyle = "#fff"; ctx.fillRect(mx, my, 0.8, 0.8); ctx.fillRect(mx + 7, my + 4, 0.6, 0.6); }
    poly([iso(gx + 1.45, 0, 9), iso(gx + 1.55, 0, 9), iso(gx + 1.55, 0, 24), iso(gx + 1.45, 0, 24)], D ? "#3a3680" : "#fff", true);
  }
  for (let gy = 3; gy < GH - 2; gy += 6) poly([iso(0, gy, 9), iso(0, gy + 3, 9), iso(0, gy + 3, 22), iso(0, gy, 22)], D ? "#0d1b3d" : "#bfe9ff");
  ctx.strokeStyle = D ? "#ff5fa2" : "#ff8fc4"; ctx.lineWidth = 0.7; ctx.beginPath(); const t1 = iso(0, 0, WH2), t2 = iso(GW, 0, WH2), t3 = iso(0, GH, WH2); ctx.moveTo(t3[0], t3[1]); ctx.lineTo(t1[0], t1[1]); ctx.lineTo(t2[0], t2[1]); ctx.stroke();
  // 칸막이 벽(네온 테두리)
  for (const b of BANDS) {
    block(b[0], b[1], b[2], b[3], 0, 7, D ? "#3b3680" : "#b9b3ff", { top: D ? "#5148b0" : "#e2deff" });
    ctx.strokeStyle = D ? "rgba(110,231,255,.8)" : "#8f86f5"; ctx.lineWidth = 0.5; ctx.beginPath(); const p = iso(b[0], b[3], 7), q = iso(b[2], b[3], 7), w = iso(b[2], b[1], 7); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.lineTo(w[0], w[1]); ctx.stroke();
  }
  // 방별 바닥 장식
  const walk = (x1, y1, x2, y2, c) => poly([iso(x1, y1), iso(x2, y1), iso(x2, y2), iso(x1, y2)], c || (D ? "#34307a" : "#dcd8ff"));
  walk(1, 6.5, 21.2, 7.5); walk(8.5, 7.5, 9.5, 19.4); walk(9.5, 11, 15.5, 12); walk(19.6, 8.6, 21.2, 17.8); walk(9.5, 18.2, 15, 19.4);
  [[12.5, 9], [14, 15], [3, 15.5], [19, 11], [11, 17]].forEach(([gx, gy]) => { const [x, y] = iso(gx, gy); heart(x, y, 2.2, D ? "#5a3f8f" : "#ffc2e0", true); });
  walk(24.5, 2, 37.5, 18.5, D ? "#24385e" : "#d2e8fa"); // 사무실 카펫
  const [lx, ly] = iso(10, 28.5); ctx.save(); ctx.translate(lx, ly); ctx.scale(1, 0.5); ctx.fillStyle = D ? "#4a2f5c" : "#ffd6ea"; ctx.beginPath(); ctx.ellipse(0, 0, 70, 46, 0, 0, 7); ctx.fill(); ctx.restore(); // 라운지 러그
  walk(25.5, 24.5, 36.5, 30.5, D ? "#244a4c" : "#c9f0e4"); // 회의실 러그
  for (let i = 0; i < 6; i++) { const [x, y] = iso(42 + i * 2, 33); ctx.fillStyle = D ? ["#ff5fa2", "#6ee7ff", "#ffe14d"][i % 3] : ["#ff8fc4", "#7de3c3", "#ffe14d"][i % 3]; ctx.globalAlpha = D ? 0.35 : 0.5; ctx.beginPath(); ctx.ellipse(x, y, 7, 3.5, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; } // 오락실 바닥 조명
  // 사무실 화이트보드 · 회의실 화면 · 갤러리 액자 (뒤 벽)
  poly([iso(26, 0, 10), iso(32, 0, 10), iso(32, 0, 22), iso(26, 0, 22)], D ? "#e8e6ff" : "#fff");
  ["#ff8fc4", "#7de3c3", "#ffe14d"].forEach((c, i) => poly([iso(26.6 + i * 1.8, 0, 13), iso(27.8 + i * 1.8, 0, 13), iso(27.8 + i * 1.8, 0, 17), iso(26.6 + i * 1.8, 0, 17)], c, true));
  [[41, "#ff7eb6"], [44.5, "#7de3c3"], [48, "#a9a3ff"], [51.5, "#ffe14d"]].forEach(([gx, c], i) => {
    poly([iso(gx, 0, 9), iso(gx + 2.6, 0, 9), iso(gx + 2.6, 0, 21), iso(gx, 0, 21)], D ? "#f2c94c" : "#c89a62");
    poly([iso(gx + 0.25, 0, 10), iso(gx + 2.35, 0, 10), iso(gx + 2.35, 0, 20), iso(gx + 0.25, 0, 20)], c, true);
    const [hx, hy] = iso(gx + 1.3, 0, 15); i % 2 ? star(hx, hy, 3, "#fff") : heart(hx, hy, 2.6, "#fff", true);
  });
  { // 오락실 네온 간판 — 글자에 맞춘 판 · 네온 빛 · 아래 작은 안내
    const [x, y] = iso(42.5, 21, 31), T = "HYPER ♥ ARCADE";
    ctx.save(); ctx.font = '800 8.5px "Pretendard", sans-serif'; const tw = ctx.measureText(T).width, pw = tw + 14, ph = 15, bx = x - 2, by = y - ph;
    ctx.fillStyle = D ? "#16132f" : "#ffffff"; ctx.strokeStyle = "#ff5fa2"; ctx.lineWidth = 1.6; ctx.shadowColor = "rgba(255,95,162,.9)"; ctx.shadowBlur = D ? 10 : 4;
    ctx.beginPath(); ctx.roundRect(bx, by, pw, ph, 4); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = D ? 8 : 0; ctx.fillStyle = Math.floor(FX.t * 1.5) % 7 === 0 ? "#ffd0e6" : "#ff5fa2"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(T, bx + pw / 2, by + ph / 2 + 0.5);
    ctx.shadowBlur = 0; ctx.font = '700 5.5px "Pretendard", sans-serif'; ctx.fillStyle = D ? "rgba(255,208,230,.85)" : "#b03a78"; ctx.fillText("게임기 앞에서 Enter", bx + pw / 2, by + ph + 6);
    ctx.restore();
  }
}

// ---------- 기계 ----------
function gauge(x2, y1, y2, P, busy) {
  const segs = 10, on = Math.round((P / 100) * segs), span = y2 - y1 - 0.8, done = P >= 100;
  panelR(x2 - 0.2, y1 + 0.2, 4, 0.2, span + 0.2, 4.5, 9.5, "#ffffff");
  for (let i = 0; i < segs; i++) {
    const u = 0.32 + (span / segs) * i, lit = i < on, blink = busy && i === on && Math.floor(FX.t * 4) % 2;
    panelR(x2 - 0.2, y1 + 0.2, 4, u, u + span / segs - 0.1, 5.8, 8.2, lit ? (done ? "#3fd98a" : "#ffcf2e") : blink ? "#ffe9a0" : "#e5e3f7", true);
  }
}
function lampOn(x, y, st, P) {
  const t = FX.t, busy = st.busy, alert = st.kind === "alert";
  const c = busy ? (Math.floor(t * 4) % 2 ? "#ffe14d" : "#ffb52e") : alert ? (Math.floor(t * 2) % 2 ? "#ff5f7a" : "#c93a58") : P >= 100 ? "#3fd98a" : "#c9c6ee";
  ell(x, y, 2.2, 2.2, c);
  if (busy || alert) { ctx.globalAlpha = 0.35; ell(x, y, 4.5, 4.5, c, true); ctx.globalAlpha = 1; }
}
function drawMachine(k, P, st) {
  const s = ST[k], [x1, y1, x2, y2] = s.fp, busy = st.busy, alert = st.kind === "alert", t = FX.t;
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  ctx.fillStyle = "rgba(60,90,30,.18)"; path([iso(x1 - 0.2, y1 + 0.4), iso(x2 + 0.5, y1 + 0.4), iso(x2 + 0.5, y2 + 0.5), iso(x1 - 0.2, y2 + 0.5)]); ctx.fill();
  const boost = (FX.boost[k] || 0) > performance.now();
  const wob = busy ? Math.sin(t * (boost ? 26 : 13)) * 0.6 : 0;
  if (k === "lab") { // 하트 캔디 디스펜서
    block(x1, y1, x2, y2, 0, 4, "#8b84f5");
    block(x1 + 0.2, y1 + 0.2, x2 - 0.2, y2 - 0.2, 4, 10, "#a9a3ff");
    panelL(x1 + 0.2, y2 - 0.2, 4, 0.5, 1.9, 2.5, 8, "#fff"); panelL(x1 + 0.2, y2 - 0.2, 4, 0.7, 1.7, 3.5, 7, busy ? "#ffe0f0" : "#f4f2ff", true);
    const top = 14;
    block(x1 + 0.6, y1 + 0.5, x2 - 0.6, y2 - 0.5, top, 9, "#ffd6ea", { top: "#ffeef7", left: "rgba(255,214,234,.92)", right: "rgba(255,190,222,.92)" });
    for (let i = 0; i < 7; i++) { const [hx, hy] = iso(x1 + 1 + (i % 4) * 0.7, y2 - 0.5, top + 2.5 + Math.floor(i / 4) * 3.2 + (busy ? Math.abs(Math.sin(t * 8 + i)) * 1.4 : 0)); heart(hx, hy, 1.4, i % 3 ? "#ff5fa2" : "#ff8fc4"); }
    const [wx, wy] = iso(cx, cy, top + 9);
    ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.fillStyle = "#7de3c3"; ctx.fillRect(wx - 1, wy - 6, 2, 6); ctx.strokeRect(wx - 1, wy - 6, 2, 6);
    ctx.save(); ctx.translate(wx, wy - 7); ctx.scale(1, 0.5);
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.lineWidth = 3.6; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 2.4; ctx.strokeStyle = "#ffe14d"; ctx.stroke();
    const rot = busy ? t * (boost ? 9 : 4) : 0; ctx.lineWidth = 1.2; ctx.strokeStyle = "#ffb52e";
    for (let i = 0; i < 3; i++) { const a = rot + (i * Math.PI * 2) / 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 8, Math.sin(a) * 8); ctx.stroke(); }
    ctx.restore();
    gauge(x2, y1, y2, P, busy); lampOn(...iso(x2 - 0.6, y1 + 0.6, 14), st, P);
  } else if (k === "plan") { // 동전 탑 + 대본 책상
    block(x1, y1, x2, y2, 0, 4, "#6f86f2");
    block(x1 + 0.2, y1 + 0.2, x2 - 0.2, y2 - 0.2, 4, 9, "#8fa2ff");
    panelL(x1 + 0.2, y2 - 0.2, 4, 0.5, 2.2, 2.5, 7.5, "#fff");
    for (let i = 0; i < 3; i++) { const [a, b] = iso(x1 + 0.9 + i * 0.5, y2 - 0.2, 4 + 6.2 - i * 1.6); ctx.fillStyle = "#b6bff5"; ctx.fillRect(a - 1, b, 6, 0.6); }
    [[x1 + 1.2, y1 + 1.1, 5, "#ff7eb6"], [x1 + 2.4, y1 + 1, 3, "#ffd34d"], [x2 - 1, y2 - 1.2, 4, "#7de3c3"]].forEach(([gx, gy, n, c], si) => {
      for (let i = 0; i < n; i++) { const jump = busy && i === n - 1 ? Math.abs(Math.sin(t * (boost ? 14 : 7) + si)) * 3 : 0; cyl(gx, gy, 0.45, 13 + i * 2.6 + jump, 2.4, i % 2 ? c : shade(c, 1.15)); }
    });
    if (busy) for (let i = 0; i < 2; i++) { const ph = (t * 0.9 + i * 0.5) % 1; const [px2, py2] = iso(cx + 1, cy - 1, 24 + ph * 18); ctx.globalAlpha = 1 - ph; poly([[px2, py2], [px2 + 4, py2 - 1], [px2 + 5, py2 + 3], [px2 + 1, py2 + 4]], "#fff"); ctx.globalAlpha = 1; }
    gauge(x2, y1, y2, P, busy); lampOn(...iso(x2 - 0.5, y1 + 0.5, 13), st, P);
  } else if (k === "gen") { // 생성 스테이지: 계단 무대 + 번개 + 조명
    block(x1, y1, x2, y2, 0, 4, "#7d78f0");
    block(x1 + 0.2, y1 + 0.2, x2 - 0.2, y2 - 0.2, 4, 7, "#aaa6ff");
    block(x1 + 1, y1 + 0.4, x2 - 0.4, y1 + 2.4, 11, 8 + wob, "#9c97ff");
    for (let i = 0; i < 3; i++) panelL(x1 + 1, y1 + 2.4, 11, 0.5 + i * 0.9, 0.9 + i * 0.9, 1.5, 7, i % 2 ? INK : "#ff5fa2", true);
    panelL(x1 + 0.2, y2 - 0.2, 4, 0.5, 2.6, 1.5, 6, "#fff"); panelL(x1 + 0.2, y2 - 0.2, 4, 0.7, 2.4, 2.3, 5.2, busy ? (Math.floor(t * 5) % 2 ? "#c9f4ff" : "#9fe8ff") : "#eef1ff", true);
    // 조명 기둥 2개
    [[x1 + 0.3, y1 + 0.3], [x2 - 0.3, y1 + 0.3]].forEach(([gx, gy], i) => {
      const [bx, by] = iso(gx, gy, 11); ctx.fillStyle = "#5b6cf0"; ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.fillRect(bx - 1, by - 22, 2, 22); ctx.strokeRect(bx - 1, by - 22, 2, 22);
      const sw = busy ? Math.sin(t * (boost ? 5 : 2) + i * 2) * 6 : 0;
      if (busy) { ctx.fillStyle = "rgba(255,240,140,.35)"; path([[bx - 2, by - 22], [bx + 2, by - 22], [bx + 10 + sw - i * 18, by + 6], [bx - 4 + sw - i * 18, by + 8]]); ctx.fill(); }
      poly([[bx - 4, by - 26], [bx + 3, by - 26], [bx + 4, by - 21], [bx - 3, by - 21]], "#3f4fd8"); ell(bx, by - 21, 2.4, 1.3, busy ? "#fff6a8" : "#c9d0ff");
    });
    const fl = busy ? (Math.floor(t * (boost ? 10 : 5)) % 2 ? 1 : 0.6) : 0.35;
    ctx.globalAlpha = fl; const [b1x, b1y] = iso(x1 + 0.6, y2 - 1.6, 22); bolt(b1x, b1y, 1.1, "#ffe14d"); const [b2x, b2y] = iso(x2 - 0.6, y2 - 0.4, 18); bolt(b2x, b2y, 0.9, "#ffe14d"); ctx.globalAlpha = 1;
    gauge(x2, y1, y2, P, busy); lampOn(...iso(x2 - 0.5, y2 - 0.5, 11), st, P);
    const [fx, fy] = iso(x1 + 0.2, y2 - 0.2, 0); ctx.fillStyle = "#fff"; ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.beginPath(); ctx.roundRect(fx - 14, fy - 4, 14, 6, 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#4f6bff"; ctx.font = "bold 4.2px sans-serif"; ctx.textAlign = "center"; ctx.fillText("Flow", fx - 7, fy + 0.6);
  } else if (k === "review") { // 하트 유리 구슬 검수기
    block(x1, y1, x2, y2, 0, 4, "#6f86f2");
    block(x1 + 0.4, y1 + 0.4, x2 - 0.4, y2 - 0.4, 4, 8, "#5b6cf0");
    panelL(x1 + 0.4, y2 - 0.4, 4, 0.4, 1.8, 2, 6, "#fff");
    const [ox, oy] = iso(cx, cy, 24);
    ctx.save(); ctx.beginPath(); ctx.arc(ox, oy, 12, 0, 7); ctx.clip();
    ctx.fillStyle = "#fff2fa"; ctx.fillRect(ox - 13, oy - 13, 26, 26);
    const lvl = oy - 1 + Math.sin(t * 3) * (busy || alert ? 1.4 : 0.4);
    ctx.fillStyle = "#ff7eb6"; ctx.fillRect(ox - 13, lvl, 26, 14); ctx.fillStyle = "#ff9cc9"; ctx.fillRect(ox - 13, lvl, 26, 2);
    for (let i = 0; i < 5; i++) { const bx = ox - 7 + i * 3.5, by = lvl + 4 + ((i * 2.3 + (busy ? t * 6 : 0)) % 7); heart(bx, by, 1.3, "#ffd6ea", true); }
    ctx.restore();
    ctx.beginPath(); ctx.arc(ox, oy, 12, 0, 7); ctx.strokeStyle = INK; ctx.lineWidth = LW * 1.4; ctx.stroke();
    ctx.beginPath(); ctx.arc(ox - 4, oy - 4, 3.2, 0, 7); ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fill();
    cyl(cx, cy, 0.8, 34, 2.6, "#ffe14d");
    cyl(cx, cy, 0.3, 36.6, 2.4, "#7de3c3");
    if (alert) { const [ex, ey] = iso(cx, cy, 44); ctx.fillStyle = "#ff5f7a"; ctx.font = "bold 9px sans-serif"; ctx.textAlign = "center"; ctx.fillText("!", ex, ey + Math.sin(t * 8)); }
    gauge(x2, y1, y2, P, busy); lampOn(...iso(x2 - 0.7, y1 + 0.7, 12), st, P);
  } else if (k === "dock") { // 선물 포장기 + 별 간판
    block(x1, y1, x2, y2, 0, 4, "#ff8fc4");
    block(x1 + 0.2, y1 + 0.2, x2 - 0.2, y2 - 0.2, 4, 8, "#ffb0d6");
    panelL(x1 + 0.2, y2 - 0.2, 4, 0.5, 2.6, 1.8, 6.5, "#fff");
    [[x1 + 0.5, y1 + 0.5, 0, "#7de3c3"], [x1 + 1.7, y1 + 0.5, 0, "#ffe14d"], [x1 + 0.5, y1 + 1.7, 0, "#a9a3ff"], [x1 + 1.1, y1 + 1.1, 5, "#ff7eb6"]].forEach(([a, b, z, c]) => {
      block(a, b, a + 1.1, b + 1.1, 12 + z, 5, c);
      panelL(a, b + 1.1, 12 + z, 0.45, 0.65, 0, 5, "#fff", true); panelR(a + 1.1, b, 12 + z, 0.45, 0.65, 0, 5, "#fff", true);
    });
    // 동그란 별 간판
    const [sx, sy] = iso(x2 - 0.3, y2 - 0.3, 0);
    ctx.fillStyle = "#5b6cf0"; ctx.fillRect(sx - 0.8, sy - 34, 1.6, 34); ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.strokeRect(sx - 0.8, sy - 34, 1.6, 34);
    ell(sx, sy - 40, 9, 9, "#fff"); ell(sx, sy - 40, 7, 7, "#ffd6ea");
    const sp = P >= 100 ? t * 2 : 0;
    star(sx - 2.5 + Math.cos(sp) * 0.6, sy - 41, 3.2, "#ffe14d"); star(sx + 3, sy - 37.5, 2.2, "#ffe14d");
    gauge(x2, y1, y2, P, busy); lampOn(...iso(x2 - 0.5, y1 + 0.5, 12), st, P);
  }
}

// ---------- 하트 튜브 컨베이어 ----------
function drawBelt(bt, P, st) {
  const [ax, ay] = bt.a, [bx, by] = bt.b, horiz = ay === by;
  const x1 = Math.min(ax, bx), x2 = Math.max(ax, bx), y1 = Math.min(ay, by), y2 = Math.max(ay, by);
  const r = horiz ? [x1, y1 - 0.5, x2, y1 + 0.5] : [x1 - 0.5, y1, x1 + 0.5, y2];
  const boost = (FX.boost[bt.from] || 0) > performance.now();
  block(r[0], r[1], r[2], r[3], 0, 3.2, "#ff9cc9", { top: "#ffe3f1" });
  const speed = (st.busy ? 2.4 : P >= 100 ? 0.5 : P > 0 ? 0.9 : 0) * (boost ? 2.6 : 1);
  bt.off = (bt.off || 0) + speed * FX.dt;
  const len = horiz ? x2 - x1 : y2 - y1, dir = horiz ? Math.sign(bx - ax) : Math.sign(by - ay);
  ctx.strokeStyle = "#ffb6d9"; ctx.lineWidth = 0.6;
  for (let d = bt.off % 0.7; d < len; d += 0.7) {
    const u = dir > 0 ? d : len - d;
    const a = horiz ? iso(x1 + u, r[1] + 0.15, 3.2) : iso(r[0] + 0.15, y1 + u, 3.2), b = horiz ? iso(x1 + u, r[3] - 0.15, 3.2) : iso(r[2] - 0.15, y1 + u, 3.2);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  const N = 10, lit = Math.round((P / 100) * N);
  for (let i = 0; i < N; i++) {
    const u = ((i + 0.5) / N) * len, uu = dir > 0 ? u : len - u;
    const p = horiz ? iso(x1 + uu, r[3], 1.6) : iso(r[2], y1 + uu, 1.6);
    const run = st.busy && Math.floor(FX.t * 8 - i) % N === 0;
    ell(p[0], p[1], 0.9, 0.9, i < lit ? (P >= 100 ? "#3fd98a" : run ? "#fff" : "#ffcf2e") : "#f3d6e6", false);
  }
  if (P > 0) {
    const nb = Math.max(1, Math.min(4, Math.ceil(P / 25)));
    const c = bt.from === "review" ? "#ffcf2e" : bt.from === "gen" ? "#7de3c3" : "#ff5fa2";
    for (let i = 0; i < nb; i++) {
      const f = (bt.off * 0.35 + i / nb) % 1, u = (dir > 0 ? f : 1 - f) * len;
      const p = horiz ? iso(x1 + u, (r[1] + r[3]) / 2, 6.5 + Math.abs(Math.sin(FX.t * 6 + i)) * 1.2) : iso((r[0] + r[2]) / 2, y1 + u, 6.5 + Math.abs(Math.sin(FX.t * 6 + i)) * 1.2);
      heart(p[0], p[1], 2.4, c);
    }
  }
}

// ---------- 방 가구(깊이 순서대로 그림) ----------
function roomFurniture(stars) {
  const D = darkTheme(), t = FX.t, L = [];
  const add = (d, f) => L.push({ d, f });
  // 라운지: 소파 2, 탁자, 커피 머신, TV
  add(2 + 25, () => { block(2, 24, 6, 25, 0, 5, D ? "#c0507a" : "#ff8fc4"); block(2, 24, 6, 24.4, 5, 5, D ? "#a8406a" : "#ff7eb6"); [[3, 24.7], [5, 24.7]].forEach(([gx, gy]) => { const [x, y] = iso(gx, gy, 7); heart(x, y, 2, "#fff"); }); });
  add(14 + 25, () => { block(14, 24, 18, 25, 0, 5, D ? "#5a6fd8" : "#8fa2ff"); block(14, 24, 18, 24.4, 5, 5, D ? "#4a5ec0" : "#7d8cff"); });
  add(10 + 27.1, () => { cyl(10, 27.1, 0.6, 0, 4, D ? "#3fb49a" : "#7de3c3"); const [mx, my] = iso(10, 27.1, 4); ell(mx, my - 1.5, 1.6, 1.2, "#fff"); if (Math.floor(t * 1.5) % 2) { ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(mx, my - 3); ctx.quadraticCurveTo(mx + 1.5, my - 5, mx, my - 7); ctx.stroke(); } });
  add(20.1 + 23.6, () => { block(19.5, 23, 20.7, 24.2, 0, 13, D ? "#7b72e8" : "#a9a3ff"); panelL(19.5, 24.2, 0, 0.15, 1.05, 6, 11, "#fff2c4"); });
  add(2.6 + 31.5, () => { block(2, 30, 3.2, 33, 0, 4, "#3a3870"); block(2.2, 30.4, 2.6, 32.6, 4, 12, "#1d1b3a"); panelR(2.6, 30.4, 4, 0.1, 2.1, 1, 11, D ? (Math.floor(t * 0.5) % 2 ? "#6ee7ff" : "#9ff0c8") : "#bfe9ff", true); });
  // 회의실: 긴 테이블 + 의자
  add(29 + 31.5, () => {
    for (let i = 0; i < 4; i++) { cyl(26 + i * 2.2, 29.4, 0.35, 0, 3, D ? "#ff8fc4" : "#ffb0d6"); }
    block(25, 30, 33, 33, 0, 5, D ? "#6a5fd0" : "#c9b8ff");
    for (let i = 0; i < 4; i++) { const [x, y] = iso(26.5 + i * 2, 31.5, 5); ell(x, y, 1.6, 0.8, D ? "#e8e6ff" : "#fff"); }
  });
  for (let i = 0; i < 4; i++) add(26 + i * 2.2 + 33.6, () => cyl(26 + i * 2.2, 33.6, 0.35, 0, 3, D ? "#ff8fc4" : "#ffb0d6"));
  // 오락실: 게임기 4대(가까이 가서 Enter로 실행) + 뽑기
  ARCADE.forEach((c, i) => add(c.gx + 24.6, () => {
    const near = FX.near && FX.near.type === "arcade" && FX.near.i === i;
    block(c.gx, 23.5, c.gx + 1.4, 24.9, 0, 14, c.col);
    panelL(c.gx, 24.9, 0, 0.1, 1.3, 13.2, 14.6, near ? "#ffffff" : c.lite, true); // 위 간판
    const on = Math.floor(t * 3 + i) % 2;
    panelL(c.gx, 24.9, 0, 0.15, 1.25, 7.5, 12.5, near ? (on ? "#fffbd6" : "#e9fbff") : on ? "#c9f1ff" : D ? "#2d2a6e" : "#e8e6ff", true); // 화면
    panelL(c.gx, 24.9, 0, 0.3, 1.1, 4, 6, "#2d2a5e", true); // 조작판
    if (near) { const [x, y] = iso(c.gx + 0.7, 25.2, 17); ctx.font = "bold 9px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(20,16,50,.85)"; ctx.lineWidth = 3; ctx.strokeText(c.ic, x, y); ctx.fillText(c.ic, x, y); }
  }));
  add(51.8 + 30.8, () => {
    block(51, 30, 52.6, 31.6, 0, 7, "#ff7eb6"); const [x, y] = iso(51.8, 30.8, 7);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y - 7, 7, 0, 7); ctx.fillStyle = "rgba(255,242,250,.85)"; ctx.fill(); ctx.clip();
    for (let k = 0; k < 7; k++) ell(x - 4 + (k % 4) * 2.7, y - 3 - Math.floor(k / 4) * 3, 1.4, 1.4, ["#ffe14d", "#7de3c3", "#a9a3ff"][k % 3], true);
    ctx.restore(); ctx.beginPath(); ctx.arc(x, y - 7, 7, 0, 7); ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.stroke();
  });
  // 갤러리: 받침대 위 조각
  [[44.7, 8.7, "heart"], [49.7, 8.7, "star"], [47.2, 13.7, "bolt"]].forEach(([gx, gy, k]) => add(gx + gy, () => {
    cyl(gx, gy, 0.6, 0, 7, D ? "#e8e6ff" : "#fff"); const [x, y] = iso(gx, gy, 14 + Math.sin(t * 2 + gx) * 1.2);
    if (k === "heart") heart(x, y, 4, "#ff5fa2"); else if (k === "star") star(x, y, 4.5, "#ffe14d"); else bolt(x, y, 0.8, "#6ee7ff");
  }));
  return L;
}
function drawDeco(stars) {
  const list = [];
  const plant = (gx, gy) => { cyl(gx, gy, 0.45, 0, 3.5, "#ff9f6a"); const [x, y] = iso(gx, gy, 3.5); ell(x, y - 4, 4, 4, "#5fd28a"); heart(x, y - 5, 1.8, "#ff5fa2"); };
  if (stars >= 10) [[0.8, 7.8], [24, 1.2], [38, 1.2], [21, 11.5], [1.2, 22], [20.5, 35.5], [24, 35.5], [41, 1.2], [53.8, 22]].forEach(([x, y]) => list.push({ d: x + y + 1, f: () => plant(x, y) }));
  if (stars >= 30) list.push({ d: 14.5 + 33, f: () => { block(14, 33, 15.2, 34, 0, 16, "#e2463f"); panelL(14, 34, 0, 0.15, 1.05, 6, 14, Math.floor(FX.t * 2) % 2 ? "#bfe9ff" : "#9fd6ff"); } });
  if (stars >= 60) { const v = FX.vac; list.push({ d: v.x + v.y, f: () => { cyl(v.x, v.y, 0.4, 0, 1.6, "#fff"); const [sx, sy] = iso(v.x, v.y, 2.2); heart(sx, sy - 0.5, 1, Math.floor(FX.t * 3) % 2 ? "#ff5fa2" : "#ffb6d9", true); } }); }
  return list;
}

// ---------- 캐릭터(선명한 고해상도 + 남색 외곽선) ----------
const SPW = 22, SPH = 26, SPK = 6;
function sprite(who, mood) {
  const key = who + ":" + mood;
  if (FX.sprites[key]) return FX.sprites[key].ready ? FX.sprites[key] : null;
  const rec = (FX.sprites[key] = { ready: false });
  const img = new Image();
  img.onload = () => {
    const pad = 8, w = SPW * SPK, h = SPH * SPK;
    const c = document.createElement("canvas"); c.width = w + pad * 2; c.height = h + pad * 2;
    const x = c.getContext("2d"); x.drawImage(img, pad, pad, w, h);
    const o = document.createElement("canvas"); o.width = c.width; o.height = c.height; const ox = o.getContext("2d");
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; ox.drawImage(c, Math.cos(a) * 4.5, Math.sin(a) * 4.5); }
    ox.globalCompositeOperation = "source-in"; ox.fillStyle = INK; ox.fillRect(0, 0, o.width, o.height);
    ox.globalCompositeOperation = "source-over"; ox.drawImage(c, 0, 0);
    rec.c = o; rec.w = o.width / SPK; rec.h = o.height / SPK; rec.ready = true;
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(charSvg(who, mood).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
  return null;
}
function drawShadow(gx, gy, r) { const [sx, sy] = iso(gx, gy); ctx.fillStyle = darkTheme() ? "rgba(0,0,0,.35)" : "rgba(60,90,30,.22)"; ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.45, 0, 0, 7); ctx.fill(); }
function drawActor(sp, gx, gy, flip, lift, squash) {
  drawShadow(gx, gy, 5);
  if (!sp) return;
  const [sx, sy] = iso(gx, gy);
  ctx.save(); ctx.translate(sx, sy - (lift || 0) + 1);
  if (flip) ctx.scale(-1, 1);
  if (squash) ctx.scale(1 + squash, 1 - squash);
  ctx.drawImage(sp.c, -sp.w / 2, -sp.h + 1.6, sp.w, sp.h);
  ctx.restore();
}
// '나' — 노란 헬멧 + 초록 멜빵 작업자 (참고 그림 느낌)
const ME_PAL = { hat: "#ffd93b", brim: "#ffc21a", body: "#3fbf78", bib: "#5fd896", leg: "#2f8f5b" };
const isAnimal = (id) => ["sora", "jihyun", "suho", "yeojin"].includes(id);
const workerPal = (id) => (typeof WORKER !== "undefined" && WORKER[id]) || ME_PAL;
function myAvatar() { return window.TM && TM.state === "on" && TM.me ? TM.me.avatar : null; }
function drawMe(me) {
  const a = myAvatar();
  if (a && isAnimal(a)) { const hop = me.walking ? Math.abs(Math.sin(FX.t * 13)) * 1.6 : 0; const jump = me.jump > performance.now() ? Math.abs(Math.sin((me.jump - performance.now()) / 90)) * 6 : 0; return drawActor(sprite(a, me.jump > performance.now() ? "happy" : "idle"), me.x, me.y, me.flip, hop + jump); }
  drawWorker(me, a ? workerPal(a) : ME_PAL);
}
function drawWorker(me, P) {
  P = P || ME_PAL;
  const [sx, sy] = iso(me.x, me.y);
  drawShadow(me.x, me.y, 4);
  const step = me.walking ? Math.sin(FX.t * 14) : 0, hop = me.walking ? Math.abs(Math.sin(FX.t * 14)) * 1.6 : 0;
  const jump = me.jump > performance.now() ? Math.abs(Math.sin((me.jump - performance.now()) / 90)) * 5 : 0;
  ctx.save(); ctx.translate(sx, sy - hop - jump); ctx.scale(me.flip ? -1 : 1, 1);
  ctx.lineJoin = "round"; ctx.lineWidth = LW * 1.2; ctx.strokeStyle = INK;
  const R = (x, y, w, h, r, c) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = c; ctx.fill(); ctx.stroke(); };
  R(-3.6 + step * 0.8, -5, 2.6, 5, 1, P.leg); R(1 + -step * 0.8, -5, 2.6, 5, 1, P.leg);
  R(-4.2 + step * 0.8, -1.4, 3.4, 1.8, 0.9, INK); R(0.8 - step * 0.8, -1.4, 3.4, 1.8, 0.9, INK);
  R(-4.8, -13, 9.6, 9, 3, P.body); R(-3, -12, 6, 4.5, 1.2, P.bib);
  R(-6.6, -12.5 + step, 2.4, 6, 1.2, "#ffe0c4"); R(4.2, -12.5 - step, 2.4, 6, 1.2, "#ffe0c4");
  ell(0, -18.5, 6.2, 5.8, "#ffe0c4");
  ell(-2.2, -18, 0.8, 1.1, INK, true); ell(2.2, -18, 0.8, 1.1, INK, true);
  ell(-3.6, -16.4, 1.2, 0.7, "#ffb3c6", true); ell(3.6, -16.4, 1.2, 0.7, "#ffb3c6", true);
  ctx.beginPath(); ctx.arc(0, -16.6, 1.1, 0.15, Math.PI - 0.15); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -21.2, 7, 5.4, 0, Math.PI, 0); ctx.closePath(); ctx.fillStyle = P.hat; ctx.fill(); ctx.stroke();
  R(-7.6, -21.8, 15.2, 1.8, 0.9, P.brim); ell(0, -25.8, 1.4, 1, "#fff2a8");
  ctx.restore();
}
function drawItem(it) {
  const [sx, sy] = iso(it.x, it.y, 5 + Math.sin(FX.t * 4 + it.x) * 1.5);
  drawShadow(it.x, it.y, 2.5);
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.sin(FX.t * 3 + it.y) * 0.3); star(0, 0, 3.6, Math.floor(FX.t * 6) % 3 ? "#ffe14d" : "#fff6b0"); ctx.restore();
}

// ---------- 레벨 ----------
const LV_NAME = ["견습생", "조수", "기사", "반장", "공장장", "전설의 공장장"];
function level(stars) { const lv = Math.floor(Math.sqrt((stars || 0) / 4)) + 1; const a = (lv - 1) * (lv - 1) * 4, b = lv * lv * 4; return { lv, name: LV_NAME[Math.min(lv - 1, LV_NAME.length - 1)], pct: Math.round((((stars || 0) - a) / (b - a)) * 100), next: b - (stars || 0) }; }

// ---------- 지도 HTML ----------
function teamFactory(opts) {
  const global = (FX.global = !!(opts && opts.global));
  const rs = global ? globalRs() : roleState();
  const info = (FX.info = global ? globalInfo() : stationInfo(rs));
  const r = teamRoles();
  const fun = FUN.v || { stars: 0, badges: {} };
  const baton = rs.baton ? ROLES.find((x) => x.id === rs.baton) : null;
  const who = baton ? r[baton.id] : null;
  const tod = timeOfDay(), L = level(fun.stars);
  const nB = Object.keys(fun.badges || {}).length, nAll = (fun.stickers || []).length || 19;
  const hud = '<div class="fhud cute"><div class="fh-l"><span class="fh-lv" title="별조각 ' + L.next + '개 더 모으면 레벨 업"><b>Lv.' + L.lv + "</b><span>" + L.name + '</span><i><u data-w="' + L.pct + '"></u></i></span>' +
    '<span class="fh-title">' + (global ? "하이퍼 메이트 <em>" + esc((window.TM && TM.me ? (TM.users.filter((u) => (TM.presence[u.id] || {}).online).length) + "명 출근 중" : "팀 공간")) : "하이퍼 공장 <em>" + esc(S.cur.project.name || "")) + "</em></span>" +
    '<span class="fh-rate" title="' + (global ? "지금 작업 중인 팀 프로덕션들의 평균 진행률" : "다섯 공정의 평균 진행률") + '"><span>가동률</span><i><b data-w="' + info.total + '"></b></i><em>' + info.total + "%</em></span></div>" +
    '<div class="fh-r"><span class="fh-time ' + tod + '">' + { morning: "🌅", day: "☀️", evening: "🌇", night: "🌙" }[tod] + " " + clock() + "</span>" +
    '<button class="fh-pill star" data-act="funBook" title="별조각 · 스티커북">⭐<b>' + (fun.stars || 0) + "</b><span>스티커 " + nB + "/" + nAll + "</span></button>" +
    '<button class="fh-ib" data-act="fxTheme" title="밤/낮 바꾸기">' + (darkTheme() ? "🌙" : "☀️") + "</button>" +
    '<button class="fh-ib" data-act="funSound" title="효과음">' + (soundOn() ? "🔊" : "🔇") + "</button>" +
    (global ? "" : btn("팀 꾸리기", "teamSetup", { cls: "small acb", ic: "user" })) +
    (!global && baton && rs.o[baton.id].act ? btn(CHARS[who].name + "에게 부탁하기", rs.o[baton.id].act[1], { cls: "small acb go", ic: "play", data: rs.o[baton.id].act[2] }) : "") + "</div></div>";
  const labels = ORDER.map((k) => '<button class="flabel" data-st="' + k + '"><span class="fl-emo">' + ST[k].emo + "</span><b>" + ST[k].name + "</b><em>" + info.P[k] + "%</em></button>").join("") +
    '<div class="flabel lounge" data-st="lounge"><span class="fl-emo">☕</span><b>휴게실</b></div>';
  const bubs = Object.keys(CHARS).map((k) => '<div class="fbub" data-who="' + k + '"><span class="tx"></span></div>').join("") + '<div class="fbub me" data-who="me"><span class="tag me">나</span><span class="tx"></span></div>';
  const names = '<div class="fname me" data-who="me">나</div>';
  const emoBar = '<div class="femobar">' + EMOTES.map((e, i) => '<button class="femo-b" data-emo="' + e + '" title="' + (i + 1) + '번 키">' + e + "<kbd>" + (i + 1) + "</kbd></button>").join("") +
    '<button class="femo-b cheer" data-cheer="1" title="C 키 · 가까운 친구(없으면 모두)를 응원">📣<span>응원하기</span><kbd>C</kbd></button></div>';
  const first = global ? (!(window.TM && TM.state === "on" && TM.me) ? '<div class="fbanner cute"><span>🏭 하이퍼 메이트는 팀원 모두가 같이 쓰는 공간이에요. 팀 메신저에 들어가면 팀원들이 어떤 작업을 하고 있는지 여기 보여요.</span>' + btn("팀 메신저 들어가기", "teamPick", { cls: "small acb go" }) + "</div>" : "") : !(S.settings && S.settings.teamRoles) ? '<div class="fbanner cute"><span>🐶 ' + CHARS.sora.name + ": 어서 와요! 방향키로 공장을 둘러보고, 누가 어떤 일을 맡을지 먼저 정해 볼까요?</span>" + btn("팀 꾸리기", "teamSetup", { cls: "small acb go" }) + "</div>" : "";
  FX.rs = null; FX.nearSig = ""; FX.bgKey = "";
  setTimeout(startFactory, 0);
  // 좁은 화면(휴대폰): 공장 무대는 가로로 넘겨 보게 하고 처음엔 가운데를 보여 준다
  setTimeout(() => { const sc = document.querySelector(".fscroll"); if (sc && sc.scrollWidth > sc.clientWidth) sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2; }, 60);
  return '<div class="factory' + (darkTheme() ? " night" : "") + '">' + hud + first + '<div class="fscroll"><div class="fstage cute"><canvas class="fcv" width="' + CW * K + '" height="' + CH * K + '"></canvas>' +
    '<div class="flabels">' + labels + '</div><div class="fbubs">' + names + bubs + '<div class="fteam"></div></div><div class="ffx"></div><div class="fbanner2"></div><div class="fpanel"></div><div class="fpop hidden"></div>' +
    emoBar + roomsHtml() + '<div class="fkeys' + (global ? " g" : "") + '"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 이동 · <kbd>Enter</kbd> 들어가기 · <kbd>Space</kbd> 부탁·쓰다듬기' + (window.TM && TM.state === "on" ? " · 팀원 자리에서 <kbd>K</kbd> 노크" : "") + '</div></div></div></div>' + (global ? "" : teamVillage());
}
window.teamFactory = teamFactory;

// ---------- 움직임 ----------
const SPEED = { suho: 4.2, jihyun: 3.6, sora: 3, yeojin: 2.2 };
// ---------- 팀 데스크(실제 팀원 자리) ----------
function teamOn() { return window.TM && TM.state === "on" && TM.me; }
function desks() {
  if (!teamOn()) return [];
  const list = TM.users.slice().sort((a, b) => a.name.localeCompare(b.name)).slice(0, 12);
  return list.map((u, i) => { const x = 25 + (i % 4) * 3.3, y = 3 + Math.floor(i / 4) * 5; return { u, x, y, rect: [x, y, x + 1.1, y + 0.6], spot: [x + 0.55, y + 1.05] }; });
}
function drawDesk(dk) {
  const p = (TM.presence || {})[dk.u.id] || {}, st = presenceOf(p), on = p.online;
  const [x, y] = [dk.x, dk.y];
  block(x, y, x + 1.1, y + 0.6, 0, 5, "#c9b8ff");
  block(x + 0.25, y + 0.05, x + 0.85, y + 0.17, 5, 6, "#3a3870");
  const scr = { online: "#9ff0c8", away: "#ffe9a0", field: "#bfe0ff", busy: "#ffc2cf", offline: "#4a4870" }[st];
  panelL(x + 0.25, y + 0.17, 5, 0.06, 0.54, 0.8, 5.2, on && Math.floor(FX.t * 1.2) % 7 === 0 ? "#fff" : scr, true);
  if (p.devices && p.devices.includes("mobile") && !p.devices.includes("pc")) { const [mx, my] = iso(x + 0.9, y + 0.45, 5); ctx.font = "5px sans-serif"; ctx.textAlign = "center"; ctx.fillText("📱", mx, my); }
  cyl(dk.spot[0], dk.spot[1] - 0.15, 0.28, 0, 2.6, "#ff8fc4");
  if (!on) { const [zx, zy] = iso(x + 0.55, y + 0.3, 14 + Math.sin(FX.t * 2) * 1.5); ctx.fillStyle = "#8a86b8"; ctx.font = "bold 4.5px sans-serif"; ctx.textAlign = "center"; ctx.fillText("z", zx, zy); ctx.fillText("Z", zx + 2.5, zy - 3); }
}
function blocked(x, y) {
  if (!ROOMS.some((q) => inR(x, y, q.r, 0.3)) && !DOORS.some((q) => inR(x, y, q.r))) return true;
  if (FX.deskRects && FX.deskRects.some(([a, b, c, d]) => x > a - 0.25 && x < c + 0.25 && y > b - 0.25 && y < d + 0.25)) return true;
  return SOLID.some(([a, b, c, d]) => x > a - 0.35 && x < c + 0.35 && y > b - 0.35 && y < d + 0.35);
}
function stationFor(who, rs) {
  const roles = rolesOf(who);
  if (!roles.length) return { spot: null, state: { kind: "idle" }, roles };
  const pickRole = roles.find((x) => rs.o[x].busy) || roles.find((x) => rs.o[x].kind === "alert") || roles.find((x) => rs.baton === x) || roles[0];
  let key = ROLES.find((x) => x.id === pickRole).station;
  if (pickRole === "review" && rs.o.review.done && !rs.errs.length) key = "dock";
  return { key, spot: ST[key].spot, state: rs.o[pickRole], role: pickRole, roles };
}
function moveTo(a, tx, ty, sp, dt) {
  const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
  if (d < 0.05) return false;
  const st = Math.min(d, sp * dt), nx = a.x + (dx / d) * st, ny = a.y + (dy / d) * st;
  const ox = a.x, oy = a.y;
  if (!blocked(nx, ny)) { a.x = nx; a.y = ny; }
  else if (Math.abs(nx - a.x) > st * 0.25 && !blocked(nx, a.y)) a.x = nx;
  else if (Math.abs(ny - a.y) > st * 0.25 && !blocked(a.x, ny)) a.y = ny;
  if (Math.hypot(a.x - ox, a.y - oy) < st * 0.2) return false;
  const sxd = dx - dy; if (Math.abs(sxd) > 0.01) a.flip = sxd < 0;
  return true;
}

function goTo(gx, gy) { FX.me.path = routeTo(FX.me, gx, gy); }
const ROOM_C = { factory: [11.5, 11.5], office: [31, 10], gallery: [47.5, 11], lounge: [11, 29.5], meeting: [34, 26], arcade: [49, 28] };
function roomsHtml() {
  return '<div class="frooms">' + ROOMS.map((r) => '<div class="froom" data-room="' + r.id + '">' + r.emo + " " + r.name + "</div>").join("") + '</div><div class="ftv"></div>' +
    '<div class="fmini">' + ROOMS.map((r) => '<button class="fmr" data-room="' + r.id + '" title="' + r.name + '로 가기"><span>' + r.emo + "</span><i></i></button>").join("") + "</div>";
}
function placeRooms() {
  const here = roomOf(FX.me.x, FX.me.y);
  document.querySelectorAll(".froom").forEach((el) => { const r = ROOM[el.dataset.room].r; const [x, y] = fpct(...iso((r[0] + r[2]) / 2, r[1] + 1.2, 9)); el.style.left = x + "%"; el.style.top = y + "%"; });
  if ((FX.miniAt || 0) + 500 < performance.now()) {
    FX.miniAt = performance.now();
    const cnt = {}; Object.values(FX.mates || {}).forEach((m) => { const r = roomOf(m.x, m.y); if (r) cnt[r] = (cnt[r] || 0) + 1; });
    document.querySelectorAll(".fmr").forEach((b) => { const id = b.dataset.room; b.classList.toggle("here", id === here); const t = cnt[id] ? "👤" + cnt[id] : ""; const i = b.querySelector("i"); if (i.textContent !== t) i.textContent = t; });
    const tv = document.querySelector(".ftv");
    if (tv) {
      const ms = window.TM && TM.chats ? TM.chats.all || [] : [];
      const last = Array.isArray(ms) && ms.length ? ms[ms.length - 1] : null;
      const txt = last ? "📢 " + ((TM.users.find((u) => u.id === last.from) || {}).name || "") + ": " + String(last.text || "").slice(0, 40) : "📺 회의실 — 전체방 새 소식이 여기 떠요";
      if (tv.textContent !== txt) tv.textContent = txt;
    }
  }
  const tv = document.querySelector(".ftv"); if (tv) { const [x, y] = fpct(...iso(31, 21.4, 26)); tv.style.left = x + "%"; tv.style.top = y + "%"; }
}
ACT.fxTheme = () => { FX.theme = darkTheme() ? "light" : "dark"; try { localStorage.setItem("hsFxTheme", FX.theme); } catch {} FX.bgKey = ""; render(); };
function startFactory() {
  const cv = document.querySelector(".fcv");
  if (!cv) return;
  ctx = cv.getContext("2d");
  bindFactory();
  if (!FX.me) FX.me = { x: 11.5, y: 11.5, flip: false, jump: 0 };
  FX.camInit = false;
  if (!FX.nextItem) FX.nextItem = performance.now() + 6000;
  if (!FUN.v) call("fun:get").then((v) => { FUN.v = v; render(); }).catch(() => {});
  if (!FX.visited) { FX.visited = true; setTimeout(dailyVisit, 1200); }
  document.querySelectorAll("[data-w]").forEach((b) => (b.style.width = b.dataset.w + "%"));
  if (!FX.raf) { FX.last = performance.now(); FX.raf = requestAnimationFrame(tick); }
}

function tick(now) {
  const cv = document.querySelector(".fcv");
  if (!cv || (!FX.global && !(S.cur && G()))) { FX.raf = 0; return; }
  if (cv.getContext("2d") !== ctx) ctx = cv.getContext("2d");
  const dt = (FX.dt = Math.min(0.05, (now - FX.last) / 1000 || 0.016)); FX.last = now; FX.t += dt;
  if (!FX.rs || now - FX.rsAt > 400) {
    const prev = FX.sig;
    FX.rs = FX.global ? globalRs() : roleState(); FX.info = FX.global ? globalInfo() : stationInfo(FX.rs); FX.rsAt = now;
    FX.sig = JSON.stringify(FX.rs.order.map((k) => [k, FX.rs.o[k].kind, FX.rs.o[k].busy, FX.rs.o[k].say]));
    FX.changed = !!prev && prev !== FX.sig;
    if (!FX.global && FX.prevP && S.cur && FX.prevPid === S.cur.id) ORDER.forEach((k) => { if (FX.prevP[k] < 100 && FX.info.P[k] >= 100) fever(k); });
    FX.prevP = Object.assign({}, FX.info.P); FX.prevPid = FX.global ? "global" : S.cur.id;
    syncLabels();
  }
  const rs = FX.rs, info = FX.info, fun = FUN.v || { stars: 0 }, stars = fun.stars || 0;

  // 나
  const me = FX.me, k = FX.keys;
  let ix = 0, iy = 0;
  if (k.ArrowUp || k.w) { ix -= 1; iy -= 1; } if (k.ArrowDown || k.s) { ix += 1; iy += 1; }
  if (k.ArrowLeft || k.a) { ix -= 1; iy += 1; } if (k.ArrowRight || k.d) { ix += 1; iy -= 1; }
  me.walking = false;
  if (ix || iy) { me.path = null; const l = Math.hypot(ix, iy); me.walking = moveTo(me, me.x + (ix / l) * 2, me.y + (iy / l) * 2, 6.5, dt); }
  else if (me.path && me.path.length) me.walking = follow(me, 7.5, dt);
  if (me.walking && Math.random() < dt * 8) dust(me.x, me.y);
  // 내 위치를 팀에 알리기 (움직일 때 0.2초마다, 가만히 있으면 10초마다)
  // 위치는 걸을 때 0.6초마다, 멈추면 한 번, 그 외엔 1분마다 (웹 서버 무료 한도 아끼기)
  if (teamOn()) {
    const due = me.walking ? now - (FX.posAt || 0) > 600 : FX.wasWalking || now - (FX.posAt || 0) > 60000;
    if (due) { FX.posAt = now; call("team:send", { t: "pos", x: +me.x.toFixed(2), y: +me.y.toFixed(2), flip: !!me.flip }).catch(() => {}); }
    FX.wasWalking = me.walking;
  }
  const DK = desks(); FX.desks = DK; FX.deskRects = DK.map((d) => d.rect);
  const EMPTY = []; for (let i = DK.length; i < 8; i++) { const x = 25 + (i % 4) * 3.3, y = 3 + Math.floor(i / 4) * 5; EMPTY.push([x, y]); FX.deskRects.push([x, y, x + 1.1, y + 0.6]); }
  FX.mates = FX.mates || {};
  if (teamOn()) {
    for (const u of TM.users) {
      if (u.id === TM.me.id) continue;
      const pr = TM.presence[u.id] || {}, dk = DK.find((d) => d.u.id === u.id);
      if (!pr.online) { delete FX.mates[u.id]; continue; }
      const p = TM.pos[u.id], usePos = p && pr.devices && pr.devices.includes("pc") && Date.now() - p.ts < 12 * 60e3;
      const wk = (TM.work || {})[u.id], moving = p && Date.now() - p.ts < 20000;
      const idx = TM.users.indexOf(u);
      const stageSpot = FX.global && wk && wk.active && ST[wk.stage] ? [ST[wk.stage].spot[0] + ((idx % 3) - 1) * 0.9, ST[wk.stage].spot[1] + (idx % 2) * 0.5] : null;
      const tgt = usePos && (moving || !stageSpot) ? [p.x, p.y] : stageSpot || (dk ? dk.spot : [31, 17]);
      if (stageSpot && !moving && wk.busy && Math.random() < dt * 0.25) emoPop(u.id, pick(["🎨", "⚡", "💦", "✏️"]));
      let m = FX.mates[u.id];
      if (!m) m = FX.mates[u.id] = { x: tgt[0], y: tgt[1], flip: false, jump: 0 };
      const tk = tgt[0].toFixed(1) + "," + tgt[1].toFixed(1);
      if (m.tk !== tk) { m.tk = tk; if (Math.hypot(tgt[0] - m.x, tgt[1] - m.y) > 40) { m.x = tgt[0]; m.y = tgt[1]; m.path = null; } else m.path = routeTo(m, tgt[0], tgt[1]); }
      m.walking = follow(m, 6, dt);
      if (usePos && p.flip !== undefined && !m.walking) m.flip = p.flip;
      m.u = u; m.mobile = !usePos;
    }
    for (const id of Object.keys(FX.mates)) if (!TM.users.some((u) => u.id === id)) delete FX.mates[id];
  } else FX.mates = {};
  FX.items = FX.items.filter((it) => { if (Math.hypot(it.x - me.x, it.y - me.y) < 0.8) { collect(it); return false; } return now < it.until; });
  if (now > FX.nextItem) { FX.nextItem = now + rnd(25000, 45000); if (FX.items.length < 3) spawnItem(now); }

  // 친구들
  const whoList = Object.keys(CHARS);
  for (const who of whoList) {
    let a = FX.actors[who];
    const sf = stationFor(who, rs);
    const base = sf.spot || LOUNGE.spots[whoList.indexOf(who)];
    if (!a) { a = FX.actors[who] = { x: base[0], y: base[1], wait: 0, flip: false, bubbleUntil: 0, text: "", jump: 0, nextEmo: now + rnd(3000, 9000) }; a.tx = a.x; a.ty = a.y; }
    a.wait -= dt;
    if (sf.state.busy || sf.state.kind === "alert") { a.tx = base[0]; a.ty = base[1]; }
    else if (a.wait <= 0) {
      const away = Math.random() < (sf.roles.length ? 0.2 : 0.7);
      const b2 = away ? pick(WANDER) : base;
      a.tx = b2[0] + rnd(-1.2, 1.2); a.ty = b2[1] + rnd(-0.4, 0.8);
      if (blocked(a.tx, a.ty)) { a.tx = b2[0]; a.ty = b2[1]; }
      a.wait = rnd(away ? 8 : 3, away ? 14 : 7);
    }
    const tk = a.tx.toFixed(1) + "," + a.ty.toFixed(1);
    if (a.tk !== tk) { a.tk = tk; a.path = routeTo(a, a.tx, a.ty); }
    const boosted = (a.boost || 0) > now;
    a.walking = follow(a, SPEED[who] * (boosted ? 1.6 : 1), dt);
    a.working = !!sf.state.busy;
    if (FX.changed && sf.roles.length && sf.state.say) talk(who, say(who, sf.state.say, sf.state.kind), 4500);
    a.mood = a.jump > now || boosted ? "happy" : sf.roles.length ? MOOD[sf.state.kind] || "idle" : "happy";
    if (now > a.nextEmo) { a.nextEmo = now + rnd(6000, 12000); autoEmo(who, sf); }
  }
  FX.changed = false;
  if (now > FX.nextChat) { FX.nextChat = now + rnd(16000, 30000); if (FX.t > 3) chatter(); }
  if (stars >= 60) { const v = FX.vac; if (Math.hypot(v.tx - v.x, v.ty - v.y) < 0.1 || !moveTo(v, v.tx, v.ty, 1.4, dt)) { v.tx = rnd(1, 21); v.ty = rnd(22, 36); } }

  // ---- 그리기 ----
  const tod = timeOfDay(), D = darkTheme();
  const [px, py] = iso(me.x, me.y, 10);
  const wantX = Math.max(0, Math.min(WW - CW, px - CW / 2)), wantY = Math.max(0, Math.min(WH - CH, py - CH / 2));
  if (!FX.camInit) { CAMX = wantX; CAMY = wantY; FX.camInit = true; } else { const f = Math.min(1, dt * 6); CAMX += (wantX - CAMX) * f; CAMY += (wantY - CAMY) * f; }
  const bgKey = [stars >= 10, stars >= 30, stars >= 60, stars >= 100, FX.theme].join();
  if (FX.bgKey !== bgKey || !FX.bg) {
    const c = document.createElement("canvas"); c.width = WW * K; c.height = WH * K;
    const keep = ctx; ctx = c.getContext("2d"); ctx.setTransform(K, 0, 0, K, 0, 0); ctx.lineJoin = "round"; ctx.lineCap = "round";
    drawBackground(stars); ctx = keep; FX.bg = c; FX.bgKey = bgKey;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = D ? "#0b0a1c" : "#d6f59e"; ctx.fillRect(0, 0, CW * K, CH * K);
  ctx.drawImage(FX.bg, Math.round(-CAMX * K), Math.round(-CAMY * K));
  ctx.setTransform(K, 0, 0, K, -CAMX * K, -CAMY * K); ctx.lineJoin = "round"; ctx.lineCap = "round";
  // 떠다니는 반딧불(밤) / 비눗방울(낮)
  for (let i = 0; i < 18; i++) { const x = (i * 97 + FX.t * (3 + (i % 4))) % WW, y = 60 + ((i * 71) % (WH - 120)) + Math.sin(FX.t + i) * 5; ctx.beginPath(); ctx.arc(x, y, D ? 0.9 : 1.6 + (i % 3), 0, 7); ctx.fillStyle = D ? "rgba(255,240,150," + (0.35 + 0.35 * Math.sin(FX.t * 2 + i)) + ")" : "rgba(255,255,255,.55)"; ctx.fill(); }
  BELTS.forEach((b) => drawBelt(b, info.P[b.from], info.st[b.from] || {}));
  const list = [];
  ORDER.forEach((key) => { const f = ST[key].fp; list.push({ d: f[2] + f[3] - 0.5, f: () => drawMachine(key, info.P[key], info.st[key] || {}) }); });
  roomFurniture(stars).forEach((x) => list.push(x));
  drawDeco(stars).forEach((x) => list.push(x));
  FX.items.forEach((it) => list.push({ d: it.x + it.y, f: () => drawItem(it) }));
  for (const who of whoList) {
    const a = FX.actors[who];
    const hop = a.walking ? Math.abs(Math.sin(FX.t * 13)) * 1.6 : a.working ? Math.abs(Math.sin(FX.t * 9)) * 1.4 : 0;
    const jump = a.jump > now ? Math.abs(Math.sin((a.jump - now) / 90)) * 6 : 0;
    const squash = a.working ? Math.sin(FX.t * 18) * 0.03 : 0;
    list.push({ d: a.x + a.y + 0.6, f: () => drawWorker({ x: a.x, y: a.y - (a.working ? hop * 0.02 : 0), flip: a.flip, walking: a.walking, jump: a.jump }, workerPal("npc-" + who)) });
  }
  list.push({ d: me.x + me.y + 0.6, f: () => drawMe(me) });
  DK.forEach((dk) => list.push({ d: dk.x + dk.y + 1.2, f: () => drawDesk(dk) }));
  EMPTY.forEach(([x, y]) => list.push({ d: x + y + 1.2, f: () => { block(x, y, x + 1.1, y + 0.6, 0, 5, D ? "#4a429a" : "#c9b8ff"); block(x + 0.25, y + 0.05, x + 0.85, y + 0.17, 5, 6, "#3a3870"); panelL(x + 0.25, y + 0.17, 5, 0.06, 0.54, 0.8, 5.2, "#2a2860", true); cyl(x + 0.55, y + 0.9, 0.28, 0, 2.6, D ? "#7b72e8" : "#ff8fc4"); } }));
  for (const m of Object.values(FX.mates)) {
    const avId = m.u.avatar, jump = m.jump > now ? Math.abs(Math.sin((m.jump - now) / 90)) * 6 : 0;
    if (isAnimal(avId)) { const hop = m.walking ? Math.abs(Math.sin(FX.t * 13)) * 1.6 : 0; list.push({ d: m.x + m.y + 0.6, f: () => drawActor(sprite(avId, jump ? "happy" : "idle"), m.x, m.y, m.flip, hop + jump) }); }
    else list.push({ d: m.x + m.y + 0.6, f: () => drawWorker({ x: m.x, y: m.y, flip: m.flip, walking: m.walking, jump: m.jump }, workerPal(avId)) });
  }
  list.sort((p, q) => p.d - q.d).forEach((x) => x.f());
  if (D) {
    ctx.globalCompositeOperation = "lighter";
    ORDER.forEach((key) => { const f = ST[key].fp; const [sx, sy] = iso((f[0] + f[2]) / 2, f[3] + 0.6); const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, 40); g.addColorStop(0, "rgba(120,180,255,.22)"); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(sx - 40, sy - 40, 80, 80); });
    [42.7, 45.1, 47.5].forEach((gx, i) => { const [sx, sy] = iso(gx, 25.5, 10); const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, 24); g.addColorStop(0, ["rgba(255,95,162,.3)", "rgba(110,231,255,.3)", "rgba(255,225,77,.25)"][i]); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(sx - 24, sy - 24, 48, 48); });
    ctx.globalCompositeOperation = "source-over";
  } else if (tod !== "day") {
    ctx.setTransform(K, 0, 0, K, 0, 0);
    ctx.fillStyle = { morning: "rgba(255,190,150,.12)", evening: "rgba(255,120,90,.16)", night: "rgba(40,40,120,.32)" }[tod]; ctx.fillRect(0, 0, CW, CH);
    if (tod === "night" || tod === "evening") {
      ctx.globalCompositeOperation = "lighter";
      ctx.setTransform(K, 0, 0, K, -CAMX * K, -CAMY * K);
      ORDER.forEach((key) => { const f = ST[key].fp; const [sx, sy] = iso((f[0] + f[2]) / 2, f[3] + 0.6); const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, 36); g.addColorStop(0, "rgba(255,220,140,.3)"); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(sx - 36, sy - 36, 72, 72); });
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.setTransform(K, 0, 0, K, -CAMX * K, -CAMY * K);
  }
  if (stars >= 100) {
    ctx.globalCompositeOperation = "lighter";
    ["rgba(255,80,160,.16)", "rgba(80,200,255,.16)", "rgba(255,220,80,.14)"].forEach((c, i) => { const [sx, sy] = iso(47 + Math.sin(FX.t * 0.7 + i * 2) * 5, 29 + Math.cos(FX.t * 0.5 + i) * 5); ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(sx, sy, 26, 13, 0, 0, 7); ctx.fill(); });
    ctx.globalCompositeOperation = "source-over";
  }
  syncLabels(); placeRooms(); placeBubbles(now);
  updateNear();
  FX.raf = requestAnimationFrame(tick);
}

const fpct = (sx, sy) => [((sx - CAMX) / CW) * 100, ((sy - CAMY) / CH) * 100];
function syncLabels() {
  const root = document.querySelector(".flabels"); if (!root || !FX.info) return;
  root.querySelectorAll(".flabel").forEach((el) => {
    const k = el.dataset.st;
    if (k === "lounge") { el.style.display = "none"; return; }
    const s = ST[k], f = s.fp, P = FX.info.P[k], st = FX.info.st[k] || {};
    const top = { lab: 36, plan: 32, gen: 42, review: 50, dock: 30 }[k];
    const [x, y] = fpct(...iso((f[0] + f[2]) / 2, (f[1] + f[3]) / 2, top));
    el.style.left = x + "%"; el.style.top = y + "%";
    const cls = "flabel " + (st.busy ? "busy" : FX.global ? (FX.info.cnt[k] ? "done" : "") : P >= 100 ? "done" : st.kind === "alert" ? "alert" : "");
    if (el.className !== cls) el.className = cls;
    const em = el.querySelector("em"), etx = FX.global ? (FX.info.cnt[k] ? (st.busy ? "🎨 " : "👤 ") + FX.info.cnt[k] : "비어 있음") : P + "%" + (FX.info.cnt[k] ? " · " + FX.info.cnt[k] : "");
    if (em && em.textContent !== etx) em.textContent = etx;
  });
  const rate = document.querySelector(".fh-rate"); if (rate) { rate.querySelector("b").style.width = FX.info.total + "%"; rate.querySelector("em").textContent = FX.info.total + "%"; }
}
function placeTeam() {
  const box = document.querySelector(".fteam"); if (!box) return;
  const want = new Set();
  const me = FX.me;
  if (teamOn()) {
    want.add("me");
    for (const m of Object.values(FX.mates)) want.add("m:" + m.u.id);
    for (const dk of FX.desks || []) want.add("d:" + dk.u.id);
  }
  box.querySelectorAll("[data-k]").forEach((el) => { if (!want.has(el.dataset.k)) el.remove(); });
  for (const k of want) {
    let el = box.querySelector('[data-k="' + k + '"]');
    if (!el) { el = document.createElement("div"); el.dataset.k = k; box.appendChild(el); }
    if (k === "me") { el.className = "ftn me"; el.textContent = TM.me.name; const [x, y] = fpct(...iso(me.x, me.y, -3)); el.style.left = x + "%"; el.style.top = y + "%"; continue; }
    const id = k.slice(2);
    if (k[0] === "m") {
      const m = FX.mates[id], p = TM.presence[id] || {}, st = presenceOf(p), unread = (TM.unread || {})[id] || 0;
      const txt = (m.mobile ? "📱 " : "") + m.u.name + (unread ? " 💬" + unread : "");
      el.className = "ftn mate " + st; if (el.textContent !== txt) el.textContent = txt;
      const [x, y] = fpct(...iso(m.x, m.y, -3)); el.style.left = x + "%"; el.style.top = y + "%";
    } else {
      const dk = (FX.desks || []).find((d) => d.u.id === id); if (!dk) continue;
      const p = TM.presence[id] || {}, st = presenceOf(p);
      const txt = (dk.u.id === TM.me.id ? "내 자리" : dk.u.name) + " " + ({ online: "🟢", away: "🌙", field: "🚚", busy: "⛔", offline: "💤" }[st]);
      el.className = "ftd " + st; if (el.textContent !== txt) el.textContent = txt;
      const [x, y] = fpct(...iso(dk.x + 0.55, dk.y + 0.3, 15)); el.style.left = x + "%"; el.style.top = y + "%";
    }
  }
  const myTag = document.querySelector('.fname[data-who="me"]'); if (myTag) myTag.style.display = teamOn() ? "none" : "";
}
function placeBubbles(now) {
  placeTeam();
  document.querySelectorAll(".fbub, .fname").forEach((el) => {
    const who = el.dataset.who, a = who === "me" ? FX.me : FX.actors[who]; if (!a) return;
    const name = el.classList.contains("fname");
    const [x, y] = fpct(...iso(a.x, a.y, name ? -3 : 30));
    el.style.left = x + "%"; el.style.top = y + "%";
    if (name) return;
    const show = now < (a.bubbleUntil || 0) && a.text;
    const tx = el.querySelector(".tx"); if (show && tx.textContent !== a.text) tx.textContent = a.text;
    el.classList.toggle("on", !!show);
  });
}
function talk(who, text, ms) { const a = who === "me" ? FX.me : FX.actors[who]; if (!a) return; a.text = text; a.bubbleUntil = performance.now() + (ms || 4000); }

// ---------- 이모티콘·응원·피버 ----------
function emoPop(who, emo, big) {
  const a = who === "me" ? FX.me : FX.actors[who] || (FX.mates || {})[who]; if (!a) return;
  const box = document.querySelector(".ffx"); if (!box) return;
  const el = document.createElement("div"); el.className = "femo" + (big ? " big" : ""); el.textContent = emo;
  const [x, y] = fpct(...iso(a.x, a.y, 30));
  el.style.left = x + "%"; el.style.top = y + "%";
  box.appendChild(el); setTimeout(() => el.remove(), 1800);
}
function burst(gx, gy, z, list, n) {
  const box = document.querySelector(".ffx"); if (!box) return;
  const [x, y] = fpct(...iso(gx, gy, z));
  for (let i = 0; i < (n || 6); i++) {
    const el = document.createElement("i"); el.className = "fpart"; el.textContent = pick(list);
    el.style.left = x + "%"; el.style.top = y + "%";
    el.style.setProperty("--dx", rnd(-50, 50) + "px"); el.style.setProperty("--dy", rnd(-70, -25) + "px"); el.style.animationDelay = rnd(0, 0.25) + "s";
    box.appendChild(el); setTimeout(() => el.remove(), 1600);
  }
}
function dust(gx, gy) {
  const box = document.querySelector(".ffx"); if (!box) return;
  const [x, y] = fpct(...iso(gx, gy, 0)); const el = document.createElement("i"); el.className = "fdust";
  el.style.left = x + rnd(-0.6, 0.6) + "%"; el.style.top = y + "%"; box.appendChild(el); setTimeout(() => el.remove(), 600);
}
const REACT = {
  sora: { "👍": "😊", "❤️": "☺️", "🎉": "🎊", "😂": "🙂", "😮": "🤔", "😢": "🫂", "🔥": "✨", "💪": "👌" },
  jihyun: { "👍": "🤩", "❤️": "💖", "🎉": "🥳", "😂": "🤣", "😮": "😱", "😢": "😭", "🔥": "🔥", "💪": "💪" },
  suho: { "👍": "🐾", "❤️": "💕", "🎉": "🕺", "😂": "😆", "😮": "❗", "😢": "🥺", "🔥": "🔥", "💪": "💪" },
  yeojin: { "👍": "😽", "❤️": "😻", "🎉": "🎶", "😂": "😹", "😮": "🙀", "😢": "😿", "🔥": "☕", "💪": "😴" },
};
const REACT_LINE = {
  "👍": { sora: "고마워요.", jihyun: "엄지 받았다!!", suho: "최고최고!!", yeojin: "헤헤~ 좋아요~" },
  "❤️": { sora: "...저도요.", jihyun: "헉!! 하트!!", suho: "나도 좋아해!!", yeojin: "골골골~" },
  "🎉": { sora: "축하해요.", jihyun: "파티다!!", suho: "춤춘다!!", yeojin: "케이크는요~?" },
  "😂": { sora: "후후.", jihyun: "ㅋㅋㅋㅋ!!", suho: "와하하!!", yeojin: "냐하하~" },
  "😮": { sora: "무슨 일이에요?", jihyun: "헉!! 뭐예요?!", suho: "어디어디?!", yeojin: "놀랐잖아요~" },
  "😢": { sora: "괜찮아요, 같이 해요.", jihyun: "울지 마요!!", suho: "내가 더 열심히 할게!", yeojin: "토닥토닥~" },
  "🔥": { sora: "불태워 봐요.", jihyun: "의욕 충전!!", suho: "활활!!", yeojin: "뜨거워요~" },
  "💪": { sora: "힘낼게요.", jihyun: "파이팅!!", suho: "근육 자랑!!", yeojin: "저는 쉬면서 응원~" },
};
function emote(emo) {
  FX.me.jump = performance.now() + 500;
  if (teamOn()) call("team:send", { t: "emo", emo, to: FX.near && FX.near.type === "mate" ? FX.near.id : "" }).catch(() => {});
  emoPop("me", emo, true);
  chime("pet");
  call("fun:event", { kind: "emote", emo }).then(onFun).catch(() => {});
  const near = Object.keys(CHARS).filter((w) => { const a = FX.actors[w]; return a && Math.hypot(a.x - FX.me.x, a.y - FX.me.y) < 5; });
  const who = near.length ? near : [pick(Object.keys(CHARS))];
  who.forEach((w, i) => setTimeout(() => { emoPop(w, REACT[w][emo] || "😊"); const a = FX.actors[w]; if (a) a.jump = performance.now() + 600; if (i === 0) talk(w, REACT_LINE[emo][w], 2200); }, 400 + i * 260));
}
const CHEER_LINE = { sora: ["고마워요, 더 잘해 볼게요.", "응원 덕분에 집중이 잘 돼요."], jihyun: ["헉!! 응원 받았다!! 더 꼼꼼히!!", "힘이 펄펄!!"], suho: ["우오오! 두 배 속도!!", "부스트 온!!"], yeojin: ["헤헤~ 힘이 나요~", "졸음이 싹 달아났어요~"] };
async function cheer(target) {
  if (teamOn() && FX.near && FX.near.type === "mate" && !target) {
    const id = FX.near.id, u = TM.users.find((x) => x.id === id);
    FX.me.jump = performance.now() + 700; emoPop("me", "📣", true); talk("me", (u ? u.name : "") + " 파이팅!", 1800); chime("sticker");
    call("team:send", { t: "cheer", to: id }).catch(() => {}); call("team:send", { t: "emo", emo: "📣" }).catch(() => {});
    return;
  }
  const list = target ? [target] : Object.keys(CHARS);
  FX.me.jump = performance.now() + 700; emoPop("me", "📣", true); talk("me", target ? CHARS[target].name + " 파이팅!" : "다들 파이팅!", 1800);
  chime("sticker");
  list.forEach((w, i) => setTimeout(() => {
    const a = FX.actors[w]; if (!a) return;
    a.jump = performance.now() + 1400; a.boost = performance.now() + 6000;
    emoPop(w, pick(["💪", "✨", "🔥", "🥰"])); burst(a.x, a.y, 20, ["✨", "💖", "⭐"], 5);
    if (i === 0 || target) talk(w, pick(CHEER_LINE[w]), 2600);
    const sf = stationFor(w, FX.rs || roleState()); if (sf.key && sf.state.busy) { FX.boost[sf.key] = performance.now() + 6000; floatText(...iso(...ST[sf.key].spot, 26), "⚡ 부스트!"); }
  }, 250 + i * 200));
  try { const r = await call("fun:event", { kind: "cheer", who: target || "" }); if (!r.tooSoon) floatText(...iso(FX.me.x, FX.me.y, 30), "+" + (r.stars || 1) + " ⭐"); onFun(r); FX.nearSig = ""; } catch {}
}
function fever(k) {
  const s = ST[k];
  const b = document.querySelector(".fbanner2");
  if (b) { b.textContent = "🎉 피버 타임! " + s.name + " 100% 🎉"; b.classList.remove("on"); void b.offsetWidth; b.classList.add("on"); }
  confetti(90); chime("sticker");
  Object.keys(CHARS).forEach((w, i) => setTimeout(() => { const a = FX.actors[w]; if (a) { a.jump = performance.now() + 2000; emoPop(w, pick(["🎉", "🥳", "🙌", "🎊"])); } }, i * 180));
  burst(...s.spot, 24, ["🎉", "⭐", "💖", "🎊"], 10);
  call("fun:event", { kind: "fever", who: S.cur.id + ":" + k }).then(onFun).catch(() => {});
}
const AUTO = { lab: ["🎨", "💡", "🖌️"], plan: ["📖", "✏️", "🤔"], gen: ["⚡", "🖼️", "💦"], review: ["🔍", "👀", "✅"], dock: ["📦", "🎁", "🚚"] };
function autoEmo(who, sf) {
  const a = FX.actors[who]; if (!a || performance.now() < a.bubbleUntil) return;
  let e;
  if (sf.state.kind === "alert") e = "❗";
  else if (sf.state.busy) e = Math.random() < 0.3 ? "💦" : pick(AUTO[sf.key] || ["💦"]);
  else if (!sf.roles.length) e = pick(["☕", "💤", "🎵", "🍩"]);
  else if (sf.state.done) e = pick(["✨", "😊", "🎶"]);
  else {
    const buddy = Object.keys(CHARS).find((w) => w !== who && FX.actors[w] && Math.hypot(FX.actors[w].x - a.x, FX.actors[w].y - a.y) < 1.6);
    e = buddy ? "💕" : pick(["🎵", "😊", "👀"]);
  }
  emoPop(who, e);
}

// 가까이 있는 기계/친구 안내판
function updateNear() {
  const me = FX.me;
  let best = null;
  for (const who of Object.keys(CHARS)) { const a = FX.actors[who]; const d = Math.hypot(a.x - me.x, a.y - me.y); if (d < 1.4 && (!best || d < best.d)) best = { type: "char", who, d }; }
  if (!best) for (const k of ORDER) { const f = ST[k].fp; const d = Math.max(f[0] - me.x, me.x - f[2], 0) + Math.max(f[1] - me.y, me.y - f[3], 0); if (d < 1.9 && (!best || d < best.d)) best = { type: "st", key: k, d }; }
  if (teamOn()) {
    for (const m of Object.values(FX.mates || {})) { const d = Math.hypot(m.x - me.x, m.y - me.y); if (d < 1.5 && (!best || d < best.d || best.type !== "mate")) best = { type: "mate", id: m.u.id, d }; }
    if (!best || best.type !== "mate") for (const dk of FX.desks || []) { if (dk.u.id === TM.me.id) continue; const d = Math.hypot(dk.spot[0] - me.x, dk.spot[1] - me.y); if (d < 1.3 && (!best || d < best.d)) best = { type: "mate", id: dk.u.id, d, desk: true }; }
  }
  if (!best && me.x > 1.5 && me.x < 7.5 && me.y > 8 && me.y < 12.8) best = { type: "lounge" };
  if (!best) ARCADE.forEach((c, i) => { const d = Math.hypot(c.gx + 0.7 - me.x, 25.6 - me.y); if (d < 1.3 && (!best || d < best.d)) best = { type: "arcade", i, d }; });
  const sig = best ? best.type + (best.key || best.who || best.id || "") + (best.i != null ? best.i : "") + (best.type === "mate" ? JSON.stringify(TM.presence[best.id] || {}) + ((TM.unread || {})[best.id] || 0) : "") + JSON.stringify(FX.info.P) + (FX.sig || "") + JSON.stringify((FUN.v && FUN.v.friends) || {}) : "";
  if (sig === FX.nearSig) return;
  FX.nearSig = sig; FX.near = best;
  const el = document.querySelector(".fpanel"); if (!el) return;
  if (!best) { el.classList.remove("on"); return; }
  if (best.type === "mate") {
    const u = TM.users.find((x) => x.id === best.id) || { name: "?", avatar: "worker-y" }, p = TM.presence[best.id] || {}, st = presenceOf(p), n = (TM.unread || {})[best.id] || 0;
    el.innerHTML = '<div class="fpn"><span class="fpav">' + avatarSvg(u.avatar, "happy") + "</span><b>" + esc(u.name) + (best.desk ? "의 자리" : "") + "</b><span>" + (st === "offline" ? "⚪ " + (agoText(p.lastSeen) || "오프라인") : STATUS_LABEL[st]) + (p.devices && p.devices.includes("mobile") ? " · 📱" : "") + "</span>" + (n ? '<i class="tbadge">' + n + "</i>" : "") + "</div>" +
      "<p>" + (st === "offline" ? "지금은 자리에 없어요. 노크하면 들어왔을 때 알려 줘요." : st === "busy" ? "바쁨 상태예요. 급한 일이면 노크해 주세요." : "노크하면 상대 화면에 똑똑 소리와 함께 알림이 떠요.") + "</p>" +
      '<div class="fpk"><kbd>K</kbd> 노크하기 · <kbd>M</kbd> 메시지 · <kbd>C</kbd> 응원 · <kbd>1</kbd>~<kbd>8</kbd> 이모티콘</div>';
    el.classList.add("on"); return;
  }
  if (best.type === "arcade") {
    const c = ARCADE[best.i], g = (window.ARCADE_GAMES || {})[c.key] || { name: c.key, best: () => 0 };
    el.innerHTML = '<div class="fpn"><span class="fl-emo">' + c.ic + "</span><b>" + esc(g.name) + '</b><span>최고 ' + g.best() + "점</span></div><div class=\"fpk\"><kbd>Enter</kbd> 게임 시작</div>";
    el.classList.add("on"); return;
  }
  if (best.type === "lounge") {
    el.innerHTML = '<div class="fpn"><span class="fl-emo">☕</span><b>휴게실</b><span>맡은 일이 없는 친구들이 쉬는 곳</span></div><p>커피 한 잔 하고 가요. 별조각이 쌓이면 공장에 화분·뽑기 기계·하트 간판·파티 조명이 생겨요.</p><div class="fpk"><kbd>Enter</kbd> 쉼터 (스트레칭 · 숨 고르기) · <kbd>C</kbd> 다 같이 응원하기 · <kbd>1</kbd>~<kbd>8</kbd> 이모티콘</div>';
  } else if (best.type === "char") {
    const who = best.who, roles = rolesOf(who);
    el.innerHTML = '<div class="fpn"><span class="tag ' + who + '">' + CHARS[who].name + "</span><span>" + (roles.length ? roles.map((r) => ROLES.find((x) => x.id === r).name).join(" · ") : "쉬는 중") + "</span>" + hearts(who) + "</div><p>" + esc(CHARS[who].trait) + '</p><div class="fpk"><kbd>Space</kbd> 쓰다듬기 · <kbd>C</kbd> 응원하기 · <kbd>Enter</kbd> 자세히</div>';
  } else {
    const k = best.key, s = ST[k], P = FX.info.P[k], st = FX.info.st[k] || {}, who = teamRoles()[s.role];
    if (FX.global) {
      const here = st.here || [];
      el.innerHTML = '<div class="fpn"><span class="fl-emo">' + s.emo + "</span><b>" + s.name + "</b><span>" + s.sub + "</span></div>" +
        (here.length ? '<div class="fwork">' + here.map((x) => '<div class="fw"><span class="fpav">' + avatarSvg(x.u.avatar, x.w.busy ? "work" : "idle") + "</span><div><b>" + esc(x.u.name) + "</b><span>" + esc(x.w.name) + " · " + (x.w.total || 0) + "%" + (x.w.busy && x.w.active ? " · 🎨 그리는 중" : "") + "</span></div></div>").join("") + "</div>" : "<p>지금 이 공정에 있는 팀 프로덕션이 없어요.</p>") +
        '<div class="fpk"><kbd>Enter</kbd> 내 프로젝트의 ' + s.sub.replace(/^[①-⑤] /, "") + " 화면으로</div>";
      el.classList.add("on"); return;
    }
    el.innerHTML = '<div class="fpn"><span class="fl-emo">' + s.emo + "</span><b>" + s.name + "</b><span>" + s.sub + '</span><span class="fpp ' + (P >= 100 ? "done" : st.busy ? "busy" : "") + '">' + P + "%</span></div>" +
      '<div class="fpbar">' + Array.from({ length: 10 }, (_, i) => '<i class="' + (i < Math.round(P / 10) ? (P >= 100 ? "g" : "y") : "") + '"></i>').join("") + "</div>" +
      "<p><b>" + CHARS[who].name + ":</b> " + esc(say(who, st.say || "", st.kind)) + "</p>" +
      '<div class="fpk"><kbd>Enter</kbd> ' + s.sub.replace(/^[①-⑤] /, "") + " 화면으로" + (st.act && st.act[1] !== "tab" ? " · <kbd>Space</kbd> " + esc(st.act[0]) : "") + (st.busy ? " · <kbd>C</kbd> 응원해서 부스트" : "") + "</div>";
  }
  el.classList.add("on");
}

// ---------- 키보드·클릭 ----------
function typing() { const a = document.activeElement; return a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable); }
function factoryActive() { const m = document.querySelector("#modal"); return document.querySelector(".fcv") && !(m && !m.classList.contains("hidden")) && !document.querySelector("#tour.on") && !typing(); }
if (!window.__fxKeys) {
  window.__fxKeys = true;
  const MAP = { ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", w: "w", a: "a", s: "s", d: "d", W: "w", A: "a", S: "s", D: "d" };
  window.addEventListener("keydown", (e) => {
    if (!factoryActive() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (MAP[e.key]) { FX.keys[MAP[e.key]] = true; e.preventDefault(); return; }
    if (e.repeat) return;
    if (/^[1-8]$/.test(e.key)) { e.preventDefault(); emote(EMOTES[Number(e.key) - 1]); return; }
    if ((e.key === "k" || e.key === "K") && FX.near && FX.near.type === "mate") { e.preventDefault(); knockMate(FX.near.id); return; }
    if ((e.key === "m" || e.key === "M") && FX.near && FX.near.type === "mate") { e.preventDefault(); FX.keys = {}; window.teamOpen && teamOpen(FX.near.id); return; }
    if (e.key === "c" || e.key === "C") { e.preventDefault(); cheer(FX.near && FX.near.type === "char" ? FX.near.who : null); return; }
    if (e.key === "Enter" || e.key === " ") { if (document.activeElement && document.activeElement.tagName === "BUTTON" && !document.activeElement.closest(".fstage")) return; e.preventDefault(); interact(e.key === "Enter"); }
    if (e.key === "Escape") closePop();
  });
  window.addEventListener("keyup", (e) => { if (MAP[e.key]) FX.keys[MAP[e.key]] = false; });
  window.addEventListener("blur", () => { FX.keys = {}; });
}
function interact(enter) {
  const n = FX.near;
  if (!n) { FX.me.jump = performance.now() + 500; talk("me", pick(["음… 어디부터 볼까?", "기계 앞에 가 볼까?", "오늘도 힘내자!"]), 2000); return; }
  if (n.type === "arcade") { FX.keys = {}; emoPop("me", "🕹️"); if (window.playArcade) playArcade(ARCADE[n.i].key); return; }
  if (n.type === "lounge") { talk("me", "커피 한 잔… 좋다! ☕", 2000); emoPop("me", "☕"); if (enter && window.openRest) { FX.keys = {}; openRest(); } return; }
  if (n.type === "char") { if (enter) openPop(n.who); else pet(n.who); return; }
  if (n.type === "mate") { if (enter) { FX.keys = {}; window.teamOpen && teamOpen(n.id); } else knockMate(n.id); return; }
  const s = ST[n.key], st = FX.info.st[n.key] || {};
  if (FX.global) { goMyProject(s.tab); return; }
  if (enter || !st.act || st.act[1] === "tab") { S.tab = s.tab; render(); return; }
  const [, fn, data] = st.act; if (ACT[fn]) ACT[fn](data || {});
}
function bindFactory() {
  const root = document.querySelector(".factory");
  if (!root || root.dataset.bound) return;
  root.dataset.bound = "1";
  root.querySelectorAll(".flabel[data-st]").forEach((el) => el.addEventListener("click", (e) => { e.stopPropagation(); const k = el.dataset.st; if (!ST[k]) return; if (FX.global) { goTo(ST[k].spot[0], ST[k].spot[1]); return; } S.tab = ST[k].tab; render(); }));
  root.querySelectorAll(".fmr").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); b.blur(); const c = ROOM_C[b.dataset.room]; goTo(c[0], c[1]); }));
  root.querySelectorAll(".femo-b").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); b.blur(); if (b.dataset.cheer) cheer(FX.near && FX.near.type === "char" ? FX.near.who : null); else emote(b.dataset.emo); }));
  const cv = root.querySelector(".fcv");
  cv.addEventListener("click", (e) => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const r = cv.getBoundingClientRect(), sx = ((e.clientX - r.left) / r.width) * CW + CAMX, sy = ((e.clientY - r.top) / r.height) * CH + CAMY;
    for (const m of Object.values(FX.mates || {})) { const [ax, ay] = iso(m.x, m.y); if (Math.abs(sx - ax) < 8 && sy < ay + 3 && sy > ay - 28) { window.teamOpen && teamOpen(m.u.id); return; } }
    for (const who of Object.keys(CHARS)) { const a = FX.actors[who]; const [ax, ay] = iso(a.x, a.y); if (Math.abs(sx - ax) < 8 && sy < ay + 3 && sy > ay - 28) { pet(who); openPop(who); return; } }
    closePop();
    const [gx, gy] = unIso(sx, sy);
    if (gx > 0 && gy > 0 && gx < GW && gy < GH) goTo(gx, gy);
  });
  root.querySelector(".fstage").addEventListener("click", (e) => { if (!e.target.closest(".fpop") && !e.target.closest(".fcv")) closePop(); });
}

// ---------- 별조각 ----------
function spawnItem(now) {
  for (let i = 0; i < 20; i++) { const x = rnd(1.5, GW - 1.5), y = rnd(1.5, GH - 1.5); if (!blocked(x, y)) { FX.items.push({ x, y, until: now + 90000 }); return; } }
}
async function collect(it) {
  floatText(...iso(it.x, it.y, 16), "+1 ⭐"); chime("collect"); burst(it.x, it.y, 8, ["⭐", "✨"], 5);
  FX.me.jump = performance.now() + 500;
  talk("me", pick(["별조각 득템!", "반짝반짝!", "하나 더 주웠다!"]), 1600);
  try { onFun(await call("fun:event", { kind: "collect" })); } catch {}
}
function floatText(sx, sy, text, cls) {
  const box = document.querySelector(".ffx"); if (!box) return;
  const el = document.createElement("div"); el.className = "ffloat " + (cls || ""); el.textContent = text;
  const [x, y] = fpct(sx, sy); el.style.left = x + "%"; el.style.top = y + "%";
  box.appendChild(el); setTimeout(() => el.remove(), 1300);
}
function confetti(n) {
  const box = document.querySelector(".ffx"); if (!box) return;
  const cs = ["#ff8fc4", "#ffe14d", "#7fd8ff", "#7de3c3", "#a9a3ff", "#ff9f6a"];
  for (let i = 0; i < (n || 40); i++) {
    const el = document.createElement("i"); el.className = "conf";
    el.style.left = rnd(5, 95) + "%"; el.style.background = cs[i % cs.length];
    el.style.animationDelay = rnd(0, 0.5) + "s"; el.style.animationDuration = rnd(1.4, 2.4) + "s";
    el.style.setProperty("--dx", rnd(-60, 60) + "px"); el.style.setProperty("--rot", rnd(180, 720) + "deg");
    box.appendChild(el); setTimeout(() => el.remove(), 3200);
  }
}

// ---------- 잡담 ----------
const CHAT = {
  sora: ["이 색 조합 괜찮네요.", "레퍼런스 더 모아 둘게요.", "톤이 흔들리면 바로 말해 주세요.", "하트 디스펜서 소리 좋네요."],
  jihyun: ["헉!! 튜브에 하트 지나간다!!", "손가락 개수는 항상 세 봐요!!", "방금 뭐 지나갔어요?!", "검수 구슬 반짝반짝!!"],
  suho: ["더 그리고 싶다!!", "번개 무대 오늘 컨디션 최고!", "응원해 주면 두 배로 달려요!", "다음 컷 언제 와요?!"],
  yeojin: ["커피 한 잔 할래요~?", "이야기는 천천히 익혀야 맛있어요~", "구름 러그 폭신폭신~", "대본 읽다가 졸 뻔했어요~"],
};
const TOD_LINE = { morning: { sora: "좋은 아침이에요.", jihyun: "헉 벌써 아침이에요!!", suho: "아침이다! 공장 가동!", yeojin: "아침은 천천히~" },
  day: { sora: "오늘도 잘 부탁해요.", jihyun: "오늘도 꼼꼼히 볼게요!!", suho: "점심 먹고 힘 충전 완료!", yeojin: "오후엔 햇살이 좋아요~" },
  evening: { sora: "노을 색 좋네요. 참고해 둘게요.", jihyun: "벌써 저녁이에요!!", suho: "퇴근 전에 한 장 더!", yeojin: "저녁 바람 좋다~" },
  night: { sora: "늦었네요. 무리하지 마세요.", jihyun: "헉 이 시간까지!! 대단해요!!", suho: "야간 가동은 내가 전문!", yeojin: "졸려요~ 그래도 같이 있어 줄게요~" } };
function chatter() {
  const idle = Object.keys(CHARS).filter((w) => { const a = FX.actors[w]; return a && !a.working && performance.now() > a.bubbleUntil; });
  if (!idle.length) return;
  const w = pick(idle);
  talk(w, pick(CHAT[w].concat([TOD_LINE[timeOfDay()][w]])), 3800);
}

// ---------- 효과음 ----------
function soundOn() { try { return localStorage.getItem("hsSound") !== "off"; } catch { return true; } }
let AC = null;
function chime(kind) {
  if (!soundOn() || window.HF_WIDGET) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const notes = kind === "sticker" ? [659, 784, 988, 1319] : kind === "pet" ? [880, 1175] : [988, 1319];
    notes.forEach((f, i) => {
      const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + i * 0.08;
      o.type = "triangle"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.3);
    });
  } catch {}
}

// ---------- 보상 ----------
function onFun(r) {
  if (!r) return;
  const before = FUN.v ? level(FUN.v.stars).lv : null;
  if (r.fun) FUN.v = r.fun;
  const pill = document.querySelector(".fh-pill.star b"); if (pill && FUN.v) pill.textContent = FUN.v.stars;
  for (const s of r.got || []) { chime("sticker"); confetti(50); stickerToast(s); }
  if (FUN.v && before && level(FUN.v.stars).lv > before) { const L = level(FUN.v.stars); stickerToast({ name: "레벨 업! Lv." + L.lv + " " + L.name, hint: "별조각을 모아 다음 레벨로", color: "#7de3c3", lv: true }); confetti(70); }
}
window.onFunEvent = (d) => {
  onFun(d);
  if (d.stars && !(d.got || []).length && d.kind !== "collect") {
    const who = pick(Object.keys(CHARS)), a = FX.actors[who];
    if (a) { floatText(...iso(a.x, a.y, 36), "+" + d.stars + " ⭐"); emoPop(who, pick(["😊", "✨", "👏"])); }
  }
};
const paintC = (root) => root.querySelectorAll("[data-c]").forEach((e) => e.style.setProperty("--c", e.dataset.c));
function stickerToast(s) {
  const t = document.createElement("div");
  t.className = "stoast";
  t.innerHTML = '<div class="stk" data-c="' + s.color + '">' + (s.lv ? "🆙" : "⭐") + "</div><div><em>" + (s.lv ? "축하해요!" : "스티커 획득!") + "</em><b>" + esc(s.name) + "</b><span>" + esc(s.hint) + (s.lv ? "" : " · 별조각 +3") + "</span></div>";
  document.body.appendChild(t); paintC(t);
  requestAnimationFrame(() => t.classList.add("on"));
  setTimeout(() => { t.classList.remove("on"); setTimeout(() => t.remove(), 400); }, 3800);
}
async function dailyVisit() {
  try {
    const r = await call("fun:event", { kind: "visit" });
    onFun(r);
    if (r.stars) {
      const w = pick(Object.keys(CHARS));
      talk(w, TOD_LINE[timeOfDay()][w] + " 오늘 출근 별조각 +3!" + (r.fun.streak > 1 ? " (" + r.fun.streak + "일 연속)" : ""), 6000);
      const a = FX.actors[w]; if (a) a.jump = performance.now() + 1500;
      emoPop(w, "👋", true);
      chime("collect");
    }
  } catch {}
}

// ---------- 친구 ----------
const PET_LINE = { sora: ["...고마워요.", "헤헤, 집중 잘 될 것 같아요.", "쓰다듬는 거 좋아해요."], jihyun: ["헉!! 깜짝이야!! 헤헤", "꺄 간지러워요!!", "더 해 주세요!!"], suho: ["헥헥! 좋아!!", "꼬리 흔드는 중!!", "한 번 더!!"], yeojin: ["골골골~", "기분 좋아요~", "낮잠 자고 싶어져요~"] };
async function pet(who) {
  const a = FX.actors[who]; if (!a) return;
  a.jump = performance.now() + 900;
  try {
    const r = await call("fun:event", { kind: "pet", who });
    if (!r.tooSoon) { chime("pet"); burst(a.x, a.y, 26, ["💖", "💕", "💗"], 5); talk(who, pick(PET_LINE[who]), 2500); }
    else emoPop(who, "😊");
    onFun(r); FX.nearSig = "";
    if (FX.pop === who) openPop(who);
  } catch {}
}
function hearts(who) {
  const n = ((FUN.v && FUN.v.friends) || {})[who] || 0;
  return '<div class="hearts" title="친밀도 ' + n + '/10">' + Array.from({ length: 10 }, (_, i) => '<i class="' + (i < n ? "on" : "") + '"></i>').join("") + "</div>";
}
function openPop(who) {
  const pop = document.querySelector(".fpop"); if (!pop) return;
  const rs = FX.rs || roleState(), roles = rolesOf(who), a = FX.actors[who];
  FX.pop = who;
  const lines = roles.length ? roles.map((rid) => {
    const st = rs.o[rid], role = ROLES.find((x) => x.id === rid);
    return '<div class="pp"><span class="pr">' + role.name + "</span><p>" + esc(say(who, st.say, st.kind)) + "</p>" + (st.act ? btn(st.act[0], st.act[1], { cls: "small acb go", data: st.act[2] }) : "") + "</div>";
  }).join("") : '<div class="pp"><p>지금은 맡은 일이 없어서 휴게실에서 쉬는 중이에요. ☕</p>' + btn("일 맡기기", "teamSetup", { cls: "small acb" }) + "</div>";
  pop.innerHTML = '<span class="tag ' + who + '">' + CHARS[who].name + '</span><button class="px" data-close>' + ico("x") + "</button>" +
    '<div class="ph"><div class="pav">' + avatarSvg("npc-" + who, a ? a.mood : "idle") + "</div><div><span>" + CHARS[who].kind + "</span><span>" + CHARS[who].trait + "</span>" + hearts(who) + "</div></div>" + lines +
    '<div class="pemo">' + ["👍", "❤️", "🎉", "💪"].map((e) => '<button data-pe="' + e + '">' + e + "</button>").join("") + '<button data-pc="1">📣 응원</button></div>' +
    '<div class="phint">친구 옆에서 Space 쓰다듬기 · C 응원하기 · 친밀도가 오르면 스티커를 받아요.</div>';
  pop.classList.remove("hidden");
  const [x, y] = a ? fpct(...iso(a.x, a.y)) : [50, 50];
  pop.style.left = Math.min(72, Math.max(2, x - 13)) + "%"; pop.style.top = (y > 55 ? Math.max(2, y - 75) : Math.min(46, y + 4)) + "%";
  pop.querySelector("[data-close]").onclick = (e) => { e.stopPropagation(); closePop(); };
  pop.querySelectorAll("[data-pe]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const emo = b.dataset.pe; emoPop("me", emo, true); setTimeout(() => { emoPop(who, REACT[who][emo]); talk(who, REACT_LINE[emo][who], 2200); if (FX.actors[who]) FX.actors[who].jump = performance.now() + 700; }, 350); call("fun:event", { kind: "emote", emo }).then(onFun).catch(() => {}); }));
  pop.querySelector("[data-pc]").onclick = (e) => { e.stopPropagation(); cheer(who); };
}
function closePop() { FX.pop = null; const p = document.querySelector(".fpop"); if (p) p.classList.add("hidden"); }

Object.assign(ACT, {
  funSound() { try { localStorage.setItem("hsSound", soundOn() ? "off" : "on"); } catch {} if (soundOn()) chime("collect"); render(); },
  async funBook() {
    const v = (FUN.v = await call("fun:get"));
    const L = level(v.stars);
    const grid = v.stickers.map((s) => { const on = v.badges[s.id]; return '<div class="sb' + (on ? " on" : "") + '"><div class="stk" data-c="' + (on ? s.color : "#3a3d48") + '">' + (on ? "⭐" : "?") + "</div><b>" + (on ? esc(s.name) : "???") + "</b><span>" + esc(s.hint) + "</span>" + (on ? "<em>" + esc(on) + "</em>" : "") + "</div>"; }).join("");
    const fr = Object.keys(CHARS).map((k) => '<div class="sbf"><div class="pav">' + avatarSvg("npc-" + k, "happy") + "</div><b>" + CHARS[k].name + "</b>" + hearts(k) + "</div>").join("");
    const unlock = [[10, "🌷 화분"], [30, "🍬 뽑기 기계"], [60, "💖 하트 간판 · 로봇 청소기"], [100, "🪩 파티 조명"]].map(([n, name]) => '<span class="ul' + (v.stars >= n ? " on" : "") + '">⭐' + n + " " + name + "</span>").join("");
    const m = dialogBox('<div class="bookh"><h2>스티커북</h2><span class="fh-pill star">⭐<b>' + v.stars + '</b><span>별조각</span></span><span class="fh-pill lv">Lv.' + L.lv + " " + L.name + "</span>" + (v.streak ? '<span class="muted">🔥 ' + v.streak + "일 연속 출근</span>" : "") + "</div>" +
      '<p class="sub">일하면 별조각이 쌓여요 — 그림 1 · 좋음 1 · 피드백 2 · 채택 컷 5 · 매일 출근 3 · 바닥 별조각 1 · 응원 1 · 피버 타임 3. 처음 해 본 일은 스티커가 되고, 별조각이 모이면 레벨이 오르고 공장이 꾸며집니다.</p>' +
      '<div class="unlocks">' + unlock + '</div><div class="sbgrid">' + grid + '</div><h3>친구 친밀도</h3><div class="sbfr">' + fr + '</div><div class="row end"><button class="btn primary" id="sbOk">닫기</button></div>', "wide");
    paintC(m);
    $("#sbOk", m).onclick = closeDialog;
  },
});

// ---------- 팀원과 주고받기 ----------
function knockMate(id) {
  FX.me.jump = performance.now() + 600; emoPop("me", "✊", true); talk("me", "똑똑!", 1500);
  const dk = (FX.desks || []).find((d) => d.u.id === id);
  if (dk) burst(dk.x + 0.55, dk.y + 0.3, 12, ["🚪", "✨"], 3);
  window.teamKnock && teamKnock(id).catch(() => {});
}
window.onTeamEmo = (id, emo) => { const m = (FX.mates || {})[id]; if (m) { m.jump = performance.now() + 700; emoPop(id, emo, emo === "🚪"); } };
window.onTeamWelcome = () => { FX.nearSig = ""; };

// 하이퍼 메이트에서 공정 앞 Enter → 내가 마지막에 작업한 프로젝트의 그 단계
async function goMyProject(tab) {
  const w = window.TM && TM.me && TM.work ? TM.work[TM.me.id] : null;
  const pid = (w && w.pid) || (S.projects && S.projects[0] && S.projects[0].id);
  if (!pid) { toast("아직 프로젝트가 없어요. 프로젝트 화면에서 새로 만들어 주세요."); return; }
  FX.keys = {};
  try { await openProject(pid); S.tab = tab; render(); } catch {}
}
