/* 공유 폴더(share) 설정 칸 · 프로젝트 작업 폴더 칸 */
/* global S, ACT, esc, ico, btn, call, toast, render, busy */
(function () {
  const SH = (window.SH = { st: null, loading: false });
  async function loadStatus() { if (SH.loading) return; SH.loading = true; try { SH.st = await call("share:status"); } catch {} SH.loading = false; paintSettings(); }
  function when(ms) { return ms ? new Date(ms).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : ""; }
  function settingsCard() {
    const st = SH.st;
    if (!st) return '<h2>공유 폴더 (share)</h2><div class="card muted">불러오는 중…</div>';
    const rows = st.roots.map((r) => '<div class="shrow"><span class="' + (st.ok.includes(r) ? "" : "bad") + '">' + esc(r) + (st.ok.includes(r) ? "" : " · 지금 연결 안 됨") + "</span>" + btn("빼기", "shareRemove", { cls: "small ghost", data: { p: r } }) + "</div>").join("");
    const ix = st.indexed ? "파일 " + st.indexed.files.toLocaleString() + "개 색인 · " + when(st.indexed.at) + (st.indexed.cut ? " (너무 많아 일부만)" : "") : "아직 색인 없음";
    return '<h2>공유 폴더 (share)</h2><div class="card"><p class="muted">회사 공유 폴더를 넣어 두면, 아래 채팅에 "○○ 파일 찾아줘"라고 할 때 여기서 찾아 드려요. 프로젝트 작업 폴더도 여기 안에서 고르면 편해요.</p>' +
      (rows || '<div class="muted shempty">아직 없어요.</div>') +
      '<div class="row"><input id="shPath" class="grow" placeholder="예) \\\\SERVER\\share 또는 Z:\\share (탐색기 주소창 경로를 붙여 넣기)">' + btn("폴더 고르기", "sharePick", { cls: "ghost" }) + btn("추가", "shareAdd", { cls: "primary" }) + "</div>" +
      '<div class="row spread shix"><span class="muted">' + (st.building ? "색인 만드는 중…" : esc(ix)) + "</span>" + btn("색인 새로 만들기", "shareReindex", { cls: "small ghost" }) + "</div></div>";
  }
  function paintSettings() { const el = document.getElementById("shareCard"); if (el) el.innerHTML = settingsCard(); }
  window.shareSettingsHtml = () => { if (!SH.st) loadStatus(); return '<div id="shareCard">' + settingsCard() + "</div>"; };

  // 프로젝트 홈: 작업 폴더
  window.projFolderHtml = () => {
    if (!S.cur || !S.cur.project) return "";
    const f = S.cur.project.folder || "", n = (S.cur.plan && S.cur.plan.items || []).length;
    return '<div class="pfolder card"><div class="pfh">' + ico("folder") + "<b>작업 폴더</b>" + (f ? '<span class="pill ok">연결됨</span>' : '<span class="pill">연결 안 됨</span>') + "</div>" +
      (f ? '<div class="pfp" title="' + esc(f) + '">' + esc(f) + "</div>" : '<p class="muted">공유 폴더 안의 이 작업 폴더를 연결하면, 그 안의 파일만 보고 작업 리스트를 만들고 진행해요.</p>') +
      '<div class="row">' + (f ? btn("자료 읽고 작업 리스트 만들기", "pfAnalyze", { cls: "primary small" }) + (n ? btn("리스트대로 진행", "pfGo", { cls: "small" }) : "") + btn("폴더 열기", "pfOpen", { cls: "small ghost" }) : "") +
      btn(f ? "바꾸기" : "폴더 연결", "pfSet", { cls: "small" + (f ? " ghost" : " primary") }) + "</div>" +
      '<div class="pfmeta"><label>마감일 <input type="date" id="pfDue" value="' + esc(S.cur.project.due || "") + '"></label>' +
      '<button class="vis ' + (S.cur.project.visibility === "team" ? "on" : "") + '" data-act="bdVis" data-id="' + esc(S.cur.id) + '">' + (S.cur.project.visibility === "team" ? "👥 팀 공개 · 함께 작업" : "🔒 비공개 (나만)") + "</button></div>" + (window.collabBadge ? collabBadge(S.cur.project) : "") + (n ? '<p class="muted pfn">제작 리스트 ' + n + "개" + (S.cur.plan.analyzedAt ? " · " + esc(String(S.cur.plan.analyzedAt).slice(0, 10)) : "") + "</p>" : "") + "</div>";
  };
  const _tabHome = window.tabHome;
  window.tabHome = function () { const h = _tabHome(); const i = h.lastIndexOf("</div>"); return i < 0 ? h : h.slice(0, i) + '<details class="hmore"' + (S.cur && S.cur.project && !S.cur.project.folder ? " open" : "") + '><summary>작업 폴더 · 마감일 · 공개 범위</summary>' + window.projFolderHtml() + "</details>" + h.slice(i); };

  function chatSend(text) {
    const CH = window.CH; if (!CH) return;
    CH.open = true; CH.target = "auto"; if (window.wchatPaint) window.wchatPaint();
    const t = document.getElementById("wcText"); if (t) { t.value = text; ACT.wcSend(); }
  }
  Object.assign(ACT, {
    async shareAdd() { const v = (document.getElementById("shPath") || {}).value || ""; try { await call("share:addRoot", { path: v }); toast("추가했어요. 뒤에서 파일 색인을 만들어요."); } catch (e) { return toast(e.message, true); } SH.st = null; loadStatus(); },
    async sharePick() { const f = await call("dialog:pickFolder").catch(() => null); if (f === null) return toast("폴더 고르기 창은 PC 앱에서만 열려요. 경로를 붙여 넣어 주세요.", true); if (f) { const i = document.getElementById("shPath"); if (i) i.value = f; } },
    async shareRemove(d) { await call("share:removeRoot", { path: d.p }); SH.st = null; loadStatus(); },
    async shareReindex() { SH.st.building = true; paintSettings(); try { await call("share:reindex"); } catch (e) { toast(e.message, true); } SH.st = null; loadStatus(); },
    async pfSet() {
      let f = await call("dialog:pickFolder").catch(() => null);
      if (f === null) f = await askText("작업 폴더 경로를 붙여 넣어 주세요", S.cur.project.folder || "", "탐색기 주소창의 경로");
      if (!f) return;
      try {
        const pj = await call("project:setFolder", { id: S.cur.id, folder: f });
        S.cur.project.folder = pj.folder;
        try { const d = await call("project:read", { id: S.cur.id }); if (d) S.cur = d; } catch {}
        render(); toast("작업 폴더를 연결했어요: " + pj.folder + " — 단계별 폴더를 만들고 지금까지 만든 결과물을 정리해 넣어요.");
        call("project:organize", { id: S.cur.id }).catch(() => {});
      } catch (e) {
        // 고른 경로를 못 찾으면 직접 붙여 넣을 수 있게
        toast(e.message, true);
        const g = await askText("작업 폴더 경로를 붙여 넣어 주세요", f, "탐색기 주소창의 경로");
        if (g) { try { const pj = await call("project:setFolder", { id: S.cur.id, folder: g }); S.cur.project.folder = pj.folder; render(); toast("작업 폴더를 연결했어요."); } catch (e2) { toast(e2.message, true); } }
      }
    },
    pfOpen() { call("project:openFolder", { id: S.cur.id }).catch((e) => toast(e.message, true)); },
    pfAnalyze() { chatSend("작업 폴더 자료 분석해서 작업 리스트 만들어줘"); },
    pfGo() { chatSend("진행해"); },
  });
})();
