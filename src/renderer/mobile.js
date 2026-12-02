// 휴대폰: 위쪽 바(메뉴 버튼·지금 화면 이름) + 왼쪽 메뉴를 서랍처럼 연다. 메뉴를 고르면 저절로 닫힌다.
(function () {
  const bar = document.createElement("div"); bar.id = "mbar";
  bar.innerHTML = '<button class="mb" id="mbMenu" aria-label="메뉴"><svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><div class="mt" id="mbTitle"><span class="mbrand">HYPER<span>FLOW</span></span></div>';
  const back = document.createElement("div"); back.id = "mback";
  document.body.prepend(bar); document.body.appendChild(back);
  const close = () => document.body.classList.remove("mnav");
  bar.querySelector("#mbMenu").onclick = () => document.body.classList.toggle("mnav");
  back.onclick = close;
  document.getElementById("side").addEventListener("click", (e) => { if (e.target.closest("[data-nav],[data-act='tab'],[data-act='back'],[data-act='open'],.navi,.hsub button")) setTimeout(close, 0); });
  // 지금 보고 있는 화면 이름
  const title = () => {
    const t = document.getElementById("mbTitle"); if (!t) return;
    const h = document.querySelector("#main h1");
    const proj = window.S && S.view === "project" && S.cur ? S.cur.project.name : "";
    t.innerHTML = h ? '<span>' + (h.textContent || "").replace(/[<>&]/g, "") + "</span>" + (proj ? ' <span class="mproj">· ' + proj.replace(/[<>&]/g, "") + "</span>" : "") : '<span class="mbrand">HYPER<span>FLOW</span></span>';
  };
  new MutationObserver(title).observe(document.getElementById("main"), { childList: true });
})();

// ---------- 홈 화면 앱 + 알림 (팀 서버 /pc/ 로 들어왔을 때만) ----------
(function () {
  if (!location.pathname.startsWith("/pc/")) return;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  let reg = null;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/pc/sw.js", { scope: "/pc/" }).then((r) => { reg = r; paint(); }).catch(() => {});
  const bar = document.getElementById("mbar");
  const bell = document.createElement("button"); bell.className = "mb"; bell.id = "mbBell"; bell.setAttribute("aria-label", "알림");
  bell.innerHTML = '<svg class="ico" viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg><i class="mbdot"></i>';
  bar.appendChild(bell);
  async function subscribed() { try { const r = reg || (await navigator.serviceWorker.getRegistration("/pc/")); return !!(r && (await r.pushManager.getSubscription())); } catch { return false; } }
  async function paint() { const on = canPush && Notification.permission === "granted" && (await subscribed()); bell.classList.toggle("on", on); }
  const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
  function guide(html) {
    const m = dialogBox('<h2>🔔 알림 받기</h2>' + html + '<div class="row end"><button class="btn primary" id="pgOk">확인</button></div>');
    m.querySelector("#pgOk").onclick = closeDialog;
  }
  bell.onclick = async () => {
    if (isIOS && !standalone) return guide('<p class="sub">아이폰은 <b>홈 화면에 추가한 앱</b>에서만 알림을 받을 수 있어요.</p><ol class="pgl"><li>사파리 아래쪽 <b>공유</b> 버튼(□↑)을 눌러요</li><li><b>홈 화면에 추가</b>를 눌러요</li><li>홈 화면의 <b>하이퍼 플로우</b> 아이콘으로 열고, 다시 🔔을 눌러요</li></ol>');
    if (!canPush) return guide('<p class="sub">이 브라우저는 알림을 지원하지 않아요. 크롬(안드로이드)이나 홈 화면에 추가한 사파리(아이폰)에서 열어 주세요.</p>');
    let k; try { k = await (await fetch("/pc/push-key")).json(); } catch { return toast("PC에 연결하지 못했어요.", true); }
    if (!k.key) return toast("이 PC의 하이퍼 플로우가 알림을 보낼 준비가 안 됐어요.", true);
    if (!k.https && location.hostname !== "localhost") return guide('<p class="sub">알림은 <b>https 외부 주소</b>로 들어왔을 때만 켤 수 있어요. (휴대폰 보안 규칙)</p><p class="sub">PC 앱 설정 → 이 PC를 팀 서버로 쓰기 → <b>외부 연결 방법</b>을 켠 뒤, <code>https://…/pc/</code> 주소로 들어와 주세요.</p>');
    if (await subscribed() && Notification.permission === "granted") {
      await fetch("/pc/push-test", { method: "POST" }).catch(() => {});
      return toast("시험 알림을 보냈어요. 화면을 끄거나 다른 앱을 열면 알림이 와요.");
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return toast("알림이 허용되지 않았어요. 휴대폰 설정에서 허용해 주세요.", true);
    try {
      const r = reg || (await navigator.serviceWorker.ready);
      const sub = (await r.pushManager.getSubscription()) || (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k.key) }));
      const res = await fetch("/pc/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sub }) });
      if (!res.ok) throw new Error("저장 실패");
      toast("알림을 켰어요! 그리기가 끝나거나 승인이 필요하면 알려 드려요.");
    } catch (e) { toast("알림을 켜지 못했어요: " + (e.message || e), true); }
    paint();
  };
  paint();
  // 처음 한 번: 홈 화면에 추가 안내
  try {
    if (!standalone && !localStorage.getItem("hfA2hs") && matchMedia("(max-width: 860px)").matches) {
      localStorage.setItem("hfA2hs", "1");
      setTimeout(() => toast(isIOS ? "공유 → '홈 화면에 추가'를 하면 앱처럼 쓰고 알림도 받을 수 있어요." : "메뉴(⋮) → '홈 화면에 추가'를 하면 앱처럼 쓸 수 있어요. 위쪽 🔔로 알림을 켜세요."), 1500);
    }
  } catch {}
})();
