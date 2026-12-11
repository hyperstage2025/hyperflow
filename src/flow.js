// Google Flow automation: drives a dedicated Chrome (or Edge) window on this PC.
// The window uses its own profile under %APPDATA%\HyperStudio\flow-browser, so the user signs in to Google once there.
// Everything runs one step at a time (never two generations or two upscales at once).
const fs = require("fs");
const FLOW_MODELS = ["Nano Banana 2.1", "Nano Banana 3", "Nano Banana 2 Lite"]; // 2026-12 Flow 메뉴 기준 (Pro는 빠짐) — 실제 목록은 자동 업데이트가 Flow 화면에서 읽는다
// 영상 모델: 기본은 Veo 3.1 Lite (Flow 메뉴 이름이 'Veo 3.1 - Lite'처럼 조금씩 달라서 패턴으로 찾는다)
const VIDEO_MODELS = [
  { id: "Veo 3.1 Lite", re: /Veo\s*3\.1\W*Lite/i },
  { id: "Omni 1.2 Flash", re: /Omni\s*1\.2\W*Flash/i },
  { id: "Veo 3.1 Fast", re: /Veo\s*3\.1\W*Fast/i },
  { id: "Veo 3.1 Quality", re: /Veo\s*3\.1\W*(Quality|품질)/i },
];
const DEFAULT_VIDEO_MODEL = "Veo 3.1 Lite";
function videoModelOf(t) { t = String(t || ""); const m = VIDEO_MODELS.find((x) => x.re.test(t)); return m ? m.id : ""; }
const DEFAULT_MODEL = "Nano Banana 2.1";
const FLOW_HOME_ORIGIN = "https://flow.google.com"; // 2026-12: labs.google/fx/tools/flow → flow.google.com 으로 옮겨짐
// Nano Banana 3: Flow 메뉴 이름이 "Nano Banana 3" / "Nano Banana 3 Pro" 등으로 나올 수 있어 3이 들어가면 모두 같은 선택지로 본다
function modelOf(t) { const m = /Nano Banana(?:\s+(?:\d+(?:\.\d+)?|Pro))?(?:\s+(?:Lite|Pro))?/i.exec(String(t || "")); return m ? m[0].replace(/\s+/g, " ").trim() : ""; }
const path = require("path");
const os = require("os");
const https = require("https");
const { spawn } = require("child_process");
const { CDP, getJson } = require("./cdp");

const PORT = Number(process.env.HS_FLOW_PORT) || 9333;
const FLOW_HOME = process.env.HS_FLOW_HOME || "https://flow.google.com/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function profileDir() {
  const d = require("./platform").appDataDir("flow-browser");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function findBrowser() {
  if (process.env.HS_BROWSER && fs.existsSync(process.env.HS_BROWSER)) return process.env.HS_BROWSER;
  const env = process.env;
  const c = [];
  if (process.platform === "win32") {
    for (const base of [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA]) {
      if (base) c.push(path.join(base, "Google", "Chrome", "Application", "chrome.exe"));
    }
    for (const base of [env["PROGRAMFILES(X86)"], env.PROGRAMFILES]) {
      if (base) c.push(path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"));
    }
  } else {
    const home = os.homedir();
    c.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", path.join(home, "Applications", "Google Chrome.app", "Contents", "MacOS", "Google Chrome"),
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser");
  }
  return c.find((p) => fs.existsSync(p)) || null;
}

// the page-side helpers every step uses; injected once per evaluate
const PAGE_LIB = `
const __q = (s, r) => (r || document).querySelector(s);
const __qa = (s, r) => Array.from((r || document).querySelectorAll(s));
const __label = (b) => (b.getAttribute('aria-label') || b.innerText || '').trim();
const __btn = (label, root) => __qa('button', root).find((b) => __label(b) === label && b.offsetParent !== null) || __qa('button', root).find((b) => __label(b) === label);
const __box = () => __q('[aria-label="무엇을 만들고 싶으신가요?"]');
// "소재 추가" picker: wide window = popover panel (no role=dialog), narrow window = mobile dialog
const __picker = () => __q('flow-add-menu-popover-content') || __q('.add-menu-popover-container') || __q('[role=dialog][aria-label*="애셋"]') || __q('[role=dialog]');
const __pickBtn = (re) => { const p = __picker(); return p ? __qa('button', p).find((b) => re.test(__label(b).replace(/\\s+/g, ' '))) : null; };
const __tile = (id) => { const el = __q('img[data-media-id="' + id + '"]') || __q('[data-media-id="' + id + '"]') || __qa('video').find((v) => __vkey(v) === id); return el ? (el.closest('flow-image-tile') || el.closest('flow-video-tile') || el.closest('flow-grid-tile-container') || el.closest('[data-media-id]') || el.parentElement) : null; };
// a video result: its media id (from the tile) or, if the tile has none, its address
const __vsrc = (v) => v.currentSrc || v.src || ((v.querySelector('source') || {}).src) || '';
const __vkey = (v) => { const box = v.closest('flow-video-tile, flow-grid-tile-container'); const h = v.closest('[data-media-id]') || (box && box.querySelector('[data-media-id]')); const id = h && h.getAttribute('data-media-id'); if (id) return id; const s = __vsrc(v); return s ? 'src:' + s.split('?')[0].slice(-80) : ''; };
`;

// 분홍 버튼: Flow의 대화상자·팝업(브라우저 최상단 층)이 버튼을 덮거나 화면을 '누를 수 없게' 만들어도 눌리도록
//  - 버튼을 팝오버(최상단 층)로 띄우고 1초마다 다시 맨 위로 올린다
//  - 클릭은 버튼 자체가 아니라 창 전체에서 가장 먼저 받아, 누른 위치가 버튼 안인지로 판단한다
const PICK_HOOK = `(() => {
  if (window.__hsPickHook) return true; window.__hsPickHook = 1;
  const hit = (e) => { const d = document.getElementById('__hsPick'); if (!d) return false; const r = d.getBoundingClientRect(); const x = e.clientX, y = e.clientY; return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  const mark = (e) => { if (!hit(e)) return; e.preventDefault(); e.stopImmediatePropagation(); window.__hsPicked = Date.now(); try { sessionStorage.setItem('__hsPicked', '1'); } catch (x) {} const d = document.getElementById('__hsPick'); if (d) { d.textContent = '✓ 지정됨 — 하이퍼 플로우로 돌아가세요'; d.style.background = '#22a565'; setTimeout(() => { try { sessionStorage.removeItem('__hsArm'); } catch (x) {} const z = document.getElementById('__hsPick'); if (z) { try { if (z.hidePopover) z.hidePopover(); } catch (x) {} z.remove(); } if (window.__hsPickTop) { clearInterval(window.__hsPickTop); window.__hsPickTop = 0; } }, 3500); } };
  for (const t of ['pointerdown', 'mousedown', 'click', 'touchstart']) window.addEventListener(t, mark, true);
  return true;
})()`;
const PICK_JS = `(() => {
  ${PICK_HOOK};
  let d = document.getElementById('__hsPick');
  if (!d) {
    d = document.createElement('div'); d.id = '__hsPick';
    d.textContent = '하이퍼 플로우 · 이 창에서 생성하기';
    Object.assign(d.style, { position: 'fixed', top: '14px', left: '50%', right: 'auto', bottom: 'auto', margin: '0', border: '0', transform: 'translateX(-50%)', zIndex: '2147483647', background: '#ff4d8d', color: '#fff',
      font: '600 15px/1.2 system-ui, sans-serif', padding: '13px 20px', borderRadius: '999px', boxShadow: '0 8px 28px rgba(0,0,0,.4)', cursor: 'pointer', userSelect: 'none', pointerEvents: 'auto', inset: '14px auto auto 50%' });
    try { d.setAttribute('popover', 'manual'); } catch (e) {}
    (document.body || document.documentElement).appendChild(d);
  }
  const top = () => { try { if (d.hidePopover && d.matches(':popover-open')) d.hidePopover(); if (d.showPopover) d.showPopover(); } catch (e) {} };
  top();
  if (!window.__hsPickTop) window.__hsPickTop = setInterval(() => { const x = document.getElementById('__hsPick'); if (!x) { clearInterval(window.__hsPickTop); window.__hsPickTop = 0; return; } try { if (x.hidePopover && x.matches(':popover-open')) x.hidePopover(); if (x.showPopover) x.showPopover(); } catch (e) {} }, 1000);
  return true;
})()`;
const PIN_JS = `(() => {
  if (document.getElementById('__hsPin')) return true;
  const d = document.createElement('div'); d.id = '__hsPin';
  d.textContent = '● 하이퍼 플로우 생성 위치';
  Object.assign(d.style, { position: 'fixed', left: '10px', bottom: '10px', zIndex: '2147483647', background: 'rgba(20,20,24,.82)', color: '#ff8fb5',
    font: '600 12px/1 system-ui, sans-serif', padding: '7px 10px', borderRadius: '8px', pointerEvents: 'none' });
  (document.body || document.documentElement).appendChild(d); return true;
})()`;

class Flow {
  constructor(log) {
    this.log = log || (() => {});
    this.cdp = null; this.session = null; this.targetId = null; this.proc = null;
    this.pinned = null;        // targetId of the tab the user chose with "여기서 생성"
    this.pickSessions = {};    // targetId -> sessionId while the pick buttons are shown
    this.dlDir = path.join(os.tmpdir(), "hyperstudio-flow-dl");
    fs.mkdirSync(this.dlDir, { recursive: true });
  }

  // ---------- browser ----------
  async alive() {
    try { await getJson(PORT, "/json/version"); return true; } catch { return false; }
  }
  async launch(url, opt) {
    if (await this.alive()) {
      // 사일런트로 숨겨 돌던 브라우저를 '라이브'로 바꿨으면, 쉬는 동안 보이는 창으로 다시 연다
      // 반대로 '사일런트'인데 보이는 창이 떠 있으면, 쉬는 동안 숨은 브라우저로 바꿔 연다 (창을 닫아도 작업이 끊기지 않게)
      const wantHidden = this.windowMode === "back" && !this.needLogin && !process.env.HS_FLOW_NO_HIDDEN;
      const picking = this.armedAt && Date.now() - this.armedAt < 600000; // 사용자가 창에서 고르는 중이면 건드리지 않음
      const looking = !this.headless && this.userOpenAt && Date.now() - this.userOpenAt < 900000; // 사용자가 직접 연 창(로그인·보기)은 15분 동안 닫지 않는다
      if (!(this.busyCount > 0) && !picking && !looking && ((this.headless && !wantHidden) || (!this.headless && wantHidden))) { await this.shutdown(); } else return;
    }
    const quiet = !!(opt && opt.quiet); // 글·기획만 할 때: 창을 띄우지 않고 최소화로 켠다
    const exe = findBrowser();
    if (!exe) throw new Error("크롬 또는 엣지를 찾지 못했습니다. 크롬을 설치해 주세요.");
    const args = ["--remote-debugging-port=" + PORT, "--user-data-dir=" + profileDir(), "--no-first-run", "--no-default-browser-check",
      "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--window-size=1500,1000", url || FLOW_HOME];
    // 맥: 숨은 브라우저와 보이는 창이 같은 로그인 정보를 읽도록 쿠키 암호 열쇠를 하나로 맞춘다 (전용 프로필이라 다른 크롬에는 영향 없음)
    if (process.platform === "darwin") args.unshift("--use-mock-keychain", "--password-store=basic");
    // 사일런트 모드: 창이 아예 없는 숨은 브라우저(같은 로그인 프로필) — 사용자가 닫을 창이 없어서 작업이 끊기지 않는다
    this.headless = !!(process.env.HS_FLOW_HEADLESS || (this.windowMode === "back" && !this.needLogin && !process.env.HS_FLOW_NO_HIDDEN));
    if (this.headless) args.unshift("--headless=new");
    else if (!this.needLogin && (quiet || this.windowMode === "back")) args.unshift("--start-minimized");
    this.proc = spawn(exe, args, { detached: true, stdio: "ignore" });
    this.proc.unref();
    for (let i = 0; i < 40; i++) { await sleep(500); if (await this.alive()) return; }
    throw new Error("브라우저를 열었지만 연결되지 않았습니다. 이미 같은 프로필의 창이 열려 있다면 닫고 다시 시도하세요.");
  }
  async shutdown() {
    try { await this.connect(); await this.cdp.send("Browser.close"); } catch {}
    this.cdp = null; this.session = null; this.targetId = null;
    for (let i = 0; i < 20 && (await this.alive()); i++) await sleep(300);
  }
  // 작업 중에 Flow 창·탭을 닫아 버려도: 숨은 브라우저로 다시 열어 같은 단계를 한 번 더 한다
  async revive(fn, what) {
    const base = this.isWorker ? Object.getPrototypeOf(this) : this;
    base.busyCount = (base.busyCount || 0) + 1;
    try {
      this.submitted = false;
      try { return await fn(); }
      catch (e) {
        const lost = /Target closed|closed|No target|Session with given id|not found|ECONNREFUSED|WebSocket|connect|브라우저를 열었지만/i.test(String(e && e.message || e)) || !(await this.alive());
        if (!lost) throw e;
        // 이미 생성 요청을 보낸 뒤에 닫혔으면 다시 보내지 않는다 (크레딧 두 번 쓰지 않게) — 결과는 Flow 프로젝트에 남아 있다
        if (this.submitted) throw new Error("작업 중에 Flow 창이 닫혀 결과를 받아 오지 못했어요. 생성은 이미 요청돼서 Flow 프로젝트에 결과가 남아 있어요 — '상태 새로고침'으로 가져오거나 다시 실행해 주세요.");
        this.log("· Flow 창이 닫혔어요. " + (base.windowMode === "back" ? "숨은 창으로 다시 열어" : "다시 열어") + " 이어서 진행해요" + (what ? " (" + what + ")" : ""));
        this.session = null; this.targetId = null; base.cdp = null; base.session = null; base.targetId = null;
        if (!(await this.alive())) await base.launch(this.pinnedUrl || base.pinnedUrl || FLOW_HOME, { quiet: true });
        return await fn();
      }
    } finally { base.busyCount = Math.max(0, (base.busyCount || 1) - 1); }
  }
  async connect() {
    if (this.cdp && !this.cdp.closed) return this.cdp;
    this.cdp = await CDP.connect(PORT);
    if (this.headless) { try { const v = await this.cdp.send("Browser.getVersion"); this.ua = String(v.userAgent || "").replace(/HeadlessChrome/g, "Chrome"); } catch {} }
    this.session = null; this.targetId = null;
    this.cdp.on("close", () => { this.cdp = null; this.session = null; });
    this.cdp.on("Target.detachedFromTarget", (p) => { if (p.sessionId === this.session) this.session = null; });
    await this.cdp.send("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: this.dlDir, eventsEnabled: true });
    return this.cdp;
  }
  // 작업 창 보기 방식: show = 내 화면에 띄워 보면서(직접 이어받기 가능) · back = 최소화해 두고 뒤에서 (화면을 가리지 않음)
  async setWindowMode(mode) {
    this.windowMode = mode === "back" ? "back" : "show";
    if (await this.alive()) {
      if (!(this.busyCount > 0) && this.headless !== (this.windowMode === "back")) { const u = this.pinnedUrl; await this.shutdown(); await this.launch(u || FLOW_HOME, { quiet: true }).catch(() => {}); } // 쉬는 중이면 바로 바꿔 연다
      else { await this.connect(); await this.applyWindowMode(true); }
    }
    return this.windowMode;
  }
  // 사용자가 '열기·로그인'을 눌렀을 때: 무조건 보이는 창으로 바로 띄운다
  // 숨은 브라우저로 생성 중이면 그 작업이 끊기지 않게 끝나는 대로 연다 (waiting: true 를 돌려줌)
  async showForUser(url) {
    this.userOpenAt = Date.now();
    if ((await this.alive()) && this.headless) {
      if (this.busyCount > 0) {
        if (!this._showWait) this._showWait = (async () => { for (let i = 0; i < 600 && this.busyCount > 0; i++) await sleep(1000); this._showWait = null; await this.showForUser(url); })().catch(() => { this._showWait = null; });
        return { waiting: true };
      }
      await this.shutdown();
    }
    if (!(await this.alive())) { this.needLogin = true; try { await this.launch(url || this.pinnedUrl || FLOW_HOME); } finally { this.needLogin = false; } this.userOpenAt = Date.now(); }
    await this.connect();
    await this.showNow();
    return { waiting: false };
  }
  // 로그인 등 사람이 봐야 할 때: 창을 보통 크기로 앞으로 꺼낸다
  async showNow() {
    if (this.headless || !this.cdp) return;
    try { const { targetInfos } = await this.cdp.send("Target.getTargets"); const tid = this.targetId || (targetInfos.find((x) => x.type === "page") || {}).targetId; if (!tid) return; const w = await this.cdp.send("Browser.getWindowForTarget", { targetId: tid }); await this.cdp.send("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } }); } catch {}
    try { await this.send("Page.bringToFront", {}); } catch {}
  }
  async applyWindowMode(force) {
    if (this.headless) return; // 숨은 브라우저는 창이 없다
    if (this.needLogin) return; // 로그인 창은 줄이지 않는다
    if (!this.cdp || !this.targetId) { if (!force) return; }
    const { targetInfos } = await this.cdp.send("Target.getTargets");
    const tid = this.targetId || (targetInfos.find((x) => x.type === "page") || {}).targetId; if (!tid) return;
    const w = await this.cdp.send("Browser.getWindowForTarget", { targetId: tid });
    const want = this.windowMode === "back" ? "minimized" : "normal";
    if (!force && w.bounds && w.bounds.windowState === want) return;
    if (!force && this.windowMode !== "back") return; // 보기 모드는 사용자가 창을 옮기거나 줄여도 그대로 둔다
    await this.cdp.send("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: want } });
  }
  // 동시 작업용 일꾼: 같은 브라우저(같은 로그인)에서 자기 탭 하나를 따로 열어 쓴다 → 다른 작업을 기다리지 않는다
  worker(tag) {
    const base = this, w = Object.create(this);
    Object.assign(w, { isWorker: true, tag: tag || "", session: null, targetId: null, pinned: null, pinnedUrl: null, pickSessions: {}, step: "" });
    w.launch = (u, o) => base.launch(u, o);
    w.connect = () => base.connect();
    w.applyWindowMode = async () => {};
    w.setWindowMode = async (m) => base.setWindowMode(m);
    w.page = async function (wantUrl) {
      const cdp = await base.connect();
      if (this.targetId) { const { targetInfos } = await cdp.send("Target.getTargets"); if (!targetInfos.some((t) => t.targetId === this.targetId)) { this.targetId = null; this.session = null; } }
      if (!this.targetId) {
        const r = await cdp.send("Target.createTarget", { url: wantUrl || base.pinnedUrl || FLOW_HOME, background: true });
        this.targetId = r.targetId; this.session = null; await sleep(3500);
      }
      if (this.session && this.cdpRef === cdp) return this.session;
      const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: this.targetId, flatten: true });
      this.session = sessionId; this.cdpRef = cdp;
      cdp.on("Target.detachedFromTarget", (p) => { if (p.sessionId === this.session) this.session = null; });
      await this.send("Page.enable"); await this.send("Runtime.enable"); await this.send("DOM.enable");
      if (base.headless && base.ua) await this.send("Network.setUserAgentOverride", { userAgent: base.ua }).catch(() => {});
      await this.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
      return sessionId;
    };
    w.close = async function () { const t = this.targetId; this.targetId = null; this.session = null; if (t && base.cdp) await base.cdp.send("Target.closeTarget", { targetId: t }).catch(() => {}); };
    return w;
  }
  // attach to the Flow tab (prefer one already on wantUrl); open one if none
  async page(wantUrl) {
    await this.connect();
    const { targetInfos } = await this.cdp.send("Target.getTargets");
    const pages = targetInfos.filter((t) => t.type === "page");
    // 프로젝트마다 자기 Flow 창: 주소가 정해져 있으면 그 주소의 탭이 먼저 (예전에 '지정 탭'으로 고른 탭이 다른 프로젝트 것이면 쓰지 않는다)
    const pinT = this.pinned && pages.find((p) => p.targetId === this.pinned);
    let t = (wantUrl && pages.find((p) => p.url.startsWith(wantUrl))) || (pinT && (!wantUrl || pinT.url.startsWith(wantUrl)) ? pinT : null) || pages.find((p) => /labs\.google\/fx\/.*flow|flow\.google/.test(p.url)) || pages.find((p) => !/runwayml\.com|gemini\.google\.com/.test(p.url));
    if (this.pinned && t && t.targetId !== this.pinned) this.pinned = null; // the chosen tab was closed
    if (!t) { const r = await this.cdp.send("Target.createTarget", { url: wantUrl || FLOW_HOME }); t = { targetId: r.targetId, url: wantUrl || FLOW_HOME }; }
    if (this.session && this.targetId === t.targetId) return this.session;
    const { sessionId } = await this.cdp.send("Target.attachToTarget", { targetId: t.targetId, flatten: true });
    this.session = sessionId; this.targetId = t.targetId;
    await this.send("Page.enable"); await this.send("Runtime.enable"); await this.send("DOM.enable");
    if (this.headless && this.ua) await this.send("Network.setUserAgentOverride", { userAgent: this.ua }).catch(() => {});
    if (this.windowMode !== "back") await this.cdp.send("Target.activateTarget", { targetId: t.targetId }).catch(() => {});
    await this.applyWindowMode().catch(() => {});
    return sessionId;
  }
  send(method, params, timeout) { return this.cdp.send(method, params, this.session, timeout); }

  async open(url) {
    await this.launch(url);
    await this.page(url);
    if (url) {
      const cur = await this.eval("location.href");
      if (!cur.startsWith(url)) await this.goto(url);
    }
    return this.status();
  }
  async goto(url) {
    const loaded = this.cdp.waitFor("Page.loadEventFired", (p, sid) => sid === this.session, 45000).catch(() => {});
    await this.send("Page.navigate", { url });
    await loaded; await sleep(2500);
  }

  // ---------- page helpers ----------
  async eval(expr, timeout) { return this.run("return (" + expr + ");", timeout); }
  // body is a function body run in the page; must `return` its value
  async run(body, timeout) {
    const r = await this.send("Runtime.evaluate", { expression: "(async () => {\n" + PAGE_LIB + "\n" + body + "\n})()", awaitPromise: true, returnByValue: true, userGesture: true }, timeout || 60000);
    if (r.exceptionDetails) throw new Error("Flow 화면 처리 오류: " + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).split("\n")[0]);
    return r.result.value;
  }
  async waitUntil(body, ms, every) {
    const end = Date.now() + ms;
    for (;;) {
      const v = await this.run(body);
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(every || 500);
    }
  }
  // a real (trusted) mouse click on the element the expression finds
  async click(findExpr, what) {
    const rect = await this.run("const el = (" + findExpr + "); if (!el) return null; el.scrollIntoView({block:'center', inline:'center'}); await new Promise(r=>setTimeout(r,250)); const b = el.getBoundingClientRect(); return {x: b.left + b.width/2, y: b.top + b.height/2, w: b.width, h: b.height};");
    if (!rect || !rect.w) throw new Error("Flow 화면에서 '" + (what || "버튼") + "'을(를) 찾지 못했습니다. Flow 화면이 바뀌었을 수 있습니다.");
    const base = { x: rect.x, y: rect.y, button: "left", clickCount: 1 };
    await this.send("Input.dispatchMouseEvent", Object.assign({}, base, { type: "mouseMoved", button: "none" }));
    await sleep(80);
    await this.send("Input.dispatchMouseEvent", Object.assign({}, base, { type: "mousePressed" }));
    await sleep(60);
    await this.send("Input.dispatchMouseEvent", Object.assign({}, base, { type: "mouseReleased" }));
    await sleep(250);
  }

  // ---------- state ----------
  async status() {
    const running = await this.alive();
    if (!running) return { running: false };
    try {
      await this.page();
      const s = await this.run(`
        const box = __box();
        const set = __qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거');
        const signIn = /accounts\\.google\\.com/.test(location.href) || !!__qa('a,button').find((b) => /^(로그인|Sign in)$/.test(__label(b)));
        return { url: location.href, title: document.title, project: /\\/project\\//.test(location.pathname), ready: !!box, settings: set ? set.innerText.replace(/\\s+/g, ' ').trim() : '', signIn };`);
      return Object.assign({ running: true }, s);
    } catch (e) {
      return { running: true, error: e.message };
    }
  }
  async currentUrl() { await this.page(); return this.eval("location.href"); }

  // model / ratio / count shown on the settings button, e.g. "🍌 Nano Banana 2.1 crop_16_9 x2"
  parseSettings(text) {
    const count = Number((/x(\d)\b/.exec(text || "") || [])[1]) || 1;
    const model = modelOf(text);
    const vmodel = videoModelOf(text);
    // 비율: 숫자 표기(16:9)가 있으면 그걸 믿고, 없으면 아이콘 이름(crop_16_9 · crop_landscape …). Flow가 아이콘을 바꿔도 숫자로 맞춘다
    const num = /\b(16:9|9:16|4:3|3:4|1:1)\b/.exec(text || ""), NUM = { "16:9": "16_9", "9:16": "9_16", "4:3": "landscape", "3:4": "portrait", "1:1": "square" };
    const crop = num ? NUM[num[1]] : (/crop_(16_9|9_16|square|portrait|landscape|4_3|3_4|1_1)/.exec(text || "") || [])[1] || "";
    return { text, count, model, vmodel, crop, video: /^\s*(동영상|video)/i.test(text || "") || (!!vmodel && !model), nano21: model === "Nano Banana 2.1", pro: model === "Nano Banana Pro" };
  }

  // Flow 설정 패널에서 이미지 모드 + 원하는 모델로 맞춘다 (설정 트리거 → 이미지 → 모델 제품군 선택 → 메뉴 항목)
  async ensureModel(model) {
    // Flow 메뉴에 새 모델이 생기면(자동 업데이트로 알게 된 것 포함) 이름 그대로 고를 수 있게 — 목록에 없으면 Flow가 알려 준다
    model = /^Nano Banana\b/i.test(String(model || "")) ? String(model).trim() : DEFAULT_MODEL;
    let set = this.parseSettings((await this.status()).settings);
    if (set.model === model && !set.video) return set;
    this.step = "모델을 " + model + "로 맞추는 중";
    this.log("· " + this.step);
    const res = await this.run(`
      const S = (ms) => new Promise((r) => setTimeout(r, ms));
      const want = ${JSON.stringify(model)};
      const trig = __qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거');
      if (!trig) return '설정 버튼을 찾지 못했습니다';
      const ov = () => document.querySelector('.cdk-overlay-container') || document.body;
      const findBtn = (fn) => [...ov().querySelectorAll('button')].find(fn);
      let modelBtn = findBtn((b) => b.getAttribute('aria-label') === '모델 제품군 선택');
      if (!modelBtn) { trig.click(); await S(700); }
      const img = findBtn((b) => b.getAttribute('role') === 'radio' && /이미지/.test(b.innerText));
      if (img && img.getAttribute('aria-checked') !== 'true') { img.click(); await S(700); }
      modelBtn = findBtn((b) => b.getAttribute('aria-label') === '모델 제품군 선택');
      if (!modelBtn) return '모델 선택 버튼을 찾지 못했습니다';
      const norm = (t) => (t || '').replace(/\\s+/g, ' ').trim();
      const label = (t) => { const m = /Nano Banana(?:\\s+(?:\\d+(?:\\.\\d+)?|Pro))?(?:\\s+(?:Lite|Pro))?/i.exec(norm(t)); return m ? m[0].replace(/\\s+/g, ' ').trim() : norm(t); };
      if (label(modelBtn.innerText) !== want) {
        modelBtn.click(); await S(700);
        const it = [...document.querySelectorAll('[role=menuitem], [role=menuitemradio], .mat-mdc-menu-item')].find((e) => label(e.innerText) === want);
        if (!it) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return '모델 목록에 ' + want + '이(가) 없습니다'; }
        it.click(); await S(800);
      }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await S(300);
      if (findBtn((b) => b.getAttribute('aria-label') === '모델 제품군 선택')) { trig.click(); await S(300); }
      return '';
    `);
    await this.closeDialogs().catch(() => {});
    set = this.parseSettings((await this.status()).settings);
    if (set.model !== model || set.video) throw new Error("Flow 모델을 " + model + "로 바꾸지 못했습니다" + (res ? " (" + res + ")" : "") + ". 현재: " + (set.text || "확인 불가") + ". Flow 창 설정에서 직접 바꾼 뒤 다시 실행하세요.");
    this.log("· 모델: " + model);
    return set;
  }

  // 프로젝트 비율(예 "16:9", "9:16", "21:9", "13680:540") → Flow가 가진 비율 중 가장 가까운 것
  flowCrop(ratio) {
    const m = String(ratio || "").split(/[:x×\/]/).map(Number);
    const r = m[0] > 0 && m[1] > 0 ? m[0] / m[1] : 16 / 9;
    const opts = [["16_9", 16 / 9], ["landscape", 4 / 3], ["square", 1], ["portrait", 3 / 4], ["9_16", 9 / 16]];
    // 아주 넓은 LED(21:9, 25:1 등)는 Flow 최대 가로 비율인 16:9로 만들고 납품 단계에서 맞춘다
    let best = opts[0], d = Infinity;
    for (const o of opts) { const x = Math.abs(Math.log(r / o[1])); if (x < d) { d = x; best = o; } }
    return best[0];
  }
  cropLabel(c) { return { "16_9": "16:9", landscape: "4:3", square: "1:1", portrait: "3:4", "9_16": "9:16", "4_3": "4:3", "3_4": "3:4", "1_1": "1:1" }[c] || c; }

  // 설정 패널을 열어 지금 골라진 비율 항목을 읽는다 → "16_9" | "landscape" | … (못 읽으면 "")
  async checkedRatio() {
    const t = await this.run(`
      const S = (ms) => new Promise((r) => setTimeout(r, ms));
      const trig = __qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거'); if (!trig) return '';
      const ov = () => document.querySelector('.cdk-overlay-container') || document.body;
      const isR = (el) => /crop_|\\b\\d+:\\d+\\b/.test((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || ''));
      let opened = false; if (![...ov().querySelectorAll('[role=radio], [role=tab], [role=option]')].some(isR)) { trig.click(); opened = true; await S(700); }
      const on = [...ov().querySelectorAll('[role=radio], [role=tab], [role=option], [role=menuitemradio]')].find((el) => isR(el) && (el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true'));
      const txt = on ? ((on.innerText || '') + ' ' + (on.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ') : '';
      if (opened) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await S(300); }
      return txt;
    `).catch(() => "");
    if (!t) return "";
    const m = /\b(16:9|9:16|4:3|3:4|1:1)\b/.exec(t); if (m) return { "16:9": "16_9", "9:16": "9_16", "4:3": "landscape", "3:4": "portrait", "1:1": "square" }[m[1]];
    return (/crop_(16_9|9_16|square|portrait|landscape)/.exec(t) || [])[1] || "";
  }
  // 설정 패널에서 화면 비율을 프로젝트 비율로 맞춘다 (이미지·영상 모드 공통)
  async ensureRatio(ratio) {
    if (!ratio) return;
    const want = this.flowCrop(ratio);
    const same = (c) => c === want || (want === "landscape" && c === "4_3") || (want === "portrait" && c === "3_4") || (want === "square" && c === "1_1");
    let set = this.parseSettings((await this.status()).settings);
    if (same(set.crop)) return set;
    // 아이콘만 보고 모를 때(crop_landscape 등): 설정 패널에서 실제로 골라진 비율을 읽어 확인한다
    if (set.crop && !/\d+:\d+/.test(set.text || "")) { const real = await this.checkedRatio().catch(() => ""); if (real && same(real)) { set.crop = real; return set; } }
    this.step = "화면 비율을 " + this.cropLabel(want) + "로 맞추는 중";
    this.log("· " + this.step);
    const res = await this.run(`
      const S = (ms) => new Promise((r) => setTimeout(r, ms));
      const want = ${JSON.stringify(want)};
      const alias = { landscape: ['landscape', '4_3', '4:3'], portrait: ['portrait', '3_4', '3:4'], square: ['square', '1_1', '1:1'], '16_9': ['16_9', '16:9'], '9_16': ['9_16', '9:16'] }[want];
      const hit = (el) => { const t = ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\\s+/g, ' '); return alias.some((a) => a.includes(':') ? t.includes(a) : t.includes('crop_' + a)); };
      const trig = __qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거');
      if (!trig) return '설정 버튼을 찾지 못했습니다';
      const ov = () => document.querySelector('.cdk-overlay-container') || document.body;
      const cands = () => [...ov().querySelectorAll('button, [role=radio], [role=tab], [role=option], [role=menuitem], [role=menuitemradio]')];
      const isRatioCtl = (el) => /crop_|\\b\\d+:\\d+\\b|비율|aspect/i.test((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || ''));
      if (!cands().some(isRatioCtl)) { trig.click(); await S(700); }
      let opt = cands().find((el) => hit(el) && (el.getAttribute('role') === 'radio' || el.getAttribute('role') === 'tab' || el.getAttribute('role') === 'option' || /menuitem/.test(el.getAttribute('role') || '')));
      if (!opt) {
        // 비율이 드롭다운 안에 있는 경우: 비율 버튼을 열고 항목을 고른다
        const dd = cands().find((el) => el.getAttribute('aria-haspopup') && isRatioCtl(el));
        if (dd) { dd.click(); await S(600); opt = [...document.querySelectorAll('[role=menuitem], [role=menuitemradio], [role=option], .mat-mdc-menu-item, button')].find(hit); }
      }
      if (!opt) { const seen = cands().filter(isRatioCtl).map((e) => (e.innerText || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim()).slice(0, 8); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return '비율 항목을 찾지 못했습니다 (' + seen.join(' / ') + ')'; }
      if (opt.getAttribute('aria-checked') !== 'true' && opt.getAttribute('aria-selected') !== 'true') { opt.click(); await S(700); }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await S(300);
      if (cands().some((b) => b.getAttribute('aria-label') === '모델 제품군 선택')) { trig.click(); await S(300); }
      return '';
    `);
    await this.closeDialogs().catch(() => {});
    set = this.parseSettings((await this.status()).settings);
    if (!same(set.crop)) { const real = await this.checkedRatio().catch(() => ""); if (real && same(real)) set.crop = real; }
    if (!same(set.crop)) throw new Error("Flow 화면 비율을 " + this.cropLabel(want) + "로 바꾸지 못했습니다" + (res ? " (" + res + ")" : "") + ". 현재: " + (set.text || "확인 불가") + ". Flow 창 설정에서 직접 바꾼 뒤 다시 실행하세요.");
    this.log("· 화면 비율: " + this.cropLabel(want));
    return set;
  }

  // ---- 생성 시작 감지 ----
  // Flow는 생성을 시작해도 프롬프트 칸이 비지 않고 버튼도 그대로일 때가 있다. 그래서 여러 신호를 함께 본다:
  //   진행률(예: 26%) 타일 수 · 프롬프트 기록 줄 수 · 타일 수 · 새 미디어 · 프롬프트 칸 비움 · 버튼 비활성
  async startSignals() {
    return this.run(`
      const vis = (e) => e.offsetParent !== null;
      const pct = __qa('div, span').filter((e) => e.childElementCount === 0 && /^\\s*\\d{1,3}\\s*%\\s*$/.test(e.textContent || '') && vis(e)).length;
      const rows = __qa('button').filter((b) => __label(b) === '프롬프트 재사용').length;
      const tiles = __qa('flow-image-tile, flow-video-tile, flow-grid-tile-container, [data-media-id]').length;
      const b = __box(), g = __btn('생성 시작');
      return { pct, rows, tiles, empty: !!(b && !(b.innerText || '').trim()), off: !!(g && (g.disabled || g.getAttribute('aria-disabled') === 'true')) };
    `).catch(() => ({ pct: 0, rows: 0, tiles: 0, empty: false, off: false }));
  }
  // Flow 사용량 한도 카드·알림 ("사용량 한도에 도달했습니다" 등) — 보이면 문구를 돌려준다
  async quotaHit() {
    const t = await this.run(`
      const vis = (e) => e.offsetParent !== null;
      const re = /(사용량\\s*한도[^.]{0,20}(도달|초과)|한도에\\s*도달|할당량을?\\s*(모두|초과)|usage\\s*limit|reached\\s*(your|the)\\s*(daily\\s*)?limit|quota\\s*(exceeded|reached)|out of credits|크레딧이\\s*부족)/i;
      const hit = __qa('[role=alert], [role=dialog], .mat-mdc-snack-bar-label, simple-snack-bar, div, p, span').filter((e) => vis(e) && e.childElementCount < 6 && re.test(e.innerText || '')).sort((a, b) => (a.innerText || '').length - (b.innerText || '').length)[0];
      return hit ? (hit.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 140) : '';
    `).catch(() => "");
    return t || "";
  }
  async throwIfQuota() { const q = await this.quotaHit(); if (q) throw Object.assign(new Error("사용량 한도 초과 — Flow: " + q), { code: "FLOW_QUOTA" }); }
  // 생성 버튼을 한 번 누르고 시작됐는지 본다. 진행 중인 타일이 하나라도 새로 생겼으면 절대 다시 누르지 않는다.
  async clickStart(newMedia) {
    const b0 = await this.startSignals();
    const changed = (x) => x.pct > b0.pct || x.rows > b0.rows || x.tiles > b0.tiles || x.empty || x.off;
    await this.click("__btn('생성 시작')", "생성 시작");
    for (let attempt = 0; attempt < 2; attempt++) {
      const end = Date.now() + (attempt ? 12000 : 20000);
      while (Date.now() < end) {
        await sleep(1000);
        await this.throwIfQuota(); // 한도 카드가 뜨면 '시작 안 됨'이 아니라 한도 초과로 바로 멈춘다
        if (changed(await this.startSignals())) return true;
        if (newMedia && (await newMedia().catch(() => false))) return true;
      }
      if (attempt) break;
      await this.throwIfQuota();
      // 다시 누르기 전에 한 번 더: 진행률 타일이 조금이라도 있으면(이번 요청일 수 있음) 누르지 않는다
      const now = await this.startSignals();
      if (now.pct > 0 || changed(now)) { this.log("· Flow에 진행 중인 생성이 보여서 다시 누르지 않습니다."); return true; }
      this.log("· 생성이 시작되지 않아 한 번 더 누릅니다.");
      await this.click("__btn('생성 시작')", "생성 시작");
    }
    await this.throwIfQuota();
    return false;
  }

  async ensureProject(url) {
    await this.launch(url);
    await this.page(url);
    const cur = await this.eval("location.href");
    // the user pinned this tab: work on whatever Flow project it shows, never navigate it away
    const pinnedProject = this.pinned && this.targetId === this.pinned && /\/project\//.test(cur) && (!url || cur.startsWith(url));
    if (pinnedProject) this.pinnedUrl = cur.split("?")[0];
    else if (!url) throw new Error("생성할 Flow 프로젝트가 정해지지 않았습니다. 진행 단계에서 '생성할 창 지정'을 눌러 주세요.");
    else if (!cur.startsWith(url)) await this.goto(url);
    const ok = await this.waitUntil("return !!__box();", 30000);
    if (!ok) {
      const st = await this.status();
      const lb = this.isWorker ? Object.getPrototypeOf(this) : this;
      // 로그인은 사람이 해야 하니 보이는 창으로 — 단, 30분에 한 번만 (창이 계속 저절로 뜨지 않게)
      if (st.signIn && lb.headless && !(lb.autoLoginAt && Date.now() - lb.autoLoginAt < 1800000)) { lb.autoLoginAt = Date.now(); lb.userOpenAt = Date.now(); lb.needLogin = true; await lb.shutdown(); try { await lb.launch(url); } finally { lb.needLogin = false; } }
      else if (st.signIn && this.windowMode === "back") { this.windowMode = "show"; await this.applyWindowMode(true).catch(() => {}); this.windowMode = "back"; }
      if (st.signIn) throw new Error("Flow 창에서 구글 로그인이 필요합니다. 열린 창에서 로그인한 뒤 다시 실행하세요.");
      throw new Error("Flow 프로젝트 화면이 열리지 않았습니다. 연결된 Flow 프로젝트 주소를 확인하세요.");
    }
  }

  async mediaIds() {
    return this.run("return __qa('img[data-media-id]').filter((i) => i.naturalWidth > 0).map((i) => i.getAttribute('data-media-id'));");
  }

  // ---------- prompt box ----------
  async clearPrompt() {
    await this.run(`
      const clear = __btn('프롬프트 지우기'); if (clear) { clear.click(); await new Promise(r=>setTimeout(r,400)); }
      for (let i = 0; i < 12; i++) {
        const box = __box(); if (!box) break;
        let area = box; for (let k = 0; k < 6 && area.parentElement; k++) area = area.parentElement;
        const chip = __qa('button', area).find((b) => /^(이미지 )?소재$/.test(b.getAttribute('aria-label') || ''));
        if (!chip) break; chip.click(); await new Promise(r=>setTimeout(r,300));
      }
      return true;`);
  }
  async chipCount() {
    return this.run("const box = __box(); if (!box) return 0; let a = box; for (let k = 0; k < 6 && a.parentElement; k++) a = a.parentElement; return __qa('button', a).filter((b) => /^(이미지 )?소재$/.test(b.getAttribute('aria-label') || '')).length;");
  }
  async openAssetDialog() {
    if (await this.run("return !!__picker();")) return;
    // 동영상 '프레임' 모드: 소재 추가 버튼 대신 '시작' 프레임 칸을 눌러 같은 선택 창을 연다
    const frame = await this.run("return !__btn('프롬프트 상자에 소재 추가') && !!__qa('button').find((b) => (b.innerText || '').trim() === '시작');").catch(() => false);
    if (frame) {
      await this.click("__qa('button').find((b) => (b.innerText || '').trim() === '시작')", "시작 프레임 칸");
      if (await this.waitUntil("return !!__picker();", 6000)) { await sleep(600); return; }
      throw new Error("Flow의 시작 프레임 선택 창이 열리지 않았습니다.");
    }
    await this.click("__btn('프롬프트 상자에 소재 추가')", "소재 추가 버튼");
    let ok = await this.waitUntil("return !!__picker();", 6000);
    if (!ok) { // second try with a script click (some builds ignore the first mouse click while loading)
      await this.run("const b = __btn('프롬프트 상자에 소재 추가'); if (b) b.click(); return true;");
      ok = await this.waitUntil("return !!__picker();", 6000);
    }
    if (!ok) throw new Error("Flow의 소재 선택 창이 열리지 않았습니다.");
    await sleep(600);
  }
  async closeDialogs() {
    // Flow 안내 배너(동의함/나중에)가 화면을 막으면 '나중에'로 닫는다
    // (화면에 고정된 배너는 offsetParent가 비어 있어 예전 검사로는 못 찾았다 → 실제 크기로 본다)
    await this.run("const vis = (x) => x.getClientRects().length > 0 && getComputedStyle(x).visibility !== 'hidden'; const b = __qa('button').find((x) => /^(나중에|Not now|Later|닫기|Dismiss)$/i.test(__label(x)) && vis(x) && !x.closest('[role=dialog][aria-label*=\"설정\"]') && __qa('button', x.parentElement || document).some((y) => /^(동의함|동의|Agree|I agree)$/i.test(__label(y)))); if (b) b.click(); return !!b;").catch(() => false);
    for (let i = 0; i < 2; i++) {
      if (!(await this.run("return !!__picker() || !!__q('.cdk-overlay-backdrop');").catch(() => false))) return;
      try {
        await this.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await this.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      } catch {}
      await sleep(350);
      await this.run("const p = __picker(); if (p) { const c = __qa('button', p).find((b) => /^(닫기|close)$/.test(__label(b))); if (c) c.click(); } const bd = __q('.cdk-overlay-backdrop'); if (bd) bd.click(); return true;").catch(() => {});
      await sleep(350);
    }
  }
  // attach a file from this PC as a reference (uploads it to the Flow project the first time)
  async attachFile(file) {
    file = asciiCopy(file); // the browser's file upload can drop paths with Korean letters
    const name = path.basename(file);
    const stem = name.replace(/\.[^.]+$/, "");
    const before = await this.chipCount();
    await this.openAssetDialog();
    const findOpt = "(__picker() ? __qa('[role=option]', __picker()) : []).find((o) => (o.innerText || '').trim().startsWith(" + JSON.stringify(stem) + "))";
    // narrow the list with the picker's search box (the list only draws what is on screen)
    try {
      await this.click("__picker() && (__q('input[aria-label=\"애셋 검색\"]', __picker()) || __q('input[type=text]', __picker()))", "애셋 검색");
      const focused = await this.run("const a = document.activeElement; return !!(a && a.tagName === 'INPUT' && __picker() && __picker().contains(a));");
      if (focused) { await this.send("Input.insertText", { text: stem }); await sleep(1200); }
    } catch {}
    let has = await this.run("return !!" + findOpt + ";");
    if (!has) {
      this.log("references 업로드: " + name);
      // the upload button opens the system file window; catch it and hand over the file directly
      await this.send("Page.setInterceptFileChooserDialog", { enabled: true });
      try {
        let ev = null;
        for (let k = 0; k < 2 && !ev; k++) {
          const chooser = this.cdp.waitFor("Page.fileChooserOpened", (p, sid) => sid === this.session, 8000);
          if (k === 0) await this.click("__pickBtn(/미디어 업로드|upload/)", "미디어 업로드");
          else await this.run("const b = __pickBtn(/미디어 업로드|upload/); if (b) b.click(); return true;");
          ev = await chooser.catch(() => null);
        }
        if (ev) await this.send("DOM.setFileInputFiles", { files: [file], backendNodeId: ev.backendNodeId });
        else {
          // older builds keep a hidden <input type=file>
          const { root } = await this.send("DOM.getDocument", { depth: -1, pierce: true });
          const { nodeId } = await this.send("DOM.querySelector", { nodeId: root.nodeId, selector: "input[type=file]" });
          if (!nodeId) throw new Error("Flow 업로드 창이 열리지 않았습니다: " + name);
          await this.send("DOM.setFileInputFiles", { files: [file], nodeId });
        }
      } finally {
        await this.send("Page.setInterceptFileChooserDialog", { enabled: false }).catch(() => {});
      }
      // wait for the upload: the asset appears in the picker, or Flow puts it on the prompt by itself
      const end = Date.now() + 120000;
      while (Date.now() < end && !has) {
        await sleep(1500);
        if ((await this.chipCount()) > before) { await this.closeDialogs(); return; }
        if (!(await this.run("return !!__picker();"))) await this.openAssetDialog().catch(() => {});
        has = await this.run("return !!" + findOpt + ";");
      }
      if (!has) throw new Error("references 업로드가 끝나지 않았습니다: " + name);
    }
    await this.addPickedToPrompt(findOpt, before, name);
  }
  // click the asset in the picker; newer Flow shows a preview first with a "프롬프트에 추가" button
  async addPickedToPrompt(findOpt, before, name) {
    const chips = "const box = __box(); if (!box) return 0; let a = box; for (let k = 0; k < 6 && a.parentElement; k++) a = a.parentElement; return __qa('button', a).filter((b) => /^(이미지 )?소재$/.test(b.getAttribute('aria-label') || '')).length;";
    await this.click(findOpt, "references 이미지");
    let ok = await this.waitUntil("return (function(){" + chips + "})() > " + before + " || !!__pickBtn(/프롬프트에 추가/);", 6000);
    if ((await this.run(chips)) <= before) {
      const addBtn = await this.run("return !!__pickBtn(/프롬프트에 추가/);");
      if (addBtn) await this.click("__pickBtn(/프롬프트에 추가/)", "프롬프트에 추가");
      else await this.run("const o = " + findOpt + "; if (o) o.dispatchEvent(new MouseEvent('dblclick', {bubbles: true})); return true;");
      ok = await this.waitUntil("return (function(){" + chips + "})() > " + before + ";", 8000);
    }
    await this.closeDialogs();
    if (!ok || (await this.run(chips)) <= before) throw new Error("레퍼런스를 프롬프트에 붙이지 못했습니다: " + name);
  }
  // Flow 화면에 있으면 그 이미지를, 없으면(다른 프로젝트·지워짐·목록에 안 그려짐) 이 PC의 파일을 올려서 붙인다
  async attachRef(r) {
    if (r.mediaId) {
      try { return await this.attachMedia(r.mediaId); }
      catch (e) {
        if (!r.file) throw e;
        await this.closeDialogs().catch(() => {});
        this.log("· Flow 화면에 그 이미지가 없어 이 PC의 파일을 올려서 붙입니다");
      }
    }
    return this.attachFile(r.file);
  }
  // 목록은 화면에 보이는 것만 그리므로, 없으면 위에서부터 내려 보며 찾는다
  async findTile(mediaId) {
    const has = "return !!__tile(" + JSON.stringify(mediaId) + ");";
    if (await this.run(has).catch(() => false)) return true;
    const scroller = "(() => { const c = [document.scrollingElement, ...__qa('div')].filter((x) => x && x.scrollHeight > x.clientHeight + 200 && /(auto|scroll)/.test(getComputedStyle(x).overflowY) || x === document.scrollingElement); return c.sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; })()";
    await this.run("const s = " + scroller + "; if (s) s.scrollTop = 0; return true;").catch(() => {});
    for (let i = 0; i < 40; i++) {
      await sleep(450);
      if (await this.run(has).catch(() => false)) return true;
      const end = await this.run("const s = " + scroller + "; if (!s) return true; const t = s.scrollTop; s.scrollTop = t + s.clientHeight * 0.8; return s.scrollTop === t;").catch(() => true);
      if (end) { await sleep(900); return !!(await this.run(has).catch(() => false)); }
    }
    return false;
  }
  // attach an image already in the Flow project (e.g. a hearted result) via its tile menu → 프롬프트에 추가
  async attachMedia(mediaId) {
    const before = await this.chipCount();
    await this.tileMenu(mediaId);
    await this.run("const m = __qa('[role=menuitem]').find((x) => /프롬프트에 추가/.test(x.innerText)); if (!m) throw new Error('프롬프트에 추가 메뉴 없음'); m.click(); return true;");
    const ok = await this.waitUntil("const box = __box(); if (!box) return false; let a = box; for (let k = 0; k < 6 && a.parentElement; k++) a = a.parentElement; return __qa('button', a).filter((b) => /^(이미지 )?소재$/.test(b.getAttribute('aria-label') || '')).length > " + before + ";", 8000);
    await this.closeDialogs();
    if (!ok) throw new Error("Flow 이미지를 references로 붙이지 못했습니다.");
  }
  async typePrompt(text) {
    await this.click("__box()", "프롬프트 입력칸");
    await this.send("Input.insertText", { text });
    await sleep(400);
    const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9가-힣]+/g, "");
    let got = await this.eval("(__box().innerText || __box().textContent || '')");
    if (!norm(got).includes(norm(text).slice(0, 24))) {
      // some editors ignore insertText until focused twice: focus with script and try once more
      await this.run("const b = __box(); b.focus(); const sel = getSelection(); sel.selectAllChildren(b); sel.collapseToEnd(); return true;");
      await this.send("Input.insertText", { text });
      await sleep(500);
      got = await this.eval("(__box().innerText || __box().textContent || '')");
      if (!norm(got).includes(norm(text).slice(0, 24))) throw new Error("프롬프트가 Flow 입력칸에 들어가지 않았습니다. (입력칸 내용: " + String(got).slice(0, 60) + ")");
    }
  }

  // ---------- generate ----------
  // refs: [{file} | {mediaId}] ; returns the new media ids
  async generate(o) { return this.revive(() => this._generate(o), "이미지 생성"); }
  async _generate({ url, prompt, refs, timeoutMs, model, ratio, res, think }) {
    await this.ensureProject(url);
    await this.closeDialogs();
    await this.ensureModel(model);
    if (/Nano Banana 3/i.test(String(model || "")) && (res || think)) { const r = await this.imageOptions({ res, think }); if (r) this.log("· Nano Banana 3 옵션 일부를 못 맞췄어요 (" + r + ")"); }
    const set = (await this.ensureRatio(ratio)) || this.parseSettings((await this.status()).settings);
    this.step = "프롬프트 비우기";
    this.refFailed = 0;
    await this.clearPrompt();
    let k = 0;
    for (const r of refs || []) {
      this.step = "references 붙이기 " + ++k + "/" + refs.length;
      this.log("· " + this.step);
      try {
        await this.attachRef(r);
      } catch (e) {
        // a reference that will not attach must not stop the picture: note it and go on
        this.refFailed = (this.refFailed || 0) + 1;
        this.log("· references " + k + "을(를) 붙이지 못해 건너뜁니다: " + e.message);
        await this.closeDialogs().catch(() => {});
      }
    }
    this.step = "프롬프트 입력";
    this.log("· 프롬프트 입력");
    await this.typePrompt(prompt);
    // 앞 장면이 아직 그려지는 중이면(진행률 타일) 끝날 때까지 기다렸다가 보낸다 — Flow 동시 생성 한도에 걸리지 않게
    for (let w = 0, t0 = Date.now(); Date.now() - t0 < 10 * 60e3; w++) {
      const sg = await this.startSignals();
      if (!sg.pct) break;
      if (w === 0) { this.step = "앞 장면 생성이 끝나기를 기다리는 중"; this.log("· 앞 장면이 아직 그려지는 중이라 끝난 뒤에 보냅니다 (" + sg.pct + "개 진행 중)"); }
      await sleep(4000);
    }
    await this.closeDialogs().catch(() => {});
    const before = new Set(await this.mediaIds());
    this.step = "생성 버튼 누르기";
    const enabled = await this.waitUntil("const b = __btn('생성 시작'); return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true';", 6000);
    if (!enabled) throw new Error("Flow의 생성 버튼이 눌리지 않는 상태입니다(비활성). 프롬프트·references 업로드가 끝났는지 Flow 창을 확인하세요.");
    const started = await this.clickStart(async () => (await this.mediaIds()).some((x) => !before.has(x)));
    if (started) this.submitted = true;
    if (!started) throw new Error("생성 버튼을 눌렀지만 Flow가 생성을 시작하지 않았습니다.");
    this.step = "결과 기다리기";
    this.log("생성 요청을 보냈습니다. 결과를 기다리는 중…");
    const end = Date.now() + (timeoutMs || 240000);
    let found = [], stableSince = 0;
    while (Date.now() < end) {
      await sleep(3000);
      const now = await this.mediaIds();
      const fresh = now.filter((id) => !before.has(id));
      if (fresh.length !== found.length) { found = fresh; stableSince = Date.now(); }
      if (found.length >= set.count) break;
      if (found.length && Date.now() - stableSince > 25000) break;
      const err = await this.run("const t = __qa('[role=alert], .mat-mdc-snack-bar-label, simple-snack-bar').map((e) => e.innerText.trim()).filter(Boolean).join(' / '); return /(실패|오류|정책|위반|할당량|한도|failed|error|policy|quota)/i.test(t) ? t : '';");
      if (!found.length) await this.throwIfQuota();
      if (err && !found.length) throw new Error("Flow: " + err);
    }
    if (!found.length) throw new Error("시간 안에 결과가 나오지 않았습니다. Flow 창을 확인하세요.");
    await sleep(1500);
    return found.slice(0, Math.max(set.count, found.length));
  }

  // ---------- 새 모델·도구 찾기 (자동 업데이트): 설정 패널의 이미지·영상 모델 목록, 프로젝트 도구 템플릿, 변경 로그 ----------
  async scanCatalog() {
    const out = { imageModels: [], videoModels: [], options: [], tools: [], changelog: [] };
    if (!(await this.alive())) return out;
    await this.page();
    const r = await this.run(`
      const S = (ms) => new Promise((r) => setTimeout(r, ms));
      const norm = (t) => (t || '').replace(/\\s+/g, ' ').trim().replace(/^[^A-Za-z가-힣0-9]+/, '');
      const trig = __qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거'); if (!trig) return null;
      const ov = () => document.querySelector('.cdk-overlay-container') || document.body;
      const findBtn = (fn) => [...ov().querySelectorAll('button')].find(fn);
      const res = { imageModels: [], videoModels: [], options: [] };
      trig.click(); await S(700);
      for (const kind of ['이미지', '동영상']) {
        const rb = findBtn((b) => b.getAttribute('role') === 'radio' && new RegExp(kind).test(b.innerText)); if (rb) { rb.click(); await S(600); }
        const mb = findBtn((b) => b.getAttribute('aria-label') === '모델 제품군 선택'); if (!mb) continue;
        mb.click(); await S(600);
        const names = [...document.querySelectorAll('[role=menuitem], [role=menuitemradio]')].map((e) => norm(e.innerText)).filter(Boolean);
        if (kind === '이미지') res.imageModels = names; else res.videoModels = names;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await S(300);
        if (kind === '이미지') res.options = [...ov().querySelectorAll('button, [role=radio]')].map((e) => norm(e.innerText)).filter((t) => t && t.length < 20);
      }
      const ib = findBtn((b) => b.getAttribute('role') === 'radio' && /이미지/.test(b.innerText)); if (ib) { ib.click(); await S(300); }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return res;
    `, 30000).catch(() => null);
    if (r) Object.assign(out, r);
    try { const href = String(await this.eval("location.href")).split("?")[0]; const m = /^(.*\/project\/[\w-]+)/.exec(href); if (m) this.projectUrlNow = m[1]; } catch {}
    // 변경 로그·도구 템플릿은 다른 탭에서 읽고 닫는다 (지금 작업 탭은 건드리지 않음)
    for (const [key, url] of [["changelog", FLOW_HOME_ORIGIN + "/changelogs"], ["tools", this.projectUrlNow ? this.projectUrlNow + "/tools" : ""]]) {
      if (!url) continue;
      let tid = null;
      try {
        this.pickSessions = this.pickSessions || {};
        tid = (await this.cdp.send("Target.createTarget", { url, background: true })).targetId;
        await sleep(6000);
        const txt = await this.evalIn(tid, "(document.querySelector('main') || document.body).innerText").catch(() => "");
        if (key === "changelog") out.changelog = String(txt || "").split(/\n+/).map((l) => /^(.*?)(\d{1,2}\/\d{1,2}\/\d{4})\s*$/.exec(l.trim())).filter(Boolean).map((m) => ({ title: m[1].trim(), date: m[2] })).slice(0, 40);
        else out.tools = String(txt || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
      } catch {} finally { if (tid) { if (this.pickSessions) delete this.pickSessions[tid]; await this.cdp.send("Target.closeTarget", { targetId: tid }).catch(() => {}); } }
    }
    return out;
  }

  // ---------- Nano Banana 3 생성 옵션: 해상도(1K·2K) · 사고 수준 ----------
  async imageOptions({ res, think } = {}) {
    if (!res && !think) return "";
    return this.run(`
      const S = (ms) => new Promise((r) => setTimeout(r, ms));
      const trig = __qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거'); if (!trig) return 'no-trigger';
      const ov = () => document.querySelector('.cdk-overlay-container') || document.body;
      const pick = (txt) => { const b = [...ov().querySelectorAll('button, [role=radio]')].find((e) => (e.innerText || '').replace(/\\s+/g, ' ').trim() === txt); if (b && b.getAttribute('aria-checked') !== 'true') b.click(); return !!b; };
      trig.click(); await S(700);
      const a = ${JSON.stringify(res || "")} ? pick(${JSON.stringify(res || "")}) : true; await S(300);
      const b = ${JSON.stringify(think || "")} ? pick(${JSON.stringify(think || "")}) : true; await S(300);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return (a ? '' : 'res-missing ') + (b ? '' : 'think-missing');
    `).catch((e) => String(e.message || e));
  }

  // ---------- Nano Banana 3 편집: 이미지 편집 화면(프로젝트/edit/미디어ID) ----------
  async openEditor(mediaId) {
    const base = (await this.eval("location.href")).split("?")[0].replace(/\/(edit|tool|tools)\/.*$/, "");
    this.projectUrlNow = base;
    await this.goto(base + "/edit/" + mediaId);
    const ok = await this.waitUntil("return !!__qa('button').find((b) => b.getAttribute('aria-label') === '선택' || (b.innerText || '').trim().endsWith('수정'));", 20000);
    if (!ok) throw new Error("Flow 이미지 편집 화면이 열리지 않았습니다.");
    await sleep(1500);
    return base;
  }
  // 그림 속에서 Flow가 알아본 물체 이름 (글자도 물체로 잡히면 여기 나온다)
  async listObjects(mediaId) {
    const base = await this.openEditor(mediaId);
    const names = await this.run("const skip = new Set(['선택','자르기','수정','애니메이션','완료','수정 완료','기록 보기','즐겨찾기','미디어 공유','휴지통으로 이동','미디어 다운로드','애셋 정보 표시','이전 미디어','다음 미디어']); const tiles = new Set(__qa('img[data-media-id]').map((i) => (i.closest('button') || {}).getAttribute ? i.closest('button').getAttribute('aria-label') : '')); return [...new Set(__qa('button').filter((b) => b.offsetParent && b.getAttribute('aria-label') && !b.innerText.trim() && !skip.has(b.getAttribute('aria-label')) && !tiles.has(b.getAttribute('aria-label')) && !/뒤로|메뉴|계정|Google/.test(b.getAttribute('aria-label'))).map((b) => b.getAttribute('aria-label')))];");
    await this.goto(base).catch(() => {});
    return names || [];
  }
  // action: edit(그림 전체를 말로 고치기) · object(특정 물체만 고치기) · extract(물체를 투명 배경 컷으로) · color(물체 색을 hex로) · remove(물체 지우기)
  //  text(글자만 바꾸기)는 글자 물체가 있으면 object, 없으면 edit로 처리한다. 결과는 새 미디어로 프로젝트에 생긴다
  async editMedia(mediaId, o) { return this.revive(() => this._editMedia(mediaId, o), "편집"); }
  async _editMedia(mediaId, { action, object, prompt, hex, model, timeoutMs } = {}) {
    const base = await this.openEditor(mediaId);
    const before = new Set(await this.mediaIds().catch(() => []));
    this.step = "Flow 편집: " + action + (object ? " · " + object : "");
    this.log("· " + this.step);
    const res = await this.run(`
      const S = (ms) => new Promise((r) => setTimeout(r, ms));
      const B = (k) => __qa('button').find((b) => b.offsetParent && b.getAttribute('aria-label') === k);
      const act = ${JSON.stringify(action)}, obj = ${JSON.stringify(object || "")}, text = ${JSON.stringify(prompt || "")}, hex = ${JSON.stringify(hex || "")};
      const typeIn = async (t) => { const box = __qa('[contenteditable=true], [role=textbox], textarea').filter((x) => x.offsetParent).pop(); if (!box) return false; box.focus(); document.execCommand('selectAll'); document.execCommand('insertText', false, t); await S(300); return true; };
      if (act === 'edit') {
        const e = __qa('button').find((b) => b.offsetParent && /^edit\\s*수정$/.test((b.innerText || '').replace(/\\s+/g, ' ').trim())); if (!e) return '수정 버튼 없음';
        e.click(); await S(900); if (!(await typeIn(text))) return '입력칸 없음';
        const go = B('생성 시작'); if (!go || go.disabled) return '생성 버튼 비활성'; go.click(); return '';
      }
      const ob = __qa('button').find((b) => b.offsetParent && (b.getAttribute('aria-label') || '').toLowerCase() === obj.toLowerCase()); if (!ob) return '물체를 찾지 못함: ' + obj;
      ob.click(); await S(1100);
      const pill = { object: '수정', extract: '추출', color: '색상', remove: '삭제' }[act]; const pb = B(pill); if (!pb) return pill + ' 버튼 없음';
      pb.click(); await S(800);
      if (act === 'object' && !(await typeIn(text))) return '입력칸 없음';
      if (act === 'color') { const h = __qa('input').find((i) => i.offsetParent && i.getAttribute('aria-label') === '16진수 색상'); if (!h) return '색상 입력칸 없음'; h.focus(); h.value = hex; h.dispatchEvent(new Event('input', { bubbles: true })); h.dispatchEvent(new Event('change', { bubbles: true })); await S(300); }
      if (act === 'object') { const go = B('생성 시작'); if (go && !go.disabled) { go.click(); await S(800); } }
      const apply = __qa('button').find((b) => b.offsetParent && /변경사항\\s*\\d+개\\s*적용/.test(b.innerText || '')); if (!apply) return '적용 버튼 없음';
      apply.click(); return '';
    `, 30000);
    if (res) throw new Error("Flow 편집을 시작하지 못했습니다: " + res);
    this.submitted = true;
    this.log("편집 요청을 보냈습니다. 결과를 기다리는 중…");
    const end = Date.now() + (timeoutMs || 240000);
    let fresh = [];
    while (Date.now() < end) {
      await sleep(4000);
      const cur = (await this.eval("location.href")).split("?")[0];
      const m = /\/edit\/([\w-]+)/.exec(cur);
      if (m && m[1] !== mediaId && !before.has(m[1])) { fresh = [m[1]]; break; } // 편집 화면이 새 결과로 넘어간 경우
      const ids = await this.run("return __qa('[data-media-id]').map((e) => e.getAttribute('data-media-id'));").catch(() => []);
      fresh = (ids || []).filter((x) => x && x !== mediaId && !before.has(x));
      if (fresh.length) break;
    }
    await this.goto(base).catch(() => {});
    if (!fresh.length) throw new Error("시간 안에 편집 결과가 나오지 않았습니다. Flow 창을 확인하세요.");
    return [...new Set(fresh)];
  }

  // the preview Flow shows in the grid (about 1K); returns {buffer, ext}
  async fetchPreview(mediaId) {
    const r = await this.run(`
      const img = __q('img[data-media-id="${mediaId}"]'); if (!img) return null;
      try {
        // 검수·미리보기는 썸네일보다 큰 그림으로: 크기 지정(=s512, =w400-h300)이 붙은 주소면 큰 크기로 먼저 시도
        let res = null; const big = /=(s|w)\d+[^/?#]*$/.test(img.src) ? img.src.replace(/=(s|w)\d+[^/?#]*$/, '=s2048') : '';
        if (big) { try { res = await fetch(big, { credentials: 'include' }); if (!res.ok) res = null; } catch (e) { res = null; } }
        if (!res) { res = await fetch(img.src, { credentials: 'include' }); if (!res.ok) throw new Error(res.status); }
        const blob = await res.blob();
        const data = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
        return { data, type: blob.type };
      } catch (e) { return { url: img.src }; }`, 120000);
    if (!r) throw new Error("결과 이미지를 찾지 못했습니다.");
    if (r.data) {
      const m = /^data:([^;]+);base64,(.*)$/.exec(r.data);
      return { buffer: Buffer.from(m[2], "base64"), ext: extFor(m[1]) };
    }
    // signed public link: fetch from here
    const out = await httpsGet(r.url);
    return { buffer: out.buffer, ext: extFor(out.type) };
  }

  async tileMenu(mediaId) {
    if (!(await this.findTile(mediaId))) throw new Error("결과 이미지를 Flow 화면에서 찾지 못했습니다");
    await this.run("const t = __tile(" + JSON.stringify(mediaId) + "); if (!t) throw new Error('결과 이미지를 Flow 화면에서 찾지 못했습니다'); t.scrollIntoView({block:'center'}); return true;");
    await sleep(300);
    await this.run("const t = __tile(" + JSON.stringify(mediaId) + "); const b = __qa('button', t).find((x) => x.getAttribute('aria-label') === '옵션 더보기'); if (!b) throw new Error('옵션 버튼 없음'); b.click(); return true;");
    const ok = await this.waitUntil("return __qa('[role=menuitem]').length > 0;", 6000);
    if (!ok) throw new Error("Flow 이미지 메뉴가 열리지 않았습니다.");
  }

  async heart(mediaId) { return this.revive(() => this._heart(mediaId), "하트"); }
  async _heart(mediaId) {
    if (!(await this.findTile(mediaId))) throw new Error("결과 이미지를 Flow 화면에서 찾지 못했습니다");
    return this.run(`
      const t = __tile(${JSON.stringify(mediaId)}); if (!t) throw new Error('결과 이미지를 Flow 화면에서 찾지 못했습니다');
      if (__qa('button', t).find((b) => b.getAttribute('aria-label') === '즐겨찾기 삭제')) return 'already';
      const b = __qa('button', t).find((x) => x.getAttribute('aria-label') === '즐겨찾기'); if (!b) throw new Error('즐겨찾기 버튼 없음');
      b.click(); await new Promise(r=>setTimeout(r,800)); return 'done';`);
  }

  // Flow's own download: size "1K" | "2K" (4K needs a paid plan). One at a time, waits for the file.
  async download(mediaId, size) { return this.revive(() => this._download(mediaId, size), "다운로드"); }
  async _download(mediaId, size) {
    size = size || "2K";
    await this.closeDialogs();
    await this.tileMenu(mediaId);
    await this.run("const m = __qa('[role=menuitem]').find((x) => /다운로드/.test(x.innerText)); if (!m) throw new Error('다운로드 메뉴 없음'); m.click(); return true;");
    const sub = await this.waitUntil("return !!__qa('[role=menuitem]').find((x) => x.innerText.trim().startsWith(" + JSON.stringify(size) + "));", 6000);
    if (!sub) { await this.closeDialogs(); throw new Error(size + " 다운로드 메뉴를 찾지 못했습니다."); }
    const begin = this.cdp.waitFor("Browser.downloadWillBegin", null, 30000);
    await this.click("__qa('[role=menuitem]').find((x) => x.innerText.trim().startsWith(" + JSON.stringify(size) + "))", size + " 다운로드");
    this.log(size + " 업스케일·다운로드 중… (1~2분 걸릴 수 있습니다)");
    let info;
    try { info = await begin; } catch { await this.closeDialogs(); throw new Error("다운로드가 시작되지 않았습니다. Flow 창을 확인하세요 (4K는 유료 요금제가 필요합니다)."); }
    const done = await this.cdp.waitFor("Browser.downloadProgress", (p) => p.guid === info.guid && (p.state === "completed" || p.state === "canceled"), 300000);
    await this.closeDialogs();
    if (done.state !== "completed") throw new Error("다운로드가 취소되었습니다.");
    const file = path.join(this.dlDir, info.guid);
    for (let i = 0; i < 20 && !fs.existsSync(file); i++) await sleep(300);
    return { file, name: info.suggestedFilename || mediaId + ".png" };
  }

  // what the Flow window looks like right now: screenshot + the parts the program relies on
  // ---------- 크레딧 (계정 패널에서 읽기) ----------
  async credits() {
    if (!(await this.alive())) return null;
    await this.page();
    const read = "const p = __qa('.cdk-overlay-pane').map((x) => x.innerText).find((t) => /크레딧|credit/i.test(t)); return p || '';";
    let txt = await this.run(read).catch(() => "");
    let opened = false;
    if (!txt) {
      const has = await this.run("return !!__q('.header-user-button') || !!__q('[aria-label=\"계정 세부정보\"]');").catch(() => false);
      if (!has) return null; // 로그인 전이거나 Flow 화면이 아님
      await this.run("const b = __q('.header-user-button') || __q('[aria-label=\"계정 세부정보\"]'); b.click(); return true;");
      opened = true;
      for (let i = 0; i < 10 && !txt; i++) { await sleep(400); txt = await this.run(read).catch(() => ""); }
    }
    if (opened) {
      await this.run("const c = __qa('.cdk-overlay-pane button').find((b) => /계정 패널 닫기|close/i.test(__label(b) + ' ' + b.innerText)); if (c) c.click(); else { const bd = __q('.cdk-overlay-backdrop'); if (bd) bd.click(); } return true;").catch(() => {});
    }
    if (!txt) return null;
    const num = (re) => { const m = re.exec(txt); return m ? Number(m[1].replace(/[,\s]/g, "")) : null; };
    return {
      credits: num(/Flow\s*크레딧\s*([\d,]+)/) ?? num(/([\d,]+)\s*Flow\s*credits/i),
      ai: num(/([\d,]+)\s*AI\s*크레딧/) ?? num(/([\d,]+)\s*AI\s*credits/i),
      reset: (/([^\n]*?)에\s*초기화/.exec(txt) || /Resets?\s+([^\n]+)/i.exec(txt) || [])[1] || "",
      plan: /ULTRA/i.test(txt) ? "Ultra" : /PRO/.test(txt) ? "Pro" : "",
    };
  }

  // ---------- 생성할 창(탭) 지정 ----------
  async listTabs() {
    if (!(await this.alive())) return { running: false, tabs: [] };
    await this.connect();
    const { targetInfos } = await this.cdp.send("Target.getTargets");
    const tabs = targetInfos.filter((t) => t.type === "page" && !/^(devtools|chrome-extension):/.test(t.url)).map((t) => ({
      targetId: t.targetId, title: t.title || "(제목 없음)", url: t.url,
      flow: /labs\.google\/fx\/.*flow|flow\.google/.test(t.url), project: /\/project\//.test(t.url), pinned: t.targetId === this.pinned,
    }));
    if (this.pinned && !tabs.some((t) => t.pinned)) this.pinned = null;
    return { running: true, tabs, pinned: this.pinned };
  }
  async evalIn(targetId, expr) {
    let sid = this.pickSessions[targetId];
    if (!sid) { sid = (await this.cdp.send("Target.attachToTarget", { targetId, flatten: true })).sessionId; this.pickSessions[targetId] = sid; }
    const r = await this.cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true }, sid, 8000);
    return r.result && r.result.value;
  }
  // shows a "이 창에서 생성하기" button on top of every tab of the Flow window
  async armPick() {
    // 숨은 브라우저(사일런트)에서는 고를 창을 보여 줄 수 없으니, 잠깐 보이는 창으로 다시 연다
    if (this.headless && !(this.busyCount > 0)) { const u = this.pinnedUrl; this.needLogin = true; await this.shutdown(); await this.launch(u || FLOW_HOME); this.needLogin = false; await sleep(2500); }
    const { running, tabs } = await this.listTabs();
    if (!running) throw new Error("Flow 창이 열려 있지 않습니다. 먼저 'Flow 열기'를 누르세요.");
    // 고를 때는 창이 보여야 하니 사일런트 모드여도 잠깐 띄운다
    try { const w = await this.cdp.send("Browser.getWindowForTarget", { targetId: (tabs.find((t) => t.flow) || tabs[0]).targetId }); await this.cdp.send("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } }); } catch {}
    for (const t of tabs) await this.armTab(t.targetId);
    this.armedAt = Date.now();
    return tabs.length;
  }
  // 탭마다 버튼을 붙이고, 그 탭에서 다른 페이지로 넘어가도(예: Flow 첫 화면 → 프로젝트) 버튼이 다시 생기게 한다
  async armTab(tid) {
    try {
      await this.evalIn(tid, PICK_JS);
      await this.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: "try { if (sessionStorage.getItem('__hsArm')) {" + PICK_HOOK + "} } catch (e) {} window.addEventListener('DOMContentLoaded',()=>{ try { if (sessionStorage.getItem('__hsArm')) {" + PICK_JS + "} } catch (e) {} });" }, this.pickSessions[tid]).catch(() => {});
      await this.evalIn(tid, "try { sessionStorage.setItem('__hsArm', '1') } catch (e) {} ; true");
    } catch {}
  }
  async pollPick() {
    // 고르는 동안 새로 연 탭에도 버튼을 붙이고, 페이지가 바뀐 탭에는 다시 붙인다
    try {
      const { tabs } = await this.listTabs();
      for (const t of tabs) {
        if (!this.pickSessions[t.targetId]) { await this.armTab(t.targetId); continue; }
        const v = await this.evalIn(t.targetId, "window.__hsPicked || (sessionStorage.getItem('__hsPicked') ? 1 : 0) || 0").catch(() => 0);
        if (v) return t.targetId;
        await this.evalIn(t.targetId, PICK_JS).catch(() => {});
      }
    } catch {}
    return null;
  }
  async disarmPick() {
    for (const [tid, sid] of Object.entries(this.pickSessions)) {
      try { await this.cdp.send("Runtime.evaluate", { expression: "window.__hsPicked = 0; try { sessionStorage.removeItem('__hsArm'); sessionStorage.removeItem('__hsPicked'); } catch (e) {} var e = document.getElementById('__hsPick'); if (e) { try { e.hidePopover && e.hidePopover(); } catch (x) {} e.remove(); }" }, sid, 4000); } catch {}
      try { await this.cdp.send("Target.detachFromTarget", { sessionId: sid }); } catch {}
    }
    this.pickSessions = {};
  }
  // 이 앱 프로젝트 전용 Flow 프로젝트를 새로 만든다 (자기 탭에서 — 다른 생성은 멈추지 않음). 돌려주는 값: 새 프로젝트 주소
  async createProject(title) {
    let to; const limit = new Promise((_, no) => { to = setTimeout(() => no(new Error("Flow에서 새 프로젝트를 만드는 데 너무 오래 걸려요(90초). Flow 창이 로그인됐는지 확인하거나, [Flow 창 열어서 고르기]로 직접 골라 주세요.")), 90000); });
    try { return await Promise.race([this._createProject(title), limit]); } finally { clearTimeout(to); }
  }
  async _createProject(title) {
    const w = this.worker("new");
    try {
      await this.launch(undefined, { quiet: true });
      await w.page(FLOW_HOME);
      const cur = await w.eval("location.href");
      if (!/flow\.google\.com\/?(\?|$)|\/tools\/flow\/?(\?|$)/.test(cur)) await w.goto(FLOW_HOME);
      // 버튼 글자: 아이콘 글꼴 이름(add, add_2 …)을 떼고 '새 프로젝트'/'New project'가 들어 있는 짧은 버튼
      const btn = "__qa('button, a, [role=button]').filter((b) => b.offsetParent !== null || b.getClientRects().length).map((b) => [b, (b.innerText || b.getAttribute('aria-label') || '').replace(/\\b(add|[a-z]+_[a-z0-9_]+)\\b/g, ' ').replace(/\\s+/g, ' ').trim()]).filter(([b, t]) => t.length <= 24 && /(새\\s*프로젝트|new\\s*project)/i.test(t)).map(([b]) => b)[0]";
      const ok = await w.waitUntil("return !!(" + btn + ");", 25000);
      if (!ok) { const st = await w.status().catch(() => ({})); throw new Error(st.signIn ? "Flow 창에서 구글 로그인이 필요합니다." : "Flow 첫 화면에서 '새 프로젝트' 버튼을 찾지 못했습니다."); }
      const before = new Set(((await this.cdp.send("Target.getTargets").catch(() => ({ targetInfos: [] }))).targetInfos || []).map((t) => t.targetId));
      await w.click(btn, "새 프로젝트");
      // 새 프로젝트가 같은 탭에서 열리거나, 새 탭으로 열리는 경우 둘 다 본다
      let url = "";
      for (let i = 0; i < 25 && !url; i++) {
        url = await w.eval("/\\/project\\//.test(location.href) ? location.href.split('?')[0] : ''").catch(() => "");
        if (!url) {
          const { targetInfos } = await this.cdp.send("Target.getTargets").catch(() => ({ targetInfos: [] }));
          const nt = (targetInfos || []).find((t) => t.type === "page" && !before.has(t.targetId) && /\/project\//.test(t.url));
          if (nt) url = nt.url.split("?")[0];
        }
        if (!url) await new Promise((r) => setTimeout(r, 1000));
      }
      if (!url) throw new Error("새 Flow 프로젝트가 열리지 않았습니다.");
      // 제목을 앱 프로젝트 이름으로 (Flow 목록에서 알아보기 쉽게) — 실패해도 생성에는 지장 없음
      if (title) {
        try {
          await w.waitUntil("return !!__qa('input, [contenteditable=true]').find((e) => /제목|title|프로젝트 이름|project name/i.test((e.getAttribute('aria-label') || e.placeholder || '')));", 6000);
          await w.run("const e = __qa('input, [contenteditable=true]').find((x) => /제목|title|프로젝트 이름|project name/i.test((x.getAttribute('aria-label') || x.placeholder || ''))); if (!e) return false; e.focus(); if ('value' in e) { const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set; set.call(e, " + JSON.stringify(String(title).slice(0, 60)) + "); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } else { e.textContent = " + JSON.stringify(String(title).slice(0, 60)) + "; e.dispatchEvent(new InputEvent('input', { bubbles: true })); } e.blur(); return true;");
        } catch {}
      }
      return url;
    } finally { await w.close().catch(() => {}); }
  }
  // make this tab the place where every generation happens; it gets a small label so it can be told apart
  async pin(targetId) {
    await this.connect();
    await this.disarmPick();
    this.pinned = targetId;
    this.session = null; this.targetId = null;
    await this.page();
    // 지정이 끝났으면 '지정됨' 표시를 그 탭에서 바로 걷어 낸다 (다시 열어도 남지 않게)
    try { await this.send("Runtime.evaluate", { expression: "try { sessionStorage.removeItem('__hsArm'); sessionStorage.removeItem('__hsPicked'); } catch (e) {} var z = document.getElementById('__hsPick'); if (z) { try { z.hidePopover && z.hidePopover(); } catch (e) {} z.remove(); } if (window.__hsPickTop) { clearInterval(window.__hsPickTop); window.__hsPickTop = 0; }" }); } catch {}
    try { await this.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.addEventListener('DOMContentLoaded',()=>{" + PIN_JS + "});" }); } catch {}
    try { await this.send("Runtime.evaluate", { expression: PIN_JS }); } catch {}
    const url = await this.eval("location.href");
    return { url: url.split("?")[0], title: await this.eval("document.title"), project: /\/project\//.test(url) };
  }
  async unpin() {
    if (this.pinned && this.session) { try { await this.send("Runtime.evaluate", { expression: "var e=document.getElementById('__hsPin'); if(e) e.remove();" }); } catch {} }
    this.pinned = null;
  }
  async pinnedInfo() {
    if (!this.pinned || !(await this.alive())) return null;
    const { tabs } = await this.listTabs();
    const t = tabs.find((x) => x.pinned);
    return t ? { title: t.title, url: t.url, project: t.project } : null;
  }

  async snapshot(dir, tag, err) {
    try {
      if (!this.cdp || this.cdp.closed || !this.session) return null;
      fs.mkdirSync(dir, { recursive: true });
      const d = new Date(), two = (x) => String(x).padStart(2, "0");
      const base = String(d.getFullYear()).slice(2) + two(d.getMonth() + 1) + two(d.getDate()) + "_" + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + "_" + String(tag || "flow").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 30);
      const shot = await this.send("Page.captureScreenshot", { format: "png" }, 20000).catch(() => null);
      if (shot) fs.writeFileSync(path.join(dir, base + ".png"), Buffer.from(shot.data, "base64"));
      const info = await this.run(`
        const box = __box();
        return {
          url: location.href, title: document.title,
          promptBox: box ? (box.innerText || '').slice(0, 200) : null,
          settings: (__qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거') || {}).innerText || null,
          generateButton: (() => { const b = __btn('생성 시작'); return b ? { disabled: b.disabled, ariaDisabled: b.getAttribute('aria-disabled') } : null; })(),
          attachedRefs: box ? (() => { let a = box; for (let k = 0; k < 6 && a.parentElement; k++) a = a.parentElement; return __qa('button', a).filter((b) => /^(이미지 )?소재$/.test(b.getAttribute('aria-label') || '')).length; })() : null,
          picker: !!__picker(), dialogs: __qa('[role=dialog],[role=menu],[role=alert]').map((x) => x.innerText.replace(/\\s+/g, ' ').slice(0, 300)),
          snackbars: __qa('.mat-mdc-snack-bar-label, simple-snack-bar').map((x) => x.innerText.trim()),
          images: __qa('img[data-media-id]').length,
          buttons: __qa('button').map((b) => __label(b).replace(/\\s+/g, ' ')).filter(Boolean).slice(0, 60),
        };`).catch((e) => ({ error: e.message }));
      fs.writeFileSync(path.join(dir, base + ".json"), JSON.stringify({ at: d.toISOString(), step: this.step || "", error: err ? String(err.message || err) : "", page: info }, null, 2), "utf8");
      return base;
    } catch { return null; }
  }

  // a no-cost check of everything generation needs (nothing is generated)
  async selfCheck(url) {
    const out = [];
    const add = (name, ok, detail) => out.push({ name, ok, detail: detail || "" });
    try { await this.launch(url); add("Flow 창 실행·연결", true); } catch (e) { add("Flow 창 실행·연결", false, e.message); return out; }
    try { await this.page(url); } catch (e) { add("Flow 탭 연결", false, e.message); return out; }
    if (url) { const cur = await this.eval("location.href").catch(() => ""); if (!cur.startsWith(url)) await this.goto(url).catch(() => {}); }
    await this.waitUntil("return !!__box() || /accounts\\.google/.test(location.href);", 20000);
    const st = await this.status();
    add("구글 로그인", !st.signIn, st.signIn ? "Flow 창에서 로그인이 필요합니다" : "");
    add("프로젝트 화면", !!st.project, st.url || "");
    add("프롬프트 입력칸", !!st.ready, st.ready ? "" : "입력칸을 찾지 못했습니다");
    const set = this.parseSettings(st.settings);
    add("이미지 모델", !!set.model && !set.video, set.video ? "지금 동영상 모드입니다 — 생성할 때 이미지 모드로 자동 전환합니다" : set.model ? set.model + " (생성할 때 고른 모델로 자동 전환)" : st.settings || "설정 버튼을 찾지 못했습니다");
    const gen = await this.run("const b = __btn('생성 시작'); return b ? (b.disabled ? '비활성(프롬프트가 비어 있으면 정상)' : '활성') : '';").catch(() => "");
    add("생성 버튼", !!gen, gen || "버튼을 찾지 못했습니다");
    try {
      await this.closeDialogs();
      await this.openAssetDialog();
      const up = await this.run("return { btn: !!__pickBtn(/미디어 업로드|upload/), input: __qa('input[type=file]').length };");
      add("references 업로드", up.btn || up.input > 0, (up.btn ? "업로드 버튼 있음" : "업로드 버튼 없음") + " · 파일 입력 " + up.input + "개");
      await this.closeDialogs();
    } catch (e) { add("references 업로드", false, e.message); await this.closeDialogs(); }
    const ids = await this.mediaIds().catch(() => []);
    add("결과 이미지 인식", ids.length > 0, ids.length + "장 보임" + (ids.length ? "" : " (아직 생성한 이미지가 없으면 정상)"));
    if (ids.length) {
      try {
        await this.tileMenu(ids[0]);
        await this.run("const m = __qa('[role=menuitem]').find((x) => /다운로드/.test(x.innerText)); if (m) m.click(); return true;");
        const has2k = await this.waitUntil("return !!__qa('[role=menuitem]').find((x) => x.innerText.trim().startsWith('2K'));", 4000);
        add("2K 다운로드 메뉴", !!has2k, has2k ? "" : "다운로드 하위 메뉴에서 2K를 찾지 못했습니다");
      } catch (e) { add("2K 다운로드 메뉴", false, e.message); }
      await this.closeDialogs();
      await this.run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true;").catch(() => {});
    }
    return out;
  }


  // ================= 영상 (Flow · Veo) =================
  // 설정 패널에서 동영상 모드 + 원하는 Veo 모델로 맞춘다
  async ensureVideoModel(model, count) {
    const nWant = [1, 2, 3, 4].includes(Number(count)) ? Number(count) : 1;
    // 자동 업데이트로 알게 된 새 영상 모델(Veo·Omni 새 버전)도 이름 그대로 고른다
    let want = VIDEO_MODELS.find((x) => x.id === model);
    if (!want && /^(Veo|Omni|Gemini Omni)\b/i.test(String(model || ""))) { want = { id: String(model), re: new RegExp(String(model).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\W*"), "i") }; VIDEO_MODELS.unshift(want); }
    want = want || VIDEO_MODELS.find((x) => x.id === DEFAULT_VIDEO_MODEL);
    let set = this.parseSettings((await this.status()).settings);
    // Flow가 설정 칸(동영상 · 720p · 8초 …)에 모델 이름을 더 이상 보여 주지 않는다 → 설정 패널을 열어 모델 버튼 글자로 확인
    const wantReSrc = want.re.source;
    const panelModel = async () => {
      const r = await this.run(`
        const S = (ms) => new Promise((r) => setTimeout(r, ms));
        const trig = __qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거');
        const ov = () => document.querySelector('.cdk-overlay-container') || document.body;
        const mb = () => [...ov().querySelectorAll('button, [role=button]')].find((b) => b.getAttribute('aria-label') === '모델 제품군 선택') || [...ov().querySelectorAll('button[aria-haspopup]')].find((b) => /Veo|Omni/i.test(b.innerText || ''));
        let b = mb(), opened = false;
        if (!b && trig) { trig.click(); opened = true; await S(700); b = mb(); }
        const t = b ? (b.innerText || '').replace(/\\s+/g, ' ').trim() : '';
        if (opened) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await S(250); if (mb()) { trig.click(); await S(250); } }
        return t;
      `).catch(() => "");
      return String(r || "");
    };
    this.step = "영상 모델을 " + want.id + "로 맞추는 중";
    this.log("· " + this.step);
    let res = await this.run(`
      const S = (ms) => new Promise((r) => setTimeout(r, ms));
      const wantRe = new RegExp(${JSON.stringify(want.re.source)}, 'i');
      const trig = __qa('button').find((b) => b.getAttribute('aria-label') === '설정 트리거');
      if (!trig) return '설정 버튼을 찾지 못했습니다';
      const ov = () => document.querySelector('.cdk-overlay-container') || document.body;
      const findBtn = (fn) => [...ov().querySelectorAll('button, [role=radio], [role=tab]')].find(fn);
      const isVid = (b) => /동영상|video/i.test(b.innerText || b.getAttribute('aria-label') || '');
      let vid = findBtn((b) => (b.getAttribute('role') === 'radio' || b.getAttribute('role') === 'tab') && isVid(b));
      if (!vid) { trig.click(); await S(700); vid = findBtn((b) => (b.getAttribute('role') === 'radio' || b.getAttribute('role') === 'tab') && isVid(b)); }
      if (!vid) return '동영상 모드 버튼을 찾지 못했습니다';
      if (vid.getAttribute('aria-checked') !== 'true' && vid.getAttribute('aria-selected') !== 'true') { vid.click(); await S(900); }
      const modelBtn = findBtn((b) => b.getAttribute('aria-label') === '모델 제품군 선택') || findBtn((b) => /Veo/i.test(b.innerText || '') && b.getAttribute('aria-haspopup'));
      if (!modelBtn) return '영상 모델 선택 버튼을 찾지 못했습니다';
      if (!wantRe.test((modelBtn.innerText || '').replace(/\\s+/g, ' '))) {
        modelBtn.click(); await S(700);
        const it = [...document.querySelectorAll('[role=menuitem], [role=menuitemradio], [role=option], .mat-mdc-menu-item')].find((e) => wantRe.test((e.innerText || '').replace(/\\s+/g, ' ')));
        if (!it) { const names = [...document.querySelectorAll('[role=menuitem], [role=menuitemradio], [role=option]')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 8).join(' / '); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return '모델 목록에 없습니다 (목록: ' + names + ')'; }
        it.click(); await S(800);
      }
      // 채택 컷을 첫 장면 그대로 쓰도록 '프레임'(시작 프레임) 방식, 장면마다 고른 개수(x1·x2·x4)
      for (const re of [/프레임/, /^x${nWant}$/]) { const r = [...ov().querySelectorAll('[role=radio]')].find((b) => re.test((b.innerText || '').replace(/crop_free|\\s+/g, ' ').trim())); if (r && r.getAttribute('aria-checked') !== 'true') { r.click(); await S(600); } }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await S(300);
      if (findBtn((b) => b.getAttribute('aria-label') === '모델 제품군 선택')) { trig.click(); await S(300); }
      return '';
    `);
    await this.closeDialogs().catch(() => {});
    set = this.parseSettings((await this.status()).settings);
    if (set.video && !set.vmodel && !res) { const pm = await panelModel(); if (new RegExp(wantReSrc, "i").test(pm)) set.vmodel = want.id; else if (pm) res = "설정 패널의 모델: " + pm; }
    if (!set.video || set.vmodel !== want.id) throw new Error("Flow를 동영상 · " + want.id + " 모드로 바꾸지 못했습니다" + (res ? " (" + res + ")" : "") + ". 현재: " + (set.text || "확인 불가") + ". Flow 창 설정에서 직접 바꾼 뒤 다시 실행하세요.");
    this.log("· 영상 모델: " + want.id);
    return set;
  }

  // 지금 화면에 보이는 영상 결과들 [{key, src}]
  // 영상 타일(완성 여부 포함): 완성된 영상이 <video> 없이 그림(포스터)으로만 보이는 경우도 잡는다
  async videoTiles() {
    return this.run("const out = [], seen = new Set(); for (const t of __qa('flow-video-tile, flow-grid-tile-container, [data-media-id]')) { const box = t.closest('flow-video-tile, flow-grid-tile-container') || t; if (seen.has(box)) continue; seen.add(box); const h = box.matches('[data-media-id]') ? box : box.querySelector('[data-media-id]'); const id = h && h.getAttribute('data-media-id'); if (!id) continue; const tx = (box.innerText || '').trim(); const isVid = !!box.querySelector('video') || box.tagName === 'FLOW-VIDEO-TILE' || /(^|\\s)\\d{1,2}:\\d{2}(\\s|$)|play_arrow|play_circle|videocam|movie/.test(tx); if (!isVid) continue; const busy = /\\d{1,3}\\s*%|생성 중|생성하는 중|대기 중|generating|queued|processing/i.test(tx) || !!box.querySelector('[role=progressbar], mat-progress-bar, mat-progress-spinner'); const v = box.querySelector('video'); out.push({ key: id, busy, src: v ? __vsrc(v) : '' }); } return out;");
  }
  // 완성된 영상 타일의 <video>가 아직 없으면 화면에 보이게 하고 마우스를 올려 불러오게 한다
  async wakeTile(key) {
    await this.run("const h = __qa('[data-media-id]').find((x) => x.getAttribute('data-media-id') === " + JSON.stringify(key) + "); if (!h) return false; const box = h.closest('flow-video-tile, flow-grid-tile-container') || h; box.scrollIntoView({ block: 'center' }); for (const ev of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'mousemove']) box.dispatchEvent(new MouseEvent(ev, { bubbles: true })); return true;").catch(() => false);
    await sleep(1500);
  }
  async videoKeys() {
    return this.run("return __qa('video').map((v) => ({ key: __vkey(v), src: __vsrc(v) })).filter((x) => x.key && x.src && !/^data:/.test(x.src));");
  }

  // 시작 프레임(references)을 붙여 Veo로 영상 한 번 생성 → 새 영상 키 목록
  async generateVideo(o) { return this.revive(() => this._generateVideo(o), "영상 생성"); }
  async _generateVideo({ url, prompt, refs, model, timeoutMs, ratio, count }) {
    await this.ensureProject(url);
    await this.closeDialogs();
    await this.ensureVideoModel(model || DEFAULT_VIDEO_MODEL, count);
    await this.ensureRatio(ratio);
    this.step = "프롬프트 비우기";
    await this.clearPrompt();
    let k = 0;
    for (const r of (refs || []).slice(0, 1)) { // 프레임 방식: 채택 컷 한 장을 시작 프레임으로
      this.step = "시작 프레임(채택 컷) 붙이기"; k++;
      this.log("· " + this.step);
      await this.attachRef(r);
    }
    this.step = "프롬프트 입력";
    await this.typePrompt(prompt);
    const before = new Set((await this.videoKeys()).map((x) => x.key));
    const beforeTiles = new Set((await this.videoTiles().catch(() => [])).map((x) => x.key));
    this.step = "생성 버튼 누르기";
    const enabled = await this.waitUntil("const b = __btn('생성 시작'); return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true';", 8000);
    if (!enabled) throw new Error("Flow의 생성 버튼이 비활성 상태입니다. 프롬프트·시작 이미지 업로드가 끝났는지 Flow 창을 확인하세요.");
    const started = await this.clickStart(async () => (await this.videoKeys()).some((x) => !before.has(x.key)));
    if (started) this.submitted = true;
    if (!started) throw new Error("생성 버튼을 눌렀지만 Flow가 영상 생성을 시작하지 않았습니다.");
    this.step = "영상 결과 기다리기";
    this.log("영상 생성 요청을 보냈습니다. 보통 1~4분 걸립니다…");
    const end = Date.now() + (timeoutMs || 600000);
    let found = [], stableSince = 0;
    while (Date.now() < end) {
      await sleep(4000);
      let fresh = (await this.videoKeys()).filter((x) => !before.has(x.key));
      // <video>로 아직 안 보이지만 타일은 완성(진행 표시 없음)된 경우: 깨워서 영상 주소를 받는다 — 끝났는데 계속 기다리던 문제
      if (!fresh.length) {
        const done = (await this.videoTiles().catch(() => [])).filter((t) => !beforeTiles.has(t.key) && !before.has(t.key) && !t.busy);
        for (const t of done.slice(0, 4)) { if (!t.src) await this.wakeTile(t.key); }
        if (done.length) fresh = (await this.videoKeys()).filter((x) => !before.has(x.key));
      }
      if (fresh.length !== found.length) { found = fresh; stableSince = Date.now(); }
      const nWant = [1, 2, 3, 4].includes(Number(count)) ? Number(count) : 1;
      if (found.length >= nWant && Date.now() - stableSince > 6000) break;
      if (found.length && Date.now() - stableSince > 45000) break; // 일부만 나오고 멈춘 경우
      const err = await this.run("const t = __qa('[role=alert], .mat-mdc-snack-bar-label, simple-snack-bar').map((e) => e.innerText.trim()).filter(Boolean).join(' / '); return /(실패|오류|정책|위반|할당량|한도|크레딧이 부족|failed|error|policy|quota|insufficient)/i.test(t) ? t : '';");
      if (!found.length) await this.throwIfQuota();
      if (err && !found.length) throw new Error("Flow: " + err);
    }
    if (!found.length) throw new Error("시간 안에 영상이 나오지 않았습니다. Flow 창을 확인하세요.");
    await sleep(1500);
    return found.map((x) => x.key);
  }

  // 화면의 영상 파일을 그대로 받아 온다 (미리보기 품질 = Flow 원본 크기). {buffer, ext}
  async fetchVideo(key) {
    const src = await this.run("const v = __qa('video').find((x) => __vkey(x) === " + JSON.stringify(key) + "); return v ? __vsrc(v) : '';");
    if (!src) throw new Error("영상 결과를 Flow 화면에서 찾지 못했습니다.");
    return pullUrl((b, t) => this.run(b, t), src, sleep);
  }

  // A컷 영상: Flow 다운로드 메뉴에서 1080p(없으면 원본 크기)로 한 개 받기
  async downloadVideo(key) {
    await this.closeDialogs();
    await this.tileMenu(key);
    await this.run("const m = __qa('[role=menuitem]').find((x) => /다운로드|download/i.test(x.innerText)); if (!m) throw new Error('다운로드 메뉴 없음'); m.click(); return true;");
    const pick = "(() => { const its = __qa('[role=menuitem]').filter((x) => !/다운로드|download/i.test(x.innerText.split('\\n')[0]) || /\\d/.test(x.innerText)); for (const re of [/1080/, /원본|original/i, /720/]) { const f = its.find((x) => re.test(x.innerText) && !/gif/i.test(x.innerText)); if (f) return f; } return null; })()";
    const sub = await this.waitUntil("return !!" + pick + ";", 6000);
    if (!sub) { await this.closeDialogs(); throw new Error("영상 다운로드 메뉴(1080p/원본)를 찾지 못했습니다."); }
    const begin = this.cdp.waitFor("Browser.downloadWillBegin", null, 60000);
    await this.click(pick, "영상 다운로드");
    this.log("영상 다운로드 중… (업스케일이면 몇 분 걸릴 수 있습니다)");
    let info;
    try { info = await begin; } catch { await this.closeDialogs(); throw new Error("영상 다운로드가 시작되지 않았습니다. Flow 창을 확인하세요."); }
    const done = await this.cdp.waitFor("Browser.downloadProgress", (p) => p.guid === info.guid && (p.state === "completed" || p.state === "canceled"), 600000);
    await this.closeDialogs();
    if (done.state !== "completed") throw new Error("다운로드가 취소되었습니다.");
    const file = path.join(this.dlDir, info.guid);
    for (let i = 0; i < 20 && !fs.existsSync(file); i++) await sleep(300);
    return { file, name: info.suggestedFilename || "video.mp4" };
  }

  async close() { try { this.cdp && this.cdp.close(); } catch {} this.cdp = null; }
}

// same content → same ASCII name, so a reference uploaded once is found again next time
// 페이지 안의 주소(blob:·https)를 이 PC로 가져온다. 큰 영상도 되도록 8MB씩 나눠 받는다.
// run(body, timeout) 은 페이지에서 함수 본문을 실행하는 함수
async function pullUrl(run, src, sleepFn) {
  const head = await run(`
    try {
      const res = await fetch(${JSON.stringify(src)}, { credentials: 'include' });
      if (!res.ok) return { err: 'HTTP ' + res.status };
      const blob = await res.blob();
      window.__hsPull = blob;
      return { size: blob.size, type: blob.type };
    } catch (e) { return { err: String(e && e.message || e) }; }`, 300000);
  if (!head || head.err) {
    if (/^https:/.test(src)) { const out = await httpsGet(src); return { buffer: out.buffer, ext: extFor(out.type) }; }
    throw new Error("파일을 받지 못했습니다: " + ((head && head.err) || "알 수 없음"));
  }
  const parts = [], CH = 8 * 1024 * 1024;
  for (let off = 0; off < head.size; off += CH) {
    const b64 = await run(`const b = window.__hsPull.slice(${off}, ${off + CH}); const d = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }); return d.slice(d.indexOf(',') + 1);`, 300000);
    parts.push(Buffer.from(b64, "base64"));
  }
  await run("window.__hsPull = null; return true;").catch(() => {});
  return { buffer: Buffer.concat(parts), ext: extFor(head.type) };
}

function asciiCopy(file) {
  if (/^[\x20-\x7e]+$/.test(file)) return file;
  const buf = fs.readFileSync(file);
  const stem = path.basename(file, path.extname(file)).replace(/[^A-Za-z0-9_-]+/g, "").slice(0, 24);
  const name = "hs_" + (stem ? stem + "_" : "") + require("crypto").createHash("sha1").update(buf).digest("hex").slice(0, 8) + path.extname(file).toLowerCase();
  const dir = path.join(os.tmpdir(), "hyperstudio-flow-refs");
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, name);
  if (!fs.existsSync(out)) fs.writeFileSync(out, buf);
  return out;
}

function extFor(type) {
  if (/mp4/.test(type)) return ".mp4";
  if (/webm/.test(type)) return ".webm";
  if (/quicktime/.test(type)) return ".mov";
  if (/^video\//.test(type)) return ".mp4";
  if (/png/.test(type)) return ".png";
  if (/webp/.test(type)) return ".webp";
  return ".jpg";
}
function httpsGet(url, depth) {
  return new Promise((ok, bad) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && (depth || 0) < 4) { res.resume(); return ok(httpsGet(res.headers.location, (depth || 0) + 1)); }
      if (res.statusCode !== 200) { res.resume(); return bad(new Error("이미지 받기 실패: HTTP " + res.statusCode)); }
      const parts = []; res.on("data", (d) => parts.push(d));
      res.on("end", () => ok({ buffer: Buffer.concat(parts), type: res.headers["content-type"] || "" }));
    }).on("error", bad);
  });
}

module.exports = { Flow, findBrowser, profileDir, FLOW_HOME, FLOW_MODELS, DEFAULT_MODEL, VIDEO_MODELS, DEFAULT_VIDEO_MODEL, pullUrl, asciiCopy, extFor, PORT };
