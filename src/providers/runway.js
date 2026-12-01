// 영상 생성: Runway — 프로그램이 연 창에서 Unlimited(Explore) 모드로만. 크레딧 모드로 보이면 생성하지 않고 멈춘다.
let runner = null;
module.exports = {
  id: "runway",
  label: "Runway · Unlimited",
  supports: { text: false, image: false, video: true },
  billingNote: "Runway 창에서 Unlimited(Explore) 모드로만 생성합니다. 크레딧 모드이거나 확인이 안 되면 생성하지 않고 멈춥니다. 모델은 Runway 화면에 설정된 것을 씁니다.",
  hasKey: () => true,
  setRunner(fn) { runner = fn; },
  async test() { return "API 키가 필요 없습니다"; },
  async video(keys, { prompt, startImage }, progress) {
    if (!runner) throw new Error("Runway 연결 모듈이 준비되지 않았습니다.");
    return runner(startImage, prompt, progress);
  },
};
