/* 작업 채팅 — 화면 아래 채팅창 하나로 지시·질문·파일 찾기. 진행·보고·승인 요청이 대화로 돌아온다. */
/* global S, HM, GEN, ACT, esc, ico, call, toast, render, openProject, mdLite, runAction */
(function () {
  const CH = (window.CH = { open: false, msgs: [], busy: false, orders: {}, target: "auto", loaded: false });
  const ST = { "완료": "ok", "진행 중": "run", "정리 중": "run", "그리는 중": "run", "승인 대기": "warn", "멈춤": "err", "오류": "err" };
  const ROLE = { direction: "아트디렉터", planning: "기획", generate: "그리기", review: "검수" };
  const el = document.createElement("aside"); el.id = "wchat"; document.body.appendChild(el);

  const curPid = () => (S.view === "project" && S.cur ? S.cur.id : null);
  const targetPid = () => (CH.target === "auto" ? curPid() : CH.target === "new" ? null : CH.target);
  const pname = (id) => { const p = (S.projects || []).find((x) => x.id === id); return p ? p.name : id || ""; };
  const visible = () => S.settings && S.settings.workspace && S.settings.setupDone && S.view !== "start" && !document.body.classList.contains("phone");

  async function load() {
    try { CH.msgs = await call("work:history"); } catch { CH.msgs = []; }
    const pids = [...new Set(CH.msgs.filter((m) => m.order && m.pid).map((m) => m.pid))].slice(-8);
    await Promise.all(pids.map((p) => call("ad:list", { id: p }).then((os) => { CH.orders[p] = os; }).catch(() => {})));
    CH.loaded = true;
  }
  const summary = () => {
    const all = Object.values(CH.orders).flat();
    return { wait: all.filter((o) => o.status === "승인 대기").length, run: all.filter((o) => ["진행 중", "정리 중", "그리는 중"].includes(o.status)).length };
  };

  function orderCard(pid, oid) {
    const o = (CH.orders[pid] || []).find((x) => x.id === oid);
    if (!o) return '<div class="wco muted">팀 작업을 불러오는 중…</div>';
    const steps = '<div class="wcsteps">' + o.steps.map((s) => '<i class="' + (ST[s.status] || "") + '" title="' + esc((ROLE[s.role] || "") + " · " + s.title + " · " + s.status) + '"></i>').join("") + "</div>";
    const reps = o.reports.slice(-3).map((r) => '<div class="wcrep' + (r.kind === "error" ? " err" : "") + '"><b>' + esc(ROLE[r.role] || "팀") + "</b> " + esc(r.text).replace(/\n/g, "<br>") + "</div>").join("");
    const acts = o.status === "승인 대기"
      ? '<button class="btn small primary" data-act="wcDraw" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">' + ico("play") + "확인하고 그리기</button>" + '<button class="btn small ghost" data-act="wcSkip" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">이번엔 안 그리기</button>'
      : o.status === "멈춤" ? '<button class="btn small" data-act="wcRetry" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">다시 이어서</button>' : "";
    return '<div class="wco ' + (ST[o.status] || "") + '"><div class="wcoh"><span class="pill ' + (ST[o.status] || "") + '">' + esc(o.status) + "</span>" +
      '<button class="wclink" data-act="wcOpen" data-pid="' + esc(pid) + '">' + esc(pname(pid)) + " 열기</button></div>" + steps + reps +
      (acts ? '<div class="wcacts">' + acts + "</div>" : "") + "</div>";
  }
  function fileList(files) {
    if (!files || !files.length) return "";
    return '<div class="wcfiles">' + files.slice(0, 12).map((f) => '<div class="wcf"><div class="wcft"><b>' + esc(f.name) + "</b><em>" + esc(f.rel || f.path) + (f.size ? " · " + esc(f.size) : "") + (f.mtime ? " · " + esc(f.mtime) : "") + "</em></div>" +
      '<button class="btn small" data-act="wcFileOpen" data-p="' + esc(f.path) + '">열기</button><button class="btn small ghost" data-act="wcFileReveal" data-p="' + esc(f.path) + '">폴더</button></div>').join("") + "</div>";
  }
  function msgHtml(m, i) {
    if (m.role === "user") return '<div class="wcm me"><div class="wcb">' + esc(m.text).replace(/\n/g, "<br>") + "</div>" + (m.pid ? '<div class="wctag">' + esc(pname(m.pid)) + "</div>" : "") + "</div>";
    const acts = m.actions && m.actions.length ? '<div class="wcacts">' + m.actions.map((a, k) => '<button class="btn small" data-act="wcAction" data-i="' + i + '" data-k="' + k + '">' + esc(a.label || "열기") + "</button>").join("") + "</div>" : "";
    return '<div class="wcm ai">' + (m.text ? '<div class="wcb">' + (typeof mdLite === "function" ? mdLite(m.text) : esc(m.text)) + "</div>" : "") + acts + fileList(m.files) + (m.order ? orderCard(m.pid, m.order) : "") + "</div>";
  }
  function targetSel() {
    const cp = curPid(), ps = (S.projects || []).slice(0, 40);
    const opt = (v, l) => '<option value="' + esc(v) + '"' + (CH.target === v ? " selected" : "") + ">" + esc(l) + "</option>";
    return '<select id="wcTarget" title="지시를 받을 프로젝트">' + opt("auto", cp ? "지금 프로젝트: " + pname(cp) : "알아서 (필요하면 새 프로젝트)") + opt("new", "새 프로젝트로") +
      ps.filter((p) => p.id !== cp).map((p) => opt(p.id, p.name)).join("") + "</select>";
  }
  // ---------- 오른쪽 패널: 작업 채팅 | 팀 메신저 ----------
  // 고정(📌)이면 늘 펼쳐져 있고, 아니면 일이 생길 때 펼쳐졌다가 한동안 손대지 않으면 저절로 접힌다.
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
  CH.pin = store("hfWcPin") === "1"; CH.tab = store("hfWcTab") || "work"; CH.open = CH.pin || store("hfWcOpen") !== "0";
  const tdock = Object.assign(document.createElement("div"), { id: "tdock", className: "tdock wcdock" });
  let idleT = null, hover = false;
  const unread = () => { try { return Object.values(window.TM && TM.unread || {}).reduce((a, b) => a + b, 0); } catch { return 0; } };
  function armIdle() {
    clearTimeout(idleT);
    if (CH.pin || !CH.open) return;
    idleT = setTimeout(() => {
      const t = el.querySelector("#wcText"), focused = el.contains(document.activeElement);
      if (hover || focused || CH.busy || (t && t.value.trim())) return armIdle();
      CH.open = false; paint();
    }, 25000);
  }
  function openPanel(tab) { if (tab) { CH.tab = tab; store("hfWcTab", tab); } CH.open = true; store("hfWcOpen", "1"); paint(); armIdle(); }
  window.wchatOpen = openPanel;
  el.addEventListener("mouseenter", () => { hover = true; });
  el.addEventListener("mouseleave", () => { hover = false; armIdle(); });
  function workBody() {
    const ex = curPid() ? ["장면 4개 더 만들어서 그려줘", "전체적으로 더 어둡고 차갑게", "지금 어디까지 됐어?"] : ["오프닝 영상 시안 만들어줘", "share에서 무대 도면 찾아줘", "작업 폴더 자료 분석해서 작업 리스트 만들어줘"];
    return '<div class="wctg">' + targetSel() + "</div>" +
      '<div class="wcmsgs" id="wcMsgs">' + (CH.msgs.length ? CH.msgs.map(msgHtml).join("") : '<div class="wcempty"><b>클로드에게 말하듯 적어 주세요</b><p>일을 맡기면 아트디렉터가 팀에 나눠 진행하고, 진행 상황과 승인 요청이 여기로 돌아와요. 질문도, 파일 찾기도 여기서 해요.</p></div>') +
      (CH.busy ? '<div class="wcm ai"><div class="wcb typing"><span></span><span></span><span></span></div></div>' : "") + "</div>" +
      '<div class="wcex">' + ex.map((t) => '<button data-act="wcEx" data-t="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div>" +
      '<div class="wcbar"><textarea id="wcText" rows="1" placeholder="' + (curPid() ? esc(pname(curPid())) + "에 지시하거나 물어보세요" : "무엇을 할까요?") + '">' + esc(CH.draft || "") + "</textarea>" +
      '<button class="wcsend" data-act="wcSend" title="보내기 (Enter)"' + (CH.busy ? " disabled" : "") + ">" + ico("send") + "</button></div>";
  }
  function paint() {
    if (!visible()) { el.className = "hidden"; document.body.classList.remove("wc-open", "wc-rail"); return; }
    const sm = summary(), un = unread();
    const keepMsgScroll = el.querySelector("#wcMsgs");
    if (tdock.parentNode) tdock.remove();
    el.className = "wcd " + (CH.open ? "open" : "rail");
    document.body.classList.toggle("wc-open", CH.open); document.body.classList.toggle("wc-rail", !CH.open);
    if (!CH.open) {
      el.innerHTML = '<button class="wcr" data-act="wcRail" data-t="work" title="작업 채팅">' + ico("chat") + "<span>작업</span>" + (sm.wait ? '<i class="warn">' + sm.wait + "</i>" : sm.run ? '<i class="run">' + sm.run + "</i>" : "") + "</button>" +
        '<button class="wcr" data-act="wcRail" data-t="msg" title="팀 메신저">' + ico("team") + "<span>메신저</span>" + (un ? "<i>" + un + "</i>" : "") + "</button>" +
        '<span class="sp"></span><button class="wcr" data-act="wcRail" data-t="" title="펼치기">' + ico("back") + "</button>";
      return;
    }
    const tabs = '<div class="wch"><div class="wctabs"><button class="' + (CH.tab === "work" ? "on" : "") + '" data-act="wcTab" data-t="work">작업 채팅' + (sm.wait ? ' <i class="warn">' + sm.wait + "</i>" : "") + "</button>" +
      '<button class="' + (CH.tab === "msg" ? "on" : "") + '" data-act="wcTab" data-t="msg">팀 메신저' + (un ? " <i>" + un + "</i>" : "") + "</button></div>" +
      '<button class="ib" data-act="dropOpen" title="파일 보내기 (팀원에게)">📦</button>' + '<button class="ib' + (CH.pin ? " on" : "") + '" data-act="wcPin" title="' + (CH.pin ? "고정 풀기 (쓰지 않으면 저절로 접혀요)" : "펼친 채로 고정") + '">' + ico("pin") + "</button>" +
      (CH.tab === "work" ? '<button class="ib" data-act="wcClear" title="대화 지우기">' + ico("trash") + "</button>" : "") +
      '<button class="ib" data-act="wcFold" title="접기">' + ico("back") + "</button></div>";
    el.innerHTML = tabs + (CH.tab === "msg" ? '<div class="wcmsg" data-slot="tdock"></div>' : workBody());
    if (CH.tab === "msg") {
      const slot = el.querySelector('[data-slot="tdock"]'); slot.replaceWith(tdock);
      if (window.TM && TM.state === "on" && TM.me) { if (typeof renderDrawer === "function") renderDrawer(); }
      else tdock.innerHTML = '<div class="wcempty"><b>팀 메신저</b><p>팀에 들어가면 팀원과 대화하고 노크할 수 있어요. 메신저 앱(휴대폰)과 같은 대화예요.</p><button class="btn primary" data-act="wcTeamPick">팀 메신저 들어가기</button></div>';
      return;
    }
    const t = el.querySelector("#wcText");
    t.oninput = () => { CH.draft = t.value; t.style.height = "auto"; t.style.height = Math.min(160, t.scrollHeight) + "px"; };
    t.onfocus = () => clearTimeout(idleT);
    t.onblur = () => armIdle();
    t.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ACT.wcSend(); } if (e.key === "Escape") { t.blur(); if (!CH.pin) { CH.open = false; paint(); } } };
    t.style.height = "auto"; t.style.height = Math.min(160, t.scrollHeight) + "px";
    const sel = el.querySelector("#wcTarget"); if (sel) sel.onchange = () => { CH.target = sel.value; };
    const box = el.querySelector("#wcMsgs"); if (box) box.scrollTop = box.scrollHeight;
  }
  // 메시지 칸만 다시 (입력 중인 글은 그대로)
  function paintMsgs(bump) {
    if (bump && !CH.open && !CH.pin) { CH.open = true; CH.tab = "work"; paint(); armIdle(); return; }
    if (!visible() || !CH.open || CH.tab !== "work") return paint();
    const box = el.querySelector("#wcMsgs"); if (!box) return paint();
    box.innerHTML = CH.msgs.length ? CH.msgs.map(msgHtml).join("") + (CH.busy ? '<div class="wcm ai"><div class="wcb typing"><span></span><span></span><span></span></div></div>' : "") : box.innerHTML;
    box.scrollTop = box.scrollHeight;
    const w = el.querySelector('.wctabs [data-t="work"]'), sm = summary(); if (w) w.innerHTML = "작업 채팅" + (sm.wait ? ' <i class="warn">' + sm.wait + "</i>" : "");
  }
  window.wchatPaint = paint;

  async function useProject(pid) {
    if (!S.cur || S.cur.id !== pid) await openProject(pid);
    HM.pid = pid; try { HM.orders = await call("ad:list", { id: pid }); } catch {} CH.orders[pid] = HM.orders;
  }
  Object.assign(ACT, {
    wcToggle() { if (CH.open) { CH.open = false; store("hfWcOpen", "0"); paint(); } else openPanel(); },
    wcFold() { CH.open = false; CH.pin = false; store("hfWcPin", "0"); store("hfWcOpen", "0"); paint(); },
    wcRail(d) { openPanel(d.t || CH.tab); if ((d.t || CH.tab) === "work") setTimeout(() => { const t = el.querySelector("#wcText"); if (t) t.focus(); }, 30); },
    wcTab(d) { CH.tab = d.t; store("hfWcTab", d.t); paint(); armIdle(); },
    wcPin() { CH.pin = !CH.pin; store("hfWcPin", CH.pin ? "1" : "0"); if (CH.pin) CH.open = true; paint(); armIdle(); toast(CH.pin ? "채팅창을 펼친 채로 고정했어요." : "쓰지 않으면 저절로 접혀요."); },
    wcTeamPick() { if (typeof teamPicker === "function") teamPicker(); },
    wcEx(d) { const t = el.querySelector("#wcText"); if (t) { t.value = d.t; CH.draft = d.t; t.focus(); } },
    async wcClear() { if (!confirm("작업 채팅 대화를 모두 지울까요? (팀 작업 기록은 프로젝트에 그대로 남아요)")) return; CH.msgs = await call("work:clear"); paint(); },
    async wcSend() {
      const t = el.querySelector("#wcText"); const text = (t ? t.value : "").trim(); if (!text || CH.busy) return;
      const pid = targetPid();
      CH.msgs.push({ role: "user", text, pid }); CH.busy = true; CH.draft = ""; CH.open = true; CH.tab = "work"; if (t) t.value = ""; paint(); clearTimeout(idleT);
      try {
        const msgs = await call("work:send", { pid, text, logs: (GEN.log || []).slice(-30) });
        CH.msgs = msgs;
        const last = msgs[msgs.length - 1];
        if (last && last.pid && last.order) { try { CH.orders[last.pid] = await call("ad:list", { id: last.pid }); } catch {} }
        if (last && last.opened) { S.projects = await call("projects:list").catch(() => S.projects); }
      } catch (e) { CH.msgs.push({ role: "assistant", text: "처리하지 못했어요: " + (e.message || e) }); }
      CH.busy = false; paint(); armIdle();
      const n = el.querySelector("#wcText"); if (n) n.focus();
    },
    async wcOpen(d) { await openProject(d.pid); },
    async wcDraw(d) { await useProject(d.pid); await ACT.adDraw({ order: d.order }); CH.orders[d.pid] = HM.orders; paint(); },
    async wcSkip(d) { await useProject(d.pid); await ACT.adSkip({ order: d.order }); CH.orders[d.pid] = HM.orders; paint(); },
    async wcRetry(d) { await useProject(d.pid); await ACT.adRetry({ order: d.order }); CH.orders[d.pid] = HM.orders; paint(); },
    async wcAction(d) { const m = CH.msgs[Number(d.i)]; const a = m && m.actions && m.actions[Number(d.k)]; if (!a) return; if (m.pid && (!S.cur || S.cur.id !== m.pid)) await openProject(m.pid); if (typeof runAction === "function") runAction(a); },
    async wcFileOpen(d) { try { await call("share:open", { path: d.p }); } catch (e) { toast(e.message, true); } },
    async wcFileReveal(d) { try { await call("share:reveal", { path: d.p }); } catch (e) { toast(e.message, true); } },
  });

  // 소식이 오면 다시 그린다
  const oAd = window.onAdEvent;
  window.onAdEvent = (d) => { if (oAd) oAd(d); if (d && d.project && (CH.orders[d.project] || CH.msgs.some((m) => m.pid === d.project))) call("ad:list", { id: d.project }).then((os) => { const before = summary().wait; CH.orders[d.project] = os; paintMsgs(summary().wait > before); }).catch(() => {}); };
  window.onWchatEvent = () => { if (CH.busy) return; call("work:history").then((a) => { const more = a.length > CH.msgs.length; CH.msgs = a; paintMsgs(more); }).catch(() => {}); };
  // 메신저: 대화 열기는 오른쪽 패널의 메신저 칸에서
  if (typeof window.teamOpen === "function") { const _to = window.teamOpen; window.teamOpen = function (k) { if (visible()) { CH.open = true; CH.tab = "msg"; paint(); } return _to.apply(this, arguments); }; }
  const _te = window.onTeamEvent;
  window.onTeamEvent = (d) => { const r = _te ? _te(d) : undefined; if (visible() && !CH.open) paint(); else if (visible() && CH.open && CH.tab === "work") { const b = el.querySelector('.wctabs [data-t="msg"]'), un = unread(); if (b) b.innerHTML = "팀 메신저" + (un ? " <i>" + un + "</i>" : ""); } if (d && d.ev === "welcome" && CH.tab === "msg") paint(); return r; };
  const oRender = window.render;
  window.render = function () { const r = oRender.apply(this, arguments); paint(); return r; };
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && visible()) { const a = document.activeElement; if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return; e.preventDefault(); openPanel("work"); el.querySelector("#wcText").focus(); }
  });
  load().then(() => { paint(); armIdle(); });
})();
