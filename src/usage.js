// 사용량 기록 — 오늘 몇 번 썼는지(로컬 계산) + 마지막으로 읽은 Flow 크레딧·ChatGPT 사용률
const fs = require("fs");
const { appDataDir } = require("./platform");

const file = () => appDataDir("usage.json");
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
function load() {
  let u = {};
  try { u = JSON.parse(fs.readFileSync(file(), "utf8")); } catch {}
  if (u.day !== today()) { u.counts = {}; u.flowStart = null; u.day = today(); }
  u.counts = u.counts || {};
  return u;
}
function save(u) { try { fs.mkdirSync(require("path").dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(u, null, 2), "utf8"); } catch {} }

// kind: flowImages, gptImages, claude, codex
function inc(kind, n) {
  const u = load(); n = n || 1; u.counts[kind] = (u.counts[kind] || 0) + n;
  // Flow 이미지: 다음 실제 읽기 전까지 장당 크레딧(지난 읽기들에서 배운 값)만큼 바로 줄여 보여 준다
  if (kind === "flowImages") { u.flowSince = (u.flowSince || 0) + n; if (u.flow && u.flow.credits != null && u.flowPer > 0) { u.flow.credits = Math.max(0, Math.round(u.flow.credits - n * u.flowPer)); u.flow.est = true; } }
  save(u);
}
function setFlow(c) {
  const u = load();
  if (c && c.credits != null) {
    if (u.flowStart == null) u.flowStart = c.credits;
    // 장당 크레딧 배우기: 지난 '실제' 값과 지금 값의 차이 ÷ 그 사이 만든 장수
    if (u.flowReal != null && u.flowSince > 0 && u.flowReal - c.credits > 0) { const per = (u.flowReal - c.credits) / u.flowSince; u.flowPer = u.flowPer ? u.flowPer * 0.5 + per * 0.5 : per; }
    u.flowReal = c.credits; u.flowSince = 0;
    u.flow = Object.assign({}, c, { at: Date.now(), est: false }); save(u);
  }
  return view();
}
// Claude Code 한 번 돌 때 실제로 쓴 토큰·시간을 쌓는다 (오늘 합계)
function addClaude(w) {
  const u = load(), c = (u.claudeDay = u.claudeDay && u.claudeDay.day === u.day ? u.claudeDay : { day: u.day, runs: 0, tokens: 0, ms: 0 });
  const us = (w && w.usage) || {};
  c.runs += 1; c.tokens += (Number(us.input_tokens) || 0) + (Number(us.output_tokens) || 0) + (Number(us.cache_creation_input_tokens) || 0);
  c.ms += Number(w && w.duration_ms) || 0; save(u);
}
function claudeLimit(msg) { const u = load(); u.claudeLimit = { at: Date.now(), msg: String(msg || "").slice(0, 200) }; save(u); }
function addDur(tool, ms) { const u = load(); u.durs = u.durs || {}; u.durs[tool] = (u.durs[tool] || []).concat([Math.round(ms)]).slice(-12); save(u); }
function avgDur(tool, def) { const a = (load().durs || {})[tool] || []; if (!a.length) return def; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
function setClaudeWeb(c) { const u = load(); u.claudeWeb = Object.assign({}, c); save(u); return view(); }
// Higgsfield 웹 크레딧: 마지막으로 읽은 잔액 + 오늘 쓴 크레딧
function setHf(h) { const u = load(); u.hf = Object.assign({}, u.hf || {}, h, { at: Date.now() }); save(u); return view(); }
function spendHf(n) { const u = load(); u.counts.hfCredits = (u.counts.hfCredits || 0) + (Number(n) || 0); save(u); }
// 모델 목록 보관 (힉스필드·런웨이 화면에서 읽은 것)
function setModels(site, kind, list) { const u = load(); u.models = u.models || {}; u.models[site + ":" + kind] = { list, at: Date.now() }; save(u); }
function getModels(site, kind) { const u = load(); return (u.models || {})[site + ":" + kind] || { list: [], at: 0 }; }
function setGpt(g) { const u = load(); u.gpt = Object.assign({}, g, { at: Date.now() }); save(u); return view(); }
function view() {
  const u = load();
  const f = u.flow || null;
  return {
    day: u.day, counts: u.counts,
    flow: f ? Object.assign({}, f, { usedToday: u.flowStart != null && f.credits != null ? Math.max(0, u.flowStart - f.credits) : null }) : null,
    gpt: u.gpt || null,
    claude: u.claudeDay && u.claudeDay.day === u.day ? u.claudeDay : { runs: 0, tokens: 0, ms: 0 },
    claudeWeb: u.claudeWeb || null,
    hf: u.hf || null,
    claudeLimit: u.claudeLimit && Date.now() - u.claudeLimit.at < 6 * 3600e3 ? u.claudeLimit : null,
  };
}
module.exports = { setHf, spendHf, setModels, getModels, inc, setFlow, setGpt, setClaudeWeb, addClaude, claudeLimit, addDur, avgDur, view };
