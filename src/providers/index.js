const anthropic = require("./anthropic");
const openai = require("./openai");
const google = require("./google");
const higgsfield = require("./higgsfield");
const claudecode = require("./claudecode");
const flow = require("./flowimage");
const codexp = require("./codexp");
const flowvideo = require("./flowvideo");
const runway = require("./runway");
const gemini = require("./gemini");

const all = { claudecode, codex: codexp, gemini, flow, flowvideo, runway, anthropic, openai, google, higgsfield };

// What the UI shows: which tools exist, what each can do, and whether its key is set
function describe(keys) {
  return Object.values(all).map((p) => ({
    id: p.id, label: p.label, supports: p.supports, hasKey: p.hasKey(keys),
    note: p.billingNote || "", videoNote: p.videoNote || "", maxRefs: p.maxRefs || 0, refNote: p.refNote || "",
  }));
}

function get(id) {
  const p = all[id];
  if (!p) throw new Error("알 수 없는 AI 도구: " + id);
  return p;
}

// Writer (text) provider: the chosen one, or the first that has a key
function writer(keys, preferred) {
  if (preferred && preferred !== "auto") {
    const p = get(preferred);
    if (!p.supports.text) throw new Error(p.label + "는 글 작성에 쓸 수 없습니다.");
    if (p.hasKey(keys)) return p;
    if (claudecode.hasKey(keys)) return claudecode; // chosen tool has no key: use the free path instead of failing
    if (codexp.hasKey(keys)) return codexp;
    if (gemini.hasKey(keys)) return gemini;
    throw new Error(p.label + " API 키가 설정되지 않았습니다. 설정에서 글 작성을 '자동'으로 두면 Claude Code(내 구독)로 작성합니다.");
  }
  // Claude Code first: it runs on the user's subscription, no API billing
  for (const id of ["claudecode", "codex", "gemini", "anthropic", "openai", "google"]) if (all[id].hasKey(keys)) return all[id];
  throw new Error("글을 작성할 도구가 없습니다. PC에 Claude Code를 설치하면 API 요금 없이 내 Claude 구독으로 작성합니다. (AI 생성 → 진행 단계 → 설치 방법)");
}

module.exports = { all, describe, get, writer };
