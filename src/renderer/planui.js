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
  // [확인 필요] 같은 표시는 노란 배지로
  const hl = (t) => esc(String(t || "")).replace(/\[?확인\s*필요[^\]]*\]?/g, (m) => '<em class="pl-need">' + m.replace(/^\[|\]$/g, "") + "</em>");
  // 긴 문단은 문장 단위로 끊어 읽기 쉽게 — 첫 문장은 굵게(요지)
  const sents = (t) => String(t || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=\S)/).map((x) => x.trim()).filter(Boolean);
  function secBody(sec, v) {
    if (sec === "runorder" && Array.isArray(v)) return '<table class="pl-tb"><tbody>' + v.map((x) => '<tr><td class="pl-time">' + esc(x.time || "") + '</td><td><b>' + hl(x.item || "") + "</b>" + (x.media ? '<span class="pl-sub">' + hl(x.media) + "</span>" : "") + "</td></tr>").join("") + "</tbody></table>";
    if (sec === "schedule" && Array.isArray(v)) return '<ol class="pl-tl">' + v.map((x) => '<li><span class="pl-d">' + esc(x.when || "") + "</span><span>" + hl(x.what || "") + "</span></li>").join("") + "</ol>";
    if (sec === "budget" && Array.isArray(v)) return '<table class="pl-tb pl-bud"><tbody>' + v.map((x) => "<tr><td>" + hl(x.item || "") + '</td><td class="pl-amt">' + hl(x.amount || "") + "</td></tr>").join("") + "</tbody></table>";
    if (Array.isArray(v)) return '<ul class="pl-ul">' + v.map((x) => "<li>" + hl(typeof x === "object" ? Object.values(x).join(" · ") : x) + "</li>").join("") + "</ul>";
    const ss = sents(v); if (ss.length <= 1) return '<p class="pl-p">' + hl(v) + "</p>";
    return '<p class="pl-lead">' + hl(ss[0]) + '</p><ul class="pl-ul">' + ss.slice(1).map((x) => "<li>" + hl(x) + "</li>").join("") + "</ul>";
  }
  window.tabPlan2 = function () {
    if (!PL.d || PL.pid !== (S.cur && S.cur.id)) { load(); return '<div class="cadw"><div class="card muted">기획 스튜디오를 여는 중…</div></div>'; }
    const d = PL.d, plans = d.plans || {}, picks = d.picks || {}, secs = d.sections || [];
    const head = '<div class="cad-head"><div><span class="nen">PLANNING STUDIO · ' + esc(S.cur.project.name || "") + "</span><h1>" + (PL.view === "paper" ? "기획서 페이퍼" : "기획안 비교 · 합치기") + "</h1></div>" +
      '<div class="cad-seg" role="tablist"><button role="tab" class="' + (PL.view === "compare" ? "on" : "") + '" data-act="plView" data-v="compare">비교</button><button role="tab" class="' + (PL.view === "paper" ? "on" : "") + '" data-act="plView" data-v="paper">페이퍼</button></div>' +
      '<div class="cad-hbtn">' + (PL.view === "paper" ? ["md", "pptx", "docx"].map((f) => '<button class="btn" data-act="plExport" data-f="' + f + '">' + f.toUpperCase() + "</button>").join("") + '<button class="btn primary" data-act="plExport" data-f="pdf">PDF 내보내기</button>' : '<button class="btn" data-act="plRun">세 AI에 다시 받기</button><button class="btn primary" data-act="plView" data-v="paper">합친 안으로 페이퍼 만들기</button>') + "</div></div>";
    if (PL.view === "paper") return '<div class="cadw">' + head + paper(d) + "</div>";
    const brief = '<div class="pl-brief"><div class="nen">세 AI에 같은 내용을 보내요 · 프로젝트 정보는 자동으로 붙어요</div><textarea id="plBrief" rows="2" placeholder="추가로 전할 말만 적어 주세요 (비워 두면 프로젝트 정보만 보내요)">' + esc(d.brief && d.brief !== d.defaultBrief && !/^#\s.*\n-\s*상태:/.test(d.brief) ? d.brief : "") + '</textarea><button class="btn primary" data-act="plRun">세 AI에 보내기</button></div>';
    // 보기 방식: 나란히(넓은 화면) / 한 안씩 크게(좁은 화면 기본) — 한 안씩일 때는 위 탭으로 바꿔 본다
    const mainW = (document.getElementById("main") || {}).clientWidth || 1400;
    const one = PL.layout ? PL.layout === "one" : mainW < 1250;
    const focus = PL.focus || (ENG.find(([k]) => plans[k] && plans[k].data) || ENG[0])[0];
    const tabs = '<div class="pl-lay"><div class="cad-seg">' + '<button class="' + (one ? "" : "on") + '" data-act="plLayout" data-v="side">나란히</button><button class="' + (one ? "on" : "") + '" data-act="plLayout" data-v="one">한 안씩 크게</button></div>' +
      (one ? '<div class="pl-tabs">' + ENG.map(([k, name]) => { const p = plans[k] || {}; return '<button class="' + (k === focus ? "on" : "") + '" data-act="plFocus" data-k="' + k + '">' + name + '<span class="tag ' + (p.status === "완료" ? "ok" : p.status === "실패" ? "bad" : p.status ? "run" : "") + '">' + esc(p.status || "대기") + "</span></button>"; }).join("") + "</div>" : "") + "</div>";
    const cols = ENG.filter(([k]) => !one || k === focus).map(([k, name, sub]) => {
      const p = plans[k] || {}, data = p.data || null;
      const st = p.status ? '<span class="tag ' + (p.status === "완료" ? "ok" : p.status === "실패" ? "bad" : "run") + '">' + esc(p.status) + (p.revised ? " · 수정 " + p.revised : "") + "</span>" : '<span class="tag">대기</span>';
      return '<section class="pl-col"><div class="pl-ch"><b>' + name + '</b><span class="nen">' + sub + "</span>" + st + "</div>" +
        (p.status === "고치는 중" ? '<div class="pl-wait"><span class="spin"></span>의견을 반영해 고치는 중이에요…</div>' : "") +
        (data ? '<div class="pl-title">“' + esc(data.title || "") + '”</div><div class="pl-secs">' + secs.map(([sec, h]) => {
          const on = (picks[sec] || "") === k;
          const fbOpen = PL.fb === k + ":" + sec;
          return '<div class="pl-sec' + (on ? " on" : "") + '"><div class="pl-sh"><button class="pl-pick" data-act="plPick" data-s="' + sec + '" data-k="' + k + '" aria-pressed="' + on + '" title="이 항목을 합친 안에 넣기"><span class="pl-ck"></span>' + esc(h) + '</button><button class="pl-fbb" data-act="plFb" data-s="' + sec + '" data-k="' + k + '" title="이 항목에 의견 주기">의견</button></div>' +
            '<div class="pl-body">' + secBody(sec, data[sec]) + "</div>" +
            (fbOpen ? '<div class="pl-fbx"><textarea id="plFbText" rows="2" placeholder="예) 러닝타임을 60초로 줄이고, 마지막 장면을 더 길게"></textarea><div class="row end"><button class="btn small ghost" data-act="plFb" data-s="" data-k="">취소</button><button class="btn small primary" data-act="plRevise" data-s="' + sec + '" data-k="' + k + '">이 의견으로 고쳐 받기</button></div></div>' : "") + "</div>";
        }).join("") + "</div>" +
        '<div class="pl-cfoot">' + (PL.fb === k + ":*" ? '<div class="pl-fbx"><textarea id="plFbText" rows="3" placeholder="이 안 전체에 대한 의견을 적어 주세요"></textarea><div class="row end"><button class="btn small ghost" data-act="plFb" data-s="" data-k="">취소</button><button class="btn small primary" data-act="plRevise" data-s="" data-k="' + k + '">이 의견으로 고쳐 받기</button></div></div>' : '<button class="btn small" data-act="plFb" data-s="*" data-k="' + k + '">이 안 전체에 의견 주기</button>' + ((p.history || []).length ? '<button class="btn small ghost" data-act="plUndo" data-k="' + k + '">이전 안으로</button>' : "")) + (p.error ? '<p class="pl-err">' + esc(p.error) + "</p>" : "") + "</div>" : p.status === "실패" ? '<p class="pl-err">' + esc(p.error || "실패") + "</p>" : p.status ? '<div class="pl-wait"><span class="spin"></span>작성 중이에요… 보통 1~3분</div>' : '<p class="muted">브리프를 보내면 여기에 기획안이 와요.</p>') + "</section>";
    }).join("");
    const merged = secs.map(([sec, h]) => esc(h) + " · " + ((ENG.find((x) => x[0] === picks[sec]) || [])[1] || "자동")).join('<span class="muted"> + </span>');
    return '<div class="cadw">' + head + brief + tabs + '<div class="pl-cols' + (one ? " one" : "") + '">' + cols + '</div><div class="pl-merge"><span class="nen">MERGED · 합친 안</span><span>' + merged + '</span><span class="muted pl-mnote">체크한 항목만 페이퍼에 들어갑니다</span></div></div>';
  };
  // 페이퍼 미리보기 — 서버가 만든 디자인 페이지(프리텐다드 · 표지 · 목차 · 문장 · 표 · 타임라인 · 예산 · 스토리보드)를 그대로 보여준다
  function paper(d) {
    const key = [S.cur.id, PL.orient, JSON.stringify(d.picks || {}), Object.keys(d.plans || {}).map((k) => (d.plans[k] && d.plans[k].at) || "").join(",")].join("|");
    if (PL.htmlKey !== key) { PL.htmlKey = key; PL.ver = Date.now(); }
    const src = "/paper?id=" + encodeURIComponent(S.cur.id) + "&o=" + PL.orient + "&c=" + encodeURIComponent((S.settings && S.settings.company) || "") + "&v=" + PL.ver;
    return '<div class="pl-paper pl-fr"><iframe id="plFrame" title="기획서 페이퍼 미리보기" src="' + esc(src) + '"></iframe></div>';
  }
  Object.assign(ACT, {
    plView(d) { PL.view = d.v; render(); },
    plLayout(d) { PL.layout = d.v; render(); },
    plFocus(d) { PL.focus = d.k; PL.fb = ""; render(); },
    plFb(d) { PL.fb = d.k ? d.k + ":" + d.s : ""; render(); setTimeout(() => { const t = $("#plFbText"); if (t) t.focus(); }, 30); },
    async plRevise(d) {
      const t = $("#plFbText"), fb = t ? t.value.trim() : ""; if (!fb) return toast("의견을 적어 주세요.", true);
      try { PL.d = Object.assign(PL.d || {}, await call("plan2:revise", { id: S.cur.id, engine: d.k, section: d.s || "", feedback: fb })); PL.fb = ""; toast("의견을 보냈어요. 고친 안이 오면 여기서 바로 바뀌어요."); } catch (e) { toast(e.message, true); }
      render();
    },
    async plUndo(d) { try { PL.d = Object.assign(PL.d || {}, await call("plan2:undo", { id: S.cur.id, engine: d.k })); } catch (e) { toast(e.message, true); } render(); },
    plOrient(d) { PL.orient = d.v; try { localStorage.setItem("hfPlOrient", d.v); } catch {} render(); },
    async plRun() { const b = $("#plBrief"); const brief = b ? b.value.trim() : ""; PL.d = Object.assign(PL.d || {}, await call("plan2:run", { id: S.cur.id, brief })); toast("세 AI에 기획안을 요청했어요. 오는 대로 여기에 보여요."); render(); },
    async plPick(d) { const pk = Object.assign({}, PL.d.picks || {}); pk[d.s] = pk[d.s] === d.k ? "" : d.k; PL.d.picks = pk; render(); try { await call("plan2:pick", { id: S.cur.id, picks: pk }); } catch {} },
    async plExport(d) { try { const r = await busy("기획서를 " + d.f.toUpperCase() + "로 만드는 중…", () => call("plan2:export", { id: S.cur.id, format: d.f, orient: PL.orient, company: (S.settings && S.settings.company) || "" })); toast("저장했어요: " + r.name); call("shell:show", { target: r.path }).catch(() => {}); } catch (e) { toast("내보내지 못했어요: " + e.message, true); } },
  });
  // 기획안이 도착하면 다시 읽기
  const _ev = window.onServerEvent;
  window.addEventListener("hf-plan2", () => load(true));
  const _render = window.render;
  window.render = function () { const r = _render.apply(this, arguments); if (S.view === "project" && S.tab === "plan2") document.getElementById("main").classList.add("fit"); return r; };
})();
