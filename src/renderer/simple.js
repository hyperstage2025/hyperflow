/* 쉬운 화면 — 5단계 메뉴, 방향 잡기(작업 정보·레퍼런스·스타일·대본·방향 바꾸기 한 화면), 03 고르기(후보+채택 컷) */
/* global S, G, GEN, ACT, $, esc, ico, btn, pill, call, toast, render, field, toolSelect, tabPlan, tabBible, tabDirect, tabCands, tabAcuts, pageActions, PASTE_KEY, listText */

// 예전 메뉴 이름 → 새 화면 (다른 화면의 버튼들이 예전 이름으로 이동해도 맞게 간다)
const TAB_ALIAS = { brief: ["setup", "info"], bible: ["setup", "style"], plan: ["setup", "script"], direct: ["setup", "direct"], cands: ["pick", "cands"], acuts: ["pick", "acuts"], deliver: ["pick", "acuts"] };
function normTab() {
  const a = TAB_ALIAS[S.tab];
  if (!a) return;
  S.tab = a[0];
  if (a[0] === "setup") GEN.sec = a[1]; else GEN.pickSub = a[1];
}
window.normTab = normTab;

// ---------- 방향 잡기 ----------
const SEC_OPEN = new Set();
function secStatus() {
  const p = S.cur.project, b = (G() && G().bible) || {};
  const refs = (S.cur.refs || []).length + (S.cur.artworks || []).length;
  const dirs = ((G() && G().direction && G().direction.notes) || []).filter((n) => n.active).length;
  return {
    info: p.intent || p.genre ? ["완료", "ok"] : ["채워 주세요", "warn"],
    refs: refs ? [refs + "장" + (b.locked ? " · 스타일 고정" : ""), "ok"] : ["넣어 주세요", "warn"],
    extra: (S.cur.materials || []).length || dirs ? ["사용 중", "ok"] : ["선택", ""],
    style: b.locked ? ["고정됨", "ok"] : b.summary ? ["확인 후 고정", "warn"] : ["아직", ""],
    script: (S.cur.materials || []).length ? [(S.cur.materials || []).length + "개", "ok"] : ["선택", ""],
    direct: dirs ? ["적용 중 " + dirs, "ok"] : ["필요할 때", ""],
    stage: GEN.stage && GEN.stage.pid === S.cur.id && (GEN.stage.images.length || GEN.stage.led) ? [(GEN.stage.images.length ? GEN.stage.images.length + "장" : "") + (GEN.stage.led ? (GEN.stage.images.length ? " · " : "") + "LED " + GEN.stage.led.w + "×" + GEN.stage.led.h + "m" : ""), "ok"] : ["선택 · 추천", ""],
  };
}
function acc(key, n, title, why, body) {
  const st = secStatus()[key];
  if (GEN.sec === key) { SEC_OPEN.add(key); }
  const open = SEC_OPEN.has(key);
  return '<details class="acc" data-sec="' + key + '"' + (open ? " open" : "") + '><summary><span class="an">' + n + '</span><span class="at"><b>' + title + "</b><em>" + why + "</em></span>" + pill(st[0], st[1]) + ico("down") + "</summary>" +
    '<div class="ab">' + body + "</div></details>";
}
Object.assign(ACT, { async setScreen(d) { S.cur.project.screen = d.v; await saveProject(); render(); toast("화면 규격 " + d.v.replace("x", " × ") + "로 저장했어요."); } });
function infoBody() {
  const p = S.cur.project;
  const genres = '<select data-bind="project.genre"><option value="">선택 안 함</option>' + S.presets.genres.map((g) => "<option" + (p.genre === g.name ? " selected" : "") + ">" + esc(g.name) + "</option>").join("") + "</select>";
  const ratios = ["16:9", "21:9", "9:16", "1:1", "4:3"].map((r) => "<option" + (p.ratio === r ? " selected" : "") + ">" + r + "</option>").join("");
  const styles = S.presets.styles.map((s) => '<button class="chip' + ((p.styles || []).includes(s.name) ? " on" : "") + '" data-act="toggleStyle" data-name="' + esc(s.name) + '">' + esc(s.name) + "</button>").join("");
  return '<div class="cols">' + field("프로젝트 이름", "project.name") + '<label class="f"><span>화면 비율</span><select data-bind="project.ratio">' + ratios + "</select></label></div>" + screenRow(p) + resRow(p) +
    field("무엇을 만들고, 어떤 느낌이면 좋을지", "project.intent", "area", 'rows="2" placeholder="예) 오페라 카르멘 막별 무대 배경. 붉은 천과 하프톤 질감, 인물 얼굴은 나오지 않게."') +
    '<details class="more"><summary>더 자세히 (장르·꼭 들어갈 것·피할 것·길이·도구)</summary>' +
    '<div class="cols"><label class="f"><span>장르</span>' + genres + "</label>" + field("길이 (초)", "project.seconds", "number", 'min="1"') + field("용도", "project.purpose") + "</div>" +
    '<div class="cols">' + field("꼭 들어갈 것", "project.must", "area") + field("피할 것", "project.avoid", "area") + "</div>" +
    '<label class="f"><span>스타일 프리셋</span><div class="chips">' + (styles || '<span class="muted">프리셋 메뉴에서 추가할 수 있어요.</span>') + "</div></label>" +
    '<label class="f"><span>이미지 도구</span>' + toolSelect("project.imageTool", "image") + "</label></details>";
}
// 참고 이미지 하나로: 아트워크·레퍼런스·무대 시안을 한 곳에, 사진마다 메모 (예: "무대 디자인 시안", "이 색감만")
const refName = (r) => String(r.path || r.url || "").split(/[\\/]/).pop().split("?")[0];
function refsBody() {
  const notes = S.cur.project.refNotes || {};
  const st = GEN.stage && GEN.stage.pid === S.cur.id ? GEN.stage : null; if (!st) stageLoad();
  const t = (r, tag) => { const n = refName(r); return '<div class="rt"><div class="t"><img src="' + esc(r.url) + '" alt="">' + (tag ? '<span class="cap">' + tag + "</span>" : "") +
    (r.group === "무대 3D" ? "" : '<button data-act="' + (tag === "무대" ? "stageRemove" : "removeFile") + '" data-path="' + esc(r.path) + '" title="삭제">×</button>') + "</div>" +
    '<input class="rnote" data-refnote="' + esc(n) + '" value="' + esc(notes[n] || (tag === "무대" ? "무대 디자인" : "")) + '" placeholder="메모 (예: 무대 시안 · 이 색감만)"></div>'; };
  const all = (S.cur.artworks || []).map((r) => t(r, "우리 작업")).concat((S.cur.refs || []).map((r) => t(r, "")), ((st && st.images) || []).filter((r) => r.group === "무대디자인").map((r) => t(r, "무대")));
  return '<div class="drop" data-drop="projectRefs"><div class="row spread"><span class="hint">참고 이미지 · 우리 아트워크 · 무대 시안을 끌어다 놓거나 붙여넣기(' + PASTE_KEY + ") — 사진마다 메모를 남기면 AI가 그 뜻대로 참고해요</span>" +
    '<div class="row">' + btn("파일 선택", "pickProjectRefs", { cls: "small" }) + btn("우리 아트워크로 넣기", "pickArtworks", { cls: "small ghost", title: "팀이 만든 작업은 가장 먼저 참고해요" }) + "</div></div>" +
    '<div class="rthumbs">' + all.join("") + "</div></div>" + styleLine();
}
// 스타일은 참고 이미지 바로 아래 한 줄로 (세부 규칙은 접어 둠)
function styleLine() {
  const b = G().bible || {};
  return '<div class="styleline"><div class="grow"><span class="muted">스타일</span> ' + (b.summary ? "<b>" + esc(b.summary) + "</b>" : '<span class="muted">참고 이미지를 넣고 [스타일 정리]를 누르면 색·질감·구도 규칙을 만들어요.</span>') + "</div>" +
    btn(b.summary ? "다시 정리" : "스타일 정리", "genPlan", { ic: "spark", cls: "small" + (b.summary ? " ghost" : " primary"), data: { task: "bible" } }) +
    (b.summary ? (b.locked ? btn("고정 해제", "genBibleLock", { ic: "lock", cls: "small ghost", data: { on: "0" } }) : btn("이 스타일로 고정", "genBibleLock", { ic: "lock", cls: "small primary", data: { on: "1" } })) : "") + "</div>" +
    (b.summary ? '<details class="more stylefull"' + (GEN.bibleOpen ? " open" : "") + ' data-more="bible"><summary>세부 규칙 보기·고치기 (스타일 레퍼런스·팔레트·질감·구도·조명·피할 것)</summary>' + tabBible() + "</details>" : "");
}
document.addEventListener("change", (e) => {
  const n = e.target && e.target.dataset && e.target.dataset.refnote; if (n == null || !S.cur) return;
  S.cur.project.refNotes = Object.assign({}, S.cur.project.refNotes || {}, { [n]: e.target.value.trim() });
  if (!S.cur.project.refNotes[n]) delete S.cur.project.refNotes[n];
  Promise.resolve(saveFor("project.refNotes")).then(() => toast("메모를 저장했어요.")).catch(() => {});
});
function styleBody() {
  const b = G().bible || {};
  const ut = G().useTaste !== false;
  const top = '<div class="row spread stylebar"><div class="row">' +
    btn(b.summary ? "레퍼런스로 다시 만들기" : "레퍼런스로 스타일 만들기", "genPlan", { ic: "spark", cls: b.summary ? "" : "primary", data: { task: "bible" } }) +
    btn("스타일 레퍼런스 고르기", "genBibleRefs", { ic: "image" }) + "</div>" +
    (b.locked ? btn("고정 해제", "genBibleLock", { ic: "lock", data: { on: "0" } }) : btn("이 스타일로 고정", "genBibleLock", { ic: "lock", cls: b.summary ? "primary" : "", data: { on: "1" } })) + "</div>";
  const taste = '<label class="tastet"><input type="checkbox" data-act="tasteProject"' + (ut ? " checked" : "") + '><span><b>내 스타일 반영</b> — 다른 프로젝트에서 고른 그림으로 배운 취향을 이 프로젝트 기획에도 참고합니다.</span></label>' + btn("내 스타일 보기", "goTaste", { cls: "small ghost" });
  const sum = b.summary ? '<div class="stylesum"><span>지금 스타일</span><b>' + esc(b.summary) + "</b>" + (b.promptCore ? '<code>' + esc(b.promptCore) + "</code>" : "") + "</div>"
    : '<div class="stylesum muted">아직 스타일이 없어요. <b>레퍼런스로 스타일 만들기</b>를 누르면 소라가 참고 이미지를 보고 색·질감·구도 규칙을 정리합니다.</div>';
  return top + sum + taste + '<details class="more stylefull"' + (GEN.bibleOpen ? " open" : "") + ' data-more="bible"><summary>세부 규칙 보기·고치기 (스타일 레퍼런스·팔레트·질감·구도·조명·피할 것)</summary>' + tabBible() + "</details>";
}

function tabSetup() {
  if (!SEC_OPEN.size) { const st = secStatus(); SEC_OPEN.add(st.info[1] !== "ok" ? "info" : "refs"); }
  // 가장 쉬운 시작: 채팅창에 자료를 넣고 한 줄로 지시 → AD가 정리해 아래 칸을 채운다
  const chat = '<div class="chatstart">' + ico("send") + '<div class="grow"><b>채팅으로 시작해도 돼요</b><span>오른쪽 채팅창에 자료(기획서·이미지·도면)를 끌어다 놓고 한 줄로 지시하면, AI가 읽고 아래 칸을 채운 뒤 할 일 목록으로 보여 줘요.</span></div>' + btn("채팅에 지시하기", "setupChat", { cls: "small primary" }) + "</div>";
  const html = chat + '<div class="accs">' +
    acc("info", 1, "기본 정보", "이름 · 화면 비율 · 무엇을 어떤 느낌으로", infoBody()) +
    acc("refs", 2, "참고 이미지 · 스타일", "아트워크·레퍼런스·무대 시안을 한 곳에, 사진마다 메모", refsBody()) +
    acc("extra", "+", "대본 · 방향 바꾸기", "선택 · 대본·큐시트로 컷 목록, \"더 차갑게\" 같은 방향 수정", '<details class="more"><summary>대본·자료로 컷 만들기</summary>' + tabPlan() + '</details><details class="more"><summary>진행 중 방향 바꾸기</summary>' + tabDirect() + "</details>") + "</div>" + setupGoBar();
  if (GEN.sec) { const k = { style: "refs", stage: "refs", script: "extra", direct: "extra" }[GEN.sec] || GEN.sec; GEN.sec = null; SEC_OPEN.add(k); setTimeout(() => { const e = document.querySelector('.acc[data-sec="' + k + '"]'); if (e) e.scrollIntoView({ block: "start", behavior: "smooth" }); }, 60); }
  return html;
}
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (d.classList && d.classList.contains("acc")) { if (d.open) SEC_OPEN.add(d.dataset.sec); else SEC_OPEN.delete(d.dataset.sec); }
  if (d.dataset && d.dataset.more === "bible") GEN.bibleOpen = d.open;
}, true);

// ---------- 03 고르기 ----------
function tabPick() {
  const g = G();
  const res = (g.items || []).reduce((n, it) => n + it.results.length, 0);
  const a = (g.items || []).reduce((n, it) => n + it.results.filter(isA).length, 0);
  const sub = GEN.pickSub === "acuts" ? "acuts" : "cands";
  const seg = '<div class="seg"><button class="' + (sub === "cands" ? "on" : "") + '" data-act="pickSub" data-s="cands">후보 <em>' + res + "</em></button>" +
    '<button class="' + (sub === "acuts" ? "on" : "") + '" data-act="pickSub" data-s="acuts">채택 컷 <em>' + a + "</em></button>" +
    '<span class="muted seghint">' + (sub === "cands" ? "좋음 = 다음 생성 참고 · 하트 = 채택 컷에 모으기 · 🗑 = 휴지통" : "채택한 컷과 고른 과정이에요. 원본(하트·고화질)은 영상으로 넘어갈 때 받아 01_concept에 정리해요.") + "</span></div>";
  return seg + (sub === "acuts" ? tabAcuts() : tabCands());
}

Object.assign(ACT, {
  pickSub(d) { GEN.pickSub = d.s; render(); },
  goTaste() { S.view = "taste"; render(); },
  async tasteProject() {
    const on = !(G().useTaste !== false);
    S.gen = await call("taste:setProject", { id: S.cur.id, on });
    toast(on ? "이 프로젝트에 내 스타일을 반영합니다." : "이 프로젝트에는 내 스타일을 반영하지 않습니다.");
    render();
  },
});

// 새 화면의 위쪽 버튼
window.simpleActions = (tab) => {
  if (tab === "pick") return pageActions(GEN.pickSub === "acuts" ? "acuts" : "cands");
  return "";
};


// ---------- ③ 무대 디자인 ----------
// 무대 시안·렌더·사진(무대디자인 폴더)과 무대 3D의 LED 크기가 컷 기획·스타일 가이드에 함께 들어간다.
async function stageLoad(force) {
  if (!S.cur) return;
  if (!force && GEN.stage && GEN.stage.pid === S.cur.id) return;
  if (GEN.stageLoading) return;
  GEN.stageLoading = true;
  try { GEN.stage = Object.assign(await call("stage:info", { id: S.cur.id }), { pid: S.cur.id }); } catch { GEN.stage = { pid: S.cur.id, images: [], led: null }; }
  GEN.stageLoading = false;
  if (S.view === "project" && S.tab === "setup") render();
}
function stageBody() {
  const st = GEN.stage && GEN.stage.pid === S.cur.id ? GEN.stage : null;
  if (!st) { stageLoad(); return '<p class="muted">불러오는 중…</p>'; }
  const t = (r) => '<div class="t"><img src="' + esc(r.url) + '" alt="">' + (r.group === "무대디자인" ? '<button data-act="stageRemove" data-path="' + esc(r.path) + '" title="삭제">×</button>' : '<span class="cap">무대 3D</span>') + "</div>";
  const led = st.led ? '<div class="stinfo"><b>무대 3D에서 읽은 LED</b> 가로 ' + st.led.w + "m × 높이 " + st.led.h + "m · 비율 약 " + st.led.ratio + ":1 · 바닥에서 " + st.led.bottom + "m</div>"
    : '<div class="stinfo muted">무대 3D에서 도면을 세우면 LED 크기·비율도 자동으로 반영돼요. ' + btn("무대 3D 열기", "tab", { cls: "small ghost", data: { tab: "stage3d", nk: "stage3d" } }) + "</div>";
  return '<p class="muted">우리는 무대에 걸리는 영상을 만들어요. 무대 시안·렌더·현장 사진을 넣으면 스타일 가이드과 컷 기획이 무대의 색·재질·구조와 LED 비율에 맞춰 나와요.</p>' +
    '<div class="drop" data-drop="stageDesign"><div class="row spread"><span class="hint">무대 디자인 이미지를 끌어다 놓거나 복사해서 붙여넣기(' + PASTE_KEY + ")</span>" + btn("파일 선택", "stagePick", { cls: "small" }) + "</div>" +
    '<div class="thumbs">' + st.images.map(t).join("") + "</div></div>" + led;
}
// 룩 개발 맨 아래: 정한 내용으로 바로 다음 단계
function setupGoBar() {
  const st = secStatus(), ok = (k) => st[k][1] === "ok";
  const ready = ok("info") || ok("refs");
  const g = G(), b = (g && g.bible) || {}, items = (g && g.items) || [];
  const what = [b.locked ? "고정된 스타일로" : b.promptCore ? "스타일을 고정하고" : "스타일 가이드을 만들어 고정하고", items.length ? "컷 " + items.length + "개를" : "컷을 만든 뒤", "생성 준비까지 (생성은 승인 후)"].join(" ");
  const chk = ["info", "refs", "style"].map((k) => '<span class="sgk ' + (ok(k) ? "ok" : "") + '">' + (ok(k) ? "✓ " : "· ") + { info: "기본 정보", refs: "참고 이미지", style: "스타일" }[k] + "</span>").join("");
  return '<div class="setupgo"><div class="grow"><div class="sgt">이 방향으로 작업 시작</div><div class="sgd">' + esc(what) + '</div><div class="sgks">' + chk + "</div></div>" +
    (items.length ? '<label class="sgn">컷 <b>' + items.length + "개</b> 있음</label>" : '<label class="sgn">컷 수 <input id="sgCount" type="text" inputmode="numeric" maxlength="2" value="6" placeholder="6" title="1~12 사이 숫자를 입력하세요"></label>') +
    '<button class="btn primary big" data-act="setupGo"' + (ready ? "" : ' title="작업 정보나 참고 이미지를 먼저 넣어 주세요"') + ">" + ico("arrow") + "다음 단계로</button></div>";
}
Object.assign(ACT, {
  setupChat() { const CH = window.CH; if (CH) { CH.open = true; CH.target = S.cur ? S.cur.id : "auto"; if (window.wchatPaint) wchatPaint(); } setTimeout(() => { const t = document.getElementById("wcText"); if (t) { t.focus(); t.placeholder = "예) 첨부한 기획서대로 30초 세로 영상, 따뜻한 손그림 느낌으로 만들어줘"; } }, 80); },
  async stagePick() { const files = await pickUpload(IMAGE_TYPES, true); if (!files.length) return; GEN.stage = Object.assign(await call("stage:add", { id: S.cur.id, files }), { pid: S.cur.id }); render(); },
  async stageRemove(d) { await call("file:remove", { target: d.path }); await stageLoad(true); render(); },
  async setupGo() {
    const st = secStatus();
    if (st.info[1] !== "ok" && st.refs[1] !== "ok") { SEC_OPEN.add("info"); render(); return toast("작업 정보나 참고 이미지를 먼저 넣어 주세요.", true); }
    const n = $("#sgCount") ? Math.max(1, Math.min(12, parseInt(String($("#sgCount").value).replace(/[^0-9]/g, ""), 10) || 6)) : 0;
    try { await saveGen(); } catch {}
    try { if (window.HM) HM.orders = await call("ad:start", { id: S.cur.id, count: n }); else await call("ad:start", { id: S.cur.id, count: n }); }
    catch (e) { return toast(e.message || String(e), true); }
    S.tab = "scenes"; S.navKey = "image"; render(); main.scrollTop = 0;
    toast("시작했어요. 스타일 → 컷까지 팀이 이어서 하고, 생성 전에 승인을 받을게요. 진행 상황은 홈의 팀 보고에 올라와요.");
  },
});
// 컷 수: 숫자만 입력 (1~12)
document.addEventListener("input", (e) => { if (e.target && e.target.id === "sgCount") { const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 2); if (v !== e.target.value) e.target.value = v; } });
