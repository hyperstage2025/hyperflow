/* 함께 작업(팀 공개 프로젝트) + 파일 보내기 */
/* global S, TM, ACT, esc, call, toast, render, dialogBox, closeDialog, openProject, upload, busy */
(function () {
  const on = () => window.TM && TM.state === "on" && TM.me;
  const B = () => (window.TM && TM.board) || {};
  const C = () => B().collab || {};
  const tsend = (o) => call("team:send", o).catch((e) => toast(e.message, true));
  const uname = (id) => { const u = ((window.TM && TM.users) || []).find((x) => x.id === id); return u ? u.name : "팀원"; };
  const others = () => ((window.TM && TM.users) || []).filter((u) => TM.me && u.id !== TM.me.id).sort((a, b) => pcOn(b.id) - pcOn(a.id));
  const pcOn = (id) => { const p = ((window.TM && TM.presence) || {})[id] || {}; return !!p.online && (p.devices || []).includes("pc"); };
  const size = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + "GB" : n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB");
  const STAT = ["대기", "진행 중", "검토", "완료", "보류"];
  const watching = (P) => Object.entries(P.seen || {}).filter(([u, t]) => Date.now() - t < 150000 && (!TM.me || u !== TM.me.id)).map(([u]) => uname(u));

  // ---------- 프로젝트 홈 카드에 붙는 한 줄 ----------
  window.collabBadge = function (p) {
    if (!p || p.visibility !== "team") return "";
    const P = C()[S.cur && S.cur.id], w = P ? watching(P) : [];
    const where = S.cur && (S.projects || []).find((x) => x.id === S.cur.id);
    return '<p class="cbadge">' + (where && where.shared ? "📂 공유 폴더에 있어요 · 팀원 모두 열고 고칠 수 있어요" : "💻 파일은 내 PC에만 있어요 · 팀원은 제작리스트·상태만 봐요" + (where ? ' <button class="linkbtn" data-act="bdVisMove" data-id="' + esc(where.id) + '">공유 폴더로 옮기기</button>' : "")) +
      (p.sharedBy ? " · 공개: " + esc(p.sharedBy) : "") + (w.length ? ' · <b class="cwatch">지금 ' + esc(w.join(", ")) + "님도 보는 중</b>" : "") + "</p>";
  };

  async function share(id, turnOn) {
    const r = await busy(turnOn ? "팀에 공개하는 중…" : "비공개로 바꾸는 중…", () => call("collab:share", { id, on: turnOn }));
    S.projects = await call("projects:list");
    if (S.cur && S.cur.id === id) await openProject(id); else render();
    toast(turnOn ? (r.shared ? "팀에 공개했어요. 공유 폴더로 옮겼고, 팀원 모두 열고 고칠 수 있어요." : "팀에 공개했어요. 제작리스트·상태가 팀에 공유돼요.") : "비공개로 바꿨어요." + (r.moved ? " 내 작업 폴더로 다시 가져왔어요." : ""));
  }
  Object.assign(ACT, {
    async bdVis(d) {
      const p = (S.projects || []).find((x) => x.id === d.id); if (!p) return;
      const turnOn = p.visibility !== "team";
      if (turnOn) {
        const st = await call("collab:status");
        const msg = st.ok
          ? "‘" + p.name + "’ 을(를) 팀에 공개할까요?\n\n프로젝트 폴더를 공유 폴더로 옮겨요:\n" + st.teamRoot + "\n\n팀원 모두 이 프로젝트를 열고 고칠 수 있고, 제작리스트·담당·댓글은 휴대폰에서도 함께 봐요."
          : "‘" + p.name + "’ 을(를) 팀에 공개할까요?\n\n팀 프로젝트 폴더(회사 공유 폴더)가 아직 정해지지 않았어요. 지금은 제작리스트·상태·댓글만 팀과 함께 쓰고 파일은 내 PC에 남아요.\n설정 → 공유 폴더에서 팀 프로젝트 폴더를 정하면 파일도 함께 써요.";
        if (!confirm(msg)) return;
      } else if (!confirm("비공개로 바꾸면 팀원이 이 프로젝트를 더 이상 볼 수 없어요." + (p.shared ? "\n공유 폴더에서 내 작업 폴더로 다시 옮겨요." : "") + "\n바꿀까요?")) return;
      await share(d.id, turnOn);
    },
    async bdVisMove(d) {
      const st = await call("collab:status");
      if (!st.ok) return toast("설정 → 공유 폴더에서 팀 프로젝트 폴더를 먼저 정해 주세요.", true);
      if (!confirm("프로젝트 폴더를 공유 폴더로 옮길까요?\n" + st.teamRoot)) return;
      await share(d.id, true);
    },
    async cdOpen(d) { closeDialog(); S.tab = "home"; S.sec = 0; await openProject(d.id); },
    cdShow(d) { collabDialog(d.id); },
    cdSend(d) {
      const t = document.getElementById("cdText"); const text = t ? t.value.trim() : "";
      if (!text) return; tsend({ t: "collab:comment", pid: d.id, text }); t.value = "";
    },
    async collabSetRoot() {
      const i = document.getElementById("teamRootIn"); const p = i ? i.value.trim() : "";
      const r = await call("collab:setRoot", { path: p });
      S.settings = await call("settings:get").catch(() => S.settings);
      S.projects = await call("projects:list");
      toast(r.teamRoot ? "팀 프로젝트 폴더를 정했어요. 팀원 PC에도 같은 경로가 열리면 자동으로 맞춰져요." : "팀 프로젝트 폴더를 비웠어요."); render();
    },
  });

  // ---------- 캘린더·팀 보드 › 팀 프로젝트 ----------
  window.collabHtml = function () {
    const list = Object.values(C()).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
    const mine = S.projects || [];
    const row = (P) => {
      const n = (P.items || []).length, done = (P.items || []).filter((x) => x.status === "완료").length, w = watching(P);
      const local = mine.some((x) => x.id === P.pid);
      return '<div class="bpr cpr">' + '<div class="bpt"><b>' + esc(P.name || P.pid) + "</b><small>" + esc(uname(P.by)) + "님 공개" + (P.shared ? " · 📂 공유 폴더" : " · 💻 " + esc(uname(P.by)) + " PC") + (P.status ? " · " + esc(P.status) : "") + "</small>" +
        (n ? '<div class="cprog"><progress max="' + n + '" value="' + done + '"></progress><small>' + done + "/" + n + " 완료</small></div>" : "") + (w.length ? '<small class="cwatch">지금 ' + esc(w.join(", ")) + "</small>" : "") + "</div>" +
        (P.due ? '<span class="pill ' + (P.due < new Date().toISOString().slice(0, 10) ? "err" : "warn") + '">마감 ' + esc(P.due.slice(5).replace("-", "/")) + "</span>" : "") +
        '<button class="btn small ghost" data-act="cdShow" data-id="' + esc(P.pid) + '">제작리스트 · 댓글' + ((P.comments || []).length ? " " + P.comments.length : "") + "</button>" +
        (local ? '<button class="btn small" data-act="cdOpen" data-id="' + esc(P.pid) + '">열기</button>' : "") + "</div>";
    };
    return '<div class="bproj"><p class="muted">팀에 공개한 프로젝트는 팀원 모두 함께 작업해요. 공유 폴더에 있는 프로젝트는 누구나 열어 고칠 수 있고, 제작리스트의 상태·담당·댓글은 어디서든(휴대폰 포함) 바꿀 수 있어요.</p>' +
      (list.length ? '<div class="bpl">' + list.map(row).join("") + "</div>" : '<p class="muted">아직 팀에 공개된 프로젝트가 없어요.</p>') +
      '<h4>내 프로젝트 공개 설정</h4><div class="bpl">' + mine.map((p) => '<div class="bpr"><div class="bpt"><b>' + esc(p.name) + "</b><small>" + (p.shared ? "📂 공유 폴더 · " : "") + (p.due ? "마감 " + esc(p.due) : "마감일 없음") + "</small></div>" +
        '<button class="vis ' + (p.visibility === "team" ? "on" : "") + '" data-act="bdVis" data-id="' + esc(p.id) + '">' + (p.visibility === "team" ? "👥 팀 공개" : "🔒 비공개") + "</button></div>").join("") + "</div></div>";
  };

  // 제작리스트 · 댓글 창
  let cdPid = "";
  function cdItems(P) {
    const names = others().map((u) => u.name).concat(TM.me ? [TM.me.name] : []);
    return (P.items || []).length ? '<table class="ctab"><thead><tr><th>항목</th><th>상태</th><th>담당</th><th>마감</th><th>메모</th></tr></thead><tbody>' + P.items.map((it) =>
      "<tr><td><b>" + esc(it.name) + "</b><small>" + esc(it.category || "") + "</small></td>" +
      '<td><select data-ci="' + esc(it.id) + '" data-k="status" class="cst st-' + esc((it.status || "대기").replace(/ /g, "")) + '">' + STAT.map((s) => "<option" + ((it.status || "대기") === s ? " selected" : "") + ">" + s + "</option>").join("") + "</select></td>" +
      '<td><select data-ci="' + esc(it.id) + '" data-k="owner"><option value="">—</option>' + [...new Set(names.concat(it.owner ? [it.owner] : []))].map((n) => "<option" + (it.owner === n ? " selected" : "") + ">" + esc(n) + "</option>").join("") + "</select></td>" +
      '<td><input data-ci="' + esc(it.id) + '" data-k="due" value="' + esc(it.due || "") + '" placeholder="예) 12/20"></td>' +
      '<td><input data-ci="' + esc(it.id) + '" data-k="memo" value="' + esc(it.memo || "") + '"></td></tr>').join("") + "</tbody></table>"
      : '<p class="muted">제작리스트가 아직 없어요. 프로젝트의 자료·제작 리스트에서 만들면 여기에 보여요.</p>';
  }
  function cdComments(P) {
    const cs = (P.comments || []).slice(-60);
    return cs.length ? cs.map((c) => '<div class="ccm"><b>' + esc(uname(c.by)) + "</b><small>" + new Date(c.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) + "</small><p>" + esc(c.text).replace(/\n/g, "<br>") + "</p></div>").join("") : '<p class="muted">아직 댓글이 없어요. 전달할 내용이나 수정 요청을 남겨 주세요.</p>';
  }
  function collabDialog(pid) {
    const P = C()[pid]; if (!P) return toast("이 프로젝트를 찾지 못했어요.", true);
    cdPid = pid;
    dialogBox('<h3>' + esc(P.name || pid) + '</h3><p class="muted">' + esc(uname(P.by)) + "님 공개 · 바꾼 내용은 바로 팀 전체에 보이고, 프로젝트 파일에도 들어가요.</p>" +
      '<div id="cdItems" class="cditems">' + cdItems(P) + '</div><h4>댓글</h4><div id="cdCom" class="cdcom">' + cdComments(P) + "</div>" +
      '<div class="row"><textarea id="cdText" rows="2" class="grow" placeholder="예) 오프닝 B컷 색감 조금 더 어둡게 부탁해요"></textarea><button class="btn primary" data-act="cdSend" data-id="' + esc(pid) + '">남기기</button></div>' +
      '<div class="row end"><button class="btn ghost" data-act="closeDialog">닫기</button></div>', "wide");
    const m = document.getElementById("cdCom"); if (m) m.scrollTop = m.scrollHeight;
  }
  function cdRefresh() {
    const m = document.getElementById("modal"); if (!cdPid || !m || m.classList.contains("hidden") || !document.getElementById("cdItems")) { cdPid = m && !m.classList.contains("hidden") ? cdPid : ""; return; }
    const P = C()[cdPid]; if (!P) return;
    const a = document.activeElement, editing = a && a.dataset && a.dataset.ci && a.tagName === "INPUT";
    if (!editing) document.getElementById("cdItems").innerHTML = cdItems(P);
    const c = document.getElementById("cdCom"); if (c) { const atEnd = c.scrollHeight - c.scrollTop - c.clientHeight < 30; c.innerHTML = cdComments(P); if (atEnd) c.scrollTop = c.scrollHeight; }
  }
  const patch = (el) => { if (!cdPid || !el.dataset.ci) return; tsend({ t: "collab:item", pid: cdPid, id: el.dataset.ci, patch: { [el.dataset.k]: el.value } }); };
  document.addEventListener("change", (e) => { const t = e.target; if (t && t.dataset && t.dataset.ci && document.getElementById("cdItems")) patch(t); });
  document.addEventListener("keydown", (e) => {
    const t = e.target; if (!t) return;
    if (e.key === "Enter" && !e.isComposing && t.dataset && t.dataset.ci && t.tagName === "INPUT") { e.preventDefault(); t.blur(); }
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && t.id === "cdText") { e.preventDefault(); ACT.cdSend({ id: cdPid }); }
  });

  // 팀 서버 보드가 바뀌면 열린 창을 고친다
  const _te = window.onTeamEvent;
  window.onTeamEvent = (d) => {
    const r = _te ? _te(d) : undefined;
    if (d && (d.ev === "welcome" || (d.ev === "data" && d.data && d.data.t === "presence"))) paintBox();
    if (d && d.ev === "data" && d.data && d.data.t === "board") { cdRefresh(); if (S.view === "project" && S.cur && S.cur.project.visibility === "team") { const b = document.querySelector(".cbadge"); if (b) b.outerHTML = window.collabBadge(S.cur.project); } }
    return r;
  };
  // 프로젝트를 보고 있으면 팀에 알린다 (같이 보는 사람 표시)
  setInterval(() => { if (on() && S.view === "project" && S.cur && S.cur.project.visibility === "team" && document.visibilityState === "visible") tsend({ t: "collab:open", pid: S.cur.id }); }, 60000);

  // 프로그램 쪽 소식: 목록이 바뀜 / 팀원이 제작리스트를 고침
  window.onProjectsEvent = async (d) => {
    if (d.ev === "list") { S.projects = await call("projects:list"); if (S.view === "projects" || S.view === "board") render(); return; }
    if (d.ev === "plan" && S.cur && S.cur.id === d.id && S.view === "project") {
      const cur = await call("project:read", { id: d.id }); S.cur.plan = cur.plan;
      const a = document.activeElement; if (!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) render();
      toast("팀원이 제작리스트를 고쳤어요. 반영했어요.");
    }
  };

  // ---------- 설정 › 팀 프로젝트 폴더 ----------
  window.collabSettingsHtml = function () {
    const s = S.settings || {};
    const sug = (B().teamRoot && !s.teamRoot) ? B().teamRoot : ((s.shareRoots || [])[0] ? s.shareRoots[0].replace(/[\\/]+$/, "") + (String(s.shareRoots[0]).includes("\\") ? "\\" : "/") + "하이퍼플로우 팀프로젝트" : "");
    return '<div class="card"><b>팀 프로젝트 폴더 (함께 작업)</b><p class="muted">팀에 공개한 프로젝트를 이 폴더로 옮겨 팀원 모두 같은 파일로 작업해요. 회사 공유 폴더(예: \\\\NAS\\share\\하이퍼플로우 팀프로젝트)를 넣어 주세요. 한 명이 정하면 같은 경로가 열리는 팀원 PC는 자동으로 맞춰져요.</p>' +
      '<div class="row"><input id="teamRootIn" class="grow" value="' + esc(s.teamRoot || "") + '" placeholder="' + esc(sug || "\\\\서버이름\\share\\하이퍼플로우 팀프로젝트") + '"><button class="btn primary" data-act="collabSetRoot">저장</button></div></div>';
  };

  // ---------- 파일 보내기 ----------
  const DR = (window.DROP = { out: [], in: [], pick: [], to: "" });
  let box = null;
  function ensureBox() { if (!box) { box = document.createElement("div"); box.id = "dropbox"; document.body.appendChild(box); } return box; }
  const label = (x, out) => ({ ask: out ? "상대가 상자를 열길 기다리는 중" : "상자가 도착했어요", send: "컨베이어로 보내는 중", confirm: "받는 쪽에서 확인하는 중", recv: "상자 내리는 중", sent: "도착했어요", got: "상자를 열었어요", rejected: out ? "상대가 돌려보냈어요" : "돌려보냈어요", canceled: "취소됐어요" + (x.error ? " · " + x.error : ""), error: "실패 · " + (x.error || ""), noanswer: "응답이 없어요", parked: "공유 폴더에 두고 메신저로 알렸어요" }[x.state] || x.state);
  function paintBox() {
    const el = ensureBox();
    const live = (x) => ["ask", "send", "recv", "noanswer"].includes(x.state);
    const rows = DR.in.map((x) => [x, false]).concat(DR.out.map((x) => [x, true])).sort((a, b) => b[0].at - a[0].at).slice(0, 6);
    if (!rows.length || (DR.hide && !rows.some(([x]) => live(x) || x.state === "confirm"))) { el.innerHTML = ""; el.className = ""; return; }
    el.className = "on";
    el.innerHTML = '<div class="dbh"><b>🎁 상자 · 컨베이어</b><button class="ib" data-act="dropClear" title="끝난 것 지우기">✕</button></div>' + rows.map(([x, out]) => {
      const names = x.files.slice(0, 2).map((f) => f.name).join(", ") + (x.files.length > 2 ? " 외 " + (x.files.length - 2) + "개" : "");
      return '<div class="dbr' + (live(x) ? " live" : "") + '"><small>' + (out ? "→ " : "← ") + esc(x.peerName || uname(x.peer)) + " · " + esc(size(x.total)) + "</small><p>" + esc(names) + "</p>" + (x.note ? '<p class="muted">' + esc(x.note) + "</p>" : "") +
        (x.state === "send" || x.state === "recv" ? '<progress max="' + Math.max(1, x.total) + '" value="' + x.done + '"></progress>' : "") + '<div class="row"><span class="dbs">' + esc(label(x, out)) + "</span><span class=\"sp\"></span>" +
        (!out && x.state === "ask" ? '<button class="btn small ghost" data-act="dropAns" data-id="' + x.id + '" data-ok="">돌려보내기</button><button class="btn small primary" data-act="dropAns" data-id="' + x.id + '" data-ok="1">🎁 상자 열기</button>' : "") +
        (out && x.state === "noanswer" ? '<button class="btn small" data-act="dropPark" data-id="' + x.id + '">공유 폴더에 두기</button>' : "") +
        (["ask", "send", "recv"].includes(x.state) && !(x.state === "ask" && !out) ? '<button class="btn small ghost" data-act="dropCancel" data-id="' + x.id + '">취소</button>' : "") +
        (!out && x.state === "got" ? '<button class="btn small" data-act="dropReveal" data-id="' + x.id + '">폴더 열기</button>' : "") + "</div></div>";
    }).join("");
  }
  // 상자가 도착하면: 똑똑(노크) + 선물 상자가 컨베이어를 타고 떨어지는 연출 → 열기 / 돌려보내기
  const seenGift = new Set();
  function giftFx(x) {
    if (seenGift.has(x.id)) return; seenGift.add(x.id);
    try { if (window.knockSound) knockSound(); } catch {}
    setTimeout(() => { try { if (window.chimeT) chimeT([784, 988, 1175, 1568]); } catch {} }, 900);
    if (!x.quiet) try { if (window.notifyOs) notifyOs("🎁 상자가 도착했어요", (x.peerName || uname(x.peer)) + "님이 보낸 상자 · " + x.files.length + "개"); } catch {}
    const old = document.getElementById("giftfx"); if (old) old.remove();
    const el = document.createElement("div"); el.id = "giftfx";
    const names = x.files.slice(0, 3).map((f) => f.name).join(" · ") + (x.files.length > 3 ? " 외 " + (x.files.length - 3) + "개" : "");
    el.innerHTML = '<div class="gf-belt"></div><div class="gf-box"><div class="gf-lid"><i></i></div><div class="gf-body"><i></i></div><span class="gf-knock">똑똑!</span></div>' +
      '<div class="gf-card"><em>🎁 상자가 도착했어요</em><b>' + esc(x.peerName || uname(x.peer)) + '님이 보냈어요</b><p>' + esc(names) + " · " + esc(size(x.total)) + "</p>" + (x.note ? '<p class="gf-note">“' + esc(x.note) + "”</p>" : "") +
      '<div class="gf-btns"><button class="btn ghost" data-g="no">돌려보내기</button><button class="btn" data-g="later">나중에</button><button class="btn primary" data-g="ok">🎁 상자 열기</button></div></div>';
    document.body.appendChild(el); requestAnimationFrame(() => el.classList.add("on"));
    const close = () => { el.classList.remove("on"); setTimeout(() => el.remove(), 350); };
    el.querySelector('[data-g="ok"]').onclick = async () => { el.classList.add("open"); setTimeout(close, 1100); try { await call("drop:answer", { id: x.id, ok: true }); } catch (e) { toast(e.message, true); } };
    el.querySelector('[data-g="no"]').onclick = async () => { close(); try { await call("drop:answer", { id: x.id, ok: false }); } catch {} };
    el.querySelector('[data-g="later"]').onclick = close;
  }
  window.onDropEvent = (d) => { const was = JSON.stringify((DR.in || []).concat(DR.out || []).map((x) => x.id + x.state)); DR.in = d.in || []; DR.out = d.out || []; if (JSON.stringify(DR.in.concat(DR.out).map((x) => x.id + x.state)) !== was) DR.hide = false; paintBox(); for (const x of DR.in) if (x.state === "ask" && !x.quiet) giftFx(x); };
  call("drop:list").then((d) => { DR.in = d.in; DR.out = d.out; paintBox(); }).catch(() => {});

  function dropDialog(to) {
    if (!on()) return toast("팀 메신저에 들어가야 상자를 보낼 수 있어요.", true);
    DR.to = to || DR.to || (others()[0] || {}).id || "";
    const us = others();
    const fl = DR.pick.length ? DR.pick.map((f, i) => '<div class="dfr"><span>' + esc(f.name) + "</span><small>" + esc(size(f.size)) + '</small><button class="ib" data-act="dropRm" data-i="' + i + '">✕</button></div>').join("") : '<p class="muted">아래 버튼으로 고르거나 이 창에 파일을 끌어다 놓으세요.</p>';
    dialogBox('<h3>🎁 상자 보내기</h3><p class="muted">파일을 상자에 담아 컨베이어로 보내요. 받는 사람 화면에 똑똑 노크와 함께 선물 상자가 도착하고, 상자를 열면 바로 받아져요 (팀 서버에는 남지 않아요). 상대 PC가 꺼져 있으면 공유 폴더에 두고 메신저로 알려요.</p>' +
      '<label class="f"><span>받는 사람</span><select id="dropTo">' + us.map((u) => '<option value="' + esc(u.id) + '"' + (u.id === DR.to ? " selected" : "") + ">" + esc(u.name) + (pcOn(u.id) ? " · PC 켜짐" : " · 꺼져 있음") + "</option>").join("") + "</select></label>" +
      '<div id="dropFiles" class="dfl">' + fl + '</div><div class="row"><button class="btn ghost" data-act="dropPick">상자에 담을 파일 고르기</button><span class="sp"></span></div>' +
      '<label class="f"><span>한마디 (선택)</span><input id="dropNote" placeholder="예) 오프닝 최종본이에요 · 상자에 붙일 쪽지"></label>' +
      '<div class="f"><span>받는 사람에게</span><div class="dnoti">' +
        '<label><input type="radio" name="dropNoti" value="1"' + (DR.quiet ? "" : " checked") + '><b>알림 주기</b><small>지금 바로 노크·알림이 가고, 상대가 바로 받을 수 있어요</small></label>' +
        '<label><input type="radio" name="dropNoti" value="0"' + (DR.quiet ? " checked" : "") + '><b>알림 주지 않기</b><small>조용히 상자함에만 넣어 두고, 상대가 채팅을 확인할 때 받아요</small></label>' +
      "</div></div>" +
      '<div class="row end"><button class="btn ghost" data-act="dropClose">닫기</button><button class="btn primary" data-act="dropGo">🎁 상자 보내기</button></div>');
  }
  window.dropDialog = dropDialog;
  window.dropShowQuiet = (k) => { for (const x of DR.in || []) if (x.state === "ask" && x.quiet && (k === "all" || x.peer === k)) { giftFx(x); break; } };
  async function addFiles(list) {
    const arr = [...list]; if (!arr.length) return;
    await busy("파일 준비 중…", async () => { for (const f of arr) DR.pick.push({ name: f.name, size: f.size, path: await upload(f, f.name) }); });
    dropDialog();
  }
  Object.assign(ACT, {
    async inboxPick() {
      let f = await call("dialog:pickFolder").catch(() => null);
      if (f === null) f = prompt("받은 파일을 둘 폴더의 전체 경로를 붙여 넣어 주세요.", (typeof START !== "undefined" && START.inbox) || S.inboxDir || "");
      if (!f) return;
      try { const d = await call("drop:setInboxDir", { dir: f }); S.inboxDir = d; if (typeof START !== "undefined") START.inbox = d; toast("받은 파일 폴더를 바꿨어요: " + d); render(); } catch (e) { toast(e.message, true); }
    },
    async inboxOpen() { try { await call("drop:openInbox"); } catch (e) { toast(e.message, true); } },
    dropOpen() { DR.pick = []; dropDialog(); },
    dropClose() { DR.pick = []; closeDialog(); },
    dropRm(d) { DR.pick.splice(Number(d.i), 1); dropDialog(); },
    dropPick() { const s = document.getElementById("dropTo"); if (s) DR.to = s.value; const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.onchange = () => addFiles(i.files); i.click(); },
    async dropGo() {
      const to = (document.getElementById("dropTo") || {}).value, note = ((document.getElementById("dropNote") || {}).value || "").trim();
      if (!to) return toast("받는 사람을 골라 주세요.", true);
      if (!DR.pick.length) return toast("보낼 파일을 골라 주세요.", true);
      const paths = DR.pick.map((f) => f.path);
      if (!pcOn(to)) {
        if (!confirm(uname(to) + "님의 PC가 꺼져 있어요. 공유 폴더에 두고 메신저로 알릴까요?")) return;
        const r = await busy("공유 폴더에 두는 중…", () => call("drop:park", { to, paths, note })); DR.pick = []; closeDialog();
        return toast("공유 폴더에 두고 " + uname(to) + "님께 알렸어요: " + r.dir);
      }
      const nr = document.querySelector('input[name="dropNoti"]:checked'); const notify = !nr || nr.value === "1"; DR.quiet = !notify;
      await call("drop:send", { to, paths, note, notify }); DR.pick = []; closeDialog();
      toast(notify ? uname(to) + "님께 알림과 함께 보냈어요. 상대가 상자를 열면 전송이 시작돼요." : uname(to) + "님 상자함에 조용히 넣었어요. 상대가 채팅을 확인하고 열면 받아져요.");
    },
    async dropAns(d) { await call("drop:answer", { id: d.id, ok: !!d.ok }); },
    async dropCancel(d) { await call("drop:cancel", { id: d.id }); },
    async dropPark(d) { const r = await busy("공유 폴더에 두는 중…", () => call("drop:park", { id: d.id })); toast("공유 폴더에 두고 메신저로 알렸어요: " + r.dir); },
    async dropReveal(d) { await call("drop:reveal", { id: d.id }); },
    async dropClear() { DR.hide = true; paintBox(); await call("drop:clear").catch(() => {}); },
  });
  // 파일 보내기 창이나 팀 메신저 패널에 파일을 끌어다 놓으면 보낼 목록에 넣는다
  const target = (e) => e.target && e.target.closest && (e.target.closest(".dialog") && document.getElementById("dropFiles") ? "dlg" : e.target.closest("#wchat .wcmsg") ? "msg" : "");
  document.addEventListener("dragover", (e) => { if (target(e) && e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); } });
  document.addEventListener("drop", (e) => {
    const t = target(e); if (!t || !e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault(); e.stopPropagation();
    if (t === "msg") DR.pick = [];
    addFiles(e.dataTransfer.files);
  }, true);
})();
