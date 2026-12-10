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
    return h.replace('class="fxscene"', 'class="fxscene card" data-act="fxMode" title="공장 크게 보기"') .replace(/<\/div><\/div>$/, "") +
      '</div><div class="fxcard-top"><span>가동률 <b>' + rate + '%</b></span><span>' + on + '명 출근</span></div><span class="fxcard-go">크게 보기 ⤢</span></div>';
  }
  function fitScene() {
    document.querySelectorAll(".fxscene.card").forEach((box) => {
      const inner = box.firstElementChild; if (!inner) return;
      const W = box.clientWidth || 1, H = Math.round(Math.max(170, Math.min(360, W * 0.58)));
      box.style.height = H + "px";
      const z = Math.max(W / 760, H / 428) * 1.18; // 바닥이 꽉 차게 조금 더 당겨서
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
  window.viewFactory = function () {
    const t = FX.tab;
    const pane = t === "fac" ? '<div class="fxh"><b>하이퍼 팩토리</b><span>팀 공장</span></div>' + scene() : t === "cal" ? '<div class="fxboard">' + (window.boardHtml ? ((window.BD && (BD.tab = FX.btab || "cal")), boardHtml()) : "") + "</div>" : t === "chat" ? '<div id="tdock" class="tdock fxdock"></div>' : t === "ad" ? '<div id="fxAd" class="fxad"></div>' : t === "set" ? '<div class="fxset">' + (window.themeSettingsHtml ? themeSettingsHtml() : "") + (window.teamSettingsHtml ? teamSettingsHtml() : "") + "</div>" : home();
    const rb = (k, title, badge) => '<button class="fxri' + (t === k ? " on" : "") + '" data-act="fxTab" data-t="' + k + '" title="' + title + '">' + ic(k) + (badge ? "<em>" + badge + "</em>" : "") + "</button>";
    const big = FX.mode === "big";
    const sidePane = t === "fac" ? home() : pane;
    const modeBtn = '<button class="fxib fxmode" data-act="fxMode" title="' + (big ? "메신저만 보기 (작은 창)" : "공장 전체 화면으로 크게 보기") + '">' + (big ? "메신저만" : "크게 보기") + "</button>";
    return '<div class="fx' + (big ? " big" : "") + '"><header class="fxtop"><span class="fxbrand">' + hfLogo(22) + hfWord() + '</span><span class="sp"></span>' + modeBtn +
      (FX.desk ? '<button class="fxib' + (FX.onTop ? " on" : "") + '" data-act="fxTop" title="항상 위에 두기">' + ic("pin") + "</button>" +
        '<button class="fxib" data-act="winCmd" data-cmd="dockRight" title="화면 오른쪽에 붙이기">' + ic("dock") + "</button>" +
        '<button class="fxib" data-act="winCmd" data-cmd="mini" title="작게 보기">' + ic("mini") + "</button>" : "") + "</header>" +
      '<div class="fxbody"><nav class="fxrail">' + rb("home", "홈") + rb("fac", "공장 화면") + rb("ad", "플로우 데스크 · 지시 · 보고 (하이퍼 플로우와 같은 대화)") + rb("chat", "대화", unread()) + rb("cal", "일정 · 예약 지시 · 요청") + '<button class="fxri" data-act="dropOpen" title="상자 보내기 (파일을 선물 상자로)">' + ic("drop") + "</button>" + '<button class="fxri" data-act="restOpen" title="쉼터 — 미니게임 · 스트레칭">☕</button>' + '<span class="sp"></span>' + rb("set", "설정") +
      '<button class="fxri other" data-act="openOtherApp" title="hyperflow 열기">' + hfLogo(26, "flow") + "</button></nav>" +
      (big ? '<section class="fxstage">' + scene().replace('class="fxscene"', 'class="fxscene big"') + '</section><section class="fxpane side">' + sidePane + "</section>" : '<section class="fxpane">' + pane + "</section>") + "</div></div>";
  };
  Object.assign(ACT, {
    // 크게(공장 전체 + 옆에 메신저) ↔ 메신저만(좁은 창)
    async fxMode() {
      const next = FX.mode === "big" ? "slim" : "big";
      FX.mode = next; if (next === "slim" && FX.tab === "fac") FX.tab = "chat";
      try { await call("app:win", { cmd: next === "big" ? "factoryBig" : "factorySlim" }); } catch {}
      render(); setTimeout(() => { if (window.renderDrawer) renderDrawer(); fitScene(); }, 120);
    },
    fxTab(d) { FX.tab = d.t; render(); if (d.t === "ad") setTimeout(() => window.wchatPaint && wchatPaint(), 0); if (d.t === "chat") setTimeout(() => window.renderDrawer && renderDrawer(), 0); },
    async fxTop() { try { const r = await call("app:win", { cmd: "top" }); FX.onTop = !!r.onTop; render(); toast(FX.onTop ? "항상 위에 두었어요." : "항상 위 풀었어요."); } catch (e) { toast(e.message, true); } },
    fxOpen(d) { FX.tab = "chat"; render(); setTimeout(() => teamOpen(d.id), 0); },
    fxPick() { if (window.teamPicker) teamPicker(); },
  });
  // 팀 소식이 오면 홈을 다시 그린다
  const _te = window.onTeamEvent;
  window.onTeamEvent = (d) => { const r = _te ? _te(d) : undefined; if (S.view === "factory" && FX.tab === "home") { const p = document.querySelector(".fxpane"); if (p) { p.innerHTML = home(); requestAnimationFrame(fitScene); } } const e = document.querySelector('.fxri[data-t="chat"]'); if (e) { const n = unread(); let b = e.querySelector("em"); if (n && !b) { b = document.createElement("em"); e.appendChild(b); } if (b) { if (n) b.textContent = n; else b.remove(); } } return r; };
})();
