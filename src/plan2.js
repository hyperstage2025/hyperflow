// 기획 스튜디오 — 같은 브리프를 Claude · ChatGPT · Gemini 에 보내 기획안을 나란히 받고, 고른 항목을 합쳐 기획서 페이퍼로 내보낸다.
// 저장: 프로덕션/00_plan/plan_compare.json · 내보내기: 00_plan/기획서_*.docx|pptx|pdf|md (덮어쓰지 않음)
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

module.exports = function register({ handle, workspace, progress, planner, codex, gemini, invoke }) {
  const projDir = (id) => workspace().projDir(id);
  const dir = (id) => { const d = path.join(projDir(id), "00_plan"); fs.mkdirSync(d, { recursive: true }); return d; };
  const file = (id) => path.join(dir(id), "plan_compare.json");
  const read = (id) => { try { return JSON.parse(fs.readFileSync(file(id), "utf8")); } catch { return { brief: "", plans: {}, picks: {} }; } };
  const write = (id, st) => fs.writeFileSync(file(id), JSON.stringify(st, null, 2), "utf8");
  const parse = (t) => { t = String(t || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t); return JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); };
  const briefText = (id) => { try { return fs.readFileSync(path.join(projDir(id), "brief.md"), "utf8").slice(0, 6000); } catch { return ""; } };

  handle("plan2:get", ({ id }) => Object.assign((() => { const st = read(id); if (st.contiJob && st.contiJob.status === "작성 중" && Date.now() - st.contiJob.at > 600000) { st.contiJob = { status: "실패", error: "10분이 넘어 멈췄어요. 다시 눌러 주세요.", at: Date.now() }; write(id, st); } return st; })(), { sections: SECTIONS, engines: ENG, defaultBrief: briefText(id) }));
  handle("plan2:run", ({ id, brief, engines, files }) => {
    // 사용자가 적은 건 '추가로 전할 말'만 — 프로젝트 정보(brief.md·자료)는 여기서 자동으로 붙인다 (입력칸에 미리 채우지 않음)
    const st = read(id); st.brief = String(brief == null ? st.brief || "" : brief).trim(); if (/^#\s.*\n-\s*상태:/.test(st.brief)) st.brief = ""; // 예전에 입력칸에 미리 채워졌던 프로젝트 정보는 버린다 st.at = Date.now(); st.plans = st.plans || {};
    const list = (Array.isArray(engines) && engines.length ? engines : Object.keys(ENG)).filter((k) => ENG[k]);
    for (const k of list) st.plans[k] = { status: "작성 중", at: Date.now() };
    write(id, st);
    // 이번에 첨부한 자료·사진: 문서는 글을 뽑아 넣고, 그림은 경로를 알려 직접 보게 한다 (Gemini에는 그림 자체를 붙임)
    const dir = projDir(id), att = (Array.isArray(files) ? files : []).map((r) => String(r)).filter((r) => { const f = require("path").resolve(dir, r); return f.startsWith(dir) && require("fs").existsSync(f); }).slice(0, 20);
    const attImgs = att.filter((r) => /\.(png|jpe?g|webp|gif)$/i.test(r)), attDocs = att.filter((r) => !attImgs.includes(r));
    let attText = "";
    for (const r of attDocs) { try { const e = require("./docs").extract(require("path").join(dir, r)); if (e && e.text) attText += "\n\n## 첨부: " + r + "\n" + String(e.text).slice(0, 12000); else attText += "\n\n## 첨부: " + r + " (직접 열어서 읽을 것)"; } catch { attText += "\n\n## 첨부: " + r + " (직접 열어서 읽을 것)"; } }
    if (attImgs.length) attText += "\n\n## 첨부 사진 (직접 열어서 볼 것 — 프로젝트 폴더 기준)\n" + attImgs.map((r) => "- " + r).join("\n");
    const prompt = "# 프로젝트 정보\n" + briefText(id) + (st.brief ? "\n\n# 이번에 추가로 전하는 말\n" + st.brief : "") + (attText ? "\n\n# 이번에 함께 보낸 자료" + attText : "") + "\n\n(프로젝트 폴더의 brief.md 와 00_source · 레퍼런스가 있으면 함께 참고)\n\n위 내용으로 기획안 JSON을 만들어 줘.";
    const attAbs = attImgs.map((r) => require("path").join(dir, r));
    for (const k of list) {
      const t0 = Date.now();
      const run = k === "claude" ? () => planner.runPrompt(prompt, { cwd: projDir(id), rules: RULES, timeoutMs: 300000 })
        : k === "gpt" ? () => codex.exec(RULES + "\n\n" + prompt, { cwd: projDir(id) })
        : () => gemini.ask(RULES + "\n\n" + prompt, { images: attAbs });
      run().then((text) => {
        const s2 = read(id); let data = null, error = "";
        try { data = parse(text); } catch { error = "답을 정리하지 못했어요."; }
        s2.plans[k] = data ? { status: "완료", data, at: Date.now(), took: Date.now() - t0 } : { status: "실패", error, raw: String(text || "").slice(0, 3000), at: Date.now() };
        write(id, s2); progress({ type: "plan2", id, engine: k });
      }).catch((e) => { const s2 = read(id); s2.plans[k] = { status: "실패", error: String(e.message || e).slice(0, 300), at: Date.now() }; write(id, s2); progress({ type: "plan2", id, engine: k }); });
    }
    return read(id);
  });
  // 피드백 반영: 한 AI의 안 전체 또는 한 항목에 의견을 주면 같은 AI가 그 부분을 고쳐서 다시 준다 (이전 안은 history에 보관)
  // 직접 고치기: 한 항목의 글을 사용자가 고친 그대로 저장 (이전 안은 history에 보관 → '이전 안으로' 가능)
  handle("plan2:editSection", ({ id, engine, section, text }) => {
    const st = read(id), cur = st.plans[engine];
    if (!ENG[engine] || !cur || !cur.data) throw new Error("고칠 기획안이 없어요.");
    if (!SECTIONS.some(([k]) => k === section)) throw new Error("알 수 없는 항목");
    const KEYS = { runorder: ["time", "item", "media"], schedule: ["when", "what"], budget: ["item", "amount"] };
    const lines = String(text || "").split(/\n/).map((x) => x.trim()).filter(Boolean);
    const old = cur.data[section];
    let v;
    if (Array.isArray(old) || KEYS[section]) {
      const ks = KEYS[section] || (old && old[0] && typeof old[0] === "object" ? Object.keys(old[0]) : null);
      v = lines.map((l) => { if (!ks) return l; const parts = l.split(/\s*\|\s*/); const o = {}; ks.forEach((k, i) => { o[k] = i === ks.length - 1 ? parts.slice(i).join(" | ") : parts[i] || ""; }); return o; });
    } else v = lines.join(" ");
    cur.history = (cur.history || []).concat([{ at: Date.now(), data: JSON.parse(JSON.stringify(cur.data)), note: "직접 고치기 전" }]).slice(-10);
    cur.data[section] = v; cur.edited = (cur.edited || 0) + 1;
    write(id, st); return st;
  });
  handle("plan2:revise", ({ id, engine, section, feedback }) => {
    const k = engine, st = read(id), cur = st.plans[k];
    if (!ENG[k] || !cur || !cur.data) throw new Error("고칠 기획안이 없어요.");
    const fb = String(feedback || "").trim(); if (!fb) throw new Error("의견을 적어 주세요.");
    const secName = (SECTIONS.find((x) => x[0] === section) || [])[1];
    const prev = cur.data;
    st.plans[k] = Object.assign({}, cur, { status: "고치는 중", at: Date.now(), history: (cur.history || []).concat([{ data: prev, feedback: fb, section: section || "", at: Date.now() }]).slice(-10) });
    write(id, st);
    const prompt = "# 프로젝트 정보\n" + briefText(id) + "\n\n# 지금 기획안 (JSON)\n" + JSON.stringify(prev) +
      "\n\n# 사용자 피드백" + (secName ? " — '" + secName + "' 항목에 대해" : " — 기획안 전체에 대해") + "\n" + fb +
      "\n\n피드백을 반영해 기획안을 고쳐라. " + (secName ? "'" + secName + "'(" + section + ") 항목만 고치고 나머지 항목은 글자 하나 바꾸지 말고 그대로 둔다." : "피드백과 관계없는 부분은 그대로 둔다.") + " 같은 JSON 형식 전체를 답한다.";
    const run = k === "claude" ? () => planner.runPrompt(prompt, { cwd: projDir(id), rules: RULES, timeoutMs: 300000 })
      : k === "gpt" ? () => codex.exec(RULES + "\n\n" + prompt, { cwd: projDir(id) })
      : () => gemini.ask(RULES + "\n\n" + prompt, {});
    run().then((text) => {
      const s2 = read(id), p2 = s2.plans[k] || {}; let data = null;
      try { data = parse(text); } catch {}
      if (data && secName) { const keep = Object.assign({}, prev); keep[section] = data[section] != null ? data[section] : prev[section]; data = keep; }
      s2.plans[k] = Object.assign({}, p2, data ? { status: "완료", data, at: Date.now(), revised: (p2.revised || 0) + 1 } : { status: "완료", data: prev, at: Date.now(), error: "고친 안을 정리하지 못해 이전 안을 그대로 두었어요." });
      write(id, s2); progress({ type: "plan2", id, engine: k });
    }).catch((e) => { const s2 = read(id); s2.plans[k] = Object.assign({}, s2.plans[k], { status: "완료", data: prev, error: "고치지 못했어요: " + String(e.message || e).slice(0, 200) }); write(id, s2); progress({ type: "plan2", id, engine: k }); });
    return read(id);
  });
  handle("plan2:undo", ({ id, engine }) => {
    const st = read(id), cur = st.plans[engine]; const h = cur && (cur.history || []).slice(-1)[0];
    if (!h) throw new Error("되돌릴 이전 안이 없어요.");
    st.plans[engine] = Object.assign({}, cur, { data: h.data, history: cur.history.slice(0, -1), at: Date.now(), error: "" }); write(id, st); return read(id);
  });
  handle("plan2:pick", ({ id, picks }) => { const st = read(id); st.picks = picks || {}; write(id, st); return st; });

  // 합친 기획서 만들기 (고른 엔진의 항목)
  function merged(id, title) {
    const st = read(id), pk = st.picks || {}, plans = st.plans || {};
    const from = (sec) => { const k = pk[sec] || Object.keys(plans).find((x) => plans[x] && plans[x].data); return k && plans[k] && plans[k].data ? { k, v: plans[k].data[sec], d: plans[k].data } : null; };
    const t = from("concept");
    const sections = SECTIONS.map(([sec, h]) => { const f = from(sec); return { sec, h, from: f ? ENG[f.k] : "", v: f ? f.v : "" }; });
    // ② 스토리 · 콘티의 스토리를 컨셉 다음에 (기획서에 이야기가 들어가게)
    let c = null; try { c = JSON.parse(fs.readFileSync(path.join(projDir(id), "00_plan", "conti.json"), "utf8")); } catch {}
    if (c && String(c.synopsis || "").trim()) sections.splice(1, 0, { sec: "story", h: "스토리", from: c.source === "studio" ? "스토리 · 콘티" : "플로우 데스크", v: c.synopsis });
    return { title: title || (t && t.d.title) || (c && c.title) || "기획서", sections, points: (t && t.d.points) || [] };
  }
  handle("plan2:merged", ({ id, title }) => merged(id, title));
  // ---------- ② 스토리 · 콘티 (기획 원본은 00_plan/conti.json 하나 — 플로우 데스크도 같은 파일을 쓴다) ----------
  const contiFile = (id) => path.join(dir(id), "conti.json");
  const readConti = (id) => { try { return JSON.parse(fs.readFileSync(contiFile(id), "utf8")); } catch { return null; } };
  handle("plan2:conti", ({ id }) => ({ conti: readConti(id), job: read(id).contiJob || null }));
  handle("plan2:toConti", ({ id, note }) => {
    const st = read(id), doc = merged(id);
    if (!doc.sections.some((x) => x.v && (Array.isArray(x.v) ? x.v.length : String(x.v).trim()))) throw new Error("먼저 ① 안 비교에서 기획안을 받아 주세요.");
    st.contiJob = { status: "작성 중", at: Date.now() }; write(id, st); progress({ type: "plan2", id, engine: "conti" });
    let pj = {}; try { pj = JSON.parse(fs.readFileSync(path.join(projDir(id), "project.json"), "utf8")); } catch {}
    let notes = ""; try { notes = (JSON.parse(fs.readFileSync(path.join(projDir(id), "04_generate", "directing.json"), "utf8")).notes || []).filter((n) => n.active !== false).map((n, i) => "- " + (i === 0 ? "(최신) " : "") + n.text).join("\n"); } catch {}
    const secs = Number(pj.seconds) || 0, n = Math.max(3, Math.min(12, Math.round((secs || 30) / 6)));
    const R = require("./autopilot").PLAN_RULES + "\n이번에는 아래 '고른 기획안'이 원본이다. 그 컨셉 · 구성안 · 영상 연출을 바꾸지 말고, 관객이 보게 될 이야기(synopsis)와 장면별 콘티로 풀어 쓴다. 구성안의 시간 배분을 따른다.";
    const prompt = "## 프로젝트\n" + JSON.stringify({ name: pj.name, field: pj.field, ratio: pj.ratio, screen: pj.screen, seconds: pj.seconds, intent: pj.intent, must: pj.must, avoid: pj.avoid }) +
      (notes ? "\n\n## 디렉션 (위가 최신 — 서로 다르면 위의 것이 우선)\n" + notes : "") +
      "\n\n## 고른 기획안 (기획 스튜디오 ① 안 비교에서 고른 항목)\n" + JSON.stringify({ title: doc.title, sections: doc.sections.map((x) => ({ 항목: x.h, 작성: x.from, 내용: x.v })) }) +
      (note ? "\n\n## 이번 요청\n" + note : "") + "\n\n## 조건\n화면 비율 " + (pj.ratio || "16:9") + (secs ? " · 총 " + secs + "초" : "") + " · 장면 " + n + "개 안팎. 프로젝트 폴더의 00_source · 레퍼런스가 있으면 함께 참고.";
    invoke("planner:ask", { id, rules: R, prompt }).then((r) => {
      let j; try { j = parse(r.text); } catch { throw new Error("답을 정리하지 못했어요. 다시 눌러 주세요."); }
      const sc = (Array.isArray(j.scenes) ? j.scenes : []).slice(0, 12);
      if (!sc.length) throw new Error("장면을 만들지 못했어요. 다시 눌러 주세요.");
      const old = readConti(id); if (old) { try { fs.writeFileSync(path.join(dir(id), "콘티_이전_" + new Date().toISOString().slice(2, 16).replace(/[-:T]/g, "") + ".json"), JSON.stringify(old, null, 2), "utf8"); } catch {} }
      const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
      const md = ["# " + (j.title || doc.title || "기획안"), "", j.logline ? "> " + j.logline : "", "", "## 콘셉트", j.concept || "", "", j.synopsis ? "## 스토리\n" + j.synopsis + "\n" : "", "## 톤", j.tone || "", "", "## 장면 구성",
        ...sc.map((x, i) => "### " + (i + 1) + ". " + (x.title || "") + (x.seconds ? " (" + x.seconds + "초)" : "") + "\n- 내용: " + (x.content || "") + "\n- 화면: " + (x.visual || "") + (x.caption ? "\n- 자막: " + x.caption : "") + (x.narration ? "\n- 내레이션: " + x.narration : "") + (x.sound ? "\n- 음향: " + x.sound : "") + (x.motion ? "\n- 움직임: " + x.motion : ""))].join("\n");
      const name = unique(dir(id), "기획안_" + stamp, ".md"); fs.writeFileSync(path.join(dir(id), name), md, "utf8");
      fs.writeFileSync(contiFile(id), JSON.stringify({ at: Date.now(), source: "studio", picks: read(id).picks || {}, file: name, title: j.title || doc.title || "", logline: j.logline || "", concept: j.concept || "", synopsis: j.synopsis || "", tone: j.tone || "", acts: j.acts || [], scenes: sc, questions: j.questions || [], trends: j.trends || [] }, null, 2), "utf8");
      const s2 = read(id); s2.contiJob = { status: "완료", at: Date.now() }; write(id, s2); progress({ type: "plan2", id, engine: "conti" });
    }).catch((e) => { const s2 = read(id); s2.contiJob = { status: "실패", error: String(e.message || e).slice(0, 300), at: Date.now() }; write(id, s2); progress({ type: "plan2", id, engine: "conti" }); });
    return read(id);
  });
  const unique = (d, base, ext) => { let n = base + ext, i = 1; while (fs.existsSync(path.join(d, n))) n = base + "_v" + ++i + ext; return n; };
  const rowsOf = (v) => Array.isArray(v) ? v : [];
  const textOf = (v) => (Array.isArray(v) ? v.map((r) => Object.values(r).join(" · ")).join("\n") : String(v || ""));

  // ---------- 기획서 페이퍼 디자인 (HYPERSTAGE 양식 톤 · 프리텐다드 · 가로 16:9 / 세로 A4) ----------
  const EN = { story: "Story", concept: "Concept", runorder: "Run Order", video: "Visual Direction", stage: "Stage · LED", schedule: "Schedule", budget: "Budget" };
  const hx = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function fontFace(fontUrl) {
    if (fontUrl) return '@font-face{font-family:"Pretendard";src:url("' + fontUrl + '") format("woff2-variations");font-weight:45 920}';
    try { const f = path.join(__dirname, "renderer", "fonts", "PretendardVariable.woff2"); return '@font-face{font-family:"Pretendard";src:url(data:font/woff2;base64,' + fs.readFileSync(f).toString("base64") + ') format("woff2-variations");font-weight:45 920}'; } catch { return ""; }
  }
  // 스토리보드 컷: 생성 리스트에서 장면마다 A컷(없으면 최근 이미지) · 제목 · 설명
  function boardCuts(id, local) {
    try {
      const pd = workspace().projDir(id), g = JSON.parse(fs.readFileSync(path.join(pd, "04_generate", "genlist.json"), "utf8"));
      return (g.items || []).map((it, i) => {
        const rs = it.results || [], a = rs.slice().reverse().find((r) => r.aFile), r = a || rs[rs.length - 1];
        const f = r ? (a ? path.join(pd, "01_concept", a.aFile) : path.join(pd, "04_generate", r.file || "")) : "";
        const ok = f && fs.existsSync(f);
        return { n: i + 1, title: it.title || "장면 " + (i + 1), desc: it.desc || "", sec: it.seconds || "", img: ok ? (local ? "file:///" + f.replace(/\\/g, "/").replace(/^\/+/, "") : "/file?p=" + encodeURIComponent(f)) : "", file: ok ? f : "" };
      });
    } catch { return []; }
  }
  // 덱 재료: 기획안 + 제작 리스트(개요 · 제작물 · 확인할 것) + 스토리보드 콘티(스토리보드 탭 → 없으면 생성 리스트의 A컷)
  const DESIGN = require("./plandesign");
  function deckFor(id, title, local, orient) {
    const doc = merged(id, title), pd = workspace().projDir(id);
    const rj = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
    const plan = rj(path.join(pd, "worklist.json"), {}) || {};
    const url = (f) => (local ? "file:///" + f.replace(/\\/g, "/").replace(/^\/+/, "") : "/file?p=" + encodeURIComponent(f));
    let cuts = [];
    const board = rj(path.join(pd, "02_storyboard", "storyboard.json"), null);
    if (board && Array.isArray(board.sections)) {
      let n = 0;
      for (const sec of board.sections) for (const c of sec.cuts || []) {
        const f = c.image ? path.resolve(pd, "02_storyboard", c.image) : "", ok = f && fs.existsSync(f);
        if (!ok && !clean(c.description) && !clean(c.title)) continue;
        n++; cuts.push({ n, title: clean(c.title).replace(/^\d+\.\s*$/, "") || "장면 " + n, desc: clean(c.description), sec: c.seconds || "", camera: clean(c.camera), sound: clean(c.sound || c.audio), img: ok ? url(f) : "", file: ok ? f : "", group: clean(sec.heading || sec.program) });
      }
    }
    if (!cuts.length) {
      // 스토리 · 콘티가 있으면 그 장면 순서·글로, 그림은 같은 제목(없으면 같은 순서)의 생성 장면 A컷에서
      const ct = rj(path.join(pd, "00_plan", "conti.json"), null), gen = boardCuts(id, local);
      if (ct && Array.isArray(ct.scenes) && ct.scenes.length) {
        const norm = (t) => String(t || "").replace(/[\s·,.!?'"“”‘’—\-_()]+/g, "").toLowerCase(), used = new Set();
        cuts = ct.scenes.map((x, i) => {
          let g = gen.find((y) => !used.has(y.n) && norm(y.title) && norm(y.title) === norm(x.title)); if (!g && gen.length === ct.scenes.length) g = gen[i]; if (g) used.add(g.n);
          return { n: i + 1, title: clean(x.title) || "장면 " + (i + 1), desc: [clean(x.content), clean(x.visual)].filter(Boolean).join(" — "), sec: x.seconds || "", camera: clean(x.motion), sound: [clean(x.narration) && "내레이션: " + clean(x.narration), clean(x.caption) && "자막: " + clean(x.caption), clean(x.sound)].filter(Boolean).join(" · "), img: g && g.file ? url(g.file) : "", file: g && g.file ? g.file : "" };
        });
      } else cuts = gen.map((c) => Object.assign(c, { img: c.file ? url(c.file) : "" }));
    }
    const ex = { orient, project: pname(id), cuts, items: plan.items || [], overview: plan.overview || {}, questions: plan.questions || [] };
    return { doc, ex, pages: DESIGN.buildDeck(doc, ex) };
  }
  const clean = (t) => String(t == null ? "" : t).trim();
  function pptToPdf(src, out) {
    return new Promise((res, rej) => {
      const ps = 'try { $a = New-Object -ComObject PowerPoint.Application; $p = $a.Presentations.Open("' + src.replace(/"/g, '""') + '", $true, $false, $false); $p.SaveAs("' + out.replace(/"/g, '""') + '", 32); $p.Close(); $a.Quit(); exit 0 } catch { exit 1 }';
      const ch = require("child_process").spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], { windowsHide: true });
      const t = setTimeout(() => { try { ch.kill(); } catch {} rej(new Error("시간 초과")); }, 90000);
      ch.on("close", (c) => { clearTimeout(t); c === 0 ? res() : rej(new Error("PowerPoint 변환 실패")); }); ch.on("error", (e) => { clearTimeout(t); rej(e); });
    });
  }
  // 회사 PPT 양식: 프리셋의 '하이퍼스테이지_기본'(없으면 첫 양식) → 없으면 앱에 들어 있는 기본 양식
  const TPL = require("./plantemplate");
  function tplPath() {
    try { const ws = workspace(), l = ws.listTemplates(); const n = l.find((x) => /하이퍼스테이지/.test(x)) || l[0]; if (n && fs.existsSync(ws.templatePath(n))) return ws.templatePath(n); } catch {}
    for (const b of [process.resourcesPath && path.join(process.resourcesPath, "resources"), path.join(__dirname, "..", "resources")].filter(Boolean)) { const f = path.join(b, "starter", "프리셋", "PPT양식", "하이퍼스테이지_기본", "template.pptx"); if (fs.existsSync(f)) return f; }
    return "";
  }
  let tplCache = null;
  async function tplAssets() {
    const f = tplPath(); if (!f) return {};
    const st = fs.statSync(f); if (tplCache && tplCache.key === f + st.mtimeMs) return tplCache.v;
    const zip = await require("jszip").loadAsync(fs.readFileSync(f)), du = async (p) => (zip.file(p) ? "data:image/png;base64," + (await zip.file(p).async("base64")) : "");
    const end = zip.file("ppt/slides/slide4.xml") ? await zip.file("ppt/slides/slide4.xml").async("string") : "";
    const paras = [...end.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)].map((m) => [...m[1].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((x) => x[1]).join("")).filter((t) => t && !/감사합니다|^Address$/.test(t));
    const v = { logo: await du("ppt/media/image1.png"), logoBig: await du("ppt/media/image2.png"), address: paras.join("\n") };
    tplCache = { key: f + st.mtimeMs, v }; return v;
  }
  const pname = (id) => { try { return workspace().readProjectMeta(id).name || id; } catch { return id; } };
  // ---------- 페이퍼 스튜디오: 디자인(테마)·폰트·배치·로고·글 고치기 ----------
  const PS = require("./paperstudio");
  const cfgFile = (id) => path.join(dir(id), "paper_settings.json");
  const readCfg = (id) => { try { return JSON.parse(fs.readFileSync(cfgFile(id), "utf8")); } catch { return { theme: "mono", edits: {}, layouts: {} }; } };
  const writeCfg = (id, c) => { fs.writeFileSync(cfgFile(id), JSON.stringify(c, null, 2), "utf8"); return c; };
  handle("plan2:paperCfg", ({ id }) => Object.assign(readCfg(id), { themes: PS.THEMES.map((t) => ({ id: t.id, name: t.name, desc: t.desc, accent: t.accent || "#404040", bg: t.bg || "#fff", ink: t.ink || "#333", font: t.font })), fonts: Object.entries(PS.FONTS).map(([k, f]) => ({ id: k, name: f.name, family: f.family, css: f.css })), layoutNames: PS.LAYOUTS }));
  handle("plan2:paperSet", ({ id, patch }) => { const c = readCfg(id); for (const k of ["theme", "font", "bodyFont", "accent", "company"]) if (patch && patch[k] !== undefined) c[k] = patch[k]; if (patch && patch.layout) { c.layouts = c.layouts || {}; c.layouts[patch.layout.i] = patch.layout.v; } if (patch && patch.resetEdits) c.edits = {}; return writeCfg(id, c); });
  handle("plan2:paperStyle", ({ id, key, st }) => { const c = readCfg(id); c.styles = c.styles || {}; const s0 = st || {}; const clean = {}; if (s0.fs && s0.fs !== 1) clean.fs = Math.max(0.3, Math.min(4, +s0.fs)); if (s0.dx) clean.dx = +s0.dx; if (s0.dy) clean.dy = +s0.dy; if (s0.font && PS.FONTS[s0.font]) clean.font = s0.font; if (s0.w) clean.w = +s0.w; if (Object.keys(clean).length) c.styles[String(key)] = clean; else delete c.styles[String(key)]; return writeCfg(id, c); });
  handle("plan2:paperEdit", ({ id, key, text }) => { const c = readCfg(id); c.edits = c.edits || {}; c.edits[String(key)] = String(text == null ? "" : text); return writeCfg(id, c); });
  handle("plan2:paperLogo", ({ id, file, clear }) => {
    const c = readCfg(id);
    if (clear) { delete c.logo; return writeCfg(id, c); }
    if (!file || !fs.existsSync(file)) throw new Error("로고 파일을 찾지 못했어요.");
    const ext = path.extname(file).toLowerCase(), mime = ext === ".svg" ? "image/svg+xml" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/png";
    if (fs.statSync(file).size > 3e6) throw new Error("로고 파일이 너무 커요 (3MB 이하).");
    c.logo = "data:" + mime + ";base64," + fs.readFileSync(file).toString("base64"); return writeCfg(id, c);
  });
  // AI 디자인 모드: 내용(장마다 글 양·이미지 수)을 보고 테마·폰트·포인트 색과 장마다 배치를 스스로 고른다
  handle("plan2:paperAi", async ({ id, title, note }) => {
    const dk = deckFor(id, title, false, "landscape"), slides = TPL.slidesFor(dk.pages, { project: dk.ex.project, kk });
    const sum = slides.map((sd, i) => ({ i, kind: sd.kind, heading: sd.heading || sd.title || "", chars: String((sd.program || "") + (sd.desc || "")).length, images: (sd.images || []).length, table: sd.table ? sd.table.rows.length : 0 })).filter((x) => x.kind === "content");
    const R = "너는 기획서 편집 디자이너다. 장마다 글 양과 이미지 수를 보고 읽기 쉽고 아름다운 배치를 고른다. JSON만 답한다: {\"theme\":\"" + PS.THEMES.filter((t) => t.id !== "company").map((t) => t.id).join("|") + "\",\"font\":\"" + Object.keys(PS.FONTS).join("|") + "\",\"bodyFont\":\"(본문 폰트, 같으면 빈 문자열)\",\"accent\":\"#RRGGBB\",\"layouts\":{\"장번호\":\"top|side|hero|cards|text\"},\"why\":\"한국어 한두 문장\"}\n" +
      "배치 규칙: 글이 많고 이미지가 없으면 text, 글이 짧고 이미지 1장이면 hero나 side, 이미지 3장 이상이면 top이나 cards, 표가 있으면 text. 연속한 장이 같은 배치만 되지 않게 리듬을 준다. 공연·영상 회사의 기획서답게 고급스럽게.";
    // 사용자가 고른 기획 AI(Claude·ChatGPT·Gemini)로
    const r = (await invoke("planner:ask", { id, rules: R, prompt: "프로젝트: " + dk.ex.project + "\n" + (note ? "요청: " + note + "\n" : "") + "장 목록: " + JSON.stringify(sum) })).text;
    const j = parse(r), c = readCfg(id);
    if (PS.THEMES.some((t) => t.id === j.theme)) c.theme = j.theme;
    if (PS.FONTS[j.font]) c.font = j.font;
    c.bodyFont = PS.FONTS[j.bodyFont] ? j.bodyFont : "";
    if (/^#[0-9a-f]{6}$/i.test(j.accent || "")) c.accent = j.accent;
    c.layouts = {}; for (const [k, v] of Object.entries(j.layouts || {})) if (PS.LAYOUTS[v]) c.layouts[k] = v;
    c.aiWhy = String(j.why || ""); return writeCfg(id, c);
  });
  handle("plan2:paperExport", async ({ id, title, format }) => {
    const d = dir(id), doc = merged(id, title), base = "기획서_" + String(doc.title).replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
    const r = await (handlers_paper)({ id, title, orient: "landscape", company: "", inline: true });
    if (format === "html") { const out = path.join(d, unique(d, base, ".html")); fs.writeFileSync(out, r.html, "utf8"); return { path: out, name: path.basename(out) }; }
    let electron = null; try { electron = require("electron"); } catch {}
    if (!electron || !electron.BrowserWindow) throw new Error("PDF 저장은 설치한 앱에서만 됩니다");
    const os = require("os"), tmp = path.join(os.tmpdir(), "hf-paper-" + Date.now() + ".html"); fs.writeFileSync(tmp, r.html, "utf8");
    const win = new electron.BrowserWindow({ show: false, width: 1400, height: 900, webPreferences: { sandbox: true } });
    try {
      await win.loadFile(tmp); await new Promise((ok) => setTimeout(ok, 2500)); // 폰트·이미지·글 맞춤이 끝나도록
      const pdf = await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, margins: { marginType: "none" } });
      const out = path.join(d, unique(d, base, ".pdf")); fs.writeFileSync(out, pdf); return { path: out, name: path.basename(out) };
    } finally { try { win.destroy(); } catch {} try { fs.unlinkSync(tmp); } catch {} }
  });
  const handlers_paper = async ({ id, orient, company, fontUrl, title, editable, inline }) => {
    const cfg = readCfg(id), dk = deckFor(id, title, !!inline, orient);
    if ((cfg.theme || "mono") === "company" && tplPath()) return { html: TPL.renderTemplateHtml(dk.pages, Object.assign({ project: dk.ex.project, fontFace: fontFace(inline ? "" : fontUrl), kk }, await tplAssets())) };
    const slides = TPL.slidesFor(dk.pages, { project: dk.ex.project, kk });
    const ta = tplPath() ? await tplAssets().catch(() => ({})) : {};
    return { html: PS.renderHtml(slides, Object.assign({}, cfg, { theme: cfg.theme === "company" ? "mono" : cfg.theme, orient: orient === "portrait" ? "portrait" : "landscape" }), { fontFace: fontFace(inline ? "" : fontUrl), company: cfg.company || company || "", address: ta.address || "", editable: !!editable }) };
  };
  handle("plan2:paper", async (a) => handlers_paper(a));
  handle("plan2:paperOld", async ({ id, orient, company, fontUrl, title }) => {
    const doc = merged(id, title);
    const dk = deckFor(id, title, false, orient);
    if (tplPath()) return { html: TPL.renderTemplateHtml(dk.pages, Object.assign({ project: dk.ex.project, fontFace: fontFace(fontUrl), kk }, await tplAssets())) };
    return { html: DESIGN.renderHtml(dk.pages, { orient, company, project: dk.ex.project, fontFace: fontFace(fontUrl), kk }) };
  });
  handle("plan2:export", async ({ id, format, title, company, orient }) => {
    const doc = merged(id, title), d = dir(id), base = "기획서_" + String(doc.title).replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
    if (format === "md") {
      const md = ["# " + doc.title, company ? "_" + company + "_" : "", ""].concat(doc.sections.flatMap((s) => ["## " + s.h, Array.isArray(s.v) ? s.v.map((r) => "- " + Object.values(r).join(" | ")).join("\n") : String(s.v || "[확인 필요]"), ""])).join("\n");
      const out = path.join(d, unique(d, base, ".md")); fs.writeFileSync(out, md, "utf8"); return { path: out, name: path.basename(out) };
    }
    const L = orient !== "portrait", cuts = boardCuts(id, true).filter((c) => c.file || c.desc), co = String(company || "").toUpperCase();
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
    if (format === "pptx" || format === "pdf") {
      const dk = deckFor(id, title, true, L ? "landscape" : "portrait"), o = { orient: L ? "landscape" : "portrait", company, project: dk.ex.project, kk };
      const tp = tplPath();
      if (format === "pptx") { const out = path.join(d, unique(d, base, ".pptx")); if (tp) await TPL.renderTemplatePptx(dk.pages, o, tp, out); else await DESIGN.renderPptx(dk.pages, o, require("pptxgenjs"), out); return { path: out, name: path.basename(out) }; }
      // PDF: 윈도우에 PowerPoint가 있으면 양식 PPTX를 그대로 PDF로 (가장 정확), 아니면 같은 모양의 페이지로
      if (tp && process.platform === "win32") {
        const os = require("os"), tmpP = path.join(os.tmpdir(), "hf-plan-" + Date.now() + ".pptx"), outPdf = path.join(d, unique(d, base, ".pdf"));
        try { await TPL.renderTemplatePptx(dk.pages, o, tp, tmpP); await pptToPdf(tmpP, outPdf); if (fs.existsSync(outPdf)) return { path: outPdf, name: path.basename(outPdf) }; } catch {} finally { try { fs.unlinkSync(tmpP); } catch {} }
      }
      let electron = null; try { electron = require("electron"); } catch {}
      if (!electron || !electron.BrowserWindow) throw new Error("PDF 저장은 설치한 앱에서만 됩니다");
      const html = (tp ? TPL.renderTemplateHtml(dk.pages, Object.assign({ fontFace: fontFace() }, o, await tplAssets())) : DESIGN.renderHtml(dk.pages, Object.assign({ fontFace: fontFace() }, o))).replace("@media screen{", "@media nothing{");
      const os = require("os"), tmp = path.join(os.tmpdir(), "hf-plan-" + Date.now() + ".html"); fs.writeFileSync(tmp, html, "utf8");
      const win = new electron.BrowserWindow({ show: false, webPreferences: { sandbox: true } });
      try { await win.loadFile(tmp); await new Promise((r) => setTimeout(r, 500)); const pdf = await win.webContents.printToPDF({ pageSize: tp ? { width: 13.333, height: 7.5 } : L ? { width: 11.6929, height: 6.5772 } : "A4", printBackground: true, margins: { marginType: "none" }, preferCSSPageSize: true }); const out = path.join(d, unique(d, base, ".pdf")); fs.writeFileSync(out, pdf); return { path: out, name: path.basename(out) }; }
      finally { try { win.destroy(); } catch {} try { fs.unlinkSync(tmp); } catch {} }
    }
    throw new Error("지원하지 않는 형식: " + format);
  });
};
