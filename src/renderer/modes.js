/* 모드 먼저 — "무엇을 만들까요?"에서 고르고, 꼭 필요한 것만 묻고 저장하면 그 일의 단계만 보여 준다.
   이미지(공연 영상 시안) · AI 영상 · 무대 3D · 자료 정리. 같은 프로젝트에서 다른 작업도 더할 수 있다. */
/* global S, G, GEN, ACT, $, esc, ico, btn, call, toast, render, dialogBox, closeDialog, openProject, saveProject, main */

const MODES = {
  image: { label: "IMAGE", ko: "이미지 · 키비주얼", ic: "spark", cls: "image", desc: "AI 이미지 생성부터 셀렉트, 레이어 분리, 규격 출력까지",
    steps: [["setup", "방향 잡기"], ["scenes", "장면"], ["queue", "그리기"], ["pick", "고르기"], ["edit", "레이어 편집"], ["deliver", "납품"]] },
  video: { label: "VIDEO", ko: "AI 영상 · 모션", ic: "play", cls: "video", desc: "셀렉트한 이미지를 Veo 3.1 Lite 모션으로, AE·프리미어 편집까지",
    steps: [["setup", "방향 잡기"], ["scenes", "장면"], ["queue", "그리기"], ["pick", "시작 그림 고르기"], ["acuts", "영상 만들기"], ["edit", "편집 · 프리미어"]] },
  stage3d: { label: "3D STAGE", ko: "무대 3D · 조명", ic: "board", cls: "stage3d", desc: "도면 치수로 무대 모델링, 조명 디자인, 프리비즈 렌더", steps: [["stage3d", "무대 3D"]] },
  plan: { label: "DOCS", ko: "자료 분석 · 제작 리스트", ic: "list", cls: "deliver", desc: "대본·큐시트·기획서를 분석해 제작 리스트와 일정 정리", steps: [["plan", "자료 · 제작 리스트"]] },
};
const MODE_FLOW = { image: "Brief → Scene → Generate → Select → Layer → Delivery", video: "Brief → Scene → Generate → Select → Motion → Edit", stage3d: "Drawing → Spec → Lighting → Render", plan: "Docs → Breakdown → Schedule" };
const SCREENS = [["16:9", "1920x1080", "16:9 (1920×1080)"], ["16:9", "13680x540", "와이드 13680×540"], ["9:16", "1080x1920", "세로 9:16"], ["", "", "직접 입력"]];
const METHODS = {
  ai: { label: "AI 영상 그대로", desc: "Veo 3.1 Lite로 만든 영상을 그대로 써요" },
  ps: { label: "레이어 분리 → 포토샵", desc: "피사체·배경을 마스크 레이어 PSD로 나눠 직접 고쳐요" },
  ae: { label: "레이어 분리 → 애프터 이펙트", desc: "레이어 PSD로 깊이감 카메라 움직임 — 글자·로고는 AE에서" },
  premiere: { label: "프리미어로 길게 (편집)", desc: "장면 순서대로 영상·컷을 이어 붙인 시퀀스 — 긴 영상에" },
};
const curMode = () => (S.cur && S.cur.project && MODES[S.cur.project.mode] ? S.cur.project.mode : "");

// 지금 화면이 모드의 몇 번째 단계인가
function modeStepIndex() {
  const m = MODES[curMode()]; if (!m) return -1;
  const tab = S.tab === "acuts" || (S.tab === "pick" && GEN.pickSub === "acuts") ? "acuts" : ["brief", "bible", "direct"].includes(S.tab) ? "setup" : S.tab === "cands" ? "pick" : S.tab;
  let i = m.steps.findIndex(([t]) => t === tab);
  if (i < 0 && tab === "acuts") i = m.steps.findIndex(([t]) => t === "pick");
  return i;
}
window.modeTitle = (tab) => {
  const m = MODES[curMode()];
  if (!m) return TAB_TITLE[tab];
  const i = modeStepIndex();
  if (i < 0) return (TAB_TITLE[tab] || "").replace(/^[①②③④⑤⑥]\s*/, "");
  return (m.steps.length > 1 ? '<span class="mstepn">' + (i + 1) + " / " + m.steps.length + "</span> " : "") + esc(m.steps[i][1]);
};
/* global TAB_TITLE */

// ---------- 왼쪽 메뉴 (모드 프로젝트) ----------
const _homeSide = window.homeSideHtml;
window.homeSideHtml = function () {
  const mode = curMode();
  if (!mode) return _homeSide();
  const m = MODES[mode], at = modeStepIndex();
  const steps = m.steps.map(([t, l], i) => '<button class="navi mstep' + (i === at ? " on" : "") + '" data-act="modeGo" data-i="' + i + '"><b>' + (i + 1) + "</b><span>" + esc(l) + "</span></button>").join("");
  const wait = window.adWaiting && adWaiting();
  const extra = (S.cur.project.extraModes || []).filter((x) => x !== mode && MODES[x]);
  return '<div class="navproj"><div class="pm">프로젝트</div><div class="pn">' + esc(S.cur.project.name) + '</div><div class="mtag ' + m.cls + '">' + esc(m.label) + "</div></div>" +
    '<nav class="pnav mpnav">' + steps + "</nav>" +
    (extra.length ? '<div class="navg">이 프로젝트의 다른 작업</div>' + extra.map((x) => '<button class="navi" data-act="modeSet" data-m="' + x + '">' + ico(MODES[x].ic) + "<span>" + esc(MODES[x].label) + "</span></button>").join("") : "") +
    '<div class="hfoot">' +
    '<button class="navi' + (S.tab === "home" ? " on" : "") + '" data-act="tab" data-tab="home" data-nk="home">' + ico("msg") + "<span>팀에게 지시 · 보고</span>" + (wait ? '<em class="nb hot">승인</em>' : "") + "</button>" +
    '<button class="navi" data-act="modeAdd">' + ico("plus") + "<span>이 프로젝트로 다른 작업</span></button>" +
    '<button class="navi" data-nav="settings">' + ico("gear") + "<span>설정</span></button>" +
    '<button class="navi back" data-act="back">' + ico("back") + "<span>모든 프로젝트</span></button></div>";
};

// 아래쪽 '다음 단계' (방향 잡기는 자체 '다음 단계로' 버튼이 있다)
window.modeNextBar = function () {
  const m = MODES[curMode()]; if (!m || S.tab === "setup" || S.tab === "home") return "";
  const i = modeStepIndex(); if (i < 0 || i >= m.steps.length - 1) return "";
  const nx = m.steps[i + 1];
  return '<div class="mnext"><span class="muted">' + (i + 1) + " / " + m.steps.length + " 단계</span>" + btn("다음: " + nx[1] + " →", "modeGo", { cls: "primary", data: { i: i + 1 } }) + "</div>";
};

// ---------- 프로젝트 안 '홈' ----------
const _tabHome = window.tabHome;
window.tabHome = function () {
  const mode = curMode();
  if (!mode) {
    // 모드를 아직 안 고른 예전 프로젝트: 여기서 고른다
    const cards = Object.entries(MODES).map(([k, x]) => '<button class="hcard" data-act="modeSet" data-m="' + k + '"><i class="hic ' + x.cls + '">' + ico(x.ic) + "</i><b>" + esc(x.label) + '<span class="mko">' + esc(x.ko || "") + "</span></b><p>" + esc(x.desc) + '</p><div class="hcf"><span>' + esc(MODE_FLOW[k]) + "</span></div></button>").join("");
    return '<div class="home"><div class="crumb">' + esc(S.cur.project.name) + '</div><h1 class="hh">작업 종류 고르기</h1><p class="sub">고르면 그 워크플로의 단계만 보여요. 나중에 다른 작업을 더할 수도 있어요.</p><div class="hcards">' + cards + "</div>" +
      '<div class="mhomead">' + (window.adPanel ? adPanel() : "") + "</div></div>";
  }
  const m = MODES[mode];
  return '<div class="home"><div class="crumb">' + esc(S.cur.project.name) + " · " + esc(m.label) + '</div><h1 class="hh">팀에게 지시 · 보고</h1><p class="sub">한 번만 말하면 아트디렉터가 나눠서 진행하고 여기로 보고해요.</p>' +
    (window.adPanel ? adPanel() : "") + '<div class="mnext">' + btn("작업 단계로 돌아가기 →", "modeGo", { cls: "primary", data: { i: Math.max(0, S.lastStep || 0) } }) + "</div></div>";
};

// ---------- 처음 화면 '무엇을 만들까요?' ----------
const _viewProjects = window.viewProjects;
function modeProjects() {
  const cards = Object.entries(MODES).map(([k, x]) => '<button class="mcard" data-act="modeNew" data-m="' + k + '"><i class="hic ' + x.cls + '">' + ico(x.ic) + '</i><div><b>' + esc(x.label) + '<span class="mko">' + esc(x.ko || "") + "</span></b><em>" + esc(x.desc) + '</em><div class="mflow">' + esc(MODE_FLOW[k]) + "</div></div></button>").join("");
  const tag = (p) => (MODES[p.mode] ? '<span class="tag on">' + esc(MODES[p.mode].label) + "</span>" : '<span class="tag">모드 고르기 전</span>');
  const list = S.projects.map((p) => '<div class="card proj" data-act="open" data-id="' + esc(p.id) + '">' + '<button class="pdel" data-act="projTrash" data-id="' + esc(p.id) + '" title="프로젝트 삭제 (휴지통으로)" aria-label="프로젝트 삭제"><svg class="ico" viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button>' + '<div class="thumb">' + (p.thumb ? '<img src="' + esc(p.thumb) + '" alt="">' : "") + '</div><div class="body"><div class="name">' + esc(p.name) + "</div>" + tag(p) + (p.genre ? '<span class="tag">' + esc(p.genre) + "</span>" : "") + "</div></div>").join("");
  return '<div class="mstart"><div class="mkick">NEW PROJECT</div><h1 class="hh">새 작업</h1><p class="sub">작업 종류를 고르면 그 워크플로의 단계만 보여요. 오른쪽 작업 채팅에 말로 맡겨도 돼요.</p><div class="mcards">' + cards + "</div>" +
    '<div class="hh2row"><h2 class="hh2">프로젝트</h2><button class="btn" data-act="trashOpen">휴지통</button></div>' + (list ? '<div class="grid">' + list + "</div>" : '<p class="muted">아직 프로젝트가 없어요.</p>') + "</div>";
}
window.viewProjects = modeProjects;
/* viewProjects 는 app.js 안에서 이름으로 불린다 → 전역 함수를 바꿔 둔다 */
try { viewProjects = modeProjects; } catch {} // eslint-disable-line no-global-assign

// 고른 뒤: 꼭 필요한 것만 묻고 저장
function modeWizard(mode) {
  const m = MODES[mode];
  return new Promise((resolve) => {
    let scr = 0;
    const chips = SCREENS.map(([r, s, l], i) => '<button class="chip' + (i === 0 ? " on" : "") + '" data-i="' + i + '">' + l + "</button>").join("");
    const needScreen = mode === "image" || mode === "video";
    const methods = mode === "video" ? ["ai", "ae", "premiere"] : mode === "image" ? ["ai", "ps"] : [];
    const mm = dialogBox('<div class="mwz"><div class="mwzh"><i class="hic ' + m.cls + '">' + ico(m.ic) + "</i><div><div class=\"muted\">새 프로젝트</div><h2>" + esc(m.label) + "</h2></div></div>" +
      '<label class="f"><span>프로젝트 이름</span><input id="mwName" placeholder="예) 2026 전국체전 개막식"></label>' +
      (mode !== "plan" ? '<label class="f"><span>' + (mode === "stage3d" ? "어떤 무대인지 한 줄로 (선택)" : "어떤 느낌이면 좋을지 한 줄로") + '</span><input id="mwIntent" placeholder="' + (mode === "stage3d" ? "예) 실내 체육관, 중앙 런웨이, 메인 LED 20m" : "예) 제주 바다와 별자리, 푸른 톤, 웅장하게") + '"></label>' : "") +
      (needScreen ? '<label class="f"><span>화면 (LED 규격)</span><div class="chips" id="mwScr">' + chips + '</div><input id="mwCustom" class="hidden" placeholder="가로x세로 예) 7680x1080"></label>' : "") +
      (mode === "video" ? '<label class="f"><span>전체 길이</span><div class="row"><input id="mwSec" type="number" min="5" value="30" class="mwsec"><span class="muted">초 — 1분이 넘으면 프리미어 편집을 추천해요</span></div></label>' : "") +
      (methods.length ? '<label class="f"><span>제작 방식 — 나중에 바꿀 수 있어요</span><div class="mmeths">' + methods.map((k, i) => '<button class="mmeth' + (i === 0 ? " on" : "") + '" data-k="' + k + '"><b>' + esc(METHODS[k].label) + "</b><em>" + esc(METHODS[k].desc) + "</em></button>").join("") + "</div></label>" : "") +
      '<div class="row spread mwzf"><button class="btn ghost" id="mwNo">← 다른 걸 만들래요</button><button class="btn primary big" id="mwYes">저장하고 시작하기 →</button></div></div>', "wide");
    let method = methods[0] || "";
    mm.querySelectorAll("#mwScr .chip").forEach((b) => (b.onclick = () => { scr = +b.dataset.i; mm.querySelectorAll("#mwScr .chip").forEach((x) => x.classList.toggle("on", x === b)); $("#mwCustom", mm).classList.toggle("hidden", scr !== 3); }));
    mm.querySelectorAll(".mmeth").forEach((b) => (b.onclick = () => { method = b.dataset.k; mm.querySelectorAll(".mmeth").forEach((x) => x.classList.toggle("on", x === b)); }));
    const sec = $("#mwSec", mm);
    if (sec) sec.oninput = () => { if (Number(sec.value) >= 60 && method === "ai") { const b = mm.querySelector('.mmeth[data-k="premiere"]'); if (b) b.click(); } };
    $("#mwNo", mm).onclick = () => { closeDialog(); resolve(null); };
    $("#mwYes", mm).onclick = () => {
      const name = $("#mwName", mm).value.trim();
      if (!name) return toast("프로젝트 이름을 넣어 주세요.", true);
      let ratio = "16:9", screen = "";
      if (needScreen) { if (scr < 3) { ratio = SCREENS[scr][0]; screen = SCREENS[scr][1]; } else { const v = ($("#mwCustom", mm).value || "").replace(/\s/g, "").replace("×", "x"); const mt = /^(\d+)x(\d+)$/.exec(v); if (!mt) return toast("가로x세로로 적어 주세요. 예) 7680x1080", true); screen = mt[1] + "x" + mt[2]; ratio = +mt[1] >= +mt[2] ? "16:9" : "9:16"; } }
      closeDialog();
      resolve({ name, mode, method, ratio, screen, intent: $("#mwIntent", mm) ? $("#mwIntent", mm).value.trim() : "", seconds: sec ? Number(sec.value) || 30 : 30 });
    };
    setTimeout(() => $("#mwName", mm) && $("#mwName", mm).focus(), 50);
  });
}

// ---------- 동작 ----------
const _open = ACT.open;
const goStep = (i) => {
  const m = MODES[curMode()]; if (!m) return;
  i = Math.max(0, Math.min(m.steps.length - 1, i));
  const [tab] = m.steps[i];
  S.lastStep = i;
  try { localStorage.setItem("hfStep:" + S.cur.id, String(i)); } catch {}
  if (tab === "acuts") { S.tab = "pick"; GEN.pickSub = "acuts"; S.navKey = "video"; }
  else { if (tab === "pick") GEN.pickSub = "cands"; S.tab = tab; S.navKey = null; }
  render(); main.scrollTop = 0;
};
Object.assign(ACT, {
  async open(d) {
    await _open(d);
    if (curMode()) { let i = 0; try { i = Number(localStorage.getItem("hfStep:" + S.cur.id)) || 0; } catch {} goStep(i); }
  },
  async modeNew(d) {
    const w = await modeWizard(d.m); if (!w) return;
    let id;
    try { id = await call("project:create", { data: { name: w.name, mode: w.mode, method: w.method, ratio: w.ratio, screen: w.screen, intent: w.intent, seconds: w.seconds, genre: "", styles: [] } }); }
    catch { return; }
    S.projects = await call("projects:list");
    S.tab = "home"; S.sec = 0;
    await _open({ id });
    goStep(0);
    toast(MODES[w.mode].label + " 프로젝트를 만들었어요. 1단계부터 차례대로 하면 돼요.");
  },
  modeGo(d) { goStep(Number(d.i) || 0); },
  async modeSet(d) {
    const p = S.cur.project, prev = p.mode;
    if (prev && prev !== d.m) p.extraModes = [...new Set([...(p.extraModes || []), prev])].filter((x) => x !== d.m);
    p.mode = d.m; await saveProject();
    try { localStorage.setItem("hfStep:" + S.cur.id, "0"); } catch {}
    goStep(0);
  },
  modeAdd() {
    const mode = curMode();
    const opts = Object.entries(MODES).filter(([k]) => k !== mode);
    const m = dialogBox("<h2>이 프로젝트로 다른 작업</h2><p class=\"sub\">같은 프로젝트의 자료·그림을 그대로 쓰면서 다른 작업으로 넘어가요. 지금 작업은 왼쪽 메뉴에 남아요.</p><div class=\"mcards one\">" +
      opts.map(([k, x]) => '<button class="mcard" data-m="' + k + '"><i class="hic ' + x.cls + '">' + ico(x.ic) + "</i><div><b>" + esc(x.label) + "</b><em>" + esc(x.desc) + "</em></div></button>").join("") +
      '</div><div class="row spread"><button class="btn ghost" id="maAll">전체 메뉴 보기</button><button class="btn" id="maNo">닫기</button></div>');
    m.querySelectorAll(".mcard").forEach((b) => (b.onclick = () => { closeDialog(); ACT.modeSet({ m: b.dataset.m }); }));
    $("#maNo", m).onclick = closeDialog;
    $("#maAll", m).onclick = () => { closeDialog(); ACT.fullNav({ on: "1" }); };
  },
});

// ---------- 방식 제안 (알림) ----------
// 프로젝트 상황을 보고 더 쉬운 방식을 제안한다. 처음 뜰 때 PC·휴대폰 알림도 보낸다.
function suggestions() {
  if (!S.cur || !S.gen) return [];
  const p = S.cur.project, g = G(), out = [];
  const items = g.items || [], clips = items.reduce((n, it) => n + (it.videos || []).length, 0), acut = items.reduce((n, it) => n + it.results.filter((r) => r.aFile).length, 0);
  const text = [p.intent, p.must, p.purpose].join(" ");
  if ((Number(p.seconds) >= 60 || items.length >= 8 || clips >= 5) && p.method !== "premiere" && (curMode() === "video" || clips))
    out.push({ key: "premiere", t: "긴 영상은 프리미어로 이어 붙이면 고치기 쉬워요", d: (Number(p.seconds) >= 60 ? "전체 " + p.seconds + "초" : "장면 " + items.length + "개 · 영상 " + clips + "개") + " — 장면 순서대로 시퀀스를 만들어 드려요. 순서·길이·전환을 프리미어에서 바로 고칠 수 있어요.", go: "premiere", label: "프리미어 방식으로" });
  if (/(글자|텍스트|자막|로고|타이틀|문구|카운트|숫자|이름)/.test(text) && p.method !== "ae")
    out.push({ key: "ae-text", t: "글자·로고는 애프터 이펙트에서 얹는 게 좋아요", d: "AI가 그린 글자는 고치기 어렵고 깨지기 쉬워요. 그림은 레이어로 나누고, 글자·로고는 AE에서 얹는 방식을 추천해요.", go: "ae", label: "애프터 이펙트 방식으로" });
  const many = items.filter((it) => (it.round || 1) >= 3);
  if (many.length && p.method !== "ps")
    out.push({ key: "ps-refine", t: "여러 번 다듬은 장면은 포토샵으로 직접 고치면 빨라요", d: many.map((x) => x.title).slice(0, 3).join(", ") + " — A컷을 피사체·배경 레이어 PSD로 나눠 드릴게요. 마스크라 잘못 잘려도 바로 고쳐져요.", go: "ps", label: "포토샵 레이어로" });
  if (curMode() === "video" && acut && !clips && modeStepIndex() < 4)
    out.push({ key: "video-ready", t: "A컷 " + acut + "장으로 영상을 만들 수 있어요", d: "고른 A컷을 시작 장면으로 Veo 3.1 Lite 영상을 만들어요. 만들기 전에 승인을 받아요.", go: "acuts", label: "영상 만들기로" });
  const seen = (k) => { try { return localStorage.getItem("hfSug:" + S.cur.id + ":" + k); } catch { return null; } };
  return out.filter((x) => seen(x.key) !== "off" && seen(x.key) !== "later:" + new Date().toDateString());
}
window.suggestBar = function () {
  const list = suggestions(); if (!list.length) return "";
  const x = list[0];
  try {
    const k = "hfSugN:" + S.cur.id + ":" + x.key;
    if (!localStorage.getItem(k)) { localStorage.setItem(k, "1"); call("suggest:notify", { title: "하이퍼 플로우 · 제안", body: x.t }).catch(() => {}); setTimeout(() => toast("💡 " + x.t), 300); }
  } catch {}
  return '<div class="sugbar"><span class="sugi">💡</span><div class="grow"><b>' + esc(x.t) + '</b><div class="muted">' + esc(x.d) + "</div></div>" +
    btn(x.label, "sugGo", { cls: "primary small", data: { k: x.key, go: x.go } }) + btn("나중에", "sugLater", { cls: "ghost small", data: { k: x.key } }) + btn("다시 안 보기", "sugOff", { cls: "ghost small", data: { k: x.key } }) + "</div>";
};
Object.assign(ACT, {
  async sugGo(d) {
    try { localStorage.setItem("hfSug:" + S.cur.id + ":" + d.k, "off"); } catch {}
    if (d.go === "acuts") { const m = MODES[curMode()]; const i = m ? m.steps.findIndex(([t]) => t === "acuts") : -1; if (i >= 0) return goStep(i); S.tab = "pick"; GEN.pickSub = "acuts"; return render(); }
    S.cur.project.method = d.go; await saveProject();
    const m = MODES[curMode()]; const i = m ? m.steps.findIndex(([t]) => t === "edit") : -1;
    if (i >= 0) goStep(i); else { S.tab = "edit"; render(); }
    toast("편집 방식을 '" + METHODS[d.go].label + "'(으)로 바꿨어요.");
  },
  sugLater(d) { try { localStorage.setItem("hfSug:" + S.cur.id + ":" + d.k, "later:" + new Date().toDateString()); } catch {} render(); },
  sugOff(d) { try { localStorage.setItem("hfSug:" + S.cur.id + ":" + d.k, "off"); } catch {} render(); },
});
window.MODES = MODES; window.METHODS = METHODS;
