/* 간단한 홈 — 프로젝트를 열면 "무엇을 할까요?" 화면과 짧은 왼쪽 메뉴 */
/* global S, G, GEN, esc, ico, allResults, nextAction, isRunning */

const IMG_TABS = ["setup", "scenes", "queue", "pick", "brief", "bible", "direct", "cands", "acuts"];
const IMG_STEPS = [["setup", "룩 개발"], ["scenes", "컷"], ["queue", "그리기"], ["pick", "고르기"]];

// 이미지 만들기를 누르면 지금 할 차례의 단계로 바로 간다
function imgNextTab() {
  if (!S.gen || typeof nextAction !== "function") return "setup";
  const go = nextAction().go;
  return { bible: "setup", scenes: "scenes", queue: "queue", cands: "pick", deliver: "pick" }[go] || "setup";
}

function homeState() {
  const out = { acut: 0, clips: 0, outs: 0, scenes: 0, res: [], running: false, vidRunning: false };
  if (!S.gen) return out;
  const g = G(), res = typeof allResults === "function" ? allResults() : [];
  out.res = res;
  out.acut = res.filter((x) => x.r.aFile).length;
  out.scenes = g.items.length;
  out.clips = g.items.reduce((n, it) => n + (it.videos || []).length, 0);
  out.outs = (g.outputs || []).length;
  out.running = typeof isRunning === "function" && isRunning();
  out.vidRunning = !!(g.video && g.video.running);
  return out;
}

function navKeyNow() {
  if (S.tab === "home") return "home";
  if (S.navKey === "video" && (S.tab === "pick" || S.tab === "acuts" || S.tab === "video")) return "video";
  if (S.tab === "video") return "video";
  if (IMG_TABS.includes(S.tab)) return "image";
  if (S.tab === "plan") return "plan";
  return S.tab;
}

window.homeSideHtml = function () {
  const st = homeState();
  const vid = S.navKey === "video" && ["pick", "acuts", "video"].includes(S.tab);
  // 파이프라인: 개요 → 01 브리프 → 02 룩 개발 → 03 스토리보드 → 04 생성 → 05 리뷰·셀렉 → 06 딜리버리
  const step = (n, tab, ko, en, nk, extra) => {
    const on = S.tab === tab && !(vid && nk === "image");
    return '<button class="navi pstep' + (on ? " on" : "") + '" data-act="tab" data-tab="' + tab + '" data-nk="' + nk + '"><i class="nn">' + n + "</i><span>" + ko + '</span><em class="nen">' + en + "</em>" + (extra || "") + "</button>";
  };
  const on = (id) => !window.pluginOn || window.pluginOn(id);
  const tool = (tab, ko, ic, nk, extra) => '<button class="navi' + (S.tab === tab && (nk !== "video" || vid || tab !== "pick") ? " on" : "") + '" data-act="tab" data-tab="' + tab + '" data-nk="' + nk + '">' + ico(ic) + "<span>" + ko + "</span>" + (extra || "") + "</button>";
  const badge = (n, hot) => (n ? '<em class="nb' + (hot ? " hot" : "") + '">' + esc(n) + "</em>" : "");
  const p = S.cur.project;
  return '<button class="navback" data-act="back">' + ico("back") + "모든 프로덕션</button>" +
    '<div class="navproj"><div class="pm">' + esc([p.field, { image: "STILL", video: "MOTION", stage3d: "PREVIZ", plan: "DOCS", edit: "EDIT" }[p.mode] || ""].filter(Boolean).join(" · ") || "PRODUCTION") + '</div><div class="pn">' + esc(p.name) + "</div></div>" +
    '<nav class="pnav hpnav">' +
    '<button class="navi' + (S.tab === "home" ? " on" : "") + '" data-act="tab" data-tab="home" data-nk="home">' + ico("home") + "<span>개요</span>" + badge(window.adWaiting && adWaiting() ? "승인" : "", true) + "</button>" +
    '<div class="navg">PIPELINE</div>' +
    step("01", "plan", "브리프", "BRIEF", "plan") +
    step("02", "setup", "룩 개발", "LOOK DEV", "image") +
    step("03", "scenes", "스토리보드", "STORYBOARD", "image", badge(st.scenes || "")) +
    step("04", "queue", "생성", "GENERATE", "image", badge(st.running ? "진행" : "", st.running)) +
    step("05", "pick", "리뷰 · 셀렉", "REVIEW", "image", badge(st.acut || "")) +
    step("06", "deliver", "딜리버리", "DELIVER", "deliver", badge(st.outs || "")) +
    '<div class="navg">TOOLS</div>' +
    (on("video.motion") ? tool("acuts", "모션 · 영상", "film", "video", badge(st.vidRunning ? "진행" : st.clips || "", st.vidRunning)) : "") +
    (on("stage.cad") ? tool("cad", "STAGE CAD · 모델러", "cube", "cad") : "") +
    (on("stage.import") || on("stage.light") ? tool("stage3d", "도면 3D · 조명 렌더", "board", "stage3d") : "") +
    (on("plan.multi") ? tool("plan2", "기획 스튜디오", "doc", "plan2") : "") +
    tool("concept", "시안", "image", "concept") +
    tool("board", "콘티 문서 (PPT)", "doc", "board") +
    "</nav>" +
    '<div class="hfoot">' +
    '<button class="navi" data-nav="overview">' + ico("grid") + "<span>대시보드</span></button>" +
    '<button class="navi" data-nav="factory">' + ico("team") + "<span>팀 허브</span></button>" +
    '<button class="navi" data-nav="settings">' + ico("gear") + "<span>설정</span></button>" +
    "</div>";
};

window.tabHome = function () {
  const st = homeState();
  let na = null;
  try { if (S.gen && typeof nextAction === "function") na = nextAction(); } catch {}
  const nextTab = na ? ({ bible: "setup", cands: "pick" }[na.go] || na.go) : "setup";
  const next = na ? '<div class="hnext"><div class="hx">' + ico("arrow") + '</div><div class="grow"><div class="ht">다음 할 일: ' + esc(na.t) + '</div><div class="hd">' + esc(na.d) + "</div></div>" +
    '<button class="btn hgo" data-act="tab" data-tab="' + nextTab + '" data-nk="image">이어서 하기</button></div>' : "";
  const card = (key, tab, ic, title, desc, left, state, stCls) =>
    '<button class="hcard" data-act="tab" data-tab="' + tab + '" data-nk="' + key + '"><i class="hic ' + key + '">' + ico(ic) + "</i>" +
    "<b>" + title + "</b><p>" + desc + '</p><div class="hcf"><span>' + esc(left) + '</span><span class="' + (stCls || "") + '">' + esc(state) + "</span></div></button>";
  const imgState = st.running ? ["진행 중", "go"] : st.acut ? ["셀렉트 " + st.acut + "장", "ok"] : st.scenes ? ["컷 " + st.scenes + "개", ""] : ["시작 전", ""];
  const cards = '<div class="hcards">' +
    card("image", imgNextTab(), "spark", "이미지 만들기", "컷을 정하고 Flow·Gemini로 후보를 그린 뒤, 마음에 드는 것만 셀렉트로 받아요.", "셀렉트 " + st.acut + "장", imgState[0], imgState[1]) +
    card("video", "acuts", "play", "영상 만들기", "셀렉트를 시작 컷으로 Veo 3.1 Lite 영상을 만들어요. 아쉬운 컷만 Runway로 다시.", "클립 " + st.clips + "개", st.vidRunning ? "진행 중" : st.clips ? "있음" : "대기", st.vidRunning ? "go" : st.clips ? "ok" : "") +
    card("stage3d", "stage3d", "board", "무대 3D", "도면을 넣으면 3D 무대가 서고, 조명을 켜서 돌려 보고 렌더까지.", "도면 → 3D", "열기", "") +
    card("deliver", "deliver", "export", "딜리버리 파일", "LED 규격(13680×540 등)에 맞춰 자르고 이어 붙여 폴더에 정리해요.", st.outs ? "파일 " + st.outs + "개" : "—", st.outs ? "완료" : "시작 전", st.outs ? "ok" : "") +
    "</div>";
  const recent = st.res.filter((x) => x.r.url).slice(-8).reverse();
  const rec = recent.length ? '<h2 class="hh2">최근 만든 것</h2><div class="hrecent">' + recent.map(({ it, r }) =>
    '<div class="hthumb' + (r.aFile ? " a" : "") + '" data-act="genZoom" data-item="' + it.id + '" data-media="' + esc(r.mediaId) + '"><img src="' + esc(r.url) + '" alt=""><span>' + esc(it.title) + "</span></div>").join("") + "</div>" : "";
  return '<div class="home"><div class="crumb">' + esc(S.cur.project.name) + '</div><h1 class="hh">무엇을 할까요?</h1><p class="sub">하고 싶은 일을 누르면 그 일만 차례대로 안내합니다.</p>' +
    (window.adPanel ? adPanel() : "") + next + cards + rec + "</div>";
};

// ---------- AI 디렉터에게 지시 → 팀이 나눠서 진행 → 보고 ----------
/* global call, toast, render, ACT, btn, pill, avatarSvg, CHARS, teamRoles, $ */
const HM = (window.HM = { pid: null, orders: [], draft: "", loading: false, sending: false });
const AD_ROLE = { direction: "AI 디렉터", planning: "기획 담당", generate: "생성 담당", review: "리뷰 담당" };
const who = (role) => { try { return teamRoles()[role]; } catch { return { direction: "sora", planning: "yeojin", generate: "suho", review: "jihyun" }[role]; } };
const whoName = (role) => { const c = typeof CHARS !== "undefined" && CHARS[who(role)]; return (c ? c.name + " · " : "") + AD_ROLE[role]; };
const face = (role, mood) => (typeof avatarSvg === "function" ? '<i class="adav">' + avatarSvg("npc-" + who(role), mood || "idle") + "</i>" : "");

async function adLoad(force) {
  if (!S.cur) return;
  if (!force && HM.pid === S.cur.id) return;
  HM.pid = S.cur.id; HM.loading = true;
  try { HM.orders = await call("ad:list", { id: S.cur.id }); } catch { HM.orders = []; }
  HM.loading = false;
  if (S.view === "project" && !(S.tab === "home" && document.activeElement && document.activeElement.id === "adText")) render();
}
window.adWaiting = () => (HM.pid === (S.cur && S.cur.id) ? HM.orders.filter((o) => o.status === "승인 대기").length : 0);
window.onAdEvent = (d) => { if (S.cur && d.project === S.cur.id) adLoad(true); };

const ST_CLS = { "완료": "ok", "진행 중": "run", "정리 중": "run", "그리는 중": "run", "승인 대기": "warn", "멈춤": "err", "오류": "err", "건너뜀": "", "대기": "" };
function orderCard(o, open) {
  const steps = '<div class="adsteps">' + o.steps.map((s) => '<span class="adst ' + (ST_CLS[s.status] || "") + '" title="' + esc(AD_ROLE[s.role] + " · " + s.status + (s.note ? " — " + s.note : "")) + '">' +
    face(s.role, s.status === "완료" ? "happy" : s.status === "진행 중" ? "work" : s.status === "오류" ? "alert" : "idle") + "<b>" + esc(s.title) + "</b><em>" + esc(s.status) + "</em></span>").join('<i class="adarr"></i>') + "</div>";
  const reps = o.reports.map((r) => '<div class="adrep ' + esc(r.kind || "") + '">' + face(r.role, r.kind === "error" ? "alert" : r.kind === "done" ? "happy" : "idle") +
    '<div class="grow"><div class="adwho">' + esc(whoName(r.role)) + "<span>" + esc(r.at || "") + '</span></div><div class="adtx">' + esc(r.text).replace(/\n/g, "<br>") + "</div></div></div>").join("");
  const acts = o.status === "승인 대기" ? '<div class="adacts">' + btn("승인하고 생성", "adDraw", { cls: "primary", ic: "play", data: { order: o.id } }) + btn("이번엔 생성 안 함", "adSkip", { cls: "ghost", data: { order: o.id } }) + "</div>"
    : o.status === "멈춤" ? '<div class="adacts">' + (o.plan ? btn("다시 이어서", "adRetry", { cls: "primary", data: { order: o.id } }) : btn("같은 지시 다시 보내기", "adResend", { cls: "primary", data: { order: o.id } })) + btn("보고 지우기", "adRemove", { cls: "ghost", data: { order: o.id } }) + "</div>"
    : o.status !== "정리 중" && o.status !== "진행 중" && o.status !== "그리는 중" ? '<div class="adacts">' + btn("보고 지우기", "adRemove", { cls: "ghost small", data: { order: o.id } }) + "</div>" : "";
  return '<details class="adorder ' + (ST_CLS[o.status] || "") + '"' + (open ? " open" : "") + '><summary><span class="adq">“' + esc(o.text) + '”</span><span class="adat">' + esc(o.at) + "</span>" + pill(o.status, ST_CLS[o.status] || "") + "</summary>" +
    steps + '<div class="adreps">' + reps + "</div>" + acts + "</details>";
}
window.adPanel = function () {
  adLoad(false);
  const busyNow = HM.orders.some((o) => o.status === "정리 중" || o.status === "진행 중");
  const ex = ["전체적으로 더 어둡고 차갑게 바꿔서 다시 그려줘", "대본 보고 컷 6개 만들어서 그려줘", "2막 컷만 붉은 포인트로 고쳐줘"];
  const box = '<div class="adbox">' + face("direction", busyNow ? "work" : "idle") +
    '<div class="grow"><div class="adtitle">' + esc(whoName("direction")) + "에게 지시하기</div>" +
    '<p class="muted">한 번만 말하면 AI 디렉터가 일을 나눠 기획·그리기·리뷰 담당에게 넘기고, 끝나면 여기로 보고해요. 그림 생성은 항상 승인을 받은 뒤에만 시작해요.</p>' +
    '<div class="adin"><textarea id="adText" rows="2" placeholder="예) 오프닝은 우주 느낌으로, 파란 톤에 별이 흐르는 컷 4개 만들어서 그려줘">' + esc(HM.draft) + "</textarea>" +
    '<button class="btn primary" data-act="adSend"' + (HM.sending || busyNow ? " disabled" : "") + ">" + ico("arrow") + (busyNow ? "팀이 일하는 중" : "지시하기") + "</button></div>" +
    '<div class="adex">' + ex.map((t) => '<button data-act="adEx" data-t="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div></div></div>";
  const list = HM.orders.slice(0, 6).map((o, i) => orderCard(o, i === 0 || o.status === "승인 대기" || o.status === "멈춤")).join("");
  const errN = HM.orders.filter((o) => o.status === "멈춤" || o.reports.some((r) => r.kind === "error")).filter((o) => !["정리 중", "진행 중", "승인 대기", "그리는 중"].includes(o.status)).length;
  return '<div class="adpanel">' + box + (list ? '<div class="adlist"><div class="adlh">팀 보고' + (errN ? ' <button class="linkbtn" data-act="adClearErr">오류·멈춤 보고 ' + errN + "개 지우기</button>" : "") + "</div>" + list + "</div>" : "") + "</div>";
};
document.addEventListener("input", (e) => { if (e.target && e.target.id === "adText") HM.draft = e.target.value; });
document.addEventListener("keydown", (e) => { if (e.target && e.target.id === "adText" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ACT.adSend(); } });

Object.assign(ACT, {
  async adSend() {
    const t = (($("#adText") && $("#adText").value) || HM.draft || "").trim();
    if (!t) return toast("AI 디렉터에게 할 말을 적어 주세요.", true);
    HM.sending = true;
    try { HM.orders = await call("ad:order", { id: S.cur.id, text: t }); HM.draft = ""; toast(whoName("direction") + ": 받았어요. 팀에 나눠서 진행할게요."); }
    catch (e) { toast(e.message || String(e), true); }
    finally { HM.sending = false; render(); }
  },
  adEx(d) { HM.draft = d.t; render(); const ta = $("#adText"); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } },
  async adDraw(d) {
    const ids = await call("ad:drawIds", { id: S.cur.id, orderId: d.order });
    if (!ids.length) return toast("그릴 컷을 찾지 못했어요.", true);
    S.gen = await call("gen:read", { id: S.cur.id });
    GEN.sel = new Set(ids);
    return ACT.genRun(); // 컷 설명·프롬프트를 보여 주는 기존 승인 창
  },
  async adSkip(d) { HM.orders = await call("ad:skip", { id: S.cur.id, orderId: d.order }); render(); },
  async adRemove(d) { HM.orders = await call("ad:remove", { id: S.cur.id, orderId: d.order }); render(); },
  async adClearErr() { if (!confirm("오류가 났거나 멈춘 보고를 모두 지울까요? (진행 중인 작업은 그대로 둬요)")) return; HM.orders = await call("ad:remove", { id: S.cur.id, errorsOnly: true }); render(); toast("오류·멈춤 보고를 지웠어요."); },
  async adRetry(d) { HM.orders = await call("ad:retry", { id: S.cur.id, orderId: d.order }); render(); },
  async adResend(d) { const o = HM.orders.find((x) => x.id === d.order); if (!o) return; HM.draft = o.text; return ACT.adSend(); },
});

// 홈이 아닌 화면 위쪽: 팀이 일하는 중 / 승인 기다림을 짧게 보여 준다
window.adBanner = function () {
  if (!S.cur) return "";
  adLoad(false);
  const o = HM.orders.find((x) => x.status === "승인 대기") || HM.orders.find((x) => x.status === "진행 중" || x.status === "정리 중");
  if (!o) return "";
  const last = o.reports[o.reports.length - 1];
  const now = o.steps.find((s) => s.status === "진행 중");
  if (o.status === "승인 대기") return '<div class="adbar warn">' + face("generate", "alert") + '<div class="grow"><b>' + esc(whoName("generate")) + "</b> " + esc(last ? last.text : "그릴 준비가 됐어요.") + "</div>" +
    btn("승인하고 생성", "adDraw", { cls: "primary small", ic: "play", data: { order: o.id } }) + btn("이번엔 생성 안 함", "adSkip", { cls: "ghost small", data: { order: o.id } }) + "</div>";
  return '<div class="adbar">' + face(now ? now.role : "direction", "work") + '<div class="grow"><b>' + esc(now ? whoName(now.role) : whoName("direction")) + "</b> " + esc(now ? now.title + " 하는 중이에요…" : "일을 나누는 중이에요…") +
    ' <span class="muted">' + o.steps.map((s) => (s.status === "완료" ? "✓ " : s.status === "진행 중" ? "▸ " : "· ") + s.title).join("  ") + "</span></div>" + btn("팀 보고 보기", "tab", { cls: "ghost small", data: { tab: "home", nk: "home" } }) + "</div>";
};
