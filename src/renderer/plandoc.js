// 기획안 보기 — 플로우 데스크의 기획 내용을 읽기 좋은 문서로 정리해 보여 주고, 그 자리에서 고칠 수 있게 한다.
// 작업 설명(project.json) · 디렉션 · 스타일 가이드 · 장면 구성(제목·설명·프롬프트)을 한 장의 문서로.
(function () {
  const E = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const PD = { pid: null, pj: null, g: null, rep: null, conti: null, tab: "conti", saving: 0 };
  const ACC = ["#e8590c", "#0c8599", "#6741d9", "#2b8a3e", "#c2255c"];
  const tc = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); };
  const normT = (t) => String(t || "").replace(/^\s*(?:#?\s*\d{1,3}\s*[.)\]:]?|[①-⑳])\s*/, "").replace(/[\s·,.!?'"“”‘’—\-_()\[\]「」]+/g, "").toLowerCase();
  // 콘티 장면 + 실제 장면(이미지·고치기) 짝 맞추기: 제목이 같으면 그것, 아니면 같은 순서
  function rows() {
    const items = (PD.g && PD.g.items) || [], c = PD.conti;
    if (!c || !(c.scenes || []).length) return items.map((it) => ({ it, s: { title: it.title, visual: it.desc, seconds: it.seconds || 0 } }));
    const used = new Set();
    return c.scenes.map((sc, i) => {
      let it = items.find((x) => !used.has(x.id) && normT(x.title) && normT(x.title) === normT(sc.title));
      if (!it && items.length === c.scenes.length) it = items[i];
      if (it) used.add(it.id);
      return { it, s: sc };
    });
  }
  function shot(it, title, big) {
    const rs = (it && it.results) || [];
    const a = rs.find((r) => r.aFile || r.aPick) || rs.find((r) => r.aiPick || r.liked) || rs[rs.length - 1];
    const u = a && (a.aUrl || a.url);
    return '<div class="cn-img' + (u ? "" : " empty") + '">' + (u ? '<img src="' + E(u) + '" alt="" loading="lazy">' : "") +
      '<div class="cn-ov"><b>' + E(title || "") + "</b></div>" + (a && (a.aFile || a.aPick) ? '<span class="cn-badge">채택 컷</span>' : u ? "" : '<span class="cn-badge dim">이미지 아직 없음</span>') + "</div>";
  }
  function contiHtml() {
    const pj = PD.pj || {}, c = PD.conti || {}, R = rows();
    if (!R.length) {
      const g = PD.g || {}, notes = ((g.direction || {}).notes || []).filter((n) => n.active !== false), b = g.bible || {};
      const have = [pj.intent && "작업 설명", notes.length && "디렉션 " + notes.length + "개", b.summary && "스타일 방향"].filter(Boolean);
      return '<div class="cn-empty cn-make"><span class="cn-mk-k">STORY · CONTI</span><b>아직 스토리와 장면 구성이 없어요</b>' +
        '<p>지금까지 정한 것은 ' + (have.length ? E(have.join(" · ")) : "아직 없음") + '이에요. 이건 기획의 바탕이고, 기획안에는 <em>관객이 보게 될 이야기(스토리)</em>와 <em>장면별 콘티(시간 · 화면 · 자막 · 내레이션 · 음향)</em>가 들어가야 해요.</p>' +
        (PD.job && PD.job.status === "작성 중" ? '<div class="cn-job"><span class="spin"></span> 고른 안으로 스토리 · 콘티를 쓰는 중이에요… (1~3분)</div>' :
          (PD.job && PD.job.status === "실패" ? '<p class="cn-err">만들지 못했어요 — ' + E(PD.job.error || "") + "</p>" : "") +
          (PD.hasPlan ? '<button class="btn primary big" data-act="planContiMake">① 안 비교에서 고른 안으로 만들기</button><button class="btn ghost" data-act="planDocMakeStory">플로우 데스크에게 맡기기</button>'
            : '<button class="btn primary big" data-act="planDocMakeStory">스토리 · 콘티 만들기</button>' + (PD.inline ? '<button class="btn ghost" data-act="plView" data-v="compare">① 안 비교부터 하기</button>' : ""))) +
        '<small>글로 된 기획안만 만들어요 — 이미지는 만들지 않아요.</small></div>';
    }
    const total = R.reduce((n, x) => n + (Number(x.s.seconds) || 0), 0) || Number(pj.seconds) || 0;
    const acts = (c.acts || []).length ? c.acts : [{ name: "", from: 0 }];
    let t = 0;
    const withT = R.map((x, i) => { const st = t; t += Number(x.s.seconds) || 0; return Object.assign({ i, st, en: t }, x); });
    const actOf = (x) => { const a = Number(x.s.act); if (a >= 1 && a <= acts.length) return a - 1; let k = 0; acts.forEach((ac, j) => { if (ac.from != null && x.st >= Number(ac.from)) k = j; }); return k; };
    const groups = acts.map((ac, k) => ({ ac, k, list: withT.filter((x) => actOf(x) === k) })).filter((g) => g.list.length);
    const field = (l, v, cls) => v ? '<div class="cn-f ' + (cls || "") + '"><span>' + l + "</span><p>" + E(v) + "</p></div>" : "";
    const srcNote = '<div class="cn-src2"><span>' + (c.source === "studio" ? "기준: ① 안 비교에서 고른 안" : c.file ? "플로우 데스크가 쓴 기획" : "생성 장면에서 모은 구성") + (c.at ? " · " + E(new Date(c.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })) : "") + "</span>" +
      (PD.job && PD.job.status === "작성 중" ? '<em><span class="spin"></span> 다시 쓰는 중…</em>' : (PD.job && PD.job.status === "실패" && PD.job.at > (c.at || 0) ? '<em class="cn-err">다시 만들지 못했어요 — ' + E(PD.job.error || "") + "</em>" : "") + (PD.hasPlan ? '<button class="linkbtn" data-act="planContiMake">고른 안으로 다시 만들기</button>' : "")) + "</div>";
    const cover = srcNote + '<header class="cn-cover"><div class="cn-ct"><div class="cn-kick">' + E([pj.field, pj.client].filter(Boolean).join(" · ") || "기획안") + "</div>" +
      "<h1>" + E(c.title || pj.name || "") + "</h1>" + (c.logline ? '<p class="cn-log">' + E(c.logline) + "</p>" : "") + (c.concept ? '<p class="cn-con">' + E(c.concept) + "</p>" : "") +
      '<div class="cn-stats"><div><b>' + (total ? total + "초" : "—") + "</b><span>길이</span></div><div><b>" + R.length + "컷</b><span>장면</span></div><div><b>" + E(pj.screen ? pj.screen.replace("x", "×") : pj.ratio || "16:9") + "</b><span>화면</span></div>" + (groups.length > 1 ? "<div><b>" + groups.length + "막</b><span>구성</span></div>" : "") + "</div>" +
      (c.tone ? '<p class="cn-tone"><span>톤</span>' + E(c.tone) + "</p>" : "") + "</div>" + shot(R[0].it, c.title || pj.name, true) + "</header>";
    // 스토리: 기획 담당이 쓴 시놉시스, 없으면 장면 내용을 이어 이야기 흐름으로
    const flow = c.synopsis ? '<p class="cn-syn">' + E(c.synopsis) + "</p>" : '<ol class="cn-flow">' + withT.map((x) => "<li><span>" + tc(x.st) + "</span><b>" + E(x.s.title || "") + "</b>" + (x.s.content ? " — " + E(x.s.content) : "") + "</li>").join("") + "</ol>";
    const story = '<section class="cn-sec cn-story"><h2>스토리</h2>' + flow + "</section>";
    const body = story + groups.map((g) => {
      const col = ACC[g.k % ACC.length], a0 = g.list[0].st, a1 = g.list[g.list.length - 1].en;
      void col; return '<section class="cn-act ac' + (g.k % ACC.length) + '">'  + (g.ac.name || groups.length > 1 ? '<h2><b>' + (g.k + 1) + "막</b> " + E(g.ac.name || "") + '<small>' + tc(a0) + "–" + tc(a1) + "</small></h2>" : "") +
        g.list.map((x) => '<div class="cn-row">' + shot(x.it, x.s.title) +
          '<div class="cn-info"><div class="cn-no"><b>#' + String(x.i + 1).padStart(2, "0") + "</b><span>" + tc(x.st) + "–" + tc(x.en) + (x.s.seconds ? " · " + x.s.seconds + "초" : "") + "</span></div>" +
          (x.it ? '<div class="pd-ed cn-t" contenteditable="true" spellcheck="false" data-k="sc:' + E(x.it.id) + '" data-f="title" data-ph="장면 제목">' + E(x.it.title || x.s.title || "") + "</div>" : "<h3>" + E(x.s.title || "") + "</h3>") +
          '<div class="cn-fs">' + field("장소", x.s.place) + field("내용", x.s.content) + field("화면", x.s.visual) + field("자막", x.s.caption, "q") + field("내레이션", x.s.narration, "q") + field("음향", x.s.sound) + field("움직임", x.s.motion) + "</div></div></div>").join("") + "</section>";
    }).join("");
    const nar = R.filter((x) => x.s.narration);
    let t2 = 0;
    const narT = withT.filter((x) => x.s.narration).map((x) => "<tr><td>" + tc(x.st) + "</td><td>#" + String(x.i + 1).padStart(2, "0") + "</td><td>" + E(x.s.narration) + "</td></tr>").join(""); void t2;
    const qs = (c.questions || []).concat(((PD.rep || {}).unknown || []).slice(0, 6));
    return cover + body + (nar.length ? '<section class="cn-sec"><h2>내레이션 전문</h2><table class="cn-nar">' + narT + "</table></section>" : "") +
      (qs.length ? '<section class="cn-sec"><h2>확인이 필요한 사항</h2><div class="cn-qs">' + qs.map((q) => "<div>" + E(q) + "</div>").join("") + "</div></section>" : "") +
      (c.file ? '<p class="cn-src">기획안 파일: ' + E(c.file) + "</p>" : "");
  }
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
    const tabs = '<div class="cn-tabs">' + [["conti", "스토리 · 콘티"], ["brief", "작업 설명 · 디렉션 · 스타일"], ["read", "자료 확인"]].map(([k, l]) => '<button class="' + (PD.tab === k ? "on" : "") + '" data-pdtab="' + k + '">' + l + "</button>").join("") + "</div>";
    if (PD.tab === "conti") return '<div class="pd-wrap"><div class="pd-top"><div class="pd-kick">기획안 · 콘티</div>' + tabs + '<div class="pd-acts"><span class="pd-save" id="pdSave"></span><button class="btn small ghost" data-act="planDocPrint">인쇄 · PDF</button>' + (PD.inline ? "" : '<button class="btn small" data-act="planDocClose">닫기</button>') + '</div></div><article class="cn-doc">' + contiHtml() + "</article></div>";
    if (PD.tab === "read") return '<div class="pd-wrap"><div class="pd-top"><div class="pd-kick">기획안 · 자료 확인</div>' + tabs + '<div class="pd-acts">' + (PD.inline ? "" : '<button class="btn small" data-act="planDocClose">닫기</button>') + '</div></div><article class="pd-doc">' + readHtml() + "</article></div>";
    return '<div class="pd-wrap"><div class="pd-top"><div class="pd-kick">기획안 · ' + E(new Date().toLocaleDateString("ko-KR")) + '</div>' + tabs + '<div class="pd-acts"><span class="pd-save" id="pdSave"></span><button class="btn small ghost" data-act="planDocPrint">인쇄 · PDF</button>' + (PD.inline ? "" : '<button class="btn small" data-act="planDocClose">닫기</button>') + '</div></div>' +
      '<article class="pd-doc">' +
      '<header class="pd-cover"><h1>' + E(pj.name || PD.pid) + '</h1>' +
        '<div class="pd-meta">' + META.map(([k, l]) => '<div><span>' + l + "</span>" + ed("pj", k, k === "screen" && !/^\d{2,5}\s*[x×]\s*\d{2,5}$/.test(String(pj.screen || "")) ? "" : pj[k], "확인 필요", "pd-one") + "</div>").join("") + "</div></header>" +
      (PD.rep ? '<section class="pd-sec pd-rep"><h2><i>00</i>올린 자료 확인 <small>' + E(new Date(PD.rep.at || Date.now()).toLocaleString("ko-KR")) + "</small></h2>" + (PD.rep.summary ? '<p class="pd-lead">' + E(PD.rep.summary) + "</p>" : "") +
        '<div class="pd-files">' + (PD.rep.files || []).map((f) => '<div class="' + (f.read === false ? "no" : "ok") + '"><b>' + (f.read === false ? "✗" : "✓") + "</b><span>" + E(f.name) + (f.gist ? "<em>" + E(f.gist) + "</em>" : "") + "</span></div>").join("") + "</div>" +
        ((PD.rep.facts || []).length ? '<table class="pd-facts">' + PD.rep.facts.map((x) => "<tr><th>" + E(x.k) + "</th><td>" + E(x.v) + "</td><td class=\"src\">" + E(x.src || "") + "</td></tr>").join("") + "</table>" : "") +
        ((PD.rep.conflicts || []).length ? '<div class="pd-warn"><b>자료끼리 다른 점</b><ul>' + PD.rep.conflicts.map((x) => "<li>" + E(x) + "</li>").join("") + "</ul></div>" : "") +
        ((PD.rep.directions || []).length ? '<div class="pd-dirs2">' + PD.rep.directions.map((d, k) => '<div><i>' + (k + 1) + '안</i><b>' + E(d.title) + "</b><p>" + E(d.idea) + "</p>" + (d.why ? '<p class="why">근거: ' + E(d.why) + "</p>" : "") + (d.look ? '<p class="why">느낌: ' + E(d.look) + "</p>" : "") + "</div>").join("") + "</div>" : "") + "</section>" : "") +
      (need.length ? '<section class="pd-need"><b>확인이 필요한 것</b> ' + need.map((x) => "<em>" + E(x) + "</em>").join("") + "</section>" : "") +
      '<section class="pd-sec"><h2><i>01</i>작업 설명</h2><div class="pd-fields">' + FIELDS.map(([k, l, ph]) => '<div class="pd-f"><label>' + l + "</label>" + ed("pj", k, pj[k], ph) + "</div>").join("") + "</div></section>" +
      '<section class="pd-sec"><h2><i>02</i>디렉션 <small>모든 기획·생성에 먼저 반영돼요</small></h2>' + (notes.length ? '<ol class="pd-dirs">' + notes.map((n, i) => "<li>" + (i === 0 && notes.length > 1 ? '<em class="pd-new">최신 · 우선</em>' : "") + E(n.text) + "</li>").join("") + "</ol>" : '<p class="pd-muted">아직 정한 디렉션이 없어요. 플로우 데스크에 방향을 말하면 여기에 쌓여요.</p>') + "</section>" +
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
  function readHtml() {
    const j = PD.rep;
    if (!j) return '<p class="pd-muted">아직 자료 확인 결과가 없어요. 자료를 넣고 "자료 확인하고 방향 제안해줘"라고 해 주세요.</p>';
    return (j.summary ? '<p class="pd-lead">' + E(j.summary) + "</p>" : "") +
      '<div class="pd-files">' + (j.files || []).map((f) => '<div class="' + (f.read === false ? "no" : "ok") + '"><b>' + (f.read === false ? "✗" : "✓") + "</b><span>" + E(f.name) + (f.gist ? "<em>" + E(f.gist) + "</em>" : "") + "</span></div>").join("") + "</div>" +
      ((j.facts || []).length ? '<table class="pd-facts">' + j.facts.map((x) => "<tr><th>" + E(x.k) + "</th><td>" + E(x.v) + '</td><td class="src">' + E(x.src || "") + "</td></tr>").join("") + "</table>" : "") +
      ((j.conflicts || []).length ? '<div class="pd-warn"><b>자료끼리 다른 점</b><ul>' + j.conflicts.map((x) => "<li>" + E(x) + "</li>").join("") + "</ul></div>" : "") +
      ((j.unknown || []).length ? '<div class="pd-warn"><b>확인이 필요한 것</b><ul>' + j.unknown.map((x) => "<li>" + E(x) + "</li>").join("") + "</ul></div>" : "") +
      ((j.directions || []).length ? '<div class="pd-dirs2">' + j.directions.map((d, k) => '<div><i>' + (k + 1) + '안</i><b>' + E(d.title) + "</b><p>" + E(d.idea) + "</p>" + (d.why ? '<p class="why">근거: ' + E(d.why) + "</p>" : "") + (d.look ? '<p class="why">느낌: ' + E(d.look) + "</p>" : "") + "</div>").join("") + "</div>" : "");
  }
  function paint() {
    let el = PD.inline ? PD.host : document.getElementById("plandoc");
    if (PD.inline && (!el || !el.isConnected)) return;
    if (!el) { el = document.createElement("div"); el.id = "plandoc"; document.body.appendChild(el); }
    el.innerHTML = html();
    el.querySelectorAll(".pd-ed").forEach((n) => {
      n.addEventListener("input", () => n.classList.toggle("empty", !n.textContent.trim()));
      n.addEventListener("keydown", (e) => { if (e.key === "Enter" && n.classList.contains("pd-one")) { e.preventDefault(); n.blur(); } if (e.key === "Escape") n.blur(); });
      n.addEventListener("blur", () => save(n));
    });
    el.onclick = (e) => { if (e.target === el && !PD.inline) return close(); const tb = e.target.closest("[data-pdtab]"); if (tb) { PD.tab = tb.dataset.pdtab; paint(); el.scrollTop = 0; } };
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
  // 기획 스튜디오 ② 스토리 · 콘티 칸에 그대로 그린다 (기획 원본은 하나)
  async function loadInto(pid) {
    const [d, g, rep, conti, st] = await Promise.all([call("project:read", { id: pid }), call("gen:read", { id: pid }), call("ad:readRep", { id: pid }).catch(() => null), call("ad:conti", { id: pid }).catch(() => null), call("plan2:get", { id: pid }).catch(() => null)]);
    const hasPlan = !!(st && Object.values(st.plans || {}).some((p) => p && p.data));
    Object.assign(PD, { pid, pj: d.project || d, g, rep, conti, hasPlan, job: (st && st.contiJob) || null, at: Date.now() });
  }
  window.planDocInline = async function (host, pid, force) {
    if (!host) return;
    const keepTab = PD.inline && PD.pid === pid ? PD.tab : "conti";
    PD.inline = true; PD.host = host;
    if (force || PD.pid !== pid || !PD.at || Date.now() - PD.at > 15000) { try { await loadInto(pid); } catch (e) { host.innerHTML = '<div class="card muted">기획안을 불러오지 못했어요: ' + E(e.message || e) + "</div>"; return; } }
    PD.tab = keepTab; PD.host = host; paint();
  };
  window.openPlanDoc = async function (pid) {
    pid = pid || (S.cur && S.cur.id); if (!pid) return toast("프로젝트를 먼저 열어 주세요.", true);
    // 플로우 데스크 '기획안으로 보기' → 기획 스튜디오 ② 스토리 · 콘티
    try {
      if (!S.cur || S.cur.id !== pid) { if (window.openProject) await openProject(pid); }
      if (window.PL) window.PL.view = "conti";
      S.view = "project"; S.tab = "plan2"; render(); return;
    } catch {}
    return openPlanDocOverlay(pid);
  };
  async function openPlanDocOverlay(pid) {
    PD.inline = false; PD.host = null;
    pid = pid || (S.cur && S.cur.id); if (!pid) return toast("프로젝트를 먼저 열어 주세요.", true);
    try {
      const [d, g, rep, conti] = await Promise.all([call("project:read", { id: pid }), call("gen:read", { id: pid }), call("ad:readRep", { id: pid }).catch(() => null), call("ad:conti", { id: pid }).catch(() => null)]);
      Object.assign(PD, { pid, pj: d.project || d, g, rep, conti, tab: "conti" }); paint();
    } catch (e) { toast("기획안을 불러오지 못했어요: " + (e.message || e), true); }
  }
  Object.assign(ACT, {
    planDocOpen(d) { openPlanDoc(d && d.pid); },
    planDocClose() { close(); },
    async planContiMake() {
      const pid = PD.pid; if (!pid) return;
      try { const st = await call("plan2:toConti", { id: pid }); PD.job = st.contiJob; paint(); toast("고른 안으로 스토리 · 콘티를 쓰기 시작했어요."); } catch (e) { toast(e.message || String(e), true); }
    },
    async planDocMakeStory() {
      const pid = PD.pid; if (!pid) return;
      try { await call("ad:order", { id: pid, text: "기획만 먼저 정리해 줘 — 지금까지 정한 작업 설명·디렉션(최신 것이 우선)·스타일로 스토리(시놉시스)와 장면별 콘티(시간·화면·자막·내레이션·음향)를 만들어 줘. 이미지는 아직 만들지 마." }); toast("플로우 데스크가 스토리·콘티를 쓰기 시작했어요. 다 되면 여기서 볼 수 있어요."); if (!PD.inline) close(); if (window.wchatOpen) wchatOpen("work"); }
      catch (e) { toast(e.message || String(e), true); }
    },
    planDocPrint() {
      // 스튜디오 안에 그린 경우: 인쇄용 사본을 잠깐 만들어 인쇄
      let tmp = null; if (PD.inline && PD.host) { tmp = document.createElement("div"); tmp.id = "plandoc"; tmp.innerHTML = PD.host.innerHTML; document.body.appendChild(tmp); }
      document.documentElement.classList.add("pd-print"); setTimeout(() => { window.print(); document.documentElement.classList.remove("pd-print"); if (tmp) tmp.remove(); }, 60);
    },
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.getElementById("plandoc") && !(document.activeElement && document.activeElement.classList.contains("pd-ed"))) close(); });
})();
