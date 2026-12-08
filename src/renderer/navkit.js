// 3D 화면 조작 — 블렌더·시네마4D와 같은 손버릇으로 (무대 3D · STAGE CAD 공통)
//   돌리기: 가운데 버튼 드래그 (블렌더) · Alt + 왼쪽 드래그 (시네마4D)
//   옮기기: Shift + 가운데 드래그 (블렌더) · Alt + 가운데 드래그 (시네마4D) · 오른쪽 드래그
//   확대:   휠 · Ctrl + 가운데 드래그 (블렌더) · Alt + 오른쪽 드래그 (시네마4D)
//   시점:   숫자패드 1 정면 · 3 오른쪽 · 7 위 (Ctrl = 반대쪽) · 5 원근/평행 · . 또는 F 고른 것에 맞추기 · Home 또는 H 전체 보기
//           숫자패드 2·4·6·8 15도씩 돌리기
import * as THREE from "./vendor/three.module.js";

export const NAV_HELP = [
  ["돌리기", "가운데 버튼 드래그 · Alt + 왼쪽 드래그"],
  ["옮기기", "Shift + 가운데 드래그 · Alt + 가운데 드래그 · 오른쪽 드래그"],
  ["확대", "휠 · Ctrl + 가운데 드래그 · Alt + 오른쪽 드래그"],
  ["시점", "숫자패드 1 정면 · 3 오른쪽 · 7 위 (Ctrl 반대쪽) · 5 원근/평행"],
  ["맞추기", "F 또는 숫자패드 . 고른 것 · H 또는 Home 전체"],
];

// controls: OrbitControls, dom: 캔버스, opts: { leftDefault, getCamera, setOrtho(on), frameAll(), frameSel(), active() }
export function installNav(controls, dom, opts = {}) {
  const M = THREE.MOUSE;
  const baseOf = () => ({ LEFT: typeof opts.left === "function" ? opts.left() : null, MIDDLE: M.ROTATE, RIGHT: M.PAN });
  controls.mouseButtons = baseOf();
  controls.zoomToCursor = true;
  // 누르는 순간의 보조키로 그 드래그가 무엇인지 정한다 (OrbitControls가 읽기 전에, 캡처 단계에서)
  const pick = (e) => {
    const mb = baseOf();
    if (e.altKey) { mb.LEFT = M.ROTATE; mb.MIDDLE = M.PAN; mb.RIGHT = M.DOLLY; }
    else if (e.button === 1 && e.ctrlKey) mb.MIDDLE = M.DOLLY;
    else if (e.button === 1 && e.shiftKey) mb.MIDDLE = M.PAN;
    controls.mouseButtons = mb;
    if (e.altKey && e.button === 0) { e.__navOrbit = true; } // 고르기·옮기기 도구가 이 클릭을 무시하도록
  };
  dom.addEventListener("pointerdown", pick, true);
  dom.addEventListener("contextmenu", (e) => e.preventDefault());
  // OrbitControls는 Shift+가운데를 '옮기기'로 바꿔 주지만, Ctrl+가운데도 옮기기로 바꾸므로 위에서 확대로 고정
  const cam = () => (opts.getCamera ? opts.getCamera() : controls.object);
  const Z = new THREE.Vector3(0, 0, 1);
  const view = (dir) => {
    const c = cam(), t = controls.target, dist = c.position.distanceTo(t) || 10;
    c.position.copy(t).add(dir.clone().normalize().multiplyScalar(dist));
    c.lookAt(t); controls.update();
  };
  const turn = (yaw, pitch) => {
    const c = cam(), t = controls.target, off = c.position.clone().sub(t);
    off.applyAxisAngle(Z, yaw);
    if (pitch) {
      const right = new THREE.Vector3().crossVectors(off, Z).normalize(), next = off.clone().applyAxisAngle(right, pitch);
      if (Math.abs(next.clone().normalize().z) < 0.995) off.copy(next);
    }
    c.position.copy(t).add(off); c.lookAt(t); controls.update();
  };
  const key = (e) => {
    if (opts.active && !opts.active()) return;
    const a = document.activeElement; if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
    const k = e.code, inv = e.ctrlKey || e.metaKey ? -1 : 1, D = Math.PI / 12;
    if (/^Numpad\d$|^NumpadDecimal$/.test(k) && opts.keysOn && !opts.keysOn()) return; // 치수를 숫자로 입력하는 중에는 숫자패드를 그대로 둔다
    let done = true;
    if (k === "Numpad1") view(new THREE.Vector3(0, -inv, 0));
    else if (k === "Numpad3") view(new THREE.Vector3(inv, 0, 0));
    else if (k === "Numpad7") view(new THREE.Vector3(0, -0.002, inv));
    else if (k === "Numpad5") { if (opts.setOrtho) opts.setOrtho(); else done = false; }
    else if (k === "Numpad4") turn(-D, 0); else if (k === "Numpad6") turn(D, 0);
    else if (k === "Numpad8") turn(0, -D); else if (k === "Numpad2") turn(0, D);
    else if (k === "NumpadDecimal" || (k === "KeyF" && !e.ctrlKey && !e.metaKey && !e.altKey && opts.useF !== false)) { if (opts.frameSel) opts.frameSel(); else if (opts.frameAll) opts.frameAll(); }
    else if (k === "Home" || (k === "KeyH" && !e.ctrlKey && !e.metaKey && !e.altKey && opts.useH !== false)) { if (opts.frameAll) opts.frameAll(); }
    else done = false;
    if (done) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  window.addEventListener("keydown", key, true);
  const giz = opts.host ? gizmo(opts.host, cam, (d) => view(d)) : null;
  return () => { dom.removeEventListener("pointerdown", pick, true); window.removeEventListener("keydown", key, true); if (giz) giz(); };
}

// 방향 기즈모 (블렌더처럼 오른쪽 위): 지금 보는 방향의 X·Y·Z 축을 보여 주고, 축 동그라미를 누르면 그 방향에서 보기
function gizmo(host, cam, go) {
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const NS = "http://www.w3.org/2000/svg", R = 38, box = document.createElement("div");
  box.className = "navgiz"; box.title = "축을 누르면 그 방향에서 봐요";
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "-50 -50 100 100"); svg.setAttribute("width", "100"); svg.setAttribute("height", "100");
  box.appendChild(svg); host.appendChild(box);
  const AX = [
    { v: new THREE.Vector3(1, 0, 0), c: "#ff5a63", t: "X" }, { v: new THREE.Vector3(0, 1, 0), c: "#7bd55b", t: "Y" }, { v: new THREE.Vector3(0, 0, 1), c: "#5a9cff", t: "Z" },
    { v: new THREE.Vector3(-1, 0, 0), c: "#ff5a63", t: "" }, { v: new THREE.Vector3(0, -1, 0), c: "#7bd55b", t: "" }, { v: new THREE.Vector3(0, 0, -1), c: "#5a9cff", t: "" },
  ];
  const nodes = AX.map((a) => {
    const g = document.createElementNS(NS, "g"); g.style.cursor = "pointer";
    const ln = document.createElementNS(NS, "line"); ln.setAttribute("x1", "0"); ln.setAttribute("y1", "0"); ln.setAttribute("stroke", a.c); ln.setAttribute("stroke-width", a.t ? "2.4" : "0");
    const ci = document.createElementNS(NS, "circle"); ci.setAttribute("r", a.t ? "8" : "6"); ci.setAttribute("fill", a.t ? a.c : "rgba(20,22,40,.85)"); ci.setAttribute("stroke", a.c); ci.setAttribute("stroke-width", "1.6");
    const tx = document.createElementNS(NS, "text"); tx.textContent = a.t; tx.setAttribute("text-anchor", "middle"); tx.setAttribute("dy", "3.5"); tx.setAttribute("font-size", "9.5"); tx.setAttribute("font-weight", "700"); tx.setAttribute("fill", "#10121c");
    g.append(ln, ci, tx); svg.appendChild(g);
    g.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); go(a.v.clone().add(new THREE.Vector3(0, a.v.z ? -0.002 : 0, 0))); });
    return { a, g, ln, ci, tx };
  });
  const q = new THREE.Quaternion();
  let raf = 0, alive = true;
  const tick = () => {
    if (!alive) return;
    const c = cam();
    if (c) {
      q.copy(c.quaternion).invert();
      const pts = nodes.map((n) => { const p = n.a.v.clone().applyQuaternion(q); return { n, x: p.x * R, y: -p.y * R, z: p.z }; });
      pts.sort((A, B) => A.z - B.z).forEach(({ n, x, y }) => { n.ln.setAttribute("x2", x.toFixed(1)); n.ln.setAttribute("y2", y.toFixed(1)); n.ci.setAttribute("cx", x.toFixed(1)); n.ci.setAttribute("cy", y.toFixed(1)); n.tx.setAttribute("x", x.toFixed(1)); n.tx.setAttribute("y", y.toFixed(1)); svg.appendChild(n.g); });
    }
    raf = requestAnimationFrame(tick);
  };
  tick();
  return () => { alive = false; cancelAnimationFrame(raf); box.remove(); };
}
