/* 쉼터 — 잠깐 쉬는 공간: 미니게임(컨베이어 상자 받기) · 5분 스트레칭 · 팀 최고 점수 */
/* global dialogBox, closeDialog, esc, call, toast, ACT, TM */
(function () {
  const best = () => { try { return Number(localStorage.getItem("hfRestBest") || 0); } catch { return 0; } };
  const setBest = (n) => { try { localStorage.setItem("hfRestBest", String(n)); } catch {} };

  function openRest() {
    const m = dialogBox(
      '<div class="rest"><div class="rest-h"><div><span class="nen">BREAK ROOM</span><h2>☕ 쉼터</h2><p class="muted">잠깐 머리 식히고 가요. 작업은 뒤에서 계속 돌아가요.</p></div><button class="btn ghost" id="rsX">닫기</button></div>' +
      '<div class="rest-cards">' +
      '<button class="rest-card" data-r="game"><span class="rc-ic">📦</span><b>상자 받기</b><small>컨베이어에서 떨어지는 상자를 카트로 받아요 · 60초</small><em>내 최고 ' + best() + "점</em></button>" +
      '<button class="rest-card" data-r="stretch"><span class="rc-ic">🧘</span><b>5분 스트레칭</b><small>목 · 어깨 · 손목 · 눈 — 따라만 하면 돼요</small><em>타이머</em></button>' +
      '<button class="rest-card" data-r="breath"><span class="rc-ic">🌙</span><b>1분 숨 고르기</b><small>원이 커지면 들이쉬고, 작아지면 내쉬어요</small><em>호흡</em></button>' +
      '</div><div class="rest-stage" id="rsStage"></div></div>', "wide");
    m.querySelector("#rsX").onclick = () => { stopAll(); closeDialog(); };
    m.querySelectorAll(".rest-card").forEach((b) => (b.onclick = () => { stopAll(); m.querySelectorAll(".rest-card").forEach((x) => x.classList.toggle("on", x === b)); ({ game, stretch, breath })[b.dataset.r](m.querySelector("#rsStage")); }));
  }
  let stopFns = [];
  const stopAll = () => { stopFns.forEach((f) => { try { f(); } catch {} }); stopFns = []; };

  // ---------- 상자 받기 ----------
  function game(stage) {
    stage.innerHTML = '<div class="rg"><canvas id="rgC" width="720" height="400"></canvas><div class="rg-hud"><span id="rgS">0점</span><span id="rgT">60초</span></div><div class="rg-tip">← → 또는 마우스로 카트를 움직여요 · 🎁 금색 상자 3점 · 💣 폭탄은 피하기</div></div>';
    const cv = stage.querySelector("#rgC"), ctx = cv.getContext("2d"), W = cv.width, H = cv.height;
    let cart = W / 2, score = 0, left = 60, items = [], last = performance.now(), spawn = 0, alive = true, keys = {}, combo = 0, pops = [];
    const kd = (e) => { if (["ArrowLeft", "ArrowRight", "a", "d"].includes(e.key)) { keys[e.key] = true; e.preventDefault(); } };
    const ku = (e) => { keys[e.key] = false; };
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
  window.openRest = openRest;
  Object.assign(ACT, { restOpen: () => openRest() });
})();
