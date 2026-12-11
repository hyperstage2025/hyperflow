// ---------- AI design process pages ----------
// 대시보드 · 스타일 가이드 · 컷 · 진행 단계 · 후보 · 채택 컷 · 납품
// Planning: Claude Code on this PC (your Claude subscription). Drawing: Google Flow · Nano Banana 2.1 in a separate Chrome window.
// Nothing is generated until the user confirms the list in a dialog. 채택 컷 = heart in Flow + 2K download (one at a time).
// 채택 컷: 원본을 받은 것(aFile)뿐 아니라 '채택'으로 모아 둔 것(aPick, 원본은 영상 전에 받음)까지
const isA = (r) => !!(r && (r.aFile || r.aPick));
const GEN = { log: [], flow: null, planner: null, sel: new Set(), reloadTimer: null, cur: null, progress: null, candScene: "", candOnly: "final" };
const FIT = { "16:9": [1920, 1080], "21:9": [2520, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080], "4:3": [1440, 1080] };
const SPEC_PRESETS = [{ name: "FHD 1920×1080", w: 1920, h: 1080 }, { name: "4K 3840×2160", w: 3840, h: 2160 }, { name: "LED 와이드 13680×540", w: 13680, h: 540 }, { name: "세로 1080×1920", w: 1080, h: 1920 }];
const STAGES = ["탐색", "수렴", "확정"];
// 프로젝트 안 파일 경로 — 윈도우는 \, 맥은 / 로 잇는다
const projPath = (...parts) => { const d = (S.cur && S.cur.dir) || ""; const sep = d.includes("\\") || !d.includes("/") ? "\\" : "/"; return [d].concat(parts).join(sep); };

Object.assign(ICON, {
  thumb: '<path d="M7 11v9H4v-9zM7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9h5.2a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.5 20H7"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3.5M4 4v4h4M4 13a8 8 0 0 0 14.9 3.5M20 20v-4h-4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  wand: '<path d="m4 20 11-11M14 4l1.5 3L19 8.5 15.5 10 14 13l-1.5-3L9 8.5 12.5 7z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
});

Object.defineProperty(S, "gen", { get() { return S.cur ? S.cur.gen : null; }, set(v) { if (S.cur) S.cur.gen = v; }, configurable: true });
const G = () => S.gen || (S.gen = { flowUrl: "", items: [], refChoices: [], bible: {}, outputs: [] });
const saveGen = async () => { S.gen = await call("gen:save", { id: S.cur.id, job: S.gen }); };
const listText = (v) => (Array.isArray(v) ? v.join("\n") : String(v || ""));
const allResults = () => G().items.flatMap((it) => it.results.map((r) => ({ it, r })));
const isRunning = () => !!(G().state && G().state.running);
const runsOf = (it) => (it.stage === "탐색" && it.variants.some((v) => v.on) ? it.variants.filter((v) => v.on).length : 1);
const pill = (txt, cls) => '<span class="pill' + (cls ? " " + cls : "") + '">' + esc(txt) + "</span>";
const btn = (label, act, opts) => {
  opts = opts || {};
  const data = Object.entries(opts.data || {}).map(([k, v]) => " data-" + k + '="' + esc(v) + '"').join("");
  return '<button class="btn' + (opts.cls ? " " + opts.cls : "") + '" data-act="' + act + '"' + data + (opts.title ? ' title="' + esc(opts.title) + '"' : "") + (opts.disabled ? " disabled" : "") + ">" + (opts.ic ? ico(opts.ic) : "") + label + "</button>";
};

// ---------- sidebar badges + page header actions ----------
function projectBadges() {
  if (!S.gen) return {};
  const g = G(), res = allResults();
  const acut = res.filter((x) => x.r.aFile).length;
  const plan = S.cur.plan && S.cur.plan.items ? S.cur.plan.items.length : 0;
  return {
    plan: plan ? { n: plan } : null,
    bible: g.bible && g.bible.locked ? { n: "고정" } : null,
    scenes: g.items.length ? { n: g.items.length } : null,
    queue: isRunning() ? { n: GEN.progress ? GEN.progress.n + "/" + GEN.progress.total : "진행", hot: true } : g.state && g.state.planning ? { n: "기획", hot: true } : null,
    cands: res.length ? { n: res.length } : null,
    acuts: acut ? { n: acut } : null,
    deliver: (g.outputs || []).length ? { n: g.outputs.length } : null,
  };
}
function pageActions(tab) {
  const running = isRunning();
  if (tab === "scenes") return btn("이미지 가져와서 영상만 만들기", "genImportImgs", { ic: "image", title: "이미 만든 이미지를 컷으로 넣고 바로 영상화" }) + btn("Claude로 컷 만들기", "genPlan", { ic: "spark", data: { task: "scenes" } }) + btn("컷 추가", "genAdd", { ic: "plus" }) +
    (running ? btn("중지", "genStop", { ic: "stop", cls: "danger" }) : btn("선택한 컷 생성", "genRun", { ic: "play", cls: "primary" }) + (S.tab === "scenes" && GEN.sel.size ? btn("선택 삭제 " + GEN.sel.size, "genDelSel", { ic: "trash", cls: "ghost danger" }) : ""));
  if (tab === "bible") {
    const b = G().bible || {};
    return btn("스타일 레퍼런스", "genBibleRefs", { ic: "image" }) + btn("Claude로 분석", "genPlan", { ic: "spark", data: { task: "bible" } }) +
      (b.locked ? btn("고정 해제", "genBibleLock", { ic: "lock", data: { on: "0" } }) : btn("이 스타일 가이드로 고정", "genBibleLock", { ic: "lock", cls: "primary", data: { on: "1" } }));
  }
  if (tab === "queue") return running ? btn("중지", "genStop", { ic: "stop", cls: "danger" }) : btn("상태 새로고침", "genCheck", { ic: "refresh" });
  if (tab === "cands") return btn("휴지통" + (G().trashCount ? " " + G().trashCount : ""), "genTrashOpen", { ic: "trash" }) + btn("새로고침", "genReload", { ic: "refresh" });
  if (tab === "videos") return (typeof vidRunning === "function" && vidRunning() ? btn("영상 중지", "genVidStop", { ic: "stop", cls: "danger" }) : "") + btn("채택 컷 모두 영상으로", "genVideoAll", { ic: "film", title: "아직 영상이 없고 지금 만들고 있지도 않은 채택 컷을 한 번에" }) + btn("새로고침", "genRefresh", { ic: "refresh" });
  if (tab === "acuts") return (typeof vidRunning === "function" && vidRunning() ? btn("영상 중지", "genVidStop", { ic: "stop", cls: "danger" }) : "") + btn("새로고침", "genReload", { ic: "refresh" });
  return "";
}

// ---------- 대시보드 ----------
function nextAction() {
  const g = G(), b = g.bible || {}, res = allResults();
  if (!b.locked) return { t: "스타일 가이드부터 정하세요", d: "레퍼런스를 Claude가 분석해 색·질감·구도 규칙을 만들고, 고정하면 모든 컷이 같은 톤으로 나옵니다.", go: "bible", label: "스타일 가이드 열기" };
  if (!g.items.length) return { t: "스토리보드를 만드세요", d: "Claude가 브리프와 자료를 읽고 컷을 제안합니다.", go: "scenes", label: "컷으로" };
  if (!g.flowUrl) return { t: "Flow를 연결하세요", d: "Flow 창에서 처음 한 번 로그인하고 이 작업용 프로젝트를 연결합니다.", go: "queue", label: "연결하러 가기" };
  if (g.state && g.state.queued && !isRunning()) return { t: "순서를 기다리는 중이에요 (" + g.state.queued + "번째)", d: "다른 프로젝트 생성이 끝나면 자동으로 시작해요. 그동안 다른 작업을 해도 돼요.", go: "queue", label: "생성 현황 보기" };
  if (isRunning()) return { t: "생성 중입니다" + (GEN.progress ? " (" + GEN.progress.n + "/" + GEN.progress.total + ")" : ""), d: "끝나면 후보에 바로 나타납니다.", go: "queue", label: "생성 현황 보기" };
  const fresh = g.items.filter((x) => !x.results.length);
  if (fresh.length) return { t: fresh.length + "개 컷을 생성하세요", d: "방향 변주를 먼저 만들면 서로 다른 시안을 한 번에 비교할 수 있습니다.", go: "scenes", label: "컷으로" };
  const noPick = g.items.filter((x) => x.results.length && !x.results.some((r) => r.liked || r.aFile));
  if (noPick.length) return { t: "후보에서 마음에 드는 것을 고르세요", d: noPick.map((x) => x.title).slice(0, 3).join(", ") + " — 좋음을 누르면 Claude가 다음 라운드를 다듬습니다.", go: "cands", label: "후보 보기" };
  const toRefine = g.items.filter((x) => x.stage === "탐색" && x.results.some((r) => r.liked) && !x.results.some((r) => isA(r)));
  if (toRefine.length) return { t: "좋음으로 다듬어 다음 라운드를 만드세요", d: toRefine.map((x) => x.title).slice(0, 3).join(", "), go: "scenes", label: "컷으로", scene: toRefine[0].id };
  const noA = g.items.filter((x) => !x.results.some((r) => isA(r)));
  if (noA.length) return { t: "채택 컷을 확정하세요", d: noA.length + "개 컷에 아직 채택 컷이 없습니다.", go: "cands", label: "후보 보기" };
  return { t: "모든 컷을 채택했습니다", d: "채택 이미지는 01_concept, 영상은 03_video 폴더에 모여 있어요.", go: "acuts", label: "채택 컷 보기" };
}

function tabDash() {
  const g = G(), b = g.bible || {}, res = allResults();
  if (!GEN.flow && !GEN.checking) { GEN.checking = true; ACT.genCheck(true); }
  const acut = res.filter((x) => x.r.aFile).length, liked = res.filter((x) => x.r.liked).length;
  const refined = g.items.filter((x) => x.round > 1).length;
  const steps = [
    ["bible", "스타일 가이드", b.locked ? "고정됨" : "초안", b.locked ? "" : "준비 필요", b.locked],
    ["scenes", "컷", g.items.length, g.items.length ? "개" : "없음", g.items.length > 0],
    ["cands", "탐색", res.length, "장 생성", res.length > 0],
    ["cands", "수렴", liked, "좋음 · " + refined + "개 다듬음", refined > 0],
    ["acuts", "확정", acut + "/" + g.items.length, "채택 컷", g.items.length > 0 && g.items.every((x) => x.results.some((r) => isA(r)))],
  ];
  const na = nextAction();
  const curIdx = { bible: 0, scenes: 1, queue: 2, cands: 2, acuts: 4 }[na.go];
  const pipe = '<div class="pipe">' + steps.map(([go, label, big, small, done], i) =>
    '<button class="stepc' + (done ? " done" : "") + (i === curIdx ? " now" : "") + '" data-act="tab" data-tab="' + go + '"><span class="sn">' + (done ? ico("check") : i + 1) + "</span>" +
    '<span class="sl">' + label + '</span><span class="sv">' + esc(big) + '</span><span class="ss">' + esc(small) + "</span></button>").join("") + "</div>";
  const nextCard = '<div class="nextc"><div class="nx">' + ico("arrow") + '</div><div class="grow"><div class="nt">' + esc(na.t) + '</div><div class="nd">' + esc(na.d) + "</div></div>" +
    '<button class="btn primary" data-act="genGo" data-tab="' + na.go + '"' + (na.scene ? ' data-scene="' + na.scene + '"' : "") + ">" + esc(na.label) + "</button></div>";
  const recent = res.slice(-12).reverse();
  const recentHtml = recent.length ? '<div class="sect"><div class="sh"><h2>최근 결과</h2>' + btn("후보 전체 보기", "tab", { cls: "ghost small", data: { tab: "cands" } }) + "</div>" +
    '<div class="strip">' + recent.map(({ it, r }) => '<div class="sthumb' + (r.aFile ? " a" : r.liked ? " liked" : "") + '" data-act="genZoom" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '">' + (r.url ? '<img src="' + esc(r.url) + '" alt="">' : "") + '<span class="cap">' + esc(it.title) + "</span></div>").join("") + "</div></div>" : "";
  const f = GEN.flow, p = GEN.planner;
  const conn = '<div class="sect"><h2>연결</h2><div class="conns">' +
    connCard("Google Flow", "이미지 생성 · " + ((S.settings && S.settings.flowModel) || "Nano Banana 2.1"), !f ? ["확인 중", ""] : f.running && f.url && f.signIn ? ["로그인 필요", "warn"] : !f.running && f.known === false ? ["로그인 필요", "warn"] : !f.running && f.known !== true ? ["확인 전", ""] : g.flowUrl ? ["연결됨", "ok"] : ["로그인됨", "ok"]) +
    connCard("Claude Code", "기획 · 내 Claude 구독" + (p && p.engine !== "codex" ? " · 기획 담당" : ""), !p ? ["확인 중", ""] : p.found ? ["연결됨", "ok"] : ["설치 필요", "warn"]) +
    connCard("ChatGPT · Codex", "기획 · GPT Image 2 · 내 ChatGPT 구독" + (p && p.engine === "codex" ? " · 기획 담당" : ""), !p || !p.codex ? ["확인 중", ""] : !p.codex.found ? ["설치 필요", "warn"] : !p.codex.loggedIn ? ["로그인 필요", "warn"] : ["연결됨", "ok"]) +
    connCard("Gemini", "기획 · 이미지 생성 · 내 구글 구독" + (p && p.engine === "gemini" ? " · 기획 담당" : ""), (() => { const g = GEN.sites && GEN.sites.gemini; return siteState(g); })()) +
    connCard("Runway", "영상 · Unlimited 전용", (() => { const r = GEN.sites && GEN.sites.runway; return !r || !r.running || !r.open ? siteState(r) : r.signIn ? ["로그인 필요", "warn"] : r.unlimited ? ["Unlimited", "ok"] : ["로그인됨 · Unlimited 확인", ""]; })()) +
    "</div></div>";
  const pj = S.cur.project;
  const brief = '<div class="sect"><h2>작업 정보</h2><div class="card kv">' +
    [["장르", pj.genre], ["화면 비율", pj.ratio], ["용도", pj.purpose], ["기획 의도", pj.intent]].filter((x) => x[1]).map(([k, v]) => "<div><span>" + k + "</span><p>" + esc(v) + "</p></div>").join("") +
    (b.summary ? "<div><span>스타일</span><p>" + esc(b.summary) + "</p></div>" : "") + "</div></div>";
  return (typeof teamFactory === "function" && arcadeOn() ? teamFactory() : typeof teamVillage === "function" ? teamVillage() : pipe + nextCard) + recentHtml + '<div class="two">' + conn + brief + "</div>";
}
function connCard(name, sub, [state, cls]) {
  return '<button class="card conn" data-act="tab" data-tab="queue"><span class="dot ' + (cls || "") + '"></span><div class="grow"><div class="cn">' + name + '</div><div class="muted">' + sub + "</div></div>" + pill(state, cls) + "</button>";
}

// ---------- 스타일 가이드 ----------
function refThumb(ref) {
  if (ref === "좋음") return '<span class="gref acc">' + ico("thumb") + "좋음 결과</span>";
  if (ref === "하트") return '<span class="gref acc">' + ico("heart") + "채택 컷</span>";
  if (ref.startsWith("flow:")) return '<span class="gref">Flow 이미지</span>';
  const c = (G().refChoices || []).find((x) => x.ref === ref);
  return c ? '<span class="gref"><img src="' + esc(c.url) + '" alt="">' + esc(c.name) + "</span>" : '<span class="gref bad">' + esc(ref) + " (없음)</span>";
}
function tabBible() {
  const b = G().bible || {};
  setTimeout(paintSwatches, 0);
  const refs = (b.refs || []).map((r) => {
    const c = (G().refChoices || []).find((x) => x.ref === r);
    return c ? '<div class="bref"><img src="' + esc(c.url) + '" alt=""><span>' + esc(c.name) + "</span></div>" : "";
  }).join("");
  const pal = (b.palette || []).map((c, i) => '<div class="swc"><span class="sw" data-color="' + esc(/^#[0-9a-f]{3,8}$/i.test(c.hex) ? c.hex : "#000") + '"></span>' +
    '<input data-bind="gen.bible.palette.' + i + '.hex" value="' + esc(c.hex) + '" class="hex"><input data-bind="gen.bible.palette.' + i + '.name" value="' + esc(c.name) + '" placeholder="이름"></div>').join("");
  return '<div class="bstate' + (b.locked ? " on" : "") + '">' + ico("lock") + "<div><b>" + (b.locked ? "고정됨" : "초안") + "</b> " +
    (b.locked ? "모든 생성 프롬프트에 공통 스타일과 스타일 레퍼런스가 자동으로 붙습니다." : "확인 후 고정하면 그때부터 모든 컷에 적용됩니다.") + "</div></div>" +
    '<div class="bgrid"><div class="bcol">' +
    '<div class="card"><div class="ch">스타일 레퍼런스 <em>' + (b.refs || []).length + "/3</em></div>" + (refs ? '<div class="brefs">' + refs + "</div>" : '<p class="muted">고르지 않으면 아트워크·레퍼런스 폴더 이미지로 분석합니다.</p>') + '<p class="muted small">복사한 이미지를 이 화면에서 ' + PASTE_KEY + "로 붙여넣으면 바로 추가됩니다.</p></div>" +
    '<div class="card"><div class="ch">팔레트</div><div class="pal">' + pal + "</div>" + btn("색 추가", "genPalAdd", { ic: "plus", cls: "ghost small" }) + "</div>" +
    '<div class="card">' + field("한 줄 요약", "gen.bible.summary") + field("분석 요청 메모", "gen.bible.note", "text", 'placeholder="레퍼런스 4장을 하나의 하프톤 포스터 톤으로, 무대 배경용"') + "</div>" +
    '</div><div class="bcol">' +
    '<div class="card">' + field("질감·인쇄 방식", "gen.bible.texture", "area", 'rows="2"') + field("구도 규칙", "gen.bible.composition", "area", 'rows="2"') +
    field("조명·무대감", "gen.bible.lighting", "area", 'rows="2"') + field("분위기", "gen.bible.mood", "area", 'rows="2"') + "</div>" +
    '<div class="card"><div class="cols"><label class="f"><span>반드시 (한 줄에 하나)</span><textarea data-bind="gen.bible.must" rows="4">' + esc(listText(b.must)) + "</textarea></label>" +
    '<label class="f"><span>피할 것 (한 줄에 하나)</span><textarea data-bind="gen.bible.avoid" rows="4">' + esc(listText(b.avoid)) + "</textarea></label></div>" +
    field("공통 스타일 프롬프트 · 영어 · 고정하면 모든 프롬프트 끝에 붙음", "gen.bible.promptCore", "area", 'rows="3" class="mono"') + "</div>" +
    "</div></div>";
}
function paintSwatches() { document.querySelectorAll("[data-color]").forEach((e) => { e.style.background = e.dataset.color; }); }
document.addEventListener("input", (e) => {
  if (e.target.classList && e.target.classList.contains("hex")) { const sw = e.target.parentElement.querySelector("[data-color]"); if (sw && /^#[0-9a-f]{3,8}$/i.test(e.target.value)) sw.style.background = e.target.value; }
});

// ---------- 컷 ----------
function sceneThumbs(it, n) {
  const rs = it.results.slice(-n).reverse();
  return '<div class="mini">' + rs.map((r) => '<span class="' + (r.aFile ? "a" : r.liked ? "liked" : "") + '" data-act="genZoom" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '" title="크게 보기">' + (r.url ? '<img src="' + esc(r.url) + '" alt="">' : "") + "</span>").join("") +
    (rs.length ? "" : '<span class="empty">결과 없음</span>') + "</div>";
}
function stageTrack(it) { return '<span class="track">' + STAGES.map((s) => '<i class="' + (s === it.stage ? "on" : STAGES.indexOf(s) < STAGES.indexOf(it.stage) ? "past" : "") + '">' + s + "</i>").join("") + "</span>"; }
// 스토리보드 위 진행 표시: 작업 설명 → 스타일 방향 → 컷 구성 → 생성 → 고르기 (앞의 둘은 채팅에서)
function flowBar() {
  const g = G(), p = (S.cur && S.cur.project) || {}, b = g.bible || {};
  const n = g.items.length, gen = g.items.filter((x) => x.results.length).length, picked = g.items.filter((x) => x.results.some((r) => isA(r))).length;
  const it = (ok, cur, label, act) => '<button class="fbp' + (ok ? " d" : cur ? " c" : "") + '" ' + act + ">" + (ok ? "✓ " : "") + esc(label) + "</button>";
  const say = (t) => 'data-act="wcEx" data-t="' + esc(t) + '"';
  const hasBrief = !!(p.purpose || p.intent), hasStyle = !!b.locked;
  const done = [hasBrief, hasStyle, n > 0, !!n && gen === n, !!n && picked === n], cur = done.indexOf(false);
  return '<div class="flowbar">' +
    it(done[0], cur === 0, "작업 설명", hasBrief ? 'data-act="tab" data-tab="brief"' : say("이런 작업이야: ")) +
    it(done[1], cur === 1, "스타일 방향", hasStyle ? 'data-act="tab" data-tab="bible"' : say("스타일 방향 잡아줘")) +
    it(done[2], cur === 2, "컷 구성" + (n ? " " + n + "개" : ""), 'data-act="genPlan" data-task="scenes"') +
    it(done[3], cur === 3, "생성" + (gen ? " " + gen + "/" + n : ""), 'data-act="tab" data-tab="queue"') +
    it(done[4], cur === 4, "고르기" + (picked ? " " + picked + "/" + n : ""), 'data-act="tab" data-tab="pick"') +
    '<span class="fbhint">작업 설명·스타일 방향은 채팅에서 말로 정해요</span>' +
    '<button class="btn small ghost fbre" data-act="genRefresh" title="바뀐 내용 새로 불러오기 (5초마다 저절로도 확인해요)">' + ico("refresh") + "새로고침</button></div>";
}
function tabScenes() {
  const d = (G().dups || []).length;
  const dup = d ? '<div class="dupbar"><b>같은 장면이 ' + d + "개 겹쳐 있어요.</b><span>지시가 두 번 돌면서 같은 기획이 한 번 더 들어간 장면이에요. 결과가 없는 쪽만 '이전 기획'으로 옮겨요 (좋음·채택·영상이 있는 장면은 그대로).</span>" + '<button class="btn small primary" data-act="genDedupe">겹친 장면 정리</button></div>' : "";
  const ds = G().dupSets;
  const sets = ds ? '<div class="dupbar"><b>장면이 ' + ds.sets + "벌로 겹쳐 있어요.</b><span>지금 기획안에 맞는 " + ds.keep + "개만 남기고 나머지는 '이전 기획'으로 옮겨요 — 결과·채택 컷 파일은 그대로이고 언제든 다시 꺼낼 수 있어요.</span>" + btn("한 벌만 남기기", "genTidy", { ic: "check", cls: "primary" }) + "</div>" : "";
  return flowBar() + sets + dup + tabScenes0();
}
ACT.genTidy = async () => { try { const r = await call("gen:tidy", { id: S.cur.id }); S.gen = r; render(); toast(r.tidy && r.tidy.moved ? "정리했어요 — " + r.tidy.kept + "개를 남기고 " + r.tidy.moved + "개는 '이전 기획'으로" : "겹친 장면이 없어요."); } catch (e) { toast(e.message || String(e), true); } };
ACT.genDedupe = async () => { try { S.gen = await call("gen:dedupe", { id: S.cur.id }); render(); toast("겹친 장면을 '이전 기획'으로 옮겼어요."); } catch (e) { toast(e.message || String(e), true); } };
function tabScenes0() {
  const g = G();
  if (!g.items.length) return emptyState("컷이 아직 없습니다", "Claude가 브리프·자료·스타일 가이드을 읽고 컷을 제안합니다. 직접 추가해도 됩니다.", btn("Claude로 컷 만들기", "genPlan", { ic: "spark", cls: "primary", data: { task: "scenes" } }) + btn("컷 추가", "genAdd", { ic: "plus" }));
  if (!GEN.cur || !g.items.find((x) => x.id === GEN.cur)) GEN.cur = g.items[0].id;
  const total = g.items.length, sel = g.items.filter((x) => GEN.sel.has(x.id));
  const runs = sel.reduce((n, x) => n + runsOf(x), 0);
  const list = '<div class="slist"><div class="slhead"><label class="chk"><input type="checkbox" data-act="genSelAll"' + (total && g.items.every((x) => GEN.sel.has(x.id)) ? " checked" : "") + "> 전체</label>" +
    '<span class="muted">' + sel.length + "개 선택 · Flow 요청 " + runs + "번</span>" + (sel.length ? '<button class="btn small ghost danger" data-act="genDelSel">' + ico("trash") + "선택 삭제</button>" : "") + "</div>" +
    g.items.map((it, i) => {
      const busy = g.state && g.state.running && g.state.item === it.id;
      const st = busy ? "생성 중" : it.status || "대기";
      return '<div class="srow' + (GEN.cur === it.id ? " on" : "") + '" data-act="genOpen" data-id="' + it.id + '">' +
        '<input type="checkbox" data-act="genSel" data-id="' + it.id + '"' + (GEN.sel.has(it.id) ? " checked" : "") + ">" +
        '<span class="sno">' + String(i + 1).padStart(2, "0") + "</span>" +
        '<div class="grow"><div class="st1">' + esc(it.title || "제목 없음") + "</div>" + '<div class="st2">' + stageTrack(it) + '<span class="muted">R' + it.round + (it.variants.length && it.stage === "탐색" ? " · 방향 " + it.variants.filter((v) => v.on).length : "") + "</span></div></div>" +
        sceneThumbs(it, 3) + pill(st, st === "실패" ? "err" : st === "완료" ? "ok" : busy ? "run" : "") + "</div>";
    }).join("") + "</div>";
  const arc = (g.archive || []);
  const arcHtml = arc.length ? '<details class="card arcbox"><summary>이전 기획 · 장면 ' + arc.length + '개 <span class="muted">다시 기획하면 이전 장면은 여기로 옮겨져요 (파일은 그대로)</span></summary><div class="arclist">' +
    arc.slice().reverse().map((x) => { const a = (x.results || []).slice().reverse().find((r) => r.aUrl) || (x.results || []).slice().reverse().find((r) => r.url); return '<div class="arcit">' + (a ? '<img src="' + esc(a.aUrl || a.url) + '" alt="">' : "<i></i>") + "<div><b>" + esc(x.title || "장면") + '</b><span class="muted">' + esc(x.archivedAt || "") + " · 결과 " + (x.results || []).length + "장</span></div>" + btn("되살리기", "genRestore", { cls: "ghost small", data: { id: x.id } }) + "</div>"; }).join("") + "</div></details>" : "";
  return '<div class="split">' + list + sceneDetail(g.items.findIndex((x) => x.id === GEN.cur)) + "</div>" + arcHtml;
}
// '최종만': 채택 컷이 있으면 채택 컷만, 없으면 좋음 + 가장 최근 라운드 결과 (예전 라운드는 '전체'에서)
function finalOf(it) {
  const rs = it.results.slice().reverse(), a = rs.filter((r) => isA(r));
  if (a.length) return a;
  const lastR = Math.max(0, ...rs.map((r) => Number(r.round) || 0));
  return rs.filter((r) => r.liked || (Number(r.round) || 0) === lastR);
}
// 스토리보드 오른쪽: 이 컷에서 만든 결과를 바로 보고 좋음·채택·영상까지
function sceneResults(it) {
  const everything = it.results.slice().reverse(), fin = finalOf(it);
  const all = GEN.sceneAll === it.id ? everything : fin.concat(everything.filter((r) => !fin.includes(r)));
  if (!all.length) return "";
  const lim = GEN.sceneAll === it.id ? all.length : Math.max(6, Math.min(fin.length, 12));
  const vids = (it.videos || []).slice().reverse();
  return '<div class="dsec sres"><div class="dh">만든 결과 <em>' + all.length + "장 · 좋음 " + all.filter((r) => r.liked).length + " · 채택 " + all.filter((r) => isA(r)).length + "</em>" +
    (all.length > 6 ? btn(GEN.sceneAll === it.id ? "접기" : "모두 보기", "genSceneAll", { cls: "ghost small", data: { id: it.id } }) : "") + "</div>" +
    '<div class="cands sres-g">' + all.slice(0, lim).map((r) => candCard(it, r)).join("") + "</div>" +
    (vids.length ? '<div class="dh mt8">영상 <em>' + vids.length + "개</em></div>" + '<div class="sres-v">' + vids.filter((v) => v.url).slice(0, 4).map((v) => '<video src="' + esc(v.aUrl || v.url) + '" controls preload="metadata"></video>').join("") + "</div>" : "") +
    "</div>";
}
function sceneDetail(i) {
  const it = G().items[i], b = G().bible || {};
  const likedN = it.results.filter((r) => r.liked).length;
  const vars = it.stage === "탐색" && it.variants.length ? '<div class="dsec"><div class="dh">탐색 방향 <em>켜진 방향마다 한 번씩 생성</em></div>' + it.variants.map((v, k) =>
    '<div class="var' + (v.on ? "" : " off") + '"><label class="chk"><input type="checkbox" data-act="genVarOn" data-item="' + it.id + '" data-v="' + v.id + '"' + (v.on ? " checked" : "") + "> <b>" + esc(v.label || "방향 " + (k + 1)) + "</b></label>" +
    '<span class="muted">' + esc(v.desc || "") + "</span>" +
    '<textarea data-bind="gen.items.' + i + ".variants." + k + '.prompt" rows="2" class="mono">' + esc(v.prompt) + "</textarea></div>").join("") + "</div>" : "";
  return '<aside class="detail"><button class="btn small ghost mdetback" data-act="genCloseDetail">← 컷 목록</button><div class="dtop"><span class="sno">' + String(i + 1).padStart(2, "0") + "</span>" + stageTrack(it) + '<span class="muted">' + it.round + "라운드 · 결과 " + it.results.length + "장</span></div>" +
    sceneResults(it) +
    field("컷 제목", "gen.items." + i + ".title") + field("어떤 컷인지", "gen.items." + i + ".desc", "area", 'rows="2"') +
    field(it.stage === "수렴" ? "수렴 프롬프트 · " + it.round + "라운드" : "기본 프롬프트 · 영어, 짧게", "gen.items." + i + ".prompt", "area", 'rows="3" class="mono"') +
    (it.why ? '<div class="note">' + ico("wand") + "<div>다듬은 이유 — " + esc(it.why) + "</div></div>" : "") +
    '<div class="dacts">' + btn("방향 변주", "genPlan", { ic: "spark", data: { task: "variants", item: it.id }, title: "Claude가 서로 다른 방향 4가지를 만듭니다" }) +
    btn("좋음으로 다듬기" + (likedN ? " · " + likedN : ""), "genPlan", { ic: "wand", cls: likedN ? "accent" : "", data: { task: "refine", item: it.id }, title: likedN ? "좋음 누른 결과를 보고 Claude가 다음 라운드 프롬프트를 씁니다" : "후보에서 좋음을 먼저 누르세요" }) + "</div>" +
    vars +
    '<div class="dsec"><div class="dh">레퍼런스 ' + btn("고르기", "genRefs", { cls: "ghost small", data: { id: it.id } }) + '</div><div class="grefs">' +
    (it.refs.length ? it.refs.map(refThumb).join("") : '<span class="muted">없음</span>') + (b.locked && it.useBible !== false ? '<span class="gref acc">' + ico("lock") + "스타일 가이드</span>" : "") + "</div>" +
    '<div class="muted small mt8">복사한 이미지를 이 화면에서 ' + PASTE_KEY + '로 붙여넣으면 이 컷 레퍼런스로 붙습니다.</div></div>' +
    sceneFeedback(it) +
    (it.error ? '<div class="note err"><div>' + esc(it.error) + '<div class="mt8">' + btn("AI에게 원인 묻기", "genAskErr", { cls: "small", ic: "chat", data: { id: it.id } }) + "</div></div></div>" : "") +
    (it.history.length ? '<details class="hist"><summary>이전 라운드 프롬프트 ' + it.history.length + "개</summary>" + it.history.map((h) => "<div><b>R" + h.round + " " + esc(h.stage) + "</b> " + esc(h.prompt) + "</div>").join("") + "</details>" : "") +
    '<div class="dfoot">' + btn("이 컷 후보 보기", "genCandsOf", { ic: "grid", cls: "ghost", data: { id: it.id } }) + btn("삭제", "genDel", { ic: "trash", cls: "ghost danger", data: { id: it.id } }) + "</div></aside>";
}

// ---------- 진행 단계 ----------
// AI 연결 상태 카드들 (설정 > AI 연결에서 보여 줌)
function aiConnHtml() {
  const g = S.cur ? G() : { items: [] }, f = GEN.flow, p = GEN.planner;
  if (!GEN.flow && !GEN.checking) { GEN.checking = true; ACT.genCheck(true); }
  const flowState = !f ? ["확인 중", ""] : f.running && f.url ? (f.signIn ? ["로그인 필요", "warn"] : ["로그인됨", "ok"]) : f.known === true ? ["로그인됨", "ok"] : f.known === false ? ["로그인 필요", "warn"] : ["확인 전", ""];
  const warn = "";
  const flowCard = '<div class="card svc"><div class="svh"><span class="dot ' + flowState[1] + '"></span><div class="grow"><div class="cn">Google Flow</div><div class="muted">이미지 생성 · ' + esc(((S.settings && S.settings.flowModel) || "Nano Banana 2.1") + " · 생성할 때 고른 모델로 자동 전환") + "</div></div>" + pill(flowState[0], flowState[1]) + "</div>" +
    '<div class="svb">' + (f && f.pinned ? '<div class="kvl"><span>생성 위치</span><code>' + esc(f.pinned.title || "") + "</code></div>" + (f.pinned.project ? "" : '<div class="note err">지정한 탭이 아직 Flow 프로젝트 화면이 아닙니다. 그 탭에서 프로젝트를 열어 주세요.</div>') : "") +
    (g.flowUrl ? '<div class="kvl"><span>연결된 프로젝트</span><code>' + esc(g.flowUrl.replace(/^https?:\/\//, "")) + "</code></div>" : "") +
    '<p class="muted">Flow 생성 창은 프로젝트마다 따로 정해요 — 프로젝트 안에서 이미지·영상을 만들 때 Flow를 고르면 그 자리에서 [이 프로젝트용 Flow 새로 만들기]나 [열린 Flow 탭으로 지정]을 눌러요. 여기서는 처음 한 번 Flow 창을 열어 구글 로그인만 해 두면 돼요.</p>' + warn + "</div>" +
    '<div class="svf">' + btn("Flow 열기 (로그인)", "genFlowOpen", { ic: "arrow" }) + (f && f.pinned ? btn("예전 '지정 탭' 풀기", "genFlowUnpin", { cls: "small ghost" }) : "") + "</div></div>";
  const eng = (p && p.engine) || "claude", cx = (p && p.codex) || null;
  const useBtn = (e) => eng === e ? pill("기획 담당", "run") : btn("기획 담당으로 쓰기", "genEngine", { cls: "small", data: { e } });
  if (!GEN.sites && !GEN.sitesLoading && typeof ACT.genSitesCheck === "function") { GEN.sitesLoading = true; ACT.genSitesCheck(true); }
  const pState = !p ? ["확인 중", ""] : p.found ? ["연결됨", "ok"] : ["설치 필요", "warn"];
  const plCard = '<div class="card svc"><div class="svh"><span class="dot ' + pState[1] + '"></span><div class="grow"><div class="cn">Claude Code</div><div class="muted">기획 · 내 Claude 구독</div></div>' + pill(pState[0], pState[1]) + "</div>" +
    '<div class="svb">' + (p && p.found ? '<div class="kvl"><span>버전</span><code>' + esc(p.version || "-") + "</code></div>" + '<div class="kvl"><span>쓰는 모델</span><code>' + esc((p.model && p.model.label) || ((p.model && p.model.wanted === "claude-opus-5-5") || !p.model ? "Opus 5.5 (첫 기획 때 확인)" : (p.model && p.model.wanted) || "")) + "</code></div>" + (p.model && p.model.note ? '<div class="note err">' + esc("최상위 모델을 못 써서 낮춰 쓰는 중: " + p.model.note) + "</div>" : "") : '<p class="muted">이 컴퓨터에 설치하면 앱 안에서 바로 기획을 맡길 수 있습니다. API 요금은 따로 들지 않습니다.</p>') + "</div>" +
    '<div class="svf">' + (p && !p.found ? btn("설치 방법", "genPlannerHelp", { ic: "arrow" }) : useBtn("claude")) + "</div></div>";
  const cState = !cx ? ["확인 중", ""] : !cx.found ? ["설치 필요", "warn"] : !cx.loggedIn ? ["로그인 필요", "warn"] : ["연결됨", "ok"];
  const cxCard = '<div class="card svc"><div class="svh"><span class="dot ' + cState[1] + '"></span><div class="grow"><div class="cn">ChatGPT · Codex</div><div class="muted">기획 · 이미지 생성(GPT Image 2) · 내 ChatGPT 구독</div></div>' + pill(cState[0], cState[1]) + "</div>" +
    '<div class="svb">' + (cx && cx.found ? '<div class="kvl"><span>버전</span><code>' + esc(cx.version || "-") + "</code></div>" + (cx.loggedIn ? '<p class="muted">' + (cx.account ? esc(cx.account) + " 계정으로 로그인됨 · " : "") + '기획 담당으로 쓰거나, 생성할 때 이미지 생성 도구로 고를 수 있습니다.</p>' : '<p class="muted">[ChatGPT 로그인]을 누르면 브라우저가 열립니다. ChatGPT 계정으로 로그인하면 자동으로 연결됩니다.</p>')
      : '<p class="muted">[설치]를 누르면 ChatGPT 연결 도구(Codex)를 자동으로 설치합니다. ChatGPT 구독으로 돌아가며 API 요금은 따로 들지 않습니다.</p>') + "</div>" +
    '<div class="svf">' + (cx && cx.found && cx.loggedIn ? useBtn("codex") : cx && cx.found ? btn("ChatGPT 로그인", "genCodexLogin", { ic: "arrow" }) + btn("상태 새로고침", "genCodexRefresh", { cls: "small" }) : btn("설치", "genCodexInstall", { ic: "arrow" }) + btn("수동 설치 방법", "genCodexHelp", { cls: "small" })) + "</div></div>";
  const pr = GEN.progress && (!GEN.progress.project || !S.cur || GEN.progress.project === S.cur.id) ? GEN.progress : null;
  const running = isRunning(), planning = g.state && g.state.planning;
  const now = '<div class="card nowc">' + (running ? '<div class="nwh"><span class="spin"></span><b>생성 중</b>' + (pr ? '<span class="muted">' + pr.n + " / " + pr.total + "</span>" : "") + "</div>" +
    (pr ? '<div class="bar"><i data-w="' + Math.round((pr.n - 1) / pr.total * 100) + '"></i></div><div class="muted">' + esc(pr.label) + "</div>" : "")
    : planning ? '<div class="nwh"><span class="spin"></span><b>기획 담당 작업 중</b><span class="muted">' + esc(planning) + "</span></div>"
      : '<div class="nwh"><span class="dot"></span><b>대기 중</b><span class="muted">컷에서 생성하거나 기획을 맡기면 여기에 진행 상황이 나옵니다.</span></div>') + "</div>";
  setTimeout(() => document.querySelectorAll(".bar i[data-w]").forEach((e) => { e.style.width = e.dataset.w + "%"; }), 0);
  const log = '<div class="sect"><h2>작업 기록</h2><div class="card logc" id="genLog">' + logHtml(40) + "</div></div>";
  if (S.cur && !GEN.diag && !GEN.diagLoading) { GEN.diagLoading = true; call("diag:list", { id: S.cur.id }).then((d) => { GEN.diag = d; if (!GEN.check && d.check) GEN.check = d.check; }).catch(() => {}).finally(() => { GEN.diagLoading = false; if (S.tab === "queue") render(); }); }
  const chk = GEN.check;
  const checkCard = '<div class="sect"><div class="sh"><h2>Flow 점검</h2>' + btn("점검 실행", "genFlowCheck", { ic: "refresh", cls: "small", title: "생성하지 않고 로그인·모델·버튼·업로드·다운로드 메뉴를 확인합니다" }) + "</div>" +
    (chk ? '<div class="card checks">' + chk.checks.map((c) => '<div class="ck ' + (c.ok ? "ok" : "bad") + '">' + (c.ok ? ico("check") : ico("x")) + "<b>" + esc(c.name) + "</b><span>" + esc(c.detail || "") + "</span></div>").join("") + '<div class="muted">' + esc(chk.at || "") + "</div></div>"
      : '<div class="card muted">생성이 안 될 때 먼저 점검을 실행해 보세요. 크레딧을 쓰지 않습니다.</div>') + "</div>";
  const dg = (GEN.diag && GEN.diag.items) || [];
  const diagSec = '<div class="sect"><div class="sh"><h2>진단 기록 <span class="muted">실패할 때 Flow 화면을 자동으로 저장합니다</span></h2></div>' +
    (dg.length ? '<div class="diags">' + dg.slice(0, 6).map((d) => '<div class="dg">' + (d.url ? '<img src="' + esc(d.url) + '" alt="" data-act="genDiagOpen" data-name="' + esc(d.name) + '">' : "") +
      '<div class="dgb"><div class="st1">' + esc(d.name.replace(/^\d{6}_\d{6}_/, "")) + '</div><div class="muted">' + esc((d.at || "").replace("T", " ").slice(0, 19)) + (d.step ? " · " + esc(d.step) : "") + "</div>" + (d.error ? '<div class="dge">' + esc(d.error) + "</div>" : "") +
      btn("AI에게 원인 묻기", "genAskDiag", { cls: "small accent", ic: "chat", data: { name: d.name } }) + "</div></div>").join("") + "</div>"
      : '<div class="card muted">아직 진단 기록이 없습니다.</div>') + "</div>";
  const vnow = G().video && G().video.running ? '<div class="card nowc"><div class="nwh"><span class="spin"></span><b>영상 만드는 중</b><span class="muted">채택 컷 화면 아래 영상에서 확인</span></div></div>' : "";
  // 담당 AI 정하기: 기획 담당(기획안·장면·프롬프트) · 플로우 데스크 담당(채팅 지시 해석·진행) — 각각 Claude · ChatGPT · Gemini
  const adE = (p && p.adEngine) || eng, names = { claude: "Claude", codex: "ChatGPT", gemini: "Gemini" };
  const segRow = (label, cur, act, hint) => '<div class="engrow"><div><b>' + label + '</b><span class="muted">' + hint + '</span></div><div class="seg">' + Object.entries(names).map(([k, l]) => '<button class="' + (cur === k ? "on" : "") + '" data-act="' + act + '" data-e="' + k + '">' + l + "</button>").join("") + "</div></div>";
  const engCard = '<div class="card engcard"><div class="ch">담당 AI</div>' + segRow("기획 담당", eng, "genEngine", "기획안 · 장면 · 프롬프트") + segRow("플로우 데스크", adE, "wcEngine", "채팅 지시를 이해하고 진행 · 채팅창에서도 바꿀 수 있어요") +
    '<div class="engrow"><div><b>플로우 데스크 모델</b><span class="muted">고른 AI 안에서 쓸 모델</span></div>' + btn((typeof adEngLabel === "function" ? adEngLabel() : names[adE]) + " — 바꾸기", "wcEngMenu", { cls: "small" }) + "</div></div>";
  return engCard + '<div class="three">' + flowCard + plCard + cxCard + "</div>" + (typeof sitesCards === "function" ? sitesCards() : "") + checkCard + (S.cur ? diagSec : "");
}
// ---------- 02 생성: 장면별로 만든 영상·이미지 목록 ----------
// 04 영상: 채택 컷이 있거나 영상이 있는 장면만, 영상 중심으로
function tabVideos() { return tabVideosPage(); }
function tabQueue(videoOnly) {
  const g = G();
  const pr = GEN.progress && (!GEN.progress.project || !S.cur || GEN.progress.project === S.cur.id) ? GEN.progress : null;
  const running = isRunning(), planning = g.state && g.state.planning, vrun = !!(g.video && g.video.running);
  const now = running || planning || (vrun && !videoOnly) ? '<div class="card nowc">' + (running ? '<div class="nwh"><span class="spin"></span><b>이미지 생성 중</b>' + (pr ? '<span class="muted">' + pr.n + " / " + pr.total + " · " + esc(pr.label || "") + "</span>" : "") + "</div>" : "") +
    (vrun && !videoOnly ? '<div class="nwh"><span class="spin"></span><b>영상 만드는 중</b><span class="muted">' + esc((g.video && g.video.label) || "") + "</span></div>" : "") +
    (planning ? '<div class="nwh"><span class="spin"></span><b>기획 담당 작업 중</b><span class="muted">' + esc(planning) + "</span></div>" : "") + "</div>" : "";
  const f = GEN.qf || "all";
  const live = videoOnly && GEN.vLive ? GEN.vLive : new Set();
  const items = g.items.filter((it) => (!videoOnly || (it.videos || []).length || it.results.some((r) => isA(r)) || live.has(it.id)) && (f === "all" ? true : f === "vid" ? (it.videos || []).length : f === "pick" ? (it.videos || []).some((v) => v.aFile) : !(it.videos || []).length));
  const nV = g.items.reduce((n, it) => n + (it.videos || []).length, 0), nA = g.items.filter((it) => (it.videos || []).some((v) => v.aFile)).length;
  const tabs = '<div class="qtabs">' + [["all", "전체 " + g.items.length], ["vid", "영상 있는 장면"], ["pick", "채택 영상 " + nA], ["none", "아직 영상 없음"]].map(([k, l]) => '<button class="qt' + (f === k ? " on" : "") + '" data-act="genQf" data-f="' + k + '">' + esc(l) + "</button>").join("") +
    '<span class="muted">영상 ' + nV + "개 · 장면 " + g.items.length + "개</span></div>";
  const rows = items.map((it) => {
    const i = g.items.indexOf(it);
    const vids = (it.videos || []).slice().reverse();
    const aImg = it.results.slice().reverse().find((r) => isA(r)) || it.results.slice().reverse().find((r) => r.liked) || it.results[it.results.length - 1];
    const aRes = it.results.slice().reverse().find((r) => isA(r)), hasA = !!aRes;
    return '<div class="qscene"><div class="qsh"><span class="sno">' + String(i + 1).padStart(2, "0") + '</span><b>' + esc(it.title || "제목 없음") + "</b>" +
      '<span class="muted">이미지 ' + it.results.length + " · 영상 " + vids.length + (vids.some((v) => v.aFile) ? " · 채택 ✓" : "") + "</span><span class=\"grow\"></span>" +
      btn("컷 열기", "genOpenScene", { cls: "small ghost", data: { id: it.id } }) +
      (hasA ? btn(vids.length ? "영상 더 만들기" : "영상 만들기", "genVideo", { cls: "small" + (vids.length ? "" : " primary"), ic: "play", data: { item: it.id, media: aRes.mediaId } }) : '<span class="muted small">이미지를 채택하면 영상을 만들 수 있어요</span>') + "</div>" +
      '<div class="qstrip">' + (aImg && aImg.url ? '<div class="qimg"><img src="' + esc(aImg.url) + '" alt="" data-act="genGallery" data-item="' + it.id + '" data-media="' + esc(aImg.mediaId) + '" title="이 장면 이미지 ' + it.results.length + '장 모두 보기"><div class="qil"><span>' + (aImg.aFile ? "채택 이미지" : "이미지") + (it.results.length > 1 ? " · 1/" + it.results.length : "") + '</span>' +
        (it.results.length > 1 ? '<button class="ib" data-act="genGallery" data-item="' + it.id + '" title="이 장면 이미지 ' + it.results.length + '장 모두 보기">' + ico("grid") + "</button>" : "") +
        '<button class="ib del" data-act="genTrash" data-item="' + it.id + '" data-media="' + esc(aImg.mediaId) + '" title="이 이미지 삭제 — 휴지통으로 (되돌릴 수 있음)">' + ico("trash") + "</button></div></div>" : "") +
      (live.has(it.id) ? '<div class="vcard making"><div class="vplay"><span class="spin"></span><span>영상 만드는 중…</span></div><div class="vb muted">완성되면 여기에 바로 나타나요</div></div>' : "") + (vids.length ? vids.map((v) => videoCard(it, v)).join("") : live.has(it.id) ? "" : '<div class="qempty muted">아직 만든 영상이 없어요</div>') + "</div></div>";
  }).join("");
  const log = '<details class="sect qlog"><summary>작업 기록</summary><div class="card logc" id="genLog">' + logHtml(40) + "</div></details>";
  return now + tabs + (rows || '<div class="card muted">해당하는 장면이 없어요.</div>') + log;
}
function logHtml(n) {
  return GEN.log.length ? GEN.log.slice(-n).reverse().map((l) => '<div class="lg' + (l.error ? " err" : "") + '"><time>' + esc(l.t) + "</time><span>" + esc(l.msg) + "</span></div>").join("") : '<div class="muted">아직 기록이 없습니다.</div>';
}

// 만든 시각을 짧게: "2026. 12. 8. 18시 31분 57초" → "12.8 18:31"
function shortAt(at) {
  const t = String(at || "");
  const m = /(\d{1,2})\.\s*(\d{1,2})\.\s*(?:(오전|오후)\s*)?(\d{1,2})(?:시\s*|:)(\d{1,2})/.exec(t.replace(/^\d{4}\.\s*/, ""));
  if (!m) return t.replace(/^\d{4}\.\s*/, "").slice(0, 12);
  let h = Number(m[4]); if (m[3] === "오후" && h < 12) h += 12; if (m[3] === "오전" && h === 12) h = 0;
  return m[1] + "." + m[2] + " " + String(h).padStart(2, "0") + ":" + String(m[5]).padStart(2, "0");
}
// ---------- 후보 ----------
function candCard(it, r) {
  const k = it.id + "|" + r.mediaId, picked = GEN.candSel && GEN.candSel.has(k);
  return '<div class="cand' + (isA(r) ? " a" : r.liked ? " liked" : "") + (picked ? " picked" : "") + '">' +
    (GEN.candSel ? '<button class="csel' + (picked ? " on" : "") + '" data-act="genCandPick" data-k="' + esc(k) + '" title="선택">' + ico("check") + "</button>" : "") +
    '<div class="cimg" data-act="genZoom" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '">' + (r.url ? '<img src="' + esc(r.url) + '" alt="" loading="lazy">' : '<span class="muted">파일 없음</span>') +
    '<div class="ctags">' + (r.aiPick && !isA(r) ? '<span class="pill aipick" title="' + esc(r.aiPick) + '">AI 추천</span>' : "") + (r.dirReject && !r.aFile ? '<span class="pill dirx" title="' + esc(r.dirReject) + '">디렉션 위반</span>' : "") + (r.aFile ? pill("채택 컷", "pink") : r.aPick ? pill("채택 · 원본 대기", "pink") : r.liked ? pill("좋음", "ok") : "") + (r.variant ? pill(r.variant, "dark") : "") + "</div></div>" +
    '<div class="cbar"><span class="muted">R' + (r.round || 1) + " · " + esc(shortAt(r.at)) + "</span><span class=\"grow\"></span>" +
    '<button class="ib' + (r.liked ? " on" : "") + '" data-act="genLike" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '" title="' + (r.liked ? "좋음 취소" : "좋음 — 다음 라운드에 반영 (Flow에는 표시 안 함)") + '">' + ico("thumb") + "</button>" +
    (r.aFile ? '<button class="ib a on" data-act="genUnA" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '" title="채택 취소 (받아 둔 파일은 보관)">' + ico("heart") + "</button>"
      : '<button class="ib a' + (r.aPick ? " on" : "") + '" data-act="genPick" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '" title="' + (r.aPick ? "채택 취소" : "채택 컷으로 모으기 — 원본(하트·고화질)은 영상으로 넘어갈 때 받아요") + '">' + ico("heart") + "</button>") +
    '<button class="ib" data-act="genVideo" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '" title="이 이미지로 영상 만들기 — Flow Veo 3.1 Lite / Runway">' + ico("film") + "</button>" +
    '<button class="ib del" data-act="genTrash" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '" title="삭제 — 휴지통으로 (되돌릴 수 있음)">' + ico("trash") + "</button>" +
    "</div></div>";
}
function tabCands() {
  const g = G();
  const res = allResults();
  if (!res.length) return emptyState("아직 후보가 없습니다", "컷에서 생성하면 결과가 여기에 모입니다.", btn("컷으로", "tab", { cls: "primary", data: { tab: "scenes" } }));
  const filt = '<div class="filters"><select id="candScene"><option value="">모든 컷</option>' + g.items.filter((x) => x.results.length).map((x) => '<option value="' + x.id + '"' + (GEN.candScene === x.id ? " selected" : "") + ">" + esc(x.title) + "</option>").join("") + "</select>" +
    '<div class="seg">' + [["final", "최종만"], ["", "전체"], ["ai", "AI 추천"], ["liked", "좋음"], ["acut", "채택 컷"]].map(([k, l]) => '<button data-act="genCandOnly" data-k="' + k + '" class="' + (GEN.candOnly === k ? "on" : "") + '">' + l + "</button>").join("") + "</div>" +
    (res.some((x) => x.r.aiPick && !isA(x.r)) ? btn("AI 추천 " + res.filter((x) => x.r.aiPick && !isA(x.r)).length + "장 모두 채택 컷으로", "genAiConfirm", { ic: "heart", cls: "small accent", title: "채택 컷에 모아요 — 원본은 영상으로 넘어갈 때 받아요" }) : "") +
    (res.some((x) => x.r.aPick && !x.r.aFile) ? btn("채택 컷 원본 받기 " + res.filter((x) => x.r.aPick && !x.r.aFile).length + "장", "genFinalizeA", { ic: "down", cls: "small ghost", title: "영상 없이 이미지로 쓸 때: Flow 하트 + 고화질로 한 장씩 받아 01_concept에 정리" }) : "") +
    '<span class="muted">좋음 ' + res.filter((x) => x.r.liked).length + " · 채택 컷 " + res.filter((x) => isA(x.r)).length + " · 전체 " + res.length + "</span>" +
    '<span class="grow"></span>' + (GEN.candSel ? '<span class="muted">' + GEN.candSel.size + "장 선택</span>" + btn("선택 삭제", "genTrashSel", { ic: "trash", cls: "small danger" }) + btn("선택 끝", "genSelMode", { cls: "small ghost" })
      : btn("여러 장 선택", "genSelMode", { ic: "check", cls: "small ghost" })) + "</div>";
  const groups = g.items.filter((it) => it.results.length && (!GEN.candScene || GEN.candScene === it.id)).map((it) => {
    let rs = it.results.slice().reverse();
    if (GEN.candOnly === "final") rs = finalOf(it);
    if (GEN.candOnly === "liked") rs = rs.filter((r) => r.liked || r.aFile);
    if (GEN.candOnly === "acut") rs = rs.filter((r) => isA(r));
    if (GEN.candOnly === "ai") rs = rs.filter((r) => r.aiPick);
    if (!rs.length) return "";
    const likedN = it.results.filter((r) => r.liked).length;
    return '<section class="cgroup"><div class="cgh"><div><b>' + esc(it.title) + "</b> " + stageTrack(it) + ' <span class="muted">R' + it.round + " · " + it.results.length + "장</span></div>" +
      '<div class="row">' + (likedN && !it.results.some((r) => isA(r)) ? btn("좋음 " + likedN + "장으로 다듬기", "genPlan", { ic: "wand", cls: "accent small", data: { task: "refine", item: it.id } }) : "") +
      (it.results.some((r) => r.liked || r.aFile) && it.results.some((r) => !r.liked && !r.aFile) ? btn("좋음·채택 컷 빼고 정리", "genTrashRest", { ic: "trash", cls: "ghost small", data: { id: it.id }, title: "좋음이나 채택 컷이 아닌 이 컷의 후보를 휴지통으로" }) : "") +
      btn("컷 열기", "genOpenScene", { cls: "ghost small", data: { id: it.id } }) + "</div></div>" +
      '<div class="cgrid">' + rs.map((r) => candCard(it, r)).join("") + "</div></section>";
  }).join("");
  return filt + (groups || '<div class="card muted">조건에 맞는 후보가 없습니다.</div>');
}
document.addEventListener("change", (e) => { if (e.target.id === "candScene") { GEN.candScene = e.target.value; render(); } });

// ---------- 채택 컷 ----------
function tabAcuts() {
  // 채택 컷 보드: 후보에서 채택한 컷을 장면 순서대로 모아, 어떤 과정(라운드·좋음)을 거쳐 골랐는지 함께 보여 준다.
  // 원본(Flow 하트·고화질)은 영상으로 넘어갈 때 받는다 — 여기선 후보 이미지 그대로 보여 준다
  const g = G(), vsec = typeof videoSection === "function" ? videoSection() : "";
  const rows = (g.items || []).map((it, i) => ({ it, i, a: it.results.filter(isA).reverse() })).filter((x) => x.a.length);
  if (!rows.length) return emptyState("아직 채택한 컷이 없어요", "후보에서 하트를 누르면 여기로 모여요. 원본(하트·고화질)은 영상으로 넘어갈 때 한 장씩 받아요.", btn("후보 보기", "pickSub", { cls: "primary", data: { s: "cands" } })) + vsec;
  const wait = rows.reduce((n, x) => n + x.a.filter((r) => !r.aFile).length, 0);
  const head = '<div class="abhead"><span class="muted">장면 ' + rows.length + "개 · 채택 " + rows.reduce((n, x) => n + x.a.length, 0) + "장" + (wait ? " · 원본 대기 " + wait + "장 (영상으로 넘어갈 때 받아요)" : " · 원본 모두 받음") + "</span>" +
    (wait ? btn("지금 원본 받기", "genFinalizeA", { ic: "down", cls: "small ghost", title: "영상 없이 이미지로 쓸 때: Flow 하트 + 고화질로 한 장씩 받아 01_concept에 정리" }) : "") + "</div>";
  const card = ({ it, i, a }) => {
    const r = a[0], trail = it.results.filter((x) => x !== r && (x.liked || x.round !== r.round)).slice(-8);
    const rounds = [...new Set(it.results.map((x) => Number(x.round) || 1))].sort((p, q) => p - q);
    return '<section class="abrow"><div class="abn">' + String(i + 1).padStart(2, "0") + "</div>" +
      '<div class="abmain"><div class="cimg" data-act="genZoom" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '"><img src="' + esc(r.fitUrl || r.aUrl || r.url) + '" alt="">' +
      '<div class="ctags">' + (r.aFile ? pill("원본 받음", "ok") : pill("원본 대기", "pink")) + "</div></div></div>" +
      '<div class="abinfo"><div class="st1">' + esc(it.title) + '</div><div class="muted">' + esc(r.model || "") + " · R" + (r.round || 1) + (r.variant ? " · " + esc(r.variant) : "") + "</div>" +
      '<div class="abpath muted">과정: ' + rounds.map((n) => "R" + n + " " + it.results.filter((x) => (Number(x.round) || 1) === n).length + "장").join(" → ") + " → 채택</div>" +
      (trail.length ? '<div class="abtrail">' + trail.map((x) => '<img src="' + esc(x.url) + '" alt="" title="R' + (x.round || 1) + (x.liked ? " · 좋음" : "") + '" data-act="genZoom" data-item="' + it.id + '" data-media="' + esc(x.mediaId) + '"' + (x.liked ? ' class="lk"' : "") + ">").join("") + "</div>" : "") +
      (a.length > 1 ? '<div class="muted">이 장면에 채택 ' + a.length + "장</div>" : "") +
      '<div class="row">' + btn("영상 만들기", "genVideo", { ic: "film", cls: "small", data: { item: it.id, media: r.mediaId }, title: r.aFile ? "" : "영상 전에 원본을 먼저 받아요" }) +
      (r.aFile ? btn("파일 위치", "genShow", { cls: "ghost small", data: { path: projPath("01_concept", r.aFile) } }) : btn("채택 취소", "genPick", { cls: "ghost small", data: { item: it.id, media: r.mediaId } })) + "</div></div></section>";
  };
  return head + '<div class="abboard">' + rows.map(card).join("") + "</div>" + vsec;
}

// ---------- 납품 ----------
function tabDeliver() {
  const g = G();
  const acuts = allResults().filter((x) => x.r.aFile);
  const specs = g.specs && g.specs.length ? g.specs : SPEC_PRESETS;
  return '<div class="two wideL"><div class="card"><div class="ch">채택 컷 고르기 <em>' + acuts.length + "장</em></div>" +
    (acuts.length ? '<div class="pickg">' + acuts.map(({ it, r }) => '<label class="pk"><input type="checkbox" class="gacut" value="' + esc(r.aUrl) + '" data-name="' + esc(it.title) + '"><img src="' + esc(r.aUrl || r.url) + '" alt=""><span>' + esc(it.title) + "</span></label>").join("") + "</div>"
      : '<p class="muted">아직 채택 컷이 없습니다.</p>') + "</div>" +
    '<div class="card"><div class="ch">규격</div><label class="f"><span>프리셋</span><select id="gSpec">' + specs.map((s, i) => '<option value="' + i + '">' + esc(s.name) + "</option>").join("") + "</select></label>" +
    '<div class="cols"><label class="f"><span>가로 px</span><input id="gW" type="number" value="' + specs[0].w + '"></label><label class="f"><span>세로 px</span><input id="gH" type="number" value="' + specs[0].h + '"></label></div>' +
    '<label class="f"><span>와이드 이음 부드럽게 (px)</span><input id="gBlend" type="number" value="120"></label>' +
    '<div class="stack">' + btn("고른 채택 컷 각각 규격 맞추기", "genOutFit", { ic: "image", cls: "primary" }) + btn("고른 채택 컷 가로로 이어붙이기", "genOutStrip", { ic: "board", title: "화면 순서대로 이어 붙이고 경계를 부드럽게 섞습니다" }) + "</div>" +
    '<p class="muted">16:9 이미지 2~3장으로 13680×540을 채우면 위아래가 많이 잘립니다. 와이드는 컷을 여러 장 만들어 이어 붙이세요.</p></div></div>' +
    '<div class="sect"><h2>05_delivery <span class="muted">' + (g.outputs || []).length + "개</span></h2>" +
    ((g.outputs || []).length ? '<div class="outs">' + g.outputs.map((o) => '<div class="out" data-act="genShow" data-path="' + esc(o.path) + '"><img src="' + esc(o.url) + '" alt=""><span>' + esc(o.name) + "</span></div>").join("") + "</div>" : '<div class="card muted">아직 딜리버리 파일이 없습니다.</div>') + "</div>";
}

function emptyState(t, d, actions) { return '<div class="empty"><div class="et">' + esc(t) + '</div><p class="muted">' + esc(d) + '</p><div class="row">' + actions + "</div></div>"; }

// ---------- live updates ----------
window.onGenEvent = (d) => {
  if (d.notice) toast(d.notice, true);
  if (d.log) {
    const nw = new Date(), two = (x) => String(x).padStart(2, "0");
    GEN.log.push({ t: two(nw.getHours()) + ":" + two(nw.getMinutes()) + ":" + two(nw.getSeconds()), msg: d.log, error: d.error });
    const m = /^\((\d+)\/(\d+)\)\s*(.*)$/.exec(d.log);
    if (m) GEN.progress = { n: Number(m[1]), total: Number(m[2]), label: m[3], project: d.project };
    if (d.done) { GEN.progress = null; toast(d.log, d.error); }
    const box = document.getElementById("genLog");
    if (box) box.innerHTML = logHtml(40);
  }
  if (S.cur && S.view === "project") {
    clearTimeout(GEN.reloadTimer);
    GEN.reloadTimer = setTimeout(refreshGen, d.changed || d.done ? 400 : 1200);
  }
};
// 스토리보드·생성·고르기 화면: 5초마다 바뀐 것이 있는지 보고 바로 반영 (다른 사람·다른 창에서 바꾼 것도)
const genSig = (g) => { try { return JSON.stringify((g.items || []).map((x) => [x.id, x.title, x.desc, x.prompt, x.status, x.stage, (x.results || []).length, (x.results || []).filter((r) => r.aFile || r.liked).length, (x.videos || []).length])) + "|" + JSON.stringify((g.bible || {}).summary || "") + (g.bible && g.bible.locked ? 1 : 0); } catch { return ""; } };
setInterval(async () => {
  if (!S.cur || S.view !== "project" || !["scenes", "queue", "pick", "acuts", "setup", "videos"].includes(S.tab) || document.hidden) return;
  const fresh = await call("gen:read", { id: S.cur.id }).catch(() => null);
  if (fresh && S.gen && genSig(fresh) !== genSig(S.gen)) refreshGen();
}, 5000);
ACT.genRefresh = async () => { await refreshGen(); toast("최신 내용으로 새로 불러왔어요."); };
// pull the latest; keep what the user is typing (then only the sidebar badges refresh)
async function refreshGen() {
  if (!S.cur) return;
  const fresh = await call("gen:read", { id: S.cur.id }).catch(() => null);
  if (!fresh) return;
  // 본문 입력칸에서 글을 쓰는 중일 때만 화면을 통째로 다시 그리지 않는다 (채팅 입력칸은 상관없음 → 새 이미지가 바로 보이게)
  const ae = document.activeElement;
  const typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !(ae.closest && ae.closest("#wchat, #modal")) && ae.type !== "checkbox";
  if (fresh.state && fresh.state.progress) GEN.progress = Object.assign({ project: S.cur.id }, fresh.state.progress);
  if (!typing || !S.gen) { S.gen = fresh; render(); return; }
  for (const f of fresh.items) {
    const mine = S.gen.items.find((x) => x.id === f.id);
    if (mine) Object.assign(mine, { results: f.results, status: f.status, error: f.error, stage: f.stage });
  }
  if (fresh.state && fresh.state.progress && !GEN.progress) GEN.progress = Object.assign({ project: S.cur.id }, fresh.state.progress);
  S.gen.state = fresh.state; S.gen.refChoices = fresh.refChoices; S.gen.outputs = fresh.outputs;
  $("#side").innerHTML = sideHtml();
}

// ---------- dialogs ----------
const FLOW_MODELS = [
  { id: "Nano Banana 2.1", desc: "기본 · 빠르고 안정적", def: true },
  { id: "Nano Banana 3", desc: "최신 · 2K 바로 생성 · 투명 컷·물체 편집" },
  { id: "Nano Banana 2 Lite", desc: "가장 빠름 · 가볍게 탐색할 때" },
];
// 자동 업데이트: Flow 화면에서 읽은 모델 목록으로 선택지를 맞춘다 (새 모델은 바로 추가, 없어진 모델은 빠짐)
window.applyCaps = function (c) {
  window.CAPS = c;
  const list = c && c.tools && c.tools.flow && c.tools.flow.imageModels;
  if (!Array.isArray(list) || !list.length) return;
  const old = new Map(FLOW_MODELS.map((x) => [x.id, x]));
  FLOW_MODELS.splice(0, FLOW_MODELS.length, ...list.filter((x) => /^Nano Banana/i.test(x)).map((id) => old.get(id) || { id, desc: "새 모델 · 자동 업데이트로 추가됨" }));
  const vl = c.tools.flow.videoModels;
  if (Array.isArray(vl) && vl.length && typeof VID_MODELS !== "undefined") { const ov = new Map(VID_MODELS.map((x) => [x.id, x])); VID_MODELS.splice(0, VID_MODELS.length, ...vl.filter((x) => /^(Veo|Omni|Gemini Omni)/i.test(x)).map((id) => ov.get(id) || { id, desc: "새 모델 · 자동 업데이트로 추가됨" })); if (!VID_MODELS.some((x) => x.def) && VID_MODELS[0]) (VID_MODELS.find((x) => x.id === "Veo 3.1 Lite") || VID_MODELS[0]).def = true; }
  if (!FLOW_MODELS.some((x) => x.def) && FLOW_MODELS[0]) (FLOW_MODELS.find((x) => x.id === "Nano Banana 2.1") || FLOW_MODELS[0]).def = true;
};
setTimeout(() => call("caps:get").then(window.applyCaps).catch(() => {}), 1500);
const GPT_MODELS = [{ id: "GPT Image 2", desc: "ChatGPT 구독 · 한 장에 1~3분", def: true }];
const GEM_MODELS = [{ id: "Gemini 앱 이미지", desc: "구글 구독 · Gemini 앱의 이미지 생성(Nano Banana) · 한 장에 1~2분", def: true }];
function genRunDialog(items) {
  return new Promise((resolve) => {
    const b = G().bible, cx = GEN.planner && GEN.planner.codex;
    const gptOk = !!(cx && cx.found && cx.loggedIn);
    // 설정에서 한 번 정해 둔 기본 도구·모델로 연다 (바꾸기를 눌러야 고르는 칸이 펼쳐짐)
    let tool = (S.settings && S.settings.imgTool) || "flow";
    if (tool === "codex" && !gptOk) tool = "flow";
    let fModel = FLOW_MODELS.some((x) => x.id === (S.settings && S.settings.flowModel)) ? S.settings.flowModel : FLOW_MODELS[0].id;
    const rows = items.map((it, i) => {
      const vs = it.stage === "탐색" ? it.variants.filter((v) => v.on) : [];
      const prompts = vs.length ? vs.map((v) => '<div class="pr"><b>' + esc(v.label) + "</b>" + esc(v.prompt) + "</div>").join("") : '<div class="pr"><b>프롬프트</b>' + esc(it.prompt) + "</div>";
      return '<div class="conf"><div class="cfh"><span class="sno">' + String(i + 1).padStart(2, "0") + "</span><b>" + esc(it.title || "제목 없음") + "</b>" + pill(it.stage + " R" + it.round) + '<span class="grow"></span><span class="muted">' + runsOf(it) + "번</span></div>" +
        '<div class="cfd">' + esc(it.desc || "") + "</div>" + prompts +
        '<div class="muted">레퍼런스 · ' + (it.refs.length ? it.refs.map(esc).join(", ") : "없음") + (b.locked && it.useBible !== false ? " + 바이블 스타일" : "") + "</div></div>";
    }).join("");
    const total = items.reduce((n, it) => n + runsOf(it), 0);
    const m = dialogBox("<h2>생성할까요?</h2>" +
      '<div class="tsum" id="gSum"></div><div class="tsel collapsed" id="gSel">' +
      '<div class="toolpick"><button class="tp' + (tool === "flow" ? " on" : "") + '" data-tool="flow"><b>Google Flow</b><span id="gFlowSub">' + esc(fModel) + '</span></button>' +
      '<button class="tp' + (gptOk ? "" : " off") + (tool === "codex" ? " on" : "") + '" data-tool="codex"' + (gptOk ? "" : ' title="설정 > AI 연결에서 ChatGPT(Codex)를 연결하세요"') + "><b>ChatGPT</b><span>GPT Image 2 · " + (gptOk ? "내 구독" : "연결 필요") + "</span></button>" +
      '<button class="tp' + (tool === "gemini" ? " on" : "") + '" data-tool="gemini"><b>Gemini</b><span>내 구글 구독 · 창에서 로그인</span></button>' +
      '<button class="tp' + (tool === "higgsfield" ? " on" : "") + '" data-tool="higgsfield"><b>Higgsfield</b><span>웹 구독 크레딧 · 모든 모델</span></button></div>' +
      '<div class="mdlpick" id="gModels"></div></div>' +
      '<p class="sub" id="gToolNote"></p>' +
      '<div class="gwhere" id="gWhere">' + flowWinHtml() + "</div>" +
      (b.locked ? '<div class="note">' + ico("lock") + "<div>스타일 방향 적용 — 각 프롬프트 끝에 붙습니다<br><code>" + esc(b.promptCore) + "</code></div></div>" : '<div class="note err">스타일 방향이 확정되지 않아 컷마다 톤이 달라질 수 있습니다.</div>') +
      '<div class="confs">' + rows + "</div>" +
      '<div class="row end"><button class="btn" id="gNo">취소</button><button class="btn primary" id="gYes">' + ico("play") + "생성 시작 · " + total + "번</button></div>", "wide");
    let hfp = null;
    const yesState = () => { const y = $("#gYes", m); if (!y) return; const isHf = tool === "higgsfield", est = isHf && hfp ? hfp.est : null;
      const noWin = tool === "flow" && !G().flowUrl;
      y.disabled = noWin || (isHf && (!hfp || !hfp.model || (hfp.busy) || (est && !est.ok)));
      y.title = noWin ? "이 프로젝트의 Flow 생성 창을 먼저 정해 주세요" : isHf && (!hfp || !hfp.model) ? "Higgsfield 모델을 고르세요" : "";
      if (!y.dataset.base) y.dataset.base = y.innerHTML;
      y.innerHTML = isHf && hfp && hfp.model ? (est && est.ok ? "생성하기 · 총 " + Number(est.total).toLocaleString() + " 크레딧" : hfp.busy ? "크레딧 조회 중…" : est ? "생성할 수 없어요 · 위 카드 확인" : "위에서 크레딧을 먼저 조회하세요") : y.dataset.base;
      if (isHf && hfp && hfp.model && !est && !hfp.busy) y.disabled = true; };
    const TN = { flow: "Google Flow", codex: "ChatGPT", gemini: "Gemini", higgsfield: "Higgsfield" };
    const summary = () => { const md = tool === "flow" ? fModel : tool === "higgsfield" ? (hfp && hfp.model) || (S.settings && S.settings.hfImageModel) || "모델 미정" : tool === "gemini" ? GEM_MODELS[0].id : GPT_MODELS[0].id;
      const open = !$("#gSel", m).classList.contains("collapsed");
      $("#gSum", m).innerHTML = '<span class="muted">도구 · 모델</span><b>' + esc(TN[tool] + " · " + md) + '</b><button class="btn small ghost" id="gSw">' + (open ? "접기" : "바꾸기") + "</button>";
      $("#gSw", m).onclick = () => { $("#gSel", m).classList.toggle("collapsed"); summary(); }; };
    const models = () => {
      setTimeout(summary, 0);
      if (tool === "higgsfield") { hfp = modelPicker($("#gModels", m), { site: "hf", kind: "image", model: (S.settings && S.settings.hfImageModel) || "", count: total, projectId: S.cur && S.cur.id, onPick: () => { yesState(); summary(); }, onEstimate: yesState }); yesState(); return; }
      yesState();
      const list = tool === "flow" ? FLOW_MODELS : tool === "gemini" ? GEM_MODELS : GPT_MODELS;
      const cur = tool === "flow" ? fModel : list[0].id;
      $("#gModels", m).innerHTML = '<span class="mdlh">모델</span>' + list.map((x) => '<button class="mdl' + (x.id === cur ? " on" : "") + '" data-model="' + esc(x.id) + '"><b>' + esc(x.id) + (x.def ? " <em>기본</em>" : "") + "</b><span>" + esc(x.desc) + "</span></button>").join("") +
        (tool === "codex" ? '<span class="mdlnote">ChatGPT(Codex)로는 GPT Image 2만 쓸 수 있어요.</span>' : tool === "gemini" ? '<span class="mdlnote">Gemini 앱이 고르는 이미지 모델로 그립니다. 결과는 이 PC에 바로 저장되고, 채택 컷은 그 파일을 그대로 씁니다(Flow 하트·2K 없음).</span>' : fModel !== FLOW_MODELS[0].id ? '<span class="mdlnote warn">기본(Nano Banana 2.1)이 아닌 모델이에요. 생성 시작을 누르면 Flow 창의 모델을 ' + esc(fModel) + "로 바꿔서 그립니다.</span>" : "");
      m.querySelectorAll(".mdl").forEach((b3) => (b3.onclick = () => { if (tool !== "flow") return; fModel = b3.dataset.model; $("#gFlowSub", m).textContent = fModel; models(); note(); }));
    };
    const note = () => {
      $("#gToolNote", m).textContent = tool === "flow"
        ? "Google Flow · " + fModel + " · 한 번에 하나씩 순서대로 · 총 " + total + "번 요청 · 요청마다 Flow 설정의 x 숫자만큼 결과가 나옵니다. 크레딧은 Flow 화면 표시 기준입니다."
        : tool === "higgsfield" ? "Higgsfield (전용 크롬 창의 Higgsfield 탭, 웹 구독 크레딧) · 총 " + total + "장 · 한 장씩 순서대로 · 생성 직전에 화면의 크레딧을 다시 읽어, 확인한 금액보다 비싸거나 잔액이 모자라면 멈춥니다. 결과는 이 PC에 저장되고 채택 컷은 그 파일을 씁니다."
        : tool === "gemini" ? "Gemini 앱 (전용 크롬 창의 Gemini 탭, 내 구글 구독) · 총 " + total + "장 · 한 장에 1~2분 · 구독 한도 안에서 쓰입니다. Flow 결과 레퍼런스는 저장된 미리보기 파일로 올립니다."
        : "ChatGPT · GPT Image 2 (Codex CLI, 내 ChatGPT 구독) · 총 " + total + "장 · 한 장에 1~3분 · 구독 사용 한도 안에서 쓰입니다. Flow 결과 레퍼런스는 저장된 미리보기 파일로 보냅니다.";
    };
    m.querySelectorAll(".tp").forEach((b2) => (b2.onclick = () => {
      if (b2.classList.contains("off")) return toast("ChatGPT를 쓰려면 설정 > AI 연결의 ChatGPT 카드에서 [ChatGPT 로그인]을 눌러 주세요.", true);
      tool = b2.dataset.tool; m.querySelectorAll(".tp").forEach((x) => x.classList.toggle("on", x === b2)); models(); note(); $("#gWhere", m).classList.toggle("hidden", tool !== "flow"); yesState();
    }));
    models(); note(); $("#gWhere", m).classList.toggle("hidden", tool !== "flow");
    bindFlowWin(m, yesState); yesState();
    // 기본 모델이 아직 없으면(힉스필드) 처음부터 펼쳐 둔다
    if (tool === "higgsfield" && !(S.settings && S.settings.hfImageModel)) { $("#gSel", m).classList.remove("collapsed"); summary(); }
    $("#gNo", m).onclick = () => { closeDialog(); resolve(null); };
    $("#gYes", m).onclick = () => {
      if (tool === "higgsfield") {
        if (!hfp || !hfp.model) return toast("Higgsfield 모델을 고르세요.", true);
        const est = hfp.est;
        if (!est) { const pr = hfp.estimate(); yesState(); pr.then(yesState); return; }
        if (!est.ok) return toast("Higgsfield 잔액이 모자라서 생성할 수 없어요.", true);
        closeDialog(); if (S.settings) S.settings.hfImageModel = hfp.model;
        return resolve({ tool, model: hfp.model, hfCost: est.cost });
      }
      closeDialog(); if (S.settings && tool === "flow") S.settings.flowModel = fModel; resolve({ tool, model: tool === "flow" ? fModel : tool === "gemini" ? GEM_MODELS[0].id : GPT_MODELS[0].id }); };
  });
}
function genRefDialog(current, opts) {
  opts = opts || {};
  return new Promise((resolve) => {
    const picked = new Set(current);
    const groups = {};
    for (const c of G().refChoices || []) (groups[c.group] = groups[c.group] || []).push(c);
    const body = Object.keys(groups).map((gname) => '<div class="dh">' + esc(gname) + '</div><div class="refpick" data-group="' + esc(gname) + '">' + groups[gname].map((c) =>
      '<label class="rp' + (picked.has(c.ref) ? " on" : "") + '"><input type="checkbox" value="' + esc(c.ref) + '"' + (picked.has(c.ref) ? " checked" : "") + '><img src="' + esc(c.url) + '" alt=""><span>' + esc(c.name) + "</span></label>").join("") + "</div>").join("");
    const max = opts.max || 4;
    const m = dialogBox("<h2>" + esc(opts.title || "레퍼런스 고르기") + '</h2><p class="sub">' + esc(opts.sub || "최대 " + max + "개. 처음 쓰는 파일은 Flow 프로젝트에 한 번 업로드됩니다.") + " 복사한 이미지는 이 창에서 " + PASTE_KEY + "로 붙여넣으면 바로 추가됩니다.</p>" +
      (opts.special === false ? "" : '<div class="opts"><label class="chk"><input type="checkbox" id="gLiked"' + (picked.has("좋음") ? " checked" : "") + "> 이 컷에서 좋음 누른 결과 (최근 2장) — 고른 느낌을 다음 생성에 반영</label>" +
        '<label class="chk"><input type="checkbox" id="gHeart"' + (picked.has("하트") ? " checked" : "") + "> 이 리스트의 채택 컷 (최근 2장)</label></div>") +
      (body || '<p class="muted noref">프로젝트의 아트워크·레퍼런스·01_concept 폴더에 이미지가 없습니다. 브리프에서 넣거나 라이브러리에서 가져오세요.</p>') +
      '<div class="row end"><button class="btn" id="rNo">취소</button><button class="btn primary" id="rYes">적용</button></div>', "wide");
    const bindPick = () => m.querySelectorAll(".refpick input").forEach((x) => (x.onchange = () => x.closest("label").classList.toggle("on", x.checked)));
    bindPick();
    // 복사한 이미지를 이 창에서 붙여넣으면 레퍼런스 폴더에 넣고 바로 체크
    window.onRefPasted = (names) => {
      if (!document.body.contains(m)) return;
      let grid = m.querySelector('.refpick[data-group="레퍼런스"]');
      if (!grid) {
        const empty = m.querySelector("p.muted.noref"); if (empty) empty.remove();
        m.querySelector(".row.end").insertAdjacentHTML("beforebegin", '<div class="dh">레퍼런스</div><div class="refpick" data-group="레퍼런스"></div>');
        grid = m.querySelector('.refpick[data-group="레퍼런스"]');
      }
      for (const n of names) {
        const c = (G().refChoices || []).find((x) => x.ref === n);
        grid.insertAdjacentHTML("afterbegin", '<label class="rp on"><input type="checkbox" value="' + esc(n) + '" checked><img src="' + esc(c ? c.url : "") + '" alt=""><span>' + esc(n.split("/").pop()) + "</span></label>");
      }
      bindPick();
    };
    const done = (v) => { window.onRefPasted = null; closeDialog(); resolve(v); };
    $("#rNo", m).onclick = () => done(null);
    $("#rYes", m).onclick = () => {
      const out = [];
      if ($("#gLiked", m) && $("#gLiked", m).checked) out.push("좋음");
      if ($("#gHeart", m) && $("#gHeart", m).checked) out.push("하트");
      out.push(...Array.from(m.querySelectorAll(".refpick input:checked")).map((x) => x.value));
      if (out.length > max) return toast("레퍼런스는 " + max + "개까지 고를 수 있습니다.", true);
      done(out);
    };
  });
}
function genAskDialog(title, sub, placeholder, withCount) {
  return new Promise((resolve) => {
    const m = dialogBox("<h2>" + esc(title) + '</h2><p class="sub">' + esc(sub) + "</p>" +
      '<label class="f"><span>요청 메모 (선택)</span><textarea id="aNote" rows="3" placeholder="' + esc(placeholder) + '"></textarea></label>' +
      (withCount ? '<label class="f"><span>개수 · 비우면 Claude가 판단</span><input id="aCount" type="number" min="1" max="20"></label>' : "") +
      '<div class="row end"><button class="btn" id="aNo">취소</button><button class="btn primary" id="aYes">' + ico("spark") + "Claude에게 맡기기</button></div>");
    $("#aNo", m).onclick = () => { closeDialog(); resolve(null); };
    $("#aYes", m).onclick = () => { const r = { note: $("#aNote", m).value.trim(), count: withCount ? Number($("#aCount", m).value) || undefined : undefined }; closeDialog(); resolve(r); };
  });
}
// 사이트 연결 상태: 탭이 열려 있으면 화면 그대로, 없으면 마지막으로 확인한 로그인 상태 (창을 띄우지 않고도 보이게)
function siteState(x) {
  if (!x) return ["확인 전", ""];
  if (x.running && x.open && !x.error) return x.signIn ? ["로그인 필요", "warn"] : ["로그인됨", "ok"];
  return x.known === true ? ["로그인됨", "ok"] : x.known === false ? ["로그인 필요", "warn"] : ["확인 전", ""];
}
window.siteState = siteState;
const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
const PLANNER_HELP = '<h2>기획 담당 · Claude Code 설치</h2><p class="sub">쓰고 계신 Claude 구독(Pro/Max)으로 돌아가며 API 요금이 따로 들지 않습니다. 관리자 권한도 필요 없습니다.</p>' +
  (IS_MAC
    ? '<ol class="steps big"><li><b>터미널</b>을 엽니다 (Spotlight에서 "터미널").</li><li>아래 명령을 붙여 넣고 Enter<pre>curl -fsSL https://claude.ai/install.sh | bash</pre></li>' +
      "<li>터미널을 새로 열고 <code>claude</code> 입력 → 열리는 브라우저에서 Claude 계정으로 로그인</li><li>하이퍼 플로우 설정 > AI 연결에서 상태 새로고침</li></ol>" +
      '<p class="muted">설치 위치: ~/.local/bin/claude — 하이퍼 플로우는 프로젝트 폴더의 파일을 읽기만 하도록 Claude를 실행합니다.</p>'
    : '<ol class="steps big"><li>시작 메뉴에서 <b>PowerShell</b>을 엽니다.</li><li>아래 명령을 붙여 넣고 Enter<pre>irm https://claude.ai/install.ps1 | iex</pre></li>' +
      "<li>PowerShell을 새로 열고 <code>claude</code> 입력 → 열리는 브라우저에서 Claude 계정으로 로그인</li><li>하이퍼 플로우 설정 > AI 연결에서 상태 새로고침</li></ol>" +
      '<p class="muted">설치 위치: 사용자 폴더\\.local\\bin\\claude.exe — 하이퍼 플로우는 프로젝트 폴더의 파일을 읽기만 하도록 Claude를 실행합니다.</p>');

const CODEX_HELP = '<h2>ChatGPT · Codex CLI 설치</h2><p class="sub">쓰고 계신 ChatGPT 구독(Plus/Pro 등)으로 돌아가며 API 요금이 따로 들지 않습니다. 보통은 설정 > AI 연결의 [설치]·[ChatGPT 로그인] 버튼으로 충분합니다. 버튼이 안 될 때만 아래처럼 직접 하세요.</p>' +
  (IS_MAC
    ? '<ol class="steps big"><li><b>터미널</b>을 엽니다.</li><li>설치<pre>npm install -g @openai/codex --prefix ~/.local</pre></li>' +
      '<li>로그인 — 열리는 브라우저에서 <b>ChatGPT 계정으로 로그인</b><pre>~/.local/bin/codex login</pre></li><li>하이퍼 플로우 설정 > AI 연결에서 상태 새로고침</li></ol>'
    : '<ol class="steps big"><li>시작 메뉴에서 <b>PowerShell</b>을 엽니다 (관리자 권한 없이).</li>' +
      '<li>설치 — 아래 명령을 붙여 넣고 Enter<pre>npm.cmd install -g @openai/codex</pre></li>' +
      '<li>로그인 — 아래 명령 실행 후 열리는 브라우저에서 <b>ChatGPT 계정으로 로그인</b> (API 키 방식은 고르지 마세요)<pre>codex.cmd login</pre></li>' +
      "<li>하이퍼 플로우 설정 > AI 연결에서 상태 새로고침</li></ol>") +
  '<p class="muted">npm 명령이 없다고 나오면 Node.js(nodejs.org, LTS)가 필요합니다. 이미지(GPT Image 2)는 생성 확인 창에서 이미지 생성 도구로 고를 때만 쓰이고, 기본은 Google Flow입니다.</p>';

function specWH() { return [Number($("#gW").value) || 1920, Number($("#gH").value) || 1080]; }
function pickedAcuts() { return Array.from(document.querySelectorAll(".gacut:checked")).map((x) => ({ url: x.value, name: x.dataset.name })); }

const _saveFor = saveFor;
// eslint-disable-next-line no-global-assign
saveFor = function (path) { if (path.startsWith("gen.")) return saveGen(); return _saveFor(path); };

document.addEventListener("change", (e) => {
  if (e.target.id === "gSpec") {
    const specs = G().specs && G().specs.length ? G().specs : SPEC_PRESETS;
    const s = specs[Number(e.target.value)];
    if (s) { $("#gW").value = s.w; $("#gH").value = s.h; }
  }
});

Object.assign(ACT, {
  // Nano Banana 3 편집 (사용자가 직접): 방식 고르기 → 물체 목록은 Flow에서 읽어 옴 → 이 창의 '승인하고 편집'이 승인
  async genNb3Edit(d) {
    const MODES = [["extract", "투명 컷 추출", "물체 하나를 배경 없는 PNG로"], ["object", "물체만 고치기", "그 물체만 말로 바꾸고 나머지는 그대로"], ["text", "글자만 바꾸기", "그림 속 글자만 다른 문구로"], ["color", "색만 바꾸기", "물체 색을 정확한 HEX로"], ["remove", "물체 지우기", "지우고 뒤를 자연스럽게 채우기"], ["edit", "전체 말로 고치기", "같은 구도에서 분위기·빛·소품"]];
    let mode = "object", objs = null;
    const m = dialogBox("<h2>Nano Banana 3 편집 · " + esc(d.title || "") + "</h2><p class=\"sub\">새로 그리지 않고 이 이미지를 고쳐요. 결과는 새 이미지로 들어가고 원본은 그대로예요.</p>" +
      '<div class="nb3m">' + MODES.map(([k, t, s]) => '<button type="button" class="nb3b' + (k === mode ? " on" : "") + '" data-k="' + k + '"><b>' + t + "</b><span>" + s + "</span></button>").join("") + "</div>" +
      '<label class="f" id="nbObjF"><span>물체 <button type="button" class="linkbtn" id="nbScan">Flow에서 물체 목록 읽기</button></span><input id="nbObj" list="nbObjL" placeholder="예: Teddy bear (영어 이름)"><datalist id="nbObjL"></datalist></label>' +
      '<label class="f" id="nbTxtF"><span>어떻게 바꿀까요? (영어로 쓰면 더 정확해요)</span><textarea id="nbTxt" rows="2" class="autogrow" placeholder="예: make it gold metallic"></textarea></label>' +
      '<label class="f" id="nbHexF"><span>색 (HEX)</span><input id="nbHex" type="color" value="#8b9bff"></label>' +
      '<div class="row end"><button class="btn" id="nbNo">취소</button><button class="btn primary" id="nbGo">' + ico("play") + "승인하고 편집</button></div>", "wide");
    const vis = () => {
      m.querySelectorAll(".nb3b").forEach((b) => b.classList.toggle("on", b.dataset.k === mode));
      $("#nbObjF", m).style.display = ["object", "extract", "color", "remove"].includes(mode) ? "" : "none";
      $("#nbTxtF", m).style.display = ["object", "text", "edit"].includes(mode) ? "" : "none";
      $("#nbHexF", m).style.display = mode === "color" ? "" : "none";
      $("#nbTxt", m).placeholder = mode === "text" ? "예: change the sign text to \"HYPER STAGE\"" : mode === "edit" ? "예: warmer sunset light, add light fog" : "예: make it gold metallic";
    };
    m.querySelectorAll(".nb3b").forEach((b) => (b.onclick = () => { mode = b.dataset.k; vis(); }));
    vis();
    $("#nbScan", m).onclick = async () => {
      try { const r = await busy("Flow에서 이 그림의 물체를 읽는 중…", () => call("gen:flowObjects", { id: S.cur.id, mediaId: d.media })); objs = r.objects || [];
        $("#nbObjL", m).innerHTML = objs.map((o) => '<option value="' + esc(o) + '">').join(""); toast(objs.length ? "물체 " + objs.length + "개: " + objs.slice(0, 6).join(", ") : "Flow가 알아본 물체가 없어요.");
      } catch (e) { toast(e.message || String(e), true); }
    };
    $("#nbNo", m).onclick = closeDialog;
    $("#nbGo", m).onclick = async () => {
      const object = $("#nbObj", m).value.trim(), prompt = $("#nbTxt", m).value.trim(), hex = $("#nbHex", m).value;
      if (["object", "extract", "color", "remove"].includes(mode) && !object) return toast("고칠 물체 이름을 적거나 목록에서 골라 주세요.", true);
      if (["object", "text", "edit"].includes(mode) && !prompt) return toast("어떻게 바꿀지 적어 주세요.", true);
      closeDialog();
      try { S.gen = await busy("Flow · Nano Banana 3로 편집하는 중이에요. 1~2분 걸릴 수 있어요.", () => call("gen:flowEdit", { id: S.cur.id, itemId: d.item, mediaId: d.media, action: mode, object, prompt, hex, approved: true })); render(); toast("편집 결과를 넣었어요."); }
      catch (e) { toast("편집하지 못했어요: " + (e.message || e), true); }
    };
  },
  async genCheck(silent) {
    try {
      const [f, p] = await Promise.all([call("flow:status").catch(() => null), call("planner:status").catch(() => null)]);
      GEN.flow = f || { running: false }; GEN.planner = p;
    } finally { GEN.checking = false; }
    if (S.view === "project" && ["dash", "queue"].includes(S.tab)) render();
    if (silent !== true && GEN.planner && !GEN.planner.found) toast("기획 담당(Claude Code)이 설치되어 있지 않습니다. 설치 방법을 확인하세요.", true);
  },
  async genReload() { S.gen = await call("gen:read", { id: S.cur.id }); render(); },
  genGo(d) { if (d.scene) GEN.cur = d.scene; S.tab = d.tab; render(); },
  genOpen(d, e) { if (e && e.target && e.target.closest("input")) return; GEN.cur = d.id; if (matchMedia("(max-width: 860px)").matches) document.body.classList.add("mdet"); render(); const a = document.querySelector("aside.detail"); if (a) a.scrollTop = 0; },
  genCloseDetail() { document.body.classList.remove("mdet"); },
  genOpenScene(d) { GEN.cur = d.id; S.tab = "scenes"; render(); },
  async genAiConfirm() {
    const list = []; for (const it of G().items) for (const r of it.results) if (r.aiPick && !isA(r)) list.push({ it, r });
    if (!list.length) return;
    if (!confirm("AI 추천 " + list.length + "장을 채택 컷에 모을까요?\n원본(하트·고화질)은 영상으로 넘어갈 때 한 장씩 받아요.")) return;
    let ok = 0;
    for (const { it, r } of list) { try { S.gen = await call("gen:choose", { id: S.cur.id, itemId: it.id, mediaId: r.mediaId, on: true }); ok++; render(); } catch (e) { toast(it.title + ": " + (e.message || e), true); } }
    toast("채택 컷 " + ok + "장을 모았어요.");
  },
  genCandsOf(d) { GEN.candScene = d.id; S.tab = "cands"; render(); },
  genCandOnly(d) { GEN.candOnly = d.k; render(); },
  async genRestore(d) { S.gen = await call("gen:unarchive", { id: S.cur.id, ids: [d.id] }); toast("장면을 되살렸어요."); render(); },
  genShow: (d) => call("shell:show", { target: d.path }).catch(() => call("shell:open", { target: d.path })),
  async genFlowCheck() {
    const r = await busy("Flow를 점검하는 중입니다. 생성하지 않습니다.", () => call("flow:check", { id: S.cur.id }));
    GEN.check = r; GEN.diag = null; render();
  },
  genDiagOpen(d) {
    const it = (GEN.diag.items || []).find((x) => x.name === d.name);
    const m = dialogBox('<div class="zoom"><img src="' + esc(it.url) + '" alt=""></div><div class="zmeta"><b>' + esc(it.name) + "</b>" + (it.error ? '<div class="note err"><div>' + esc(it.error) + "</div></div>" : "") + '<div class="muted">단계: ' + esc(it.step || "-") + " · 파일: " + esc(it.rel) + ".png / .json</div></div>" +
      '<div class="row end"><button class="btn accent" id="dAsk">' + ico("chat") + 'AI에게 원인 묻기</button><button class="btn" id="dNo">닫기</button></div>', "wide");
    $("#dNo", m).onclick = closeDialog;
    $("#dAsk", m).onclick = () => { closeDialog(); ACT.genAskDiag(d); };
  },
  async genAskDiag(d) { await toggleAssist(true); sendAssist("진단 기록 " + d.name + " 화면을 보고, 왜 실패했는지와 내가 무엇을 하면 되는지 알려줘."); },
  async genAskErr(d) { const it = G().items.find((x) => x.id === d.id); await toggleAssist(true); sendAssist("'" + it.title + "' 컷 생성이 실패했어. 오류: " + it.error + "\n원인과 해결 방법을 알려줘."); },
  async genCodexLogin() {
    try {
      GEN.planner = await busy("브라우저에서 ChatGPT 계정으로 로그인해 주세요. 로그인이 끝나면 자동으로 연결됩니다.", () => call("codex:login"));
      render(); toast("ChatGPT 연결 완료");
    } catch (e) { GEN.planner = await call("planner:status").catch(() => GEN.planner); render(); }
  },
  async genCodexInstall() {
    try {
      GEN.planner = await busy("ChatGPT 연결 도구(Codex)를 설치하는 중입니다. 1~2분 걸립니다.", () => call("codex:install"));
      render(); toast("설치 완료 — 이제 [ChatGPT 로그인]을 눌러 주세요.");
    } catch (e) { if (/Node\.js/.test(e.message)) ACT.genCodexHelp(); }
  },
  async genCodexRefresh() { GEN.planner = await call("planner:status", { force: true }); render(); toast(GEN.planner.codex && GEN.planner.codex.loggedIn ? "ChatGPT 연결됨" : "아직 로그인되지 않았습니다."); },
  genCodexHelp() { const m = dialogBox(CODEX_HELP + '<div class="row end"><button class="btn" id="hNo">닫기</button></div>'); $("#hNo", m).onclick = closeDialog; },
  async genEngine(d) { await call("planner:setEngine", { engine: d.e }); GEN.planner = await call("planner:status"); render(); toast((d.e === "codex" ? "ChatGPT" : d.e === "gemini" ? "Gemini" : "Claude") + "가 기획 담당을 맡습니다." + (d.e === "gemini" ? " (전용 크롬 창의 Gemini 탭에서 작업합니다)" : "")); },
  genPlannerHelp() { const m = dialogBox(PLANNER_HELP + '<div class="row end"><button class="btn" id="hNo">닫기</button></div>'); $("#hNo", m).onclick = closeDialog; },
  async genFlowOpen() {
    GEN.flow = await busy("Flow 창을 여는 중입니다.", () => call("flow:open", { id: S.cur.id }));
    render();
    if (GEN.flow.waiting) return toast("지금 생성이 돌고 있어요. 끝나는 대로 Flow 창이 바로 열려요.");
    if (GEN.flow.signIn) toast("열린 Flow 창에서 구글 로그인을 해 주세요. 로그인은 처음 한 번만 하면 됩니다.");
    else if (!G().flowUrl) toast("Flow 창에서 이 작업용 프로젝트를 연 다음 '이 Flow 프로젝트 연결'을 누르세요.");
  },

  async genPlan(d) {
    GEN.planner = await call("planner:status").catch(() => GEN.planner);
    const P = GEN.planner;
    if (P && P.engine === "codex" && !(P.codex && P.codex.found && P.codex.loggedIn)) return ACT.genCodexHelp();
    if (P && P.engine === "claude" && !P.found) return ACT.genPlannerHelp();
    await saveGen();
    let opts = {};
    if (d.task === "scenes") { opts = await genAskDialog("Claude로 컷 만들기", "브리프·제작 리스트·자료와 스타일 가이드을 읽고 컷을 제안합니다. 기존 컷은 그대로 두고 뒤에 추가합니다.", "각 막마다 한 장씩, 무대 배경용 1920×1080", true); if (!opts) return; }
    if (d.task === "variants") {
      const it = G().items.find((x) => x.id === d.item);
      if (!String(it.prompt || it.desc || it.title).trim()) return toast("컷 제목이나 설명을 먼저 써 주세요.", true);
      if (it.variants.length && !confirm("기존 방향 변주를 새로 바꿀까요?")) return;
      opts = { count: 4 };
    }
    if (d.task === "refine") {
      const it = G().items.find((x) => x.id === d.item);
      if (!it.results.some((r) => r.liked)) { GEN.candScene = it.id; S.tab = "cands"; render(); return toast("후보에서 마음에 드는 결과에 좋음을 먼저 눌러 주세요.", true); }
      opts = await genAskDialog("좋음으로 다듬기", "좋음 누른 결과 이미지를 Claude가 직접 보고 공통점을 살려 다음 라운드 프롬프트를 씁니다. 그 이미지들은 다음 생성에 레퍼런스로 붙습니다.", "2번처럼 빛은 위에서, 꽃은 더 크게", false); if (!opts) return;
    }
    if (d.task === "bible" && G().bible.locked && !confirm("고정된 바이블을 새 분석으로 바꿀까요? (고정이 풀립니다)")) return;
    S.gen = await busy("기획 담당(" + (P && P.engine === "codex" ? "ChatGPT" : P && P.engine === "gemini" ? "Gemini" : "Claude") + ")이 작업 중입니다. 보통 30초~2분 걸립니다.", () => call("plan:run", { id: S.cur.id, task: d.task, itemId: d.item, note: opts.note, count: opts.count }));
    if (d.task === "scenes") { G().items.forEach((x) => { if (!x.results.length) GEN.sel.add(x.id); }); S.tab = "scenes"; }
    if (d.task === "variants" || d.task === "refine") { GEN.cur = d.item; S.tab = "scenes"; }
    if (d.task === "bible") S.tab = "bible";
    render();
  },

  async genBibleLock(d) {
    const b = G().bible;
    if (d.on === "1" && !String(b.promptCore || "").trim()) return toast("공통 스타일 프롬프트를 먼저 채워 주세요. Claude로 분석을 누르면 채워집니다.", true);
    b.locked = d.on === "1"; await saveGen(); render();
    toast(b.locked ? "스타일 가이드을 고정했습니다. 이제 모든 생성에 적용됩니다." : "고정을 풀었습니다.");
  },
  async genBibleRefs() {
    const refs = await genRefDialog(G().bible.refs || [], { title: "스타일 레퍼런스 · 최대 3장", sub: "이 작업 전체의 톤을 정하는 이미지입니다. 스타일 가이드를 고정하면 모든 생성에 자동으로 붙습니다.", max: 3, special: false });
    if (refs) { G().bible.refs = refs; await saveGen(); render(); }
  },
  async genPalAdd() { (G().bible.palette = G().bible.palette || []).push({ hex: "#888888", name: "" }); await saveGen(); render(); },

  genSel(d) { if (GEN.sel.has(d.id)) GEN.sel.delete(d.id); else GEN.sel.add(d.id); render(); },
  // 전체: 지금 보이는 컷이 다 체크돼 있으면 모두 풀고, 아니면 모두 체크 (다른 프로젝트·지운 컷의 체크가 남아 있어 '전체'가 안 풀리던 문제)
  genSelAll() { const ids = G().items.map((x) => x.id); for (const k of [...GEN.sel]) if (!ids.includes(k)) GEN.sel.delete(k); const all = ids.length && ids.every((k) => GEN.sel.has(k)); if (all) ids.forEach((k) => GEN.sel.delete(k)); else ids.forEach((k) => GEN.sel.add(k)); render(); },
  async genAdd() {
    const it = { id: newId(), title: "컷 " + (G().items.length + 1), desc: "", prompt: "", refs: [], results: [], status: "대기", stage: "탐색", round: 1, variants: [], history: [] };
    G().items.push(it); GEN.sel.add(it.id); GEN.cur = it.id; S.tab = "scenes"; await saveGen(); render();
  },
  async genDel(d) { return ACT.genDelSel({ ids: [d.id] }); },
  // 체크한 컷을 한 번에 삭제 — 이미지·영상은 휴지통으로 (되돌릴 수 있음)
  async genDelSel(d) {
    const ids = (d && d.ids) || [...GEN.sel];
    const its = G().items.filter((x) => ids.includes(x.id));
    if (!its.length) return toast("삭제할 컷을 체크해 주세요.", true);
    const imgs = its.reduce((n, x) => n + x.results.length, 0), vids = its.reduce((n, x) => n + (x.videos || []).length, 0);
    if (!confirm("컷 " + its.length + "개를 삭제할까요?" + (imgs || vids ? "\n이미지 " + imgs + "장 · 영상 " + vids + "개는 휴지통으로 옮겨요 (되돌릴 수 있어요)." : ""))) return;
    await saveGen();
    S.gen = await call("gen:delScenes", { id: S.cur.id, itemIds: its.map((x) => x.id) });
    for (const x of its) GEN.sel.delete(x.id);
    GEN.cur = null; toast("컷 " + its.length + "개를 삭제했어요."); render();
  },
  async genVarOn(d) { const v = G().items.find((x) => x.id === d.item).variants.find((x) => x.id === d.v); v.on = !v.on; await saveGen(); render(); },
  async genRefs(d) {
    const it = G().items.find((x) => x.id === d.id);
    const refs = await genRefDialog(it.refs);
    if (refs) { it.refs = refs; await saveGen(); render(); }
  },
  async genRun() {
    await saveGen();
    const items = G().items.filter((x) => GEN.sel.has(x.id));
    if (!items.length) return toast("생성할 컷에 체크하세요.", true);
    const empty = items.filter((x) => !(x.stage === "탐색" && x.variants.some((v) => v.on)) && !String(x.prompt || "").trim());
    if (empty.length) return toast("프롬프트가 비어 있는 컷이 있습니다: " + empty.map((x) => x.title).join(", "), true);
    if (!GEN.planner) GEN.planner = await call("planner:status").catch(() => null);
    GEN.flow = await call("flow:status").catch(() => GEN.flow);
    const pick = await genRunDialog(items);
    if (!pick) return;
    const tool = pick.tool;
    if (tool === "flow" && !G().flowUrl) return toast("이 프로젝트의 Flow 생성 창을 먼저 정해 주세요 (생성 창의 'Flow 생성 창' 칸).", true);
    const r = await call("gen:run", { id: S.cur.id, itemIds: items.map((x) => x.id), approved: true, tool, model: pick.model, hfCost: pick.hfCost });
    if (r && r.queued) { G().state = Object.assign({}, G().state, { queued: r.queued }); toast("다른 프로젝트를 그리는 중이라 " + r.queued + "번째로 기다려요. 앞 작업이 끝나면 자동으로 시작해요."); render(); return; }
    G().state = Object.assign({}, G().state, { running: true }); render(); toast("생성을 시작했어요. 진행 상황은 '생성' 화면에서 볼 수 있어요.");
  },
  async genStop() { await call("gen:stop", { id: S.cur && S.cur.id }); },

  async genLike(d) {
    const r = G().items.find((x) => x.id === d.item).results.find((x) => x.mediaId === d.media);
    S.gen = await call("gen:like", { id: S.cur.id, itemId: d.item, mediaId: d.media, on: !r.liked });
    render();
  },
  async genUnA(d) {
    if (!(await confirmBox("이 컷의 채택을 취소할까요?", "받아 둔 파일은 지우지 않고 01_concept/_취소 폴더로 옮겨 보관해요. Flow에 눌러 둔 하트는 그대로 남아요.", "채택 취소"))) return;
    S.gen = await call("gen:unA", { id: S.cur.id, itemId: d.item, mediaId: d.media }); toast("채택을 취소했어요."); render();
  },
  async genPick(d) {
    const it = G().items.find((x) => x.id === d.item), r = it && it.results.find((x) => x.mediaId === d.media); if (!r) return;
    if (r.aFile) return;
    S.gen = await call("gen:choose", { id: S.cur.id, itemId: d.item, mediaId: d.media, on: !r.aPick });
    toast(r.aPick ? "채택을 취소했어요." : "채택 컷에 모았어요. 원본(하트·고화질)은 영상으로 넘어갈 때 한 장씩 받아요.");
    render();
  },
  // 채택 컷 원본 받기 (영상 없이 이미지로 납품할 때 등) — Flow 하트 + 2K/4K, 한 장씩
  async genFinalizeA(d) {
    const n = G().items.reduce((a, it) => a + it.results.filter((r) => r.aPick && !r.aFile).length, 0); if (!n) return toast("받을 채택 컷이 없어요.");
    const r = await busy("채택 컷 원본 " + n + "장을 한 장씩 받는 중입니다…", () => call("gen:finalizeA", { id: S.cur.id, itemIds: d && d.item ? [d.item] : null }));
    S.gen = r; render(); toast("원본 " + r.finalized + "장을 01_concept에 정리했어요." + (r.failed && r.failed.length ? " 실패 " + r.failed.length + "장: " + r.failed[0] : ""), !!(r.failed && r.failed.length));
  },
  // 이미 만든 이미지 → 컷 (이미지 생성 건너뛰고 바로 영상화)
  genImportImgs() {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.multiple = true;
    inp.onchange = async () => {
      const files = [...(inp.files || [])]; if (!files.length) return;
      try {
        const r = await busy("이미지 " + files.length + "장을 넣는 중…", async () => { const paths = []; for (const f of files) paths.push(await upload(f, f.name)); return call("gen:importImages", { id: S.cur.id, paths }); });
        S.gen = r; render(); toast("이미지 " + r.added + "장을 컷으로 넣었어요. 이미지 생성 없이 바로 영상화할 수 있어요.");
        if (confirm("지금 바로 영상으로 만들까요? (만들기 전에 도구·모델·크레딧 확인창이 나와요)")) { S.tab = "acuts"; render(); }
      } catch (e) { toast(e.message, true); }
    };
    inp.click();
  },
  genQf(d) { GEN.qf = d.f; render(); },
  genSceneAll(d) { GEN.sceneAll = GEN.sceneAll === d.id ? null : d.id; render(); },
  // 장면의 이미지 전체 보기: 한 장면에서 만든 이미지를 모두 정리해 보여 주고, 하나를 누르면 원본을 화면 안에 맞춰 크게
  genGallery(d) {
    const it = G().items.find((x) => x.id === d.item); if (!it) return;
    const list = it.results.slice().reverse(); // 최신 먼저
    let cur = d.media && !d.grid ? -1 : -1;
    const tag = (r) => (r.aFile ? '<span class="gtag a">채택</span>' : r.liked ? '<span class="gtag l">좋음</span>' : "") + '<span class="gtag">R' + (r.round || 1) + "</span>";
    const m = dialogBox('<div class="gal"><div class="galh"><div><span class="muted">장면 ' + String(G().items.indexOf(it) + 1).padStart(2, "0") + "</span><h2>" + esc(it.title || "") + '</h2></div><span class="muted">이미지 ' + list.length + '장</span><button class="btn" id="galX">닫기</button></div><div id="galBody"></div></div>', "gallery");
    const body = $("#galBody", m);
    const grid = () => {
      cur = -1;
      body.innerHTML = '<div class="galgrid">' + list.map((r, i) => '<button class="galt' + (r.aFile ? " a" : r.liked ? " l" : "") + '" data-i="' + i + '">' + (r.url ? '<img src="' + esc(r.url) + '" alt="" loading="lazy">' : '<span class="muted">미리보기 없음</span>') + '<span class="galtags">' + tag(r) + "</span></button>").join("") + "</div>";
      body.querySelectorAll(".galt").forEach((b) => (b.onclick = () => one(+b.dataset.i)));
    };
    const one = (i) => {
      cur = (i + list.length) % list.length; const r = list[cur];
      body.innerHTML = '<div class="galone"><button class="galnav p" id="galP" aria-label="이전">‹</button><div class="galimg"><img src="' + esc(r.aUrl || r.url) + '" alt=""></div><button class="galnav n" id="galN" aria-label="다음">›</button></div>' +
        '<div class="galbar"><button class="btn ghost" id="galBack">' + ico("grid") + "전체 보기</button><span class=\"muted\">" + (cur + 1) + " / " + list.length + " · " + tag(r) + (r.model ? " · " + esc(r.model) : "") + '</span><span class="grow"></span>' +
        '<button class="btn' + (r.liked ? " on" : "") + '" id="galLike">' + ico("thumb") + (r.liked ? "좋음 취소" : "좋음") + "</button>" +
        (r.aFile ? "" : '<button class="btn primary" id="galPick">' + ico("heart") + "채택 컷으로</button>") +
        '<button class="btn danger" id="galDel">' + ico("trash") + "삭제</button></div>";
      const dd = { item: it.id, media: r.mediaId };
      $("#galBack", body).onclick = grid; $("#galP", body).onclick = () => one(cur - 1); $("#galN", body).onclick = () => one(cur + 1);
      $("#galLike", body).onclick = async () => { await ACT.genLike(dd); const it2 = G().items.find((x) => x.id === it.id); if (it2) { list.splice(0, list.length, ...it2.results.slice().reverse()); } const j = list.findIndex((x) => x.mediaId === dd.media); if ($("#modal").classList.contains("hidden")) return; one(j < 0 ? cur : j); };
      if ($("#galPick", body)) $("#galPick", body).onclick = () => { closeDialog(); ACT.genPick(dd); };
      $("#galDel", body).onclick = () => { closeDialog(); ACT.genTrash(dd); };
    };
    const key = (e) => { if ($("#modal").classList.contains("hidden")) return document.removeEventListener("keydown", key); if (cur < 0) return; if (e.key === "ArrowLeft") one(cur - 1); if (e.key === "ArrowRight") one(cur + 1); if (e.key === "Escape") { e.preventDefault(); grid(); } };
    document.addEventListener("keydown", key);
    $("#galX", m).onclick = closeDialog;
    grid();
  },
  genZoom(d) {
    const it = G().items.find((x) => x.id === d.item);
    const r = it.results.find((x) => x.mediaId === d.media);
    const m = dialogBox('<div class="zoom"><img src="' + esc(r.fitUrl || r.aUrl || r.url) + '" alt=""></div>' +
      '<div class="zmeta"><div><b>' + esc(it.title) + "</b> " + pill("R" + (r.round || 1) + " " + (r.stage || "")) + (r.variant ? pill(r.variant) : "") + pill(r.model || "", "dark") + "</div>" +
      '<code class="zp">' + esc(r.prompt || it.prompt) + "</code>" +
      (r.refs && r.refs.length ? '<div class="muted">레퍼런스 · ' + r.refs.map(esc).join(", ") + "</div>" : "") + "</div>" +
      '<div class="row end"><button class="btn' + (r.liked ? " on" : "") + '" id="zLike">' + ico("thumb") + (r.liked ? "좋음 취소" : "좋음") + "</button>" +
      '<button class="btn accent" id="zFb">' + ico("msg") + "이 이미지로 피드백</button>" +
      (/^(gpt-|gem-|hf-)/.test(r.mediaId || "") ? "" : '<button class="btn" id="zEdit">' + ico("spark") + "NB3 편집</button>") +
      '<button class="btn danger" id="zDel">' + ico("trash") + "삭제</button>" +
      (r.aFile ? "" : '<button class="btn" id="zPick">' + ico("heart") + "채택 컷으로</button>") + '<button class="btn" id="zNo">닫기</button></div>', "wide");
    $("#zFb", m).onclick = () => ACT.genFeedbackFrom(d);
    if ($("#zEdit", m)) $("#zEdit", m).onclick = () => ACT.genNb3Edit({ item: it.id, media: r.mediaId, title: it.title });
    $("#zDel", m).onclick = () => { closeDialog(); ACT.genTrash(d); };
    $("#zNo", m).onclick = closeDialog;
    $("#zLike", m).onclick = () => { closeDialog(); ACT.genLike(d); };
    if ($("#zPick", m)) $("#zPick", m).onclick = () => { closeDialog(); ACT.genPick(d); };
  },

  async genOutFit() {
    const sel = pickedAcuts();
    if (!sel.length) return toast("규격을 맞출 채택 컷을 고르세요.", true);
    const [w, h] = specWH();
    await busy("규격에 맞추는 중입니다.", async () => {
      for (const a of sel) {
        const blob = await IMGT.cover(a.url, w, h);
        const file = await upload(blob, "out.png");
        S.gen = await call("out:save", { id: S.cur.id, file, name: a.name + "_" + w + "x" + h });
      }
    });
    render(); toast(sel.length + "개를 05_delivery에 저장했습니다.");
  },
  async genOutStrip() {
    const sel = pickedAcuts();
    if (!sel.length) return toast("이어 붙일 채택 컷을 고르세요. 화면 순서대로 붙습니다.", true);
    const [w, h] = specWH();
    const blend = Math.max(0, Number($("#gBlend").value) || 0);
    await busy("가로로 이어 붙이는 중입니다.", async () => {
      const blob = await IMGT.strip(sel.map((a) => a.url), w, h, blend);
      const file = await upload(blob, "strip.png");
      S.gen = await call("out:save", { id: S.cur.id, file, name: "와이드_" + w + "x" + h });
    });
    render(); toast("05_delivery에 와이드 파일을 저장했습니다.");
  },
});

// ---------- 이 프로젝트의 Flow 생성 창 (생성할 때 Flow를 고르면 그 자리에서 정한다 · 프로젝트마다 따로) ----------
window.flowWinHtml = function () {
  const u = (G() || {}).flowUrl || "", sh = (GEN.fwShared || []);
  return '<div class="fwin" id="fWin"><div class="fwin-h"><b>이 프로젝트의 Flow 생성 창</b>' + (u ? '<code title="' + esc(u) + '">' + esc(u.replace(/^https?:\/\//, "")) + "</code>" : '<em>아직 없어요 — 아래 버튼으로 정해 주세요</em>') + "</div>" +
    (u && sh.length ? '<p class="fwin-w">다른 프로젝트(' + esc(sh.slice(0, 3).join(", ")) + (sh.length > 3 ? " 외 " + (sh.length - 3) + "개" : "") + ")도 이 Flow 창을 같이 쓰고 있어요. 따로 쓰려면 [이 프로젝트용 Flow 새로 만들기]를 누르세요. 이미 만든 결과는 그대로 남아요.</p>" : "") +
    '<div class="fwin-b"><button class="btn small' + (u ? "" : " primary") + '" data-fw="new">이 프로젝트용 Flow 새로 만들기</button><button class="btn small" data-fw="open">Flow 창 열어서 고르기</button><button class="btn small ghost" data-fw="pick">열린 Flow 탭으로 지정</button><button class="btn small ghost" data-fw="paste">주소 붙여넣기</button></div>' +
    '<div class="fwin-x" id="fwX"></div></div>';
};
window.bindFlowWin = function (root, onChange) {
  const box = root.querySelector("#fWin"); if (!box) return;
  const redraw = () => { const n = document.createElement("div"); n.innerHTML = flowWinHtml(); box.replaceWith(n.firstElementChild); window.bindFlowWin(root, onChange); if (onChange) onChange(); };
  if (!GEN.fwFor || GEN.fwFor !== S.cur.id) { GEN.fwFor = S.cur.id; GEN.fwShared = []; call("gen:windows", { id: S.cur.id }).then((w) => { GEN.fwShared = w.flowShared || []; if (w.flowUrl !== G().flowUrl) G().flowUrl = w.flowUrl; if (root.querySelector("#fWin")) redraw(); }).catch(() => {}); }
  const x = box.querySelector("#fwX");
  // 창이 정해지면: 화면을 다시 그리고, 이 창이 없어서 멈췄던 작업은 바로 이어서 한다
  const done = async (msg) => {
    const w = await call("gen:windows", { id: S.cur.id }).catch(() => null); if (w) { G().flowUrl = w.flowUrl; GEN.fwShared = w.flowShared || []; }
    let extra = ""; try { const r = await call("flow:fixNoWin", { id: S.cur.id }); if (r && r.resumed) extra = " 멈췄던 작업 " + r.resumed + "개를 이어서 해요."; } catch {}
    GEN.fwDone = Date.now(); toast(msg + extra); redraw();
  };
  // Flow 창을 앞으로 띄우고, 사용자가 쓰고 싶은 Flow 프로젝트를 연 뒤 위쪽 분홍 버튼을 누르면 그 탭을 이 프로젝트 창으로 정한다
  const openPick = async (lead) => {
    const stop = () => { clearInterval(GEN.fwPoll); GEN.fwPoll = null; call("flow:disarm").catch(() => {}); };
    stop();
    x.innerHTML = '<div class="fwin-live"><i class="fwin-dot"></i><span>' + (lead ? esc(lead) + " " : "") + 'Flow 창을 여는 중…</span></div>';
    try { await call("flow:open", { id: S.cur.id }); await call("flow:arm"); }
    catch (er) { x.innerHTML = '<p class="fwin-w">' + esc(er.message || String(er)) + "</p>"; return; }
    x.innerHTML = '<div class="fwin-live"><i class="fwin-dot"></i><span>' + (lead ? esc(lead) + "<br>" : "") + 'Flow 창이 열렸어요. 쓰고 싶은 Flow 프로젝트를 열고(새로 만들어도 돼요) 화면 위쪽 <b>분홍 버튼 「이 창에서 생성하기」</b>를 누르세요.</span><button class="btn small ghost" id="fwStop">그만</button></div>';
    x.querySelector("#fwStop").onclick = () => { stop(); x.innerHTML = ""; };
    const t0 = Date.now();
    GEN.fwPoll = setInterval(async () => {
      if (!document.body.contains(x) || Date.now() - t0 > 600000) return stop();
      let r; try { r = await call("flow:picked"); } catch { return; }
      if (!r || !r.targetId) return;
      stop();
      try { const info = await call("flow:pin", { id: S.cur.id, targetId: r.targetId }); if (info && info.pending) return toast("지금 생성 중이라, 진행 중인 장면이 끝나면 이 창으로 바꿔요."); if (info && !info.project) { x.innerHTML = '<p class="fwin-w">고른 탭이 아직 Flow 프로젝트 화면이 아니에요. 프로젝트를 연 뒤 다시 눌러 주세요.</p>'; return openPick(); } await done("이 프로젝트의 Flow 창을 연결했어요."); }
      catch (er) { x.innerHTML = '<p class="fwin-w">' + esc(er.message || String(er)) + "</p>"; }
    }, 1500);
  };
  window.__fwOpenPick = openPick;
  box.querySelectorAll("[data-fw]").forEach((b) => (b.onclick = async (e) => {
    e.preventDefault(); const k = b.dataset.fw;
    if (k === "new") {
      b.disabled = true; b.textContent = "Flow에서 새 프로젝트를 만드는 중…";
      try { await call("gen:newFlowFor", { id: S.cur.id }); await done("이 프로젝트 전용 Flow 프로젝트를 만들어 연결했어요."); }
      catch (er) { b.disabled = false; b.textContent = "이 프로젝트용 Flow 새로 만들기"; openPick("자동으로 만들지 못했어요(" + String(er.message || er).slice(0, 80) + "). 대신 직접 골라 주세요."); }
    } else if (k === "open") {
      openPick();
    } else if (k === "pick") {
      x.innerHTML = '<p class="muted">Flow 창의 탭을 확인하는 중…</p>';
      let r; try { r = await call("flow:arm"); } catch (er) { x.innerHTML = '<p class="fwin-w">' + esc(er.message || String(er)) + "</p>"; return; }
      const tabs = (r.tabs || []).filter((t) => t.flow || t.project);
      x.innerHTML = tabs.length ? tabs.map((t) => '<div class="fwin-t"><span><b>' + esc(t.title || "Flow") + "</b><small>" + esc(t.url.replace(/^https?:\/\//, "").slice(0, 70)) + "</small></span>" + (t.project ? '<button class="btn small primary" data-tp="' + esc(t.targetId) + '">이 탭으로</button>' : '<em>프로젝트를 연 뒤 다시</em>') + "</div>").join("") : '<p class="muted">하이퍼 플로우가 연 Flow 창에 열린 탭이 없어요. [Flow 열기]로 창을 연 뒤 프로젝트를 열고 다시 눌러 주세요.</p>';
      x.querySelectorAll("[data-tp]").forEach((tb) => (tb.onclick = async () => { try { const info = await call("flow:pin", { id: S.cur.id, targetId: tb.dataset.tp }); call("flow:disarm").catch(() => {}); if (info.pending) return toast("지금 생성 중이라, 진행 중인 장면이 끝나면 이 탭으로 바꿔요."); await done("이 프로젝트는 이 Flow 탭에서 생성해요."); } catch (er) { toast(er.message || String(er), true); } }));
    } else if (k === "paste") {
      x.innerHTML = '<div class="fwin-p"><input type="text" id="fwUrl" placeholder="https://flow.google.com/project/…"><button class="btn small primary" id="fwSave">연결</button></div>';
      const i = x.querySelector("#fwUrl"); i.focus();
      x.querySelector("#fwSave").onclick = async () => { try { await call("gen:setWindows", { id: S.cur.id, flowUrl: i.value.trim() }); await done("이 프로젝트의 Flow 창을 연결했어요."); } catch (er) { toast(er.message || String(er), true); } };
    }
  }));
};

// 알림 등에서 바로: 이 프로젝트의 Flow 생성 창 정하기 창 (auto: "new"면 곧바로 새로 만들기, "open"이면 곧바로 Flow 창 열어 고르기)
window.openFlowWinDialog = async function (auto) {
  if (!S.cur) return;
  // 최신 창 정보를 먼저 받아 두고 그린다 (그린 뒤에 다시 그리며 진행 표시가 지워지지 않게)
  try { const w = await call("gen:windows", { id: S.cur.id }); if (G()) G().flowUrl = w.flowUrl; GEN.fwShared = w.flowShared || []; GEN.fwFor = S.cur.id; } catch {}
  const m = dialogBox('<h3>이 프로젝트의 Flow 생성 창 정하기</h3><p class="sub">이 창이 정해지면 멈춘 작업은 바로 이어서 해요.</p>' + flowWinHtml() + '<div class="row end"><button class="btn" id="fwdClose">닫기</button></div>');
  m.querySelector("#fwdClose").onclick = () => { clearInterval(GEN.fwPoll); closeDialog(); };
  GEN.fwDone = 0;
  const check = () => { if (GEN.fwDone && (G() || {}).flowUrl) setTimeout(() => { if (document.body.contains(m)) { clearInterval(GEN.fwPoll); closeDialog(); } }, 900); };
  bindFlowWin(m, check);
  const b = m.querySelector('[data-fw="' + (auto === "open" ? "open" : auto === "new" ? "new" : "") + '"]'); if (b) b.click();
};
