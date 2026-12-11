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

/* ---------- 동물 친구 20종 (사용자가 골라서 이름을 직접 붙인다) ----------
   같은 로우폴리 몸통·눈을 쓰고, 종마다 귀·무늬·코만 다르게 그린다. */
const _mouth = (mood, y, ink) => {
  ink = ink || "#3a2a22"; y = y || 77;
  if (mood === "alert") return '<ellipse cx="60" cy="' + (y + 4) + '" rx="4.5" ry="4.5" fill="#8a3a3a"/>';
  if (mood === "happy" || mood === "work") return '<path d="M52 ' + y + " Q60 " + (y + 10) + " 68 " + y + ' Z" fill="#c4505c"/><path d="M55 ' + (y + 3) + " Q60 " + (y + 9) + " 65 " + (y + 3) + '" fill="#f08c98"/>';
  return '<path d="M54 ' + y + " Q57 " + (y + 3) + " 60 " + y + " Q63 " + (y + 3) + " 66 " + y + '" stroke="' + ink + '" stroke-width="2" fill="none" stroke-linecap="round"/>';
};
const _nose = (c, y, w) => { y = y || 66; w = w || 6; return lpPoly([[60 - w, y], [60 + w, y], [60, y + 5]], c || "#2b1d14", 1); };
const _whisk = (c) => '<g stroke="' + (c || "#e2d4c8") + '" stroke-width="1.3" stroke-linecap="round"><path d="M36 67l-16-3M36 71l-16 2M84 67l16-3M84 71l16 2"/></g>';
const _roundEars = (fur, inner, r, y) => { r = r || 13; y = y || 24; return lpEllipse(26, y, r, r, fur, 8) + lpEllipse(94, y, r, r, fur, 8) + (inner ? lpEllipse(26, y + 1, r * 0.55, r * 0.55, inner, 6) + lpEllipse(94, y + 1, r * 0.55, r * 0.55, inner, 6) : ""); };
const _head = (fur, jag) => lpEllipse(60, 54, 40, 36, fur, jag ? 16 : 12, 0.1, jag || 0);
const _std = (mood, o) => { o = o || {}; return lpEyes(45, 75, o.ey || 54, mood, o.big || 1) + (o.noBlush ? "" : BLUSH(34, 86, o.by || 68)); };

const ANIMALS = {
  rabbit: { label: "토끼", shirt: "#ff9fbf", fur: "#f7f3ee", draw(m, d) {
    return lpEllipse(43, 22, 8.5, 21, d.fur, 8) + lpEllipse(77, 22, 8.5, 21, d.fur, 8) + lpEllipse(43, 23, 4, 14, "#ffc2cf", 6) + lpEllipse(77, 23, 4, 14, "#ffc2cf", 6) +
      _head(d.fur) + _std(m) + _nose("#ff8fa3", 64, 4) + _mouth(m, 74); } },
  bear: { label: "곰", shirt: "#5e9fe0", fur: "#a86f45", draw(m, d) {
    return _roundEars(d.fur, "#d9a47a") + _head(d.fur) + lpEllipse(60, 70, 16, 11, "#e6c39e", 8) + _std(m) + _nose("#2b1d14", 63, 6) + _mouth(m, 74); } },
  panda: { label: "판다", shirt: "#7fd36b", fur: "#fbfbf8", draw(m, d) {
    return _roundEars("#26262b", null, 12) + _head(d.fur) + lpEllipse(45, 55, 10, 12, "#2a2a30", 7, 0.8) + lpEllipse(75, 55, 10, 12, "#2a2a30", 7, -0.8) +
      (m === "happy" ? '<path d="M39 57 Q45 50 51 57M69 57 Q75 50 81 57" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>' : '<circle cx="46" cy="55" r="4" fill="#fff"/><circle cx="74" cy="55" r="4" fill="#fff"/><circle cx="46" cy="56" r="2.6" fill="#111"/><circle cx="74" cy="56" r="2.6" fill="#111"/>') +
      BLUSH(34, 86, 70) + _nose("#26262b", 66, 5) + _mouth(m, 76); } },
  fox: { label: "여우", shirt: "#3f7f78", fur: "#f08a3c", draw(m, d) {
    return lpTri([16, 48], [44, 26], [14, 2], d.fur) + lpTri([104, 48], [76, 26], [106, 2], d.fur) + lpTri([22, 42], [40, 28], [19, 14], "#3a2418") + lpTri([98, 42], [80, 28], [101, 14], "#3a2418") +
      _head(d.fur) + lpPoly([[30, 60], [60, 56], [90, 60], [78, 84], [60, 90], [42, 84]], "#fbf4ea", 1) + _std(m) + _nose("#2b1d14", 67, 5) + _mouth(m, 77) + _whisk(); } },
  raccoon: { label: "너구리", shirt: "#d9a23a", fur: "#9a948e", draw(m, d) {
    return _roundEars(d.fur, "#5c5753", 12, 26) + _head(d.fur) + lpPoly([[26, 48], [60, 50], [94, 48], [88, 62], [60, 60], [32, 62]], "#3a3634", 1) +
      lpEllipse(60, 72, 15, 10, "#ece7e1", 8) + _std(m, { noBlush: true }).replace(/#2b1d14/g, "#0d0d0f") + _nose("#1f1b1a", 66, 5) + _mouth(m, 76) + _whisk("#d8d2cc"); } },
  hamster: { label: "햄스터", shirt: "#9b8cf0", fur: "#f2b36d", draw(m, d) {
    return _roundEars(d.fur, "#ffc9b8", 9, 26) + _head(d.fur) + lpEllipse(60, 66, 30, 18, "#fff6ea", 10) + lpEllipse(32, 68, 12, 10, "#ffe2cf", 8) + lpEllipse(88, 68, 12, 10, "#ffe2cf", 8) +
      _std(m, { ey: 52 }) + _nose("#e47d78", 62, 3.5) + _mouth(m, 70) + _whisk("#e8d2c0"); } },
  penguin: { label: "펭귄", shirt: "#4fb7e8", fur: "#2b3142", draw(m, d) {
    return _head(d.fur) + lpPoly([[34, 54], [46, 36], [60, 44], [74, 36], [86, 54], [80, 80], [60, 88], [40, 80]], "#fbfbf8", 1) + _std(m) +
      lpPoly([[52, 64], [68, 64], [60, 74]], "#ffb43a", 1) + (m === "alert" ? '<ellipse cx="60" cy="80" rx="3.5" ry="3" fill="#8a3a3a"/>' : ""); } },
  koala: { label: "코알라", shirt: "#e8846b", fur: "#a9acb6", draw(m, d) {
    return lpEllipse(22, 36, 18, 16, d.fur, 9, 0.3, 0.08) + lpEllipse(98, 36, 18, 16, d.fur, 9, 0.3, 0.08) + lpEllipse(22, 37, 10, 9, "#f3e8ec", 7) + lpEllipse(98, 37, 10, 9, "#f3e8ec", 7) +
      _head(d.fur) + _std(m, { ey: 52 }) + lpEllipse(60, 66, 9, 11, "#3a3a44", 8) + _mouth(m, 80); } },
  tiger: { label: "호랑이", shirt: "#2e6bd8", fur: "#f59a32", draw(m, d) {
    return _roundEars(d.fur, "#fbe2c4", 11, 26) + _head(d.fur) + lpEllipse(60, 70, 20, 13, "#fff6ea", 8) +
      '<g stroke="#3a2418" stroke-width="3.2" stroke-linecap="round" fill="none"><path d="M52 22 L54 32M60 20 L60 32M68 22 L66 32M22 50 l10 3M98 50 l-10 3M22 58 l9 1M98 58 l-9 1"/></g>' +
      _std(m) + _nose("#e47d78", 64, 5) + _mouth(m, 74) + _whisk(); } },
  lion: { label: "사자", shirt: "#b04a5a", fur: "#f2c063", draw(m, d) {
    return lpEllipse(60, 54, 52, 48, "#c27a2e", 18, 0.1, 0.1) + _roundEars(d.fur, "#f7d9a0", 10, 22) + lpEllipse(60, 56, 36, 32, d.fur, 12) + lpEllipse(60, 70, 15, 10, "#fff2d6", 8) +
      _std(m, { ey: 54 }) + _nose("#6a3a24", 64, 5) + _mouth(m, 74); } },
  sheep: { label: "양", shirt: "#5aa6a0", fur: "#fffaf2", draw(m, d) {
    return lpEllipse(18, 56, 12, 6, "#e8d6c4", 6) + lpEllipse(102, 56, 12, 6, "#e8d6c4", 6) + lpEllipse(60, 52, 42, 38, d.fur, 18, 0.1, 0.12) + lpEllipse(60, 62, 27, 24, "#f3dcc6", 10) +
      _std(m, { ey: 58, by: 70 }) + _nose("#a06a5a", 68, 4) + _mouth(m, 76); } },
  deer: { label: "사슴", shirt: "#cf6b3e", fur: "#c98b55", draw(m, d) {
    return '<g stroke="#8a5a32" stroke-width="5" stroke-linecap="round" fill="none"><path d="M42 24 L34 4 M36 12 L26 8 M78 24 L86 4 M84 12 L94 8"/></g>' +
      lpEllipse(20, 44, 12, 7, d.fur, 7, 0.4) + lpEllipse(100, 44, 12, 7, d.fur, 7, -0.4) + _head(d.fur) + lpEllipse(60, 70, 15, 11, "#f6e3cf", 8) +
      '<circle cx="40" cy="36" r="2.6" fill="#fbe9d6"/><circle cx="50" cy="30" r="2.2" fill="#fbe9d6"/><circle cx="78" cy="34" r="2.4" fill="#fbe9d6"/>' + _std(m) + _nose("#3a2418", 65, 5) + _mouth(m, 75); } },
  mouse: { label: "생쥐", shirt: "#f0c43c", fur: "#c4c2cc", draw(m, d) {
    return _roundEars(d.fur, "#ffc2cf", 18, 22) + _head(d.fur) + _std(m) + lpEllipse(60, 67, 5, 4, "#ff8fa3", 6) + _mouth(m, 75) + _whisk("#8f8c96"); } },
  pig: { label: "돼지", shirt: "#6c8fe6", fur: "#ffb9c6", draw(m, d) {
    return lpTri([20, 40], [42, 26], [22, 14], "#ff9fb2") + lpTri([100, 40], [78, 26], [98, 14], "#ff9fb2") + _head(d.fur) + lpEllipse(60, 68, 13, 9, "#ff8fa6", 8) +
      '<ellipse cx="55" cy="68" rx="2.2" ry="3.2" fill="#b8506a"/><ellipse cx="65" cy="68" rx="2.2" ry="3.2" fill="#b8506a"/>' + _std(m, { ey: 52 }) + _mouth(m, 80); } },
  frog: { label: "개구리", shirt: "#f3d24a", fur: "#6fcf6a", draw(m, d) {
    return lpEllipse(38, 28, 15, 14, d.fur, 9) + lpEllipse(82, 28, 15, 14, d.fur, 9) + lpEllipse(60, 58, 44, 32, d.fur, 12) +
      (m === "happy" ? '<path d="M31 30 Q38 22 45 30M75 30 Q82 22 89 30" stroke="#1f3a1d" stroke-width="3.2" fill="none" stroke-linecap="round"/>' : '<circle cx="38" cy="28" r="8" fill="#fff"/><circle cx="82" cy="28" r="8" fill="#fff"/><circle cx="39" cy="29" r="4.5" fill="#1f2a1d"/><circle cx="83" cy="29" r="4.5" fill="#1f2a1d"/>') +
      BLUSH(30, 90, 62) + (m === "idle" ? '<path d="M40 66 Q60 78 80 66" stroke="#2f5a2a" stroke-width="2.6" fill="none" stroke-linecap="round"/>' : '<path d="M42 64 Q60 86 78 64 Z" fill="#c4505c"/>'); } },
  monkey: { label: "원숭이", shirt: "#3fb8a0", fur: "#8f5a3a", draw(m, d) {
    return lpEllipse(18, 56, 12, 12, d.fur, 8) + lpEllipse(102, 56, 12, 12, d.fur, 8) + lpEllipse(18, 56, 6.5, 6.5, "#f2c9a8", 6) + lpEllipse(102, 56, 6.5, 6.5, "#f2c9a8", 6) + _head(d.fur) +
      lpPoly([[34, 46], [52, 36], [60, 44], [68, 36], [86, 46], [84, 76], [60, 88], [36, 76]], "#f2c9a8", 1) + _std(m) + '<ellipse cx="56" cy="66" rx="1.8" ry="2.4" fill="#5a3422"/><ellipse cx="64" cy="66" rx="1.8" ry="2.4" fill="#5a3422"/>' + _mouth(m, 75); } },
  otter: { label: "수달", shirt: "#ef7a6a", fur: "#8a6148", draw(m, d) {
    return _roundEars(d.fur, null, 7, 30) + _head(d.fur) + lpEllipse(60, 68, 24, 16, "#e9d2bb", 10) + _std(m) + lpEllipse(60, 64, 6, 4, "#3a2418", 6) + _mouth(m, 74) + _whisk("#f6ebe0"); } },
  owl: { label: "부엉이", shirt: "#4b6bd8", fur: "#9a7a5a", draw(m, d) {
    return lpTri([22, 34], [42, 28], [18, 10], d.fur) + lpTri([98, 34], [78, 28], [102, 10], d.fur) + _head(d.fur) + lpEllipse(44, 54, 15, 15, "#f6ead6", 10) + lpEllipse(76, 54, 15, 15, "#f6ead6", 10) +
      _std(m, { big: 1.2, noBlush: true }) + lpPoly([[54, 66], [66, 66], [60, 78]], "#f2a93a", 1) + BLUSH(30, 90, 70); } },
  duck: { label: "오리", shirt: "#5fb0f0", fur: "#fbfaf4", draw(m, d) {
    return '<path d="M58 18 q4 -10 10 -4" stroke="#f2c22a" stroke-width="4" fill="none" stroke-linecap="round"/>' + _head(d.fur) + _std(m, { ey: 50 }) +
      lpEllipse(60, 68, 16, 8, "#ff9a3a", 8) + (m === "happy" || m === "alert" ? '<path d="M48 70 Q60 80 72 70" fill="#e46a2a"/>' : '<path d="M46 68 h28" stroke="#d9772e" stroke-width="1.6"/>'); } },
  seal: { label: "물범", shirt: "#e05a7a", fur: "#d9dee6", draw(m, d) {
    return _head(d.fur) + '<circle cx="38" cy="38" r="2" fill="#b8c0cc"/><circle cx="82" cy="40" r="2.4" fill="#b8c0cc"/><circle cx="74" cy="30" r="1.8" fill="#b8c0cc"/>' +
      _std(m, { big: 1.25 }) + lpEllipse(60, 68, 13, 8, "#f3f5f8", 8) + lpEllipse(60, 64, 5, 3.6, "#2b2b33", 6) + _mouth(m, 74, "#5a6070") + _whisk("#9aa2b0"); } },
  maltipoo: { label: "말티푸", shirt: "#8fd6c4", fur: "#c98a55", draw(m, d) {
    // 곱슬곱슬한 갈색 털: 머리 둘레를 작은 털뭉치로, 귀는 길게 늘어진 곱슬 귀
    let s = "";
    s += lpEllipse(60, 54, 37, 34, d.fur, 18, 0.1, 0.1);
    // 길게 늘어진 곱슬 귀 (머리 옆으로 축 처짐)
    for (const x of [22, 98]) { s += lpEllipse(x, 62, 13, 24, "#a5683a", 10, 0.2, 0.14); s += lpEllipse(x, 84, 9, 7, "#9a5f33", 7, 0.3, 0.16); }
    for (const [x, y, r] of [[40, 24, 11], [60, 19, 12], [80, 24, 11], [30, 34, 9], [90, 34, 9]]) s += lpEllipse(x, y, r, r, "#d69a62", 8, 0.3, 0.14);
    s += lpEllipse(60, 70, 18, 13, "#e8c39a", 10, 0.2, 0.08);
    s += _std(m, { big: 1.12, ey: 55 }) + lpEllipse(60, 65, 5.5, 4.2, "#2b1d14", 6) + '<circle cx="58.5" cy="63.8" r="1.3" fill="#fff" opacity=".7"/>' + _mouth(m, 73);
    s += '<path d="M44 20 q-6 2 -4 8 M74 18 q6 0 6 7" stroke="#a86a38" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>';
    return s; } },
  chick: { label: "병아리", shirt: "#8fd0ff", fur: "#ffd84a", draw(m, d) {
    return '<path d="M56 18 q4 -12 8 0 q4 -10 7 2" fill="' + d.fur + '" stroke="#f2b81a" stroke-width="1.5"/>' + lpEllipse(60, 56, 40, 38, d.fur, 14, 0.1, 0.06) + _std(m) +
      lpPoly([[53, 64], [67, 64], [60, 72]], "#ff9a3a", 1) + (m === "happy" || m === "alert" ? lpPoly([[54, 72], [66, 72], [60, 78]], "#e46a2a", 1) : ""); } },
};
function animalSvg(kind, mood) {
  const d = ANIMALS[kind]; if (!d) return "";
  mood = mood || "idle";
  const up = mood === "happy" || mood === "alert";
  let s = lpBody(d.shirt, d.fur, '<path d="M50 94 L60 102 L70 94" fill="none" stroke="' + _shade(d.shirt, 0.7) + '" stroke-width="2"/>', { armsUp: up, shoe: d.shoe });
  s += d.draw(mood, d);
  if (mood === "alert" && !/SWEAT/.test(s)) s += SWEAT;
  return '<svg class="cv ' + mood + '" viewBox="0 0 120 136" aria-hidden="true">' + s + "</svg>";
}
const _charSvg0 = charSvg;
charSvg = function (who, mood) { return String(who || "").startsWith("a-") ? animalSvg(String(who).slice(2), mood) : _charSvg0(who, mood); };
window.charSvg = charSvg; window.ANIMALS = ANIMALS; window.animalSvg = animalSvg;
