// STAGE CAD — 앱 안의 3D 모델러 (스케치업 방식). 단위: 모델 mm, 화면 m. Z가 위.
// 도구: 선택 · 선 · 사각형 · 원 · 밀고 당기기 · 이동(Ctrl 복사) · 회전 · 크기 · 오프셋 · 줄자 · 치수 · 지우개 · 페인트 · 궤도 · 이동(화면)
// 부재: 무대 덱 · 계단 · 트러스 · 타워 · LED 월 · 무빙 라이트 · 스피커 · 객석 · 사람(크기 비교) · 상자 · 원기둥
// 수치 입력(VCB) · 스냅(격자 · 끝점 · 가운데점) · 축 고정(→ X · ← Y · ↑ Z) · 레이어 · 재질 · 실행 취소 · 단면 · 평행 투영
import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { installNav } from "./navkit.js";
import { makeDrape, drapeMat, DRAPE_KO } from "./drape3d.js";

const MM = 0.001, R2D = 180 / Math.PI, D2R = Math.PI / 180;
const uid = () => Math.random().toString(36).slice(2, 9);
const clone = (o) => JSON.parse(JSON.stringify(o));
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const fmt = (mm) => (Math.abs(mm) >= 1000 ? (Math.round(mm) / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 3 }) + " m" : Math.round(mm) + " mm");

// ---------- 재질 ----------
const MATS = {
  white: { ko: "흰색 (기본)", color: "#e9eaee", rough: 0.85 },
  stage: { ko: "무대 블랙", color: "#1b1c20", rough: 0.35, metal: 0.1 },
  wood: { ko: "목재", color: "#a27c55", rough: 0.7 },
  concrete: { ko: "콘크리트", color: "#9a9a96", rough: 0.95 },
  metal: { ko: "금속 (트러스)", color: "#b9bec6", rough: 0.35, metal: 0.8 },
  black: { ko: "블랙 금속", color: "#2a2b30", rough: 0.4, metal: 0.6 },
  glass: { ko: "유리", color: "#9fd0e8", rough: 0.05, opacity: 0.35 },
  fabric: { ko: "패브릭 (막)", color: "#3a3d4a", rough: 1 },
  red: { ko: "객석 레드", color: "#6e1a22", rough: 0.9 },
  led: { ko: "LED 화면", color: "#0e1124", emissive: "#2c3a8f", ei: 0.45, rough: 0.25 },
  person: { ko: "사람 (회색)", color: "#8c929e", rough: 0.9 },
  accent: { ko: "포인트 블루", color: "#8b9bff", rough: 0.5 },
};
// 사용자 재질(모델에 저장): MATS 위에 덮어쓰거나 새로 추가. { color, rough, metal, bump, scale(mm), map(url), ko }
let CUSTOM = {}, matVer = 0;
const texCache = {};
function loadTex(url) {
  if (texCache[url]) return texCache[url];
  const t = new THREE.TextureLoader().load(url, () => { matVer++; });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return (texCache[url] = t);
}
const matDef = (key) => Object.assign({}, MATS[key] || MATS.white, CUSTOM[key] || {});
const matCache = {};
// 닫힌 형상(상자·원기둥 등)은 앞면만 그린다. 양면으로 그리면 안쪽 면이 그림자 계산에 끼어 표면이 깜빡인다.
// 판처럼 두께 없는 면만 double=true
function material(key, sel, double) {
  const def = matDef(key), k = key + (sel ? ":sel" : "") + (double ? ":2" : "") + ":" + JSON.stringify(CUSTOM[key] || {});
  if (matCache[k]) return matCache[k];
  const m = def;
  const mt = new THREE.MeshStandardMaterial({ color: m.color, roughness: m.rough == null ? 0.8 : m.rough, metalness: m.metal || 0, transparent: m.opacity != null && m.opacity < 1, opacity: m.opacity == null ? 1 : m.opacity,
    emissive: m.emissive ? new THREE.Color(m.emissive) : new THREE.Color(0), emissiveIntensity: m.ei || 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: double ? THREE.DoubleSide : THREE.FrontSide });
  if (double) mt.shadowSide = THREE.FrontSide;
  if (m.map) { mt.map = loadTex(m.map); mt.color = new THREE.Color(m.color || "#ffffff"); if (m.bump) { mt.bumpMap = mt.map; mt.bumpScale = m.bump * 0.02; } mt.userData.scale = m.scale || 1000; }
  if (sel) { mt.color = mt.color.clone().lerp(new THREE.Color("#8b9bff"), 0.45); mt.emissive = new THREE.Color("#1d2a8a"); mt.emissiveIntensity = 0.35; }
  return (matCache[k] = mt);
}
// 텍스처는 실제 크기(mm)에 맞춰 반복 — 부재 크기마다 재질을 복제해 반복 수를 맞춘다
function fitTex(mt, a, b) {
  if (!mt.map) return mt;
  const s = mt.userData.scale || 1000, m2 = mt.clone(); m2.map = mt.map.clone(); m2.map.needsUpdate = true;
  m2.map.repeat.set(Math.max(0.05, a / s), Math.max(0.05, b / s)); if (m2.bumpMap) m2.bumpMap = m2.map;
  return m2;
}
const EDGE = new THREE.LineBasicMaterial({ color: "#121318" });
const EDGE_LIGHT = new THREE.LineBasicMaterial({ color: "#555b6b" });
const isDark = (mat) => { const c = new THREE.Color((MATS[mat] || MATS.white).color); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 < 0.35; };
const EDGE_SEL = new THREE.LineBasicMaterial({ color: "#5a6dff" });

// ---------- 부재 정의 (기본값 · 크기 계산) ----------
const TYPES = {
  box: { ko: "상자", def: { w: 1000, d: 1000, h: 1000 }, mat: "white", layer: "기본" },
  cyl: { ko: "원기둥", def: { r: 500, h: 1000 }, mat: "white", layer: "기본" },
  prism: { ko: "면 · 입체", def: { pts: [[-500, -500], [500, -500], [500, 500], [-500, 500]], h: 0 }, mat: "white", layer: "기본" },
  line: { ko: "선", def: { pts: [] }, mat: "white", layer: "기본" },
  deck: { ko: "무대 덱", def: { w: 12000, d: 8000, h: 1200, mod: [1220, 2440] }, mat: "stage", layer: "무대" },
  stairs: { ko: "계단", def: { w: 1220, steps: 6, rise: 200, run: 300 }, mat: "stage", layer: "무대" },
  truss: { ko: "트러스", def: { len: 12000, size: 400 }, mat: "metal", layer: "트러스" },
  tower: { ko: "트러스 타워", def: { h: 7000, size: 400 }, mat: "metal", layer: "트러스" },
  led: { ko: "LED 월", def: { cols: 24, rows: 10, pw: 500, ph: 500, pitch: 3.9, t: 100 }, mat: "led", layer: "LED" },
  light: { ko: "무빙 라이트", def: { kind: "spot", tilt: 45 }, mat: "black", layer: "조명" },
  speaker: { ko: "라인어레이", def: { n: 8, w: 1000 }, mat: "black", layer: "음향" },
  seats: { ko: "객석 블록", def: { rows: 10, cols: 20, sp: 550, gap: 900, rake: 0 }, mat: "red", layer: "객석" },
  person: { ko: "사람 (크기 비교)", def: { h: 1700, pose: 0 }, mat: "person", layer: "사람" },
  drape: { ko: "막 (커튼)", def: { w: 2000, h: 8000, kind: "leg", open: 1 }, mat: "fabric", layer: "막" },
  cam: { ko: "카메라", def: { lens: 35, sensor: 36, aspect: 16 / 9, tilt: 6, range: 30000 }, mat: "black", layer: "카메라" },
};
// 카메라 화각 (가로 · 세로, 도)
function camFov(p) { const h = 2 * Math.atan((p.sensor || 36) / 2 / Math.max(4, p.lens || 35)); const v = 2 * Math.atan(Math.tan(h / 2) / (p.aspect || 16 / 9)); return { h: h * R2D, v: v * R2D }; }
// 카메라가 보는 방향 (월드, 단위 벡터) — 기본은 +y(무대 쪽), tilt는 아래로 기운 각
function camDir(e) { const t = (e.p.tilt || 0) * D2R, r = (e.rz || 0) * D2R; return new THREE.Vector3(-Math.sin(r) * Math.cos(t), Math.cos(r) * Math.cos(t), -Math.sin(t)); }
const LAYER_COLORS = { 막: "#6b5a7a", 카메라: "#ffb648", 기본: "#c9cdd8", 무대: "#8a90a0", LED: "#8b9bff", 조명: "#f2b14c", 트러스: "#a3a9b8", 음향: "#7fe0aa", 객석: "#c9a8ff", 사람: "#e0a8a8", "가져온 도면": "#6a7080" };

function newModel() {
  return { v: 1, units: "mm", ents: [], dims: [], guides: [], layers: Object.keys(LAYER_COLORS).map((n) => ({ name: n, vis: true })), scenes: [] };
}
function entSize(e) {
  const p = e.p || {};
  switch (e.type) {
    case "box": case "deck": return [p.w, p.d, p.h];
    case "cyl": return [p.r * 2, p.r * 2, p.h];
    case "prism": case "line": { const xs = (p.pts || []).map((q) => q[0]), ys = (p.pts || []).map((q) => q[1]); return [Math.max(0, ...xs) - Math.min(0, ...xs), Math.max(0, ...ys) - Math.min(0, ...ys), p.h || 0]; }
    case "stairs": return [p.w, p.steps * p.run, p.steps * p.rise];
    case "truss": return [p.len, p.size, p.size];
    case "tower": return [p.size, p.size, p.h];
    case "led": return [p.cols * p.pw, p.t, p.rows * p.ph];
    case "seats": return [p.cols * p.sp, p.rows * p.gap, 900];
    case "person": return [500, 300, p.h];
    case "speaker": return [p.w, 700, p.n * 300];
    case "mesh": { const b = meshBounds(p); return [b[3] - b[0], b[4] - b[1], b[5] - b[2]]; }
    case "ref": { const z = p.size || [1000, 1000, 1000]; return [z[0], z[1], z[2]]; }
    case "drape": return [p.w, 200, p.h];
    case "cam": return [220, 360, 260];
    default: return [400, 400, 400];
  }
}
function ledInfo(p) { const W = p.cols * p.pw, H = p.rows * p.ph, px = (mm) => Math.round(mm / (p.pitch || 3.9)); return { W, H, n: p.cols * p.rows, res: [px(W), px(H)] }; }

// ---------- 형상 만들기 ----------
function addEdges(g, geo, sel, mat) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), sel ? EDGE_SEL : mat && isDark(mat) ? EDGE_LIGHT : EDGE); l.userData.edge = true; g.add(l); return l; }
function meshBox(g, w, d, h, x, y, z, mat, sel, face) {
  const geo = new THREE.BoxGeometry(Math.max(w, 1) * MM, Math.max(d, 1) * MM, Math.max(h, 0.5) * MM);
  const m = new THREE.Mesh(geo, fitTex(material(mat, sel), Math.max(w, d), Math.max(h, Math.min(w, d)))); m.position.set(x * MM, y * MM, (z + h / 2) * MM);
  m.castShadow = true; m.receiveShadow = true; if (face) m.userData.pp = face; g.add(m);
  const e = addEdges(g, geo, sel, mat); e.position.copy(m.position); return m;
}
function build(e, sel) {
  const g = new THREE.Group(); g.userData.id = e.id;
  const p = e.p || {}, mat = e.mat || (TYPES[e.type] || {}).mat || "white";
  switch (e.type) {
    case "box": meshBox(g, p.w, p.d, p.h, 0, 0, 0, mat, sel, "box"); break;
    case "mesh": buildMesh(g, e, sel); break;
    case "ref": buildRef(g, e, sel); break;
    case "deck": {
      meshBox(g, p.w, p.d, p.h, 0, 0, 0, mat, sel, "box");
      // 덱 모듈 줄눈
      const pts = [], top = p.h * MM + 0.002, mx = (p.mod && p.mod[0]) || 1220, my = (p.mod && p.mod[1]) || 2440;
      for (let x = -p.w / 2 + mx; x < p.w / 2 - 1; x += mx) pts.push(new THREE.Vector3(x * MM, -p.d / 2 * MM, top), new THREE.Vector3(x * MM, p.d / 2 * MM, top));
      for (let y = -p.d / 2 + my; y < p.d / 2 - 1; y += my) pts.push(new THREE.Vector3(-p.w / 2 * MM, y * MM, top), new THREE.Vector3(p.w / 2 * MM, y * MM, top));
      if (pts.length) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#3a3d48" })); g.add(l); }
      break;
    }
    case "cyl": {
      const geo = new THREE.CylinderGeometry(p.r * MM, p.r * MM, Math.max(p.h, 0.5) * MM, 48); geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, fitTex(material(mat, sel), Math.PI * 2 * p.r, p.h)); m.position.z = (p.h / 2) * MM; m.userData.pp = "cyl"; m.castShadow = m.receiveShadow = true; g.add(m);
      const ed = addEdges(g, geo, sel, mat); ed.position.copy(m.position); break;
    }
    case "prism": {
      const pts = p.pts || []; if (pts.length < 3) break;
      const sh = new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0] * MM, q[1] * MM)));
      let geo;
      if ((p.h || 0) > 0.5) geo = new THREE.ExtrudeGeometry(sh, { depth: p.h * MM, bevelEnabled: false });
      else { geo = new THREE.ShapeGeometry(sh); geo.translate(0, 0, 0.0015); }
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      // 면(ShapeGeometry) UV 는 좌표 그대로(m) → 반복 = 1m / 크기
      const flat = !((p.h || 0) > 0.5);
      const mt0 = material(mat, sel, flat), mt1 = mt0.map ? (() => { const c2 = mt0.clone(); c2.map = mt0.map.clone(); c2.map.needsUpdate = true; const sc = (mt0.userData.scale || 1000) * MM; c2.map.repeat.set(1 / sc, 1 / sc); if (c2.bumpMap) c2.bumpMap = c2.map; return c2; })() : mt0;
      const m = new THREE.Mesh(geo, mt1); m.userData.pp = "prism"; m.castShadow = !flat; m.receiveShadow = true; g.add(m); addEdges(g, geo, sel, mat); break;
    }
    case "line": {
      const pts = (p.pts || []).map((q) => new THREE.Vector3(q[0] * MM, q[1] * MM, (q[2] || 0) * MM + 0.002));
      if (pts.length > 1) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), sel ? EDGE_SEL : new THREE.LineBasicMaterial({ color: "#e9eaee" })); g.add(l);
        const hit = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ visible: false })); g.add(hit); }
      break;
    }
    case "stairs": for (let i = 0; i < p.steps; i++) meshBox(g, p.w, p.run, p.rise * (i + 1), 0, -((p.steps * p.run) / 2) + p.run * (i + 0.5), 0, mat, sel); break;
    case "truss": {
      const s = p.size, L = p.len, r = 25, chord = new THREE.CylinderGeometry(r * MM, r * MM, L * MM, 8); chord.rotateZ(Math.PI / 2);
      const mt = material(mat, sel);
      for (const [yy, zz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const m = new THREE.Mesh(chord, mt); m.position.set(0, (yy * s / 2) * MM, (s / 2 + zz * s / 2) * MM); m.castShadow = true; g.add(m); }
      const lace = new THREE.CylinderGeometry(9 * MM, 9 * MM, Math.hypot(s, s) * MM, 6);
      const Yax = new THREE.Vector3(0, 1, 0);
      let flip = 1;
      for (let x = -L / 2; x < L / 2 - 1; x += s, flip = -flip) {
        // 옆면 두 개(xz 평면) · 윗면 · 아랫면(xy 평면)에 지그재그 사선
        for (const [dir, pos] of [[[1, 0, flip], [0, -s / 2, s / 2]], [[1, 0, -flip], [0, s / 2, s / 2]], [[1, flip, 0], [0, 0, s]], [[1, -flip, 0], [0, 0, 0]]]) {
          const m = new THREE.Mesh(lace, mt); m.quaternion.setFromUnitVectors(Yax, new THREE.Vector3(...dir).normalize());
          m.position.set((x + s / 2) * MM, pos[1] * MM, pos[2] * MM); g.add(m);
        }
      }
      const hit = new THREE.Mesh(new THREE.BoxGeometry(L * MM, s * MM, s * MM), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = s / 2 * MM; hit.userData.hit = true; g.add(hit);
      break;
    }
    case "tower": {
      const s = p.size, H = p.h, r = 25, chord = new THREE.CylinderGeometry(r * MM, r * MM, H * MM, 8); chord.rotateX(Math.PI / 2);
      const mt = material(mat, sel);
      for (const [xx, yy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const m = new THREE.Mesh(chord, mt); m.position.set((xx * s / 2) * MM, (yy * s / 2) * MM, (H / 2) * MM); m.castShadow = true; g.add(m); }
      const rung = new THREE.BoxGeometry(s * MM, 18 * MM, 18 * MM);
      for (let z = s; z < H; z += s) for (const [rot, yy] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { const m = new THREE.Mesh(rung, mt); if (rot) { m.rotation.z = Math.PI / 2; m.position.set((yy * s / 2) * MM, 0, z * MM); } else m.position.set(0, (yy * s / 2) * MM, z * MM); g.add(m); }
      meshBox(g, s + 200, s + 200, 30, 0, 0, 0, "black", sel);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(s * MM, s * MM, H * MM), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = H / 2 * MM; hit.userData.hit = true; g.add(hit);
      break;
    }
    case "led": {
      const W = p.cols * p.pw, H = p.rows * p.ph;
      const fr = meshBox(g, W, p.t, H, 0, 0, 0, "black", sel, "led");
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(W * MM, H * MM), material("led", sel, true)); sc.rotation.x = Math.PI / 2; sc.position.set(0, (-p.t / 2 - 2) * MM, (H / 2) * MM); sc.userData.screen = true; g.add(sc);
      const pts = [];
      for (let i = 1; i < p.cols; i++) { const x = (-W / 2 + i * p.pw) * MM; pts.push(new THREE.Vector3(x, (-p.t / 2 - 3) * MM, 0), new THREE.Vector3(x, (-p.t / 2 - 3) * MM, H * MM)); }
      for (let j = 1; j < p.rows; j++) { const z = j * p.ph * MM; pts.push(new THREE.Vector3(-W / 2 * MM, (-p.t / 2 - 3) * MM, z), new THREE.Vector3(W / 2 * MM, (-p.t / 2 - 3) * MM, z)); }
      if (pts.length && p.cols * p.rows < 4000) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#26306e" })));
      fr.userData.pp = "led"; break;
    }
    case "drape": {
      const d = makeDrape({ kind: p.kind || "leg", x1: -p.w / 2 * MM, y1: 0, x2: p.w / 2 * MM, y2: 0, z0: 0, z1: p.h * MM, open: p.open, color: (CUSTOM[mat] && CUSTOM[mat].color) || (mat !== "fabric" ? matDef(mat).color : "") });
      d.position.set(0, 0, 0); d.rotation.z = 0;
      if (sel) d.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.emissive = new THREE.Color("#1d2a8a"); o.material.emissiveIntensity = 0.5; } });
      g.add(d);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(p.w * MM, 0.3, p.h * MM), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = p.h * MM / 2; hit.userData.hit = true; g.add(hit);
      break;
    }
    case "cam": {
      // 카메라 몸체 + 렌즈 + 화각 선(시야 피라미드)
      const tg = new THREE.Group(); tg.rotation.x = -(p.tilt || 0) * D2R; g.add(tg);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.17), material("black", sel)); body.castShadow = true; tg.add(body);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 16), material("black", sel)); lens.position.y = 0.19; tg.add(lens);
      const f = camFov(p), R = Math.min(60, (p.range || 30000) * MM), hx = Math.tan((f.h / 2) * D2R) * R, hz = Math.tan((f.v / 2) * D2R) * R;
      const c = [[-hx, R, -hz], [hx, R, -hz], [hx, R, hz], [-hx, R, hz]], pts = [];
      for (const q of c) pts.push(0, 0.25, 0, ...q);
      for (let i = 0; i < 4; i++) pts.push(...c[i], ...c[(i + 1) % 4]);
      const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const fr = new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ color: sel ? "#ffd27a" : "#ffb648", transparent: true, opacity: sel ? 0.95 : 0.55 })); fr.userData.camHelper = true; tg.add(fr);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2), new THREE.MeshBasicMaterial({ color: "#ffb648", transparent: true, opacity: sel ? 0.06 : 0.025, side: THREE.DoubleSide, depthWrite: false })); pl.rotation.x = Math.PI / 2; pl.position.y = R; pl.userData.camHelper = true; tg.add(pl);
      body.userData.camHelper = lens.userData.camHelper = true;
      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45, 0.3), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.hit = true; tg.add(hit);
      break;
    }
    case "light": {
      meshBox(g, 420, 420, 120, 0, 0, -120, mat, sel);
      const yoke = new THREE.Mesh(new THREE.TorusGeometry(160 * MM, 22 * MM, 8, 16, Math.PI), material(mat, sel, true)); yoke.rotation.x = Math.PI; yoke.position.z = -120 * MM; g.add(yoke);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(130 * MM, 110 * MM, 380 * MM, 20), material(mat, sel)); head.position.z = -320 * MM; head.rotation.x = (p.tilt || 45) * D2R; g.add(head);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(105 * MM, 20), new THREE.MeshBasicMaterial({ color: "#fff3c4" })); lens.position.set(0, 0, -190 * MM); lens.rotation.x = Math.PI / 2; head.add(lens);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.62), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = -0.31; hit.userData.hit = true; g.add(hit);
      break;
    }
    case "speaker": for (let i = 0; i < p.n; i++) meshBox(g, p.w, 600, 280, 0, i * 25, -(i + 1) * 300, mat, sel); break;
    case "seats": {
      const mt = material(mat, sel), seat = new THREE.BoxGeometry(480 * MM, 480 * MM, 450 * MM), back = new THREE.BoxGeometry(480 * MM, 80 * MM, 450 * MM);
      const W = p.cols * p.sp, D = p.rows * p.gap, n = p.rows * p.cols;
      const im1 = new THREE.InstancedMesh(seat, mt, n), im2 = new THREE.InstancedMesh(back, mt, n), M = new THREE.Matrix4();
      let k = 0;
      for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++, k++) {
        const x = -W / 2 + p.sp * (c + 0.5), y = -D / 2 + p.gap * (r + 0.5), z = r * (p.rake || 0);
        M.makeTranslation(x * MM, y * MM, (z + 225) * MM); im1.setMatrixAt(k, M);
        M.makeTranslation(x * MM, (y - 220) * MM, (z + 675) * MM); im2.setMatrixAt(k, M);
        if (p.rake) meshBox(g, p.sp, p.gap, z, x, y, 0, "concrete", sel);
      }
      g.add(im1, im2);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(W * MM, D * MM, 0.9), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = 0.45; hit.userData.hit = true; g.add(hit);
      break;
    }
    case "person": {
      // 스케치업식 사람: 납작한 실루엣 한 장이 늘 카메라를 바라본다 (덩어리 대신 사람 윤곽 + 테두리 + 그림자)
      const H = p.h || 1700, k = H / 1700;
      const half = p.pose === 1
        ? [[0, 1690], [48, 1680], [88, 1650], [104, 1600], [100, 1545], [78, 1500], [50, 1478], [48, 1445], [110, 1430], [140, 1440], [200, 1640], [247, 1812], [275, 1852], [310, 1838], [333, 1788], [275, 1590], [225, 1410], [200, 1330], [160, 1262], [150, 1200], [142, 1100], [138, 960], [150, 880], [152, 700], [136, 420], [124, 140], [150, 60], [172, 18], [160, 0], [44, 0], [40, 40], [42, 400], [28, 760], [0, 810]]
        : [[0, 1690], [48, 1680], [88, 1650], [104, 1600], [100, 1545], [78, 1500], [50, 1478], [48, 1445], [150, 1418], [206, 1388], [232, 1310], [244, 1150], [250, 980], [246, 860], [240, 790], [222, 735], [196, 738], [190, 790], [196, 900], [188, 1080], [172, 1240], [160, 1260], [150, 1100], [140, 960], [150, 880], [152, 700], [136, 420], [124, 140], [150, 60], [172, 18], [160, 0], [44, 0], [40, 40], [42, 400], [28, 760], [0, 810]];
      // 왼쪽은 오른쪽을 뒤집되 팔은 늘 내린 자세
      const down = [[0, 1690], [48, 1680], [88, 1650], [104, 1600], [100, 1545], [78, 1500], [50, 1478], [48, 1445], [150, 1418], [206, 1388], [228, 1300], [236, 1150], [238, 990], [232, 870], [226, 800], [208, 748], [184, 752], [180, 800], [186, 900], [180, 1080], [168, 1240], [158, 1260], [150, 1100], [140, 960], [150, 880], [150, 700], [140, 420], [136, 150], [156, 60], [176, 22], [166, 0], [48, 0], [44, 40], [42, 400], [28, 760], [0, 810]];
      const pts = half.map(([x, z]) => [x, z]).concat(down.slice(1, -1).reverse().map(([x, z]) => [-x, z]));
      const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x * k * MM, z * k * MM)));
      const geo = new THREE.ShapeGeometry(shape, 6); geo.rotateX(Math.PI / 2);
      const fm = new THREE.Group(); fm.userData.faceMe = true; g.add(fm);
      const fill = new THREE.Mesh(geo, material(mat, sel, true)); fill.castShadow = true; fill.receiveShadow = false; fm.add(fill);
      const ol = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x * k * MM, -0.002, z * k * MM))), sel ? EDGE_SEL : new THREE.LineBasicMaterial({ color: "#23262c" })); ol.userData.edge = true; fm.add(ol);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.5 * k, 0.3 * k, H * MM), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = H / 2 * MM; hit.userData.hit = true; g.add(hit);
      break;
    }
  }
  g.position.set((e.x || 0) * MM, (e.y || 0) * MM, (e.z || 0) * MM);
  g.rotation.set((e.rx || 0) * D2R, (e.ry || 0) * D2R, (e.rz || 0) * D2R, "ZYX"); // X·Y 기울기도 (예전 모델은 rz만 있음)
  return g;
}

// ---------- 도우미 ----------
function polyOffset(pts, d) {
  // 다각형 안(-)·밖(+)으로 평행 이동 — 각 변을 법선 방향으로 밀고 이웃 변과 교점
  const n = pts.length, area = pts.reduce((a, p, i) => a + (p[0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * p[1]), 0), sgn = area > 0 ? 1 : -1;
  const lines = pts.map((p, i) => { const q = pts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1, nx = (dy / L) * sgn, ny = (-dx / L) * sgn; return [[p[0] + nx * d, p[1] + ny * d], [q[0] + nx * d, q[1] + ny * d]]; });
  return lines.map((l, i) => {
    const m = lines[(i - 1 + n) % n], [a, b] = m, [c, e] = l;
    const d1 = [b[0] - a[0], b[1] - a[1]], d2 = [e[0] - c[0], e[1] - c[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-9) return c;
    const t = ((c[0] - a[0]) * d2[1] - (c[1] - a[1]) * d2[0]) / den;
    return [Math.round(a[0] + d1[0] * t), Math.round(a[1] + d1[1] * t)];
  });
}
function footprint(e) {
  // 바닥에 투영한 윤곽(월드 mm) — 도면 · 스냅용
  const [w, d] = entSize(e), c = Math.cos((e.rz || 0) * D2R), s = Math.sin((e.rz || 0) * D2R);
  let loc;
  if (e.type === "prism" || e.type === "line") loc = (e.p.pts || []).map((q) => [q[0], q[1]]);
  else if (e.type === "mesh") { const b = meshBounds(e.p); loc = [[b[0], b[1]], [b[3], b[1]], [b[3], b[4]], [b[0], b[4]]]; }
  else if (e.type === "ref" && e.p.bb) { const b = e.p.bb; loc = [[b[0], b[1]], [b[3], b[1]], [b[3], b[4]], [b[0], b[4]]]; }
  else if (e.type === "cyl") loc = Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * 6.283) * e.p.r, Math.sin((i / 24) * 6.283) * e.p.r]);
  else loc = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  return loc.map(([x, y]) => [e.x + x * c - y * s, e.y + x * s + y * c]);
}
function zRange(e) {
  const [, , h] = entSize(e);
  if (e.type === "light") return [e.z - 700, e.z];
  if (e.type === "cam") return [e.z - 130, e.z + 130];
  if (e.type === "speaker") return [e.z - e.p.n * 300, e.z];
  if (e.type === "truss") return [e.z, e.z + e.p.size];
  if (e.type === "mesh") { const b = meshBounds(e.p); return [e.z + b[2], e.z + b[5]]; }
  if (e.type === "ref" && e.p.bb) return [e.z + e.p.bb[2], e.z + e.p.bb[5]];
  return [e.z, e.z + h];
}

// 바닥에 놓이는 부재 (매다는 조명 · 스피커 · 트러스는 제외)
const GROUNDED = new Set(["person", "box", "cyl", "prism", "stairs", "seats", "deck", "tower", "led"]);
const SUPPORT = new Set(["box", "deck", "prism", "cyl", "stairs", "seats"]);
function inPoly(x, y, pts) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) c = !c; } return c; }

// ======================= 편집기 =======================
class Editor {
  constructor(host, model, opts) {
    this.host = host; this.opts = opts || {}; this.m = model && model.ents ? model : newModel();
    this.m.layers = this.m.layers && this.m.layers.length ? this.m.layers : newModel().layers;
    this.m.mats = this.m.mats || {}; CUSTOM = this.m.mats;
    this.sel = new Set(); this.tool = "select"; this.st = null; this.undoS = []; this.redoS = []; this.snapOn = true; this.grid = 50; this.axis = null;
    this.matPick = "wood"; this.section = null; this.ortho = false;
    const cv = (this.canvas = document.createElement("canvas")); cv.className = "cad-cv"; cv.tabIndex = 0; host.appendChild(cv);
    const R = (this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true })); // 로그 깊이 버퍼를 쓰면 polygonOffset이 듣지 않아 겹친 면이 깜빡임 → 끔
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.localClippingEnabled = true;
    const S = (this.scene = new THREE.Scene()); S.background = new THREE.Color("#1a1c22");
    this.pcam = new THREE.PerspectiveCamera(35, 1, 0.25, 2000); this.pcam.up.set(0, 0, 1); this.pcam.position.set(14, -22, 11);
    this.ocam = new THREE.OrthographicCamera(-10, 10, 10, -10, -1000, 2000); this.ocam.up.set(0, 0, 1); this.ocam.position.copy(this.pcam.position);
    this.cam = this.pcam;
    this.ctl = new OrbitControls(this.cam, cv); this.ctl.enableDamping = true; this.ctl.dampingFactor = 0.15; this.ctl.target.set(0, 2, 1.5);
    this.ctl.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN }; this.ctl.zoomToCursor = true;
    // 블렌더·시네마4D와 같은 조작 + 방향 기즈모 (F·H는 이 화면의 도구 단축키라 Home·숫자패드 .만)
    this.navOff = installNav(this.ctl, cv, { left: () => (this.tool === "orbit" ? THREE.MOUSE.ROTATE : this.tool === "pan" ? THREE.MOUSE.PAN : null), getCamera: () => this.cam, host, useF: false, useH: false, keysOn: () => !this.st,
      active: () => !this.dead && document.body.contains(cv), setOrtho: () => this.setOrtho(!this.ortho), frameAll: () => this.zoomExtents(), frameSel: () => this.zoomExtents() });
    // 조명
    S.add(new THREE.HemisphereLight("#ffffff", "#3a3d48", 1.4));
    const sun = (this.sun = new THREE.DirectionalLight("#ffffff", 1.6)); sun.position.set(-20, -30, 40); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 }); S.add(sun);
    // 바닥 · 격자 · 축
    const ground = (this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.25 }))); ground.receiveShadow = true; ground.position.z = -0.004; S.add(ground);
    const grid = new THREE.GridHelper(200, 200, "#2a2d38", "#1d2029"); grid.rotation.x = Math.PI / 2; grid.position.z = -0.006; S.add(grid);
    const grid5 = new THREE.GridHelper(200, 40, "#30344a", "#262a36"); grid5.rotation.x = Math.PI / 2; grid5.position.z = -0.005; S.add(grid5);
    const axis = (a, b, c) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), new THREE.LineBasicMaterial({ color: c })); S.add(l); };
    axis([0, 0, 0.001], [100, 0, 0.001], "#e5545e"); axis([0, 0, 0.001], [0, 100, 0.001], "#4fc47e"); axis([0, 0, 0], [0, 0, 100], "#5a8cff");
    axis([0, 0, 0.001], [-100, 0, 0.001], "#5a2a2e"); axis([0, 0, 0.001], [0, -100, 0.001], "#244a33");
    this.root = new THREE.Group(); S.add(this.root);
    this.over = new THREE.Group(); S.add(this.over); // 도구 미리보기
    this.dimG = new THREE.Group(); S.add(this.dimG);
    this.snapDot = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: "#5fd69a", depthTest: false })); this.snapDot.renderOrder = 999; this.snapDot.visible = false; S.add(this.snapDot);
    this.ray = new THREE.Raycaster(); this.ray.params.Line.threshold = 0.05;
    this.labels = document.createElement("div"); this.labels.className = "cad-labels"; host.appendChild(this.labels);
    this.labels.addEventListener("pointerdown", (e) => { const el = e.target.closest(".cad-lb.meas"); if (!el || !el.dataset.mid) return; e.preventDefault(); e.stopPropagation(); this.measDel(el.dataset.mid); });
    this.tip = document.createElement("div"); this.tip.className = "cad-tip"; host.appendChild(this.tip);
    this.rebuild(); this.bind(); this.resize();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    let seenVer = matVer;
    const loop = () => { if (this.dead) return; this.raf = requestAnimationFrame(loop); if (!this.canvas.isConnected) return; this.ctl.update(); if (seenVer !== matVer) { seenVer = matVer; this.rebuild(); } this.frame(); this.drawLabels(); if (this.opts.onFrame) this.opts.onFrame(); };
    this.keymap = (() => { try { return localStorage.getItem("hfCadKeys") || "blender"; } catch { return "blender"; } })();
    this.lookInit();
    loop();
    if (this.m.ents.length) setTimeout(() => this.zoomExtents(), 30);
  }
  dispose() { this.dead = true; cancelAnimationFrame(this.raf); try { this.ro.disconnect(); } catch {} this.r.dispose(); this.unbind && this.unbind(); this.navOff && this.navOff(); }
  resize() {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600;
    this.r.setSize(w, h, false); this.canvas.style.width = w + "px"; this.canvas.style.height = h + "px";
    this.pcam.aspect = w / h; this.pcam.updateProjectionMatrix();
    const k = this.ocam.top; this.ocam.left = -k * (w / h); this.ocam.right = k * (w / h); this.ocam.updateProjectionMatrix();
    if (this.composer) { this.composer.setSize(w, h); if (this.ao && this.ao.setSize) this.ao.setSize(w, h); }
    if (this.pt && this.pt.tracer) this.pt.tracer.updateCamera();
    if (this.camView) { const e = this.ent(this.camView); if (e) { const keep = this.pcam.position.clone(), q = this.pcam.quaternion.clone(); this.camGate = this.camApply(e, this.pcam, w, h); this.pcam.position.copy(keep); this.pcam.quaternion.copy(q); this.camGateEl(true); } }
  }
  // ---------- 모델 변경 ----------
  push() { this.undoS.push(JSON.stringify(this.m)); if (this.undoS.length > 80) this.undoS.shift(); this.redoS = []; }
  changed(noRebuild) { if (this.rfDirty) this.rfDirty(); if (!noRebuild) this.rebuild(); if (this.em) { const e = this.ent(this.em.id); if (!e || e.type !== "mesh") this.editExit(); else this.emDraw(); } this.opts.onChange && this.opts.onChange(this.m); this.emitSel(); }
  undo() { if (!this.undoS.length) return; this.redoS.push(JSON.stringify(this.m)); this.m = JSON.parse(this.undoS.pop()); this.sel = new Set([...this.sel].filter((id) => this.ent(id))); this.changed(); }
  redo() { if (!this.redoS.length) return; this.undoS.push(JSON.stringify(this.m)); this.m = JSON.parse(this.redoS.pop()); this.changed(); }
  ent(id) { return this.m.ents.find((e) => e.id === id); }
  // (x,y) 아래에서 가장 높은 받침 면(세트 · 무대 윗면). 없으면 바닥 0
  surfaceZ(x, y, exclude) {
    let z = 0;
    for (const e of this.m.ents) {
      if (exclude && exclude.has(e.id)) continue;
      if (!SUPPORT.has(e.type) || !this.layerVis(e.layer)) continue;
      if (e.type === "prism" && !(e.p.h > 0.5)) continue;
      if (inPoly(x, y, footprint(e))) z = Math.max(z, zRange(e)[1]);
    }
    return Math.round(z);
  }
  // 바닥에 붙이기: 바닥형 부재는 아래 받침 면 위에 놓는다
  settle(e, exclude) { if (this.floorSnap !== false && GROUNDED.has(e.type) && this.axis !== "z") e.z = this.surfaceZ(e.x, e.y, exclude || new Set([e.id])); }
  layerVis(name) { const l = this.m.layers.find((x) => x.name === name); return !l || l.vis !== false; }
  add(type, at, p, extra) {
    const T = TYPES[type]; const e = Object.assign({ id: uid(), type, name: T.ko, layer: T.layer, mat: T.mat, x: 0, y: 0, z: 0, rz: 0, p: Object.assign(clone(T.def), p || {}) }, at || {}, extra || {});
    if (!this.m.layers.some((l) => l.name === e.layer)) this.m.layers.push({ name: e.layer, vis: true });
    this.m.ents.push(e); return e;
  }
  rebuild() {
    CUSTOM = this.m.mats = this.m.mats || {};
    this.root.clear(); this.groups = {}; this.faceMe = [];
    for (const e of this.m.ents) {
      if (!this.layerVis(e.layer) || e.hidden) continue;
      const g = build(e, this.sel.has(e.id)); this.groups[e.id] = g; this.root.add(g);
      g.traverse((o) => { if (o.userData.faceMe) this.faceMe.push(o); });
      if (this.section) g.traverse((o) => { if (o.material && !Array.isArray(o.material)) { o.material = o.material.clone(); o.material.clippingPlanes = [this.section.plane]; } });
    }
    this.buildDims();
    this.selBoxes();
    this.screenMarks();
  }
  // 스크린(LED·투사 면)으로 쓰는 부재: 청록 테두리 + 'SCREEN' 표시 — 어디에 영상이 얹히는지 한눈에
  isScreenEnt(e) { return e.screen === true || (e.screen !== false && (e.mat === "led" || e.type === "led" || (e.type === "ref" && (e.p || {}).node != null && LED_RE.test(e.name || "")))); }
  screenMarks() {
    this.scrLabels = [];
    if (this.scrG) { this.scene.remove(this.scrG); this.scrG.traverse((o) => o.geometry && o.geometry.dispose()); }
    const G = (this.scrG = new THREE.Group()); G.renderOrder = 998;
    const mat = new THREE.LineBasicMaterial({ color: 0x3ee6d0, transparent: true, opacity: 0.95, depthTest: false });
    for (const e of this.m.ents) {
      if (!this.isScreenEnt(e)) continue; const g = this.groups[e.id]; if (!g) continue;
      const b = new THREE.Box3().setFromObject(g); if (b.isEmpty()) continue;
      const sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      const ln = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sz.x + 0.02, sz.y + 0.02, sz.z + 0.02)), mat); ln.position.copy(c); ln.renderOrder = 998; G.add(ln);
      this.scrLabels.push({ pos: new THREE.Vector3(c.x, c.y, b.max.z + 0.05), text: "SCREEN" + (e.screen === true ? "" : " · 자동") });
    }
    this.scene.add(G);
  }
  // 고른 부재 표시: 색 입히기에 더해 테두리 상자(항상 위에 보이게)로 정확히 — 가져온 모델·어두운 재질도 잘 보이게
  selBoxes() {
    if (this.selGroup) { this.scene.remove(this.selGroup); this.selGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    const sg = (this.selGroup = new THREE.Group()); sg.userData.helper = true; this.scene.add(sg);
    for (const id of this.sel) {
      const g = this.groups[id]; if (!g) continue;
      g.updateMatrixWorld(true);
      const b = new THREE.Box3();
      g.traverse((o) => { if (o.isMesh && !o.userData.helper && !o.userData.faceMe) b.expandByObject(o); });
      if (b.isEmpty()) b.setFromObject(g);
      if (b.isEmpty()) continue;
      const pad = Math.max(0.02, b.getSize(new THREE.Vector3()).length() * 0.01); b.expandByScalar(pad);
      const h = new THREE.Box3Helper(b, 0x8b9bff); h.material.depthTest = false; h.material.transparent = true; h.material.opacity = 0.95; h.renderOrder = 999; h.userData.helper = true; sg.add(h);
    }
  }
  buildDims() {
    this.dimG.clear(); this.dimLabels = [];
    const mt = new THREE.LineBasicMaterial({ color: "#aeb8ff", depthTest: false }), gm = new THREE.LineDashedMaterial({ color: "#f2b14c", dashSize: 0.15, gapSize: 0.1, depthTest: false });
    for (const d of this.m.dims || []) {
      const a = new THREE.Vector3(...d.a).multiplyScalar(MM), b = new THREE.Vector3(...d.b).multiplyScalar(MM), o = new THREE.Vector3(...(d.o || [0, 0, 0])).multiplyScalar(MM);
      const a2 = a.clone().add(o), b2 = b.clone().add(o);
      const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([a, a2, b, b2, a2, b2]), mt); l.renderOrder = 998; this.dimG.add(l);
      this.dimLabels.push({ pos: a2.clone().add(b2).multiplyScalar(0.5), text: fmt(new THREE.Vector3(...d.a).distanceTo(new THREE.Vector3(...d.b))), id: d.id });
    }
    // 줄자로 잰 값: 지울 때까지 남는다 (라벨의 ✕로 하나씩, 위 막대에서 모두 지우기)
    const mm = new THREE.LineBasicMaterial({ color: "#ffb347", depthTest: false });
    for (const d of this.m.meas || []) {
      const A = new THREE.Vector3(...d.a), B = new THREE.Vector3(...d.b), a = A.clone().multiplyScalar(MM), b = B.clone().multiplyScalar(MM);
      const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([a, b]), mm); l.renderOrder = 999; this.dimG.add(l);
      const pt = new THREE.Points(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.PointsMaterial({ color: "#ffb347", size: 7, sizeAttenuation: false, depthTest: false })); pt.renderOrder = 999; this.dimG.add(pt);
      const dv = B.clone().sub(A), parts = [["X", dv.x], ["Y", dv.y], ["Z", dv.z]].filter(([, v]) => Math.abs(v) >= 1);
      this.dimLabels.push({ pos: a.clone().add(b).multiplyScalar(0.5), text: fmt(A.distanceTo(B)) + (parts.length > 1 ? "  (" + parts.map(([k, v]) => k + " " + fmt(Math.abs(v))).join(" · ") + ")" : ""), id: d.id, meas: true });
    }
    for (const g of this.m.guides || []) {
      const a = new THREE.Vector3(...g.a).multiplyScalar(MM), b = new THREE.Vector3(...g.b).multiplyScalar(MM);
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), gm); l.computeLineDistances(); l.renderOrder = 997; this.dimG.add(l);
    }
  }
  drawLabels() {
    // 화면 위 글자(치수 · 실시간 길이) — 스타일 속성을 HTML에 쓰지 않고 요소에 직접 넣는다(보안 정책)
    const w = this.host.clientWidth, h = this.host.clientHeight, items = [];
    const put = (v, text, cls) => { const p = v.clone().project(this.cam); if (p.z > 1 || p.z < -1) return; items.push([((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h, text, cls || "cad-lb"]); };
    for (const l of this.dimLabels || []) { put(l.pos, l.meas ? "📏 " + l.text + "  ✕" : l.text, l.meas ? "cad-lb meas" : "cad-lb"); if (l.meas && items.length) items[items.length - 1][4] = l.id; }
    if (this.liveLabel) put(this.liveLabel.pos, this.liveLabel.text, "cad-lb live");
    if (this.showScreens !== false) for (const l of this.scrLabels || []) put(l.pos, l.text, "cad-lb scr");
    const pool = this.labels.children;
    while (pool.length < items.length) this.labels.appendChild(document.createElement("span"));
    for (let i = 0; i < pool.length; i++) {
      const el = pool[i], it = items[i];
      if (!it) { el.hidden = true; continue; }
      el.hidden = false; if (el.className !== it[3]) el.className = it[3]; if (el.textContent !== it[2]) el.textContent = it[2]; el.dataset.mid = it[4] || "";
      el.style.left = it[0].toFixed(0) + "px"; el.style.top = it[1].toFixed(0) + "px";
    }
  }
  // ---------- 화면 → 모델 좌표 ----------
  ndc(ev) { const r = this.canvas.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); }
  pick(ev) {
    this.ray.setFromCamera(this.ndc(ev), this.cam);
    const hits = this.ray.intersectObjects(this.root.children, true).filter((h) => !h.object.userData.edge && h.object.type !== "LineSegments");
    for (const h of hits) { let o = h.object; while (o && !o.userData.id) o = o.parent; if (o) { const e = this.ent(o.userData.id); if (e && e.locked && !this.pickLocked) continue; return { id: o.userData.id, hit: h, obj: h.object }; } }
    return null;
  }
  planePoint(ev, plane) { this.ray.setFromCamera(this.ndc(ev), this.cam); const v = new THREE.Vector3(); return this.ray.ray.intersectPlane(plane || new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), v) ? v : null; }
  // 스냅할 점들 (모든 부재 윤곽의 꼭짓점 · 변 가운데 — 아래 · 위)
  snapPts() {
    if (this._sp && this._spv === this.undoS.length + ":" + this.m.ents.length) return this._sp;
    const pts = [];
    for (const e of this.m.ents) {
      if (!this.layerVis(e.layer)) continue;
      const fp = footprint(e), [z0, z1] = zRange(e);
      fp.forEach((q, i) => { const r = fp[(i + 1) % fp.length]; for (const z of [z0, z1]) { pts.push({ v: [q[0], q[1], z], k: "end" }); if (fp.length <= 8) pts.push({ v: [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2, z], k: "mid" }); } });
    }
    for (const d of this.m.guides || []) pts.push({ v: d.a, k: "end" }, { v: d.b, k: "end" });
    this._spv = this.undoS.length + ":" + this.m.ents.length; return (this._sp = pts);
  }
  // 마우스 위치의 3D 점(mm): 스냅 점 → 부재 면 → 기준 평면 → 바닥, 격자 스냅
  pointer(ev, plane) {
    const r = this.canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    this.snapDot.visible = false; this.snapKind = "";
    if (this.snapOn) {
      let best = null, bd = 14;
      for (const s of this.snapPts()) { const p = new THREE.Vector3(s.v[0] * MM, s.v[1] * MM, s.v[2] * MM).project(this.cam); if (p.z > 1) continue; const dx = ((p.x + 1) / 2) * r.width - mx, dy = ((1 - p.y) / 2) * r.height - my, dd = Math.hypot(dx, dy); if (dd < bd) { bd = dd; best = s; } }
      if (best) { this.showSnap(best.v, best.k === "mid" ? "#5ac8ff" : "#5fd69a"); this.snapKind = best.k === "mid" ? "가운데점" : "끝점"; return new THREE.Vector3(...best.v); }
    }
    let v = null;
    if (plane) v = this.planePoint(ev, plane);
    if (!v) { const h = this.pick(ev); if (h && h.hit.face) { const n = h.hit.face.normal.clone().transformDirection(h.obj.matrixWorld); if (Math.abs(n.z) > 0.9) { v = h.hit.point.clone(); this.snapKind = "면 위"; } } }
    if (!v) v = this.planePoint(ev);
    if (!v) return null;
    const mm = v.multiplyScalar(1 / MM), g = this.snapOn ? this.grid : 1;
    mm.x = Math.round(mm.x / g) * g; mm.y = Math.round(mm.y / g) * g; mm.z = Math.round(mm.z);
    return mm;
  }
  showSnap(v, c) { this.snapDot.visible = true; this.snapDot.position.set(v[0] * MM, v[1] * MM, v[2] * MM); this.snapDot.material.color.set(c); const d = this.cam.position.distanceTo(this.snapDot.position); this.snapDot.scale.setScalar(this.ortho ? 0.06 / this.cam.zoom * 4 : d * 0.006); }
  lockAxis(from, to) {
    // 축 고정(방향키) 또는 축 근처면 자동으로 맞춤
    const d = to.clone().sub(from);
    if (this.axis === "x") return new THREE.Vector3(to.x, from.y, from.z);
    if (this.axis === "y") return new THREE.Vector3(from.x, to.y, from.z);
    if (this.axis === "z") return new THREE.Vector3(from.x, from.y, to.z);
    const L = Math.hypot(d.x, d.y); if (L > 1) { const a = Math.abs(Math.atan2(d.y, d.x)) * R2D; if (a < 4 || a > 176) { this.snapKind = this.snapKind || "X축"; return new THREE.Vector3(to.x, from.y, to.z); } if (Math.abs(a - 90) < 4) { this.snapKind = this.snapKind || "Y축"; return new THREE.Vector3(from.x, to.y, to.z); } }
    return to;
  }
  // ---------- 미리보기 ----------
  clearOver() { this.over.clear(); this.liveLabel = null; }
  lineOver(pts, color, closed) {
    const v = pts.map((p) => new THREE.Vector3(p.x * MM, p.y * MM, p.z * MM + 0.004)); if (closed && v.length > 2) v.push(v[0]);
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: color || "#8b9bff", depthTest: false })); l.renderOrder = 996; this.over.add(l);
  }
  boxOver(e) { const g = build(e, true); g.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; } }); this.over.add(g); }
  // ---------- 선택 ----------
  setSel(ids, add) {
    if (!add) this.sel.clear();
    for (const id of ids) { if (add && this.sel.has(id)) this.sel.delete(id); else this.sel.add(id); }
    this.rebuild(); this.emitSel();
  }
  emitSel() { if (this.rf) { this.rf.idleAt = performance.now(); this.rf.n = 0; } this.opts.onSelect && this.opts.onSelect([...this.sel].map((id) => this.ent(id)).filter(Boolean)); if (this.gizmoSync && !this.gz) this.gizmoSync(); }
  selected() { return [...this.sel].map((id) => this.ent(id)).filter(Boolean); }
  del() { if (!this.sel.size) return; this.push(); this.m.ents = this.m.ents.filter((e) => !this.sel.has(e.id)); this.sel.clear(); this.changed(); }
  copySel() { this.clip = this.selected().map(clone); }
  paste() {
    if (!this.clip || !this.clip.length) return; this.push();
    const ids = this.clip.map((e) => { const n = Object.assign(clone(e), { id: uid(), x: e.x + 1000, y: e.y + 1000 }); this.m.ents.push(n); return n.id; });
    this.sel = new Set(ids); this.changed();
  }
  group() { /* 그룹: 이름 붙이기 — 같은 그룹 id 로 묶어 함께 고름 */ const s = this.selected(); if (s.length < 2) return; this.push(); const gid = "g" + uid(); s.forEach((e) => (e.g = gid)); this.changed(); }
  ungroup() { const s = this.selected(); if (!s.length) return; this.push(); s.forEach((e) => delete e.g); this.changed(); }
  // ---------- 도구 ----------
  setTool(t) {
    this.tool = t; this.st = null; this.axis = null; this.clearOver(); this.snapDot.visible = false;
    this.ctl.mouseButtons.LEFT = t === "orbit" ? THREE.MOUSE.ROTATE : t === "pan" ? THREE.MOUSE.PAN : null;
    this.canvas.style.cursor = t === "select" ? "default" : t === "orbit" || t === "pan" ? "grab" : "crosshair";
    this.hint(); this.opts.onTool && this.opts.onTool(t); if (this.gizmoSync) this.gizmoSync();
  }
  hint(extra) {
    const H = {
      select: "클릭으로 고르기 · Shift로 더하기/빼기 · 빈 곳 끌기로 여러 개 · Delete 지우기 · 더블클릭은 밀고 당기기",
      line: "점을 차례로 클릭 · 첫 점을 다시 누르면 면이 됩니다 · 길이를 입력하고 Enter · Esc 끝내기 · 방향키로 축 고정",
      rect: "첫 모서리 클릭 → 반대 모서리 클릭 · 가로,세로 입력 후 Enter (예: 12000,8000)",
      circle: "가운데 클릭 → 반지름 클릭 · 반지름 입력 후 Enter",
      push: "면을 누르고 끌어 올리거나 밀기 · 거리 입력 후 Enter (예: 1200)",
      move: "고른 것을 누르고 옮길 곳 클릭 · Ctrl을 누르고 하면 복사 · 거리 입력 후 Enter · 방향키로 축 고정",
      rotate: "고른 뒤 회전 중심 클릭 → 각도 정하기(15° 단위) · 각도 입력 후 Enter",
      scale: "고른 뒤 끌어서 크기 조절 · 배율 입력 후 Enter (예: 1.5)",
      offset: "면(납작한 면이나 윗면)을 고르고 안·밖으로 끌기 · 거리 입력 후 Enter",
      tape: "두 점을 클릭해 길이 재기 · Ctrl을 누르면 안내선을 남김",
      dim: "두 점 클릭 → 치수선 위치 클릭",
      erase: "지울 부재를 클릭",
      paint: "재질을 고르고 부재를 클릭",
      orbit: "끌어서 돌려 보기 · 가운데 버튼으로도 됩니다",
      pan: "끌어서 화면 옮기기 · 오른쪽 버튼으로도 됩니다",
      place: "놓을 곳 클릭 · Esc 취소",
    };
    this.tip.textContent = (extra ? extra + " · " : "") + (H[this.tool] || "") + (this.snapKind ? " · 스냅: " + this.snapKind : "") + (this.axis ? " · " + this.axis.toUpperCase() + "축 고정" : "");
  }
  place(type, p, extra) { this.setTool("place"); this.st = { type, p: p || {}, extra: extra || {} }; }
  // VCB 값 적용
  vcb(text) {
    const v = String(text).split(/[,\s×x*]+/).map((x) => parseFloat(x.replace(/[^0-9.\-]/g, ""))).filter((x) => Number.isFinite(x));
    if (!v.length) return false;
    const st = this.st, t = this.tool;
    if (t === "rect" && st && st.a) { const w = v[0], d = v[1] == null ? v[0] : v[1], sx = Math.sign(st.cur ? st.cur.x - st.a.x : 1) || 1, sy = Math.sign(st.cur ? st.cur.y - st.a.y : 1) || 1; this.finishRect(st.a, new THREE.Vector3(st.a.x + sx * w, st.a.y + sy * d, st.a.z)); return true; }
    if (t === "circle" && st && st.c) { this.finishCircle(st.c, v[0]); return true; }
    if (t === "line" && st && st.pts.length) { const a = st.pts[st.pts.length - 1], dir = (st.cur ? st.cur.clone().sub(a) : new THREE.Vector3(1, 0, 0)).normalize(); this.lineAdd(a.clone().add(dir.multiplyScalar(v[0]))); return true; }
    if (t === "push" && (st || this.lastPush)) { const s = st || this.lastPush; this.applyPush(s, v[0] * (s.sign || 1), true); this.st = null; this.clearOver(); return true; }
    if (t === "move" && st && st.from) { const dir = (st.cur ? st.cur.clone().sub(st.from) : new THREE.Vector3(1, 0, 0)); if (dir.length() < 1) dir.set(1, 0, 0); dir.normalize(); this.finishMove(st.from.clone().add(dir.multiplyScalar(v[0])), st.copy); return true; }
    if (t === "rotate" && st && st.c) { this.finishRotate(v[0]); return true; }
    if (t === "scale" && this.sel.size) { this.applyScale(v[0]); return true; }
    if (t === "offset" && st && st.id) { this.finishOffset(v[0] * (st.sign || -1)); return true; }
    // 아무 도구도 아니면: 고른 부재의 가로·세로·높이
    const s = this.selected(); if (s.length === 1 && v.length >= 1) { this.push(); const e = s[0]; if ("w" in e.p) e.p.w = v[0]; if (v[1] != null && "d" in e.p) e.p.d = v[1]; if (v[2] != null && "h" in e.p) e.p.h = v[2]; this.changed(); return true; }
    return false;
  }
  // ----- 사각형 · 원 · 선 -----
  finishRect(a, b) {
    this.push();
    const w = Math.abs(b.x - a.x), d = Math.abs(b.y - a.y); if (w < 1 || d < 1) return;
    const e = this.add("prism", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: a.z }, { pts: [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], h: 0 }, { name: "사각형 면", mat: "white" });
    this.st = null; this.clearOver(); this.sel = new Set([e.id]); this.changed();
  }
  finishCircle(c, r) {
    if (r < 1) return; this.push();
    const pts = Array.from({ length: 48 }, (_, i) => [Math.round(Math.cos((i / 48) * Math.PI * 2) * r), Math.round(Math.sin((i / 48) * Math.PI * 2) * r)]);
    const e = this.add("prism", { x: c.x, y: c.y, z: c.z }, { pts, h: 0 }, { name: "원 면" }); e.circle = r;
    this.st = null; this.clearOver(); this.sel = new Set([e.id]); this.changed();
  }
  lineAdd(p) {
    const st = this.st || (this.st = { pts: [] });
    if (st.pts.length > 2 && p.distanceTo(st.pts[0]) < 20) return this.finishLine(true);
    st.pts.push(p.clone()); this.drawLineOver();
  }
  finishLine(close) {
    const st = this.st; if (!st || st.pts.length < 2) { this.st = null; this.clearOver(); return; }
    this.push();
    const z = st.pts[0].z, flat = st.pts.every((p) => Math.abs(p.z - z) < 1);
    const cx = st.pts.reduce((a, p) => a + p.x, 0) / st.pts.length, cy = st.pts.reduce((a, p) => a + p.y, 0) / st.pts.length;
    let e;
    if (close && flat && st.pts.length > 2) e = this.add("prism", { x: Math.round(cx), y: Math.round(cy), z }, { pts: st.pts.map((p) => [Math.round(p.x - cx), Math.round(p.y - cy)]), h: 0 }, { name: "면" });
    else e = this.add("line", { x: Math.round(cx), y: Math.round(cy), z: 0 }, { pts: st.pts.map((p) => [Math.round(p.x - cx), Math.round(p.y - cy), Math.round(p.z)]) }, { name: "선" });
    this.st = null; this.clearOver(); this.sel = new Set([e.id]); this.changed();
  }
  drawLineOver(cur) {
    this.clearOver(); const st = this.st; if (!st) return;
    const pts = st.pts.concat(cur ? [cur] : []); if (pts.length > 1) this.lineOver(pts, "#8b9bff");
    if (cur && st.pts.length) { const a = st.pts[st.pts.length - 1]; this.liveLabel = { pos: a.clone().add(cur).multiplyScalar(0.5 * MM), text: fmt(a.distanceTo(cur)) }; }
  }
  // ----- 밀고 당기기 -----
  facePick(ev) {
    const h = this.pick(ev); if (!h || !h.hit.face) return null;
    const e = this.ent(h.id); if (!e) return null;
    const pp = h.obj.userData.pp || (["box", "deck", "prism", "cyl"].includes(e.type) ? e.type : null); if (!pp) return null;
    const nW = h.hit.face.normal.clone().transformDirection(h.obj.matrixWorld).normalize();
    const g = this.groups[e.id], inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), nL = nW.clone().transformDirection(inv);
    let axis = null; if (Math.abs(nL.z) > 0.9) axis = nL.z > 0 ? "+z" : "-z"; else if (Math.abs(nL.x) > 0.9) axis = nL.x > 0 ? "+x" : "-x"; else if (Math.abs(nL.y) > 0.9) axis = nL.y > 0 ? "+y" : "-y";
    if (!axis) return null;
    if ((e.type === "prism" || e.type === "cyl") && axis !== "+z" && axis !== "-z") { if (e.type === "cyl") axis = "r"; else return null; }
    return { id: e.id, axis, nW, point: h.hit.point.clone().multiplyScalar(1 / MM), orig: clone(e) };
  }
  applyPush(s, dist, commit) {
    const e = this.ent(s.id); if (!e) return; const o = s.orig;
    if (commit) this.push();
    Object.assign(e, clone(o));
    const c = Math.cos((o.rz || 0) * D2R), sn = Math.sin((o.rz || 0) * D2R), p = e.p;
    const shift = (lx, ly) => { e.x = Math.round(o.x + lx * c - ly * sn); e.y = Math.round(o.y + lx * sn + ly * c); };
    if (s.axis === "+z") { if (e.type === "prism") p.h = Math.max(0, (o.p.h || 0) + dist); else p.h = Math.max(1, o.p.h + dist); }
    else if (s.axis === "-z") { const nh = Math.max(e.type === "prism" ? 0 : 1, (o.p.h || 0) + dist); e.z = o.z - (nh - (o.p.h || 0)); p.h = nh; }
    else if (s.axis === "r") p.r = Math.max(1, o.p.r + dist);
    else { const k = s.axis[1], sg = s.axis[0] === "+" ? 1 : -1, key = k === "x" ? "w" : "d", nv = Math.max(1, o.p[key] + dist); p[key] = nv; const dd = (nv - o.p[key]) / 2 * sg; if (k === "x") shift(dd, 0); else shift(0, dd); }
    if (commit) { this.lastPush = { id: s.id, axis: s.axis, orig: clone(e), sign: 1 }; this.changed(); } else this.rebuild();
  }
  // ----- 이동 · 회전 · 크기 · 오프셋 -----
  finishMove(to, copy) {
    const st = this.st; const d = to.clone().sub(st.from);
    this.push();
    let ids = [...this.sel];
    if (copy) { ids = this.selected().map((e) => { const n = Object.assign(clone(e), { id: uid() }); this.m.ents.push(n); return n.id; }); }
    const ex = new Set(ids);
    for (const id of ids) { const e = this.ent(id); e.x = Math.round(e.x + d.x); e.y = Math.round(e.y + d.y); e.z = Math.round(e.z + d.z); this.settle(e, ex); }
    this.sel = new Set(ids); this.st = null; this.clearOver(); this.changed();
  }
  finishRotate(deg) {
    const st = this.st; this.push();
    const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R);
    for (const e of this.selected()) { const dx = e.x - st.c.x, dy = e.y - st.c.y; e.x = Math.round(st.c.x + dx * c - dy * s); e.y = Math.round(st.c.y + dx * s + dy * c); e.rz = ((e.rz || 0) + deg) % 360; }
    this.st = null; this.clearOver(); this.changed();
  }
  applyScale(k) {
    if (!(k > 0)) return; this.push();
    for (const e of this.selected()) {
      const p = e.p;
      for (const key of ["w", "d", "h", "r", "len", "size"]) if (typeof p[key] === "number") p[key] = Math.round(p[key] * k);
      if (p.pts) p.pts = p.pts.map((q) => q.map((v, i) => (i < 2 ? Math.round(v * k) : v)));
      if (e.type === "led") { p.cols = Math.max(1, Math.round(p.cols * k)); p.rows = Math.max(1, Math.round(p.rows * k)); }
      if (e.type === "seats") { p.rows = Math.max(1, Math.round(p.rows * k)); p.cols = Math.max(1, Math.round(p.cols * k)); }
    }
    this.st = null; this.clearOver(); this.changed();
  }
  finishOffset(d) {
    const e = this.ent(this.st.id); if (!e) return; this.push();
    let pts = e.type === "prism" ? e.p.pts : footprint(Object.assign({}, e, { x: 0, y: 0, rz: 0 }));
    const np = polyOffset(pts, d);
    const z = e.type === "prism" ? e.z + (e.p.h || 0) : zRange(e)[1];
    const n = this.add("prism", { x: e.x, y: e.y, z, rz: e.rz || 0 }, { pts: np, h: 0 }, { name: "오프셋 면", layer: e.layer, mat: e.mat });
    this.st = null; this.clearOver(); this.sel = new Set([n.id]); this.changed();
  }
  // ---------- 마우스 ----------
  bind() {
    const cv = this.canvas;
    const down = (ev) => {
      if (this.modal) { ev.preventDefault(); ev.stopPropagation(); this.modalEnd(ev.button === 0); return; }
      if (ev.button !== 0 || ev.altKey) return; // Alt + 왼쪽은 화면 돌리기
      cv.focus();
      if (this.pt && this.pt.on) return;
      if (this.tc && this.tc.axis && this.tc.object) return; // 기즈모 손잡이를 잡았을 때
      const t = this.tool;
      if (t === "orbit" || t === "pan") return;
      if (t === "select" && this.em) { this.emPick(ev, ev.shiftKey); return; }
      if (t === "select") {
        const h = this.pick(ev);
        if (h) { const e = this.ent(h.id), ids = e && e.g ? this.m.ents.filter((x) => x.g === e.g).map((x) => x.id) : [h.id]; this.setSel(ids, ev.shiftKey); this.drag = { start: ev, moved: false, sel: true, from: this.pointer(ev), ids }; }
        else { this.drag = { start: ev, box: true }; if (!ev.shiftKey) this.setSel([]); }
        return;
      }
      const p = this.pointer(ev, this.st && this.st.plane);
      if (t === "place") { if (!p) return; this.push(); const e = this.add(this.st.type, { x: p.x, y: p.y, z: this.st.type === "light" || this.st.type === "speaker" ? Math.max(p.z, 6500) : this.st.type === "cam" ? p.z + 1600 : this.st.type === "drape" && this.st.p.kind === "border" ? Math.max(p.z, 6000) : p.z }, this.st.p, this.st.extra); if (e.type !== "cam") this.settle(e); this.sel = new Set([e.id]); this.changed(); if (!ev.shiftKey) this.setTool("select"); return; }
      if (t === "rect") { if (!p) return; if (!this.st) { this.st = { a: p, plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -p.z * MM) }; } else this.finishRect(this.st.a, p); return; }
      if (t === "circle") { if (!p) return; if (!this.st) this.st = { c: p, plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -p.z * MM) }; else this.finishCircle(this.st.c, Math.hypot(p.x - this.st.c.x, p.y - this.st.c.y)); return; }
      if (t === "line") { if (!p) return; const last = this.st && this.st.pts.length ? this.st.pts[this.st.pts.length - 1] : null; this.lineAdd(last ? this.lockAxis(last, p) : p); if (this.st) this.st.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -this.st.pts[0].z * MM); return; }
      if (t === "push") {
        if (this.st && this.st.dragging) { this.applyPush(this.st, this.st.dist || 0, true); this.st = null; this.clearOver(); return; }
        const f = this.facePick(ev); if (!f) return; this.sel = new Set([f.id]);
        // 끌기 기준: 화면에서 면 법선 방향으로 움직인 양
        const n = f.axis === "r" ? new THREE.Vector3(1, 0, 0) : f.nW;
        this.st = Object.assign(f, { dragging: true, n, sx: ev.clientX, sy: ev.clientY, dist: 0 }); return;
      }
      if (t === "move") {
        if (!this.st) { const h = this.pick(ev); if (h && !this.sel.has(h.id)) this.setSel([h.id]); if (!this.sel.size || !p) return; this.st = { from: p, copy: ev.ctrlKey || ev.metaKey, plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -p.z * MM) }; return; }
        this.finishMove(this.lockAxis(this.st.from, p), this.st.copy || ev.ctrlKey || ev.metaKey); return;
      }
      if (t === "rotate") {
        if (!this.sel.size) { const h = this.pick(ev); if (h) this.setSel([h.id]); return; }
        if (!this.st) { if (p) this.st = { c: p }; return; }
        if (!this.st.ref) { this.st.ref = Math.atan2(p.y - this.st.c.y, p.x - this.st.c.x); return; }
        this.finishRotate(this.st.ang || 0); return;
      }
      if (t === "scale") {
        if (!this.sel.size) { const h = this.pick(ev); if (h) this.setSel([h.id]); return; }
        if (!this.st) { const s = this.selected(), cx = s.reduce((a, e) => a + e.x, 0) / s.length, cy = s.reduce((a, e) => a + e.y, 0) / s.length; this.st = { c: new THREE.Vector3(cx, cy, 0), r0: Math.max(100, Math.hypot(p.x - cx, p.y - cy)) }; return; }
        this.applyScale(this.st.k || 1); return;
      }
      if (t === "offset") {
        if (!this.st) { const h = this.pick(ev); if (!h) return; this.setSel([h.id]); const e = this.ent(h.id); this.st = { id: h.id, start: p, sign: -1 }; return; }
        this.finishOffset(this.st.d || 0); return;
      }
      if (t === "tape" || t === "dim") {
        if (!p) return;
        if (!this.st) { this.st = { a: p }; return; }
        if (t === "tape") { const d = this.st.a.distanceTo(p); this.opts.onMeasure && this.opts.onMeasure(fmt(d)); this.push(); if (ev.ctrlKey || ev.metaKey) this.m.guides.push({ a: [this.st.a.x, this.st.a.y, this.st.a.z], b: [p.x, p.y, p.z] }); else { this.m.meas = this.m.meas || []; this.m.meas.push({ id: uid(), a: [Math.round(this.st.a.x), Math.round(this.st.a.y), Math.round(this.st.a.z)], b: [Math.round(p.x), Math.round(p.y), Math.round(p.z)] }); } this.changed(true); this.buildDims(); this.opts.onMode && this.opts.onMode(this.modeInfo()); this.st = null; this.clearOver(); return; }
        if (!this.st.b) { this.st.b = this.lockAxis(this.st.a, p); return; }
        this.push(); const o = p.clone().sub(this.st.b); const dir = this.st.b.clone().sub(this.st.a); dir.z = 0; const nrm = new THREE.Vector3(-dir.y, dir.x, 0).normalize(); const off = nrm.multiplyScalar(o.dot(nrm));
        this.m.dims.push({ id: uid(), a: [this.st.a.x, this.st.a.y, this.st.a.z], b: [this.st.b.x, this.st.b.y, this.st.b.z], o: [Math.round(off.x), Math.round(off.y), 0] });
        this.st = null; this.clearOver(); this.changed(true); this.buildDims(); return;
      }
      if (t === "erase") { const h = this.pick(ev); if (h) { this.push(); this.m.ents = this.m.ents.filter((e) => e.id !== h.id); this.sel.delete(h.id); this.changed(); } return; }
      if (t === "paint") { const h = this.pick(ev); if (h) { this.push(); const e = this.ent(h.id); e.mat = this.matPick; this.changed(); } return; }
    };
    const move = (ev) => {
      { const r0 = cv.getBoundingClientRect(); this.lastMouse = { x: ev.clientX - r0.left, y: ev.clientY - r0.top }; }
      if (this.modal) { this.modalMove(ev); return; }
      const t = this.tool;
      if (this.drag && t === "select") {
        const d = this.drag, dist = Math.hypot(ev.clientX - d.start.clientX, ev.clientY - d.start.clientY);
        if (d.box) { if (dist > 4) this.dragBox(d.start, ev); return; }
        if (d.sel && dist > 4 && d.from) { // 고른 것을 끌어서 옮기기
          const p = this.pointer(ev, new THREE.Plane(new THREE.Vector3(0, 0, 1), -d.from.z * MM)); if (!p) return;
          if (!d.moved) { this.push(); d.moved = true; d.orig = d.ids.map((id) => clone(this.ent(id))); }
          const to = this.lockAxis(d.from, p), dx = to.x - d.from.x, dy = to.y - d.from.y;
          const ex = new Set(d.ids);
          d.orig.forEach((o) => { const e = this.ent(o.id); if (e) { e.x = Math.round(o.x + dx); e.y = Math.round(o.y + dy); this.settle(e, ex); } });
          this.liveLabel = { pos: to.clone().multiplyScalar(MM), text: fmt(Math.hypot(dx, dy)) }; this.rebuild(); return;
        }
        return;
      }
      if (t === "push" && this.st && this.st.dragging) {
        // 화면에서 법선 방향 투영으로 거리 계산
        const st = this.st, g = this.groups[st.id]; if (!g) return;
        const a = st.point.clone().multiplyScalar(MM), b = a.clone().add(st.n.clone().multiplyScalar(1)), pa = a.clone().project(this.cam), pb = b.clone().project(this.cam);
        const r = this.canvas.getBoundingClientRect(), sx = ((pb.x - pa.x) / 2) * r.width, sy = (-(pb.y - pa.y) / 2) * r.height, L = Math.hypot(sx, sy) || 1;
        const dm = ((ev.clientX - st.sx) * sx + (ev.clientY - st.sy) * sy) / L / L; // m
        const g2 = this.snapOn ? this.grid : 1; st.dist = Math.round((dm / MM) / g2) * g2;
        this.applyPush(st, st.dist, false); this.liveLabel = { pos: a, text: (st.dist >= 0 ? "+" : "") + fmt(st.dist) }; this.hint(); return;
      }
      const p = this.pointer(ev, this.st && this.st.plane);
      this.hint();
      if (!p) return;
      if (t === "rect" && this.st) { this.st.cur = p; const a = this.st.a; this.clearOver(); this.lineOver([a, new THREE.Vector3(p.x, a.y, a.z), new THREE.Vector3(p.x, p.y, a.z), new THREE.Vector3(a.x, p.y, a.z)], "#8b9bff", true); this.liveLabel = { pos: new THREE.Vector3((a.x + p.x) / 2, (a.y + p.y) / 2, a.z).multiplyScalar(MM), text: fmt(Math.abs(p.x - a.x)) + " × " + fmt(Math.abs(p.y - a.y)) }; }
      else if (t === "circle" && this.st) { const c = this.st.c, r = Math.hypot(p.x - c.x, p.y - c.y); this.clearOver(); this.lineOver(Array.from({ length: 48 }, (_, i) => new THREE.Vector3(c.x + Math.cos((i / 48) * 6.283) * r, c.y + Math.sin((i / 48) * 6.283) * r, c.z)), "#8b9bff", true); this.liveLabel = { pos: c.clone().multiplyScalar(MM), text: "R " + fmt(r) }; }
      else if (t === "line" && this.st && this.st.pts.length) { const last = this.st.pts[this.st.pts.length - 1]; this.st.cur = this.lockAxis(last, p); this.drawLineOver(this.st.cur); }
      else if (t === "move" && this.st) { const to = this.lockAxis(this.st.from, p); this.st.cur = to; this.clearOver(); const d = to.clone().sub(this.st.from); for (const e of this.selected()) this.boxOver(Object.assign(clone(e), { x: e.x + d.x, y: e.y + d.y, z: e.z + d.z })); this.lineOver([this.st.from, to], "#f2b14c"); this.liveLabel = { pos: to.clone().multiplyScalar(MM), text: fmt(d.length()) + (this.st.copy || ev.ctrlKey ? " · 복사" : "") }; }
      else if (t === "rotate" && this.st) { const c = this.st.c; this.clearOver(); if (!this.st.ref) { this.lineOver([c, p], "#f2b14c"); return; } let a = (Math.atan2(p.y - c.y, p.x - c.x) - this.st.ref) * R2D; if (this.snapOn) a = Math.round(a / 15) * 15; this.st.ang = a; const cs = Math.cos(a * D2R), sn = Math.sin(a * D2R); for (const e of this.selected()) { const dx = e.x - c.x, dy = e.y - c.y; this.boxOver(Object.assign(clone(e), { x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs, rz: (e.rz || 0) + a })); } this.lineOver([c, p], "#f2b14c"); this.liveLabel = { pos: c.clone().multiplyScalar(MM), text: Math.round(a) + "°" }; }
      else if (t === "scale" && this.st) { const c = this.st.c, k = Math.max(0.05, Math.hypot(p.x - c.x, p.y - c.y) / this.st.r0); this.st.k = Math.round(k * 100) / 100; this.clearOver(); this.liveLabel = { pos: c.clone().multiplyScalar(MM), text: "× " + this.st.k }; }
      else if (t === "offset" && this.st) { const e = this.ent(this.st.id); if (!e) return; const d = Math.round(Math.hypot(p.x - this.st.start.x, p.y - this.st.start.y) / (this.snapOn ? this.grid : 1)) * (this.snapOn ? this.grid : 1); const out = Math.hypot(p.x - e.x, p.y - e.y) > Math.hypot(this.st.start.x - e.x, this.st.start.y - e.y); this.st.d = out ? d : -d; this.st.sign = out ? 1 : -1; this.clearOver(); const pts = polyOffset(e.type === "prism" ? e.p.pts : footprint(Object.assign({}, e, { x: 0, y: 0, rz: 0 })), this.st.d); const c = Math.cos((e.rz || 0) * D2R), s = Math.sin((e.rz || 0) * D2R), z = e.type === "prism" ? e.z + (e.p.h || 0) : zRange(e)[1]; this.lineOver(pts.map(([x, y]) => new THREE.Vector3(e.x + x * c - y * s, e.y + x * s + y * c, z)), "#f2b14c", true); this.liveLabel = { pos: p.clone().multiplyScalar(MM), text: (this.st.d > 0 ? "밖 " : "안 ") + fmt(Math.abs(this.st.d)) }; }
      else if ((t === "tape" || t === "dim") && this.st) { this.clearOver(); if (!this.st.b) { const b = this.lockAxis(this.st.a, p); this.lineOver([this.st.a, b], t === "tape" ? "#f2b14c" : "#aeb8ff"); this.liveLabel = { pos: this.st.a.clone().add(b).multiplyScalar(0.5 * MM), text: fmt(this.st.a.distanceTo(b)) }; } else { this.lineOver([this.st.a, this.st.b, p], "#aeb8ff"); } }
      else if (t === "place" && this.st) { this.clearOver(); this.boxOver(Object.assign({ id: "_", type: this.st.type, x: p.x, y: p.y, z: this.st.type === "light" || this.st.type === "speaker" ? Math.max(p.z, 6500) : GROUNDED.has(this.st.type) && this.floorSnap !== false ? this.surfaceZ(p.x, p.y) : p.z, rz: 0, mat: (this.st.extra && this.st.extra.mat) || TYPES[this.st.type].mat, p: Object.assign(clone(TYPES[this.st.type].def), this.st.p) }, this.st.extra)); }
      else if (t === "push" && !this.st) { const f = this.facePick(ev); this.canvas.style.cursor = f ? "ns-resize" : "crosshair"; }
    };
    const up = (ev) => {
      if (this.drag) {
        const d = this.drag; this.drag = null; this.liveLabel = null;
        if (d.box && this.boxRect) { const ids = this.inBox(this.boxRect); this.boxEl && this.boxEl.remove(); this.boxEl = null; this.boxRect = null; this.setSel(ids, ev.shiftKey); }
        if (d.moved) this.changed();
      }
    };
    const dbl = (ev) => { if (this.tool !== "select") return; const f = this.facePick(ev); if (f) { this.setTool("push"); } };
    const key = (ev) => {
      if (/INPUT|TEXTAREA|SELECT/.test((ev.target && ev.target.tagName) || "") || (ev.target && ev.target.isContentEditable)) return;
      if (!this.host.isConnected || !this.host.offsetParent) return;
      // 화면 다른 곳(채팅·문서)의 글을 고르고 있으면 복사·붙여넣기·되돌리기는 브라우저 기본 동작으로
      { const sel = window.getSelection && String(window.getSelection() || ""); if ((ev.ctrlKey || ev.metaKey) && sel && !this.hover && document.activeElement !== cv) return; }
      if ((this.keymap !== "sketchup" || this.modal) && (this.modal || document.activeElement === cv || this.hover) && (this.keymap === "c4d" ? this.c4dKey(ev) : this.blenderKey(ev))) { ev.preventDefault(); ev.stopPropagation(); return; }
      const k = ev.key, ctrl = ev.ctrlKey || ev.metaKey;
      if (ctrl && k.toLowerCase() === "z") { ev.preventDefault(); ev.shiftKey ? this.redo() : this.undo(); return; }
      if (ctrl && k.toLowerCase() === "y") { ev.preventDefault(); this.redo(); return; }
      if (ctrl && k.toLowerCase() === "c") { this.copySel(); return; }
      if (ctrl && k.toLowerCase() === "v") { ev.preventDefault(); this.paste(); return; }
      if (ctrl && k.toLowerCase() === "a") { ev.preventDefault(); this.setSel(this.m.ents.filter((e) => this.layerVis(e.layer)).map((e) => e.id)); return; }
      if (ctrl && k.toLowerCase() === "g") { ev.preventDefault(); ev.shiftKey ? this.ungroup() : this.group(); return; }
      if (k === "Escape") { if (this.tool === "line" && this.st && this.st.pts.length > 1) this.finishLine(false); else if (this.st && this.st.dragging) { const e = this.ent(this.st.id); Object.assign(e, this.st.orig); this.rebuild(); this.st = null; this.clearOver(); } else { this.st = null; this.clearOver(); this.setTool("select"); } return; }
      if (k === "Delete" || k === "Backspace") { if (this.tool === "select") { ev.preventDefault(); this.del(); } return; }
      if (k === "ArrowRight") { this.axis = this.axis === "x" ? null : "x"; this.hint(); ev.preventDefault(); return; }
      if (k === "ArrowLeft") { this.axis = this.axis === "y" ? null : "y"; this.hint(); ev.preventDefault(); return; }
      if (k === "ArrowUp") { this.axis = this.axis === "z" ? null : "z"; this.hint(); ev.preventDefault(); return; }
      if (k === "ArrowDown") { this.axis = null; this.hint(); ev.preventDefault(); return; }
      if (/^[0-9.\-]$/.test(k) && this.opts.onType) { this.opts.onType(k); ev.preventDefault(); return; }
      if (ctrl || ev.altKey) return;
      const map = { " ": "select", l: "line", r: "rect", c: "circle", p: "push", m: "move", q: "rotate", s: "scale", f: "offset", t: "tape", d: "dim", e: "erase", b: "paint", o: "orbit", h: "pan" };
      if (map[k.toLowerCase()] && (k !== " " || this.tool !== "select")) { ev.preventDefault(); this.setTool(map[k.toLowerCase()]); return; }
      if (k.toLowerCase() === "z" && ev.shiftKey) this.zoomExtents();
    };
    cv.addEventListener("pointerenter", () => (this.hover = true)); cv.addEventListener("pointerleave", () => (this.hover = false));
    cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); window.addEventListener("pointerup", up); cv.addEventListener("dblclick", dbl);
    window.addEventListener("keydown", key, true);
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    // 재질 칩을 끌어다 놓으면 놓은 자리의 부재에 입힌다
    cv.addEventListener("dragover", (e) => { if ([...(e.dataTransfer.types || [])].includes("Files")) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "copy"; this.host.classList.add("cad-dropping"); return; } if ([...(e.dataTransfer.types || [])].includes("text/hf-mat")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; const h = this.pick(e); this.canvas.style.cursor = h ? "copy" : "no-drop"; } });
    cv.addEventListener("dragleave", () => this.host.classList.remove("cad-dropping"));
    cv.addEventListener("drop", (e) => { this.host.classList.remove("cad-dropping"); if (e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); this.importDrop(e, e.dataTransfer.files); return; } const k = e.dataTransfer.getData("text/hf-mat"); if (!k) return; e.preventDefault(); this.canvas.style.cursor = "default"; if (!this.dropMat(e, k)) this.opts.onToast && this.opts.onToast("부재 위에 놓아 주세요."); });
    this.unbind = () => { window.removeEventListener("pointerup", up); window.removeEventListener("keydown", key, true); };
  }
  dragBox(a, b) {
    const r = this.canvas.getBoundingClientRect();
    if (!this.boxEl) { this.boxEl = document.createElement("div"); this.boxEl.className = "cad-box"; this.host.appendChild(this.boxEl); }
    const x1 = Math.min(a.clientX, b.clientX) - r.left, y1 = Math.min(a.clientY, b.clientY) - r.top, x2 = Math.max(a.clientX, b.clientX) - r.left, y2 = Math.max(a.clientY, b.clientY) - r.top;
    Object.assign(this.boxEl.style, { left: x1 + "px", top: y1 + "px", width: x2 - x1 + "px", height: y2 - y1 + "px" });
    this.boxRect = { x1, y1, x2, y2, w: r.width, h: r.height };
  }
  inBox(b) {
    const out = [];
    for (const e of this.m.ents) {
      if (!this.layerVis(e.layer)) continue;
      const [z0, z1] = zRange(e), pts = footprint(e).flatMap(([x, y]) => [[x, y, z0], [x, y, z1]]);
      const all = pts.every(([x, y, z]) => { const p = new THREE.Vector3(x * MM, y * MM, z * MM).project(this.cam), sx = ((p.x + 1) / 2) * b.w, sy = ((1 - p.y) / 2) * b.h; return sx >= b.x1 && sx <= b.x2 && sy >= b.y1 && sy <= b.y2; });
      if (all) out.push(e.id);
    }
    return out;
  }
  // ---------- 보기 ----------
  bounds() {
    const b = new THREE.Box3();
    for (const e of this.m.ents) { if (!this.layerVis(e.layer)) continue; const [z0, z1] = zRange(e); for (const [x, y] of footprint(e)) { b.expandByPoint(new THREE.Vector3(x * MM, y * MM, z0 * MM)); b.expandByPoint(new THREE.Vector3(x * MM, y * MM, z1 * MM)); } }
    if (b.isEmpty()) b.set(new THREE.Vector3(-6, -4, 0), new THREE.Vector3(6, 4, 3));
    return b;
  }
  fitDist(s) {
    // 화면 비율까지 따져서 모델 전체가 들어오는 거리
    const a = Math.max(0.2, (this.host.clientWidth || 1) / (this.host.clientHeight || 1)), vf = this.pcam.fov * D2R, hf = 2 * Math.atan(Math.tan(vf / 2) * a);
    return (s / 2) / Math.sin(Math.min(vf, hf) / 2) * 0.92 + 1;
  }
  zoomExtents() {
    const b = this.bounds(), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).length();
    const dir = this.cam.position.clone().sub(this.ctl.target).normalize(); if (dir.length() < 0.5) dir.set(0.5, -0.7, 0.5);
    this.ctl.target.copy(c); this.cam.position.copy(c.clone().add(dir.multiplyScalar(this.fitDist(s))));
    if (this.ortho) { this.ocam.zoom = 1; const k = s * 0.6 + 1; const a = this.host.clientWidth / this.host.clientHeight; Object.assign(this.ocam, { left: -k * a, right: k * a, top: k, bottom: -k }); this.ocam.updateProjectionMatrix(); }
  }
  view(name) {
    const b = this.bounds(), c = b.getCenter(new THREE.Vector3()), s = this.fitDist(b.getSize(new THREE.Vector3()).length());
    const D = { top: [0, -0.0001, 1], front: [0, -1, 0.0001], back: [0, 1, 0.0001], left: [-1, 0, 0.0001], right: [1, 0, 0.0001], iso: [0.6, -0.8, 0.55] }[name] || [0.6, -0.8, 0.55];
    this.ctl.target.copy(c); this.cam.position.copy(c.clone().add(new THREE.Vector3(...D).normalize().multiplyScalar(s)));
    if (this.ortho) this.zoomExtents();
  }
  setOrtho(on) {
    this.ortho = !!on; const from = this.cam, to = on ? this.ocam : this.pcam;
    to.position.copy(from.position); to.up.set(0, 0, 1);
    this.cam = to; this.ctl.object = to; this.resize(); this.zoomExtents();
  }
  setSection(on, h) {
    if (!on) this.section = null; else this.section = { plane: new THREE.Plane(new THREE.Vector3(0, 0, -1), (h || 1500) * MM), h: h || 1500 };
    this.rebuild();
  }
  shot() { this.frame(); return this.canvas.toDataURL("image/png"); }
}

// ======================= 내보내기 =======================
function toOBJ(ed) {
  const out = ["# HYPER FLOW STAGE CAD", "o stage"], v = new THREE.Vector3();
  let base = 1;
  ed.root.updateMatrixWorld(true);
  ed.root.traverse((o) => {
    if (!o.isMesh || !o.visible || (o.material && o.material.visible === false) || o.isInstancedMesh) return;
    const g = o.geometry, pos = g.attributes.position; if (!pos) return;
    out.push("g " + (o.parent && o.parent.userData.id ? (ed.ent(o.parent.userData.id) || {}).name || "part" : "part"));
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); out.push("v " + v.x.toFixed(4) + " " + v.z.toFixed(4) + " " + (-v.y).toFixed(4)); }
    const idx = g.index ? g.index.array : Array.from({ length: pos.count }, (_, i) => i);
    for (let i = 0; i < idx.length; i += 3) out.push("f " + (idx[i] + base) + " " + (idx[i + 1] + base) + " " + (idx[i + 2] + base));
    base += pos.count;
  });
  return out.join("\n");
}
function toDXF(m) {
  const L = ["0", "SECTION", "2", "ENTITIES"];
  const poly = (pts, layer, closed) => { L.push("0", "LWPOLYLINE", "8", layer, "90", String(pts.length), "70", closed ? "1" : "0"); for (const [x, y] of pts) L.push("10", x.toFixed(1), "20", y.toFixed(1)); };
  for (const e of m.ents) { const fp = footprint(e); if (fp.length > 1) poly(fp, (e.layer || "0").replace(/\s/g, "_"), e.type !== "line"); }
  for (const d of m.dims || []) { L.push("0", "LINE", "8", "DIM", "10", String(d.a[0] + d.o[0]), "20", String(d.a[1] + d.o[1]), "11", String(d.b[0] + d.o[0]), "21", String(d.b[1] + d.o[1])); L.push("0", "TEXT", "8", "DIM", "10", String((d.a[0] + d.b[0]) / 2 + d.o[0]), "20", String((d.a[1] + d.b[1]) / 2 + d.o[1] + 150), "40", "250", "1", String(Math.round(Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1], d.b[2] - d.a[2])))); }
  L.push("0", "ENDSEC", "0", "EOF");
  return L.join("\n");
}
// 도면 시트(SVG): 평면 · 정면 · 측면 + 치수 + 타이틀 블록
function sheetSVG(m, info) {
  info = info || {};
  const ents = m.ents.filter((e) => e.type !== "person" || info.people);
  const all = ents.flatMap((e) => { const [z0, z1] = zRange(e); return footprint(e).map(([x, y]) => [x, y, z0, z1]); });
  if (!all.length) all.push([-6000, -4000, 0, 3000], [6000, 4000, 0, 3000]);
  const X0 = Math.min(...all.map((p) => p[0])), X1 = Math.max(...all.map((p) => p[0])), Y0 = Math.min(...all.map((p) => p[1])), Y1 = Math.max(...all.map((p) => p[1])), Z0 = Math.min(0, ...all.map((p) => p[2])), Z1 = Math.max(...all.map((p) => p[3]));
  const W = 1260, Hh = 891, pad = 60, colW = (W - pad * 3) / 2, rowH = (Hh - pad * 3 - 120) / 2;
  const sc = Math.min(colW / (X1 - X0 || 1), rowH / (Y1 - Y0 || 1), colW / (X1 - X0 || 1), rowH / (Z1 - Z0 || 1), (colW * 0.7) / (Y1 - Y0 || 1));
  // 시트 1px = A3 가로 420mm / 1260px → 실제 1mm 가 종이 위 sc*420/1260 mm
  const paper = sc * 420 / 1260, raw = 1 / paper, std = [10, 20, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 1000];
  const scaleTxt = "1:" + (std.find((k) => k >= raw * 0.98) || Math.round(raw));
  const o = [], ink = "#1A1C22";
  const ln = (x1, y1, x2, y2, w, c, dash) => o.push('<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + (c || ink) + '" stroke-width="' + (w || 0.8) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + "/>");
  const tx = (x, y, s, size, anchor, wt) => o.push('<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-family="Pretendard, Noto Sans KR, sans-serif" font-size="' + (size || 11) + '" font-weight="' + (wt || 400) + '" text-anchor="' + (anchor || "middle") + '" fill="' + ink + '">' + s + "</text>");
  const pg = (pts, fill, w) => o.push('<polygon points="' + pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ") + '" fill="' + (fill || "none") + '" stroke="' + ink + '" stroke-width="' + (w || 1) + '"/>');
  const dim = (x1, y1, x2, y2, label, vert) => { if (vert) { ln(x1, y1, x1, y2, 0.6); ln(x1 - 5, y1, x1 + 5, y1, 0.6); ln(x1 - 5, y2, x1 + 5, y2, 0.6); o.push('<text x="' + (x1 - 6) + '" y="' + ((y1 + y2) / 2) + '" font-family="sans-serif" font-size="10" text-anchor="middle" fill="' + ink + '" transform="rotate(-90 ' + (x1 - 6) + " " + (y1 + y2) / 2 + ')">' + label + "</text>"); } else { ln(x1, y1, x2, y1, 0.6); ln(x1, y1 - 5, x1, y1 + 5, 0.6); ln(x2, y1 - 5, x2, y1 + 5, 0.6); tx((x1 + x2) / 2, y1 - 5, label, 10); } };
  const fillOf = (e) => ({ led: "#C9D0FF", deck: "#ECEDF1", stage: "#ECEDF1", red: "#F1D9DC", person: "#E2E3E7" }[e.type === "led" ? "led" : e.type === "deck" ? "deck" : e.mat] || "none");
  o.push('<rect x="10" y="10" width="' + (W - 20) + '" height="' + (Hh - 20) + '" fill="#FAFAF7" stroke="' + ink + '" stroke-width="2"/>');
  // 평면도 (위가 무대 안쪽)
  const px = pad, py = pad + 30, P = (x, y) => [px + (x - X0) * sc, py + (Y1 - y) * sc];
  tx(px, py - 14, "평면도  PLAN  " + scaleTxt, 13, "start", 700);
  for (const e of ents) pg(footprint(e).map(([x, y]) => P(x, y)), fillOf(e), e.type === "line" ? 0.6 : 1);
  dim(P(X0, 0)[0], py + (Y1 - Y0) * sc + 22, P(X1, 0)[0], 0, Math.round(X1 - X0).toLocaleString());
  dim(px - 22, py, 0, py + (Y1 - Y0) * sc, Math.round(Y1 - Y0).toLocaleString(), true);
  // 정면도 (객석에서 봄: x → 오른쪽, z ↑)
  const fx = pad * 2 + colW, fy = pad + 30, F = (x, z) => [fx + (x - X0) * sc, fy + (Z1 - z) * sc];
  tx(fx, fy - 14, "정면도  FRONT  " + scaleTxt, 13, "start", 700);
  for (const e of ents.slice().sort((a, b) => b.y - a.y)) { const fp = footprint(e), xs = fp.map((p) => p[0]), [z0, z1] = zRange(e); if (z1 - z0 < 1) continue; pg([F(Math.min(...xs), z0), F(Math.max(...xs), z0), F(Math.max(...xs), z1), F(Math.min(...xs), z1)], fillOf(e), 0.9); }
  ln(fx - 10, F(0, 0)[1], fx + (X1 - X0) * sc + 10, F(0, 0)[1], 1.4);
  dim(fx + (X1 - X0) * sc + 26, fy, 0, F(0, Z0)[1], Math.round(Z1 - Z0).toLocaleString(), true);
  // 측면도 (오른쪽에서 봄: y → 왼쪽이 객석)
  const sx = pad, sy = pad * 2 + 30 + rowH, Sd = (y, z) => [sx + (y - Y0) * sc, sy + (Z1 - z) * sc];
  tx(sx, sy - 14, "측면도  SIDE  " + scaleTxt, 13, "start", 700);
  for (const e of ents) { const fp = footprint(e), ys = fp.map((p) => p[1]), [z0, z1] = zRange(e); if (z1 - z0 < 1) continue; pg([Sd(Math.min(...ys), z0), Sd(Math.max(...ys), z0), Sd(Math.max(...ys), z1), Sd(Math.min(...ys), z1)], fillOf(e), 0.9); }
  ln(sx - 10, Sd(0, 0)[1], sx + (Y1 - Y0) * sc + 10, Sd(0, 0)[1], 1.4);
  // 부재표 · 메모
  const nx = pad * 2 + colW, ny = sy;
  tx(nx, ny - 14, "부재표", 13, "start", 700);
  const cnt = {}; for (const e of ents) { const k = (TYPES[e.type] || {}).ko || e.type; cnt[k] = (cnt[k] || 0) + 1; }
  Object.entries(cnt).slice(0, 10).forEach(([k, n], i) => tx(nx, ny + 12 + i * 18, k + " × " + n, 11, "start"));
  ents.filter((e) => e.type === "led").slice(0, 3).forEach((e, i) => { const L = ledInfo(e.p); tx(nx + 220, ny + 12 + i * 18, (e.name || "LED") + " " + L.W.toLocaleString() + "×" + L.H.toLocaleString() + " · " + L.n + "장 · " + L.res[0] + "×" + L.res[1] + "px", 11, "start"); });
  // 타이틀 블록
  const bx = W - 360, by = Hh - 170;
  o.push('<rect x="' + bx + '" y="' + by + '" width="340" height="150" fill="none" stroke="' + ink + '" stroke-width="1.4"/>');
  for (const yy of [30, 60, 90, 120]) ln(bx, by + yy, bx + 340, by + yy, 0.8);
  ln(bx + 90, by + 30, bx + 90, by + 150, 0.8);
  tx(bx + 170, by + 21, info.company || "HYPERSTAGE", 13, "middle", 700);
  [["프로젝트", info.project || ""], ["도면명", info.title || "무대 일반도"], ["축척 · 용지", scaleTxt + " · A3"], ["날짜", new Date().toLocaleDateString("ko-KR")]].forEach(([a, b], i) => { tx(bx + 10, by + 50 + i * 30, a, 10, "start"); tx(bx + 100, by + 50 + i * 30, String(b).replace(/[<&>]/g, ""), 11, "start", 700); });
  tx(W - 30, Hh - 26, "S-01", 12, "end", 700);
  tx(30, Hh - 26, "단위 mm · STAGE CAD", 10, "start");
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + Hh + '" width="' + W + '" height="' + Hh + '">' + o.join("") + "</svg>";
}

// 무대 사양(도면 읽기 · 스케치 읽기 결과, 미터) → 부재
function fromSpec(sp) {
  const m = newModel(), M = 1000, ent = (type, at, p, extra) => { const T = TYPES[type]; const e = Object.assign({ id: uid(), type, name: T.ko, layer: T.layer, mat: T.mat, x: 0, y: 0, z: 0, rz: 0, p: Object.assign(clone(T.def), p || {}) }, at, extra || {}); m.ents.push(e); return e; };
  for (const d of sp.decks || []) {
    if (d.poly && d.poly.length >= 3) { const cx = d.poly.reduce((a, q) => a + q[0], 0) / d.poly.length, cy = d.poly.reduce((a, q) => a + q[1], 0) / d.poly.length; ent("prism", { x: cx * M, y: cy * M, z: (d.z0 || 0) * M }, { pts: d.poly.map((q) => [Math.round((q[0] - cx) * M), Math.round((q[1] - cy) * M)]), h: Math.round((d.h || 1) * M) }, { name: d.name || "무대", layer: "무대", mat: "stage" }); }
    else ent("deck", { x: (d.x || 0) * M, y: (d.y || 0) * M, z: (d.z0 || 0) * M, rz: d.rot || 0 }, { w: Math.round((d.w || 8) * M), d: Math.round((d.d || 6) * M), h: Math.round((d.h || 1) * M) }, { name: d.name || "무대" });
  }
  for (const l of sp.leds || []) { const cab = l.cab || [0.5, 0.5]; ent("led", { x: (l.x || 0) * M, y: (l.y || 0) * M, z: (l.bottom || 0) * M, rz: l.rot || 0 }, { cols: Math.max(1, Math.round((l.w || 10) / cab[0])), rows: Math.max(1, Math.round((l.h || 4) / cab[1])), pw: Math.round(cab[0] * M), ph: Math.round(cab[1] * M) }, { name: l.name || "LED" }); }
  for (const t of sp.truss || []) { const L = Math.hypot(t.x2 - t.x1, t.y2 - t.y1); ent("truss", { x: ((t.x1 + t.x2) / 2) * M, y: ((t.y1 + t.y2) / 2) * M, z: (t.z || 7) * M, rz: Math.atan2(t.y2 - t.y1, t.x2 - t.x1) * R2D }, { len: Math.round(L * M), size: Math.round((t.size || 0.4) * M) }); }
  for (const t of sp.towers || []) ent("tower", { x: t.x * M, y: t.y * M, z: 0 }, { h: Math.round((t.h || 7) * M), size: Math.round((t.size || 0.4) * M) });
  for (const w of sp.walls || []) { const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); ent("box", { x: ((w.x1 + w.x2) / 2) * M, y: ((w.y1 + w.y2) / 2) * M, z: 0, rz: Math.atan2(w.y2 - w.y1, w.x2 - w.x1) * R2D }, { w: Math.round(L * M), d: Math.round((w.t || 0.25) * M), h: Math.round((w.h || 8) * M) }, { name: "벽", layer: "기본", mat: "concrete" }); }
  for (const b of sp.seats || []) ent("seats", { x: b.x * M, y: b.y * M, z: (b.z0 || 0) * M, rz: b.rot || 0 }, { rows: b.rows || 10, cols: b.cols || 20, sp: Math.round(((b.w || 10) / (b.cols || 20)) * M), gap: Math.round(((b.d || 8) / (b.rows || 10)) * M), rake: Math.round((b.rake || 0) * M) }, { name: b.name || "객석" });
  for (const t of sp.battens || []) { const L = Math.hypot(t.x2 - t.x1, t.y2 - t.y1); ent("cyl", { x: ((t.x1 + t.x2) / 2) * M, y: ((t.y1 + t.y2) / 2) * M, z: (t.z || 8) * M }, { r: 24, h: 48 }, { name: "상부 바텐", layer: "조명", mat: "black" }); m.ents[m.ents.length - 1].type = "box"; Object.assign(m.ents[m.ents.length - 1], { rz: Math.atan2(t.y2 - t.y1, t.x2 - t.x1) * R2D, p: { w: Math.round(L * M), d: 48, h: 48 } }); }
  for (const d of sp.drapes || []) { const L = Math.hypot(d.x2 - d.x1, d.y2 - d.y1); ent("drape", { x: ((d.x1 + d.x2) / 2) * M, y: ((d.y1 + d.y2) / 2) * M, z: (d.z0 || 0) * M, rz: Math.atan2(d.y2 - d.y1, d.x2 - d.x1) * R2D }, { w: Math.round(L * M), h: Math.round(((d.z1 || 8) - (d.z0 || 0)) * M), kind: d.kind || "leg", open: d.open == null ? 1 : d.open }, { name: d.name || DRAPE_KO[d.kind] || "막" }); }
  for (const f of (sp.fixtures || []).slice(0, 60)) ent("light", { x: f.x * M, y: f.y * M, z: (f.z || 7) * M }, { kind: f.type || "spot", tilt: f.tilt || 35 });
  // 크기 비교용 사람 한 명 (무대 앞 가장자리)
  const d0 = m.ents.find((e) => e.type === "deck");
  ent("person", { x: d0 ? d0.x - 1500 : 0, y: d0 ? d0.y - d0.p.d / 2 + 800 : -1000, z: d0 ? d0.z + d0.p.h : 0 }, { h: 1700 }, { name: "사람 1.7m" });
  return m;
}

function meshBounds(p) { const v = (p && p.v) || []; if (!v.length) return [0, 0, 0, 0, 0, 0]; const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const q of v) for (let i = 0; i < 3; i++) { if (q[i] < b[i]) b[i] = q[i]; if (q[i] > b[i + 3]) b[i + 3] = q[i]; } return b; }
// =====================================================================
// 블렌더식 편집 (2026-12): 메쉬 부재 · 오브젝트/점/선/면 모드 · 기즈모(이동·회전·크기) · G/R/S/E 모달
//  · 재질 끌어다 놓기 · 고품질 보기(ACES + 환경광 + GTAO) · 경로 추적 렌더(글로벌 일루미네이션)
// 메쉬 부재: { type: "mesh", x, y, z, rz, p: { v: [[x,y,z] mm, 로컬], f: [[i,j,k,...]] }, mat }
// =====================================================================
TYPES.mesh = TYPES.mesh || { ko: "메쉬", mat: "white", layer: "기본", def: { v: [], f: [] } };
const KEYQ = (v) => v.map((x) => Math.round(x * 10)).join(",");
function meshGeo(p) {
  // 면마다 평평하게(플랫 셰이딩): 다각형을 부채꼴 삼각형으로, 삼각형 → 면 번호 표를 같이 만든다
  const pos = [], triFace = [];
  (p.f || []).forEach((f, fi) => {
    if (f.length < 3) return;
    const a = p.v[f[0]]; if (!a) return;
    for (let k = 1; k < f.length - 1; k++) { const b = p.v[f[k]], c = p.v[f[k + 1]]; if (!b || !c) continue; pos.push(a[0] * MM, a[1] * MM, a[2] * MM, b[0] * MM, b[1] * MM, b[2] * MM, c[0] * MM, c[1] * MM, c[2] * MM); triFace.push(fi); }
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  geo.userData.triFace = triFace; return geo;
}
function meshEdges(p) { const set = new Map(); (p.f || []).forEach((f) => f.forEach((a, i) => { const b = f[(i + 1) % f.length], k = a < b ? a + "-" + b : b + "-" + a; if (!set.has(k)) set.set(k, [Math.min(a, b), Math.max(a, b)]); })); return [...set.values()]; }
function buildMesh(g, e, sel) {
  const p = e.p || {}, mat = e.mat || "white", geo = meshGeo(p);
  const m = new THREE.Mesh(geo, material(mat, sel, true)); m.castShadow = m.receiveShadow = true; m.userData.mesh = true; g.add(m);
  const pts = []; for (const [a, b] of meshEdges(p)) { const A = p.v[a], B = p.v[b]; if (A && B) pts.push(new THREE.Vector3(A[0] * MM, A[1] * MM, A[2] * MM), new THREE.Vector3(B[0] * MM, B[1] * MM, B[2] * MM)); }
  const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), sel ? EDGE_SEL : isDark(mat) ? EDGE_LIGHT : EDGE); l.userData.edge = true; g.add(l);
}
// 지금 모양(부재)을 메쉬로: 삼각형을 모아 같은 평면에 붙은 것끼리 다각형 면으로 묶는다
function entToMesh(e) {
  const g = build(Object.assign(clone(e), { x: 0, y: 0, z: 0, rz: 0 }), false); g.updateMatrixWorld(true);
  const V = [], VI = new Map(), tris = [];
  const vid = (x, y, z) => { const k = KEYQ([x, y, z]); if (VI.has(k)) return VI.get(k); V.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(z * 10) / 10]); VI.set(k, V.length - 1); return V.length - 1; };
  let instanced = false;
  g.traverse((o) => {
    if (o.isInstancedMesh) { instanced = true; return; }
    if (!o.isMesh || o.userData.hit || !o.geometry || !o.visible) return;
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = geo.getAttribute("position"); if (!P) return;
    const v = new THREE.Vector3();
    for (let i = 0; i + 2 < P.count; i += 3) { const t = []; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(P, i + j).applyMatrix4(o.matrixWorld).multiplyScalar(1 / MM); t.push(vid(v.x, v.y, v.z)); } if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(t); }
  });
  if (instanced) throw new Error("객석처럼 같은 모양이 반복되는 부재는 메쉬로 바꿀 수 없어요.");
  if (!tris.length) throw new Error("메쉬로 바꿀 면이 없어요.");
  // 같은 평면·이웃한 삼각형 묶기
  const nrm = tris.map((t) => { const a = new THREE.Vector3(...V[t[0]]), b = new THREE.Vector3(...V[t[1]]), c = new THREE.Vector3(...V[t[2]]); const n = b.sub(a).cross(c.sub(a)).normalize(); return { n, d: n.dot(a) }; });
  const par = tris.map((_, i) => i), find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  const edgeT = new Map(); tris.forEach((t, i) => t.forEach((a, k) => { const b = t[(k + 1) % 3], key = a < b ? a + "-" + b : b + "-" + a; (edgeT.get(key) || edgeT.set(key, []).get(key)).push(i); }));
  for (const list of edgeT.values()) for (let x = 1; x < list.length; x++) { const i = list[0], j = list[x]; if (nrm[i].n.dot(nrm[j].n) > 0.9999 && Math.abs(nrm[i].d - nrm[j].d) < 0.5) par[find(i)] = find(j); }
  const groups = new Map(); tris.forEach((t, i) => { const r = find(i); (groups.get(r) || groups.set(r, []).get(r)).push(t); });
  const F = [];
  for (const ts of groups.values()) {
    if (ts.length === 1) { F.push(ts[0]); continue; }
    // 경계 변(한 번만 쓰인 방향 변)을 이어 고리 하나로 — 고리가 여러 개(구멍)면 삼각형 그대로
    const cnt = new Map(); for (const t of ts) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], key = Math.min(a, b) + "-" + Math.max(a, b); cnt.set(key, (cnt.get(key) || 0) + 1); }
    const next = new Map(); let ok = true;
    for (const t of ts) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; if (cnt.get(Math.min(a, b) + "-" + Math.max(a, b)) === 1) { if (next.has(a)) ok = false; next.set(a, b); } }
    if (!ok || !next.size) { F.push(...ts); continue; }
    const start = next.keys().next().value, loop = [start]; let cur = next.get(start), guard = 0;
    while (cur !== start && cur != null && guard++ < 10000) { loop.push(cur); cur = next.get(cur); }
    if (cur !== start || loop.length !== next.size) { F.push(...ts); continue; }
    // 한 줄 위의 점(같은 직선) 빼기
    const L = loop.filter((vi, i) => { const a = new THREE.Vector3(...V[loop[(i - 1 + loop.length) % loop.length]]), b = new THREE.Vector3(...V[vi]), c = new THREE.Vector3(...V[loop[(i + 1) % loop.length]]); return b.clone().sub(a).cross(c.clone().sub(b)).length() > 1e-3; });
    // 볼록하지 않으면 부채꼴 삼각형이 틀어지므로 원래 삼각형 유지
    const n0 = nrm[ts.length ? tris.indexOf(ts[0]) : 0].n; let convex = L.length >= 3;
    for (let i = 0; i < L.length && convex; i++) { const a = new THREE.Vector3(...V[L[i]]), b = new THREE.Vector3(...V[L[(i + 1) % L.length]]), c = new THREE.Vector3(...V[L[(i + 2) % L.length]]); if (b.clone().sub(a).cross(c.clone().sub(b)).dot(n0) < -1e-3) convex = false; }
    if (convex) F.push(L); else F.push(...ts);
  }
  // 쓰지 않는 점 정리
  const used = new Map(), V2 = []; const F2 = F.map((f) => f.map((i) => { if (!used.has(i)) { used.set(i, V2.length); V2.push(V[i]); } return used.get(i); }));
  return { id: e.id, type: "mesh", name: e.name || (TYPES[e.type] || {}).ko || "메쉬", layer: e.layer, x: e.x, y: e.y, z: e.z, rz: e.rz || 0, mat: e.mat || (TYPES[e.type] || {}).mat || "white", p: { v: V2, f: F2 } };
}
const PRIM = {
  cube: () => { const s = 1000; const v = [[-s / 2, -s / 2, 0], [s / 2, -s / 2, 0], [s / 2, s / 2, 0], [-s / 2, s / 2, 0], [-s / 2, -s / 2, s], [s / 2, -s / 2, s], [s / 2, s / 2, s], [-s / 2, s / 2, s]]; return { v, f: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] }; },
  plane: () => ({ v: [[-1000, -1000, 0], [1000, -1000, 0], [1000, 1000, 0], [-1000, 1000, 0]], f: [[0, 1, 2, 3]] }),
  cylinder: () => { const n = 24, r = 500, h = 1000, v = [], f = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; v.push([Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(a) * r, Math.sin(a) * r, h]); } for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([i * 2, j * 2, j * 2 + 1, i * 2 + 1]); } f.push([...Array(n).keys()].map((i) => i * 2).reverse(), [...Array(n).keys()].map((i) => i * 2 + 1)); return { v, f }; },
  sphere: () => { const W = 24, H = 14, r = 500, v = [[0, 0, 0]], f = []; for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) { const t = (y / H) * Math.PI, a = (x / W) * Math.PI * 2; v.push([Math.cos(a) * Math.sin(t) * r, Math.sin(a) * Math.sin(t) * r, r - Math.cos(t) * r]); } v.push([0, 0, 2 * r]); const id = (y, x) => 1 + (y - 1) * W + (x % W); for (let x = 0; x < W; x++) f.push([0, id(1, x + 1), id(1, x)]); for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) f.push([id(y, x), id(y, x + 1), id(y + 1, x + 1), id(y + 1, x)]); const top = v.length - 1; for (let x = 0; x < W; x++) f.push([id(H - 1, x), id(H - 1, x + 1), top]); return { v, f }; },
};
const QUICK_COLORS = ["#f2f2f2", "#1a1a1d", "#8b8f99", "#c8a27a", "#7a4e2d", "#b8453a", "#e3b23c", "#4f8a5b", "#3c6fd8", "#5ec7e0", "#9b6ee8", "#e86fa3"];

Object.assign(Editor.prototype, {
  // ---------- 보기 품질 ----------
  async lookInit() {
    const R = this.r; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0; R.outputColorSpace = THREE.SRGBColorSpace;
    R.shadowMap.type = THREE.PCFSoftShadowMap; this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.radius = 4;
    try {
      const FX = await import("./vendor/fx.bundle.js"); this.FX = FX;
      const pm = new THREE.PMREMGenerator(R); this.scene.environment = pm.fromScene(new FX.RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.55;
      this.hq = (() => { try { return localStorage.getItem("hfCadHq") !== "0"; } catch { return true; } })();
      this.makeComposer();
      this.gizmoInit();
      if (this.hq) this.rfInit();
    } catch (err) { console.warn("고품질 보기 준비 실패", err); }
  },
  makeComposer() {
    const FX = this.FX; if (!FX) return;
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600;
    const c = new FX.EffectComposer(this.r); c.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); c.setSize(w, h);
    this.rp = new FX.RenderPass(this.scene, this.cam); c.addPass(this.rp);
    try { this.ao = new FX.GTAOPass(this.scene, this.cam, w, h); this.ao.blendIntensity = 0.85; c.addPass(this.ao); } catch {}
    // LED·조명처럼 밝은 면만 은은하게 번지게 (언리얼 블룸처럼)
    try { this.bloom = new FX.UnrealBloomPass(new THREE.Vector2(w, h), 0.3, 0.45, 1.5); c.addPass(this.bloom); } catch {}
    c.addPass(new FX.OutputPass()); this.composer = c;
  },
  frame() {
    if (this.pt && this.pt.on) { this.pt.step(); return; }
    // 실시간 고품질: 화면이 멈추면 경로 추적으로 사진 품질까지 다듬고(최대 RF_MAX 장), 움직이면 바로 실시간 화면으로
    const rf = this.rf;
    if (rf && this.hq && this.autoRefine !== false && !this.modal && !this.em && !this.gz && !this.sel.size && this.tool === "select" && performance.now() - rf.idleAt > 900 && rf.ok) {
      if (rf.dirty && !rf.building) { rf.building = true; this.ptBuild(rf.tracer).then(() => { rf.dirty = false; rf.building = false; rf.n = 0; }).catch(() => { rf.ok = false; rf.building = false; }); }
      if (!rf.dirty && !rf.building) { if (rf.n < 96) { rf.tracer.renderSample(); rf.n++; rf.on = true; } return; }
    }
    if (rf) rf.on = false;
    this.faceCam(this.cam);
    if (this.camView) this.camSetVis(false);
    if (this.hq && this.composer) { if (this.rp.camera !== this.cam) { this.rp.camera = this.cam; if (this.ao) this.ao.camera = this.cam; } this.composer.render(); }
    else this.r.render(this.scene, this.cam);
    if (this.camView) this.camSetVis(true);
    else this.renderPip();
  },
  setHq(on) { this.hq = !!on; try { localStorage.setItem("hfCadHq", on ? "1" : "0"); } catch {} if (on) this.rfInit(); },
  async rfInit() {
    if (this.rf || this.rfLoading) return; this.rfLoading = true;
    try {
      await import("./vendor/pt-shim.js");
      const { WebGLPathTracer } = await import("./vendor/pathtracer.bundle.js");
      const tracer = new WebGLPathTracer(this.r); tracer.tiles.set(2, 2); tracer.filterGlossyFactor = 0.5; tracer.minSamples = 1; tracer.renderScale = Math.min(1, 1.2 / (window.devicePixelRatio || 1));
      this.rf = { tracer, dirty: true, idleAt: performance.now(), n: 0, ok: true, on: false };
      const poke = () => { if (!this.rf) return; this.rf.idleAt = performance.now(); this.rf.n = 0; try { tracer.updateCamera(); } catch {} };
      this.ctl.addEventListener("change", poke);
      this.canvas.addEventListener("pointerdown", poke);
    } catch (e) { console.warn("다듬기 준비 실패", e); }
    this.rfLoading = false;
  },
  rfDirty() { if (this.rf) { this.rf.dirty = true; this.rf.idleAt = performance.now(); this.rf.n = 0; } },
  // 경로 추적용 장면 만들기: 보조선·격자·투명 판은 빼고, 반복 메쉬는 낱개로 풀고, 바닥을 깔아서 한 번에 넘긴다 (넘긴 뒤 원래대로)
  async ptBuild(tracer) {
    const hide = []; this.scene.traverse((o) => { if ((o.isLine || o.isLineSegments || o.isPoints || o.isGridHelper || o === this.snapDot || o === this.ground || o === this.emG || (this.tc && o === this.tc.getHelper()) || o.userData.hit || o.userData.camHelper || (o.isMesh && o.material && o.material.visible === false)) && o.visible) { o.visible = false; hide.push(o); } });
    const tmp = [];
    const unInst = []; this.scene.traverse((o) => { if (o.isInstancedMesh && o.visible) unInst.push(o); });
    for (const o of unInst) {
      const g = new THREE.Group(), M = new THREE.Matrix4();
      const base = Array.isArray(o.material) ? o.material[0] : o.material, cache = {}, C = new THREE.Color();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, M); let mt = base;
        if (o.instanceColor) { o.getColorAt(i, C); const k = C.getHexString(); if (!cache[k]) { cache[k] = base.clone(); cache[k].color = (base.color ? base.color.clone() : new THREE.Color()).multiply(C); } mt = cache[k]; }
        const m = new THREE.Mesh(o.geometry, mt); m.matrixAutoUpdate = false; m.matrix.copy(M); g.add(m);
      }
      g.matrixAutoUpdate = false; g.matrix.copy(o.matrix); o.parent.add(g); o.visible = false; tmp.push([o, g]);
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: "#3a3c44", roughness: 0.55 })); floor.position.z = -0.002; this.scene.add(floor);
    const bg = this.scene.background; this.scene.background = new THREE.Color("#0e1018");
    try { this.scene.updateMatrixWorld(true); tracer.setScene(this.scene, this.cam); }
    finally { for (const [o, g] of tmp) { g.parent && g.parent.remove(g); o.visible = true; } this.scene.remove(floor); this.scene.background = bg; hide.forEach((o) => (o.visible = true)); }
  },
  async pathStart(onProg) {
    await import("./vendor/pt-shim.js");
    const { WebGLPathTracer } = await import("./vendor/pathtracer.bundle.js");
    const tracer = new WebGLPathTracer(this.r); tracer.tiles.set(2, 2); tracer.filterGlossyFactor = 0.5; tracer.minSamples = 1; tracer.renderScale = 1;
    await this.ptBuild(tracer);
    const onMove = () => { if (this.pt) tracer.updateCamera(); };
    const stop = () => { this.pt = null; this.ctl.removeEventListener("change", onMove); try { tracer.dispose && tracer.dispose(); } catch {} if (this.rf) this.rf.n = 0; this.opts.onMode && this.opts.onMode(this.modeInfo()); };
    this.ctl.addEventListener("change", onMove);
    this.pt = { on: true, tracer, stop, step: () => { tracer.renderSample(); onProg && onProg(Math.floor(tracer.samples)); } };
    this.opts.onMode && this.opts.onMode(this.modeInfo());
  },
  pathStop() { if (this.pt) this.pt.stop(); },
  measDel(id) { this.push(); this.m.meas = (this.m.meas || []).filter((x) => id !== "all" && x.id !== id); this.changed(true); this.buildDims(); this.opts.onMode && this.opts.onMode(this.modeInfo()); },
  // 외부 앱용: 지금 무대를 GLB(재질·색 포함)로. 블렌더·언리얼이 Y가 위인 형식이라 Z-위 → Y-위로 돌려 담는다
  async exportGlb() {
    const FX = this.FX || (await import("./vendor/fx.bundle.js")); const wrap = new THREE.Group(); wrap.rotation.x = -Math.PI / 2;
    const copy = this.root.clone(true);
    const kill = [], inst = [];
    copy.traverse((o) => { if (o.isLine || o.isLineSegments || o.isPoints || o.userData.hit || o.userData.camHelper || (o.isMesh && o.material && o.material.visible === false)) kill.push(o); else if (o.isInstancedMesh) inst.push(o); });
    kill.forEach((o) => o.parent && o.parent.remove(o));
    // 그림이 아직 안 읽힌 텍스처는 빼고 색만 담는다 (내보내기가 멈추지 않게)
    const okImg = (t) => { const im = t && t.image; return !!(im && ((im.width && im.height) || (im.data && im.width))); };
    const fixMat = (m) => { if (!m) return m; const c = m.clone(); for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "bumpMap", "alphaMap"]) if (c[k] && !okImg(c[k])) c[k] = null; return c; };
    const mcache = new Map(); const fm = (m) => { if (!mcache.has(m)) mcache.set(m, fixMat(m)); return mcache.get(m); };
    copy.traverse((o) => { if (o.isMesh && o.material) o.material = Array.isArray(o.material) ? o.material.map(fm) : fm(o.material); });
    for (const o of inst) { const g = new THREE.Group(), M = new THREE.Matrix4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); const m = new THREE.Mesh(o.geometry, o.material); M.decompose(m.position, m.quaternion, m.scale); g.add(m); } g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale); o.parent.add(g); o.parent.remove(o); }
    // 이름: 부재 이름 그대로 (블렌더 아웃라이너에서 알아보게)
    for (const [id, g0] of Object.entries(this.groups)) { const i = this.root.children.indexOf(g0), e = this.ent(id); if (i >= 0 && e && copy.children[i]) copy.children[i].name = (e.name || (TYPES[e.type] || {}).ko || e.type) + "_" + String(id).slice(0, 4); }
    wrap.add(copy); wrap.updateMatrixWorld(true);
    const buf = await new FX.GLTFExporter().parseAsync(wrap, { binary: true, onlyVisible: true });
    let bin = ""; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return "data:model/gltf-binary;base64," + btoa(bin);
  },
  camInfo() { const c = this.cam, t = this.ctl.target; return { pos: [c.position.x, c.position.y, c.position.z], target: [t.x, t.y, t.z], fov: c.isPerspectiveCamera ? c.fov : 40 }; },
  snapshot() { this.frame(); return this.canvas.toDataURL("image/png"); },

  // ---------- 카메라: 놓기 · 카메라로 보기(시야 체크) · 지금 화면에 맞추기 · 미리보기 창 ----------
  cams() { return this.m.ents.filter((e) => e.type === "cam"); },
  // 사람 실루엣이 카메라를 바라보게 (스케치업의 '카메라를 향함')
  faceCam(cam) {
    const v = new THREE.Vector3();
    for (const o of this.faceMe || []) { const par = o.parent; if (!par) continue; par.getWorldPosition(v); o.rotation.z = Math.atan2(cam.position.x - v.x, -(cam.position.y - v.y)) - par.rotation.z; }
  },
  camSetVis(on) {
    this.root.traverse((o) => { if (o.userData && o.userData.camHelper) o.visible = on; });
    // 기즈모 · 스냅 점 · 치수선도 카메라 화면에는 안 나오게
    const hs = [this.tc && this.tc.getHelper(), this.snapDot, this.dimG, this.emG].filter(Boolean);
    if (!on) { this._hv = hs.map((o) => o.visible); hs.forEach((o) => (o.visible = false)); } else if (this._hv) { hs.forEach((o, i) => (o.visible = this._hv[i])); this._hv = null; }
  },
  // 카메라 몸통 위치 · 방향 → three 카메라
  camApply(e, cam, vpW, vpH) {
    const f = camFov(e.p), a = e.p.aspect || 16 / 9, va = vpW / vpH;
    const pos = new THREE.Vector3(e.x * MM, e.y * MM, e.z * MM), dir = camDir(e);
    cam.position.copy(pos); cam.up.set(0, 0, 1); cam.lookAt(pos.clone().add(dir));
    // 화면이 카메라 비율보다 넓으면 세로 화각 그대로, 좁으면 가로 화각에 맞춘다 (게이트 바깥은 어둡게)
    const gateH = va > a ? vpH : vpW / a;
    cam.fov = 2 * Math.atan(Math.tan((f.v / 2) * D2R) * (vpH / gateH)) * R2D; cam.aspect = va; cam.near = 0.3; cam.updateProjectionMatrix();
    return { gw: va > a ? vpH * a : vpW, gh: gateH };
  },
  camLook(id) {
    const e = this.ent(id); if (!e || e.type !== "cam") return;
    if (!this.camView) this.camPrev = { pos: this.pcam.position.clone(), target: this.ctl.target.clone(), fov: this.pcam.fov, ortho: this.ortho };
    if (this.ortho) this.setOrtho(false);
    this.camView = id; this.setSel([]); { const pe = this.host.querySelector(".cad-pip"); if (pe) pe.remove(); }
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600;
    this.camGate = this.camApply(e, this.pcam, w, h);
    this.ctl.target.copy(this.pcam.position.clone().add(camDir(e).multiplyScalar(10))); this.ctl.update();
    this.camGateEl(true);
    if (this.opts.onCam) this.opts.onCam(e);
  },
  camExit() {
    if (!this.camView) return; this.camView = null; this.camGateEl(false);
    const P = this.camPrev; if (P) { this.pcam.position.copy(P.pos); this.ctl.target.copy(P.target); this.pcam.fov = P.fov; this.pcam.near = 0.25; this.pcam.updateProjectionMatrix(); if (P.ortho) this.setOrtho(true); }
    this.resize(); if (this.opts.onCam) this.opts.onCam(null);
  },
  // 지금 보이는 화면대로 카메라를 옮긴다 (보면서 화면을 돌려 구도를 잡은 뒤)
  camFromView(id) {
    const e = this.ent(id || this.camView); if (!e) return; this.push();
    const c = this.pcam, d = new THREE.Vector3(); c.getWorldDirection(d);
    e.x = Math.round(c.position.x / MM); e.y = Math.round(c.position.y / MM); e.z = Math.round(c.position.z / MM);
    e.rz = Math.round(Math.atan2(-d.x, d.y) * R2D * 10) / 10; e.p.tilt = Math.round(-Math.asin(Math.max(-1, Math.min(1, d.z))) * R2D * 10) / 10;
    this.changed(); if (this.camView) this.camLook(e.id);
  },
  // 지금 화면 위치에 새 카메라
  camAdd() {
    const c = this.pcam, d = new THREE.Vector3(); c.getWorldDirection(d); this.push();
    const n = this.cams().length + 1;
    const e = this.add("cam", { x: Math.round(c.position.x / MM), y: Math.round(c.position.y / MM), z: Math.round(c.position.z / MM), rz: Math.round(Math.atan2(-d.x, d.y) * R2D) }, { tilt: Math.round(-Math.asin(Math.max(-1, Math.min(1, d.z))) * R2D) }, { name: "카메라 " + n });
    this.sel = new Set([e.id]); this.changed(); this.emitSel(); return e;
  },
  camGateEl(on) {
    let el = this.host.querySelector(".cad-gate");
    if (!on) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.className = "cad-gate"; this.host.appendChild(el); }
    const e = this.ent(this.camView); if (!e) return;
    const g = this.camGate || { gw: this.host.clientWidth, gh: this.host.clientHeight }, f = camFov(e.p);
    el.innerHTML = '<i class="gm" style="--gw:' + g.gw + "px;--gh:" + g.gh + 'px"></i><b class="gt"></b><span class="gi">' + (e.name || "카메라") + " · " + e.p.lens + "mm · 가로 " + f.h.toFixed(1) + "° / 세로 " + f.v.toFixed(1) + "° · 높이 " + fmt(e.z) + " · 밝은 틀 안이 실제로 찍히는 부분</span>";
    const gt = el.querySelector(".gt"); gt.style.width = g.gw + "px"; gt.style.height = g.gh + "px";
  },
  // 고른 카메라의 화면을 구석에 작게 (실제 3D 프로그램의 카메라 미리보기)
  pipRect() {
    const w = this.host.clientWidth, h = this.host.clientHeight, e = this.pipCam(); if (!e) return null;
    const a = e.p.aspect || 16 / 9, pw = Math.round(Math.min(360, w * 0.28)), ph = Math.round(pw / a);
    return { x: 14, y: h - ph - 14, w: pw, h: ph, e };
  },
  pipCam() { if (this.camView || this.pipOff) return null; const ids = [...this.sel]; const e = ids.length === 1 ? this.ent(ids[0]) : null; return e && e.type === "cam" ? e : null; },
  renderPip() {
    const R = this.pipRect(); let el = this.host.querySelector(".cad-pip");
    if (!R) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.className = "cad-pip"; this.host.appendChild(el); }
    el.style.cssText = "left:" + R.x + "px;top:" + R.y + "px;width:" + R.w + "px;height:" + R.h + "px";
    const lbl = (R.e.name || "카메라") + " · " + R.e.p.lens + "mm"; if (el.dataset.l !== lbl) { el.dataset.l = lbl; el.innerHTML = "<span>" + lbl.replace(/[<&>]/g, "") + "</span><button data-pip=\"look\">이 카메라로 보기</button>"; el.querySelector("button").onclick = () => this.camLook(R.e.id); }
    this.pc2 = this.pc2 || new THREE.PerspectiveCamera(40, 1, 0.3, 2000);
    this.camApply(R.e, this.pc2, R.w, R.h);
    const r = this.r, dpr = r.getPixelRatio(), H = this.host.clientHeight;
    this.camSetVis(false); this.faceCam(this.pc2);
    r.setScissorTest(true); r.setScissor(R.x, H - R.y - R.h, R.w, R.h); r.setViewport(R.x, H - R.y - R.h, R.w, R.h);
    r.render(this.scene, this.pc2);
    r.setScissorTest(false); r.setViewport(0, 0, this.host.clientWidth, H);
    this.camSetVis(true); this.faceCam(this.cam);
    void dpr;
  },

  // ---------- 기즈모 (오브젝트·편집 모드 공통) ----------
  gizmoInit() {
    const FX = this.FX; if (!FX || this.tc) return;
    this.pivot = new THREE.Object3D(); this.scene.add(this.pivot);
    const tc = (this.tc = new FX.TransformControls(this.cam, this.canvas)); tc.setSize(0.9); tc.setSpace("world");
    this.scene.add(tc.getHelper()); tc.getHelper().visible = false;
    tc.addEventListener("dragging-changed", (ev) => { this.ctl.enabled = !ev.value; if (ev.value) this.gzBegin(); else this.gzEnd(); });
    tc.addEventListener("objectChange", () => this.gzApply());
    this.gizmoMode = "translate";
  },
  gizmoSet(mode) { this.gizmoMode = mode; if (this.tc) this.tc.setMode(mode); this.gizmoSync(); this.opts.onMode && this.opts.onMode(this.modeInfo()); },
  gizmoSync() {
    const tc = this.tc; if (!tc) return;
    tc.camera = this.cam;
    const piv = this.selPivot();
    if (!piv || this.tool !== "select" || this.gizmoMode === "none") { tc.detach(); tc.getHelper().visible = false; return; }
    this.pivot.position.copy(piv); this.pivot.rotation.set(0, 0, 0); this.pivot.scale.set(1, 1, 1);
    // 부재 하나를 고르면 기즈모를 그 부재 방향에 맞춘다 → 기울인 뒤에도 회전·크기를 부재 기준 X·Y·Z로
    const s1 = this.em ? null : this.selected();
    const one = s1 && s1.length === 1 && s1[0].type !== "mesh" ? s1[0] : null;
    if (one && this.gizmoMode !== "translate") this.pivot.quaternion.copy(this.entQuat(one));
    this.pivot.updateMatrixWorld();
    tc.setSpace(one && this.gizmoMode !== "translate" ? "local" : "world");
    tc.attach(this.pivot); tc.getHelper().visible = true; tc.setMode(this.gizmoMode);
    tc.showX = tc.showY = tc.showZ = true; // 회전·크기 모두 X·Y·Z 세 방향
  },
  entQuat(e) { return new THREE.Quaternion().setFromEuler(new THREE.Euler((e.rx || 0) * D2R, (e.ry || 0) * D2R, (e.rz || 0) * D2R, "ZYX")); },
  entMatrix(e) { return new THREE.Matrix4().compose(new THREE.Vector3((e.x || 0) * MM, (e.y || 0) * MM, (e.z || 0) * MM), this.entQuat(e), new THREE.Vector3(1, 1, 1)); },
  selPivot() {
    if (this.em) { const e = this.ent(this.em.id), vs = this.emVerts(); if (!e || !vs.length) return null; const M = this.entMatrix(e), c = new THREE.Vector3(); for (const i of vs) c.add(new THREE.Vector3(...e.p.v[i]).multiplyScalar(MM).applyMatrix4(M)); return c.multiplyScalar(1 / vs.length); }
    const s = this.selected(); if (!s.length) return null;
    const c = new THREE.Vector3(); for (const e of s) c.add(new THREE.Vector3(e.x * MM, e.y * MM, e.z * MM)); return c.multiplyScalar(1 / s.length);
  },
  gzBegin() { this.push(); this.gz = { m0: this.pivot.matrixWorld.clone(), q0: this.pivot.quaternion.clone(), orig: clone(this.em ? [this.ent(this.em.id)] : this.selected()) }; },
  gzEnd() { if (!this.gz) return; this.gz = null; this.changed(); this.gizmoSync(); },
  gzApply() {
    if (!this.gz) return; this.pivot.updateMatrixWorld();
    const D = this.pivot.matrixWorld.clone().multiply(this.gz.m0.clone().invert()); // 시작 → 지금
    this.applyDelta(D, this.gz.orig, this.pivot.position.clone().sub(new THREE.Vector3().setFromMatrixPosition(this.gz.m0)));
  },
  // D: 세계 좌표 변환(시작 기준). orig: 시작 때 부재 복사본
  applyDelta(D, orig, dMove) {
    if (this.em) {
      const o = orig[0], e = this.ent(o.id), M = this.entMatrix(o), Mi = M.clone().invert(), vs = new Set(this.emVerts());
      e.p.v = o.p.v.map((q, i) => { if (!vs.has(i)) return q.slice(); const w = new THREE.Vector3(...q).multiplyScalar(MM).applyMatrix4(M).applyMatrix4(D).applyMatrix4(Mi).multiplyScalar(1 / MM); return [Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10, Math.round(w.z * 10) / 10]; });
      this.rebuildOne(e); this.emDraw(); return;
    }
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); D.decompose(pos, q, sc);
    // 회전량은 기즈모(피벗) 방향의 변화로, 크기는 피벗의 축별 배율로 — 부재 방향 기준(local)이라 기울어진 부재도 맞게 늘어난다
    const qD = this.gz ? this.pivot.quaternion.clone().multiply(this.gz.q0.clone().invert()) : q;
    if (this.gz) sc.copy(this.pivot.scale);
    const eul = new THREE.Euler().setFromQuaternion(qD, "XYZ");
    for (const o of orig) {
      const e = this.ent(o.id); if (!e) continue;
      const w = new THREE.Vector3(o.x * MM, o.y * MM, o.z * MM).applyMatrix4(D);
      e.x = Math.round(w.x / MM); e.y = Math.round(w.y / MM); e.z = Math.round(w.z / MM);
      if (e.type === "mesh") {
        // 회전(X·Y)과 크기는 점에 굽는다. Z 회전은 rz로
        const rot = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(eul.x, eul.y, 0)));
        const S0 = new THREE.Matrix4().makeScale(sc.x, sc.y, sc.z), L = new THREE.Matrix4().makeRotationZ((o.rz || 0) * D2R), Li = L.clone().invert();
        const K = Li.clone().multiply(rot).multiply(S0).multiply(L);
        e.p.v = o.p.v.map((v) => { const t = new THREE.Vector3(...v).applyMatrix4(K); return [Math.round(t.x * 10) / 10, Math.round(t.y * 10) / 10, Math.round(t.z * 10) / 10]; });
        e.rz = ((o.rz || 0) + eul.z / D2R) % 360;
      } else {
        const qn = qD.clone().multiply(this.entQuat(o)), en = new THREE.Euler().setFromQuaternion(qn, "ZYX");
        const r1 = (v) => Math.round((v / D2R) * 100) / 100;
        e.rx = r1(en.x); e.ry = r1(en.y); e.rz = r1(en.z);
        if (!e.rx) delete e.rx; if (!e.ry) delete e.ry;
        const p = e.p || {}, op = o.p || {};
        if (e.type === "ref" && (Math.abs(sc.x - 1) > 1e-4 || Math.abs(sc.y - 1) > 1e-4 || Math.abs(sc.z - 1) > 1e-4)) { p.scale = (op.scale || 1) * ((sc.x + sc.y + sc.z) / 3); }
        else if (Math.abs(sc.x - 1) > 1e-4 || Math.abs(sc.y - 1) > 1e-4 || Math.abs(sc.z - 1) > 1e-4) {
          if (typeof op.w === "number") p.w = Math.max(1, Math.round(op.w * sc.x)); if (typeof op.d === "number") p.d = Math.max(1, Math.round(op.d * sc.y)); if (typeof op.h === "number") p.h = Math.max(1, Math.round(op.h * sc.z));
          if (typeof op.r === "number") p.r = Math.max(1, Math.round(op.r * (sc.x + sc.y) / 2)); if (typeof op.len === "number") p.len = Math.max(1, Math.round(op.len * sc.x));
        }
      }
      this.rebuildOne(e);
    }
  },
  rebuildOne(e) { if (this.rfDirty) this.rfDirty(); const old = this.groups[e.id]; if (old) this.root.remove(old); const g = build(e, this.sel.has(e.id)); this.groups[e.id] = g; this.root.add(g); if (this.sel.has(e.id)) this.selBoxes(); },
  // 오브젝트 목록에서: 눈(보이기·숨기기) · 고르기
  entVis(id, on) { const e = this.ent(id); if (!e) return; this.push(); if (on) delete e.hidden; else { e.hidden = true; this.sel.delete(id); } this.changed(); },

  // ---------- 편집 모드 (점 · 선 · 면) ----------
  editToggle() {
    if (this.em) return this.editExit();
    const s = this.selected(); if (s.length !== 1) { this.opts.onToast && this.opts.onToast("부재 하나를 고른 뒤 Tab을 누르세요."); return; }
    let e = s[0];
    if (e.type !== "mesh") {
      let m; try { m = entToMesh(e); } catch (err) { this.opts.onToast && this.opts.onToast(err.message); return; }
      this.push(); Object.keys(e).forEach((k) => delete e[k]); Object.assign(e, m); this.rebuild();
      this.opts.onToast && this.opts.onToast("편집할 수 있게 메쉬로 바꿨어요 (Ctrl+Z로 되돌리기).");
    }
    this.em = { id: e.id, mode: this.emMode || "vert", sel: new Set() };
    this.emG = new THREE.Group(); this.emG.renderOrder = 998; this.scene.add(this.emG); this.emDraw(); this.gizmoSync();
    this.opts.onMode && this.opts.onMode(this.modeInfo());
  },
  editExit() { if (!this.em) return; this.scene.remove(this.emG); this.emG = null; this.em = null; this.changed(); this.gizmoSync(); this.opts.onMode && this.opts.onMode(this.modeInfo()); },
  emSetMode(mode) { this.emMode = mode; if (!this.em) { const s = this.selected(); if (s.length === 1) this.editToggle(); if (!this.em) return; } this.em.mode = mode; this.em.sel.clear(); this.emDraw(); this.gizmoSync(); this.opts.onMode && this.opts.onMode(this.modeInfo()); },
  modeInfo() { return { meas: (this.m.meas || []).length, edit: !!this.em, mode: this.em ? this.em.mode : "object", gizmo: this.gizmoMode, hq: !!this.hq, keymap: this.keymap || "blender", n: this.em ? this.em.sel.size : this.sel.size }; },
  emVerts() {
    const em = this.em, e = em && this.ent(em.id); if (!e) return [];
    const out = new Set();
    for (const k of em.sel) { const [t, a] = k.split(":"); if (t === "v") out.add(+a); else if (t === "e") a.split("-").forEach((x) => out.add(+x)); else if (t === "f") (e.p.f[+a] || []).forEach((x) => out.add(x)); }
    return [...out];
  },
  emDraw() {
    const em = this.em, e = em && this.ent(em.id); if (!e || !this.emG) return;
    this.emG.clear(); this.emG.matrixAutoUpdate = false; this.emG.matrix.copy(this.entMatrix(e)); this.emG.matrixWorldNeedsUpdate = true;
    const p = e.p, V = (i) => new THREE.Vector3(...p.v[i]).multiplyScalar(MM), selV = new Set(this.emVerts());
    // 선
    const ep = [], ec = [], ON = new THREE.Color("#ffa63d"), OFF = new THREE.Color("#0c0d10");
    for (const [a, b] of meshEdges(p)) { const s = em.mode === "edge" ? em.sel.has("e:" + a + "-" + b) : em.mode === "vert" ? selV.has(a) && selV.has(b) : false; ep.push(V(a), V(b)); ec.push(s ? ON : OFF, s ? ON : OFF); }
    const lg = new THREE.BufferGeometry().setFromPoints(ep); lg.setAttribute("color", new THREE.Float32BufferAttribute(ec.flatMap((c) => [c.r, c.g, c.b]), 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: true, transparent: true, opacity: 0.95 })); lines.renderOrder = 998; this.emG.add(lines);
    // 고른 면
    if (em.mode === "face" && em.sel.size) {
      const f = { v: p.v, f: [...em.sel].map((k) => p.f[+k.split(":")[1]]).filter(Boolean) };
      const fm = new THREE.Mesh(meshGeo(f), new THREE.MeshBasicMaterial({ color: "#ffa63d", transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })); fm.renderOrder = 997; this.emG.add(fm);
    }
    // 점
    if (em.mode === "vert" || em.mode === "edge") {
      const pts = p.v.map((_, i) => V(i)), col = p.v.flatMap((_, i) => (selV.has(i) && em.mode === "vert" ? [1, 0.65, 0.24] : [0.06, 0.06, 0.08]));
      const pg = new THREE.BufferGeometry().setFromPoints(pts); pg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      const pm = new THREE.Points(pg, new THREE.PointsMaterial({ size: em.mode === "vert" ? 7 : 4, sizeAttenuation: false, vertexColors: true, depthTest: true })); pm.renderOrder = 999; this.emG.add(pm);
    }
    this.opts.onMode && this.opts.onMode(this.modeInfo());
  },
  emPick(ev, add) {
    const em = this.em, e = this.ent(em.id); if (!e) return;
    const r = this.canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, M = this.entMatrix(e);
    const scr = (i) => { const w = new THREE.Vector3(...e.p.v[i]).multiplyScalar(MM).applyMatrix4(M).project(this.cam); return { x: ((w.x + 1) / 2) * r.width, y: ((1 - w.y) / 2) * r.height, z: w.z }; };
    let key = null;
    if (em.mode === "vert") { let bd = 14; e.p.v.forEach((_, i) => { const s = scr(i); if (s.z > 1) return; const d = Math.hypot(s.x - mx, s.y - my); if (d < bd) { bd = d; key = "v:" + i; } }); }
    else if (em.mode === "edge") {
      let bd = 10;
      for (const [a, b] of meshEdges(e.p)) { const A = scr(a), B = scr(b); if (A.z > 1 || B.z > 1) continue; const vx = B.x - A.x, vy = B.y - A.y, L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((mx - A.x) * vx + (my - A.y) * vy) / L2)); const d = Math.hypot(A.x + vx * t - mx, A.y + vy * t - my); if (d < bd) { bd = d; key = "e:" + a + "-" + b; } }
    } else {
      const g = this.groups[e.id], m = g && g.children.find((o) => o.userData.mesh);
      if (m) { this.ray.setFromCamera(this.ndc(ev), this.cam); const h = this.ray.intersectObject(m, false)[0]; if (h) key = "f:" + m.geometry.userData.triFace[h.faceIndex]; }
    }
    if (!add) em.sel.clear();
    if (key) { if (add && em.sel.has(key)) em.sel.delete(key); else em.sel.add(key); }
    this.emDraw(); this.gizmoSync();
  },
  emSelectAll(on) { const em = this.em, e = em && this.ent(em.id); if (!e) return; em.sel.clear(); if (on) { if (em.mode === "vert") e.p.v.forEach((_, i) => em.sel.add("v:" + i)); else if (em.mode === "edge") meshEdges(e.p).forEach(([a, b]) => em.sel.add("e:" + a + "-" + b)); else e.p.f.forEach((_, i) => em.sel.add("f:" + i)); } this.emDraw(); this.gizmoSync(); },
  emDelete() {
    const em = this.em, e = em && this.ent(em.id); if (!e || !em.sel.size) return; this.push();
    let kill;
    if (em.mode === "face") { const fs = new Set([...em.sel].map((k) => +k.split(":")[1])); e.p.f = e.p.f.filter((_, i) => !fs.has(i)); }
    else if (em.mode === "edge") { const es = new Set([...em.sel].map((k) => k.slice(2))); e.p.f = e.p.f.filter((f) => !f.some((a, i) => { const b = f[(i + 1) % f.length]; return es.has(Math.min(a, b) + "-" + Math.max(a, b)); })); }
    else { kill = new Set(this.emVerts()); e.p.f = e.p.f.filter((f) => !f.some((i) => kill.has(i))); }
    this.emCompact(e); em.sel.clear(); this.rebuildOne(e); this.emDraw(); this.gizmoSync(); this.opts.onChange && this.opts.onChange(this.m);
  },
  emCompact(e) { const used = new Map(), V = []; e.p.f = e.p.f.map((f) => f.map((i) => { if (!used.has(i)) { used.set(i, V.length); V.push(e.p.v[i]); } return used.get(i); })); e.p.v = V; },
  // E: 고른 면을 밀어내기 — 새 면을 만들고 옆면을 잇는다. 이어서 법선 방향으로 끌기(G)
  emExtrude() {
    const em = this.em, e = em && this.ent(em.id); if (!e || em.mode !== "face" || !em.sel.size) { this.opts.onToast && this.opts.onToast("면 모드(3)에서 면을 고른 뒤 E를 누르세요."); return; }
    this.push();
    const fs = [...em.sel].map((k) => +k.split(":")[1]), p = e.p, map = new Map();
    const dupe = (i) => { if (!map.has(i)) { map.set(i, p.v.length); p.v.push(p.v[i].slice()); } return map.get(i); };
    const cnt = new Map(); for (const fi of fs) { const f = p.f[fi]; f.forEach((a, k) => { const b = f[(k + 1) % f.length], key = Math.min(a, b) + "-" + Math.max(a, b); cnt.set(key, (cnt.get(key) || 0) + 1); }); }
    const nrm = new THREE.Vector3();
    for (const fi of fs) {
      const f = p.f[fi]; const a = new THREE.Vector3(...p.v[f[0]]), b = new THREE.Vector3(...p.v[f[1]]), c = new THREE.Vector3(...p.v[f[2]]); nrm.add(b.sub(a).cross(c.sub(a)).normalize());
      for (let k = 0; k < f.length; k++) { const A = f[k], B = f[(k + 1) % f.length]; if (cnt.get(Math.min(A, B) + "-" + Math.max(A, B)) === 1) p.f.push([A, B, dupe(B), dupe(A)]); }
    }
    for (const fi of fs) p.f[fi] = p.f[fi].map(dupe);
    this.rebuildOne(e); this.emDraw();
    const n = nrm.normalize().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (e.rz || 0) * D2R));
    this.modalStart("grab", { axisVec: n });
  },
  // Shift+D: 복제 후 바로 옮기기
  dupGrab() {
    if (this.em) {
      const em = this.em, e = this.ent(em.id); if (em.mode !== "face" || !em.sel.size) return; this.push();
      const map = new Map(), add = []; for (const k of em.sel) { const f = e.p.f[+k.split(":")[1]]; add.push(f.map((i) => { if (!map.has(i)) { map.set(i, e.p.v.length); e.p.v.push(e.p.v[i].slice()); } return map.get(i); })); }
      em.sel.clear(); add.forEach((f) => { e.p.f.push(f); em.sel.add("f:" + (e.p.f.length - 1)); }); this.rebuildOne(e); this.emDraw(); this.modalStart("grab"); return;
    }
    const s = this.selected(); if (!s.length) return; this.push();
    const ids = s.map((e) => { const c = clone(e); c.id = uid(); this.m.ents.push(c); return c.id; }); this.sel = new Set(ids); this.rebuild(); this.emitSel(); this.modalStart("grab", { noPush: true });
  },
  // 가져온 모델을 부품(메쉬)마다 따로 고를 수 있게 나눈다 — 처음엔 한 묶음(그룹)으로 남겨 함께 움직이고, Ctrl+Shift+G로 풀 수 있다
  explodeRef(id, keepGroup) {
    const e = this.ent(id); if (!e || e.type !== "ref" || (e.p || {}).node != null) return 0;
    const R = REF.get(e.p.rel); if (!R || !R.obj) return -1;
    const list = refMeshes(R); if (list.length < 2) return 1;
    this.push();
    const s = e.p.scale || 1, c = R.box.getCenter(new THREE.Vector3()), rz = (e.rz || 0) * D2R, cs = Math.cos(rz), sn = Math.sin(rz), g = keepGroup !== false ? (e.g || "grp" + uid()) : null;
    const made = [];
    list.forEach((m, i) => {
      const part = refPart(R, i); if (!part) return;
      const pc = part.box.getCenter(new THREE.Vector3());
      const dx = (pc.x - c.x) * s * 1000, dy = (pc.y - c.y) * s * 1000, dz = (part.box.min.z - R.box.min.z) * s * 1000;
      const n = { id: uid(), type: "ref", name: (m.name && !/^(mesh|object|node)[_.\d]*$/i.test(m.name) ? m.name : (e.name || "부품") + " " + (i + 1)).replace(/_/g, " "), layer: e.layer, mat: e.mat || "",
        x: Math.round((e.x || 0) + dx * cs - dy * sn), y: Math.round((e.y || 0) + dx * sn + dy * cs), z: Math.round((e.z || 0) + dz), rx: e.rx || 0, ry: e.ry || 0, rz: e.rz || 0,
        p: { rel: e.p.rel, ext: e.p.ext, scale: s, unit: e.p.unit, node: i } };
      if (g) n.g = g;
      if (LED_RE.test(m.name || "") || (Array.isArray(m.material) ? m.material : [m.material]).some((mt) => mt && LED_RE.test(mt.name || ""))) n.screen = true;
      made.push(n);
    });
    this.m.ents = this.m.ents.filter((x) => x.id !== id).concat(made);
    this.sel = new Set(made.map((x) => x.id)); this.changed(); this.emitSel();
    return made.length;
  },
  lockSel(on) { const s = this.selected(); if (!s.length) return; this.push(); s.forEach((e) => { if (on) e.locked = true; else delete e.locked; }); if (on) this.sel.clear(); this.changed(); this.emitSel(); },
  unlockAll() { this.push(); this.m.ents.forEach((e) => delete e.locked); this.changed(); },
  dropSel() { const s = this.selected(); if (!s.length) return; this.push(); s.forEach((e) => { const fz = this.floorSnap; this.floorSnap = true; e.z = this.surfaceZ(e.x || 0, e.y || 0, e.id) || 0; this.floorSnap = fz; }); this.changed(); },
  resetRot() { const s = this.selected(); if (!s.length) return; this.push(); s.forEach((e) => { e.rx = 0; e.ry = 0; e.rz = 0; }); this.changed(); },
  focusSel() {
    const s = this.selected(); if (!s.length) return this.zoomExtents();
    const b = new THREE.Box3(); s.forEach((e) => { const g = this.groups && this.groups[e.id]; if (g) b.expandByObject(g); });
    if (b.isEmpty()) return; const c = b.getCenter(new THREE.Vector3()), r = Math.max(0.5, b.getSize(new THREE.Vector3()).length());
    const dir = this.cam.position.clone().sub(this.ctl.target).normalize();
    this.ctl.target.copy(c); this.cam.position.copy(c.clone().add(dir.multiplyScalar(r * 1.4))); this.ctl.update && this.ctl.update(); this.rfDirty && this.rfDirty();
  },
  setScreen(mode) { const s = this.selected(); if (!s.length) return; this.push(); s.forEach((e) => { if (mode === "auto") delete e.screen; else e.screen = mode === "on"; }); this.changed(); this.emitSel(); },
  setMat(k) { const s = this.selected(); if (!s.length) return; this.push(); s.forEach((e) => { e.mat = k; }); this.changed(); this.emitSel(); },
  hideSel(on) { if (on) { for (const e of this.selected()) e.hidden = true; this.sel.clear(); } else this.m.ents.forEach((e) => delete e.hidden); this.changed(); },
  addPrim(kind) {
    const pr = PRIM[kind]; if (!pr) return; this.push();
    const c = this.cursor3d || new THREE.Vector3(0, 0, 0);
    const e = { id: uid(), type: "mesh", name: { cube: "큐브", plane: "평면", cylinder: "원기둥", sphere: "구" }[kind], layer: (this.m.layers[0] || {}).name || "기본", x: Math.round(c.x), y: Math.round(c.y), z: Math.round(c.z), rz: 0, mat: "white", p: pr() };
    this.m.ents.push(e); this.sel = new Set([e.id]); this.changed(); this.gizmoSync();
  },

  // ---------- G · R · S 모달 (블렌더처럼: 마우스로 움직이고 X·Y·Z로 축 고정, 숫자 입력, Enter 확정, Esc 취소) ----------
  modalStart(kind, o) {
    o = o || {};
    const piv = this.selPivot(); if (!piv) return;
    const pushed = !o.noPush && !(kind === "grab" && o.axisVec); if (pushed) this.push();
    this.modal = { pushed, kind, piv, axis: null, axisVec: o.axisVec || null, typed: "", sx: this.lastMouse ? this.lastMouse.x : 0, sy: this.lastMouse ? this.lastMouse.y : 0, orig: clone(this.em ? [this.ent(this.em.id)] : this.selected()), d: new THREE.Matrix4() };
    if (this.tc) this.tc.getHelper().visible = false;
    this.modalHint();
  },
  modalHint() {
    const m = this.modal; if (!m) return;
    const name = { grab: "이동 (G)", rotate: "회전 (R)", scale: "크기 (S)" }[m.kind];
    this.opts.onModal && this.opts.onModal(name + (m.axis ? " · " + m.axis.toUpperCase() + "축" : m.axisVec ? " · 면 방향" : "") + (m.typed ? " · " + m.typed + (m.kind === "rotate" ? "°" : m.kind === "scale" ? "배" : " mm") : "") + "  — 마우스로 움직이고 클릭·Enter 확정, Esc·오른쪽 클릭 취소, X·Y·Z 축 고정");
  },
  modalMove(ev) {
    const m = this.modal; if (!m) return;
    const r = this.canvas.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
    const ps = m.piv.clone().project(this.cam), cx = ((ps.x + 1) / 2) * r.width, cy = ((1 - ps.y) / 2) * r.height;
    const T = (v) => new THREE.Matrix4().makeTranslation(v.x, v.y, v.z), P = m.piv, toP = T(P), fromP = T(P.clone().negate());
    let D = new THREE.Matrix4(), num = m.typed !== "" && m.typed !== "-" ? Number(m.typed) : null;
    const axisV = m.axisVec || (m.axis ? new THREE.Vector3(m.axis === "x" ? 1 : 0, m.axis === "y" ? 1 : 0, m.axis === "z" ? 1 : 0) : null);
    if (m.kind === "grab") {
      // 화면 이동량 → 피벗 깊이에서의 세계 이동량
      const dist = this.cam.position.distanceTo(P), fov = this.cam.isPerspectiveCamera ? this.cam.fov * D2R : 0, k = this.cam.isPerspectiveCamera ? (2 * dist * Math.tan(fov / 2)) / r.height : (this.cam.top - this.cam.bottom) / this.cam.zoom / r.height;
      const right = new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 1);
      let v = right.multiplyScalar((px - m.sx) * k).add(up.multiplyScalar(-(py - m.sy) * k));
      if (axisV) { const a = axisV.clone().normalize(); v = a.multiplyScalar(num != null ? num * MM : v.dot(a)); }
      else if (num != null) v = new THREE.Vector3(num * MM, 0, 0);
      if (this.snapOn && num == null) { const g = this.grid * MM; v.set(Math.round(v.x / g) * g, Math.round(v.y / g) * g, Math.round(v.z / g) * g); }
      D = T(v); this.liveLabel = { pos: P.clone().add(v), text: fmt(v.length() / MM) };
    } else if (m.kind === "rotate") {
      let ang = Math.atan2(py - cy, px - cx) - Math.atan2(m.sy - cy, m.sx - cx); ang = -ang;
      if (num != null) ang = num * D2R; else if (this.snapOn || ev.ctrlKey) ang = Math.round(ang / (5 * D2R)) * 5 * D2R;
      const ax = axisV ? axisV.clone().normalize() : new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 2).normalize();
      D = toP.clone().multiply(new THREE.Matrix4().makeRotationAxis(ax, ang)).multiply(fromP); this.liveLabel = { pos: P, text: Math.round(ang / D2R) + "°" };
    } else {
      const d0 = Math.hypot(m.sx - cx, m.sy - cy) || 1; let s = num != null ? num : Math.hypot(px - cx, py - cy) / d0; if (num == null && (this.snapOn || ev.ctrlKey)) s = Math.round(s * 20) / 20;
      const sv = axisV ? new THREE.Vector3(1, 1, 1).add(axisV.clone().normalize().multiplyScalar(s - 1)) : new THREE.Vector3(s, s, s);
      D = toP.clone().multiply(new THREE.Matrix4().makeScale(sv.x, sv.y, sv.z)).multiply(fromP); this.liveLabel = { pos: P, text: "× " + Math.round(s * 100) / 100 };
    }
    m.d = D; m.last = ev; this.applyDelta(D, m.orig);
  },
  modalEnd(ok) {
    const m = this.modal; if (!m) return; this.modal = null; this.liveLabel = null; this.opts.onModal && this.opts.onModal("");
    if (!ok) { this.applyDelta(new THREE.Matrix4(), m.orig); if (m.pushed && this.undoS.length) this.undoS.pop(); }
    this.changed(); if (this.em) this.emDraw(); this.gizmoSync();
  },
  // ---------- 더 많은 편집 도구 (점·선·면) ----------
  emCtx() { const em = this.em, e = em && this.ent(em.id); return e ? { em, e, p: e.p } : null; },
  emFaces() { const c = this.emCtx(); if (!c) return []; if (c.em.mode === "face") return [...c.em.sel].map((k) => +k.split(":")[1]); const vs = new Set(this.emVerts()); return c.p.f.map((f, i) => (f.every((v) => vs.has(v)) ? i : -1)).filter((i) => i >= 0); },
  emDone(c, msg) { this.emCompact(c.e); this.rebuildOne(c.e); this.emDraw(); this.gizmoSync(); this.opts.onChange && this.opts.onChange(this.m); if (msg) this.opts.onToast && this.opts.onToast(msg); },
  // I: 면 안쪽으로 한 겹 (인셋) — 이어서 마우스로 두께 조절은 S(크기)로
  emInset(t) {
    const c = this.emCtx(); const fs = this.emFaces(); if (!c || !fs.length) return this.opts.onToast && this.opts.onToast("면을 고른 뒤 I를 누르세요.");
    this.push(); t = t == null ? 0.25 : t; const p = c.p, newSel = [];
    for (const fi of fs) {
      const f = p.f[fi], cen = f.reduce((a, i) => a.add(new THREE.Vector3(...p.v[i])), new THREE.Vector3()).multiplyScalar(1 / f.length);
      const inner = f.map((i) => { const v = new THREE.Vector3(...p.v[i]).lerp(cen, t); p.v.push([Math.round(v.x * 10) / 10, Math.round(v.y * 10) / 10, Math.round(v.z * 10) / 10]); return p.v.length - 1; });
      for (let k = 0; k < f.length; k++) p.f.push([f[k], f[(k + 1) % f.length], inner[(k + 1) % f.length], inner[k]]);
      p.f[fi] = inner; newSel.push(fi);
    }
    c.em.mode = "face"; c.em.sel = new Set(newSel.map((i) => "f:" + i)); this.emDone(c, "면 안쪽에 한 겹을 만들었어요 — S로 크기, E로 밀어내기");
  },
  // 고른 면을 4등분(사각형) · 3등분(삼각형) — 더 잘게 다듬을 수 있게
  emSubdivide() {
    const c = this.emCtx(); const fs = this.emFaces(); if (!c || !fs.length) return this.opts.onToast && this.opts.onToast("나눌 면을 고르세요.");
    this.push(); const p = c.p, mid = new Map();
    const M = (a, b) => { const k = Math.min(a, b) + "-" + Math.max(a, b); if (!mid.has(k)) { const A = p.v[a], B = p.v[b]; p.v.push([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2]); mid.set(k, p.v.length - 1); } return mid.get(k); };
    const keep = [], add = [], set = new Set(fs);
    p.f.forEach((f, i) => {
      if (!set.has(i)) return keep.push(f);
      if (f.length === 4) { const [a, b, cc, d] = f, ab = M(a, b), bc = M(b, cc), cd = M(cc, d), da = M(d, a); p.v.push(f.reduce((s0, j) => [s0[0] + p.v[j][0] / 4, s0[1] + p.v[j][1] / 4, s0[2] + p.v[j][2] / 4], [0, 0, 0])); const o = p.v.length - 1; add.push([a, ab, o, da], [ab, b, bc, o], [o, bc, cc, cd], [da, o, cd, d]); }
      else if (f.length === 3) { const [a, b, cc] = f, ab = M(a, b), bc = M(b, cc), ca = M(cc, a); add.push([a, ab, ca], [ab, b, bc], [ca, bc, cc], [ab, bc, ca]); }
      else { p.v.push(f.reduce((s0, j) => [s0[0] + p.v[j][0] / f.length, s0[1] + p.v[j][1] / f.length, s0[2] + p.v[j][2] / f.length], [0, 0, 0])); const o = p.v.length - 1; f.forEach((a, k) => { const b = f[(k + 1) % f.length]; add.push([a, M(a, b), o, M(f[(k - 1 + f.length) % f.length], a)]); }); }
    });
    p.f = keep.concat(add); c.em.sel = new Set(add.map((_, i) => "f:" + (keep.length + i))); c.em.mode = "face"; this.emDone(c, "면을 잘게 나눴어요");
  },
  // M: 고른 점을 가운데 한 점으로 합치기
  emMerge() {
    const c = this.emCtx(); const vs = this.emVerts(); if (!c || vs.length < 2) return this.opts.onToast && this.opts.onToast("합칠 점을 두 개 이상 고르세요.");
    this.push(); const p = c.p, cen = vs.reduce((a, i) => [a[0] + p.v[i][0] / vs.length, a[1] + p.v[i][1] / vs.length, a[2] + p.v[i][2] / vs.length], [0, 0, 0]), keep = vs[0], set = new Set(vs);
    p.v[keep] = cen.map((x) => Math.round(x * 10) / 10);
    p.f = p.f.map((f) => { const g = []; for (const i of f) { const j = set.has(i) ? keep : i; if (g[g.length - 1] !== j) g.push(j); } if (g.length > 1 && g[0] === g[g.length - 1]) g.pop(); return g; }).filter((f) => f.length >= 3);
    c.em.mode = "vert"; c.em.sel = new Set(["v:" + keep]); this.emDone(c, vs.length + "개 점을 하나로 합쳤어요");
  },
  // F: 고른 점들로 새 면 만들기 (둘레 순서대로)
  emFill() {
    const c = this.emCtx(); const vs = this.emVerts(); if (!c || vs.length < 3) return this.opts.onToast && this.opts.onToast("면을 만들 점을 세 개 이상 고르세요.");
    this.push(); const p = c.p, P = vs.map((i) => new THREE.Vector3(...p.v[i])), cen = P.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / P.length);
    const n = new THREE.Vector3(); for (let i = 0; i < P.length; i++) n.add(P[i].clone().sub(cen).cross(P[(i + 1) % P.length].clone().sub(cen))); if (n.lengthSq() < 1e-6) n.set(0, 0, 1); n.normalize();
    const u = P[0].clone().sub(cen).normalize(), w = n.clone().cross(u);
    const ord = vs.map((i, k) => [i, Math.atan2(P[k].clone().sub(cen).dot(w), P[k].clone().sub(cen).dot(u))]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
    p.f.push(ord); c.em.mode = "face"; c.em.sel = new Set(["f:" + (p.f.length - 1)]); this.emDone(c, "새 면을 만들었어요");
  },
  // 선 나누기: 고른 선 가운데에 점 넣기
  emSplitEdges() {
    const c = this.emCtx(); if (!c || c.em.mode !== "edge" || !c.em.sel.size) return this.opts.onToast && this.opts.onToast("선 모드(2)에서 선을 고르세요.");
    this.push(); const p = c.p, add = [];
    for (const k of c.em.sel) { const [a, b] = k.slice(2).split("-").map(Number), A = p.v[a], B = p.v[b]; p.v.push([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2]); const m = p.v.length - 1; add.push(m); p.f = p.f.map((f) => { const g = []; f.forEach((x, i) => { g.push(x); const y = f[(i + 1) % f.length]; if ((x === a && y === b) || (x === b && y === a)) g.push(m); }); return g; }); }
    c.em.mode = "vert"; c.em.sel = new Set(add.map((i) => "v:" + i)); this.emDone(c, "선 가운데에 점을 넣었어요");
  },
  emFlip() { const c = this.emCtx(); const fs = this.emFaces(); if (!c) return; this.push(); const set = new Set(fs.length ? fs : c.p.f.map((_, i) => i)); c.p.f = c.p.f.map((f, i) => (set.has(i) ? f.slice().reverse() : f)); this.emDone(c, "면 방향을 뒤집었어요"); },
  // L: 이어진 것 모두 고르기
  emLinked() {
    const c = this.emCtx(); if (!c) return; const p = c.p, start = new Set(this.emVerts()); if (!start.size) return;
    const adj = new Map(); p.f.forEach((f) => f.forEach((a) => f.forEach((b) => { if (a !== b) (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); })));
    const seen = new Set(start), st = [...start]; while (st.length) { const a = st.pop(); for (const b of adj.get(a) || []) if (!seen.has(b)) { seen.add(b); st.push(b); } }
    const m = c.em.mode; c.em.sel = new Set(m === "vert" ? [...seen].map((i) => "v:" + i) : m === "face" ? p.f.map((f, i) => (f.every((v) => seen.has(v)) ? "f:" + i : null)).filter(Boolean) : meshEdges(p).filter(([a, b]) => seen.has(a) && seen.has(b)).map(([a, b]) => "e:" + a + "-" + b));
    this.emDraw(); this.gizmoSync();
  },
  // P: 고른 면을 따로 떼어 새 부재로
  emSeparate() {
    const c = this.emCtx(); const fs = this.emFaces(); if (!c || !fs.length) return this.opts.onToast && this.opts.onToast("떼어 낼 면을 고르세요.");
    this.push(); const set = new Set(fs), p = c.p, nf = p.f.filter((_, i) => set.has(i)), map = new Map(), nv = [];
    const f2 = nf.map((f) => f.map((i) => { if (!map.has(i)) { map.set(i, nv.length); nv.push(p.v[i].slice()); } return map.get(i); }));
    p.f = p.f.filter((_, i) => !set.has(i)); c.em.sel.clear();
    const ne = Object.assign(clone(c.e), { id: uid(), name: (c.e.name || "메쉬") + " 조각", p: { v: nv, f: f2 } }); this.m.ents.push(ne);
    this.emDone(c, "고른 면을 새 부재로 떼어 냈어요"); this.rebuild();
  },
  // 오브젝트: 메쉬 합치기(Ctrl+J) · 좌우 대칭 복사
  joinMeshes() {
    const s = this.selected().filter((e) => e.type === "mesh"); if (s.length < 2) return this.opts.onToast && this.opts.onToast("합칠 메쉬를 두 개 이상 고르세요 (Tab으로 메쉬가 된 것).");
    this.push(); const base = s[0], Mi = this.entMatrix(base).invert();
    for (const o of s.slice(1)) { const M = this.entMatrix(o), off = base.p.v.length; for (const v of o.p.v) { const w = new THREE.Vector3(...v).multiplyScalar(MM).applyMatrix4(M).applyMatrix4(Mi).multiplyScalar(1 / MM); base.p.v.push([Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10, Math.round(w.z * 10) / 10]); } for (const f of o.p.f) base.p.f.push(f.map((i) => i + off)); this.m.ents = this.m.ents.filter((e) => e !== o); }
    this.sel = new Set([base.id]); this.changed(); this.opts.onToast && this.opts.onToast(s.length + "개를 한 메쉬로 합쳤어요");
  },
  mirrorSel(axis) {
    const s = this.selected(); if (!s.length) return; this.push(); const ids = [];
    for (const e of s) { const c = clone(e); c.id = uid(); if (axis === "x") c.x = -c.x; else c.y = -c.y; if (c.type === "mesh") { c.p.v = c.p.v.map(([x, y, z]) => (axis === "x" ? [-x, y, z] : [x, -y, z])); c.p.f = c.p.f.map((f) => f.slice().reverse()); c.rz = -(c.rz || 0); } else c.rz = 180 - (c.rz || 0); this.m.ents.push(c); ids.push(c.id); }
    this.sel = new Set(ids); this.changed(); this.opts.onToast && this.opts.onToast("반대편에 대칭으로 복사했어요 (" + axis.toUpperCase() + " 기준)");
  },
  // ---------- 시네마 4D 단축키 ----------
  c4dKey(ev) {
    const k = ev.key, low = k.toLowerCase(), ctrl = ev.ctrlKey || ev.metaKey;
    if (this.modal) return this.blenderKey(ev);
    if (ctrl && low === "a") { if (this.em) this.emSelectAll(true); else this.setSel(this.m.ents.filter((e) => this.layerVis(e.layer) && !e.hidden).map((e) => e.id)); return true; }
    if (ctrl) return false;
    if (k === "Tab" || k === "Enter") { this.editToggle(); return true; }
    if (this.em && ["1", "2", "3"].includes(k)) { this.emSetMode({ 1: "vert", 2: "edge", 3: "face" }[k]); return true; }
    if (low === "e") { this.gizmoSet("translate"); return true; }
    if (low === "r") { this.gizmoSet("rotate"); return true; }
    if (low === "t" || low === "s") { this.gizmoSet("scale"); return true; }
    if (low === "d" && this.em) { this.emExtrude(); return true; }
    if (low === "i" && this.em) { this.emInset(); return true; }
    if (low === "m" && this.em) { this.emMerge(); return true; }
    if (k === "Delete" || k === "Backspace") { if (this.em) this.emDelete(); else this.del(); return true; }
    if (k === "Escape") { if (this.em) this.emSelectAll(false); else this.setSel([]); return true; }
    return false;
  },
  // ---------- 블렌더 단축키 ----------
  blenderKey(ev) {
    const k = ev.key, low = k.toLowerCase(), ctrl = ev.ctrlKey || ev.metaKey;
    if (this.modal) {
      const m = this.modal;
      if (k === "Escape") { this.modalEnd(false); return true; }
      if (k === "Enter") { this.modalEnd(true); return true; }
      if (["x", "y", "z"].includes(low) && !ctrl) { m.axisVec = null; m.axis = m.axis === low ? null : low; this.modalHint(); if (m.last) this.modalMove(m.last); return true; }
      if (/^[0-9.\-]$/.test(k)) { m.typed += k; this.modalHint(); this.modalMove(m.last || { clientX: m.sx + this.canvas.getBoundingClientRect().left, clientY: m.sy + this.canvas.getBoundingClientRect().top }); return true; }
      if (k === "Backspace") { m.typed = m.typed.slice(0, -1); this.modalHint(); if (m.last) this.modalMove(m.last); return true; }
      return true;
    }
    if (ctrl && (ev.key === "j" || ev.key === "J") && !this.em) { this.joinMeshes(); return true; }
    if (ctrl) return false;
    if (k === "Tab") { this.editToggle(); return true; }
    if (this.em && ["1", "2", "3"].includes(k)) { this.emSetMode({ 1: "vert", 2: "edge", 3: "face" }[k]); return true; }
    // G·R·S: 먼저 그 기즈모(X·Y·Z 손잡이 모두)로 바꾸고, 한 번 더 누르면 블렌더처럼 마우스로 바로 움직이기
    if ((low === "g" || low === "r" || low === "s") && !ev.shiftKey) {
      const gm = { g: "translate", r: "rotate", s: "scale" }[low], md = { g: "grab", r: "rotate", s: "scale" }[low];
      if (this.gizmoMode !== gm) { this.gizmoSet(gm); this.opts.onToast && this.opts.onToast({ translate: "이동", rotate: "회전", scale: "크기" }[gm] + " 기즈모 — X·Y·Z 손잡이를 끌거나, " + low.toUpperCase() + "를 한 번 더 누르면 마우스로 바로"); }
      else this.modalStart(md);
      return true;
    }
    if (low === "e" && this.em) { this.emExtrude(); return true; }
    if (low === "i" && this.em) { this.emInset(); return true; }
    if (low === "m" && this.em) { this.emMerge(); return true; }
    if (low === "f" && this.em) { this.emFill(); return true; }
    if (low === "l" && this.em) { this.emLinked(); return true; }
    if (low === "p" && this.em) { this.emSeparate(); return true; }
    if (low === "d" && ev.shiftKey) { this.dupGrab(); return true; }
    if (low === "a" && ev.altKey) { if (this.em) this.emSelectAll(false); else this.setSel([]); return true; }
    if (low === "a" && ev.shiftKey && !this.em) { this.opts.onAddMenu && this.opts.onAddMenu(); return true; }
    if (low === "a") { if (this.em) this.emSelectAll(true); else this.setSel(this.m.ents.filter((e) => this.layerVis(e.layer) && !e.hidden).map((e) => e.id)); return true; }
    if (low === "x" || k === "Delete") { if (this.em) this.emDelete(); else this.del(); return true; }
    if (low === "h") { if (!this.em) this.hideSel(!ev.altKey); return true; }
    if (low === "w") { const order = ["translate", "rotate", "scale", "none"]; this.gizmoSet(order[(order.indexOf(this.gizmoMode) + 1) % order.length]); return true; }
    return false;
  },
  // 재질 끌어다 놓기: 놓은 자리의 부재에 입힌다 (색 칩이면 그 색의 재질을 새로 만든다)
  dropMat(ev, key) {
    const h = this.pick(ev); if (!h) return false;
    if (/^#[0-9a-f]{6}$/i.test(key)) { const k = "c_" + key.slice(1).toLowerCase(); this.m.mats = this.m.mats || {}; if (!this.m.mats[k] && !MATS[k]) this.m.mats[k] = { ko: "색 " + key, color: key, rough: 0.55 }; key = k; }
    this.push(); const e = this.ent(h.id); if (!e) return false; e.mat = key; this.changed(); return true;
  },
});

// ---------- 다른 3D 프로그램 모델 (GLB·OBJ·FBX·STL·DAE·PLY·3MF·3DS · 스케치업은 DAE로 바꿔서) ----------
TYPES.ref = TYPES.ref || { ko: "가져온 모델", mat: "", layer: "기본", def: {} };
const REF = new Map(); // rel → { obj, bb, err, p }
const LED_RE = /(^|[^a-z])(led|screen|display|video ?wall|ledwall)([^a-z]|$)|스크린|엘이디|전광판|화면/i;
const YUP = { ".glb": 1, ".gltf": 1, ".obj": 1, ".fbx": 1, ".dae": 1 };
function stdMat(m) {
  if (!m || m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) return m;
  const n = new THREE.MeshStandardMaterial({ color: m.color ? m.color.clone() : 0xcccccc, map: m.map || null, transparent: !!m.transparent, opacity: m.opacity == null ? 1 : m.opacity, side: THREE.DoubleSide, roughness: 0.6, metalness: 0, vertexColors: !!m.vertexColors });
  if (m.emissive) n.emissive = m.emissive.clone(); if (n.map) n.map.colorSpace = THREE.SRGBColorSpace; return n;
}
async function loadRef(rel, ext) {
  const pid = (window.CU && CU.pid) || (typeof S !== "undefined" && S.cur && S.cur.id); if (!pid) throw new Error("프로젝트가 열려 있지 않아요");
  const { url, dir } = await call("cad:fileUrl", { id: pid, rel });
  const L = await import("./vendor/loaders.bundle.js");
  const mgr = new THREE.LoadingManager(); const sep = dir.includes("\\") ? "\\" : "/";
  mgr.setURLModifier((u) => (/^(data:|blob:|\/file\?)/.test(u) || u === url ? u : "/file?p=" + encodeURIComponent(dir + sep + decodeURIComponent(u.split(/[\\/]/).pop().split("?")[0]))));
  let obj;
  if (ext === ".glb" || ext === ".gltf") obj = (await new L.GLTFLoader(mgr).loadAsync(url)).scene;
  else if (ext === ".fbx") obj = await new L.FBXLoader(mgr).loadAsync(url);
  else if (ext === ".dae") obj = (await new L.ColladaLoader(mgr).loadAsync(url)).scene;
  else if (ext === ".3mf") obj = await new L.ThreeMFLoader(mgr).loadAsync(url);
  else if (ext === ".3ds") obj = await new L.TDSLoader(mgr).loadAsync(url);
  else if (ext === ".obj") {
    const txt = await (await fetch(url)).text(), ml = /^mtllib\s+(.+)$/m.exec(txt), ol = new L.OBJLoader(mgr);
    if (ml) { try { const mats = await new L.MTLLoader(mgr).loadAsync(ml[1].trim()); mats.preload(); ol.setMaterials(mats); } catch {} }
    obj = ol.parse(txt);
  } else if (ext === ".stl" || ext === ".ply") {
    const geo = await (ext === ".stl" ? new L.STLLoader(mgr) : new L.PLYLoader(mgr)).loadAsync(url); geo.computeVertexNormals();
    obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xd9d9de, roughness: 0.55, vertexColors: !!geo.getAttribute("color") }));
  } else throw new Error("이 형식은 아직 못 열어요: " + ext);
  obj.traverse((o) => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map(stdMat) : stdMat(o.material); o.castShadow = o.receiveShadow = true; } if (o.isLight || o.isCamera) o.visible = false; });
  // Y가 위인 형식은 Z가 위인 무대 좌표로 세운다
  const wrap = new THREE.Group(); if (YUP[ext]) wrap.rotation.x = Math.PI / 2; wrap.add(obj); wrap.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrap);
  return { obj: wrap, box };
}
// 가져온 모델 안의 메쉬 목록 (보이는 것만, 순번 고정)
function refMeshes(R) { if (!R.meshes) { R.meshes = []; R.obj.updateMatrixWorld(true); R.obj.traverse((o) => { if (o.isMesh && o.visible !== false) R.meshes.push(o); }); } return R.meshes; }
function refPart(R, idx) {
  R.parts = R.parts || {};
  if (R.parts[idx]) return { obj: R.parts[idx].obj.clone(true), box: R.parts[idx].box };
  const src = refMeshes(R)[idx]; if (!src) return null;
  const m = new THREE.Mesh(src.geometry, src.material); m.name = src.name; m.castShadow = m.receiveShadow = true;
  m.applyMatrix4(src.matrixWorld); // 원본 모델 안의 자리·크기 그대로 (Z가 위로 세운 뒤)
  const wrap = new THREE.Group(); wrap.add(m); wrap.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrap);
  R.parts[idx] = { obj: wrap, box };
  return { obj: wrap.clone(true), box };
}
function buildRef(g, e, sel) {
  const p = e.p || {}, key = p.rel;
  let R = REF.get(key);
  if (!R) {
    R = { pending: true }; REF.set(key, R);
    loadRef(p.rel, p.ext).then((r) => { Object.assign(R, r, { pending: false }); window.CU && CU.ed && (CU.ed.rebuild(), CU.ed.rfDirty && CU.ed.rfDirty()); window.dispatchEvent(new Event("cad-ref-loaded")); })
      .catch((err) => { R.pending = false; R.err = err.message || String(err); window.toast && toast("모델을 열지 못했어요: " + R.err, true); });
  }
  const sc = (p.scale || 1) / MM; // 파일 1단위 = scale m → 장면(mm 기준 MM)
  if (R.obj) {
    // 처음 한 번: 단위 자동 추정(아주 크면 mm, 꽤 크면 cm) · 바닥 가운데로 맞추기
    if (p.scale == null) { const s0 = R.box.getSize(new THREE.Vector3()), m = Math.max(s0.x, s0.y, s0.z); p.scale = m > 500 ? 0.001 : m > 50 ? 0.01 : 1; p.unit = p.scale === 0.001 ? "mm" : p.scale === 0.01 ? "cm" : "m"; }
    const s = p.scale / MM * MM;
    let inner, c, bxN = R.box;
    if (p.node != null) {
      // 부품 하나만: 원본에서 그 메쉬만 남긴 사본 (위치는 부품 바닥 가운데 기준)
      const part = refPart(R, p.node); if (part) { inner = part.obj; bxN = part.box; }
    }
    if (!inner) inner = R.obj.clone(true);
    c = bxN.getCenter(new THREE.Vector3());
    inner.position.set(-c.x * s, -c.y * s, -bxN.min.z * s); inner.scale.setScalar(s);
    // 사용자가 재질을 입혔으면 전체에
    if (e.mat) { const mt = material(e.mat, sel, true); inner.traverse((o) => { if (o.isMesh) o.material = mt; }); }
    else if (sel) inner.traverse((o) => { if (o.isMesh) { o.material = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => { const k = m.clone(); k.emissive = new THREE.Color("#3b4bd6"); k.emissiveIntensity = 0.35; return k; }); if (o.material.length === 1) o.material = o.material[0]; } });
    g.add(inner);
    const sz = bxN.getSize(new THREE.Vector3()).multiplyScalar(p.scale * 1000);
    p.size = [Math.round(sz.x), Math.round(sz.y), Math.round(sz.z)];
    p.bb = [-p.size[0] / 2, -p.size[1] / 2, 0, p.size[0] / 2, p.size[1] / 2, p.size[2]];
  } else {
    const z = p.size || [1000, 1000, 1000];
    const bx = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(z[0] * MM, z[1] * MM, z[2] * MM)), new THREE.LineBasicMaterial({ color: R.err ? "#ff6b6b" : "#8b9bff" })); bx.position.z = (z[2] * MM) / 2; g.add(bx);
  }
  const z = p.size || [1000, 1000, 1000];
  const hit = new THREE.Mesh(new THREE.BoxGeometry(z[0] * MM, z[1] * MM, z[2] * MM), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = (z[2] * MM) / 2; hit.userData.hit = true; g.add(hit);
}
Object.assign(Editor.prototype, {
  // 3D 파일을 화면에 끌어다 놓으면: 올리고 → 프로젝트 폴더에 복사 → 놓은 자리에 '가져온 모델'로
  // 이미 만들어진 모델 파일(GLB 등)을 장면에 넣는다 — AI 모델링(블렌더) 결과용
  addModels(models, at) {
    this.push();
    const ids = [];
    models.forEach((m, i) => { const e = { id: uid(), type: "ref", name: String(m.name || "모델").replace(/\.[^.]+$/, ""), layer: (this.m.layers[0] || {}).name || "기본", x: Math.round(at ? at.x : 0) + i * 500, y: Math.round(at ? at.y : 0), z: 0, rz: 0, mat: "", p: { rel: m.rel, ext: m.ext } }; this.m.ents.push(e); ids.push(e.id); });
    this.sel = new Set(ids); this.changed(); return ids.length;
  },
  async importDrop(ev, files) {
    const arr = [...files]; if (!arr.length) return;
    const pid = window.CU && CU.pid; if (!pid) return;
    const at0 = ev && ev.noAt ? null : this.planePoint(ev), at = at0 ? at0.clone().multiplyScalar(1 / MM) : null;
    try {
      this.opts.onToast && this.opts.onToast("모델을 가져오는 중이에요…");
      const up = []; for (const f of arr) up.push({ src: await upload(f, f.name), name: f.name });
      let r;
      try { r = await call("cad:importFiles", { id: pid, files: up }); }
      catch (e) {
        if (!/NEED_SKP_ADDON/.test(e.message || "")) throw e;
        // 스케치업이 없는 PC: 블렌더로 바꿔도 될지 한 번만 묻는다 (변환 도구를 처음 한 번 내려받음)
        const ok = await new Promise((res) => {
          const m = dialogBox('<h2>.skp 파일을 바꿔서 불러올까요?</h2><p>이 PC에 스케치업이 없어서, 설치된 <b>블렌더</b>로 .skp를 GLB로 바꿔 불러와요.</p>' +
            '<p class="muted">처음 한 번 공개 변환 도구(블렌더용 SketchUp Importer, github.com/martijnberger/pyslapi)를 내려받아 이 앱 폴더에만 둬요. 블렌더 설정은 바꾸지 않아요. 스케치업 2025 파일까지 읽을 수 있어요.</p>' +
            '<div class="row end"><button class="btn" id="skpNo">취소</button><button class="btn primary" id="skpYes">내려받고 바꾸기</button></div>');
          $("#skpNo", m).onclick = () => { closeDialog(); res(false); };
          $("#skpYes", m).onclick = () => { closeDialog(); res(true); };
        });
        if (!ok) { this.opts.onToast && this.opts.onToast("취소했어요. 스케치업에서 DAE·OBJ로 내보내 넣어도 돼요."); return; }
        this.opts.onToast && this.opts.onToast("블렌더로 .skp를 바꾸는 중이에요… (보통 10초~1분)");
        r = await call("cad:importFiles", { id: pid, files: up, allowAddon: true });
      }
      this.push();
      let i = 0;
      for (const m of r.models) {
        const e = { id: uid(), type: "ref", name: m.name.replace(/\.[^.]+$/, ""), layer: (this.m.layers[0] || {}).name || "기본", x: Math.round(at ? at.x : 0) + i * 500, y: Math.round(at ? at.y : 0), z: 0, rz: 0, mat: "", p: { rel: m.rel, ext: m.ext } };
        this.m.ents.push(e); i++;
      }
      this.sel = new Set(this.m.ents.slice(-r.models.length).map((e) => e.id)); this.changed();
      this.opts.onToast && this.opts.onToast(r.models.length + "개 모델을 가져왔어요. 단위가 안 맞으면 오른쪽 '배율'을 바꿔 주세요. Tab을 누르면 점·선·면으로 고칠 수 있어요.");
    } catch (err) { this.opts.onToast && this.opts.onToast("가져오지 못했어요: " + (err.message || err)); }
  },
});
window.CAD = { buildEnt: (e) => { const g = build(e, false); g.userData.id = e.id; return g; }, useMats: (m) => { CUSTOM = m || {}; }, QUICK_COLORS, PRIM, Editor, TYPES, MATS, matDef: (k) => matDef(k), LAYER_COLORS, newModel, ledInfo, entSize, toOBJ, toDXF, sheetSVG, fromSpec, fmt, camFov, DRAPE_KO };
window.dispatchEvent(new Event("cad-ready"));
