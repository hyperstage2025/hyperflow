// AI 도구 자동 업데이트 — 각 AI 툴의 새 모델·새 기능을 찾아 앱이 바로 쓰게 한다 (앱을 다시 설치하지 않아도)
//   1) Flow 창에서 직접 읽기: 이미지·영상 모델 목록, 생성 옵션, 도구 템플릿, 변경 로그 (생성 아님)
//   2) 기획 담당(Claude)이 웹에서 Runway · Higgsfield · ChatGPT · Gemini · Flow 업데이트를 찾아 정리
//   → 새 모델은 모델 선택지에 바로 추가, 말(프롬프트)로 쓰는 기능은 AI가 바로 사용,
//     앱이 직접 눌러야 하는 기능은 '자동 사용' 목록에 있는 것만 AI가 고르고 나머지는 '직접 사용'으로 안내한다.
// 기록: 앱 데이터 폴더/toolcaps.json (하루에 한 번 새로)
const fs = require("fs");
const path = require("path");
const { appDataDir } = require("./platform");

const FILE = () => appDataDir("toolcaps.json");
const DAY = 86400000;
const load = () => { try { return JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch { return {}; } };
const save = (j) => { try { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); fs.writeFileSync(FILE(), JSON.stringify(j, null, 2), "utf8"); } catch {} };

// 앱이 직접 실행할 수 있는 기능 (AI 디렉터가 스스로 골라 쓴다 — 새 이미지를 만드는 것은 승인 뒤에)
const AUTO = [
  { id: "nb3.extract", tool: "flow", name: "투명 배경 컷 (알파)", action: "extract", what: "그림 속 물체 하나를 투명 배경 PNG로 뽑기 — 합성·스티커·로고 자리 소스" },
  { id: "nb3.object", tool: "flow", name: "특정 물체만 고치기", action: "object", what: "그림 속 물체 하나만 말로 바꾸고 나머지·조명·그림자는 그대로" },
  { id: "nb3.text", tool: "flow", name: "글자만 바꾸기", action: "text", what: "그림 속 글자만 다른 문구로 바꾸기 (나머지 그대로)" },
  { id: "nb3.color", tool: "flow", name: "물체 색만 바꾸기 (HEX)", action: "color", what: "물체 색을 정확한 #RRGGBB로 — 브랜드 색 맞추기" },
  { id: "nb3.remove", tool: "flow", name: "물체 지우기", action: "remove", what: "그림 속 물체를 지우고 뒤를 자연스럽게 채우기" },
  { id: "nb3.edit", tool: "flow", name: "그림 전체 말로 고치기", action: "edit", what: "같은 구도에서 분위기·빛·소품을 말로 고치기" },
  { id: "nb3.res", tool: "flow", name: "2K 바로 생성", action: "res", what: "Nano Banana 3는 처음부터 2K로 생성" },
  { id: "nb3.think", tool: "flow", name: "사고 수준", action: "think", what: "낮음·보통·높음·매우 철저함 — 복잡한 구도일수록 높게" },
];
// 아직 앱이 직접 누르지 못하는 Flow 도구 (Flow 화면 '도구' 탭에서 직접) — 새로 발견되면 여기에 쌓인다
const MANUAL_FLOW_TOOLS = [
  { name: "Image Extract", what: "그림을 배경·물체·글자 레이어(3~6장)로 나누기" },
  { name: "SVG Editor", what: "그림을 편집 가능한 SVG 레이어로 (글자는 글자 그대로)" },
  { name: "Sticker Maker", what: "투명 배경 스티커 만들기" },
  { name: "Parallax Poster", what: "2D 포스터를 2.5D 장면으로" },
  { name: "Collage", what: "컷아웃을 모아 콜라주" },
];
const DEFAULT = {
  tools: {
    flow: { name: "Google Flow", imageModels: ["Nano Banana 2.1", "Nano Banana 3", "Nano Banana 2 Lite"], videoModels: ["Veo 3.1 Lite", "Veo 3.1 Fast", "Veo 3.1 Quality"], options: ["1K", "2K", "낮음", "보통", "높음", "매우 철저함"] },
    runway: { name: "Runway", note: "Unlimited 모드만 사용" },
    higgsfield: { name: "Higgsfield", note: "영상만 · 생성 전 크레딧 고지" },
    chatgpt: { name: "ChatGPT 이미지" },
    gemini: { name: "Gemini" },
  },
  features: [],
  news: [],
};

const RULES = [
  "너는 영상 제작팀의 AI 도구 담당이다. 아래 도구들의 최근 업데이트(새 모델·새 기능·사용법 변화·중단)를 웹에서 찾아 정리한다.",
  "도구: Google Flow(Nano Banana 이미지 모델 · Veo/Omni 영상), Runway(Gen·Unlimited 모드), Higgsfield(영상 · Kling · Seedance 등), ChatGPT 이미지 생성, Gemini.",
  "공식 발표·공식 문서·변경 로그를 우선한다. 찾지 못한 것은 지어내지 않는다. 이미 알고 있는 목록(known)에 있는 것은 빼고 새것만.",
  "답은 JSON 하나만: {\"updates\":[{\"tool\":\"flow|runway|higgsfield|chatgpt|gemini\",\"date\":\"YYYY-MM-DD\",\"title\":\"짧은 이름\",\"kind\":\"model|feature|change|deprecate\",",
  " \"model\":\"새 모델이면 화면에 보이는 정확한 이름(예: Nano Banana 3, Veo 3.2 Fast), 아니면 빈 문자열\",\"modelType\":\"image|video|\",",
  " \"use\":\"prompt|ui\" (프롬프트 문장만으로 쓸 수 있으면 prompt, 화면 버튼·도구가 필요하면 ui),",
  " \"how\":\"한국어 1~2문장: 언제 쓰면 좋은지와 쓰는 법\",\"promptHint\":\"use가 prompt면 프롬프트에 넣을 영어 문구, 아니면 빈 문자열\",\"source\":\"https://...\"}]}",
  "updates는 최대 12개. 최근 60일 안의 것 위주.",
].join("\n");

module.exports = function ({ handle, invoke, progress }) {
  let busy = null;
  const get = () => {
    const j = load();
    const t = Object.assign({}, DEFAULT.tools);
    for (const k of Object.keys(j.tools || {})) t[k] = Object.assign({}, t[k] || {}, j.tools[k]);
    return { at: j.at || 0, flowAt: j.flowAt || 0, tools: t, features: j.features || [], news: j.news || [], auto: AUTO, manual: (j.manual || MANUAL_FLOW_TOOLS), changelog: j.changelog || [] };
  };
  const tell = (c) => { try { progress({ type: "caps", caps: c }); } catch {} };

  async function refresh(force) {
    if (busy) return busy;
    busy = (async () => {
      const j = load(); j.tools = j.tools || {}; j.features = j.features || []; j.news = j.news || []; j.changelog = j.changelog || [];
      const addNews = (n) => { if (!j.news.some((x) => x.tool === n.tool && x.title === n.title)) j.news.unshift(Object.assign({ at: Date.now(), seen: false }, n)); };
      // 1) Flow 창에서 직접 (열려 있을 때만)
      try {
        const cat = await invoke("gen:flowCatalog", {});
        if (cat) {
          const f = (j.tools.flow = j.tools.flow || {}), old = get().tools.flow;
          const clean = (a) => (a || []).map((x) => String(x).replace(/^[^A-Za-z가-힣0-9]+/, "").trim()).filter(Boolean);
          const im = clean(cat.imageModels), vm = clean(cat.videoModels).map((x) => x.replace(/\s*-\s*/g, " ").replace(/\s+/g, " "));
          for (const m of im) if (!(old.imageModels || []).includes(m)) addNews({ tool: "flow", title: "새 이미지 모델: " + m, kind: "model", how: "모델 선택지에 추가했어요." });
          for (const m of vm) if (!(old.videoModels || []).includes(m)) addNews({ tool: "flow", title: "새 영상 모델: " + m, kind: "model", how: "모델 선택지에 추가했어요." });
          if (im.length) f.imageModels = im; if (vm.length) f.videoModels = vm.filter((x) => /veo|omni/i.test(x)).length ? vm : f.videoModels;
          if ((cat.options || []).length) f.options = [...new Set(cat.options)];
          const known = new Set(j.changelog.map((c) => c.title + c.date));
          for (const c of cat.changelog || []) if (!known.has(c.title + c.date)) { j.changelog.unshift(c); if (j.flowAt) addNews({ tool: "flow", title: "Flow 업데이트: " + c.title, date: c.date, kind: "change", how: "Flow 변경 로그에 새로 올라왔어요." }); }
          j.changelog = j.changelog.slice(0, 60);
          // 도구 템플릿: 이름 다음 줄에 만든 곳, 그다음 설명 — 새 이름이 보이면 '직접 사용' 목록에
          const lines = cat.tools || [], have = new Set((j.manual || MANUAL_FLOW_TOOLS).map((x) => x.name));
          j.manual = j.manual || MANUAL_FLOW_TOOLS.slice();
          for (let i = 0; i + 2 < lines.length; i++) if (/^(Google|.+, Google)$/.test(lines[i + 1]) && lines[i + 2] === "more_vert" && !have.has(lines[i])) {
            j.manual.push({ name: lines[i], what: lines[i + 3] || "" }); have.add(lines[i]);
            if (j.flowAt) addNews({ tool: "flow", title: "새 Flow 도구: " + lines[i], kind: "feature", how: (lines[i + 3] || "") + " — Flow 화면 '도구'에서 직접 쓸 수 있어요." });
          }
          j.flowAt = Date.now();
        }
      } catch {}
      // 2) 웹에서 찾아 정리 (하루 한 번)
      if (force || !j.at || Date.now() - j.at > DAY) {
        try {
          const known = get(); const list = [].concat(known.tools.flow.imageModels || [], known.tools.flow.videoModels || [], known.features.map((x) => x.title));
          const r = await invoke("planner:ask", { id: null, rules: RULES, prompt: "오늘 날짜: " + new Date().toISOString().slice(0, 10) + "\nknown: " + JSON.stringify(list) });
          const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
          const out = JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
          for (const u of (out.updates || []).slice(0, 12)) {
            if (!u || !u.title || !/^(flow|runway|higgsfield|chatgpt|gemini)$/.test(u.tool)) continue;
            if (u.kind === "model" && u.model) {
              const tl = (j.tools[u.tool] = j.tools[u.tool] || {}), key = u.modelType === "video" ? "videoModels" : "imageModels";
              const cur = tl[key] || (get().tools[u.tool] || {})[key] || [];
              if (!cur.includes(u.model) && u.tool !== "flow") tl[key] = cur.concat([u.model]); // Flow 목록은 Flow 화면에서 읽은 것만 믿는다
            }
            if (!j.features.some((x) => x.tool === u.tool && x.title === u.title)) j.features.unshift({ tool: u.tool, title: String(u.title), date: u.date || "", kind: u.kind || "feature", use: u.use === "prompt" ? "prompt" : "ui", how: String(u.how || ""), promptHint: String(u.promptHint || ""), source: /^https?:/.test(u.source || "") ? u.source : "", at: Date.now() });
            addNews({ tool: u.tool, title: String(u.title), date: u.date || "", kind: u.kind || "feature", how: String(u.how || "") + (u.use === "prompt" ? " (AI가 프롬프트로 바로 써요)" : " (화면에서 직접 쓰는 기능)") });
          }
          j.features = j.features.slice(0, 60);
          j.at = Date.now();
        } catch (e) { j.lastError = String(e.message || e).slice(0, 200); }
      }
      j.news = j.news.slice(0, 40);
      save(j);
      const c = get(); tell(c);
      return c;
    })().finally(() => { busy = null; });
    return busy;
  }

  // 기획·디렉터가 읽는 요약: 쓸 수 있는 모델 · 앱이 직접 하는 편집 · 말로 쓰는 새 기능 · 직접 써야 하는 도구
  function textFor() {
    const c = get(), f = c.tools.flow;
    const lines = ["## 지금 쓸 수 있는 AI 도구 (자동 업데이트 " + (c.at ? new Date(c.at).toISOString().slice(0, 10) : "전") + ")",
      "- Flow 이미지 모델: " + (f.imageModels || []).join(", ") + " · 영상: " + (f.videoModels || []).join(", "),
      "- 앱이 직접 하는 Nano Banana 3 편집(edit op, 승인 후): " + AUTO.filter((a) => !/^(res|think)$/.test(a.action)).map((a) => a.action + "=" + a.name).join(", "),
    ];
    const pf = c.features.filter((x) => x.use === "prompt" && x.promptHint).slice(0, 8);
    if (pf.length) lines.push("- 프롬프트로 쓰는 새 기능: " + pf.map((x) => x.tool + " · " + x.title + " → \"" + x.promptHint + "\"").join(" / "));
    lines.push("- Flow 화면에서 직접 쓰는 도구(앱이 못 누름, 필요하면 사용자에게 안내): " + c.manual.map((x) => x.name + "(" + x.what + ")").join(", "));
    return lines.join("\n");
  }

  handle("caps:get", () => get());
  handle("caps:refresh", ({ force } = {}) => refresh(force !== false));
  handle("caps:seen", () => { const j = load(); (j.news || []).forEach((n) => (n.seen = true)); save(j); const c = get(); tell(c); return c; });
  // 앱이 켜지고 3분 뒤 한 번, 그 뒤로는 6시간마다 확인 (웹 조사는 하루 한 번)
  setTimeout(() => refresh(false).catch(() => {}), 180000);
  setInterval(() => refresh(false).catch(() => {}), 6 * 3600000);
  return { get, refresh, textFor };
};
