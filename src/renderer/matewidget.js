/* 하이퍼 메이트 위젯 창 — 메신저 창을 닫으면 화면 구석에 남는 캡슐
   캡슐(팀 소식) → 누르면 미니 창(새 메시지 + 메이트에게 말하기) → ⤢ 로 메신저 창 다시 열기
   끌어서 옮길 수 있고, 위치는 기억한다. */
/* global TM, MB, esc, call, ACT, hfMate, hfCapsule, hfCapPanel, hfTeamLine, hfTeamListHtml, avatarSvg, josa */
(function () {
  if (!window.HF_WIDGET) return;
  const W = (window.HFW = { open: false });
  let host = document.getElementById("hfw");
  if (!host) { host = document.createElement("div"); host.id = "hfw"; document.body.appendChild(host); }
  const win = (cmd) => call("app:win", { cmd }).catch(() => {});
  function botBody() {
    const msgs = ((window.MB && MB.msgs) || []).slice(-4);
    const face = (m) => '<span class="hcp-mav">' + avatarSvg(hfMate().char, m || "happy") + "</span>";
    const lines = msgs.map((m) => m.role === "user" ? '<div class="hcw-u"><p>' + esc(m.text) + "</p></div>" :
      '<div class="hcp-say">' + face() + "<div><p>" + esc(m.text) + "</p>" + (m.done || []).map((d) => '<div class="mbdone' + (d.err ? " err" : "") + '">' + esc(d.line) + "</div>").join("") + "</div></div>").join("");
    return lines + (window.MB && MB.busy ? '<div class="hcp-say">' + face("work") + '<div><p class="mbtyping"><i></i><i></i><i></i></p></div></div>' : "");
  }
  window.renderWidget = () => {
    const tl = hfTeamLine(), mt = hfMate();
    const keep = document.getElementById("mbText"), kv = keep ? keep.value : "", kf = keep && document.activeElement === keep;
    let html = "";
    if (W.open) {
      const team = hfTeamListHtml(3);
      const bot = botBody();
      html += hfCapPanel({ body: '<div class="hcp-scroll"><div class="hcw-sec">새 소식</div>' + team + '<div class="hcw-sec">' + esc(mt.name) + '에게 맡기기</div>' +
        (bot || '<div class="hcp-empty">예약 지시 · 공지 · 일정 · 물품 · 선물을 말로 맡겨 보세요.<br>예) 내일 9시에 모두에게 회의 알림</div>') + "</div>" +
        '<div class="hcp-in"><textarea id="mbText" rows="1" placeholder="' + esc(mt.name) + '에게 말하기…"></textarea><button class="hcp-send" data-act="mbSend" aria-label="보내기"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></div>', big: "메신저 창 열기" });
    }
    const busy = window.MB && MB.busy;
    html += hfCapsule({ k: busy ? "work" : tl.unread ? "alert" : "idle", mood: busy ? "work" : tl.unread ? "happy" : "idle", l1: mt.name, l2: tl.text, badge: tl.unread || "", big: "메신저 창 열기" });
    host.className = W.open ? "open" : "";
    host.innerHTML = html;
    const t = document.getElementById("mbText");
    if (t) { t.value = kv; if (kf || W.focus) { t.focus(); W.focus = false; } t.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ACT.mbSend(); } if (e.key === "Escape") ACT.capToggle(); }; }
    const sc = host.querySelector(".hcp-scroll"); if (sc) sc.scrollTop = sc.scrollHeight;
  };
  Object.assign(ACT, {
    async capToggle() { if (W.dragged) return; W.open = !W.open; W.focus = W.open; await win(W.open ? "wgMini" : "wgCap"); renderWidget(); },
    capTab() {},
    capPick() { W.open = false; renderWidget(); win("wgOpen"); },
    capBig() { W.open = false; renderWidget(); win("wgOpen"); },
    capTeam() { W.open = false; renderWidget(); win("wgOpen"); },
  });
  // 끌어서 옮기기: 4px 넘게 움직이면 끌기, 아니면 클릭
  host.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.target.closest("textarea, input, .hcp-in, .hcp-scroll, .hcap-big, .hcp-ic")) return;
    const x0 = e.screenX, y0 = e.screenY; let drag = false; W.dragged = false;
    const mv = (ev) => { if (!drag && Math.hypot(ev.screenX - x0, ev.screenY - y0) > 4) { drag = true; W.dragged = true; win("wgDragStart"); } };
    const up = () => { window.removeEventListener("mousemove", mv, true); window.removeEventListener("mouseup", up, true); if (drag) { win("wgDragEnd"); setTimeout(() => (W.dragged = false), 60); } };
    window.addEventListener("mousemove", mv, true); window.addEventListener("mouseup", up, true);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && W.open) ACT.capToggle(); });
  setTimeout(renderWidget, 50);
})();
