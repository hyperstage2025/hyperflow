/* 그래픽 이미지 요소별 분리 (생성 없음) — 색과 모양으로 배경 · 도형 · 패턴을 각각 투명 레이어로
   예: 흰 바탕 + 검은 줄무늬 + 빨간 원 + 파란 세모 → 배경 / 줄무늬 / 원 / 세모 4장
   배경 레이어는 화면 전체를 채워(가려졌던 곳은 배경색으로) 위 요소를 옮겨도 구멍이 안 보이게 한다 */
(function () {
  const load = (url) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error("이미지를 열지 못했어요")); im.src = url; });
  const hsv = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx / 255]; };
  const cname = (c) => { const [h, s, v] = hsv(c[0], c[1], c[2]); if (v < 0.22) return "검정"; if (s < 0.14) return v > 0.85 ? "흰색" : "회색"; return h < 15 || h >= 340 ? "빨강" : h < 40 ? "주황" : h < 65 ? "노랑" : h < 160 ? "초록" : h < 200 ? "청록" : h < 255 ? "파랑" : h < 290 ? "보라" : "분홍"; };
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // 같은 계열(색상 비슷 · 둘 다 진한 색)이거나 아주 가까운 색이면 한 요소로 본다 — 결이 있는 질감(그런지)도 한 덩어리로
  const same = (a, b) => { const A = hsv(...a), Bb = hsv(...b); if (d2(a, b) < 55 * 55) return true; if (A[1] > 0.3 && Bb[1] > 0.3 && A[2] > 0.3 && Bb[2] > 0.3) { const dh = Math.min(Math.abs(A[0] - Bb[0]), 360 - Math.abs(A[0] - Bb[0])); return dh < 22; } return false; };
  window.splitGraphic = async function (url, opts) {
    const im = await load(url), W0 = im.naturalWidth, H0 = im.naturalHeight, sc = Math.min(1, 3000 / Math.max(W0, H0));
    const W = Math.round(W0 * sc), H = Math.round(H0 * sc);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(im, 0, 0, W, H);
    const px = cx.getImageData(0, 0, W, H).data, N = W * H;
    // 1) 대표 색 찾기: 작은 크기에서 색 모으기 → 가까운 색 합치기
    const step = Math.max(1, Math.floor(Math.sqrt(N / 90000))), bins = new Map();
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) { const i = (y * W + x) * 4; if (px[i + 3] < 128) continue; const k = (px[i] >> 3) << 10 | (px[i + 1] >> 3) << 5 | (px[i + 2] >> 3); const b = bins.get(k) || [0, 0, 0, 0]; b[0] += px[i]; b[1] += px[i + 1]; b[2] += px[i + 2]; b[3]++; bins.set(k, b); }
    const tot = [...bins.values()].reduce((n, b) => n + b[3], 0);
    let pal = [];
    for (const b of [...bins.values()].sort((a, c) => c[3] - a[3])) {
      const c = [b[0] / b[3], b[1] / b[3], b[2] / b[3]], hit = pal.find((p) => same(p.c, c));
      if (hit) { const n = hit.n + b[3]; hit.c = hit.c.map((v, j) => (v * hit.n + c[j] * b[3]) / n); hit.n = n; }
      else if (b[3] / tot > 0.004 && pal.length < 10) pal.push({ c, n: b[3] });
    }
    pal = pal.filter((p) => p.n / tot > 0.006);
    if (pal.length < 2) throw new Error("색이 하나뿐이라 나눌 요소가 없어요.");
    // 2) 모든 픽셀을 가장 가까운 대표 색에 붙이기
    const lab = new Uint8Array(N), cnt = new Array(pal.length).fill(0), edge = new Array(pal.length).fill(0);
    // 무채색(회색) 픽셀은 무채색 대표 색끼리만 비교 — 검정·흰 줄무늬 사이 회색 테두리가 파랑 같은 색에 잘못 붙지 않게
    const achro = pal.map((p) => hsv(...p.c)[1] < 0.18), hasAchro = achro.some(Boolean);
    for (let i = 0; i < N; i++) { const o = i * 4, c = [px[o], px[o + 1], px[o + 2]], gray = hasAchro && (Math.max(...c) - Math.min(...c)) < 28; let bi = 0, bd = 1e9; for (let k = 0; k < pal.length; k++) { if (gray && !achro[k]) continue; const d = d2(c, pal[k].c); if (d < bd) { bd = d; bi = k; } } lab[i] = bi; cnt[bi]++; const x = i % W, y = (i / W) | 0; if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge[bi]++; }
    // 2-1) 질감 속 작은 점(다른 색으로 잘못 붙은 것) 정리: 주변 다수결로 두 번 다듬는다
    for (let pass = 0; pass < 2; pass++) {
      const nl = new Uint8Array(lab), h = new Uint16Array(pal.length);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x; h.fill(0); let best = lab[i], bc = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = lab[i + dy * W + dx]; if (++h[v] > bc) { bc = h[v]; best = v; } }
        if (bc >= 5 && best !== lab[i]) nl[i] = best;
      }
      lab.set(nl);
    }
    cnt.fill(0); edge.fill(0);
    for (let i = 0; i < N; i++) { cnt[lab[i]]++; const x = i % W, y = (i / W) | 0; if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge[lab[i]]++; }
    // 3) 배경 = 가장자리를 가장 많이 차지한 색
    const bg = edge.indexOf(Math.max(...edge));
    const order = pal.map((_, k) => k).filter((k) => k !== bg).sort((a, b) => cnt[b] - cnt[a]);
    const mk = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
    const bgc = pal[bg].c, nb = order.length;
    // 요소마다 알파(0~255): 자기 색이면 255, 배경과 섞인 가장자리는 섞인 만큼 (계단 없이 부드럽게)
    const A = order.map(() => new Uint8ClampedArray(N));
    order.forEach((k, j) => {
      const c = pal[k].c, dd = Math.sqrt(d2(c, bgc)) || 1, a = A[j];
      for (let i = 0; i < N; i++) {
        if (lab[i] === k) { a[i] = 255; continue; }
        if (lab[i] !== bg) continue;
        // 가장자리(배경과 이 요소 사이에 섞인 색)만: 바로 옆에 이 요소가 있고, 색이 배경↔요소 사이 선 위에 있을 때
        const x = i % W, y = (i / W) | 0;
        if (!((x > 0 && lab[i - 1] === k) || (x < W - 1 && lab[i + 1] === k) || (y > 0 && lab[i - W] === k) || (y < H - 1 && lab[i + W] === k))) continue;
        const o = i * 4, v = [px[o] - bgc[0], px[o + 1] - bgc[1], px[o + 2] - bgc[2]], e = [c[0] - bgc[0], c[1] - bgc[1], c[2] - bgc[2]], ee = dd * dd;
        const t = (v[0] * e[0] + v[1] * e[1] + v[2] * e[2]) / ee, r2 = (v[0] - t * e[0]) ** 2 + (v[1] - t * e[1]) ** 2 + (v[2] - t * e[2]) ** 2;
        if (t > 0.15 && r2 < 40 * 40) a[i] = Math.min(255, Math.round(Math.min(1, t) * 255));
      }
    });
    // 가려진 곳 채우기: 원 · 세모 · 네모는 볼록한 모양 그대로, 줄무늬는 끊긴 줄을 이어서 — 다른 요소에 가려진 자리만 채운다
    // 모양 이름: 상자 대비 채움 비율 · 끊김 횟수로 원 · 세모 · 네모 · 줄무늬를 짐작 (질감의 작은 구멍은 무시)
    const shape = (k) => {
      // 범위는 흩어진 점에 휘둘리지 않게 1~99% 위치로
      const hx = new Uint32Array(W), hy = new Uint32Array(H); let n = 0;
      for (let i = 0; i < N; i++) if (lab[i] === k) { hx[i % W]++; hy[(i / W) | 0]++; n++; }
      const pct = (h, q) => { let c = 0; const t = n * q; for (let v = 0; v < h.length; v++) { c += h[v]; if (c >= t) return v; } return h.length - 1; };
      const x0 = pct(hx, 0.01), x1 = pct(hx, 0.99), y0 = pct(hy, 0.01), y1 = pct(hy, 0.99);
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1; let nin = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (lab[y * W + x] === k) nin++;
      const fill = nin / (bw * bh);
      const count = (len, at) => { const gap = Math.max(3, len * 0.02); let r = 0, run = 0, off = 0; for (let t = 0; t < len; t++) { if (at(t)) { run++; off = 0; } else { off++; if (off > gap && run) { if (run > len * 0.008) r++; run = 0; } } } if (run > len * 0.008) r++; return r; };
      const runs = (y) => count(bw, (t) => lab[y * W + x0 + t] === k), cols = (x) => count(bh, (t) => lab[(y0 + t) * W + x] === k);
      const rr = Math.max(runs(y0 + (bh * 0.15 | 0)), runs(y0 + (bh * 0.85 | 0))), cc = Math.max(cols(x0 + (bw * 0.15 | 0)), cols(x0 + (bw * 0.85 | 0)));
      if (rr >= 5 || cc >= 5) return rr >= cc ? "세로 줄무늬" : "가로 줄무늬";
      const wAt = (fy) => { const y = y0 + Math.round(bh * fy); let a = -1, b = -1; for (let x = x0; x <= x1; x++) if (lab[y * W + x] === k) { if (a < 0) a = x; b = x; } return a < 0 ? 0 : b - a + 1; };
      const wt = wAt(0.1), wb = wAt(0.9);
      if (fill > 0.35 && fill < 0.7 && (wt < wb * 0.3 || wb < wt * 0.3)) return "세모";
      if (fill > 0.9) return "네모";
      if (fill > 0.6 && Math.abs(bw - bh) / Math.max(bw, bh) < 0.2) return "원";
      if (fill > 0.38 && fill <= 0.62) return "세모";
      return "도형";
    };
    const names = order.map((k) => shape(k)), fillA = order.map(() => null), behind = order.map(() => new Set()), bcnt = order.map(() => new Map());
    const bc = (j, l) => bcnt[j].set(l, (bcnt[j].get(l) || 0) + 1);
    const hull = (k) => {
      const pts = [];
      for (let y = 0; y < H; y++) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (lab[y * W + x] === k) { if (a < 0) a = x; b = x; } if (a >= 0) { pts.push([a, y]); if (b !== a) pts.push([b, y]); } }
      pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
      for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
      for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
      return lo.slice(0, -1).concat(up.slice(0, -1));
    };
    order.forEach((k, j) => {
      const nmj = names[j], f = new Uint8Array(N); let any = false;
      if (/원/.test(nmj)) {
        // 원: 바깥 테두리(배경과 맞닿은 점)로 원을 맞춰 가려진 부분까지 둥글게 채운다
        let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0, m = 0;
        for (let i = W; i < N - W; i++) { if (lab[i] !== k) continue; if (lab[i - 1] !== bg && lab[i + 1] !== bg && lab[i - W] !== bg && lab[i + W] !== bg) continue; const x = i % W, y = (i / W) | 0, z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z; m++; }
        if (m > 20) {
          // 최소제곱 원 맞추기: x² + y² + Dx + Ey + F = 0
          const M = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, m]], R = [-sxz, -syz, -sz];
          const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
          const D0 = det(M); if (Math.abs(D0) > 1e-9) {
            const col = (c) => M.map((r, ri) => r.map((v, ci) => (ci === c ? R[ri] : v)));
            const D = det(col(0)) / D0, E = det(col(1)) / D0, F = det(col(2)) / D0, cx0 = -D / 2, cy0 = -E / 2, rad = Math.sqrt(Math.max(0, cx0 * cx0 + cy0 * cy0 - F));
            for (let y = Math.max(0, cy0 - rad | 0); y < Math.min(H, cy0 + rad + 1); y++) for (let x = Math.max(0, cx0 - rad | 0); x < Math.min(W, cx0 + rad + 1); x++) {
              const i = y * W + x; if ((x - cx0) ** 2 + (y - cy0) ** 2 <= rad * rad && lab[i] !== k && lab[i] !== bg) { f[i] = 1; any = true; bc(j, lab[i]); }
            }
          }
        }
      } else if (/세모|네모/.test(nmj)) {
        const h = hull(k); if (h.length < 3) return;
        const c = mk(), g = c.getContext("2d"); g.fillStyle = "#fff"; g.beginPath(); h.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill();
        const m = g.getImageData(0, 0, W, H).data;
        for (let i = 0; i < N; i++) if (m[i * 4 + 3] > 128 && lab[i] !== k && lab[i] !== bg) { f[i] = 1; any = true; bc(j, lab[i]); }
      } else if (/줄무늬/.test(nmj)) {
        // 줄무늬: 보이는 줄들의 공통 시작 · 끝 높이까지, 다른 요소에 가려진 부분만 이어 그린다
        const vert = /세로/.test(nmj), L1 = vert ? W : H, L2 = vert ? H : W, at = (u, v) => (vert ? v * W + u : u * W + v);
        const firsts = [], lasts = [], has = new Uint8Array(L1);
        for (let u = 0; u < L1; u++) { let a = -1, b = -1; for (let v = 0; v < L2; v++) if (lab[at(u, v)] === k) { if (a < 0) a = v; b = v; } if (a >= 0) { has[u] = 1; firsts.push(a); lasts.push(b); } }
        firsts.sort((p, q) => p - q); lasts.sort((p, q) => p - q);
        const s0 = firsts[(firsts.length * 0.2) | 0] || 0, s1 = lasts[(lasts.length * 0.8) | 0] || L2 - 1;
        for (let u = 0; u < L1; u++) if (has[u]) for (let v = s0; v <= s1; v++) { const q = at(u, v); if (lab[q] !== k && lab[q] !== bg) { f[q] = 1; any = true; bc(j, lab[q]); } }
      }
      // 채울 곳이 지나치게 크면(모양을 잘못 짐작한 것) 채우지 않는다 — 앞에 있는 요소를 뒤로 보내는 실수 방지
      if (any) { let fn = 0; for (let i = 0; i < N; i++) if (f[i]) fn++; if (fn > cnt[k] * (/줄무늬/.test(nmj) ? 1.5 : 0.45)) { any = false; bcnt[j].clear(); } }
      if (any) fillA[j] = f;
    });
    // 가림 관계는 많이 겹친 쪽만 믿는다 (테두리 몇 점 때문에 앞뒤가 꼬이지 않게)
    order.forEach((k, j) => { for (const [l, c] of bcnt[j]) { const o = order.indexOf(l), rev = o >= 0 ? (bcnt[o].get(k) || 0) : 0; if (c > Math.max(60, N * 0.0005) && c > rev * 3) behind[j].add(l); } });
    // 쌓는 순서: 가려져 있던 요소가 아래로 (가린 요소보다 먼저)
    const idx = order.map((_, j) => j), placed = [];
    while (idx.length) {
      // j가 다른 요소 o 뒤에 있어야 하면(o가 j를 가림) j를 먼저 — 가림 관계가 없으면 넓은 것부터
      const pick = idx.find((j) => !idx.some((o) => o !== j && behind[o].has(order[j]))) ?? idx[0];
      placed.push(pick); idx.splice(idx.indexOf(pick), 1);
    }
    // (먼저 뽑힌 것 = 아무도 가리지 않는 맨 뒤 요소)
    const draw = (j) => {
      const k = order[j], c = mk(), g = c.getContext("2d"), id = g.getImageData(0, 0, W, H), d = id.data, a = A[j], f = fillA[j], col = pal[k].c;
      const own = []; if (f) for (let i = W + 1; i < N - W - 1 && own.length < 20000; i += 7) if (lab[i] === k && lab[i - 1] === k && lab[i + 1] === k && lab[i - W] === k && lab[i + W] === k) own.push(i); // 테두리 말고 속 픽셀만
      // 가려졌던 곳은 그 요소의 질감을 이어 쓰도록, 같은 줄의 가장 가까운 자기 픽셀 색을 빌린다 (없으면 평균색)
      for (let i = 0; i < N; i++) {
        const o = i * 4;
        if (a[i] && lab[i] === k) { d[o] = px[o]; d[o + 1] = px[o + 1]; d[o + 2] = px[o + 2]; d[o + 3] = 255; }
        else if (a[i]) { d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = a[i]; }
        else if (f && f[i]) {
          // 가려졌던 곳: 그 요소에서 아무 픽셀이나 빌려 질감이 이어지게 (줄 모양 얼룩 없이)
          const so = own.length ? own[(Math.random() * own.length) | 0] * 4 : -1;
          // 평균색 75% + 빌린 질감 25% — 얼룩 없이 은은하게 이어지게
          d[o] = so >= 0 ? col[0] * 0.75 + px[so] * 0.25 : col[0]; d[o + 1] = so >= 0 ? col[1] * 0.75 + px[so + 1] * 0.25 : col[1]; d[o + 2] = so >= 0 ? col[2] * 0.75 + px[so + 2] * 0.25 : col[2]; d[o + 3] = 255;
        }
      }
      g.putImageData(id, 0, 0); return c;
    };
    // 배경: 화면 전체를 배경색으로 채우고, 배경 질감은 배경색에 가까운 곳에만 남긴다 (요소 테두리 잔상 없이)
    const bgLayer = () => {
      const c = mk(), g = c.getContext("2d"), id = g.getImageData(0, 0, W, H), d = id.data;
      for (let i = 0; i < N; i++) { const o = i * 4, p = [px[o], px[o + 1], px[o + 2]], near = lab[i] === bg && d2(p, bgc) < 18 * 18; d[o] = near ? p[0] : bgc[0]; d[o + 1] = near ? p[1] : bgc[1]; d[o + 2] = near ? p[2] : bgc[2]; d[o + 3] = 255; }
      g.putImageData(id, 0, 0); return c;
    };
    const named = {}; const nm = (j) => { const b = names[j] + " · " + cname(pal[order[j]].c); named[b] = (named[b] || 0) + 1; return b + (named[b] > 1 ? " " + named[b] : ""); };
    const out = [{ name: "배경 · " + cname(bgc), data: bgLayer().toDataURL("image/png"), share: cnt[bg] / N }];
    for (const j of placed) out.push({ name: nm(j), data: draw(j).toDataURL("image/png"), share: cnt[order[j]] / N, filled: !!fillA[j] });
    return { w: W, h: H, layers: out };
  };
})();
