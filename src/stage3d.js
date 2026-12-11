// 무대 3D: 무대 도면(DXF · DWG)을 읽어 레이어마다 역할(무대·LED·벽·트러스·객석)을 정하고 3D로 세운다.
//  - DWG는 이 PC의 무료 변환기(ODA File Converter, 없으면 LibreDWG dwg2dxf)로 DXF로 바꿔서 읽는다.
//  - 결과: 앱 화면의 3D 미리보기, OBJ(블렌더용) · DAE(스케치업용) 파일, 블렌더(.blend) 파일(블렌더가 있으면).
//  - AI 렌더: 화면에서 잡은 흰색 3D 장면을 references로 Flow(나노바나나)에 보내 조명이 들어간 무대 이미지로 (승인 후에만).
// 프로젝트 폴더/06_stage3d 에 모두 저장한다. 원본 파일은 고치지 않는다.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const DIR = "06_stage3d";
const ROLES = ["stage", "led", "wall", "truss", "seat", "drape", "line", "ignore"];
const ROLE_KO = { stage: "무대", led: "LED", wall: "벽", truss: "트러스", seat: "객석", drape: "막 (다리막·머리막)", line: "참고선", ignore: "숨김" };
const DEF_PARAMS = { units: "auto", stageH: 1.0, ledBottom: 1.0, ledH: 4.0, ledT: 0.15, wallH: 6.0, wallT: 0.2, trussH: 7.0, trussS: 0.4, seatH: 0.45, fixtureGap: 2.0, drapeTop: 0, borderDrop: 1.8, yaw: 0, realWidth: 0, materials: {} };
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const now = () => new Date().toLocaleString("ko-KR", { hour12: false });
const unique = (dir, base, ext) => { let name = base + ext, n = 1; while (fs.existsSync(path.join(dir, name))) name = base + "_v" + ++n + ext; return name; };

// ======================= DXF 읽기 =======================
function parseDxf(text) {
  const lines = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i], 10), lines[i + 1]]);
  let i = 0;
  const header = {}, blocks = {}, entities = [];
  const readEntity = () => {
    const type = pairs[i][1]; const codes = []; i++;
    while (i < pairs.length && pairs[i][0] !== 0) { codes.push(pairs[i]); i++; }
    return { type, codes };
  };
  while (i < pairs.length) {
    const [c, v] = pairs[i];
    if (c === 0 && v === "SECTION") {
      const name = pairs[i + 1] && pairs[i + 1][1]; i += 2;
      if (name === "HEADER") {
        let key = null;
        while (i < pairs.length && !(pairs[i][0] === 0 && pairs[i][1] === "ENDSEC")) {
          if (pairs[i][0] === 9) key = pairs[i][1]; else if (key && header[key] === undefined) header[key] = pairs[i][1];
          i++;
        }
      } else if (name === "BLOCKS") {
        let cur = null;
        while (i < pairs.length && !(pairs[i][0] === 0 && pairs[i][1] === "ENDSEC")) {
          if (pairs[i][0] === 0 && pairs[i][1] === "BLOCK") {
            const e = readEntity(); const g = (k) => (e.codes.find((x) => x[0] === k) || [])[1];
            cur = { name: g(2), base: [+g(10) || 0, +g(20) || 0, +g(30) || 0], ents: [] }; blocks[cur.name] = cur;
          } else if (pairs[i][0] === 0 && pairs[i][1] === "ENDBLK") { readEntity(); cur = null; }
          else if (pairs[i][0] === 0) { const e = readEntity(); if (cur) cur.ents.push(e); }
          else i++;
        }
      } else if (name === "ENTITIES") {
        while (i < pairs.length && !(pairs[i][0] === 0 && pairs[i][1] === "ENDSEC")) {
          if (pairs[i][0] === 0) entities.push(readEntity()); else i++;
        }
      } else {
        while (i < pairs.length && !(pairs[i][0] === 0 && pairs[i][1] === "ENDSEC")) i++;
      }
    }
    i++;
  }
  return { header, blocks, entities };
}

// POLYLINE + VERTEX … SEQEND 를 하나로 묶는다
function groupPolylines(list) {
  const out = [];
  for (let k = 0; k < list.length; k++) {
    const e = list[k];
    if (e.type === "POLYLINE") {
      const verts = [];
      while (k + 1 < list.length && list[k + 1].type === "VERTEX") verts.push(list[++k]);
      if (k + 1 < list.length && list[k + 1].type === "SEQEND") k++;
      out.push({ type: "POLYLINE", codes: e.codes, verts });
    } else out.push(e);
  }
  return out;
}

const deg = (a) => (a * Math.PI) / 180;
// 변환: [a,b,c,d,tx,ty,s z, tz] — x' = a x + c y + tx, y' = b x + d y + ty
const IDT = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0, sz: 1, tz: 0 };
const apply = (m, p) => [m.a * p[0] + m.c * p[1] + m.tx, m.b * p[0] + m.d * p[1] + m.ty, m.sz * (p[2] || 0) + m.tz];
const mul = (m, n) => ({ a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, tx: m.a * n.tx + m.c * n.ty + m.tx, ty: m.b * n.tx + m.d * n.ty + m.ty, sz: m.sz * n.sz, tz: m.sz * n.tz + m.tz });

// 모든 도형을 레이어별 선(polyline)과 면(face)으로 펼친다 (블록 안까지)
function flatten(dxf, limit) {
  limit = limit || 600000;
  const layers = new Map();
  const skipped = {};
  let segs = 0, stop = false;
  const L = (name) => { let l = layers.get(name); if (!l) { l = { name, polys: [], faces: [] }; layers.set(name, l); } return l; };
  const addPoly = (layer, pts, closed) => { if (stop || pts.length < 2) return; L(layer).polys.push({ pts, closed }); segs += pts.length; if (segs > limit) stop = true; };
  const blockCache = {};
  for (const b of Object.values(dxf.blocks)) blockCache[b.name] = groupPolylines(b.ents);
  const walk = (ents, m, parentLayer, depth) => {
    for (const e of ents) {
      if (stop) return;
      const g = (k) => { const x = e.codes.find((c) => c[0] === k); return x ? x[1] : undefined; };
      const gn = (k, d) => { const v = parseFloat(g(k)); return isNaN(v) ? d : v; };
      let layer = g(8) || "0";
      if (layer === "0" && parentLayer) layer = parentLayer;
      const T = (p) => apply(m, p);
      switch (e.type) {
        case "LINE": addPoly(layer, [T([gn(10, 0), gn(20, 0), gn(30, 0)]), T([gn(11, 0), gn(21, 0), gn(31, 0)])], false); break;
        case "LWPOLYLINE": {
          const pts = []; const z = gn(38, 0); let x = null;
          for (const [c, v] of e.codes) { if (c === 10) x = +v; else if (c === 20 && x !== null) { pts.push(T([x, +v, z])); x = null; } }
          addPoly(layer, pts, (gn(70, 0) & 1) === 1); break;
        }
        case "POLYLINE": {
          const flag = gn(70, 0);
          if (flag & 64) { // 폴리페이스 메시 → 면
            const vs = e.verts.filter((v) => (parseInt((v.codes.find((c) => c[0] === 70) || [0, "0"])[1], 10) & 64) && !(parseInt((v.codes.find((c) => c[0] === 70) || [0, "0"])[1], 10) & 128));
            const pv = vs.map((v) => { const q = (k) => parseFloat((v.codes.find((c) => c[0] === k) || [0, "0"])[1]) || 0; return T([q(10), q(20), q(30)]); });
            for (const v of e.verts) {
              const fl = parseInt((v.codes.find((c) => c[0] === 70) || [0, "0"])[1], 10);
              if ((fl & 128) && !(fl & 64)) {
                const idx = [71, 72, 73, 74].map((k) => Math.abs(parseInt((v.codes.find((c) => c[0] === k) || [0, "0"])[1], 10) || 0)).filter(Boolean);
                const f = idx.map((n) => pv[n - 1]).filter(Boolean);
                if (f.length >= 3) L(layer).faces.push(f);
              }
            }
            break;
          }
          const pts = e.verts.map((v) => { const q = (k) => parseFloat((v.codes.find((c) => c[0] === k) || [0, "0"])[1]) || 0; return T([q(10), q(20), q(30)]); });
          addPoly(layer, pts, (flag & 1) === 1); break;
        }
        case "CIRCLE": {
          const cx = gn(10, 0), cy = gn(20, 0), cz = gn(30, 0), r = gn(40, 0), pts = [];
          for (let k = 0; k < 32; k++) pts.push(T([cx + r * Math.cos((k / 32) * 2 * Math.PI), cy + r * Math.sin((k / 32) * 2 * Math.PI), cz]));
          addPoly(layer, pts, true); break;
        }
        case "ARC": {
          const cx = gn(10, 0), cy = gn(20, 0), cz = gn(30, 0), r = gn(40, 0);
          let a0 = gn(50, 0), a1 = gn(51, 0); if (a1 < a0) a1 += 360;
          const n = Math.max(4, Math.ceil((a1 - a0) / 10)), pts = [];
          for (let k = 0; k <= n; k++) { const a = deg(a0 + ((a1 - a0) * k) / n); pts.push(T([cx + r * Math.cos(a), cy + r * Math.sin(a), cz])); }
          addPoly(layer, pts, false); break;
        }
        case "ELLIPSE": {
          const cx = gn(10, 0), cy = gn(20, 0), mx = gn(11, 1), my = gn(21, 0), ratio = gn(40, 1);
          let t0 = gn(41, 0), t1 = gn(42, 2 * Math.PI); if (t1 < t0) t1 += 2 * Math.PI;
          const ma = Math.hypot(mx, my), rot = Math.atan2(my, mx), n = 32, pts = [];
          for (let k = 0; k <= n; k++) { const t = t0 + ((t1 - t0) * k) / n; const x = ma * Math.cos(t), y = ma * ratio * Math.sin(t); pts.push(T([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot), 0])); }
          addPoly(layer, pts, Math.abs(t1 - t0 - 2 * Math.PI) < 1e-3); break;
        }
        case "SPLINE": {
          const pts = []; let x = null;
          const fit = e.codes.some((c) => c[0] === 11);
          for (const [c, v] of e.codes) { if (c === (fit ? 11 : 10)) x = +v; else if (c === (fit ? 21 : 20) && x !== null) { pts.push(T([x, +v, 0])); x = null; } }
          addPoly(layer, pts, (gn(70, 0) & 1) === 1); break;
        }
        case "3DFACE": case "SOLID": {
          const f = [[10, 20, 30], [11, 21, 31], [12, 22, 32], [13, 23, 33]].map(([a, b, c]) => T([gn(a, 0), gn(b, 0), gn(c, 0)]));
          if (e.type === "SOLID") { const t = f[2]; f[2] = f[3]; f[3] = t; }
          const uniq = f.filter((p, k) => k === 0 || Math.hypot(p[0] - f[k - 1][0], p[1] - f[k - 1][1], p[2] - f[k - 1][2]) > 1e-9);
          if (uniq.length >= 3) L(layer).faces.push(uniq);
          break;
        }
        case "INSERT": {
          const name = g(2); const b = dxf.blocks[name];
          if (!b || depth > 8 || /^\*D/i.test(name)) { skipped.INSERT = (skipped.INSERT || 0) + 1; break; }
          const sx = gn(41, 1), sy = gn(42, 1), sz = gn(43, 1), rot = deg(gn(50, 0));
          const cols = Math.max(1, gn(70, 1)), rows = Math.max(1, gn(71, 1)), cs = gn(44, 0), rs = gn(45, 0);
          for (let r = 0; r < rows; r++) for (let cc = 0; cc < cols; cc++) {
            const ox = cc * cs, oy = r * rs;
            const local = { a: sx * Math.cos(rot), b: sx * Math.sin(rot), c: -sy * Math.sin(rot), d: sy * Math.cos(rot), tx: 0, ty: 0, sz, tz: 0 };
            const base = b.base;
            local.tx = gn(10, 0) + Math.cos(rot) * ox - Math.sin(rot) * oy - (local.a * base[0] + local.c * base[1]);
            local.ty = gn(20, 0) + Math.sin(rot) * ox + Math.cos(rot) * oy - (local.b * base[0] + local.d * base[1]);
            local.tz = gn(30, 0) - sz * base[2];
            walk(blockCache[name], mul(m, local), layer, depth + 1);
          }
          break;
        }
        case "TEXT": case "MTEXT": case "ATTRIB": {
          if (texts.length >= 4000) break;
          let t = e.codes.filter((c) => c[0] === 3 || c[0] === 1).map((c) => c[1]).join("");
          t = cleanText(t);
          if (t) { const p = T([gn(10, 0), gn(20, 0), 0]); texts.push({ layer, text: t, x: p[0], y: p[1], h: gn(40, 0) }); }
          break;
        }
        case "DIMENSION": {
          if (texts.length >= 4000) break;
          const meas = gn(42, NaN); let t = cleanText(g(1) || "");
          if (!t || t === "<>") t = isNaN(meas) ? "" : String(+meas.toFixed(3)); else if (t.includes("<>") && !isNaN(meas)) t = t.replace("<>", String(+meas.toFixed(3)));
          const a = T([gn(13, 0), gn(23, 0), 0]), b = T([gn(14, 0), gn(24, 0), 0]), mid = T([gn(11, 0), gn(21, 0), 0]);
          if (t) texts.push({ layer, text: t, x: mid[0], y: mid[1], dim: true, from: [a[0], a[1]], to: [b[0], b[1]], value: isNaN(meas) ? null : meas });
          break;
        }
        default: skipped[e.type] = (skipped[e.type] || 0) + 1;
      }
    }
  };
  const texts = [];
  walk(groupPolylines(dxf.entities), IDT, null, 0);
  return { layers: [...layers.values()], skipped, truncated: stop, texts };
}

// 캐드 글자: \U+XXXX 한글, MTEXT 서식 코드 지우기
function cleanText(t) {
  return String(t || "")
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\P/g, " ").replace(/\\[A-Za-z][^;\\{}]*;/g, "").replace(/[{}]/g, "").replace(/%%[cC]/g, "Ø").replace(/%%[dD]/g, "°").replace(/%%[pP]/g, "±")
    .replace(/\s+/g, " ").trim();
}
function unitScale(header, w) {
  const u = parseInt(header.$INSUNITS, 10);
  const map = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 };
  if (map[u]) return { scale: map[u], name: { 1: "inch", 2: "feet", 4: "mm", 5: "cm", 6: "m" }[u] };
  return w > 2000 ? { scale: 0.001, name: "mm(추정)" } : { scale: 1, name: "m(추정)" };
}

// 막 종류: 레이어 이름 · 도면 글자에서
const DRAPE_RE = /(다리막|머리막|주막|대막|중막|배경막|호리존|사이클로라마|샤막|사이드막|상부막|막|CURTAIN|DRAPE|\bLEGS?\b|BORDERS?|TEASER|TORMENTOR|SCRIM|GAUZE|CYC|HORIZON|MASKING|BLACKOUT|TRAVEL+ER)/i;
function drapeKind(t) {
  const n = String(t || "").toUpperCase();
  if (/(머리막|상부막|BORDER|TEASER|보더)/.test(n)) return "border";
  if (/(다리막|사이드막|\bLEGS?\b|TORMENTOR|윙막)/.test(n)) return "leg";
  if (/(호리존|사이클로라마|CYC|HORIZON)/.test(n)) return "cyc";
  if (/(샤막|SCRIM|GAUZE|망사)/.test(n)) return "scrim";
  if (/(주막|대막|메인막|MAIN|TRAVEL)/.test(n)) return "main";
  if (/(배경막|BACK|후막)/.test(n)) return "back";
  if (/(중막|MID)/.test(n)) return "mid";
  return "";
}
function guessRole(name) {
  const n = String(name).toUpperCase();
  if (DRAPE_RE.test(String(name)) && !/(막대|천막|LED)/i.test(String(name))) return "drape";
  if (/(LED|SCREEN|스크린|전광|VIDEO|LCD|DISPLAY|영상|화면)/.test(n)) return "led";
  if (/(TRUSS|트러스|RIG|BATTEN|바텐|LIGHT|조명)/.test(n)) return "truss";
  if (/(STAGE|무대|DECK|단상|RISER|라이저|PLATFORM|객석단)/.test(n)) return "stage";
  if (/(SEAT|객석|CHAIR|의자|좌석)/.test(n)) return "seat";
  if (/(WALL|벽|COL|기둥|구조)/.test(n)) return "wall";
  if (/(DIM|치수|TEXT|문자|글자|HATCH|해치|CEN|중심|DEFPOINTS|VIEWPORT|TITLE|도곽|NOTE|주석)/.test(n)) return "ignore";
  return "line";
}

// ======================= 3D 만들기 =======================
// 2D 다각형 삼각분할 (귀 자르기)
function triangulate(pts) {
  const n = pts.length;
  if (n < 3) return [];
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const idx = [...Array(n).keys()];
  if (area < 0) idx.reverse();
  const tris = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
      const a = pts[i0], b = pts[i1], c = pts[i2];
      if (cross(a, b, c) <= 1e-12) continue;
      let ok = true;
      for (const j of idx) { if (j === i0 || j === i1 || j === i2) continue; if (inside(pts[j], a, b, c)) { ok = false; break; } }
      if (!ok) continue;
      tris.push([i0, i1, i2]); idx.splice(k, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

class MeshB {
  constructor() { this.v = []; this.f = []; }
  quad(a, b, c, d) { const o = this.v.length / 3; this.v.push(...a, ...b, ...c, ...d); this.f.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  tri(a, b, c) { const o = this.v.length / 3; this.v.push(...a, ...b, ...c); this.f.push(o, o + 1, o + 2); }
  // 평면 다각형을 z0~z1로 세운다 (좌표는 [x, y] 미터, 위가 +z)
  extrude(pts, z0, z1) {
    if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-6) pts = pts.slice(0, -1);
    if (pts.length < 3) return;
    const tris = triangulate(pts);
    for (const [a, b, c] of tris) {
      this.tri([pts[a][0], pts[a][1], z1], [pts[b][0], pts[b][1], z1], [pts[c][0], pts[c][1], z1]);
      this.tri([pts[c][0], pts[c][1], z0], [pts[b][0], pts[b][1], z0], [pts[a][0], pts[a][1], z0]);
    }
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k], q = pts[(k + 1) % pts.length];
      this.quad([p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]);
    }
  }
  // 선분 하나를 두께 t 상자로
  segBox(p, q, z0, z1, t) {
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
    if (len < 1e-4) return;
    const nx = (-dy / len) * t / 2, ny = (dx / len) * t / 2;
    this.extrude([[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny], [q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]], z0, z1);
  }
  face(pts) { for (let k = 1; k + 1 < pts.length; k++) this.tri(pts[0], pts[k], pts[k + 1]); }
  get tris() { return this.f.length / 3; }
}

function build(flat, opts) {
  const p = Object.assign({}, DEF_PARAMS, opts.params || {});
  const roles = opts.roles || {};
  const crop = opts.crop; // 도면 단위 [x0, y0, x1, y1]
  // 범위·단위
  let bb = crop ? { x0: Math.min(crop[0], crop[2]), y0: Math.min(crop[1], crop[3]), x1: Math.max(crop[0], crop[2]), y1: Math.max(crop[1], crop[3]) } : null;
  if (!bb) {
    bb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const l of flat.layers) if ((roles[l.name] || "line") !== "ignore") for (const pl of l.polys) for (const q of pl.pts) { bb.x0 = Math.min(bb.x0, q[0]); bb.y0 = Math.min(bb.y0, q[1]); bb.x1 = Math.max(bb.x1, q[0]); bb.y1 = Math.max(bb.y1, q[1]); }
  }
  let u = p.units === "auto" ? unitScale(opts.header || {}, bb.x1 - bb.x0) : { scale: { mm: 0.001, cm: 0.01, m: 1, inch: 0.0254 }[p.units] || 0.001, name: p.units };
  // 실제 가로 길이를 알려 주면 그걸로 축척을 맞춘다 (PDF·이미지 도면)
  if (Number(p.realWidth) > 0 && bb.x1 > bb.x0) u = { scale: Number(p.realWidth) / (bb.x1 - bb.x0), name: "가로 " + p.realWidth + "m 기준" };
  const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, s = u.scale;
  const inB = (q) => q[0] >= bb.x0 && q[0] <= bb.x1 && q[1] >= bb.y0 && q[1] <= bb.y1;
  const M = (q) => [(q[0] - cx) * s, (q[1] - cy) * s];
  const meshes = {}; for (const r of ROLES) meshes[r] = new MeshB();
  const lines = []; // 참고선: [x1,y1,x2,y2,...] 미터
  const seats = []; // 객석 자리 [x, y, z] — 객석에서 보기
  const fixtures = []; // 조명기 위치 [x, y, z] — 트러스를 따라 fixtureGap 간격
  const stageBB = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const alongSeg = (a, b, z) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.round(len / Math.max(0.5, p.fixtureGap))); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; fixtures.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z]); } };
  let used = 0;
  const SP = { decks: [], leds: [], truss: [], walls: [], seatPts: [], drapes: [] };
  const drapeCand = []; // { segs, layer, kind, role } — 막 레이어의 선 + 참고선 (글자로 막이라고 적힌 선을 찾는다) // 부품 단위 사양 (새 3D 화면이 이걸로 그린다)
  const ledOf = (a, b, lb, lh) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], w = Math.hypot(dx, dy); if (w < 0.2) return;
    let rot = (Math.atan2(dy, dx) * 180) / Math.PI; const ny = -Math.cos((rot * Math.PI) / 180); if (ny > 0.01) rot += 180;
    SP.leds.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, w: +w.toFixed(3), h: lh, bottom: lb, rot: +(((rot % 360) + 360) % 360).toFixed(2) });
  };
  for (const l of flat.layers) {
    const role = roles[l.name] || guessRole(l.name);
    if (role === "ignore") continue;
    const m = meshes[role];
    for (const pl of l.polys) {
      if (!pl.pts.some(inB)) continue;
      used++;
      const pts = pl.pts.map(M);
      const segs = []; for (let k = 0; k + 1 < pts.length; k++) segs.push([pts[k], pts[k + 1]]); if (pl.closed) segs.push([pts[pts.length - 1], pts[0]]);
      if (role === "line" || role === "drape") drapeCand.push({ segs: pl.closed ? [segs.reduce((m, q) => (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) > Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1]) ? q : m), segs[0])] : segs, layer: l.name, role, kind: role === "drape" ? drapeKind(l.name) : "", z0: pl.z0 != null ? +pl.z0 : null, h: pl.h != null ? +pl.h : null });
      if (role === "line" || role === "drape") { for (const [a, b] of segs) lines.push(a[0], a[1], b[0], b[1]); continue; }
      if (role === "stage") { for (const q of pts) { stageBB.x0 = Math.min(stageBB.x0, q[0]); stageBB.y0 = Math.min(stageBB.y0, q[1]); stageBB.x1 = Math.max(stageBB.x1, q[0]); stageBB.y1 = Math.max(stageBB.y1, q[1]); } }
      const z0o = pl.z0 != null ? +pl.z0 : null, ho = pl.h != null ? +pl.h : null;
      if (role === "stage" && pl.closed) SP.decks.push({ poly: pts.map((q) => [+q[0].toFixed(3), +q[1].toFixed(3)]), h: ho != null ? ho : p.stageH, z0: z0o || 0 });
      else if (role === "led") { const lb = z0o != null ? z0o : p.ledBottom, lh = ho != null ? ho : p.ledH;
        if (pl.closed) { let best = null; for (const [a, b] of segs) { const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!best || L2 > best[2]) best = [a, b, L2]; } if (best) ledOf(best[0], best[1], lb, lh); }
        else for (const [a, b] of segs) ledOf(a, b, lb, lh); }
      else if (role === "truss") for (const [a, b] of segs) { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.3) SP.truss.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], z: p.trussH, size: p.trussS }); }
      else if (role === "wall") for (const [a, b] of segs) { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.2) SP.walls.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], h: p.wallH, t: p.wallT }); }
      if (role === "stage" && pl.closed && ho != null) { m.extrude(pts, z0o || 0, (z0o || 0) + ho); continue; }
      if (role === "stage") { if (pl.closed) m.extrude(pts, 0, p.stageH); else for (const [a, b] of segs) lines.push(a[0], a[1], b[0], b[1]); }
      else if (role === "led") { const lb = z0o != null ? z0o : p.ledBottom, lh = ho != null ? ho : p.ledH; if (pl.closed) m.extrude(pts, lb, lb + lh); else for (const [a, b] of segs) m.segBox(a, b, lb, lb + lh, p.ledT); }
      else if (role === "wall") { if (pl.closed) m.extrude(pts, 0, p.wallH); else for (const [a, b] of segs) m.segBox(a, b, 0, p.wallH, p.wallT); }
      else if (role === "truss") { for (const [a, b] of segs) { m.segBox(a, b, p.trussH, p.trussH + p.trussS, p.trussS); alongSeg(a, b, p.trussH - 0.05); } }
      else if (role === "seat") {
        if (pl.closed) {
          const z = z0o || 0; m.extrude(pts, z, z + p.seatH);
          let sx = 0, sy = 0; for (const q of pts) { sx += q[0]; sy += q[1]; }
          if (seats.length < 60000) seats.push(sx / pts.length, sy / pts.length, z + p.seatH);
        }
      }
    }
    // 3D 면(3DFACE·메시)은 위치 그대로 (도면 높이 단위를 같이 적용)
    for (const f of l.faces) {
      if (!f.some(inB) || role === "line") continue;
      m.face(f.map((q) => { const a = M(q); return [a[0], a[1], (q[2] || 0) * s]; }));
    }
  }
  // 막: 도면 글자(다리막 · 머리막 …) 바로 옆 선 + 막 레이어 선 → 실제 높이의 주름 천
  {
    const segD = (q, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2)); return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy); };
    const lenOf = (c) => c.segs.reduce((a, [p0, p1]) => a + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0);
    const angOf = (c) => { const [p0, p1] = c.segs[0]; return ((Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) % Math.PI) + Math.PI) % Math.PI; };
    for (const t of flat.texts || []) {
      if (t.dim) continue; const k = drapeKind(t.text); if (!k || !DRAPE_RE.test(t.text)) continue;
      if (!inB([t.x, t.y])) continue;
      const q = M([t.x, t.y]), R = Math.max(1.5, (t.h || 0) * s * 6);
      let best = null, bd = Infinity;
      for (const c of drapeCand) { const dd = Math.min(...c.segs.map(([a, b]) => segD(q, a, b))); if (dd < bd && lenOf(c) > 0.4) { bd = dd; best = c; } }
      if (!best || bd > R) continue;
      best.kind = best.kind || k; best.label = t.text;
      // 다리막은 보통 좌우 대칭 여러 장: 같은 레이어 · 같은 방향 · 비슷한 길이를 같은 막으로
      if (k === "leg") { const L0 = lenOf(best), A0 = angOf(best); for (const c of drapeCand) if (!c.kind && c.layer === best.layer && Math.abs(lenOf(c) - L0) < L0 * 0.15 && Math.abs(angOf(c) - A0) < 0.08) c.kind = "leg"; }
    }
    const sw = isFinite(stageBB.x0) ? stageBB.x1 - stageBB.x0 : 0;
    const top = p.drapeTop > 0 ? p.drapeTop : Math.max(6, p.trussH + 0.5, p.ledBottom + p.ledH + 1);
    for (const c of drapeCand) {
      if (c.role !== "drape" && !c.kind) continue;
      for (const [a, b] of c.segs) {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.3) continue;
        const kind = c.kind || (L >= Math.max(6, sw * 0.6) ? "border" : "leg");
        const z1 = c.h != null && c.z0 != null ? c.z0 + c.h : top, z0 = kind === "border" ? Math.max(0, z1 - (c.h != null ? c.h : p.borderDrop)) : (c.z0 || 0);
        if (SP.drapes.length < 120) SP.drapes.push({ kind, name: c.label || "", x1: +a[0].toFixed(3), y1: +a[1].toFixed(3), x2: +b[0].toFixed(3), y2: +b[1].toFixed(3), z0: +z0.toFixed(3), z1: +z1.toFixed(3) });
      }
    }
  }
  // 트러스가 없으면 무대(없으면 전체) 앞·뒤 위쪽에 가상의 조명 라인 두 줄
  if (!fixtures.length) {
    const b = isFinite(stageBB.x0) ? stageBB : { x0: -(bb.x1 - bb.x0) * s / 2, x1: (bb.x1 - bb.x0) * s / 2, y0: -(bb.y1 - bb.y0) * s / 4, y1: (bb.y1 - bb.y0) * s / 4 };
    const z = Math.max(p.trussH, p.ledBottom + p.ledH + 1.5);
    alongSeg([b.x0, b.y0 + (b.y1 - b.y0) * 0.15], [b.x1, b.y0 + (b.y1 - b.y0) * 0.15], z);
    alongSeg([b.x0, b.y0 + (b.y1 - b.y0) * 0.75], [b.x1, b.y0 + (b.y1 - b.y0) * 0.75], z);
  }
  for (let k = 0; k < seats.length && SP.seatPts.length < 20000; k += 3) SP.seatPts.push([+seats[k].toFixed(3), +seats[k + 1].toFixed(3), +(seats[k + 2] - p.seatH).toFixed(3)]);
  const spec = normalizeSpec(Object.assign(SP, { from: "layers", yaw: p.yaw || 0, lines: b64(new Float32Array(lines)),
    fixtures: fixtures.slice(0, 64).map((f, k) => ({ x: f[0], y: f[1], z: f[2], type: k % 2 ? "wash" : "spot" })) }));
  const out = { at: now(), spec, seats: b64(new Float32Array(seats)), seatCount: seats.length / 3, fixtures: fixtures.slice(0, 160), stageBox: isFinite(stageBB.x0) ? [stageBB.x0, stageBB.y0, stageBB.x1, stageBB.y1] : null, units: u.name, scale: s, size: [(bb.x1 - bb.x0) * s, (bb.y1 - bb.y0) * s], crop: [bb.x0, bb.y0, bb.x1, bb.y1], params: p, used, meshes: {}, lines: b64(new Float32Array(lines)) };
  let tris = 0;
  for (const r of ROLES) { const m = meshes[r]; if (!m.f.length) continue; out.meshes[r] = { v: b64(new Float32Array(m.v)), f: b64(new Uint32Array(m.f)), tris: m.tris }; tris += m.tris; }
  out.tris = tris;
  return { model: out, meshes, lines };
}
const b64 = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString("base64");

// ======================= 내보내기 =======================
const COLORS = { stage: [0.82, 0.82, 0.82], led: [0, 1, 0], wall: [0.7, 0.7, 0.72], truss: [0.25, 0.25, 0.28], seat: [0.5, 0.5, 0.55] };
// 3D 프로그램 좌표: 블렌더(OBJ)는 Y가 위가 되게 내보내면 가져올 때 Z-위로 바뀐다 → (x, z, -y)
function writeObj(file, meshes) {
  const name = path.basename(file, ".obj");
  let mtl = "", obj = "# 하이퍼 플로우 무대 3D (미터)\nmtllib " + name + ".mtl\n", base = 1;
  for (const [r, m] of Object.entries(meshes)) {
    if (!m.f.length || r === "line" || r === "ignore") continue;
    const c = COLORS[r];
    mtl += "newmtl " + r + "\nKd " + c.join(" ") + "\n" + (r === "led" ? "Ke 0 1 0\n" : "") + "\n";
    obj += "o " + ROLE_KO[r] + "_" + r + "\nusemtl " + r + "\n";
    const v = [];
    for (let k = 0; k < m.v.length; k += 3) v.push("v " + m.v[k].toFixed(4) + " " + m.v[k + 2].toFixed(4) + " " + (-m.v[k + 1]).toFixed(4));
    obj += v.join("\n") + "\n";
    const f = [];
    for (let k = 0; k < m.f.length; k += 3) f.push("f " + (m.f[k] + base) + " " + (m.f[k + 1] + base) + " " + (m.f[k + 2] + base));
    obj += f.join("\n") + "\n";
    base += m.v.length / 3;
  }
  fs.writeFileSync(file, obj, "utf8");
  fs.writeFileSync(file.replace(/\.obj$/, ".mtl"), mtl, "utf8");
}
// 스케치업이 바로 가져오는 COLLADA(.dae), Z 위 · 미터
function writeDae(file, meshes) {
  const geos = [], mats = [], effs = [], nodes = [];
  for (const [r, m] of Object.entries(meshes)) {
    if (!m.f.length || r === "line" || r === "ignore") continue;
    const c = COLORS[r].join(" ") + " 1";
    effs.push('<effect id="' + r + '-fx"><profile_COMMON><technique sid="t"><lambert><diffuse><color>' + c + "</color></diffuse></lambert></technique></profile_COMMON></effect>");
    mats.push('<material id="' + r + '-mat" name="' + r + '"><instance_effect url="#' + r + '-fx"/></material>');
    geos.push('<geometry id="' + r + '-geo" name="' + r + '"><mesh><source id="' + r + '-pos"><float_array id="' + r + '-arr" count="' + m.v.length + '">' + m.v.map((x) => +x.toFixed(4)).join(" ") +
      '</float_array><technique_common><accessor source="#' + r + '-arr" count="' + m.v.length / 3 + '" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>' +
      '<vertices id="' + r + '-vtx"><input semantic="POSITION" source="#' + r + '-pos"/></vertices><triangles material="' + r + '" count="' + m.f.length / 3 + '"><input semantic="VERTEX" source="#' + r + '-vtx" offset="0"/><p>' + m.f.join(" ") + "</p></triangles></mesh></geometry>");
    nodes.push('<node id="' + r + '" name="' + ROLE_KO[r] + '"><instance_geometry url="#' + r + '-geo"><bind_material><technique_common><instance_material symbol="' + r + '" target="#' + r + '-mat"/></technique_common></bind_material></instance_geometry></node>');
  }
  const xml = '<?xml version="1.0" encoding="utf-8"?>\n<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><contributor><authoring_tool>HyperFlow</authoring_tool></contributor><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset>' +
    "<library_effects>" + effs.join("") + "</library_effects><library_materials>" + mats.join("") + "</library_materials><library_geometries>" + geos.join("") + "</library_geometries>" +
    '<library_visual_scenes><visual_scene id="scene">' + nodes.join("") + '</visual_scene></library_visual_scenes><scene><instance_visual_scene url="#scene"/></scene></COLLADA>';
  fs.writeFileSync(file, xml, "utf8");
}

// ======================= DWG → DXF =======================
function findOda() {
  const c = [];
  if (process.platform === "win32") {
    for (const base of [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"]]) {
      const d = base && path.join(base, "ODA");
      try { for (const s of fs.readdirSync(d)) if (/ODAFileConverter/i.test(s)) c.push(path.join(d, s, "ODAFileConverter.exe")); } catch {}
    }
  } else if (process.platform === "darwin") c.push("/Applications/ODAFileConverter.app/Contents/MacOS/ODAFileConverter");
  else c.push("/usr/bin/ODAFileConverter");
  return c.find((f) => fs.existsSync(f)) || null;
}
function findOnPath(name) {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [name], { encoding: "utf8" });
  const first = String(r.stdout || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean);
  return first && fs.existsSync(first) ? first : null;
}
// 앱에 같이 들어 있는 DWG 변환기 (LibreDWG dwg2dxf, GPL — 출처·라이선스는 resources/bin 안)
function bundledDwg2Dxf() {
  const sub = process.platform === "win32" ? ["win", "dwg2dxf.exe"] : process.platform === "darwin" ? ["mac", "dwg2dxf"] : ["linux", "dwg2dxf"];
  const roots = [process.env.HS_RESOURCES, process.resourcesPath && path.join(process.resourcesPath, "resources"), path.join(__dirname, "..", "resources")].filter(Boolean);
  for (const r of roots) { const f = path.join(r, "bin", sub[0], sub[1]); if (fs.existsSync(f)) return f; }
  const dl = dwgLocalDir(); if (process.platform === "win32" && fs.existsSync(path.join(dl, "dwg2dxf.exe"))) return path.join(dl, "dwg2dxf.exe");
  return null;
}
// 윈도우: 설치 용량을 줄이려고 DWG 변환기(LibreDWG, 약 37MB)는 처음 DWG를 넣을 때 한 번만 내려받는다
function dwgLocalDir() { try { return require("./platform").appDataDir("bin", "libredwg"); } catch { return path.join(os.homedir(), ".hyperflow", "libredwg"); } }
let dwgGetting = null;
async function ensureWinDwg(progress) {
  if (process.platform !== "win32" || bundledDwg2Dxf() || findOda()) return;
  if (dwgGetting) return dwgGetting;
  dwgGetting = (async () => {
    progress && progress("DWG 변환기를 처음 한 번 내려받는 중입니다… (약 15MB)");
    const V = "0.15", url = "https://github.com/LibreDWG/libredwg/releases/download/" + V + "/libredwg-" + V + "-win64.zip";
    const r = await fetch(url).catch(() => null);
    if (!r || !r.ok) throw new Error("DWG 변환기를 내려받지 못했어요. 인터넷 연결을 확인하거나, 캐드에서 DXF로 저장해 넣어 주세요.");
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "hs-lr-")), zip = path.join(work, "lr.zip");
    fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
    const x = spawnSync("tar", ["-xf", zip, "-C", work], { windowsHide: true });
    if (x.status !== 0) spawnSync("powershell", ["-NoProfile", "-Command", "Expand-Archive -Force -LiteralPath '" + zip + "' -DestinationPath '" + work + "'"], { windowsHide: true });
    const find = (d) => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) { const g = find(f); if (g) return g; } else if (n.toLowerCase() === "dwg2dxf.exe") return f; } return null; };
    const exe = find(work); if (!exe) throw new Error("내려받은 DWG 변환기에서 dwg2dxf.exe를 찾지 못했어요.");
    const dst = dwgLocalDir(); fs.mkdirSync(dst, { recursive: true });
    for (const n of fs.readdirSync(path.dirname(exe))) { const f = path.join(path.dirname(exe), n); if (/\.(exe|dll)$/i.test(n)) fs.copyFileSync(f, path.join(dst, n)); }
    try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
  })().finally(() => { dwgGetting = null; });
  return dwgGetting;
}
function dwgToDxf(dwg, outDir) {
  return new Promise((ok, bad) => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "hs-dwg-"));
    const inDir = path.join(work, "in"), oDir = path.join(work, "out");
    fs.mkdirSync(inDir); fs.mkdirSync(oDir);
    fs.copyFileSync(dwg, path.join(inDir, "drawing.dwg"));
    // 앱에 든 변환기 → (없으면) PC에 설치된 ODA → PATH의 dwg2dxf
    const lib0 = bundledDwg2Dxf();
    const oda = !lib0 && findOda(), lib = lib0 || (!oda && (findOnPath("dwg2dxf") || null));
    if (!oda && !lib) return bad(Object.assign(new Error("DWG 변환기를 찾지 못했습니다. 캐드에서 DXF로 저장해 넣어 주세요."), { code: "NO_ODA" }));
    const child = oda ? spawn(oda, [inDir, oDir, "ACAD2018", "DXF", "0", "1", "*.DWG"], { windowsHide: true })
      : spawn(lib, ["-y", "-o", path.join(oDir, "drawing.dxf"), path.join(inDir, "drawing.dwg")], { windowsHide: true });
    let err = "";
    child.stderr && child.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => { try { child.kill(); } catch {} }, 300000);
    child.on("error", (e) => { clearTimeout(t); bad(new Error("DWG 변환 실행 실패: " + e.message)); });
    child.on("close", () => {
      clearTimeout(t);
      const f = fs.readdirSync(oDir).find((x) => /\.dxf$/i.test(x));
      if (!f) {
        return bad(new Error("DWG를 DXF로 바꾸지 못했습니다." + (err ? " (" + err.split(/\r?\n/).filter(Boolean).slice(-2).join(" / ").slice(0, 200) + ")" : "") + " 캐드에서 DXF로 저장해 넣어 주세요."));
      }
      const dest = path.join(outDir, "변환_" + Date.now().toString(36) + ".dxf");
      fs.copyFileSync(path.join(oDir, f), dest);
      try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
      ok(dest);
    });
  });
}

// DXF 글자 인코딩: 2007 이상은 UTF-8, 그 전 한글 도면은 CP949
function readDxfText(file) {
  const buf = fs.readFileSync(file);
  if (buf.slice(0, 22).toString("latin1").startsWith("AutoCAD Binary DXF")) throw new Error("바이너리 DXF는 아직 읽지 못합니다. 캐드에서 'DXF(ASCII)'로 다시 저장해 주세요.");
  const utf = buf.toString("utf8");
  if (!utf.includes("�")) return utf;
  try { return new TextDecoder("euc-kr").decode(buf); } catch { return utf; }
}




// ======================= 무대 사양 (부품 단위) =======================
// 좌표: 미터, Z 위. 무대 앞 가운데 근처가 원점, x 오른쪽(객석에서 볼 때), y 무대 안쪽, 객석은 -y.
const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : d; };
// 기본 조명: 무대 위 상부 바텐(배튼)에 매단다. 트러스가 있으면 트러스에도. 바닥(하단) 조명은 몇 대만 보조로.
function deckBounds(sp) {
  let x0 = -6, x1 = 6, y0 = 0, y1 = 6, z = 1;
  const ds = sp.decks || [];
  if (ds.length) { const xs = ds.flatMap((d) => (d.poly || []).map((q) => q[0])), ys = ds.flatMap((d) => (d.poly || []).map((q) => q[1])); if (xs.length) { x0 = Math.min(...xs); x1 = Math.max(...xs); y0 = Math.min(...ys); y1 = Math.max(...ys); } z = Math.max(...ds.map((d) => num(d.z0, 0) + num(d.h, 1))); }
  return { x0, x1, y0, y1, z };
}
function autoBattens(sp) {
  const b = deckBounds(sp), ledTop = Math.max(0, ...(sp.leds || []).map((l) => num(l.bottom, 1) + num(l.h, 4)));
  const z = Math.max(7.5, ledTop + 1.5, b.z + 6), depth = b.y1 - b.y0, n = depth > 9 ? 4 : depth > 5 ? 3 : 2, out = [];
  for (let k = 0; k < n; k++) { const y = b.y0 + 0.8 + ((depth - 1.6) * k) / Math.max(1, n - 1); out.push({ x1: b.x0 - 1, y1: +y.toFixed(2), x2: b.x1 + 1, y2: +y.toFixed(2), z: +z.toFixed(2), auto: true }); }
  return out;
}
function autoRig(sp) {
  const out = [];
  const add = (x, y, z, type, tilt, extra) => out.push(Object.assign({ x, y, z, type, pan: 0, tilt: tilt == null ? 35 : tilt, color: "#ffffff", int: 1, on: true, zoom: type === "beam" ? 4 : type === "wash" ? 28 : 16 }, extra || {}));
  // 1) 상부 바텐 — 앞쪽 바텐은 무대 앞을 비추는 스폿·워시, 뒤쪽 바텐은 빔·워시
  const bt = sp.battens || [];
  bt.forEach((t, bi) => {
    const len = Math.hypot(t.x2 - t.x1, t.y2 - t.y1), n = Math.max(2, Math.min(12, Math.round(len / 1.8)));
    const front = bi === 0, back = bi === bt.length - 1 && bt.length > 1;
    for (let k = 0; k < n; k++) { const u = (k + 0.5) / n; add(t.x1 + (t.x2 - t.x1) * u, t.y1 + (t.y2 - t.y1) * u, t.z - 0.45, front ? (k % 2 ? "wash" : "profile") : back ? (k % 2 ? "beam" : "wash") : ["spot", "wash"][k % 2], front ? 40 : back ? 15 : 25); }
  });
  // 2) 트러스가 있으면 트러스에도
  for (const t of sp.truss || []) {
    if (out.length > 60) break;
    const len = Math.hypot(t.x2 - t.x1, t.y2 - t.y1), n = Math.max(1, Math.min(10, Math.round(len / 2.4)));
    for (let k = 0; k < n; k++) { const u = (k + 0.5) / n; add(t.x1 + (t.x2 - t.x1) * u, t.y1 + (t.y2 - t.y1) * u, t.z - 0.45, ["spot", "wash", "beam"][k % 3], 30); }
  }
  // 3) 하단(바닥) 조명 — 보조로 무대 뒤쪽 바닥에 몇 대만
  const b = deckBounds(sp), nf = 4;
  for (let k = 0; k < nf; k++) add(b.x0 + ((b.x1 - b.x0) * (k + 0.5)) / nf, b.y1 - 0.6, b.z + 0.2, "beam", -60, { int: 0.6, floor: true });
  return out.slice(0, 72).map((f, i) => Object.assign({ id: "f" + (i + 1) }, f));
}
function normalizeSpec(sp) {
  sp = sp || {};
  const o = { v: 2, from: sp.from || "ai", yaw: num(sp.yaw, 0), notes: String(sp.notes || ""), read: Array.isArray(sp.read) ? sp.read.slice(0, 80) : [], assumed: Array.isArray(sp.assumed) ? sp.assumed.slice(0, 40).map(String) : [], lines: sp.lines || "" };
  const rectPoly = (x, y, w, d, rot) => { const c = Math.cos(deg(rot || 0)), s2 = Math.sin(deg(rot || 0)), hw = w / 2, hd = d / 2; return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [+(x + a * c - b * s2).toFixed(3), +(y + a * s2 + b * c).toFixed(3)]); };
  o.decks = (sp.decks || []).slice(0, 60).map((d, i) => ({ name: String(d.name || "무대 " + (i + 1)), poly: Array.isArray(d.poly) && d.poly.length >= 3 ? d.poly.map((q) => [num(q[0], 0), num(q[1], 0)]) : rectPoly(num(d.x, 0), num(d.y, 0), Math.max(0.2, num(d.w, 8)), Math.max(0.2, num(d.d, 6)), num(d.rot, 0)), h: Math.max(0, num(d.h, 1)), z0: num(d.z0, 0) }));
  o.leds = (sp.leds || []).slice(0, 40).map((l, i) => ({ name: String(l.name || "LED " + (i + 1)), x: num(l.x, 0), y: num(l.y, 0), w: Math.max(0.2, num(l.w, 10)), h: Math.max(0.2, num(l.h, 4)), bottom: num(l.bottom, 1), rot: num(l.rot, 0), curve: Math.max(-180, Math.min(180, num(l.curve, 0))), cab: Array.isArray(l.cab) ? [Math.max(0.25, num(l.cab[0], 0.5)), Math.max(0.25, num(l.cab[1], 0.5))] : [0.5, 0.5] }));
  o.truss = (sp.truss || []).slice(0, 80).map((t) => ({ x1: num(t.x1, -6), y1: num(t.y1, 2), x2: num(t.x2, 6), y2: num(t.y2, 2), z: Math.max(0.5, num(t.z, 7)), size: Math.max(0.2, Math.min(1, num(t.size, 0.4))) })).filter((t) => Math.hypot(t.x2 - t.x1, t.y2 - t.y1) > 0.2);
  o.towers = (sp.towers || []).slice(0, 40).map((t) => ({ x: num(t.x, 0), y: num(t.y, 0), h: Math.max(0.5, num(t.h, 7)), size: Math.max(0.2, Math.min(1, num(t.size, 0.4))) }));
  o.walls = (sp.walls || []).slice(0, 400).map((w) => ({ x1: num(w.x1, 0), y1: num(w.y1, 0), x2: num(w.x2, 0), y2: num(w.y2, 0), h: Math.max(0.2, num(w.h, 8)), t: Math.max(0.05, num(w.t, 0.25)) })).filter((w) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1) > 0.1);
  o.seats = (sp.seats || []).slice(0, 60).map((b, i) => ({ name: String(b.name || "객석 " + (i + 1)), x: num(b.x, 0), y: num(b.y, -10), w: Math.max(0.5, num(b.w, 10)), d: Math.max(0.5, num(b.d, 8)), rot: num(b.rot, 0), rows: Math.max(1, Math.min(80, Math.round(num(b.rows, 0)) || Math.round(Math.max(0.5, num(b.d, 8)) / 0.9))), cols: Math.max(1, Math.min(120, Math.round(num(b.cols, 0)) || Math.round(Math.max(0.5, num(b.w, 10)) / 0.55))), rake: Math.max(0, Math.min(0.6, num(b.rake, 0))), z0: num(b.z0, 0) }));
  o.seatPts = Array.isArray(sp.seatPts) ? sp.seatPts.slice(0, 20000) : [];
  const DK = ["leg", "border", "main", "mid", "back", "cyc", "scrim"];
  o.drapes = (sp.drapes || []).slice(0, 120).map((d, i) => { const kind = DK.includes(d.kind) ? d.kind : "leg", z1 = Math.max(0.5, num(d.z1, num(d.top, 8))), z0 = Math.max(0, Math.min(z1 - 0.1, num(d.z0, kind === "border" ? z1 - 1.8 : 0))); return { kind, name: String(d.name || ""), x1: num(d.x1, -1), y1: num(d.y1, 0), x2: num(d.x2, 1), y2: num(d.y2, 0), z0, z1, color: /^#[0-9a-f]{6}$/i.test(d.color || "") ? d.color : "", open: d.open == null ? 1 : Math.max(0, Math.min(1, num(d.open, 1))) }; }).filter((d) => Math.hypot(d.x2 - d.x1, d.y2 - d.y1) > 0.2);
  const fx = (sp.fixtures || []).slice(0, 96).map((f, i) => ({ id: String(f.id || "f" + (i + 1)), type: ["spot", "wash", "beam", "profile", "blinder"].includes(f.type) ? f.type : "spot", x: num(f.x, 0), y: num(f.y, 0), z: num(f.z, 6), pan: num(f.pan, 0), tilt: num(f.tilt, 35), color: /^#[0-9a-f]{6}$/i.test(f.color || "") ? f.color : "#ffffff", int: Math.max(0, Math.min(2, num(f.int, 1))), on: f.on !== false, zoom: Math.max(2, Math.min(60, num(f.zoom, f.type === "beam" ? 4 : f.type === "wash" ? 28 : 16))) }));
  o.battens = (sp.battens || []).slice(0, 30).map((t) => ({ x1: num(t.x1, -7), y1: num(t.y1, 2), x2: num(t.x2, 7), y2: num(t.y2, 2), z: Math.max(2, num(t.z, 8)), auto: !!t.auto })).filter((t) => Math.hypot(t.x2 - t.x1, t.y2 - t.y1) > 0.5);
  const hadBattens = o.battens.length > 0;
  if (!o.battens.length && (o.decks.length || o.leds.length)) o.battens = autoBattens(o);
  // 사용자가 조명을 직접 고치지 않았고 예전 방식(바닥 위주)이면 상부 바텐 기준으로 다시 단다
  o.fixtures = fx.length && (sp.userRig || hadBattens) ? fx : autoRig(o);
  o.light = Object.assign({ master: 1, work: 0.35, haze: 0.5, house: 0.15 }, sp.light || {});
  if (sp.lightScene !== undefined) o.lightScene = sp.lightScene;
  // 재질 (3D 화면에서 고른 무대 바닥·트러스·색 등)
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || "") ? v : d), L = sp.look || {};
  o.look = { deck: ["gloss", "mirror", "matte", "white", "wood", "concrete"].includes(L.deck) ? L.deck : "gloss", deckColor: hex(L.deckColor, ""), reflect: L.reflect == null ? null : Math.max(0, Math.min(1, num(L.reflect, 0.5))),
    skirt: hex(L.skirt, "#0b0b0c"), truss: ["silver", "black", "white"].includes(L.truss) ? L.truss : "silver", ledGlow: Math.max(0.2, Math.min(2, num(L.ledGlow, 1))),
    seat: hex(L.seat, "#5c0c14"), wall: hex(L.wall, "#1d1e22"), hall: hex(L.hall, "#2b2c30") };
  return o;
}
const SPEC_RULES = [
  "너는 공연 무대 도면을 읽는 무대 디자이너다. 첨부한 도면들(평면도·입면도·단면도·상세도·사진이 섞여 있을 수 있음)과 도면에서 뽑은 글자·치수 목록을 함께 보고, 무대를 3D로 세울 수 있는 '무대 사양'을 숫자로 만든다.",
  "가장 중요: 도면에 적힌 치수 숫자를 그대로 쓴다. 치수는 보통 mm다(12000 = 12m). 평면도에서 가로·깊이, 입면도·단면도에서 높이(무대 높이, LED 아래·위 높이, 트러스 높이 EL·FL·GL 표기)를 읽는다. 여러 도면의 숫자가 서로 맞는지 확인한다.",
  "답은 JSON 하나만. 설명·코드 블록 표시 없이.",
  "좌표는 미터. 원점은 메인 무대 앞 가장자리 가운데. x는 객석에서 볼 때 오른쪽 +, y는 무대 안쪽(뒤) +, 객석은 y가 -. 높이는 객석 바닥(GL)=0 기준.",
  "형식:",
  "{\"decks\":[{\"name\":\"메인 무대\",\"x\":중심x,\"y\":중심y,\"w\":가로,\"d\":깊이,\"h\":높이,\"rot\":회전도}] (사각형이 아니면 x,y,w,d 대신 \"poly\":[[x,y],...]; 단차가 있으면 z0=바닥 높이),",
  " \"leds\":[{\"name\":\"메인 LED\",\"x\":아래 가운데 x,\"y\":y,\"w\":가로,\"h\":높이,\"bottom\":바닥에서 LED 아래까지 높이,\"rot\":0(객석을 봄),\"curve\":곡면이면 전체 휜 각도(도) 아니면 0,\"cab\":[캐비닛 가로,세로](모르면 [0.5,0.5])}],",
  " \"truss\":[{\"x1\":,\"y1\":,\"x2\":,\"y2\":,\"z\":트러스 아래 높이,\"size\":단면 크기(보통 0.3~0.52)}], \"towers\":[{\"x\":,\"y\":,\"h\":,\"size\":}],",
  " \"fixtures\":[{\"type\":\"spot|wash|beam|profile|blinder\",\"x\":,\"y\":,\"z\":,\"pan\":좌우 방향(0=객석 쪽, 오른쪽 +),\"tilt\":수평에서 아래로 기운 각도(바로 아래 90, 위로 쏘면 음수),\"color\":\"#ffffff\"}] (도면에 조명 배치가 있을 때만, 없으면 빈 배열),",
  " \"seats\":[{\"name\":\"1층 A블록\",\"x\":중심x,\"y\":중심y,\"w\":가로,\"d\":깊이,\"rot\":회전도(무대를 보게),\"rows\":줄 수,\"cols\":한 줄 좌석 수,\"rake\":뒤로 갈수록 한 줄당 높아지는 높이(평지면 0),\"z0\":시작 높이}],",
  " \"walls\":[{\"x1\":,\"y1\":,\"x2\":,\"y2\":,\"h\":}],",
  " \"drapes\":[{\"kind\":\"leg(다리막·사이드막)|border(머리막·보더)|main(주막·대막)|mid(중막)|back(배경막)|cyc(호리존트)|scrim(샤막)\",\"name\":\"도면에 적힌 이름\",\"x1\":,\"y1\":,\"x2\":,\"y2\":(평면에서 막이 걸린 선),\"z0\":막 아래 높이(머리막은 아래 끝 높이, 다리막·배경막은 0),\"z1\":막 위 높이}] (도면에 다리막·머리막·주막·배경막 등이 있으면 빠짐없이 — 좌우 다리막은 한 장씩 따로),",
  " \"read\":[{\"what\":\"무대 가로\",\"value\":\"12,000mm\",\"from\":\"평면도 치수\"}] (도면에서 실제로 읽은 숫자 — 모두 적는다),",
  " \"assumed\":[\"도면에 없어서 추정한 것\"], \"notes\":\"한 줄 요약(한국어)\"}",
  "규칙: 도면에 없는 것은 만들지 않는다(객석이 안 그려져 있으면 seats는 빈 배열). 크기를 추정했으면 assumed에 꼭 적는다. 글자·치수선·도곽·해치는 무시한다.",
].join("\n");

// ======================= PDF·이미지 도면 → DXF =======================
// 모든 입력을 같은 DXF로 바꿔 두면 레이어 역할·높이·3D 세우기를 그대로 쓴다. 좌표는 mm.
function writePlanDxf(file, layers) {
  const out = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  for (const [name, polys] of Object.entries(layers)) {
    const ln = String(name).replace(/[<>\/\\":;?*|=,]/g, "_").slice(0, 60) || "0";
    for (const pl of polys) {
      if (!pl.pts || pl.pts.length < 2) continue;
      out.push("0", "LWPOLYLINE", "8", ln, "90", String(pl.pts.length), "70", pl.closed ? "1" : "0");
      for (const q of pl.pts) out.push("10", q[0].toFixed(2), "20", q[1].toFixed(2));
    }
  }
  out.push("0", "ENDSEC", "0", "EOF");
  fs.writeFileSync(file, out.join("\r\n"), "utf8");
}
// 중심 (x,y), 크기 w×d, 회전 rot(도) 사각형 — m 단위 → mm
function rectMm(x, y, w, d, rot) {
  const c = Math.cos(deg(rot || 0)), s = Math.sin(deg(rot || 0)), hw = w / 2, hd = d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [(x + a * c - b * s) * 1000, (y + a * s + b * c) * 1000]);
}
const PLAN_LAYER = { stage: "STAGE 무대", led: "LED 스크린", truss: "TRUSS 트러스", seat: "SEAT 객석", wall: "WALL 벽", line: "참고선" };
// AI가 읽은 평면 → 레이어별 다각형. 객석 덩어리는 의자 하나하나로 나눠 객석 시점을 고를 수 있게 한다
function planToLayers(plan) {
  const L = {}; let seatN = 0;
  const add = (role, pts, closed) => { const k = PLAN_LAYER[role] || PLAN_LAYER.line; (L[k] = L[k] || []).push({ pts, closed: closed !== false }); };
  for (const it of plan.items || []) {
    const t = PLAN_LAYER[it.type] ? it.type : "line";
    const x = +it.x || 0, y = +it.y || 0, w = Math.max(0.05, +it.w || 0.3), d = Math.max(0.05, +it.d || 0.3), rot = +it.rot || 0;
    const loop = (pts) => pts.concat([pts[0]]); // 큰 벽은 속이 꽉 찬 덩어리가 아니라 둘레 벽으로
    if (Array.isArray(it.poly) && it.poly.length >= 3) {
      const pts = it.poly.map((q) => [(+q[0] || 0) * 1000, (+q[1] || 0) * 1000]);
      if (t === "wall") add(t, loop(pts), false); else add(t, pts, true);
      continue;
    }
    if (t === "wall" && w * d > 4) { add(t, loop(rectMm(x, y, w, d, rot)), false); continue; }
    if (t === "seat" && w * d > 1.2 && seatN < 6000) {
      add("line", rectMm(x, y, w, d, rot), true); // 객석 구역 테두리
      const pw = +it.seatW || 0.55, pd = +it.rowGap || 0.9, cols = Math.max(1, Math.floor(w / pw)), rows = Math.max(1, Math.floor(d / pd));
      const c = Math.cos(deg(rot)), s = Math.sin(deg(rot));
      for (let r = 0; r < rows && seatN < 6000; r++) for (let k = 0; k < cols && seatN < 6000; k++) {
        const lx = -w / 2 + pw * (k + 0.5), ly = -d / 2 + pd * (r + 0.5);
        add("seat", rectMm(x + lx * c - ly * s, y + lx * s + ly * c, pw * 0.82, pd * 0.5, rot), true); seatN++;
      }
      continue;
    }
    add(t, rectMm(x, y, w, d, rot), t !== "line" || !it.open);
  }
  return L;
}
const PLAN_RULES = [
  "너는 공연장·무대 도면을 읽는 무대 디자이너다. 첨부한 도면 이미지(평면도, 손그림일 수도 있음)를 보고 무대 배치를 숫자로 옮긴다.",
  "답은 JSON 하나만. 설명이나 코드 블록 표시 없이.",
  "좌표는 미터. 무대 앞 가운데가 (0,0). x는 오른쪽(객석에서 볼 때)이 +, y는 무대 안쪽(뒤)이 +, 객석은 y가 -.",
  "형식: {\"width\":전체 가로(m),\"depth\":전체 세로(m),\"items\":[{\"type\":\"stage|led|truss|seat|wall|line\",\"label\":\"이름\",\"x\":중심x,\"y\":중심y,\"w\":가로,\"d\":세로,\"rot\":회전(도)}],\"notes\":\"읽으면서 추정한 것(한국어)\"}",
  "stage=무대·단상·런웨이, led=LED·스크린(얇게, d 0.2~0.4), truss=트러스·조명 바(얇게, d 0.4), seat=객석 구역(의자 하나가 아니라 구역 덩어리로), wall=벽·기둥, line=그 밖의 참고선.",
  "모양이 사각형이 아니면 x,y,w,d 대신 \"poly\":[[x,y],...] 로 꼭짓점을 준다. 치수 글자가 있으면 그 치수를 따르고, 없으면 일반적인 공연장 크기로 추정해 notes에 적는다.",
  "글자·치수선·도곽은 넣지 않는다.",
].join("\n");

module.exports = function register({ handle, workspace, progress, invoke }) {
  const projDir = (id) => workspace().projDir(id);
  const sDir = (id, sub) => { const d = path.join(projDir(id), DIR, sub || ""); fs.mkdirSync(d, { recursive: true }); return d; };
  const stateFile = (id) => path.join(sDir(id), "stage3d.json");
  const fileUrl = (p) => "/file?p=" + encodeURIComponent(p) + "&t=" + Math.floor(fs.statSync(p).mtimeMs);
  const cache = new Map(); // dxf 경로 → {flat, header}

  function readState(id) { return readJson(stateFile(id), { source: "", dxf: "", roles: {}, params: Object.assign({}, DEF_PARAMS), crop: null, built: null, shots: [], renders: [] }); }
  function writeState(id, st) { fs.writeFileSync(stateFile(id), JSON.stringify(st, null, 2), "utf8"); }
  function load(dxf) {
    let c = cache.get(dxf);
    if (c && c.mtime === fs.statSync(dxf).mtimeMs) return c;
    const parsed = parseDxf(readDxfText(dxf));
    const flat = flatten(parsed);
    c = { flat, header: parsed.header, mtime: fs.statSync(dxf).mtimeMs };
    cache.clear(); cache.set(dxf, c);
    return c;
  }
  function view(id) {
    const st = readState(id), dir = path.join(projDir(id), DIR);
    const listImg = (sub) => { const d = path.join(dir, sub); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort().reverse().map((f) => ({ name: f, url: fileUrl(path.join(d, f)), path: path.join(d, f) })) : []; };
    const files = ["무대3D.obj", "무대3D.dae", "무대3D.blend"].filter((f) => fs.existsSync(path.join(dir, f))).map((f) => ({ name: f, path: path.join(dir, f) }));
    const sources = (st.sources || []).map((x) => { const abs = path.join(projDir(id), x.file); return Object.assign({}, x, { url: fs.existsSync(abs) ? fileUrl(abs) : "", path: abs }); });
    return Object.assign({}, st, { sources, hasSpec: fs.existsSync(path.join(dir, "spec.json")), shotsList: listImg("캡처"), rendersList: listImg("렌더"), files, dir, roleNames: ROLE_KO, oda: !!(bundledDwg2Dxf() || findOda()) });
  }

  handle("s3d:read", ({ id }) => view(id));

  // 도면 넣기: 업로드된 파일 → 06_stage3d/원본 (DWG면 DXF로 변환)
  handle("s3d:import", async ({ id, file }) => {
    const up = path.resolve(String(file || ""));
    if (!fs.existsSync(up)) throw new Error("올린 파일을 찾을 수 없습니다.");
    const ext = path.extname(up).toLowerCase();
    if (![".dxf", ".dwg"].includes(ext)) throw new Error("DXF·DWG는 여기로, PDF·JPG·PNG는 화면의 '도면 고르기'로 넣어 주세요.");
    const odir = sDir(id, "원본");
    const name = unique(odir, path.basename(up, ext).replace(/[\\/:*?"<>|]/g, "_"), ext);
    fs.copyFileSync(up, path.join(odir, name));
    let dxf = path.join(odir, name);
    if (ext === ".dwg") { progress("DWG를 DXF로 바꾸는 중입니다…"); await ensureWinDwg(progress); dxf = await dwgToDxf(dxf, odir); }
    const st = readState(id);
    Object.assign(st, { source: path.join(DIR, "원본", name), dxf: path.relative(projDir(id), dxf), roles: {}, crop: null, built: null });
    writeState(id, st);
    return view(id);
  });


  // PDF 벡터 도면: 화면(pdf.js)에서 뽑은 선 → DXF (가로 실제 길이로 크기를 맞춘다)
  handle("s3d:importVector", ({ id, file, name, layers, widthM }) => {
    const all = Object.values(layers || {}).flat();
    if (!all.length) throw new Error("PDF에서 선을 찾지 못했습니다.");
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const pl of all) for (const q of pl.pts) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
    const k = ((Number(widthM) > 0 ? Number(widthM) : 30) * 1000) / Math.max(1e-6, x1 - x0);
    const scaled = {};
    for (const [ln, polys] of Object.entries(layers)) scaled[ln] = polys.map((pl) => ({ closed: !!pl.closed, pts: pl.pts.map((q) => [(q[0] - x0) * k, (q[1] - y0) * k]) }));
    const odir = sDir(id, "원본");
    const base = String(name || "도면").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "_");
    let src = "";
    if (file && fs.existsSync(file)) { const ext = path.extname(file).toLowerCase(); src = unique(odir, base, ext); fs.copyFileSync(file, path.join(odir, src)); }
    const dxfName = unique(odir, base + "_PDF선", ".dxf");
    writePlanDxf(path.join(odir, dxfName), scaled);
    const st = readState(id);
    Object.assign(st, { source: path.join(DIR, "원본", src || dxfName), dxf: path.join(DIR, "원본", dxfName), roles: {}, crop: null, built: null, params: Object.assign({}, DEF_PARAMS, st.params || {}, { units: "mm" }), from: "pdf" });
    writeState(id, st);
    return view(id);
  });

  // JPG·PNG·스캔 PDF·손그림: 기획 엔진(Claude/ChatGPT/Gemini)이 그림을 읽어 배치를 숫자로 → DXF
  handle("s3d:importImage", async ({ id, file, png, name, widthM, note }) => {
    if (!invoke) throw new Error("이 버전에서는 이미지 도면을 읽을 수 없습니다.");
    const odir = sDir(id, "원본");
    const base = String(name || "도면").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "_");
    let img;
    if (png) { img = unique(odir, base + "_페이지", ".png"); fs.writeFileSync(path.join(odir, img), Buffer.from(String(png).replace(/^data:image\/\w+;base64,/, ""), "base64")); }
    else {
      const up = path.resolve(String(file || ""));
      if (!fs.existsSync(up)) throw new Error("올린 파일을 찾을 수 없습니다.");
      const ext = path.extname(up).toLowerCase();
      if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) throw new Error("PNG·JPG 이미지만 읽을 수 있습니다.");
      img = unique(odir, base, ext); fs.copyFileSync(up, path.join(odir, img));
    }
    const abs = path.join(odir, img), rel = path.relative(projDir(id), abs).replace(/\\/g, "/");
    progress("기획 담당이 도면 그림을 읽는 중입니다… (보통 30초~2분)");
    const hint = (Number(widthM) > 0 ? "전체 가로 실제 길이는 약 " + Number(widthM) + "m 이다.\n" : "") + (note ? "사용자 메모: " + note + "\n" : "");
    const r = await invoke("planner:ask", { id, rules: PLAN_RULES, images: [abs], prompt: "도면 이미지 파일: " + rel + " (프로젝트 폴더 기준 경로 — 직접 열어 볼 것)\n" + hint + "이 도면의 무대 배치를 JSON으로 옮겨 줘." });
    let plan;
    try { const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t); plan = JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); }
    catch { throw new Error("도면을 숫자로 옮기지 못했습니다. 조금 더 선명한 그림으로 다시 해 보거나, 메모에 무대·LED 위치를 적어 주세요."); }
    if (!Array.isArray(plan.items) || !plan.items.length) throw new Error("도면에서 무대 요소를 찾지 못했습니다. 메모에 무엇이 어디 있는지 적어 주세요.");
    const layers = planToLayers(plan);
    const dxfName = unique(odir, base + "_AI읽기", ".dxf");
    writePlanDxf(path.join(odir, dxfName), layers);
    fs.writeFileSync(path.join(odir, dxfName.replace(/\.dxf$/, ".json")), JSON.stringify(plan, null, 2), "utf8");
    const st = readState(id);
    Object.assign(st, { source: path.join(DIR, "원본", img), dxf: path.join(DIR, "원본", dxfName), roles: {}, crop: null, built: null, params: Object.assign({}, DEF_PARAMS, st.params || {}, { units: "mm" }), from: "image", planNotes: plan.notes || "" });
    writeState(id, st);
    return view(id);
  });
  // 레이어 목록 + 2D 미리보기 선 (화면에서 영역 고르기·역할 정하기용)
  handle("s3d:analyze", ({ id }) => {
    const st = readState(id);
    if (!st.dxf) throw new Error("먼저 도면을 넣어 주세요.");
    progress("도면을 읽는 중입니다…");
    const { flat, header } = load(path.join(projDir(id), st.dxf));
    const bb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const layers = flat.layers.map((l, li) => {
      let segs = 0, closed = 0;
      for (const pl of l.polys) { segs += pl.pts.length - 1 + (pl.closed ? 1 : 0); if (pl.closed) closed++; for (const q of pl.pts) { bb.x0 = Math.min(bb.x0, q[0]); bb.y0 = Math.min(bb.y0, q[1]); bb.x1 = Math.max(bb.x1, q[0]); bb.y1 = Math.max(bb.y1, q[1]); } }
      return { name: l.name, polys: l.polys.length, closed, segs, faces: l.faces.length, role: st.roles[l.name] || guessRole(l.name), li };
    }).sort((a, b) => b.segs - a.segs);
    // 미리보기용 선: 최대 25만 개 (넘으면 고르게 건너뜀)
    const total = layers.reduce((n, l) => n + l.segs, 0), step = Math.max(1, Math.ceil(total / 250000));
    const seg = [], lay = []; let k = 0;
    flat.layers.forEach((l, li) => {
      for (const pl of l.polys) {
        const n = pl.pts.length;
        for (let j = 0; j < n - 1 + (pl.closed ? 1 : 0); j++) {
          if (k++ % step) continue;
          const a = pl.pts[j], b = pl.pts[(j + 1) % n];
          seg.push(a[0], a[1], b[0], b[1]); lay.push(li);
        }
      }
    });
    const u = unitScale(header, bb.x1 - bb.x0);
    return { layers, layerNames: flat.layers.map((l) => l.name), bbox: [bb.x0, bb.y0, bb.x1, bb.y1], units: u.name, skipped: flat.skipped, truncated: flat.truncated,
      seg: b64(new Float32Array(seg)), lay: b64(new Uint16Array(lay)), roles: ROLES, roleNames: ROLE_KO, params: Object.assign({}, DEF_PARAMS, st.params || {}), crop: st.crop };
  });

  // 역할·높이·영역으로 3D 만들기 → model.json + OBJ + DAE
  handle("s3d:build", ({ id, roles, params, crop }) => {
    const st = readState(id);
    if (!st.dxf) throw new Error("먼저 도면을 넣어 주세요.");
    const { flat, header } = load(path.join(projDir(id), st.dxf));
    progress("3D로 세우는 중입니다…");
    const { model, meshes } = build(flat, { roles, params, crop, header });
    if (!model.tris && !model.lines.length) throw new Error("고른 영역 안에 세울 도형이 없습니다. 영역이나 레이어 역할을 확인하세요.");
    const dir = sDir(id);
    fs.writeFileSync(path.join(dir, "model.json"), JSON.stringify(model), "utf8");
    writeObj(path.join(dir, "무대3D.obj"), meshes);
    writeDae(path.join(dir, "무대3D.dae"), meshes);
    // 예전 조명 배치는 그대로 이어 쓴다
    const old = readJson(path.join(dir, "spec.json"), null);
    if (old && old.from === "layers" && Array.isArray(old.fixtures) && old.fixtures.length && old.userRig) { model.spec.fixtures = old.fixtures; model.spec.light = old.light; model.spec.userRig = true; }
    writeSpec(id, model.spec);
    Object.assign(st, { roles, params: model.params, crop: model.crop, built: { at: model.at, tris: model.tris, size: model.size, units: model.units }, specAt: now() });
    writeState(id, st);
    return { model, spec: model.spec, view: view(id) };
  });

  // ---------- 도면 여러 장 → 치수 읽기 → 무대 사양 ----------
  const specFile = (id) => path.join(sDir(id), "spec.json");
  function writeSpec(id, sp) {
    const f = specFile(id);
    if (fs.existsSync(f)) { const bdir = sDir(id, "사양_이전"); try { fs.copyFileSync(f, path.join(bdir, "spec_" + new Date().toISOString().replace(/[:.]/g, "-") + ".json")); const all = fs.readdirSync(bdir).sort(); for (const x of all.slice(0, Math.max(0, all.length - 20))) fs.unlinkSync(path.join(bdir, x)); } catch {} }
    fs.writeFileSync(f, JSON.stringify(sp, null, 2), "utf8");
  }
  handle("s3d:spec", ({ id }) => readJson(specFile(id), null));
  handle("s3d:saveSpec", ({ id, spec }) => { const sp = normalizeSpec(Object.assign({}, spec, { fixtures: (spec && spec.fixtures) || [] })); sp.userRig = !!(spec && spec.userRig); sp.from = (spec && spec.from) || sp.from; writeSpec(id, sp); const st = readState(id); st.specAt = now(); writeState(id, st); return sp; });

  // 도면 목록에 여러 장 넣기 (DWG는 DXF로 바꿔 둔다)
  handle("s3d:addSources", async ({ id, files }) => {
    const odir = sDir(id, "원본"), st = readState(id);
    st.sources = st.sources || [];
    for (const f of files || []) {
      const up = path.resolve(String(f)); if (!fs.existsSync(up)) continue;
      const ext = path.extname(up).toLowerCase();
      if (![".dxf", ".dwg", ".pdf", ".png", ".jpg", ".jpeg", ".webp"].includes(ext)) continue;
      const name = unique(odir, path.basename(up, ext).replace(/[\\/:*?"<>|]/g, "_"), ext);
      fs.copyFileSync(up, path.join(odir, name));
      let dxf = "";
      if (ext === ".dwg") { progress("DWG를 DXF로 바꾸는 중입니다… (" + name + ")"); await ensureWinDwg(progress); dxf = path.relative(projDir(id), await dwgToDxf(path.join(odir, name), odir)); }
      else if (ext === ".dxf") dxf = path.join(DIR, "원본", name);
      st.sources.push({ name, file: path.join(DIR, "원본", name), dxf, kind: ext === ".pdf" ? "pdf" : [".dxf", ".dwg"].includes(ext) ? "cad" : "image", at: now(), role: "" });
    }
    writeState(id, st);
    return view(id);
  });
  handle("s3d:removeSource", ({ id, name }) => { const st = readState(id); st.sources = (st.sources || []).filter((x) => x.name !== name); writeState(id, st); return view(id); });
  handle("s3d:setSourceRole", ({ id, name, role }) => { const st = readState(id); const x = (st.sources || []).find((y) => y.name === name); if (x) x.role = String(role || ""); writeState(id, st); return view(id); });

  // 캐드 도면 한 장: 미리보기 선 + 글자·치수 (화면이 그림으로 바꿔 AI에게 보여 준다)
  handle("s3d:cadData", ({ id, name }) => {
    const st = readState(id), x = (st.sources || []).find((y) => y.name === name);
    if (!x || !x.dxf) throw new Error("캐드 도면이 아닙니다.");
    const { flat, header } = load(path.join(projDir(id), x.dxf));
    const bb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const l of flat.layers) if (guessRole(l.name) !== "ignore") for (const pl of l.polys) for (const q of pl.pts) { bb.x0 = Math.min(bb.x0, q[0]); bb.y0 = Math.min(bb.y0, q[1]); bb.x1 = Math.max(bb.x1, q[0]); bb.y1 = Math.max(bb.y1, q[1]); }
    const total = flat.layers.reduce((n, l) => n + l.polys.reduce((m, pl) => m + pl.pts.length, 0), 0), step = Math.max(1, Math.ceil(total / 200000));
    const seg = []; let k = 0;
    for (const l of flat.layers) { if (guessRole(l.name) === "ignore") continue; for (const pl of l.polys) { const n = pl.pts.length; for (let j = 0; j < n - 1 + (pl.closed ? 1 : 0); j++) { if (k++ % step) continue; const a = pl.pts[j], b = pl.pts[(j + 1) % n]; seg.push(a[0], a[1], b[0], b[1]); } } }
    const u = unitScale(header, bb.x1 - bb.x0);
    return { bbox: [bb.x0, bb.y0, bb.x1, bb.y1], seg: b64(new Float32Array(seg)), texts: (flat.texts || []).slice(0, 3000), units: u.name, scale: u.scale, layers: flat.layers.map((l) => l.name) };
  });

  // 모든 도면을 함께 읽어 무대 사양을 만든다 (기획 엔진이 그림·치수를 본다 — 생성 아님)
  handle("s3d:readSpec", async ({ id, pages, note }) => {
    if (!invoke) throw new Error("이 버전에서는 도면을 읽을 수 없습니다.");
    const st = readState(id), srcs = st.sources || [];
    if (!srcs.length) throw new Error("도면을 먼저 넣어 주세요.");
    const rdir = sDir(id, "원본/_읽기");
    const images = [], lines = [];
    for (const pg of pages || []) {
      if (!pg || !pg.png) continue;
      const f = unique(rdir, String(pg.name || "도면").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "_"), ".png");
      fs.writeFileSync(path.join(rdir, f), Buffer.from(String(pg.png).replace(/^data:image\/\w+;base64,/, ""), "base64"));
      images.push(path.join(rdir, f));
      lines.push("### " + pg.name + (pg.role ? " (" + pg.role + ")" : "") + " → 그림: " + path.relative(projDir(id), path.join(rdir, f)).replace(/\\/g, "/"));
      if (pg.scale) lines.push("- 이 그림의 축척: 가로 " + pg.widthM + "m (그림 가로 " + pg.pxW + "px)");
      if (Array.isArray(pg.texts) && pg.texts.length) {
        lines.push("- 도면에서 뽑은 글자·치수 (좌표는 미터, 도면 원래 위치):");
        for (const t of pg.texts.slice(0, 600)) lines.push("  · " + (t.dim ? "[치수] " : "") + t.text + " @(" + t.x + ", " + t.y + ")" + (t.len != null ? " 길이 " + t.len + "m" : "") + (t.layer ? " [" + t.layer + "]" : ""));
      }
    }
    for (const x of srcs.filter((y) => y.kind === "image")) { const abs = path.join(projDir(id), x.file); if (fs.existsSync(abs) && !images.includes(abs)) { images.push(abs); lines.push("### " + x.name + (x.role ? " (" + x.role + ")" : "") + " → 그림: " + x.file.replace(/\\/g, "/")); } }
    if (!images.length) throw new Error("읽을 도면 그림이 없습니다.");
    progress("도면 " + images.length + "장을 읽고 치수를 맞추는 중입니다… (보통 1~3분)");
    const prompt = "# 도면 " + images.length + "장 (프로젝트 폴더 기준 경로 — 하나씩 직접 열어 볼 것)\n" + lines.join("\n") + (note ? "\n\n# 사용자 메모\n" + note : "") + "\n\n위 도면들의 치수를 읽어 무대 사양 JSON을 만들어 줘.";
    const r = await invoke("planner:ask", { id, rules: SPEC_RULES, images: images.slice(0, 10), prompt });
    let raw;
    try { const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t); raw = JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); }
    catch { throw new Error("도면을 사양으로 옮기지 못했습니다. 메모에 무대·LED 크기를 적어 다시 해 보세요."); }
    const sp = normalizeSpec(Object.assign(raw, { from: "ai", fixtures: raw.fixtures || [] }));
    if (!sp.decks.length && !sp.leds.length) throw new Error("도면에서 무대나 LED를 찾지 못했습니다. 메모에 무엇이 어디 있는지 적어 주세요.");
    writeSpec(id, sp);
    st.specAt = now(); writeState(id, st);
    return { spec: sp, view: view(id) };
  });

  // 화면에서 잡은 장면(흰색 3D 캡처) 저장
  handle("s3d:saveShot", ({ id, file, name }) => {
    const up = path.resolve(String(file || ""));
    if (!fs.existsSync(up)) throw new Error("캡처 파일을 찾을 수 없습니다.");
    const d = sDir(id, "캡처");
    const n = unique(d, String(name || "장면").replace(/[\\/:*?"<>|\s]+/g, "_"), ".png");
    fs.copyFileSync(up, path.join(d, n));
    return { path: path.join(d, n), view: view(id) };
  });

  // 앱 안 조명 렌더(three.js) 저장 → 06_stage3d/렌더
  handle("s3d:saveRender", ({ id, file, name }) => {
    const up = path.resolve(String(file || ""));
    if (!fs.existsSync(up)) throw new Error("렌더 파일을 찾을 수 없습니다.");
    const d = sDir(id, "렌더");
    const n = unique(d, String(name || "조명렌더").replace(/[\\/:*?"<>|\s]+/g, "_"), ".png");
    fs.copyFileSync(up, path.join(d, n));
    return { path: path.join(d, n), view: view(id) };
  });
  // 높이·조명 간격·방향만 바꿔 저장 (다시 세우지 않고)
  handle("s3d:setParams", ({ id, params }) => { const st = readState(id); st.params = Object.assign({}, st.params || {}, params || {}); writeState(id, st); return true; });

  // AI 렌더: 캡처를 references로 Flow(나노바나나 2.1)에서 한 장 (승인 후에만)
  handle("s3d:render", async ({ id, shot, prompt, approved, tool }) => {
    if (!approved) throw new Error("생성 승인이 확인되지 않았습니다.");
    const ref = path.resolve(String(shot || ""));
    if (!ref.startsWith(path.join(projDir(id), DIR) + path.sep) || !fs.existsSync(ref)) throw new Error("references 캡처를 찾을 수 없습니다.");
    const providers = require("./providers");
    const p = providers.get(tool === "gemini" ? "gemini" : "flow");
    const out = await p.image({}, { prompt, refs: [ref], projectId: id, ratio: "16:9" }, (m) => progress(m));
    const d = sDir(id, "렌더");
    const n = unique(d, "AI렌더_" + path.basename(ref, path.extname(ref)), out.ext || ".png");
    fs.writeFileSync(path.join(d, n), out.buffer);
    const st = readState(id); st.renders = (st.renders || []).concat([{ file: n, shot: path.basename(ref), prompt, tool: p.label, at: now() }]).slice(-200); writeState(id, st);
    return view(id);
  });

};

module.exports.parseDxf = parseDxf;
module.exports.flatten = flatten;
module.exports.build = build;
module.exports.guessRole = guessRole;
module.exports.writeObj = writeObj;
module.exports.writeDae = writeDae;
