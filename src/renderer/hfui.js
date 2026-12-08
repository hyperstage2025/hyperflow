// ---------- Higgsfield · Runway 모델 고르기 (사이트 화면에서 읽은 전체 목록) ----------
// 확인창 안에서 쓰는 작은 부품. 목록은 처음 한 번 사이트 화면에서 읽어 저장해 두고, '새로 읽기'로 갱신한다.
const MODEL_CACHE = {};
async function siteModels(site, kind, refresh) {
  const key = site + ":" + kind;
  if (!refresh && MODEL_CACHE[key] && MODEL_CACHE[key].list.length) return MODEL_CACHE[key];
  const r = site === "hf" ? await call("hf:models", { kind, refresh: !!refresh }) : await call("runway:models", { refresh: !!refresh });
  MODEL_CACHE[key] = r || { list: [], at: 0 };
  return MODEL_CACHE[key];
}
const fmtN = (n) => (n == null ? "?" : Number(n).toLocaleString());

// box: 넣을 요소 · opts: { site, kind, model, onPick(model), count, projectId, estimate:true(힉스필드) }
// 돌려주는 것: { get model, get est } — est는 지금 고른 모델로 확인한 예상 크레딧
function modelPicker(box, opts) {
  const st = { model: opts.model || "", q: "", list: [], at: 0, loading: false, err: "", est: null, estBusy: false };
  const isHf = opts.site === "hf";
  const draw = () => {
    const q = st.q.toLowerCase().replace(/\s+/g, "");
    const shown = st.list.filter((m) => !q || (m.name + " " + (m.group || "") + " " + (m.desc || "")).toLowerCase().replace(/\s+/g, "").includes(q));
    const groups = [];
    shown.forEach((m) => { const g = m.group || (isHf ? "추천 모델" : "모델"); let x = groups.find((y) => y.g === g); if (!x) groups.push((x = { g, items: [] })); x.items.push(m); });
    const est = st.est && st.est.req === st.model ? st.est : null;
    box.innerHTML =
      '<div class="mp-top"><span class="mdlh">' + (isHf ? "Higgsfield 모델" : "Runway 모델") + '</span><input class="mp-q" type="search" placeholder="모델 이름 검색 (예: kling, seedance, nano)" value="' + esc(st.q) + '">' +
      '<button class="btn small ghost mp-re">' + (st.loading ? "읽는 중…" : "목록 새로 읽기") + "</button></div>" +
      (st.err ? '<p class="mdlnote warn">' + esc(st.err) + "</p>" : "") +
      (!st.list.length && !st.loading ? '<p class="mdlnote">' + (isHf ? "Higgsfield" : "Runway") + " 창에서 모델 목록을 읽어 와야 해요. [목록 새로 읽기]를 누르세요 (로그인된 전용 크롬 창에서 읽어요. 생성하지 않아요).</p>" : "") +
      (!isHf ? '<button class="mdl mp-it' + (!st.model ? " on" : "") + '" data-m=""><b>화면 설정 그대로</b><span>Runway 창에 지금 골라 둔 모델</span></button>' : "") +
      '<div class="mp-list">' + groups.map((g) => '<div class="mp-g"><div class="mp-gh">' + esc(g.g) + "</div>" + g.items.map((m) =>
        '<button class="mdl mp-it' + (m.name === st.model ? " on" : "") + (m.locked ? " lock" : "") + '" data-m="' + esc(m.name) + '"><b>' + esc(m.name) + (m.tag ? " <em>" + esc(m.tag) + "</em>" : "") + "</b><span>" + esc([m.spec, m.desc].filter(Boolean).join(" · ") || " ") + "</span></button>").join("") + "</div>").join("") + "</div>" +
      (st.at ? '<p class="mdlnote">목록 ' + st.list.length + "개 · " + new Date(st.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) + " 기준</p>" : "") +
      (isHf && !opts.noEst ? '<div class="mp-est' + (est ? (est.ok ? " ok" : " bad") : "") + '">' +
        (!st.model ? "<span>모델을 고르면 예상 크레딧을 확인할 수 있어요.</span>"
          : st.estBusy ? "<span>Higgsfield 창에서 모델을 맞추고 크레딧을 읽는 중… (생성하지 않아요)</span>"
          : est ? "<span><b>" + esc(est.model) + "</b> · 한 번에 <b>" + fmtN(est.cost) + "</b> 크레딧 × " + est.count + " = 총 <b>" + fmtN(est.total) + "</b><br>지금 잔액 " + fmtN(est.balance) + " → 생성 후 약 <b>" + fmtN(est.after) + "</b>" + (est.ok ? "" : est.cost == null ? " · 크레딧을 읽지 못했어요" : est.balance == null ? " · 잔액을 읽지 못했어요 (왼쪽 Higgsfield 줄에서 연결해 주세요)" : " · 잔액이 " + fmtN(est.floor) + " 아래로 내려가서 생성할 수 없어요") + (est.notes && est.notes.length ? "<br><small>" + esc(est.notes.join(" · ")) + "</small>" : "") + "</span>"
          : "<span>생성 전에 예상 크레딧과 잔액을 먼저 확인해야 해요.</span>") +
        '<button class="btn small mp-est-b"' + (!st.model || st.estBusy ? " disabled" : "") + ">예상 크레딧 확인</button></div>" : "");
    const qi = box.querySelector(".mp-q");
    qi.oninput = () => { st.q = qi.value; const pos = qi.selectionStart; draw(); const n = box.querySelector(".mp-q"); n.focus(); try { n.setSelectionRange(pos, pos); } catch {} };
    box.querySelector(".mp-re").onclick = () => load(true);
    box.querySelectorAll(".mp-it").forEach((b) => (b.onclick = () => { st.model = b.dataset.m; if (opts.onPick) opts.onPick(st.model); draw(); }));
    const eb = box.querySelector(".mp-est-b");
    if (eb) eb.onclick = estimate;
  };
  const load = async (refresh) => {
    st.loading = true; st.err = ""; draw();
    try { const r = await siteModels(opts.site, opts.kind, refresh); st.list = r.list || []; st.at = r.at || 0; }
    catch (e) { st.err = (e && e.message) || String(e); }
    st.loading = false; draw();
  };
  const estimate = async () => {
    st.estBusy = true; draw();
    try { st.est = await call("hf:estimate", { kind: opts.kind, model: st.model, count: typeof opts.count === "function" ? opts.count() : opts.count || 1, id: opts.projectId, duration: opts.duration ? opts.duration() : undefined }); if (st.est) st.est.req = st.model; }
    catch (e) { st.est = null; st.err = (e && e.message) || String(e); }
    st.estBusy = false; draw();
    if (opts.onEstimate) opts.onEstimate(st.est);
  };
  draw();
  load(false);
  return { estimate, get busy() { return st.estBusy; }, get model() { return st.model; }, get est() { return st.est && st.est.req === st.model ? st.est : null; }, redraw: draw, clearEst() { st.est = null; draw(); if (opts.onEstimate) opts.onEstimate(null); } };
}

// ---------- 설정 > AI 연결 · 기본 모델 (한 번 정해 두면 확인창이 이 값으로 열림) ----------
async function setDefault(patch) {
  try { const r = await call("settings:update", patch); Object.assign(S.settings, patch, r && typeof r === "object" && !Array.isArray(r) ? {} : {}); toast("기본값을 저장했어요."); } catch (e) { toast(e.message, true); }
}
function aiDefaultsHtml() {
  const s = S.settings || {};
  const chip = (k, v, label, sub, on) => '<button class="mdl' + (on ? " on" : "") + '" data-act="setDef" data-k="' + k + '" data-v="' + esc(v) + '"><b>' + esc(label) + "</b>" + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</button>";
  const it = s.imgTool || "flow", vt = s.vidTool || "flow";
  const imgModels = it === "flow" ? '<div class="mdlpick"><span class="mdlh">Flow 이미지 모델</span>' + FLOW_MODELS.map((x) => chip("flowModel", x.id, x.id, x.def ? "기본" : "", (s.flowModel || FLOW_MODELS[0].id) === x.id)).join("") + "</div>"
    : it === "higgsfield" ? '<div class="mdlpick" id="defHfImg"></div>' : '<p class="muted small">' + (it === "codex" ? "ChatGPT는 GPT Image 2로 그립니다." : "Gemini 앱이 고르는 모델로 그립니다.") + "</p>";
  const vidModels = vt === "flow" ? '<div class="mdlpick"><span class="mdlh">Flow 영상 모델</span>' + VID_MODELS.map((x) => chip("videoModel", x.id, x.id, x.def ? "기본" : "", (s.videoModel || VID_MODELS[0].id) === x.id)).join("") + "</div>"
    : vt === "higgsfield" ? '<div class="mdlpick" id="defHfVid"></div><div class="mdlpick"><span class="mdlh">기본 길이</span>' + ["3", "4", "5", "6", "8", "10", "15"].map((d) => chip("hfVideoDur", d, d + "초", "", (s.hfVideoDur || "5") === d)).join("") + "</div>"
    : '<div class="mdlpick" id="defRw"></div>';
  const wm = s.workWindow === "back" ? "back" : "show";
  const winmode = '<h2>작업 창 보기</h2><div class="card wmode"><div class="seg">' +
    [["show", "보면서 하기", "Flow 창을 화면에 띄워요. 진행을 지켜보고 필요하면 바로 이어받아 직접 조작해요."], ["back", "뒤에서 하기", "Flow 창을 내려 두고 뒤에서 생성해요. 화면을 가리지 않아서 다른 일을 하면 돼요."]]
      .map(([k, l]) => '<button class="' + (wm === k ? "on" : "") + '" data-act="setWinMode" data-m="' + k + '">' + l + "</button>").join("") + "</div>" +
    '<p class="muted">' + (wm === "back" ? "뒤에서 하는 중 — 로그인이 필요하거나 막히면 창을 다시 띄워서 알려 드려요." : "보면서 하는 중 — 생성할 때 Flow 창이 앞에 떠요.") + "</p></div>";
  return winmode + '<h2>연결 상태</h2><p class="muted">초록불이면 바로 쓸 수 있어요. 빨간불이면 그 칸의 버튼으로 로그인하거나 연결해 주세요.</p><div class="aiconn open">' + (typeof aiConnHtml === "function" ? aiConnHtml() : "") + "</div>" +
    '<h2>기본으로 쓸 도구 · 모델</h2><p class="muted">한 번 정해 두면 생성 확인창이 이 값으로 바로 열려요. 확인창에서 [바꾸기]로 그때만 바꿀 수도 있어요. 생성 전 승인은 항상 그대로입니다.</p>' +
    '<div class="card aidef"><div class="dh">이미지 기본 도구</div><div class="toolpick">' +
    [["flow", "Google Flow", "Nano Banana 등"], ["codex", "ChatGPT", "GPT Image 2"], ["gemini", "Gemini", "구글 구독"], ["higgsfield", "Higgsfield", "웹 크레딧"]].map(([v, l, sub]) => '<button class="tp' + (it === v ? " on" : "") + '" data-act="setDef" data-k="imgTool" data-v="' + v + '"><b>' + l + "</b><span>" + sub + "</span></button>").join("") + "</div>" + imgModels + "</div>" +
    '<div class="card aidef"><div class="dh">영상 기본 도구</div><div class="toolpick">' +
    [["flow", "Google Flow", "Veo 3.1 Lite 등"], ["runway", "Runway", "Unlimited 모드"], ["higgsfield", "Higgsfield", "웹 크레딧"]].map(([v, l, sub]) => '<button class="tp' + (vt === v ? " on" : "") + '" data-act="setDef" data-k="vidTool" data-v="' + v + '"><b>' + l + "</b><span>" + sub + "</span></button>").join("") + "</div>" + vidModels + "</div>" +
    "";
}
function mountAiDefaults() {
  const s = S.settings || {};
  const a = document.getElementById("defHfImg"); if (a && !a.dataset.on) { a.dataset.on = "1"; modelPicker(a, { site: "hf", kind: "image", model: s.hfImageModel || "", noEst: true, onPick: (x) => setDefault({ hfImageModel: x }) }); }
  const b = document.getElementById("defHfVid"); if (b && !b.dataset.on) { b.dataset.on = "1"; modelPicker(b, { site: "hf", kind: "video", model: s.hfVideoModel || "", noEst: true, onPick: (x) => setDefault({ hfVideoModel: x }) }); }
  const c = document.getElementById("defRw"); if (c && !c.dataset.on) { c.dataset.on = "1"; modelPicker(c, { site: "runway", kind: "video", model: (GEN.sites && GEN.sites.runwayModel) || s.runwayModel || "", onPick: (x) => { call("runway:setModel", { model: x }).catch(() => {}); if (GEN.sites) GEN.sites.runwayModel = x; S.settings.runwayModel = x; toast("기본값을 저장했어요."); } }); }
}
Object.assign(ACT, {
  async setWinMode(d) { try { const m = await call("flow:windowMode", { mode: d.m }); S.settings.workWindow = m; toast(m === "back" ? "이제 Flow 창을 내려 두고 뒤에서 생성해요." : "이제 Flow 창을 띄워서 보면서 생성해요."); } catch (e) { toast(e.message || String(e), true); } render(); },
  async setDef(d) { const patch = {}; patch[d.k] = d.v; S.settings[d.k] = d.v; await setDefault(patch); render(); },
});
