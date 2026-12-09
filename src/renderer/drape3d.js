// 무대 막(커튼) 3D — 다리막 · 머리막 · 주막 · 중막 · 배경막(호리존트) · 샤막
// 주름진 천을 실제 크기로 만든다. 단위 미터, Z가 위. 선(x1,y1)→(x2,y2)를 따라 z0~z1 높이로 걸린다.
import * as THREE from "./vendor/three.module.js";

export const DRAPE_KO = { leg: "다리막", border: "머리막", main: "주막", mid: "중막", back: "배경막", cyc: "호리존트", scrim: "샤막" };
const COLOR = { leg: "#121215", border: "#121215", main: "#4a0c12", mid: "#121215", back: "#0f0f12", cyc: "#d9dade", scrim: "#cfd2da" };

const matCache = {};
export function drapeMat(kind, color) {
  const key = kind + (color || "");
  if (matCache[key]) return matCache[key];
  const scrim = kind === "scrim", cyc = kind === "cyc";
  const m = new THREE.MeshStandardMaterial({ color: color || COLOR[kind] || COLOR.leg, roughness: cyc ? 0.9 : 1, metalness: 0, side: THREE.DoubleSide, transparent: scrim, opacity: scrim ? 0.28 : 1, depthWrite: !scrim });
  m.name = "drape-" + kind;
  return (matCache[key] = m);
}

// 주름 천 한 장 (가로 w, 세로 h). 중심이 (0,0) 아래 가장자리가 z=0, 앞(-y)을 본다.
function cloth(w, h, depth, pitch) {
  const nx = Math.max(2, Math.min(600, Math.round(w / 0.05))), g = new THREE.PlaneGeometry(w, h, nx, 1);
  g.rotateX(Math.PI / 2); g.translate(0, 0, h / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i); pos.setY(i, Math.sin((x / pitch) * Math.PI * 2) * depth); }
  g.computeVertexNormals();
  return g;
}

// d: { kind, x1, y1, x2, y2, z0, z1, color, open(주막 열림 0~1) }
export function makeDrape(d) {
  const kind = d.kind || "leg", len = Math.max(0.05, Math.hypot(d.x2 - d.x1, d.y2 - d.y1)), z0 = Math.max(0, d.z0 || 0), z1 = Math.max(z0 + 0.1, d.z1 || 8), h = z1 - z0;
  const grp = new THREE.Group(); grp.name = DRAPE_KO[kind] || "막";
  const flat = kind === "cyc" || kind === "scrim", depth = flat ? 0.015 : 0.07, pitch = flat ? 0.6 : 0.26, mat = drapeMat(kind, d.color);
  const panel = (w, cx) => { const m = new THREE.Mesh(cloth(w, h, depth, pitch), mat); m.position.x = cx; m.castShadow = !flat; m.receiveShadow = true; grp.add(m); };
  if (kind === "main") {
    // 주막: 열린 상태 — 양쪽으로 모여 있는 천 + 위 밸런스(가림막)
    const open = d.open == null ? 1 : Math.max(0, Math.min(1, d.open)), side = Math.max(0.4, (len / 2) * (1 - open * 0.82));
    const left = new THREE.Mesh(cloth(side, h, 0.12, 0.18), mat), right = left.clone();
    left.position.x = -len / 2 + side / 2; right.position.x = len / 2 - side / 2; left.castShadow = right.castShadow = true; grp.add(left, right);
  } else panel(len, 0);
  // 위 파이프(바텐)
  if (kind !== "cyc") { const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, len + 0.2, 10), new THREE.MeshStandardMaterial({ color: "#2a2b30", roughness: 0.4, metalness: 0.6 })); pipe.rotation.z = Math.PI / 2; pipe.position.z = h + 0.03; grp.add(pipe); }
  grp.position.set((d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2, z0);
  grp.rotation.z = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
  grp.userData.drape = kind;
  return grp;
}
