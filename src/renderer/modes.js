/* 출력 유형 먼저 — 새 프로덕션에서 출력 유형(STILL·MOTION·PREVIZ·EDIT·DOCS)과 분야를 고르면
   그 일에 맞는 파이프라인 단계로 안내한다. 같은 프로덕션에서 다른 출력도 더할 수 있다. (설계안 2026-12) */
/* global S, G, GEN, ACT, $, esc, ico, btn, call, toast, render, dialogBox, closeDialog, openProject, saveProject, main, upload, busy */

const MODES = {
  image: { label: "STILL", ko: "스틸 · 키비주얼", ic: "image", cls: "image", desc: "키비주얼 · 시안 · 포스터 — 생성부터 셀렉트, 레이어 분리, 규격 출력까지",
    steps: [["setup", "룩 개발"], ["scenes", "스토리보드"], ["queue", "생성"], ["pick", "리뷰 · 셀렉"], ["edit", "레이어 편집"], ["deliver", "딜리버리"]] },
  video: { label: "MOTION", ko: "모션 · AI 영상", ic: "film", cls: "video", desc: "셀렉트한 컷을 Veo 3.1 Lite 모션으로 — 아쉬운 컷만 Runway Unlimited",
    steps: [["setup", "룩 개발"], ["scenes", "스토리보드"], ["queue", "생성"], ["pick", "시작 컷 셀렉"], ["acuts", "모션"], ["edit", "편집 · 후반"]] },
  stage3d: { label: "PREVIZ", ko: "3D 프리비즈", ic: "board", cls: "stage3d", desc: "도면 치수로 무대·공간 모델링, 조명, 프리비즈 렌더", steps: [["stage3d", "3D 프리비즈"]] },
  edit: { label: "EDIT", ko: "편집 · 후반", ic: "list", cls: "video", desc: "컷 편집 · 자막 · 송출본 — 프리미어·AE 시퀀스로 정리",
    steps: [["plan", "브리프"], ["edit", "편집 · 후반"], ["deliver", "딜리버리"]] },
  plan: { label: "DOCS", ko: "기획 문서", ic: "doc", cls: "deliver", desc: "큐시트 · 제안서 · 콘티 — 자료를 분석해 산출물 목록과 일정 정리", steps: [["plan", "브리프 · 산출물 목록"]] },
};
const FIELDS = ["무대·LED", "브랜드 필름", "홍보·광고", "행사·컨퍼런스", "소셜 숏폼", "미디어파사드·전시", "기타"];
const SCREENS = [["16:9", "3840x2160", "16:9 · 3840×2160"], ["16:9", "1920x1080", "16:9 · 1920×1080"], ["9:16", "1080x1920", "9:16 · 1080×1920"], ["16:9", "13680x540", "LED 와이드 · 13680×540"], ["", "", "직접 입력"]];
const METHODS = {
  ai: { label: "AI 영상 그대로", desc: "Veo 3.1 Lite로 만든 영상을 그대로 써요" },
  ps: { label: "레이어 분리 → 포토샵", desc: "피사체·배경을 마스크 레이어 PSD로 나눠 직접 고쳐요" },
  ae: { label: "레이어 분리 → 애프터 이펙트", desc: "레이어 PSD로 깊이감 카메라 움직임 — 글자·로고는 AE에서" },
  premiere: { label: "프리미어 시퀀스 (편집)", desc: "컷 순서대로 영상을 이어 붙인 시퀀스 — 긴 영상에" },
};
const curMode = () => (S.cur && S.cur.project && MODES[S.cur.project.mode] ? S.cur.project.mode : "");

// 지금 화면이 출력 유형의 몇 번째 단계인가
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

// 아래쪽 '다음 단계'
window.modeNextBar = function () {
  const m = MODES[curMode()]; if (!m || S.tab === "setup" || S.tab === "home") return "";
  const i = modeStepIndex(); if (i < 0 || i >= m.steps.length - 1) return "";
  const nx = m.steps[i + 1];
  return '<div class="mnext"><span class="muted">' + (i + 1) + " / " + m.steps.length + " 단계</span>" + btn("다음: " + nx[1] + " →", "modeGo", { cls: "primary", data: { i: i + 1 } }) + "</div>";
};

// ---------- 프로덕션 안 '개요' ----------
window.tabHome = function () {
  const mode = curMode(), p = S.cur.project;
  if (!mode) {
    const cards = Object.entries(MODES).map(([k, x]) => '<button class="hcard" data-act="modeSet" data-m="' + k + '"><span class="en">' + esc(x.label) + "</span><b>" + esc(x.ko) + "</b><p>" + esc(x.desc) + "</p></button>").join("");
    return '<div class="home"><div class="crumb">' + esc(p.name) + '</div><h1 class="hh">출력 유형 고르기</h1><p class="sub">고르면 그 일에 맞는 단계로 안내해요. 나중에 다른 출력을 더할 수도 있어요.</p><div class="hcards">' + cards + "</div>" +
      '<div class="mhomead">' + (window.adPanel ? adPanel() : "") + "</div></div>";
  }
  const m = MODES[mode];
  const extra = (p.extraModes || []).filter((x) => x !== mode && MODES[x]);
  return '<div class="home"><div class="crumb">' + esc([p.field, m.label].filter(Boolean).join(" · ")) + '</div><h1 class="hh">' + esc(p.name) + '</h1><p class="sub">AI 디렉터에게 한 번 지시하면 브리프부터 딜리버리까지 나눠서 진행하고 여기로 보고해요.</p>' +
    (window.adPanel ? adPanel() : "") +
    '<div class="mnext">' + btn("작업 단계로 →", "modeGo", { cls: "primary", data: { i: Math.max(0, S.lastStep || 0) } }) +
    extra.map((x) => btn(MODES[x].label + " · " + MODES[x].ko, "modeSet", { data: { m: x } })).join("") + btn("+ 다른 출력 더하기", "modeAdd", { cls: "ghost" }) + "</div></div>";
};

// ---------- 프로덕션 목록 ----------
function modeProjects() {
  const STG = ["브리프", "룩 개발", "스토리보드", "생성", "리뷰·셀렉", "딜리버리"];
  const ov = (window.OV && OV.d && OV.d.prods) || [];
  if (window.ovLoad) ovLoad();
  const info = (id) => ov.find((x) => x.id === id);
  const rows = S.projects.map((p) => {
    const o = info(p.id), st = o ? o.stage : -1;
    return '<div class="card proj" data-act="open" data-id="' + esc(p.id) + '">' + '<button class="pdel" data-act="projTrash" data-id="' + esc(p.id) + '" title="프로덕션 삭제 (휴지통으로)" aria-label="프로덕션 삭제"><svg class="ico" viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button>' +
      '<div class="thumb">' + (p.thumb ? '<img src="' + esc(p.thumb) + '" alt="">' : "") + '</div><div class="body"><div class="name">' + esc(p.name) + "</div>" +
      (MODES[p.mode] ? '<span class="tag on">' + esc(MODES[p.mode].label) + "</span>" : "") + ((o && o.field) || p.genre ? '<span class="tag">' + esc((o && o.field) || p.genre) + "</span>" : "") +
      (st >= 0 ? '<span class="tag">' + String(st + 1).padStart(2, "0") + " " + STG[st] + "</span>" : "") + (p.visibility === "team" ? '<span class="tag ok">팀 공개</span>' : "") + (p.due ? '<span class="tag">마감 ' + esc(p.due.slice(5).replace("-", "/")) + "</span>" : "") + "</div></div>";
  }).join("");
  return '<div class="mstart"><div class="row spread"><div><div class="mkick">PRODUCTIONS</div><h1 class="hh">프로덕션</h1><p class="sub">출력 유형과 분야를 고르면 브리프·룩 개발·스토리보드까지 AI가 먼저 잡아 둬요. 오른쪽 명령창에 말로 맡겨도 돼요.</p></div>' +
    '<div class="row"><button class="btn" data-act="trashOpen">휴지통</button><button class="btn primary" data-act="newProject">+ 새 프로덕션</button></div></div>' +
    (rows ? '<div class="grid">' + rows + "</div>" : '<p class="muted">아직 프로덕션이 없어요.</p>') + "</div>";
}
window.viewProjects = modeProjects;
try { viewProjects = modeProjects; } catch {} // eslint-disable-line no-global-assign

// ---------- 새 프로덕션 (설계안: 출력 유형 · 분야 · 규격·일정 + 자료) ----------
function newProduction(preset) {
  return new Promise((resolve) => {
    const st = { mode: preset && MODES[preset] ? preset : "video", field: "", scr: 0, files: [], vis: "private" };
    const typeCards = () => Object.entries(MODES).map(([k, x]) => '<button class="np-type' + (st.mode === k ? " on" : "") + '" data-m="' + k + '"><span class="en">' + x.label + "</span><b>" + esc(x.ko) + "</b><em>" + esc(x.desc) + "</em></button>").join("");
    const fieldChips = () => FIELDS.map((f) => '<button class="chip' + (st.field === f ? " on" : "") + '" data-f="' + esc(f) + '">' + esc(f) + "</button>").join("");
    const trend = () => (st.field === "무대·LED" ? ["STAGE STYLE · 무대 원칙", "LED 비율에 맞춘 조형적 배치(대칭·반복·레이어)로 구성하고, 인물은 사물·빛·공간으로 상징합니다."]
      : st.field ? ["TREND SCAN · 분야 트렌드", "만들기를 누르면 「" + st.field + "」 분야의 최근 흐름을 반영해 방향을 잡고, 어떤 트렌드를 근거로 했는지 브리프 첫 줄에 적어 둡니다."]
      : ["FIELD · 분야", "분야를 고르면 그 분야에 맞는 원칙이나 트렌드를 기준으로 방향을 잡아요."]);
    const today = new Date(); const d7 = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);
    const m = dialogBox('<div class="np"><div class="np-main"><span class="en">NEW PRODUCTION</span><h2>새 프로덕션</h2><p class="sub">무엇을 만들지와 어느 분야인지만 고르면, 브리프·룩 개발·스토리보드까지 AI가 먼저 잡아 둡니다.</p>' +
      '<label class="f"><span>프로덕션 이름</span><input id="npName" placeholder="예) 2027 신년 하례회 오프닝"></label>' +
      '<div class="np-lbl en">01 · OUTPUT 출력 유형</div><div class="np-types" id="npTypes">' + typeCards() + "</div>" +
      '<div class="np-lbl en">02 · FIELD 분야</div><div class="chips" id="npFields">' + fieldChips() + "</div>" +
      '<div class="np-lbl en">03 · SPEC 규격 · 일정</div><div class="np-grid">' +
      '<label class="f"><span>납품 규격</span><select id="npScr">' + SCREENS.map(([, , l], i) => '<option value="' + i + '">' + l + "</option>").join("") + '</select><input id="npCustom" class="hidden" placeholder="가로x세로 예) 7680x1080"></label>' +
      '<label class="f"><span>러닝타임 (초)</span><input id="npSec" type="number" min="1" value="30"></label>' +
      '<label class="f"><span>납품일</span><input id="npDue" type="date" value="' + d7 + '"></label>' +
      '<label class="f np-wide"><span>작업 폴더 (선택 · 공유 드라이브 경로)</span><input id="npFolder" placeholder="예) \\\\NAS\\share\\2026\\신년 하례회"></label>' +
      '<label class="f"><span>공개 범위</span><select id="npVis"><option value="private">비공개</option><option value="team">팀 공개 · 함께 작업</option></select></label></div>' +
      '<div class="row end np-foot"><button class="btn ghost" id="npNo">취소</button><button class="btn primary big" id="npYes">만들고 브리프 시작</button></div></div>' +
      '<aside class="np-side"><span class="en">BRIEF INPUT · 자료</span><div class="np-drop" id="npDrop" tabindex="0">기획서 · 큐시트 · 레퍼런스를 끌어다 놓거나 <b>Ctrl+V</b>로 붙여넣기<br><small>여러 파일 한 번에 · PDF · PPTX · DOCX · HWPX · 이미지</small><div id="npFiles" class="np-files"></div><button class="btn small" id="npPick">파일 고르기</button></div>' +
      '<label class="f"><span>한 줄 방향</span><textarea id="npIntent" rows="3" placeholder="예) 지역 산업과 자연을 잇는 따뜻한 톤"></textarea></label>' +
      '<div class="np-note"><span class="en" id="npTt"></span><p id="npTb"></p></div>' +
      '<div class="np-note"><span class="en">HOUSE RULES · 기본 원칙</span><p>무대·LED: 인물 없이 조형적 배치<br>그 밖의 분야: 분야 트렌드 근거를 함께 제시<br>생성은 항상 승인 후 · 렌더 큐로 순서대로</p></div></aside></div>', "wide np-dlg");
    const paintTrend = () => { const [t, b] = trend(); $("#npTt", m).textContent = t; $("#npTb", m).textContent = b; };
    const paintFiles = () => { $("#npFiles", m).innerHTML = st.files.map((f, i) => '<span class="np-chip">' + esc(f.name) + '<button data-i="' + i + '" aria-label="빼기">×</button></span>').join(""); $("#npFiles", m).querySelectorAll("button").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); st.files.splice(+b.dataset.i, 1); paintFiles(); })); };
    const bind = () => {
      m.querySelectorAll(".np-type").forEach((b) => (b.onclick = () => { st.mode = b.dataset.m; $("#npTypes", m).innerHTML = typeCards(); bind(); }));
      m.querySelectorAll("#npFields .chip").forEach((b) => (b.onclick = () => { st.field = st.field === b.dataset.f ? "" : b.dataset.f; $("#npFields", m).innerHTML = fieldChips(); bind(); paintTrend(); }));
    };
    bind(); paintTrend();
    const addFiles = async (list) => {
      const arr = [...list]; if (!arr.length) return;
      await busy("자료 올리는 중…", async () => { for (const f of arr) st.files.push({ name: f.name || "붙여넣은 이미지.png", path: await upload(f, f.name || "붙여넣은 이미지.png") }); });
      paintFiles();
    };
    $("#npPick", m).onclick = (e) => { e.preventDefault(); const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.onchange = () => addFiles(i.files); i.click(); };
    const dz = $("#npDrop", m);
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("over"); };
    dz.ondragleave = () => dz.classList.remove("over");
    dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove("over"); addFiles(e.dataTransfer.files); };
    m.addEventListener("paste", (e) => { const fs = [...((e.clipboardData && e.clipboardData.files) || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });
    $("#npScr", m).onchange = () => { st.scr = +$("#npScr", m).value; $("#npCustom", m).classList.toggle("hidden", st.scr !== SCREENS.length - 1); };
    $("#npNo", m).onclick = () => { closeDialog(); resolve(null); };
    $("#npYes", m).onclick = () => {
      const name = $("#npName", m).value.trim();
      if (!name) return toast("프로덕션 이름을 넣어 주세요.", true);
      let [ratio, screen] = SCREENS[st.scr];
      if (st.scr === SCREENS.length - 1) { const v = ($("#npCustom", m).value || "").replace(/\s/g, "").replace("×", "x"); const mt = /^(\d+)x(\d+)$/.exec(v); if (!mt) return toast("가로x세로로 적어 주세요. 예) 7680x1080", true); screen = mt[1] + "x" + mt[2]; ratio = +mt[1] >= +mt[2] ? "16:9" : "9:16"; }
      closeDialog();
      resolve({ name, mode: st.mode, field: st.field, ratio, screen, seconds: Number($("#npSec", m).value) || 30, due: $("#npDue", m).value || "", folder: $("#npFolder", m).value.trim(), visibility: $("#npVis", m).value, intent: $("#npIntent", m).value.trim(), files: st.files,
        method: st.mode === "edit" ? "premiere" : st.mode === "video" && Number($("#npSec", m).value) >= 60 ? "premiere" : "ai" });
    };
    setTimeout(() => $("#npName", m) && $("#npName", m).focus(), 50);
  });
}
window.newProduction = newProduction;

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
  async newProject(d) { return ACT.modeNew({ m: (d && d.m) || "" }); },
  async modeNew(d) {
    const w = await newProduction(d && d.m); if (!w) return;
    let id;
    try { id = await call("project:create", { data: { name: w.name, mode: w.mode, field: w.field, method: w.method, ratio: w.ratio, screen: w.screen, intent: w.intent, seconds: w.seconds, due: w.due, genre: w.field, styles: [] } }); }
    catch { return; }
    // 자료는 00_자료로, 작업 폴더·공개 범위는 따로 저장
    if (w.files.length) await call("project:addMaterials", { id, paths: w.files.map((f) => f.path) }).catch((e) => toast("자료를 옮기지 못했어요: " + e.message, true));
    if (w.folder) await call("project:setFolder", { id, folder: w.folder }).catch((e) => toast("작업 폴더를 연결하지 못했어요: " + e.message, true));
    if (w.visibility === "team") await call("collab:share", { id, on: true }).catch(() => {});
    S.projects = await call("projects:list");
    S.tab = "home"; S.sec = 0;
    await _open({ id });
    goStep(0);
    toast(MODES[w.mode].label + " 프로덕션을 만들었어요." + (w.files.length ? " 자료 " + w.files.length + "개를 브리프에 넣었어요." : ""));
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
    const m = dialogBox("<h2>다른 출력 더하기</h2><p class=\"sub\">같은 프로덕션의 자료·컷을 그대로 쓰면서 다른 출력으로 넘어가요.</p><div class=\"mcards one\">" +
      opts.map(([k, x]) => '<button class="mcard" data-m="' + k + '"><div><b>' + esc(x.label) + '<span class="mko">' + esc(x.ko) + "</span></b><em>" + esc(x.desc) + "</em></div></button>").join("") +
      '</div><div class="row end"><button class="btn" id="maNo">닫기</button></div>');
    m.querySelectorAll(".mcard").forEach((b) => (b.onclick = () => { closeDialog(); ACT.modeSet({ m: b.dataset.m }); }));
    $("#maNo", m).onclick = closeDialog;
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
