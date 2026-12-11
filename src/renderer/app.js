// HyperStudio UI. Plain DOM, no framework.
// Rule built into every generate button: nothing is generated until the user confirms the tool and count in a dialog.
const $ = (sel, root) => (root || document).querySelector(sel);
const main = $("#main");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// HYPER MATE 앱(같은 코드, 팀 스튜디오만 보이는 모드): 주소 끝 ?app=factory
window.HF_APP = /[?&]app=factory\b/.test(location.search) ? "factory" : "flow";
if (window.HF_APP === "factory") { document.documentElement.classList.add("app-factory"); document.title = "HYPER MATE"; }
// 하이퍼 메이트 위젯 창(창을 닫으면 화면 구석에 남는 캡슐)
window.HF_WIDGET = window.HF_APP === "factory" && /[?&]widget=1\b/.test(location.search);
if (window.HF_WIDGET) document.documentElement.classList.add("hf-widget");
const S = { view: "projects", settings: null, tools: [], presets: { genres: [], styles: [], templates: [] }, projects: [], cur: null, tab: "brief", sec: 0 };

// ---------- plumbing ----------
function toast(msg, isErr) {
  const el = document.createElement("div");
  el.className = "toast" + (isErr ? " err" : "");
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), isErr ? 9000 : 3500);
}
async function call(channel, payload) {
  let r;
  try {
    const res = await fetch("/api/" + encodeURIComponent(channel), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload || {}) });
    r = await res.json();
  } catch {
    // 웹앱(휴대폰)에서 화면이 꺼지거나 다른 앱으로 나가면 요청이 끊길 수 있다 — 일은 사무실 PC에서 계속된다
    const web = location.pathname.startsWith("/pc");
    r = { ok: false, error: web ? "연결이 잠깐 끊겼어요. 맡긴 작업은 사무실 PC에서 계속 진행돼요 — 돌아오면 자동으로 새로 읽어요." : "하이퍼 플로우 프로그램(검은 창)이 꺼져 있습니다. '하이퍼 플로우 실행'을 다시 켜 주세요." };
  }
  if (!r.ok) { toast(r.error, true); throw new Error(r.error); }
  return r.data;
}
// sends one file (or a blob made in the browser) to the program; returns where it was saved
async function upload(file, name) {
  const res = await fetch("/upload?name=" + encodeURIComponent(name || file.name || "file.png"), { method: "POST", body: file });
  const r = await res.json();
  if (!r.ok) { toast(r.error, true); throw new Error(r.error); }
  return r.data;
}
// opens the file picker; resolves to the uploaded paths (empty if cancelled)
function pickUpload(accept, multiple) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = accept; input.multiple = !!multiple;
    input.style.display = "none";
    document.body.appendChild(input); // some browsers only report the choice for an input on the page
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      input.remove();
      if (!files.length) return resolve([]);
      try { resolve(await busy("파일을 올리는 중입니다.", () => Promise.all(files.map((f) => upload(f))))); }
      catch (err) { console.error(err); resolve([]); }
    };
    input.click();
  });
}
const IMAGE_TYPES = "image/png,image/jpeg,image/webp";
const VIDEO_TYPES = "video/mp4,video/quicktime,video/webm";
// 진행 중 표시: 화면 가운데에 잠깐 보이다가, 다른 곳을 누르거나 2초가 지나면 오른쪽 아래 작은 진행 표시로 내려간다
// → 일이 뒤에서 계속되는 동안 다른 화면·다른 프로젝트로 자유롭게 옮겨 다닐 수 있다
const BUSY = { n: 0, jobs: new Map() };
function busyChips() {
  let box = BUSY.box || (BUSY.box = document.createElement("div")); box.id = "busyChips";
  placeBusyChips();
  box.innerHTML = [...BUSY.jobs.values()].filter((j) => j.mini).map((j) => '<div class="bchip"><span class="spinner sm"></span><span>' + esc(j.text) + "</span></div>").join("");
}
// 작업 중 표시는 화면 위에 떠 있지 않고 왼쪽 메뉴 안(팀 상태 아래)에 자리를 잡는다 → 채팅·버튼과 겹치지 않음
// 생성 중 라이브/사일런트 전환 같은 상태 칩도 같은 자리에 붙는다 (window.sideDock 에 넣으면 됨)
window.sideDock = window.sideDock || [];
function placeBusyChips() {
  const side = document.getElementById("side");
  const ok = side && side.offsetWidth > 180 && getComputedStyle(side).display !== "none";
  // 메뉴 스크롤 칸(.sscroll) 안, '사용 가이드' 위에 — 맨 아래 AI 사용량 카드와 절대 겹치지 않게
  const host = ok ? side.querySelector(":scope > .sscroll") || side : null;
  const at = host ? host.querySelector(":scope > .navguide") || host.querySelector(":scope > .usage") || host.querySelector(":scope > .side-foot") || null : null;
  for (const box of [BUSY.box].concat(window.sideDock)) {
    if (!box) continue;
    box.classList.toggle("inside", !!ok);
    if (ok) { if (box.parentNode !== host || (at && box.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_PRECEDING)) host.insertBefore(box, at); }
    else if (box.parentNode !== document.body) document.body.appendChild(box);
  }
}
window.placeBusyChips = placeBusyChips;
window.addEventListener("resize", () => placeBusyChips());
async function busy(text, fn) {
  const id = ++BUSY.n, job = { text, mini: false };
  BUSY.jobs.set(id, job);
  const ov = $("#busy");
  const toMini = () => { if (job.mini || !BUSY.jobs.has(id)) return; job.mini = true; ov.classList.add("hidden"); ov.onclick = null; busyChips(); };
  $("#busyText").textContent = text;
  ov.classList.remove("hidden");
  ov.onclick = toMini;
  const t = setTimeout(toMini, 2000);
  try { return await fn(); }
  finally {
    clearTimeout(t); BUSY.jobs.delete(id);
    if (!job.mini) ov.classList.add("hidden");
    busyChips();
    if (job.mini) toast("끝났어요: " + text.replace(/(중입니다|하는 중|중이에요)[.…]*\s*/, "").slice(0, 60));
  }
}
let ES = null;
function onEvent(e) {
    const d = JSON.parse(e.data);
    if (d && typeof d === "object" && d.type === "gen" && d.engineAuto) { S.settings = Object.assign(S.settings || {}, { plannerEngine: d.engineAuto, adEngine: "" }); try { if (typeof GEN !== "undefined" && GEN.planner) GEN.planner.engine = GEN.planner.adEngine = d.engineAuto; } catch {} }
    if (d && typeof d === "object" && d.type === "gen") { if (window.onGenEvent) window.onGenEvent(d); return; }
    if (d && typeof d === "object" && d.type === "setup") { if (window.onSetupEvent) window.onSetupEvent(d); return; }
    if (d && typeof d === "object" && d.type === "plan2") { window.dispatchEvent(new Event("hf-plan2")); return; }
    if (d && typeof d === "object" && d.type === "usage") { if (window.onUsageEvent) window.onUsageEvent(d.usage); return; }
    if (d && typeof d === "object" && d.type === "team") { if (window.onTeamEvent) window.onTeamEvent(d); return; }
    if (d && typeof d === "object" && d.type === "ad") { if (window.onAdEvent) window.onAdEvent(d); return; }
    if (d && typeof d === "object" && d.type === "wchat") { if (window.onWchatEvent) window.onWchatEvent(d); return; }
    if (d && typeof d === "object" && d.type === "vqueue") { if (window.onVqueueEvent) window.onVqueueEvent(d.q); return; }
    if (d && typeof d === "object" && d.type === "drop") { if (window.onDropEvent) window.onDropEvent(d); return; }
    if (d && typeof d === "object" && d.type === "projects") { if (window.onProjectsEvent) window.onProjectsEvent(d); return; }
    if (d && typeof d === "object" && d.type === "caps") { if (window.onCapsEvent) window.onCapsEvent(d.caps); return; }
    if (d && typeof d === "object" && d.type === "trends") { if (window.onTrendsEvent) window.onTrendsEvent(d); return; }
    if (d && typeof d === "object" && d.type === "fun") { if (window.onFunEvent) window.onFunEvent(d); return; }
    if (d && typeof d === "object" && d.type === "notify") { if (window.onNotifyEvent) window.onNotifyEvent(d); return; }
    if (d && typeof d === "object" && d.type === "taste") { if (window.TST) window.TST.v = d.taste; if (S.view === "taste") render(); return; }
    if (typeof d === "string" && window.onProgressText) window.onProgressText(d);
    $("#busyText").textContent = d;
}
// 진행 소식 받기 — 웹앱에서 화면을 나갔다 오면 끊긴 연결을 다시 연다
function openEvents() {
  try { if (ES) ES.close(); } catch {}
  try { ES = new EventSource("/events"); ES.onmessage = onEvent; } catch {}
}
openEvents();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && (!ES || ES.readyState === 2)) openEvents(); });
window.addEventListener("online", () => openEvents());
window.addEventListener("pageshow", (e) => { if (e.persisted) openEvents(); });

function getPath(obj, path) { return path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj); }
function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => o[k], obj)[last] = value;
}

function dialogBox(html, size) {
  const m = $("#modal");
  m.innerHTML = '<div class="dialog' + (size ? " " + size : "") + '">' + html + "</div>";
  m.classList.remove("hidden");
  return m;
}
const closeDialog = () => $("#modal").classList.add("hidden");
// 앱(일렉트론)에서는 브라우저 prompt()가 동작하지 않아서 직접 만든 입력 창을 쓴다
function askText(title, def, hint) {
  return new Promise((resolve) => {
    const m = dialogBox("<h2>" + esc(title) + "</h2>" + (hint ? '<p class="muted">' + esc(hint) + "</p>" : "") + '<input id="askIn" class="askin" value="' + esc(def || "") + '"><div class="row end"><button class="btn" id="askNo">취소</button><button class="btn primary" id="askOk">확인</button></div>');
    const i = $("#askIn", m); setTimeout(() => { i.focus(); i.select(); }, 30);
    const done = (v) => { closeDialog(); resolve(v); };
    $("#askNo", m).onclick = () => done(null); $("#askOk", m).onclick = () => done(i.value.trim());
    i.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) done(i.value.trim()); if (e.key === "Escape") done(null); };
  });
}
window.askText = askText;
// 확인 창 (예/아니요)
// 사용자가 지금 다른 칸(대화상자·입력칸)에 글을 쓰는 중이면 자동 포커스로 커서를 빼앗지 않는다 (새 프로젝트 창 입력 안 되던 문제)
window.userBusyTyping = (except) => { const a = document.activeElement; const m = document.querySelector("#modal"); if (m && !m.classList.contains("hidden") && !(except && m.contains(except))) return true; return !!(a && a !== except && a !== document.body && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)); };
function confirmBox(title, hint, yes) {
  return new Promise((resolve) => {
    const m = dialogBox("<h2>" + esc(title) + "</h2>" + (hint ? '<p class="muted">' + esc(hint) + "</p>" : "") + '<div class="row end"><button class="btn" id="cfNo">아니요</button><button class="btn primary" id="cfOk">' + esc(yes || "확인") + "</button></div>");
    const done = (v) => { closeDialog(); resolve(v); };
    $("#cfNo", m).onclick = () => done(false); $("#cfOk", m).onclick = () => done(true);
  });
}
window.confirmBox = confirmBox;

// ---------- loading ----------
async function boot() {
  S.settings = await call("settings:get");
  if (window.HF_APP === "factory") S.view = "factory";
  else if (!S.settings) return; // 설정을 읽기 전(켜지는 중)에는 그리지 않는다
  else if (!S.settings.workspace || !S.settings.setupDone) S.view = "start";
  else S.view = "overview";
  if (S.settings.workspace) await refreshAll().catch(() => {});
  render();
}
async function refreshAll() {
  S.tools = await call("tools:list");
  S.presets = await call("presets:get");
  S.projects = await call("projects:list");
}
async function openProject(id) {
  if (typeof GEN !== "undefined" && GEN.sel && (!S.cur || S.cur.id !== id)) GEN.sel.clear(); // 다른 프로젝트의 체크가 남지 않게
  S.cur = await call("project:read", { id });
  S.gen = await call("gen:read", { id }).catch(() => null);
  if (S.sec >= S.cur.board.sections.length) S.sec = 0;
  S.view = "project";
  render();
}
const reloadProject = () => openProject(S.cur.id);

const saveProject = () => call("project:save", { id: S.cur.id, project: S.cur.project });
const saveConcepts = () => call("concepts:save", { id: S.cur.id, concepts: S.cur.concepts });
const saveBoard = () => call("board:save", { id: S.cur.id, board: S.cur.board });
function saveFor(path) {
  if (path.startsWith("project.")) return saveProject();
  if (path.startsWith("concepts.")) return saveConcepts();
  if (path.startsWith("board.")) return saveBoard();
  if (path.startsWith("plan.")) return savePlan();
}

// ---------- generation approval ----------
// Resolves to { tool, refs } or null if the user cancels. This is the only way a generation starts.
// items: [{ title, prompt }] (plain strings are accepted too). refKind: "concept" | "cut" | "" (no references, e.g. video)
async function confirmGenerate(kind, items, refKind) {
  items = items.map((i) => (typeof i === "string" ? { title: i, prompt: "" } : i));
  const refs = refKind ? await call("gen:refs", { id: S.cur.id, kind: refKind }) : [];
  const label = kind === "video" ? "영상" : "이미지";
  const usable = S.tools.filter((t) => t.supports[kind]);
  const preset = (kind === "video" ? S.cur.project.videoTool || S.settings.videoTool : S.cur.project.imageTool || S.settings.imageTool) || "ask";
  const blocked = S.tools.filter((t) => !t.supports[kind] && t.videoNote && kind === "video");
  return new Promise((resolve) => {
    const opts = usable.map((t) => '<option value="' + t.id + '"' + (t.hasKey ? "" : " disabled") + (t.id === preset && t.hasKey ? " selected" : "") + ">" + esc(t.label) + (t.hasKey ? "" : " (API 키 없음)") + "</option>").join("");
    const refList = refs.length
      ? '<div class="muted">함께 첨부할 레퍼런스 (위에서부터 우선)</div><div class="reflist">' + refs.map((r, i) =>
          '<label class="ref"><input type="checkbox" data-ref="' + i + '" checked><img src="' + esc(r.url) + '" alt=""><span><b>' + esc(r.group) + "</b><br>" + esc(r.name) + "</span></label>").join("") + '</div><div id="gRefNote" class="muted"></div>'
      : "";
    const m = dialogBox(
      "<h3>" + label + " " + items.length + "개를 생성할까요?</h3>" +
      '<label class="f"><span>사용할 AI 도구</span><select id="gTool"><option value="">선택하세요</option>' + opts + "</select></label>" +
      '<div id="gNote" class="muted"></div>' +
      '<div class="muted">생성 대상</div><ul class="items">' + items.map((i) => "<li>" + esc(i.title || "제목 없음") +
        (i.prompt ? '<details><summary>프롬프트 보기</summary><pre>' + esc(i.prompt) + "</pre></details>" : "") + "</li>").join("") + "</ul>" +
      refList +
      '<div class="note">생성하면 선택한 도구의 API 요금이 사용자 계정에서 청구됩니다. 금액은 각 서비스의 요금표를 따릅니다.</div>' +
      (blocked.length ? '<div class="muted">' + blocked.map((t) => esc(t.videoNote)).join("<br>") + "</div>" : "") +
      '<div class="row end"><button class="btn" id="gNo">취소</button><button class="btn primary" id="gYes" disabled>생성</button></div>'
    );
    const sel = $("#gTool", m), yes = $("#gYes", m);
    const picked = () => refs.filter((_r, i) => $('[data-ref="' + i + '"]', m).checked);
    const sync = () => {
      yes.disabled = !sel.value;
      const t = S.tools.find((x) => x.id === sel.value);
      $("#gNote", m).textContent = t && t.note ? t.note : "";
      const rn = $("#gRefNote", m);
      if (rn) {
        const n = picked().length;
        const parts = [];
        if (t && t.maxRefs && n > t.maxRefs) parts.push(t.label + "는 레퍼런스를 " + t.maxRefs + "장까지만 읽습니다. 위에서부터 " + t.maxRefs + "장이 쓰입니다.");
        if (t && t.refNote && n) parts.push(t.refNote);
        if (refs.some((r) => r.group === "원본 아트워크")) parts.push("아주 넓은 아트워크는 컷에 해당하는 부분(없으면 가운데)만 잘라서 보냅니다.");
        rn.textContent = parts.join(" ");
      }
    };
    sel.onchange = sync;
    m.querySelectorAll("[data-ref]").forEach((c) => (c.onchange = sync));
    sync();
    $("#gNo", m).onclick = () => { closeDialog(); resolve(null); };
    yes.onclick = () => { const r = picked(); closeDialog(); resolve({ tool: sel.value, refs: r }); };
  });
}

// ---------- views ----------
// left sidebar: the app menu, or — inside a project — the project's steps
const ICON = {
  spark: '<path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z"/>', check: '<path d="M20 6L9 17l-5-5"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>', bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>', storyb: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>', motion: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>', send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/>',
  clip: '<path d="M15.5 6.5 8.4 13.6a2.3 2.3 0 0 0 3.3 3.3l7.4-7.4a4.4 4.4 0 0 0-6.2-6.2l-7.5 7.5a6.4 6.4 0 0 0 9 9l5.4-5.4"/>',
  cube: '<path d="M12 2.5l8 4.5v9.5l-8 4.5-8-4.5V7z"/><path d="M4 7l8 4.5L20 7M12 11.5V21"/>',
  drop: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  team: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2A4.6 4.6 0 0 1 21 18.6"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  doc: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  brief: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  palette: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="16" cy="10" r="1.2"/><path d="M12 21a2.5 2.5 0 0 1 0-5h1.5a3 3 0 0 0 3-3"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  factory: '<path d="M3 21V10l5 3V10l5 3V10l5 3V4h3v17z"/><path d="M7 17h2M12 17h2M17 17h1"/>',
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10C19.5 15.4 12 20 12 20z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-9 9"/>',
  board: '<rect x="3" y="4" width="8" height="7" rx="1.2"/><rect x="13" y="4" width="8" height="7" rx="1.2"/><rect x="3" y="13" width="8" height="7" rx="1.2"/><rect x="13" y="13" width="8" height="7" rx="1.2"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  export: '<path d="M12 3v12M7 8l5-5 5 5M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6M12 16.8h.01"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  lib: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-.8 3 15.6-3.5.8z"/>',
  preset: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
};
const ico = (k) => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + (ICON[k] || "") + "</svg>";

// 아케이드 모드(하이퍼 메이트 게임 화면) 켜기/끄기 — PC마다 저장
window.arcadeOn = () => { try { return localStorage.getItem("hsArcade") !== "off"; } catch { return true; } };
// 하이퍼 메이트 메뉴 옆 작은 ↗ — 누르면 메신저(하이퍼 메이트 앱) 창을 바로 연다. 메뉴 자체는 앱 안 팩토리 화면으로
window.factoryOpenPill = () => '<button class="nvx" data-act="openOtherApp" title="메신저 창으로 열기 (하이퍼 메이트 앱)" aria-label="메신저 창으로 열기"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 16L16 8M9 8h7v7"/></svg></button>';
function sideHtml() {
  // 로고를 누르면 언제나 대시보드(홈)로
  const brand = '<div class="brandrow"><button class="brand" data-nav="overview" title="대시보드로" aria-label="hyperflow 대시보드로">' + hfLogo(32) + '<i class="bdiv"></i><span class="bt">' + hfWord() + (window.HF_VERSION ? '<small class="bver">v' + esc(window.HF_VERSION) + "</small>" : "") + "</span></button>" +
    (window.HF_APP === "factory" ? '<i class="bdiv b2"></i><button class="otherapp" data-act="openOtherApp" title="hyperflow 열기">' + hfLogo(26, "flow") + "</button>" : "") + "</div>";
  const ws = S.settings && S.settings.workspace ? '<div class="side-foot" title="' + esc(S.settings.workspace) + '">' + ico("folder") + "<span>" + esc(S.settings.workspace.split(/[\\/]/).filter(Boolean).slice(-2).join(" / ")) + "</span></div>" : "";
  if (S.view === "project" && S.cur && window.homeSideHtml) return brand + homeSideHtml();
  // 주 메뉴 — 설계안: 대시보드 · 프로덕션 · 렌더 큐 · 에셋 · 팀 허브 · 일정 · 설정
  const items = [["overview", "대시보드", "OVERVIEW", "grid"], ["projects", "프로덕션", "PRODUCTIONS", "film"], ["queue", "진행 중인 작업", "LIVE", "list"], ["library", "에셋 라이브러리", "ASSETS", "lib"], ["factory", "하이퍼 메이트", "TEAM", "team"], ["board", "일정", "SCHEDULE", "calendar"], ["settings", "설정", "SETTINGS", "gear"]];
  return brand + '<nav class="pnav">' + items.map(([k, label, en, ic]) => { const b = '<button class="navi' + (S.view === k ? " on" : "") + '" data-nav="' + k + '">' + ico(ic) + "<span>" + label + '</span><em class="nen">' + en + "</em></button>"; return k === "factory" && window.HF_APP !== "factory" ? '<button class="navi" data-act="openOtherApp" title="팀 메신저 · 하이퍼 메이트 앱 열기">' + ico(ic) + "<span>" + label + '</span><em class="nen">↗ APP</em></button>' : b; }).join("") + "</nav>" +
    // 하이퍼 플로우는 업무 도구, 팀 메신저는 하이퍼 메이트 앱에서만 (두 앱을 확실히 나눔)
    (S.settings && S.settings.setupDone ? (window.teamSideHtml && window.HF_APP === "factory" ? teamSideHtml() : "") + '<button class="navguide" data-act="tourOpen">' + ico("help") + "사용 가이드</button><button class=\"navguide\" data-act=\"fbOpen\" title=\"지금 화면과 함께 고칠 점 · 버그 · 아이디어 남기기\">" + ico("send") + "의견 보내기</button>" + (window.usageHtml && (!window.rsInSide || rsInSide()) ? usageHtml() : "") : "") + ws;
}

// ---------- 앞/뒤 페이지 (마우스 옆 버튼 · Alt+←/→) ----------
const NAVH = { back: [], fwd: [], last: null, moving: false };
const navKey = () => JSON.stringify([S.view, S.view === "project" && S.cur ? S.cur.id : "", S.view === "project" ? S.tab : "", S.view === "settings" ? S.setTab || "" : ""]);
function navRecord() {
  const k = navKey();
  if (NAVH.moving) { NAVH.last = k; NAVH.at = Date.now(); return; }
  if (NAVH.last && NAVH.last !== k) {
    // 잠깐 거쳐 간 화면(0.6초 안에 다른 화면으로 넘어감)은 기록하지 않는다 → 실제로 보던 페이지로만 돌아간다
    if (Date.now() - (NAVH.at || 0) >= 600) { NAVH.back.push(NAVH.last); if (NAVH.back.length > 50) NAVH.back.shift(); }
    NAVH.fwd = []; NAVH.at = Date.now();
  }
  if (NAVH.last !== k && !NAVH.at) NAVH.at = Date.now();
  NAVH.last = k;
}
async function navGo(dir) {
  const from = dir < 0 ? NAVH.back : NAVH.fwd, to = dir < 0 ? NAVH.fwd : NAVH.back;
  const k = from.pop(); if (!k) return;
  to.push(NAVH.last);
  const [view, pid, tab, stab] = JSON.parse(k);
  NAVH.moving = true;
  try {
    if (view === "project" && pid) { if (!S.cur || S.cur.id !== pid) await openProject(pid); S.view = "project"; S.tab = tab || "home"; }
    else { S.view = view; if (view === "settings") S.setTab = stab || "ai"; }
    render(); main.scrollTop = 0;
  } finally { NAVH.moving = false; NAVH.last = navKey(); NAVH.at = Date.now(); }
}
window.navGo = navGo;
// 모든 페이지 왼쪽 위: 뒤로 · 앞으로 버튼
const navBtns = document.createElement("div"); navBtns.id = "navBtns";
navBtns.innerHTML = '<button data-nav-go="-1" title="이전 페이지 (마우스 뒤로 버튼 · Alt+←)" aria-label="이전 페이지"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><button data-nav-go="1" title="다음 페이지 (마우스 앞으로 버튼 · Alt+→)" aria-label="다음 페이지"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>';
navBtns.addEventListener("click", (e) => { const b = e.target.closest("[data-nav-go]"); if (b && !b.disabled) navGo(Number(b.dataset.navGo)); });
// 뒤로·앞으로: 왼쪽 막대 맨 위(창 버튼 줄)에 — 맥은 신호등 옆 오른쪽, 윈도우는 왼쪽. 따로 띠를 만들지 않는다
function placeNav() {
  const off = window.HF_APP === "factory" || !S.settings || !S.settings.setupDone || S.view === "start" || S.view === "factory";
  const side = document.getElementById("side");
  if (off || !side) { navBtns.remove(); return; }
  // 프로젝트 안: '모든 프로젝트' 줄 오른쪽 · 그 밖: 로고 줄 오른쪽 끝 — 늘 같은 크기의 ‹ › 한 쌍
  const slot = side.querySelector(".navslot") || side.querySelector(".brandrow"); if (!slot) { navBtns.remove(); return; }
  if (navBtns.parentNode !== slot) slot.appendChild(navBtns);
  const old = side.querySelector(":scope > .sidenav"); if (old) old.remove();
  navBtns.children[0].disabled = !NAVH.back.length; navBtns.children[1].disabled = !NAVH.fwd.length;
}
window.addEventListener("resize", placeNav);
// 바깥 틀(html·body)은 절대 밀리지 않게 — 무언가를 펼치거나 포커스가 옮겨도 창 전체가 움직이지 않는다
document.addEventListener("scroll", (e) => { const t = e.target; if (t === document || t === document.body || t === document.documentElement) { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); document.body.scrollTop = 0; document.documentElement.scrollTop = 0; } }, true);
// 마우스 4번(뒤로)·5번(앞으로) 버튼
window.addEventListener("mouseup", (e) => { if (e.button === 3 || e.button === 4) { e.preventDefault(); navGo(e.button === 3 ? -1 : 1); } });
window.addEventListener("mousedown", (e) => { if (e.button === 3 || e.button === 4) e.preventDefault(); });
window.addEventListener("keydown", (e) => { if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") && !/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || "")) { e.preventDefault(); navGo(e.key === "ArrowLeft" ? -1 : 1); } });

function render() {
  if (window.HF_WIDGET) { if (window.renderWidget) renderWidget(); return; }
  if (S.view === "project" && window.normTab) normTab();
  navRecord();
  $("#side").innerHTML = sideHtml();
  placeBusyChips();
  if (window.HF_APP === "factory") S.view = "factory";
  else if (!S.settings) return; // 설정을 읽기 전(켜지는 중)에는 그리지 않는다
  else if (!S.settings.workspace || !S.settings.setupDone || S.view === "start") { main.innerHTML = viewStart(); main.classList.remove("wide"); return startTick(); }
  main.innerHTML = { overview: () => (window.viewOverview ? viewOverview() : ""), queue: () => (window.viewQueue ? viewQueue() : ""), factory: () => viewFactory(), projects: viewProjects, project: viewProject, library: () => viewLibrary(), board: () => (window.viewBoard ? viewBoard() : ""), settings: viewSettings, taste: () => viewTaste() }[S.view]();
  main.classList.toggle("hf", S.view === "factory");
  main.classList.toggle("fit", S.view === "factory");
  main.classList.toggle("wide", S.view === "factory" || S.view === "board" || S.view === "overview" || S.view === "queue" || (S.view === "project" && ["pick", "scenes", "dash", "setup", "stage3d", "home"].includes(S.tab)));
  if (S.view === "factory") setTimeout(() => { if (window.renderDrawer) renderDrawer(); if (window.renderWorkCards) renderWorkCards(); }, 0);
  if (S.view === "settings" && window.fillHubCard) setTimeout(fillHubCard, 0);
  if (S.view === "settings" && typeof mountAiDefaults === "function") setTimeout(mountAiDefaults, 0);
  placeNav();
  growAll();
  if (window.maybeTour) window.maybeTour();
}
// 설명·프롬프트 칸은 글자 양에 맞게 자동으로 늘어난다 (스크롤 없이 바로 보이게, 너무 길면 화면 절반까지)
function grow(t) {
  if (!t || t.offsetParent === null) return;
  const max = Math.round(window.innerHeight * 0.5);
  t.style.height = "auto";
  const h = Math.min(max, t.scrollHeight + 2);
  t.style.height = h + "px";
  t.style.overflowY = t.scrollHeight + 2 > max ? "auto" : "hidden";
}
function growAll() { document.querySelectorAll("#main textarea[data-bind], textarea.autogrow").forEach(grow); }
document.addEventListener("input", (e) => { const t = e.target; if (t && t.tagName === "TEXTAREA" && (t.matches("[data-bind]") || t.classList.contains("autogrow"))) grow(t); });
window.addEventListener("resize", () => growAll());
document.addEventListener("toggle", () => growAll(), true);


function viewProjects() {
  const cards = S.projects.map((p) =>
    '<div class="card proj" data-act="open" data-id="' + esc(p.id) + '">' + '<button class="pdel" data-act="projTrash" data-id="' + esc(p.id) + '" title="프로젝트 삭제 (휴지통으로)" aria-label="프로젝트 삭제"><svg class="ico" viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button>' + '<div class="thumb">' + (p.thumb ? '<img src="' + esc(p.thumb) + '" alt="">' : "") + '</div><div class="body"><div class="name">' + esc(p.name) + "</div>" +
    '<span class="tag">' + esc(p.genre || "장르 없음") + "</span>" + (p.styles || []).map((s) => '<span class="tag">' + esc(s) + "</span>").join("") + '<span class="tag on">' + esc(p.status || "") + "</span></div></div>").join("");
  return '<div class="row spread"><div><h1>프로젝트</h1><p class="sub">프로젝트를 열면 대시보드가 지금 단계와 다음에 할 일을 알려 줍니다. 대본·큐시트 같은 작업 자료는 자료·제작 리스트에 넣습니다.</p></div><button class="btn primary" data-act="newProject">새 프로덕션</button></div>' +
    (cards ? '<div class="grid">' + cards + "</div>" : '<div class="card muted">아직 프로젝트가 없습니다. 오른쪽 위의 "새 프로젝트"로 시작하세요.</div>');
}

const field = (label, path, type, extra) => '<label class="f"><span>' + label + "</span>" +
  (type === "area" ? '<textarea data-bind="' + path + '" ' + (extra || "") + ">" + esc(getPath(S.cur, path)) + "</textarea>"
    : '<input type="' + (type || "text") + '" data-bind="' + path + '" value="' + esc(getPath(S.cur, path)) + '" ' + (extra || "") + ">") + "</label>";

const TAB_TITLE = { setup: "직접 고치기", pick: "03 고르기", dash: "팀 현황", direct: "디렉팅", plan: "작업 설명 · 산출물 목록", brief: "작업 설명", bible: "스타일 방향", scenes: "01 스토리보드", queue: "02 생성", videos: "04 영상", cands: "후보", acuts: "채택 컷", concept: "시안", board: "콘티 문서 (PPT)", video: "모션 · 영상", stage3d: "3D 무대", cad: "3D 무대", plan2: "기획 스튜디오", edit: "포스트 프로덕션" };
const TAB_SUB = {
  dash: "네 친구가 순서대로 일을 맡아요. 지금 누구 차례인지, 다음에 뭘 하면 되는지 여기서 보면 됩니다.",
  setup: "작업 설명과 스타일 방향은 오른쪽 채팅에서 정해요. 자료를 넣고 말하면 카드로 정리돼요.",
  pick: "만들어진 그림을 보고 고릅니다. 좋음은 다음 생성과 내 스타일에 반영되고, 하트를 누른 채택 컷은 한곳에 모이고, 원본은 영상으로 넘어갈 때 받아요.",
  direct: "진행 중에 프로젝트 방향을 바꿉니다. 적어 둔 디렉션은 모든 기획에 먼저 반영되고, 스타일 가이드·컷 프롬프트 수정안을 받아 고른 것만 적용합니다.",
  plan: "대본·큐시트·기획안을 넣으면 만들어야 할 것과 내용을 정리합니다.",
  brief: "작업의 의도, 필수 요소, 피할 것, 원본 아트워크와 레퍼런스.",
  bible: "모든 컷을 하나의 아트워크로 묶는 규칙. 고정하면 모든 생성에 자동으로 적용됩니다.",
  videos: "채택 컷으로 만든 영상을 장면별로 모아 봐요. 영상 만들기 · 다시 만들기 · 채택도 여기서 해요.",
  scenes: "만들 컷 목록입니다. 컷을 누르면 오른쪽에서 프롬프트를 보고, 결과에 피드백해서 다시 만들 수 있어요.",
  queue: "장면마다 만든 영상과 채택 이미지를 한눈에 봅니다. AI 연결·기본 모델은 설정에서 한 번만 정하면 돼요.",
  cands: "생성된 후보입니다. 좋음을 누르면 다음 라운드에 반영되고, 채택 컷으로 확정하면 2K로 받습니다.",
  acuts: "확정한 채택 컷. Flow 하트 + 2K 원본과 화면 비율 버전이 01_concept에 저장됩니다.",
  concept: "시안 방향을 정리하고 확정합니다.", board: "확정한 시안으로 컷을 구성합니다.", video: "컷을 영상으로 만듭니다.", stage3d: "① 무대 만들기(도면·러프 이미지 / 직접 모델링 / 3D 파일) → ② 모델 다듬기 → ③ 맵핑·조명 — 어느 방식이든 같은 3D 모델로 이어져요.",
};
function viewProject() {
  const pages = { setup: () => { if (GEN.sec || S.setupStay) { S.setupStay = true; return tabSetup(); } S.tab = "home"; if (window.CH) { CH.open = true; CH.tab = "work"; } return tabHome(); }, pick: () => tabPick(), direct: () => tabDirect(), dash: tabDash, plan: tabPlan, bible: tabBible, scenes: tabScenes, queue: tabQueue, videos: () => tabVideos(), cands: tabCands, acuts: tabAcuts, concept: tabConcept, board: tabBoard, video: tabVideo, stage3d: () => tabStage3d(), deliver: tabDeliver };
  pages.home = () => tabHome();
  { const sc = pages.scenes; pages.scenes = () => { const r = window.readSummary ? readSummary() : ""; return (r ? '<details class="rsfold"><summary>자료 확인 · 작업 방향 다시 보기</summary>' + r + "</details>" : "") + sc(); }; }
  if (window.tabCad) pages.cad = () => tabCad();
  if (window.tabPlan2) pages.plan2 = () => tabPlan2();
  if (window.tabEdit) pages.edit = () => tabEdit();
  // 예전 화면(후보·채택 컷)은 지금의 '고르기' 화면으로 — 메뉴에 없는 옛 화면으로 넘어가지 않게
  if (S.tab === "cands" || S.tab === "acuts") { GEN.pickSub = S.tab; S.tab = "pick"; }
  if (!pages[S.tab]) S.tab = "home";
  if (S.tab === "home") return tabHome();
  if (S.tab === "cad" && window.tabCad) return tabCad();
  if (S.tab === "plan2" && window.tabPlan2) return tabPlan2();
  const head = '<header class="phead"><div><div class="crumb">' + esc(S.cur.project.name) + ' <button class="pjset" data-act="projectSettings" title="프로젝트 이름·화면·길이·마감·작업 설명 바꾸기" aria-label="프로젝트 설정">' + ico("gear") + "설정</button></div><h1>" + (window.modeTitle ? modeTitle(S.tab) : TAB_TITLE[S.tab]) + "</h1>" + (TAB_SUB[S.tab] ? '<p class="sub">' + TAB_SUB[S.tab] + "</p>" : "") + "</div>" +
    '<div class="row">' + (S.tab === "pick" && window.simpleActions ? simpleActions("pick") : typeof pageActions === "function" ? pageActions(S.tab) : "") + (S.cur.project && S.cur.project.folder ? '<button class="btn ghost" data-act="openFolder" title="' + esc(S.cur.project.folder) + '">' + ico("folder") + "폴더</button>" : '<button class="btn ghost" data-act="pfSet" title="이 프로젝트의 작업 폴더를 연결해요">' + ico("folder") + "폴더 연결</button>") + "</div></header>";
  return head + (window.adBanner ? adBanner() : "") + (window.suggestBar ? suggestBar() : "") + pages[S.tab]() + (window.modeNextBar ? modeNextBar() : "");
}

function toolSelect(path, kind) {
  const cur = getPath(S.cur, path) || "";
  return '<select data-bind="' + path + '"><option value="">매번 묻기</option>' + S.tools.filter((t) => t.supports[kind]).map((t) => '<option value="' + t.id + '"' + (cur === t.id ? " selected" : "") + ">" + esc(t.label) + "</option>").join("") + "</select>";
}

// 해상도: A컷을 Flow에서 받을 크기. Flow는 2K(무료)·4K(유료)까지 — 못 받을 때 어떻게 할지 고른다
// 가로 × 세로 숫자만 받는 입력 (텍스트로 "13680x540"을 치지 않게) — 숫자 외 글자는 바로 지운다
function sizeInput(id, val, opts) {
  const m = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(val || "")) || [];
  const n = (k, v, ph) => '<input class="whn" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="5" id="' + id + k + '" value="' + (v || "") + '" placeholder="' + ph + '" aria-label="' + (k === "W" ? "가로" : "세로") + ' 픽셀">';
  return '<span class="whin" data-wh="' + id + '"' + (opts && opts.bind ? ' data-whbind="' + opts.bind + '"' : "") + ">" + n("W", m[1], "0000") + '<i>×</i>' + n("H", m[2], "0000") + '<em>px</em></span>';
}
window.sizeInput = sizeInput;
const whVal = (id) => { const w = ($("#" + id + "W") || {}).value, h = ($("#" + id + "H") || {}).value; return Number(w) > 0 && Number(h) > 0 ? Math.round(Number(w)) + "x" + Math.round(Number(h)) : ""; };
window.whVal = whVal;
document.addEventListener("input", (e) => {
  const t = e.target; if (!t || !t.classList || !t.classList.contains("whn")) return;
  const clean = t.value.replace(/[^0-9]/g, "").slice(0, 5); if (clean !== t.value) t.value = clean;
  // x·× 를 치면 세로 칸으로 넘어가게 (붙여넣은 "13680x540"도 나눠 넣기)
});
document.addEventListener("paste", (e) => {
  const t = e.target; if (!t || !t.classList || !t.classList.contains("whn")) return;
  const txt = (e.clipboardData && e.clipboardData.getData("text")) || "", m = /(\d{2,5})\s*[x×*,\s]\s*(\d{2,5})/.exec(txt);
  if (m) { e.preventDefault(); const box = t.closest(".whin"), ws = box.querySelectorAll(".whn"); ws[0].value = m[1]; ws[1].value = m[2]; ws[1].dispatchEvent(new Event("change", { bubbles: true })); }
});
document.addEventListener("keydown", (e) => {
  const t = e.target; if (!t || !t.classList || !t.classList.contains("whn")) return;
  if (/^[xX×*]$/.test(e.key) || (e.key === "Tab" && !e.shiftKey && t.id.endsWith("W"))) { const h = t.closest(".whin").querySelectorAll(".whn")[1]; if (h && h !== t) { e.preventDefault(); h.focus(); h.select(); } }
});
// 프로젝트 화면 규격(출력 해상도) 저장
document.addEventListener("change", async (e) => {
  const t = e.target; if (!t || !t.classList || !t.classList.contains("whn")) return;
  const box = t.closest(".whin"); if (!box || box.dataset.whbind !== "project.screen" || !S.cur) return;
  const v = whVal(box.dataset.wh); if (!v) return;
  S.cur.project.screen = v; try { await saveProject(); toast("화면 규격 " + v.replace("x", " × ") + "로 저장했어요."); } catch {}
});
const SCREEN_PRESETS = [["1920x1080", "FHD"], ["3840x2160", "4K"], ["1080x1920", "세로"], ["13680x540", "LED 와이드"], ["7680x1080", "LED 7680"]];
function screenRow(p) {
  return '<label class="f"><span>화면 규격 (출력 해상도)</span><div class="whrow">' + sizeInput("prjScr", p.screen, { bind: "project.screen" }) +
    SCREEN_PRESETS.map(([v, l]) => '<button class="chip' + (p.screen === v ? " on" : "") + '" data-act="setScreen" data-v="' + v + '">' + l + "</button>").join("") + "</div></label>";
}
window.screenRow = screenRow;
function resRow(p) {
  const r = p.resolution || "2K";
  const sel = (path, opts, val) => '<select data-bind="' + path + '">' + opts.map(([v, l]) => '<option value="' + v + '"' + (val === v ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select>";
  const fb = r === "4K" ? '<label class="f"><span>4K로 못 받을 때 (유료 요금제 필요)</span>' + sel("project.resFallback", [["2K", "2K로 받고 알려 주기"], ["stop", "멈추고 물어보기"]], p.resFallback || "2K") + "</label>"
    : r === "8K" ? '<label class="f"><span>8K (Flow는 4K까지만 받아요)</span>' + sel("project.resFallback", [["4K", "4K로 받기"], ["up", "4K로 받고 8K로 확대 (단순 확대 · 디테일은 늘지 않음)"], ["stop", "멈추고 물어보기"]], p.resFallback || "4K") + "</label>"
    : '<p class="muted small resnote">Flow에서 바로 2K로 받아요.</p>';
  return '<div class="cols"><label class="f"><span>해상도 (A컷 받는 크기)</span>' + sel("project.resolution", [["2K", "2K"], ["4K", "4K"], ["8K", "8K"]], r).replace("<select ", '<select data-rerender="1" ') + "</label>" + fb + "</div>";
}

function tabConcept() {
  const cards = S.cur.concepts.map((c, i) =>
    '<div class="card concept' + (c.selected ? " sel" : "") + '">' +
    '<div class="shot" data-drop="conceptImg:' + c.id + '" data-act="openImage" data-path="' + esc(c.image ? c.image.path : "") + '">' + (c.image ? '<img src="' + esc(c.image.url) + '" alt="">' : "이미지 없음 · 파일을 끌어다 놓거나 생성하세요") + "</div>" +
    field("제목", "concepts." + i + ".title") + field("프롬프트 (영어)", "concepts." + i + ".prompt", "area", 'rows="5"') +
    (c.note ? '<div class="muted">' + esc(c.note) + "</div>" : "") +
    '<div class="row spread"><div class="row"><button class="btn small primary" data-act="genConcept" data-id="' + c.id + '">생성</button>' +
    '<button class="btn small" data-act="pickConcept" data-id="' + c.id + '">파일 넣기</button><button class="btn small danger" data-act="delConcept" data-id="' + c.id + '">삭제</button></div>' +
    '<button class="btn small' + (c.selected ? " primary" : "") + '" data-act="selConcept" data-id="' + c.id + '"' + (c.image ? "" : " disabled") + ">" + (c.selected ? "확정됨" : "이 시안으로 확정") + "</button></div>" +
    (c.tool ? '<div class="muted">도구: ' + esc(c.tool) + "</div>" : "") + "</div>").join("");
  const arts = S.cur.artworks.length
    ? '<div class="card row spread"><span class="muted">원본 아트워크 ' + S.cur.artworks.length + '개가 있습니다. "시안 방향 제안받기"는 아트워크를 보고 방향을 짭니다. 아트워크를 그대로 키비주얼로 쓰려면 시안으로 추가하세요.</span><div class="row">' +
      S.cur.artworks.map((a) => '<button class="btn small" data-act="artToConcept" data-name="' + esc(a.name) + '">' + esc(a.name) + " → 시안</button>").join("") + "</div></div>"
    : "";
  return arts + '<div class="row spread"><p class="sub">시안 방향을 정하고 이미지를 만든 뒤, 하나를 확정하면 스토리보드의 모든 컷이 그 톤을 따릅니다.</p>' +
    '<div class="row"><button class="btn" data-act="suggestConcepts">시안 방향 제안받기</button><button class="btn" data-act="addConcept">빈 시안 추가</button><button class="btn primary" data-act="genAllConcepts">이미지 없는 시안 모두 생성</button></div></div>' +
    (cards ? '<div class="concepts">' + cards + "</div>" : '<div class="card muted">시안이 없습니다. "시안 방향 제안받기"를 누르면 브리프와 프리셋을 바탕으로 방향과 프롬프트를 작성합니다. 이 단계에서는 이미지가 생성되지 않습니다.</div>');
}

function sectionTabs() {
  const secs = S.cur.board.sections;
  return '<div class="row">' + secs.map((s, i) => '<button class="chip' + (i === S.sec ? " on" : "") + '" data-act="sec" data-i="' + i + '">' + esc(s.heading || "섹션 " + (i + 1)) + "</button>").join("") +
    '<button class="chip" data-act="addSec">+ 섹션 추가</button></div>';
}

function tabBoard() {
  const b = S.cur.board, base = "board.sections." + S.sec, sec = b.sections[S.sec];
  const tpl = '<select data-bind="board.template">' + S.presets.templates.map((t) => "<option" + (b.template === t ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select>";
  const total = sec.cuts.reduce((a, c) => a + (Number(c.seconds) || 0), 0);
  const cuts = sec.cuts.map((c, i) => {
    const p = base + ".cuts." + i;
    return '<div class="card cut"><div><div class="num"><span>컷 ' + (i + 1) + '</span><span>' + (c.imageTool ? esc(c.imageTool) : "") + "</span></div>" +
      '<div class="shot" data-drop="cutImg:' + c.id + '" data-act="openImage" data-path="' + esc(c.imageInfo ? c.imageInfo.path : "") + '">' + (c.imageInfo ? '<img src="' + esc(c.imageInfo.url) + '" alt="">' : "이미지 없음 · 끌어다 놓기") + "</div>" +
      '<div class="row"><button class="btn small primary" data-act="genCut" data-id="' + c.id + '">생성</button><button class="btn small" data-act="pickCut" data-id="' + c.id + '">파일 넣기</button>' +
      (S.cur.artworks.length ? '<button class="btn small" data-act="cropCut" data-id="' + c.id + '">아트워크에서 잘라오기</button>' : "") +
      '<button class="btn small" data-act="moveCut" data-i="' + i + '" data-d="-1"' + (i === 0 ? " disabled" : "") + '>▲</button><button class="btn small" data-act="moveCut" data-i="' + i + '" data-d="1"' + (i === sec.cuts.length - 1 ? " disabled" : "") + '>▼</button>' +
      '<button class="btn small danger" data-act="delCut" data-i="' + i + '">삭제</button></div></div>' +
      '<div><div class="cols">' + field("컷 제목", p + ".title") + field("길이 (초)", p + ".seconds", "number", 'min="1"') + "</div>" +
      '<div class="cols">' + field("컷 설명", p + ".description", "area") + field("카메라·움직임", p + ".camera", "area") + "</div>" +
      field("이미지 프롬프트 (영어)", p + ".prompt", "area", 'rows="3"') +
      (c.artRegion ? '<div class="muted">아트워크 구간: ' + esc(c.artRegion.artwork) + " · " + Math.round(c.artRegion.from * 100) + "–" + Math.round(c.artRegion.to * 100) + "%</div>" : "") + "</div></div>";
  }).join("");
  return '<div class="card"><div class="cols">' + field("문서 제목", "board.title") + field("영문 제목", "board.subtitle") + field("행사명", "board.event") + field("날짜", "board.date") +
    '<label class="f"><span>PPT 양식</span>' + (S.presets.templates.length ? tpl : '<span class="muted">양식 없음</span>') + "</label></div>" +
    '<div class="row spread"><span class="muted">PPT는 팀 양식 파일에 글과 이미지만 채워 넣습니다. PowerPoint가 설치되어 있어야 합니다.</span><button class="btn primary" data-act="exportPpt">스토리보드 PPT 내보내기</button></div></div>' +
    "<h2>섹션</h2>" + sectionTabs() +
    '<div class="card" style-slot><div class="cols">' + field("머리글 (예: 1일차 [목포의 찬가])", base + ".heading") + field("프로그램명", base + ".program") + "</div>" + field("설명", base + ".description", "area") + "</div>" +
    '<div class="row spread"><h2>컷 ' + sec.cuts.length + "개 · 합계 " + total + "초 (목표 " + esc(S.cur.project.seconds) + '초)</h2><div class="row">' + (S.cur.artworks.length ? '<button class="btn" data-act="splitArt">아트워크 나눠서 컷 만들기</button>' : "") + '<button class="btn" data-act="suggestCuts">컷 구성 제안받기</button><button class="btn" data-act="addCut">빈 컷 추가</button><button class="btn primary" data-act="genAllCuts">이미지 없는 컷 모두 생성</button></div></div>' +
    (cuts || '<div class="card muted">컷이 없습니다. "컷 구성 제안받기"를 누르면 브리프, 장르 프리셋, 원본 아트워크, 확정 시안을 바탕으로 컷 목록과 프롬프트를 작성합니다. 원본 아트워크가 있으면 "아트워크 나눠서 컷 만들기"로 생성 없이 바로 컷을 채울 수도 있습니다. 이 단계에서는 이미지가 생성되지 않습니다.</div>');
}

function tabVideo() {
  const base = "board.sections." + S.sec, sec = S.cur.board.sections[S.sec];
  const rows = sec.cuts.map((c, i) => {
    const p = base + ".cuts." + i;
    return '<div class="card cut"><div><div class="num"><span>컷 ' + (i + 1) + " · " + esc(c.title || "") + "</span><span>" + (c.videoTool ? esc(c.videoTool) : "") + "</span></div>" +
      (c.videoInfo ? '<video class="shot" controls preload="metadata" src="' + esc(c.videoInfo.url) + '"></video>'
        : '<div class="shot" data-drop="cutVid:' + c.id + '">' + (c.imageInfo ? '<img src="' + esc(c.imageInfo.url) + '" alt="">' : "컷 이미지 없음") + "</div>") +
      '<div class="row"><button class="btn small primary" data-act="genVideo" data-id="' + c.id + '"' + (c.imageInfo ? "" : " disabled") + '>영상 생성</button><button class="btn small" data-act="pickVideo" data-id="' + c.id + '">파일 넣기</button></div></div>' +
      "<div>" + field("영상 프롬프트 (영어, 카메라와 움직임)", p + ".videoPrompt", "area", 'rows="4"') + '<div class="cols">' + field("길이 (초)", p + ".seconds", "number", 'min="3" max="15"') + "</div>" +
      '<div class="muted">카메라 메모: ' + esc(c.camera || "없음") + "</div></div></div>";
  }).join("");
  return '<div class="note">컷 이미지를 시작 컷으로 삼아 컷별 영상 클립을 만듭니다. 결과는 사전 시각화(프리비즈) 수준이며, 클립을 하나로 이어 붙이는 기능은 아직 없습니다. 클립은 프로젝트의 03_video 폴더에 저장됩니다.</div>' +
    sectionTabs() + '<div class="row spread"><h2>컷 영상</h2><button class="btn primary" data-act="genAllVideos">영상 없는 컷 모두 생성</button></div>' +
    (rows || '<div class="card muted">스토리보드에 컷이 없습니다.</div>');
}

function viewSettings() {
  const s = S.settings;
  const toolOpt = (cur, kind) => '<option value="ask"' + (cur === "ask" ? " selected" : "") + ">매번 묻기</option>" + S.tools.filter((t) => t.supports[kind]).map((t) => '<option value="' + t.id + '"' + (cur === t.id ? " selected" : "") + ">" + esc(t.label) + "</option>").join("");
  // 설정을 탭으로 나눈다 — 한 화면에 다 몰려 있어 눈에 안 들어오던 것을 정리
  const T = S.setTab || "ai";
  const tabs = [["ai", "AI 연결"], ["look", "화면"], ["team", "팀 · 공유"], ["storage", "저장 공간"], ["plug", "작업 분야 · 기능"], ["folder", "작업 폴더"]];
  const head = "<h1>설정</h1>" + '<div class="settabs">' + tabs.map(([k, l]) => '<button class="' + (T === k ? "on" : "") + '" data-act="setTab" data-t="' + k + '">' + l + "</button>").join("") + "</div>";
  if (T === "look") return head + (window.zoomSettingsHtml ? zoomSettingsHtml() : "") + (window.glassSettingsHtml ? glassSettingsHtml() : "") + (window.themeSettingsHtml ? themeSettingsHtml() : "") + '<div class="setquick"><button class="card setq" data-nav="start">' + ico("pulse") + '<div><b>시작 준비</b><span>Flow·Claude 연결, 팀, 작업 폴더 점검</span></div></button>' +
    '<button class="card setq" data-nav="taste">' + ico("heart") + '<div><b>내 스타일</b><span>좋아한 그림으로 배운 취향</span></div></button></div>';
  if (T === "team") return head + (window.teamSettingsHtml ? teamSettingsHtml() : "") + (window.collabSettingsHtml ? collabSettingsHtml() : "") + (window.shareSettingsHtml ? shareSettingsHtml() : "");
  if (T === "plug") return head + "<!--plugins-->";
  if (T === "storage") return head + (window.storageSettingsHtml ? storageSettingsHtml() : "");
  if (T === "folder") {
    if (S.inboxDir == null) { S.inboxDir = ""; call("drop:inboxDir").then((d) => { S.inboxDir = d || ""; render(); }).catch(() => {}); }
    return head + '<h2>작업 폴더</h2><div class="card row spread"><span>' + esc(s.workspace) + '</span><button class="btn" data-act="chooseWorkspace">변경</button></div>' +
      '<h2>받은 파일 폴더</h2><p class="muted">팀원이 상자·채팅으로 보낸 파일이 모두 이 폴더 한 곳에 저장돼요. 같은 이름이 있으면 뒤에 번호를 붙여요.</p>' +
      '<div class="card row spread"><span>' + esc(S.inboxDir || "…") + '</span><div class="row"><button class="btn ghost" data-act="inboxOpen">열기</button><button class="btn" data-act="inboxPick">변경</button></div></div>';
  }
  return head +
    (typeof aiDefaultsHtml === "function" ? aiDefaultsHtml() : "") +
    '<h2>기획 · 글 AI</h2><div class="card cols">' +
    '<label class="f"><span>글 작성 (시안 방향, 컷 구성, 프롬프트)</span><select data-set="textTool"><option value="auto"' + (s.textTool === "auto" ? " selected" : "") + ">자동 (Claude Code 우선 · API 요금 없음)</option>" +
    S.tools.filter((t) => t.supports.text).map((t) => '<option value="' + t.id + '"' + (s.textTool === t.id ? " selected" : "") + ">" + esc(t.label) + "</option>").join("") + "</select></label>" +
    '<label class="f"><span>ChatGPT 모델 (기획·글·GPT 이미지)</span><select data-set="gptModel">' + [["", "계정 기본 모델"], ["gpt-6-astra", "GPT-6 Astra"], ["gpt-5.6-sol", "GPT-5.6 Sol"], ["gpt-5.5", "GPT-5.5"]].concat(s.gptModel && !["", "gpt-6-astra", "gpt-5.6-sol", "gpt-5.5"].includes(s.gptModel) ? [[s.gptModel, s.gptModel]] : []).map(([v, l]) => '<option value="' + v + '"' + ((s.gptModel || "") === v ? " selected" : "") + ">" + l + "</option>").join("") + "</select></label></div>" +
    '<p class="muted small">Astra는 ChatGPT 요금제에 따라 쓸 수 없을 수 있어요. 쓸 수 없으면 자동으로 기본 모델로 다시 합니다.</p>' +
    '<p class="muted">어떤 값을 골라도 생성 직전에 도구와 개수를 확인하는 창이 항상 뜹니다.</p>' +
    '<div class="setsave"><span class="muted">고른 값은 바로 저장되지만, 확실히 하려면 눌러 주세요.</span><button class="btn primary" data-act="saveAiSettings">' + ico("check") + "저장</button></div>";
}

// ---------- actions ----------
const newId = () => Math.random().toString(36).slice(2, 8);
const curSec = () => S.cur.board.sections[S.sec];
const allCuts = () => S.cur.board.sections.flatMap((s) => s.cuts);

// What the writer AI looks at: artworks first, then the approved concept and a few references
async function writerLook(withConcept) {
  const e = await call("look:entries", { id: S.cur.id, withConcept });
  const look = await IMGT.forWriter(e.entries, 10);
  look.artworks = e.artworks;
  return look;
}
// checked references -> shrunk (and for wide artworks, cropped to the cut) -> uploaded paths
async function prepareRefs(refs, region) {
  const out = [];
  for (const r of refs || []) {
    const reg = region && r.group === "원본 아트워크" && region.artwork === r.name ? region : null;
    out.push(await upload(await IMGT.forTool(r.url, reg), "ref.png"));
  }
  return out;
}

async function generateImages(kind, targets) {
  // targets: [{id, title, prompt}]
  const missing = targets.filter((t) => !t.prompt || !t.prompt.trim());
  if (missing.length) return toast("프롬프트가 비어 있는 항목이 있습니다: " + missing.map((t) => t.title || "제목 없음").join(", "), true);
  if (!targets.length) return toast("생성할 항목이 없습니다.");
  await (kind === "concept" ? saveConcepts() : saveBoard());
  const ok = await confirmGenerate("image", targets.map((t) => ({ title: t.title || "제목 없음", prompt: t.prompt })), kind);
  if (!ok) return;
  let done = 0;
  await busy("이미지 생성 준비 중입니다.", async () => {
    for (const t of targets) {
      try {
        const refs = await prepareRefs(ok.refs, kind === "cut" ? t.artRegion : null);
        await call("gen:image", { id: S.cur.id, kind, targetId: t.id, tool: ok.tool, prompt: t.prompt, refs, approved: true });
        done++;
      } catch { break; } // the error is already shown; stop so a failing tool does not keep charging
    }
  });
  toast(done + "개 생성 완료" + (done < targets.length ? " (" + (targets.length - done) + "개는 중단됨)" : ""), done < targets.length);
  await reloadProject();
}

async function generateVideos(cuts) {
  if (!cuts.length) return toast("생성할 컷이 없습니다.");
  await saveBoard();
  const ok = await confirmGenerate("video", cuts.map((c) => ({ title: (c.title || "컷") + " · " + (c.seconds || 5) + "초", prompt: c.videoPrompt || "" })), "");
  if (!ok) return;
  const tool = ok.tool;
  let done = 0;
  await busy("영상 생성 준비 중입니다.", async () => {
    for (const c of cuts) {
      try {
        await call("gen:video", { id: S.cur.id, cutId: c.id, tool, prompt: c.videoPrompt || "", seconds: Number(c.seconds) || 5, approved: true });
        done++;
      } catch { break; }
    }
  });
  toast(done + "개 생성 완료" + (done < cuts.length ? " (" + (cuts.length - done) + "개는 중단됨)" : ""), done < cuts.length);
  await reloadProject();
}

// 프로젝트 설정: 만들 때와 그 뒤에 언제든 — 이름·장르·화면·길이·마감·작업 설명을 같은 창에서 바꾼다
const PJ_FIELDS = [["intent", "기획 의도", "어떤 장면·분위기를 만들지"], ["purpose", "목적·쓰임", "어디에 어떻게 쓰일지 (행사 오프닝, LED 배경 등)"], ["must", "꼭 넣을 것", "반드시 들어가야 할 요소"], ["avoid", "피할 것", "넣지 말아야 할 것"]];
function projectDialog(p, isNew, pidIn) {
  p = p || {};
  const m = dialogBox('<h3>' + (isNew ? "새 프로덕션" : "프로젝트 설정") + '</h3><div class="pjd">' +
    '<label class="f"><span>프로젝트 이름</span><input type="text" id="pjName" value="' + esc(p.name || "") + '" placeholder="예: 목포 문화유산 야행"></label>' +
    '<div class="pjd2"><label class="f"><span>장르</span><select id="pjGenre"><option value="">선택 안 함</option>' + (S.presets.genres || []).map((g) => "<option" + (g.name === p.genre ? " selected" : "") + ">" + esc(g.name) + "</option>").join("") + "</select></label>" +
    '<label class="f"><span>행사·클라이언트</span><input type="text" id="pjClient" value="' + esc(p.client || "") + '" placeholder="예: 전남광주 관광국"></label></div>' +
    '<label class="f"><span>화면 규격 (출력 해상도)</span><div class="whrow">' + sizeInput("pjScr", p.screen) + SCREEN_PRESETS.map(([v, l]) => '<button class="chip" data-pjscr="' + v + '">' + l + "</button>").join("") + "</div></label>" +
    '<div class="pjd3"><label class="f"><span>비율</span><input type="text" id="pjRatio" value="' + esc(p.ratio || "16:9") + '" placeholder="16:9"></label>' +
    '<label class="f"><span>길이 (초)</span><input type="text" inputmode="numeric" id="pjSec" value="' + esc(p.seconds || "") + '" placeholder="30"></label>' +
    '<label class="f"><span>마감</span><input type="date" id="pjDue" value="' + esc(/^\d{4}-\d{2}-\d{2}$/.test(p.due || "") ? p.due : "") + '"></label></div>' +
    PJ_FIELDS.map(([k, l, ph]) => '<label class="f"><span>' + l + '</span><textarea id="pj_' + k + '" rows="2" placeholder="' + esc(ph) + '">' + esc(p[k] || "") + "</textarea></label>").join("") +
'</div><div class="row end"><button class="btn" id="pjNo">취소</button><button class="btn primary" id="pjYes">' + (isNew ? "만들기" : "저장") + "</button></div>");
  m.querySelectorAll("[data-pjscr]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); const [w, h] = b.dataset.pjscr.split("x"); $("#pjScrW", m).value = w; $("#pjScrH", m).value = h; const g = (a, c) => { while (c) { a = a % c; [a, c] = [c, a]; } return a; }; const d = g(+w, +h); $("#pjRatio", m).value = (w / d) + ":" + (h / d); }));
  $("#pjNo", m).onclick = closeDialog;
  $("#pjYes", m).onclick = async () => {
    const name = $("#pjName", m).value.trim();
    if (!name) return toast("프로젝트 이름을 입력하세요.", true);
    const v = { name, genre: $("#pjGenre", m).value, client: $("#pjClient", m).value.trim(), screen: whVal("pjScr") || p.screen || "", ratio: $("#pjRatio", m).value.trim() || "16:9", seconds: Number(String($("#pjSec", m).value).replace(/[^\d.]/g, "")) || p.seconds || 30, due: $("#pjDue", m).value || p.due || "" };
    for (const [k] of PJ_FIELDS) v[k] = $("#pj_" + k, m).value.trim();
    try {
      if (isNew) {
        const id = await call("project:create", { data: Object.assign({ styles: [] }, v) });
        closeDialog(); S.projects = await call("projects:list"); S.tab = "home"; await openProject(id);
      } else {
        const pid = pidIn || S.cur.id;
        const d = await call("project:read", { id: pid }); const pj = Object.assign(d.project || d, v);
        await call("project:save", { id: pid, project: pj }); if (S.cur && S.cur.id === pid) S.cur.project = pj; S.projects = await call("projects:list").catch(() => S.projects);
        closeDialog(); toast("프로젝트 설정을 저장했어요."); render();
      }
    } catch (e) { toast(e.message || String(e), true); }
  };
  $("#pjName", m).focus();
}
function newProjectDialog() { projectDialog({ ratio: "16:9", seconds: 30 }, true); }
// ---------- artwork tools (local, nothing is generated) ----------
const ratioOf = (r) => { const m = String(r || "16:9").split(":").map(Number); return m[0] > 0 && m[1] > 0 ? m[0] / m[1] : 16 / 9; };
const loadImg = (url) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("이미지를 불러오지 못했습니다")); i.src = url; });

function cropDialog(cut) {
  const arts = S.cur.artworks;
  let art = (cut.artRegion && arts.find((a) => a.name === cut.artRegion.artwork)) || arts[0];
  const ratio = ratioOf(S.cur.project.ratio);
  const m = dialogBox("<h3>" + esc(cut.title || "컷") + " · 아트워크에서 잘라오기</h3>" +
    '<div class="row"><label class="f grow"><span>아트워크</span><select id="cArt">' + arts.map((a) => "<option" + (a === art ? " selected" : "") + ">" + esc(a.name) + "</option>").join("") + "</select></label>" +
    '<label class="chk"><input type="checkbox" id="cLock" checked> 화면 비율 ' + esc(S.cur.project.ratio || "16:9") + " 고정</label></div>" +
    '<div class="cropwrap"><div class="cropstage" id="cStage"><img id="cImg" alt="" draggable="false"><div class="shade"></div><div class="shade"></div><div class="shade"></div><div class="shade"></div><div class="cropbox" id="cBox"><div class="handle" id="cHandle"></div></div></div></div>' +
    '<div class="row spread"><span class="muted" id="cInfo"></span><span class="muted">상자를 끌어 옮기고, 오른쪽 아래 모서리로 크기를 바꿉니다.</span></div>' +
    '<div class="row end"><button class="btn" id="cNo">취소</button><button class="btn primary" id="cYes">이 부분을 컷 이미지로</button></div>', "wide");
  const img = $("#cImg", m), stage = $("#cStage", m), box = $("#cBox", m), info = $("#cInfo", m);
  let W = 0, H = 0, k = 1, r = { x: 0, y: 0, width: 0, height: 0 };
  const lock = () => $("#cLock", m).checked;
  // largest box of the project ratio with width <= w, centred on cx/cy, kept inside the image
  const fitRatio = (cx, cy, w) => {
    w = Math.min(w, W, H * ratio); const h = w / ratio;
    return { x: Math.max(0, Math.min(W - w, cx - w / 2)), y: Math.max(0, Math.min(H - h, cy - h / 2)), width: w, height: h };
  };
  const draw = () => {
    Object.assign(box.style, { left: r.x * k + "px", top: r.y * k + "px", width: r.width * k + "px", height: r.height * k + "px" });
    // dim everything outside the box: top, bottom, left, right strips
    const [t, bt, l, rt] = stage.querySelectorAll(".shade");
    const px = (v) => v * k + "px";
    Object.assign(t.style, { left: 0, top: 0, width: px(W), height: px(r.y) });
    Object.assign(bt.style, { left: 0, top: px(r.y + r.height), width: px(W), height: px(H - r.y - r.height) });
    Object.assign(l.style, { left: 0, top: px(r.y), width: px(r.x), height: px(r.height) });
    Object.assign(rt.style, { left: px(r.x + r.width), top: px(r.y), width: px(W - r.x - r.width), height: px(r.height) });
    const low = r.width < 1280 ? " · 영상용으로는 해상도가 낮습니다 (가로 1280 미만)" : "";
    info.textContent = "원본 " + W + "×" + H + " px · 선택 " + Math.round(r.width) + "×" + Math.round(r.height) + " px" + low;
  };
  const load = async () => {
    const i = await loadImg(art.url);
    W = i.naturalWidth; H = i.naturalHeight;
    img.src = art.url;
    // wide artworks scroll sideways at a readable height; others fit the dialog
    k = W / H > 3 ? Math.min(1, 320 / H) : Math.min(1, 900 / W, 460 / H);
    stage.style.width = W * k + "px"; stage.style.height = H * k + "px";
    const reg = cut.artRegion && cut.artRegion.artwork === art.name ? cut.artRegion : null;
    if (reg && reg.rect) r = Object.assign({}, reg.rect);
    else if (reg) r = fitRatio(((reg.from + reg.to) / 2) * W, H / 2, (reg.to - reg.from) * W);
    else r = fitRatio(W / 2, H / 2, W);
    draw();
    stage.parentElement.scrollLeft = r.x * k - 40;
  };
  let drag = null;
  box.onmousedown = (e) => { e.preventDefault(); drag = { mode: e.target.id === "cHandle" ? "size" : "move", sx: e.clientX, sy: e.clientY, r0: Object.assign({}, r) }; };
  const onMove = (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / k, dy = (e.clientY - drag.sy) / k, r0 = drag.r0;
    if (drag.mode === "move") {
      r.x = Math.max(0, Math.min(W - r.width, r0.x + dx)); r.y = Math.max(0, Math.min(H - r.height, r0.y + dy));
    } else if (lock()) {
      const w = Math.min(Math.max(32, r0.width + dx), W - r0.x, (H - r0.y) * ratio);
      r.width = w; r.height = w / ratio;
    } else {
      r.width = Math.max(32, Math.min(W - r0.x, r0.width + dx)); r.height = Math.max(32, Math.min(H - r0.y, r0.height + dy));
    }
    draw();
  };
  const onUp = () => { drag = null; };
  window.addEventListener("mousemove", onMove); window.addEventListener("mouseup", onUp);
  const done = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); closeDialog(); };
  $("#cLock", m).onchange = () => { if (lock()) r = fitRatio(r.x + r.width / 2, r.y + r.height / 2, r.width); draw(); };
  $("#cArt", m).onchange = (e) => { art = arts.find((a) => a.name === e.target.value); load().catch((err) => toast(err.message, true)); };
  $("#cNo", m).onclick = done;
  $("#cYes", m).onclick = async () => {
    const rect = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    done();
    await busy("잘라낸 이미지를 저장하는 중입니다.", async () => {
      const file = await upload(await IMGT.crop(art.url, rect), "crop.png");
      await call("cut:fromArtwork", { id: S.cur.id, cutId: cut.id, artwork: art.name, rect, width: W, file });
    });
    await reloadProject();
    toast("컷 이미지를 아트워크에서 잘라 넣었습니다. (생성 비용 없음)");
  };
  load().catch((err) => toast(err.message, true));
}

function splitDialog() {
  const arts = S.cur.artworks;
  let art = arts[0];
  const ratio = ratioOf(S.cur.project.ratio);
  const m = dialogBox('<h3>아트워크 나눠서 컷 만들기</h3><p class="muted">아트워크를 왼쪽부터 같은 너비로 나눠, 조각마다 컷을 하나씩 이 섹션 끝에 추가합니다. AI 생성은 하지 않습니다.</p>' +
    '<div class="cols"><label class="f"><span>아트워크</span><select id="sArt">' + arts.map((a) => "<option>" + esc(a.name) + "</option>").join("") + "</select></label>" +
    '<label class="f"><span>조각 수</span><input type="number" id="sN" min="1" max="48" value="4"></label>' +
    '<label class="f"><span>컷 하나 길이 (초)</span><input type="number" id="sSec" min="1" value="5"></label></div>' +
    '<div class="splitprev" id="sPrev"><img id="sImg" alt=""></div><div class="muted" id="sInfo"></div>' +
    '<div class="row end"><button class="btn" id="sNo">취소</button><button class="btn primary" id="sYes">컷 만들기</button></div>', "wide");
  let W = 0, H = 0;
  const n = () => Math.max(1, Math.min(48, Math.round(Number($("#sN", m).value) || 1)));
  const draw = () => {
    const prev = $("#sPrev", m);
    prev.querySelectorAll(".cutline").forEach((x) => x.remove());
    for (let i = 1; i < n(); i++) { const l = document.createElement("div"); l.className = "cutline"; l.style.left = (100 * i) / n() + "%"; prev.appendChild(l); }
    const w = Math.round(W / n()), rr = w / H;
    $("#sInfo", m).textContent = "조각 " + n() + "개 · 각 약 " + w + "×" + H + " px (가로:세로 " + rr.toFixed(2) + ":1) · 화면 비율 " + (S.cur.project.ratio || "16:9") + "에 맞추려면 " + Math.max(1, Math.round(W / (H * ratio))) + "개" +
      (Math.abs(rr - ratio) / ratio > 0.15 ? " · 지금은 비율이 달라 PPT·영상에서 여백이나 잘림이 생길 수 있습니다" : "");
  };
  const load = async () => {
    const i = await loadImg(art.url); W = i.naturalWidth; H = i.naturalHeight;
    $("#sImg", m).src = art.url;
    $("#sN", m).value = Math.max(1, Math.min(48, Math.round(W / (H * ratio))));
    draw();
  };
  $("#sN", m).oninput = draw;
  $("#sArt", m).onchange = (e) => { art = arts.find((a) => a.name === e.target.value); load().catch((err) => toast(err.message, true)); };
  $("#sNo", m).onclick = closeDialog;
  $("#sYes", m).onclick = async () => {
    const count = n(), seconds = Number($("#sSec", m).value) || 5;
    closeDialog();
    const made = await busy("아트워크를 나누는 중입니다.", async () => {
      const sp = await IMGT.split(art.url, count);
      const slices = [];
      for (const sl of sp.slices) slices.push({ file: await upload(sl.blob, "slice.png"), rect: sl.rect });
      return call("board:splitArtwork", { id: S.cur.id, sectionIndex: S.sec, artwork: art.name, width: sp.width, seconds, slices });
    });
    await reloadProject();
    toast("컷 " + made + "개를 만들었습니다. 컷 설명과 카메라는 직접 쓰거나 \"컷 구성 제안받기\"로 채우세요.");
  };
  load().catch((err) => toast(err.message, true));
}

const ACT = {
  async openOtherApp() { try { await call("app:win", { cmd: "other" }); } catch (e) { toast(e.message || String(e), true); } },
  async winCmd(d) { try { await call("app:win", { cmd: d.cmd }); } catch (e) { toast(e.message || String(e), true); } },
  chooseWorkspace() {
    const mac = /Mac/i.test(navigator.platform || "");
    const m = dialogBox('<h3>작업 폴더</h3><p class="muted">프리셋과 프로젝트가 들어 있는 폴더를 고르세요. [폴더 고르기]를 누르거나 전체 경로를 붙여 넣으면 됩니다.</p>' +
      '<label class="f"><span>폴더 경로</span><div class="row"><input id="wsPath" class="grow" value="' + esc(S.settings.workspace || "") + '" placeholder="' + (mac ? "/Users/.../Claude" : "C:\\Users\\...\\Claude") + '"><button class="btn" id="wsPick">폴더 고르기</button></div></label>' +
      '<div class="row end"><button class="btn" id="wsNo">취소</button><button class="btn primary" id="wsYes">적용</button></div>');
    $("#wsPick", m).onclick = async () => { const f = await call("dialog:pickFolder"); if (f) $("#wsPath", m).value = f; else if (f == null) toast("폴더 고르기는 설치한 앱에서만 됩니다. 경로를 붙여 넣어 주세요.", true); };
    $("#wsNo", m).onclick = closeDialog;
    $("#wsYes", m).onclick = async () => {
      S.settings = await call("settings:setWorkspace", { folder: $("#wsPath", m).value });
      closeDialog(); await refreshAll(); if (S.settings.setupDone && S.view !== "start") S.view = "projects"; render();
    };
  },
  newProject: newProjectDialog,
  projectSettings() { if (S.cur) projectDialog(S.cur.project, false); },
  setTab: (d) => { S.setTab = d.t; render(); main.scrollTop = 0; },
  // AI 연결 화면 맨 아래 [저장]: 화면에 있는 선택값을 한 번에 저장
  async saveAiSettings() {
    const patch = {}; document.querySelectorAll("#main [data-set]").forEach((el) => { patch[el.dataset.set] = el.value; });
    try { S.settings = await call("settings:update", patch); toast("AI 설정을 저장했어요."); } catch (e) { toast(e.message || "저장하지 못했어요.", true); }
  },
  open: (d) => { S.tab = "home"; S.navKey = null; S.sec = 0; return openProject(d.id); },
  async back() { S.projects = await call("projects:list"); S.view = "projects"; render(); },
  tab: (d) => { S.setupStay = false; S.tab = d.tab; S.navKey = d.nk || null; if (d.sec) GEN.sec = d.sec; render(); main.scrollTop = 0; },
  // 프로젝트에 작업 폴더를 연결해 뒀으면 그 폴더를, 아니면 프로젝트 저장 폴더를 연다
  openFolder: () => call("project:openFolder", { id: S.cur.id }).catch(() => call("shell:open", { target: S.cur.dir })),
  openImage: (d) => { if (d.path) call("shell:open", { target: d.path }); },
  async toggleStyle(d) {
    const st = S.cur.project.styles || (S.cur.project.styles = []);
    const i = st.indexOf(d.name);
    if (i >= 0) st.splice(i, 1); else st.push(d.name);
    await saveProject(); render();
  },
  async pickArtworks() { const files = await pickUpload(IMAGE_TYPES, true); if (files.length) { await call("project:addArtworks", { id: S.cur.id, files }); await reloadProject(); } },
  async artToConcept(d) { await saveConcepts(); await call("concept:fromArtwork", { id: S.cur.id, artwork: d.name }); await reloadProject(); toast("아트워크를 시안으로 추가했습니다. 확정하면 컷 생성 때 기준 톤이 됩니다."); },
  async cropCut(d) { await saveBoard(); const cut = allCuts().find((c) => c.id === d.id); if (cut) cropDialog(cut); },
  async splitArt() { await saveBoard(); splitDialog(); },
  async pickProjectRefs() { const files = await pickUpload(IMAGE_TYPES, true); if (files.length) { await call("project:addRefs", { id: S.cur.id, files }); await reloadProject(); } },
  async removeFile(d) { await call("file:remove", { target: d.path }); if (S.view === "project") await reloadProject(); else { S.presets = await call("presets:get"); render(); } },

  // concepts
  async suggestConcepts() {
    await saveProject();
    const list = await busy("시안 방향을 작성하는 중입니다.", async () => call("brain:concepts", { id: S.cur.id, look: await writerLook(false) }));
    for (const c of list) S.cur.concepts.push({ id: newId(), title: c.title, note: c.note, prompt: c.prompt, file: "", selected: false });
    await saveConcepts(); await reloadProject();
    toast("시안 방향 " + list.length + "개를 작성했습니다. 이미지는 아직 생성되지 않았습니다.");
  },
  async addConcept() { S.cur.concepts.push({ id: newId(), title: "새 시안", prompt: "", file: "", selected: false }); await saveConcepts(); await reloadProject(); },
  async delConcept(d) { S.cur.concepts = S.cur.concepts.filter((c) => c.id !== d.id); await saveConcepts(); render(); },
  async selConcept(d) { for (const c of S.cur.concepts) c.selected = c.id === d.id; S.cur.project.status = "시안 확정"; await saveConcepts(); await saveProject(); render(); },
  genConcept: (d) => generateImages("concept", S.cur.concepts.filter((c) => c.id === d.id)),
  genAllConcepts: () => generateImages("concept", S.cur.concepts.filter((c) => !c.image)),
  async pickConcept(d) { const f = await pickUpload(IMAGE_TYPES, false); if (f[0]) { await saveConcepts(); await call("concept:import", { id: S.cur.id, conceptId: d.id, file: f[0] }); await reloadProject(); } },

  // storyboard
  sec: (d) => { S.sec = Number(d.i); render(); },
  async addSec() { S.cur.board.sections.push({ heading: "", program: "", description: "", cuts: [] }); S.sec = S.cur.board.sections.length - 1; await saveBoard(); render(); },
  async suggestCuts() {
    if (curSec().cuts.length && !window.confirm("이 섹션의 기존 컷 뒤에 새 컷 목록을 추가합니다. 계속할까요?")) return;
    await saveProject(); await saveBoard();
    const list = await busy("컷 구성을 작성하는 중입니다.", async () => call("brain:cuts", { id: S.cur.id, sectionIndex: S.sec, look: await writerLook(true) }));
    for (const c of list) curSec().cuts.push(Object.assign({ id: newId(), image: "", video: "" }, c));
    await saveBoard(); await reloadProject();
    toast("컷 " + list.length + "개를 작성했습니다. 이미지는 아직 생성되지 않았습니다.");
  },
  async addCut() { curSec().cuts.push({ id: newId(), title: curSec().cuts.length + 1 + ".", seconds: 5, description: "", camera: "", prompt: "", videoPrompt: "", image: "", video: "" }); await saveBoard(); await reloadProject(); },
  async delCut(d) { curSec().cuts.splice(Number(d.i), 1); await saveBoard(); render(); },
  async moveCut(d) { const a = curSec().cuts, i = Number(d.i), j = i + Number(d.d); if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; await saveBoard(); render(); },
  genCut: (d) => generateImages("cut", allCuts().filter((c) => c.id === d.id)),
  genAllCuts: () => generateImages("cut", curSec().cuts.filter((c) => !c.imageInfo)),
  async pickCut(d) { const f = await pickUpload(IMAGE_TYPES, false); if (f[0]) { await saveBoard(); await call("cut:importImage", { id: S.cur.id, cutId: d.id, file: f[0] }); await reloadProject(); } },
  async exportPpt() {
    await saveBoard();
    const r = await busy("PowerPoint로 스토리보드 PPT를 만드는 중입니다.", () => call("ppt:export", { id: S.cur.id, template: S.cur.board.template }));
    S.cur.project.status = "스토리보드 완료"; await saveProject();
    toast("PPT 저장 완료" + (r.warnings.length ? " · 확인 필요: " + r.warnings.join(", ") : ""), r.warnings.length > 0);
    call("shell:show", { target: r.outPath });
  },

  // video
  genVideo: (d) => generateVideos(allCuts().filter((c) => c.id === d.id)),
  genAllVideos: () => generateVideos(curSec().cuts.filter((c) => c.imageInfo && !c.videoInfo)),
  async pickVideo(d) { const [f] = await pickUpload(VIDEO_TYPES, false); if (f) { await saveBoard(); await call("cut:importVideo", { id: S.cur.id, cutId: d.id, file: f }); await reloadProject(); } },

};
ACT.arcadeToggle = () => { try { localStorage.setItem("hsArcade", arcadeOn() ? "off" : "on"); } catch {} render(); };

// ---------- events ----------
document.addEventListener("click", (e) => {
  const nav = e.target.closest("[data-nav]");
  if (nav) { S.view = nav.dataset.nav; if (S.view === "library" && typeof LIB !== "undefined") LIB.items = null; if (S.settings.workspace) refreshAll().then(render).catch(render); else render(); return; }
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  // a remove button sits inside a clickable thumbnail: only the innermost action runs
  e.stopPropagation();
  const fn = ACT[el.dataset.act];
  if (fn) Promise.resolve(fn(el.dataset, el)).catch(() => {});
});

// keep state in step with typing; save when the field loses focus
document.addEventListener("input", (e) => {
  const path = e.target.dataset.bind;
  if (path && S.cur) setPath(S.cur, path, e.target.type === "number" ? Number(e.target.value) : e.target.value);
});
document.addEventListener("change", (e) => {
  const path = e.target.dataset.bind;
  if (path && S.cur) {
    setPath(S.cur, path, e.target.type === "number" ? Number(e.target.value) : e.target.value);
    Promise.resolve(saveFor(path)).catch(() => {});
    if (e.target.dataset.rerender) render(); // e.g. a status change updates the list summary
    return;
  }
  const key = e.target.dataset.set;
  if (key) call("settings:update", { [key]: e.target.value }).then((s) => { S.settings = s; }).catch(() => {});
});

// drag and drop of files onto reference areas, concept shots and cut shots
document.addEventListener("dragover", (e) => { const z = e.target.closest("[data-drop]"); if (z) { e.preventDefault(); z.classList.add("over"); } });
document.addEventListener("dragleave", (e) => { const z = e.target.closest("[data-drop]"); if (z) z.classList.remove("over"); });
document.addEventListener("drop", async (e) => {
  e.preventDefault();
  const z = e.target.closest("[data-drop]");
  if (!z) return;
  z.classList.remove("over");
  const dropped = Array.from(e.dataTransfer.files);
  if (!dropped.length) return;
  const [kind, arg] = z.dataset.drop.split(":");
  try {
    const files = await busy("파일을 올리는 중입니다.", () => Promise.all(dropped.map((f) => upload(f))));
    if (kind === "materials") { await call("materials:add", { id: S.cur.id, files }); await reloadProject(); }
    else if (kind === "artworks") { await call("project:addArtworks", { id: S.cur.id, files }); await reloadProject(); }
    else if (kind === "projectRefs") { await call("project:addRefs", { id: S.cur.id, files }); await reloadProject(); }
    else if (kind === "conceptImg") { await saveConcepts(); await call("concept:import", { id: S.cur.id, conceptId: arg, file: files[0] }); await reloadProject(); }
    else if (kind === "cutImg") { await saveBoard(); await call("cut:importImage", { id: S.cur.id, cutId: arg, file: files[0] }); await reloadProject(); }
    else if (kind === "stage3d") { await ACT.s3AddFiles(files); }
    else if (kind === "stageDesign") { GEN.stage = Object.assign(await call("stage:add", { id: S.cur.id, files }), { pid: S.cur.id }); render(); }
    else if (kind === "cutVid") { await saveBoard(); await call("cut:importVideo", { id: S.cur.id, cutId: arg, file: files[0] }); await reloadProject(); }
  } catch { /* already shown */ }
});

// wait until every script (gen.js, start.js …) is loaded before the first render
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => boot()); else boot();

// ---------- 왼쪽 메뉴 너비 조절 (끌어서 200~460px, 두 번 누르면 기본값) ----------
(function sideResize() {
  const root = document.documentElement, KEY = "hfSideW2", DEF = 300;
  const set = (w) => { w = Math.max(200, Math.min(460, Math.round(w))); root.style.setProperty("--sidew", w + "px"); return w; };
  let cur = DEF; try { cur = Number(localStorage.getItem(KEY)) || DEF; } catch {}
  set(cur);
  const grip = document.createElement("div");
  grip.id = "sideGrip"; grip.title = "끌어서 왼쪽 메뉴 너비 조절 · 두 번 누르면 기본";
  document.body.appendChild(grip);
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add("on"); document.body.classList.add("side-drag");
    const mv = (ev) => { cur = set(ev.clientX); };
    const up = () => { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); grip.classList.remove("on"); document.body.classList.remove("side-drag"); try { localStorage.setItem(KEY, String(cur)); } catch {} window.dispatchEvent(new Event("resize")); };
    grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up);
  });
  grip.addEventListener("dblclick", () => { cur = set(DEF); try { localStorage.setItem(KEY, String(cur)); } catch {} window.dispatchEvent(new Event("resize")); });
})();

// ---------- 오른쪽 채팅창도 왼쪽 메뉴처럼 끌어서 너비 조절 (채팅을 옆에 붙였을 때) ----------
(function chatResize() {
  const root = document.documentElement, KEY = "hfChatW", DEF = 380;
  const set = (w) => { w = Math.max(300, Math.min(Math.min(720, window.innerWidth * 0.5), Math.round(w))); root.style.setProperty("--chatw", w + "px"); return w; };
  let cur = DEF; try { cur = Number(localStorage.getItem(KEY)) || DEF; } catch {}
  set(cur);
  const grip = document.createElement("div");
  grip.id = "chatGrip"; grip.title = "끌어서 채팅창 너비 조절 · 두 번 누르면 기본";
  document.body.appendChild(grip);
  const place = () => {
    const w = document.getElementById("wchat");
    const ok = w && w.classList.contains("open") && !w.classList.contains("bottom") && w.offsetWidth > 0 && getComputedStyle(w).position !== "fixed" && window.innerWidth > 860;
    grip.style.display = ok ? "" : "none"; if (!ok) return;
    const r = w.getBoundingClientRect(); grip.style.left = Math.round(r.left - 5) + "px"; grip.style.top = Math.round(r.top) + "px"; grip.style.height = Math.round(r.height) + "px";
  };
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault(); try { grip.setPointerCapture(e.pointerId); } catch {} grip.classList.add("on"); document.body.classList.add("side-drag");
    const x0 = e.clientX, w0 = cur;
    const mv = (ev) => { cur = set(w0 + (x0 - ev.clientX)); place(); };
    const up = () => { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); grip.classList.remove("on"); document.body.classList.remove("side-drag"); try { localStorage.setItem(KEY, String(cur)); } catch {} window.dispatchEvent(new Event("resize")); };
    grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up);
  });
  grip.addEventListener("dblclick", () => { cur = set(DEF); try { localStorage.setItem(KEY, String(cur)); } catch {} place(); window.dispatchEvent(new Event("resize")); });
  window.addEventListener("resize", () => { set(cur); place(); });
  setInterval(place, 700); setTimeout(place, 300);
})();

// ---------- 왼쪽 메뉴: 메뉴는 위에서 따로 스크롤, 잔여량은 맨 아래 칸에 (서로 가리지 않게) ----------
(function sideSplit() {
  const side = document.getElementById("side"); if (!side) return;
  let keep = 0, busy = false;
  const fix = () => {
    if (busy) return; busy = true;
    try {
      const u = side.querySelector(":scope > .usage");
      if (u && !side.querySelector(":scope > .sscroll")) {
        const w = document.createElement("div"); w.className = "sscroll";
        while (side.firstChild && side.firstChild !== u) w.appendChild(side.firstChild);
        side.insertBefore(w, u);
        w.scrollTop = keep;
        w.addEventListener("scroll", () => { keep = w.scrollTop; }, { passive: true });
      }
    } finally { busy = false; }
  };
  new MutationObserver(fix).observe(side, { childList: true });
  fix();
})();

// ---------- 색 견본: data-hex 를 가진 요소에 색을 칠한다 (인라인 style 금지 규칙 때문에 JS로) ----------
(function swatches() {
  const paint = (root) => { if (!root || !root.querySelectorAll) return; (root.matches && root.matches("[data-hex]") ? [root] : []).concat([...root.querySelectorAll("[data-hex]")]).forEach((e) => { const h = e.getAttribute("data-hex"); if (/^#?[0-9a-f]{3,8}$/i.test(h) && e.dataset.hexDone !== h) { e.style.background = h[0] === "#" ? h : "#" + h; e.dataset.hexDone = h; } }); };
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) paint(n); }).observe(document.body, { childList: true, subtree: true });
  paint(document.body);
})();
