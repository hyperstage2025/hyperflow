// 설정 → 저장 공간 정리
(function () {
  const ST = (window.STG = { scan: null, busy: false, sel: null });
  window.storageSettingsHtml = function () {
    const s = ST.scan;
    const body = !s ? '<p class="muted">작업하면서 PC에 쌓인 임시 파일·휴지통·캐시를 확인하고 지울 수 있어요. 채택 컷·편집 결과·자료는 지우지 않아요.</p>' +
        '<div class="row"><button class="btn" data-act="stgScan">' + ico("search") + (ST.busy ? "살펴보는 중…" : "쌓인 용량 살펴보기") + "</button></div>"
      : '<div class="stglist">' + s.cats.map((c) => '<label class="stgrow"><input type="checkbox" data-stg="' + c.key + '"' + (ST.sel.has(c.key) ? " checked" : "") + (c.size ? "" : " disabled") + ">" +
          '<span class="stgt"><b>' + esc(c.title) + "</b><em>" + esc(c.desc) + "</em></span><span class=\"stgs\">" + esc(c.human) + "</span></label>").join("") + "</div>" +
        '<div class="row spread"><span class="muted">모두 합쳐 ' + esc(s.total) + '</span><span class="row"><button class="btn ghost" data-act="stgScan">다시 살펴보기</button>' +
        '<button class="btn primary" data-act="stgClean"' + (ST.busy ? " disabled" : "") + ">" + ico("trash") + (ST.busy ? "정리하는 중…" : "체크한 것 지우기") + "</button></span></div>";
    return '<h2>저장 공간 정리</h2><div class="card stg">' + body + "</div>";
  };
  document.addEventListener("change", (e) => { const k = e.target && e.target.dataset && e.target.dataset.stg; if (k && ST.sel) { if (e.target.checked) ST.sel.add(k); else ST.sel.delete(k); } });
  Object.assign(ACT, {
    async stgScan() {
      ST.busy = true; render();
      try { ST.scan = await call("storage:scan", {}); ST.sel = new Set(ST.scan.cats.filter((c) => c.on && c.size).map((c) => c.key)); }
      catch (e) { toast(e.message || String(e), true); }
      ST.busy = false; render();
    },
    async stgClean() {
      if (!ST.sel || !ST.sel.size) return toast("지울 항목을 체크해 주세요.", true);
      const names = ST.scan.cats.filter((c) => ST.sel.has(c.key)).map((c) => c.title + " " + c.human);
      if (!confirm("다음을 지울까요?\n" + names.join("\n") + (ST.sel.has("trash") ? "\n\n휴지통을 비우면 되돌릴 수 없어요." : ""))) return;
      ST.busy = true; render();
      try {
        const r = await call("storage:clean", { keys: [...ST.sel] });
        toast(r.freed + " 정리했어요." + (r.notes.length ? " " + r.notes.join(" ") : ""));
        ST.scan = await call("storage:scan", {}); ST.sel = new Set(ST.scan.cats.filter((c) => c.on && c.size).map((c) => c.key));
        if (S.cur) S.gen = await call("gen:read", { id: S.cur.id }).catch(() => S.gen);
      } catch (e) { toast(e.message || String(e), true); }
      ST.busy = false; render();
    },
  });
})();
