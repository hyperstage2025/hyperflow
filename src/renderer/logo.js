/* 로고 (2026-12) — hyperflow: 파란 바탕 + 빛의 막대 3줄 F / hyperfactory: 보라 바탕 + 블록 6개 F
   두 마크 모두 96 단위 둥근 정사각형(rx 21.5), 흰 마크는 아이콘 정중앙(기울어진 막대는 시각 보정) */
(function () {
  const FLOW = "M42.43 24.12L77.94 24.12Q78.79 24.12 78.35 24.85L74.54 31.21Q71.35 36.53 65.14 36.53L29.63 36.53Q28.78 36.53 29.22 35.80L33.03 29.44Q36.23 24.12 42.43 24.12ZM35.29 41.80L66.75 41.80Q67.60 41.80 67.17 42.52L63.35 48.88Q60.16 54.20 53.96 54.20L22.49 54.20Q21.64 54.20 22.08 53.48L25.89 47.12Q29.08 41.80 35.29 41.80ZM29.46 59.47L47.01 59.47Q47.86 59.47 47.43 60.20L43.61 66.56Q40.42 71.88 34.22 71.88L16.66 71.88Q15.81 71.88 16.25 71.15L20.06 64.79Q23.25 59.47 29.46 59.47Z";
  const COL = { flow: ["#0646f9", "#002ddf"], factory: ["#7517fa", "#5807d8"] };
  const BLOCKS = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [0, 2]], X = [22.15, 40.75, 59.35], S = 14.5;
  let n = 0;
  const mark = (size, which) => {
    const c = COL[which] || COL.flow, id = "hl" + (++n);
    const body = which === "factory" ? BLOCKS.map(([a, b]) => '<rect x="' + X[a] + '" y="' + X[b] + '" width="' + S + '" height="' + S + '" rx=".6" fill="#fff"/>').join("") : '<path d="' + FLOW + '" fill="#fff"/>';
    return '<svg class="hflogo" width="' + size + '" height="' + size + '" viewBox="0 0 96 96" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient></defs>' +
      '<rect width="96" height="96" rx="21.5" fill="url(#' + id + ')"/>' + body + "</svg>";
  };
  window.hfLogo = function (size, app) { return mark(size, app || (window.HF_APP === "factory" ? "factory" : "flow")); };
  window.hfWord = (app) => (app === "factory" || (!app && window.HF_APP === "factory") ? '<span class="hfword fx">hyperfactory</span>' : '<span class="hfword">hyperflow</span>');
})();

// 화면 색: 블루(기본) / 블랙 — hyperfactory는 블랙 바탕이 기본
(function () {
  const get = () => { try { return localStorage.getItem("hfTheme") || ""; } catch { return ""; } };
  const apply = () => { const t = get(); document.documentElement.classList.toggle("theme-black", t === "black"); };
  apply();
  window.themeSettingsHtml = () => '<h2>화면 색</h2><div class="card row" style="gap:10px">' +
    [["", "블루", "밤하늘 남색 · 기본"], ["black", "블랙", "검은 바탕 · 같은 블루 포인트"]].map(([k, n, d]) => '<button class="btn' + (get() === k ? " accent" : "") + '" data-act="setTheme" data-t="' + k + '"><b>' + n + '</b><span class="muted" style="margin-left:6px">' + d + "</span></button>").join("") + "</div>";
  window.addEventListener("DOMContentLoaded", () => { if (typeof ACT !== "undefined") ACT.setTheme = (d) => { try { localStorage.setItem("hfTheme", d.t || ""); } catch {} apply(); render(); }; });
})();
