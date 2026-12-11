// ---------- 영상 만들기 (Flow · Veo 3.1 Lite / Runway · Unlimited) + Gemini·Runway 연결 카드 ----------
// 후보·채택 이미지를 시작 컷으로 영상 클립을 만든다. 생성은 확인창에서 승인해야만 시작된다 (한 번에 하나씩).
// 결과는 프로젝트의 03_video 폴더에 저장되고 채택 컷 화면 아래 '영상'에 모인다.
const VID_MODELS = [
  { id: "Veo 3.1 Lite", desc: "기본 · 8초 · 크레딧 적게", def: true },
  { id: "Omni 1.2 Flash", desc: "Gemini Omni · 4초 · 빠름" },
];
const allVideos = () => G().items.flatMap((it) => (it.videos || []).map((v) => ({ it, v })));
const vidRunning = () => !!(G().video && G().video.running);

// ---------- 진행 단계: Gemini · Runway 카드 ----------
function sitesCards() {
  const s = GEN.sites, p = GEN.planner;
  if (!s && !GEN.sitesLoading) { GEN.sitesLoading = true; ACT.genSitesCheck(true); }
  const gm = (s && s.gemini) || null, rw = (s && s.runway) || null;
  const st = (x) => !x ? ["확인 중", ""] : window.siteState(x);
  const eng = (p && p.engine) || "claude";
  const gState = st(gm);
  const gemCard = '<div class="card svc"><div class="svh"><span class="dot ' + gState[1] + '"></span><div class="grow"><div class="cn">Gemini</div><div class="muted">기획 · 이미지 생성(Gemini 앱) · 내 구글 구독</div></div>' + pill(gState[0], gState[1]) + "</div>" +
    '<div class="svb"><p class="muted">Flow와 같은 전용 크롬 창에 Gemini 탭을 열어 씁니다. 처음 한 번 그 탭에서 구글 로그인만 하면 됩니다. API 요금은 따로 들지 않습니다.</p></div>' +
    '<div class="svf">' + btn("Gemini 열기", "genGeminiOpen", { ic: "arrow" }) + btn("점검", "genGeminiCheck", { cls: "small", title: "질문·생성 없이 로그인·입력칸·업로드 버튼을 확인합니다" }) +
    (eng === "gemini" ? pill("기획 담당", "run") : btn("기획 담당으로 쓰기", "genEngine", { cls: "small", data: { e: "gemini" } })) + "</div></div>";
  const rState = !rw ? ["확인 중", ""] : rw.open && rw.running && !rw.error ? (rw.signIn ? ["로그인 필요", "warn"] : rw.unlimited ? ["Unlimited 켜짐", "ok"] : ["로그인됨 · Unlimited 확인", ""]) : st(rw);
  const want = (s && s.runwayModel) || "";
  const rwCard = '<div class="card svc"><div class="svh"><span class="dot ' + rState[1] + '"></span><div class="grow"><div class="cn">Runway</div><div class="muted">영상 · 이미지 · Unlimited(Explore) 모드 전용</div></div>' + pill(rState[0], rState[1]) + "</div>" +
    '<div class="svb">' + (rw && rw.model ? '<div class="kvl"><span>화면의 모델</span><code>' + esc(rw.model) + "</code></div>" : "") +
    ["video", "image"].map((k) => {
      const ses = ((s && s.runwaySession) || {})[k], key = "runway:" + k, ml = (MODEL_CACHE[key] && MODEL_CACHE[key].list) || [];
      const cur = k === "image" ? (s && s.runwayImageModel) || "" : want, lab = k === "image" ? "이미지" : "영상";
      if (!MODEL_CACHE[key] && !GEN["rwLoading" + k]) { GEN["rwLoading" + k] = true; call("runway:models", { kind: k }).then((r) => { MODEL_CACHE[key] = r; render(); }).catch(() => { MODEL_CACHE[key] = { list: [], at: 0 }; }).finally(() => { GEN["rwLoading" + k] = false; }); }
      return '<div class="rwsec"><div class="rwsh"><b>' + lab + ' 만들 세션</b>' + (ses ? '<code title="' + esc(ses.url || "") + '">' + esc((ses.title || ses.url || "").slice(0, 40)) + "</code>" : '<span class="muted">지정 안 됨</span>') +
        btn(ses ? "바꾸기" : "세션 지정", "genRunwaySession", { cls: "small" + (ses ? " ghost" : " primary"), data: { k } }) + (ses ? btn("풀기", "genRunwayUnpin", { cls: "small ghost", data: { k } }) : "") + "</div>" +
        '<div class="mdlpick"><span class="mdlh">' + lab + " 모델 — 고른 모델로 바꿔서 만들어요</span>" +
        ml.map((m) => '<button class="mdl' + (m.name === (cur || (k === "image" ? "Gen-4 Image" : "Gen-4.5")) ? " on" : "") + '" data-act="genRunwayPick" data-k="' + k + '" data-m="' + esc(m.name) + '"><b>' + esc(m.name) + "</b><span>" + esc(m.desc || " ") + "</span></button>").join("") +
        (MODEL_CACHE[key] && MODEL_CACHE[key].builtin ? '<span class="mdlnote">Runway 공식 모델 목록이에요. [모델 목록 읽기]를 누르면 내 Runway 화면의 목록으로 바꿔요.</span>' : "") + "</div>" +
        btn(lab + " 모델 목록 읽기", "genRunwayModels", { cls: "small ghost", data: { k } }) + "</div>";
    }).join("") +
    '<p class="muted">크레딧 모드로는 절대 생성하지 않습니다. Unlimited 스위치가 꺼져 있으면 켜 보고, 그래도 확인이 안 되거나 생성 버튼에 크레딧 숫자가 보이면 멈춥니다.</p></div>' +
    '<div class="svf">' + btn("Runway 열기", "genRunwayOpen", { ic: "arrow" }) + btn("점검", "genRunwayCheck", { cls: "small", title: "생성 없이 로그인·Unlimited·모델·버튼을 확인합니다" }) + "</div></div>";
  const hs = (s && s.higgsfield) || null;
  const hState = !hs ? ["확인 중", ""] : hs.signIn ? ["로그인 필요", "warn"] : hs.open && hs.running && !hs.error ? (hs.balance != null ? [hs.balance.toLocaleString() + " 크레딧", hs.balance < 2500 ? "warn" : "ok"] : ["로그인됨", "ok"]) : st(hs);
  const hfCard = '<div class="card svc"><div class="svh"><span class="dot ' + hState[1] + '"></span><div class="grow"><div class="cn">Higgsfield</div><div class="muted">이미지 · 영상 · 웹 구독 크레딧 · 모든 모델</div></div>' + pill(hState[0], hState[1]) + "</div>" +
    '<div class="svb">' + (hs && hs.model ? '<div class="kvl"><span>화면의 모델</span><code>' + esc(hs.model) + "</code></div>" : "") +
    '<p class="muted">전용 크롬 창의 Higgsfield 탭을 씁니다. 처음 한 번 그 탭에서 로그인만 하면 됩니다. 생성 전에 화면의 Generate 버튼 크레딧과 잔액을 읽어 보여 주고, 승인해야 만듭니다. 생성 전에 쓸 크레딧과 남은 크레딧을 먼저 보여 드려요.</p></div>' +
    '<div class="svf">' + btn("Higgsfield 열기", "genHfOpen", { ic: "arrow" }) + btn("영상 모델 목록 읽기", "genHfModels", { cls: "small", data: { k: "video" }, title: "생성 없이 모델 목록만 읽어요" }) + btn("이미지 모델 목록 읽기", "genHfModels", { cls: "small ghost", data: { k: "image" }, title: "생성 없이 모델 목록만 읽어요" }) + "</div></div>";
  const chk = GEN.siteCheck;
  const chkHtml = chk ? '<div class="card checks"><div class="muted">' + esc(chk.name) + " 점검 · " + esc(chk.at || "") + "</div>" + chk.checks.map((c) => '<div class="ck ' + (c.ok ? "ok" : "bad") + '">' + (c.ok ? ico("check") : ico("x")) + "<b>" + esc(c.name) + "</b><span>" + esc(c.detail || "") + "</span></div>").join("") + "</div>" : "";
  return '<div class="sect"><h2>Gemini · Runway · Higgsfield</h2><div class="two">' + gemCard + rwCard + hfCard + "</div>" + chkHtml + "</div>";
}

// ---------- 채택 컷 화면 아래: 영상 ----------
function videoCard(it, v) {
  return '<div class="vcard' + (v.aFile ? " a" : v.liked ? " liked" : "") + '">' +
    (v.url ? '<video class="vplay" controls preload="metadata" src="' + esc(v.aUrl || v.url) + '"></video>' : '<div class="vplay muted">파일 없음</div>') +
    '<div class="vb"><div class="st1">' + esc(it.title) + "</div>" +
    '<div class="muted">' + esc(v.model || "") + " · " + esc(typeof shortAt === "function" ? shortAt(v.at) : (v.at || "")) + "</div>" +
    '<code class="zp vpr">' + esc(v.prompt || "") + "</code>" +
    (v.check && !v.check.skipped ? '<div class="vchk ' + (v.check.ok ? "ok" : "no") + '" title="' + esc((v.check.issues || []).join("\n") || v.check.note || "") + '">' + (v.check.ok ? "AI 검수 통과" : "AI 검수 탈락 · " + esc((v.check.issues || [])[0] || "디렉션과 다름")) + "</div>" : "") +
    (v.aFile ? '<div class="files"><span>' + ico("check") + esc(v.aFile) + "</span></div>" : "") +
    '<div class="row">' +
    '<button class="ib' + (v.liked ? " on" : "") + '" data-act="genVidLike" data-item="' + it.id + '" data-vid="' + esc(v.id) + '" title="좋음">' + ico("thumb") + "</button>" +
    (v.aFile ? '<button class="ib a on" data-act="genShow" data-path="' + esc(projPath("03_video", v.aFile)) + '" title="채택 영상 파일 위치">' + ico("heart") + "</button>"
      : '<button class="ib a" data-act="genVidPick" data-item="' + it.id + '" data-vid="' + esc(v.id) + '" title="채택 영상으로 확정' + (v.tool === "flow" ? " — Flow 하트 + 1080p 다운로드" : "") + '">' + ico("heart") + "</button>") +
    (v.tool === "flow" ? btn("Runway로 다시", "genVidRedo", { cls: "small ghost", data: { item: it.id, vid: v.id }, title: "같은 시작 이미지로 Runway(Unlimited)에서 다시 만듭니다" }) : btn("다시 만들기", "genVidRedo", { cls: "small ghost", data: { item: it.id, vid: v.id } })) +
    btn("파일 위치", "genShow", { cls: "small ghost", data: { path: projPath("03_video", v.file) } }) +
    '<button class="ib del" data-act="genVidDel" data-item="' + it.id + '" data-vid="' + esc(v.id) + '" title="삭제 — 03_video/_휴지통으로">' + ico("trash") + "</button>" +
    "</div></div></div>";
}
function videoSection() {
  const vs = allVideos().slice().reverse();
  const running = vidRunning();
  return '<div class="sect"><div class="sh"><h2>영상 <span class="muted">' + vs.length + "개 · 03_video 폴더</span></h2>" +
    (running ? btn("영상 중지", "genVidStop", { ic: "stop", cls: "small danger" }) : btn("채택 컷 모두 영상으로", "genVideoAll", { ic: "film", cls: "small", title: "아직 영상이 없는 채택 컷을 한 번에" })) + "</div>" +
    (running ? '<div class="card nowc"><div class="nwh"><span class="spin"></span><b>영상 만드는 중</b>' + (GEN.progress ? '<span class="muted">' + GEN.progress.n + " / " + GEN.progress.total + "</span>" : "") + "</div></div>" : "") +
    (vs.length ? '<div class="vgrid">' + vs.map(({ it, v }) => videoCard(it, v)).join("") + "</div>"
      : '<div class="card muted">후보나 채택 컷 카드의 ' + ico("film") + " 버튼을 누르면 그 이미지를 시작 컷으로 영상을 만듭니다. 기본은 Flow · Veo 3.1 Lite, 잘 안 나온 컷은 Runway로 다시 만들 수 있습니다.</div>") + "</div>";
}

// ---------- 확인창 ----------
function genVideoDialog(targets, opts) {
  opts = opts || {};
  return new Promise((resolve) => {
    let tool = opts.tool || (S.settings && S.settings.vidTool) || "flow";
    let model = VID_MODELS.some((x) => x.id === (S.settings && S.settings.videoModel)) ? S.settings.videoModel : VID_MODELS[0].id;
    let vcount = [1, 2, 4].includes(Number(S.settings && S.settings.videoCount)) ? Number(S.settings.videoCount) : 1;
    let vretry = S.settings && S.settings.videoRetry != null && S.settings.videoRetry !== "" ? Number(S.settings.videoRetry) : 3;
    const rwModel0 = (GEN.sites && GEN.sites.runwayModel) || "", rwModel = /^(keyframes|references|edit|extend|multishot|audio|auto)$/i.test(rwModel0) ? "" : rwModel0;
    const shared = targets.length === 1 ? (targets[0].prompt || "") : "";
    const rows = targets.map((t, i) => '<div class="vrow">' + (t.img ? '<img src="' + esc(t.img) + '" alt="">' : "") + '<div class="vrowb"><div class="vrowt"><span class="muted">' + String(i + 1).padStart(2, "0") + "</span> <b>" + esc(t.title || "컷") + "</b></div>" +
      (targets.length > 1 ? '<textarea class="vpEach" data-i="' + i + '" rows="2" placeholder="움직임 프롬프트(영어) — 비우면 아래 공통 프롬프트">' + esc(t.prompt || "") + "</textarea>" : "") + "</div></div>").join("");
    const m = dialogBox("<h2>영상을 만들까요?</h2>" +
      '<div class="tsum" id="vSum"></div><div class="tsel" id="vSel">' +
      '<div class="toolpick"><button class="tp' + (tool === "flow" ? " on" : "") + '" data-tool="flow"><b>Google Flow</b><span id="vFlowSub">' + esc(model + (vcount > 1 ? " · 장면당 " + vcount + "개" : "")) + "</span></button>" +
      '<button class="tp' + (tool === "runway" ? " on" : "") + '" data-tool="runway"><b>Runway</b><span id="vRwSub">Unlimited 모드 · ' + esc(rwModel || "Seedance 2.5") + "</span></button>" +
      '<button class="tp' + (tool === "higgsfield" ? " on" : "") + '" data-tool="higgsfield"><b>Higgsfield</b><span>웹 구독 크레딧 · 모든 모델</span></button></div>' +
      '<div class="hfdur hidden" id="vDurRow"><span class="mdlh">길이</span><select id="vDur"><option value="">화면 설정</option><option>3</option><option>4</option><option>5</option><option>6</option><option>8</option><option>10</option><option>12</option><option>15</option></select><span class="muted small">초 · 모델이 지원하는 길이만 맞춰져요</span></div>' +
      '<div class="rwses hidden" id="vRwSes"></div><div class="mdlpick" id="vModels"></div></div><p class="sub" id="vNote"></p>' +
      '<div class="gwhere" id="vWhere">' + (window.flowWinHtml ? flowWinHtml() : "") + "</div>" +
      '<label class="f"><span>' + (targets.length > 1 ? "공통 " : "") + '움직임 프롬프트 (영어 · 카메라와 움직임 위주로 짧게)</span><textarea id="vPrompt" rows="3" placeholder="slow push-in, petals drifting, soft light flicker">' + esc(shared) + "</textarea></label>" +
      '<div class="vrows">' + rows + "</div>" +
      '<div class="row end"><button class="btn" id="vNo">취소</button><button class="btn primary" id="vYes">' + ico("play") + "영상 만들기 · " + targets.length + "개</button></div>", "wide");
    let rwPick = rwModel, hfp = null, rwp = null;
    // Runway: 어느 세션에서 만들지 고른다 (왼쪽 Recents 목록 · 새 세션)
    const RS = { list: null, cur: (GEN.sites && GEN.sites.runwaySession && GEN.sites.runwaySession.video) || null, busy: "", err: "" };
    const rwSes = () => {
      const box = $("#vRwSes", m); if (!box) return;
      const cur = RS.cur, list = RS.list || [];
      box.innerHTML = '<div class="rwses-h"><b>Runway 세션</b><span>영상을 만들 세션 — 결과도 그 세션에 쌓여요</span>' +
        '<button class="btn small ghost" data-rs="reload">' + (RS.busy === "list" ? "읽는 중…" : "목록 새로 읽기") + '</button><button class="btn small" data-rs="new">' + (RS.busy === "new" ? "만드는 중…" : "+ 새 세션") + "</button></div>" +
        (RS.err ? '<p class="mp-why">' + esc(RS.err) + "</p>" : "") +
        '<div class="rwses-list">' + (list.length ? list.slice(0, 24).map((x) => '<button class="rws' + (cur && cur.url && cur.url.includes(x.id) ? " on" : "") + '" data-id="' + esc(x.id) + '">' + '<i>' + esc((x.title || "?").trim().charAt(0)) + '</i>' + "<b>" + esc(x.title) + "</b></button>").join("")
          : cur ? '<button class="rws on"><i></i><b>' + esc(cur.title || "지정한 세션") + "</b></button>" : '<span class="muted">' + (RS.busy === "list" ? "Runway에서 세션 목록을 읽는 중…" : "세션 목록을 읽지 못했어요. [목록 새로 읽기]를 누르거나 [+ 새 세션]으로 만들어요.") + "</span>") + "</div>";
      box.querySelectorAll(".rws[data-id]").forEach((b) => (b.onclick = async () => { const x = list.find((y) => y.id === b.dataset.id); if (!x) return; try { RS.cur = await call("runway:setSession", { kind: "video", url: x.url, title: x.title }); if (GEN.sites) { GEN.sites.runwaySession = Object.assign({}, GEN.sites.runwaySession || {}, { video: RS.cur }); } RS.err = ""; } catch (e) { RS.err = e.message; } rwSes(); yesState(); }));
      box.querySelector('[data-rs="reload"]').onclick = () => loadSes();
      box.querySelector('[data-rs="new"]').onclick = async () => { RS.busy = "new"; RS.err = ""; rwSes(); try { const x = await call("runway:newSession"); RS.cur = { url: x.url, title: x.title }; if (GEN.sites) GEN.sites.runwaySession = Object.assign({}, GEN.sites.runwaySession || {}, { video: RS.cur }); RS.busy = ""; await loadSes(); } catch (e) { RS.err = e.message; RS.busy = ""; rwSes(); } yesState(); };
    };
    const loadSes = async () => { RS.busy = "list"; RS.err = ""; rwSes(); try { const r = await call("runway:sessions"); RS.list = r.list || []; if (r.current) RS.cur = r.current; } catch (e) { RS.err = e.message; } RS.busy = ""; rwSes(); yesState(); };
    const yesState = () => { const y = $("#vYes", m); if (!y) return; const isHf = tool === "higgsfield", est = isHf && hfp ? hfp.est : null;
      const noWin = tool === "flow" && !G().flowUrl;
      const noSes = tool === "runway" && !(RS.cur && RS.cur.url);
      y.disabled = noWin || noSes || (isHf && (!hfp || !hfp.model || (hfp.busy) || (est && !est.ok)));
      y.title = noWin ? "이 프로젝트의 Flow 생성 창을 먼저 정해 주세요" : noSes ? "Runway 세션을 먼저 고르세요" : isHf && (!hfp || !hfp.model) ? "Higgsfield 모델을 고르세요" : "";
      if (!y.dataset.base) y.dataset.base = y.innerHTML;
      y.innerHTML = noSes ? "위에서 Runway 세션을 먼저 고르세요" : isHf && hfp && hfp.model ? (est && est.ok ? ico("play") + "생성하기 · 총 " + Number(est.total).toLocaleString() + " 크레딧" : hfp.busy ? "크레딧 조회 중…" : est ? "생성할 수 없어요 · 위 카드 확인" : "위에서 크레딧을 먼저 조회하세요") : y.dataset.base;
      if (isHf && hfp && hfp.model && !est && !hfp.busy) y.disabled = true; };
    const TN = { flow: "Google Flow", runway: "Runway · Unlimited", higgsfield: "Higgsfield" };
    const summary = () => { const md = tool === "flow" ? model + (vcount > 1 ? " · 장면당 " + vcount + "개" : "") : tool === "runway" ? rwPick || "Seedance 2.5" : (hfp && hfp.model) || (S.settings && S.settings.hfVideoModel) || "모델 미정";
      const open = !$("#vSel", m).classList.contains("collapsed");
      $("#vSum", m).innerHTML = '<span class="muted">도구 · 모델</span><b>' + esc(TN[tool] + " · " + md + (tool === "higgsfield" && $("#vDur", m).value ? " · " + $("#vDur", m).value + "초" : "")) + '</b><button class="btn small ghost" id="vSw">' + (open ? "접기" : "바꾸기") + "</button>";
      $("#vSw", m).onclick = () => { $("#vSel", m).classList.toggle("collapsed"); summary(); }; };
    const models = () => {
      setTimeout(summary, 0);
      $("#vDurRow", m).classList.toggle("hidden", tool !== "higgsfield");
      if (tool === "higgsfield") { hfp = modelPicker($("#vModels", m), { site: "hf", kind: "video", model: (S.settings && S.settings.hfVideoModel) || "", count: targets.length, projectId: S.cur && S.cur.id, duration: () => $("#vDur", m).value, onPick: () => { yesState(); summary(); }, onEstimate: yesState }); yesState(); return; }
      $("#vRwSes", m).classList.toggle("hidden", tool !== "runway");
      if (tool === "runway") { rwSes(); if (!RS.list && !RS.busy) loadSes(); }
      if (tool === "runway") { rwp = modelPicker($("#vModels", m), { site: "runway", kind: "video", model: rwPick, onPick: (x) => { rwPick = x; $("#vRwSub", m).textContent = "Unlimited 모드 · " + (x || "Seedance 2.5"); note(); } }); yesState(); return; }
      yesState();
      $("#vModels", m).innerHTML = tool === "flow" ? '<span class="mdlh">모델</span>' + VID_MODELS.map((x) => '<button class="mdl' + (x.id === model ? " on" : "") + '" data-model="' + esc(x.id) + '"><b>' + esc(x.id) + (x.def ? " <em>기본</em>" : "") + "</b><span>" + esc(x.desc) + "</span></button>").join("") +
        '<span class="mdlh">장면당 영상</span>' + [1, 2, 4].map((n) => '<button class="mdl vcnt' + (n === vcount ? " on" : "") + '" data-cnt="' + n + '"><b>' + n + "개</b><span>" + (n === 1 ? "기본" : "골라 쓰기 · 크레딧 " + n + "배") + "</span></button>").join("") : "";
      if (tool === "flow" || tool === "runway") $("#vModels", m).insertAdjacentHTML("beforeend", '<span class="mdlh">디렉션에 안 맞으면 AI가 알아서 다시</span>' + [[0, "끄기", "나온 그대로"], [2, "최대 2번", ""], [3, "최대 3번", "기본"], [5, "최대 5번", ""]].map(([n, l, sub]) => '<button class="mdl vrty' + (n === vretry ? " on" : "") + '" data-rty="' + n + '"><b>' + l + "</b>" + (sub ? "<span>" + sub + "</span>" : "") + "</button>").join(""));
      m.querySelectorAll(".mdl[data-rty]").forEach((b) => (b.onclick = () => { vretry = Number(b.dataset.rty); models(); note(); }));
      m.querySelectorAll(".mdl[data-model]").forEach((b) => (b.onclick = () => { model = b.dataset.model; $("#vFlowSub", m).textContent = model + (vcount > 1 ? " · 장면당 " + vcount + "개" : ""); models(); note(); }));
      m.querySelectorAll(".mdl[data-cnt]").forEach((b) => (b.onclick = () => { vcount = Number(b.dataset.cnt); $("#vFlowSub", m).textContent = model + (vcount > 1 ? " · 장면당 " + vcount + "개" : ""); models(); note(); }));
    };
    const note = () => {
      $("#vNote", m).textContent = tool === "flow"
        ? "Google Flow · " + model + " · 채택 컷을 시작 프레임으로 · 장면 " + targets.length + "개 × " + vcount + " = 영상 " + targets.length * vcount + "개" + (vretry ? " · 나올 때마다 AI가 채택 컷·디렉션과 비교해 안 맞으면 프롬프트를 고쳐 장면당 최대 " + vretry + "번 다시 만들어요 (가장 많이 쓰면 영상 " + targets.length * vcount * (vretry + 1) + "개)" : "") + " · 크레딧은 Flow 화면 표시 기준입니다. 결과는 03_video에 저장됩니다."
        : tool === "higgsfield" ? "Higgsfield · 웹 구독 크레딧 · 총 " + targets.length + "개, 한 개씩 순서대로 · 생성 직전에 화면의 크레딧을 다시 읽어, 확인한 금액보다 비싸거나 잔액이 모자라면 멈춥니다. 결과는 03_video에 저장됩니다."
        : "Runway · Unlimited 모드 전용 · 총 " + targets.length + "개 · 아래 이미지를 첫 프레임(Keyframes)으로 넣어 만들어요 · 모델 " + (rwPick || "Seedance 2.5") + " · Unlimited가 안 되는 모델이면 생성하지 않고 멈춰요 · 대기열에 따라 오래 걸릴 수 있어요.";
    };
    m.querySelectorAll(".tp").forEach((b) => (b.onclick = () => { tool = b.dataset.tool; m.querySelectorAll(".tp").forEach((x) => x.classList.toggle("on", x === b)); models(); note(); $("#vWhere", m).classList.toggle("hidden", tool !== "flow"); yesState(); }));
    $("#vWhere", m).classList.toggle("hidden", tool !== "flow"); if (window.bindFlowWin) bindFlowWin(m, yesState); yesState();
    models(); note();
    { const dv = (S.settings && S.settings.hfVideoDur) || "5"; const sel = $("#vDur", m); if ([...sel.options].some((o) => o.value === dv || o.text === dv)) sel.value = dv; }
    $("#vDur", m).onchange = () => { if (hfp) hfp.clearEst(); summary(); };
    if (tool === "higgsfield" && !(S.settings && S.settings.hfVideoModel)) { $("#vSel", m).classList.remove("collapsed"); }
    summary();
    // 움직임 프롬프트: 비어 있는 컷은 기획(기획안 움직임 → 없으면 AI가 장면 설명으로)에서 채운다 — 직접 고친 칸은 건드리지 않음
    {
      const empty = targets.map((t, i) => ({ t, i })).filter(({ t }) => !String(t.prompt || "").trim() && t.itemId);
      const boxOf = (i) => targets.length > 1 ? m.querySelector('.vpEach[data-i="' + i + '"]') : $("#vPrompt", m);
      if (empty.length && S.cur) {
        empty.forEach(({ i }) => { const b = boxOf(i); if (b) { b.dataset.ph = b.placeholder; b.placeholder = "기획에서 움직임 프롬프트를 채우는 중…"; } });
        call("vid:planPrompts", { id: S.cur.id, itemIds: empty.map(({ t }) => t.itemId), ai: true }).then((r) => {
          empty.forEach(({ t, i }) => { const b = boxOf(i), x = r && r[t.itemId]; if (!b) return; b.placeholder = b.dataset.ph || ""; if (x && x.prompt && !b.value.trim()) { b.value = x.prompt; b.title = x.from + "에서 채움 — 고쳐도 돼요"; b.classList.add("vpauto"); } });
        }).catch(() => empty.forEach(({ i }) => { const b = boxOf(i); if (b) b.placeholder = b.dataset.ph || ""; }));
      }
    }
    $("#vNo", m).onclick = () => { closeDialog(); resolve(null); };
    $("#vYes", m).onclick = () => {
      const common = $("#vPrompt", m).value.trim();
      const each = targets.map((t, i) => { const e = m.querySelector('.vpEach[data-i="' + i + '"]'); return (e && e.value.trim()) || common; });
      if (tool === "higgsfield") {
        if (!hfp || !hfp.model) return toast("Higgsfield 모델을 고르세요.", true);
        if (!hfp.est) { const pr = hfp.estimate(); yesState(); pr.then(yesState); return; }
        if (!hfp.est.ok) return toast("Higgsfield 잔액이 모자라서 생성할 수 없어요.", true);
      }
      closeDialog();
      if (S.settings && tool === "flow") { S.settings.videoModel = model; S.settings.videoCount = vcount; S.settings.videoRetry = vretry; call("settings:update", { videoModel: model, videoCount: vcount, videoRetry: vretry }).catch(() => {}); }
      if (S.settings && tool === "higgsfield") S.settings.hfVideoModel = hfp.model;
      if (tool === "runway" && rwPick !== rwModel) { call("runway:setModel", { model: rwPick }).catch(() => {}); if (GEN.sites) GEN.sites.runwayModel = rwPick; }
      resolve({ tool, model: tool === "flow" ? model : tool === "higgsfield" ? hfp.model : rwPick, count: tool === "flow" ? vcount : 1, retry: tool === "higgsfield" ? 0 : vretry, prompts: each, hfCost: tool === "higgsfield" ? hfp.est.cost : undefined, duration: tool === "higgsfield" ? $("#vDur", m).value : undefined });
    };
  });
}
async function startVideos(targets, opts) {
  if (!GEN.sites) GEN.sites = await call("sites:status").catch(() => null);
  GEN.flow = await call("flow:status").catch(() => GEN.flow);
  const pick = await genVideoDialog(targets, opts);
  if (!pick) return;
  if (pick.tool === "flow" && !G().flowUrl) return toast("이 프로젝트의 Flow 생성 창을 먼저 정해 주세요 (영상 창의 'Flow 생성 창' 칸).", true);
  // 쓴 프롬프트는 컷에 기억해 둔다 (다음에 다시 쓸 때 채워짐)
  targets.forEach((t, i) => { const it = G().items.find((x) => x.id === t.itemId); if (it && pick.prompts[i]) it.videoPrompt = pick.prompts[i]; });
  await saveGen();
  const r = await call("vid:run", { id: S.cur.id, approved: true, jobs: targets.map((t, i) => ({ itemId: t.itemId, mediaId: t.mediaId || "", source: t.source || "", tool: pick.tool, model: pick.model, count: pick.count, retry: pick.retry, prompt: pick.prompts[i], hfCost: pick.hfCost, duration: pick.duration })) });
  if (r && r.queued) { G().video = { queued: r.queued }; S.tab = "videos"; try { VQ.q = await call("vid:queue"); } catch {} render(); return toast("다른 영상을 만드는 중이라 " + r.queued + "번째로 기다려요. 이 화면에서 순서와 남은 시간을 볼 수 있어요."); }
  G().video = { running: true }; S.tab = "videos"; try { VQ.q = await call("vid:queue"); } catch {} render();
  const waitN = targets.filter((t) => { const it = G().items.find((x) => x.id === t.itemId), r = it && it.results.find((x) => x.mediaId === t.mediaId); return r && r.aPick && !r.aFile; }).length;
  toast("영상 생성을 시작했습니다." + (waitN ? " 먼저 채택 컷 원본 " + waitN + "장을 한 장씩 받아 01_concept에 정리한 뒤 영상을 만들어요." : " 이 화면에서 만드는 과정과 완성 영상을 볼 수 있어요."));
}

Object.assign(ACT, {
  async genSitesCheck(silent) {
    const before = JSON.stringify(GEN.sites || null);
    try { GEN.sites = await call("sites:status"); } catch { GEN.sites = GEN.sites || {}; } finally { GEN.sitesLoading = false; }
    // 창이 없어 상태를 모르면: 뒤에서(창 없이) 한 번 열어 로그인 상태만 읽어 온다
    const unknown = ["runway", "gemini", "higgsfield"].some((k) => { const x = GEN.sites[k]; return x && !x.running && x.known === undefined; });
    if (unknown && !GEN.probed) { GEN.probed = true; call("sites:probe").then(async () => { try { GEN.sites = await call("sites:status"); GEN.flow = await call("flow:status").catch(() => GEN.flow); } catch {} render(); }).catch(() => {}); }
    const changed = before !== JSON.stringify(GEN.sites);
    if ((S.view === "project" && ["queue", "dash"].includes(S.tab)) || (S.view === "settings" && changed)) render();
    if (silent !== true) toast("Gemini·Runway 상태를 새로 읽었습니다.");
  },
  async genGeminiOpen() {
    const o = await busy("Gemini 탭을 여는 중입니다.", () => call("gemini:open"));
    if (o && o.waiting) return toast("지금 생성이 돌고 있어요. 끝나는 대로 창이 바로 열려요.");
        await ACT.genSitesCheck(true);
    const g = GEN.sites && GEN.sites.gemini;
    toast(g && g.signIn ? "열린 창의 Gemini 탭에서 구글 로그인을 해 주세요. 처음 한 번만 하면 됩니다." : "Gemini 탭을 열었습니다.");
  },
  async genHfOpen() {
    const o = await busy("Higgsfield 탭을 여는 중입니다.", () => call("hf:open", { kind: "video" }));
    if (o && o.waiting) return toast("지금 생성이 돌고 있어요. 끝나는 대로 창이 바로 열려요.");
        await ACT.genSitesCheck(true);
    const h = GEN.sites && GEN.sites.higgsfield;
    toast(h && h.signIn ? "열린 창의 Higgsfield 탭에서 로그인해 주세요. 로그인하면 잔액이 여기 보여요." : "Higgsfield 탭을 열었어요." + (h && h.balance != null ? " 잔액 " + h.balance.toLocaleString() + " 크레딧" : ""));
  },
  async genHfModels(d) {
    const kind = d.k === "image" ? "image" : "video";
    try { const r = await busy("Higgsfield " + (kind === "image" ? "이미지" : "영상") + " 모델 목록을 읽는 중입니다. 생성하지 않아요.", () => call("hf:models", { kind, refresh: true })); MODEL_CACHE["hf:" + kind] = r; toast((kind === "image" ? "이미지" : "영상") + " 모델 " + r.list.length + "개를 읽었어요. 확인창에서 고를 수 있어요."); }
    catch (e) { toast(e.message, true); }
  },
  async genRunwayPick(d) {
    const v = d.m || "", img = d.k === "image";
    await call(img ? "runway:setImageModel" : "runway:setModel", { model: v });
    if (GEN.sites) GEN.sites[img ? "runwayImageModel" : "runwayModel"] = v;
    render();
    toast((img ? "Runway 이미지" : "Runway 영상") + " 기본 모델: " + (v || (img ? "Gen-4 Image" : "Gen-4.5")));
  },
  async genRunwayModels(d) {
    const k = d && d.k === "image" ? "image" : "video", lab = k === "image" ? "이미지" : "영상";
    try { const r = await busy("Runway " + lab + " 모델 목록을 읽는 중입니다. 생성하지 않아요.", () => call("runway:models", { kind: k, refresh: true })); MODEL_CACHE["runway:" + k] = r; render(); toast("Runway " + lab + " 모델 " + r.list.length + "개를 읽었어요."); }
    catch (e) { toast(e.message, true); }
  },
  // 만들 세션 지정: Runway 창에서 영상(또는 이미지) 생성 화면을 열고 분홍 버튼을 누르면 지정
  async genRunwaySession(d) {
    const k = d.k === "image" ? "image" : "video", lab = k === "image" ? "이미지" : "영상";
    let r; try { r = await busy("Runway 탭을 준비하는 중입니다.", () => call("runway:arm")); } catch (e) { return toast(e.message, true); }
    const rows = (tabs) => (tabs || []).map((t) => '<div class="row spread tprow"><span class="grow">' + esc(t.title || t.url) + '<br><small class="muted">' + esc((t.url || "").slice(0, 80)) + '</small></span><button class="btn small" data-rwpin="' + esc(t.targetId) + '">이 탭으로 지정</button></div>').join("") || '<p class="muted">Runway 탭이 없어요. [Runway 열기]를 먼저 누르세요.</p>';
    const m = dialogBox("<h2>Runway " + lab + " 만들 세션 지정</h2>" +
      '<div class="note">' + ico("target") + "<div>Runway 창에서 <b>" + (k === "image" ? "이미지 생성(Generate Image)" : "영상 생성(Generate Video)") + "</b> 화면을 연 뒤, 화면 위 분홍색 <b>[하이퍼 플로우 · 이 창에서 생성하기]</b>를 누르세요. 또는 아래 목록에서 탭을 고르세요.</div></div>" +
      '<div id="rwTabs">' + rows(r.tabs) + '</div><div class="row end"><button class="btn" id="rwRe">' + ico("refresh") + '새로고침</button><button class="btn" id="rwNo">닫기</button></div>', "wide");
    let timer = null;
    const done = async (tid) => { clearInterval(timer); try { const x = await call("runway:pin", { kind: k, targetId: tid }); closeDialog(); MODEL_CACHE["runway:" + k] = null; await ACT.genSitesCheck(true); toast("Runway " + lab + " 세션: " + (x.title || x.url) + " — 이제 [" + lab + " 모델 목록 읽기]를 누르세요."); } catch (e) { toast(e.message, true); } };
    const bind = () => m.querySelectorAll("[data-rwpin]").forEach((b) => (b.onclick = () => done(b.dataset.rwpin)));
    bind();
    $("#rwRe", m).onclick = async () => { const r2 = await call("runway:arm"); $("#rwTabs", m).innerHTML = rows(r2.tabs); bind(); };
    $("#rwNo", m).onclick = () => { clearInterval(timer); call("flow:disarm").catch(() => {}); closeDialog(); };
    timer = setInterval(async () => {
      if ($("#modal").classList.contains("hidden")) { clearInterval(timer); call("flow:disarm").catch(() => {}); return; }
      const p = await call("runway:picked").catch(() => null); if (p && p.targetId) done(p.targetId);
    }, 1200);
  },
  async genRunwayUnpin(d) { await call("runway:unpin", { kind: d.k }); await ACT.genSitesCheck(true); toast("세션 지정을 풀었어요."); },
  async genRunwayOpen() {
    const o = await busy("Runway 탭을 여는 중입니다.", () => call("runway:open"));
    if (o && o.waiting) return toast("지금 생성이 돌고 있어요. 끝나는 대로 창이 바로 열려요.");
        await ACT.genSitesCheck(true);
    const r = GEN.sites && GEN.sites.runway;
    toast(r && r.signIn ? "열린 창의 Runway 탭에서 로그인한 뒤, 영상 생성 화면을 열고 Unlimited(Explore) 모드를 켜 주세요." : "Runway 탭에서 영상 생성 화면을 열고 Unlimited 모드를 확인하세요.");
  },
  async genGeminiCheck() { const r = await busy("Gemini를 점검하는 중입니다. 질문·생성하지 않습니다.", () => call("gemini:check", { id: S.cur && S.cur.id })); GEN.siteCheck = Object.assign({ name: "Gemini" }, r); await ACT.genSitesCheck(true); },
  async genRunwayCheck() { const r = await busy("Runway를 점검하는 중입니다. 생성하지 않습니다.", () => call("runway:check", { id: S.cur && S.cur.id })); GEN.siteCheck = Object.assign({ name: "Runway" }, r); await ACT.genSitesCheck(true); },
  async genRunwayModel() {
    const v = ($("#rwModel") || {}).value || "";
    await call("runway:setModel", { model: v });
    if (GEN.sites) GEN.sites.runwayModel = v.trim();
    toast(v.trim() ? "Runway 화면 모델이 '" + v.trim() + "'일 때만 생성합니다." : "Runway 화면에 설정된 모델을 그대로 씁니다.");
    render();
  },
  async genVideo(d) {
    await saveGen();
    const it = G().items.find((x) => x.id === d.item), r = it && it.results.find((x) => x.mediaId === d.media);
    if (!r) return;
    await startVideos([{ itemId: it.id, mediaId: r.mediaId, title: it.title, img: r.fitUrl || r.aUrl || r.url, prompt: it.videoPrompt || it.motion || "" }]);
  },
  async genVideoAll() {
    await saveGen();
    const targets = [];
    try { VQ.q = await call("vid:queue"); } catch {}
    const making = new Set(((VQ.q && VQ.q.rows) || []).filter((r) => S.cur && r.id === S.cur.id).map((r) => r.itemId));
    for (const it of G().items) {
      if ((it.videos || []).length || making.has(it.id)) continue;
      const r = it.results.filter((x) => x.aFile || x.aPick).pop();
      if (r) targets.push({ itemId: it.id, mediaId: r.mediaId, title: it.title, img: r.fitUrl || r.aUrl || r.url, prompt: it.videoPrompt || it.motion || "" });
    }
    if (!targets.length) return toast(making.size ? "남은 채택 컷은 모두 지금 만드는 중이에요." : "영상이 없는 채택 컷이 없습니다.", true);
    await startVideos(targets);
  },
  async genVidRedo(d) {
    const it = G().items.find((x) => x.id === d.item), v = it && (it.videos || []).find((x) => x.id === d.vid);
    if (!v) return;
    await startVideos([{ itemId: it.id, mediaId: v.fromMedia || "", source: v.source || "", title: it.title, img: v.srcUrl || "", prompt: v.prompt || "" }], { tool: v.tool === "flow" ? "runway" : v.tool });
  },
  async genVidStop() { await call("vid:stop", { id: S.cur && S.cur.id }); toast("지금 만드는 영상이 끝나면 멈춥니다."); },
  async genVidLike(d) { const v = G().items.find((x) => x.id === d.item).videos.find((x) => x.id === d.vid); S.gen = await call("vid:like", { id: S.cur.id, itemId: d.item, vid: d.vid, on: !v.liked }); render(); },
  async genVidPick(d) {
    const v = G().items.find((x) => x.id === d.item).videos.find((x) => x.id === d.vid);
    S.gen = await busy(v.tool === "flow" ? "Flow에서 하트를 누르고 채택 영상을 받는 중입니다. 몇 분 걸릴 수 있습니다." : "채택 영상으로 저장하는 중입니다.", () => call("vid:pick", { id: S.cur.id, itemId: d.item, vid: d.vid }));
    render(); toast("채택 영상을 03_video에 저장했습니다.");
  },
  async genVidDel(d) {
    if (!confirm("이 영상을 03_video/_휴지통으로 옮길까요?")) return;
    S.gen = await call("vid:remove", { id: S.cur.id, itemId: d.item, vid: d.vid }); render();
  },
});

// 설정 화면을 보고 있는 동안에는 사이트 상태를 몇 초마다 다시 읽는다 (사이트를 열고 로그인한 게 바로 반영되게)
setInterval(() => {
  if (S.view === "settings" && (S.setTab || "ai") === "ai" && document.visibilityState === "visible" && !GEN.sitesLoading) { GEN.sitesLoading = true; ACT.genSitesCheck(true); }
}, 6000);

// =====================================================================
// 04 영상 페이지: 지금 만드는 영상(시작 이미지·단계·경과/남은 시간) + 완성 프리뷰(재생, 이어 보기) + 장면별 목록
// =====================================================================
const VP = { t: null, last: "" };
const fmtMin = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + "초" : Math.floor(s / 60) + "분" + (s % 60 ? " " + (s % 60) + "초" : ""); };
const TOOL_KO = { flow: "Flow", runway: "Runway", higgsfield: "Higgsfield" };
function vpThumb(row) {
  const it = G().items.find((x) => x.id === row.itemId); if (!it) return "";
  const r = (row.mediaId && it.results.find((x) => x.mediaId === row.mediaId)) || it.results.slice().reverse().find((x) => x.aFile || x.aPick) || it.results[it.results.length - 1];
  return r ? r.aUrl || r.fitUrl || r.url || "" : "";
}
function vpLive() {
  const q = (window.VQ && VQ.q) || {}, me = S.cur && S.cur.id;
  const rows = (q.rows || []).filter((r) => r.id === me), other = (q.rows || []).filter((r) => r.id !== me);
  const fails = (q.done || []).filter((d) => d.id === me && d.status === "실패").slice(0, 3);
  if (!rows.length && !other.length && !fails.length) return "";
  const card = (r) => {
    const on = r.status === "생성 중", th = vpThumb(r), pct = on ? Math.min(96, Math.round((r.elapsed / Math.max(1, r.elapsed + r.left)) * 100)) : 0;
    return '<div class="vpl' + (on ? " on" : "") + '"><div class="vpth">' + (th ? '<img src="' + esc(th) + '" alt="">' : "") + (on ? '<div class="vpscan"></div><span class="vpbadge"><span class="spin"></span>만드는 중</span>' : '<span class="vpbadge wait">곧 시작</span>') + "</div>" +
      '<div class="vpb"><b>' + esc(r.scene || "장면") + '</b><div class="muted">' + esc(TOOL_KO[r.tool] || r.tool) + (r.model ? " · " + esc(r.model) : "") + "</div>" +
      (on ? '<div class="vpbar"><i style="width:' + pct + '%"></i></div><div class="vpt"><span>' + fmtMin(r.elapsed) + ' 지남</span><span>약 ' + fmtMin(r.left) + " 남음</span></div>" + (r.step ? '<div class="vpstep">' + esc(r.step) + "</div>" : "")
        : '<div class="vpt"><span>앞 영상이 탭을 비우면 바로 시작해요</span></div>') +
      (r.prompt ? '<code class="zp vpr" title="' + esc(r.prompt) + '"><span>' + esc(r.prompt) + "</span></code>" : "") + "</div></div>";
  };
  return '<div class="sect vplive"><div class="sh"><h2><span class="spin"></span> 지금 만드는 영상 <span class="muted">' + rows.length + "개" + (q.totalLeft ? " · 모두 끝나기까지 약 " + fmtMin(q.totalLeft) : "") + "</span></h2>" +
    (rows.some((r) => r.status === "생성 중") ? btn("영상 중지", "genVidStop", { ic: "stop", cls: "small danger" }) : "") + "</div>" +
    (rows.length ? '<div class="vplgrid">' + rows.map(card).join("") + "</div>" : "") +
    (other.length ? '<div class="muted small vpother">다른 프로젝트 영상 ' + other.length + "개가 먼저 돌고 있어요 (" + esc([...new Set(other.map((r) => r.project))].join(", ")) + ")</div>" : "") +
    fails.map((f) => '<div class="vpfail">' + ico("x") + "<b>" + esc(f.scene) + "</b> 실패 — " + esc(f.error || "") + "</div>").join("") + "</div>";
}
function vpPreview() {
  const vs = allVideos().filter(({ v }) => v.url).sort((a, b) => String(b.v.at || "").localeCompare(String(a.v.at || "")));
  if (!vs.length) return "";
  const main = vs[0], rest = vs.slice(1, 9);
  const seq = vpSeq();
  return '<div class="sect vprev"><div class="sh"><h2>완성 프리뷰 <span class="muted">영상 ' + vs.length + "개</span></h2>" +
    (seq.length > 1 ? btn("장면 순서대로 이어 보기 (" + seq.length + ")", "vpPlayAll", { ic: "play", cls: "small primary", title: "장면마다 채택 영상(없으면 최신 영상)을 순서대로 재생" }) : "") + "</div>" +
    '<div class="vpmain"><video id="vpMain" controls autoplay muted loop playsinline preload="metadata" src="' + esc(main.v.aUrl || main.v.url) + '"></video>' +
    '<div class="vpmi"><span class="muted">방금 완성</span><b>' + esc(main.it.title || "") + '</b><div class="muted">' + esc(TOOL_KO[main.v.tool] || main.v.tool || "") + (main.v.model ? " · " + esc(main.v.model) : "") + " · " + esc(shortAt(main.v.at)) + "</div>" +
    (main.v.aFile ? pill("채택 영상", "pink") : "") + "</div></div>" +
    (rest.length ? '<div class="vpstrip">' + rest.map(({ it, v }) => '<button class="vps" data-act="vpShow" data-src="' + esc(v.aUrl || v.url) + '" data-t="' + esc(it.title || "") + '"><video muted preload="metadata" src="' + esc(v.aUrl || v.url) + '#t=0.5"></video><span>' + esc(it.title || "") + "</span>" + (v.aFile ? '<i class="vpa">채택</i>' : "") + "</button>").join("") + "</div>" : "") + "</div>";
}
function vpSeq() {
  return G().items.map((it) => { const vs = (it.videos || []).filter((v) => v.url); const v = vs.slice().reverse().find((x) => x.aFile) || vs[vs.length - 1]; return v ? { it, v } : null; }).filter(Boolean);
}
function tabVideosPage() {
  const q = (window.VQ && VQ.q) || {}, me = S.cur && S.cur.id, liveIds = new Set((q.rows || []).filter((r) => r.id === me).map((r) => r.itemId));
  GEN.vLive = liveIds;
  vpPoll();
  const body = tabQueue(true);
  const empty = !allVideos().length && !liveIds.size;
  return vpLive() + vpPreview() + (empty ? '<div class="card muted vempty">아직 만든 영상이 없어요. 채택 컷의 ' + ico("film") + " 버튼이나 '채택 컷 모두 영상으로'를 누르면 여기서 만드는 과정과 완성 영상을 볼 수 있어요.</div>" : "") + body;
}
// 영상 페이지를 보는 동안: 만드는 중이면 3초마다 진행 상태, 끝나면 목록을 다시 읽는다
function vpPoll() {
  clearTimeout(VP.t);
  VP.t = setTimeout(async () => {
    if (!S.cur || S.view !== "project" || S.tab !== "videos" || document.hidden) { if (S.tab === "videos") vpPoll(); return; }
    try { const q = await call("vid:queue"); if (window.VQ) VQ.q = q; } catch {}
    const q = (window.VQ && VQ.q) || {}, sig = JSON.stringify(((q.rows || []).map((r) => [r.itemId, r.status])).concat((q.done || []).map((d) => [d.itemId, d.status, d.endAt])));
    const busyVideo = [...document.querySelectorAll("video")].some((v) => !v.paused && v.id !== "vpMain");
    if (sig !== VP.last) { const first = !VP.last; VP.last = sig; if (!first) { await refreshGen(); if (S.tab === "videos" && !busyVideo) render(); vpPoll(); return; } }
    // 진행 막대·시간만 바꾸기 (재생 중인 영상은 그대로)
    const el = document.querySelector(".vplive"), html = vpLive();
    if (el && html) el.outerHTML = html; else if (!el && html && !busyVideo) render();
    vpPoll();
  }, (((window.VQ && VQ.q) || {}).rows || []).length ? 3000 : 8000);
}
Object.assign(ACT, {
  vpShow(d) { const v = $("#vpMain"); if (!v) return; v.src = d.src; v.play().catch(() => {}); const b = document.querySelector(".vpmi b"); if (b) b.textContent = d.t || ""; const s = document.querySelector(".vpmi .muted"); if (s) s.textContent = "선택한 영상"; v.scrollIntoView({ block: "nearest", behavior: "smooth" }); },
  vpPlayAll() {
    const seq = vpSeq(); if (!seq.length) return;
    let i = 0;
    const m = dialogBox('<div class="vpall"><div class="galh"><div><span class="muted" id="vpaN"></span><h2 id="vpaT"></h2></div><button class="btn" id="vpaX">닫기</button></div><video id="vpaV" controls autoplay playsinline></video><div class="vpalist">' +
      seq.map(({ it, v }, k) => '<button data-k="' + k + '"><video muted preload="metadata" src="' + esc(v.aUrl || v.url) + '#t=0.5"></video><span>' + String(k + 1).padStart(2, "0") + " " + esc(it.title || "") + "</span></button>").join("") + "</div></div>", "gallery");
    const V = $("#vpaV", m);
    const go = (k) => { i = (k + seq.length) % seq.length; const { it, v } = seq[i]; V.src = v.aUrl || v.url; V.play().catch(() => {}); $("#vpaT", m).textContent = it.title || ""; $("#vpaN", m).textContent = "장면 " + (i + 1) + " / " + seq.length + (v.aFile ? " · 채택 영상" : " · 최신 영상"); m.querySelectorAll(".vpalist button").forEach((b) => b.classList.toggle("on", +b.dataset.k === i)); };
    V.onended = () => { if (i < seq.length - 1) go(i + 1); };
    m.querySelectorAll(".vpalist button").forEach((b) => (b.onclick = () => go(+b.dataset.k)));
    $("#vpaX", m).onclick = () => { V.pause(); closeDialog(); };
    go(0);
  },
});
