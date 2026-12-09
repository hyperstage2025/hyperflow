// 이미지·영상 생성 중: 라이브 모드(작업 창을 띄워 실시간) · 사일런트 모드(창 없는 숨은 브라우저 — 닫아도 계속)를 어느 화면에서든 바꾸는 전환 칩
(function () {
  const mode = () => (S.settings && S.settings.workWindow) === "back" ? "back" : "show";
  // 생성이 도는 동안에는 어느 화면에서든 라이브/사일런트를 바꿀 수 있게 작은 전환 칩을 띄워 둔다 (왼쪽 메뉴 안, 좁으면 맨 위 제목 줄)
  const live = { img: false, vid: false };
  let sw = null;
  function paintSwitch() {
    const on = live.img || live.vid;
    if (!sw) {
      sw = document.createElement("div"); sw.id = "wmswitch";
      sw.onclick = async (e) => {
        const b = e.target.closest("[data-wm]"); if (!b) return;
        try { const r = await call("flow:windowMode", { mode: b.dataset.wm }); if (S.settings) S.settings.workWindow = r; } catch {}
        paintSwitch();
      };
      (window.sideDock = window.sideDock || []).push(sw);
    }
    sw.hidden = !on;
    if (!on) return;
    const m = mode(), what = live.img && live.vid ? "이미지·영상 생성 중" : live.vid ? "영상 생성 중" : "이미지 생성 중";
    sw.innerHTML = '<span class="wms-t"><span class="spinner sm"></span>' + what + "</span>" +
      '<span class="wms-seg"><button data-wm="show" class="' + (m === "show" ? "on" : "") + '" title="작업 창을 띄워 실시간으로 보기">라이브</button><button data-wm="back" class="' + (m === "back" ? "on" : "") + '" title="창 없이 뒤에서 — Flow 창을 닫아도 작업은 계속돼요">사일런트</button></span>';
    if (window.placeBusyChips) placeBusyChips();
  }
  const ov = window.onVqueueEvent;
  window.onVqueueEvent = (q) => {
    if (ov) ov(q);
    const v = !!(q && ((q.rows || []).length || (q.imageRuns || []).length));
    if (v !== live.vid) { live.vid = v; paintSwitch(); }
  };
  // 이미지·영상 생성이 시작되면 (AI 디렉터가 시작한 것 포함) 알림을 띄운다
  const og = window.onGenEvent;
  window.onGenEvent = (d) => {
    if (og) og(d);
    if (d && typeof d.running === "boolean" && d.running !== live.img) { live.img = d.running; paintSwitch(); }
    // 화면을 가리는 팝업 대신, 늘 떠 있는 전환 칩을 잠깐 반짝여 알린다
    if (d && d.log && /(시작합니다|영상 \d+개를 시작)/.test(d.log)) { if (/영상/.test(d.log)) live.vid = true; else live.img = true; paintSwitch(); if (sw) { sw.classList.remove("flash"); void sw.offsetWidth; sw.classList.add("flash"); } }
  };
})();
