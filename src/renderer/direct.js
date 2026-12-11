/* 디렉팅 · 컷 피드백 · 생성할 Flow 창 지정 */
/* global S, G, GEN, ACT, ICON, $, esc, ico, btn, pill, call, busy, toast, render, dialogBox, closeDialog, saveGen */

Object.assign(ICON, {
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  msg: '<path d="M4 5h16v11H9l-5 4z"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
});

const DIR_UI = { busy: false };
const dirOf = () => (G().direction && G().direction.notes) || [];
const BIBLE_LABEL = { summary: "요약", texture: "질감", composition: "구도", lighting: "조명", mood: "분위기", must: "반드시", avoid: "피할 것", promptCore: "공통 스타일 문구(영어)" };

// ---------- 디렉팅 페이지 ----------
function tabDirect() {
  const notes = dirOf();
  const on = notes.filter((n) => n.active);
  const compose = '<div class="card dircompose">' +
    '<div class="dh">새 디렉션 <em>프로젝트 전체의 방향을 바꿀 때 — 말로 적으면 됩니다</em></div>' +
    '<textarea id="dirText" rows="3" placeholder="예) 전체적으로 더 어둡고 차갑게. 인물은 실루엣으로만, 꽃 모티프는 빼고 천 질감 위주로. 2막부터는 붉은색을 포인트로."></textarea>' +
    '<div class="row spread"><span class="muted">켜진 디렉션은 이후 기획 담당이 쓰는 모든 프롬프트·변주·다듬기에 가장 먼저 반영됩니다.</span>' +
    '<div class="row">' + btn("기록만 하기", "dirAdd", {}) + btn("기록하고 반영안 만들기", "dirAdd", { cls: "primary", ic: "wand", data: { propose: "1" } }) + "</div></div></div>";
  const list = notes.length ? notes.map((n) =>
    '<div class="card dirnote' + (n.active ? "" : " off") + '">' +
    '<div class="row spread"><label class="chk"><input type="checkbox" data-act="dirToggle" data-id="' + n.id + '"' + (n.active ? " checked" : "") + "> <b>" + (n.active ? "적용 중" : "꺼짐") + "</b></label>" +
    '<span class="muted">' + esc(n.at || "") + "</span></div>" +
    '<div class="dirtext">' + esc(n.text) + "</div>" +
    (n.applied && n.applied.length ? '<div class="muted">반영 기록 · ' + n.applied.map((a) => esc(a.at) + " 바이블 " + a.bible + "항목 · 컷 " + a.scenes + "개").join(" / ") + "</div>" : '<div class="muted">아직 바이블·컷에 반영하지 않았습니다. (앞으로의 기획에는 반영됩니다)</div>') +
    '<div class="row end">' + btn("반영안 만들기", "dirPropose", { cls: "small accent", ic: "wand", data: { id: n.id } }) + btn("삭제", "dirDel", { cls: "small ghost danger", ic: "trash", data: { id: n.id } }) + "</div></div>").join("")
    : '<div class="card muted">아직 디렉션이 없습니다. 진행 중에 방향을 바꾸고 싶을 때 위에 적어 주세요.</div>';
  const summary = '<div class="card dirsum"><div class="dh">지금 이 프로젝트가 따르는 방향</div>' +
    (on.length ? "<ol>" + on.map((n) => "<li>" + esc(n.text) + "</li>").join("") + "</ol>" : '<p class="muted">켜진 디렉션이 없습니다. 브리프와 스타일 가이드만 따릅니다.</p>') +
    '<div class="row">' + btn("스타일 가이드 보기", "tab", { cls: "small ghost", data: { tab: "bible" } }) + btn("컷 보기", "tab", { cls: "small ghost", data: { tab: "scenes" } }) + "</div></div>";
  return '<div class="split dirsplit"><div>' + compose + '<div class="sect"><h2>디렉션 기록</h2>' + list + "</div></div>" + summary + "</div>";
}

function dirProposalDialog(noteId, prop) {
  const bRows = prop.bible.map((c, i) => '<label class="prow"><input type="checkbox" class="dpB" data-i="' + i + '" checked><div class="grow"><b>' + esc(BIBLE_LABEL[c.key] || c.key) + "</b>" +
    '<div class="before">' + esc(c.before || "(비어 있음)") + '</div><div class="after">' + esc(c.after) + "</div></div></label>").join("");
  const sRows = prop.scenes.map((x, i) => '<div class="prow"><input type="checkbox" class="dpS" data-i="' + i + '" checked><div class="grow"><b>' + esc(x.title) + "</b>" + (x.why ? ' <span class="muted">' + esc(x.why) + "</span>" : "") +
    '<div class="before mono">' + esc(x.before) + '</div><textarea class="mono dpP" data-i="' + i + '" rows="2">' + esc(x.prompt) + "</textarea></div></div>").join("");
  const m = dialogBox("<h2>디렉션 반영안</h2>" + (prop.summary ? '<div class="note">' + ico("compass") + "<div>" + esc(prop.summary) + "</div></div>" : "") +
    '<div class="dh">스타일 가이드 ' + prop.bible.length + "항목</div>" + (bRows || '<p class="muted">바이블은 바꿀 것이 없습니다.</p>') +
    '<div class="dh">컷 프롬프트 ' + prop.scenes.length + "개</div>" + (sRows || '<p class="muted">바뀌는 컷이 없습니다.</p>') +
    '<p class="muted">체크한 것만 적용됩니다. 이전 프롬프트는 컷의 "이전 라운드"에 남습니다. 생성은 따로 승인한 뒤에만 합니다.</p>' +
    '<div class="row end"><button class="btn" id="dpNo">닫기</button><button class="btn" id="dpYes">선택한 것 적용</button><button class="btn primary" id="dpRun">' + ico("play") + "적용하고 다시 생성</button></div>", "wide");
  const collect = () => ({
    bible: Array.from(m.querySelectorAll(".dpB:checked")).map((e) => prop.bible[e.dataset.i]),
    scenes: Array.from(m.querySelectorAll(".dpS:checked")).map((e) => ({ id: prop.scenes[e.dataset.i].id, prompt: m.querySelector('.dpP[data-i="' + e.dataset.i + '"]').value, why: prop.scenes[e.dataset.i].why })),
  });
  const apply = async (andRun) => {
    const c = collect();
    if (!c.bible.length && !c.scenes.length) return toast("적용할 항목을 체크하세요.", true);
    closeDialog();
    S.gen = await call("dir:apply", { id: S.cur.id, noteId, bible: c.bible, scenes: c.scenes });
    toast("반영했습니다 — 스타일 가이드 " + c.bible.length + "항목, 컷 " + c.scenes.length + "개");
    if (andRun && c.scenes.length) { GEN.sel = new Set(c.scenes.map((x) => x.id)); S.tab = "scenes"; render(); return ACT.genRun(); }
    render();
  };
  $("#dpNo", m).onclick = closeDialog;
  $("#dpYes", m).onclick = () => apply(false);
  $("#dpRun", m).onclick = () => apply(true);
}

// ---------- 컷 피드백 (컷 상세 안) ----------
function sceneFeedback(it) {
  if (!GEN.fbPick || GEN.fbPick.item !== it.id) GEN.fbPick = { item: it.id, ids: new Set(it.results.slice(-1).map((r) => r.mediaId)) };
  const rs = it.results.slice(-8).reverse();
  const thumbs = rs.length ? '<div class="fbthumbs">' + rs.map((r) => '<button class="fbt' + (GEN.fbPick.ids.has(r.mediaId) ? " on" : "") + '" data-act="fbPick" data-media="' + esc(r.mediaId) + '" title="피드백 대상으로 고르기">' +
    (r.url ? '<img src="' + esc(r.url) + '" alt="">' : "") + '<i>R' + (r.round || 1) + "</i></button>").join("") + "</div>" : '<p class="muted">아직 결과가 없습니다. 프롬프트에 대한 피드백만 적어도 됩니다.</p>';
  const hist = (it.feedback || []).slice(-5).reverse().map((f) => '<div class="fbh"><b>R' + f.round + "</b> " + esc(f.text) + (f.change ? '<span class="muted"> → ' + esc(f.change) + "</span>" : "") + "</div>").join("");
  return '<div class="dsec fbsec"><div class="dh">' + ico("msg") + "피드백하고 다시 만들기 <em>고른 이미지를 기획 담당이 직접 보고 고칩니다</em></div>" + thumbs +
    '<textarea id="fbText" rows="3" placeholder="예) 2번이 좋은데 너무 밝아요. 배경을 더 비우고, 천이 위에서 떨어지는 느낌으로. 붉은색은 줄여 주세요."></textarea>' +
    '<div class="row end">' + btn("피드백 반영안 만들기", "fbPropose", { cls: "accent", ic: "wand", data: { id: it.id } }) + "</div>" +
    (hist ? '<details class="hist" open><summary>지난 피드백 ' + (it.feedback || []).length + "개</summary>" + hist + "</details>" : "") + "</div>";
}

function fbDialog(it, feedback, prop) {
  const flowRefs = prop.mediaIds.filter((m) => !String(m).startsWith("gpt-"));
  const m = dialogBox("<h2>피드백 반영안 · " + esc(it.title) + "</h2>" +
    '<div class="note">' + ico("msg") + "<div><b>내 피드백</b> " + esc(feedback) + "</div></div>" +
    (prop.read ? '<p class="muted">지금 상태 — ' + esc(prop.read) + "</p>" : "") +
    (prop.change ? "<p><b>바꾸는 점</b> " + esc(prop.change) + "</p>" : "") +
    '<label class="f"><span>지금 프롬프트</span><div class="before mono">' + esc(it.prompt) + "</div></label>" +
    '<label class="f"><span>새 프롬프트 (고쳐도 됩니다)</span><textarea id="fbP" class="mono" rows="3">' + esc(prop.prompt) + "</textarea></label>" +
    (flowRefs.length ? '<label class="chk"><input type="checkbox" id="fbRef" checked> 고른 이미지 ' + flowRefs.length + "장을 다음 생성에 레퍼런스로 붙이기 (원본은 그대로 두고 새로 생성)</label>" : "") +
    '<div class="row end"><button class="btn" id="fbNo">취소</button><button class="btn" id="fbYes">프롬프트 적용</button><button class="btn primary" id="fbRun">' + ico("play") + "적용하고 다시 생성</button></div>", "wide");
  const apply = async (andRun) => {
    const prompt = $("#fbP", m).value.trim();
    if (!prompt) return toast("프롬프트가 비어 있습니다.", true);
    const refIds = $("#fbRef", m) && $("#fbRef", m).checked ? flowRefs : [];
    closeDialog();
    S.gen = await call("fb:apply", { id: S.cur.id, itemId: it.id, feedback, prompt, change: prop.change, refIds });
    GEN.fbPick = null;
    toast("피드백을 반영했습니다.");
    if (andRun) { GEN.sel = new Set([it.id]); render(); return ACT.genRun(); }
    render();
  };
  $("#fbNo", m).onclick = closeDialog;
  $("#fbYes", m).onclick = () => apply(false);
  $("#fbRun", m).onclick = () => apply(true);
}

// ---------- 생성할 Flow 창 지정 ----------
let pickTimer = null;
function stopPickPoll() { if (pickTimer) { clearInterval(pickTimer); pickTimer = null; } }
function tabRows(tabs) {
  return tabs.length ? tabs.map((t) => '<div class="tabrow' + (t.pinned ? " on" : "") + '"><div class="grow"><b>' + esc(t.title) + "</b>" + (t.pinned ? pill("생성 위치", "pink") : t.project ? pill("Flow 프로젝트", "ok") : t.flow ? pill("Flow") : "") +
    '<div class="muted mono">' + esc(t.url.replace(/^https?:\/\//, "").slice(0, 90)) + "</div></div>" +
    '<button class="btn small' + (t.project ? " primary" : "") + '" data-pin="' + esc(t.targetId) + '">이 탭으로 지정</button></div>').join("") : '<p class="muted">열린 탭이 없습니다.</p>';
}
async function pinTab(targetId) {
  stopPickPoll();
  call("flow:disarm").catch(() => {});
  let info;
  try { info = await call("flow:pin", { id: S.cur ? S.cur.id : null, targetId }); }
  catch (e) { return toast("이 탭으로 지정하지 못했어요: " + (e.message || e), true); }
  closeDialog();
  if (info.pending) { toast("지금 생성 중이라, 진행 중인 장면이 끝나면 이 탭으로 바꿔요."); GEN.flow = await call("flow:status").catch(() => GEN.flow); return render(); }
  if (info.project) { if (S.cur) G().flowUrl = info.url; toast("이 탭에서 생성합니다: " + (info.title || "Flow 프로젝트")); }
  else toast("지정했습니다. 그 탭에서 사용할 Flow 프로젝트를 열어 주세요 — 열린 프로젝트에서 생성합니다.", true);
  GEN.flow = await call("flow:status").catch(() => GEN.flow);
  render();
}

Object.assign(ACT, {
  // 디렉팅
  async dirAdd(d) {
    const text = ($("#dirText") || {}).value || "";
    if (!text.trim()) return toast("디렉션 내용을 적어 주세요.", true);
    const r = await call("dir:add", { id: S.cur.id, text });
    S.gen = r.view; render();
    if (d.propose) return ACT.dirPropose({ id: r.note.id });
    toast("디렉션을 기록했습니다. 앞으로의 기획에 반영됩니다.");
  },
  async dirToggle(d) { const n = dirOf().find((x) => x.id === d.id); S.gen = await call("dir:toggle", { id: S.cur.id, noteId: d.id, on: !(n && n.active) }); render(); },
  async dirDel(d) { if (!confirm("이 디렉션을 삭제할까요? (이미 바뀐 프롬프트는 그대로 남습니다)")) return; S.gen = await call("dir:del", { id: S.cur.id, noteId: d.id }); render(); },
  async dirPropose(d) {
    await saveGen();
    const prop = await busy("기획 담당이 디렉션을 바이블·컷에 어떻게 반영할지 정리하는 중입니다. 보통 30초~2분.", () => call("dir:propose", { id: S.cur.id, noteId: d.id }));
    dirProposalDialog(d.id, prop);
  },

  // 컷 피드백
  fbPick(d) {
    const s = GEN.fbPick && GEN.fbPick.ids;
    if (!s) return;
    if (s.has(d.media)) s.delete(d.media); else s.add(d.media);
    document.querySelectorAll('.fbt[data-media="' + d.media + '"]').forEach((b) => b.classList.toggle("on", s.has(d.media)));
  },
  async fbPropose(d) {
    const feedback = ($("#fbText") || {}).value || "";
    if (!feedback.trim()) return toast("피드백을 적어 주세요.", true);
    await saveGen();
    const it = G().items.find((x) => x.id === d.id);
    const mediaIds = Array.from((GEN.fbPick && GEN.fbPick.item === it.id && GEN.fbPick.ids) || []);
    const prop = await busy("기획 담당이 고른 이미지를 보고 피드백을 반영하는 중입니다. 보통 30초~2분.", () => call("fb:propose", { id: S.cur.id, itemId: it.id, feedback, mediaIds }));
    fbDialog(it, feedback, prop);
  },
  genFeedbackFrom(d) { // 후보 확대 화면 → 이 이미지로 피드백
    closeDialog();
    GEN.cur = d.item; S.tab = "scenes";
    GEN.fbPick = { item: d.item, ids: new Set([d.media]) };
    render();
    setTimeout(() => { const t = $("#fbText"); if (t) { t.scrollIntoView({ block: "center" }); t.focus(); } }, 50);
  },

  // 생성할 Flow 창 지정
  async genFlowPick() {
    const r = await busy("Flow 창의 탭을 확인하는 중입니다.", () => call("flow:arm"));
    const m = dialogBox("<h2>생성할 Flow 창 지정</h2>" +
      '<div class="note">' + ico("target") + "<div><b>방법 1</b> — 하이퍼 플로우가 연 Flow 창으로 가서, 생성할 프로젝트를 열고 화면 위의 분홍색 <b>[하이퍼 플로우 · 이 창에서 생성하기]</b> 버튼을 누르세요. 누르면 자동으로 지정됩니다.<br><b>방법 2</b> — 아래 목록에서 탭을 골라 [이 탭으로 지정].</div></div>" +
      '<div id="tabList">' + tabRows(r.tabs) + "</div>" +
      '<p class="muted">평소 쓰는 크롬 창은 보안 때문에 프로그램이 조작할 수 없습니다. 생성은 하이퍼 플로우가 연 Flow 창(처음 한 번 구글 로그인)에서만 됩니다. 지정한 탭 왼쪽 아래에는 "● 하이퍼 플로우 생성 위치" 표시가 붙습니다.</p>' +
      '<div class="row end"><button class="btn" id="tpRe">' + ico("refresh") + '새로고침</button><button class="btn" id="tpNo">닫기</button></div>', "wide");
    const bind = () => m.querySelectorAll("[data-pin]").forEach((b) => (b.onclick = () => pinTab(b.dataset.pin)));
    bind();
    $("#tpRe", m).onclick = async () => { const r2 = await call("flow:arm"); $("#tabList", m).innerHTML = tabRows(r2.tabs); bind(); };
    $("#tpNo", m).onclick = () => { stopPickPoll(); call("flow:disarm").catch(() => {}); closeDialog(); };
    stopPickPoll();
    pickTimer = setInterval(async () => {
      if ($("#modal").classList.contains("hidden")) { stopPickPoll(); call("flow:disarm").catch(() => {}); return; }
      const p = await call("flow:picked").catch(() => null);
      if (p && p.targetId) pinTab(p.targetId);
    }, 1200);
  },
  async genFlowUnpin() { await call("flow:unpin"); GEN.flow = await call("flow:status").catch(() => GEN.flow); render(); toast("생성 위치 지정을 풀었습니다. 연결된 Flow 프로젝트 주소로 생성합니다."); },

  // ---------- 후보 삭제 (휴지통) ----------
  async genTrash(d) {
    const it = G().items.find((x) => x.id === d.item);
    const r = it && it.results.find((x) => x.mediaId === d.media);
    if (!r) return;
    if (r.aFile && !confirm("채택 컷으로 확정한 이미지입니다. 후보에서 지울까요?\n(01_concept에 받은 채택 파일은 그대로 남습니다)")) return;
    await doTrash([{ itemId: it.id, mediaId: r.mediaId }]);
  },
  genSelMode() { GEN.candSel = GEN.candSel ? null : new Set(); render(); },
  genCandPick(d) { if (!GEN.candSel) return; if (GEN.candSel.has(d.k)) GEN.candSel.delete(d.k); else GEN.candSel.add(d.k); render(); },
  async genTrashSel() {
    const picks = Array.from(GEN.candSel || []).map((k) => { const [itemId, mediaId] = k.split("|"); return { itemId, mediaId }; });
    if (!picks.length) return toast("지울 이미지를 선택하세요.", true);
    const acut = picks.filter((p) => { const it = G().items.find((x) => x.id === p.itemId); const r = it && it.results.find((x) => x.mediaId === p.mediaId); return r && r.aFile; }).length;
    if (!confirm(picks.length + "장을 휴지통으로 옮길까요?" + (acut ? "\n채택 컷 " + acut + "장 포함 (01_concept의 채택 파일은 그대로 남습니다)" : "") + "\n휴지통에서 되돌릴 수 있습니다.")) return;
    await doTrash(picks);
    GEN.candSel = null; render();
  },
  async genTrashRest(d) {
    const it = G().items.find((x) => x.id === d.id);
    const picks = it.results.filter((r) => !r.liked && !r.aFile).map((r) => ({ itemId: it.id, mediaId: r.mediaId }));
    if (!picks.length) return;
    if (!confirm("'" + it.title + "'에서 좋음·채택 컷이 아닌 " + picks.length + "장을 휴지통으로 옮길까요?\n휴지통에서 되돌릴 수 있습니다.")) return;
    await doTrash(picks);
  },
  async genTrashOpen() {
    const list = await call("gen:trashList", { id: S.cur.id });
    const grid = list.length ? '<div class="trgrid">' + list.map((e) => '<div class="tr"><div class="trimg">' + (e.url ? '<img src="' + esc(e.url) + '" alt="">' : "") + "</div>" +
      '<div class="trm"><b>' + esc(e.itemTitle || "") + '</b> <span class="muted">R' + (e.round || 1) + (e.acut ? " · 채택 컷" : "") + "</span><div class=\"muted\">" + esc(e.deletedAt || "") + "</div></div>" +
      '<button class="btn small" data-restore="' + esc(e.key) + '">' + ico("refresh") + "되돌리기</button></div>").join("") + "</div>"
      : '<p class="muted">휴지통이 비어 있습니다.</p>';
    const m = dialogBox("<h2>휴지통 " + list.length + "장</h2><p class=\"sub\">삭제한 후보는 프로젝트의 04_generate/_trash에 보관됩니다. Flow 프로젝트에 있는 원본은 지우지 않습니다.</p>" + grid +
      '<div class="row spread">' + (list.length ? '<button class="btn ghost danger" id="trEmpty">' + ico("trash") + "휴지통 비우기 (완전 삭제)</button>" : "<span></span>") +
      '<div class="row"><button class="btn" id="trNo">닫기</button>' + (list.length ? '<button class="btn primary" id="trAll">모두 되돌리기</button>' : "") + "</div></div>", "wide");
    m.querySelectorAll("[data-restore]").forEach((b) => (b.onclick = async () => { S.gen = await call("gen:restore", { id: S.cur.id, keys: [b.dataset.restore] }); toast("되돌렸습니다."); render(); ACT.genTrashOpen(); }));
    $("#trNo", m).onclick = closeDialog;
    if ($("#trAll", m)) $("#trAll", m).onclick = async () => { S.gen = await call("gen:restore", { id: S.cur.id, keys: [] }); closeDialog(); toast("모두 되돌렸습니다."); render(); };
    if ($("#trEmpty", m)) $("#trEmpty", m).onclick = async () => {
      if (!confirm("휴지통의 " + list.length + "장을 완전히 삭제할까요? 되돌릴 수 없습니다.")) return;
      S.gen = await call("gen:trashEmpty", { id: S.cur.id }); closeDialog(); toast("휴지통을 비웠습니다."); render();
    };
  },
});

async function doTrash(picks) {
  S.gen = await call("gen:trash", { id: S.cur.id, picks });
  if (GEN.fbPick) picks.forEach((p) => GEN.fbPick.ids.delete(p.mediaId));
  toast(picks.length + "장을 휴지통으로 옮겼습니다. 후보 화면 위 [휴지통]에서 되돌릴 수 있습니다.");
  render();
}
