/* AI 장면 제안 — 지시대로 만든 안 + AI 디렉터가 스스로 판단한 제안 A · B. 고르면 프롬프트로 쓰거나 탐색 방향에 추가 (생성은 늘 승인 후) */
/* global S, ACT, esc, call, toast, render, busy, dialogBox, closeDialog, G, $ */
(function () {
  const asked = new Set();
  const level = () => (S.settings && S.settings.suggestLevel) || "some";
  const enabled = () => (!window.pluginOn || window.pluginOn("video.suggest")) && level() !== "off";
  if (typeof window.sceneDetail === "function") {
    const _sd = window.sceneDetail;
    window.sceneDetail = function (i) {
      let h = _sd(i);
      if (!enabled()) return h;
      const it = G().items[i]; if (!it) return h;
      const n = it.suggest && it.suggest.ideas ? it.suggest.ideas.length : 0;
      h = h.replace('<div class="dacts">', '<div class="dacts"><button class="btn sg-btn" data-act="sgOpen" data-item="' + it.id + '" title="AI 디렉터가 이 컷을 더 좋게 만들 방향을 제안합니다">AI 제안' + (n ? " · " + n : "") + "</button>");
      // 적극 모드: 컷을 열면 아직 제안이 없을 때 먼저 받아 둔다 (생성은 하지 않음)
      if (level() === "on" && !n && !asked.has(it.id) && (it.desc || it.prompt)) { asked.add(it.id); fetchIdeas(it.id, true); }
      if (it.suggest && it.suggest.flow) h = h.replace('<div class="dacts">', '<div class="sg-flow"><span class="nen">FLOW · 흐름 제안</span>' + esc(it.suggest.flow) + '</div><div class="dacts">');
      return h;
    };
  }
  async function fetchIdeas(item, quiet) {
    try {
      const r = quiet ? await call("suggest:cut", { id: S.cur.id, item }) : await busy("AI 디렉터가 이 컷을 보고 제안을 정리하는 중이에요. 보통 30초~2분.", () => call("suggest:cut", { id: S.cur.id, item }));
      if (r && r.job) S.gen = r.job;
      if (quiet) { if (S.view === "project" && S.tab === "scenes") render(); toast("AI 디렉터가 컷 제안을 준비했어요. ‘AI 제안’을 눌러 보세요."); }
      return r;
    } catch (e) { if (!quiet) toast("제안을 받지 못했어요: " + e.message, true); return null; }
  }
  function show(it) {
    const ideas = (it.suggest && it.suggest.ideas) || [];
    const card = (tag, cls, title, desc, prompt, why, k) => '<article class="sg-card ' + cls + '"><div class="sg-ch"><span class="tag">' + tag + "</span></div><b>" + esc(title) + '</b><p class="muted">' + esc(desc) + '</p><p class="mono small">' + esc(prompt) + "</p>" +
      (why && why.length ? '<div class="sg-why">' + why.map((w) => '<span class="tag">' + esc(w) + "</span>").join("") + "</div>" : "") +
      (k == null ? "" : '<div class="row"><button class="btn primary" data-sg="use" data-k="' + k + '">이 제안으로</button><button class="btn" data-sg="add" data-k="' + k + '">탐색 방향에 추가</button></div>') + "</article>";
    const m = dialogBox('<h2>컷 ' + esc(it.title || "") + ' · AI 제안</h2><p class="muted">지시대로 만든 안과, AI 디렉터가 스스로 판단한 다른 방향이에요. 어떤 것을 골라도 생성 전에는 다시 확인을 받아요.</p>' +
      '<div class="sg-grid">' + card("지시대로", "", it.title || "지금 컷", it.desc || "", it.prompt || "", [], null) + ideas.map((x, k) => card("AI 제안 " + (x.label || "ABC"[k]), k === 0 ? "rec" : "", x.title, x.desc, x.prompt, x.why, k)).join("") + "</div>" +
      (it.suggest && it.suggest.flow ? '<div class="sg-flow"><span class="nen">FLOW · 흐름 제안</span>' + esc(it.suggest.flow) + "</div>" : "") +
      '<div class="row end"><button class="btn" id="sgMore">다른 제안 더 받기</button><button class="btn" id="sgNo">닫기</button></div>', "wide");
    $("#sgNo", m).onclick = closeDialog;
    $("#sgMore", m).onclick = async () => { closeDialog(); const r = await fetchIdeas(it.id); if (r) show(G().items.find((x) => x.id === it.id)); };
    m.querySelectorAll("[data-sg]").forEach((b) => (b.onclick = async () => {
      const x = ideas[Number(b.dataset.k)], cur = G().items.find((y) => y.id === it.id); if (!x || !cur) return;
      if (b.dataset.sg === "use") { (cur.history = cur.history || []).push({ round: cur.round, stage: cur.stage, prompt: cur.prompt, at: new Date().toLocaleString("ko-KR") }); cur.prompt = x.prompt; if (x.desc) cur.desc = x.desc; cur.why = "AI 제안 " + (x.label || "") + " — " + (x.why || []).join(", "); toast("이 제안을 컷 프롬프트로 바꿨어요. 생성 전에 다시 확인해요."); }
      else { (cur.variants = cur.variants || []).push({ id: "v" + Date.now().toString(36), label: "AI 제안 " + (x.label || ""), desc: x.title + " — " + x.desc, prompt: x.prompt, on: true }); cur.stage = "탐색"; toast("탐색 방향에 추가했어요. 켜진 방향마다 한 번씩 만들어요 (승인 후)."); }
      closeDialog(); S.gen = await call("gen:save", { id: S.cur.id, job: S.gen }); render();
    }));
  }
  Object.assign(ACT, {
    async sgOpen(d) {
      const it = G().items.find((x) => x.id === d.item); if (!it) return;
      if (!(it.suggest && it.suggest.ideas && it.suggest.ideas.length)) { const r = await fetchIdeas(it.id); if (!r) return; }
      show(G().items.find((x) => x.id === d.item));
    },
  });
})();
