/* 출력 유형 먼저 — 새 프로덕션에서 출력 유형(STILL·MOTION·PREVIZ·EDIT·DOCS)과 분야를 고르면
   그 일에 맞는 파이프라인 단계로 안내한다. 같은 프로덕션에서 다른 출력도 더할 수 있다. (설계안 2026-12) */
/* global S, G, GEN, ACT, $, esc, ico, btn, call, toast, render, dialogBox, closeDialog, openProject, saveProject, main, upload, busy */

const MODES = {
  image: { label: "STILL", ko: "스틸 · 키비주얼", ic: "image", cls: "image", desc: "키비주얼 · 시안 · 포스터 — 생성부터 채택 컷, 레이어 분리, 규격 출력까지",
    steps: [["scenes", "스토리보드"], ["queue", "생성"], ["pick", "고르기"], ["edit", "포스트 프로덕션"]] },
  video: { label: "MOTION", ko: "모션 · AI 영상", ic: "film", cls: "video", desc: "채택한 컷을 Veo 3.1 Lite 모션으로 — 아쉬운 컷만 Runway Unlimited",
    steps: [["scenes", "스토리보드"], ["queue", "생성"], ["pick", "시작 컷 고르기"], ["videos", "영상"], ["edit", "포스트 프로덕션"]] },
  stage3d: { label: "PREVIZ", ko: "3D 프리비즈", ic: "board", cls: "stage3d", desc: "도면 치수로 무대·공간 모델링, 조명, 프리비즈 렌더", steps: [["stage3d", "3D 프리비즈"]] },
  edit: { label: "EDIT", ko: "편집 · 포스트", ic: "list", cls: "video", desc: "컷 편집 · 자막 · 송출본 — 프리미어·AE 시퀀스로 정리",
    steps: [["plan", "브리프"], ["edit", "포스트 프로덕션"]] },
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

// ---------- 완성 방식 (AI 그대로 · 레이어→포토샵 · 레이어→AE · 프리미어) — 개요에서 늘 보이게 ----------
function methodCard(p) {
  if (!["video", "image"].includes(p.mode)) return "";
  const cur = METHODS[p.method] ? p.method : "ai";
  const keys = p.mode === "image" ? ["ai", "ps", "ae"] : ["ai", "ae", "premiere", "ps"];
  const L = { ai: p.mode === "image" ? "AI 결과 그대로" : "AI 영상 그대로" };
  return '<div class="mcard2"><div class="mch"><b>포스트 프로덕션 방식</b><span>' + (p.mode === "image" ? "이미지가 정해지면" : "영상이 정해지면") + ' 어떻게 마무리할지 — 언제든 바꿀 수 있어요</span></div><div class="mcgrid">' +
    keys.map((k) => '<button class="mco' + (k === cur ? " on" : "") + '" data-act="homeMethod" data-k="' + k + '"><b>' + esc(L[k] || METHODS[k].label) + "</b><em>" + esc(METHODS[k].desc) + "</em></button>").join("") + "</div></div>";
}
ACT.homeMethod = async (d) => { S.cur.project.method = d.k; await saveProject(); render(); toast("포스트 프로덕션 방식을 '" + METHODS[d.k].label + "'(으)로 정했어요."); };
window.methodCard = methodCard;

// ---------- 개요 윗줄: 경로 · 담당자 · 검색 · 알림 (시안) ----------
function homeTop(p) {
  const ppl = (window.TM && TM.users) || [], own = ppl.find((u) => u.id === p.owner);
  const dots = ppl.slice(0, 3).map((u) => '<i class="hav">' + (window.avatarSvg ? avatarSvg(u.avatar, "happy") : "") + "</i>").join("");
  return '<div class="htop"><span class="hcrumb"><button class="linkbtn" data-act="back">모든 프로젝트</button><i>/</i><b>' + esc(p.name) + '</b></span><span class="sp"></span>' +
    '<button class="hteam" data-act="projectSettings" title="프로젝트 이름·화면·길이·마감·작업 설명 바꾸기">' + ico("gear") + "설정</button>" +
    '<button class="hteam" data-act="ownerPick" title="담당자 정하기 — 진행 소식이 hyperfactory 메신저로 가요">' + (dots ? '<span class="havs">' + dots + "</span>" : "") + (own ? "담당 " + esc(own.name) : ppl.length ? "팀 " + ppl.length + "명 · 담당자 정하기" : "담당자 정하기") + "</button>" +
    (p.owner ? '<button class="hcirc" data-act="ownerSend" title="담당자에게 진행 상황 · 다음 작업 지시 보내기 (hyperfactory 메신저)">' + ico("send") + "</button>" : "") + '<button class="hcirc" data-act="tourOpen" title="사용 가이드">' + ico("help") + "</button></div>";
}
function homeLead(p, m) {
  const g = S.gen && S.gen.items ? S.gen : { items: [], bible: {} };
  const bits = [m.ko, p.ratio || "", p.seconds ? p.seconds + "초" : ""].filter(Boolean).join(" · ");
  let st = "";
  try { const na = typeof nextAction === "function" && S.gen ? nextAction() : null; if (na) st = na.t; } catch {}
  if (!st) st = !g.items.length ? "오른쪽 채팅에 자료를 넣고 '이대로 이어서 진행'을 누르면 시작돼요." : "";
  return bits + (st ? " — " + st : "");
}
const SF = (window.SF = { f: "all" });
function sceneState(it) { const rs = it.results || []; if (rs.some((r) => r.aFile)) return "pick"; if (rs.length) return "cand"; return "wait"; }
function filterRow() {
  const items = (S.gen && S.gen.items) || [];
  const n = (k) => items.filter((it) => k === "all" || sceneState(it) === k).length;
  const chip = (k, l) => '<button class="chip' + (SF.f === k ? " on" : "") + '" data-act="sfSet" data-f="' + k + '">' + (k === "all" ? '<i class="gdot"></i>' : "") + l + " " + n(k) + "</button>";
  return '<div class="hfil">' + chip("all", "전체") + chip("pick", "채택") + chip("cand", "후보 있음") + chip("wait", "대기") + '<span class="sp"></span>' +
    btn("+ 장면 추가", "tab", { data: { tab: "scenes" } }) + '<button class="btn primary" data-act="chainGo">이어서 진행</button></div>';
}
ACT.sfSet = (d) => { SF.f = d.f; render(); };
ACT.chainGo = () => { const t = document.querySelector("#wcText"); if (window.CH) { CH.open = true; CH.tab = "work"; } if (t) { t.value = "이대로 이어서 진행해줘"; if (ACT.wcSend) ACT.wcSend(); } else render(); };
ACT.ownerPick = () => {
  const ppl = (window.TM && TM.users) || [];
  if (!ppl.length) return toast("팀 메신저에 들어가면 담당자를 고를 수 있어요. (설정 → 팀 메신저)", true);
  const p = S.cur.project;
  const m = dialogBox('<h2>담당자 정하기</h2><p class="sub">이 프로젝트의 진행 소식(단계 완료 · 확인 필요 · 다음 작업 지시)이 담당자의 hyperfactory 메신저로 가요.</p><div class="ownl">' +
    ppl.map((u) => '<button class="ownb' + (p.owner === u.id ? " on" : "") + '" data-id="' + esc(u.id) + '">' + (window.avatarSvg ? avatarSvg(u.avatar, "happy") : "") + "<b>" + esc(u.name) + (TM.me && u.id === TM.me.id ? " (나)" : "") + "</b></button>").join("") +
    '</div><label class="f ownauto"><input type="checkbox" id="ownAuto"' + (p.notifyOwner !== false ? " checked" : "") + '> <span>단계가 끝나거나 확인이 필요할 때 자동으로 보내기</span></label><div class="row end"><button class="btn" id="ownNo">취소</button><button class="btn" id="ownClear">담당자 없음</button></div>');
  const save = async (id) => { p.owner = id || ""; p.notifyOwner = $("#ownAuto", m).checked; await saveProject(); closeDialog(); render(); toast(id ? "담당자를 정했어요. 진행 소식이 메신저로 가요." : "담당자를 비웠어요."); };
  m.querySelectorAll(".ownb").forEach((b) => (b.onclick = () => save(b.dataset.id)));
  $("#ownClear", m).onclick = () => save("");
  $("#ownNo", m).onclick = closeDialog;
};

// ---------- 개요의 장면 목록 (시안: 썸네일 · 제목 · 설명 · 상태) ----------
function sceneRows() {
  const g = S.gen && S.gen.items ? S.gen : null;
  if (!g || !g.items.length) return '<div class="srow empty">아직 장면이 없어요. 오른쪽 채팅에 자료를 넣고 \'이대로 이어서 진행\'을 누르면 AI가 장면을 구성해요.</div>';
  const list = g.items.map((it, i) => [it, i]).filter(([it]) => SF.f === "all" || sceneState(it) === SF.f);
  if (!list.length) return '<div class="srow empty">이 조건의 장면이 없어요.</div>';
  return list.map(([it, i]) => {
    const rs = it.results || [], a = rs.find((r) => r.aFile), last = a || rs.filter((r) => r.url).slice(-1)[0];
    const vids = rs.filter((r) => r.video || (r.videos && r.videos.length)).length;
    const run = (typeof isRunning === "function" && isRunning(it.id)) || it.status === "생성 중";
    const st = run ? "만드는 중" : vids ? "영상 " + vids : a ? "채택" : rs.length ? "후보 " + rs.length + "장" : "대기";
    const act = a ? ["결과 보기", "pick"] : rs.length ? ["고르기", "pick"] : ["만들기 전 확인", "scenes"];
    const chips = [last && last.model, vids ? "Veo 3.1 Lite" : ""].filter(Boolean).map((x) => '<span class="schip">' + esc(x) + "</span>").join("");
    return '<div class="srow' + (a || run ? " on" : "") + '"><div class="sth">' + (last && last.url ? '<img src="' + esc(last.url) + '" alt="">' : "") + (it.seconds || S.cur.project.seconds ? '<em>' + esc(it.seconds || Math.round(S.cur.project.seconds / g.items.length) || "") + "초</em>" : "") + "</div>" +
      '<div class="stx"><small>S' + String(i + 1).padStart(2, "0") + " · " + st + "</small><b>" + esc(it.title || "장면 " + (i + 1)) + "</b><p>" + esc(it.desc || it.prompt || "") + "</p>" + (chips ? '<div class="schips">' + chips + "</div>" : "") + "</div>" +
      '<div class="sact">' + '<button class="btn small" data-act="tab" data-tab="' + act[1] + '">' + act[0] + "</button></div></div>";
  }).join("");
}

// ---------- 진행 막대: 자료 → 기획 정리 → 스타일 → 장면 → 이미지·승인 → 영상·승인 ----------
const KTAB = ["plan", "brief", "bible", "scenes", "pick", "videos"];
function kickFlow(p, force) {
  const g = (S.gen && S.gen.items) ? S.gen : { items: [], bible: {} };
  const res = (g.items || []).flatMap((it) => it.results || []);
  const hasMat = (S.cur.materials || []).length + (S.cur.refs || []).length + (S.cur.artworks || []).length > 0 || !!p.intent;
  const img = p.mode === "image", vid = p.mode === "video";
  const st = [["자료", hasMat], ["기획 정리", !p.kickoff && !!(p.intent || p.purpose)], ["스타일", !!(g.bible && g.bible.locked)], [img ? "이미지 구성" : "장면 구성", (g.items || []).length > 0], [img ? "이미지 · 승인" : "이미지 · 승인", res.some((r) => r.aFile), 1]];
  if (vid) st.push(["영상 · 승인", res.some((r) => r.video || r.clip || (r.videos && r.videos.length)), 1]);
  if (!["image", "video"].includes(p.mode)) return "";
  let cur = force === 0 ? 0 : st.findIndex((x) => !x[1]);
  return '<div class="kflow">' + st.map((x, i) => { const d = x[1] && i !== cur, c = i === cur; return '<button class="kst' + (d ? " d" : "") + (c ? " c" : "") + (x[2] ? " g" : "") + '" data-act="tab" data-tab="' + KTAB[i] + '" data-nk="' + (i === 5 ? "video" : "image") + '" title="' + esc(x[0].replace(" · 승인", "")) + ' 화면으로"><small>' + (d ? "✓ " : "") + String(i + 1).padStart(2, "0") + (c ? " · 지금" : x[2] ? " · 확인 필요" : "") + "</small><b>" + esc(x[0].replace(" · 승인", "")) + "</b></button>"; }).join("") + "</div>";
}
ACT.kickDrop = () => { if (window.CH) { CH.open = true; CH.tab = "work"; } const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.onchange = () => window.wcAddFiles && wcAddFiles(i.files); i.click(); };
document.addEventListener("dragover", (e) => { const k = e.target && e.target.closest && e.target.closest(".kdrop"); if (k) { e.preventDefault(); k.classList.add("over"); } });
document.addEventListener("dragleave", (e) => { const k = e.target && e.target.closest && e.target.closest(".kdrop"); if (k) k.classList.remove("over"); });
document.addEventListener("drop", (e) => { const k = e.target && e.target.closest && e.target.closest(".kdrop"); if (!k || !e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); k.classList.remove("over"); window.wcAddFiles && wcAddFiles(e.dataTransfer.files); });
document.addEventListener("paste", (e) => {
  if (!(S.view === "project" && S.tab === "home" && S.cur && S.cur.project && S.cur.project.kickoff)) return;
  const a = document.activeElement; if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") && !a.closest("#wchat")) return;
  if (a && a.closest && a.closest("#wchat")) return;
  const fs = [...((e.clipboardData && e.clipboardData.files) || [])]; if (!fs.length) return;
  e.preventDefault(); window.wcAddFiles && wcAddFiles(fs);
});

// ---------- 프로덕션 안 '개요' ----------
window.tabHome = function () {
  const mode = curMode(), p = S.cur.project;
  if (!mode) {
    const cards = Object.entries(MODES).map(([k, x]) => '<button class="hcard" data-act="modeSet" data-m="' + k + '"><span class="en">' + esc(x.label) + "</span><b>" + esc(x.ko) + "</b><p>" + esc(x.desc) + "</p></button>").join("");
    return '<div class="home"><div class="crumb">' + esc(p.name) + ' <button class="pjset" data-act="projectSettings" title="프로젝트 이름·화면·길이·마감·작업 설명 바꾸기">' + ico("gear") + '설정</button></div>' + readSummary() + '<h1 class="hh">출력 유형 고르기</h1><p class="sub">고르면 그 일에 맞는 단계로 안내해요. 나중에 다른 출력을 더할 수도 있어요.</p><div class="hcards">' + cards + "</div>" +
      '<div class="mhomead">' + (window.adPanel ? adPanel() : "") + "</div></div>";
  }
  const m = MODES[mode];
  const extra = (p.extraModes || []).filter((x) => x !== mode && MODES[x]);
  if (p.kickoff) {
    const c = (window.HF_CATS || []).find((x) => x.k === p.kickoff) || {};
    return '<div class="home kick"><div class="crumb">' + esc(c.ko || m.ko) + '</div><h1 class="hh">자료를 넣어 주세요</h1>' + kickFlow(p, 0) + readSummary() +
      '<button class="kdrop" data-act="kickDrop"><b>파일을 여기로 끌어다 놓거나 Ctrl+V로 붙여 넣기</b><span>기획서 · 대본 · 레퍼런스 이미지 · 로고 · 도면 — 여러 개 한 번에</span><em>오른쪽 채팅에 한 줄 설명만 적어도 돼요. 자료를 받으면 AD가 기획 정리 카드로 정리하고, 이어서 진행할지 물어봐요.</em></button></div>';
  }
  return '<div class="home hv">' + homeTop(p) + '<h1 class="hh">' + esc(p.name) + '</h1><p class="sub hsub">' + esc(homeLead(p, m)) + "</p>" + readSummary() + planSummary() + kickFlow(p) + filterRow() + sceneRows() + methodCard(p) +
    '<details class="hmore2"><summary>다른 출력 더하기</summary><div class="mnext">' + extra.map((x) => btn(MODES[x].label + " · " + MODES[x].ko, "modeSet", { data: { m: x } })).join("") + btn("+ 다른 출력 더하기", "modeAdd", { cls: "ghost" }) + "</div></details></div>";
};

// ---------- 올린 자료 확인 · 작업 방향 ----------
const RS = { pid: null, rep: null, at: 0 };
window.readSummary = readSummary;
function readSummary() {
  const pid = S.cur && S.cur.id; if (!pid) return "";
  if (RS.pid !== pid || Date.now() - RS.at > 15000) { if (RS.pid !== pid) RS.rep = null; RS.pid = pid; RS.at = Date.now(); call("ad:readRep", { id: pid }).then((r) => { const ch = JSON.stringify(r) !== JSON.stringify(RS.rep); RS.rep = r; if (ch && S.tab === "home") render(); }).catch(() => {}); }
  const j = RS.rep; if (!j) return "";
  const cut = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
  const first = (t) => { t = String(t || "").replace(/\s+/g, " ").trim(); const m = /^(.{12,}?[.。!?](?=\s|$)|.{12,}?(니다|어요|해요|예요|이다)\.?)/.exec(t); return m ? m[0] : t; };
  const ds = (j.directions || []).slice(0, 3), imgs = (j.imageUrls || []).slice(0, 4), facts = j.facts || [];
  // 막(1막·2막…)은 글 대신 타임라인 막대로, 나머지 사실은 짧은 칩으로
  const acts = facts.filter((x) => /^\s*\d\s*막/.test(x.k)).slice(0, 5);
  const tsec = (t) => { const m = /(\d+):(\d{2})\s*[~–-]\s*(\d+):(\d{2})/.exec(t || ""); return m ? [m[1] * 60 + +m[2], m[3] * 60 + +m[4]] : null; };
  const spans = acts.map((x) => tsec(x.k)), tot = Math.max(1, ...spans.filter(Boolean).map((r) => r[1]));
  const actName = (k) => cut(String(k).replace(/\(.*?\)/g, "").replace(/^\s*\d\s*막\s*/, ""), 16);
  const other = facts.filter((x) => !acts.includes(x)).slice(0, 4);
  const title = (/[「'"“‘『](.{2,30}?)[」'"”’』]/.exec(j.summary || "") || [])[1] || "";
  return '<section class="rsm rsm2"><div class="psm-h"><span class="psm-tag">자료 확인</span><b>' + esc(title ? "「" + title + "」" : "올린 자료를 읽고 정리한 작업 방향") + '</b><span class="sp"></span><button class="btn small" data-act="planDocOpen" data-pid="' + esc(pid) + '">자세히 · 기획안(콘티)</button></div>' +
    (j.summary ? '<p class="rsm-one">' + esc(cut(first(j.summary), 120)) + "</p>" : "") +
    (other.length ? '<div class="rsm-chips">' + other.map((x) => '<span title="' + esc(x.v) + '"><em>' + esc(cut(x.k, 10)) + "</em>" + esc(cut(x.v, 34)) + "</span>").join("") + "</div>" : "") +
    (acts.length ? '<div class="rsm-tl">' + acts.map((x, i) => { const r = spans[i], w = r ? Math.max(12, ((r[1] - r[0]) / tot) * 100) : 100 / acts.length; return '<div class="ac' + (i % 5) + '" data-w="' + w.toFixed(1) + '" title="' + esc(x.v) + '"><b>' + (i + 1) + "막 " + esc(actName(x.k)) + "</b><span>" + (r ? Math.floor(r[0] / 60) + ":" + String(r[0] % 60).padStart(2, "0") + "–" + Math.floor(r[1] / 60) + ":" + String(r[1] % 60).padStart(2, "0") : "") + "</span></div>"; }).join("") + "</div>" : "") +
    (imgs.length ? '<div class="rsm-imgs">' + imgs.map((u) => '<img src="' + esc(u) + '" alt="" loading="lazy">').join("") + "</div>" : "") +
    ((j.unknown || []).length || (j.conflicts || []).length ? '<details class="rsm-need"><summary>' + ((j.unknown || []).length ? "<em>확인할 것 " + j.unknown.length + "개</em>" : "") + ((j.conflicts || []).length ? '<em class="bad">자료끼리 다른 점 ' + j.conflicts.length + "개</em>" : "") + "<span>눌러서 보기</span></summary><ul>" + (j.conflicts || []).map((x) => '<li class="bad">' + esc(x) + "</li>").join("") + (j.unknown || []).map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul></details>" : "") +
    (ds.length ? '<div class="rsm-dirs">' + ds.map((d, k) => '<div class="' + (j.chosen === k ? "on" : "") + '"><i>' + (k + 1) + "안" + (j.chosen === k ? " · 선택함" : "") + "</i><b>" + esc(String(d.title || "").replace(/^[A-C]\.\s*/, "")) + '</b><p class="idea">' + esc(cut(first(d.idea), 70)) + "</p>" +
      '<details class="why"><summary>자세히</summary><p>' + esc(d.idea || "") + "</p>" + (d.look ? '<p class="look2">느낌 · ' + esc(d.look) + "</p>" : "") + (d.why ? "<p>근거 · " + esc(d.why) + "</p>" : "") + "</details>" +
      '<div class="row">' + (j.waiting ? '<button class="btn small primary" data-act="wcReadPick" data-pid="' + esc(pid) + '" data-order="' + esc(j.orderId) + '" data-k="' + k + '">이 방향으로 기획</button>' : "") + '<button class="btn small" data-act="rsSketch" data-k="' + k + '">시안 이미지로 보기</button></div></div>').join("") + "</div>" : "") +
    "</section>";
}
// 타임라인 막대 너비 (CSP 때문에 인라인 스타일 대신 그린 뒤 JS로)
setInterval(() => { document.querySelectorAll(".rsm-tl > div[data-w]").forEach((el) => { el.style.flex = el.dataset.w + " 1 0"; el.removeAttribute("data-w"); }); }, 400);
Object.assign(ACT, {
  async rsSketch(d) {
    const k = Number(d.k) || 0, dd = ((RS.rep || {}).directions || [])[k]; if (!dd || !S.cur) return;
    try { await call("ad:order", { id: S.cur.id, text: (k + 1) + "안 「" + dd.title + "」 방향의 시안 이미지 2장을 만들어줘. 방향: " + dd.idea + (dd.look ? " / 느낌: " + dd.look : "") + ". 생성 전에 승인 받아줘." }); toast("AD에게 시안 이미지를 부탁했어요. 승인 카드가 뜨면 확인해 주세요."); render(); } catch (e) { toast(e.message || String(e), true); }
  },
});
// ---------- 기획안 요약: 기획이 끝나면 개요 맨 위에 대략 (자세한 건 아래·기획안 열기) ----------
function planSummary() {
  const os = (window.HM && HM.pid === (S.cur && S.cur.id) && HM.orders) || [];
  const o = os.slice().reverse().find((x) => x.planDoc); if (!o) return "";
  const p = o.planDoc, scenes = (p.scenes || []).filter(Boolean), secs = scenes.reduce((n, x) => n + (Number(x.seconds) || 0), 0);
  const chip = (t) => '<span class="psm-c">' + esc(t) + "</span>";
  return '<section class="psm"><div class="psm-h"><span class="psm-tag">기획안</span><b>' + esc(p.title || S.cur.project.name) + '</b><span class="sp"></span><button class="btn small" data-act="wcPlanDoc" data-pid="' + esc(S.cur.id) + '" data-order="' + esc(o.id) + '">기획안 전체 보기</button></div>' +
    (p.logline ? '<p class="psm-log">' + esc(p.logline) + "</p>" : "") +
    '<div class="psm-g">' + (p.concept ? '<div><em>콘셉트</em><p>' + esc(p.concept) + "</p></div>" : "") + (p.tone ? '<div><em>톤</em><p>' + esc(p.tone) + "</p></div>" : "") +
    '<div><em>구성</em><p>장면 ' + scenes.length + "개" + (secs ? " · 약 " + (secs >= 60 ? Math.floor(secs / 60) + "분 " + (secs % 60 ? (secs % 60) + "초" : "") : secs + "초") : "") + "</p></div></div>" +
    (scenes.length ? '<div class="psm-sc">' + scenes.slice(0, 8).map((x, i) => chip(String(i + 1).padStart(2, "0") + " " + (x.title || "장면"))).join("") + (scenes.length > 8 ? chip("+" + (scenes.length - 8)) : "") + "</div>" : "") +
    "</section>";
}

// ---------- 프로덕션 목록 ----------
function modeProjects() {
  const STG = ["기획", "스타일", "스토리보드", "생성", "고르기"];
  const ov = (window.OV && OV.d && OV.d.prods) || [];
  if (window.ovLoad) ovLoad();
  const info = (id) => ov.find((x) => x.id === id);
  const rows = S.projects.map((p) => {
    const o = info(p.id), st = o ? o.stage : -1;
    return '<div class="card proj" data-act="open" data-id="' + esc(p.id) + '">' + '<button class="pdel pmore" data-act="projMenu" data-id="' + esc(p.id) + '" title="이름 바꾸기 · 설정 · 복제 · 삭제" aria-label="프로젝트 메뉴"><svg class="ico" viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg></button>' +
      '<div class="thumb">' + (p.thumb ? '<img src="' + esc(p.thumb) + '" alt="">' : "") + '</div><div class="body"><div class="name">' + esc(p.name) + "</div>" +
      (MODES[p.mode] ? '<span class="tag on">' + esc(MODES[p.mode].label) + "</span>" : "") + ((o && o.field) || p.genre ? '<span class="tag">' + esc((o && o.field) || p.genre) + "</span>" : "") +
      (st >= 0 ? '<span class="tag">' + String(st + 1).padStart(2, "0") + " " + STG[st] + "</span>" : "") + (p.visibility === "team" ? '<span class="tag ok">팀 공개</span>' : "") + (p.due ? '<span class="tag">마감 ' + esc(p.due.slice(5).replace("-", "/")) + "</span>" : "") + "</div></div>";
  }).join("");
  return '<div class="mstart"><div class="row spread"><div><div class="mkick">PRODUCTIONS</div><h1 class="hh">프로덕션</h1><p class="sub">만들 것의 종류만 고르면 바로 채팅으로 이어져요. 자료를 넣으면 기획부터 영상까지 이어서 진행해요.</p></div>' +
    '<div class="row"><button class="btn" data-act="trashOpen">휴지통</button><button class="btn primary" data-act="newProject">+ 새 프로젝트</button></div></div>' +
    (rows ? '<div class="grid">' + rows + "</div>" : '<p class="muted">아직 프로덕션이 없어요.</p>') + "</div>";
}
window.viewProjects = modeProjects;
// 프로젝트 카드 메뉴: ⋯ 버튼 또는 우클릭 — 이름 바꾸기 · 설정 · 복제 · 삭제
function projMenuAt(id, x, y) {
  document.querySelectorAll(".pjmenu").forEach((n) => n.remove());
  const m = document.createElement("div"); m.className = "pjmenu";
  m.innerHTML = '<button data-k="rename">이름 바꾸기</button><button data-k="settings">설정 (규격 · 길이 · 마감)</button><button data-k="dup">복제</button><i></i><button data-k="del" class="bad">삭제 (휴지통으로)</button>';
  document.body.appendChild(m);
  const W = m.offsetWidth, H = m.offsetHeight; m.style.left = Math.min(x, innerWidth - W - 8) + "px"; m.style.top = Math.min(y, innerHeight - H - 8) + "px";
  const close = () => { m.remove(); document.removeEventListener("pointerdown", out, true); };
  const out = (e) => { if (!m.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener("pointerdown", out, true), 0);
  m.onclick = async (e) => {
    const k = e.target.dataset && e.target.dataset.k; if (!k) return; close();
    const p = (S.projects || []).find((q) => q.id === id) || {};
    try {
      if (k === "rename") {
        const n = await askText("프로젝트 이름", p.name || ""); if (n == null || !n.trim()) return;
        const d = await call("project:read", { id }); const pj = Object.assign(d.project || d, { name: n.trim() });
        await call("project:save", { id, project: pj }); if (S.cur && S.cur.id === id) S.cur.project = pj;
        S.projects = await call("projects:list"); toast("이름을 바꿨어요."); render();
      } else if (k === "settings") {
        const d = await call("project:read", { id }); window.projectDialog(d.project || d, false, id);
      } else if (k === "dup") {
        const n = await askText("복제한 프로젝트 이름", (p.name || "") + " 복사본"); if (n == null || !n.trim()) return;
        toast("복제하는 중이에요…"); const nid = await call("project:duplicate", { id, name: n.trim() });
        S.projects = await call("projects:list"); toast("복제했어요 — 생성 창(Flow)은 새로 지정해 주세요."); render();
        void nid;
      } else if (k === "del") { await ACT.projTrash({ id }); }
    } catch (err) { toast(err.message || String(err), true); }
  };
}
Object.assign(ACT, { projMenu(d, el) { const r = el.getBoundingClientRect(); projMenuAt(d.id, r.left, r.bottom + 6); } });
document.addEventListener("contextmenu", (e) => { const c = e.target.closest && e.target.closest(".card.proj[data-id]"); if (!c) return; e.preventDefault(); projMenuAt(c.dataset.id, e.clientX, e.clientY); });
try { viewProjects = modeProjects; } catch {} // eslint-disable-line no-global-assign

// ---------- 새 프로젝트: 종류만 고르면 바로 채팅으로 (2026-12 개편) ----------
// 이름·규격·일정은 묻지 않는다. 자료를 채팅에 넣으면 AD가 기획 정리 카드로 채우고 이어서 진행한다.
const CATS = [
  { k: "video", mode: "video", ic: "▶", ko: "영상 콘텐츠", desc: "기획 → 장면 → 이미지 → 영상까지 한 번에" },
  { k: "image", mode: "image", ic: "◩", ko: "이미지 · 키비주얼", desc: "포스터, 썸네일, 배경 이미지" },
  { k: "img2vid", mode: "video", ic: "⇪", ko: "이미지로 영상만", desc: "이미 있는 이미지를 바로 영상으로" },
  { k: "plan", mode: "plan", ic: "▤", ko: "기획안 · 문서", desc: "자료를 정리해 기획서 · 제안서 · 작업 목록으로" },
  { k: "stage3d", mode: "stage3d", ic: "◇", ko: "무대 · 공간 3D", desc: "도면 · 스케치로 3D와 렌더" },
  { k: "unsure", mode: "video", ic: "✎", ko: "아직 모르겠어요", desc: "자료부터 넣고 같이 정해요" },
];
window.HF_CATS = CATS;
// 분야 — 공연만이 아니라 쇼츠·홍보·파사드·미디어아트까지 (고르면 비율·기획 방식이 그 분야에 맞춰진다)
const PFIELDS = [
  { k: "", ko: "정하지 않음" },
  { k: "공연", ko: "공연", sub: ["오페라", "창극", "뮤지컬", "음악극", "연극", "콘서트", "무용"] },
  { k: "숏폼", ko: "쇼츠 · 릴스", ratio: "9:16" },
  { k: "홍보영상", ko: "홍보영상 · 광고", ratio: "16:9" },
  { k: "미디어파사드", ko: "미디어파사드" },
  { k: "미디어아트", ko: "미디어아트 · 전시" },
  { k: "행사", ko: "행사 · 기업" },
  { k: "뮤직비디오", ko: "뮤직비디오", ratio: "16:9" },
];
window.HF_FIELDS = PFIELDS;
function newProduction(preset) {
  return new Promise((resolve) => {
    // 여러 개 고를 수 있다 (예: 기획안 + 영상 + 3D). '아직 모르겠어요'는 혼자만
    const picks = new Set([(CATS.find((c) => c.k === preset || c.mode === preset) || CATS[0]).k]);
    const ORDER = ["video", "img2vid", "image", "stage3d", "plan", "unsure"];
    const toggle = (k) => {
      if (k === "unsure") { picks.clear(); picks.add(k); return; }
      picks.delete("unsure");
      if (picks.has(k)) { if (picks.size > 1) picks.delete(k); } else picks.add(k);
      // 영상 콘텐츠는 이미지 → 영상을 다 포함하므로 '이미지로 영상만'과 같이 고르지 않는다
      if (k === "video") picks.delete("img2vid"); if (k === "img2vid") picks.delete("video");
    };
    let field = "", sub = "", res = "2K";
    const RES_NOTE = { "2K": "Flow에서 바로 2K로 받아요.", "4K": "Flow 4K 다운로드는 유료 요금제가 필요해요. 못 받으면 어떻게 할지 프로젝트 설정에서 고를 수 있어요 (기본: 2K로 받고 알림).", "8K": "Flow는 4K까지만 받을 수 있어요. 4K로 받고, 8K로 키울지는 프로젝트 설정에서 고를 수 있어요 (단순 확대라 디테일은 늘지 않아요)." };
    const fields = () => PFIELDS.map((f) => '<button type="button" class="npfc' + (field === f.k ? " on" : "") + '" data-f="' + esc(f.k) + '">' + esc(f.ko) + "</button>").join("") +
      ((PFIELDS.find((f) => f.k === field) || {}).sub ? '<div class="npsub">' + PFIELDS.find((f) => f.k === field).sub.map((x) => '<button type="button" class="npfc sm' + (sub === x ? " on" : "") + '" data-s="' + esc(x) + '">' + esc(x) + "</button>").join("") + "</div>" : "");
    const cards = () => CATS.map((c) => '<button class="npc' + (picks.has(c.k) ? " on" : "") + '" data-k="' + c.k + '" aria-pressed="' + picks.has(c.k) + '"><span class="npic">' + c.ic + "</span><span><b>" + esc(c.ko) + "</b><em>" + esc(c.desc) + "</em></span></button>").join("");
    const m = dialogBox('<div class="npq"><h2>무엇을 만들까요?</h2><p class="sub">만들 것을 고르세요. 여러 개 함께 골라도 돼요 (예: 기획안 + 영상 + 3D). 나머지는 채팅에서 자료를 넣으며 정해요.</p>' +
      '<div class="npcs" id="npCats">' + cards() + "</div>" +
      '<div class="npf"><span class="npfh">분야</span><div class="npfs" id="npFields">' + fields() + "</div></div>" +
      '<div class="npf"><span class="npfh">해상도</span><div class="npfs" id="npRes">' + ["2K", "4K", "8K"].map((r) => '<button type="button" class="npfc' + (r === res ? " on" : "") + '" data-r="' + r + '">' + r + "</button>").join("") + '</div><em class="npresnote" id="npResNote"></em></div>' +
      '<details class="npmore"><summary>세부 설정 (선택) — 화면 규격 · 길이 · 마감 · 클라이언트 · 작업 설명</summary><div class="npmg">' +
        '<label>화면 규격' + (window.sizeInput ? sizeInput("npScr", "") : '<input id="npScrW">') + '</label>' +
        '<label>길이 (초)<input id="npSec" type="number" min="0" step="1" placeholder="예: 180"></label>' +
        '<label>마감<input id="npDue" type="date"></label>' +
        '<label>행사·클라이언트<input id="npClient" placeholder="예: 전남광주 관광국"></label>' +
        '<label class="w">작업 설명<textarea id="npIntent" rows="2" placeholder="무엇을 왜 만드는지 한두 줄 (자료를 넣으면 AD가 채워요)"></textarea></label>' +
        '<p class="npmh">나중에도 프로젝트 화면 위 「설정」에서 이름까지 모두 바꿀 수 있어요.</p></div></details>' +
      '<div class="npqrow"><input id="npName" placeholder="이름 (비워 두면 종류와 날짜로 지어요)"><button class="btn primary big" id="npYes">시작하기 →</button></div>' +
      '<p class="npqhint">분야를 고르면 화면 비율과 기획 방식이 그 분야에 맞춰져요. 길이 · 세부 사항은 자료와 대화로 맞춰요. <button class="linkbtn" id="npNo">취소</button></p></div>', "npq-dlg");
    const bindF = () => m.querySelectorAll("#npFields .npfc").forEach((b) => (b.onclick = () => { if (b.dataset.s != null) sub = sub === b.dataset.s ? "" : b.dataset.s; else { field = b.dataset.f; sub = ""; } $("#npFields", m).innerHTML = fields(); bindF(); }));
    bindF();
    const resNote = () => { $("#npResNote", m).textContent = RES_NOTE[res]; };
    m.querySelectorAll("#npRes .npfc").forEach((b) => (b.onclick = () => { res = b.dataset.r; m.querySelectorAll("#npRes .npfc").forEach((x) => x.classList.toggle("on", x === b)); resNote(); }));
    resNote();
    const bind = () => m.querySelectorAll(".npc").forEach((b) => {
      b.onclick = () => { toggle(b.dataset.k); $("#npCats", m).innerHTML = cards(); bind(); };
    });
    const go = () => {
      const list = ORDER.filter((k) => picks.has(k)), c = CATS.find((x) => x.k === list[0]) || CATS[0];
      const d = new Date(), t = (n) => String(n).padStart(2, "0");
      const short = (k) => (CATS.find((x) => x.k === k) || c).ko.split("·")[0].replace(/\s+/g, "");
      const name = ($("#npName", m).value || "").trim() || list.map(short).join("+") + "_" + t(d.getHours()) + t(d.getMinutes());
      const scr = window.whVal ? whVal("npScr") : "", sec = Number(($("#npSec", m) || {}).value) || 0, due = ($("#npDue", m) || {}).value || "", client = (($("#npClient", m) || {}).value || "").trim(), intent = (($("#npIntent", m) || {}).value || "").trim();
      closeDialog();
      const F = PFIELDS.find((x) => x.k === field) || {};
      const sm = /^(\d+)x(\d+)$/.exec(scr), gcd = (a, b) => (b ? gcd(b, a % b) : a), rat = sm ? (() => { const g = gcd(+sm[1], +sm[2]); return sm[1] / g + ":" + sm[2] / g; })() : "";
      resolve({ name, mode: c.mode, cat: c.k, cats: list, field: sub ? field + "·" + sub : field, ratio: rat || F.ratio || "", resolution: res, screen: scr, seconds: sec, due, client, folder: "", visibility: "private", intent, files: [], method: c.mode === "plan" ? "" : "ai" });
    };
    bind();
    $("#npYes", m).onclick = go;
    $("#npNo", m).onclick = () => { closeDialog(); resolve(null); };
    $("#npName", m).onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); go(); } };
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
    try { id = await call("project:create", { data: { name: w.name, mode: w.mode, cat: w.cat, cats: w.cats || [w.cat], kickoff: w.cat, field: w.field, method: w.method, ratio: w.ratio, resolution: w.resolution || "2K", screen: w.screen, intent: w.intent, seconds: w.seconds || undefined, due: w.due, client: w.client || "", genre: "", styles: [] } }); }
    catch (e) { toast(e.message || String(e), true); return; }
    S.projects = await call("projects:list");
    S.tab = "home"; S.sec = 0;
    await _open({ id });
    S.tab = "home"; render();
    // 바로 채팅으로: AD가 자료를 달라고 먼저 말을 건다
    await call("work:greet", { pid: id, cat: w.cat, cats: w.cats }).catch(() => {});
    if (window.CH) { CH.target = "auto"; CH.open = true; CH.tab = "work"; CH.pin = true; try { localStorage.setItem("hfWcPin", "1"); } catch {} }
    if (window.onWchatEvent) window.onWchatEvent();
    setTimeout(() => { const t = document.querySelector("#wcText"); if (t) t.focus(); }, 120);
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
