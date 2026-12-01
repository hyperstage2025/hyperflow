// Gemini 앱(gemini.google.com) — 내 구글 구독, API 요금 없음. 글 작성과 이미지 생성(Nano Banana).
// 프로그램이 연 크롬 창의 Gemini 탭에서 처리한다 (genflow.js가 연결해 준다).
const fs = require("fs");
const path = require("path");
const os = require("os");
const EXT = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif" };
let run = null;
module.exports = {
  id: "gemini",
  label: "Gemini (내 구글 구독)",
  supports: { text: true, image: true, video: false },
  billingNote: "프로그램이 연 크롬 창의 Gemini에서 내 구글 계정(구독)으로 작성·생성합니다. API 요금이 따로 들지 않습니다. 처음 한 번 그 창에서 구글 로그인이 필요합니다.",
  maxRefs: 6,
  refNote: "체크한 레퍼런스를 Gemini에 같이 올립니다.",
  hasKey: () => !!run,
  setRunner(r) { run = r; },
  async test() { return "API 키가 필요 없습니다"; },
  async text(keys, { system, prompt, images, json }) {
    if (!run) throw new Error("Gemini 연결 모듈이 준비되지 않았습니다.");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hs-gem-"));
    try {
      const files = [];
      (images || []).slice(0, 10).forEach((im, i) => {
        if (typeof im === "string") { if (fs.existsSync(im)) files.push(im); return; }
        const f = path.join(dir, "image_" + (i + 1) + (EXT[im.media_type] || ".png"));
        fs.writeFileSync(f, Buffer.from(im.data, "base64")); files.push(f);
      });
      const full = [system || "", prompt, json ? "\n결과는 요청한 JSON 하나만 출력한다." : ""].join("\n\n");
      return await run.text(full, files);
    } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
  },
  async image(keys, { prompt, ratio, refs }, progress) {
    if (!run) throw new Error("Gemini 연결 모듈이 준비되지 않았습니다.");
    if (progress) progress("Gemini로 이미지를 생성하는 중입니다. 1~2분 걸릴 수 있습니다.");
    return run.image(prompt, refs || [], ratio);
  },
};
