/* 메이트 캡슐 — 내 캐릭터가 머리를 내민 한 줄 캡슐 (유튜브 뮤직 미니 플레이어처럼)
   하이퍼 플로우: 플로우 데스크 접힘 자리에 [작업 + 팀] 캡슐 → 누르면 미니 창(작업·팀) → ⤢ 로 크게
   하이퍼 메이트: 창을 닫으면 화면 구석의 위젯 창에 [팀] 캡슐 → 누르면 미니 창(메이트 대화) → ⤢ 로 메신저 창 */
/* global TM, esc, avatarSvg, hfMate, josa */
(function () {
  const E = (t) => (window.esc ? esc(t) : String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]));
  // 팀 한 줄: 접속 수 · 새 메시지 수
  window.hfTeamLine = () => {
    try {
      if (!(window.TM && TM.state === "on" && TM.me)) return { text: "팀에 연결하면 팀 소식도 여기 보여요", unread: 0, on: 0 };
      const on = (TM.users || []).filter((u) => u.id === TM.me.id || (TM.presence[u.id] || {}).online).length;
      const un = Object.values(TM.unread || {}).reduce((a, b) => a + b, 0);
      return { text: "팀 " + on + "명 접속" + (un ? " · 새 메시지 " + un : ""), unread: un, on };
    } catch { return { text: "", unread: 0, on: 0 }; }
  };
  // 최근 팀 메시지 (내가 보낸 것 빼고) — 미니 창에 몇 줄
  window.hfTeamRecent = (n) => {
    try {
      if (!(window.TM && TM.chats && TM.me)) return [];
      const name = (id) => ((TM.users || []).find((u) => u.id === id) || {}).name || "";
      const av = (id) => ((TM.users || []).find((u) => u.id === id) || {}).avatar || "worker-y";
      const all = [];
      for (const [k, arr] of Object.entries(TM.chats)) for (const m of arr || []) if (m.from !== TM.me.id && m.text) all.push({ k, from: m.from, who: (k === "all" ? "[전체] " : "") + name(m.from), av: av(m.from), text: m.text, ts: m.ts || 0 });
      return all.sort((a, b) => b.ts - a.ts).slice(0, n || 4);
    } catch { return []; }
  };
  // 캡슐 그리기: o = { k(상태), mood, l1, l2, pct, badge, sign, big(⤢ 제목) }
  window.hfCapsule = (o) => {
    const mt = hfMate();
    const face = avatarSvg(mt.char, o.mood || "idle");
    return '<div class="hcap s-' + (o.k || "idle") + '">' +
      (o.sign ? '<button class="hcap-sign" data-act="capToggle">' + E(o.sign) + "</button>" : "") +
      '<div class="hcap-pill"><button class="hcap-body" data-act="capToggle" title="눌러서 펼치기">' +
      '<b>' + E(o.l1 || mt.name) + "</b>" + (o.pct != null ? '<i class="hcap-bar"><i style="width:' + Math.max(4, Math.min(100, o.pct)) + '%"></i></i>' : "") +
      "<span>" + E(o.l2 || "") + "</span></button>" +
      (o.badge ? '<em class="hcap-badge">' + o.badge + "</em>" : "") +
      '<button class="hcap-big" data-act="capBig" title="' + E(o.big || "크게 열기") + '" aria-label="크게 열기"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button></div>' +
      '<button class="hcap-ch an-' + (o.k || "idle") + '" data-act="capToggle" title="' + E(mt.name) + '" aria-label="' + E(mt.name) + '">' + face + "</button></div>";
  };
  // 미니 창 틀: tabs = [[key,label,badge]], body = html
  window.hfCapPanel = (o) => {
    const mt = hfMate();
    return '<div class="hcap-panel">' +
      '<div class="hcp-head"><button class="hcp-face" data-act="capPick" title="캐릭터 · 이름 바꾸기">' + avatarSvg(mt.char, "happy") + "</button>" +
      (o.tabs && o.tabs.length > 1 ? '<div class="hcp-tabs">' + o.tabs.map(([k, l, b]) => '<button class="hcp-tab' + (o.tab === k ? " on" : "") + '" data-act="capTab" data-t="' + k + '">' + E(l) + (b ? "<em>" + b + "</em>" : "") + "</button>").join("") + "</div>" : '<b class="hcp-name">' + E(mt.name) + "</b>") +
      '<span class="hcp-sp"></span><button class="hcp-ic" data-act="capBig" title="' + E(o.big || "크게 열기") + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button>' +
      '<button class="hcp-ic" data-act="capToggle" title="접기"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg></button></div>' +
      '<div class="hcp-body">' + o.body + "</div></div>";
  };
  window.hfTeamListHtml = (n) => {
    const r = hfTeamRecent(n || 4);
    if (!r.length) return '<div class="hcp-empty">' + E(hfTeamLine().text || "새 팀 소식이 없어요") + "</div>";
    return r.map((m) => '<button class="hcp-msg" data-act="capTeam" data-k="' + E(m.k) + '"><span class="hcp-mav">' + avatarSvg(m.av, "idle") + "</span><span><b>" + E(m.who) + "</b>" + E(String(m.text).replace(/\s+/g, " ").slice(0, 70)) + "</span></button>").join("");
  };
})();
