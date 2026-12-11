// 한 번에 맡기기 — "자료 줄게, 이미지 만들고 영상화해서 컷편집까지 넣어놔줘" 한 마디로 끝까지.
//   자료 읽기 → 스타일 방향 → 장면 구성 → [확인: 계획·비용·진행 방식] → 이미지 → A컷 고르기 → (단계마다 확인 모드면 영상 승인) → 영상 → 컷편집(mp4 + 프리미어 시퀀스)
// 생성(이미지·영상)은 반드시 사용자가 누른 승인 뒤에만 시작한다.
//   한 번에 끝까지: 처음 확인 한 번으로 이미지·영상까지 승인
//   단계마다 확인: 이미지 전 · 영상 전에 각각 확인
// A컷: AI가 고름 / 내가 고름 — 지시에서 읽고, 없으면 지난번에 고른 방식을 따른다(학습).
const fs = require("fs");
const path = require("path");

const IMG_MODEL = "Nano Banana 2.1";
const VID_MODEL = "Veo 3.1 Lite";
const PLAN_RULES = [
  "너는 영상 제작팀의 기획 담당이다. 이미지를 만들기 전에 글로 된 기획안을 먼저 정리한다.",
  "사용자의 지시와 프로젝트 폴더의 자료(00_자료·레퍼런스·brief.md)를 읽고, 자료에 없는 사실은 지어내지 말고 questions에 올린다.",
  "답은 JSON 하나만: {\"title\":\"작품 제목(한국어)\",\"logline\":\"한 문장 요약\",\"concept\":\"콘셉트 2~3문장\",\"synopsis\":\"스토리 — 처음부터 끝까지 관객이 보게 될 이야기 흐름을 도입·전개·절정·마무리가 보이게 5~7문장으로. 디렉션을 되풀이하지 말고 실제 장면과 감정의 변화를 이야기처럼\",\"tone\":\"색·질감·분위기 한 문장\",",
  " \"acts\":[{\"name\":\"1막 제목(짧게)\",\"from\":0,\"to\":13}],",
  " \"scenes\":[{\"act\":1,\"title\":\"장면 제목(짧게, 화면에 크게 들어갈 한 줄)\",\"seconds\":초,\"place\":\"장소·소재(짧게)\",\"content\":\"이 장면에서 전달할 내용 1~2문장\",\"visual\":\"그릴 이미지 — 주인공 형태(실제 장소면 정확한 장소 이름과 대표 시점), 샷 크기·카메라, 시간대·날씨·빛의 방향(자료·지시에 있는 대로, 없으면 장면 의도와 레퍼런스에 맞게 — 근거 없는 선택 금지), 주된 색 2~3개를 아트디렉터처럼 구체적으로 1~2문장\",\"caption\":\"화면 자막(없으면 빈칸)\",\"narration\":\"내레이션(없으면 빈칸)\",\"sound\":\"음향·음악 짧게\",\"motion\":\"영상 움직임 한국어 한 문장\",\"motionPrompt\":\"same motion in short English for a video model\"}],",
  " \"trends\":[\"반영한 최근 트렌드 (출처가 있으면 함께) 최대 3개 — 기록용\"],",
  " \"questions\":[\"클라이언트·사용자에게 확인할 것 최대 3개\"]}",
  "장면 사이에 샷 크기·밝기의 리듬을 만들고(미감 기준 D), 레퍼런스 폴더의 이미지를 직접 열어 색·빛·구도 기법을 tone과 visual에 반영한다.",
  "웹 검색을 쓸 수 있으면 이 분야의 최근 영상 트렌드(색·구도·편집 리듬·인기 연출)를 먼저 찾아보고, 작업 의도에 맞는 것만 반영한다.",
  "장면 순서는 이야기 흐름(도입-전개-절정-마무리)이 보이게. 특별한 지시가 없으면 사람(인물)은 넣지 않고 조형적인 무대 영상 스타일로. 이미지에 글자·로고·실존 인물 얼굴을 넣지 않는다.",
].join("\n");
// 분야별 기획 기준 — 최신 흐름은 기획 담당이 웹에서 직접 찾아 보태고, 찾은 것은 trends에 적는다
const FIELD_GUIDE = {
  "공연": "무대 LED 배경 영상. 사람 없이 조형적인 배치, 곡·장면 흐름에 맞춘 루프 가능한 움직임, 무대 조명과 어울리는 색.",
  "숏폼": "9:16 세로. 첫 1~2초 안에 눈길을 끄는 장면, 빠른 컷 전환, 화면 가운데에 핵심, 위아래 자막 자리 비우기.",
  "홍보영상": "브랜드·제품이 분명히 보이는 구성. 도입-문제-해결-마무리, 마지막에 로고·문구 자리(글자는 후반에서 얹음).",
  "미디어파사드": "건물 외벽 맵핑. 창문·기둥 같은 건물 구조를 따라 움직이는 그래픽, 아주 넓은 가로 비율, 멀리서도 읽히는 큰 형태와 강한 명암.",
  "미디어아트": "전시용 몰입형 영상. 제너러티브·추상 형태, 천천히 변하는 루프, 관람객이 머무르는 시간을 고려한 리듬.",
  "행사": "기업·행사 오프닝·브릿지. 깔끔한 그래픽과 브랜드 색, 연사 등장 전후 전환에 쓰기 좋은 구성.",
  "뮤직비디오": "곡의 분위기와 박자에 맞춘 장면 전환, 반복되는 시각 모티프, 영화 같은 조명.",
};
const fieldGuide = (f) => { const k = Object.keys(FIELD_GUIDE).find((x) => String(f || "").startsWith(x)); return k ? FIELD_GUIDE[k] : ""; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 지시에서 진행 방식·A컷 고르는 사람 읽기 (없으면 null)
function readMode(t) {
  t = String(t || "");
  const flow = /(단계마다|단계별|하나씩\s*(확인|컨펌)|중간(에|중간)?\s*(확인|컨펌)|확인\s*받으면서|컨펌\s*받으면서)/.test(t) ? "step"
    : /(한\s*번에|한번에|쭉|끝까지|알아서\s*(다|끝까지|진행)|중간\s*확인\s*없이|넣어\s*놔|넣어\s*둬)/.test(t) ? "oneshot" : null;
  const pick = /(내가\s*(고를|골라|고르|컨펌|확인|선택|볼게|정할)|직접\s*(고를|골라|고르|선택))/.test(t) ? "me"
    : /((AI|ai|에이아이|니|네|너|클로드)가?\s*(알아서\s*)?(골라|고르|컨펌|선택|정해)|알아서\s*(골라|고르|선택))/.test(t) ? "ai" : null;
  const video = /(영상|비디오|모션|움직|영상화|컷\s*편집|편집)/.test(t);
  const edit = /(컷\s*편집|편집|이어\s*붙|시퀀스|프리미어|한\s*편으로|합쳐)/.test(t) || (video && /(넣어\s*놔|완성|끝까지)/.test(t));
  const n = Number((/(\d{1,2})\s*(개|컷|장면|장)/.exec(t) || [])[1]) || 0;
  return { flow, pick, video, edit, n };
}

module.exports = function ({ handle, invoke, workspace, settings, read, write, update, report, step, ping, parseJson, context, busy, enqueue, kick, now, newId }) {
  const projDir = (id) => workspace().projDir(id);
  const pj = (id) => { try { return JSON.parse(fs.readFileSync(path.join(projDir(id), "project.json"), "utf8")); } catch { return {}; } };
  const vidPreset = () => { let s = {}; try { s = settings.publicView() || {}; } catch {} return { model: /^(Veo|Omni)/i.test(s.videoModel || "") ? s.videoModel : VID_MODEL, count: [1, 2, 4].includes(Number(s.videoCount)) ? Number(s.videoCount) : 1 }; };
  const retryMax = () => { try { const n = Number(settings.publicView().videoRetry); return Number.isFinite(n) ? Math.max(0, Math.min(6, n)) : 3; } catch { return 3; } };
  const vidLabel = () => { const v = vidPreset(); let r = 3; try { const n = Number(settings.publicView().videoRetry); if (Number.isFinite(n)) r = n; } catch {} return v.model + (v.count > 1 ? " · 장면당 " + v.count + "개" : "") + (r ? " · 디렉션에 안 맞으면 AI가 장면당 최대 " + r + "번 다시" : ""); };
  const learned = () => { try { return settings.publicView().autopilot || {}; } catch { return {}; } };
  const learn = (o) => { try { settings.update({ autopilot: Object.assign({}, learned(), o) }); } catch {} };

  const STEPS = (want, flow) => [
    { key: "read", role: "direction", title: "자료·지시 읽기" },
    { key: "plan", role: "planning", title: "기획안 (글)" },
    { key: "tgate", role: "direction", title: "시나리오 확인" }, // 처음 기획은 진행 방식과 상관없이 대략적인 시나리오를 먼저 보고 OK 받는다
    { key: "bible", role: "direction", title: "스타일 방향" },
    { key: "scenes", role: "planning", title: "장면 구성" },
    { key: "gate", role: "direction", title: "계획 확인 (승인)" },
    { key: "images", role: "generate", title: "이미지 생성" },
    { key: "pick", role: "review", title: "A컷 고르기" },
  ].concat(want.video ? [
    flow === "step" ? { key: "vgate", role: "direction", title: "영상 승인" } : null,
    { key: "video", role: "generate", title: "영상 만들기" },
  ].filter(Boolean) : [])
    .concat(want.video && want.edit ? [{ key: "edit", role: "review", title: "컷편집 (mp4 + 프리미어)" }] : [])
    .filter(Boolean).map((s) => Object.assign({ status: "대기" }, s));

  // ---------- 시작 ----------
  handle("ad:auto", async ({ id, text }) => {
    const raw = String(text || "").trim();
    // '이어서 진행'·'다시 진행'은 새로 처음부터 하지 않는다: 돌고 있는 일이 있으면 그대로 두고, 멈춘 일이 있으면 멈춘 단계부터 잇는다
    //   (예전엔 말할 때마다 자료 읽기부터 새로 돌아 장면 리스트가 겹겹이 쌓였다)
    {
      const generic = !raw || /^(이대로\s*)?(다시|이어서|계속)\s*(이어서\s*)?(진행|해|시작|가|만들)/.test(raw.replace(/\s+/g, " "));
      const autos = read(id).orders.filter((x) => x.auto).slice().reverse();
      const live = autos.find((x) => x.status === "진행 중" && (!x.ts || Date.now() - x.ts < 15 * 60000));
      if (live && generic) { update(id, live.id, (x) => report(x, "direction", "지금 이 일을 하고 있어요. 새로 시작하지 않고 이어서 할게요.")); return read(id).orders.slice().reverse(); }
      const stopped = autos.find((x) => x.status === "멈춤" || x.gate === "fix");
      if (stopped && generic && autos[0] === stopped && (!stopped.ts || Date.now() - stopped.ts < 48 * 3600000)) {
        update(id, stopped.id, (x) => { x.gate = null; for (const st of x.steps) if (st.status === "오류" || st.status === "진행 중") st.status = "대기"; x.status = "진행 중"; report(x, "direction", "멈췄던 단계부터 이어서 할게요."); });
        runAuto(id, stopped.id).catch(() => {});
        return read(id).orders.slice().reverse();
      }
    }
    text = raw || "넣어 둔 자료로 이미지 만들고 영상화해서 컷편집까지 해줘";
    const m = readMode(text), L = learned();
    const want = { video: m.video || /^(video|motion)$/.test(pj(id).mode || ""), edit: m.edit };
    if (want.video && !/이미지만|영상\s*(은|는)\s*(빼|말고)/.test(text) && m.edit === false && /(완성|넣어\s*놔)/.test(text)) want.edit = true;
    // 이미 고른 채택 컷이 있고 '그걸로 영상(편집)'을 시키면: 기획·이미지 단계를 건너뛰고 있는 채택 컷으로 바로 영상 → 컷편집
    let fromA = 0;
    try {
      const g0 = await invoke("gen:read", { id });
      fromA = (g0.items || []).filter((it) => it.results.some((r) => r.aFile || r.aPick)).length;
      const aArch = (g0.archive || []).filter((it) => (it.results || []).some((r) => r.aFile || r.aPick));
      const useA = /(채택|A\s*컷|에이컷|골라\s*진|골라\s*둔|고른|있는|기존|만들어\s*둔|만든)[^.\n]{0,24}(영상|움직|모션|편집)|(영상화|영상으로)[^.\n]{0,12}(채택|A\s*컷|고른|있는)/i.test(text) && !/(새로|처음부터|다시\s*기획|다시\s*짜|새\s*기획)/.test(text);
      // 실수로 보관함에 들어간 채택 컷 장면이 있으면 되살린다
      if (useA && !fromA && aArch.length) {
        await invoke("gen:unarchive", { id, ids: aArch.map((x) => x.id) }); fromA = aArch.length;
        // 같은 제목으로 새로 만든 빈 장면(아직 결과 없음)은 보관함으로 — 같은 장면이 두 번 보이지 않게
        const norm = (t) => String(t || "").replace(/\s+/g, "");
        const g1 = await invoke("gen:read", { id }), back = new Set(aArch.map((x) => norm(x.title)));
        const dup = (g1.items || []).filter((it) => !it.results.length && back.has(norm(it.title))).map((x) => x.id);
        if (dup.length) await invoke("gen:archive", { id, keepIds: (g1.items || []).map((x) => x.id).filter((x) => !dup.includes(x)), reason: "채택 컷 장면을 되살리며 빈 중복 장면 정리" });
      }
      if (!useA) fromA = 0;
    } catch {}
    if (fromA) want.video = true;
    const steps = fromA
      ? [{ key: "vgate", role: "direction", title: "영상 승인" }, { key: "video", role: "generate", title: "영상 만들기" }].concat(want.edit || /편집/.test(text) ? [{ key: "edit", role: "review", title: "컷편집 (mp4 + 프리미어)" }] : []).map((x) => Object.assign({ status: "대기" }, x))
      : STEPS(want, m.flow || L.flow || "step");
    if (fromA && /편집/.test(text)) want.edit = true;
    const o = {
      id: newId(), auto: true, text, at: now(), status: "진행 중", reports: [],
      mode: { flow: m.flow || L.flow || "", pick: m.pick || L.pick || "", fromText: { flow: !!m.flow, pick: !!m.pick } },
      want, count: m.n, steps, fromA: !!fromA,
    };
    if (fromA) report(o, "direction", "알겠어요. 이미 고른 채택 컷 " + fromA + "개로 바로 영상을 만들어요 — 기획·이미지는 다시 하지 않아요." + (want.edit ? " 영상이 다 되면 컷편집(mp4 + 프리미어 시퀀스)까지 이어서 해요." : "") + " 먼저 영상 승인을 눌러 주세요.");
    else report(o, "direction", "알겠어요. 자료를 읽고 기획안(글)부터 정리할게요" + ((m.flow || L.flow || "step") !== "oneshot" ? " — 기획안을 확인받은 뒤" : " → 그다음") + " 스타일 방향과 장면을 잡고, 그리기 전에 계획을 한 번 보여 드릴게요." +
      (want.video ? " 그다음 이미지 → A컷 → 영상" + (want.edit ? " → 컷편집(mp4 + 프리미어 시퀀스)" : "") + "까지 이어서 해요." : ""));
    const j = read(id); j.orders.push(o); write(id, j); ping(id);
    const go = () => runAuto(id, o.id).catch(() => {});
    go(); // 지시마다 따로 바로 진행
    return read(id).orders.slice().reverse();
  });

  // 확인 카드에서 누른 것: 계획 승인(진행 방식·A컷 방식 포함) / 영상 승인 / 고르기 끝 / 이번엔 안 함
  // 콘티(기획안) 데이터: 마지막 기획안 → 없으면 지시 기록의 기획안 → 없으면 지금 장면 리스트로
  handle("ad:conti", ({ id }) => {
    let c = null;
    try { c = JSON.parse(fs.readFileSync(path.join(projDir(id), "00_기획", "콘티.json"), "utf8")); } catch {}
    if (!c) { const o = read(id).orders.slice().reverse().find((x) => x.planDoc && (x.planDoc.scenes || []).length); if (o) c = Object.assign({}, o.planDoc); }
    return c;
  });
  handle("ad:readRep", ({ id }) => {
    let j; try { j = JSON.parse(fs.readFileSync(path.join(projDir(id), "00_기획", "자료확인.json"), "utf8")); } catch { return null; }
    j.imageUrls = (j.images || []).map((rel) => path.join(projDir(id), rel)).filter((f) => fs.existsSync(f)).map((f) => "/file?p=" + encodeURIComponent(f));
    const o = read(id).orders.slice().reverse().find((x) => x.auto && (x.gate === "read" || x.chosenDir));
    if (o) { j.orderId = o.id; j.waiting = o.gate === "read"; j.chosen = o.chosenDir ? (j.directions || []).findIndex((d) => d.title === o.chosenDir.title) : -1; }
    return j;
  });
  handle("ad:gate", async ({ id, orderId, action, flow, pick, seconds }) => {
    const o = read(id).orders.find((x) => x.id === orderId);
    if (!o || !o.auto) throw new Error("이 작업을 찾지 못했어요.");
    if (action === "cancel") {
      update(id, orderId, (x) => { for (const s of x.steps) if (s.status !== "완료") s.status = "건너뜀"; x.status = "완료"; x.gate = null; report(x, "direction", "여기서 멈췄어요. 만든 것은 그대로 남아 있어요."); });
      return read(id).orders.slice().reverse();
    }
    if (o.gate === "read" && action === "approve") {
      const ds = (o.readRep && o.readRep.directions) || [], k = Math.max(0, Math.min(ds.length - 1, Number(pick) || 0));
      update(id, orderId, (x) => { x.chosenDir = ds[k] || null; step(x, "read").status = "완료"; x.gate = null; x.status = "진행 중"; report(x, "direction", (k + 1) + "안 「" + ((ds[k] || {}).title || "") + "」으로 기획을 시작할게요."); });
    } else if (o.gate === "text" && action === "approve") {
      update(id, orderId, (x) => { step(x, "tgate").status = "완료"; x.gate = null; x.status = "진행 중"; report(x, "direction", "시나리오 확인했어요. 이 시나리오대로 스타일 방향과 장면(그릴 이미지)을 정리할게요."); });
    } else if (o.gate === "plan" && action === "approve") {
      const f = flow === "oneshot" ? "oneshot" : "step", p = pick === "ai" ? "ai" : "me";
      learn({ flow: f, pick: p });
      update(id, orderId, (x) => {
        x.mode = Object.assign({}, x.mode, { flow: f, pick: p });
        x.approved = { images: true, video: f === "oneshot", at: now() };
        if (Number(seconds) > 0) x.secEach = Number(seconds);
        // 진행 방식이 바뀌었으면 영상 승인 단계를 맞춘다
        const has = x.steps.some((s) => s.key === "vgate");
        if (x.want.video && f === "step" && !has) x.steps.splice(x.steps.findIndex((s) => s.key === "video"), 0, { key: "vgate", role: "direction", title: "영상 승인", status: "대기" });
        if (f === "oneshot" && has) x.steps = x.steps.filter((s) => s.key !== "vgate");
        step(x, "gate").status = "완료"; x.gate = null; x.status = "진행 중";
        report(x, "direction", "승인 확인했어요. " + (f === "oneshot" ? "끝까지 이어서 진행할게요." : "이미지부터 만들고, 영상 전에 다시 확인받을게요.") + " A컷은 " + (p === "ai" ? "제가 골라서 이유와 함께 보고할게요." : "직접 골라 주세요 (하트)."));
      });
    } else if (o.gate === "video" && action === "approve") {
      update(id, orderId, (x) => { x.approved = Object.assign({}, x.approved, { video: true }); step(x, "vgate").status = "완료"; x.gate = null; x.status = "진행 중"; report(x, "direction", "영상 승인 확인했어요. 만들기 시작할게요."); });
    } else if (o.gate === "pick" && action === "picked") {
      update(id, orderId, (x) => { x.gate = null; x.status = "진행 중"; });
    } else throw new Error("지금 기다리는 확인이 아니에요.");
    runAuto(id, orderId).catch(() => {});
    return read(id).orders.slice().reverse();
  });

  // 기획안 확인을 기다리는 중에 채팅으로 고칠 점을 말하면 → 기획안을 고쳐서 다시 보여 준다
  handle("ad:waitingText", ({ id }) => { const o = read(id).orders.slice().reverse().find((x) => x.auto && x.gate === "text"); return o ? o.id : null; });
  handle("ad:revisePlan", async ({ id, orderId, text }) => {
    const o = read(id).orders.find((x) => x.id === orderId);
    if (!o || o.gate !== "text") throw new Error("기획안 확인을 기다리는 작업이 없어요.");
    text = String(text || "").trim() || "이번 시나리오는 별로예요. 방향을 바꿔 새로 짜 주세요 (이전 안과 다른 콘셉트로).";
    update(id, orderId, (x) => { x.gate = null; x.status = "진행 중"; x.text = x.text + "\n[수정 요청] " + text; x.planFix = (x.planFix || []).concat([text]); step(x, "plan").status = "대기"; x.textOk = false; step(x, "tgate").status = "대기"; report(x, "planning", "말씀하신 대로 기획안을 고칠게요: " + text); });
    runAuto(id, orderId).catch(() => {});
    return read(id).orders.slice().reverse();
  });

  // ---------- 진행 ----------
  const setS = (id, oid, key, status, note) => update(id, oid, (x) => { const s = step(x, key); if (s) { s.status = status; if (note != null) s.note = note; } });
  const waitGate = (id, oid, gate, text, notify) => {
    update(id, oid, (x) => { x.gate = gate; x.status = "승인 대기"; report(x, "direction", text); });
    ping(id, { title: "하이퍼 플로우 · 확인이 필요해요", body: notify || text.slice(0, 100) }, { refresh: true });
  };
  async function until(fn, ms, every) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(every || 4000); } return false; }

  async function runAuto(id, oid) {
    const bk = id + "|" + oid;
    if (busy.has(bk)) return;
    busy.add(bk);
    let cur = null;
    try {
      for (;;) {
        const o = read(id).orders.find((x) => x.id === oid);
        if (!o || o.status === "완료" || o.gate) return;
        const s = o.steps.find((x) => x.status === "대기" || x.status === "진행 중" || x.status === "오류");
        if (!s) {
          update(id, oid, (x) => { x.status = "완료"; report(x, "direction", doneText(x), "done"); });
          ping(id, { title: "하이퍼 플로우 · 끝났어요", body: doneText(read(id).orders.find((x) => x.id === oid)).slice(0, 120) }, { refresh: true });
          return;
        }
        cur = s.key;
        setS(id, oid, s.key, "진행 중");
        const r = await STEP[s.key](id, o);
        if (r === "wait") return; // 확인을 기다린다
        setS(id, oid, s.key, "완료");
        ping(id, null, { refresh: true });
      }
    } catch (e) {
      update(id, oid, (x) => { const st = cur && step(x, cur); if (st) { st.status = "오류"; st.note = String(e.message || e); } x.status = "멈춤"; report(x, (st && st.role) || "direction", "막혔어요: " + (e.message || e) + " — 고친 뒤 '다시 이어서'를 누르면 여기서부터 이어서 해요.", "error"); });
      ping(id, { title: "하이퍼 플로우 · 작업이 멈췄어요", body: String(e.message || e).slice(0, 100) });
    } finally { busy.delete(bk); }
  }
  function doneText(o) {
    const out = o.outputs || {};
    return "다 끝났어요." + (out.mp4 ? "\n· 컷편집 영상: " + out.mp4 : "") + (out.xml ? "\n· 프리미어 시퀀스: " + out.xml : "") + (out.note ? "\n· " + out.note : "") +
      (!o.want.video ? "\n· A컷은 01_시안 폴더에 있어요." : "");
  }

  const STEP = {
    // 자료·레퍼런스를 실제로 다 읽고(문서는 글자를 뽑고, 그림·PDF는 AI가 직접 열어 봄) 정확한 내용으로 확인 보고 + 작업 방향 2~3안을 제안한다.
    // 사용자가 방향을 고를 때까지 기획을 시작하지 않는다. (자료가 없으면 지시만으로 진행)
    async read(id, o) {
      const p = pj(id);
      if (o.readDone) return;
      const pd = projDir(id), docs = require("./docs");
      const walk = (d, depth) => { let out = []; try { for (const f of fs.readdirSync(d)) { if (f.startsWith(".") || f.startsWith("~$")) continue; const fp = path.join(d, f), st = fs.statSync(fp); if (st.isDirectory()) { if (depth < 2) out = out.concat(walk(fp, depth + 1)); } else out.push(fp); } } catch {} return out; };
      // 문서(PDF·PPT·워드·한글·엑셀) 안의 그림을 레퍼런스/자료이미지로 꺼내 둔다 — 출처 쪽·주변 글과 함께
      let docImgs = [], docErr = [];
      try { const r0 = await require("./docimages").extractAll(pd); docImgs = r0.items; docErr = r0.errors; } catch (e) { docErr = [String(e.message || e)]; }
      const files = walk(path.join(pd, "00_자료"), 0).concat(walk(path.join(pd, "레퍼런스"), 0).filter((f) => !/[\\/]자료이미지[\\/]/.test(f))).slice(0, 60);
      if (!p.intent) { p.intent = o.text; await invoke("project:save", { id, project: p }).catch(() => {}); }
      if (!files.length && !docImgs.length) { update(id, o.id, (x) => { x.readDone = true; report(x, "direction", "올린 자료가 없어서 지시만으로 정리했어요. 화면 비율 " + (p.ratio || "16:9") + (p.seconds ? " · 길이 " + p.seconds + "초" : "") + "로 진행해요."); }); return; }
      update(id, o.id, (x) => report(x, "direction", "올린 자료 " + files.length + "개를 하나씩 열어 읽는 중이에요…"));
      const IMG = /\.(png|jpe?g|webp|gif)$/i, texts = [], images = [], pdfs = [], unread = [];
      let budget = 60000;
      for (const f of files) {
        const rel = path.relative(pd, f).replace(/\\/g, "/");
        if (IMG.test(f)) { if (images.length < 10) images.push(f); else unread.push(rel + " (그림이 많아 10장까지만 봤어요)"); continue; }
        if (/\.pdf$/i.test(f)) { pdfs.push(rel); continue; }
        if (/\.hwp$/i.test(f)) { unread.push(rel + " (구버전 한글 파일 — PDF나 HWPX로 다시 저장해 주세요)"); continue; }
        let e = null; try { e = docs.extract(f); } catch (er) { e = { error: er.message }; }
        if (!e || e.error || !String(e.text || "").trim()) { unread.push(rel + (e && e.error ? " (" + e.error + ")" : " (글자를 뽑지 못함)")); continue; }
        const t = String(e.text).slice(0, Math.max(2000, budget)); budget -= t.length; texts.push("### 파일: " + rel + "\n" + t);
      }
      // 큰 그림부터 최대 16장을 AI가 직접 본다 (나머지도 목록·파일은 남아 장면 짤 때 쓸 수 있음)
      const docShown = docImgs.slice().sort((a, b) => (b.w * b.h) - (a.w * a.h)).slice(0, 16);
      const R = [
        "너는 공연·영상 프로젝트의 아트디렉터다. 클라이언트가 올린 자료를 빠짐없이 직접 읽고, 정확한 사실만으로 보고한 뒤 작업 방향을 제안한다.",
        "규칙: 자료에 적힌 것만 사실로 쓰고 모든 사실에 출처 파일 이름을 붙인다. 자료에 없는 숫자·날짜·장소는 지어내지 말고 unknown에 질문으로 올린다. 자료끼리 다르면 conflicts에 적는다.",
        "그림 파일과 PDF는 경로를 직접 열어서 본다. 열지 못한 파일은 files에 read:false로 적는다.",
        "방향(directions)은 2~3개, 서로 확실히 다르게: 각각 무엇을(idea), 왜 이 자료에 맞는지(why, 근거 파일 이름), 화면·분위기 키워드(look). 자료의 요구를 어기는 방향은 내지 않는다.",
        "fill에는 자료에서 확실히 읽은 값만: screen(예 7680x1080), ratio, seconds(숫자), due, purpose, must, avoid, venue, event. 모르면 빼라.",
        "'자료 문서 속 그림'은 한 장씩 직접 열어 보고 docImages에 적는다: what(무엇이 보이는지 한 줄), use(장소·건물 / 사물·소품 / 의상·인물 / 무드·스타일 / 도면·배치 / 로고·글자·표 / 기타 중 하나), scene(자료의 어느 장면·내용과 관련 있는지 — 그 쪽의 글 기준, 모르면 빈칸). 짐작으로 쓰지 않는다.",
        'JSON만: {"summary":"자료 전체 요약 2~3문장","docImages":[{"file":"레퍼런스/자료이미지/…","what":"","use":"","scene":""}],"files":[{"name":"","read":true,"gist":"한 줄"}],"facts":[{"k":"항목","v":"내용","src":"파일"}],"unknown":["확인할 질문"],"conflicts":["자료끼리 다른 점"],"directions":[{"title":"","idea":"","why":"","look":""}],"fill":{}}',
      ].join("\n");
      const prompt = "## 사용자 지시\n" + o.text + "\n\n## 프로젝트 정보\n" + JSON.stringify({ name: p.name, intent: p.intent, screen: p.screen, ratio: p.ratio, seconds: p.seconds }) +
        "\n\n## 문서에서 뽑은 글\n" + (texts.join("\n\n") || "(없음)") +
        (pdfs.length ? "\n\n## PDF (직접 열어서 읽을 것, 프로젝트 폴더 기준)\n" + pdfs.map((x) => "- " + x).join("\n") : "") +
        (images.length ? "\n\n## 그림 (직접 열어서 볼 것)\n" + images.map((f) => "- " + path.relative(pd, f).replace(/\\/g, "/")).join("\n") : "") +
        (docShown.length ? "\n\n## 자료 문서 속 그림 (앱이 문서에서 꺼낸 것 — 직접 열어 볼 것, 〔출처 · 쪽〕과 그 쪽의 글)\n" + docShown.map((x) => "- " + x.file + " 〔" + x.src + " · " + x.where + "〕" + (x.context ? " 글: " + x.context.slice(0, 200) : "")).join("\n") : "") +
        (unread.length ? "\n\n## 앱이 읽지 못한 파일\n" + unread.map((x) => "- " + x).join("\n") : "");
      const rr = await invoke("planner:ask", { id, rules: R, images: images.concat(docShown.map((x) => path.join(pd, x.file))), prompt });
      let j; try { j = parseJson(rr.text); } catch { throw new Error("자료 확인 결과를 정리하지 못했어요. 다시 이어서를 눌러 주세요."); }
      j.files = (j.files || []).concat(unread.map((u) => ({ name: u, read: false, gist: "" })));
      try { if (Array.isArray(j.docImages) && j.docImages.length) require("./docimages").annotate(pd, j.docImages); } catch {}
      // 비어 있는 작업 설명만 자료에서 읽은 값으로 채운다 (사용자가 적은 값은 건드리지 않음)
      const f = j.fill || {}, filled = [];
      if (f.screen) { const m = String(f.screen).replace(/\s/g, "").match(/(\d{2,5})[x×*](\d{2,5})/); f.screen = m ? m[1] + "x" + m[2] : ""; } // "16:9" 같은 비율이 화면 규격 칸에 들어가 ':9'로 보이던 문제
      for (const k of ["screen", "ratio", "seconds", "due", "purpose", "must", "avoid"]) if (f[k] && !String(p[k] || "").trim()) { p[k] = k === "seconds" ? Number(String(f[k]).replace(/[^\d.]/g, "")) || p[k] : String(f[k]); filled.push(k); }
      if (filled.length) await invoke("project:save", { id, project: p }).catch(() => {});
      const dir = path.join(pd, "00_기획"); fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "자료확인.json"), JSON.stringify(Object.assign({ at: now(), filled, images: images.map((f) => path.relative(pd, f).replace(/\\/g, "/")) }, j), null, 2), "utf8");
      const dirs = (j.directions || []).slice(0, 3);
      const md = ["## 자료 확인", j.summary || "", "", "**읽은 자료**", ...(j.files || []).map((x) => (x.read === false ? "✗ " : "✓ ") + x.name + (x.gist ? " — " + x.gist : "")), "",
        (j.facts || []).length ? "**자료에서 확인한 사실**" : "", ...(j.facts || []).slice(0, 14).map((x) => "· " + x.k + ": " + x.v + (x.src ? "  〔" + x.src + "〕" : "")), "",
        (j.conflicts || []).length ? "**자료끼리 다른 점**\n" + j.conflicts.map((x) => "· " + x).join("\n") : "", (j.unknown || []).length ? "**확인이 필요한 것**\n" + j.unknown.map((x) => "· " + x).join("\n") : "", "",
        "**작업 방향 제안**", ...dirs.map((d, i) => (i + 1) + "안 「" + (d.title || "") + "」 — " + (d.idea || "") + (d.why ? "\n   근거: " + d.why : "") + (d.look ? "\n   느낌: " + d.look : "")),
        filled.length ? "\n(작업 설명의 빈칸 " + filled.length + "개를 자료 내용으로 채웠어요)" : ""].filter((x) => x !== "").join("\n");
      // 채팅에는 짧게: 몇 개를 읽었고 방향이 몇 안인지 — 자세한 건 개요·기획안 문서에서
      void md;
      update(id, o.id, (x) => { x.readDone = true; x.readRep = { summary: j.summary || "", directions: dirs }; report(x, "direction", "올린 자료 " + (j.files || []).filter((y) => y.read !== false).length + "개를 읽었어요" + (docImgs.length ? " · 문서 속 그림 " + docImgs.length + "장을 레퍼런스/자료이미지로 꺼냈어요(장면에 맞는 것만 씀)" : "") + (docErr.length ? " · 그림을 못 꺼낸 문서 " + docErr.length + "개" : "") + ((j.unknown || []).length ? " · 확인할 것 " + j.unknown.length + "개" : "") + ((j.conflicts || []).length ? " · 자료끼리 다른 점 " + j.conflicts.length + "개" : "") + ". 작업 방향 " + dirs.length + "안을 개요와 [기획안 보기]에 정리해 두었어요."); });
      if (!dirs.length) return;
      waitGate(id, o.id, "read", "자료를 확인했어요. 위의 방향 중 하나를 고르시면 그 방향으로 기획을 시작해요. 고칠 점이 있으면 채팅으로 말해 주세요.", "자료 확인 · 방향을 골라 주세요");
      return "wait";
    },
    async plan(id, o) {
      const p = pj(id);
      // 기획 원본은 하나: 기획 스튜디오(또는 이전 기획)에서 만든 스토리·콘티가 있으면 그대로 쓴다 — '다시/새로 기획'이라고 하거나 고칠 점이 있을 때만 새로 쓴다
      if (!(o.planFix || []).length && !/(다시|새로)\s*(기획|짜|써)|기획\s*(을\s*)?(다시|새로)/.test(o.text || "")) {
        let c0 = null; try { c0 = JSON.parse(fs.readFileSync(path.join(projDir(id), "00_기획", "콘티.json"), "utf8")); } catch {}
        if (c0 && Array.isArray(c0.scenes) && c0.scenes.length) {
          update(id, o.id, (x) => {
            x.planDoc = { file: c0.file || "", title: c0.title || "", logline: c0.logline || "", concept: c0.concept || "", synopsis: c0.synopsis || "", tone: c0.tone || "", questions: (c0.questions || []).slice(0, 8), scenes: c0.scenes.slice(0, 12), acts: c0.acts || [], video: !!o.want.video, at: Date.now(), reused: true };
            report(x, "planning", "이미 정리된 스토리·콘티" + (c0.source === "studio" ? "(기획 스튜디오)" : "") + "를 그대로 써요 — " + (c0.title ? "「" + c0.title + "」 · " : "") + "장면 " + c0.scenes.length + "개. 새로 짜려면 '기획 다시 짜줘'라고 말해 주세요.");
          });
          return;
        }
      }
      const n = Math.max(2, Math.min(12, o.count || Math.round((Number(p.seconds) || 30) / 6) || 5));
      const g = await invoke("gen:read", { id });
      const chosen = o.chosenDir ? "\n\n## 사용자가 고른 작업 방향 (반드시 이 방향으로)\n" + JSON.stringify(o.chosenDir) + (o.readRep && o.readRep.summary ? "\n## 자료 요약\n" + o.readRep.summary + "\n(자세한 사실은 00_기획/자료확인.json)" : "") : "";
      const r = await invoke("planner:ask", { id, rules: PLAN_RULES, prompt: context(id, g) + "\n\n## 지시\n" + o.text + chosen + "\n\n## 조건\n화면 비율 " + (p.ratio || "16:9") + (p.seconds ? " · 총 " + p.seconds + "초" : "") + " · 장면 " + n + "개 안팎" + (p.field ? "\n분야: " + p.field + (fieldGuide(p.field) ? " — " + fieldGuide(p.field) : "") : "") + (global.HF_TRENDS ? "\n" + global.HF_TRENDS.textFor(p.field) : "") + (o.want.video ? " · 장면마다 영상(5~8초)으로 움직일 것" : " · 스틸 이미지") + "\n프로젝트 폴더의 00_자료·레퍼런스·brief.md 를 먼저 읽고 반영한다." + (o.planDoc && (o.planFix || []).length ? "\n\n## 이전 기획안 (이걸 바탕으로 수정 요청만 반영해 고친다)\n" + JSON.stringify(o.planDoc.scenes) + "\n## 수정 요청\n" + o.planFix.join("\n") : "") });
      let j; try { j = parseJson(r.text); } catch (e) {
        // 형식이 깨진 답: 같은 담당에게 JSON만 다시 고쳐 달라고 한 번 더 (내용은 그대로)
        const rr = await invoke("planner:ask", { id, rules: "너는 JSON 교정기다. 받은 글을 내용은 한 글자도 바꾸지 말고 올바른 JSON 하나로만 고쳐서 출력한다. 문자열 안의 따옴표는 \\\" 로 이스케이프한다. 설명 없이 JSON만.", prompt: String(e.raw || r.text).slice(0, 60000) });
        j = parseJson(rr.text);
      }
      const sc = (Array.isArray(j.scenes) ? j.scenes : []).slice(0, 12);
      if (!sc.length) throw new Error("기획안을 만들지 못했어요. 다시 이어서를 눌러 주세요.");
      const md = ["# " + (j.title || p.name || "기획안"), "", j.logline ? "> " + j.logline : "", "", "## 콘셉트", j.concept || "", "", j.synopsis ? "## 스토리\n" + j.synopsis + "\n" : "", "## 톤", j.tone || "", "", "## 장면 구성",
        ...sc.map((x, i) => "### " + (i + 1) + ". " + (x.title || "") + (x.seconds ? " (" + x.seconds + "초)" : "") + "\n- 내용: " + (x.content || "") + "\n- 그릴 이미지: " + (x.visual || "") + (o.want.video ? "\n- 움직임: " + (x.motion || "") : "")),
        "", (j.trends || []).length ? "## 참고한 트렌드\n" + j.trends.map((q) => "- " + q).join("\n") + "\n" : "", (j.questions || []).length ? "## 확인할 것\n" + j.questions.map((q) => "- " + q).join("\n") : ""].join("\n");
      // 기획안은 프로젝트의 00_기획 폴더에 (작업 폴더를 연결했으면 거기 01_기획에도)
      const dir = path.join(projDir(id), "00_기획"), stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
      fs.mkdirSync(dir, { recursive: true });
      let name = "기획안_" + stamp + ".md", k = 1; while (fs.existsSync(path.join(dir, name))) name = "기획안_" + stamp + "_v" + ++k + ".md";
      fs.writeFileSync(path.join(dir, name), md, "utf8");
      try { fs.writeFileSync(path.join(dir, "콘티.json"), JSON.stringify({ at: Date.now(), file: name, title: j.title || "", logline: j.logline || "", concept: j.concept || "", synopsis: j.synopsis || "", tone: j.tone || "", acts: j.acts || [], scenes: sc, questions: j.questions || [], trends: j.trends || [] }, null, 2), "utf8"); } catch {}
      if (global.HF_TO_WORK) global.HF_TO_WORK(id, path.join(dir, name), "기획");
      name = "00_기획/" + name;
      update(id, o.id, (x) => {
        x.planDoc = { file: name, title: j.title || "", logline: j.logline || "", concept: j.concept || "", synopsis: j.synopsis || "", tone: j.tone || "", questions: (j.questions || []).slice(0, 8), scenes: sc, video: !!o.want.video };
        x.planDoc.acts = Array.isArray(j.acts) ? j.acts.slice(0, 5) : [];
        x.planDoc.at = Date.now();
        // 채팅에는 짧게만 — 자세한 내용은 콘티 문서로 (긴 글을 채팅에 늘어놓지 않는다)
        const secs = sc.reduce((n, y) => n + (Number(y.seconds) || 0), 0);
        report(x, "planning", "기획안(콘티)을 정리했어요 — " + (j.title ? "「" + j.title + "」 · " : "") + "장면 " + sc.length + "개" + (secs ? " · " + secs + "초" : "") + ((j.questions || []).length ? " · 확인할 것 " + j.questions.length + "개" : "") + ". [기획안 보기]에서 한눈에 볼 수 있어요.");
      });
    },
    async tgate(id, o) {
      if (o.textOk) return;
      update(id, o.id, (x) => { x.textOk = true; });
      waitGate(id, o.id, "text", "대략적인 시나리오를 먼저 확인해 주세요. 괜찮으면 '이대로 장면 만들기', 별로면 '다시 짜기'를 누르거나 고칠 점을 채팅으로 말해 주세요 (예: 3번 장면은 바다로 바꿔줘).", "기획안을 확인해 주세요.");
      return "wait";
    },
    async bible(id, o) {
      let g = await invoke("gen:read", { id });
      if (g.bible && g.bible.locked) return update(id, o.id, (x) => report(x, "direction", "고정된 스타일 방향을 그대로 써요."));
      if (!String((g.bible && g.bible.promptCore) || "").trim()) await invoke("plan:run", { id, task: "bible", note: o.text });
      g = await invoke("gen:read", { id });
      if (String(g.bible.promptCore || "").trim()) { await invoke("bible:lock", { id, on: true }).catch(() => {}); }
      update(id, o.id, (x) => report(x, "direction", "스타일 방향을 잡았어요: " + (g.bible.summary || "").slice(0, 140)));
    },
    async scenes(id, o) {
      const g = await invoke("gen:read", { id });
      const doc = o.planDoc && o.planDoc.scenes && o.planDoc.scenes.length ? o.planDoc : null;
      if ((g.items || []).length && !o.count && !doc) return update(id, o.id, (x) => report(x, "planning", "이미 있는 장면 " + g.items.length + "개로 진행해요."));
      const p = pj(id);
      const n = doc ? doc.scenes.length : Math.max(2, Math.min(12, o.count || Math.round((Number(p.seconds) || 30) / 6) || 5));
      // 같은 기획안으로 이미 만든 장면이 있으면 다시 만들지 않는다 (다시 이어서 눌러도 중복 안 됨)
      if (doc && (g.items || []).some((x) => x.plan === doc.file)) return update(id, o.id, (x) => report(x, "planning", "이 기획안의 장면은 이미 만들어져 있어요."));
      // 기획안 장면이 이미 있는 장면과 같으면(제목이 같음) 새로 만들지 않고 그대로 쓴다 — 고른 결과·채택 컷 유지
      if (doc && (g.items || []).length) {
        const norm = (t) => String(t || "").replace(/\s+/g, "").replace(/[—\-·:()]/g, "");
        const have = new Map(g.items.map((x) => [norm(x.title), x]));
        const same = doc.scenes.filter((x) => have.has(norm(x.title)));
        if (same.length >= Math.ceil(doc.scenes.length / 2)) {
          for (const it of g.items) if (doc.scenes.some((x) => norm(x.title) === norm(it.title))) it.plan = doc.file;
          await invoke("gen:save", { id, job: g });
          return update(id, o.id, (x) => report(x, "planning", "기획안 장면 " + same.length + "개가 이미 있는 장면과 같아서 그대로 써요 (고른 결과·채택 컷 유지)." + (doc.scenes.length > same.length ? " 새 장면 " + (doc.scenes.length - same.length) + "개는 따로 말씀해 주시면 추가할게요." : "")));
        }
      }
      // 새 기획안이면 이전 기획의 장면은 보관함으로 (화면엔 이번 기획 장면만 남게 · 채택 컷이 있는 장면은 남김)
      if (doc && (g.items || []).length) await invoke("gen:archive", { id, keepIds: [], reason: "새 기획안 " + doc.file });
      const before = new Set(((await invoke("gen:read", { id })).items || []).map((x) => x.id));
      const note = doc ? "아래 확정된 기획안의 장면 구성을 순서·개수 그대로 장면으로 만든다. 제목은 기획안 제목 그대로, 설명은 '내용'과 '그릴 이미지'를 합쳐 쓰고, 프롬프트는 단순 번역이 아니라, '그릴 이미지'의 의도를 살려 미감 기준 B 순서로 이 장면만의 구도·카메라·빛·색·재질을 정해 영어로 연출한다. 먼저 레퍼런스·스타일 가이드의 이미지를 직접 열어 보고 그 기법을 따른다.\n" +
          doc.scenes.map((x, i) => (i + 1) + ". " + x.title + " — 내용: " + (x.content || "") + " / 그릴 이미지: " + (x.visual || "")).join("\n")
        : "이번 지시: " + o.text + "\n장면 수: " + n + "개" + (o.want.video ? "\n각 장면은 영상(약 5~8초)으로 움직일 것을 생각해 구성한다." : "");
      let g2 = await invoke("plan:run", { id, task: "scenes", note, count: n });
      // 기획안의 움직임(영어 프롬프트)을 새 장면에 붙인다 → 영상화할 때 그대로 쓴다
      if (doc) {
        const fresh = g2.items.filter((x) => !before.has(x.id));
        fresh.forEach((it, i) => { it.plan = doc.file; const d = doc.scenes[i]; if (d) { if (d.motionPrompt) it.motion = d.motionPrompt; if (d.seconds) it.seconds = Number(d.seconds) || it.seconds; } });
        g2 = await invoke("gen:save", { id, job: g2 });
      }
      update(id, o.id, (x) => report(x, "planning", "기획안대로 그릴 이미지 " + g2.items.filter((y) => !before.has(y.id)).length + "장면을 정리했어요: " + g2.items.filter((y) => !before.has(y.id)).map((y) => y.title).slice(0, 8).join(", ")));
    },
    async gate(id, o) {
      if (o.approved && o.approved.images) return;
      const g = await invoke("gen:read", { id });
      const imgs = g.items.reduce((n, it) => n + (it.stage === "탐색" && (it.variants || []).some((v) => v.on) ? it.variants.filter((v) => v.on).length : 1), 0);
      waitGate(id, o.id, "plan", "계획이 준비됐어요. 장면 " + g.items.length + "개 · 이미지 " + imgs + "장(Flow · " + IMG_MODEL + ")" + (o.want.video ? " · 영상 " + g.items.length * vidPreset().count + "개(Flow · " + vidLabel() + ")" : "") + (retryMax() ? " · 디렉션에 안 맞는 이미지는 AI가 장면당 최대 " + retryMax() + "번 다시 그림" : "") +
        ". '계획 보고 승인'을 눌러 장면 설명·프롬프트와 진행 방식을 확인해 주세요." + (g.flowUrl ? "" : "\n※ 이 프로덕션에 연결된 Flow 창이 아직 없어요. 승인 전에 생성 탭에서 'Flow 열기 → 생성할 창 지정'을 해 주세요."), "계획을 확인하고 승인해 주세요.");
      return "wait";
    },
    async images(id, o) {
      if (!(o.approved && o.approved.images)) throw new Error("이미지 생성 승인이 없어요.");
      let g = await invoke("gen:read", { id });
      const todo = g.items.filter((it) => !it.results.some((r) => r.aFile || r.aPick) && !(o.made || {})[it.id]);
      if (todo.length) {
        const base = Object.fromEntries(g.items.map((it) => [it.id, it.results.length]));
        await invoke("gen:run", { id, itemIds: todo.map((x) => x.id), approved: true, tool: "flow", model: IMG_MODEL });
        await sleep(3000);
        await until(async () => { g = await invoke("gen:read", { id }); return !(g.state && ((g.state.running && g.state.project === id) || g.state.queued)); }, 3 * 3600000, 5000);
        g = await invoke("gen:read", { id });
        const got = g.items.filter((it) => it.results.length > (base[it.id] || 0));
        const failed = todo.map((t) => g.items.find((x) => x.id === t.id)).filter((it) => it && !(it.results.length > (base[it.id] || 0)));
        if (failed.length) update(id, o.id, (x) => report(x, "generate", "⚠ 이미지를 못 만든 장면 " + failed.length + "개 — " + failed.slice(0, 4).map((it) => "「" + it.title + "」" + (it.error ? ": " + String(it.error).slice(0, 80) : "")).join(" / ") + ". 생성 화면에서 이유를 보고 다시 생성할 수 있어요."));
        update(id, o.id, (x) => { x.made = Object.assign({}, x.made, Object.fromEntries(got.map((it) => [it.id, true]))); report(x, "generate", "이미지 " + got.reduce((n, it) => n + it.results.length - (base[it.id] || 0), 0) + "장을 만들었어요." + (got.length < todo.length ? " (" + (todo.length - got.length) + "개 장면은 안 나왔어요: " + todo.filter((t) => !got.includes(t)).map((t) => t.title).slice(0, 3).join(", ") + ")" : "")); });
        if (!got.length) throw new Error("이미지가 하나도 나오지 않았어요. Flow 창 연결과 로그인을 확인해 주세요.");
      }
    },
    async pick(id, o) {
      let g = await invoke("gen:read", { id });
      const need = g.items.filter((it) => it.results.length && !it.results.some((r) => r.aFile || r.aPick));
      if (!need.length) return;
      if ((o.mode && o.mode.pick) !== "ai") {
        if (o.pickAsked) return update(id, o.id, (x) => report(x, "review", "고른 A컷으로 이어서 진행해요." + (need.length ? " (A컷이 없는 " + need.length + "개 장면은 빼고)" : "")));
        update(id, o.id, (x) => { x.pickAsked = true; });
        waitGate(id, o.id, "pick", "이미지가 나왔어요. 장면마다 마음에 드는 이미지에 하트(채택)를 눌러 주세요. 다 고르면 '고른 컷으로 계속'을 눌러 주세요.", "A컷을 골라 주세요.");
        return "wait";
      }
      const why = [];
      for (const it of need) {
        // 최신 라운드만 · 디렉션을 어긴 결과는 빼고 고른다 (공용 검수)
        let rv = await invoke("gen:reviewPick", { id, itemId: it.id }).catch((e) => ({ mediaId: null, why: "검수 실패: " + (e.message || e) }));
        // 모두 디렉션에 안 맞으면 사람에게 넘기지 않고, 어긴 점을 피하도록 프롬프트를 고쳐 알아서 다시 그린다 (승인한 계획 안에서 최대 횟수)
        let tries = 0; const maxTry = retryMax();
        while (!rv.mediaId && (rv.rejected || []).length && tries < maxTry) {
          tries++;
          const reasons = rv.rejected.map((x) => x.reason).slice(0, 4).join(" / ");
          update(id, o.id, (x) => report(x, "generate", it.title + ": 디렉션에 안 맞아 다시 그려요 (" + tries + "/" + maxTry + ") — " + reasons));
          const g1 = await invoke("gen:read", { id }), t1 = g1.items.find((x) => x.id === it.id); if (!t1) break;
          const fix = await invoke("planner:ask", { id, rules: "너는 Nano Banana 이미지 프롬프트를 고치는 아트디렉터다. 영어 프롬프트만 한 줄로 답한다(설명·따옴표 없이, 30~60단어, 미감 기준 B 순서 — 좋은 구도·빛·색은 유지하고 문제만 고친다).",
            prompt: "장면: " + t1.title + " — " + (t1.desc || "") + "\n지금 프롬프트: " + (t1.prompt || "") + "\n결과가 디렉션을 어긴 이유: " + reasons + "\n이 문제가 다시 생기지 않도록 고친 프롬프트를 써라." }).then((r) => String(r.text || "").replace(/```[a-z]*|```/g, "").trim().split("\n").filter(Boolean).pop() || "").catch(() => "");
          if (fix && fix.length > 8) { t1.prompt = fix.slice(0, 600); await invoke("gen:save", { id, job: g1 }).catch(() => {}); }
          const before = t1.results.length;
          await invoke("gen:run", { id, itemIds: [it.id], approved: true, tool: "flow", model: IMG_MODEL });
          await sleep(3000);
          await until(async () => { const g2 = await invoke("gen:read", { id }); return !(g2.state && ((g2.state.running && g2.state.project === id) || g2.state.queued)); }, 3600000, 5000);
          const g3 = await invoke("gen:read", { id }), t3 = g3.items.find((x) => x.id === it.id);
          if (!t3 || t3.results.length <= before) break;
          rv = await invoke("gen:reviewPick", { id, itemId: it.id }).catch((e) => ({ mediaId: null, why: "검수 실패: " + (e.message || e) }));
        }
        if (!rv.mediaId) { why.push("· " + it.title + ": " + rv.why + (tries ? " (" + tries + "번 다시 그렸지만 안 맞음)" : "")); continue; }
        if (tries) rv.why = (rv.why || "") + " (" + tries + "번 다시 그린 끝에)";
        const best = { mediaId: rv.mediaId }, reason = rv.why + ((rv.rejected || []).length ? " (디렉션 위반 " + rv.rejected.length + "장 제외)" : "");
        await invoke("gen:choose", { id, itemId: it.id, mediaId: best.mediaId, on: true }); // 채택 컷에 모으기 (원본은 영상 전에 받음)
        why.push("· " + it.title + ": " + reason);
      }
      // 영상 없이 이미지로 끝나는 작업이면 여기서 원본(하트·고화질)을 받아 정리한다. 영상이 있으면 영상으로 넘어갈 때 받는다
      if (!o.want.video) await invoke("gen:finalizeA", { id }).catch(() => {});
      update(id, o.id, (x) => report(x, "review", "A컷을 골라 채택 컷에 모았어요." + (o.want.video ? " 원본은 영상으로 넘어갈 때 받아요." : " 원본을 01_시안에 받았어요.") + "\n" + why.join("\n")));
    },
    async vgate(id, o) {
      if (o.approved && o.approved.video) return;
      const g = await invoke("gen:read", { id });
      const n = g.items.filter((it) => it.results.some((r) => r.aFile || r.aPick)).length;
      waitGate(id, o.id, "video", "A컷 " + n + "개로 영상 " + n * vidPreset().count + "개를 만들 차례예요 (Flow · " + vidLabel() + "). '영상 승인'을 누르면 시작해요.", "영상 만들기를 승인해 주세요.");
      return "wait";
    },
    async video(id, o) {
      if (!(o.approved && o.approved.video)) throw new Error("영상 생성 승인이 없어요.");
      let g = await invoke("gen:read", { id });
      const jobs = [];
      for (const it of g.items) {
        const a = it.results.slice().reverse().find((r) => r.aFile || r.aPick);
        if (!a || (it.videos || []).some((v) => v.fromMedia === a.mediaId)) continue;
        jobs.push({ itemId: it.id, tool: "flow", model: vidPreset().model, count: vidPreset().count, mediaId: a.mediaId, prompt: it.motion || motionOf(it) });
      }
      if (jobs.length) {
        const base = g.items.reduce((n, it) => n + (it.videos || []).length, 0);
        await invoke("vid:run", { id, jobs, approved: true });
        await sleep(4000);
        await until(async () => { g = await invoke("gen:read", { id }); return !(g.video && (g.video.running || g.video.queued)); }, 4 * 3600000, 6000);
        g = await invoke("gen:read", { id });
        const got = g.items.reduce((n, it) => n + (it.videos || []).length, 0) - base;
        update(id, o.id, (x) => report(x, "generate", "영상 " + got + "/" + jobs.length + "개를 만들었어요 (03_영상)."));
        if (!got) throw new Error("영상이 하나도 나오지 않았어요. Flow 창을 확인해 주세요.");
      }
    },
    async edit(id, o) {
      const p = pj(id), g = await invoke("gen:read", { id });
      const n = g.items.filter((it) => (it.videos || []).length).length || 1;
      const each = o.secEach || (Number(p.seconds) > 0 ? Math.max(2, Math.min(8, Number(p.seconds) / n)) : 0);
      const r = await invoke("edit:auto", { id, seconds: each });
      if (r.mp4) { try { const rv = await invoke("edit:reviewVideo", { id, file: r.mp4 }); r.note = (r.note ? r.note + " " : "") + (rv.ok ? "AI 검수 통과." : "AI 검수에서 확인할 점: " + rv.issues.join(" / ")); } catch {} }
      update(id, o.id, (x) => { x.outputs = { mp4: r.mp4 ? "05_편집/" + path.basename(r.mp4) : "", xml: r.xml ? "05_편집/" + path.basename(r.xml) : "", note: r.note || "" }; report(x, "review", "컷편집을 했어요: 장면 " + r.clips + "개 · 총 " + Math.round(r.total) + "초." + (r.note ? " " + r.note : "")); });
    },
  };
  function motionOf(it) {
    return "slow cinematic camera move, subtle natural motion, keep the composition and details stable, no new objects appearing, no morphing";
  }

  return { readMode, runAuto };
};
module.exports.readMode = readMode;
module.exports.PLAN_RULES = PLAN_RULES;
