// The "writer": turns a project brief + genre/style presets into concept directions, cut lists and prompts.
// It only writes text. It never starts an image or video generation.

const SYSTEM = [
  "You are the creative planner inside HYPER FLOW, a tool used by a Korean stage-visuals team (concerts, corporate events, musicals, media facades).",
  "You receive a project brief plus the team's genre preset and style preset. Follow the presets closely: they describe the look the team wants and what to avoid.",
  "Image and video prompts must be written in English, be concrete about subject, composition, lighting, color and texture, and must state the style keywords from the style preset.",
  "Never ask for text, letters, logos or real people's faces inside generated images; those are added later in editing software.",
  "Titles, descriptions and camera notes that the team reads must be written in Korean.",
  "Reply with a single JSON object and nothing else. No markdown fences, no commentary.",
].join("\n");

function context(ctx) {
  const p = ctx.project;
  return [
    "## Project brief",
    "Name: " + p.name,
    "Genre: " + (p.genre || "(none)"),
    "Styles: " + ((p.styles || []).join(", ") || "(none)"),
    "Purpose: " + (p.purpose || ""),
    "Total length: " + (p.seconds || 30) + " seconds",
    "Aspect ratio: " + (p.ratio || "16:9"),
    "Intent and content: " + (p.intent || ""),
    "Must include: " + (p.must || ""),
    "Avoid: " + (p.avoid || ""),
    "Reference image notes (the team's notes on each reference — follow them): " + (p.refNotes ? Object.entries(p.refNotes).map(([k, n]) => k + " = " + n).join("; ") : "(none)"),
    "",
    "## Genre preset",
    ctx.genreText || "(none)",
    "",
    "## Style preset",
    ctx.styleText || "(none)",
  ].join("\n");
}

// Models sometimes wrap JSON in fences or add a sentence; take the outermost object.
function parseJson(text) {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("작성 AI의 답변을 읽지 못했습니다. 다시 시도하세요.");
  try {
    return require("./jsonfix").parseLoose(text);
  } catch {
    throw new Error("작성 AI의 답변 형식이 올바르지 않습니다. 다시 시도하세요.");
  }
}

// look = { images, notes, artworks } from main.js: images the writer can see, a line per image group,
// and the file names of the project's source artworks (in the order they were sent).
function lookText(look) {
  if (!look || !look.notes || !look.notes.length) return "";
  return ["", "## Attached images (in this order)", ...look.notes.map((n) => "- " + n)].join("\n");
}

const ARTWORK_RULE = [
  "The project is built from the team's own source artwork (attached first). It is the main source, more important than the style preset:",
  "- Read what is actually in the artwork: motifs, places, objects, color, texture, how it is drawn.",
  "- Keep its drawing technique, palette and texture in every prompt. Describe them concretely in words, because the image tool only sees the prompt plus a few reference images.",
  "- Do not invent a different art style. If the style preset disagrees with the artwork, follow the artwork.",
].join("\n");

async function concepts(provider, keys, ctx, look) {
  const hasArt = look && look.artworks && look.artworks.length;
  const prompt = [
    context(ctx),
    lookText(look),
    "",
    "## Task",
    hasArt ? ARTWORK_RULE : "",
    hasArt
      ? "Propose 4 key-visual directions that grow out of the source artwork: e.g. a wider establishing view of its world, a close-up on one of its motifs, a night or season variant, a version arranged for the stage. All must look like the same artist made them."
      : "Propose 4 clearly different key-visual concept directions for this project (different composition, motif and color emphasis, all inside the style preset).",
    !hasArt && look && look.images && look.images.length ? "Reference images from the team are attached. Match their look." : "",
    'Return JSON: {"concepts":[{"title":"short Korean title","note":"one Korean sentence on the idea","prompt":"English image prompt"}]}',
  ].join("\n");
  const out = parseJson(await provider.text(keys, { system: SYSTEM, prompt, images: look ? look.images : [], json: true }));
  if (!Array.isArray(out.concepts) || !out.concepts.length) throw new Error("작성 AI가 시안 방향을 돌려주지 않았습니다.");
  return out.concepts.map((c) => ({ title: String(c.title || ""), note: String(c.note || ""), prompt: String(c.prompt || "") }));
}

async function cuts(provider, keys, ctx, section, conceptPrompt, look) {
  const arts = (look && look.artworks) || [];
  const prompt = [
    context(ctx),
    lookText(look),
    "",
    "## Storyboard section",
    "Heading: " + (section.heading || ""),
    "Program: " + (section.program || ""),
    "Description: " + (section.description || ""),
    conceptPrompt ? "\n## Approved key visual (keep every cut in this look)\n" + conceptPrompt : "",
    "",
    "## Task",
    arts.length ? ARTWORK_RULE : "",
    "Write the cut list for this section. Use the genre preset's default cut structure. The cut lengths must add up to the total length. Show a clear arc: opening, development, climax, ending.",
    arts.length
      ? "Base the cuts on the source artwork. When a cut shows a part of an artwork, say which part with \"region\": artwork number (1 = first artwork listed above) and the horizontal span as fractions of its width (0 = left edge, 1 = right edge). Use null when the cut is a new scene that is not a part of the artwork."
      : "",
    'Return JSON: {"cuts":[{"title":"Korean cut title starting with its number, e.g. 1.오프닝","seconds":5,"description":"Korean, what we see","camera":"Korean, camera and motion","transition":"Korean, optional","prompt":"English image prompt for this cut","videoPrompt":"English motion prompt for image-to-video: camera move and what moves"' +
      (arts.length ? ',"region":{"artwork":1,"from":0.0,"to":0.25}' : "") + "}]}",
  ].join("\n");
  const out = parseJson(await provider.text(keys, { system: SYSTEM, prompt, images: look ? look.images : [], json: true }));
  if (!Array.isArray(out.cuts) || !out.cuts.length) throw new Error("작성 AI가 컷 구성을 돌려주지 않았습니다.");
  return out.cuts.map((c) => {
    const cut = {
      title: String(c.title || ""), seconds: Number(c.seconds) || 5, description: String(c.description || ""), camera: String(c.camera || ""),
      transition: String(c.transition || ""), prompt: String(c.prompt || ""), videoPrompt: String(c.videoPrompt || ""),
    };
    // keep a usable artwork region so the cut can be cropped from the artwork without generating
    const r = c.region;
    if (r && arts.length) {
      const art = arts[Math.max(0, Math.min(arts.length - 1, (Number(r.artwork) || 1) - 1))];
      let from = Math.max(0, Math.min(1, Number(r.from))), to = Math.max(0, Math.min(1, Number(r.to)));
      if (to < from) [from, to] = [to, from];
      if (art && isFinite(from) && isFinite(to) && to - from > 0.005) cut.artRegion = { artwork: art, from, to };
    }
    return cut;
  });
}

// ---------- performance materials -> what the team has to make ----------
const PLAN_SYSTEM = [
  "You are the production planner inside HYPER FLOW, used by a small Korean stage-visuals team.",
  "The team makes the video content for live performances and events (concerts, musicals, ceremonies, festivals, media facades).",
  "On site they usually have one designer who edits video and one operator who plays it back in Resolume, so every deliverable is a video or image file ready for playback, often a seamless loop.",
  "You read the client's materials (plans, cue sheets, run sheets, stage drawings, performer lists, notes) and work out every visual the team has to produce.",
  "Write everything the team reads in Korean. Reply with a single JSON object and nothing else. No markdown fences, no commentary.",
  require("./house").HOUSE_EN,
].join("\n");

const CATEGORIES = ["오프닝", "곡·장면 배경(VJ)", "VCR·인서트 영상", "타이틀·자막", "출연자 소개·로워서드", "대기·인터미션 루프", "엔딩·크레딧", "로고·후원사", "무대 전환·브릿지", "기타"];
const METHODS = ["모션그래픽(AE)", "AI 생성 영상", "실사 편집", "artwork 활용", "실시간·송출 소스", "기타"];

// m = { texts: [{name, text, cut}], documents: [{name, pdf}], images: [{media_type,data}], imageNotes: [], memo, skipped: [] }
async function plan(provider, keys, ctx, m) {
  const parts = ["## Project", "Name: " + ctx.project.name, "Genre: " + (ctx.project.genre || "(none)"), "Notes from the team: " + (m.memo || "(none)"), ""];
  if (m.documents.length) parts.push("## PDF materials (attached)", ...m.documents.map((d) => "- " + d.name), "");
  if (m.imageNotes.length) parts.push("## Image materials (attached, in this order)", ...m.imageNotes.map((n) => "- " + n), "");
  for (const t of m.texts) parts.push("## Material: " + t.name + (t.cut ? " (long file, only the first part is included)" : ""), t.text || "(empty)", "");
  if (m.skipped.length) parts.push("## Files that could not be read", ...m.skipped.map((s) => "- " + s), "");
  parts.push(
    "## Task",
    "1. Summarise the performance in an overview: title, date and time, venue, screens and LED setup, resolution of each screen, running time, performers, and a short summary of the show and the visual concept.",
    "2. List every visual deliverable the team has to produce. One item per separate file to make: each song or scene background is its own item, each VCR is its own item, a set of lower thirds can be one item. Include things the materials imply but do not name (countdown, waiting loop before the show, intermission loop, sponsor logos, ending credits) when the show clearly needs them, and say in the content that it is a suggestion.",
    "3. Do not invent facts. When the materials do not say something you need (resolution, exact length, song list, logo files, who supplies footage), write \"확인 필요\" in that field and add a question for the client.",
    "4. Order the items in show order.",
    "Fields for each item:",
    "- name: short Korean name, e.g. \"오프닝 영상\", \"2곡 섬집아기 배경\"",
    "- category: one of " + CATEGORIES.join(", "),
    "- screen: where it plays (e.g. 메인 LED, 사이드 LED, 전체)",
    "- spec: resolution, aspect ratio, frame rate or file notes, e.g. \"7680x2160 / 30fps / 루프\"",
    "- duration: length, e.g. \"2분\", \"곡 길이(약 4분)\", \"15분 루프\"",
    "- cue: when it plays, from the cue sheet if possible",
    "- content: what to make, 2 to 4 Korean sentences: what we see, mood, motion, text on screen",
    "- sources: what the team needs to receive or prepare (logos, lyrics, photos, music, footage, artwork)",
    "- method: one of " + METHODS.join(", "),
    "- priority: 높음, 보통 or 낮음 (높음 = show cannot run without it)",
    'Return JSON: {"overview":{"title":"","date":"","venue":"","screens":"","resolution":"","runtime":"","performers":"","summary":""},"questions":["Korean question"],"items":[{"name":"","category":"","screen":"","spec":"","duration":"","cue":"","content":"","sources":"","method":"","priority":""}]}'
  );
  const out = parseJson(await provider.text(keys, { system: PLAN_SYSTEM, prompt: parts.join("\n"), images: m.images, documents: m.documents, json: true }));
  if (!Array.isArray(out.items)) throw new Error("작성 AI가 제작 리스트를 돌려주지 않았습니다.");
  const str = (v) => (v == null ? "" : String(v));
  const o = out.overview || {};
  return {
    overview: Object.fromEntries(["title", "date", "venue", "screens", "resolution", "runtime", "performers", "summary"].map((k) => [k, str(o[k])])),
    questions: (out.questions || []).map(str).filter(Boolean),
    items: out.items.map((i) => Object.fromEntries(["name", "category", "screen", "spec", "duration", "cue", "content", "sources", "method", "priority"].map((k) => [k, str(i[k])]))),
  };
}

module.exports = { concepts, cuts, plan, CATEGORIES, METHODS };
