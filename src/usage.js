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
function inc(kind, n) { const u = load(); u.counts[kind] = (u.counts[kind] || 0) + (n || 1); save(u); }
function setFlow(c) {
  const u = load();
  if (c && c.credits != null) { if (u.flowStart == null) u.flowStart = c.credits; u.flow = Object.assign({}, c, { at: Date.now() }); save(u); }
  return view();
}
function setGpt(g) { const u = load(); u.gpt = Object.assign({}, g, { at: Date.now() }); save(u); return view(); }
function view() {
  const u = load();
  const f = u.flow || null;
  return {
    day: u.day, counts: u.counts,
    flow: f ? Object.assign({}, f, { usedToday: u.flowStart != null && f.credits != null ? Math.max(0, u.flowStart - f.credits) : null }) : null,
    gpt: u.gpt || null,
  };
}
module.exports = { inc, setFlow, setGpt, view };
