/* 팀 보드 — 하이퍼 팩토리 안: 캘린더 · 알림장 · 위시 리스트 · 팀 프로젝트(공개/비공개) */
/* global S, TM, ACT, esc, ico, btn, call, toast, render, dialogBox, closeDialog, tmUser, av, saveProject */
(function () {
  const BD = (window.BD = { tab: "cal", month: "", wcat: "물품" });
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const today = () => ymd(new Date());
  const B = () => (window.TM && TM.board) || { events: [], wish: [], notes: [], projects: {} };
  const on = () => window.TM && TM.state === "on" && TM.me;
  const send = (o) => call("team:send", o).catch((e) => toast(e.message, true));
  const KIND = { deadline: ["마감", "err"], event: ["일정", "acc"], shoot: ["현장·촬영", "warn"], off: ["휴무", "dim"] };
  const MODE_L = { image: "IMAGE", video: "VIDEO", stage3d: "3D STAGE", plan: "DOCS" };
  const uname = (id) => (typeof tmUser === "function" ? tmUser(id).name : id);

  // 날짜별 항목: 팀 일정 + 공개 프로젝트 마감 + (내) 비공개 프로젝트 마감
  function dayItems() {
    const m = {}, add = (date, it) => { if (!date) return; (m[date] = m[date] || []).push(it); };
    for (const e of B().events) {
      if (e.end && e.end > e.date) { for (let d = new Date(e.date + "T00:00"); ymd(d) <= e.end; d.setDate(d.getDate() + 1)) add(ymd(d), { ev: e, title: e.title, cls: KIND[e.kind] ? KIND[e.kind][1] : "acc" }); }
      else add(e.date, { ev: e, title: e.title, cls: KIND[e.kind] ? KIND[e.kind][1] : "acc" });
    }
    const mine = TM && TM.me ? TM.me.id : "";
    for (const [uid, list] of Object.entries(B().projects || {})) for (const p of list) if (p.due && uid !== mine) add(p.due, { title: "마감 · " + p.name, cls: "err", who: uid });
    for (const p of S.projects || []) if (p.due) add(p.due, { title: "마감 · " + p.name + (p.visibility === "private" ? " 🔒" : ""), cls: "err", pid: p.id });
    return m;
  }
  function calHtml() {
    const base = BD.month ? new Date(BD.month + "-01T00:00") : new Date(); base.setDate(1);
    const y = base.getFullYear(), mo = base.getMonth(), first = (base.getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate();
    const items = dayItems(), t = today();
    let cells = "";
    for (let i = 0; i < 42; i++) {
      const d = new Date(y, mo, 1 - first + i), k = ymd(d), its = items[k] || [];
      if (i >= 35 && d.getMonth() !== mo) break;
      cells += '<button class="bcd' + (d.getMonth() !== mo ? " out" : "") + (k === t ? " today" : "") + ((d.getDay() + 6) % 7 >= 5 ? " we" : "") + '" data-act="bdDay" data-d="' + k + '"><span class="bcn">' + d.getDate() + "</span>" +
        its.slice(0, 3).map((x) => '<em class="' + x.cls + '"' + (x.ev ? ' data-act="bdEv" data-id="' + esc(x.ev.id) + '"' : "") + ">" + esc(x.title) + "</em>").join("") + (its.length > 3 ? "<i>+" + (its.length - 3) + "</i>" : "") + "</button>";
    }
    const up = Object.entries(items).filter(([k]) => k >= t).sort(([a], [b]) => a.localeCompare(b)).slice(0, 8);
    return '<div class="bcal"><div class="bch"><button class="ib" data-act="bdMonth" data-n="-1">' + ico("back") + "</button><b>" + y + "년 " + (mo + 1) + '월</b><button class="ib flip" data-act="bdMonth" data-n="1">' + ico("back") + "</button>" +
      btn("오늘", "bdMonth", { cls: "small ghost", data: { n: "0" } }) + '<span class="sp"></span>' + btn("+ 일정", "bdDay", { cls: "small", data: { d: t } }) + "</div>" +
      '<div class="bcw">' + ["월", "화", "수", "목", "금", "토", "일"].map((w) => "<span>" + w + "</span>").join("") + '</div><div class="bcg">' + cells + "</div>" +
      (up.length ? '<div class="bup"><h4>다가오는 일정</h4>' + up.map(([k, its]) => its.map((x) => '<div class="bupr"><span class="bupd">' + k.slice(5).replace("-", "/") + '</span><em class="' + x.cls + '">' + esc(x.title) + "</em>" + (x.ev ? '<small>' + esc(uname(x.ev.by)) + "</small>" : x.who ? "<small>" + esc(uname(x.who)) + "</small>" : "") + "</div>").join("")).join("") + "</div>" : "") +
      '<p class="muted bnote">프로젝트 홈에서 마감일을 정하면 여기에 자동으로 보여요. 비공개 프로젝트 마감은 나만 봐요.</p></div>';
  }
  function eventDialog(date, ev) {
    const e = ev || { title: "", date, end: "", kind: "event", pid: "", memo: "" };
    const ps = (S.projects || []).map((p) => '<option value="' + esc(p.id) + '"' + (e.pid === p.id ? " selected" : "") + ">" + esc(p.name) + "</option>").join("");
    dialogBox('<h3>' + (ev ? "일정 고치기" : "일정 추가") + '</h3><div class="bform">' +
      '<label class="f"><span>제목</span><input id="beT" value="' + esc(e.title) + '" placeholder="예) 목포 야행 리허설"></label>' +
      '<div class="cols"><label class="f"><span>날짜</span><input id="beD" type="date" value="' + esc(e.date) + '"></label><label class="f"><span>끝나는 날 (여러 날이면)</span><input id="beE" type="date" value="' + esc(e.end || "") + '"></label></div>' +
      '<div class="cols"><label class="f"><span>종류</span><select id="beK">' + Object.entries(KIND).map(([k, [l]]) => '<option value="' + k + '"' + (e.kind === k ? " selected" : "") + ">" + l + "</option>").join("") + '</select></label>' +
      '<label class="f"><span>프로젝트 (선택)</span><select id="beP"><option value="">없음</option>' + ps + "</select></label></div>" +
      '<label class="f"><span>메모</span><input id="beM" value="' + esc(e.memo || "") + '"></label></div>' +
      '<div class="row end">' + (ev ? btn("삭제", "bdEvDel", { cls: "danger ghost", data: { id: ev.id } }) : "") + btn("닫기", "closeDialog", { cls: "ghost" }) + btn("저장", "bdEvSave", { cls: "primary", data: { id: ev ? ev.id : "" } }) + "</div>");
  }

  function notesHtml() {
    const users = (TM.users || []).filter((u) => u.id !== TM.me.id);
    const tm = new Date(); tm.setDate(tm.getDate() + 1);
    const mine = B().notes.slice().sort((a, b) => a.sendAt - b.sendAt);
    const pending = mine.filter((n) => !n.sent), sent = mine.filter((n) => n.sent).slice(-10).reverse();
    const toTxt = (n) => (n.to === "all" ? "전체방" : (n.to || []).map(uname).join(", "));
    const when = (ms) => new Date(ms).toLocaleString("ko-KR", { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });
    return '<div class="bnotes"><div class="card bnform"><b>내일 지시할 일을 미리 써 두세요</b><p class="muted">정한 시각에 내 이름으로 메신저에 보내져요. 받는 사람 휴대폰에도 알림이 가요.</p>' +
      '<div class="bto"><label class="chk"><input type="checkbox" id="bnAll"> 전체방</label>' + users.map((u) => '<label class="chk"><input type="checkbox" class="bnU" value="' + esc(u.id) + '"> ' + esc(u.name) + "</label>").join("") + "</div>" +
      '<textarea id="bnText" rows="4" placeholder="예) 소라: 목포 야행 오프닝 B컷 3개 정리해서 오전 중 공유&#10;수호: 전국체전 큐시트 최종본 확인"></textarea>' +
      '<div class="row"><label class="f inl"><span>보낼 때</span><input id="bnDate" type="date" value="' + ymd(tm) + '"><input id="bnTime" type="time" value="09:00"></label><span class="sp"></span>' + btn("예약하기", "bdNoteAdd", { cls: "primary" }) + "</div></div>" +
      (pending.length ? "<h4>보낼 예정</h4>" + pending.map((n) => '<div class="bnrow"><div class="bnt"><small>' + esc(when(n.sendAt)) + " → " + esc(toTxt(n)) + "</small><p>" + esc(n.text).replace(/\n/g, "<br>") + "</p></div>" + btn("지금 보내기", "bdNoteNow", { cls: "small ghost", data: { id: n.id } }) + btn("취소", "bdNoteDel", { cls: "small ghost", data: { id: n.id } }) + "</div>").join("") : '<p class="muted">예약된 알림장이 없어요.</p>') +
      (sent.length ? "<h4>보낸 알림장</h4>" + sent.map((n) => '<div class="bnrow sent"><div class="bnt"><small>✓ ' + esc(when(n.sentAt || n.sendAt)) + " → " + esc(toTxt(n)) + "</small><p>" + esc(n.text).replace(/\n/g, "<br>") + "</p></div></div>").join("") : "") + "</div>";
  }
  function wishHtml() {
    const cats = ["물품", "메모", "할 일"], ws = B().wish;
    const group = (c) => { const its = ws.filter((w) => w.cat === c).sort((a, b) => a.done - b.done || b.at - a.at); if (!its.length) return ""; return "<h4>" + c + " <small>" + its.filter((w) => !w.done).length + "</small></h4>" + its.map((w) => '<div class="bwrow' + (w.done ? " done" : "") + '"><label class="chk"><input type="checkbox" data-wish="' + esc(w.id) + '"' + (w.done ? " checked" : "") + "></label><span class=\"bwt\">" + esc(w.text) + (w.qty ? " <em>" + esc(w.qty) + "</em>" : "") + "</span><small>" + esc(uname(w.by)) + "</small>" + '<button class="ib" data-act="bdWishDel" data-id="' + esc(w.id) + '" title="지우기">' + ico("x") + "</button></div>").join(""); };
    return '<div class="bwish"><div class="row bwadd"><select id="bwCat">' + cats.map((c) => "<option" + (BD.wcat === c ? " selected" : "") + ">" + c + "</option>").join("") + '</select><input id="bwText" class="grow" placeholder="예) A4 용지 2박스 / HDMI 10m 케이블 / 프로젝터 램프 교체"><input id="bwQty" placeholder="수량" class="bwq">' + btn("추가", "bdWishAdd", { cls: "primary" }) + "</div>" +
      (ws.length ? cats.map(group).join("") : '<p class="muted">사무실에 필요한 물건이나 메모를 팀이 함께 적어 두세요.</p>') + "</div>";
  }
  function projHtml() {
    const P = B().projects || {}, rows = [];
    for (const [uid, list] of Object.entries(P)) for (const p of list) rows.push({ uid, p });
    rows.sort((a, b) => (a.p.due || "9999").localeCompare(b.p.due || "9999"));
    const mine = (S.projects || []);
    const live = (uid, pid) => { const w = TM.work && TM.work[uid]; return w && w.pid === pid ? w : null; };
    return '<div class="bproj"><p class="muted">공개한 프로젝트는 팀원 모두에게 보여요. 비공개 프로젝트는 이름과 진행이 팀에 보이지 않아요. 프로젝트 홈에서 바꿀 수 있어요.</p>' +
      (rows.length ? '<div class="bpl">' + rows.map(({ uid, p }) => { const w = live(uid, p.pid); return '<div class="bpr">' + (typeof av === "function" ? av(uid) : "") + '<div class="bpt"><b>' + esc(p.name) + "</b><small>" + esc(uname(uid)) + " · " + esc(MODE_L[p.mode] || "프로젝트") + (p.status ? " · " + esc(p.status) : "") + "</small></div>" +
        (w ? '<span class="pill ' + (w.busy ? "run" : "") + '">' + (w.active ? "작업 중 " : "") + Math.round(w.total || 0) + "%</span>" : "") + (p.due ? '<span class="pill ' + (p.due < today() ? "err" : "warn") + '">마감 ' + esc(p.due.slice(5).replace("-", "/")) + "</span>" : "") + "</div>"; }).join("") + "</div>" : '<p class="muted">아직 공개된 프로젝트가 없어요.</p>') +
      '<h4>내 프로젝트 공개 설정</h4><div class="bpl">' + mine.map((p) => '<div class="bpr"><div class="bpt"><b>' + esc(p.name) + "</b><small>" + (p.due ? "마감 " + esc(p.due) : "마감일 없음") + "</small></div>" +
        '<button class="vis ' + (p.visibility === "private" ? "" : "on") + '" data-act="bdVis" data-id="' + esc(p.id) + '">' + (p.visibility === "private" ? "🔒 비공개" : "👥 팀 공개") + "</button></div>").join("") + "</div></div>";
  }
  window.boardHtml = function () {
    const tabs = [["cal", "캘린더"], ["note", "알림장"], ["wish", "위시 리스트"], ["proj", "팀 프로젝트"]];
    const head = '<div class="btabs">' + tabs.map(([k, l]) => '<button class="' + (BD.tab === k ? "on" : "") + '" data-act="bdTab" data-t="' + k + '">' + l + (k === "note" && on() && B().notes.some((n) => !n.sent) ? " <i>" + B().notes.filter((n) => !n.sent).length + "</i>" : "") + "</button>").join("") + "</div>";
    if (!on() && BD.tab !== "cal") return '<div id="tboard">' + head + '<div class="card muted">팀 메신저에 들어가면 알림장·위시 리스트·팀 프로젝트를 함께 써요.</div></div>';
    const body = BD.tab === "note" ? notesHtml() : BD.tab === "wish" ? wishHtml() : BD.tab === "proj" ? projHtml() : calHtml();
    return '<div id="tboard">' + head + body + "</div>";
  };
  function repaint() { const el = document.getElementById("tboard"); if (el) el.outerHTML = window.boardHtml(); }
  window.boardRepaint = repaint;

  // 팩토리 화면에 붙이기
  const _vf = window.viewFactory;
  // 팩토리: 메신저는 오른쪽 패널로, 팀 보드는 '캘린더 · 팀 보드' 메뉴로 옮겼다
  window.viewFactory = function () { return _vf().replace('<div class="hfwrap', '<div class="hfwrap nodock').replace(/<div class="hfside">[\s\S]*$/, "</div>"); };
  window.viewBoard = function () { return '<div class="bdpage"><h1>캘린더 · 팀 보드</h1><p class="sub">프로젝트 마감과 팀 일정, 내일 보낼 알림장, 사무실 위시 리스트를 한곳에서 봐요.</p>' + window.boardHtml() + "</div>"; };

  // 처음 켤 때(또는 새 창)도 팀 서버가 준 보드를 쓴다
  if (typeof window.applyWelcome === "function") { const _aw = window.applyWelcome; window.applyWelcome = function (d) { const r = _aw.apply(this, arguments); if (d && d.board) TM.board = d.board; return r; }; }
  // 팀 서버 소식
  const _te = window.onTeamEvent;
  window.onTeamEvent = (d) => {
    if (d && d.ev === "welcome" && d.data) { TM.board = d.data.board || TM.board; lastSig = ""; }
    if (d && d.ev === "data" && d.data && d.data.t === "board") { TM.board = d.data.board; repaint(); if (window.PM && document.body.classList.contains("phone")) window.render(); return; }
    return _te(d);
  };
  // 내 공개 프로젝트 목록을 팀에 알린다 (비공개는 빼고)
  let lastSig = "";
  setInterval(() => {
    if (!on() || !S.projects) return;
    const list = S.projects.filter((p) => p.visibility !== "private").map((p) => ({ pid: p.id, name: p.name, mode: p.mode, status: p.status, due: p.due || "" }));
    const sig = JSON.stringify(list); if (sig === lastSig) return; lastSig = sig;
    send({ t: "board:projects", list });
  }, 5000);

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.wish) { const w = B().wish.find((x) => x.id === t.dataset.wish); if (w) send({ t: "board:set", kind: "wish", item: Object.assign({}, w, { done: t.checked }) }); }
    if (t.id === "bwCat") BD.wcat = t.value;
    if (t.id === "pfDue" && S.cur) { S.cur.project.due = t.value; saveProject().then(async () => { S.projects = await call("projects:list"); toast(t.value ? "마감일을 " + t.value + "로 정했어요. 캘린더에 보여요." : "마감일을 지웠어요."); }); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target && e.target.id === "bwText" && !e.isComposing) { e.preventDefault(); ACT.bdWishAdd(); } });

  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
  Object.assign(ACT, {
    bdTab(d) { BD.tab = d.t; repaint(); },
    bdMonth(d) { const n = Number(d.n); if (!n) BD.month = ""; else { const b = BD.month ? new Date(BD.month + "-01T00:00") : new Date(); b.setDate(1); b.setMonth(b.getMonth() + n); BD.month = b.getFullYear() + "-" + pad(b.getMonth() + 1); } repaint(); },
    bdDay(d) { if (!on()) return toast("팀 메신저에 들어가야 팀 일정을 함께 쓸 수 있어요.", true); eventDialog(d.d); },
    bdEv(d, e) { if (e) e.stopPropagation(); const ev = B().events.find((x) => x.id === d.id); if (ev) eventDialog(ev.date, ev); },
    bdEvSave(d) {
      const item = { id: d.id || undefined, title: val("beT"), date: val("beD"), end: val("beE"), kind: val("beK"), pid: val("beP"), memo: val("beM") };
      if (!item.title || !item.date) return toast("제목과 날짜를 넣어 주세요.", true);
      if (item.end && item.end < item.date) item.end = "";
      send({ t: "board:set", kind: "events", item }); closeDialog();
    },
    bdEvDel(d) { if (!confirm("이 일정을 지울까요?")) return; send({ t: "board:del", kind: "events", id: d.id }); closeDialog(); },
    bdNoteAdd() {
      const all = document.getElementById("bnAll") && document.getElementById("bnAll").checked;
      const to = all ? "all" : [...document.querySelectorAll(".bnU:checked")].map((x) => x.value);
      const text = val("bnText"), at = new Date(val("bnDate") + "T" + (val("bnTime") || "09:00")).getTime();
      if (!text) return toast("보낼 내용을 적어 주세요.", true);
      if (to !== "all" && !to.length) return toast("받을 사람을 골라 주세요.", true);
      if (!at || at < Date.now() - 60000) return toast("보낼 시각이 지났어요. 다시 정해 주세요.", true);
      send({ t: "board:set", kind: "notes", item: { to, text, sendAt: at } }); toast("예약했어요. " + new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) + "에 보내요.");
    },
    bdNoteNow(d) { const n = B().notes.find((x) => x.id === d.id); if (n) send({ t: "board:set", kind: "notes", item: Object.assign({}, n, { sendAt: Date.now() }) }); },
    bdNoteDel(d) { if (!confirm("이 알림장 예약을 취소할까요?")) return; send({ t: "board:del", kind: "notes", id: d.id }); },
    bdWishAdd() { const text = val("bwText"); if (!text) return; send({ t: "board:set", kind: "wish", item: { text, cat: val("bwCat") || BD.wcat, qty: val("bwQty") } }); const i = document.getElementById("bwText"); if (i) { i.value = ""; i.focus(); } const q = document.getElementById("bwQty"); if (q) q.value = ""; },
    bdWishDel(d) { send({ t: "board:del", kind: "wish", id: d.id }); },
    async bdVis(d) {
      const p = (S.projects || []).find((x) => x.id === d.id); if (!p) return;
      const pj = await call("project:read", { id: d.id }); const proj = pj.project;
      proj.visibility = p.visibility === "private" ? "team" : "private";
      await call("project:save", { id: d.id, project: proj });
      if (S.cur && S.cur.id === d.id) S.cur.project.visibility = proj.visibility;
      S.projects = await call("projects:list"); toast(proj.visibility === "private" ? "비공개로 바꿨어요. 팀에 이 프로젝트가 보이지 않아요." : "팀에 공개했어요."); repaint(); if (S.view === "project") render();
    },
  });
})();
