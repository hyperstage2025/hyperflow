// "AI 생성" tab — the design process:
//   스타일 가이드(고정) → 장면 리스트 → 탐색(방향 변주) → 좋음 표시 → 수렴(다듬기) → 확정(A컷: Flow 하트 + 2K) → 납품 규격
// Planning (bible, scenes, variants, refine) is done by Claude Code on this PC (planner.js); drawing by Google Flow (flow.js).
// Files: 프로젝트/<id>/04_generate/genlist.json, style_bible.json, preview images; A-cuts → 01_concept; deliverables → 05_delivery.
const fs = require("fs");
const path = require("path");
const os = require("os");
const { Flow, FLOW_MODELS, DEFAULT_MODEL, VIDEO_MODELS, DEFAULT_VIDEO_MODEL } = require("./flow");
const { Runway, Gemini, ClaudeUsage, Higgsfield, HF_FLOOR } = require("./sites");
const planner = require("./planner");
const codex = require("./codex");

const DIR = "04_generate";
const LIST = "genlist.json";
const BIBLE = "style_bible.json";
const OUTDIR = "05_delivery";
const MODEL = "Flow · Nano Banana 2.1";
const GPT_MODEL = "ChatGPT · GPT Image 2";
const GEM_MODEL = "Gemini · Nano Banana (Gemini 앱)";
const VID_DIR = "03_video";
const VID_LIST = "video_list.json";
const VIDEO_EXT = /\.(mp4|webm|mov)$/i;
const IMG = /\.(png|jpe?g|webp)$/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newId = () => Math.random().toString(36).slice(2, 8);
const safe = (s) => String(s || "").replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "_").slice(0, 40) || "장면";
const now = () => new Date().toLocaleString("ko-KR", { hour12: false });
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch { return d; } };
const unique = (dir, base, ext) => { let name = base + ext, n = 1; while (fs.existsSync(path.join(dir, name))) name = base + "_v" + ++n + ext; return name; };

module.exports = function register({ handle, workspace, progress, settings, invoke }) {
  const flowModel = () => { const m = settings && settings.publicView().flowModel; return /^Nano Banana\b/i.test(String(m || "")) ? m : DEFAULT_MODEL; };
  const engine = () => { const e = settings && settings.publicView().plannerEngine; return e === "codex" || e === "gemini" ? e : "claude"; };
  const engName = (e) => (e === "codex" ? "ChatGPT" : e === "gemini" ? "Gemini" : "Claude");
  const flow = new Flow((msg) => event({ log: msg }));
  const runway = new Runway(flow);
  const hf = new Higgsfield(flow);
  const gemini = new Gemini(flow);
  planner.setGemini(gemini);
  // ---------- 고른 AI가 막히면 다른 AI로 이어서 (일을 멈추지 않게) ----------
  // Gemini 창이 안 열리거나 ChatGPT 한도가 차면, 이 PC에서 쓸 수 있는 다른 AI가 같은 일을 이어받는다. 어떤 AI로 했는지는 진행 기록에 남긴다.
  const cdx = require("./codex");
  const down = { gemini: 0, codex: 0 }; // 막힌 시각 — 10분 동안은 바로 건너뛴다
  const usable = (e) => {
    if (Date.now() - (down[e] || 0) < 600000) return false;
    if (e === "claude") return !!planner.findClaude();
    if (e === "codex") { try { const c = cdx.status(); return !!(c.found && c.loggedIn); } catch { return false; } }
    if (e === "gemini") { try { return !!settings.publicView().flowSignedIn; } catch { return false; } }
    return false;
  };
  const imgNote = (images) => { const f = (images || []).filter((x) => { try { return fs.existsSync(x); } catch { return false; } }); return f.length ? "\n\n# 첨부 이미지 (파일을 직접 열어서 볼 것)\n" + f.map((x) => "- " + x).join("\n") : ""; };
  const viaClaude = (prompt, o) => planner.runPrompt(prompt + imgNote(o && o.images), { cwd: (o && o.cwd) || os.tmpdir(), rules: "사용자 지시와 아래 규칙을 그대로 따른다. 요청한 형식(JSON이면 JSON 하나)만 답한다.", timeoutMs: (o && o.timeoutMs) || 420000 });
  const gAsk0 = gemini.ask.bind(gemini), cExec0 = cdx.exec;
  const runOn = (e, prompt, o) => e === "gemini" ? gAsk0(prompt, { images: (o || {}).images, timeoutMs: (o || {}).timeoutMs }) : e === "codex" ? cExec0(prompt, Object.assign({}, o, { model: undefined })) : viaClaude(prompt, o);
  async function fallback(from, err, prompt, o) {
    if (o && o.noFallback) throw err;
    if (/취소|중지했|cancel/i.test((err && err.message) || "")) throw err;
    down[from] = Date.now();
    for (const e of ["claude", "codex", "gemini"].filter((x) => x !== from)) {
      if (!usable(e)) continue;
      event({ log: "· " + engName(from) + "가 막혀서(" + String(err.message || err).slice(0, 80) + ") 이번 일은 " + engName(e) + "로 이어서 할게요.", notice: engName(from) + "가 막혀서 " + engName(e) + "로 이어서 해요." });
      try { return await runOn(e, prompt, o); } catch (e2) { down[e] = Date.now(); event({ log: "· " + engName(e) + "도 막혔어요: " + String(e2.message || e2).slice(0, 100) }); }
    }
    throw err;
  }
  gemini.ask = async (prompt, o) => { try { const t = await gAsk0(prompt, o); down.gemini = 0; return t; } catch (e) { return fallback("gemini", e, prompt, o); } };
  cdx.exec = async (prompt, o) => { try { const t = await cExec0(prompt, o); down.codex = 0; return t; } catch (e) { if (/이미지|image/i.test(String(prompt).slice(0, 200)) && /GPT Image/.test(prompt)) throw e; return fallback("codex", e, prompt, o); } };
  let gemLast = null; // 마지막으로 확인한 Gemini 창 상태 (상태 확인 때마다 브라우저를 건드리지 않게)
  const geminiState = () => gemLast || { checked: false };
  // 그리기는 프로젝트(요청)마다 따로 돈다 — 다른 작업을 기다리지 않는다. 각 요청은 자기 Flow 탭을 쓴다
  const runs = new Map(); // key → { key, id, stop, item, prog }
  let runSeq = 0;
  const runsOf = (id) => [...runs.values()].filter((r) => r.id === id);
  const firstRun = () => [...runs.values()][0] || null;
  const state = { get running() { return runs.size > 0; }, get project() { const r = firstRun(); return r ? r.id : null; }, get item() { const r = firstRun(); return r ? r.item : null; }, get prog() { const r = firstRun(); return r ? r.prog : null; }, planning: null };
  // 영상: 요청(묶음)마다 바로 시작, 영상마다 자기 탭 — 기다리는 줄이 없다
  const laneOf = (t) => (t === "runway" || t === "higgsfield" ? t : "flow");
  const vbatches = new Map(); // key → { id, stop, track }
  const liveTk = () => vtrack.filter((t) => t.status === "생성 중");
  const vstate = { get running() { return liveTk().length > 0; }, get item() { const t = liveTk()[0]; return t ? t.itemId : null; }, get tool() { const t = liveTk()[0]; return t ? t.tool : ""; } };
  // 여러 프로젝트 동시 진행: 기획은 프로젝트마다 따로, 그리기·영상은 순서대로 줄을 세운다
  const plans = new Map(); // id → 기획 중인 일 이름 ("" = 프로젝트와 상관없는 일)
  const anyPlan = () => [...plans.values()][0] || null;
  const waitQ = []; // (예전 대기열 — 이제 쓰지 않음, 항상 비어 있음)
  const vwaitQ = [];
  const vtrack = []; // 영상 한 개씩 기록 (순서·남은 시간 표시용)
  const pname = (id) => { try { return readJson(path.join(projDir(id), "project.json"), {}).name || id; } catch { return id; } };
  let chain = Promise.resolve(); // every Flow action waits its turn: never two at once
  let qDepth = 0; // 대기열에 걸린 작업 수 (생성 중이면 1 이상)
  const queue = (fn) => { qDepth++; const run = () => Promise.resolve().then(fn).finally(() => { qDepth--; }); const p = chain.then(run, run); chain = p.catch(() => {}); return p; };

  function event(e) {
    // 화면을 새로 열어도 진행 정도가 보이게 서버에도 기억해 둔다
    const R = e && e.runKey ? runs.get(e.runKey) : null;
    if (R && e.log) { const m = /^\((\d+)\/(\d+)\)\s*(.*)$/.exec(e.log); if (m && !/영상/.test(m[3])) R.prog = { n: Number(m[1]), total: Number(m[2]), label: m[3] }; }
    progress(Object.assign({ type: "gen", running: e && e.project ? runsOf(e.project).length > 0 : state.running, project: state.project, item: state.item, planning: anyPlan(), plans: Object.fromEntries(plans), waiting: waitQ.map((q) => q.id) }, e)); }

  const projDir = (id) => workspace().projDir(id);
  // 같은 장면인지: 제목이 같거나, 앞 번호가 같고 제목도 절반 넘게 겹칠 때 (번호만 같은 새 장면은 따로 둔다)
  const normT = (t) => String(t || "").replace(/^\s*(?:[①-⑳]|#?\s*\d{1,3}\s*[.)\]:]?)\s*/, "").replace(/[\s·,.!?'"“”‘’—\-_()\[\]]+/g, "").toLowerCase();
  const bigr = (t) => { const o = new Set(); for (let i = 0; i < t.length - 1; i++) o.add(t.slice(i, i + 2)); return o; };
  function sameScene(a, b) {
    const ta = normT(a), tb = normT(b); if (!ta || !tb) return false;
    if (ta === tb) return true;
    const ka = sceneKey(a), kb = sceneKey(b); if (!(ka[0] === "n" && ka === kb)) return false;
    const A = bigr(ta), B = bigr(tb); let n = 0; for (const x of A) if (B.has(x)) n++;
    return (2 * n) / ((A.size + B.size) || 1) >= 0.5;
  }
  // 장면 이름표: 앞 번호가 있으면 번호로, 없으면 띄어쓰기·기호를 뺀 제목으로 (같은 장면 찾기)
  const CIRC = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
  function sceneKey(t) {
    t = String(t || "").trim(); if (!t) return "";
    const c = CIRC.indexOf(t[0]); if (c >= 0) return "n" + (c + 1);
    const m = /^(?:#|scene\s*|장면\s*|s)?0*(\d{1,3})(?:[.)\]:\s—-]|$)/i.exec(t); if (m) return "n" + Number(m[1]);
    return "t" + t.replace(/[\s·,.!?'"“”‘’—\-_()\[\]]+/g, "").toLowerCase();
  }
  // ---------- 프로젝트마다 자기 생성 창 ----------
  // 연결된 Flow 프로젝트가 없으면 이 프로젝트 전용 Flow 프로젝트를 새로 만들어 연결한다 (다른 프로젝트와 같은 창을 쓰지 않게)
  const flowMaking = new Map();
  async function flowFor(id, make) {
    const job = read(id);
    if (job.flowUrl) return job.flowUrl;
    // 창은 사용자가 이 프로젝트 안에서 [이 프로젝트용 Flow 새로 만들기]나 [열린 Flow 탭으로 지정]을 눌러야 정해진다 (저절로 만들지 않음)
    if (!make) throw Object.assign(new Error("이 프로젝트의 Flow 생성 창이 아직 없어요. 생성 창에서 [이 프로젝트용 Flow 새로 만들기]나 [열린 Flow 탭으로 지정]을 눌러 주세요."), { code: "FLOW_NOWIN" });
    if (!flowMaking.has(id)) flowMaking.set(id, (async () => {
      event({ project: id, log: "· 이 프로젝트 전용 Flow 프로젝트를 새로 만들어 연결해요…" });
      const url = await flow.createProject(pname(id));
      const j = read(id); j.flowUrl = url; write(id, j);
      event({ project: id, log: "· Flow 생성 창 연결: " + url, changed: true });
      return url;
    })().finally(() => flowMaking.delete(id)));
    return flowMaking.get(id);
  }
  // 다른 프로젝트와 같은 Flow 창을 쓰고 있는지 (예전 버전에서 한 창을 같이 쓰던 프로젝트 찾기)
  function flowShared(id, url) {
    if (!url) return [];
    const out = [];
    try { for (const p of workspace().listProjects()) { if (p.id === id) continue; try { const j = readJson(path.join(projDir(p.id), "04_generate", LIST), null); if (j && j.flowUrl && j.flowUrl.split("?")[0] === url.split("?")[0]) out.push(p.name || p.id); } catch {} } } catch {}
    return out;
  }
  const gemUrlOf = (id) => { if (!id) return ""; try { return readJson(path.join(projDir(id), "project.json"), {}).gemUrl || ""; } catch { return ""; } };
  handle("gen:windows", ({ id }) => { const job = read(id); let pj = {}; try { pj = readJson(path.join(projDir(id), "project.json"), {}); } catch {} return { flowUrl: job.flowUrl || "", flowShared: flowShared(id, job.flowUrl), gemUrl: pj.gemUrl || "", gptMode: pj.gptMode || "" }; });
  handle("gen:setWindows", ({ id, flowUrl, gemUrl }) => {
    if (flowUrl !== undefined) { const u = String(flowUrl || "").trim(); if (u && !/^https:\/\/(flow\.google\.com|labs\.google)\/.*project\//.test(u)) throw new Error("Flow 프로젝트 주소가 아니에요. Flow에서 프로젝트를 연 뒤 주소창의 주소를 붙여 넣어 주세요 (…/project/… 형식)."); const j = read(id); j.flowUrl = u.split("?")[0]; write(id, j); }
    if (gemUrl !== undefined) { const u = String(gemUrl || "").trim(); if (u && !/^https:\/\/gemini\.google\.com\//.test(u)) throw new Error("Gemini 대화 주소가 아니에요 (https://gemini.google.com/app/… 형식)."); const f = path.join(projDir(id), "project.json"); const pj = readJson(f, {}); pj.gemUrl = u; fs.writeFileSync(f, JSON.stringify(pj, null, 2), "utf8"); }
    return true;
  });
  handle("gen:newFlowFor", async ({ id }) => { const j = read(id); j.flowUrl = ""; write(id, j); return { flowUrl: await flowFor(id, true) }; });
  const usage = require("./usage");
  // 잔액 데이터 주소를 기억해 두고 다음부터 조용히 읽는다
  // api2: 예전 버전이 엉뚱한 숫자 주소를 기억해 둔 경우가 있어 새 이름으로 다시 찾는다
  { const h0 = usage.view().hf; if (h0 && h0.api2 && h0.api2.url) hf.api = h0.api2; if (h0 && h0.api2 && h0.balance != null) hf.lastBalance = h0.balance; }
  hf.onApi = (api, value) => { usage.setHf({ api2: api, balance: value, login: false }); progress({ type: "usage", usage: usage.view() }); };
  let hfReadAt = 0;
  async function readHfBalance(force) {
    if (hf.busy || (!force && Date.now() - hfReadAt < 3 * 60e3)) return null;
    if (!(await flow.alive().catch(() => false))) return null; // 크롬이 꺼져 있으면 새로 띄우지 않는다
    const h = usage.view().hf;
    if (!force && !h) return null; // 한 번도 연결한 적 없으면 건드리지 않는다
    hfReadAt = Date.now();
    const r = await hf.queue(() => hf.readBalance()).catch(() => null);
    if (r && r.login) usage.setHf({ login: true });
    else if (r && r.balance != null) usage.setHf({ balance: r.balance, login: false });
    return r;
  }
  const fun = require("./fun");
  function funAward(kind, n, extra) {
    const r = fun.award(kind, n, extra);
    if (r.stars || r.got.length) progress({ type: "fun", fun: r.fun, got: r.got, stars: r.stars, kind });
    return r;
  }
  const taste = require("./taste");
  const genDir = (id, make) => { const d = path.join(projDir(id), DIR); if (make) fs.mkdirSync(d, { recursive: true }); return d; };
  const fileUrl = (p) => "/file?p=" + encodeURIComponent(p) + "&t=" + Math.floor(fs.statSync(p).mtimeMs);
  const diagDir = (id) => path.join(genDir(id, true), "_diagnostics");
  const snap = async (id, tag, err) => {
    const base = await flow.snapshot(diagDir(id), tag, err);
    if (base) event({ log: "진단 기록 저장: 04_generate/_diagnostics/" + base + " (AI 도우미에게 원인을 물어볼 수 있습니다)", diag: true });
    return base;
  };

  // ---------- data ----------
  function normItem(it) {
    if (!it.id) it.id = newId();
    it.refs = it.refs || []; it.results = it.results || [];
    it.status = it.status || "대기";
    it.stage = it.stage || "탐색";
    it.round = it.round || 1;
    it.variants = it.variants || [];
    for (const v of it.variants) { if (!v.id) v.id = newId(); if (v.on === undefined) v.on = true; }
    it.history = it.history || [];
    it.videos = it.videos || [];
    return it;
  }
  function read(id) {
    const job = readJson(path.join(genDir(id), LIST), null) || { flowUrl: "", note: "", items: [] };
    job.items = (job.items || []).map(normItem);
    return job;
  }
  function write(id, job) {
    const clean = JSON.parse(JSON.stringify(job));
    for (const it of (clean.archive || [])) for (const r of it.results || []) { delete r.url; delete r.aUrl; }
    for (const it of clean.items) { for (const r of it.results) { delete r.url; delete r.aUrl; delete r.fitUrl; } for (const v of it.videos || []) { delete v.url; delete v.aUrl; delete v.srcUrl; } }
    delete clean.video; delete clean.refChoices; delete clean.direction; delete clean.trashCount; delete clean.useTaste_; delete clean.state; delete clean.bible; delete clean.planner; delete clean.outputs;
    fs.writeFileSync(path.join(genDir(id, true), LIST), JSON.stringify(clean, null, 2), "utf8");
  }
  function readBible(id) {
    const b = readJson(path.join(genDir(id), BIBLE), null) || {};
    return Object.assign({ summary: "", palette: [], texture: "", composition: "", lighting: "", mood: "", must: [], avoid: [], promptCore: "", medium: "", cameraLook: "", negative: "", refs: [], locked: false, note: "" }, b);
  }
  function writeBible(id, b) {
    let wasLocked = false; try { wasLocked = !!readBible(id).locked; } catch {}
    if (b.locked && !wasLocked) setTimeout(() => funAward("style"), 0);
    const keep = ["summary", "palette", "texture", "composition", "lighting", "mood", "must", "avoid", "promptCore", "medium", "cameraLook", "negative", "refRead", "refs", "locked", "note", "updatedAt"];
    const out = {}; for (const k of keep) out[k] = b[k];
    out.must = toList(out.must); out.avoid = toList(out.avoid);
    out.refs = (out.refs || []).slice(0, 3);
    out.updatedAt = now();
    fs.writeFileSync(path.join(genDir(id, true), BIBLE), JSON.stringify(out, null, 2), "utf8");
  }
  const toList = (v) => Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : String(v || "").split(/\r?\n|,\s*/).map((s) => s.trim()).filter(Boolean);
  const bibleText = (b) => !b.locked ? "" : [
    "요약: " + b.summary, "색: " + (b.palette || []).map((c) => c.name + " " + c.hex).join(", "), "질감: " + b.texture, "구도: " + b.composition,
    "매체: " + (b.medium || "") + (b.cameraLook ? " — " + b.cameraLook : ""), "조명: " + b.lighting, "분위기: " + b.mood, "반드시: " + toList(b.must).join(", "), "피할 것: " + toList(b.avoid).join(", "), "promptCore: " + b.promptCore,
    (b.refRead || []).length ? "references 해부: " + b.refRead.map((r) => (r.file || "") + " — " + (r.why || "") + " / 가져올 것: " + (r.take || "")).join(" | ") : "",
  ].filter(Boolean).join("\n");

  // ---------- 휴지통 (삭제한 후보 이미지 — 되돌릴 수 있음) ----------
  const TRASH = "_trash";
  const trashDir = (id) => path.join(genDir(id, true), TRASH);
  const readTrash = (id) => readJson(path.join(trashDir(id), "index.json"), { items: [] });
  const writeTrash = (id, t) => { fs.mkdirSync(trashDir(id), { recursive: true }); fs.writeFileSync(path.join(trashDir(id), "index.json"), JSON.stringify(t, null, 2), "utf8"); };

  // ---------- 디렉팅 (프로젝트 방향) ----------
  const DIRF = "directing.json";
  function readDir(id) { const d = readJson(path.join(genDir(id), DIRF), null) || {}; d.notes = d.notes || []; return d; }
  function writeDir(id, d) { fs.writeFileSync(path.join(genDir(id, true), DIRF), JSON.stringify(d, null, 2), "utf8"); }
  const directionText = (id, exceptId) => readDir(id).notes.filter((n) => n.active && n.id !== exceptId).map((n, i) => "- " + (i === 0 ? "(최신) " : "") + n.text).join("\n");

  function view(id) {
    const dir = projDir(id), gdir = genDir(id), cdir = path.join(dir, "01_concept");
    const job = read(id);
    for (const it of job.items) for (const r of it.results) {
      const p = r.file && path.join(gdir, r.file); r.url = p && fs.existsSync(p) ? fileUrl(p) : "";
      const a = r.aFile && path.join(cdir, r.aFile); r.aUrl = a && fs.existsSync(a) ? fileUrl(a) : "";
      const ft = r.fitFile && path.join(cdir, r.fitFile); r.fitUrl = ft && fs.existsSync(ft) ? fileUrl(ft) : "";
    }
    for (const it of job.archive || []) for (const r of it.results || []) { const a = r.aFile && path.join(cdir, r.aFile), p = r.file && path.join(gdir, r.file); r.aUrl = a && fs.existsSync(a) ? fileUrl(a) : ""; r.url = p && fs.existsSync(p) ? fileUrl(p) : ""; }
    const vdir = path.join(dir, VID_DIR);
    for (const it of job.items) for (const v of it.videos) {
      const p = v.file && path.join(vdir, v.file); v.url = p && fs.existsSync(p) ? fileUrl(p) : "";
      const a = v.aFile && path.join(vdir, v.aFile); v.aUrl = a && fs.existsSync(a) ? fileUrl(a) : "";
      const sp = v.source && path.join(dir, v.source); v.srcUrl = sp && fs.existsSync(sp) ? fileUrl(sp) : "";
    }
    job.video = { running: vtrack.some((t) => t.id === id && t.status === "생성 중"), item: (vtrack.find((t) => t.id === id && t.status === "생성 중") || {}).itemId || null, tool: (vtrack.find((t) => t.id === id && t.status === "생성 중") || {}).tool || "", queued: 0 };
    const choices = [];
    for (const sub of ["artwork", "references", "01_concept"]) {
      const d = path.join(dir, sub);
      if (!fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d).filter((x) => IMG.test(x)).sort()) choices.push({ ref: sub + "/" + f, group: sub, name: f, url: fileUrl(path.join(d, f)) });
    }
    job.refChoices = choices;
    job.bible = readBible(id);
    try { job.dups = dupsOf(job.items); } catch { job.dups = []; }
    const odir = path.join(dir, OUTDIR);
    job.outputs = fs.existsSync(odir) ? fs.readdirSync(odir).filter((f) => IMG.test(f)).sort().map((f) => ({ name: f, url: fileUrl(path.join(odir, f)), path: path.join(odir, f) })) : [];
    const mine = runsOf(id), r0 = mine[0];
    job.state = { progress: r0 ? r0.prog || null : null, running: !!r0, busyOther: "", project: r0 ? id : null, item: r0 ? r0.item : null, items: mine.map((r) => r.item).filter(Boolean), planning: plans.get(id) || null, queued: 0, vqueued: 0 };
    job.direction = readDir(id);
    job.trashCount = readTrash(id).items.length;
    try { const pg = planGroups(id, job.items || []); const big = [...pg.groups.values()].filter((l) => l.length >= 3).sort((a, b) => b.length - a.length); job.dupSets = big.length >= 2 && big[1].length / big[0].length >= 0.6 ? { sets: big.length, keep: (pg.groups.get(pg.keepKey) || []).length } : null; } catch { job.dupSets = null; }
    job.useTaste = job.useTaste !== false;
    return job;
  }

  // ---------- 무대 디자인 (영상이 어울려야 할 무대) ----------
  const STAGE_DIR = "무대디자인";
  function stageInfo(id) {
    const dir = projDir(id), out = { images: [], led: null, size: null, has3d: false };
    const add = (sub, n) => { const d = path.join(dir, sub); if (!fs.existsSync(d)) return; for (const f of fs.readdirSync(d).filter((x) => IMG.test(x)).sort().reverse().slice(0, n)) out.images.push({ name: f, group: sub, path: path.join(d, f), rel: sub + "/" + f, url: fileUrl(path.join(d, f)) }); };
    add(STAGE_DIR, 6); add("06_stage3d/렌더", 2); add("06_stage3d/캡처", 1);
    const model = readJson(path.join(dir, "06_stage3d", "model.json"), null);
    if (model) {
      out.has3d = true; out.size = model.size || null;
      try {
        const m = model.meshes && model.meshes.led;
        if (m && m.v) {
          const buf = Buffer.from(m.v, "base64"), v = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length - (buf.length % 4)));
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
          for (let i = 0; i < v.length; i += 3) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]); z0 = Math.min(z0, v[i + 2]); z1 = Math.max(z1, v[i + 2]); }
          const w = Math.max(x1 - x0, y1 - y0), h = z1 - z0;
          if (w > 0 && h > 0) out.led = { w: +w.toFixed(2), h: +h.toFixed(2), ratio: +(w / h).toFixed(2), bottom: +z0.toFixed(2) };
        }
      } catch {}
    }
    return out;
  }
  function stageText(id) {
    const st = stageInfo(id), lines = [];
    if (st.size) lines.push("무대 전체: 가로 약 " + (+st.size[0]).toFixed(1) + "m × 세로 약 " + (+st.size[1]).toFixed(1) + "m");
    if (st.led) lines.push("LED: 가로 약 " + st.led.w + "m × 높이 약 " + st.led.h + "m, 바닥에서 " + st.led.bottom + "m 위 — 비율 약 " + st.led.ratio + ":1" + (st.led.ratio > 4 ? " (아주 넓은 와이드 화면 — 가로로 흐르는 구도, 중요한 것은 가운데와 높이 중앙에)" : ""));
    if (st.images.length) lines.push("무대 디자인 이미지(프로젝트 폴더 기준): " + st.images.map((x) => x.rel).join(", "));
    return { text: lines.join("\n"), images: st.images.map((x) => x.path) };
  }
  handle("stage:info", ({ id }) => stageInfo(id));
  handle("stage:add", ({ id, files }) => {
    const d = path.join(projDir(id), STAGE_DIR); fs.mkdirSync(d, { recursive: true });
    for (const f of files || []) { const src = path.resolve(String(f)); if (!fs.existsSync(src) || !IMG.test(src)) continue; let n = path.basename(src), k = 1; while (fs.existsSync(path.join(d, n))) n = path.basename(src).replace(/(\.[^.]+)$/, "_" + ++k + "$1"); fs.copyFileSync(src, path.join(d, n)); }
    return stageInfo(id);
  });
  function briefText(id) {
    const dir = projDir(id);
    const pj = readJson(path.join(dir, "project.json"), {});
    const md = fs.existsSync(path.join(dir, "brief.md")) ? fs.readFileSync(path.join(dir, "brief.md"), "utf8") : "";
    return [pj.name && "공연/프로젝트: " + pj.name, pj.genre && "장르: " + pj.genre, pj.ratio && "화면 비율: " + pj.ratio, pj.purpose && "용도: " + pj.purpose,
      pj.intent && "기획 의도: " + pj.intent, pj.must && "필수: " + pj.must, pj.avoid && "피할 것: " + pj.avoid, (pj.refNotes && Object.keys(pj.refNotes).length ? "참고 이미지 메모: " + Object.entries(pj.refNotes).map(([k, n]) => k + " — " + n).join(" / ") : "")].filter(Boolean).join("\n") || md.slice(0, 4000) || "(브리프 없음)";
  }

  // references for one generation, best first, max 4:
  //   좋음(liked results of this scene) → the scene's own refs → the bible's style refs
  function resolveRefs(id, job, it, bible) {
    const dir = projDir(id), out = [], seen = new Set();
    const add = (r) => { const k = r.mediaId || r.file; if (!seen.has(k)) { seen.add(k); out.push(r); } };
    const fileRef = (r) => {
      const f = path.resolve(dir, r);
      if (!f.startsWith(dir + path.sep) || !fs.existsSync(f)) throw new Error("references 파일이 없습니다: " + r);
      return { file: f };
    };
    // Flow 결과는 이 PC에 받아 둔 파일도 같이 넘긴다 → Flow 화면에 그 이미지가 없으면 파일을 올려서 이어 간다
    const localOf = (h) => {
      if (!h) return "";
      const cands = [h.aFile && path.join(dir, "01_concept", h.aFile), h.file && path.join(genDir(id), h.file)].filter(Boolean);
      return cands.find((f) => fs.existsSync(f)) || "";
    };
    const mref = (h) => {
      const file = localOf(h);
      if (!h.mediaId || /^(gpt|gem|hf|imp)-/.test(h.mediaId)) return file ? { file } : null; // Flow에 없는 이미지(ChatGPT·Gemini·가져온 것)는 바로 파일로
      return file ? { mediaId: h.mediaId, file } : { mediaId: h.mediaId };
    };
    const byMedia = (m) => job.items.flatMap((x) => x.results || []).find((y) => y.mediaId === m);
    for (const r of it.refs) {
      if (r === "좋음") for (const h of it.results.filter((y) => y.liked && y.mediaId).slice(-2)) { const x = mref(h); if (x) add(x); }
      else if (r === "하트") for (const h of job.items.flatMap((x) => x.results.filter((y) => y.hearted && y.mediaId)).slice(-2)) { const x = mref(h); if (x) add(x); }
      else if (r.startsWith("flow:")) { const m = r.slice(5); const x = mref(byMedia(m) || { mediaId: m }); if (x) add(x); }
      else add(fileRef(r));
    }
    if (bible.locked && it.useBible !== false) for (const r of bible.refs || []) { try { add(fileRef(r)); } catch {} }
    return out.slice(0, 4);
  }
  // the local preview file of a Flow result (any scene of this list)
  const localOf = (id, job, mediaId) => {
    for (const x of job.items) { const r = x.results.find((y) => y.mediaId === mediaId); if (r && r.file) return path.join(genDir(id), r.file); }
    return null;
  };
  // 매체(실사 시네마틱 등): 스타일 방향에 정해져 있으면 그대로, 없으면 분야로 — 스타일을 고정하지 않아도 항상 붙는다 (만화·어설픈 CG 느낌 방지)
  const REAL_LOOK = "cinematic film still, shot on ARRI Alexa 35 with a 35mm prime lens, natural motivated light, realistic textures and true-to-life proportions, candid natural moment, subtle film grain, restrained filmic color grade";
  const REAL_NEG = "not cartoon, not illustration, not CGI render, no plastic skin, no oversaturated colors, no HDR glow";
  function lookOf(id, bible) {
    const m = String(bible.medium || "");
    if (/실사|photo|live/i.test(m)) return { real: true, cam: bible.cameraLook || REAL_LOOK, neg: bible.negative || REAL_NEG };
    if (m) return { real: false, cam: bible.cameraLook || "", neg: bible.negative || "" };
    let pj = {}; try { pj = readJson(path.join(projDir(id), "project.json"), {}); } catch {}
    const f = String(pj.field || "") + " " + String(pj.genre || "") + " " + String(pj.intent || "");
    if (/홍보|광고|관광|브랜드|숏폼|쇼츠|릴스|뮤직비디오|다큐|영화|드라마|실사/.test(f)) return { real: true, cam: REAL_LOOK, neg: REAL_NEG };
    return { real: false, cam: "", neg: "" };
  }
  const fullPrompt = (p, bible, it, id) => {
    p = String(p || "").trim().replace(/[.\s]+$/, "");
    // 빈말·과장 단어는 지운다 (플라스틱·CG·만화 느낌의 원인)
    p = p.replace(/\b(ultra[- ]?detailed|hyper[- ]?realistic|hyperdetailed|8k|4k|HDR|vibrant|epic|magical|masterpiece|award[- ]winning|trending on artstation)\b,?\s*/gi, "").replace(/\s{2,}/g, " ").replace(/\s*,\s*([.,]|$)/g, "$1").replace(/[,.\s]+$/, "").trim();
    if (bible.locked && it.useBible !== false && bible.promptCore) p += ". " + bible.promptCore.trim();
    const L = id ? lookOf(id, bible) : null;
    if (L && L.cam && !/film still|ARRI|Alexa|prime lens/i.test(p)) p += ". " + L.cam;
    if (L && L.neg && !/not cartoon|no plastic/i.test(p)) p += ". " + L.neg;
    return p;
  };

  const projRatio = (pid) => { try { return readJson(path.join(projDir(pid), "project.json"), {}).ratio || "16:9"; } catch (e) { return "16:9"; } };

  // 시안·스토리보드의 이미지 생성도 같은 Flow 창과 같은 줄(한 번에 하나)로 처리
  require("./providers/flowimage").setRunner(async (projectId, prompt, refs, progressFn) => {
    const job = read(projectId);
    if (!job.flowUrl) throw new Error("이 프로젝트에 연결된 Flow 프로젝트가 없습니다. AI 생성 → 진행 단계에서 'Flow 열기' 후 프로젝트를 연결하세요.");
    if (progressFn) progressFn("Flow에서 이미지를 생성하는 중입니다.");
    const F = flow.worker("img:" + projectId);
    try {
      const ids = await F.generate({ url: job.flowUrl, prompt, refs: (refs || []).map((f) => ({ file: f })), model: flowModel(), ratio: projRatio(projectId) });
      return await F.fetchPreview(ids[0]);
    } finally { F.close(); }
  });

  // 작업 폴더 구조 — 연결한 작업 폴더에 단계별로 정리해서 넣는다
  const WF = { plan: "01_plan", image: "02_image_A", video: "03_video_A", edit: "04_edit", deliver: "05_delivery", ref: "00_source_references" };
  const SUBMAP = { "A컷": WF.image, "편집": WF.edit, "기획": WF.plan, "영상": WF.video, "납품": WF.deliver };
  const WF_README = ["하이퍼 플로우가 이 폴더를 단계별로 정리해요.", "", "00_source_references — 받은 자료와 참고 이미지 (직접 넣어 두면 기획할 때 읽어요)", "01_plan — 기획안·제작 리스트", "02_image_A — 확정한 A컷 이미지 (2K)", "03_video_A — 확정한 영상", "04_edit — 컷편집 mp4·프리미어 시퀀스·PSD·AE 프로젝트", "05_delivery — 규격에 맞춘 최종 파일", "", "같은 이름이 있으면 덮어쓰지 않고 _v2, _v3 를 붙여요."].join("\r\n");
  function ensureWorkTree(f) {
    // 예전 한글 단계 폴더가 있으면 영문 이름으로 바꿔 쓴다 (영문 폴더가 아직 없을 때만)
    for (const [ko, en] of require("./ennames").DIRS) if (Object.values(WF).includes(en)) { const a = path.join(f, ko), b = path.join(f, en); try { if (fs.existsSync(a) && !fs.existsSync(b)) fs.renameSync(a, b); } catch {} }
    try { const a = path.join(f, "폴더 안내.txt"); if (fs.existsSync(a)) fs.unlinkSync(a); } catch {}
    for (const d of Object.values(WF)) fs.mkdirSync(path.join(f, d), { recursive: true });
    const rd = path.join(f, "README.txt"); if (!fs.existsSync(rd)) fs.writeFileSync(rd, WF_README, "utf8");
  }
  // 프로젝트에 작업 폴더를 연결해 두면 결과물(A컷 등)을 그 폴더에도 바로 넣는다 (기존 파일은 덮어쓰지 않음)
  function toWorkFolder(id, file, sub) {
    sub = SUBMAP[sub] || sub;
    try {
      const f = readJson(path.join(projDir(id), "project.json"), {}).folder;
      if (!f || !fs.existsSync(f)) return "";
      ensureWorkTree(f);
      const d = path.join(f, sub); fs.mkdirSync(d, { recursive: true });
      // 같은 파일을 이미 넣었으면 다시 넣지 않는다
      const same = fs.readdirSync(d).find((x) => x === path.basename(file) && fs.statSync(path.join(d, x)).size === fs.statSync(file).size);
      if (same) return "";
      const ext = path.extname(file), name = unique(d, path.basename(file, ext), ext);
      fs.copyFileSync(file, path.join(d, name));
      return " · 작업 폴더에도 넣음(" + sub + "/" + name + ")";
    } catch (e) { return " · 작업 폴더에 넣지 못함: " + (e.message || e); }
  }
  global.HF_TO_WORK = toWorkFolder;
  // 한 번에 정리: 이미 만든 결과물(기획안·A컷·A컷 영상·편집 파일)을 작업 폴더 구조에 맞춰 빠진 것만 넣는다
  handle("project:organize", ({ id }) => {
    const dir = projDir(id), f = readJson(path.join(dir, "project.json"), {}).folder;
    if (!f || !fs.existsSync(f)) throw new Error("이 프로젝트에 연결한 작업 폴더가 없어요. 첫 화면의 '작업 폴더'에서 먼저 연결해 주세요.");
    ensureWorkTree(f);
    const job = read(id), n = { plan: 0, image: 0, video: 0, edit: 0 };
    const put = (file, sub, k) => { if (file && fs.existsSync(file) && toWorkFolder(id, file, sub)) n[k]++; };
    for (const x of fs.readdirSync(dir)) if (/^기획안_.*\.md$|^worklist\.json$/.test(x)) put(path.join(dir, x), "기획", "plan");
    const pd = path.join(dir, "00_plan"); if (fs.existsSync(pd)) for (const x of fs.readdirSync(pd)) put(path.join(pd, x), "기획", "plan");
    for (const it of job.items) {
      for (const r of it.results) if (r.aFile) put(path.join(dir, "01_concept", r.aFile), "A컷", "image");
      for (const v of it.videos || []) if (v.aFile) put(path.join(vidDir(id), v.aFile), "영상", "video");
    }
    const ed = path.join(dir, "05_edit"); if (fs.existsSync(ed)) for (const x of fs.readdirSync(ed)) if (/\.(mp4|xml|psd|aep)$/i.test(x)) put(path.join(ed, x), "편집", "edit");
    event({ log: "작업 폴더 정리: 기획 " + n.plan + " · 이미지 " + n.image + " · 영상 " + n.video + " · 편집 " + n.edit + "개를 넣었어요.", changed: true });
    return Object.assign({ folder: f }, n);
  });
  handle("gen:read", ({ id }) => view(id));
  // 다시 기획하면 이전 기획의 장면은 '이전 기획 보관함'으로 옮긴다 (지우지 않음 · 파일 그대로) → 화면에는 이번 기획 장면만
  handle("gen:archive", ({ id, keepIds, reason, all }) => {
    // 기본: 채택 컷·영상이 있는 장면은 옮기지 않는다. all(새 기획으로 바꿀 때): 이전 기획 장면을 모두 보관함으로 — 결과 파일·채택 컷 파일은 그대로, 보관함에서 되살릴 수 있다
    const cur = read(id), keep = new Set(keepIds || []), precious = (x) => !all && (x.results.some((r) => r.aFile || r.aPick) || (x.videos || []).length > 0);
    const out = cur.items.filter((x) => !keep.has(x.id) && !precious(x));
    if (!out.length) return view(id);
    cur.archive = (cur.archive || []).concat(out.map((x) => Object.assign(x, { archivedAt: now(), archivedWhy: reason || "다시 기획" })));
    const moved = new Set(out.map((x) => x.id));
    cur.items = cur.items.filter((x) => !moved.has(x.id)); write(id, cur); // 채택 컷·영상이 있는 장면은 그대로 남긴다 (예전엔 목록에서 빠질 수 있었음)
    event({ log: "이전 기획 장면 " + out.length + "개를 '이전 기획'으로 옮겼어요 (결과 파일은 그대로).", changed: true, project: id });
    return view(id);
  });
  // 겹친 장면 묶음 정리(버튼 하나): 기획안별로 묶어 지금 기획안(콘티) 묶음을 남기고, 없으면 가장 최근에 만든 묶음을 남긴다 — 나머지는 '이전 기획'으로(다시 꺼낼 수 있음)
  function planGroups(id, items) {
    let conti = null; try { conti = JSON.parse(fs.readFileSync(path.join(projDir(id), "00_plan", "conti.json"), "utf8")); } catch {}
    const groups = new Map();
    // 표시가 없는 예전 장면: 제목 앞 번호 모양(예: 'A-1' / '[A] #1')으로 묶음을 나눈다
    const shape = (t) => { const m = String(t || "").match(/^\s*([\[(]?[A-Za-z]?[\])]?\s*[-#.]?\s*\d{1,2}[.)]?)/); return m ? m[1].replace(/[A-Za-z]/g, "A").replace(/\d+/g, "9").replace(/\s+/g, " ") : ""; };
    for (const it of items) { const k = it.plan || it.batch || "old:" + shape(it.title); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
    let keepKey = conti && conti.file && groups.has(conti.file) ? conti.file : null;
    const tOf = (k, list) => { const m = String(k).match(/@(.+)$/); const t = m ? Date.parse(m[1]) || 0 : 0; return Math.max(t, ...list.map((x) => items.indexOf(x))); }; // 시간 표시가 없으면 목록에서 나중에 생긴 묶음
    if (!keepKey && conti && (conti.scenes || []).length) { const nt = (t) => String(t || "").replace(/^[^가-힣A-Za-z]*([\[(]?[A-Za-z]?[\])]?\s*[-#.]?\s*\d{1,2}[.)]?)?/, "").replace(/[\s·,.!?'"“”‘’—\-_()\[\]#]+/g, ""); const want = new Set(conti.scenes.map((x) => nt(x.title))); let bs = 0; for (const [k, list] of groups) { const sc = list.filter((x) => want.has(nt(x.title))).length; if (sc > bs) { bs = sc; keepKey = k; } } }
    if (!keepKey) { let best = -1; for (const [k, list] of groups) { const t = tOf(k, list); if (t >= best) { best = t; keepKey = k; } } }
    return { groups, keepKey };
  }
  handle("gen:tidy", ({ id }) => {
    const cur = read(id), items = cur.items || [];
    const { groups, keepKey } = planGroups(id, items);
    const keepIds = (groups.get(keepKey) || []).map((x) => x.id);
    const moved = items.length - keepIds.length;
    if (moved > 0) { cur.archive = (cur.archive || []).concat(items.filter((x) => !keepIds.includes(x.id)).map((x) => Object.assign(x, { archivedAt: now(), archivedWhy: "겹친 장면 정리" }))); cur.items = items.filter((x) => keepIds.includes(x.id)); write(id, cur); }
    // 제목이 같은 겹침도 함께
    const d = dupsOf(cur.items || []); if (d.length) { const c2 = read(id); c2.archive = (c2.archive || []).concat(c2.items.filter((x) => d.includes(x.id)).map((x) => Object.assign(x, { archivedAt: now(), archivedWhy: "같은 장면이 겹쳐 있어 정리" }))); c2.items = c2.items.filter((x) => !d.includes(x.id)); write(id, c2); }
    event({ log: "겹친 장면을 정리했어요 — " + keepIds.length + "개를 남기고 " + (moved + d.length) + "개는 '이전 기획'으로 (언제든 다시 꺼낼 수 있어요).", changed: true, project: id });
    return Object.assign(view(id), { tidy: { kept: keepIds.length, moved: moved + d.length } });
  });
  // 같은 장면이 겹쳐 있는 것 찾기 — 결과가 없는 쪽(나중에 생긴 쪽)이 겹친 것
  function dupsOf(items) {
    const out = [];
    items.forEach((x, i) => { if (out.includes(x.id)) return; for (let k = i + 1; k < items.length; k++) { const y = items[k]; if (out.includes(y.id) || !sameScene(x.title, y.title)) continue; const keepX = (x.results || []).length >= (y.results || []).length; out.push(keepX ? y.id : x.id); if (!keepX) break; } });
    return out;
  }
  handle("gen:dedupe", ({ id }) => {
    const cur = read(id), ids = new Set(dupsOf(cur.items));
    const precious = (x) => x.results.some((r) => r.aFile || r.aPick || r.liked) || (x.videos || []).length > 0;
    const out = cur.items.filter((x) => ids.has(x.id) && !precious(x));
    if (!out.length) return view(id);
    cur.archive = (cur.archive || []).concat(out.map((x) => Object.assign(x, { archivedAt: now(), archivedWhy: "같은 장면이 겹쳐 있어 정리" })));
    const moved = new Set(out.map((x) => x.id)); cur.items = cur.items.filter((x) => !moved.has(x.id)); write(id, cur);
    event({ log: "겹친 장면 " + out.length + "개를 '이전 기획'으로 옮겼어요 (결과 파일은 그대로 · '이전 기획'에서 다시 꺼낼 수 있어요).", changed: true, project: id });
    return view(id);
  });
  handle("gen:unarchive", ({ id, ids }) => {
    const cur = read(id), want = new Set(ids || []), back = (cur.archive || []).filter((x) => want.has(x.id));
    cur.archive = (cur.archive || []).filter((x) => !want.has(x.id));
    cur.items = cur.items.concat(back.map((x) => { delete x.archivedAt; delete x.archivedWhy; return normItem(x); })); write(id, cur);
    return view(id);
  });
  handle("gen:save", ({ id, job }) => {
    const cur = read(id);
    // results are only ever written by the program; keep them whatever the screen sent
    const byId = new Map(cur.items.map((x) => [x.id, x]));
    const arch = new Set((cur.archive || []).map((x) => x.id)); // 보관함으로 옮긴 장면은 화면이 옛 목록을 보내도 되살리지 않는다
    job.items = (job.items || []).filter((x) => !arch.has(x.id)).map((x) => normItem(Object.assign({}, x, { results: (byId.get(x.id) || {}).results || [], videos: (byId.get(x.id) || {}).videos || [] })));
    write(id, Object.assign(cur, { flowUrl: job.flowUrl || cur.flowUrl || "", note: job.note || "", specs: job.specs || cur.specs || [], items: job.items }));
    if (job.bible) writeBible(id, job.bible);
    return view(id);
  });
  handle("gen:like", ({ id, itemId, mediaId, on }) => {
    const job = read(id);
    const r = job.items.find((x) => x.id === itemId)?.results.find((x) => x.mediaId === mediaId);
    if (r) {
      r.liked = !!on; write(id, job);
      const it = job.items.find((x) => x.id === itemId);
      if (on) signal({ type: "like", media: mediaId, project: id, title: it && it.title, prompt: r.prompt || (it && it.prompt), image: r.file ? path.join(genDir(id), r.file) : "" });
      else taste.remove("like", mediaId);
    }
    return view(id);
  });

  // ---------- planner (Claude Code on this PC) ----------
  handle("planner:status", async ({ force } = {}) => Object.assign(await planner.statusAsync(!!force), { engine: engine(), adEngine: adEngine(), adModel: (settings && settings.publicView().adModel) || {}, codex: await codex.statusAsync(!!force), gemini: force ? await gemini.status().then((s) => (gemLast = Object.assign({ checked: true }, s))).catch(() => geminiState()) : geminiState() }));
  handle("codex:login", async () => {
    let opened = false, timer = null;
    const st = await codex.login({
      onLog: (m) => progress(m + " (창이 안 뜨면 잠시 후 자동으로 열립니다)"),
      onUrl: (url) => { timer = setTimeout(() => { if (!opened) { opened = true; require("./platform").openUrl(url); } }, 9000); },
    }).finally(() => clearTimeout(timer));
    event({ log: "ChatGPT 로그인 완료 (" + (st.account || "ChatGPT") + ")" });
    return Object.assign(planner.status(), { engine: engine(), codex: st });
  });
  handle("codex:install", async () => {
    const st = await codex.install({ onLog: (m) => progress(m) });
    event({ log: "ChatGPT(Codex) 설치 완료 " + (st.version || "") });
    return Object.assign(planner.status(), { engine: engine(), codex: st });
  });
  handle("planner:setEngine", ({ engine: e }) => { settings.update({ plannerEngine: e === "codex" || e === "gemini" ? e : "claude", enginePicked: true }); return engine(); });
  handle("plan:run", async ({ id, task, itemId, note, count }) => {
    // 같은 프로덕션의 기획이 돌고 있으면 막지 않고 끝날 때까지 순서를 기다린다 (동시 작업)
    if (plans.has(id)) event({ log: "같은 프로덕션의 기획이 끝나면 이어서 할게요 — 순서를 기다리는 중." });
    while (plans.has(id)) await new Promise((r) => setTimeout(r, 1500));
    const job = read(id), bible = readBible(id), dir = projDir(id);
    const it = itemId ? job.items.find((x) => x.id === itemId) : null;
    if (itemId && !it) throw new Error("장면을 찾을 수 없습니다.");
    const stg = stageText(id);
    const ctx = { brief: briefText(id), bible: bibleText(bible), note: note || "", count, direction: directionText(id), taste: tasteFor(id), stage: stg.text };
    if (task === "bible") {
      ctx.refs = bible.refs.length ? bible.refs : job.items.length ? [] : [];
      if (!ctx.refs.length) {
        // no style refs chosen yet: use the project's artwork and reference folders
        for (const sub of ["artwork", "references"]) {
          const d = path.join(dir, sub);
          if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter((x) => IMG.test(x)).slice(0, 6)) ctx.refs.push(sub + "/" + f);
        }
      }
      // 사용자가 넣은 레퍼런스가 없을 때만: 자료 속 그림 중 AI가 '무드·스타일'로 본 것을 스타일 참고로 (장소·사물 그림은 장면에서만 쓴다)
      if (!ctx.refs.length) { try { for (const x of require("./docimages").readIndex(dir).items) if (/무드|스타일/.test(x.use || "") && ctx.refs.length < 3) ctx.refs.push(x.file); } catch {} }
      ctx.bibleNote = note || bible.note || "";
    }
    if (task === "scenes") {
      try { const DI = require("./docimages"); await DI.extractAll(dir); ctx.docRefs = DI.catalogText(dir); } catch (e) { event({ log: "자료 속 그림을 꺼내지 못했어요: " + (e.message || e), error: true }); }
    }
    if (it) Object.assign(ctx, { title: it.title, desc: it.desc, prompt: it.prompt });
    { const L = lookOf(id, bible); ctx.look = (bible.medium || (L.real ? "실사 시네마틱" : "")) + (L.cam ? " — " + L.cam : ""); }
    if (task === "refine") {
      const liked = it.results.filter((r) => r.liked);
      if (!liked.length) throw new Error("먼저 마음에 드는 결과에 '좋음'을 눌러 주세요.");
      const rel = (r) => DIR + "/" + r.file;
      ctx.liked = liked.slice(-4).map((r) => ({ file: rel(r), prompt: r.prompt || it.prompt }));
      ctx.others = it.results.filter((r) => !r.liked).slice(-4).map((r) => ({ file: rel(r), prompt: r.prompt || it.prompt }));
    }
    const images = (task === "bible" ? (ctx.refs || []).map((r) => path.join(dir, r))
      : task === "refine" ? it.results.filter((r) => r.liked).slice(-4).map((r) => path.join(genDir(id), r.file))
      : task === "scenes" || task === "variants" ? (bible.refs || []).slice(0, 3).map((r) => path.join(dir, r)).filter((f) => fs.existsSync(f)) : [])
      .concat(["bible", "scenes"].includes(task) ? stg.images.slice(0, 3) : [])
      // 장면 짜기: 자료 속 그림도 직접 보고 장면에 맞는 것만 고르게 (로고·글자로 본 것은 뺌)
      .concat(task === "scenes" ? (() => { try { return require("./docimages").readIndex(dir).items.filter((x) => !/로고|글자|표/.test(x.use || "")).slice(0, 8).map((x) => path.join(dir, x.file)).filter((f) => fs.existsSync(f)); } catch { return []; } })() : []);
    const eng = engine();
    const label = { bible: "스타일 가이드 분석", scenes: "장면 리스트 작성", variants: "방향 변주 작성", refine: "좋음 기반 다듬기" }[task];
    if (!label) throw new Error("알 수 없는 기획 작업입니다.");
    plans.set(id, label);
    event({ log: "기획 담당(" + engName(eng) + "): " + label + " 중… (보통 30초~2분)" });
    try {
      const out = await planner.run(task, ctx, { cwd: dir, engine: eng, images });
      const j2 = read(id);
      if (task === "bible") {
        const b = Object.assign(readBible(id), out, { refs: ctx.refs.slice(0, 3), locked: false, note: ctx.bibleNote });
        writeBible(id, b);
        event({ log: "스타일 가이드 초안이 나왔습니다. 확인 후 '고정'을 누르세요.", changed: true });
      } else if (task === "scenes") {
        // 합성 장면: 기획 담당이 고른 참고 이미지(역할 순서)를 그대로 붙인다 — 실제로 있는 파일만, 최대 4개
        const okRef = (r) => typeof r === "string" && (/^(flow:|하트$|좋음$)/.test(r) || fs.existsSync(path.join(projDir(id), r)));
        const batch = newId() + "@" + new Date().toISOString(); const add = (out.items || []).map((x) => normItem({ batch, title: x.title, desc: x.desc, prompt: x.prompt, refs: (Array.isArray(x.refs) ? x.refs : []).filter(okRef).slice(0, 4), refNote: String(x.refNote || "").slice(0, 200), stage: "탐색" }));
        // 같은 장면이 또 생기지 않게: 번호(#01·01.·①)나 제목이 같은 장면이 이미 있으면 새로 붙이지 않고 그 장면을 고친다
        //   (지시가 두 번 돌거나 '다시 진행'으로 같은 기획을 다시 짜도 리스트가 두 배로 늘지 않음)
        const live = read(id); // AI가 답하는 동안 다른 지시가 장면을 넣었을 수 있다 → 지금 리스트 기준으로
        const added = [], merged = [];
        for (const it of add) {
          const hit = live.items.find((x) => sameScene(x.title, it.title));
          if (hit) {
            if (!(hit.results || []).length) { hit.title = it.title; hit.desc = it.desc; hit.prompt = it.prompt; if (it.refs.length) hit.refs = it.refs; }
            else if (!hit.desc) hit.desc = it.desc;
            merged.push(hit.title);
          } else { live.items.push(it); added.push(it); }
        }
        write(id, live);
        event({ log: "장면 " + added.length + "개를 추가했습니다." + (merged.length ? " (이미 있던 장면 " + merged.length + "개는 새로 만들지 않고 그대로 이어서 써요)" : ""), changed: true });
      } else if (task === "variants") {
        const t = j2.items.find((x) => x.id === itemId);
        t.variants = (out.variants || []).map((v) => ({ id: newId(), label: v.label, desc: v.desc, prompt: v.prompt, on: true }));
        t.stage = "탐색"; write(id, j2);
        event({ log: (t.title || "장면") + ": 방향 " + t.variants.length + "가지를 만들었습니다.", changed: true });
      } else if (task === "refine") {
        const t = j2.items.find((x) => x.id === itemId);
        t.history.push({ round: t.round, stage: t.stage, prompt: t.prompt, at: now() });
        t.prompt = out.prompt; t.why = out.why || "";
        t.round += 1; t.stage = "수렴"; t.variants = [];
        if (!t.refs.includes("좋음")) t.refs.unshift("좋음");
        write(id, j2);
        event({ log: (t.title || "장면") + ": " + t.round + "라운드 프롬프트로 다듬었습니다.", changed: true });
      }
      plans.delete(id);
      return view(id);
    } finally {
      plans.delete(id);
      event({});
    }
  });

  handle("gen:trash", ({ id, picks }) => {
    // 생성 중에도 지울 수 있다 — 생성이 끝나 결과를 붙일 때 지운 것은 다시 붙이지 않는다
    const job = read(id), t = readTrash(id);
    let n = 0;
    for (const p of picks || []) {
      const it = job.items.find((x) => x.id === p.itemId);
      const r = it && it.results.find((x) => x.mediaId === p.mediaId);
      if (!r) continue;
      const entry = { itemId: it.id, itemTitle: it.title, deletedAt: now(), result: Object.assign({}, r) };
      if (r.file && fs.existsSync(path.join(genDir(id), r.file))) {
        const ext = path.extname(r.file), base = path.basename(r.file, ext);
        const name = unique(trashDir(id), base, ext);
        fs.mkdirSync(trashDir(id), { recursive: true });
        fs.renameSync(path.join(genDir(id), r.file), path.join(trashDir(id), name));
        entry.trashFile = name;
      }
      t.items.unshift(entry);
      if (!r.liked && !r.aFile) signal({ type: "dislike", media: r.mediaId, project: id, title: it.title, prompt: r.prompt || it.prompt }, true);
      it.results = it.results.filter((x) => x !== r);
      for (const x of job.items) x.refs = x.refs.filter((ref) => ref !== "flow:" + r.mediaId);
      n++;
    }
    write(id, job); writeTrash(id, t);
    event({ log: "후보 이미지 " + n + "장을 휴지통으로 옮겼습니다. (04_generate/_trash · 되돌릴 수 있음)", changed: true });
    return view(id);
  });
  // 컷(장면) 여러 개를 한 번에 빼기 — 이미지·영상 파일은 휴지통으로 (버려진 파일이 폴더에 쌓이지 않게)
  handle("gen:delScenes", ({ id, itemIds }) => {
    // 생성 중에도 지울 수 있다. 지금 영상을 만들고 있는 바로 그 컷만 끝난 뒤에 지우게 한다 (영상 파일이 엉키지 않게)
    const vbusy = new Set(vtrack.filter((t) => t.id === id && t.status === "생성 중").map((t) => t.itemId));
    const blocked = (itemIds || []).filter((x) => vbusy.has(x));
    if (blocked.length && blocked.length === (itemIds || []).length) throw new Error("지금 영상을 만들고 있는 컷이라 영상이 끝난 뒤에 지울 수 있어요.");
    const ids = new Set((itemIds || []).filter((x) => !vbusy.has(x)));
    const job = read(id), t = readTrash(id);
    let imgs = 0, vids = 0;
    for (const it of job.items.filter((x) => ids.has(x.id))) {
      for (const r of it.results) {
        const entry = { itemId: it.id, itemTitle: it.title, deletedAt: now(), result: Object.assign({}, r), scene: normItem(Object.assign({}, it, { results: [], videos: [] })) };
        if (r.file && fs.existsSync(path.join(genDir(id), r.file))) {
          const ext = path.extname(r.file), base = path.basename(r.file, ext), name = unique(trashDir(id), base, ext);
          fs.mkdirSync(trashDir(id), { recursive: true }); fs.renameSync(path.join(genDir(id), r.file), path.join(trashDir(id), name)); entry.trashFile = name;
        }
        t.items.unshift(entry); imgs++;
      }
      for (const v of it.videos || []) {
        if (v.file && fs.existsSync(path.join(vidDir(id), v.file))) {
          const tdir = path.join(vidDir(id, true), "_trash"); fs.mkdirSync(tdir, { recursive: true });
          fs.renameSync(path.join(vidDir(id), v.file), path.join(tdir, unique(tdir, path.basename(v.file, path.extname(v.file)), path.extname(v.file)))); vids++;
        }
      }
    }
    const gone = job.items.filter((x) => ids.has(x.id));
    job.items = job.items.filter((x) => !ids.has(x.id));
    write(id, job); writeTrash(id, t);
    event({ log: "컷 " + gone.length + "개를 뺐습니다." + (imgs || vids ? " (이미지 " + imgs + "장 · 영상 " + vids + "개는 휴지통으로)" : ""), changed: true });
    return view(id);
  });
  // AI 검수 결과 표시 (장면마다 한 장) — 사용자가 확인하고 A컷으로 확정
  handle("gen:aiPick", ({ id, picks }) => {
    const job = read(id);
    for (const p of picks || []) {
      const it = job.items.find((x) => x.id === p.itemId); if (!it) continue;
      for (const r of it.results) { if (p.mediaId && r.mediaId === p.mediaId) r.aiPick = String(p.why || "AI 추천"); else delete r.aiPick; }
    }
    write(id, job); event({ log: "AI 검수: 장면 " + (picks || []).length + "개에 추천 컷을 표시했어요.", changed: true });
    return view(id);
  });
  handle("gen:trashList", ({ id }) => readTrash(id).items.map((e) => {
    const f = e.trashFile && path.join(trashDir(id), e.trashFile);
    return { key: e.result.mediaId, itemId: e.itemId, itemTitle: e.itemTitle, deletedAt: e.deletedAt, round: e.result.round, acut: !!e.result.aFile, url: f && fs.existsSync(f) ? fileUrl(f) : "" };
  }));
  handle("gen:restore", ({ id, keys }) => {
    const job = read(id), t = readTrash(id);
    const all = !keys || !keys.length;
    let n = 0;
    t.items = t.items.filter((e) => {
      if (!all && !keys.includes(e.result.mediaId)) return true;
      let it = job.items.find((x) => x.id === e.itemId);
      if (!it) { it = normItem(e.scene ? Object.assign({}, e.scene, { results: [], videos: [] }) : { title: e.itemTitle || "되돌린 이미지", desc: "", prompt: e.result.prompt || "", refs: [] }); it.id = e.itemId; job.items.push(it); }
      const r = Object.assign({}, e.result);
      if (e.trashFile && fs.existsSync(path.join(trashDir(id), e.trashFile))) {
        const ext = path.extname(r.file || e.trashFile), base = path.basename(r.file || e.trashFile, ext);
        const name = unique(genDir(id), base, ext);
        fs.renameSync(path.join(trashDir(id), e.trashFile), path.join(genDir(id), name));
        r.file = name;
      }
      it.results.push(r); n++;
      return false;
    });
    write(id, job); writeTrash(id, t);
    event({ log: "휴지통에서 " + n + "장을 되돌렸습니다.", changed: true });
    return view(id);
  });
  handle("gen:trashEmpty", ({ id }) => {
    const t = readTrash(id);
    for (const e of t.items) if (e.trashFile) { try { fs.unlinkSync(path.join(trashDir(id), e.trashFile)); } catch {} }
    const n = t.items.length;
    writeTrash(id, { items: [] });
    event({ log: "휴지통을 비웠습니다 (" + n + "장 완전 삭제).", changed: true });
    return view(id);
  });

  // ---------- 사용량 (Flow 크레딧 · ChatGPT 사용률 · 오늘 횟수) ----------
  let usageBusy = false;
  async function refreshUsage() {
    if (usageBusy) return usage.view();
    usageBusy = true;
    try {
      if (!state.running && (await flow.alive().catch(() => false))) {
        const c = await queue(() => flow.credits()).catch(() => null);
        if (c) usage.setFlow(c);
      }
      const cs = codex.status();
      if (cs.found && cs.loggedIn) { const g = await codex.rateLimits().catch(() => null); if (g && !g.error) usage.setGpt(g); }
      await readHfBalance(false);
      const cw = usage.view().claudeWeb;
      if ((!cw || Date.now() - (cw.at || 0) > 5 * 60e3) && (await flow.alive().catch(() => false))) {
        const c = await claudeWeb().read().catch((e) => ({ error: e.message, at: Date.now() }));
        if (c && !c.error) usage.setClaudeWeb(c.login ? { login: true, at: Date.now() } : c);
      }
    } finally { usageBusy = false; }
    const v = usage.view();
    progress({ type: "usage", usage: v });
    return v;
  }
  let _cw = null, claudePoll = null;
  const claudeWeb = () => _cw || (_cw = new ClaudeUsage(flow));
  handle("usage:get", () => usage.view());
  // Claude 사용량 연결: 전용 창에 claude.ai 사용량 화면을 띄워 로그인하게 한다
  handle("usage:claudeConnect", async () => {
    const cu = claudeWeb();
    await cu.page(true); await cu.goto("https://claude.ai/settings/usage"); await cu.front();
    try { await flow.show && flow.show(); } catch {}
    const c = await cu.read().catch((e) => ({ error: e.message }));
    if (c && !c.error) usage.setClaudeWeb(c.login ? { login: true, at: Date.now() } : c);
    // 로그인을 기다리며 5초마다 다시 읽는다 (최대 10분) — 로그인이 끝나면 사용량 화면으로 가서 읽어 온다
    if (!c || c.error || c.login) {
      if (!claudePoll) {
        claudePoll = (async () => {
          for (let i = 0; i < 120; i++) {
            await new Promise((r) => setTimeout(r, 5000));
            const r = await cu.read().catch(() => null);
            if (r && !r.login && !r.error) { usage.setClaudeWeb(r); progress({ type: "usage", usage: usage.view() }); break; }
          }
          claudePoll = null;
        })();
      }
    }
    const v = usage.view(); progress({ type: "usage", usage: v }); return v;
  });
  handle("fun:get", () => fun.view());
  handle("fun:event", ({ kind, who, emo }) => {
    if (!["visit", "collect", "pet", "cheer", "emote", "fever"].includes(kind)) throw new Error("알 수 없는 동작");
    return funAward(kind, 1, { who, emo });
  });
  handle("usage:refresh", () => refreshUsage());

  // ---------- 내 스타일(취향) 학습 ----------
  const tasteFor = (id) => { try { return read(id).useTaste === false ? "" : taste.promptText(); } catch { return ""; } };
  let learning = false;
  function signal(sig, quiet) {
    if (["like", "acut", "feedback", "direction"].includes(sig.type)) funAward(sig.type);
    try { taste.add(sig); } catch { return; }
    if (quiet) return;
    // 새 기록이 6개 쌓이면 쉬는 시간에 소라가 취향을 다시 정리
    if (taste.newSince(taste.load()) >= 6 && !learning && !plans.size && !state.running) setTimeout(() => learnTaste(true).catch(() => {}), 2000);
  }
  async function learnTaste(auto) {
    if (learning) throw new Error("이미 취향을 정리하는 중입니다.");
    const t = taste.load();
    const sigs = t.signals.slice(-60);
    if (sigs.length < 3) throw new Error("아직 기록이 적습니다. 좋음·A컷·피드백이 3개 이상 쌓이면 학습할 수 있어요.");
    const root = workspace().root;
    const label = { like: "좋음", acut: "A컷", feedback: "피드백", direction: "디렉션", dislike: "지움" };
    const lines = sigs.map((x) => "- [" + label[x.type] + "] " + (x.title ? x.title + " — " : "") + (x.text || x.prompt || "").slice(0, 220));
    const imgs = sigs.filter((x) => (x.type === "acut" || x.type === "like") && x.image && fs.existsSync(x.image)).slice(-6);
    const rel = imgs.map((x) => path.relative(root, x.image)).filter((r) => !r.startsWith(".."));
    learning = true;
    if (!auto) plans.set("", "취향 정리");
    event({ log: "소라: 지금까지 고른 그림들로 취향을 정리하는 중… (" + sigs.length + "개 기록)" });
    try {
      const out = await planner.run("taste", { lines, images: rel, prev: taste.promptText(t) }, { cwd: root, engine: engine(), images: imgs.map((x) => x.image) });
      const nt = taste.setProfile({ summary: out.summary || "", likes: out.likes || [], avoid: out.avoid || [], promptHints: out.promptHints || "" }, sigs.length);
      event({ log: "소라: 취향을 새로 정리했어요 — " + (out.summary || "").slice(0, 80), changed: true });
      progress({ type: "taste", taste: taste.view() });
      funAward("taste");
      return taste.view();
    } finally { learning = false; if (!auto) plans.delete(""); event({}); }
  }
  handle("taste:get", () => Object.assign(taste.view(), { learning }));
  handle("taste:learn", () => learnTaste(false));
  handle("taste:reset", () => { taste.reset(); event({ log: "내 스타일 기록을 모두 지웠습니다.", changed: true }); return taste.view(); });
  handle("taste:setProject", ({ id, on }) => { const job = read(id); job.useTaste = !!on; write(id, job); return view(id); });

  // proposals: the planner suggests, the user approves in the app, then apply-handlers write
  async function propose(id, task, ctx, images, label) {
    while (plans.has(id)) await new Promise((r) => setTimeout(r, 1500));
    const eng = engine();
    plans.set(id, label);
    event({ log: "기획 담당(" + engName(eng) + "): " + label + " 중… (보통 30초~2분)" });
    try { return await planner.run(task, ctx, { cwd: projDir(id), engine: eng, images }); }
    finally { plans.delete(id); event({}); }
  }

  // 장면 피드백 → 새 프롬프트 제안
  handle("fb:propose", async ({ id, itemId, feedback, mediaIds }) => {
    if (!String(feedback || "").trim()) throw new Error("피드백을 적어 주세요.");
    const job = read(id), bible = readBible(id);
    const it = job.items.find((x) => x.id === itemId);
    if (!it) throw new Error("장면을 찾을 수 없습니다.");
    const picked = (mediaIds && mediaIds.length ? it.results.filter((r) => mediaIds.includes(r.mediaId)) : it.results.slice(-2)).filter((r) => r.file);
    const ctx = { title: it.title, desc: it.desc, prompt: it.prompt, feedback, bible: bibleText(bible), direction: directionText(id), taste: tasteFor(id),
      targets: picked.map((r) => ({ file: DIR + "/" + r.file, prompt: r.prompt || it.prompt })) };
    const out = await propose(id, "feedback", ctx, picked.map((r) => path.join(genDir(id), r.file)), "피드백 반영");
    return { read: out.read || "", change: out.change || "", prompt: out.prompt || "", mediaIds: picked.map((r) => r.mediaId) };
  });
  handle("fb:apply", ({ id, itemId, feedback, prompt, change, refIds }) => {
    const job = read(id);
    const it = job.items.find((x) => x.id === itemId);
    if (!it) throw new Error("장면을 찾을 수 없습니다.");
    if (!String(prompt || "").trim()) throw new Error("프롬프트가 비어 있습니다.");
    it.history.push({ round: it.round, stage: it.stage, prompt: it.prompt, at: now(), feedback });
    it.feedback = (it.feedback || []).concat([{ at: now(), round: it.round, text: feedback, change: change || "", refs: refIds || [] }]).slice(-30);
    it.prompt = String(prompt).trim(); it.why = change || "";
    it.round += 1; it.stage = it.stage === "확정" ? "확정" : "수렴"; it.variants = [];
    for (const m of refIds || []) { const k = "flow:" + m; if (!m.startsWith("gpt-") && !m.startsWith("gem-") && !it.refs.includes(k)) it.refs.unshift(k); }
    it.refs = it.refs.slice(0, 4);
    it.error = ""; it.status = "대기";
    write(id, job);
    event({ log: (it.title || "장면") + ": 피드백을 반영해 " + it.round + "라운드 프롬프트로 바꿨습니다.", changed: true });
    signal({ type: "feedback", project: id, title: it.title, text: feedback });
    return view(id);
  });

  // 디렉팅: 방향 기록 → 바이블·장면 수정안 → 승인한 것만 적용
  handle("dir:add", ({ id, text }) => {
    if (!String(text || "").trim()) throw new Error("디렉션 내용을 적어 주세요.");
    const d = readDir(id);
    const n = { id: newId(), text: String(text).trim(), at: now(), active: true, applied: [] };
    // 전체 길이(예: 60초 오프닝 ↔ 30초 오프닝)가 다른 예전 디렉션은 새 것으로 대체 — 서로 다른 길이가 함께 기획·생성에 들어가던 문제
    const lenOf = (t) => { const m = String(t || "").match(/(\d{1,4})\s*초\s*(?:짜리\s*)?(?:오프닝|영상|분량|길이|버전|티저|광고)/); return m ? Number(m[1]) : null; };
    const L = lenOf(n.text);
    if (L) for (const o of d.notes) if (o.active !== false && lenOf(o.text) && lenOf(o.text) !== L) { o.active = false; o.supersededBy = n.id; }
    d.notes.unshift(n); writeDir(id, d);
    event({ log: "새 디렉션: " + n.text, changed: true });
    signal({ type: "direction", project: id, text: n.text });
    return { note: n, view: view(id) };
  });
  // AI 검수용 '지켜야 할 것': 켜진 디렉션 + 스타일 가이드의 반드시·피할 것 + 작업 설명의 필수·피할 것
  function directionRules(id) {
    const d = readDir(id), b = readBible(id) || {}, pj = readJson(path.join(projDir(id), "project.json"), {});
    const lines = [];
    for (const n of d.notes.filter((x) => x.active !== false)) lines.push("- 디렉션: " + n.text);
    if ((b.must || []).length) lines.push("- 반드시: " + b.must.join(" / "));
    if ((b.avoid || []).length) lines.push("- 피할 것: " + b.avoid.join(" / "));
    if (String(pj.must || "").trim()) lines.push("- 작업 설명 필수: " + String(pj.must).trim());
    if (String(pj.avoid || "").trim()) lines.push("- 작업 설명 피할 것: " + String(pj.avoid).trim());
    return lines.join("\n");
  }
  // AI 추천(검수): 최신 라운드 결과만, 디렉션을 어긴 결과는 빼고 고른다. 모두 어기면 고르지 않는다
  handle("gen:reviewPick", async ({ id, itemId }) => {
    const job = read(id), it = job.items.find((x) => x.id === itemId); if (!it) throw new Error("장면을 찾지 못했어요.");
    const withFile = it.results.filter((r) => r.file && fs.existsSync(path.join(genDir(id), r.file)));
    if (!withFile.length) return { mediaId: null, why: "검수할 결과가 없어요", rejected: [] };
    const latest = Math.max(...withFile.map((r) => Number(r.round) || 1));
    const rs = withFile.filter((r) => (Number(r.round) || 1) === latest).slice(-8);
    const rules = directionRules(id);
    // 비교 기준: 스타일 레퍼런스(최대 2) + 다른 장면에서 이미 고른 A컷(최대 2)
    const bib = readBible(id) || {}, styleRefs = (bib.refs || []).slice(0, 2).map((r) => path.join(projDir(id), r)).filter((f) => fs.existsSync(f));
    const aRefs = job.items.filter((x) => x.id !== itemId).map((x) => (x.results || []).find((r) => r.hearted && r.file)).filter(Boolean).slice(-2).map((r) => path.join(genDir(id), r.file)).filter((f) => fs.existsSync(f));
    const RULES = "너는 영상팀 아트디렉터다. 같은 장면의 후보 이미지들을 하나씩 직접 열어 보고 가장 좋은 한 장을 고른다.\n" +
      "1순위: 프로젝트 디렉션을 지켰는지 — 디렉션에서 금지한 것(예: 목업, 건물, 사람, 글자)이 보이거나 반드시 할 것을 어긴 결과는 아무리 좋아도 고르지 않고 violations에 이유와 함께 적는다.\n" +
      "2순위: 장면 설명·스타일 가이드와 맞는지, 구도·완성도, 일그러짐·뭉개짐·글자 같은 AI 티가 없는지, 영상으로 움직이기 좋은지.\n" +
      "미감 기준 F의 8가지를 각 후보마다 10점 만점으로 매기고 합계가 가장 높은 것을 고른다. 비교 기준 이미지(스타일 references·이미 고른 A컷)와 색·빛·질감이 어긋나면 크게 감점한다.\n" +
      "모든 후보가 디렉션을 어기면 n은 0. JSON만: {\"scores\":[{\"n\":번호,\"total\":합계}],\"n\":번호(1부터, 없으면 0),\"why\":\"한국어 한 문장 — 왜 이것이 가장 아름답고 장면에 맞는지\",\"violations\":[{\"n\":번호,\"reason\":\"어긴 점 한국어 짧게\"}]}";
    let pick = null, why = "", rejected = [];
    try {
      const a = await invoke("planner:ask", { id, images: rs.map((r) => path.join(genDir(id), r.file)).concat(styleRefs, aRefs), rules: RULES,
        prompt: "## 프로젝트 디렉션 (반드시 지킬 것)\n" + (rules || "(따로 없음)") + "\n\n## 장면: " + it.title + " — " + (it.desc || "") + "\n최신 라운드(R" + latest + ") 후보 파일 (프로젝트 폴더 기준, 하나씩 열어서 볼 것):\n" + rs.map((r, k) => (k + 1) + ". 04_generate/" + r.file).join("\n") +
          (styleRefs.length || aRefs.length ? "\n\n## 비교 기준 이미지 (후보 아님 — 색·빛·질감·완성도의 기준)\n" + styleRefs.concat(aRefs).map((f) => "- " + path.relative(projDir(id), f).replace(/\\/g, "/")).join("\n") : "") });
      const t = String(a.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t); const j = require("./jsonfix").parseLoose(t);
      rejected = (j.violations || []).map((v) => ({ r: rs[Number(v.n) - 1], reason: String(v.reason || "디렉션 위반").slice(0, 100) })).filter((v) => v.r);
      const bad = new Set(rejected.map((v) => v.r.mediaId));
      const k = Number(j.n) - 1;
      if (rs[k] && !bad.has(rs[k].mediaId)) { pick = rs[k]; why = String(j.why || "").slice(0, 140); }
      else if (!rejected.length || rejected.length < rs.length) { pick = rs.filter((r) => !bad.has(r.mediaId)).pop() || null; why = pick ? "디렉션에 맞는 최신 결과로 골랐어요" : ""; }
    } catch (e) {
      // 비교를 못 했을 때도 이전 라운드는 고르지 않는다
      pick = rs[rs.length - 1]; why = "비교하지 못해 최신 라운드의 가장 최근 결과로 골랐어요 (디렉션 확인은 못 함)";
    }
    // 어긴 결과는 표시해 둔다 (고르기 화면에서 보이게)
    const j2 = read(id), t2 = j2.items.find((x) => x.id === itemId);
    if (t2) { for (const r of t2.results) { const v = rejected.find((x) => x.r.mediaId === r.mediaId); if (v) r.dirReject = v.reason; } write(id, j2); }
    if (!pick) return { mediaId: null, why: "최신 라운드(R" + latest + ") 결과가 모두 디렉션에 맞지 않아요 — " + rejected.map((v) => v.reason).slice(0, 2).join(" / ") + ". 다시 생성이 필요해요", rejected: rejected.map((v) => ({ mediaId: v.r.mediaId, reason: v.reason })), round: latest };
    return { mediaId: pick.mediaId, why, round: latest, rejected: rejected.map((v) => ({ mediaId: v.r.mediaId, reason: v.reason })) };
  });
  handle("dir:toggle", ({ id, noteId, on }) => { const d = readDir(id); const n = d.notes.find((x) => x.id === noteId); if (n) { n.active = !!on; writeDir(id, d); } return view(id); });
  handle("dir:del", ({ id, noteId }) => { const d = readDir(id); d.notes = d.notes.filter((x) => x.id !== noteId); writeDir(id, d); return view(id); });
  handle("dir:propose", async ({ id, noteId }) => {
    const d = readDir(id), n = d.notes.find((x) => x.id === noteId);
    if (!n) throw new Error("디렉션을 찾을 수 없습니다.");
    const job = read(id), bible = readBible(id);
    const b = Object.assign({}, bible, { locked: true });
    const ctx = { text: n.text, others: directionText(id, noteId), taste: tasteFor(id), brief: briefText(id), stage: stageText(id).text, bible: bible.summary || bible.promptCore ? bibleText(b) : "", bibleLocked: bible.locked,
      scenes: job.items.filter((x) => x.stage !== "확정").map((x) => ({ id: x.id, title: x.title, prompt: x.prompt })) };
    const out = await propose(id, "direct", ctx, [], "디렉션 반영안 작성");
    const byId = new Map(job.items.map((x) => [x.id, x]));
    const scenes = (out.scenes || []).filter((x) => byId.has(x.id) && String(x.prompt || "").trim())
      .map((x) => ({ id: x.id, title: byId.get(x.id).title, before: byId.get(x.id).prompt, prompt: x.prompt, why: x.why || "" }));
    const keys = ["summary", "texture", "composition", "lighting", "mood", "must", "avoid", "promptCore"];
    const bibleChanges = [];
    for (const k of keys) {
      const v = out.bible && out.bible[k];
      if (v == null || (Array.isArray(v) ? !v.length : !String(v).trim())) continue;
      const before = Array.isArray(bible[k]) ? bible[k].join(", ") : String(bible[k] || "");
      const after = Array.isArray(v) ? v.join(", ") : String(v);
      if (before.trim() !== after.trim()) bibleChanges.push({ key: k, before, after });
    }
    return { summary: out.summary || "", bible: bibleChanges, scenes };
  });
  handle("dir:apply", ({ id, noteId, bible: bch, scenes }) => {
    const d = readDir(id), n = d.notes.find((x) => x.id === noteId);
    const job = read(id);
    let sc = 0, bc = 0;
    for (const x of scenes || []) {
      const it = job.items.find((y) => y.id === x.id);
      if (!it || !String(x.prompt || "").trim()) continue;
      it.history.push({ round: it.round, stage: it.stage, prompt: it.prompt, at: now(), feedback: "디렉션: " + (n ? n.text : "") });
      it.prompt = String(x.prompt).trim(); it.why = "디렉션 반영 — " + (x.why || (n ? n.text : ""));
      it.round += 1; it.variants = []; it.status = "대기"; it.error = "";
      if (it.stage === "수렴") it.stage = "탐색";
      sc++;
    }
    write(id, job);
    if (bch && bch.length) {
      const b = readBible(id);
      for (const c of bch) { b[c.key] = ["must", "avoid"].includes(c.key) ? toList(c.after) : c.after; bc++; }
      writeBible(id, b);
    }
    if (n) { n.applied.push({ at: now(), scenes: sc, bible: bc }); writeDir(id, d); }
    event({ log: "디렉션 반영: 스타일 가이드 " + bc + "항목, 장면 " + sc + "개 프롬프트 변경", changed: true });
    return view(id);
  });

  // ---------- 생성할 Flow 창 지정 ----------
  handle("flow:arm", async () => {
    if (!(await flow.alive())) await flow.launch();
    const n = await flow.armPick();
    return { n, tabs: (await flow.listTabs()).tabs };
  });
  handle("flow:picked", async () => ({ targetId: await flow.pollPick() }));
  handle("flow:disarm", async () => { await flow.disarmPick(); return true; });
  // 작업 창: 보면서(직접) / 뒤에서(백그라운드) — 설정에 기억
  try { flow.windowMode = (settings && settings.publicView().workWindow) || "back"; } catch {}
  handle("flow:windowMode", async ({ mode }) => { const m = await flow.setWindowMode(mode).catch(() => (flow.windowMode = mode === "back" ? "back" : "show")); try { settings.update({ workWindow: m }); } catch {} return m; });
  handle("flow:pin", ({ id, targetId }) => {
    const doPin = async () => {
      const info = await flow.pin(targetId);
      // 프로젝트 안에서 고른 탭은 그 프로젝트 주소로만 기억한다 — 앱 전체의 '지정 탭'으로 남겨 두면 다른 프로젝트 생성도 그 탭으로 가 버린다
      if (id && info.project) { const job = read(id); job.flowUrl = info.url; write(id, job); await flow.unpin().catch(() => {}); info.scoped = true; }
      event({ log: "생성 위치 지정: " + (info.title || info.url) + (info.project ? "" : " (아직 Flow 프로젝트 화면이 아닙니다 — 그 탭에서 프로젝트를 열어 주세요)"), changed: true });
      return info;
    };
    // 생성 중이면 지금 장면이 끝난 뒤에 바꾼다 — 버튼이 대답 없이 멈춰 있던 문제 (예전엔 생성이 다 끝날 때까지 기다렸음)
    if (qDepth > 0) { queue(doPin).catch((e) => event({ log: "생성 위치를 바꾸지 못했어요: " + (e.message || e), error: true })); return { pending: true }; }
    return queue(doPin);
  });
  handle("flow:unpin", async () => { await flow.unpin(); return true; });

  // ---------- Flow window ----------
  // ---------- 프로젝트 삭제 (휴지통으로) ----------
  handle("project:trash", ({ id }) => {
    if (runsOf(id).length || plans.has(id) || vtrack.some((t) => t.id === id && (t.status === "생성 중" || t.status === "대기"))) throw new Error("이 프로젝트에서 생성·기획이 진행 중이에요. 끝난 뒤에 삭제해 주세요.");
    const r = workspace().trashProject(id);
    process.emit("hs-project-trashed", id);
    progress({ type: "projects", changed: true });
    return r;
  });
  // ---------- 프로젝트 복제 ----------
  // 폴더 전체(자료·기획·생성 결과)를 새 이름으로 복사. 생성 창(Flow·Gemini 주소)은 원본과 섞이지 않게 비운다.
  handle("project:duplicate", ({ id, name }) => {
    const ws = workspace(), src = projDir(id);
    if (!fs.existsSync(src)) throw new Error("프로젝트를 찾지 못했어요");
    const meta = readJson(path.join(src, "project.json"), {});
    const d = new Date(), stamp = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    const base = String(name || (meta.name || id) + " 복사본").replace(/[\\/:*?"<>|]/g, " ").trim().slice(0, 60) || "복사본";
    let nid = stamp + "_" + base, k = 2;
    while (fs.existsSync(projDir(nid))) nid = stamp + "_" + base + " " + k++;
    const dst = projDir(nid);
    fs.cpSync(src, dst, { recursive: true, errorOnExist: false });
    const pj = Object.assign({}, meta, { name: name || base }); delete pj.flowUrl; delete pj.gemUrl; delete pj.visibility;
    ws.saveProject(nid, pj);
    try { const lf = path.join(dst, "04_generate", LIST); if (fs.existsSync(lf)) { const j = readJson(lf, {}); delete j.flowUrl; delete j.gemUrl; fs.writeFileSync(lf, JSON.stringify(j, null, 2)); } } catch {}
    progress({ type: "projects", changed: true });
    return nid;
  });
  handle("project:trashList", () => workspace().listTrash());
  handle("project:restore", ({ key }) => { const r = workspace().restoreProject(key); progress({ type: "projects", changed: true }); return r; });
  handle("project:purge", ({ key }) => workspace().purgeProject(key));
  handle("flow:status", async () => { const f = await flow.status(); if (f.url && /flow|labs\.google|accounts\.google/.test(f.url)) rememberLogin("flow", f); return Object.assign(f, { known: siteKnown().flow, busy: state.running, pinned: await flow.pinnedInfo().catch(() => null) }); });
  // ---------- 시작 준비 (도구 자동 설치 + 로그인만) ----------
  const setup = require("./setup");
  let setupBusy = null;
  async function setupStatus() {
    const st = await setup.statusAsync();
    let f = { running: false };
    try { f = await flow.status(); } catch {}
    st.flow = { running: !!f.running, signIn: !!f.signIn, ready: !!(f.running && !f.signIn && /flow|labs\.google/.test(f.url || "")) };
    rememberLogin("flow", f.url && /flow|labs\.google|accounts\.google/.test(f.url) ? f : null);
    // 로그인을 마쳤으면 다음부터는 원래 모드(사일런트면 숨은 브라우저)로
    if (st.flow.ready && flow.needLogin && Date.now() - (flow.loginOpenedAt || 0) > 5000) flow.needLogin = false;
    if (st.flow.ready) { const s0 = settings.publicView(); if (!s0.flowSignedIn) { try { settings.update({ flowSignedIn: true }); } catch {} } }
    st.flowSignedIn = st.flow.ready || !!settings.publicView().flowSignedIn;
    st.busy = setupBusy;
    st.setupDone = !!settings.publicView().setupDone;
    // 기획·채팅 AI 기본값: 사용자가 직접 고르기 전까지는 이 PC에서 쓸 수 있는 구독을 따라 자동으로 맞춘다
    //   Claude(로그인됨) → ChatGPT(Codex 로그인됨) → Gemini(구글 로그인만 있으면 됨, Flow와 같은 계정)
    const s1 = settings.publicView();
    const cl = st.claude || {}, cx = st.codex || {};
    const auto = cl.found && cl.loggedIn !== false ? "claude" : cx.loggedIn ? "codex" : st.flowSignedIn ? "gemini" : "";
    st.engine = { auto, picked: !!s1.enginePicked, planner: engine(), ad: adEngine() };
    if (auto && !s1.enginePicked && (s1.plannerEngine !== auto || (s1.adEngine && s1.adEngine !== auto))) {
      try { settings.update({ plannerEngine: auto, adEngine: "" }); st.engine.planner = st.engine.ad = auto; st.engine.changed = true; event({ engineAuto: auto, log: "기획·채팅 AI를 " + ({ claude: "Claude", codex: "ChatGPT", gemini: "Gemini" })[auto] + "로 맞췄어요 (이 PC에서 쓸 수 있는 구독 기준 · 설정에서 바꿀 수 있어요)" }); } catch {}
    }
    return st;
  }
  // 앱을 켤 때 한 번: 구독 상태를 보고 기본 AI를 맞춘다 (사용자가 고른 적이 있으면 건드리지 않음)
  setTimeout(() => { try { if (!settings.publicView().enginePicked) setupStatus().catch(() => {}); } catch {} }, 9000);
  handle("setup:status", () => setupStatus());
  handle("setup:auto", async ({ codex: withCodex } = {}) => {
    if (setupBusy) throw new Error("이미 준비 중입니다.");
    const errors = {};
    try {
      setupBusy = "claude";
      try { await setup.installClaude((m) => { progress(m); event({ log: m }); }); } catch (e) { errors.claude = e.message; }
      if (withCodex !== false) {
        setupBusy = "codex";
        try { await setup.installCodex((m) => { progress(m); event({ log: m }); }); } catch (e) { errors.codex = e.message; }
      }
    } finally { setupBusy = null; }
    return Object.assign(await setupStatus(), { errors });
  });
  handle("setup:claudeLogin", async () => {
    const a = await setup.startClaudeLogin({
      onUrl: (url) => progress({ type: "setup", claudeUrl: url }),
      onNeedCode: () => progress({ type: "setup", claudeNeedCode: true }),
    });
    event({ log: "Claude 로그인 완료" + (a.email ? " (" + a.email + ")" : "") });
    return setupStatus();
  });
  handle("setup:claudeCode", ({ code }) => setup.sendClaudeCode(code));
  handle("setup:claudeCancel", () => setup.cancelClaudeLogin());
  // 로그인은 사람이 직접 해야 하므로 언제나 '보이는 창'으로 연다 (사일런트 모드의 숨은 브라우저로 열면 창이 안 떠서 로그인할 수 없었다)
  // '열기 · 로그인'을 누르면 바로 보이는 창으로 (생성 중이면 끝나는 대로) — 이후 작업은 다시 숨은 창으로 돌아간다
  const openVisible = async (url) => { const r = await flow.showForUser(url); if (r.waiting) return r; await flow.open(url); flow.loginOpenedAt = Date.now(); try { await flow.showNow(); } catch {} return r; };
  handle("setup:flowLogin", () => openVisible().then(() => setupStatus()));
  handle("setup:finish", () => { settings.update({ setupDone: true }); return true; });

  handle("flow:open", async ({ id }) => {
    const job = id ? read(id) : null;
    const r = await openVisible(job && job.flowUrl ? job.flowUrl : undefined);
    return Object.assign(await flow.status(), { waiting: !!(r && r.waiting) });
  });

  // ---------- Flow 점검 + 진단 기록 ----------
  handle("flow:check", ({ id }) => queue(async () => {
    const job = id ? read(id) : { flowUrl: "" };
    event({ log: "Flow 점검을 시작합니다. (생성하지 않습니다)" });
    const checks = await flow.selfCheck(job.flowUrl || undefined);
    if (!job.flowUrl) checks.push({ name: "이 프로젝트에 Flow 연결", ok: false, detail: "Flow 창에서 프로젝트를 연 뒤 '이 Flow 프로젝트 연결'을 누르세요" });
    const base = id ? await flow.snapshot(diagDir(id), "점검", null) : null;
    const result = { at: now(), checks, snapshot: base };
    if (id) fs.writeFileSync(path.join(diagDir(id), "check_latest.json"), JSON.stringify(result, null, 2), "utf8");
    const bad = checks.filter((c) => !c.ok);
    event({ log: bad.length ? "Flow 점검: 문제 " + bad.length + "개 — " + bad.map((c) => c.name).join(", ") : "Flow 점검: 모두 정상", error: bad.length > 0, changed: true });
    return result;
  }));
  function diagList(id, n) {
    const d = path.join(genDir(id), "_diagnostics");
    if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d).filter((f) => /\.json$/.test(f) && f !== "check_latest.json").sort().reverse().slice(0, n || 10).map((f) => {
      const j = readJson(path.join(d, f), {});
      const png = path.join(d, f.replace(/\.json$/, ".png"));
      return { name: f.replace(/\.json$/, ""), at: j.at, step: j.step, error: j.error, png: fs.existsSync(png) ? png : "", url: fs.existsSync(png) ? fileUrl(png) : "", rel: "04_generate/_diagnostics/" + f.replace(/\.json$/, "") };
    });
  }
  handle("diag:list", ({ id }) => ({ items: diagList(id, 12), check: readJson(path.join(genDir(id), "_diagnostics", "check_latest.json"), null) }));

  // ---------- AI 도우미 (대화) ----------
  const ASSIST_RULES = [
    "너는 공연·영상 제작 앱 '하이퍼 플로우' 안에 있는 AI 도우미다. 사용자는 디자이너다.",
    "항상 한국어로, 짧고 구체적으로 답한다. 영어를 섞지 않는다. 사용자를 '사장님' 같은 호칭으로 부르지 않는다.",
    "아래 '앱 상태'를 근거로 답한다. 진단 기록(스크린샷 .png, 화면 정보 .json)이 있으면 직접 열어 보고(Read) 무엇이 문제인지 판단한다.",
    "앱의 프로그램 코드는 고칠 수 없다. 대신 원인과 해결을 짧게 말하고, 앱이 할 수 있는 일은 사용자에게 여러 단계로 시키지 말고 아래 actions 버튼 하나(필요하면 두 개)로 바로 처리하게 한다. '직접 하실 일' 같은 번호 목록 안내는 쓰지 않는다. 프로그램 자체 문제로 보이면 '개발 요청이 필요한 문제'라고 분명히 말하고, 개발자에게 전달할 내용을 한두 줄로 요약한다.",
    "이미지 생성 기본은 Google Flow · Nano Banana 2.1이다(생성 확인창에서 Nano Banana 3 / Pro / 2 Lite도 고를 수 있다). 생성·다운로드는 사용자가 확인창에서 승인해야만 실행된다.",
    "필요할 때만 답 맨 끝에 다음 형식의 블록을 붙여 앱이 버튼으로 보여 주게 한다:",
    "```actions",
    "[{\"type\":\"open\",\"tab\":\"queue|scenes|cands|acuts|bible|dash|deliver\",\"label\":\"버튼 이름\"},",
    " {\"type\":\"check\",\"label\":\"Flow 점검 실행\"},",
    " {\"type\":\"set_prompt\",\"scene\":\"장면 id\",\"prompt\":\"영어 프롬프트(짧게)\",\"label\":\"이 프롬프트로 바꾸기\"},",
    " {\"type\":\"run\",\"scene\":\"장면 id\",\"label\":\"이 장면 다시 생성\"},",
    " {\"type\":\"tidy\",\"label\":\"겹친 장면 정리\"}  — 장면이 두 벌로 겹쳤을 때: 지금 기획안 묶음만 남기고 나머지는 '이전 기획'으로(다시 꺼낼 수 있음)",
    " {\"type\":\"say\",\"text\":\"플로우 데스크에 보낼 지시 한 문장(디렉션 등록·다시 기획 등을 한 번에)\",\"label\":\"버튼 이름\"}]",
    "```",
    "파일을 만들거나 고치지 않는다.",
  ].join("\n");
  const chatFile = (id) => path.join(genDir(id, true), "chat_log.json");
  handle("assist:history", ({ id }) => (id ? readJson(chatFile(id), []) : []));
  handle("assist:clear", ({ id }) => { if (id) fs.writeFileSync(chatFile(id), "[]", "utf8"); return []; });
  handle("assist:chat", async ({ id, message, logs, attach }) => {
    const msg = String(message || "").trim();
    if (!msg) throw new Error("메시지를 입력하세요.");
    const eng = engine();
    const lines = [];
    let images = [], cwd = os.tmpdir(), hist = [];
    const fst = await flow.status().catch(() => ({ running: false }));
    const pst = planner.status(), cst = codex.status();
    lines.push("## 연결 상태");
    lines.push("- Google Flow 창: " + (!fst.running ? "닫힘" : fst.signIn ? "열림·로그인 필요" : "열림 · " + (fst.url || "") + " · 설정 " + (fst.settings || "?")));
    lines.push("- Claude Code: " + (pst.found ? "설치됨 " + (pst.version || "") : "없음") + " / ChatGPT(Codex): " + (cst.found ? (cst.loggedIn ? "로그인됨" : "로그인 필요") : "없음") + " / 기획 담당: " + engName(eng));
    lines.push("- 생성 진행: " + (state.running ? "생성 중 (장면 " + (state.item || "") + ", 단계 " + (flow.step || "") + ")" : "대기") + (plans.size ? " / 기획 중: " + [...plans.values()].join(", ") : "") + (waitQ.length ? " / 그리기 대기 " + waitQ.length + "건" : ""));
    if (id) {
      cwd = projDir(id);
      const job = read(id), b = readBible(id), pj = readJson(path.join(cwd, "project.json"), {});
      lines.push("", "## 프로젝트: " + (pj.name || id) + " (" + [pj.genre, pj.ratio].filter(Boolean).join(", ") + ")");
      lines.push("- Flow 프로젝트 연결: " + (job.flowUrl || "안 됨"));
      lines.push("- 생성 위치로 지정한 Flow 탭: " + (flow.pinned ? "있음" : "없음(앱이 자동으로 고름)"));
      { const dt = directionText(id); if (dt) lines.push("- 현재 프로젝트 디렉션:\n" + dt); }
      lines.push("- 스타일 가이드: " + (b.locked ? "고정됨 — " + b.summary + " / 공통 프롬프트: " + b.promptCore : "고정 안 됨"));
      lines.push("", "## 장면 " + job.items.length + "개");
      for (const it of job.items) {
        const liked = it.results.filter((r) => r.liked).length, ac = it.results.filter((r) => r.aFile).length;
        lines.push("- [" + it.id + "] " + it.title + " · " + it.stage + " R" + it.round + " · 상태 " + it.status + " · 결과 " + it.results.length + "장(좋음 " + liked + ", A컷 " + ac + ")" +
          (it.error ? " · 마지막 오류: " + it.error : "") + "\n  프롬프트: " + String(it.prompt || "").slice(0, 160) + (it.variants.length && it.stage === "탐색" ? "\n  방향: " + it.variants.filter((v) => v.on).map((v) => v.label).join(", ") : ""));
      }
      const dl = diagList(id, 3);
      if (dl.length) {
        lines.push("", "## 최근 진단 기록 (프로젝트 폴더 기준 경로, 스크린샷은 직접 열어 볼 것)");
        for (const d of dl) lines.push("- " + d.rel + ".png / .json · " + d.at + " · 단계: " + (d.step || "-") + " · 오류: " + (d.error || "-"));
        if (dl[0].png) images = [dl[0].png];
      }
      const chk = readJson(path.join(genDir(id), "_diagnostics", "check_latest.json"), null);
      if (chk) { lines.push("", "## 최근 Flow 점검 (" + chk.at + ")"); for (const c of chk.checks) lines.push("- " + (c.ok ? "정상" : "문제") + " · " + c.name + (c.detail ? " — " + c.detail : "")); }
      hist = readJson(chatFile(id), []);
    }
    if (Array.isArray(logs) && logs.length) { lines.push("", "## 최근 작업 기록 (오래된 것 → 최근)"); for (const l of logs.slice(-30)) lines.push("- " + l.t + " " + (l.error ? "[오류] " : "") + l.msg); }
    // 명령창에 첨부한 파일 (이미지는 그대로 보여 주고, 문서는 경로를 알려 준다)
    const att = (Array.isArray(attach) ? attach : []).filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }).slice(0, 20);
    if (att.length) { lines.push("", "## 사용자가 이번 메시지에 첨부한 파일 (Read 도구로 열어 볼 수 있다)"); for (const f of att) lines.push("- " + f); images = images.concat(att.filter((f) => IMG.test(f)).slice(0, 6)); }
    const convo = hist.slice(-12).map((h) => (h.role === "user" ? "사용자: " : "도우미: ") + h.text).join("\n\n");
    const prompt = "# 앱 상태\n" + lines.join("\n") + (convo ? "\n\n# 이전 대화\n" + convo : "") + "\n\n# 사용자의 새 메시지\n" + msg;
    let text;
    if (eng === "codex") text = await codex.exec(ASSIST_RULES + "\n\n" + prompt, { cwd, images });
    else if (eng === "gemini") text = await gemini.ask(ASSIST_RULES + "\n(진단 스크린샷은 첨부한 이미지로 본다. PC 파일은 직접 열 수 없다.)\n\n" + prompt, { images });
    else text = await planner.runPrompt(prompt, { cwd, rules: ASSIST_RULES, timeoutMs: 300000 });
    let actions = [];
    const m = /```actions\s*([\s\S]*?)```/.exec(text);
    if (m) { try { actions = JSON.parse(m[1]); } catch {} text = text.replace(m[0], "").trim(); }
    const reply = { role: "assistant", text: text.trim(), actions: Array.isArray(actions) ? actions.slice(0, 6) : [], at: now(), engine: eng };
    if (id) {
      const h = readJson(chatFile(id), []);
      h.push({ role: "user", text: msg, at: now() }, reply);
      fs.writeFileSync(chatFile(id), JSON.stringify(h.slice(-200), null, 2), "utf8");
    }
    return reply;
  });
  // 아트디렉터 등 다른 기능이 기획 엔진에 직접 묻는다 (생성 아님). 답은 글자 그대로 돌려준다.
  require("./plan2")({ handle, workspace, progress, planner, codex, gemini, invoke });
  const askPlanner = async ({ id, prompt, rules, images }) => {
    const mdl = ""; // 기획 담당은 계정 기본 모델 (AD만 따로 고른 모델을 쓴다)
    const eng = engine(), cwd = id ? projDir(id) : os.tmpdir(), imgs = Array.isArray(images) ? images : [];
    const R = (rules ? rules + "\n\n" : "") + require("./house").HOUSE + "\n\n";
    if (eng === "codex") return { engine: eng, model: mdl, text: await codex.exec(R + prompt, mdl ? { cwd, images: imgs, model: mdl } : { cwd, images: imgs }) };
    if (eng === "gemini") return { engine: eng, model: mdl, text: await gemini.ask(R + prompt, { images: imgs, mode: mdl, url: gemUrlOf(id) }) };
    return { engine: eng, model: mdl, text: await planner.runPrompt(prompt, { cwd, rules: rules || "", timeoutMs: 300000, model: mdl }) };
  };
  // AD 채팅 담당: 따로 고를 수 있다 (비워 두면 기획 담당과 같음)
  const adEngine = () => { const e = settings && settings.publicView().adEngine; return e === "codex" || e === "gemini" || e === "claude" ? e : engine(); };
  handle("planner:setAdEngine", ({ engine: e, model }) => {
    const patch = { adEngine: e === "codex" || e === "gemini" || e === "claude" ? e : "", enginePicked: true };
    if (model !== undefined && patch.adEngine) patch.adModel = Object.assign({}, settings.publicView().adModel || {}, { [patch.adEngine]: String(model || "").slice(0, 60) });
    settings.update(patch); return adEngine();
  });
  handle("planner:ask", async ({ id, prompt, rules, images, role }) => {
    const eng = role === "ad" ? adEngine() : engine(), mdl = role === "ad" ? String(((settings && settings.publicView().adModel) || {})[eng] || "") : "", cwd = id ? projDir(id) : os.tmpdir(), imgs = Array.isArray(images) ? images : [];
    const R = (rules ? rules + "\n\n" : "") + require("./house").HOUSE + "\n\n";
    if (eng === "codex") return { engine: eng, text: await codex.exec(R + prompt, { cwd, images: imgs }) };
    if (eng === "gemini") return { engine: eng, text: await gemini.ask(R + prompt, { images: imgs, url: gemUrlOf(id) }) };
    return { engine: eng, text: await planner.runPrompt(prompt, { cwd, rules: rules || "", timeoutMs: 300000 }) };
  });
  // AI 장면 제안 — 지시한 컷 외에 AI 디렉터가 스스로 판단한 더 나은 방향 2가지 (생성은 하지 않음)
  const SUGGEST_RULES = [
    "너는 영상 프로덕션의 AI 디렉터다. 사용자가 지시한 컷을 그대로 따르는 것 말고, 너의 판단으로 더 좋아질 수 있는 방향을 제안한다.",
    "프로젝트 폴더의 brief.md, 04_generate/style_bible.json, 레퍼런스를 먼저 읽고 맥락(분야 · 무대 구조 · 화면 비율 · 앞뒤 컷)을 파악한다.",
    "제안 2개: A는 지시의 의도는 지키되 완성도를 높이는 안(구도 · 연속성 · 무대 구조와의 연결), B는 더 과감한 안(트렌드 · 새로운 연출).",
    "각 제안의 prompt는 이미지 생성용 영어로 짧게(40단어 이내) 핵심만. title · desc · why 는 한국어.",
    "flow 에는 컷 사이 흐름 제안(예: 브릿지 컷 추가, 순서 바꾸기)이 있으면 한 문장, 없으면 빈 문자열.",
    "답은 JSON 하나만: {\"ideas\":[{\"label\":\"A\",\"title\":,\"desc\":,\"prompt\":,\"why\":[\"짧은 이유 태그 2~3개\"]},{...}],\"flow\":\"\"}",
  ].join("\n");
  // 제안할 때 이 분야의 최근 트렌드를 바탕에 깔아 둔다 (화면에 따로 보여 주지 않음)
  const trendNote = (id) => { try { const f = readJson(path.join(projDir(id), "project.json"), {}).field; const t = global.HF_TRENDS ? global.HF_TRENDS.textFor(f) : ""; return t ? "\n\n# 참고: 이 분야의 최근 트렌드 (제안 B에 특히 반영, 작업 의도와 맞는 것만)\n" + t : ""; } catch { return ""; } };
  handle("suggest:cut", async ({ id, item }) => {
    const job = read(id), i = job.items.findIndex((x) => x.id === item), it = job.items[i];
    if (!it) throw new Error("컷을 찾을 수 없습니다.");
    const near = (k) => { const x = job.items[k]; return x ? "- " + (k + 1) + ". " + (x.title || "") + " — " + (x.desc || "") : ""; };
    const prompt = "# 지금 컷 (" + (i + 1) + "/" + job.items.length + ")\n- 제목: " + (it.title || "") + "\n- 설명(지시): " + (it.desc || "") + "\n- 지금 프롬프트: " + (it.prompt || "") +
      "\n\n# 앞뒤 컷\n" + [near(i - 1), near(i + 1)].filter(Boolean).join("\n") +
      (job.bible && job.bible.summary ? "\n\n# 스타일 가이드\n" + job.bible.summary : "") + trendNote(id) + "\n\n이 컷에 대한 AI 제안 2개를 JSON으로.";
    const r = await askPlanner({ id, rules: SUGGEST_RULES, prompt });
    let out;
    try { const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t); out = require("./jsonfix").parseLoose(t); }
    catch { throw new Error("제안을 정리하지 못했습니다. 다시 시도해 주세요."); }
    const ideas = (out.ideas || []).slice(0, 3).map((x, k) => ({ label: String(x.label || "ABC"[k]), title: String(x.title || ""), desc: String(x.desc || ""), prompt: String(x.prompt || ""), why: Array.isArray(x.why) ? x.why.slice(0, 4).map(String) : [] })).filter((x) => x.prompt);
    const j2 = read(id), it2 = j2.items.find((x) => x.id === item);
    if (it2) { it2.suggest = { at: now(), ideas, flow: String(out.flow || "") }; write(id, j2); }
    return { ideas, flow: String(out.flow || ""), job: j2 };
  });
  handle("assist:setPrompt", ({ id, scene, prompt }) => {
    const job = read(id), it = job.items.find((x) => x.id === scene);
    if (!it) throw new Error("장면을 찾을 수 없습니다.");
    it.history.push({ round: it.round, stage: it.stage, prompt: it.prompt, at: now() });
    it.prompt = String(prompt || "").trim(); it.variants = it.stage === "탐색" ? [] : it.variants;
    write(id, job);
    return view(id);
  });

  // ---------- generate ----------
  // each scene makes one Flow generation per active variant (탐색) or one for its prompt (수렴·확정)
  function jobsFor(it) {
    const vs = it.stage === "탐색" ? it.variants.filter((v) => v.on && String(v.prompt || "").trim()) : [];
    return vs.length ? vs.map((v) => ({ prompt: v.prompt, variant: v.label })) : [{ prompt: it.prompt, variant: "" }];
  }
  handle("gen:run", async ({ id, itemIds, approved, tool, model, hfCost }) => {
    const useHf = tool === "higgsfield";
    const useGem = tool === "gemini";
    const useGpt = tool === "codex" || useGem || useHf; // 둘 다 '이 PC에 파일로 받는' 그리기 도구 (Flow 하트·2K 없음)
    const fModel = /^Nano Banana\b/i.test(String(model || "")) ? String(model) : flowModel();
    if (!useGpt && settings) { try { settings.update({ flowModel: fModel }); } catch {} }
    if (useHf && !String(model || "").trim()) throw new Error("Higgsfield 모델을 고르세요.");
    if (useHf && !(Number(hfCost) >= 0)) throw new Error("Higgsfield 예상 크레딧을 먼저 확인해야 합니다.");
    if (!approved) throw new Error("생성 승인이 확인되지 않았습니다.");
    const job = read(id);
    if (!useGpt && !job.flowUrl) job.flowUrl = await flowFor(id);
    if (useGpt && !useGem && !useHf) { const st = codex.status(true); if (!st.found) throw new Error("ChatGPT용 Codex CLI가 설치되어 있지 않습니다."); if (!st.loggedIn) throw new Error("Codex에 ChatGPT 계정으로 로그인하지 않았습니다. 진행 단계의 ChatGPT 카드에서 [ChatGPT 로그인]을 눌러 주세요."); }
    const items = (itemIds || []).map((x) => job.items.find((y) => y.id === x)).filter(Boolean);
    if (!items.length) throw new Error("생성할 장면을 고르세요.");
    const empty = items.filter((x) => !jobsFor(x).every((j) => String(j.prompt || "").trim()));
    if (empty.length) throw new Error("프롬프트가 비어 있습니다: " + empty.map((x) => x.title || "제목 없음").join(", "));
    const total = items.reduce((n, x) => n + jobsFor(x).length, 0);
    // 바로 시작한다 (다른 프로젝트·다른 사람의 작업을 기다리지 않음). 장면은 여러 탭에서 동시에 그린다
    const R = { key: "g" + ++runSeq, id, stop: false, item: null, prog: { n: 0, total, label: "" } };
    runs.set(R.key, R);
    const ev = (e) => event(Object.assign({ project: id, runKey: R.key }, e));
    // 한 요청 안에서 동시에 여는 탭 수. Flow는 한 장면(x4)씩 — 앞 장면이 끝난 뒤 다음을 보낸다 (동시 생성 한도에 걸려 실패하던 문제)
    const LIMIT = useHf ? 1 : useGem ? 4 : useGpt ? 3 : 1;
    ev({ log: items.length + "개 장면, 생성 " + total + "번을 바로 시작합니다 — 장면 " + Math.min(LIMIT, items.length) + (LIMIT > 1 ? "개씩 동시에" : "개씩 차례로") + ". (" + (useHf ? "Higgsfield · " + model + " · 한 번에 " + hfCost + " 크레딧 이하" : useGem ? "Gemini 앱 · 내 구글 구독" : useGpt ? "ChatGPT · GPT Image 2" : "Flow · " + fModel) + ")", changed: true });
    let ok = 0, n = 0, fatal = "";
    const fails = []; // 실패한 장면과 이유 — 끝날 때 알림·채팅에 그대로 알린다
    const doScene = async (first) => {
      const itemId = first.id;
      let cur = read(id), it = cur.items.find((x) => x.id === itemId);
      if (!it) return;
      const bible = readBible(id);
      it.status = "생성 중"; it.error = ""; write(id, cur);
      R.item = itemId;
      const F = useGpt ? null : flow.worker("gen:" + id + ":" + itemId);
      const H = useHf ? hf.worker("gen:" + itemId) : null;
      const GM = useGem ? gemini.worker("gen:" + itemId) : null;
      let made = 0;
      try {
        for (const g of jobsFor(it)) {
          if (R.stop) break;
          n++; R.prog = { n, total, label: (it.title || "장면") + (g.variant ? " · " + g.variant : "") };
          ev({ log: "(" + n + "/" + total + ") " + (it.title || "장면") + (g.variant ? " · " + g.variant : "") + " 생성 중", changed: true });
          try {
            const refs = resolveRefs(id, cur, it, bible);
            const prompt = fullPrompt(g.prompt, bible, it, id);
            const saved = [];
            if (useGpt) {
              const files = refs.map((r) => r.file || localOf(id, cur, r.mediaId)).filter(Boolean);
              const ratio = readJson(path.join(projDir(id), "project.json"), {}).ratio || "16:9";
              let img;
              if (useHf) {
                hf.busy = true;
                try {
                  const url = await H.generate({ kind: "image", model, prompt, image: files[0], ratio, maxCost: Number(hfCost) });
                  img = await H.pull(url);
                  if (H.lastSpend) { usage.spendHf(H.lastSpend.cost); usage.setHf({ balance: H.lastSpend.balance - H.lastSpend.cost }); setTimeout(() => readHfBalance(true).then(() => progress({ type: "usage", usage: usage.view() })).catch(() => {}), 25000); /* 계산값 대신 사이트의 실제 잔액으로 다시 맞춤 */ ev({ log: "Higgsfield " + H.lastSpend.cost + " 크레딧 사용 · 남은 잔액 약 " + (H.lastSpend.balance - H.lastSpend.cost).toLocaleString() }); }
                } finally { hf.busy = false; }
              } else img = useGem ? await GM.image(prompt, { refs: files, ratio }) : await codex.image(prompt, { refs: files, ratio });
              const m = (useHf ? "hf-" : useGem ? "gem-" : "gpt-") + newId() + newId();
              const name = safe(it.title) + "_R" + it.round + "_" + m.slice(0, 10) + img.ext;
              fs.writeFileSync(path.join(genDir(id, true), name), img.buffer);
              saved.push({ mediaId: m, file: name, at: now(), round: it.round, stage: it.stage, variant: g.variant, prompt, refs: files.map((f) => path.relative(projDir(id), f)), model: useHf ? "Higgsfield · " + model : useGem ? GEM_MODEL : GPT_MODEL, liked: false, hearted: false });
            }
            const ids = useGpt ? [] : await F.generate({ url: cur.flowUrl || job.flowUrl, prompt, refs, model: fModel, ratio: projRatio(id), res: /Nano Banana 3/.test(fModel) ? "2K" : "", think: (settings && settings.publicView().flowThink) || "" });
            for (const m of ids) {
              const img = await F.fetchPreview(m);
              const name = safe(it.title) + "_R" + it.round + "_" + m.slice(0, 8) + img.ext;
              fs.writeFileSync(path.join(genDir(id, true), name), img.buffer);
              saved.push({ mediaId: m, file: name, at: now(), round: it.round, stage: it.stage, variant: g.variant, prompt, refs: refs.map((r) => r.mediaId ? "flow:" + r.mediaId : path.relative(projDir(id), r.file)), model: "Flow · " + fModel, liked: false, hearted: false });
              { const c2 = read(id), t2 = c2.items.find((x) => x.id === itemId); if (t2) { t2.results.push(saved[saved.length - 1]); write(id, c2); ev({ changed: true }); } }
            }
            // 생성하는 동안 사용자가 지운 컷·이미지는 되살리지 않는다 (생성 중에도 지울 수 있게)
            cur = read(id); it = cur.items.find((x) => x.id === itemId);
            if (!it) { ev({ log: "생성하는 동안 이 컷이 지워져서, 만든 이미지는 붙이지 않았어요.", changed: true }); break; }
            if (!useGpt && !cur.flowUrl && job.flowUrl) cur.flowUrl = job.flowUrl;
            const gone = new Set(((readTrash(id) || {}).items || []).map((x) => x.result && x.result.mediaId).filter(Boolean));
            it.results = it.results.concat(saved.filter((x) => !gone.has(x.mediaId) && !it.results.some((y) => y.mediaId === x.mediaId))); write(id, cur);
            if (!useGem) usage.inc(useHf ? "hfImages" : useGpt ? "gptImages" : "flowImages", saved.length);
            // 생성 중에도 실제 크레딧을 다시 읽는다 (장면 사이, 1분에 한 번) — 생성 대기열에 넣어 생성과 겹치지 않게
            if (!useGem && !useHf && !useGpt && Date.now() - (state.creditAt || 0) > 60e3) { state.creditAt = Date.now(); queue(() => flow.credits()).then((c) => { if (c) { usage.setFlow(c); ev({ usage: true }); } }).catch(() => {}); }
            ev({ usage: true });
            funAward("image", saved.length);
            made += saved.length;
            ev({ log: (it.title || "장면") + (g.variant ? " · " + g.variant : "") + ": " + saved.length + "장 완료", changed: true });
          } catch (e) {
            if (useHf) await H.snapshot(diagDir(id), "생성실패_" + (it.title || ""), e);
            else if (useGem) await GM.snapshot(diagDir(id), "생성실패_" + (it.title || ""), e);
            else if (!useGpt) { const b = await F.snapshot(diagDir(id), "생성실패_" + (it.title || ""), e); if (b) ev({ log: "진단 기록 저장: 04_generate/_diagnostics/" + b, diag: true }); }
            cur = read(id); it = cur.items.find((x) => x.id === itemId);
            if (it) { it.error = e.message + (F && F.step ? " (단계: " + F.step + ")" : ""); write(id, cur); } else it = { title: "지운 컷" };
            ev({ log: "실패: " + (it.title || "장면") + " — " + e.message, error: true, changed: true });
            fails.push({ title: it.title || "장면", why: String(e.message || e).slice(0, 140) });
            // 실패는 바로 알린다 (끝날 때까지 기다리지 않음) — 어떤 장면이, 왜, 어디서 확인하는지
            try { process.emit("hs-notify", { title: "이미지 생성 실패 · " + (it.title || "장면"), body: String(e.message || e).slice(0, 150) + " — 생성 화면의 장면 카드에서 이유를 볼 수 있고, 다시 생성할 수 있어요.", tag: "gen-fail-" + id + "-" + itemId, kind: "gen", project: id, tab: "gen", mood: "alert" }); } catch {}
            if (/로그인|모델을|모델 목록|연결|브라우저|입력칸|크레딧|잔액|한도 초과/.test(e.message) || e.code === "FLOW_QUOTA") { fatal = e.message; R.stop = true; if (e.code === "FLOW_QUOTA") { try { process.emit("hs-notify", { title: "Flow 사용량 한도 초과 — 생성을 멈췄어요", body: (/nano banana (3|pro)/i.test(String(fModel || "")) ? "지금 모델(" + fModel + ")의 한도예요 — 생성 창에서 Nano Banana 2.1로 바꾸면 바로 이어서 만들 수 있어요. " : "남은 장면은 대기열에서 멈췄어요. 한도가 풀리면 생성 화면에서 다시 시작해 주세요. ") + "(" + String(e.message).slice(0, 80) + ")", tag: "flow-quota-" + id, kind: "gen", project: id, tab: "gen", mood: "alert" }); } catch {} } break; }
          }
          if (!R.stop && (!useGpt || useGem || useHf)) await sleep(2500 + Math.random() * 3000);
        }
      } finally { if (F) F.close(); if (H) H.close(); if (GM) GM.close(); }
      cur = read(id); it = cur.items.find((x) => x.id === itemId);
      if (it) { it.status = made ? "완료" : R.stop && !made ? (it.results.length ? "완료" : "대기") : "실패"; it.lastAt = now(); write(id, cur); }
      if (made) ok++;
    };
    (async () => {
      const list = items.slice();
      const lane = async (k) => { if (k) await sleep(k * 2500); while (list.length && !R.stop) await doScene(list.shift()); };
      await Promise.all(Array.from({ length: Math.min(LIMIT, items.length) }, (_, k) => lane(k)));
      const stopped = R.stop;
      runs.delete(R.key);
      const cur = read(id);
      if (!runsOf(id).length) { for (const it of cur.items) if (it.status === "생성 중") it.status = it.results.length ? "완료" : "대기"; write(id, cur); }
      ev({ log: stopped ? (fatal ? "멈췄습니다: " + fatal : "멈췄습니다.") + " (" + ok + "개 장면 완료)" : "모두 끝났습니다. (" + ok + "/" + items.length + "개 장면)", done: true, changed: true });
      const failNote = fails.length ? " 실패 " + fails.length + "개: " + fails.slice(0, 3).map((f) => f.title + "(" + f.why.slice(0, 50) + ")").join(", ") + (fails.length > 3 ? " 외" : "") : "";
      if (fails.length) ev({ log: "실패한 장면 " + fails.length + "개 — " + fails.map((f) => f.title + ": " + f.why).join(" / "), error: true, changed: true });
      try { process.emit("hs-notify", { title: "생성 " + (stopped ? "멈춤" : fails.length ? (ok ? "일부 실패" : "실패") : "끝"), body: (stopped ? "멈췄어요" + (fatal ? " — " + fatal.slice(0, 80) : "") + ". " : fails.length ? "" : "다 그렸어요. ") + ok + "/" + items.length + "개 장면 완료." + failNote + (ok ? " 고르기에서 확인해 주세요." : ""), tag: "gen-" + id, kind: "gen", project: id, tab: "gen", mood: fails.length || stopped ? "alert" : "happy" }); } catch {}
      setTimeout(() => refreshUsage().catch(() => {}), 1500);
    })().catch((e) => { runs.delete(R.key); ev({ log: "중단: " + e.message, error: true, done: true, changed: true }); try { process.emit("hs-notify", { title: "하이퍼 플로우 · 생성 중단", body: String(e.message || e).slice(0, 120), tag: "gen-err", kind: "gen", project: id, tab: "queue", mood: "alert" }); } catch {} });
    return true;
  });
  handle("gen:stop", ({ id } = {}) => {
    let any = false;
    for (const r of runs.values()) if (!id || r.id === id) { r.stop = true; any = true; }
    if (any) event({ log: "지금 그리는 장면이 끝나면 멈춥니다.", project: id });
    return true;
  });


  // ================= 영상 (Flow · Veo 3.1 Lite / Runway · Unlimited) =================
  const vidDir = (id, make) => { const d = path.join(projDir(id), VID_DIR); if (make) fs.mkdirSync(d, { recursive: true }); return d; };
  // 고르지 않았으면 Runway 대표 모델로 (화면에 우연히 골라져 있던 모델에 맡기지 않는다)
  const RUNWAY_MODEL = () => { const m = (settings && settings.publicView().runwayModel) || ""; return m && !/^(keyframes|references|edit|extend|multishot|audio|auto)$/i.test(m) ? m : "Seedance 2.5"; }; // 모드 이름(Keyframes 등)이 모델로 저장됐던 문제 방지
  // Runway 화면에서 목록을 못 읽을 때도 고를 수 있게: Runway 공식 모델 목록(2026-12 기준) — 화면에서 읽으면 그 목록이 우선
  const RW_BUILTIN = {
    video: [["Runway", "Gen-4.5", "텍스트·이미지 → 영상 · Runway 대표"], ["Runway", "Gen-4 Turbo", "이미지 → 영상 · 빠름"], ["Runway", "Aleph 2.0", "영상 편집 · 키프레임"], ["Runway", "Act-Two", "연기·표정 옮기기"],
      ["Google", "Veo 3.1", ""], ["Google", "Veo 3.1 Fast", ""], ["Google", "Gemini Omni 1.2 Flash", "생성·편집"], ["Kling", "Kling 4.0", ""], ["Kling", "Kling 4.0 Flash", ""], ["Kling", "Kling 3.0 Pro", "1080p · 3~15초"], ["Kling", "Kling O3 Pro", "references 이미지"],
      ["ByteDance", "Seedance 2.5", ""], ["ByteDance", "Seedance 2.5 Flash", ""], ["ByteDance", "Seedance 2.0", ""], ["MiniMax", "MiniMax H3", ""], ["Alibaba", "WAN 3.0", ""], ["xAI", "Grok Imagine Video 1.5", ""]],
    image: [["Runway", "Gen-4 Image", "references 일관성"], ["Runway", "Gen-4 Image Turbo", "빠름"], ["Google", "Nano Banana 2.1", ""], ["Google", "Nano Banana Pro", ""], ["Google", "Nano Banana 2", ""],
      ["OpenAI", "GPT Image 2.6 Flare", ""], ["OpenAI", "GPT Image 2.6 Sunburst", ""], ["ByteDance", "Seedream 5.5", ""], ["Ideogram", "Ideogram 4.5", ""], ["MiniMax", "MiniMax H3 Image", ""], ["xAI", "Grok Imagine Image 2", ""], ["Bria", "FIBO 1.5", ""]],
  };
  const rwBuiltin = (k) => ({ list: RW_BUILTIN[k].map(([g, n, d]) => ({ id: n, name: n, desc: d, group: g })), at: Date.now(), builtin: true });
  // 결과 이미지(후보·A컷) 하나 → 시작 프레임 파일
  function sourceOf(id, it, r) {
    const cands = [r.aFile && path.join(projDir(id), "01_concept", r.aFile), r.fitFile && path.join(projDir(id), "01_concept", r.fitFile), r.file && path.join(genDir(id), r.file)].filter(Boolean);
    const f = cands.find((x) => fs.existsSync(x));
    if (!f) throw new Error("시작 이미지 파일을 찾을 수 없습니다.");
    return f;
  }
  // 영상 한 개 만들기 (승인 후에만 호출) → 저장한 기록
  async function makeVideo(id, itemId, { tool, model, prompt, mediaId, source, hfCost, ratio, duration, count }, onWorker) {
    const job = read(id), it = job.items.find((x) => x.id === itemId);
    if (!it) throw new Error("장면을 찾을 수 없습니다.");
    let r = mediaId ? it.results.find((x) => x.mediaId === mediaId) : null;
    // 채택 표시만 된 컷이면 영상으로 넘어가기 전에 원본(하트·2K/4K)을 받아 01_concept에 정리한다 (한 장씩 차례로)
    if (r && r.aPick && !r.aFile && !source) {
      event({ log: (it.title || "장면") + " — 영상 전에 채택 컷 원본을 받는 중", project: id });
      try { await finalizeOne(id, itemId, mediaId); } catch (e) { event({ log: (it.title || "장면") + ": 원본을 받지 못해 후보 이미지로 진행해요 (" + (e.message || e) + ")", project: id }); }
      r = (read(id).items.find((x) => x.id === itemId) || it).results.find((x) => x.mediaId === mediaId) || r;
    }
    const src = source ? path.join(projDir(id), source) : r ? sourceOf(id, it, r) : null;
    if (src && !fs.existsSync(src)) throw new Error("시작 이미지 파일이 없습니다: " + source);
    const rel = src ? path.relative(projDir(id), src) : "";
    const pr = String(prompt || "").trim() || "slow cinematic camera move, subtle natural motion";
    let out, vkey = "", usedModel;
    if (tool === "higgsfield") {
      if (!model) throw new Error("Higgsfield 모델을 고르세요.");
      usedModel = "Higgsfield · " + model;
      event({ log: "Higgsfield(" + model + ")로 영상 생성 중…" });
      hf.busy = true;
      const H = hf.worker("vid:" + itemId);
      try {
        const srcUrl = await H.generate({ kind: "video", model, prompt: pr, image: src, ratio: ratio || readJson(path.join(projDir(id), "project.json"), {}).ratio || "", duration, maxCost: Number(hfCost) });
        out = await H.pull(srcUrl);
        if (H.lastSpend) { usage.spendHf(H.lastSpend.cost); usage.setHf({ balance: H.lastSpend.balance - H.lastSpend.cost }); setTimeout(() => readHfBalance(true).then(() => progress({ type: "usage", usage: usage.view() })).catch(() => {}), 25000); /* 계산값 대신 사이트의 실제 잔액으로 다시 맞춤 */ event({ log: "Higgsfield " + H.lastSpend.cost + " 크레딧 사용 · 남은 잔액 약 " + (H.lastSpend.balance - H.lastSpend.cost).toLocaleString() }); }
      } catch (e) { await H.snapshot(diagDir(id), "영상실패", e); throw e; } finally { hf.busy = false; H.close(); }
      vkey = "hf-" + newId() + newId();
    } else if (tool === "runway") {
      model = model || RUNWAY_MODEL(); usedModel = "Runway · " + model + " · Unlimited";
      event({ log: "Runway(Unlimited)로 영상 생성 중…" });
      const RW = runway.worker("vid:" + itemId);
      if (onWorker) onWorker(RW);
      try {
        const srcUrl = await RW.generateVideo({ prompt: pr, image: src, model });
        out = await RW.pull(srcUrl);
      } catch (e) { await RW.snapshot(diagDir(id), "영상실패", e); throw e; } finally { RW.close(); }
      vkey = "rw-" + newId() + newId();
    } else {
      const vm = VIDEO_MODELS.some((x) => x.id === model) || /^(Veo|Omni|Gemini Omni)\b/i.test(String(model || "")) ? model : DEFAULT_VIDEO_MODEL;
      usedModel = "Flow · " + vm;
      if (!job.flowUrl) job.flowUrl = await flowFor(id);
      // Flow에 이미 있는 이미지면 업로드 없이 그대로 붙인다
      const refs = r && r.mediaId && !/^(gpt|gem|hf)-/.test(r.mediaId) ? [Object.assign({ mediaId: r.mediaId }, src ? { file: src } : {})] : src ? [{ file: src }] : []; // 화면에 없으면 src 파일을 올려서
      const F = flow.worker("vid:" + itemId);
      if (onWorker) onWorker(F);
      try {
        const keys = await F.generateVideo({ url: job.flowUrl, prompt: pr, refs, model: vm, ratio: ratio || projRatio(id), count });
        vkey = keys[0];
        out = await F.fetchVideo(vkey);
        // 장면당 여러 개(x2·x4)를 골랐으면 나머지도 모두 받아 같은 장면 영상으로 저장한다
        var more = [];
        for (const k of keys.slice(1)) { try { more.push({ key: k, out: await F.fetchVideo(k) }); } catch (e) { event({ log: (it.title || "장면") + ": 영상 하나를 받지 못했어요 (" + e.message + ") — Flow 창에 있어요." }); } }
      } catch (e) { const b = await F.snapshot(diagDir(id), "영상실패", e); if (b) event({ log: "진단 기록 저장: 04_generate/_diagnostics/" + b, diag: true }); throw e; } finally { F.close(); }
    }
    const tag = tool === "runway" ? "RW" : tool === "higgsfield" ? "HF" : /^Omni/i.test(usedModel.replace(/^Flow · /, "")) ? "Omni" : "Veo";
    const all = [{ key: vkey, out }].concat(typeof more !== "undefined" ? more : []);
    const recs = [];
    for (const v of all) {
      const name = unique(vidDir(id, true), safe(it.title) + "_" + tag + "_" + newId(), v.out.ext && VIDEO_EXT.test(v.out.ext) ? v.out.ext : ".mp4");
      fs.writeFileSync(path.join(vidDir(id), name), v.out.buffer);
      recs.push({ id: newId(), key: v.key, tool: tool === "runway" || tool === "higgsfield" ? tool : "flow", model: usedModel, prompt: pr, source: rel, fromMedia: mediaId || "", file: name, at: now(), liked: false });
    }
    const j2 = read(id), t2 = j2.items.find((x) => x.id === itemId);
    if (!t2) { event({ log: "영상을 만드는 동안 이 컷이 지워져서, 영상 파일만 03_video 폴더에 남겼어요.", changed: true }); return recs[0]; }
    t2.videos.push(...recs); write(id, j2);
    // video_list.json: 사람이 보기 쉬운 기록
    const lf = path.join(vidDir(id), VID_LIST), log = readJson(lf, []);
    for (const rec of recs) log.push(Object.assign({ scene: t2.title, sceneId: itemId }, rec));
    fs.writeFileSync(lf, JSON.stringify(log, null, 2), "utf8");
    usage.inc(tool === "runway" ? "runwayVideos" : tool === "higgsfield" ? "hfVideos" : "flowVideos", recs.length);
    event({ log: (it.title || "장면") + ": 영상 " + (recs.length > 1 ? recs.length + "개 " : "") + "저장 — " + VID_DIR + "/" + recs.map((r) => r.file).join(", "), changed: true });
    Object.defineProperty(recs[0], "_all", { value: recs, enumerable: false });
    return recs[0];
  }
  // 나온 영상을 AI가 검수(채택 컷·디렉션·AI 티) → 하나라도 맞으면 통과. 결과는 영상 기록에 남긴다
  async function checkVideos(id, itemId, recs, prompt) {
    const it = read(id).items.find((x) => x.id === itemId) || {};
    let pass = null, last = null;
    for (const v of recs) {
      let rv;
      try { rv = await invoke("edit:reviewClip", { id, file: path.join(vidDir(id), v.file), start: v.source ? path.join(projDir(id), v.source) : "", scene: (it.title || "") + " — " + (it.desc || ""), rules: directionRules(id), prompt }); }
      catch (e) { rv = { ok: true, skipped: true, issues: [], note: "검수하지 못했어요: " + (e.message || e) }; }
      const j = read(id), t = j.items.find((x) => x.id === itemId), r = t && (t.videos || []).find((x) => x.id === v.id);
      if (r) { r.check = { ok: !!rv.ok, skipped: !!rv.skipped, issues: rv.issues || [], note: rv.note || "", at: now() }; write(id, j); }
      if (rv.ok) { pass = v; break; }
      last = rv;
    }
    return { pass, last };
  }
  // 여러 개를 차례로 (중지 가능)
  // 영상 움직임 프롬프트를 기획에서 채운다: 장면의 motion(기획안 움직임) → conti.json의 같은 장면 → 없으면 기획 담당 AI가 장면 설명·기획 흐름으로 짧게 작성
  handle("vid:planPrompts", async ({ id, itemIds, ai }) => {
    const job = read(id), out = {}, need = [];
    let conti = null; try { conti = JSON.parse(fs.readFileSync(path.join(projDir(id), "00_plan", "conti.json"), "utf8")); } catch {}
    const norm = (t) => String(t || "").replace(/^[\d\s.#①-⑳]+/, "").replace(/[\s—\-·:()「」"']/g, "").toLowerCase();
    for (const iid of itemIds || []) {
      const it = job.items.find((x) => x.id === iid); if (!it) continue;
      let p = it.motion || "";
      if (!p && conti && Array.isArray(conti.scenes)) { const sc = conti.scenes.find((x) => norm(x.title) && norm(x.title) === norm(it.title)); if (sc) p = sc.motionPrompt || sc.motion || ""; }
      if (/[가-힣]/.test(p) && !/[a-z]{4}/i.test(p)) p = ""; // 한글 설명만 있으면 영어로 다시
      if (p) out[iid] = { prompt: p, from: "기획안" }; else need.push(it);
    }
    if (ai && need.length) {
      try {
        const brief = briefText(id), story = conti ? (conti.title || "") + " — " + (conti.logline || "") + "\n톤: " + (conti.tone || "") : "";
        const r = await invoke("planner:ask", { id, rules: "너는 영상 연출가다. 각 장면의 이미지를 시작 프레임으로 5~8초 영상을 만들 '움직임 프롬프트'를 영어 12~30단어로 쓴다. 카메라 움직임(한 가지) + 화면 안 요소의 움직임 + 빛 변화만. 장면 설명·기획 흐름과 맞게, 새 사물·사람·글자를 등장시키지 않는다(일그러짐·갑자기 생기는 물체 방지). JSON만: {\"items\":[{\"id\":\"\",\"prompt\":\"\"}]}",
          prompt: "## 기획\n" + story + "\n## 브리프\n" + String(brief).slice(0, 3000) + "\n## 장면\n" + need.map((x) => "- id " + x.id + " · " + x.title + " · " + (x.desc || "") + " · 이미지 프롬프트: " + String(x.prompt || "").slice(0, 300)).join("\n") });
        const j = require("./jsonfix").parseLoose(r.text);
        for (const x of (j.items || [])) if (x && x.id && x.prompt) { out[x.id] = { prompt: String(x.prompt).trim(), from: "AI 작성" }; const it = job.items.find((y) => y.id === x.id); if (it && !it.motion) it.motion = out[x.id].prompt; }
        write(id, job);
      } catch (e) { event({ log: "움직임 프롬프트를 자동으로 쓰지 못했어요: " + (e.message || e), error: true }); }
    }
    return out;
  });
  handle("vid:run", ({ id, jobs, approved }) => {
    if (!approved) throw new Error("생성 승인이 확인되지 않았습니다.");
    jobs = (jobs || []).filter((j) => j && j.itemId);
    if (jobs.some((j) => j.tool === "higgsfield" && !(Number(j.hfCost) >= 0))) throw new Error("Higgsfield 예상 크레딧을 먼저 확인해야 합니다.");
    if (!jobs.length) throw new Error("만들 영상이 없습니다.");
    const tool0 = laneOf(jobs[0].tool);
    // 순서·남은 시간 표시용 기록
    const jv = read(id), nm = pname(id);
    const track = jobs.map((j) => ({ key: newId() + newId(), id, project: nm, scene: ((jv.items.find((x) => x.id === j.itemId) || {}).title) || "장면", tool: laneOf(j.tool), status: "대기", at: Date.now(), itemId: j.itemId, mediaId: j.mediaId || "", source: j.source || "", model: j.model || "", prompt: String(j.prompt || "").slice(0, 300) }));
    vtrack.push(...track); while (vtrack.length > 120) vtrack.shift();
    // 바로 시작 — 다른 프로젝트·다른 도구의 영상을 기다리지 않는다. 영상마다 자기 탭에서 동시에 만든다
    const B = { key: "v" + ++runSeq, id, stop: false, track };
    vbatches.set(B.key, B);
    const LIMIT = tool0 === "higgsfield" ? 1 : tool0 === "runway" ? 3 : 4; // Higgsfield는 생성 직전 크레딧을 한 개씩 다시 확인하며
    event({ log: "영상 " + jobs.length + "개를 바로 시작합니다 — " + Math.min(LIMIT, jobs.length) + "개씩 동시에. (" + (tool0 === "runway" ? "Runway · Unlimited" + (jobs[0].model ? " · " + jobs[0].model : "") : tool0 === "higgsfield" ? "Higgsfield · " + jobs[0].model + " · 한 개에 " + jobs[0].hfCost + " 크레딧 이하" : "Flow · " + (jobs[0].model || DEFAULT_VIDEO_MODEL)) + ")", project: id, changed: true });
    vtell();
    let ok = 0, fatal = "";
    const VRETRY = () => { const n = Number(settings && settings.publicView().videoRetry); return Number.isFinite(n) && n >= 0 ? Math.min(6, n) : 3; };
    const one = async (j, tk) => {
      tk.status = "생성 중"; tk.startAt = Date.now(); vtell();
      event({ log: (tk.scene || "장면") + " — 영상 생성 중", project: id, changed: true });
      try {
        let rec = await makeVideo(id, j.itemId, j, (w) => (tk.w = w));
        // 디렉션에 맞는 결과가 나올 때까지 알아서 다시 만든다 (승인할 때 정한 최대 횟수 안에서)
        const maxRetry = j.autoRetry === false ? -1 : j.retry != null ? Math.max(0, Math.min(6, Number(j.retry) || 0)) : VRETRY();
        let prompt = j.prompt, tries = 0, okNow = maxRetry < 0;
        while (!okNow && !B.stop) {
          tk.w = { step: "AI 검수 중" + (tries ? " · 다시 만든 " + tries + "번째" : "") }; vtell();
          const { pass, last } = await checkVideos(id, j.itemId, rec._all || [rec], prompt);
          if (pass) { okNow = true; event({ log: (tk.scene || "장면") + ": AI 검수 통과" + (tries ? " (" + tries + "번 다시 만든 끝에)" : ""), project: id, changed: true }); break; }
          const why = ((last && last.issues) || []).slice(0, 2).join(" / ") || "디렉션과 맞지 않음";
          if (tries >= maxRetry) { tk.checkFail = why; event({ log: (tk.scene || "장면") + ": " + (tries + 1) + "번 만들었지만 AI 검수를 통과하지 못했어요 — " + why + ". 영상은 저장돼 있어요.", error: true, project: id, changed: true }); break; }
          tries++;
          if (last && last.fix) prompt = last.fix;
          event({ log: (tk.scene || "장면") + ": 디렉션에 안 맞아 다시 만들어요 (" + tries + "/" + maxRetry + ") — " + why, project: id, changed: true });
          tk.w = { step: "다시 만드는 중 " + tries + "/" + maxRetry };
          rec = await makeVideo(id, j.itemId, Object.assign({}, j, { prompt }), (w) => (tk.w = w));
        }
        ok++; tk.status = tk.checkFail ? "확인 필요" : "완료"; tk.endAt = Date.now(); usage.addDur(tk.tool, tk.endAt - tk.startAt);
      }
      catch (e) {
        tk.status = "실패"; tk.endAt = Date.now(); tk.error = String(e.message || e).slice(0, 160);
        event({ log: (tk.scene || "장면") + " 영상 실패: " + e.message, error: true, project: id, changed: true });
        if (/로그인|연결|브라우저|Unlimited|크레딧|잔액|모드로 바꾸지 못했습니다|설정 버튼을 찾지/.test(e.message)) { fatal = e.message; B.stop = true; } // 설정 문제는 모든 장면이 똑같이 실패하므로 한 번에 멈춘다
      }
      tk.w = null; vtell();
    };
    (async () => {
      const list = jobs.map((j, k) => [j, track[k]]);
      const lane = async (k) => { if (k) await sleep(k * 4000); while (list.length && !B.stop) { const [j, tk] = list.shift(); await one(j, tk); } };
      await Promise.all(Array.from({ length: Math.min(LIMIT, jobs.length) }, (_, k) => lane(k)));
      for (const tk of track) if (tk.status === "대기" || tk.status === "생성 중") tk.status = "취소";
      vbatches.delete(B.key); vtell();
      const stopped = B.stop;
      event({ log: stopped ? (fatal ? "영상을 멈췄습니다: " + fatal : "영상 생성을 멈췄습니다.") + " (" + ok + "개 완료)" : "영상 " + ok + "/" + jobs.length + "개 완료", done: true, project: id, changed: true });
      try { process.emit("hs-notify", { title: "하이퍼 플로우 · 영상 " + (stopped ? "멈춤" : "끝"), body: "영상 " + ok + "/" + jobs.length + "개를 만들었어요. 영상 화면에서 확인해 주세요.", tag: "vid", kind: "video", project: id, tab: "videos", mood: stopped ? "alert" : "happy" }); } catch {}
    })().catch((e) => { vbatches.delete(B.key); for (const tk of track) if (tk.status === "대기" || tk.status === "생성 중") tk.status = "취소"; event({ log: "영상 중단: " + e.message, error: true, done: true, project: id, changed: true }); vtell(); });
    return true;
  });
  // 영상 순서·남은 시간 (Runway Unlimited 대기열 포함)
  const DEF_DUR = { runway: 6 * 60e3, flow: 2.5 * 60e3, higgsfield: 4 * 60e3 };
  function vqueue() {
    const avg = { runway: usage.avgDur("runway", DEF_DUR.runway), flow: usage.avgDur("flow", DEF_DUR.flow), higgsfield: usage.avgDur("higgsfield", DEF_DUR.higgsfield) };
    const live = vtrack.filter((t) => t.status === "대기" || t.status === "생성 중");
    // 실제로 도는 순서: 지금 실행 중인 묶음 → 기다리는 묶음 순
    const order = live.filter((t) => t.status === "생성 중").concat(live.filter((t) => t.status === "대기"));
    const accL = {}, nL = {}; let acc = 0;
    const rows = order.map((t, i) => {
      const ln = laneOf(t.tool), a = avg[t.tool], el = t.startAt ? Date.now() - t.startAt : 0, left = t.status === "생성 중" ? Math.max(30e3, a - el) : a;
      const startIn = accL[ln] || 0; accL[ln] = startIn + left + (nL[ln] ? 7500 : 0); nL[ln] = (nL[ln] || 0) + 1; acc = Math.max(acc, accL[ln]);
      return { id: t.id, itemId: t.itemId, mediaId: t.mediaId, source: t.source, model: t.model, prompt: t.prompt, project: t.project, scene: t.scene, tool: t.tool, status: t.status, order: nL[ln], elapsed: el, left, startIn, doneIn: accL[ln], step: t.status === "생성 중" && t.w ? String(t.w.step || "") : "" };
    });
    const done = vtrack.filter((t) => !(t.status === "대기" || t.status === "생성 중")).slice(-8).reverse().map((t) => ({ id: t.id, itemId: t.itemId, endAt: t.endAt || 0, project: t.project, scene: t.scene, tool: t.tool, status: t.status, took: t.endAt && t.startAt ? t.endAt - t.startAt : 0, error: t.error || "" }));
    const rw = typeof runway.step === "string" ? runway.step : "";
    return { running: vstate.running, rows, done, avg, totalLeft: acc, runwayStep: "", runwayHint: "", waitImages: [], imageRuns: [...runs.values()].map((r) => ({ id: r.id, project: pname(r.id), prog: r.prog })), imageNow: state.running ? [...new Set([...runs.values()].map((r) => pname(r.id)))].join(", ") : "", imageProg: state.running ? state.prog || null : null, imageStep: "" };
  }
  function vtell() { try { progress({ type: "vqueue", q: vqueue() }); } catch {} }
  handle("vid:queue", () => vqueue());
  // ---------- 대시보드: 모든 프로덕션의 단계·승인 대기·최근 보고 ----------
  const STAGES = ["브리프", "룩 개발", "스토리보드", "생성", "고르기"];
  handle("overview:get", () => {
    let ws; try { ws = workspace(); } catch { return { prods: [], approvals: [], reports: [], stages: [] }; }
    const prods = [], approvals = [], reports = [];
    for (const p of ws.listProjects()) {
      let job = { items: [] }; try { job = read(p.id); } catch {}
      const dir = projDir(p.id);
      const plan = readJson(path.join(dir, "worklist.json"), null);
      const bible = readJson(path.join(genDir(p.id), BIBLE), null);
      const res = job.items.reduce((n, it) => n + (it.results || []).length, 0);
      const sel = job.items.reduce((n, it) => n + (it.results || []).filter((r) => r.aFile).length, 0);
      const odir = path.join(dir, "05_delivery");
      const outs = fs.existsSync(odir) ? fs.readdirSync(odir).filter((f) => !f.startsWith(".")).length : 0;
      let stage = 0;
      if (bible && (bible.summary || bible.locked)) stage = 1;
      if (job.items.length) stage = 2;
      if (res) stage = 3;
      if (sel) stage = 4;
      const running = runsOf(p.id).length > 0 || vtrack.some((t) => t.id === p.id && t.status === "생성 중"), queued = false;
      prods.push({ id: p.id, name: p.name, mode: p.mode, field: readJson(path.join(dir, "project.json"), {}).field || "", due: p.due, visibility: p.visibility, shared: p.shared, thumb: p.thumb, stage, stageName: STAGES[stage], cuts: job.items.length, results: res, selects: sel, outs, planItems: plan && plan.items ? plan.items.length : 0, running, queued, planning: plans.get(p.id) || "" });
      const orders = readJson(path.join(genDir(p.id), "orders.json"), null);
      for (const o of (orders && orders.orders) || []) {
        if (o.status === "승인 대기") approvals.push({ pid: p.id, project: p.name, orderId: o.id, text: o.text, at: o.at });
        const last = (o.reports || []).slice(-1)[0];
        if (last) reports.push({ pid: p.id, project: p.name, text: last.text, kind: last.kind || "", at: last.at || o.at, status: o.status });
      }
    }
    const when = (at) => { const m = /(\d{4})\.\s*(\d+)\.\s*(\d+)\.?\s*(\d+):(\d+)(?::(\d+))?/.exec(String(at || "")); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime() : new Date(at).getTime() || 0; };
    reports.sort((a, b) => when(b.at) - when(a.at));
    return { prods, approvals, reports: reports.slice(0, 8), stages: STAGES };
  });
  handle("vid:stop", ({ id } = {}) => {
    let any = false;
    for (const b of vbatches.values()) if (!id || b.id === id) { b.stop = true; any = true; for (const tk of b.track) if (tk.status === "대기") tk.status = "취소"; }
    vtell();
    if (any) event({ log: "기다리던 영상은 취소했고, 지금 만드는 영상이 끝나면 멈춥니다.", project: id });
    return true;
  });
  handle("vid:like", ({ id, itemId, vid, on }) => {
    const job = read(id), v = job.items.find((x) => x.id === itemId)?.videos.find((x) => x.id === vid);
    if (v) { v.liked = !!on; write(id, job); }
    return view(id);
  });
  // A컷 영상: Flow는 하트 + 1080p(없으면 원본) 다운로드 한 개씩, Runway는 받은 파일을 A컷 이름으로 복사
  handle("vid:pick", ({ id, itemId, vid }) => queue(async () => {
    const job = read(id), it = job.items.find((x) => x.id === itemId), v = it && it.videos.find((x) => x.id === vid);
    if (!v) throw new Error("영상을 찾을 수 없습니다.");
    if (v.aFile && fs.existsSync(path.join(vidDir(id), v.aFile))) return view(id);
    let name;
    if (v.tool === "flow" && v.key && !v.key.startsWith("src:")) {
      await flow.ensureProject(job.flowUrl);
      event({ log: "Flow에서 영상에 하트를 누르는 중…" });
      try { await flow.heart(v.key); } catch (e) { event({ log: "하트를 누르지 못했습니다: " + e.message, error: true }); }
      event({ log: "A컷 영상을 받는 중… (한 번에 하나씩)" });
      let dl;
      try { dl = await flow.downloadVideo(v.key); } catch (e) { await snap(id, "영상다운로드실패", e); throw e; }
      name = unique(vidDir(id, true), "A컷_" + safe(it.title) + "_Veo_" + v.id, path.extname(dl.name) || ".mp4");
      fs.copyFileSync(dl.file, path.join(vidDir(id), name));
      try { fs.unlinkSync(dl.file); } catch {}
    } else {
      name = unique(vidDir(id, true), "A컷_" + safe(it.title) + "_" + (v.tool === "runway" ? "RW" : v.tool === "higgsfield" ? "HF" : "Veo") + "_" + v.id, path.extname(v.file) || ".mp4");
      fs.copyFileSync(path.join(vidDir(id), v.file), path.join(vidDir(id), name));
    }
    const j2 = read(id), v2 = j2.items.find((x) => x.id === itemId).videos.find((x) => x.id === vid);
    v2.aFile = name; v2.liked = true; write(id, j2);
    event({ log: "A컷 영상 저장: " + VID_DIR + "/" + name + toWorkFolder(id, path.join(vidDir(id), name), "영상"), changed: true });
    return view(id);
  }));
  handle("vid:remove", ({ id, itemId, vid }) => {
    if (vtrack.some((t) => t.id === id && t.itemId === itemId && t.status === "생성 중")) throw new Error("이 컷의 영상을 지금 만들고 있어요. 끝난 뒤에 지울 수 있어요. (다른 컷의 영상은 지금 지워도 돼요)");
    const job = read(id), it = job.items.find((x) => x.id === itemId), v = it && it.videos.find((x) => x.id === vid);
    if (!v) return view(id);
    if (v.file && fs.existsSync(path.join(vidDir(id), v.file))) {
      const tdir = path.join(vidDir(id, true), "_trash"); fs.mkdirSync(tdir, { recursive: true });
      fs.renameSync(path.join(vidDir(id), v.file), path.join(tdir, unique(tdir, path.basename(v.file, path.extname(v.file)), path.extname(v.file))));
    }
    it.videos = it.videos.filter((x) => x !== v); write(id, job);
    event({ log: "영상을 03_video/_휴지통으로 옮겼습니다.", changed: true });
    return view(id);
  });

  // ---------- Runway · Gemini 창 ----------
  // 로그인 상태 기억: 창·탭이 없어도 마지막으로 확인한 상태를 보여 준다 (매번 다시 로그인할 필요 없게)
  const siteKnown = () => Object.assign({}, settings.publicView().siteLogin || {});
  const rememberLogin = (k, st) => {
    if (!st || !st.running || st.open === false || st.error) return;
    // 확실할 때만 기억: 로그인 화면이면 '필요', 로그인된 표시가 보일 때만 '로그인됨' (페이지가 덜 떴을 때 잘못 기억하지 않게)
    const ok = k === "flow" ? !!(st.url && /flow\.google|labs\.google/.test(st.url) && !/\/about/.test(st.url)) : k === "runway" ? !!st.loggedIn : k === "gemini" ? !!st.ready : k === "higgsfield" ? st.balance != null : false;
    if (!st.signIn && !ok) return;
    const v = !st.signIn && ok, cur = siteKnown();
    if (cur[k] !== v) { cur[k] = v; try { settings.update({ siteLogin: cur }); } catch {} if (k === "flow" && v) try { settings.update({ flowSignedIn: true }); } catch {} }
  };
  // 숨은 브라우저에서 각 사이트를 뒤에서 열어 로그인 여부만 확인하고 닫는다 (창이 뜨지 않음)
  let probing = null;
  async function probeLogins() {
    if (probing) return probing;
    probing = (async () => {
      if (flow.userOpenAt && Date.now() - flow.userOpenAt < 900000 && !flow.headless) {} // 사용자가 보고 있는 창은 그대로 쓴다
      await flow.launch(undefined, { quiet: true });
      const one = async (k, site) => { const w = site.worker("probe"); try { await w.page(true); await sleep(2500); const st = await w.status(); rememberLogin(k, st); } catch {} finally { await w.close().catch(() => {}); } };
      const fw = flow.worker("probe");
      await Promise.all([
        (async () => { try { const st = await fw.status(); rememberLogin("flow", st); } catch {} finally { await fw.close().catch(() => {}); } })(),
        one("runway", runway), one("gemini", gemini), one("higgsfield", hf),
      ]);
      return siteKnown();
    })().finally(() => { probing = null; });
    return probing;
  }
  handle("sites:probe", () => probeLogins().catch((e) => ({ error: e.message })));
  // 앱을 켠 뒤 한 번: 창 없이 로그인 상태를 읽어 둔다
  setTimeout(() => { if (flow.windowMode === "back") probeLogins().catch(() => {}); }, 15000);
  handle("sites:status", async () => {
    const [rw, gm, hs] = await Promise.all([runway.status().catch((e) => ({ error: e.message })), gemini.status().catch((e) => ({ error: e.message })), hf.status().catch((e) => ({ error: e.message }))]);
    rememberLogin("runway", rw); rememberLogin("gemini", gm); rememberLogin("higgsfield", hs);
    const kn = siteKnown(); rw.known = kn.runway; gm.known = kn.gemini; hs.known = kn.higgsfield;
    gemLast = Object.assign({ checked: true }, gm);
    if (hs && hs.balance != null) usage.setHf({ balance: hs.balance });
    return { runway: rw, gemini: gm, higgsfield: Object.assign({ floor: HF_FLOOR }, hs), runwayModel: RUNWAY_MODEL(), runwayImageModel: (settings.publicView().runwayImageModel || ""), runwaySession: (settings.publicView().runwaySession || {}), video: { running: vstate.running } };
  });
  handle("runway:open", () => runway.open());
  handle("gemini:state", async () => { try { const s = await gemini.status(); gemLast = Object.assign({ checked: true }, s); return gemLast; } catch (e) { return { error: e.message }; } });
  handle("gemini:open", async () => { const s = await gemini.open(); gemLast = Object.assign({ checked: true }, s); return s; });
  handle("runway:check", ({ id }) => runway.queue(async () => {
    event({ log: "Runway 점검을 시작합니다. (생성하지 않습니다)" });
    const checks = await runway.selfCheck();
    if (id) await runway.snapshot(diagDir(id), "점검", null);
    const bad = checks.filter((c) => !c.ok);
    event({ log: bad.length ? "Runway 점검: 문제 " + bad.length + "개 — " + bad.map((c) => c.name).join(", ") : "Runway 점검: 모두 정상", error: bad.length > 0, changed: true });
    return { at: now(), checks };
  }));
  handle("gemini:check", ({ id }) => gemini.queue(async () => {
    event({ log: "Gemini 점검을 시작합니다. (질문·생성하지 않습니다)" });
    const checks = await gemini.selfCheck();
    if (id) await gemini.snapshot(diagDir(id), "점검", null);
    const bad = checks.filter((c) => !c.ok);
    gemLast = { checked: true, running: true, open: true, signIn: checks.some((c) => c.name === "구글 로그인" && !c.ok), ready: !bad.length };
    event({ log: bad.length ? "Gemini 점검: 문제 " + bad.length + "개 — " + bad.map((c) => c.name).join(", ") : "Gemini 점검: 모두 정상", error: bad.length > 0, changed: true });
    return { at: now(), checks };
  }));
  // ---------- Higgsfield (웹 구독 크레딧) ----------
  // 로그인할 때만 창을 앞으로 띄운다
  handle("hf:open", async ({ kind } = {}) => { const r = await flow.showForUser(); if (r.waiting) return { waiting: true }; await hf.ensure(kind === "image" ? "image" : "video"); await hf.reveal(); return hf.status(); });
  handle("hf:status", async () => { const st = await hf.status().catch((e) => ({ error: e.message })); if (st && st.balance != null) usage.setHf({ balance: st.balance }); return Object.assign({ floor: HF_FLOOR, usage: usage.view().hf, spentToday: (usage.view().counts || {}).hfCredits || 0 }, st); });
  // 잔액 새로 읽기 (창 없이 사이트 데이터로)
  handle("hf:balance", async () => { await readHfBalance(true); const v = usage.view(); progress({ type: "usage", usage: v }); return v.hf; });
  // 모델 목록: 저장된 것 → refresh면 화면에서 새로 읽기
  // Higgsfield 화면에서 목록을 못 읽을 때도 고를 수 있게: Higgsfield 공식 모델 목록(2026-12 기준)
  const HF_BUILTIN = {
    video: [["Bytedance", "Seedance 2.5", "텍스트·references → 영상 · 4~30초"], ["Bytedance", "Seedance 2.5 Flash", "빠름"], ["Bytedance", "Seedance 2.0", "references 중심"], ["Bytedance", "Seedance 2.0 Mini", "저렴"],
      ["Kling", "Kling 4.0", "키프레임·references"], ["Kling", "Kling 4.0 Flash", "빠름 · 720p"], ["Kling", "Kling 3.0 Omni", "references 7장까지"], ["Kling", "Kling v3.0", "멀티샷"], ["Kling", "Kling 3.0 Turbo", "빠름"], ["Kling", "Kling 2.6 Video", ""],
      ["Higgsfield", "Cinema Studio 4.0", "시네마급"], ["Higgsfield", "Cinema Studio Video 3.0", ""], ["MiniMax", "MiniMax H3", "키프레임"], ["MiniMax", "MiniMax H3 Max", ""], ["MiniMax", "Minimax Hailuo", ""],
      ["xAI", "Grok Video 1.5", ""], ["Black Forest Labs", "FLUX 3 Video", ""], ["Sand AI", "MAGI-2", ""], ["Wan", "Wan 2.6 Video", ""]],
    image: [["Google", "Nano Banana 2.1", ""], ["Google", "Nano Banana 3", ""], ["Google", "Nano Banana Pro", ""], ["Google", "Nano Banana 2", ""], ["OpenAI", "GPT Image 2.6", ""], ["OpenAI", "GPT Image 2.5", ""],
      ["Bytedance", "Seedream 5.5", ""], ["Bytedance", "Seedream 5.0 Pro", ""], ["Higgsfield", "Soul Cinema", ""], ["Higgsfield", "Cinema Studio Image 2.5", ""], ["Black Forest Labs", "FLUX 3.1 Image", ""],
      ["Kling", "Kling Image 4.0", ""], ["Ideogram", "Ideogram 4.5", ""], ["Recraft", "Recraft V4.1", ""], ["xAI", "Grok Image 2.0", ""]],
  };
  const hfBuiltin = (k) => ({ list: HF_BUILTIN[k].map(([g, n, d]) => ({ id: n, name: n, desc: d, group: g })), at: Date.now(), builtin: true });
  handle("hf:models", async ({ kind, refresh } = {}) => {
    kind = kind === "image" ? "image" : "video";
    const saved = usage.getModels("hf", kind);
    if (!refresh && saved.list.length) return saved;
    if (!refresh) return hfBuiltin(kind);
    hf.busy = true;
    try {
      let list = [];
      try { list = await hf.listModels(kind); } catch (e) { const b = hfBuiltin(kind); b.note = "Higgsfield 화면에서 목록을 읽지 못해 기본 목록을 보여 드려요 (" + String(e.message || e).slice(0, 80) + ")"; return b; }
      if (!list.length) return hfBuiltin(kind);
      usage.setModels("hf", kind, list);
      event({ log: "Higgsfield " + (kind === "image" ? "이미지" : "영상") + " 모델 " + list.length + "개를 읽었어요." });
      return usage.getModels("hf", kind);
    } finally { hf.busy = false; }
  });
  // 생성 없이 예상 크레딧·잔액 (모델·비율·길이를 화면에 맞춰 본 뒤 Generate 버튼 숫자를 읽음)
  handle("hf:estimate", async ({ kind, model, ratio, duration, count, id } = {}) => {
    kind = kind === "image" ? "image" : "video";
    if (!model) throw new Error("Higgsfield 모델을 고르세요.");
    if (!ratio && id) ratio = readJson(path.join(projDir(id), "project.json"), {}).ratio || "";
    hf.busy = true;
    try {
      // 조회는 자기 탭(일꾼)에서 — 다른 Higgsfield 작업(생성 대기·잔액 읽기)이 줄을 막고 있어도 바로 시작, 2분 넘으면 이유와 함께 멈춤
      const W = hf.worker("est");
      let p;
      try {
        p = await Promise.race([W.prepare({ kind, model, ratio, duration }), new Promise((_, rej) => setTimeout(() => rej(new Error("2분 안에 Higgsfield 화면에서 크레딧을 읽지 못했어요 (현재 단계: " + (W.step || "화면 여는 중") + ")")), 120000))]);
        if (p.cost == null && id) { const b = await W.snapshot(diagDir(id), "크레딧조회", new Error(p.notes.join(" · "))); if (b) p.notes.push("진단 기록: 04_generate/_diagnostics/" + b); }
      } catch (e) { if (id) await W.snapshot(diagDir(id), "크레딧조회실패", e).catch(() => {}); throw e; }
      finally { W.close().catch(() => {}); }
      if (p.balance == null) { const hv = usage.view().hf; if (hv && hv.balance != null) { p.balance = hv.balance; p.notes.push("잔액은 마지막으로 읽은 값 기준"); } }
      if (p.balance != null) usage.setHf({ balance: p.balance });
      const n = Math.max(1, Number(count) || 1);
      const total = p.cost != null ? p.cost * n : null;
      const after = p.balance != null && total != null ? p.balance - total : null;
      return Object.assign(p, { count: n, total, after, ok: after != null && after >= HF_FLOOR, floor: HF_FLOOR });
    } finally { hf.busy = false; }
  });
  // Runway 모델 목록 (Unlimited 확인과 별개)
  try { runway.setSessions((settings && settings.publicView().runwaySession) || {}); } catch {}
  handle("runway:models", async ({ refresh, kind } = {}) => {
    const k = kind === "image" ? "image" : "video";
    const LLM = /(sonnet|opus|haiku|fable|gpt-?\d|claude|gemini \d|astra|reasoning|responses)/i; // 예전에 채팅 모델을 잘못 읽어 둔 것은 버린다
    const saved = usage.getModels("runway", k); saved.list = saved.list.filter((m) => !LLM.test(m.name + " " + (m.desc || "")));
    if (!refresh && saved.list.length) return saved;
    if (!refresh) return rwBuiltin(k);
    let list = [];
    try { list = await runway.listModels(k); } catch (e) { const b = rwBuiltin(k); b.note = "Runway 화면에서 목록을 읽지 못해 기본 목록을 보여 드려요 (" + String(e.message || e).slice(0, 80) + ")"; return b; }
    if (!list.length) return rwBuiltin(k);
    usage.setModels("runway", k, list);
    event({ log: "Runway " + (k === "image" ? "이미지" : "영상") + " 모델 " + list.length + "개를 읽었어요." });
    return usage.getModels("runway", k);
  });
  // 만들 세션(탭) 지정 — Flow와 같은 분홍 버튼 방식, 영상·이미지 따로
  handle("runway:arm", async () => {
    if (!(await flow.alive())) await flow.launch();
    await runway.page(true).catch(() => {});
    await runway.front().catch(() => {}); // Runway 탭을 앞으로 — 뒤에 열려 있어 사용자가 못 찾던 문제
    await flow.armPick();
    return { tabs: (await flow.listTabs()).tabs.filter((t) => /runwayml\.com/.test(t.url)) };
  });
  handle("runway:picked", async () => ({ targetId: await flow.pollPick() }));
  handle("runway:pin", async ({ kind, targetId }) => {
    const k = kind === "image" ? "image" : "video";
    await flow.disarmPick().catch(() => {});
    const { tabs } = await flow.listTabs(); const t = tabs.find((x) => x.targetId === targetId);
    if (!t || !/runwayml\.com/.test(t.url)) throw new Error("Runway 탭을 골라 주세요. (고른 탭이 Runway가 아니에요)");
    const cur = Object.assign({}, (settings.publicView().runwaySession) || {}); cur[k] = { url: t.url.split("#")[0], title: t.title, targetId };
    settings.update({ runwaySession: cur }); runway.setSessions(cur);
    event({ log: "Runway " + (k === "image" ? "이미지" : "영상") + " 세션 지정: " + (t.title || t.url), changed: true });
    return cur[k];
  });
  // 세션 목록·새 세션·세션 고르기 (영상 만들기 창에서)
  handle("runway:sessions", async () => { const list = await Promise.race([runway.listSessions(), new Promise((_, rej) => setTimeout(() => rej(new Error("Runway 창에서 세션 목록을 읽지 못했어요 (40초). Runway 창이 열려 있고 로그인되어 있는지 확인해 주세요.")), 40000))]); const cur = ((settings.publicView().runwaySession) || {}).video || null; return { list, current: cur }; });
  handle("runway:newSession", async () => { const ses = await runway.newSession(); const cur = Object.assign({}, (settings.publicView().runwaySession) || {}); cur.video = { url: ses.url, title: ses.title }; settings.update({ runwaySession: cur }); runway.setSessions(cur); event({ log: "Runway 새 세션을 만들어 영상 세션으로 정했어요.", changed: true }); return ses; });
  handle("runway:setSession", ({ kind, url, title }) => {
    if (!/^https:\/\/app\.runwayml\.com\/.*sessionId=/.test(String(url || ""))) throw new Error("Runway 세션 주소가 아니에요.");
    const k = kind === "image" ? "image" : "video"; const cur = Object.assign({}, (settings.publicView().runwaySession) || {}); cur[k] = { url, title: String(title || "").slice(0, 80) };
    settings.update({ runwaySession: cur }); runway.setSessions(cur); return cur[k];
  });
  handle("runway:unpin", ({ kind }) => { const cur = Object.assign({}, (settings.publicView().runwaySession) || {}); delete cur[kind === "image" ? "image" : "video"]; settings.update({ runwaySession: cur }); runway.setSessions(cur); return true; });
  handle("runway:setImageModel", ({ model }) => { settings.update({ runwayImageModel: String(model || "").trim() }); return settings.publicView().runwayImageModel; });
  handle("runway:setModel", ({ model }) => { settings.update({ runwayModel: String(model || "").trim() }); return RUNWAY_MODEL(); });

  // 스토리보드 '영상' 탭과 설정의 도구 목록에서도 같은 창·같은 줄로 쓰도록 연결
  require("./providers/flowvideo").setRunner(async (projectId, startImage, prompt, progressFn) => {
    if (progressFn) progressFn("Flow · Veo 3.1 Lite로 영상을 만드는 중입니다. 1~4분 걸립니다.");
    const job = projectId ? read(projectId) : { flowUrl: "" };
    const url = job.flowUrl || (projectId ? await flowFor(projectId) : flow.pinnedUrl);
    if (!url) throw new Error("이 프로젝트에 연결된 Flow 프로젝트가 없습니다. 프로젝트 설정 › 생성 창에서 지정해 주세요.");
    const keys = await queue(() => flow.generateVideo({ url, prompt, refs: startImage ? [{ file: startImage }] : [], model: DEFAULT_VIDEO_MODEL, ratio: projectId ? projRatio(projectId) : "" }));
    return queue(() => flow.fetchVideo(keys[0]));
  });
  require("./providers/runway").setRunner(async (startImage, prompt, progressFn) => {
    if (progressFn) progressFn("Runway(Unlimited)로 영상을 만드는 중입니다. 대기열에 따라 오래 걸릴 수 있습니다.");
    const srcUrl = await runway.queue(() => runway.generateVideo({ prompt, image: startImage, model: RUNWAY_MODEL() }));
    return runway.queue(() => runway.pull(srcUrl));
  });
  require("./providers/gemini").setRunner({
    text: (prompt, images) => gemini.ask(prompt, { images }),
    image: (prompt, refs, ratio) => gemini.image(prompt, { refs, ratio }),
  });

  // ---------- Nano Banana 3 편집 (투명 컷 추출 · 특정 물체만 · 색 · 지우기 · 글자만 · 전체 편집) ----------
  // 그림 속 물체 이름 보기 (생성 아님)
  handle("gen:flowObjects", ({ id, mediaId }) => queue(async () => {
    const job = read(id); const F = flow.worker("edit:" + id);
    await F.ensureProject(job.flowUrl || (await flowFor(id)));
    return { objects: await F.listObjects(mediaId) };
  }));
  // 편집 실행 — 새 이미지를 만드는 일이라 반드시 사용자 승인(approved) 뒤에만
  handle("gen:flowEdit", ({ id, itemId, mediaId, action, object, prompt, hex, approved }) => queue(async () => {
    if (!approved) throw new Error("편집은 새 이미지를 만드는 일이라 승인이 필요해요.");
    if (!["edit", "object", "extract", "color", "remove", "text"].includes(action)) throw new Error("모르는 편집 방식: " + action);
    const job = read(id); const it = job.items.find((x) => x.id === itemId); if (!it) throw new Error("장면을 찾지 못했어요.");
    const src = it.results.find((r) => r.mediaId === mediaId); if (!src) throw new Error("고칠 이미지를 찾지 못했어요.");
    const F = flow.worker("edit:" + id);
    await F.ensureProject(job.flowUrl || (await flowFor(id)));
    let act = action, obj = object;
    if (action === "text") { // 글자만 바꾸기: 글자 물체가 잡히면 그 물체만, 아니면 그림 전체 편집으로 '글자만' 바꾸라고
      const objs = await F.listObjects(mediaId).catch(() => []);
      obj = obj || objs.find((o) => /text|글자|letter|title|sign|word|typograph/i.test(o)) || "";
      act = obj ? "object" : "edit";
      if (act === "edit") prompt = "Change only the text: " + prompt + ". Keep everything else exactly the same.";
    }
    event({ log: "Flow 편집 시작: " + it.title + " · " + ({ edit: "전체 편집", object: "물체만 고치기", extract: "투명 컷 추출", color: "색 바꾸기", remove: "물체 지우기" }[act] || act) + (obj ? " (" + obj + ")" : ""), changed: true });
    const ids = await F.editMedia(mediaId, { action: act, object: obj, prompt, hex });
    const saved = [];
    for (const m of ids) {
      // A컷에서 뽑은 투명 컷은 포토샵·애프터 이펙트 레이어로 쓰니 2K 원본으로 받는다 (한 번에 한 장씩)
      let img = null;
      if (act === "extract" && src.aFile) { try { const dl = await F.download(m, "2K"); img = { buffer: fs.readFileSync(dl.file), ext: path.extname(dl.name) || ".png" }; try { fs.unlinkSync(dl.file); } catch {} } catch (e) { event({ log: "2K로 받지 못해 미리보기 크기로 저장해요: " + (e.message || e) }); } }
      if (!img) img = await F.fetchPreview(m);
      const name = safe(it.title) + "_" + (act === "extract" ? "추출_" + safe(obj || "물체") : "편집") + "_" + m.slice(0, 8) + (act === "extract" ? ".png" : img.ext);
      fs.writeFileSync(path.join(genDir(id, true), name), img.buffer);
      saved.push({ mediaId: m, file: name, at: now(), round: it.round, stage: it.stage, prompt: prompt || "", refs: ["flow:" + mediaId], model: "Flow · Nano Banana 3 · " + ({ edit: "편집", object: "물체 편집", extract: "추출(투명)", color: "색", remove: "지우기" }[act] || act), editOf: mediaId, editAction: act, editObject: obj || "", alpha: act === "extract", liked: false, hearted: false });
    }
    const j2 = read(id), t2 = j2.items.find((x) => x.id === itemId); t2.results = t2.results.concat(saved); write(id, j2);
    usage.inc("flowImages", saved.length);
    event({ log: it.title + ": 편집 결과 " + saved.length + "장", changed: true, done: true });
    return view(id);
  }));
  // Flow에 새로 생긴 모델·옵션·도구·변경 로그 읽기 (생성 아님) — 자동 업데이트가 쓴다
  handle("gen:flowCatalog", async () => {
    if (!(await flow.alive().catch(() => false))) return null;
    const F = flow.worker("scan");
    try { await F.page(flow.pinnedUrl || undefined); return await F.scanCatalog(); } finally { try { await F.cdp.send("Target.closeTarget", { targetId: F.targetId }); } catch {} }
  });

  // ---------- 확정: A-cut = heart in Flow + 2K download → 01_concept ----------
  // 채택(표시만): 후보에서 고른 것을 '채택 컷' 보드에 모아 과정을 보여 준다. 원본(하트·2K/4K 다운로드)은 영상으로 넘어갈 때 받는다
  handle("gen:choose", ({ id, itemId, mediaId, on }) => {
    const job = read(id), it = job.items.find((x) => x.id === itemId), r = it && it.results.find((x) => x.mediaId === mediaId);
    if (!r) throw new Error("결과를 찾을 수 없습니다.");
    r.aPick = on !== false; if (r.aPick) r.aPickAt = now(); else delete r.aPickAt;
    write(id, job); event({ changed: true, project: id });
    return view(id);
  });
  // 확정된 채택 컷 취소: 앱의 채택 표시만 푼다 (받아 둔 01_concept 파일은 지우지 않고 '_취소' 폴더로 옮겨 보관)
  handle("gen:unA", ({ id, itemId, mediaId }) => {
    const job = read(id), it = job.items.find((x) => x.id === itemId), r = it && it.results.find((x) => x.mediaId === mediaId);
    if (!r) throw new Error("결과를 찾을 수 없습니다.");
    const sd = path.join(projDir(id), "01_concept"), bk = path.join(sd, "_취소");
    for (const f of [r.aFile, r.fitFile].filter(Boolean)) { try { const a = path.join(sd, f); if (fs.existsSync(a)) { fs.mkdirSync(bk, { recursive: true }); fs.renameSync(a, path.join(bk, f)); } } catch {} }
    delete r.aFile; delete r.fitFile; r.aPick = false; delete r.aPickAt;
    if (!it.results.some((x) => x.aFile)) it.stage = it.stage === "확정" ? "수렴" : it.stage;
    write(id, job); event({ changed: true, project: id, log: (it.title || "장면") + " — 채택 취소 (받아 둔 파일은 01_concept/_취소에 보관)" });
    return view(id);
  });
  // 채택 표시만 된 컷의 원본을 받는다 (하트 + 2K/4K, 한 장씩 차례로) — 영상으로 넘어갈 때 · '원본 받기'를 눌렀을 때
  let finChain = Promise.resolve();
  const finalizeOne = (id, itemId, mediaId) => (finChain = finChain.catch(() => {}).then(() => invoke("gen:pick", { id, itemId, mediaId })));
  handle("gen:finalizeA", async ({ id, itemIds }) => {
    const job = read(id), want = itemIds && itemIds.length ? new Set(itemIds) : null; let n = 0, fail = [];
    for (const it of job.items) { if (want && !want.has(it.id)) continue; for (const r of it.results) if (r.aPick && !r.aFile) { try { event({ log: (it.title || "장면") + " — 채택 컷 원본 받는 중", project: id }); await finalizeOne(id, it.id, r.mediaId); n++; } catch (e) { fail.push((it.title || "장면") + ": " + (e.message || e)); } } }
    return Object.assign(view(id), { finalized: n, failed: fail });
  });
  handle("gen:pick", ({ id, itemId, mediaId }) => queue(async () => {
    const job = read(id);
    const it = job.items.find((x) => x.id === itemId);
    const r = it && it.results.find((x) => x.mediaId === mediaId);
    if (!r) throw new Error("결과를 찾을 수 없습니다.");
    r.aPick = true;
    if (r.aFile && fs.existsSync(path.join(projDir(id), "01_concept", r.aFile))) return view(id);
    if (/^(ChatGPT|Gemini|Higgsfield|가져온)/.test(String(r.model || ""))) {
      // ChatGPT images are already full size on this PC: copy as the A-cut (no Flow heart/2K)
      const cdir0 = path.join(projDir(id), "01_concept");
      fs.mkdirSync(cdir0, { recursive: true });
      const src = path.join(genDir(id), r.file);
      const name0 = unique(cdir0, "A컷_" + safe(it.title) + "_" + mediaId.slice(0, 10) + (mediaId.startsWith("gem-") ? "_Gemini" : "_GPT"), path.extname(r.file) || ".png");
      fs.copyFileSync(src, path.join(cdir0, name0));
      const j0 = read(id); const t0 = j0.items.find((x) => x.id === itemId); const r0 = t0.results.find((x) => x.mediaId === mediaId);
      r0.liked = true; r0.aFile = name0; t0.stage = "확정"; write(id, j0);
      signal({ type: "acut", media: mediaId, project: id, title: t0.title, prompt: r0.prompt || t0.prompt, image: path.join(cdir0, name0) });
      event({ log: "A컷 저장: 01_concept/" + name0 + toWorkFolder(id, path.join(cdir0, name0), "A컷"), changed: true });
      return view(id);
    }
    await flow.ensureProject(job.flowUrl);
    event({ log: "Flow에서 하트를 누르는 중…" });
    let inFlow = true;
    try { await flow.heart(mediaId); r.hearted = true; write(id, job); }
    catch (e) {
      if (!/찾지 못했/.test(String(e.message || e))) throw e;
      inFlow = false; // Flow 화면에 그 이미지가 없음 → 이 PC에 받아 둔 결과 파일로 이어 간다
      event({ log: "Flow 화면에서 그 이미지를 찾지 못해, 이 PC에 받아 둔 결과 파일로 A컷을 저장해요." });
    }
    // 프로젝트 해상도대로 받는다: 2K / 4K(유료 요금제) / 8K(Flow는 4K까지 → 설정에 따라 4K 그대로 또는 8K로 단순 확대)
    const pr = readJson(path.join(projDir(id), "project.json"), {});
    const want = ["2K", "4K", "8K"].includes(pr.resolution) ? pr.resolution : "2K";
    const fb = pr.resFallback || (want === "8K" ? "4K" : "2K");
    if (want === "8K" && fb === "stop") throw new Error("이 프로젝트 해상도는 8K인데 Flow는 4K까지만 받을 수 있어요. 프로젝트 설정 → 해상도에서 '4K로 받기' 또는 '8K로 확대'를 골라 주세요.");
    let size = want === "2K" ? "2K" : "4K";
    // 업스케일이 안 되면 받을 수 있는 가장 큰 크기로: 4K → 2K → 1K → 화면 미리보기 원본 (4K에서 '멈추고 물어보기'를 고른 경우만 멈춤)
    const chain = (size === "4K" ? ["4K", "2K", "1K"] : ["2K", "1K"]);
    let dl = null, lastErr = null;
    for (const sz of inFlow ? chain : []) {
      if (sz !== chain[0] && chain[0] === "4K" && fb === "stop") break;
      event({ log: sz + "로 받는 중… (한 번에 한 장씩)", changed: true });
      try { dl = await flow.download(mediaId, sz); size = sz; break; } catch (e) { lastErr = e; event({ log: sz + "로 받지 못했어요: " + String(e.message || e).slice(0, 80) }); }
    }
    if (!dl && inFlow && !(chain[0] === "4K" && fb === "stop")) {
      // 다운로드 메뉴가 안 되면 Flow 화면에 보이는 이미지 그대로 저장
      try { const img = await flow.fetchPreview(mediaId); const tmp = path.join(require("os").tmpdir(), "hf_prev_" + mediaId.slice(0, 8) + img.ext); fs.writeFileSync(tmp, img.buffer); dl = { file: tmp, name: mediaId + img.ext }; size = "미리보기"; } catch (e) { lastErr = e; }
    }
    if (!dl && r.file && fs.existsSync(path.join(genDir(id), r.file))) {
      // 마지막 방법: 생성 때 이 PC에 받아 둔 결과 파일 (원본은 그대로 두고 복사)
      const tmp = path.join(require("os").tmpdir(), "hf_local_" + mediaId.slice(0, 8) + (path.extname(r.file) || ".png"));
      fs.copyFileSync(path.join(genDir(id), r.file), tmp); dl = { file: tmp, name: r.file }; size = "미리보기";
    }
    if (!dl) { await snap(id, "다운로드실패", lastErr || new Error("다운로드 실패")); throw chain[0] === "4K" && fb === "stop" ? new Error("4K로 받지 못했어요 (Flow 유료 요금제가 필요해요). 프로젝트 설정 → 해상도에서 '2K로 받고 알려 주기'로 바꾸거나 요금제를 확인해 주세요.") : (lastErr || new Error("이미지를 받지 못했어요.")); }
    if (size !== chain[0]) event({ log: chain[0] + " 업스케일이 안 돼서 " + size + (size === "미리보기" ? " 이미지" : "") + "로 받았어요.", notice: chain[0] + "로 받지 못해 " + (size === "미리보기" ? "Flow 화면의 이미지 그대로" : size + "로") + " 받았어요. 채택 컷 파일 이름에 크기가 적혀 있어요.", changed: true });
    const cdir = path.join(projDir(id), "01_concept");
    fs.mkdirSync(cdir, { recursive: true });
    const ext = path.extname(dl.name) || ".png";
    const name = unique(cdir, "A컷_" + safe(it.title) + "_" + mediaId.slice(0, 8) + "_" + size, ext); // never overwrite
    fs.copyFileSync(dl.file, path.join(cdir, name));
    try { fs.unlinkSync(dl.file); } catch {}
    if (want === "8K" && fb === "up" && size === "4K") {
      const up = unique(cdir, "A컷_" + safe(it.title) + "_" + mediaId.slice(0, 8) + "_8K확대", ext);
      try { await invoke("edit:upscaleImage", { src: path.join(cdir, name), dst: path.join(cdir, up), w: 7680 }); event({ log: "8K로 확대한 파일도 저장: 01_concept/" + up + " (단순 확대)" }); }
      catch (e) { event({ log: "8K 확대는 하지 못했어요: " + (e.message || e) + " — 4K 파일은 저장됐어요." }); }
    }
    const j2 = read(id); const t2 = j2.items.find((x) => x.id === itemId); const r2 = t2.results.find((x) => x.mediaId === mediaId);
    r2.hearted = true; r2.liked = true; r2.aFile = name; t2.stage = "확정"; write(id, j2);
    signal({ type: "acut", media: mediaId, project: id, title: t2.title, prompt: r2.prompt || t2.prompt, image: path.join(cdir, name) });
    event({ log: "A컷 저장: 01_concept/" + name + toWorkFolder(id, path.join(cdir, name), "A컷"), changed: true });
    return view(id);
  }));

  // 이미 만든 이미지를 컷으로 넣기 — 이미지 생성은 건너뛰고 바로 영상화할 수 있게 채택 컷으로 둔다
  handle("bible:lock", ({ id, on }) => {
    const b = readBible(id);
    if (on && !String(b.promptCore || "").trim()) throw new Error("스타일 방향이 아직 비어 있어요. 먼저 '스타일 방향 잡아줘'라고 말해 주세요.");
    b.locked = !!on; writeBible(id, b); event({ log: on ? "스타일 방향을 확정했어요. 이제 모든 생성에 적용됩니다." : "스타일 방향 확정을 풀었어요.", changed: true });
    return view(id);
  });
  handle("gen:importImages", ({ id, paths }) => {
    const list = (Array.isArray(paths) ? paths : []).map((x) => path.resolve(String(x || ""))).filter((x) => IMG.test(x) && fs.existsSync(x)).slice(0, 60);
    if (!list.length) throw new Error("넣을 이미지가 없습니다 (jpg·png·webp).");
    const gdir = genDir(id), cdir = path.join(projDir(id), "01_concept");
    fs.mkdirSync(gdir, { recursive: true }); fs.mkdirSync(cdir, { recursive: true });
    const job = read(id);
    for (const src of list) {
      const base = path.basename(src).replace(/\.[^.]+$/, ""), ext = path.extname(src) || ".png";
      const mid = "imp-" + newId() + newId();
      const gname = unique(gdir, "가져옴_" + safe(base), ext); fs.copyFileSync(src, path.join(gdir, gname));
      const aname = unique(cdir, "A컷_" + safe(base) + "_가져옴", ext); fs.copyFileSync(src, path.join(cdir, aname));
      job.items.push(normItem({ title: base.slice(0, 40), desc: "가져온 이미지 · 이미지 생성 건너뜀", prompt: "", refs: [], stage: "확정", status: "완료", imported: true,
        results: [{ mediaId: mid, file: gname, aFile: aname, liked: true, hearted: false, model: "가져온 이미지", round: 1, stage: "확정", prompt: "", at: now() }] }));
    }
    write(id, job);
    event({ log: "이미지 " + list.length + "장을 컷으로 넣었어요 (바로 영상화 가능).", changed: true });
    return Object.assign(view(id), { added: list.length });
  });
  // 가져온 이미지를 참고 이미지로 붙여 고화질로 다시 만들 장면을 만든다 (생성은 플로우 데스크가 승인을 받고 진행)
  handle("gen:remaster", ({ id, paths }) => {
    const list = (Array.isArray(paths) ? paths : []).map((x) => path.resolve(String(x || ""))).filter((x) => IMG.test(x) && fs.existsSync(x)).slice(0, 20);
    if (!list.length) throw new Error("다시 만들 이미지가 없습니다.");
    const rdir = path.join(projDir(id), "references"); fs.mkdirSync(rdir, { recursive: true });
    const job = read(id), titles = [];
    for (const src of list) {
      const base = path.basename(src).replace(/\.[^.]+$/, ""), ext = path.extname(src) || ".png";
      const rname = unique(rdir, "remaster_" + safe(base), ext); fs.copyFileSync(src, path.join(rdir, rname));
      const title = (base.slice(0, 30) + " 고화질").trim();
      job.items.push(normItem({ title, desc: "가져온 이미지를 참고 이미지로 고화질로 다시 만들기 — 구도 · 색 · 질감 · 요소 배치 그대로, 새 요소 없이", stage: "탐색", status: "대기",
        prompt: "Faithful high-resolution remaster of the reference image. Keep the exact composition, shapes, proportions, colors and texture. Crisp clean edges, rich detail, no new elements, no text.",
        refs: ["references/" + rname], remasterOf: src }));
      titles.push(title);
    }
    write(id, job);
    event({ log: "고화질로 다시 만들 장면 " + titles.length + "개를 만들었어요: " + titles.join(", "), changed: true });
    return { titles };
  });
  const fromUploads = (file) => {
    const src = path.resolve(String(file || ""));
    const up = path.join(os.tmpdir(), "hyperstudio-uploads");
    if (!src.startsWith(up + path.sep) || !fs.existsSync(src)) throw new Error("올린 파일을 찾을 수 없습니다.");
    return src;
  };
  // the screen makes the ratio version in the browser and uploads it; it lands next to the 2K file and in the 시안 tab
  handle("gen:saveFit", ({ id, itemId, mediaId, file, w, h }) => {
    const job = read(id);
    const it = job.items.find((x) => x.id === itemId);
    const r = it && it.results.find((x) => x.mediaId === mediaId);
    if (!r || !r.aFile) throw new Error("먼저 A컷으로 저장하세요.");
    const src = fromUploads(file);
    const cdir = path.join(projDir(id), "01_concept");
    const name = unique(cdir, r.aFile.replace(/_2K(_v\d+)?\.[a-z]+$/i, "").replace(/\.[a-z0-9]+$/i, "") + "_" + w + "x" + h, ".png");
    fs.copyFileSync(src, path.join(cdir, name));
    r.fitFile = name; write(id, job);
    const cfile = path.join(cdir, "concepts.json");
    let concepts = readJson(cfile, null);
    if (!concepts) concepts = fs.readdirSync(cdir).filter((f) => IMG.test(f) && f !== name && !/^A컷_.*_2K(_v\d+)?\./.test(f)).sort().map((f) => ({ id: newId(), title: path.basename(f, path.extname(f)), prompt: "", file: f, selected: false }));
    concepts.push({ id: newId(), title: (it.title || "장면") + " · A컷", prompt: r.prompt || it.prompt, file: name, selected: false, tool: MODEL });
    fs.writeFileSync(cfile, JSON.stringify(concepts, null, 2), "utf8");
    return view(id);
  });

  // ---------- 납품 규격 ----------
  // the screen composes the deliverable (fit / wide strip) on a canvas and uploads it
  handle("out:save", ({ id, file, name }) => {
    const src = fromUploads(file);
    const odir = path.join(projDir(id), OUTDIR);
    fs.mkdirSync(odir, { recursive: true });
    const out = unique(odir, safe(name || "납품"), ".png");
    fs.copyFileSync(src, path.join(odir, out));
    funAward("deliver");
    return view(id);
  });

  // ---------- 라이브러리 (all projects) ----------
  handle("lib:list", () => {
    const ws = workspace();
    const out = [];
    for (const pid of ws.listProjects().map((x) => x.id)) {
      const g = path.join(ws.projDir(pid), DIR), list = path.join(g, LIST);
      if (!fs.existsSync(list)) continue;
      const job = readJson(list, { items: [] });
      const pj = readJson(path.join(ws.projDir(pid), "project.json"), {});
      for (const it of job.items || []) for (const r of it.results || []) {
        const f = r.file && path.join(g, r.file);
        if (!f || !fs.existsSync(f)) continue;
        out.push({ project: pid, projectName: pj.name || pid, item: it.title || "", itemId: it.id, mediaId: r.mediaId, file: f, url: fileUrl(f),
          prompt: r.prompt || it.prompt || "", round: r.round || 1, stage: r.stage || "", variant: r.variant || "", model: r.model || MODEL,
          liked: !!r.liked, acut: !!r.aFile, at: r.at || "" });
      }
    }
    return out.reverse();
  });
  // 자료 속 그림 꺼내기 (자료 확인·장면 짜기 때 자동으로도 함) — 생성 아님
  handle("docs:images", async ({ id, force }) => { const r = await require("./docimages").extractAll(projDir(id), { force: !!force }); event({ log: "자료 속 그림 " + r.items.length + "장" + (r.errors.length ? " · 못 꺼낸 문서 " + r.errors.length + "개" : ""), changed: true }); return r; });
  handle("lib:import", ({ id, file }) => {
    const ws = workspace();
    const src = path.resolve(String(file || ""));
    const inProj = [ws.p("프로젝트"), ws.teamBase()].filter(Boolean).some((b) => src.startsWith(b + path.sep));
    if (!inProj || !IMG.test(src) || !fs.existsSync(src)) throw new Error("가져올 파일을 찾을 수 없습니다.");
    const rdir = path.join(projDir(id), "references");
    fs.mkdirSync(rdir, { recursive: true });
    const name = unique(rdir, "라이브러리_" + path.basename(src, path.extname(src)), path.extname(src));
    fs.copyFileSync(src, path.join(rdir, name));
    return "references/" + name;
  });
};
