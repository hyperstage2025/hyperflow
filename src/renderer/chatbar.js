/* 명령창 — 오른쪽 패널에서 말로 지시·질문·파일 찾기 (첨부: 붙여넣기·끌어다 놓기·여러 파일). 진행·보고·승인 요청이 대화로 돌아온다. */
/* global S, HM, GEN, ACT, esc, ico, call, toast, render, openProject, mdLite, runAction */
(function () {
  // 플로우 데스크 담당 AI (Claude · ChatGPT · Gemini)와 모델 — 설정에서 처음 정하고, 채팅창에서 바로 바꿀 수 있다
const AD_ENG = { claude: "Claude", codex: "ChatGPT", gemini: "Gemini" };
const AD_MODELS = {
  claude: [["", "기본"], ["claude-opus-5-5", "Opus 5.5"], ["claude-sonnet-5-5", "Sonnet 5.5"], ["claude-haiku-5-5", "Haiku 5.5 · 빠름"], ["claude-fable-5-2", "Fable 5.2 · 요금제에 따라"]],
  codex: [["", "기본 (추천)"], ["gpt-6-astra", "GPT-6 Astra"], ["gpt-5.6-sol", "GPT-5.6 Sol"], ["gpt-5.6-terra", "GPT-5.6 Terra"], ["gpt-5.6-luna", "GPT-5.6 Luna · 빠름"]],
  gemini: [["", "자동 (Auto)"], ["hydrogen", "Hydrogen · 빠른 일상"], ["neon", "Neon · 깊은 분석 (Pro · Ultra)"], ["carbon", "Carbon · 가장 강력 (Ultra)"]],
};
const adEngNow = () => { const s = typeof S !== "undefined" && S.settings; const e = (s && s.adEngine) || (s && s.plannerEngine) || "claude"; return AD_ENG[e] ? e : "claude"; };
const adModelNow = (e) => { const s = typeof S !== "undefined" && S.settings; return String(((s && s.adModel) || {})[e || adEngNow()] || ""); };
const adModelLabel = (e, m) => { const f = (AD_MODELS[e] || []).find((x) => x[0] === m); return m ? (f ? f[1].split(" · ")[0] : m) : "기본"; };
const adEngLabel = () => { const e = adEngNow(), m = adModelNow(e); return AD_ENG[e] + (m ? " · " + adModelLabel(e, m) : ""); };
const adEngSel = () => '<button class="wceng" data-act="wcEngMenu" title="플로우 데스크 AI · 모델 바꾸기">' + esc(adEngLabel()) + ' <span aria-hidden="true">▾</span></button>';
const CH = (window.CH = { open: false, msgs: [], busy: false, orders: {}, target: "auto", loaded: false, att: [] });
  const ST = { "완료": "ok", "순서 대기": "run", "진행 중": "run", "정리 중": "run", "그리는 중": "run", "승인 대기": "warn", "확인 필요": "warn", "일부만 완료": "warn", "멈춤": "err", "오류": "err" };
  const ROLE = { direction: "AI 디렉터", planning: "기획", generate: "생성", review: "검수" };
  const el = document.createElement("aside"); el.id = "wchat"; document.body.appendChild(el);

  const curPid = () => (S.view === "project" && S.cur ? S.cur.id : null);
  const targetPid = () => (CH.target === "auto" ? curPid() : CH.target === "new" ? null : CH.target);
  const pname = (id) => { const p = (S.projects || []).find((x) => x.id === id); return p ? p.name : id || ""; };
  // 하이퍼 메이트에서는 'AD 지시' 탭 안에 같은 명령창을 넣는다 (하이퍼 플로우와 같은 대화·같은 보고)
  const inFactory = () => window.HF_APP === "factory" && !!document.getElementById("fxAd");
  const visible = () => inFactory() || window.HF_APP !== "factory" && S.view !== "factory" && S.settings && S.settings.workspace && S.settings.setupDone && S.view !== "start" && !document.body.classList.contains("phone");

  async function load() {
    try { CH.msgs = await call("work:history"); } catch { CH.msgs = []; }
    const pids = [...new Set(CH.msgs.filter((m) => m.order && m.pid).map((m) => m.pid))].slice(-8);
    await Promise.all(pids.map((p) => call("ad:list", { id: p }).then((os) => { CH.orders[p] = os; }).catch(() => {})));
    CH.loaded = true;
  }
  // 숫자 = '내가 눌러야 다음으로 넘어가는 일' (읽음 표시가 아님). 같은 프로젝트에서 그 뒤에 새 지시가 끝났으면 예전 대기는 세지 않는다
  const waiting = () => {
    const out = [];
    for (const [pid, os] of Object.entries(CH.orders)) {
      const list = (os || []).slice(); // 최신이 앞
      const lastDone = list.findIndex((o) => o.status === "완료");
      list.forEach((o, i) => { if ((o.status === "승인 대기" || o.status === "확인 필요") && (lastDone < 0 || i < lastDone)) out.push({ pid, o }); });
    }
    return out;
  };
  const summary = () => {
    const all = Object.values(CH.orders).flat();
    return { wait: waiting().length, run: all.filter((o) => ["진행 중", "정리 중", "그리는 중"].includes(o.status)).length };
  };

  function orderCard(pid, oid) {
    const o = (CH.orders[pid] || []).find((x) => x.id === oid);
    if (!o) return '<div class="wco muted">팀 작업을 불러오는 중…</div>';
    const steps = '<div class="wcsteps">' + o.steps.map((s) => '<i class="' + (ST[s.status] || "") + '" title="' + esc((ROLE[s.role] || "") + " · " + s.title + " · " + s.status) + '"></i>').join("") + "</div>";
    // 채팅에는 짧게: 긴 보고는 첫 줄만 (전체는 기획안 문서에서)
    const short = (t) => { t = String(t || ""); const first = t.split(/\n/)[0].replace(/^#+\s*/, "").replace(/\*\*/g, ""); return first.length > 130 ? first.slice(0, 128) + "…" : first + (t.indexOf("\n") > 0 ? " …" : ""); };
    const long = o.reports.some((r) => String(r.text || "").length > 140 || /\n/.test(r.text || "")) || o.planDoc || o.readRep;
    const reps = o.reports.slice(-3).map((r) => '<div class="wcrep' + (r.kind === "error" ? " err" : "") + '"><b>' + esc(ROLE[r.role] || "팀") + "</b> " + esc(r.kind === "error" ? String(r.text || "").replace(/\n/g, " ") : short(r.text)) + "</div>").join("") +
      (long ? '<button class="wcdoc" data-act="planDocOpen" data-pid="' + esc(pid) + '">' + ico("doc") + (o.planDoc ? "기획안(콘티) 보기" : "자세히 보기 · 기획안") + "</button>" : "");
    const A = (act, label, cls, ic, extra) => '<button class="btn small ' + (cls || "") + '" data-act="' + act + '" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '"' + (extra || "") + ">" + (ic ? ico(ic) : "") + label + "</button>";
    const acts = o.auto && o.status === "승인 대기"
      ? (o.gate === "read" ? ((o.readRep && o.readRep.directions) || []).map((d, k) => A("wcReadPick", esc((k + 1) + "안으로 · " + String(d.title || "").slice(0, 18)), k === 0 ? "primary" : "", "arrow", ' data-k="' + k + '"')).join("") + A("wcGateStop", "여기서 멈추기", "ghost")
        : o.gate === "text" ? A("wcScenario", "시나리오 보고 확인", "primary", "check") + A("wcGateStop", "여기서 멈추기", "ghost")
        : o.gate === "plan" ? A("wcGate", "계획 보고 승인", "primary", "play") + A("wcGateStop", "여기서 멈추기", "ghost")
        : o.gate === "video" ? A("wcGateVideo", "영상 승인", "primary", "play") + A("wcGateStop", "여기서 멈추기", "ghost")
        : o.gate === "pick" ? A("wcGatePickOpen", "고르기 화면 열기", "", "check") + A("wcGatePicked", "고른 컷으로 계속", "primary", "arrow") : "")
      : o.status === "승인 대기"
      ? '<button class="btn small primary" data-act="wcDraw" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">' + ico("play") + (o.gate === "edit" ? ((o.edits || []).length && (o.edits || []).every((e) => e.action === "extract") ? "나노바나나 3로 레이어 분리 (고품질)" : "편집 보고 승인") : "승인하고 생성") + "</button>" + (o.gate === "edit" && (o.edits || []).length && (o.edits || []).every((e) => e.action === "extract") ? '<button class="btn small" data-act="wcEditPs" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '" title="생성 없이 포토샵 자동 누끼로 — 빠르고 무료지만 요소별로는 덜 정교해요">포토샵 자동 분리로</button>' : "") + '<button class="btn small ghost" data-act="wcSkip" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">이번엔 생성하지 않기</button>'
      : o.gate === "fix" && o.fix ? A("wcFix", esc(o.fix.allow || "허락하고 이어서"), "primary", "play") + A("wcFixSkip", "여기서 멈추기", "ghost")
      : o.status === "멈춤" ? '<button class="btn small" data-act="wcRetry" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">다시 이어서</button>' : "";
    return '<div class="wco ' + (ST[o.status] || "") + '"><div class="wcoh"><span class="pill ' + (ST[o.status] || "") + '">' + esc(o.status) + "</span>" +
      '<button class="wclink" data-act="wcOpen" data-pid="' + esc(pid) + '">' + esc(pname(pid)) + " 열기</button></div>" + steps + reps +
      (acts ? '<div class="wcacts">' + acts + "</div>" : "") + "</div>";
  }
  function fileList(files) {
    if (!files || !files.length) return "";
    return '<div class="wcfiles">' + files.slice(0, 12).map((f) => '<div class="wcf"><div class="wcft"><b>' + esc(f.name) + "</b><em>" + esc(f.rel || f.path) + (f.size ? " · " + esc(f.size) : "") + (f.mtime ? " · " + esc(f.mtime) : "") + "</em></div>" +
      '<button class="btn small" data-act="wcFileOpen" data-p="' + esc(f.path) + '">열기</button><button class="btn small ghost" data-act="wcFileReveal" data-p="' + esc(f.path) + '">폴더</button></div>').join("") + "</div>";
  }
  // 채팅 안 정리 카드 (작업 설명 · 스타일 방향)
  function cardHtml(c) {
    if (c.type === "brief") return '<div class="wccard"><div class="wck">' + esc(c.title || "작업 설명") + '</div><div class="wcgrid">' + (c.fields || []).map(([k, v]) => '<div' + (String(v).length > 40 ? ' class="wide"' : "") + '><span>' + esc(k) + "</span>" + (v === "확인 필요" ? '<em class="need">확인 필요</em>' : '<p class="wcv" data-act="wcExpand" title="눌러서 전체 보기">' + esc(v) + "</p>") + "</div>").join("") + "</div>" + (c.note ? '<p class="wcnote" data-act="wcExpand" title="눌러서 전체 보기">' + esc(c.note) + "</p>" : "") + "</div>";
    if (c.type === "style") return '<div class="wccard"><div class="wck">' + esc(c.title || "스타일 방향") + (c.locked ? " · 확정됨" : " · 초안") + "</div>" +
      ((c.palette || []).length ? '<div class="wcsw">' + c.palette.map((p) => '<i data-hex="' + esc(p.hex || p) + '" title="' + esc(p.name || p.hex || "") + '"></i>').join("") + "</div>" : "") +
      (c.summary ? '<p class="wcnote" data-act="wcExpand" title="눌러서 전체 보기">' + esc(c.summary) + "</p>" : "") +
      ((c.must || []).length ? '<div class="wcli"><span>살릴 것</span>' + c.must.map(esc).join(" · ") + "</div>" : "") +
      ((c.avoid || []).length ? '<div class="wcli"><span>피할 것</span>' + c.avoid.map(esc).join(" · ") + "</div>" : "") + "</div>";
    if (c.type === "plan") return '<div class="wccard">' + (c.fields && c.fields.length ? '<div class="wck">' + esc(c.title || "기획 정리") + '</div><div class="wcgrid">' + c.fields.map(([k, v]) => '<div' + (String(v).length > 40 ? ' class="wide"' : "") + '><span>' + esc(k) + "</span>" + (v === "확인 필요" ? '<em class="need">확인 필요</em>' : '<p class="wcv" data-act="wcExpand" title="눌러서 전체 보기">' + esc(v) + "</p>") + "</div>").join("") + "</div>" + (c.note ? '<p class="wcnote" data-act="wcExpand" title="눌러서 전체 보기">' + esc(c.note) + "</p>" : "") : "") +
      '<div class="wck' + (c.fields && c.fields.length ? " wck2" : "") + '">' + (c.fields && c.fields.length ? "이렇게 이어서 할게요" : esc(c.title || "이렇게 진행할게요")) + '</div><div class="wcplan">' +
      (c.steps || []).map((x, k) => '<div class="wcpl' + (x.done ? " ok" : "") + '"><i>' + (x.done ? "✓" : k + 1) + "</i><span>" + esc(x.t) + "</span>" + (x.gate ? '<em class="gate">확인 필요</em>' : x.auto ? '<em class="auto">자동 진행</em>' : "") + "</div>").join("") + "</div>" +
      (c.legend ? '<p class="wclegend"><em class="auto">자동 진행</em> 단계는 바로 진행하고, <em class="gate">확인 필요</em> 단계에서만 멈춰서 장면 설명·프롬프트·비용을 보여 드리고 승인을 받아요.</p>' : "") + "</div>";
    return "";
  }
  // 긴 한 줄을 읽기 쉽게: "확인할 것: a? / b? / c?" 처럼 ' / '로 이어 붙인 글은 번호 목록으로
  function fmtText(t) {
    const md = (x) => (typeof mdLite === "function" ? mdLite(x) : esc(x));
    return String(t || "").split(/\n/).map((line) => {
      const parts = line.split(/\s+\/\s+/);
      if (parts.length >= 2 && line.length > 70) {
        const m0 = /^([^:：]{2,16})[:：]\s*(.*)$/.exec(parts[0]);
        const head = m0 ? m0[1] : "", first = m0 ? m0[2] : parts[0];
        const items = [first].concat(parts.slice(1)).filter((x) => x.trim());
        return (head ? '<div class="wcl-h">' + esc(head) + "</div>" : "") + '<ol class="wcl">' + items.map((x) => "<li>" + md(x.trim()) + "</li>").join("") + "</ol>";
      }
      return md(line);
    }).join("\n");
  }
  function msgHtml(m, i) {
    if (m.role === "user") return '<div class="wcm me">' + (m.files && m.files.length ? '<div class="wcatt sent">' + m.files.slice(0, 8).map((f) => '<span class="wcchip">' + ico("clip") + esc(f.name) + "</span>").join("") + (m.files.length > 8 ? '<span class="wcchip">+' + (m.files.length - 8) + "</span>" : "") + "</div>" : "") + '<div class="wcb">' + esc(m.text).replace(/\n/g, "<br>") + "</div>" + (m.queued ? '<div class="wctag">지금 답이 끝나면 이어서 전달돼요</div>' : m.pid ? '<div class="wctag">' + esc(pname(m.pid)) + "</div>" : "") + "</div>";
    const acts = m.actions && m.actions.length ? '<div class="wcacts">' + m.actions.map((a, k) => '<button class="btn small' + (a.primary ? " primary" : "") + '" data-act="wcAction" data-i="' + i + '" data-k="' + k + '">' + esc(a.label || "열기") + "</button>").join("") + "</div>" : "";
    const docBtn = m.pid && (m.card || (m.text && m.text.length > 280)) ? '<button class="wcdoc" data-act="planDocOpen" data-pid="' + esc(m.pid) + '" title="기획 내용을 읽기 좋은 문서로 보고 바로 고쳐요">' + ico("doc") + '기획안으로 보기</button>' : "";
    const isLong = m.text && (m.text.length > 280 || (m.text.match(/\n/g) || []).length > 5);
    return '<div class="wcm ai">' + (m.card ? cardHtml(m.card) : "") + (m.text ? '<div class="wcb' + (isLong ? " clamp" : "") + '">' + fmtText(m.text) + "</div>" + (isLong ? '<button class="wcmore" data-act="wcMore">펼치기</button>' : "") : "") + acts + docBtn + fileList(m.files) + (m.order ? orderCard(m.pid, m.order) : "") + "</div>";
  }
  // 프로젝트마다 대화를 따로: 지금 지시를 받는 곳(프로젝트 또는 전체)의 대화만 보여 준다
  const threadOf = (m) => m.pid || null;
  const threadMsgs = () => { const t = targetPid(); return CH.msgs.map((m, i) => [m, i]).filter(([m]) => threadOf(m) === t); };
  const threadHtml = () => threadMsgs().map(([m, i]) => msgHtml(m, i)).join("");
  function targetSel() {
    const cp = curPid(), ps = (S.projects || []).slice(0, 40);
    const opt = (v, l) => '<option value="' + esc(v) + '"' + (CH.target === v ? " selected" : "") + ">" + esc(l) + "</option>";
    return '<span class="wctgl">보낼 곳</span><select id="wcTarget" title="지시를 받을 곳 — 프로젝트마다 대화가 따로 쌓여요">' + opt("auto", cp ? "→ " + pname(cp) : "→ 전체 (새 작업 · 파일 찾기)") + opt("new", "→ 새 프로젝트로") +
      ps.filter((p) => p.id !== cp).map((p) => opt(p.id, p.name)).join("") + "</select>";
  }
  // ---------- 오른쪽 패널: 작업 채팅 | 팀 메신저 ----------
  // 고정(📌)이면 늘 펼쳐져 있고, 아니면 일이 생길 때 펼쳐졌다가 한동안 손대지 않으면 저절로 접힌다.
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
  const wide = () => window.innerWidth > 1100;
  CH.pin = store("hfWcPin") === "1" || (store("hfWcPin") === null && wide()); CH.tab = "work"; // 팀 메신저는 하이퍼 메이트 앱에서만 CH.dock = store("hfWcDock") === "bottom" ? "bottom" : "side"; CH.open = CH.pin || store("hfWcOpen") !== "0";
  const tdock = (window.__tdock = Object.assign(document.createElement("div"), { id: "tdock", className: "tdock wcdock" }));
  let idleT = null, hover = false;
  const unread = () => { try { return Object.values(window.TM && TM.unread || {}).reduce((a, b) => a + b, 0); } catch { return 0; } };
  // AI 사용량(리소스)은 채팅이 오른쪽에 펼쳐져 있으면 채팅 아래에 둔다 (왼쪽 메뉴를 가리지 않게)
  const rsHere = () => false; // AI 사용량은 늘 왼쪽 메뉴 맨 아래 한 자리 (채팅을 열고 닫아도 옮겨 다니지 않게)
  window.rsInSide = () => !rsHere();
  let lastRs = null;
  function syncSide() { const r = rsHere(); if (lastRs !== null && r !== lastRs && window.render) { lastRs = r; return setTimeout(() => window.render(), 0); } lastRs = r; }
  // 한 번 펼친 명령창은 사용자가 닫을 때까지 그대로 둔다 — 예전엔 25초 동안 손대지 않으면 저절로 접혀
  // 화면 아래 작은 막대로 내려가 버렸다 (꺼진 것처럼 보임)
  function armIdle() { clearTimeout(idleT); if (CH.open) store("hfWcOpen", "1"); }
  function openPanel(tab) { if (tab) { CH.tab = tab; store("hfWcTab", tab); } CH.open = true; store("hfWcOpen", "1"); paint(); armIdle(); }
  window.wchatOpen = openPanel;
  el.addEventListener("mouseenter", () => { hover = true; });
  el.addEventListener("mouseleave", () => { hover = false; armIdle(); });
  const kickoffPending = () => !!(curPid() && S.cur && S.cur.project && S.cur.project.kickoff);
  function workBody() {
    const ex = kickoffPending() ? ["이 자료로 기획부터 영상까지 쭉 가 줘", "30초 · 16:9로 만들 거야", "기획만 먼저 정리해 줘"] : curPid() ? ["이대로 이어서 진행해줘", "좋음·채택 아닌 이미지 다 지워줘", "기획 바뀌었어, 장면 새 기획에 맞게 정리해줘", "2번 장면 맨 앞으로 옮겨줘", "비율 9:16으로 바꿔줘", "지금 어디까지 됐어?"] : ["오프닝 영상 시안 만들어줘", "share에서 무대 도면 찾아줘", "자료 분석해서 산출물 목록 만들어줘"];
    return '<div class="wctg">' + targetSel() + "</div>" +
      '<div class="wcmsgs" id="wcMsgs">' + (threadMsgs().length ? threadHtml() : '<div class="wcempty"><b>무엇을 만들까요?</b><p>하고 싶은 작업을 편하게 적어 주세요. 플로우 데스크가 단계를 나눠 진행하고, 진행 상황과 확인할 것을 이 창에 알려 드려요. 자료 파일은 끌어다 놓거나 Ctrl+V로 함께 보낼 수 있어요.</p></div>') +
      (CH.busy ? '<div class="wcm ai"><div class="wcb typing"><span></span><span></span><span></span></div></div>' : "") + "</div>" +
      (kickoffPending() ? '<button class="wcdrop" data-act="wcAttach">' + ico("clip") + "<span><b>파일을 여기로 끌어다 놓기</b><em>Ctrl+V 붙여넣기 · PDF · 한글 · 워드 · PPT · 이미지 · 영상 · 도면</em></span></button>" : "") +
      '<div class="wcex">' + ex.map((t) => '<button data-act="wcEx" data-t="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div>" +
      '<div class="wccomp" id="wcComp">' + attHtml() +
      '<textarea id="wcText" rows="2" placeholder="' + (curPid() ? esc(pname(curPid())) + "에 보낼 말을 적어 주세요" : "보낼 말을 적어 주세요 — 예: 오늘 마감 리스트 정리해서 팀에 공유") + '">' + esc(CH.draft || "") + "</textarea>" +
      '<div class="wccr"><button class="ib wcattb" data-act="wcAttach" title="파일 첨부 (여러 개 선택 가능)" aria-label="파일 첨부">' + ico("clip") + "</button>" +
      adEngSel() + '<span class="wchint">Ctrl+V · 끌어다 놓기</span>' +
      '<button class="btn primary small wcsend" data-act="wcSend" title="' + (CH.busy ? "답변 중에도 보낼 수 있어요 — 이어서 전달돼요" : "전송 (Enter)") + '" aria-label="전송">' + ico("send") + "</button></div></div>";
  }
  function attHtml() {
    if (!CH.att.length) return "";
    return '<div class="wcatt">' + CH.att.map((a, i) => '<span class="wcchip">' + (a.thumb ? '<img src="' + esc(a.thumb) + '" alt="">' : ico("clip")) + '<em>' + esc(a.name) + '</em><button data-act="wcAttRm" data-i="' + i + '" aria-label="' + esc(a.name) + ' 빼기">×</button></span>').join("") + "</div>";
  }
  async function addAtt(list) {
    const arr = [...(list || [])].filter(Boolean);
    if (!arr.length) return;
    if (CH.att.length + arr.length > 20) toast("한 번에 20개까지 보낼 수 있어요. 앞의 " + Math.max(0, 20 - CH.att.length) + "개만 넣었어요.", true);
    const take = arr.slice(0, Math.max(0, 20 - CH.att.length));
    const stamp = () => { const d = new Date(), t = (n) => String(n).padStart(2, "0"); return t(d.getHours()) + t(d.getMinutes()) + t(d.getSeconds()); };
    try {
      await busy("첨부 파일 올리는 중…", async () => {
        for (let i = 0; i < take.length; i++) {
          const f = take[i];
          const name = f.name && !/^image\.(png|jpe?g)$/i.test(f.name) ? f.name : "붙여넣기_" + stamp() + (i ? "_" + (i + 1) : "") + ".png";
          const p = await upload(f, name);
          CH.att.push({ name, path: p, thumb: /^image\//.test(f.type || "") ? URL.createObjectURL(f) : "" });
        }
      });
    } catch {}
    CH.open = true; CH.tab = "work"; paint();
    const t = el.querySelector("#wcText"); if (t) t.focus();
  }
  window.wcAddFiles = addAtt;
  // 붙여넣기·끌어다 놓기 (명령창 안에서만)
  el.addEventListener("paste", (e) => {
    if ((CH.open && CH.tab !== "work")) return;
    const fs = []; const dt = e.clipboardData; if (!dt) return;
    for (const f of Array.from(dt.files || [])) fs.push(f);
    if (!fs.length) for (const it of Array.from(dt.items || [])) if (it.kind === "file") { const f = it.getAsFile(); if (f) fs.push(f); }
    if (!fs.length) return;
    e.preventDefault(); e.stopPropagation(); addAtt(fs);
  });
  el.addEventListener("dragover", (e) => { if ((!CH.open || CH.tab === "work") && e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); el.classList.add("dragon"); } });
  el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("dragon"); });
  el.addEventListener("drop", (e) => { el.classList.remove("dragon"); if ((CH.open && CH.tab !== "work") || !e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); addAtt(e.dataTransfer.files); });

  // 아래에 크게: 본문(#main) 아래쪽 절반을 덮는 넓은 창 (본문은 그만큼 아래 여백을 둔다)
  function placeBottom() {
    if (!(CH.open && CH.dock === "bottom")) { el.style.left = el.style.right = el.style.width = el.style.height = ""; return; }
    const m = document.getElementById("main"); if (!m) return;
    const r = m.getBoundingClientRect();
    el.style.left = Math.round(r.left + 14) + "px"; el.style.right = Math.round(window.innerWidth - r.right + 14) + "px"; el.style.width = "auto";
  }
  window.addEventListener("resize", () => placeBottom());
  // 접힌 탭의 캐릭터 상태: 막힘 > 확인 필요 > 작업 중 > 방금 끝남 > 쉬는 중
  const DONE_SEEN = new Map();
  function deskState(sm) {
    const all = Object.values(CH.orders || {}).flat();
    const fix = all.find((o) => o.gate === "fix" || o.status === "멈춤" && Date.now() - (o.ts || 0) < 6 * 3600e3);
    if (fix) return { k: "stuck", mood: "alert", sign: "막혔어요", tip: "작업이 멈췄어요 — 눌러서 확인" };
    if (sm.wait) return { k: "alert", mood: "alert", sign: "확인해 주세요!", tip: "확인을 기다리는 작업 " + sm.wait + "개" };
    if (sm.run || CH.busy) { const g = all.some((o) => o.status === "그리는 중"); return { k: "work", mood: "work", sign: g ? "그리는 중…" : "일하는 중…", tip: "진행 중인 작업 " + (sm.run || 1) + "개" }; }
    const now = Date.now();
    for (const o of all) if (o.status === "완료" && o.ts && now - o.ts < 90000 && !DONE_SEEN.has(o.id)) DONE_SEEN.set(o.id, now);
    for (const [id, t] of DONE_SEEN) if (now - t < 9000) { setTimeout(() => { if (!CH.open) paint(); }, 9200 - (now - t)); return { k: "happy", mood: "happy", sign: "다 됐어요!", tip: "작업이 끝났어요" }; }
    return { k: "idle", mood: "idle", sign: "", tip: "플로우 데스크 펼치기" };
  }
  window.hfCapsRefresh = () => { el.dataset.fk = ""; paint(); };
  document.addEventListener("mousedown", (e) => { if (CH.mini && !el.contains(e.target) && !e.target.closest(".dlg, #dlg, .modal")) { CH.mini = false; paint(); } });
  function miniPanel(runs, pctOf, tl) {
    const tab = CH.miniTab || "work";
    let body = "";
    if (tab === "team") {
      body = hfTeamListHtml(5) + '<button class="btn small hcp-wide" data-act="openOtherApp">하이퍼 메이트에서 답장하기</button>';
    } else {
      const rows = runs.slice(0, 3).map((r) => { const w = ["승인 대기", "확인 필요"].includes(r.o.status); return '<button class="hcp-job' + (w ? " warn" : "") + '" data-act="wcRail" data-t="work"><b>' + esc(pname(r.pid) || "작업") + '</b><span>' + esc(r.o.status) + (w ? " — 눌러서 확인" : "") + '</span>' + (w ? "" : '<i class="hcap-bar"><i style="width:' + Math.max(4, pctOf(r.o)) + '%"></i></i>') + "</button>"; }).join("");
      const last = (CH.msgs || []).slice().reverse().find((m) => m.role !== "user" && m.text);
      body = (rows || '<div class="hcp-empty">진행 중인 작업이 없어요. 아래에 하고 싶은 일을 말로 맡겨 보세요.</div>') +
        (last ? '<div class="hcp-say"><span class="hcp-mav">' + avatarSvg(hfMate().char, "happy") + '</span><p>' + esc(String(last.text).replace(/\s+/g, " ").slice(0, 160)) + "</p></div>" : "");
    }
    const inp = tab === "team" ? "" : '<div class="hcp-in"><textarea id="wcText" rows="1" placeholder="' + esc(hfMate().name) + '에게 말하기…"></textarea><button class="hcp-send" data-act="wcSend" aria-label="보내기"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></div>';
    return hfCapPanel({ tab, tabs: [["work", "작업", runs.filter((r) => ["승인 대기", "확인 필요"].includes(r.o.status)).length || ""], ["team", "팀", tl.unread || ""]], body: '<div class="hcp-scroll">' + body + "</div>" + inp, big: tab === "team" ? "하이퍼 메이트 열기" : "플로우 데스크 크게 열기" });
  }
  function paint() {
    if (window.HF_APP === "factory") {
      const host = document.getElementById("fxAd");
      if (!host) { el.className = "hidden"; return; }
      if (el.parentNode !== host) host.appendChild(el);
      CH.open = true; CH.dock = "side"; CH.tab = "work";
      if (!CH.loaded) { CH.loaded = true; load().then(() => paint()); }
    }
    syncSide();
    document.body.classList.remove("wc-fold");
    if (!visible()) { el.className = "hidden"; document.body.classList.remove("wc-open", "wc-rail"); return; }
    const sm = summary(), un = unread();
    const keepMsgScroll = el.querySelector("#wcMsgs");
    if (tdock.parentNode && !tdock.closest(".hubx")) tdock.remove();
    el.className = "wcd " + (CH.open ? "open" : "rail") + (CH.open && CH.dock === "bottom" ? " bottom" : "");
    document.body.classList.toggle("wc-open", CH.open); document.body.classList.toggle("wc-rail", !CH.open);
    document.body.classList.toggle("wc-bottom", CH.open && CH.dock === "bottom");
    placeBottom(); requestAnimationFrame(placeBottom);
    if (!CH.open && !document.body.classList.contains("phone")) {
      // 접힌 상태(PC): 오른쪽 아래 가장자리의 '플로우 데스크' 손잡이 탭 + 내 캐릭터가 팻말로 상태를 알려 준다. 누르면 다시 올라온다
      el.className = "wcd fold"; document.body.classList.remove("wc-rail"); document.body.classList.add("wc-fold");
      const st = deskState(sm);
      // 메이트 캡슐: 위 줄 = 지금 하는 작업, 아래 줄 = 팀 소식. 누르면 미니 창(작업 · 팀), ⤢ 로 크게
      const mt = hfMate(), tl = hfTeamLine();
      const runs = []; for (const [pid, list] of Object.entries(CH.orders || {})) for (const o of list || []) if (["진행 중", "정리 중", "그리는 중", "순서 대기", "승인 대기", "확인 필요"].includes(o.status)) runs.push({ pid, o });
      const pctOf = (o) => { const st2 = o.steps || []; return st2.length ? Math.round(100 * st2.filter((x) => x.status === "완료").length / st2.length) : 0; };
      const cur = runs.find((r) => !["승인 대기", "확인 필요"].includes(r.o.status)) || runs[0];
      const l1 = st.k === "stuck" ? "작업이 멈췄어요 — 눌러서 확인" : sm.wait ? "확인할 것 " + sm.wait + "개" + (cur ? " · " + pname(cur.pid) : "") : cur ? pname(cur.pid) + " · " + cur.o.status : st.k === "happy" ? "다 됐어요!" : josa(mt.name, "는", "은") + " 쉬는 중";
      const panel = CH.mini ? miniPanel(runs, pctOf, tl) : "";
      const key = [st.k, st.sign, sm.wait, un, mt.char, mt.name, l1, cur ? pctOf(cur.o) : "", tl.text, CH.mini ? "m" + CH.miniTab + (CH.miniTab === "team" ? JSON.stringify(hfTeamRecent(4).map((m) => m.ts)) : JSON.stringify(runs.map((r) => r.o.status + pctOf(r.o))) + (CH.msgs || []).length) : ""].join("|");
      if (el.dataset.fk === key && el.querySelector(".hcap")) return;
      const keepT = el.querySelector("#wcText"), keepV = keepT ? keepT.value : "", hadF = keepT && document.activeElement === keepT;
      el.dataset.fk = key;
      el.classList.toggle("capopen", !!CH.mini);
      el.innerHTML = panel + hfCapsule({ k: st.k, mood: st.mood, l1, l2: tl.text, pct: cur && !sm.wait ? pctOf(cur.o) : null, badge: (sm.wait || 0) + (tl.unread || 0) || "", sign: CH.mini ? "" : st.sign, big: "플로우 데스크 크게 열기" }) +
        (st.k === "happy" && !CH.mini ? '<span class="fdconf"><i></i><i></i><i></i><i></i><i></i><i></i></span>' : "");
      const t = el.querySelector("#wcText");
      if (t) { t.value = keepV; if (hadF) t.focus(); t.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ACT.wcSend(); } if (e.key === "Escape") { CH.mini = false; paint(); } }; }
      const ml = el.querySelector(".hcp-body"); if (ml && CH.miniTab !== "team") ml.scrollTop = ml.scrollHeight;
      return;
    }
    if (!CH.open) {
      // 접힌 상태(휴대폰): 화면 아래에 늘 떠 있는 명령 바 (바로 입력 · 첨부 · 보내기)
      const last = [...CH.msgs].reverse().find((m) => m.role !== "user");
      el.innerHTML = '<div class="wcbtabs"><button class="wcr" data-act="wcRail" data-t="work" title="명령창 펼치기">' + ico("chat") + "<span>명령</span>" + (sm.wait ? '<i class="warn">' + sm.wait + "</i>" : sm.run ? '<i class="run">' + sm.run + "</i>" : "") + "</button>" +
        "</div>" +
        '<div class="wcbar2">' + attHtml() + '<div class="wcbrow"><button class="ib wcattb" data-act="wcAttach" title="파일 첨부 (여러 개)" aria-label="파일 첨부">' + ico("clip") + "</button>" +
        '<textarea id="wcText" rows="1" placeholder="' + (curPid() ? esc(pname(curPid())) + "에 보낼 말 · 파일은 Ctrl+V · 끌어다 놓기" : "AI 디렉터에게 보낼 말 · 파일은 Ctrl+V · 끌어다 놓기") + '">' + esc(CH.draft || "") + "</textarea>" +
        '<button class="btn primary small wcsend" data-act="wcSend" title="' + (CH.busy ? "답변 중에도 보낼 수 있어요 — 이어서 전달돼요" : "전송 (Enter)") + '" aria-label="전송">' + ico("send") + "</button></div>" +
        (last ? '<button class="wclast" data-act="wcRail" data-t="work" title="펼쳐서 보기">' + esc(String(last.text || "").replace(/\s+/g, " ").slice(0, 120)) + "</button>" : "") + "</div>" +
        '<button class="wcr" data-act="wcRail" data-t="" title="펼치기">' + ico("back") + "</button>";
      const t = el.querySelector("#wcText");
      if (t) {
        t.oninput = () => { CH.draft = t.value; };
        t.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ACT.wcSend(); } };
      }
      return;
    }
    const tabs = '<div class="wch"><div class="wctabs"><button class="' + (CH.tab === "work" ? "on" : "") + '" data-act="wcTab" data-t="work"><span class="wcav fd">' + hfLogo(30) + '</span><span class="wcti"><b>플로우 데스크</b><small>● ' + esc(adEngLabel()) + '</small></span>' + (sm.wait ? ' <i class="warn" data-act="wcWaitGo" title="확인을 기다리는 일 ' + sm.wait + '개 — 눌러서 바로 가기 (승인하거나 멈추면 사라져요)">' + sm.wait + "</i>" : "") + "</button>" +
      "</div>" +
      '<button class="ib wcdock" data-act="wcDock" title="' + (CH.dock === "bottom" ? "오른쪽 옆으로 보기" : "화면 아래에 크게 보기") + '">' + (CH.dock === "bottom" ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>' : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/></svg>') + "</button>" +
'<button class="ib' + (CH.pin ? " on" : "") + '" data-act="wcPin" title="' + (CH.pin ? "고정 풀기 (쓰지 않으면 저절로 접혀요)" : "펼친 채로 고정") + '">' + ico("pin") + "</button>" +
      (CH.tab === "work" ? '<button class="ib" data-act="wcClear" title="명령 기록 지우기">' + ico("trash") + "</button>" : "") +
      '<button class="ib" data-act="wcFold" title="접기">' + ico("back") + "</button></div>";
    el.innerHTML = '<div class="wcbox">' + tabs + (CH.tab === "msg" ? '<div class="wcmsg" data-slot="tdock"></div>' : workBody()) + "</div>" + (rsHere() && window.usageHtml ? '<div class="wcres">' + usageHtml() + "</div>" : "");
    if (CH.tab === "msg") {
      const slot = el.querySelector('[data-slot="tdock"]');
      if (tdock.closest(".hubx")) { slot.innerHTML = '<div class="wcempty"><b>팀 메신저</b><p>지금 하이퍼 메이트 화면에 크게 열려 있어요.</p></div>'; return; }
      slot.replaceWith(tdock);
      if (window.TM && TM.state === "on" && TM.me) { if (typeof renderDrawer === "function") renderDrawer(); }
      else tdock.innerHTML = '<div class="wcempty"><b>팀 메신저</b><p>팀에 들어가면 팀원과 대화하고 노크할 수 있어요. 메신저 앱(휴대폰)과 같은 대화예요.</p><button class="btn primary" data-act="wcTeamPick">팀 메신저 들어가기</button></div>';
      return;
    }
    const t = el.querySelector("#wcText");
    t.oninput = () => { CH.draft = t.value; t.style.height = "auto"; t.style.height = Math.min(160, t.scrollHeight) + "px"; };
    t.onfocus = () => clearTimeout(idleT);
    t.onblur = () => { armIdle(); if (CH.pending) { CH.pending = false; setTimeout(() => { if (!typing()) paint(); }, 0); } };
    t.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ACT.wcSend(); } if (e.key === "Escape") { t.blur(); } };
    t.style.height = "auto"; t.style.height = Math.min(160, t.scrollHeight) + "px";
    const sel = el.querySelector("#wcTarget"); if (sel) sel.onchange = () => { CH.target = sel.value; paint(); };
    const box = el.querySelector("#wcMsgs"); if (box) box.scrollTop = box.scrollHeight;
  }
  // 메시지 칸만 다시 (입력 중인 글은 그대로)
  function paintMsgs(bump) {
    if (bump && !CH.open && !CH.pin) { CH.open = true; CH.tab = "work"; paint(); armIdle(); return; }
    if (!visible() || !CH.open || CH.tab !== "work") return paint();
    const box = el.querySelector("#wcMsgs"); if (!box) return paint();
    box.innerHTML = threadMsgs().length || CH.busy ? threadHtml() + (CH.busy ? '<div class="wcm ai"><div class="wcb typing"><span></span><span></span><span></span></div></div>' : "") : box.innerHTML;
    box.scrollTop = box.scrollHeight;
    const w = el.querySelector('.wctabs [data-t="work"]'), sm = summary(); if (w) w.innerHTML = '<span class="wcav fd">' + hfLogo(30) + '</span><span class="wcti"><b>플로우 데스크</b><small>● ' + esc(adEngLabel()) + '</small></span>' + (sm.wait ? ' <i class="warn" data-act="wcWaitGo" title="확인을 기다리는 일 ' + sm.wait + '개 — 눌러서 바로 가기 (승인하거나 멈추면 사라져요)">' + sm.wait + "</i>" : "");
  }
  window.wchatPaint = paint;

  async function useProject(pid) {
    if (!S.cur || S.cur.id !== pid) await openProject(pid);
    HM.pid = pid; try { HM.orders = await call("ad:list", { id: pid }); } catch {} CH.orders[pid] = HM.orders;
  }
  Object.assign(ACT, {
    wcToggle() { if (CH.open) { CH.open = false; store("hfWcOpen", "0"); paint(); } else openPanel(); },
    // 명령창 위치: 오른쪽 옆 ↔ 화면 아래 크게
    wcDock() { CH.dock = CH.dock === "bottom" ? "side" : "bottom"; store("hfWcDock", CH.dock); CH.open = true; paint(); },
    wcFold() { CH.open = false; CH.pin = false; store("hfWcPin", "0"); store("hfWcOpen", "0"); paint(); },
    capToggle() { if (window.HF_WIDGET) return; CH.mini = !CH.mini; if (!CH.miniTab) CH.miniTab = "work"; paint(); if (CH.mini) setTimeout(() => { const t = el.querySelector("#wcText"); if (t) t.focus(); }, 30); },
    capPick() { if (window.HF_WIDGET) return; CH.mini = false; paint(); if (window.hfPickChar) hfPickChar(); },
    capTab(d) { if (window.HF_WIDGET) return; CH.miniTab = d.t; paint(); },
    capBig() { if (window.HF_WIDGET) return; if (CH.mini && CH.miniTab === "team") { CH.mini = false; paint(); return ACT.openOtherApp(); } CH.mini = false; openPanel("work"); },
    capTeam() { if (window.HF_WIDGET) return; ACT.openOtherApp(); },
    wcRail(d) { CH.mini = false; d = Object.assign({}, d, { t: d.t ? "work" : "" }); openPanel(d.t || CH.tab); if ((d.t || CH.tab) === "work") setTimeout(() => { const t = el.querySelector("#wcText"); if (t) t.focus(); }, 30); },
    // 숫자를 누르면 확인을 기다리는 가장 최근 일로 바로 간다
    wcWaitGo() {
      const w = waiting(); if (!w.length) return;
      const { pid, o } = w[0];
      CH.open = true; CH.tab = "work"; CH.target = pid; paint();
      setTimeout(() => { const card = [...el.querySelectorAll("[data-order]")].find((b) => b.dataset.order === o.id); const box = card && card.closest(".wcm"); if (box) { box.scrollIntoView({ block: "center", behavior: "smooth" }); box.classList.add("flash"); setTimeout(() => box.classList.remove("flash"), 1600); } else toast("확인을 기다리는 일: " + (o.text || "").slice(0, 40)); }, 120);
    },
    wcTab(d) { CH.tab = "work"; paint(); armIdle(); },
    wcPin() { CH.pin = !CH.pin; store("hfWcPin", CH.pin ? "1" : "0"); if (CH.pin) CH.open = true; paint(); armIdle(); toast(CH.pin ? "채팅창을 펼친 채로 고정했어요." : "쓰지 않으면 저절로 접혀요."); },
    wcTeamPick() { if (typeof teamPicker === "function") teamPicker(); },
    wcEx(d) { const t = el.querySelector("#wcText"); if (t) { t.value = d.t; CH.draft = d.t; t.focus(); } },
    wcAttach() { const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.onchange = () => addAtt(i.files); i.click(); },
    wcAttRm(d) { const a = CH.att.splice(Number(d.i), 1)[0]; if (a && a.thumb) try { URL.revokeObjectURL(a.thumb); } catch {} paint(); },
    async wcClear() { if (!confirm("명령 기록을 모두 지울까요? (팀 작업 기록은 프로덕션에 그대로 남아요)")) return; CH.msgs = await call("work:clear"); paint(); },
    async wcEngine(d) {
      const e = d && d.e; if (!e) return;
      const model = d.m !== undefined ? d.m : undefined;
      const r = await call("planner:setAdEngine", model !== undefined ? { engine: e, model } : { engine: e }).catch((x) => { toast("바꾸지 못했어요: " + (x.message || x), true); return null; });
      if (!r) return;
      S.settings = Object.assign(S.settings || {}, { adEngine: e }); if (model !== undefined) S.settings.adModel = Object.assign({}, S.settings.adModel || {}, { [e]: model });
      paint();
      toast("플로우 데스크: " + adEngLabel() + (r === "codex" ? " (ChatGPT Codex 로그인이 필요해요)" : r === "gemini" ? " (Gemini 창 로그인이 필요해요)" : ""));
      if (typeof GEN !== "undefined") { GEN.planner = await call("planner:status").catch(() => GEN.planner); if (typeof render === "function") render(); }
    },
    // 채팅창에서 AI · 모델 고르기
    wcEngMenu() {
      const cur = adEngNow(), curM = adModelNow(cur);
      const col = (e) => '<div class="engcol' + (e === cur ? " on" : "") + '"><b>' + AD_ENG[e] + "</b>" + AD_MODELS[e].map(([m, l]) => '<button class="engm' + (e === cur && m === curM ? " on" : "") + '" data-e="' + e + '" data-m="' + esc(m) + '">' + esc(l) + "</button>").join("") +
        (e !== "gemini" ? '<button class="engm ghost" data-e="' + e + '" data-custom="1">직접 입력…</button>' : "") + "</div>";
      const m = dialogBox('<h3>플로우 데스크 AI · 모델</h3><p class="muted">고른 AI와 모델로 채팅 지시를 이해하고 진행해요. 기획 담당(기획안·장면)은 설정 › AI 연결에서 따로 정해요.</p><div class="engcols">' + Object.keys(AD_ENG).map(col).join("") + '</div><div class="row end"><button class="btn" id="emNo">닫기</button></div>');
      $("#emNo", m).onclick = closeDialog;
      m.querySelectorAll(".engm").forEach((b) => (b.onclick = async () => {
        let mm = b.dataset.m || "";
        if (b.dataset.custom) { const t = await askText(AD_ENG[b.dataset.e] + " 모델 이름", adModelNow(b.dataset.e), "예: " + (b.dataset.e === "codex" ? "gpt-5.6-sol" : "claude-opus-5-5")); if (t == null) return; mm = t; }
        closeDialog(); ACT.wcEngine({ e: b.dataset.e, m: mm });
      }));
    },
    async wcSend() {
      const t = el.querySelector("#wcText"); const text = (t ? t.value : "").trim(); if (!text && !CH.att.length) return;
      const pid = targetPid();
      const files = CH.att.map((a) => ({ name: a.name, path: a.path }));
      const um = { role: "user", text: text || "첨부한 파일 확인해 줘", pid, files };
      CH.draft = ""; CH.att.forEach((a) => { if (a.thumb) try { URL.revokeObjectURL(a.thumb); } catch {} }); CH.att = []; if (!CH.mini) CH.open = true; CH.tab = "work"; if (t) t.value = "";
      // 답변을 기다리는 중에도 막지 않는다 — 덧붙인 말은 화면에 바로 보이고, 지금 답이 끝나면 이어서 전달된다
      // 프로젝트마다 따로 돈다: 다른 프로젝트의 답을 기다리지 않는다. 같은 프로젝트에 덧붙인 말만 그 답이 끝나면 이어서 전달
      const key = pid || "_"; CH.inflight = CH.inflight || {}; CH.queues = CH.queues || {};
      const allQueued = () => Object.values(CH.queues).flat().map((q) => q.um);
      if (CH.inflight[key]) { um.queued = true; (CH.queues[key] = CH.queues[key] || []).push({ pid, text, files, um }); CH.msgs.push(um); paint(); const n = el.querySelector("#wcText"); if (n) n.focus(); return; }
      CH.inflight[key] = true;
      CH.msgs.push(um); CH.busy = true; paint(); clearTimeout(idleT);
      { const n = el.querySelector("#wcText"); if (n) n.focus(); }
      let job = { pid, text, files };
      while (job) {
        try {
          const msgs = await call("work:send", { pid: job.pid, text: job.text, files: job.files, logs: (GEN.log || []).slice(-30) });
          // 다른 프로젝트에 보낸 말이 아직 답을 기다리는 중이면 그것도 화면에 남겨 둔다
          const pend = CH.msgs.filter((m) => m.role === "user" && !m.id && !m.queued && (m.pid || "_") !== key && CH.inflight[m.pid || "_"] && !msgs.some((x) => x.role === "user" && x.text === m.text && (x.pid || null) === (m.pid || null)));
          CH.msgs = msgs.concat(pend, allQueued()); // 아직 안 보낸 덧붙인 말은 계속 보이게
          const last = msgs[msgs.length - 1];
          if (last && last.pid && last.order) { try { CH.orders[last.pid] = await call("ad:list", { id: last.pid }); } catch {} }
          if (S.cur && last && last.pid === S.cur.id && S.cur.project && S.cur.project.kickoff) { try { const d = await call("project:read", { id: S.cur.id }); if (d && d.project) { S.cur.project = d.project; render(); } } catch {} }
          if (last && last.opened) { S.projects = await call("projects:list").catch(() => S.projects); if (!S.cur || S.cur.id !== last.opened || S.view !== "project") { if (typing() && (CH.draft || "").trim()) toast("프로젝트가 준비됐어요. 입력을 마치면 채팅의 '열기'로 들어가요."); else await openProject(last.opened).catch(() => {}); } }
        } catch (e) { CH.msgs.push({ role: "assistant", text: "처리하지 못했어요: " + (e.message || e) }); }
        // 기다리는 동안 덧붙인 말이 있으면 한 번에 묶어 이어서 보낸다
        const q = (CH.queues[key] || []).splice(0);
        if (q.length) {
          const qt = q.map((x) => x.text).filter(Boolean);
          job = { pid: q[q.length - 1].pid, text: (qt.length > 1 ? "(앞 답변 중에 덧붙인 말)\n" + qt.map((x) => "· " + x).join("\n") : qt[0] || ""), files: q.flatMap((x) => x.files || []) };
          CH.msgs = CH.msgs.filter((m) => !m.queued).concat([{ role: "user", text: job.text || "첨부한 파일 확인해 줘", pid: job.pid, files: job.files }]);
          paint();
        } else job = null;
      }
      delete CH.inflight[key]; CH.busy = Object.keys(CH.inflight).length > 0; CH.open = true; paint(); if (!CH.busy) armIdle();
      const n = el.querySelector("#wcText"); if (n && !typing() && !(window.userBusyTyping && userBusyTyping(n))) n.focus();
    },
    wcExpand(d, el) { if (el) el.classList.toggle("open"); },
    wcMore(d, el) { const b = (el || (window.event && window.event.target)); const btn = b && b.closest ? b.closest(".wcmore") : null; const box = btn && btn.previousElementSibling; if (!box) return; const on = box.classList.toggle("clamp"); btn.textContent = on ? "펼치기" : "접기"; },
    async wcOpen(d) { await openProject(d.pid); },
    async wcDraw(d) { await useProject(d.pid); await ACT.adDraw({ order: d.order }); CH.orders[d.pid] = HM.orders; paint(); },
    // 막힘 해결: 허락하면 앱이 고치고 막힌 단계부터 이어서 한다
    async wcFix(d) {
      await useProject(d.pid);
      const o = (CH.orders[d.pid] || []).find((x) => x.id === d.order) || {};
      let file;
      if (o.fix && o.fix.pick) { file = await call("dialog:pickApp", { title: o.fix.pick === "ae" ? "애프터 이펙트 실행 파일 고르기 (AfterFX.exe)" : "포토샵 실행 파일 고르기 (Photoshop.exe)" }).catch(() => null); if (!file) return toast("프로그램 위치를 고르지 않았어요.", true); }
      try { CH.orders[d.pid] = await call("ad:fix", { id: d.pid, orderId: d.order, action: "go", file }); toast("고치고 이어서 할게요."); } catch (e) { toast(e.message || String(e), true); }
      paint();
    },
    async wcEditPs(d) { try { CH.orders[d.pid] = await call("ad:editRun", { id: d.pid, orderId: d.order, mode: "ps" }); toast("포토샵 자동 분리로 진행할게요."); } catch (e) { toast(e.message || String(e), true); } paint(); },
    async wcReadPick(d) { try { await useProject(d.pid); CH.orders[d.pid] = await call("ad:gate", { id: d.pid, orderId: d.order, action: "approve", pick: Number(d.k) || 0 }); toast("고른 방향으로 기획을 시작해요."); } catch (e) { toast(e.message || String(e), true); } paint(); },
    async wcFixSkip(d) { try { CH.orders[d.pid] = await call("ad:fix", { id: d.pid, orderId: d.order, action: "skip" }); } catch (e) { toast(e.message || String(e), true); } paint(); },
    async wcSkip(d) { await useProject(d.pid); await ACT.adSkip({ order: d.order }); CH.orders[d.pid] = HM.orders; paint(); },
    async wcGate(d) { await useProject(d.pid); if (window.autoGate) await window.autoGate(d.pid, d.order); CH.orders[d.pid] = await call("ad:list", { id: d.pid }); paint(); },
    async wcScenario(d) { if (await window.scenarioGate(d.pid, d.order)) { CH.orders[d.pid] = await call("ad:list", { id: d.pid }); paint(); } },
    async wcGateText(d) { CH.orders[d.pid] = await call("ad:gate", { id: d.pid, orderId: d.order, action: "approve" }); paint(); toast("기획 확인 — 스타일 방향과 장면을 정리할게요."); },
    // 기획안을 앱 안에서 문서처럼 보기 (파일은 00_plan에 따로 저장돼 있음)
    async wcPlanDoc(d) {
      const o = (CH.orders[d.pid] || []).concat((window.HM && HM.orders) || []).find((x) => x.id === d.order); if (!o || !o.planDoc) return;
      const p = o.planDoc, li = (a) => (a || []).filter(Boolean);
      const sc = li(p.scenes).map((x, i) => '<article class="pdsc"><div class="pdn">' + String(i + 1).padStart(2, "0") + '</div><div class="grow"><h3>' + esc(x.title || "장면 " + (i + 1)) + (x.seconds ? ' <span class="muted">' + esc(x.seconds) + "초</span>" : "") + "</h3>" +
        (x.content ? "<p>" + esc(x.content) + "</p>" : "") + (x.visual ? '<p class="pdk"><b>이미지</b>' + esc(x.visual) + "</p>" : "") + (x.motion ? '<p class="pdk"><b>움직임</b>' + esc(x.motion) + "</p>" : "") + "</div></article>").join("");
      const m = dialogBox('<div class="plandoc"><div class="pdhead"><span class="pdtag">기획안</span><h1>' + esc(p.title || pname(d.pid)) + "</h1>" + (p.logline ? '<p class="pdlog">' + esc(p.logline) + "</p>" : "") + "</div>" +
        (p.concept || p.tone ? '<div class="pdgrid">' + (p.concept ? '<section><h4>콘셉트</h4><p>' + esc(p.concept) + "</p></section>" : "") + (p.tone ? '<section><h4>톤</h4><p>' + esc(p.tone) + "</p></section>" : "") + "</div>" : "") +
        '<h4 class="pdsh">장면 구성 · ' + li(p.scenes).length + "개</h4>" + sc +
        (li(p.questions).length ? '<div class="pdq"><h4>확인할 것</h4><ul>' + li(p.questions).map((q) => "<li>" + esc(q) + "</li>").join("") + "</ul></div>" : "") +
        '<div class="row end pdfoot"><button class="btn ghost" id="pdFile">' + ico("folder") + '파일로 열기</button><button class="btn" id="pdNo">닫기</button></div></div>', "wide");
      $("#pdNo", m).onclick = closeDialog;
      $("#pdFile", m).onclick = async () => { await useProject(d.pid); ACT.openPath({ path: projPath(p.file) }); };
    },
    async wcGateVideo(d) { CH.orders[d.pid] = await call("ad:gate", { id: d.pid, orderId: d.order, action: "approve" }); paint(); toast("영상 만들기를 시작해요."); },
    async wcGatePicked(d) { CH.orders[d.pid] = await call("ad:gate", { id: d.pid, orderId: d.order, action: "picked" }); paint(); },
    async wcGatePickOpen(d) { await useProject(d.pid); S.view = "project"; ACT.tab({ tab: "pick" }); },
    async wcGateStop(d) { if (!confirm("여기서 멈출까요? 지금까지 만든 것은 그대로 남아요.")) return; CH.orders[d.pid] = await call("ad:gate", { id: d.pid, orderId: d.order, action: "cancel" }); paint(); },
    async wcRetry(d) { await useProject(d.pid); await ACT.adRetry({ order: d.order }); CH.orders[d.pid] = HM.orders; paint(); },
    async wcAction(d) { const m = CH.msgs[Number(d.i)]; const a = m && m.actions && m.actions[Number(d.k)]; if (!a) return; if (m.pid && (!S.cur || S.cur.id !== m.pid)) await openProject(m.pid); if (typeof runAction === "function") runAction(a); },
    async wcFileOpen(d) { try { await call("share:open", { path: d.p }); } catch (e) { toast(e.message, true); } },
    async wcFileReveal(d) { try { await call("share:reveal", { path: d.p }); } catch (e) { toast(e.message, true); } },
  });

  // 소식이 오면 다시 그린다
  const oAd = window.onAdEvent;
  window.onAdEvent = (d) => { if (oAd) oAd(d); if (d && d.project && (CH.orders[d.project] || CH.msgs.some((m) => m.pid === d.project))) call("ad:list", { id: d.project }).then((os) => { const before = summary().wait; CH.orders[d.project] = os; paintMsgs(summary().wait > before); }).catch(() => {}); };
  // 하이퍼 메이트: 하이퍼 플로우 쪽 진행 소식을 몇 초마다 받아 온다
  if (window.HF_APP === "factory") setInterval(() => { if (document.getElementById("fxAd") && !CH.busy) { window.onWchatEvent(); const pids = Object.keys(CH.orders); pids.forEach((p) => call("ad:list", { id: p }).then((os) => { CH.orders[p] = os; }).catch(() => {})); } }, 3000);
  // 답을 기다리는 중이어도 다른 프로젝트 소식은 바로 반영 — 아직 서버에 안 들어간 내 말·덧붙인 말은 남겨 둔다
  window.onWchatEvent = () => { call("work:history").then((a) => { const loc = CH.busy ? CH.msgs.filter((m) => m.role === "user" && !m.id && !a.some((x) => x.role === "user" && x.text === m.text && (x.pid || null) === (m.pid || null))) : []; const more = a.length > CH.msgs.length - loc.length; CH.msgs = a.concat(loc); paintMsgs(more); }).catch(() => {}); };
  // 메신저: 대화 열기는 오른쪽 패널의 메신저 칸에서
  if (typeof window.teamOpen === "function") { const _to = window.teamOpen; window.teamOpen = function (k) { if (visible()) { CH.open = true; CH.tab = "msg"; paint(); } return _to.apply(this, arguments); }; }
  const _te = window.onTeamEvent;
  window.onTeamEvent = (d) => { const r = _te ? _te(d) : undefined; if (visible() && !CH.open) paint(); else if (visible() && CH.open && CH.tab === "work") { const b = el.querySelector('.wctabs [data-t="msg"]'), un = unread(); if (b) b.innerHTML = "팀 메신저" + (un ? " <i>" + un + "</i>" : ""); } if (d && d.ev === "welcome" && CH.tab === "msg") paint(); return r; };
  const oRender = window.render;
  // 채팅을 입력하는 중에는 다른 화면이 바뀌어도 입력칸을 다시 그리지 않는다 (글자 · 한글 조합 · 커서 그대로) — 말 목록만 새로
  const typing = () => { const t = document.activeElement; return !!(t && t.id === "wcText" && el.contains(t)); };
  window.chatTyping = typing;
  window.render = function () { const r = oRender.apply(this, arguments); if (typing()) { CH.pending = true; if (CH.open && CH.tab === "work") { const box = el.querySelector("#wcMsgs"); if (box) { const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40; box.innerHTML = threadHtml() + (CH.busy ? '<div class="wcm ai"><div class="wcb typing"><span></span><span></span><span></span></div></div>' : ""); if (atEnd) box.scrollTop = box.scrollHeight; } } } else paint(); return r; };
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && visible()) { const a = document.activeElement; if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return; e.preventDefault(); openPanel("work"); el.querySelector("#wcText").focus(); }
  });
  load().then(() => { paint(); armIdle(); });
})();
