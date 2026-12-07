// STAGE CAD 저장 · 내보내기 · 러프 스케치로 무대 세우기
// 프로덕션 폴더/06_무대3D/모델.hfcad.json 에 저장한다. 내보낸 파일은 06_무대3D/내보내기 에 (덮어쓰지 않음).
const fs = require("fs");
const path = require("path");

const DIR = "06_무대3D";
const unique = (dir, base, ext) => { let name = base + ext, n = 1; while (fs.existsSync(path.join(dir, name))) name = base + "_v" + ++n + ext; return name; };

const SKETCH_RULES = [
  "너는 공연 무대 디자이너다. 첨부한 그림은 손으로 그린 러프 스케치(또는 사진 · 낙서)다. 치수가 정확하지 않으니 그림 안의 비례로 대략적인 크기를 잡는다.",
  "사용자가 알려 준 기준 크기(예: 무대 가로)가 있으면 그것을 기준으로 다른 것들의 크기를 비례로 정한다. 없으면 일반적인 중형 공연장 무대(가로 12m 안팎)로 가정한다.",
  "스케치에 적힌 숫자나 글자가 있으면 그것을 우선한다. 사람 그림이 있으면 1.7m로 보고 비례를 맞춘다.",
  "답은 JSON 하나만. 설명이나 코드 블록 표시 없이.",
  "좌표는 미터. 원점은 메인 무대 앞 가장자리 가운데. x는 객석에서 볼 때 오른쪽 +, y는 무대 안쪽(뒤) +, 객석은 y가 -. 높이는 객석 바닥=0.",
  "형식: {\"decks\":[{\"name\":,\"x\":중심x,\"y\":중심y,\"w\":가로,\"d\":깊이,\"h\":높이,\"rot\":0}] (사각형이 아니면 \"poly\":[[x,y],...]; 단이 여러 개면 z0=바닥 높이),",
  " \"leds\":[{\"name\":,\"x\":아래 가운데 x,\"y\":,\"w\":가로,\"h\":높이,\"bottom\":바닥에서 LED 아래까지,\"rot\":0,\"cab\":[0.5,0.5]}],",
  " \"truss\":[{\"x1\":,\"y1\":,\"x2\":,\"y2\":,\"z\":높이,\"size\":0.4}], \"towers\":[{\"x\":,\"y\":,\"h\":,\"size\":0.4}],",
  " \"walls\":[{\"x1\":,\"y1\":,\"x2\":,\"y2\":,\"h\":,\"t\":0.25}], \"seats\":[{\"name\":,\"x\":,\"y\":,\"w\":,\"d\":,\"rows\":,\"cols\":,\"rake\":0}],",
  " \"fixtures\":[{\"type\":\"spot\",\"x\":,\"y\":,\"z\":}], \"assumed\":[\"가정한 것들을 한국어 짧은 문장으로\"]}",
  "그림에 없는 것은 만들지 않는다(빈 배열). 무대 위 장식 구조물(아치 · 계단 · 단)은 decks 의 poly 나 단으로 표현한다.",
].join("\n");

module.exports = function register({ handle, workspace, progress, invoke }) {
  const projDir = (id) => workspace().projDir(id);
  const dir = (id, sub) => { const d = path.join(projDir(id), DIR, sub || ""); fs.mkdirSync(d, { recursive: true }); return d; };
  const file = (id) => path.join(dir(id), "모델.hfcad.json");

  handle("cad:load", ({ id }) => {
    try { return { model: JSON.parse(fs.readFileSync(file(id), "utf8")), at: fs.statSync(file(id)).mtimeMs }; } catch { return { model: null }; }
  });
  handle("cad:save", ({ id, model }) => {
    if (!model || !Array.isArray(model.ents)) throw new Error("저장할 모델이 없습니다.");
    const f = file(id);
    // 하루에 한 번 이전 모델을 보관 (덮어쓰기 대비)
    try { if (fs.existsSync(f)) { const day = new Date().toISOString().slice(0, 10), bak = path.join(dir(id, "모델_보관"), "모델_" + day + ".hfcad.json"); if (!fs.existsSync(bak)) fs.copyFileSync(f, bak); } } catch {}
    fs.writeFileSync(f, JSON.stringify(model), "utf8");
    return { ok: true, at: Date.now() };
  });
  // 내보내기: text(OBJ·DXF·SVG) 또는 dataUrl(PNG)
  handle("cad:saveFile", ({ id, name, text, dataUrl }) => {
    const d = dir(id, "내보내기"), ext = path.extname(String(name || "모델.txt")), base = path.basename(String(name || "모델"), ext).replace(/[\\/:*?"<>|]/g, "_");
    const out = path.join(d, unique(d, base, ext));
    if (dataUrl) fs.writeFileSync(out, Buffer.from(String(dataUrl).replace(/^data:[^;]+;base64,/, ""), "base64"));
    else fs.writeFileSync(out, String(text || ""), "utf8");
    return { path: out, name: path.basename(out), dir: d };
  });
  // 재질 텍스처: 레퍼런스에서 바로 만든 그림 저장
  const fileUrl = (p) => "/file?p=" + encodeURIComponent(p) + "&t=" + Math.floor(fs.statSync(p).mtimeMs);
  handle("cad:saveTex", ({ id, name, dataUrl }) => {
    const d = dir(id, "재질"), base = String(name || "재질").replace(/[\\/:*?"<>|]/g, "_"), out = path.join(d, unique(d, base, ".png"));
    fs.writeFileSync(out, Buffer.from(String(dataUrl || "").replace(/^data:[^;]+;base64,/, ""), "base64"));
    return { path: out, url: fileUrl(out), name: path.basename(out) };
  });
  // AI 텍스처 생성 (승인 후에만) — 레퍼런스 그림을 참고해 이음매 없는 재질 그림을 Flow(나노바나나 2.1)로
  handle("cad:genTex", async ({ id, ref, prompt, approved, name }) => {
    if (!approved) throw new Error("생성 승인이 확인되지 않았습니다.");
    const refs = ref && fs.existsSync(ref) ? [ref] : [];
    const p = require("./providers").get("flow");
    const out = await p.image({}, { prompt, refs, projectId: id, ratio: "1:1" }, (m) => progress && progress(m));
    const d = dir(id, "재질"), file = path.join(d, unique(d, "AI재질_" + String(name || "재질").replace(/[\\/:*?"<>|]/g, "_"), out.ext || ".png"));
    fs.writeFileSync(file, out.buffer);
    return { path: file, url: fileUrl(file), name: path.basename(file) };
  });
  // 도면 시트(SVG) → A3 가로 PDF (앱 안의 숨은 창에서 인쇄)
  handle("cad:pdf", async ({ id, svg, name }) => {
    let electron = null; try { electron = require("electron"); } catch {}
    if (!electron || !electron.BrowserWindow) throw new Error("PDF 저장은 설치한 앱에서만 됩니다");
    const os = require("os"), tmp = path.join(os.tmpdir(), "hf-sheet-" + Date.now() + ".html");
    fs.writeFileSync(tmp, '<!doctype html><meta charset="utf-8"><style>@page{size:A3 landscape;margin:0}html,body{margin:0;background:#fff}svg{width:420mm;height:297mm;display:block}</style>' + String(svg || ""), "utf8");
    const win = new electron.BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    try {
      await win.loadFile(tmp);
      const pdf = await win.webContents.printToPDF({ pageSize: "A3", landscape: true, printBackground: true, margins: { marginType: "none" } });
      const d = dir(id, "내보내기"), base = path.basename(String(name || "도면.pdf"), ".pdf").replace(/[\\/:*?"<>|]/g, "_"), out = path.join(d, unique(d, base, ".pdf"));
      fs.writeFileSync(out, pdf);
      return { path: out, name: path.basename(out) };
    } finally { try { win.destroy(); } catch {} try { fs.unlinkSync(tmp); } catch {} }
  });
  // 러프 스케치 → 무대 사양 (Claude가 그림을 보고 비례로 잡음)
  handle("cad:fromSketch", async ({ id, file: img, widthM, note }) => {
    if (!invoke) throw new Error("이 버전에서는 스케치를 읽을 수 없습니다.");
    if (!img || !fs.existsSync(img)) throw new Error("스케치 그림을 찾지 못했습니다.");
    const d = dir(id, "원본/스케치"), ext = path.extname(img) || ".png", saved = path.join(d, unique(d, "스케치", ext));
    fs.copyFileSync(img, saved);
    progress && progress("스케치를 보고 비례를 잡는 중입니다… (보통 1~2분)");
    const prompt = "# 러프 스케치 → 그림: " + path.relative(projDir(id), saved).replace(/\\/g, "/") +
      (widthM ? "\n- 기준 크기: 메인 무대 가로 약 " + widthM + "m" : "\n- 기준 크기: 알려 주지 않음 (일반적인 크기로 가정)") +
      (note ? "\n- 사용자 메모: " + note : "") + "\n\n이 스케치를 보고 대략적인 비례로 무대 사양 JSON을 만들어 줘.";
    const r = await invoke("planner:ask", { id, rules: SKETCH_RULES, images: [saved], prompt });
    let sp;
    try { const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t); sp = JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); }
    catch { throw new Error("스케치를 무대로 옮기지 못했습니다. 메모에 무엇이 어디 있는지 적어 다시 해 보세요."); }
    if (!(sp.decks || []).length && !(sp.leds || []).length) throw new Error("스케치에서 무대나 LED를 찾지 못했습니다. 메모에 적어 주세요.");
    return { spec: sp, sketch: saved };
  });
};
