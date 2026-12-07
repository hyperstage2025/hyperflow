/* 캐릭터 그림 — 2D 로우폴리(면을 나눠 빛을 받는 쪽은 밝게, 반대쪽은 어둡게) + 동물 마을 주민 같은 비율(큰 둥근 머리·작은 몸·옷)
   소라: 삼색 장모 강아지 · 남색 에이프런(AI 디렉터)
   지현: 흰·주황 고양이 · 민트 셔츠(검수)
   수호: 검은 장모 강아지 · 빨간 멜빵(그리기)
   여진: 주황 줄무늬 고양이 · 머스터드 스웨터(기획) */

function _rgb(h) { h = h.replace("#", ""); if (h.length === 3) h = h.split("").map((c) => c + c).join(""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function _shade(h, f) { return "#" + _rgb(h).map((v) => Math.max(0, Math.min(255, Math.round(f >= 1 ? v + (255 - v) * (f - 1) * 1.6 : v * f))).toString(16).padStart(2, "0")).join(""); }
const LIGHT = [-0.62, -0.78]; // 빛은 왼쪽 위에서

// 타원을 n개의 삼각형 면으로 나눠서 면마다 밝기를 다르게 칠한다
function lpEllipse(cx, cy, rx, ry, color, n, rot, jag) {
  n = n || 10; rot = rot || 0.3;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const k = jag ? (i % 2 ? 1 + jag : 1) : 1;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  const c = [cx - rx * 0.16, cy - ry * 0.2];
  let s = "";
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const mx = (p[0] + q[0]) / 2 - cx, my = (p[1] + q[1]) / 2 - cy, L = Math.hypot(mx, my) || 1;
    const d = (mx / L) * LIGHT[0] + (my / L) * LIGHT[1];
    const f = 0.9 + d * 0.13;
    const fill = _shade(color, f);
    s += '<polygon points="' + [c, p, q].map((v) => v[0].toFixed(1) + "," + v[1].toFixed(1)).join(" ") + '" fill="' + fill + '" stroke="' + fill + '" stroke-width=".7" stroke-linejoin="round"/>';
  }
  return s;
}
// 삼각형 귀 — 두 면
function lpTri(a, b, c, color) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const P = (pts, f) => { const fill = _shade(color, f); return '<polygon points="' + pts.map((v) => v[0].toFixed(1) + "," + v[1].toFixed(1)).join(" ") + '" fill="' + fill + '" stroke="' + fill + '" stroke-width=".7" stroke-linejoin="round"/>'; };
  return P([a, m, c], 1.06) + P([m, b, c], 0.86);
}
function lpPoly(pts, color, f) { const fill = _shade(color, f || 1); return '<polygon points="' + pts.map((v) => v[0].toFixed(1) + "," + v[1].toFixed(1)).join(" ") + '" fill="' + fill + '" stroke="' + fill + '" stroke-width=".7" stroke-linejoin="round"/>'; }

// 옷 + 몸 + 팔 + 다리
function lpBody(shirt, fur, trim, opts) {
  opts = opts || {};
  let s = '<ellipse cx="60" cy="131" rx="24" ry="4.5" fill="#000" opacity=".12"/>';
  s += lpEllipse(50, 126, 7, 6, opts.shoe || "#5b4636", 6) + lpEllipse(70, 126, 7, 6, opts.shoe || "#5b4636", 6);
  // 몸통(옷) — 사다리꼴을 4면으로
  const L = [[40, 92], [80, 92], [86, 124], [34, 124]];
  s += lpPoly([L[0], [60, 92], [60, 124], L[3]], shirt, 1.06) + lpPoly([[60, 92], L[1], L[2], [60, 124]], shirt, 0.9);
  s += lpPoly([[34, 116], [86, 116], [86, 124], [34, 124]], shirt, 0.8);
  if (trim) s += trim;
  // 팔
  const arm = opts.armsUp
    ? lpEllipse(30, 84, 7, 9, fur, 6, 0.2) + lpEllipse(90, 84, 7, 9, fur, 6, 0.2)
    : lpEllipse(33, 106, 7, 10, shirt, 6, 0.2) + lpEllipse(87, 106, 7, 10, shirt, 6, 0.2) + lpEllipse(32, 115, 5.5, 5, fur, 6) + lpEllipse(88, 115, 5.5, 5, fur, 6);
  s += arm;
  return s;
}
// 눈
function lpEyes(lx, rx, y, mood, big) {
  big = big || 1;
  if (mood === "happy") return '<path d="M' + (lx - 6) + " " + (y + 2) + " Q" + lx + " " + (y - 6) + " " + (lx + 6) + " " + (y + 2) + " M" + (rx - 6) + " " + (y + 2) + " Q" + rx + " " + (y - 6) + " " + (rx + 6) + " " + (y + 2) + '" stroke="#2b1d14" stroke-width="3.2" fill="none" stroke-linecap="round"/>';
  const ry = (mood === "alert" ? 7 : 5.6) * big, rxx = (mood === "alert" ? 5.6 : 4.4) * big;
  let s = "";
  for (const x of [lx, rx]) s += '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rxx + '" ry="' + ry + '" fill="#2b1d14"/><ellipse cx="' + (x - rxx * 0.35) + '" cy="' + (y - ry * 0.42) + '" rx="' + rxx * 0.42 + '" ry="' + ry * 0.34 + '" fill="#fff"/>';
  if (mood === "work") s += '<path d="M' + (lx - 7) + " " + (y - 10) + " l11 3 M" + (rx + 7) + " " + (y - 10) + ' l-11 3" stroke="#2b1d14" stroke-width="2.6" stroke-linecap="round"/>';
  return s;
}
const BLUSH = (lx, rx, y) => '<ellipse cx="' + lx + '" cy="' + y + '" rx="6" ry="3.6" fill="#ff8fa3" opacity=".55"/><ellipse cx="' + rx + '" cy="' + y + '" rx="6" ry="3.6" fill="#ff8fa3" opacity=".55"/>';
const SWEAT = '<path d="M98 30 q5 8 0 11 q-5 -3 0 -11z" fill="#8fd6f0" stroke="#5bb8de" stroke-width="1"/>';

function charSvg(who, mood) {
  mood = mood || "idle";
  const up = mood === "happy" || (mood === "work" && who !== "yeojin");
  let s = "";
  if (who === "sora") {
    s += lpBody("#5a6a9e", "#e7c49a", lpPoly([[46, 96], [74, 96], [76, 122], [44, 122]], "#3d4a7a", 1) + '<rect x="52" y="104" width="16" height="9" rx="2" fill="#f5d36b"/>', { armsUp: up });
    // 귀 (크고 뾰족, 털 끝)
    s += lpTri([16, 50], [44, 26], [12, 6], "#3a2418") + lpTri([104, 50], [76, 26], [108, 6], "#3a2418");
    s += lpTri([22, 44], [40, 28], [19, 16], "#c98a5a") + lpTri([98, 44], [80, 28], [101, 16], "#c98a5a");
    s += lpEllipse(60, 54, 40, 36, "#3d2619", 12);
    s += lpPoly([[60, 24], [70, 44], [80, 74], [60, 86], [40, 74], [50, 44]], "#fbf4ea", 1.02) + lpPoly([[60, 24], [70, 44], [80, 74], [60, 86]], "#fbf4ea", 0.92);
    s += lpEllipse(37, 66, 11, 9, "#d4914f", 7) + lpEllipse(83, 66, 11, 9, "#d4914f", 7);
    s += '<circle cx="45" cy="41" r="3.6" fill="#d9995a"/><circle cx="75" cy="41" r="3.6" fill="#d9995a"/>';
    s += lpEyes(45, 75, 54, mood) + BLUSH(36, 84, 70);
    s += lpPoly([[54, 68], [66, 68], [60, 74]], "#1f1714", 1);
    s += mood === "alert" ? '<ellipse cx="60" cy="81" rx="4.5" ry="4" fill="#8a3a3a"/>' : mood === "happy" ? '<path d="M53 77 Q60 86 67 77 Z" fill="#c4505c"/>' : '<path d="M54 77 Q57 80 60 77 Q63 80 66 77" stroke="#3a2a22" stroke-width="2" fill="none" stroke-linecap="round"/>';
  } else if (who === "jihyun") {
    s += lpBody("#7fd3b8", "#fbf7f2", '<path d="M54 92 L60 100 L66 92" fill="#fff" stroke="#5fb89c" stroke-width="1.4"/><circle cx="60" cy="106" r="1.8" fill="#fff"/><circle cx="60" cy="113" r="1.8" fill="#fff"/>', { armsUp: mood === "alert" || mood === "happy" });
    s += lpTri([18, 46], [46, 26], [18, 6], "#e8974a") + lpTri([102, 46], [74, 26], [102, 6], "#fbf7f2");
    s += lpTri([24, 40], [40, 28], [23, 16], "#f6b9ae") + lpTri([96, 40], [80, 28], [97, 16], "#f6b9ae");
    s += lpEllipse(60, 54, 41, 36, "#fbf7f2", 12);
    s += lpPoly([[60, 19], [84, 22], [99, 40], [92, 50], [74, 40]], "#e8974a", 1) + lpPoly([[24, 32], [40, 24], [42, 40], [30, 44]], "#e8974a", 0.95);
    s += lpEyes(45, 75, 54, mood, 1.15) + BLUSH(34, 86, 68);
    s += lpPoly([[55, 65], [65, 65], [60, 70]], "#f08a8a", 1);
    s += mood === "alert" ? '<ellipse cx="60" cy="80" rx="6.5" ry="7.5" fill="#a8424a"/><ellipse cx="60" cy="84" rx="4" ry="3" fill="#ef8f99"/>' + SWEAT
      : mood === "happy" ? '<path d="M52 73 Q60 86 68 73 Z" fill="#c4505c"/>' : '<path d="M53 73 Q56.5 77 60 73 Q63.5 77 67 73" stroke="#a06a6a" stroke-width="2" fill="none" stroke-linecap="round"/>';
    s += '<g stroke="#e2d4c8" stroke-width="1.3" stroke-linecap="round"><path d="M36 67l-16-3M36 71l-16 2M84 67l16-3M84 71l16 2"/></g>';
  } else if (who === "suho") {
    s += lpBody("#e25a5a", "#1e1e22", '<path d="M44 92 L48 124 M76 92 L72 124" stroke="#f3c25a" stroke-width="4"/><circle cx="48" cy="98" r="2.6" fill="#f3c25a"/><circle cx="72" cy="98" r="2.6" fill="#f3c25a"/>', { armsUp: up, shoe: "#2c2c30" });
    s += lpEllipse(24, 40, 14, 16, "#18181b", 7, 0.6) + lpEllipse(96, 40, 14, 16, "#18181b", 7, 0.6);
    s += lpEllipse(60, 54, 40, 36, "#232327", 16, 0.1, 0.09);
    s += lpEllipse(60, 70, 17, 12, "#3b393f", 8);
    s += mood === "happy" ? '<path d="M39 55 Q45 47 51 55M69 55 Q75 47 81 55" stroke="#f1ece4" stroke-width="3.2" fill="none" stroke-linecap="round"/>'
      : lpEyes(45, 75, 53, mood, 1.05).replace(/#2b1d14/g, "#0d0d0f") + '<circle cx="43" cy="51" r="1.4" fill="#fff"/><circle cx="73" cy="51" r="1.4" fill="#fff"/>';
    s += BLUSH(34, 86, 66).replace(/opacity=".55"/g, 'opacity=".4"');
    s += lpPoly([[53, 63], [67, 63], [60, 70]], "#0a0a0b", 1);
    s += mood === "idle" ? '<path d="M52 75 Q60 81 68 75" stroke="#0a0a0b" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
      : '<path d="M48 73 Q60 92 72 73 Z" fill="#7d2234"/><path d="M53 80 Q60 90 67 80 Q60 83 53 80Z" fill="#f2879a"/>';
  } else { // yeojin
    s += lpBody("#e7b53e", "#e8913f", '<path d="M40 100 h40 M38 108 h44" stroke="#c99428" stroke-width="2" stroke-dasharray="3 3"/>', { armsUp: mood === "happy" || mood === "alert" });
    s += lpTri([16, 48], [44, 26], [16, 6], "#e08636") + lpTri([104, 48], [76, 26], [104, 6], "#e08636");
    s += lpTri([22, 42], [40, 28], [21, 16], "#f2b796") + lpTri([98, 42], [80, 28], [99, 16], "#f2b796");
    s += lpEllipse(60, 54, 42, 36, "#ea9343", 12);
    s += lpEllipse(60, 70, 22, 14, "#f8e6d2", 8);
    s += '<g stroke="#c4672a" stroke-width="3" stroke-linecap="round" fill="none"><path d="M52 22 L54 34M60 20 L60 34M68 22 L66 34M20 52 l10 3M100 52 l-10 3M22 60 l9 1M98 60 l-9 1"/></g>';
    s += mood === "alert" ? lpEyes(45, 75, 54, "idle") + SWEAT : '<path d="M38 56 Q45 49 52 56M68 56 Q75 49 82 56" stroke="#5a3214" stroke-width="3" fill="none" stroke-linecap="round"/>';
    s += BLUSH(35, 85, 66);
    s += lpPoly([[55, 63], [65, 63], [60, 68]], "#e47d78", 1);
    s += mood === "idle" ? '<path d="M53 71 Q56.5 75 60 71 Q63.5 75 67 71" stroke="#8a4a2a" stroke-width="2" fill="none" stroke-linecap="round"/>'
      : '<path d="M49 71 Q60 92 71 71 Z" fill="#9b3a3f"/><path d="M54 79 Q60 89 66 79 Q60 82 54 79Z" fill="#f08c98"/>';
    s += '<g stroke="#e2c8b0" stroke-width="1.3" stroke-linecap="round"><path d="M36 66l-16-3M36 70l-16 2M84 66l16-3M84 70l16 2"/></g>';
  }
  return '<svg class="cv ' + mood + '" viewBox="0 0 120 136" aria-hidden="true">' + s + "</svg>";
}
window.charSvg = charSvg;
