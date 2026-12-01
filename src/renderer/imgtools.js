// Image work done by the browser itself (no AI, no cost, nothing to install):
// cropping artwork into cuts, splitting it, and shrinking images for the writer AI and image tools.
const IMGT = (() => {
  const load = (url) => new Promise((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => bad(new Error("이미지를 불러오지 못했습니다"));
    i.src = url;
  });

  // draw a source rectangle of img into a canvas of w x h
  function draw(img, sx, sy, sw, sh, w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  }
  const toBlob = (canvas, type, q) => new Promise((ok) => canvas.toBlob(ok, type || "image/png", q));

  // full-resolution crop as a PNG blob
  async function crop(url, r) {
    const img = await load(url);
    return toBlob(draw(img, r.x, r.y, r.width, r.height, r.width, r.height));
  }

  // fill w x h, cutting the overflow equally (like "cover"); PNG blob
  async function cover(url, w, h) {
    const img = await load(url);
    const W = img.naturalWidth, H = img.naturalHeight, k = Math.max(w / W, h / H);
    const sw = w / k, sh = h / k;
    return toBlob(draw(img, (W - sw) / 2, (H - sh) / 2, sw, sh, w, h));
  }

  // images side by side into one w x h strip (e.g. LED 13680x540); neighbours overlap by `blend` px with a soft fade.
  // Each image is scaled to a common height so the row fills the width exactly, then centred vertically (cover).
  async function strip(urls, w, h, blend) {
    const imgs = [];
    for (const u of urls) imgs.push(await load(u));
    blend = Math.max(0, blend || 0);
    // natural widths at height 1, minus overlaps, must equal w/k  →  k = row height
    const unit = imgs.reduce((n, im) => n + im.naturalWidth / im.naturalHeight, 0);
    let k = (w + blend * (imgs.length - 1)) / unit;
    if (k < h) k = h; // never leave empty bands at top/bottom
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    const rowW = unit * k - blend * (imgs.length - 1);
    let x = (w - rowW) / 2;
    const y = (h - k) / 2;
    imgs.forEach((im, i) => {
      const iw = (im.naturalWidth / im.naturalHeight) * k;
      const t = document.createElement("canvas");
      t.width = Math.ceil(iw); t.height = Math.ceil(k);
      const tg = t.getContext("2d");
      tg.imageSmoothingQuality = "high";
      tg.drawImage(im, 0, 0, t.width, t.height);
      if (i > 0 && blend > 0) {
        // one full-size mask (fade in over the first `blend` px, solid after), applied in a single pass
        const m = document.createElement("canvas");
        m.width = t.width; m.height = t.height;
        const mg = m.getContext("2d");
        const grad = mg.createLinearGradient(0, 0, blend, 0);
        grad.addColorStop(0, "rgba(0,0,0,0)"); grad.addColorStop(1, "rgba(0,0,0,1)");
        mg.fillStyle = grad; mg.fillRect(0, 0, blend, m.height);
        mg.fillStyle = "#000"; mg.fillRect(blend, 0, m.width - blend, m.height);
        tg.globalCompositeOperation = "destination-in";
        tg.drawImage(m, 0, 0);
      }
      g.drawImage(t, x, y);
      x += iw - blend;
    });
    return toBlob(c);
  }

  // equal-width slices across the full height, left to right
  async function split(url, count) {
    const img = await load(url);
    const W = img.naturalWidth, H = img.naturalHeight, out = [];
    for (let i = 0; i < count; i++) {
      const x0 = Math.round((W * i) / count), x1 = Math.round((W * (i + 1)) / count);
      out.push({ blob: await toBlob(draw(img, x0, 0, x1 - x0, H, x1 - x0, H)), rect: { x: x0, y: 0, width: x1 - x0, height: H } });
    }
    return { slices: out, width: W };
  }

  const shrink = (img, sx, sy, sw, sh, max) => {
    const k = Math.min(1, max / Math.max(sw, sh));
    return draw(img, sx, sy, sw, sh, sw * k, sh * k);
  };
  const jpegData = (canvas) => canvas.toDataURL("image/jpeg", 0.85).split(",")[1];

  // Images for the writer AI. A very wide artwork (e.g. 13680x540 LED) would shrink to a thin strip,
  // so it is sent as consecutive left-to-right pieces instead (at most 6).
  async function forWriter(entries, limit) {
    const images = [], notes = [];
    limit = limit || 10;
    for (const e of entries) {
      if (images.length >= limit) break;
      let img;
      try { img = await load(e.url); } catch { continue; }
      const W = img.naturalWidth, H = img.naturalHeight, aspect = W / H;
      if (aspect > 4) {
        const pieces = Math.min(limit - images.length, 6, Math.ceil(aspect / 3));
        for (let i = 0; i < pieces; i++) {
          const x0 = Math.round((W * i) / pieces), x1 = Math.round((W * (i + 1)) / pieces);
          images.push({ media_type: "image/jpeg", data: jpegData(shrink(img, x0, 0, x1 - x0, H, 1536)) });
        }
        notes.push(e.label + ": one wide image " + W + "x" + H + " px, sent as " + pieces + " consecutive pieces from left to right (piece 1 covers 0-" + Math.round(100 / pieces) + "% of the width, and so on)");
      } else {
        images.push({ media_type: "image/jpeg", data: jpegData(shrink(img, 0, 0, W, H, 1536)) });
        notes.push(e.label + ": " + W + "x" + H + " px");
      }
    }
    return { images, notes };
  }

  // A reference ready for an image tool: at most 2048 px on the long side. A very wide artwork is cut
  // down first to the cut's own region (one to two 16:9 frames), or the middle when there is none.
  async function forTool(url, region) {
    const img = await load(url);
    const W = img.naturalWidth, H = img.naturalHeight;
    let x0 = 0, x1 = W;
    if (W / H > 4) {
      const want = Math.round((H * 16) / 9);
      if (region && isFinite(region.from) && isFinite(region.to)) { x0 = Math.round(region.from * W); x1 = Math.round(region.to * W); }
      else { x0 = Math.round(W / 2 - want / 2); x1 = x0 + want; }
      if (x1 - x0 < want || x1 - x0 > want * 2) {
        const w = x1 - x0 < want ? want : want * 2, mid = (x0 + x1) / 2;
        x0 = Math.round(mid - w / 2); x1 = x0 + w;
      }
      x0 = Math.max(0, Math.min(W - 1, x0)); x1 = Math.max(x0 + 1, Math.min(W, x1));
    }
    return toBlob(shrink(img, x0, 0, x1 - x0, H, 2048));
  }

  return { load, crop, split, forWriter, forTool, cover, strip };
})();
