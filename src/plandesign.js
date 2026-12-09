// 기획서 덱 (2026-12 다시 설계) — 프로젝트 내용에 맞춰 페이지를 고르고, 같은 구성으로 HTML(미리보기·PDF)과 PPTX를 만든다.
// 1) buildDeck: 기획안 · 제작 리스트 · 스토리보드(콘티) · 일정 · 예산 · 확인할 것 중 '내용이 있는 것만' 페이지로
// 2) renderHtml / renderPptx: 같은 페이지 목록을 같은 디자인으로 (프리텐다드 · 흰 바탕 · 옅은 회색 카드 · 얇은 선 · 강조색 하나)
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
  for (const p of pages) if (p.t === "statement" && imgs.length && ["concept", "video", "stage"].includes(p.sec)) p.img = imgs[ui++ % imgs.length];
  // 제작 리스트 (영상 제작물)
  if (items.length) { const per = 6; for (let k = 0; k < items.length; k += per) pages.push({ t: "items", label: "Deliverables", title: "제작 리스트", sub: items.length + "건" + (items.length > per ? " · " + (k / per + 1) + "/" + Math.ceil(items.length / per) : ""), rows: items.slice(k, k + per) }); }
  // 스토리보드 — 장면 흐름(한눈에) + 콘티(장면별 화면 · 내용 · 연출 · 시간)
  if (cuts.length) {
    const tot = cuts.reduce((a, c) => a + (Number(c.sec) || 0), 0);
    if (cuts.length >= 4) for (let k = 0; k < cuts.length; k += 8) pages.push({ t: "flow", label: "Storyboard", title: "장면 흐름", sub: cuts.length + "개 장면" + (tot ? " · 약 " + fmtSec(tot) : ""), cuts: cuts.slice(k, k + 8) });
    const groups = []; for (const c of cuts) { const g = groups[groups.length - 1]; if (g && g.name === (c.group || "")) g.cuts.push(c); else groups.push({ name: c.group || "", cuts: [c] }); }
    for (const g of groups) for (let k = 0; k < g.cuts.length; k += 3) { const part = g.cuts.slice(k, k + 3); pages.push({ t: "conti", label: "Storyboard", title: g.name || "콘티", sub: "장면 " + pad(part[0].n) + (part.length > 1 ? "–" + pad(part[part.length - 1].n) : ""), cuts: part }); }
  }
  // 확인할 것
  const qs = (ex.questions || []).map((q) => clean(typeof q === "string" ? q : q.q || q.text || q.question)).filter(Boolean);
  if (qs.length) pages.push({ t: "questions", label: "Open questions", title: "확인할 것", rows: qs.slice(0, 10) });
  pages.push({ t: "end" });
  // 목차 (표지 다음) — 장 제목만
  const seen = new Set(), toc = [];
  pages.forEach((p, i) => { if (!p.title || p.t === "cover" || p.t === "end") return; const sb = p.t === "conti" || p.t === "flow", key = sb ? "스토리보드" : p.title; if (seen.has(key)) return; seen.add(key); toc.push({ title: key, label: sb ? "Storyboard" : p.label, page: i + 2 }); });
  if (toc.length >= 3) pages.splice(1, 0, { t: "toc", label: "Contents", title: "목차", rows: toc });
  pages.forEach((p, i) => (p.no = i + 1));
  return pages;
}

// ---------- 2. HTML ----------
const C = { ink: "#14151a", sub: "#4b4f5a", mute: "#8b8f9a", faint: "#b4b7c0", line: "#e7e8ec", card: "#f5f6f8", acc: "#3b5bff", accBg: "#eef1ff" };
function renderHtml(pages, o) {
  const L = o.orient !== "portrait", W = L ? 297 : 210, H = L ? 167.06 : 297, co = String(o.company || "HYPERSTAGE").toUpperCase(), kk = o.kk || ((k) => k), N = pages.length;
  const z = (l, p) => (L ? l : p);
  const head = (p) => '<header class="hd"><span class="pill">' + hx(p.label || "") + "</span><h2>" + hx(p.title) + "</h2>" + (p.sub ? '<span class="sub">' + hx(p.sub) + "</span>" : "") + "</header>";
  const foot = (p) => "<footer><b>" + hx(co) + "</b><span>" + hx(o.project || "") + "</span><i></i><span>" + pad(p.no) + " / " + pad(N) + "</span></footer>";
  const img = (src, cls) => '<div class="ph ' + (cls || "") + '">' + (src ? '<img src="' + hx(src) + '">' : "") + "</div>";
  const para = (t) => clean(t).split(/\n+/).filter(Boolean).map((x) => "<p>" + hx(x) + "</p>").join("");
  const isN = (v) => /^[\d,.\s원%x×:-]+$/.test(clean(v)) && /\d/.test(String(v));
  const table = (rows, max) => { const keys = Object.keys(rows[0] || {}); return "<table><thead><tr>" + keys.map((k) => "<th>" + hx(kk(k)) + "</th>").join("") + "</tr></thead><tbody>" + rows.slice(0, max).map((r) => "<tr>" + keys.map((k, j) => "<td" + (j === 0 ? ' class="k"' : isN(r[k]) ? ' class="r"' : "") + ">" + hx(clean(r[k]) || "—") + "</td>").join("") + "</tr>").join("") + "</tbody></table>" + (rows.length > max ? '<div class="more">외 ' + (rows.length - max) + "개</div>" : ""); };
  const P = {
    cover: (p) => '<section class="pg cover"><div class="cl"><div class="brand">' + hx(co) + '</div><div class="cm"><span class="pill">Proposal</span><h1>' + hx(p.title) + '</h1><div class="pj">' + hx(o.project || "") + '</div></div><div class="meta"><div><em>날짜</em><b>' + new Date().toLocaleDateString("ko-KR") + "</b></div><div><em>작성</em><b>" + hx(co) + "</b></div></div></div>" + (p.img ? img(p.img.img, "cimg") : '<div class="ph cimg blank"></div>') + "</section>",
    toc: (p) => '<section class="pg">' + head(p) + '<ol class="toc">' + p.rows.map((r, i) => "<li><b>" + pad(i + 1) + "</b><span>" + hx(r.title) + "</span><em>" + hx(r.label || "") + "</em><i>" + pad(r.page) + "</i></li>").join("") + "</ol>" + foot(p) + "</section>",
    overview: (p) => '<section class="pg">' + head(p) + '<div class="ovw">' + (p.lead ? '<div class="ovt"><div class="lead">' + hx(p.lead) + "</div>" + (p.body ? '<div class="body">' + para(p.body) + "</div>" : "") + "</div>" : "") + '<div class="facts">' + p.facts.map(([k, v]) => "<div><em>" + hx(k) + "</em><b>" + hx(v) + "</b></div>").join("") + "</div></div>" + foot(p) + "</section>",
    statement: (p) => '<section class="pg st' + (p.img ? " wimg" : "") + '">' + head(p) + '<div class="stw"><div class="stt"><div class="lead' + (p.sec === "concept" ? " xl" : "") + '">' + hx(p.lead) + "</div>" + (p.body ? '<div class="body">' + para(p.body) + "</div>" : "") +
      (p.points.length ? '<div class="pts">' + p.points.map((t, i) => '<div class="pt"><span>' + pad(i + 1) + "</span><p>" + hx(t) + "</p></div>").join("") + "</div>" : "") + (p.from ? '<div class="src">' + hx(p.from) + " 기획안 기준</div>" : "") + "</div>" + (p.img ? '<figure class="sti">' + img(p.img.img) + "<figcaption>" + pad(p.img.n) + " · " + hx(p.img.title) + "</figcaption></figure>" : "") + "</div>" + foot(p) + "</section>",
    table: (p) => '<section class="pg">' + head(p) + '<div class="card tbl">' + table(p.rows, z(8, 16)) + "</div>" + foot(p) + "</section>",
    timeline: (p) => { const r = p.rows.slice(0, z(6, 9)); return '<section class="pg">' + head(p) + '<div class="tlw"><div class="tl" style="--n:' + r.length + '">' + r.map((x, i) => '<div class="tli' + (i === r.length - 1 ? " last" : "") + '"><i></i><b>' + hx(x.when) + "</b><p>" + hx(x.what) + "</p></div>").join("") + "</div></div>" + foot(p) + "</section>"; },
    budget: (p) => '<section class="pg">' + head(p) + '<div class="bw"><div class="card tbl">' + table(p.rows, z(7, 14)) + '</div><div class="tot"><em>합계</em><b>' + (p.total ? p.total.toLocaleString("ko-KR") + "<small>원</small>" : "확인 필요") + "</b><span>VAT 별도 · 항목별 금액 합</span></div></div>" + foot(p) + "</section>",
    items: (p) => '<section class="pg">' + head(p) + '<div class="its">' + p.rows.map((x) => '<div class="it"><div class="ith"><span class="tag">' + hx(x.category || "기타") + "</span>" + (x.priority ? '<span class="pr p' + (x.priority === "높음" ? 1 : x.priority === "낮음" ? 3 : 2) + '">' + hx(x.priority) + "</span>" : "") + "</div><b>" + hx(x.name) + "</b><p>" + hx(clean(x.content) || clean(x.memo) || "") + "</p><dl>" + [["화면", x.screen], ["길이", x.duration], ["규격", x.spec], ["방식", x.method]].filter(([, v]) => clean(v)).map(([k, v]) => "<dt>" + k + "</dt><dd>" + hx(v) + "</dd>").join("") + "</dl></div>").join("") + "</div>" + foot(p) + "</section>",
    flow: (p) => '<section class="pg">' + head(p) + '<div class="flow">' + p.cuts.map((c) => "<figure>" + img(c.img) + "<figcaption><span>" + pad(c.n) + "</span><b>" + hx(c.title) + "</b>" + (c.sec ? "<em>" + hx(c.sec) + "s</em>" : "") + "</figcaption></figure>").join("") + "</div>" + foot(p) + "</section>",
    conti: (p) => '<section class="pg">' + head(p) + '<div class="conti"><div class="ch"><span>장면</span><span>화면</span><span>내용</span><span>연출 · 카메라</span><span class="r">시간</span></div>' + p.cuts.map((c) => '<div class="cr"><div class="cn">' + pad(c.n) + "</div>" + img(c.img) + '<div class="cd"><b>' + hx(c.title) + "</b><p>" + hx(c.desc) + '</p></div><div class="cc">' + hx(c.camera || "—") + (c.sound ? '<span class="snd">소리 · ' + hx(c.sound) + "</span>" : "") + '</div><div class="cs">' + (c.sec ? hx(c.sec) + "<small>초</small>" : "—") + "</div></div>").join("") + "</div>" + foot(p) + "</section>",
    questions: (p) => '<section class="pg">' + head(p) + '<ol class="qs">' + p.rows.map((q, i) => "<li><span>Q" + (i + 1) + "</span><p>" + hx(q) + "</p></li>").join("") + "</ol>" + foot(p) + "</section>",
    end: () => '<section class="pg end"><div class="brand">' + hx(co) + '</div><div class="ew"><h2>감사합니다</h2><p>' + hx(o.project || "") + '</p></div><div class="tagl">Let\'s make it real</div></section>',
  };
  const css = (o.fontFace || "") + "@page{size:" + W + "mm " + H + "mm;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#e4e5e9}" +
    'body{font-family:"Pretendard","Pretendard Variable","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:' + C.ink + ';-webkit-font-smoothing:antialiased;word-break:keep-all;font-feature-settings:"tnum"}' +
    "@media screen{body{padding:20px;display:flex;flex-direction:column;align-items:center;gap:18px}.pg{box-shadow:0 1px 2px rgba(0,0,0,.06),0 10px 30px rgba(0,0,0,.08)}}" +
    ".pg{position:relative;width:" + W + "mm;height:" + H + "mm;background:#fff;overflow:hidden;break-after:page;page-break-after:always;padding:" + z("12mm 15mm 14mm", "16mm 15mm 18mm") + ";display:flex;flex-direction:column}" +
    ".pill{display:inline-flex;align-items:center;height:5mm;padding:0 2.6mm;border-radius:99px;background:" + C.accBg + ";color:" + C.acc + ";font-size:6.4pt;font-weight:700;letter-spacing:.02em;align-self:flex-start;white-space:nowrap}" +
    ".hd{display:flex;align-items:center;gap:3mm;margin-bottom:" + z("7mm", "9mm") + "}.hd h2{margin:0;font-size:" + z("17", "18") + "pt;font-weight:700;letter-spacing:-.03em}.hd .sub{font-size:8pt;color:" + C.mute + ";font-weight:500;margin-left:auto}" +
    "footer{position:absolute;left:15mm;right:15mm;bottom:" + z("6mm", "8mm") + ";display:flex;gap:3mm;align-items:center;font-size:6.2pt;color:" + C.faint + ";font-weight:500}footer b{color:" + C.mute + ";font-weight:800;letter-spacing:.02em}footer i{flex:1}" +
    ".ph{background:" + C.card + ";border-radius:2mm;overflow:hidden;aspect-ratio:16/9}.ph img{width:100%;height:100%;object-fit:cover;display:block}" +
    ".lead{font-size:" + z("15", "16") + "pt;font-weight:700;line-height:1.45;letter-spacing:-.03em}.lead.xl{font-size:" + z("19", "20") + "pt;line-height:1.38}.body{margin-top:" + z("4.5mm", "6mm") + "}.body p{margin:0 0 2.4mm;font-size:" + z("9.2", "9.8") + "pt;line-height:1.72;color:" + C.sub + "}" +
    ".card{background:#fff;border:.6pt solid " + C.line + ";border-radius:2.4mm}.src{margin-top:auto;padding-top:4mm;font-size:6.6pt;color:" + C.faint + "}" +
    ".cover{flex-direction:" + z("row", "column") + ";gap:10mm;padding:" + z("12mm 12mm 12mm 15mm", "16mm 15mm") + "}.cl{flex:1;display:flex;flex-direction:column;min-width:0}.brand{font-weight:900;font-style:italic;font-size:9pt;letter-spacing:-.01em}" +
    ".cm{flex:1;display:flex;flex-direction:column;justify-content:center;gap:4mm}.cm h1{margin:0;font-size:" + z("26", "32") + "pt;font-weight:800;line-height:1.22;letter-spacing:-.04em}.cm .pj{font-size:10pt;color:" + C.mute + ";font-weight:500}" +
    ".meta{display:flex;gap:10mm;border-top:.6pt solid " + C.line + ";padding-top:4mm}.meta em{display:block;font-style:normal;font-size:6.4pt;color:" + C.mute + ";margin-bottom:1mm}.meta b{font-size:8.5pt;font-weight:600}" +
    ".cimg{" + z("width:52%;aspect-ratio:auto;height:100%;border-radius:3mm;flex:none", "width:100%;aspect-ratio:4/3;border-radius:3mm;order:-1;flex:none") + "}.cimg.blank{background:linear-gradient(135deg,#eef1ff,#f5f6f8 60%)}" +
    ".toc{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:" + z("1fr 1fr", "1fr") + ";gap:0 10mm}.toc li{display:grid;grid-template-columns:11mm 1fr auto 9mm;align-items:center;gap:2mm;padding:" + z("3.4mm", "4.4mm") + " 0;border-bottom:.6pt solid " + C.line + "}" +
    ".toc li b{font-size:9pt;font-weight:700;color:" + C.acc + "}.toc li span{font-size:" + z("11", "12") + "pt;font-weight:600;letter-spacing:-.02em}.toc li em{font-style:normal;font-size:6.6pt;color:" + C.faint + ";font-weight:500}.toc li i{font-style:normal;text-align:right;font-size:8pt;color:" + C.mute + "}" +
    ".ovw{display:grid;grid-template-columns:" + z("1.25fr 1fr", "1fr") + ";gap:" + z("10mm", "8mm") + ";align-items:start}.facts{display:grid;grid-template-columns:1fr 1fr;gap:2.4mm}.facts div{background:" + C.card + ";border-radius:2mm;padding:3.4mm 3.8mm}.facts em{display:block;font-style:normal;font-size:6.6pt;color:" + C.mute + ";font-weight:600;margin-bottom:1.2mm}.facts b{font-size:9.5pt;font-weight:700;letter-spacing:-.01em;line-height:1.4}" +
    ".stw{flex:1;min-height:0;display:grid;grid-template-columns:1fr;gap:9mm}.wimg .stw{grid-template-columns:" + z("1fr 1fr", "1fr") + "}.stt{display:flex;flex-direction:column;min-height:0;max-width:" + z("175mm", "100%") + "}.wimg .body p{font-size:" + z("8.8", "9.6") + "pt}" +
    ".sti{margin:0;display:flex;flex-direction:column;gap:2mm;min-height:0" + z("", ";order:-1") + "}.sti .ph{" + z("flex:1;aspect-ratio:auto;min-height:0", "") + "}.sti figcaption{font-size:6.6pt;color:" + C.mute + "}" +
    ".pts{display:grid;grid-template-columns:" + z("repeat(3,1fr)", "1fr") + ";gap:2.4mm;margin-top:" + z("auto", "8mm") + ";padding-top:5mm}.wimg .pts{grid-template-columns:1fr}.pt{display:flex;gap:2.6mm;align-items:baseline;background:" + C.card + ";border-radius:2mm;padding:3mm 3.4mm}.pt span{font-size:7pt;font-weight:800;color:" + C.acc + "}.pt p{margin:0;font-size:8.6pt;font-weight:600;line-height:1.5}" +
    ".tbl{padding:1mm 5mm 3mm}table{width:100%;border-collapse:collapse;font-size:" + z("8.8", "9.4") + "pt}th{text-align:left;font-size:6.8pt;font-weight:600;color:" + C.mute + ";padding:3mm 3mm 2.4mm 0;border-bottom:.6pt solid " + C.line + "}td{padding:2.6mm 3mm 2.6mm 0;border-bottom:.6pt solid " + C.line + ";color:" + C.sub + ";line-height:1.5;vertical-align:top}tr:last-child td{border-bottom:0}td.k{color:" + C.ink + ";font-weight:600;white-space:nowrap}td.r{text-align:right}.more{font-size:6.8pt;color:" + C.faint + ";padding-top:2mm}" +
    ".tl{display:grid;grid-template-columns:" + z("repeat(var(--n),1fr)", "1fr") + ";gap:" + z("3mm", "0") + ";margin-top:" + z("8mm", "2mm") + "}" +
    (L ? ".tli{position:relative;padding-top:7mm}.tli:before{content:'';position:absolute;top:1.3mm;left:3mm;right:-3mm;height:.8pt;background:" + C.line + "}.tli.last:before{display:none}.tli i{position:absolute;top:0;left:0;width:3mm;height:3mm;border-radius:50%;border:1.2pt solid " + C.acc + ";background:#fff}.tli:first-child i{background:" + C.acc + "}"
      : ".tli{position:relative;padding:0 0 7mm 9mm}.tli:before{content:'';position:absolute;left:1.4mm;top:4mm;bottom:0;width:.8pt;background:" + C.line + "}.tli.last:before{display:none}.tli i{position:absolute;left:0;top:.8mm;width:3mm;height:3mm;border-radius:50%;border:1.2pt solid " + C.acc + ";background:#fff}.tli:first-child i{background:" + C.acc + "}") +
    ".tlw{flex:1;display:flex;align-items:center;padding-bottom:12mm}.tlw .tl{flex:1;margin-top:0}" + ".tli b{display:block;font-size:" + z("16", "14") + "pt;font-weight:700;letter-spacing:-.02em}.tli p{margin:1.6mm 0 0;font-size:8.6pt;line-height:1.55;color:" + C.sub + "}" +
    ".bw{display:grid;grid-template-columns:" + z("1fr 62mm", "1fr") + ";gap:6mm;align-items:start}.tot{background:" + C.card + ";border-radius:2.4mm;padding:5mm}.tot em{display:block;font-style:normal;font-size:7pt;color:" + C.mute + ";font-weight:600}.tot b{display:block;margin:2mm 0 1.6mm;font-size:" + z("18", "20") + "pt;font-weight:800;letter-spacing:-.03em}.tot b small{font-size:9pt;font-weight:600;margin-left:.8mm}.tot span{font-size:6.6pt;color:" + C.faint + "}" +
    ".its{display:grid;grid-template-columns:repeat(" + z(3, 2) + ",1fr);grid-auto-rows:" + z("51mm", "62mm") + ";gap:3mm}.it{border:.6pt solid " + C.line + ";border-radius:2.4mm;padding:3.6mm 4mm;display:flex;flex-direction:column;gap:1.6mm;min-height:0}.ith{display:flex;gap:1.6mm}.tag{font-size:6.2pt;font-weight:700;color:" + C.sub + ";background:" + C.card + ";padding:.6mm 2mm;border-radius:99px}.pr{font-size:6.2pt;font-weight:700;padding:.6mm 2mm;border-radius:99px}.p1{background:#fff1ee;color:#d6492a}.p2{background:" + C.accBg + ";color:" + C.acc + "}.p3{background:" + C.card + ";color:" + C.mute + "}" +
    ".it b{font-size:9.6pt;font-weight:700;letter-spacing:-.02em}.it p{margin:0;font-size:7.6pt;line-height:1.55;color:" + C.sub + ";display:-webkit-box;-webkit-line-clamp:" + z(2, 3) + ";-webkit-box-orient:vertical;overflow:hidden}.it dl{margin:auto 0 0;min-height:" + z("15mm", "15mm") + ";align-content:start;display:grid;grid-template-columns:auto 1fr;gap:.6mm 2.4mm;font-size:6.8pt;padding-top:1.6mm;border-top:.6pt solid " + C.line + "}.it dt{color:" + C.faint + "}.it dd{margin:0;color:" + C.sub + ";white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".flow{display:grid;grid-template-columns:repeat(4,1fr);gap:" + z("4mm 3.4mm", "6mm 3.4mm") + "}.flow figure{margin:0;min-width:0}.flow figcaption{display:flex;align-items:baseline;gap:1.6mm;margin-top:1.8mm}.flow figcaption span{font-size:6.6pt;font-weight:800;color:" + C.acc + "}.flow figcaption b{font-size:8pt;font-weight:600;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.flow figcaption em{font-style:normal;font-size:6.6pt;color:" + C.mute + "}" +
    ".conti{display:flex;flex-direction:column}.ch,.cr{display:grid;grid-template-columns:" + z("10mm 58mm 1fr 52mm 14mm", "9mm 46mm 1fr 30mm 11mm") + ";gap:" + z("5mm", "3.4mm") + ";align-items:start}.ch{font-size:6.6pt;color:" + C.mute + ";font-weight:600;padding-bottom:2mm;border-bottom:.6pt solid " + C.line + "}.ch .r{text-align:right}" +
    ".cr{padding:" + z("3.4mm", "3.8mm") + " 0;border-bottom:.6pt solid " + C.line + "}.cr:last-child{border-bottom:0}.cn{font-size:13pt;font-weight:700;letter-spacing:-.03em;color:" + C.acc + "}.cd b{display:block;font-size:9.6pt;font-weight:700;letter-spacing:-.02em;margin-bottom:1.2mm}.cd p{margin:0;font-size:8.2pt;line-height:1.6;color:" + C.sub + "}" +
    ".cc{font-size:7.8pt;line-height:1.55;color:" + C.sub + "}.snd{display:block;margin-top:1.4mm;color:" + C.mute + "}.cs{font-size:11pt;font-weight:700;text-align:right}.cs small{font-size:7pt;font-weight:500;color:" + C.mute + ";margin-left:.4mm}" +
    ".qs{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:" + z("1fr 1fr", "1fr") + ";gap:2.4mm 5mm}.qs li{display:flex;gap:3mm;align-items:baseline;background:" + C.card + ";border-radius:2mm;padding:3.2mm 3.8mm}.qs span{font-size:7pt;font-weight:800;color:" + C.acc + "}.qs p{margin:0;font-size:8.8pt;line-height:1.55}" +
    ".end{justify-content:space-between}.ew h2{margin:0;font-size:" + z("30", "34") + "pt;font-weight:800;letter-spacing:-.04em}.ew p{margin:2mm 0 0;font-size:10pt;color:" + C.mute + "}.tagl{font-size:7.5pt;color:" + C.faint + ";font-weight:600}";
  return '<!doctype html><html><head><meta charset="utf-8"><style>' + css + "</style></head><body>" + pages.map((p) => (P[p.t] || (() => ""))(p)).join("") + "</body></html>";
}

// ---------- 3. PPTX (같은 페이지 · 같은 디자인, 글자는 모두 고칠 수 있게) ----------
async function renderPptx(pages, o, PPT, out) {
  const p = new PPT(), L = o.orient !== "portrait", F = "Pretendard", co = String(o.company || "HYPERSTAGE").toUpperCase(), kk = o.kk || ((k) => k), N = pages.length;
  if (L) p.layout = "LAYOUT_WIDE"; else { p.defineLayout({ name: "A4P", width: 8.27, height: 11.69 }); p.layout = "A4P"; }
  const W = L ? 13.333 : 8.27, H = L ? 7.5 : 11.69, mx = 0.6, bw = W - mx * 2, top = L ? 0.5 : 0.65, cy = top + 0.75;
  const c = (x) => x.replace("#", "");
  const T = (sl, text, x, y, w, h, op) => sl.addText(text, Object.assign({ x, y, w, h, fontFace: F, margin: 0, color: c(C.ink), valign: "top" }, op || {}));
  const rect = (sl, x, y, w, h, fill, r, line) => sl.addShape(r ? p.ShapeType.roundRect : p.ShapeType.rect, { x, y, w, h, fill: { color: c(fill) }, line: line ? { color: c(line), width: 0.6 } : { type: "none" }, rectRadius: r || 0 });
  const hline = (sl, x, y, w) => sl.addShape(p.ShapeType.line, { x, y, w, h: 0, line: { color: c(C.line), width: 0.6 } });
  const pic = (sl, f, x, y, w, h) => { if (f) sl.addImage({ path: f, x, y, w, h, sizing: { type: "cover", w, h } }); else rect(sl, x, y, w, h, C.card, 0.08); };
  const head = (sl, pg) => { const lw = Math.max(0.62, String(pg.label || "").length * 0.072 + 0.32); rect(sl, mx, top, lw, 0.24, C.accBg, 0.12); T(sl, pg.label || "", mx, top, lw, 0.24, { fontSize: 7.5, bold: true, color: c(C.acc), align: "center", valign: "middle" }); T(sl, pg.title, mx + lw + 0.14, top - 0.08, bw - lw - 2.6, 0.4, { fontSize: 18, bold: true, valign: "middle" }); if (pg.sub) T(sl, pg.sub, W - mx - 2.4, top, 2.4, 0.24, { fontSize: 8.5, color: c(C.mute), align: "right", valign: "middle" }); };
  const foot = (sl, pg) => { T(sl, [{ text: co + "   ", options: { bold: true, color: c(C.mute) } }, { text: o.project || "", options: { color: c(C.faint) } }], mx, H - 0.42, bw - 1, 0.22, { fontSize: 7, valign: "middle" }); T(sl, pad(pg.no) + " / " + pad(N), W - mx - 1, H - 0.42, 1, 0.22, { fontSize: 7, color: c(C.faint), align: "right", valign: "middle" }); };
  const tableRows = (rows, max) => { const keys = Object.keys(rows[0] || {}), b = [{ type: "none" }, { type: "none" }, { type: "solid", color: c(C.line), pt: 0.6 }, { type: "none" }]; return [keys.map((k) => ({ text: kk(k), options: { fontSize: 7.5, color: c(C.mute), border: b } }))].concat(rows.slice(0, max).map((r) => keys.map((k, j) => ({ text: clean(r[k]) || "—", options: { bold: j === 0, color: c(j === 0 ? C.ink : C.sub), border: b } })))); };
  const lbl = (k, v) => [{ text: k + "\n", options: { fontSize: 7.5, color: c(C.mute) } }, { text: v, options: { fontSize: 9.5, bold: true } }];
  for (const pg of pages) {
    const sl = p.addSlide(); sl.background = { color: "FFFFFF" };
    if (pg.t === "cover") {
      if (L) { const iw = W * 0.5; pic(sl, pg.img && pg.img.file, W - iw - 0.45, 0.45, iw, H - 0.9); const tw = W - iw - 0.45 - mx - 0.5;
        T(sl, co, mx, 0.55, tw, 0.3, { fontSize: 10, bold: true, italic: true }); rect(sl, mx, 2.55, 0.95, 0.26, C.accBg, 0.13); T(sl, "Proposal", mx, 2.55, 0.95, 0.26, { fontSize: 8, bold: true, color: c(C.acc), align: "center", valign: "middle" });
        T(sl, pg.title, mx, 2.95, tw, 1.9, { fontSize: 27, bold: true, fit: "shrink" }); T(sl, o.project || "", mx, 4.9, tw, 0.35, { fontSize: 11, color: c(C.mute) });
        hline(sl, mx, H - 1.2, tw); T(sl, lbl("날짜", new Date().toLocaleDateString("ko-KR")), mx, H - 1.05, 1.8, 0.5); T(sl, lbl("작성", co), mx + 2, H - 1.05, 2, 0.5); }
      else { const ih = bw * 0.75; pic(sl, pg.img && pg.img.file, mx, 0.6, bw, ih); T(sl, co, mx, ih + 0.95, 3, 0.3, { fontSize: 10, bold: true, italic: true }); T(sl, pg.title, mx, ih + 1.5, bw, 2.2, { fontSize: 30, bold: true, fit: "shrink" }); T(sl, o.project || "", mx, ih + 3.8, bw, 0.4, { fontSize: 12, color: c(C.mute) }); T(sl, new Date().toLocaleDateString("ko-KR") + "   ·   " + co, mx, H - 1, bw, 0.3, { fontSize: 9, color: c(C.mute) }); }
      continue;
    }
    if (pg.t === "end") { T(sl, co, mx, 0.55, 4, 0.3, { fontSize: 10, bold: true, italic: true }); T(sl, "감사합니다", mx, H / 2 - 0.6, bw, 0.9, { fontSize: 34, bold: true }); T(sl, o.project || "", mx, H / 2 + 0.35, bw, 0.4, { fontSize: 12, color: c(C.mute) }); T(sl, "Let's make it real", mx, H - 0.8, 4, 0.3, { fontSize: 8.5, bold: true, color: c(C.faint) }); continue; }
    head(sl, pg);
    if (pg.t === "toc") { const cols = L ? 2 : 1, cw = (bw - (cols - 1) * 0.5) / cols, rh = L ? 0.5 : 0.62; pg.rows.forEach((r, i) => { const x = mx + (i % cols) * (cw + 0.5), y = cy + Math.floor(i / cols) * rh; T(sl, pad(i + 1), x, y, 0.45, rh, { fontSize: 9.5, bold: true, color: c(C.acc), valign: "middle" }); T(sl, r.title, x + 0.5, y, cw - 1.8, rh, { fontSize: 12, bold: true, valign: "middle" }); T(sl, r.label || "", x + cw - 1.7, y, 1.2, rh, { fontSize: 7, color: c(C.faint), valign: "middle", align: "right" }); T(sl, pad(r.page), x + cw - 0.4, y, 0.4, rh, { fontSize: 8.5, color: c(C.mute), valign: "middle", align: "right" }); hline(sl, x, y + rh, cw); }); }
    else if (pg.t === "overview") { const lw = L ? bw * 0.54 : bw; if (pg.lead) { T(sl, pg.lead, mx, cy, lw, 0.9, { fontSize: 15, bold: true, fit: "shrink" }); if (pg.body) T(sl, pg.body, mx, cy + 1, lw, 2.6, { fontSize: 9.5, color: c(C.sub), lineSpacingMultiple: 1.35, fit: "shrink" }); }
      const fx = L ? mx + lw + 0.45 : mx, fw = L ? bw - lw - 0.45 : bw, fy0 = L || !pg.lead ? cy : cy + 3.8, cw2 = (fw - 0.12) / 2; pg.facts.forEach(([k, v], i) => { const x = fx + (i % 2) * (cw2 + 0.12), y = fy0 + Math.floor(i / 2) * 0.9; rect(sl, x, y, cw2, 0.8, C.card, 0.08); T(sl, k, x + 0.16, y + 0.13, cw2 - 0.3, 0.2, { fontSize: 7, color: c(C.mute), bold: true }); T(sl, v, x + 0.16, y + 0.36, cw2 - 0.3, 0.38, { fontSize: 9.5, bold: true, fit: "shrink" }); }); }
    else if (pg.t === "statement") { const has = !!pg.img, tw = has && L ? (bw - 0.45) / 2 : Math.min(bw, 9.5); let y = cy;
      if (has && !L) { pic(sl, pg.img.file, mx, cy, bw, bw * 9 / 16); y = cy + bw * 9 / 16 + 0.3; }
      T(sl, pg.lead, mx, y, tw, 1.1, { fontSize: pg.sec === "concept" ? 19 : 15, bold: true, fit: "shrink" }); if (pg.body) T(sl, pg.body, mx, y + 1.2, tw, L ? 2.6 : 3, { fontSize: 9.5, color: c(C.sub), lineSpacingMultiple: 1.35, fit: "shrink" });
      if (pg.points.length) { const cols = has || !L ? 1 : 3, ph = 0.5, py = H - 0.75 - (cols === 1 ? pg.points.length * (ph + 0.08) : ph + 0.1), pw2 = (tw - (cols - 1) * 0.12) / cols; pg.points.forEach((t, i) => { const x = mx + (i % cols) * (pw2 + 0.12), yy = py + Math.floor(i / cols) * (ph + 0.08); rect(sl, x, yy, pw2, ph, C.card, 0.08); T(sl, [{ text: pad(i + 1) + "   ", options: { color: c(C.acc), bold: true, fontSize: 7.5 } }, { text: t, options: { bold: true, fontSize: 8.8 } }], x + 0.14, yy, pw2 - 0.28, ph, { valign: "middle", fit: "shrink" }); }); }
      if (has && L) { const ix = mx + tw + 0.45, iw = bw - tw - 0.45, ih = H - cy - 1.0; pic(sl, pg.img.file, ix, cy, iw, ih); T(sl, pad(pg.img.n) + " · " + pg.img.title, ix, cy + ih + 0.06, iw, 0.2, { fontSize: 7, color: c(C.mute) }); } }
    else if (pg.t === "table" || pg.t === "budget") { const tw = pg.t === "budget" && L ? bw - 2.75 : bw; sl.addTable(tableRows(pg.rows, L ? (pg.t === "budget" ? 7 : 8) : 16), { x: mx, y: cy, w: tw, fontFace: F, fontSize: 9, margin: [0.07, 0.1, 0.07, 0], autoPage: false });
      if (pg.t === "budget") { const bx = L ? mx + tw + 0.3 : mx, by = L ? cy : H - 2, bww = L ? 2.45 : bw; rect(sl, bx, by, bww, 1.2, C.card, 0.1); T(sl, "합계", bx + 0.2, by + 0.18, bww - 0.4, 0.2, { fontSize: 7.5, bold: true, color: c(C.mute) }); T(sl, pg.total ? pg.total.toLocaleString("ko-KR") + "원" : "확인 필요", bx + 0.2, by + 0.42, bww - 0.4, 0.42, { fontSize: 18, bold: true, fit: "shrink" }); T(sl, "VAT 별도 · 항목별 금액 합", bx + 0.2, by + 0.88, bww - 0.4, 0.2, { fontSize: 7, color: c(C.faint) }); } }
    else if (pg.t === "timeline") { const r = pg.rows.slice(0, L ? 6 : 9); if (L) { const gw = bw / r.length, y = cy + 0.5; r.forEach((x, i) => { if (i < r.length - 1) sl.addShape(p.ShapeType.line, { x: mx + i * gw + 0.2, y: y + 0.06, w: gw - 0.2, h: 0, line: { color: c(C.line), width: 0.8 } }); sl.addShape(p.ShapeType.ellipse, { x: mx + i * gw, y, w: 0.12, h: 0.12, fill: { color: i ? "FFFFFF" : c(C.acc) }, line: { color: c(C.acc), width: 1.2 } }); T(sl, x.when, mx + i * gw, y + 0.3, gw - 0.15, 0.32, { fontSize: 13, bold: true }); T(sl, x.what, mx + i * gw, y + 0.68, gw - 0.2, 1.4, { fontSize: 9, color: c(C.sub) }); }); }
      else r.forEach((x, i) => { const y = cy + i * 0.85; if (i < r.length - 1) sl.addShape(p.ShapeType.line, { x: mx + 0.06, y: y + 0.2, w: 0, h: 0.75, line: { color: c(C.line), width: 0.8 } }); sl.addShape(p.ShapeType.ellipse, { x: mx, y: y + 0.04, w: 0.12, h: 0.12, fill: { color: i ? "FFFFFF" : c(C.acc) }, line: { color: c(C.acc), width: 1.2 } }); T(sl, x.when, mx + 0.35, y, 3, 0.3, { fontSize: 13, bold: true }); T(sl, x.what, mx + 0.35, y + 0.32, bw - 0.4, 0.4, { fontSize: 9, color: c(C.sub) }); }); }
    else if (pg.t === "items") { const cols = L ? 3 : 2, gap = 0.14, cw = (bw - gap * (cols - 1)) / cols, ch = L ? 2.4 : 2.9;
      pg.rows.forEach((x, i) => { const px = mx + (i % cols) * (cw + gap), py = cy + Math.floor(i / cols) * (ch + gap); rect(sl, px, py, cw, ch, "#ffffff", 0.08, C.line); T(sl, x.category || "기타", px + 0.18, py + 0.18, 1.6, 0.22, { fontSize: 7, bold: true, color: c(C.sub) });
        if (x.priority) T(sl, x.priority, px + cw - 0.9, py + 0.18, 0.72, 0.22, { fontSize: 7, bold: true, color: x.priority === "높음" ? "D6492A" : c(C.acc), align: "right" });
        T(sl, x.name, px + 0.18, py + 0.48, cw - 0.36, 0.34, { fontSize: 10.5, bold: true, fit: "shrink" }); T(sl, clean(x.content) || clean(x.memo) || "", px + 0.18, py + 0.85, cw - 0.36, 0.62, { fontSize: 8, color: c(C.sub), fit: "shrink" });
        const meta = [["화면", x.screen], ["길이", x.duration], ["규격", x.spec], ["방식", x.method]].filter(([, v]) => clean(v)); hline(sl, px + 0.18, py + 1.55, cw - 0.36);
        if (meta.length) T(sl, meta.map(([k, v]) => k + "  " + v).join("\n"), px + 0.18, py + 1.64, cw - 0.36, ch - 1.75, { fontSize: 7.5, color: c(C.sub), fit: "shrink" }); }); }
    else if (pg.t === "flow") { const cols = 4, gap = 0.16, cw = (bw - gap * 3) / cols, ih = cw * 9 / 16, rh = ih + 0.45; pg.cuts.forEach((k, i) => { const x = mx + (i % cols) * (cw + gap), y = cy + Math.floor(i / cols) * (rh + (L ? 0.15 : 0.35)); pic(sl, k.file, x, y, cw, ih); T(sl, [{ text: pad(k.n) + "  ", options: { color: c(C.acc), bold: true, fontSize: 7.5 } }, { text: k.title, options: { bold: true, fontSize: 9 } }], x, y + ih + 0.08, cw - 0.4, 0.26, { fit: "shrink" }); if (k.sec) T(sl, k.sec + "s", x + cw - 0.4, y + ih + 0.08, 0.4, 0.26, { fontSize: 7.5, color: c(C.mute), align: "right" }); }); }
    else if (pg.t === "conti") { const cw = L ? [0.4, 2.3, 0, 2.05, 0.55] : [0.35, 1.8, 0, 1.2, 0.45], gap = L ? 0.2 : 0.13; cw[2] = bw - cw.reduce((a, b) => a + b, 0) - gap * 4; const xs = cw.map((_, i) => mx + cw.slice(0, i).reduce((a, b) => a + b, 0) + gap * i);
      ["장면", "화면", "내용", "연출 · 카메라", "시간"].forEach((t, i) => T(sl, t, xs[i], cy, cw[i], 0.22, { fontSize: 7.5, bold: true, color: c(C.mute), align: i === 4 ? "right" : "left" })); hline(sl, mx, cy + 0.28, bw);
      const ih = cw[1] * 9 / 16, rh = ih + (L ? 0.3 : 0.36); pg.cuts.forEach((k, i) => { const y = cy + 0.42 + i * rh; T(sl, pad(k.n), xs[0], y, cw[0], 0.34, { fontSize: 13, bold: true, color: c(C.acc) }); pic(sl, k.file, xs[1], y, cw[1], ih); T(sl, k.title, xs[2], y, cw[2], 0.3, { fontSize: 10, bold: true }); T(sl, k.desc || "", xs[2], y + 0.34, cw[2], ih - 0.34, { fontSize: 8.5, color: c(C.sub), lineSpacingMultiple: 1.3, fit: "shrink" }); T(sl, (k.camera || "—") + (k.sound ? "\n소리 · " + k.sound : ""), xs[3], y, cw[3], ih, { fontSize: 8, color: c(C.sub), fit: "shrink" }); T(sl, k.sec ? k.sec + "초" : "—", xs[4], y, cw[4], 0.3, { fontSize: 11, bold: true, align: "right" }); if (i < pg.cuts.length - 1) hline(sl, mx, y + ih + rh / 2 - ih / 2 + 0.02, bw); }); }
    else if (pg.t === "questions") { const cols = L ? 2 : 1, gap = 0.16, cw = (bw - gap * (cols - 1)) / cols; pg.rows.forEach((q, i) => { const x = mx + (i % cols) * (cw + gap), y = cy + Math.floor(i / cols) * 0.62; rect(sl, x, y, cw, 0.54, C.card, 0.08); T(sl, [{ text: "Q" + (i + 1) + "   ", options: { color: c(C.acc), bold: true, fontSize: 8 } }, { text: q, options: { fontSize: 9 } }], x + 0.16, y, cw - 0.32, 0.54, { valign: "middle", fit: "shrink" }); }); }
    foot(sl, pg);
  }
  await p.writeFile({ fileName: out });
  return out;
}
module.exports = { buildDeck, renderHtml, renderPptx, EN };
