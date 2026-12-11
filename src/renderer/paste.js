/* 레퍼런스 붙여넣기 — 복사한 이미지(웹·포토샵·캡처)나 탐색기/Finder에서 복사한 파일을 Ctrl+V(맥 ⌘V)로 넣는다.
   넣는 곳: 레퍼런스 고르기 창이 열려 있으면 그 창 → 마우스가 올라가 있는 끌어다 놓기 영역 → 지금 보고 있는 화면 */
/* global S, G, GEN, $, call, busy, toast, render, upload, reloadProject, saveGen, saveConcepts, saveBoard */

const PASTE = { x: -1, y: -1 };
document.addEventListener("mousemove", (e) => { PASTE.x = e.clientX; PASTE.y = e.clientY; }, { passive: true });

const PASTE_KEY = /Mac/i.test(navigator.platform || "") ? "⌘V" : "Ctrl+V";
const IMG_RE = /\.(png|jpe?g|webp|gif|bmp|tiff?)$/i;

function clipFiles(e, anyFile) {
  const out = [], seen = new Set();
  const take = (f) => {
    if (!f) return;
    const isImg = /^image\//.test(f.type) || IMG_RE.test(f.name || "");
    if (!isImg && !anyFile) return;
    const k = (f.name || "") + "|" + f.size + "|" + f.type;
    if (seen.has(k)) return; seen.add(k); out.push(f);
  };
  const dt = e.clipboardData;
  if (!dt) return out;
  for (const f of Array.from(dt.files || [])) take(f);
  for (const it of Array.from(dt.items || [])) if (it.kind === "file") take(it.getAsFile());
  return out;
}

function stamp() {
  const d = new Date(), two = (n) => String(n).padStart(2, "0");
  return String(d.getFullYear()).slice(2) + two(d.getMonth() + 1) + two(d.getDate()) + "_" + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds());
}
// pasted bitmaps all arrive as "image.png" — give them a readable, unique name
function pasteName(f, i) {
  const n = f.name || "";
  if (n && !/^image\.(png|jpe?g|gif|bmp|tiff?)$/i.test(n)) return n;
  const ext = (/\/(png|jpeg|jpg|webp|gif|bmp)$/.exec(f.type || "") || [, "png"])[1].replace("jpeg", "jpg");
  return "붙여넣기_" + stamp() + (i ? "_" + (i + 1) : "") + "." + ext;
}

async function uploadAll(files) {
  return busy("붙여넣은 파일을 넣는 중입니다.", () => Promise.all(files.map((f, i) => upload(f, pasteName(f, i)))));
}

// project 레퍼런스 폴더에 넣고 "레퍼런스/이름" 목록을 돌려준다
async function addToProjectRefs(paths) {
  const added = await call("project:addRefs", { id: S.cur.id, files: paths });
  const names = (Array.isArray(added) ? added : paths).map((p) => "references/" + String(p).split(/[\\/]/).pop());
  if (S.gen) { const fresh = await call("gen:read", { id: S.cur.id }); S.gen.refChoices = fresh.refChoices; }
  return names;
}

function where(kind) {
  return { materials: "자료", artworks: "아트워크", projectRefs: "프로젝트 레퍼런스", styleRefs: "스타일 레퍼런스", conceptImg: "시안", cutImg: "컷 이미지", cutVid: "컷" }[kind] || "레퍼런스";
}

document.addEventListener("paste", async (e) => {
  // 명령창·휴대폰 명령 칸·새 프로덕션 창이 먼저 받은 붙여넣기는 건드리지 않는다
  if (e.defaultPrevented) return;
  if (e.target && e.target.closest && e.target.closest("#wchat, #pcmd, .np")) return;
  const t = e.target;
  const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
  const modal = $("#modal");
  const modalOpen = modal && !modal.classList.contains("hidden");
  const zone = !modalOpen && PASTE.x >= 0 ? (document.elementFromPoint(PASTE.x, PASTE.y) || { closest: () => null }).closest("[data-drop]") : null;
  const anyFile = !!(zone && zone.dataset.drop === "materials") || (S.view === "project" && S.tab === "plan");
  const files = clipFiles(e, anyFile);
  if (!files.length) return; // 글자 붙여넣기는 그대로
  if (typing && !files.length) return;
  e.preventDefault();

  try {
    // 1) 레퍼런스 고르기 창
    if (modalOpen && typeof window.onRefPasted === "function") {
      if (!S.cur) return;
      const names = await addToProjectRefs(await uploadAll(files));
      window.onRefPasted(names);
      return toast("붙여넣은 이미지 " + names.length + "장을 레퍼런스로 추가했습니다.");
    }
    if (modalOpen) return toast("창을 닫은 뒤 붙여넣어 주세요.", true);

    // 2) 마우스가 올라가 있는 끌어다 놓기 영역
    if (zone) {
      const [kind, arg] = zone.dataset.drop.split(":");
      const paths = await uploadAll(files);
      if (kind === "materials") { await call("materials:add", { id: S.cur.id, files: paths }); await reloadProject(); }
      else if (kind === "artworks") { await call("project:addArtworks", { id: S.cur.id, files: paths }); await reloadProject(); }
      else if (kind === "projectRefs") { await call("project:addRefs", { id: S.cur.id, files: paths }); await reloadProject(); }
      else if (kind === "styleRefs") { await call("style:addRefs", { name: arg, files: paths }); S.presets = await call("presets:get"); S.presetSel = arg; render(); }
      else if (kind === "conceptImg") { await saveConcepts(); await call("concept:import", { id: S.cur.id, conceptId: arg, file: paths[0] }); await reloadProject(); }
      else if (kind === "cutImg") { await saveBoard(); await call("cut:importImage", { id: S.cur.id, cutId: arg, file: paths[0] }); await reloadProject(); }
      else if (kind === "stage3d") { await ACT.s3AddFiles(paths); return toast("도면 " + paths.length + "장을 넣었습니다."); }
      else if (kind === "stageDesign") { GEN.stage = Object.assign(await call("stage:add", { id: S.cur.id, files: paths }), { pid: S.cur.id }); render(); return toast("무대 디자인에 " + paths.length + "장을 넣었습니다."); }
      else return toast("여기에는 이미지를 붙여넣을 수 없습니다.", true);
      return toast("붙여넣은 파일 " + paths.length + "개를 " + where(kind) + "에 넣었습니다.");
    }

    // 3) 지금 보고 있는 화면
    if (S.view === "presets" && S.presetTab === "styles") {
      const sel = (S.presets.styles || []).find((x) => x.name === S.presetSel) || (S.presets.styles || [])[0];
      if (!sel) return toast("스타일을 먼저 만들어 주세요.", true);
      await call("style:addRefs", { name: sel.name, files: await uploadAll(files) });
      S.presets = await call("presets:get"); S.presetSel = sel.name; render();
      return toast("'" + sel.name + "' 스타일 레퍼런스에 넣었습니다.");
    }
    if (S.view !== "project" || !S.cur) return toast("프로젝트를 연 뒤 붙여넣어 주세요.", true);

    if (S.tab === "plan") {
      await call("materials:add", { id: S.cur.id, files: await uploadAll(files) }); await reloadProject();
      return toast("붙여넣은 파일을 자료에 넣었습니다.");
    }
    const names = await addToProjectRefs(await uploadAll(files));
    if (S.tab === "bible" && S.gen) {
      const b = G().bible; const cur = b.refs || [];
      const room = Math.max(0, 3 - cur.length);
      b.refs = cur.concat(names.slice(0, room));
      await saveGen(); render();
      return toast(room ? "스타일 레퍼런스에 " + Math.min(room, names.length) + "장 붙였습니다." + (names.length > room ? " (최대 3장 — 나머지는 프로젝트 레퍼런스 폴더에만 넣었습니다)" : "")
        : "스타일 레퍼런스가 이미 3장이라 프로젝트 레퍼런스 폴더에만 넣었습니다.", !room);
    }
    if (S.tab === "scenes" && S.gen && GEN.cur) {
      const it = G().items.find((x) => x.id === GEN.cur);
      if (it) {
        const room = Math.max(0, 4 - it.refs.length);
        it.refs = it.refs.concat(names.slice(0, room));
        await saveGen(); render();
        return toast(room ? "'" + it.title + "' 컷 레퍼런스에 " + Math.min(room, names.length) + "장 붙였습니다." : "이 컷은 레퍼런스가 이미 4개라 프로젝트 레퍼런스 폴더에만 넣었습니다.", !room);
      }
    }
    if (typeof reloadProject === "function" && S.tab === "brief") await reloadProject(); else render();
    toast("붙여넣은 이미지 " + names.length + "장을 프로젝트 레퍼런스 폴더에 넣었습니다. 컷·스타일 가이드에서 고를 수 있습니다.");
  } catch (err) { /* call/upload already showed the message */ }
});
