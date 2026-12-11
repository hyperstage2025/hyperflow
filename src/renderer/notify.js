// ---------- 알림: 내가 고른 캐릭터가 튀어나와 '어느 프로젝트의 무엇을, 어디서 확인하면 되는지' 알려 준다 ----------
// 카드의 [바로 가기]를 누르면 그 프로젝트의 해당 화면으로 간다. 컴퓨터 알림(앱이 뒤에 있을 때)을 눌러도 같은 곳으로.
(function () {
  const box = document.createElement("div"); box.id = "hfNoti"; document.body.appendChild(box);
  const esc2 = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const myChar = () => { try { return hfMate().char; } catch { return "sora"; } };
  const face = (mood) => { try { return window.avatarSvg ? avatarSvg(myChar(), mood) : window.charSvg ? charSvg(myChar(), mood) : ""; } catch { return ""; } };
  const shown = new Set();
  window.hfNotifyGo = async (n) => {
    try {
      if (!n || !n.project) return;
      if (!S.cur || S.cur.id !== n.project || S.view !== "project") await openProject(n.project);
      if (n.tab) { S.tab = n.tab; render(); }
      if (n.tab === "home" && window.CH) { CH.open = true; CH.tab = "work"; render(); }
      if (n.nid) { const c = box.querySelector('[data-nid="' + n.nid + '"]'); if (c) close(c); }
    } catch (e) { if (window.toast) toast("그 프로젝트를 열지 못했어요: " + (e.message || e), true); }
  };
  function close(c) { c.classList.add("out"); setTimeout(() => c.remove(), 260); }
  function show(n) {
    if (!n || shown.has(n.nid)) return; shown.add(n.nid);
    // 같은 프로젝트의 같은 알림이 또 오면 쌓지 않고 바꿔 끼운다
    const key = (n.project || "") + "|" + (n.title || "");
    box.querySelectorAll(".hfn").forEach((x) => { if (x.dataset.key === key) x.remove(); });
    const c = document.createElement("div"); c.dataset.key = key;
    c.className = "hfn " + (n.mood || "idle"); c.dataset.nid = n.nid;
    const m = /^\[([^\]]+)\]\s*(.*)$/.exec(n.title || ""), pj = m ? m[1] : "", what = m ? m[2] : n.title || "";
    c.innerHTML = '<div class="hfn-ch">' + face(n.mood === "alert" ? "alert" : n.mood === "happy" ? "happy" : "work") + "</div>" +
      '<div class="hfn-b">' + (pj ? '<span class="hfn-pj">' + esc2(pj) + "</span>" : "") + "<b>" + esc2(what) + "</b><p>" + esc2(n.body || "") + "</p>" +
      '<div class="hfn-row">' + (n.project && n.fix === "flowwin" ? '<button class="btn small primary" data-fx="new">Flow 새로 만들고 이어서</button><button class="btn small" data-fx="open">Flow 창에서 고르기</button>' : n.project ? '<button class="btn small primary" data-go>바로 가기</button>' : "") + '<button class="btn small ghost" data-x>닫기</button><span class="sp"></span><button class="linkbtn hfn-cc" data-cc title="알림에 나오는 내 캐릭터 바꾸기">캐릭터 바꾸기</button></div></div>';
    c.querySelector("[data-x]").onclick = () => close(c);
    c.querySelector("[data-cc]").onclick = () => window.hfPickChar();
    const go = c.querySelector("[data-go]"); if (go) go.onclick = () => window.hfNotifyGo(n);
    // Flow 생성 창이 없어 멈춤: 그 프로젝트를 열고 곧바로 해결 창을 띄워 이어서 하게 한다
    c.querySelectorAll("[data-fx]").forEach((b) => (b.onclick = async () => {
      await window.hfNotifyGo(Object.assign({}, n, { tab: "queue" }));
      if (window.openFlowWinDialog) openFlowWinDialog(b.dataset.fx);
    }));
    // 본문 칸 왼쪽 아래에 맞춘다 (왼쪽 메뉴를 가리지 않게)
    try { const mn = document.getElementById("main"); if (mn && !document.body.classList.contains("phone")) { const r = mn.getBoundingClientRect(); box.style.left = Math.round(r.left + 20) + "px"; box.style.width = Math.max(340, Math.min(460, r.width - 40)) + "px"; } } catch {}
    box.prepend(c);
    while (box.children.length > 3) box.lastElementChild.remove();
    // 문제·확인이 필요한 알림은 사용자가 닫을 때까지 남겨 두고, 끝났다는 소식은 조금 뒤에 스스로 들어간다
    let t = null; const arm = () => { clearTimeout(t); if (n.mood !== "alert") t = setTimeout(() => close(c), 14000); };
    c.onmouseenter = () => clearTimeout(t); c.onmouseleave = arm; arm();
  }
  window.onNotifyEvent = (d) => show(d && d.n);
  // 내 캐릭터 고르기 (팀에 들어가 있으면 팀 프로필의 캐릭터가 먼저)
  window.hfPickChar = () => {
    const list = (typeof AVATAR_LIST !== "undefined" ? AVATAR_LIST : [{ id: "sora", name: "강아지" }]);
    const mt = hfMate(); let cur = mt.char;
    const m = dialogBox('<h3>내 메이트 고르기</h3><p class="sub">캐릭터를 고르고 이름을 붙여 주세요. 알림·메이트 캡슐·챗봇에서 이 캐릭터가 이 이름으로 대답해요.</p>' +
      '<div class="hfcc-top"><div class="hfcc-me" id="hfccMe">' + avatarSvg(cur, "happy") + '</div><label class="hfcc-name"><span>이름</span><input id="hfccName" maxlength="12" placeholder="예) 콩이, 루미, 비서" value="' + esc2(mt.name === "메이트" ? "" : mt.name) + '"></label></div>' +
      '<div class="hfcc">' + list.map((a) => '<button class="hfcc-i' + (a.id === cur ? " on" : "") + '" data-id="' + a.id + '">' + avatarSvg(a.id, "idle") + "<span>" + esc2(a.name) + "</span></button>").join("") + '</div><div class="row end"><button class="btn" id="hfccNo">닫기</button><button class="btn primary" id="hfccOk">이걸로 할게요</button></div>', "hfcc-dlg");
    m.querySelectorAll(".hfcc-i").forEach((b) => (b.onclick = () => { cur = b.dataset.id; m.querySelectorAll(".hfcc-i").forEach((x) => x.classList.toggle("on", x === b)); m.querySelector("#hfccMe").innerHTML = avatarSvg(cur, "happy"); }));
    m.querySelector("#hfccNo").onclick = closeDialog;
    m.querySelector("#hfccOk").onclick = () => {
      const r = hfSetMate({ char: cur, name: m.querySelector("#hfccName").value });
      closeDialog(); if (window.render) render(); if (window.hfCapsRefresh) hfCapsRefresh();
      show({ nid: "t" + Date.now(), title: "안녕하세요, " + josa(r.name, "예요", "이에요") + "!", body: "앞으로 제가 작업 소식을 알려 드리고, 말로 맡긴 일을 대신 할게요.", mood: "happy" });
    };
  };
})();
