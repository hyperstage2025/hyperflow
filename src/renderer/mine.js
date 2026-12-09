/* 사용량 아이콘(Flow 크레딧 · ChatGPT 사용률 · Claude 오늘 횟수) + 내 스타일(취향) 화면 */
/* global S, ACT, $, esc, ico, btn, pill, call, toast, render, dialogBox, closeDialog, charSvg */

const USG = { v: null, at: 0, busy: false };
const ICO_FLOW = '<svg viewBox="0 0 24 24" class="ui"><path d="M5 17c5 2 11-1 14-7l1-4-3 2c-1 4-5 7-10 7z" fill="#f2c94c"/><path d="M19 6l1-2" stroke="#8a6d1e" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ICO_GPT = '<svg viewBox="0 0 24 24" class="ui"><circle cx="12" cy="12" r="8.5" fill="none" stroke="#8fd3c1" stroke-width="2"/><path d="M8 12h8M12 8v8" stroke="#8fd3c1" stroke-width="2" stroke-linecap="round"/></svg>';
const ICO_VEO = '<svg viewBox="0 0 24 24" class="ui"><rect x="3.5" y="6" width="12" height="12" rx="3" fill="none" stroke="#7fb2ff" stroke-width="2"/><path d="M15.5 10.5 20.5 8v8l-5-2.5z" fill="#7fb2ff"/></svg>';
const ICO_RUNWAY = '<svg viewBox="0 0 24 24" class="ui"><path d="M6 19V5h6.5a4 4 0 0 1 0 8H6m6-0 6 6" fill="none" stroke="#f2b14c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICO_HF = '<svg viewBox="0 0 24 24" class="ui"><path d="M4 15c3-7 5-7 8 0s5 7 8 0" fill="none" stroke="#c8f060" stroke-width="2.2" stroke-linecap="round"/></svg>';
const ICO_GEM = '<svg viewBox="0 0 24 24" class="ui"><path d="M12 3c.8 4.6 4.4 8.2 9 9-4.6.8-8.2 4.4-9 9-.8-4.6-4.4-8.2-9-9 4.6-.8 8.2-4.4 9-9z" fill="#8ab4ff"/></svg>';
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
  const v = USG.v || {}, c = v.counts || {}, f = v.flow, g = v.gpt, cw = v.claudeWeb;
  const q = VQ.q || {}, rows = q.rows || [];
  const clamp = (x) => Math.max(0, Math.min(100, Math.round(x)));
  // 한 줄: [회사 아이콘 + 작동 점] 이름 · 남은 양 / 진행 막대 / 순번 · 시간 — 모두 왼쪽 정렬
  const row = (o) => '<div class="rs-row' + (o.warn ? " warn" : "") + '"><span class="rs-ico">' + (o.ico || "") + '<i class="rs-dot ' + (o.dot || "") + '"></i></span><div class="rs-main"><div class="rs-t"><b>' + o.name + '</b><span class="rs-v">' + o.left + "</span></div>" +
    (o.pct == null ? "" : '<progress class="rs-bar' + (o.amber ? " amber" : "") + '" max="100" value="' + clamp(o.pct) + '"></progress>') +
    '<div class="rs-s"><span>' + o.order + "</span><span>" + (o.time || "") + "</span></div></div></div>";
  // Flow 이미지: 지금 진행 + 기다리는 프로덕션
  const ip = q.imageProg, wi = q.waitImages || [];
  const imgLeftN = (ip ? Math.max(0, ip.total - ip.n + 1) : 0) + wi.reduce((a, w) => a + (w.total || w.scenes || 0), 0);
  const fl = row({ ico: ICO_FLOW, name: "Flow 이미지", dot: q.imageNow ? "on" : "", left: f && f.credits != null ? (f.est ? "약 " : "") + f.credits.toLocaleString() + " 남음" : "오늘 " + (c.flowImages || 0) + "장",
    pct: ip ? (ip.n / ip.total) * 100 : null, order: q.imageNow ? "진행 " + (ip ? ip.n + "/" + ip.total : "") + " · 대기 " + wi.length : wi.length ? "대기 " + wi.length : "쉬는 중",
    time: imgLeftN ? "약 " + mins(imgLeftN * 45000) : "" });
  const vrow = (tool, name, amber, ico) => {
    const r = rows.filter((x) => x.tool === tool), cur = r.find((x) => x.status === "생성 중"), first = r[0];
    const pctv = cur && q.avg ? (cur.elapsed / Math.max(1, cur.elapsed + cur.left)) * 100 : null;
    return row({ ico, name, amber, dot: cur ? (amber ? "amber" : "on") : "", left: cur ? "진행 " + clamp(pctv || 0) + "%" : r.length ? "대기 " + r.length : "—", pct: pctv,
      order: r.length ? "순번 " + r.map((x) => x.order).join("·") + (r.length > 1 ? " · 대기 " + (r.length - (cur ? 1 : 0)) : "") : "쉬는 중",
      time: r.length ? "남은 약 " + mins(r[r.length - 1].doneIn) : first ? "" : "" });
  };
  // Higgsfield: 웹 크레딧 잔액  + 진행 중 영상
  const hfv = v.hf, hr = rows.filter((x) => x.tool === "higgsfield"), hcur = hr.find((x) => x.status === "생성 중");
  const hfRow = row({ ico: ICO_HF, name: "Higgsfield", dot: hcur ? "on" : hfv && hfv.balance != null && !hfv.login ? "on" : "", warn: hfv && (hfv.login || (hfv.balance != null && hfv.balance < 300)),
    left: hfv && hfv.login ? "로그인 필요" : hfv && hfv.balance != null ? Math.floor(hfv.balance).toLocaleString() + " 남음" : "연결 안 됨",
    pct: hcur && q.avg ? (hcur.elapsed / Math.max(1, hcur.elapsed + hcur.left)) * 100 : null,
    order: hr.length ? "순번 " + hr.map((x) => x.order).join("·") : !hfv || hfv.login ? '<a class="rs-link" data-act="hfConnect">' + (hfv && hfv.login ? "로그인하기" : "크레딧 연결") + "</a>" : "오늘 " + (c.hfCredits || 0).toLocaleString() + " 사용", time: hr.length ? "남은 약 " + mins(hr[hr.length - 1].doneIn) : hfv && hfv.at ? new Date(hfv.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) + " 기준" : "" });
  const gp = g && g.primary ? g.primary : null, gs = g && g.secondary ? g.secondary : null;
  const gpt = row({ ico: ICO_GPT, name: "ChatGPT", dot: gp ? "on" : "", warn: gp && gp.usedPercent >= 80, left: gp ? pct(100 - (gp.usedPercent || 0)) + " 남음" : "오늘 " + (c.gptImages || 0) + "장",
    pct: gp ? 100 - gp.usedPercent : null, order: gp ? winName(gp.windowMins) + " 한도" + (gs ? " · 주간 " + pct(100 - (gs.usedPercent || 0)) : "") : "연결 확인 필요", time: gp && gp.resetsAt ? resetText(gp.resetsAt).replace(" 초기화", "") + " 리셋" : "" });
  const gem = row({ ico: ICO_GEM, name: "Gemini", dot: "", left: "오늘 " + ((c.gemini || 0) + (c.geminiImages || 0)) + "회", pct: null, order: "기획 " + (c.gemini || 0) + " · 이미지 " + (c.geminiImages || 0), time: "" });
  const cs = cw && cw.session, wk = cw && cw.weekly, lim = v.claudeLimit;
  const cl = cw && cs ? row({ ico: ICO_CLAUDE, name: "Claude", dot: "on", warn: cs.pct >= 80 || !!lim, left: (100 - cs.pct) + "% 남음", pct: 100 - cs.pct,
      order: "세션 " + cs.pct + "% 사용" + (wk ? " · 주간 " + wk.pct + "%" : ""), time: (cs.reset || "").replace(/에\s*초기화|초기화/, "").replace(/^Resets\s*/i, "").trim() + " 리셋" })
    : row({ ico: ICO_CLAUDE, name: "Claude", dot: "", warn: !!lim, left: lim ? "한도 도달" : cw && cw.login ? "로그인 필요" : "연결 안 됨", pct: null, order: '<a class="rs-link" data-act="claudeConnect">사용량 연결</a>', time: "" });
  // 줄이기: 직접 고른 적이 있으면 그대로, 없으면 화면 세로가 짧을 때(1000px 미만) 줄여서 시작
  let fold = true; try { const v = localStorage.getItem("hfRsFold2"); if (v != null) fold = v === "1"; } catch {}
  // 접으면 제목 한 줄 + 핵심 숫자만 (Claude · ChatGPT · Higgsfield)
  const chip = (ic, n, v, w) => v ? '<span class="rs-c' + (w ? " warn" : "") + '" title="' + n + '">' + ic + "<em>" + v + "</em></span>" : "";
  const sum = '<div class="rs-sum">' + chip(ICO_CLAUDE, "Claude 남은 양", cw && cs ? (100 - cs.pct) + "%" : "", cw && cs && cs.pct >= 80) + chip(ICO_GPT, "ChatGPT 남은 양", gp ? pct(100 - (gp.usedPercent || 0)) : "", gp && gp.usedPercent >= 80) +
    chip(ICO_HF, "Higgsfield 크레딧", hfv && hfv.balance != null ? Math.floor(hfv.balance).toLocaleString() : "", hfv && hfv.balance != null && hfv.balance < 300) +
    chip(ICO_FLOW, "Flow 크레딧", f && f.credits != null ? f.credits.toLocaleString() : "", false) + "</div>";
  return '<div class="usage rs' + (fold ? " fold" : "") + '" role="group" aria-label="프로그램별 사용량과 순번"><div class="rs-h" data-act="usageFold" title="' + (fold ? "펼치기" : "접기") + '"><span class="rs-t">AI 사용량</span>' + (fold ? sum : "") + '<button class="rs-more" data-act="usageOpen">자세히</button><button class="rs-fold" data-act="usageFold" aria-label="' + (fold ? "펼치기" : "접기") + '"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="' + (fold ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6") + '"/></svg></button></div>' +
    (fold ? "" : fl + vrow("flow", "Flow 영상 · Veo", false, ICO_VEO) + vrow("runway", "Runway Unlimited", true, ICO_RUNWAY) + hfRow + gpt + gem + cl) + "</div>";
}
window.usageHtml = usageHtml;
function vqHtml() {
  const q = VQ.q; if (!q) return "";
  const TL = { runway: "Runway · Unlimited", flow: "Flow · Veo", higgsfield: "Higgsfield · 크레딧" };
  const rows = q.rows || [];
  const waitImg = (q.waitImages || []).map((w) => "<li>" + esc(w.project) + " · 컷 " + w.scenes + "개</li>").join("");
  return '<div class="ubox"><div class="uh"><b>영상 만드는 순서</b>' + (rows.length ? pill("전체 약 " + mins(q.totalLeft), "run") : "") + "</div>" +
    (q.runwayStep ? '<div class="ul">Runway 지금 단계: <b>' + esc(q.runwayStep) + "</b>" + (q.runwayHint ? " · 화면 표시: " + esc(q.runwayHint) : "") + "</div>" : "") +
    (rows.length ? '<ol class="vql">' + rows.map((r) => '<li class="' + (r.status === "생성 중" ? "on" : "") + '"><b>' + r.order + ". " + esc(r.scene) + "</b><small>" + esc(r.project) + " · " + esc(TL[r.tool] || r.tool) + "</small><em>" +
      (r.status === "생성 중" ? "만드는 중 · " + mins(r.elapsed) + " 지남 · 약 " + mins(r.left) + " 남음" : "약 " + mins(r.startIn) + " 뒤 시작 · " + mins(r.doneIn) + " 뒤 끝") + "</em></li>").join("") + "</ol>"
      : '<div class="muted">지금 만드는 영상이 없어요.</div>') +
    (waitImg ? '<div class="ul">이미지 생성 순서 기다리는 중' + (q.imageNow ? " — 지금: " + esc(q.imageNow) : "") + '</div><ul class="vqw">' + waitImg + "</ul>" : "") +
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
setInterval(() => usageRefresh(true), 5 * 60 * 1000);

// ---------- 내 스타일 ----------
const TST = (window.TST = { v: null, loading: false });
const SIG = { like: ["좋음", "ok"], acut: ["채택 컷", "pink"], feedback: ["피드백", ""], direction: ["디렉션", ""], dislike: ["지움", "warn"] };
function viewTaste() {
  if (!TST.v && !TST.loading) { TST.loading = true; call("taste:get").then((v) => { TST.v = v; TST.loading = false; if (S.view === "taste") render(); }).catch(() => { TST.loading = false; }); }
  const v = TST.v;
  const head = '<div class="row spread"><div><h1>내 스타일</h1><p class="sub">좋음·채택 컷으로 고른 그림, 지운 그림, 피드백과 디렉션을 모아 소라가 당신의 취향을 정리합니다. 모든 프로덕션의 기획에 참고되고(프로젝트마다 끌 수 있음), 언제든 처음부터 다시 배울 수 있어요.</p></div>' +
    '<div class="row">' + btn("지금 다시 정리", "tasteLearn", { ic: "spark", cls: "primary" }) + btn("초기화", "tasteReset", { ic: "trash", cls: "ghost danger" }) + "</div></div>";
  if (!v) return head + '<div class="card row"><span class="spin"></span><span class="muted">불러오는 중…</span></div>';
  const p = v.profile;
  const sora = '<div class="tastehero"><div class="avatar">' + charSvg("sora", p ? "happy" : "idle") + "</div><div class=\"grow\">" +
    (p ? '<div class="th">소라가 정리한 당신의 취향</div><p class="tsum">' + esc(p.summary) + "</p>" +
      (p.likes && p.likes.length ? '<div class="tl"><span>좋아함</span>' + p.likes.map((x) => '<span class="chip on">' + esc(x) + "</span>").join("") + "</div>" : "") +
      (p.avoid && p.avoid.length ? '<div class="tl"><span>피함</span>' + p.avoid.map((x) => '<span class="chip">' + esc(x) + "</span>").join("") + "</div>" : "") +
      (p.promptHints ? '<div class="tl"><span>프롬프트 힌트</span><code>' + esc(p.promptHints) + "</code></div>" : "") +
      '<div class="muted small">' + esc(p.updatedAt || "") + " · 기록 " + (p.basedOn || 0) + "개로 정리</div>"
      : '<div class="th">아직 정리한 취향이 없어요</div><p class="muted">후보에서 <b>좋음</b>이나 <b>채택 컷</b>을 고르고, 피드백을 남기면 기록이 쌓여요. 새 기록이 6개 쌓일 때마다 소라가 쉬는 시간에 알아서 다시 정리합니다.</p>') +
    "</div></div>";
  const counts = '<div class="tcounts">' + Object.keys(SIG).map((k) => '<div class="tc"><b>' + (v.counts[k] || 0) + "</b><span>" + SIG[k][0] + "</span></div>").join("") +
    '<div class="tc"><b>' + v.newSince + "</b><span>정리 후 새 기록</span></div></div>";
  const recent = v.recent.length ? '<div class="sect"><h2>최근 기록</h2><div class="trec">' + v.recent.map((s) =>
    '<div class="tr1">' + pill(SIG[s.type][0], SIG[s.type][1]) + "<span>" + esc((s.title ? s.title + " — " : "") + (s.text || s.prompt || "")).slice(0, 140) + "</span></div>").join("") + "</div></div>" : "";
  return head + sora + counts + recent;
}
window.viewTaste = viewTaste;

Object.assign(ACT, {
  // Higgsfield: 로그인할 때만 창을 띄우고, 잔액은 사이트 데이터로 읽는다
  usageFold() { const el0 = $(".usage"); const f = !!(el0 && el0.classList.contains("fold")); try { localStorage.setItem("hfRsFold2", f ? "0" : "1"); } catch {} document.querySelectorAll(".usage.rs").forEach((el) => { el.outerHTML = usageHtml(); }); },
  async hfConnect() {
    // 먼저 창 없이 읽어 보고, 로그인이 필요할 때만 창을 띄운다
    const first = await busy("Higgsfield 잔액을 읽는 중입니다.", () => call("hf:balance")).catch(() => null);
    if (first && first.balance != null && !first.login) { USG.v = await call("usage:get"); const el0 = $(".usage"); if (el0) el0.outerHTML = usageHtml(); return toast("Higgsfield 잔액 " + Math.round(first.balance).toLocaleString() + " 크레딧을 읽었어요."); }
    {
      await call("hf:open", {}).catch((e) => toast(e.message, true));
      toast("열린 창에서 Higgsfield에 로그인해 주세요. 로그인하면 잔액을 자동으로 읽어 와요.");
      for (let k = 0; k < 40; k++) { await new Promise((r) => setTimeout(r, 6000)); const h = await call("hf:balance").catch(() => null); if (h && h.balance != null && !h.login) { USG.v = await call("usage:get"); const el = $(".usage"); if (el) el.outerHTML = usageHtml(); return toast("Higgsfield 잔액 " + Math.round(h.balance).toLocaleString() + " 크레딧을 읽었어요."); } }
      toast("Higgsfield 로그인을 확인하지 못했어요. 로그인한 뒤 다시 눌러 주세요.", true);
    }
  },
  async claudeConnect() {
    closeDialog();
    toast("하이퍼 플로우 창에 claude.ai 사용량 화면을 엽니다. 처음이면 그 창에서 로그인해 주세요.");
    try { USG.v = await call("usage:claudeConnect"); const el = $(".usage"); if (el) el.outerHTML = usageHtml(); const cw = USG.v.claudeWeb; toast(cw && cw.session ? "Claude 사용량을 읽었어요." : "로그인한 뒤 ‘자세히 → 새로 읽기’를 눌러 주세요."); } catch (e) { toast("Claude 사용량을 읽지 못했어요: " + e.message, true); }
  },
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
      (v.claudeWeb && (v.claudeWeb.items || []).length ? v.claudeWeb.items.map((x) => '<div class="ul"><b>' + esc(x.label || "사용량") + "</b> · " + x.pct + "% 사용" + (x.reset ? " · " + esc(x.reset) : "") + '<div class="ubar"><i data-w="' + Math.min(100, Math.round(x.pct)) + '"></i></div></div>').join("") +
        (v.claudeWeb.note ? '<div class="muted small">' + esc(v.claudeWeb.note) + "</div>" : "") + '<div class="muted small">claude.ai 설정 › 사용량에서 ' + new Date(v.claudeWeb.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) + "에 읽은 값 (5분마다 새로 읽음)</div>"
        : '<div class="muted">' + (v.claudeWeb && v.claudeWeb.login ? "하이퍼 플로우 창에서 claude.ai에 로그인하면 사용량을 읽어 옵니다." : "아직 연결 전이에요. 아래 ‘Claude 사용량 연결’을 누르고, 열리는 창에서 claude.ai에 한 번 로그인해 주세요.") + "</div>") +
      '<div class="muted small">이 프로그램이 직접 쓴 양: 오늘 기획 ' + ((v.claude && v.claude.runs) || c.claude || 0) + "회 · 토큰 " + tok(v.claude && v.claude.tokens) + "</div></div>" +
      vqHtml() + capsHtml() +
      '<div class="row end"><button class="btn" data-act="claudeConnect">Claude 사용량 연결</button><button class="btn" id="uRe">' + ico("refresh") + '새로 읽기</button><button class="btn primary" id="uNo">닫기</button></div>');
    setTimeout(() => m.querySelectorAll(".ubar i[data-w]").forEach((e) => { e.style.width = e.dataset.w + "%"; }), 0);
    $("#uNo", m).onclick = closeDialog;
    $("#uRe", m).onclick = async () => { closeDialog(); await usageRefresh(false); ACT.usageOpen(); };
  },
  async capsRefresh() {
    try { const c = await busy("AI 도구 업데이트를 찾는 중이에요 (Flow 화면 + 웹). 보통 1~3분.", () => call("caps:refresh", { force: true })); if (window.applyCaps) applyCaps(c); toast("AI 도구 업데이트 확인을 마쳤어요."); closeDialog(); ACT.usageOpen(); }
    catch (e) { toast(e.message || String(e), true); }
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

// AI 도구 자동 업데이트: 새로 찾은 것 · 앱이 알아서 쓰는 기능 · Flow 화면에서 직접 쓰는 도구
function capsHtml() {
  const c = window.CAPS; if (!c) return "";
  const TL = { flow: "Flow", runway: "Runway", higgsfield: "Higgsfield", chatgpt: "ChatGPT", gemini: "Gemini" };
  const news = (c.news || []).slice(0, 8);
  return '<div class="ubox caps"><div class="uh"><b>AI 도구 업데이트</b>' + pill(c.at ? new Date(c.at).toLocaleDateString("ko-KR") + " 확인" : "아직 확인 전") + '<span class="grow"></span><button class="btn small" data-act="capsRefresh">' + ico("refresh") + "지금 확인</button></div>" +
    (news.length ? '<ul class="capsn">' + news.map((n) => '<li class="' + (n.seen ? "" : "new") + '"><b>' + esc(TL[n.tool] || n.tool) + "</b> " + esc(n.title) + (n.date ? ' <em class="muted">' + esc(n.date) + "</em>" : "") + (n.how ? '<span class="muted">' + esc(n.how) + "</span>" : "") + "</li>").join("") + "</ul>" : '<div class="muted">새로 찾은 업데이트가 없어요.</div>') +
    '<div class="ul"><b>앱이 알아서 쓰는 기능</b> ' + (c.auto || []).map((a) => esc(a.name)).join(" · ") + "</div>" +
    '<div class="ul"><b>Flow 화면에서 직접</b> ' + (c.manual || []).map((a) => esc(a.name)).join(" · ") + "</div>" +
    '<div class="ul"><b>Flow 모델</b> 이미지 ' + esc(((c.tools.flow || {}).imageModels || []).join(", ")) + " · 영상 " + esc(((c.tools.flow || {}).videoModels || []).join(", ")) + "</div>" +
    '<div class="muted small">하루 한 번 Flow 화면(모델·도구·변경 로그)과 웹(Runway·Higgsfield·ChatGPT·Gemini 소식)을 확인해요. 새 모델은 선택지에 바로 추가되고, AI 디렉터가 상황에 맞는 기능을 골라 써요 (새 이미지·영상은 늘 승인 뒤에).</div></div>';
}
window.onCapsEvent = (c) => {
  if (window.applyCaps) applyCaps(c);
  const fresh = (c.news || []).filter((n) => !n.seen);
  if (fresh.length) { toast("AI 도구 업데이트 " + fresh.length + "건: " + fresh.slice(0, 2).map((n) => n.title).join(" · ") + " — AI 사용량 › 자세히에서 볼 수 있어요"); call("caps:seen").catch(() => {}); }
};

// 생성 중에도 사용량을 바로 갱신: 장이 만들어질 때마다(장당 크레딧 추정) · 1분마다 실제 값으로 맞춤
{
  let t = 0;
  const og = window.onGenEvent;
  window.onGenEvent = (d) => {
    if (og) og(d);
    if (!d || !(d.usage || d.done)) return;
    clearTimeout(t); t = setTimeout(() => call("usage:get").then((v) => { USG.v = v; const el = $(".usage"); if (el) el.outerHTML = usageHtml(); }).catch(() => {}), 400);
  };
}
