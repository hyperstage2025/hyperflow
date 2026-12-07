/* 작업 분야 · 플러그인 — 처음 시작할 때 분야를 고르면 그 분야 플러그인만 켜진다. 설정에서 언제든 켜고 끄기.
   플러그인을 끄면 메뉴 · 명령창 · AI 제안에서 그 기능이 빠진다. 만든 결과물은 지우지 않는다. */
/* global S, ACT, $, esc, ico, call, toast, render, dialogBox, closeDialog */
(function () {
  const P = [
    // [id, group, 이름, 설명, 필요한 플러그인]
    ["core.director", "core", "명령창 · AI 디렉터", "하단 명령창 하나로 지시하고, AI 디렉터가 담당을 나눠 진행 · 보고합니다."],
    ["core.queue", "core", "렌더 큐 · 사용량", "프로그램별 진행 · 대기 순번 · 남은 시간 · 한도를 왼쪽 바와 큐 화면에 표시합니다."],
    ["core.team", "core", "팀 허브", "메신저 · 일정 · 예약 지시 · 요청 보드 · 파일 전송. HYPER FACTORY와 연결됩니다."],
    ["video.image", "video", "AI 이미지 생성", "Flow(나노바나나 2.1) 기본, Gemini · ChatGPT 선택. 생성 전 컷 설명과 프롬프트 승인."],
    ["video.motion", "video", "AI 영상 생성", "Veo 3.1 Lite 기본, 다시 만들 컷만 Runway UNLIMITED."],
    ["video.suggest", "video", "AI 장면 제안", "지시한 컷 외에 AI 디렉터가 더 나은 연출 · 구도 · 전환을 따로 제안합니다.", "video.image"],
    ["video.review", "video", "리뷰 · 셀렉트", "좋음 · 셀렉트 표시, 셀렉트만 4K 순차 다운로드."],
    ["video.deliver", "video", "납품 규격", "LED 규격 맞춤 · 와이드 이어붙이기 · 파일 이름 규칙."],
    ["stage.cad", "stage", "STAGE CAD", "앱 안의 3D 모델러. 선 · 사각형 · 밀고 당기기 · 이동 · 회전 · 치수 · 재질 · 사람 크기 비교."],
    ["stage.drawing", "stage", "도면 출력", "3D 모델에서 평면 · 정면 · 측면도와 치수, 타이틀 블록. PDF · DXF · SVG.", "stage.cad"],
    ["stage.import", "stage", "도면 · 스케치 가져오기", "DWG · DXF · PDF · 사진 · 러프 스케치를 읽어 치수 · 비례대로 3D를 세웁니다."],
    ["stage.light", "stage", "조명 · AI 렌더", "상부 바텐 기준 조명 배치 · 각도 · 밝기, AI 렌더(승인 후)."],
    ["plan.multi", "plan", "멀티 AI 기획", "같은 브리프를 Claude · ChatGPT · Gemini에 보내 기획안을 나란히 비교 · 합치기."],
    ["plan.paper", "plan", "기획서 페이퍼", "합친 기획안을 표지 · 목차 · 구성표 · 일정 · 예산이 있는 문서로.", "plan.multi"],
  ];
  const GROUPS = { core: ["공통", "CORE"], video: ["영상 제작", "VIDEO"], stage: ["무대 제작", "STAGE"], plan: ["기획", "PLANNING"] };
  const ROLES = [
    ["video", "VIDEO PRODUCTION", "영상 제작", "무대 영상 · 브랜드 필름 · 숏폼. AI 이미지 · 영상 생성, 컷 리뷰, 납품 규격까지.", ["video"]],
    ["stage", "STAGE DESIGN", "무대 제작", "도면을 3D로 세우고 직접 모델링, 조명 배치, 도면 출력, 객석 뷰포인트.", ["stage"]],
    ["plan", "PLANNING", "기획", "여러 AI에게 기획안을 받아 비교하고, 좋은 부분을 합쳐 기획서 페이퍼로.", ["plan"]],
    ["event", "EVENT · ALL-IN-ONE", "공연 · 행사 종합", "기획부터 무대, 영상까지 한 팀이 모두 하는 회사용 전체 구성.", ["video", "stage", "plan"]],
    ["graphic", "GRAPHIC · KEY VISUAL", "그래픽 · 키비주얼", "포스터 · 키비주얼 · 인쇄물. 이미지 생성과 리뷰 · 납품 규격.", ["video.image", "video.review", "video.deliver"]],
    ["custom", "CUSTOM", "직접 고르기", "빈 상태로 시작하고 필요한 플러그인만 하나씩 켭니다.", []],
  ];
  const idsFor = (roles) => {
    const out = new Set(P.filter((x) => x[1] === "core").map((x) => x[0]));
    for (const r of roles) { const R = ROLES.find((x) => x[0] === r); if (!R) continue; for (const g of R[4]) P.filter((x) => x[1] === g || x[0] === g).forEach((x) => out.add(x[0])); }
    return [...out];
  };
  // 예전 사용자(분야를 안 고른 사람)는 전부 켜진 것으로 본다
  window.pluginOn = (id) => { const pl = S.settings && S.settings.plugins; return !Array.isArray(pl) || pl.includes(id) || id.startsWith("core."); };
  window.PLUGINS = P;

  // ---------- 처음 시작: 작업 분야 ----------
  const OB = (window.OB = { pick: new Set(["video"]), company: "" });
  window.viewOnboard = function () {
    const sel = OB.pick, ids = idsFor([...sel]);
    const groups = Object.keys(GROUPS).filter((g) => g !== "core").map((g) => { const on = P.filter((x) => x[1] === g && ids.includes(x[0])); return on.length ? '<div class="ob-pg"><div class="ob-pgh"><b>' + GROUPS[g][0] + '</b><span class="nen">' + GROUPS[g][1] + "</span></div>" + on.map((x) => '<div class="ob-pi"><i>+</i>' + esc(x[2]) + "</div>").join("") + "</div>" : ""; }).join("");
    return '<div class="ob">' +
      '<main class="ob-main"><div class="ob-top"><span class="nen">WORKSPACE SETUP · 처음 시작</span><ol class="ob-steps"><li class="on">1 작업 분야</li><li>2 플러그인 확인</li><li>3 시작</li></ol></div>' +
      '<h1>어떤 일을 주로 하시나요?</h1><p class="muted">고른 분야에 맞는 플러그인만 켜서 그 분야의 전문 프로그램처럼 시작합니다. 여러 개를 고를 수 있고, 나중에 설정 › 플러그인에서 언제든 바꿀 수 있어요.</p>' +
      '<label class="f ob-co"><span>회사 · 팀 이름</span><input id="obCo" value="' + esc(OB.company || (S.settings && S.settings.company) || "") + '" placeholder="예: HYPERSTAGE"></label>' +
      '<div class="ob-grid">' + ROLES.map(([k, en, ko, desc, g]) => '<button class="ob-card' + (sel.has(k) ? " on" : "") + '" aria-pressed="' + sel.has(k) + '" data-act="obRole" data-k="' + k + '"><div class="ob-ch"><span class="nen">' + en + '</span><i>' + (sel.has(k) ? "✓" : "") + "</i></div><b>" + ko + "</b><p>" + desc + "</p></button>").join("") + "</div>" +
      '<div class="ob-foot"><span class="muted">고른 분야 ' + sel.size + "개 · 플러그인 " + ids.length + '개가 켜집니다</span><button class="btn" data-act="obSkip">나중에 고르기 (모두 켜기)</button><button class="btn primary" data-act="obDone">이렇게 시작하기</button></div></main>' +
      '<aside class="ob-side"><span class="nen">INSTALL PREVIEW</span><h2>이렇게 시작합니다</h2><div class="ob-pg"><div class="ob-pgh"><b>공통 (항상 포함)</b><span class="nen">CORE</span></div><div class="muted small">대시보드 · 프로덕션 · 명령창 · AI 디렉터 · 렌더 큐 · 에셋 · 팀 허브</div></div>' + groups +
      '<p class="muted small">메뉴 · 새 프로덕션 기본값 · AI 디렉터의 제안 방식이 고른 분야에 맞춰 바뀝니다.</p></aside></div>';
  };
  async function saveSet(patch) { S.settings = await call("settings:update", patch); }

  // ---------- 설정 › 플러그인 ----------
  window.pluginSettingsHtml = function () {
    const on = (id) => window.pluginOn(id);
    const lv = (S.settings && S.settings.suggestLevel) || "some";
    return '<h2>작업 분야 · 플러그인</h2><div class="card plg"><div class="plg-top"><span class="muted">분야: ' + esc(((S.settings && S.settings.roles) || []).map((r) => (ROLES.find((x) => x[0] === r) || [])[2]).filter(Boolean).join(" + ") || "모두") + '</span><button class="btn small" data-act="obAgain">작업 분야 다시 고르기</button></div>' +
      Object.keys(GROUPS).map((g) => '<div class="plg-g"><div class="plg-gh"><b>' + GROUPS[g][0] + '</b><span class="nen">' + GROUPS[g][1] + "</span>" + (g === "core" ? '<small class="muted">항상 켜짐</small>' : "") + '</div><div class="plg-grid">' +
        P.filter((x) => x[1] === g).map(([id, , name, desc, dep]) => '<div class="plg-c' + (on(id) ? "" : " off") + '"><div class="plg-ch"><b>' + esc(name) + '</b><span class="nen">' + id + "</span>" +
          (g === "core" ? "" : '<button class="sw' + (on(id) ? " on" : "") + '" role="switch" aria-checked="' + on(id) + '" aria-label="' + esc(name) + ' 켜기" data-act="plgToggle" data-id="' + id + '"><i></i></button>') + "</div>" +
          '<p class="muted small">' + esc(desc) + "</p>" + (dep ? '<small class="muted">' + esc((P.find((x) => x[0] === dep) || [])[2] || dep) + " 필요</small>" : "") + "</div>").join("") + "</div></div>").join("") +
      '<div class="plg-g"><div class="plg-gh"><b>AI 장면 제안 강도</b><span class="nen">AI DIRECTOR</span></div><div class="seg3">' + [["off", "지시만"], ["some", "버튼으로 (기본)"], ["on", "적극 — 컷을 열면 먼저 제안"]].map(([k, l]) => '<button class="' + (lv === k ? "on" : "") + '" data-act="sugLevel" data-k="' + k + '">' + l + "</button>").join("") + "</div></div></div>";
  };
  if (window.viewSettings) { const _vs = window.viewSettings; window.viewSettings = function () { const h = _vs(); return h.replace("<h1>설정</h1>", "<h1>설정</h1>" + window.pluginSettingsHtml()); }; }

  Object.assign(ACT, {
    obRole(d) { const k = d.k; if (OB.pick.has(k)) OB.pick.delete(k); else { if (k === "custom") OB.pick.clear(); else OB.pick.delete("custom"); OB.pick.add(k); } const c = $("#obCo"); if (c) OB.company = c.value; render(); },
    async obDone() { const c = $("#obCo"); await saveSet({ roles: [...OB.pick], plugins: idsFor([...OB.pick]), rolesDone: true, company: c ? c.value.trim() : "" }); S.view = "overview"; toast("작업 분야에 맞게 준비했어요. 설정 › 플러그인에서 언제든 바꿀 수 있어요."); render(); },
    async obSkip() { await saveSet({ rolesDone: true, roles: ["event"], plugins: P.map((x) => x[0]) }); S.view = "overview"; render(); },
    obAgain() { OB.pick = new Set((S.settings && S.settings.roles) || ["video"]); S.view = "onboard"; render(); },
    async plgToggle(d) {
      let cur = Array.isArray(S.settings.plugins) ? S.settings.plugins.slice() : P.map((x) => x[0]);
      if (cur.includes(d.id)) { cur = cur.filter((x) => x !== d.id && (P.find((y) => y[0] === x) || [])[4] !== d.id); }
      else { cur.push(d.id); const dep = (P.find((x) => x[0] === d.id) || [])[4]; if (dep && !cur.includes(dep)) cur.push(dep); }
      await saveSet({ plugins: cur }); render();
    },
    async sugLevel(d) { await saveSet({ suggestLevel: d.k }); render(); },
  });

  // 첫 실행: 시작 준비가 끝났고 분야를 아직 안 골랐으면 분야 고르기 화면
  const _render = window.render;
  window.render = function () {
    if (S.settings && S.settings.setupDone && S.settings.workspace && !S.settings.rolesDone && S.view !== "start" && S.view !== "onboard" && window.HF_APP !== "factory") S.view = "onboard";
    if (S.view === "onboard") {
      const m = document.getElementById("main"); document.getElementById("side").innerHTML = "";
      m.innerHTML = window.viewOnboard(); m.classList.add("fit"); m.classList.remove("wide");
      document.body.classList.add("ob-on"); return;
    }
    document.body.classList.remove("ob-on");
    return _render.apply(this, arguments);
  };
})();
