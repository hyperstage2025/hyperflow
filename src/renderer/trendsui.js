// 프로젝트 첫 화면: 이 분야의 요즘 흐름 (웹에서 찾아 정리 · 7일마다 새로)
(function () {
  const TR = (window.TR = { by: {}, busy: {} });
  const key = (f) => String(f || "일반").split("·")[0].trim() || "일반";
  async function load(f, force) {
    const k = key(f);
    if (TR.busy[k] || (TR.by[k] !== undefined && !force)) return;
    TR.busy[k] = true;
    try { TR.by[k] = await call("trends:get", { field: f }); } catch { TR.by[k] = null; }
    TR.busy[k] = false; if (S.view === "project" && S.tab === "home") render();
  }
  window.trendCard = function (p) {
    const k = key(p.field), t = TR.by[k];
    if (t === undefined) { load(p.field); return ""; }
    const head = '<div class="trh"><b>요즘 흐름 · ' + esc(k) + "</b>" + (t ? '<span class="muted">' + esc(new Date(t.at).toLocaleDateString("ko-KR")) + " 정리" + (t.stale ? " · 오래됨" : "") + "</span>" : "") +
      '<span class="grow"></span><button class="btn small ghost" data-act="trRefresh" data-f="' + esc(p.field || "") + '"' + (TR.busy["r" + k] ? " disabled" : "") + ">" + ico("refresh") + (TR.busy["r" + k] ? "찾는 중…" : t ? "새로 찾기" : "웹에서 찾아보기") + "</button></div>";
    if (!t) return '<div class="card trcard">' + head + '<p class="muted">이 분야의 최근 영상 트렌드를 웹에서 찾아 정리해 두면, 기획할 때 알아서 반영해요.' + (p.field ? "" : " (작업 설명에서 분야를 정하면 그 분야로 찾아요)") + "</p></div>";
    return '<div class="card trcard">' + head + (t.summary ? '<p class="trs">' + esc(t.summary) + "</p>" : "") +
      '<div class="trn">' + t.notes.map((n) => '<div class="trni"><b>' + esc(n.title) + "</b><span>" + esc(n.desc) + "</span>" + (n.use ? "<em>" + esc(n.use) + "</em>" : "") + "</div>").join("") + "</div>" +
      (t.sources && t.sources.length ? '<div class="trsrc">' + t.sources.slice(0, 5).map((s) => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title || s.url) + "</a>").join("") + "</div>" : "") + "</div>";
  };
  window.onTrendsEvent = (d) => { if (d && d.field) { delete TR.by[d.field]; if (S.cur) load(S.cur.project && S.cur.project.field, true); } };
  Object.assign(ACT, {
    async trRefresh(d) {
      const k = key(d.f); TR.busy["r" + k] = true; render();
      toast("웹에서 요즘 흐름을 찾는 중이에요. 1~2분 걸려요.");
      try { TR.by[k] = await call("trends:refresh", { field: d.f }); toast("요즘 흐름을 정리했어요. 다음 기획부터 반영해요."); }
      catch (e) { toast("찾지 못했어요: " + (e.message || e), true); }
      TR.busy["r" + k] = false; render();
    },
  });
})();
