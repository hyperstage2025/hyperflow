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

const tok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n || 0));
const mins = (ms) => { const m = Math.round((ms || 0) / 60000); return m < 1 ? "1분 안" : m < 60 ? m + "분" : Math.floor(m / 60) + "시간 " + (m % 60) + "분"; };
const VQ = (window.VQ = { q: null });
function usageHtml() {
  const v = USG.v || {}, c = v.counts || {}, f = v.flow, g = v.gpt, cl = v.claude || {};
  const flowVal = f && f.credits != null ? f.credits.toLocaleString() : "—";
  const flowSub = f && f.credits != null ? "남음 · 오늘 −" + (f.usedToday || 0) : "오늘 " + (c.flowImages || 0) + "장";
  const gp = g && g.primary ? g.primary : null, gs = g && g.secondary ? g.secondary : null;
  const gptVal = gp ? pct(100 - (gp.usedPercent || 0)) : "—";
  const gptSub = gp ? winName(gp.windowMins) + " 남음" + (gs ? " · 주간 " + pct(100 - (gs.usedPercent || 0)) : "") : "오늘 " + (c.gptImages || 0) + "장";
  const warnG = gp && gp.usedPercent >= 80 ? " warn" : "";
  const warnF = f && f.credits != null && f.credits < 100 ? " warn" : "";
  const lim = v.claudeLimit;
  const bar = (left) => (left == null ? "" : '<progress class="ubp" max="100" value="' + Math.max(0, Math.min(100, Math.round(left))) + '"></progress>');
  const q = VQ.q, rows = (q && q.rows) || [], cur = rows[0];
  const vrow = rows.length || (q && q.waitImages && q.waitImages.length) ? '<span class="ur vq">' + '<svg viewBox="0 0 24 24" class="ui"><rect x="3" y="6" width="13" height="12" rx="2" fill="none" stroke="#9aa6ff" stroke-width="2"/><path d="M16 10l5-3v10l-5-3z" fill="#9aa6ff"/></svg>' +
    "<i>" + (cur && cur.tool === "runway" ? "Runway" : "영상") + "</i><b>" + (cur ? (cur.status === "생성 중" ? "약 " + mins(cur.left) : "대기") : "—") + "</b><em>" + (rows.length > 1 ? "뒤에 " + (rows.length - 1) + "개 · 전체 " + mins(q.totalLeft) : rows.length ? "마지막 영상" : "") + (q.waitImages && q.waitImages.length ? " · 그리기 대기 " + q.waitImages.length : "") + "</em></span>" : "";
  return '<button class="usage" data-act="usageOpen" title="사용량 · 영상 순서 자세히">' +
    '<span class="ur' + warnF + '">' + ICO_FLOW + "<i>Flow</i><b>" + flowVal + "</b><em>" + flowSub + "</em></span>" +
    '<span class="ur' + warnG + '">' + ICO_GPT + "<i>GPT</i><b>" + gptVal + "</b><em>" + gptSub + "</em></span>" + (gp ? bar(100 - gp.usedPercent) : "") +
    '<span class="ur' + (lim ? " warn" : "") + '">' + ICO_CLAUDE + "<i>Claude</i><b>" + (lim ? "한도" : (cl.runs || c.claude || 0) + "회") + "</b><em>" + (lim ? "도달 · 잠시 뒤 풀려요" : "오늘 · " + tok(cl.tokens) + " 토큰") + "</em></span>" +
    vrow + "</button>";
}
window.usageHtml = usageHtml;
function vqHtml() {
  const q = VQ.q; if (!q) return "";
  const TL = { runway: "Runway · Unlimited", flow: "Flow · Veo" };
  const rows = q.rows || [];
  const waitImg = (q.waitImages || []).map((w) => "<li>" + esc(w.project) + " · 컷 " + w.scenes + "개</li>").join("");
  return '<div class="ubox"><div class="uh"><b>영상 만드는 순서</b>' + (rows.length ? pill("전체 약 " + mins(q.totalLeft), "run") : "") + "</div>" +
    (q.runwayStep ? '<div class="ul">Runway 지금 단계: <b>' + esc(q.runwayStep) + "</b>" + (q.runwayHint ? " · 화면 표시: " + esc(q.runwayHint) : "") + "</div>" : "") +
    (rows.length ? '<ol class="vql">' + rows.map((r) => '<li class="' + (r.status === "생성 중" ? "on" : "") + '"><b>' + r.order + ". " + esc(r.scene) + "</b><small>" + esc(r.project) + " · " + esc(TL[r.tool] || r.tool) + "</small><em>" +
      (r.status === "생성 중" ? "만드는 중 · " + mins(r.elapsed) + " 지남 · 약 " + mins(r.left) + " 남음" : "약 " + mins(r.startIn) + " 뒤 시작 · " + mins(r.doneIn) + " 뒤 끝") + "</em></li>").join("") + "</ol>"
      : '<div class="muted">지금 만드는 영상이 없어요.</div>') +
    (waitImg ? '<div class="ul">그리기(이미지) 순서 기다리는 중' + (q.imageNow ? " — 지금: " + esc(q.imageNow) : "") + '</div><ul class="vqw">' + waitImg + "</ul>" : "") +
    ((q.done || []).length ? '<div class="muted small">최근: ' + q.done.slice(0, 4).map((d) => esc(d.scene) + " " + (d.status === "완료" ? "✓ " + mins(d.took) : d.status)).join(" · ") + "</div>" : "") +
    '<div class="muted small">남은 시간은 이 PC에서 최근 만든 영상 시간(Runway 약 ' + mins(q.avg && q.avg.runway) + ", Flow 약 " + mins(q.avg && q.avg.flow) + ")으로 어림한 값이에요. Runway Unlimited는 서버 대기열에 따라 더 걸릴 수 있어요.</div></div>";
}
window.onVqueueEvent = (q) => { VQ.q = q; const el = $(".usage"); if (el) el.outerHTML = usageHtml(); };
setTimeout(() => { call("vid:queue").then((q) => { VQ.q = q; const el = $(".usage"); if (el) el.outerHTML = usageHtml(); }).catch(() => {}); }, 3000);
// 만드는 중이면 30초마다 남은 시간을 새로 계산
setInterval(() => { if (VQ.q && ((VQ.q.rows || []).length || (VQ.q.waitImages || []).length)) call("vid:queue").then((q) => window.onVqueueEvent(q)).catch(() => {}); }, 30000);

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
const SIG = { like: ["좋음", "ok"], acut: ["셀렉트", "pink"], feedback: ["피드백", ""], direction: ["디렉션", ""], dislike: ["지움", "warn"] };
function viewTaste() {
  if (!TST.v && !TST.loading) { TST.loading = true; call("taste:get").then((v) => { TST.v = v; TST.loading = false; if (S.view === "taste") render(); }).catch(() => { TST.loading = false; }); }
  const v = TST.v;
  const head = '<div class="row spread"><div><h1>내 스타일</h1><p class="sub">좋음·셀렉트로 고른 그림, 지운 그림, 피드백과 디렉션을 모아 소라가 당신의 취향을 정리합니다. 모든 프로덕션의 기획에 참고되고(프로젝트마다 끌 수 있음), 언제든 처음부터 다시 배울 수 있어요.</p></div>' +
    '<div class="row">' + btn("지금 다시 정리", "tasteLearn", { ic: "spark", cls: "primary" }) + btn("초기화", "tasteReset", { ic: "trash", cls: "ghost danger" }) + "</div></div>";
  if (!v) return head + '<div class="card row"><span class="spin"></span><span class="muted">불러오는 중…</span></div>';
  const p = v.profile;
  const sora = '<div class="tastehero"><div class="avatar">' + charSvg("sora", p ? "happy" : "idle") + "</div><div class=\"grow\">" +
    (p ? '<div class="th">소라가 정리한 당신의 취향</div><p class="tsum">' + esc(p.summary) + "</p>" +
      (p.likes && p.likes.length ? '<div class="tl"><span>좋아함</span>' + p.likes.map((x) => '<span class="chip on">' + esc(x) + "</span>").join("") + "</div>" : "") +
      (p.avoid && p.avoid.length ? '<div class="tl"><span>피함</span>' + p.avoid.map((x) => '<span class="chip">' + esc(x) + "</span>").join("") + "</div>" : "") +
      (p.promptHints ? '<div class="tl"><span>프롬프트 힌트</span><code>' + esc(p.promptHints) + "</code></div>" : "") +
      '<div class="muted small">' + esc(p.updatedAt || "") + " · 기록 " + (p.basedOn || 0) + "개로 정리</div>"
      : '<div class="th">아직 정리한 취향이 없어요</div><p class="muted">후보에서 <b>좋음</b>이나 <b>셀렉트</b>을 고르고, 피드백을 남기면 기록이 쌓여요. 새 기록이 6개 쌓일 때마다 소라가 쉬는 시간에 알아서 다시 정리합니다.</p>') +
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
      '<div class="ubox"><div class="uh">' + ICO_CLAUDE + "<b>Claude</b></div>" +
      (v.claudeLimit ? '<div class="ul warn">구독 사용 한도에 도달했어요 (' + new Date(v.claudeLimit.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) + "). 한도가 풀리면 다시 쓸 수 있어요.</div>" : "") +
      '<div class="ul">오늘 기획 담당 <b>' + ((v.claude && v.claude.runs) || c.claude || 0) + "회</b> · 실제로 쓴 토큰 <b>" + tok(v.claude && v.claude.tokens) + "</b> · 일한 시간 " + mins(v.claude && v.claude.ms) + "</div>" +
      '<div class="muted small">이 프로그램이 Claude Code로 쓴 실제 양이에요. 구독 전체의 남은 비율은 Claude가 프로그램에 알려 주지 않아서 Claude 앱의 설정 → 사용량에서 확인해 주세요.</div></div>' +
      vqHtml() +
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
