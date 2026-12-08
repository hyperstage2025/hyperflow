// Windows / macOS differences in one place: where the app keeps its own files, opening folders and links,
// and the PATH a Mac app gets when it is started from the Dock (which does not include Homebrew or ~/.local/bin).
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const isWin = process.platform === "win32";
const isMac = process.platform === "darwin";

// %APPDATA% on Windows, ~/Library/Application Support on Mac
function dataRoot() {
  if (isWin) return process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  if (isMac) return path.join(os.homedir(), "Library", "Application Support");
  return process.env.APPDATA || process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
}
const appDataDir = (...p) => path.join(dataRoot(), process.env.HF_DATA || "HyperStudio", ...p);

function run(cmd, args) {
  try { spawn(cmd, args, { detached: true, stdio: "ignore" }).unref(); } catch {}
}
// open a folder or file with the system (Explorer / Finder)
// Electron 안에서는 shell.openPath(창을 앞으로 가져옴), 아니면 탐색기/파인더를 직접 띄운다
let eshell = null; try { eshell = require("electron").shell; if (!eshell || !eshell.openPath) eshell = null; } catch {}
function openPath(p) {
  if (eshell) { eshell.openPath(p).then((err) => { if (err) { if (isWin) run("explorer.exe", [p]); else if (isMac) run("open", [p]); } }); return; }
  if (isWin) run("explorer.exe", [p]);
  else if (isMac) run("open", [p]);
  else run("xdg-open", [p]);
}
// show a file selected in its folder
function revealPath(p) {
  if (eshell && eshell.showItemInFolder) { eshell.showItemInFolder(p); return; }
  if (isWin) run("explorer.exe", ["/select,", p]);
  else if (isMac) run("open", ["-R", p]);
  else run("xdg-open", [path.dirname(p)]);
}
function openUrl(url) {
  if (isWin) run("explorer.exe", [url]);
  else if (isMac) run("open", [url]);
  else run("xdg-open", [url]);
}

// a Mac app started from Finder/Dock only has /usr/bin:/bin:/usr/sbin:/sbin — add where Claude Code, Node and Codex usually live
function fixPath() {
  if (isWin) return;
  const home = os.homedir();
  const extra = [path.join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin", path.join(home, ".npm-global", "bin"), path.join(home, ".claude", "local"), path.join(home, ".volta", "bin")];
  try {
    const nvm = path.join(home, ".nvm", "versions", "node");
    for (const v of fs.readdirSync(nvm).sort().reverse()) extra.push(path.join(nvm, v, "bin"));
  } catch {}
  const cur = (process.env.PATH || "").split(":");
  process.env.PATH = extra.filter((d) => !cur.includes(d) && fs.existsSync(d)).concat(cur).join(":");
}

module.exports = { isWin, isMac, dataRoot, appDataDir, openPath, revealPath, openUrl, fixPath };
