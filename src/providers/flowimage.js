// Image generation through Google Flow (Nano Banana 2.1) in the program's Flow window — the same engine as the AI 생성 tab.
// genflow.js plugs the runner in (it owns the Flow window and its one-at-a-time queue).
let runner = null;
module.exports = {
  id: "flow",
  label: "Google Flow · Nano Banana 2.1",
  supports: { text: false, image: true, video: false },
  billingNote: "프로그램이 연 Flow 창에서 생성합니다. 크레딧은 Flow 화면 표시 기준입니다. 먼저 AI 생성 → 진행 단계에서 Flow 프로젝트를 연결하세요.",
  maxRefs: 4,
  refNote: "체크한 레퍼런스를 Flow 프롬프트에 붙입니다 (처음 쓰는 파일은 Flow 프로젝트에 업로드).",
  hasKey: () => true,
  setRunner(fn) { runner = fn; },
  async test() { return "API 키가 필요 없습니다"; },
  async image(keys, { prompt, refs, projectId }, progress) {
    if (!runner) throw new Error("Flow 연결 모듈이 준비되지 않았습니다.");
    return runner(projectId, prompt, refs || [], progress);
  },
};
