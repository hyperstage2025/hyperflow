// ---------- AI 도우미: a chat panel available everywhere ----------
// Talks to the planner engine (Claude Code or ChatGPT via Codex) with the app's live state, recent work log
// and the latest Flow diagnostics (screenshot + page info). Suggested actions come back as buttons.
const AS = { open: false, msgs: [], busy: false, pid: null };

Object.assign(ICON, {
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
});

function mdLite(t) {
  return esc(t)
    .replace(/```([\s\S]*?)```/g, (m, c) => "<pre>" + c.replace(/^\w*\n/, "") + "</pre>")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/^#{1,4} (.+)$/gm, "<b>$1</b>")
    .replace(/^\s*[-*] (.+)$/gm, "• $1")
    .replace(/\n/g, "<br>");
}

function assistShell() {
  if ($("#assist")) return;
  const p = document.createElement("aside");
  p.id = "assist"; p.className = "assist hidden";
  document.body.appendChild(p);
}

function quickChips() {
  const inProj = S.view === "project" && S.cur;
  const qs = inProj
    ? ["지금 상태를 요약해줘", "왜 생성이 안 돼?", "마지막 오류 원인이 뭐야?", "다음에 뭘 하면 돼?"]
    : ["하이퍼 플로우 사용 순서 알려줘", "Flow 연결은 어떻게 해?"];
  return '<div class="aschips">' + qs.map((q) => '<button data-q="' + esc(q) + '">' + esc(q) + "</button>").join("") +
    (inProj ? '<button data-a="check">' + ico("refresh") + "Flow 점검 실행</button>" : "") + "</div>";
}

function actionBtns(m, i) {
  if (!m.actions || !m.actions.length) return "";
  return '<div class="asacts">' + m.actions.map((a, k) => '<button class="btn small" data-ai="' + i + '" data-ak="' + k + '">' + esc(a.label || ({ open: "열기", check: "Flow 점검 실행", set_prompt: "이 프롬프트로 바꾸기", run: "다시 생성", tidy: "겹친 장면 정리" }[a.type] || a.type)) + "</button>").join("") + "</div>";
}

function renderAssist() {
  const p = $("#assist");
  if (!p) return;
  p.classList.toggle("hidden", !AS.open);
  if (!AS.open) return;
  const eng = GEN.planner && GEN.planner.engine === "codex" ? "ChatGPT" : "Claude";
  const where = S.view === "project" && S.cur ? S.cur.project.name : "프로젝트 밖";
  const msgs = AS.msgs.map((m, i) => '<div class="am ' + m.role + '"><div class="ab">' + (m.role === "assistant" ? mdLite(m.text) : esc(m.text).replace(/\n/g, "<br>")) + "</div>" + (m.role === "assistant" ? actionBtns(m, i) : "") + "</div>").join("");
  p.innerHTML = '<div class="ash"><div><b>AI 도우미</b><div class="muted">' + esc(where) + " · " + eng + "가 답합니다</div></div>" +
    '<div class="row"><button class="ib" id="asClear" title="대화 지우기">' + ico("trash") + '</button><button class="ib" id="asClose" title="닫기">' + ico("x") + "</button></div></div>" +
    '<div class="asbody" id="asBody">' + (msgs || '<div class="asempty"><b>무엇이든 물어보세요</b><p class="muted">지금 앱 상태, 작업 기록, Flow 실패 화면(진단 기록)을 보고 답합니다. 생성이 안 될 때 원인을 묻거나 프롬프트 수정을 부탁할 수 있습니다.</p></div>') +
    (AS.busy ? '<div class="am assistant"><div class="ab typing"><span></span><span></span><span></span></div></div>' : "") + "</div>" +
    quickChips() +
    '<div class="asin"><textarea id="asText" rows="2" placeholder="예: 3막이 왜 실패했어? / 이 컷 프롬프트를 더 어둡게 바꿔줘"></textarea><button class="btn primary" id="asSend"' + (AS.busy ? " disabled" : "") + ">" + ico("send") + "</button></div>";
  const body = $("#asBody"); body.scrollTop = body.scrollHeight;
  $("#asClose").onclick = () => toggleAssist(false);
  $("#asClear").onclick = async () => { if (!confirm("이 프로젝트의 대화 기록을 지울까요?")) return; AS.msgs = await call("assist:clear", { id: S.cur && S.cur.id }); renderAssist(); };
  $("#asSend").onclick = () => sendAssist($("#asText").value);
  $("#asText").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendAssist(e.target.value); } };
  p.querySelectorAll(".aschips [data-q]").forEach((b) => (b.onclick = () => sendAssist(b.dataset.q)));
  const chk = p.querySelector('.aschips [data-a="check"]'); if (chk) chk.onclick = () => runAction({ type: "check" });
  p.querySelectorAll("[data-ai]").forEach((b) => (b.onclick = () => runAction(AS.msgs[Number(b.dataset.ai)].actions[Number(b.dataset.ak)])));
}

async function toggleAssist(open) {
  AS.open = open;
  const pid = S.cur && S.view === "project" ? S.cur.id : null;
  if (open && AS.pid !== pid) { AS.pid = pid; AS.msgs = pid ? await call("assist:history", { id: pid }).catch(() => []) : []; }
  if (open && !GEN.planner) GEN.planner = await call("planner:status").catch(() => null);
  renderAssist();
  if (open) setTimeout(() => $("#asText") && $("#asText").focus(), 50);
}

async function sendAssist(text) {
  text = String(text || "").trim();
  if (!text || AS.busy) return;
  AS.msgs.push({ role: "user", text });
  AS.busy = true; renderAssist();
  try {
    const reply = await call("assist:chat", { id: S.cur && S.view === "project" ? S.cur.id : null, message: text, logs: GEN.log.slice(-30) });
    AS.msgs.push(reply);
  } catch (e) {
    AS.msgs.push({ role: "assistant", text: "답하지 못했습니다: " + (e.message || e) + (/설치|로그인|Codex|Claude Code/.test(e.message || "") ? "\n설정 > AI 연결에서 기획 담당 연결 상태를 확인하세요." : "") });
  } finally { AS.busy = false; renderAssist(); }
}

async function runAction(a) {
  if (!a) return;
  if (a.type === "open" && a.tab) { if (S.view !== "project") return toast("프로젝트를 먼저 여세요.", true); S.tab = a.tab; render(); return; }
  if (a.type === "check") {
    if (!S.cur) return toast("프로젝트를 먼저 여세요.", true);
    const r = await busy("Flow를 점검하는 중입니다. 생성하지 않습니다.", () => call("flow:check", { id: S.cur.id }));
    GEN.check = r; if (S.tab === "queue") render();
    const bad = r.checks.filter((c) => !c.ok);
    AS.msgs.push({ role: "assistant", text: "Flow 점검 결과\n" + r.checks.map((c) => (c.ok ? "✓ " : "✗ ") + c.name + (c.detail ? " — " + c.detail : "")).join("\n") + (bad.length ? "\n\n문제가 있는 항목이 있습니다. 원인을 물어보시면 화면을 보고 설명할게요." : "\n\n모두 정상입니다.") });
    renderAssist(); return;
  }
  if (a.type === "set_prompt") {
    if (!confirm("이 컷의 프롬프트를 바꿀까요?\n\n" + a.prompt)) return;
    S.gen = await call("assist:setPrompt", { id: S.cur.id, scene: a.scene, prompt: a.prompt });
    GEN.cur = a.scene; S.tab = "scenes"; render(); toast("프롬프트를 바꿨습니다. 이전 프롬프트는 기록에 남아 있습니다."); return;
  }
  if (a.type === "tidy") {
    if (!S.cur) return toast("프로젝트를 먼저 여세요.", true);
    try { const r = await call("gen:tidy", { id: S.cur.id }); S.gen = r; if (window.GEN) GEN.job = r; render(); toast(r.tidy && r.tidy.moved ? "정리했어요 — " + r.tidy.kept + "개 남기고 " + r.tidy.moved + "개는 '이전 기획'으로 (언제든 다시 꺼낼 수 있어요)" : "겹친 장면이 없어요."); } catch (e) { toast(e.message, true); }
    return;
  }
  // 채팅 카드 버튼: 말 보내기 / 스타일 방향 확정
  if (a.type === "say") {
    const t = document.querySelector("#wcText");
    if (t) { t.value = a.text || ""; if (ACT.wcSend) return ACT.wcSend(); }
    return;
  }
  if (a.type === "bibleLock") {
    if (!S.cur) return toast("프로젝트를 먼저 여세요.", true);
    try { S.gen = await call("bible:lock", { id: S.cur.id, on: true }); render(); toast("스타일 방향을 확정했어요. 이제 모든 생성에 적용됩니다."); } catch (e) { toast(e.message, true); }
    return;
  }
  if (a.type === "run") {
    GEN.sel = new Set([a.scene]); GEN.cur = a.scene; S.tab = "scenes"; render();
    return ACT.genRun(); // shows the usual approval dialog
  }
}

assistShell();
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && AS.open && !$("#modal").classList.contains("hidden") === false) toggleAssist(false); });
