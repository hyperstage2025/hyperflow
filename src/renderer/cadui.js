/* STAGE CAD 화면 — 프로덕션의 '무대 모델러' 탭 (도구 막대 · 부재 라이브러리 · 3D 뷰 · 속성 · 레이어 · 재질 · 수치 입력 · 도면) */
/* global S, ACT, $, esc, ico, call, toast, render, busy, pickUpload, dialogBox, closeDialog */
(function () {
  const CU = (window.CU = { ed: null, pid: null, host: null, view: "model", saveT: null, savedAt: 0, dirty: false, sel: [], measure: "" });
  const TOOLS = [
    ["select", "선택", "Space", '<path d="M4 2l10 6-4.5 1.2L12 15l-2 1-2.3-5.6L4 13z"/>'],
    ["line", "선", "L", '<path d="M3 15L15 3"/>'],
    ["rect", "사각형", "R", '<rect x="3" y="4" width="12" height="10"/>'],
    ["circle", "원", "C", '<circle cx="9" cy="9" r="6"/>'],
    ["push", "밀고 당기기", "P", '<path d="M3 12h9v3H3zM7.5 10V3M5 5.5L7.5 3 10 5.5"/>'],
    ["move", "이동 · 복사(Ctrl)", "M", '<path d="M9 2v14M2 9h14M9 2L7 4M9 2l2 2M9 16l-2-2M9 16l2-2M2 9l2-2M2 9l2 2M16 9l-2-2M16 9l-2 2"/>'],
    ["rotate", "회전", "Q", '<path d="M14 9a5 5 0 11-1.5-3.5M14 3v3h-3"/>'],
    ["scale", "크기 조절", "S", '<path d="M3 15V9M3 15h6M15 3v6M15 3H9M4 14L14 4"/>'],
    ["offset", "오프셋", "F", '<rect x="2" y="2" width="14" height="14"/><rect x="5.5" y="5.5" width="7" height="7"/>'],
    ["tape", "줄자 (Ctrl 안내선)", "T", '<path d="M2 12l10-10 4 4-10 10zM6 8l1.5 1.5M8.5 5.5L10 7M3.5 10.5L5 12"/>'],
    ["dim", "치수", "D", '<path d="M3 6v8M15 6v8M3 10h12M5 8l-2 2 2 2M13 8l2 2-2 2"/>'],
    ["paint", "페인트 (재질)", "B", '<path d="M3 10l6-6 5 5-6 6zM14 9c1 1.5 2 3 1.2 4.2-.8 1-2.2.2-1.6-1.3"/>'],
    ["erase", "지우개", "E", '<path d="M3 12l6-7 6 5-5 5H6zM8 15h8"/>'],
    ["orbit", "돌려 보기", "O", '<path d="M9 4a7 3 0 110 10 7 3 0 010-10zM9 2v14"/>'],
    ["pan", "화면 이동", "H", '<path d="M6 9V4a1 1 0 012 0v4M8 8V3a1 1 0 012 0v5M10 8V4a1 1 0 012 0v5M12 9V6a1 1 0 012 0v5c0 3-2 5-5 5s-4-1-5-3l-2-3a1 1 0 011.5-1.3L6 10"/>'],
  ];
  const COMPS = [
    ["deck", "무대 덱", "12000 × 8000 · H 1200", {}],
    ["deck", "덱 1장", "1220 × 2440", { w: 1220, d: 2440, h: 600 }],
    ["stairs", "계단", "W 1220 · 단 200", {}],
    ["truss", "박스 트러스", "12m · 400", {}],
    ["tower", "트러스 타워", "H 7000", {}],
    ["led", "LED 월", "24 × 10장 · P3.9", {}],
    ["light", "무빙 라이트", "Spot", {}],
    ["speaker", "라인어레이", "8단", {}],
    ["seats", "객석 블록", "10열 × 20석", {}],
    ["person", "사람", "1.7 m · 크기 비교", {}],
    ["person", "사람 (손 든)", "1.7 m", { pose: 1 }],
    ["drape", "다리막", "W 2000 · H 8000", { kind: "leg" }],
    ["drape", "머리막", "W 14000 · H 1800", { kind: "border", w: 14000, h: 1800 }],
    ["drape", "배경막", "W 14000 · H 8000", { kind: "back", w: 14000, h: 8000 }],
    ["drape", "주막 (열림)", "W 14000 · H 8000", { kind: "main", w: 14000, h: 8000 }],
    ["cam", "카메라", "35mm · 16:9 · 시야 체크", {}],
    ["box", "상자", "1000 각", {}],
    ["cyl", "원기둥", "Ø1000", {}],
  ];
  const svg = (d, s) => '<svg viewBox="0 0 18 18" width="' + (s || 18) + '" height="' + (s || 18) + '" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  const pid = () => (S.cur && S.cur.id) || null;

  // ---------- 화면 ----------
  // 3D 무대: 모델러 · 도면 · 도면에서 세우기(조명 프리비즈)를 한 화면 위 전환으로
  // 3D 무대 한 흐름: ① 무대 만들기 → ② 모델 다듬기 → ③ 맵핑 · 조명 (어느 방식으로 만들어도 ②·③은 같은 3D 모델)
  window.stageSteps = function (n, sub) {
    const st = [[1, "무대 만들기"], [2, "모델 다듬기"], [3, "맵핑 · 조명"]];
    return '<div class="stg3" role="tablist">' + st.map(([k, t]) => '<button role="tab" class="stg3b' + (k === n ? " on" : "") + (k < n ? " done" : "") + '" data-act="stg3" data-n="' + k + '"><span>' + k + "</span>" + t + "</button>").join('<i class="stg3bar"></i>') + "</div>" + (sub || "");
  };
  window.stageSeg = function (cur) {
    const b = (k, t, act, extra) => '<button role="tab" class="' + (cur === k ? "on" : "") + '" data-act="' + act + '"' + (extra || "") + ">" + t + "</button>";
    return '<div class="cad-seg stg" role="tablist">' + b("model", "모델링", "stageGo", ' data-v="model"') + b("sheet", "도면 (2D)", "stageGo", ' data-v="sheet"') + b("stage3d", "도면에서 세우기 · 조명", "stageGo", ' data-v="stage3d"') + "</div>";
  };
  window.tabCad = function () {
    const v = CU.view;
    return '<div class="cadw' + (CU.fs && v === "model" ? " fs" : "") + '">' +
      '<div class="cad-head"><div class="cad-ttl"><span class="nen">3D STAGE · ' + esc((S.cur && S.cur.project && S.cur.project.name) || "") + '</span><h1>3D 무대</h1></div>' +
      stageSteps(2, '<div class="cad-seg stg small" role="tablist"><button class="' + (v !== "sheet" ? "on" : "") + '" data-act="stageGo" data-v="model">모델링</button><button class="' + (v === "sheet" ? "on" : "") + '" data-act="stageGo" data-v="sheet">도면 (2D)</button></div>') +
      '<span class="cad-save" id="cadSave"></span>' +
      '<div class="cad-hbtn">' +
      '<button class="btn" data-act="cadSaveVer" title="지금 모델을 이름 붙여 저장 (Ctrl+S) — 자동 저장과 별개로 이 시점으로 돌아올 수 있어요">' + svg('<path d="M3 3h9l3 3v9H3z"/><path d="M6 3v4h6V3M6 15v-5h6v5"/>', 15) + "저장</button>" +
      '<button class="btn" data-act="cadVersions" title="저장한 버전 보기 · 불러오기">' + svg('<circle cx="9" cy="9" r="6.5"/><path d="M9 5.5V9l2.5 1.5"/>', 15) + "버전</button>" +
      '<button class="btn primary cad-aibtn" data-act="cadAi" title="말로 설명하면 AI가 3D 부재를 만들고 고쳐요">' + svg('<path d="M9 2.5l1.4 3.6L14 7.5l-3.6 1.4L9 12.5 7.6 8.9 4 7.5l3.6-1.4z"/><path d="M14 12l.6 1.4L16 14l-1.4.6L14 16l-.6-1.4L12 14l1.4-.6z"/>', 15) + "AI 모델링</button>" +
      '<button class="btn" data-act="cadMenu" data-m="in">' + svg('<path d="M9 13V3M5 9l4 4 4-4M3 15h12"/>', 15) + "가져오기</button>" +
      '<button class="btn" data-act="cadMenu" data-m="out">' + svg('<path d="M9 3v10M5 7l4-4 4 4M3 15h12"/>', 15) + "내보내기</button>" +
      '<button class="btn" data-act="cadMenu" data-m="app">' + svg('<rect x="2.5" y="3" width="13" height="10" rx="2"/><path d="M6 16h6"/>', 15) + "외부 앱</button>" +
      (v === "model" ? '<button class="btn" data-act="cadFs" title="전체화면 (F11)">' + svg('<path d="M3 7V3h4M15 7V3h-4M3 11v4h4M15 11v4h-4"/>', 15) + '전체화면</button>' : '<button class="btn primary" data-act="cadPrint">PDF로 저장 · 인쇄</button>') + "</div></div>" +
      (v === "sheet" ? sheetHtml() :
      '<div class="cad-body' + (cadLibFold() ? " libfold" : "") + '">' +
        '<div class="cad-tools" role="toolbar" aria-label="모델링 도구">' + TOOLS.map(([k, l, key, d]) => '<button class="cad-tb" data-act="cadTool" data-t="' + k + '" title="' + l + " (" + key + ')" aria-label="' + l + '">' + svg(d) + "</button>").join("") +
          '<span class="cad-tsep"></span><button class="cad-tb cad-libopen" data-act="cadLibFold" title="무대 부재 목록 펼치기" aria-label="무대 부재 목록 펼치기">' + svg('<path d="M3 3h5v12H3zM11 6l3 3-3 3"/>') + '</button><button class="cad-tb" data-act="cadUndo" title="실행 취소 (Ctrl+Z)" aria-label="실행 취소">' + svg('<path d="M6 5L3 8l3 3M3 8h8a4 4 0 010 8H8"/>') + '</button><button class="cad-tb" data-act="cadRedo" title="다시 실행 (Ctrl+Y)" aria-label="다시 실행">' + svg('<path d="M12 5l3 3-3 3M15 8H7a4 4 0 000 8h3"/>') + "</button></div>" +
        '<aside class="cad-lib" aria-label="부재 라이브러리"><div class="cad-libh"><div class="nen">COMPONENTS · 무대 부재</div><button class="cad-libfold" data-act="cadLibFold" title="접기 — 3D 화면을 넓게" aria-label="무대 부재 목록 접기">' + svg('<path d="M11 4L6 9l5 5"/>') + "</button></div>" +
          COMPS.map(([t, n, sub, p], i) => '<button class="cad-comp" data-act="cadPlace" data-i="' + i + '"><b>' + n + "</b><span>" + sub + "</span></button>").join("") +
          '<p class="cad-note">누르고 3D 화면에 클릭하면 실제 치수로 놓여요. Shift를 누르고 클릭하면 계속 놓을 수 있어요.</p></aside>' +
        '<section class="cad-vp" data-slot="cadvp" aria-label="3D 화면"></section>' +
        '<aside class="cad-side" id="cadSide" aria-label="속성 · 레이어"></aside>' +
      "</div>" +
      '<div class="cad-bar"><span class="nen">VALUE</span><input id="cadVcb" class="cad-vcb" aria-label="수치 입력" placeholder="길이 · 가로,세로 · 각도 입력 후 Enter"><span class="cad-meas" id="cadMeas"></span>' +
        '<label class="cad-chk"><input type="checkbox" id="cadSnap" checked> 스냅</label><label class="cad-chk" title="사람 · 상자 · 세트를 옮기면 아래 무대나 세트 윗면에 자동으로 올라가요"><input type="checkbox" id="cadFloor" checked> 바닥에 붙이기</label><label class="cad-chk">격자 <select id="cadGrid"><option>10</option><option selected>50</option><option>100</option><option>500</option></select> mm</label>' +
        '<div class="cad-vb"><button data-act="cadCam" data-v="top">위</button><button data-act="cadCam" data-v="front">정면</button><button data-act="cadCam" data-v="right">측면</button><button data-act="cadCam" data-v="iso">ISO</button><button data-act="cadCam" data-v="fit" title="전체 보기 (Shift+Z)">전체</button><button data-act="cadOrtho" id="cadOrthoB">평행 투영</button><button data-act="cadSection" id="cadSecB">단면</button></div></div>') +
      "</div>";
  };
  function cadLibFold() { try { return localStorage.getItem("hf.cadLibFold") === "1"; } catch { return false; } }
function sheetHtml() {
    if (!CU.ed) return '<div class="card muted">3D 모델을 먼저 열어 주세요.</div>';
    const svgs = CAD.sheetSVG(CU.ed.m, { project: (S.cur && S.cur.project && S.cur.project.name) || "", title: "무대 일반도" });
    CU.lastSvg = svgs;
    return '<div class="cad-sheetw"><div class="cad-sheet">' + svgs + '</div><aside class="cad-side"><div class="nen">SHEET</div><p class="cad-note">3D 모델에서 평면 · 정면 · 측면을 자동으로 그립니다. 모델을 고치면 도면도 바로 바뀌어요.</p>' +
      '<button class="btn" data-act="cadExport" data-k="svg">SVG 저장</button><button class="btn" data-act="cadExport" data-k="dxf">DXF (평면) 저장</button><button class="btn primary" data-act="cadPrint">PDF로 저장 · 인쇄</button>' +
      '<p class="cad-note">회사 도면 양식(타이틀 블록)은 다음 단계에서 넣을 수 있게 할게요. 지금은 기본 양식이에요.</p></aside></div>';
  }
  // 오른쪽: 선택한 부재 속성 · 레이어 · 재질
  function sideHtml() {
    const sel = CU.sel, ed = CU.ed;
    const field = (label, key, val, step) => '<label class="cad-f"><span>' + label + '</span><input type="number" data-cad="' + key + '" value="' + Math.round(val * 100) / 100 + '" step="' + (step || 10) + '"></label>';
    let props = "";
    if (sel.length === 1) {
      const e = sel[0], p = e.p, T = CAD.TYPES[e.type] || {};
      props = '<div class="cad-sec"><div class="nen">PROPERTIES · ' + esc(T.ko || e.type) + '</div><label class="cad-f wide"><span>이름</span><input data-cad="name" value="' + esc(e.name || "") + '"></label>' +
        '<div class="cad-grid">' + field("X", "x", e.x) + field("Y", "y", e.y) + field("Z (바닥)", "z", e.z) + field("회전° (Z)", "rz", e.rz || 0, 1) + field("기울기° (X)", "rx", e.rx || 0, 1) + field("기울기° (Y)", "ry", e.ry || 0, 1) + "</div><div class=\"cad-grid\">" +
        ["w:가로", "d:깊이", "h:높이", "r:반지름", "len:길이", "size:단면", "cols:가로 장수", "rows:세로 장수", "pw:패널 가로", "ph:패널 세로", "pitch:피치", "steps:단 수", "rise:단 높이", "run:단 깊이", "sp:좌석 간격", "gap:열 간격", "rake:단차", "n:단 수", "tilt:기울기°", "lens:렌즈 mm"]
          .map((x) => x.split(":")).filter(([k]) => typeof p[k] === "number").map(([k, l]) => field(l, "p." + k, p[k], ["cols", "rows", "steps", "n"].includes(k) ? 1 : k === "pitch" ? 0.1 : 10)).join("") + "</div>" +
        (e.type === "ref" ? '<div class="cad-grid"><label class="cad-f"><span>파일 단위</span><select data-cad="p.scale">' + [["0.001", "mm"], ["0.01", "cm"], ["0.0254", "inch"], ["1", "m"]].map(([v, l]) => '<option value="' + v + '"' + (Math.abs((p.scale || 0) - Number(v)) < 1e-9 ? " selected" : "") + ">" + l + "</option>").join("") + "</select></label>" + field("배율 (m/단위)", "p.scale", p.scale || 1, 0.001) + '</div><div class="cad-info">' + esc((p.ext || "").toUpperCase().slice(1)) + " 모델 · " + (p.size ? p.size.map((v) => Math.round(v).toLocaleString()).join(" × ") + " mm" : "불러오는 중…") + " · Tab을 누르면 점·선·면 편집 (메쉬로 바뀜)</div>" : "") +
        (e.type === "led" ? (() => { const L = CAD.ledInfo(p); return '<div class="cad-info"><b>' + L.W.toLocaleString() + " × " + L.H.toLocaleString() + " mm</b> · " + L.n + "장 · 해상도 <b>" + L.res[0] + " × " + L.res[1] + "</b></div>"; })() : "") +
        (e.type === "cam" ? (() => { const f = CAD.camFov(p); return '<div class="cad-grid"><label class="cad-f"><span>화면 비율</span><select data-cad="p.aspect">' + [[16 / 9, "16:9"], [21 / 9, "21:9"], [4 / 3, "4:3"], [1, "1:1"], [9 / 16, "9:16"], [32 / 9, "32:9 (와이드 LED)"]].map(([v, l]) => '<option value="' + v + '"' + (Math.abs((p.aspect || 16 / 9) - v) < 0.01 ? " selected" : "") + ">" + l + "</option>").join("") + '</select></label><label class="cad-f"><span>렌즈 빠르게</span><select data-cad="p.lens">' + [14, 18, 24, 35, 50, 85, 135, 200].map((v) => '<option value="' + v + '"' + (p.lens === v ? " selected" : "") + ">" + v + "mm</option>").join("") + "</select></label></div>" +
          '<div class="cad-info">화각 <b>가로 ' + f.h.toFixed(1) + "° · 세로 " + f.v.toFixed(1) + "°</b> · 렌즈 높이 <b>" + (e.z / 1000).toFixed(2) + " m</b></div>" +
          '<div class="cad-row"><button class="btn primary" data-act="cadCamLook" data-id="' + e.id + '">이 카메라로 보기</button><button class="btn" data-act="cadCamFit" data-id="' + e.id + '">지금 화면으로 맞추기</button></div>'; })() : "") +
        (e.type === "drape" ? '<div class="cad-grid"><label class="cad-f"><span>막 종류</span><select data-cad="p.kind">' + Object.entries(CAD.DRAPE_KO).map(([k, l]) => '<option value="' + k + '"' + (p.kind === k ? " selected" : "") + ">" + l + "</option>").join("") + "</select></label>" + (p.kind === "main" ? '<label class="cad-f"><span>열림 %</span><input type="number" data-cad="p.open" min="0" max="1" step="0.1" value="' + (p.open == null ? 1 : p.open) + '"></label>' : "") + "</div>" : "") +
        (e.type === "person" ? '<label class="cad-f wide"><span>자세</span><select data-cad="p.pose"><option value="0"' + (p.pose ? "" : " selected") + '>서 있기</option><option value="1"' + (p.pose === 1 ? " selected" : "") + ">손 들기</option></select></label>" : "") +
        '<div class="cad-grid"><label class="cad-f"><span>레이어</span><select data-cad="layer">' + ed.m.layers.map((l) => '<option' + (l.name === e.layer ? " selected" : "") + ">" + esc(l.name) + "</option>").join("") + '</select></label><label class="cad-f"><span>재질</span><select data-cad="mat">' + Object.entries(CAD.MATS).map(([k, m]) => '<option value="' + k + '"' + (k === e.mat ? " selected" : "") + ">" + m.ko + "</option>").join("") + "</select></label></div>" +
        (["led", "cam", "light", "person", "speaker", "seats", "line"].includes(e.type) ? "" : (() => { const on = e.screen === true || (e.screen !== false && e.mat === "led"); return '<div class="cad-row"><button class="btn' + (on ? " primary" : "") + '" data-act="cadScreen" title="③ 맵핑에서 이 부재의 옆면에 영상·이미지를 띄웁니다 (곡면·코너 LED는 펼쳐서 이어 붙여요)">' + (on ? "✓ LED 화면으로 쓰는 중" : "LED 화면으로 쓰기") + "</button></div>"; })()) +
        '<div class="cad-row"><button class="btn" data-act="cadDup">복제</button><button class="btn" data-act="cadDel">삭제</button></div></div>';
    } else if (sel.length > 1) props = '<div class="cad-sec"><div class="nen">SELECTION</div><p>' + sel.length + '개를 골랐어요.</p><div class="cad-row"><button class="btn" data-act="cadGroup">묶기 (Ctrl+G)</button><button class="btn" data-act="cadUngroup">풀기</button><button class="btn" data-act="cadDel">삭제</button></div></div>';
    else props = '<div class="cad-sec"><div class="nen">PROPERTIES</div><p class="cad-note">부재를 고르면 치수를 숫자로 바꿀 수 있어요. 도구를 쓰는 중에는 아래 VALUE 칸에 숫자를 치고 Enter.</p></div>';
    // 오브젝트 목록 (아웃라이너): 만든 것 하나하나 — 눈으로 보이기·숨기기, 누르면 고르기 (Shift·Ctrl로 여러 개)
    const selIds = new Set(sel.map((e) => e.id));
    const EYE = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>';
    const EYE_OFF = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 2l12 12M6.6 3.7A7 7 0 0 1 8 3.5c4.1 0 6.5 4.5 6.5 4.5a12 12 0 0 1-1.9 2.4M4 5a11 11 0 0 0-2.5 3s2.4 4.5 6.5 4.5c1 0 1.9-.2 2.7-.6"/></svg>';
    const outl = '<div class="cad-sec"><div class="nen">OBJECTS · 오브젝트 <em class="cad-cnt">' + ed.m.ents.length + '</em></div><div class="cad-outl">' +
      (ed.m.ents.length ? ed.m.layers.map((l) => { const es = ed.m.ents.filter((e) => e.layer === l.name); if (!es.length) return ""; return '<div class="cad-olh">' + esc(l.name) + (l.vis === false ? " · 숨김" : "") + "</div>" +
        es.map((e) => '<div class="cad-or' + (selIds.has(e.id) ? " on" : "") + (e.hidden || l.vis === false ? " off" : "") + '" data-act="cadPick" data-id="' + esc(e.id) + '"><button class="cad-eye" data-act="cadEye" data-id="' + esc(e.id) + '" title="' + (e.hidden ? "보이기" : "숨기기") + '">' + (e.hidden ? EYE_OFF : EYE) + '</button><span class="cad-on">' + esc(e.name || (CAD.TYPES[e.type] || {}).ko || e.type) + '</span><em>' + esc((CAD.TYPES[e.type] || {}).ko || e.type) + "</em></div>").join(""); }).join("")
        + ed.m.ents.filter((e) => !ed.m.layers.some((l) => l.name === e.layer)).map((e) => '<div class="cad-or' + (selIds.has(e.id) ? " on" : "") + '" data-act="cadPick" data-id="' + esc(e.id) + '"><button class="cad-eye" data-act="cadEye" data-id="' + esc(e.id) + '">' + (e.hidden ? EYE_OFF : EYE) + '</button><span class="cad-on">' + esc(e.name || e.type) + "</span></div>").join("")
        : '<p class="cad-note">아직 만든 것이 없어요. 왼쪽 도구나 AI 모델링으로 만들어 보세요.</p>') + "</div></div>";
    const layers = '<div class="cad-sec"><div class="nen">LAYERS · 레이어</div>' + ed.m.layers.map((l, i) => '<label class="cad-ly"><input type="checkbox" data-cadly="' + i + '"' + (l.vis !== false ? " checked" : "") + '><i data-bg="' + (CAD.LAYER_COLORS[l.name] || "#8a90a0") + '"></i>' + esc(l.name) + '<em>' + ed.m.ents.filter((e) => e.layer === l.name).length + "</em></label>").join("") + '<button class="linkbtn" data-act="cadLayerAdd">+ 레이어</button></div>';
    const allMats = Object.keys(CAD.MATS).concat(Object.keys(ed.m.mats || {}).filter((k) => !CAD.MATS[k]));
    const md = CAD.matDef(ed.matPick), cm = (ed.m.mats || {})[ed.matPick] || {};
    const sl = (label, key, val, min, max, step) => '<label class="cad-sl"><span>' + label + "</span><input type=\"range\" data-cadm=\"" + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"><em>' + val + "</em></label>";
    const mats = '<div class="cad-sec"><div class="nen">COLOR · 색 팔레트</div><div class="cad-mats cad-pal">' + CAD.QUICK_COLORS.map((c) => '<button class="cad-mat" draggable="true" data-drag="' + c + '" data-act="cadColor" data-c="' + c + '" title="' + c + ' — 부재 위로 끌어다 놓기" data-bg="' + c + '"></button>').join("") + '<label class="cad-mat pick" title="다른 색 고르기"><input type="color" id="cadPalPick" value="#ffffff"></label></div><p class="cad-note">색이나 재질을 3D 화면의 부재 위로 끌어다 놓으면 바로 입혀져요.</p></div>' +
      '<div class="cad-sec"><div class="nen">MATERIALS · 재질</div><div class="cad-mats">' + allMats.map((k) => { const d = CAD.matDef(k); return '<button class="cad-mat' + (ed.matPick === k ? " on" : "") + '" draggable="true" data-drag="' + k + '" data-act="cadMatPick" data-k="' + k + '" title="' + esc(d.ko || k) + ' — 부재 위로 끌어다 놓기" aria-label="' + esc(d.ko || k) + '" data-bg="' + (d.color || "#ccc") + '"' + (d.map ? ' data-img="' + esc(d.map) + '"' : "") + "></button>"; }).join("") + '<button class="cad-mat add" data-act="cadMatNew" title="새 재질" aria-label="새 재질">+</button></div>' +
      '<div class="cad-med"><div class="cad-medh"><b>' + esc(md.ko || ed.matPick) + "</b>" + (md.map ? '<span class="tag">텍스처</span>' : "") + "</div>" +
      '<label class="cad-sl"><span>색</span><input type="color" data-cadm="color" value="' + (md.color || "#ffffff") + '"></label>' +
      sl("거칠기 (roughness)", "rough", md.rough == null ? 0.8 : md.rough, 0, 1, 0.01) + sl("금속성 (metalness)", "metal", md.metal || 0, 0, 1, 0.01) +
      (md.map ? sl("요철 (bump)", "bump", md.bump || 0, 0, 1, 0.05) + sl("텍스처 크기 mm", "scale", md.scale || 1000, 100, 6000, 50) : "") +
      '<div class="cad-row"><button class="btn" data-act="cadTexRef">레퍼런스 사진으로 텍스처</button><button class="btn" data-act="cadTexAI">AI로 텍스처 만들기</button>' + (md.map ? '<button class="btn" data-act="cadTexClear">텍스처 빼기</button>' : "") + "</div>" +
      '<div class="cad-row"><button class="btn primary" data-act="cadMatApply"' + (CU.sel.length ? "" : " disabled") + ">고른 부재에 입히기</button><button class=\"btn\" data-act=\"cadTool\" data-t=\"paint\">페인트 도구</button></div>" +
      (Object.keys(cm).length && CAD.MATS[ed.matPick] ? '<button class="linkbtn" data-act="cadMatReset">기본값으로</button>' : "") + "</div></div>";
    const stats = '<div class="cad-sec"><div class="nen">MODEL</div><p class="cad-note">부재 ' + ed.m.ents.length + "개 · 치수 " + (ed.m.dims || []).length + "개</p></div>";
    return outl + props + layers + mats + stats;
  }
  function paintSide() { const el = $("#cadSide"); if (el && CU.ed && CU.view === "model") { el.innerHTML = sideHtml(); el.querySelectorAll("[data-bg]").forEach((x) => { x.style.background = x.dataset.bg; if (x.dataset.img) { x.style.backgroundImage = "url(\"" + x.dataset.img + "\")"; x.style.backgroundSize = "cover"; } }); } }
  function paintTool(t) { document.querySelectorAll(".cad-tb[data-t]").forEach((b) => b.classList.toggle("on", b.dataset.t === t)); }
  function paintSave(txt) { const el = $("#cadSave"); if (el) el.textContent = txt || (CU.dirty ? "자동 저장 중…" : CU.savedAt ? "자동 저장됨 " + new Date(CU.savedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) : ""); }

  // ---------- 편집기 붙이기 (render 뒤) ----------
  async function mount() {
    const slot = document.querySelector('.cadw [data-slot="cadvp"]');
    if (!slot) return;
    if (!window.CAD) { slot.innerHTML = '<div class="cad-load">3D 엔진을 불러오는 중…</div>'; window.addEventListener("cad-ready", () => render(), { once: true }); return; }
    if (CU.ed && CU.pid === pid()) { slot.replaceWith(CU.host); CU.host.classList.add("cad-vp"); CU.ed.resize(); paintSide(); paintTool(CU.ed.tool); paintSave(); bindBar(); return; }
    if (CU.loading === pid()) { if (CU.host && !CU.host.isConnected) slot.replaceWith(CU.host); return; }
    CU.loading = pid();
    if (CU.ed) { try { CU.ed.dispose(); } catch {} CU.ed = null; }
    const host = (CU.host = document.createElement("section")); host.className = "cad-vp cad-host"; slot.replaceWith(host);
    let model = null; try { model = (await call("cad:load", { id: pid() })).model; } catch {}
    CU.pid = pid(); CU.loading = null;
    if (!host.isConnected) { const s2 = document.querySelector('.cadw [data-slot="cadvp"]'); if (s2) s2.replaceWith(host); }
    setTimeout(() => { const k = CU.after; CU.after = null; if (k === "open" && ACT.cadOpenModel) ACT.cadOpenModel(); else if (k === "sketch" && ACT.cadSketch) ACT.cadSketch(); else if (k === "ai" && ACT.cadAi) ACT.cadAi(); }, 900);
    CU.ed = new CAD.Editor(host, model, {
      onChange: () => { CU.dirty = true; paintSave(); clearTimeout(CU.saveT); CU.saveT = setTimeout(save, 900); paintSide(); },
      onSelect: (s) => { CU.sel = s; paintSide(); },
      onTool: (t) => paintTool(t),
      onMeasure: (t) => { const el = $("#cadMeas"); if (el) el.textContent = "잰 길이 " + t; },
      onType: (k) => { const v = $("#cadVcb"); if (v) { v.focus(); v.value += k; } },
      onToast: (t) => toast(t),
      onMode: () => paintOv(),
      onModal: (t) => { const el = host.querySelector(".cad-modal"); if (el) { el.textContent = t; el.classList.toggle("on", !!t); } },
      onAddMenu: () => addMenu(),
      onCam: () => paintOv(),
    });
    bindCtx(host);
    const ov = document.createElement("div"); ov.className = "cad-ov"; host.appendChild(ov);
    const md = document.createElement("div"); md.className = "cad-modal"; host.appendChild(md);
    ov.addEventListener("click", ovClick);
    paintOv();
    if (!model) welcome();
    paintSide(); paintTool("select"); paintSave(); bindBar();
  }
  // ---------- 오른쪽 클릭 메뉴: 3D 툴에서 늘 쓰는 것 ----------
  function bindCtx(host) {
    const cv = CU.ed.canvas; let rd = null;
    cv.addEventListener("pointerdown", (e) => { if (e.button === 2) rd = { x: e.clientX, y: e.clientY, t: Date.now() }; else closeCtx(); });
    cv.addEventListener("pointerup", (e) => {
      if (e.button !== 2 || !rd) return; const moved = Math.hypot(e.clientX - rd.x, e.clientY - rd.y) > 5; rd = null;
      if (moved || !CU.ed || CU.ed.em) return; // 끌었으면 화면 이동 · 점·선·면 편집 중이면 메뉴 없음
      const ed = CU.ed; ed.pickLocked = true; const h = ed.pick(e); ed.pickLocked = false;
      if (h && !ed.sel.has(h.id)) { const en = ed.ent(h.id), ids = en && en.g ? ed.m.ents.filter((x) => x.g === en.g).map((x) => x.id) : [h.id]; ed.setSel(ids); }
      openCtx(e.clientX, e.clientY, h);
    });
    document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".cad-ctx")) closeCtx(); }, true);
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCtx(); });
    void host;
  }
  function closeCtx() { const m = document.querySelector(".cad-ctx"); if (m) m.remove(); }
  function openCtx(x, y, hit) {
    closeCtx(); const ed = CU.ed, sel = ed.selected();
    const one = sel.length === 1 ? sel[0] : null;
    const scr = (e) => e.screen === true ? "on" : e.screen === false ? "off" : "auto";
    const sMode = sel.length ? (sel.every((e) => scr(e) === scr(sel[0])) ? scr(sel[0]) : "mix") : "";
    const hasG = sel.some((e) => e.g), whole = sel.find((e) => e.type === "ref" && (e.p || {}).node == null), locked = sel.some((e) => e.locked);
    const I = (k, label, key, dis) => '<button data-cx="' + k + '"' + (dis ? " disabled" : "") + "><span>" + label + "</span>" + (key ? "<kbd>" + key + "</kbd>" : "") + "</button>";
    const H = (t) => '<div class="cx-h">' + t + "</div>", L = '<i class="cx-l"></i>';
    let h = "";
    if (!sel.length) {
      h = H("장면") + I("add", "부재 추가…", "Shift+A") + I("showAll", "숨긴 것 모두 보이기", "Alt+H") + I("unlockAll", "잠근 것 모두 풀기") + I("fitAll", "전체 보기", "Home");
    } else {
      h = H(one ? esc(one.name || (CAD.TYPES[one.type] || {}).ko || "부재") : sel.length + "개 골랐어요") +
        (one ? I("rename", "이름 바꾸기", "F2") : "") + I("dup", "복제", "Ctrl+D") + I("del", "삭제", "Del") + L +
        I("hide", "숨기기", "H") + I(locked ? "unlock" : "lock", locked ? "잠금 풀기" : "잠그기 (고르거나 옮길 수 없게)") + I("focus", "여기로 화면 맞추기", "F") + L +
        (sel.length > 1 ? I("group", "묶기", "Ctrl+G") : "") + (hasG ? I("ungroup", "묶음 풀기 (따로 고르기)", "Ctrl+Shift+G") : "") +
        (whole ? I("explode", "부품으로 나누기 (가져온·AI 모델)") : "") + ((sel.length > 1 || hasG || whole) ? L : "") +
        H("스크린 (LED · 투사 면)") +
        '<div class="cx-seg">' + [["on", "스크린으로"], ["off", "스크린 아님"], ["auto", "자동"]].map(([k, l]) => '<button data-cx="scr:' + k + '" class="' + (sMode === k ? "on" : "") + '">' + l + "</button>").join("") + "</div>" +
        '<p class="cx-note">' + (sMode === "auto" ? "자동: 재질이 LED이거나 이름에 LED·스크린이 들어가면 스크린으로 봐요." : sMode === "on" ? "③ 맵핑·프로젝터는 이 면에만 비춰요." : sMode === "off" ? "맵핑·투사를 받지 않아요." : "고른 것마다 설정이 달라요.") + "</p>" + L +
        H("재질") + '<div class="cx-mats">' + Object.entries(CAD.MATS).map(([k, m]) => '<button data-cx="mat:' + k + '" title="' + esc(m.ko) + '" class="' + (sel.every((e) => e.mat === k) ? "on" : "") + '"><i class="cad-sw-' + k + '"></i></button>').join("") + "</div>" + L +
        I("drop", "바닥에 내려놓기") + I("rot0", "회전 초기화");
    }
    const m = document.createElement("div"); m.className = "cad-ctx"; m.innerHTML = h; document.body.appendChild(m);
    const r = m.getBoundingClientRect(); m.style.left = Math.min(x, innerWidth - r.width - 8) + "px"; m.style.top = Math.min(y, innerHeight - r.height - 8) + "px";
    m.onclick = async (e) => {
      const b = e.target.closest("[data-cx]"); if (!b || b.disabled) return; const k = b.dataset.cx; closeCtx();
      if (k === "add") return ed.opts.onAddMenu && ed.opts.onAddMenu();
      if (k === "showAll") return ed.hideSel(false);
      if (k === "unlockAll") return ed.unlockAll();
      if (k === "fitAll") return ed.zoomExtents();
      if (k === "rename") { const n = await askText("이름", one.name || ""); if (n != null) { ed.push(); one.name = n.trim(); ed.changed(); } return; }
      if (k === "dup") { ed.copySel(); ed.paste(); return; }
      if (k === "del") return ed.del();
      if (k === "hide") return ed.hideSel(true);
      if (k === "lock") return ed.lockSel(true), toast("잠갔어요. 오른쪽 클릭 → '잠근 것 모두 풀기'로 풀 수 있어요.");
      if (k === "unlock") return ed.lockSel(false);
      if (k === "focus") return ed.focusSel();
      if (k === "group") return ed.group();
      if (k === "ungroup") return ed.ungroup();
      if (k === "explode") { let n = 0; for (const e of sel.filter((x) => x.type === "ref" && (x.p || {}).node == null)) { const c = ed.explodeRef(e.id); if (c === -1) return toast("모델을 아직 불러오는 중이에요. 잠시 뒤에 다시 해 주세요.", true); n += Math.max(0, c); } return toast(n > 1 ? "부품 " + n + "개로 나눴어요. 하나씩 고를 수 있어요." : "나눌 부품이 없는 하나짜리 모델이에요."); }
      if (k.startsWith("scr:")) { ed.setScreen(k.slice(4)); return toast(k === "scr:on" ? "스크린으로 지정했어요. 맵핑·프로젝터는 스크린에만 비춰요." : k === "scr:off" ? "스크린에서 뺐어요." : "자동으로 판단하게 했어요."); }
      if (k.startsWith("mat:")) return ed.setMat(k.slice(4));
      if (k === "drop") return ed.dropSel();
      if (k === "rot0") return ed.resetRot();
    };
    void hit;
  }
  // ---------- 3D 화면 위 막대: 모드 · 기즈모 · 추가 · 보기 품질 · 렌더 · 단축키 ----------
  const OVI = {
    obj: '<path d="M9 2l6 3.5v7L9 16l-6-3.5v-7z M3 5.5L9 9l6-3.5 M9 9v7"/>',
    vert: '<circle cx="4" cy="4" r="1.8" fill="currentColor"/><circle cx="14" cy="4" r="1.8" fill="currentColor"/><circle cx="4" cy="14" r="1.8" fill="currentColor"/><circle cx="14" cy="14" r="1.8" fill="currentColor"/><path d="M4 4h10v10H4z" opacity=".35"/>',
    edge: '<path d="M4 4h10v10H4z" opacity=".35"/><path d="M4 14L14 4" stroke-width="2.4"/>',
    face: '<path d="M4 4h10v10H4z" fill="currentColor" fill-opacity=".45"/>',
    translate: '<path d="M9 2v14M2 9h14M9 2L7 4M9 2l2 2M16 9l-2-2M16 9l-2 2"/>',
    rotate: '<path d="M14 9a5 5 0 11-1.5-3.5M14 3v3h-3"/>',
    scale: '<path d="M3 15V9M3 15h6M15 3v6M15 3H9M4 14L14 4"/>',
    none: '<path d="M4 4l10 10M14 4L4 14"/>',
  };
  function paintOv() {
    const ed = CU.ed, host = CU.host; if (!ed || !host) return;
    const ov = host.querySelector(".cad-ov"); if (!ov) return;
    const mi = ed.modeInfo(), pt = ed.pt && ed.pt.on;
    const b = (act, k, ic, label, on, extra) => '<button class="cov' + (on ? " on" : "") + '" data-ov="' + act + '" data-k="' + k + '" title="' + esc(label) + '">' + (ic ? svg(ic, 16) : "") + (extra || "") + "</button>";
    const cv = ed.camView ? ed.ent(ed.camView) : null, fsOn = CU.fs;
    const fsB = b("fs", "", fsOn ? '<path d="M7 3v4H3M11 3v4h4M7 15v-4H3M11 15v-4h4"/>' : '<path d="M3 7V3h4M15 7V3h-4M3 11v4h4M15 11v4h-4"/>', fsOn ? "전체화면 끝내기 (F11 · Esc)" : "전체화면 — 화면 가득 모델링 · 미리보기 (F11)", !!fsOn, fsOn ? "창으로" : "전체화면");
    const camG = '<div class="covg">' + b("camAdd", "", '<rect x="2" y="5" width="10" height="8" rx="1.5"/><path d="M12 8l4-2v6l-4-2"/>', "지금 보는 화면 위치에 카메라 놓기 — 시야각 체크", false, "카메라") + (ed.cams().length ? b("camList", "", "", "카메라로 보기 (시야 체크)", false, "카메라 보기 " + ed.cams().length) : "") + "</div>";
    if (cv && !pt) { ov.innerHTML = '<div class="covg camv"><b>🎥 ' + esc(cv.name || "카메라") + "</b>" + b("camFit", "", "", "지금 보이는 화면대로 카메라 위치·방향 바꾸기", false, "지금 화면으로 맞추기") + b("camList", "", "", "다른 카메라", false, "다른 카메라") + b("camExit", "", "", "카메라 보기 끝내기", false, "나가기") + '</div><span class="covsp"></span><div class="covg">' + b("hq", "", '<path d="M9 2l2 5h5l-4 3 1.5 5L9 12l-4.5 3L6 10 2 7h5z"/>', "고품질 보기", mi.hq, "고품질") + b("render", "", "", "경로 추적 렌더", false, "렌더") + fsB + "</div>"; return; }
    ov.innerHTML = pt
      ? '<div class="covg rend"><span class="spin"></span><b>경로 추적 렌더</b><span id="ptN">샘플 ' + (CU.ptN || 0) + '</span><em>오래 둘수록 깨끗해져요 · 화면을 움직이면 처음부터</em>' + b("ptSave", "", "", "PNG로 저장", false, "PNG 저장") + b("ptStop", "", "", "렌더 끝내기", false, "끝내기") + "</div>"
      : '<div class="covg">' + b("mode", "object", OVI.obj, "오브젝트 모드 (Tab)", !mi.edit) + b("mode", "vert", OVI.vert, "점 편집 (Tab → 1)", mi.edit && mi.mode === "vert") + b("mode", "edge", OVI.edge, "선 편집 (Tab → 2)", mi.edit && mi.mode === "edge") + b("mode", "face", OVI.face, "면 편집 (Tab → 3)", mi.edit && mi.mode === "face") + "</div>" +
        '<div class="covg">' + b("gz", "translate", OVI.translate, "이동 기즈모 (G · W로 바꾸기)", mi.gizmo === "translate") + b("gz", "rotate", OVI.rotate, "회전 기즈모 (R)", mi.gizmo === "rotate") + b("gz", "scale", OVI.scale, "크기 기즈모 (S)", mi.gizmo === "scale") + b("gz", "none", OVI.none, "기즈모 숨기기", mi.gizmo === "none") + "</div>" +
        '<div class="covg">' + b("add", "", '<path d="M9 3v12M3 9h12"/>', "추가 (Shift+A)", false, "추가") + (mi.edit ? "" : b("more", "", '<circle cx="4" cy="9" r="1.4"/><circle cx="9" cy="9" r="1.4"/><circle cx="14" cy="9" r="1.4"/>', "합치기 · 대칭 복사 · 메쉬로 바꾸기", false, "도구")) + "</div>" +
        (mi.edit ? '<div class="covg ed">' + [["ext", "밀어내기", "E (C4D: D)"], ["inset", "인셋", "I"], ["subd", "잘게 나누기", ""], ["split", "선 나누기", "선 모드"], ["merge", "점 합치기", "M"], ["fill", "면 채우기", "F"], ["linked", "이어진 것", "L"], ["flip", "면 뒤집기", ""], ["sep", "떼어 내기", "P"]].map(([k2, t, key]) => '<button class="cov" data-ov="' + k2 + '" title="' + t + (key ? " (" + key + ")" : "") + '">' + t + "</button>").join("") + "</div>" : "") +
        '<span class="covsp"></span>' +
        camG + '<div class="covg">' + b("hq", "", '<path d="M9 2l2 5h5l-4 3 1.5 5L9 12l-4.5 3L6 10 2 7h5z"/>', "고품질 보기 — 환경광·부드러운 그림자·앰비언트 오클루전", mi.hq, "고품질") + b("render", "", '<circle cx="9" cy="9" r="6.5"/><path d="M9 2.5v13M2.5 9h13" opacity=".5"/>', "경로 추적 렌더 — 빛이 튕기는 것까지 계산한 사진 같은 렌더", false, "렌더") + fsB + "</div>" +
        (mi.meas ? '<div class="covg">' + b("measClear", "", '<path d="M2 12l10-10 4 4-10 10z"/>', "줄자로 잰 값 모두 지우기 (하나씩은 라벨의 ✕)", false, "측정 " + mi.meas + " 지우기") + "</div>" : "") +
        '<div class="covg">' + b("keys", "", "", "단축키 방식 바꾸기 (블렌더 · 스케치업 · 시네마 4D)", false, ({ sketchup: "스케치업 키", c4d: "C4D 키" })[mi.keymap] || "블렌더 키") + b("help", "", '<circle cx="9" cy="9" r="7"/><path d="M7 7a2 2 0 113 1.7c-.6.4-1 .8-1 1.6M9 13h.01"/>', "단축키 보기") + "</div>";
    if (mi.edit) { const e = ed.ent(ed.em.id); const info = e ? "점 " + e.p.v.length + " · 면 " + e.p.f.length + (mi.n ? " · 고른 " + mi.n : "") : ""; ov.insertAdjacentHTML("beforeend", '<div class="covinfo">편집 모드 · ' + info + "</div>"); }
  }
  async function ovClick(e) {
    const t = e.target.closest("[data-ov]"); if (!t) return; const ed = CU.ed; if (!ed) return; const k = t.dataset.k;
    switch (t.dataset.ov) {
      case "mode": if (k === "object") { if (ed.em) ed.editExit(); } else ed.emSetMode(k); break;
      case "gz": ed.gizmoSet(k); break;
      case "add": addMenu(t); return;
      case "ext": ed.emExtrude(); break;
      case "inset": ed.emInset(); break;
      case "subd": ed.emSubdivide(); break;
      case "split": ed.emSplitEdges(); break;
      case "merge": ed.emMerge(); break;
      case "fill": ed.emFill(); break;
      case "linked": ed.emLinked(); break;
      case "flip": ed.emFlip(); break;
      case "sep": ed.emSeparate(); break;
      case "more": moreMenu(t); return;
      case "hq": ed.setHq(!ed.hq); break;
      case "keys": keyPick(); return;
      case "measClear": ed.measDel("all"); break;
      case "help": keyHelp(); return;
      case "render": try { CU.ptN = 0; await ed.pathStart((n) => { CU.ptN = n; const el = document.getElementById("ptN"); if (el) el.textContent = "샘플 " + n; }); } catch (err) { toast("렌더를 시작하지 못했어요: " + err.message, true); } break;
      case "ptStop": ed.pathStop(); break;
      case "fs": cadFs(); return;
      case "camAdd": { const c = ed.camAdd(); toast(c.name + "를 지금 보는 위치에 놓았어요. 오른쪽 구석에 이 카메라 화면이 보여요."); break; }
      case "camList": camMenu(t); return;
      case "camFit": ed.camFromView(); toast("카메라를 지금 화면대로 옮겼어요."); break;
      case "camExit": ed.camExit(); break;
      case "ptSave": { const name = ((S.cur && S.cur.project && S.cur.project.name) || "무대") + "_렌더_" + (CU.ptN || 0) + "샘플.png"; const r = await call("cad:saveFile", { id: CU.pid, name, dataUrl: ed.canvas.toDataURL("image/png") }); toast("저장했어요: " + r.name); call("shell:show", { target: r.path }).catch(() => {}); return; }
    }
    paintOv(); ed.canvas.focus();
  }
  function addMenu(anchor) {
    const ed = CU.ed, host = CU.host; if (!ed) return;
    const old = host.querySelector(".cad-addm"); if (old) { old.remove(); return; }
    const m = document.createElement("div"); m.className = "cad-addm";
    m.innerHTML = '<div class="nen">추가 · 메쉬</div>' + [["cube", "큐브"], ["cylinder", "원기둥"], ["sphere", "구"], ["plane", "평면"]].map(([k, n]) => '<button data-prim="' + k + '">' + n + "</button>").join("") + '<div class="nen">무대 부재</div><button data-lib="1">왼쪽 부재 목록에서 고르기</button>';
    host.appendChild(m);
    if (anchor) { const r = anchor.getBoundingClientRect(), h = host.getBoundingClientRect(); m.style.left = r.left - h.left + "px"; m.style.top = r.bottom - h.top + 6 + "px"; }
    else if (ed.lastMouse) { m.style.left = ed.lastMouse.x + "px"; m.style.top = ed.lastMouse.y + "px"; }
    m.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.prim) ed.addPrim(b.dataset.prim); m.remove(); ed.canvas.focus(); };
    setTimeout(() => document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off, true); } }, true), 0);
  }
  function camMenu(anchor) {
    const ed = CU.ed, host = CU.host; const old = host.querySelector(".cad-addm"); if (old) { old.remove(); return; }
    const m = document.createElement("div"); m.className = "cad-addm";
    m.innerHTML = '<div class="nen">카메라로 보기</div>' + ed.cams().map((c) => { const f = CAD.camFov(c.p); return '<button data-c="' + c.id + '">' + esc(c.name || "카메라") + " · " + c.p.lens + "mm · " + f.h.toFixed(0) + "°</button>"; }).join("");
    host.appendChild(m); const r = anchor.getBoundingClientRect(), h = host.getBoundingClientRect(); m.style.left = Math.min(r.left - h.left, h.width - 240) + "px"; m.style.top = r.bottom - h.top + 6 + "px";
    m.onclick = (e) => { const x = e.target.closest("button"); if (!x) return; ed.camLook(x.dataset.c); m.remove(); paintOv(); };
    setTimeout(() => document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off, true); } }, true), 0);
  }
  // 전체화면: 3D 화면 · 도구 · 부재 · 속성까지 화면 가득 (실제 3D 프로그램처럼)
  function cadFs(force) {
    const w = document.querySelector(".cadw"); if (!w) return;
    const on = force != null ? force : !w.classList.contains("fs");
    w.classList.toggle("fs", on); CU.fs = on; document.documentElement.classList.toggle("cad-fs", on);
    try { if (on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch {}
    setTimeout(() => { if (CU.ed) CU.ed.resize(); paintOv(); }, 60);
  }
  window.cadFs = cadFs;
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && document.querySelector(".cadw.fs")) cadFs(false); });
  // Ctrl+S: 3D 모델링 화면에서 바로 저장(버전)
  document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "s" || e.key === "S" || e.code === "KeyS") && S.view === "project" && (S.tab === "cad" || (S.tab === "stage3d" && CU.ed && CU.host && CU.host.isConnected)) && CU.ed) { e.preventDefault(); e.stopPropagation(); ACT.cadSaveVer(); } }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "F11" && S.view === "project" && (S.tab === "cad" || S.tab === "stage3d") && CU.view === "model") { e.preventDefault(); cadFs(); } }, true);
  function moreMenu(anchor) {
    const ed = CU.ed, host = CU.host; const old = host.querySelector(".cad-addm"); if (old) { old.remove(); return; }
    const m = document.createElement("div"); m.className = "cad-addm";
    m.innerHTML = '<div class="nen">오브젝트 도구</div><button data-x="join">메쉬 합치기 (Ctrl+J)</button><button data-x="mx">좌우 대칭 복사 (X)</button><button data-x="my">앞뒤 대칭 복사 (Y)</button><button data-x="mesh">메쉬로 바꾸기 (점·선·면 편집)</button>';
    host.appendChild(m); const r = anchor.getBoundingClientRect(), h = host.getBoundingClientRect(); m.style.left = r.left - h.left + "px"; m.style.top = r.bottom - h.top + 6 + "px";
    m.onclick = (e) => { const x = e.target.closest("button"); if (!x) return; const k = x.dataset.x; if (k === "join") ed.joinMeshes(); else if (k === "mx") ed.mirrorSel("x"); else if (k === "my") ed.mirrorSel("y"); else if (k === "mesh") { ed.editToggle(); } m.remove(); paintOv(); };
    setTimeout(() => document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off, true); } }, true), 0);
  }
  // 단축키 방식 고르기 — 블렌더 · 스케치업 · 시네마 4D
  function keyPick() {
    const ed = CU.ed; if (!ed) return;
    const sets = [["blender", "블렌더", "G·R·S 이동·회전·크기 · Tab 편집 · 1·2·3 점·선·면 · E 밀어내기 · I 인셋 · Shift+A 추가"], ["sketchup", "스케치업", "Space 선택 · L 선 · R 사각형 · C 원 · P 밀고 당기기 · M 이동 · Q 회전 · S 크기 · T 줄자 · E 지우개"], ["c4d", "시네마 4D", "E·R·T 이동·회전·크기 · Enter/Tab 편집 · D 밀어내기 · I 인셋 · M 합치기 · Ctrl+A 모두"]];
    const m = dialogBox('<h2>단축키 방식</h2><p class="muted">손에 익은 프로그램 방식으로 바꿔요. 화면 위 버튼과 마우스 조작은 어느 방식이든 같아요.</p><div class="kpk">' + sets.map(([k, n, d]) => '<button class="kpb' + (ed.keymap === k ? " on" : "") + '" data-k="' + k + '"><b>' + n + "</b><span>" + d + "</span></button>").join("") + '</div><div class="row end"><button class="btn" id="kpHelp">전체 단축키 보기</button><button class="btn primary" id="kpOk">닫기</button></div>');
    m.querySelectorAll(".kpb").forEach((b) => (b.onclick = () => { ed.keymap = b.dataset.k; try { localStorage.setItem("hfCadKeys", ed.keymap); } catch {} m.querySelectorAll(".kpb").forEach((x) => x.classList.toggle("on", x === b)); paintOv(); toast(b.querySelector("b").textContent + " 단축키로 바꿨어요."); }));
    $("#kpOk", m).onclick = closeDialog; $("#kpHelp", m).onclick = () => { closeDialog(); keyHelp(); };
  }
  function keyHelp() {
    const rows = [["마우스 가운데 끌기", "화면 돌리기"], ["오른쪽 끌기 · Shift+가운데", "화면 이동"], ["휠", "확대 · 축소"], ["Tab", "오브젝트 ↔ 편집 모드"], ["1 · 2 · 3 (편집 모드)", "점 · 선 · 면"], ["G · R · S", "이동 · 회전 · 크기 (마우스로 움직이고 클릭)"], ["G → X · Y · Z", "축 고정 · 숫자 입력 후 Enter"], ["Esc · 오른쪽 클릭", "취소"], ["E (면 모드)", "면 밀어내기"], ["Shift+D", "복제해서 옮기기"], ["Shift+A", "추가 (큐브 · 원기둥 · 구 · 평면)"], ["A · Alt+A", "모두 고르기 · 고르기 해제"], ["X · Delete", "지우기"], ["H · Alt+H", "숨기기 · 모두 보이기"], ["W", "기즈모 바꾸기 (이동 → 회전 → 크기 → 끄기)"], ["Ctrl+Z · Ctrl+Shift+Z", "실행 취소 · 다시 실행"], ["숫자패드 1 · 3 · 7 · 5", "정면 · 측면 · 위 · 평행 투영"], ["재질 칩 끌어다 놓기", "놓은 부재에 색 · 재질 입히기"]];
    const m = dialogBox('<h2>3D 단축키 (블렌더 방식)</h2><div class="cad-keys">' + rows.map(([k, v]) => "<div><kbd>" + esc(k) + "</kbd><span>" + esc(v) + "</span></div>").join("") + '</div><p class="muted">스케치업 단축키(L 선 · R 사각형 · P 밀고 당기기 …)로 바꾸려면 화면 위 \'블렌더 키\' 버튼을 누르세요.</p><div class="row end"><button class="btn primary" id="khOk">닫기</button></div>');
    $("#khOk", m).onclick = closeDialog;
  }
  function welcome() {
    // 처음: 기본 무대 + 사람 한 명
    const ed = CU.ed; ed.push();
    const d = ed.add("deck", { x: 0, y: 4000, z: 0 }, {}, { name: "메인 무대" });
    ed.add("person", { x: -2000, y: 1000, z: 1200 }, { h: 1700 }, { name: "사람 1.7m" });
    ed.changed(); ed.zoomExtents();
    toast("기본 무대(12 × 8m)와 사람 한 명을 놓았어요. 밀고 당기기(P)나 숫자로 바로 고칠 수 있어요.");
  }
  async function save() {
    if (!CU.ed || !CU.pid) return;
    try { await call("cad:save", { id: CU.pid, model: CU.ed.m }); CU.dirty = false; CU.savedAt = Date.now(); paintSave(); } catch (e) { paintSave("저장 실패: " + e.message); }
  }
  function bindBar() {
    const v = $("#cadVcb"); if (v && !v.dataset.b) { v.dataset.b = 1; v.onkeydown = (e) => { if (e.key === "Enter") { if (CU.ed && CU.ed.vcb(v.value)) v.value = ""; else toast("지금 도구에 넣을 수 없는 값이에요.", true); CU.ed && CU.ed.canvas.focus(); } else if (e.key === "Escape") { v.value = ""; CU.ed && CU.ed.canvas.focus(); } }; }
    const sn = $("#cadSnap"); if (sn) { sn.checked = !CU.ed || CU.ed.snapOn; sn.onchange = () => { CU.ed.snapOn = sn.checked; }; }
    const fl = $("#cadFloor"); if (fl) { fl.checked = !CU.ed || CU.ed.floorSnap !== false; fl.onchange = () => { CU.ed.floorSnap = fl.checked; }; }
    const gr = $("#cadGrid"); if (gr) { if (CU.ed) gr.value = String(CU.ed.grid); gr.onchange = () => { CU.ed.grid = Number(gr.value); }; }
    const side = $("#cadSide");
    if (side && !side.dataset.b) {
      side.dataset.b = 1;
      side.addEventListener("dragstart", (e) => { const t = e.target.closest("[data-drag]"); if (!t) return; e.dataTransfer.setData("text/hf-mat", t.dataset.drag); e.dataTransfer.effectAllowed = "copy"; });
      side.addEventListener("change", (e) => { if (e.target.id === "cadPalPick" && CU.ed) { const c = e.target.value; const ed = CU.ed; if (ed.selected().length) { ed.push(); for (const x of ed.selected()) { const k = "c_" + c.slice(1); ed.m.mats[k] = ed.m.mats[k] || { ko: "색 " + c, color: c, rough: 0.55 }; x.mat = k; } ed.changed(); } else toast("부재를 고르거나, 색 칩을 부재 위로 끌어다 놓으세요."); } });
      side.addEventListener("input", (e) => {
        const t = e.target; if (t.type === "range" && t.nextElementSibling) t.nextElementSibling.textContent = t.value;
        // 재질 슬라이더는 끄는 동안 바로 보이게 (저장은 손을 뗄 때)
        if (t.dataset.cadm && t.type === "range" && CU.ed) { const ed = CU.ed, mk = ed.matPick; ed.m.mats[mk] = Object.assign({}, ed.m.mats[mk] || {}, { [t.dataset.cadm]: Number(t.value) }); clearTimeout(CU.liveT); CU.liveT = setTimeout(() => ed.rebuild(), 60); }
      });
      side.addEventListener("change", (e) => {
        const t = e.target, ed = CU.ed; if (!ed) return;
        if (t.dataset.cadly != null) { ed.m.layers[Number(t.dataset.cadly)].vis = t.checked; ed.rebuild(); CU.dirty = true; clearTimeout(CU.saveT); CU.saveT = setTimeout(save, 900); return; }
        if (t.dataset.cadm) { const mk = ed.matPick; ed.m.mats = ed.m.mats || {}; const cur = Object.assign({}, ed.m.mats[mk] || {}); cur[t.dataset.cadm] = t.type === "range" ? Number(t.value) : t.value; ed.push(); ed.m.mats[mk] = cur; ed.changed(); return; }
        const key = t.dataset.cad; if (!key || CU.sel.length !== 1) return;
        const ent = CU.sel[0]; ed.push();
        const val = t.type === "number" ? Number(t.value) : t.tagName === "SELECT" && (key === "p.pose" || key === "p.scale" || key === "p.aspect" || key === "p.lens") ? Number(t.value) : t.value;
        if (key.startsWith("p.")) ent.p[key.slice(2)] = val; else ent[key] = val;
        ed.changed();
      });
    }
  }
  // 프로젝트 화면 render 뒤에 붙이기
  const _render = window.render;
  window.render = function () {
    const r = _render.apply(this, arguments);
    if (S.view === "project" && S.tab === "cad") {
      document.getElementById("main").classList.add("fit");
      // 이미 만든 3D 창은 같은 순간에 바로 다시 붙여 깜빡이지 않게
      const slot = document.querySelector('.cadw [data-slot="cadvp"]');
      if (slot && CU.ed && CU.pid === pid() && CU.host) { slot.replaceWith(CU.host); paintSide(); paintTool(CU.ed.tool); paintSave(); bindBar(); }
      else setTimeout(mount, 0);
    } else if (CU.fs) { CU.fs = false; document.documentElement.classList.remove("cad-fs"); try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch {} }
    return r;
  };

  // ---------- 동작 ----------
  Object.assign(ACT, {
    // 왼쪽 무대 부재 목록 접기/펼치기 (3D 화면을 넓게)
    cadLibFold() {
      const b = document.querySelector(".cad-body"), l = document.querySelector(".cad-lib");
      // 화면이 좁아 목록이 자동으로 숨은 상태면: 3D 화면 위에 잠깐 띄웠다 닫는다
      if (b && l && !b.classList.contains("libfold") && (b.classList.contains("libpop") || getComputedStyle(l).visibility === "hidden")) { b.classList.toggle("libpop"); return; }
      const on = !cadLibFold(); try { localStorage.setItem("hf.cadLibFold", on ? "1" : "0"); } catch {}
      if (b) { b.classList.toggle("libfold", on); b.classList.remove("libpop"); }
      setTimeout(() => window.dispatchEvent(new Event("resize")), 260);
    },
    cadView(d) { CU.view = d.v; render(); },
    cadTool(d) { if (CU.ed) CU.ed.setTool(d.t); },
    cadUndo() { CU.ed && CU.ed.undo(); },
    cadRedo() { CU.ed && CU.ed.redo(); },
    cadCamLook(d) { if (CU.ed) { CU.ed.camLook(d.id); paintOv(); } },
    cadCamFit(d) { if (CU.ed) { CU.ed.camFromView(d.id); toast("카메라를 지금 화면대로 옮겼어요."); } },
    cadFs() { cadFs(); },
    cadPlace(d) { const c = COMPS[Number(d.i)]; if (CU.ed && c) { CU.ed.place(c[0], c[3], { name: c[1] }); CU.ed.canvas.focus(); } },
    cadCam(d) { if (!CU.ed) return; if (d.v === "fit") CU.ed.zoomExtents(); else CU.ed.view(d.v); },
    cadOrtho() { if (!CU.ed) return; CU.ed.setOrtho(!CU.ed.ortho); const b = $("#cadOrthoB"); if (b) b.classList.toggle("on", CU.ed.ortho); },
    async cadSection() {
      if (!CU.ed) return;
      if (CU.ed.section) { CU.ed.setSection(false); $("#cadSecB").classList.remove("on"); return; }
      const h = Number(await askText("단면 높이 (mm)", "1500", "이 높이 위를 잘라 보여 줘요")); if (!(h > 0)) return;
      CU.ed.setSection(true, h); $("#cadSecB").classList.add("on");
    },
    cadMat(d) { if (!CU.ed) return; CU.ed.matPick = d.k; CU.ed.setTool("paint"); paintSide(); },
    cadMatPick(d) { if (!CU.ed) return; CU.ed.matPick = d.k; paintSide(); },
    cadColor(d) { const ed = CU.ed; if (!ed) return; const k = "c_" + d.c.slice(1).toLowerCase(); ed.m.mats[k] = ed.m.mats[k] || { ko: "색 " + d.c, color: d.c, rough: 0.55 }; if (ed.selected().length) { ed.push(); for (const x of ed.selected()) x.mat = k; ed.changed(); } else { ed.matPick = k; paintSide(); toast("부재를 고르고 누르거나, 칩을 부재 위로 끌어다 놓으세요."); } },
    async cadMatNew() { const n = await askText("새 재질 이름", "", "예: 무대 바닥 나무"); if (!n || !CU.ed) return; const k = "u" + Date.now().toString(36); CU.ed.push(); CU.ed.m.mats[k] = { ko: n.trim(), color: "#c8c8c8", rough: 0.7, metal: 0 }; CU.ed.matPick = k; CU.ed.changed(); },
    cadMatApply() { const ed = CU.ed; if (!ed || !CU.sel.length) return; ed.push(); for (const e of ed.selected()) e.mat = ed.matPick; ed.changed(); toast("재질을 입혔어요."); },
    cadMatReset() { const ed = CU.ed; if (!ed) return; ed.push(); delete ed.m.mats[ed.matPick]; ed.changed(); },
    cadTexClear() { const ed = CU.ed; if (!ed) return; ed.push(); const c = Object.assign({}, ed.m.mats[ed.matPick] || {}); delete c.map; ed.m.mats[ed.matPick] = c; ed.changed(); },
    async cadTexRef() {
      const ed = CU.ed; if (!ed) return;
      const refs = ((S.cur && S.cur.refs) || []).filter((r) => /\.(png|jpe?g|webp)$/i.test(r.name || r.path || ""));
      const m = dialogBox('<h2>레퍼런스 사진으로 텍스처</h2><p class="muted">사진 가운데를 정사각형으로 잘라 반복되는 재질로 씁니다. 생성이 아니라서 크레딧을 쓰지 않아요.</p>' +
        '<div class="cad-refs">' + refs.map((r, i) => '<button class="cad-ref" data-i="' + i + '"><img src="' + esc(r.url) + '" alt=""><span>' + esc(r.name || "") + "</span></button>").join("") + '<button class="cad-ref pick" data-i="-1"><b>+</b><span>다른 사진 고르기</span></button></div>' +
        '<div class="row end"><button class="btn" id="trNo">닫기</button></div>');
      $("#trNo", m).onclick = closeDialog;
      m.querySelectorAll(".cad-ref").forEach((b) => (b.onclick = async () => {
        closeDialog();
        let url;
        if (b.dataset.i === "-1") { const f = await pickUpload("image/png,image/jpeg,image/webp", false); if (!f.length) return; url = "/file?p=" + encodeURIComponent(f[0]); }
        else url = refs[Number(b.dataset.i)].url;
        try { const data = await squareTex(url); const r = await call("cad:saveTex", { id: CU.pid, name: "레퍼런스재질", dataUrl: data }); setTex(r.url); } catch (e) { toast("텍스처를 만들지 못했어요: " + e.message, true); }
      }));
    },
    async cadTexAI() {
      const ed = CU.ed; if (!ed) return;
      const md = CAD.matDef(ed.matPick), refs = ((S.cur && S.cur.refs) || []).filter((r) => /\.(png|jpe?g|webp)$/i.test(r.name || r.path || ""));
      const what = await askText("어떤 재질을 만들까요?", md.ko || "", "예: 오래된 나무 무대 바닥, 거친 콘크리트, 검정 벨벳");
      if (!what) return;
      const en = "Seamless tileable PBR texture, top-down flat orthographic photo, even soft lighting, no shadows, no perspective, no text, no objects. Material: " + what + ". Match the color palette and surface character of the reference image.";
      const m = dialogBox('<h2>AI로 텍스처 만들기 — 생성 전 확인</h2><p>Flow · 나노바나나 2.1로 <b>이미지 1장</b>을 만듭니다.</p>' +
        '<div class="card"><b>만들 것</b><p>' + esc(what) + ' — 이음매 없이 반복되는 정사각형 재질 그림 (위에서 본 평면, 그림자 · 글자 없음)</p><b>보내는 프롬프트</b><p class="mono small">' + esc(en) + "</p>" +
        '<label class="f"><span>참고할 레퍼런스</span><select id="txRef"><option value="">없음</option>' + refs.map((r, i) => '<option value="' + i + '">' + esc(r.name || "") + "</option>").join("") + "</select></label></div>" +
        '<div class="row end"><button class="btn" id="txNo">취소</button><button class="btn primary" id="txGo">승인하고 생성</button></div>');
      $("#txNo", m).onclick = closeDialog;
      $("#txGo", m).onclick = async () => {
        const ri = $("#txRef", m).value, ref = ri === "" ? "" : refs[Number(ri)].path; closeDialog();
        try { const r = await busy("텍스처를 만드는 중이에요 (보통 30초~1분).", () => call("cad:genTex", { id: CU.pid, ref, prompt: en, approved: true, name: what.slice(0, 20) })); setTex(r.url); toast("텍스처를 만들어 입혔어요. 크기 · 거칠기는 오른쪽에서 조절하세요."); }
        catch (e) { toast("텍스처를 만들지 못했어요: " + e.message, true); }
      };
    },
    cadDel() { CU.ed && CU.ed.del(); },
    async cadSaveVer() {
      if (!CU.ed) return;
      const name = await askText("이 버전의 이름 (비워 둬도 돼요)", "");
      if (name === null || name === undefined) return;
      clearTimeout(CU.saveT);
      try { const r = await call("cad:saveVersion", { id: CU.pid, model: CU.ed.m, name }); CU.dirty = false; CU.savedAt = Date.now(); paintSave(); toast("저장했어요" + (name ? " — " + name : "") + ". '버전'에서 언제든 이 시점으로 돌아올 수 있어요."); }
      catch (e) { toast("저장하지 못했어요: " + (e.message || e), true); }
    },
    async cadVersions() {
      const list = await call("cad:versions", { id: CU.pid }).catch(() => []);
      const m = dialogBox('<h3>저장한 버전</h3><p class="muted">자동 저장은 계속 되고, 여기엔 \'저장\'(Ctrl+S)으로 남긴 시점이 쌓여요. 불러오면 지금 모델도 자동으로 한 번 남겨 둬요.</p>' +
        (list.length ? '<div class="cad-vlist">' + list.map((v) => '<div class="cad-vit"><div><b>' + esc(v.name || "이름 없음") + '</b><span class="muted">' + esc(v.when) + " · 부재 " + v.ents + '개</span></div><button class="btn small" data-vf="' + esc(v.file) + '">불러오기</button></div>').join("") + "</div>"
          : '<div class="card muted">아직 저장한 버전이 없어요. 위쪽 \'저장\' 버튼이나 Ctrl+S를 눌러 보세요.</div>') +
        '<div class="row end"><button class="btn" id="cvNo">닫기</button></div>');
      $("#cvNo", m).onclick = closeDialog;
      m.querySelectorAll("[data-vf]").forEach((b) => (b.onclick = async () => {
        try { const r = await call("cad:loadVersion", { id: CU.pid, file: b.dataset.vf }); closeDialog(); CU.ed.push(); CU.ed.m = r.model; CU.ed.sel = new Set(); CU.ed.changed(); if (CU.ed.zoomExtents) CU.ed.zoomExtents(); paintSide(); toast("그 버전을 불러왔어요. (Ctrl+Z로 되돌릴 수 있어요)"); }
        catch (e) { toast("불러오지 못했어요: " + (e.message || e), true); }
      }));
    },
    cadDup() { if (!CU.ed) return; CU.ed.copySel(); CU.ed.paste(); },
    cadScreen() {
      const ed = CU.ed; if (!ed) return; const e = CU.sel.length === 1 ? ed.ent(CU.sel[0].id) : null; if (!e) return;
      const on = e.screen === true || (e.screen !== false && e.mat === "led");
      ed.push(); e.screen = !on; ed.changed(); paintSide();
      toast(on ? "LED 화면에서 뺐어요." : "LED 화면으로 지정했어요. ③ 맵핑에서 영상을 얹을 수 있어요.");
    },
    cadGroup() { CU.ed && CU.ed.group(); },
    cadUngroup() { CU.ed && CU.ed.ungroup(); },
    async cadLayerAdd() { const n = await askText("새 레이어 이름", ""); if (n && CU.ed) { CU.ed.m.layers.push({ name: n.trim(), vis: true }); CU.ed.changed(true); paintSide(); } },
    async cadExport(d) {
      if (!CU.ed) return toast("3D 모델을 먼저 열어 주세요.", true);
      const name = ((S.cur && S.cur.project && S.cur.project.name) || "무대") + "_STAGECAD";
      let r;
      if (d.k === "glb") r = await call("cad:saveFile", { id: CU.pid, name: name + ".glb", dataUrl: await CU.ed.exportGlb() });
      else if (d.k === "obj") r = await call("cad:saveFile", { id: CU.pid, name: name + ".obj", text: CAD.toOBJ(CU.ed) });
      else if (d.k === "dxf") r = await call("cad:saveFile", { id: CU.pid, name: name + "_평면.dxf", text: CAD.toDXF(CU.ed.m) });
      else if (d.k === "svg") r = await call("cad:saveFile", { id: CU.pid, name: name + "_도면.svg", text: CU.lastSvg || CAD.sheetSVG(CU.ed.m, {}) });
      else if (d.k === "png") r = await call("cad:saveFile", { id: CU.pid, name: name + "_화면.png", dataUrl: CU.ed.shot() });
      if (r) { toast("저장했어요: " + r.name); call("shell:show", { target: r.path }).catch(() => {}); }
    },
    stageGo(d) { if (d.v === "stage3d") { S.tab = "stage3d"; render(); return; } S.tab = "cad"; CU.view = d.v; render(); },
    cadMenu(d, el) {
      const host = document.body, old = document.querySelector(".cad-dd"); if (old) { const same = old.dataset.m === d.m; old.remove(); if (same) return; }
      const items = d.m === "in" ? [["cadOpenModel", "3D 파일 열기", "SKP · GLB · OBJ · FBX · DAE · STL (끌어다 놓아도 돼요)"], ["cadSketch", "러프 스케치로 세우기", "손그림·사진을 보고 무대를 세워요"], ["cadFromSpec", "도면 3D에서 가져오기", "'도면에서 세우기'로 읽은 무대를 모델로"]]
        : d.m === "out" ? [["cadExport", "GLB (블렌더·언리얼·웹)", "재질·색까지 들어가는 3D 파일", "glb"], ["cadExport", "OBJ (스케치업·맥스·C4D)", "", "obj"], ["cadExport", "DXF (평면도)", "", "dxf"], ["cadExport", "PNG (지금 화면)", "", "png"]]
        : [["cadBlender", "블렌더로 열기", "지금 카메라·조명 그대로 블렌더 장면으로", "open"], ["cadBlender", "블렌더로 렌더 (Cycles)", "블렌더가 뒤에서 그려서 PNG로 — 앱은 계속 쓸 수 있어요", "render"], ["cadSketchup", "스케치업으로 보내기", "스케치업을 열고 모델을 가져와요"]];
      const m = document.createElement("div"); m.className = "cad-dd"; m.dataset.m = d.m;
      m.innerHTML = items.map(([act, t, sub, k]) => '<button data-act="' + act + '"' + (k ? ' data-k="' + k + '"' : "") + "><b>" + esc(t) + "</b>" + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</button>").join("");
      host.appendChild(m);
      const a = (el && el.getBoundingClientRect && el.getBoundingClientRect()) || { left: 100, bottom: 100, right: 300 };
      const w = 300; m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, a.right - w)) + "px"; m.style.top = a.bottom + 6 + "px";
      m.addEventListener("click", () => setTimeout(() => m.remove(), 0));
      setTimeout(() => document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target) && !ev.target.closest('[data-act="cadMenu"]')) { m.remove(); } document.removeEventListener("pointerdown", off, true); }, true), 0);
    },
    async cadBlender(d) {
      const ed = CU.ed; if (!ed) return toast("3D 모델을 먼저 열어 주세요.", true);
      const apps = await call("cad:extApps").catch(() => ({}));
      if (!apps.blender) return toast("이 PC에서 블렌더를 찾지 못했어요. blender.org에서 설치하면 바로 연결돼요.", true);
      const glb = await ed.exportGlb(), cam = ed.camInfo();
      if (d.k === "open") { const r = await call("cad:blender", { id: CU.pid, glb, cam, render: false }); toast("블렌더를 여는 중이에요 — 무대·카메라·조명이 같이 들어가요."); return r; }
      try {
        // 렌더 크기: 프로젝트 화면 비율 그대로 (긴 쪽 1920)
        const rr = String((S.cur && S.cur.project && S.cur.project.ratio) || "16:9").split(/[:x×\/]/).map(Number), ar = rr[0] > 0 && rr[1] > 0 ? rr[0] / rr[1] : 16 / 9;
        const size = ar >= 1 ? [1920, Math.max(2, Math.round(1920 / ar / 2) * 2)] : [Math.max(2, Math.round(1920 * ar / 2) * 2), 1920];
        const r = await busy("블렌더(Cycles)로 렌더하는 중… 처음엔 1~3분 걸려요", () => call("cad:blender", { id: CU.pid, glb, cam, render: true, samples: 128, size }));
        const m = dialogBox('<h2>블렌더 렌더 <span class="muted small">' + size[0] + " × " + size[1] + '</span></h2><img class="br-img" src="' + esc(r.url) + '" alt=""><div class="row end"><button class="btn" id="brShow">폴더에서 보기</button><button class="btn primary" id="brOk">닫기</button></div>', "wide");
        $("#brOk", m).onclick = closeDialog; $("#brShow", m).onclick = () => call("shell:show", { target: r.png }).catch(() => {});
      } catch (e) { toast("블렌더 렌더 실패: " + e.message, true); }
    },
    async cadSketchup() {
      const ed = CU.ed; if (!ed) return toast("3D 모델을 먼저 열어 주세요.", true);
      const r = await call("cad:sketchup", { id: CU.pid, obj: CAD.toOBJ(ed) });
      if (r.opened) toast("스케치업을 여는 중이에요 — 열리면 모델이 자동으로 들어가요. (안 들어가면 파일 › 가져오기로 OBJ)");
      else { toast("이 PC에서 스케치업을 찾지 못해서 OBJ로 저장했어요. 스케치업에서 파일 › 가져오기로 넣어 주세요."); call("shell:show", { target: r.obj }).catch(() => {}); }
    },
    async cadPrint() {
      if (!CU.ed) return;
      const svgs = CU.lastSvg || CAD.sheetSVG(CU.ed.m, { project: (S.cur && S.cur.project && S.cur.project.name) || "" });
      const name = ((S.cur && S.cur.project && S.cur.project.name) || "무대") + "_도면.pdf";
      try { const r = await busy("A3 PDF로 저장하는 중…", () => call("cad:pdf", { id: CU.pid, svg: svgs, name })); toast("PDF로 저장했어요: " + r.name); call("shell:show", { target: r.path }).catch(() => {}); }
      catch (e) { toast("PDF를 만들지 못했어요 (" + e.message + "). SVG 저장을 써 주세요.", true); }
    },
    async cadFromSpec() {
      if (!CU.ed) return;
      let sp = null; try { sp = await call("s3d:spec", { id: CU.pid }); } catch {}
      if (!sp) return toast("3D 프리비즈에서 도면으로 세운 무대가 아직 없어요. 도면은 '3D 프리비즈' 탭에서 넣어 주세요.", true);
      loadSpec(sp, "도면에서 세운 무대");
    },
    // AI 모델링: 말(+참고 그림)로 부재를 만들고 고친다 — 결과는 한 번에 되돌리기(Ctrl+Z) 가능
    async cadAi() {
      if (!CU.ed) return;
      const ed = CU.ed, sel = [...ed.sel];
      let img = "";
      const m = dialogBox('<h2>AI 모델링</h2><p class="muted">만들 것을 말로 적어 주세요. 지금 장면을 보고 새로 만들거나 고쳐요. 만든 뒤에도 모든 치수는 직접 고칠 수 있고, 마음에 안 들면 Ctrl+Z로 한 번에 되돌려요.</p>' +
        '<label class="f"><span>무엇을 만들까요?</span><textarea id="aiT" rows="4" class="autogrow" placeholder="예) 가로 14m 깊이 8m 높이 1.2m 무대, 뒤에 가로 12m×세로 5m LED, 양옆 계단, 무대 위에 가로 트러스 2줄&#10;예) 선택한 LED를 2m 올리고 양옆에 세로 LED 하나씩 추가&#10;예) 둥근 아치형 게이트 (지름 6m)"></textarea></label>' +
        (sel.length ? '<p class="muted small">선택한 부재 ' + sel.length + "개를 기준으로 고칠 수 있어요.</p>" : "") +
        '<div class="row"><button class="btn small" id="aiImg">' + ico("image") + '참고 그림 넣기 (선택)</button><span class="muted small" id="aiImgN"></span></div>' +
        '<div class="aimode"><label><input type="radio" name="aiMode" value="blender" checked><b>블렌더로 정교하게</b><small>사물·조형물·소품 — 곡면·베벨·재질까지 실제처럼 (이 PC의 블렌더 사용, 1~3분)</small></label>' +
        '<label><input type="radio" name="aiMode" value="quick"><b>무대 부재로 빠르게</b><small>덱·트러스·LED·객석처럼 치수가 중요한 구조물 — 숫자로 바로 고칠 수 있어요</small></label></div>' +
        '<div class="row end"><button class="btn" id="aiNo">취소</button><button class="btn primary" id="aiGo">' + ico("send") + "만들기</button></div>");
      $("#aiNo", m).onclick = closeDialog;
      $("#aiImg", m).onclick = async () => { const f = await pickUpload("image/png,image/jpeg,image/webp", false); if (f.length) { img = f[0]; $("#aiImgN", m).textContent = String(img).split(/[\\/]/).pop(); } };
      setTimeout(() => { const t = $("#aiT", m); if (t) t.focus(); }, 50);
      $("#aiGo", m).onclick = async () => {
        const text = $("#aiT", m).value.trim(); if (!text) return toast("무엇을 만들지 적어 주세요.", true);
        closeDialog();
        const scene = ed.m.ents.filter((e) => e.type !== "ref").map((e) => ({ id: e.id, type: e.type, name: e.name, x: Math.round(e.x || 0), y: Math.round(e.y || 0), z: Math.round(e.z || 0), rz: e.rz || 0, mat: e.mat, p: e.type === "mesh" ? { v: (e.p.v || []).length + "점" } : e.p }));
        const mode = (document.querySelector('input[name="aiMode"]:checked') || {}).value || "blender";
        if (mode === "blender") {
          try {
            const r = await busy("AI가 블렌더로 3D 모델을 만드는 중이에요. 참고 그림을 보고 비율·재질까지 맞춰요. 보통 1~3분.", () => call("cad:aiBlender", { id: CU.pid, text, image: img }));
            ed.addModels([r.model]);
            // AI가 만든 모델은 한 덩어리로 두지 않는다: 불러오면 부품(메쉬)마다 따로 고를 수 있게 나눈다 (한 묶음으로 남아 함께 움직이고, Ctrl+Shift+G로 묶음도 풀 수 있음)
            { const id = [...ed.sel][0]; const go = () => { const n = ed.explodeRef(id); if (n === -1) return false; if (n > 1) toast("부품 " + n + "개로 나눠 두었어요. 하나씩 눌러 고치고, 묶음은 Ctrl+Shift+G로 풀 수 있어요."); return true; };
              if (!go()) { const h = () => { if (go()) window.removeEventListener("cad-ref-loaded", h); }; window.addEventListener("cad-ref-loaded", h); setTimeout(() => window.removeEventListener("cad-ref-loaded", h), 60000); } }
            return toast(r.reply + " — 위치·크기는 오른쪽 패널에서 바로 고칠 수 있어요. (되돌리기 Ctrl+Z)");
          } catch (e) {
            if (!/BLENDER_MISSING/.test(e.message || "")) return toast("AI 모델링을 하지 못했어요: " + (e.message || e), true);
            toast("이 PC에 블렌더가 없어서 '무대 부재로 빠르게'로 만들게요. 블렌더(blender.org, 무료)를 설치하면 훨씬 정교하게 만들어요.", true);
          }
        }
        try {
          const r = await busy("AI가 3D 모델을 짜는 중이에요. 보통 30초~2분.", () => call("cad:ai", { id: CU.pid, text, scene, image: img, selected: sel }));
          const n = applyAiOps(ed, r.ops);
          toast((r.reply || "AI 모델링을 넣었어요.") + " (" + n + "개 바뀜 · 되돌리기 Ctrl+Z)");
        } catch (e) { toast("AI 모델링을 하지 못했어요: " + (e.message || e), true); }
      };
    },
    cadPick(d) {
      if (!CU.ed) return; const ev = window.event || {};
      const e = CU.ed.ent(d.id); if (!e) return;
      if (e.hidden) { CU.ed.entVis(d.id, true); }
      CU.ed.setSel([d.id], !!(ev.shiftKey || ev.ctrlKey || ev.metaKey));
    },
    cadEye(d) {
      if (!CU.ed) return; const ev = window.event; if (ev && ev.stopPropagation) ev.stopPropagation();
      const e = CU.ed.ent(d.id); if (!e) return; CU.ed.entVis(d.id, !!e.hidden);
    },
    async cadOpenModel() {
      if (!CU.ed) return;
      const input = document.createElement("input"); input.type = "file"; input.multiple = true;
      input.accept = ".skp,.glb,.gltf,.obj,.mtl,.fbx,.dae,.stl,.ply,.3mf,.3ds,.png,.jpg,.jpeg";
      input.style.display = "none"; document.body.appendChild(input);
      input.onchange = () => { const fs = input.files; input.remove(); if (fs && fs.length) CU.ed.importDrop({ clientX: 0, clientY: 0, noAt: true }, fs); };
      input.click();
    },
    async cadSketch() {
      if (!CU.ed) return;
      const files = await pickUpload("image/png,image/jpeg,image/webp", false); if (!files.length) return;
      const m = dialogBox('<h2>러프 스케치로 무대 세우기</h2><p class="muted">그림의 비례로 대략적인 무대를 세워요. 세운 뒤에 모든 치수는 숫자로 고칠 수 있어요.</p>' +
        '<label class="f"><span>기준 크기 — 메인 무대 가로 (m, 모르면 비워 두기)</span><input id="skW" type="number" step="0.5" placeholder="예: 12"></label>' +
        '<label class="f"><span>메모 (무엇이 어디 있는지, 높이 등)</span><textarea id="skN" rows="3" placeholder="예: 뒤에 LED 큰 거 하나, 양옆 계단, 앞쪽 돌출 무대"></textarea></label>' +
        '<div class="row end"><button class="btn" id="skNo">취소</button><button class="btn primary" id="skGo">세우기</button></div>');
      $("#skNo", m).onclick = closeDialog;
      $("#skGo", m).onclick = async () => {
        const widthM = Number($("#skW", m).value) || 0, note = $("#skN", m).value.trim(); closeDialog();
        try { const r = await busy("Claude가 스케치를 보고 비례를 잡는 중이에요. 보통 1~2분.", () => call("cad:fromSketch", { id: CU.pid, file: files[0], widthM, note })); loadSpec(r.spec, "스케치에서 세운 무대", r.spec.assumed); }
        catch (e) { toast("스케치를 읽지 못했어요: " + e.message, true); }
      };
    },
  });
  // 사진 가운데를 정사각형 1024로 자르고 가장자리를 섞어 이음매를 줄인다
  function squareTex(url) {
    return new Promise((ok, bad) => {
      const img = new Image(); img.onload = () => {
        const n = 1024, s = Math.min(img.width, img.height), c = document.createElement("canvas"); c.width = c.height = n;
        const g = c.getContext("2d"); g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, n, n);
        // 반을 밀어 겹치고(오프셋) 가운데 이음매를 부드럽게 — 간단한 이음매 없애기
        const off = document.createElement("canvas"); off.width = off.height = n; const o = off.getContext("2d");
        o.drawImage(c, n / 2, n / 2, n / 2, n / 2, 0, 0, n / 2, n / 2); o.drawImage(c, 0, n / 2, n / 2, n / 2, n / 2, 0, n / 2, n / 2);
        o.drawImage(c, n / 2, 0, n / 2, n / 2, 0, n / 2, n / 2, n / 2); o.drawImage(c, 0, 0, n / 2, n / 2, n / 2, n / 2, n / 2, n / 2);
        const gr = g.createRadialGradient(n / 2, n / 2, n * 0.18, n / 2, n / 2, n * 0.5); gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0,0)");
        const mask = document.createElement("canvas"); mask.width = mask.height = n; const mg = mask.getContext("2d"); mg.drawImage(c, 0, 0); mg.globalCompositeOperation = "destination-in"; mg.fillStyle = gr; mg.fillRect(0, 0, n, n);
        o.drawImage(mask, 0, 0);
        ok(off.toDataURL("image/png"));
      };
      img.onerror = () => bad(new Error("사진을 읽지 못했어요")); img.src = url;
    });
  }
  function setTex(url) { const ed = CU.ed; ed.push(); const c = Object.assign({}, ed.m.mats[ed.matPick] || {}); c.map = url; c.color = "#ffffff"; if (c.scale == null) c.scale = 1200; if (c.bump == null) c.bump = 0.3; ed.m.mats[ed.matPick] = c; ed.changed(); }
  // AI가 준 작업(add/update/remove)을 한 번의 되돌리기 단위로 적용한다. 모르는 종류·이상한 값은 건너뛴다
  function applyAiOps(ed, ops) {
    const T = CAD.TYPES || {}, num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    ed.push(); let n = 0; const added = [];
    for (const o of ops || []) {
      try {
        if (o.op === "remove") { const before = ed.m.ents.length; ed.m.ents = ed.m.ents.filter((e) => e.id !== o.id); if (ed.m.ents.length < before) n++; continue; }
        if (o.op === "update") {
          const e = ed.ent(o.id); if (!e) continue;
          for (const k of ["x", "y", "z", "rz"]) if (o[k] != null) e[k] = num(o[k], e[k]);
          if (o.name) e.name = String(o.name); if (o.mat) e.mat = String(o.mat); if (o.screen != null) e.screen = !!o.screen; if (o.p && typeof o.p === "object") Object.assign(e.p, o.p);
          n++; continue;
        }
        if (o.op === "add" && T[o.type] && o.type !== "ref" && o.type !== "cam") {
          if (o.type === "mesh" && !(o.p && Array.isArray(o.p.v) && Array.isArray(o.p.f) && o.p.v.length <= 400)) continue;
          if (o.mat && /^#[0-9a-f]{6}$/i.test(o.mat)) { const k = "c_" + o.mat.slice(1).toLowerCase(); ed.m.mats = ed.m.mats || {}; if (!ed.m.mats[k]) ed.m.mats[k] = { ko: "색 " + o.mat, color: o.mat, rough: 0.55 }; o.mat = k; }
          const e = ed.add(o.type, { x: num(o.x, 0), y: num(o.y, 0), z: num(o.z, 0), rz: num(o.rz, 0) }, o.p || {}, Object.assign({ layer: (T[o.type] || {}).layer || "기본" }, o.name ? { name: String(o.name) } : {}, o.mat ? { mat: String(o.mat) } : {}));
          if (o.screen === true || o.mat === "led") e.screen = true;
          added.push(e.id); n++;
        }
      } catch {}
    }
    if (added.length) ed.sel = new Set(added);
    ed.changed(); if (ed.zoomExtents && added.length) ed.zoomExtents();
    return n;
  }
  function loadSpec(sp, label, assumed) {
    const ed = CU.ed, m2 = CAD.fromSpec(sp);
    const replace = !ed.m.ents.length || confirm(label + "을(를) 불러올게요.\n[확인] 지금 모델을 바꾸기 · [취소] 지금 모델에 더하기");
    ed.push();
    if (replace) { ed.m.ents = m2.ents; ed.m.dims = []; } else ed.m.ents.push(...m2.ents);
    for (const l of m2.layers) if (!ed.m.layers.some((x) => x.name === l.name)) ed.m.layers.push(l);
    ed.sel.clear(); ed.changed(); ed.zoomExtents();
    toast(label + "을(를) 세웠어요 (부재 " + m2.ents.length + "개)." + (assumed && assumed.length ? " 가정: " + assumed.slice(0, 2).join(" · ") : ""));
  }
})();
