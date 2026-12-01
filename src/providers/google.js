// Google provider (the models behind Flow, through the Gemini API). Spec from aistudio.google.com/docs on 2026-11-13.
// Flow itself has no public API; this uses the Gemini API's image and video models with a Gemini API key.
// Model ids change often: if a call fails with "model not found", update the constants below.
const fs = require("fs");

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const IMAGE_MODEL = "gemini-nano-banana-2.1";
const IMAGE_MODEL_WITH_REFS = "gemini-3-pro-image"; // the one with documented style-reference slots
const VIDEO_MODEL = "gemini-omni-1.2-flash";
const TEXT_MODEL = "gemini-4-hydrogen";

const IMAGE_RATIOS = ["16:9", "21:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3"];
const VIDEO_RATIOS = ["16:9", "9:16"];

const mime = (f) => (/\.png$/i.test(f) ? "image/png" : /\.webp$/i.test(f) ? "image/webp" : "image/jpeg");
const imagePart = (f) => ({ type: "image", mime_type: mime(f), data: fs.readFileSync(f).toString("base64") });

async function call(key, method, url, body, timeoutMs) {
  const res = await fetch(BASE + url, {
    method,
    headers: Object.assign({ "x-goog-api-key": key }, body ? { "Content-Type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs || 180000),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || text.slice(0, 300);
    if (res.status === 401 || res.status === 403 || /API_KEY_INVALID|API key not valid/i.test(text)) throw new Error("Google API 키가 올바르지 않거나 권한이 없습니다. (" + msg + ")");
    if (res.status === 402 || res.status === 429) throw new Error("Google 사용 한도를 넘었거나 결제 설정이 필요합니다. (" + msg + ")");
    throw new Error("Google 오류 " + res.status + ": " + msg);
  }
  return json;
}

// Collect every content item of a given type from the model_output steps
function outputs(resp, type) {
  const found = [];
  for (const step of (resp && resp.steps) || []) {
    if (step.type !== "model_output") continue;
    for (const c of step.content || []) if (c.type === type) found.push(c);
  }
  return found;
}

function failIfNotCompleted(resp, what) {
  if (resp && resp.status && resp.status !== "completed") throw new Error("Google " + what + " 생성이 끝나지 않았습니다 (상태: " + resp.status + ").");
}

module.exports = {
  id: "google",
  label: "Flow (Google)",
  supports: { text: true, image: true, video: true },

  hasKey: (keys) => Boolean(keys.google),

  async test(keys) {
    await call(keys.google, "GET", "/models?pageSize=1");
    return "연결됨";
  },

  async text(keys, { system, prompt, json, images, documents }) {
    const pics = (images || []).filter((im) => typeof im !== "string").slice(0, 12);
    const docs = (documents || []).map((d) => ({ type: "document", mime_type: "application/pdf", data: d.pdf }));
    const input = pics.length || docs.length
      ? docs.concat(pics.map((im) => ({ type: "image", mime_type: im.media_type, data: im.data }))).concat([{ type: "text", text: prompt }])
      : prompt;
    const body = { model: TEXT_MODEL, input };
    if (system) body.system_instruction = system;
    if (json) body.response_format = { type: "text", mime_type: "application/json" };
    const resp = await call(keys.google, "POST", "/interactions", body);
    return outputs(resp, "text").map((c) => c.text).join("\n");
  },

  async image(keys, { prompt, ratio, refs }) {
    const aspect = IMAGE_RATIOS.includes(ratio) ? ratio : "16:9";
    const useRefs = refs && refs.length;
    const input = [{ type: "text", text: prompt }];
    if (useRefs) for (const f of refs.slice(0, 3)) input.push(imagePart(f));
    const resp = await call(keys.google, "POST", "/interactions", {
      model: useRefs ? IMAGE_MODEL_WITH_REFS : IMAGE_MODEL,
      input,
      response_format: { type: "image", aspect_ratio: aspect, image_size: "2K", mime_type: "image/png" },
    });
    failIfNotCompleted(resp, "이미지");
    const img = outputs(resp, "image")[0];
    if (!img || !img.data) throw new Error("Google이 이미지를 돌려주지 않았습니다.");
    return { buffer: Buffer.from(img.data, "base64"), ext: /jpe?g/.test(img.mime_type || "") ? ".jpg" : ".png" };
  },

  async video(keys, { prompt, seconds, ratio, startImage }, onProgress) {
    const aspect = VIDEO_RATIOS.includes(ratio) ? ratio : "16:9";
    const dur = Math.max(3, Math.min(15, Math.round(seconds || 5)));
    const input = [];
    if (startImage) input.push(imagePart(startImage));
    input.push({ type: "text", text: prompt });
    if (onProgress) onProgress("Google에 영상 생성을 요청했습니다. 몇 분 걸릴 수 있습니다.");
    const resp = await call(keys.google, "POST", "/interactions", {
      model: VIDEO_MODEL,
      input,
      response_format: { type: "video", aspect_ratio: aspect, resolution: "720p", duration: dur + "s", delivery: "uri" },
    }, 900000);
    failIfNotCompleted(resp, "영상");
    const vid = outputs(resp, "video")[0];
    if (!vid) throw new Error("Google이 영상을 돌려주지 않았습니다.");
    if (vid.data) return { buffer: Buffer.from(vid.data, "base64"), ext: ".mp4" };
    if (!vid.uri) throw new Error("Google 영상 결과에 파일 주소가 없습니다.");

    // uri delivery: wait until the file is ready, then download it with the key
    const m = String(vid.uri).match(/files\/([^:/?]+)/);
    if (!m) throw new Error("Google 영상 파일 주소를 해석하지 못했습니다: " + vid.uri);
    const fileId = m[1];
    for (let i = 0; i < 60; i++) {
      const info = await call(keys.google, "GET", "/files/" + fileId);
      if (info.state === "ACTIVE") break;
      if (info.state === "FAILED") throw new Error("Google 영상 파일 처리에 실패했습니다.");
      if (onProgress) onProgress("영상 파일을 준비하는 중입니다.");
      await new Promise((r) => setTimeout(r, 5000));
    }
    const dl = await fetch(BASE + "/files/" + fileId + ":download?alt=media", { headers: { "x-goog-api-key": keys.google }, redirect: "follow" });
    if (!dl.ok) throw new Error("Google 영상 다운로드 실패 (" + dl.status + ")");
    return { buffer: Buffer.from(await dl.arrayBuffer()), ext: ".mp4" };
  },

  maxRefs: 3,
  refNote: "참조 이미지를 넣으면 나노바나나 2.1 대신 " + IMAGE_MODEL_WITH_REFS + " 모델(나노바나나 프로 계열)로 생성합니다.",
  imageRatios: IMAGE_RATIOS,
  videoRatios: VIDEO_RATIOS,
};
