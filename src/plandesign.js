// 기획서 페이퍼 디자인 (2026-12 다시 그림) — 프리텐다드 · 에디토리얼 레이아웃 · 가로 16:9 / 세로 A4
// 페이지 종류: 표지(어두운 풀블리드 + 대표 컷) · 목차 · 컨셉(큰 문장 + 2단 + 핵심 카드) · 문장 · 표 · 타임라인 · 예산(합계 블록)
//             · 스토리보드(대표 장면 · 장면 모음) · 끝(어두운)
const EN = { concept: "Concept", runorder: "Run Order", video: "Visual Direction", stage: "Stage & LED", schedule: "Schedule", budget: "Budget" };
const hx = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const first = (t) => { const m = /^(.+?[.!?。])\s/.exec(String(t || "").trim() + " "); return m ? m[1] : String(t || "").trim().slice(0, 90); };
const rest = (t) => String(t || "").trim().replace(first(t), "").trim();
const num = (x) => Number(String(x || "").replace(/[^0-9.]/g, "")) || 0;
const pad = (i) => String(i).padStart(2, "0");

function paperHtml(doc, o) {
  const { orient, company, project, fontFace, kk } = o;
  const L = orient !== "portrait", W = L ? 297 : 210, H = L ? 167.06 : 297;
  const now = new Date(), ds = now.getFullYear() + ". " + pad(now.getMonth() + 1);
  const co = String(company || "HYPERSTAGE").toUpperCase();
  const cuts = (o.cuts || []).filter((c) => c.img || c.desc);
  const per = L ? 6 : 4;
  const secs = doc.sections;
  let pn = 0;
  const run = (en) => { pn++; return '<div class="run"><span class="wm">' + hx(co) + "</span><span>" + hx(project || "") + '</span><span class="sp"></span><span>' + hx(en) + "</span><b>" + pad(pn) + "</b></div>"; };
  const para = (t) => String(t || "").split(/\n+/).map((x) => x.trim()).filter(Boolean).map((x) => "<p>" + hx(x) + "</p>").join("");
  const isNum = (v) => /^[\d,.\s원%x×:-]+$/.test(String(v || "").trim()) && /\d/.test(String(v || ""));
  const table = (v, max) => {
    const keys = Object.keys(v[0]), rows = v.slice(0, max);
    return '<table><thead><tr>' + keys.map((k, j) => '<th' + (j && rows.every((r) => !r[k] || isNum(r[k])) ? ' class="r"' : "") + ">" + hx(kk(k)) + "</th>").join("") + "</tr></thead><tbody>" +
      rows.map((r) => "<tr>" + keys.map((k, j) => "<td" + (j === 0 ? ' class="k"' : isNum(r[k]) ? ' class="r"' : "") + ">" + hx(r[k] == null || r[k] === "" ? "—" : r[k]) + "</td>").join("") + "</tr>").join("") + "</tbody></table>" +
      (v.length > rows.length ? '<div class="more">외 ' + (v.length - rows.length) + "개 항목</div>" : "");
  };
  const side = (i, x) => '<aside class="side"><div class="idx">' + pad(i) + '</div><div class="st"><div class="en">' + hx(EN[x.sec] || "") + "</div><h2>" + hx(x.h) + "</h2>" + (x.from ? '<div class="src">' + hx(x.from) + " 기획안</div>" : "") + "</div></aside>";

  // 표지
  const hero = cuts.find((c) => c.img);
  const cover = '<section class="pg cover dark">' + (hero ? '<div class="bgimg" style="background-image:url(\'' + hx(hero.img) + '\')"></div>' : '<div class="bgglow"></div>') + '<div class="shade"></div>' +
    '<div class="ctop"><span class="wm">' + hx(co) + '</span><span class="sp"></span><span>PROPOSAL</span><span>' + ds + "</span></div>" +
    '<div class="cmid"><div class="eye">' + hx(project || "") + "</div><h1>" + hx(doc.title) + "</h1></div>" +
    '<div class="cmeta"><div><em>Project</em><b>' + hx(project || "—") + "</b></div><div><em>Date</em><b>" + now.toLocaleDateString("ko-KR") + "</b></div><div><em>Prepared by</em><b>" + hx(co) + "</b></div></div></section>";

  // 목차
  const items = secs.map((x, i) => [pad(i + 1), x.h, EN[x.sec] || ""]).concat(cuts.length ? [[pad(secs.length + 1), "스토리보드", "Storyboard"]] : []);
  const toc = '<section class="pg toc">' + run("Contents") + '<div class="tocw"><div class="toch"><h2>Contents</h2><span>목차</span></div><ol>' + items.map((t) => "<li><b>" + t[0] + "</b><span>" + hx(t[1]) + "</span><em>" + hx(t[2]) + "</em></li>").join("") + "</ol></div></section>";

  // 본문 — 문장 페이지에는 스토리보드 컷을 오른쪽 풀블리드 이미지로 (여백을 무드로 채운다)
  const imgs = cuts.filter((c) => c.img); let ui = imgs.length > 1 ? 1 : 0;
  const pages = secs.map((x, i) => {
    const v = x.v, isT = Array.isArray(v) && v.length, txt = isT ? "" : String(v || "").trim();
    let body;
    if (isT && x.sec === "schedule") body = '<div class="tl" style="--n:' + Math.min(v.length, L ? 6 : 9) + '">' + v.slice(0, L ? 6 : 9).map((r) => '<div class="tli"><i></i><b>' + hx(r.when || r.time || r.date || Object.values(r)[0] || "") + "</b><p>" + hx(r.what || r.item || r.task || Object.values(r).slice(1).join(" · ")) + "</p></div>").join("") + "</div>" + (v.length > (L ? 6 : 9) ? '<div class="more">외 ' + (v.length - (L ? 6 : 9)) + "개 일정</div>" : "");
    else if (isT && x.sec === "budget") { const tot = v.reduce((a, r) => a + num(r.amount || r.cost || r.price), 0); body = table(v, L ? 7 : 14) + (tot ? '<div class="tot"><em>Total</em><b>' + tot.toLocaleString("ko-KR") + "<small>원</small></b></div>" : '<div class="tot q"><em>Total</em><b>확인 필요</b></div>'); }
    else if (isT) body = table(v, L ? 8 : 16);
    else if (!txt) body = '<div class="lead q">확인 필요 — 이 항목은 아직 정해지지 않았어요.</div>';
    else if (x.sec === "concept") body = '<div class="lead xl">' + hx(first(txt)) + "</div>" + (rest(txt) ? '<div class="cols">' + para(rest(txt)) + "</div>" : "") + (doc.points && doc.points.length ? '<div class="pts">' + doc.points.slice(0, 3).map((p0, k) => '<div class="pt"><em>' + pad(k + 1) + "</em><p>" + hx(p0) + "</p></div>").join("") + "</div>" : "");
    else body = '<div class="lead">' + hx(first(txt)) + "</div>" + (rest(txt) ? '<div class="cols">' + para(rest(txt)) + "</div>" : "");
    const pic = !isT && txt && imgs.length && ["concept", "video", "stage"].includes(x.sec) ? imgs[ui++ % imgs.length] : null;
    return '<section class="pg sec' + (pic ? " pic" : "") + '">' + (pic ? '<div class="pimg"><img src="' + hx(pic.img) + '"><span>' + pad(pic.n) + " · " + hx(pic.title) + "</span></div>" : "") + run(EN[x.sec] || x.h) + '<div class="grid2">' + side(i + 1, x) + '<div class="main' + (isT && x.sec === "schedule" ? " mid" : "") + '">' + body + "</div></div></section>";
  }).join("");

  // 스토리보드
  let sb = "";
  if (cuts.length) {
    const c0 = cuts[0];
    sb += '<section class="pg sbh">' + run("Storyboard") + '<div class="hero"><div class="hi">' + (c0.img ? '<img src="' + hx(c0.img) + '">' : "") + '</div><div class="ht"><div class="idx">' + pad(c0.n) + '</div><div class="en">Key Scene</div><h2>' + hx(c0.title) + "</h2><p>" + hx(c0.desc) + "</p>" + (c0.sec ? '<span class="chip">' + hx(c0.sec) + "초</span>" : "") + "</div></div></section>";
    const others = cuts.slice(1);
    for (let k = 0; k < others.length; k += per) {
      sb += '<section class="pg sbg">' + run("Storyboard") + '<div class="sgh"><h2>Storyboard</h2><span>장면 ' + (k + 2) + "–" + Math.min(others.length + 1, k + per + 1) + " / " + cuts.length + '</span></div><div class="grid">' +
        others.slice(k, k + per).map((c) => '<figure><div class="fi">' + (c.img ? '<img src="' + hx(c.img) + '">' : "") + "<span>" + pad(c.n) + "</span></div><figcaption><b>" + hx(c.title) + "</b>" + (c.sec ? "<em>" + hx(c.sec) + "s</em>" : "") + "<p>" + hx(c.desc) + "</p></figcaption></figure>").join("") + "</div></section>";
    }
  }
  const end = '<section class="pg end dark"><div class="bgglow"></div><div class="ew"><h2>Thank you.</h2><p>감사합니다</p></div><div class="cmeta"><div><em>Prepared by</em><b>' + hx(co) + "</b></div><div><em>Project</em><b>" + hx(project || "—") + '</b></div><div class="tag">Let\'s make it real</div></div></section>';

  // 크기 (가로 · 세로)
  const z = (l, p) => (L ? l : p);
  const css = (fontFace || "") +
    "@page{size:" + W + "mm " + H + "mm;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#dcdde1}" +
    'body{font-family:"Pretendard","Pretendard Variable","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#111114;-webkit-font-smoothing:antialiased;font-feature-settings:"ss06","tnum"}' +
    "@media screen{body{padding:20px;display:flex;flex-direction:column;align-items:center;gap:20px}.pg{box-shadow:0 12px 40px rgba(0,0,0,.16)}}" +
    ".pg{position:relative;width:" + W + "mm;height:" + H + "mm;background:#fff;overflow:hidden;break-after:page;page-break-after:always;padding:" + z("13mm 16mm 12mm", "16mm 16mm 16mm") + "}" +
    ".dark{background:#0c0d10;color:#fff}.wm{font-weight:900;font-style:italic;letter-spacing:-.01em}" +
    // 머리줄
    ".run{display:flex;align-items:center;gap:4mm;font-size:6.3pt;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#9a9ca6}.run .wm{color:#111114;font-size:7pt;letter-spacing:0}.run .sp{flex:1}.run b{color:#111114;font-weight:700}" +
    // 표지
    ".cover{display:flex;flex-direction:column;padding:" + z("12mm 16mm 12mm", "16mm") + "}.bgimg{position:absolute;inset:0;background-size:cover;background-position:center}" +
    ".shade{position:absolute;inset:0;background:linear-gradient(" + z("90deg", "180deg") + ",rgba(12,13,16,.94) 0%,rgba(12,13,16,.78) 38%,rgba(12,13,16,.25) 100%)}" +
    ".bgglow{position:absolute;inset:0;background:radial-gradient(60% 80% at 85% 20%,rgba(64,92,255,.28),transparent 60%),radial-gradient(50% 60% at 10% 100%,rgba(255,255,255,.06),transparent 70%)}" +
    ".ctop,.cmid,.cmeta{position:relative}.ctop{display:flex;gap:5mm;align-items:center;font-size:6.5pt;font-weight:600;letter-spacing:.14em;color:rgba(255,255,255,.7)}.ctop .wm{font-size:9pt;letter-spacing:0;color:#fff}.ctop .sp{flex:1}" +
    ".cmid{flex:1;display:flex;flex-direction:column;justify-content:center;max-width:" + z("62%", "100%") + "}.cmid .eye{font-size:" + z("9", "10") + "pt;font-weight:500;color:rgba(255,255,255,.66);margin-bottom:4mm}" +
    ".cmid h1{margin:0;font-size:" + z("34", "38") + "pt;font-weight:800;line-height:1.14;letter-spacing:-.045em;word-break:keep-all}" +
    ".cmeta{display:grid;grid-template-columns:repeat(3,auto);justify-content:start;gap:0}.cmeta>div{padding:0 9mm 0 0;margin-right:9mm;border-right:.5pt solid rgba(255,255,255,.18)}.cmeta>div:last-child{border:0}" +
    ".cmeta em{display:block;font-style:normal;font-size:5.8pt;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.45);margin-bottom:1.2mm}.cmeta b{font-size:8.5pt;font-weight:600}.cmeta .tag{align-self:end;font-size:7pt;font-weight:600;color:rgba(255,255,255,.5)}" +
    // 목차
    ".tocw{display:grid;grid-template-columns:" + z("78mm 1fr", "1fr") + ";gap:" + z("10mm", "12mm") + ";margin-top:" + z("12mm", "22mm") + "}.toch h2{margin:0;font-size:" + z("30", "34") + "pt;font-weight:800;letter-spacing:-.045em;line-height:1}.toch span{display:block;margin-top:2.5mm;font-size:9pt;color:#9a9ca6;font-weight:500}" +
    ".toc ol{list-style:none;margin:0;padding:0;border-top:1pt solid #111114}.toc li{display:grid;grid-template-columns:16mm 1fr auto;align-items:baseline;padding:" + z("3.1mm", "4.6mm") + " 0;border-bottom:.5pt solid #e4e5e9}" +
    ".toc li b{font-size:" + z("15", "17") + "pt;font-weight:200;letter-spacing:-.03em;color:#2b4cff}.toc li span{font-size:" + z("11.5", "13") + "pt;font-weight:600;letter-spacing:-.02em}.toc li em{font-style:normal;font-size:6.5pt;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#a5a7b0}" +
    // 본문 2단 (왼쪽 장 표시)
    ".grid2{display:grid;grid-template-columns:" + z("58mm 1fr", "1fr") + ";gap:" + z("10mm", "8mm") + ";margin-top:" + z("10mm", "14mm") + ";height:calc(100% - " + z("14mm", "18mm") + ")}" +
    ".side{position:relative" + z(";border-right:.5pt solid #e4e5e9;padding-right:8mm", ";display:flex;gap:7mm;align-items:flex-end;padding-bottom:5mm;margin-bottom:8mm;border-bottom:.5pt solid #e4e5e9") + "}" +
    ".side .idx,.ht .idx{font-size:" + z("46", "44") + "pt;font-weight:200;letter-spacing:-.05em;line-height:.9;color:#111114}" + (L ? "" : ".grid2{display:block;height:auto}.side .en{margin-top:0}.side .src{margin-top:1mm}.ht .idx{margin-bottom:2mm}") +
    ".side .en,.ht .en{margin-top:" + z("5mm", "0") + ";font-size:6.5pt;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#2b4cff}.side h2{margin:1.5mm 0 0;font-size:" + z("15", "17") + "pt;font-weight:700;letter-spacing:-.03em;line-height:1.3;word-break:keep-all}" +
    ".side .src{" + z("position:absolute;bottom:0;left:0;", "") + "margin-top:2mm;font-size:6.5pt;color:#a5a7b0;font-weight:500}" +
    ".main{min-width:0;display:flex;flex-direction:column}.main.mid{justify-content:center;padding-bottom:10mm}.main.mid .tl{margin-top:0}.pts{margin-top:auto !important}" +
    (L ? ".pic .pimg{position:absolute;right:0;top:0;bottom:0;width:41%;background:#0c0d10}.pic .run{margin-right:41%;padding-right:6mm}.pic .grid2{margin-right:41%;padding-right:7mm;grid-template-columns:46mm 1fr;gap:7mm}.pic .lead.xl{font-size:18pt}.pic .lead{font-size:15pt}.pic .cols{column-count:1}.pic .pts{grid-template-columns:1fr;gap:2mm}.pic .pt{display:flex;gap:3mm;align-items:baseline;padding:2.6mm 3.4mm}.pic .pt p{margin:0}"
      : ".pic .pimg{position:relative;height:72mm;margin:-16mm -16mm 8mm;background:#0c0d10}") +
    ".pimg img{width:100%;height:100%;object-fit:cover;display:block}.pimg span{position:absolute;left:5mm;bottom:4mm;font-size:6.5pt;font-weight:600;color:rgba(255,255,255,.8);letter-spacing:.02em}" +
    ".main{min-width:0}.lead{font-size:" + z("17", "18") + "pt;font-weight:700;line-height:1.42;letter-spacing:-.035em;margin:0 0 " + z("6mm", "8mm") + ";word-break:keep-all;max-width:" + z("170mm", "100%") + "}.lead.xl{font-size:" + z("22", "23") + "pt;line-height:1.36;letter-spacing:-.04em}.lead.q{color:#a5a7b0;font-weight:500;font-size:12pt}" +
    ".cols{column-count:" + z(2, 1) + ";column-gap:9mm}.cols p{margin:0 0 2.8mm;font-size:" + z("9.4", "10") + "pt;line-height:1.75;color:#4a4c55;break-inside:avoid;word-break:keep-all}" +
    ".pts{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm;margin-top:" + z("6mm", "10mm") + "}.pt{background:#f4f5f8;border-radius:1.6mm;padding:4mm 4.2mm}.pt em{font-style:normal;font-size:7pt;font-weight:800;color:#2b4cff;letter-spacing:.04em}.pt p{margin:2mm 0 0;font-size:8.6pt;font-weight:600;line-height:1.55;letter-spacing:-.015em;word-break:keep-all}" +
    // 표
    "table{width:100%;border-collapse:collapse;font-size:" + z("9.2", "9.6") + "pt}th{text-align:left;font-size:6.3pt;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#9a9ca6;padding:0 3mm 2.4mm 0;border-bottom:1pt solid #111114}" +
    "td{padding:" + z("2.9mm", "3.2mm") + " 3mm " + z("2.9mm", "3.2mm") + " 0;border-bottom:.5pt solid #e4e5e9;color:#3a3c44;vertical-align:top;line-height:1.5;word-break:keep-all}td.k{font-weight:700;color:#111114;white-space:nowrap}th.r,td.r{text-align:right;font-variant-numeric:tabular-nums}.more{margin-top:2.5mm;font-size:6.8pt;color:#a5a7b0}" +
    // 타임라인
    ".tl{position:relative;display:grid;grid-template-columns:" + z("repeat(var(--n),1fr)", "1fr") + ";gap:" + z("3mm", "5mm") + ";margin-top:" + z("22mm", "2mm") + "}" +
    (L ? ".tl:before{content:'';position:absolute;left:0;right:0;top:1.5mm;height:.7pt;background:#111114}.tli{position:relative;padding-top:8mm;padding-right:2mm}.tli i{position:absolute;top:0;left:0;width:3mm;height:3mm;border-radius:50%;background:#2b4cff;box-shadow:0 0 0 1.4mm #fff}"
      : ".tl:before{content:'';position:absolute;left:1.4mm;top:1mm;bottom:1mm;width:.7pt;background:#111114}.tli{position:relative;padding-left:10mm}.tli i{position:absolute;left:0;top:1.2mm;width:3mm;height:3mm;border-radius:50%;background:#2b4cff;box-shadow:0 0 0 1.2mm #fff}") +
    ".tli b{display:block;font-size:" + z("17", "15") + "pt;font-weight:800;letter-spacing:-.035em}.tli p{margin:2mm 0 0;font-size:9pt;line-height:1.55;color:#4a4c55;word-break:keep-all}" +
    // 예산 합계
    ".tot{display:flex;justify-content:space-between;align-items:center;margin-top:5mm;background:#111114;color:#fff;border-radius:1.6mm;padding:4mm 6mm}.tot em{font-style:normal;font-size:6.5pt;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:rgba(255,255,255,.55)}.tot b{font-size:" + z("19", "20") + "pt;font-weight:800;letter-spacing:-.03em}.tot b small{font-size:10pt;font-weight:600;margin-left:1mm}.tot.q b{font-size:11pt;color:rgba(255,255,255,.6)}" +
    // 스토리보드
    ".hero{display:grid;grid-template-columns:" + z("1.75fr 1fr", "1fr") + ";gap:" + z("9mm", "8mm") + ";margin-top:" + z("8mm", "12mm") + ";align-items:end}.hi{aspect-ratio:16/9;background:#eceef2;border-radius:1.6mm;overflow:hidden}.hi img,.fi img{width:100%;height:100%;object-fit:cover;display:block}" +
    ".ht h2{margin:2mm 0 3mm;font-size:" + z("17", "19") + "pt;font-weight:800;letter-spacing:-.035em;line-height:1.28;word-break:keep-all}.ht p{margin:0;font-size:8.8pt;line-height:1.75;color:#4a4c55;word-break:keep-all}.chip{display:inline-block;margin-top:4mm;font-size:7pt;font-weight:700;padding:1mm 3mm;border-radius:99px;border:.6pt solid #111114}" +
    ".sgh{display:flex;align-items:baseline;gap:4mm;margin-top:" + z("7mm", "10mm") + "}.sgh h2{margin:0;font-size:" + z("17", "19") + "pt;font-weight:800;letter-spacing:-.035em}.sgh span{font-size:7.5pt;color:#9a9ca6;font-weight:600}" +
    ".grid{display:grid;grid-template-columns:repeat(" + z(3, 2) + ",1fr);gap:" + z("5mm 5mm", "9mm 6mm") + ";margin-top:" + z("5mm", "8mm") + "}.grid figure{margin:0;min-width:0}.fi{position:relative;aspect-ratio:16/9;background:#eceef2;border-radius:1.2mm;overflow:hidden}" +
    ".fi span{position:absolute;left:2mm;top:2mm;background:#fff;color:#111114;font-size:6.3pt;font-weight:800;padding:.5mm 1.8mm;border-radius:99px}.grid figcaption{display:grid;grid-template-columns:1fr auto;column-gap:2mm;margin-top:2.2mm}" +
    ".grid figcaption b{font-size:8.4pt;font-weight:700;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.grid figcaption em{font-style:normal;font-size:6.8pt;color:#9a9ca6;font-weight:600}.grid figcaption p{grid-column:1/-1;margin:.8mm 0 0;font-size:7pt;line-height:1.5;color:#6b6d76;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:keep-all}" +
    // 끝
    ".end{display:flex;flex-direction:column;justify-content:space-between;padding:" + z("14mm 16mm 12mm", "18mm 16mm") + "}.ew{position:relative;flex:1;display:flex;flex-direction:column;justify-content:center}.ew h2{margin:0;font-size:" + z("40", "44") + "pt;font-weight:800;letter-spacing:-.05em}.ew p{margin:2mm 0 0;font-size:10pt;color:rgba(255,255,255,.55)}";
  return '<!doctype html><html><head><meta charset="utf-8"><style>' + css + "</style></head><body>" + cover + toc + pages + sb + end + "</body></html>";
}
module.exports = { paperHtml, EN };
