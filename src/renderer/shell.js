// PC 앱 창: 상단바 없는 둥근 창 — 윈도우에서는 애플 앱처럼 왼쪽 위 동그란 버튼(닫기·최소화·최대화)을 화면이 직접 그린다
(function () {
  const m0 = /[?&]shell=(win10|win|mac)\b/.exec(location.search);
  if (!m0) return;
  const m = [m0[0], m0[1] === "win10" ? "win" : m0[1]];
  document.documentElement.classList.add("shell-" + m[1]);
  if (m0[1] !== "win10") document.documentElement.classList.add("glass"); // 바탕화면이 은은하게 비치는 유리 창
  const win = (cmd) => fetch("/api/app%3Awin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cmd }) }).catch(() => {});
  const add = () => {
    const d = document.createElement("div"); d.id = "windrag"; document.body.appendChild(d);
    if (m[1] !== "win") return; // 맥은 기본 신호등 버튼을 그대로 쓴다
    const c = document.createElement("div"); c.id = "winctl";
    // 오른쪽 위: 최소화 · 최대화 · 닫기 (애플 앱 같은 동그란 버튼)
    const g = (d) => '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
    c.innerHTML = '<button class="m" title="최소화" aria-label="최소화">' + g("M3.2 6h5.6") + '</button><button class="x" title="최대화" aria-label="최대화">' + g("M6 3.2v5.6M3.2 6h5.6") + '</button><button class="c" title="닫기" aria-label="닫기">' + g("M3.8 3.8l4.4 4.4M8.2 3.8l-4.4 4.4") + "</button>";
    c.querySelector(".c").onclick = () => win("close");
    c.querySelector(".m").onclick = () => win("minimize");
    c.querySelector(".x").onclick = () => win("maximize");
    document.body.appendChild(c);
    // 끌기 영역을 두 번 누르면 창 최대화는 윈도우가 알아서 한다
  };
  if (document.body) add(); else document.addEventListener("DOMContentLoaded", add);
})();
// 유리 투명도 — 설정 → 화면에서 조절 (값이 클수록 진하게 · 작을수록 바탕화면이 더 비침)
(function () {
  const get = () => { try { const v = Number(localStorage.getItem("hfGlass")); return v >= 0.15 && v <= 0.95 ? v : 0.56; } catch { return 0.56; } };
  const apply = (v) => document.documentElement.style.setProperty("--glass-a", String(v));
  apply(get());
  window.glassSettingsHtml = function () {
    if (!document.documentElement.classList.contains("glass")) return "";
    const v = Math.round(get() * 100);
    return '<h2>유리 투명도</h2><div class="card glassset"><input type="range" id="glassA" min="15" max="95" step="1" value="' + v + '"><span id="glassV">' + v + '%</span>' +
      '<button class="btn small ghost" data-act="glassReset">기본값</button><p class="muted">값을 낮추면 바탕화면이 더 비치고, 높이면 진해져서 글자가 또렷해져요.</p></div>';
  };
  document.addEventListener("input", (e) => {
    if (!e.target || e.target.id !== "glassA") return;
    const v = Number(e.target.value) / 100; apply(v); try { localStorage.setItem("hfGlass", String(v)); } catch {}
    const t = document.getElementById("glassV"); if (t) t.textContent = Math.round(v * 100) + "%";
  });
  window.addEventListener("load", () => { if (window.ACT) ACT.glassReset = () => { try { localStorage.removeItem("hfGlass"); } catch {} apply(0.56); if (window.render) render(); }; });
})();
