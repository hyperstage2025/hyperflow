/* 팀 허브 — HYPER FLOW 안에서 HYPER FACTORY 기능을 구동하는 창 (설계안 2026-12)
   팩토리 플로어 · 메신저 · 일정 · 예약 지시 · 요청 보드 · 상자 보내기 — 한 화면에 꽉 차게 */
/* global S, TM, BD, OV, esc, ico, call, render, toast, ACT */
(function () {
  const HUB = (window.HUB = { tab: (function () { try { return localStorage.getItem("hfHubTab") || "floor"; } catch { return "floor"; } })(), show3: false });
  const STG = [["BRIEF", "브리프"], ["LOOK DEV", "룩 개발"], ["STORYBOARD", "스토리보드"], ["GENERATE", "생성"], ["PICK", "고르기"]];
  const TABS = [["floor", "팩토리 플로어"], ["msg", "메신저"], ["cal", "일정"], ["note", "예약 지시"], ["wish", "요청 보드"], ["proj", "팀 프로덕션"]];
  const _vf = window.viewFactory;
  const uname = (id) => { const u = ((window.TM && TM.users) || []).find((x) => x.id === id); return u ? u.name : ""; };

  function prodsAll() {
    if (window.ovLoad && window.HF_APP !== "factory") ovLoad();
    const mine = ((window.OV && OV.d && OV.d.prods) || []).map((p) => ({ id: p.id, name: p.name, field: p.field || "", stage: p.stage, due: p.due, who: (window.TM && TM.me && TM.me.name) || "나", local: true }));
    const seen = new Set(mine.map((p) => p.id));
    const team = Object.values((window.TM && TM.board && TM.board.collab) || {}).filter((P) => !seen.has(P.pid)).map((P) => {
      const n = (P.items || []).length, done = (P.items || []).filter((x) => x.status === "완료").length;
      return { id: P.pid, name: P.name || P.pid, field: P.mode || "", stage: !n ? 0 : done === n ? 5 : done ? 4 : 2, due: P.due, who: uname(P.by) || "팀원", local: false };
    });
    return mine.concat(team);
  }
  // 단계별 현황 — 한 줄 높이로 고정, 넘치면 +N
  function kanban() {
    const all = prodsAll();
    return '<div class="hx-kan">' + STG.map(([en, ko], i) => {
      const items = all.filter((p) => p.stage === i), show = items.slice(0, 2);
      return '<div class="hx-col"><div class="hx-ch"><span class="en">' + String(i + 1).padStart(2, "0") + " " + en + '</span><b>' + items.length + "</b></div><div class=\"hx-k\">" + ko + "</div>" +
        show.map((p) => '<button class="hx-pc" ' + (p.local ? 'data-act="open" data-id="' + esc(p.id) + '"' : 'data-act="cdShow" data-id="' + esc(p.id) + '"') + ' title="' + esc(p.name) + '"><span>' + esc(p.name) + '</span><i>' + esc((p.who || "").slice(0, 1)) + "</i></button>").join("") +
        (items.length > 2 ? '<button class="hx-more" data-act="hubTab" data-t="proj">+' + (items.length - 2) + "</button>" : items.length ? "" : '<span class="hx-none">없음</span>') + "</div>";
    }).join("") + "</div>";
  }
  // 오른쪽: 팀원 · 오늘 일정 · 예약 지시
  function side() {
    const on = window.TM && TM.state === "on" && TM.me;
    if (!on) return '<aside class="hx-side"><div class="hx-box"><b>팀에 들어가기</b><p class="muted small">팀 메신저에 들어가면 팀원 접속 상태와 작업이 여기 보여요.</p><button class="btn primary" data-act="wcTeamPick">팀 들어가기</button></div></aside>';
    const users = TM.users.slice().sort((a, b) => ((TM.presence[b.id] || {}).online ? 1 : 0) - ((TM.presence[a.id] || {}).online ? 1 : 0));
    const st = (u) => (window.presenceOf ? presenceOf(TM.presence[u.id]) : "offline");
    const ppl = users.map((u) => '<div class="hx-u ' + st(u) + '"><span class="hx-av">' + (window.avatarSvg ? avatarSvg(u.avatar, st(u) === "offline" ? "idle" : "happy") : "") + '<i></i></span><div><b>' + esc(u.name) + (u.id === TM.me.id ? " (나)" : "") + "</b><small>" + esc(window.workLine ? workLine((TM.work || {})[u.id]).replace("작업 중인 프로젝트 없음", st(u) === "offline" ? "오프라인" : "대기 중") : "") + "</small></div></div>").join("");
    const today = new Date(), key = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
    const b = TM.board || {};
    const ev = (b.events || []).filter((e) => (e.date || "") >= key).sort((x, y) => (x.date > y.date ? 1 : -1)).slice(0, 4);
    const notes = (b.notes || []).filter((n) => !n.done).slice(-3).reverse();
    const online = users.filter((u) => st(u) !== "offline").length;
    return '<aside class="hx-side">' +
      '<div class="hx-box hx-grow"><div class="hx-bh"><b>팀원</b><small>' + online + " / " + users.length + ' 접속</small></div><div class="hx-list">' + ppl + "</div></div>" +
      '<div class="hx-box"><div class="hx-bh"><b>다가오는 일정</b><button class="linkbtn" data-act="hubTab" data-t="cal">일정</button></div>' + (ev.length ? ev.map((e) => '<div class="hx-ev"><span>' + esc((e.date || "").slice(5).replace("-", "/")) + "</span>" + esc(e.title || e.text || "") + "</div>").join("") : '<p class="muted small">예정된 일정이 없어요.</p>') + "</div>" +
      '<div class="hx-box"><div class="hx-bh"><b>예약 지시</b><button class="linkbtn" data-act="hubTab" data-t="note">모두</button></div>' + (notes.length ? notes.map((n) => '<div class="hx-ev">' + esc(n.text || n.title || "") + "</div>").join("") : '<p class="muted small">남은 지시가 없어요.</p>') + "</div>" +
      "</aside>";
  }
  function floor() {
    const arc = window.arcadeOn && arcadeOn() && typeof teamFactory === "function";
    return '<div class="hx-floor">' + kanban() +
      '<div class="hx-stage">' + (arc ? teamFactory({ global: true }) : '<div class="hx-off"><p class="muted">공장 화면이 꺼져 있어요.</p><button class="btn" data-act="hubArcade">공장 화면 켜기</button></div>') + "</div>" + side() + "</div>";
  }

  window.viewFactory = function () {
    const tab = HUB.tab, app = window.HF_APP === "factory";
    const head = '<div class="hub-head">' + (app ? '<div class="hx-brand"><svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true"><rect x="1" y="1" width="24" height="24" rx="7" fill="none" stroke="#5FD6C2" stroke-width="2"/><path d="M9 19V7h8M9 13h6" stroke="#ECEEF3" stroke-width="2" stroke-linecap="round" fill="none"/></svg><div><b>HYPER FACTORY</b><span class="en">TEAM STUDIO</span></div></div>' : '<div><span class="en">TEAM · HYPER FACTORY</span><h1>하이퍼 팩토리</h1></div>') +
      '<div class="hub-tabs" role="tablist">' + TABS.map(([k, l]) => '<button role="tab" class="' + (tab === k ? "on" : "") + '" data-act="hubTab" data-t="' + k + '">' + l + "</button>").join("") +
      '<button data-act="dropOpen">' + ico("drop") + "상자 보내기</button>" + '<button data-act="restOpen">☕ 쉼터</button></div>' +
      (app ? (window.TM && TM.me ? '<span class="hx-me">' + esc(TM.me.name) + "</span>" : "") : '<button class="btn hx-open" data-act="openOtherApp" title="하이퍼 팩토리 앱(메신저 창)을 따로 엽니다">메신저로 열기 ↗</button>') + "</div>";
    let body;
    if (tab === "floor") body = floor();
    else if (tab === "msg") body = '<div class="hx-full hx-msg"><div data-slot="hubdock"></div></div>';
    else { if (window.BD) BD.tab = tab; body = '<div class="hx-full">' + (window.boardHtml ? boardHtml() : "") + "</div>"; }
    return '<div class="hub hubx">' + head + body + "</div>";
  };

  Object.assign(ACT, {
    hubTab(d) { HUB.tab = d.t; try { localStorage.setItem("hfHubTab", d.t); } catch {} render(); },
    hubMsg() { if (window.wchatOpen) wchatOpen("msg"); },
    hubArcade() { if (ACT.arcadeToggle) ACT.arcadeToggle(); else render(); },
    async hubStandalone() {
      let err = "";
      try { const r = await call("factory:launch"); if (r && r.ok) return toast("HYPER FACTORY 앱을 열었어요."); err = (r && r.error) || ""; } catch (e) { err = e.message || String(e); }
      // 설치된 앱 안에서는 웹 페이지로 대신 열지 않는다
      if (document.documentElement.classList.contains("app") || /[?&]shell=/.test(location.search) || navigator.userAgent.includes("Electron")) return toast("HYPER FACTORY 앱을 열지 못했어요. " + err, true);
      let via = "";
      try { const st = await call("team:status"); via = (st.cfg && st.cfg.cloud && st.cfg.cloud.url) || st.via || ""; } catch {}
      if (!via) return toast("팀 서버가 아직 정해지지 않았어요. 설정 → 팀에서 먼저 연결해 주세요.", true);
      window.open(via.replace(/\/$/, "") + "/m/", "_blank");
    },
  });
  // 일정 메뉴는 그대로 두되, 팀 허브와 같은 탭 이름을 쓴다
  if (window.viewBoard) { const _vb = window.viewBoard; window.viewBoard = function () { return _vb().replace("<h1>일정 · 팀 보드</h1>", '<span class="en">SCHEDULE</span><h1>일정</h1>'); }; }
  // 메신저 탭: 오른쪽 패널의 메신저 칸을 허브 화면으로 옮겨 크게 쓴다
  const _render = window.render;
  window.render = function () {
    const r = _render.apply(this, arguments);
    try {
      const slot = document.querySelector('.hubx [data-slot="hubdock"]'), d = window.__tdock;
      if (slot && d) {
        slot.replaceWith(d);
        if (window.TM && TM.state === "on" && TM.me) { if (typeof renderDrawer === "function") renderDrawer(); }
        else d.innerHTML = '<div class="wcempty"><b>팀 메신저</b><p>팀에 들어가면 팀원과 대화하고 노크할 수 있어요.</p><button class="btn primary" data-act="wcTeamPick">팀 들어가기</button></div>';
      }
    } catch {}
    return r;
  };
  window.renderHubFloor = () => { if (S.view === "factory" && HUB.tab === "floor") render(); };
})();
