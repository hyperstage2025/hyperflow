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

  handle("plan2:export", async ({ id, format, title, company }) => {
    const doc = merged(id, title), d = dir(id), base = "기획서_" + String(doc.title).replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
    if (format === "md") {
      const md = ["# " + doc.title, company ? "_" + company + "_" : "", ""].concat(doc.sections.flatMap((s) => ["## " + s.h, Array.isArray(s.v) ? s.v.map((r) => "- " + Object.values(r).join(" | ")).join("\n") : String(s.v || "[확인 필요]"), ""])).join("\n");
      const out = path.join(d, unique(d, base, ".md")); fs.writeFileSync(out, md, "utf8"); return { path: out, name: path.basename(out) };
    }
    if (format === "docx") {
      const D = require("docx");
      const kids = [new D.Paragraph({ text: doc.title, heading: D.HeadingLevel.TITLE }), new D.Paragraph({ text: (company || "") + "  ·  " + new Date().toLocaleDateString("ko-KR") })];
      doc.sections.forEach((s, i) => {
        kids.push(new D.Paragraph({ text: String(i + 1) + ". " + s.h, heading: D.HeadingLevel.HEADING_1 }));
        if (Array.isArray(s.v) && s.v.length) {
          const keys = Object.keys(s.v[0]);
          kids.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: [new D.TableRow({ children: keys.map((k) => new D.TableCell({ children: [new D.Paragraph({ children: [new D.TextRun({ text: kk(k), bold: true })] })] })) })]
            .concat(s.v.map((r) => new D.TableRow({ children: keys.map((k) => new D.TableCell({ children: [new D.Paragraph(String(r[k] == null ? "" : r[k]))] })) }))) }));
        } else String(s.v || "[확인 필요]").split(/\n+/).forEach((p) => kids.push(new D.Paragraph(p)));
      });
      const buf = await D.Packer.toBuffer(new D.Document({ styles: { default: { document: { run: { font: "Malgun Gothic", size: 22 } } } }, sections: [{ children: kids }] }));
      const out = path.join(d, unique(d, base, ".docx")); fs.writeFileSync(out, buf); return { path: out, name: path.basename(out) };
    }
    if (format === "pptx") {
      const PPT = require("pptxgenjs"), p = new PPT(); p.layout = "LAYOUT_WIDE";
      const F = "Malgun Gothic", ink = "1A1C22";
      let sl = p.addSlide(); sl.background = { color: "0D0E11" };
      sl.addText(doc.title, { x: 0.8, y: 2.6, w: 11.5, h: 1.4, fontFace: F, fontSize: 40, bold: true, color: "FFFFFF" });
      sl.addText((company || "") + "  ·  " + new Date().toLocaleDateString("ko-KR"), { x: 0.8, y: 4.1, w: 11, h: 0.5, fontFace: F, fontSize: 14, color: "A3A9B8" });
      doc.sections.forEach((s, i) => {
        sl = p.addSlide(); sl.background = { color: "FAFAF7" };
        sl.addText(String(i + 1).padStart(2, "0") + "  " + s.h, { x: 0.6, y: 0.4, w: 12, h: 0.7, fontFace: F, fontSize: 24, bold: true, color: ink });
        if (Array.isArray(s.v) && s.v.length) {
          const keys = Object.keys(s.v[0]);
          sl.addTable([keys.map((k) => ({ text: kk(k), options: { bold: true, fill: { color: "E4E6EC" } } }))].concat(s.v.slice(0, 14).map((r) => keys.map((k) => String(r[k] == null ? "" : r[k])))), { x: 0.6, y: 1.3, w: 12.1, fontFace: F, fontSize: 12, color: ink, border: { type: "solid", color: "D8DAE0", pt: 0.5 } });
        } else sl.addText(String(s.v || "[확인 필요]"), { x: 0.6, y: 1.3, w: 12.1, h: 5.6, fontFace: F, fontSize: 16, color: "3A3E4A", valign: "top" });
        if (s.from) sl.addText("출처: " + s.from, { x: 0.6, y: 7.0, w: 6, h: 0.3, fontFace: F, fontSize: 9, color: "8A90A0" });
      });
      const out = path.join(d, unique(d, base, ".pptx")); await p.writeFile({ fileName: out }); return { path: out, name: path.basename(out) };
    }
    if (format === "pdf") {
      let electron = null; try { electron = require("electron"); } catch {}
      if (!electron || !electron.BrowserWindow) throw new Error("PDF 저장은 설치한 앱에서만 됩니다");
      const esc = (x) => String(x == null ? "" : x).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
      const body = doc.sections.map((s, i) => "<section><h2>" + (i + 1) + ". " + esc(s.h) + "</h2>" + (Array.isArray(s.v) && s.v.length ? "<table><tr>" + Object.keys(s.v[0]).map((k) => "<th>" + esc(kk(k)) + "</th>").join("") + "</tr>" + s.v.map((r) => "<tr>" + Object.keys(s.v[0]).map((k) => "<td>" + esc(r[k]) + "</td>").join("") + "</tr>").join("") + "</table>" : "<p>" + esc(s.v || "[확인 필요]").replace(/\n/g, "<br>") + "</p>") + (s.from ? '<small>출처: ' + esc(s.from) + "</small>" : "") + "</section>").join("");
      const html = '<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:22mm 18mm}body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#1a1c22;font-size:11pt;line-height:1.6}.cover{height:240mm;display:flex;flex-direction:column;justify-content:flex-end;page-break-after:always}.cover h1{font-size:30pt;margin:0}.cover p{color:#555}h2{font-size:15pt;border-bottom:1.5px solid #1a1c22;padding-bottom:4px;margin-top:22px}table{width:100%;border-collapse:collapse;font-size:10pt}th,td{border-bottom:1px solid #d8dae0;padding:5px 6px;text-align:left}th{border-bottom:1.5px solid #1a1c22}small{color:#8a90a0}</style>' +
        '<div class="cover"><p>' + esc(company || "") + " · PROPOSAL</p><h1>" + esc(doc.title) + "</h1><p>" + new Date().toLocaleDateString("ko-KR") + "</p></div>" + body;
      const os = require("os"), tmp = path.join(os.tmpdir(), "hf-plan-" + Date.now() + ".html"); fs.writeFileSync(tmp, html, "utf8");
      const win = new electron.BrowserWindow({ show: false, webPreferences: { sandbox: true } });
      try { await win.loadFile(tmp); const pdf = await win.webContents.printToPDF({ pageSize: "A4", printBackground: true }); const out = path.join(d, unique(d, base, ".pdf")); fs.writeFileSync(out, pdf); return { path: out, name: path.basename(out) }; }
      finally { try { win.destroy(); } catch {} try { fs.unlinkSync(tmp); } catch {} }
    }
    throw new Error("지원하지 않는 형식: " + format);
  });
};
