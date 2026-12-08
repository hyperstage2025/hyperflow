/* 휴대폰 전용 화면 — 밖에서 확인·지시·승인·고르기만 빠르게.
   무거운 작업(무대 3D·편집·설정)은 PC 화면 그대로 보기로 연다. */
/* global S, G, GEN, HM, ACT, TM, dialogBox, esc, ico, call, toast, openProject, refreshAll, closeDialog, toggleAssist, renderDrawer, teamPicker */
(function () {
  const isTouch = matchMedia("(pointer: coarse)").matches;
  const narrow = matchMedia("(max-width: 860px)");
  // 휴대폰도 기본은 PC와 같은 화면(모든 기능). '간단 화면'을 고른 경우에만 확인·승인용 화면
  const full = () => { try { return localStorage.getItem("hfPhoneSimple") !== "1"; } catch { return true; } };
  const on = () => narrow.matches && (location.pathname.startsWith("/pc/") || isTouch) && !full();
  const M = (window.PM = { tab: "home", pid: null, sub: "ad", filter: "all", orders: {}, spec: {}, loaded: 0, loading: false, view: null, rot: false, show: "basic", v3: "front" });
  const AD_ROLE = { direction: "AI 디렉터", planning: "기획", generate: "그리기", review: "검수" };
  const ST = { "완료": "ok", "진행 중": "run", "정리 중": "run", "그리는 중": "run", "승인 대기": "warn", "멈춤": "err", "오류": "err" };
  const MODE_L = { image: "IMAGE", video: "VIDEO", stage3d: "3D STAGE", plan: "DOCS" };
  const I = {
    home: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>',
    proj: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    more: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
    back: '<path d="M15 5l-7 7 7 7"/>', send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
    thumb: '<path d="M7 11v9H4v-9z"/><path d="M7 11l4-7c1.5 0 2.5 1 2 3l-1 3h5.5a2 2 0 0 1 2 2.4l-1.3 6A2 2 0 0 1 16.2 20H7"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>', l: '<path d="M15 5l-7 7 7 7"/>', r: '<path d="M9 5l7 7-7 7"/>', pc: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
    chat: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4z"/>', cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', seat: '<path d="M6 11V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5"/><path d="M4 11h16v5H4zM6 16v4M18 16v4"/>', spin: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v4h-4"/>',
    cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', note: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7"/>', wish: '<path d="M12 4l2.4 5 5.6.6-4.2 3.8 1.2 5.6L12 16.2 7 19l1.2-5.6L4 9.6l5.6-.6z"/>',
    trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
    out: '<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4M18 12H9"/>', help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.5a2.3 2.3 0 0 1 4.4 1c0 1.6-2.2 2-2.2 3.3M12 17h.01"/>',
  };
  const ic = (k) => '<svg class="pi" viewBox="0 0 24 24" aria-hidden="true">' + (I[k] || "") + "</svg>";
  const pillS = (t, c) => '<span class="ppill ' + (c || "") + '">' + esc(t) + "</span>";
  const root = document.createElement("div"); root.id = "phone"; document.body.appendChild(root);
  // 다시 그려도 지워지면 안 되는 것: 메신저 칸, 3D 화면
  // 모든 화면 하단에 고정되는 명령 칸 (첨부: 사진·파일 여러 개, 붙여넣기) — 다시 그려도 쓰던 글·첨부가 남는다
  const pcmd = Object.assign(document.createElement("div"), { id: "pcmd", className: "pcmd" });
  pcmd.innerHTML = '<div class="pcmd-h"><span>COMMAND · 명령</span><span id="pcmdTo"></span></div><div class="pcmd-box"><div class="pcmd-att" id="pcmdAtt"></div>' +
    '<div class="pcmd-row"><button class="pcmd-ib" id="pcmdPick" aria-label="사진·파일 첨부 (여러 개)"><svg class="pi" viewBox="0 0 24 24"><path d="M15.5 6.5 8.4 13.6a2.3 2.3 0 0 0 3.3 3.3l7.4-7.4a4.4 4.4 0 0 0-6.2-6.2l-7.5 7.5a6.4 6.4 0 0 0 9 9l5.4-5.4"/></svg></button>' +
    '<textarea id="pcmdText" rows="1" placeholder="작업 지시 · 붙여넣기 가능"></textarea>' +
    '<button class="pcmd-go" id="pcmdGo" aria-label="지시 보내기"><svg class="pi" viewBox="0 0 24 24"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg></button></div></div>';
  const PC = (window.PCMD = { att: [], busy: false });
  const pcTarget = () => (M.tab === "proj" && M.pid ? M.pid : null);
  function pcPaint() {
    const box = pcmd.querySelector("#pcmdAtt");
    box.innerHTML = PC.att.map((a, i) => '<span class="pcmd-chip">' + (a.thumb ? '<img src="' + esc(a.thumb) + '" alt="">' : "") + "<em>" + esc(a.name) + '</em><button data-i="' + i + '" aria-label="빼기">×</button></span>').join("");
    box.querySelectorAll("button").forEach((b) => (b.onclick = () => { const a = PC.att.splice(+b.dataset.i, 1)[0]; if (a && a.thumb) try { URL.revokeObjectURL(a.thumb); } catch {} pcPaint(); }));
    const to = pcTarget(); pcmd.querySelector("#pcmdTo").textContent = to ? "→ " + pname(to) : "알아서";
    pcmd.querySelector("#pcmdGo").disabled = PC.busy;
    pcmd.querySelector("#pcmdText").placeholder = PC.busy ? "처리하는 중…" : to ? pname(to) + "에 지시 · 붙여넣기 가능" : "작업 지시 · 붙여넣기 가능";
  }
  async function pcAdd(list) {
    const arr = [...(list || [])].filter(Boolean).slice(0, Math.max(0, 20 - PC.att.length)); if (!arr.length) return;
    try { await busy("첨부 올리는 중…", async () => { for (let i = 0; i < arr.length; i++) { const f = arr[i]; const name = f.name && !/^image\.(png|jpe?g)$/i.test(f.name) ? f.name : "붙여넣기_" + Date.now().toString(36) + "_" + i + ".png"; PC.att.push({ name, path: await upload(f, name), thumb: /^image\//.test(f.type || "") ? URL.createObjectURL(f) : "" }); } }); } catch {}
    pcPaint();
  }
  pcmd.querySelector("#pcmdPick").onclick = () => { const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.onchange = () => pcAdd(i.files); i.click(); };
  pcmd.addEventListener("paste", (e) => { const fs = [...((e.clipboardData && e.clipboardData.files) || [])]; if (fs.length) { e.preventDefault(); pcAdd(fs); } });
  const pcText = pcmd.querySelector("#pcmdText");
  pcText.addEventListener("input", () => { pcText.style.height = "auto"; pcText.style.height = Math.min(110, pcText.scrollHeight) + "px"; });
  pcText.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !/Mobi|Android|iPhone/i.test(navigator.userAgent)) { e.preventDefault(); pcSend(); } });
  pcmd.querySelector("#pcmdGo").onclick = () => pcSend();
  async function pcSend() {
    const text = pcText.value.trim(); if ((!text && !PC.att.length) || PC.busy) return;
    const pid = pcTarget(), files = PC.att.map((a) => ({ name: a.name, path: a.path }));
    PC.busy = true; pcPaint(); pcText.blur();
    try {
      M.wchat = await call("work:send", { pid, text, files });
      pcText.value = ""; pcText.style.height = "auto"; PC.att.forEach((a) => { if (a.thumb) try { URL.revokeObjectURL(a.thumb); } catch {} }); PC.att = [];
      const last = M.wchat[M.wchat.length - 1];
      if (last && last.opened) { S.projects = await call("projects:list"); if (last.opened !== M.pid) { M.tab = "proj"; M.pid = last.opened; M.sub = "ad"; try { await openProject(last.opened); } catch {} } }
      if (last && last.text) toast(last.text.slice(0, 140));
      await loadAll(true);
      if (M.pid) { try { HM.orders = await call("ad:list", { id: M.pid }); M.orders[M.pid] = HM.orders; } catch {} }
    } catch (e) { toast(e.message || String(e), true); }
    PC.busy = false; pcPaint(); paint();
  }
  const KEEP = { pcmd, tdock: Object.assign(document.createElement("div"), { id: "tdock", className: "tdock ptdock" }), p3d: Object.assign(document.createElement("div"), { id: "p3dHost", className: "p3d" }) };
  let mounted3d = null;
  const keepSlot = (k) => '<div data-keep="' + k + '"></div>';

  // ---------- 데이터 ----------
  async function loadAll(force) {
    if (M.loading || (!force && Date.now() - M.loaded < 20000)) return;
    M.loading = true;
    try {
      if (!S.projects || force) S.projects = await call("projects:list");
      const list = (S.projects || []).slice(0, 14);
      const res = await Promise.all(list.map((p) => call("ad:list", { id: p.id }).catch(() => [])));
      list.forEach((p, i) => { M.orders[p.id] = res[i] || []; });
      M.loaded = Date.now();
    } catch {}
    M.loading = false; paint();
  }
  const pname = (id) => { const p = (S.projects || []).find((x) => x.id === id); return p ? p.name : id; };
  const allOrders = () => Object.entries(M.orders).flatMap(([pid, os]) => os.map((o) => ({ pid, o })));
  const waiting = () => allOrders().filter((x) => x.o.status === "승인 대기");
  const working = () => allOrders().filter((x) => ["진행 중", "정리 중", "그리는 중"].includes(x.o.status));
  async function useProject(pid) {
    if (!S.cur || S.cur.id !== pid) { await openProject(pid); }
    if (!(pid in M.spec)) M.spec[pid] = await call("s3d:spec", { id: pid }).catch(() => null);
    if (HM.pid !== pid || !HM.orders.length) { HM.pid = pid; try { HM.orders = await call("ad:list", { id: pid }); } catch { HM.orders = []; } M.orders[pid] = HM.orders; }
  }

  // ---------- 화면 조각 ----------
  function orderCard(pid, o, withProj) {
    const last = o.reports[o.reports.length - 1];
    const steps = '<div class="psteps">' + o.steps.map((s) => '<i class="' + (ST[s.status] || "") + '" title="' + esc(AD_ROLE[s.role] || "") + '"></i>').join("") + "</div>";
    const acts = o.status === "승인 대기"
      ? '<div class="pacts"><button class="pbtn pri" data-act="mDraw" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">' + ic("heart") + "승인하고 생성</button>" +
        '<button class="pbtn" data-act="mSkip" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">이번엔 생성 안 함</button></div>'
      : o.status === "멈춤" ? '<div class="pacts"><button class="pbtn" data-act="mRetry" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">다시 이어서</button><button class="pbtn" data-act="mRemove" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">지우기</button></div>'
      : o.status !== "정리 중" && o.status !== "진행 중" && o.status !== "그리는 중" ? '<div class="pacts"><button class="pbtn" data-act="mRemove" data-pid="' + esc(pid) + '" data-order="' + esc(o.id) + '">보고 지우기</button></div>' : "";
    return '<div class="porder ' + (ST[o.status] || "") + '">' +
      '<div class="poh">' + (withProj ? '<button class="ppn" data-act="mOpen" data-pid="' + esc(pid) + '">' + esc(pname(pid)) + "</button>" : '<span class="pat">' + esc(o.at || "") + "</span>") + pillS(o.status, ST[o.status]) + "</div>" +
      '<div class="pq">“' + esc(o.text) + '”</div>' + steps +
      (last ? '<div class="prep"><b>' + esc(AD_ROLE[last.role] || "팀") + "</b> " + esc(last.text).replace(/\n/g, "<br>") + "</div>" : "") + acts + "</div>";
  }
  function homeView() {
    loadAll(false);
    const w = waiting(), r = working(), ps = (S.projects || []).slice(0, 6);
    const hello = '<div class="phero"><div class="phl">사무실 PC 연결됨<i class="pdot"></i></div><div class="pht">오늘 확인할 일</div>' +
      '<div class="pstat"><div><b>' + w.length + "</b><span>승인 대기</span></div><div><b>" + r.length + "</b><span>진행 중</span></div><div><b>" + (S.projects || []).length + "</b><span>프로젝트</span></div></div></div>";
    const sec = (t, body) => '<section class="psec"><h3>' + t + "</h3>" + body + "</section>";
    const lastAi = (M.wchat || []).filter((m) => m.role === "assistant" && m.text).slice(-1)[0];
    const chat = lastAi ? '<div class="pask pwc"><div class="pal">최근 답</div><div class="prep pwlast">' + esc(lastAi.text).slice(0, 300).replace(/\n/g, "<br>") + "</div></div>" : "";
    const wait = w.length ? sec("확인이 필요해요", w.map((x) => orderCard(x.pid, x.o, true)).join("")) : "";
    const run = r.length ? sec("팀이 하는 중", r.map((x) => orderCard(x.pid, x.o, true)).join("")) : "";
    const empty = !w.length && !r.length ? '<div class="pempty">' + (M.loaded ? "지금 기다리는 승인이나 진행 중인 일이 없어요." : "불러오는 중…") + "</div>" : "";
    const recent = sec("최근 프로젝트", '<div class="plist">' + ps.map(projRow).join("") + "</div>" + (S.projects && S.projects.length > 6 ? '<button class="plink" data-act="mTab" data-tab="proj">프로젝트 모두 보기</button>' : ""));
    return hello + chat + wait + run + empty + recent;
  }
  function projRow(p) {
    const os = M.orders[p.id] || [], wn = os.filter((o) => o.status === "승인 대기").length, rn = os.filter((o) => ["진행 중", "정리 중", "그리는 중"].includes(o.status)).length;
    return '<button class="prow" data-act="mOpen" data-pid="' + esc(p.id) + '"><span class="pth">' + (p.thumb ? '<img src="' + esc(p.thumb) + '" alt="" loading="lazy">' : "") + "</span>" +
      '<span class="prt"><b>' + esc(p.name) + "</b><em>" + esc(MODE_L[p.mode] || p.genre || "프로젝트") + (p.status ? " · " + esc(p.status) : "") + "</em></span>" +
      (wn ? pillS("승인 " + wn, "warn") : rn ? pillS("진행", "run") : "") + ic("r") + "</button>";
  }
  function projectsView() {
    loadAll(false);
    const ps = S.projects || [];
    return (ps.length ? '<div class="plist">' + ps.map(projRow).join("") + "</div>" : '<div class="pempty">아직 프로젝트가 없어요. 새 프로덕션은 PC에서 만들어 주세요.</div>');
  }
  const results = () => { try { return S.gen ? G().items.flatMap((it) => (it.results || []).filter((r) => r.url).map((r) => ({ it, r }))) : []; } catch { return []; } };
  function projectView() {
    if (!S.cur || S.cur.id !== M.pid) return '<div class="pempty">불러오는 중…</div>';
    const has3d = !!M.spec[M.pid];
    const seg = [["ad", "지시 · 보고"], ["res", "결과"], ["scn", "컷"]].concat(has3d ? [["3d", "무대 3D"]] : []);
    if (M.sub === "3d" && !has3d) M.sub = "ad";
    const head = '<div class="pseg">' + seg.map(([k, l]) => '<button class="' + (M.sub === k ? "on" : "") + '" data-act="mSub" data-s="' + k + '">' + l + "</button>").join("") + "</div>";
    const gs = S.gen && S.gen.state || {};
    const prog = gs.queued && !gs.running ? '<div class="pprog"><div><b>순서 기다리는 중</b> ' + gs.queued + "번째 · " + esc(gs.busyOther || "다른 프로젝트") + " 그리기가 끝나면 자동으로 시작해요</div></div>" : GEN && GEN.progress && (!GEN.progress.project || GEN.progress.project === M.pid) ? '<div class="pprog"><div><b>그리는 중</b> ' + esc(GEN.progress.label || "") + " (" + GEN.progress.n + "/" + GEN.progress.total + ')</div><progress max="' + GEN.progress.total + '" value="' + GEN.progress.n + '"></progress></div>' : "";
    return head + (M.sub === "3d" ? "" : prog) + (M.sub === "3d" ? s3View() : M.sub === "res" ? resView() : M.sub === "scn" ? scnView() : adView());
  }
  function adView() {
    const busyNow = HM.orders.some((o) => o.status === "정리 중" || o.status === "진행 중");
    const ex = ["전체적으로 더 어둡고 차갑게 다시 그려줘", "컷 4개 더 만들어서 그려줘", "좋음 누른 느낌으로 한 번 더"];
    return '<div class="pask"><div class="pal">이 프로덕션에 지시</div>' +
      '<div class="pex">' + ex.map((t) => '<button data-act="pcEx" data-t="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div>" +
      '<p class="pnote">아래 명령 칸에 적으면 이 프로덕션으로 가요' + (busyNow ? " · 지금 팀이 앞 지시를 처리하는 중이에요" : "") + '. 생성은 항상 컷 설명과 프롬프트를 확인하고 승인한 뒤에만 시작해요.</p></div>' +
      (HM.orders.length ? '<section class="psec"><h3>팀 보고</h3>' + HM.orders.slice(0, 8).map((o) => orderCard(M.pid, o, false)).join("") + "</section>" : "");
  }
  function resView() {
    const all = results().reverse();
    const f = M.filter, list = resList();
    const sc = M.scn && S.gen ? G().items.find((x) => x.id === M.scn) : null;
    const chips = (sc ? '<div class="pchips"><button class="on" data-act="mScnOff">컷: ' + esc(sc.title || "") + " ✕</button></div>" : "") + '<div class="pchips">' + [["all", "전체 " + all.length], ["like", "좋음 " + all.filter((x) => x.r.liked).length], ["a", "채택 컷 " + all.filter((x) => x.r.aFile).length]]
      .map(([k, l]) => '<button class="' + (f === k ? "on" : "") + '" data-act="mFilter" data-f="' + k + '">' + l + "</button>").join("") + "</div>";
    if (!list.length) return chips + '<div class="pempty">' + (all.length ? "여기에 해당하는 그림이 없어요." : "아직 만든 그림이 없어요. 지시·보고 탭에서 AI 디렉터에게 맡겨 보세요.") + "</div>";
    return chips + '<div class="pgrid">' + list.map(({ it, r }, i) => '<button class="pcell' + (r.aFile ? " a" : "") + '" data-act="mView" data-i="' + i + '"><img src="' + esc(r.fitUrl || r.url) + '" alt="" loading="lazy">' +
      (r.aFile ? '<em class="pa">A</em>' : r.liked ? '<em class="pl">' + ic("thumb") + "</em>" : "") + "<span>" + esc(it.title) + "</span></button>").join("") + "</div>";
  }
  function scnView() {
    const items = S.gen ? G().items : [];
    if (!items.length) return '<div class="pempty">아직 컷이 없어요.</div>';
    return '<div class="pscn">' + items.map((it) => {
      const rs = (it.results || []), a = rs.filter((r) => r.aFile).length, last = rs.filter((r) => r.url).slice(-1)[0];
      const open = M.scnOpen === it.id, pr = it.prompt || ((it.variants || []).find((v) => v.on) || {}).prompt || "";
      // 컷을 누르면 그 컷 그림만 모아 보고, 그림을 누르면 바로 크게 본다. 그림이 없으면 설명·프롬프트를 펼친다
      return '<div class="psc' + (open ? " open" : "") + '" data-act="mScn" data-id="' + esc(it.id) + '"><span class="pth"' + (last ? ' data-act="mScnView" data-id="' + esc(it.id) + '"' : "") + ">" + (last ? '<img src="' + esc(last.fitUrl || last.url) + '" alt="" loading="lazy">' : "") + '</span><div class="prt"><b>' + esc(it.title) + "</b><em>" + esc(it.desc || "") + "</em>" +
        (open && pr ? '<p class="pscp">' + esc(pr) + "</p>" : "") +
        '<div class="psm">' + pillS(it.stage || "탐색") + (rs.length ? pillS("결과 " + rs.length + " · 보기") : pillS("아직 그림 없음")) + (a ? pillS("채택 컷 " + a, "ok") : "") + (it.error ? pillS("오류", "err") : "") + "</div></div></div>";
    }).join("") + "</div>";
  }
  function s3View() {
    const chip = (act, k, l, onv) => '<button class="' + (onv ? "on" : "") + '" data-act="' + act + '" data-k="' + k + '">' + l + "</button>";
    const views = [["front", "정면"], ["left", "왼쪽"], ["right", "오른쪽"], ["top", "위에서"]].map(([k, l]) => chip("m3View", k, l, M.v3 === k)).join("");
    const shows = [["", "조명 끔"], ["basic", "기본"], ["beam", "빔"], ["warm", "따뜻하게"], ["red", "레드"], ["blue", "블루"]].map(([k, l]) => chip("m3Show", k, l, M.show === k)).join("");
    const V = window.S3D_VIEW, L = mounted3d && V && V.getLook ? V.getLook() : null;
    const looks = L ? '<div class="p3l">무대 바닥</div><div class="pchips sc">' + V.deckFinishes().map(([k, l]) => chip("m3Look", "deck:" + k, l, L.deck === k)).join("") + "</div>" +
      '<div class="p3l">트러스</div><div class="pchips sc">' + [["silver", "은색"], ["black", "검정"], ["white", "흰색"]].map(([k, l]) => chip("m3Look", "truss:" + k, l, L.truss === k)).join("") + "</div>" : "";
    return keepSlot("p3d") + '<div class="p3c"><div class="p3l">보는 곳</div><div class="pchips sc">' + views + '</div><div class="p3l">조명</div><div class="pchips sc">' + shows + "</div>" + looks +
      '<div class="pacts"><button class="pbtn' + (M.rot ? " on" : "") + '" data-act="m3Rot">' + ic("spin") + "돌려 보기</button>" +
      '<button class="pbtn" data-act="m3Seat">' + ic("seat") + "객석에서</button>" +
      '<button class="pbtn" data-act="m3Shot">' + ic("cam") + "사진</button></div>" +
      '<p class="pnote">손가락으로 돌리고, 두 손가락으로 확대해요. 도면 넣기·치수 고치기·조명기 옮기기는 PC 화면 그대로 보기에서 할 수 있어요.</p></div>';
  }
  const unread = () => { try { return Object.values(TM.unread || {}).reduce((a, b) => a + b, 0); } catch { return 0; } };
  function chatView() {
    if (typeof TM === "undefined" || TM.state !== "on" || !TM.me) return '<div class="pempty">사무실 PC가 아직 팀 메신저에 들어가 있지 않아요.<br><br><button class="pbtn pri" data-act="mTeamPick">팀 메신저 들어가기</button></div>';
    return keepSlot("tdock");
  }
  function moreView() {
    const bellOn = document.getElementById("mbBell") && document.getElementById("mbBell").classList.contains("on");
    const row = (act, k, t, d) => '<button class="prow" data-act="' + act + '"><span class="pmi">' + ic(k) + '</span><span class="prt"><b>' + t + "</b><em>" + d + "</em></span>" + ic("r") + "</button>";
    if (M.more && window.boardHtml) { window.BD.tab = M.more; return '<div class="pboard">' + window.boardHtml() + "</div>"; }
    return '<div class="plist">' +
      row("mFactory", "proj", "하이퍼 팩토리", "팀원 작업 현황 · 공장 둘러보기") +
      row("mBoard\" data-t=\"cal", "cal", "캘린더", "프로젝트 마감일·팀 일정") +
      row("mBoard\" data-t=\"note", "note", "예약 지시", "내일 팀원에게 보낼 지시를 미리 예약") +
      row("mBoard\" data-t=\"wish", "wish", "요청 보드", "사무실 필요 물품·메모") +
      row("mBoard\" data-t=\"proj", "proj", "팀 프로덕션", "공개 프로젝트와 진행 상황") +
      row("mBell", "bell", "알림 " + (bellOn ? "켜짐 · 시험 알림 보내기" : "켜기"), "그리기 끝·승인 요청을 휴대폰으로 알려 드려요") +
      row("mAssist", "help", "AI 도우미", "궁금한 것을 물어보세요") +
      row("trashOpen", "trash", "프로젝트 휴지통", "삭제한 프로젝트 되돌리기 · 완전 삭제") +
      row("mFull", "pc", "전체 화면으로 돌아가기", "PC와 같은 모든 기능") +
      row("mLogout", "out", "로그아웃", "이 휴대폰에서 나가기") +
      '</div><p class="pver">HYPER FLOW ' + esc(window.HF_VERSION || "") + "</p>";
  }
  function viewer() {
    const list = resList(), i = Math.max(0, Math.min(M.view, list.length - 1)), x = list[i];
    if (!x) { M.view = null; return ""; }
    const { it, r } = x;
    return '<div class="pview" id="pView"><div class="pvh"><button class="pib" data-act="mViewClose">' + ic("x") + '</button><span>' + (i + 1) + " / " + list.length + "</span></div>" +
      '<div class="pvimg"><img src="' + esc(r.aUrl || r.fitUrl || r.url) + '" alt="">' + (i > 0 ? '<button class="pnav l" data-act="mStep" data-d="-1">' + ic("l") + "</button>" : "") + (i < list.length - 1 ? '<button class="pnav r" data-act="mStep" data-d="1">' + ic("r") + "</button>" : "") + "</div>" +
      '<div class="pvinfo"><b>' + esc(it.title) + "</b>" + (it.desc ? "<p>" + esc(it.desc) + "</p>" : "") + "</div>" +
      '<div class="pvacts"><button class="pbtn' + (r.liked ? " on" : "") + '" data-act="mLike" data-item="' + esc(it.id) + '" data-media="' + esc(r.mediaId) + '">' + ic("thumb") + (r.liked ? "좋음 취소" : "좋음") + "</button>" +
      (r.aFile ? '<span class="pbtn on">' + ic("heart") + "채택 컷 확정됨</span>" : '<button class="pbtn pri" data-act="mPick" data-item="' + esc(it.id) + '" data-media="' + esc(r.mediaId) + '">' + ic("heart") + "채택 컷으로</button>") + "</div></div>";
  }
  const resList = () => { const all = results().reverse(), f = M.filter; return all.filter(({ it, r }) => (!M.scn || it.id === M.scn) && (f === "like" ? r.liked : f === "a" ? r.aFile : true)); };

  // ---------- 그리기 ----------
  function paint() {
    if (!on()) return;
    const a = document.activeElement;
    if (a && (a.id === "adText" || a.id === "tinput" || a.id === "pcmdText") && root.contains(a)) { M.dirty = true; return; }
    const inProj = (M.tab === "proj" && M.pid) || (M.tab === "more" && M.more);
    const title = M.tab === "more" && M.more ? ({ cal: "캘린더", note: "예약 지시", wish: "요청 보드", proj: "팀 프로덕션" })[M.more] : inProj ? esc(pname(M.pid)) : M.tab === "proj" ? "프로젝트" : M.tab === "more" ? "더보기" : M.tab === "chat" ? "팀 메신저" : '<span class="pbrand">HYPER<span>FLOW</span></span>';
    const top = '<header class="ptop">' + (inProj ? '<button class="pib" data-act="mBack">' + ic("back") + "</button>" : "") + '<div class="ptt">' + title + "</div>" +
      (inProj && M.tab === "proj" ? '<button class="pib" data-act="mMenu" aria-label="프로젝트 메뉴">' + ic("more") + "</button>" : "") +
      '<button class="pib" data-act="mRefresh" aria-label="새로고침"><svg class="pi" viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19 4v4h-4"/></svg></button></header>';
    const body = !S.settings || !S.settings.setupDone ? '<div class="pempty">사무실 PC에서 하이퍼 플로우 처음 설정을 먼저 마쳐 주세요.</div>'
      : M.tab === "proj" ? (M.pid ? projectView() : projectsView()) : M.tab === "more" ? moreView() : M.tab === "chat" ? chatView() : homeView();
    const wn = waiting().length;
    const tabs = '<nav class="ptabs">' + [["home", "홈", "home"], ["proj", "프로젝트", "proj"], ["chat", "메신저", "chat"], ["more", "더보기", "more"]].map(([k, l, i]) =>
      '<button class="' + (M.tab === k ? "on" : "") + '" data-act="mTab" data-tab="' + k + '">' + ic(i) + "<span>" + l + "</span>" + (k === "home" && wn ? "<em>" + wn + "</em>" : k === "chat" && unread() ? "<em>" + unread() + "</em>" : "") + "</button>").join("") + "</nav>";
    const scroll = root.querySelector(".pbody"), keep = scroll && root.dataset.key === M.tab + M.pid + M.sub ? scroll.scrollTop : 0;
    for (const el of Object.values(KEEP)) if (el.parentNode) el.remove();
    const dock = M.tab !== "chat" && M.view == null && S.settings && S.settings.setupDone ? '<div data-keep="pcmd"></div>' : "";
    root.innerHTML = top + '<main class="pbody' + (M.tab === "chat" ? " pchat" : "") + '">' + body + "</main>" + dock + tabs + (M.view != null ? viewer() : "");
    root.querySelectorAll("[data-keep]").forEach((x) => x.replaceWith(KEEP[x.dataset.keep]));
    if (KEEP.tdock.isConnected && typeof renderDrawer === "function") { if (!KEEP.tdock.firstChild || M.chatFresh) { M.chatFresh = false; renderDrawer(); } }
    if (KEEP.p3d.isConnected) mount3d(); else if (mounted3d) { try { window.S3D_VIEW.dispose(); } catch {} mounted3d = null; KEEP.p3d.innerHTML = ""; }
    root.dataset.key = M.tab + M.pid + M.sub;
    if (pcmd.isConnected) pcPaint();
    root.querySelector(".pbody").scrollTop = keep;
    const v = root.querySelector("#pView"); if (v) swipe(v);
  }
  function mount3d() {
    const sp = M.spec[M.pid]; if (!sp) return;
    if (mounted3d === M.pid) return;
    if (!window.S3D_VIEW || !window.S3D_VIEW.ready) { KEEP.p3d.innerHTML = '<div class="pempty">3D 화면을 준비하는 중…</div>'; window.addEventListener("s3d-ready", () => paint(), { once: true }); return; }
    mounted3d = M.pid;
    requestAnimationFrame(() => { try { window.S3D_VIEW.mount(KEEP.p3d, { spec: sp, ledMode: "demo" }); if (window.S3D_VIEW.setPickParts) window.S3D_VIEW.setPickParts(false); if (M.show !== "basic") window.S3D_VIEW.setShow(M.show); window.S3D_VIEW.setAutoRotate(M.rot); setTimeout(paint, 60); } catch (e) { mounted3d = null; KEEP.p3d.innerHTML = '<div class="pempty">이 휴대폰에서 3D를 열지 못했어요.</div>'; } });
  }
  function swipe(el) {
    let x0 = null;
    el.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    el.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) ACT.mStep({ d: dx < 0 ? "1" : "-1" }); });
  }
  document.addEventListener("focusout", (e) => { if (e.target && (e.target.id === "adText" || e.target.id === "tinput" || e.target.id === "pcmdText") && M.dirty) { M.dirty = false; setTimeout(paint, 50); } });

  // 기존 화면 그리기를 감싼다: 휴대폰이면 휴대폰 화면만
  const orig = window.render;
  window.render = function () {
    const p = on();
    document.body.classList.toggle("phone", p);
    if (!p) return orig.apply(this, arguments);
    paint();
  };
  narrow.addEventListener("change", () => window.render());
  // 팀 보고·그리기 소식이 오면 다시 그린다
  const oAd = window.onAdEvent;
  window.onAdEvent = (d) => { if (oAd) oAd(d); if (on() && d && d.project) { call("ad:list", { id: d.project }).then((os) => { M.orders[d.project] = os; if (HM.pid === d.project) HM.orders = os; paint(); }).catch(() => {}); } };
  const oGen = window.onGenEvent;
  window.onGenEvent = (d) => { if (oGen) oGen(d); if (on() && d && d.done && S.cur) call("gen:read", { id: S.cur.id }).then((g) => { S.gen = g; paint(); }).catch(() => {}); else if (on() && M.sub === "ad") paint(); };
  const oTeam = window.onTeamEvent;
  window.onTeamEvent = (d) => { if (oTeam) oTeam(d); if (!on()) return; if (d && (d.ev === "welcome" || d.ev === "state")) { M.chatFresh = true; paint(); } else { const t = root.querySelector('.ptabs [data-tab="chat"]'); if (t) { const n = unread(); let em = t.querySelector("em"); if (n && !em) { em = document.createElement("em"); t.appendChild(em); } if (em) { if (n) em.textContent = n; else em.remove(); } } } };
  setInterval(() => { if (on() && document.visibilityState === "visible" && M.tab === "home") loadAll(false); }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (!on() || document.visibilityState !== "visible") return;
    loadAll(true);
    // 보고 있던 프로젝트의 진행 상황도 다시 읽는다 (화면을 나가 있던 동안에도 PC에서는 계속 진행됨)
    const pid = M.pid;
    if (pid) call("gen:read", { id: pid }).then((g) => { if (M.pid !== pid || !S.cur || S.cur.id !== pid) return; S.gen = g; if (g.state && g.state.progress) GEN.progress = Object.assign({ project: M.pid }, g.state.progress); else if (!g.state || !g.state.running) GEN.progress = null; paint(); }).catch(() => {});
  });

  // ---------- 동작 ----------
  const safe = (fn) => async (d) => { try { await fn(d || {}); } catch (e) { toast(e.message || String(e), true); } };
  Object.assign(ACT, {
    mWork: safe(async () => {
      const t = root.querySelector("#adText"); const text = (t ? t.value : "").trim(); if (!text || M.wbusy) return;
      M.wbusy = true; M.wdraft = ""; if (t) t.blur(); paint();
      try { M.wchat = await call("work:send", { pid: null, text }); const last = M.wchat[M.wchat.length - 1]; if (last && last.opened) S.projects = await call("projects:list"); await loadAll(true); }
      catch (e) { toast(e.message || String(e), true); }
      M.wbusy = false; paint();
    }),
    pcEx: safe((d) => { pcText.value = d.t; pcText.focus(); }),
    mTab: safe((d) => { M.more = null; M.tab = d.tab; if (d.tab !== "proj") M.pid = null; M.view = null; if (d.tab === "chat") M.chatFresh = true; paint(); }),
    mTeamPick: safe(() => { if (typeof teamPicker === "function") teamPicker(); }),
    m3View: safe((d) => { M.v3 = d.k; window.S3D_VIEW && window.S3D_VIEW.view(d.k); paint(); }),
    m3Show: safe((d) => { M.show = d.k; window.S3D_VIEW && window.S3D_VIEW.setShow(d.k || null); paint(); }),
    m3Look: safe((d) => { const [k, v] = d.k.split(":"); const V = window.S3D_VIEW; if (!V || !V.setLook) return; V.setLook({ [k]: v }); paint();
      clearTimeout(M.lookT); const pid = M.pid; M.lookT = setTimeout(() => { const sp = V.getSpec(); if (!sp) return; sp.userRig = true; call("s3d:saveSpec", { id: pid, spec: sp }).then((s2) => { M.spec[pid] = s2; }).catch(() => toast("재질을 저장하지 못했어요.", true)); }, 1200); }),
    m3Rot: safe(() => { M.rot = !M.rot; window.S3D_VIEW && window.S3D_VIEW.setAutoRotate(M.rot); paint(); }),
    m3Seat: safe(() => { const V = window.S3D_VIEW; const n = V ? V.seatCount() : 0; if (!n) return toast("이 무대에는 객석 자리가 없어요.", true); V.seatView(Math.floor(n / 2)); M.v3 = ""; paint(); }),
    m3Shot: safe(async () => { const b = await window.S3D_VIEW.capture(1920, 1080); if (!b) return; const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = "무대3D_" + Date.now() + ".png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); toast("사진을 저장했어요."); }),
    mOpen: safe(async (d) => { M.tab = "proj"; M.pid = d.pid; M.sub = "ad"; M.view = null; paint(); await useProject(d.pid); const p = (S.projects || []).find((x) => x.id === d.pid); if (p && p.mode === "stage3d" && M.spec[d.pid]) M.sub = "3d"; paint(); }),
    mMenu: safe(() => {
      const p = (S.projects || []).find((x) => x.id === M.pid) || { name: M.pid };
      if (typeof dialogBox !== "function") return;
      dialogBox('<h2>' + esc(p.name) + '</h2><div class="psheet">' +
        '<button class="btn" data-act="mRefresh">새로 불러오기</button>' +
        '<button class="btn danger" data-act="projTrash" data-id="' + esc(M.pid) + '">프로젝트 삭제 (휴지통으로)</button>' +
        '<button class="btn" data-act="closeDialog">닫기</button></div>');
    }),
    mBoard: safe((d) => { M.more = d.t; paint(); }),
    mBack: safe(() => { if (M.tab === "more") { M.more = null; return paint(); } M.pid = null; M.view = null; paint(); }),
    mSub: safe((d) => { M.sub = d.s; M.scn = ""; paint(); }),
    mFilter: safe((d) => { M.filter = d.f; paint(); }),
    mScn: safe((d) => { const it = S.gen && G().items.find((x) => x.id === d.id); if (!it) return; if ((it.results || []).some((r) => r.url)) { M.scn = d.id; M.filter = "all"; M.sub = "res"; } else M.scnOpen = M.scnOpen === d.id ? "" : d.id; paint(); }),
    mScnView: safe((d) => { M.scn = d.id; M.filter = "all"; M.sub = "res"; M.view = 0; paint(); }),
    mScnOff: safe(() => { M.scn = ""; paint(); }),
    mRefresh: safe(async () => { if (typeof closeDialog === "function") closeDialog(); await loadAll(true); if (M.pid) { S.gen = await call("gen:read", { id: M.pid }).catch(() => S.gen); HM.orders = M.orders[M.pid] || HM.orders; } paint(); toast("새로 불러왔어요."); }),
    mSend: safe(async () => { await ACT.adSend(); M.orders[M.pid] = HM.orders; paint(); }),
    mRemove: safe(async (d) => { const list = await call("ad:remove", { id: d.pid, orderId: d.order }); M.orders[d.pid] = list; if (HM.pid === d.pid) HM.orders = list; paint(); }),
    mDraw: safe(async (d) => { await useProject(d.pid); await ACT.adDraw({ order: d.order }); }),
    mSkip: safe(async (d) => { await useProject(d.pid); await ACT.adSkip({ order: d.order }); M.orders[d.pid] = HM.orders; paint(); }),
    mRetry: safe(async (d) => { await useProject(d.pid); await ACT.adRetry({ order: d.order }); M.orders[d.pid] = HM.orders; paint(); }),
    mView: safe((d) => { M.view = Number(d.i) || 0; paint(); }),
    mViewClose: safe(() => { M.view = null; paint(); }),
    mStep: safe((d) => { const n = resList().length; M.view = Math.max(0, Math.min(n - 1, (M.view || 0) + Number(d.d))); paint(); }),
    mLike: safe(async (d) => { await ACT.genLike(d); paint(); }),
    mPick: safe(async (d) => { if (!confirm("이 그림을 채택 컷으로 확정할까요? Flow에서 하트를 누르고 2K로 받아요.")) return; await ACT.genPick(d); paint(); }),
    mBell: safe(() => { const b = document.getElementById("mbBell"); if (b) b.click(); else toast("알림은 https 주소로 들어왔을 때 켤 수 있어요.", true); setTimeout(paint, 1500); }),
    mAssist: safe(async () => { if (typeof toggleAssist === "function") await toggleAssist(true); }),
    mFactory: safe(() => { try { localStorage.removeItem("hfPhoneSimple"); } catch {} S.view = "factory"; window.render(); toast("위쪽 📱 버튼으로 휴대폰 화면에 돌아갈 수 있어요. 공장은 옆으로 밀어 둘러봐요."); }),
    mFull: safe(() => { try { localStorage.removeItem("hfPhoneSimple"); } catch {} document.body.classList.remove("phone"); window.render(); toast("위쪽 📱 버튼으로 간단 화면에 갈 수 있어요."); }),
    mLogout: safe(() => { if (confirm("이 휴대폰에서 로그아웃할까요?")) location.href = "/pc/logout"; }),
    mPhone: safe(() => { try { localStorage.setItem("hfPhoneSimple", "1"); } catch {} window.render(); }),
  });
  // PC 화면 그대로 보기 중일 때: 위쪽 바에 휴대폰 화면으로 돌아가는 버튼
  const mbar = document.getElementById("mbar");
  if (mbar) { const b = document.createElement("button"); b.className = "mb"; b.id = "mbPhone"; b.setAttribute("data-act", "mPhone"); b.setAttribute("aria-label", "간단 화면 (확인·승인만)"); b.title = "간단 화면 (확인·승인만)"; b.innerHTML = '<svg class="ico" viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>'; mbar.insertBefore(b, mbar.children[1]); }
  if (on()) { document.body.classList.add("phone"); root.innerHTML = '<div class="pempty pboot">불러오는 중…</div>'; }
})();
