// 아트디렉터 작업 지시 — 사용자는 아트디렉터 한 명에게만 말하고, 팀이 역할대로 이어서 진행한 뒤 보고한다.
//   아트디렉터: 지시를 읽고 일을 나눈다 → 방향 기록 · 스타일 가이드
//   기획 담당:  장면 만들기 · 기존 장면 프롬프트 고치기
//   그리기 담당: 그릴 장면을 준비하고 사용자 승인을 기다린다 (승인 없이 절대 그리지 않는다)
//   검수 담당:  그림이 다 나오면 결과·오류를 확인해 보고한다
// 기록은 프로젝트의 04_generate/orders.json 에 남는다.
const fs = require("fs");
const path = require("path");

const FILE = "orders.json";
const ROLE_NAME = { direction: "AI 디렉터", planning: "기획 담당", generate: "생성 담당", review: "검수 담당" };
const now = () => new Date().toLocaleString("ko-KR", { hour12: false });
const newId = () => Math.random().toString(36).slice(2, 8);

const RULES = [
  "너는 공연·행사 영상 제작팀의 아트디렉터다. 사용자의 지시를 읽고 팀이 할 일을 나눈다.",
  "팀: 아트디렉터(방향·스타일 가이드), 기획 담당(장면 리스트·장면 프롬프트), 그리기 담당(이미지 생성 — 반드시 사용자 승인 후), 검수 담당(결과 확인·보고).",
  "답은 JSON 하나만 출력한다. 설명 문장, 코드 블록 표시 없이 JSON만.",
  "형식: {\"reply\":\"사용자에게 하는 짧은 답(한국어, 1~2문장, 존댓말, '사장님' 같은 호칭 금지)\",",
  " \"direction\":\"프로젝트 전체 방향으로 기록할 내용(한국어). 방향과 관계없는 지시면 빈 문자열\",",
  " \"bible\":\"keep | make | update\" (스타일 가이드이 없거나 스타일을 바꾸라는 지시면 make/update),",
  " \"bibleNote\":\"바이블을 만들 때 반영할 메모(한국어)\",",
  " \"scenes\":{\"add\":새로 만들 장면 수(없으면 0, 최대 12),\"note\":\"장면 기획 메모(한국어)\",\"replace\":기존 장면을 버리고 새 기획으로 다시 짜라는 뜻이면 true(이전 장면은 '이전 기획'으로 — 두 벌로 겹치지 않게)},",
  " \"rewrite\":기존 장면 프롬프트를 이번 지시에 맞게 고쳐야 하면 true,",
  " \"draw\":\"none | new | changed | all\" (그림을 만들어 보라는 뜻이면 new/changed/all, 아니면 none),",
  " \"ops\":[바로 처리할 정리 작업 목록, 없으면 []],",
  " \"sync\":기획·작업 설명이 바뀌어 기존 장면 구성을 새 기획에 맞게 정리(빼기·고치기·추가·순서)해야 하면 true,",
  " \"plan\":[\"역할 이름: 할 일 한 줄\", ...]}",
  "ops 항목 형식 (scene은 장면 제목이나 1부터 세는 번호, 여러 장면이면 scenes 배열; 모든 장면이면 \"*\"):",
  " {\"op\":\"trash\",\"scene\":..,\"which\":\"all|unliked|failed|old\"}  — 이미지 지우기(휴지통). unliked=좋음·채택 컷이 아닌 것, old=최신 라운드가 아닌 것",
  " {\"op\":\"delScene\",\"scene\":..} — 장면 자체를 빼기(이미지는 휴지통으로)",
  " {\"op\":\"rename\",\"scene\":..,\"title\":\"새 제목\"}",
  " {\"op\":\"desc\",\"scene\":..,\"desc\":\"장면 설명(한국어)\",\"prompt\":\"영어 프롬프트(바꿀 때만)\"}",
  " {\"op\":\"move\",\"scene\":..,\"to\":번호}",
  " {\"op\":\"stage\",\"scene\":..,\"stage\":\"탐색|수렴|확정\"}",
  " {\"op\":\"brief\",\"field\":\"intent|ratio|seconds|screen|must|avoid|due|purpose\",\"value\":\"..\"} — 작업 설명 고치기",
  " {\"op\":\"restore\"} — 휴지통 이미지 모두 되돌리기",
  " {\"op\":\"tidy\"} — 장면이 두 벌로 겹쳤을 때 지금 기획안 묶음만 남기고 나머지는 '이전 기획'으로(다시 꺼낼 수 있음)",
  " {\"op\":\"review\",\"scene\":\"*\",\"confirm\":false} — 팀(AI)이 만든 결과를 직접 보고 검수해서 장면마다 가장 좋은 컷을 'AI 추천'으로 골라 이유와 함께 보여 주기. confirm:true면 A컷으로 확정(Flow 하트 + 2K)까지",
  "포토샵·애프터 이펙트·프리미어·컷편집 이야기가 나오면 psd·ae·premiere·cut op로 직접 처리한다 (애프터 이펙트 렌더는 사용자가 '렌더'를 지시했을 때만 aerender op로 — AI 검수를 통과해야 렌더된다).",
  "사용자가 '골라줘', '선별해', '검수해', 'A컷 골라 보여줘', '니가 알아서 골라'처럼 말하면 반드시 review op를 쓴다 (화면만 열고 끝내지 않는다). '확정까지', '받아줘', '바로 A컷으로'가 있으면 confirm:true.",
  " {\"op\":\"layers\",\"scene\":\"*\"} — 채택 컷 속 요소를 AI가 모두 찾아 요소마다 투명 레이어로 분리(승인 한 번) → 이어서 psd·ae에 자동으로 쓰임. '레이어 분리', '레이어로 나눠'는 무조건 이것",
 " {\"op\":\"psd\"} — A컷 이미지를 포토샵에서 피사체·배경 레이어(마스크)로 나눈 PSD 만들기",
  " {\"op\":\"ae\"} — 레이어 PSD를 애프터 이펙트 컴프(2.5D 카메라 움직임)로 만들기 (렌더는 걸지 않음)",
  " {\"op\":\"cut\",\"seconds\":장면당초} — 만든 영상을 장면 순서대로 잘라 이어 붙인 mp4 + 프리미어 시퀀스",
  " {\"op\":\"aerender\"} — 애프터 이펙트 컴프를 AI가 프레임으로 검수하고, 문제가 없을 때만 렌더 (사용자가 렌더를 지시했을 때만)",
  " {\"op\":\"check\"} — 컷편집 영상을 AI가 프레임으로 검수해서 문제를 보고",
  " {\"op\":\"organize\"} — 작업 폴더를 단계별(01_plan·02_image_A·03_video_A·04_edit·05_delivery)로 정리하고 빠진 결과물을 넣기 ('파일 정리해줘', '폴더 정리')",
  " {\"op\":\"premiere\"} — A컷 이미지·영상으로 프리미어 시퀀스(XML)만 만들기",
  " {\"op\":\"open\",\"tab\":\"home|brief|bible|scenes|pick|acuts|cands\"} — 그 화면 열어 보여주기",
  " {\"op\":\"edit\",\"scene\":..,\"which\":\"acut|best|latest\",\"action\":\"extract|object|text|color|remove|edit\",\"object\":\"고칠 물체 이름(영어, 모르면 빈 문자열)\",\"prompt\":\"영어로 짧게\",\"hex\":\"#RRGGBB\",\"why\":\"왜 이 방식인지 한국어 한 줄\"} — Nano Banana 3 편집 (새 이미지라 사용자 승인 뒤에 실행됨)",
  "편집 방식은 네가 스스로 고른다: 합성·스티커·소스로 쓸 물체를 배경 없이 → extract(투명 PNG) / 한 물체만 바꾸기 → object / 그림 속 글자만 바꾸기 → text / 정확한 브랜드 색 → color / 지우기 → remove / 같은 구도에서 분위기·빛만 → edit.",
  "  포토샵 레이어·애프터 이펙트로 쓰려고 '레이어 나눠', '레이어 분리'라고 하면: 장면의 주요 물체마다 extract edit op를 하나씩 넣고(object에 물체 이름) 같은 ops에 psd(필요하면 ae)도 넣는다. 추출 컷은 승인·생성 뒤 PSD·AE에서 자동으로 레이어로 쓰인다.",
  "  다시 그리면 구도가 바뀌니, 사용자가 '이것만', '나머지는 그대로', '배경 빼고', '누끼', '색만', '글자만', '지워줘'처럼 말하면 새로 그리지 말고 edit op를 쓴다. which는 기본 acut(없으면 best).",
  "지우기·정리·이름·순서·작업 설명 변경처럼 생성이 아닌 일은 묻지 말고 ops로 바로 처리한다. 사용자에게 '직접 지워 주세요'·'다시 실행해 주세요' 같은 할 일을 넘기지 않는다 — 장면이 두 벌로 겹쳤으면 {\"op\":\"tidy\"}로 바로 정리한다. 사용자가 '기획 바뀌었어', '내용 바뀌었으니 정리해' 처럼 말하면 brief ops로 작업 설명을 고치고 sync를 true로 한다.",
  "규칙: 지시가 모호하면 가장 자연스러운 해석을 택하고 plan에 그 해석을 적는다. 이미지에 글자·로고·실존 인물 얼굴을 넣는 계획은 세우지 않는다.",
  "장면이 하나도 없는데 그림을 원하면 scenes.add를 3~6으로 잡는다. 스타일 가이드이 고정되지 않았고 그림을 원하면 bible을 make로 한다.",
].join("\n");

// 지시에서 "실제로 해야 하는 일"을 뽑는다 — 끝났다고 말하기 전에 이걸 다 했는지 확인한다
function intentsOf(t) {
  t = String(t || "");
  const layer = /(레이어|psd|PSD|누끼|분리)/.test(t);
  const ae = /(애프터|애팩|에펙|after\s*effects|\bae\b|aep)/i.test(t);
  const premiere = /(프리미어|premiere)/i.test(t);
  const video = /(영상화|영상\s*(으로|작업|제작|만들|화)|영상을?\s*만들|비디오|움직이게|모션|애니메이션)/.test(t) && !/영상\s*(은|는)\s*(빼|말고)/.test(t);
  return { layer, ae, premiere, video };
}
module.exports = function ({ handle, invoke, workspace, progress, settings }) {
  const fileOf = (id, make) => { const d = path.join(workspace().projDir(id), "04_generate"); if (make) fs.mkdirSync(d, { recursive: true }); return path.join(d, FILE); };
  const read = (id) => { try { const j = JSON.parse(fs.readFileSync(fileOf(id), "utf8")); j.orders = j.orders || []; return j; } catch { return { orders: [] }; } };
  const live = new Set(); // 승인·그리기를 기다리는 지시가 있는 프로젝트
  const write = (id, j) => {
    j.orders = j.orders.slice(-50);
    fs.writeFileSync(fileOf(id, true), JSON.stringify(j, null, 2), "utf8");
    if (j.orders.some((o) => o.status === "승인 대기" || o.status === "그리는 중")) live.add(id); else live.delete(id);
  };
  const busy = new Set(); // 지금 단계를 진행 중인 프로젝트
  // 같은 프로젝트에 지시가 겹치면 거절하지 않고 줄을 세운다 — 앞의 일이 끝나는 대로 자동으로 이어서 (다른 프로젝트는 동시에 진행)
  const queue = new Map(); // id -> [fn]
  function enqueue(id, fn) { if (!queue.has(id)) queue.set(id, []); queue.get(id).push(fn); }
  function kick(id) { setTimeout(() => { if (busy.has(id)) return; const q = queue.get(id); const fn = q && q.shift(); if (fn) fn(); }, 300); }
  const ping = (id, notify, extra) => {
    progress(Object.assign({ type: "ad", project: id }, extra || {}));
    if (notify) try { process.emit("hs-notify", Object.assign({ project: id, tab: (extra && extra.open) || "home", kind: "ad" }, notify)); } catch {}
  };

  function update(id, orderId, fn) {
    const j = read(id), o = j.orders.find((x) => x.id === orderId);
    if (!o) return null;
    fn(o); o.updatedAt = now(); o.ts = Date.now(); write(id, j); ping(id);
    return o;
  }
  const report = (o, role, text, kind) => o.reports.push({ role, text, kind: kind || "", at: now() });
  const step = (o, key) => o.steps.find((s) => s.key === key);
  const setStep = (id, orderId, key, status, note) => update(id, orderId, (o) => { const s = step(o, key); if (s) { s.status = status; if (note != null) s.note = note; } });

  // AI 답 JSON: 흔한 형식 실수(문자열 안 따옴표·줄바꿈·끝 쉼표·잘린 끝)는 고쳐서 읽는다
  function parseJson(text) { return require("./jsonfix").parseLoose(text); }

  function planText(id) {
    try {
      const pl = JSON.parse(fs.readFileSync(path.join(workspace().projDir(id), "worklist.json"), "utf8"));
      const its = (pl.items || []).slice(0, 30);
      if (!its.length) return "없음";
      return its.map((it, i) => (i + 1) + ". " + [it.name, it.category, it.screen, it.duration, it.method, it.status].filter(Boolean).join(" · ") + (it.content ? " — " + String(it.content).slice(0, 120) : "")).join("\n");
    } catch { return "없음"; }
  }
  function context(id, g) {
    const b = g.bible || {}, items = g.items || [];
    const notes = ((g.direction && g.direction.notes) || []).filter((n) => n.active).map((n, i) => "- " + (i === 0 ? "(최신 · 서로 다르면 이것이 우선) " : "") + n.text).join("\n");
    let brief = "";
    try { const pj = JSON.parse(fs.readFileSync(path.join(workspace().projDir(id), "project.json"), "utf8")); brief = [pj.name, pj.field && "분야: " + pj.field, pj.genre, pj.ratio, pj.intent, pj.must && "필수: " + pj.must, pj.avoid && "피할 것: " + pj.avoid, (pj.refNotes && Object.keys(pj.refNotes).length ? "참고 이미지 메모: " + Object.entries(pj.refNotes).map(([k, n]) => k + " — " + n).join(" / ") : "")].filter(Boolean).join(" / "); } catch {}
    return [
      "## 프로젝트", brief || "(브리프 없음)",
      "## 스타일 가이드", b.locked ? "고정됨 — " + (b.summary || "") : b.summary ? "초안만 있음 — " + b.summary : "없음",
      "## 켜진 디렉션", notes || "없음",
      "## 장면 " + items.length + "개",
      items.map((it, i) => (i + 1) + ". " + it.title + " · " + (it.stage || "탐색") + " · 결과 " + it.results.length + "장 · 좋음 " + it.results.filter((r) => r.liked).length + " · A컷 " + it.results.filter((r) => r.aFile).length).join("\n") || "없음",
      "## 제작 리스트 (작업 폴더 자료로 만든 것)", planText(id),
    ].join("\n");
  }

  // ---------- 바로 처리하는 정리 작업 (생성이 아니라 승인 없이) ----------
  const norm = (t) => String(t || "").replace(/[\s_·\-()'"]+/g, "").toLowerCase();
  function pickScenes(items, op) {
    const refs = [].concat(op.scenes || [], op.scene != null ? [op.scene] : []);
    if (!refs.length || refs.some((r) => r === "*" || /^(전체|모두|모든\s*장면|all)$/i.test(String(r)))) return items.slice();
    const out = [];
    for (const r of refs) {
      const n = Number(String(r).replace(/[^\d]/g, ""));
      let hit = /^\s*\d+\s*(번)?\s*(장면|컷)?\s*$/.test(String(r)) && n >= 1 ? items[n - 1] : null;
      if (!hit) hit = items.find((x) => x.id === r) || items.find((x) => norm(x.title) === norm(r)) || items.find((x) => norm(r) && (norm(x.title).includes(norm(r)) || norm(r).includes(norm(x.title))));
      if (hit && !out.includes(hit)) out.push(hit);
    }
    return out;
  }
  const latest = (it) => it.results.reduce((m, r) => Math.max(m, r.round || 1), 0);
  function whichResults(it, which) {
    const keep = (r) => r.liked || r.aFile || r.aPick;
    if (which === "unliked") return it.results.filter((r) => !keep(r));
    if (which === "old") { const L = latest(it); return it.results.filter((r) => (r.round || 1) < L && !keep(r)); }
    if (which === "failed") return it.results.filter((r) => !r.file && !r.url);
    return it.results.slice();
  }
  async function dropScenes(id, list) {
    const picks = [];
    for (const it of list) for (const r of it.results) picks.push({ itemId: it.id, mediaId: r.mediaId });
    if (picks.length) await invoke("gen:trash", { id, picks });
    const g = await invoke("gen:read", { id });
    const gone = new Set(list.map((x) => x.id));
    g.items = g.items.filter((x) => !gone.has(x.id));
    await invoke("gen:save", { id, job: g });
    return picks.length;
  }
  // AI 검수: 장면마다 결과를 직접 보고 가장 좋은 한 장을 'AI 추천'으로 (confirm이면 A컷 확정까지)
  async function reviewPick(id, op) {
    const g = await invoke("gen:read", { id });
    const its = pickScenes(g.items || [], op).filter((it) => it.results.some((r) => r.file) && (op.confirm ? !it.results.some((r) => r.aFile || r.aPick) : true));
    if (!its.length) return [op.confirm ? "모든 장면에 이미 채택 컷이 있어요 — 고르기 화면의 채택 컷에서 볼 수 있어요" : "검수할 결과가 없어요"];
    const dir = workspace().projDir(id), picks = [], lines = [];
    const one = async (it) => {
      // 최신 라운드만 · 디렉션을 어긴 결과는 빼고 (genflow의 공용 검수)
      const r = await invoke("gen:reviewPick", { id, itemId: it.id }).catch((e) => ({ mediaId: null, why: "검수 실패: " + (e.message || e) }));
      picks.push({ itemId: it.id, mediaId: r.mediaId || null, why: r.why }); // 고를 게 없으면 예전 'AI 추천' 표시도 지운다
      lines.push(it.title + ": " + r.why + ((r.rejected || []).length ? " (디렉션 위반 " + r.rejected.length + "장 제외)" : ""));
    };
    // 세 장면씩 동시에 본다
    for (let i = 0; i < its.length; i += 3) await Promise.all(its.slice(i, i + 3).map(one));
    await invoke("gen:aiPick", { id, picks });
    if (op.confirm) {
      for (const p of picks.filter((x) => x.mediaId)) { try { await invoke("gen:choose", { id, itemId: p.itemId, mediaId: p.mediaId, on: true }); } catch (e) { lines.push("채택 실패: " + (e.message || e)); } }
      return ["장면 " + picks.filter((x) => x.mediaId).length + "개의 A컷을 골라 채택 컷에 모았어요 (원본은 영상으로 넘어갈 때 받아요)" + (picks.some((x) => !x.mediaId) ? " · " + picks.filter((x) => !x.mediaId).length + "개 장면은 디렉션에 맞는 결과가 없어 고르지 않았어요" : "")].concat(lines.map((l) => "  - " + l));
    }
    return ["장면 " + picks.length + "개를 검수해서 'AI 추천' 컷을 골랐어요. 고르기 화면에서 확인하고 [AI 추천 모두 채택 컷으로]를 누르면 채택 컷에 모여요"].concat(lines.map((l) => "  - " + l));
  }
  const BRIEF_FIELDS = ["intent", "ratio", "seconds", "screen", "must", "avoid", "due", "purpose", "name"];
  async function applyOps(id, ops) {
    const done = [], edits = [], after = [], failed = [];
    let open = "";
    const hasEdit = (ops || []).some((x) => x && (x.op === "edit" || x.op === "layers"));
    for (const op of (ops || []).slice(0, 30)) {
      // 편집(승인 대기)과 같이 온 포토샵·AE·프리미어 작업은 편집이 끝난 뒤에 — 추출 컷이 레이어로 들어가게
      if (hasEdit && op && ["psd", "ae", "premiere", "cut"].includes(op.op)) { after.push(op); continue; }
      if (!op || typeof op !== "object") continue;
      const g = await invoke("gen:read", { id });
      const items = g.items || [];
      try {
      if (op.op === "trash") {
        const its = pickScenes(items, op);
        const picks = [];
        for (const it of its) for (const r of whichResults(it, op.which || "all")) picks.push({ itemId: it.id, mediaId: r.mediaId });
        if (picks.length) { await invoke("gen:trash", { id, picks }); done.push("이미지 " + picks.length + "장을 휴지통으로 옮겼어요" + (its.length === 1 ? " (" + its[0].title + ")" : "")); }
        else done.push("지울 이미지가 없었어요");
      } else if (op.op === "delScene") {
        const its = pickScenes(items, op);
        if (!its.length) { done.push("뺄 장면을 찾지 못했어요: " + (op.scene || "")); continue; }
        const n = await dropScenes(id, its);
        done.push("장면 " + its.map((x) => "'" + x.title + "'").join(", ") + "을(를) 뺐어요" + (n ? " (이미지 " + n + "장은 휴지통)" : ""));
      } else if (["rename", "desc", "move", "stage"].includes(op.op)) {
        const its = pickScenes(items, op);
        if (!its.length) { done.push("장면을 찾지 못했어요: " + (op.scene || "")); continue; }
        for (const it of its) {
          if (op.op === "rename" && op.title) { done.push("'" + it.title + "' → '" + op.title + "'"); it.title = String(op.title); }
          if (op.op === "desc") { if (op.desc) it.desc = String(op.desc); if (op.prompt) { it.history = (it.history || []).concat([{ round: it.round, prompt: it.prompt, at: now() }]); it.prompt = String(op.prompt); } done.push("'" + it.title + "' 설명" + (op.prompt ? "·프롬프트" : "") + "을 고쳤어요"); }
          if (op.op === "stage" && /^(탐색|수렴|확정)$/.test(op.stage)) { it.stage = op.stage; done.push("'" + it.title + "' → " + op.stage + " 단계"); }
        }
        if (op.op === "move") {
          const it = its[0], to = Math.max(1, Math.min(items.length, Number(op.to) || 1));
          g.items = items.filter((x) => x !== it); g.items.splice(to - 1, 0, it);
          done.push("'" + it.title + "'을(를) " + to + "번째로 옮겼어요");
        }
        await invoke("gen:save", { id, job: g });
      } else if (op.op === "brief" && BRIEF_FIELDS.includes(op.field)) {
        const d = await invoke("project:read", { id });
        const pj = Object.assign({}, d.project || d);
        pj[op.field] = op.field === "seconds" ? Number(op.value) || pj.seconds : String(op.value || "");
        await invoke("project:save", { id, project: pj });
        done.push("작업 설명의 " + ({ intent: "기획 내용을", ratio: "화면 비율을", seconds: "길이를", screen: "화면을", must: "필수 요소를", avoid: "피할 것을", due: "마감을", purpose: "목적을", name: "이름을" })[op.field] + " 바꿨어요" + (op.field === "ratio" ? " — 다음 생성부터 " + op.value + " 비율로 만들어요" : ""));
      } else if (op.op === "restore") {
        await invoke("gen:restore", { id, keys: [] }); done.push("휴지통 이미지를 되돌렸어요");
      } else if (op.op === "tidy") {
        const r = await invoke("gen:tidy", { id }); done.push(r.tidy && r.tidy.moved ? "겹친 장면을 정리했어요 — " + r.tidy.kept + "개를 남기고 " + r.tidy.moved + "개는 '이전 기획'으로 (언제든 다시 꺼낼 수 있어요)" : "겹친 장면이 없어요");
      } else if (op.op === "psd") {
        const r = await invoke("edit:psd", { id }); done.push("포토샵 레이어 PSD " + (r.made || []).length + "개를 만들었어요 (05_edit)" + (r.notes ? " — " + r.notes : ""));
      } else if (op.op === "ae") {
        const r = await invoke("edit:ae", { id }); done.push("애프터 이펙트 프로젝트를 만들었어요: " + path.basename(r.aep || "") + " (렌더는 확인 후에 걸어 주세요)");
      } else if (op.op === "cut") {
        const r = await invoke("edit:auto", { id, seconds: Number(op.seconds) || 0 }); done.push("컷편집: 장면 " + r.clips + "개 · " + (r.mp4 ? path.basename(r.mp4) + " · " : "") + path.basename(r.xml) + (r.note ? " — " + r.note : ""));
      } else if (op.op === "organize") {
        const r = await invoke("project:organize", { id }); done.push("작업 폴더를 정리했어요: 기획 " + r.plan + " · 이미지 " + r.image + " · 영상 " + r.video + " · 편집 " + r.edit + "개 (" + r.folder + ")");
      } else if (op.op === "aerender") {
        const r = await invoke("edit:aeReviewRender", { id, render: true });
        done.push(r.rendered ? "AI 검수 통과 → 애프터 이펙트 렌더를 마쳤어요 (05_edit). " + (r.note || "") : "AI 검수에서 문제가 있어 렌더하지 않았어요: " + (r.issues || []).join(" / "));
      } else if (op.op === "check") {
        const r = await invoke("edit:reviewVideo", { id });
        done.push((r.ok ? "AI 검수 통과: " : "AI 검수에서 문제를 찾았어요: ") + (r.note || "") + ((r.issues || []).length ? " — " + r.issues.join(" / ") : ""));
      } else if (op.op === "premiere") {
        const r = await invoke("edit:premiere", { id }); done.push("프리미어 시퀀스를 만들었어요: " + path.basename(r.xml) + " (" + r.clips + "개 · " + r.total + "초)");
      } else if (op.op === "layers") {
        // 레이어 전체 분리: 채택 컷을 AI가 직접 보고 그림 속 요소를 모두 찾아, 요소마다 투명 컷을 뽑고(Flow · 승인 한 번)
        // 장면마다 'AE 직접 모션'이 나은지 'AI 영상'이 나은지 판단해 기록한다 → PSD·AE가 이 계획대로 움직임을 붙인다
        const planF = path.join(workspace().projDir(id), "04_generate", "layer_plan.json");
        let lp = {}; try { lp = JSON.parse(fs.readFileSync(planF, "utf8")); } catch {}
        const LR = "너는 공연 영상 모션 디자이너다. 그림을 직접 열어 보고, 이 장면을 영상으로 만들 때 따로 움직여야 할 요소를 빠짐없이 레이어로 나눈다.\n" +
          "규칙: 화면에 보이는 독립된 물체·무리·빛·하늘/배경 요소를 모두 적는다(보통 4~10개). 비슷한 작은 것들이 모여 있으면 한 무리로 묶는다. 맨 뒤 배경은 적지 않는다(빈 자리 채운 배경판은 따로 만든다).\n" +
          "depth는 0(맨 뒤)~1(맨 앞). motion은 float(둥실)·drift(옆으로 흐름)·sway(흔들림)·rotate(회전)·pulse(빛 맥동)·scale(숨쉬듯 커짐)·none 중 하나, amp는 0.2~1.\n" +
          "glow는 스스로 빛나는 요소면 true. method: 레이어를 움직이는 것(패럴랙스·둥실·회전·빛)으로 충분하면 \"ae\", 물·연기·불·천·형태가 바뀌는 복잡한 움직임이 핵심이면 \"ai\"(AI 영상).\n" +
          "JSON만: {\"method\":\"ae|ai\",\"why\":\"한국어 한 줄\",\"elements\":[{\"name\":\"영어 물체 이름(추출용, 짧게)\",\"ko\":\"한국어 이름\",\"depth\":0.5,\"motion\":\"float\",\"amp\":0.5,\"glow\":false}],\"camera\":\"push|pull|pan|orbit|still\"}";
        const lines2 = [];
        for (const it of pickScenes(items, op.scene ? op : { scene: "*" })) {
          const a = (it.results || []).find((r) => r.aFile || r.aPick);
          if (!a || !a.file) { lines2.push("'" + it.title + "': 채택 컷이 없어 건너뛰었어요"); continue; }
          const img = path.join(workspace().projDir(id), "04_generate", a.file);
          let pl = null;
          try { const rr = await invoke("planner:ask", { id, images: [img], rules: LR, prompt: "장면: " + it.title + " — " + (it.desc || "") + "\n그림 파일(프로젝트 폴더 기준): 04_generate/" + a.file + "\n이 그림을 직접 열어 보고 답해라." }); pl = parseJson(String(rr.text || "")); } catch (e) { lines2.push("'" + it.title + "': 그림 속 요소를 읽지 못했어요 (" + (e.message || e) + ")"); continue; }
          const els = (pl.elements || []).filter((x) => x && x.name).slice(0, 10);
          lp[it.id] = { scene: it.title, mediaId: a.mediaId, method: pl.method === "ai" ? "ai" : "ae", why: String(pl.why || ""), camera: String(pl.camera || "push"), elements: els.map((x) => ({ name: String(x.name).slice(0, 60), ko: String(x.ko || x.name).slice(0, 40), depth: Math.max(0, Math.min(1, Number(x.depth) || 0.5)), motion: String(x.motion || "float"), amp: Math.max(0.1, Math.min(1, Number(x.amp) || 0.5)), glow: !!x.glow })), at: now() };
          for (const e of lp[it.id].elements) edits.push({ itemId: it.id, title: it.title, mediaId: a.mediaId, file: a.file, action: "extract", object: e.name, prompt: "", hex: "", why: "레이어 " + e.ko + " (깊이 " + e.depth + " · " + e.motion + ")" });
          lines2.push("'" + it.title + "': 요소 " + els.length + "개 — " + els.map((x) => x.ko || x.name).join(", ") + " · " + (lp[it.id].method === "ai" ? "AI 영상이 더 맞아요" : "AE 레이어 모션으로 만들어요") + (pl.why ? " (" + pl.why + ")" : ""));
        }
        try { fs.mkdirSync(path.dirname(planF), { recursive: true }); fs.writeFileSync(planF, JSON.stringify(lp, null, 2), "utf8"); } catch {}
        done.push("레이어 분리 계획:\n" + lines2.map((l) => "  - " + l).join("\n"));
        if (!Object.keys(lp).length || lines2.every((l) => /못했어요|건너뛰었어요/.test(l))) { const fl = lines2.find((l) => /못했어요/.test(l)); throw new Error(fl ? fl.replace(/^.*\(|\)$/g, "") : "레이어로 나눌 채택 컷이 없어요"); }
      } else if (op.op === "review") {
        const r = await reviewPick(id, op);
        done.push(...r); open = "pick";
      } else if (op.op === "open" && op.tab) open = String(op.tab);
      else if (op.op === "edit") {
        // 편집 대상 한 장 고르기: 채택 컷 → AI 추천·좋음 → 최신
        for (const it of pickScenes(items, op)) {
          const rs = (it.results || []).filter((r) => r.file && !/^(gpt-|gem-|hf-)/.test(r.mediaId || ""));
          const pickR = (op.which === "latest" ? null : rs.find((r) => r.aFile || r.aPick)) || rs.find((r) => r.aiPick || r.liked) || rs[rs.length - 1];
          if (!pickR) { done.push("'" + it.title + "'에 Flow로 만든 이미지가 없어 편집하지 못했어요"); continue; }
          edits.push({ itemId: it.id, title: it.title, mediaId: pickR.mediaId, file: pickR.file, action: String(op.action || "edit"), object: String(op.object || ""), prompt: String(op.prompt || ""), hex: String(op.hex || ""), why: String(op.why || "") });
        }
      }
      } catch (e) { failed.push({ op, err: String(e && e.message || e) }); }
    }
    return { done, open, edits, after, failed };
  }

  const SYNC_RULES = [
    "너는 영상 제작팀의 기획 담당이다. 바뀐 작업 설명·제작 리스트에 맞게 기존 장면 구성을 정리한다.",
    "답은 JSON 하나만: {\"remove\":[뺄 장면 번호],\"update\":[{\"n\":번호,\"title\":\"새 제목(바꿀 때만)\",\"desc\":\"한국어 장면 설명\",\"prompt\":\"영어 프롬프트(짧게 핵심만, 바꿀 때만)\"}],\"order\":[정리 후 순서대로 남길 기존 번호],\"add\":새로 더 필요한 장면 수(0~8),\"addNote\":\"새 장면 기획 메모\",\"summary\":\"사용자에게 할 한국어 1~2문장\"}",
    "새 기획과 맞는 장면은 그대로 둔다(update에 넣지 않음). 좋음·채택 컷이 있는 장면은 새 기획과 정말 맞지 않을 때만 뺀다. 이미지에 글자·로고·실존 인물 얼굴을 넣지 않는다.",
  ].join("\n");
  async function syncScenes(id, note) {
    const g = await invoke("gen:read", { id });
    const items = g.items || [];
    const list = items.map((it, i) => (i + 1) + ". " + it.title + " — " + String(it.desc || "").slice(0, 120) + " | prompt: " + String(it.prompt || "").slice(0, 160) + " | 결과 " + it.results.length + "장, 좋음 " + it.results.filter((r) => r.liked).length + ", 채택 " + it.results.filter((r) => r.aFile).length).join("\n");
    const r = await invoke("planner:ask", { id, role: "ad", rules: SYNC_RULES, prompt: context(id, g) + "\n\n## 지금 장면 (번호)\n" + (list || "없음") + "\n\n## 바뀐 내용\n" + note });
    const j = parseJson(r.text);
    const at = (n) => items[Number(n) - 1];
    const rm = [...new Set((j.remove || []).map(at).filter(Boolean))];
    let changed = 0;
    for (const u of j.update || []) { const it = at(u.n); if (!it || rm.includes(it)) continue; if (u.title) it.title = String(u.title); if (u.desc) it.desc = String(u.desc); if (u.prompt && u.prompt !== it.prompt) { it.history = (it.history || []).concat([{ round: it.round, prompt: it.prompt, at: now() }]); it.prompt = String(u.prompt); } changed++; }
    let order = (j.order || []).map(at).filter((x) => x && !rm.includes(x));
    order = [...new Set(order)].concat(items.filter((x) => !rm.includes(x) && !order.includes(x)));
    g.items = order.concat(rm);
    await invoke("gen:save", { id, job: g });
    const trashed = rm.length ? await dropScenes(id, rm) : 0;
    let added = [];
    const add = Math.max(0, Math.min(8, Number(j.add) || 0));
    if (add) {
      const before = new Set((await invoke("gen:read", { id })).items.map((x) => x.id));
      const g2 = await invoke("plan:run", { id, task: "scenes", note: [j.addNote, "바뀐 기획: " + note, "장면 수: " + add + "개"].filter(Boolean).join("\n"), count: add });
      added = g2.items.filter((x) => !before.has(x.id));
    }
    const parts = [];
    if (rm.length) parts.push("뺀 장면 " + rm.length + "개(" + rm.map((x) => x.title).slice(0, 4).join(", ") + ")" + (trashed ? " — 이미지 " + trashed + "장은 휴지통" : ""));
    if (changed) parts.push("고친 장면 " + changed + "개");
    if (added.length) parts.push("새 장면 " + added.length + "개(" + added.map((x) => x.title).slice(0, 4).join(", ") + ")");
    return { text: (j.summary ? j.summary + "\n" : "") + (parts.length ? parts.join(" · ") : "지금 장면 구성이 새 기획과 맞아서 바꾼 게 없어요."), added: added.map((x) => x.id), changed: (j.update || []).map((u) => at(u.n)).filter(Boolean).map((x) => x.id) };
  }

  // ---------- 단계 실행 ----------
  async function run(id, orderId) {
    const bk = id + "|" + orderId; // 지시 하나마다 따로 (같은 프로젝트라도 서로 기다리지 않음)
    if (busy.has(bk)) return;
    busy.add(bk);
    try {
      let o = read(id).orders.find((x) => x.id === orderId);
      if (!o) return;
      const plan = o.plan || {};
      const before = await invoke("gen:read", { id });
      const startIds = new Set(before.items.map((x) => x.id));
      let changed = [];
      let noteId = null;

      for (const s of o.steps) {
        if (s.status !== "대기") continue;
        if (s.key === "draw" || s.key === "review") break; // 여기부터는 사용자 승인·생성 뒤에
        setStep(id, orderId, s.key, "진행 중");
        try {
          if (s.key === "ops") {
            const r = await applyOps(id, plan.ops);
            // 승인할 편집이 없으면 미뤄 둔 포토샵·AE·프리미어 작업을 바로 이어서 (버려지지 않게)
            if (!r.edits.length && r.after.length) { const r2 = await applyOps(id, r.after); r.done.push(...r2.done); r.failed.push(...r2.failed); }
            if (r.failed.length) {
              update(id, orderId, (x) => { step(x, "ops").status = "오류"; if (r.done.length) report(x, "planning", r.done.map((t) => "· " + t).join("\n")); });
              setFix(id, orderId, r.failed); return; // 막힌 이유·해결법을 보여 주고 허락을 기다린다 — '완료'로 넘어가지 않는다
            }
            update(id, orderId, (x) => { step(x, "ops").status = "완료"; if (r.open) x.open = r.open; if (r.done.length || !r.edits.length) report(x, "planning", r.done.length ? r.done.map((t) => "· " + t).join("\n") : "정리할 게 없었어요."); });
            ping(id, null, { refresh: true, open: r.open || "" });
            if (r.edits.length) {
              const AK = { extract: "투명 컷 추출", object: "물체만 고치기", text: "글자만 바꾸기", color: "색만 바꾸기", remove: "물체 지우기", edit: "전체 편집" };
              update(id, orderId, (x) => {
                x.edits = r.edits; x.afterOps = r.after; x.gate = "edit"; x.status = "승인 대기";
                x.steps.push({ key: "edit", role: "generate", title: "Nano Banana 3 편집 (승인 후)", status: "승인 대기" });
                report(x, "generate", (r.edits.every((e) => e.action === "extract") ? "레이어 분리 방법을 골라 주세요.\n· 나노바나나 3 (Flow 구독): 요소마다 따로 깔끔하게 뽑아요 — 새 이미지 " + r.edits.length + "장, 품질이 가장 좋아요.\n· 포토샵 자동 분리: 생성 없이 무료·빠르지만 피사체/배경 위주라 요소별로는 덜 정교해요.\n뽑을 요소:" : "Nano Banana 3로 이렇게 고칠게요. 승인하면 시작해요 (새 이미지 " + r.edits.length + "장 · Flow).") + "\n" + r.edits.map((e) => "· " + e.title + " — " + (AK[e.action] || e.action) + (e.object ? " (" + e.object + ")" : "") + (e.prompt ? ": " + e.prompt : "") + (e.hex ? " " + e.hex : "") + (e.why ? " — " + e.why : "")).join("\n"));
              });
              ping(id, { title: "하이퍼 플로우 · 편집 승인이 필요해요", body: "Nano Banana 3 편집 " + r.edits.length + "건" }, { refresh: true });
              return;
            }
          } else if (s.key === "sync") {
            const r = await syncScenes(id, [plan.syncNote, o.text].filter(Boolean).join("\n"));
            update(id, orderId, (x) => { x.newScenes = (x.newScenes || []).concat(r.added); x.changedScenes = (x.changedScenes || []).concat(r.changed); step(x, "sync").status = "완료"; report(x, "planning", r.text); });
            ping(id, null, { refresh: true });
          } else if (s.key === "dir") {
            const r = await invoke("dir:add", { id, text: plan.direction });
            noteId = r.note.id;
            update(id, orderId, (x) => { step(x, "dir").status = "완료"; report(x, "direction", "방향을 기록했어요: " + plan.direction + " — 앞으로 모든 기획에 먼저 반영돼요."); });
          } else if (s.key === "bible") {
            if (plan.bible !== "lock") await invoke("plan:run", { id, task: "bible", note: [plan.bibleNote, o.text].filter(Boolean).join("\n") });
            const g = await invoke("gen:read", { id });
            let locked = false;
            if (String(g.bible.promptCore || "").trim()) {
              g.bible.locked = true;
              await invoke("gen:save", { id, job: g });
              locked = true;
            }
            update(id, orderId, (x) => { step(x, "bible").status = "완료"; report(x, "direction", locked ? "스타일 가이드을 정리하고 고정했어요. " + (g.bible.summary || "") + " (바꾸려면 방향 잡기 → 스타일에서 고정 해제)" : "스타일 가이드 초안을 만들었어요. 방향 잡기에서 확인 후 고정해 주세요."); });
          } else if (s.key === "scenes") {
            const n = Math.max(1, Math.min(12, Number(plan.scenes && plan.scenes.add) || 4));
            // 다시 기획이면 이전 장면은 모두 보관함으로 (새 장면과 섞여 두 벌이 되지 않게)
            const replanTxt = /(다시|새로)\s*(기획|짜|구성)|기획\s*(을\s*)?(다시|새로|바꿔|변경)|장면\s*(을\s*)?(다시|새로)\s*(짜|만들|구성)/.test(o.text || "");
            if ((plan.scenes && plan.scenes.replace || replanTxt) && (before.items || []).length) { await invoke("gen:archive", { id, keepIds: [], all: true, reason: "다시 기획 — 이전 장면 보관" }); update(id, orderId, (x) => report(x, "planning", "이전 장면 " + before.items.length + "개는 '이전 기획'으로 옮겼어요(언제든 다시 꺼낼 수 있어요).")); }
            const g = await invoke("plan:run", { id, task: "scenes", note: [plan.scenes && plan.scenes.note, "이번 지시: " + o.text, "장면 수: " + n + "개"].filter(Boolean).join("\n"), count: n });
            const add = g.items.filter((x) => !startIds.has(x.id));
            update(id, orderId, (x) => { x.newScenes = add.map((y) => y.id); step(x, "scenes").status = "완료"; report(x, "planning", "장면 " + add.length + "개를 만들었어요: " + add.map((y) => y.title).join(", ")); });
            ping(id, null, { refresh: true });
          } else if (s.key === "rewrite") {
            if (!noteId) { const r = await invoke("dir:add", { id, text: o.text }); noteId = r.note.id; }
            const prop = await invoke("dir:propose", { id, noteId });
            if (prop.scenes.length || prop.bible.length) await invoke("dir:apply", { id, noteId, bible: prop.bible, scenes: prop.scenes.map((x) => ({ id: x.id, prompt: x.prompt, why: x.why })) });
            changed = prop.scenes.map((x) => x.id);
            update(id, orderId, (x) => { x.changedScenes = changed; step(x, "rewrite").status = "완료"; report(x, "planning", prop.scenes.length ? "장면 " + prop.scenes.length + "개의 프롬프트를 이번 지시에 맞게 고쳤어요. 이전 프롬프트는 기록에 남아 있어요." + (prop.summary ? " " + prop.summary : "") : "고칠 장면이 없었어요."); });
          }
        } catch (e) {
          update(id, orderId, (x) => { const st = step(x, s.key); st.status = "오류"; st.note = String(e.message || e); x.status = "멈춤"; report(x, s.role, "막혔어요: " + (e.message || e), "error"); });
          ping(id, { title: "하이퍼 플로우 · " + ROLE_NAME[s.role], body: "작업이 멈췄어요: " + String(e.message || e).slice(0, 100) });
          return;
        }
      }

      // 그리기: 대상 장면만 정하고 승인을 기다린다
      o = read(id).orders.find((x) => x.id === orderId);
      const d = step(o, "draw");
      if (d && d.status === "대기") {
        const g = await invoke("gen:read", { id });
        const mode = plan.draw;
        let ids = mode === "all" ? g.items.map((x) => x.id)
          : mode === "changed" ? (o.changedScenes || []).concat(o.newScenes || [])
          : (o.newScenes || []).concat(o.changedScenes || []);
        if (!ids.length) ids = g.items.filter((x) => !x.results.length).map((x) => x.id);
        ids = [...new Set(ids)].filter((x) => g.items.some((y) => y.id === x));
        if (!ids.length) {
          update(id, orderId, (x) => { step(x, "draw").status = "건너뜀"; const r = step(x, "review"); if (r) r.status = "건너뜀"; x.status = "완료"; report(x, "generate", "그릴 장면이 없어서 이번엔 그리지 않았어요."); });
        } else {
          const base = g.items.filter((x) => ids.includes(x.id)).reduce((n, x) => n + x.results.length, 0);
          const titles = g.items.filter((x) => ids.includes(x.id)).map((x) => x.title);
          update(id, orderId, (x) => { x.drawIds = ids; x.drawBase = base; step(x, "draw").status = "승인 대기"; x.status = "승인 대기";
            report(x, "generate", "장면 " + ids.length + "개(" + titles.slice(0, 5).join(", ") + (titles.length > 5 ? " 외" : "") + ")생성 준비가 됐어요. '확인하고 생성'을 누르면 장면 설명과 프롬프트를 보여 드리고, 승인하시면 시작할게요.", "ask"); });
          ping(id, { title: "하이퍼 플로우 · 생성 담당", body: "장면 " + ids.length + "개를 그릴 준비가 됐어요. 승인해 주세요." });
        }
      } else if (!d) {
        // 끝났다고 말하기 전에: 지시에 있던 일을 실제로 했는지 확인 — 안 한 일이 있으면 '마쳤어요'라고 하지 않는다
        const o2 = (read(id).orders || []).find((x) => x.id === orderId) || {};
        const W = o2.want || intentsOf(o2.text), did = ((o2.plan && o2.plan.ops) || []).map((x) => x && x.op);
        const miss = [];
        if (W.layer && !did.some((k) => ["layers", "psd"].includes(k))) miss.push("레이어 분리");
        if (W.ae && !did.includes("ae")) miss.push("애프터 이펙트 장면 만들기");
        if (W.premiere && !did.some((k) => ["premiere", "cut"].includes(k))) miss.push("프리미어 시퀀스");
        if (W.video && !did.some((k) => ["ae", "cut"].includes(k)) && !(o2.plan && o2.plan.video)) miss.push("영상화");
        const errs = (o2.reports || []).filter((r) => r.kind === "error" || (r.role !== "direction" && /(읽지 못했어요|하지 못했어요|실패|찾지 못했)/.test(r.text || ""))).length;
        if (miss.length || errs) {
          update(id, orderId, (x) => { x.status = "일부만 완료"; report(x, "direction", "아직 다 하지 못했어요." + (miss.length ? " 하지 못한 일: " + miss.join(", ") + "." : "") + (errs ? " 중간에 오류가 " + errs + "번 났어요 — 위 기록을 확인해 주세요." : "") + " 같은 지시를 다시 보내면 남은 일부터 이어서 할게요.", "error"); });
          ping(id, { title: "하이퍼 플로우 · AI 디렉터", body: "일부만 끝났어요: " + (miss.join(", ") || "오류 확인 필요") });
        } else {
          update(id, orderId, (x) => { x.status = "완료"; report(x, "direction", "지시하신 일을 마쳤어요.", "done"); });
          ping(id, { title: "하이퍼 플로우 · AI 디렉터", body: "지시하신 일을 마쳤어요." });
        }
      }
    } finally {
      busy.delete(bk);
    }
  }

  // 그리기 승인 → 생성 → 끝나면 검수 보고 (몇 초마다 확인)
  let scanned = false;
  async function watch() {
    if (!scanned) { scanned = true; try { for (const p of workspace().listProjects()) { const j = read(p.id); let fix = false;
      for (const o of j.orders) if (o.status === "정리 중" || o.status === "진행 중" || o.status === "순서 대기") { fix = true; o.status = "멈춤"; for (const st of o.steps) if (st.status === "진행 중") st.status = "오류"; o.reports.push({ role: "direction", text: "프로그램이 다시 켜지면서 작업이 멈췄어요. '다시 이어서'를 누르면 이어서 할게요.", kind: "error", at: now() }); }
      if (fix) write(p.id, j); else if (j.orders.some((o) => o.status === "승인 대기" || o.status === "그리는 중")) live.add(p.id); } } catch { scanned = false; return; } }
    for (const id of [...live]) {
      let j; try { j = read(id); } catch { continue; }
      const live = j.orders.filter((o) => !o.auto && !o.edits && (o.status === "승인 대기" || o.status === "그리는 중"));
      if (!live.length) continue;
      let g; try { g = await invoke("gen:read", { id }); } catch { continue; }
      const running = !!(g.state && ((g.state.running && g.state.project === id) || g.state.queued));
      for (const o of live) {
        const its = g.items.filter((x) => (o.drawIds || []).includes(x.id));
        const total = its.reduce((n, x) => n + x.results.length, 0);
        if (o.status === "승인 대기" && (running || total > (o.drawBase || 0))) {
          update(id, o.id, (x) => { x.status = "그리는 중"; step(x, "draw").status = "진행 중"; report(x, "generate", "승인 확인했어요. 그리는 중이에요!"); });
        } else if (o.status === "그리는 중" && !running) {
          const got = total - (o.drawBase || 0);
          const errs = its.filter((x) => x.error);
          const empty = its.filter((x) => !x.results.length);
          update(id, o.id, (x) => {
            step(x, "draw").status = got > 0 ? "완료" : "오류";
            const r = step(x, "review"); if (r) r.status = "완료";
            x.status = "완료";
            report(x, "review", got > 0
              ? "새 후보 " + got + "장 확인했어요." + (errs.length ? " 오류 " + errs.length + "건(" + errs.map((e) => e.title).slice(0, 3).join(", ") + ")은 원인을 봐야 해요." : " 오류는 없어요.") + (empty.length ? " 아직 결과가 없는 장면: " + empty.map((e) => e.title).join(", ") + "." : "") + " 고르기에서 마음에 드는 것에 좋음·A컷을 눌러 주세요."
              : "이번에는 새 이미지가 나오지 않았어요." + (errs.length ? " 오류: " + errs.map((e) => e.title + " — " + e.error).slice(0, 2).join(" / ") : " 중지됐거나 생성이 막힌 것 같아요."), got > 0 ? "done" : "error");
          });
          ping(id, { title: "하이퍼 플로우 · 검수 보고", body: got > 0 ? "새 후보 " + got + "장이 나왔어요. 골라 주세요." : "그림이 나오지 않았어요. 보고를 확인해 주세요." });
        }
      }
    }
  }
  setInterval(() => { watch().catch(() => {}); }, 5000).unref();
  process.on("hs-project-trashed", (id) => { live.delete(id); });

  // ---------- 화면에서 부르는 것 ----------
  handle("ad:list", ({ id }) => read(id).orders.slice().reverse());

  handle("ad:order", async ({ id, text }) => {
    text = String(text || "").trim();
    if (!text) throw new Error("AI 디렉터에게 할 말을 적어 주세요.");
    const j = read(id);
    // 같은 일이 두 번 돌지 않게: 같은 말의 지시가 지금 돌고 있거나, '다시 진행'처럼 이어 달라는 말인데 이미 다른 지시가 돌고 있으면 새로 만들지 않는다
    //   (예전엔 막힘 해결이 다시 보낸 지시 + 사용자의 '다시 진행'이 함께 돌아 장면 리스트가 두 배가 됐다)
    const RUN = (x) => ["정리 중", "진행 중", "순서 대기"].includes(x.status) && (!x.ts || Date.now() - x.ts < 15 * 60000);
    const generic = /^(다시|이어서|계속)\s*(진행|해|시작|가)/.test(text.replace(/\s+/g, " "));
    const dupe = j.orders.find((x) => RUN(x) && (x.text === text || generic));
    if (dupe) { update(id, dupe.id, (x) => report(x, "direction", "같은 일이 이미 진행 중이라 새로 시작하지 않고 이어서 하고 있어요.")); return read(id).orders.slice().reverse(); }
    // 지시마다 따로 바로 진행한다 (다른 사람·다른 지시 뒤에 줄 세우지 않음)
    const wait = false;
    const o = { id: newId(), text, at: now(), ts: Date.now(), status: wait ? "순서 대기" : "정리 중", steps: [{ key: "think", role: "direction", title: "지시 분석 · 작업 배분", status: wait ? "대기" : "진행 중" }], reports: [] };
    if (wait) report(o, "direction", "앞의 지시를 하고 있어서 끝나는 대로 바로 이어서 할게요. (기다리는 지시 " + ((queue.get(id) || []).length + 1) + "개)");
    j.orders.push(o); write(id, j); ping(id);
    const start = async () => {
      update(id, o.id, (x) => { x.status = "정리 중"; x.steps[0].status = "진행 중"; });
      let plan;
      try {
        const g = await invoke("gen:read", { id });
        // "골라줘·선별·검수" + 컷/이미지 → 해석 없이 바로 AI 검수 (화면만 열고 끝나지 않게)
        const I = intentsOf(text);
        const hasA = (g.items || []).some((it) => (it.results || []).some((r) => r.aFile || r.aPick));
        if ((I.video || I.layer || I.ae || I.premiere) && hasA) {
          // 채택 컷으로 만드는 작업(레이어 분리·AE·프리미어·영상화)은 '골라 보기'로 새지 않게 제작 흐름으로 바로 넘긴다
          const ops = [];
          if (I.layer || I.ae) ops.push({ op: "layers", scene: "*" });
          if (I.ae || (I.layer && I.video)) ops.push({ op: "ae" });
          if (I.premiere) ops.push({ op: "premiere" });
          const aiVideo = I.video && !I.layer && !I.ae;
          plan = { reply: (I.layer ? "채택 컷을 하나씩 보고 이미지 속 요소를 모두 레이어로 나눈 뒤" + (I.ae || I.video ? " 애프터 이펙트에서 움직임을 붙여 장면을 만들게요." : " PSD로 정리할게요.") : aiVideo ? "채택 컷으로 영상화를 진행할게요. 생성 전에 개수·모델을 보여 드리고 한 번 승인받을게요. 나온 영상은 AI가 검수해서 디렉션에 안 맞으면 알아서 다시 만들어요." : "채택 컷으로 작업할게요."), direction: "", bible: "keep", scenes: { add: 0 }, rewrite: false, draw: "none", ops, video: aiVideo, plan: [] };
        } else if (!(I.video || I.layer || I.ae || I.premiere) && /(골라|고르|선별|검수|추천|채택)/.test(text) && /(a\s*컷|컷|이미지|결과|후보|사진)/i.test(text) && (g.items || []).some((x) => x.results.length)) {
          plan = { reply: "결과를 직접 보고 장면마다 가장 좋은 컷을 골라 볼게요.", direction: "", bible: "keep", scenes: { add: 0 }, rewrite: false, draw: "none", ops: [{ op: "review", scene: "*", confirm: /(채택|확정|받아|2k|다운)/i.test(text) }], plan: ["검수 담당: 장면마다 결과를 보고 추천 컷 고르기"] };
        } else {
          const r = await invoke("planner:ask", { id, role: "ad", rules: RULES, prompt: context(id, g) + (global.HF_CAPS ? "\n\n" + global.HF_CAPS.textFor() : "") + "\n\n## 사용자의 지시\n" + text });
          plan = parseJson(r.text);
        }
        if (!plan.video && I.video && hasA && !(plan.ops || []).some((x) => x && ["layers", "ae", "psd"].includes(x.op))) plan.video = true;
        const items = g.items || [], b = g.bible || {};
        const wantDraw = plan.draw && plan.draw !== "none";
        const sc = Number(plan.scenes && plan.scenes.add) || 0;
        const steps = [{ key: "think", role: "direction", title: "지시 분석 · 작업 배분", status: "완료" }];
        if (Array.isArray(plan.ops) && plan.ops.length) steps.push({ key: "ops", role: "planning", title: "바로 정리", status: "대기" });
        if (plan.sync && items.length) steps.push({ key: "sync", role: "planning", title: "새 기획에 맞게 장면 정리", status: "대기" });
        if (String(plan.direction || "").trim()) steps.push({ key: "dir", role: "direction", title: "방향 기록", status: "대기" });
        if (plan.bible === "make" || plan.bible === "update" || (wantDraw && !b.locked)) steps.push({ key: "bible", role: "direction", title: "스타일 가이드", status: "대기" });
        if ((sc > 0 && !(plan.sync && items.length)) || (wantDraw && !items.length)) { plan.scenes = Object.assign({ note: "" }, plan.scenes, { add: sc || 4 }); steps.push({ key: "scenes", role: "planning", title: "장면 만들기", status: "대기" }); }
        if (plan.rewrite && items.length && !plan.sync) steps.push({ key: "rewrite", role: "planning", title: "장면 프롬프트 고치기", status: "대기" });
        if (wantDraw) { steps.push({ key: "draw", role: "generate", title: "이미지 생성 (승인 후)", status: "대기" }); steps.push({ key: "review", role: "review", title: "검수·보고", status: "대기" }); }
        // 장면이 아직 없는 첫 기획: 바로 장면을 만들지 않고, 대략적인 시나리오부터 보여 주고 OK 받는 흐름으로 넘긴다
        if (!items.length && (sc > 0 || wantDraw) && !(Array.isArray(plan.ops) && plan.ops.length)) {
          update(id, o.id, (x) => { x.steps = [{ key: "think", role: "direction", title: "지시 분석 · 작업 배분", status: "완료" }]; x.status = "완료"; report(x, "direction", "처음 기획이라 대략적인 시나리오부터 정리해서 보여 드릴게요. 확인하신 뒤에 장면을 만들어요."); });
          await invoke("ad:auto", { id, text });
          return;
        }
        // 영상화는 A컷 영상 흐름(승인 → 생성 → AI 검수·자동 재생성 → 컷편집)으로 넘긴다
        if (plan.video) {
          update(id, o.id, (x) => { x.plan = plan; x.steps = steps.concat([{ key: "video", role: "generate", title: "영상화로 넘김", status: "완료" }]); x.status = "완료"; x.want = I;
            report(x, "direction", (plan.reply || "채택 컷으로 영상화를 진행할게요.") + "\n· 영상 담당에게 넘겼어요 — 영상 승인 카드가 뜨면 확인해 주세요.", "done"); });
          if (Array.isArray(plan.ops) && plan.ops.length) await applyOps(id, plan.ops).catch(() => {});
          await invoke("ad:auto", { id, text: text + " (채택 컷으로 영상화)" });
          return;
        }
        update(id, o.id, (x) => {
          x.want = I;
          x.plan = plan; x.steps = steps; x.status = "진행 중";
          report(x, "direction", (plan.reply || "알겠어요. 팀에 나눠서 진행할게요.") + (Array.isArray(plan.plan) && plan.plan.length ? "\n" + plan.plan.map((p) => "· " + p).join("\n") : ""));
        });
      } catch (e) {
        update(id, o.id, (x) => { x.steps[0].status = "오류"; });
        setFix(id, o.id, [{ op: null, err: e.message || String(e) }], { reorder: true });
        return;
      }
      run(id, o.id).catch(() => {});
    };
    start().catch(() => {});
    return read(id).orders.slice().reverse();
  });

  // 방향 잡기에서 정한 내용 그대로 작업 시작 (AI 해석 없이 정해진 순서로)
  handle("ad:start", async ({ id, count }) => {
    const g = await invoke("gen:read", { id });
    const b = g.bible || {}, items = g.items || [];
    const plan = { reply: "방향 잡기에서 정한 내용으로 시작할게요.", direction: "", bible: b.locked ? "keep" : String(b.promptCore || "").trim() ? "lock" : "make", bibleNote: "방향 잡기의 공연 정보·참고 이미지·무대 디자인을 기준으로", scenes: { add: items.length ? 0 : Math.max(1, Math.min(12, Number(count) || 6)), note: "방향 잡기에서 정한 공연 정보·스타일·무대 디자인 기준" }, rewrite: false, draw: "new", plan: [] };
    const steps = [{ key: "think", role: "direction", title: "방향 확인", status: "완료" }];
    if (plan.bible !== "keep") steps.push({ key: "bible", role: "direction", title: plan.bible === "lock" ? "스타일 고정" : "스타일 가이드", status: "대기" });
    if (plan.scenes.add) steps.push({ key: "scenes", role: "planning", title: "장면 만들기", status: "대기" });
    steps.push({ key: "draw", role: "generate", title: "이미지 생성 (승인 후)", status: "대기" }, { key: "review", role: "review", title: "검수·보고", status: "대기" });
    plan.plan = steps.slice(1).map((x) => ROLE_NAME[x.role] + ": " + x.title);
    const j = read(id);
    const o = { id: newId(), text: "방향 잡기에서 정한 대로 작업 시작", at: now(), status: "진행 중", steps, reports: [], plan };
    report(o, "direction", plan.reply + "\n" + plan.plan.map((p) => "· " + p).join("\n"));
    j.orders.push(o); write(id, j); ping(id);
    run(id, o.id).catch(() => {});
    return read(id).orders.slice().reverse();
  });

  // 그리기 담당이 기다리는 장면 (화면의 '확인하고 그리기'가 기존 승인 창을 연다)
  // Nano Banana 3 편집 승인 → 하나씩 실행
  // ---------- 막힘 해결: 이유·해결법을 보여 주고, 허락하면 앱이 고친 뒤 막힌 단계부터 이어서 ----------
  const FX = require("./fixes");
  function setFix(id, orderId, failed, extra) {
    const f0 = failed[0], d = FX.diagnose(f0 && f0.err);
    update(id, orderId, (x) => {
      x.fixN = (x.fixN || 0) + 1;
      x.gate = "fix"; x.status = "확인 필요"; x.fix = { code: d.code, why: d.why, how: d.how, allow: d.allow, pick: d.pick || "", detail: d.detail || "" };
      x.fixOps = failed.map((f) => f.op).filter(Boolean); if (extra && extra.reorder) x.fixReorder = true;
      report(x, "direction", "막혔어요: " + d.why + (d.detail && d.detail !== d.why ? "\n(" + d.detail + ")" : "") + "\n해결: " + d.how + (failed.length > 1 ? "\n같이 막힌 작업: " + failed.map((f) => f.op && f.op.op).filter(Boolean).join(", ") : ""), "error");
    });
    ping(id, { title: "하이퍼 플로우 · 확인이 필요해요", body: d.why.slice(0, 90) }, { refresh: true });
  }
  async function finishOrder(id, orderId, done) {
    update(id, orderId, (x) => { x.gate = null; x.fix = null; x.fixOps = null; if (done && done.length) report(x, "planning", done.map((t) => "· " + t).join("\n")); });
    // 지시에 있던 일이 다 됐는지 다시 확인하고 끝낸다
    const o2 = (read(id).orders || []).find((x) => x.id === orderId) || {};
    const W = o2.want || intentsOf(o2.text);
    const doneTxt = (o2.reports || []).map((r) => r.text).join("\n");
    const miss = [];
    if (W.layer && !/PSD|레이어/.test(doneTxt)) miss.push("레이어 분리");
    if (W.ae && !/애프터 이펙트 프로젝트/.test(doneTxt)) miss.push("애프터 이펙트 장면");
    if (miss.length) { setFix(id, orderId, [{ op: null, err: "아직 하지 못한 일: " + miss.join(", ") }]); return; }
    update(id, orderId, (x) => { x.status = "완료"; report(x, "direction", "지시하신 일을 마쳤어요.", "done"); });
    ping(id, { title: "하이퍼 플로우 · AI 디렉터", body: "지시하신 일을 마쳤어요." }, { refresh: true });
  }
  handle("ad:fix", async ({ id, orderId, action, file }) => {
    const o = read(id).orders.find((x) => x.id === orderId);
    if (!o || o.gate !== "fix") throw new Error("확인을 기다리는 작업이 없어요.");
    if (action === "skip") { update(id, orderId, (x) => { x.gate = null; x.status = "멈춤"; report(x, "direction", "여기서 멈췄어요. 같은 지시를 다시 보내거나 [다시 이어서]를 누르면 막힌 단계부터 해요."); }); return read(id).orders.slice().reverse(); }
    const d = FX.RULES.find((r) => r.code === (o.fix && o.fix.code)) || {};
    update(id, orderId, (x) => { x.gate = null; x.status = "진행 중"; report(x, "direction", "허락 확인했어요. " + (d.how ? "고치는 중: " + d.how : "다시 시도할게요.")); });
    (async () => {
      try {
        if (d.pick) { if (!file) throw new Error("프로그램 위치를 고르지 않았어요."); await invoke("edit:setAppPath", { kind: d.pick, file }); }
        for (const a of d.act || []) await invoke(a, { id }).catch((e) => { if (a !== "edit:psRestart") throw e; });
        if (d.wait === "gemini") { const t0 = Date.now(); while (Date.now() - t0 < 180000) { const gs = await invoke("gemini:state", {}).catch(() => ({})); if (gs && gs.ready) break; await new Promise((ok) => setTimeout(ok, 4000)); } }
        if (d.engine) { const st = await invoke("setup:status", {}); const alt = st.codex && st.codex.loggedIn ? "codex" : "gemini"; await invoke("planner:setEngine", { engine: alt }); await invoke("planner:setAdEngine", { engine: alt }); update(id, orderId, (x) => report(x, "direction", "기획 담당을 " + (alt === "codex" ? "ChatGPT" : "Gemini") + "로 바꿨어요.")); }
      } catch (e) { setFix(id, orderId, [{ op: (o.fixOps || [])[0] || null, err: e.message || String(e) }]); return; }
      // 지시 해석 단계에서 막혔던 것은 지시를 다시 보낸다
      if (o.fixReorder || !(o.fixOps || []).length && !(d.ops || []).length) {
        update(id, orderId, (x) => { x.status = "완료"; report(x, "direction", "고쳤어요. 같은 지시를 다시 진행해요.", "done"); });
        await invoke("ad:order", { id, text: o.text }); return;
      }
      if ((o.fixN || 0) >= 4) { update(id, orderId, (x) => { x.status = "멈춤"; report(x, "direction", "여러 번 고쳐 봤지만 같은 곳에서 막혀요. 진단 기록을 남겼어요 — 개발 요청이 필요해요: " + ((o.fix && o.fix.detail) || ""), "error"); }); return; }
      const r = await applyOps(id, (d.ops || []).concat(o.fixOps || []));
      if (!r.edits.length && r.after.length) { const r2 = await applyOps(id, r.after); r.done.push(...r2.done); r.failed.push(...r2.failed); }
      if (r.failed.length) return setFix(id, orderId, r.failed);
      if (r.edits.length) { update(id, orderId, (x) => { x.edits = r.edits; x.afterOps = r.after; x.gate = "edit"; x.status = "승인 대기"; report(x, "generate", "레이어로 뽑을 요소 " + r.edits.length + "개를 승인해 주세요 (Flow)."); }); ping(id, { title: "하이퍼 플로우 · 승인이 필요해요", body: "레이어 추출 " + r.edits.length + "건" }, { refresh: true }); return; }
      await finishOrder(id, orderId, r.done);
    })().catch((e) => setFix(id, orderId, [{ op: null, err: e.message || String(e) }]));
    return read(id).orders.slice().reverse();
  });
  handle("ad:editRun", async ({ id, orderId, skip, mode }) => {
    const o = read(id).orders.find((x) => x.id === orderId);
    if (!o || o.gate !== "edit") throw new Error("편집 승인을 기다리는 작업이 없어요.");
    // 레이어 분리를 나노바나나 3 대신 포토샵 자동 분리로 (생성 없이 · 무료) — 피사체/배경 위주라 요소별 분리는 덜 정교하다
    if (mode === "ps") {
      update(id, orderId, (x) => { x.gate = null; x.status = "진행 중"; const s2 = step(x, "edit"); if (s2) s2.status = "건너뜀"; report(x, "generate", "나노바나나 3 생성 없이 포토샵 자동 분리로 진행할게요."); });
      (async () => {
        const r2 = await applyOps(id, (o.afterOps || []).length ? o.afterOps : [{ op: "psd" }]);
        if (r2.failed.length) return setFix(id, orderId, r2.failed);
        await finishOrder(id, orderId, r2.done);
      })().catch((e) => setFix(id, orderId, [{ op: null, err: e.message || String(e) }]));
      return read(id).orders.slice().reverse();
    }
    if (skip) { update(id, orderId, (x) => { x.gate = null; x.status = "완료"; const s2 = step(x, "edit"); if (s2) s2.status = "건너뜀"; report(x, "generate", "이번엔 편집하지 않았어요."); }); return read(id).orders.slice().reverse(); }
    update(id, orderId, (x) => { x.gate = null; x.status = "그리는 중"; const s2 = step(x, "edit"); if (s2) s2.status = "진행 중"; report(x, "generate", "승인 확인했어요. Flow에서 편집을 시작해요."); });
    (async () => {
      const lines = [];
      for (const e of o.edits || []) {
        try { await invoke("gen:flowEdit", { id, itemId: e.itemId, mediaId: e.mediaId, action: e.action, object: e.object, prompt: e.prompt, hex: e.hex, approved: true }); lines.push("· " + e.title + ": 완료"); }
        catch (err) { lines.push("· " + e.title + ": 실패 — " + (err.message || err)); }
      }
      let tail = "", failed = [];
      const okAny = lines.some((l) => /완료/.test(l));
      if ((o.afterOps || []).length && okAny) {
        try { const r2 = await applyOps(id, o.afterOps); tail = r2.done.length ? "\n이어서: " + r2.done.join(" / ") : ""; failed = r2.failed || []; } catch (err) { failed = [{ op: o.afterOps[0], err: err.message || String(err) }]; }
      }
      if (!okAny) failed = [{ op: null, err: (lines.find((l) => /실패/.test(l)) || "편집이 하나도 되지 않았어요").replace(/^· [^:]+: 실패 — /, "") }];
      update(id, orderId, (x) => { const s2 = step(x, "edit"); if (s2) s2.status = okAny ? "완료" : "오류"; x.open = "cands"; report(x, "review", "편집 결과를 고르기 화면에 넣었어요.\n" + lines.join("\n") + tail); });
      if (failed.length) { setFix(id, orderId, failed); return; }
      await finishOrder(id, orderId, []);
      ping(id, { title: "하이퍼 플로우 · 편집 완료", body: lines.join(" ").slice(0, 100) }, { refresh: true, open: "cands" });
    })().catch(() => {});
    return read(id).orders.slice().reverse();
  });
  handle("ad:drawIds", ({ id, orderId }) => { const o = read(id).orders.find((x) => x.id === orderId); return (o && o.drawIds) || []; });
  handle("ad:skip", ({ id, orderId }) => {
    const so = read(id).orders.find((x) => x.id === orderId);
    if (so && so.auto) return invoke("ad:gate", { id, orderId, action: "cancel" });
    update(id, orderId, (x) => { for (const s of x.steps) if (s.status === "대기" || s.status === "승인 대기") s.status = "건너뜀"; x.status = "완료"; report(x, "generate", "이번에는 생성하지 않기로 했어요. 필요하면 다시 말해 주세요."); });
    return read(id).orders.slice().reverse();
  });
  // 보고 지우기: 끝났거나 멈춘 보고만 (진행 중인 것은 그대로)
  const DONE = (o) => !["정리 중", "진행 중", "승인 대기", "그리는 중"].includes(o.status);
  handle("ad:remove", ({ id, orderId, errorsOnly }) => {
    const j = read(id);
    j.orders = j.orders.filter((o) => !(DONE(o) && (orderId ? o.id === orderId : errorsOnly ? (o.status === "멈춤" || o.reports.some((r) => r.kind === "error")) : true)));
    write(id, j);
    return j.orders.slice().reverse();
  });
  handle("ad:retry", ({ id, orderId }) => {
    const ao = read(id).orders.find((x) => x.id === orderId);
    if (ao && ao.auto) {
      update(id, orderId, (x) => { for (const st of x.steps) if (st.status === "오류" || st.status === "진행 중") st.status = "대기"; x.status = "진행 중"; });
      auto.runAuto(id, orderId).catch(() => {});
      return read(id).orders.slice().reverse();
    }
    update(id, orderId, (x) => { for (const s of x.steps) if (s.status === "오류" && s.key !== "think") s.status = "대기"; x.status = "진행 중"; });
    run(id, orderId).catch(() => {});
    return read(id).orders.slice().reverse();
  });
  // 알림 카드에서 한 번에: 이 프로젝트용 Flow 창을 만들고(또는 이미 정해졌으면 그대로) 그 때문에 멈춘 작업을 바로 이어서 한다
  handle("flow:fixNoWin", async ({ id, make }) => {
    const j0 = read(id);
    if (!j0.flowUrl) { if (!make) throw new Error("이 프로젝트의 Flow 생성 창이 아직 없어요."); await invoke("gen:newFlowFor", { id }); }
    const NOWIN = /Flow 생성 창이 아직 없|FLOW_NOWIN|연결된 Flow 프로젝트가 없/;
    const hit = (o) => (o.fix && o.fix.code === "FLOW_NOWIN") || (o.status === "멈춤" && (o.steps || []).some((st) => st.status === "오류" && NOWIN.test(st.note || ""))) || (o.status === "멈춤" && NOWIN.test(((o.reports || []).slice(-1)[0] || {}).text || ""));
    const list = (read(id).orders || []).filter((o) => o.status !== "완료" && hit(o));
    for (const o of list) {
      update(id, o.id, (x) => { if (x.gate === "fix") { x.gate = null; x.fix = null; } report(x, "direction", "이 프로젝트의 Flow 생성 창을 정했어요. 멈춘 단계부터 이어서 할게요."); });
      try { await invoke("ad:retry", { id, orderId: o.id }); } catch {}
    }
    return { flowUrl: read(id).flowUrl || "", resumed: list.length };
  });
  // 한 번에 맡기기 (자료 → 이미지 → A컷 → 영상 → 컷편집)
  const auto = require("./autopilot")({ handle, invoke, workspace, settings, read, write, update, report, step, ping, parseJson, context, busy, enqueue, kick, now, newId });
};
