// 무대 3D (three.js) — 무대 사양(부품 단위)으로 실제 무대처럼 세운다. Z가 위, 단위 미터.
// 부품: 무대 데크(블랙 바닥·스커트·알루미늄 테), LED(캐비닛·프레임·지지대, 곡면), 격자 트러스·타워, 의자, 벽
// 조명: 무빙헤드 모델 + 실제 스포트라이트 + 헤이즈 속 빔 + 렌즈 빛. 고르기·끌어 옮기기·팬/틸트·밝기·색·빔 각도.
// 렌더: PBR 재질, 환경 반사, 반사되는 블랙 무대 바닥, 빛 번짐(블룸), 그림자.
import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { installNav, NAV_HELP } from "./navkit.js";
import { TransformControls, RoomEnvironment, EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from "./vendor/fx.bundle.js";
import { makeDrape } from "./drape3d.js";
import { Reflector } from "./vendor/Reflector.js";
import { RectAreaLightUniformsLib } from "./vendor/RectAreaLightUniformsLib.js";
RectAreaLightUniformsLib.init(); // LED 화면 자체가 넓은 면광원으로 주변을 비춘다 (점광원·스포트 아님)

const D2R = Math.PI / 180;
const dec = (b64, T) => {
  if (!b64) return new T(0);
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new T(u8.buffer);
};
let cur = null;
// 세로로 긴 화면(휴대폰)에서는 화각을 넓혀 무대가 잘리지 않게
const fovFor = (aspect) => (aspect < 1 ? Math.min(78, 38 / Math.max(0.35, aspect) * 0.72) : 38);
// 휴대폰·태블릿: 실제 빛·그림자 수를 줄이고 바닥 반사는 끈다 (발열·끊김 방지)
const LITE = (() => { try { return matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 900; } catch { return false; } })();

// ---------- 재질 ----------
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  return t;
}
function noiseTex(base, amp, n) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const im = g.getImageData(0, 0, w, h);
    for (let i = 0; i < im.data.length; i += 4) { const v = (Math.random() - 0.5) * amp; im.data[i] += v; im.data[i + 1] += v; im.data[i + 2] += v; }
    g.putImageData(im, 0, 0);
  }, [n, n]);
}
function makeMaterials() {
  const velour = canvasTex(64, 256, (g, w, h) => { // 블랙 스커트 주름
    for (let x = 0; x < w; x++) { const v = 10 + 8 * Math.sin((x / w) * Math.PI * 4) ** 2; g.fillStyle = "rgb(" + v + "," + v + "," + (v + 1) + ")"; g.fillRect(x, 0, 1, h); }
  }, [1, 1]);
  return {
    hall: new THREE.MeshStandardMaterial({ color: 0x2b2c30, roughness: 0.82, metalness: 0, map: noiseTex("#8a8a8a", 10, 10) }),
    deckTop: new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.3, metalness: 0, transparent: true, opacity: 0.8 }),
    deckTopSolid: new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.38, metalness: 0 }),
    skirt: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 1, metalness: 0, map: velour }),
    alu: new THREE.MeshStandardMaterial({ color: 0xd4d7dc, roughness: 0.48, metalness: 0.85 }),
    truss: new THREE.MeshStandardMaterial({ color: 0xc9ccd1, roughness: 0.5, metalness: 0.85 }),
    blackMetal: new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.45, metalness: 0.7 }),
    ledFrame: new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 0.55, metalness: 0.6 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x5c0c14, roughness: 0.92, metalness: 0, map: noiseTex("#b0b0b0", 12, 4) }),
    seatFrame: new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.5, metalness: 0.6 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.95, metalness: 0, map: noiseTex("#9a9a9a", 10, 4) }),
    fixture: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.42, metalness: 0.55 }),
    fixtureSel: new THREE.MeshStandardMaterial({ color: 0x2b3a8a, roughness: 0.4, metalness: 0.5, emissive: 0x2e4dff, emissiveIntensity: 0.6 }),
  };
}

// ---------- 도형 도우미 ----------
function boxAt(mat, w, d, h, x, y, z, rotZ) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), mat); m.position.set(x, y, z); if (rotZ) m.rotation.z = rotZ; m.castShadow = m.receiveShadow = true; return m; }
// 점 a→b 를 잇는 원기둥 하나의 변환 (인스턴스용, 기본 원기둥은 Y축 길이 1·반지름 1)
const _up = new THREE.Vector3(0, 1, 0);
function tubeMatrix(a, b, r) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(_up, d.clone().normalize());
  return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(r, len, r));
}
// 박스 트러스: 네 모서리 파이프 + 네 면 지그재그 보강재
function trussTubes(a, b, size, out) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length(); if (len < 0.1) return;
  dir.normalize();
  let side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1));
  if (side.lengthSq() < 1e-6) side = new THREE.Vector3(1, 0, 0); side.normalize();
  const up = new THREE.Vector3().crossVectors(side, dir).normalize(), h = size / 2;
  const corners = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([s, u]) => side.clone().multiplyScalar(s).add(up.clone().multiplyScalar(u)));
  const R = Math.max(0.018, size * 0.06), r = R * 0.55;
  for (const c of corners) out.push(tubeMatrix(a.clone().add(c), b.clone().add(c), R));
  const n = Math.max(1, Math.round(len / size));
  for (let f = 0; f < 4; f++) {
    const c1 = corners[f], c2 = corners[(f + 1) % 4];
    for (let k = 0; k < n; k++) {
      const p0 = a.clone().addScaledVector(dir, (len * k) / n), p1 = a.clone().addScaledVector(dir, (len * (k + 1)) / n);
      const A = p0.clone().add(k % 2 ? c1 : c2), B = p1.clone().add(k % 2 ? c2 : c1);
      out.push(tubeMatrix(A, B, r));
    }
  }
}
// 여러 상자를 한 도형으로 (의자 한 개)
function mergedBoxes(parts) {
  const pos = [], nor = [], idx = []; let base = 0;
  for (const [w, d, h, x, y, z] of parts) {
    const g = new THREE.BoxGeometry(w, d, h); g.translate(x, y, z);
    const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    for (let i = 0; i < ix.length; i++) idx.push(ix[i] + base);
    base += p.length / 3; g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// ---------- LED ----------
// 가로 w(호 길이)·높이 h, 곡면 curve(도). 아래 가운데가 원점, 객석(-y)을 본다. 끝이 객석 쪽으로 휜다.
function ledSurface(w, h, curve, offset) {
  const segs = Math.abs(curve) > 0.5 ? Math.max(8, Math.round(Math.abs(curve) / 3)) : 1;
  const C = curve * D2R, R = Math.abs(C) > 1e-4 ? w / C : 0;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, t = (u - 0.5) * C;
    const x = R ? R * Math.sin(t) : (u - 0.5) * w, y = (R ? -R * (1 - Math.cos(t)) : 0) + (offset || 0);
    pos.push(x, y, 0, x, y, h); uv.push(u, 0, u, 1);
  }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// ---------- LED 면 찾기 · 펼치기 ----------
// LED 타입이 아니어도 재질이 LED이거나(곡면·코너 LED를 상자·면으로 만든 경우), 'LED 화면으로 쓰기'를 켰거나,
// 가져온 모델에서 이름이 LED·스크린인 부분이면 화면으로 쓴다.
const LED_NAME = /(^|[^a-z])(led|screen|display|video ?wall|ledwall)([^a-z]|$)|스크린|엘이디|전광판|화면/i;
function isLedEnt(e) { return !!e && (e.screen === true || (e.screen !== false && (e.mat === "led" || (e.type !== "led" && /^LED/i.test(e.layer || "") && e.type !== "truss" && e.type !== "tower")))); }
function meshLedNamed(o) {
  if (LED_NAME.test(o.name || "")) return true;
  const ms = Array.isArray(o.material) ? o.material : [o.material];
  return ms.some((m) => m && LED_NAME.test(m.name || ""));
}
// 화면으로 쓸 메쉬를 옆면(화면)과 위·아래(검은 마감)로 나눈다
function splitScreenMesh(o, capMat) {
  let g = o.geometry; if (g.index) g = g.toNonIndexed(); else g = g.clone();
  if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  o.updateMatrixWorld(true);
  const pos = g.attributes.position, n = pos.count / 3, a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), nm = new THREE.Vector3();
  const nmat = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
  const side = [], cap = [];
  for (let t = 0; t < n; t++) {
    a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); d.fromBufferAttribute(pos, t * 3 + 2);
    nm.subVectors(b, a).cross(d.sub(a)).applyMatrix3(nmat).normalize();
    (Math.abs(nm.z) < 0.6 ? side : cap).push(t);
  }
  if (!side.length) return false;
  // 옆면을 앞쪽에 모아 그룹 두 개로
  const order = side.concat(cap), ng = new THREE.BufferGeometry();
  for (const key of Object.keys(g.attributes)) {
    const src = g.attributes[key], it = src.itemSize, arr = new src.array.constructor(src.count * it);
    order.forEach((t, k) => { for (let v = 0; v < 3; v++) for (let q = 0; q < it; q++) arr[(k * 3 + v) * it + q] = src.array[(t * 3 + v) * it + q]; });
    ng.setAttribute(key, new THREE.BufferAttribute(arr, it));
  }
  ng.addGroup(0, side.length * 3, 0); if (cap.length) ng.addGroup(side.length * 3, cap.length * 3, 1);
  o.geometry = ng; o.userData.capMat = capMat; o.userData.sideCount = side.length * 3;
  return true;
}
// 화면 메쉬의 꼭짓점마다 '펼친 가로 위치(m)'와 세로(0~1)를 구한다. 곡면·꺾인 면도 이어서 펼친다.
// 관객석(앞, -y)에서 봤을 때 왼쪽이 0.
function unrollScreen(L, view) {
  const o = L.scr, g = o.geometry, pos = g.attributes.position, N = o.userData.sideCount || pos.count, wp = new THREE.Vector3();
  o.updateMatrixWorld(true);
  const P = new Float32Array(N * 3); let zmin = Infinity, zmax = -Infinity, xmn = Infinity, xmx = -Infinity, ymn = Infinity, ymx = -Infinity;
  for (let i = 0; i < N; i++) { wp.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); P[i * 3] = wp.x; P[i * 3 + 1] = wp.y; P[i * 3 + 2] = wp.z; zmin = Math.min(zmin, wp.z); zmax = Math.max(zmax, wp.z); xmn = Math.min(xmn, wp.x); xmx = Math.max(xmx, wp.x); ymn = Math.min(ymn, wp.y); ymx = Math.max(ymx, wp.y); }
  const key = (i) => Math.round(P[i * 3] * 500) + "," + Math.round(P[i * 3 + 1] * 500);
  const uniq = new Map(); for (let i = 0; i < N; i++) { const k = key(i); if (!uniq.has(k)) uniq.set(k, [P[i * 3], P[i * 3 + 1]]); }
  const pts = [...uniq.entries()], sMap = new Map();
  const ex = xmx - xmn, ey = ymx - ymn, thin = Math.min(ex, ey) < Math.max(ex, ey) * 0.06 || pts.length < 3;
  let len = 0;
  if (thin) {
    const dx = ex >= ey ? 1 : 0, dy = 1 - dx;
    let mn = Infinity, mx = -Infinity; for (const [, q] of pts) { const s = q[0] * dx + q[1] * dy; mn = Math.min(mn, s); mx = Math.max(mx, s); }
    for (const [k, q] of pts) sMap.set(k, q[0] * dx + q[1] * dy - mn); len = mx - mn;
  } else {
    // 중심 둘레로 돌며 순서를 정하고, 가장 크게 빈 곳에서 끊어 이어 붙인다 (닫힌 띠면 가장 뒤쪽에서 끊음)
    const cx = (xmn + xmx) / 2, cy = (ymn + ymx) / 2;
    pts.sort((A, B) => Math.atan2(A[1][1] - cy, A[1][0] - cx) - Math.atan2(B[1][1] - cy, B[1][0] - cx));
    const ang = pts.map(([, q]) => Math.atan2(q[1] - cy, q[0] - cx));
    let gi = 0, gap = -1;
    for (let i = 0; i < ang.length; i++) { const nx = i + 1 < ang.length ? ang[i + 1] : ang[0] + Math.PI * 2, gp = nx - ang[i]; if (gp > gap) { gap = gp; gi = i; } }
    if (gap < 0.6) { let by = -Infinity; pts.forEach(([, q], i) => { if (q[1] > by) { by = q[1]; gi = i; } }); }
    const seq = pts.slice(gi + 1).concat(pts.slice(0, gi + 1));
    let prev = null; for (const [k, q] of seq) { if (prev) len += Math.hypot(q[0] - prev[0], q[1] - prev[1]); sMap.set(k, len); prev = q; }
  }
  // 왼쪽→오른쪽: 관객 자리에서 본 각도가 줄어드는 쪽
  const s0 = [...sMap.entries()].reduce((A, B) => (B[1] < A[1] ? B : A)), s1 = [...sMap.entries()].reduce((A, B) => (B[1] > A[1] ? B : A));
  const va = (k) => { const q = uniq.get(k); return Math.atan2(q[1] - view.y, q[0] - view.x); };
  const flip = va(s0[0]) < va(s1[0]);
  const arc = new Float32Array(N), vv = new Float32Array(N), hz = Math.max(1e-4, zmax - zmin);
  for (let i = 0; i < N; i++) { const s = sMap.get(key(i)) || 0; arc[i] = flip ? len - s : s; vv[i] = (P[i * 3 + 2] - zmin) / hz; }
  L.arc = arc; L.vv = vv; L.len = Math.max(1e-3, len); L.h = hz;
  L.va = Math.max(va(s0[0]), va(s1[0])); // 정렬용: 왼쪽 끝 각도
  // 꺼진 화면 무늬도 펼친 좌표로
  const uv = g.attributes.uv; for (let i = 0; i < N; i++) { uv.setXY(i, arc[i] / L.len, vv[i]); } uv.needsUpdate = true;
}
// 모든 LED를 왼쪽부터 이어 붙인 한 장의 화면(픽셀 맵)으로 본다
function layoutScreens(c) {
  const core = new THREE.Box3(); for (const L of c.leds) core.union(new THREE.Box3().setFromObject(L.scr));
  if (core.isEmpty()) return;
  const view = { x: (core.min.x + core.max.x) / 2, y: core.min.y - Math.max(15, (core.max.x - core.min.x)) };
  for (const L of c.leds) { try { unrollScreen(L, view); } catch (err) { L.arc = null; } }
  const list = c.leds.filter((L) => L.arc).sort((A, B) => B.va - A.va);
  let off = 0; for (const L of list) { L.off = off; off += L.len; }
  c.ledTotal = Math.max(1e-3, off);
}
function ledOffTex(cols, rows) { // 꺼진 LED: 캐비닛 이음매가 보이는 검은 화면
  const cw = 24, w = Math.min(4096, cols * cw), h = Math.min(2048, rows * cw);
  return canvasTex(w, h, (g) => {
    g.fillStyle = "#07080a"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#1b1d22"; g.lineWidth = 1.2;
    for (let i = 0; i <= cols; i++) { const x = (i / cols) * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let j = 0; j <= rows; j++) { const y = (j / rows) * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
}
function demoTex() { // 기본 화면: 어두운 블루 그라데이션 + 부드러운 빛
  return canvasTex(1024, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#0a1240"); gr.addColorStop(0.5, "#24106a"); gr.addColorStop(1, "#071a48"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) { const x = w * (0.1 + 0.2 * i), r = g.createRadialGradient(x, h * 0.55, 0, x, h * 0.55, h * 0.9); r.addColorStop(0, "rgba(120,150,255,0.35)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, w, h); }
  });
}
function greenTex() { return canvasTex(16, 16, (g) => { g.fillStyle = "#00e04a"; g.fillRect(0, 0, 16, 16); }); }

// ---------- 조명기 ----------
const TYPE = {
  spot: { r: 0.13, l: 0.34, zoom: 16, k: 1 }, beam: { r: 0.1, l: 0.38, zoom: 4, k: 1.2 },
  wash: { r: 0.18, l: 0.26, zoom: 28, k: 0.9 }, profile: { r: 0.12, l: 0.48, zoom: 22, k: 0.9 }, blinder: { r: 0.2, l: 0.14, zoom: 60, k: 0.7 },
};
const glowTex = canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.18, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const beamShader = (color) => new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0.2 } },
  vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}",
  fragmentShader: "#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){\n#include <logdepthbuf_fragment>\nfloat along = pow(clamp(vUv.y,0.0,1.0), 1.25); float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(uColor, uOpacity * along * core); }",
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});
// 팬: 0 = 객석 방향(-y), 오른쪽(+x)으로 돌면 +. 틸트: 수평에서 아래로 기운 각도 (바로 아래 90, 위로 쏘면 음수)
const dirOf = (f) => new THREE.Vector3(Math.sin(f.pan * D2R) * Math.cos(f.tilt * D2R), -Math.cos(f.pan * D2R) * Math.cos(f.tilt * D2R), -Math.sin(f.tilt * D2R)).normalize();

function buildFixture(c, f) {
  const T = TYPE[f.type] || TYPE.spot, M = c.mats;
  const root = new THREE.Group(); root.name = "fx:" + f.id; root.userData.fid = f.id;
  root.position.set(f.x, f.y, f.z);
  const hung = f.z > 2.2;
  const base = boxAt(M.fixture, 0.4, 0.3, 0.12, 0, 0, hung ? 0.36 : -0.36); base.userData.fid = f.id; root.add(base);
  const yoke = new THREE.Group(); root.add(yoke);
  for (const sx of [-1, 1]) { const arm = boxAt(M.fixture, 0.045, 0.08, 0.36, sx * (T.r + 0.05), 0, hung ? 0.16 : -0.16); arm.userData.fid = f.id; yoke.add(arm); }
  const head = new THREE.Group(); root.add(head);
  const bodyG = f.type === "blinder" ? new THREE.BoxGeometry(0.5, 0.5, T.l) : new THREE.CylinderGeometry(T.r, T.r * 0.92, T.l, 28);
  if (f.type !== "blinder") bodyG.rotateX(Math.PI / 2);
  bodyG.translate(0, 0, -T.l * 0.25);
  const body = new THREE.Mesh(bodyG, M.fixture); body.castShadow = true; body.userData.fid = f.id; head.add(body);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x222226, toneMapped: false });
  const lens = new THREE.Mesh(new THREE.CircleGeometry(T.r * 0.82, 28), lensMat); lens.position.z = T.l * 0.26; head.add(lens);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glow.scale.set(1.1, 1.1, 1); glow.position.z = T.l * 0.3; head.add(glow);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 36, 1, true), beamShader(f.color)); beam.frustumCulled = false; head.add(beam);
  c.fixGroup.add(root);
  return { f, root, yoke, head, lens, lensMat, glow, beam, light: null, T, hung };
}
function aimFixture(c, F) {
  const f = F.f, d = dirOf(f), T = F.T;
  F.root.position.set(f.x, f.y, f.z);
  F.yoke.rotation.set(0, 0, Math.atan2(d.x, -d.y));
  const wp = F.root.getWorldPosition(new THREE.Vector3());
  const wd = d.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), c.group.rotation.z);
  F.head.lookAt(wp.clone().add(wd));
  // 빔 길이: 바닥(또는 무대 높이)에 닿는 곳까지
  const floorZ = d.z < -0.05 ? Math.max(0, c.deckTopAt(f.x, f.y)) : 0;
  let L = d.z < -0.05 ? (f.z - floorZ) / -d.z : 22;
  L = Math.max(1.5, Math.min(45, L));
  const on = f.on && f.int > 0 && c.light.master > 0;
  const a = Math.max(1, (f.zoom || T.zoom)) / 2 * D2R, R = Math.tan(a) * L;
  F.beam.geometry.dispose();
  const g = new THREE.ConeGeometry(R, L, 40, 1, true); g.translate(0, -L / 2, 0); g.rotateX(-Math.PI / 2);
  F.beam.geometry = g; F.beam.position.z = T.l * 0.26;
  const col = new THREE.Color(f.color), lvl = f.int * c.light.master;
  F.beam.material.uniforms.uColor.value.copy(col);
  // 넓은 빔일수록 빛이 퍼져 옅게 보인다
  const spread = Math.min(1, 6 / Math.max(3, f.zoom || T.zoom));
  F.beam.material.uniforms.uOpacity.value = on ? Math.min(0.5, 0.04 + 0.26 * c.light.haze) * lvl * (0.35 + 0.9 * spread) * (f.type === "wash" ? 0.55 : 1) : 0;
  F.beam.visible = on && c.light.haze > 0.02;
  F.lensMat.color.copy(on ? col.clone().multiplyScalar(0.55 + 0.25 * Math.min(1, lvl)) : new THREE.Color(0x202024));
  F.glow.material.color.copy(col); F.glow.material.opacity = 0; F.glow.visible = false;
  if (F.light) {
    F.light.color.copy(col);
    F.light.intensity = on ? 2200 * lvl * T.k * (16 / Math.max(4, f.zoom || T.zoom)) ** 0.6 : 0;
    F.light.angle = Math.min(1.3, a * 1.15); F.light.penumbra = f.type === "wash" ? 0.9 : 0.45;
    F.light.position.copy(wp);
    F.light.target.position.copy(wp.clone().addScaledVector(wd, 20));
    F.light.target.updateMatrixWorld();
  }
}
function rebuildLights(c) {
  for (const F of c.fx) if (F.light) { c.scene.remove(F.light); c.scene.remove(F.light.target); F.light.dispose(); F.light = null; }
  // 실제로 빛을 비추는 조명은 켜진 것 중 앞쪽 24대까지 (나머지는 빔·렌즈만), 그림자는 4대
  const on = c.fx.filter((F) => F.f.on && F.f.int > 0).sort((a, b) => b.f.int - a.f.int).slice(0, LITE ? 8 : 24);
  on.forEach((F, i) => {
    const L = new THREE.SpotLight(0xffffff, 0, 0, 0.3, 0.5, 2);
    if (i < (LITE ? 1 : 4)) { L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.bias = -0.0002; L.shadow.normalBias = 0.02; L.shadow.camera.near = 0.3; }
    c.scene.add(L); c.scene.add(L.target); F.light = L;
  });
  for (const F of c.fx) aimFixture(c, F);
}

// ---------- 무대 세우기 ----------
const tagPart = (o, kind, i) => { o.traverse((x) => { x.userData.part = { kind, i }; }); return o; };
function buildStage(c, sp0) {
  // 3D 모델링에서 만든 무대가 있으면 그 모델을 그대로 쓴다 (도면 사양의 무대·LED·트러스는 그리지 않음, 조명·룩은 그대로)
  const useCad = Array.isArray(sp0.cad) && sp0.cad.length && window.CAD && CAD.buildEnt;
  const sp = useCad ? Object.assign({}, sp0, { decks: [], leds: [], truss: [], towers: [], seats: [], seatPts: [], walls: [], drapes: [], battens: [], lines: null }) : sp0;
  const M = c.mats, G = c.group;
  const add = (o) => { G.add(o); return o; };
  const box = new THREE.Box3();
  // 무대 데크
  let mainDeck = null, mainArea = 0;
  c.decks = [];
  for (const [di, d] of (sp.decks || []).entries()) {
    const shape = new THREE.Shape(d.poly.map((q) => new THREE.Vector2(q[0], q[1])));
    const z0 = (d.z0 || 0) + di * 0.0005, h = Math.max(0.02, d.h) + di * 0.003;
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: h - 0.03, bevelEnabled: false }), M.skirt);
    body.position.z = z0; body.castShadow = body.receiveShadow = true; add(tagPart(body, "decks", di));
    // 알루미늄 테 (데크 윗면 가장자리)
    const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false }), M.alu); rim.position.z = z0 + h - 0.03; rim.receiveShadow = true; add(tagPart(rim, "decks", di));
    const area = Math.abs(THREE.ShapeUtils.area(d.poly.map((q) => new THREE.Vector2(q[0], q[1]))));
    const top = { shape, z: z0 + h, poly: d.poly };
    c.decks.push(top);
    if (area > mainArea) { mainArea = area; mainDeck = top; }
    for (const q of d.poly) box.expandByPoint(new THREE.Vector3(q[0], q[1], z0 + h));
  }
  // 윗면은 알루미늄 테 위로 확실히 띄우고(겹친 면 깜빡임 방지), 겹치는 데크끼리도 높이를 조금씩 다르게
  c.deckTops = [];
  c.decks.forEach((t, i) => {
    const g = new THREE.ShapeGeometry(t.shape), dz = 0.008 + i * 0.004;
    if (t === mainDeck && !LITE) {
      const refl = new Reflector(g.clone(), { textureWidth: 1024, textureHeight: 1024, color: 0x7a7a80, clipBias: 0.003, multisample: LITE ? 0 : 4 });
      refl.position.z = t.z + dz; add(tagPart(refl, "decks", i)); c.reflector = refl;
      const film = new THREE.Mesh(g, M.deckTop); film.position.z = t.z + dz + 0.01; film.receiveShadow = true; film.renderOrder = 1; add(tagPart(film, "decks", i)); c.film = film;
    } else { const m = new THREE.Mesh(g, M.deckTopSolid); m.position.z = t.z + dz; m.receiveShadow = true; add(tagPart(m, "decks", i)); }
  });
  // LED
  c.leds = [];
  let lx0 = Infinity, lx1 = -Infinity;
  for (const [li, l] of (sp.leds || []).entries()) {
    const grp = new THREE.Group(); grp.userData.led = li; grp.position.set(l.x, l.y, l.bottom); grp.rotation.z = (l.rot || 0) * D2R; add(grp);
    const cols = Math.max(1, Math.round(l.w / l.cab[0])), rows = Math.max(1, Math.round(l.h / l.cab[1]));
    const offTex = ledOffTex(cols, rows);
    const scr = new THREE.Mesh(ledSurface(l.w, l.h, l.curve, -0.002), new THREE.MeshBasicMaterial({ map: offTex, toneMapped: false })); grp.add(scr);
    // 뒷판: 공용 재질을 바꾸지 않고 복제해서 양면으로. 그림자는 한쪽 면만 (양면 그림자는 표면 깜빡임의 원인)
    if (!M.ledBack) { M.ledBack = M.ledFrame.clone(); M.ledBack.side = THREE.DoubleSide; M.ledBack.shadowSide = THREE.FrontSide; }
    const back = new THREE.Mesh(ledSurface(l.w, l.h, l.curve, 0.11), M.ledBack); back.castShadow = true; grp.add(back);
    // 위·아래 프레임과 옆면
    const frameT = 0.08;
    const topBar = new THREE.Mesh(ledSurface(l.w, frameT, l.curve, 0.05), M.blackMetal); topBar.position.z = l.h; topBar.scale.y = 1; grp.add(topBar);
    // 지지대: 바닥에서 띄워져 있으면 기둥 (6m마다)
    if (l.bottom > 0.25) {
      const n = Math.max(2, Math.ceil(l.w / 6) + 1);
      for (let i = 0; i < n; i++) { const u = i / (n - 1), C = l.curve * D2R, R = Math.abs(C) > 1e-4 ? l.w / C : 0, t = (u - 0.5) * C; const x = R ? R * Math.sin(t) : (u - 0.5) * l.w, y = (R ? -R * (1 - Math.cos(t)) : 0) + 0.3;
        const post = boxAt(M.blackMetal, 0.12, 0.12, l.bottom + l.h * 0.5, x, y, -(l.bottom) + (l.bottom + l.h * 0.5) / 2); grp.add(post);
        grp.add(boxAt(M.blackMetal, 0.5, 0.7, 0.03, x, y, -l.bottom + 0.015)); }
    }
    tagPart(grp, "leds", li);
    grp.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(scr); box.union(bb);
    lx0 = Math.min(lx0, bb.min.x); lx1 = Math.max(lx1, bb.max.x);
    c.leds.push({ l, grp, scr, offTex, cols, rows });
  }
  c.ledSpan = [lx0, lx1];
  // 트러스·타워
  const tubes = [], tubeOwner = [];
  const own = (kind, i, from) => { for (let k = from; k < tubes.length; k++) tubeOwner[k] = { kind, i }; };
  for (const [ti, t] of (sp.truss || []).entries()) { const n0 = tubes.length; const zc = t.z + t.size / 2; trussTubes(new THREE.Vector3(t.x1, t.y1, zc), new THREE.Vector3(t.x2, t.y2, zc), t.size, tubes); box.expandByPoint(new THREE.Vector3(t.x1, t.y1, zc)); box.expandByPoint(new THREE.Vector3(t.x2, t.y2, zc)); own("truss", ti, n0); }
  for (const [ti, t] of (sp.towers || []).entries()) { const n0 = tubes.length; trussTubes(new THREE.Vector3(t.x, t.y, 0.05), new THREE.Vector3(t.x, t.y, t.h), t.size, tubes); own("towers", ti, n0); add(tagPart(boxAt(M.blackMetal, t.size * 2.2, t.size * 2.2, 0.04, t.x, t.y, 0.022), "towers", ti)); }
  if (tubes.length) {
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
    const im = new THREE.InstancedMesh(cyl, M.truss, tubes.length);
    tubes.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true; im.receiveShadow = true; im.name = "truss"; im.userData.owner = tubeOwner; add(im);
  }
  // 객석 — 의자 하나하나
  const seatG = mergedBoxes([[0.48, 0.46, 0.09, 0, 0.02, 0.45], [0.48, 0.07, 0.5, 0, -0.2, 0.75], [0.05, 0.42, 0.62, -0.26, 0, 0.31], [0.05, 0.42, 0.62, 0.26, 0, 0.31]]);
  const mats = [], seatOwner = [];
  c.seatPts = [];
  for (const [bi, b] of (sp.seats || []).entries()) {
    const pw = b.w / b.cols, pd = b.d / b.rows, cs = Math.cos((b.rot || 0) * D2R), sn = Math.sin((b.rot || 0) * D2R);
    for (let r = 0; r < b.rows; r++) for (let k = 0; k < b.cols; k++) {
      if (mats.length > 24000) break;
      const lx = -b.w / 2 + pw * (k + 0.5), ly = b.d / 2 - pd * (r + 0.5), z = (b.z0 || 0) + r * (b.rake || 0);
      const x = b.x + lx * cs - ly * sn, y = b.y + lx * sn + ly * cs;
      mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (b.rot || 0) * D2R), new THREE.Vector3(Math.min(1, pw / 0.55), Math.min(1, pd / 0.85), 1))); seatOwner.push({ kind: "seats", i: bi });
      c.seatPts.push([x, y, z + 1.15]);
      if (b.rake > 0.02 && k === 0) add(tagPart(boxAt(M.wall, b.w + 0.4, pd, Math.max(0.02, z), b.x + (0) * cs - ly * sn, b.y + 0 * sn + ly * cs, Math.max(0.01, z / 2) + 0.004, (b.rot || 0) * D2R), "seats", bi));
    }
    box.expandByPoint(new THREE.Vector3(b.x - b.w / 2, b.y - b.d / 2, 0)); box.expandByPoint(new THREE.Vector3(b.x + b.w / 2, b.y + b.d / 2, 0));
  }
  const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  for (const q of sp.seatPts || []) {
    if (mats.length > 24000) break;
    const yaw = Math.atan2(center.x - q[0], center.y - q[1]);
    mats.push(new THREE.Matrix4().compose(new THREE.Vector3(q[0], q[1], q[2] || 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -yaw), new THREE.Vector3(1, 1, 1))); seatOwner.push({ kind: "seatPts", i: 0 });
    c.seatPts.push([q[0], q[1], (q[2] || 0) + 1.15]);
  }
  if (mats.length) {
    const im = new THREE.InstancedMesh(seatG, M.seat, mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m)); im.receiveShadow = true; im.castShadow = mats.length < 4000; im.name = "seat"; im.userData.owner = seatOwner; add(im);
  }
  // 벽
  const wallGrp = new THREE.Group(); wallGrp.name = "wall";
  (sp.walls || []).forEach((w, wi) => {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), j = (wi % 7) * 0.004;
    wallGrp.add(tagPart(boxAt(M.wall, len - 0.002 * (wi % 3), w.t + j, w.h + j, (w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2, (w.h + j) / 2 - 0.004, Math.atan2(w.y2 - w.y1, w.x2 - w.x1)), "walls", wi));
    box.expandByPoint(new THREE.Vector3(w.x1, w.y1, w.h)); box.expandByPoint(new THREE.Vector3(w.x2, w.y2, 0));
  });
  add(wallGrp);
  // 막 (다리막 · 머리막 · 주막 · 배경막 · 호리존트 · 샤막) — 도면에 있으면 실제 높이로
  (sp.drapes || []).forEach((d, di) => { const g = makeDrape(d); add(tagPart(g, "drapes", di)); box.expandByPoint(new THREE.Vector3(d.x1, d.y1, d.z0)); box.expandByPoint(new THREE.Vector3(d.x2, d.y2, d.z1)); });
  // 참고선
  const lv = dec(sp.lines, Float32Array);
  if (lv.length) {
    const pos = new Float32Array((lv.length / 4) * 6);
    for (let i = 0, j = 0; i < lv.length; i += 4, j += 6) { pos[j] = lv[i]; pos[j + 1] = lv[i + 1]; pos[j + 2] = 0.02; pos[j + 3] = lv[i + 2]; pos[j + 4] = lv[i + 3]; pos[j + 5] = 0.02; }
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x5a5c66, transparent: true, opacity: 0.6 })); lines.name = "lines"; add(lines);
  }
  // 3D 모델링 무대: 부재마다 모델러와 같은 모양으로. LED 화면은 이미지·영상을 띄울 수 있게 따로 모은다
  const cadCore = new THREE.Box3();
  if (useCad) {
    const cg = new THREE.Group(); cg.name = "cad"; add(cg);
    if (CAD.useMats) CAD.useMats(sp0.cadMats || {});
    for (const e of sp0.cad) {
      if (e.hidden || e.type === "cam") continue;
      let g; try { g = CAD.buildEnt(e); } catch { continue; }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } if ((o.isLine || o.isLineSegments) && !o.userData.keep) o.visible = false; });
      cg.add(g);
    }
    cg.updateMatrixWorld(true);
    for (const g of cg.children) {
      const e = sp0.cad.find((x) => x.id === g.userData.id) || {}, p = e.p || {}, whole = e.type !== "led" && isLedEnt(e);
      const ms = []; g.traverse((o) => { if (o.isMesh) ms.push(o); });
      const hasScreen = ms.some((o) => o.userData.screen);
      // LED 타입은 화면 판만, LED로 정한 부재는 옆면 전체, 가져온 모델은 이름이 LED·스크린인 부분 (없고 LED로 정했으면 전체)
      const named = e.type === "ref" ? ms.filter(meshLedNamed) : [];
      const pick = hasScreen ? ms.filter((o) => o.userData.screen) : named.length && e.screen !== true ? named : whole ? ms : [];
      for (const o of pick) {
        if (!o.userData.screen) { if (!splitScreenMesh(o, M.blackMetal)) continue; }
        const L = { l: { name: e.name || "LED" }, grp: o, scr: o, cols: 0, rows: 0 };
        // 캐비닛 수: LED 타입이면 그대로, 아니면 500mm 캐비닛으로 가정해 크기에서 계산
        if (e.type === "led") { L.cols = Math.max(1, Math.round(p.cols || 10)); L.rows = Math.max(1, Math.round(p.rows || 6)); }
        const offTex = ledOffTex(L.cols || 10, L.rows || 6);
        const scrMat = new THREE.MeshBasicMaterial({ map: offTex, toneMapped: false, side: THREE.DoubleSide });
        o.material = o.userData.capMat ? [scrMat, o.userData.capMat] : scrMat;
        L.offTex = offTex; L.mat = scrMat; L.ent = e.id;
        c.leds.push(L);
      }
    }
    const bb = new THREE.Box3().setFromObject(cg); if (!bb.isEmpty()) { box.union(bb); cadCore.copy(bb); }
    let x0 = Infinity, x1 = -Infinity; for (const L of c.leds) { const b2 = new THREE.Box3().setFromObject(L.scr); x0 = Math.min(x0, b2.min.x); x1 = Math.max(x1, b2.max.x); }
    if (c.leds.length) c.ledSpan = [x0, x1];
  }
  layoutScreens(c);
  // 캐비닛 무늬: LED 타입이 아닌 화면은 펼친 크기를 500mm로 나눠 다시 그린다
  for (const L of c.leds) if (!L.cols && L.arc) { L.cols = Math.max(1, Math.round(L.len / 0.5)); L.rows = Math.max(1, Math.round(L.h / 0.5)); L.offTex.dispose(); L.offTex = ledOffTex(L.cols, L.rows); L.mat.map = L.offTex; L.mat.needsUpdate = true; }
  if (box.isEmpty()) box.set(new THREE.Vector3(-10, -10, 0), new THREE.Vector3(10, 10, 6));
  // 카메라 기준: 무대·LED·트러스만 (벽·먼 객석 제외)
  const core = new THREE.Box3();
  if (!cadCore.isEmpty()) core.union(cadCore);
  for (const d of c.decks) for (const q of d.poly) core.expandByPoint(new THREE.Vector3(q[0], q[1], d.z));
  for (const L of c.leds) core.union(new THREE.Box3().setFromObject(L.scr));
  // 상부 바텐(조명 걸이 파이프)
  for (const [bi, t] of (sp.battens || []).entries()) {
    const a = new THREE.Vector3(t.x1, t.y1, t.z), b2 = new THREE.Vector3(t.x2, t.y2, t.z), L = a.distanceTo(b2);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, L, 10), M.blackMetal); pipe.position.copy(a.clone().add(b2).multiplyScalar(0.5));
    pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b2.clone().sub(a).normalize()); pipe.castShadow = true; add(tagPart(pipe, "battens", bi));
  }
  for (const t of sp.truss || []) { core.expandByPoint(new THREE.Vector3(t.x1, t.y1, t.z)); core.expandByPoint(new THREE.Vector3(t.x2, t.y2, t.z)); }
  c.core = core.isEmpty() ? box.clone() : core;
  // 벽 안쪽 범위 (카메라가 벽 밖으로 나가지 않게)
  const wb = new THREE.Box3(); for (const w of sp.walls || []) { wb.expandByPoint(new THREE.Vector3(w.x1, w.y1, 0)); wb.expandByPoint(new THREE.Vector3(w.x2, w.y2, w.h)); }
  c.inner = wb.isEmpty() ? null : wb;
  return box;
}
// (x,y) 위치의 무대 윗면 높이 (빔이 무대에 닿는 곳)
function deckTopAtFn(c) {
  return (x, y) => {
    let z = 0;
    for (const d of c.decks) { const p = d.poly; let inside = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside; } if (inside) z = Math.max(z, d.z); }
    return z;
  };
}

// ---------- 화면 만들기 ----------
function mount(container, model) {
  dispose();
  const spec = model.spec || model;
  const W = container.clientWidth || 900, H = container.clientHeight || 520;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }); // 로그 깊이 버퍼는 반사 바닥(Reflector)과 같이 쓰면 깊이가 어긋나 깜빡여서 끔
  renderer.setPixelRatio(Math.min(LITE ? 1.5 : 2, window.devicePixelRatio || 1));
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  container.innerHTML = ""; container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env;
  const c = { multi: [], renderer, scene, spec, mats: makeMaterials(), fx: [], decks: [], leds: [], light: Object.assign({ master: 1, work: 0.08, haze: 0.35, house: 0.12 }, spec.light || {}), listeners: {}, pickParts: true, moveLed: true };
  c.group = new THREE.Group(); scene.add(c.group);
  c.fixGroup = new THREE.Group(); c.group.add(c.fixGroup);
  const box = buildStage(c, spec);
  c.box = box; c.deckTopAt = deckTopAtFn(c);
  const size = Math.max(12, box.max.x - box.min.x, box.max.y - box.min.y);
  c.size = size;
  // 장내 바닥
  const hall = new THREE.Mesh(new THREE.PlaneGeometry(size * 6, size * 6), c.mats.hall); hall.receiveShadow = true; hall.position.z = -0.02; scene.add(hall); c.hall = hall;
  // 작업등·장내등
  c.hemi = new THREE.HemisphereLight(0xdfe3ff, 0x2a2a30, 1); scene.add(c.hemi);
  c.sun = new THREE.DirectionalLight(0xffffff, 1.5); c.sun.position.set(size * 0.35, -size * 0.7, size * 0.9); c.sun.castShadow = true;
  c.sun.shadow.mapSize.set(2048, 2048); c.sun.shadow.bias = -0.0003; c.sun.shadow.normalBias = 0.03;
  const scam = c.sun.shadow.camera; scam.left = scam.bottom = -size * 0.8; scam.right = scam.top = size * 0.8; scam.far = size * 4; scene.add(c.sun);
  // 카메라
  const camera = new THREE.PerspectiveCamera(fovFor(W / H), W / H, Math.max(0.1, size * 0.004), size * 12); camera.up.set(0, 0, 1); c.camera = camera;
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; c.controls = controls;
  const ctr = c.core.getCenter(new THREE.Vector3()); ctr.z = Math.max(1.6, (c.core.max.z || 4) * 0.42);
  controls.target.copy(ctr); c.target0 = ctr.clone();
  // 블렌더·시네마4D와 같은 조작 + 방향 기즈모
  c.navOff = installNav(controls, renderer.domElement, {
    left: () => null, getCamera: () => camera, host: container, active: () => cur === c,
    frameAll: () => view("front"),
    frameSel: () => { const o = c.sel && c.sel.root; if (!o) return view("front"); const p = o.getWorldPosition(new THREE.Vector3()), d = camera.position.clone().sub(controls.target).normalize(); controls.target.copy(p); camera.position.copy(p.clone().add(d.multiplyScalar(Math.max(4, size * 0.12)))); controls.update(); },
  });
  { const h = document.createElement("div"); h.className = "navhelp"; h.innerHTML = NAV_HELP.slice(0, 3).map(([a, b]) => "<div><b>" + a + "</b>" + b + "</div>").join("") + "<div><b>조명기</b>클릭해서 고르고 화살표로 옮기기</div>"; container.appendChild(h); setTimeout(() => { h.style.transition = "opacity .6s"; h.style.opacity = "0"; setTimeout(() => h.remove(), 700); }, 7000); }
  // 후처리: 빛 번짐
  // 반짝거림 방지: 후처리에도 멀티샘플(MSAA) — 트러스·의자 가장자리가 움직일 때 지글거리지 않게
  const rt = new THREE.WebGLRenderTarget(W * renderer.getPixelRatio(), H * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: LITE ? 0 : 4 });
  const composer = new EffectComposer(renderer, rt); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.45, 0.45, 0.9); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  c.composer = composer; c.bloom = bloom;
  // 조명기
  for (const f of spec.fixtures || []) c.fx.push(buildFixture(c, f));
  c.group.rotation.z = ((spec.yaw || 0) * D2R);
  // 고르기·옮기기
  const tc = new TransformControls(camera, renderer.domElement); tc.setSize(0.8); tc.setSpace("world");
  const helper = tc.getHelper ? tc.getHelper() : tc; scene.add(helper); c.tc = tc;
  tc.addEventListener("dragging-changed", (e) => {
    if (c.proj && tc.object === c.proj.body) { controls.enabled = !e.value; if (e.value) { emit(c, "projDragStart"); c.projTr0 = c.proj.o.tr; } else { c.proj.body.scale.set(1, 1, 1); c.projTr0 = 0; const r = setProjector(c.proj.o); if (c.proj) projGrab(true); emit(c, "projMove", r); } return; }
    controls.enabled = !e.value; if (!e.value && c.multi.length > 1) { attachSel(c); emit(c, "change", null); } if (!e.value && c.sel) emit(c, "change", c.sel.f); if (!e.value && c.part) { partBox(c); emit(c, "partChange", partInfo(c)); } });
  tc.addEventListener("objectChange", () => {
    if (c.proj && c.tc.object === c.proj.body) {
      const B = c.proj.body, o = c.proj.o, md = c.tc.getMode ? c.tc.getMode() : c.tc.mode;
      if (md === "rotate") projFromBody(c);
      else if (md === "scale") { const k = Math.max(0.05, (B.scale.x + B.scale.y + B.scale.z) / 3); o.tr = +Math.max(0.3, Math.min(10, (c.projTr0 || o.tr) / k)).toFixed(3); }
      else { const p = B.position; Object.assign(o, { px: +p.x.toFixed(3), py: +p.y.toFixed(3), pz: +p.z.toFixed(3) }); }
      if (!c.tc.dragging || md !== "scale") { clearTimeout(c.projT); c.projT = setTimeout(() => { const r = setProjector(o); if (c.proj) projGrab(true); emit(c, "projMove", r); }, 60); }
      else emit(c, "projMove", { o, live: true });
      return;
    }
    if (c.part && c.part.kind === "leds") { const g = c.part.obj, l = c.spec.leds[c.part.i]; if (!l) return; l.x = +g.position.x.toFixed(3); l.y = +g.position.y.toFixed(3); l.bottom = +Math.max(0, g.position.z).toFixed(3); l.rot = +(((g.rotation.z / D2R) % 360 + 540) % 360 - 180).toFixed(1); g.rotation.x = 0; g.rotation.y = 0; emit(c, "partMove", partInfo(c)); return; }
    if (c.multi.length > 1 && c.tc.object === c.pivot) {
      const d = c.pivot.position.clone().sub(c.pivotStart);
      c.multi.forEach((F, k) => { const p0 = c.multiStart[k], f = F.f; f.x = +(p0.x + d.x).toFixed(3); f.y = +(p0.y + d.y).toFixed(3); f.z = +Math.max(0, p0.z + d.z).toFixed(3); aimFixture(c, F); });
      emit(c, "moveMulti", c.multi.map((F) => F.f)); return;
    }
    if (!c.sel) return; const p = c.sel.root.position, f = c.sel.f;
    f.x = +p.x.toFixed(3); f.y = +p.y.toFixed(3); f.z = +Math.max(0, p.z).toFixed(3);
    aimFixture(c, c.sel); emit(c, "move", f);
  });
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null;
  renderer.domElement.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || tc.dragging) return;
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    if (c.proj && c.proj.body) {
      const ph = ray.intersectObject(c.proj.body, true)[0];
      if (ph) { projGrab(true); emit(c, "projSel", { on: true, mode: c.projMode }); return; }
      if (c.projGrab) { projGrab(false); emit(c, "projSel", { on: false }); }
    }
    const hit = ray.intersectObjects(c.fixGroup.children, true).find((h) => h.object.userData.fid || (h.object.parent && h.object.parent.userData && h.object.parent.userData.fid));
    const fid = hit ? hit.object.userData.fid || hit.object.parent.userData.fid : null;
    if (fid && (e.shiftKey || e.ctrlKey || e.metaKey)) { selectPart(null); toggleSelect(fid); emit(c, "multi", selected()); emit(c, "select", c.sel ? c.sel.f : null); return; }
    if (fid || !c.pickParts) { selectPart(null); select(fid); emit(c, "multi", selected()); emit(c, "select", fid ? c.sel.f : null); return; }
    // 조명기가 아니면 무대 부품 (데크·LED·트러스·타워·벽·객석)
    const hits = ray.intersectObjects(c.group.children.filter((o) => o !== c.fixGroup && o.visible), true);
    let part = null;
    for (const h of hits) {
      if (!h.object.visible) continue;
      const own = h.object.userData.owner; if (own && h.instanceId != null && own[h.instanceId]) { part = own[h.instanceId]; break; }
      if (h.object.userData.part) { part = h.object.userData.part; break; }
    }
    select(null); emit(c, "multi", []); emit(c, "select", null);
    selectPart(part ? part.kind : null, part ? part.i : null); emit(c, "part", partInfo(c));
  });
  // 그리기
  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick); if (!renderer.domElement.isConnected) return; controls.update();
    if (c.reflector) c.reflector.visible = c.reflOn !== false;
    composer.render();
  };
  cur = c;
  c.look = Object.assign({}, LOOK0, spec.look || {});
  applyLook();
  applyLight();
  rebuildLights(c);
  views.front();
  tick();
  let lastWH = W + "x" + H;
  const ro = new ResizeObserver(() => { const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return; const k = w + "x" + h; if (k === lastWH) return; lastWH = k; renderer.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; if (!c.seatMode) camera.fov = fovFor(w / h); camera.updateProjectionMatrix(); try { composer.render(); } catch {} });
  ro.observe(container);
  c.ro = ro; c.stop = () => cancelAnimationFrame(raf); c.pmrem = pmrem;
  setLed(model.ledMode != null ? model.ledMode : "demo");
  if (!spec.userRig && !spec.lightScene) { setShow("basic"); c.light.work = Math.min(c.light.work, 0.12); applyLight(); }
  return true;
}
const emit = (c, ev, data) => { for (const fn of c.listeners[ev] || []) try { fn(data); } catch {} };
function on(ev, fn) { if (cur) (cur.listeners[ev] = cur.listeners[ev] || []).push(fn); }

// 작업등(밝게 보기) ↔ 공연(어두운 장내)
function applyLight() {
  const c = cur; if (!c) return;
  const L = c.light, w = Math.max(0, Math.min(1, L.work)), house = Math.max(0, Math.min(1, L.house));
  const dark = new THREE.Color(0x030305), bright = new THREE.Color(0xd8d9de);
  c.scene.background = dark.clone().lerp(bright, w * w * 0.9);
  c.hemi.intensity = 0.04 + house * 0.5 + w * 1.4; c.sun.intensity = w * 2.2; c.sun.castShadow = w > 0.15;
  c.scene.environmentIntensity = 0.08 + w * 0.9;
  c.mats.hall.color.set((c.look && c.look.hall) || "#2b2c30"); if (w > 0.5) c.mats.hall.color.lerp(new THREE.Color(0xb4b5ba), 0.45);
  const fog = Math.max(0, Math.min(1, L.haze)) * (1 - w);
  c.scene.fog = fog > 0.01 ? new THREE.FogExp2(c.scene.background.getHex(), (0.35 + fog * 1.4) / Math.max(20, c.size * 1.2)) : null;
  c.bloom.strength = 0.2 + (1 - w) * 0.5; c.bloom.threshold = 1.0; // LED 화면(최대 1.0)은 번지지 않게 — 빔·렌즈처럼 1을 넘는 빛만
  c.renderer.toneMappingExposure = 1.05;
  for (const F of c.fx) aimFixture(c, F);
}
// ---------- 재질 ----------
const LOOK0 = { deck: "gloss", deckColor: "", reflect: null, skirt: "#0b0b0c", truss: "silver", ledGlow: 1, seat: "#5c0c14", wall: "#1d1e22", hall: "#2b2c30" };
// 무대 바닥 마감: 색 · 거칠기 · 반사(0~1) · 결(나무·콘크리트)
const DECK_FIN = {
  gloss: { color: "#0c0c0e", rough: 0.3, reflect: 0.45, label: "유광 검정" },
  mirror: { color: "#08080a", rough: 0.08, reflect: 0.85, label: "거울" },
  matte: { color: "#111113", rough: 0.85, reflect: 0, label: "무광 검정" },
  white: { color: "#e6e6e8", rough: 0.35, reflect: 0.3, label: "흰색" },
  wood: { color: "#8a5a34", rough: 0.6, reflect: 0.12, label: "나무 마루" },
  concrete: { color: "#6b6b6e", rough: 0.9, reflect: 0, label: "콘크리트" },
};
const TRUSS_FIN = { silver: [0xc9ccd1, 0.32, 1], black: [0x1a1b1e, 0.5, 0.6], white: [0xe9e9eb, 0.4, 0.15] };
let woodTex = null, concTex = null;
function deckTex(kind) {
  if (kind === "wood") return (woodTex = woodTex || canvasTex(512, 512, (g, w, h) => {
    const n = 8; for (let i = 0; i < n; i++) { const v = 150 + Math.random() * 60; g.fillStyle = "rgb(" + v + "," + (v * 0.92) + "," + (v * 0.85) + ")"; g.fillRect(0, (i * h) / n, w, h / n - 2); g.fillStyle = "rgba(40,25,10,.5)"; g.fillRect(0, ((i + 1) * h) / n - 2, w, 2);
      for (let k = 0; k < 40; k++) { g.strokeStyle = "rgba(60,35,15," + (0.05 + Math.random() * 0.12) + ")"; g.beginPath(); const y = (i * h) / n + Math.random() * (h / n); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 3, w * 0.6, y - 3, w, y + 1); g.stroke(); }
      const off = Math.random() * w; g.fillStyle = "rgba(40,25,10,.6)"; g.fillRect(off, (i * h) / n, 2, h / n - 2); }
  }, [0.25, 0.25]));
  if (kind === "concrete") return (concTex = concTex || noiseTex("#9a9a9a", 34, 0.3));
  return null;
}
function applyLook() {
  const c = cur; if (!c) return; const L = c.look, M = c.mats;
  const fin = DECK_FIN[L.deck] || DECK_FIN.gloss;
  const col = L.deckColor || fin.color, refl = L.reflect == null ? fin.reflect : L.reflect, tex = deckTex(L.deck);
  for (const m of [M.deckTop, M.deckTopSolid]) { m.color.set(col); m.roughness = fin.rough; m.map = tex; m.needsUpdate = true; }
  // 반사: 거울 면(Reflector) 위에 얇은 막을 덮어 세기를 조절. 0이면 거울 면을 끈다
  c.reflOn = !!c.reflector && refl > 0.02;
  M.deckTop.opacity = c.reflOn ? Math.max(0.12, 1 - refl * 0.85) : 1; M.deckTop.transparent = c.reflOn; M.deckTop.depthWrite = !c.reflOn; M.deckTop.needsUpdate = true;
  M.skirt.color.set(L.skirt);
  const t = TRUSS_FIN[L.truss] || TRUSS_FIN.silver; M.truss.color.setHex(t[0]); M.truss.roughness = t[1]; M.truss.metalness = t[2];
  M.seat.color.set(L.seat); M.wall.color.set(L.wall);
  M.hall.color.set(L.hall); if (c.light && c.light.work > 0.5) M.hall.color.lerp(new THREE.Color(0xb4b5ba), 0.45);
  for (const Lx of c.leds || []) (Lx.mat || Lx.scr.material).color.setScalar(Math.max(0.2, Math.min(2, L.ledGlow)) * ((c.ledFx && c.ledFx.bright) || 1));
}
function setLook(patch) { if (!cur) return; Object.assign(cur.look, patch || {}); if (patch && patch.deck) { cur.look.deckColor = ""; cur.look.reflect = null; } cur.spec.look = Object.assign({}, cur.look); applyLook(); emit(cur, "change"); }
function getLook() { if (!cur) return null; const L = Object.assign({}, cur.look), fin = DECK_FIN[L.deck] || DECK_FIN.gloss; return Object.assign(L, { deckColorNow: L.deckColor || fin.color, reflectNow: L.reflect == null ? fin.reflect : L.reflect, hasMirror: !!cur.reflector }); }
function resetLook() { if (!cur) return; cur.look = Object.assign({}, LOOK0); cur.spec.look = Object.assign({}, cur.look); applyLook(); emit(cur, "change"); }
function setLight(patch) { if (!cur) return; const relight = patch && patch.master != null && (cur.light.master === 0) !== (patch.master === 0); Object.assign(cur.light, patch || {}); cur.spec.light = Object.assign({}, cur.light); applyLight(); if (relight) rebuildLights(cur); }
function getLight() { return cur ? Object.assign({}, cur.light) : null; }

// ---------- 조명기 고르기·바꾸기 ----------
function paintSel(c) {
  for (const F of c.fx) { const on = c.multi.includes(F); F.root.traverse((o) => { if (!o.isMesh) return; if (on && o.material === c.mats.fixture) o.material = c.mats.fixtureSel; else if (!on && o.material === c.mats.fixtureSel) o.material = c.mats.fixture; }); }
}
// 여러 대를 고르면 가운데 손잡이 하나로 함께 옮긴다
function attachSel(c) {
  if (c.multi.length === 1) { c.tc.setMode("translate"); c.tc.attach(c.multi[0].root); return; }
  if (c.multi.length > 1) {
    const ctr = new THREE.Vector3(); for (const F of c.multi) ctr.add(F.root.position); ctr.divideScalar(c.multi.length);
    if (!c.pivot) { c.pivot = new THREE.Object3D(); c.group.add(c.pivot); }
    c.pivot.position.copy(ctr); c.pivot.rotation.set(0, 0, 0); c.pivotStart = ctr.clone(); c.multiStart = c.multi.map((F) => F.root.position.clone());
    c.tc.setMode("translate"); c.tc.attach(c.pivot); return;
  }
  c.tc.detach();
}
function swapSel(c, F, nF) { const k = c.multi.indexOf(F); if (k < 0) return; c.multi[k] = nF; if (c.sel === F) c.sel = nF; paintSel(c); attachSel(c); }
function select(fid) {
  const c = cur; if (!c) return;
  const F = fid ? c.fx.find((x) => x.f.id === fid) || null : null;
  c.multi = F ? [F] : []; c.sel = F; paintSel(c); attachSel(c);
}
function toggleSelect(fid) {
  const c = cur; if (!c) return;
  const F = c.fx.find((x) => x.f.id === fid); if (!F) return;
  c.multi = c.multi.includes(F) ? c.multi.filter((x) => x !== F) : c.multi.concat([F]);
  c.sel = c.multi.length === 1 ? c.multi[0] : null; paintSel(c); attachSel(c);
}
function selectMany(ids) { const c = cur; if (!c) return; c.multi = c.fx.filter((F) => ids.includes(F.f.id)); c.sel = c.multi.length === 1 ? c.multi[0] : null; paintSel(c); attachSel(c); }
function selected() { return cur ? cur.multi.map((F) => F.f.id) : []; }
function updateFixtures(ids, patch) { for (const id of ids) updateFixture(id, typeof patch === "function" ? patch(cur.fx.find((F) => F.f.id === id).f) : patch); if (cur) { paintSel(cur); attachSel(cur); } }
// ---------- 무대 부품 고르기 · 지우기 · LED 옮기기 ----------
const PART_LABEL = { battens: "상부 바텐", decks: "무대 데크", leds: "LED 스크린", truss: "트러스", towers: "타워", walls: "벽", seats: "객석 블록", seatPts: "객석 (도면의 의자 점 전체)", drapes: "막" };
function partBounds(c, kind, i) {
  const b = new THREE.Box3(), sp = c.spec, v = (x, y, z) => b.expandByPoint(new THREE.Vector3(x, y, z));
  if (kind === "decks") { const d = sp.decks[i]; if (d) for (const q of d.poly) { v(q[0], q[1], d.z0 || 0); v(q[0], q[1], (d.z0 || 0) + d.h); } }
  else if (kind === "leds") { const L = c.leds[i]; if (L) b.setFromObject(L.grp); }
  else if (kind === "truss") { const t = sp.truss[i]; if (t) { v(t.x1, t.y1, t.z); v(t.x2, t.y2, t.z + t.size); b.expandByScalar(t.size / 2); } }
  else if (kind === "towers") { const t = sp.towers[i]; if (t) { v(t.x - t.size, t.y - t.size, 0); v(t.x + t.size, t.y + t.size, t.h); } }
  else if (kind === "drapes") { const d = sp.drapes[i]; if (d) { v(d.x1, d.y1, d.z0); v(d.x2, d.y2, d.z1); b.expandByScalar(0.1); } }
  else if (kind === "walls") { const w = sp.walls[i]; if (w) { v(w.x1, w.y1, 0); v(w.x2, w.y2, w.h); b.expandByScalar(w.t / 2); } }
  else if (kind === "seats") { const s2 = sp.seats[i]; if (s2) { const r = Math.hypot(s2.w, s2.d) / 2; v(s2.x - r, s2.y - r, s2.z0 || 0); v(s2.x + r, s2.y + r, (s2.z0 || 0) + s2.rows * (s2.rake || 0) + 1.2); } }
  else if (kind === "seatPts") { for (const q of sp.seatPts || []) v(q[0], q[1], (q[2] || 0) + 1); }
  return b;
}
function partBox(c) { if (c.partHelper) { c.scene.remove(c.partHelper); c.partHelper = null; } if (!c.part) return; const b = partBounds(c, c.part.kind, c.part.i); if (b.isEmpty()) return; c.partHelper = new THREE.Box3Helper(b.expandByScalar(0.05), 0xffd23f); c.scene.add(c.partHelper); }
function partInfo(c) { if (!c || !c.part) return null; const k = c.part.kind, arr = c.spec[k]; return { kind: k, i: c.part.i, label: PART_LABEL[k] || k, data: k === "seatPts" ? { count: (c.spec.seatPts || []).length } : arr && arr[c.part.i] ? JSON.parse(JSON.stringify(arr[c.part.i])) : null }; }
function selectPart(kind, i) {
  const c = cur; if (!c) return;
  c.part = kind ? { kind, i, obj: kind === "leds" && c.leds[i] ? c.leds[i].grp : null } : null;
  if (c.part && c.part.obj && c.moveLed) { c.tc.attach(c.part.obj); c.tc.showX = c.tc.showY = c.tc.mode !== "rotate"; c.tc.showZ = true; }
  else if (!c.multi.length) c.tc.detach();
  partBox(c);
}
function setPartMove(mode) { const c = cur; if (!c) return; c.moveLed = !!mode; if (mode) c.tc.setMode(mode === "rotate" ? "rotate" : "translate"); c.tc.setSpace(mode === "rotate" ? "local" : "world"); if (c.part) selectPart(c.part.kind, c.part.i); }
function setPickParts(on) { if (cur) { cur.pickParts = !!on; if (!on) selectPart(null); } }
function getCam() { const c = cur; return c ? { p: c.camera.position.toArray(), t: c.controls.target.toArray(), fov: c.camera.fov } : null; }
function setCam(v) { const c = cur; if (!c || !v) return; c.camera.position.fromArray(v.p); c.controls.target.fromArray(v.t); if (v.fov) { c.camera.fov = v.fov; c.camera.updateProjectionMatrix(); } c.controls.update(); }
function updateFixture(fid, patch) {
  const c = cur; if (!c) return null;
  const F = c.fx.find((x) => x.f.id === fid); if (!F) return null;
  const wasOn = F.f.on && F.f.int > 0, hungBefore = F.hung, typeBefore = F.f.type;
  Object.assign(F.f, patch);
  if (F.f.type !== typeBefore || (F.f.z > 2.2) !== hungBefore) { // 모양이 바뀌면 다시 만든다
    c.fixGroup.remove(F.root); const nF = buildFixture(c, F.f); nF.light = F.light; c.fx[c.fx.indexOf(F)] = nF; swapSel(c, F, nF); aimFixture(c, nF); return F.f;
  }
  if ((F.f.on && F.f.int > 0) !== wasOn) rebuildLights(c); else aimFixture(c, F);
  return F.f;
}
function addFixture(f) {
  const c = cur; if (!c) return null;
  const id = "f" + Date.now().toString(36);
  const base = c.sel ? c.sel.f : { x: 0, y: 2, z: 7, type: "spot", pan: 0, tilt: 55, color: "#ffffff", int: 1, on: true, zoom: 16 };
  const nf = Object.assign({}, base, { id, x: base.x + 1 }, f || {});
  c.spec.fixtures.push(nf); c.fx.push(buildFixture(c, nf)); rebuildLights(c); select(id); return nf;
}
function removeFixture(fid) {
  const c = cur; if (!c) return;
  const F = c.fx.find((x) => x.f.id === fid); if (!F) return;
  if (c.multi.includes(F)) { c.multi = c.multi.filter((x) => x !== F); c.sel = c.multi.length === 1 ? c.multi[0] : null; attachSel(c); }
  c.fixGroup.remove(F.root); c.fx.splice(c.fx.indexOf(F), 1); c.spec.fixtures = c.spec.fixtures.filter((x) => x.id !== fid); rebuildLights(c);
}
function setAll(patch) { if (!cur) return; for (const F of cur.fx) Object.assign(F.f, typeof patch === "function" ? patch(F.f) : patch); rebuildLights(cur); }
function setMoveMode(mode) { if (cur) cur.tc.setMode(mode === "rotate" ? "rotate" : "translate"); }
function getSpec() { return cur ? JSON.parse(JSON.stringify(Object.assign({}, cur.spec, { light: cur.light, look: cur.look }))) : null; }

// ---------- 조명 컷 ----------
// 조명기가 (x,y,z) 를 보게 팬·틸트 계산
function aimAt(f, x, y, z) { const dx = x - f.x, dy = y - f.y, dz = z - f.z; return { pan: +(Math.atan2(dx, -dy) / D2R).toFixed(1), tilt: +(Math.atan2(-dz, Math.hypot(dx, dy)) / D2R).toFixed(1) }; }
function stageArea(c) {
  const d = c.decks.length ? c.decks.reduce((a, b) => (b.poly.length && Math.abs(THREE.ShapeUtils.area(b.poly.map((q) => new THREE.Vector2(q[0], q[1])))) > Math.abs(THREE.ShapeUtils.area(a.poly.map((q) => new THREE.Vector2(q[0], q[1])))) ? b : a)) : null;
  if (!d) return { x0: -6, x1: 6, y0: 0, y1: 6, z: 0 };
  const xs = d.poly.map((q) => q[0]), ys = d.poly.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z: d.z };
}
const hash = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
function presetFor(c, name) {
  const A = stageArea(c), w = A.x1 - A.x0, d = A.y1 - A.y0;
  const onStage = (i, spread) => [A.x0 + w * (0.12 + 0.76 * ((i * 0.618) % 1)), A.y0 + d * (0.25 + spread * hash(i, 2)), A.z + 1.2];
  // 빔 쇼: 공중으로 부채꼴 (객석 위 허공), 바닥 조명은 위로
  const fan = (f, i) => { const up = f.z < 2.2, side = (i % 2 ? 1 : -1) * (0.3 + 0.7 * hash(i, 4)); return up ? [f.x + side * 10, f.y - 3 - hash(i, 3) * 6, f.z + 16] : [f.x + side * 0.9 * Math.max(10, w), f.y - 2 - hash(i, 5) * 7, f.z + 5 + hash(i, 6) * 9]; };
  const soft = (f, i, cols) => Object.assign({ on: true, int: 0.35, color: cols[i % cols.length], zoom: 30 }, aimAt(f, ...onStage(i, 0.7)));
  return {
    basic: (f, i) => Object.assign({ on: true, int: 0.8, color: ["#fff1dc", "#ffe2b8", "#e9f0ff"][i % 3], zoom: f.type === "beam" ? 7 : f.type === "wash" ? 26 : 16 }, aimAt(f, ...onStage(i, 0.5))),
    warm: (f, i) => Object.assign({ on: true, int: 0.85, color: ["#ffb35c", "#ffd59a", "#ff9a3c"][i % 3], zoom: 30 }, aimAt(f, ...onStage(i, 0.6))),
    beam: (f, i) => f.type === "wash" ? soft(f, i, ["#9fc4ff", "#ffffff"]) : Object.assign({ on: true, int: 1, color: ["#ffffff", "#cfe8ff"][i % 2], zoom: 3.5 }, aimAt(f, ...fan(f, i))),
    red: (f, i) => f.type === "wash" ? soft(f, i, ["#ff1f3d", "#ff5a1a"]) : Object.assign({ on: true, int: 1, color: ["#ff1f3d", "#ff5a1a", "#ff2d8a"][i % 3], zoom: 5 }, aimAt(f, ...(i % 4 ? fan(f, i) : onStage(i, 0.6)))),
    blue: (f, i) => f.type === "wash" ? soft(f, i, ["#2b5bff", "#8a3dff"]) : Object.assign({ on: true, int: 1, color: ["#2b5bff", "#8a3dff", "#22d8ff"][i % 3], zoom: 5 }, aimAt(f, ...(i % 4 ? fan(f, i) : onStage(i, 0.6)))),
  };
}
const PRESETS = { basic: 1, beam: 1, warm: 1, red: 1, blue: 1 };
const _OLD_PRESETS = {
  basic: (f, i) => ({ on: true, int: 1, color: "#fff4e5", zoom: 18, tilt: f.z > 2.2 ? 55 : -70 }),
  beam: (f, i) => ({ on: true, int: 1, color: ["#ffffff", "#bfe4ff"][i % 2], type: f.type === "wash" ? "wash" : "beam", zoom: f.type === "wash" ? 26 : 3, tilt: f.z > 2.2 ? 40 + 25 * Math.abs(Math.sin(i * 1.3)) : -60 - 20 * Math.abs(Math.sin(i)), pan: Math.sin(i * 1.7) * 35 }),
  warm: (f, i) => ({ on: true, int: 0.9, color: ["#ffb35c", "#ffd59a"][i % 2], zoom: 28, tilt: f.z > 2.2 ? 60 : -75, pan: 0 }),
  red: (f, i) => ({ on: true, int: 1, color: ["#ff1f3d", "#ff6a1a"][i % 2], zoom: 6, tilt: f.z > 2.2 ? 45 + 20 * Math.abs(Math.sin(i)) : -65, pan: Math.sin(i * 1.7) * 40 }),
  blue: (f, i) => ({ on: true, int: 1, color: ["#2b5bff", "#8a3dff", "#22e6ff"][i % 3], zoom: 6, tilt: f.z > 2.2 ? 45 + 20 * Math.abs(Math.sin(i)) : -65, pan: Math.sin(i * 1.7) * 40 }),
};
function setShow(name) {
  const c = cur; if (!c) return;
  if (!name) { setAll({ on: false }); setLight({ work: 1, haze: 0.1 }); return; }
  const P = presetFor(c, name), pr = P[name] || P.basic;
  c.fx.forEach((F, i) => { const p = pr(F.f, i); const typeChange = p.type && p.type !== F.f.type; Object.assign(F.f, p); if (typeChange) { c.fixGroup.remove(F.root); const nF = buildFixture(c, F.f); c.fx[i] = nF; swapSel(c, F, nF); } });
  c.spec.lightScene = name;
  if (name !== "basic" && name !== "warm") c.light.haze = Math.max(c.light.haze, 0.55);
  c.light.work = Math.min(c.light.work, 0.06); c.light.master = c.light.master || 1;
  applyLight(); rebuildLights(c);
}
let ledMode = "demo";
function ledCropMat(mt) {
  if (mt.userData.crop) return; mt.userData.crop = true;
  mt.onBeforeCompile = (sh) => {
    sh.uniforms.uCrop = (cur && cur.ledCrop) || { value: new THREE.Vector4(-9, -9, 9, 9) };
    sh.fragmentShader = "uniform vec4 uCrop;\n" + sh.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n#ifdef USE_MAP\n if (vMapUv.x < uCrop.x || vMapUv.x > uCrop.z || vMapUv.y < uCrop.y || vMapUv.y > uCrop.w) diffuseColor.rgb = vec3(0.0);\n#endif");
  };
  mt.customProgramCacheKey = () => "ledcrop"; mt.needsUpdate = true;
}
function ledMat(Lx, mode, tex) { const mt = Lx.mat || Lx.scr.material; if (cur) { cur.ledCrop = cur.ledCrop || { value: new THREE.Vector4(-9, -9, 9, 9) }; ledCropMat(mt); } mt.map = mode === "media" && tex ? tex : mode === "green" ? (Lx.green = Lx.green || greenTex()) : mode === "demo" ? (Lx.demo = Lx.demo || demoTex()) : Lx.offTex; mt.needsUpdate = true; }
// true = 크로마 그린, false = 기본 화면, "off" = 꺼진 LED(캐비닛만)
function setLed(mode) { if (!cur) return; ledMode = mode === true ? "green" : mode === "off" ? "off" : "demo"; if (cur.media) return; for (const L of cur.leds) ledMat(L, ledMode); }
// LED 전체를 한 화면으로 보고 가로 위치대로 펼친다 (와이드 소스가 여러 LED에 이어진다)
function setLedMedia(url) {
  const c = cur; if (!c) return false;
  if (c.media) { if (c.media.video) { c.media.video.pause(); c.media.video.src = ""; } c.media.tex.dispose(); c.media = null; }
  if (!url) { for (const L of c.leds) ledMat(L, ledMode); return true; }
  let tex, video = null;
  if (/\.(mp4|mov|webm)(\?|&|$)/i.test(url) || /%2E(mp4|mov|webm)/i.test(url)) {
    video = document.createElement("video"); Object.assign(video, { src: url, loop: true, muted: true, playsInline: true, crossOrigin: "anonymous" }); video.play().catch(() => {});
    tex = new THREE.VideoTexture(video);
  } else tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  // 화질: 비스듬히 봐도 흐려지지 않게 (밉맵 + 최대 이방성 필터)
  tex.anisotropy = c.renderer.capabilities.getMaxAnisotropy ? c.renderer.capabilities.getMaxAnisotropy() : 8;
  if (!video) { tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; } else { tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; }
  tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  if (!video) tex.onUpdate = null;
  // 모든 LED를 왼쪽부터 이어 붙인 한 장으로: 각 LED는 전체 폭에서 자기 구간만 쓴다 (곡면·꺾인 면은 펼쳐서)
  const [x0, x1] = c.ledSpan || [0, 1], span = Math.max(0.01, x1 - x0);
  for (const L of c.leds) {
    const g = L.scr.geometry, pos = g.attributes.position, uv = g.attributes.uv, wp = new THREE.Vector3();
    if (L.arc) { for (let i = 0; i < L.arc.length; i++) uv.setXY(i, (L.off + L.arc[i]) / c.ledTotal, L.vv[i]); }
    else { L.scr.updateMatrixWorld(true); for (let i = 0; i < pos.count; i++) { wp.fromBufferAttribute(pos, i).applyMatrix4(L.scr.matrixWorld); uv.setX(i, (wp.x - x0) / span); } }
    uv.needsUpdate = true;
    ledMat(L, "media", tex);
  }
  c.media = { tex, video, url };
  applyLedFx(c);
  if (!video) { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => { c.ledAvg = avgColor(im); applyLedFx(c); }; im.src = url; }
  return true;
}
// ---------- LED 표현: 밝기 · 주변 발광 · 이미지 위치(LED는 그대로, 화면 안의 그림만 옮김) ----------
const LEDFX0 = { bright: 1, glow: 0.5, ox: 0, oy: 0, sx: 1, sy: 1, cl: 0, cr: 0, ct: 0, cb: 0 };
function avgColor(im) {
  try { const cv = document.createElement("canvas"); cv.width = 16; cv.height = 8; const g = cv.getContext("2d"); g.drawImage(im, 0, 0, 16, 8); const d = g.getImageData(0, 0, 16, 8).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace); } catch { return null; }
}
// 화면이 바라보는 쪽(바깥 법선) — 곡면이면 평균, 못 구하면 객석 쪽(-Y)
function scrNormal(scr) {
  const n = scr.geometry.attributes.normal, v = new THREE.Vector3(), a = new THREE.Vector3();
  if (n) { const step = Math.max(1, Math.floor(n.count / 400)); for (let i = 0; i < n.count; i += step) a.add(v.fromBufferAttribute(n, i)); }
  scr.updateMatrixWorld(true); a.transformDirection(scr.matrixWorld);
  if (a.lengthSq() < 1e-6 || !isFinite(a.x)) a.set(0, -1, 0);
  a.z *= 0.3; return a.normalize();
}
function applyLedFx(c) {
  if (!c) return;
  const f = Object.assign({}, LEDFX0, c.ledFx || {});
  if (f.zoom != null && c.ledFx && c.ledFx.sx == null) { f.sx = f.sy = f.zoom; }
  // 밝기: 화면 자체 밝기 (100% = 기본 · 최대 400%까지 더 밝게)
  for (const Lx of c.leds || []) (Lx.mat || Lx.scr.material).color.setScalar(Math.max(0, Math.min(4, f.bright)));
  // 그림: 크롭(좌·우·위·아래) → 가로·세로 크기 → 위치. 크롭 바깥은 검게(늘어나지 않음)
  const t = c.media && c.media.tex;
  c.ledCrop = c.ledCrop || { value: new THREE.Vector4(-9, -9, 9, 9) };
  if (t) {
    const cl = Math.max(0, Math.min(0.95, f.cl)), cr = Math.max(0, Math.min(0.95 - cl, f.cr)), cb = Math.max(0, Math.min(0.95, f.cb)), ct = Math.max(0, Math.min(0.95 - cb, f.ct));
    const cw = Math.max(0.02, 1 - cl - cr), ch = Math.max(0.02, 1 - ct - cb), sx = Math.max(0.05, f.sx), sy = Math.max(0.05, f.sy);
    t.center.set(0, 0); t.rotation = 0; t.repeat.set(cw / sx, ch / sy);
    t.offset.set(cl + cw * (0.5 - (0.5 + f.ox) / sx), cb + ch * (0.5 - (0.5 + f.oy) / sy)); t.needsUpdate = true;
    c.ledCrop.value.set(cl, cb, 1 - cr, 1 - ct);
  } else c.ledCrop.value.set(-9, -9, 9, 9);
  // 주변 반사광: LED 화면 자체가 '그 크기 그대로의 면광원'이 되어, 화면에 나오는 그림의 색으로 앞쪽 바닥·구조물·오브제를 비춘다
  //  (점광원·스포트라이트를 쓰지 않음 — 화면 면 전체에서 나오는 빛이라 가장자리까지 부드럽게 퍼진다)
  if (!c.ledLights) c.ledLights = [];
  const glow = Math.max(0, f.glow), want = (c.leds || []).length && glow > 0.001 ? c.leds.length : 0;
  while (c.ledLights.length > want) { const L = c.ledLights.pop(); c.scene.remove(L); L.dispose && L.dispose(); }
  const col = (c.media && c.ledAvg) || new THREE.Color(0.55, 0.62, 1);
  c.leds.slice(0, want).forEach((Lx, i) => {
    let L = c.ledLights[i];
    if (L && !L.isRectAreaLight) { c.scene.remove(L); if (L.target) c.scene.remove(L.target); L = null; }
    if (!L) { L = new THREE.RectAreaLight(0xffffff, 0, 1, 1); c.ledLights[i] = L; c.scene.add(L); }
    const bb = new THREE.Box3().setFromObject(Lx.scr), ctr = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    const nrm = Lx.nrm || (Lx.nrm = scrNormal(Lx.scr)), wsz = Math.max(0.2, sz.x, sz.y), hsz = Math.max(0.2, sz.z);
    L.width = wsz; L.height = hsz;
    L.position.copy(ctr).addScaledVector(nrm, 0.03); // 화면 바로 앞 (화면 자신은 비추지 않게)
    L.lookAt(ctr.clone().addScaledVector(nrm, 10));
    L.color.copy(col); L.intensity = glow * Math.max(0, Math.min(4, f.bright)) * 9;
  });
  // 영상이면 지금 나오는 장면의 색을 계속 따라간다
  if (c.ledAvgTimer && !(c.media && c.media.video)) { clearInterval(c.ledAvgTimer); c.ledAvgTimer = null; }
  if (c.media && c.media.video && !c.ledAvgTimer && want) c.ledAvgTimer = setInterval(() => { const v = c.media && c.media.video; if (!v || !c.ledLights.length) return; if (v.readyState >= 2) { const a = avgColor(v); if (a) { c.ledAvg = a; for (const L of c.ledLights) L.color.copy(a); } } }, 300);
}
function ledInfo() {
  const c = cur; if (!c) return null; const t = c.media && c.media.tex, im = t && (t.image || {});
  const iw = im && (im.videoWidth || im.naturalWidth || im.width), ih = im && (im.videoHeight || im.naturalHeight || im.height);
  let sw = 0, sh = 0; for (const L of c.leds || []) { const b = new THREE.Box3().setFromObject(L.scr), z = b.getSize(new THREE.Vector3()); sw += Math.max(z.x, z.y); sh = Math.max(sh, z.z); }
  return { imgAspect: iw && ih ? iw / ih : 0, scrAspect: sw && sh ? sw / sh : 0 };
}
function setLedFx(o) { const c = cur; if (!c) return; c.ledFx = Object.assign({}, LEDFX0, c.ledFx || {}, o || {}); applyLedFx(c); }
// ---------- 프로젝션 모드: 프로젝터 자리에서 이미지·영상을 무대에 비춘다 (그림자까지) ----------
// 실제 프로젝터처럼: 기종(밝기·해상도) · 렌즈(스로우비·줌·시프트) · 위치·각도. 직사각형으로 투사되고 곡면·굴곡도 그대로 따라간다
const PROJ_MODELS = {
  "PT-RQ35K": { name: "Panasonic PT-RQ35K", lm: 30000, res: [3840, 2160] },
  "PT-RZ21K": { name: "Panasonic PT-RZ21K", lm: 20000, res: [1920, 1200] },
  "EB-PU2220B": { name: "Epson EB-PU2220B", lm: 20000, res: [1920, 1200] },
  "UDX-4K32": { name: "Barco UDX-4K32", lm: 31000, res: [3840, 2400] },
  "G4K35": { name: "Christie Griffyn 4K35", lm: 36500, res: [4096, 2160] },
  "custom": { name: "직접 설정", lm: 10000, res: [1920, 1080] },
};
function projDefaults(c, o) {
  const b = c.core || new THREE.Box3(new THREE.Vector3(-8, 0, 0), new THREE.Vector3(8, 6, 6)), ctr = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
  const d = { model: "PT-RQ35K", tr: 1.4, shiftV: 0, shiftH: 0, out: 100, roll: 0 };
  const m = PROJ_MODELS[o.model || d.model] || PROJ_MODELS.custom;
  d.lm = m.lm; d.resW = m.res[0]; d.resH = m.res[1];
  // 기본 자리: 객석 쪽(앞, -Y) 가운데 · 무대가 화면에 꽉 차는 거리
  const tr = o.tr || d.tr, wantW = Math.max(6, size.x * 1.05), dist = wantW * tr;
  d.px = ctr.x; d.py = b.min.y - dist; d.pz = Math.max(3, ctr.z + size.z * 0.35);
  const dir = new THREE.Vector3(ctr.x - d.px, ctr.y - d.py, ctr.z - d.pz);
  d.pan = Math.atan2(-dir.x, dir.y) / D2R; d.tilt = Math.atan2(-dir.z, Math.hypot(dir.x, dir.y)) / D2R;
  return d;
}
function projBody() {
  const g = new THREE.Group(), mBody = new THREE.MeshStandardMaterial({ color: 0x1d1f26, roughness: 0.45, metalness: 0.3 }), mLens = new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.15, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.3), mBody); body.position.y = -0.2; g.add(body); // 렌즈 방향 = +Y
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.18, 24), mLens); lens.position.set(0, 0.27, 0); g.add(lens);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), new THREE.MeshBasicMaterial({ color: 0xbcc6ff })); glass.rotation.x = -Math.PI / 2; glass.position.set(0, 0.362, 0); g.add(glass);
  g.traverse((x) => { if (x.isMesh) { x.castShadow = false; x.userData.projector = true; } });
  return g;
}
function projDir(o) { const p = o.pan * D2R, t = o.tilt * D2R; return new THREE.Vector3(-Math.sin(p) * Math.cos(t), Math.cos(p) * Math.cos(t), -Math.sin(t)).normalize(); }
// 투사 셰이더: 프로젝터 자리에서 본 화면 좌표로 그림을 입힌다. 가려진 곳(그림자)은 깊이 지도로 뺀다.
// 실제 빛(SpotLight)을 쓰지 않으므로 '투사 대상'으로 정한 면에만 그림이 얹힌다.
const PROJ_VS = "varying vec3 vW; varying vec3 vN;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}";
const PROJ_FS = "uniform sampler2D map; uniform sampler2D depthMap; uniform mat4 projVP; uniform vec3 projPos; uniform float gain; uniform vec4 crop; uniform vec2 nf; varying vec3 vW; varying vec3 vN;\n#include <common>\n#include <logdepthbuf_pars_fragment>\n" +
  "float lin(float z){ return nf.x*nf.y/(nf.y - z*(nf.y-nf.x)); }\n" +
  "void main(){\n#include <logdepthbuf_fragment>\n vec4 pc = projVP * vec4(vW,1.0); if (pc.w <= 0.0) discard; vec3 nd = pc.xyz / pc.w; vec2 uv = nd.xy*0.5+0.5; if (uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0) discard;\n" +
  " float d = lin(nd.z*0.5+0.5), sd = lin(texture2D(depthMap, uv).r); if (d > sd + 0.03 + d*0.004) discard;\n" +
  " vec3 L = projPos - vW; float dist = length(L); float ndl = abs(dot(normalize(vN), L/dist));\n" +
  " vec2 iu = vec2(crop.x + uv.x*(1.0-crop.x-crop.y), crop.w + uv.y*(1.0-crop.z-crop.w));\n" +
  " vec3 col = texture2D(map, iu).rgb * gain * ndl / (dist*dist);\n gl_FragColor = vec4(col, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}";
const projIcon = canvasTex(64, 64, (g) => { g.fillStyle = "rgba(20,24,40,.85)"; g.beginPath(); g.arc(32, 32, 29, 0, 7); g.fill(); g.strokeStyle = "#9fb0ff"; g.lineWidth = 3; g.stroke(); g.fillStyle = "#e8ecff"; g.fillRect(16, 24, 24, 16); g.beginPath(); g.arc(44, 32, 6, 0, 7); g.fill(); g.fillStyle = "#9fb0ff"; g.beginPath(); g.moveTo(50, 32); g.lineTo(58, 24); g.lineTo(58, 40); g.fill(); });
function projTargets(c, o) {
  const scr = new Set((c.leds || []).map((L) => L.scr));
  const all = []; c.group.traverse((x) => { if (x.isMesh && x.visible && !x.userData.projector && !x.userData.projOverlay && !(x.material && x.material.transparent && x.material.opacity < 0.3)) all.push(x); });
  if (o.target !== "all" && scr.size) return { list: all.filter((m) => scr.has(m)), all, screensOnly: true };
  return { list: all, all, screensOnly: false };
}
function setProjector(o) {
  const c = cur; if (!c) return null;
  const keepBody = c.proj && c.proj.body;
  if (c.proj) {
    for (const ov of c.proj.overlays || []) { if (ov.parent) ov.parent.remove(ov); }
    if (c.proj.mat) c.proj.mat.dispose();
    if (c.proj.frustum) c.scene.remove(c.proj.frustum);
    if (c.proj.video && (!o || o.url !== c.proj.o.url)) { c.proj.video.pause(); c.proj.video.src = ""; }
    if (c.proj.tex && (!o || o.url !== c.proj.o.url)) c.proj.tex.dispose();
  }
  if (!o || !o.url) { if (keepBody) { if (c.tc.object === keepBody) c.tc.detach(); c.scene.remove(keepBody); } if (c.projRT) { c.projRT.dispose(); c.projRT = null; } c.proj = null; return null; }
  const prev = c.proj; c.proj = null;
  const d = projDefaults(c, o); for (const k of Object.keys(d)) if (o[k] == null || Number.isNaN(o[k])) o[k] = d[k];
  let tex = prev && prev.o.url === o.url ? prev.tex : null, video = prev && prev.o.url === o.url ? prev.video : null;
  if (!tex) {
    if (/\.(mp4|mov|webm)(\?|&|$)/i.test(o.url) || /%2E(mp4|mov|webm)/i.test(o.url)) { video = document.createElement("video"); Object.assign(video, { src: o.url, loop: true, muted: true, playsInline: true, crossOrigin: "anonymous" }); video.play().catch(() => {}); tex = new THREE.VideoTexture(video); }
    else tex = new THREE.TextureLoader().load(o.url);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  // 렌즈: 스로우비 → 가로·세로 반각. 화면비는 프로젝터 해상도대로
  const aspect = Math.max(0.2, (o.resW || 1920) / (o.resH || 1080));
  const hHalf = Math.atan(1 / (2 * Math.max(0.2, o.tr))), vHalf = Math.atan(Math.tan(hHalf) / aspect);
  const pos = new THREE.Vector3(o.px, o.py, o.pz);
  const fwd = projDir(o), right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 0, 1)).normalize(), up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const aim = fwd.clone().add(up.clone().multiplyScalar(Math.tan(vHalf) * 2 * (o.shiftV || 0) / 100)).add(right.clone().multiplyScalar(Math.tan(hHalf) * 2 * (o.shiftH || 0) / 100)).normalize();
  const rollUp = up.clone().applyAxisAngle(aim, (o.roll || 0) * D2R);
  // 투사 카메라
  const near = 0.3, far = 600;
  const pcam = new THREE.PerspectiveCamera((2 * vHalf) / D2R, aspect, near, far);
  pcam.position.copy(pos); pcam.up.copy(rollUp); pcam.lookAt(pos.clone().add(aim)); pcam.updateMatrixWorld(true); pcam.updateProjectionMatrix();
  const VP = new THREE.Matrix4().multiplyMatrices(pcam.projectionMatrix, pcam.matrixWorldInverse);
  // 프로젝터 모델 + 언제나 같은 크기로 보이는 손잡이(멀리 있어도 클릭해서 잡을 수 있게)
  const body = keepBody || projBody(); body.position.copy(pos);
  { const r2 = new THREE.Vector3().crossVectors(aim, rollUp).normalize(), z2 = new THREE.Vector3().crossVectors(r2, aim).normalize(); body.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r2, aim, z2)); }
  if (!body.userData.handle) { const hs = new THREE.Sprite(new THREE.SpriteMaterial({ map: projIcon, depthTest: false, transparent: true, sizeAttenuation: false })); hs.scale.set(0.045, 0.045, 1); hs.renderOrder = 999; hs.userData.projector = true; hs.userData.projHandle = true; body.add(hs); body.userData.handle = hs; }
  if (!keepBody) c.scene.add(body);
  body.updateMatrixWorld(true);
  // 깊이 지도: 프로젝터에서 본 장면 (가려진 면에는 그림이 얹히지 않게)
  const T = projTargets(c, o);
  const dw = 1536, dh = Math.max(128, Math.round(dw / aspect));
  if (!c.projRT || c.projRT.width !== dw || c.projRT.height !== dh) { if (c.projRT) c.projRT.dispose(); c.projRT = new THREE.WebGLRenderTarget(dw, dh, { depthTexture: new THREE.DepthTexture(dw, dh), depthBuffer: true }); }
  const hidden = []; c.scene.traverse((x) => { if (x.visible && (x.userData.projector || x.isSprite || x.isLine || x.isLineSegments || x.isPoints || (x.isMesh && x.material && x.material.transparent))) { hidden.push(x); x.visible = false; } });
  const helper = c.tc.getHelper ? c.tc.getHelper() : c.tc, hv = helper.visible; helper.visible = false;
  const rt0 = c.renderer.getRenderTarget(), bg = c.scene.background, fog = c.scene.fog; c.scene.background = null; c.scene.fog = null;
  c.renderer.setRenderTarget(c.projRT); c.renderer.clear(); c.renderer.render(c.scene, pcam); c.renderer.setRenderTarget(rt0);
  c.scene.background = bg; c.scene.fog = fog; helper.visible = hv; for (const x of hidden) x.visible = true;
  // 밝기: 1 m 거리에서의 조도(lux) = 루멘 ÷ (1 m에서의 화면 넓이). 화면 표현 계수로 나눈다
  const out = (o.out == null ? 100 : o.out) / 100, area1 = 4 * Math.tan(hHalf) * Math.tan(vHalf);
  const gain = ((o.lm || 10000) * out / Math.max(1e-4, area1)) / 600; // 약 600 lux ≈ 그림 원래 밝기
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, depthMap: { value: c.projRT.depthTexture }, projVP: { value: VP }, projPos: { value: pos.clone() }, gain: { value: gain },
      crop: { value: new THREE.Vector4(o.cl || 0, o.cr || 0, o.ct || 0, o.cb || 0) }, nf: { value: new THREE.Vector2(near, far) } },
    vertexShader: PROJ_VS, fragmentShader: PROJ_FS, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, toneMapped: true, fog: false,
  });
  const overlays = [];
  for (const m of T.list) { if (!m.geometry || !m.geometry.attributes.normal) continue; const ov = new THREE.Mesh(m.geometry, mat); ov.userData.projector = true; ov.userData.projOverlay = true; ov.castShadow = false; ov.receiveShadow = false; ov.renderOrder = 5; m.add(ov); overlays.push(ov); }
  // 투사 범위 표시: 화면 가운데·네 모서리로 광선을 쏴 실제로 닿는 곳(대상 면 기준)
  const ray = new THREE.Raycaster(); ray.far = 500;
  const hit = (dx, dy) => { const v = aim.clone().add(right.clone().multiplyScalar(Math.tan(hHalf) * dx)).add(rollUp.clone().multiplyScalar(Math.tan(vHalf) * dy)).normalize(); ray.set(pos, v); const h = ray.intersectObjects(T.all, false)[0]; return h ? h.point : pos.clone().add(v.multiplyScalar(30)); };
  const P = [hit(-1, 1), hit(1, 1), hit(1, -1), hit(-1, -1)], C = hit(0, 0);
  const lg = new THREE.BufferGeometry().setFromPoints([pos, P[0], pos, P[1], pos, P[2], pos, P[3], P[0], P[1], P[1], P[2], P[2], P[3], P[3], P[0]]);
  const frustum = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8f9bff, transparent: true, opacity: o.showFrustum === false ? 0 : 0.55 })); frustum.userData.projector = true; c.scene.add(frustum);
  const dist = pos.distanceTo(C), w = 2 * dist * Math.tan(hHalf), h = w / aspect;
  c.proj = { tex, video, helper: body, body, frustum, o, mat, overlays, pcam };
  const lux = ((o.lm || 10000) * out) / Math.max(0.1, w * h);
  return { dist: +dist.toFixed(2), w: +w.toFixed(2), h: +h.toFixed(2), px: +((w * 1000) / (o.resW || 1920)).toFixed(1), lux: Math.round(lux), targets: overlays.length, screensOnly: T.screensOnly, o };
}
// 프로젝터 잡기: 이동 / 회전 / 크기(=투사 화면 크기, 스로우비) — 3D 툴처럼 화면에서 직접
function projGrab(on, mode) {
  const c = cur; if (!c || !c.proj) return false;
  if (on) { c.projMode = mode || c.projMode || "translate"; c.tc.attach(c.proj.body); c.tc.setMode(c.projMode); c.tc.setSpace(c.projMode === "rotate" ? "local" : "world"); c.tc.showX = c.tc.showY = c.tc.showZ = true; c.projGrab = true; }
  else { if (c.tc.object === c.proj.body) c.tc.detach(); c.tc.setSpace("world"); c.projGrab = false; }
  return true;
}
// 회전한 몸체 → 팬·틸트·롤
function projFromBody(c) {
  const q = c.proj.body.quaternion, o = c.proj.o;
  const aim = new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize();
  o.pan = +(Math.atan2(-aim.x, aim.y) / D2R).toFixed(2); o.tilt = +(Math.atan2(-aim.z, Math.hypot(aim.x, aim.y)) / D2R).toFixed(2);
  const right = new THREE.Vector3().crossVectors(aim, new THREE.Vector3(0, 0, 1)).normalize(), up = new THREE.Vector3().crossVectors(right, aim).normalize();
  const bu = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  o.roll = +(Math.atan2(new THREE.Vector3().crossVectors(up, bu).dot(aim), up.dot(bu)) / D2R).toFixed(2);
  o.shiftV = 0; o.shiftH = 0;
}
// 아래에 있는 구조물(트러스·모델) 위에 프로젝터를 얹는다
function projSnap() {
  const c = cur; if (!c || !c.proj) return null;
  const meshes = []; c.group.traverse((x) => { if (x.isMesh && x.visible && !x.userData.projector) meshes.push(x); });
  const ray = new THREE.Raycaster(new THREE.Vector3(c.proj.o.px, c.proj.o.py, c.proj.o.pz + 0.5), new THREE.Vector3(0, 0, -1)); const h = ray.intersectObjects(meshes, false)[0];
  c.proj.o.pz = +((h ? h.point.z : 0) + 0.17).toFixed(3);
  return setProjector(c.proj.o);
}
function setRole(role, vis) { if (!cur) return; const o = cur.group.getObjectByName(role); if (o) o.visible = !!vis; }
function setLines(vis) { setRole("lines", vis); }
function setAutoRotate(v) { if (cur) { cur.controls.autoRotate = !!v; cur.controls.autoRotateSpeed = 1.2; } }
function setYaw(d) { if (!cur) return; cur.group.rotation.z = (d || 0) * D2R; cur.spec.yaw = d || 0; for (const F of cur.fx) aimFixture(cur, F); }
// 시점: 무대 부품 기준으로 잡고, 벽이 있으면 벽 안쪽에 둔다
function camPos(x, y, z) {
  const c = cur, I = c.inner;
  if (I) { x = Math.max(I.min.x + 1.2, Math.min(I.max.x - 1.2, x)); y = Math.max(I.min.y + 1.2, Math.min(I.max.y - 1.2, y)); z = Math.min(I.max.z - 0.5, z); }
  c.camera.position.set(x, y, z);
}
const views = {
  front: () => { const b = cur.core, w = Math.max(8, b.max.x - b.min.x); camPos((b.min.x + b.max.x) / 2, b.min.y - w * 0.95, Math.max(3.2, w * 0.16)); },
  back: () => { const b = cur.core, w = Math.max(8, b.max.x - b.min.x); camPos((b.min.x + b.max.x) / 2, b.max.y + w * 0.5, w * 0.3); },
  top: () => { const b = cur.core, t = cur.controls.target, w = Math.max(10, b.max.x - b.min.x, b.max.y - b.min.y); camPos(t.x, t.y - 0.01, w * 1.3); },
  left: () => { const b = cur.core, w = Math.max(8, b.max.x - b.min.x); camPos(b.min.x - w * 0.35, b.min.y - w * 0.45, w * 0.25); },
  right: () => { const b = cur.core, w = Math.max(8, b.max.x - b.min.x); camPos(b.max.x + w * 0.35, b.min.y - w * 0.45, w * 0.25); },
};
function view(name) { if (!cur || !views[name]) return; cur.seatMode = false; cur.camera.fov = fovFor(cur.camera.aspect); cur.camera.updateProjectionMatrix(); cur.controls.target.copy(cur.target0); views[name](); cur.camera.lookAt(cur.controls.target); cur.controls.update(); }
// 객석 자리에서 보기: 그 자리 눈높이에서 LED 가운데를 본다
function seatView(i) {
  const c = cur; if (!c || !c.seatPts.length) return false;
  const p = c.seatPts[Math.max(0, Math.min(c.seatPts.length - 1, i))];
  const wp = new THREE.Vector3(p[0], p[1], p[2]).applyAxisAngle(new THREE.Vector3(0, 0, 1), c.group.rotation.z);
  const L = c.leds[0]; const tg = L ? new THREE.Box3().setFromObject(L.scr).getCenter(new THREE.Vector3()) : c.target0.clone();
  c.seatMode = true; c.camera.position.copy(wp); c.controls.target.copy(tg); c.camera.fov = Math.max(50, fovFor(c.camera.aspect)); c.camera.updateProjectionMatrix(); c.controls.update();
  return true;
}
function seatCount() { return cur ? cur.seatPts.length : 0; }

// 지금 시점을 고해상도로 (기본 3840×2160) — 조명·번짐까지 그대로
function capture(w, h) {
  const c = cur; if (!c) return Promise.resolve(null);
  w = w || 3840; h = h || 2160;
  const el = c.renderer.domElement, ow = el.clientWidth, oh = el.clientHeight, pr = c.renderer.getPixelRatio();
  const helperVis = c.tc.getHelper ? c.tc.getHelper().visible : c.tc.visible;
  if (c.tc.getHelper) c.tc.getHelper().visible = false; else c.tc.visible = false;
  c.renderer.setPixelRatio(1); c.renderer.setSize(w, h, false); c.composer.setPixelRatio(1); c.composer.setSize(w, h);
  c.camera.aspect = w / h; c.camera.updateProjectionMatrix();
  for (const F of c.fx) if (F.light && F.light.castShadow) { F.light.shadow.mapSize.set(2048, 2048); if (F.light.shadow.map) { F.light.shadow.map.dispose(); F.light.shadow.map = null; } }
  c.composer.render();
  return new Promise((ok) => el.toBlob((b) => {
    c.renderer.setPixelRatio(pr); c.renderer.setSize(ow, oh); c.composer.setPixelRatio(pr); c.composer.setSize(ow, oh); c.camera.aspect = ow / oh; c.camera.updateProjectionMatrix();
    if (c.tc.getHelper) c.tc.getHelper().visible = helperVis; else c.tc.visible = helperVis;
    ok(b);
  }, "image/png"));
}
function dispose() {
  if (!cur) return;
  try { if (cur.media && cur.media.video) cur.media.video.pause(); cur.stop(); cur.ro.disconnect(); cur.tc.detach(); cur.tc.dispose(); cur.controls.dispose(); cur.navOff && cur.navOff(); cur.composer.dispose && cur.composer.dispose(); cur.pmrem.dispose(); cur.renderer.dispose(); cur.renderer.domElement.remove(); } catch {}
  cur = null;
}

window.S3D_VIEW = { _cur: () => cur, setLedFx, ledInfo, projGrab, projMode: () => (cur && cur.projGrab ? cur.projMode : null), projSnap, PROJ_MODELS, ledCount: () => (cur && cur.leds ? cur.leds.length : 0), mount, view, setLed, setLedMedia, setProjector, setLines, setRole, setAutoRotate, setYaw, setShow, presets: Object.keys(PRESETS), capture, dispose,
  toggleSelect, selectMany, selected, updateFixtures, selectPart, setPartMove, setPickParts, getPart: () => partInfo(cur), getCam, setCam, on, setLight, getLight, setLook, getLook, resetLook, deckFinishes: () => Object.entries(DECK_FIN).map(([k, v]) => [k, v.label]), select, updateFixture, addFixture, removeFixture, setAll, setMoveMode, getSpec, seatView, seatCount, fixtures: () => (cur ? cur.fx.map((F) => F.f) : []), ready: true };
window.dispatchEvent(new Event("s3d-ready"));
