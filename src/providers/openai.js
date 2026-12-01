// OpenAI (ChatGPT) provider. Spec taken from developers.openai.com on 2026-11-13.
// Model ids change often: if a call fails with "model not found", update the constants below.
const fs = require("fs");
const path = require("path");

const BASE = "https://api.openai.com/v1";
const IMAGE_MODEL = "gpt-image-2.5-sunburst";
const TEXT_MODEL = "gpt-6-astra";

// width x height per aspect ratio (both divisible by 16, as the API requires for custom sizes)
const SIZES = { "16:9": "1536x864", "21:9": "2016x864", "9:16": "864x1536", "1:1": "1024x1024", "4:3": "1536x1152", "3:4": "1152x1536" };

const mime = (f) => (/\.png$/i.test(f) ? "image/png" : /\.webp$/i.test(f) ? "image/webp" : "image/jpeg");
const dataUrl = (f) => "data:" + mime(f) + ";base64," + fs.readFileSync(f).toString("base64");

async function call(key, method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: Object.assign({ Authorization: "Bearer " + key }, body ? { "Content-Type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || text.slice(0, 300);
    if (res.status === 401) throw new Error(/^key_/.test(String(key || "")) ? "설정의 OpenAI 칸에 OpenAI 키가 아닌 키(key_…, Higgsfield 키로 보임)가 들어 있습니다. 설정에서 OpenAI 키를 지우세요." : "OpenAI API 키가 올바르지 않습니다. (" + msg + ")");
    if (res.status === 429) throw new Error("OpenAI 사용 한도를 넘었거나 결제 설정이 필요합니다. (" + msg + ")");
    throw new Error("OpenAI 오류 " + res.status + ": " + msg);
  }
  return json;
}

module.exports = {
  id: "openai",
  label: "ChatGPT (OpenAI)",
  supports: { text: true, image: true, video: false },
  videoNote: "OpenAI는 2026년 9월에 영상 생성 API(Sora)를 종료해서, 프로그램에서 영상을 만들 수 없습니다. 영상은 다른 도구를 선택하세요.",

  hasKey: (keys) => Boolean(keys.openai),

  async test(keys) {
    await call(keys.openai, "GET", "/models");
    return "연결됨";
  },

  async text(keys, { system, prompt, json, images, documents }) {
    const full = (system ? system + "\n\n" : "") + prompt;
    const pics = (images || []).filter((im) => typeof im !== "string").slice(0, 12);
    const files = (documents || []).map((d) => ({ type: "input_file", filename: d.name, file_data: "data:application/pdf;base64," + d.pdf }));
    const input = pics.length || files.length
      ? [{ role: "user", content: files.concat(pics.map((im) => ({ type: "input_image", image_url: "data:" + im.media_type + ";base64," + im.data }))).concat([{ type: "input_text", text: full }]) }]
      : full;
    const body = { model: TEXT_MODEL, input };
    if (json) body.text = { format: { type: "json_object" } };
    const out = await call(keys.openai, "POST", "/responses", body);
    const parts = [];
    for (const item of out.output || []) {
      if (item.type !== "message") continue;
      for (const c of item.content || []) if (c.type === "output_text") parts.push(c.text);
    }
    return parts.join("\n");
  },

  // refs: local image paths used as style/content references
  async image(keys, { prompt, ratio, refs }) {
    const size = SIZES[ratio] || SIZES["16:9"];
    let out;
    if (refs && refs.length) {
      out = await call(keys.openai, "POST", "/images/edits", {
        model: IMAGE_MODEL, prompt, size, quality: "medium",
        images: refs.slice(0, 8).map((f) => ({ image_url: dataUrl(f) })),
      });
    } else {
      out = await call(keys.openai, "POST", "/images/generations", { model: IMAGE_MODEL, prompt, size, quality: "medium", n: 1, output_format: "png" });
    }
    const b64 = out && out.data && out.data[0] && out.data[0].b64_json;
    if (!b64) throw new Error("OpenAI가 이미지를 돌려주지 않았습니다.");
    return { buffer: Buffer.from(b64, "base64"), ext: ".png" };
  },

  maxRefs: 8,

  async video() {
    throw new Error(module.exports.videoNote);
  },
};
