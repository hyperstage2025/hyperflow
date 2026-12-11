/* 하이퍼 메이트 챗봇 — 내가 고른 캐릭터에게 말하면 예약 지시 · 공지 · 일정 · 물품 요청 · 선물(파일)을 대신 처리
   따로 탭을 두지 않고 이 대화 하나로 한다. 실제 실행은 여기(팀 서버로 보내기)서 하고, 한 일은 대화에 남긴다 */
(function () {
  if (window.HF_APP !== "factory") return;
  const KEY = "hmBot1";
  const BOT = (window.MB = { msgs: [], busy: false });
  try { BOT.msgs = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(BOT.msgs.slice(-80))); } catch {} };
  const B = () => (window.TM && TM.board) || { events: [], wish: [], notes: [] };
  const users = () => (window.TM && TM.users) || [];
  const me = () => (window.TM && TM.me) || null;
  const uname = (id) => id === "all" ? "모두" : ((users().find((u) => u.id === id) || {}).name || id);
  const send = (o) => call("team:send", o);
  const fmt = (t) => new Date(t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const myAv = (mood) => typeof avatarSvg === "function" ? avatarSvg(hfMate().char, mood || "happy") : hfLogo(30, "factory");
  const NM = () => hfMate().name;
  window.mateBotName = () => NM();
  window.mateBotPin = (on) => '<div class="fx2-pin' + (on ? " act" : "") + '" data-act="fxRoom" data-r="bot"><span class="fx2-pav mbav">' + myAv() + '</span><div class="tr-t"><b>' + esc(NM()) + ' <em>내 메이트</em></b><span>예약 지시 · 공지 · 일정 · 물품 · 선물을 말로 맡겨요</span></div></div>';
  const EX = ["내일 아침 9시에 지현에게 '전남 오프닝 콘티 확인' 전달해 줘", "전체 공지: 금요일 6시 회식이에요", "다음 주 수요일 영빈관 리허설 일정 넣어 줘", "A4 용지 2박스 요청", "상록에게 선물 보내기"];
  const actLine = (a) => ({
    note: () => "⏰ 예약 지시 · " + (a.to === "all" ? "모두" : [].concat(a.to || []).map(uname).join(", ")) + " · " + (a.sendAt ? fmt(Date.parse(a.sendAt)) : "") + "\n" + a.text,
    notice: () => "📢 전체 공지 · " + a.text,
    msg: () => "💬 " + uname(a.to) + "에게 · " + a.text,
    event: () => "📅 일정 · " + a.date + (a.end ? " ~ " + a.end : "") + " · " + a.title,
    wish: () => "🛒 물품 요청 · " + a.text + (a.qty ? " ×" + a.qty : ""),
    wishDone: () => "✅ 물품 처리 완료 · " + a.text,
    gift: () => "🎁 " + uname(a.to) + "에게 선물 상자 — 보낼 파일을 골라 주세요",
  }[a.type] || (() => ""))();
  async function run(a) {
    if (a.type === "note") { const at = Date.parse(a.sendAt) || Date.now() + 60000; await send({ t: "board:set", kind: "notes", item: { to: a.to === "all" ? "all" : [].concat(a.to || []), text: a.text, sendAt: Math.max(at, Date.now() + 5000) } }); }
    else if (a.type === "notice") await send({ t: "msg", to: "all", text: "📢 [공지] " + a.text });
    else if (a.type === "msg") await send({ t: "msg", to: a.to, text: a.text });
    else if (a.type === "event") await send({ t: "board:set", kind: "events", item: { title: a.title, date: a.date, end: a.end || "", kind: "etc", memo: a.memo || "" } });
    else if (a.type === "wish") await send({ t: "board:set", kind: "wish", item: { text: a.text, cat: a.cat || "기타", qty: a.qty || "" } });
    else if (a.type === "wishDone") { const w = (B().wish || []).find((x) => !x.done && x.text && (x.text.includes(a.text) || a.text.includes(x.text))); if (w) await send({ t: "board:set", kind: "wish", item: Object.assign({}, w, { done: true }) }); else throw new Error("목록에서 찾지 못했어요"); }
    else if (a.type === "gift") { if (window.dropDialog) { if (window.DR) DR.pick = []; dropDialog(a.to); setTimeout(() => { const n = document.getElementById("dropNote"); if (n && a.note) n.value = a.note; }, 50); } }
  }
  function paint() {
    if (window.HF_WIDGET && window.renderWidget) return renderWidget();
    const box = document.getElementById("fxBot"); if (!box) return;
    const list = BOT.msgs.map((m) => m.role === "user" ? '<div class="mbm u"><p>' + esc(m.text) + "</p></div>" :
      '<div class="mbm b"><span class="mbav sm">' + myAv("happy") + "</span><div><p>" + esc(m.text) + "</p>" + (m.done || []).map((d) => '<div class="mbdone' + (d.err ? " err" : "") + '">' + esc(d.line) + (d.err ? "<em>" + esc(d.err) + "</em>" : "") + "</div>").join("") + "</div></div>").join("");
    box.innerHTML = '<div class="mbhead"><span class="mbav">' + myAv() + '</span><div><b>' + esc(NM()) + '<button class="mbrename" data-act="mbPick" title="캐릭터·이름 바꾸기">바꾸기</button></b><span>예약 지시 · 공지 · 일정 · 물품 · 선물을 말로 맡기면 대신 해요</span></div></div>' +
      '<div class="mbmsgs" id="mbMsgs">' + (list || '<div class="mbempty"><p>이렇게 말해 보세요</p>' + EX.map((e) => '<button class="mbex" data-act="mbEx" data-t="' + esc(e) + '">' + esc(e) + "</button>").join("") + "</div>") +
      (BOT.busy ? '<div class="mbm b"><span class="mbav sm">' + myAv("idle") + '</span><div><p class="mbtyping"><i></i><i></i><i></i></p></div></div>' : "") + "</div>" +
      '<div class="mbin"><textarea id="mbText" rows="1" placeholder="' + esc(NM()) + '에게 말하기 — 예) 내일 9시에 모두에게 회의 알림"></textarea><button class="btn primary" data-act="mbSend">보내기</button></div>';
    const t = document.getElementById("mbText");
    if (t) t.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ACT.mbSend(); } };
    const ml = document.getElementById("mbMsgs"); if (ml) ml.scrollTop = ml.scrollHeight;
  }
  window.mateBotPaint = paint;
  Object.assign(ACT, {
    mbPick() { if (window.hfPickChar) hfPickChar(); },
    mbEx(d) { const t = document.getElementById("mbText"); if (t) { t.value = d.t; t.focus(); } },
    async mbSend() {
      const t = document.getElementById("mbText"); const text = ((t && t.value) || "").trim(); if (!text || BOT.busy) return;
      if (!(window.TM && TM.state === "on" && TM.me)) return toast("팀에 들어가야 " + josa(NM(), "가", "이") + " 일할 수 있어요.", true);
      BOT.msgs.push({ role: "user", text, at: Date.now() }); BOT.busy = true; save(); paint();
      const b = B(), now = Date.now();
      const team = { users: users().map((u) => ({ id: u.id, name: u.name, me: me() && u.id === me().id })),
        notes: (b.notes || []).filter((n) => !n.sent).map((n) => ({ to: n.to === "all" ? "모두" : [].concat(n.to || []).map(uname).join(","), text: n.text, sendAt: fmt(n.sendAt) })),
        wish: (b.wish || []).slice(-30), events: (b.events || []).filter((e) => Date.parse(e.date) >= now - 86400000).slice(0, 20) };
      let r;
      try { r = await call("mate:bot", { text, team, history: BOT.msgs.slice(-9, -1) }); }
      catch (e) { r = { reply: "지금은 답하지 못했어요: " + (e.message || e), actions: [] }; }
      const done = [];
      for (const a of r.actions || []) { const line = actLine(a); try { await run(a); done.push({ line }); } catch (e) { done.push({ line, err: e.message || String(e) }); } }
      BOT.msgs.push({ role: "bot", text: r.reply || (done.length ? "처리했어요." : "음… 다시 말해 줄래요?"), done, at: Date.now() });
      BOT.busy = false; save(); paint();
    },
  });
})();
