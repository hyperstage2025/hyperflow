// ChatGPT through the Codex CLI on this PC (the user's ChatGPT subscription; no API key, no API billing).
//   text : codex exec --skip-git-repo-check --sandbox read-only --ephemeral -o <file> [-i a.png,b.jpg] -   (prompt on stdin)
//   image: same, asking Codex to use its built-in image tool (GPT Image 2); the picture is picked up from
//          CODEX_HOME/generated_images (where Codex keeps generated images).
// The npm install is run through this program's own Node (or Electron as Node), so paths with spaces, '&' or
// Korean letters never pass through cmd.exe.
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn, spawnSync, execFileSync } = require("child_process");

const IMG = /\.(png|jpe?g|webp)$/i;

function codexHome() { return process.env.CODEX_HOME || path.join(os.homedir(), ".codex"); }

// -> { cmd, pre: [], env } or null
function findCodex() {
  if (process.env.HS_CODEX && fs.existsSync(process.env.HS_CODEX)) {
    return /\.js$/i.test(process.env.HS_CODEX) ? viaNode(process.env.HS_CODEX) : { cmd: process.env.HS_CODEX, pre: [], env: {} };
  }
  const roots = [];
  if (process.env.APPDATA) roots.push(path.join(process.env.APPDATA, "npm", "node_modules"));
  roots.push(path.join(os.homedir(), ".local", "lib", "node_modules"), path.join(os.homedir(), ".npm-global", "lib", "node_modules"), "/opt/homebrew/lib/node_modules", "/usr/local/lib/node_modules", "/usr/lib/node_modules");
  for (const r of roots) {
    const js = path.join(r, "@openai", "codex", "bin", "codex.js");
    if (fs.existsSync(js)) return nativeOf(path.join(r, "@openai", "codex")) || viaNode(js);
  }
  const exes = process.platform === "win32"
    ? [path.join(os.homedir(), ".local", "bin", "codex.exe"), path.join(os.homedir(), ".codex", "bin", "codex.exe"), path.join(process.env.LOCALAPPDATA || "", "Programs", "OpenAI", "Codex", "bin", "codex.exe"),
       path.join(process.env.LOCALAPPDATA || "", "Programs", "codex", "codex.exe"), path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links", "codex.exe")]
    : [path.join(os.homedir(), ".local", "bin", "codex"), path.join(os.homedir(), ".codex", "bin", "codex"), "/usr/local/bin/codex", "/opt/homebrew/bin/codex"];
  let hit = exes.find((p) => p && fs.existsSync(p) && !isElectronApp(p));
  if (!hit) { // the official installer puts it somewhere on PATH — look through every PATH folder
    const sep = process.platform === "win32" ? ";" : ":", name = process.platform === "win32" ? "codex.exe" : "codex";
    hit = (process.env.PATH || "").split(sep).map((d) => path.join(d, name)).find((p) => { try { return fs.statSync(p).isFile() && !isElectronApp(p); } catch { return false; } });
  }
  if (hit) return { cmd: hit, pre: [], env: {} };
  try {
    const out = execFileSync(process.platform === "win32" ? "where" : "which", ["codex"], { encoding: "utf8", windowsHide: true, timeout: 4000 });
    const lines = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const exe = lines.find((l) => /\.exe$/i.test(l) && !isElectronApp(l)) || (process.platform !== "win32" && lines[0]);
    if (exe && fs.existsSync(exe)) return { cmd: exe, pre: [], env: {} };
  } catch {}
  return null;
}
// npm 설치본 안의 실제 실행 파일(codex.exe)을 바로 쓴다 — 중간에 Node를 거치지 않으므로 명령창이 뜰 일이 없다
function nativeOf(pkgDir) {
  if (process.platform !== "win32") return null;
  const triple = process.arch === "arm64" ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
  const subs = [pkgDir, path.join(pkgDir, "node_modules", "@openai", "codex-win32-" + process.arch), path.join(path.dirname(pkgDir), "codex-win32-" + process.arch)];
  for (const d of subs) {
    const exe = path.join(d, "vendor", triple, "codex", "codex.exe");
    if (fs.existsSync(exe)) {
      const extra = path.join(d, "vendor", triple, "path");
      const env = { CODEX_MANAGED_BY_NPM: "1" };
      if (fs.existsSync(extra)) env.PATH = extra + ";" + (process.env.PATH || "");
      return { cmd: exe, pre: [], env };
    }
  }
  return null;
}
// PC에 깔린 진짜 Node.js — 있으면 앱(Electron)을 Node처럼 쓰지 않는다 (포터블 앱에서 ICU 데이터 오류가 나는 원인)
function systemNode() {
  const name = process.platform === "win32" ? "node.exe" : "node";
  const dirs = [];
  if (process.env.ProgramFiles) dirs.push(path.join(process.env.ProgramFiles, "nodejs"));
  if (process.env["ProgramFiles(x86)"]) dirs.push(path.join(process.env["ProgramFiles(x86)"], "nodejs"));
  if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, "Programs", "nodejs"));
  dirs.push("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin");
  dirs.push(...(process.env.PATH || "").split(process.platform === "win32" ? ";" : ":"));
  for (const d of dirs) { if (!d) continue; const f = path.join(d, name); try { if (fs.statSync(f).isFile() && !isElectronApp(f)) return f; } catch {} }
  return null;
}
// 크롬 기반 데스크톱 앱(예: Codex 데스크톱 앱)의 exe는 명령줄 도구가 아니다
function isElectronApp(exe) {
  const d = path.dirname(exe);
  return [path.join(d, "icudtl.dat"), path.join(d, "resources", "app.asar"), path.join(d, "..", "resources", "app.asar"), path.join(d, "..", "icudtl.dat")].some((f) => { try { return fs.existsSync(f); } catch { return false; } });
}
// 자식 프로그램 환경: 우리 앱을 Node로 쓸 때만 ELECTRON_RUN_AS_NODE를 남긴다
function envFor(c) {
  const e = Object.assign({}, process.env, c.env || {});
  if (c.cmd !== process.execPath) delete e.ELECTRON_RUN_AS_NODE;
  return e;
}
function viaNode(js) {
  const node = systemNode();
  if (node) return { cmd: node, pre: [js], env: {} };
  // inside the installed app process.execPath is the app itself; ELECTRON_RUN_AS_NODE makes it behave as plain Node
  return { cmd: process.execPath, pre: [js], env: process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {} };
}

function runSync(c, args, timeout) {
  return execFileSync(c.cmd, c.pre.concat(args), { encoding: "utf8", windowsHide: true, timeout: timeout || 10000, env: envFor(c) });
}
// stdout + stderr together — `codex login status` prints its answer on stderr
function runBoth(c, args, timeout) {
  const r = spawnSync(c.cmd, c.pre.concat(args), { encoding: "utf8", windowsHide: true, timeout: timeout || 15000, env: envFor(c) });
  return { code: r.status, text: String(r.stdout || "") + "\n" + String(r.stderr || "") };
}
// the login Codex saved on this PC (same file the Codex CLI, VS Code extension and Codex app use)
function savedAuth() {
  const j = (() => { try { return JSON.parse(fs.readFileSync(path.join(codexHome(), "auth.json"), "utf8")); } catch { return null; } })();
  if (!j) return null;
  if (j.tokens && (j.tokens.access_token || j.tokens.refresh_token || j.tokens.id_token)) return "ChatGPT";
  if (j.OPENAI_API_KEY) return "API 키";
  return null;
}

let cache = { at: 0, v: null };
// 프로그램을 실행해서 묻는 일은 앱을 멈추지 않게 따로 돌린다 (윈도우에서는 한 번에 1~3초씩 걸림)
function runAsync(c, args, timeout) {
  return new Promise((ok) => {
    let out = "", err = "", done = false;
    let ch; try { ch = spawn(c.cmd, c.pre.concat(args), { windowsHide: true, env: envFor(c) }); } catch (e) { return ok({ code: -1, out: "", text: String(e.message) }); }
    const t = setTimeout(() => { if (!done) { done = true; try { ch.kill(); } catch {} ok({ code: -1, out, text: out + "\n" + err }); } }, timeout || 15000);
    ch.stdout.on("data", (d) => { out += d; }); ch.stderr.on("data", (d) => { err += d; });
    ch.on("error", () => { if (!done) { done = true; clearTimeout(t); ok({ code: -1, out, text: out + "\n" + err }); } });
    ch.on("close", (code) => { if (!done) { done = true; clearTimeout(t); ok({ code, out, text: out + "\n" + err }); } });
  });
}
let refreshing = null;
function statusAsync(force) {
  if (!force && cache.v && Date.now() - cache.at < 120000) return Promise.resolve(cache.v);
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const c = findCodex();
    const v = { found: !!c, version: "", loggedIn: false, account: "" };
    if (c) {
      const [ver, r] = await Promise.all([runAsync(c, ["--version"], 10000), runAsync(c, ["login", "status"], 15000)]);
      v.version = String(ver.out || "").trim();
      const out = r.text, said = /logged in/i.test(out);
      if (/not logged in/i.test(out)) v.loggedIn = false; else if (said) v.loggedIn = true;
      v.account = /chatgpt/i.test(out) ? "ChatGPT" : /api key/i.test(out) ? "API 키" : "";
      const saved = savedAuth(); if (!v.loggedIn && saved && !said) { v.loggedIn = true; v.account = v.account || saved; }
    }
    cache = { at: Date.now(), v };
    return v;
  })().finally(() => { refreshing = null; });
  return refreshing;
}
function status(force) {
  if (!force && cache.v && Date.now() - cache.at < 120000) return cache.v;
  // 예전 값이 있으면 그것을 바로 돌려주고 새 값은 뒤에서 확인 (앱이 멈추지 않게)
  if (cache.v) { statusAsync(true).catch(() => {}); return cache.v; }
  const c = findCodex();
  let v = { found: !!c, version: "", loggedIn: false, account: "" };
  if (c) {
    try { v.version = runSync(c, ["--version"]).trim(); } catch {}
    const r = runBoth(c, ["login", "status"]);
    const out = r.text;
    v._said = /logged in/i.test(out);
    if (/not logged in/i.test(out)) v.loggedIn = false;
    else if (/logged in/i.test(out)) v.loggedIn = true;
    v.account = /chatgpt/i.test(out) ? "ChatGPT" : /api key/i.test(out) ? "API 키" : "";
  }
  // fallback: the saved login file (also covers an older/newer CLI that words the status differently)
  const saved = savedAuth();
  if (!v.loggedIn && saved && !v._said) { v.loggedIn = true; v.account = v.account || saved; }
  delete v._said;
  cache = { at: Date.now(), v };
  return v;
}

// One-click login: runs `codex login`, which opens the browser for the ChatGPT sign-in and waits for it.
let loginProc = null;
function login({ onLog, onUrl, timeoutMs } = {}) {
  const c = findCodex();
  if (!c) return Promise.reject(new Error("Codex가 아직 설치되지 않았습니다. 먼저 '설치'를 눌러 주세요."));
  if (loginProc) { try { loginProc.kill(); } catch {} loginProc = null; }
  return new Promise((ok, bad) => {
    const child = spawn(c.cmd, c.pre.concat(["login"]), { windowsHide: true, env: envFor(c) });
    loginProc = child;
    let all = "", urlSent = false;
    const feed = (d) => {
      all += d;
      const m = all.match(/https:\/\/auth\.openai\.com\/\S+/);
      if (m && !urlSent) { urlSent = true; if (onUrl) onUrl(m[0]); }
    };
    child.stdout.on("data", feed); child.stderr.on("data", feed);
    const t = setTimeout(() => { try { child.kill(); } catch {} bad(new Error("로그인을 약 5분 안에 마치지 않아 멈췄습니다. 다시 눌러 주세요.")); }, timeoutMs || 280000);
    child.on("error", (e) => { clearTimeout(t); loginProc = null; bad(new Error("Codex 로그인 실행 실패: " + e.message)); });
    child.on("close", (code) => {
      clearTimeout(t); loginProc = null;
      cache = { at: 0, v: null };
      const st = status(true);
      if (st.loggedIn) return ok(st);
      bad(new Error("로그인이 끝나지 않았습니다." + (code ? " (" + all.split(/\r?\n/).filter(Boolean).slice(-2).join(" / ").slice(0, 200) + ")" : "")));
    });
    if (onLog) onLog("브라우저에서 ChatGPT 계정으로 로그인해 주세요…");
  });
}
function cancelLogin() { if (loginProc) { try { loginProc.kill(); } catch {} loginProc = null; return true; } return false; }

// One-click install: npm install -g @openai/codex with the PC's Node.js (no admin rights; goes to %APPDATA%\npm)
function findNpm() {
  const dirs = [];
  if (process.env.ProgramFiles) dirs.push(path.join(process.env.ProgramFiles, "nodejs"));
  if (process.env["ProgramFiles(x86)"]) dirs.push(path.join(process.env["ProgramFiles(x86)"], "nodejs"));
  if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, "Programs", "nodejs"));
  dirs.push("/opt/homebrew", "/usr/local", "/usr");
  try { const nvm = path.join(os.homedir(), ".nvm", "versions", "node"); for (const v of fs.readdirSync(nvm).sort().reverse()) dirs.push(path.join(nvm, v)); } catch {}
  for (const d of dirs) {
    const cli = [path.join(d, "node_modules", "npm", "bin", "npm-cli.js"), path.join(d, "lib", "node_modules", "npm", "bin", "npm-cli.js")].find((f) => fs.existsSync(f));
    if (!cli) continue;
    const node = [path.join(d, "node.exe"), path.join(d, "bin", "node"), path.join(d, "node")].find((f) => fs.existsSync(f));
    if (node) return { cmd: node, pre: [cli], env: {} };
    return { cmd: process.execPath, pre: [cli], env: process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {} };
  }
  return null;
}
function install({ onLog } = {}) {
  const npm = findNpm();
  if (!npm) return Promise.reject(Object.assign(new Error("이 컴퓨터에 Node.js가 없습니다. nodejs.org에서 LTS 버전을 설치한 뒤 다시 눌러 주세요."), { code: "NO_NODE" }));
  const args = ["install", "-g", "@openai/codex"];
  if (process.platform === "win32" && process.env.APPDATA) args.push("--prefix", path.join(process.env.APPDATA, "npm"));
  else if (process.platform !== "win32") args.push("--prefix", path.join(os.homedir(), ".local")); // no sudo needed
  return new Promise((ok, bad) => {
    const child = spawn(npm.cmd, npm.pre.concat(args), { windowsHide: true, env: envFor(npm) });
    let all = "";
    child.stdout.on("data", (d) => { all += d; }); child.stderr.on("data", (d) => { all += d; });
    const t = setTimeout(() => { try { child.kill(); } catch {} bad(new Error("설치가 너무 오래 걸려 멈췄습니다.")); }, 600000);
    child.on("error", (e) => { clearTimeout(t); bad(new Error("설치 실행 실패: " + e.message)); });
    child.on("close", (code) => {
      clearTimeout(t); cache = { at: 0, v: null };
      const st = status(true);
      if (st.found) return ok(st);
      bad(new Error("설치하지 못했습니다(" + code + "): " + all.split(/\r?\n/).filter(Boolean).slice(-3).join(" / ").slice(0, 300)));
    });
    if (onLog) onLog("ChatGPT(Codex) 설치 중… 1~2분 걸립니다.");
  });
}

let running = null; // (예전 호환) 마지막으로 시작한 실행
let active = 0; const MAX_PAR = 3; // 글 작업은 프로젝트마다 동시에 — ChatGPT 구독은 여러 대화를 함께 돌릴 수 있다
let imgLock = Promise.resolve(); // 이미지 생성은 '가장 최근에 만든 그림'을 찾아야 해서 하나씩
// 고른 ChatGPT 모델 (설정 › ChatGPT 모델). 비우면 계정 기본 모델.
function gptModel() { try { return String(require("./settings").load().gptModel || "").trim(); } catch { return ""; } }
async function exec(prompt, opts = {}) {
  const model = opts.model !== undefined ? opts.model : gptModel();
  // 다른 ChatGPT 작업이 돌고 있으면 막지 않고 차례를 기다린다 (동시 작업)
  while (active >= MAX_PAR) await new Promise((r) => setTimeout(r, 300));
  try { return await exec1(prompt, Object.assign({}, opts, { model })); }
  catch (e) {
    // 고른 모델을 이 계정·Codex가 아직 못 쓰면 기본 모델로 한 번 더
    if (model && /model|not supported|unknown|does not exist|not available|지원/i.test(e.message || "")) {
      if (opts.onLog) opts.onLog("ChatGPT 모델 '" + model + "'을(를) 쓸 수 없어 기본 모델로 다시 합니다.");
      return exec1(prompt, Object.assign({}, opts, { model: "" }));
    }
    throw e;
  }
}
function exec1(prompt, { cwd, images, timeoutMs, onLog, model } = {}) {
  try { require("./usage").inc("codex"); } catch {}
  const c = findCodex();
  if (!c) return Promise.reject(Object.assign(new Error("이 PC에서 ChatGPT용 Codex CLI를 찾지 못했습니다. AI 생성 → 진행 단계에서 설치 방법을 확인하세요."), { code: "NO_CODEX" }));
  const dir = cwd || fs.mkdtempSync(path.join(os.tmpdir(), "hs-codex-"));
  const outFile = path.join(os.tmpdir(), "hs-codex-last-" + Date.now() + ".txt");
  const args = ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral", "--color", "never", "-o", outFile];
  if (model) args.push("-m", model);
  const imgs = (images || []).filter((f) => fs.existsSync(f));
  if (imgs.length) args.push("-i", imgs.join(","));
  args.push("-");
  active++;
  const p = new Promise((ok, bad) => {
    const child = spawn(c.cmd, c.pre.concat(args), { cwd: dir, windowsHide: true, env: envFor(c) });
    let out = "", err = "";
    const t = setTimeout(() => { try { child.kill(); } catch {} bad(new Error("ChatGPT(Codex) 응답이 너무 오래 걸려 멈췄습니다.")); }, timeoutMs || 600000);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e) => { clearTimeout(t); bad(new Error("Codex 실행 실패: " + e.message)); });
    child.on("close", (code) => {
      clearTimeout(t);
      let last = "";
      try { last = fs.readFileSync(outFile, "utf8"); fs.unlinkSync(outFile); } catch {}
      const all = (err + "\n" + out).trim();
      if (!last.trim()) {
        if (/not logged in|login|unauthori|401|auth/i.test(all)) return bad(new Error("Codex에 ChatGPT 계정으로 로그인하지 않았습니다. 진행 단계의 ChatGPT 카드에서 [ChatGPT 로그인]을 눌러 주세요."));
        if (/usage limit|rate limit|limit reached|quota/i.test(all)) return bad(new Error("ChatGPT 구독 사용 한도에 도달했습니다. 한도가 풀린 뒤 다시 시도하세요."));
        return bad(new Error("ChatGPT(Codex) 오류(" + code + "): " + (all.split(/\r?\n/).filter(Boolean).slice(-3).join(" / ").slice(0, 300) || "응답 없음")));
      }
      ok(last);
    });
    child.stdin.end(prompt, "utf8");
    if (onLog) onLog("ChatGPT(Codex)가 작업 중입니다…");
  }).finally(() => { active--; if (running === p) running = null; });
  running = p;
  return p;
}

// newest image Codex wrote under its generated_images folder after `since`
function newestGenerated(since) {
  const root = path.join(codexHome(), "generated_images");
  let best = null;
  const walk = (d, depth) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (e.isFile() && IMG.test(e.name)) {
        const m = fs.statSync(p).mtimeMs;
        if (m >= since - 2000 && (!best || m > best.m)) best = { p, m };
      }
    }
  };
  walk(root, 0);
  return best && best.p;
}

async function image(prompt, { refs, ratio, onLog } = {}) {
  const since = Date.now();
  const ask = [
    "Use your built-in image generation tool (GPT Image 2) to create exactly ONE image. Do not write code, do not call any API, do not create files yourself.",
    "Aspect ratio: " + (ratio || "16:9") + " landscape, as large as the tool allows.",
    refs && refs.length ? "Use the attached image(s) as style and composition references." : "",
    "No text, no letters, no logos, no real people's faces.",
    "Image prompt: " + prompt,
    "When done, reply with only the word DONE.",
  ].filter(Boolean).join("\n");
  let release; const prev = imgLock; imgLock = new Promise((r) => (release = r)); await prev.catch(() => {});
  let last, file;
  try { last = await exec(ask, { images: refs, onLog, timeoutMs: 600000 }); file = newestGenerated(since); } finally { release(); }
  if (!file) throw new Error("ChatGPT가 이미지를 만들지 못했습니다. (" + String(last).trim().slice(0, 160) + ")");
  return { buffer: fs.readFileSync(file), ext: path.extname(file).toLowerCase() || ".png", file };
}

// ChatGPT 사용률(5시간·주간 한도) — codex app-server에 물어본다
function rateLimits() {
  const c = findCodex();
  if (!c) return Promise.resolve(null);
  return new Promise((ok) => {
    let buf = "", done = false;
    const child = spawn(c.cmd, c.pre.concat(["app-server"]), { windowsHide: true, env: envFor(c) });
    const finish = (v) => { if (done) return; done = true; try { child.kill(); } catch {} ok(v); };
    const t = setTimeout(() => finish(null), 20000);
    const send = (o) => { try { child.stdin.write(JSON.stringify(o) + "\n"); } catch {} };
    let account = null;
    child.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.id === 1) { send({ jsonrpc: "2.0", method: "initialized" }); send({ jsonrpc: "2.0", id: 3, method: "account/read", params: {} }); send({ jsonrpc: "2.0", id: 2, method: "account/rateLimits/read" }); }
        if (m.id === 3 && m.result) account = m.result.account || null;
        if (m.id === 2) { clearTimeout(t); finish(m.error ? { error: m.error.message } : Object.assign(parseLimits(m.result), { plan: account && (account.planType || account.plan || "") })); }
      }
    });
    child.on("error", () => finish(null));
    child.on("close", () => finish(null));
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { clientInfo: { name: "hyperstudio", title: "HyperStudio", version: "1" } } });
  });
}
// 응답 모양이 버전마다 조금씩 달라서, usedPercent가 있는 묶음을 찾아 짧은 창(5시간)·긴 창(주간)으로 나눈다
function parseLimits(res) {
  const found = [];
  const walk = (o, key) => {
    if (!o || typeof o !== "object") return;
    const used = o.usedPercent != null ? o.usedPercent : o.used_percent;
    if (used != null) {
      const mins = o.windowDurationMins || o.window_minutes || o.windowMinutes || null;
      const reset = o.resetsAt || o.resets_at || null;
      found.push({ key, usedPercent: Number(used), windowMins: mins, resetsAt: reset });
      return;
    }
    for (const [k, v] of Object.entries(o)) walk(v, k);
  };
  walk(res, "");
  found.sort((a, b) => (a.windowMins || (a.key === "primary" ? 1 : 9e9)) - (b.windowMins || (b.key === "primary" ? 1 : 9e9)));
  return { primary: found[0] || null, secondary: found[1] || null };
}

module.exports = { findCodex, status, statusAsync, exec, gptModel, image, codexHome, login, cancelLogin, install, rateLimits };
