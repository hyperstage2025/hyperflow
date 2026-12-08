// STAGE CAD — 앱 안의 3D 모델러 (스케치업 방식). 단위: 모델 mm, 화면 m. Z가 위.
// 도구: 선택 · 선 · 사각형 · 원 · 밀고 당기기 · 이동(Ctrl 복사) · 회전 · 크기 · 오프셋 · 줄자 · 치수 · 지우개 · 페인트 · 궤도 · 이동(화면)
// 부재: 무대 덱 · 계단 · 트러스 · 타워 · LED 월 · 무빙 라이트 · 스피커 · 객석 · 사람(크기 비교) · 상자 · 원기둥
// 수치 입력(VCB) · 스냅(격자 · 끝점 · 가운데점) · 축 고정(→ X · ← Y · ↑ Z) · 레이어 · 재질 · 실행 취소 · 단면 · 평행 투영
import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { installNav } from "./navkit.js";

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
};
const LAYER_COLORS = { 기본: "#c9cdd8", 무대: "#8a90a0", LED: "#8b9bff", 조명: "#f2b14c", 트러스: "#a3a9b8", 음향: "#7fe0aa", 객석: "#c9a8ff", 사람: "#e0a8a8", "가져온 도면": "#6a7080" };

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
      const H = p.h, k = H / 1700, mt = material(mat, sel), add = (geo, x, y, z, rx, rz) => { const m = new THREE.Mesh(geo, mt); m.position.set(x * k * MM, y * k * MM, z * k * MM); if (rx) m.rotation.x = rx; if (rz) m.rotation.z = rz; m.castShadow = true; g.add(m); return m; };
      const cap = (r, l) => { const geo = new THREE.CapsuleGeometry(r * k * MM, l * k * MM, 4, 10); geo.rotateX(Math.PI / 2); return geo; };
      add(new THREE.SphereGeometry(105 * k * MM, 16, 12), 0, 0, 1590);
      add(cap(150, 420), 0, 0, 1180);
      add(cap(62, 760), -95, 0, 450); add(cap(62, 760), 95, 0, 450);
      if (p.pose === 1) { add(cap(48, 560), -250, 0, 1500, 0, 0.35); add(cap(48, 560), 250, 0, 1500, 0, -0.35); }
      else { add(cap(48, 560), -205, 0, 1100, 0, -0.08); add(cap(48, 560), 205, 0, 1100, 0, 0.08); }
      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.5 * k, 0.3 * k, H * MM), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = H / 2 * MM; hit.userData.hit = true; g.add(hit);
      break;
    }
  }
  g.position.set((e.x || 0) * MM, (e.y || 0) * MM, (e.z || 0) * MM);
  g.rotation.z = (e.rz || 0) * D2R;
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
  else if (e.type === "cyl") loc = Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * 6.283) * e.p.r, Math.sin((i / 24) * 6.283) * e.p.r]);
  else loc = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  return loc.map(([x, y]) => [e.x + x * c - y * s, e.y + x * s + y * c]);
}
function zRange(e) {
  const [, , h] = entSize(e);
  if (e.type === "light") return [e.z - 700, e.z];
  if (e.type === "speaker") return [e.z - e.p.n * 300, e.z];
  if (e.type === "truss") return [e.z, e.z + e.p.size];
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
    this.tip = document.createElement("div"); this.tip.className = "cad-tip"; host.appendChild(this.tip);
    this.rebuild(); this.bind(); this.resize();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    let seenVer = matVer;
    const loop = () => { if (this.dead) return; this.raf = requestAnimationFrame(loop); if (!this.canvas.isConnected) return; this.ctl.update(); if (seenVer !== matVer) { seenVer = matVer; this.rebuild(); } this.r.render(this.scene, this.cam); this.drawLabels(); };
    loop();
    if (this.m.ents.length) setTimeout(() => this.zoomExtents(), 30);
  }
  dispose() { this.dead = true; cancelAnimationFrame(this.raf); try { this.ro.disconnect(); } catch {} this.r.dispose(); this.unbind && this.unbind(); this.navOff && this.navOff(); }
  resize() {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600;
    this.r.setSize(w, h, false); this.canvas.style.width = w + "px"; this.canvas.style.height = h + "px";
    this.pcam.aspect = w / h; this.pcam.updateProjectionMatrix();
    const k = this.ocam.top; this.ocam.left = -k * (w / h); this.ocam.right = k * (w / h); this.ocam.updateProjectionMatrix();
  }
  // ---------- 모델 변경 ----------
  push() { this.undoS.push(JSON.stringify(this.m)); if (this.undoS.length > 80) this.undoS.shift(); this.redoS = []; }
  changed(noRebuild) { if (!noRebuild) this.rebuild(); this.opts.onChange && this.opts.onChange(this.m); this.emitSel(); }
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
    this.root.clear(); this.groups = {};
    for (const e of this.m.ents) {
      if (!this.layerVis(e.layer)) continue;
      const g = build(e, this.sel.has(e.id)); this.groups[e.id] = g; this.root.add(g);
      if (this.section) g.traverse((o) => { if (o.material && !Array.isArray(o.material)) { o.material = o.material.clone(); o.material.clippingPlanes = [this.section.plane]; } });
    }
    this.buildDims();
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
    for (const g of this.m.guides || []) {
      const a = new THREE.Vector3(...g.a).multiplyScalar(MM), b = new THREE.Vector3(...g.b).multiplyScalar(MM);
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), gm); l.computeLineDistances(); l.renderOrder = 997; this.dimG.add(l);
    }
  }
  drawLabels() {
    // 화면 위 글자(치수 · 실시간 길이) — 스타일 속성을 HTML에 쓰지 않고 요소에 직접 넣는다(보안 정책)
    const w = this.host.clientWidth, h = this.host.clientHeight, items = [];
    const put = (v, text, cls) => { const p = v.clone().project(this.cam); if (p.z > 1 || p.z < -1) return; items.push([((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h, text, cls || "cad-lb"]); };
    for (const l of this.dimLabels || []) put(l.pos, l.text);
    if (this.liveLabel) put(this.liveLabel.pos, this.liveLabel.text, "cad-lb live");
    const pool = this.labels.children;
    while (pool.length < items.length) this.labels.appendChild(document.createElement("span"));
    for (let i = 0; i < pool.length; i++) {
      const el = pool[i], it = items[i];
      if (!it) { el.hidden = true; continue; }
      el.hidden = false; if (el.className !== it[3]) el.className = it[3]; if (el.textContent !== it[2]) el.textContent = it[2];
      el.style.left = it[0].toFixed(0) + "px"; el.style.top = it[1].toFixed(0) + "px";
    }
  }
  // ---------- 화면 → 모델 좌표 ----------
  ndc(ev) { const r = this.canvas.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); }
  pick(ev) {
    this.ray.setFromCamera(this.ndc(ev), this.cam);
    const hits = this.ray.intersectObjects(this.root.children, true).filter((h) => !h.object.userData.edge && h.object.type !== "LineSegments");
    for (const h of hits) { let o = h.object; while (o && !o.userData.id) o = o.parent; if (o) return { id: o.userData.id, hit: h, obj: h.object }; }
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
  emitSel() { this.opts.onSelect && this.opts.onSelect([...this.sel].map((id) => this.ent(id)).filter(Boolean)); }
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
    this.hint(); this.opts.onTool && this.opts.onTool(t);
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
      if (ev.button !== 0 || ev.altKey) return; // Alt + 왼쪽은 화면 돌리기
      cv.focus();
      const t = this.tool;
      if (t === "orbit" || t === "pan") return;
      if (t === "select") {
        const h = this.pick(ev);
        if (h) { const e = this.ent(h.id), ids = e && e.g ? this.m.ents.filter((x) => x.g === e.g).map((x) => x.id) : [h.id]; this.setSel(ids, ev.shiftKey); this.drag = { start: ev, moved: false, sel: true, from: this.pointer(ev), ids }; }
        else { this.drag = { start: ev, box: true }; if (!ev.shiftKey) this.setSel([]); }
        return;
      }
      const p = this.pointer(ev, this.st && this.st.plane);
      if (t === "place") { if (!p) return; this.push(); const e = this.add(this.st.type, { x: p.x, y: p.y, z: this.st.type === "light" || this.st.type === "speaker" ? Math.max(p.z, 6500) : p.z }, this.st.p, this.st.extra); this.settle(e); this.sel = new Set([e.id]); this.changed(); if (!ev.shiftKey) this.setTool("select"); return; }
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
        if (t === "tape") { const d = this.st.a.distanceTo(p); this.opts.onMeasure && this.opts.onMeasure(fmt(d)); if (ev.ctrlKey || ev.metaKey) { this.push(); this.m.guides.push({ a: [this.st.a.x, this.st.a.y, this.st.a.z], b: [p.x, p.y, p.z] }); this.changed(true); this.buildDims(); } this.st = null; this.clearOver(); return; }
        if (!this.st.b) { this.st.b = this.lockAxis(this.st.a, p); return; }
        this.push(); const o = p.clone().sub(this.st.b); const dir = this.st.b.clone().sub(this.st.a); dir.z = 0; const nrm = new THREE.Vector3(-dir.y, dir.x, 0).normalize(); const off = nrm.multiplyScalar(o.dot(nrm));
        this.m.dims.push({ id: uid(), a: [this.st.a.x, this.st.a.y, this.st.a.z], b: [this.st.b.x, this.st.b.y, this.st.b.z], o: [Math.round(off.x), Math.round(off.y), 0] });
        this.st = null; this.clearOver(); this.changed(true); this.buildDims(); return;
      }
      if (t === "erase") { const h = this.pick(ev); if (h) { this.push(); this.m.ents = this.m.ents.filter((e) => e.id !== h.id); this.sel.delete(h.id); this.changed(); } return; }
      if (t === "paint") { const h = this.pick(ev); if (h) { this.push(); const e = this.ent(h.id); e.mat = this.matPick; this.changed(); } return; }
    };
    const move = (ev) => {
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
      if (/INPUT|TEXTAREA|SELECT/.test((ev.target && ev.target.tagName) || "")) return;
      if (!this.host.isConnected) return;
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
    cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); window.addEventListener("pointerup", up); cv.addEventListener("dblclick", dbl);
    window.addEventListener("keydown", key);
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    this.unbind = () => { window.removeEventListener("pointerup", up); window.removeEventListener("keydown", key); };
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
  shot() { this.r.render(this.scene, this.cam); return this.canvas.toDataURL("image/png"); }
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
  for (const f of (sp.fixtures || []).slice(0, 60)) ent("light", { x: f.x * M, y: f.y * M, z: (f.z || 7) * M }, { kind: f.type || "spot", tilt: f.tilt || 35 });
  // 크기 비교용 사람 한 명 (무대 앞 가장자리)
  const d0 = m.ents.find((e) => e.type === "deck");
  ent("person", { x: d0 ? d0.x - 1500 : 0, y: d0 ? d0.y - d0.p.d / 2 + 800 : -1000, z: d0 ? d0.z + d0.p.h : 0 }, { h: 1700 }, { name: "사람 1.7m" });
  return m;
}

window.CAD = { Editor, TYPES, MATS, matDef: (k) => matDef(k), LAYER_COLORS, newModel, ledInfo, entSize, toOBJ, toDXF, sheetSVG, fromSpec, fmt };
window.dispatchEvent(new Event("cad-ready"));
