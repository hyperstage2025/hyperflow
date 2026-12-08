/* 진행 소식 → 담당자의 hyperfactory 메신저: 단계 완료 · 확인 필요 · 멈춤은 자동으로, 다음 작업 지시는 버튼으로 */
/* global S, TM, ACT, call, toast, askText, render */
(function () {
  if (window.HF_APP === "factory") return;
  const seen = {}; // orderId -> status
  const proj = async (pid) => {
    if (S.cur && S.cur.id === pid) return S.cur.project;
    try { const d = await call("project:read", { id: pid }); return d.project || {}; } catch { return {}; }
  };
  const ready = () => window.TM && TM.state === "on" && TM.me;
  async function send(to, text) { try { await call("team:send", { t: "msg", to, text }); return true; } catch { return false; } }
  const last = (o) => { const r = (o.reports || []).slice(-1)[0]; return r ? String(r.text || "").replace(/\s+/g, " ").slice(0, 160) : ""; };
  async function onOrders(pid, orders) {
    for (const o of orders || []) {
      const prev = seen[o.id]; seen[o.id] = o.status;
      if (prev === undefined || prev === o.status) continue;
      if (!["승인 대기", "완료", "멈춤"].includes(o.status) || !ready()) continue;
      const p = await proj(pid);
      if (!p.owner || p.notifyOwner === false || p.owner === TM.me.id) continue;
      const head = "[hyperflow] " + (p.name || pid);
      const text = o.status === "승인 대기" ? head + " — 확인이 필요해요 ✋\n" + (last(o) || "그리기 전에 장면 설명과 프롬프트를 확인해 주세요.") + "\nhyperflow에서 승인하면 바로 만들기 시작해요."
        : o.status === "완료" ? head + " — 단계 완료 ✓\n" + (last(o) || String(o.text || "").slice(0, 120))
        : head + " — 작업이 멈췄어요\n" + (last(o) || "확인해 주세요.");
      send(p.owner, text);
    }
  }
  const _ad = window.onAdEvent;
  window.onAdEvent = (d) => {
    if (_ad) _ad(d);
    if (d && d.project) call("ad:list", { id: d.project }).then((os) => onOrders(d.project, os)).catch(() => {});
    // AD가 지시대로 장면·이미지·작업 설명을 바꿨으면 지금 화면을 바로 새로 그린다 (사용자가 하나하나 새로고침하지 않게)
    if (d && (d.refresh || d.open) && S.cur && S.cur.id === d.project) {
      Promise.all([call("project:read", { id: d.project }).catch(() => null), call("gen:read", { id: d.project }).catch(() => null)]).then(([pj, g]) => {
        if (pj && S.cur && S.cur.id === d.project) S.cur = pj;
        if (g) S.gen = g;
        if (d.open && ACT.tab) ACT.tab({ tab: d.open }); else render();
      });
    }
  };
  // 버튼: 지금 상황 + 다음 작업 지시를 담당자에게
  ACT.ownerSend = async () => {
    const p = S.cur && S.cur.project; if (!p) return;
    if (!ready()) return toast("팀 메신저에 들어가야 보낼 수 있어요. (설정 → 팀 메신저)", true);
    if (!p.owner) return ACT.ownerPick && ACT.ownerPick();
    const u = TM.users.find((x) => x.id === p.owner) || { name: "담당자" };
    const note = await askText(u.name + "님에게 보낼 다음 작업 지시 (비워 두면 진행 상황만 보내요)", "");
    if (note === null) return;
    let st = ""; try { const na = typeof nextAction === "function" && S.gen ? nextAction() : null; if (na) st = "지금 단계: " + na.t; } catch {}
    const g = (S.gen && S.gen.items) || [], a = g.filter((it) => (it.results || []).some((r) => r.aFile)).length;
    const text = "[hyperflow] " + p.name + " — 진행 상황 공유\n" + (st ? st + "\n" : "") + "장면 " + g.length + "개 · 채택 " + a + "개" + (note ? "\n\n다음 작업 지시: " + note : "");
    if (await send(p.owner, text)) toast(u.name + "님 메신저로 보냈어요.");
    else toast("보내지 못했어요. 팀 서버 연결을 확인해 주세요.", true);
  };
})();
