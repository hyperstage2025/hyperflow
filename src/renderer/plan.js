// ---------- ① 자료·제작 리스트 ----------
const PLAN_CATS = ["오프닝", "곡·장면 배경(VJ)", "VCR·인서트 영상", "타이틀·자막", "출연자 소개·로워서드", "대기·인터미션 루프", "엔딩·크레딧", "로고·후원사", "무대 전환·브릿지", "기타"];
const PLAN_METHODS = ["모션그래픽(AE)", "AI 생성 영상", "실사 편집", "아트워크 활용", "실시간·송출 소스", "기타"];
const PLAN_PRIOS = ["높음", "보통", "낮음"];
const PLAN_STATUS = ["대기", "진행 중", "검토", "완료"];
const MATERIAL_TYPES = ".pdf,.docx,.xlsx,.pptx,.hwpx,.hwp,.txt,.md,.csv,.png,.jpg,.jpeg,.webp";
const OVERVIEW = [["title", "공연명"], ["date", "일시"], ["venue", "장소"], ["runtime", "러닝타임"], ["screens", "스크린·LED 구성"], ["resolution", "해상도"], ["performers", "출연"]];
const openItems = new Set(); // production items left expanded across re-renders

const savePlan = () => call("plan:save", { id: S.cur.id, plan: S.cur.plan });

// a select bound to the plan; keeps an unknown value the writer returned so nothing is lost
function planSelect(path, options) {
  const cur = getPath(S.cur, path) || "";
  const opts = options.includes(cur) || !cur ? options : [cur].concat(options);
  return '<select data-bind="' + path + '" data-rerender="1">' + (cur ? "" : '<option value=""></option>') + opts.map((o) => "<option" + (o === cur ? " selected" : "") + ">" + esc(o) + "</option>").join("") + "</select>";
}

function tabPlan() {
  const pl = S.cur.plan;
  const mats = S.cur.materials.map((m) =>
    '<div class="mat' + (m.readable ? "" : " bad") + '"><span class="kind">' + esc(m.kind) + '</span><span class="nm" data-act="openPath" data-path="' + esc(m.path) + '" title="열기">' + esc(m.name) + "</span>" +
    (m.note ? '<span class="why">' + esc(m.note) + "</span>" : "") + '<button data-act="removeFile" data-path="' + esc(m.path) + '" title="삭제">×</button></div>').join("");
  const materials = '<div class="drop" data-drop="materials"><div class="row spread"><span class="hint">기획안, 큐시트, 대본, 무대 도면, 출연진 명단, 참고 이미지 등을 끌어다 놓거나 복사해서 붙여넣으세요(Ctrl+V · 맥 ⌘V). PDF·워드·엑셀·PPT·한글(HWPX)·텍스트·이미지를 읽습니다.</span><button class="btn small" data-act="pickMaterials">파일 선택</button></div>' +
    (mats ? '<div class="mats">' + mats + "</div>" : "") + "</div>" +
    field("자료에 없는 내용 메모 (전화로 들은 내용, 요청 사항 등)", "plan.memo", "area", 'rows="3"') +
    '<div class="row spread"><span class="muted">' + (pl.analyzedAt ? "마지막 분석: " + esc(pl.analyzedAt) + " · " + esc(pl.tool || "") : "작성 AI(설정의 글 작성 도구)가 자료를 읽습니다. 이미지·영상 생성은 하지 않습니다.") + "</span>" +
    '<button class="btn primary" data-act="analyzePlan">자료 분석해서 제작 리스트 만들기</button></div>' +
    (pl.skipped && pl.skipped.length ? '<div class="note">읽지 못한 자료: ' + pl.skipped.map(esc).join(", ") + "</div>" : "");

  const ov = pl.overview || {};
  const hasOverview = OVERVIEW.some((o) => ov[o[0]]) || ov.summary;
  const overview = hasOverview || pl.items.length
    ? "<h2>공연 개요</h2><div class=\"card\"><div class=\"cols\">" + OVERVIEW.map((o) => field(o[1], "plan.overview." + o[0])).join("") + "</div>" +
      field("공연·영상 콘셉트 요약", "plan.overview.summary", "area", 'rows="3"') +
      '<div class="row end"><button class="btn small" data-act="planToBrief">브리프에 반영</button></div></div>'
    : "";

  const qs = pl.questions || [];
  const questions = qs.length
    ? '<h2>확인 필요 사항</h2><div class="card"><ol class="qs">' + qs.map((q, i) => '<li><input data-bind="plan.questions.' + i + '" value="' + esc(q) + '"><button class="btn small ghost" data-act="delQuestion" data-i="' + i + '">삭제</button></li>').join("") + "</ol>" +
      '<div class="row end"><button class="btn small" data-act="addQuestion">질문 추가</button><button class="btn small" data-act="copyQuestions">질문 복사 (클라이언트에게 보내기용)</button></div></div>'
    : "";

  const items = pl.items || [];
  const count = (k, v) => items.filter((it) => it[k] === v).length;
  const head = '<div class="row spread"><h2>제작 리스트 <span class="muted">' + items.length + "개" +
    (items.length ? " · 완료 " + count("status", "완료") + " · 진행 중 " + count("status", "진행 중") + " · 우선순위 높음 " + count("priority", "높음") : "") + "</span></h2>" +
    '<div class="row"><button class="btn" data-act="addPlanItem">항목 추가</button>' + (items.length ? '<button class="btn" data-act="exportPlan">엑셀(CSV)로 저장</button>' : "") + "</div></div>";
  const list = items.map((it, i) => {
    const p = "plan.items." + i;
    return '<details class="pitem" data-item="' + it.id + '"' + (openItems.has(it.id) ? " open" : "") + "><summary>" +
      '<span class="no">' + (i + 1) + '</span><span class="nm">' + esc(it.name || "이름 없음") + "</span>" +
      '<span class="tag">' + esc(it.category || "구분 없음") + "</span>" + (it.duration ? '<span class="tag">' + esc(it.duration) + "</span>" : "") +
      '<span class="tag prio-' + esc(it.priority || "") + '">' + esc(it.priority || "-") + '</span><span class="tag st-' + esc((it.status || "대기").replace(/ /g, "")) + '">' + esc(it.status || "대기") + "</span>" +
      (it.section ? '<span class="tag on">스토리보드</span>' : "") + "</summary>" +
      '<div class="pbody"><div class="cols">' + field("제작물", p + ".name") + '<label class="f"><span>구분</span>' + planSelect(p + ".category", PLAN_CATS) + "</label>" +
      '<label class="f"><span>우선순위</span>' + planSelect(p + ".priority", PLAN_PRIOS) + '</label><label class="f"><span>상태</span>' + planSelect(p + ".status", PLAN_STATUS) + "</label></div>" +
      '<div class="cols">' + field("위치 (스크린)", p + ".screen") + field("규격", p + ".spec") + field("길이", p + ".duration") + field("큐 (언제)", p + ".cue") + "</div>" +
      field("제작 내용", p + ".content", "area", 'rows="3"') +
      '<div class="cols">' + field("필요 소스", p + ".sources") + '<label class="f"><span>제작 방식</span>' + planSelect(p + ".method", PLAN_METHODS) + "</label>" +
      field("담당", p + ".owner") + field("마감", p + ".due", "date") + "</div>" + field("메모", p + ".memo") +
      '<div class="row spread"><button class="btn small danger" data-act="delPlanItem" data-id="' + it.id + '">삭제</button>' +
      '<button class="btn small' + (it.section ? "" : " primary") + '" data-act="planToSection" data-id="' + it.id + '">' + (it.section ? "스토리보드 섹션 하나 더 만들기" : "이 항목으로 스토리보드 만들기") + "</button></div></div></details>";
  }).join("");
  const empty = '<div class="card muted">아직 제작 리스트가 없습니다. 위에 공연 자료를 넣고 "자료 분석해서 제작 리스트 만들기"를 누르면, 만들어야 할 영상·그래픽을 공연 순서대로 정리합니다. 직접 "항목 추가"로 써도 됩니다.</div>';

  return '<div class="card">' + materials + "</div>" + overview + questions + head + (items.length ? '<div class="pitems">' + list + "</div>" : empty);
}

// merge an analysis into the current list
function applyAnalysis(out, mode) {
  const pl = S.cur.plan;
  const fresh = out.items.map((it) => Object.assign({ id: newId(), status: "대기", owner: "", due: "", memo: "" }, it));
  if (mode === "replace") {
    pl.overview = out.overview; pl.questions = out.questions; pl.items = fresh;
  } else {
    pl.overview = pl.overview || {};
    for (const k of Object.keys(out.overview)) if (!pl.overview[k]) pl.overview[k] = out.overview[k];
    const seen = new Set(pl.questions || []);
    pl.questions = (pl.questions || []).concat(out.questions.filter((q) => !seen.has(q)));
    const names = new Set(pl.items.map((x) => x.name));
    pl.items = pl.items.concat(fresh.filter((x) => !names.has(x.name)));
  }
  pl.analyzedAt = new Date().toLocaleString("ko-KR");
  pl.tool = out.tool; pl.skipped = out.skipped;
}

function chooseMergeMode() {
  return new Promise((resolve) => {
    const m = dialogBox('<h3>기존 제작 리스트가 있습니다</h3><p class="muted">새 분석 결과를 어떻게 넣을까요? 바꾸기를 고르면 지금 리스트는 프로젝트 폴더에 "제작리스트_이전" 파일로 보관됩니다.</p>' +
      '<div class="row end"><button class="btn" id="mNo">취소</button><button class="btn" id="mAdd">새 항목만 추가</button><button class="btn primary" id="mRep">새 결과로 바꾸기</button></div>');
    $("#mNo", m).onclick = () => { closeDialog(); resolve(null); };
    $("#mAdd", m).onclick = () => { closeDialog(); resolve("add"); };
    $("#mRep", m).onclick = () => { closeDialog(); resolve("replace"); };
  });
}

Object.assign(ACT, {
  async pickMaterials() { const files = await pickUpload(MATERIAL_TYPES, true); if (files.length) { await call("materials:add", { id: S.cur.id, files }); await reloadProject(); } },
  openPath: (d) => call("shell:open", { target: d.path }),
  async analyzePlan() {
    await savePlan();
    let mode = "replace";
    if (S.cur.plan.items.length) { mode = await chooseMergeMode(); if (!mode) return; }
    const out = await busy("자료를 읽는 중입니다.", async () => {
      const entries = await call("plan:imageEntries", { id: S.cur.id });
      const look = entries.length ? await IMGT.forWriter(entries, 8) : null;
      return call("plan:analyze", { id: S.cur.id, look, memo: S.cur.plan.memo || "" });
    });
    if (mode === "replace" && S.cur.plan.items.length) await call("plan:backup", { id: S.cur.id, plan: S.cur.plan });
    applyAnalysis(out, mode);
    await savePlan();
    render();
    toast("제작물 " + out.items.length + "개를 정리했습니다." + (out.questions.length ? " 확인이 필요한 사항 " + out.questions.length + "개가 있습니다." : ""));
  },
  async planToBrief() {
    const p = S.cur.project, ov = S.cur.plan.overview || {}, done = [];
    if (!p.intent && ov.summary) { p.intent = ov.summary; done.push("기획 의도"); }
    const purpose = [ov.screens, ov.resolution].filter(Boolean).join(" / ");
    if (!p.purpose && purpose) { p.purpose = purpose; done.push("용도"); }
    if (!done.length) return toast("브리프에 이미 내용이 있어 바꾸지 않았습니다. 브리프 탭에서 직접 고쳐 주세요.");
    await saveProject(); toast("브리프의 " + done.join(", ") + " 칸을 채웠습니다.");
  },
  async addQuestion() { S.cur.plan.questions = (S.cur.plan.questions || []).concat([""]); await savePlan(); render(); },
  async delQuestion(d) { S.cur.plan.questions.splice(Number(d.i), 1); await savePlan(); render(); },
  async copyQuestions() {
    const text = (S.cur.plan.overview.title ? "[" + S.cur.plan.overview.title + "] " : "") + "영상 제작 관련 확인 부탁드립니다.\n" + S.cur.plan.questions.filter(Boolean).map((q, i) => i + 1 + ". " + q).join("\n");
    try { await navigator.clipboard.writeText(text); toast("질문을 복사했습니다. 메신저나 메일에 붙여 넣으세요."); } catch { toast("복사하지 못했습니다.", true); }
  },
  async addPlanItem() {
    const it = { id: newId(), name: "새 제작물", category: "", screen: "", spec: "", duration: "", cue: "", content: "", sources: "", method: "", priority: "보통", status: "대기", owner: "", due: "", memo: "" };
    S.cur.plan.items.push(it); openItems.add(it.id); await savePlan(); render();
  },
  async delPlanItem(d) {
    S.cur.plan.items = S.cur.plan.items.filter((x) => x.id !== d.id); await savePlan(); render();
  },
  async planToSection(d) {
    await savePlan();
    const idx = await call("plan:toSection", { id: S.cur.id, itemId: d.id });
    await reloadProject();
    S.sec = idx; S.tab = "board"; render();
    toast("스토리보드에 섹션을 만들었습니다. 브리프와 시안을 정한 뒤 \"컷 구성 제안받기\"로 이어가세요.");
  },
  async exportPlan() {
    await savePlan();
    const f = await call("plan:exportCsv", { id: S.cur.id });
    await call("shell:show", { target: f });
    toast("제작리스트.csv를 프로젝트 폴더에 저장했습니다. 엑셀로 열 수 있습니다.");
  },
});

// remember which production items are expanded
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (d.classList && d.classList.contains("pitem")) { if (d.open) openItems.add(d.dataset.item); else openItems.delete(d.dataset.item); }
}, true);
