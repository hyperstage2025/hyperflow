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
  H.find = (sel, re, root) => H.qa(sel, root).find((e) => H.vis(e) && re.test(H.txt(e)));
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
    await this.flow.launch();
    await this.flow.connect();
    const cdp = this.cdp;
    const { targetInfos } = await cdp.send("Target.getTargets");
    const pages = targetInfos.filter((t) => t.type === "page");
    let t = pages.find((x) => x.targetId === this.targetId && this.match.test(x.url)) || pages.find((x) => this.match.test(x.url));
    if (!t) {
      if (!open) return null;
      const r = await cdp.send("Target.createTarget", { url: this.home });
      t = { targetId: r.targetId, url: this.home };
      await sleep(3500);
    }
    if (this.session && this.targetId === t.targetId && this.cdpRef === cdp) return this.session;
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: t.targetId, flatten: true });
    this.session = sessionId; this.targetId = t.targetId;
    if (this.cdpRef !== cdp) { this.cdpRef = cdp; cdp.on("Target.detachedFromTarget", (p) => { if (p.sessionId === this.session) this.session = null; }); }
    await this.send("Page.enable"); await this.send("Runtime.enable"); await this.send("DOM.enable");
    return sessionId;
  }
  async front() { try { await this.cdp.send("Target.activateTarget", { targetId: this.targetId }); } catch {} }
  send(method, params, timeout) { return this.cdp.send(method, params, this.session, timeout); }

  // fn(H, ...args) 를 페이지에서 실행하고 값을 돌려받는다
  async run(fn, args, timeout) {
    const expr = "(async () => { (" + pageLib.toString() + ")(); return await (" + fn.toString() + ")(window.__hs, ..." + JSON.stringify(args || []) + "); })()";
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
  async open() { await this.page(true); await this.front(); return this.status(); }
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
    const signIn = /\/(login|signin|sign-in|signup)/i.test(location.pathname) || !!H.find("button, a", /^(log in|sign in|로그인)$/i);
    const model = H.qa("button, [role=combobox]").filter(H.vis).map(H.txt).find((t) => t.length < 60 && /(gen-?\d|seedance|veo|kling|aleph|wan\b|hailuo|act-?two|frames)/i.test(t)) || "";
    const costText = genText.replace(/gen-?\d(\.\d)?/ig, "");
    return {
      url: location.href, signIn, hasPrompt: !!document.querySelector("textarea, [contenteditable=true]"), hasGen: !!gen, genDisabled: gen ? H.disabled(gen) : null, genText,
      cost: /\d/.test(costText) || /credit|크레딧/i.test(costText), toggle, unlimitedText: RE.test((document.body.innerText || "").slice(0, 200000)), model, alerts: H.alerts(),
      videos: H.qa("video").map((v) => v.currentSrc || v.src || (v.querySelector("source") || {}).src || "").filter((s) => s && !/^data:/.test(s)),
    };
  },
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
  constructor(flow) { super(flow, { name: "Runway", match: /runwayml\.com/, home: "https://app.runwayml.com/" }); }

  async status() {
    if (!(await this.flow.alive())) return { running: false };
    try {
      const s = await this.page(false);
      if (!s) return { running: true, open: false };
      const i = await this.run(R.inspect);
      return { running: true, open: true, url: i.url, signIn: i.signIn, ready: i.hasPrompt && i.hasGen, unlimited: this.unlimitedOk(i), unlimitedText: i.toggle ? (i.toggle.on ? "켜짐" : "꺼짐") : i.unlimitedText ? "표시 있음" : "확인 안 됨", cost: i.cost, model: i.model };
    } catch (e) { return { running: true, open: true, error: e.message }; }
  }
  unlimitedOk(i) { return !i.cost && ((i.toggle && i.toggle.on) || (!i.toggle && i.unlimitedText)); }

  // Unlimited가 꺼져 있으면 켜 보고, 그래도 확인이 안 되면 멈춘다 (생성하지 않음)
  async ensureUnlimited() {
    this.step = "Unlimited 모드 확인";
    let i = await this.run(R.inspect);
    if (i.toggle && !i.toggle.on) {
      this.log("· Runway Unlimited(Explore) 모드를 켭니다");
      await this.click(R.toggle, [], "Unlimited 모드 스위치");
      await sleep(900);
      i = await this.run(R.inspect);
    }
    if (!this.unlimitedOk(i)) {
      const why = i.cost ? "생성 버튼에 크레딧 표시가 있습니다(" + i.genText + ")" : i.toggle ? "Unlimited 스위치가 꺼져 있습니다" : "화면에서 Unlimited(Explore) 모드를 확인할 수 없습니다";
      throw new Error("Runway를 크레딧 모드로 생성하지 않도록 멈췄습니다 — " + why + ". Runway 창에서 Unlimited(Explore) 모드를 켠 뒤 다시 실행하세요.");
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

  // 이미지(시작 프레임) + 프롬프트로 영상 한 개 → 영상 주소
  async generateVideo({ prompt, image, model, timeoutMs }) {
    await this.page(true); await this.front();
    this.step = "Runway 화면 확인";
    const ok = await this.waitUntil((H) => !!document.querySelector("textarea, [contenteditable=true]"), [], 30000);
    let i = await this.run(R.inspect);
    if (i.signIn) throw new Error("Runway 창에서 로그인이 필요합니다. 열린 창에서 로그인한 뒤 다시 실행하세요.");
    if (!ok || !i.hasGen) throw new Error("Runway 영상 생성 화면이 아닙니다. Runway 창에서 영상 생성 화면을 연 뒤 다시 실행하세요.");
    if (model) {
      const n = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9.]/g, "");
      if (!n(i.model).includes(n(model))) throw new Error("Runway 화면의 모델이 " + model + "이(가) 아닙니다 (현재: " + (i.model || "확인 불가") + "). Runway 창에서 " + model + "을(를) 고른 뒤 다시 실행하세요.");
    }
    if (image) {
      this.step = "시작 이미지 올리기";
      this.log("· Runway: 시작 이미지 올리는 중");
      const imgsBefore = await this.run((H) => H.qa("img").filter(H.vis).length);
      const put = await this.setFiles([image]);
      if (!put) throw new Error("Runway 화면에서 이미지 올리는 곳을 찾지 못했습니다.");
      const up = await this.waitUntil((H, n) => H.qa("img").filter(H.vis).length > n, [imgsBefore], 60000, 1000);
      if (!up) this.log("· 시작 이미지 미리보기가 보이지 않습니다. 계속 진행합니다.");
      await sleep(2500);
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
  editor: (H) => H.qa("rich-textarea [contenteditable], div.ql-editor[contenteditable], [role=textbox][contenteditable], [contenteditable][aria-label*=프롬프트], [contenteditable][aria-label*=prompt i], [contenteditable][aria-label*=Gemini], textarea[aria-label*=Gemini], textarea[aria-label*=프롬프트]").filter((e) => e.getAttribute("contenteditable") !== "false").find(H.vis) || null,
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
    const signIn = /accounts\.google\.com/.test(location.href) || !!H.find("a, button", /^(로그인|sign in)$/i);
    return { n: rs.length, text: body ? (body.innerText || "").trim() : "", busy: !!stop, imgs: imgs.map((im) => im.currentSrc || im.src), signIn, alerts: H.alerts(),
      editor: !!H.qa("rich-textarea [contenteditable], div.ql-editor[contenteditable], [role=textbox][contenteditable], [contenteditable][aria-label*=프롬프트], [contenteditable][aria-label*=prompt i], [contenteditable][aria-label*=Gemini], textarea[aria-label*=Gemini], textarea[aria-label*=프롬프트]").filter((e) => e.getAttribute("contenteditable") !== "false").find(H.vis),
      chips: H.qa("uploader-file-preview, [data-test-id*=file-preview], .file-preview, img[src^='blob:']").filter(H.vis).length };
  },
  imgDownload: (H) => {
    const rs = H.qa("model-response, [data-test-id=model-response], div.model-response-text"); const last = rs[rs.length - 1]; if (!last) return null;
    return H.qa("button", last).find((b) => /원본 크기|전체 크기|full.?size|download full|다운로드|download/i.test(b.getAttribute("aria-label") || b.getAttribute("mattooltip") || "")) || null;
  },
  imgHover: (H) => { const rs = H.qa("model-response, [data-test-id=model-response], div.model-response-text"); const last = rs[rs.length - 1]; if (!last) return null; return H.qa("img", last).find((im) => im.naturalWidth >= 256) || null; },
};

class Gemini extends Site {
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

  async newChat() {
    await this.page(true); await this.front();
    this.step = "새 대화 열기";
    await this.goto(this.home);
    await this.dismissGeminiPopups();
    const ok = await this.waitUntil(G.editor, [], 30000);
    const st = await this.run(G.state);
    if (st.signIn) throw new Error("Gemini 창에서 구글 로그인이 필요합니다. 열린 창에서 로그인한 뒤 다시 실행하세요.");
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

  // 글 답변 (기획 담당)
  ask(prompt, { images, timeoutMs } = {}) {
    return this.queue(async () => {
      try { require("./usage").inc("gemini"); } catch {}
      await this.newChat();
      await this.upload((images || []).filter((f) => fs.existsSync(f)).slice(0, 10));
      const st = await this.sendAndWait(prompt, timeoutMs || 420000, false);
      if (!st.text) throw new Error("Gemini 답변을 읽지 못했습니다.");
      return st.text;
    });
  }

  // 이미지 생성 (Gemini 앱의 이미지 생성 = Nano Banana) → {buffer, ext}
  image(prompt, { refs, ratio, timeoutMs } = {}) {
    return this.queue(async () => {
      try { require("./usage").inc("geminiImages"); } catch {}
      await this.newChat();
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

module.exports = { Site, Runway, Gemini, ClaudeUsage, parseClaudeUsage };
