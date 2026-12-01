const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const settings = require("./settings");
const { Workspace } = require("./workspace");
const providers = require("./providers");
const brain = require("./brain");
const { exportPpt } = require("./ppt");
const images = require("./images");
const { newId } = require("./workspace");

let win = null;

// resources/ in development, <install dir>/resources/ once packaged
const resourcesDir = () => (app.isPackaged ? process.resourcesPath : path.join(__dirname, "..", "resources"));

function workspace() {
  const s = settings.publicView();
  if (!s.workspace) throw new Error("작업 폴더가 정해지지 않았습니다. 설정에서 작업 폴더를 선택하세요.");
  if (!fs.existsSync(s.workspace)) throw new Error("작업 폴더를 찾을 수 없습니다: " + s.workspace);
  return new Workspace(s.workspace);
}

const progress = (msg) => { if (win && !win.isDestroyed()) win.webContents.send("progress", msg); };

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1100, minHeight: 700, backgroundColor: "#16171a", title: "HyperStudio",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  // Links never open inside the app window
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

// Every handler returns {ok, data} or {ok:false, error} so the UI can show a plain message
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, payload) => {
    try {
      return { ok: true, data: await fn(payload || {}) };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
}

// ---------- settings ----------
handle("settings:get", () => settings.publicView());
handle("settings:update", (patch) => settings.update(patch));
handle("settings:setKey", ({ name, value }) => settings.setKey(name, value));
handle("settings:test", async ({ tool }) => {
  const keys = settings.getKeys();
  const p = providers.get(tool);
  if (!p.hasKey(keys)) throw new Error("키가 입력되지 않았습니다.");
  return p.test(keys);
});
handle("settings:chooseWorkspace", async () => {
  const r = await dialog.showOpenDialog(win, { title: "작업 폴더 선택", properties: ["openDirectory", "createDirectory"] });
  if (r.canceled || !r.filePaths[0]) return settings.publicView();
  const ws = new Workspace(r.filePaths[0]);
  ws.ensure(path.join(resourcesDir(), "starter"));
  return settings.update({ workspace: r.filePaths[0] });
});
handle("tools:list", () => providers.describe(settings.getKeys()));

// ---------- dialogs / shell ----------
handle("dialog:pickImages", async () => {
  const r = await dialog.showOpenDialog(win, { properties: ["openFile", "multiSelections"], filters: [{ name: "이미지", extensions: ["png", "jpg", "jpeg", "webp"] }] });
  return r.canceled ? [] : r.filePaths;
});
handle("dialog:pickVideo", async () => {
  const r = await dialog.showOpenDialog(win, { properties: ["openFile"], filters: [{ name: "영상", extensions: ["mp4", "mov", "webm"] }] });
  return r.canceled ? "" : r.filePaths[0];
});
handle("shell:open", ({ target }) => shell.openPath(workspace().inside(target)));
handle("shell:show", ({ target }) => shell.showItemInFolder(workspace().inside(target)));

// ---------- presets ----------
handle("presets:get", () => {
  const ws = workspace();
  return { genres: ws.listGenres(), styles: ws.listStyles(), templates: ws.listTemplates() };
});
handle("genre:save", ({ name, text }) => workspace().saveGenre(name, text));
handle("style:save", ({ name, text }) => workspace().saveStyle(name, text));
handle("style:addRefs", ({ name, files }) => workspace().addStyleRefs(name, files));
handle("file:remove", ({ target }) => workspace().removeFile(target));

// ---------- projects ----------
handle("projects:list", () => workspace().listProjects());
handle("project:create", ({ data }) => workspace().createProject(data));
handle("project:read", ({ id }) => workspace().readProject(id));
handle("project:save", ({ id, project }) => workspace().saveProject(id, project));
handle("project:addRefs", ({ id, files }) => workspace().addProjectRefs(id, files));
handle("project:addArtworks", ({ id, files }) => workspace().addArtworks(id, files));
handle("concepts:save", ({ id, concepts }) => workspace().saveConcepts(id, concepts));
handle("board:save", ({ id, board }) => workspace().saveBoard(id, board));

handle("concept:import", ({ id, conceptId, file }) => {
  const ws = workspace();
  const data = ws.readProject(id);
  const c = data.concepts.find((x) => x.id === conceptId);
  if (!c) throw new Error("시안을 찾을 수 없습니다");
  c.file = path.basename(ws.putFile(id, "concept", "시안_" + conceptId + path.extname(file).toLowerCase(), file));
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
  cut.image = path.basename(ws.putFile(id, "board", "cut_" + cutId + path.extname(file).toLowerCase(), file));
  ws.saveBoard(id, data.board);
});
handle("cut:importVideo", ({ id, cutId, file }) => {
  const ws = workspace();
  const data = ws.readProject(id);
  const cut = findCut(data.board, cutId);
  cut.video = path.basename(ws.putFile(id, "video", "cut_" + cutId + path.extname(file).toLowerCase(), file));
  ws.saveBoard(id, data.board);
});

// ---------- writer (text only, never generates images or video) ----------
// What the writer gets to look at: the source artworks first, then the approved concept, then a few references.
function writerLook(ws, id, withConcept) {
  const arts = ws.artworkFiles(id);
  const entries = arts.map((f, i) => ({ path: f, label: "Source artwork " + (i + 1) + " (" + path.basename(f) + ")" }));
  if (withConcept) {
    const ref = ws.generationRefs(id, "cut").find((r) => r.group === "확정 시안");
    if (ref) entries.push({ path: ref.path, label: "Approved key visual" });
  }
  const others = ws.generationRefs(id, "concept").filter((r) => r.group !== "원본 아트워크").slice(0, 3);
  for (const r of others) entries.push({ path: r.path, label: "Reference (" + r.group + ")" });
  const look = images.forWriter(entries, 10);
  look.artworks = arts.map((f) => path.basename(f));
  return look;
}

handle("brain:concepts", async ({ id }) => {
  const ws = workspace();
  const keys = settings.getKeys();
  const writer = providers.writer(keys, settings.publicView().textTool);
  progress(writer.label + "로 시안 방향을 작성하는 중입니다.");
  return brain.concepts(writer, keys, ws.presetTexts(id), writerLook(ws, id, false));
});
handle("brain:cuts", async ({ id, sectionIndex }) => {
  const ws = workspace();
  const keys = settings.getKeys();
  const writer = providers.writer(keys, settings.publicView().textTool);
  const data = ws.readProject(id);
  const section = data.board.sections[sectionIndex || 0];
  if (!section) throw new Error("섹션을 찾을 수 없습니다");
  const chosen = data.concepts.find((c) => c.selected);
  progress(writer.label + "로 컷 구성을 작성하는 중입니다.");
  return brain.cuts(writer, keys, ws.presetTexts(id), section, chosen ? chosen.prompt : "", writerLook(ws, id, true));
});

// ---------- artwork (local, no AI, no cost) ----------
handle("artwork:size", ({ id, artwork }) => images.size(workspace().artworkPath(id, artwork)));

// Cut image = a part of the source artwork
handle("cut:fromArtwork", ({ id, cutId, artwork, rect }) => {
  const ws = workspace();
  const src = ws.artworkPath(id, artwork);
  const data = ws.readProject(id);
  const cut = findCut(data.board, cutId);
  cut.image = path.basename(ws.putFile(id, "board", "cut_" + cutId + ".png", images.crop(src, rect)));
  cut.imageTool = "아트워크에서 잘라옴";
  const W = images.size(src).width;
  cut.artRegion = { artwork: path.basename(src), from: rect.x / W, to: (rect.x + rect.width) / W, rect };
  ws.saveBoard(id, data.board);
  return true;
});

// Split one artwork into equal slices, one new cut per slice, appended to the section
handle("board:splitArtwork", ({ id, sectionIndex, artwork, count, seconds }) => {
  const ws = workspace();
  const src = ws.artworkPath(id, artwork);
  const data = ws.readProject(id);
  const sec = data.board.sections[sectionIndex || 0];
  if (!sec) throw new Error("섹션을 찾을 수 없습니다");
  const slices = images.split(src, count);
  const W = images.size(src).width;
  const start = sec.cuts.length;
  slices.forEach((sl, i) => {
    const cid = newId();
    const file = ws.putFile(id, "board", "cut_" + cid + ".png", sl.buffer);
    sec.cuts.push({
      id: cid, title: start + i + 1 + ". 아트워크 " + (i + 1) + "/" + slices.length, seconds: Number(seconds) || 5,
      description: "", camera: "", prompt: "", videoPrompt: "", image: path.basename(file), video: "",
      imageTool: "아트워크에서 잘라옴", artRegion: { artwork: path.basename(src), from: sl.rect.x / W, to: (sl.rect.x + sl.rect.width) / W, rect: sl.rect },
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
  data.concepts.push({ id: cid, title: "원본 아트워크 · " + path.basename(src, path.extname(src)), prompt: "", file: path.basename(file), selected: false, tool: "원본 아트워크" });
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
  const cutRegion = kind === "cut" ? findCut(data.board, targetId).artRegion : null;
  const refs = (picked || []).map((f) => ws.inside(f)).filter((f) => fs.existsSync(f)).map((f) => {
    const region = cutRegion && cutRegion.artwork === path.basename(f) ? cutRegion : null;
    try { return images.forTool(f, region); } catch { return f; }
  });
  progress(p.label + "에서 이미지를 생성하는 중입니다.");
  const out = await p.image(keys, { prompt, ratio: data.project.ratio || "16:9", refs }, progress);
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
  const out = await p.video(keys, { prompt: prompt || cut.videoPrompt || cut.camera || "slow cinematic camera move", seconds: seconds || cut.seconds, ratio: data.project.ratio || "16:9", startImage: cut.imageInfo.path }, progress);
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

app.whenReady().then(() => {
  createWindow();
  if (process.env.HS_SMOKE) win.webContents.once("did-finish-load", () => require("./smoke")(win, app));
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
