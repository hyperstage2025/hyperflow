/* 시작 준비 — 필요한 프로그램은 앱이 알아서 설치하고, 사용자는 로그인만 한다 */
/* global S, ACT, $, esc, ico, btn, call, toast, render, main, refreshAll, closeDialog */

const START = { st: null, msg: "", autoTried: false, needCode: false, claudeBusy: false, codexBusy: false, flowBusy: false, timer: null, defWs: "" };
const IS_MAC_APP = /Mac/i.test(navigator.platform || "");

window.onProgressText = (t) => { if (S.view === "start" || !S.settings.setupDone) { START.msg = t; const el = $("#stMsg"); if (el) el.textContent = t; } };
window.onSetupEvent = (d) => {
  if (d.claudeNeedCode) { START.needCode = true; if (isStart()) render(); }
};
const isStart = () => !S.settings.workspace || !S.settings.setupDone || S.view === "start";

async function startRefresh() {
  try { START.st = await call("setup:status"); } catch { /* call shows the error */ }
  if (isStart()) render();
}
// 처음 들어오면 상태를 읽고, 없는 도구는 바로 자동 설치
function startTick() {
  if (!START.st && !START.loading) { START.loading = true; startRefresh().then(() => { START.loading = false; autoInstall(); }); }
  if (!START.defWs && !S.settings.workspace) call("setup:defaultWorkspace").then((p) => { START.defWs = p; if (isStart()) render(); }).catch(() => {});
  clearInterval(START.timer);
  START.timer = setInterval(() => {
    if (!isStart()) return clearInterval(START.timer);
    if (!START.claudeBusy && !(START.st && START.st.busy)) call("setup:status").then((st) => { START.st = st; if (isStart() && !document.activeElement.matches("input")) render(); }).catch(() => {});
  }, 5000);
}
async function autoInstall(force) {
  const st = START.st;
  if (!st || (START.autoTried && !force)) return;
  START.autoTried = true;
  if (st.claude.found && st.codex.found) return;
  START.msg = "필요한 프로그램을 자동으로 설치하는 중입니다… (1~3분)";
  START.st.busy = st.claude.found ? "codex" : "claude";
  render();
  try {
    const r = await call("setup:auto", { codex: true });
    START.st = r;
    if (r.errors && r.errors.claude) toast("Claude Code 설치 실패: " + r.errors.claude, true);
    if (r.errors && r.errors.codex) toast("ChatGPT 도구 설치 실패: " + r.errors.codex + " (ChatGPT는 선택이라 건너뛰어도 됩니다)", true);
  } catch {}
  START.msg = "";
  render();
}

function stepCard(n, done, title, sub, body, optional) {
  return '<div class="stc' + (done ? " done" : "") + '"><div class="stn">' + (done ? ico("check") : n) + "</div>" +
    '<div class="stb"><div class="sth"><b>' + title + "</b>" + (optional ? '<span class="pill">선택</span>' : "") + (done ? '<span class="pill ok">완료</span>' : "") + "</div>" +
    '<p class="muted">' + sub + "</p>" + body + "</div></div>";
}

function viewStart() {
  const st = START.st;
  const ws = S.settings.workspace;
  const loading = !st;
  const c = st ? st.claude : {}, x = st ? st.codex : {}, f = st ? st : {};
  const installing = st && st.busy;

  const wsCard = stepCard(1, !!ws, "작업 폴더", "프로젝트와 프리셋을 저장할 폴더입니다. 팀이 함께 쓰려면 공유 폴더를 고르세요.",
    ws ? '<div class="row"><code class="grow">' + esc(ws) + "</code>" + btn("바꾸기", "chooseWorkspace", { cls: "small ghost" }) + "</div>"
      : '<div class="row">' + (START.defWs ? btn("기본 폴더 사용", "startDefaultWs", { cls: "primary" }) + '<code class="grow">' + esc(START.defWs) + "</code>" : "") + btn("다른 폴더 고르기", "chooseWorkspace", {}) + "</div>");

  if (START.inbox == null) { START.inbox = ""; call("drop:inboxDir").then((d) => { START.inbox = d || ""; if (isStart()) render(); }).catch(() => {}); }
  const inboxCard = stepCard(2, !!START.inbox, "받은 파일 폴더", "팀원이 상자·채팅으로 보낸 파일이 모두 이 폴더 한 곳에 저장돼요. 받을 때마다 새 폴더를 만들지 않아요.",
    '<div class="row"><code class="grow">' + esc(START.inbox || "…") + "</code>" + btn("다른 폴더 고르기", "inboxPick", { cls: "small ghost" }) + "</div>");
  const chromeOk = st && st.chrome;
  const flowCard = stepCard(3, !!(st && st.flowSignedIn), "Google 로그인 — Flow 이미지 생성", "이미지는 Google Flow(나노바나나 2.1)에서 만듭니다. 하이퍼 플로우 전용 Flow 창이 열리면 구글 계정으로 로그인하세요.",
    loading ? "" : !chromeOk ? '<div class="note err">Google Chrome이 필요합니다.</div><div class="row">' + btn("Chrome 받기", "startChrome", { cls: "primary", ic: "arrow" }) + btn("설치했어요", "startRecheck", { cls: "ghost" }) + "</div>"
      : '<div class="row">' + btn(st.flowSignedIn ? "Flow 창 다시 열기" : "Google 로그인", "startFlow", { cls: st.flowSignedIn ? "ghost" : "primary", ic: "arrow" }) +
        (st.flowSignedIn ? "" : '<span class="muted">로그인한 뒤 Flow 첫 화면이 보이면 자동으로 완료됩니다.</span>') + "</div>");

  const claudeBody = loading ? "" : !c.found
    ? (installing === "claude" ? '<div class="row"><span class="spin"></span><span class="muted">Claude Code를 자동으로 설치하고 있습니다…</span></div>' : '<div class="row">' + btn("자동 설치", "startInstall", { cls: "primary" }) + "</div>")
    : c.loggedIn ? '<div class="muted">' + (c.email ? esc(c.email) + " 계정으로 " : "") + "로그인됨</div>"
    : '<div class="row">' + btn(START.claudeBusy ? "브라우저에서 로그인 중…" : "Claude 로그인", "startClaude", { cls: "primary", ic: "arrow" }) + (START.claudeBusy ? btn("취소", "startClaudeCancel", { cls: "small ghost" }) : "") + "</div>" +
      (START.needCode ? '<div class="codebox"><p class="muted">브라우저에 나온 인증 코드를 복사해서 붙여 넣으세요.</p><div class="row"><input id="stCode" class="grow" placeholder="코드 붙여넣기" autocomplete="off">' + btn("확인", "startClaudeCode", { cls: "primary" }) + "</div></div>" : "");
  const claudeCard = stepCard(4, !!(c.found && c.loggedIn), "Claude 로그인", "Claude 구독(Pro/Max)이 있으면 기획·장면 만들기·플로우 데스크을 Claude가 맡아요. API 요금은 따로 들지 않아요. 없으면 건너뛰세요.", claudeBody, true);

  const codexBody = loading ? "" : !x.found
    ? (installing ? '<div class="row"><span class="spin"></span><span class="muted">ChatGPT 연결 도구를 자동으로 설치하고 있습니다…</span></div>' : '<div class="row">' + btn("자동 설치", "startInstall", {}) + "</div>")
    : x.loggedIn ? '<div class="muted">' + (x.account ? esc(x.account) + " 계정으로 " : "") + "로그인됨</div>"
    : '<div class="row">' + btn(START.codexBusy ? "브라우저에서 로그인 중…" : "ChatGPT 로그인", "startCodex", { ic: "arrow" }) + "</div>";
  const codexCard = stepCard(5, !!(x.found && x.loggedIn), "ChatGPT 로그인", "ChatGPT 구독이 있으면 기획·장면 만들기·플로우 데스크이나 이미지(GPT Image) 도구로 쓸 수 있어요. 없으면 건너뛰세요.", codexBody, true);

  // 기획·채팅 AI: 쓸 수 있는 구독에 맞춰 자동으로 정해지고, 여기서 바로 바꿀 수 있다
  const E = (st && st.engine) || {}, EN = { claude: "Claude", codex: "ChatGPT", gemini: "Gemini" };
  const can = { claude: !!(c.found && c.loggedIn !== false), codex: !!x.loggedIn, gemini: !!(st && st.flowSignedIn) };
  const engNow = E.planner || (S.settings && S.settings.plannerEngine) || "claude";
  const engBody = loading ? "" : '<div class="engpick">' + ["claude", "codex", "gemini"].map((k) => '<button class="engopt' + (engNow === k ? " on" : "") + '" data-act="startEngine" data-e="' + k + '"><b>' + EN[k] + "</b><span>" + (can[k] ? (k === "gemini" ? "구글 계정으로 사용 가능" : "로그인됨 · 사용 가능") : k === "gemini" ? "구글(Flow) 로그인 후 사용" : "로그인 필요") + "</span></button>").join("") + "</div>" +
    '<p class="muted small">' + (E.picked ? "직접 고른 AI를 씁니다." : E.auto ? "이 PC에서 쓸 수 있는 구독을 보고 " + EN[E.auto] + "로 자동으로 맞췄어요. 나중에 설정이나 플로우 데스크창에서 언제든 바꿀 수 있어요." : "Claude·ChatGPT 중 하나에 로그인하거나, 구글(Flow) 로그인만 해도 Gemini로 시작할 수 있어요.") + "</p>";
  const engCard = stepCard(6, !!(E.planner && can[E.planner]), "기획·채팅 AI", "장면 만들기, 기획, 플로우 데스크을 맡을 AI예요. 구독 중인 서비스를 기본으로 씁니다.", engBody);

  const ready = ws && st && st.flowSignedIn && (c.loggedIn || x.loggedIn || (st.engine && st.engine.planner === "gemini"));
  return '<div class="start">' + (S.settings.setupDone ? '<button class="btn ghost small" data-nav="settings">' + ico("back") + "설정으로</button>" : "") + '<h1>시작 준비</h1><p class="sub">필요한 프로그램은 하이퍼 플로우가 알아서 설치합니다. 아래 로그인만 해 주세요.</p>' +
    '<div class="stmsg" id="stMsg">' + esc(START.msg || "") + "</div>" +
    (loading ? '<div class="card row"><span class="spin"></span><span class="muted">이 컴퓨터의 상태를 확인하는 중…</span></div>' : "") +
    wsCard + inboxCard + flowCard + claudeCard + codexCard + engCard +
    '<div class="row spread stfoot"><span class="muted">' + (ready ? "준비가 끝났습니다." : "나중에 해도 됩니다. 왼쪽 메뉴 [시작 준비]에서 언제든 다시 열 수 있습니다.") + "</span>" +
    '<div class="row">' + btn("상태 새로고침", "startRecheck", { cls: "ghost", ic: "refresh" }) + btn(ready ? "시작하기" : "이대로 시작하기", "startDone", { cls: "primary", title: ready ? "" : "남은 로그인은 나중에 설정 › AI 연결에서 해도 돼요" }) + "</div></div></div>";
}

Object.assign(ACT, {
  async startEngine(d) {
    const e = d.e, EN = { claude: "Claude", codex: "ChatGPT", gemini: "Gemini" };
    try {
      await call("planner:setEngine", { engine: e }); await call("planner:setAdEngine", { engine: e });
      S.settings = Object.assign(S.settings || {}, { plannerEngine: e, adEngine: e, enginePicked: true });
      if (START.st) START.st.engine = Object.assign({}, START.st.engine, { planner: e, ad: e, picked: true });
      toast(EN[e] + "가 기획·장면 만들기·플로우 데스크을 맡아요."); render();
    } catch (x) { toast(x.message || String(x), true); }
  },
  async startDefaultWs() {
    S.settings = await call("settings:setWorkspace", { folder: START.defWs, create: true });
    await refreshAll(); render();
  },
  startChrome() { call("shell:url", { url: "https://www.google.com/chrome/" }); },
  async startRecheck() { START.st = null; render(); await startRefresh(); },
  async startInstall() { if (!START.st) START.st = await call("setup:status"); await autoInstall(true); },
  async startFlow() {
    START.flowBusy = true;
    try { START.st = await call("setup:flowLogin"); toast("Flow 창을 열었습니다. 그 창에서 구글 계정으로 로그인하세요."); } catch {}
    START.flowBusy = false; render();
  },
  async startClaude() {
    if (START.claudeBusy) return;
    START.claudeBusy = true; START.needCode = false; render();
    toast("브라우저가 열립니다. Claude 계정으로 로그인하고 '승인'을 눌러 주세요.");
    try { START.st = await call("setup:claudeLogin"); toast("Claude 로그인 완료"); } catch {}
    START.claudeBusy = false; START.needCode = false; START.msg = ""; render();
  },
  async startClaudeCode() {
    const v = ($("#stCode") || {}).value || "";
    if (!v.trim()) return toast("코드를 붙여 넣으세요.", true);
    await call("setup:claudeCode", { code: v });
    START.needCode = false; render();
  },
  async startClaudeCancel() { await call("setup:claudeCancel"); START.claudeBusy = false; START.needCode = false; render(); },
  async startCodex() {
    if (START.codexBusy) return;
    START.codexBusy = true; render();
    toast("브라우저가 열립니다. ChatGPT 계정으로 로그인하세요.");
    try { await call("codex:login"); START.st = await call("setup:status"); toast("ChatGPT 로그인 완료"); } catch {}
    START.codexBusy = false; START.msg = ""; render();
  },
  async startDone() {
    // 다 끝나지 않아도 시작할 수 있다: 작업 폴더를 안 골랐으면 기본 폴더로 정하고 시작
    if (!S.settings.workspace) { try { if (ACT.startDefaultWs) await ACT.startDefaultWs(); } catch {} S.settings = await call("settings:get").catch(() => S.settings); if (!S.settings.workspace) return toast("작업 폴더를 정하지 못했어요. [다른 폴더 고르기]로 골라 주세요.", true); }
    await call("setup:finish");
    S.settings = await call("settings:get");
    S.view = "projects";
    await refreshAll().catch(() => {});
    render();
  },
});
