// Claude (Anthropic) provider: text only. Used as the "writer" that proposes concept directions,
// cut lists and prompts. Uses the official SDK.
const Anthropic = require("@anthropic-ai/sdk");
const fs = require("fs");

const MODEL = "claude-sonnet-5-5"; // half the price of Opus; plenty for planning and prompts
const mime = (f) => (/\.png$/i.test(f) ? "image/png" : /\.webp$/i.test(f) ? "image/webp" : "image/jpeg");

function explain(error) {
  if (error instanceof Anthropic.AuthenticationError) return new Error("Claude API 키가 올바르지 않습니다.");
  if (error instanceof Anthropic.PermissionDeniedError) return new Error("이 Claude API 키로는 사용할 권한이 없습니다.");
  if (error instanceof Anthropic.RateLimitError) return new Error("Claude 사용 한도를 넘었습니다. 잠시 후 다시 시도하세요.");
  if (error instanceof Anthropic.APIConnectionError) return new Error("Claude 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.");
  if (error instanceof Anthropic.APIError) return new Error("Claude 오류 " + error.status + ": " + error.message);
  return error;
}

module.exports = {
  id: "anthropic",
  label: "Claude (Anthropic)",
  supports: { text: true, image: false, video: false },

  hasKey: (keys) => Boolean(keys.anthropic),

  async test(keys) {
    try {
      const client = new Anthropic({ apiKey: keys.anthropic });
      await client.models.retrieve(MODEL);
      return "연결됨";
    } catch (e) { throw explain(e); }
  },

  // images: prepared {media_type, data} objects (see images.js), or local file paths
  // documents: [{ name, pdf: base64 }] read by the model itself
  async text(keys, { system, prompt, images, documents }) {
    const content = [];
    for (const d of documents || []) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: d.pdf }, title: d.name });
    for (const im of (images || []).slice(0, 12)) {
      if (typeof im === "string") {
        if (fs.statSync(im).size > 4.5 * 1024 * 1024) continue; // too big to send as is
        content.push({ type: "image", source: { type: "base64", media_type: mime(im), data: fs.readFileSync(im).toString("base64") } });
      } else {
        content.push({ type: "image", source: { type: "base64", media_type: im.media_type, data: im.data } });
      }
    }
    content.push({ type: "text", text: prompt });
    try {
      const client = new Anthropic({ apiKey: keys.anthropic });
      // Server-side fallback: if a safety classifier declines the request, another model answers instead.
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        system: system || undefined,
        messages: [{ role: "user", content }],
      });
      if (response.stop_reason === "refusal") throw new Error("Claude가 이 요청에 답하지 않았습니다. 내용을 바꿔 다시 시도하세요.");
      if (response.stop_reason === "max_tokens") throw new Error("Claude의 답변이 너무 길어 중간에 끊겼습니다. 양을 줄여 다시 시도하세요.");
      return response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    } catch (e) { throw explain(e); }
  },
};
