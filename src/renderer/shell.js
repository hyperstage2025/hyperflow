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
    const g = (d) => '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
    c.innerHTML = '<button class="m" title="최소화" aria-label="최소화">' + g("M3.2 6h5.6") + '</button><button class="x" title="최대화" aria-label="최대화">' + g("M3.2 3.2h5.6v5.6H3.2z") + '</button><button class="c" title="닫기" aria-label="닫기">' + g("M3.8 3.8l4.4 4.4M8.2 3.8l-4.4 4.4") + "</button>";
    c.querySelector(".c").onclick = () => win("close");
    c.querySelector(".m").onclick = () => win("minimize");
    c.querySelector(".x").onclick = () => win("maximize");
    document.body.appendChild(c);
    // 끌기 영역을 두 번 누르면 창 최대화는 윈도우가 알아서 한다
    // 화면 어디든(버튼·입력칸·글·이미지·3D 화면이 아닌 빈 곳) 잡고 끌면 창이 움직인다
    const NO = "button, a, input, select, textarea, label, [contenteditable], [data-act], [data-nav], img, video, canvas, svg, .wcmsgs, .wcb, .cad-host, .s3view, #s3View, .cimg, details, summary, p, li, code, pre, .muted, h1, h2, b, span";
    let start = null, dragging = false;
    // 창 옮기기는 맨 위 띠(약 44px)와 로고 줄에서만 — 패널 경계·빈 곳을 끌 때 창이 같이 움직이지 않게
    document.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest(NO)) return;
      if (!(e.clientY <= 44 || e.target.closest("#side .brandrow, .fxtop, #windrag"))) return;
      if (e.target.closest("#sideGrip, .resizer, .gutter, [data-resize], .wcresize, .split, .sash, [class*=grip], [id*=Grip]")) return;
      const sc = e.target.closest("#main, #side, #wchat, .card");
      // 스크롤 막대를 잡은 경우는 빼기
      if (sc && e.offsetX > sc.clientWidth - 2) return;
      start = { x: e.screenX, y: e.screenY };
    }, true);
    document.addEventListener("pointermove", (e) => {
      if (!start || dragging) return;
      if (Math.abs(e.screenX - start.x) + Math.abs(e.screenY - start.y) > 5) { dragging = true; document.body.classList.add("windragging"); win("dragStart"); }
    }, true);
    const end = () => { if (dragging) { win("dragEnd"); document.body.classList.remove("windragging"); } start = null; dragging = false; };
    document.addEventListener("pointerup", end, true);
    window.addEventListener("blur", end);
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

// 글자 크기(화면 배율) — 설정 → 화면, 또는 Ctrl + / Ctrl − / Ctrl 0
// 글자만 키우면 줄바꿈·배치가 무너지므로 창 전체를 같은 비율로 키운다 (Electron 화면 배율)
(function () {
  const STEPS = [0.85, 0.9, 1, 1.1, 1.2, 1.3, 1.45];
  const get = () => { try { const v = Number(localStorage.getItem("hfZoom")); return v >= 0.8 && v <= 1.5 ? v : 1; } catch { return 1; } };
  const apply = (v, say) => {
    try { localStorage.setItem("hfZoom", String(v)); } catch {}
    if (window.call) call("ui:zoom", { f: v }).catch(() => {});
    if (say && window.toast) toast("글자 크기 " + Math.round(v * 100) + "%");
    const t = document.getElementById("zoomV"); if (t) t.textContent = Math.round(v * 100) + "%";
    document.querySelectorAll("[data-zoom]").forEach((b) => b.classList.toggle("on", Number(b.dataset.zoom) === v));
  };
  window.hfZoomStep = (d) => (d === 0 ? apply(1, true) : step(d));
  const step = (d) => { const v = get(); let i = STEPS.findIndex((x) => Math.abs(x - v) < 0.001); if (i < 0) i = STEPS.indexOf(1); apply(STEPS[Math.max(0, Math.min(STEPS.length - 1, i + d))], true); };
  window.addEventListener("load", () => {
    const v = get(); if (v !== 1) setTimeout(() => apply(v), 300);
    if (window.ACT) ACT.uiZoom = (d) => apply(Number(d.zoom) || 1, true);
  });
  window.zoomSettingsHtml = function () {
    const v = get(), L = [[0.9, "작게"], [1, "기본"], [1.1, "조금 크게"], [1.2, "크게"], [1.3, "더 크게"]];
    return '<h2>글자 크기</h2><div class="card zoomset"><div class="row">' + L.map(([z, l]) => '<button class="btn small' + (Math.abs(z - v) < 0.001 ? " on" : "") + '" data-act="uiZoom" data-zoom="' + z + '">' + l + "</button>").join("") +
      '<span id="zoomV" class="muted">' + Math.round(v * 100) + '%</span></div><p class="muted">글자 · 아이콘 · 여백이 같은 비율로 함께 커져서 정렬이 흐트러지지 않아요. 단축키: Ctrl + = 크게 · Ctrl + − 작게 · Ctrl + 0 기본.</p></div>';
  };
  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.key === "=" || e.key === "+" || e.code === "NumpadAdd") { e.preventDefault(); step(1); }
    else if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract") { e.preventDefault(); step(-1); }
    else if (e.key === "0" || e.code === "Numpad0") { e.preventDefault(); apply(1, true); }
  });
})();

// 맥 메뉴(⌘Z · ⌘⇧Z)에서 부르는 되돌리기: 글 입력 중이면 false(기본 실행 취소), 아니면 화면의 되돌리기 단축키로 전달.
// 같은 키가 화면에도 직접 들어온 경우(300ms 안) 두 번 되돌리지 않는다.
(function () {
  let lastKey = 0;
  window.addEventListener("keydown", (e) => { if (e.isTrusted && (e.metaKey || e.ctrlKey) && /^[zycv]$/i.test(e.key)) lastKey = Date.now(); }, true);
  window.hfUndo = (redo) => {
    const a = document.activeElement;
    if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return false;
    if (Date.now() - lastKey < 300) return true;
    const ev = new KeyboardEvent("keydown", { key: redo ? "z" : "z", code: "KeyZ", metaKey: true, shiftKey: !!redo, bubbles: true, cancelable: true });
    (a && a !== document.body ? a : document).dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  // ⌘C · ⌘V: 글 입력·글 선택 중이면 기본 복사·붙여넣기, 3D 모델링처럼 화면이 자체 복사를 쓰면 그쪽으로
  window.hfClip = (k) => {
    const a = document.activeElement;
    if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return false;
    if (String(window.getSelection ? window.getSelection() : "")) return false;
    if (typeof S === "undefined" || !(S.view === "project" && (S.tab === "cad" || S.tab === "stage3d"))) return false;
    if (Date.now() - lastKey < 300) return true;
    const ev = new KeyboardEvent("keydown", { key: k, code: "Key" + k.toUpperCase(), metaKey: true, bubbles: true, cancelable: true });
    (a && a !== document.body ? a : document).dispatchEvent(ev);
    return true;
  };
})();
