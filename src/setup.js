// 시작 준비 — 처음 실행할 때 필요한 도구(Claude Code, Codex)를 공식 설치 스크립트로 자동 설치하고,
// 사용자는 Google(Flow)·Claude·ChatGPT 로그인만 하면 되도록 한다. 윈도우·맥 공통.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, execFileSync } = require("child_process");
const planner = require("./planner");
const codex = require("./codex");

const isWin = process.platform === "win32";
const home = os.homedir();

function sh(cmd, args, { onLine, timeoutMs, env } = {}) {
  return new Promise((ok, bad) => {
    let all = "";
    const child = spawn(cmd, args, { windowsHide: true, env: Object.assign({}, process.env, env || {}) });
    const feed = (d) => { const s = String(d); all += s; if (onLine) s.split(/\r?\n/).filter((l) => l.trim()).forEach((l) => onLine(l.trim())); };
    child.stdout.on("data", feed); child.stderr.on("data", feed);
    const t = setTimeout(() => { try { child.kill(); } catch {} bad(new Error("시간이 너무 오래 걸려 멈췄습니다.")); }, timeoutMs || 600000);
    child.on("error", (e) => { clearTimeout(t); bad(e); });
    child.on("close", (code) => { clearTimeout(t); code === 0 ? ok(all) : bad(Object.assign(new Error(all.split(/\r?\n/).filter(Boolean).slice(-3).join(" / ").slice(0, 300) || "종료 코드 " + code), { code })); });
  });
}
// 공식 설치 스크립트 실행 (관리자 권한 필요 없음, 사용자 폴더에 설치)
function runInstaller(url, opts) {
  if (isWin) {
    const ps = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    return sh(fs.existsSync(ps) ? ps : "powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "irm " + url.replace(/\.sh$/, ".ps1") + " | iex"], opts);
  }
  return sh("/bin/bash", ["-c", "curl -fsSL " + url + " | bash"], opts);
}

// 설치 직후엔 이 프로그램의 PATH에 새 위치가 없다 — 사용자 PATH / 로그인 셸에서 다시 찾는다
function userPathDirs() {
  try {
    if (isWin) {
      const out = execFileSync("reg", ["query", "HKCU\\Environment", "/v", "Path"], { encoding: "utf8", windowsHide: true, timeout: 5000 });
      const m = /Path\s+REG_(?:EXPAND_)?SZ\s+(.+)/i.exec(out);
      return m ? m[1].split(";").map((d) => d.replace(/%([^%]+)%/g, (_, v) => process.env[v] || "")).filter(Boolean) : [];
    }
    const shell = fs.existsSync("/bin/zsh") ? "/bin/zsh" : "/bin/bash";
    const out = execFileSync(shell, ["-lic", "echo __P__$PATH"], { encoding: "utf8", timeout: 8000 });
    const m = /__P__(.*)/.exec(out);
    return m ? m[1].trim().split(":") : [];
  } catch { return []; }
}
function addToPath(dirs) {
  const sep = isWin ? ";" : ":";
  const cur = (process.env.PATH || "").split(sep);
  const add = dirs.filter((d) => d && !cur.includes(d) && fs.existsSync(d));
  if (add.length) process.env.PATH = add.concat(cur).join(sep);
}
function refreshPath() { addToPath(userPathDirs().concat([path.join(home, ".local", "bin"), path.join(home, ".codex", "bin")])); }

// ---------- 상태 ----------
function chromePath() {
  try { return require("./flow").findBrowser() || null; } catch { return null; }
}
function claudeAuth() {
  const exe = planner.findClaude();
  if (!exe) return { found: false, loggedIn: false };
  try {
    const out = execFileSync(exe, ["auth", "status", "--json"], { encoding: "utf8", windowsHide: true, timeout: 15000, shell: /\.cmd$/i.test(exe) });
    const j = JSON.parse(out.slice(out.indexOf("{")));
    return { found: true, loggedIn: !!j.loggedIn, method: j.authMethod || "", email: j.email || j.account || "" };
  } catch (e) {
    // 오래된 버전은 auth status가 없다 → 로그인 여부를 모름
    const txt = String((e.stdout || "") + (e.stderr || ""));
    if (/"loggedIn"\s*:\s*false/.test(txt)) return { found: true, loggedIn: false };
    return { found: true, loggedIn: null };
  }
}
// 앱을 멈추지 않는 상태 확인 — PATH 다시 읽기·로그인 확인을 모두 뒤에서 (윈도우에서 한 번에 몇 초씩 걸리던 부분)
const { execFile } = require("child_process");
const execA = (cmd, args, o) => new Promise((ok) => execFile(cmd, args, Object.assign({ encoding: "utf8", windowsHide: true }, o), (e, out, err) => ok({ e, out: String(out || ""), err: String(err || "") })));
let pathAt = 0;
async function refreshPathAsync() {
  if (Date.now() - pathAt < 60000) return; pathAt = Date.now();
  let dirs = [];
  if (isWin) { const r = await execA("reg", ["query", "HKCU\\Environment", "/v", "Path"], { timeout: 5000 }); const m = /Path\s+REG_(?:EXPAND_)?SZ\s+(.+)/i.exec(r.out); if (m) dirs = m[1].split(";").map((d) => d.replace(/%([^%]+)%/g, (_, v) => process.env[v] || "")).filter(Boolean); }
  else { const shell = fs.existsSync("/bin/zsh") ? "/bin/zsh" : "/bin/bash"; const r = await execA(shell, ["-lic", "echo __P__$PATH"], { timeout: 8000 }); const m = /__P__(.*)/.exec(r.out); if (m) dirs = m[1].trim().split(":"); }
  addToPath(dirs.concat([path.join(home, ".local", "bin"), path.join(home, ".codex", "bin")]));
}
let authCache = { at: 0, v: null };
async function claudeAuthAsync() {
  const exe = planner.findClaude();
  if (!exe) return { found: false, loggedIn: false };
  if (authCache.v && Date.now() - authCache.at < 60000) return authCache.v;
  const r = await execA(exe, ["auth", "status", "--json"], { timeout: 15000, shell: /\.cmd$/i.test(exe) });
  let v;
  try { const j = JSON.parse(r.out.slice(r.out.indexOf("{"))); v = { found: true, loggedIn: !!j.loggedIn, method: j.authMethod || "", email: j.email || j.account || "" }; }
  catch { v = /"loggedIn"\s*:\s*false/.test(r.out + r.err) ? { found: true, loggedIn: false } : { found: true, loggedIn: null }; }
  authCache = { at: Date.now(), v };
  return v;
}
async function statusAsync() {
  await refreshPathAsync();
  const [cx, cl] = await Promise.all([codex.statusAsync(true), claudeAuthAsync()]);
  return { platform: process.platform, chrome: chromePath(), claude: cl, codex: { found: cx.found, loggedIn: cx.loggedIn, account: cx.account || "" } };
}
function status() {
  refreshPath();
  const cx = codex.status(true);
  return {
    platform: process.platform,
    chrome: chromePath(),
    claude: claudeAuth(),
    codex: { found: cx.found, loggedIn: cx.loggedIn, account: cx.account || "" },
  };
}

// ---------- 설치 ----------
async function installClaude(log) {
  if (planner.findClaude()) return true;
  log("Claude Code 설치 중… (1~2분, 관리자 권한 필요 없음)");
  await runInstaller("https://claude.ai/install.sh", { onLine: () => {}, timeoutMs: 600000 });
  refreshPath();
  if (!planner.findClaude()) throw new Error("Claude Code를 설치했지만 찾지 못했습니다. 앱을 다시 실행해 주세요.");
  log("Claude Code 설치 완료");
  return true;
}
async function installCodex(log) {
  if (codex.findCodex()) return true;
  log("ChatGPT 연결 도구(Codex) 설치 중… (1~2분)");
  try {
    await runInstaller("https://chatgpt.com/codex/install.sh", { onLine: () => {}, timeoutMs: 600000 });
  } catch (e) {
    // 공식 스크립트가 안 되면 Node.js가 있을 때 npm으로
    log("공식 설치가 안 되어 npm으로 다시 시도합니다…");
    await codex.install({});
  }
  refreshPath();
  if (!codex.findCodex()) throw new Error("Codex를 설치했지만 찾지 못했습니다. 앱을 다시 실행해 주세요.");
  log("Codex 설치 완료");
  return true;
}

// ---------- Claude 로그인 (브라우저) ----------
let claudeLogin = null; // { child, needCode, url }
function startClaudeLogin({ onUrl, onNeedCode } = {}) {
  const exe = planner.findClaude();
  if (!exe) return Promise.reject(new Error("Claude Code가 아직 설치되지 않았습니다."));
  if (claudeLogin) { try { claudeLogin.child.kill(); } catch {} claudeLogin = null; }
  return new Promise((ok, bad) => {
    const child = spawn(exe, ["auth", "login", "--claudeai"], { windowsHide: true, shell: /\.cmd$/i.test(exe) });
    const st = (claudeLogin = { child, needCode: false, url: "" });
    let all = "";
    const feed = (d) => {
      all += String(d);
      const m = all.match(/https:\/\/\S+oauth\S+/);
      if (m && !st.url) { st.url = m[0]; if (onUrl) onUrl(st.url); }
      if (!st.needCode && /paste code/i.test(all)) { st.needCode = true; if (onNeedCode) onNeedCode(); }
    };
    child.stdout.on("data", feed); child.stderr.on("data", feed);
    const t = setTimeout(() => { try { child.kill(); } catch {} bad(new Error("로그인을 10분 안에 마치지 않아 멈췄습니다. 다시 눌러 주세요.")); }, 600000);
    child.on("error", (e) => { clearTimeout(t); claudeLogin = null; bad(e); });
    child.on("close", () => {
      clearTimeout(t); claudeLogin = null;
      const a = claudeAuth();
      if (a.loggedIn) ok(a);
      else bad(new Error("Claude 로그인이 끝나지 않았습니다." + (/error|invalid/i.test(all) ? " (" + all.split(/\r?\n/).filter(Boolean).slice(-1)[0].slice(0, 160) + ")" : "")));
    });
  });
}
function sendClaudeCode(code) {
  if (!claudeLogin) throw new Error("진행 중인 Claude 로그인이 없습니다. [Claude 로그인]을 다시 눌러 주세요.");
  claudeLogin.child.stdin.write(String(code).trim() + "\n");
  return true;
}
function cancelClaudeLogin() { if (claudeLogin) { try { claudeLogin.child.kill(); } catch {} claudeLogin = null; } return true; }

module.exports = { status, statusAsync, installClaude, installCodex, startClaudeLogin, sendClaudeCode, cancelClaudeLogin, refreshPath };
