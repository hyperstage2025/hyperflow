// 영상 생성: Google Flow · Veo 3.1 Lite — 프로그램이 연 Flow 창에서 (genflow.js가 창과 '한 번에 하나' 줄을 연결해 준다)
let runner = null;
module.exports = {
  id: "flowvideo",
  label: "Google Flow · Veo 3.1 Lite",
  supports: { text: false, image: false, video: true },
  billingNote: "프로그램이 연 Flow 창에서 컷 이미지를 시작 장면으로 Veo 3.1 Lite 영상을 만듭니다. 크레딧은 Flow 화면 표시 기준입니다(내 구글 구독). 먼저 AI 생성 → 진행 단계에서 Flow 생성 위치를 지정하세요.",
  hasKey: () => true,
  setRunner(fn) { runner = fn; },
  async test() { return "API 키가 필요 없습니다"; },
  async video(keys, { prompt, startImage, projectId }, progress) {
    if (!runner) throw new Error("Flow 연결 모듈이 준비되지 않았습니다.");
    return runner(projectId, startImage, prompt, progress);
  },
};
