/* 우리 팀 — 소라·지현·수호·여진. 사진 속 네 친구를 캐릭터로 만들어 역할을 나눠 맡긴다.
   소라(삼색 장모 강아지)  아트디렉터 — 침착하고 눈이 날카로운 리더. 방향 잡기·스타일·내 취향
   여진(주황 고양이)        기획 담당 — 느긋하고 잘 웃는 이야기꾼. 대본 읽고 장면·프롬프트
   수호(검은 장모 강아지)  생성 담당 — 신나면 멈추지 않는 행동파. Flow로 그리기
   지현(흰·주황 고양이)    검수·납품 — 호들갑이지만 누구보다 꼼꼼함. 오류 점검·고르기·A컷 정리 */
/* global S, G, GEN, ACT, $, esc, ico, btn, call, toast, render, allResults, isRunning */

// ---------- 캐릭터와 역할 (역할은 사용자가 고른다) ----------
const CHARS = {
  sora: { name: "블루", kind: "공장 도우미", trait: "침착하고 눈이 날카로운 리더" },
  jihyun: { name: "민트", kind: "공장 도우미", trait: "호들갑이지만 누구보다 꼼꼼함" },
  suho: { name: "코랄", kind: "공장 도우미", trait: "신나면 멈추지 않는 행동파" },
  yeojin: { name: "레몬", kind: "공장 도우미", trait: "느긋하고 잘 웃는 이야기꾼" },
};
const ROLES = [
  { id: "direction", name: "아트디렉터", job: "방향·스타일·내 취향", station: "lab", tab: "setup" },
  { id: "planning", name: "기획 담당", job: "대본 읽기·장면·프롬프트", station: "plan", tab: "scenes" },
  { id: "generate", name: "그리기 담당", job: "Flow로 그리기", station: "gen", tab: "queue" },
  { id: "review", name: "검수·납품", job: "오류 점검·고르기·A컷·납품", station: "review", tab: "pick" },
];
const DEFAULT_ROLES = { direction: "sora", planning: "yeojin", generate: "suho", review: "jihyun" };
const teamRoles = () => Object.assign({}, DEFAULT_ROLES, (S.settings && S.settings.teamRoles) || {});
const rolesOf = (who) => { const r = teamRoles(); return ROLES.filter((x) => r[x.id] === who).map((x) => x.id); };

// 같은 상황이라도 캐릭터 성격에 따라 말투가 다르다
function say(who, base, kind) {
  if (who === "jihyun") return kind === "alert" ? "헉!! " + base.replace(/[.~]$/, "") + "!!" : kind === "done" ? "완벽해요!! " + base : base + " 꼼꼼히 볼게요!";
  if (who === "suho") return kind === "work" ? base + " 멈추지 않아!!" : kind === "done" ? "끝! " + base : base + " 가자!";
  if (who === "yeojin") return base.replace(/요\.$/, "요~").replace(/\.$/, "~") + (kind === "idle" ? " 천천히 해요~" : "");
  return base; // 소라: 담백하게
}

function roleState() {
  const g = G(), b = g.bible || {}, st = g.state || {}, res = allResults();
  const items = g.items || [];
  const errs = items.filter((x) => x.error);
  const noRes = items.filter((x) => !x.results.length);
  const noA = items.filter((x) => !x.results.some((r) => r.aFile));
  const acuts = res.filter((x) => x.r.aFile).length;
  const outputs = (g.outputs || []).length;
  const pj = S.cur.project;
  const hasRefs = (S.cur.refs || []).length + (S.cur.artworks || []).length > 0;
  const planning = st.planning || "";
  const flowReady = !!(g.flowUrl || (GEN.flow && GEN.flow.pinned));
  const o = {};
  o.direction = b.locked ? { done: true, kind: "done", say: "스타일 고정 완료. 이 톤으로 끝까지 갑니다.", act: ["방향 보기", "tab", { tab: "setup" }], count: "고정" }
    : /취향|바이블|스타일/.test(planning) ? { busy: true, kind: "work", say: "레퍼런스 보는 중이에요. 잠깐만요." }
    : b.summary ? { kind: "alert", say: "스타일 정리해 뒀어요. 보고 '고정'만 눌러 주세요.", act: ["확인하고 고정", "tab", { tab: "setup", sec: "style" }], count: "초안" }
    : !hasRefs && !pj.intent ? { kind: "idle", say: "어떤 공연인지, 참고할 그림부터 알려 주세요.", act: ["공연 정보 넣기", "tab", { tab: "setup", sec: "info" }] }
    : { kind: "idle", say: "레퍼런스 봤어요. 스타일 규칙으로 정리해 볼까요?", act: ["스타일 만들기 부탁", "teamDo", { role: "direction" }] };
  o.planning = /장면|변주|다듬|피드백|디렉션/.test(planning) ? { busy: true, kind: "work", say: "대본 읽는 중이에요. 거의 다 했어요." }
    : items.length ? { done: true, kind: "done", say: "장면 " + items.length + "개 정리했어요. 고칠 건 장면에서 말만 해요.", act: ["장면 보기", "tab", { tab: "scenes" }], count: items.length + "장면" }
    : { kind: "idle", say: (S.cur.materials || []).length ? "대본 받았어요. 장면으로 나눠 볼게요." : "대본이 없으면 공연 정보로 장면을 짜 볼게요.", act: ["장면 만들기 부탁", "teamDo", { role: "planning" }] };
  o.generate = st.running ? { busy: true, kind: "work", say: "'" + ((items.find((x) => x.id === st.item) || {}).title || "장면") + "' 그리는 중!", act: ["진행 보기", "tab", { tab: "queue" }], count: (items.length - noRes.length) + "/" + items.length }
    : !items.length ? { kind: "idle", say: "장면만 생기면 바로 그릴 수 있어요." }
    : !flowReady ? { kind: "alert", say: "Flow 창부터 연결해 주세요. 생성할 창 지정 한 번이면 돼요.", act: ["Flow 연결하기", "tab", { tab: "queue" }] }
    : noRes.length ? { kind: "idle", say: "아직 안 그린 장면이 " + noRes.length + "개예요. 그려도 될까요?", act: ["그리기 부탁", "teamDo", { role: "generate" }], count: (items.length - noRes.length) + "/" + items.length }
    : { done: true, kind: "done", say: "전부 한 번씩 그렸어요. 더 그릴 건 장면에서 골라 주세요.", act: ["더 그리기", "tab", { tab: "scenes" }], count: items.length + "/" + items.length };
  o.review = errs.length ? { kind: "alert", say: "오류가 " + errs.length + "건이에요. 원인부터 볼게요.", act: ["원인 확인", "teamDo", { role: "review", err: errs[0].id }], count: "오류 " + errs.length }
    : outputs ? { done: true, kind: "done", say: "납품 파일 " + outputs + "개 저장했어요.", act: ["납품 보기", "tab", { tab: "deliver" }], count: "납품 " + outputs }
    : res.length && noA.length ? { kind: "alert", say: "후보가 " + res.length + "장 왔어요. 마음에 드는 걸 골라 주세요.", act: ["고르러 가기", "tab", { tab: "pick" }], count: "후보 " + res.length }
    : items.length && !noA.length ? { kind: "done", say: "A컷 " + acuts + "장 다 모였어요. 규격 맞춰 납품할까요?", act: ["납품하기", "tab", { tab: "deliver" }], count: "A컷 " + acuts }
    : { kind: "idle", say: "그림 나오면 하나하나 다 볼게요." };
  const order = ROLES.map((r) => r.id);
  const baton = order.find((k) => !o[k].done) || null;
  return { o, baton, order, items, noRes, errs };
}
// 예전 이름도 쓸 수 있게
const teamState = roleState;
const MOOD = { done: "happy", work: "work", alert: "alert", idle: "idle" };

// 역할 카드 줄 (지도 아래)
function teamVillage() {
  const { o, baton } = roleState();
  const r = teamRoles();
  return '<div class="rolecards">' + ROLES.map((role) => {
    const who = r[role.id], c = CHARS[who], st = o[role.id];
    const tag = st.busy ? ["일하는 중", "work"] : st.done ? ["완료", "ok"] : baton === role.id ? ["지금 차례", "turn"] : st.kind === "alert" ? ["확인 필요", "warn"] : ["대기", ""];
    return '<div class="rcard' + (baton === role.id ? " turn" : "") + '"><div class="ravatar">' + avatarSvg("npc-" + who, MOOD[st.kind]) + '</div><div class="rbody"><div class="rtop"><b>' + c.name + "</b><span>" + role.name + '</span><span class="mst ' + tag[1] + '">' + tag[0] + "</span></div>" +
      '<div class="rsay">' + esc(say(who, st.say, st.kind)) + "</div>" + (st.act ? btn(st.act[0], st.act[1], { cls: "small" + (baton === role.id ? " primary" : ""), data: st.act[2] }) : "") + "</div></div>";
  }).join("") + "</div>";
}

Object.assign(ACT, {
  async teamDo(d) {
    const role = d.role || ({ sora: "direction", yeojin: "planning", suho: "generate", jihyun: "review" })[d.who];
    if (role === "direction") {
      const hasRefs = (S.cur.refs || []).length + (S.cur.artworks || []).length > 0;
      if (!hasRefs) { S.tab = "setup"; GEN.sec = "refs"; render(); return toast(CHARS[teamRoles().direction].name + ": 참고할 그림부터 넣어 주세요. 복사해서 붙여넣어도 돼요.", true); }
      return ACT.genPlan({ task: "bible" });
    }
    if (role === "planning") return ACT.genPlan({ task: "scenes" });
    if (role === "generate") {
      const todo = G().items.filter((x) => !x.results.length);
      GEN.sel = new Set((todo.length ? todo : G().items).map((x) => x.id));
      return ACT.genRun();
    }
    if (role === "review" && d.err) return ACT.genAskErr({ id: d.err });
  },
  teamSetup() {
    const cur = teamRoles();
    const pick = Object.assign({}, cur);
    const rows = ROLES.map((role) => '<div class="tsrow"><div class="tsrole"><b>' + role.name + "</b><span>" + role.job + '</span></div><div class="tschars">' +
      Object.keys(CHARS).map((k) => '<button class="tsc' + (pick[role.id] === k ? " on" : "") + '" data-role="' + role.id + '" data-char="' + k + '">' + avatarSvg("npc-" + k, pick[role.id] === k ? "happy" : "idle") + "<span>" + CHARS[k].name + "</span></button>").join("") + "</div></div>").join("");
    const m = dialogBox('<h2>팀 꾸리기</h2><p class="sub">역할마다 맡을 친구를 골라 주세요. 한 친구가 여러 역할을 맡아도 되고, 역할이 없는 친구는 쉼터 광장에서 쉬어요.</p>' +
      '<div class="tschar-info">' + Object.keys(CHARS).map((k) => "<span><b>" + CHARS[k].name + "</b> " + CHARS[k].kind + " · " + CHARS[k].trait + "</span>").join("") + "</div>" + rows +
      '<div class="row spread"><button class="btn ghost" id="tsDef">처음 배치로</button><div class="row"><button class="btn" id="tsNo">취소</button><button class="btn primary" id="tsYes">이렇게 시작</button></div></div>', "wide");
    const paint = () => m.querySelectorAll(".tsc").forEach((b) => { const on = pick[b.dataset.role] === b.dataset.char; b.classList.toggle("on", on); b.querySelector("svg").outerHTML = avatarSvg("npc-" + b.dataset.char, on ? "happy" : "idle"); });
    m.querySelectorAll(".tsc").forEach((b) => (b.onclick = () => { pick[b.dataset.role] = b.dataset.char; paint(); }));
    $("#tsDef", m).onclick = () => { Object.assign(pick, DEFAULT_ROLES); paint(); };
    $("#tsNo", m).onclick = closeDialog;
    $("#tsYes", m).onclick = async () => {
      S.settings = await call("settings:update", { teamRoles: pick });
      closeDialog(); toast("팀을 꾸렸어요!"); render();
    };
  },
});
/* global dialogBox, closeDialog */
