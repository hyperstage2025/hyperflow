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
    c.innerHTML = '<button class="m" title="최소화" aria-label="최소화">−</button><button class="x" title="최대화" aria-label="최대화">+</button><button class="c" title="닫기" aria-label="닫기">×</button>';
    c.querySelector(".c").onclick = () => win("close");
    c.querySelector(".m").onclick = () => win("minimize");
    c.querySelector(".x").onclick = () => win("maximize");
    document.body.appendChild(c);
    document.addEventListener("dblclick", (e) => { if (e.target && (e.target.id === "windrag" || (e.target.closest && e.target.closest("#side .brandrow") && !e.target.closest("button")))) win("maximize"); });
  };
  if (document.body) add(); else document.addEventListener("DOMContentLoaded", add);
})();
