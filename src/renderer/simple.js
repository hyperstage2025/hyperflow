/* 쉬운 화면 — 5단계 메뉴, ① 방향 잡기(공연 정보·레퍼런스·스타일·대본·방향 바꾸기 한 화면), ④ 고르기(후보+A컷) */
/* global S, G, GEN, ACT, $, esc, ico, btn, pill, call, toast, render, field, toolSelect, tabPlan, tabBible, tabDirect, tabCands, tabAcuts, pageActions, PASTE_KEY, listText */

// 예전 메뉴 이름 → 새 화면 (다른 화면의 버튼들이 예전 이름으로 이동해도 맞게 간다)
const TAB_ALIAS = { brief: ["setup", "info"], bible: ["setup", "style"], plan: ["setup", "script"], direct: ["setup", "direct"], cands: ["pick", "cands"], acuts: ["pick", "acuts"] };
function normTab() {
  const a = TAB_ALIAS[S.tab];
  if (!a) return;
  S.tab = a[0];
  if (a[0] === "setup") GEN.sec = a[1]; else GEN.pickSub = a[1];
}
window.normTab = normTab;

// ---------- ① 방향 잡기 ----------
const SEC_OPEN = new Set();
function secStatus() {
  const p = S.cur.project, b = (G() && G().bible) || {};
  const refs = (S.cur.refs || []).length + (S.cur.artworks || []).length;
  const dirs = ((G() && G().direction && G().direction.notes) || []).filter((n) => n.active).length;
  return {
    info: p.intent || p.genre ? ["완료", "ok"] : ["먼저 해 주세요", "warn"],
    refs: refs ? [refs + "장", "ok"] : ["넣어 주세요", "warn"],
    style: b.locked ? ["고정됨", "ok"] : b.summary ? ["확인 후 고정", "warn"] : ["아직", ""],
    script: (S.cur.materials || []).length ? [(S.cur.materials || []).length + "개", "ok"] : ["선택", ""],
    direct: dirs ? ["적용 중 " + dirs, "ok"] : ["필요할 때", ""],
  };
}
function acc(key, n, title, why, body) {
  const st = secStatus()[key];
  if (GEN.sec === key) { SEC_OPEN.add(key); }
  const open = SEC_OPEN.has(key);
  return '<details class="acc" data-sec="' + key + '"' + (open ? " open" : "") + '><summary><span class="an">' + n + '</span><span class="at"><b>' + title + "</b><em>" + why + "</em></span>" + pill(st[0], st[1]) + ico("down") + "</summary>" +
    '<div class="ab">' + body + "</div></details>";
}
function infoBody() {
  const p = S.cur.project;
  const genres = '<select data-bind="project.genre"><option value="">선택 안 함</option>' + S.presets.genres.map((g) => "<option" + (p.genre === g.name ? " selected" : "") + ">" + esc(g.name) + "</option>").join("") + "</select>";
  const ratios = ["16:9", "21:9", "9:16", "1:1", "4:3"].map((r) => "<option" + (p.ratio === r ? " selected" : "") + ">" + r + "</option>").join("");
  const styles = S.presets.styles.map((s) => '<button class="chip' + ((p.styles || []).includes(s.name) ? " on" : "") + '" data-act="toggleStyle" data-name="' + esc(s.name) + '">' + esc(s.name) + "</button>").join("");
  return '<div class="cols">' + field("프로젝트 이름", "project.name") + '<label class="f"><span>장르</span>' + genres + '</label><label class="f"><span>화면 비율</span><select data-bind="project.ratio">' + ratios + "</select></label></div>" +
    field("어떤 공연이고, 어떤 느낌이면 좋을지", "project.intent", "area", 'rows="3" placeholder="예) 오페라 카르멘 막별 무대 배경. 붉은 천과 하프톤 질감, 인물 얼굴은 나오지 않게."') +
    '<details class="more"><summary>더 자세히 (필수 요소·피할 것·스타일 프리셋·도구)</summary>' +
    '<div class="cols">' + field("꼭 들어갈 것", "project.must", "area") + field("피할 것", "project.avoid", "area") + "</div>" +
    '<label class="f"><span>스타일 프리셋</span><div class="chips">' + (styles || '<span class="muted">프리셋 메뉴에서 추가할 수 있어요.</span>') + "</div></label>" +
    '<div class="cols">' + field("길이 (초)", "project.seconds", "number", 'min="1"') + field("용도", "project.purpose") +
    '<label class="f"><span>이미지 도구</span>' + toolSelect("project.imageTool", "image") + "</label></div></details>";
}
function refsBody() {
  const t = (r) => '<div class="t"><img src="' + esc(r.url) + '" alt=""><button data-act="removeFile" data-path="' + esc(r.path) + '" title="삭제">×</button></div>';
  return '<div class="refcols"><div><div class="ch">우리 아트워크 <em>가장 먼저 참고</em></div>' +
    '<div class="drop art" data-drop="artworks"><div class="row spread"><span class="hint">팀이 만든 아트워크를 끌어다 놓거나 복사해서 붙여넣기(' + PASTE_KEY + ")</span>" + btn("파일 선택", "pickArtworks", { cls: "small" }) + "</div>" +
    '<div class="thumbs">' + S.cur.artworks.map(t).join("") + "</div></div></div>" +
    '<div><div class="ch">참고 이미지 <em>분위기·색·질감</em></div>' +
    '<div class="drop" data-drop="projectRefs"><div class="row spread"><span class="hint">참고 이미지를 끌어다 놓거나 복사해서 붙여넣기(' + PASTE_KEY + ")</span>" + btn("파일 선택", "pickProjectRefs", { cls: "small" }) + "</div>" +
    '<div class="thumbs">' + S.cur.refs.map(t).join("") + "</div></div></div></div>";
}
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
  if (!SEC_OPEN.size) { const st = secStatus(); const first = ["info", "refs", "style"].find((k) => st[k][1] !== "ok"); SEC_OPEN.add(first || "style"); }
  const html = '<div class="accs">' +
    acc("info", 1, "공연 정보", "무슨 공연인지, 어떤 느낌을 원하는지", infoBody()) +
    acc("refs", 2, "참고 이미지", "아트워크와 레퍼런스 — 복사해서 붙여넣어도 돼요", refsBody()) +
    acc("style", 3, "스타일 정하기", "레퍼런스를 보고 색·질감·구도 규칙을 만들고 고정하면 모든 장면이 같은 톤", styleBody()) +
    acc("script", "+", "대본·자료로 장면 만들기", "선택 · 대본·큐시트를 넣으면 만들 것 목록을 정리", tabPlan()) +
    acc("direct", "+", "진행 중 방향 바꾸기", "선택 · \"더 차갑게\"처럼 적으면 바이블·장면 수정안", tabDirect()) + "</div>";
  if (GEN.sec) { const k = GEN.sec; GEN.sec = null; setTimeout(() => { const e = document.querySelector('.acc[data-sec="' + k + '"]'); if (e) e.scrollIntoView({ block: "start", behavior: "smooth" }); }, 60); }
  return html;
}
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (d.classList && d.classList.contains("acc")) { if (d.open) SEC_OPEN.add(d.dataset.sec); else SEC_OPEN.delete(d.dataset.sec); }
  if (d.dataset && d.dataset.more === "bible") GEN.bibleOpen = d.open;
}, true);

// ---------- ④ 고르기 ----------
function tabPick() {
  const g = G();
  const res = (g.items || []).reduce((n, it) => n + it.results.length, 0);
  const a = (g.items || []).reduce((n, it) => n + it.results.filter((r) => r.aFile).length, 0);
  const sub = GEN.pickSub === "acuts" ? "acuts" : "cands";
  const seg = '<div class="seg"><button class="' + (sub === "cands" ? "on" : "") + '" data-act="pickSub" data-s="cands">후보 <em>' + res + "</em></button>" +
    '<button class="' + (sub === "acuts" ? "on" : "") + '" data-act="pickSub" data-s="acuts">A컷 <em>' + a + "</em></button>" +
    '<span class="muted seghint">' + (sub === "cands" ? "좋음 = 다음 생성 참고 · A컷 = 최종 확정(2K 저장) · 🗑 = 휴지통" : "확정한 컷은 01_시안 폴더에 저장돼 있어요.") + "</span></div>";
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
