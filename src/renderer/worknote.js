// 작업이 시작될 때마다 오른쪽 아래 알림으로 "뒤에서 할지 · 보면서 할지"를 고르게 한다 (설정에 묻어 두지 않고 그때그때)
(function () {
  let el = null, timer = 0;
  const mode = () => (S.settings && S.settings.workWindow) === "back" ? "back" : "show";
  function paint(label) {
    if (!el) { el = document.createElement("div"); el.id = "worknote"; document.body.appendChild(el); }
    const m = mode();
    el.innerHTML = '<div class="wnt"><b>' + esc(label) + '</b><span>' + (m === "back" ? "뒤에서 진행 중 — 화면을 가리지 않아요" : "작업 창을 띄워 보면서 진행 중 — 바로 이어받아 직접 조작할 수 있어요") + "</span></div>" +
      '<div class="wnb"><button data-wm="show" class="' + (m === "show" ? "on" : "") + '">보면서 하기</button><button data-wm="back" class="' + (m === "back" ? "on" : "") + '">뒤에서 하기</button><button data-wm="x" class="x" title="닫기">×</button></div>';
    el.querySelectorAll("[data-wm]").forEach((b) => (b.onclick = async () => {
      if (b.dataset.wm === "x") return hide();
      try { const r = await call("flow:windowMode", { mode: b.dataset.wm }); if (S.settings) S.settings.workWindow = r; } catch {}
      paint(label); arm();
    }));
    el.classList.add("on"); arm();
  }
  const hide = () => { if (el) el.classList.remove("on"); };
  const arm = () => { clearTimeout(timer); timer = setTimeout(hide, 15000); };
  window.workModeNotice = paint;
  // 이미지·영상 생성이 시작되면 (AI 디렉터가 시작한 것 포함) 알림을 띄운다
  const og = window.onGenEvent;
  window.onGenEvent = (d) => {
    if (og) og(d);
    if (d && d.log && /(시작합니다|영상 \d+개를 시작)/.test(d.log)) paint(/영상/.test(d.log) ? "영상 만들기 시작" : "이미지 생성 시작");
  };
})();
