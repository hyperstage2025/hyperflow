// 기획서 페이퍼 스튜디오 — 같은 기획 내용을 여러 디자인(테마)·폰트·배치로 그려 주고, 글자·로고를 바로 고칠 수 있게 한다.
// 회사 양식(PPT 그대로)은 plantemplate.js가, 나머지 테마는 여기서 HTML(벡터 글자)로 그린다. 글이 넘치면 페이지 안에서 글자를 줄여 겹치지 않게 맞춘다.
"use strict";

const THEMES = [
  { id: "company", name: "회사 양식", desc: "HYPERSTAGE 기획서 양식 그대로", font: "pretendard" },
  { id: "swiss", name: "스위스 그리드", desc: "큰 번호 · 정돈된 격자 · 포인트 색 하나", font: "pretendard", accent: "#2F5BFF", bg: "#ffffff", ink: "#111318", sub: "#6b7080", line: "#e6e8ee" },
  { id: "editorial", name: "에디토리얼", desc: "명조 제목 · 잡지처럼 이미지 중심", font: "notoserif", body: "pretendard", accent: "#B4472C", bg: "#f7f4ee", ink: "#1d1b18", sub: "#6e6a62", line: "#ddd6c8" },
  { id: "stage", name: "스테이지 다크", desc: "공연장 느낌의 어두운 배경 · 빛나는 포인트", font: "suit", accent: "#8C9BFF", bg: "#0d0f1a", ink: "#f2f3fa", sub: "#9aa0b8", line: "#262a3d" },
  { id: "gallery", name: "갤러리", desc: "이미지를 크게 · 글은 캡션처럼 짧게", font: "plexkr", accent: "#111111", bg: "#ffffff", ink: "#111111", sub: "#777777", line: "#eeeeee" },
  { id: "soft", name: "소프트", desc: "부드러운 색면 · 둥근 카드 · 친근한 톤", font: "gothica1", accent: "#E2725B", bg: "#fbf7f3", ink: "#2a2522", sub: "#857a72", line: "#efe5dc" },
];
// 폰트 (모두 무료 OFL) — 인터넷에서 받아 쓰고, 안 되면 앱에 들어 있는 프리텐다드로
const FONTS = {
  pretendard: { name: "프리텐다드", family: '"Pretendard Variable","Pretendard"', css: "" },
  suit: { name: "SUIT", family: '"SUIT Variable","SUIT"', css: "https://cdn.jsdelivr.net/gh/sun-typeface/SUIT@2/fonts/variable/woff2/SUIT-Variable.css" },
  notosans: { name: "본고딕 (Noto Sans KR)", family: '"Noto Sans KR"', css: "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@300;400;500;700;900&display=swap" },
  notoserif: { name: "본명조 (Noto Serif KR)", family: '"Noto Serif KR"', css: "https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@400;600;700;900&display=swap" },
  plexkr: { name: "IBM Plex Sans KR", family: '"IBM Plex Sans KR"', css: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@300;400;500;600;700&display=swap" },
  gothica1: { name: "Gothic A1", family: '"Gothic A1"', css: "https://fonts.googleapis.com/css2?family=Gothic+A1:wght@300;400;600;700;800&display=swap" },
  gowun: { name: "고운바탕", family: '"Gowun Batang"', css: "https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap" },
  nanummj: { name: "나눔명조", family: '"Nanum Myeongjo"', css: "https://fonts.googleapis.com/css2?family=Nanum+Myeongjo:wght@400;700;800&display=swap" },
  blackhan: { name: "검은고딕 (제목용)", family: '"Black Han Sans"', css: "https://fonts.googleapis.com/css2?family=Black+Han+Sans&display=swap" },
};
// 글+이미지 페이지의 배치 베리에이션
const LAYOUTS = { top: "글 위 · 이미지 아래", side: "글 왼쪽 · 이미지 오른쪽", hero: "큰 이미지 위에 글", cards: "이미지 카드 + 캡션", text: "글만 크게" };

const hx = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fam = (k) => (FONTS[k] || FONTS.pretendard).family + ',"Pretendard Variable","Pretendard","Malgun Gothic",sans-serif';

// 한 장(slide)을 편집 가능한 HTML로 — data-e="번호.필드" 로 고친 글을 기억한다
function renderSlides(slides, cfg, o) {
  const E = cfg.edits || {}, L = cfg.layouts || {};
  const tx = (i, f, v, tag, cls) => { const k = i + "." + f, val = E[k] != null ? E[k] : v; return "<" + tag + ' class="' + (cls || "") + '" data-e="' + k + '">' + hx(val).replace(/\n/g, "<br>") + "</" + tag + ">"; };
  const src = (c) => (c && (c.img || "")) || "";
  const logo = cfg.logo ? '<img class="lg" data-logo="1" src="' + hx(cfg.logo) + '" alt="로고">' : '<div class="lg wm" data-logo="1" data-e="logo.text">' + hx(E["logo.text"] || o.company || "HYPERSTAGE") + "</div>";
  let n = 0;
  return slides.map((sd, i) => {
    n++;
    const pn = '<div class="pn">' + String(n).padStart(2, "0") + "</div>";
    if (sd.kind === "cover") return '<section class="pg cover" data-i="' + i + '"><div class="cv-in">' + tx(i, "event", sd.event, "div", "ev") + tx(i, "title", sd.title, "h1", "ttl fit") + tx(i, "sub", sd.sub, "div", "sb") + tx(i, "date", sd.date, "div", "dt") + "</div>" + logo + "</section>";
    if (sd.kind === "end") return '<section class="pg end" data-i="' + i + '"><div class="end-in">' + tx(i, "thanks", "감사합니다.", "h2", "") + tx(i, "addr", o.address || "", "div", "ad") + "</div>" + logo + "</section>";
    if (sd.kind === "preview") return '<section class="pg prev" data-i="' + i + '">' + (src(sd.img) ? '<img class="full" src="' + hx(src(sd.img)) + '" alt="">' : "") + '<div class="pv-cap">' + tx(i, "title", sd.title, "div", "pt") + tx(i, "notes", sd.notes || "", "div", "pnote") + "</div>" + pn + "</section>";
    if (sd.heading === "목차") { // 목차는 큰 번호 목록으로
      const rows = String(sd.desc || "").split(/\n+/).filter(Boolean);
      return '<section class="pg toc" data-i="' + i + '"><header class="hd">' + tx(i, "heading", "목차", "h2", "h") + '</header><ol class="tocl">' + rows.map((t, k) => { const m = /^(\d+)\s+(.*)$/.exec(t.trim()) || [0, String(k + 1).padStart(2, "0"), t]; return '<li><span class="no">' + hx(m[1]) + "</span>" + tx(i, "toc" + k, m[2], "span", "t") + "</li>"; }).join("") + "</ol>" + logo + pn + "</section>";
    }
    const imgs = (sd.images || []).filter((c) => src(c)).slice(0, 6);
    const lay = L[i] || (sd.table ? "text" : imgs.length ? (imgs.length === 1 ? "side" : "top") : "text");
    const head = '<header class="hd">' + tx(i, "heading", String(sd.heading || "").replace(/^\d+\s*\[\s*|\s*\]$/g, ""), "h2", "h fit") + ((sd.heading || "").match(/^\d+/) ? '<span class="no">' + String((sd.heading || "").match(/^\d+/)[0]).padStart(2, "0") + "</span>" : "") + "</header>";
    const lead = sd.program ? tx(i, "program", sd.program, "p", "lead fit") : "";
    const desc = sd.desc ? tx(i, "desc", sd.desc, "div", "desc fit") : "";
    const table = sd.table ? '<div class="tbw fit"><table class="tb">' + sd.table.rows.map((r, ri) => "<tr>" + r.map((x, ci) => (ri ? "<td" + (ci === 0 ? ' class="k"' : "") + ' data-e="' + i + ".t" + ri + "_" + ci + '">' + hx(E[i + ".t" + ri + "_" + ci] != null ? E[i + ".t" + ri + "_" + ci] : x).replace(/\n/g, "<br>") + "</td>" : "<th>" + hx(x) + "</th>")).join("") + "</tr>").join("") + "</table></div>" : "";
    const gal = imgs.length ? '<div class="gal n' + imgs.length + '">' + imgs.map((c) => '<figure><img src="' + hx(src(c)) + '" alt="">' + (lay === "cards" ? "<figcaption>" + hx((c.n ? String(c.n).padStart(2, "0") + " " : "") + (c.title || "")) + "</figcaption>" : "") + "</figure>").join("") + "</div>" : "";
    const body = '<div class="txt">' + lead + desc + table + "</div>";
    return '<section class="pg ct L-' + lay + '" data-i="' + i + '" data-lay="' + lay + '">' + head + '<div class="bd">' + (lay === "hero" && imgs.length ? '<div class="herobg"><img src="' + hx(src(imgs[0])) + '" alt=""></div>' + body : body + (lay === "text" ? "" : gal)) + "</div>" + logo + pn + "</section>";
  }).join("");
}

function themeCss(t, cfg) {
  const T = Object.assign({}, THEMES.find((x) => x.id === t) || THEMES[1]);
  const acc = cfg.accent || T.accent, H = fam(cfg.font || T.font), B = fam(cfg.bodyFont || T.body || cfg.font || T.font);
  const dark = T.id === "stage";
  return `@page{size:13.333in 7.5in;margin:0}*{box-sizing:border-box}
html,body{margin:0;background:${dark ? "#05060c" : "#d8dae0"}}
body{font-family:${B};color:${T.ink};-webkit-font-smoothing:antialiased;word-break:keep-all;overflow-wrap:anywhere}
@media screen{body{padding:24px;display:flex;flex-direction:column;align-items:center;gap:18px}.pg{box-shadow:0 10px 30px rgba(0,0,0,.18)}}
.pg{position:relative;width:13.333in;height:7.5in;background:${T.bg};overflow:hidden;break-after:page;page-break-after:always;display:flex;flex-direction:column;padding:.55in .62in .5in}
.lg{position:absolute;right:.62in;top:.32in;height:.2in;max-width:1.8in;object-fit:contain}.wm{font-family:${H};font-weight:800;font-size:9pt;letter-spacing:.18em;color:${T.sub};height:auto}
.pn{position:absolute;right:.62in;bottom:.3in;font-size:9pt;color:${T.sub};font-variant-numeric:tabular-nums;letter-spacing:.1em}
[data-e]{outline:none;border-radius:4px}
body.editing [data-e]:hover,body.editing [data-logo]:hover{box-shadow:0 0 0 1.5px ${acc}55;cursor:text}
body.editing [data-e]:focus{box-shadow:0 0 0 2px ${acc};background:${acc}10}
body.editing [data-logo]{cursor:pointer}
/* 표지 */
.cover{justify-content:flex-end}
.cover .cv-in{max-width:9.6in;display:flex;flex-direction:column;gap:.16in}
.cover .ev{font-size:13pt;color:${acc};font-weight:600;letter-spacing:.04em}
.cover .ttl{font-family:${H};font-size:44pt;line-height:1.12;font-weight:800;margin:0;letter-spacing:-.02em}
.cover .sb{font-size:12pt;letter-spacing:.28em;color:${T.sub};margin-top:.1in}
.cover .dt{font-size:11pt;color:${T.sub};font-variant-numeric:tabular-nums}
.cover .lg{top:auto;bottom:.5in}
/* 내용 페이지 */
.hd{display:flex;align-items:baseline;gap:.2in;padding-bottom:.16in;border-bottom:1.5pt solid ${T.ink};margin-bottom:.28in;padding-right:2in}
.hd .h{font-family:${H};font-size:24pt;font-weight:750;margin:0;line-height:1.15;letter-spacing:-.01em;order:2}
.hd .no{order:1;font-family:${H};font-size:13pt;font-weight:800;color:${acc};font-variant-numeric:tabular-nums}
.bd{flex:1;min-height:0;display:grid;gap:.32in}
.txt{min-height:0;display:flex;flex-direction:column;gap:.14in;overflow:hidden}
.lead{font-family:${H};font-size:19pt;line-height:1.4;font-weight:650;margin:0;color:${T.ink}}
.desc{font-size:13pt;line-height:1.75;color:${dark ? "#c9cde0" : T.ink};opacity:.9}
.gal{min-height:0;display:grid;gap:.16in}
.gal figure{margin:0;min-height:0;display:flex;flex-direction:column;gap:.06in}
.gal img{width:100%;height:100%;min-height:0;object-fit:cover;border-radius:${T.id === "soft" ? ".16in" : T.id === "gallery" ? "0" : ".06in"};display:block;flex:1}
.gal figcaption{font-size:9.5pt;color:${T.sub};font-weight:600}
.gal.n1{grid-template-columns:1fr}.gal.n2{grid-template-columns:1fr 1fr}.gal.n3{grid-template-columns:repeat(3,1fr)}.gal.n4{grid-template-columns:repeat(2,1fr);grid-template-rows:1fr 1fr}.gal.n5,.gal.n6{grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr}
.L-top .bd{grid-template-rows:auto minmax(0,1fr)}
.L-side .bd{grid-template-columns:minmax(0,4.6fr) minmax(0,6fr)}
.L-cards .bd{grid-template-rows:auto minmax(0,1fr)}.L-cards .gal img{border-radius:.08in}
.L-text .bd{grid-template-columns:1fr}.L-text .lead{font-size:24pt;max-width:10.5in}.L-text .desc{font-size:13.5pt;max-width:11in;columns:${"auto"}}
.L-hero{padding:0}.L-hero .hd{position:relative;z-index:2;margin:.55in .62in .2in;border-color:#fff;color:#fff}.L-hero .hd .h{color:#fff}
.L-hero .bd{position:absolute;inset:0;display:block}.L-hero .herobg{position:absolute;inset:0}.L-hero .herobg img{width:100%;height:100%;object-fit:cover}
.L-hero .herobg::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.78),rgba(0,0,0,.2) 70%)}
.L-hero .txt{position:absolute;left:.62in;bottom:.7in;width:6.4in;z-index:2;color:#fff}.L-hero .lead,.L-hero .desc{color:#fff}
.L-hero .pn,.L-hero .lg{color:#fff;z-index:3}
/* 목차 */
.tocl{list-style:none;margin:.1in 0 0;padding:0;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:min-content;gap:.06in .5in;counter-reset:x}
.tocl li{display:flex;align-items:baseline;gap:.22in;padding:.16in 0;border-bottom:.6pt solid ${T.line}}
.tocl .no{font-family:${H};font-size:20pt;font-weight:800;color:${acc};font-variant-numeric:tabular-nums;width:.6in}
.tocl .t{font-family:${H};font-size:18pt;font-weight:600}
/* 표 */
.tbw{min-height:0;overflow:hidden}
.tb{width:100%;border-collapse:collapse;table-layout:auto;font-size:13pt}
.tb th{text-align:left;font-size:10.5pt;color:${T.sub};font-weight:700;padding:.08in .14in .08in 0;border-bottom:1.2pt solid ${T.ink};letter-spacing:.04em}
.tb td{padding:.1in .14in .1in 0;border-bottom:.6pt solid ${T.line};vertical-align:top;line-height:1.55}
.tb td.k{font-weight:700;white-space:nowrap;color:${T.ink}}
/* 미리보기(콘티 한 장) */
.prev{padding:0;background:#000}.prev .full{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.prev .pv-cap{position:absolute;left:0;right:0;bottom:0;padding:.5in .62in .45in;background:linear-gradient(0deg,rgba(0,0,0,.85),transparent);color:#fff;display:flex;flex-direction:column;gap:.06in}
.prev .pt{font-family:${H};font-size:18pt;font-weight:750}.prev .pnote{font-size:10pt;line-height:1.6;opacity:.85;max-width:9in}.prev .pn{color:#fff}
/* 마지막 */
.end{justify-content:center}.end-in{display:flex;flex-direction:column;gap:.4in}.end h2{font-family:${H};font-size:40pt;font-weight:700;margin:0}.end .ad{font-size:10pt;line-height:1.8;color:${T.sub};max-width:6in}
.end .lg{top:auto;bottom:.5in}
${T.id === "editorial" ? ".hd{border-bottom-width:.6pt}.hd .h{font-weight:700;font-size:26pt}.cover .ttl{font-weight:700;font-size:48pt}.lead{font-weight:600}.cover{justify-content:center;text-align:left}" : ""}
${T.id === "swiss" ? ".hd .no{font-size:34pt;line-height:.9;align-self:flex-start}.hd{border-bottom:0;padding-bottom:0}.cover .ttl{font-size:54pt}.cover::before{content:'';position:absolute;left:.62in;top:.62in;width:.9in;height:.12in;background:" + acc + "}" : ""}
${T.id === "stage" ? ".hd{border-bottom-color:" + acc + "}.cover{background:radial-gradient(ellipse at 70% 30%," + acc + "33,transparent 60%)," + T.bg + "}.cover .ttl{text-shadow:0 0 30px " + acc + "55}.tb th{border-bottom-color:" + acc + "}" : ""}
${T.id === "gallery" ? ".hd{border-bottom:.6pt solid " + T.line + "}.hd .h{font-size:18pt;font-weight:600}.L-top .bd,.L-cards .bd{grid-template-rows:auto minmax(0,1fr)}.lead{font-size:14pt;font-weight:500}.desc{font-size:10.5pt}" : ""}
${T.id === "soft" ? ".pg{padding:.6in .7in}.hd{border-bottom:0;background:" + acc + "14;border-radius:.2in;padding:.18in .28in;padding-right:2.2in}.cover{background:linear-gradient(135deg," + acc + "26," + T.bg + " 60%)}.tb td.k{color:" + acc + "}" : ""}
`;
}
// 글이 칸을 넘치면 그 칸의 글자를 조금씩 줄여 페이지 안에 맞춘다 (겹치거나 잘리지 않게)
const FIT_JS = `<script>(function(){function fitAll(){document.querySelectorAll('.pg').forEach(function(pg){var t=pg.querySelector('.txt')||pg.querySelector('.cv-in');if(!t)return;var k=0;var els=t.querySelectorAll('.fit,.desc,.lead,.tb');while(t.scrollHeight>t.clientHeight+2&&k<24){els.forEach(function(e){var fs=parseFloat(getComputedStyle(e).fontSize);e.style.fontSize=(fs*0.94)+'px'});k++;}})}
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fitAll);window.addEventListener('load',fitAll);setTimeout(fitAll,300);window.__fit=fitAll;})()</script>`;
// 앱 안 미리보기에서만: 글을 눌러 고치고, 로고를 눌러 바꾸고, 바뀐 내용을 앱으로 알린다
const EDIT_JS = `<script>(function(){var on=false;function set(v){on=v;document.body.classList.toggle('editing',v);document.querySelectorAll('[data-e]').forEach(function(e){e.contentEditable=v?'true':'false'})}
window.addEventListener('message',function(ev){var d=ev.data||{};if(d.type==='paper-edit')set(!!d.on);if(d.type==='paper-scroll'){var p=document.querySelector('.pg[data-i="'+d.i+'"]');if(p)p.scrollIntoView({behavior:'smooth',block:'center'})}});
document.addEventListener('focusout',function(e){var t=e.target;if(!on||!t.dataset||!t.dataset.e)return;parent.postMessage({type:'paper-text',key:t.dataset.e,text:t.innerText.trim()},'*');if(window.__fit)window.__fit()});
document.addEventListener('click',function(e){var p=e.target.closest('.pg');if(p)parent.postMessage({type:'paper-page',i:p.dataset.i,lay:p.dataset.lay||''},'*');var l=e.target.closest('[data-logo]');if(on&&l&&!l.dataset.e)parent.postMessage({type:'paper-logo'},'*')});
set(false);})()</script>`;

function renderHtml(slides, cfg, o) {
  cfg = cfg || {};
  const T = THEMES.find((x) => x.id === cfg.theme) || THEMES[1];
  const fonts = [cfg.font || T.font, cfg.bodyFont || T.body].filter(Boolean).map((k) => FONTS[k] && FONTS[k].css).filter(Boolean);
  const head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width">' + fonts.map((u) => '<link rel="stylesheet" href="' + u + '">').join("") + "<style>" + (o.fontFace || "") + themeCss(T.id, cfg) + "</style>";
  return "<!doctype html><html><head>" + head + "</head><body>" + renderSlides(slides, cfg, o) + FIT_JS + (o.editable ? EDIT_JS : "") + "</body></html>";
}

module.exports = { THEMES, FONTS, LAYOUTS, renderHtml };
