// Writer through Claude Code on this PC (the user's Claude subscription): no API key, no API billing.
// Images and PDFs are written to a temporary folder and Claude Code opens them itself (Read tool).
const fs = require("fs");
const path = require("path");
const os = require("os");
const planner = require("../planner");

let cache = { at: 0, found: false };
function found() {
  if (Date.now() - cache.at > 15000) cache = { at: Date.now(), found: !!planner.findClaude() };
  return cache.found;
}
const EXT = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif" };

module.exports = {
  id: "claudecode",
  label: "Claude Code (내 구독)",
  supports: { text: true, image: false, video: false },
  billingNote: "PC에 설치한 Claude Code가 내 Claude 구독으로 작성합니다. API 요금이 따로 들지 않습니다.",
  hasKey: () => found(),
  async test() {
    const st = planner.status();
    if (!st.found) throw new Error("Claude Code가 설치되어 있지 않습니다.");
    return "연결됨 · " + (st.version || "Claude Code");
  },
  async text(keys, { system, prompt, images, documents, json }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hs-writer-"));
    try {
      const files = [];
      (images || []).slice(0, 12).forEach((im, i) => {
        if (typeof im === "string") { if (fs.existsSync(im)) files.push(im); return; }
        const f = path.join(dir, "image_" + String(i + 1).padStart(2, "0") + (EXT[im.media_type] || ".png"));
        fs.writeFileSync(f, Buffer.from(im.data, "base64")); files.push(f);
      });
      (documents || []).forEach((d, i) => {
        const f = path.join(dir, "doc_" + String(i + 1).padStart(2, "0") + "_" + String(d.name || "자료").replace(/[\\/:*?"<>|]/g, "").slice(0, 40).replace(/\.pdf$/i, "") + ".pdf");
        fs.writeFileSync(f, Buffer.from(d.pdf, "base64")); files.push(f);
      });
      const full = [
        files.length ? "아래 파일들을 먼저 직접 열어 보고(Read) 작업하라:\n" + files.map((f) => "- " + f).join("\n") + "\n" : "",
        prompt,
        json ? "\n결과는 요청한 JSON 하나만 출력한다." : "",
      ].join("\n");
      const rules = [planner.RULES, system || ""].join("\n\n");
      return await planner.runPrompt(full, { cwd: dir, rules, timeoutMs: 600000 });
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  },
};
