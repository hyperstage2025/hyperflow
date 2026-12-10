// 기획서 PPTX — 회사 PPT 양식(프리셋/PPT양식/…/template.pptx)을 그대로 복사해서 글자·이미지·표만 바꿔 넣는다.
// 양식의 4장: 1 표지 · 2 Content(머리글 · 프로그램명 · 설명 · 이미지 영역) · 3 Preview(컷 제목 + 화면 가득 이미지) · 4 마무리
// PowerPoint 없이 만든다(윈도우·맥 모두). 글꼴 · 색 · 로고 · 마스터는 양식 그대로.
const fs = require("fs");
const path = require("path");

const EMU = 914400;
const xe = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const clean = (t) => String(t == null ? "" : t).trim();

// 이미지 크기 (PNG · JPEG 머리에서)
function imgSize(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), ext: "png" };
  if (buf[0] === 0xff && buf[1] === 0xd8) { let i = 2; while (i < buf.length) { if (buf[i] !== 0xff) { i++; continue; } const m = buf[i + 1], L = buf.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), ext: "jpeg" }; i += 2 + L; } }
  if (buf.slice(8, 12).toString() === "WEBP") return { w: 1600, h: 900, ext: "webp" };
  return { w: 1600, h: 900, ext: "png" };
}

// 위치(인치)로 글상자를 찾아 글자를 바꾼다 — 첫 문단 · 첫 글자의 서식은 그대로 둔다
function setTextAt(xml, xIn, yIn, text, opt) {
  const sps = [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)];
  let best = null, bd = 1e9;
  for (const m of sps) { const o = /<a:off x="(-?\d+)" y="(-?\d+)"\/>/.exec(m[0]); if (!o || !/<p:txBody>/.test(m[0])) continue; const d = Math.abs(o[1] / EMU - xIn) + Math.abs(o[2] / EMU - yIn); if (d < bd) { bd = d; best = m; } }
  if (!best || bd > 0.6) return xml;
  const sp = best[0], body = /<p:txBody>([\s\S]*?)<\/p:txBody>/.exec(sp)[1];
  const head = (/^([\s\S]*?)<a:p>/.exec(body) || [, body])[1];
  const p0 = (/<a:p>([\s\S]*?)<\/a:p>/.exec(body) || [, ""])[1];
  const pPr = (/<a:pPr[^>]*\/>|<a:pPr[^>]*[^/]>[\s\S]*?<\/a:pPr>/.exec(p0) || [""])[0];
  const rPr = (/<a:rPr[^>]*\/>|<a:rPr[\s\S]*?<\/a:rPr>/.exec(p0) || ['<a:rPr lang="ko-KR"/>'])[0];
  const end = (/<a:endParaRPr[^>]*\/>|<a:endParaRPr[\s\S]*?<\/a:endParaRPr>/.exec(p0) || [""])[0];
  const lines = String(text == null ? "" : text).split(/\n/);
  const paras = lines.map((l) => "<a:p>" + pPr + (l ? "<a:r>" + rPr + "<a:t>" + xe(l) + "</a:t></a:r>" : "") + end + "</a:p>").join("");
  let sp2 = sp.replace(/<p:txBody>[\s\S]*?<\/p:txBody>/, "<p:txBody>" + head + paras + "</p:txBody>");
  if (opt && opt.y != null) sp2 = sp2.replace(/(<a:off x="-?\d+" y=")(-?\d+)("\/>)/, (m, a, b, c) => a + Math.round(opt.y * EMU) + c);
  if (opt && opt.h != null) sp2 = sp2.replace(/(<a:ext cx="\d+" cy=")(\d+)("\/>)/, (m, a, b, c) => a + Math.round(opt.h * EMU) + c);
  if (opt && opt.sz) { const v = String(Math.round(opt.sz * 100)); sp2 = sp2.replace(/<a:(rPr|endParaRPr)\b([^>]*?)(\/?)>/g, (m, tag, attrs, sl) => "<a:" + tag + (/\ssz="/.test(attrs) ? attrs.replace(/\ssz="\d+"/, ' sz="' + v + '"') : attrs + ' sz="' + v + '"') + sl + ">"); }
  if (opt) sp2 = sp2.replace(/<a:bodyPr\b([^>]*?)\/>/, '<a:bodyPr$1><a:noAutofit/></a:bodyPr>');
  return xml.replace(sp, sp2);
}
// 그림 · 그림 묶음 지우기
const dropPictures = (xml) => xml.replace(/<p:grpSp>(?:(?!<p:grpSp>)[\s\S])*?<p:pic>[\s\S]*?<\/p:grpSp>/g, "").replace(/<p:pic>[\s\S]*?<\/p:pic>/g, "");
let nid = 900;
function picXml(rId, x, y, w, h, name) {
  return '<p:pic><p:nvPicPr><p:cNvPr id="' + nid++ + '" name="' + xe(name || "그림") + '"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="' + rId + '"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="' + Math.round(x * EMU) + '" y="' + Math.round(y * EMU) + '"/><a:ext cx="' + Math.round(w * EMU) + '" cy="' + Math.round(h * EMU) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';
}
// 표 — 양식 글꼴(테마)을 따르고, 선은 얇은 회색 가로줄만
function tableXml(rows, x, y, w, colW) {
  const cols = rows[0].length, cw = colW || Array(cols).fill(w / cols), rh = 0.36;
  const cell = (t, head, j) => '<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>' + (j > 0 && /^[\d,.\s원%]+$/.test(clean(t)) && /\d/.test(t) ? '<a:pPr algn="r"/>' : "") + '<a:r><a:rPr lang="ko-KR" sz="' + (head ? 1000 : 1100) + '"' + (head || j === 0 ? ' b="1"' : "") + '><a:solidFill><a:srgbClr val="' + (head ? "7F7F7F" : "404040") + '"/></a:solidFill></a:rPr><a:t>' + xe(clean(t) || "—") + "</a:t></a:r></a:p></a:txBody><a:tcPr marL=\"0\" marR=\"91440\" marT=\"54864\" marB=\"54864\" anchor=\"ctr\"><a:lnL><a:noFill/></a:lnL><a:lnR><a:noFill/></a:lnR><a:lnT><a:noFill/></a:lnT><a:lnB w=\"" + (head ? 12700 : 6350) + '"><a:solidFill><a:srgbClr val="' + (head ? "404040" : "D9D9D9") + '"/></a:solidFill></a:lnB><a:noFill/></a:tcPr></a:tc>';
  return '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="' + nid++ + '" name="표"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="' + Math.round(x * EMU) + '" y="' + Math.round(y * EMU) + '"/><a:ext cx="' + Math.round(w * EMU) + '" cy="' + Math.round(rh * rows.length * EMU) + '"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid>' +
    cw.map((v) => '<a:gridCol w="' + Math.round(v * EMU) + '"/>').join("") + "</a:tblGrid>" + rows.map((r, i) => '<a:tr h="' + Math.round(rh * EMU) + '">' + r.map((t, j) => cell(t, i === 0, j)).join("") + "</a:tr>").join("") + "</a:tbl></a:graphicData></a:graphic></p:graphicFrame>";
}
const addToTree = (xml, frag) => xml.replace(/<\/p:spTree>/, frag + "</p:spTree>");

// ---------- 글 맞추기: 양식 자리는 지키되, 글이 길면 크기를 줄이고 아래 칸을 밀어 내려 절대 겹치지 않게 ----------
// 글자 폭 어림(em): 한글·한자 1.0 · 영문 대문자 .64 · 소문자·숫자 .54 · 공백 .28 · 기호 .36
function textW(t, pt) { let w = 0; for (const ch of String(t || "")) { const c = ch.codePointAt(0); w += c >= 0x1100 && c <= 0xffdc ? 1 : /[A-Z]/.test(ch) ? 0.64 : /[a-z0-9]/.test(ch) ? 0.54 : ch === " " ? 0.28 : 0.36; } return w * pt; }
// 단어 단위(keep-all)로 줄 수 세기
function lineCount(t, pt, widthIn) {
  const W = widthIn * 72; let n = 0;
  for (const para of String(t || "").split(/\n/)) {
    if (!para.trim()) { n += 1; continue; }
    let cur = 0, lines = 1;
    for (const word of para.split(/(\s+)/)) { const w = textW(word, pt); if (cur + w > W && cur > 0 && word.trim()) { lines++; cur = textW(word.replace(/^\s+/, ""), pt); while (cur > W) { lines++; cur -= W; } } else cur += w; }
    n += lines;
  }
  return n;
}
const IN = (pt) => pt / 72;
// 너무 길면 마지막에 '…' — 겹치는 것보다 낫다
function clampLines(t, pt, widthIn, maxLines) {
  if (lineCount(t, pt, widthIn) <= maxLines) return t;
  let s = String(t || ""); while (s.length > 4 && lineCount(s + "…", pt, widthIn) > maxLines) s = s.slice(0, Math.max(4, s.length - Math.max(1, Math.ceil(s.length * 0.04))));
  return s.replace(/[\s,.·]+$/, "") + "…";
}
// 표지: 제목은 한 줄이 되도록 32→24pt, 그래도 길면 두 줄(26pt) + 아래 글을 그만큼 내린다
function fitCover(sd) {
  const W = 10, LH = 1.15; let size = 32;
  for (const z of [32, 30, 28, 26, 24]) { size = z; if (lineCount(sd.title, z, W) <= 1) break; }
  let lines = lineCount(sd.title, size, W);
  if (lines > 1) { size = 26; lines = Math.min(2, lineCount(sd.title, 26, W)); sd.title = clampLines(sd.title, 26, W, 2); }
  const h = IN(size) * LH * lines, top = 3.46 - (lines > 1 ? IN(size) * LH * 0.5 : 0);
  const after = top + h + 0.14;
  sd.L = { tSize: size, tTop: top, evTop: top - 0.43, subTop: Math.max(4.16, after), dateTop: Math.max(4.42, after + 0.26) };
}
// 본문: 프로그램명(pr) → 설명(ds) → 그림·표 칸(area)을 차례로 쌓는다
function fitContent(sd) {
  const X = 0.48, PW = 10.7, DW = 10.72, BOTTOM = 6.39, hasArea = !!((sd.table && sd.table.rows.length > 1) || (sd.images || []).length);
  const minArea = sd.table && sd.table.rows.length > 1 ? Math.min(3.6, 0.36 * sd.table.rows.length + 0.2) : (sd.images || []).length ? 2.3 : 0;
  let hd = 20; while (hd > 14 && lineCount(sd.heading, hd, 8.24) > 1) hd -= 1;
  let pr = 20, prText = sd.program || "";
  while (pr > 17 && lineCount(prText, pr, PW) > 1) pr -= 1;
  if (lineCount(prText, pr, PW) > 2) prText = clampLines(prText, pr, PW, 2);
  const prL = prText ? lineCount(prText, pr, PW) : 0, prTop = 1.12, prH = prL ? IN(pr) * 1.25 * prL : 0;
  const dsTop = prTop + prH + (prL ? 0.16 : 0);
  let ds = 13, dsText = sd.desc || "";
  const room = (BOTTOM - (hasArea ? minArea + 0.22 : 0)) - dsTop;
  while (ds > 10.5 && IN(ds) * 1.4 * lineCount(dsText, ds, DW) > room) ds -= 0.5;
  const maxL = Math.max(1, Math.floor(room / (IN(ds) * 1.4)));
  if (lineCount(dsText, ds, DW) > maxL) dsText = clampLines(dsText, ds, DW, maxL);
  const dsH = dsText ? IN(ds) * 1.4 * lineCount(dsText, ds, DW) : 0;
  const areaTop = Math.max(dsText || prL ? dsTop + dsH + 0.24 : 1.3, dsText || prL ? 0 : 1.3);
  sd.program = prText; sd.desc = dsText;
  sd.L = { hd, pr, prTop, ds, dsTop, area: { x: X, y: areaTop, w: 12.37, h: Math.max(1.2, BOTTOM - areaTop) } };
}

// 덱 페이지 → 양식 슬라이드 목록 (PPTX와 미리보기 · PDF가 같은 목록을 쓴다)
function slidesFor(pages, o) {
  const kk = o.kk || ((k) => k), S = [], num = { i: 0 }, H2 = (t) => String(++num.i).padStart(2, "0") + "  [ " + t + " ]";
  const T = (rows, colW) => ({ rows: rows.map((r) => r.map((x) => clean(x))), colW });
  const allCuts = []; const seen = new Set(); for (const p of pages) for (const c of p.cuts || []) if (!seen.has(c.n)) { seen.add(c.n); allCuts.push(c); }
  const pics = allCuts.filter((c) => c.file || c.img); let ui = 0;
  const nextPic = () => (pics.length ? pics[ui++ % pics.length] : null);
  S.push({ kind: "cover", event: "[ " + (o.project || "") + " ]", title: pages[0].title || "", sub: String(o.subtitle || "PROJECT PROPOSAL").toUpperCase(), date: new Date().getFullYear() + ". " + String(new Date().getMonth() + 1).padStart(2, "0") });
  // 콘티: 같은 제목의 콘티 페이지를 한데 모아 표(최대 6줄씩) + 장면마다 Preview
  const contiGroups = []; for (const p of pages) if (p.t === "conti") { const g = contiGroups[contiGroups.length - 1]; if (g && g.title === p.title) g.cuts.push(...p.cuts); else contiGroups.push({ title: p.title, cuts: p.cuts.slice() }); }
  let contiDone = false, sbNo = 0;
  for (const p of pages) {
    if (["cover", "end", "image", "divider"].includes(p.t)) continue;
    if (p.t === "toc") { S.push({ kind: "content", heading: "목차", program: "", desc: p.rows.map((r, i) => String(i + 1).padStart(2, "0") + "   " + r.title).join("\n") }); continue; }
    if (p.t === "overview") { S.push({ kind: "content", heading: H2(p.title), program: p.lead || "", desc: p.body || "", table: T([["항목", "내용"]].concat(p.facts), [2.4, 9.97]) }); continue; }
    if (p.t === "statement") { const im = []; const n = p.sec === "concept" && pics.length > 3 ? 3 : 1; for (let k = 0; k < n; k++) { const c = nextPic(); if (c) im.push(c); } S.push({ kind: "content", heading: H2(p.title), program: p.lead, desc: [p.body.split(/\n+/).join(" ")].concat((p.points || []).map((t) => "· " + t)).filter(Boolean).join("\n"), images: im }); continue; }
    if (p.t === "table") { const keys = Object.keys(p.rows[0] || {}); S.push({ kind: "content", heading: H2(p.title), program: "", desc: "", table: T([keys.map(kk)].concat(p.rows.slice(0, 9).map((r) => keys.map((k) => r[k])))) }); continue; }
    if (p.t === "timeline") { S.push({ kind: "content", heading: H2(p.title), program: "", desc: "", table: T([["시점", "내용"]].concat(p.rows.slice(0, 9).map((r) => [r.when, r.what])), [2.4, 9.97]) }); continue; }
    if (p.t === "budget") { const keys = Object.keys(p.rows[0] || {}); S.push({ kind: "content", heading: H2(p.title), program: p.total ? "총 " + p.total.toLocaleString("ko-KR") + "원 (VAT 별도)" : "", desc: "", table: T([keys.map(kk)].concat(p.rows.slice(0, 9).map((r) => keys.map((k) => r[k])))) }); continue; }
    if (p.t === "items") { S.push({ kind: "content", heading: H2(p.title), program: p.sub || "", desc: "", table: T([["구분", "제작물", "화면", "길이", "방식", "중요도"]].concat(p.rows.map((x) => [x.category, x.name, x.screen, x.duration, x.method, x.priority])), [2.0, 2.9, 2.5, 1.7, 2.17, 1.1]) }); continue; }
    if (p.t === "questions") { S.push({ kind: "content", heading: H2(p.title), program: "", desc: p.rows.map((q, i) => (i + 1) + ". " + q).join("\n") }); continue; }
    if (p.t === "flow") { if (!sbNo) sbNo = ++num.i; S.push({ kind: "content", heading: String(sbNo).padStart(2, "0") + "  [ 스토리보드 ]", program: p.sub || "", desc: "", images: p.cuts }); continue; }
    if (p.t === "conti" && !contiDone) { contiDone = true; if (!sbNo) sbNo = ++num.i;
      for (const g of contiGroups) for (let k = 0; k < g.cuts.length; k += 6) { const part = g.cuts.slice(k, k + 6);
        S.push({ kind: "content", heading: String(sbNo).padStart(2, "0") + "  [ " + (g.title || "콘티") + " ]", program: "장면 " + String(part[0].n).padStart(2, "0") + (part.length > 1 ? "–" + String(part[part.length - 1].n).padStart(2, "0") : ""), desc: "", table: T([["장면", "내용", "연출 · 카메라", "시간"]].concat(part.map((c) => [String(c.n).padStart(2, "0") + ". " + c.title, c.desc, c.camera, c.sec ? c.sec + "초" : ""])), [2.6, 6.0, 2.77, 1.0]) });
        for (const c of part) S.push({ kind: "preview", title: c.n + ". " + c.title, img: c, notes: [c.sec ? "길이: " + c.sec + "초" : "", c.desc ? "설명: " + c.desc : "", c.camera ? "카메라: " + c.camera : "", c.sound ? "소리: " + c.sound : ""].filter(Boolean).join("\n") }); }
    }
  }
  S.push({ kind: "end" });
  for (const sd of S) { if (sd.kind === "cover") fitCover(sd); else if (sd.kind === "content") fitContent(sd); }
  return S;
}

async function renderTemplatePptx(pages, o, templatePath, out) {
  const JSZip = require("jszip");
  const zip = await JSZip.loadAsync(fs.readFileSync(templatePath));
  const rd = (p) => zip.file(p).async("string");
  const base = { s: [], r: [], n: [], nr: [] };
  for (let i = 1; i <= 4; i++) { base.s[i] = await rd("ppt/slides/slide" + i + ".xml"); base.r[i] = await rd("ppt/slides/_rels/slide" + i + ".xml.rels"); const nf = /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(base.r[i]); base.n[i] = nf ? await rd("ppt/notesSlides/" + nf[1]) : ""; base.nr[i] = nf ? await rd("ppt/notesSlides/_rels/" + nf[1] + ".rels") : ""; }
  const pres = await rd("ppt/presentation.xml"), presRels = await rd("ppt/_rels/presentation.xml.rels");
  let ct = await rd("[Content_Types].xml");
  const W = 13.333, H = 7.5;
  const media = []; let mi = 0;
  const out_ = [];
  const relsOf = (i, extra) => base.r[i].replace(/<Relationship[^>]*Target="\.\.\/media\/[^"]*"\/>/g, "").replace(/<Relationship[^>]*notesSlide[^>]*\/>/, "").replace("</Relationships>", (extra || []).join("") + "</Relationships>");
  const addImg = (file, rels, k) => { const buf = fs.readFileSync(file), sz = imgSize(buf), name = "hfplan" + ++mi + "." + sz.ext; media.push({ name, buf }); const rId = "rIdP" + k; rels.push('<Relationship Id="' + rId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/' + name + '"/>'); return { rId, w: sz.w, h: sz.h }; };
  const contain = (im, x, y, w, h) => { const r = Math.min(w / im.w, h / im.h), pw = im.w * r, ph = im.h * r; return [x + (w - pw) / 2, y + (h - ph) / 2, pw, ph]; };
  for (const sd of slidesFor(pages, o)) {
    if (sd.kind === "cover") { const L = sd.L || {}; let xml = base.s[1]; xml = setTextAt(xml, 3.33, 3.03, sd.event, { y: L.evTop }); xml = setTextAt(xml, 1.67, 3.46, sd.title, { y: L.tTop, sz: L.tSize, h: IN(L.tSize || 32) * 1.2 * 2 }); xml = setTextAt(xml, 3.48, 4.16, sd.sub, { y: L.subTop }); xml = setTextAt(xml, 3.48, 4.40, sd.date, { y: L.dateTop }); out_.push({ xml, rels: relsOf(1), notes: "" }); continue; }
    if (sd.kind === "end") { out_.push({ xml: base.s[4], rels: base.r[4].replace(/<Relationship[^>]*notesSlide[^>]*\/>/, ""), notes: "" }); continue; }
    if (sd.kind === "preview") { let xml = setTextAt(base.s[3], 0.48, 0.83, sd.title); const rels = []; const f = sd.img && sd.img.file; if (f && fs.existsSync(f)) { const im = addImg(f, rels, 1); const [x, y, w, h] = contain(im, 0, 0, W, H); xml = xml.replace(/(<p:spTree>[\s\S]*?<\/p:grpSpPr>)/, "$1" + picXml(im.rId, x, y, w, h, "장면 화면")); } out_.push({ xml, rels: relsOf(3, rels), notes: sd.notes }); continue; }
    let xml = dropPictures(base.s[2]); const rels = [];
    const L = sd.L, area = L.area;
    xml = setTextAt(xml, 2.93, 0.30, sd.heading, { sz: L.hd }); xml = setTextAt(xml, 0.48, 1.26, sd.program || "", { y: L.prTop, sz: L.pr, h: Math.max(0.4, L.dsTop - L.prTop) }); xml = setTextAt(xml, 0.48, 1.72, sd.desc || "", { y: L.dsTop, sz: L.ds, h: Math.max(0.4, area.y - L.dsTop - 0.1) });
    let frag = "";
    if (sd.table && sd.table.rows.length > 1) frag += tableXml(sd.table.rows, area.x, area.y, area.w, sd.table.colW);
    const imgs = (sd.images || []).map((c) => c.file).filter((f) => f && fs.existsSync(f)).slice(0, 8);
    if (imgs.length) { const rows = imgs.length > 4 ? 2 : 1, cols = Math.ceil(imgs.length / rows), gap = 0.2, cw = (area.w - gap * (cols - 1)) / cols, ch = (area.h - gap * (rows - 1)) / rows; frag += imgs.map((f, i) => { const im = addImg(f, rels, i), r = Math.floor(i / cols), c = i % cols; const [x, y, w, h] = contain(im, area.x + c * (cw + gap), area.y + r * (ch + gap), cw, ch); return picXml(im.rId, x, y, w, h, "장면 " + (i + 1)); }).join(""); }
    if (frag) xml = addToTree(xml, frag);
    out_.push({ xml, rels: relsOf(2, rels), notes: "" });
  }
  // 원래 슬라이드 · 노트를 지우고 새로 쓴다
  zip.remove("ppt/slides"); zip.remove("ppt/notesSlides");
  for (const f of Object.keys(zip.files)) if (/^ppt\/(slides|notesSlides)\//.test(f)) zip.remove(f);
  ct = ct.replace(/<Override PartName="\/ppt\/(slides|notesSlides)\/[^"]*"[^>]*\/>/g, "");
  if (!/Extension="jpeg"/.test(ct)) ct = ct.replace("<Types", '<Types').replace(/(<Types[^>]*>)/, '$1<Default Extension="jpeg" ContentType="image/jpeg"/>');
  if (!/Extension="png"/.test(ct)) ct = ct.replace(/(<Types[^>]*>)/, '$1<Default Extension="png" ContentType="image/png"/>');
  if (!/Extension="webp"/.test(ct)) ct = ct.replace(/(<Types[^>]*>)/, '$1<Default Extension="webp" ContentType="image/webp"/>');
  let ids = "", prels = presRels.replace(/<Relationship[^>]*Type="[^"]*\/slide"[^>]*\/>/g, "");
  const noteTpl = base.n[3] || base.n[2], noteRel = base.nr[3] || base.nr[2];
  out_.forEach((s, i) => {
    const n = i + 1;
    let rels = s.rels;
    if (noteTpl) {
      const body = s.notes || "";
      const nx = noteTpl.replace(/(<p:sp>(?:(?!<\/p:sp>)[\s\S])*?type="body"[\s\S]*?<p:txBody>[\s\S]*?<a:lstStyle\/>)[\s\S]*?(<\/p:txBody>)/, "$1" + (body ? body.split("\n").map((l) => '<a:p><a:r><a:rPr lang="ko-KR"/><a:t>' + xe(l) + "</a:t></a:r></a:p>").join("") : "<a:p><a:endParaRPr lang=\"ko-KR\"/></a:p>") + "$2");
      zip.file("ppt/notesSlides/notesSlide" + n + ".xml", nx);
      zip.file("ppt/notesSlides/_rels/notesSlide" + n + ".xml.rels", noteRel.replace(/slides\/slide\d+\.xml/, "slides/slide" + n + ".xml"));
      ct = ct.replace("</Types>", '<Override PartName="/ppt/notesSlides/notesSlide' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/></Types>');
      rels = rels.replace("</Relationships>", '<Relationship Id="rIdN1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide' + n + '.xml"/></Relationships>');
    }
    zip.file("ppt/slides/slide" + n + ".xml", s.xml);
    zip.file("ppt/slides/_rels/slide" + n + ".xml.rels", rels);
    ct = ct.replace("</Types>", '<Override PartName="/ppt/slides/slide' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>');
    prels = prels.replace("</Relationships>", '<Relationship Id="rIdS' + n + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + n + '.xml"/></Relationships>');
    ids += '<p:sldId id="' + (255 + n) + '" r:id="rIdS' + n + '"/>';
  });
  for (const m of media) zip.file("ppt/media/" + m.name, m.buf);
  zip.file("ppt/presentation.xml", pres.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/, "<p:sldIdLst>" + ids + "</p:sldIdLst>"));
  zip.file("ppt/_rels/presentation.xml.rels", prels);
  zip.file("[Content_Types].xml", ct);
  // 원래 양식에만 있던 그림(목포 컷 이미지)은 이제 쓰지 않으니 뺀다 — 로고 · 마스터 그림은 그대로
  for (const f of ["image3.jpeg", "image4.jpeg", "image5.jpeg", "image6.jpeg", "image7.jpeg"]) { const used = await Promise.all(Object.keys(zip.files).filter((k) => /\.rels$/.test(k)).map((k) => zip.file(k).async("string"))); if (!used.some((t) => t.includes("media/" + f))) zip.remove("ppt/media/" + f); }
  fs.writeFileSync(out, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  return out;
}
module.exports = { renderTemplatePptx, renderTemplateHtml, slidesFor, setTextAt };

// 미리보기 · PDF — 같은 슬라이드 목록을 양식과 같은 자리 · 크기 · 색으로 (인치 단위 그대로)
function renderTemplateHtml(pages, o) {
  const hx = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const src = (c) => (c && (c.img || "")) || "";
  // 로고: 넣은 이미지 → 적어 둔 회사 이름 → 없으면 빈 자리(화면에서만 '로고 자리' 표시, PDF에는 안 나옴)
  const logo = o.logo ? '<img class="lg" src="' + o.logo + '">' : o.company ? '<div class="lg wm">' + hx(o.company) + "</div>" : '<div class="lg wm ph">로고 자리</div>';
  let n = 0;
  const pn = () => '<div class="pn">' + n + "</div>";
  const tab = (t) => '<div class="tab"><b>' + t + "</b></div>";
  const table = (t) => { const cw = t.colW; return '<table class="tb">' + (cw ? "<colgroup>" + cw.map((w) => '<col style="width:' + w + 'in">').join("") + "</colgroup>" : "") + t.rows.map((r, i) => "<tr>" + r.map((x, j) => (i ? "<td" + (j === 0 ? ' class="k"' : /^[\d,.\s원%]+$/.test(x) && /\d/.test(x) ? ' class="r"' : "") + ">" : "<th>") + hx(x || "—") + (i ? "</td>" : "</th>")).join("") + "</tr>").join("") + "</table>"; };
  const grid = (cuts) => { const im = cuts.filter((c) => src(c)).slice(0, 8); if (!im.length) return ""; const rows = im.length > 4 ? 2 : 1, cols = Math.ceil(im.length / rows); return '<div class="grid" style="grid-template-columns:repeat(' + cols + ',1fr);grid-template-rows:repeat(' + rows + ',1fr)">' + im.map((c) => '<div><img src="' + hx(src(c)) + '"></div>').join("") + "</div>"; };
  const html = slidesFor(pages, o).map((sd) => {
    n++;
    const st = (o2) => ' style="' + Object.entries(o2).map(([k, v]) => k + ":" + v).join(";") + '"';
    if (sd.kind === "cover") { const L = sd.L; return '<section class="pg cover"><div class="ev"' + st({ top: L.evTop + "in" }) + ">" + hx(sd.event) + "</div><h1" + st({ top: L.tTop + "in", "font-size": L.tSize + "pt" }) + ">" + hx(sd.title) + '</h1><div class="sb"' + st({ top: L.subTop + "in" }) + ">" + hx(sd.sub) + '</div><div class="dt"' + st({ top: L.dateTop + "in" }) + ">" + hx(sd.date) + "</div>" + logo + "</section>"; }
    if (sd.kind === "end") return '<section class="pg end"><h2>감사합니다.</h2><div class="ad"><b>Address</b>' + hx(o.address || "").replace(/\n/g, "<br>") + "</div>" + (o.logoBig ? '<img class="lb" src="' + o.logoBig + '">' : o.company ? '<div class="lb wm">' + hx(o.company) + "</div>" : '<div class="lb wm ph">로고 자리</div>') + "</section>";
    if (sd.kind === "preview") return '<section class="pg prev">' + (src(sd.img) ? '<img class="full" src="' + hx(src(sd.img)) + '">' : "") + tab("Preview") + '<div class="pt">' + hx(sd.title) + "</div>" + pn() + "</section>";
    const L = sd.L;
    return '<section class="pg ct">' + tab("Content") + '<div class="hd"' + st({ "font-size": L.hd + "pt" }) + ">" + hx(sd.heading) + '</div><div class="pr"' + st({ top: L.prTop + "in", "font-size": L.pr + "pt" }) + ">" + hx(sd.program || "") + '</div><div class="ds"' + st({ top: L.dsTop + "in", "font-size": L.ds + "pt" }) + ">" + hx(sd.desc || "").replace(/\n/g, "<br>") + '</div><div class="area"' + st({ top: L.area.y + "in", height: L.area.h + "in" }) + ">" + (sd.table && sd.table.rows.length > 1 ? table(sd.table) : "") + grid(sd.images || []) + "</div>" + logo + pn() + "</section>";
  }).join("");
  // 글꼴: 양식 글꼴(프리젠테이션)이 PC에 있으면 그것, 없으면 앱에 들어 있는 Pretendard로 통일 (맑은 고딕으로 섞이지 않게)
  const F6 = '"프리젠테이션 6 SemiBold","Pretendard",sans-serif', F4 = '"프리젠테이션 4 Regular","Pretendard",sans-serif', FB = '"Pretendard",sans-serif';
  const css = (o.fontFace || "") + "@page{size:13.333in 7.5in;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#d9d9d9}body{font-family:" + F6 + ";color:#595959;-webkit-font-smoothing:antialiased;word-break:keep-all}" +
    "@media screen{body{padding:20px;display:flex;flex-direction:column;align-items:center;gap:16px}.pg{box-shadow:0 6px 24px rgba(0,0,0,.15)}}" +
    ".pg{position:relative;width:13.333in;height:7.5in;background:#fff;overflow:hidden;break-after:page;page-break-after:always}" +
    ".lg{position:absolute;left:50%;transform:translateX(-50%);bottom:.22in;height:.13in;opacity:.4}.wm{font-weight:900;font-style:italic;font-size:9pt;color:#7f7f7f;height:auto}.pn{position:absolute;right:.3in;bottom:.18in;font-size:9pt;color:#8c8c8c}.ph{border:1px dashed #c8c8c8;color:#b0b0b0;font-style:normal;font-weight:600;padding:2px 10px;border-radius:4px}@media print{.ph{visibility:hidden}}" +
    ".cover{text-align:center}.cover .ev{position:absolute;left:3.33in;top:3.03in;width:6.67in;font-size:18pt}.cover h1{position:absolute;left:1.67in;top:3.46in;width:10in;margin:0;font-size:32pt;font-weight:700;line-height:1.15;letter-spacing:-.02em;color:#404040}.cover .sb{position:absolute;left:3.48in;top:4.16in;width:6.37in;font-family:'Pretendard',sans-serif;font-weight:800;font-size:10pt;letter-spacing:.14em;color:#3b3838}.cover .dt{position:absolute;left:3.48in;top:4.42in;width:6.37in;font-size:9.5pt}" +
    ".tab{position:absolute;left:0;top:.29in;width:2.68in;height:.4in;background:#404040}.tab b{position:absolute;left:.48in;top:.04in;font-family:" + FB + ";font-size:13pt;color:#fff}" +
    ".ct .hd{position:absolute;left:2.93in;top:.3in;width:8.24in;font-size:20pt;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ct .pr{position:absolute;left:.48in;top:1.12in;width:10.7in;font-size:20pt;line-height:1.25;color:#404040;font-weight:600;letter-spacing:-.01em}.ct .ds{position:absolute;left:.48in;top:1.72in;width:10.72in;font-family:" + F4 + ";font-size:13pt;line-height:1.4;color:#595959}" +
    ".area{position:absolute;left:.48in;top:2.48in;width:12.37in;height:3.91in}.area .tb{margin-top:0}.grid{position:absolute;inset:0;display:grid;gap:.2in}.grid div{display:flex;align-items:center;justify-content:center;min-height:0}.grid img{max-width:100%;max-height:100%;display:block}" +
    ".tb{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11pt}.tb th{text-align:left;font-size:10pt;color:#7f7f7f;font-weight:600;padding:.07in .1in .07in 0;border-bottom:1pt solid #404040}.tb td{padding:.07in .1in .07in 0;border-bottom:.5pt solid #d9d9d9;color:#404040;vertical-align:middle;line-height:1.35}.tb td.k{font-weight:700}.tb td.r{text-align:right}" +
    ".prev .full{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}.prev .pt{position:absolute;left:.48in;top:.83in;font-family:" + FB + ";font-size:16pt;color:#d9d9d9;text-shadow:0 1px 6px rgba(0,0,0,.4)}" +
    ".end h2{position:absolute;left:1.55in;top:2.55in;margin:0;font-size:36pt;font-weight:400;color:#404040}.end .ad{position:absolute;left:1.55in;top:5.95in;width:5.2in;font-size:8pt;line-height:1.7;color:#404040}.end .ad b{display:block;font-size:8.5pt;margin-bottom:.06in}.end .lb{position:absolute;right:1.4in;top:6.0in;height:.42in}";
  return '<!doctype html><html><head><meta charset="utf-8"><style>' + css + "</style></head><body>" + html + "</body></html>";
}
module.exports.renderTemplateHtml = renderTemplateHtml;
