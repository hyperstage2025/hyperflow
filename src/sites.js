// Runway · Gemini 자동화 — Flow와 같은 하이퍼 플로우 전용 크롬 창(같은 프로필)에서 탭을 하나씩 따로 쓴다.
// 로그인은 사용자가 그 창에서 처음 한 번만 직접 한다. 사이트마다 한 번에 한 작업씩만 한다.
// 페이지 안에서 실행하는 코드는 함수로 써서 그대로 넘긴다(정규식의 \s 같은 글자가 깨지지 않게).
const fs = require("fs");
const path = require("path");
const { pullUrl, asciiCopy } = require("./flow");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 페이지 쪽 공용 도구: window.__hs
function pageLib() {
  const H = window.__hs || (window.__hs = {});
  H.qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  H.vis = (e) => { if (!e || !e.getBoundingClientRect) return false; const b = e.getBoundingClientRect(); if (b.width < 2 || b.height < 2) return false; const cs = getComputedStyle(e); return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0"; };
  H.txt = (e) => (((e.getAttribute && (e.getAttribute("aria-label") || e.getAttribute("title") || "")) || "") + " " + (e.innerText || e.value || "")).replace(/\s+/g, " ").trim();
  H.words = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), a = []; for (let n = w.nextNode(); n; n = w.nextNode()) { const t = (n.textContent || "").trim(); if (t) a.push(t); } return a.join(" ").replace(/\s+/g, " ").trim(); };
  H.find = (sel, re, root) => H.qa(sel, root).find((e) => H.vis(e) && re.test(H.txt(e)));
  // 로그인 버튼 찾기: 글자와 aria-label이 둘 다 'Sign in'이면 H.txt가 두 번 붙으므로 각각 본다 (화면 밖 탭에서도 찾게 보이는지 여부는 따지지 않음)
  H.signBtn = (re, vis) => H.qa("a, button, [role=button]").filter((b) => !vis || H.vis(b)).some((b) => re.test(((b.innerText || "").replace(/\s+/g, " ").trim())) || re.test((b.getAttribute("aria-label") || "").trim()));
  H.disabled = (b) => !!(b && (b.disabled || b.getAttribute("aria-disabled") === "true"));
  H.alerts = () => H.qa("[role=alert], [role=status], .toast, [class*=toast], [class*=Toast], [class*=snack]").filter(H.vis).map((e) => (e.innerText || "").trim()).filter(Boolean).join(" / ").slice(0, 400);
}

class Site {
  constructor(flow, { name, match, home }) {
    this.flow = flow; this.name = name; this.match = match; this.home = home;
    this.session = null; this.targetId = null; this.cdpRef = null; this.step = "";
    this.chain = Promise.resolve();
  }
  log(m) { this.flow.log(m); }
  get cdp() { return this.flow.cdp; }
  // 이 사이트 작업은 하나씩 차례로
  queue(fn) { const p = this.chain.then(fn, fn); this.chain = p.catch(() => {}); return p; }

  async page(open = true) {
    await this.flow.launch(undefined, { quiet: !!this.quiet });
    await this.flow.connect();
    const cdp = this.cdp;
    const { targetInfos } = await cdp.send("Target.getTargets");
    const pages = targetInfos.filter((t) => t.type === "page");
    let t = pages.find((x) => x.targetId === this.targetId && this.match.test(x.url)) || pages.find((x) => this.match.test(x.url));
    if (!t) {
      if (!open) return null;
      // 새 탭은 뒤에서 연다 (창을 앞으로 띄우지 않음)
      const r = await cdp.send("Target.createTarget", { url: this.home, background: true });
      t = { targetId: r.targetId, url: this.home };
      await sleep(3500);
    }
    if (this.session && this.targetId === t.targetId && this.cdpRef === cdp) return this.session;
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: t.targetId, flatten: true });
    this.session = sessionId; this.targetId = t.targetId;
    if (this.cdpRef !== cdp) { this.cdpRef = cdp; cdp.on("Target.detachedFromTarget", (p) => { if (p.sessionId === this.session) this.session = null; }); }
    await this.send("Page.enable"); await this.send("Runtime.enable"); await this.send("DOM.enable");
    // 뒤에 있는 탭이어도 화면이 멈추지 않게
    await this.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    if (this.onAttach) await this.onAttach().catch(() => {});
    return sessionId;
  }
  // 동시 작업용 일꾼: 같은 사이트를 자기 탭에서 따로 연다 (다른 작업을 기다리지 않음)
  worker(tag) {
    const base = this, w = Object.create(this);
    Object.assign(w, { isWorker: true, tag: tag || "", session: null, targetId: null, cdpRef: null, step: "", chain: Promise.resolve() });
    w.queue = (fn) => fn();
    w.page = async function (open = true, kind) {
      await base.flow.launch(undefined, { quiet: !!base.quiet }); const cdp = await base.flow.connect();
      if (this.targetId) { const { targetInfos } = await cdp.send("Target.getTargets"); if (!targetInfos.some((t) => t.targetId === this.targetId)) { this.targetId = null; this.session = null; } }
      if (!this.targetId) {
        if (!open) return null;
        const k = kind || this.kind || "video", ses = (base.sessions || {})[k], url = (ses && ses.url) || base.home;
        const r = await cdp.send("Target.createTarget", { url, background: true });
        this.targetId = r.targetId; this.session = null; await sleep(4500);
      }
      if (this.session && this.cdpRef === cdp) return this.session;
      const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: this.targetId, flatten: true });
      this.session = sessionId; this.cdpRef = cdp;
      cdp.on("Target.detachedFromTarget", (p) => { if (p.sessionId === this.session) this.session = null; });
      await this.send("Page.enable"); await this.send("Runtime.enable"); await this.send("DOM.enable");
      await this.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
      if (this.onAttach) await this.onAttach().catch(() => {});
      return sessionId;
    };
    w.close = async function () { const t = this.targetId; this.targetId = null; this.session = null; if (t && base.cdp) await base.cdp.send("Target.closeTarget", { targetId: t }).catch(() => {}); };
    return w;
  }
  async front() { if (this.isWorker || this.flow.windowMode === "back") return; try { await this.cdp.send("Target.activateTarget", { targetId: this.targetId }); } catch {} }
  send(method, params, timeout) { return this.cdp.send(method, params, this.session, timeout); }

  // fn(H, ...args) 를 페이지에서 실행하고 값을 돌려받는다
  async run(fn, args, timeout) {
    // 화면 요소(DOM)를 돌려주는 함수도 있다 — 요소는 값으로 넘어오지 않아(오류·빈 값) '찾았음(true)'으로 바꿔 돌려준다
    const expr = "(async () => { (" + pageLib.toString() + ")(); const __r = await (" + fn.toString() + ")(window.__hs, ..." + JSON.stringify(args || []) + "); return (__r && typeof __r === 'object' && __r.nodeType) ? true : __r; })()";
    const r = await this.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }, timeout || 60000);
    if (r.exceptionDetails) throw new Error(this.name + " 화면 처리 오류: " + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).split("\n")[0]);
    return r.result.value;
  }
  // 페이지 안에서 임의 함수 본문 실행 (Flow의 pullUrl 과 같은 모양)
  runBody(body, timeout) {
    const fn = new Function("return (async () => {\n" + body + "\n})")(); // eslint-disable-line no-new-func
    return this.run(fn, [], timeout);
  }
  async waitUntil(fn, args, ms, every) {
    const end = Date.now() + ms;
    for (;;) {
      const v = await this.run(fn, args).catch(() => null);
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(every || 600);
    }
  }
  // finder(H, ...args) 가 돌려주는 요소를 진짜 마우스로 클릭
  async click(finder, args, what) {
    const wrap = "async (H, ...a) => { const el = (" + finder.toString() + ")(H, ...a); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); await new Promise((r) => setTimeout(r, 250)); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width }; }";
    const rect = await this.run({ toString: () => wrap }, args);
    if (!rect || !rect.w) throw new Error(this.name + " 화면에서 '" + (what || "버튼") + "'을(를) 찾지 못했습니다. 화면이 바뀌었을 수 있습니다.");
    const base = { x: rect.x, y: rect.y, button: "left", clickCount: 1 };
    await this.send("Input.dispatchMouseEvent", Object.assign({}, base, { type: "mouseMoved", button: "none" }));
    await sleep(80);
    await this.send("Input.dispatchMouseEvent", Object.assign({}, base, { type: "mousePressed" }));
    await sleep(60);
    await this.send("Input.dispatchMouseEvent", Object.assign({}, base, { type: "mouseReleased" }));
    await sleep(300);
  }
  // finder가 요소를 찾는지만 확인
  has(finder, args) { return this.run({ toString: () => "(H, ...a) => !!(" + finder.toString() + ")(H, ...a)" }, args).catch(() => false); }
  async key(key, code, vk) {
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: code || key, windowsVirtualKeyCode: vk || 0 });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: code || key, windowsVirtualKeyCode: vk || 0 });
  }
  async goto(url) {
    const loaded = this.cdp.waitFor("Page.loadEventFired", (p, sid) => sid === this.session, 45000).catch(() => {});
    await this.send("Page.navigate", { url });
    await loaded; await sleep(2500);
  }
  // 입력칸에 글 넣기: 붙여넣기 → 안 되면 입력
  async typeInto(finder, text, what) {
    await this.click(finder, [], what || "입력칸");
    const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9가-힣]+/g, "");
    const want = norm(text).slice(0, 30);
    const readFn = "(H) => { const el = (" + finder.toString() + ")(H); return el ? (el.value != null && el.tagName === 'TEXTAREA' ? el.value : (el.innerText || el.textContent || '')) : ''; }";
    const read = () => this.run({ toString: () => readFn });
    const pasteFn = "(H, t) => { const el = (" + finder.toString() + ")(H); if (!el) return false; el.focus(); if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return false; const dt = new DataTransfer(); dt.setData('text/plain', t); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true; }";
    await this.run({ toString: () => pasteFn }, [text]);
    await sleep(500);
    if (norm(await read()).includes(want)) return;
    await this.send("Input.insertText", { text });
    await sleep(500);
    if (!norm(await read()).includes(want)) throw new Error(this.name + " 입력칸에 글이 들어가지 않았습니다.");
  }
  // 파일 올리기: trigger(있으면)를 눌러 파일 창을 가로채고, 없으면 페이지의 파일 입력칸에 바로 넣는다
  async setFiles(files, trigger, triggerArgs) {
    files = files.map((f) => asciiCopy(f));
    await this.send("Page.setInterceptFileChooserDialog", { enabled: true });
    try {
      let ev = null;
      if (trigger) {
        const w = this.cdp.waitFor("Page.fileChooserOpened", (p, sid) => sid === this.session, 8000);
        await this.click(trigger, triggerArgs || [], "파일 올리기").catch(() => {});
        ev = await w.catch(() => null);
      }
      if (ev) { await this.send("DOM.setFileInputFiles", { files: ev.mode === "selectSingle" ? files.slice(0, 1) : files, backendNodeId: ev.backendNodeId }); return true; }
      const { root } = await this.send("DOM.getDocument", { depth: -1, pierce: true });
      const { nodeIds } = await this.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "input[type=file]" });
      if (!nodeIds || !nodeIds.length) return false;
      let pick = nodeIds[nodeIds.length - 1];
      for (const id of nodeIds) {
        const { attributes } = await this.send("DOM.getAttributes", { nodeId: id });
        const i = attributes.indexOf("accept");
        if (i < 0 || /image|\*/.test(attributes[i + 1] || "")) { pick = id; break; }
      }
      await this.send("DOM.setFileInputFiles", { files, nodeId: pick });
      return true;
    } finally {
      await this.send("Page.setInterceptFileChooserDialog", { enabled: false }).catch(() => {});
    }
  }
  // 버튼을 눌러 시작되는 다운로드 하나를 끝까지 받는다
  async downloadBy(finder, args, what) {
    const begin = this.cdp.waitFor("Browser.downloadWillBegin", null, 30000);
    await this.click(finder, args, what);
    const info = await begin;
    const done = await this.cdp.waitFor("Browser.downloadProgress", (p) => p.guid === info.guid && (p.state === "completed" || p.state === "canceled"), 600000);
    if (done.state !== "completed") throw new Error("다운로드가 취소되었습니다.");
    const file = path.join(this.flow.dlDir, info.guid);
    for (let i = 0; i < 20 && !fs.existsSync(file); i++) await sleep(300);
    return { buffer: fs.readFileSync(file), ext: (path.extname(info.suggestedFilename || "") || ".bin").toLowerCase() };
  }
  pull(src) { return pullUrl((b, t) => this.runBody(b, t), src, sleep); }

  async snapshot(dir, tag, err) {
    try {
      if (!this.cdp || this.cdp.closed || !this.session) return null;
      fs.mkdirSync(dir, { recursive: true });
      const d = new Date(), two = (x) => String(x).padStart(2, "0");
      const base = String(d.getFullYear()).slice(2) + two(d.getMonth() + 1) + two(d.getDate()) + "_" + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + "_" + (this.name + "_" + (tag || "")).replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 34);
      const shot = await this.send("Page.captureScreenshot", { format: "png" }, 20000).catch(() => null);
      if (shot) fs.writeFileSync(path.join(dir, base + ".png"), Buffer.from(shot.data, "base64"));
      const info = await this.run((H) => ({
        url: location.href, title: document.title, alerts: H.alerts(),
        buttons: H.qa("button, [role=button], [role=switch]").filter(H.vis).map((b) => H.txt(b)).filter(Boolean).slice(0, 80),
        inputs: H.qa("textarea, [contenteditable=true], input[type=file]").map((e) => e.tagName + (H.vis(e) ? "" : "(숨김)") + " " + (e.getAttribute("placeholder") || e.getAttribute("aria-label") || e.getAttribute("accept") || "")).slice(0, 20),
        videos: H.qa("video").length,
      })).catch((e) => ({ error: e.message }));
      fs.writeFileSync(path.join(dir, base + ".json"), JSON.stringify({ at: d.toISOString(), site: this.name, step: this.step || "", error: err ? String(err.message || err) : "", page: info }, null, 2), "utf8");
      return base;
    } catch { return null; }
  }
  // 사용자가 '열기 · 로그인'을 누르면: 숨은 창이어도 바로 보이는 창으로 바꿔 이 사이트 탭을 앞으로
  async open() { const r = await this.flow.showForUser(this.home); if (r && r.waiting) return { waiting: true }; await this.page(true); await this.reveal(); return this.status(); }
  async reveal() { try { const w = await this.cdp.send("Browser.getWindowForTarget", { targetId: this.targetId }); await this.cdp.send("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } }); } catch {} try { await this.cdp.send("Target.activateTarget", { targetId: this.targetId }); } catch {} await this.send("Page.bringToFront", {}).catch(() => {}); }
}

// ======================= Runway (Unlimited 전용) =======================
// 크레딧 모드로는 절대 생성하지 않는다: Unlimited(Explore) 모드가 켜져 있고, 생성 버튼에 크레딧 숫자가 없을 때만 누른다.
const R = {
  prompt: (H) => H.qa("textarea, [contenteditable=true][role=textbox], div[contenteditable=true]").filter(H.vis)
    .sort((a, b) => (/prompt|describe|프롬프트|설명/i.test(H.txt(b) + (b.getAttribute("placeholder") || "") + (b.getAttribute("data-placeholder") || "")) ? 1 : 0) - (/prompt|describe|프롬프트|설명/i.test(H.txt(a) + (a.getAttribute("placeholder") || "") + (a.getAttribute("data-placeholder") || "")) ? 1 : 0) || b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0] || null,
  gen: (H) => H.qa("button").filter((b) => H.vis(b) && /^(generate|생성)(\b|\s|$)/i.test(H.txt(b).replace(/^[^A-Za-z가-힣]+/, ""))).pop() || null,
  inspect: (H) => {
    const gen = H.qa("button").filter((b) => H.vis(b) && /^(generate|생성)(\b|\s|$)/i.test(H.txt(b).replace(/^[^A-Za-z가-힣]+/, ""))).pop();
    const genText = gen ? H.txt(gen) : "";
    const RE = /explore\s*mode|unlimited|무제한|탐색\s*모드|익스플로어/i;
    const isOn = (e) => e.getAttribute("aria-checked") === "true" || e.checked === true || e.getAttribute("aria-pressed") === "true" || /^(checked|on|active)$/i.test(e.getAttribute("data-state") || "");
    let toggle = null;
    for (const e of H.qa("[role=switch], input[type=checkbox], button[aria-pressed], button[data-state], [role=checkbox]")) {
      let ctx = e, hit = false;
      for (let k = 0; k < 4 && ctx; k++, ctx = ctx.parentElement) { if (RE.test(H.txt(ctx).slice(0, 200))) { hit = true; break; } }
      if (hit && (H.vis(e) || H.vis(e.parentElement))) { toggle = { on: isOn(e), label: H.txt(e).slice(0, 60) }; break; }
    }
    // 2026-12 Runway 화면: 세션 머리줄의 모드 버튼("∞ Unlimited" / "246 credits")을 누르면 Unlimited·Credits 라디오가 나온다
    const radio = H.qa("[role=radio]").filter(H.vis).find((e) => /^unlimited$/i.test(H.words(e)));
    if (radio) toggle = { on: radio.getAttribute("aria-checked") === "true" || radio.getAttribute("data-selected") === "true", label: "Unlimited", radio: true };
    const modeBtn = H.qa("button[aria-expanded], button[aria-haspopup]").filter((b) => H.vis(b) && b.getAttribute("data-testid") !== "account-switcher" && !b.closest("nav, aside")).find((b) => /^(∞\s*)?unlimited$/i.test(H.words(b)) || /^[\d,]+\s*credits?(\s|$)/i.test(H.words(b)));
    const mode = modeBtn ? (/unlimited/i.test(H.words(modeBtn)) ? "unlimited" : "credits") : "";
    if (mode && !(toggle && toggle.radio)) toggle = { on: mode === "unlimited", label: H.words(modeBtn).slice(0, 40), header: true };
    const signIn = /\/(login|signin|sign-in|signup)/i.test(location.pathname) || H.signBtn(/^(log in|sign in|로그인)$/i, true);
    const mb = H.qa("button").filter(H.vis).find((b) => /^(video|image) models$/i.test(b.getAttribute("aria-label") || ""));
    const model = mb ? H.words(mb) : H.qa("button, [role=combobox]").filter(H.vis).map(H.txt).find((t) => t.length < 60 && /(gen-?\d|seedance|veo|kling|aleph|wan\b|hailuo|act-?two|frames)/i.test(t)) || "";
    const costText = genText.replace(/gen-?\d(\.\d)?/ig, "");
    return {
      url: location.href, signIn, hasPrompt: !!document.querySelector("textarea, [contenteditable=true]"), hasGen: !!gen, genDisabled: gen ? H.disabled(gen) : null, genText,
      cost: /\d/.test(costText) || /credit|크레딧/i.test(costText), toggle, mode, getCredits: !gen && !!H.qa("button").filter(H.vis).find((b) => /^get credits$/i.test(H.words(b))), unlimitedText: false, model, alerts: H.alerts(),
      videos: H.qa("video").map((v) => v.currentSrc || v.src || (v.querySelector("source") || {}).src || "").filter((s) => s && !/^data:/.test(s)),
    };
  },
  modeBtn: (H) => H.qa("button[aria-expanded], button[aria-haspopup]").filter((b) => H.vis(b) && b.getAttribute("data-testid") !== "account-switcher" && !b.closest("nav, aside")).find((b) => /^(∞\s*)?unlimited$/i.test(H.words(b)) || /^[\d,]+\s*credits?(\s|$)/i.test(H.words(b))) || null,
  toggle: (H) => {
    const RE = /explore\s*mode|unlimited|무제한|탐색\s*모드|익스플로어/i;
    for (const e of H.qa("[role=switch], input[type=checkbox], button[aria-pressed], button[data-state], [role=checkbox]")) {
      let ctx = e;
      for (let k = 0; k < 4 && ctx; k++, ctx = ctx.parentElement) if (RE.test(H.txt(ctx).slice(0, 200))) return H.vis(e) ? e : e.parentElement;
    }
    return null;
  },
};

class Runway extends Site {
  constructor(flow) { super(flow, { name: "Runway", match: /runwayml\.com/, home: "https://app.runwayml.com/" }); this.models = { list: [], at: 0 }; this.sessions = {}; this.kind = "video"; }
  // 만들 세션(탭) 지정: 영상용·이미지용 따로. 탭 번호는 창을 다시 열면 바뀌므로 주소도 같이 기억한다
  setSessions(s) { this.sessions = Object.assign({}, s || {}); }
  async page(open = true, kind) {
    const k = kind || this.kind || "video", ses = this.sessions[k];
    if (ses && (ses.targetId || ses.url)) {
      await this.flow.launch(); await this.flow.connect();
      const { targetInfos } = await this.cdp.send("Target.getTargets");
      const pages = targetInfos.filter((t) => t.type === "page" && this.match.test(t.url));
      let t = pages.find((x) => x.targetId === ses.targetId) || pages.find((x) => ses.url && x.url.split("?")[0] === ses.url.split("?")[0]);
      if (!t && open && ses.url) { const r = await this.cdp.send("Target.createTarget", { url: ses.url, background: true }); t = { targetId: r.targetId, url: ses.url }; await sleep(4000); }
      if (t) { if (t.targetId !== this.targetId) { this.session = null; this.targetId = t.targetId; } ses.targetId = t.targetId; }
    }
    return super.page(open);
  }

  async status() {
    if (!(await this.flow.alive())) return { running: false };
    try {
      const s = await this.page(false);
      if (!s) return { running: true, open: false };
      const i = await this.run(R.inspect);
      const li = await this.run((H) => !!H.qa("button, a").find((b) => /personal\s*·|\bworkspace\b|my assets|내 에셋/i.test(H.txt(b))) || !!H.qa("a[href*='sessionId=']").length).catch(() => false);
      return { running: true, open: true, url: i.url, signIn: i.signIn, loggedIn: !i.signIn && (li || (i.hasPrompt && i.hasGen)), ready: i.hasPrompt && i.hasGen, unlimited: this.unlimitedOk(i), unlimitedText: i.toggle ? (i.toggle.on ? "켜짐" : "꺼짐") : i.unlimitedText ? "표시 있음" : "확인 안 됨", cost: i.cost, model: i.model };
    } catch (e) { return { running: true, open: true, error: e.message }; }
  }
  unlimitedOk(i) { return !i.cost && !i.getCredits && !!(i.toggle && i.toggle.on); }

  // Unlimited가 꺼져 있으면 켜 보고, 그래도 확인이 안 되면 멈춘다 (생성하지 않음)
  async ensureUnlimited() {
    this.step = "Unlimited 모드 확인";
    let i = await this.run(R.inspect);
    if (i.toggle && !i.toggle.on && !i.getCredits) {
      this.log("· Runway Unlimited 모드로 바꿉니다");
      if (i.toggle.header || i.toggle.radio) {
        // 머리줄 모드 버튼 → Unlimited 라디오
        if (!i.toggle.radio) await this.click(R.modeBtn, [], "Unlimited/Credits 모드 버튼");
        await this.waitUntil((H) => !!H.qa("[role=radio]").filter(H.vis).find((e) => /^unlimited$/i.test(H.words(e))), [], 4000, 250);
        await this.click((H) => H.qa("[role=radio]").filter(H.vis).find((e) => /^unlimited$/i.test(H.words(e))) || null, [], "Unlimited").catch(() => {});
        await sleep(900);
        await this.key("Escape", "Escape", 27);
      } else await this.click(R.toggle, [], "Unlimited 모드 스위치");
      await sleep(900);
      i = await this.run(R.inspect);
    }
    if (!this.unlimitedOk(i)) {
      const why = i.getCredits ? "지금 모델(" + (i.model || "?") + ")은 Unlimited로 만들 수 없어 'Get Credits'만 보입니다 — Unlimited가 되는 모델(예: Seedance 2.5, Kling 4.0, Gen-4 Turbo)을 고르세요" : i.cost ? "생성 버튼에 크레딧 표시가 있습니다(" + i.genText + ")" : i.toggle ? "Unlimited 모드가 꺼져 있습니다" : "화면에서 Unlimited 모드를 확인할 수 없습니다";
      throw new Error("Runway를 크레딧 모드로 생성하지 않도록 멈췄습니다 — " + why + ".");
    }
    this.log("· Runway Unlimited 모드 확인됨");
    return i;
  }

  // 생성 없이 화면만 점검
  async selfCheck() {
    const out = [], add = (name, ok, detail) => out.push({ name, ok, detail: detail || "" });
    try { await this.page(true); await this.front(); add("Runway 탭", true); } catch (e) { add("Runway 탭", false, e.message); return out; }
    await this.waitUntil((H) => !!document.querySelector("textarea, [contenteditable=true], button"), [], 15000);
    const i = await this.run(R.inspect);
    add("로그인", !i.signIn, i.signIn ? "Runway 창에서 로그인이 필요합니다" : "");
    add("영상 생성 화면", i.hasPrompt && i.hasGen, i.hasPrompt && i.hasGen ? i.url : "Runway 창에서 영상 생성 화면을 열어 주세요");
    add("모델", !!i.model, i.model || "모델 이름을 찾지 못했습니다");
    add("Unlimited 모드", this.unlimitedOk(i), i.toggle ? "스위치 " + (i.toggle.on ? "켜짐" : "꺼짐") : i.unlimitedText ? "표시 있음" : "확인 안 됨");
    add("크레딧 표시 없음", !i.cost, i.cost ? "생성 버튼: " + i.genText : "");
    return out;
  }


  // ---- 모델 목록 전체 읽기 / 이름으로 고르기 (Unlimited 확인은 생성 때 따로 한다) ----
  async openModelPicker() {
    await this.run(pickerLib);
    // 생성 도구의 모델 버튼만 (런웨이 채팅창의 Sonnet·GPT 같은 대화 모델 버튼은 제외)
    const opener = (H) => H.qa("button").filter(H.vis).find((b) => /^(video|image) models$/i.test(b.getAttribute("aria-label") || "")) || H.qa("button, [role=combobox]").filter((b) => H.vis(b) && !b.closest("[role=dialog], [role=listbox], [role=menu]")).find((b) => { const t = H.txt(b); return t.length < 60 && !/(sonnet|opus|haiku|fable|gpt|claude|gemini \d|reasoning|responses)/i.test(t) && /(gen-?\d|seedance|veo|kling|aleph|wan\b|hailuo|act-?two|frames|nano ?banana|imagen|flux|seedream|ideogram|gpt-?image|model)/i.test(t); }) || null;
    for (let k = 0; k < 3; k++) { if (!(await this.run((H) => H.layers().length).catch(() => 0))) break; await this.key("Escape", "Escape", 27); await sleep(250); }
    await this.click(opener, [], "모델 고르기");
    let ok = await this.waitUntil((H) => H.layers().some((l) => H.optsIn(l).length > 1), [], 6000, 300);
    if (!ok) { await this.front(); await sleep(600); await this.click(opener, [], "모델 고르기"); ok = await this.waitUntil((H) => H.layers().some((l) => H.optsIn(l).length > 1), [], 6000, 300); }
    if (!ok) throw new Error("Runway 모델 목록 창이 열리지 않았습니다. Runway 창에서 영상 생성 화면을 열어 주세요.");
  }
  async listModels(kind) {
    return this.queue(async () => {
      this.kind = kind === "image" ? "image" : "video";
      await this.page(true, this.kind);
      const i = await this.run(R.inspect);
      if (i.signIn) throw new Error("Runway 창에서 로그인이 필요합니다.");
      await this.openModelPicker();
      const readOpts = () => this.run((H) => { const out = []; const opts = H.qa("[role=option]").filter(H.vis); const src = opts.length ? opts : H.layers().flatMap((l) => H.optsIn(l)); for (const b of src) { const name = H.leafName(b); const all = H.words(b); out.push({ name, desc: all.replace(name, "").replace(/^\s*•\s*/, "").replace(/\s*•\s*/g, " · ").trim().slice(0, 80) }); } return out; });
      // 모델 창 위쪽 분류(Recent · Featured · Runway · ByteDance …)를 하나씩 눌러 전체 목록을 모은다
      const chips = await this.run((H) => { const box = H.qa("input").filter(H.vis).find((x) => /search (video|image)? ?models/i.test(x.placeholder || "")); const dlg = box && box.closest("[role=dialog], section, [data-radix-popper-content-wrapper]"); if (!dlg) return []; return H.qa("button", dlg).filter((b) => H.vis(b) && !b.closest("[role=listbox]") && H.words(b) && H.words(b).length < 24).map((b) => H.words(b)); }).catch(() => []);
      const seen = new Map();
      const addAll = (arr, grp) => arr.forEach((o) => { const k = (o.name || "").toLowerCase(); if (!o.name || o.name.length > 50 || seen.has(k)) return; seen.set(k, Object.assign({ group: grp }, o)); });
      addAll(await readOpts(), "");
      for (const c of chips) {
        if (/^recent$/i.test(c)) continue;
        await this.click((H, c) => { const box = H.qa("input").filter(H.vis).find((x) => /search (video|image)? ?models/i.test(x.placeholder || "")); const dlg = box && box.closest("[role=dialog], section, [data-radix-popper-content-wrapper]"); return dlg ? H.qa("button", dlg).filter((b) => H.vis(b) && !b.closest("[role=listbox]")).find((b) => H.words(b) === c) || null : null; }, [c], c).catch(() => {});
        await sleep(500);
        addAll(await readOpts(), /^featured$/i.test(c) ? "" : c);
      }
      const opts = [...seen.values()];
      await this.key("Escape", "Escape", 27);
      const LLM = /(sonnet|opus|haiku|fable|gpt-?\d|claude|gemini \d|astra|reasoning|responses)/i;
      const list = opts.filter((o) => !LLM.test(o.name + " " + (o.desc || ""))).map((o) => ({ id: o.name, name: o.name, desc: o.desc || o.spec || "", tag: o.tag, group: o.group || "" }));
      if (!list.length) throw new Error("이 탭은 Runway " + (this.kind === "image" ? "이미지" : "영상") + " 생성 화면이 아니에요 (채팅 화면의 대화 모델만 보여요). Runway에서 " + (this.kind === "image" ? "이미지(Generate Image)" : "영상(Generate Video)") + " 화면을 연 뒤 [세션 지정]을 해 주세요.");
      this.models = { list, at: Date.now() };
      return list;
    });
  }
  async selectModel(name) {
    const i = await this.run(R.inspect);
    if (normName(i.model) === normName(name)) return true;
    await this.openModelPicker();
    const w = normName(name);
    const finder = (H, w) => { const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9.가-힣]+/g, ""); const opts = H.qa("[role=option]").filter(H.vis); const all = opts.length ? opts : H.layers().reverse().flatMap((l) => H.optsIn(l)); return all.find((x) => norm(H.leafName(x)) === w) || null; };
    if (!(await this.has(finder, [w]))) {
      // 'Recent' 탭에 없으면 검색칸에 이름을 넣어 찾는다
      const box = (H) => H.qa("input").filter(H.vis).find((x) => /search (video|image)? ?models|모델 검색/i.test(x.placeholder || x.getAttribute("aria-label") || "")) || null;
      if (await this.has(box)) { await this.click(box, [], "모델 검색칸"); await this.send("Input.insertText", { text: name }); await sleep(900); }
    }
    if (!(await this.has(finder, [w]))) { await this.key("Escape", "Escape", 27); throw new Error("Runway 모델 목록에서 '" + name + "'을(를) 찾지 못했습니다. 모델 목록을 새로 읽어 보세요."); }
    await this.click(finder, [w], name);
    await sleep(1200);
    await this.key("Escape", "Escape", 27).catch(() => {});
    return true;
  }
  // 내 Runway 세션 목록 (왼쪽 Recents) — 생성하지 않음
  async listSessions() {
    return this.queue(async () => {
      this.kind = "video"; await this.page(true, "video");
      const read = () => this.run((H) => { const out = [], seen = new Set(); for (const a of H.qa("a[href*='sessionId=']")) { const u = new URL(a.href, location.href); const id = u.searchParams.get("sessionId"); if (!id || seen.has(id)) continue; seen.add(id); const t = (a.innerText || a.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim(); out.push({ id, title: t || "이름 없는 세션", url: u.origin + u.pathname + "?sessionId=" + id + "&mode=tools", thumb: (a.querySelector("img") || {}).src || "" }); } return { out, here: location.href, signIn: /\/(login|signin)/i.test(location.pathname) }; });
      let r = await this.waitUntil(async (H) => H.qa("a[href*='sessionId=']").length > 0, [], 12000, 500).then(() => read());
      if ((!r || !r.out.length) && !(r && r.signIn)) { await this.goto(this.home); await this.waitUntil((H) => H.qa("a[href*='sessionId=']").length > 0, [], 15000, 500); r = await read(); }
      if (r && r.signIn) throw new Error("Runway 창에서 로그인이 필요합니다.");
      return (r && r.out) || [];
    });
  }
  // 새 세션 만들기 → { id, title, url }
  async newSession() {
    return this.queue(async () => {
      this.kind = "video"; await this.page(true, "video"); await this.front();
      const cur = () => this.run(() => new URL(location.href).searchParams.get("sessionId") || "");
      const nb = (H) => H.qa("button, a").filter(H.vis).find((b) => /^new session$/i.test(H.words(b))) || null;
      if (!(await this.has(nb))) {
        // 홈(채팅) 화면이면 기존 세션이나 Tool 화면으로 가서 'New Session' 버튼을 쓴다
        const link = await this.run((H) => { const a = H.qa("a[href*='sessionId=']")[0]; return a ? a.href : ""; });
        if (link) await this.goto(link);
        else await this.click((H) => H.qa("a, button").filter(H.vis).find((b) => /^tool$/i.test(H.words(b))) || null, [], "Tool").catch(() => {});
        await this.waitUntil(nb, [], 15000, 500);
      }
      const before = await cur();
      await this.click(nb, [], "New Session");
      const ok = await this.waitUntil((H, b) => { const id = new URL(location.href).searchParams.get("sessionId"); return id && id !== b ? id : null; }, [before], 20000, 500);
      if (!ok) throw new Error("Runway에서 새 세션을 만들지 못했어요. Runway 창에서 'New Session'을 직접 누른 뒤 목록을 새로 읽어 주세요.");
      const href = await this.run(() => location.origin + location.pathname + "?sessionId=" + new URL(location.href).searchParams.get("sessionId") + "&mode=tools");
      return { id: ok, title: "새 세션", url: href };
    });
  }
  // 입력줄 '출력 종류'(Video/Image) 맞추기
  async setOutput(kind) {
    const cur = await this.run((H) => { const b = H.qa("button").filter(H.vis).find((x) => /^output type/i.test(x.getAttribute("aria-label") || "")); return b ? b.getAttribute("aria-label") : ""; });
    if (!cur || new RegExp(kind, "i").test(cur)) return true;
    await this.click((H) => H.qa("button").filter(H.vis).find((x) => /^output type/i.test(x.getAttribute("aria-label") || "")) || null, [], "출력 종류");
    await sleep(500);
    await this.click((H, k) => H.qa("[role=option], [role=menuitem], [role=menuitemradio], button").filter(H.vis).find((x) => new RegExp("^" + k + "$", "i").test(H.words(x))) || null, [kind], kind);
    await sleep(800);
    return true;
  }
  // 시작 이미지: Keyframes 모드의 First Frame 칸에 넣는다 (지금 만든 이미지가 그대로 첫 장면). Keyframes가 없는 모델이면 레퍼런스로.
  async putFirstFrame(image) {
    const modeOf = () => this.run((H) => { const b = H.qa("button").filter(H.vis).find((x) => /^model mode/i.test(x.getAttribute("aria-label") || "")); return b ? H.words(b) : ""; });
    let mode = await modeOf();
    if (mode && !/keyframe/i.test(mode)) {
      await this.click((H) => H.qa("button").filter(H.vis).find((x) => /^model mode/i.test(x.getAttribute("aria-label") || "")) || null, [], "모드");
      await sleep(600);
      const has = await this.has((H) => H.qa("[role=option], [role=menuitem], [role=menuitemradio], [role=radio], button").filter(H.vis).find((x) => /^keyframes?$/i.test(H.words(x))) || null);
      if (has) { await this.click((H) => H.qa("[role=option], [role=menuitem], [role=menuitemradio], [role=radio], button").filter(H.vis).find((x) => /^keyframes?$/i.test(H.words(x))) || null, [], "Keyframes"); await sleep(900); }
      else await this.key("Escape", "Escape", 27);
      mode = await modeOf();
    }
    const up = asciiCopy(image), base = path.basename(up);
    const slot = /keyframe/i.test(mode) ? "Add First Frame" : "Add reference";
    this.log("· Runway: 시작 이미지를 " + (/keyframe/i.test(mode) ? "첫 프레임(First Frame)" : "레퍼런스") + "으로 올리는 중");
    const opener = (H, lab) => H.qa("button").filter(H.vis).find((b) => (b.getAttribute("aria-label") || "") === lab) || null;
    const openPanel = async () => { await this.click(opener, [slot], slot); return this.waitUntil((H) => !!H.qa("[role=row]").find((r) => /^upload files$/i.test(r.getAttribute("aria-label") || "")), [], 6000, 300); };
    const attachBtn = (H, b) => { const row = H.qa("[role=row]").find((r) => (r.getAttribute("aria-label") || "").startsWith(b)); return row ? H.qa("button", row).find((x) => /^attach /i.test(x.getAttribute("aria-label") || "")) || null : null; };
    let panel = await openPanel();
    if (!panel) throw new Error("Runway에서 '" + slot + "' 칸을 열지 못했어요.");
    // 같은 파일이 이미 올라가 있으면 다시 올리지 않고 붙인다
    if (!(await this.has(attachBtn, [base]))) {
      const put = await this.setFiles([image], (H) => { const r = H.qa("[role=row]").find((x) => /^upload files$/i.test(x.getAttribute("aria-label") || "")); return r ? (r.querySelector("[role=gridcell]") || r) : null; });
      if (!put) throw new Error("Runway에 시작 이미지를 올리지 못했어요.");
      const done = await this.waitUntil((H, b) => { const row = H.qa("[role=row]").find((r) => (r.getAttribute("aria-label") || "").startsWith(b)); if (row) return true; return H.qa("button").filter(H.vis).some((x) => /^(remove|clear) (first frame|reference)/i.test(x.getAttribute("aria-label") || "")); }, [base], 90000, 1000);
      if (!done) this.log("· 업로드 목록에서 올린 이미지를 아직 못 찾았어요. 계속 확인합니다.");
    }
    // 업로드 뒤 칸에 바로 들어갔는지 확인 → 아니면 업로드 목록에서 Attach
    const filled = (H, lab) => !H.qa("button").filter(H.vis).some((b) => (b.getAttribute("aria-label") || "") === lab) || H.qa("img").filter(H.vis).some((im) => { const c = im.closest("[aria-label]"); return c && /first frame|reference/i.test(c.getAttribute("aria-label") || "") && !/^add /i.test(c.getAttribute("aria-label") || ""); });
    await sleep(1500);
    if (!(await this.has(filled, [slot]))) {
      if (!(await this.has(attachBtn, [base]))) { await this.key("Escape", "Escape", 27); await sleep(300); panel = await openPanel(); }
      if (await this.has(attachBtn, [base])) { await this.click(attachBtn, [base], "Attach " + base); await sleep(1500); }
    }
    await this.key("Escape", "Escape", 27).catch(() => {});
    await sleep(500);
    if (slot === "Add First Frame" && !(await this.has(filled, [slot]))) throw new Error("Runway 첫 프레임 칸에 이미지가 들어가지 않았어요. Runway 창을 확인해 주세요.");
    this.log("· 시작 이미지를 넣었어요 (" + (slot === "Add First Frame" ? "첫 프레임" : "레퍼런스") + ")");
  }
  // 이미지(시작 프레임) + 프롬프트로 영상 한 개 → 영상 주소
  async generateVideo({ prompt, image, model, timeoutMs }) {
    const ses = (this.sessions || {}).video;
    if (!ses || !ses.url) throw new Error("영상을 만들 Runway 세션을 먼저 고르세요. (영상 만들기 창의 'Runway 세션'에서 고르거나 새로 만들 수 있어요)");
    this.kind = "video"; await this.page(true, "video"); await this.front();
    this.step = "Runway 세션 화면 확인";
    // 세션 주소가 아닌 곳(홈·채팅)에 있으면 세션으로 이동
    const here = await this.run(() => location.href).catch(() => "");
    const sid = (ses.url.match(/sessionId=([\w-]+)/) || [])[1];
    if (sid && !here.includes(sid)) await this.goto(ses.url);
    const ok = await this.waitUntil((H) => !!document.querySelector("textarea, [contenteditable=true]") && !!H.qa("button").find((b) => /^(video|image) models$|^output type/i.test(b.getAttribute("aria-label") || "")), [], 40000);
    let i = await this.run(R.inspect);
    if (i.signIn) throw new Error("Runway 창에서 로그인이 필요합니다. 열린 창에서 로그인한 뒤 다시 실행하세요.");
    if (!ok) throw new Error("Runway 세션 화면(영상 만들기 입력줄)이 열리지 않았어요. 고른 세션이 맞는지 확인해 주세요: " + (ses.title || ses.url));
    // 출력 종류가 이미지로 되어 있으면 영상으로
    await this.setOutput("video").catch((e) => this.log("· " + e.message));
    if (model) {
      if (normName(i.model) !== normName(model)) { this.step = "모델 고르기"; this.log("· Runway 모델을 " + model + "(으)로 바꿉니다"); await this.selectModel(model).catch((e) => this.log("· " + e.message)); i = await this.run(R.inspect); }
      if (normName(i.model) !== normName(model)) throw new Error("Runway 화면의 모델이 " + model + "이(가) 아닙니다 (현재: " + (i.model || "확인 불가") + "). 모델 목록을 새로 읽거나 Runway 창에서 직접 골라 주세요.");
    }
    if (image) {
      this.step = "시작 이미지 넣기";
      await this.putFirstFrame(image);
    }
    this.step = "프롬프트 입력";
    if (prompt) await this.typeInto(R.prompt, prompt, "프롬프트 입력칸");
    await this.waitUntil((H) => { const b = H.qa("button").filter((x) => H.vis(x) && /^(generate|생성)(\b|\s|$)/i.test(H.txt(x).replace(/^[^A-Za-z가-힣]+/, ""))).pop(); return !!b && !H.disabled(b); }, [], 90000, 1000);
    i = await this.ensureUnlimited();
    if (i.genDisabled) throw new Error("Runway 생성 버튼이 비활성 상태입니다. 이미지 업로드가 끝났는지 Runway 창을 확인하세요.");
    const before = new Set(i.videos.map((s) => s.split("?")[0]));
    this.step = "생성 버튼 누르기";
    await this.click(R.gen, [], "Generate");
    this.log("Runway(Unlimited) 생성 요청을 보냈습니다. 대기열에 따라 몇 분~수십 분 걸릴 수 있습니다…");
    this.step = "영상 결과 기다리기";
    this.hint = "";
    const end = Date.now() + (timeoutMs || 1800000);
    let found = null, stable = 0;
    while (Date.now() < end) {
      await sleep(5000);
      // Runway 화면에 보이는 대기열·진행 표시 (있을 때만)
      this.hint = await this.run(() => {
        const t = document.body ? document.body.innerText || "" : "";
        const q = t.match(/(In queue[^\n]{0,40}|Queued[^\n]{0,30}|Position[^\n]{0,20}|Starting[^\n]{0,20}|대기열[^\n]{0,30}|대기 중[^\n]{0,20}|생성 중[^\n]{0,20}|Generating[^\n]{0,20})/i);
        return q ? q[0].trim().slice(0, 60) : "";
      }).catch(() => "");
      const cur = await this.run(R.inspect).catch(() => null);
      if (!cur) continue;
      const fresh = cur.videos.filter((s) => !before.has(s.split("?")[0]));
      if (fresh.length) { if (found === fresh[0]) { if (Date.now() - stable > 6000) break; } else { found = fresh[0]; stable = Date.now(); } }
      if (!found && /(fail|error|moderat|flagged|not allowed|실패|오류|차단)/i.test(cur.alerts)) throw new Error("Runway: " + cur.alerts.slice(0, 200));
    }
    this.hint = "";
    if (!found) throw new Error("시간 안에 Runway 영상이 나오지 않았습니다. Runway 창을 확인하세요 (나중에 나오면 Runway에서 직접 받으세요).");
    return found;
  }
}

// ======================= Gemini (구글 구독, 웹) =======================
const G = {
  // 2026-12 Gemini 화면 개편: 입력칸이 aria-label "Gemini 프롬프트 입력" 인 contenteditable DIV 로 바뀜
  editor: (H) => H.qa("rich-textarea [contenteditable], div.ql-editor[contenteditable], [role=textbox][contenteditable], [contenteditable][aria-label*=프롬프트], [contenteditable][aria-label*=prompt i], [contenteditable][aria-label*=Gemini], textarea[aria-label*=Gemini], textarea[aria-label*=프롬프트]").filter((e) => e.getAttribute("contenteditable") !== "false").reduce((best, e) => best && H.vis(best) ? best : (H.vis(e) || (!best && getComputedStyle(e).display !== "none" && e.isConnected)) ? e : best, null), // 창이 뒤에 숨어 크기가 0이어도 입력칸 자체는 쓸 수 있다
  send: (H) => H.qa("button").filter(H.vis).find((b) => /메시지 보내기|보내기|send message|^send$/i.test(b.getAttribute("aria-label") || "") ) || null,
  stop: (H) => H.qa("button").filter(H.vis).find((b) => /대답 생성 중지|생성 중지|stop response|stop generating|^stop$/i.test(b.getAttribute("aria-label") || "")) || null,
  uploadMenu: (H) => H.qa("button").filter(H.vis).find((b) => /파일 업로드 메뉴|업로드 메뉴|업로드 및 도구|upload file menu|upload and tools|open upload|파일 추가|add files|도구 추가/i.test(b.getAttribute("aria-label") || "")) || null,
  uploadItem: (H) => H.qa("[role=menuitem], button, [role=option]").filter(H.vis).find((b) => /^(파일 업로드|업로드|upload files?|파일|사진 및 파일|파일 및 사진|사진|이미지 업로드)$/i.test(H.txt(b).replace(/^[^A-Za-z가-힣]+/, "").trim()) || /파일 업로드|upload files?|사진 및 파일|이미지 업로드/i.test(b.getAttribute("aria-label") || "")) || null,
  state: (H) => {
    const rs = H.qa("model-response, [data-test-id=model-response], div.model-response-text");
    const last = rs[rs.length - 1];
    const body = last ? (last.querySelector("message-content") || last) : null;
    const imgs = last ? H.qa("img", last).filter((im) => im.naturalWidth >= 256 && !/avatar|profile|logo|favicon/i.test(im.src + " " + (im.alt || ""))) : [];
    const stop = H.qa("button").filter(H.vis).find((b) => /대답 생성 중지|생성 중지|stop response|stop generating|^stop$/i.test(b.getAttribute("aria-label") || ""));
    const signIn = /accounts\.google\.com/.test(location.href) || H.signBtn(/^(로그인|sign in)$/i);
    return { n: rs.length, text: body ? (body.innerText || "").trim() : "", busy: !!stop, imgs: imgs.map((im) => im.currentSrc || im.src), signIn, alerts: H.alerts(),
      editor: !!H.qa("rich-textarea [contenteditable], div.ql-editor[contenteditable], [role=textbox][contenteditable], [contenteditable][aria-label*=프롬프트], [contenteditable][aria-label*=prompt i], [contenteditable][aria-label*=Gemini], textarea[aria-label*=Gemini], textarea[aria-label*=프롬프트]").filter((e) => e.getAttribute("contenteditable") !== "false").some((e) => H.vis(e) || (e.isConnected && getComputedStyle(e).display !== "none")),
      chips: H.qa("uploader-file-preview, [data-test-id*=file-preview], .file-preview, img[src^='blob:']").filter(H.vis).length };
  },
  imgDownload: (H) => {
    const rs = H.qa("model-response, [data-test-id=model-response], div.model-response-text"); const last = rs[rs.length - 1]; if (!last) return null;
    return H.qa("button", last).find((b) => /원본 크기|전체 크기|full.?size|download full|다운로드|download/i.test(b.getAttribute("aria-label") || b.getAttribute("mattooltip") || "")) || null;
  },
  imgHover: (H) => { const rs = H.qa("model-response, [data-test-id=model-response], div.model-response-text"); const last = rs[rs.length - 1]; if (!last) return null; return H.qa("img", last).find((im) => im.naturalWidth >= 256) || null; },
};

class Gemini extends Site {
  // 기획·글 담당: 처음 한 번 로그인한 뒤에는 늘 뒤에서 (창을 띄우거나 앞으로 가져오지 않음)
  get quiet() { return true; }
  constructor(flow) { super(flow, { name: "Gemini", match: /gemini\.google\.com/, home: "https://gemini.google.com/app" }); }

  async status() {
    if (!(await this.flow.alive())) return { running: false };
    try {
      const s = await this.page(false);
      if (!s) return { running: true, open: false };
      const st = await this.run(G.state);
      return { running: true, open: true, signIn: st.signIn, ready: st.editor && !st.signIn };
    } catch (e) { return { running: true, open: true, error: e.message }; }
  }

  // Gemini 앱의 모드(빠른 · 사고 · Pro) 고르기 — 화면의 모드 버튼을 열고 이름이 맞는 항목을 누른다
  async setMode(mode) {
    // 2026-11 Gemini 앱 모델 고르기: 자동(Auto) · Hydrogen(빠른 일상) · Neon(깊은 분석, Pro·Ultra) · Carbon(가장 강력, Ultra)
    // 예전 이름(빠른·사고·Pro)으로 저장된 설정은 새 이름으로 옮겨 쓴다
    const OLD = { flash: "hydrogen", thinking: "neon", pro: "neon" }; mode = OLD[mode] || mode;
    const want = { auto: /^\s*(auto|자동)/i, hydrogen: /hydrogen|수소/i, neon: /neon|네온/i, carbon: /carbon|탄소/i }[mode];
    if (!want) return;
    const r = await this.run({ toString: () => "async (H, w) => { const re = new RegExp(w.s, w.f); const S = (ms) => new Promise((q) => setTimeout(q, ms)); const btn = H.qa('button, [role=button]').filter(H.vis).find((b) => /모드|mode|model|bard-mode|gemini.*(flash|pro)|^\\s*(auto|자동|hydrogen|neon|carbon|argon)\\b/i.test(H.txt(b) + ' ' + (b.className || '')) && H.txt(b).length < 40); if (!btn) return 'nobtn'; if (re.test(H.txt(btn))) return 'same'; btn.click(); await S(700); const it = H.qa('[role=menuitem], [role=menuitemradio], [role=option], mat-option, button').filter(H.vis).find((e) => re.test(H.txt(e)) && e !== btn); if (!it) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 'noitem'; } it.click(); await S(600); return 'ok'; }" }, [{ s: want.source, f: want.flags }], 20000);
    if (r === "nobtn" || r === "noitem") throw new Error(r === "nobtn" ? "모드 버튼을 찾지 못함" : "모드 항목을 찾지 못함");
    this.log("· Gemini 모드: " + mode);
  }
  async newChat(url) {
    // 기획·글은 뒤에서: 창을 앞으로 띄우지 않는다 (로그인이 필요할 때만 [Gemini 열기]에서 앞으로)
    await this.page(true);
    this.step = url ? "프로젝트 대화 열기" : "새 대화 열기";
    await this.goto(url || this.home);
    await this.dismissGeminiPopups();
    // 뒤에 숨은 탭은 크롬이 화면을 그리지 않아 입력칸이 늦게 생길 수 있다 — 탭을 '보이는 상태'로 깨운다
    await this.send("Page.setWebLifecycleState", { state: "active" }).catch(() => {});
    await this.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    let ok = await this.waitUntil(G.editor, [], 20000);
    if (!ok) {
      // 그래도 없으면: 탭을 잠깐 앞으로 가져와 그리게 한 뒤 다시 (이미지 생성처럼 꼭 필요할 때)
      this.log("· Gemini 입력칸이 안 보여 탭을 깨워서 다시 찾아요…");
      if (this.flow.headless || this.flow.windowMode !== "back") { try { if (this.cdp && this.targetId) await this.cdp.send("Target.activateTarget", { targetId: this.targetId }); } catch {} await this.send("Page.bringToFront", {}).catch(() => {}); }
      await this.dismissGeminiPopups().catch(() => {});
      ok = await this.waitUntil(G.editor, [], 20000);
    }
    const st = await this.run(G.state);
    // 로그인 안 된 Gemini는 소개 화면(가입·로그인 링크)이 뜬다 — 버튼 글자만이 아니라 링크 주소로도 본다
    const out = await this.run(() => !!document.querySelector("a[href*='accounts.google.com/ServiceLogin'], a[href*='accounts.google.com/v3/signin'], a[href*='/signin']") && !document.querySelector("a[href*='SignOutOptions'], a[aria-label*='Google 계정'], a[aria-label*='Google Account']")).catch(() => false);
    if (st.signIn || out) throw new Error("Gemini 창에서 구글 로그인이 필요합니다. 열린 창에서 로그인한 뒤 다시 실행하세요.");
    if (!ok) throw new Error("Gemini 입력칸을 찾지 못했습니다. Gemini 창을 확인하세요.");
  }

  // 새 기능 안내·동의 창(나중에/닫기/시작하기)이 입력칸을 가리면 닫는다 — 시작하기는 누르지 않는다
  async dismissGeminiPopups() {
    for (let i = 0; i < 3; i++) {
      await sleep(900);
      const hit = await this.click((H) => H.qa("button").filter(H.vis).find((b) => /^(나중에|닫기|아니요|not now|no thanks|dismiss|close|got it|확인)$/i.test((H.txt(b) || b.getAttribute("aria-label") || "").trim())) || null, [], "안내 창 닫기").then(() => true).catch(() => false);
      if (!hit) break;
    }
  }

  async upload(files) {
    if (!files || !files.length) return;
    this.step = "이미지 올리기";
    this.log("· Gemini: 이미지 " + files.length + "장 올리는 중");
    const before = (await this.run(G.state)).chips;
    let done = false;
    const menu = await this.has(G.uploadMenu);
    if (menu) {
      await this.click(G.uploadMenu, [], "업로드 메뉴").catch(() => {});
      await sleep(700);
      done = await this.setFiles(files, G.uploadItem).catch(() => false);
    }
    if (!done) done = await this.setFiles(files);
    if (!done) throw new Error("Gemini에 이미지를 올리는 곳을 찾지 못했습니다.");
    // 처음 한 번 뜨는 안내·동의 창
    await sleep(800);
    await this.click((H) => H.qa("button").filter(H.vis).find((b) => /^(동의|동의함|확인|계속|agree|i agree|got it|continue)$/i.test(H.txt(b))), [], "동의").catch(() => {});
    await this.waitUntil((H, n) => { const s = H.qa("uploader-file-preview, [data-test-id*=file-preview], .file-preview, img[src^='blob:']").filter(H.vis).length; const spin = H.qa("mat-progress-bar, mat-spinner, [role=progressbar]").filter(H.vis).length; return s > n && !spin; }, [before], 60000, 1000);
    await sleep(1200);
  }

  async sendAndWait(text, timeoutMs, wantImage) {
    this.step = "질문 입력";
    await this.typeInto(G.editor, text, "Gemini 입력칸");
    const n0 = (await this.run(G.state)).n;
    this.step = "보내기";
    const canSend = await this.waitUntil((H) => { const b = H.qa("button").filter(H.vis).find((x) => /메시지 보내기|보내기|send message|^send$/i.test(x.getAttribute("aria-label") || "")); return !!b && !H.disabled(b); }, [], 60000, 800);
    if (canSend) await this.click(G.send, [], "보내기");
    else await this.key("Enter", "Enter", 13);
    this.step = "답 기다리기";
    const end = Date.now() + (timeoutMs || 360000);
    let last = "", since = Date.now(), st = null;
    while (Date.now() < end) {
      await sleep(1500);
      st = await this.run(G.state).catch(() => null);
      if (!st) continue;
      if (st.n <= n0) continue;
      const sig = st.text.length + "|" + st.imgs.length;
      if (sig !== last) { last = sig; since = Date.now(); }
      const quiet = Date.now() - since > (wantImage ? 6000 : 3500);
      if (!st.busy && quiet && (st.text || st.imgs.length)) break;
    }
    if (!st || st.n <= n0) throw new Error("Gemini가 답하지 않았습니다." + (st && st.alerts ? " (" + st.alerts.slice(0, 120) + ")" : ""));
    return st;
  }

  // 글 답변 (기획 담당) — 프로젝트 여러 개가 동시에 물어도 서로 기다리지 않게 탭을 나눠 쓴다 (최대 3개)
  ask(prompt, opts = {}) {
    if (this.isWorker) return this.askHere(prompt, opts);
    return this.withWorker((w) => w.askHere(prompt, opts));
  }
  async withWorker(fn) {
    this.pool = this.pool || [];
    let slot;
    for (;;) {
      slot = this.pool.find((x) => !x.busy);
      if (slot) break;
      if (this.pool.length < 3) { slot = { w: this.worker("ask" + (this.pool.length + 1)), busy: false }; slot.w.kind = "ask"; this.pool.push(slot); break; }
      await sleep(400);
    }
    slot.busy = true;
    try { return await fn(slot.w); } finally { slot.busy = false; }
  }
  async askHere(prompt, { images, timeoutMs, mode, url } = {}) {
    try { require("./usage").inc("gemini"); } catch {}
    for (let tryNo = 1; ; tryNo++) {
      try {
        await this.newChat(tryNo === 1 ? url : "");
        if (mode) await this.setMode(mode).catch((e) => this.log("· Gemini 모드를 바꾸지 못해 기본으로 진행해요 (" + e.message + ")"));
        await this.upload((images || []).filter((f) => fs.existsSync(f)).slice(0, 10));
        const st = await this.sendAndWait(prompt, timeoutMs || 420000, false);
        if (!st.text) throw new Error("Gemini 답변을 읽지 못했습니다.");
        return st.text;
      } catch (e) {
        // 무엇이 보였는지 남긴다 (앱 데이터 폴더 › 진단) — 원인을 추측하지 않고 화면으로 확인하게
        try { const dir = require("path").join(require("./platform").appDataDir("진단")); const b = await this.snapshot(dir, "기획_" + tryNo, e); if (b) this.log("· Gemini 진단 기록: 진단/" + b); } catch {}
        if (/로그인/.test(e.message || "") || tryNo >= 2) throw e;
        // 탭이 멈췄거나 덜 열린 경우: 그 탭을 닫고 새 탭으로 한 번 더
        this.log("· Gemini 화면이 준비되지 않아 새 탭으로 다시 열어요…");
        try { if (this.targetId && this.cdp) await this.cdp.send("Target.closeTarget", { targetId: this.targetId }); } catch {}
        this.targetId = null; this.session = null;
      }
    }
  }

  // 이미지 생성 (Gemini 앱의 이미지 생성 = Nano Banana) → {buffer, ext}
  image(prompt, { refs, ratio, timeoutMs } = {}) {
    return this.queue(async () => {
      try { require("./usage").inc("geminiImages"); } catch {}
      try { await this.newChat(); }
      catch (e) {
        if (/로그인/.test(e.message || "")) throw e;
        // 탭이 덜 열렸거나 멈춘 경우: 그 탭을 닫고 새 탭으로 한 번 더
        this.log("· Gemini 화면이 준비되지 않아 새 탭으로 다시 열어요…");
        try { if (this.targetId && this.cdp) await this.cdp.send("Target.closeTarget", { targetId: this.targetId }); } catch {}
        this.targetId = null; this.session = null;
        await this.newChat();
      }
      await this.upload((refs || []).filter((f) => fs.existsSync(f)).slice(0, 6));
      const ask = "Generate one image" + (refs && refs.length ? " using the attached images as visual reference" : "") + ". Aspect ratio " + (ratio || "16:9") + ". No text, no letters, no logos in the image.\n\n" + prompt;
      const st = await this.sendAndWait(ask, timeoutMs || 420000, true);
      if (!st.imgs.length) throw new Error("Gemini가 이미지를 만들지 않았습니다: " + st.text.slice(0, 160));
      this.step = "이미지 받기";
      // 원본 크기 다운로드 버튼(마우스를 올려야 보이는 경우가 있다) → 안 되면 화면의 이미지 주소로
      try {
        const r = await this.run({ toString: () => "(H) => { const im = (" + G.imgHover.toString() + ")(H); if (!im) return null; im.scrollIntoView({ block: 'center' }); const b = im.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }" });
        if (r) await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y, button: "none" });
        await sleep(600);
        const has = await this.has(G.imgDownload);
        if (has) {
          const out = await this.downloadBy(G.imgDownload, [], "이미지 다운로드");
          if (out.buffer.length > 20000) return { buffer: out.buffer, ext: /\.(png|jpe?g|webp)$/.test(out.ext) ? out.ext : ".png" };
        }
      } catch (e) { this.log("· 원본 다운로드 대신 화면 이미지로 받습니다 (" + e.message + ")"); }
      return this.pull(st.imgs[st.imgs.length - 1]);
    });
  }

  async selfCheck() {
    const out = [], add = (name, ok, detail) => out.push({ name, ok, detail: detail || "" });
    try { await this.page(true); await this.front(); add("Gemini 탭", true); } catch (e) { add("Gemini 탭", false, e.message); return out; }
    await this.waitUntil(G.editor, [], 20000);
    const st = await this.run(G.state);
    add("구글 로그인", !st.signIn, st.signIn ? "Gemini 창에서 로그인이 필요합니다" : "");
    add("입력칸", st.editor, st.editor ? "" : "입력칸을 찾지 못했습니다");
    const up = await this.has(G.uploadMenu);
    add("이미지 올리기 버튼", up, up ? "" : "업로드 버튼을 찾지 못했습니다(파일 입력칸으로 시도합니다)");
    return out;
  }
}


// Claude 사용량 — claude.ai 설정 › 사용량 화면을 하이퍼 플로우 전용 창에서 읽는다 (사용자가 그 창에서 한 번 로그인)
class ClaudeUsage extends Site {
  constructor(flow) { super(flow, { name: "Claude", match: /claude\.ai/, home: "https://claude.ai/settings/usage" }); }
  read() {
    return this.queue(async () => {
      await this.page(true);
      const url = await this.run(() => location.href).catch(() => "");
      // 로그인 중이면 화면을 옮기지 않는다 (로그인을 끊지 않게)
      if (/\/login|\/signup|\/oauth|\/magic-link|accounts\.google|appleid|\/verify/i.test(url) || !/claude\.ai/.test(url)) return { login: true };
      // 1) 사이트가 쓰는 사용량 데이터를 바로 읽는다 (화면 이동 없음)
      const api = await this.run(async () => {
        const j = async (u) => { const r = await fetch(u, { credentials: "include", headers: { accept: "application/json" } }); if (r.status === 401 || r.status === 403) return { login: true }; if (!r.ok) return null; return r.json(); };
        const orgs = await j("/api/organizations");
        if (!orgs || orgs.login) return orgs;
        const list = Array.isArray(orgs) ? orgs : [];
        const org = list.find((o) => (o.capabilities || []).some((c) => /chat|claude_pro|claude_max/i.test(c))) || list[0];
        if (!org || !org.uuid) return null;
        return j("/api/organizations/" + org.uuid + "/usage");
      }, [], 20000).catch(() => null);
      if (api && api.login) return { login: true };
      const fromApi = parseClaudeApi(api);
      if (fromApi) return Object.assign({ at: Date.now(), src: "data" }, fromApi);
      if (!/\/settings\/usage/.test(url)) await this.goto("https://claude.ai/settings/usage");
      const got = await this.waitUntil((H) => {
        if (/\/login|\/signup/.test(location.pathname)) return { login: true };
        const t = ((document.querySelector("main") || document.body).innerText || "").replace(/%\s*\n\s*(사용됨|used)/gi, "% $1");
        return /\d+\s*%\s*(사용됨|used)/i.test(t) ? { text: t } : null;
      }, [], 20000, 800);
      if (!got) throw new Error("Claude 사용량 화면을 읽지 못했습니다.");
      if (got.login) return { login: true };
      return Object.assign({ at: Date.now() }, parseClaudeUsage(got.text));
    });
  }
}
// 사용량 데이터 { five_hour: { utilization, resets_at }, seven_day: {...}, ... } → 패널 모양
function parseClaudeApi(a) {
  if (!a || typeof a !== "object") return null;
  const fmt = (iso) => { if (!iso) return ""; const d = new Date(iso); if (isNaN(d)) return ""; const same = d.toDateString() === new Date().toDateString(); return (same ? "" : (d.getMonth() + 1) + "/" + d.getDate() + " ") + d.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) + "에 초기화"; };
  const item = (k, label) => { const v = a[k]; if (!v || v.utilization == null) return null; return { label, pct: Math.round(Number(v.utilization)), reset: fmt(v.resets_at) }; };
  const session = item("five_hour", "현재 세션"), weekly = item("seven_day", "주간 · 모든 모델");
  if (!session && !weekly) return null;
  const items = [session, weekly, item("seven_day_opus", "주간 · Opus"), item("seven_day_sonnet", "주간 · Sonnet")].filter(Boolean);
  return { session: session || weekly, weekly: session ? weekly : null, items, note: "" };
}
// 화면 글자에서 "현재 세션 / 오후 4:30에 초기화 / 28% 사용됨" 같은 묶음을 뽑는다
function parseClaudeUsage(text) {
  text = String(text).replace(/%\s*\n\s*(사용됨|used)/gi, "% $1");
  const lines = String(text).split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const items = [];
  const isNote = (x) => /예상|expected|on track|순조/i.test(x);
  let start = 0;
  lines.forEach((ln, i) => {
    const m = ln.match(/(\d+(?:\.\d+)?)\s*%\s*(사용됨|used)/i);
    if (!m) return;
    const seg = lines.slice(Math.max(start, i - 4), i).filter((x) => !/%/.test(x) && !isNote(x));
    start = i + 1;
    const reset = seg.filter((x) => /초기화|reset/i.test(x)).slice(-1)[0] || "";
    const label = seg.filter((x) => x !== reset && !/^(설정|settings|사용량|usage|plan usage limits|플랜 사용 한도)$/i.test(x)).slice(-1)[0] || "";
    items.push({ label: label.replace(/[›>]\s*$/, "").trim(), reset, pct: Number(m[1]) });
  });
  const find = (re) => items.find((x) => re.test(x.label));
  const session = find(/세션|session/i) || items[0] || null;
  const weekly = find(/주간|weekly|week/i) || items.find((x) => x !== session) || null;
  const note = lines.find((x) => /예상|expected|on track|순조/i.test(x)) || "";
  return { session, weekly, items: items.slice(0, 6), note: note.slice(0, 120) };
}


// ======================= 공용: 모델 고르는 창 읽기/고르기 =======================
// 버튼 안 첫 글자 덩어리를 모델 이름으로 쓴다 ("Seedance 2.5 Top 4K 4s-30s" → "Seedance 2.5")
function pickerLib() {
  const H = window.__hs;
  H.leafName = (b) => {
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = (n.textContent || "").replace(/\s+/g, " ").trim(); if (t && t.length > 1) return t; }
    return "";
  };
  H.layers = () => H.qa("[role=dialog], [role=listbox], [role=menu], [data-radix-popper-content-wrapper]").filter(H.vis);
  H.optsIn = (root) => H.qa("button, [role=option], [role=menuitem], [role=menuitemradio], [role=radio]", root).filter((b) => H.vis(b) && !/^(search|close|닫기)/i.test(b.getAttribute("aria-label") || ""));
  H.optInfo = (b) => {
    const name = H.leafName(b), all = H.words(b);
    const rest = all.replace(name, "").trim();
    const p = b.querySelector("p");
    const desc = p && p.innerText.trim() !== name ? p.innerText.trim() : "";
    const chips = rest.replace(desc, "").replace(/\b(New|Top|Exclusive|Premium|Sign up to unlock)\b/g, "").replace(/\s+/g, " ").trim();
    const spec = /(\d{3,4}p|\b\d+K\b|\d+s-\d+s|Edit Video|Audio)/.test(chips);
    return { name, desc, spec: chips.slice(0, 60), tag: (all.match(/\b(New|Top|Exclusive|Premium)\b/) || [""])[0], locked: /sign up to unlock/i.test(all), family: !spec && !!desc && desc.length > 12 };
  };
}
function normName(x) { return String(x || "").toLowerCase().replace(/[^a-z0-9.가-힣]+/g, ""); }

// ======================= Higgsfield (웹 구독 크레딧) =======================
// 생성 전에 반드시 화면의 Generate 버튼 크레딧과 잔액을 읽어 사용량을 미리 알리고, 승인한 금액보다 비싸거나 잔액이 모자라면 누르지 않는다.
// (2026-12: 2,000 하한은 없앴다 — 사용량만 미리 알린다)
const HF_FLOOR = 0;
const HF_URL = { image: "https://higgsfield.ai/ai/image", video: "https://higgsfield.ai/ai/video" };
const HFP = {
  opener: (H, kind) => {
    if (kind === "video") return H.qa("button").filter(H.vis).find((b) => /^(model|모델)$/i.test((b.getAttribute("aria-label") || "").trim()) || /^(Model|모델)\s/.test(H.words(b))) || null;
    // 이미지: 아래 입력줄의 모델 이름 버튼 (비율·화질 버튼 앞)
    const ratio = H.qa("button").filter(H.vis).find((b) => /aspect ratio|^ratio$|종횡비|^비율$/i.test(b.getAttribute("aria-label") || ""));
    const bar = ratio ? ratio.closest("form, [role=group], div") : document;
    const cands = H.qa("button", (ratio && ratio.parentElement && ratio.parentElement.parentElement) || bar).filter((b) => H.vis(b) && !b.getAttribute("aria-label") && H.txt(b).length > 2 && H.txt(b).length < 40 && !/^\d|generate|draw/i.test(H.txt(b)));
    return cands[0] || H.qa("button").filter(H.vis).find((b) => /nano banana|seedream|soul|gpt image|flux|kling|ideogram|recraft|grok|z-image|wan|imagen/i.test(H.txt(b)) && H.txt(b).length < 40 && !b.closest("[role=dialog]")) || null;
  },
  gen: (H) => H.qa("button").filter((b) => H.vis(b) && /^(generate(?![a-z])|draft\b|초안\s*생성|생성하기|생성(?![물중]))/i.test(H.words(b).replace(/^[^A-Za-z가-힣]+/, ""))).pop() || null,
  prompt: (H) => H.qa("textarea, [contenteditable=true]").filter((e) => H.vis(e) && !e.closest("[role=dialog]")).sort((a, b) => ((/prompt/i.test(H.txt(b) + (b.getAttribute("aria-label") || "")) ? 1 : 0) - (/prompt/i.test(H.txt(a) + (a.getAttribute("aria-label") || "")) ? 1 : 0)) || b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0] || null,
  refBtn: (H) => H.qa("button").filter(H.vis).find((b) => /^(add references|references|upload image|upload|add media|미디어 추가하기|미디어 추가|레퍼런스|이미지 추가|업로드)$/i.test((b.getAttribute("aria-label") || H.txt(b)).trim())) || null,
  inspect: (H, kind) => {
    const gen = H.qa("button").filter((b) => H.vis(b) && /^(generate(?![a-z])|draft\b|초안\s*생성|생성하기|생성(?![물중]))/i.test(H.words(b).replace(/^[^A-Za-z가-힣]+/, ""))).pop();
    const gt = gen ? H.words(gen) : "";
    const cm = gt.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*$/) || gt.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
    // 잔액: 'credit' 이 들어간 요소 → 숫자, 없으면 머리줄의 숫자만 있는 작은 글자
    let balance = null;
    // 1순위: "1,002개 남음" · "1,002 credits left" 처럼 남은 양이라고 적힌 글자 (계정 메뉴·요금 화면)
    { const body = (document.body.innerText || "").slice(0, 60000).replace(/\u00a0/g, " ");
      const m = body.match(/([\d,]+(?:\.\d+)?)\s*개\s*남음/) || body.match(/([\d,]+(?:\.\d+)?)\s*credits?\s*(?:left|remaining|available)/i) || body.match(/(?:credits?|크레딧)\s*(?:left|remaining|available|남음|잔액)\s*:?\s*([\d,]+(?:\.\d+)?)/i);
      if (m) balance = Number(m[1].replace(/,/g, "")); }
    const credEls = H.qa("[class*=credit i], [aria-label*=credit i], [title*=credit i], [data-testid*=credit i], a[href*=pricing], a[href*=billing], a[href*=subscription]").filter(H.vis);
    // 광고·요금제 문구(예: "Get 500,000 credits")는 잔액이 아니다 — 짧은 글자만, 구매·업그레이드 문구는 빼고
    if (balance == null) for (const e of credEls) { const tx = H.txt(e); const m = tx.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/); if (m && tx.length <= 24 && !e.closest("[role=dialog]") && !/off|%|get|buy|upgrade|plan|pricing|save|bonus|구매|업그레이드|요금|할인|무료/i.test(tx)) { balance = Number(m[1]); break; } }
    if (balance == null) {
      const hdr = H.qa("header, [role=banner]").filter(H.vis);
      for (const h of hdr) for (const e of H.qa("span, div, p, button", h)) {
        if (e.children.length > 2) continue;
        const t = (e.innerText || "").trim();
        if (/^[\d,]+(\.\d+)?$/.test(t) && Number(t.replace(/,/g, "")) >= 0) { balance = Number(t.replace(/,/g, "")); break; }
        const m = t.match(/^([\d,]+(?:\.\d+)?)\s*(credits?|크레딧)$/i); if (m) { balance = Number(m[1].replace(/,/g, "")); break; }
      }
    }
    const signIn = H.signBtn(/^(get started|sign in|log in|sign up|로그인|가입하기|회원가입|지금 시작하기)$/i, true) || /\/(auth|login|sign)/i.test(location.pathname);
    const op = (() => { const b = H.qa("button").filter(H.vis).find((x) => /^(model|모델)$/i.test((x.getAttribute("aria-label") || "").trim())); return b ? H.words(b).replace(/^(Model|모델)\s*/i, "") : ""; })();
    const media = kind === "video"
      ? H.qa("video").map((v) => v.currentSrc || v.src || (v.querySelector("source") || {}).src || "").filter((s) => s && !/^(data|blob):/.test(s))
      : H.qa("img").filter((im) => im.naturalWidth >= 400 && !im.closest("header, [role=dialog], nav")).map((im) => im.currentSrc || im.src).filter((s) => s && !/^data:/.test(s));
    return { url: location.href, signIn, hasGen: !!gen, genDisabled: gen ? H.disabled(gen) : null, genText: gt, cost: cm ? Number(cm[1]) : null, balance, model: op, alerts: H.alerts(), media };
  },
};

// JSON 안에서 크레딧 잔액으로 보이는 숫자 찾기 (가격·비용 키는 제외)
function findCredits(obj, url) {
  const ub = /wallet|balance|credit/i.test(url || "") ? 2 : /user|me\b|account|subscription/i.test(url || "") ? 1 : 0;
  let best = null;
  const walk = (v, path, depth) => {
    if (depth > 6 || v == null) return;
    if (Array.isArray(v)) { if (v.length < 30) v.forEach((x, i) => walk(x, path.concat(i), depth + 1)); return; }
    if (typeof v !== "object") return;
    for (const k of Object.keys(v)) {
      const x = v[k], p = path.concat(k);
      if ((typeof x === "number" || (typeof x === "string" && /^\d+(\.\d+)?$/.test(x))) && /credit|balance/i.test(k) && !/price|cost|per_|usage_|spent|used|limit|bonus|plan|subscription|monthly|grant|reward|refer|daily|free|trial|reserved|pending/i.test(k)) {
        const score = (/balance|available|remaining|left|current/i.test(k) ? 3 : 1) + (/^credits?$/i.test(k) ? 2 : 0) - (/total|max|monthly|granted/i.test(k) ? 1.5 : 0) - depth * 0.1;
        if (!best || score + ub > best.score) best = { path: p, value: Number(x), score: score + ub };
      }
      if (typeof x === "object") walk(x, p, depth + 1);
    }
  };
  walk(obj, [], 0);
  return best;
}

class Higgsfield extends Site {
  constructor(flow) { super(flow, { name: "Higgsfield", match: /higgsfield\.ai/, home: HF_URL.video }); this.models = { image: [], video: [], at: 0 }; this.hint = ""; }
  get floor() { return HF_FLOOR; }
  // 사이트가 주고받는 데이터에서 크레딧 잔액이 든 응답을 찾아 둔다 (다음부터는 그 주소만 조용히 읽음)
  async onAttach() {
    await this.send("Network.enable", {}).catch(() => {});
    if (this._sniffCdp === this.cdp) return;
    this._sniffCdp = this.cdp;
    this.cdp.on("Network.responseReceived", (p, sid) => {
      if (sid !== this.session || !p.response || !/json/i.test(p.response.mimeType || "") || !/higgsfield/i.test(p.response.url)) return;
      if (this.api && this.api.url === p.response.url.split("#")[0]) return;
      if (this.api && this.api.score >= 6) return; // 이미 확실한 주소를 찾았으면 더 보지 않는다
      this.send("Network.getResponseBody", { requestId: p.requestId }).then((b) => {
        let j; try { j = JSON.parse(b.base64Encoded ? Buffer.from(b.body, "base64").toString("utf8") : b.body); } catch { return; }
        const hit = findCredits(j, p.response.url);
        // 더 그럴듯한 응답이 나오면 바꾼다 (처음 본 숫자에 고정되어 엉뚱한 크레딧을 보여 주던 문제)
        if (hit && (!this.api || hit.score > (this.api.score || 0))) { this.api = { url: p.response.url.split("#")[0], path: hit.path, score: hit.score }; this.lastBalance = hit.value; if (this.onApi) this.onApi(this.api, hit.value); }
      }).catch(() => {});
    });
  }
  // 사이트 데이터(지갑)에서 잔액만 바로 읽기
  async apiBalance() {
    if (!this.api) return null;
    const r = await this.run(async (H, url, pathArr) => {
      try { const res = await fetch(url, { credentials: "include", headers: { accept: "application/json" } }); if (!res.ok) return null; let v = await res.json(); for (const k of pathArr) v = v == null ? v : v[k]; return v == null ? null : Number(v); } catch { return null; }
    }, [this.api.url, this.api.path], 20000).catch(() => null);
    if (typeof r === "number" && isFinite(r)) { this.lastBalance = r; return r; }
    return null;
  }
  // 잔액 읽기: 창을 띄우지 않는다. 탭이 없으면 뒤에서 열고, 찾아 둔 데이터 주소를 읽는다.
  async readBalance() {
    await this.page(true);
    if (this.api) {
      const r = await this.run(async (H, url, pathArr) => {
        try { const res = await fetch(url, { credentials: "include", headers: { accept: "application/json" } }); if (res.status === 401 || res.status === 403) return { login: true }; if (!res.ok) return null; let v = await res.json(); for (const k of pathArr) v = v == null ? v : v[k]; return typeof v === "number" || /^\d/.test(String(v)) ? { balance: Number(v) } : null; } catch { return null; }
      }, [this.api.url, this.api.path], 20000).catch(() => null);
      if (r && r.login) return r;
      if (r && r.balance != null) {
        // 화면에 보이는 남은 양과 비교 — 다르면 화면을 믿고 데이터 주소는 버린다
        const kind0 = /\/ai\/image/.test(await this.run(() => location.href).catch(() => "")) ? "image" : "video";
        const i0 = await this.run(HFP.inspect, [kind0]).catch(() => null);
        if (i0 && i0.balance != null && Math.abs(i0.balance - r.balance) > 1) { this.api = null; this.lastBalance = i0.balance; if (this.onApi) this.onApi(null, i0.balance); return { balance: i0.balance }; }
        return r;
      }
    }
    // 아직 데이터 주소를 모르면 탭을 새로 읽어 응답을 살핀다
    const url = await this.run(() => location.href).catch(() => "");
    if (!/higgsfield\.ai/.test(url)) await this.goto(HF_URL.video); else await this.send("Page.reload", {}).catch(() => {});
    for (let k = 0; k < 20 && !this.api; k++) await sleep(700);
    const kind = /\/ai\/image/.test(url) ? "image" : "video";
    const i = await this.run(HFP.inspect, [kind]).catch(() => null);
    if (i && i.signIn) return { login: true };
    if (this.lastBalance != null) return { balance: this.lastBalance };
    return i && i.balance != null ? { balance: i.balance } : null;
  }
  // 화면 조작이 필요한 일: 먼저 뒤에서 시도하고, 반응이 없을 때만 탭을 앞으로
  async ensure(kind) {
    await this.page(true);
    const url = await this.run(() => location.href).catch(() => "");
    const want = kind === "image" ? /\/ai\/image/ : /\/ai\/video/;
    if (!want.test(url)) await this.goto(HF_URL[kind]);
    await this.waitUntil((H) => !!document.querySelector("button"), [], 20000);
    await this.run(pickerLib);
  }
  async status() {
    if (!(await this.flow.alive())) return { running: false };
    try {
      const s = await this.page(false);
      if (!s) return { running: true, open: false };
      const kind = /\/ai\/image/.test(await this.run(() => location.href)) ? "image" : "video";
      const i = await this.run(HFP.inspect, [kind]);
      if (i.balance == null && this.lastBalance != null) i.balance = this.lastBalance; else if (i.balance != null) this.lastBalance = i.balance; // 화면에 보이는 남은 양이 우선
      return { running: true, open: true, url: i.url, signIn: i.signIn, balance: i.balance, model: i.model, cost: i.cost, floor: HF_FLOOR, models: { image: this.models.image.length, video: this.models.video.length, at: this.models.at } };
    } catch (e) { return { running: true, open: true, error: e.message }; }
  }
  async closePicker() { for (let k = 0; k < 3; k++) { if (!(await this.run((H) => H.layers().length).catch(() => 0))) return; await this.key("Escape", "Escape", 27); await sleep(300); } }
  async openPicker(kind) {
    await this.closePicker();
    await this.run(pickerLib);
    await this.click(HFP.opener, [kind], "모델 고르기");
    let ok = await this.waitUntil((H) => H.layers().some((l) => H.optsIn(l).length > 2), [], 6000, 300);
    if (!ok) { await this.front(); await sleep(600); await this.click(HFP.opener, [kind], "모델 고르기"); ok = await this.waitUntil((H) => H.layers().some((l) => H.optsIn(l).length > 2), [], 6000, 300); }
    if (!ok) throw new Error("Higgsfield 모델 목록 창이 열리지 않았습니다.");
  }
  // 모델 목록 전체 (영상은 'All models' 묶음을 하나씩 펼쳐 하위 모델까지)
  async listModels(kind) {
    return this.queue(async () => {
      await this.ensure(kind);
      await this.openPicker(kind);
      const seen = new Map();
      const add = (arr, group) => arr.forEach((o) => { if (!o.name || o.family) return; const k = normName(o.name); if (!seen.has(k)) seen.set(k, Object.assign({ group: group || "" }, o)); });
      const first = await this.run((H) => { const l = H.layers()[0]; return l ? H.optsIn(l).map((b, i) => Object.assign({ i }, H.optInfo(b))) : []; });
      if (kind === "image") first.forEach((o) => { o.family = false; });
      add(first, "");
      const fams = first.filter((o) => o.family);
      for (const f of fams) {
        await this.click((H, i) => { const l = H.layers()[0]; return l ? H.optsIn(l)[i] : null; }, [f.i], f.name).catch(() => {});
        const sub = await this.waitUntil((H) => { const ls = H.layers(); if (ls.length < 2) return null; const o = H.optsIn(ls[ls.length - 1]).map((b) => H.optInfo(b)); return o.length ? o : null; }, [], 3000, 250);
        if (sub) add(sub, f.name);
        else { // 펼쳐지지 않고 골라졌으면 다시 연다
          if (!(await this.run((H) => H.layers().length))) await this.openPicker(kind);
        }
      }
      await this.closePicker();
      const list = Array.from(seen.values()).map((o) => ({ id: o.name, name: o.name, desc: o.desc, spec: o.spec, tag: o.tag, locked: o.locked, group: o.group }));
      if (list.length) { this.models[kind] = list; this.models.at = Date.now(); }
      return list;
    });
  }
  // 이름으로 모델 고르기 (검색칸 → 정확히 같은 이름, 없으면 묶음을 펼쳐 찾기)
  async selectModel(kind, name) {
    const cur = normName((await this.run(HFP.inspect, [kind])).model);
    if (kind === "video" && cur === normName(name)) return true;
    await this.openPicker(kind);
    const want = normName(name);
    const finder = (H, w) => { const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9.가-힣]+/g, ""); for (const l of H.layers().reverse()) { const b = H.optsIn(l).find((x) => norm(H.leafName(x)) === w); if (b) return b; } return null; };
    if (!(await this.has(finder, [want]))) {
      const box = await this.has((H) => H.layers().map((l) => l.querySelector("input, [role=searchbox], [contenteditable=true]")).find(Boolean));
      if (box) { await this.send("Input.insertText", { text: name }); await sleep(700); }
    }
    if (kind === "video" && !(await this.has(finder, [want]))) {
      // 묶음을 차례로 펼쳐 본다
      const n = await this.run((H) => { const l = H.layers()[0]; return l ? H.optsIn(l).length : 0; });
      for (let i = 0; i < n && !(await this.has(finder, [want])); i++) {
        const fam = await this.run((H, k) => { const l = H.layers()[0]; const b = l && H.optsIn(l)[k]; return b ? H.optInfo(b).family : false; }, [i]);
        if (fam) { await this.click((H, k) => H.optsIn(H.layers()[0])[k], [i], "모델 묶음").catch(() => {}); await sleep(600); }
      }
    }
    if (!(await this.has(finder, [want]))) { await this.closePicker(); throw new Error("Higgsfield 모델 목록에서 '" + name + "'을(를) 찾지 못했습니다. 모델 목록을 새로 읽어 보세요."); }
    await this.click(finder, [want], name);
    await sleep(1200);
    await this.closePicker();
    return true;
  }
  // 비율·길이 같은 설정 버튼 고르기 (못 고르면 화면 설정 그대로 두고 알림)
  async pickSetting(labelRe, value) {
    if (!value) return true;
    const opener = (H, re) => H.qa("button").filter(H.vis).find((b) => new RegExp(re, "i").test(b.getAttribute("aria-label") || ""));
    if (!(await this.has(opener, [labelRe]))) return false;
    const curText = await this.run((H, re) => { const b = H.qa("button").filter(H.vis).find((x) => new RegExp(re, "i").test(x.getAttribute("aria-label") || "")); return b ? H.txt(b) : ""; }, [labelRe]);
    if (normName(curText).includes(normName(value))) return true;
    await this.click(opener, [labelRe], value);
    await sleep(500);
    const opt = (H, v) => { const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9.:]+/g, ""); for (const l of H.qa("[role=dialog], [role=listbox], [role=menu], [data-radix-popper-content-wrapper]").filter(H.vis).reverse()) { const b = H.qa("button, [role=option], [role=menuitem], [role=radio], li", l).filter(H.vis).find((x) => norm(H.txt(x)).startsWith(norm(v))); if (b) return b; } return null; };
    if (!(await this.has(opt, [value]))) { await this.key("Escape", "Escape", 27); return false; }
    await this.click(opt, [value], value);
    await sleep(500);
    await this.closePicker();
    return true;
  }
  // 생성 없이 모델·설정만 맞추고 크레딧·잔액을 읽는다
  async prepare({ kind, model, ratio, duration, prompt }) {
    await this.ensure(kind);
    let i = await this.run(HFP.inspect, [kind]);
    if (i.signIn) throw new Error("Higgsfield 창에서 로그인이 필요합니다. 열린 창에서 로그인한 뒤 다시 하세요.");
    if (model) await this.selectModel(kind, model);
    const notes = [];
    if (ratio && !(await this.pickSetting("^(aspect ratio|ratio|종횡비|비율)$", ratio))) notes.push("비율 " + ratio + "을 고르지 못해 화면 설정을 씁니다");
    if (kind === "video" && duration && !(await this.pickSetting("^(duration|길이)$", String(duration).replace(/s?$/, "s")))) notes.push("길이 " + duration + "초를 고르지 못해 화면 설정을 씁니다");
    if (prompt) await this.typeInto(HFP.prompt, prompt, "프롬프트 입력칸").catch(() => {});
    await sleep(800);
    i = await this.run(HFP.inspect, [kind]);
    const bal = (await this.apiBalance()) ?? i.balance ?? this.lastBalance ?? null;
    if (i.cost == null) notes.push("생성 버튼에서 크레딧 숫자를 읽지 못했어요 (버튼: " + (i.genText || "없음") + ")");
    return { cost: i.cost, balance: bal, model: i.model || model || "", genText: i.genText, notes, floor: HF_FLOOR };
  }
  // 한 장(한 개) 생성 → 결과 주소. maxCost = 승인 때 본 크레딧. 더 비싸거나 잔액이 모자라면 멈춘다.
  async generate({ kind, model, prompt, image, ratio, duration, maxCost, timeoutMs }) {
    await this.ensure(kind);
    this.step = "모델·설정 맞추기";
    const p = await this.prepare({ kind, model, ratio, duration });
    p.notes.forEach((n) => this.log("· Higgsfield: " + n));
    // 결과 쪽을 '내 생성물'로
    await this.click((H) => H.qa("[role=tab], button").filter(H.vis).find((b) => /^(my generations|history|내 생성|내 생성물|기록)$/i.test(H.txt(b))), [], "My generations").catch(() => {});
    await sleep(1200);
    if (image) {
      this.step = "레퍼런스 올리기";
      const before = await this.run((H) => H.qa("img").filter(H.vis).length);
      const put = await this.setFiles([image], HFP.refBtn);
      if (!put) throw new Error("Higgsfield 화면에서 레퍼런스(이미지) 올리는 곳을 찾지 못했습니다.");
      await this.waitUntil((H, n) => H.qa("img").filter(H.vis).length > n, [before], 60000, 1000);
      await sleep(2500);
    }
    this.step = "프롬프트 입력";
    if (prompt) await this.typeInto(HFP.prompt, prompt, "프롬프트 입력칸");
    await this.waitUntil((H) => { const b = H.qa("button").filter((x) => H.vis(x) && /^(generate(?![a-z])|draft\b|초안\s*생성|생성하기|생성(?![물중]))/i.test(H.words(x).replace(/^[^A-Za-z가-힣]+/, ""))).pop(); return !!b && !H.disabled(b); }, [], 90000, 1000);
    const i = await this.run(HFP.inspect, [kind]);
    // 잔액은 두 곳(사이트 API · 화면)에서 읽고, 다르면 작은 쪽을 믿는다 
    { if (i.balance == null) { const b = await this.apiBalance(); if (b != null) i.balance = b; else if (this.lastBalance != null) i.balance = this.lastBalance; } }
    if (i.cost == null) throw new Error("Higgsfield 생성 버튼에서 크레딧을 읽지 못해 멈췄습니다 (버튼: " + (i.genText || "없음") + ").");
    if (maxCost != null && i.cost > maxCost) throw new Error("Higgsfield 크레딧이 승인한 금액보다 큽니다 (승인 " + maxCost + " · 지금 " + i.cost + "). 다시 확인해 주세요.");
    if (i.balance == null) throw new Error("Higgsfield 잔액을 읽지 못해 생성하지 않았습니다. 창에서 잔액이 보이는지 확인해 주세요.");
    if (i.balance - i.cost < HF_FLOOR) throw new Error("Higgsfield 잔액이 모자라서 멈췄습니다 (잔액 " + Math.floor(i.balance).toLocaleString() + " · 필요 " + i.cost + ").");
    const before = new Set(i.media.map((s) => s.split("?")[0]));
    this.step = "생성 버튼 누르기";
    await this.click(HFP.gen, [], "Generate");
    this.log("Higgsfield 생성 요청 (" + (i.model || model || kind) + " · " + i.cost + " 크레딧, 잔액 " + i.balance.toLocaleString() + ")");
    this.lastSpend = { cost: i.cost, balance: i.balance };
    this.step = "결과 기다리기";
    const end = Date.now() + (timeoutMs || (kind === "video" ? 1800000 : 600000));
    let found = null, stable = 0;
    while (Date.now() < end) {
      await sleep(4000);
      const cur = await this.run(HFP.inspect, [kind]).catch(() => null);
      if (!cur) continue;
      const fresh = cur.media.filter((s) => !before.has(s.split("?")[0]));
      if (fresh.length) { if (found === fresh[0]) { if (Date.now() - stable > 6000) break; } else { found = fresh[0]; stable = Date.now(); } }
      if (!found && /(fail|error|moderat|flagged|not allowed|insufficient|not enough)/i.test(cur.alerts)) throw new Error("Higgsfield: " + cur.alerts.slice(0, 200));
    }
    this.step = "";
    if (!found) throw new Error("시간 안에 Higgsfield 결과가 나오지 않았습니다. Higgsfield 창의 My generations를 확인하세요.");
    return found;
  }
  async balance() { await this.page(true); const kind = /\/ai\/image/.test(await this.run(() => location.href).catch(() => "")) ? "image" : "video"; return (await this.run(HFP.inspect, [kind])).balance; }
}

module.exports = { Site, Runway, Gemini, ClaudeUsage, Higgsfield, HF_FLOOR, parseClaudeUsage, parseClaudeApi, findCredits, _page: { pageLib, pickerLib, HFP } };
