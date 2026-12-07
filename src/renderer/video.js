// ---------- 영상 만들기 (Flow · Veo 3.1 Lite / Runway · Unlimited) + Gemini·Runway 연결 카드 ----------
// 후보·셀렉트 이미지를 시작 컷으로 영상 클립을 만든다. 생성은 확인창에서 승인해야만 시작된다 (한 번에 하나씩).
// 결과는 프로젝트의 03_영상 폴더에 저장되고 셀렉트 화면 아래 '영상'에 모인다.
const VID_MODELS = [
  { id: "Veo 3.1 Lite", desc: "기본 · 빠르고 크레딧 적게", def: true },
  { id: "Veo 3.1 Fast", desc: "더 선명 · 크레딧 더 씀" },
  { id: "Veo 3.1 Quality", desc: "최고 품질 · 크레딧 많이 씀" },
];
const allVideos = () => G().items.flatMap((it) => (it.videos || []).map((v) => ({ it, v })));
const vidRunning = () => !!(G().video && G().video.running);

// ---------- 진행 단계: Gemini · Runway 카드 ----------
function sitesCards() {
  const s = GEN.sites, p = GEN.planner;
  if (!s && !GEN.sitesLoading) { GEN.sitesLoading = true; ACT.genSitesCheck(true); }
  const gm = (s && s.gemini) || null, rw = (s && s.runway) || null;
  const st = (x) => !x ? ["확인 중", ""] : x.error ? ["확인 실패", "warn"] : !x.running ? ["창 닫힘", "warn"] : !x.open ? ["탭 없음", "warn"] : x.signIn ? ["로그인 필요", "warn"] : ["열림", "ok"];
  const eng = (p && p.engine) || "claude";
  const gState = st(gm);
  const gemCard = '<div class="card svc"><div class="svh"><span class="dot ' + gState[1] + '"></span><div class="grow"><div class="cn">Gemini</div><div class="muted">기획 · 그리기(Gemini 앱) · 내 구글 구독</div></div>' + pill(gState[0], gState[1]) + "</div>" +
    '<div class="svb"><p class="muted">Flow와 같은 전용 크롬 창에 Gemini 탭을 열어 씁니다. 처음 한 번 그 탭에서 구글 로그인만 하면 됩니다. API 요금은 따로 들지 않습니다.</p></div>' +
    '<div class="svf">' + btn("Gemini 열기", "genGeminiOpen", { ic: "arrow" }) + btn("점검", "genGeminiCheck", { cls: "small", title: "질문·생성 없이 로그인·입력칸·업로드 버튼을 확인합니다" }) +
    (eng === "gemini" ? pill("기획 담당", "run") : btn("기획 담당으로 쓰기", "genEngine", { cls: "small", data: { e: "gemini" } })) + "</div></div>";
  const rState = !rw ? ["확인 중", ""] : rw.signIn ? ["로그인 필요", "warn"] : rw.open && rw.running && !rw.error ? (rw.unlimited ? ["Unlimited 켜짐", "ok"] : ["Unlimited 확인 필요", "warn"]) : st(rw);
  const want = (s && s.runwayModel) || "";
  const rwCard = '<div class="card svc"><div class="svh"><span class="dot ' + rState[1] + '"></span><div class="grow"><div class="cn">Runway</div><div class="muted">영상 · Unlimited(Explore) 모드 전용</div></div>' + pill(rState[0], rState[1]) + "</div>" +
    '<div class="svb">' + (rw && rw.model ? '<div class="kvl"><span>화면의 모델</span><code>' + esc(rw.model) + "</code></div>" : "") +
    '<label class="f"><span>꼭 이 모델일 때만 생성 (비우면 화면 설정 그대로)</span><input id="rwModel" type="text" value="' + esc(want) + '" placeholder="예: Seedance 2.5"></label>' +
    '<p class="muted">크레딧 모드로는 절대 생성하지 않습니다. Unlimited 스위치가 꺼져 있으면 켜 보고, 그래도 확인이 안 되거나 생성 버튼에 크레딧 숫자가 보이면 멈춥니다.</p></div>' +
    '<div class="svf">' + btn("Runway 열기", "genRunwayOpen", { ic: "arrow" }) + btn("점검", "genRunwayCheck", { cls: "small", title: "생성 없이 로그인·Unlimited·모델·버튼을 확인합니다" }) + btn("모델 저장", "genRunwayModel", { cls: "small ghost" }) + "</div></div>";
  const chk = GEN.siteCheck;
  const chkHtml = chk ? '<div class="card checks"><div class="muted">' + esc(chk.name) + " 점검 · " + esc(chk.at || "") + "</div>" + chk.checks.map((c) => '<div class="ck ' + (c.ok ? "ok" : "bad") + '">' + (c.ok ? ico("check") : ico("x")) + "<b>" + esc(c.name) + "</b><span>" + esc(c.detail || "") + "</span></div>").join("") + "</div>" : "";
  return '<div class="sect"><h2>Gemini · Runway</h2><div class="two">' + gemCard + rwCard + "</div>" + chkHtml + "</div>";
}

// ---------- 셀렉트 화면 아래: 영상 ----------
function videoCard(it, v) {
  return '<div class="vcard' + (v.aFile ? " a" : v.liked ? " liked" : "") + '">' +
    (v.url ? '<video class="vplay" controls preload="metadata" src="' + esc(v.aUrl || v.url) + '"></video>' : '<div class="vplay muted">파일 없음</div>') +
    '<div class="vb"><div class="st1">' + esc(it.title) + "</div>" +
    '<div class="muted">' + esc(v.model || "") + " · " + esc((v.at || "").replace(/^\d{4}\. /, "")) + "</div>" +
    '<code class="zp vpr">' + esc(v.prompt || "") + "</code>" +
    (v.aFile ? '<div class="files"><span>' + ico("check") + esc(v.aFile) + "</span></div>" : "") +
    '<div class="row">' +
    '<button class="ib' + (v.liked ? " on" : "") + '" data-act="genVidLike" data-item="' + it.id + '" data-vid="' + esc(v.id) + '" title="좋음">' + ico("thumb") + "</button>" +
    (v.aFile ? '<button class="ib a on" data-act="genShow" data-path="' + esc(projPath("03_영상", v.aFile)) + '" title="셀렉트 영상 파일 위치">' + ico("heart") + "</button>"
      : '<button class="ib a" data-act="genVidPick" data-item="' + it.id + '" data-vid="' + esc(v.id) + '" title="셀렉트 영상으로 확정' + (v.tool === "flow" ? " — Flow 하트 + 1080p 다운로드" : "") + '">' + ico("heart") + "</button>") +
    (v.tool === "flow" ? btn("Runway로 다시", "genVidRedo", { cls: "small ghost", data: { item: it.id, vid: v.id }, title: "같은 시작 이미지로 Runway(Unlimited)에서 다시 만듭니다" }) : btn("다시 만들기", "genVidRedo", { cls: "small ghost", data: { item: it.id, vid: v.id } })) +
    btn("파일 위치", "genShow", { cls: "small ghost", data: { path: projPath("03_영상", v.file) } }) +
    '<button class="ib del" data-act="genVidDel" data-item="' + it.id + '" data-vid="' + esc(v.id) + '" title="삭제 — 03_영상/_휴지통으로">' + ico("trash") + "</button>" +
    "</div></div></div>";
}
function videoSection() {
  const vs = allVideos().slice().reverse();
  const running = vidRunning();
  return '<div class="sect"><div class="sh"><h2>영상 <span class="muted">' + vs.length + "개 · 03_영상 폴더</span></h2>" +
    (running ? btn("영상 중지", "genVidStop", { ic: "stop", cls: "small danger" }) : btn("셀렉트 모두 영상으로", "genVideoAll", { ic: "film", cls: "small", title: "아직 영상이 없는 셀렉트를 한 번에" })) + "</div>" +
    (running ? '<div class="card nowc"><div class="nwh"><span class="spin"></span><b>영상 만드는 중</b>' + (GEN.progress ? '<span class="muted">' + GEN.progress.n + " / " + GEN.progress.total + "</span>" : "") + "</div></div>" : "") +
    (vs.length ? '<div class="vgrid">' + vs.map(({ it, v }) => videoCard(it, v)).join("") + "</div>"
      : '<div class="card muted">후보나 셀렉트 카드의 ' + ico("film") + " 버튼을 누르면 그 이미지를 시작 컷으로 영상을 만듭니다. 기본은 Flow · Veo 3.1 Lite, 잘 안 나온 컷은 Runway로 다시 만들 수 있습니다.</div>") + "</div>";
}

// ---------- 확인창 ----------
function genVideoDialog(targets, opts) {
  opts = opts || {};
  return new Promise((resolve) => {
    let tool = opts.tool || "flow";
    let model = VID_MODELS.some((x) => x.id === (S.settings && S.settings.videoModel)) ? S.settings.videoModel : VID_MODELS[0].id;
    const rwModel = (GEN.sites && GEN.sites.runwayModel) || "";
    const shared = targets.length === 1 ? (targets[0].prompt || "") : "";
    const rows = targets.map((t, i) => '<div class="vrow">' + (t.img ? '<img src="' + esc(t.img) + '" alt="">' : "") + '<div class="vrowb"><div class="vrowt"><span class="muted">' + String(i + 1).padStart(2, "0") + "</span> <b>" + esc(t.title || "컷") + "</b></div>" +
      (targets.length > 1 ? '<textarea class="vpEach" data-i="' + i + '" rows="2" placeholder="움직임 프롬프트(영어) — 비우면 아래 공통 프롬프트">' + esc(t.prompt || "") + "</textarea>" : "") + "</div></div>").join("");
    const m = dialogBox("<h2>영상을 만들까요?</h2>" +
      '<div class="toolpick"><button class="tp' + (tool === "flow" ? " on" : "") + '" data-tool="flow"><b>Google Flow</b><span id="vFlowSub">' + esc(model) + "</span></button>" +
      '<button class="tp' + (tool === "runway" ? " on" : "") + '" data-tool="runway"><b>Runway</b><span>Unlimited 모드 · ' + esc(rwModel || "화면 설정 모델") + "</span></button></div>" +
      '<div class="mdlpick" id="vModels"></div><p class="sub" id="vNote"></p>' +
      '<label class="f"><span>' + (targets.length > 1 ? "공통 " : "") + '움직임 프롬프트 (영어 · 카메라와 움직임 위주로 짧게)</span><textarea id="vPrompt" rows="3" placeholder="slow push-in, petals drifting, soft light flicker">' + esc(shared) + "</textarea></label>" +
      '<div class="vrows">' + rows + "</div>" +
      '<div class="row end"><button class="btn" id="vNo">취소</button><button class="btn primary" id="vYes">' + ico("play") + "영상 만들기 · " + targets.length + "개</button></div>", "wide");
    const models = () => {
      $("#vModels", m).innerHTML = tool === "flow" ? '<span class="mdlh">모델</span>' + VID_MODELS.map((x) => '<button class="mdl' + (x.id === model ? " on" : "") + '" data-model="' + esc(x.id) + '"><b>' + esc(x.id) + (x.def ? " <em>기본</em>" : "") + "</b><span>" + esc(x.desc) + "</span></button>").join("") +
        (model !== VID_MODELS[0].id ? '<span class="mdlnote warn">기본(Veo 3.1 Lite)이 아닌 모델이에요. 크레딧을 더 씁니다.</span>' : "") : "";
      m.querySelectorAll(".mdl").forEach((b) => (b.onclick = () => { model = b.dataset.model; $("#vFlowSub", m).textContent = model; models(); note(); }));
    };
    const note = () => {
      $("#vNote", m).textContent = tool === "flow"
        ? "Google Flow · " + model + " · 이미지를 시작 컷으로 한 개씩 순서대로 · 총 " + targets.length + "개 · 크레딧은 Flow 화면 표시 기준입니다. 결과는 03_영상에 저장됩니다."
        : "Runway · Unlimited(Explore) 모드 전용 · 총 " + targets.length + "개 · 크레딧 모드로 보이면 생성하지 않고 멈춥니다. 모델은 Runway 화면 설정" + (rwModel ? "(" + rwModel + "이 아니면 멈춤)" : "") + "을 씁니다. 대기열에 따라 오래 걸릴 수 있습니다.";
    };
    m.querySelectorAll(".tp").forEach((b) => (b.onclick = () => { tool = b.dataset.tool; m.querySelectorAll(".tp").forEach((x) => x.classList.toggle("on", x === b)); models(); note(); }));
    models(); note();
    $("#vNo", m).onclick = () => { closeDialog(); resolve(null); };
    $("#vYes", m).onclick = () => {
      const common = $("#vPrompt", m).value.trim();
      const each = targets.map((t, i) => { const e = m.querySelector('.vpEach[data-i="' + i + '"]'); return (e && e.value.trim()) || common; });
      closeDialog();
      if (S.settings && tool === "flow") S.settings.videoModel = model;
      resolve({ tool, model: tool === "flow" ? model : rwModel, prompts: each });
    };
  });
}
async function startVideos(targets, opts) {
  if (vidRunning()) return toast("이미 영상을 만드는 중입니다. 끝나거나 중지한 뒤 다시 하세요.", true);
  if (!GEN.sites) GEN.sites = await call("sites:status").catch(() => null);
  GEN.flow = await call("flow:status").catch(() => GEN.flow);
  const pick = await genVideoDialog(targets, opts);
  if (!pick) return;
  if (pick.tool === "flow" && !G().flowUrl && !(GEN.flow && GEN.flow.pinned)) { S.tab = "queue"; render(); return toast("먼저 진행 단계에서 Flow '생성할 창 지정'을 해 주세요.", true); }
  // 쓴 프롬프트는 컷에 기억해 둔다 (다음에 다시 쓸 때 채워짐)
  targets.forEach((t, i) => { const it = G().items.find((x) => x.id === t.itemId); if (it && pick.prompts[i]) it.videoPrompt = pick.prompts[i]; });
  await saveGen();
  const r = await call("vid:run", { id: S.cur.id, approved: true, jobs: targets.map((t, i) => ({ itemId: t.itemId, mediaId: t.mediaId || "", source: t.source || "", tool: pick.tool, model: pick.model, prompt: pick.prompts[i] })) });
  if (r && r.queued) { G().video = { queued: r.queued }; S.tab = "acuts"; render(); return toast("다른 영상을 만드는 중이라 " + r.queued + "번째로 기다려요. 왼쪽 아래 사용량을 누르면 순서와 남은 시간을 볼 수 있어요."); }
  G().video = { running: true }; S.tab = "acuts"; render();
  toast("영상 생성을 시작했습니다. 셀렉트 화면 아래 '영상'에 모입니다.");
}

Object.assign(ACT, {
  async genSitesCheck(silent) {
    try { GEN.sites = await call("sites:status"); } catch { GEN.sites = GEN.sites || {}; } finally { GEN.sitesLoading = false; }
    if (S.view === "project" && ["queue", "dash"].includes(S.tab)) render();
    if (silent !== true) toast("Gemini·Runway 상태를 새로 읽었습니다.");
  },
  async genGeminiOpen() {
    await busy("Gemini 탭을 여는 중입니다.", () => call("gemini:open"));
    await ACT.genSitesCheck(true);
    const g = GEN.sites && GEN.sites.gemini;
    toast(g && g.signIn ? "열린 창의 Gemini 탭에서 구글 로그인을 해 주세요. 처음 한 번만 하면 됩니다." : "Gemini 탭을 열었습니다.");
  },
  async genRunwayOpen() {
    await busy("Runway 탭을 여는 중입니다.", () => call("runway:open"));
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
    await startVideos([{ itemId: it.id, mediaId: r.mediaId, title: it.title, img: r.fitUrl || r.aUrl || r.url, prompt: it.videoPrompt || "" }]);
  },
  async genVideoAll() {
    await saveGen();
    const targets = [];
    for (const it of G().items) {
      if ((it.videos || []).length) continue;
      const r = it.results.filter((x) => x.aFile).pop();
      if (r) targets.push({ itemId: it.id, mediaId: r.mediaId, title: it.title, img: r.fitUrl || r.aUrl || r.url, prompt: it.videoPrompt || "" });
    }
    if (!targets.length) return toast("영상이 없는 셀렉트가 없습니다.", true);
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
    S.gen = await busy(v.tool === "flow" ? "Flow에서 하트를 누르고 셀렉트 영상을 받는 중입니다. 몇 분 걸릴 수 있습니다." : "셀렉트 영상으로 저장하는 중입니다.", () => call("vid:pick", { id: S.cur.id, itemId: d.item, vid: d.vid }));
    render(); toast("셀렉트 영상을 03_영상에 저장했습니다.");
  },
  async genVidDel(d) {
    if (!confirm("이 영상을 03_영상/_휴지통으로 옮길까요?")) return;
    S.gen = await call("vid:remove", { id: S.cur.id, itemId: d.item, vid: d.vid }); render();
  },
});
