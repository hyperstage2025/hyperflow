/* 사용 가이드 — 화면의 한 곳씩 밝게 비추고 설명하는 단계별 튜토리얼 (영상 없음)
   - 앱 가이드: 처음 시작 준비를 마치면 자동으로 한 번
   - 프로젝트 가이드: 처음 프로젝트를 열면 자동으로 한 번
   - 왼쪽 아래 [사용 가이드] 버튼으로 언제든 다시 */
/* global S, ACT, $, esc, ico, call, render */

const TOUR = { steps: null, i: 0, name: "", el: null };

// ---------- 가이드 내용 ----------
const FLOW_HTML = '<div class="tflow">' + ["준비", "만들기", "고르기", "결과"].map((t, i) =>
  '<span class="tf"><b>' + (i + 1) + "</b>" + t + "</span>").join('<i>→</i>') + "</div>";

function appSteps() {
  const hasProj = (S.projects || []).length > 0;
  return [
    { go: () => { S.view = "projects"; }, title: "하이퍼 플로우에 오신 걸 환영합니다",
      body: "공연·행사 영상에 쓸 AI 이미지를 <b>기획 → 생성 → 셀렉 → 납품</b>까지 한 곳에서 진행하는 프로그램입니다. 1~2분이면 둘러볼 수 있어요." + FLOW_HTML },
    { target: '[data-act="newProject"]', title: "새 프로덕션",
      body: "공연 하나 = 프로젝트 하나입니다. 이름·장르·화면 비율을 넣으면 작업 폴더 안에 프로젝트 폴더가 만들어집니다." },
    hasProj ? { target: ".card.proj", title: "프로젝트 열기", body: "카드를 누르면 프로젝트가 열립니다. 처음 열 때 프로젝트 안쪽 가이드가 이어집니다." } : null,
    { target: '[data-nav="taste"]', title: "내 스타일", body: "좋음·셀렉트·피드백을 모아 소라가 당신의 취향을 정리해요. 모든 프로덕션 기획에 참고되고, 언제든 초기화할 수 있어요." },
    { target: '[data-nav="library"]', title: "라이브러리", body: "지금까지 모든 프로덕션에서 만든 이미지가 모여 있습니다. 검색해서 다른 프로젝트의 레퍼런스로 가져올 수 있어요." },
    { target: '[data-nav="presets"]', title: "프리셋", body: "자주 쓰는 스타일(질감·톤 레퍼런스)을 저장해 두고, 새 프로덕션에서 바로 고를 수 있습니다." },
    { target: '[data-nav="start"]', title: "시작 준비", body: "Google(Flow)·Claude·ChatGPT 로그인 상태를 확인하고 다시 로그인하는 곳입니다. 생성이 안 되면 먼저 여기를 보세요." },
    { target: '[data-act="tourOpen"]', title: "가이드 다시 보기",
      body: "이 버튼으로 언제든 가이드를 다시 볼 수 있습니다." + (hasProj ? " 이제 프로젝트를 하나 열어 보세요." : " 이제 <b>새 프로덕션</b>로 시작해 보세요.") },
  ].filter(Boolean);
}

function projectSteps() {
  const tab = (t) => () => { S.view = "project"; S.tab = t; };
  return [
    { go: tab("dash"), title: "프로젝트는 5단계예요",
      body: "왼쪽 메뉴 <b>02 룩 개발 → 03 스토리보드 → 04 생성 → 05 리뷰·셀렉 → 06 딜리버리</b> 순서대로 따라가면 됩니다. 시안·스토리보드·영상은 '더보기'에 있어요." },
    { go: tab("dash"), target: ".fstage", title: "홈 · 하이퍼 공장",
      body: "방향 연구소 → 컷 설계실 → 그리기 스테이지 → 검수 라인 → 출하장을 하트 튜브가 잇고, 진행률만큼 불이 켜지고 하트가 흘러가요. 방향키로 '나'를 움직여 기계 앞에서 Enter로 들어가고, 1~8 이모티콘이나 C(응원하기)로 친구들에게 마음을 전해 보세요. 응원하면 일하는 기계가 부스트!" },
    { go: tab("dash"), target: '.fhud [data-act="teamSetup"]', title: "팀 꾸리기",
      body: "<b>소라·지현·수호·여진</b> 중 누가 AI 디렉터·기획·그리기·검수를 맡을지 직접 정해요. 한 친구가 여러 일을 맡아도 되고, 역할이 없는 친구는 쉼터 광장에서 쉽니다." },
    { go: tab("setup"), target: '[data-tab="setup"]', title: "02 룩 개발",
      body: "공연 정보 → 참고 이미지 → 스타일 정하기를 한 화면에서 위에서부터 채웁니다. 이미지는 <b>복사 후 Ctrl+V(맥 ⌘V)</b>로 붙여 넣어도 돼요. 스타일을 <b>고정</b>하면 모든 컷이 같은 톤으로 나옵니다." },
    { go: tab("scenes"), target: '[data-tab="scenes"]', title: "03 스토리보드",
      body: "만들 컷 목록입니다. 결과가 마음에 안 들면 컷 안의 <b>피드백하고 다시 만들기</b>에 말로 적으면 여진이 프롬프트를 고쳐 줘요." },
    { go: tab("queue"), target: '[data-tab="queue"]', title: "04 생성",
      body: "<b>Flow 열기 → 생성할 창 지정</b>을 한 번 해 두면 수호가 그 창에서 그립니다. 생성 전에는 항상 확인 창에서 승인해요. 막히면 <b>Flow 점검</b>." },
    { go: tab("pick"), target: '[data-tab="pick"]', title: "05 리뷰·셀렉",
      body: "<b>좋음</b>은 다음 생성과 내 스타일에 반영, <b>셀렉트</b>은 최종 확정(2K 저장), 🗑는 휴지통(되돌리기 가능)이에요." },
    { go: tab("deliver"), target: '[data-tab="deliver"]', title: "06 딜리버리", body: "LED·스크린 규격에 맞춰 크기를 맞추고 납품 폴더로 내보냅니다." },
    { go: tab("dash"), target: ".usage", title: "크레딧·사용량",
      body: "Flow 남은 크레딧, ChatGPT 사용률, 오늘 Claude 사용 횟수가 한눈에 보여요. 누르면 자세히 볼 수 있습니다." },
    { go: tab("dash"), target: "#wchat", title: "작업 채팅 · 팀 메신저",
      body: "오른쪽 패널에 말하듯 적으면 팀이 일을 나눠 진행하고, 막히면 물어볼 수도 있어요. 위 탭으로 팀 메신저도 열어요." },
    { go: tab("dash"), title: "준비 끝!", body: "이제 <b>02 룩 개발</b>부터 시작해 보세요. 가이드는 왼쪽 아래 <b>사용 가이드</b>에서 다시 볼 수 있어요." },
  ];
}

// ---------- 화면 ----------
function tourEl() {
  if (TOUR.el) return TOUR.el;
  const root = document.createElement("div");
  root.id = "tour";
  root.innerHTML = '<div class="tblock"></div><div class="thole"></div><div class="tcard" role="dialog" aria-live="polite"></div>';
  document.body.appendChild(root);
  root.querySelector(".tblock").addEventListener("click", (e) => e.stopPropagation());
  TOUR.el = root;
  return root;
}

function place() {
  if (!TOUR.steps) return;
  const s = TOUR.steps[TOUR.i];
  const root = tourEl();
  const hole = root.querySelector(".thole"), card = root.querySelector(".tcard");
  const t = s.target ? document.querySelector(s.target) : null;
  const W = window.innerWidth, H = window.innerHeight;
  if (t) {
    t.scrollIntoView({ block: "nearest", inline: "nearest" });
    const r = t.getBoundingClientRect(), pad = 6;
    Object.assign(hole.style, { display: "block", left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
    root.classList.remove("center");
    const cw = Math.min(380, W - 32), ch = card.offsetHeight || 200;
    let x, y;
    if (r.right + 16 + cw < W) { x = r.right + 16; y = r.top + r.height / 2 - ch / 2; }        // 오른쪽
    else if (r.left - 16 - cw > 0) { x = r.left - 16 - cw; y = r.top + r.height / 2 - ch / 2; } // 왼쪽
    else if (r.bottom + 16 + ch < H) { x = r.left + r.width / 2 - cw / 2; y = r.bottom + 16; }   // 아래
    else { x = r.left + r.width / 2 - cw / 2; y = r.top - 16 - ch; }                           // 위
    x = Math.max(16, Math.min(W - cw - 16, x)); y = Math.max(16, Math.min(H - ch - 16, y));
    Object.assign(card.style, { left: x + "px", top: y + "px", width: cw + "px" });
  } else {
    hole.style.display = "none";
    root.classList.add("center");
    Object.assign(card.style, { left: "", top: "", width: "" });
  }
}

function show(i) {
  TOUR.i = Math.max(0, Math.min(TOUR.steps.length - 1, i));
  const s = TOUR.steps[TOUR.i];
  if (s.go) { s.go(); render(); }
  const root = tourEl();
  const last = TOUR.i === TOUR.steps.length - 1;
  const dots = TOUR.steps.map((_, k) => '<i class="' + (k === TOUR.i ? "on" : k < TOUR.i ? "done" : "") + '"></i>').join("");
  root.querySelector(".tcard").innerHTML =
    '<div class="thead"><span class="tstep">' + (TOUR.i + 1) + " / " + TOUR.steps.length + '</span><button class="tx" data-t="skip" title="가이드 닫기">' + ico("x") + "</button></div>" +
    "<h3>" + esc(s.title) + '</h3><div class="tbody">' + s.body + "</div>" +
    '<div class="tfoot"><div class="tdots">' + dots + '</div><div class="row">' +
    (TOUR.i > 0 ? '<button class="btn small ghost" data-t="prev">이전</button>' : '<button class="btn small ghost" data-t="skip">건너뛰기</button>') +
    '<button class="btn small primary" data-t="' + (last ? "done" : "next") + '">' + (last ? "시작하기" : "다음") + "</button></div></div>";
  root.classList.add("on");
  root.querySelectorAll("[data-t]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); act(b.dataset.t); }));
  requestAnimationFrame(() => { place(); requestAnimationFrame(place); });
  const nb = root.querySelector('[data-t="next"],[data-t="done"]'); if (nb) nb.focus({ preventScroll: true });
}

function act(k) {
  if (k === "next") return show(TOUR.i + 1);
  if (k === "prev") return show(TOUR.i - 1);
  end();
}

function end() {
  if (!TOUR.steps) return;
  const name = TOUR.name;
  TOUR.steps = null;
  if (TOUR.el) TOUR.el.classList.remove("on");
  const key = name === "project" ? "tourProject5" : "tourApp2";
  if (!S.settings[key]) { S.settings[key] = true; call("settings:update", { [key]: true }).catch(() => {}); }
}

function startTour(name) {
  if (name === "project" && !(S.view === "project" && S.cur)) return;
  TOUR.name = name;
  TOUR.steps = name === "project" ? projectSteps() : appSteps();
  show(0);
}
window.startTour = startTour;

// 처음 한 번 자동으로
window.maybeTour = () => {
  if (TOUR.steps || !S.settings || !S.settings.setupDone || !S.settings.workspace) return;
  const modal = $("#modal");
  if (modal && !modal.classList.contains("hidden")) return;
  if (S.view === "projects" && !S.settings.tourApp2) setTimeout(() => startTour("app"), 500);
  else if (S.view === "project" && S.cur && !S.settings.tourProject5) setTimeout(() => startTour("project"), 600);
};

document.addEventListener("keydown", (e) => {
  if (!TOUR.steps) return;
  if (e.key === "Escape") { e.preventDefault(); end(); }
  else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); act(TOUR.i === TOUR.steps.length - 1 ? "done" : "next"); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); act("prev"); }
}, true);
window.addEventListener("resize", () => place());

Object.assign(ACT, {
  tourOpen() {
    if (S.view === "project" && S.cur) return startTourMenu(); // 프로젝트 안에서는 어떤 가이드를 볼지 고르게
    startTour("app");
  },
});

function startTourMenu() {
  const root = tourEl();
  TOUR.steps = [{ title: "사용 가이드", body: '<div class="tmenu"><button class="btn" data-g="project">' + ico("list") + "<span><b>프로젝트 가이드</b><em>준비 → 만들기 → 고르기 → 결과 순서</em></span></button>" +
    '<button class="btn" data-g="app">' + ico("home") + "<span><b>앱 둘러보기</b><em>프로젝트·라이브러리·프리셋·시작 준비</em></span></button></div>" }];
  TOUR.name = "menu";
  show(0);
  root.querySelector(".tstep").textContent = "";
  root.querySelector(".tfoot").innerHTML = '<span></span><button class="btn small ghost" data-t="skip">닫기</button>';
  root.querySelector('[data-t="skip"]').onclick = (e) => { e.stopPropagation(); TOUR.steps = null; root.classList.remove("on"); };
  root.querySelectorAll("[data-g]").forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    startTour(b.dataset.g);
  }));
}
