// Higgsfield provider. Spec from docs.higgsfield.ai on 2026-11-13.
// Note: the Higgsfield API has its own US-dollar balance; web subscription credits do not apply.
// Model availability is per account: if a call fails with 404/423, change the endpoint ids below.
const fs = require("fs");
const crypto = require("crypto");

const BASE = "https://api.higgsfield.ai";
const IMAGE_ENDPOINT = "xai/grok-imagine-image-2.0";
const VIDEO_ENDPOINT = "kling-video/v3.0/std/image-to-video";

const IMAGE_RATIOS = ["16:9", "9:16", "1:1", "2:1", "1:2", "3:2", "2:3", "4:3", "3:4"];
const mime = (f) => (/\.png$/i.test(f) ? "image/png" : /\.webp$/i.test(f) ? "image/webp" : "image/jpeg");

// Accepts either a single pasted credential or a key id + secret pair
const auth = (keys) => "Key " + (keys.higgsfieldSecret ? keys.higgsfieldKey + ":" + keys.higgsfieldSecret : keys.higgsfieldKey);

async function call(keys, method, url, body) {
  const full = url.startsWith("http") ? url : BASE + url;
  const res = await fetch(full, {
    method,
    headers: Object.assign({ Authorization: auth(keys) }, body ? { "Content-Type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  if (!res.ok) {
    const detail = json && json.detail;
    const msg = typeof detail === "string" ? detail : detail ? JSON.stringify(detail) : text.slice(0, 300);
    const err = new Error(
      res.status === 401 ? "Higgsfield API 키가 올바르지 않습니다."
        : res.status === 403 ? "Higgsfield API 잔액이 부족하거나 키가 만료·비활성 상태입니다. (" + msg + ")"
        : res.status === 429 ? "Higgsfield 동시 생성 한도에 걸렸습니다. 잠시 후 다시 시도하세요."
        : res.status === 404 || res.status === 423 || res.status === 503 ? "이 계정에서 해당 Higgsfield 모델을 쓸 수 없습니다. (" + res.status + " " + msg + ")"
        : "Higgsfield 오류 " + res.status + ": " + msg
    );
    err.status = res.status;
    throw err;
  }
  return json;
}

// Local file -> public URL the models can read
async function upload(keys, file) {
  const type = mime(file);
  const slot = await call(keys, "POST", "/files/generate-upload-url", { content_type: type });
  const put = await fetch(slot.upload_url, { method: "PUT", headers: Object.assign({}, slot.upload_headers || {}), body: fs.readFileSync(file) });
  if (!put.ok) throw new Error("Higgsfield에 이미지를 올리지 못했습니다 (" + put.status + ")");
  return slot.public_url;
}

async function waitFor(keys, submit, onProgress, label) {
  const statusUrl = submit.status_url || BASE + "/requests/" + submit.request_id + "/status";
  let delay = 2000;
  for (let i = 0; i < 200; i++) {
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(10000, delay * 1.5);
    const st = await call(keys, "GET", statusUrl);
    if (st.status === "completed") return st;
    if (st.status === "failed") throw new Error("Higgsfield " + label + " 생성 실패" + (st.error ? ": " + (st.error.message || JSON.stringify(st.error)) : ""));
    if (st.status === "nsfw") throw new Error("Higgsfield가 내용 검열로 생성을 거부했습니다. (요금은 청구되지 않습니다)");
    if (st.status === "canceled") throw new Error("Higgsfield 생성이 취소되었습니다.");
    if (onProgress) onProgress("Higgsfield에서 " + label + " 생성 중입니다 (" + st.status + ")");
  }
  throw new Error("Higgsfield 생성이 너무 오래 걸려 기다리기를 멈췄습니다.");
}

async function download(u) {
  const res = await fetch(u);
  if (!res.ok) throw new Error("Higgsfield 결과 파일을 내려받지 못했습니다 (" + res.status + ")");
  return Buffer.from(await res.arrayBuffer());
}

module.exports = {
  id: "higgsfield",
  label: "Higgsfield",
  supports: { text: false, image: true, video: true },
  billingNote: "Higgsfield API는 웹 구독 크레딧과 별도인 달러 잔액에서 차감됩니다.",

  hasKey: (keys) => Boolean(keys.higgsfieldKey),

  // No dedicated check endpoint: a status lookup for a random id returns 401 for bad keys and 404 for good ones.
  async test(keys) {
    try {
      await call(keys, "GET", "/requests/" + crypto.randomUUID() + "/status");
    } catch (e) {
      if (e.status === 401 || e.status === 403) throw e;
    }
    return "연결됨";
  },

  async image(keys, { prompt, ratio, refs }, onProgress) {
    const body = { prompt, aspect_ratio: IMAGE_RATIOS.includes(ratio) ? ratio : ratio === "21:9" ? "2:1" : "16:9", resolution: "2k", quality: "medium" };
    if (refs && refs.length) {
      if (onProgress) onProgress("레퍼런스 이미지를 올리는 중입니다.");
      body.image_urls = [];
      for (const f of refs.slice(0, 6)) body.image_urls.push(await upload(keys, f));
    }
    const submit = await call(keys, "POST", "/" + IMAGE_ENDPOINT, body);
    const done = await waitFor(keys, submit, onProgress, "이미지");
    const u = done.images && done.images[0] && done.images[0].url;
    if (!u) throw new Error("Higgsfield가 이미지를 돌려주지 않았습니다.");
    return { buffer: await download(u), ext: /\.jpe?g(\?|$)/i.test(u) ? ".jpg" : ".png" };
  },

  async video(keys, { prompt, seconds, startImage }, onProgress) {
    if (!startImage) throw new Error("Higgsfield 영상 생성에는 컷 이미지(시작 프레임)가 필요합니다.");
    if (onProgress) onProgress("시작 프레임 이미지를 올리는 중입니다.");
    const imageUrl = await upload(keys, startImage);
    const submit = await call(keys, "POST", "/" + VIDEO_ENDPOINT, {
      image_url: imageUrl, prompt: String(prompt || "").slice(0, 2500), duration: Math.max(3, Math.min(15, Math.round(seconds || 5))), sound: "off",
    });
    const done = await waitFor(keys, submit, onProgress, "영상");
    const u = done.video && done.video.url;
    if (!u) throw new Error("Higgsfield가 영상을 돌려주지 않았습니다.");
    return { buffer: await download(u), ext: ".mp4" };
  },

  maxRefs: 6,
  imageRatios: IMAGE_RATIOS,
};
