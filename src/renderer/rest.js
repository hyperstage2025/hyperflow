/* 쉼터 — 잠깐 쉬는 공간: 미니게임(컨베이어 상자 받기) · 5분 스트레칭 · 팀 최고 점수 */
/* global dialogBox, closeDialog, esc, call, toast, ACT, TM */
(function () {
  const best = () => { try { return Number(localStorage.getItem("hfRestBest") || 0); } catch { return 0; } };
  const setBest = (n) => { try { localStorage.setItem("hfRestBest", String(n)); } catch {} };

  const bestOf = (k) => { try { return Number(localStorage.getItem("hfRest_" + k) || 0); } catch { return 0; } };
  const setBestOf = (k, n) => { try { localStorage.setItem("hfRest_" + k, String(n)); } catch {} };
  const card = (k, ic, t, sub, tag) => '<button class="rest-card" data-r="' + k + '"><span class="rc-ic">' + ic + "</span><b>" + t + "</b><small>" + sub + "</small><em>" + (tag || (k === "game" ? "내 최고 " + best() + "점" : "내 최고 " + bestOf(k) + "점")) + "</em></button>";
  function openRest() {
    const m = dialogBox(
      '<div class="rest"><div class="rest-h"><div><span class="nen">BREAK ROOM</span><h2>☕ 쉼터</h2><p class="muted">잠깐 머리 식히고 가요. 작업은 뒤에서 계속 돌아가요. 게임은 공장 안 오락실 게임기 앞에서 할 수 있어요 🕹️</p></div><button class="btn ghost" id="rsX">닫기</button></div>' +
      '<div class="rest-cards">' +
      card("stretch", "🧘", "5분 스트레칭", "목 · 어깨 · 손목 · 눈 — 따라만 하면 돼요", "타이머") +
      card("breath", "🌙", "1분 숨 고르기", "원이 커지면 들이쉬고, 작아지면 내쉬어요", "호흡") +
      '</div><div class="rest-stage" id="rsStage"></div></div>', "wide");
    m.querySelector("#rsX").onclick = () => { stopAll(); closeDialog(); };
    m.querySelectorAll(".rest-card").forEach((b) => (b.onclick = () => { stopAll(); m.querySelectorAll(".rest-card").forEach((x) => x.classList.toggle("on", x === b)); ({ game, stretch, breath, shooter, blocks, volley })[b.dataset.r](m.querySelector("#rsStage")); }));
  }
  let stopFns = [];
  const stopAll = () => { stopFns.forEach((f) => { try { f(); } catch {} }); stopFns = []; };

  // ---------- 상자 받기 ----------
  function game(stage) {
    stage.innerHTML = '<div class="rg"><canvas id="rgC" width="720" height="400"></canvas><div class="rg-hud"><span id="rgS">0점</span><span id="rgT">60초</span></div><div class="rg-tip">A D 또는 마우스로 카트를 움직여요 · 🎁 금색 상자 3점 · 💣 폭탄은 피하기</div></div>';
    const cv = stage.querySelector("#rgC"), ctx = cv.getContext("2d"), W = cv.width, H = cv.height;
    let cart = W / 2, score = 0, left = 60, items = [], last = performance.now(), spawn = 0, alive = true, keys = {}, combo = 0, pops = [];
    const km = (e) => (e.code === "KeyA" ? "a" : e.code === "KeyD" ? "d" : e.key);
    const kd = (e) => { const n = km(e); if (["ArrowLeft", "ArrowRight", "a", "d"].includes(n)) { keys[n] = true; e.preventDefault(); } };
    const ku = (e) => { keys[km(e)] = false; };
    const mv = (e) => { const r = cv.getBoundingClientRect(); cart = ((e.clientX - r.left) / r.width) * W; };
    window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); cv.addEventListener("pointermove", mv);
    stopFns.push(() => { alive = false; window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); });
    const box = (x, y, c, s) => { ctx.fillStyle = c; ctx.fillRect(x - s / 2, y - s / 2, s, s); ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillRect(x - 3, y - s / 2, 6, s); ctx.fillRect(x - s / 2, y - 3, s, 6); };
    function frame(t) {
      if (!alive) return;
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      left -= dt; if (left <= 0) return end();
      if (keys.ArrowLeft || keys.a) cart -= 520 * dt; if (keys.ArrowRight || keys.d) cart += 520 * dt;
      cart = Math.max(50, Math.min(W - 50, cart));
      spawn -= dt; const speed = 1 + (60 - left) / 40;
      if (spawn <= 0) { spawn = 0.55 / speed; const r = Math.random(); items.push({ x: 40 + Math.random() * (W - 80), y: 40, v: (120 + Math.random() * 80) * speed, k: r < 0.12 ? "bomb" : r < 0.27 ? "gold" : "box", s: 26 + Math.random() * 8 }); }
      // 그리기
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#151a3a"); g.addColorStop(1, "#0b0d1f"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#2a2f5a"; ctx.fillRect(0, 22, W, 14); ctx.fillStyle = "#3b4280"; for (let x = (t / 8) % 28 - 28; x < W; x += 28) ctx.fillRect(x, 22, 14, 14);
      for (const it of items) {
        it.y += it.v * dt;
        if (it.k === "bomb") { ctx.fillStyle = "#222"; ctx.beginPath(); ctx.arc(it.x, it.y, it.s / 2, 0, 7); ctx.fill(); ctx.fillStyle = "#ff5a3d"; ctx.fillRect(it.x - 2, it.y - it.s / 2 - 8, 4, 8); }
        else box(it.x, it.y, it.k === "gold" ? "#ffcf4a" : ["#ff8fb1", "#7fd3ff", "#9dff9a"][Math.floor(it.x) % 3], it.s);
        if (it.y > H - 58 && it.y < H - 30 && Math.abs(it.x - cart) < 52) {
          it.dead = true;
          if (it.k === "bomb") { score = Math.max(0, score - 5); combo = 0; pops.push({ x: it.x, y: it.y, t: "-5", c: "#ff7a6a", a: 1 }); }
          else { combo++; const p = (it.k === "gold" ? 3 : 1) + (combo >= 5 ? 1 : 0); score += p; pops.push({ x: it.x, y: it.y, t: "+" + p + (combo >= 5 ? " 콤보!" : ""), c: it.k === "gold" ? "#ffd25a" : "#c9f7ff", a: 1 }); }
        } else if (it.y > H + 30) { it.dead = true; if (it.k !== "bomb") combo = 0; }
      }
      items = items.filter((x) => !x.dead);
      ctx.fillStyle = "#e8eaf4"; ctx.fillRect(cart - 50, H - 44, 100, 18); ctx.fillStyle = "#8e96c8"; ctx.fillRect(cart - 50, H - 30, 100, 6);
      ctx.fillStyle = "#2b2f52"; ctx.beginPath(); ctx.arc(cart - 32, H - 20, 8, 0, 7); ctx.arc(cart + 32, H - 20, 8, 0, 7); ctx.fill();
      ctx.font = "bold 16px Pretendard, sans-serif"; ctx.textAlign = "center";
      for (const p of pops) { p.y -= 40 * dt; p.a -= dt * 1.2; ctx.globalAlpha = Math.max(0, p.a); ctx.fillStyle = p.c; ctx.fillText(p.t, p.x, p.y); } ctx.globalAlpha = 1; pops = pops.filter((p) => p.a > 0);
      stage.querySelector("#rgS").textContent = score + "점" + (combo >= 5 ? " · 콤보 " + combo : ""); stage.querySelector("#rgT").textContent = Math.ceil(left) + "초";
      requestAnimationFrame(frame);
    }
    function end() {
      alive = false; const b = best(), nb = score > b; if (nb) setBest(score);
      stage.querySelector(".rg").insertAdjacentHTML("beforeend", '<div class="rg-end"><b>' + score + "점</b><span>" + (nb ? "🎉 내 최고 기록!" : "내 최고 " + b + "점") + '</span><div class="row"><button class="btn" data-x="again">한 판 더</button>' + (window.TM && TM.me ? '<button class="btn primary" data-x="brag">팀에 자랑하기</button>' : "") + "</div></div>");
      stage.querySelector('[data-x="again"]').onclick = () => { stopAll(); game(stage); };
      const br = stage.querySelector('[data-x="brag"]'); if (br) br.onclick = () => { call("team:send", { t: "msg", to: "all", text: "🕹️ 쉼터 '상자 받기'에서 " + score + "점 받았어요! 도전하실 분?" }).then(() => toast("팀 전체방에 올렸어요.")).catch(() => {}); };
    }
    requestAnimationFrame((t) => { last = t; frame(t); });
  }

  // ---------- 5분 스트레칭 ----------
  function stretch(stage) {
    const steps = [["🙆", "목 옆으로 늘리기", "오른손으로 머리를 살짝 당겨 15초, 반대쪽도"], ["🤷", "어깨 으쓱 · 돌리기", "어깨를 귀까지 올렸다 툭 — 뒤로 크게 10번"], ["🙌", "깍지 끼고 위로", "손바닥이 하늘을 보게 쭉 — 숨 크게"], ["✋", "손목 풀기", "손가락을 몸 쪽으로 당겨 10초씩 양손"], ["👀", "20-20-20 눈 쉬기", "6m 먼 곳을 20초 바라보기 · 눈 천천히 깜빡"], ["🧍", "일어나서 허리 펴기", "손을 허리에 대고 뒤로 살짝 — 물 한 잔!"]];
    let i = 0, left = 50, alive = true;
    const draw = () => { const s = steps[i]; stage.innerHTML = '<div class="rs"><div class="rs-emo">' + s[0] + '</div><b>' + esc(s[1]) + "</b><p>" + esc(s[2]) + '</p><div class="rs-bar"><i style="width:' + (100 - (left / 50) * 100) + '%"></i></div><small>' + (i + 1) + " / " + steps.length + " · " + left + "초</small></div>"; };
    draw();
    const iv = setInterval(() => { if (!alive) return; left--; if (left <= 0) { i++; left = 50; try { if (window.chimeT) chimeT([660, 880]); } catch {} if (i >= steps.length) { clearInterval(iv); stage.innerHTML = '<div class="rs"><div class="rs-emo">✨</div><b>다 했어요! 개운하죠?</b><p>다시 힘내서 가 봐요.</p></div>'; return; } } draw(); }, 1000);
    stopFns.push(() => { alive = false; clearInterval(iv); });
  }
  // ---------- 1분 숨 고르기 ----------
  function breath(stage) {
    stage.innerHTML = '<div class="rb"><div class="rb-c"></div><b id="rbT">들이쉬고…</b><small id="rbN">60초</small></div>';
    let n = 60; const t = stage.querySelector("#rbT"), c = stage.querySelector(".rb-c");
    const iv = setInterval(() => { n--; stage.querySelector("#rbN").textContent = n + "초"; const ph = (60 - n) % 8; t.textContent = ph < 4 ? "들이쉬고…" : "내쉬고…"; c.classList.toggle("in", ph < 4); if (n <= 0) { clearInterval(iv); t.textContent = "좋아요. 다시 시작해 볼까요?"; } }, 1000);
    c.classList.add("in");
    stopFns.push(() => clearInterval(iv));
  }

  // ---------- 공통: 키 입력 · 끝 화면 ----------
  function keyset() {
    // W A S D (한글 입력 상태여도 자판 위치로) = 방향, Space = 행동. 방향키도 그대로 된다
    const WASD = { KeyW: "ArrowUp", KeyA: "ArrowLeft", KeyS: "ArrowDown", KeyD: "ArrowRight", Space: " " };
    const nm = (e) => WASD[e.code] || e.key;
    const k = {}; const d = (e) => { const n = nm(e); if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(n)) { e.preventDefault(); if (!k[n]) k["tap" + n] = true; k[n] = true; } };
    const u = (e) => { k[nm(e)] = false; };
    window.addEventListener("keydown", d, true); window.addEventListener("keyup", u, true);
    stopFns.push(() => { window.removeEventListener("keydown", d, true); window.removeEventListener("keyup", u, true); });
    k.tap = (n) => { const v = k["tap" + n]; k["tap" + n] = false; return v; };
    return k;
  }
  function endScreen(stage, key, score, again, label) {
    const b = bestOf(key), nb = score > b; if (nb) setBestOf(key, score);
    stage.querySelector(".rg").insertAdjacentHTML("beforeend", '<div class="rg-end"><b>' + (label || score + "점") + "</b><span>" + (nb ? "🎉 내 최고 기록!" : "내 최고 " + b + "점") + '</span><div class="row"><button class="btn" data-x="again">한 판 더</button>' + (window.TM && TM.me ? '<button class="btn primary" data-x="brag">팀에 자랑하기</button>' : "") + "</div></div>");
    stage.querySelector('[data-x="again"]').onclick = () => { stopAll(); again(stage); };
    const br = stage.querySelector('[data-x="brag"]'); if (br) br.onclick = () => { const n = { shooter: "스페이스 슈터", blocks: "블록 쌓기", volley: "점프 배구" }[key]; call("team:send", { t: "msg", to: "all", text: "🕹️ 쉼터 '" + n + "'에서 " + (label || score + "점") + "! 도전하실 분?" }).then(() => toast("팀 전체방에 올렸어요.")).catch(() => {}); };
  }
  function shell(stage, tip, w, h) {
    stage.innerHTML = '<div class="rg"><canvas id="rgC" width="' + (w || 720) + '" height="' + (h || 400) + '" tabindex="0"></canvas><div class="rg-tip">' + tip + "</div></div>";
    const cv = stage.querySelector("#rgC"); cv.focus(); return cv;
  }
  const loop = (fn) => { let alive = true, last = performance.now(); stopFns.push(() => (alive = false)); const f = (t) => { if (!alive) return; const dt = Math.min(0.04, (t - last) / 1000); last = t; if (fn(dt, t) !== false) requestAnimationFrame(f); }; requestAnimationFrame(f); };

  // ---------- 🚀 스페이스 슈터 (오락실 편대 슈팅) ----------
  function shooter(stage) {
    const cv = shell(stage, "A D 이동 · Space 발사 · 편대가 내려오며 급강하해요"), ctx = cv.getContext("2d"), W = cv.width, H = cv.height, k = keyset();
    const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.6 + 0.4 }));
    let px = W / 2, shots = [], bombs = [], foes = [], wave = 0, score = 0, lives = 3, cool = 0, inv = 0, boom = [], fx = 0;
    const spawn = () => { wave++; foes = []; const cols = 8, rows = 3 + Math.min(2, Math.floor(wave / 2)); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) foes.push({ hx: 120 + c * 62, hy: 60 + r * 38, x: 120 + c * 62, y: -40 - r * 30, t: Math.random() * 6, dive: 0, kind: r === 0 ? 2 : r < 2 ? 1 : 0 }); };
    spawn();
    const ship = (x, y, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x + 12, y + 10); ctx.lineTo(x + 4, y + 6); ctx.lineTo(x, y + 12); ctx.lineTo(x - 4, y + 6); ctx.lineTo(x - 12, y + 10); ctx.closePath(); ctx.fill(); ctx.fillStyle = "#ff5a7a"; ctx.fillRect(x - 2, y - 4, 4, 6); };
    const bug = (f) => { const c = ["#7fd3ff", "#b48cff", "#ffd25a"][f.kind], w = Math.sin(fx * 8 + f.t) > 0 ? 10 : 6; ctx.fillStyle = c; ctx.fillRect(f.x - 6, f.y - 6, 12, 12); ctx.fillRect(f.x - 6 - w, f.y - 2, w, 8); ctx.fillRect(f.x + 6, f.y - 2, w, 8); ctx.fillStyle = "#0b0d1f"; ctx.fillRect(f.x - 4, f.y - 3, 3, 3); ctx.fillRect(f.x + 1, f.y - 3, 3, 3); };
    loop((dt) => {
      fx += dt;
      if (k.ArrowLeft) px -= 330 * dt; if (k.ArrowRight) px += 330 * dt; px = Math.max(20, Math.min(W - 20, px));
      cool -= dt; if ((k[" "] || k.z || k.Z) && cool <= 0 && shots.length < 3) { shots.push({ x: px, y: H - 44 }); cool = 0.22; }
      ctx.fillStyle = "#070814"; ctx.fillRect(0, 0, W, H);
      for (const s0 of stars) { s0.y += s0.s * 40 * dt; if (s0.y > H) s0.y = 0; ctx.fillStyle = "rgba(255,255,255," + (0.3 + s0.s / 3) + ")"; ctx.fillRect(s0.x, s0.y, s0.s, s0.s); }
      for (const f of foes) {
        f.hx += Math.sin(fx * 0.8) * 20 * dt;
        if (!f.dive && Math.random() < 0.0016 * (1 + wave * 0.3)) f.dive = 1;
        if (f.dive) { f.y += (150 + wave * 15) * dt; f.x += Math.sin(f.y / 40 + f.t) * 160 * dt; if (Math.random() < 0.012) bombs.push({ x: f.x, y: f.y }); if (f.y > H + 20) { f.dive = 0; f.y = -30; } }
        else { f.x += (f.hx - f.x) * Math.min(1, dt * 3); f.y += (f.hy - f.y) * Math.min(1, dt * 2); if (Math.random() < 0.0008 * wave) bombs.push({ x: f.x, y: f.y }); }
        bug(f);
      }
      for (const b of shots) { b.y -= 520 * dt; ctx.fillStyle = "#fff6a8"; ctx.fillRect(b.x - 1.5, b.y - 8, 3, 10); for (const f of foes) if (!f.dead && Math.abs(f.x - b.x) < 14 && Math.abs(f.y - b.y) < 12) { f.dead = true; b.y = -99; score += (f.dive ? 2 : 1) * [50, 80, 150][f.kind]; boom.push({ x: f.x, y: f.y, a: 1 }); } }
      shots = shots.filter((b) => b.y > -20); foes = foes.filter((f) => !f.dead);
      for (const b of bombs) { b.y += 230 * dt; ctx.fillStyle = "#ff7a5a"; ctx.fillRect(b.x - 2, b.y - 4, 4, 8); if (inv <= 0 && Math.abs(b.x - px) < 12 && Math.abs(b.y - (H - 40)) < 14) { b.y = H + 99; lives--; inv = 1.6; boom.push({ x: px, y: H - 40, a: 1.4 }); } }
      bombs = bombs.filter((b) => b.y < H + 10);
      for (const f of foes) if (inv <= 0 && f.dive && Math.abs(f.x - px) < 16 && Math.abs(f.y - (H - 40)) < 16) { f.dead = true; lives--; inv = 1.6; boom.push({ x: px, y: H - 40, a: 1.4 }); }
      foes = foes.filter((f) => !f.dead);
      for (const b of boom) { b.a -= dt * 1.6; ctx.strokeStyle = "rgba(255,200,90," + Math.max(0, b.a) + ")"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.x, b.y, (1.5 - b.a) * 22, 0, 7); ctx.stroke(); } boom = boom.filter((b) => b.a > 0);
      inv -= dt; if (inv <= 0 || Math.floor(inv * 10) % 2) ship(px, H - 40, "#e8f0ff");
      ctx.fillStyle = "#fff"; ctx.font = "bold 15px Pretendard, sans-serif"; ctx.textAlign = "left"; ctx.fillText("SCORE " + score, 14, 22); ctx.textAlign = "right"; ctx.fillText("WAVE " + wave + "   " + "▲".repeat(Math.max(0, lives)), W - 14, 22);
      if (!foes.length) spawn();
      if (lives <= 0) { endScreen(stage, "shooter", score, shooter); return false; }
    });
  }

  // ---------- 🧱 블록 쌓기 (떨어지는 블록 맞추기) ----------
  function blocks(stage) {
    const cv = shell(stage, "A D 이동 · W 돌리기 · S 빨리 · Space 바로 내리기", 720, 440), ctx = cv.getContext("2d"), k = keyset();
    const C = 10, R = 20, S = 20, ox = 260, oy = 20;
    const P = [[[1, 1, 1, 1]], [[1, 1], [1, 1]], [[0, 1, 0], [1, 1, 1]], [[1, 0, 0], [1, 1, 1]], [[0, 0, 1], [1, 1, 1]], [[1, 1, 0], [0, 1, 1]], [[0, 1, 1], [1, 1, 0]]];
    const COL = ["#7fd3ff", "#ffd25a", "#b48cff", "#6f8bff", "#ffa25a", "#ff6f8f", "#7dffa0"];
    const grid = Array.from({ length: R }, () => Array(C).fill(0));
    let cur, nx, score = 0, lines = 0, fall = 0, das = 0, over = false;
    const newP = () => { const i = nx != null ? nx : Math.floor(Math.random() * 7); nx = Math.floor(Math.random() * 7); cur = { m: P[i].map((r) => r.slice()), c: i + 1, x: 3, y: 0 }; if (hit(cur.m, cur.x, cur.y)) over = true; };
    const hit = (m, x, y) => m.some((r, j) => r.some((v, i) => v && (x + i < 0 || x + i >= C || y + j >= R || (y + j >= 0 && grid[y + j][x + i]))));
    const rot = (m) => m[0].map((_, i) => m.map((r) => r[i]).reverse());
    const lock = () => { cur.m.forEach((r, j) => r.forEach((v, i) => { if (v && cur.y + j >= 0) grid[cur.y + j][cur.x + i] = cur.c; })); let n = 0; for (let y = R - 1; y >= 0; y--) if (grid[y].every(Boolean)) { grid.splice(y, 1); grid.unshift(Array(C).fill(0)); n++; y++; } lines += n; score += [0, 100, 300, 500, 800][n] * (1 + Math.floor(lines / 10)); newP(); };
    const cell = (x, y, c, a) => { ctx.globalAlpha = a || 1; ctx.fillStyle = COL[c - 1]; ctx.fillRect(x + 1, y + 1, S - 2, S - 2); ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fillRect(x + 1, y + 1, S - 2, 4); ctx.globalAlpha = 1; };
    newP();
    loop((dt) => {
      if (over) { endScreen(stage, "blocks", score, blocks, score + "점 · " + lines + "줄"); return false; }
      const lvl = 1 + Math.floor(lines / 10), spd = Math.max(0.08, 0.7 - lvl * 0.06);
      das -= dt;
      if (k.tap("ArrowLeft") || (k.ArrowLeft && das <= 0)) { if (!hit(cur.m, cur.x - 1, cur.y)) cur.x--; das = 0.12; }
      if (k.tap("ArrowRight") || (k.ArrowRight && das <= 0)) { if (!hit(cur.m, cur.x + 1, cur.y)) cur.x++; das = 0.12; }
      if (k.tap("ArrowUp")) { const r = rot(cur.m); for (const dx of [0, -1, 1, -2, 2]) if (!hit(r, cur.x + dx, cur.y)) { cur.m = r; cur.x += dx; break; } }
      if (k.tap(" ")) { while (!hit(cur.m, cur.x, cur.y + 1)) { cur.y++; score += 2; } lock(); }
      fall += dt * (k.ArrowDown ? 12 : 1);
      if (fall >= spd) { fall = 0; if (!hit(cur.m, cur.x, cur.y + 1)) cur.y++; else lock(); }
      ctx.fillStyle = "#0b0d1f"; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = "#141838"; ctx.fillRect(ox - 4, oy - 4, C * S + 8, R * S + 8);
      ctx.strokeStyle = "rgba(255,255,255,.04)"; for (let i = 0; i <= C; i++) { ctx.beginPath(); ctx.moveTo(ox + i * S, oy); ctx.lineTo(ox + i * S, oy + R * S); ctx.stroke(); }
      grid.forEach((r, y) => r.forEach((v, x) => v && cell(ox + x * S, oy + y * S, v)));
      let gy = cur.y; while (!hit(cur.m, cur.x, gy + 1)) gy++;
      cur.m.forEach((r, j) => r.forEach((v, i) => { if (v) { cell(ox + (cur.x + i) * S, oy + (gy + j) * S, cur.c, 0.18); if (cur.y + j >= 0) cell(ox + (cur.x + i) * S, oy + (cur.y + j) * S, cur.c); } }));
      ctx.fillStyle = "#e8eaf4"; ctx.font = "bold 15px Pretendard, sans-serif"; ctx.textAlign = "left";
      ctx.fillText("점수 " + score, ox + C * S + 30, oy + 20); ctx.fillText("줄 " + lines, ox + C * S + 30, oy + 46); ctx.fillText("레벨 " + lvl, ox + C * S + 30, oy + 72); ctx.fillText("다음", ox + C * S + 30, oy + 112);
      P[nx].forEach((r, j) => r.forEach((v, i) => v && cell(ox + C * S + 30 + i * S, oy + 124 + j * S, nx + 1)));
    });
  }

  // ---------- 🏐 점프 배구 (둘이 공 넘기기) ----------
  // 공장 친구 4명(블루 · 민트 · 코랄 · 레몬) 중 내 선수를 골라 컴퓨터 친구와 한 판
  const VCH = [["sora", "블루", "#6f8bff"], ["jihyun", "민트", "#5fd6c2"], ["suho", "코랄", "#ff8a7a"], ["yeojin", "레몬", "#ffd25a"]];
  const charImg = (id, mood) => { const im = new Image(); let svg = (window.charSvg ? charSvg(id, mood) : ""); svg = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="136" '); im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); return im; };
  function volley(stage) {
    stage.innerHTML = '<div class="vpick"><b>내 선수를 골라요</b><div class="vpk">' + VCH.map(([id, n]) => '<button data-v="' + id + '">' + (window.charSvg ? charSvg(id, "happy") : "") + "<span>" + n + "</span></button>").join("") + "</div><small>상대는 남은 친구 중에서 컴퓨터가 골라요</small></div>";
    stage.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { const mine = b.dataset.v, others = VCH.filter((x) => x[0] !== mine); volleyPlay(stage, mine, others[Math.floor(Math.random() * others.length)][0]); }));
  }
  function volleyPlay(stage, myId, aiId) {
    const cv = shell(stage, "A D 움직이기 · W 점프 · 공중에서 Space 스매시 · 7점 먼저 이기면 승리"), ctx = cv.getContext("2d"), W = cv.width, H = cv.height, k = keyset();
    const ch = (id) => VCH.find((x) => x[0] === id);
    const img = { me: { idle: charImg(myId, "idle"), happy: charImg(myId, "happy") }, ai: { idle: charImg(aiId, "idle"), happy: charImg(aiId, "happy") } };
    const G = 900, FL = H - 40, NET = { x: W / 2, h: 120 }, R = 28, BR = 16;
    const me = { x: 160, y: FL, vy: 0, c: ch(myId)[2], im: img.me, joy: 0 }, ai = { x: W - 160, y: FL, vy: 0, c: ch(aiId)[2], im: img.ai, joy: 0 };
    let ball, sc = [0, 0], pause = 1, smash = 0, serve = 0, msg = "";
    const reset = (side) => { ball = { x: side ? W - 160 : 160, y: 120, vx: 0, vy: 0 }; pause = 1; };
    reset(0);
    const blob = (p, face) => {
      ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.beginPath(); ctx.ellipse(p.x, FL + 6, R * (p.y < FL ? 0.7 : 1), 6, 0, 0, 7); ctx.fill();
      const im = p.joy > 0 || p.y < FL - 4 ? p.im.happy : p.im.idle, w = 78, h = 88;
      ctx.save(); ctx.translate(p.x, p.y + 6); if (face < 0) ctx.scale(-1, 1); ctx.rotate(p.y < FL ? Math.sin(performance.now() / 90) * 0.08 : 0);
      if (im.complete && im.naturalWidth) ctx.drawImage(im, -w / 2, -h, w, h); else { ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(0, -R, R, 0, 7); ctx.fill(); }
      ctx.restore(); p.joy -= 1 / 60;
    };
    const jumpy = (p, left, right, jump, lo, hi, dt) => { if (left) p.x -= 300 * dt; if (right) p.x += 300 * dt; p.x = Math.max(lo + R, Math.min(hi - R, p.x)); if (jump && p.y >= FL) p.vy = -560; p.vy += G * dt; p.y += p.vy * dt; if (p.y > FL) { p.y = FL; p.vy = 0; } };
    const bounce = (p, power) => { const cx = p.x, cy = p.y - R, dx = ball.x - cx, dy = ball.y - cy, d = Math.hypot(dx, dy); if (d < R + BR && d > 0) { const nx = dx / d, ny = dy / d; ball.x = cx + nx * (R + BR); ball.y = cy + ny * (R + BR); const sp = Math.max(420, Math.hypot(ball.vx, ball.vy)); ball.vx = nx * sp + (p === me ? 60 : -60); ball.vy = Math.min(-280, ny * sp - 120); if (power) { ball.vx = (p === me ? 1 : -1) * 680; ball.vy = 260; } } };
    loop((dt) => {
      // 나
      jumpy(me, k.ArrowLeft, k.ArrowRight, k.ArrowUp, 0, NET.x - 4, dt);
      if (k.tap(" ") && me.y < FL - 20) smash = 0.25; smash -= dt;
      // 컴퓨터: 공이 오면 따라가고, 높이 맞춰 점프
      const tx = ball.x > NET.x ? ball.x + 10 : W - 170; const dx = tx - ai.x;
      jumpy(ai, dx < -8, dx > 8, ball.x > NET.x && Math.abs(ball.x - ai.x) < 60 && ball.y < FL - 150 && ball.vy > -50, NET.x + 4, W, dt * 0.92);
      if (pause > 0) { pause -= dt; } else {
        ball.vy += G * 0.55 * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt;
        if (ball.x < BR) { ball.x = BR; ball.vx = Math.abs(ball.vx); } if (ball.x > W - BR) { ball.x = W - BR; ball.vx = -Math.abs(ball.vx); } if (ball.y < BR) { ball.y = BR; ball.vy = Math.abs(ball.vy); }
        if (Math.abs(ball.x - NET.x) < BR + 4 && ball.y > FL - NET.h - BR) { if (ball.y < FL - NET.h) { ball.vy = -Math.abs(ball.vy); } else ball.vx = ball.x < NET.x ? -Math.abs(ball.vx) : Math.abs(ball.vx); }
        bounce(me, smash > 0); bounce(ai, ball.y < FL - 160 && Math.random() < 0.02);
        if (ball.y > FL - BR + 4) { const p = ball.x < NET.x ? 1 : 0; sc[p]++; (p ? ai : me).joy = 1.2; msg = p ? ch(aiId)[1] + " 득점" : ch(myId)[1] + " 득점!"; serve = p; reset(serve); setTimeout(() => (msg = ""), 900); }
      }
      // 그리기
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#6ec8ff"); g.addColorStop(1, "#c7ecff"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ffe0a3"; ctx.fillRect(0, FL, W, H - FL); ctx.fillStyle = "#f2c57a"; ctx.fillRect(0, FL, W, 4);
      ctx.fillStyle = "#fff"; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(100 + i * 180 + ((performance.now() / 80) % 720) * 0.1, 50 + (i % 2) * 24, 34, 12, 0, 0, 7); ctx.fill(); }
      ctx.fillStyle = "#5a4a7a"; ctx.fillRect(NET.x - 3, FL - NET.h, 6, NET.h); ctx.fillStyle = "#fff"; ctx.fillRect(NET.x - 5, FL - NET.h - 4, 10, 6);
      blob(me, 1); blob(ai, -1);
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ball.x, ball.y, BR, 0, 7); ctx.fill(); ctx.strokeStyle = "#ff8a5a"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ball.x, ball.y, BR - 5, performance.now() / 200, performance.now() / 200 + 2.2); ctx.stroke();
      ctx.fillStyle = "#2b2f52"; ctx.font = "bold 28px Pretendard, sans-serif"; ctx.textAlign = "center"; ctx.fillText(sc[0] + " : " + sc[1], W / 2, 40);
      ctx.font = "bold 14px Pretendard, sans-serif"; ctx.textAlign = "left"; ctx.fillStyle = "#22264a"; ctx.fillText("나 · " + ch(myId)[1], 16, 30); ctx.textAlign = "right"; ctx.fillStyle = "#22264a"; ctx.fillText(ch(aiId)[1] + " · 컴퓨터", W - 16, 30);
      if (msg) { ctx.font = "bold 22px Pretendard, sans-serif"; ctx.fillText(msg, W / 2, 80); }
      if (sc[0] >= 7 || sc[1] >= 7) { endScreen(stage, "volley", sc[0], (st) => volleyPlay(st, myId, aiId), sc[0] >= 7 ? "이겼어요! " + sc[0] + " : " + sc[1] : "아쉬워요 " + sc[0] + " : " + sc[1]); return false; }
    });
  }
  window.openRest = openRest;
  // 오락실 게임기 — 공장 안 게임기 앞에서 Enter: 그 게임만 바로 (오락기 화면처럼)
  const GAMES = { shooter: ["🚀", "스페이스 슈터", shooter], blocks: ["🧱", "블록 쌓기", blocks], volley: ["🏐", "점프 배구", volley], game: ["📦", "상자 받기", game] };
  window.ARCADE_GAMES = Object.fromEntries(Object.entries(GAMES).map(([k, v]) => [k, { ic: v[0], name: v[1], best: () => (k === "game" ? best() : bestOf(k)) }]));
  window.playArcade = function (key) {
    const g = GAMES[key]; if (!g) return;
    stopAll();
    const m = dialogBox('<div class="arc"><div class="arc-h"><span class="arc-tag">HYPER ♥ ARCADE</span><b>' + g[0] + " " + g[1] + '</b><span class="arc-best">최고 ' + (key === "game" ? best() : bestOf(key)) + '점</span><button class="arc-x" id="arcX" title="그만하기 (Esc)" aria-label="닫기">✕</button></div><div class="rest-stage arc-stage" id="arcStage"></div><div class="arc-k"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 움직이기 · <kbd>Space</kbd> 행동 · <kbd>Esc</kbd> 나가기</div></div>', "wide arcade");
    const close = () => { stopAll(); closeDialog(); document.removeEventListener("keydown", esc_, true); };
    const esc_ = (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } };
    document.addEventListener("keydown", esc_, true);
    m.querySelector("#arcX").onclick = close;
    g[2](m.querySelector("#arcStage"));
  };
  Object.assign(ACT, { restOpen: () => openRest() });
})();
