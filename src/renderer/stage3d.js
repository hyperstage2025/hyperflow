// ---------- 무대 3D: ① 도면 넣기 → ② 무대 확인 → ③ 3D·조명 ----------
// 한 번에 한 단계만 보여 준다. 3D 화면은 다시 그려도 시점이 유지되게 한 번만 만든다.
const S3 = { pid: null, v: null, an: null, roles: {}, params: null, crop: null, model: null, step: 0, drag: null,
  viewName: "front", ledGreen: true, linesOn: true, wallsOn: true, auto: false, show: null, host: null, hostModel: null };
const S3_ROLE_COLOR = { stage: "#e8e8ea", led: "#22e06b", wall: "#9fa3ad", truss: "#ffb547", seat: "#7aa2ff", line: "#5d6170", ignore: "#2c2e36" };
const S3_PARAM_LABELS = [["stageH", "무대 높이"], ["ledBottom", "LED 아래 높이"], ["ledH", "LED 높이"], ["trussH", "트러스 높이"], ["wallH", "벽 높이"], ["seatH", "객석 높이"], ["fixtureGap", "조명 간격"]];
const S3_SHOWS = [[null, "조명 끔"], ["basic", "기본"], ["beam", "빔 쇼"], ["warm", "따뜻한"], ["red", "레드"], ["blue", "블루"]];
const s3dec = (b64, T) => { if (!b64) return new T(0); const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new T(u8.buffer); };

function s3Reset() {
  if (window.S3D_VIEW) window.S3D_VIEW.dispose();
  Object.assign(S3, { pid: S.cur && S.cur.id, v: null, an: null, roles: {}, params: null, crop: null, model: null, step: 0, host: null, hostModel: null, show: null, auto: false });
}
async function s3Load() {
  if (S3.pid !== (S.cur && S.cur.id)) s3Reset();
  if (S3.loading) return;
  S3.loading = true;
  try {
    S3.v = await call("s3d:read", { id: S.cur.id });
    if (S3.v.dxf && !S3.an) await s3Analyze(true);
    if (S3.v.built && !S3.model) S3.model = await call("s3d:model", { id: S.cur.id }).catch(() => null);
    // 예전 버전에서 세운 3D에는 조명기 위치가 없다 → 같은 설정으로 한 번 다시 세운다
    if (S3.model && !S3.model.fixtures && S3.an) {
      const r = await call("s3d:build", { id: S.cur.id, roles: S3.roles, params: S3.params, crop: S3.crop }).catch(() => null);
      if (r) { S3.model = r.model; S3.v = r.view; }
    }
  } catch { /* 표시됨 */ }
  finally { S3.loading = false; if (S.tab === "stage3d") render(); }
}
async function s3Analyze(quiet) {
  const a = await (quiet ? call("s3d:analyze", { id: S.cur.id }) : busy("도면을 읽는 중입니다.", () => call("s3d:analyze", { id: S.cur.id })));
  a.segF = s3dec(a.seg, Float32Array); a.layF = s3dec(a.lay, Uint16Array);
  S3.an = a; S3.roles = {}; for (const l of a.layers) S3.roles[l.name] = l.role;
  S3.params = Object.assign({}, a.params); S3.crop = a.crop || null;
}
const s3Step = () => S3.step || (!S3.v || !S3.v.dxf ? 1 : S3.model ? 3 : 2);

function tabStage3d() {
  if (S3.pid !== (S.cur && S.cur.id) || (!S3.v && !S3.loading)) { s3Load(); return '<div class="card muted">무대 3D를 불러오는 중입니다…</div>'; }
  const v = S3.v || {}, step = s3Step();
  setTimeout(s3AfterRender, 0);
  const can = (n) => n === 1 || (n === 2 && v.dxf) || (n === 3 && S3.model);
  const pills = '<div class="s3steps">' + [[1, "도면 넣기"], [2, "무대 확인"], [3, "3D · 조명"]].map(([n, t]) =>
    '<button class="s3st' + (n === step ? " on" : "") + (n < step ? " done" : "") + '"' + (can(n) ? ' data-act="s3Go" data-n="' + n + '"' : " disabled") + '><span>' + (n < step ? "✓" : n) + "</span>" + t + "</button>").join('<i class="s3bar"></i>') + "</div>";
  let body = "";
  if (step === 1) body = s3Step1(v);
  else if (step === 2) body = S3.an ? s3Step2() : '<div class="card muted">도면을 읽는 중입니다…</div>';
  else body = s3Step3(v);
  return pills + body;
}

function s3Step1(v) {
  return '<div class="drop s3big" data-drop="stage3d"><div class="s3bigin">' + ico("board") +
    "<h2>무대 도면을 여기에 끌어다 놓으세요</h2><p class=\"muted\">DWG · DXF 캐드 도면, PDF 도면, JPG · PNG 사진이나 손그림 모두 됩니다</p>" +
    btn("도면 고르기", "s3Pick", { cls: "primary" }) +
    (v.source ? '<p class="muted mt8">지금 도면: <b>' + esc(v.source.split(/[\\/]/).pop()) + "</b> — 다른 도면을 넣으면 바뀝니다</p>" : "") + "</div></div>";
}

function s3Step2() {
  const a = S3.an, cnt = {};
  for (const l of a.layers) if (l.segs || l.faces) cnt[S3.roles[l.name]] = (cnt[S3.roles[l.name]] || 0) + 1;
  const found = ["stage", "led", "truss", "seat", "wall"].filter((r) => cnt[r]).map((r) => '<span class="s3chip" data-role="' + r + '">' + esc(a.roleNames[r]) + " " + cnt[r] + "</span>").join("") || '<span class="muted">찾은 것이 없습니다 — 아래 "레이어 고치기"에서 직접 정해 주세요</span>';
  const opt = (cur) => a.roles.map((r) => '<option value="' + r + '"' + (r === cur ? " selected" : "") + ">" + esc(a.roleNames[r]) + "</option>").join("");
  const rows = a.layers.filter((l) => l.segs || l.faces).map((l) => '<tr><td><span class="s3sw" data-role="' + esc(S3.roles[l.name]) + '"></span>' + esc(l.name) + '</td><td class="muted">' + l.polys +
    '</td><td><select class="s3role" data-layer="' + esc(l.name) + '">' + opt(S3.roles[l.name]) + "</select></td></tr>").join("");
  const params = S3_PARAM_LABELS.map(([k, lab]) => '<label class="f"><span>' + lab + ' (m)</span><input class="s3p" data-k="' + k + '" type="number" step="0.1" value="' + esc(S3.params[k]) + '"></label>').join("") +
    '<label class="f"><span>도면 단위</span><select class="s3p" data-k="units">' + [["auto", "자동 (" + a.units + ")"], ["mm", "mm"], ["cm", "cm"], ["m", "m"]].map(([k, l]) => '<option value="' + k + '"' + (S3.params.units === k ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select></label>";
  return '<div class="s3two"><div class="card s3plan"><div class="s3hint">무대 평면도 부분만 <b>드래그</b>해서 고르세요 ' + btn("전체", "s3CropAll", { cls: "small ghost" }) + '</div><canvas id="s3Plan"></canvas>' +
    '<div class="muted">' + (S3.crop ? "영역을 골랐습니다" : "지금: 도면 전체") + (a.truncated ? " · 도형이 너무 많아 일부만 읽었습니다" : "") + "</div></div>" +
    '<div class="card s3side"><h3>찾은 것</h3><div class="s3chips">' + found + "</div>" +
    '<p class="muted">레이어 이름으로 자동으로 골랐어요. 도면의 색이 틀린 부분만 고치면 됩니다.</p>' +
    '<details class="s3det"' + (S3.v && S3.v.from === "pdf" ? " open" : "") + '><summary>' + (S3.v && S3.v.from === "pdf" ? "선 색깔마다 무엇인지 정하기" : "레이어 고치기") + '</summary><div class="s3tbl"><table><tbody>' + rows + "</tbody></table></div></details>" +
    '<details class="s3det"><summary>높이 고치기</summary><div class="cols s3params">' + params + "</div></details>" +
    '<div class="s3go">' + btn("3D로 세우기", "s3Build", { ic: "play", cls: "primary" }) + "</div></div></div>";
}

function s3Step3(v) {
  const m = S3.model;
  const tb = (act, label, on, data, title) => '<button class="s3tb' + (on ? " on" : "") + '" data-act="' + act + '"' + (data ? Object.entries(data).map(([k, x]) => " data-" + k + '="' + esc(x) + '"').join("") : "") + (title ? ' title="' + esc(title) + '"' : "") + ">" + label + "</button>";
  const views = [["front", "객석"], ["left", "왼쪽"], ["right", "오른쪽"], ["top", "위"], ["back", "뒤"]].map(([k, l]) => tb("s3View", l, S3.viewName === k, { v: k })).join("");
  const shows = S3_SHOWS.map(([k, l]) => tb("s3Show", l, S3.show === k, { s: k || "" })).join("");
  const gal = [].concat((v.rendersList || []).map((o) => Object.assign({ k: "렌더" }, o)), (v.shotsList || []).map((o) => Object.assign({ k: "캡처" }, o))).slice(0, 24);
  return '<div class="s3stage"><div class="s3view" id="s3View"></div>' +
    '<div class="s3ov s3tl">' + views + '<i class="s3sep"></i>' + tb("s3Auto", S3.auto ? "자동 회전 중" : "자동 회전", S3.auto, null, "무대를 천천히 돌려 봅니다") + tb("s3Yaw", "무대 방향 ↻", false, null, "객석 방향이 반대면 90°씩 돌리세요") + "</div>" +
    '<div class="s3ov s3tr">' + shows + "</div>" +
    '<div class="s3ov s3bl">' + '<button class="s3tb' + (S3.ledSrc ? " on" : "") + '" data-act="s3LedPick" title="A컷·후보·영상을 LED에 얹어 무대와 어울리는지 봅니다">' + (S3.ledSrc ? "LED 영상 바꾸기" : "LED에 영상 얹기") + "</button>" + tb("s3Led", "LED 그린", S3.ledGreen && !S3.ledSrc) + tb("s3Walls", "벽", S3.wallsOn) + tb("s3Lines", "참고선", S3.linesOn) + "</div>" +
    '<div class="s3ov s3br">' + tb("s3Shot", S3.show ? "조명 렌더 저장" : "사진 저장", false) + '<button class="s3tb primary" data-act="s3Render">AI 실사 렌더</button></div>' +
    '<div class="s3help">마우스 드래그: 돌리기 · 휠: 확대 · 오른쪽 드래그: 이동</div></div>' +
    '<div class="row spread s3under"><span class="muted">' + esc((m.size || []).map((x) => x.toFixed(1)).join(" × ")) + " m · 조명기 " + (m.fixtures || []).length + "대</span><span>" +
    btn("블렌더로 열기", "s3Blender", { cls: "small ghost" }) + btn("스케치업 파일", "s3ShowFile", { cls: "small ghost", data: { f: "무대3D.dae" } }) + btn("도면 다시 고르기", "s3Go", { cls: "small ghost", data: { n: 2 } }) + "</span></div>" +
    (gal.length ? '<div class="sect"><h2>저장한 이미지 <span class="muted">06_무대3D 폴더</span></h2><div class="outs">' + gal.map((o) => '<div class="out" data-act="genShow" data-path="' + esc(o.path) + '"><img src="' + esc(o.url) + '" alt=""><span>' + esc(o.k) + " · " + esc(o.name) + "</span></div>").join("") + "</div></div>" : "");
}

// 2D 도면 + 영역 드래그
function s3DrawPlan() {
  const c = document.getElementById("s3Plan"); if (!c || !S3.an) return;
  const a = S3.an, W = c.clientWidth || 600, H = c.clientHeight || 420, dpr = window.devicePixelRatio || 1;
  c.width = W * dpr; c.height = H * dpr;
  const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = "#121318"; g.fillRect(0, 0, W, H);
  const [x0, y0, x1, y1] = a.bbox, bw = Math.max(1e-9, x1 - x0), bh = Math.max(1e-9, y1 - y0);
  const s = Math.min((W - 20) / bw, (H - 20) / bh), ox = (W - bw * s) / 2, oy = (H - bh * s) / 2;
  S3.tf = { s, ox, oy, x0, y1 };
  const P = (x, y) => [ox + (x - x0) * s, oy + (y1 - y) * s];
  const byRole = {}, names = a.layerNames;
  for (let i = 0, k = 0; i < a.segF.length; i += 4, k++) { const role = S3.roles[names[a.layF[k]]] || "line"; (byRole[role] = byRole[role] || []).push(i); }
  for (const role of ["ignore", "line", "seat", "wall", "stage", "truss", "led"]) {
    const list = byRole[role]; if (!list) continue;
    g.strokeStyle = S3_ROLE_COLOR[role]; g.lineWidth = role === "led" ? 2 : 1; g.globalAlpha = role === "ignore" ? 0.35 : 1;
    g.beginPath();
    for (const i of list) { const p = P(a.segF[i], a.segF[i + 1]), q = P(a.segF[i + 2], a.segF[i + 3]); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
    g.stroke();
  }
  g.globalAlpha = 1;
  const cr = S3.drag ? S3.drag.rect : S3.crop;
  if (cr) {
    const p = P(Math.min(cr[0], cr[2]), Math.max(cr[1], cr[3])), q = P(Math.max(cr[0], cr[2]), Math.min(cr[1], cr[3]));
    g.fillStyle = "rgba(255,77,141,.12)"; g.fillRect(p[0], p[1], q[0] - p[0], q[1] - p[1]);
    g.strokeStyle = "#ff4d8d"; g.lineWidth = 2; g.strokeRect(p[0], p[1], q[0] - p[0], q[1] - p[1]);
  }
}
function s3AfterRender() {
  s3DrawPlan();
  const c = document.getElementById("s3Plan");
  if (c && !c.__bound) {
    c.__bound = true;
    const toD = (e) => { const r = c.getBoundingClientRect(), t = S3.tf; return [t.x0 + (e.clientX - r.left - t.ox) / t.s, t.y1 - (e.clientY - r.top - t.oy) / t.s]; };
    c.onmousedown = (e) => { const p = toD(e); S3.drag = { start: p, rect: [p[0], p[1], p[0], p[1]] }; };
    c.onmousemove = (e) => { if (!S3.drag) return; const p = toD(e); S3.drag.rect = [S3.drag.start[0], S3.drag.start[1], p[0], p[1]]; s3DrawPlan(); };
    c.onmouseup = () => {
      if (!S3.drag) return;
      const r = S3.drag.rect; S3.drag = null;
      if (Math.abs(r[2] - r[0]) * S3.tf.s > 12 && Math.abs(r[3] - r[1]) * S3.tf.s > 12) S3.crop = r;
      render();
    };
  }
  // 3D: 한 번 만든 화면을 그대로 다시 붙인다 (시점·조명 유지)
  const box = document.getElementById("s3View");
  if (box && S3.model) {
    if (S3.host && S3.hostModel === S3.model) { if (S3.host.parentNode !== box) { box.appendChild(S3.host); window.dispatchEvent(new Event("resize")); } return; }
    const go = () => {
      S3.host = document.createElement("div"); S3.host.className = "s3host"; box.appendChild(S3.host); S3.hostModel = S3.model;
      const V = window.S3D_VIEW;
      V.mount(S3.host, S3.model); V.setLed(S3.ledGreen); V.setLines(S3.linesOn); V.setRole("wall", S3.wallsOn); V.setAutoRotate(S3.auto); V.setShow(S3.show);
      if (S3.ledSrc && V.setLedMedia) V.setLedMedia(S3.ledSrc);
    };
    if (window.S3D_VIEW) go(); else window.addEventListener("s3d-ready", go, { once: true });
  }
}
document.addEventListener("change", (e) => {
  if (e.target.classList && e.target.classList.contains("s3role")) { S3.roles[e.target.dataset.layer] = e.target.value; const sw = e.target.closest("tr").querySelector(".s3sw"); if (sw) sw.dataset.role = e.target.value; s3DrawPlan(); }
  if (e.target.classList && e.target.classList.contains("s3p")) { const k = e.target.dataset.k; S3.params[k] = k === "units" ? e.target.value : Number(e.target.value); }
});

// AI 실사 렌더 확인창
function s3RenderDialog(shotUrl) {
  const green = S3.ledGreen;
  const light = S3.show ? "Keep the lighting colors and beam directions from the reference." : "Dramatic stage lighting, moving head beams, light haze.";
  const base = "Photorealistic render of this exact concert stage, same camera angle. Keep every shape, size and position of the stage, LED screens and trusses exactly as in the reference. " +
    light + " Dark arena, audience silhouettes in front. " + (green ? "LED screens are flat pure chroma green (#00FF00), evenly lit." : "LED screens show colorful abstract visuals.") + " No text, no logos.";
  return new Promise((resolve) => {
    const m = dialogBox('<h2>AI 실사 렌더를 만들까요?</h2><div class="vrow"><img src="' + esc(shotUrl) + '" alt=""><div class="vrowb">' +
      "<b>만드는 것</b><p class=\"muted\">지금 화면을 레퍼런스로, 같은 시점·같은 무대 모양의 실사 렌더 1장을 만듭니다. " + (S3.show ? "지금 켠 조명 색과 빔 방향을 따릅니다. " : "조명(무빙 빔·헤이즈)을 넣습니다. ") +
      (green ? "LED는 합성용 초록색으로 채웁니다." : "LED에는 공연 영상 느낌을 넣습니다.") + "</p></div></div>" +
      '<details class="s3det"><summary>보내는 프롬프트 보기 · 고치기 (영어)</summary><textarea id="s3Pr" rows="5">' + esc(base) + "</textarea></details>" +
      '<p class="sub">Google Flow · Nano Banana 2.1 · 1장 · 크레딧은 Flow 화면 표시 기준. 이 프로젝트에 Flow 생성 위치가 지정되어 있어야 합니다.</p>' +
      '<div class="row end"><button class="btn" id="s3No">취소</button><button class="btn primary" id="s3Yes">' + ico("play") + "렌더 시작 · 1장</button></div>", "wide");
    $("#s3No", m).onclick = () => { closeDialog(); resolve(null); };
    $("#s3Yes", m).onclick = () => { const p = $("#s3Pr", m).value.trim(); closeDialog(); resolve(p); };
  });
}

async function s3Capture(kind, name) {
  if (!window.S3D_VIEW || !S3.model) throw new Error("먼저 3D로 세워 주세요.");
  const blob = await window.S3D_VIEW.capture(1920, 1080);
  const file = await upload(blob, "shot.png");
  const r = await call(kind === "render" ? "s3d:saveRender" : "s3d:saveShot", { id: S.cur.id, file, name });
  S3.v = r.view;
  return r.path;
}
const s3Btn = (act, on, label) => { const b = document.querySelector('[data-act="' + act + '"]'); if (b) { b.classList.toggle("on", !!on); if (label) b.textContent = label; } };

Object.assign(ACT, {
  s3Go(d) { S3.step = Number(d.n); if (S3.step === 3 && !S3.model) S3.step = 2; render(); },
  async s3Pick() { const files = await pickUpload(".dxf,.dwg,.pdf,.png,.jpg,.jpeg,.webp", false); if (files.length) await ACT.s3Import(files[0]); },
  async s3Import(file) {
    const ext = String(file).toLowerCase().split(".").pop();
    if (ext === "pdf") return s3FromPdf(file);
    if (["png", "jpg", "jpeg", "webp"].includes(ext)) return s3FromImage(file);
    try {
      S3.v = await busy("도면을 넣는 중입니다. DWG는 변환에 1~2분 걸릴 수 있습니다.", () => call("s3d:import", { id: S.cur.id, file }));
      if (window.S3D_VIEW) window.S3D_VIEW.dispose();
      S3.an = null; S3.model = null; S3.crop = null; S3.host = null; S3.step = 2;
      await s3Analyze(false);
    } catch { /* 표시됨 */ }
    render();
  },
  s3CropAll() { S3.crop = null; render(); },
  async s3Build() {
    const r = await busy("3D로 세우는 중입니다.", () => call("s3d:build", { id: S.cur.id, roles: S3.roles, params: S3.params, crop: S3.crop }));
    if (window.S3D_VIEW) window.S3D_VIEW.dispose();
    S3.model = r.model; S3.v = r.view; S3.host = null; S3.step = 3;
    render();
    toast("3D로 세웠습니다. 마우스로 돌려 보고, 오른쪽 위에서 조명을 켜 보세요.");
  },
  s3View(d) { S3.viewName = d.v; if (window.S3D_VIEW) window.S3D_VIEW.view(d.v); document.querySelectorAll('[data-act="s3View"]').forEach((b) => b.classList.toggle("on", b.dataset.v === d.v)); },
  s3Auto() { S3.auto = !S3.auto; if (window.S3D_VIEW) window.S3D_VIEW.setAutoRotate(S3.auto); s3Btn("s3Auto", S3.auto, S3.auto ? "자동 회전 중" : "자동 회전"); },
  s3Yaw() {
    const y = ((S3.params.yaw || 0) + 90) % 360;
    S3.params.yaw = y; if (S3.model.params) S3.model.params.yaw = y;
    if (window.S3D_VIEW) window.S3D_VIEW.setYaw(y);
    call("s3d:setParams", { id: S.cur.id, params: { yaw: y } }).catch(() => {});
  },
  s3Show(d) {
    S3.show = d.s || null;
    if (window.S3D_VIEW) window.S3D_VIEW.setShow(S3.show);
    document.querySelectorAll('[data-act="s3Show"]').forEach((b) => b.classList.toggle("on", (b.dataset.s || null) === S3.show));
    s3Btn("s3Shot", false, S3.show ? "조명 렌더 저장" : "사진 저장");
  },
  s3Led() { S3.ledGreen = !S3.ledGreen; if (window.S3D_VIEW) window.S3D_VIEW.setLed(S3.ledGreen); s3Btn("s3Led", S3.ledGreen); },
  s3Lines() { S3.linesOn = !S3.linesOn; if (window.S3D_VIEW) window.S3D_VIEW.setLines(S3.linesOn); s3Btn("s3Lines", S3.linesOn); },
  s3Walls() { S3.wallsOn = !S3.wallsOn; if (window.S3D_VIEW) window.S3D_VIEW.setRole("wall", S3.wallsOn); s3Btn("s3Walls", S3.wallsOn); },
  async s3Shot() {
    const lit = !!S3.show;
    await busy("저장하는 중입니다.", () => s3Capture(lit ? "render" : "shot", (lit ? "조명렌더_" + S3.show : "장면") + "_" + S3.viewName));
    toast(lit ? "조명 렌더를 06_무대3D/렌더에 저장했습니다." : "06_무대3D/캡처에 저장했습니다."); render();
  },
  async s3Render() {
    const shot = await busy("화면을 캡처하는 중입니다.", () => s3Capture("shot", "AI용_" + S3.viewName));
    const last = (S3.v.shotsList || [])[0];
    const prompt = await s3RenderDialog(last ? last.url : "");
    if (!prompt) return render();
    try {
      S3.v = await busy("Flow에서 렌더하는 중입니다. 1~2분 걸립니다.", () => call("s3d:render", { id: S.cur.id, shot, prompt, approved: true, tool: "flow" }));
      toast("AI 렌더를 06_무대3D/렌더에 저장했습니다.");
    } catch { /* 표시됨 */ }
    render();
  },
  async s3Blender() {
    if (!S3.v.blender) { const f = (S3.v.files || []).find((x) => x.name === "무대3D.obj"); if (f) call("shell:show", { target: f.path }); return toast("이 PC에서 블렌더를 찾지 못했습니다. 블렌더에서 OBJ 파일을 가져오기 하세요 (폴더를 열었습니다).", true); }
    S3.v = await busy("블렌더 파일을 만드는 중입니다. 처음엔 1분쯤 걸립니다.", () => call("s3d:blender", { id: S.cur.id, open: true }));
    toast("06_무대3D/무대3D.blend 를 열었습니다."); render();
  },
  s3ShowFile(d) { const f = (S3.v.files || []).find((x) => x.name === d.f); if (f) call("shell:show", { target: f.path }); else toast("먼저 3D로 세워 주세요.", true); },
});


// ---------- PDF · 이미지 도면 ----------
// 도면의 실제 가로 길이를 물어 크기를 맞춘다. 이미지는 기획 담당이 그림을 읽어 배치를 만든다 (생성 아님 · 크레딧 없음).
function s3AskSize(kind, name, pages) {
  return new Promise((resolve) => {
    const m = dialogBox("<h2>" + (kind === "pdf" ? "PDF 도면 넣기" : "이미지 도면 넣기") + "</h2>" +
      '<p class="sub">' + esc(name) + "</p>" +
      (kind === "image" ? '<div class="note">' + ico("spark") + "<div>기획 담당(Claude · ChatGPT · Gemini 중 설정한 것)이 그림을 보고 무대·LED·트러스·객석 위치를 숫자로 옮겨요. 그림을 만드는 게 아니라 읽기만 해서 크레딧이 들지 않아요. 1~2분 걸려요.</div></div>" : "") +
      '<div class="cols"><label class="f"><span>도면 전체 가로 실제 길이 (m)</span><input id="s3W" type="number" min="1" step="0.5" value="' + (kind === "pdf" ? 30 : "") + '" placeholder="' + (kind === "pdf" ? "" : "모르면 비워 두세요") + '"></label>' +
      (pages > 1 ? '<label class="f"><span>쪽 (전체 ' + pages + "쪽)</span><input id=\"s3Pg\" type=\"number\" min=\"1\" max=\"" + pages + '" value="1"></label>' : "") + "</div>" +
      (kind === "image" ? '<label class="f"><span>메모 (선택)</span><textarea id="s3Note" rows="2" placeholder="예) 가운데 런웨이, 무대 뒤에 LED 20m, 객석은 좌우 두 블록"></textarea></label>' : "") +
      '<p class="muted">' + (kind === "pdf" ? "PDF의 선을 그대로 가져와요. 다음 화면에서 선 색깔별로 무대·LED·객석을 정하면 됩니다. 스캔한 PDF면 자동으로 그림 읽기로 넘어가요." : "다음 화면에서 틀린 부분을 고칠 수 있어요.") + "</p>" +
      '<div class="row end"><button class="btn" id="s3No">취소</button><button class="btn primary" id="s3Yes">넣기</button></div>');
    $("#s3No", m).onclick = () => { closeDialog(); resolve(null); };
    $("#s3Yes", m).onclick = () => { const r = { widthM: Number($("#s3W", m).value) || 0, page: $("#s3Pg", m) ? Number($("#s3Pg", m).value) || 1 : 1, note: $("#s3Note", m) ? $("#s3Note", m).value.trim() : "" }; closeDialog(); resolve(r); };
  });
}
async function s3After(v) {
  S3.v = v;
  if (window.S3D_VIEW) window.S3D_VIEW.dispose();
  S3.an = null; S3.model = null; S3.crop = null; S3.host = null; S3.step = 2;
  await s3Analyze(false);
  render();
}
async function s3FromImage(file, png, name) {
  const nm = name || String(file).split(/[\\/]/).pop();
  const o = await s3AskSize("image", nm, 1); if (!o) return;
  try {
    const v = await busy("기획 담당이 도면 그림을 읽는 중입니다. 보통 30초~2분 걸려요.", () => call("s3d:importImage", { id: S.cur.id, file, png, name: nm, widthM: o.widthM, note: o.note }));
    await s3After(v);
    if (S3.v.planNotes) toast("도면을 읽었어요. " + S3.v.planNotes);
  } catch { render(); }
}
let s3Pdfjs = null;
async function s3Pdf() {
  if (!s3Pdfjs) { s3Pdfjs = await import("./vendor/pdf.min.mjs"); s3Pdfjs.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.mjs"; }
  return s3Pdfjs;
}
const S3_COLOR_NAMES = [["검정", 0, 0, 0], ["회색", 128, 128, 128], ["빨강", 230, 30, 30], ["주황", 240, 140, 20], ["노랑", 235, 220, 30], ["초록", 30, 180, 60], ["하늘", 40, 190, 230], ["파랑", 30, 70, 220], ["보라", 140, 60, 200], ["분홍", 240, 100, 180], ["갈색", 140, 90, 40]];
function s3ColorName(rgb) {
  let best = S3_COLOR_NAMES[0], bd = Infinity;
  for (const c of S3_COLOR_NAMES) { const d = (c[1] - rgb[0]) ** 2 + (c[2] - rgb[1]) ** 2 + (c[3] - rgb[2]) ** 2; if (d < bd) { bd = d; best = c; } }
  const hex = "#" + rgb.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  return "색_" + best[0] + " " + hex;
}
const s3Rgb = (args) => {
  if (typeof args[0] === "string") { const h = args[0].replace("#", ""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  const a = Array.from(args).map(Number);
  return a.length >= 3 ? a.slice(0, 3).map((x) => (x <= 1 ? x * 255 : x)) : [(a[0] <= 1 ? a[0] * 255 : a[0]), (a[0] <= 1 ? a[0] * 255 : a[0]), (a[0] <= 1 ? a[0] * 255 : a[0])];
};
// 한 쪽의 선·면을 색깔별 레이어로 뽑는다 (pdf.js 4 연산 목록)
async function s3PdfLines(page) {
  const P = await s3Pdf(), O = P.OPS;
  const ol = await page.getOperatorList();
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let ctm = [1, 0, 0, 1, 0, 0], stroke = [0, 0, 0], fill = [0, 0, 0];
  const stack = [], layers = {}; let pend = [], total = 0;
  const flush = (useFill) => {
    if (!pend.length) return;
    const name = s3ColorName(useFill ? fill : stroke);
    for (const pl of pend) if (pl.pts.length >= 2 && total < 400000) { (layers[name] = layers[name] || []).push(pl); total += pl.pts.length; }
    pend = [];
  };
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], a = ol.argsArray[i];
    if (fn === O.save) stack.push([ctm, stroke, fill]);
    else if (fn === O.restore) { const s = stack.pop(); if (s) [ctm, stroke, fill] = s; }
    else if (fn === O.transform) ctm = mul(ctm, a);
    else if (fn === O.paintFormXObjectBegin) { stack.push([ctm, stroke, fill]); if (a && a[0]) ctm = mul(ctm, a[0]); }
    else if (fn === O.paintFormXObjectEnd) { const s = stack.pop(); if (s) [ctm, stroke, fill] = s; }
    else if (fn === O.setStrokeRGBColor || fn === O.setStrokeGray || fn === O.setStrokeColor || fn === O.setStrokeCMYKColor) { try { stroke = fn === O.setStrokeCMYKColor ? [255 * (1 - a[0]) * (1 - a[3]), 255 * (1 - a[1]) * (1 - a[3]), 255 * (1 - a[2]) * (1 - a[3])] : s3Rgb(a); } catch {} }
    else if (fn === O.setFillRGBColor || fn === O.setFillGray || fn === O.setFillColor || fn === O.setFillCMYKColor) { try { fill = fn === O.setFillCMYKColor ? [255 * (1 - a[0]) * (1 - a[3]), 255 * (1 - a[1]) * (1 - a[3]), 255 * (1 - a[2]) * (1 - a[3])] : s3Rgb(a); } catch {} }
    else if (fn === O.constructPath) {
      const ops = a[0], co = a[1]; let k = 0, cur = null, last = [0, 0];
      for (const op of ops) {
        if (op === O.moveTo) { cur = { pts: [ap(ctm, co[k], co[k + 1])], closed: false }; pend.push(cur); last = [co[k], co[k + 1]]; k += 2; }
        else if (op === O.lineTo) { if (!cur) { cur = { pts: [ap(ctm, last[0], last[1])], closed: false }; pend.push(cur); } cur.pts.push(ap(ctm, co[k], co[k + 1])); last = [co[k], co[k + 1]]; k += 2; }
        else if (op === O.curveTo || op === O.curveTo2 || op === O.curveTo3) {
          const n = op === O.curveTo ? 6 : 4;
          const c = op === O.curveTo ? [co[k], co[k + 1], co[k + 2], co[k + 3], co[k + 4], co[k + 5]] : op === O.curveTo2 ? [last[0], last[1], co[k], co[k + 1], co[k + 2], co[k + 3]] : [co[k], co[k + 1], co[k + 2], co[k + 3], co[k + 2], co[k + 3]];
          if (!cur) { cur = { pts: [ap(ctm, last[0], last[1])], closed: false }; pend.push(cur); }
          for (let t = 1; t <= 6; t++) { const u = t / 6, v = 1 - u; const x = v * v * v * last[0] + 3 * v * v * u * c[0] + 3 * v * u * u * c[2] + u * u * u * c[4], y = v * v * v * last[1] + 3 * v * v * u * c[1] + 3 * v * u * u * c[3] + u * u * u * c[5]; cur.pts.push(ap(ctm, x, y)); }
          last = [c[4], c[5]]; k += n;
        } else if (op === O.closePath) { if (cur) cur.closed = true; }
        else if (op === O.rectangle) { const [x, y, w, h] = [co[k], co[k + 1], co[k + 2], co[k + 3]]; pend.push({ pts: [ap(ctm, x, y), ap(ctm, x + w, y), ap(ctm, x + w, y + h), ap(ctm, x, y + h)], closed: true }); cur = null; k += 4; }
      }
    }
    else if (fn === O.stroke || fn === O.closeStroke) flush(false);
    else if (fn === O.fill || fn === O.eoFill || fn === O.fillStroke || fn === O.eoFillStroke || fn === O.closeFillStroke || fn === O.closeEOFillStroke) flush(fn === O.fill || fn === O.eoFill);
    else if (fn === O.endPath) pend = [];
  }
  return { layers, total };
}
async function s3FromPdf(file) {
  const name = String(file).split(/[\\/]/).pop();
  let doc;
  try {
    const P = await s3Pdf();
    const buf = await (await fetch("/file?p=" + encodeURIComponent(file))).arrayBuffer();
    doc = await P.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  } catch (e) { return toast("PDF를 열지 못했습니다: " + (e.message || e), true); }
  const o = await s3AskSize("pdf", name, doc.numPages); if (!o) return;
  const page = await doc.getPage(Math.min(doc.numPages, Math.max(1, o.page)));
  const got = await busy("PDF에서 선을 뽑는 중입니다.", () => s3PdfLines(page));
  if (got.total < 12) {
    // 스캔한 PDF: 그림으로 바꿔 기획 담당이 읽게 한다
    toast("선이 거의 없는 PDF(스캔본)라서 그림으로 읽을게요.");
    const vp0 = page.getViewport({ scale: 1 }), sc = Math.min(4, 2200 / Math.max(vp0.width, vp0.height)), vp = page.getViewport({ scale: sc });
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    const png = c.toDataURL("image/png");
    try {
      const v = await busy("기획 담당이 도면 그림을 읽는 중입니다. 보통 30초~2분 걸려요.", () => call("s3d:importImage", { id: S.cur.id, png, name, widthM: o.widthM, note: "" }));
      await s3After(v);
    } catch { render(); }
    return;
  }
  try {
    const v = await busy("도면으로 바꾸는 중입니다.", () => call("s3d:importVector", { id: S.cur.id, file, name, layers: got.layers, widthM: o.widthM }));
    await s3After(v);
    toast("PDF 선을 색깔별로 나눴어요. '레이어 고치기'에서 색마다 무대·LED·객석을 정해 주세요.");
  } catch { render(); }
}


// ---------- LED에 영상 얹어 보기 ----------
function s3Media() {
  const g = S.gen, out = [];
  if (!g) return out;
  for (const it of g.items || []) {
    for (const v of it.videos || []) if (v.url) out.push({ k: "영상", t: it.title, url: v.aUrl || v.url, thumb: v.srcUrl || "", video: true, a: !!v.liked });
    for (const r of it.results || []) if (r.url || r.aUrl) out.push({ k: r.aFile ? "A컷" : r.liked ? "좋음" : "후보", t: it.title, url: r.fitUrl || r.aUrl || r.url, thumb: r.url || r.aUrl, a: !!r.aFile });
  }
  return out.sort((x, y) => (y.a - x.a) || (x.k === "영상" ? -1 : 0)).slice(0, 60);
}
Object.assign(ACT, {
  s3LedPick() {
    const list = s3Media();
    const m = dialogBox("<h2>LED에 얹어 보기</h2><p class=\"sub\">무대 위 LED에 우리 영상·시안을 띄워서 무대와 어울리는지 봅니다. LED 전체를 한 화면으로 펼쳐요.</p>" +
      (list.length ? '<div class="s3pick">' + list.map((x, i) => '<button data-i="' + i + '">' + (x.video ? (x.thumb ? '<img src="' + esc(x.thumb) + '" alt="">' : '<div class="vph">▶</div>') : '<img src="' + esc(x.thumb) + '" alt="">') + "<span><b>" + esc(x.k) + "</b> " + esc(x.t) + "</span></button>").join("") + "</div>"
        : '<p class="muted">아직 후보·A컷·영상이 없어요. 파일에서 골라 올릴 수 있어요.</p>') +
      '<div class="row spread"><button class="btn ghost" id="lpFile">' + ico("folder") + "파일에서 고르기</button><div class=\"row\">" + (S3.ledSrc ? '<button class="btn" id="lpOff">LED 비우기</button>' : "") + '<button class="btn" id="lpNo">닫기</button></div></div>', "wide");
    m.querySelectorAll(".s3pick [data-i]").forEach((b) => (b.onclick = () => { closeDialog(); ACT.s3OnLed({ url: list[+b.dataset.i].url }); }));
    $("#lpNo", m).onclick = closeDialog;
    if ($("#lpOff", m)) $("#lpOff", m).onclick = () => { closeDialog(); S3.ledSrc = null; if (window.S3D_VIEW) S3D_VIEW.setLedMedia(null); render(); };
    $("#lpFile", m).onclick = async () => { closeDialog(); const f = await pickUpload("image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm", false); if (f.length) ACT.s3OnLed({ url: "/file?p=" + encodeURIComponent(f[0]) }); };
  },
  // 어디서든 '무대에 띄워 보기' → 무대 3D의 LED에 얹는다
  async s3OnLed(d) {
    S3.ledSrc = d.url || null;
    if (S.tab !== "stage3d") {
      S.tab = "stage3d"; S.navKey = "stage3d";
      if (S3.pid !== S.cur.id || !S3.v) { render(); return; } // 불러온 뒤 자동으로 얹는다
    }
    if (!S3.model) { S3.step = 1; render(); return toast("무대 3D를 먼저 세워 주세요. 세우면 이 그림을 LED에 바로 얹어 드려요.", true); }
    S3.step = 3; render();
    setTimeout(() => { if (window.S3D_VIEW && S3.host) S3D_VIEW.setLedMedia(S3.ledSrc); }, 60);
  },
});
