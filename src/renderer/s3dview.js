// 무대 3D 미리보기 (three.js) — 화면에서 돌려 보고, 흰색 장면을 캡처한다. Z가 위, 단위 미터.
import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";

const dec = (b64, T) => {
  if (!b64) return new T(0);
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new T(u8.buffer);
};
const COLORS = { stage: 0xd8d8d8, wall: 0xbdbdc2, truss: 0x3a3a40, seat: 0x8a8a92 };

let cur = null;

function mount(container, model) {
  dispose();
  const W = container.clientWidth || 900, H = container.clientHeight || 520;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeeeeef);
  const size = Math.max(10, ...(model.size || [20, 20]));
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.05, size * 20);
  camera.up.set(0, 0, 1);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9aa0, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(size * 0.4, -size * 0.6, size * 0.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  const sc = sun.shadow.camera; sc.left = sc.bottom = -size; sc.right = sc.top = size; sc.far = size * 4;
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size * 4, size * 4), new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground);

  const ledMat = new THREE.MeshStandardMaterial({ color: 0x00ff00, emissive: 0x00ff00, emissiveIntensity: 0.9, roughness: 0.6 });
  const ledOff = new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.35, metalness: 0.2 });
  const group = new THREE.Group();
  const box = new THREE.Box3();
  let led = null;
  for (const [role, m] of Object.entries(model.meshes || {})) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(dec(m.v, Float32Array), 3));
    g.setIndex(new THREE.BufferAttribute(dec(m.f, Uint32Array), 1));
    g.computeVertexNormals();
    const mat = role === "led" ? ledMat : new THREE.MeshStandardMaterial({ color: COLORS[role] || 0xcccccc, roughness: 0.85, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = role;
    if (role === "led") led = mesh;
    group.add(mesh);
    g.computeBoundingBox(); box.union(g.boundingBox);
  }
  const lv = dec(model.lines, Float32Array);
  if (lv.length) {
    const pos = new Float32Array((lv.length / 4) * 6);
    for (let i = 0, j = 0; i < lv.length; i += 4, j += 6) { pos[j] = lv[i]; pos[j + 1] = lv[i + 1]; pos[j + 2] = 0.01; pos[j + 3] = lv[i + 2]; pos[j + 4] = lv[i + 3]; pos[j + 5] = 0.01; }
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9a9aa6 }));
    lines.name = "lines"; group.add(lines);
    lg.computeBoundingBox(); box.union(lg.boundingBox);
  }
  scene.add(group);
  if (box.isEmpty()) box.set(new THREE.Vector3(-10, -10, 0), new THREE.Vector3(10, 10, 5));
  const center = box.getCenter(new THREE.Vector3()); center.z = Math.max(1.5, (box.max.z || 3) * 0.35);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(center);
  controls.enableDamping = true;

  const depth = box.max.y - box.min.y;
  const views = {
    front: () => camera.position.set(center.x, box.min.y + depth * 0.08, Math.max(4, size * 0.16)),
    back: () => camera.position.set(center.x, box.max.y + size * 0.9, size * 0.32),
    top: () => camera.position.set(center.x, center.y - 0.01, size * 1.6),
    left: () => camera.position.set(box.min.x - size * 0.9, center.y, size * 0.3),
    right: () => camera.position.set(box.max.x + size * 0.9, center.y, size * 0.3),
  };
  views.front();
  camera.lookAt(center);

  let raf = 0;
  const tick = () => { raf = requestAnimationFrame(tick); controls.update(); renderer.render(scene, camera); };
  tick();
  const ro = new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  });
  ro.observe(container);

  cur = {
    renderer, scene, camera, controls, ro, box, raf: () => raf, led, ledMat, ledOff, ground, group,
    stop: () => cancelAnimationFrame(raf),
  };
  return true;
}

function view(name) {
  if (!cur) return;
  const c = cur, t = c.controls.target;
  const size = c.camera.far / 20;
  const p = {
    front: [t.x, cur.box.min.y + (cur.box.max.y - cur.box.min.y) * 0.08, Math.max(4, size * 0.16)], back: [t.x, t.y + size * 1.2, size * 0.32],
    top: [t.x, t.y - 0.01, size * 1.6], left: [t.x - size * 1.2, t.y, size * 0.3], right: [t.x + size * 1.2, t.y, size * 0.3],
  }[name];
  if (p) { c.camera.position.set(...p); c.camera.lookAt(t); c.controls.update(); }
}
function setLed(green) { if (cur && cur.led) cur.led.material = green ? cur.ledMat : cur.ledOff; }
function setRole(role, on) { if (!cur) return; const o = cur.group.getObjectByName(role); if (o) o.visible = !!on; }
function setLines(on) { if (!cur) return; const l = cur.group.getObjectByName("lines"); if (l) l.visible = !!on; }

// 지금 시점을 1920×1080 PNG로
function capture(w, h) {
  if (!cur) return Promise.resolve(null);
  w = w || 1920; h = h || 1080;
  const { renderer, camera, scene } = cur;
  const el = renderer.domElement, ow = el.clientWidth, oh = el.clientHeight, pr = renderer.getPixelRatio();
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  return new Promise((ok) => el.toBlob((b) => {
    renderer.setPixelRatio(pr); renderer.setSize(ow, oh); camera.aspect = ow / oh; camera.updateProjectionMatrix();
    ok(b);
  }, "image/png"));
}

function dispose() {
  if (!cur) return;
  try { cur.stop(); cur.ro.disconnect(); cur.controls.dispose(); cur.renderer.dispose(); cur.renderer.domElement.remove(); } catch {}
  cur = null;
}

window.S3D_VIEW = { mount, view, setLed, setLines, setRole, capture, dispose, ready: true };
window.dispatchEvent(new Event("s3d-ready"));
