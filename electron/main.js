// HyperStudio desktop app: runs the same local server inside the app and shows it in its own window.
const { app, BrowserWindow, shell, dialog, Menu, Tray, nativeImage, session } = require("electron");
const path = require("path");
require("../src/nowin");
const http = require("http");

// 같은 코드로 두 앱을 만든다: HYPER FLOW(작업) / HYPER MATE(팀 스튜디오). 설치 파일을 만들 때 package.json 의 hfApp 으로 정한다.
let PKG = {}; try { PKG = require("../package.json"); } catch {}
// 이제 한 앱으로 설치하고, HyperMate 바로가기는 같은 실행 파일을 --factory 로 연다
const FACTORY = !process.argv.includes("--flow") && (process.env.HF_APP === "factory" || PKG.hfApp === "factory" || process.argv.includes("--factory")); // --flow: 메이트 설치본에서 플로우 화면을 열 때
const APP_NAME = FACTORY ? "하이퍼 메이트" : "하이퍼 플로우";
if (FACTORY) { process.env.HF_APP = "factory"; process.env.HF_DATA = "HyperFactory"; if (!process.env.HS_PORT) process.env.HS_PORT = "4171"; }
process.env.HS_NO_BROWSER = "1";
process.env.HS_EMBEDDED = "1";
process.env.HS_RESOURCES = app.isPackaged ? path.join(process.resourcesPath, "resources") : path.join(__dirname, "..", "resources");

try { app.setPath("userData", path.join(app.getPath("appData"), FACTORY ? "HyperFactory" : "HyperStudio")); } catch {}
// HYPER MATE 처음 실행: 같은 PC의 하이퍼 플로우에서 팀 연결(서버 주소·내 캐릭터)을 이어받는다 (팀 서버 역할은 넘기지 않음)
if (FACTORY) {
  try {
    const fs = require("fs"), dst = app.getPath("userData"), src = path.join(app.getPath("appData"), "HyperStudio");
    fs.mkdirSync(dst, { recursive: true });
    if (!fs.existsSync(path.join(dst, "team.json")) && fs.existsSync(path.join(src, "team.json"))) {
      const t = JSON.parse(fs.readFileSync(path.join(src, "team.json"), "utf8")); t.hubEnabled = false;
      fs.writeFileSync(path.join(dst, "team.json"), JSON.stringify(t, null, 2));
    }
    for (const f of ["fun.json"]) if (!fs.existsSync(path.join(dst, f)) && fs.existsSync(path.join(src, f))) fs.copyFileSync(path.join(src, f), path.join(dst, f));
  } catch {}
}
let win = null, tray = null, hubOn = false, quitting = false;
app.setAppUserModelId && app.setAppUserModelId(FACTORY ? "kr.hyperstage.hyperfactory" : "kr.hyperstage.hyperstudio");
// 이 PC가 팀 서버면: 창을 닫아도 트레이에서 계속 돌고, 컴퓨터를 켜면 자동으로 시작
process.on("hs-hub", (on) => {
  hubOn = !!on;
  try { app.setLoginItemSettings({ openAtLogin: hubOn, openAsHidden: true, args: hubOn ? ["--hidden"] : [] }); } catch {}
  if (hubOn && !tray && FACTORY) ensureTray();
  if (hubOn && !tray && !FACTORY) {
    try {
      const icon = nativeImage.createFromPath(path.join(__dirname, "..", "build", FACTORY ? "factory.png" : "icon.png")).resize({ width: 16, height: 16 });
      tray = new Tray(icon);
      tray.setToolTip(APP_NAME + " · 팀 서버 실행 중");
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: APP_NAME + " 열기", click: showWin },
        { type: "separator" },
        { label: "종료 (팀 서버도 꺼짐)", click: () => { quitting = true; app.quit(); } },
      ]));
      tray.on("click", showWin);
    } catch {}
  }
  if (!hubOn && tray && !FACTORY) { tray.destroy(); tray = null; }
});
const { Notification } = require("electron");
process.on("hs-notify", (n) => {
  try {
    try { if (global.HF_ENRICH) global.HF_ENRICH(n); } catch {}
    if (win && win.isVisible() && !win.isMinimized() && win.isFocused()) return; // 앱을 보고 있으면 앱 안의 캐릭터 알림만
    if (!Notification.isSupported()) return;
    const nt = new Notification({ title: n.title || APP_NAME, body: n.body || "", icon: path.join(__dirname, "..", "build", FACTORY ? "factory.png" : "icon.png"), silent: false });
    // 누르면 앱을 열고 그 프로젝트의 확인할 화면으로 바로 간다
    nt.on("click", () => { showWin(); if (n.project && win) { const go = JSON.stringify({ project: n.project, tab: n.tab || "home", nid: n.nid || "" }); setTimeout(() => { try { win.webContents.executeJavaScript("window.hfNotifyGo && window.hfNotifyGo(" + go + ")"); } catch {} }, 300); } });
    nt.show();
    if (win && process.platform === "win32") win.flashFrame(true);
  } catch {}
});
function showWin() { closeMini(); if (!win) createWindow(); else { try { win.flashFrame(false); } catch {} win.show(); if (win.isMinimized()) win.restore(); win.focus(); } }
// ---- 트레이 · 작게 보기 · 항상 위 · 다른 앱 열기 ----
let hinted = false;
function trayHint() {
  if (hinted || process.platform !== "win32") return; hinted = true;
  try { if (tray && tray.displayBalloon) tray.displayBalloon({ title: "hypermate", content: "창을 닫아도 화면 구석의 메이트 위젯과 트레이에서 계속 실행돼요. 위젯을 누르면 다시 열려요." }); } catch {}
}
function trayMenu() {
  return Menu.buildFromTemplate([
    { label: "hypermate 열기", click: showWin },
    { label: "위젯으로 보기", click: openMini },
    { label: "항상 위에 두기", type: "checkbox", checked: !!(win && win.isAlwaysOnTop()), click: (m) => setOnTop(m.checked) },
    { type: "separator" },
    { label: "hyperflow 열기", click: () => openOther().catch((e) => dialog.showErrorBox("hyperflow를 열지 못했어요", e.message)) },
    { type: "separator" },
    { label: hubOn ? "종료 (팀 서버도 꺼짐)" : "종료", click: () => { quitting = true; app.quit(); } },
  ]);
}
function ensureTray() {
  if (tray) { try { tray.setContextMenu(trayMenu()); } catch {} return; }
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, "..", "build", FACTORY ? "factory.png" : "icon.png")).resize({ width: 16, height: 16 });
    tray = new Tray(icon); tray.setToolTip(FACTORY ? "hypermate" : APP_NAME);
    tray.setContextMenu(trayMenu()); tray.on("click", showWin);
  } catch {}
}
function setOnTop(on) { if (win) win.setAlwaysOnTop(!!on); saveWinPrefs({ onTop: !!on }); if (tray && FACTORY) tray.setContextMenu(trayMenu()); return !!on; }
// ---- 하이퍼 메이트 위젯: 창을 닫으면 화면 구석에 캐릭터 캡슐로 남는다 (유튜브 뮤직 미니 플레이어처럼) ----
let mini = null; const WG = { cap: { w: 364, h: 120 }, mini: { w: 404, h: 580 } };
function closeMini() { if (mini) { try { mini.destroy(); } catch {} mini = null; } }
function wgSize(kind) {
  if (!mini) return;
  const b = mini.getBounds(), z = WG[kind] || WG.cap;
  const { screen } = require("electron"); const wa = screen.getDisplayMatching(b).workArea;
  // 오른쪽 아래 모서리를 기준으로 커지고 작아진다
  let x = b.x + b.width - z.w, y = b.y + b.height - z.h;
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - z.w)); y = Math.max(wa.y, Math.min(y, wa.y + wa.height - z.h));
  mini.setBounds({ x, y, width: z.w, height: z.h });
}
function openMini() {
  if (!FACTORY) { if (win) win.minimize(); return; }
  if (mini) { mini.showInactive(); if (win) win.hide(); return; }
  const { screen } = require("electron"); const wa = screen.getPrimaryDisplay().workArea;
  const pr = winPrefs(), z = WG.cap;
  let x = wa.x + wa.width - z.w - 12, y = wa.y + wa.height - z.h - 12;
  if (pr.widget && screen.getAllDisplays().some((d) => { const a = d.workArea; return pr.widget.x >= a.x && pr.widget.x < a.x + a.width && pr.widget.y >= a.y && pr.widget.y < a.y + a.height; })) { x = pr.widget.x + pr.widget.width - z.w; y = pr.widget.y + pr.widget.height - z.h; }
  mini = new BrowserWindow({ width: z.w, height: z.h, x, y, frame: false, transparent: true, backgroundColor: "#00000000", resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, show: false, hasShadow: false, title: "HyperMate",
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  try { mini.setAlwaysOnTop(true, "floating"); } catch {}
  mini.loadURL(START + "&widget=1");
  mini.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url) && !url.startsWith(URL)) shell.openExternal(url); return { action: "deny" }; });
  mini.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(URL)) e.preventDefault(); });
  const keep = () => { try { if (mini) saveWinPrefs({ widget: mini.getBounds() }); } catch {} };
  mini.on("moved", keep);
  mini.on("closed", () => { mini = null; });
  mini.once("ready-to-show", () => mini.showInactive());
  if (win) win.hide();
}
// 다른 앱(hyperflow ↔ hypermate) 찾기: 이 앱이 있는 폴더 → 설치 폴더 → 예전에 고른 위치 → 직접 고르기
async function openOther() {
  const cp = require("child_process");
  // 1) 따로 설치된 다른 앱을 먼저 찾는다 (하이퍼 플로우 ↔ 하이퍼 메이트는 별개 설치)
  const other = FACTORY ? "HyperFlow" : "HyperMate";
  if (process.platform === "darwin") {
    for (const p of ["/Applications/" + other + ".app", path.join(require("os").homedir(), "Applications", other + ".app")]) {
      if (fsx.existsSync(p)) { const r = cp.spawnSync("open", ["-a", p]); if (r.status === 0) return { ok: true, app: p }; }
    }
  } else if (process.platform === "win32") {
    const env = process.env, cand = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs")].filter(Boolean).map((d) => path.join(d, other, other + ".exe"));
    cand.push(path.join(path.dirname(path.dirname(process.execPath)), other, other + ".exe"));
    const exe = cand.find((f) => fsx.existsSync(f));
    if (exe) { cp.spawn(exe, [], { detached: true, stdio: "ignore", cwd: path.dirname(exe) }).unref(); return { ok: true, exe }; }
  }
  // 2) 없으면 같은 프로그램을 다른 앱 모드로 연다
  const args = FACTORY ? ["--flow"] : ["--factory"];
  if (process.platform === "darwin") {
    const appPath = process.execPath.replace(/\/Contents\/MacOS\/.*$/, "");
    const r = cp.spawnSync("open", ["-n", "-a", appPath, "--args"].concat(args)); if (r.status === 0) return { ok: true };
    throw new Error("앱을 열지 못했어요.");
  }
  // 같은 실행 파일을 (HyperMate면 --factory 로) 한 번 더 연다 — 설치 파일 하나로 두 앱
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  cp.spawn(exe, args, { detached: true, stdio: "ignore", cwd: path.dirname(exe) }).unref();
  return { ok: true, exe };
}
process.on("hs-clear-cache", (done) => {
  try { require("electron").session.defaultSession.clearCache().then(() => done && done(), () => done && done()); } catch { if (done) done(); }
});
process.on("hs-win", (cmd, done) => {
  const fin = (p) => Promise.resolve(p).then((r) => done(null, r), (e) => done(e.message || String(e)));
  if (cmd === "other") return fin(openOther());
  if (cmd === "mini") { openMini(); return done(null, { ok: true }); }
  if (cmd === "wgCap" || cmd === "wgMini") { wgSize(cmd === "wgMini" ? "mini" : "cap"); if (mini && cmd === "wgMini") mini.focus(); return done(null, { ok: true }); }
  if (cmd === "wgOpen") { showWin(); return done(null, { ok: true }); }
  if (cmd === "wgDragStart" || cmd === "wgDragEnd") {
    const { screen } = require("electron");
    if (global.__hfWDrag) { clearInterval(global.__hfWDrag); global.__hfWDrag = null; try { if (mini) saveWinPrefs({ widget: mini.getBounds() }); } catch {} }
    if (cmd === "wgDragStart" && mini) {
      const c0 = screen.getCursorScreenPoint(), b0 = mini.getBounds(), t0 = Date.now();
      global.__hfWDrag = setInterval(() => {
        if (!mini || mini.isDestroyed() || Date.now() - t0 > 15000) { clearInterval(global.__hfWDrag); global.__hfWDrag = null; return; }
        const c = screen.getCursorScreenPoint(); mini.setBounds({ x: b0.x + c.x - c0.x, y: b0.y + c.y - c0.y, width: b0.width, height: b0.height });
      }, 12);
    }
    return done(null, { ok: true });
  }
  if (cmd === "top") return done(null, { onTop: setOnTop(!(win && win.isAlwaysOnTop())) });
  if (cmd === "state") return done(null, { onTop: !!(win && win.isAlwaysOnTop()), factory: FACTORY, max: !!(win && win.isMaximized()), fxMode: winPrefs().fxMode || "slim" });
  // 화면 어디든 잡고 끌어서 창 옮기기: 시작하면 마우스 위치를 따라 창을 움직이고, 끝 신호(또는 10초)에서 멈춘다
  if (cmd === "dragStart" || cmd === "dragEnd") {
    const { screen } = require("electron");
    if (global.__hfDrag) { clearInterval(global.__hfDrag.t); global.__hfDrag = null; }
    if (cmd === "dragStart" && win && !win.isMaximized() && !win.isFullScreen()) {
      const c0 = screen.getCursorScreenPoint(), b0 = win.getBounds(), t0 = Date.now();
      const t = setInterval(() => {
        if (!win || win.isDestroyed() || Date.now() - t0 > 10000) { clearInterval(t); global.__hfDrag = null; return; }
        const c = screen.getCursorScreenPoint();
        win.setBounds({ x: b0.x + c.x - c0.x, y: b0.y + c.y - c0.y, width: b0.width, height: b0.height });
      }, 12);
      global.__hfDrag = { t };
    }
    return done(null, { ok: true });
  }
  if (cmd === "close") { if (win) win.close(); return done(null, { ok: true }); }
  if (cmd === "minimize") { if (win) win.minimize(); return done(null, { ok: true }); }
  if (cmd === "maximize") { if (win) { if (win.isMaximized()) win.unmaximize(); else win.maximize(); } return done(null, { max: !!(win && win.isMaximized()) }); }
  // 하이퍼 메이트: 크게(공장 전체 화면) ↔ 메신저만(오른쪽에 좁게)
  if (cmd === "factoryBig" || cmd === "factorySlim") {
    const { screen } = require("electron"); const wa = screen.getDisplayMatching(win.getBounds()).workArea;
    if (win.isMaximized()) win.unmaximize();
    if (cmd === "factoryBig") { const w = Math.min(1440, wa.width - 40), h = Math.min(900, wa.height - 40); win.setMinimumSize(900, 600); win.setBounds({ x: wa.x + Math.round((wa.width - w) / 2), y: wa.y + Math.round((wa.height - h) / 2), width: w, height: h }); }
    else { win.setMinimumSize(360, 520); const h = Math.min(900, wa.height - 40); win.setBounds({ x: wa.x + wa.width - 420 - 16, y: wa.y + Math.round((wa.height - h) / 2), width: 420, height: h }); }
    saveWinPrefs({ bounds: win.getBounds(), fxMode: cmd === "factoryBig" ? "big" : "slim" });
    return done(null, { mode: cmd === "factoryBig" ? "big" : "slim" });
  }
  if (cmd === "dockRight" || cmd === "dockLeft") {
    const { screen } = require("electron"); const wa = screen.getDisplayMatching(win.getBounds()).workArea, b = win.getBounds();
    win.setBounds({ x: cmd === "dockRight" ? wa.x + wa.width - b.width : wa.x, y: wa.y, width: b.width, height: wa.height }); return done(null, { ok: true });
  }
  done("알 수 없는 명령");
});
const PORT = Number(process.env.HS_PORT) || 4170;
const URL = "http://localhost:" + PORT + "/";
// shell=win|mac: 화면이 직접 둥근 창·창 버튼을 그린다 (윈도우 상단바 없음)
// 창 유리 효과: 윈도우 11(빌드 22621 이상)은 아크릴, 맥은 비브런시 — 바탕화면이 은은하게 비친다. 윈도우 10은 효과가 없어 불투명 바탕(win10)
const WIN_GLASS = process.platform === "win32" && Number((require("os").release().split(".")[2]) || 0) >= 22621;
const SHELL = process.platform === "darwin" ? "mac" : process.platform === "win32" ? (WIN_GLASS ? "win" : "win10") : "";
const GLASS = WIN_GLASS || process.platform === "darwin";
try { require("electron").nativeTheme.themeSource = "dark"; } catch {} // 유리 색을 어둡게 (밝은 테마에서 하얗게 바래지 않게)
const START = URL + "?shell=" + SHELL + (FACTORY ? "&app=factory" : "");

function ping() {
  return new Promise((ok) => {
    const r = http.get({ host: "127.0.0.1", port: PORT, path: "/", timeout: 800 }, (res) => { res.resume(); ok(true); });
    r.on("timeout", () => r.destroy()); r.on("error", () => ok(false));
  });
}

let shownOnce = false;
// 윈도우 바탕화면 바로가기: 실행 파일(포터블)을 켤 때마다 바탕화면 아이콘이 지금 이 파일을 가리키게 만든다
// (새 버전을 받아 켜면 바로가기도 새 버전으로 바뀜 · 바로가기를 일부러 지웠으면 다시 만들지 않는다)
function ensureDesktopShortcut() {
  if (process.platform !== "win32" || !app.isPackaged) return;
  // 설치 프로그램으로 깐 경우: 설치 프로그램이 바로가기 두 개(플로우·팩토리)를 만든다
  if (!process.env.PORTABLE_EXECUTABLE_FILE) return;
  try {
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    const icoDir = path.join(app.getPath("appData"), "HyperStudio", "icons");
    // 바로가기 아이콘은 asar 밖에 있어야 윈도우가 읽는다 → 처음 한 번 꺼내 둔다
    try { fsx.mkdirSync(icoDir, { recursive: true }); for (const f of ["icon.ico", "factory.ico"]) { const src = path.join(__dirname, "..", "build", f), dst = path.join(icoDir, f); if (fsx.existsSync(src) && (!fsx.existsSync(dst) || fsx.statSync(dst).size !== fsx.statSync(src).size)) fsx.writeFileSync(dst, fsx.readFileSync(src)); } } catch {}
    const pr = winPrefs();
    const want = [
      FACTORY ? { name: "HyperMate", args: "", icon: path.join(icoDir, "factory.ico"), desc: "하이퍼 메이트 — 팀 메신저", key: "factory" } : { name: "HyperFlow", args: "", icon: path.join(icoDir, "icon.ico"), desc: "하이퍼 플로우 — AI 콘텐츠 제작", key: "flow" },
    ]; // 두 앱은 따로 설치 — 자기 바로가기만
    for (const w of want) {
      const lnk = path.join(app.getPath("desktop"), w.name + ".lnk");
      if ((pr.shortcutRemoved || {})[w.key]) continue;
      if (!fsx.existsSync(lnk) && (pr.shortcutMade || {})[w.key]) { saveWinPrefs({ shortcutRemoved: Object.assign({}, pr.shortcutRemoved, { [w.key]: true }) }); continue; }
      let cur = null; try { cur = shell.readShortcutLink(lnk); } catch {}
      if (cur && cur.target === exe && (cur.args || "") === w.args) continue;
      const ok = shell.writeShortcutLink(lnk, cur ? "replace" : "create", { target: exe, args: w.args, cwd: path.dirname(exe), icon: fsx.existsSync(w.icon) ? w.icon : exe, iconIndex: 0, description: w.desc, appUserModelId: w.key === "factory" ? "kr.hyperstage.hyperfactory" : "kr.hyperstage.hyperstudio" });
      if (ok) saveWinPrefs({ shortcutMade: Object.assign({}, winPrefs().shortcutMade, { [w.key]: true }) });
    }
  } catch {}
}
const fsx = require("fs");
const WIN_FILE = () => path.join(app.getPath("userData"), "window.json");
function winPrefs() { try { return JSON.parse(fsx.readFileSync(WIN_FILE(), "utf8")); } catch { return {}; } }
function saveWinPrefs(patch) { try { fsx.writeFileSync(WIN_FILE(), JSON.stringify(Object.assign(winPrefs(), patch))); } catch {} }
function createWindow() {
  const { screen } = require("electron");
  const wa = screen.getPrimaryDisplay().workArea, pr = winPrefs();
  // hypermate: 카카오톡처럼 화면 오른쪽에 세로로 길게 붙는 작은 창
  const fb = FACTORY ? Object.assign({ width: 420, height: Math.min(900, wa.height - 40) }, pr.bounds || {}) : null;
  if (fb && !pr.bounds) { fb.x = wa.x + wa.width - fb.width - 16; fb.y = wa.y + Math.round((wa.height - fb.height) / 2); }
  win = new BrowserWindow(Object.assign(FACTORY ? Object.assign({ minWidth: 360, minHeight: 520 }, fb) : { width: 1500, height: 960, minWidth: 1100, minHeight: 700 }, {
    title: FACTORY ? "hypermate" : "hyperflow", show: false,
    // 애플 앱처럼: 상단바 없는 둥근 창 + 뒤가 은은하게 비치는 유리 (맥은 기본 신호등 버튼, 윈도우는 화면이 직접 그림)
    // 윈도우: frame:false 이면 아크릴(뒤 비침)이 꺼지므로 상단바만 숨기는 방식(hidden)을 쓴다 — 크기 조절·화면 가장자리 붙이기도 그대로
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : process.platform === "win32" ? "hidden" : undefined,
    trafficLightPosition: process.platform === "darwin" ? (FACTORY ? { x: 16, y: 17 } : { x: 22, y: 22 }) : undefined, // 팩토리는 위 띠(46px) 가운데에 맞춤
    // 창 안에 노을 하늘을 직접 그린다 (바탕화면이 비치면 밝은 테마에서 하얗게 바램)
    backgroundMaterial: WIN_GLASS ? "acrylic" : undefined,
    vibrancy: process.platform === "darwin" ? "under-window" : undefined, visualEffectState: process.platform === "darwin" ? "active" : undefined,
    backgroundColor: GLASS ? "#00000000" : FACTORY ? "#0a0a0c" : "#0b1230",
    roundedCorners: true,
    alwaysOnTop: !!(FACTORY && pr.onTop),
    icon: path.join(__dirname, "..", "build", FACTORY ? "factory.png" : "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  }));
  // 작업 표시줄·독에서도 하이퍼 메이트는 자기 이름과 로고로 보이게
  try { win.setMenuBarVisibility(false); } catch {}
  win.on("page-title-updated", (e) => { e.preventDefault(); win.setTitle(FACTORY ? "HyperMate" : "HyperFlow"); });
  win.setTitle(FACTORY ? "HyperMate" : "HyperFlow");
  if (FACTORY && process.platform === "win32") {
    try {
      const ico = [path.join(path.dirname(process.execPath), "factory.ico"), path.join(__dirname, "..", "build", "factory.ico")].find((f) => fsx.existsSync(f));
      win.setAppDetails({ appId: "kr.hyperstage.hyperfactory", appIconPath: ico || process.execPath, appIconIndex: 0, relaunchCommand: '"' + process.execPath + '" --factory', relaunchDisplayName: "HyperMate" });
    } catch {}
  }
  if (FACTORY && process.platform === "darwin" && app.dock) { try { app.dock.setIcon(nativeImage.createFromPath(path.join(__dirname, "..", "build", "factory.png"))); } catch {} }
  if (FACTORY) {
    let t = null; const keep = () => { clearTimeout(t); t = setTimeout(() => { try { if (win && !win.isMinimized() && !win.isMaximized()) saveWinPrefs({ bounds: win.getBounds() }); } catch {} }, 400); };
    win.on("resize", keep); win.on("move", keep);
    ensureTray();
  }
  win.once("ready-to-show", () => { if (!(hubOn && process.argv.includes("--hidden") && !shownOnce)) win.show(); shownOnce = true; });
  win.on("close", (e) => { if ((hubOn || FACTORY) && !quitting) { e.preventDefault(); win.hide(); if (FACTORY) { openMini(); trayHint(); } } });
  // links that leave the app open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url) && !url.startsWith(URL)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(URL)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.loadURL(START);
  win.on("closed", () => { win = null; });
}

// 새 버전을 설치했는데 예전 버전이 (트레이·자동 실행으로) 아직 떠 있으면, 예전 것을 닫고 새 버전으로 다시 연다.
// 실행 중인 버전은 running.json 에 적어 둔다 (이 기록이 없으면 이 기능 전의 예전 버전).
const RUN_FILE = path.join(app.getPath("userData"), "running.json");
function killOlder() {
  const me = process.pid;
  try {
    if (process.platform === "win32") {
      for (const im of FACTORY ? ["HyperMate.exe"] : ["HyperStudio.exe", "HyperFlow.exe", "하이퍼스튜디오.exe", "하이퍼 플로우.exe"]) {
        require("child_process").spawnSync("taskkill", ["/F", "/T", "/IM", im, "/FI", "PID ne " + me], { windowsHide: true });
      }
    } else {
      for (const name of FACTORY ? ["HyperMate"] : ["HyperStudio", "HyperFlow", path.basename(process.execPath)]) {
        const r = require("child_process").spawnSync("pgrep", ["-x", name], { encoding: "utf8" });
        for (const pid of String(r.stdout || "").split(/\s+/).map(Number).filter((x) => x && x !== me)) { try { process.kill(pid, "SIGKILL"); } catch {} }
      }
    }
  } catch {}
}
// 새 버전을 처음 켤 때: 예전 버전의 화면 캐시만 비운다 (설정·프로젝트·팀 기록·Flow 로그인은 그대로 둔다)
const SEEN_FILE = path.join(app.getPath("userData"), "last-version.json");
async function freshScreen() {
  const fs = require("fs");
  let last = null;
  try { last = JSON.parse(fs.readFileSync(SEEN_FILE, "utf8")).version; } catch {}
  if (last === app.getVersion()) return;
  try {
    const ses = session.defaultSession;
    await ses.clearCache();
    await ses.clearCodeCaches({});
    await ses.clearStorageData({ origin: "http://localhost:" + PORT, storages: ["serviceworkers", "cachestorage", "shadercache"] });
  } catch {}
  try { fs.writeFileSync(SEEN_FILE, JSON.stringify({ version: app.getVersion(), previous: last, at: Date.now() })); } catch {}
}
let gotLock = app.requestSingleInstanceLock({ version: app.getVersion() });
if (!gotLock && app.isPackaged) {
  let other = null;
  try { other = JSON.parse(require("fs").readFileSync(RUN_FILE, "utf8")); } catch {}
  if (!other || other.version !== app.getVersion()) {
    killOlder();
    const t = Date.now();
    while (Date.now() - t < 1500) { /* 예전 프로그램이 완전히 닫힐 때까지 잠깐 */ }
    gotLock = app.requestSingleInstanceLock({ version: app.getVersion() });
    if (!gotLock) { app.relaunch(); app.exit(0); }
  }
}
if (!gotLock) {
  app.quit();
} else {
  try { require("fs").writeFileSync(RUN_FILE, JSON.stringify({ pid: process.pid, version: app.getVersion(), at: Date.now() })); } catch {}
  app.on("second-instance", () => showWin());
  app.on("before-quit", () => { quitting = true; });
  app.on("activate", () => showWin());
  app.whenReady().then(async () => {
  // 맥: 다운로드 폴더에서 바로 켰다면 응용 프로그램 폴더로 옮기기 (한 번만 묻는다)
  if (process.platform === "darwin" && app.isPackaged && !app.isInApplicationsFolder()) {
    const r = dialog.showMessageBoxSync({ type: "question", buttons: ["응용 프로그램 폴더로 옮기기", "그냥 실행"], defaultId: 0, cancelId: 1,
      message: "하이퍼 플로우를 응용 프로그램 폴더로 옮길까요?", detail: "옮겨 두면 Launchpad와 Dock에서 바로 열 수 있습니다." });
    if (r === 0) { try { if (app.moveToApplicationsFolder()) return; } catch (e) { dialog.showErrorBox("옮기지 못했습니다", String(e.message || e)); } }
  }
    ensureDesktopShortcut();
    if (process.platform === "darwin") {
      // a Mac app needs an Edit menu or Cmd+C / Cmd+V / Cmd+A do nothing
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { label: "HYPER FLOW", submenu: [{ role: "about", label: "하이퍼 플로우 정보" }, { type: "separator" }, { role: "hide", label: "가리기" }, { role: "hideOthers", label: "기타 가리기" }, { type: "separator" }, { role: "quit", label: "하이퍼 플로우 종료" }] },
        { label: "편집", submenu: [
          // 글 입력 중이면 기본 실행 취소, 3D·모델링 화면이면 그 화면의 되돌리기로 (화면 쪽이 처리하면 true)
          { label: "실행 취소", accelerator: "Cmd+Z", click: (_m, w) => { if (!w) return; w.webContents.executeJavaScript("window.hfUndo?hfUndo(false):false").then((h) => { if (!h) w.webContents.undo(); }).catch(() => w.webContents.undo()); } },
          { label: "다시 실행", accelerator: "Cmd+Shift+Z", click: (_m, w) => { if (!w) return; w.webContents.executeJavaScript("window.hfUndo?hfUndo(true):false").then((h) => { if (!h) w.webContents.redo(); }).catch(() => w.webContents.redo()); } },
          { label: "다시 실행", accelerator: "Cmd+Y", visible: false, click: (_m, w) => { if (!w) return; w.webContents.executeJavaScript("window.hfUndo?hfUndo(true):false").then((h) => { if (!h) w.webContents.redo(); }).catch(() => w.webContents.redo()); } },
          { type: "separator" }, { role: "cut", label: "잘라내기" }, { label: "복사", accelerator: "Cmd+C", click: (_m, w) => { if (!w) return; w.webContents.executeJavaScript("window.hfClip?hfClip('c'):false").then((h) => { if (!h) w.webContents.copy(); }).catch(() => w.webContents.copy()); } }, { label: "붙여넣기", accelerator: "Cmd+V", click: (_m, w) => { if (!w) return; w.webContents.executeJavaScript("window.hfClip?hfClip('v'):false").then((h) => { if (!h) w.webContents.paste(); }).catch(() => w.webContents.paste()); } }, { role: "selectAll", label: "모두 선택" }] },
        { label: "보기", submenu: [{ role: "reload", label: "새로고침" }, { role: "togglefullscreen", label: "전체 화면" }, { label: "글자 크게", accelerator: "Cmd+=", click: (_m, w) => w && w.webContents.executeJavaScript("window.hfZoomStep&&hfZoomStep(1)") }, { label: "글자 작게", accelerator: "Cmd+-", click: (_m, w) => w && w.webContents.executeJavaScript("window.hfZoomStep&&hfZoomStep(-1)") }, { label: "글자 기본 크기", accelerator: "Cmd+0", click: (_m, w) => w && w.webContents.executeJavaScript("window.hfZoomStep&&hfZoomStep(0)") }] },
        { label: "윈도우", submenu: [{ role: "minimize", label: "최소화" }, { role: "zoom", label: "확대/축소" }, { role: "close", label: "닫기" }] },
      ]));
    } else {
      // 윈도우·리눅스도 편집 메뉴(숨김)를 둔다 — 메뉴가 없으면 Ctrl+Z · Ctrl+Y · Ctrl+X/C/V · Ctrl+A가 일부 화면에서 먹지 않는다.
      // 창에는 메뉴 막대를 보이지 않게 한다(setMenuBarVisibility(false)); 단축키만 살아 있다.
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { label: "편집", submenu: [{ role: "undo", label: "실행 취소" }, { role: "redo", label: "다시 실행", accelerator: "CmdOrCtrl+Y" }, { role: "redo", label: "다시 실행", accelerator: "CmdOrCtrl+Shift+Z", visible: false }, { type: "separator" }, { role: "cut", label: "잘라내기" }, { role: "copy", label: "복사" }, { role: "paste", label: "붙여넣기" }, { role: "selectAll", label: "모두 선택" }] },
      ]));
    }
    if (await ping()) {
      dialog.showErrorBox(APP_NAME, "이미 실행 중인 " + APP_NAME + "가 있습니다" + (process.platform === "win32" ? "(검은 명령 창)" : "") + ".\n그 창을 닫은 뒤 다시 실행하세요.");
      app.quit(); return;
    }
    const started = new Promise((ok, bad) => {
      process.once("hs-listening", ok);
      process.once("hs-port-busy", () => bad(new Error(PORT + " 포트를 다른 프로그램이 쓰고 있습니다.")));
    });
    try {
      require("../src/server.js");
      await started;
    } catch (e) {
      dialog.showErrorBox(APP_NAME + "를 시작하지 못했습니다", String(e && e.message || e));
      app.quit(); return;
    }
    await freshScreen();
    createWindow();
  });
  app.on("window-all-closed", () => { if (!hubOn && !FACTORY) app.quit(); });
}
