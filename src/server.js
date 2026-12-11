// HyperStudio server. Runs on plain Node (no Electron), so it works on PCs whose security policy
// blocks unsigned programs. The screen is the browser: http://localhost:4170
// Start: node src/server.js   (or double-click "하이퍼 플로우 실행.bat")
require("./nowin");
const http = require("http");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");
const settings = require("./settings");
const { Workspace, newId } = require("./workspace");
const providers = require("./providers");
const brain = require("./brain");
const { exportPpt } = require("./ppt");
const docs = require("./docs");

const PORT = Number(process.env.HS_PORT) || 4170;
const HOST = "127.0.0.1";
const APP_DIR = path.join(__dirname, "..");
const RENDERER = path.join(__dirname, "renderer");
let APP_VERSION = "";
try { APP_VERSION = require("../package.json").version || ""; } catch {}
const resourcesDir = () => process.env.HS_RESOURCES || path.join(APP_DIR, "resources");
// files the browser sends us (picked, dropped, cropped) land here first
const UPLOADS = path.join(os.tmpdir(), "hyperstudio-uploads");
fs.mkdirSync(UPLOADS, { recursive: true });

// With no workspace set yet, use the folder the app sits in (…\Claude) when it holds the presets
(function defaultWorkspace() {
  if (settings.publicView().workspace) return;
  const guess = path.resolve(APP_DIR, "..");
  if (fs.existsSync(path.join(guess, "프리셋"))) settings.update({ workspace: guess });
})();

function workspace() {
  const s = settings.publicView();
  if (!s.workspace) throw new Error("작업 폴더가 정해지지 않았습니다. 설정에서 작업 폴더 경로를 입력하세요.");
  if (!fs.existsSync(s.workspace)) throw new Error("작업 폴더를 찾을 수 없습니다: " + s.workspace);
  return new Workspace(s.workspace, s.teamRoot);
}

const fileUrl = (p) => "/file?p=" + encodeURIComponent(p) + "&t=" + Math.floor(fs.statSync(p).mtimeMs);

// A path the browser handed back must be one of our uploads
function uploaded(p) {
  const full = path.resolve(String(p || ""));
  if (!full.startsWith(UPLOADS + path.sep) || !fs.existsSync(full)) throw new Error("올린 파일을 찾을 수 없습니다. 다시 선택해 주세요.");
  return full;
}

// The writer's images come from the browser; accept only the expected shape
function checkLook(look) {
  if (!look) return null;
  const images = (look.images || []).filter((i) => i && /^image\/(jpeg|png)$/.test(i.media_type) && typeof i.data === "string").slice(0, 12);
  return { images, notes: (look.notes || []).map(String).slice(0, 20), artworks: (look.artworks || []).map(String) };
}

// progress messages go to every open screen over server-sent events
const listeners = new Set();
const progress = (msg) => { for (const res of listeners) res.write("data: " + JSON.stringify(msg) + "\n\n"); };

// opens Explorer (Windows) / Finder (Mac)
const platform = require("./platform");
platform.fixPath();

const handlers = new Map();
// Every handler returns {ok, data} or {ok:false, error} so the UI can show a plain message
// 느려지는 곳 찾기: 요청마다 '앱을 붙잡고 있던 시간(동기)'을 재서 오래 걸린 것을 기록한다
const { performance } = require("perf_hooks");
const PERF = { slow: [], lag: [], counts: {} };
function perfNote(ch, ms, kind) { PERF.slow.push({ at: Date.now(), ch, ms: Math.round(ms), kind }); if (PERF.slow.length > 200) PERF.slow.shift(); }
function handle(channel, fn) {
  handlers.set(channel, function (a) {
    const t0 = performance.now(); let r;
    try { r = fn.apply(this, arguments); } finally { const ms = performance.now() - t0; PERF.counts[channel] = (PERF.counts[channel] || 0) + 1; if (ms > 60) perfNote(channel, ms, "sync"); }
    return r;
  });
}
{ let last = performance.now(); setInterval(() => { const n = performance.now(), lag = n - last - 250; last = n; if (lag > 120) { PERF.lag.push({ at: Date.now(), ms: Math.round(lag) }); if (PERF.lag.length > 200) PERF.lag.shift(); } }, 250).unref(); }
// ---------- 알림: 어느 프로젝트의 무엇인지, 어디를 보면 되는지 + 누르면 그 화면으로 ----------
const TAB_KO = { home: "개요", scenes: "스토리보드", queue: "생성", pick: "고르기", videos: "영상", edit: "포스트 프로덕션", cands: "고르기" };
const NOTI = [];
function enrichNotify(n) {
  if (!n || n.__e) return n; n.__e = true;
  if (n.kind === "chat") return n;
  let pname = "";
  if (n.project) { try { pname = (workspace().readProject(n.project).project || {}).name || ""; } catch {} if (!pname) pname = String(n.project).replace(/^\d{6}_/, ""); }
  const what = String(n.title || "").replace(/^하이퍼\s*플로우\s*·\s*/, "").trim() || "알림";
  n.what = what; n.pname = pname;
  if (!n.mood) n.mood = /멈춤|멈췄|중단|오류|막혔|실패|확인이 필요|승인/.test(what + " " + (n.body || "")) ? "alert" : /끝|마쳤|완료|나왔/.test(what + " " + (n.body || "")) ? "happy" : "idle";
  // Flow 생성 창이 없어서 멈춘 알림: 카드에서 바로 해결 버튼을 보여 준다 (메시지를 읽고 직접 찾아가지 않게)
  if (/Flow 생성 창이 아직 없|FLOW_NOWIN|연결된 Flow 프로젝트가 없/.test(String(n.body || "") + " " + String(n.title || ""))) {
    n.fix = "flowwin"; n.tab = "queue"; n.mood = "alert";
    n.body = "이 프로젝트에서 그림을 만들 Flow 창이 아직 없어서 멈췄어요. 아래 버튼 한 번이면 만들고 바로 이어서 해요.";
  }
  const where = n.fix ? "" : n.tab && TAB_KO[n.tab] ? TAB_KO[n.tab] : "";
  n.title = (pname ? "[" + pname + "] " : "") + what;
  n.body = String(n.body || "") + (where && !/에서 확인|화면에서/.test(n.body || "") ? " · 확인할 곳: " + where : "");
  n.at = Date.now(); n.nid = n.at.toString(36) + Math.random().toString(36).slice(2, 5);
  NOTI.push({ nid: n.nid, at: n.at, title: n.title, body: n.body, project: n.project || "", tab: n.tab || "", mood: n.mood, kind: n.kind || "", fix: n.fix || "" }); if (NOTI.length > 50) NOTI.shift();
  return n;
}
global.HF_ENRICH = enrichNotify;
process.on("hs-notify", (n) => { enrichNotify(n); if (n && n.kind !== "chat") progress({ type: "notify", n: NOTI[NOTI.length - 1] }); });
handle("notify:list", () => NOTI.slice(-20).reverse());
handle("perf:report", () => ({ slow: PERF.slow.slice(-60), lag: PERF.lag.slice(-60), counts: PERF.counts }));

handle("setup:defaultWorkspace", () => path.join(require("os").homedir(), "Documents", "HyperStudio"));
handle("settings:setWorkspace", ({ folder, create }) => {
  const dir = path.resolve(String(folder || "").trim().replace(/^"|"$/g, ""));
  if (create && folder) fs.mkdirSync(dir, { recursive: true });
  if (!folder || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error("폴더를 찾을 수 없습니다: " + folder);
  new Workspace(dir).ensure(path.join(resourcesDir(), "starter"));
  return settings.update({ workspace: dir });
});
handle("shell:open", ({ target }) => platform.openPath(workspace().inside(target)));
// 하이퍼 플로우 → HYPER MATE 앱 열기 (같은 PC에 받아 둔 것을 찾는다)
handle("factory:launch", async () => {
  // 한 설치 파일로 두 앱: 앱 안이면 같은 실행 파일을 --factory 로 연다 (브라우저로 열지 않는다)
  if (process.env.HS_EMBEDDED && process.listenerCount("hs-win")) {
    return await new Promise((ok) => process.emit("hs-win", "other", (err, r) => ok(err ? { ok: false, error: String(err) } : Object.assign({ ok: true }, r))));
  }
  const cand = [];
  const dirs = [process.env.PORTABLE_EXECUTABLE_DIR, path.dirname(process.execPath), process.env.ProgramFiles && path.join(process.env.ProgramFiles, "HyperMate"), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs", "HyperMate"), process.env.USERPROFILE && path.join(process.env.USERPROFILE, "Desktop")].filter(Boolean);
  for (const d of dirs) { try { for (const f of fs.readdirSync(d)) if (/^HyperMate.*\.(exe|app)$/i.test(f)) cand.push(path.join(d, f)); } catch {} }
  if (process.platform === "darwin") cand.push("/Applications/HyperMate.app");
  const exe = cand.filter((f) => fs.existsSync(f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!exe) return { ok: false };
  const { spawn } = require("child_process");
  if (process.platform === "darwin") spawn("open", [exe], { detached: true, stdio: "ignore" }).unref();
  else spawn(exe, [], { detached: true, stdio: "ignore", windowsHide: false }).unref();
  return { ok: true, exe };
});
handle("shell:show", ({ target }) => platform.revealPath(workspace().inside(target)));
handle("shell:url", ({ url }) => { if (/^https:\/\//.test(String(url))) platform.openUrl(url); return true; });
// the system folder picker (only inside the desktop app)
// 프로그램 위치 고르기 (포토샵·AE를 자동으로 못 찾을 때)
handle("dialog:pickApp", async ({ title } = {}) => {
  let dialog; try { dialog = require("electron").dialog; } catch { return null; }
  if (!dialog || !dialog.showOpenDialog) return null;
  let parent = null; try { const { BrowserWindow } = require("electron"); parent = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find((w) => w.isVisible()) || null; } catch {}
  const opts = { title: title || "프로그램 고르기", properties: process.platform === "darwin" ? ["openFile", "treatPackageAsDirectory"] : ["openFile"], filters: process.platform === "win32" ? [{ name: "프로그램", extensions: ["exe"] }] : [] };
  const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts);
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});
handle("dialog:pickFolder", async () => {
  let dialog;
  try { dialog = require("electron").dialog; } catch { return null; }
  if (!dialog || !dialog.showOpenDialog) return null;
  // 앱 창을 부모로 붙여야 고르기 창이 앱 뒤로 숨지 않는다
  let parent = null; try { const { BrowserWindow } = require("electron"); parent = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find((w) => w.isVisible()) || null; } catch {}
  const opts = { title: "작업 폴더 고르기", properties: ["openDirectory", "createDirectory"] };
  const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts);
  return r.canceled ? "" : r.filePaths[0];
});

// ---------- settings ----------
// a key in the wrong box (e.g. a Higgsfield "key_…" key in the OpenAI box) only ever causes failed calls: clear it once at start
try {
  const k = settings.getKeys();
  for (const [name, [re]] of Object.entries({ anthropic: [/^sk-ant-/], openai: [/^sk-/], google: [/^AIza/] })) {
    if (k[name] && !re.test(String(k[name]).trim())) { settings.setKey(name, ""); console.log("잘못된 형식의 " + name + " 키를 지웠습니다."); }
  }
} catch {}
handle("settings:get", () => settings.publicView());
handle("settings:update", (patch) => settings.update(patch));
// catch keys pasted into the wrong box before they cause confusing errors later
const KEY_SHAPE = {
  anthropic: [/^sk-ant-/, "Claude(Anthropic) API 키는 sk-ant- 로 시작합니다."],
  openai: [/^sk-/, "OpenAI API 키는 sk- 로 시작합니다."],
  google: [/^AIza/, "Google API 키는 AIza 로 시작합니다."],
};
handle("settings:setKey", ({ name, value }) => {
  const v = String(value || "").trim();
  const shape = KEY_SHAPE[name];
  if (v && shape && !shape[0].test(v)) {
    const guess = /^key_/.test(v) ? " 입력한 키는 Higgsfield 키로 보입니다 — Higgsfield 칸에 넣어 주세요." : "";
    throw new Error(shape[1] + guess);
  }
  return settings.setKey(name, v);
});
handle("settings:test", async ({ tool }) => {
  const keys = settings.getKeys();
  const p = providers.get(tool);
  if (!p.hasKey(keys)) throw new Error("키가 입력되지 않았습니다.");
  return p.test(keys);
});
handle("tools:list", () => providers.describe(settings.getKeys()));

// ---------- presets ----------
handle("presets:get", () => {
  const ws = workspace();
  return { genres: ws.listGenres(), styles: ws.listStyles(), templates: ws.listTemplates() };
});
handle("genre:save", ({ name, text }) => workspace().saveGenre(name, text));
handle("style:save", ({ name, text }) => workspace().saveStyle(name, text));
handle("style:addRefs", ({ name, files }) => workspace().addStyleRefs(name, files.map(uploaded)));
handle("file:remove", ({ target }) => workspace().removeFile(target));

// ---------- projects ----------
handle("projects:list", () => workspace().listProjects());
handle("project:create", ({ data }) => workspace().createProject(data));
handle("project:read", ({ id }) => workspace().readProject(id));
handle("project:save", ({ id, project }) => workspace().saveProject(id, project));
// 화면 배율(글자 크기): 창 전체를 같은 비율로 키우고 줄인다 — 배치는 그대로, 글자·아이콘·여백이 함께 커진다
handle("ui:zoom", ({ f }) => {
  const z = Math.max(0.8, Math.min(1.5, Number(f) || 1));
  try { const { BrowserWindow } = require("electron"); for (const w of BrowserWindow.getAllWindows()) { try { if (!w.isDestroyed()) w.webContents.setZoomFactor(z); } catch {} } } catch {}
  return z;
});
handle("project:addRefs", ({ id, files }) => workspace().addProjectRefs(id, files.map(uploaded)));
handle("project:addArtworks", ({ id, files }) => workspace().addArtworks(id, files.map(uploaded)));
handle("concepts:save", ({ id, concepts }) => workspace().saveConcepts(id, concepts));
handle("board:save", ({ id, board }) => workspace().saveBoard(id, board));

handle("concept:import", ({ id, conceptId, file }) => {
  const ws = workspace();
  const data = ws.readProject(id);
  const c = data.concepts.find((x) => x.id === conceptId);
  if (!c) throw new Error("시안을 찾을 수 없습니다");
  c.file = path.basename(ws.putFile(id, "concept", "시안_" + conceptId + path.extname(file).toLowerCase(), uploaded(file)));
  c.tool = "직접 추가";
  ws.saveConcepts(id, data.concepts);
});

function findCut(board, cutId) {
  for (const s of board.sections) for (const c of s.cuts) if (c.id === cutId) return c;
  throw new Error("컷을 찾을 수 없습니다");
}

handle("cut:importImage", ({ id, cutId, file }) => {
  const ws = workspace();
  const data = ws.readProject(id);
  const cut = findCut(data.board, cutId);
  cut.image = path.basename(ws.putFile(id, "board", "cut_" + cutId + path.extname(file).toLowerCase(), uploaded(file)));
  ws.saveBoard(id, data.board);
});
handle("cut:importVideo", ({ id, cutId, file }) => {
  const ws = workspace();
  const data = ws.readProject(id);
  const cut = findCut(data.board, cutId);
  cut.video = path.basename(ws.putFile(id, "video", "cut_" + cutId + path.extname(file).toLowerCase(), uploaded(file)));
  ws.saveBoard(id, data.board);
});

// ---------- writer (text only, never generates images or video) ----------
handle("brain:concepts", async ({ id, look }) => {
  const ws = workspace();
  const keys = settings.getKeys();
  const writer = providers.writer(keys, settings.publicView().textTool);
  progress(writer.label + "로 시안 방향을 작성하는 중입니다.");
  return brain.concepts(writer, keys, ws.presetTexts(id), checkLook(look));
});
handle("brain:cuts", async ({ id, sectionIndex, look }) => {
  const ws = workspace();
  const keys = settings.getKeys();
  const writer = providers.writer(keys, settings.publicView().textTool);
  const data = ws.readProject(id);
  const section = data.board.sections[sectionIndex || 0];
  if (!section) throw new Error("섹션을 찾을 수 없습니다");
  const chosen = data.concepts.find((c) => c.selected);
  progress(writer.label + "로 컷 구성을 작성하는 중입니다.");
  return brain.cuts(writer, keys, ws.presetTexts(id), section, chosen ? chosen.prompt : "", checkLook(look));
});

// ---------- performance materials -> production list ----------
handle("materials:add", ({ id, files }) => workspace().addMaterials(id, files.map(uploaded)));
// 새 프로덕션·명령창 첨부: 이미지는 references, 나머지는 00_source로
handle("project:addMaterials", ({ id, paths }) => {
  const ws = workspace(), files = (paths || []).map(uploaded);
  const imgs = files.filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f)), docs = files.filter((f) => !imgs.includes(f));
  const a = imgs.length ? ws.addProjectRefs(id, imgs) : [], b = docs.length ? ws.addMaterials(id, docs) : [];
  return { refs: a, materials: b };
});
handle("plan:save", ({ id, plan }) => workspace().savePlan(id, plan));
// before an analysis replaces the list, keep the old one next to it
handle("plan:backup", ({ id, plan }) => {
  const ws = workspace();
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const f = path.join(ws.projDir(id), "제작리스트_이전_" + stamp + ".json");
  fs.writeFileSync(f, JSON.stringify(plan, null, 2), "utf8");
  return f;
});

// Image materials the browser should shrink before analysis
handle("plan:imageEntries", ({ id }) => workspace().materialFiles(id).filter((f) => docs.IMG.test(f)).slice(0, 10).map((f) => ({ url: fileUrl(f), label: path.basename(f) })));

// The writer reads every material and returns overview, questions and items (not saved here: the screen merges and saves)
handle("plan:analyze", async ({ id, look, memo }) => {
  const ws = workspace();
  const files = ws.materialFiles(id);
  if (!files.length && !(memo || "").trim()) throw new Error("자료가 없습니다. 공연 자료 파일을 넣거나 메모를 써 주세요.");
  const m = { texts: [], documents: [], images: [], imageNotes: [], memo: memo || "", skipped: [] };
  let pdfBytes = 0;
  for (const f of files) {
    const info = docs.describe(f);
    if (info.image) continue;
    if (!info.readable) { m.skipped.push(path.basename(f) + " (" + info.note + ")"); continue; }
    const r = docs.extract(f);
    if (!r) continue;
    if (r.pdf) {
      pdfBytes += r.pdf.length * 0.75;
      if (pdfBytes > 28 * 1024 * 1024) { m.skipped.push(r.name + " (PDF 전체 용량이 커서 빠졌습니다)"); continue; }
      m.documents.push(r);
    } else if (r.error) m.skipped.push(r.name + " (" + r.error + ")");
    else m.texts.push(r);
  }
  const l = checkLook(look);
  if (l) { m.images = l.images; m.imageNotes = l.notes; }
  const keys = settings.getKeys();
  const writer = providers.writer(keys, settings.publicView().textTool);
  progress(writer.label + "로 자료 " + files.length + "개를 읽고 제작 리스트를 정리하는 중입니다. 자료가 많으면 1~2분 걸립니다.");
  const out = await brain.plan(writer, keys, ws.presetTexts(id), m);
  out.tool = writer.label;
  out.skipped = m.skipped;
  return out;
});

// One production item -> a new storyboard section, so it can go on to concepts and cuts
handle("plan:toSection", ({ id, itemId }) => {
  const ws = workspace();
  const data = ws.readProject(id);
  const it = (data.plan.items || []).find((x) => x.id === itemId);
  if (!it) throw new Error("항목을 찾을 수 없습니다");
  const board = data.board;
  const first = board.sections[0];
  const empty = board.sections.length === 1 && !first.heading && !first.program && !first.description && !first.cuts.length;
  const sec = {
    heading: it.name, program: it.category,
    description: [it.content, it.spec && "규격: " + it.spec, it.duration && "길이: " + it.duration, it.screen && "위치: " + it.screen, it.cue && "큐: " + it.cue].filter(Boolean).join("\n"),
    cuts: [], planItem: it.id,
  };
  if (empty) board.sections[0] = sec; else board.sections.push(sec);
  ws.saveBoard(id, board);
  it.section = it.name;
  ws.savePlan(id, data.plan);
  return empty ? 0 : board.sections.length - 1;
});

// Production list as a spreadsheet file (opens in Excel), saved in the project folder
handle("plan:exportCsv", ({ id }) => {
  const ws = workspace();
  const data = ws.readProject(id);
  const cols = [["no", "번호"], ["name", "제작물"], ["category", "구분"], ["screen", "위치"], ["spec", "규격"], ["duration", "길이"], ["cue", "큐"], ["content", "제작 내용"], ["sources", "필요 소스"], ["method", "제작 방식"], ["priority", "우선순위"], ["status", "상태"], ["owner", "담당"], ["due", "마감"], ["memo", "메모"]];
  const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const rows = [cols.map((c) => q(c[1])).join(",")].concat((data.plan.items || []).map((it, i) => cols.map((c) => q(c[0] === "no" ? i + 1 : it[c[0]])).join(",")));
  const f = path.join(data.dir, "제작리스트.csv");
  try { fs.writeFileSync(f, "\ufeff" + rows.join("\r\n"), "utf8"); }
  catch (e) {
    if (e.code === "EBUSY" || e.code === "EPERM") throw new Error("엑셀에서 제작리스트.csv가 열려 있습니다. 엑셀을 닫고 다시 눌러 주세요.");
    throw e;
  }
  return f;
});

// ---------- artwork (local, no AI, no cost) ----------
// The browser does the pixel work (crop, split, shrink) and uploads the results; these handlers file them.

// What the writer AI should look at, in order: source artworks, approved concept, a few references
handle("look:entries", ({ id, withConcept }) => {
  const ws = workspace();
  const arts = ws.artworkFiles(id);
  const entries = arts.map((f, i) => ({ url: fileUrl(f), label: "Source artwork " + (i + 1) + " (" + path.basename(f) + ")" }));
  if (withConcept) {
    const ref = ws.generationRefs(id, "cut").find((r) => r.group === "확정 시안");
    if (ref) entries.push({ url: ref.url, label: "Approved key visual" });
  }
  for (const r of ws.generationRefs(id, "concept").filter((r) => r.group !== "원본 artwork").slice(0, 3)) entries.push({ url: r.url, label: "Reference (" + r.group + ")" });
  return { entries, artworks: arts.map((f) => path.basename(f)) };
});

// Cut image = a part of the source artwork (file: the uploaded crop)
handle("cut:fromArtwork", ({ id, cutId, artwork, rect, width, file }) => {
  const ws = workspace();
  const src = ws.artworkPath(id, artwork);
  const data = ws.readProject(id);
  const cut = findCut(data.board, cutId);
  cut.image = path.basename(ws.putFile(id, "board", "cut_" + cutId + ".png", uploaded(file)));
  cut.imageTool = "artwork에서 잘라옴";
  cut.artRegion = { artwork: path.basename(src), from: rect.x / width, to: (rect.x + rect.width) / width, rect };
  ws.saveBoard(id, data.board);
  return true;
});

// One new cut per uploaded slice, appended to the section
handle("board:splitArtwork", ({ id, sectionIndex, artwork, width, seconds, slices }) => {
  const ws = workspace();
  const src = ws.artworkPath(id, artwork);
  const data = ws.readProject(id);
  const sec = data.board.sections[sectionIndex || 0];
  if (!sec) throw new Error("섹션을 찾을 수 없습니다");
  const start = sec.cuts.length;
  slices.forEach((sl, i) => {
    const cid = newId();
    const file = ws.putFile(id, "board", "cut_" + cid + ".png", uploaded(sl.file));
    sec.cuts.push({
      id: cid, title: start + i + 1 + ". artwork " + (i + 1) + "/" + slices.length, seconds: Number(seconds) || 5,
      description: "", camera: "", prompt: "", videoPrompt: "", image: path.basename(file), video: "",
      imageTool: "artwork에서 잘라옴", artRegion: { artwork: path.basename(src), from: sl.rect.x / width, to: (sl.rect.x + sl.rect.width) / width, rect: sl.rect },
    });
  });
  ws.saveBoard(id, data.board);
  return slices.length;
});

// Use an artwork as-is as a concept (key visual)
handle("concept:fromArtwork", ({ id, artwork }) => {
  const ws = workspace();
  const src = ws.artworkPath(id, artwork);
  const data = ws.readProject(id);
  const cid = newId();
  const file = ws.putFile(id, "concept", "시안_" + cid + path.extname(src).toLowerCase(), src);
  data.concepts.push({ id: cid, title: "원본 artwork · " + path.basename(src, path.extname(src)), prompt: "", file: path.basename(file), selected: false, tool: "원본 artwork" });
  ws.saveConcepts(id, data.concepts);
  return cid;
});

// ---------- generation ----------
// The UI only calls these after the user has confirmed the tool, the count and the billing note in a dialog.
function generator(tool, kind) {
  const keys = settings.getKeys();
  const p = providers.get(tool);
  if (!p.supports[kind]) throw new Error(p.videoNote || p.label + "는 " + (kind === "video" ? "영상" : "이미지") + " 생성을 지원하지 않습니다.");
  if (!p.hasKey(keys)) throw new Error(p.label + " API 키가 설정되지 않았습니다. 설정 화면에서 키를 넣어 주세요.");
  return { p, keys };
}

// Reference images a generation would attach, in priority order, for the approval dialog
handle("gen:refs", ({ id, kind }) => workspace().generationRefs(id, kind === "cut" ? "cut" : "concept"));

handle("gen:image", async ({ id, kind, targetId, tool, prompt, refs: picked, approved }) => {
  if (!approved) throw new Error("생성 승인이 확인되지 않았습니다.");
  if (!prompt || !prompt.trim()) throw new Error("프롬프트가 비어 있습니다.");
  const ws = workspace();
  const { p, keys } = generator(tool, "image");
  const data = ws.readProject(id);
  // only the references the user left checked in the approval dialog, and only files inside the workspace
  // the browser has already shrunk the checked references and uploaded them
  const refs = (picked || []).map(uploaded);
  progress(p.label + "에서 이미지를 생성하는 중입니다.");
  const out = await p.image(keys, { prompt, ratio: data.project.ratio || "16:9", refs, projectId: id }, progress);
  if (kind === "concept") {
    const c = data.concepts.find((x) => x.id === targetId);
    if (!c) throw new Error("시안을 찾을 수 없습니다");
    c.file = path.basename(ws.putFile(id, "concept", "시안_" + targetId + out.ext, out.buffer));
    c.tool = p.label; c.prompt = prompt;
    ws.saveConcepts(id, data.concepts);
  } else {
    const cut = findCut(data.board, targetId);
    cut.image = path.basename(ws.putFile(id, "board", "cut_" + targetId + out.ext, out.buffer));
    cut.imageTool = p.label; cut.prompt = prompt;
    ws.saveBoard(id, data.board);
  }
  return true;
});

handle("gen:video", async ({ id, cutId, tool, prompt, seconds, approved }) => {
  if (!approved) throw new Error("생성 승인이 확인되지 않았습니다.");
  const ws = workspace();
  const { p, keys } = generator(tool, "video");
  const data = ws.readProject(id);
  const cut = findCut(data.board, cutId);
  if (!cut.imageInfo) throw new Error("이 컷에는 이미지가 없습니다. 먼저 컷 이미지를 만들거나 추가하세요.");
  progress(p.label + "에서 영상을 생성하는 중입니다. 몇 분 걸릴 수 있습니다.");
  const out = await p.video(keys, { prompt: prompt || cut.videoPrompt || cut.camera || "slow cinematic camera move", seconds: seconds || cut.seconds, ratio: data.project.ratio || "16:9", startImage: cut.imageInfo.path, projectId: id }, progress);
  cut.video = path.basename(ws.putFile(id, "video", "cut_" + cutId + out.ext, out.buffer));
  cut.videoTool = p.label; if (prompt) cut.videoPrompt = prompt;
  ws.saveBoard(id, data.board);
  return true;
});

// ---------- PPT ----------
handle("ppt:export", async ({ id, template }) => {
  const ws = workspace();
  const data = ws.readProject(id);
  const name = template || data.board.template || ws.listTemplates()[0];
  if (!name) throw new Error("PPT 양식이 없습니다. 프리셋의 PPT 양식 폴더에 양식을 넣어 주세요.");
  const dataPath = ws.saveBoard(id, data.board);
  progress("PowerPoint로 스토리보드 PPT를 만드는 중입니다.");
  return exportPpt({ toolsDir: path.join(resourcesDir(), "tools"), dataPath, templatePath: ws.templatePath(name), outPath: ws.nextPptPath(id) });
});


// ---------- 생성 탭: Google Flow 자동 생성 ----------
require("./genflow")({ handle, workspace, progress, settings, invoke: (ch, a) => invoke(ch, a) });
require("./teamclient")({ handle, progress });
const invoke = async (ch, a) => { const f = handlers.get(ch); if (!f) throw new Error("없는 기능: " + ch); return f(a || {}); };
require("./stage3d")({ handle, workspace, progress, invoke });
require("./cad")({ handle, workspace, progress, invoke });
require("./director")({ handle, workspace, progress, invoke, settings });
require("./storage")({ handle, workspace, invoke, progress });
global.HF_TRENDS = require("./trends")({ handle, invoke, progress });
global.HF_CAPS = require("./toolcaps")({ handle, invoke, progress });
require("./workchat")({ handle, invoke, progress, workspace });
require("./share")({ handle, workspace, progress });
require("./collab")({ handle, progress, workspace, settings, platform });
require("./edit")({ handle, workspace, progress, invoke, settings });
require("./feedback")({ handle, progress });
require("./matebot")({ handle, invoke }); // 하이퍼 메이트 챗봇
require("./license")({ handle });
// 데스크톱 앱 창 조작: 다른 앱(hyperflow ↔ hypermate) 열기 · 작게 보기 · 항상 위
handle("app:win", ({ cmd }) => new Promise((ok, bad) => {
  if (!process.listenerCount("hs-win")) return bad(new Error("이 기능은 PC 앱에서만 쓸 수 있어요."));
  process.emit("hs-win", String(cmd || ""), (err, res) => (err ? bad(new Error(err)) : ok(res || {})));
}));
handle("suggest:notify", ({ title, body, project, tab }) => { try { process.emit("hs-notify", { title: String(title || "하이퍼 플로우 · 제안").slice(0, 80), body: String(body || "").slice(0, 200), tag: "suggest", kind: "suggest", project: project ? String(project) : undefined, tab: tab ? String(tab) : undefined }); } catch {} return true; });

// ---------- http ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

// only this PC's browser, pointed at this port, may talk to the server
function sameOrigin(req) {
  const host = req.headers.host || "";
  if (host !== "localhost:" + PORT && host !== HOST + ":" + PORT) return false;
  const origin = req.headers.origin;
  return !origin || origin === "http://localhost:" + PORT || origin === "http://" + HOST + ":" + PORT;
}

function sendFile(req, res, file, cache) {
  const stat = fs.statSync(file);
  const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range) {
    // videos seek with byte ranges
    const start = range[1] ? Number(range[1]) : 0, end = range[2] ? Number(range[2]) : stat.size - 1;
    res.writeHead(206, { "Content-Type": type, "Content-Range": "bytes " + start + "-" + end + "/" + stat.size, "Accept-Ranges": "bytes", "Content-Length": end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Accept-Ranges": "bytes", "Cache-Control": cache ? "max-age=31536000" : "no-store" });
  fs.createReadStream(file).pipe(res);
}

const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(obj)); };

function readBody(req, limit) {
  return new Promise((ok, bad) => {
    const parts = []; let size = 0;
    req.on("data", (d) => { size += d.length; if (size > limit) { bad(new Error("파일이 너무 큽니다")); req.destroy(); } else parts.push(d); });
    req.on("end", () => ok(Buffer.concat(parts)));
    req.on("error", bad);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (!sameOrigin(req)) return json(res, 403, { ok: false, error: "forbidden" });
    const u = new URL(req.url, "http://localhost");

    // 하이퍼 메이트: AD 지시·보고는 같은 PC의 하이퍼 플로우(4170)와 같은 대화를 쓴다
    if (process.env.HF_APP === "factory" && req.method === "POST" && (/^\/api\/(work|ad):/.test(u.pathname) || ["/api/projects:list", "/upload"].includes(u.pathname))) {
      const FLOW_PORT = Number(process.env.HS_FLOW_PORT) || 4170;
      const body = await readBody(req, 512 * 1024 * 1024);
      return new Promise((done) => {
        const pr = http.request({ host: "127.0.0.1", port: FLOW_PORT, path: u.pathname + u.search, method: "POST", headers: { "content-type": req.headers["content-type"] || "application/json", "content-length": body.length, origin: "http://localhost:" + FLOW_PORT, host: "localhost:" + FLOW_PORT } }, (r) => {
          res.writeHead(r.statusCode, { "content-type": r.headers["content-type"] || "application/json" }); r.pipe(res); r.on("end", done);
        });
        pr.on("error", () => { json(res, 200, { ok: false, error: "하이퍼 플로우가 꺼져 있어요. 하이퍼 플로우를 켜면 여기서도 같은 대화로 지시할 수 있어요." }); done(); });
        pr.end(body);
      });
    }
    if (req.method === "POST" && u.pathname.startsWith("/api/")) {
      const channel = decodeURIComponent(u.pathname.slice(5));
      const fn = handlers.get(channel);
      if (!fn) return json(res, 404, { ok: false, error: "알 수 없는 요청: " + channel });
      const body = await readBody(req, 64 * 1024 * 1024);
      try { return json(res, 200, { ok: true, data: (await fn(body.length ? JSON.parse(body.toString("utf8")) : {})) ?? null }); }
      catch (err) { return json(res, 200, { ok: false, error: err && err.message ? err.message : String(err) }); }
    }

    // raw file upload: body is the file, ?name= its original name; returns the saved path
    if (req.method === "POST" && u.pathname === "/upload") {
      const name = path.basename(u.searchParams.get("name") || "file").replace(/[\\/:*?"<>|]/g, "_");
      // 용량 제한 없이: 메모리에 모으지 않고 바로 파일로 흘려 쓴다
      const dir = path.join(UPLOADS, Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, name);
      await new Promise((ok, bad) => { const ws2 = fs.createWriteStream(dest); req.pipe(ws2); ws2.on("finish", ok); ws2.on("error", bad); req.on("error", bad); });
      return json(res, 200, { ok: true, data: dest });
    }

    if (req.method === "GET" && u.pathname === "/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      res.write(": hi\n\n");
      listeners.add(res);
      req.on("close", () => listeners.delete(res));
      return;
    }

    // 기획서 페이퍼 미리보기 (앱 화면의 보안 규칙과 따로 — 페이퍼 안의 스타일이 그대로 보이게)
    if (req.method === "GET" && u.pathname === "/paper") {
      const fn = handlers.get("plan2:paper"); if (!fn) { res.writeHead(404); return res.end(); }
      try { const r = await fn({ id: u.searchParams.get("id"), orient: u.searchParams.get("o") || "landscape", company: u.searchParams.get("c") || "", fontUrl: "/fonts/PretendardVariable.woff2", editable: u.searchParams.get("e") === "1" }); res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); return res.end(r.html.replace("</body>", '<script>(function(){function fit(){var p=document.querySelector(".pg");if(!p)return;document.body.style.zoom=1;var w=p.getBoundingClientRect().width+40;document.body.style.zoom=Math.min(1,innerWidth/w);}addEventListener("resize",fit);fit();})()</script></body>')); }
      catch (e) { res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }); return res.end(String(e.message || e)); }
    }
    // images and videos from the workspace (or just-uploaded files)
    if (req.method === "GET" && u.pathname === "/file") {
      let p = path.resolve(u.searchParams.get("p") || "");
      // 포스트 프로덕션에 연결한 영상 폴더는 그 폴더 안 파일만 보여 준다
      const extra = [...(global.HF_EXTRA_ROOTS || [])].some((r) => p.startsWith(path.resolve(r) + path.sep));
      if (!p.startsWith(UPLOADS + path.sep) && !extra) p = workspace().inside(p);
      if (!fs.existsSync(p) || !fs.statSync(p).isFile()) { res.writeHead(404); return res.end(); }
      return sendFile(req, res, p, true);
    }

    if (req.method === "GET") {
      const rel = u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname.slice(1));
      if (rel === "hf-version.js") {
        // 화면 보안 규칙상 버전은 따로 된 파일로 알려 준다
        const buf = Buffer.from("window.HF_VERSION=" + JSON.stringify(APP_VERSION) + ";", "utf8");
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Content-Length": buf.length, "Cache-Control": "no-store" });
        return res.end(buf);
      }
      const p = path.resolve(RENDERER, rel);
      if (!p.startsWith(RENDERER + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) { res.writeHead(404); return res.end("not found"); }
      if (rel === "index.html") {
        // 화면 파일마다 버전 꼬리표를 붙여, 새 버전을 깔면 예전 화면이 절대 다시 쓰이지 않게 한다
        const v = encodeURIComponent(APP_VERSION || String(Date.now()));
        const html = fs.readFileSync(p, "utf8")
          .replace(/(src|href)="([^"?:]+\.(?:js|css|mjs))"/g, (m, a, f) => a + '="' + f + "?v=" + v + '"')
          .replace("</head>", '<script src="hf-version.js?v=' + v + '"></script></head>');
        const buf = Buffer.from(html, "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": buf.length, "Cache-Control": "no-store" });
        return res.end(buf);
      }
      return sendFile(req, res, p, false);
    }
    res.writeHead(405); res.end();
  } catch (err) {
    try { json(res, 500, { ok: false, error: err.message }); } catch {}
  }
});

const openBrowser = () => {
  const url = "http://localhost:" + PORT;
  if (process.env.HS_NO_BROWSER) return;
  platform.openUrl(url);
  console.log("화면 주소: " + url);
};

server.on("error", (err) => {
  if (err.code === "EADDRINUSE" && process.env.HS_EMBEDDED) {
    // inside the installed app: the app window decides what to do
    process.emit("hs-port-busy");
    return;
  }
  if (err.code === "EADDRINUSE") {
    // already running: just show it
    console.log("하이퍼 플로우가 이미 실행 중입니다. 브라우저 창을 엽니다.");
    openBrowser();
    setTimeout(() => process.exit(0), 500);
  } else {
    console.error(err);
    process.exit(1);
  }
});

server.requestTimeout = 0;
server.headersTimeout = 0;
server.listen(PORT, HOST, () => {
  process.emit("hs-listening", PORT);
  console.log("하이퍼 플로우 실행 중. 이 검은 창을 닫으면 프로그램이 꺼집니다.");
  console.log("작업 폴더: " + (settings.publicView().workspace || "(설정에서 정하세요)"));
  openBrowser();
});
