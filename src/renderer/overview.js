/* 대시보드(OVERVIEW) · 렌더 큐(QUEUE) — HYPER FLOW 설계안 2026-12 */
/* global S, esc, ico, call, render, toast, ACT, VQ, USG */
(function () {
  const OV = (window.OV = { d: null, at: 0, loading: false });
  const STEP_EN = ["BRIEF", "LOOK DEV", "STORYBOARD", "GENERATE", "REVIEW", "DELIVER"];
  const FIELD_OF = { image: "STILL", video: "MOTION", stage3d: "PREVIZ", plan: "DOCS", edit: "EDIT" };
  const mins = (ms) => { const m = Math.round((ms || 0) / 60000); return m < 1 ? "1분 안" : m < 60 ? m + "분" : Math.floor(m / 60) + "시간 " + (m % 60) + "분"; };
  const dday = (d) => {
    if (!d) return "";
    const t = new Date(d + "T00:00:00"), n = new Date(); n.setHours(0, 0, 0, 0);
    const diff = Math.round((t - n) / 86400000);
    return diff === 0 ? "D-DAY" : diff > 0 ? "D-" + diff : "D+" + -diff;
  };
  // 기록 시각은 "2026. 12. 4. 22:10:18"(ko-KR) 이거나 ISO
  const when = (at) => { const m = /(\d{4})\.\s*(\d+)\.\s*(\d+)\.?\s*(\d+):(\d+)(?::(\d+))?/.exec(String(at || "")); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime() : new Date(at).getTime(); };
  window.hfWhen = when;
  const ago = (at) => { const t = when(at); if (!t) return ""; const s = (Date.now() - t) / 1000; return s < 60 ? "방금" : s < 3600 ? Math.round(s / 60) + "분 전" : s < 86400 ? Math.round(s / 3600) + "시간 전" : Math.round(s / 86400) + "일 전"; };

  async function load(force) {
    if (OV.loading || (!force && OV.d && Date.now() - OV.at < 15000)) return;
    OV.loading = true;
    try { OV.d = await call("overview:get"); OV.at = Date.now(); } catch { OV.d = OV.d || { prods: [], approvals: [], reports: [] }; }
    OV.loading = false;
    if (S.view === "overview") render();
  }
  window.ovLoad = load;

  window.viewOverview = function () {
    load();
    const d = OV.d || { prods: [], approvals: [], reports: [] };
    const q = VQ && VQ.q, rows = (q && q.rows) || [];
    const today = new Date();
    const wk = ["일", "월", "화", "수", "목", "금", "토"][today.getDay()];
    const soon = d.prods.filter((p) => { const x = dday(p.due); return x && (x === "D-DAY" || (/^D-\d+$/.test(x) && Number(x.slice(2)) <= 7)); }).length;
    const queueN = rows.length + ((q && q.waitImages) || []).length + (q && q.imageNow ? 1 : 0);
    const kpi = (en, n, sub, cls, extra) => '<div class="ov-kpi"><span class="en">' + en + '</span><b class="' + (cls || "") + '">' + n + (extra || "") + "</b><small>" + sub + "</small></div>";
    const stepBar = (st) => '<span class="ov-steps" aria-hidden="true">' + STEP_EN.map((_, i) => '<i class="' + (i < st ? "d" : i === st ? "n" : "") + '"></i>').join("") + "</span>";
    const card = (p) => '<button class="ov-card" data-act="open" data-id="' + esc(p.id) + '">' +
      '<span class="ov-top"><span class="tag">' + esc(p.field || "분야 미정") + '</span><span class="en">' + esc(FIELD_OF[p.mode] || "STILL") + "</span></span>" +
      (p.thumb ? '<span class="ov-th"><img src="' + esc(p.thumb) + '" alt=""></span>' : "") +
      "<b>" + esc(p.name) + '</b><small class="ov-st">' + String(p.stage + 1).padStart(2, "0") + " " + esc(p.stageName) +
      (p.running ? " · 생성 중" : p.queued ? " · 큐 대기" : p.planning ? " · 기획 중" : "") +
      (p.cuts ? " · " + p.cuts + "컷" : "") + (p.selects ? " · 고르기 " + p.selects : "") + "</small>" + stepBar(p.stage) +
      '<span class="ov-foot"><span>' + (p.visibility === "team" ? (p.shared ? "팀 공개 · 공유 드라이브" : "팀 공개") : "비공개") + "</span><span class=\"" + (/^D-[0-2]$|DAY|D\+/.test(dday(p.due)) ? "hot" : "") + '">' + esc(dday(p.due) || "마감 미정") + "</span></span></button>";
    const appr = d.approvals.length ? d.approvals.slice(0, 5).map((a) => '<div class="ov-li"><span class="tag warn">승인</span><span class="grow">' + esc(a.project) + " · " + esc(String(a.text).slice(0, 40)) + '</span><button class="linkbtn" data-act="open" data-id="' + esc(a.pid) + '">검토</button></div>').join("") : '<p class="muted">승인 기다리는 생성이 없어요.</p>';
    const reps = d.reports.length ? d.reports.slice(0, 5).map((r) => '<div class="ov-li"><span class="grow">' + esc(r.project) + " · " + esc(String(r.text).slice(0, 60)) + '</span><small class="muted">' + ago(r.at) + "</small></div>").join("") : '<p class="muted">아직 보고가 없어요.</p>';
    return '<div class="ov">' +
      '<div class="ov-head"><div><span class="en">' + ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"][today.getDay()] + " · " + (today.getMonth() + 1) + "월 " + today.getDate() + "일 " + wk + '요일</span><h1>오늘의 프로덕션</h1></div>' +
      '<button class="btn primary" data-act="newProject">+ 새 프로젝트</button></div>' +
      '<div class="ov-kpis">' + kpi("ACTIVE", d.prods.length, "진행 중 프로덕션") + kpi("APPROVAL", d.approvals.length, "생성 승인 대기", d.approvals.length ? "warn" : "") +
      kpi("LIVE", queueN, "진행 중인 작업" + (q && q.totalLeft ? " · 약 " + mins(q.totalLeft) : ""), "") + kpi("DUE THIS WEEK", soon, "7일 안 마감", soon ? "err" : "") + "</div>" +
      '<div class="ov-sec"><h2>진행 중 프로덕션</h2><button class="linkbtn" data-nav="projects">모두 보기</button></div>' +
      (d.prods.length ? '<div class="ov-grid">' + d.prods.slice(0, 9).map(card).join("") + "</div>" : '<div class="card muted">아직 프로덕션이 없어요. 「+ 새 프로젝트」이나 오른쪽 명령창에서 바로 시작하세요.</div>') +
      '<div class="ov-two"><section class="ov-box"><div class="ov-bh"><h2>승인 대기</h2><span class="en">APPROVALS</span></div>' + appr + "</section>" +
      '<section class="ov-box"><div class="ov-bh"><h2>최근 보고</h2><button class="linkbtn en" data-nav="factory">TEAM HUB</button></div>' + reps + "</section></div></div>";
  };

  // ---------- 렌더 큐 ----------
  window.viewQueue = function () {
    const q = (VQ && VQ.q) || { rows: [], waitImages: [], done: [], avg: {} };
    const v = (USG && USG.v) || {}, f = v.flow, g = v.gpt, cl = v.claude || {};
    const TL = { runway: "Runway · Unlimited", flow: "Flow · Veo 3.1 Lite", higgsfield: "Higgsfield · 크레딧" };
    const imgNow = q.imageNow ? '<div class="qx-now"><div class="qx-nh"><span class="tag">NOW</span><b>' + esc(q.imageNow) + "</b>" + (q.imageProg ? '<span class="grow"></span><span class="mono">' + q.imageProg.n + " / " + q.imageProg.total + "</span>" : "") + "</div>" +
      (q.imageProg ? '<progress max="' + q.imageProg.total + '" value="' + Math.max(0, q.imageProg.n - 1) + '"></progress><small>' + esc(q.imageProg.label || "") + (q.imageStep ? " · 단계: " + esc(q.imageStep) : "") + "</small>" : "") + "</div>" : '<p class="muted">지금 그리는 이미지가 없어요.</p>';
    const imgWait = (q.waitImages || []).map((w, i) => '<div class="qx-row"><span class="mono">' + (i + 2) + '</span><span class="grow"><b>' + esc(w.project) + "</b> <small>· 컷 " + w.scenes + "개 · " + (w.total || w.scenes) + "장</small></span></div>").join("");
    const vrows = (q.rows || []);
    const vNow = vrows.find((r) => r.status === "생성 중");
    const vidNow = vNow ? '<div class="qx-now"><div class="qx-nh"><span class="tag">NOW</span><b>' + esc(vNow.scene) + "</b><small>" + esc(vNow.project) + '</small><span class="grow"></span><span class="mono">' + mins(vNow.elapsed) + " 지남 · 약 " + mins(vNow.left) + " 남음</span></div>" +
      '<progress max="100" value="' + Math.min(95, Math.round(vNow.elapsed / Math.max(1, vNow.elapsed + vNow.left) * 100)) + '"></progress><small>' + esc(TL[vNow.tool] || vNow.tool) + (q.runwayStep ? " · 지금 단계: " + esc(q.runwayStep) : "") + (q.runwayHint ? " · 화면 표시: " + esc(q.runwayHint) : "") + "</small></div>" : '<p class="muted">지금 만드는 영상이 없어요.</p>';
    const vidWait = vrows.filter((r) => r !== vNow).map((r) => '<div class="qx-row"><span class="mono">' + r.order + '</span><span class="grow"><b>' + esc(r.scene) + "</b> <small>· " + esc(r.project) + " · " + esc(TL[r.tool] || r.tool) + '</small></span><span class="qx-t">약 ' + mins(r.startIn) + " 뒤 시작</span><span class=\"qx-t\">" + mins(r.doneIn) + " 뒤 끝</span></div>").join("");
    const bar = (left) => '<progress class="ubp2" max="100" value="' + Math.max(0, Math.min(100, Math.round(left))) + '"></progress>';
    const gp = g && g.primary, gs = g && g.secondary;
    return '<div class="ov qx">' +
      '<div class="ov-head"><div><span class="en">LIVE JOBS</span><h1>진행 중인 작업</h1><p class="sub">모든 프로덕션의 생성 작업이 기다리지 않고 동시에 진행돼요' + (q.totalLeft ? " · 영상 전체 약 <b>" + mins(q.totalLeft) + "</b>" : "") + "</p></div>" +
      '<button class="btn" data-act="qxRefresh">' + ico("refresh") + "새로 읽기</button></div>" +
      '<div class="qx-wrap"><div class="qx-main">' +
      '<section class="ov-box"><div class="ov-bh"><h2>이미지 생성</h2><span class="tag acc">Flow · Nano Banana 2.1</span></div>' + imgNow + (imgWait ? '<div class="qx-list"><div class="en qx-lh">NEXT</div>' + imgWait + "</div>" : "") + "</section>" +
      '<section class="ov-box"><div class="ov-bh"><h2>영상 생성</h2><span class="tag acc">Runway Unlimited · Flow Veo</span></div>' + vidNow + (vidWait ? '<div class="qx-list"><div class="en qx-lh">NEXT</div>' + vidWait + "</div>" : "") +
      ((q.done || []).length ? '<div class="qx-done"><span class="en">RECENT</span> ' + q.done.slice(0, 5).map((x) => esc(x.scene) + " " + (x.status === "완료" ? "✓ " + mins(x.took) : esc(x.status))).join(" · ") + "</div>" : "") + "</section>" +
      '<p class="muted small">남은 시간은 이 PC에서 최근 처리한 작업 시간(Runway 약 ' + mins(q.avg && q.avg.runway) + ", Flow 약 " + mins(q.avg && q.avg.flow) + ")으로 어림합니다. Runway Unlimited는 서버 대기열에 따라 더 걸릴 수 있어요.</p></div>" +
      '<aside class="qx-side"><div class="en">RESOURCES</div><h2>리소스 · 사용량</h2>' +
      '<div class="ov-box"><b>Google Flow</b>' + (f && f.credits != null ? '<div class="qx-big">' + f.credits.toLocaleString() + "<small> 크레딧 남음</small></div><small class=\"muted\">오늘 −" + (f.usedToday || 0) + (f.reset ? " · " + esc(f.reset) + " 초기화" : "") + "</small>" : '<small class="muted">Flow 창이 열려 있을 때 읽어 와요.</small>') + "</div>" +
      '<div class="ov-box"><b>ChatGPT</b>' + (gp ? '<div class="qx-kv"><span>5시간 한도</span><span>' + Math.round(100 - gp.usedPercent) + "% 남음</span></div>" + bar(100 - gp.usedPercent) + (gs ? '<div class="qx-kv"><span>주간 한도</span><span>' + Math.round(100 - gs.usedPercent) + "% 남음</span></div>" + bar(100 - gs.usedPercent) : "") : '<small class="muted">로그인하면 한도를 보여 줘요.</small>') + "</div>" +
      '<div class="ov-box"><b>Claude · 기획 엔진</b><div>오늘 ' + (cl.runs || 0) + "회 · 토큰 " + (cl.tokens >= 1000 ? Math.round(cl.tokens / 1000) + "K" : cl.tokens || 0) + '</div><small class="muted">동시에 최대 3개 프로덕션 기획' + (v.claudeLimit ? " · 지금 한도 도달" : "") + "</small></div>" +
      '<div class="ov-box"><b>Runway</b> <span class="tag ok">UNLIMITED</span><small class="muted">크레딧 모드는 쓰지 않아요.</small></div>' +
      "</aside></div></div>";
  };
  Object.assign(ACT, {
    async qxRefresh() { try { VQ.q = await call("vid:queue"); } catch {} try { if (window.usageRefresh) await window.usageRefresh(true); } catch {} render(); },
  });
  // 큐 소식이 오면 큐 화면·대시보드를 새로 그린다
  const _vq = window.onVqueueEvent;
  window.onVqueueEvent = (q) => { if (_vq) _vq(q); if (S.view === "queue" || S.view === "overview") { const a = document.activeElement; if (!(a && /INPUT|TEXTAREA/.test(a.tagName))) render(); } };
  // 프로덕션 목록이 바뀌면 대시보드 숫자도 새로
  setInterval(() => { if (S.view === "overview" && document.visibilityState === "visible") load(true); }, 30000);
})();
