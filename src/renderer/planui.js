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
  // 고치기용 평문: 문장형은 문장마다 한 줄, 표·목록형은 칸을 ' | '로
  const KEYS = { runorder: ["time", "item", "media"], schedule: ["when", "what"], budget: ["item", "amount"] };
  function edText(sec, v) {
    if (Array.isArray(v)) return v.map((x) => (typeof x === "object" && x ? (KEYS[sec] || Object.keys(x)).map((kk) => x[kk] == null ? "" : String(x[kk])).join(" | ") : String(x))).join("\n");
    return sents(v).join("\n");
  }
  window.plSecText = edText;
  window.tabPlan2 = function () {
    if (!PL.d || PL.pid !== (S.cur && S.cur.id)) { load(); return '<div class="cadw"><div class="card muted">기획 스튜디오를 여는 중…</div></div>'; }
    const d = PL.d, plans = d.plans || {}, picks = d.picks || {}, secs = d.sections || [];
    const head = '<div class="cad-head"><div><span class="nen">PLANNING STUDIO · ' + esc(S.cur.project.name || "") + "</span><h1>" + (PL.view === "paper" ? "③ 기획서" : PL.view === "conti" ? "② 스토리 · 콘티" : "① 안 비교 · 합치기") + "</h1></div>" +
      '<div class="cad-seg" role="tablist"><button role="tab" class="' + (PL.view === "compare" ? "on" : "") + '" data-act="plView" data-v="compare">① 안 비교</button><button role="tab" class="' + (PL.view === "conti" ? "on" : "") + '" data-act="plView" data-v="conti">② 스토리 · 콘티</button><button role="tab" class="' + (PL.view === "paper" ? "on" : "") + '" data-act="plView" data-v="paper">③ 기획서</button></div>' +
      '<div class="cad-hbtn">' + (PL.view === "conti" ? "" : PL.view === "paper" ? (PL.cfg && PL.cfg.theme && PL.cfg.theme !== "company" ? '<button class="btn" data-act="plPaperExport" data-f="html">HTML</button><button class="btn primary" data-act="plPaperExport" data-f="pdf">PDF 내보내기</button>' : ["md", "pptx", "docx"].map((f) => '<button class="btn" data-act="plExport" data-f="' + f + '">' + f.toUpperCase() + "</button>").join("") + '<button class="btn primary" data-act="plExport" data-f="pdf">PDF 내보내기</button>') : '<button class="btn" data-act="plRun">세 AI에 다시 받기</button><button class="btn primary" data-act="plView" data-v="paper">합친 안으로 페이퍼 만들기</button>') + "</div></div>";
    if (PL.view === "conti") { const pid = S.cur.id; setTimeout(() => { const h = document.getElementById("plContiHost"); if (h && window.planDocInline) planDocInline(h, pid); }, 0); return '<div class="cadw pl-contiw">' + head + '<div id="plContiHost" class="pl-conti"><div class="card muted">스토리 · 콘티를 여는 중…</div></div></div>'; }
    if (PL.view === "paper") { if (!PL.cfg) { call("plan2:paperCfg", { id: S.cur.id }).then((c) => { PL.cfg = c; render(); }).catch(() => {}); } return '<div class="cadw">' + head + paperBar() + paper(d) + "</div>"; }
    const brief = '<div class="pl-brief"><div class="nen">세 AI에 같은 내용을 보내요 · 프로젝트 정보는 자동으로 붙어요</div><textarea id="plBrief" rows="2" placeholder="추가로 전할 말만 적어 주세요 (비워 두면 프로젝트 정보만 보내요)">' + esc(d.brief && d.brief !== d.defaultBrief && !/^#\s.*\n-\s*상태:/.test(d.brief) ? d.brief : "") + '</textarea><button class="btn primary" data-act="plRun">세 AI에 보내기</button>' +
      '<div class="pl-att">' + (PL.att || []).map((a, i) => '<span class="pl-chip" title="' + esc(a.rel) + '">' + (a.thumb ? '<img src="' + esc(a.thumb) + '" alt="">' : '<i>' + esc((a.name.split(".").pop() || "").toUpperCase().slice(0, 4)) + "</i>") + "<b>" + esc(a.name) + '</b><button class="pl-x" data-act="plAttDel" data-i="' + i + '" title="빼기">×</button></span>').join("") +
      '<button class="pl-add" data-act="plAttPick" title="자료·사진 추가 — 끌어다 놓거나 Ctrl+V로 붙여넣어도 돼요">＋ 자료 · 사진</button><span class="pl-atth">끌어다 놓기 · Ctrl+V로도 넣을 수 있어요 · 넣은 파일은 프로젝트 자료에도 저장돼요</span></div></div>';
    // 보기 방식: 나란히(넓은 화면) / 한 안씩 크게(좁은 화면 기본) — 한 안씩일 때는 위 탭으로 바꿔 본다
    const mainW = (document.getElementById("main") || {}).clientWidth || 1400;
    const one = PL.layout ? PL.layout === "one" : mainW < 1250;
    const focus = PL.focus || (ENG.find(([k]) => plans[k] && plans[k].data) || ENG[0])[0];
    const zm = PL.zoom || 1;
    const zoomBar = '<div class="pl-zoom"><button data-act="plZoom" data-v="-1" title="작게 (Ctrl+휠)">−</button><button data-act="plZoom" data-v="0" title="100%로">' + Math.round(zm * 100) + '%</button><button data-act="plZoom" data-v="1" title="크게 (Ctrl+휠)">＋</button></div>';
    const tabs = '<div class="pl-lay">' + zoomBar + '<div class="cad-seg">' + '<button class="' + (one ? "" : "on") + '" data-act="plLayout" data-v="side">나란히</button><button class="' + (one ? "on" : "") + '" data-act="plLayout" data-v="one">한 안씩 크게</button></div>' +
      (one ? '<div class="pl-tabs">' + ENG.map(([k, name]) => { const p = plans[k] || {}; return '<button class="' + (k === focus ? "on" : "") + '" data-act="plFocus" data-k="' + k + '">' + name + '<span class="tag ' + (p.status === "완료" ? "ok" : p.status === "실패" ? "bad" : p.status ? "run" : "") + '">' + esc(p.status || "대기") + "</span></button>"; }).join("") + "</div>" : "") + "</div>";
    const cols = ENG.filter(([k]) => !one || k === focus).map(([k, name, sub]) => {
      const p = plans[k] || {}, data = p.data || null;
      const st = p.status ? '<span class="tag ' + (p.status === "완료" ? "ok" : p.status === "실패" ? "bad" : "run") + '">' + esc(p.status) + (p.revised ? " · 수정 " + p.revised : "") + "</span>" : '<span class="tag">대기</span>';
      return '<section class="pl-col"><div class="pl-ch"><b>' + name + '</b><span class="nen">' + sub + "</span>" + st + "</div>" +
        (p.status === "고치는 중" ? '<div class="pl-wait"><span class="spin"></span>의견을 반영해 고치는 중이에요…</div>' : "") +
        (data ? '<div class="pl-title">“' + esc(data.title || "") + '”</div><div class="pl-secs">' + secs.map(([sec, h]) => {
          const on = (picks[sec] || "") === k;
          const fbOpen = PL.fb === k + ":" + sec;
          return '<div class="pl-sec s-' + sec + (on ? " on" : "") + '"><div class="pl-sh"><button class="pl-pick" data-act="plPick" data-s="' + sec + '" data-k="' + k + '" aria-pressed="' + on + '" title="이 항목을 합친 안에 넣기"><span class="pl-ck"></span><span class="pl-sht"><em>' + ({ concept: "CONCEPT", runorder: "RUN ORDER", video: "VISUAL DIRECTION", stage: "STAGE · LED", schedule: "SCHEDULE", budget: "BUDGET" }[sec] || "") + "</em>" + esc(h) + '</span></button><span class="pl-shb"><button class="pl-fbb" data-act="plEdit" data-s="' + sec + '" data-k="' + k + '" title="이 항목 글을 직접 고치기">고치기</button><button class="pl-fbb" data-act="plFb" data-s="' + sec + '" data-k="' + k + '" title="AI에게 의견 주고 다시 받기">의견</button></span></div>' +
            (PL.ed === k + ":" + sec ? '<div class="pl-edx"><textarea id="plEdText" rows="' + Math.min(16, Math.max(4, edText(sec, data[sec]).split("\n").length + 1)) + '">' + esc(edText(sec, data[sec])) + '</textarea><p class="pl-edh">' + (Array.isArray(data[sec]) ? "한 줄에 하나씩 · 칸은 ' | '로 나눠요" : "문장마다 줄을 바꾸면 첫 줄은 요약, 나머지는 항목으로 보여요") + '</p><div class="row end"><button class="btn small ghost" data-act="plEdit" data-s="" data-k="">취소</button><button class="btn small primary" data-act="plEditSave" data-s="' + sec + '" data-k="' + k + '">저장</button></div></div>'
              : '<div class="pl-body" data-act="plEditDbl" data-s="' + sec + '" data-k="' + k + '">' + secBody(sec, data[sec]) + "</div>") +
            (fbOpen ? '<div class="pl-fbx"><textarea id="plFbText" rows="2" placeholder="예) 러닝타임을 60초로 줄이고, 마지막 장면을 더 길게"></textarea><div class="row end"><button class="btn small ghost" data-act="plFb" data-s="" data-k="">취소</button><button class="btn small primary" data-act="plRevise" data-s="' + sec + '" data-k="' + k + '">이 의견으로 고쳐 받기</button></div></div>' : "") + "</div>";
        }).join("") + "</div>" +
        '<div class="pl-cfoot">' + (PL.fb === k + ":*" ? '<div class="pl-fbx"><textarea id="plFbText" rows="3" placeholder="이 안 전체에 대한 의견을 적어 주세요"></textarea><div class="row end"><button class="btn small ghost" data-act="plFb" data-s="" data-k="">취소</button><button class="btn small primary" data-act="plRevise" data-s="" data-k="' + k + '">이 의견으로 고쳐 받기</button></div></div>' : '<button class="btn small" data-act="plFb" data-s="*" data-k="' + k + '">이 안 전체에 의견 주기</button>' + ((p.history || []).length ? '<button class="btn small ghost" data-act="plUndo" data-k="' + k + '">이전 안으로</button>' : "")) + (p.error ? '<p class="pl-err">' + esc(p.error) + "</p>" : "") + "</div>" : p.status === "실패" ? '<p class="pl-err">' + esc(p.error || "실패") + "</p>" : p.status ? '<div class="pl-wait"><span class="spin"></span>작성 중이에요… 보통 1~3분</div>' : '<p class="muted">브리프를 보내면 여기에 기획안이 와요.</p>') + "</section>";
    }).join("");
    const merged = secs.map(([sec, h]) => esc(h) + " · " + ((ENG.find((x) => x[0] === picks[sec]) || [])[1] || "자동")).join('<span class="muted"> + </span>');
    return '<div class="cadw">' + head + brief + tabs + '<div class="pl-cols' + (one ? " one" : "") + '" id="plCols" data-zoom="' + zm + '">' + cols + '</div><div class="pl-merge"><span class="nen">MERGED · 합친 안</span><span>' + merged + '</span><span class="muted pl-mnote">체크한 항목만 페이퍼에 들어갑니다</span></div></div>';
  };
  // 페이퍼 미리보기 — 서버가 만든 디자인 페이지(프리텐다드 · 표지 · 목차 · 문장 · 표 · 타임라인 · 예산 · 스토리보드)를 그대로 보여준다
  // 페이퍼 스튜디오 도구줄: 디자인 · 폰트 · 포인트 색 · 로고 · 글 고치기 · AI 디자인 · 장별 배치
  function paperBar() {
    const c = PL.cfg; if (!c) return '<div class="ps-bar muted">디자인을 불러오는 중…</div>';
    const th = c.theme || "mono", fonts = c.fonts || [];
    const fsel = (key, cur, ph) => '<select class="ps-sel" data-ps="' + key + '">' + (ph ? '<option value="">' + ph + "</option>" : "") + fonts.map((f) => '<option value="' + f.id + '"' + (f.id === cur ? " selected" : "") + ">" + esc(f.name) + "</option>").join("") + "</select>";
    const lay = PL.page != null && th !== "company" ? '<div class="ps-lay"><span>' + (Number(PL.page) + 1) + "번째 장 배치</span>" + Object.entries(c.layoutNames || {}).map(([k, v]) => '<button class="' + ((c.layouts || {})[PL.page] === k || (!(c.layouts || {})[PL.page] && PL.pageLay === k) ? "on" : "") + '" data-act="plPaperLay" data-v="' + k + '">' + esc(v) + "</button>").join("") + "</div>" : "";
    return '<div class="ps-bar"><div class="ps-themes">' + (c.themes || []).map((t) => '<button class="ps-th' + (t.id === th ? " on" : "") + '" data-act="plPaperTheme" data-v="' + t.id + '" title="' + esc(t.desc) + '"><svg class="ps-mini" viewBox="0 0 100 56" aria-hidden="true"><rect width="100" height="56" rx="4" fill="' + esc(t.bg) + '"/><rect x="8" y="9" width="16" height="3" rx="1" fill="' + esc(t.accent) + '"/><rect x="8" y="17" width="58" height="6" rx="1.5" fill="' + esc(t.ink) + '"/><rect x="8" y="27" width="42" height="2.4" rx="1" fill="' + esc(t.ink) + '" opacity=".45"/><rect x="8" y="32" width="48" height="2.4" rx="1" fill="' + esc(t.ink) + '" opacity=".45"/><rect x="62" y="30" width="30" height="18" rx="2" fill="' + esc(t.accent) + '" opacity=".35"/></svg><b>' + esc(t.name) + "</b></button>").join("") + "</div>" +
      (th === "company" ? '<p class="ps-note">회사 양식은 PPT 양식 그대로예요. 다른 디자인을 고르면 폰트·색·배치·로고·글을 바꿀 수 있어요.</p>' :
      '<div class="ps-row"><label>제목 폰트' + fsel("font", c.font || "", "디자인 기본") + "</label><label>본문 폰트" + fsel("bodyFont", c.bodyFont || "", "제목과 같게") + '</label><label>포인트 색<input type="color" data-ps="accent" value="' + esc(c.accent || "#2f5bff") + '"></label>' +
        '<button class="btn small" data-act="plPaperLogo">' + (c.logo ? "로고 바꾸기" : "로고 넣기") + "</button>" + (c.logo ? '<button class="btn small ghost" data-act="plPaperLogoClear">로고 빼기</button>' : "") +
        '<button class="btn small' + (PL.editing ? " primary" : "") + '" data-act="plPaperEditMode">' + (PL.editing ? "글 고치는 중 — 끄기" : "글 바로 고치기") + "</button>" +
        '<button class="btn small primary" data-act="plPaperAi" title="AI가 내용에 맞게 디자인·폰트·색·장마다 배치를 골라요">AI 디자인</button>' + (Object.keys(c.edits || {}).length ? '<button class="btn small ghost" data-act="plPaperReset">고친 글 되돌리기</button>' : "") + "</div>" +
        (c.aiWhy ? '<p class="ps-note">AI: ' + esc(c.aiWhy) + "</p>" : "") + lay) + "</div>";
  }
  function paper(d) {
    const key = [S.cur.id, PL.orient, JSON.stringify(d.picks || {}), Object.keys(d.plans || {}).map((k) => (d.plans[k] && d.plans[k].at) || "").join(",")].join("|");
    if (PL.htmlKey !== key) { PL.htmlKey = key; PL.ver = Date.now(); }
    const src = "/paper?id=" + encodeURIComponent(S.cur.id) + "&o=" + PL.orient + "&c=" + "&e=1&v=" + PL.ver + "_" + (PL.cfgVer || 0);
    return '<div class="pl-paper pl-fr"><iframe id="plFrame" title="기획서 페이퍼 미리보기" src="' + esc(src) + '"></iframe></div>';
  }
  Object.assign(ACT, {
    plView(d) { PL.view = d.v; render(); },
    async plPaperTheme(d) { await psSet({ theme: d.v }); },
    async plPaperLay(d) { await psSet({ layout: { i: PL.page, v: d.v } }); PL.pageLay = d.v; },
    async plPaperReset() { await psSet({ resetEdits: true }); },
    plPaperEditMode() { PL.editing = !PL.editing; const f = $("#plFrame"); if (f && f.contentWindow) f.contentWindow.postMessage({ type: "paper-edit", on: PL.editing }, "*"); render(); },
    async plPaperLogo() { const f = await call("dialog:pickApp", { title: "로고 이미지 고르기 (PNG · SVG · JPG)" }).catch(() => null); if (!f) return; try { PL.cfg = Object.assign(PL.cfg, await call("plan2:paperLogo", { id: S.cur.id, file: f })); PL.cfgVer = Date.now(); render(); } catch (e) { toast(e.message, true); } },
    async plPaperLogoClear() { PL.cfg = Object.assign(PL.cfg, await call("plan2:paperLogo", { id: S.cur.id, clear: true })); PL.cfgVer = Date.now(); render(); },
    async plPaperAi() { try { const c = await busy("AI가 내용을 보고 디자인·폰트·배치를 고르는 중이에요…", () => call("plan2:paperAi", { id: S.cur.id })); PL.cfg = Object.assign(PL.cfg || {}, c); PL.cfgVer = Date.now(); toast("AI가 디자인을 골랐어요. 마음에 안 드는 장은 눌러서 배치를 바꿀 수 있어요."); render(); } catch (e) { toast("AI 디자인을 하지 못했어요: " + (e.message || e), true); } },
    async plPaperExport(d) { try { const r = await busy("기획서를 " + d.f.toUpperCase() + "로 만드는 중…", () => call("plan2:paperExport", { id: S.cur.id, format: d.f })); toast("저장했어요: " + r.name); call("shell:show", { target: r.path }).catch(() => {}); } catch (e) { toast("내보내지 못했어요: " + e.message, true); } },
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
    plZoom(d) { const v = Number(d.v); PL.zoom = v === 0 ? 1 : Math.max(0.7, Math.min(2, Math.round(((PL.zoom || 1) + v * 0.1) * 10) / 10)); try { localStorage.setItem("hfPlZoom", PL.zoom); } catch {} render(); },
    plEdit(d) { PL.ed = d.s ? d.k + ":" + d.s : null; render(); setTimeout(() => { const t = $("#plEdText"); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }, 30); },
    plEditDbl() {},
    async plEditSave(d) {
      const t = $("#plEdText"); if (!t) return;
      try { PL.d = Object.assign(PL.d || {}, await call("plan2:editSection", { id: S.cur.id, engine: d.k, section: d.s, text: t.value })); PL.ed = null; toast("고쳤어요. (AI 다시 받기 전 안은 '이전 안으로'로 되돌릴 수 있어요)"); render(); } catch (e) { toast(e.message, true); }
    },
    async plAttPick() { const ps = await pickUpload("*/*", true); if (ps && ps.length) await plAddPaths(ps.map((p) => ({ path: p, name: String(p).split(/[\\/]/).pop() }))); },
    plAttDel(d) { (PL.att || []).splice(Number(d.i), 1); render(); },
    async plRun() { const b = $("#plBrief"); const brief = b ? b.value.trim() : ""; PL.d = Object.assign(PL.d || {}, await call("plan2:run", { id: S.cur.id, brief, files: (PL.att || []).map((a) => a.rel) })); toast("세 AI에 기획안을 요청했어요. 오는 대로 여기에 보여요."); render(); },
    async plPick(d) { const pk = Object.assign({}, PL.d.picks || {}); pk[d.s] = pk[d.s] === d.k ? "" : d.k; PL.d.picks = pk; render(); try { await call("plan2:pick", { id: S.cur.id, picks: pk }); } catch {} },
    async plExport(d) { try { const r = await busy("기획서를 " + d.f.toUpperCase() + "로 만드는 중…", () => call("plan2:export", { id: S.cur.id, format: d.f, orient: PL.orient, company: (PL.cfg && PL.cfg.company) || "" })); toast("저장했어요: " + r.name); call("shell:show", { target: r.path }).catch(() => {}); } catch (e) { toast("내보내지 못했어요: " + e.message, true); } },
  });
  async function psSet(patch) { try { PL.cfg = Object.assign(PL.cfg || {}, await call("plan2:paperSet", { id: S.cur.id, patch })); PL.cfgVer = Date.now(); render(); } catch (e) { toast(e.message, true); } }
  document.addEventListener("change", (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.ps || !S.cur) return; psSet({ [t.dataset.ps]: t.value }); });
  // 페이퍼 안에서 고친 글·누른 장·로고
  window.addEventListener("message", async (e) => {
    const m = e.data || {}; if (!S.cur || PL.view !== "paper") return;
    if (m.type === "paper-text") { try { PL.cfg = Object.assign(PL.cfg || {}, await call("plan2:paperEdit", { id: S.cur.id, key: m.key, text: m.text })); } catch (er) { toast(er.message, true); } }
    if (m.type === "paper-page") { if (String(PL.page) !== String(m.i)) { PL.page = m.i; PL.pageLay = m.lay; const b = document.querySelector(".ps-bar"); if (b) b.outerHTML = paperBar(); } }
    if (m.type === "paper-logo") ACT.plPaperLogo();
    if (m.type === "paper-style") { try { const c = await call("plan2:paperStyle", { id: S.cur.id, key: m.key, st: m.st }); PL.cfg = Object.assign(PL.cfg || {}, { styles: c.styles }); } catch (er) { toast(er.message, true); } }
  });
  // 기획안이 도착하면 다시 읽기
  const _ev = window.onServerEvent;
  window.addEventListener("hf-plan2", () => { load(true); if (PL.view === "conti") { const h = document.getElementById("plContiHost"); if (h && window.planDocInline) planDocInline(h, S.cur && S.cur.id, true); } });
  const _render = window.render;
  window.render = function () {
    const r = _render.apply(this, arguments);
    if (S.view === "project" && S.tab === "plan2") {
      document.getElementById("main").classList.add("fit");
      // 페이퍼를 다시 불러와도 보던 장·글 고치기 상태를 그대로
      const f = document.getElementById("plFrame");
      if (f && !f.dataset.hook) { f.dataset.hook = "1"; f.addEventListener("load", () => { try { if (PL.editing) f.contentWindow.postMessage({ type: "paper-edit", on: true }, "*"); if (PL.page != null) f.contentWindow.postMessage({ type: "paper-scroll", i: PL.page }, "*"); } catch {} }); }
    }
    return r;
  };
})();

// ---------- 기획 스튜디오: 자료·사진 첨부 (버튼 · 끌어다 놓기 · Ctrl+V) ----------
// 넣은 파일은 프로젝트에 저장(그림 → 레퍼런스, 문서 → 00_자료)하고, 세 AI에 보낼 때 함께 전달한다
async function plAddPaths(items) {
  if (!S.cur) return;
  const r = await call("project:addMaterials", { id: S.cur.id, paths: items.map((x) => x.path) });
  const saved = [].concat((r && r.refs) || [], (r && r.materials) || []);
  PL.att = PL.att || [];
  items.forEach((x, i) => {
    const sp = saved.find((p) => String(p).split(/[\\/]/).pop() === x.name) || saved[i] || x.path;
    const base = String(sp).split(/[\\/]/).pop(), img = /\.(png|jpe?g|webp|gif)$/i.test(base);
    const rel = (img ? "레퍼런스/" : "00_자료/") + base;
    if (!PL.att.some((a) => a.rel === rel)) PL.att.push({ name: base, rel, thumb: x.thumb || "" });
  });
  render(); toast("자료 " + items.length + "개를 넣었어요. 세 AI에 보낼 때 함께 전달돼요.");
}
async function plAddFiles(files) {
  const st = () => { const d = new Date(), t = (n) => String(n).padStart(2, "0"); return t(d.getHours()) + t(d.getMinutes()) + t(d.getSeconds()); };
  const items = [];
  await busy("자료를 넣는 중…", async () => {
    for (let i = 0; i < files.length && i < 20; i++) {
      const f = files[i], name = f.name && !/^image\.(png|jpe?g)$/i.test(f.name) ? f.name : "붙여넣기_" + st() + (i ? "_" + (i + 1) : "") + ".png";
      const p = await upload(f, name);
      items.push({ path: p, name, thumb: /^image\//.test(f.type || "") ? URL.createObjectURL(f) : "" });
    }
  });
  if (items.length) await plAddPaths(items);
}
const plHere = (t) => S.view === "project" && S.tab === "plan2" && PL.view !== "paper" && t && t.closest && t.closest(".pl-brief, .pl-cols, .cadw");
document.addEventListener("paste", (e) => {
  if (!plHere(e.target) && !plHere(document.activeElement)) return;
  const dt = e.clipboardData; if (!dt) return;
  const files = [...(dt.files || [])].concat([...(dt.items || [])].filter((x) => x.kind === "file").map((x) => x.getAsFile()).filter(Boolean));
  const uniq = []; const seen = new Set(); for (const f of files) { const k = f.name + "|" + f.size; if (!seen.has(k)) { seen.add(k); uniq.push(f); } }
  if (!uniq.length) return; // 글자만 붙여넣으면 그대로
  e.preventDefault(); e.stopImmediatePropagation(); plAddFiles(uniq);
}, true);
document.addEventListener("dragover", (e) => { const b = plHere(e.target) && document.querySelector(".pl-brief"); if (!b) return; e.preventDefault(); b.classList.add("drop"); }, true);
document.addEventListener("dragleave", (e) => { const b = document.querySelector(".pl-brief.drop"); if (b && !b.contains(e.relatedTarget)) b.classList.remove("drop"); }, true);
document.addEventListener("drop", (e) => {
  if (!plHere(e.target)) return;
  const b = document.querySelector(".pl-brief"); if (b) b.classList.remove("drop");
  const files = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (!files.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); plAddFiles(files);
}, true);

// 기획 스튜디오: 글 영역 위에서 Ctrl(맥 ⌘)+휠 = 확대·축소 (글자와 줄바꿈이 함께 커짐), 본문 더블클릭 = 바로 고치기
(function () {
  try { const z = Number(localStorage.getItem("hfPlZoom")); if (z > 0) window.PL.zoom = z; } catch {}
  document.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return; const c = e.target.closest && e.target.closest("#plCols"); if (!c) return;
    e.preventDefault(); e.stopPropagation();
    window.PL.zoom = Math.max(0.7, Math.min(2, Math.round(((window.PL.zoom || 1) + (e.deltaY < 0 ? 0.1 : -0.1)) * 10) / 10));
    c.style.zoom = window.PL.zoom; const b = document.querySelector('.pl-zoom [data-v="0"]'); if (b) b.textContent = Math.round(window.PL.zoom * 100) + "%";
    try { localStorage.setItem("hfPlZoom", window.PL.zoom); } catch {}
  }, { passive: false, capture: true });
  document.addEventListener("dblclick", (e) => { const b = e.target.closest && e.target.closest(".pl-body[data-s]"); if (!b) return; ACT.plEdit({ s: b.dataset.s, k: b.dataset.k }); });
  // 렌더 뒤 확대 배율 다시 적용 (CSP 때문에 style 속성 대신 JS로)
  new MutationObserver(() => { const c = document.getElementById("plCols"); if (c && String(c.style.zoom) !== String(window.PL.zoom || 1)) c.style.zoom = window.PL.zoom || 1; }).observe(document.body, { childList: true, subtree: true });
})();
