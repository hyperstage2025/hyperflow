/* 사용량 아이콘(Flow 크레딧 · ChatGPT 사용률 · Claude 오늘 횟수) + 내 스타일(취향) 화면 */
/* global S, ACT, $, esc, ico, btn, pill, call, toast, render, dialogBox, closeDialog, charSvg */

const USG = { v: null, at: 0, busy: false };
const ICO_FLOW = '<svg viewBox="0 0 24 24" class="ui"><path d="M5 17c5 2 11-1 14-7l1-4-3 2c-1 4-5 7-10 7z" fill="#f2c94c"/><path d="M19 6l1-2" stroke="#8a6d1e" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ICO_GPT = '<svg viewBox="0 0 24 24" class="ui"><circle cx="12" cy="12" r="8.5" fill="none" stroke="#8fd3c1" stroke-width="2"/><path d="M8 12h8M12 8v8" stroke="#8fd3c1" stroke-width="2" stroke-linecap="round"/></svg>';
const ICO_CLAUDE = '<svg viewBox="0 0 24 24" class="ui"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" stroke="#e0956b" stroke-width="2.2" stroke-linecap="round"/></svg>';

const pct = (x) => (x == null || isNaN(x) ? "—" : Math.round(x) + "%");
function winName(m) { return !m ? "" : m <= 360 ? Math.round(m / 60) + "시간" : m >= 10000 ? "주간" : Math.round(m / 1440) + "일"; }
function resetText(t) {
  if (!t) return "";
  const ms = t > 1e12 ? t : t * 1000;
  const d = new Date(ms);
  return isNaN(d) ? "" : (d.getMonth() + 1) + "/" + d.getDate() + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") + " 초기화";
}

function usageHtml() {
  const v = USG.v || {}, c = v.counts || {}, f = v.flow, g = v.gpt;
  const flowVal = f && f.credits != null ? f.credits.toLocaleString() : "—";
  const flowSub = f && f.usedToday ? "오늘 −" + f.usedToday : "오늘 " + (c.flowImages || 0) + "장";
  const gp = g && g.primary ? g.primary : null;
  const gptVal = gp ? pct(gp.usedPercent) : "—";
  const gptSub = gp ? winName(gp.windowMins) + " 사용" : "오늘 " + (c.gptImages || 0) + "장";
  const warnG = gp && gp.usedPercent >= 80 ? " warn" : "";
  const warnF = f && f.credits != null && f.credits < 100 ? " warn" : "";
  return '<button class="usage" data-act="usageOpen" title="크레딧·사용량 자세히">' +
    '<span class="ur' + warnF + '">' + ICO_FLOW + "<i>Flow</i><b>" + flowVal + "</b><em>" + flowSub + "</em></span>" +
    '<span class="ur' + warnG + '">' + ICO_GPT + "<i>GPT</i><b>" + gptVal + "</b><em>" + gptSub + "</em></span>" +
    '<span class="ur">' + ICO_CLAUDE + "<i>Claude</i><b>" + (c.claude || 0) + "회</b><em>오늘</em></span></button>";
}
window.usageHtml = usageHtml;

async function usageRefresh(quiet) {
  if (USG.busy) return;
  USG.busy = true;
  try { USG.v = await call("usage:refresh"); USG.at = Date.now(); } catch {} finally { USG.busy = false; }
  const el = $(".usage"); if (el) el.outerHTML = usageHtml();
  if (!quiet) toast("사용량을 새로 읽었습니다.");
}
window.onUsageEvent = (v) => { USG.v = v; const el = $(".usage"); if (el) el.outerHTML = usageHtml(); };
// 처음 한 번 + 10분마다
setTimeout(() => { call("usage:get").then((v) => { USG.v = v; const el = $(".usage"); if (el) el.outerHTML = usageHtml(); }).catch(() => {}); usageRefresh(true); }, 2500);
setInterval(() => usageRefresh(true), 10 * 60 * 1000);

// ---------- 내 스타일 ----------
const TST = (window.TST = { v: null, loading: false });
const SIG = { like: ["좋음", "ok"], acut: ["A컷", "pink"], feedback: ["피드백", ""], direction: ["디렉션", ""], dislike: ["지움", "warn"] };
function viewTaste() {
  if (!TST.v && !TST.loading) { TST.loading = true; call("taste:get").then((v) => { TST.v = v; TST.loading = false; if (S.view === "taste") render(); }).catch(() => { TST.loading = false; }); }
  const v = TST.v;
  const head = '<div class="row spread"><div><h1>내 스타일</h1><p class="sub">좋음·A컷으로 고른 그림, 지운 그림, 피드백과 디렉션을 모아 소라가 당신의 취향을 정리합니다. 모든 프로젝트의 기획에 참고되고(프로젝트마다 끌 수 있음), 언제든 처음부터 다시 배울 수 있어요.</p></div>' +
    '<div class="row">' + btn("지금 다시 정리", "tasteLearn", { ic: "spark", cls: "primary" }) + btn("초기화", "tasteReset", { ic: "trash", cls: "ghost danger" }) + "</div></div>";
  if (!v) return head + '<div class="card row"><span class="spin"></span><span class="muted">불러오는 중…</span></div>';
  const p = v.profile;
  const sora = '<div class="tastehero"><div class="avatar">' + charSvg("sora", p ? "happy" : "idle") + "</div><div class=\"grow\">" +
    (p ? '<div class="th">소라가 정리한 당신의 취향</div><p class="tsum">' + esc(p.summary) + "</p>" +
      (p.likes && p.likes.length ? '<div class="tl"><span>좋아함</span>' + p.likes.map((x) => '<span class="chip on">' + esc(x) + "</span>").join("") + "</div>" : "") +
      (p.avoid && p.avoid.length ? '<div class="tl"><span>피함</span>' + p.avoid.map((x) => '<span class="chip">' + esc(x) + "</span>").join("") + "</div>" : "") +
      (p.promptHints ? '<div class="tl"><span>프롬프트 힌트</span><code>' + esc(p.promptHints) + "</code></div>" : "") +
      '<div class="muted small">' + esc(p.updatedAt || "") + " · 기록 " + (p.basedOn || 0) + "개로 정리</div>"
      : '<div class="th">아직 정리한 취향이 없어요</div><p class="muted">후보에서 <b>좋음</b>이나 <b>A컷</b>을 고르고, 피드백을 남기면 기록이 쌓여요. 새 기록이 6개 쌓일 때마다 소라가 쉬는 시간에 알아서 다시 정리합니다.</p>') +
    "</div></div>";
  const counts = '<div class="tcounts">' + Object.keys(SIG).map((k) => '<div class="tc"><b>' + (v.counts[k] || 0) + "</b><span>" + SIG[k][0] + "</span></div>").join("") +
    '<div class="tc"><b>' + v.newSince + "</b><span>정리 후 새 기록</span></div></div>";
  const recent = v.recent.length ? '<div class="sect"><h2>최근 기록</h2><div class="trec">' + v.recent.map((s) =>
    '<div class="tr1">' + pill(SIG[s.type][0], SIG[s.type][1]) + "<span>" + esc((s.title ? s.title + " — " : "") + (s.text || s.prompt || "")).slice(0, 140) + "</span></div>").join("") + "</div></div>" : "";
  return head + sora + counts + recent;
}
window.viewTaste = viewTaste;

Object.assign(ACT, {
  usageOpen() {
    const v = USG.v || {}, c = v.counts || {}, f = v.flow, g = v.gpt;
    const gl = (x) => x ? '<div class="ul"><b>' + pct(x.usedPercent) + "</b> 사용 · " + (winName(x.windowMins) || "한도") + (x.resetsAt ? " · " + resetText(x.resetsAt) : "") + '<div class="ubar"><i data-w="' + Math.min(100, Math.round(x.usedPercent || 0)) + '"></i></div></div>' : "";
    const m = dialogBox("<h2>크레딧 · 사용량</h2>" +
      '<div class="ubox"><div class="uh">' + ICO_FLOW + "<b>Google Flow</b>" + (f && f.plan ? pill(f.plan) : "") + "</div>" +
      (f ? '<div class="ul"><b>' + (f.credits != null ? f.credits.toLocaleString() : "—") + "</b> Flow 크레딧 남음" + (f.reset ? " · " + esc(f.reset) + " 초기화" : "") + "</div>" +
        (f.ai != null ? '<div class="ul">' + f.ai.toLocaleString() + " AI 크레딧 (Flow 크레딧이 부족할 때 사용)</div>" : "") +
        '<div class="muted small">오늘 쓴 크레딧 ' + (f.usedToday || 0) + " · 오늘 만든 이미지 " + (c.flowImages || 0) + "장 · " + new Date(f.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) + " 기준</div>"
        : '<div class="muted">Flow 창이 열려 있고 로그인되어 있을 때 계정 정보에서 읽어 옵니다.</div>') + "</div>" +
      '<div class="ubox"><div class="uh">' + ICO_GPT + "<b>ChatGPT</b>" + (g && g.plan ? pill(g.plan) : "") + "</div>" +
      (g && (g.primary || g.secondary) ? gl(g.primary) + gl(g.secondary) : '<div class="muted">ChatGPT에 로그인되어 있으면 5시간·주간 사용 한도를 보여 줍니다.</div>') +
      '<div class="muted small">오늘 GPT 이미지 ' + (c.gptImages || 0) + "장 · 기획 " + (c.codex || 0) + "회</div></div>" +
      '<div class="ubox"><div class="uh">' + ICO_CLAUDE + "<b>Claude</b></div><div class=\"ul\">오늘 기획 담당 요청 <b>" + (c.claude || 0) + "회</b></div>" +
      '<div class="muted small">남은 한도는 Claude 앱의 설정 → 사용량에서 볼 수 있어요.</div></div>' +
      '<div class="row end"><button class="btn" id="uRe">' + ico("refresh") + '새로 읽기</button><button class="btn primary" id="uNo">닫기</button></div>');
    setTimeout(() => m.querySelectorAll(".ubar i[data-w]").forEach((e) => { e.style.width = e.dataset.w + "%"; }), 0);
    $("#uNo", m).onclick = closeDialog;
    $("#uRe", m).onclick = async () => { closeDialog(); await usageRefresh(false); ACT.usageOpen(); };
  },
  async tasteLearn() {
    try { TST.v = await busy("소라가 지금까지 고른 그림과 피드백으로 취향을 정리하는 중입니다. 보통 30초~2분.", () => call("taste:learn")); toast("취향을 새로 정리했어요."); } catch {}
    render();
  },
  async tasteReset() {
    if (!confirm("지금까지 쌓인 취향 기록과 정리된 내 스타일을 모두 지울까요?\n(이미지와 프로젝트는 그대로 남습니다)")) return;
    TST.v = await call("taste:reset"); toast("내 스타일을 초기화했습니다."); render();
  },
});
/* global busy */
