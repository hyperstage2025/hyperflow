// 분야별 요즘 흐름 — 기획 담당이 웹에서 최근 영상 트렌드를 찾아 정리해 두고, 기획할 때마다 꺼내 쓴다 (7일 지나면 새로)
// + 우리 팀이 좋아한 것(좋음·A컷 신호)도 같이 묶어 "우리 취향 안의 트렌드"로 쓴다
const fs = require("fs");
const path = require("path");
const { appDataDir } = require("./platform");

const FILE = () => appDataDir("trends.json");
const STALE = 7 * 86400000;
const load = () => { try { return JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch { return {}; } };
const save = (j) => { try { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); fs.writeFileSync(FILE(), JSON.stringify(j, null, 2), "utf8"); } catch {} };
const keyOf = (field) => String(field || "일반").split("·")[0].trim() || "일반";

const RULES = [
  "너는 영상 제작팀의 리서처다. 주어진 분야의 최근(올해·최근 몇 달) 영상·비주얼 트렌드를 웹에서 찾아 정리한다.",
  "공식 사례·수상작·업계 매체·플랫폼 공식 자료를 우선한다. 찾지 못한 것은 지어내지 않는다.",
  "답은 JSON 하나만: {\"summary\":\"한국어 2문장\",\"notes\":[{\"title\":\"짧은 이름\",\"desc\":\"무엇이 왜 유행인지 한국어 1~2문장\",\"use\":\"우리 작업에 쓰는 법 한 문장\",\"prompt\":\"이미지·영상 프롬프트에 붙일 짧은 영어 표현\"}],\"sources\":[{\"title\":\"\",\"url\":\"\"}]}",
  "notes는 4~6개. 색·구도·편집 리듬·카메라 움직임·형식(세로/루프 등)처럼 바로 써먹을 수 있는 것 위주.",
].join("\n");

module.exports = function ({ handle, invoke, progress }) {
  const running = new Map();
  async function refresh(field) {
    const k = keyOf(field);
    if (running.has(k)) return running.get(k);
    const p = (async () => {
      const r = await invoke("planner:ask", { id: null, rules: RULES, prompt: "분야: " + k + (field && field !== k ? " (" + field + ")" : "") + "\n오늘 날짜: " + new Date().toISOString().slice(0, 10) + "\n웹 검색으로 최근 트렌드를 찾아 정리해 줘." });
      const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
      const j = JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      const all = load();
      all[k] = { field: k, at: Date.now(), summary: String(j.summary || ""), notes: (j.notes || []).slice(0, 8), sources: (j.sources || []).filter((s) => s && /^https?:/.test(s.url || "")).slice(0, 8) };
      save(all);
      try { progress({ type: "trends", field: k }); } catch {}
      return all[k];
    })().finally(() => running.delete(k));
    running.set(k, p);
    return p;
  }
  // 기획할 때 쓰는 글: 있으면 바로, 오래됐으면 뒤에서 새로 찾아 둔다 (기다리지 않음)
  function textFor(field) {
    const k = keyOf(field), t = load()[k];
    if (!t || Date.now() - t.at > STALE) refresh(field).catch(() => {});
    if (!t) return "";
    return "최근 트렌드(" + k + ", " + new Date(t.at).toLocaleDateString("ko-KR") + " 정리): " + t.summary + "\n" + t.notes.map((n) => "- " + n.title + ": " + n.desc + " → " + (n.use || "") + (n.prompt ? " [" + n.prompt + "]" : "")).join("\n");
  }
  handle("trends:get", ({ field }) => { const t = load()[keyOf(field)] || null; return t ? Object.assign({ stale: Date.now() - t.at > STALE }, t) : null; });
  handle("trends:refresh", ({ field }) => refresh(field));
  handle("trends:list", () => Object.values(load()).sort((a, b) => b.at - a.at));
  return { textFor, refresh };
};
