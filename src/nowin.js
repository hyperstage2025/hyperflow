// 윈도우에서 외부 프로그램을 실행할 때 검은 명령창(cmd)이 뜨지 않게 한다.
//  1) 이 프로그램이 직접 실행하는 모든 프로그램에 windowsHide를 붙인다.
//  2) 이 앱(Electron)을 Node처럼 써서 다른 도구(Codex·npm 등)를 실행할 때는, 그 도구가 다시 실행하는
//     프로그램에도 같은 처리가 걸리도록 작은 준비 파일을 --require로 먼저 읽게 한다.
//     (Electron은 창 없는 프로그램이라, 그 안에서 콘솔 프로그램을 그냥 실행하면 새 명령창이 뜬다)
//  3) 백그라운드로 분리 실행(detached)하는 콘솔 프로그램은 자기 콘솔이 없어 그 자식이 명령창을 새로 띄우므로,
//     창이 있는 프로그램(크롬·탐색기 등)이 아니면 분리하지 않는다.
const cp = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const GUI = /(chrome|msedge|explorer|firefox|brave|code|notepad|powerpnt|excel|winword)\.exe$/i;

const PRELOAD_SRC = `// HyperStudio: hide console windows of every child process
const cp = require("child_process");
if (process.platform === "win32" && !cp.__hsNoWin) {
  cp.__hsNoWin = true;
  const fix = (args) => {
    let i = 1;
    while (i < args.length && Array.isArray(args[i])) i++;
    if (i < args.length && args[i] && typeof args[i] === "object") args[i] = Object.assign({}, args[i], { windowsHide: true });
    else if (i >= args.length || typeof args[i] === "function") args.splice(i, 0, { windowsHide: true });
    return args;
  };
  for (const n of ["spawn", "spawnSync", "execFile", "execFileSync", "exec", "execSync", "fork"]) {
    const o = cp[n]; if (typeof o !== "function") continue;
    cp[n] = function (...a) { return o.apply(this, fix(a)); };
  }
}
`;

let preloadPath = null;
function preload() {
  if (preloadPath && fs.existsSync(preloadPath)) return preloadPath;
  try {
    const dir = path.join(os.tmpdir(), "hyperstudio");
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, "nowin-preload.js");
    if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== PRELOAD_SRC) fs.writeFileSync(f, PRELOAD_SRC, "utf8");
    preloadPath = f;
  } catch { preloadPath = null; }
  return preloadPath;
}

// Electron을 Node로 쓰는 실행(ELECTRON_RUN_AS_NODE)이면 자식 프로그램에도 창 숨김이 걸리게 한다
function withPreload(env, cmd) {
  const e = env || process.env;
  if (!e.ELECTRON_RUN_AS_NODE || !process.versions.electron || cmd !== process.execPath) return env;
  const p = preload();
  if (!p) return env;
  const opt = "--require " + JSON.stringify(p);
  const cur = e.NODE_OPTIONS || "";
  if (cur.includes("nowin-preload")) return env;
  return Object.assign({}, e, { NODE_OPTIONS: (cur ? cur + " " : "") + opt });
}

if (process.platform === "win32" && !cp.__hsNoWin) {
  cp.__hsNoWin = true;
  const fix = (args) => {
    const cmd = String(args[0] || "");
    let i = 1;
    while (i < args.length && Array.isArray(args[i])) i++;
    let o;
    if (i < args.length && args[i] && typeof args[i] === "object") o = args[i] = Object.assign({}, args[i]);
    else { o = {}; args.splice(i, 0, o); }
    o.windowsHide = true;
    if (o.detached && !GUI.test(cmd)) delete o.detached;
    const env = withPreload(o.env, cmd);
    if (env && env !== o.env) o.env = env;
    return args;
  };
  for (const name of ["spawn", "spawnSync", "execFile", "execFileSync", "exec", "execSync", "fork"]) {
    const orig = cp[name];
    if (typeof orig !== "function") continue;
    cp[name] = function (...args) { return orig.apply(this, fix(args)); };
  }
}
module.exports = cp;
