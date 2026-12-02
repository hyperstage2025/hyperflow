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

  const hemi = scene.children[0];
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

  group.rotation.z = ((model.params && model.params.yaw) || 0) * Math.PI / 180;
  cur = {
    renderer, scene, camera, controls, ro, box, hemi, sun, model, size, show: null, raf: () => raf, led, ledMat, ledOff, ground, group,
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
function setLed(green) { if (cur && cur.led) { cur.ledGreen = !!green; if (!cur.ledMedia) cur.led.material = green ? cur.ledMat : cur.ledOff; } }
// LED에 우리 영상·이미지를 얹어 본다. LED 전체를 한 화면으로 보고 가로(x)·높이(z) 기준으로 펼친다
// (와이드 LED면 13680×540 같은 와이드 소스가 그대로 펼쳐진다)
function setLedMedia(url) {
  if (!cur || !cur.led) return false;
  const c = cur;
  if (c.ledMedia) { if (c.ledMedia.video) { c.ledMedia.video.pause(); c.ledMedia.video.src = ""; } if (c.ledMedia.tex) c.ledMedia.tex.dispose(); if (c.ledMedia.mat) c.ledMedia.mat.dispose(); c.ledMedia = null; }
  if (!url) { c.led.material = c.ledGreen === false ? c.ledOff : c.ledMat; return true; }
  const g = c.led.geometry, pos = g.attributes.position;
  if (!g.attributes.uv) {
    g.computeBoundingBox();
    const b = g.boundingBox, wx = b.max.x - b.min.x, wy = b.max.y - b.min.y, h = Math.max(1e-6, b.max.z - b.min.z);
    const useX = wx >= wy, w = Math.max(1e-6, useX ? wx : wy), uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = ((useX ? pos.getX(i) - b.min.x : b.max.y - pos.getY(i))) / w;
      uv[i * 2 + 1] = (pos.getZ(i) - b.min.z) / h;
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
  let tex, video = null;
  if (/\.(mp4|mov|webm)(\?|&|$)/i.test(url) || /%2E(mp4|mov|webm)/i.test(url)) {
    video = document.createElement("video");
    Object.assign(video, { src: url, loop: true, muted: true, playsInline: true, crossOrigin: "anonymous" });
    video.play().catch(() => {});
    tex = new THREE.VideoTexture(video);
  } else tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  c.led.material = mat;
  c.ledMedia = { tex, mat, video, url };
  return true;
}
// ---------- 돌려 보기 ----------
function setAutoRotate(on) { if (cur) { cur.controls.autoRotate = !!on; cur.controls.autoRotateSpeed = 1.4; } }
function setYaw(deg) { if (cur) cur.group.rotation.z = (deg || 0) * Math.PI / 180; }

// ---------- 조명 쇼 ----------
const PRESETS = {
  basic: { colors: [0xffffff, 0x5aa9ff], angle: 11, beam: 0.16, spot: 45, aim: "wash" },
  beam: { colors: [0xff2bd6, 0x22e6ff, 0xffffff], angle: 3.2, beam: 0.42, spot: 40, aim: "fan" },
  warm: { colors: [0xffb35c, 0xffd59a], angle: 20, beam: 0.09, spot: 35, aim: "wash" },
  red: { colors: [0xff1f3d, 0xff7a1a], angle: 6, beam: 0.3, spot: 45, aim: "fan" },
  blue: { colors: [0x2b5bff, 0x8a3dff, 0x22e6ff], angle: 6, beam: 0.3, spot: 45, aim: "fan" },
};
// 빔: 조명기 쪽이 밝고 끝으로 갈수록 사라지며, 가운데가 진하고 가장자리가 부드러운 빛줄기
const beamMat = (color, opacity) => new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
  vertexShader: "varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
  fragmentShader: "uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float along = pow(clamp(vUv.y,0.0,1.0), 1.6); float core = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(uColor, uOpacity * along * core); }",
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});
function setShow(name) {
  if (!cur) return;
  const c = cur;
  if (c.showGroup) { c.group.remove(c.showGroup); c.showGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); c.showGroup = null; }
  c.show = name || null;
  const pr = PRESETS[name];
  if (!pr) {
    c.scene.background = new THREE.Color(0xeeeeef); c.scene.fog = null;
    c.ground.material.color.set(0xf4f4f5); c.hemi.intensity = 1.1; c.sun.intensity = 1.6;
    c.renderer.toneMappingExposure = 1;
    return;
  }
  c.scene.background = new THREE.Color(0x040509);
  c.scene.fog = new THREE.FogExp2(0x06070d, 0.9 / Math.max(20, c.size));
  c.ground.material.color.set(0x16171c); c.hemi.intensity = 0.14; c.sun.intensity = 0.12;
  c.renderer.toneMappingExposure = 1.15;
  const g = new THREE.Group(); g.name = "show";
  const fx = (c.model.fixtures || []);
  const sb = c.model.stageBox || [c.box.min.x, c.box.min.y, c.box.max.x, c.box.max.y];
  const scx = (sb[0] + sb[2]) / 2, scy = (sb[1] + sb[3]) / 2, sw = Math.max(4, sb[2] - sb[0]), sd = Math.max(4, sb[3] - sb[1]);
  const body = new THREE.BoxGeometry(0.32, 0.32, 0.42);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.5, metalness: 0.4 });
  fx.forEach((f, i) => {
    const color = pr.colors[i % pr.colors.length];
    const pos = new THREE.Vector3(f[0], f[1], f[2]);
    let tgt;
    if (pr.aim === "fan") {
      const swing = Math.sin(i * 1.7) * sw * 0.45, depth = Math.cos(i * 1.3) * sd * 0.35;
      tgt = new THREE.Vector3(f[0] * 0.3 + swing, scy + depth - sd * 0.2, 0);
    } else tgt = new THREE.Vector3(scx + (f[0] - scx) * 0.7, scy - sd * 0.1, 0);
    const lamp = new THREE.Mesh(body, bodyMat); lamp.position.copy(pos); lamp.lookAt(tgt); g.add(lamp);
    const len = pos.distanceTo(tgt) + 1.5, rad = Math.tan((pr.angle * Math.PI) / 180) * len;
    const cg = new THREE.ConeGeometry(rad, len, 28, 1, true); cg.translate(0, -len / 2, 0); cg.rotateX(-Math.PI / 2);
    const beam = new THREE.Mesh(cg, beamMat(color, pr.beam));
    beam.position.copy(pos); beam.lookAt(tgt); g.add(beam);
    if (i < 12) {
      const sp = new THREE.SpotLight(color, pr.spot, len * 1.8, ((pr.angle * 1.5) * Math.PI) / 180, 0.7, 1.0);
      sp.position.copy(pos); sp.target.position.copy(tgt); g.add(sp); g.add(sp.target);
    }
  });
  c.group.add(g); c.showGroup = g;
}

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

window.S3D_VIEW = { mount, view, setLed, setLedMedia, setLines, setRole, setAutoRotate, setYaw, setShow, presets: Object.keys(PRESETS), capture, dispose, ready: true };
window.dispatchEvent(new Event("s3d-ready"));
