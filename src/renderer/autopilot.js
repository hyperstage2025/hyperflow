// 한 번에 맡기기 — 계획 확인 창 (장면 설명·프롬프트 + 진행 방식 + A컷 고르는 사람)
// 여기서 '승인하고 시작'을 눌러야만 이미지 생성이 시작된다. '한 번에 끝까지'면 영상까지 같은 승인으로 진행.
(function () {
  window.autoGate = async function (pid, orderId) {
    const orders = await call("ad:list", { id: pid });
    const o = orders.find((x) => x.id === orderId);
    if (!o) return toast("작업을 찾지 못했어요.", true);
    const g = await call("gen:read", { id: pid });
    let pj = {}; try { const d = await call("project:read", { id: pid }); pj = d.project || {}; } catch {}
    const items = g.items || [];
    const imgs = items.reduce((n, it) => n + (it.stage === "탐색" && (it.variants || []).some((v) => v.on) ? it.variants.filter((v) => v.on).length : 1), 0);
    const flow0 = (o.mode && o.mode.flow) || "step", pick0 = (o.mode && o.mode.pick) || "me";
    const fromText = (o.mode && o.mode.fromText) || {};
    const video = o.want && o.want.video, edit = o.want && o.want.edit;
    const per = pj.seconds && items.length ? Math.max(2, Math.min(8, Math.round(pj.seconds / items.length))) : 5;
    const seg = (name, val, opts) => '<div class="seg apseg" data-name="' + name + '">' + opts.map(([k, l]) => '<button type="button" data-v="' + k + '" class="' + (val === k ? "on" : "") + '">' + l + "</button>").join("") + "</div>";
    const m = dialogBox(
      "<h2>이 계획으로 만들까요?</h2>" +
      '<p class="sub">' + esc(pj.name || "") + " · 화면 비율 " + esc(pj.ratio || "16:9") + (pj.seconds ? " · " + pj.seconds + "초" : "") + "</p>" +
      '<div class="apsum"><div><b>이미지</b> ' + imgs + "장 · Flow · Nano Banana 2.1</div>" +
      (video ? "<div><b>영상</b> " + items.length + "개 · Flow · " + esc((S.settings && S.settings.videoModel) || "Veo 3.1 Lite") + (Number(S.settings && S.settings.videoCount) > 1 ? " · 장면당 " + S.settings.videoCount + "개" : "") + "</div>" : "") +
      (edit ? "<div><b>컷편집</b> 장면 순서대로 이어 붙인 mp4 + 프리미어 시퀀스 → 05_edit</div>" : "") + "</div>" +
      '<div class="apopts">' +
      (video ? '<label class="f"><span>진행 방식' + (fromText.flow ? " · 지시에서 읽음" : "") + "</span>" + seg("flow", flow0, [["oneshot", "한 번에 끝까지"], ["step", "단계마다 확인"]]) +
        '<em class="muted apnote" data-for="flow"></em></label>' : "") +
      '<label class="f"><span>A컷 고르기' + (fromText.pick ? " · 지시에서 읽음" : "") + "</span>" + seg("pick", pick0, [["ai", "AI가 고름"], ["me", "내가 고름"]]) + '<em class="muted apnote" data-for="pick"></em></label>' +
      (edit ? '<label class="f"><span>장면당 길이 (초)</span><input id="apSec" type="number" min="2" max="8" step="0.5" value="' + per + '"></label>' : "") +
      "</div>" +
      '<div class="muted">장면 ' + items.length + "개</div><ol class=\"aplist\">" + items.map((it) => "<li><b>" + esc(it.title || "제목 없음") + "</b>" + (it.desc ? "<span>" + esc(it.desc) + "</span>" : "") +
        (it.prompt ? '<details><summary>보내는 프롬프트</summary><pre>' + esc(it.prompt) + "</pre></details>" : "") + "</li>").join("") + "</ol>" +
      '<p class="note">장면을 고치고 싶으면 닫고 채팅에 말하거나 스토리보드에서 고친 뒤 다시 승인해 주세요. 고른 진행 방식은 다음 작업의 기본값으로 기억해요.</p>' +
      '<div class="row end"><button class="btn" id="apNo">닫기</button><button class="btn primary" id="apYes">' + ico("play") + "승인하고 시작</button></div>", "wide");
    const val = (n) => { const b = m.querySelector('.apseg[data-name="' + n + '"] button.on'); return b ? b.dataset.v : ""; };
    const notes = () => {
      const f = m.querySelector('[data-for="flow"]'), p = m.querySelector('[data-for="pick"]');
      if (f) f.textContent = val("flow") === "oneshot" ? "지금 한 번 승인으로 이미지 → A컷 → 영상" + (edit ? " → 컷편집" : "") + "까지 멈추지 않고 진행해요." : "이미지를 만든 뒤, 영상 만들기 전에 한 번 더 확인받아요.";
      if (p) p.textContent = val("pick") === "ai" ? "장면마다 AI가 가장 좋은 컷을 골라 Flow 하트 + 2K로 받고, 고른 이유를 보고해요." : "이미지가 나오면 멈추고 기다려요. 고르기 화면에서 하트를 눌러 주세요.";
    };
    m.querySelectorAll(".apseg").forEach((sg) => sg.querySelectorAll("button").forEach((b) => (b.onclick = () => { sg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); notes(); })));
    notes();
    return new Promise((resolve) => {
      $("#apNo", m).onclick = () => { closeDialog(); resolve(false); };
      $("#apYes", m).onclick = async () => {
        const sec = m.querySelector("#apSec");
        try {
          await call("ad:gate", { id: pid, orderId, action: "approve", flow: video ? val("flow") : "step", pick: val("pick"), seconds: sec ? Number(sec.value) : 0 });
          closeDialog(); toast("승인했어요. 이미지부터 만들기 시작해요."); resolve(true);
        } catch (e) { toast(e.message || String(e), true); }
      };
    });
  };
  // 처음 기획: 대략적인 시나리오를 보고 OK → 장면 만들기 / 별로면 다시 짜기 (고칠 점을 적거나 비워 두면 새 방향으로)
  window.scenarioGate = async function (pid, orderId) {
    const orders = await call("ad:list", { id: pid });
    const o = orders.find((x) => x.id === orderId);
    if (!o) { toast("작업을 찾지 못했어요.", true); return false; }
    const d = o.planDoc || {}, sc = d.scenes || [];
    const total = sc.reduce((n, x) => n + (Number(x.seconds) || 0), 0);
    // 읽기 쉬운 시나리오: 제목·한 줄 → 시간 막대 → 장면 카드(제목·한 줄·그림 요약) → 콘셉트·톤·확인할 것은 접어 두기
    const hexes = (t) => [...new Set((String(t || "").match(/#[0-9a-fA-F]{6}\b/g) || []).map((x) => x.toUpperCase()))];
    const pal = hexes((d.tone || "") + " " + (d.concept || "") + " " + sc.map((x) => x.visual || "").join(" ")).slice(0, 8);
    const first = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); const m1 = /^(.{10,}?[.。!?](?=\s|$))/.exec(t); t = m1 ? m1[1] : t; return t.length > n ? t.slice(0, n - 1) + "…" : t; };
    const sw = (arr) => arr.length ? '<span class="scn-sw">' + arr.map((h) => '<i data-hex="' + h + '" title="' + h + '"></i>').join("") + "</span>" : "";
    const qs = d.questions || [];
    const m = dialogBox(
      '<div class="scn2"><div class="scn-hd"><div><span class="scn-kick">시나리오 초안</span><h2>' + esc(d.title || "시나리오") + "</h2>" + (d.logline ? '<p class="scn-log">' + esc(d.logline) + "</p>" : "") + "</div>" +
      '<div class="scn-stats"><span><b>' + (total || "—") + "</b>초</span><span><b>" + sc.length + "</b>장면</span>" + (pal.length ? "<span>" + sw(pal) + "</span>" : "") + "</div></div>" +
      (sc.length ? '<div class="scn-tl">' + sc.map((x, i) => '<div data-w="' + Math.max(1, Number(x.seconds) || 1) + '"><b>' + (i + 1) + "</b><span>" + esc(first(x.title, 14)) + "</span></div>").join("") + "</div>" : "") +
      '<div class="scn-cards">' + sc.map((x, i) => '<div class="scn-c"><div class="scn-ch"><em>' + String(i + 1).padStart(2, "0") + "</em>" + (x.seconds ? "<small>" + esc(x.seconds) + "초</small>" : "") + sw(hexes(x.visual).slice(0, 4)) + "</div>" +
        "<b>" + esc(x.title || "장면") + "</b><p>" + esc(first(x.content, 90)) + "</p>" +
        (x.visual ? '<details><summary>그림 설명</summary><p>' + esc(x.visual) + "</p>" + (x.content && first(x.content, 90) !== x.content ? '<p class="muted">' + esc(x.content) + "</p>" : "") + "</details>" : "") + "</div>").join("") + "</div>" +
      (d.concept || d.tone ? '<details class="scn-more"><summary>콘셉트 · 톤 보기</summary>' + (d.concept ? "<div><b>콘셉트</b><p>" + esc(d.concept) + "</p></div>" : "") + (d.tone ? "<div><b>톤</b><p>" + esc(d.tone) + "</p></div>" : "") + "</details>" : "") +
      (qs.length ? '<div class="scn-q2"><b>확인할 것 ' + qs.length + "</b><ol>" + qs.map((q) => "<li>" + esc(q) + "</li>").join("") + "</ol></div>" : "") +
      '<label class="f scn-fix"><span>다시 짤 때 고칠 점 <small>(비워 두면 새 방향으로 다시)</small></span><textarea id="scnFix" rows="2" placeholder="예: 3번 장면은 바다로, 전체 톤은 더 밝게"></textarea></label></div>' +
      '<div class="row end"><button class="btn ghost" id="scnClose">닫기</button><button class="btn" id="scnRedo">' + ico("refresh") + '다시 짜기</button><button class="btn primary" id="scnOk">' + ico("check") + "이대로 장면 만들기</button></div>", "wide");
    m.querySelectorAll("[data-hex]").forEach((x) => { x.style.background = x.dataset.hex; });
    m.querySelectorAll(".scn-tl > div[data-w]").forEach((x) => { x.style.flex = x.dataset.w + " 1 0"; });
    return new Promise((resolve) => {
      $("#scnClose", m).onclick = () => { closeDialog(); resolve(false); };
      $("#scnRedo", m).onclick = async () => {
        try { await call("ad:revisePlan", { id: pid, orderId, text: $("#scnFix", m).value }); closeDialog(); toast("시나리오를 다시 짤게요."); resolve(true); } catch (e) { toast(e.message || String(e), true); }
      };
      $("#scnOk", m).onclick = async () => {
        try { await call("ad:gate", { id: pid, orderId, action: "approve" }); closeDialog(); toast("시나리오 확인 — 이대로 장면을 만들게요."); resolve(true); } catch (e) { toast(e.message || String(e), true); }
      };
    });
  };
  // 홈의 작업 카드에서 누른 '승인하고 생성'도 한 번에 맡기기 작업이면 이 창으로
  const _draw = ACT.adDraw, _skip = ACT.adSkip;
  // Nano Banana 3 편집 승인 창: AI가 고른 편집 방식·대상·프롬프트를 보여 주고 승인받는다
  window.editGate = async function (pid, o) {
    const AK = { extract: "투명 컷 추출 (알파 PNG)", object: "특정 물체만 고치기", text: "글자만 바꾸기", color: "색만 바꾸기 (HEX)", remove: "물체 지우기", edit: "그림 전체 말로 고치기" };
    const es = o.edits || [];
    const m = dialogBox("<h2>Nano Banana 3로 편집할까요?</h2>" +
      '<p class="sub">새로 그리지 않고 지금 이미지를 고쳐요. 결과는 새 이미지로 고르기 화면에 들어가고, 원본은 그대로예요. 새 이미지 ' + es.length + "장 · Google Flow · Nano Banana 3</p>" +
      '<ol class="aplist">' + es.map((e) => "<li><b>" + esc(e.title) + " — " + esc(AK[e.action] || e.action) + (e.object ? " · " + esc(e.object) : "") + "</b>" +
        (e.prompt ? "<span>보내는 말: " + esc(e.prompt) + "</span>" : "") + (e.hex ? '<span>색: <i class="hexsw" data-c="' + esc(e.hex) + '"></i>' + esc(e.hex) + "</span>" : "") + (e.why ? '<span class="muted">' + esc(e.why) + "</span>" : "") + "</li>").join("") + "</ol>" +
      '<div class="row end"><button class="btn ghost" id="egSkip">이번엔 안 함</button><button class="btn" id="egNo">닫기</button><button class="btn primary" id="egYes">' + ico("play") + "승인하고 편집</button></div>", "wide");
    m.querySelectorAll(".hexsw").forEach((x) => { if (/^#[0-9a-f]{6}$/i.test(x.dataset.c)) x.style.background = x.dataset.c; });
    return new Promise((resolve) => {
      $("#egNo", m).onclick = () => { closeDialog(); resolve(false); };
      $("#egSkip", m).onclick = async () => { try { await call("ad:editRun", { id: pid, orderId: o.id, skip: true }); } catch {} closeDialog(); resolve(true); };
      $("#egYes", m).onclick = async () => { try { await call("ad:editRun", { id: pid, orderId: o.id }); closeDialog(); toast("승인했어요. Flow에서 편집을 시작해요."); resolve(true); } catch (e) { toast(e.message || String(e), true); } };
    });
  };
  ACT.adDraw = async (d) => {
    const o = (window.HM && HM.orders || []).find((x) => x.id === d.order);
    if (o && o.gate === "edit") { await window.editGate(S.cur.id, o); HM.orders = await call("ad:list", { id: S.cur.id }); return render(); }
    if (o && o.auto) {
      if (o.gate === "plan") { await window.autoGate(S.cur.id, o.id); }
      else if (o.gate === "text") await window.scenarioGate(S.cur.id, o.id);
      else if (o.gate === "video") await call("ad:gate", { id: S.cur.id, orderId: o.id, action: "approve" });
      else if (o.gate === "pick") await call("ad:gate", { id: S.cur.id, orderId: o.id, action: "picked" });
      HM.orders = await call("ad:list", { id: S.cur.id }); return render();
    }
    return _draw(d);
  };
  ACT.adSkip = async (d) => {
    const o = (window.HM && HM.orders || []).find((x) => x.id === d.order);
    if (o && o.gate === "edit") { HM.orders = await call("ad:editRun", { id: S.cur.id, orderId: o.id, skip: true }); return render(); }
    if (o && o.auto) { HM.orders = await call("ad:gate", { id: S.cur.id, orderId: o.id, action: "cancel" }); return render(); }
    return _skip(d);
  };
})();
