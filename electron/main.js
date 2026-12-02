// HyperStudio desktop app: runs the same local server inside the app and shows it in its own window.
const { app, BrowserWindow, shell, dialog, Menu, Tray, nativeImage, session } = require("electron");
const path = require("path");
require("../src/nowin");
const http = require("http");

process.env.HS_NO_BROWSER = "1";
process.env.HS_EMBEDDED = "1";
process.env.HS_RESOURCES = app.isPackaged ? path.join(process.resourcesPath, "resources") : path.join(__dirname, "..", "resources");

try { app.setPath("userData", path.join(app.getPath("appData"), "HyperStudio")); } catch {}
let win = null, tray = null, hubOn = false, quitting = false;
app.setAppUserModelId && app.setAppUserModelId("kr.hyperstage.hyperstudio");
// 이 PC가 팀 서버면: 창을 닫아도 트레이에서 계속 돌고, 컴퓨터를 켜면 자동으로 시작
process.on("hs-hub", (on) => {
  hubOn = !!on;
  try { app.setLoginItemSettings({ openAtLogin: hubOn, openAsHidden: true, args: hubOn ? ["--hidden"] : [] }); } catch {}
  if (hubOn && !tray) {
    try {
      const icon = nativeImage.createFromPath(path.join(__dirname, "..", "build", "icon.png")).resize({ width: 16, height: 16 });
      tray = new Tray(icon);
      tray.setToolTip("하이퍼 플로우 · 팀 서버 실행 중");
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: "하이퍼 플로우 열기", click: showWin },
        { type: "separator" },
        { label: "종료 (팀 서버도 꺼짐)", click: () => { quitting = true; app.quit(); } },
      ]));
      tray.on("click", showWin);
    } catch {}
  }
  if (!hubOn && tray) { tray.destroy(); tray = null; }
});
const { Notification } = require("electron");
process.on("hs-notify", (n) => {
  try {
    if (win && win.isVisible() && !win.isMinimized() && win.isFocused()) return;
    if (!Notification.isSupported()) return;
    const nt = new Notification({ title: n.title || "하이퍼 플로우", body: n.body || "", icon: path.join(__dirname, "..", "build", "icon.png"), silent: false });
    nt.on("click", () => showWin());
    nt.show();
    if (win && process.platform === "win32") win.flashFrame(true);
  } catch {}
});
function showWin() { if (!win) createWindow(); else { try { win.flashFrame(false); } catch {} win.show(); if (win.isMinimized()) win.restore(); win.focus(); } }
const PORT = Number(process.env.HS_PORT) || 4170;
const URL = "http://localhost:" + PORT + "/";

function ping() {
  return new Promise((ok) => {
    const r = http.get({ host: "127.0.0.1", port: PORT, path: "/", timeout: 800 }, (res) => { res.resume(); ok(true); });
    r.on("timeout", () => r.destroy()); r.on("error", () => ok(false));
  });
}

let shownOnce = false;
function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 960, minWidth: 1100, minHeight: 700,
    title: "HYPER FLOW", backgroundColor: "#16171a", show: false,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.once("ready-to-show", () => { if (!(hubOn && process.argv.includes("--hidden") && !shownOnce)) win.show(); shownOnce = true; });
  win.on("close", (e) => { if (hubOn && !quitting) { e.preventDefault(); win.hide(); } });
  // links that leave the app open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url) && !url.startsWith(URL)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(URL)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.loadURL(URL);
  win.on("closed", () => { win = null; });
}

// 새 버전을 설치했는데 예전 버전이 (트레이·자동 실행으로) 아직 떠 있으면, 예전 것을 닫고 새 버전으로 다시 연다.
// 실행 중인 버전은 running.json 에 적어 둔다 (이 기록이 없으면 이 기능 전의 예전 버전).
const RUN_FILE = path.join(app.getPath("userData"), "running.json");
function killOlder() {
  const me = process.pid;
  try {
    if (process.platform === "win32") {
      for (const im of ["HyperStudio.exe", "HyperFlow.exe", "하이퍼스튜디오.exe", "하이퍼 플로우.exe"]) {
        require("child_process").spawnSync("taskkill", ["/F", "/T", "/IM", im, "/FI", "PID ne " + me], { windowsHide: true });
      }
    } else {
      for (const name of ["HyperStudio", "HyperFlow", path.basename(process.execPath)]) {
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
    if (process.platform === "darwin") {
      // a Mac app needs an Edit menu or Cmd+C / Cmd+V / Cmd+A do nothing
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { label: "HYPER FLOW", submenu: [{ role: "about", label: "하이퍼 플로우 정보" }, { type: "separator" }, { role: "hide", label: "가리기" }, { role: "hideOthers", label: "기타 가리기" }, { type: "separator" }, { role: "quit", label: "하이퍼 플로우 종료" }] },
        { label: "편집", submenu: [{ role: "undo", label: "실행 취소" }, { role: "redo", label: "다시 실행" }, { type: "separator" }, { role: "cut", label: "잘라내기" }, { role: "copy", label: "복사" }, { role: "paste", label: "붙여넣기" }, { role: "selectAll", label: "모두 선택" }] },
        { label: "보기", submenu: [{ role: "reload", label: "새로고침" }, { role: "togglefullscreen", label: "전체 화면" }, { role: "resetZoom", label: "실제 크기" }, { role: "zoomIn", label: "확대" }, { role: "zoomOut", label: "축소" }] },
        { label: "윈도우", submenu: [{ role: "minimize", label: "최소화" }, { role: "zoom", label: "확대/축소" }, { role: "close", label: "닫기" }] },
      ]));
    } else {
      Menu.setApplicationMenu(null);
    }
    if (await ping()) {
      dialog.showErrorBox("하이퍼 플로우", "이미 실행 중인 하이퍼 플로우가 있습니다" + (process.platform === "win32" ? "(검은 명령 창)" : "") + ".\n그 창을 닫은 뒤 다시 실행하세요.");
      app.quit(); return;
    }
    const started = new Promise((ok, bad) => {
      process.once("hs-listening", ok);
      process.once("hs-port-busy", () => bad(new Error("4170 포트를 다른 프로그램이 쓰고 있습니다.")));
    });
    try {
      require("../src/server.js");
      await started;
    } catch (e) {
      dialog.showErrorBox("하이퍼 플로우를 시작하지 못했습니다", String(e && e.message || e));
      app.quit(); return;
    }
    await freshScreen();
    createWindow();
  });
  app.on("window-all-closed", () => { if (!hubOn) app.quit(); });
}
