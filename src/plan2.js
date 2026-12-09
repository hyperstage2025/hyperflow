// 기획 스튜디오 — 같은 브리프를 Claude · ChatGPT · Gemini 에 보내 기획안을 나란히 받고, 고른 항목을 합쳐 기획서 페이퍼로 내보낸다.
// 저장: 프로덕션/00_기획/기획안_비교.json · 내보내기: 00_기획/기획서_*.docx|pptx|pdf|md (덮어쓰지 않음)
const fs = require("fs");
const path = require("path");

const SECTIONS = [["concept", "컨셉"], ["runorder", "구성안 · 러닝오더"], ["video", "영상 연출 계획"], ["stage", "무대 · LED 구성"], ["schedule", "일정"], ["budget", "예산"]];
const RULES = [
  "너는 공연 · 행사 · 영상 프로젝트의 기획자다. 브리프와 첨부 자료를 읽고 기획안을 만든다.",
  "자료에 없는 숫자(예산 금액 · 날짜 · 인원)는 지어내지 말고 \"[확인 필요]\"로 둔다.",
  "답은 JSON 하나만 (설명 · 코드 블록 표시 없이). 모든 글은 한국어.",
  "형식: {\"title\":\"기획 제목(짧은 슬로건)\",\"concept\":\"컨셉 3~5문장\",\"runorder\":[{\"time\":\"00:00\",\"item\":\"순서\",\"media\":\"필요한 영상 · 소스\"}],",
  " \"video\":\"영상 연출 계획 3~6문장\",\"stage\":\"무대 · LED 구성 2~4문장\",\"schedule\":[{\"when\":\"D-30\",\"what\":\"할 일\"}],\"budget\":[{\"item\":\"항목\",\"amount\":\"[확인 필요]\"}],\"points\":[\"차별점 2~3개\"]}",
].join("\n");
const ENG = { claude: "Claude", gpt: "ChatGPT", gemini: "Gemini" };
const KO = { time: "시간", item: "항목", media: "영상 · 소스", when: "시점", what: "할 일", amount: "금액" };
const kk = (k) => KO[k] || k;

module.exports = function register({ handle, workspace, progress, planner, codex, gemini }) {
  const projDir = (id) => workspace().projDir(id);
  const dir = (id) => { const d = path.join(projDir(id), "00_기획"); fs.mkdirSync(d, { recursive: true }); return d; };
  const file = (id) => path.join(dir(id), "기획안_비교.json");
  const read = (id) => { try { return JSON.parse(fs.readFileSync(file(id), "utf8")); } catch { return { brief: "", plans: {}, picks: {} }; } };
  const write = (id, st) => fs.writeFileSync(file(id), JSON.stringify(st, null, 2), "utf8");
  const parse = (t) => { t = String(t || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t); return JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); };
  const briefText = (id) => { try { return fs.readFileSync(path.join(projDir(id), "brief.md"), "utf8").slice(0, 6000); } catch { return ""; } };

  handle("plan2:get", ({ id }) => Object.assign(read(id), { sections: SECTIONS, engines: ENG, defaultBrief: briefText(id) }));
  handle("plan2:run", ({ id, brief, engines }) => {
    const st = read(id); st.brief = String(brief || st.brief || ""); st.at = Date.now(); st.plans = st.plans || {};
    const list = (Array.isArray(engines) && engines.length ? engines : Object.keys(ENG)).filter((k) => ENG[k]);
    for (const k of list) st.plans[k] = { status: "작성 중", at: Date.now() };
    write(id, st);
    const prompt = "# 브리프\n" + st.brief + "\n\n(프로젝트 폴더의 brief.md 와 00_자료 · 레퍼런스가 있으면 함께 참고)\n\n위 내용으로 기획안 JSON을 만들어 줘.";
    for (const k of list) {
      const t0 = Date.now();
      const run = k === "claude" ? () => planner.runPrompt(prompt, { cwd: projDir(id), rules: RULES, timeoutMs: 300000 })
        : k === "gpt" ? () => codex.exec(RULES + "\n\n" + prompt, { cwd: projDir(id) })
        : () => gemini.ask(RULES + "\n\n" + prompt, {});
      run().then((text) => {
        const s2 = read(id); let data = null, error = "";
        try { data = parse(text); } catch { error = "답을 정리하지 못했어요."; }
        s2.plans[k] = data ? { status: "완료", data, at: Date.now(), took: Date.now() - t0 } : { status: "실패", error, raw: String(text || "").slice(0, 3000), at: Date.now() };
        write(id, s2); progress({ type: "plan2", id, engine: k });
      }).catch((e) => { const s2 = read(id); s2.plans[k] = { status: "실패", error: String(e.message || e).slice(0, 300), at: Date.now() }; write(id, s2); progress({ type: "plan2", id, engine: k }); });
    }
    return read(id);
  });
  handle("plan2:pick", ({ id, picks }) => { const st = read(id); st.picks = picks || {}; write(id, st); return st; });

  // 합친 기획서 만들기 (고른 엔진의 항목)
  function merged(id, title) {
    const st = read(id), pk = st.picks || {}, plans = st.plans || {};
    const from = (sec) => { const k = pk[sec] || Object.keys(plans).find((x) => plans[x] && plans[x].data); return k && plans[k] && plans[k].data ? { k, v: plans[k].data[sec], d: plans[k].data } : null; };
    const t = from("concept");
    return { title: title || (t && t.d.title) || "기획서", sections: SECTIONS.map(([sec, h]) => { const f = from(sec); return { sec, h, from: f ? ENG[f.k] : "", v: f ? f.v : "" }; }), points: (t && t.d.points) || [] };
  }
  handle("plan2:merged", ({ id, title }) => merged(id, title));
  const unique = (d, base, ext) => { let n = base + ext, i = 1; while (fs.existsSync(path.join(d, n))) n = base + "_v" + ++i + ext; return n; };
  const rowsOf = (v) => Array.isArray(v) ? v : [];
  const textOf = (v) => (Array.isArray(v) ? v.map((r) => Object.values(r).join(" · ")).join("\n") : String(v || ""));

  // ---------- 기획서 페이퍼 디자인 (HYPERSTAGE 양식 톤 · 프리텐다드 · 가로 16:9 / 세로 A4) ----------
  const EN = { concept: "Concept", runorder: "Run Order", video: "Visual Direction", stage: "Stage · LED", schedule: "Schedule", budget: "Budget" };
  const hx = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function fontFace(fontUrl) {
    if (fontUrl) return '@font-face{font-family:"Pretendard";src:url("' + fontUrl + '") format("woff2-variations");font-weight:45 920}';
    try { const f = path.join(__dirname, "renderer", "fonts", "PretendardVariable.woff2"); return '@font-face{font-family:"Pretendard";src:url(data:font/woff2;base64,' + fs.readFileSync(f).toString("base64") + ') format("woff2-variations");font-weight:45 920}'; } catch { return ""; }
  }
  // 스토리보드 컷: 생성 리스트에서 장면마다 A컷(없으면 최근 이미지) · 제목 · 설명
  function boardCuts(id, local) {
    try {
      const pd = workspace().projDir(id), g = JSON.parse(fs.readFileSync(path.join(pd, "04_생성", "생성리스트.json"), "utf8"));
      return (g.items || []).map((it, i) => {
        const rs = it.results || [], a = rs.slice().reverse().find((r) => r.aFile), r = a || rs[rs.length - 1];
        const f = r ? (a ? path.join(pd, "01_시안", a.aFile) : path.join(pd, "04_생성", r.file || "")) : "";
        const ok = f && fs.existsSync(f);
        return { n: i + 1, title: it.title || "장면 " + (i + 1), desc: it.desc || "", sec: it.seconds || "", img: ok ? (local ? "file:///" + f.replace(/\\/g, "/").replace(/^\/+/, "") : "/file?p=" + encodeURIComponent(f)) : "", file: ok ? f : "" };
      });
    } catch { return []; }
  }
  function paperHtml(doc, { orient, company, fontUrl, project, cuts }) {
    const L = orient !== "portrait", W = L ? 297 : 210, H = L ? 167.06 : 297, today = new Date(), ds = today.getFullYear() + ". " + String(today.getMonth() + 1).padStart(2, "0");
    const co = String(company || "HYPERSTAGE").toUpperCase();
    cuts = (cuts || []).filter((c) => c.img || c.desc);
    const per = L ? 6 : 4, sbPages = cuts.length ? 1 + Math.ceil(Math.max(0, cuts.length - 1) / per) : 0;
    const n = doc.sections.length + 3 + sbPages;
    const foot = (i) => '<footer><span class="wm">' + hx(co) + '</span><span class="pn">' + String(i).padStart(2, "0") + " / " + String(n).padStart(2, "0") + "</span></footer>";
    const first = (t) => { const m = /^(.+?[.!?。])\s/.exec(String(t || "") + " "); return m ? m[1] : String(t || "").slice(0, 80); };
    const para = (t) => String(t || "[확인 필요]").split(/\n+/).filter(Boolean).map((x) => "<p>" + hx(x) + "</p>").join("");
    const table = (v) => { const keys = Object.keys(v[0]); return '<table><thead><tr>' + keys.map((k) => "<th>" + hx(kk(k)) + "</th>").join("") + "</tr></thead><tbody>" + v.slice(0, L ? 9 : 16).map((r) => "<tr>" + keys.map((k, j) => "<td" + (j === 0 ? ' class="k"' : "") + ">" + hx(r[k]) + "</td>").join("") + "</tr>").join("") + "</tbody></table>" + (v.length > (L ? 9 : 16) ? '<div class="more">외 ' + (v.length - (L ? 9 : 16)) + "개 항목은 붙임 자료에</div>" : ""); };
    const cover = '<section class="pg cover"><div class="tab">PROPOSAL</div><div class="cv"><div class="ev">[ ' + hx(project || "") + " ]</div><h1>" + hx(doc.title) + '</h1><div class="en">' + hx((project || "").toUpperCase()) + " · PROJECT PROPOSAL</div><div class=\"dt\">" + ds + '</div></div><div class="logo">' + hx(co) + '<small>Let\'s make it real</small></div></section>';
    const toc = '<section class="pg toc"><div class="hd"><span class="tab">Contents</span><span class="hk">목차</span></div><ol>' + doc.sections.map((x, i) => '<li><b>' + String(i + 1).padStart(2, "0") + "</b><span>" + hx(x.h) + "</span><em>" + hx(EN[x.sec] || "") + "</em></li>").join("") + (cuts.length ? '<li><b>' + String(doc.sections.length + 1).padStart(2, "0") + "</b><span>스토리보드</span><em>Storyboard</em></li>" : "") + "</ol>" + foot(2) + "</section>";
    // 페이지 종류: 문장(큰 한 줄 + 단), 핵심 카드, 표, 타임라인(일정), 예산(합계), 스토리보드(대표 컷 · 컷 모음)
    const timeline = (v) => '<div class="tl">' + v.slice(0, L ? 7 : 10).map((r, k) => '<div class="tli"><i></i><b>' + hx(r.when || r.time || "") + "</b><p>" + hx(r.what || r.item || Object.values(r).slice(1).join(" · ")) + "</p></div>").join("") + "</div>";
    const budget = (v) => { const num = (x) => Number(String(x || "").replace(/[^0-9.]/g, "")) || 0, tot = v.reduce((a, r) => a + num(r.amount), 0); return table(v) + (tot ? '<div class="tot"><span>합계</span><b>' + tot.toLocaleString("ko-KR") + "원</b></div>" : ""); };
    const pages = doc.sections.map((x, i) => {
      const v = x.v, isT = Array.isArray(v) && v.length;
      let body;
      if (isT && x.sec === "schedule") body = timeline(v);
      else if (isT && x.sec === "budget") body = budget(v);
      else if (isT) body = table(v);
      else if (x.sec === "concept") body = '<div class="lead">' + hx(first(v)) + '</div><div class="cols">' + (String(v || "").replace(first(v), "").trim() ? para(String(v || "").replace(first(v), "").trim()) : "") + "</div>" + (doc.points && doc.points.length ? '<div class="pts">' + doc.points.slice(0, 3).map((p0, k) => '<div class="pt"><b>' + String(k + 1).padStart(2, "0") + "</b><p>" + hx(p0) + "</p></div>").join("") + "</div>" : "");
      else { const rest = String(v || "").replace(first(v), "").trim(); body = '<div class="lead sm">' + hx(first(v) || "[확인 필요]") + "</div>" + (rest ? '<div class="cols">' + para(rest) + "</div>" : ""); }
      return '<section class="pg"><div class="hd"><span class="tab">' + hx(EN[x.sec] || x.h) + '</span><span class="hk"><i>' + String(i + 1).padStart(2, "0") + "</i>" + hx(x.h) + "</span></div><div class=\"bd\">" + body + "</div>" + foot(i + 3) + "</section>";
    }).join("");
    let pn = doc.sections.length + 3;
    const sbHead = (t) => '<div class="hd"><span class="tab">Storyboard</span><span class="hk"><i>SB</i>' + t + "</span></div>";
    let sb = "";
    if (cuts.length) {
      const c0 = cuts[0];
      sb += '<section class="pg sbh">' + sbHead("대표 장면") + '<div class="hero"><div class="hi">' + (c0.img ? '<img src="' + hx(c0.img) + '">' : "") + '</div><div class="ht"><b>' + String(c0.n).padStart(2, "0") + "</b><h2>" + hx(c0.title) + "</h2><p>" + hx(c0.desc) + "</p>" + (c0.sec ? "<em>" + hx(c0.sec) + "초</em>" : "") + "</div></div>" + foot(pn++) + "</section>";
      const rest = cuts.slice(1);
      for (let k = 0; k < rest.length; k += per) {
        sb += '<section class="pg sbg">' + sbHead("장면 구성 " + (k + 2) + "–" + Math.min(rest.length + 1, k + per + 1)) + '<div class="grid">' + rest.slice(k, k + per).map((c) => '<figure><div class="fi">' + (c.img ? '<img src="' + hx(c.img) + '">' : "") + '<span>' + String(c.n).padStart(2, "0") + "</span></div><figcaption><b>" + hx(c.title) + "</b><p>" + hx(c.desc) + "</p></figcaption></figure>").join("") + "</div>" + foot(pn++) + "</section>";
      }
    }
    const end = '<section class="pg end"><div class="thx">감사합니다.</div><div class="logo">' + hx(co) + "<small>Let's make it real</small></div>" + foot(n) + "</section>";
    const css = fontFace(fontUrl) + '@page{size:' + W + "mm " + H + 'mm;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#e9e9ec}body{font-family:"Pretendard","Pretendard Variable","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1b1c20;-webkit-font-smoothing:antialiased;letter-spacing:-.01em}' +
      ".pg{position:relative;width:" + W + "mm;height:" + H + "mm;background:#fff;overflow:hidden;page-break-after:always;break-after:page;padding:" + (L ? "14mm 18mm 16mm" : "20mm 18mm 22mm") + "}" +
      "@media screen{body{padding:18px;display:flex;flex-direction:column;align-items:center;gap:18px}.pg{box-shadow:0 10px 40px rgba(0,0,0,.18)}}" +
      ".tab{display:inline-block;background:#1b1c20;color:#fff;font-weight:700;font-size:" + (L ? "9.5" : "10") + "pt;padding:" + (L ? "1.4mm 10mm 1.4mm 4mm" : "1.6mm 12mm 1.6mm 4mm") + ";letter-spacing:.01em}" +
      ".hd{display:flex;align-items:center;gap:6mm;margin-left:-18mm;padding-left:18mm}.hd .tab{margin-left:-18mm;padding-left:18mm}.hk{font-size:" + (L ? "11" : "12") + "pt;font-weight:600;color:#3a3c44}.hk i{font-style:normal;color:#9a9ca6;font-weight:500;margin-right:3mm}" +
      ".bd{margin-top:" + (L ? "9mm" : "14mm") + "}.lead{font-size:" + (L ? "19" : "21") + "pt;font-weight:700;line-height:1.38;letter-spacing:-.025em;max-width:" + (L ? "200mm" : "100%") + ";margin-bottom:" + (L ? "7mm" : "10mm") + "}.lead.sm{font-size:" + (L ? "15" : "17") + "pt}" +
      ".cols{column-count:" + (L ? 2 : 1) + ";column-gap:12mm}.cols p{margin:0 0 3mm;font-size:" + (L ? "9.5" : "10.5") + "pt;line-height:1.75;color:#45474f;break-inside:avoid}" +
      ".pts{display:grid;grid-template-columns:repeat(3,1fr);gap:5mm;margin-top:" + (L ? "6mm" : "12mm") + "}.pt{border-top:1.4pt solid #1b1c20;padding-top:3mm}.pt b{font-size:" + (L ? "15" : "17") + "pt;font-weight:800}.pt p{margin:1.5mm 0 0;font-size:9pt;line-height:1.6;color:#45474f}" +
      "table{width:100%;border-collapse:collapse;font-size:" + (L ? "9" : "10") + "pt}th{text-align:left;font-weight:700;font-size:" + (L ? "8" : "8.5") + "pt;color:#6b6d76;padding:0 3mm 2mm;border-bottom:1.4pt solid #1b1c20}td{padding:" + (L ? "2.2mm" : "3mm") + " 3mm;border-bottom:.5pt solid #dcdde2;color:#2c2e35;vertical-align:top;line-height:1.5}td.k{font-weight:700;white-space:nowrap;color:#1b1c20}.more{margin-top:3mm;font-size:8pt;color:#9a9ca6}" +
      "footer{position:absolute;left:18mm;right:18mm;bottom:" + (L ? "6mm" : "9mm") + ";display:flex;justify-content:center;align-items:center;font-size:7pt;color:#a5a7b0}footer .wm{font-weight:900;font-style:italic;letter-spacing:.02em;color:#b8bac2}footer .pn{position:absolute;right:0}" +
      ".cover{display:flex;flex-direction:column}.cover .cv{flex:1;display:flex;flex-direction:column;justify-content:center;align-items:" + (L ? "center" : "flex-start") + ";text-align:" + (L ? "center" : "left") + "}.cover .ev{font-size:" + (L ? "11" : "12") + "pt;color:#55575f;margin-bottom:3mm}.cover h1{margin:0;font-size:" + (L ? "30" : "34") + "pt;font-weight:800;letter-spacing:-.035em;line-height:1.2;max-width:" + (L ? "230mm" : "100%") + "}.cover .en{margin-top:4mm;font-size:7.5pt;font-weight:700;letter-spacing:.06em;color:#3a3c44}.cover .dt{margin-top:1.5mm;font-size:7.5pt;color:#8a8c95}" +
      ".logo{font-weight:900;font-style:italic;font-size:" + (L ? "13" : "15") + "pt;letter-spacing:-.01em;text-align:" + (L ? "center" : "left") + "}.logo small{display:block;font-size:6pt;font-style:normal;font-weight:700;letter-spacing:.04em;color:#6b6d76}" +
      ".toc ol{list-style:none;margin:" + (L ? "12mm 0 0" : "20mm 0 0") + ";padding:0;display:grid;grid-template-columns:" + (L ? "1fr 1fr" : "1fr") + ";gap:" + (L ? "5mm 16mm" : "7mm") + "}.toc li{display:flex;align-items:baseline;gap:5mm;border-bottom:.5pt solid #dcdde2;padding-bottom:3mm}.toc li b{font-size:" + (L ? "18" : "22") + "pt;font-weight:800}.toc li span{font-size:" + (L ? "12" : "13") + "pt;font-weight:600;flex:1}.toc li em{font-style:normal;font-size:8pt;color:#9a9ca6;letter-spacing:.03em}" +
      ".end{display:flex;flex-direction:column;justify-content:center}.end .thx{font-size:" + (L ? "26" : "30") + "pt;font-weight:300;letter-spacing:-.03em;text-align:center;flex:1;display:flex;align-items:center;justify-content:center}.end .logo{text-align:center;margin-bottom:8mm}";
    const css2 = ".tl{position:relative;display:grid;grid-template-columns:" + (L ? "repeat(auto-fit,minmax(0,1fr))" : "1fr") + ";gap:" + (L ? "4mm" : "6mm") + ";margin-top:" + (L ? "14mm" : "4mm") + "}" + (L ? ".tl:before{content:'';position:absolute;left:0;right:0;top:1.6mm;height:.8pt;background:#1b1c20}" : ".tl:before{content:'';position:absolute;left:1.6mm;top:0;bottom:0;width:.8pt;background:#1b1c20}") +
      ".tli{position:relative;" + (L ? "padding-top:7mm" : "padding-left:9mm") + "}.tli i{position:absolute;" + (L ? "top:0;left:0" : "left:0;top:1mm") + ";width:3.4mm;height:3.4mm;border-radius:50%;background:#fff;border:1.4pt solid #3b5bff}.tli b{font-size:" + (L ? "12" : "13") + "pt;font-weight:800;color:#3b5bff}.tli p{margin:1.5mm 0 0;font-size:9pt;line-height:1.55;color:#45474f}" +
      ".tot{display:flex;justify-content:flex-end;gap:8mm;align-items:baseline;margin-top:4mm;padding-top:3mm;border-top:1.4pt solid #1b1c20}.tot span{font-size:9pt;color:#6b6d76}.tot b{font-size:16pt;font-weight:800}" +
      ".hero{display:grid;grid-template-columns:" + (L ? "1.65fr 1fr" : "1fr") + ";gap:8mm;margin-top:" + (L ? "7mm" : "10mm") + ";align-items:center}.hi{aspect-ratio:16/9;background:#eceef2;overflow:hidden;border-radius:1.5mm}.hi img,.fi img{width:100%;height:100%;object-fit:cover;display:block}.ht b{font-size:28pt;font-weight:800;color:#3b5bff;letter-spacing:-.03em}.ht h2{margin:1mm 0 3mm;font-size:" + (L ? "17" : "19") + "pt;font-weight:800;letter-spacing:-.025em}.ht p{margin:0;font-size:9.5pt;line-height:1.7;color:#45474f}.ht em{display:inline-block;margin-top:4mm;font-style:normal;font-size:8pt;font-weight:700;padding:1mm 3mm;border-radius:99px;background:#eef1ff;color:#3b5bff}" +
      ".grid{display:grid;grid-template-columns:repeat(" + (L ? 3 : 2) + ",1fr);gap:" + (L ? "5mm 6mm" : "8mm 6mm") + ";margin-top:" + (L ? "6mm" : "10mm") + "}.grid figure{margin:0}.fi{position:relative;aspect-ratio:16/9;background:#eceef2;overflow:hidden;border-radius:1.2mm}.fi span{position:absolute;left:2mm;top:2mm;background:#1b1c20;color:#fff;font-size:7pt;font-weight:800;padding:.6mm 2mm;border-radius:.8mm}.grid figcaption b{display:block;margin-top:2mm;font-size:9pt;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.grid figcaption p{margin:.8mm 0 0;font-size:7.5pt;line-height:1.5;color:#6b6d76;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}";
    return '<!doctype html><html><head><meta charset="utf-8"><style>' + css + css2 + "</style></head><body>" + cover + toc + pages + sb + end + "</body></html>";
  }
  const pname = (id) => { try { return workspace().readProjectMeta(id).name || id; } catch { return id; } };
  handle("plan2:paper", ({ id, orient, company, fontUrl, title }) => {
    const doc = merged(id, title);
    return { html: paperHtml(doc, { orient, company, fontUrl, project: pname(id), cuts: boardCuts(id, false) }) };
  });
  handle("plan2:export", async ({ id, format, title, company, orient }) => {
    const doc = merged(id, title), d = dir(id), base = "기획서_" + String(doc.title).replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
    if (format === "md") {
      const md = ["# " + doc.title, company ? "_" + company + "_" : "", ""].concat(doc.sections.flatMap((s) => ["## " + s.h, Array.isArray(s.v) ? s.v.map((r) => "- " + Object.values(r).join(" | ")).join("\n") : String(s.v || "[확인 필요]"), ""])).join("\n");
      const out = path.join(d, unique(d, base, ".md")); fs.writeFileSync(out, md, "utf8"); return { path: out, name: path.basename(out) };
    }
    const L = orient !== "portrait", cuts = boardCuts(id, true).filter((c) => c.file || c.desc), co = String(company || "HYPERSTAGE").toUpperCase();
    const first = (t) => { const m = /^(.+?[.!?。])\s/.exec(String(t || "") + " "); return m ? m[1] : String(t || "").slice(0, 80); };
    if (format === "docx") {
      const D = require("docx"), F = "Pretendard", ACC = "3B5BFF";
      const P = (text, o) => new D.Paragraph(Object.assign({ children: [new D.TextRun(Object.assign({ text: String(text == null ? "" : text), font: F }, (o && o.run) || {}))] }, o && o.p));
      const kids = [P(co + "  ·  PROPOSAL", { run: { size: 18, bold: true, color: "6B6D76" }, p: { spacing: { before: 2400 } } }), P(doc.title, { run: { size: 56, bold: true }, p: { spacing: { before: 200, after: 200 } } }), P(new Date().toLocaleDateString("ko-KR"), { run: { size: 18, color: "8A8C95" }, p: { pageBreakBefore: false } }), new D.Paragraph({ children: [new D.PageBreak()] })];
      doc.sections.forEach((x, i) => {
        kids.push(P(String(i + 1).padStart(2, "0") + "   " + (EN[x.sec] || ""), { run: { size: 16, bold: true, color: ACC }, p: { spacing: { before: 360 } } }));
        kids.push(P(x.h, { run: { size: 34, bold: true }, p: { spacing: { after: 160 }, border: { bottom: { color: "1B1C20", size: 8, style: D.BorderStyle.SINGLE, space: 4 } } } }));
        if (Array.isArray(x.v) && x.v.length) {
          const keys = Object.keys(x.v[0]);
          kids.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, borders: { top: { style: D.BorderStyle.NONE }, left: { style: D.BorderStyle.NONE }, right: { style: D.BorderStyle.NONE }, insideVertical: { style: D.BorderStyle.NONE }, bottom: { style: D.BorderStyle.SINGLE, size: 4, color: "DCDDE2" }, insideHorizontal: { style: D.BorderStyle.SINGLE, size: 4, color: "DCDDE2" } },
            rows: [new D.TableRow({ tableHeader: true, children: keys.map((k) => new D.TableCell({ borders: { bottom: { style: D.BorderStyle.SINGLE, size: 10, color: "1B1C20" } }, children: [P(kk(k), { run: { bold: true, size: 17, color: "6B6D76" } })] })) })]
              .concat(x.v.map((r) => new D.TableRow({ children: keys.map((k, j) => new D.TableCell({ children: [P(r[k], { run: { size: 19, bold: j === 0 } })] })) }))) }));
        } else {
          kids.push(P(first(x.v), { run: { size: 28, bold: true }, p: { spacing: { after: 160 } } }));
          String(x.v || "[확인 필요]").split(/\n+/).filter(Boolean).forEach((t) => kids.push(P(t, { run: { size: 20, color: "45474F" }, p: { spacing: { after: 120, line: 360 } } })));
        }
      });
      if (cuts.length) {
        kids.push(new D.Paragraph({ children: [new D.PageBreak()] }), P("STORYBOARD", { run: { size: 16, bold: true, color: ACC } }), P("스토리보드", { run: { size: 34, bold: true }, p: { spacing: { after: 200 } } }));
        for (const c of cuts) {
          kids.push(P(String(c.n).padStart(2, "0") + "  " + c.title, { run: { size: 22, bold: true }, p: { spacing: { before: 240, after: 80 } } }));
          if (c.file) { try { const img = fs.readFileSync(c.file); kids.push(new D.Paragraph({ children: [new D.ImageRun({ data: img, type: /\.png$/i.test(c.file) ? "png" : "jpg", transformation: { width: 560, height: 315 } })] })); } catch {} }
          if (c.desc) kids.push(P(c.desc, { run: { size: 19, color: "45474F" } }));
        }
      }
      const buf = await D.Packer.toBuffer(new D.Document({ styles: { default: { document: { run: { font: F, size: 21 } } } }, sections: [{ properties: { page: { size: L ? { orientation: D.PageOrientation.LANDSCAPE } : {} } }, children: kids }] }));
      const out = path.join(d, unique(d, base, ".docx")); fs.writeFileSync(out, buf); return { path: out, name: path.basename(out) };
    }
    if (format === "pptx") {
      // 페이퍼와 같은 디자인: 표지 · 목차 · 문장/핵심 카드 · 표 · 타임라인 · 예산 · 스토리보드(대표 컷 · 컷 모음) · 끝
      const PPT = require("pptxgenjs"), p = new PPT(), F = "Pretendard", INK = "1B1C20", SUB = "45474F", MUT = "9A9CA6", ACC = "3B5BFF", LINE = "DCDDE2";
      if (L) p.layout = "LAYOUT_WIDE"; else { p.defineLayout({ name: "A4P", width: 8.27, height: 11.69 }); p.layout = "A4P"; }
      const W = L ? 13.333 : 8.27, H = L ? 7.5 : 11.69, mx = L ? 0.75 : 0.7;
      let pn = 0;
      const foot = (sl) => { pn++; sl.addText(co, { x: 0, y: H - 0.45, w: W, h: 0.25, align: "center", fontFace: F, fontSize: 8, bold: true, italic: true, color: "B8BAC2" }); sl.addText(String(pn), { x: W - mx - 1, y: H - 0.45, w: 1, h: 0.25, align: "right", fontFace: F, fontSize: 8, color: "A5A7B0" }); };
      const head = (sl, tab, label, num) => { sl.addShape(p.ShapeType.rect, { x: 0, y: 0.5, w: mx + 1.9, h: 0.36, fill: { color: INK }, line: { color: INK } }); sl.addText(tab, { x: mx, y: 0.5, w: 1.9, h: 0.36, fontFace: F, fontSize: 10, bold: true, color: "FFFFFF", margin: 0 }); sl.addText([{ text: num + "   ", options: { color: MUT } }, { text: label, options: { color: "3A3C44", bold: true } }], { x: mx + 2.1, y: 0.5, w: W - mx * 2 - 2.1, h: 0.36, fontFace: F, fontSize: 12, margin: 0 }); };
      const page = () => { const sl = p.addSlide(); sl.background = { color: "FFFFFF" }; return sl; };
      // 표지
      let sl = page();
      sl.addText(pname(id), { x: mx, y: H * 0.34, w: W - mx * 2, h: 0.4, align: L ? "center" : "left", fontFace: F, fontSize: 13, color: "55575F" });
      sl.addText(doc.title, { x: mx, y: H * 0.34 + 0.45, w: W - mx * 2, h: L ? 1.4 : 2.2, align: L ? "center" : "left", valign: "top", fontFace: F, fontSize: L ? 36 : 34, bold: true, color: INK });
      sl.addText(co + "  ·  PROPOSAL  ·  " + new Date().toLocaleDateString("ko-KR"), { x: mx, y: H * 0.34 + (L ? 1.95 : 2.75), w: W - mx * 2, h: 0.3, align: L ? "center" : "left", fontFace: F, fontSize: 9, bold: true, color: "3A3C44", charSpacing: 2 });
      sl.addShape(p.ShapeType.rect, { x: L ? W / 2 - 0.3 : mx, y: H * 0.34 - 0.3, w: 0.6, h: 0.06, fill: { color: ACC }, line: { color: ACC } });
      foot(sl);
      // 목차
      sl = page(); head(sl, "Contents", "목차", "00");
      const toc = doc.sections.map((x, i) => [String(i + 1).padStart(2, "0"), x.h, EN[x.sec] || ""]).concat(cuts.length ? [[String(doc.sections.length + 1).padStart(2, "0"), "스토리보드", "Storyboard"]] : []);
      toc.forEach((t, i) => { const col = L ? i % 2 : 0, row = L ? Math.floor(i / 2) : i, x = mx + col * ((W - mx * 2) / 2 + 0.1), y = 1.7 + row * (L ? 0.85 : 0.95), w = L ? (W - mx * 2) / 2 - 0.3 : W - mx * 2;
        sl.addText([{ text: t[0] + "   ", options: { fontSize: 20, bold: true, color: INK } }, { text: t[1], options: { fontSize: 13, bold: true, color: INK } }, { text: "   " + t[2], options: { fontSize: 8, color: MUT } }], { x, y, w, h: 0.55, fontFace: F, margin: 0 });
        sl.addShape(p.ShapeType.line, { x, y: y + 0.62, w, h: 0, line: { color: LINE, width: 0.5 } }); });
      foot(sl);
      const num = (x) => Number(String(x || "").replace(/[^0-9.]/g, "")) || 0;
      doc.sections.forEach((x, i) => {
        sl = page(); head(sl, EN[x.sec] || x.h, x.h, String(i + 1).padStart(2, "0"));
        const v = x.v, top = L ? 1.35 : 1.6, bw = W - mx * 2;
        if (Array.isArray(v) && v.length && x.sec === "schedule") {
          const items = v.slice(0, L ? 7 : 10);
          if (L) { const gw = bw / items.length; sl.addShape(p.ShapeType.line, { x: mx, y: top + 1.2, w: bw, h: 0, line: { color: INK, width: 0.8 } });
            items.forEach((r, k) => { sl.addShape(p.ShapeType.ellipse, { x: mx + k * gw, y: top + 1.1, w: 0.2, h: 0.2, fill: { color: "FFFFFF" }, line: { color: ACC, width: 1.4 } }); sl.addText(String(r.when || r.time || ""), { x: mx + k * gw, y: top + 1.45, w: gw - 0.15, h: 0.35, fontFace: F, fontSize: 12, bold: true, color: ACC, margin: 0 }); sl.addText(String(r.what || r.item || Object.values(r).slice(1).join(" · ")), { x: mx + k * gw, y: top + 1.85, w: gw - 0.15, h: 2.2, valign: "top", fontFace: F, fontSize: 9.5, color: SUB, margin: 0 }); }); }
          else items.forEach((r, k) => { const y = top + 0.3 + k * 0.9; sl.addShape(p.ShapeType.ellipse, { x: mx, y: y + 0.05, w: 0.18, h: 0.18, fill: { color: "FFFFFF" }, line: { color: ACC, width: 1.4 } }); sl.addText(String(r.when || r.time || ""), { x: mx + 0.4, y, w: 2, h: 0.3, fontFace: F, fontSize: 12, bold: true, color: ACC, margin: 0 }); sl.addText(String(r.what || r.item || Object.values(r).slice(1).join(" · ")), { x: mx + 0.4, y: y + 0.32, w: bw - 0.4, h: 0.5, valign: "top", fontFace: F, fontSize: 9.5, color: SUB, margin: 0 }); });
        } else if (Array.isArray(v) && v.length) {
          const keys = Object.keys(v[0]), rows = v.slice(0, L ? 11 : 18);
          sl.addTable([keys.map((k) => ({ text: kk(k), options: { bold: true, color: "6B6D76", fontSize: 8.5, border: [{ type: "none" }, { type: "none" }, { type: "solid", color: INK, pt: 1.4 }, { type: "none" }] } }))].concat(rows.map((r) => keys.map((k, j) => ({ text: String(r[k] == null ? "" : r[k]), options: { bold: j === 0, color: j === 0 ? INK : "2C2E35", border: [{ type: "none" }, { type: "none" }, { type: "solid", color: LINE, pt: 0.5 }, { type: "none" }] } })))), { x: mx, y: top, w: bw, fontFace: F, fontSize: 9.5, margin: [0.06, 0.08, 0.06, 0.08], autoPage: false });
          if (x.sec === "budget") { const tot = v.reduce((a, r) => a + num(r.amount), 0); if (tot) sl.addText([{ text: "합계   ", options: { fontSize: 9, color: "6B6D76" } }, { text: tot.toLocaleString("ko-KR") + "원", options: { fontSize: 16, bold: true, color: INK } }], { x: mx, y: H - 1.25, w: bw, h: 0.45, align: "right", fontFace: F, margin: 0 }); }
          if (v.length > rows.length) sl.addText("외 " + (v.length - rows.length) + "개 항목은 원본 문서를 참고", { x: mx, y: H - 0.85, w: bw, h: 0.25, fontFace: F, fontSize: 8, color: MUT });
        } else {
          const txt = String(v || "[확인 필요]"), lead = first(txt), rest = txt.replace(lead, "").trim();
          sl.addText(lead, { x: mx, y: top, w: L ? bw * 0.78 : bw, h: L ? 1.1 : 1.5, valign: "top", fontFace: F, fontSize: x.sec === "concept" ? (L ? 22 : 20) : (L ? 17 : 16), bold: true, color: INK, margin: 0 });
          const body = rest, ty = top + (L ? 1.25 : 1.7), hasPts = x.sec === "concept" && doc.points && doc.points.length, th = H - ty - (hasPts ? (L ? 2.0 : 2.6) : 0.9);
          if (!body) {} else if (L) { const paras = body.split(/\n+/).filter(Boolean), half = Math.ceil(paras.length / 2) || 1; [paras.slice(0, half), paras.slice(half)].forEach((c, k) => c.length && sl.addText(c.join("\n\n"), { x: mx + k * (bw / 2 + 0.15), y: ty, w: bw / 2 - 0.15, h: th, valign: "top", fontFace: F, fontSize: 10, color: SUB, lineSpacingMultiple: 1.35, margin: 0, fit: "shrink" })); }
          else sl.addText(body, { x: mx, y: ty, w: bw, h: th, valign: "top", fontFace: F, fontSize: 10.5, color: SUB, lineSpacingMultiple: 1.4, margin: 0, fit: "shrink" });
          if (hasPts) { const pts = doc.points.slice(0, 3), gw = bw / 3, py = H - (L ? 1.75 : 2.35); pts.forEach((t, k) => { sl.addShape(p.ShapeType.line, { x: mx + k * gw, y: py, w: gw - 0.2, h: 0, line: { color: INK, width: 1.4 } }); sl.addText(String(k + 1).padStart(2, "0"), { x: mx + k * gw, y: py + 0.08, w: 1, h: 0.4, fontFace: F, fontSize: 16, bold: true, color: INK, margin: 0 }); sl.addText(String(t), { x: mx + k * gw, y: py + 0.5, w: gw - 0.25, h: L ? 0.85 : 1.3, valign: "top", fontFace: F, fontSize: 9, color: SUB, margin: 0, fit: "shrink" }); }); }
        }
        foot(sl);
      });
      // 스토리보드
      if (cuts.length) {
        const img = (sl, c, x, y, w, h) => { if (c.file) sl.addImage({ path: c.file, x, y, w, h, sizing: { type: "cover", w, h } }); else sl.addShape(p.ShapeType.rect, { x, y, w, h, fill: { color: "ECEEF2" }, line: { color: "ECEEF2" } }); };
        const c0 = cuts[0]; sl = page(); head(sl, "Storyboard", "대표 장면", "SB");
        if (L) { const iw = 7.6, ih = iw * 9 / 16; img(sl, c0, mx, 1.4, iw, ih); const tx = mx + iw + 0.45, tw = W - tx - mx;
          sl.addText(String(c0.n).padStart(2, "0"), { x: tx, y: 1.7, w: tw, h: 0.6, fontFace: F, fontSize: 30, bold: true, color: ACC, margin: 0 }); sl.addText(c0.title, { x: tx, y: 2.35, w: tw, h: 0.8, valign: "top", fontFace: F, fontSize: 18, bold: true, color: INK, margin: 0, fit: "shrink" }); sl.addText(c0.desc || "", { x: tx, y: 3.2, w: tw, h: 2.4, valign: "top", fontFace: F, fontSize: 10, color: SUB, lineSpacingMultiple: 1.4, margin: 0, fit: "shrink" }); }
        else { const iw = W - mx * 2, ih = iw * 9 / 16; img(sl, c0, mx, 1.6, iw, ih); sl.addText(String(c0.n).padStart(2, "0") + "  " + c0.title, { x: mx, y: 1.8 + ih, w: iw, h: 0.6, fontFace: F, fontSize: 18, bold: true, color: INK, margin: 0 }); sl.addText(c0.desc || "", { x: mx, y: 2.5 + ih, w: iw, h: 2.5, valign: "top", fontFace: F, fontSize: 10.5, color: SUB, lineSpacingMultiple: 1.4, margin: 0, fit: "shrink" }); }
        foot(sl);
        const per = L ? 6 : 4, cols = L ? 3 : 2, rest = cuts.slice(1);
        for (let k = 0; k < rest.length; k += per) {
          sl = page(); head(sl, "Storyboard", "장면 구성 " + (k + 2) + "–" + Math.min(rest.length + 1, k + per + 1), "SB");
          const gap = 0.3, cw = (W - mx * 2 - gap * (cols - 1)) / cols, ch = cw * 9 / 16, rowH = ch + (L ? 0.85 : 1.1);
          rest.slice(k, k + per).forEach((c, j) => { const x = mx + (j % cols) * (cw + gap), y = (L ? 1.3 : 1.6) + Math.floor(j / cols) * rowH; img(sl, c, x, y, cw, ch);
            sl.addText(String(c.n).padStart(2, "0"), { x: x + 0.08, y: y + 0.08, w: 0.42, h: 0.24, align: "center", fontFace: F, fontSize: 7, bold: true, color: "FFFFFF", fill: { color: INK }, margin: 0 });
            sl.addText(c.title, { x, y: y + ch + 0.06, w: cw, h: 0.28, fontFace: F, fontSize: 9.5, bold: true, color: INK, margin: 0, fit: "shrink" }); sl.addText(c.desc || "", { x, y: y + ch + 0.34, w: cw, h: L ? 0.42 : 0.65, valign: "top", fontFace: F, fontSize: 7.5, color: "6B6D76", margin: 0, fit: "shrink" }); });
          foot(sl);
        }
      }
      sl = page(); sl.addText("감사합니다.", { x: 0, y: H * 0.36, w: W, h: 1, align: "center", fontFace: F, fontSize: 30, color: INK }); sl.addText([{ text: co, options: { fontSize: 14, bold: true, italic: true, breakLine: true } }, { text: "Let's make it real", options: { fontSize: 7, bold: true, color: "6B6D76" } }], { x: 0, y: H - 1.5, w: W, h: 0.7, align: "center", fontFace: F, color: INK }); foot(sl);
      const out = path.join(d, unique(d, base, ".pptx")); await p.writeFile({ fileName: out }); return { path: out, name: path.basename(out) };
    }
    if (format === "pdf") {
      let electron = null; try { electron = require("electron"); } catch {}
      if (!electron || !electron.BrowserWindow) throw new Error("PDF 저장은 설치한 앱에서만 됩니다");
      const html = paperHtml(doc, { orient: L ? "landscape" : "portrait", company, project: pname(id), cuts });
      const os = require("os"), tmp = path.join(os.tmpdir(), "hf-plan-" + Date.now() + ".html"); fs.writeFileSync(tmp, html.replace("@media screen{", "@media nothing{"), "utf8");
      const win = new electron.BrowserWindow({ show: false, webPreferences: { sandbox: true } });
      try { await win.loadFile(tmp); await new Promise((r) => setTimeout(r, 400)); const pdf = await win.webContents.printToPDF({ pageSize: L ? { width: 11.6929, height: 6.5772 } : "A4", printBackground: true, margins: { marginType: "none" }, preferCSSPageSize: true }); const out = path.join(d, unique(d, base, ".pdf")); fs.writeFileSync(out, pdf); return { path: out, name: path.basename(out) }; }
      finally { try { win.destroy(); } catch {} try { fs.unlinkSync(tmp); } catch {} }
    }
    throw new Error("지원하지 않는 형식: " + format);
  });
};
