// Local image work done inside the app (no AI, no cost): reading sizes, cropping artwork into cuts,
// and shrinking images so the writer AI can look at them.
const { nativeImage, app } = require("electron");
const fs = require("fs");
const path = require("path");

function load(file) {
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) throw new Error("이미지를 열 수 없습니다 (PNG·JPG만 지원): " + file);
  return img;
}

function size(file) {
  return load(file).getSize();
}

// rect in source pixels; clamped to the image
function crop(file, rect) {
  const img = load(file);
  const { width: W, height: H } = img.getSize();
  const x = Math.max(0, Math.min(W - 1, Math.round(rect.x)));
  const y = Math.max(0, Math.min(H - 1, Math.round(rect.y)));
  const w = Math.max(1, Math.min(W - x, Math.round(rect.width)));
  const h = Math.max(1, Math.min(H - y, Math.round(rect.height)));
  return img.crop({ x, y, width: w, height: h }).toPNG();
}

// Equal-width slices across the full height, left to right
function split(file, count) {
  const img = load(file);
  const { width: W, height: H } = img.getSize();
  const n = Math.max(1, Math.min(48, Math.round(count)));
  const out = [];
  for (let i = 0; i < n; i++) {
    const x0 = Math.round((W * i) / n), x1 = Math.round((W * (i + 1)) / n);
    out.push({ buffer: img.crop({ x: x0, y: 0, width: x1 - x0, height: H }).toPNG(), rect: { x: x0, y: 0, width: x1 - x0, height: H } });
  }
  return out;
}

const MAX_SIDE = 1536;
const toJpeg = (img) => {
  const { width, height } = img.getSize();
  const k = Math.min(1, MAX_SIDE / Math.max(width, height));
  const small = k < 1 ? img.resize({ width: Math.round(width * k), height: Math.round(height * k), quality: "good" }) : img;
  return { media_type: "image/jpeg", data: small.toJPEG(85).toString("base64") };
};

// Images for the writer AI. A very wide artwork (e.g. 13680x540 LED) would shrink to a thin strip,
// so it is sent as consecutive left-to-right pieces instead. Returns { images, notes }.
function forWriter(entries, maxImages) {
  const images = [], notes = [];
  const limit = maxImages || 10;
  for (const e of entries) {
    if (images.length >= limit) break;
    let img;
    try { img = load(e.path); } catch { continue; }
    const { width: W, height: H } = img.getSize();
    const aspect = W / H;
    if (aspect > 4) {
      const pieces = Math.min(limit - images.length, 6, Math.ceil(aspect / 3));
      for (let i = 0; i < pieces; i++) {
        const x0 = Math.round((W * i) / pieces), x1 = Math.round((W * (i + 1)) / pieces);
        images.push(toJpeg(img.crop({ x: x0, y: 0, width: x1 - x0, height: H })));
      }
      notes.push(e.label + ": one wide image " + W + "x" + H + " px, sent as " + pieces + " consecutive pieces from left to right (piece 1 covers 0-" + Math.round(100 / pieces) + "% of the width, and so on)");
    } else {
      images.push(toJpeg(img));
      notes.push(e.label + ": " + W + "x" + H + " px");
    }
  }
  return { images, notes };
}

// A reference image ready to send to an image tool: at most 2048 px on the long side.
// A very wide artwork is cut down to a readable piece first: the cut's own region when known, otherwise the middle.
function forTool(file, region) {
  let img = load(file);
  const { width: W, height: H } = img.getSize();
  if (W / H > 4) {
    const want = Math.round(H * 16 / 9);
    let x0, x1;
    if (region && isFinite(region.from) && isFinite(region.to)) {
      x0 = Math.round(region.from * W); x1 = Math.round(region.to * W);
      // at least one 16:9 frame, at most two side by side, centred on the cut's region
      if (x1 - x0 < want || x1 - x0 > want * 2) { const w = x1 - x0 < want ? want : want * 2, mid = (x0 + x1) / 2; x0 = Math.round(mid - w / 2); x1 = x0 + w; }
    } else { x0 = Math.round(W / 2 - want / 2); x1 = x0 + want; }
    x0 = Math.max(0, Math.min(W - 1, x0)); x1 = Math.max(x0 + 1, Math.min(W, x1));
    img = img.crop({ x: x0, y: 0, width: x1 - x0, height: H });
  }
  const s = img.getSize();
  const k = Math.min(1, 2048 / Math.max(s.width, s.height));
  const out = k < 1 ? img.resize({ width: Math.round(s.width * k), height: Math.round(s.height * k), quality: "best" }) : img;
  const dir = path.join(app.getPath("temp"), "hyperstudio-refs");
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, Date.now() + "_" + Math.random().toString(36).slice(2, 6) + ".png");
  fs.writeFileSync(dest, out.toPNG());
  return dest;
}

module.exports = { size, crop, split, forWriter, forTool };
