/* 새 로고 — 굵은 F(빛의 흐름) · hyperflow 블루 / hyperfactory 블랙+앰버 */
(function () {
  const F = "M80 0H496V536H1159V874H496V1138H1199V1490H80Z";
  const T = 'translate(48 48) skewX(-10) translate(-48 -48) translate(23.97 76) scale(0.03758 -0.03758)';
  const C = { flow: ["#1c2458", "#05070f", "#a9b8ff", "#6e87ff"], factory: ["#2c2f36", "#050506", "#a9b8ff", "#6e87ff"] };
  let n = 0;
  // hyperfactory: 같은 형식(굵게 기운 이니셜) · 이니셜 FX · 블랙 + 앰버
  const FX = "M17 25H45V35H29V44H42V54H29V71H17Z M45 25H57.5L63 38L68.5 25H81L70 48L81 71H68.5L63 58L57.5 71H45L56 48Z";
  const factoryLogo = (size, id) => '<svg class="hflogo" width="' + size + '" height="' + size + '" viewBox="0 0 96 96" aria-hidden="true"><defs><linearGradient id="' + id + 'b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a2a12"/><stop offset="1" stop-color="#070605"/></linearGradient>' +
    '<linearGradient id="' + id + 't" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset=".42" stop-color="#fff"/><stop offset=".75" stop-color="#ffc36a"/><stop offset="1" stop-color="#ff8a1a" stop-opacity=".35"/></linearGradient></defs>' +
    '<rect width="96" height="96" rx="24" fill="url(#' + id + 'b)"/><rect x=".5" y=".5" width="95" height="95" rx="23.5" fill="none" stroke="rgba(255,255,255,.18)"/><path d="' + FX + '" transform="translate(48 48) skewX(-10) translate(-48 -48)" fill="url(#' + id + 't)"/></svg>';
  window.hfLogo = function (size, app) {
    const which = app || (window.HF_APP === "factory" ? "factory" : "flow");
    if (which === "factory") return factoryLogo(size, "hl" + (++n));
    const c = C[which] || C.flow, id = "hl" + (++n);
    return '<svg class="hflogo" width="' + size + '" height="' + size + '" viewBox="0 0 96 96" aria-hidden="true"><defs><linearGradient id="' + id + 'b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient>' +
      '<linearGradient id="' + id + 't" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#fff"/><stop offset=".78" stop-color="' + c[2] + '"/><stop offset="1" stop-color="' + c[3] + '" stop-opacity=".2"/></linearGradient></defs>' +
      '<rect width="96" height="96" rx="24" fill="url(#' + id + 'b)"/><rect x=".5" y=".5" width="95" height="95" rx="23.5" fill="none" stroke="rgba(255,255,255,.18)"/><path d="' + F + '" transform="' + T + '" fill="url(#' + id + 't)"/></svg>';
  };
  window.hfWord = (app) => (app === "factory" || (!app && window.HF_APP === "factory") ? '<span class="hfword fx">hyper<b>factory</b></span>' : '<span class="hfword">hyperflow</span>');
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
