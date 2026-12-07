/* 팀 허브 — HYPER FLOW 안에서 HYPER FACTORY 기능을 구동하는 창 (설계안 2026-12)
   스튜디오 현황(단계별 현황판) · 메신저 · 일정 · 예약 지시 · 요청 보드 · 파일 전송 · 독립 앱으로 열기 */
/* global S, TM, BD, OV, esc, ico, call, render, toast, ACT */
(function () {
  const HUB = (window.HUB = { tab: (function () { try { return localStorage.getItem("hfHubTab") || "floor"; } catch { return "floor"; } })(), show3: false });
  const STG = [["BRIEF", "브리프"], ["LOOK DEV", "룩 개발"], ["STORYBOARD", "스토리보드"], ["GENERATE", "생성"], ["REVIEW", "리뷰·셀렉"], ["DELIVER", "딜리버리"]];
  const TABS = [["floor", "스튜디오 현황"], ["msg", "메신저"], ["cal", "일정"], ["note", "예약 지시"], ["wish", "요청 보드"], ["proj", "팀 프로덕션"]];
  const _vf = window.viewFactory;
  const uname = (id) => { const u = ((window.TM && TM.users) || []).find((x) => x.id === id); return u ? u.name : ""; };

  function floor() {
    if (window.ovLoad) ovLoad();
    const mine = ((window.OV && OV.d && OV.d.prods) || []).map((p) => ({ id: p.id, name: p.name, field: p.field || "", stage: p.stage, due: p.due, who: (window.TM && TM.me && TM.me.name) || "나", local: true }));
    const seen = new Set(mine.map((p) => p.id));
    // 팀원이 공개한 프로덕션 (팀 서버) — 제작리스트 완료 비율로 대략의 단계를 잡는다
    const team = Object.values((window.TM && TM.board && TM.board.collab) || {}).filter((P) => !seen.has(P.pid)).map((P) => {
      const n = (P.items || []).length, done = (P.items || []).filter((x) => x.status === "완료").length;
      return { id: P.pid, name: P.name || P.pid, field: P.mode || "", stage: !n ? 0 : done === n ? 5 : done ? 4 : 2, due: P.due, who: uname(P.by) || "팀원", local: false };
    });
    const all = mine.concat(team);
    const cols = STG.map(([en, ko], i) => {
      const items = all.filter((p) => p.stage === i);
      return '<div class="hub-col"><div class="hub-ch"><span class="en">' + String(i + 1).padStart(2, "0") + " " + en + "</span><small>" + items.length + "</small></div><b>" + ko + "</b>" +
        items.map((p) => '<button class="hub-pc" ' + (p.local ? 'data-act="open" data-id="' + esc(p.id) + '"' : 'data-act="cdShow" data-id="' + esc(p.id) + '"') + "><b>" + esc(p.name) + "</b><small>" + esc(p.field || "") + '</small><span class="hub-pf"><i>' + esc((p.who || "").slice(0, 1)) + "</i>" + esc(p.who || "") + '<em class="' + (p.due && p.due <= new Date().toISOString().slice(0, 10) ? "hot" : "") + '">' + esc(p.due ? p.due.slice(5).replace("-", "/") : "") + "</em></span></button>").join("") +
        (items.length ? "" : '<p class="muted small">없음</p>') + "</div>";
    }).join("");
    const on = window.TM && TM.state === "on" && TM.me;
    return '<div class="hub-floor">' + cols + "</div>" +
      '<div class="hub-sec"><h2>팀원 작업 현황</h2><button class="linkbtn" data-act="hubArcade">' + (window.arcadeOn && arcadeOn() ? "공장 화면 숨기기" : "공장 화면으로 보기") + "</button></div>" +
      (window.arcadeOn && arcadeOn() && typeof teamFactory === "function" ? teamFactory({ global: true }) : "") +
      '<div id="twork">' + (on ? "" : '<div class="card muted">팀 메신저에 들어가면 팀원들의 작업 현황이 여기 보여요.</div>') + "</div>";
  }

  window.viewFactory = function () {
    const tab = HUB.tab;
    const head = '<div class="hub-head"><div><span class="en">TEAM HUB · POWERED BY HYPER FACTORY</span><h1>팀 허브</h1></div>' +
      '<div class="hub-tabs" role="tablist">' + TABS.map(([k, l]) => '<button role="tab" class="' + (tab === k ? "on" : "") + '" data-act="hubTab" data-t="' + k + '">' + l + "</button>").join("") +
      '<button data-act="dropOpen">' + ico("drop") + "파일 전송</button></div>" +
      '<button class="btn" data-act="hubStandalone">독립 앱으로 열기 ↗</button></div>';
    let body;
    if (tab === "floor") body = floor();
    else if (tab === "msg") body = '<div class="card hub-msg"><b>메신저는 오른쪽 패널에서 열려요</b><p class="muted">팀 공개 프로덕션마다 채널이 생기고, 리뷰 요청·파일 전송도 메신저로 와요. 휴대폰·브라우저에서는 HYPER FACTORY 앱으로 같은 대화를 이어 갈 수 있어요.</p><button class="btn primary" data-act="hubMsg">메신저 열기</button></div>';
    else { if (window.BD) BD.tab = tab; body = window.boardHtml ? boardHtml() : ""; }
    return '<div class="hub">' + head + body + "</div>";
  };

  Object.assign(ACT, {
    hubTab(d) { HUB.tab = d.t; try { localStorage.setItem("hfHubTab", d.t); } catch {} if (d.t === "msg" && window.wchatOpen) wchatOpen("msg"); render(); },
    hubMsg() { if (window.wchatOpen) wchatOpen("msg"); },
    hubArcade() { if (ACT.arcadeToggle) ACT.arcadeToggle(); else render(); },
    async hubStandalone() {
      let via = "";
      try { const st = await call("team:status"); via = (st.cfg && st.cfg.cloud && st.cfg.cloud.url) || st.via || ""; } catch {}
      if (!via) return toast("팀 서버가 아직 정해지지 않았어요. 설정 → 팀에서 먼저 연결해 주세요.", true);
      window.open(via.replace(/\/$/, "") + "/m/", "_blank");
    },
  });
  // 일정 메뉴는 그대로 두되, 팀 허브와 같은 탭 이름을 쓴다
  if (window.viewBoard) { const _vb = window.viewBoard; window.viewBoard = function () { return _vb().replace("<h1>일정 · 팀 보드</h1>", '<span class="en">SCHEDULE</span><h1>일정</h1>'); }; }
  window.renderHubFloor = () => { if (S.view === "factory" && HUB.tab === "floor") render(); };
})();
