// Reads performance materials (cue sheets, plans, run sheets, stage notes) into something the writer AI can read.
// Plain Node only: Office files are zip archives of XML, so a small zip reader is enough.
//   docx / pptx / xlsx / hwpx / txt / md / csv -> text
//   pdf  -> sent as the original document (the writer AI reads it itself)
//   images are handled by the browser (shrunk there), not here
//   hwp (old binary Hangul) cannot be read: save it as PDF or HWPX first
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const TEXT_LIMIT = 200000; // characters kept per file (a whole opera libretto fits)

// ---------- minimal zip reader ----------
function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("압축 구조를 읽을 수 없는 파일입니다");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString("utf8");
    files.set(name, { method, csize, local });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return {
    names: [...files.keys()],
    read(name) {
      const f = files.get(name);
      if (!f) return null;
      const lnl = buf.readUInt16LE(f.local + 26), lel = buf.readUInt16LE(f.local + 28);
      const start = f.local + 30 + lnl + lel;
      const data = buf.slice(start, start + f.csize);
      if (f.method === 0) return data.toString("utf8");
      if (f.method === 8) return zlib.inflateRawSync(data).toString("utf8");
      return null;
    },
  };
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m);
const tidy = (s) => s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });

function docx(z) {
  // a table cell's paragraphs stay on one line
  const xml = (z.read("word/document.xml") || "").replace(/<w:tc[ >][\s\S]*?<\/w:tc>/g, (tc) => tc.replace(/<\/w:p>(?![\s\S]*<\/w:p>)/, "").replace(/<\/w:p>/g, " "));
  return tidy(decode(xml
    .replace(/<w:tab\/>/g, "\t").replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<\/w:tc>/g, " | ").replace(/ \| <\/w:tr>/g, "\n").replace(/<\/w:tr>/g, "\n").replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")));
}

function pptx(z) {
  const slides = z.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(natural);
  return slides.map((n, i) => {
    const xml = z.read(n) || "";
    const paras = xml.split(/<\/a:p>/).map((pp) => (pp.match(/<a:t>([^<]*)<\/a:t>/g) || []).map((t) => decode(t.slice(5, -6))).join("")).filter((t) => t.trim());
    const notesName = "ppt/notesSlides/notesSlide" + n.match(/(\d+)\.xml$/)[1] + ".xml";
    const notes = ((z.read(notesName) || "").match(/<a:t>([^<]*)<\/a:t>/g) || []).map((t) => decode(t.slice(5, -6))).join(" ").trim();
    return "[슬라이드 " + (i + 1) + "]\n" + paras.join("\n") + (notes ? "\n(메모) " + notes : "");
  }).join("\n\n");
}

function xlsx(z) {
  const shared = [];
  const ss = z.read("xl/sharedStrings.xml");
  if (ss) for (const si of ss.split(/<\/si>/)) {
    if (!si.includes("<si")) continue;
    shared.push(decode((si.match(/<t[^>]*>([^<]*)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, "")).join("")));
  }
  const wb = z.read("xl/workbook.xml") || "";
  const rels = z.read("xl/_rels/workbook.xml.rels") || "";
  const sheets = [...wb.matchAll(/<sheet [^>]*name="([^"]*)"[^>]*r:id="([^"]*)"/g)].map((m) => {
    const rel = new RegExp('Id="' + m[2] + '"[^>]*Target="([^"]*)"').exec(rels) || new RegExp('Target="([^"]*)"[^>]*Id="' + m[2] + '"').exec(rels);
    const target = rel ? rel[1].replace(/^\/?xl\//, "") : "";
    return { name: decode(m[1]), file: "xl/" + target.replace(/^\//, "") };
  });
  const out = [];
  for (const sh of sheets) {
    const xml = z.read(sh.file);
    if (!xml) continue;
    const rows = [];
    for (const row of xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) || []) {
      const cells = [];
      for (const c of row.match(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
        const t = (/ t="(\w+)"/.exec(c) || [])[1];
        let v = (/<v>([^<]*)<\/v>/.exec(c) || [])[1];
        if (t === "s" && v != null) v = shared[Number(v)];
        else if (t === "inlineStr") v = (c.match(/<t[^>]*>([^<]*)<\/t>/g) || []).map((x) => x.replace(/<[^>]+>/g, "")).join("");
        if (v != null && String(v).trim() !== "") cells.push(decode(String(v)));
      }
      if (cells.length) rows.push(cells.join(" | "));
    }
    out.push("[시트: " + sh.name + "]\n" + rows.join("\n"));
  }
  return out.join("\n\n");
}

function hwpx(z) {
  const secs = z.names.filter((n) => /^Contents\/section\d+\.xml$/i.test(n)).sort(natural);
  return tidy(secs.map((n) => decode((z.read(n) || "").replace(/<\/hp:p>/g, "\n").replace(/<\/hp:tc>/g, " | ").replace(/<\/hp:tr>/g, "\n").replace(/<[^>]+>/g, ""))).join("\n\n"));
}

function plainText(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString("utf8");
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch { return new TextDecoder("euc-kr").decode(buf); } // old Korean Windows text files
}

const KIND = {
  ".docx": "문서", ".pptx": "PPT", ".xlsx": "엑셀", ".hwpx": "한글", ".txt": "텍스트", ".md": "텍스트", ".csv": "엑셀", ".pdf": "PDF",
  ".png": "이미지", ".jpg": "이미지", ".jpeg": "이미지", ".webp": "이미지", ".hwp": "한글(구버전)",
};
const IMG = /\.(png|jpe?g|webp)$/i;

// What the materials list shows for a file, before any AI reads it
function describe(file) {
  const ext = path.extname(file).toLowerCase();
  const kind = KIND[ext] || "기타";
  let readable = true, note = "";
  if (ext === ".hwp") { readable = false; note = "구버전 한글 파일은 읽을 수 없습니다. 한글에서 PDF나 HWPX로 저장해 넣어 주세요."; }
  else if (!KIND[ext]) { readable = false; note = "읽을 수 없는 형식입니다."; }
  else if (ext === ".pdf" && fs.statSync(file).size > 30 * 1024 * 1024) { readable = false; note = "PDF가 30MB를 넘어 읽을 수 없습니다. 나눠서 넣어 주세요."; }
  return { kind, readable, note, image: IMG.test(file) };
}

// Text (or the PDF itself) for the writer AI. Images are skipped here.
function extract(file) {
  const ext = path.extname(file).toLowerCase();
  const name = path.basename(file);
  if (IMG.test(file) || !describe(file).readable) return null;
  const buf = fs.readFileSync(file);
  if (ext === ".pdf") return { name, pdf: buf.toString("base64") };
  let text = "";
  try {
    if (ext === ".txt" || ext === ".md" || ext === ".csv") text = plainText(buf);
    else {
      const z = readZip(buf);
      text = ext === ".docx" ? docx(z) : ext === ".pptx" ? pptx(z) : ext === ".xlsx" ? xlsx(z) : ext === ".hwpx" ? hwpx(z) : "";
    }
  } catch (e) {
    return { name, text: "", error: "읽지 못했습니다: " + e.message };
  }
  const cut = text.length > TEXT_LIMIT;
  return { name, text: cut ? text.slice(0, TEXT_LIMIT) + "\n…(이후 생략)" : text, cut };
}

module.exports = { describe, extract, readZip, IMG };
