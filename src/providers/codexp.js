// ChatGPT through the Codex CLI (the user's ChatGPT subscription): writes text, and draws with GPT Image 2.
const fs = require("fs");
const path = require("path");
const os = require("os");
const codex = require("../codex");
const EXT = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif" };
const ready = () => { const s = codex.status(); return s.found && s.loggedIn; };

module.exports = {
  id: "codex",
  label: "ChatGPT (Codex · 내 구독)",
  supports: { text: true, image: true, video: false },
  billingNote: "PC에 설치한 Codex CLI가 내 ChatGPT 구독으로 작성·생성합니다. API 요금이 따로 들지 않고, 구독 사용 한도 안에서 쓰입니다. 이미지는 GPT Image 2입니다.",
  maxRefs: 4,
  refNote: "체크한 레퍼런스를 ChatGPT에 같이 보냅니다.",
  hasKey: () => ready(),
  async test() {
    const s = codex.status(true);
    if (!s.found) throw new Error("Codex CLI가 설치되어 있지 않습니다.");
    if (!s.loggedIn) throw new Error("Codex에 ChatGPT 계정으로 로그인하지 않았습니다.");
    return "연결됨 · " + (s.version || "Codex");
  },
  async text(keys, { system, prompt, images, documents, json }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hs-codexw-"));
    try {
      const files = [];
      (images || []).slice(0, 10).forEach((im, i) => {
        if (typeof im === "string") { if (fs.existsSync(im)) files.push(im); return; }
        const f = path.join(dir, "image_" + (i + 1) + (EXT[im.media_type] || ".png"));
        fs.writeFileSync(f, Buffer.from(im.data, "base64")); files.push(f);
      });
      const docs = [];
      (documents || []).forEach((d, i) => { const f = path.join(dir, "doc_" + (i + 1) + ".pdf"); fs.writeFileSync(f, Buffer.from(d.pdf, "base64")); docs.push(f); });
      const full = [system || "", docs.length ? "이 폴더의 PDF 자료를 읽고 작업하라: " + docs.map((f) => path.basename(f)).join(", ") : "", prompt, json ? "\n결과는 요청한 JSON 하나만 출력한다." : ""].join("\n\n");
      return await codex.exec(full, { cwd: dir, images: files });
    } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
  },
  async image(keys, { prompt, ratio, refs }, progress) {
    if (progress) progress("ChatGPT(GPT Image 2)로 이미지를 생성하는 중입니다. 1~3분 걸릴 수 있습니다.");
    const out = await codex.image(prompt, { refs, ratio });
    return { buffer: out.buffer, ext: out.ext };
  },
};
