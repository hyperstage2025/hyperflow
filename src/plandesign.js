// 기획서 덱 (2026-12 다시 설계) — 프로젝트 내용에 맞춰 페이지를 고르고, 같은 구성으로 HTML(미리보기·PDF)과 PPTX를 만든다.
// 1) buildDeck: 기획안 · 제작 리스트 · 스토리보드(콘티) · 일정 · 예산 · 확인할 것 중 '내용이 있는 것만' 페이지로
// 2) renderHtml / renderPptx: 같은 페이지 목록을 같은 디자인으로 — 키노트 발표형 (검은 배경 · 한 장에 한 문장 · 이미지 한 장씩)
const EN = { concept: "Concept", runorder: "Run order", video: "Visual direction", stage: "Stage & LED", schedule: "Schedule", budget: "Budget" };
const hx = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad = (i) => String(i).padStart(2, "0");
const clean = (t) => String(t == null ? "" : t).trim();
const first = (t) => { t = clean(t); const m = /^(.+?[.!?。])(\s|$)/.exec(t); return m ? m[1] : t.length > 90 ? t.slice(0, 88) + "…" : t; };
const after = (t) => clean(clean(t).slice(first(t).length));
const num = (x) => Number(String(x || "").replace(/[^0-9.]/g, "")) || 0;
const empty = (v) => v == null || (Array.isArray(v) ? !v.length : !clean(v) || /^\[?확인 필요\]?$/.test(clean(v)));
function fmtSec(s) { s = Math.round(s); return s >= 60 ? Math.floor(s / 60) + "분" + (s % 60 ? " " + (s % 60) + "초" : "") : s + "초"; }

// ---------- 1. 페이지 고르기 ----------
function buildDeck(doc, ex) {
  ex = ex || {};
  const pages = [], ov = ex.overview || {}, items = (ex.items || []).filter((x) => x && x.name), cuts = (ex.cuts || []).filter((c) => c.img || c.desc || c.title);
  const hero = cuts.find((c) => c.img);
  pages.push({ t: "cover", title: doc.title, img: hero || null });
  // 개요 — 자료에서 읽은 사실만 (없는 칸은 빼고)
  const facts = [["일시", ov.date], ["장소", ov.venue], ["러닝타임", ov.runtime], ["화면", ov.screens], ["해상도", ov.resolution], ["출연", ov.performers]].filter(([, v]) => !empty(v) && !/확인 필요/.test(v));
  const summary = clean(ov.summary);
  if (facts.length || summary) pages.push({ t: "overview", label: "Overview", title: "프로젝트 개요", lead: summary ? first(summary) : "", body: summary ? after(summary) : "", facts });
  // 기획안 항목 (내용 있는 것만)
  for (const x of doc.sections) {
    if (empty(x.v)) continue;
    const base = { label: EN[x.sec] || "", title: x.h, from: x.from, sec: x.sec };
    if (Array.isArray(x.v)) {
      if (x.sec === "schedule") pages.push(Object.assign(base, { t: "timeline", rows: x.v.map((r) => ({ when: clean(r.when || r.time || r.date || Object.values(r)[0]), what: clean(r.what || r.item || r.task || Object.values(r).slice(1).join(" · ")) })) }));
      else if (x.sec === "budget") pages.push(Object.assign(base, { t: "budget", rows: x.v, total: x.v.reduce((a, r) => a + num(r.amount || r.cost || r.price), 0) }));
      else pages.push(Object.assign(base, { t: "table", rows: x.v }));
    } else {
      const txt = clean(x.v);
      pages.push(Object.assign(base, { t: "statement", lead: first(txt), body: after(txt), points: x.sec === "concept" ? (doc.points || []).filter(Boolean).slice(0, 3) : [], img: null }));
    }
  }
  // 문장 페이지에 무드 컷 (있을 때만)
  const imgs = cuts.filter((c) => c.img); let ui = imgs.length > 1 ? 1 : 0;
  // 키노트처럼: 문장 한 장 → 다음 장은 이미지 한 장 (화면 가득)
  for (let i = pages.length - 1; i >= 0; i--) { const p = pages[i]; if (p.t === "statement" && imgs.length && ["concept", "video", "stage"].includes(p.sec)) pages.splice(i + 1, 0, { t: "image", img: imgs[(ui + i) % imgs.length] }); }
  // 제작 리스트 (영상 제작물)
  if (items.length) { const per = 6; for (let k = 0; k < items.length; k += per) pages.push({ t: "items", label: "Deliverables", title: "제작 리스트", sub: items.length + "건" + (items.length > per ? " · " + (k / per + 1) + "/" + Math.ceil(items.length / per) : ""), rows: items.slice(k, k + per) }); }
  // 스토리보드 — 장면 흐름(한눈에) + 콘티(장면별 화면 · 내용 · 연출 · 시간)
  if (cuts.length) {
    pages.push({ t: "divider", label: "Storyboard", title: "스토리보드", img: imgs[0] || null, sub: cuts.length + "개 장면" });
    const tot = cuts.reduce((a, c) => a + (Number(c.sec) || 0), 0);
    if (cuts.length >= 4) for (let k = 0; k < cuts.length; k += 8) pages.push({ t: "flow", label: "Storyboard", title: "장면 흐름", sub: cuts.length + "개 장면" + (tot ? " · 약 " + fmtSec(tot) : ""), cuts: cuts.slice(k, k + 8) });
    const groups = []; for (const c of cuts) { const g = groups[groups.length - 1]; if (g && g.name === (c.group || "")) g.cuts.push(c); else groups.push({ name: c.group || "", cuts: [c] }); }
    const per = ex.orient === "portrait" ? 4 : 2;
    for (const g of groups) for (let k = 0; k < g.cuts.length; k += per) { const part = g.cuts.slice(k, k + per); pages.push({ t: "conti", label: "Storyboard", title: g.name || "콘티", sub: "장면 " + pad(part[0].n) + (part.length > 1 ? "–" + pad(part[part.length - 1].n) : ""), cuts: part }); }
  }
  // 확인할 것
  const qs = (ex.questions || []).map((q) => clean(typeof q === "string" ? q : q.q || q.text || q.question)).filter(Boolean);
  if (qs.length) pages.push({ t: "questions", label: "Open questions", title: "확인할 것", rows: qs.slice(0, 10) });
  pages.push({ t: "end" });
  // 목차 (표지 다음) — 장 제목만
  const seen = new Set(), toc = [];
  pages.forEach((p, i) => { if (!p.title || p.t === "cover" || p.t === "end" || p.t === "image") return; const sb = p.t === "conti" || p.t === "flow" || p.t === "divider", key = sb ? "스토리보드" : p.title; if (seen.has(key)) return; seen.add(key); toc.push({ title: key, label: sb ? "Storyboard" : p.label, page: i + 2 }); });
  if (toc.length >= 3) pages.splice(1, 0, { t: "toc", label: "Contents", title: "목차", rows: toc });
  pages.forEach((p, i) => (p.no = i + 1));
  return pages;
}

// ---------- 2. HTML — 키노트 발표형 (검은 배경 · 한 장에 한 문장 · 이미지는 한 장씩 화면 가득 · 여백) ----------
const C = { bg: "#000000", ink: "#f5f5f7", sub: "#a1a1a6", mute: "#6e6e73", line: "#2c2c2e", card: "#121214", card2: "#1c1c1e", acc: "#2997ff" };
function renderHtml(pages, o) {
  const L = o.orient !== "portrait", W = L ? 297 : 210, H = L ? 167.06 : 297, co = String(o.company || "HYPERSTAGE").toUpperCase(), kk = o.kk || ((k) => k), N = pages.length;
  const z = (l, p) => (L ? l : p);
  const eyebrow = (p) => '<div class="eb">' + hx(p.label || "") + "</div>";
  const pn = (p) => '<div class="pn">' + pad(p.no) + "</div>";
  const img = (src, cls) => '<div class="ph ' + (cls || "") + '">' + (src ? '<img src="' + hx(src) + '">' : "") + "</div>";
  const isN = (v) => /^[\d,.\s원%x×:-]+$/.test(clean(v)) && /\d/.test(String(v));
  const table = (rows, max) => { const keys = Object.keys(rows[0] || {}); return "<table><thead><tr>" + keys.map((k) => "<th>" + hx(kk(k)) + "</th>").join("") + "</tr></thead><tbody>" + rows.slice(0, max).map((r) => "<tr>" + keys.map((k, j) => "<td" + (j === 0 ? ' class="k"' : isN(r[k]) ? ' class="r"' : "") + ">" + hx(clean(r[k]) || "—") + "</td>").join("") + "</tr>").join("") + "</tbody></table>" + (rows.length > max ? '<div class="more">외 ' + (rows.length - max) + "개</div>" : ""); };
  const P = {
    cover: (p) => '<section class="pg cover">' + (p.img ? '<div class="bg">' + img(p.img.img) + '</div><div class="fade"></div>' : "") + '<div class="cw"><div class="eb">' + hx(o.project || "Proposal") + "</div><h1>" + hx(p.title) + '</h1></div><div class="cf"><span>' + hx(co) + "</span><span>" + new Date().toLocaleDateString("ko-KR") + "</span></div></section>",
    toc: (p) => '<section class="pg toc">' + eyebrow(p) + '<ol>' + p.rows.map((r, i) => "<li><b>" + pad(i + 1) + "</b><span>" + hx(r.title) + "</span></li>").join("") + "</ol>" + pn(p) + "</section>",
    overview: (p) => '<section class="pg ov">' + eyebrow(p) + (p.lead ? '<h2 class="big">' + hx(p.lead) + "</h2>" : "<h2 class=\"big\">" + hx(p.title) + "</h2>") + '<div class="stats">' + p.facts.map(([k, v]) => "<div><b>" + hx(v) + "</b><em>" + hx(k) + "</em></div>").join("") + "</div>" + pn(p) + "</section>",
    statement: (p) => '<section class="pg stm">' + eyebrow(p) + '<h2 class="big' + (p.lead.length > 46 ? " lg" : "") + '">' + hx(p.lead) + "</h2>" + (p.body ? '<p class="desc">' + hx(p.body.split(/\n+/).slice(0, 3).join(" ")) + "</p>" : "") +
      (p.points.length ? '<div class="pts">' + p.points.map((t, i) => "<div><b>" + pad(i + 1) + "</b><p>" + hx(t) + "</p></div>").join("") + "</div>" : "") + pn(p) + "</section>",
    image: (p) => '<section class="pg full">' + img(p.img.img) + '<div class="cap"><b>' + pad(p.img.n) + "</b>" + hx(p.img.title) + "</div></section>",
    divider: (p) => '<section class="pg div">' + (p.img ? '<div class="bg">' + img(p.img.img) + '</div><div class="fade2"></div>' : "") + '<div class="dw"><div class="eb">' + hx(p.label) + "</div><h2>" + hx(p.title) + "</h2>" + (p.sub ? "<p>" + hx(p.sub) + "</p>" : "") + "</div></section>",
    table: (p) => '<section class="pg">' + eyebrow(p) + "<h2 class=\"ttl\">" + hx(p.title) + "</h2>" + table(p.rows, z(7, 14)) + pn(p) + "</section>",
    timeline: (p) => { const r = p.rows.slice(0, z(6, 9)); return '<section class="pg">' + eyebrow(p) + "<h2 class=\"ttl\">" + hx(p.title) + '</h2><div class="tlw"><div class="tl" style="--n:' + r.length + '">' + r.map((x, i) => '<div class="tli' + (i === r.length - 1 ? " last" : "") + '"><i></i><b>' + hx(x.when) + "</b><p>" + hx(x.what) + "</p></div>").join("") + "</div></div>" + pn(p) + "</section>"; },
    budget: (p) => '<section class="pg bud">' + eyebrow(p) + '<div class="bw"><div class="tot"><em>총 예산</em><b>' + (p.total ? p.total.toLocaleString("ko-KR") + "<small>원</small>" : "확인 필요") + "</b><span>VAT 별도</span></div><div class=\"bl\">" + p.rows.slice(0, z(7, 12)).map((r) => { const v = Object.values(r).map(clean); const amt = clean(r.amount || r.cost || r.price); const name = clean(r.item || r.name) || v[0]; return "<div><span>" + hx(name) + (r.category && r.item ? "<em>" + hx(r.category) + "</em>" : "") + "</span><b>" + hx(amt || "—") + "</b></div>"; }).join("") + "</div></div>" + pn(p) + "</section>",
    items: (p) => '<section class="pg">' + eyebrow(p) + "<h2 class=\"ttl\">" + hx(p.title) + (p.sub ? "<small>" + hx(p.sub) + "</small>" : "") + '</h2><div class="its">' + p.rows.map((x) => '<div class="it"><em>' + hx(x.category || "") + "</em><b>" + hx(x.name) + "</b><p>" + hx(clean(x.content) || clean(x.memo) || "") + '</p><div class="m">' + [x.duration, x.screen, x.method].filter((v) => clean(v)).map((v) => "<span>" + hx(v) + "</span>").join("") + "</div></div>").join("") + "</div>" + pn(p) + "</section>",
    flow: (p) => '<section class="pg">' + eyebrow(p) + "<h2 class=\"ttl\">" + hx(p.title) + (p.sub ? "<small>" + hx(p.sub) + "</small>" : "") + '</h2><div class="flow">' + p.cuts.map((c) => "<figure>" + img(c.img) + "<figcaption><b>" + pad(c.n) + "</b>" + hx(c.title) + (c.sec ? "<em>" + hx(c.sec) + "s</em>" : "") + "</figcaption></figure>").join("") + "</div>" + pn(p) + "</section>",
    conti: (p) => '<section class="pg">' + eyebrow(p) + "<h2 class=\"ttl\">" + hx(p.title) + "<small>" + hx(p.sub || "") + '</small></h2><div class="conti">' + p.cuts.map((c) => '<div class="cr">' + img(c.img) + '<div class="cd"><div class="cn"><b>' + pad(c.n) + "</b>" + (c.sec ? "<em>" + hx(c.sec) + "초</em>" : "") + "</div><h3>" + hx(c.title) + "</h3><p>" + hx(c.desc) + "</p>" + (c.camera || c.sound ? '<div class="cm">' + (c.camera ? "<span><i>카메라</i>" + hx(c.camera) + "</span>" : "") + (c.sound ? "<span><i>소리</i>" + hx(c.sound) + "</span>" : "") + "</div>" : "") + "</div></div>").join("") + "</div>" + pn(p) + "</section>",
    questions: (p) => '<section class="pg">' + eyebrow(p) + "<h2 class=\"ttl\">" + hx(p.title) + '</h2><ol class="qs">' + p.rows.map((q, i) => "<li><b>" + pad(i + 1) + "</b><p>" + hx(q) + "</p></li>").join("") + "</ol>" + pn(p) + "</section>",
    end: () => '<section class="pg end"><h2>감사합니다.</h2><p>' + hx(co) + "</p></section>",
  };
  const css = (o.fontFace || "") + "@page{size:" + W + "mm " + H + "mm;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#1a1a1c}" +
    'body{font-family:"Pretendard","Pretendard Variable","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:' + C.ink + ';-webkit-font-smoothing:antialiased;word-break:keep-all;font-feature-settings:"tnum"}' +
    "@media screen{body{padding:20px;display:flex;flex-direction:column;align-items:center;gap:16px}}" +
    ".pg{position:relative;width:" + W + "mm;height:" + H + "mm;background:" + C.bg + ";overflow:hidden;break-after:page;page-break-after:always;padding:" + z("16mm 22mm", "22mm 18mm") + ";display:flex;flex-direction:column}" +
    ".eb{font-size:" + z("8.5", "9.5") + "pt;font-weight:600;color:" + C.sub + ";letter-spacing:.01em;margin-bottom:" + z("4mm", "5mm") + "}.pn{position:absolute;right:" + z("22mm", "18mm") + ";bottom:" + z("9mm", "12mm") + ";font-size:7pt;color:" + C.mute + ";font-weight:500}" +
    ".ph{background:" + C.card2 + ";overflow:hidden;aspect-ratio:16/9;border-radius:" + z("2.4mm", "2.4mm") + "}.ph img{width:100%;height:100%;object-fit:cover;display:block}" +
    ".big{margin:0;font-size:" + z("30", "30") + "pt;font-weight:700;line-height:1.22;letter-spacing:-.035em;max-width:" + z("228mm", "100%") + "}.big.lg{font-size:" + z("25", "26") + "pt}" +
    ".ttl{margin:0 0 " + z("9mm", "10mm") + ";font-size:" + z("24", "24") + "pt;font-weight:700;letter-spacing:-.03em;display:flex;align-items:baseline;gap:4mm}.ttl small{font-size:9pt;font-weight:500;color:" + C.mute + ";letter-spacing:0}" +
    // 표지 · 간지
    ".cover,.div{justify-content:flex-end;padding:" + z("16mm 22mm", "22mm 18mm") + "}.bg{position:absolute;inset:0}.bg .ph{width:100%;height:100%;aspect-ratio:auto;border-radius:0}.fade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.15) 0%,rgba(0,0,0,.35) 45%,rgba(0,0,0,.92) 100%)}.fade2{position:absolute;inset:0;background:rgba(0,0,0,.55)}" +
    ".cw{position:relative;margin-bottom:" + z("12mm", "20mm") + "}.cw h1{margin:0;font-size:" + z("44", "46") + "pt;font-weight:800;line-height:1.1;letter-spacing:-.045em;max-width:" + z("230mm", "100%") + "}" +
    ".cf{position:relative;display:flex;justify-content:space-between;font-size:7.5pt;color:" + C.sub + ";font-weight:600;border-top:.5pt solid rgba(255,255,255,.18);padding-top:3.5mm}.cf span:first-child{color:" + C.ink + ";font-weight:800;font-style:italic;letter-spacing:-.01em}" +
    ".div{justify-content:center;align-items:center;text-align:center}.dw{position:relative}.dw .eb{margin-bottom:3mm}.dw h2{margin:0;font-size:" + z("48", "50") + "pt;font-weight:800;letter-spacing:-.045em}.dw p{margin:3mm 0 0;font-size:10pt;color:" + C.sub + "}" +
    // 목차
    ".toc ol{list-style:none;margin:auto 0;padding:0;display:grid;grid-template-columns:" + z("1fr 1fr", "1fr") + ";gap:" + z("5mm 14mm", "7mm") + "}.toc li{display:flex;align-items:baseline;gap:5mm}.toc li b{font-size:" + z("11", "12") + "pt;font-weight:600;color:" + C.mute + ";width:8mm}.toc li span{font-size:" + z("19", "20") + "pt;font-weight:700;letter-spacing:-.03em}" +
    // 문장
    ".stm,.ov{justify-content:center}.desc{margin:" + z("6mm", "7mm") + " 0 0;font-size:" + z("10.5", "11") + "pt;line-height:1.65;color:" + C.sub + ";max-width:" + z("190mm", "100%") + "}" +
    ".pts{display:grid;grid-template-columns:" + z("repeat(3,1fr)", "1fr") + ";gap:" + z("9mm", "6mm") + ";margin-top:" + z("12mm", "14mm") + ";padding-top:6mm;border-top:.5pt solid " + C.line + "}.pts b{font-size:9pt;color:" + C.acc + ";font-weight:700}.pts p{margin:2mm 0 0;font-size:" + z("10.5", "11") + "pt;font-weight:600;line-height:1.5;color:" + C.ink + "}" +
    ".stats{display:grid;grid-template-columns:repeat(" + z(3, 2) + ",1fr);gap:" + z("8mm 10mm", "8mm") + ";margin-top:" + z("12mm", "14mm") + "}.stats div{border-top:.5pt solid " + C.line + ";padding-top:3.5mm}.stats b{display:block;font-size:" + z("15", "15") + "pt;font-weight:700;letter-spacing:-.02em;line-height:1.3}.stats em{display:block;margin-top:1.4mm;font-style:normal;font-size:7.5pt;color:" + C.mute + ";font-weight:500}" +
    // 이미지 한 장
    ".full{padding:0}.full .ph{width:100%;height:100%;aspect-ratio:auto;border-radius:0}.cap{position:absolute;left:" + z("22mm", "18mm") + ";bottom:" + z("9mm", "12mm") + ";font-size:8pt;font-weight:600;color:rgba(255,255,255,.85);text-shadow:0 1px 8px rgba(0,0,0,.6)}.cap b{color:rgba(255,255,255,.55);margin-right:2.5mm;font-weight:600}" +
    // 표
    "table{width:100%;border-collapse:collapse;font-size:" + z("10", "10") + "pt}th{text-align:left;font-size:7.5pt;font-weight:600;color:" + C.mute + ";padding:0 4mm 3mm 0;border-bottom:.5pt solid " + C.line + "}td{padding:3.2mm 4mm 3.2mm 0;border-bottom:.5pt solid " + C.line + ";color:" + C.sub + ";line-height:1.5;vertical-align:top}td.k{color:" + C.ink + ";font-weight:600;white-space:nowrap}td.r{text-align:right;color:" + C.ink + "}.more{font-size:7.5pt;color:" + C.mute + ";padding-top:3mm}" +
    // 타임라인
    ".tlw{flex:1;display:flex;align-items:center;padding-bottom:10mm}.tl{flex:1;display:grid;grid-template-columns:" + z("repeat(var(--n),1fr)", "1fr") + ";gap:" + z("4mm", "0") + "}" +
    (L ? ".tli{position:relative;padding-top:8mm}.tli:before{content:'';position:absolute;top:1.2mm;left:3mm;right:-4mm;height:.6pt;background:" + C.line + "}.tli.last:before{display:none}.tli i{position:absolute;top:0;left:0;width:2.6mm;height:2.6mm;border-radius:50%;background:" + C.mute + "}.tli:first-child i{background:" + C.acc + "}"
      : ".tli{position:relative;padding:0 0 9mm 10mm}.tli:before{content:'';position:absolute;left:1.2mm;top:4mm;bottom:0;width:.6pt;background:" + C.line + "}.tli.last:before{display:none}.tli i{position:absolute;left:0;top:1.4mm;width:2.6mm;height:2.6mm;border-radius:50%;background:" + C.mute + "}.tli:first-child i{background:" + C.acc + "}") +
    ".tli b{display:block;font-size:" + z("17", "16") + "pt;font-weight:700;letter-spacing:-.025em}.tli p{margin:2mm 0 0;font-size:9.5pt;line-height:1.5;color:" + C.sub + "}" +
    // 예산
    ".bud{justify-content:flex-start}.bw{flex:1;display:grid;grid-template-columns:" + z("1fr 1fr", "1fr") + ";gap:" + z("16mm", "12mm") + ";align-items:center}.tot em{display:block;font-style:normal;font-size:9pt;color:" + C.sub + ";font-weight:600}.tot b{display:block;margin:2mm 0;font-size:" + z("40", "40") + "pt;font-weight:800;letter-spacing:-.04em;line-height:1}.tot b small{font-size:14pt;font-weight:600;margin-left:1.4mm}.tot span{font-size:8pt;color:" + C.mute + "}" +
    ".bl div{display:flex;justify-content:space-between;gap:6mm;padding:3mm 0;border-bottom:.5pt solid " + C.line + ";font-size:10pt}.bl div span{color:" + C.sub + "}.bl div span em{font-style:normal;color:" + C.mute + ";font-size:7.5pt;margin-left:2mm}.bl div b{font-weight:600;font-variant-numeric:tabular-nums}" +
    // 제작 리스트
    ".its{display:grid;grid-template-columns:repeat(" + z(3, 2) + ",1fr);gap:" + z("4mm", "4mm") + "}.it{background:" + C.card + ";border-radius:3mm;padding:" + z("5mm", "5mm") + ";display:flex;flex-direction:column;gap:2mm;min-height:" + z("40mm", "52mm") + "}.it em{font-style:normal;font-size:7pt;color:" + C.mute + ";font-weight:600}.it b{font-size:" + z("12.5", "13") + "pt;font-weight:700;letter-spacing:-.02em}.it p{margin:0;font-size:8.5pt;line-height:1.55;color:" + C.sub + "}" +
    ".it .m{margin-top:auto;display:flex;flex-wrap:wrap;gap:1.6mm}.it .m span{font-size:7pt;color:" + C.sub + ";background:" + C.card2 + ";padding:.8mm 2.2mm;border-radius:99px}" +
    // 장면 흐름
    ".flow{display:grid;grid-template-columns:repeat(4,1fr);gap:" + z("6mm 4mm", "8mm 4mm") + "}.flow figure{margin:0;min-width:0}.flow figcaption{margin-top:2.2mm;font-size:8.5pt;font-weight:600;display:flex;gap:2mm;align-items:baseline;white-space:nowrap;overflow:hidden}.flow figcaption b{color:" + C.mute + ";font-weight:600;font-size:7.5pt}.flow figcaption em{margin-left:auto;font-style:normal;color:" + C.mute + ";font-size:7.5pt;font-weight:500}" +
    // 콘티 — 장면마다 큰 화면 + 설명
    ".conti{flex:1;display:flex;flex-direction:column;gap:" + z("7mm", "8mm") + "}.cr{display:grid;grid-template-columns:" + z("96mm 1fr", "80mm 1fr") + ";gap:" + z("9mm", "6mm") + ";align-items:center}" +
    ".cn{display:flex;align-items:baseline;gap:3mm}.cn b{font-size:9pt;color:" + C.acc + ";font-weight:700}.cn em{font-style:normal;font-size:8pt;color:" + C.mute + "}.cd h3{margin:1.4mm 0 1.6mm;font-size:" + z("13", "13") + "pt;font-weight:700;letter-spacing:-.02em}.cd p{margin:0;font-size:" + z("9", "9") + "pt;line-height:1.6;color:" + C.sub + "}" +
    ".cm{display:flex;flex-wrap:wrap;gap:1.6mm 5mm;margin-top:2.4mm;font-size:8pt;color:" + C.sub + "}.cm i{font-style:normal;color:" + C.mute + ";margin-right:1.6mm}" +
    // 확인할 것
    ".qs{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:" + z("1fr 1fr", "1fr") + ";gap:0 12mm}.qs li{display:flex;gap:4mm;align-items:baseline;padding:3.6mm 0;border-bottom:.5pt solid " + C.line + "}.qs b{font-size:8pt;color:" + C.mute + ";font-weight:600}.qs p{margin:0;font-size:10.5pt;line-height:1.5}" +
    ".end{justify-content:center;align-items:center;text-align:center}.end h2{margin:0;font-size:" + z("44", "46") + "pt;font-weight:800;letter-spacing:-.045em}.end p{margin:4mm 0 0;font-size:8.5pt;color:" + C.mute + ";font-weight:800;font-style:italic}";
  return '<!doctype html><html><head><meta charset="utf-8"><style>' + css + "</style></head><body>" + pages.map((p) => (P[p.t] || (() => ""))(p)).join("") + "</body></html>";
}

// ---------- 3. PPTX — 같은 페이지 · 같은 디자인 (글자는 PPT에서 바로 고칠 수 있게) ----------
async function renderPptx(pages, o, PPT, out) {
  const p = new PPT(), L = o.orient !== "portrait", F = "Pretendard", co = String(o.company || "HYPERSTAGE").toUpperCase(), kk = o.kk || ((k) => k);
  if (L) p.layout = "LAYOUT_WIDE"; else { p.defineLayout({ name: "A4P", width: 8.27, height: 11.69 }); p.layout = "A4P"; }
  const W = L ? 13.333 : 8.27, H = L ? 7.5 : 11.69, mx = L ? 1.0 : 0.8, bw = W - mx * 2, top = L ? 0.75 : 1.0;
  const c = (x) => x.replace("#", "");
  const T = (sl, text, x, y, w, h, op) => sl.addText(text, Object.assign({ x, y, w, h, fontFace: F, margin: 0, color: c(C.ink), valign: "top" }, op || {}));
  const rect = (sl, x, y, w, h, fill, r, tr) => sl.addShape(r ? p.ShapeType.roundRect : p.ShapeType.rect, { x, y, w, h, fill: { color: c(fill), transparency: tr || 0 }, line: { type: "none" }, rectRadius: r || 0 });
  const hline = (sl, x, y, w) => sl.addShape(p.ShapeType.line, { x, y, w, h: 0, line: { color: c(C.line), width: 0.5 } });
  const pic = (sl, f, x, y, w, h) => { if (f) sl.addImage({ path: f, x, y, w, h, sizing: { type: "cover", w, h } }); else rect(sl, x, y, w, h, C.card2, 0.08); };
  const eb = (sl, t, y) => T(sl, t || "", mx, y == null ? top : y, bw, 0.25, { fontSize: 9, bold: true, color: c(C.sub) });
  const ttl = (sl, pg) => { eb(sl, pg.label); T(sl, [{ text: pg.title, options: { fontSize: 24, bold: true } }].concat(pg.sub ? [{ text: "    " + pg.sub, options: { fontSize: 9, color: c(C.mute) } }] : []), mx, top + 0.32, bw, 0.5, { valign: "middle" }); };
  const pn = (sl, pg) => T(sl, pad(pg.no), W - mx - 0.6, H - (L ? 0.5 : 0.65), 0.6, 0.2, { fontSize: 7, color: c(C.mute), align: "right" });
  const cy = top + 1.1;
  for (const pg of pages) {
    const sl = p.addSlide(); sl.background = { color: "000000" };
    if (pg.t === "cover" || pg.t === "divider") {
      if (pg.img) { pic(sl, pg.img.file, 0, 0, W, H); rect(sl, 0, 0, W, H, "#000000", 0, pg.t === "cover" ? 45 : 45); if (pg.t === "cover") rect(sl, 0, H * 0.5, W, H * 0.5, "#000000", 0, 20); }
      if (pg.t === "cover") { T(sl, o.project || "Proposal", mx, H - (L ? 3.0 : 3.8), bw, 0.3, { fontSize: 11, bold: true, color: c(C.sub) }); T(sl, pg.title, mx, H - (L ? 2.65 : 3.4), bw * (L ? 0.85 : 1), L ? 1.4 : 1.9, { fontSize: 44, bold: true, fit: "shrink" }); sl.addShape(p.ShapeType.line, { x: mx, y: H - 0.85, w: bw, h: 0, line: { color: "FFFFFF", width: 0.5, transparency: 80 } }); T(sl, co, mx, H - 0.72, 3, 0.25, { fontSize: 8, bold: true, italic: true }); T(sl, new Date().toLocaleDateString("ko-KR"), W - mx - 3, H - 0.72, 3, 0.25, { fontSize: 8, color: c(C.sub), align: "right" }); }
      else { T(sl, pg.label, 0, H / 2 - 0.75, W, 0.3, { fontSize: 10, bold: true, color: c(C.sub), align: "center" }); T(sl, pg.title, 0, H / 2 - 0.4, W, 0.9, { fontSize: 48, bold: true, align: "center" }); if (pg.sub) T(sl, pg.sub, 0, H / 2 + 0.55, W, 0.3, { fontSize: 11, color: c(C.sub), align: "center" }); }
      continue;
    }
    if (pg.t === "end") { T(sl, "감사합니다.", 0, H / 2 - 0.55, W, 0.9, { fontSize: 44, bold: true, align: "center" }); T(sl, co, 0, H / 2 + 0.45, W, 0.3, { fontSize: 9, bold: true, italic: true, color: c(C.mute), align: "center" }); continue; }
    if (pg.t === "image") { pic(sl, pg.img.file, 0, 0, W, H); T(sl, [{ text: pad(pg.img.n) + "   ", options: { color: "BBBBBB" } }, { text: pg.img.title }], mx, H - 0.7, bw, 0.3, { fontSize: 9, bold: true }); continue; }
    if (pg.t === "toc") { eb(sl, pg.label); const cols = L ? 2 : 1, cw = (bw - (cols - 1) * 0.8) / cols, rh = L ? 0.62 : 0.72, rows = Math.ceil(pg.rows.length / cols), y0 = (H - rows * rh) / 2; pg.rows.forEach((r, i) => { const col = L ? Math.floor(i / rows) : 0, row = L ? i % rows : i, x = mx + col * (cw + 0.8), y = y0 + row * rh; T(sl, [{ text: pad(i + 1) + "    ", options: { fontSize: 11, color: c(C.mute) } }, { text: r.title, options: { fontSize: 20, bold: true } }], x, y, cw, rh, { valign: "middle" }); }); pn(sl, pg); continue; }
    if (pg.t === "statement" || pg.t === "overview") {
      eb(sl, pg.label, L ? 1.6 : 2.4); const lead = pg.t === "overview" ? (pg.lead || pg.title) : pg.lead; T(sl, lead, mx, L ? 1.95 : 2.8, L ? bw * 0.82 : bw, L ? 1.6 : 2.2, { fontSize: lead.length > 46 ? 25 : 30, bold: true, fit: "shrink" });
      if (pg.t === "statement") { if (pg.body) T(sl, pg.body.split(/\n+/).slice(0, 3).join(" "), mx, L ? 3.65 : 5.1, L ? bw * 0.68 : bw, L ? 1.0 : 1.6, { fontSize: 11, color: c(C.sub), lineSpacingMultiple: 1.3, fit: "shrink" });
        if (pg.points.length) { const cols = L ? 3 : 1, gw = (bw - (cols - 1) * 0.35) / cols, py = L ? 5.0 : 7.0; hline(sl, mx, py - 0.2, bw); pg.points.forEach((t, i) => { const x = mx + (i % cols) * (gw + 0.35), y = py + Math.floor(i / cols) * 0.95; T(sl, pad(i + 1), x, y, 0.5, 0.25, { fontSize: 9, bold: true, color: c(C.acc) }); T(sl, t, x, y + 0.28, gw, 0.6, { fontSize: 11, bold: true, fit: "shrink" }); }); } }
      else { const cols = L ? 3 : 2, gw = (bw - (cols - 1) * 0.35) / cols; pg.facts.forEach(([k, v], i) => { const x = mx + (i % cols) * (gw + 0.35), y = (L ? 3.9 : 5.4) + Math.floor(i / cols) * 0.95; hline(sl, x, y, gw); T(sl, v, x, y + 0.14, gw, 0.42, { fontSize: 15, bold: true, fit: "shrink" }); T(sl, k, x, y + 0.58, gw, 0.22, { fontSize: 8, color: c(C.mute) }); }); }
      pn(sl, pg); continue;
    }
    ttl(sl, pg);
    if (pg.t === "table") { const keys = Object.keys(pg.rows[0] || {}), b = [{ type: "none" }, { type: "none" }, { type: "solid", color: c(C.line), pt: 0.5 }, { type: "none" }]; sl.addTable([keys.map((k) => ({ text: kk(k), options: { fontSize: 8, color: c(C.mute), border: b } }))].concat(pg.rows.slice(0, L ? 7 : 14).map((r) => keys.map((k, j) => ({ text: clean(r[k]) || "—", options: { bold: j === 0, color: c(j === 0 ? C.ink : C.sub), border: b } })))), { x: mx, y: cy, w: bw, fontFace: F, fontSize: 10, margin: [0.09, 0.12, 0.09, 0], autoPage: false, fill: { color: "000000" } }); }
    else if (pg.t === "timeline") { const r = pg.rows.slice(0, L ? 6 : 9); if (L) { const gw = bw / r.length, y = H / 2 - 0.4; r.forEach((x, i) => { if (i < r.length - 1) sl.addShape(p.ShapeType.line, { x: mx + i * gw + 0.2, y: y + 0.05, w: gw - 0.15, h: 0, line: { color: c(C.line), width: 0.6 } }); sl.addShape(p.ShapeType.ellipse, { x: mx + i * gw, y, w: 0.1, h: 0.1, fill: { color: i ? c(C.mute) : c(C.acc) }, line: { type: "none" } }); T(sl, x.when, mx + i * gw, y + 0.3, gw - 0.15, 0.38, { fontSize: 17, bold: true }); T(sl, x.what, mx + i * gw, y + 0.75, gw - 0.2, 1.2, { fontSize: 9.5, color: c(C.sub) }); }); }
      else r.forEach((x, i) => { const y = cy + 0.3 + i * 0.95; if (i < r.length - 1) sl.addShape(p.ShapeType.line, { x: mx + 0.05, y: y + 0.18, w: 0, h: 0.85, line: { color: c(C.line), width: 0.6 } }); sl.addShape(p.ShapeType.ellipse, { x: mx, y: y + 0.05, w: 0.1, h: 0.1, fill: { color: i ? c(C.mute) : c(C.acc) }, line: { type: "none" } }); T(sl, x.when, mx + 0.4, y, 3, 0.34, { fontSize: 16, bold: true }); T(sl, x.what, mx + 0.4, y + 0.38, bw - 0.4, 0.4, { fontSize: 9.5, color: c(C.sub) }); }); }
    else if (pg.t === "budget") { const lx = mx, half = L ? bw / 2 - 0.4 : bw, ty = L ? H / 2 - 0.8 : cy + 0.2; T(sl, "총 예산", lx, ty, half, 0.3, { fontSize: 9, bold: true, color: c(C.sub) }); T(sl, pg.total ? pg.total.toLocaleString("ko-KR") + "원" : "확인 필요", lx, ty + 0.35, half, 0.8, { fontSize: 40, bold: true, fit: "shrink" }); T(sl, "VAT 별도", lx, ty + 1.2, half, 0.25, { fontSize: 8, color: c(C.mute) });
      const rx = L ? mx + bw / 2 + 0.4 : mx, rw = L ? bw / 2 - 0.4 : bw, rows = pg.rows.slice(0, L ? 7 : 12), ry = L ? H / 2 - rows.length * 0.25 : cy + 2.2; rows.forEach((r, i) => { const y = ry + i * 0.5, name = clean(r.item || r.name) || Object.values(r).map(clean)[0]; T(sl, name, rx, y, rw - 1.8, 0.44, { fontSize: 10, color: c(C.sub), valign: "middle" }); T(sl, clean(r.amount || r.cost || r.price) || "—", rx + rw - 1.8, y, 1.8, 0.44, { fontSize: 10, bold: true, align: "right", valign: "middle" }); hline(sl, rx, y + 0.47, rw); }); }
    else if (pg.t === "items") { const cols = L ? 3 : 2, gap = 0.16, cw = (bw - gap * (cols - 1)) / cols, ch = L ? 2.3 : 2.9; pg.rows.forEach((x, i) => { const px = mx + (i % cols) * (cw + gap), py = cy + Math.floor(i / cols) * (ch + gap); rect(sl, px, py, cw, ch, C.card, 0.12); T(sl, x.category || "", px + 0.22, py + 0.22, cw - 0.44, 0.22, { fontSize: 7.5, bold: true, color: c(C.mute) }); T(sl, x.name, px + 0.22, py + 0.48, cw - 0.44, 0.4, { fontSize: 13, bold: true, fit: "shrink" }); T(sl, clean(x.content) || clean(x.memo) || "", px + 0.22, py + 0.92, cw - 0.44, 0.7, { fontSize: 8.5, color: c(C.sub), fit: "shrink" }); T(sl, [x.duration, x.screen, x.method].filter((v) => clean(v)).join("  ·  "), px + 0.22, py + ch - 0.42, cw - 0.44, 0.25, { fontSize: 7.5, color: c(C.sub), fit: "shrink" }); }); }
    else if (pg.t === "flow") { const cols = 4, gap = 0.18, cw = (bw - gap * 3) / cols, ih = cw * 9 / 16, rh = ih + 0.5; pg.cuts.forEach((k, i) => { const x = mx + (i % cols) * (cw + gap), y = cy + Math.floor(i / cols) * (rh + (L ? 0.15 : 0.4)); pic(sl, k.file, x, y, cw, ih); T(sl, [{ text: pad(k.n) + "  ", options: { color: c(C.mute), fontSize: 8 } }, { text: k.title, options: { bold: true, fontSize: 9 } }], x, y + ih + 0.1, cw - 0.4, 0.26, { fit: "shrink" }); if (k.sec) T(sl, k.sec + "s", x + cw - 0.4, y + ih + 0.1, 0.4, 0.26, { fontSize: 8, color: c(C.mute), align: "right" }); }); }
    else if (pg.t === "conti") { const iw = L ? 3.8 : 3.15, ih = iw * 9 / 16, gap = L ? 0.3 : 0.35, rx = mx + iw + (L ? 0.35 : 0.25), rw = bw - iw - (L ? 0.35 : 0.25); pg.cuts.forEach((k, i) => { const y = cy + i * (ih + gap); pic(sl, k.file, mx, y, iw, ih); T(sl, [{ text: pad(k.n) + "   ", options: { color: c(C.acc), bold: true, fontSize: 9 } }, { text: k.sec ? k.sec + "초" : "", options: { color: c(C.mute), fontSize: 8 } }], rx, y + 0.05, rw, 0.24); T(sl, k.title, rx, y + 0.3, rw, 0.32, { fontSize: 13, bold: true }); T(sl, k.desc || "", rx, y + 0.66, rw, ih - 0.95, { fontSize: 9, color: c(C.sub), lineSpacingMultiple: 1.3, fit: "shrink" }); const meta = [k.camera ? "카메라  " + k.camera : "", k.sound ? "소리  " + k.sound : ""].filter(Boolean).join("     "); if (meta) T(sl, meta, rx, y + ih - 0.26, rw, 0.24, { fontSize: 8, color: c(C.sub), fit: "shrink" }); }); }
    else if (pg.t === "questions") { const cols = L ? 2 : 1, gap = 0.8, cw = (bw - gap * (cols - 1)) / cols; pg.rows.forEach((q, i) => { const x = mx + (i % cols) * (cw + gap), y = cy + Math.floor(i / cols) * 0.6; T(sl, [{ text: pad(i + 1) + "    ", options: { color: c(C.mute), fontSize: 8 } }, { text: q, options: { fontSize: 10.5 } }], x, y, cw, 0.52, { valign: "middle", fit: "shrink" }); hline(sl, x, y + 0.56, cw); }); }
    pn(sl, pg);
  }
  await p.writeFile({ fileName: out });
  return out;
}
module.exports = { buildDeck, renderHtml, renderPptx, EN };
