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
async function s3Analyze(quiet) {
  const a = await (quiet ? call("s3d:analyze", { id: S.cur.id }) : busy("도면을 읽는 중입니다.", () => call("s3d:analyze", { id: S.cur.id })));
  a.segF = s3dec(a.seg, Float32Array); a.layF = s3dec(a.lay, Uint16Array);
  S3.an = a; S3.roles = {}; for (const l of a.layers) S3.roles[l.name] = l.role;
  S3.params = Object.assign({}, a.params); S3.crop = a.crop || null;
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
  s3Mount3D();
}
document.addEventListener("change", (e) => {
  if (e.target.classList && e.target.classList.contains("s3role")) { S3.roles[e.target.dataset.layer] = e.target.value; const sw = e.target.closest("tr").querySelector(".s3sw"); if (sw) sw.dataset.role = e.target.value; s3DrawPlan(); }
  if (e.target.classList && e.target.classList.contains("s3p")) { const k = e.target.dataset.k; S3.params[k] = k === "units" ? e.target.value : Number(e.target.value); }
});

// AI 실사 렌더 확인창
function s3RenderDialog(shotUrl) {
  const green = S3.ledGreen;
  const light = S3.show ? "Keep the lighting colors and beam directions from the reference." : "Dramatic stage lighting, moving head beams, light haze.";
  const base = "Real photo of this exact concert stage, same camera, same layout. Keep stage, LED, truss and lights exactly. " +
    light + " Black glossy stage floor, real haze, dark arena, audience silhouettes. " + (green ? "LED screens flat chroma green #00FF00." : "LED screens show abstract visuals.") + " No text, no logos.";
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

const s3Btn = (act, on, label) => { const b = document.querySelector('[data-act="' + act + '"]'); if (b) { b.classList.toggle("on", !!on); if (label) b.textContent = label; } };

Object.assign(ACT, {
  s3Go(d) { S3.step = Number(d.n); if (S3.step === 3 && !S3.spec && !s3CadN()) S3.step = 2; render(); },
  s3Choose() { S3.step = "choose"; render(); },
  // 3D 무대 단계 이동 (① ② ③)
  stg3(d) {
    const n = Number(d.n);
    if (n === 2) { S.tab = "cad"; if (window.CU) CU.view = "model"; render(); return; }
    S.tab = "stage3d";
    if (n === 3) { S3.step = 3; S3.cadStale = true; }
    else S3.step = S3.make === "spec" ? (S3.spec ? 2 : 1) : "choose";
    render();
  },
  s3Make(d) {
    S3.make = d.k;
    if (d.k === "spec") { S3.step = S3.spec ? 2 : 1; render(); return; }
    S.tab = "cad"; if (window.CU) { CU.view = "model"; CU.after = d.k === "open" ? "open" : null; if (d.k === "open" && CU.ed && ACT.cadOpenModel) { CU.after = null; setTimeout(() => ACT.cadOpenModel(), 300); } }
    render();
  },
  async s3Pick() { const files = await pickUpload(".dxf,.dwg,.pdf,.png,.jpg,.jpeg,.webp", false); if (files.length) await ACT.s3Import(files[0]); },
  async s3Import(file) {
    const ext = String(file).toLowerCase().split(".").pop();
    if (ext === "pdf") return s3FromPdf(file);
    if (["png", "jpg", "jpeg", "webp"].includes(ext)) return s3FromImage(file);
    try {
      S3.v = await busy("도면을 넣는 중입니다. DWG는 변환에 1~2분 걸릴 수 있습니다.", () => call("s3d:import", { id: S.cur.id, file }));
      if (window.S3D_VIEW) window.S3D_VIEW.dispose();
      S3.an = null; S3.model = null; S3.crop = null; S3.host = null; S3.step = "layers";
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
    await busy("저장하는 중입니다.", () => s3Capture(lit ? "render" : "shot", (lit ? "조명렌더_" + S3.show : "컷") + "_" + S3.viewName));
    toast(lit ? "조명 렌더를 06_stage3d/렌더에 저장했습니다." : "06_stage3d/캡처에 저장했습니다."); render();
  },
  async s3Render() {
    const shot = await busy("화면을 캡처하는 중입니다.", () => s3Capture("shot", "AI용_" + S3.viewName));
    const last = (S3.v.shotsList || [])[0];
    const prompt = await s3RenderDialog(last ? last.url : "");
    if (!prompt) return render();
    try {
      S3.v = await busy("Flow에서 렌더하는 중입니다. 1~2분 걸립니다.", () => call("s3d:render", { id: S.cur.id, shot, prompt, approved: true, tool: "flow" }));
      toast("AI 렌더를 06_stage3d/렌더에 저장했습니다.");
    } catch { /* 표시됨 */ }
    render();
  },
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
  S3.an = null; S3.model = null; S3.crop = null; S3.host = null; S3.step = "layers";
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
    for (const r of it.results || []) if (r.url || r.aUrl) out.push({ k: r.aFile ? "채택 컷" : r.liked ? "좋음" : "후보", t: it.title, url: r.fitUrl || r.aUrl || r.url, thumb: r.url || r.aUrl, a: !!r.aFile });
  }
  return out.sort((x, y) => (y.a - x.a) || (x.k === "영상" ? -1 : 0)).slice(0, 60);
}
Object.assign(ACT, {
  s3LedPick() {
    if (window.S3D_VIEW && S3.host && S3D_VIEW.ledCount && !S3D_VIEW.ledCount()) return toast(s3CadN() ? "LED 화면을 찾지 못했어요. ② 모델 다듬기에서 LED로 쓸 부재를 고르고 'LED 화면으로 쓰기'를 켜 주세요." : "LED가 없어요. ① 무대 만들기에서 LED를 추가해 주세요.", true);
    const list = s3Media();
    const m = dialogBox("<h2>LED에 얹어 보기</h2><p class=\"sub\">무대 위 LED에 우리 영상·시안을 띄워서 무대와 어울리는지 봅니다. LED 전체를 한 화면으로 펼쳐요.</p>" +
      (list.length ? '<div class="s3pick">' + list.map((x, i) => '<button data-i="' + i + '">' + (x.video ? (x.thumb ? '<img src="' + esc(x.thumb) + '" alt="">' : '<div class="vph">▶</div>') : '<img src="' + esc(x.thumb) + '" alt="">') + "<span><b>" + esc(x.k) + "</b> " + esc(x.t) + "</span></button>").join("") + "</div>"
        : '<p class="muted">아직 후보·채택 컷·영상이 없어요. 파일에서 골라 올릴 수 있어요.</p>') +
      '<div class="row spread"><button class="btn ghost" id="lpFile">' + ico("folder") + "파일에서 고르기</button><div class=\"row\">" + (S3.ledSrc ? '<button class="btn" id="lpOff">LED 비우기</button>' : "") + '<button class="btn" id="lpNo">닫기</button></div></div>', "wide");
    m.querySelectorAll(".s3pick [data-i]").forEach((b) => (b.onclick = () => { closeDialog(); ACT.s3OnLed({ url: list[+b.dataset.i].url }); }));
    $("#lpNo", m).onclick = closeDialog;
    if ($("#lpOff", m)) $("#lpOff", m).onclick = () => { closeDialog(); S3.ledSrc = null; if (window.S3D_VIEW) S3D_VIEW.setLedMedia(null); render(); };
    $("#lpFile", m).onclick = async () => { closeDialog(); const f = await pickUpload("image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm", false); if (f.length) ACT.s3OnLed({ url: "/file?p=" + encodeURIComponent(f[0]) }); };
  },
  // 프로젝션 모드: 채택 컷·영상을 프로젝터 자리에서 무대(모델 전체)에 비춘다
  s3ProjPick() {
    const list = s3Media();
    const m = dialogBox("<h2>무대에 투사해 보기</h2><p class=\"sub\">객석 쪽 프로젝터에서 무대 전체(3D 모델)에 비춰요. 미디어파사드·프로젝션 맵핑이 어떻게 보일지 확인할 수 있어요. 거리·높이·각도는 화면 위 손잡이로 맞춰요.</p>" +
      (list.length ? '<div class="s3pick">' + list.map((x, i) => '<button data-i="' + i + '">' + (x.video ? (x.thumb ? '<img src="' + esc(x.thumb) + '" alt="">' : '<div class="vph">▶</div>') : '<img src="' + esc(x.thumb) + '" alt="">') + "<span><b>" + esc(x.t) + "</b>" + esc(x.k) + "</span></button>").join("") + "</div>" : '<p class="muted">아직 후보·채택 컷·영상이 없어요. 파일에서 골라 올릴 수 있어요.</p>') +
      '<div class="row spread"><button class="btn ghost" id="ppFile">' + ico("folder") + '파일에서 고르기</button><button class="btn" id="ppNo">닫기</button></div>', "wide");
    const go = (url) => { closeDialog(); S3.proj = Object.assign({}, S3.proj || {}, { url }); if (window.S3D_VIEW && S3.host) { const r = S3D_VIEW.setProjector(S3.proj); S3.projInfo = r; } render(); };
    m.querySelectorAll(".s3pick [data-i]").forEach((b) => (b.onclick = () => go(list[+b.dataset.i].url)));
    $("#ppNo", m).onclick = closeDialog;
    $("#ppFile", m).onclick = async () => { closeDialog(); const f = await pickUpload("image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm", false); if (f.length) go("/file?p=" + encodeURIComponent(f[0])); };
  },
  s3ProjOff() { S3.proj = null; S3.projInfo = null; if (window.S3D_VIEW) S3D_VIEW.setProjector(null); render(); },
  s3ProjModel(d) { s3Begin(); if (!S3.proj || !window.S3D_VIEW) return; const M = S3D_VIEW.PROJ_MODELS[d.v]; if (!M) return; Object.assign(S3.proj, { model: d.v, lm: M.lm, resW: M.res[0], resH: M.res[1] }); S3.projInfo = S3D_VIEW.setProjector(S3.proj); render(); },
  s3ProjGrab(d) { if (!window.S3D_VIEW) return; const m = d && d.m; if (!m || (S3.projGrab && S3.projMode === m)) { S3.projGrab = false; S3D_VIEW.projGrab(false); } else { S3.projGrab = true; S3.projMode = m; S3D_VIEW.projGrab(true, m); } s3PanelRefresh(); },
  s3ProjTarget(d) { s3Begin(); if (!S3.proj || !window.S3D_VIEW) return; S3.proj.target = d.v; S3.projInfo = S3D_VIEW.setProjector(S3.proj); if (S3.projGrab) S3D_VIEW.projGrab(true, S3.projMode); s3PanelRefresh(); },
  s3Lock(d) { const k = d.k; S3[k] = S3[k] === false; s3PanelRefresh(); },
  s3LedFit(d) { s3Begin(); if (!window.S3D_VIEW) return; const f = Object.assign({ sx: 1, sy: 1 }, S3.ledFx || {}); if (d.v === "fill") { f.sx = 1; f.sy = 1; } else { const I = S3D_VIEW.ledInfo && S3D_VIEW.ledInfo(); if (!I || !I.imgAspect || !I.scrAspect) return toast("그림 크기를 아직 읽지 못했어요."); f.sy = +(f.sx * I.scrAspect / I.imgAspect).toFixed(4); } S3.ledFx = Object.assign({}, S3.ledFx || {}, { sx: f.sx, sy: f.sy }); S3D_VIEW.setLedFx(S3.ledFx); s3PanelRefresh(); },
  s3ProjSnap() { s3Begin(); if (!window.S3D_VIEW) return; S3.projInfo = S3D_VIEW.projSnap(); if (S3.projInfo) Object.assign(S3.proj, S3.projInfo.o); render(); toast("아래 구조물 위에 올렸어요."); },
  s3ProjReset() { s3Begin(); if (!S3.proj || !window.S3D_VIEW) return; const url = S3.proj.url; S3.proj = { url, model: S3.proj.model }; S3.projInfo = S3D_VIEW.setProjector(S3.proj); if (S3.projInfo) Object.assign(S3.proj, S3.projInfo.o); render(); },
  s3LedFxReset() { s3Begin(); S3.ledFx = {}; if (window.S3D_VIEW) S3D_VIEW.setLedFx({ bright: 1, glow: 0.5, ox: 0, oy: 0, sx: 1, sy: 1, cl: 0, cr: 0, ct: 0, cb: 0 }); render(); },
  // 어디서든 '무대에 띄워 보기' → 무대 3D의 LED에 얹는다
  async s3OnLed(d) {
    S3.ledSrc = d.url || null;
    if (S.tab !== "stage3d") {
      S.tab = "stage3d"; S.navKey = "stage3d";
      if (S3.pid !== S.cur.id || !S3.v) { render(); return; } // 불러온 뒤 자동으로 얹는다
    }
    if (!S3.spec && !s3CadN()) { S3.step = "choose"; render(); return toast("무대를 먼저 만들어 주세요. 만들면 이 그림을 LED에 바로 얹어 드려요.", true); }
    S3.step = 3; render();
    setTimeout(() => { if (window.S3D_VIEW && S3.host) S3D_VIEW.setLedMedia(S3.ledSrc); }, 60);
  },
});

// =====================================================================
// 무대 3D (새 흐름): ① 도면 여러 장 → ② 치수로 만든 무대 사양(고칠 수 있음) → ③ 3D · 조명
// =====================================================================
const S3_SRC_ROLES = ["평면도", "입면도", "단면도", "LED 상세도", "조명 배치도", "객석 배치도", "사진·렌더", "기타"];
const S3_SCENES = [[null, "조명 끔"], ["basic", "기본"], ["warm", "따뜻한"], ["beam", "빔 쇼"], ["red", "레드"], ["blue", "블루"]];
const S3_FX_TYPES = [["spot", "스팟 무빙"], ["beam", "빔 무빙"], ["wash", "워시 무빙"], ["profile", "프로파일"], ["blinder", "블라인더"]];
Object.assign(S3, { spec: null, hostSpec: null, sel: null, note: "", ledMode: "demo", saveT: 0, remountT: 0, seatI: 0, panelOpen: true });

async function s3Load() {
  if (S3.pid !== (S.cur && S.cur.id)) s3Reset();
  if (S3.loading) return;
  S3.loading = true;
  try {
    S3.v = await call("s3d:read", { id: S.cur.id });
    S3.spec = await call("s3d:spec", { id: S.cur.id }).catch(() => null);
    try { S3.cad = (await call("cad:load", { id: S.cur.id })).model || null; } catch { S3.cad = null; }
    if (!S3.spec && S3.v.dxf) {
      await s3Analyze(true).catch(() => {});
      // 예전 버전에서 세운 무대: 같은 설정으로 한 번 다시 세워 새 3D(부품 단위)로 바꾼다
      if (S3.v.built && S3.an) { const r = await call("s3d:build", { id: S.cur.id, roles: S3.roles, params: S3.params, crop: S3.crop }).catch(() => null); if (r) { S3.spec = r.spec; S3.v = r.view; } }
    }
  } catch { /* 표시됨 */ }
  finally { S3.loading = false; if (S.tab === "stage3d") render(); }
}
const s3CadN = () => (S3.cad && S3.cad.ents ? S3.cad.ents.filter((e) => !e.hidden && e.type !== "cam").length : 0);
const s3Step = () => S3.step || (S3.spec || s3CadN() ? 3 : S3.v && S3.v.dxf && !(S3.v.sources || []).length ? "layers" : "choose");

function tabStage3d() {
  if (S3.pid !== (S.cur && S.cur.id) || (!S3.v && !S3.loading)) { s3Load(); return '<div class="card muted">무대 3D를 불러오는 중입니다…</div>'; }
  const v = S3.v || {}, step = s3Step(), n = step === "layers" ? 2 : step;
  setTimeout(s3AfterRender, 0);
  // ③에 들어올 때마다 3D 모델(② 모델 다듬기)을 새로 읽어 같은 무대로 보여 준다
  if (step === 3 && S3.cadStale) { S3.cadStale = false; call("cad:load", { id: S.cur.id }).then((r) => { S3.cad = r.model || null; S3.hostSpec = null; S3.hostSig = null; render(); }).catch(() => {}); }
  if (step === 3 && !S3.spec && s3CadN()) S3.spec = { v: 2, decks: [], leds: [], truss: [], towers: [], seats: [], seatPts: [], walls: [], drapes: [], battens: [], fixtures: [], from: "cad" };
  const big = step === 3 ? 3 : 1;
  const head = window.stageSteps ? '<div class="cad-head s3head">' + stageSteps(big) + "</div>" : "";
  if (step === "choose") return head + s3Choose();
  if (step === 3) return head + s3Step3(v);
  // ① 무대 만들기 · 도면·러프 이미지에서: 도면 넣기 → 치수·무대 사양 → 3D 모델로
  const can = (k) => k === 1 || (k === 2 && (S3.spec || v.dxf));
  const pills = '<div class="s3steps sub"><button class="s3st ghost" data-act="s3Choose">← 만드는 방식</button>' + [[1, "도면 · 러프 이미지 넣기"], [2, "치수 · 무대 사양"]].map(([k, t]) =>
    '<button class="s3st' + (k === n ? " on" : "") + (k < n ? " done" : "") + '"' + (can(k) ? ' data-act="s3Go" data-n="' + k + '"' : " disabled") + '><span>' + (k < n ? "✓" : k) + "</span>" + t + "</button>").join('<i class="s3bar"></i>') + "</div>";
  const body = step === 1 ? s3Step1(v) : step === "layers" ? (S3.an ? s3Step2() : '<div class="card muted">도면을 읽는 중입니다…</div>') : s3StepSpec();
  return head + pills + body;
}

// ---------- ① 무대 만들기: 어떻게 만들지 고르기 ----------
function s3Choose() {
  const n = s3CadN();
  const card = (act, ic, t, d, data, note) => '<button class="s3ch" data-act="' + act + '"' + (data ? ' data-k="' + data + '"' : "") + '><span class="s3chi">' + ic + "</span><b>" + t + "</b><span>" + d + "</span>" + (note ? "<em>" + note + "</em>" : "") + "</button>";
  return '<div class="s3choose"><h2>무대를 어떻게 만들까요?</h2><p class="sub">어느 방식으로 만들어도 다음 단계(② 모델 다듬기 · ③ 맵핑 · 조명)는 같은 3D 모델로 이어져요. 언제든 다시 와서 더하거나 바꿀 수 있어요.</p>' +
    '<div class="s3chs">' +
    card("s3Make", "▦", "도면 · 러프 이미지에서 세우기", "평면도·입면도(DXF·DWG·PDF)나 손그림·사진을 넣으면 AI가 치수를 읽어 무대를 세워요.", "spec", S3.spec ? "지금 세운 사양이 있어요" : "") +
    card("s3Make", "✎", "직접 모델링", "부재 라이브러리·도구·AI 모델링으로 처음부터 만들어요.", "model", n ? "지금 모델 부재 " + n + "개" : "") +
    card("s3Make", "⇩", "3D 파일 불러오기", "스케치업(SKP)·GLB·OBJ·FBX·DAE로 만든 무대를 불러와 그대로 써요.", "open", "") +
    "</div>" + (n || S3.spec ? '<div class="row end">' + btn("바로 ③ 맵핑 · 조명으로", "stg3", { cls: "ghost", data: { n: 3 } }) + "</div>" : "") + "</div>";
}

// ---------- ① 도면 여러 장 ----------
function s3Step1(v) {
  const src = v.sources || [];
  const card = (x) => '<div class="s3src"><div class="s3srct">' + (x.kind === "image" && x.url ? '<img src="' + esc(x.url) + '" alt="">' : '<b>' + (x.kind === "pdf" ? "PDF" : "CAD") + "</b>") + "</div>" +
    '<div class="s3srcb"><div class="s3srcn" title="' + esc(x.name) + '">' + esc(x.name) + '</div><select class="s3srole" data-name="' + esc(x.name) + '"><option value="">어떤 도면?</option>' +
    S3_SRC_ROLES.map((r) => "<option" + (x.role === r ? " selected" : "") + ">" + r + "</option>").join("") + "</select></div>" +
    '<button class="s3srcx" data-act="s3SrcDel" data-name="' + esc(x.name) + '" title="빼기">×</button></div>';
  const cad = src.filter((x) => x.kind === "cad");
  return '<div class="drop s3big' + (src.length ? " s3small" : "") + '" data-drop="stage3d"><div class="s3bigin">' + ico("board") +
    "<h2>무대 도면을 모두 끌어다 놓으세요</h2><p class=\"muted\">평면도 · 입면도 · 단면도 · LED 상세도 · 조명 배치도 — DWG · DXF · PDF · JPG · PNG 여러 장을 한 번에</p>" +
    btn("도면 고르기 (여러 장)", "s3Pick", { cls: src.length ? "" : "primary" }) + "</div></div>" +
    (src.length ? '<div class="s3srcs">' + src.map(card).join("") + "</div>" +
      '<div class="card s3readbox"><div class="grow"><b>도면에 적힌 치수로 무대 세우기</b><p class="muted">기획 담당이 ' + src.length + "장을 함께 보고 무대 가로·깊이·높이, LED 크기·높이, 트러스 높이, 객석 줄 수를 읽어 사양표를 만들어요. 그림을 만드는 게 아니라 읽기만 해요(크레딧 없음). 1~3분 걸려요.</p>" +
      '<textarea id="s3Note2" rows="2" placeholder="메모 (선택) — 예) 1번이 평면도, 2번이 정면도. LED는 P3.9, 캐비닛 500×500">' + esc(S3.note) + "</textarea></div>" +
      '<div class="s3readgo">' + btn("치수 읽어서 무대 세우기", "s3ReadAll", { cls: "primary big", ic: "spark" }) +
      (cad.length ? btn("캐드 레이어로 직접 세우기", "s3Layers", { cls: "ghost small", data: { name: cad[0].name }, title: "도면 한 장의 레이어마다 무대·LED·트러스를 직접 정해서 세웁니다" }) : "") +
      (S3.spec ? btn("지금 사양 보기 →", "s3Go", { cls: "ghost small", data: { n: 2 } }) : "") + "</div></div>" : "");
}

// ---------- ② 치수 · 무대 사양 ----------
const s3n = (v, d) => { const x = Number(v); return isFinite(x) ? x : d; };
const s3f = (v) => (Math.round(v * 100) / 100).toString();
function deckBox(d) { const xs = d.poly.map((q) => q[0]), ys = d.poly.map((q) => q[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, d: y1 - y0 }; }
function s3StepSpec() {
  const sp = S3.spec;
  if (!sp) return '<div class="card muted">아직 사양이 없어요. ① 도면 넣기에서 "치수 읽어서 무대 세우기"를 눌러 주세요.</div>';
  const inp = (path, val, step, w) => '<input class="s3sp" data-p="' + path + '" type="number" step="' + (step || 0.1) + '" value="' + esc(s3f(val)) + '"' + (w ? ' style="width:' + w + 'px"' : "") + ">";
  const txt = (path, val) => '<input class="s3sp s3spn" data-p="' + path + '" type="text" value="' + esc(val) + '">';
  const del = (k, i) => '<button class="s3x" data-act="s3SpDel" data-k="' + k + '" data-i="' + i + '" title="빼기">×</button>';
  const sect = (title, k, head, rows, addLabel) => '<div class="s3sec"><div class="s3sech"><b>' + title + "</b> <em>" + rows.length + "</em>" + (addLabel ? btn(addLabel, "s3SpAdd", { cls: "ghost small", data: { k } }) : "") + "</div>" +
    (rows.length ? '<table class="s3spt"><thead><tr>' + head.map((h) => "<th>" + h + "</th>").join("") + "<th></th></tr></thead><tbody>" + rows.join("") + "</tbody></table>" : "") + "</div>";
  const decks = sp.decks.map((d, i) => { const b = deckBox(d); return "<tr><td>" + txt("decks." + i + ".name", d.name) + "</td><td>" + inp("decks." + i + ".#w", b.w) + "</td><td>" + inp("decks." + i + ".#d", b.d) + "</td><td>" + inp("decks." + i + ".h", d.h, 0.05) + "</td><td>" + inp("decks." + i + ".z0", d.z0 || 0, 0.05) + "</td><td>" + inp("decks." + i + ".#x", b.x) + "</td><td>" + inp("decks." + i + ".#y", b.y) + "</td><td>" + del("decks", i) + "</td></tr>"; });
  const leds = sp.leds.map((l, i) => "<tr><td>" + txt("leds." + i + ".name", l.name) + "</td><td>" + inp("leds." + i + ".w", l.w) + "</td><td>" + inp("leds." + i + ".h", l.h) + "</td><td>" + inp("leds." + i + ".bottom", l.bottom, 0.05) + "</td><td>" + inp("leds." + i + ".curve", l.curve, 1) + "</td><td>" + inp("leds." + i + ".x", l.x) + "</td><td>" + inp("leds." + i + ".y", l.y) + "</td><td>" + inp("leds." + i + ".rot", l.rot, 1) + "</td><td>" + del("leds", i) + "</td></tr>");
  const truss = sp.truss.map((t, i) => "<tr><td>트러스 " + (i + 1) + "</td><td>" + inp("truss." + i + ".#len", Math.hypot(t.x2 - t.x1, t.y2 - t.y1)) + "</td><td>" + inp("truss." + i + ".z", t.z) + "</td><td>" + inp("truss." + i + ".size", t.size, 0.01) + "</td><td>" + inp("truss." + i + ".#cx", (t.x1 + t.x2) / 2) + "</td><td>" + inp("truss." + i + ".#cy", (t.y1 + t.y2) / 2) + "</td><td>" + del("truss", i) + "</td></tr>");
  const towers = sp.towers.map((t, i) => "<tr><td>타워 " + (i + 1) + "</td><td>" + inp("towers." + i + ".h", t.h) + "</td><td>" + inp("towers." + i + ".x", t.x) + "</td><td>" + inp("towers." + i + ".y", t.y) + "</td><td>" + del("towers", i) + "</td></tr>");
  const seats = sp.seats.map((b, i) => "<tr><td>" + txt("seats." + i + ".name", b.name) + "</td><td>" + inp("seats." + i + ".rows", b.rows, 1) + "</td><td>" + inp("seats." + i + ".cols", b.cols, 1) + "</td><td>" + inp("seats." + i + ".w", b.w) + "</td><td>" + inp("seats." + i + ".d", b.d) + "</td><td>" + inp("seats." + i + ".rake", b.rake, 0.01) + "</td><td>" + inp("seats." + i + ".x", b.x) + "</td><td>" + inp("seats." + i + ".y", b.y) + "</td><td>" + inp("seats." + i + ".rot", b.rot, 1) + "</td><td>" + del("seats", i) + "</td></tr>");
  const DKO = { leg: "다리막", border: "머리막", main: "주막", mid: "중막", back: "배경막", cyc: "호리존트", scrim: "샤막" };
  sp.drapes = sp.drapes || [];
  const drapes = sp.drapes.map((d, i) => '<tr><td><select class="s3sp s3spn" data-p="drapes.' + i + '.kind" aria-label="막 종류">' + Object.keys(DKO).map((k) => '<option value="' + k + '"' + (d.kind === k ? " selected" : "") + ">" + DKO[k] + "</option>").join("") + "</select></td><td>" + inp("drapes." + i + ".#len", Math.hypot(d.x2 - d.x1, d.y2 - d.y1)) + "</td><td>" + inp("drapes." + i + ".z0", d.z0, 0.05) + "</td><td>" + inp("drapes." + i + ".z1", d.z1, 0.05) + "</td><td>" + inp("drapes." + i + ".#cx", (d.x1 + d.x2) / 2) + "</td><td>" + inp("drapes." + i + ".#cy", (d.y1 + d.y2) / 2) + "</td><td>" + del("drapes", i) + "</td></tr>");
  const read = (sp.read || []).length ? '<details class="s3det" open><summary>도면에서 읽은 숫자 ' + sp.read.length + "개</summary><ul class=\"s3read\">" + sp.read.map((r) => "<li><b>" + esc(r.what || "") + "</b> " + esc(r.value || "") + (r.from ? ' <span class="muted">· ' + esc(r.from) + "</span>" : "") + "</li>").join("") + "</ul></details>" : "";
  const asm = (sp.assumed || []).length ? '<div class="s3asm"><b>도면에 없어서 추정한 것</b> — 맞는 숫자로 고쳐 주세요<ul>' + sp.assumed.map((a) => "<li>" + esc(a) + "</li>").join("") + "</ul></div>" : "";
  return '<div class="s3spec"><div class="s3specl"><div class="s3view s3viewsm" id="s3View"></div><div class="muted s3hint2">숫자를 고치면 바로 다시 세워져요. 단위는 m · 높이는 객석 바닥 기준 · 회전은 도</div>' + read + asm + "</div>" +
    '<div class="s3specr">' + (sp.notes ? '<div class="note">' + ico("spark") + "<div>" + esc(sp.notes) + "</div></div>" : "") +
    sect("무대", "decks", ["이름", "가로", "깊이", "높이", "바닥", "x", "y"], decks, "+ 무대") +
    sect("LED", "leds", ["이름", "가로", "높이", "아래 높이", "곡면°", "x", "y", "회전"], leds, "+ LED") +
    sect("트러스", "truss", ["", "길이", "높이", "단면", "x", "y"], truss, "+ 트러스") +
    sect("타워", "towers", ["", "높이", "x", "y"], towers, "+ 타워") +
    sect("막 (다리막 · 머리막 · 배경막)", "drapes", ["종류", "가로", "아래 높이", "위 높이", "x", "y"], drapes, "+ 막") +
    sect("객석", "seats", ["이름", "줄", "좌석/줄", "가로", "깊이", "단차", "x", "y", "회전"], seats, "+ 객석") +
    '<div class="s3sec"><div class="s3sech"><b>벽</b> <em>' + sp.walls.length + "</em> <b style=\"margin-left:14px\">조명기</b> <em>" + sp.fixtures.length + "</em>" + btn("조명 자동 배치", "s3AutoRig", { cls: "ghost small", title: "트러스를 따라 무빙 조명을 다시 배치합니다" }) + "</div></div>" +
    '<div class="s3go">' + btn("다시 읽기", "s3Go", { cls: "ghost", data: { n: 1 } }) + btn("이 무대로 3D 모델 만들기 →", "s3SpecDone", { cls: "primary", ic: "play" }) + "</div></div></div>";
}
function s3SpecSet(path, raw) {
  const sp = S3.spec, [k, i, f] = path.split("."), o = sp[k][+i];
  if (!o) return;
  if (f === "name") { o.name = raw; return; }
  if (f === "kind") { o.kind = raw; return; }
  const v = s3n(raw, 0);
  if (k === "decks" && f[0] === "#") {
    const b = deckBox(o);
    if (f === "#w" && b.w > 0) o.poly = o.poly.map((q) => [b.x + (q[0] - b.x) * (v / b.w), q[1]]);
    if (f === "#d" && b.d > 0) o.poly = o.poly.map((q) => [q[0], b.y + (q[1] - b.y) * (v / b.d)]);
    if (f === "#x") o.poly = o.poly.map((q) => [q[0] + (v - b.x), q[1]]);
    if (f === "#y") o.poly = o.poly.map((q) => [q[0], q[1] + (v - b.y)]);
    return;
  }
  if ((k === "truss" || k === "drapes") && f[0] === "#") {
    const cx = (o.x1 + o.x2) / 2, cy = (o.y1 + o.y2) / 2, L = Math.hypot(o.x2 - o.x1, o.y2 - o.y1) || 1;
    if (f === "#len") { const ux = (o.x2 - o.x1) / L, uy = (o.y2 - o.y1) / L; o.x1 = cx - ux * v / 2; o.x2 = cx + ux * v / 2; o.y1 = cy - uy * v / 2; o.y2 = cy + uy * v / 2; }
    if (f === "#cx") { o.x1 += v - cx; o.x2 += v - cx; }
    if (f === "#cy") { o.y1 += v - cy; o.y2 += v - cy; }
    return;
  }
  o[f] = v;
}
function s3Remount(delay) {
  clearTimeout(S3.remountT);
  S3.remountT = setTimeout(() => { if (window.S3D_VIEW && S3D_VIEW.getCam && S3.host) S3.cam = S3D_VIEW.getCam(); S3.hostSpec = null; s3Mount3D(true); }, delay == null ? 350 : delay);
}

// ---------- ③ 3D · 조명 ----------
function s3Step3(v) {
  const sp = S3.spec || {};
  const tb = (act, label, on, data, title) => '<button class="s3tb' + (on ? " on" : "") + '" data-act="' + act + '"' + (data ? Object.entries(data).map(([k, x]) => " data-" + k + '="' + esc(x) + '"').join("") : "") + (title ? ' title="' + esc(title) + '"' : "") + ">" + label + "</button>";
  const views = [["front", "객석"], ["left", "왼쪽"], ["right", "오른쪽"], ["top", "위"], ["back", "뒤"]].map(([k, l]) => tb("s3View", l, S3.viewName === k, { v: k })).join("");
  const scene = sp.lightScene === undefined ? "basic" : sp.lightScene;
  const scenes = S3_SCENES.map(([k, l]) => tb("s3Show", l, scene === k, { s: k || "" })).join("");
  const leds = [["demo", "기본 화면"], ["green", "그린"], ["off", "끄기"]].map(([k, l]) => tb("s3LedMode", l, !S3.ledSrc && S3.ledMode === k, { m: k })).join("") + tb("s3LedPick", S3.ledSrc ? "영상 바꾸기" : "영상 얹기", !!S3.ledSrc, null, "채택 컷·후보·영상을 LED에 얹어 봅니다");
  const gal = [].concat((v.rendersList || []).map((o) => Object.assign({ k: "렌더" }, o)), (v.shotsList || []).map((o) => Object.assign({ k: "캡처" }, o))).slice(0, 24);
  const seatN = window.S3D_VIEW && S3D_VIEW.seatCount ? S3D_VIEW.seatCount() : 0;
  return '<div class="s3work' + (S3.panelOpen ? " panel" : "") + '"><div class="s3stage s3stage2"><div class="s3view" id="s3View"></div>' +
    '<div class="s3ov s3tl">' + views + '<i class="s3sep"></i>' + tb("s3Auto", S3.auto ? "자동 회전 중" : "자동 회전", S3.auto) + tb("s3Yaw", "방향 ↻", false, null, "객석 방향이 반대면 90°씩 돌리세요") + "</div>" +
    '<div class="s3ov s3tr">' + scenes + "</div>" +
    "</div>" +
    '<aside class="s3panel" id="s3Panel">' + s3PanelHtml() + "</aside></div>" +
        '<div class="s3maprow"><span class="s3lab">LED</span>' + leds + '<i class="s3sep"></i><span class="s3lab">프로젝션</span>' + tb("s3ProjPick", S3.proj && S3.proj.url ? "투사 바꾸기" : "투사하기", !!(S3.proj && S3.proj.url), null, "프로젝터 자리에서 채택 컷·영상을 무대에 비춰 봅니다") + (S3.proj && S3.proj.url ? tb("s3ProjOff", "투사 끄기", false) : "") + '<i class="s3sep"></i>' + tb("s3Walls", "벽", S3.wallsOn) + tb("s3Lines", "참고선", S3.linesOn) + '<span class="s3mapr">' + tb("s3Shot", "고화질 저장 (4K)", false, null, "지금 시점을 3840×2160으로 저장합니다") + '<button class="s3tb primary" data-act="s3Render">AI 실사 렌더</button></span>' + "</div>" +
    s3LedPanel() + s3ProjPanel() +
    '<div class="row spread s3under"><span class="muted">' + esc(s3Summary(sp)) + "</span><span>" +
    (seatN ? '<span class="s3seat">객석에서 보기 <input id="s3SeatI" type="range" min="1" max="' + seatN + '" value="' + Math.min(seatN, S3.seatI + 1) + '"> ' + btn("가운데", "s3Seat", { cls: "small ghost", data: { w: "mid" } }) + btn("맨 뒤", "s3Seat", { cls: "small ghost", data: { w: "back" } }) + "</span>" : "") +
    btn("사양 고치기", "s3Go", { cls: "small ghost", data: { n: 2 } }) + btn(S3.panelOpen ? "조명 패널 닫기" : "조명 패널 열기", "s3Panel", { cls: "small ghost" }) + "</span></div>" +
    (gal.length ? '<div class="sect"><h2>저장한 이미지 <span class="muted">06_stage3d 폴더</span></h2><div class="outs">' + gal.map((o) => '<div class="out" data-act="genShow" data-path="' + esc(o.path) + '"><img src="' + esc(o.url) + '" alt=""><span>' + esc(o.k) + " · " + esc(o.name) + "</span></div>").join("") + "</div></div>" : "");
}
function s3Summary(sp) {
  if (!sp || !sp.decks) return "";
  const parts = [];
  if (sp.decks[0]) { const b = deckBox(sp.decks[0]); parts.push("무대 " + s3f(b.w) + "×" + s3f(b.d) + "m, 높이 " + s3f(sp.decks[0].h) + "m"); }
  if (sp.leds[0]) parts.push("LED " + sp.leds.map((l) => s3f(l.w) + "×" + s3f(l.h)).join(" + ") + "m");
  parts.push("트러스 " + sp.truss.length + " · 조명기 " + sp.fixtures.length + "대" + (sp.seats.length ? " · 객석 " + sp.seats.reduce((n, b) => n + b.rows * b.cols, 0) + "석" : ""));
  return parts.join(" · ");
}
const S3_PART_FIELDS = {
  leds: [["w", "가로 m"], ["h", "세로 m"], ["bottom", "바닥에서 m"], ["x", "x m"], ["y", "y m"], ["rot", "회전 °"], ["curve", "곡률 °"]],
  battens: [["z", "높이 m"]], decks: [["h", "높이 m"], ["z0", "시작 높이 m"]], truss: [["z", "높이 m"], ["size", "굵기 m"]], towers: [["h", "높이 m"], ["x", "x m"], ["y", "y m"]],
  walls: [["h", "높이 m"], ["t", "두께 m"]], drapes: [["z0", "아래 높이 m"], ["z1", "위 높이 m"]], seats: [["rows", "줄"], ["cols", "칸"], ["rake", "단 높이 m"], ["x", "x m"], ["y", "y m"], ["rot", "회전 °"]],
};
function s3PartHtml() {
  const P = S3.part; if (!P) return "";
  const fl = S3_PART_FIELDS[P.kind] || [], d = P.data || {};
  const fields = fl.length && P.data ? '<div class="s3pgrid">' + fl.map(([k, l]) => '<label><span>' + l + '</span><input class="s3P" data-k="' + k + '" type="number" step="' + (k === "rows" || k === "cols" ? 1 : 0.1) + '" value="' + (Math.round((d[k] || 0) * 100) / 100) + '"></label>').join("") + "</div>" : "";
  const led = P.kind === "leds" ? '<div class="s3pfr">' + btn("옮기기", "s3PartMode", { cls: "small " + (S3.partMode !== "rotate" ? "" : "ghost"), data: { m: "move" } }) + btn("돌리기", "s3PartMode", { cls: "small " + (S3.partMode === "rotate" ? "" : "ghost"), data: { m: "rotate" } }) + "</div><p class=\"s3pnote\">화살표를 끌어 옮기세요. 파란 화살표는 높이예요.</p>" : "";
  return '<div class="s3part"><div class="s3pfh"><b>' + esc(P.label) + (P.kind === "seatPts" ? "" : " " + (P.i + 1)) + "</b>" + (P.kind === "seatPts" ? "<em>" + d.count + "석</em>" : "") + "</div>" + led + fields +
    '<div class="s3pfa">' + btn("삭제", "s3PartDel", { cls: "small danger", ic: "trash" }) + btn("고르기 해제", "s3PartNone", { cls: "small ghost" }) + "</div></div>";
}
function s3PanelHtml() {
  const V = window.S3D_VIEW, L = (V && V.getLight && V.getLight()) || (S3.spec && S3.spec.light) || { master: 1, work: 0.1, haze: 0.35, house: 0.12 };
  const sl = (k, label, v, max) => '<label class="s3sl"><span>' + label + "</span><input class=\"s3L\" data-k=\"" + k + '" type="range" min="0" max="' + (max || 1) + '" step="0.01" value="' + v + '"><em>' + Math.round(v * 100) + "%</em></label>";
  const fx = (V && V.fixtures && V.fixtures()) || (S3.spec && S3.spec.fixtures) || [];
  const f = S3.sel ? fx.find((x) => x.id === S3.sel) : null;
  const onN = fx.filter((x) => x.on).length;
  let sel = '<div class="s3pnone">조명기를 클릭하면 여기서 바꿀 수 있어요. <b>Shift</b>(또는 Ctrl)를 누른 채 클릭하면 여러 대를 함께 골라 옮길 수 있어요. 무대·LED·트러스·벽·객석을 클릭하면 고르고 지울 수 있어요.</div>';
  const multi = (S3.multi || []).length > 1 ? fx.filter((x) => S3.multi.includes(x.id)) : null;
  if (multi) {
    const a = multi[0], ms = (k, label, v, min, max, step, unit) => '<label class="s3sl"><span>' + label + '</span><input class="s3M" data-k="' + k + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '"><em>' + (Math.round(v * 10) / 10) + (unit || "") + "</em></label>";
    sel = '<div class="s3pf"><div class="s3pfh"><b>조명기 ' + multi.length + "대 고름</b></div>" +
      '<p class="s3pnote">가운데 화살표를 끌면 함께 옮겨져요. Shift+클릭으로 더 고르거나 빼요.</p>' +
      '<div class="s3pfr">' + btn("모두 켜기", "s3MultiOn", { cls: "small ghost", data: { on: "1" } }) + btn("모두 끄기", "s3MultiOn", { cls: "small ghost", data: { on: "0" } }) + '<input class="s3M" data-k="color" type="color" value="' + esc(a.color) + '" title="색 한 번에 바꾸기"></div>' +
      ms("int", "밝기", a.int, 0, 2, 0.01) + ms("zoom", "빔 각도", a.zoom, 2, 60, 0.5, "°") + ms("tilt", "틸트", a.tilt, -90, 90, 1, "°") +
      '<div class="s3pfa">' + btn("높이 맞추기", "s3MultiLevel", { cls: "small ghost", title: "첫 번째로 고른 조명기 높이에 맞춥니다" }) + btn("삭제", "s3MultiDel", { cls: "small ghost danger" }) + btn("고르기 해제", "s3MultiNone", { cls: "small ghost" }) + "</div></div>";
  }
  if (f && !multi) {
    const fi = (k, label, v, min, max, step, unit) => '<label class="s3sl"><span>' + label + '</span><input class="s3F" data-k="' + k + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '"><em>' + (Math.round(v * 10) / 10) + (unit || "") + "</em></label>";
    sel = '<div class="s3pf"><div class="s3pfh"><b>조명기 ' + esc(f.id) + '</b><label class="s3tog"><input class="s3F" data-k="on" type="checkbox"' + (f.on ? " checked" : "") + "> 켜기</label></div>" +
      '<div class="s3pfr"><select class="s3F" data-k="type">' + S3_FX_TYPES.map(([k, l]) => '<option value="' + k + '"' + (f.type === k ? " selected" : "") + ">" + l + "</option>").join("") + '</select><input class="s3F" data-k="color" type="color" value="' + esc(f.color) + '"></div>' +
      fi("int", "밝기", f.int, 0, 2, 0.01) + fi("zoom", "빔 각도", f.zoom, 2, 60, 0.5, "°") + fi("pan", "팬 (좌우)", f.pan, -180, 180, 1, "°") + fi("tilt", "틸트 (아래로)", f.tilt, -90, 90, 1, "°") +
      '<div class="s3xyz">' + ["x", "y", "z"].map((k) => '<label><span>' + k + '</span><input class="s3F" data-k="' + k + '" type="number" step="0.1" value="' + (Math.round(f[k] * 100) / 100) + '"></label>').join("") + "</div>" +
      '<div class="s3pfa">' + btn("복제", "s3FxDup", { cls: "small ghost" }) + btn("삭제", "s3FxDel", { cls: "small ghost danger" }) + btn("고르기 해제", "s3FxNone", { cls: "small ghost" }) + "</div></div>";
  }
  return (S3.undoSpec ? '<div class="s3undo"><span>' + esc(S3.undoLabel || "바꾼 것") + "</span>" + btn("되돌리기", "s3Undo", { cls: "small" }) + "</div>" : "") + s3PartHtml() +
    '<div class="s3ph"><b>조명</b><span class="s3save" id="s3Save">' + (S3.saveState || "") + "</span></div>" +
    sl("master", "전체 밝기", L.master, 1.5) + sl("work", "작업등", L.work) + sl("haze", "헤이즈", L.haze) + sl("house", "장내등", L.house) +
    '<div class="s3pall"><span>조명기 ' + fx.length + "대 · 켜짐 " + onN + "</span>" + btn("모두 켜기", "s3FxAll", { cls: "small ghost", data: { on: "1" } }) + btn("모두 끄기", "s3FxAll", { cls: "small ghost", data: { on: "0" } }) + btn("모두 고르기", "s3MultiAll", { cls: "small ghost" }) + btn("+ 추가", "s3FxAdd", { cls: "small ghost" }) + "</div>" + sel + s3LookHtml();
}
// 재질: 무대 바닥 마감·색·반사, 무대 치마, 트러스, LED 밝기, 의자·벽·장내 바닥 색
function s3LookHtml() {
  const V = window.S3D_VIEW, L = V && V.getLook && V.getLook(); if (!L) return "";
  const chips = (k, list, curv) => '<div class="s3lks">' + list.map(([v, l]) => '<button class="s3lk' + (curv === v ? " on" : "") + '" data-act="s3Look" data-k="' + k + '" data-v="' + v + '">' + l + "</button>").join("") + "</div>";
  const color = (k, label, v) => '<label class="s3col"><span>' + label + '</span><input class="s3K" data-k="' + k + '" type="color" value="' + esc(v) + '"></label>';
  const slider = (k, label, v, min, max) => '<label class="s3sl"><span>' + label + '</span><input class="s3K" data-k="' + k + '" type="range" min="' + min + '" max="' + max + '" step="0.01" value="' + v + '"><em>' + Math.round(v * 100) + "%</em></label>";
  return '<div class="s3look' + (S3.lookOpen ? " open" : "") + '"><button class="s3lookh" data-act="s3LookToggle"><b>재질</b><span>' + (S3.lookOpen ? "접기" : "펼치기") + "</span></button>" +
    (S3.lookOpen ? '<div class="s3lookb"><div class="s3ll">무대 바닥</div>' + chips("deck", V.deckFinishes(), L.deck) +
      '<div class="s3colrow">' + color("deckColor", "바닥 색", L.deckColorNow) + color("skirt", "무대 치마", L.skirt) + "</div>" +
      (L.hasMirror ? slider("reflect", "바닥 반사", L.reflectNow, 0, 1) : "") +
      '<div class="s3ll">트러스</div>' + chips("truss", [["silver", "은색"], ["black", "검정"], ["white", "흰색"]], L.truss) +
      slider("ledGlow", "LED 밝기", L.ledGlow, 0.2, 2) +
      '<div class="s3colrow">' + color("seat", "객석 의자", L.seat) + color("wall", "벽", L.wall) + color("hall", "장내 바닥", L.hall) + "</div>" +
      '<div class="s3pfa">' + btn("재질 기본으로", "s3LookReset", { cls: "small ghost" }) + "</div></div>" : "") + "</div>";
}
// 부품을 바꾼 뒤 저장하고 다시 세운다 (시점·고른 것 유지)
async function s3PartEdit(label, fn, keep) {
  const V = window.S3D_VIEW; if (!V || !V.getSpec) return;
  const before = V.getSpec(), sp = V.getSpec(); fn(sp); sp.userRig = true;
  try { S3.spec = await call("s3d:saveSpec", { id: S.cur.id, spec: sp }); } catch (e) { return toast(e.message, true); }
  S3.undoSpec = before; S3.undoLabel = label; S3.keepPart = keep || null; if (!keep) S3.part = null;
  s3Remount(0);
}
// LED를 끌어 옮긴 뒤: 저장 (높이가 바뀌었으면 받침대까지 다시 세운다)
async function s3PartSave(fromDrag) {
  const V = window.S3D_VIEW, P = S3.part; if (!V || !P) return;
  const sp = V.getSpec(); sp.userRig = true;
  const prev = S3.spec && S3.spec[P.kind] && S3.spec[P.kind][P.i];
  const before = JSON.parse(JSON.stringify(S3.spec || {}));
  try { S3.spec = await call("s3d:saveSpec", { id: S.cur.id, spec: sp }); S3.hostSpec = S3.spec; } catch (e) { return toast(e.message, true); }
  S3.undoSpec = before; S3.undoLabel = (P.label || "부품") + " 옮김";
  if (fromDrag && P.kind === "leds" && prev && P.data && Math.abs((prev.bottom || 0) - (P.data.bottom || 0)) > 0.01) { S3.keepPart = { kind: P.kind, i: P.i }; s3Remount(0); } else s3PanelPaint();
}
function s3PanelPaint() { const p = document.getElementById("s3Panel"); if (p) p.innerHTML = s3PanelHtml(); }
// ---- 3D 되돌리기 · 다시 실행 (Ctrl+Z / Ctrl+Y · Ctrl+Shift+Z) ----
// 프로젝터 · LED 그림 · 무대 배치(조명기 · 부품)를 한 묶음으로 기록한다. 연달아 바꾸는 것(끌기·숫자 끌기)은 한 번으로 묶는다.
function s3State() { const V = window.S3D_VIEW; let spec = null; try { spec = V && V.getSpec ? V.getSpec() : S3.spec; } catch { spec = S3.spec; } return JSON.stringify({ proj: S3.proj || null, ledFx: S3.ledFx || null, spec: spec || null }); }
// 기록 방식: 바꾸기 '직전' 상태를 쌓는다. 숫자 칸·LED·프로젝터는 바꾸기 직전에 s3Begin(),
// 무대 배치(끌어서 옮기기 등)는 저장할 때 '마지막으로 저장된 배치'를 쌓는다. 0.7초 안의 연속 변경은 한 번으로 묶는다.
function s3HistReset() { if (S3.histPid !== (S.cur && S.cur.id)) { S3.histPid = S.cur && S.cur.id; S3.hist = []; S3.redo = []; S3.savedSpec = null; } }
function s3Push(st) { s3HistReset(); const now = Date.now(); if (now - (S3.snapAt || 0) < 700) { S3.snapAt = now; return; } S3.snapAt = now; if (S3.hist[S3.hist.length - 1] === st) return; S3.hist.push(st); if (S3.hist.length > 60) S3.hist.shift(); S3.redo = []; }
function s3Begin() { s3Push(s3State()); }
function s3SpecChanged() {
  s3HistReset(); const prev = S3.savedSpec; const V = window.S3D_VIEW; let now = null; try { now = V.getSpec(); } catch {}
  if (prev) { const j = JSON.parse(s3State()); j.spec = JSON.parse(prev); s3Push(JSON.stringify(j)); }
  if (now) S3.savedSpec = JSON.stringify(now);
}
function s3Snap() {}
async function s3Apply(st) {
  const j = JSON.parse(st), V = window.S3D_VIEW; if (!V) return;
  S3.proj = j.proj; S3.ledFx = j.ledFx;
  if (j.ledFx) V.setLedFx(j.ledFx); else V.setLedFx({ bright: 1, glow: 0.5, ox: 0, oy: 0, sx: 1, sy: 1, cl: 0, cr: 0, ct: 0, cb: 0 });
  S3.projInfo = j.proj && j.proj.url ? V.setProjector(j.proj) : V.setProjector(null);
  if (S3.projGrab && j.proj) V.projGrab(true, S3.projMode);
  const cur = V.getSpec ? JSON.stringify(V.getSpec()) : "";
  if (j.spec && cur !== JSON.stringify(j.spec)) { const sp = j.spec; sp.userRig = true; try { S3.spec = await call("s3d:saveSpec", { id: S.cur.id, spec: sp }); S3.hostSpec = S3.spec; } catch {} S3.part = null; s3Remount(0); }
  else if (typeof s3PanelRefresh === "function") s3PanelRefresh();
}
async function s3UndoKey(redo) {
  S3.hist = S3.hist || []; S3.redo = S3.redo || [];
  const from = redo ? S3.redo : S3.hist, to = redo ? S3.hist : S3.redo; if (!from.length) return toast(redo ? "다시 실행할 것이 없어요." : "되돌릴 것이 없어요.");
  to.push(s3State()); const st = from.pop(); await s3Apply(st); S3.snapAt = Date.now(); try { S3.savedSpec = JSON.stringify(window.S3D_VIEW.getSpec()); } catch {} toast(redo ? "다시 실행했어요." : "되돌렸어요.");
}
document.addEventListener("keydown", (e) => {
  if (typeof S === "undefined" || S.view !== "project" || S.tab !== "stage3d" || !window.S3D_VIEW) return;
  const a = document.activeElement; if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); s3UndoKey(false); }
  else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); e.stopPropagation(); s3UndoKey(true); }
}, true);
function s3SaveSoon() {
  s3SpecChanged();
  S3.saveState = "저장 대기…"; const el = document.getElementById("s3Save"); if (el) el.textContent = S3.saveState;
  clearTimeout(S3.saveT);
  S3.saveT = setTimeout(async () => {
    if (!window.S3D_VIEW || !S3D_VIEW.getSpec) return;
    const sp = S3D_VIEW.getSpec(); if (!sp) return;
    sp.userRig = true;
    try { S3.spec = await call("s3d:saveSpec", { id: S.cur.id, spec: sp }); S3.hostSpec = S3.spec; S3.saveState = "저장됨"; } catch { S3.saveState = "저장 실패"; }
    const e2 = document.getElementById("s3Save"); if (e2) e2.textContent = S3.saveState;
  }, 1200);
}

// 3D 화면: 한 번 만든 것은 그대로 다시 붙인다 (시점·조명 유지). 사양이 바뀌면 새로 세운다.
function s3Mount3D(force) {
  setTimeout(() => { s3HistReset(); if (!S3.savedSpec && window.S3D_VIEW) { try { S3.savedSpec = JSON.stringify(S3D_VIEW.getSpec()); } catch {} } }, 1500);
  const box = document.getElementById("s3View");
  if (!box || !S3.spec) return;
  // 반짝임(검게 깜빡임) 방지: 같은 사양이면 새로 세우지 않고 그대로 다시 붙인다 (내용 비교 — 다시 읽어 온 같은 사양도 같은 것으로)
  const sig = JSON.stringify(S3.spec) + "|" + (S3.cad ? JSON.stringify(S3.cad.ents) : "");
  if (!force && S3.host && (S3.hostSpec === S3.spec || S3.hostSig === sig)) { S3.hostSpec = S3.spec; if (S3.host.parentNode !== box) box.appendChild(S3.host); return; }
  S3.hostSig = sig;
  const go = () => {
    const V = window.S3D_VIEW;
    if (S3.host) S3.host.remove();
    S3.host = document.createElement("div"); S3.host.className = "s3host"; box.appendChild(S3.host); S3.hostSpec = S3.spec;
    const useCad = s3CadN() > 0;
    V.mount(S3.host, { spec: useCad ? Object.assign({}, S3.spec, { cad: S3.cad.ents, cadMats: S3.cad.mats || {} }) : S3.spec, ledMode: S3.ledMode === "green" ? true : S3.ledMode === "off" ? "off" : "demo" });
    if (S3.proj && S3.proj.url && V.setProjector) { S3.projInfo = V.setProjector(S3.proj); if (S3.projInfo) Object.assign(S3.proj, S3.projInfo.o); if (S3.projGrab && V.projGrab) V.projGrab(true, S3.projMode); }
    if (S3.ledFx && V.setLedFx) V.setLedFx(S3.ledFx);
    V.setLines(S3.linesOn); V.setRole("wall", S3.wallsOn); V.setAutoRotate(S3.auto);
    if (S3.ledSrc) V.setLedMedia(S3.ledSrc);
    if (S3.cam && V.setCam) { V.setCam(S3.cam); S3.cam = null; }
    if (S3.keepPart && V.selectPart) { V.selectPart(S3.keepPart.kind, S3.keepPart.i); S3.part = V.getPart(); S3.keepPart = null; } else S3.part = null;
    { const n0 = V.ledCount ? V.ledCount() : 0; if (n0 !== (S3.ledN || 0)) { S3.ledN = n0; setTimeout(() => render(), 0); } }
    V.on("projDragStart", () => s3Begin());
    V.on("projMove", (r) => { if (!r || !S3.proj) return; if (!r.live) S3.projInfo = r; Object.assign(S3.proj, r.o); const inf = document.getElementById("s3pjInfo"); if (inf && !r.live) inf.innerHTML = s3PjInfo(); document.querySelectorAll(".s3pj.nfi").forEach((el) => { if (el === document.activeElement) return; const k = el.dataset.k, sc = Number(el.dataset.sc) || 1; if (S3.proj[k] != null) el.value = Math.round(Number(S3.proj[k]) * sc * 100) / 100; }); });
    V.on("projSel", (x) => { S3.projGrab = !!(x && x.on); if (x && x.mode) S3.projMode = x.mode; s3PanelRefresh(); if (S3.projGrab) toast("프로젝터를 잡았어요 — W 이동 · E 회전 · R 화면 크기 · Esc 놓기"); });
    V.on("select", (f) => { S3.sel = f ? f.id : null; if (f) S3.part = null; s3PanelPaint(); });
    V.on("multi", (ids) => { S3.multi = ids || []; if (S3.multi.length) S3.part = null; s3PanelPaint(); });
    S3.multi = [];
    V.on("part", (info) => { S3.part = info; if (info) { S3.sel = null; S3.panelOpen = true; const w = document.querySelector(".s3work"); if (w && !w.classList.contains("panel")) { render(); return; } } s3PanelPaint(); });
    V.on("partMove", (info) => { S3.part = info; ["x", "y", "bottom", "rot"].forEach((k) => { const i = document.querySelector('.s3P[data-k="' + k + '"]'); if (i && info.data) i.value = Math.round(info.data[k] * 100) / 100; }); });
    V.on("partChange", (info) => { S3.part = info; s3PartSave(true); });
    V.on("move", (f) => { if (S3.sel === f.id) ["x", "y", "z"].forEach((k) => { const i = document.querySelector('.s3F[data-k="' + k + '"]'); if (i) i.value = Math.round(f[k] * 100) / 100; }); });
    V.on("change", () => s3SaveSoon());
    s3PanelPaint();
  };
  if (window.S3D_VIEW && window.S3D_VIEW.on) go(); else window.addEventListener("s3d-ready", go, { once: true });
}
async function s3Capture(kind, name, w, h) {
  if (!window.S3D_VIEW || !S3.spec) throw new Error("먼저 무대를 세워 주세요.");
  const blob = await window.S3D_VIEW.capture(w || 3840, h || 2160);
  const file = await upload(blob, "shot.png");
  const r = await call(kind === "render" ? "s3d:saveRender" : "s3d:saveShot", { id: S.cur.id, file, name });
  S3.v = r.view;
  return r.path;
}

// ---------- 도면을 그림 + 글자로 (기획 담당이 읽게) ----------
async function s3CadPage(x) {
  const d = await call("s3d:cadData", { id: S.cur.id, name: x.name });
  const seg = s3dec(d.seg, Float32Array), [x0, y0, x1, y1] = d.bbox, bw = Math.max(1e-9, x1 - x0), bh = Math.max(1e-9, y1 - y0);
  const W = 2400, H = Math.max(600, Math.min(2400, Math.round((W * bh) / bw))), pad = 40, sc = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.strokeStyle = "#111"; g.lineWidth = 1; g.beginPath();
  const P = (x, y) => [pad + (x - x0) * sc, H - pad - (y - y0) * sc];
  for (let i = 0; i < seg.length; i += 4) { const a = P(seg[i], seg[i + 1]), b = P(seg[i + 2], seg[i + 3]); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
  g.stroke();
  g.fillStyle = "#c00"; g.font = "14px sans-serif";
  for (const t of d.texts.slice(0, 1500)) { const p = P(t.x, t.y); g.fillText(t.text, p[0], p[1]); }
  const s = d.scale || 0.001;
  const texts = d.texts.slice(0, 600).map((t) => ({ text: t.text, x: +(t.x * s).toFixed(2), y: +(t.y * s).toFixed(2), dim: !!t.dim, len: t.from ? +(Math.hypot(t.to[0] - t.from[0], t.to[1] - t.from[1]) * s).toFixed(3) : null, layer: t.layer }));
  return { name: x.name, role: x.role, png: c.toDataURL("image/png"), texts, scale: true, widthM: +(bw * s).toFixed(2), pxW: W, note: "도면 단위 " + d.units };
}
async function s3PdfPages(x) {
  const P = await s3Pdf();
  const buf = await (await fetch(x.url)).arrayBuffer();
  const doc = await P.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  const out = [];
  for (let n = 1; n <= Math.min(doc.numPages, 4); n++) {
    const page = await doc.getPage(n);
    const vp0 = page.getViewport({ scale: 1 }), sc = Math.min(4, 2400 / Math.max(vp0.width, vp0.height)), vp = page.getViewport({ scale: sc });
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    let texts = [];
    try { const tc = await page.getTextContent(); texts = tc.items.filter((i) => String(i.str || "").trim()).slice(0, 500).map((i) => ({ text: i.str.trim(), x: Math.round(i.transform[4]), y: Math.round(i.transform[5]) })); } catch {}
    out.push({ name: x.name + (doc.numPages > 1 ? " p" + n : ""), role: x.role, png: c.toDataURL("image/png"), texts });
  }
  return out;
}

Object.assign(ACT, {
  s3Go(d) { const n = Number(d.n); S3.step = n === 2 && !S3.spec ? (S3.v && S3.v.dxf ? "layers" : 1) : n === 3 && !S3.spec ? 1 : n; render(); },
  async s3Pick() { const files = await pickUpload(".dxf,.dwg,.pdf,.png,.jpg,.jpeg,.webp", true); if (files.length) await ACT.s3AddFiles(files); },
  async s3AddFiles(files) {
    try { S3.v = await busy("도면을 넣는 중입니다. DWG는 변환에 1~2분 걸릴 수 있습니다.", () => call("s3d:addSources", { id: S.cur.id, files })); } catch { /* 표시됨 */ }
    S3.step = 1; render();
  },
  async s3Import(file) { return ACT.s3AddFiles([file]); },
  async s3SrcDel(d) { S3.v = await call("s3d:removeSource", { id: S.cur.id, name: d.name }); render(); },
  async s3Layers(d) {
    const x = (S3.v.sources || []).find((y) => y.name === d.name); if (!x) return;
    try { S3.v = await busy("도면을 읽는 중입니다.", () => call("s3d:import", { id: S.cur.id, file: x.path })); S3.an = null; S3.crop = null; await s3Analyze(false); S3.step = "layers"; } catch { /* 표시됨 */ }
    render();
  },
  async s3ReadAll() {
    const ta = document.getElementById("s3Note2"); if (ta) S3.note = ta.value.trim();
    const src = S3.v.sources || [];
    let pages = [];
    try {
      pages = await busy("도면을 그림으로 정리하는 중입니다.", async () => {
        const out = [];
        for (const x of src) { if (x.kind === "cad") out.push(await s3CadPage(x)); else if (x.kind === "pdf") out.push(...(await s3PdfPages(x))); }
        return out;
      });
    } catch (e) { return toast("도면을 정리하지 못했습니다: " + (e.message || e), true); }
    try {
      const r = await busy("기획 담당이 도면 " + src.length + "장의 치수를 읽고 있어요. 1~3분 걸려요.", () => call("s3d:readSpec", { id: S.cur.id, pages, note: S3.note }));
      S3.spec = r.spec; S3.v = r.view; S3.hostSpec = null; S3.step = 2; S3.sel = null;
      toast("도면을 읽었어요. 숫자가 맞는지 확인하고, 틀린 건 바로 고쳐 주세요.");
    } catch { /* 표시됨 */ }
    render();
  },
  async s3Build() {
    const r = await busy("3D로 세우는 중입니다.", () => call("s3d:build", { id: S.cur.id, roles: S3.roles, params: S3.params, crop: S3.crop }));
    S3.spec = r.spec; S3.v = r.view; S3.hostSpec = null; S3.step = 2;
    render(); toast("레이어로 세웠어요. 숫자를 확인한 뒤 '이 무대로 3D 모델 만들기'를 눌러 주세요.");
  },
  s3SpDel(d) { S3.spec[d.k].splice(+d.i, 1); render(); s3Remount(0); },
  s3SpAdd(d) {
    const sp = S3.spec, b = sp.decks[0] ? deckBox(sp.decks[0]) : { x: 0, y: 4, w: 12, d: 8 }, top = sp.decks[0] ? (sp.decks[0].z0 || 0) + sp.decks[0].h : 1;
    const add = {
      decks: { name: "무대 " + (sp.decks.length + 1), poly: [[-2, -3], [2, -3], [2, 0], [-2, 0]], h: top, z0: 0 },
      leds: { name: "LED " + (sp.leds.length + 1), x: 0, y: b.y + b.d / 2 - 0.5, w: Math.min(12, b.w * 0.7), h: 4, bottom: top, rot: 0, curve: 0, cab: [0.5, 0.5] },
      truss: { x1: b.x - b.w / 2, y1: b.y, x2: b.x + b.w / 2, y2: b.y, z: 8, size: 0.4 },
      towers: { x: b.x - b.w / 2, y: b.y, h: 8, size: 0.4 },
      drapes: { kind: "leg", x1: b.x - b.w / 2 - 1.5, y1: b.y - b.d / 4, x2: b.x - b.w / 2 + 0.5, y2: b.y - b.d / 4, z0: 0, z1: 8 },
      seats: { name: "객석 " + (sp.seats.length + 1), x: 0, y: b.y - b.d / 2 - 8, w: 12, d: 10, rot: 0, rows: 11, cols: 22, rake: 0, z0: 0 },
    }[d.k];
    sp[d.k].push(add); render(); s3Remount(0);
  },
  async s3PartDel() {
    const P = S3.part; if (!P) return;
    await s3PartEdit(P.label + (P.kind === "seatPts" ? "" : " " + (P.i + 1)) + " 삭제함", (sp) => { if (P.kind === "seatPts") sp.seatPts = []; else if (sp[P.kind]) sp[P.kind].splice(P.i, 1); });
    toast("지웠어요. 패널 위쪽 '되돌리기'로 되살릴 수 있어요.");
  },
  s3MultiOn(d) { const V = window.S3D_VIEW; if (!V) return; V.updateFixtures(S3.multi, { on: d.on === "1" }); s3PanelPaint(); s3SaveSoon(); },
  s3MultiAll() { const V = window.S3D_VIEW; if (!V) return; S3.multi = V.fixtures().map((f) => f.id); V.selectMany(S3.multi); S3.sel = null; S3.part = null; s3PanelPaint(); },
  s3MultiNone() { const V = window.S3D_VIEW; S3.multi = []; S3.sel = null; if (V) V.select(null); s3PanelPaint(); },
  s3MultiLevel() { const V = window.S3D_VIEW; if (!V || S3.multi.length < 2) return; const z = (V.fixtures().find((f) => f.id === S3.multi[0]) || {}).z; V.updateFixtures(S3.multi, { z }); s3PanelPaint(); s3SaveSoon(); toast("높이를 " + (Math.round(z * 100) / 100) + "m로 맞췄어요."); },
  s3MultiDel() {
    const V = window.S3D_VIEW; if (!V || !S3.multi.length) return;
    if (!confirm("고른 조명기 " + S3.multi.length + "대를 지울까요?")) return;
    S3.undoSpec = V.getSpec(); S3.undoLabel = "조명기 " + S3.multi.length + "대 삭제함";
    for (const id of S3.multi.slice()) V.removeFixture(id);
    S3.multi = []; S3.sel = null; s3PanelPaint(); s3SaveSoon();
  },
  s3PartNone() { S3.part = null; if (window.S3D_VIEW) S3D_VIEW.selectPart(null); s3PanelPaint(); },
  s3PartMode(d) { S3.partMode = d.m === "rotate" ? "rotate" : "move"; if (window.S3D_VIEW) S3D_VIEW.setPartMove(S3.partMode === "rotate" ? "rotate" : "translate"); s3PanelPaint(); },
  async s3Undo() {
    if (!S3.undoSpec) return; const sp = S3.undoSpec; sp.userRig = true;
    try { S3.spec = await call("s3d:saveSpec", { id: S.cur.id, spec: sp }); } catch (e) { return toast(e.message, true); }
    S3.undoSpec = null; S3.part = null; s3Remount(0); toast("되돌렸어요.");
  },
  s3Look(d) { if (!window.S3D_VIEW) return; S3D_VIEW.setLook({ [d.k]: d.v }); s3PanelPaint(); },
  s3LookToggle() { S3.lookOpen = !S3.lookOpen; s3PanelPaint(); },
  s3LookReset() { if (!window.S3D_VIEW) return; S3D_VIEW.resetLook(); s3PanelPaint(); },
  async s3AutoRig() { const sp = Object.assign({}, S3.spec, { fixtures: [], userRig: false, lightScene: undefined }); S3.spec = await call("s3d:saveSpec", { id: S.cur.id, spec: sp }); S3.hostSpec = null; render(); toast("트러스를 따라 조명기를 다시 배치했어요."); },
  // 도면으로 세운 사양 → 3D 모델(② 모델 다듬기)로. 이미 모델이 있으면 바꿀지 더할지 묻는다
  async s3SpecDone() {
    S3.spec = await busy("저장하는 중입니다.", () => call("s3d:saveSpec", { id: S.cur.id, spec: S3.spec }));
    S3.hostSpec = null;
    if (!window.CAD || !CAD.fromSpec) { S3.step = 3; return render(); }
    let cur = null; try { cur = (await call("cad:load", { id: S.cur.id })).model; } catch {}
    const m2 = CAD.fromSpec(S3.spec);
    let model;
    if (cur && (cur.ents || []).length) {
      const replace = confirm("도면으로 세운 무대를 3D 모델에 넣을게요.\n[확인] 지금 3D 모델을 이걸로 바꾸기 · [취소] 지금 모델에 더하기");
      model = Object.assign({}, cur, { ents: replace ? m2.ents : cur.ents.concat(m2.ents), dims: replace ? [] : cur.dims || [] });
      for (const l of m2.layers) if (!model.layers.some((x) => x.name === l.name)) model.layers.push(l);
    } else model = m2;
    try { await call("cad:save", { id: S.cur.id, model }); } catch (e) { return toast("3D 모델에 넣지 못했어요: " + (e.message || e), true); }
    S3.cad = model;
    if (window.CU && CU.ed && CU.pid === S.cur.id) { try { CU.ed.dispose(); } catch {} CU.ed = null; CU.pid = null; } // ②에서 새 모델로 다시 열리게
    S.tab = "cad"; if (window.CU) CU.view = "model";
    render(); toast("도면 무대를 3D 모델로 만들었어요 (부재 " + m2.ents.length + "개). 다듬은 뒤 ③ 맵핑 · 조명으로 가세요.");
  },
  s3Show(d) {
    const s = d.s || null;
    if (window.S3D_VIEW) S3D_VIEW.setShow(s);
    if (S3.spec) S3.spec.lightScene = s;
    document.querySelectorAll('[data-act="s3Show"]').forEach((b) => b.classList.toggle("on", (b.dataset.s || null) === s));
    s3PanelPaint(); s3SaveSoon();
  },
  s3LedMode(d) { S3.ledMode = d.m; S3.ledSrc = null; if (window.S3D_VIEW) { S3D_VIEW.setLedMedia(null); S3D_VIEW.setLed(d.m === "green" ? true : d.m === "off" ? "off" : "demo"); } render(); },
  s3Led() { ACT.s3LedMode({ m: S3.ledMode === "green" ? "demo" : "green" }); },
  s3Yaw() { const sp = S3.spec; const y = (((sp && sp.yaw) || 0) + 90) % 360; if (window.S3D_VIEW) S3D_VIEW.setYaw(y); if (sp) sp.yaw = y; s3SaveSoon(); },
  async s3Shot() { await busy("4K로 저장하는 중입니다.", () => s3Capture("render", "무대_" + ((S3.spec && S3.spec.lightScene) || "작업등") + "_" + S3.viewName)); toast("06_stage3d/렌더에 4K로 저장했습니다."); render(); },
  s3Panel() { S3.panelOpen = !S3.panelOpen; render(); setTimeout(() => window.dispatchEvent(new Event("resize")), 50); },
  s3Seat(d) { const n = S3D_VIEW.seatCount(); if (!n) return; S3.seatI = d.w === "back" ? n - 1 : Math.floor(n / 2); S3D_VIEW.seatView(S3.seatI); const r = document.getElementById("s3SeatI"); if (r) r.value = S3.seatI + 1; },
  s3FxAll(d) { if (!window.S3D_VIEW) return; S3D_VIEW.setAll({ on: d.on === "1" }); s3PanelPaint(); s3SaveSoon(); },
  s3FxAdd() { const f = S3D_VIEW.addFixture(); if (f) { S3.sel = f.id; s3PanelPaint(); s3SaveSoon(); } },
  s3FxDup() { const f = S3D_VIEW.addFixture(); if (f) { S3.sel = f.id; s3PanelPaint(); s3SaveSoon(); } },
  s3FxDel() { if (!S3.sel) return; S3D_VIEW.removeFixture(S3.sel); S3.sel = null; s3PanelPaint(); s3SaveSoon(); },
  s3FxNone() { S3D_VIEW.select(null); S3.sel = null; s3PanelPaint(); },
  async s3Render() {
    const shot = await busy("화면을 캡처하는 중입니다.", () => s3Capture("shot", "AI용_" + S3.viewName, 1920, 1080));
    const last = (S3.v.shotsList || [])[0];
    S3.show = S3.spec && S3.spec.lightScene; S3.ledGreen = S3.ledMode === "green" && !S3.ledSrc;
    const prompt = await s3RenderDialog(last ? last.url : "");
    if (!prompt) return render();
    try { S3.v = await busy("Flow에서 렌더하는 중입니다. 1~2분 걸립니다.", () => call("s3d:render", { id: S.cur.id, shot, prompt, approved: true, tool: "flow" })); toast("AI 렌더를 06_stage3d/렌더에 저장했습니다."); } catch { /* 표시됨 */ }
    render();
  },
});
// ---------- ③ LED · 프로젝터 조절 패널 ----------
// 숫자 칸: 값을 직접 입력하거나, 이름을 좌우로 끌어서 조절 (Shift = 10배, Alt = 0.1배)
function s3Nf(cls, k, label, val, unit, step, sc, extra) {
  sc = sc || 1; const v = Math.round(Number(val) * sc * 100) / 100;
  return '<label class="nf' + (extra || "") + '"><span class="nfl" data-step="' + step + '" title="좌우로 끌어서 조절 · 숫자를 눌러 직접 입력">' + label + '</span><input type="number" class="' + cls + ' nfi" data-k="' + k + '" data-sc="' + sc + '" step="' + step + '" value="' + v + '"><i>' + (unit || "") + "</i></label>";
}
function s3LockBtn(key, title) { const on = S3[key] !== false; return '<button class="s3lock' + (on ? " on" : "") + '" data-act="s3Lock" data-k="' + key + '" title="' + title + (on ? " (묶임 — 눌러서 풀기)" : " (풀림 — 눌러서 묶기)") + '">' + (on ? "🔒" : "🔓") + "</button>"; }
function s3PanelRefresh() { const a = document.getElementById("s3LedP"), b = document.getElementById("s3ProjP"); if (a) a.outerHTML = s3LedPanel(); if (b) b.outerHTML = s3ProjPanel(); }
function s3LedPanel() {
  const n = S3.ledN || 0; if (!n) return "";
  const f = Object.assign({ bright: 1, glow: 0.5, ox: 0, oy: 0, sx: 1, sy: 1, cl: 0, cr: 0, ct: 0, cb: 0 }, S3.ledFx || {});
  if (S3.ledFx && S3.ledFx.zoom != null && S3.ledFx.sx == null) f.sx = f.sy = S3.ledFx.zoom;
  const N = (k, l, u, st) => s3Nf("s3lf", k, l, f[k], u, st, 100);
  return '<div class="s3panel" id="s3LedP"><div class="s3ph"><b>LED</b><span class="muted">화면 ' + n + "면 · 이름을 좌우로 끌거나 숫자를 입력하세요</span>" +
    '<button class="s3tb" data-act="s3LedFit" data-v="native">원본 비율</button><button class="s3tb" data-act="s3LedFit" data-v="fill">화면 채우기</button><button class="s3tb" data-act="s3LedFxReset">처음대로</button></div>' +
    '<div class="nfsec"><h5>화면</h5><div class="nfrow">' + N("bright", "밝기", "%", 1) + N("glow", "주변 반사광", "%", 1) + '</div><p class="nfhint">밝기는 400%까지 · 주변 반사광은 LED 화면 면 전체가 화면 그림의 색으로 앞쪽 바닥·구조물·오브제를 비추는 정도 (점광원 없음)</p></div>' +
    '<div class="nfsec"><h5>그림 크기 · 위치</h5><div class="nfrow">' + N("sx", "가로", "%", 1) + s3LockBtn("ledLock", "가로·세로 비율 묶기") + N("sy", "세로", "%", 1) + N("ox", "좌우", "%", 0.5) + N("oy", "위아래", "%", 0.5) + "</div></div>" +
    '<div class="nfsec"><h5>그림 자르기 (크롭)</h5><div class="nfrow">' + N("cl", "왼쪽", "%", 0.5) + N("cr", "오른쪽", "%", 0.5) + N("ct", "위", "%", 0.5) + N("cb", "아래", "%", 0.5) + "</div></div></div>";
}
function s3PjInfo() { const r = S3.projInfo; return r && r.dist != null ? "투사 거리 <b>" + r.dist + " m</b> · 화면 <b>" + r.w + " × " + r.h + " m</b> · 픽셀 <b>" + r.px + " mm</b> · 화면 밝기 약 <b>" + (r.lux || 0).toLocaleString() + " lux</b>" + (r.targets != null ? " · 투사 면 <b>" + r.targets + "개</b>" + (r.screensOnly ? " (스크린만)" : "") : "") : ""; }
function s3ProjPanel() {
  if (!(S3.proj && S3.proj.url)) return "";
  const P = S3.proj, M = (window.S3D_VIEW && S3D_VIEW.PROJ_MODELS) || {};
  const v = (k, d) => (P[k] != null ? P[k] : d);
  const N = (k, l, u, st, d, sc) => s3Nf("s3pj", k, l, v(k, d), u, st, sc || 1);
  const mode = S3.projGrab ? S3.projMode || "translate" : "";
  const mb = (m, l, key) => '<button class="s3tb' + (mode === m ? " on" : "") + '" data-act="s3ProjGrab" data-m="' + m + '" title="화면에서 프로젝터를 직접 ' + l + ' (' + key + ')">' + l + " <kbd>" + key + "</kbd></button>";
  const tgt = P.target === "all" ? "all" : "screens";
  return '<div class="s3panel" id="s3ProjP"><div class="s3ph"><b>프로젝터</b><select class="pjmodel" onchange="ACT.s3ProjModel({v:this.value})">' + Object.entries(M).map(([k, m]) => '<option value="' + k + '"' + ((P.model || "PT-RQ35K") === k ? " selected" : "") + ">" + esc(m.name) + "</option>").join("") + "</select>" +
    '<button class="s3tb" data-act="s3ProjSnap" title="프로젝터 바로 아래의 트러스·구조물 위에 얹어요">구조물 위에 얹기</button><button class="s3tb" data-act="s3ProjReset">처음 자리</button></div>' +
    '<div class="pjtools"><span class="s3seg">' + mb("translate", "이동", "W") + mb("rotate", "회전", "E") + mb("scale", "화면 크기", "R") + '</span><span class="nfhint">3D 화면에서 프로젝터 아이콘을 클릭해도 잡혀요 · Esc 놓기</span></div>' +
    '<div class="nfsec"><h5>투사 대상</h5><div class="s3seg"><button class="s3tb' + (tgt === "screens" ? " on" : "") + '" data-act="s3ProjTarget" data-v="screens">스크린으로 정한 면만</button><button class="s3tb' + (tgt === "all" ? " on" : "") + '" data-act="s3ProjTarget" data-v="all">닿는 모든 면</button></div>' +
    '<p class="nfhint">스크린은 3D 모델링에서 부재를 우클릭 → 스크린으로 / 스크린 아님 으로 바꿀 수 있어요.</p></div>' +
    '<div class="nfsec"><h5>기기 · 렌즈</h5><div class="nfrow">' + N("resW", "해상도 가로", "px", 1, 1920) + s3LockBtn("pjResLock", "해상도 비율 묶기") + N("resH", "세로", "px", 1, 1080) + N("lm", "밝기", "lm", 500, 30000) + N("out", "출력", "%", 1, 100) +
    N("tr", "스로우비", ": 1", 0.01, 1.4) + N("shiftV", "시프트 상하", "%", 1, 0) + N("shiftH", "시프트 좌우", "%", 1, 0) + "</div></div>" +
    '<div class="nfsec"><h5>위치 · 각도</h5><div class="nfrow">' + N("px", "좌우 X", "m", 0.05, 0) + N("py", "앞뒤 Y", "m", 0.05, -20) + N("pz", "높이 Z", "m", 0.05, 5) + N("pan", "팬", "°", 0.5, 0) + N("tilt", "틸트", "°", 0.5, 5) + N("roll", "롤", "°", 0.5, 0) + "</div></div>" +
    '<div class="nfsec"><h5>투사 그림 자르기 (크롭)</h5><div class="nfrow">' + N("cl", "왼쪽", "%", 0.5, 0, 100) + N("cr", "오른쪽", "%", 0.5, 0, 100) + N("ct", "위", "%", 0.5, 0, 100) + N("cb", "아래", "%", 0.5, 0, 100) + "</div></div>" +
    '<div class="s3pinfo" id="s3pjInfo">' + s3PjInfo() + "</div></div>";
}
// 이름 끌기 → 숫자 바꾸기
document.addEventListener("pointerdown", (e) => {
  const l = e.target && e.target.closest && e.target.closest(".nfl"); if (!l) return;
  const inp = l.parentNode.querySelector("input"); if (!inp) return;
  e.preventDefault(); const x0 = e.clientX, v0 = Number(inp.value) || 0, st = Number(l.dataset.step) || 1;
  l.setPointerCapture && l.setPointerCapture(e.pointerId); document.body.classList.add("nfdrag");
  const mv = (ev) => { const k = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1; const nv = Math.round((v0 + (ev.clientX - x0) * st * k) / (st * (ev.altKey ? 0.1 : 1))) * st * (ev.altKey ? 0.1 : 1); inp.value = +nv.toFixed(4); inp.dispatchEvent(new Event("input", { bubbles: true })); };
  const up = () => { document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); document.body.classList.remove("nfdrag"); };
  document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up);
});
// 프로젝터 단축키: W 이동 · E 회전 · R 화면 크기 · Esc 놓기
document.addEventListener("keydown", (e) => {
  if (typeof S === "undefined" || S.tab !== "stage3d" || !S3.proj || !window.S3D_VIEW) return;
  const a = document.activeElement; if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
  const m = { w: "translate", e: "rotate", r: "scale" }[e.key.toLowerCase()];
  if (m && S3.projGrab) { e.preventDefault(); S3.projMode = m; S3D_VIEW.projGrab(true, m); s3PanelRefresh(); }
  else if (e.key === "Escape" && S3.projGrab) { S3.projGrab = false; S3D_VIEW.projGrab(false); s3PanelRefresh(); }
});
// 입력: 사양표 · 조명 패널 · 도면 종류
document.addEventListener("input", (e) => {
  const t = e.target; if (!t || !t.classList) return;
  if (t.classList.contains("s3sp")) { s3SpecSet(t.dataset.p, t.value); s3Remount(); }
  if (t.classList.contains("s3pj") && S3.proj && window.S3D_VIEW) {
    s3Begin();
    const v = Number(t.value) / (Number(t.dataset.sc) || 1); if (!Number.isFinite(v)) return;
    const k0 = t.dataset.k, old0 = Number(S3.proj[k0]);
    if ((k0 === "resW" || k0 === "resH") && S3.pjResLock !== false && old0 > 0) { const o2 = k0 === "resW" ? "resH" : "resW", nv = Math.max(1, Math.round(Number(S3.proj[o2] || (o2 === "resH" ? 1080 : 1920)) * v / old0)); S3.proj[o2] = nv; const oi = document.querySelector('.s3pj[data-k="' + o2 + '"]'); if (oi) oi.value = nv; }
    S3.proj[k0] = v;
    if (t.dataset.k === "resW" || t.dataset.k === "resH" || t.dataset.k === "lm") S3.proj.model = "custom";
    clearTimeout(S3.pjT); S3.pjT = setTimeout(() => { S3.projInfo = S3D_VIEW.setProjector(S3.proj); if (S3.projGrab) S3D_VIEW.projGrab(true, S3.projMode); const inf = document.getElementById("s3pjInfo"); if (inf) inf.innerHTML = s3PjInfo(); }, 60);
  }
  if (t.classList.contains("s3lf") && window.S3D_VIEW) {
    s3Begin();
    let v = Number(t.value) / (Number(t.dataset.sc) || 1); if (!Number.isFinite(v)) return; const k0 = t.dataset.k;
    // 밝기 0~400% · 주변 반사광 0~300% (음수는 없음)
    if (k0 === "bright" || k0 === "glow") { const mx = k0 === "bright" ? 4 : 3; if (v < 0 || v > mx) { v = Math.max(0, Math.min(mx, v)); t.value = Math.round(v * 100); } }
    const F0 = Object.assign({ sx: 1, sy: 1 }, S3.ledFx || {}); if (S3.ledFx && S3.ledFx.zoom != null && S3.ledFx.sx == null) F0.sx = F0.sy = S3.ledFx.zoom;
    const add = { [k0]: v };
    if ((k0 === "sx" || k0 === "sy") && S3.ledLock !== false && F0[k0] > 0) { const o2 = k0 === "sx" ? "sy" : "sx"; add[o2] = +(F0[o2] * v / F0[k0]).toFixed(4); const oi = document.querySelector('.s3lf[data-k="' + o2 + '"]'); if (oi) oi.value = Math.round(add[o2] * 100 * 1000) / 1000; }
    if (k0 === "sx" || k0 === "sy") { add.sx = add.sx != null ? add.sx : F0.sx; add.sy = add.sy != null ? add.sy : F0.sy; }
    S3.ledFx = Object.assign({}, S3.ledFx || {}, add); S3D_VIEW.setLedFx(S3.ledFx); }
  if (t.classList.contains("s3L") && window.S3D_VIEW) { const v = Number(t.value); S3D_VIEW.setLight({ [t.dataset.k]: v }); const em = t.parentNode.querySelector("em"); if (em) em.textContent = Math.round(v * 100) + "%"; s3SaveSoon(); }
  if (t.classList.contains("s3M") && window.S3D_VIEW && (S3.multi || []).length > 1) {
    const k = t.dataset.k, v = k === "color" ? t.value : Number(t.value);
    S3D_VIEW.updateFixtures(S3.multi, { [k]: v });
    const em = t.parentNode.querySelector("em"); if (em) em.textContent = (Math.round(v * 10) / 10) + (k === "zoom" || k === "tilt" ? "°" : "");
    s3SaveSoon();
  }
  if (t.classList.contains("s3F") && window.S3D_VIEW && S3.sel && t.type !== "checkbox" && t.tagName !== "SELECT") {
    const k = t.dataset.k, v = k === "color" ? t.value : Number(t.value);
    S3D_VIEW.updateFixture(S3.sel, { [k]: v });
    const em = t.parentNode.querySelector("em"); if (em) em.textContent = (Math.round(v * 10) / 10) + (k === "zoom" || k === "pan" || k === "tilt" ? "°" : "");
    s3SaveSoon();
  }
  if (t.classList.contains("s3K") && window.S3D_VIEW && S3D_VIEW.setLook) {
    const k = t.dataset.k, v = t.type === "range" ? Number(t.value) : t.value;
    S3D_VIEW.setLook({ [k]: v });
    const em = t.parentNode.querySelector("em"); if (em) em.textContent = Math.round(v * 100) + "%";
  }
  if (t.id === "s3SeatI" && window.S3D_VIEW) { S3.seatI = Number(t.value) - 1; S3D_VIEW.seatView(S3.seatI); }
});
document.addEventListener("change", (e) => {
  const t = e.target; if (!t || !t.classList) return;
  if (t.classList.contains("s3P") && S3.part && window.S3D_VIEW) {
    const P = S3.part, k = t.dataset.k, v = Number(t.value); if (!isFinite(v)) return;
    s3PartEdit((P.label || "부품") + " 수정", (sp) => { const o = sp[P.kind] && sp[P.kind][P.i]; if (o) o[k] = v; }, { kind: P.kind, i: P.i });
  }
  if (t.classList.contains("s3srole")) call("s3d:setSourceRole", { id: S.cur.id, name: t.dataset.name, role: t.value }).then((v) => { S3.v = v; }).catch(() => {});
  if (t.classList.contains("s3F") && window.S3D_VIEW && S3.sel && (t.type === "checkbox" || t.tagName === "SELECT")) {
    S3D_VIEW.updateFixture(S3.sel, { [t.dataset.k]: t.type === "checkbox" ? t.checked : t.value }); s3PanelPaint(); s3SaveSoon();
  }
});

// Delete 키: 고른 부품·조명기 지우기
document.addEventListener("keydown", (e) => {
  if (e.key !== "Delete" && e.key !== "Backspace") return;
  const a = document.activeElement; if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
  if (typeof S === "undefined" || S.tab !== "stage3d" || !document.getElementById("s3View")) return;
  if (S3.part) { e.preventDefault(); ACT.s3PartDel(); } else if ((S3.multi || []).length > 1) { e.preventDefault(); ACT.s3MultiDel(); } else if (S3.sel && ACT.s3FxDel) { e.preventDefault(); ACT.s3FxDel(); }
});

// 화면을 다시 그릴 때 3D 창이 잠깐 빠졌다 붙으며 검게 깜빡이지 않도록, render 바로 뒤(같은 순간)에 붙인다
(function () {
  const _r = window.render;
  window.render = function () { const r = _r.apply(this, arguments); try { if (S.view === "project" && S.tab === "stage3d" && S3.host && S3.spec) s3Mount3D(); } catch {} return r; };
})();

// ③에서 불러온 3D 파일(가져온 모델)이 다 읽히면 맵핑 화면을 다시 세운다
window.addEventListener("cad-ref-loaded", () => { if (S.tab === "stage3d" && S3.step === 3 && S3.host) { S3.hostSig = null; S3.hostSpec = null; clearTimeout(S3.refT); S3.refT = setTimeout(() => s3Mount3D(true), 300); } });
