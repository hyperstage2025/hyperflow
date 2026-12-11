// In-app planner: runs Claude Code (the user's own subscription) on this PC in headless mode.
//   claude -p  (prompt on stdin)  --output-format json  --allowedTools Read,Glob,Grep
// It may only read files in the project folder; the program writes the results itself.
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn, execFileSync } = require("child_process");

function findClaude() {
  if (process.env.HS_CLAUDE && fs.existsSync(process.env.HS_CLAUDE)) return process.env.HS_CLAUDE;
  const home = os.homedir();
  const c = process.platform === "win32"
    ? [path.join(home, ".local", "bin", "claude.exe"), path.join(process.env.APPDATA || "", "npm", "claude.cmd"), path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links", "claude.exe")]
    : [path.join(home, ".local", "bin", "claude"), path.join(home, ".claude", "local", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude", "/usr/bin/claude", path.join(home, ".npm-global", "bin", "claude")];
  const hit = c.find((p) => p && fs.existsSync(p));
  if (hit) return hit;
  try {
    const out = execFileSync(process.platform === "win32" ? "where" : "which", ["claude"], { encoding: "utf8", windowsHide: true, timeout: 4000 });
    const first = out.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {}
  return null;
}

const RULES = [
  "너는 공연·행사 영상 제작팀의 아트 디렉터 겸 이미지 기획자다.",
  "결과는 반드시 요청한 JSON 하나만 출력한다. 설명 문장, 마크다운 제목, 코드 밖 텍스트를 붙이지 않는다.",
  "한글 필드는 한국어로, prompt 필드는 영어로 쓴다.",
  "이미지 생성 모델은 Google Flow의 Nano Banana 2.1이다. 프롬프트는 영어 30~60단어로, 아래 미감 기준 B의 순서(주제 → 구도·카메라 → 빛 → 색 → 재질·공기 → 마감)대로 구체적으로 쓴다.",
  "생성 이미지에 글자·로고·실존 인물의 얼굴이 들어가지 않게 한다 (프롬프트에 'no text' 포함).",
  "파일은 읽기만 한다. 파일을 만들거나 고치지 않는다.",
].join("\n");

const TASKS = {
  bible: (c) => `프로젝트 폴더의 브리프와 아래 스타일 references 이미지들을 직접 열어 보고(Read), 이 공연의 모든 이미지가 하나의 artwork로 보이도록 '스타일 가이드'을 만들어라.
브리프:
${c.brief}
${c.bibleNote ? "사용자 메모: " + c.bibleNote + "\n" : ""}스타일 references 파일(프로젝트 폴더 기준): ${c.refs.join(", ") || "(없음 — 브리프만으로)"}
출력 JSON 형식:
{"summary":"한 줄 요약(한글)","palette":[{"hex":"#RRGGBB","name":"색 이름(한글)"}],"texture":"질감·인쇄 방식(한글)","composition":"구도 규칙(한글)","lighting":"조명·무대감(한글)","mood":"분위기(한글)","must":["반드시(한글)"],"avoid":["피할 것(한글)"],"medium":"실사 시네마틱 | 무대 아트 | 일러스트 | 3D 중 하나 (미감 기준 J — 기획·분야·references로 판단)","cameraLook":"영어: 매체에 맞는 촬영·렌더 언어 (실사면 카메라·렌즈·필름·그레이딩, 미감 기준 K)","negative":"영어: 이 매체에서 피할 질감 (실사면 cartoon, illustration, CGI, plastic skin, oversaturated, HDR glow 등)","promptCore":"모든 프롬프트 끝에 붙일 영어 스타일 문구 15~30단어 — 빈말 없이 빛·색·재질·마감 기법으로 (cameraLook과 겹치지 않게)","refRead":[{"file":"references 파일","why":"이 그림이 좋은 이유(한글 한 문장)","take":"가져올 기법: 색·빛·카메라·구도·재질(한글 짧게)"}]}
레퍼런스는 한 장씩 직접 열어 미감 기준 A대로 해부한 뒤 쓴다. palette의 hex는 references에서 실제로 보이는 색으로. palette는 4~6색.`,

  scenes: (c) => `프로젝트 폴더의 브리프·제작 리스트·자료(00_source)를 읽고, 이 공연에 필요한 이미지 장면 리스트를 만들어라. ${c.count ? "장면 수: " + c.count + "개." : "필요한 만큼(보통 4~8개)."}
브리프:
${c.brief}
${c.look ? "매체(모든 장면이 지킴): " + c.look + "\n이 매체의 촬영·표현 언어로 prompt를 쓴다 (미감 기준 J·K). 실사라면 실제 장소·사람·소품의 실재감과 자연스러운 순간으로.\n" : ""}${c.bible ? "스타일 가이드(모든 장면이 따름, promptCore는 프로그램이 자동으로 붙이므로 prompt에 반복하지 말 것):\n" + c.bible + "\n" : ""}${c.note ? "사용자 요청: " + c.note + "\n" : ""}
여러 참고 이미지에서 요소만 골라 합성하는 장면이면(예: 이 공간에, 저 병풍을 세우고, 그 복장의 연주 모습) refs에 쓸 이미지를 역할 순서대로 넣고(최대 4개, 프로젝트 폴더 기준 경로), prompt에서 "Image 1: …, Image 2: …"로 각 이미지에서 무엇만 가져올지 밝힌다.
${c.docRefs ? "자료 속 그림 (클라이언트 자료 문서에서 꺼낸 것 — 출처·쪽·주변 글·AI가 본 내용):\n" + c.docRefs + "\n자료 속 그림 사용 규칙: 장면마다 그 장면의 내용과 직접 맞는 그림만 refs에 넣는다 — 같은 장소·건물·사물·의상·소품을 그려야 하거나, 그 장면을 설명하는 자료 쪽(주변 글이 그 장면 내용과 같음)의 그림일 때. 주변 글·내용이 그 장면과 관계없는 그림은 넣지 않는다. 로고·글자·표·도면 그림은 넣지 않는다(배치·형태를 맞춰야 하는 장면의 도면만 예외). 같은 그림을 여러 장면에 습관처럼 반복하지 않는다. 맞는 그림이 없으면 refs를 비운다. 넣었으면 refNote에 왜 이 그림인지(무엇을 가져오는지) 한 줄로 쓰고, prompt에서도 그 그림에서 가져올 것만 밝힌다. 그림은 직접 열어 확인한 뒤 고른다.\n" : ""}출력 JSON 형식:
{"items":[{"title":"장면 제목(한글)","desc":"어떤 장면인지와 무대에서 쓰이는 방식(한글 1~2문장)","prompt":"영어 프롬프트(미감 기준 B 순서, 이 장면만의 구도·카메라·빛을 구체적으로)","refs":["(합성하거나, 실제 장소·건물의 형태를 맞출 때) references/파일.jpg"],"refNote":"refs를 넣었으면 각 그림에서 무엇을 가져오는지(한글 한 줄), 없으면 빈 문자열"}]}
실제 장소가 나오는 장면은 references 폴더에서 그 장소의 사진을 찾아 refs에 넣는다(미감 기준 G). 장면들은 미감 기준 D처럼 샷 크기·밝기를 번갈아 리듬을 만들고, 이웃 장면과 같은 구도를 반복하지 않는다. 쓰기 전에 references 폴더의 이미지를 직접 열어 본다.`,

  variants: (c) => `아래 장면을 '탐색' 단계로 서로 확실히 다른 방향 ${c.count || 4}가지로 변주하라. 같은 스타일 가이드 안에서 구도·시점·주제 해석·빛만 바꾼다.
장면: ${c.title}
설명: ${c.desc}
현재 프롬프트: ${c.prompt}
${c.bible ? "스타일 가이드:\n" + c.bible + "\n" : ""}${c.note ? "사용자 요청: " + c.note + "\n" : ""}
출력 JSON 형식:
{"variants":[{"label":"방향 이름(한글 2~6자)","desc":"무엇이 다른지(한글 한 문장)","prompt":"영어 프롬프트"}]}`,

  refine: (c) => `사용자가 '좋음'으로 고른 결과 이미지들을 직접 열어 보고(Read), 공통으로 좋은 점을 살려 '수렴' 단계 프롬프트 하나로 다듬어라. 고른 이미지는 다음 생성에 references로도 붙는다.
장면: ${c.title}
설명: ${c.desc}
좋음으로 고른 결과(파일 — 그때 쓴 프롬프트):
${c.liked.map((l) => "- " + l.file + " — " + l.prompt).join("\n")}
${c.others.length ? "고르지 않은 결과(피할 방향 참고):\n" + c.others.map((l) => "- " + l.file + " — " + l.prompt).join("\n") + "\n" : ""}${c.bible ? "스타일 가이드:\n" + c.bible + "\n" : ""}${c.note ? "사용자 메모: " + c.note + "\n" : ""}
출력 JSON 형식:
{"why":"고른 이미지에서 살린 점(한글 1~2문장)","prompt":"영어 프롬프트"}`,

  feedback: (c) => `사용자가 이 장면의 결과 이미지에 피드백을 줬다. 아래 결과 이미지 파일을 직접 열어 보고(Read), 피드백을 정확히 반영한 다음 생성용 프롬프트 하나를 써라.
피드백에 없는 좋은 부분(구도·질감 등)은 유지한다. 피드백이 '이 이미지처럼'을 말하면 그 이미지의 특징을 프롬프트에 구체적으로 옮긴다.
장면: ${c.title}
설명: ${c.desc}
현재 프롬프트: ${c.prompt}
사용자 피드백: ${c.feedback}
피드백 대상 결과(파일 — 그때 쓴 프롬프트):
${c.targets.map((l) => "- " + l.file + " — " + l.prompt).join("\n") || "(이미지 없음 — 프롬프트만 보고 반영)"}
${c.bible ? "스타일 가이드(promptCore는 프로그램이 자동으로 붙이므로 반복하지 말 것):\n" + c.bible + "\n" : ""}
출력 JSON 형식:
{"read":"이미지에서 본 현재 상태(한글 1문장)","change":"무엇을 어떻게 바꿨는지(한글 1~2문장)","prompt":"영어 프롬프트"}`,

  direct: (c) => `사용자(디자이너, 이 프로젝트의 디렉터)가 프로젝트 진행 중에 방향을 바꾸는 디렉션을 줬다. 이 디렉션을 스타일 가이드과 장면 프롬프트에 반영하는 수정안을 만들어라.
바꿀 필요가 없는 항목은 그대로 두고, 디렉션과 관련된 부분만 고친다.
새 디렉션: ${c.text}
${c.others ? "이미 적용 중인 다른 디렉션(함께 지킬 것):\n" + c.others + "\n" : ""}브리프:
${c.brief}
현재 스타일 가이드${c.bibleLocked ? "(고정됨)" : "(초안)"}:
${c.bible || "(아직 없음)"}
장면 목록(id — 제목 — 현재 프롬프트):
${c.scenes.map((x) => "- " + x.id + " — " + x.title + " — " + x.prompt).join("\n") || "(장면 없음)"}
출력 JSON 형식:
{"summary":"디렉션을 어떻게 해석했는지(한글 1~2문장)",
 "bible":{"summary":"","texture":"","composition":"","lighting":"","mood":"","must":[],"avoid":[],"promptCore":"영어 15~30단어"},
 "scenes":[{"id":"장면 id","prompt":"새 영어 프롬프트","why":"바뀐 점(한글 짧게)"}]}
bible에는 바꿀 항목만 넣는다(바꿀 게 없으면 {}). scenes에는 프롬프트가 바뀌는 장면만 넣는다.`,

  taste: (c) => `디자이너 한 사람이 여러 프로젝트에서 고른 이미지(좋음·A컷), 지운 이미지, 피드백, 디렉션 기록이다. 이 사람의 평소 시각적 취향을 정리하라.
아래 이미지 파일이 있으면 직접 열어 보고(Read) 공통점을 찾는다. 프로젝트마다 달라지는 내용(소재·공연 주제)은 빼고, 반복되는 취향(색·질감·구도·조명·밀도·분위기)만 남긴다.
기록:
${c.lines.join("\n")}
${c.images.length ? "좋아한 이미지 파일:\n" + c.images.map((f) => "- " + f).join("\n") : ""}
${c.prev ? "이전 정리(참고, 새 기록이 우선):\n" + c.prev : ""}
출력 JSON 형식:
{"summary":"취향 한두 문장(한글)","likes":["좋아하는 것(한글, 짧게)"],"avoid":["싫어하는 것(한글, 짧게)"],"promptHints":"생성 프롬프트에 섞을 영어 키워드 8~15단어"}`,
};

function extractJson(text) {
  const s = String(text || "");
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(s);
  const body = fence ? fence[1] : s;
  const a = body.indexOf("{");
  if (a < 0) throw new Error("기획 결과를 읽지 못했습니다.");
  return require("./jsonfix").parseLoose(body);
}

// 여러 프로젝트를 동시에: Claude Code를 최대 3개까지 함께 돌린다
let running = null; // 마지막으로 시작한 실행 (예전 코드 호환용)
let active = 0;
const MAX_PARALLEL = 24; // 여러 프로젝트·여러 사람 지시를 동시에 — 넘치면 거절하지 않고 잠깐 기다렸다 시작

// runs Claude Code once with a finished prompt; resolves with its text answer
// 모델 단계: 최상위 모델(정확한 이름) → opus 별칭 → 계정 기본. 한 번 내려가면 그 이유를 기록해 화면에 알린다
const TOP_MODELS = ["claude-opus-5-5", "opus", ""];
let tier = 0, lastModel = "", tierNote = "", updating = null;
const modelErr = (t) => /model/i.test(t) && /(not (found|available|supported|exist)|invalid|unknown|no access|access to|does not have|issue with the selected)/i.test(t);
const prettyModel = (id) => { const m = /claude-(opus|sonnet|haiku|fable|mythos)-(\d+)-(\d+)/i.exec(id || ""); return m ? m[1][0].toUpperCase() + m[1].slice(1) + " " + m[2] + "." + m[3] : (id || ""); };
// Claude Code가 오래되어 새 모델 이름을 모르면 알아서 업데이트한다 (사용자가 직접 할 일 없음)
function selfUpdate(exe) {
  if (updating) return updating;
  updating = new Promise((r) => {
    try {
      const c = spawn(exe, ["update"], { windowsHide: true, shell: /\.cmd$/i.test(exe) });
      const t = setTimeout(() => { try { c.kill(); } catch {} r(false); }, 180000);
      c.on("error", () => { clearTimeout(t); r(false); });
      c.on("close", (code) => { clearTimeout(t); r(code === 0); });
    } catch { r(false); }
  });
  return updating;
}
function runPrompt(prompt, { cwd, onLog, timeoutMs, rules, model } = {}) {
  try { require("./usage").inc("claude"); } catch {}
  if (active >= MAX_PARALLEL) return new Promise((r) => setTimeout(r, 1500)).then(() => runPrompt(prompt, { cwd, onLog, timeoutMs, rules, model }));
  const exe = findClaude();
  if (!exe) return Promise.reject(Object.assign(new Error("이 PC에서 Claude Code를 찾지 못했습니다. AI 생성 → 진행 단계에서 설치 방법을 확인하세요."), { code: "NO_CLAUDE" }));
  const rulesFile = path.join(os.tmpdir(), "hyperstudio-planner-rules-" + process.pid + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + ".txt");
  fs.writeFileSync(rulesFile, (rules || RULES) + "\n\n" + require("./house").HOUSE, "utf8");
  const args = ["-p", "--output-format", "json", "--allowedTools", "Read,Glob,Grep,WebSearch", "--append-system-prompt-file", rulesFile];
  // 모델: 직접 고른 것(AD 채팅) → 환경 변수 → 기본은 최상위(Opus 5.5). '기본'을 골라도 최상위부터 시도
  const picked = model && model !== "default" ? model : (process.env.HS_CLAUDE_MODEL || "");
  const auto = !picked;
  const useModel = picked || TOP_MODELS[tier];
  if (useModel) args.push("--model", useModel);
  const retryDown = (why) => {
    if (!auto || tier >= TOP_MODELS.length - 1) return null;
    const from = TOP_MODELS[tier];
    // 정확한 이름을 모르면 먼저 Claude Code를 업데이트하고 같은 모델로 한 번 더
    if (tier === 0 && !updating) {
      if (onLog) onLog("Claude Code가 오래되어 Opus 5.5를 몰라요 — 자동으로 업데이트하는 중…");
      return selfUpdate(exe).then((okUp) => { if (!okUp) { tier++; tierNote = from + " 사용 불가 → " + (TOP_MODELS[tier] || "기본") + " (" + why.slice(0, 80) + ")"; } return runPrompt(prompt, { cwd, onLog, timeoutMs, rules, model }); });
    }
    tier++; tierNote = from + " 사용 불가 → " + (TOP_MODELS[tier] || "기본") + " (" + why.slice(0, 80) + ")";
    return runPrompt(prompt, { cwd, onLog, timeoutMs, rules, model });
  };
  const isCmd = /\.cmd$/i.test(exe);
  active++;
  const p = new Promise((ok, bad) => {
    const child = spawn(exe, args, {
      cwd, windowsHide: true, shell: isCmd,
      env: Object.assign({ MAX_THINKING_TOKENS: "31999" }, process.env, { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" }),
    });
    let out = "", err = "";
    const t = setTimeout(() => { try { child.kill(); } catch {} bad(new Error("기획 담당 응답이 너무 오래 걸려 멈췄습니다.")); }, timeoutMs || 300000);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e) => { clearTimeout(t); bad(new Error("Claude Code 실행 실패: " + e.message)); });
    child.on("close", (code) => {
      clearTimeout(t);
      let wrap;
      try { wrap = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).pop()); } catch {
        const msg = (err || out).trim().slice(0, 400);
        if (modelErr(msg)) { const r = retryDown(msg); if (r) return r.then(ok, bad); }
        if (/login|log in|auth|로그인|credential/i.test(msg)) return bad(new Error("Claude Code 로그인이 필요합니다. PowerShell(맥은 터미널)에서 claude 를 한 번 실행해 로그인하세요."));
        return bad(new Error("기획 담당 오류(" + code + "): " + (msg || "응답 없음")));
      }
      if (wrap.is_error) {
        const r = String(wrap.result || wrap.subtype || "");
        if (/not logged in|\/login|log in|unauthori|credential/i.test(r)) return bad(new Error("Claude Code에 아직 로그인하지 않았습니다. PowerShell(맥은 터미널)에서 claude 실행 → /login → 'Claude 계정(구독)'으로 로그인한 뒤 다시 시도하세요."));
        if (/usage limit|rate limit|limit reached/i.test(r)) { try { require("./usage").claudeLimit(r); } catch {} return bad(new Error("Claude 구독 사용 한도에 도달했습니다. 한도가 풀린 뒤 다시 시도하세요.")); }
        if (modelErr(r)) { const rr = retryDown(r); if (rr) return rr.then(ok, bad); }
        return bad(new Error("기획 담당 오류: " + r.slice(0, 300)));
      }
      try { require("./usage").addClaude(wrap); } catch {}
      // 실제로 답한 모델 기록 (가장 많이 쓴 모델)
      try { const mu = wrap.modelUsage || {}; const ks = Object.keys(mu).sort((a, b) => ((mu[b].outputTokens || 0) - (mu[a].outputTokens || 0))); if (ks[0]) lastModel = ks[0]; } catch {}
      if (onLog && lastModel) onLog("답한 모델: " + prettyModel(lastModel));
      ok(String(wrap.result || ""));
    });
    child.stdin.end(prompt, "utf8");
    if (onLog) onLog("기획 담당(Claude)이 작업 중입니다…");
  }).finally(() => { active--; try { fs.unlinkSync(rulesFile); } catch {} if (running === p) running = null; });
  running = p;
  return p;
}

// engine "codex" = ChatGPT through the Codex CLI; anything else = Claude Code
function taskText(task, ctx) {
  let t = TASKS[task](ctx);
  if (ctx.stage) t += "\n\n무대 디자인 (우리는 영상 디자인 파트다. 영상은 이 무대 위 LED에 걸린다 — 무대의 색·재질·조명·구조와 어울리고, LED 크기·비율에 맞는 구도로 만든다. 무대 이미지가 있으면 직접 열어 본다):\n" + ctx.stage;
  if (ctx.direction && task !== "direct") t += "\n\n프로젝트 디렉션(사용자가 진행 중에 정한 방향 — 다른 무엇보다 우선해서 반영):\n" + ctx.direction;
  if (ctx.taste && task !== "taste") t += "\n\n이 디자이너의 평소 취향(참고 — 브리프·스타일 가이드·디렉션과 부딪히면 그쪽이 우선):\n" + ctx.taste;
  return t;
}
async function run(task, ctx, opts) {
  opts = opts || {};
  let text;
  if (opts.engine === "gemini") {
    if (!gemini) throw new Error("Gemini 연결 모듈이 준비되지 않았습니다.");
    const files = (opts.images || []).filter((f) => fs.existsSync(f));
    const note = "(이 대화에서는 PC 파일을 직접 열 수 없다. 파일 경로가 나오면 첨부한 이미지와 위 내용으로 판단한다.)";
    text = await gemini.ask(RULES + "\n" + require("./house").HOUSE + "\n" + note + "\n\n" + (files.length ? "첨부한 이미지를 직접 보고 작업하라.\n\n" : "") + taskText(task, ctx) + "\n\n반드시 JSON 하나만 출력한다.", { images: files });
  } else if (opts.engine === "codex") {
    const codex = require("./codex");
    const files = (opts.images || []).filter((f) => fs.existsSync(f));
    text = await codex.exec(RULES + "\n" + require("./house").HOUSE + "\n\n" + (files.length ? "첨부한 이미지를 직접 보고 작업하라.\n\n" : "") + taskText(task, ctx), { cwd: opts.cwd, images: files, onLog: opts.onLog });
  } else {
    text = await runPrompt(taskText(task, ctx), opts);
  }
  try { return extractJson(text); } catch (e) { throw new Error(e.message + " (" + text.slice(0, 120) + ")"); }
}

// 버전 확인은 프로그램을 한 번 실행해야 하므로 10분에 한 번만 (자주 실행하면 그만큼 창이 뜰 위험이 생긴다)
let verCache = { exe: "", at: 0, version: "" };
function status(force) {
  const exe = findClaude();
  let version = "";
  if (exe) {
    if (!force && verCache.exe === exe && Date.now() - verCache.at < 600000) version = verCache.version;
    else {
      try { version = execFileSync(exe, ["--version"], { encoding: "utf8", windowsHide: true, timeout: 8000, shell: /\.cmd$/i.test(exe) }).trim(); } catch {}
      verCache = { exe, at: Date.now(), version };
    }
  }
  return { found: !!exe, path: exe || "", version, busy: active >= MAX_PARALLEL, active, model: modelInfo() };
}
// 앱을 멈추지 않는 버전 확인
let verJob = null;
function statusAsync(force) {
  const exe = findClaude();
  if (!exe || (!force && verCache.exe === exe && Date.now() - verCache.at < 600000)) return Promise.resolve(status(false));
  if (!verJob) verJob = new Promise((ok) => {
    const { execFile } = require("child_process");
    execFile(exe, ["--version"], { encoding: "utf8", windowsHide: true, timeout: 8000, shell: /\.cmd$/i.test(exe) }, (e, out) => { verCache = { exe, at: Date.now(), version: String(out || "").trim() }; ok(); });
  }).finally(() => { verJob = null; });
  return verJob.then(() => status(false));
}

// Gemini(웹, 구글 구독) — genflow.js가 브라우저와 함께 연결해 준다
let gemini = null;
function setGemini(g) { gemini = g; }

const modelInfo = () => ({ model: lastModel, label: prettyModel(lastModel), wanted: TOP_MODELS[tier] || "기본", note: tierNote });
module.exports = { run, runPrompt, modelInfo, prettyModel, status, statusAsync, findClaude, extractJson, RULES, setGemini };
