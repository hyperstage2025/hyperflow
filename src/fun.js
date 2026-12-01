// 재미 요소 — 별조각(보상), 스티커(업적), 친구 친밀도, 매일 출석. 모든 프로젝트 공통, 이 컴퓨터에 저장.
const fs = require("fs");
const path = require("path");
const { appDataDir } = require("./platform");

const file = () => appDataDir("fun.json");
const today = () => new Date().toISOString().slice(0, 10);
const STICKERS = [
  { id: "hello", name: "어서 와요", hint: "하이퍼 공장에 처음 출근하기", color: "#ffd84d" },
  { id: "firstPic", name: "첫 그림", hint: "그림을 처음 받기", color: "#7fd8ff" },
  { id: "pic50", name: "그림 부자", hint: "그림 50장 받기", color: "#4aa8ff" },
  { id: "firstLike", name: "마음에 쏙", hint: "좋음 처음 누르기", color: "#ff9fb7" },
  { id: "firstA", name: "첫 A컷", hint: "A컷 처음 확정하기", color: "#ffc65c" },
  { id: "a10", name: "A컷 장인", hint: "A컷 10장 모으기", color: "#f2a33a" },
  { id: "feedback", name: "솔직한 한마디", hint: "피드백 처음 남기기", color: "#b9a6ff" },
  { id: "direction", name: "디렉터의 촉", hint: "디렉션 처음 적기", color: "#9b8cff" },
  { id: "style", name: "스타일 확정", hint: "스타일 고정하기", color: "#6fe0a4" },
  { id: "taste", name: "내 취향 발견", hint: "내 스타일 정리 받기", color: "#ff7a8a" },
  { id: "deliver", name: "첫 납품", hint: "납품 파일 처음 저장하기", color: "#ff9f6a" },
  { id: "friend", name: "단짝", hint: "한 친구와 친밀도 하트 10개", color: "#ff6f91" },
  { id: "collect10", name: "줍줍", hint: "공장에서 별조각 10개 줍기", color: "#ffe28a" },
  { id: "streak3", name: "개근상", hint: "3일 연속 출근", color: "#8fe3b4" },
  { id: "night", name: "올빼미", hint: "밤 10시 넘어서 일하기", color: "#5a6390" },
  { id: "cheer", name: "응원단장", hint: "일하는 친구를 처음 응원하기", color: "#ff8fd0" },
  { id: "cheer20", name: "치어리더", hint: "응원 20번 하기", color: "#ff5fa8" },
  { id: "emote", name: "표정 부자", hint: "이모티콘 8가지 모두 써 보기", color: "#7ee0c8" },
  { id: "fever", name: "피버 타임", hint: "공정 하나를 100%로 끝내기", color: "#ffe55c" },
];
const REWARD = { image: 1, like: 1, acut: 5, feedback: 2, direction: 2, style: 5, taste: 3, deliver: 10, collect: 1, visit: 3, pet: 0, cheer: 1, emote: 0, fever: 3 };

function load() {
  let f = {};
  try { f = JSON.parse(fs.readFileSync(file(), "utf8")); } catch {}
  f.stars = f.stars || 0; f.badges = f.badges || {}; f.friends = f.friends || {}; f.counts = f.counts || {}; f.petAt = f.petAt || {};
  return f;
}
function save(f) { try { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(f, null, 2), "utf8"); } catch {} }

// kind: image|like|acut|feedback|direction|style|taste|deliver|collect|visit|pet  → { fun, got: [스티커], stars: 얻은 별조각 }
function award(kind, n, extra) {
  n = n || 1;
  const f = load();
  const got = [];
  const badge = (id) => { if (!f.badges[id]) { f.badges[id] = today(); got.push(STICKERS.find((x) => x.id === id)); } };
  let stars = (REWARD[kind] || 0) * (kind === "image" ? Math.min(n, 4) : 1);
  f.counts[kind] = (f.counts[kind] || 0) + n;
  if (kind === "visit") {
    if (f.lastVisit === today()) { stars = 0; f.counts.visit -= n; }
    else {
      const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      f.streak = f.lastVisit === y ? (f.streak || 0) + 1 : 1;
      f.lastVisit = today();
      badge("hello");
      if (f.streak >= 3) badge("streak3");
    }
  }
  if (kind === "cheer") {
    const w = (extra && extra.who) || "all";
    f.cheerAt = f.cheerAt || {};
    if (Date.now() - (f.cheerAt[w] || 0) < 15000) return { fun: view(f), got: [], stars: 0, tooSoon: true };
    f.cheerAt[w] = Date.now();
    if (extra && extra.who) f.friends[extra.who] = Math.min(10, (f.friends[extra.who] || 0) + 1);
    badge("cheer"); if ((f.counts.cheer || 0) >= 20) badge("cheer20");
  }
  if (kind === "emote" && extra && extra.emo) {
    f.emotes = f.emotes || {}; f.emotes[extra.emo] = 1;
    if (Object.keys(f.emotes).length >= 8) badge("emote");
  }
  if (kind === "fever") {
    const k = "fv:" + ((extra && extra.who) || "");
    f.feverDone = f.feverDone || {};
    if (f.feverDone[k]) return { fun: view(f), got: [], stars: 0, tooSoon: true };
    f.feverDone[k] = 1; badge("fever");
  }
  if (kind === "pet" && extra && extra.who) {
    const w = extra.who;
    if (Date.now() - (f.petAt[w] || 0) < 8000) return { fun: view(f), got: [], stars: 0, tooSoon: true };
    f.petAt[w] = Date.now();
    f.friends[w] = Math.min(10, (f.friends[w] || 0) + 1);
    if (f.friends[w] >= 10) badge("friend");
  }
  if (kind === "image") { badge("firstPic"); if (f.counts.image >= 50) badge("pic50"); }
  if (kind === "like") badge("firstLike");
  if (kind === "acut") { badge("firstA"); if (f.counts.acut >= 10) badge("a10"); }
  if (kind === "feedback") badge("feedback");
  if (kind === "direction") badge("direction");
  if (kind === "style") badge("style");
  if (kind === "taste") badge("taste");
  if (kind === "deliver") badge("deliver");
  if (kind === "collect" && f.counts.collect >= 10) badge("collect10");
  const h = new Date().getHours();
  if (kind !== "visit" && kind !== "collect" && (h >= 22 || h < 4)) badge("night");
  f.stars += stars + got.length * 3;
  save(f);
  return { fun: view(f), got, stars: stars + got.length * 3 };
}
function view(f) { f = f || load(); return { stars: f.stars, badges: f.badges, friends: f.friends, streak: f.streak || 0, counts: f.counts, stickers: STICKERS }; }
module.exports = { award, view, STICKERS };
