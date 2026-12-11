// 자료 속 그림 꺼내기 — 00_source의 PDF·PPT·워드·한글(HWPX)·엑셀 안에 들어 있는 이미지를
// references/doc_images/ 에 저장하고, 그림마다 '어디에 있던 그림인지 + 주변 글(맥락)'을 index.json에 남긴다.
// 장면에 붙일 때는 이 맥락과 AI가 본 내용(what/use)을 보고 '그 장면에 맞는 그림만' 고른다 — 아무 데나 붙이지 않음.
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

const OUT_SUB = path.join("references", "doc_images");
const MIN_BYTES = 6 * 1024, MIN_SIDE = 160, MAX_PER_FILE = 40, MAX_PAGES = 60;
const DOC = /\.(pdf|pptx|docx|hwpx|xlsx)$/i;

// ---------- 작은 zip 읽기 (원본 바이트 그대로) ----------
function zipOpen(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("압축 구조를 읽을 수 없는 파일");
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    files.set(buf.slice(p + 46, p + 46 + nl).toString("utf8"), { method, csize, local });
    p += 46 + nl + el + cl;
  }
  const raw = (name) => {
    const f = files.get(name); if (!f) return null;
    const s = f.local + 30 + buf.readUInt16LE(f.local + 26) + buf.readUInt16LE(f.local + 28);
    const d = buf.slice(s, s + f.csize);
    return f.method === 0 ? d : f.method === 8 ? zlib.inflateRawSync(d) : null;
  };
  return { names: [...files.keys()], raw, text: (n) => { const b = raw(n); return b ? b.toString("utf8") : ""; } };
}
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (x) => String(x || "").replace(/<[^>]+>/g, " ").replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] || m).replace(/\s+/g, " ").trim();
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const relsOf = (xml) => { const m = new Map(); for (const r of String(xml || "").matchAll(/<Relationship\b[^>]*>/g)) { const id = /Id="([^"]+)"/.exec(r[0]), t = /Target="([^"]+)"/.exec(r[0]); if (id && t) m.set(id[1], t[1]); } return m; };
const joinZip = (base, t) => { const parts = (base + "/" + t).split("/"), out = []; for (const x of parts) { if (x === "..") out.pop(); else if (x && x !== ".") out.push(x); } return out.join("/"); };

// ---------- 그림 크기 (PNG·JPEG·GIF·WEBP 머리말) ----------
function dims(b) {
  try {
    if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), ext: ".png" };
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; const len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), ext: ".jpg" }; i += 2 + len; }
      return { w: 0, h: 0, ext: ".jpg" };
    }
    if (b.slice(0, 3).toString() === "GIF") return { w: b.readUInt16LE(6), h: b.readUInt16LE(8), ext: ".gif" };
    if (b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP") return { w: 0, h: 0, ext: ".webp" };
    if (b[0] === 0x42 && b[1] === 0x4d) return { w: b.readInt32LE(18), h: Math.abs(b.readInt32LE(22)), ext: ".bmp" };
  } catch {}
  return null;
}

// ---------- 날 픽셀 → PNG ----------
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); }
function pngOf(w, h, ch, px) {
  const row = w * ch, raw = Buffer.alloc((row + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (row + 1)] = 0; Buffer.from(px.buffer, px.byteOffset + y * row, row).copy(raw, y * (row + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = ch === 4 ? 6 : ch === 3 ? 2 : 0; ih[10] = ih[11] = ih[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}

// ---------- 문서별 ----------
function pptx(z) {
  const out = [];
  const slides = z.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(natural);
  slides.forEach((sn, i) => {
    const xml = z.text(sn), rels = relsOf(z.text(sn.replace("slides/", "slides/_rels/") + ".rels"));
    const ctx = plain(xml.replace(/<\/a:p>/g, " / ")).slice(0, 400);
    const seen = new Set();
    for (const m of xml.matchAll(/r:embed="([^"]+)"/g)) {
      const t = rels.get(m[1]); if (!t || seen.has(t)) continue; seen.add(t);
      out.push({ entry: joinZip("ppt/slides", t), where: "슬라이드 " + (i + 1), context: ctx });
    }
  });
  return out;
}
function docx(z) {
  const xml = z.text("word/document.xml"), rels = relsOf(z.text("word/_rels/document.xml.rels")), out = [], seen = new Set();
  for (const m of xml.matchAll(/r:embed="([^"]+)"/g)) {
    const t = rels.get(m[1]); if (!t || seen.has(t)) continue; seen.add(t);
    const before = plain(xml.slice(Math.max(0, m.index - 4000), m.index)).slice(-260), after = plain(xml.slice(m.index, m.index + 2500)).slice(0, 140);
    out.push({ entry: joinZip("word", t), where: "본문", context: (before + " [그림] " + after).trim() });
  }
  return out;
}
function hwpx(z) {
  const man = z.text("Contents/content.hpf"), map = new Map(), out = [], seen = new Set();
  for (const it of man.matchAll(/<opf:item\b[^>]*>/g)) { const id = /id="([^"]+)"/.exec(it[0]), h = /href="([^"]+)"/.exec(it[0]); if (id && h) map.set(id[1], h[1]); }
  const secs = z.names.filter((n) => /^Contents\/section\d+\.xml$/.test(n)).sort(natural);
  for (const sn of secs) {
    const xml = z.text(sn);
    for (const m of xml.matchAll(/binaryItemIDRef="([^"]+)"/g)) {
      const href = map.get(m[1]) || z.names.find((n) => n.startsWith("BinData/" + m[1])); if (!href || seen.has(href)) continue; seen.add(href);
      const before = plain(xml.slice(Math.max(0, m.index - 4000), m.index)).slice(-260), after = plain(xml.slice(m.index, m.index + 2500)).slice(0, 140);
      out.push({ entry: href.replace(/^\//, ""), where: "본문", context: (before + " [그림] " + after).trim() });
    }
  }
  for (const n of z.names) if (/^BinData\//.test(n) && !seen.has(n)) out.push({ entry: n, where: "첨부 그림", context: "" });
  return out;
}
function xlsx(z) { return z.names.filter((n) => /^xl\/media\//.test(n)).sort(natural).map((n) => ({ entry: n, where: "시트", context: "" })); }

async function pdfImages(file, onImg) {
  let pdfjs;
  try {
    const url = require("url");
    let base = path.dirname(require.resolve("pdfjs-dist/package.json"));
    base = base.replace(/app\.asar([\\/])/, "app.asar.unpacked$1");
    pdfjs = await import(url.pathToFileURL(path.join(base, "legacy", "build", "pdf.mjs")).href);
  } catch (e) { throw new Error("PDF 그림을 꺼내는 도구를 불러오지 못했어요: " + e.message); }
  const data = new Uint8Array(fs.readFileSync(file));
  const base = path.dirname(require.resolve("pdfjs-dist/package.json")).replace(/app\.asar([\\/])/, "app.asar.unpacked$1");
  const doc = await pdfjs.getDocument({ data, isOffscreenCanvasSupported: false, isImageDecoderSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0,
    cMapUrl: path.join(base, "cmaps") + path.sep, cMapPacked: true, standardFontDataUrl: path.join(base, "standard_fonts") + path.sep }).promise;
  const OPS = pdfjs.OPS, n = Math.min(doc.numPages, MAX_PAGES);
  for (let p = 1; p <= n; p++) {
    const page = await doc.getPage(p);
    let ctx = ""; try { const tc = await page.getTextContent(); ctx = tc.items.map((x) => x.str + (x.hasEOL ? " " : "")).join("").replace(/\s+/g, " ").trim().slice(0, 400); } catch {}
    const ops = await page.getOperatorList(), names = [];
    for (let i = 0; i < ops.fnArray.length; i++) if (ops.fnArray[i] === OPS.paintImageXObject || ops.fnArray[i] === OPS.paintJpegXObject) { const nm = ops.argsArray[i][0]; if (!names.includes(nm)) names.push(nm); }
    for (const nm of names) {
      const img = await new Promise((ok) => { const store = String(nm).startsWith("g_") ? page.commonObjs : page.objs; try { store.get(nm, ok); } catch { ok(null); } setTimeout(() => ok(null), 8000); });
      if (!img || !img.data || !img.width) continue;
      const w = img.width, h = img.height, px = img.data, ch = px.length / (w * h);
      let buf = null;
      if (ch === 3 || ch === 4) buf = pngOf(w, h, ch, Buffer.from(px.buffer, px.byteOffset, px.length));
      else if (img.kind === 1) { // 1비트 흑백 → 8비트 회색
        const row = Math.ceil(w / 8), g = Buffer.alloc(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = (px[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
        buf = pngOf(w, h, 1, g);
      }
      if (buf) await onImg({ buf, w, h, ext: ".png", where: p + "쪽", context: ctx });
    }
    page.cleanup();
  }
  await doc.destroy();
}

// ---------- 전체 ----------
// projDir의 00_자료(하위 2단계까지) 문서를 훑어 새로 바뀐 것만 꺼낸다. 돌려주는 것: 목록(items)
async function extractAll(projDir, opts = {}) {
  const src = path.join(projDir, "00_source"), outDir = path.join(projDir, OUT_SUB);
  const idxFile = path.join(outDir, "index.json");
  let idx = { sources: {}, items: [] }; try { idx = Object.assign(idx, JSON.parse(fs.readFileSync(idxFile, "utf8"))); } catch {}
  const walk = (d, depth) => { let r = []; try { for (const f of fs.readdirSync(d)) { if (f.startsWith(".") || f.startsWith("~$")) continue; const fp = path.join(d, f), st = fs.statSync(fp); if (st.isDirectory()) { if (depth < 2) r = r.concat(walk(fp, depth + 1)); } else if (DOC.test(f)) r.push(fp); } } catch {} return r; };
  const docs = walk(src, 0); let changed = false; const errors = [];
  const rel = (f) => path.relative(projDir, f).replace(/\\/g, "/");
  // 지워진 문서의 그림 목록은 정리 (파일은 남겨 둔다 — 사용자가 이미 쓰고 있을 수 있음)
  const alive = new Set(docs.map(rel));
  for (const k of Object.keys(idx.sources)) if (!alive.has(k)) { delete idx.sources[k]; idx.items = idx.items.filter((x) => x.src !== k); changed = true; }
  const hashes = new Set(idx.items.map((x) => x.hash));
  for (const f of docs) {
    const r = rel(f), st = fs.statSync(f), sig = st.size + ":" + Math.round(st.mtimeMs);
    if (!opts.force && idx.sources[r] && idx.sources[r].sig === sig) continue;
    idx.items = idx.items.filter((x) => x.src !== r); changed = true;
    hashes.clear(); for (const x of idx.items) hashes.add(x.hash); // 이 문서에서 예전에 꺼낸 그림은 다시 꺼낼 수 있게
    const stem = path.basename(f, path.extname(f)).replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40);
    let k = 0, kept = 0;
    const save = async ({ buf, w, h, ext, where, context }) => {
      if (kept >= MAX_PER_FILE || buf.length < MIN_BYTES || (w && h && (w < MIN_SIDE || h < MIN_SIDE))) return;
      const hash = crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16); if (hashes.has(hash)) return; hashes.add(hash);
      fs.mkdirSync(outDir, { recursive: true });
      const name = stem + "_" + String(++k).padStart(2, "0") + (ext || ".png");
      fs.writeFileSync(path.join(outDir, name), buf); kept++;
      idx.items.push({ file: (OUT_SUB + "/" + name).replace(/\\/g, "/"), src: r, where, context: String(context || "").slice(0, 400), w: w || 0, h: h || 0, hash, what: "", use: "", at: Date.now() });
    };
    try {
      if (/\.pdf$/i.test(f)) await pdfImages(f, save);
      else {
        const z = zipOpen(fs.readFileSync(f)), ext = path.extname(f).toLowerCase();
        const list = ext === ".pptx" ? pptx(z) : ext === ".docx" ? docx(z) : ext === ".hwpx" ? hwpx(z) : xlsx(z);
        for (const it of list) { const b = z.raw(it.entry); if (!b) continue; const d = dims(b); if (!d) continue; await save({ buf: b, w: d.w, h: d.h, ext: d.ext, where: it.where, context: it.context }); }
      }
      idx.sources[r] = { sig, n: kept, at: Date.now() };
    } catch (e) { errors.push(r + ": " + (e.message || e)); idx.sources[r] = { sig, n: kept, at: Date.now(), error: String(e.message || e) }; }
  }
  if (changed) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(idxFile, JSON.stringify(idx, null, 2), "utf8"); }
  return { items: idx.items, errors, dir: OUT_SUB.replace(/\\/g, "/") };
}
function readIndex(projDir) { try { return JSON.parse(fs.readFileSync(path.join(projDir, OUT_SUB, "index.json"), "utf8")); } catch { return { sources: {}, items: [] }; } }
// AI가 본 내용(what: 무엇이 찍혀 있는지, use: 장소·사물·의상·무드·도면·로고글자·기타, scenes: 맞는 장면 힌트)을 목록에 기록
function annotate(projDir, notes) {
  const idx = readIndex(projDir); if (!idx.items.length || !Array.isArray(notes)) return idx;
  const norm = (x) => String(x || "").replace(/\\/g, "/").replace(/^\.\//, "");
  for (const n of notes) { const it = idx.items.find((x) => norm(x.file) === norm(n.file) || norm(x.file).endsWith("/" + path.basename(norm(n.file)))); if (!it) continue; if (n.what) it.what = String(n.what).slice(0, 200); if (n.use) it.use = String(n.use).slice(0, 20); if (n.scene) it.scene = String(n.scene).slice(0, 120); }
  fs.writeFileSync(path.join(projDir, OUT_SUB, "index.json"), JSON.stringify(idx, null, 2), "utf8");
  return idx;
}
// 장면 기획에 넘길 짧은 목록 (경로 · 출처 · 무엇 · 쓰임 · 주변 글)
function catalogText(projDir, max = 40) {
  const idx = readIndex(projDir);
  return idx.items.slice(0, max).map((x) => "- " + x.file + " 〔" + x.src + " · " + x.where + "〕" + (x.what ? " 내용: " + x.what : "") + (x.use ? " · 쓰임: " + x.use : "") + (x.context ? " · 주변 글: " + x.context.slice(0, 160) : "")).join("\n");
}
module.exports = { extractAll, readIndex, annotate, catalogText, OUT_SUB };
