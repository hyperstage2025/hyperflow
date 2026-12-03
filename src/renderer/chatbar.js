/* 작업 채팅 — 화면 아래 채팅창 하나로 지시·질문·파일 찾기. 진행·보고·승인 요청이 대화로 돌아온다. */
/* global S, HM, GEN, ACT, esc, ico, call, toast, render, openProject, mdLite, runAction */
(function () {
  const CH = (window.CH = { open: false, msgs: [], busy: false, orders: {}, target: "auto", loaded: false });
  const ST = { "완료": "ok", "진행 중": "run", "정리 중": "run", "그리는 중": "run", "승인 대기": "warn", "멈춤": "err", "오류": "err" };
  const ROLE = { direction: "아트디렉터", planning: "기획", generate: "그리기", review: "검수" };
  const el = document.createElement("div"); el.id = "wchat"; document.body.appendChild(el);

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
  function paint(keepInput) {
    if (!visible()) { el.className = "hidden"; return; }
    const sm = summary();
    el.className = "wc" + (CH.open ? " open" : "") + (S.view === "factory" ? " fac" : "");
    const input = el.querySelector("#wcText"), draft = input ? input.value : CH.draft || "";
    const status = sm.wait ? '<button class="wcst warn" data-act="wcToggle">승인 기다림 ' + sm.wait + "</button>" : sm.run ? '<button class="wcst run" data-act="wcToggle">팀이 일하는 중 ' + sm.run + "</button>" : "";
    const ex = curPid() ? ["장면 4개 더 만들어서 그려줘", "전체적으로 더 어둡고 차갑게", "지금 어디까지 됐어?"] : ["오프닝 영상 시안 만들어줘", "share에서 무대 도면 파일 찾아줘", "하이퍼 플로우 사용법 알려줘"];
    const panel = CH.open ? '<div class="wcpanel"><div class="wch"><b>작업 채팅</b>' + targetSel() + '<span class="sp"></span><button class="ib" data-act="wcClear" title="대화 지우기">' + ico("trash") + '</button><button class="ib" data-act="wcToggle" title="접기">' + ico("down") + "</button></div>" +
      '<div class="wcmsgs" id="wcMsgs">' + (CH.msgs.length ? CH.msgs.map(msgHtml).join("") : '<div class="wcempty"><b>클로드에게 말하듯 적어 주세요</b><p>일을 맡기면 아트디렉터가 팀에 나눠 진행하고, 진행 상황과 승인 요청이 여기로 돌아와요. 질문도, 파일 찾기도 여기서 해요.</p></div>') +
      (CH.busy ? '<div class="wcm ai"><div class="wcb typing"><span></span><span></span><span></span></div></div>' : "") + "</div>" +
      '<div class="wcex">' + ex.map((t) => '<button data-act="wcEx" data-t="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div></div>" : "";
    el.innerHTML = panel + '<div class="wcbar">' + status + '<textarea id="wcText" rows="1" placeholder="' + (curPid() ? esc(pname(curPid())) + "에 지시하거나 물어보세요" : "무엇을 할까요? 예) 목포 야행 오프닝 영상 시안 만들어줘") + '">' + esc(draft) + "</textarea>" +
      '<button class="wcsend" data-act="wcSend" title="보내기 (Enter)"' + (CH.busy ? " disabled" : "") + ">" + ico("send") + "</button></div>";
    const t = el.querySelector("#wcText");
    t.oninput = () => { CH.draft = t.value; t.style.height = "auto"; t.style.height = Math.min(140, t.scrollHeight) + "px"; };
    t.onfocus = () => { if (!CH.open) { CH.open = true; paint(true); const n = el.querySelector("#wcText"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); } };
    t.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ACT.wcSend(); } if (e.key === "Escape") { CH.open = false; t.blur(); paint(); } };
    const sel = el.querySelector("#wcTarget"); if (sel) sel.onchange = () => { CH.target = sel.value; };
    const box = el.querySelector("#wcMsgs"); if (box) box.scrollTop = box.scrollHeight;
    if (keepInput && t) { t.style.height = "auto"; t.style.height = Math.min(140, t.scrollHeight) + "px"; }
  }
  // 메시지 칸만 다시 (입력 중인 글은 그대로)
  function paintMsgs() {
    if (!visible()) return paint();
    const box = el.querySelector("#wcMsgs");
    if (!box || document.activeElement !== el.querySelector("#wcText")) return paint();
    box.innerHTML = CH.msgs.map(msgHtml).join("") + (CH.busy ? '<div class="wcm ai"><div class="wcb typing"><span></span><span></span><span></span></div></div>' : "");
    box.scrollTop = box.scrollHeight;
    const st = el.querySelector(".wcst"), sm = summary(); if (st) { st.textContent = sm.wait ? "승인 기다림 " + sm.wait : sm.run ? "팀이 일하는 중 " + sm.run : ""; st.className = "wcst " + (sm.wait ? "warn" : "run"); st.hidden = !st.textContent; }
  }
  window.wchatPaint = paint;

  async function useProject(pid) {
    if (!S.cur || S.cur.id !== pid) await openProject(pid);
    HM.pid = pid; try { HM.orders = await call("ad:list", { id: pid }); } catch {} CH.orders[pid] = HM.orders;
  }
  Object.assign(ACT, {
    wcToggle() { CH.open = !CH.open; paint(); if (CH.open) setTimeout(() => { const t = el.querySelector("#wcText"); if (t) t.focus(); }, 30); },
    wcEx(d) { const t = el.querySelector("#wcText"); if (t) { t.value = d.t; CH.draft = d.t; t.focus(); } },
    async wcClear() { if (!confirm("작업 채팅 대화를 모두 지울까요? (팀 작업 기록은 프로젝트에 그대로 남아요)")) return; CH.msgs = await call("work:clear"); paint(); },
    async wcSend() {
      const t = el.querySelector("#wcText"); const text = (t ? t.value : "").trim(); if (!text || CH.busy) return;
      const pid = targetPid();
      CH.msgs.push({ role: "user", text, pid }); CH.busy = true; CH.draft = ""; CH.open = true; if (t) t.value = ""; paint();
      try {
        const msgs = await call("work:send", { pid, text, logs: (GEN.log || []).slice(-30) });
        CH.msgs = msgs;
        const last = msgs[msgs.length - 1];
        if (last && last.pid && last.order) { try { CH.orders[last.pid] = await call("ad:list", { id: last.pid }); } catch {} }
        if (last && last.opened) { S.projects = await call("projects:list").catch(() => S.projects); }
      } catch (e) { CH.msgs.push({ role: "assistant", text: "처리하지 못했어요: " + (e.message || e) }); }
      CH.busy = false; paint();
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
  window.onAdEvent = (d) => { if (oAd) oAd(d); if (d && d.project && (CH.orders[d.project] || CH.msgs.some((m) => m.pid === d.project))) call("ad:list", { id: d.project }).then((os) => { CH.orders[d.project] = os; paintMsgs(); }).catch(() => {}); };
  window.onWchatEvent = () => { if (CH.busy) return; call("work:history").then((a) => { CH.msgs = a; paintMsgs(); }).catch(() => {}); };
  const oRender = window.render;
  window.render = function () { const r = oRender.apply(this, arguments); paint(); return r; };
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && visible()) { const a = document.activeElement; if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return; e.preventDefault(); CH.open = true; paint(); el.querySelector("#wcText").focus(); }
  });
  load().then(paint);
})();
