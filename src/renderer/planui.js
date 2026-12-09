/* 기획 스튜디오 — Claude · ChatGPT · Gemini 기획안 비교 · 항목별로 골라 합치기 · 기획서 페이퍼(PDF · DOCX · PPTX · MD) */
/* global S, ACT, $, esc, call, toast, render, busy */
(function () {
  const PL = (window.PL = { d: null, pid: null, view: "compare", loading: false, orient: (function () { try { return localStorage.getItem("hfPlOrient") || "landscape"; } catch { return "landscape"; } })(), html: "", htmlKey: "" });
  const ENG = [["claude", "Claude", "CLAUDE · 구독"], ["gpt", "ChatGPT", "GPT · 구독"], ["gemini", "Gemini", "GEMINI · 구독"]];
  async function load(force) {
    if (!S.cur) return;
    if (PL.pid === S.cur.id && PL.d && !force) return;
    PL.loading = true;
    try { PL.d = await call("plan2:get", { id: S.cur.id }); PL.pid = S.cur.id; } catch (e) { toast(e.message, true); }
    PL.loading = false; if (S.view === "project" && S.tab === "plan2") render();
  }
  const KO = { time: "시간", item: "항목", media: "영상 · 소스", when: "시점", what: "할 일", amount: "금액" };
  const kk = (k) => KO[k] || k;
  const secText = (v) => (Array.isArray(v) ? v.map((r) => Object.values(r).join(" · ")).join("\n") : String(v || ""));
  window.tabPlan2 = function () {
    if (!PL.d || PL.pid !== (S.cur && S.cur.id)) { load(); return '<div class="cadw"><div class="card muted">기획 스튜디오를 여는 중…</div></div>'; }
    const d = PL.d, plans = d.plans || {}, picks = d.picks || {}, secs = d.sections || [];
    const head = '<div class="cad-head"><div><span class="nen">PLANNING STUDIO · ' + esc(S.cur.project.name || "") + "</span><h1>" + (PL.view === "paper" ? "기획서 페이퍼" : "기획안 비교 · 합치기") + "</h1></div>" +
      '<div class="cad-seg" role="tablist"><button role="tab" class="' + (PL.view === "compare" ? "on" : "") + '" data-act="plView" data-v="compare">비교</button><button role="tab" class="' + (PL.view === "paper" ? "on" : "") + '" data-act="plView" data-v="paper">페이퍼</button></div>' +
      '<div class="cad-hbtn">' + (PL.view === "paper" ? '<div class="cad-seg pl-or" role="tablist" aria-label="페이퍼 방향"><button role="tab" class="' + (PL.orient !== "portrait" ? "on" : "") + '" data-act="plOrient" data-v="landscape">가로 16:9</button><button role="tab" class="' + (PL.orient === "portrait" ? "on" : "") + '" data-act="plOrient" data-v="portrait">세로 A4</button></div>' + ["md", "pptx", "docx"].map((f) => '<button class="btn" data-act="plExport" data-f="' + f + '">' + f.toUpperCase() + "</button>").join("") + '<button class="btn primary" data-act="plExport" data-f="pdf">PDF 내보내기</button>' : '<button class="btn" data-act="plRun">세 AI에 다시 받기</button><button class="btn primary" data-act="plView" data-v="paper">합친 안으로 페이퍼 만들기</button>') + "</div></div>";
    if (PL.view === "paper") return '<div class="cadw">' + head + paper(d) + "</div>";
    const brief = '<div class="pl-brief"><div class="nen">BRIEF · 같은 내용을 세 AI에 보냄</div><textarea id="plBrief" rows="3" placeholder="행사 · 인원 · 장소 · 길이 · 필요한 영상 · 키워드">' + esc(d.brief || d.defaultBrief || "") + '</textarea><button class="btn primary" data-act="plRun">세 AI에 보내기</button></div>';
    const cols = ENG.map(([k, name, sub]) => {
      const p = plans[k] || {}, data = p.data || null;
      const st = p.status ? '<span class="tag ' + (p.status === "완료" ? "ok" : p.status === "실패" ? "bad" : "run") + '">' + esc(p.status) + "</span>" : '<span class="tag">대기</span>';
      return '<section class="pl-col"><div class="pl-ch"><b>' + name + '</b><span class="nen">' + sub + "</span>" + st + "</div>" +
        (data ? '<div class="pl-title">“' + esc(data.title || "") + '”</div><div class="pl-secs">' + secs.map(([sec, h]) => {
          const on = (picks[sec] || "") === k;
          return '<button class="pl-sec' + (on ? " on" : "") + '" data-act="plPick" data-s="' + sec + '" data-k="' + k + '" aria-pressed="' + on + '"><span class="pl-ck"></span><div><div class="nen">' + esc(h) + "</div><p>" + esc(secText(data[sec])).slice(0, 360) + "</p></div></button>";
        }).join("") + "</div>" : p.status === "실패" ? '<p class="pl-err">' + esc(p.error || "실패") + "</p>" : p.status ? '<div class="pl-wait"><span class="spin"></span>작성 중이에요… 보통 1~3분</div>' : '<p class="muted">브리프를 보내면 여기에 기획안이 와요.</p>') + "</section>";
    }).join("");
    const merged = secs.map(([sec, h]) => esc(h) + " · " + ((ENG.find((x) => x[0] === picks[sec]) || [])[1] || "자동")).join('<span class="muted"> + </span>');
    return '<div class="cadw">' + head + brief + '<div class="pl-cols">' + cols + '</div><div class="pl-merge"><span class="nen">MERGED · 합친 안</span><span>' + merged + '</span><span class="muted pl-mnote">체크한 항목만 페이퍼에 들어갑니다</span></div></div>';
  };
  // 페이퍼 미리보기 — 서버가 만든 디자인 페이지(프리텐다드 · 표지 · 목차 · 문장 · 표 · 타임라인 · 예산 · 스토리보드)를 그대로 보여준다
  function paper(d) {
    const key = S.cur.id + "|" + PL.orient + "|" + JSON.stringify(d.picks || {}) + "|" + (d.updatedAt || "") + "|" + Object.keys(d.plans || {}).map((k) => (d.plans[k] && d.plans[k].at) || "").join(",");
    if (PL.htmlKey !== key) { PL.htmlKey = key; PL.html = ""; call("plan2:paper", { id: S.cur.id, orient: PL.orient, company: (S.settings && S.settings.company) || "", fontUrl: location.origin + "/fonts/PretendardVariable.woff2" }).then((r) => { PL.html = r.html; const f = document.getElementById("plFrame"); if (f) f.srcdoc = r.html; }).catch(() => {}); }
    return '<div class="pl-paper pl-fr">' + (PL.html ? "" : '<div class="pl-wait">페이퍼를 그리는 중…</div>') + '<iframe id="plFrame" title="기획서 페이퍼 미리보기" sandbox="allow-same-origin"' + (PL.html ? ' srcdoc="' + esc(PL.html) + '"' : "") + "></iframe></div>";
  }
  Object.assign(ACT, {
    plView(d) { PL.view = d.v; render(); },
    plOrient(d) { PL.orient = d.v; try { localStorage.setItem("hfPlOrient", d.v); } catch {} render(); },
    async plRun() { const b = $("#plBrief"); const brief = b ? b.value.trim() : (PL.d && PL.d.brief) || ""; if (!brief) return toast("브리프를 먼저 적어 주세요.", true); PL.d = Object.assign(PL.d || {}, await call("plan2:run", { id: S.cur.id, brief })); toast("세 AI에 기획안을 요청했어요. 오는 대로 여기에 보여요."); render(); },
    async plPick(d) { const pk = Object.assign({}, PL.d.picks || {}); pk[d.s] = pk[d.s] === d.k ? "" : d.k; PL.d.picks = pk; render(); try { await call("plan2:pick", { id: S.cur.id, picks: pk }); } catch {} },
    async plExport(d) { try { const r = await busy("기획서를 " + d.f.toUpperCase() + "로 만드는 중…", () => call("plan2:export", { id: S.cur.id, format: d.f, orient: PL.orient, company: (S.settings && S.settings.company) || "" })); toast("저장했어요: " + r.name); call("shell:show", { target: r.path }).catch(() => {}); } catch (e) { toast("내보내지 못했어요: " + e.message, true); } },
  });
  // 기획안이 도착하면 다시 읽기
  const _ev = window.onServerEvent;
  window.addEventListener("hf-plan2", () => load(true));
  const _render = window.render;
  window.render = function () { const r = _render.apply(this, arguments); if (S.view === "project" && S.tab === "plan2") document.getElementById("main").classList.add("fit"); return r; };
})();
