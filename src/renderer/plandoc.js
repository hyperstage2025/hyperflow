// 기획안 보기 — AD 채팅의 기획 내용을 읽기 좋은 문서로 정리해 보여 주고, 그 자리에서 고칠 수 있게 한다.
// 작업 설명(project.json) · 디렉션 · 스타일 가이드 · 장면 구성(제목·설명·프롬프트)을 한 장의 문서로.
(function () {
  const E = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const PD = { pid: null, pj: null, g: null, rep: null, saving: 0 };
  const FIELDS = [["intent", "기획 의도", "어떤 장면·분위기를 만들지"], ["purpose", "목적·쓰임", "어디에 어떻게 쓰일지"], ["must", "꼭 넣을 것", "반드시 들어가야 할 요소"], ["avoid", "피할 것", "넣지 말아야 할 것"]];
  const META = [["screen", "화면 규격"], ["ratio", "비율"], ["seconds", "길이(초)"], ["resolution", "해상도"], ["due", "마감"]];

  function ed(kind, key, val, ph, cls) {
    return '<div class="pd-ed ' + (cls || "") + (val ? "" : " empty") + '" contenteditable="true" spellcheck="false" data-k="' + kind + '" data-f="' + E(key) + '" data-ph="' + E(ph || "눌러서 적기") + '">' + E(val || "") + "</div>";
  }
  function thumb(it) {
    const rs = it.results || [];
    const a = rs.find((r) => r.aFile || r.aPick) || rs.find((r) => r.aiPick || r.liked) || rs[rs.length - 1];
    const u = a && (a.aUrl || a.url);
    return u ? '<img src="' + E(u) + '" alt="">' + (a.aFile || a.aPick ? '<span class="pd-badge">채택 컷</span>' : "") : '<div class="pd-noimg">아직 이미지 없음</div>';
  }
  function html() {
    const pj = PD.pj || {}, g = PD.g || {}, b = g.bible || {}, notes = ((g.direction || {}).notes || []).filter((n) => n.active !== false);
    const items = g.items || [];
    const need = FIELDS.filter(([k]) => !String(pj[k] || "").trim()).map(([, l]) => l).concat(META.filter(([k]) => !String(pj[k] || "").trim() && k !== "due").map(([, l]) => l));
    const total = Number(pj.seconds) || 0;
    return '<div class="pd-wrap"><div class="pd-top"><div class="pd-kick">기획안 · ' + E(new Date().toLocaleDateString("ko-KR")) + '</div><div class="pd-acts"><span class="pd-save" id="pdSave"></span><button class="btn small ghost" data-act="planDocPrint">인쇄 · PDF</button><button class="btn small" data-act="planDocClose">닫기</button></div></div>' +
      '<article class="pd-doc">' +
      '<header class="pd-cover"><h1>' + E(pj.name || PD.pid) + '</h1>' +
        '<div class="pd-meta">' + META.map(([k, l]) => '<div><span>' + l + "</span>" + ed("pj", k, pj[k], "확인 필요", "pd-one") + "</div>").join("") + "</div></header>" +
      (PD.rep ? '<section class="pd-sec pd-rep"><h2><i>00</i>올린 자료 확인 <small>' + E(new Date(PD.rep.at || Date.now()).toLocaleString("ko-KR")) + "</small></h2>" + (PD.rep.summary ? '<p class="pd-lead">' + E(PD.rep.summary) + "</p>" : "") +
        '<div class="pd-files">' + (PD.rep.files || []).map((f) => '<div class="' + (f.read === false ? "no" : "ok") + '"><b>' + (f.read === false ? "✗" : "✓") + "</b><span>" + E(f.name) + (f.gist ? "<em>" + E(f.gist) + "</em>" : "") + "</span></div>").join("") + "</div>" +
        ((PD.rep.facts || []).length ? '<table class="pd-facts">' + PD.rep.facts.map((x) => "<tr><th>" + E(x.k) + "</th><td>" + E(x.v) + "</td><td class=\"src\">" + E(x.src || "") + "</td></tr>").join("") + "</table>" : "") +
        ((PD.rep.conflicts || []).length ? '<div class="pd-warn"><b>자료끼리 다른 점</b><ul>' + PD.rep.conflicts.map((x) => "<li>" + E(x) + "</li>").join("") + "</ul></div>" : "") +
        ((PD.rep.directions || []).length ? '<div class="pd-dirs2">' + PD.rep.directions.map((d, k) => '<div><i>' + (k + 1) + '안</i><b>' + E(d.title) + "</b><p>" + E(d.idea) + "</p>" + (d.why ? '<p class="why">근거: ' + E(d.why) + "</p>" : "") + (d.look ? '<p class="why">느낌: ' + E(d.look) + "</p>" : "") + "</div>").join("") + "</div>" : "") + "</section>" : "") +
      (need.length ? '<section class="pd-need"><b>확인이 필요한 것</b> ' + need.map((x) => "<em>" + E(x) + "</em>").join("") + "</section>" : "") +
      '<section class="pd-sec"><h2><i>01</i>작업 설명</h2><div class="pd-fields">' + FIELDS.map(([k, l, ph]) => '<div class="pd-f"><label>' + l + "</label>" + ed("pj", k, pj[k], ph) + "</div>").join("") + "</div></section>" +
      '<section class="pd-sec"><h2><i>02</i>디렉션 <small>모든 기획·생성에 먼저 반영돼요</small></h2>' + (notes.length ? '<ol class="pd-dirs">' + notes.map((n) => "<li>" + E(n.text) + "</li>").join("") + "</ol>" : '<p class="pd-muted">아직 정한 디렉션이 없어요. AD 채팅에 방향을 말하면 여기에 쌓여요.</p>') + "</section>" +
      '<section class="pd-sec"><h2><i>03</i>스타일 방향 <small>' + (b.locked ? "확정됨" : "초안") + "</small></h2>" +
        ((b.palette || []).length ? '<div class="pd-pal">' + b.palette.map((p) => '<div><i style="background:' + E(p.hex || p) + '"></i><span>' + E(p.name || "") + "</span><code>" + E(p.hex || p) + "</code></div>").join("") + "</div>" : "") +
        (b.summary ? '<p class="pd-lead">' + E(b.summary) + "</p>" : '<p class="pd-muted">아직 스타일 가이드가 없어요.</p>') +
        '<div class="pd-two">' + ((b.must || []).length ? '<div><label>살릴 것</label><ul>' + b.must.map((x) => "<li>" + E(x) + "</li>").join("") + "</ul></div>" : "") + ((b.avoid || []).length ? '<div><label>피할 것</label><ul>' + b.avoid.map((x) => "<li>" + E(x) + "</li>").join("") + "</ul></div>" : "") + "</div>" +
        (b.mood || b.lighting || b.composition ? '<dl class="pd-dl">' + [["분위기", b.mood], ["빛", b.lighting], ["구도", b.composition], ["질감", b.texture]].filter((x) => x[1]).map(([k, v]) => "<dt>" + k + "</dt><dd>" + E(v) + "</dd>").join("") + "</dl>" : "") + "</section>" +
      '<section class="pd-sec"><h2><i>04</i>장면 구성 <small>' + items.length + "개" + (total ? " · 전체 " + total + "초" : "") + "</small></h2>" +
        (items.length ? '<div class="pd-scenes">' + items.map((it, k) => '<div class="pd-sc"><div class="pd-th">' + thumb(it) + '<span class="pd-no">' + String(k + 1).padStart(2, "0") + "</span></div>" +
          '<div class="pd-sb">' + ed("sc:" + it.id, "title", it.title, "장면 제목", "pd-st") + ed("sc:" + it.id, "desc", it.desc, "어떤 장면인지 적어 주세요", "pd-sd") +
          '<details><summary>프롬프트 (영어)</summary>' + ed("sc:" + it.id, "prompt", it.prompt, "영어 프롬프트", "pd-sp") + "</details>" +
          '<div class="pd-chips">' + (it.stage ? "<em>" + E(it.stage) + "</em>" : "") + "<em>결과 " + (it.results || []).length + "장</em>" + ((it.videos || []).length ? "<em>영상 " + it.videos.length + "개</em>" : "") + "</div></div></div>").join("") + "</div>"
          : '<p class="pd-muted">아직 장면이 없어요.</p>') + "</section>" +
      '<footer class="pd-foot">글자를 눌러 바로 고칠 수 있어요. 고친 내용은 자동으로 저장되고 다음 기획·생성에 반영돼요.</footer>' +
      "</article></div>";
  }
  function paint() {
    let el = document.getElementById("plandoc");
    if (!el) { el = document.createElement("div"); el.id = "plandoc"; document.body.appendChild(el); }
    el.innerHTML = html();
    el.querySelectorAll(".pd-ed").forEach((n) => {
      n.addEventListener("input", () => n.classList.toggle("empty", !n.textContent.trim()));
      n.addEventListener("keydown", (e) => { if (e.key === "Enter" && n.classList.contains("pd-one")) { e.preventDefault(); n.blur(); } if (e.key === "Escape") n.blur(); });
      n.addEventListener("blur", () => save(n));
    });
    el.onclick = (e) => { if (e.target === el) close(); };
  }
  async function save(n) {
    const k = n.dataset.k, f = n.dataset.f, v = n.textContent.trim();
    const mark = (t) => { const s = document.getElementById("pdSave"); if (s) s.textContent = t; };
    try {
      if (k === "pj") {
        if (String((PD.pj || {})[f] || "") === v) return;
        mark("저장 중…");
        const d = await call("project:read", { id: PD.pid }); const pj = d.project || d;
        pj[f] = f === "seconds" ? (Number(v.replace(/[^\d.]/g, "")) || "") : v;
        await call("project:save", { id: PD.pid, project: pj }); PD.pj = pj;
        try { if (S.cur && S.cur.id === PD.pid) S.cur.project = pj; } catch {}
      } else if (k.indexOf("sc:") === 0) {
        const iid = k.slice(3), g = await call("gen:read", { id: PD.pid }), it = (g.items || []).find((x) => x.id === iid);
        if (!it || String(it[f] || "") === v) return;
        mark("저장 중…");
        if (f === "prompt" && it.prompt) it.history = (it.history || []).concat([{ round: it.round, prompt: it.prompt, at: new Date().toISOString() }]);
        it[f] = v; await call("gen:save", { id: PD.pid, job: g }); PD.g = await call("gen:read", { id: PD.pid });
        try { if (typeof GEN !== "undefined" && S.cur && S.cur.id === PD.pid) GEN.job = PD.g; } catch {}
      }
      mark("저장했어요 ✓"); setTimeout(() => mark(""), 2200);
    } catch (e) { mark(""); toast("저장하지 못했어요: " + (e.message || e), true); }
  }
  function close() { const el = document.getElementById("plandoc"); if (el) el.remove(); PD.pid = null; }
  window.openPlanDoc = async function (pid) {
    pid = pid || (S.cur && S.cur.id); if (!pid) return toast("프로젝트를 먼저 열어 주세요.", true);
    try {
      const [d, g, rep] = await Promise.all([call("project:read", { id: pid }), call("gen:read", { id: pid }), call("ad:readRep", { id: pid }).catch(() => null)]);
      Object.assign(PD, { pid, pj: d.project || d, g, rep }); paint();
    } catch (e) { toast("기획안을 불러오지 못했어요: " + (e.message || e), true); }
  };
  Object.assign(ACT, {
    planDocOpen(d) { openPlanDoc(d && d.pid); },
    planDocClose() { close(); },
    planDocPrint() { document.documentElement.classList.add("pd-print"); setTimeout(() => { window.print(); document.documentElement.classList.remove("pd-print"); }, 60); },
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.getElementById("plandoc") && !(document.activeElement && document.activeElement.classList.contains("pd-ed"))) close(); });
})();
