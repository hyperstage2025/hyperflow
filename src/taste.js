// 내 스타일(취향) 학습 — 모든 프로젝트 공통. 좋음·A컷·피드백·디렉션·지운 이미지를 모아 기획 담당이 취향을 정리한다.
const fs = require("fs");
const path = require("path");
const { appDataDir } = require("./platform");

const file = () => appDataDir("taste.json");
function load() {
  let t = {};
  try { t = JSON.parse(fs.readFileSync(file(), "utf8")); } catch {}
  t.signals = t.signals || [];
  t.profile = t.profile || null;
  t.learnedAt = t.learnedAt || 0;
  return t;
}
function save(t) { try { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(t, null, 2), "utf8"); } catch {} }

// type: like | acut | feedback | direction | dislike
function add(sig) {
  const t = load();
  const s = Object.assign({ at: Date.now() }, sig);
  // 같은 이미지에 같은 신호가 반복되면 하나만
  if (s.media && t.signals.some((x) => x.type === s.type && x.media === s.media)) return t;
  t.signals.push(s);
  t.signals = t.signals.slice(-400);
  save(t);
  return t;
}
function remove(type, media) { const t = load(); t.signals = t.signals.filter((x) => !(x.type === type && x.media === media)); save(t); }
const newSince = (t) => t.signals.filter((s) => s.at > t.learnedAt).length;
function setProfile(p, basedOn) { const t = load(); t.profile = Object.assign({}, p, { updatedAt: new Date().toLocaleString("ko-KR") , basedOn }); t.learnedAt = Date.now(); save(t); return t; }
function reset() { save({ signals: [], profile: null, learnedAt: 0, resetAt: Date.now() }); return load(); }

// 기획 담당에게 붙일 짧은 글
function promptText(t) {
  const p = (t || load()).profile;
  if (!p || !p.summary) return "";
  const l = (a) => (Array.isArray(a) ? a : []).filter(Boolean).join(", ");
  return ["요약: " + p.summary, p.likes && p.likes.length ? "좋아함: " + l(p.likes) : "", p.avoid && p.avoid.length ? "싫어함·피함: " + l(p.avoid) : "", p.promptHints ? "프롬프트 힌트(영어): " + p.promptHints : ""].filter(Boolean).join("\n");
}
function view() {
  const t = load();
  const counts = {};
  for (const s of t.signals) counts[s.type] = (counts[s.type] || 0) + 1;
  return { profile: t.profile, counts, total: t.signals.length, newSince: newSince(t), learnedAt: t.learnedAt, recent: t.signals.slice(-24).reverse() };
}
module.exports = { load, add, remove, newSince, setProfile, reset, promptText, view };
