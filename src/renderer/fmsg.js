/* hyperfactory — 메신저형 작은 창 (카카오톡처럼 한쪽에 띄워 두기). 홈(오늘의 공장) · 대화(팀 메신저) · 설정 */
/* global S, TM, ACT, esc, render, call, toast, avatarSvg, presenceOf, STATUS_LABEL, teamOpen, renderDrawer, teamPicker, hfLogo, hfWord */
(function () {
  if (window.HF_APP !== "factory") return;
  const FX = (window.FXM = { tab: "home", onTop: false });
  const I = {
    home: '<path d="M3 11l9-7 9 7v9H3z"/>', fac: '<path d="M3 21V10l5 3V10l5 3V10l5 3V4h3v17z"/>', chat: '<path d="M4 5h16v11H8l-4 4z"/>', ad: '<circle cx="12" cy="9" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/><path d="M17 4l2-2M19 7h3"/>', set: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>',
    cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', drop: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>', mini: '<path d="M5 19h14"/>', dock: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M15 4v16"/>',
  };
  const ic = (k) => '<svg viewBox="0 0 24 24">' + I[k] + "</svg>";
  const NM = ["방향", "컷", "생성", "고르기", "보관"], KS = ["lab", "plan", "gen", "review", "dock"];
  fetch("/api/app%3Awin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cmd: "state" }) }).then((r) => r.json()).then((r) => { if (r.ok) { FX.onTop = !!r.data.onTop; FX.desk = true; FX.mode = r.data.fxMode === "big" ? "big" : "slim"; if (S.view === "factory") render(); } }).catch(() => {});

  function line(u, w) {
    const cur = Math.max(0, KS.indexOf(w.stage));
    const st = KS.map((k, i) => { const v = (w.P || {})[k] || 0, done = v >= 100 && i !== cur, c = i === cur; return '<div class="fxs' + (done ? " d" : "") + (c ? " c" : "") + '"><i>' + (done ? "✓" : c ? "●" : "") + "</i><span>" + NM[i] + "</span></div>"; }).join("");
    const pk = w.busy && w.active ? '<b class="fxpk p' + cur + '"></b>' : "";
    return '<div class="fxline"><div class="fxlh"><b>' + esc(w.name || "") + "</b><span>" + esc(u.name) + " · " + (w.total || 0) + "%</span></div><div class=\"fxst\">" + st + pk + "</div></div>";
  }
  function home() {
    if (!(TM.state === "on" && TM.me)) return '<div class="fxempty"><b>팀 메신저에 들어가 주세요</b><p>같은 팀 서버에 들어가면 팀원 작업 현황과 대화가 여기 모여요.</p><button class="btn primary" data-act="fxPick">팀 들어가기</button></div>';
    const work = TM.users.map((u) => [u, (TM.work || {})[u.id]]).filter(([, w]) => w && w.pid);
    const active = work.filter(([u, w]) => w.active && presenceOf(TM.presence[u.id]) !== "offline");
    const lines = (active.length ? active : work.slice(0, 2)).map(([u, w]) => line(u, w)).join("");
    const users = TM.users.slice().sort((a, b) => (a.id === TM.me.id ? -1 : b.id === TM.me.id ? 1 : ((TM.presence[b.id] || {}).online ? 1 : 0) - ((TM.presence[a.id] || {}).online ? 1 : 0)));
    const on = users.filter((u) => u.id === TM.me.id || (TM.presence[u.id] || {}).online).length;
    const row = (u) => {
      const p = TM.presence[u.id] || {}, st = presenceOf(p), me = u.id === TM.me.id, n = TM.unread[u.id] || 0, w = (TM.work || {})[u.id];
      return '<div class="fxrow" data-act="fxOpen" data-id="' + (me ? "all" : u.id) + '"><span class="fxav ' + st + '">' + avatarSvg(u.avatar, st === "offline" ? "idle" : "happy") + "<i></i></span>" +
        '<div class="fxt"><b>' + esc(u.name) + (me ? " (나)" : "") + "</b><span>" + esc(w && w.pid ? (w.name + " · " + (w.total || 0) + "%") : (STATUS_LABEL[st] || "").replace(/^\S+\s/, "")) + "</span></div>" + (n ? "<em>" + n + "</em>" : "") + "</div>";
    };
    const d = new Date();
    return '<div class="fxh"><b>오늘의 공장</b><span>' + (d.getMonth() + 1) + "월 " + d.getDate() + "일</span></div>" + sceneCard(on, work) +
      (lines || '<div class="fxline muted">지금 돌아가는 작업이 없어요.</div>') +
      '<div class="fxsec">팀 · ' + on + "명 접속</div>" +
      '<div class="fxrow" data-act="fxOpen" data-id="all"><span class="fxav all">🏭</span><div class="fxt"><b>전체방</b><span>팀 모두에게</span></div>' + (TM.unread.all ? "<em>" + TM.unread.all + "</em>" : "") + "</div>" +
      users.filter((u) => u.id !== TM.me.id).map(row).join("");
  }
  // 원래 하이퍼 팩토리의 공장 화면 — 좁은 창에서도 같은 비율 그대로 줄여서 보여 준다
  function scene() {
    if (typeof teamFactory !== "function") return "";
    let h = ""; try { h = teamFactory({ global: true }); } catch { return ""; }
    return '<div class="fxscene"><div class="fxsin">' + h + "</div></div>";
  }
  // 메신저(홈)용 공장 카드: 바닥만 크게 잘라 보여 주는 미리보기 — 계기판·이모티콘 줄·미니맵은 숨기고, 누르면 크게 보기
  function sceneCard(on, work) {
    const h = scene(); if (!h) return "";
    const rate = work.length ? Math.round(work.reduce((n, [, w]) => n + (w.total || 0), 0) / work.length) : 0;
    return h.replace('class="fxscene"', 'class="fxscene card"').replace(/<\/div><\/div>$/, "") +
      '</div><div class="fxcard-top"><span>가동률 <b>' + rate + '%</b></span><span>' + on + '명 출근</span></div></div>';
  }
  function fitScene() {
    document.querySelectorAll(".fxscene.card").forEach((box) => {
      const inner = box.firstElementChild; if (!inner) return;
      // 창을 넓히지 않고 세로 비율로: 좁은 창에서도 공장 바닥이 세로로 꽉 차게 보인다
      const W = box.clientWidth || 1, H = Math.round(Math.max(260, Math.min(620, W * 1.25)));
      box.style.height = H + "px";
      const z = Math.max(W / 760, H / 428); // 세로 높이에 맞춰 공장 바닥 가운데를 보여 준다
      inner.style.zoom = "";
      inner.style.transform = "translate(" + Math.round((W - 760 * z) / 2) + "px," + Math.round((H - 428 * z) / 2) + "px) scale(" + z.toFixed(3) + ")";
      box.classList.toggle("tiny", W < 560);
    });
    document.querySelectorAll(".fxscene:not(.card)").forEach((box) => {
      const inner = box.firstElementChild; if (!inner) return;
      const nat = 760, w = box.clientWidth || 1;
      const big = box.classList.contains("big"), h = box.clientHeight || 1;
      const z = big ? Math.max(0.5, Math.min(2.2, w / nat, h / (inner.scrollHeight / (Number(inner.style.zoom) || 1) || 1))) : Math.min(1, w / nat); inner.style.zoom = z;
    });
  }
  window.addEventListener("resize", () => requestAnimationFrame(fitScene));
  const _rr = window.render; window.render = function () { const r = _rr.apply(this, arguments); if (S.view === "factory") requestAnimationFrame(fitScene); return r; };
  const unread = () => Object.values(TM.unread || {}).reduce((a, b) => a + b, 0);
  // ---------- 새 디자인 (카카오톡처럼): 아이콘 줄 · 대화 목록 · 대화방 · (넓은 창) 오른쪽 팀 현황 ----------
  const I2 = {
    chat: '<path d="M4 5h16v11H9l-5 4z"/>', team: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.8-3.6 3.2-5.5 6-5.5s5.2 1.9 6 5.5"/><path d="M16 5.5a3 3 0 010 5.6M18 14.6c1.6.8 2.6 2.6 3 5.4"/>',
    fac: '<path d="M3 21V10l5 3V10l5 3V10l5 3V4h3v17z"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    drop: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M12 9v11M4 13h16M12 9c-2-4-6-4-6-1s4 1 6 1c2 0 6 2 6-1s-4-3-6 1"/>', set: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>',
  };
  const ic2 = (k) => '<svg viewBox="0 0 24 24">' + (I2[k] || I[k] || "") + "</svg>";
  FX.tab = FX.tab === "home" ? "chat" : FX.tab;
  const teamOn = () => TM.state === "on" && TM.me;
  // 넓은 창 오른쪽: 팀 현황 · 공장 라인 · 공장 화면 · 오늘 일정
  function sidePanel() {
    if (!teamOn()) return "";
    const users = TM.users.slice().sort((a, b) => ((TM.presence[b.id] || {}).online ? 1 : 0) - ((TM.presence[a.id] || {}).online ? 1 : 0));
    const st = (u) => (u.id === TM.me.id ? (TM.me.status || "online") : presenceOf(TM.presence[u.id]));
    const ppl = users.map((u) => { const w = (TM.work || {})[u.id]; return '<div class="fx2-u ' + st(u) + '" data-act="fxOpen" data-id="' + (u.id === TM.me.id ? "all" : u.id) + '"><span class="fx2-av">' + avatarSvg(u.avatar, st(u) === "offline" ? "idle" : "happy") + "<i></i></span><div><b>" + esc(u.name) + (u.id === TM.me.id ? " (나)" : "") + "</b><small>" + esc(w && w.pid ? (w.name || "") + " · " + (w.total || 0) + "%" : (STATUS_LABEL[st(u)] || "").replace(/^\S+\s/, "")) + "</small></div></div>"; }).join("");
    const work = TM.users.map((u) => [u, (TM.work || {})[u.id]]).filter(([, w]) => w && w.pid);
    const lines = work.slice(0, 3).map(([u, w]) => line(u, w)).join("");
    const today = new Date(), key = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
    const ev = ((TM.board || {}).events || []).filter((e) => (e.date || "") >= key).sort((x, y) => (x.date > y.date ? 1 : -1)).slice(0, 4);
    const online = users.filter((u) => st(u) !== "offline").length;
    return '<div class="fx2-box"><div class="fx2-bh"><b>팀 현황</b><small>' + online + " / " + users.length + " 접속</small></div>" + ppl + "</div>" +
      (FX.tab === "team" ? "" : '<div class="fx2-box"><div class="fx2-bh"><b>공장 라인</b><small>' + work.length + "개 작업</small></div>" + (lines || '<p class="fx2-mut">지금 돌아가는 작업이 없어요.</p>') + "</div>" + sceneCard(online, work)) +
      '<div class="fx2-box"><div class="fx2-bh"><b>다가오는 일정</b><button class="linkbtn" data-act="fxTab" data-t="cal">일정</button></div>' + (ev.length ? ev.map((e) => '<div class="fx2-ev"><span>' + esc((e.date || "").slice(5).replace("-", "/")) + "</span>" + esc(e.title || e.text || "") + "</div>").join("") : '<p class="fx2-mut">예정된 일정이 없어요.</p>') + "</div>";
  }
  // 대화 목록 위: 검색 · 고정(플로우 데스크) · 지금 작업 중
  function listHead() {
    const working = teamOn() ? TM.users.filter((u) => { const w = (TM.work || {})[u.id]; return w && w.pid && w.active && (u.id === TM.me.id || presenceOf(TM.presence[u.id]) !== "offline"); }) : [];
    return '<div class="fx2-lh"><b>대화</b><span class="sp"></span></div>' +
      '<label class="fx2-q">' + ic2("search") + '<input id="fx2Q" placeholder="이름 · 대화 검색" value="' + esc(FX.q || "") + '"></label>' +
      (working.length ? '<div class="fx2-work"><span>지금 작업 중</span>' + working.slice(0, 6).map((u) => '<button class="fx2-wa" data-act="fxOpen" data-id="' + (u.id === TM.me.id ? "all" : u.id) + '" title="' + esc(u.name + " · " + (((TM.work || {})[u.id] || {}).name || "")) + '">' + avatarSvg(u.avatar, "happy") + "<i></i></button>").join("") + "</div>" : "") +
      '<div class="fx2-pin' + (FX.room === "ad" ? " act" : "") + '" data-act="fxRoom" data-r="ad"><span class="fx2-pav">' + hfLogo(30, "flow") + '</span><div class="tr-t"><b>플로우 데스크 <em>고정</em></b><span>지시 · 보고 · 승인 — 하이퍼 플로우와 같은 대화</span></div></div>';
  }
  window.fxListAfter = (d) => {
    // 검색어로 목록 거르기
    const q = String(FX.q || "").trim().toLowerCase();
    d.querySelectorAll(".trow").forEach((r) => { r.style.display = !q || (r.textContent || "").toLowerCase().includes(q) ? "" : "none"; });
    if (FX.room === "ad") d.querySelectorAll(".trow.act").forEach((r) => r.classList.remove("act"));
  };
  window.fxRoomEmpty = () => {
    const r = document.getElementById("tchat2"); if (!r || FX.room === "ad") return;
    r.dataset.chat = ""; r.innerHTML = '<div class="fx2-empty"><div class="fx2-emk">' + hfLogo(54) + "</div><b>대화를 골라 주세요</b><p>왼쪽에서 팀원이나 전체방을 누르면 여기서 대화해요.<br>파일은 끌어다 놓거나 Ctrl+V로 바로 보낼 수 있어요.</p></div>";
    document.querySelector(".fx2b") && document.querySelector(".fx2b").classList.remove("room-open");
  };
  window.viewFactory = function () {
    if (FX.tab === "fac") FX.tab = "team"; // 공장 화면은 '오늘의 공장'으로 합침
    const t = FX.tab, big = FX.mode === "big";
    const rb = (k, title, badge) => '<button class="fxri' + (t === k ? " on" : "") + '" data-act="fxTab" data-t="' + k + '" title="' + title + '" aria-label="' + title + '">' + ic2(k) + (badge ? "<em>" + badge + "</em>" : "") + "</button>";
    const top = '<header class="fxtop"><span class="fxbrand">' + hfLogo(22) + hfWord() + '</span><span class="sp"></span>' +
      '<button class="fxib fxmode" data-act="fxMode" title="' + (big ? "작은 창(메신저만)으로" : "넓게 보기 — 대화 · 대화방 · 팀 현황") + '">' + (big ? "작게 보기" : "넓게 보기") + "</button>" +
      (FX.desk ? '<button class="fxib' + (FX.onTop ? " on" : "") + '" data-act="fxTop" title="항상 위에 두기">' + ic("pin") + "</button>" +
        '<button class="fxib" data-act="winCmd" data-cmd="dockRight" title="화면 오른쪽에 붙이기">' + ic("dock") + "</button>" : "") + "</header>";
    const rail = '<nav class="fxrail">' + rb("chat", "대화", unread()) + rb("team", "오늘의 공장 · 팀원") + rb("cal", "일정 · 예약 지시") +
      '<button class="fxri" data-act="dropOpen" title="상자 보내기 (파일을 선물 상자로)" aria-label="상자 보내기">' + ic2("drop") + "</button>" +
      '<span class="sp"></span><button class="fxri other" data-act="openOtherApp" title="hyperflow 열기">' + hfLogo(26, "flow") + "</button>" + rb("set", "설정") + "</nav>";
    let body;
    if (t === "chat") {
      const room = FX.room === "ad" ? '<div id="fxAd" class="fxad"></div>' : '<div id="tchat2" class="tdock fxdock fx2-room"></div>';
      body = '<section class="fx2-list"><div class="fx2-lwrap">' + listHead() + '<div id="tdock" class="tdock fxdock fx2-tl"></div></div></section>' +
        '<section class="fx2-main">' + room + "</section>" + (teamOn() ? '<aside class="fx2-side">' + sidePanel() + "</aside>" : "");
    } else if (t === "team") body = '<section class="fxpane fx2-one">' + home() + "</section>" + (teamOn() ? '<aside class="fx2-side">' + sidePanel() + "</aside>" : "");
    else if (t === "fac") body = '<section class="fxstage fx2-one">' + scene().replace('class="fxscene"', 'class="fxscene big"') + "</section>";
    else if (t === "cal") body = '<section class="fxpane fx2-one"><div class="fxboard">' + (window.boardHtml ? ((window.BD && (BD.tab = FX.btab || "cal")), boardHtml()) : "") + "</div></section>";
    else body = '<section class="fxpane fx2-one"><div class="fxset">' + (window.themeSettingsHtml ? themeSettingsHtml() : "") + (window.teamSettingsHtml ? teamSettingsHtml() : "") + "</div></section>";
    const open = t === "chat" && (FX.room === "ad" || (TM.view === "chat" && TM.open));
    return '<div class="fx fx2' + (big ? " big" : "") + '">' + top + '<div class="fxbody fx2b' + (open ? " room-open" : "") + '">' + rail + body + "</div></div>";
  };
  // 그린 뒤: 목록 · 대화방 · 플로우 데스크 채우기
  const _rr2 = window.render; window.render = function () {
    const r = _rr2.apply(this, arguments);
    if (S.view === "factory" && FX.tab === "chat") setTimeout(() => {
      if (window.renderDrawer) renderDrawer();
      if (FX.room === "ad") { if (window.wchatPaint) wchatPaint(); } else if (!(TM.view === "chat" && TM.open)) window.fxRoomEmpty();
      const q = document.getElementById("fx2Q"); if (q && !q.dataset.b) { q.dataset.b = 1; q.oninput = () => { FX.q = q.value; const d = document.getElementById("tdock"); if (d) window.fxListAfter(d); }; }
    }, 0);
    return r;
  };
  Object.assign(ACT, {
    // 크게(공장 전체 + 옆에 메신저) ↔ 메신저만(좁은 창)
    async fxMode() {
      const next = FX.mode === "big" ? "slim" : "big";
      FX.mode = next;
      try { await call("app:win", { cmd: next === "big" ? "factoryBig" : "factorySlim" }); } catch {}
      render(); setTimeout(() => { if (window.renderDrawer) renderDrawer(); fitScene(); }, 120);
    },
    fxTab(d) { FX.tab = d.t; if (d.t === "chat" && FX.room !== "ad") FX.room = "chat"; render(); if (d.t === "ad") setTimeout(() => window.wchatPaint && wchatPaint(), 0); if (d.t === "chat") setTimeout(() => window.renderDrawer && renderDrawer(), 0); },
    async fxTop() { try { const r = await call("app:win", { cmd: "top" }); FX.onTop = !!r.onTop; render(); toast(FX.onTop ? "항상 위에 두었어요." : "항상 위 풀었어요."); } catch (e) { toast(e.message, true); } },
    fxOpen(d) { FX.tab = "chat"; FX.room = "chat"; render(); setTimeout(() => teamOpen(d.id), 0); },
    fxRoom(d) { FX.tab = "chat"; FX.room = d.r; if (d.r === "ad") { TM.view = "list"; TM.open = null; } render(); },
    fxPick() { if (window.teamPicker) teamPicker(); },
  });
  // 팀 소식이 오면 홈을 다시 그린다
  const _te = window.onTeamEvent;
  window.onTeamEvent = (d) => { const r = _te ? _te(d) : undefined; if (S.view === "factory") { const p = FX.tab === "team" && document.querySelector(".fx2-one"); if (p) p.innerHTML = home(); const sd = document.querySelector(".fx2-side"); if (sd) sd.innerHTML = sidePanel(); requestAnimationFrame(fitScene); } const e = document.querySelector('.fxri[data-t="chat"]'); if (e) { const n = unread(); let b = e.querySelector("em"); if (n && !b) { b = document.createElement("em"); e.appendChild(b); } if (b) { if (n) b.textContent = n; else b.remove(); } } return r; };
})();
