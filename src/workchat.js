// ---------- 작업 채팅: 화면 아래 채팅창 하나로 모든 지시 ----------
// 일 지시 → (프로젝트가 없으면 만들고) 아트디렉터에게 넘김 / 질문 → AI 도우미 / 파일 찾기 → 공유 폴더 색인 검색
// 대화는 PC 앱 데이터 폴더의 작업채팅.json 한 곳에 쌓인다 (프로젝트와 상관없이 한 줄기).
const fs = require("fs");
const path = require("path");
const { appDataDir } = require("./platform");

module.exports = function ({ handle, invoke, progress, workspace }) {
  const FILE = appDataDir("작업채팅.json");
  const read = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return []; } };
  const write = (a) => { try { fs.writeFileSync(FILE, JSON.stringify(a.slice(-400), null, 1), "utf8"); } catch {} };
  const now = () => new Date().toISOString();
  const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const push = (m) => { const a = read(); a.push(Object.assign({ id: nid(), at: now() }, m)); write(a); progress({ type: "wchat" }); return a; };
  const patch = (id, fn) => { const a = read(), m = a.find((x) => x.id === id); if (m) { fn(m); write(a); progress({ type: "wchat" }); } };

  // 무엇을 하려는 말인지: 코드로 빠르게 가른다 (AI 호출 한 번 아끼기)
  const PATH_RE = /([A-Za-z]:\\[^\n"<>|?*]+|\\\\[^\n"<>|?*]+|\/(?:Volumes|Users|mnt|home)\/[^\n"<>|?*]+)/;
  function intent(t) {
    const s = t.replace(/\s+/g, " ").trim();
    if (PATH_RE.test(s)) return "folder";
    if (/^(진행해|진행\s*해\s*줘|진행시켜|시작해|시작\s*해\s*줘|ㄱㄱ|고고|go)[.! ~]*$/i.test(s) || /리스트\s*(대로|순서대로)\s*(진행|시작)/.test(s)) return "go";
    if (/((자료|폴더|파일).*(분석|정리|읽고|보고).*(리스트|목록|작업)|(작업|제작)\s*리스트\s*(만들|뽑|정리|짜)|자료\s*분석)/.test(s)) return "analyze";
    if (/(찾아|어디\s*있|어딨|검색해|찾기)/.test(s) && /(파일|자료|문서|폴더|사진|이미지|영상|psd|ai\b|pdf|pptx?|xlsx?|hwp|mp4|mov|도면|로고|시안)/i.test(s)) return "find";
    if (/^(새\s*프로젝트|새로운\s*프로젝트|프로젝트\s*만들)/.test(s)) return "new";
    if (/(보여\s*줘|보여\s*주세요|열어\s*줘|열어\s*주세요|띄워\s*줘|보자)/.test(s) && !/(만들어|그려|바꿔|고쳐|수정)/.test(s)) return "show";
    const ask = /[?？]\s*$/.test(s) || /(왜\s|왜$|어떻게|뭐야|뭔가요|무엇|알려\s*줘|설명해|가능해|될까|되나요|맞아\??$|상태\s*(는|가)?|어디까지)/.test(s);
    const act = /(만들어|그려|진행|바꿔|고쳐|수정해|추가해|다시|해\s*줘|해줘|하자|시작해|정리해|뽑아|늘려|줄여|빼\s*줘|넣어)/.test(s);
    if (ask && !act) return "ask";
    return "work";
  }

  // 말 속에 이미 있는 프로젝트 이름이 들어 있으면 그 프로젝트로 (새로 만들지 않는다)
  async function matchProject(text) {
    let list = []; try { list = await invoke("projects:list", {}); } catch { return null; }
    const flat = text.replace(/\s+/g, "");
    let best = null, bestScore = 0;
    for (const p of list) {
      const toks = String(p.name || p.id).split(/[_\s·\-()]+/).filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !/^(뮤지컬|공연|영상|프로젝트|작업|테스트|시험)$/.test(w));
      const full = String(p.name || "").replace(/[\s_·\-()]+/g, "");
      const sc = full.length >= 2 && flat.includes(full) ? 100 + full.length : toks.filter((w) => flat.includes(w)).reduce((a, w) => a + w.length, 0);
      if (sc > bestScore) { bestScore = sc; best = p; }
    }
    return bestScore >= 2 ? best : null;
  }

  const MODE_WORDS = [["stage3d", /(무대|도면|3d|조명|트러스)/i], ["video", /(영상|비디오|움직|모션|클립)/], ["plan", /(자료|제작\s*리스트|기획서|정리)/], ["image", /./]];
  async function newProjectFor(text) {
    let name = "", mode = "";
    try {
      const r = await invoke("planner:ask", { id: null, rules: "너는 프로젝트 이름을 짓는다. JSON 한 줄만 답한다: {\"name\":\"짧은 한국어 이름(공백 대신 밑줄 가능, 20자 이내)\",\"mode\":\"image|video|stage3d|plan\"}", prompt: "사용자 지시: " + text });
      const m = /\{[\s\S]*\}/.exec(r.text || ""); if (m) { const j = JSON.parse(m[0]); name = String(j.name || "").trim(); mode = j.mode; }
    } catch {}
    if (!name) name = text.replace(/[^\w가-힣\s]/g, " ").trim().split(/\s+/).slice(0, 3).join("_").slice(0, 20) || "새 작업";
    if (!["image", "video", "stage3d", "plan"].includes(mode)) mode = (MODE_WORDS.find(([, re]) => re.test(text)) || ["image"])[0];
    const id = await invoke("project:create", { data: { name, mode, method: "ai", genre: "", styles: [], intent: text } });
    return { id, name, mode };
  }

  // 작업 폴더 자료 → 산출물 목록 (앱과 같은 형식, 예전 것은 보관)
  async function analyze(pid) {
    const old = await invoke("project:read", { id: pid }).then((d) => d.plan).catch(() => null);
    const out = await invoke("plan:analyze", { id: pid, look: null, memo: (old && old.memo) || "" });
    if (old && old.items && old.items.length) await invoke("plan:backup", { id: pid, plan: old }).catch(() => {});
    const nid6 = () => Math.random().toString(36).slice(2, 8);
    const plan = { overview: out.overview || {}, questions: out.questions || [], items: (out.items || []).map((it) => Object.assign({ status: "대기", memo: "" }, it, { id: it.id || nid6() })), memo: (old && old.memo) || "", analyzedAt: now(), tool: out.tool || "", skipped: out.skipped || [] };
    await invoke("plan:save", { id: pid, plan });
    const list = plan.items.slice(0, 10).map((it, i) => (i + 1) + ". " + [it.name, it.category, it.duration].filter(Boolean).join(" · ")).join("\n");
    return "작업 폴더 자료를 읽고 산출물 목록 " + plan.items.length + "개를 만들었어요.\n" + list + (plan.items.length > 10 ? "\n…" : "") +
      (plan.questions.length ? "\n\n클라이언트에게 확인할 것 " + plan.questions.length + "개도 정리해 뒀어요." : "") + (plan.skipped.length ? "\n못 읽은 파일: " + plan.skipped.slice(0, 5).join(", ") : "") +
      "\n\n'진행해'라고 하시면 목록 순서대로 컷을 구성하고, 생성 전에는 승인을 받을게요.";
  }
  handle("work:history", () => read());
  handle("work:clear", () => { write([]); progress({ type: "wchat" }); return []; });

  handle("work:send", async ({ pid, text, logs, files }) => {
    text = String(text || "").trim();
    files = (Array.isArray(files) ? files : []).filter((f) => f && f.path).slice(0, 20);
    if (!text && files.length) text = "첨부한 파일 확인해 줘";
    if (!text) throw new Error("할 말을 적어 주세요.");
    const kind = intent(text);
    const um = push({ role: "user", text, pid: pid || null, kind, files: files.map((f) => ({ name: f.name || require("path").basename(f.path) })) });
    // 첨부 파일을 프로덕션에 넣는다 (이미지 → 레퍼런스, 문서 → 00_자료) — 지시문에 어디 넣었는지 덧붙인다
    const attachTo = async (p) => {
      if (!files.length || !p) return "";
      try {
        const r = await invoke("project:addMaterials", { id: p, paths: files.map((f) => f.path) });
        const names = [].concat((r.refs || []).map((x) => "레퍼런스/" + require("path").basename(x)), (r.materials || []).map((x) => "00_자료/" + require("path").basename(x)));
        return names.length ? "\n\n[첨부 파일 " + names.length + "개 — 이 프로덕션에 넣어 둠: " + names.join(", ") + "]" : "";
      } catch (e) { return "\n\n[첨부 파일을 넣지 못함: " + (e.message || e) + "]"; }
    };
    const me = um[um.length - 1];
    const reply = (m) => push(Object.assign({ role: "assistant", pid: pid || null, re: me.id }, m));
    try {
      if (kind === "find") {
        let r = null;
        try { r = await invoke("share:find", { text }); } catch (e) { return reply({ text: e.message || String(e) }); }
        return reply({ text: r.summary, files: r.files || [] });
      }
      if (kind === "folder") {
        // 경로 뒤에 붙은 말("…폴더로 작업해")은 실제로 있는 폴더가 될 때까지 뒤에서부터 덜어낸다
        let folder = PATH_RE.exec(text)[1].trim().replace(/[\s.。]+$/, "");
        const isDir = (f) => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };
        while (!isDir(folder) && /\s/.test(folder)) folder = folder.replace(/\s+\S*$/, "");
        folder = folder.replace(/(폴더|폴더로|로|에서)$/, "");
        if (!isDir(folder)) return reply({ text: "그 폴더를 이 PC에서 찾지 못했어요. 탐색기 주소창의 경로를 그대로 붙여 넣어 주세요." });
        let made = null;
        if (!pid) { made = await newProjectFor(text.replace(PATH_RE, " ").trim() || require("path").basename(folder)); pid = made.id; patch(me.id, (m) => { m.pid = pid; }); }
        await invoke("project:setFolder", { id: pid, folder });
        await attachTo(pid);
        let msg = (made ? "'" + made.name + "' 프로덕션을 만들고 " : "") + "작업 폴더를 연결했어요: " + folder;
        try { msg += "\n\n" + (await analyze(pid)); } catch (e) { msg += "\n\n자료를 읽지 못했어요: " + (e.message || e); }
        return reply({ pid, text: msg, opened: made ? pid : null });
      }
      if (kind === "analyze") {
        if (!pid) return reply({ text: "어느 프로덕션의 자료를 볼까요? 프로덕션을 열거나, 작업 폴더 경로를 같이 적어 주세요. 예) \\\\SERVER\\share\\2026 목포 야행 폴더로 작업해" });
        await attachTo(pid);
        return reply({ pid, text: await analyze(pid) });
      }
      if (kind === "go") {
        if (!pid) return reply({ text: "어느 프로덕션을 진행할까요? 프로덕션을 열거나 채팅 위의 대상을 골라 주세요." });
        text = "제작 리스트(없으면 지금 브리프)를 바탕으로 필요한 장면을 순서대로 만들고, 그릴 준비가 되면 확인을 받아서 그려줘.";
      }
      if (kind === "show") {
        const hit = pid ? { id: pid } : await matchProject(text);
        if (hit) return reply({ pid: hit.id, opened: hit.id, text: "'" + (hit.name || hit.id) + "' 프로덕션을 열었어요." });
        return reply({ text: "어느 프로덕션인지 찾지 못했어요. 이름을 같이 적어 주세요." });
      }
      if (kind === "ask") {
        let att = files.map((f) => f.path);
        if (pid && files.length) { const note = await attachTo(pid); text += note; att = []; }
        const a = await invoke("assist:chat", { id: pid || null, message: text, logs: logs || [], attach: att });
        return reply({ text: a.text, actions: a.actions || [] });
      }
      // 일 지시: 프로젝트가 없으면 새로 만든다
      let made = null;
      if (!pid && kind !== "new") { const hit = await matchProject(text); if (hit) { pid = hit.id; patch(me.id, (m) => { m.pid = pid; }); } }
      if (!pid || kind === "new") { made = await newProjectFor(text); pid = made.id; patch(me.id, (m) => { m.pid = pid; }); }
      if (kind === "new" && /^(새\s*프로젝트|새로운\s*프로젝트|프로젝트\s*만들)[^,.]*$/.test(text)) return reply({ pid, text: "'" + made.name + "' 프로덕션을 만들었어요. 무엇을 만들지 말해 주세요.", opened: pid });
      text += await attachTo(pid);
      const orders = await invoke("ad:order", { id: pid, text });
      const o = orders && orders[0];
      return reply({ pid, order: o ? o.id : null, opened: made ? pid : null, text: made ? "'" + made.name + "' 프로덕션을 새로 만들고 AI 디렉터가 일을 나눴어요." : "" });
    } catch (e) {
      return reply({ text: "처리하지 못했어요: " + (e.message || e) });
    }
  });
};
