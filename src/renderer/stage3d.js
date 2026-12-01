// ---------- 무대 3D: 도면 → 레이어 역할 → 3D → 캡처 → AI 렌더 ----------
const S3 = { pid: null, v: null, an: null, roles: {}, params: null, crop: null, model: null, err: "", drag: null, viewName: "front", ledGreen: true, linesOn: true, wallsOn: true };
const S3_ROLE_COLOR = { stage: "#e8e8ea", led: "#22e06b", wall: "#9fa3ad", truss: "#ffb547", seat: "#7aa2ff", line: "#5d6170", ignore: "#2c2e36" };
const S3_PARAM_LABELS = [["stageH", "무대 높이 (m)"], ["ledBottom", "LED 아래 높이 (m)"], ["ledH", "LED 높이 (m)"], ["wallH", "벽 높이 (m)"], ["trussH", "트러스 높이 (m)"], ["seatH", "객석 높이 (m)"]];
const s3dec = (b64, T) => { if (!b64) return new T(0); const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new T(u8.buffer); };

function s3Reset() { Object.assign(S3, { pid: S.cur && S.cur.id, v: null, an: null, roles: {}, params: null, crop: null, model: null, err: "" }); }
async function s3Load() {
  if (S3.pid !== (S.cur && S.cur.id)) s3Reset();
  if (S3.loading) return;
  S3.loading = true;
  try {
    S3.v = await call("s3d:read", { id: S.cur.id });
    if (S3.v.dxf && !S3.an) await s3Analyze(true);
    if (S3.v.built && !S3.model) S3.model = await call("s3d:model", { id: S.cur.id }).catch(() => null);
  } catch (e) { S3.err = e.message; }
  finally { S3.loading = false; if (S.tab === "stage3d") render(); }
}
async function s3Analyze(quiet) {
  const a = await (quiet ? call("s3d:analyze", { id: S.cur.id }) : busy("도면을 읽는 중입니다.", () => call("s3d:analyze", { id: S.cur.id })));
  a.segF = s3dec(a.seg, Float32Array); a.layF = s3dec(a.lay, Uint16Array);
  S3.an = a; S3.roles = {}; for (const l of a.layers) S3.roles[l.name] = l.role;
  S3.params = Object.assign({}, a.params); S3.crop = a.crop || null;
}

function tabStage3d() {
  if (S3.pid !== (S.cur && S.cur.id) || (!S3.v && !S3.loading)) { s3Load(); return '<div class="card muted">무대 3D를 불러오는 중입니다…</div>'; }
  const v = S3.v || {};
  setTimeout(s3AfterRender, 0);
  const drop = '<div class="drop s3drop" data-drop="stage3d"><div class="row spread"><span class="hint">무대 도면(DXF · DWG)을 끌어다 놓으세요. DWG는 무료 변환기(ODA File Converter)로 자동 변환합니다' + (v.oda ? " — 이 PC에 설치됨" : "") + '. PDF·이미지·손그림·SKP는 다음 단계에서 지원합니다.</span>' +
    '<span class="row">' + btn("도면 선택", "s3Pick", { ic: "arrow", cls: "small" }) + (v.oda ? "" : btn("변환기 받기", "s3Oda", { cls: "small ghost", title: "DWG를 쓰려면 설치하세요 (무료)" })) + "</span></div>" +
    (v.source ? '<div class="muted mt8">넣은 도면: <b>' + esc(v.source.split(/[\\/]/).pop()) + "</b>" + (S3.an ? " · 단위 " + esc(S3.an.units) + " · 레이어 " + S3.an.layers.length + "개" : "") + "</div>" : "") + "</div>";
  if (!v.dxf) return '<p class="sub">도면을 넣으면 레이어마다 무대·LED·벽·트러스·객석 역할을 정해 3D로 세우고, 그 장면을 AI로 조명이 들어간 렌더 이미지로 만듭니다.</p>' + drop;
  if (!S3.an) return drop + '<div class="card muted">도면을 읽는 중입니다…</div>';
  const a = S3.an;
  const opt = (cur) => a.roles.map((r) => '<option value="' + r + '"' + (r === cur ? " selected" : "") + ">" + esc(a.roleNames[r]) + "</option>").join("");
  const rows = a.layers.filter((l) => l.segs || l.faces).map((l) => '<tr><td><span class="s3sw" data-role="' + esc(S3.roles[l.name]) + '"></span>' + esc(l.name) + '</td><td class="muted">' + l.polys + (l.closed ? " (닫힌 " + l.closed + ")" : "") + (l.faces ? " · 면 " + l.faces : "") +
    '</td><td><select class="s3role" data-layer="' + esc(l.name) + '">' + opt(S3.roles[l.name]) + "</select></td></tr>").join("");
  const params = S3_PARAM_LABELS.map(([k, lab]) => '<label class="f"><span>' + lab + '</span><input class="s3p" data-k="' + k + '" type="number" step="0.1" value="' + esc(S3.params[k]) + '"></label>').join("") +
    '<label class="f"><span>도면 단위</span><select class="s3p" data-k="units">' + [["auto", "자동 (" + a.units + ")"], ["mm", "mm"], ["cm", "cm"], ["m", "m"], ["inch", "inch"]].map(([k, l]) => '<option value="' + k + '"' + (S3.params.units === k ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select></label>";
  const plan = '<div class="card s3plan"><div class="ch">① 도면에서 무대 영역 고르기 <em>드래그로 사각형</em> ' + btn("전체", "s3CropAll", { cls: "small ghost" }) + '</div><canvas id="s3Plan"></canvas>' +
    '<div class="muted">한 파일에 평면도·입면도가 여러 개 있으면 무대 평면도만 드래그로 고르세요. ' + (S3.crop ? "영역 지정됨" : "지금: 도면 전체") + (a.truncated ? " · 도형이 너무 많아 일부만 읽었습니다" : "") + "</div></div>";
  const layersCard = '<div class="card s3layers"><div class="ch">② 레이어 역할 <em>이름으로 자동 추정 — 틀린 것만 고치세요</em></div><div class="s3tbl"><table><thead><tr><th>레이어</th><th>도형</th><th>역할</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
    '<div class="ch mt8">높이</div><div class="cols s3params">' + params + "</div>" +
    '<div class="row end">' + btn(S3.model ? "다시 세우기" : "3D로 세우기", "s3Build", { ic: "play", cls: "primary" }) + "</div></div>";
  const viewer = S3.model ? '<div class="sect"><div class="sh"><h2>③ 3D 미리보기 <span class="muted">' + esc((S3.model.size || []).map((x) => x.toFixed(1)).join(" × ")) + " m · 면 " + (S3.model.tris || 0).toLocaleString() + "개</span></h2>" +
    '<div class="row">' + [["front", "객석에서"], ["left", "왼쪽"], ["right", "오른쪽"], ["top", "위"], ["back", "무대 뒤"]].map(([k, l]) => btn(l, "s3View", { cls: "small ghost", data: { v: k } })).join("") +
    btn(S3.ledGreen ? "LED 그린 켬" : "LED 그린 끔", "s3Led", { cls: "small" + (S3.ledGreen ? " accent" : "") }) + btn(S3.linesOn ? "참고선 켬" : "참고선 끔", "s3Lines", { cls: "small ghost" }) + btn(S3.wallsOn ? "벽 보임" : "벽 숨김", "s3Walls", { cls: "small ghost", title: "벽이 시야를 가리면 숨기세요 (캡처에도 적용)" }) + "</div></div>" +
    '<div class="s3view" id="s3View"></div>' +
    '<div class="row end">' + btn("이 장면 캡처", "s3Shot", { ic: "image" }) + btn("이 장면 AI 렌더", "s3Render", { ic: "spark", cls: "primary", title: "캡처한 뒤 Flow(나노바나나 2.1)로 조명이 들어간 렌더를 만듭니다 — 확인창에서 승인해야 시작" }) +
    btn(v.blender ? "블렌더로 열기" : "블렌더 파일", "s3Blender", { ic: "arrow", title: v.blender ? "무대3D.blend 를 만들고 엽니다" : "이 PC에서 블렌더를 찾지 못했습니다" }) +
    btn("스케치업용 파일(.dae)", "s3ShowFile", { data: { f: "무대3D.dae" }, cls: "ghost" }) + btn("OBJ", "s3ShowFile", { data: { f: "무대3D.obj" }, cls: "ghost" }) + "</div></div>" : "";
  const thumbs = (list, title) => list && list.length ? '<div class="sect"><h2>' + title + ' <span class="muted">' + list.length + '</span></h2><div class="outs">' + list.slice(0, 18).map((o) => '<div class="out" data-act="genShow" data-path="' + esc(o.path) + '"><img src="' + esc(o.url) + '" alt=""><span>' + esc(o.name) + "</span></div>").join("") + "</div></div>" : "";
  return drop + '<div class="two s3top">' + plan + layersCard + "</div>" + viewer + thumbs(v.rendersList, "AI 렌더") + thumbs(v.shotsList, "캡처");
}

// 2D 도면 미리보기 + 영역 드래그
function s3DrawPlan() {
  const c = document.getElementById("s3Plan"); if (!c || !S3.an) return;
  const a = S3.an, W = c.clientWidth || 600, H = c.clientHeight || 380, dpr = window.devicePixelRatio || 1;
  c.width = W * dpr; c.height = H * dpr;
  const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = "#121318"; g.fillRect(0, 0, W, H);
  const [x0, y0, x1, y1] = a.bbox, bw = Math.max(1e-9, x1 - x0), bh = Math.max(1e-9, y1 - y0);
  const s = Math.min((W - 20) / bw, (H - 20) / bh), ox = (W - bw * s) / 2, oy = (H - bh * s) / 2;
  S3.tf = { s, ox, oy, x0, y1 };
  const P = (x, y) => [ox + (x - x0) * s, oy + (y1 - y) * s];
  const byRole = {};
  const names = a.layerNames;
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
    window.addEventListener("mouseup", () => {
      if (!S3.drag) return;
      const r = S3.drag.rect; S3.drag = null;
      const t = S3.tf;
      if (Math.abs(r[2] - r[0]) * t.s > 12 && Math.abs(r[3] - r[1]) * t.s > 12) { S3.crop = r; toast("무대 영역을 지정했습니다. '3D로 세우기'를 누르세요."); }
      s3DrawPlan();
    });
  }
  const box = document.getElementById("s3View");
  if (box && S3.model && !box.__mounted) {
    box.__mounted = true;
    const go = () => { window.S3D_VIEW.mount(box, S3.model); window.S3D_VIEW.setLed(S3.ledGreen); window.S3D_VIEW.setLines(S3.linesOn); window.S3D_VIEW.setRole("wall", S3.wallsOn); };
    if (window.S3D_VIEW) go(); else window.addEventListener("s3d-ready", go, { once: true });
  }
}
document.addEventListener("change", (e) => {
  if (e.target.classList && e.target.classList.contains("s3role")) { S3.roles[e.target.dataset.layer] = e.target.value; const sw = e.target.closest("tr").querySelector(".s3sw"); if (sw) sw.dataset.role = e.target.value; s3DrawPlan(); }
  if (e.target.classList && e.target.classList.contains("s3p")) { const k = e.target.dataset.k; S3.params[k] = k === "units" ? e.target.value : Number(e.target.value); }
});

// AI 렌더 확인창: 무엇을 만드는지 한글로, 보내는 프롬프트(영어)는 고칠 수 있게
function s3RenderDialog(shotUrl) {
  const green = S3.ledGreen;
  const base = "Photorealistic render of this exact concert stage from the same camera angle. Keep every shape, size and position of the stage, LED screens and trusses exactly as in the reference image. " +
    "Dramatic stage lighting, moving head beams, light haze, dark arena, audience silhouettes in front. " + (green ? "LED screens show flat pure chroma green (#00FF00), evenly lit, no image on them." : "LED screens show colorful abstract concert visuals.") + " No text, no logos.";
  return new Promise((resolve) => {
    const m = dialogBox('<h2>이 장면을 AI 렌더할까요?</h2><div class="vrow"><img src="' + esc(shotUrl) + '" alt=""><div class="vrowb">' +
      "<b>만드는 것</b><p class=\"muted\">방금 캡처한 흰색 3D 장면을 레퍼런스로 붙여, 같은 시점·같은 무대 모양으로 조명(무빙 빔·헤이즈)이 들어간 실사 렌더 1장을 만듭니다. " +
      (green ? "LED는 합성용 초록색(그린 스크린)으로 채웁니다." : "LED에는 공연 영상 느낌을 넣습니다.") + "</p></div></div>" +
      '<label class="f"><span>보내는 프롬프트 (영어 · 고칠 수 있음)</span><textarea id="s3Pr" rows="5">' + esc(base) + "</textarea></label>" +
      '<p class="sub">Google Flow · Nano Banana 2.1 · 1장 · 크레딧은 Flow 화면 표시 기준. 이 프로젝트의 AI 생성 탭에서 Flow 생성 위치가 지정되어 있어야 합니다.</p>' +
      '<div class="row end"><button class="btn" id="s3No">취소</button><button class="btn primary" id="s3Yes">' + ico("play") + "렌더 시작 · 1장</button></div>", "wide");
    $("#s3No", m).onclick = () => { closeDialog(); resolve(null); };
    $("#s3Yes", m).onclick = () => { const p = $("#s3Pr", m).value.trim(); closeDialog(); resolve(p); };
  });
}

async function s3Capture(name) {
  if (!window.S3D_VIEW || !S3.model) throw new Error("먼저 3D로 세워 주세요.");
  const blob = await window.S3D_VIEW.capture(1920, 1080);
  const file = await upload(blob, "shot.png");
  const r = await call("s3d:saveShot", { id: S.cur.id, file, name: name || "장면_" + S3.viewName });
  S3.v = r.view;
  return r.path;
}

Object.assign(ACT, {
  async s3Pick() { const files = await pickUpload(".dxf,.dwg", false); if (files.length) await ACT.s3Import(files[0]); },
  async s3Import(file) {
    try {
      S3.v = await busy("도면을 넣는 중입니다. DWG는 변환에 1~2분 걸릴 수 있습니다.", () => call("s3d:import", { id: S.cur.id, file }));
      S3.an = null; S3.model = null; S3.crop = null;
      await s3Analyze(false);
    } catch (e) { if (/ODA/.test(e.message)) S3.v = Object.assign(S3.v || {}, { oda: false }); }
    render();
  },
  s3Oda() { call("s3d:odaUrl"); toast("ODA File Converter 페이지를 열었습니다. 설치한 뒤 도면을 다시 넣어 주세요."); },
  s3CropAll() { S3.crop = null; s3DrawPlan(); render(); },
  async s3Build() {
    const r = await busy("3D로 세우는 중입니다.", () => call("s3d:build", { id: S.cur.id, roles: S3.roles, params: S3.params, crop: S3.crop }));
    S3.model = r.model; S3.v = r.view;
    if (window.S3D_VIEW) window.S3D_VIEW.dispose();
    render();
    toast("3D로 세웠습니다. 마우스로 돌려 보고 원하는 시점을 잡으세요.");
  },
  s3View(d) { S3.viewName = d.v; if (window.S3D_VIEW) window.S3D_VIEW.view(d.v); },
  s3Led() { S3.ledGreen = !S3.ledGreen; if (window.S3D_VIEW) window.S3D_VIEW.setLed(S3.ledGreen); const b = document.querySelector('[data-act="s3Led"]'); if (b) { b.lastChild.textContent = S3.ledGreen ? "LED 그린 켬" : "LED 그린 끔"; b.classList.toggle("accent", S3.ledGreen); } },
  s3Lines() { S3.linesOn = !S3.linesOn; if (window.S3D_VIEW) window.S3D_VIEW.setLines(S3.linesOn); const b = document.querySelector('[data-act="s3Lines"]'); if (b) b.lastChild.textContent = S3.linesOn ? "참고선 켬" : "참고선 끔"; },
  s3Walls() { S3.wallsOn = !S3.wallsOn; if (window.S3D_VIEW) window.S3D_VIEW.setRole("wall", S3.wallsOn); const b = document.querySelector('[data-act="s3Walls"]'); if (b) b.lastChild.textContent = S3.wallsOn ? "벽 보임" : "벽 숨김"; },
  async s3Shot() { await busy("캡처하는 중입니다.", () => s3Capture()); toast("06_무대3D/캡처에 저장했습니다."); render(); },
  async s3Render() {
    const shot = await busy("장면을 캡처하는 중입니다.", () => s3Capture("렌더용_" + S3.viewName));
    const last = (S3.v.shotsList || [])[0];
    const prompt = await s3RenderDialog(last ? last.url : "");
    if (!prompt) return render();
    try {
      S3.v = await busy("Flow에서 렌더하는 중입니다. 1~2분 걸립니다.", () => call("s3d:render", { id: S.cur.id, shot, prompt, approved: true, tool: "flow" }));
      toast("AI 렌더를 06_무대3D/렌더에 저장했습니다.");
    } catch { /* 오류는 이미 표시됨 */ }
    render();
  },
  async s3Blender() {
    if (!S3.v.blender) return toast("이 PC에서 블렌더를 찾지 못했습니다. blender.org에서 설치하거나, OBJ 파일을 블렌더에서 가져오기 하세요.", true);
    S3.v = await busy("블렌더 파일을 만드는 중입니다. 처음엔 1분쯤 걸립니다.", () => call("s3d:blender", { id: S.cur.id, open: true }));
    toast("06_무대3D/무대3D.blend 를 열었습니다."); render();
  },
  s3ShowFile(d) { const f = (S3.v.files || []).find((x) => x.name === d.f); if (f) call("shell:show", { target: f.path }); else toast("먼저 3D로 세워 주세요.", true); },
});
