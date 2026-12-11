// 편집 방식 — AI로 끝내지 않고 우리 손으로 고치기 쉽게 넘긴다.
//   포토샵: A컷을 '피사체(레이어 마스크) · 배경(빈 자리 채움) · 원본' 레이어 PSD로 나눈다 (픽셀을 자르지 않고 마스크로)
//   애프터 이펙트: 레이어 PSD를 컴프로 불러와 깊이감(2.5D) 카메라 움직임을 넣은 .aep 를 만든다 (렌더는 걸지 않는다)
//   프리미어: 장면 순서대로 영상·컷을 이어 붙인 시퀀스(XML)를 만든다 — 프리미어에서 가져오기만 하면 된다
// 결과는 프로젝트의 05_edit 폴더에 쌓이고, 기존 파일은 덮어쓰지 않는다.
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn, spawnSync } = require("child_process");

const EDIT_DIR = "05_edit";
const IMPORT_SUB = "가져온 소스";
const isWin = process.platform === "win32", isMac = process.platform === "darwin";
const now = () => new Date().toLocaleString("ko-KR", { hour12: false });
const unique = (dir, base, ext) => { let n = base + ext, k = 1; while (fs.existsSync(path.join(dir, n))) n = base + "_v" + ++k + ext; return n; };
const layerDir = (dir, file) => path.join(dir, "04_generate", "_layers", require("crypto").createHash("md5").update(path.resolve(file)).digest("hex").slice(0, 8) + "_" + path.basename(file).replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "_").slice(0, 40));
const safe = (s) => String(s || "장면").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
const jsStr = (s) => JSON.stringify(String(s).replace(/\\/g, "/"));

// ---------- 어도비 프로그램 찾기 ----------
function adobeDirs() {
  const out = [];
  if (isWin) for (const b of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) { const d = b && path.join(b, "Adobe"); if (d && fs.existsSync(d)) for (const n of fs.readdirSync(d)) out.push(path.join(d, n)); }
  if (isMac && fs.existsSync("/Applications")) for (const n of fs.readdirSync("/Applications")) if (/^Adobe /.test(n)) out.push(path.join("/Applications", n));
  return out.sort().reverse(); // 최신 버전 먼저
}
let APP_OVERRIDE = {}; // 설정에서 직접 고른 프로그램 위치 (자동으로 못 찾을 때)
function findApp(kind) {
  const o = APP_OVERRIDE[kind]; if (o && fs.existsSync(o)) return { name: path.basename(o), path: o };
  for (const d of adobeDirs()) {
    const n = path.basename(d);
    if (kind === "ps" && /^Adobe Photoshop( 20\d\d)?( \(Beta\))?$/i.test(n)) { const f = isWin ? path.join(d, "Photoshop.exe") : fs.readdirSync(d).find((x) => /\.app$/.test(x)); if (f && (isWin ? fs.existsSync(f) : true)) return { name: n, path: isWin ? f : path.join(d, f) }; }
    if (kind === "ae" && /^Adobe After Effects( 20\d\d)?( \(Beta\))?$/i.test(n)) { const f = isWin ? path.join(d, "Support Files", "AfterFX.exe") : fs.readdirSync(d).find((x) => /\.app$/.test(x)); if (f && (isWin ? fs.existsSync(f) : true)) return { name: n, path: isWin ? f : path.join(d, f) }; }
    if (kind === "pr" && /^Adobe Premiere Pro( 20\d\d)?( \(Beta\))?$/i.test(n)) { const f = isWin ? path.join(d, "Adobe Premiere Pro.exe") : fs.readdirSync(d).find((x) => /\.app$/.test(x)); if (f) return { name: n, path: isWin ? f : path.join(d, f) }; }
  }
  return null;
}

// ---------- 스크립트 실행 ----------
const tmpDir = () => { const d = path.join(os.tmpdir(), "hyperstudio", "adobe"); fs.mkdirSync(d, { recursive: true }); return d; };
// 포토샵은 밖에서 보낸 스크립트마다 '실행할까요?' 확인창을 띄워 자동 작업이 멈춘다.
// 사용자가 한 번 허락하면 설정 파일(PSUserConfig.txt)에 WarnRunningScripts 0 을 넣는다 (포토샵 다시 켜면 적용)
function psConfigFiles() {
  const out = [];
  const base = isWin ? path.join(process.env.APPDATA || "", "Adobe") : path.join(os.homedir(), "Library", "Preferences");
  try { for (const d of fs.readdirSync(base)) if (/^Adobe Photoshop/i.test(d)) { if (/Settings$/i.test(d)) { out.push(path.join(base, d, "PSUserConfig.txt")); continue; } const dd = path.join(base, d); for (const s2 of fs.readdirSync(dd)) if (/Settings$/i.test(s2)) out.push(path.join(dd, s2, "PSUserConfig.txt")); } } catch {}
  return out;
}
const psWarnOff = () => { const f = psConfigFiles(); return f.length > 0 && f.every((x) => { try { return /WarnRunningScripts\s+0/.test(fs.readFileSync(x, "utf8")); } catch { return false; } }); };
// ExtendScript는 BOM이 없으면 한글 경로를 시스템 코드페이지로 읽어 깨진다 — 항상 UTF-8 BOM으로 쓴다
const writeJsx = (f, jsx) => fs.writeFileSync(f, "\ufeff" + jsx, "utf8");
function runPs(jsx, app) {
  const f = path.join(tmpDir(), "ps_" + Date.now() + ".jsx"); writeJsx(f, jsx);
  if (isWin) {
    // 포토샵 실행 파일에 스크립트를 넘긴다 — 이미 켜져 있으면 그 창에서, 아니면 켜서 실행한다.
    // (COM은 베타·버전마다 등록 이름이 달라 멈추는 일이 있어 쓰지 않는다)
    const exe = (app && app.path) || (findApp("ps") || {}).path;
    if (!exe) return Promise.reject(new Error("이 PC에서 포토샵을 찾지 못했습니다."));
    const p = spawn(exe, [f], { detached: true, stdio: "ignore", windowsHide: true }); p.on("error", () => {}); p.unref();
    return Promise.resolve();
  }
  if (isMac) { const target = app && app.path ? 'application "' + app.path + '"' : 'application id "com.adobe.Photoshop"'; spawn("osascript", ["-e", "tell " + target + ' to do javascript file (POSIX file "' + f + '")'], { detached: true, stdio: "ignore" }).unref(); return Promise.resolve(); }
  return Promise.reject(new Error("이 컴퓨터에서는 포토샵을 자동으로 실행할 수 없습니다."));
}
function runAe(app, jsx) {
  const f = path.join(tmpDir(), "ae_" + Date.now() + ".jsx"); writeJsx(f, jsx);
  if (isWin) { const p = spawn(app.path, ["-r", f], { detached: true, stdio: "ignore", windowsHide: false }); p.on("error", () => {}); p.unref(); return; }
  if (isMac) { spawn("osascript", ["-e", 'tell application "' + app.path + '" to DoScriptFile "' + f + '"'], { detached: true, stdio: "ignore" }).unref(); return; }
  throw new Error("이 컴퓨터에서는 애프터 이펙트를 자동으로 실행할 수 없습니다.");
}
const waitFile = (f, ms) => new Promise((ok, bad) => { const t0 = Date.now(); const tick = () => { if (fs.existsSync(f)) return ok(); if (Date.now() - t0 > ms) return bad(new Error("시간이 너무 오래 걸립니다. 프로그램 창에 확인 메시지가 떠 있는지 봐 주세요.")); setTimeout(tick, 1500); }; tick(); });

// ---------- 포토샵: 레이어 분리 PSD ----------
function psJsx(jobs, done, target, live) {
  return `#target photoshop
app.displayDialogs = DialogModes.NO;
var jobs = ${JSON.stringify(jobs.map((j) => ({ src: j.src.replace(/\\/g, "/"), out: j.out.replace(/\\/g, "/"), layers: (j.layers || []).map((l) => ({ file: l.file.replace(/\\/g, "/"), name: l.name })) })))};
var log = [];
function sid(s){ return stringIDToTypeID(s); } function cid(s){ return charIDToTypeID(s); }
function px(v){ return new UnitValue(v, "px"); }
function caFill(){ var f = new ActionDescriptor(); f.putEnumerated(cid("Usng"), cid("FlCn"), sid("contentAware")); f.putUnitDouble(cid("Opct"), cid("#Prc"), 100); f.putEnumerated(cid("Md  "), cid("BlnM"), cid("Nrml")); executeAction(cid("Fl  "), f, DialogModes.NO); }
function maskFromSel(){ var m = new ActionDescriptor(); m.putClass(cid("Nw  "), cid("Chnl")); var r = new ActionReference(); r.putEnumerated(cid("Chnl"), cid("Chnl"), cid("Msk ")); m.putReference(cid("At  "), r); m.putEnumerated(cid("Usng"), cid("UsrM"), cid("RvlS")); executeAction(cid("Mk  "), m, DialogModes.NO); }
function selTrans(add){ var d = new ActionDescriptor(); var r = new ActionReference(); r.putProperty(cid("Chnl"), cid("fsel")); d.putReference(cid("null"), r); var t = new ActionReference(); t.putEnumerated(cid("Chnl"), cid("Chnl"), cid("Trsp")); d.putReference(cid("T   "), t); executeAction(add ? cid("AddT") : cid("setd"), d, DialogModes.NO); }
// Nano Banana 3로 뽑은 투명 컷(그림과 같은 크기·같은 자리)을 레이어로 넣는다
function placeLayers(doc, list, above){
  var out = [];
  for (var q = 0; q < list.length; q++) {
    try {
      var ld = app.open(File(list[q].file));
      if (Math.round(ld.width.as("px")) !== Math.round(doc.width.as("px")) || Math.round(ld.height.as("px")) !== Math.round(doc.height.as("px"))) ld.resizeImage(doc.width, doc.height, doc.resolution, ResampleMethod.BICUBICAUTOMATIC);
      var src = ld.activeLayer; if (src.isBackgroundLayer) src.isBackgroundLayer = false;
      var nl = src.duplicate(doc, ElementPlacement.PLACEATBEGINNING);
      ld.close(SaveOptions.DONOTSAVECHANGES); app.activeDocument = doc;
      nl.name = "레이어 " + (q + 1) + " · " + (list[q].name || "물체"); nl.move(above, ElementPlacement.PLACEBEFORE); above = nl;
      if (${live ? "true" : "false"}) { try { app.refresh(); } catch (er) {} } // 라이브 모드: 레이어가 하나씩 들어가는 과정을 보여 준다
      out.push(nl);
    } catch (e) { log.push({ out: list[q].file, ok: false, note: "NB3 레이어를 넣지 못함: " + e }); try { app.activeDocument = doc; } catch (e2) {} }
  }
  return out;
}
function savePng(doc, layer, file, hideOthers){ // 한 레이어만 보이게 해서 투명 PNG로 내보낸다
  var vis = []; for (var k = 0; k < doc.layers.length; k++) { vis.push(doc.layers[k].visible); doc.layers[k].visible = (doc.layers[k] === layer); }
  var o = new PNGSaveOptions(); o.compression = 6; doc.saveAs(File(file), o, true, Extension.LOWERCASE);
  for (var k2 = 0; k2 < doc.layers.length; k2++) doc.layers[k2].visible = vis[k2];
}
// 빈 자리 채우기: 한 번에 → 안 되면 가로 띠로 나눠 조금씩 → 그래도 안 되면 주변 색을 번지게
function fillHole(doc, ch){
  var W = doc.width.as("px"), H = doc.height.as("px");
  doc.selection.load(ch); doc.selection.expand(px(Math.max(10, Math.round(W / 150))));
  try { caFill(); return "한 번에 채움"; } catch (e) {}
  var bands = [8, 16, 32], okAll = false;
  for (var bi = 0; bi < bands.length && !okAll; bi++) {
    var n = bands[bi], fails = 0;
    for (var y = 0; y < n; y++) {
      var y0 = Math.floor(H * y / n), y1 = Math.ceil(H * (y + 1) / n);
      doc.selection.load(ch); doc.selection.expand(px(Math.max(10, Math.round(W / 150))));
      doc.selection.select([[0, y0], [W, y0], [W, y1], [0, y1]], SelectionType.INTERSECT, 0, false);
      var has = true; try { doc.selection.bounds; } catch (eb) { has = false; }
      if (has) { try { caFill(); } catch (e2) { fails++; } }
    }
    okAll = fails === 0;
  }
  if (okAll) return "나눠서 채움";
  // 마지막: 남은 구멍을 주변 색으로 (흐림 확산) — 영상에서 비어 보이지 않게
  try { doc.selection.load(ch); doc.selection.expand(px(4)); var d = new ActionDescriptor(); d.putUnitDouble(cid("Rds "), cid("#Pxl"), Math.max(30, W / 20)); executeAction(sid("gaussianBlur"), d, DialogModes.NO); } catch (e3) {}
  return "일부는 주변 색으로 채움";
}
for (var i = 0; i < jobs.length; i++) {
  var j = jobs[i], note = "", fill = "";
  try {
    var doc = app.open(File(j.src));
    if (doc.mode !== DocumentMode.RGB) doc.changeMode(ChangeMode.RGB);
    if (doc.bitsPerChannel !== BitsPerChannelType.EIGHT) doc.bitsPerChannel = BitsPerChannelType.EIGHT;
    var TG = ${JSON.stringify(target || null)};
    if (TG) { // 처음 정한 해상도로: 화면을 꽉 채우게 맞춘 뒤 가운데 기준으로 자른다
      var w0 = doc.width.as("px"), h0 = doc.height.as("px"), k = Math.max(TG[0] / w0, TG[1] / h0);
      if (Math.abs(k - 1) > 0.001) doc.resizeImage(new UnitValue(Math.round(w0 * k), "px"), new UnitValue(Math.round(h0 * k), "px"), doc.resolution, ResampleMethod.BICUBICAUTOMATIC);
      if (Math.round(doc.width.as("px")) !== TG[0] || Math.round(doc.height.as("px")) !== TG[1]) doc.resizeCanvas(new UnitValue(TG[0], "px"), new UnitValue(TG[1], "px"), AnchorPosition.MIDDLECENTER);
    }
    var base = doc.activeLayer;
    if (base.isBackgroundLayer) base.isBackgroundLayer = false;
    base.name = "원본";
    var plate = base.duplicate(); plate.name = "배경 (빈 자리 채움)";
    var subj = base.duplicate(); subj.name = "피사체 (마스크로 고치기)";
    subj.move(plate, ElementPlacement.PLACEBEFORE); // 위에서부터 피사체 · 배경 · 원본
    doc.activeLayer = subj;
    var got = false, nb3 = (j.layers && j.layers.length) ? placeLayers(doc, j.layers, subj) : [];
    if (nb3.length) {
      // Flow(Nano Banana 3)가 뽑은 물체 컷이 있으면 그걸 피사체 레이어로 쓴다 — 포토샵 자동 누끼보다 정확
      subj.remove(); subj = nb3[0];
      for (var t = 0; t < nb3.length; t++) { doc.activeLayer = nb3[t]; selTrans(t > 0); }
      got = true; note = "Nano Banana 3 레이어 " + nb3.length + "장 사용";
    } else
    try { var d0 = new ActionDescriptor(); d0.putBoolean(sid("sampleAllLayers"), false); executeAction(sid("autoCutout"), d0, DialogModes.NO); got = true; } catch (e) { note = "피사체를 자동으로 찾지 못했어요 — 마스크를 직접 그려 주세요"; }
    var base0 = j.out.replace(/\\.psd$/i, "");
    if (got) {
      // 넉넉하게 + 페더 (나중에 마스크로 고치기 쉽게)
      doc.selection.expand(px(Math.max(6, Math.round(doc.width.as("px") / 300))));
      doc.selection.feather(px(Math.max(3, Math.round(doc.width.as("px") / 600))));
      var ch = doc.channels.add(); ch.name = "피사체 알파"; doc.selection.store(ch); doc.activeChannels = doc.componentChannels;
      if (!nb3.length) { doc.activeLayer = subj; doc.selection.load(ch); maskFromSel(); }
      doc.selection.deselect();
      // 배경: 피사체가 빠진 자리를 채워서, 피사체가 움직여도 뒤가 비지 않게
      // 피사체가 화면 대부분이면 채울 '주변'이 없다 → 억지로 채우면 깨지므로 배경은 원본 그대로 두고 알려 준다
      // 알파 채널은 숨겨져 있으면 히스토그램을 못 읽는다 → 잠깐 보이게 했다가 되돌린다
      var hist = null, tot = 0, on = 0; try { var chv = ch.visible; ch.visible = true; hist = ch.histogram; ch.visible = chv; } catch (eh) { try { ch.visible = false; } catch (eh2) {} } doc.activeChannels = doc.componentChannels;
      if (hist) for (var hb = 0; hb < 256; hb++) { tot += hist[hb]; if (hb >= 128) on += hist[hb]; }
      var cover = tot ? on / tot : 0;
      if (cover > 0.55) { fill = "건너뜀"; note = "피사체가 화면의 " + Math.round(cover * 100) + "%라 배경을 채울 수 없어요 — 이 장면은 통째로 한 레이어로 쓰는 게 좋아요"; }
      else { doc.activeLayer = plate; fill = fillHole(doc, ch); doc.selection.deselect(); }
      // 영상용 따로 내보내기: 피사체(투명 PNG) · 배경(꽉 찬 PNG) · 알파(흑백 매트)
      base.visible = false;
      if (nb3.length) { for (var t2 = 0; t2 < nb3.length; t2++) savePng(doc, nb3[t2], base0 + "_레이어" + (t2 + 1) + ".png"); }
      else savePng(doc, subj, base0 + "_피사체.png");
      savePng(doc, plate, base0 + "_배경.png");
      try {
        var m = doc.duplicate("matte", true); m.flatten(); m.selection.selectAll();
        var bc = new SolidColor(); bc.rgb.red = bc.rgb.green = bc.rgb.blue = 0; m.selection.fill(bc);
        m.selection.load(m.channels.getByName("피사체 알파")); var wc = new SolidColor(); wc.rgb.red = wc.rgb.green = wc.rgb.blue = 255; m.selection.fill(wc); m.selection.deselect();
        var po = new PNGSaveOptions(); m.saveAs(File(base0 + "_알파.png"), po, true, Extension.LOWERCASE); m.close(SaveOptions.DONOTSAVECHANGES);
      } catch (e5) { note += " 알파 PNG 실패: " + e5; }
    }
    base.visible = false; plate.visible = true; subj.visible = true; for (var t3 = 0; t3 < nb3.length; t3++) nb3[t3].visible = true;
    var o = new PhotoshopSaveOptions(); o.layers = true; o.alphaChannels = true;
    doc.saveAs(File(j.out), o, true);
    if (${live ? "true" : "false"}) { try { app.refresh(); } catch (er) {} } else doc.close(SaveOptions.DONOTSAVECHANGES); // 라이브 모드: 만든 PSD를 열어 둔 채로 보여 준다
    log.push({ out: j.out, ok: true, note: note, fill: fill });
  } catch (e) { log.push({ out: j.out, ok: false, note: String(e) + " (line " + e.line + ")" }); try { app.activeDocument.close(SaveOptions.DONOTSAVECHANGES); } catch (e3) {} }
}
var lf = File(${jsStr(done)}); lf.encoding = "UTF-8"; lf.open("w"); lf.write(log.toSource ? log.toSource() : String(log)); lf.close();
log.toSource();
`;
}

// ---------- 애프터 이펙트: PSD → 컴프 + 깊이감 카메라 ----------
function aeJsx(jobs, aep, secs, fps, errf, target, opt) {
  opt = opt || {};
  return `app.beginSuppressDialogs();
try { app.preferences.savePrefAsLong("Main Pref Section", "Pref_SCRIPTING_FILE_NETWORK_SECURITY", 1); } catch (ep0) {}
var KEEP = ${opt.append ? "true" : "false"}, LIVE = ${opt.live ? "true" : "false"};
var errs = [];
var jobs = ${JSON.stringify(jobs.map((j) => ({ psd: j.psd.replace(/\\/g, "/"), name: j.name, plan: j.plan || null })))};
var loopLog = [];
var proj = app.project;
// 열려 있던 작업은 먼저 저장해 두고(제목 없는 작업은 임시 보관 파일로) 새 프로젝트에서 만든다
try { if (proj.file !== null && proj.dirty) proj.save(); else if (proj.file === null && proj.numItems > 0) proj.save(File(${jsStr(aep.replace(/\.aep$/i, "_열려있던작업_보관.aep"))})); } catch (e0) { errs.push("keep: " + e0); }
// 한 장면씩 나눠 만든다: 첫 장면은 새 프로젝트, 다음 장면부터는 같은 프로젝트를 열어 이어서
if (KEEP) { var AF = File(${jsStr(aep)}); if (!(proj.file && proj.file.fsName === AF.fsName)) { if (AF.exists) { app.open(AF); proj = app.project; } } }
else if (proj.numItems > 0 || proj.file !== null) { app.newProject(); proj = app.project; }
var folder = null; for (var fi = 1; fi <= proj.numItems; fi++) if (proj.item(fi) instanceof FolderItem && proj.item(fi).name === "하이퍼 플로우 장면") folder = proj.item(fi);
if (!folder) folder = proj.items.addFolder("하이퍼 플로우 장면");
for (var i = 0; i < jobs.length; i++) {
  try {
    var io = new ImportOptions(File(jobs[i].psd)); io.importAs = ImportAsType.COMP;
    var comp = proj.importFile(io); comp.name = jobs[i].name; comp.parentFolder = folder;
    comp.duration = ${Number(secs) || 10}; comp.frameRate = ${Number(fps) || 30};
    var TG = ${JSON.stringify(target || null)}, SW = comp.width, SH = comp.height, FIT = 1;
    if (TG && (TG[0] !== SW || TG[1] !== SH)) { comp.width = TG[0]; comp.height = TG[1]; FIT = Math.max(TG[0] / SW, TG[1] / SH);
      for (var q = 1; q <= comp.numLayers; q++) { var LQ = comp.layer(q); var tp = LQ.property("ADBE Transform Group"); tp.property("ADBE Position").setValue([TG[0] / 2, TG[1] / 2]); tp.property("ADBE Anchor Point").setValue([SW / 2, SH / 2]); } }
    var W = comp.width, H = comp.height;
    var PL = jobs[i].plan, D = comp.duration;
    var cam = comp.layers.addCamera("카메라", [W / 2, H / 2]);
    var zoom = cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom").value;
    comp.motionBlur = true;
    // 요소 이름으로 계획 찾기 (레이어 이름: "레이어 n · 영어이름")
    function elOf(nm) { if (!PL || !PL.elements) return null; var low = nm.toLowerCase(); for (var e = 0; e < PL.elements.length; e++) { var en = String(PL.elements[e].name || "").toLowerCase(); if (en && low.indexOf(en) >= 0) return PL.elements[e]; } return null; }
    for (var k = 1; k <= comp.numLayers; k++) {
      var L = comp.layer(k); if (L === cam) continue;
      L.inPoint = 0; L.outPoint = D;
      if (L.name.indexOf("원본") === 0) { L.enabled = false; continue; }
      L.threeDLayer = true; L.motionBlur = true;
      var el = elOf(L.name), ln = /^레이어 (\\d+)/.exec(L.name);
      // 깊이: 계획이 있으면 계획대로(0 뒤~1 앞), 없으면 쌓인 순서대로. 배경판은 맨 뒤
      var dep = L.name.indexOf("배경") === 0 ? -0.6 : el ? Number(el.depth) : ln ? 0.06 * Number(ln[1]) : 0;
      var z = -zoom * 0.45 * dep;
      var tf = L.property("ADBE Transform Group");
      var p = tf.property("ADBE Position"); var v = p.value; p.setValue([v[0], v[1], z]);
      var s = (100 * (zoom + z) / zoom) * 1.08 * FIT; tf.property("ADBE Scale").setValue([s, s, s]);
      if (!el || el.motion === "none") continue;
      // 루프가 튀지 않게: 모든 움직임은 D초에 정확히 정수 번 도는 사인으로 (0초 = D초)
      var A = Math.max(0.1, Math.min(1, Number(el.amp) || 0.5)), cyc = 1 + (k % 2);
      var amp = Math.round(W * 0.006 * A * (1 + dep) * 100) / 100;
      var w = "(2*Math.PI*" + cyc + "*time/" + D + ")", ph = (k * 1.7).toFixed(2);
      if (el.motion === "float") p.expression = "value + [0, " + amp + "*Math.sin(" + w + "+" + ph + "), 0]";
      else if (el.motion === "drift") p.expression = "value + [" + (amp * 1.6) + "*Math.sin(" + w + "+" + ph + "), " + (amp * 0.4) + "*Math.sin(2*" + w + "), 0]";
      else if (el.motion === "sway") { tf.property("ADBE Rotate Z").expression = (3 * A).toFixed(2) + "*Math.sin(" + w + "+" + ph + ")"; }
      else if (el.motion === "rotate") { tf.property("ADBE Rotate Z").expression = "value + " + (360 * (A > 0.6 ? 1 : 0)) + "*time/" + D + " + " + (6 * A).toFixed(2) + "*Math.sin(" + w + ")"; }
      else if (el.motion === "scale") { tf.property("ADBE Scale").expression = "value * (1 + " + (0.03 * A).toFixed(3) + "*Math.sin(" + w + "+" + ph + "))"; }
      else if (el.motion === "pulse") { tf.property("ADBE Opacity").expression = "Math.max(0, Math.min(100, value * (0.85 + 0.15*Math.sin(" + w + "+" + ph + "))))"; }
      if (el.glow) { try { var gl = L.property("ADBE Effect Parade").addProperty("ADBE Glo2"); gl.property("ADBE Glo2-0002").setValue(60); gl.property("ADBE Glo2-0003").setValue(25 + 40 * A); gl.property("ADBE Glo2-0004").setValue(0.6 + 0.6 * A); gl.property("ADBE Glo2-0004").expression = "value * (0.9 + 0.1*Math.sin(" + w + "))"; } catch (eg) { errs.push(L.name + " glow: " + eg); } }
    }
    // 카메라: 루프 영상이면 제자리로 돌아오는 움직임 (밀었다 당기기·살짝 궤도)
    var cp = cam.property("ADBE Transform Group").property("ADBE Position");
    var mode = PL && PL.camera ? PL.camera : "push", CW = "(2*Math.PI*time/" + D + ")";
    cp.setValue([W / 2, H / 2, -zoom]);
    if (mode === "orbit") cp.expression = "value + [" + (W * 0.03) + "*Math.sin(" + CW + "), " + (H * 0.01) + "*Math.sin(2*" + CW + "), " + (zoom * 0.04) + "*(1-Math.cos(" + CW + "))]";
    else if (mode === "pan") cp.expression = "value + [" + (W * 0.035) + "*Math.sin(" + CW + "), 0, 0]";
    else if (mode === "still") cp.expression = "value + [0, 0, " + (zoom * 0.01) + "*(1-Math.cos(" + CW + "))]";
    else cp.expression = "value + [0, 0, " + (mode === "pull" ? -1 : 1) + "*" + (zoom * 0.06) + "*(1-Math.cos(" + CW + "))/2]";
    try { var poi = cam.property("ADBE Transform Group").property("ADBE Anchor Point"); poi.expression = "[" + (W / 2) + ", " + (H / 2) + ", 0]"; } catch (ep) {}
    // 루프 이음새 검사 (렌더 없이): 처음 프레임과 마지막 다음 프레임의 값이 같은지 모든 움직이는 속성을 비교
    var bad = [], fr = 1 / comp.frameRate;
    for (var q2 = 1; q2 <= comp.numLayers; q2++) {
      var LL = comp.layer(q2); if (!LL.enabled) continue;
      var tg = LL.property("ADBE Transform Group"); if (!tg) continue;
      var props = ["ADBE Position", "ADBE Scale", "ADBE Rotate Z", "ADBE Opacity"];
      for (var pi = 0; pi < props.length; pi++) {
        var pr = tg.property(props[pi]); if (!pr || !(pr.expressionEnabled || pr.numKeys)) continue;
        var a0 = pr.valueAtTime(0, false), a1 = pr.valueAtTime(D, false), diff = 0;
        if (a0 instanceof Array) { for (var c = 0; c < a0.length; c++) diff = Math.max(diff, Math.abs(a0[c] - a1[c])); } else diff = Math.abs(a0 - a1);
        if (props[pi] === "ADBE Rotate Z") { diff = diff % 360; diff = Math.min(diff, 360 - diff); } // 한 바퀴 돈 것은 같은 모습
        if (diff > 0.5) bad.push(LL.name + " " + props[pi] + " 차이 " + diff.toFixed(2));
      }
    }
    if (LIVE) { try { comp.openInViewer(); comp.time = 0; } catch (ev) {} }
    loopLog.push(jobs[i].name + ": " + (bad.length ? "이음새 확인 필요 — " + bad.join(", ") : "루프 이음새 OK (" + (comp.numLayers - 1) + "개 레이어)"));
  } catch (e) { errs.push(jobs[i].name + ": " + e); }
}
try { proj.save(File(${jsStr(aep)})); } catch (e4) { errs.push("save: " + e4); }
try { var lf = File(${jsStr(aep.replace(/\.aep$/i, "_루프검사.txt"))}); lf.encoding = "UTF-8"; lf.open(KEEP ? "a" : "w"); lf.write(loopLog.join("\\n")); lf.close(); } catch (el2) {}
try { var okf = File(${jsStr(errf.replace(/\.txt$/, "_ok.txt"))}); okf.open("w"); okf.write("ok"); okf.close(); } catch (eo) {}
if (errs.length) { var ef = File(${jsStr(errf)}); ef.encoding = "UTF-8"; ef.open("w"); ef.write(errs.join("\\n")); ef.close(); }
app.endSuppressDialogs(false);
`;
}

// ---------- 프리미어: 시퀀스 XML (FCP 7 XML — 프리미어 '가져오기'로 열림) ----------
// 이미지 크기 (PNG·JPG 머리만 읽음) — 시퀀스 크기와 화면 맞춤에 쓴다
function imgSize(f) {
  try {
    const fd = fs.openSync(f, "r"), b = Buffer.alloc(65536); const n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd);
    if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
    if (b[0] === 0xff && b[1] === 0xd8) { let i = 2; while (i < n - 9) { if (b[i] !== 0xff) { i++; continue; } const mk = b[i + 1]; if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); } }
  } catch {}
  return null;
}
function premiereXml(name, clips, fps, w, h) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const url = (f) => "file://localhost/" + encodeURI(f.replace(/\\/g, "/").replace(/^\//, "")).replace(/#/g, "%23");
  const tb = Math.round(fps);
  let t = 0;
  const items = clips.map((c, i) => {
    const d = Math.max(1, Math.round(c.sec * tb)), dims = c.dims || imgSize(c.file) || [w, h];
    // 시퀀스와 크기가 다르면 화면에 꽉 차게 맞춘다 (잘리지 않게: 긴 쪽 기준)
    const fit = dims[0] === w && dims[1] === h ? "" : `<filter><effect><name>Basic Motion</name><effectid>basic</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype><parameter><parameterid>scale</parameterid><name>Scale</name><valuemin>0</valuemin><valuemax>1000</valuemax><value>${Math.round(Math.min(w / dims[0], h / dims[1]) * 10000) / 100}</value></parameter></effect></filter>`;
    const inF = Math.max(0, Math.round((c.inSec || 0) * tb)), fd = Math.max(d + inF, Math.round((c.fileSec || 0) * tb));
    const x = `<clipitem id="c${i + 1}"><name>${esc(c.name)}</name><duration>${fd}</duration><rate><timebase>${tb}</timebase></rate><start>${t}</start><end>${t + d}</end><in>${inF}</in><out>${inF + d}</out>` +
      `<file id="f${i + 1}"><name>${esc(path.basename(c.file))}</name><pathurl>${esc(url(c.file))}</pathurl><rate><timebase>${tb}</timebase></rate><duration>${fd}</duration><media><video><samplecharacteristics><width>${dims[0]}</width><height>${dims[1]}</height></samplecharacteristics></video></media></file>${fit}</clipitem>`;
    t += d; return x;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><sequence id="seq1"><name>${esc(name)}</name><duration>${t}</duration><rate><timebase>${tb}</timebase></rate>` +
    `<media><video><format><samplecharacteristics><width>${w}</width><height>${h}</height><rate><timebase>${tb}</timebase></rate></samplecharacteristics></format><track>${items}</track></video><audio><track/></audio></media></sequence></xmeml>\n`;
}

module.exports = function ({ handle, workspace, invoke, progress, settings }) {
  const pv = () => { try { return (settings && settings.publicView()) || {}; } catch { return {}; } };
  const syncApps = () => { const v = pv(); APP_OVERRIDE = { ps: v.psPath || "", ae: v.aePath || "", pr: v.prPath || "" }; };
  syncApps();
  const liveMode = () => pv().workWindow !== "back"; // 라이브: 포토샵·AE 작업 과정을 보여 줌 / 사일런트: 뒤에서
  // 자동으로 못 찾은 프로그램 위치를 사용자가 직접 고른다
  handle("edit:setAppPath", ({ kind, file }) => {
    if (!["ps", "ae", "pr"].includes(kind)) throw new Error("알 수 없는 프로그램");
    if (!file || !fs.existsSync(file)) throw new Error("파일을 찾지 못했어요: " + file);
    settings.update({ [kind + "Path"]: file }); syncApps(); return findApp(kind);
  });
  // 포토샵 끄기 (스크립트 확인창 설정을 적용하려면 다시 켜야 한다) — 사용자가 허락했을 때만
  handle("edit:psRestart", async () => {
    const ps = findApp("ps"); if (!ps) throw new Error("이 PC에서 포토샵을 찾지 못했습니다.");
    await runPs("#target photoshop\ntry { executeAction(charIDToTypeID('quit'), undefined, DialogModes.NO); } catch (e) {}", ps).catch(() => {});
    await new Promise((ok) => setTimeout(ok, 8000));
    const p = spawn(ps.path, [], { detached: true, stdio: "ignore" }); p.on("error", () => {}); p.unref();
    await new Promise((ok) => setTimeout(ok, 20000));
    return { ok: true };
  });
  const projDir = (id) => workspace().projDir(id);
  const outDir = (id) => { const d = path.join(projDir(id), EDIT_DIR); fs.mkdirSync(d, { recursive: true }); return d; };
  const fileUrl = (p) => "/file?p=" + encodeURIComponent(p) + "&t=" + Math.floor(fs.statSync(p).mtimeMs);

  // 쓸 수 있는 재료: A컷 이미지 · 영상 (장면 순서대로)
  async function sources(id) {
    const g = await invoke("gen:read", { id });
    const dir = projDir(id), out = [];
    (g.items || []).forEach((it, idx) => {
      const alphaOf = (mid) => (it.results || []).filter((x) => x.alpha && x.editOf === mid && x.file && fs.existsSync(path.join(dir, "04_generate", x.file))).map((x) => ({ file: path.join(dir, "04_generate", x.file), name: x.editObject || "물체" }));
      for (const r of it.results || []) if (r.aFile) { const f = path.join(dir, "01_concept", r.aFile); if (fs.existsSync(f)) out.push({ kind: "image", layers: alphaOf(r.mediaId), scene: it.title, order: idx, file: f, url: fileUrl(f), name: r.aFile, key: "i:" + r.aFile }); }
      for (const v of it.videos || []) { const fn = v.aFile || (v.liked ? v.file : ""); if (!fn) continue; const f = path.join(dir, "03_video", fn); if (fs.existsSync(f)) out.push({ kind: "video", scene: it.title, order: idx, file: f, url: fileUrl(f), name: fn, key: "v:" + fn, a: !!v.aFile }); }
    });
    // 내가 가져온 이미지·영상 (05_edit/가져온 소스) + 연결한 영상 폴더(복사하지 않고 그 자리에서 씀)
    const IMGX = /\.(png|jpe?g|webp|tiff?|psd)$/i, VIDX = /\.(mp4|mov|m4v|webm|mkv|avi|mxf)$/i;
    const addDir = (d, tag, depth) => {
      let names = []; try { names = fs.readdirSync(d).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); } catch { return; }
      for (const n of names) {
        if (n.startsWith(".") || n.startsWith("~$")) continue;
        const f = path.join(d, n); let st; try { st = fs.statSync(f); } catch { continue; }
        if (st.isDirectory()) { if (depth < 2) addDir(f, tag, depth + 1); continue; }
        if (out.length > 400) return;
        const kind = VIDX.test(n) ? "video" : IMGX.test(n) && !/\.psd$/i.test(n) ? "image" : ""; if (!kind) continue;
        out.push({ kind, scene: path.basename(n, path.extname(n)), order: 1000 + out.length, file: f, url: fileUrl(f), name: n, key: tag + ":" + path.relative(d === f ? d : d, f), imported: tag, src: d });
      }
    };
    addDir(path.join(dir, EDIT_DIR, IMPORT_SUB), "f", 0);
    // 요소별로 나눈 레이어(04_generate/_layers/<원본 이름>/01_….png)가 있으면 그걸 PSD 레이어로 쓴다
    for (const x of out) if (x.kind === "image") { const ld = layerDir(dir, x.file); try { const fs2 = fs.readdirSync(ld).filter((n) => /\.png$/i.test(n)).sort(); if (fs2.length) x.layers = fs2.map((n) => ({ file: path.join(ld, n), name: n.replace(/^\d+_/, "").replace(/\.png$/i, "") })); } catch {} }
    try { const pj = JSON.parse(fs.readFileSync(path.join(dir, "project.json"), "utf8")); for (const fd of (pj.editFolders || [])) if (fd && fs.existsSync(fd) && (global.HF_EXTRA_ROOTS = global.HF_EXTRA_ROOTS || new Set()).add(fd)) addDir(fd, "d" + (pj.editFolders.indexOf(fd)), 0); } catch {}
    return out;
  }
  function listOut(id) {
    const d = path.join(projDir(id), EDIT_DIR);
    if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d).filter((f) => /\.(psd|aep|xml|mp4)$/i.test(f)).map((f) => { const p = path.join(d, f), st = fs.statSync(p); return { name: f, path: p, kind: /\.psd$/i.test(f) ? "ps" : /\.aep$/i.test(f) ? "ae" : /\.mp4$/i.test(f) ? "mp4" : "pr", at: st.mtimeMs }; }).sort((a, b) => b.at - a.at);
  }

  // 처음 정한 해상도·길이를 따른다: 프로젝트 화면 규격 → 화면 비율 → 첫 채택 이미지 크기. 길이는 지시(총 길이 ÷ 장면 수)
  const RATIO_SIZE = { "16:9": "1920x1080", "9:16": "1080x1920", "1:1": "1080x1080", "21:9": "2560x1080", "4:3": "1440x1080", "3:4": "1080x1440" };
  async function editDefaults(id, src) {
    let pj = {}; try { pj = JSON.parse(fs.readFileSync(path.join(projDir(id), "project.json"), "utf8")); } catch {}
    const first = (src || []).map((x) => (x.kind === "image" ? imgSize(x.file) : null)).find(Boolean);
    const scr = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(pj.screen || "")) ? String(pj.screen).replace(/\s*[x×]\s*/, "x") : "";
    const size = scr || RATIO_SIZE[pj.ratio] || (first ? first[0] + "x" + first[1] : "1920x1080");
    const scenes = new Set((src || []).map((x) => x.order)).size || 0;
    const sec = Number(pj.seconds) > 0 && scenes ? Math.max(1, Math.round(Number(pj.seconds) / scenes)) : 5;
    return { size, still: sec, video: Math.max(sec, 5), fps: Number(pj.fps) || 30, total: Number(pj.seconds) || 0 };
  }
  handle("edit:status", async ({ id }) => { const src = id ? await sources(id) : []; let fol = []; try { fol = id ? JSON.parse(fs.readFileSync(path.join(projDir(id), "project.json"), "utf8")).editFolders || [] : []; } catch {} return { folders: fol, ps: findApp("ps"), ae: findApp("ae"), pr: findApp("pr"), sources: src, outputs: id ? listOut(id) : [], dir: id ? path.join(projDir(id), EDIT_DIR) : "", defaults: id ? await editDefaults(id, src) : null }; });

  // 내 파일 가져오기 (Ctrl+V · 끌어다 놓기 · 버튼): 05_edit/가져온 소스 로 복사
  // 화면에서 요소별로 나눈 레이어(투명 PNG)를 저장 — 아래에서 위 순서(01이 맨 뒤 배경)
  handle("edit:saveLayers", ({ id, file, layers }) => {
    const dir = projDir(id), src = path.resolve(String(file || ""));
    let pj = {}; try { pj = JSON.parse(fs.readFileSync(path.join(dir, "project.json"), "utf8")); } catch {}
    if (!src.startsWith(dir + path.sep) && !(pj.editFolders || []).some((f) => src.startsWith(path.resolve(f) + path.sep))) throw new Error("이 프로젝트의 이미지가 아니에요.");
    const ld = layerDir(dir, src); fs.mkdirSync(ld, { recursive: true });
    for (const n of fs.readdirSync(ld)) if (/\.png$/i.test(n)) try { fs.unlinkSync(path.join(ld, n)); } catch {}
    const made = [];
    (layers || []).slice(0, 24).forEach((l, i) => {
      const m = /^data:image\/png;base64,(.+)$/.exec(String(l.data || "")); if (!m) return;
      const f = path.join(ld, String(i + 1).padStart(2, "0") + "_" + safe(l.name || "layer" + (i + 1)) + ".png"); fs.writeFileSync(f, Buffer.from(m[1], "base64")); made.push(f);
    });
    return { dir: ld, made };
  });
  handle("edit:import", ({ id, paths }) => {
    const d = path.join(projDir(id), EDIT_DIR, IMPORT_SUB); fs.mkdirSync(d, { recursive: true });
    const up = path.resolve(process.env.HS_UPLOADS || path.join(require("os").tmpdir(), "hs-uploads"));
    const made = [];
    for (const p0 of paths || []) {
      const f = path.resolve(String(p0 || "")); if (!fs.existsSync(f) || !fs.statSync(f).isFile()) continue;
      const ext = path.extname(f), base = path.basename(f, ext).replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60) || "가져온";
      let n = base + ext, k = 1; while (fs.existsSync(path.join(d, n))) n = base + "_" + ++k + ext;
      fs.copyFileSync(f, path.join(d, n)); made.push(n);
    }
    void up;
    return { made, dir: d };
  });
  handle("edit:unimport", ({ id, key }) => {
    const m = /^f:(.+)$/.exec(String(key || "")); if (!m) throw new Error("가져온 파일만 뺄 수 있어요.");
    const d = path.join(projDir(id), EDIT_DIR, IMPORT_SUB), f = path.resolve(d, m[1]);
    if (!f.startsWith(d + path.sep)) throw new Error("잘못된 경로");
    const bk = path.join(d, "_뺀 파일"); fs.mkdirSync(bk, { recursive: true });
    if (fs.existsSync(f)) fs.renameSync(f, path.join(bk, path.basename(f)));
    return true;
  });
  // 영상·이미지가 모여 있는 폴더 연결 (복사하지 않음) — 컷편집·AE·PS에서 그 폴더의 파일을 그대로 씀
  handle("edit:linkFolder", ({ id, folder, remove }) => {
    const pf = path.join(projDir(id), "project.json"); let pj = {}; try { pj = JSON.parse(fs.readFileSync(pf, "utf8")); } catch {}
    const list = (pj.editFolders || []).filter(Boolean);
    const f = String(folder || "").trim().replace(/^"(.*)"$/, "$1");
    if (remove) pj.editFolders = list.filter((x) => x !== f);
    else { if (!f || !fs.existsSync(f) || !fs.statSync(f).isDirectory()) throw new Error("폴더를 찾지 못했어요: " + f); if (!list.includes(f)) list.push(f); pj.editFolders = list; }
    fs.writeFileSync(pf, JSON.stringify(pj, null, 2), "utf8");
    return pj.editFolders;
  });
  handle("edit:psAllow", () => {
    const files = psConfigFiles(); if (!files.length) throw new Error("포토샵 설정 폴더를 찾지 못했어요. 포토샵을 한 번 켰다 끈 뒤 다시 해 주세요.");
    for (const f of files) { let t = ""; try { t = fs.readFileSync(f, "utf8"); } catch {} if (/WarnRunningScripts\s+0/.test(t)) continue; t = t.replace(/WarnRunningScripts\s+\d+\s*/g, ""); fs.writeFileSync(f, t + (t && !/\n$/.test(t) ? "\n" : "") + "WarnRunningScripts 0\n"); }
    return { files, restart: true };
  });
  handle("edit:psd", async ({ id, keys, size }) => {
    const ps = findApp("ps"); if (!ps) throw new Error("이 PC에서 포토샵을 찾지 못했습니다.");
    if (isWin && !psWarnOff()) throw new Error("[PS_WARN] 포토샵이 스크립트마다 확인창을 띄워서 자동 작업이 멈춰요. 확인창 끄기를 허락해 주세요.");
    // 채택만 해 두고 원본을 아직 안 받은 컷이 있으면 먼저 받는다 (한 장씩)
    try { const g0 = await invoke("gen:read", { id }); if ((g0.items || []).some((it) => it.results.some((r) => r.aPick && !r.aFile))) { progress("포토샵 전에 채택 컷 원본을 받는 중…"); await invoke("gen:finalizeA", { id }); } } catch {}
    const src = (await sources(id)).filter((x) => x.kind === "image" && (!keys || keys.includes(x.key)));
    if (!src.length) throw new Error("레이어로 나눌 A컷 이미지를 골라 주세요.");
    const od = outDir(id), jobs = src.map((x) => ({ src: x.file, layers: x.layers || [], out: path.join(od, unique(od, safe(x.scene) + "_레이어", ".psd")) }));
    const sz = /^(\d+)x(\d+)$/.exec(String(size || (await editDefaults(id, await sources(id))).size).replace(/\s*[x×]\s*/, "x"));
    // 한 번에 전부 넣지 않고 장면 하나씩: 한 장이 실패해도 나머지는 계속, 실패한 장은 한 번 더 시도
    let notes = "";
    for (let k = 0; k < jobs.length; k++) {
      const j = jobs[k];
      for (let tryN = 1; tryN <= 2 && !fs.existsSync(j.out); tryN++) {
        const done = path.join(tmpDir(), "ps_done_" + Date.now() + "_" + k + ".txt");
        progress("포토샵 " + (k + 1) + "/" + jobs.length + ": " + path.basename(j.out, ".psd") + (tryN > 1 ? " (다시 시도)" : "") + (liveMode() ? " — 포토샵 창에서 과정을 볼 수 있어요" : ""));
        await runPs(psJsx([j], done, sz ? [+sz[1], +sz[2]] : null, liveMode()), ps);
        await waitFile(done, 6 * 60000).catch(() => {});
        try { notes += fs.readFileSync(done, "utf8"); } catch {}
      }
    }
    const made = jobs.filter((j) => fs.existsSync(j.out));
    // 실패 이유를 그대로 알린다 (확인창 탓으로 돌리지 않기)
    if (!made.length) { const why = (notes.match(/note:"([^"]+)"/) || [])[1]; throw new Error((why ? "포토샵 스크립트가 실패했어요: " + why : notes ? "포토샵이 PSD를 저장하지 못했어요." : "포토샵이 작업을 끝내지 못했어요 (응답 없음).") + " [PS_STUCK]"); }
    try { process.emit("hs-notify", { title: "하이퍼 플로우 · 포토샵 레이어", body: "PSD " + made.length + "개를 만들었어요. 05_edit 폴더", tag: "edit-ps", kind: "edit", project: id, tab: "edit" }); } catch {}
    return { made: made.map((j) => j.out), notes: (notes.match(/note:"([^"]+)"/g) || []).map((x) => x.slice(6, -1)).filter(Boolean).join(" / "), outputs: listOut(id) };
  });

  handle("edit:ae", async ({ id, psds, secs, fps, size }) => {
    const ae = findApp("ae"); if (!ae) throw new Error("이 PC에서 애프터 이펙트를 찾지 못했습니다.");
    const list = (psds && psds.length ? psds : listOut(id).filter((x) => x.kind === "ps").map((x) => x.path)).filter((f) => fs.existsSync(f));
    if (!list.length) throw new Error("먼저 포토샵 레이어 PSD를 만들어 주세요.");
    const od = outDir(id), aep = path.join(od, unique(od, "하이퍼플로우_장면", ".aep"));
    // 레이어 계획(AI가 장면마다 정한 요소별 깊이·움직임)을 PSD 이름(장면 제목)으로 찾아 붙인다
    let lp = {}; try { lp = JSON.parse(fs.readFileSync(path.join(projDir(id), "04_generate", "layer_plan.json"), "utf8")); } catch {}
    const planFor = (nm) => { const v = Object.values(lp).find((x) => x && x.scene && nm.indexOf(safe(x.scene)) === 0); return v ? { camera: v.camera, elements: v.elements || [] } : null; };
    const jobs = list.map((f) => ({ psd: f, name: path.basename(f, ".psd"), plan: planFor(path.basename(f, ".psd")) }));
    progress("애프터 이펙트에서 컴프를 만드는 중입니다… (렌더는 하지 않아요)");
    const errf = path.join(tmpDir(), "ae_err_" + Date.now() + ".txt");
    const dflt = await editDefaults(id, await sources(id));
    const sz = /^(\d+)x(\d+)$/.exec(String(size || dflt.size).replace(/\s*[x×]\s*/, "x"));
    // 장면 하나씩 컴프를 만든다 (첫 장면이 프로젝트를 만들고, 다음부터 같은 프로젝트에 이어서) — 실패한 장면만 한 번 더
    const fails = [];
    for (let k = 0; k < jobs.length; k++) {
      let ok = false, why = "";
      for (let tryN = 1; tryN <= 2 && !ok; tryN++) {
        const ef = path.join(tmpDir(), "ae_err_" + Date.now() + "_" + k + ".txt"), okf = ef.replace(/\.txt$/, "_ok.txt");
        progress("애프터 이펙트 " + (k + 1) + "/" + jobs.length + ": " + jobs[k].name + (tryN > 1 ? " (다시 시도)" : "") + (liveMode() ? " — AE 창에서 컴프가 열려요" : ""));
        runAe(ae, aeJsx([jobs[k]], aep, secs || dflt.still, fps || dflt.fps, ef, sz ? [+sz[1], +sz[2]] : null, { append: k > 0 && fs.existsSync(aep), live: liveMode() }));
        try { await waitFile(okf, (k === 0 && tryN === 1 ? 6 : 4) * 60000); } catch (e) { why = e.message; }
        let t = ""; try { t = fs.readFileSync(ef, "utf8"); } catch {}
        ok = fs.existsSync(okf) && fs.existsSync(aep); if (t) why = t.slice(0, 200);
      }
      if (!ok) fails.push(jobs[k].name + ": " + (why || "끝나지 않음"));
    }
    if (!fs.existsSync(aep)) throw new Error("애프터 이펙트가 프로젝트를 저장하지 못했어요. " + (fails[0] || "") + " [AE_STUCK]");
    if (fails.length === jobs.length) throw new Error("애프터 이펙트에서 장면을 하나도 만들지 못했어요: " + fails[0] + " [AE_STUCK]");
    try { process.emit("hs-notify", { title: "하이퍼 플로우 · 애프터 이펙트", body: "컴프 " + jobs.length + "개를 담은 프로젝트를 만들었어요. 렌더는 확인 후에 걸어 주세요.", tag: "edit-ae", kind: "edit", project: id, tab: "edit" }); } catch {}
    let loop = ""; try { loop = fs.readFileSync(aep.replace(/\.aep$/i, "_루프검사.txt"), "utf8"); } catch {}
    return { aep, outputs: listOut(id), fails, loop };
  });

  handle("edit:premiere", async ({ id, keys, stillSec, videoSec, fps, size }) => {
    let src = await sources(id);
    if (keys && keys.length) src = keys.map((k) => src.find((x) => x.key === k)).filter(Boolean);
    else { // 장면마다 A컷 영상이 있으면 영상, 없으면 A컷 이미지
      const by = new Map(); for (const x of src) { const cur = by.get(x.order); if (!cur || (x.kind === "video" && (cur.kind !== "video" || x.a))) by.set(x.order, x); }
      src = [...by.values()].sort((a, b) => a.order - b.order);
    }
    if (!src.length) throw new Error("이어 붙일 A컷이나 영상이 없습니다.");
    let pj = {}; try { pj = JSON.parse(fs.readFileSync(path.join(projDir(id), "project.json"), "utf8")); } catch {}
    // 시퀀스 크기: 직접 정한 값 → 프로젝트 화면 규격 → 첫 A컷 이미지 크기 → 1920x1080 (세로 이미지가 잘리지 않게)
    const first = src.map((x) => (x.kind === "image" ? imgSize(x.file) : null)).find(Boolean);
    const m = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(size || pj.screen || (first ? first[0] + "x" + first[1] : "1920x1080"))) || [0, 1920, 1080];
    const clips = src.map((x) => ({ name: x.scene, file: x.file, sec: x.kind === "video" ? Number(videoSec) || 8 : Number(stillSec) || 5 }));
    const od = outDir(id), name = unique(od, safe(pj.name || "시퀀스") + "_프리미어", ".xml");
    fs.writeFileSync(path.join(od, name), premiereXml((pj.name || "하이퍼 플로우") + " 시퀀스", clips, Number(fps) || 30, +m[1], +m[2]), "utf8");
    return { xml: path.join(od, name), clips: clips.length, total: clips.reduce((n, c) => n + c.sec, 0), outputs: listOut(id) };
  });


  // ---------- 컷편집 자동: 장면 순서대로 영상을 잘라 이어 붙인 mp4 + 같은 구성의 프리미어 시퀀스 ----------
  // ffmpeg는 설치 파일에 넣지 않고(용량 80MB), 처음 컷편집할 때 한 번 받아 둔다
  const ffLocal = () => path.join(process.env.APPDATA || (isMac ? path.join(os.homedir(), "Library", "Application Support") : path.join(os.homedir(), ".config")), "HyperStudio", "bin", isWin ? "ffmpeg.exe" : "ffmpeg");
  function ffmpegPath() {
    const roots = [process.env.HS_RESOURCES, process.resourcesPath && path.join(process.resourcesPath, "resources"), path.join(__dirname, "..", "resources")].filter(Boolean);
    const name = isWin ? path.join("bin", "win", "ffmpeg.exe") : isMac ? path.join("bin", "mac", "ffmpeg") : path.join("bin", "linux", "ffmpeg");
    for (const r of roots) { const f = path.join(r, name); if (fs.existsSync(f)) return f; }
    if (fs.existsSync(ffLocal())) return ffLocal();
    try { const r = spawnSync(isWin ? "where" : "which", ["ffmpeg"], { encoding: "utf8" }); const f = String(r.stdout || "").split(/\r?\n/)[0].trim(); if (f && fs.existsSync(f)) return f; } catch {}
    return "";
  }
  let ffGetting = null;
  async function ensureFfmpeg() {
    const have = ffmpegPath(); if (have) return have;
    if (ffGetting) return ffGetting;
    ffGetting = (async () => {
      const plat = isWin ? "win32-x64" : isMac ? "darwin-" + (process.arch === "arm64" ? "arm64" : "x64") : "linux-x64";
      progress("컷편집 도구(ffmpeg)를 처음 한 번 내려받는 중입니다… (약 30MB)");
      const r = await fetch("https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-" + plat + ".gz").catch(() => null);
      if (!r || !r.ok) throw new Error("컷편집 도구(ffmpeg)를 내려받지 못했어요. 인터넷 연결을 확인해 주세요.");
      const bin = require("zlib").gunzipSync(Buffer.from(await r.arrayBuffer()));
      const f = ffLocal(); fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f + ".part", bin); fs.renameSync(f + ".part", f);
      if (!isWin) fs.chmodSync(f, 0o755);
      if (isMac) { try { spawnSync("xattr", ["-d", "com.apple.quarantine", f]); } catch {} }
      return f;
    })().finally(() => { ffGetting = null; });
    return ffGetting;
  }
  const run = (bin, args) => new Promise((res, rej) => {
    const p = spawn(bin, args, { windowsHide: true }); let err = "";
    p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("error", rej); p.on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg 오류: " + err.split(/\r?\n/).filter(Boolean).slice(-2).join(" ")))));
  });
  const SIZE = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080], "4:3": [1440, 1080], "3:4": [1080, 1440] };
  function outSize(ratio) {
    const m = String(ratio || "16:9").split(/[:x×]/).map(Number), r = m[0] > 0 && m[1] > 0 ? m[0] / m[1] : 16 / 9;
    let best = "16:9", d = 9;
    for (const k of Object.keys(SIZE)) { const x = Math.abs(Math.log(r / (SIZE[k][0] / SIZE[k][1]))); if (x < d) { d = x; best = k; } }
    return SIZE[best];
  }
  // ---------- 폴더 컷편집: 가져온 영상·연결한 폴더의 영상을 AI가 직접 보고(장면마다 3장) 쓸 구간·순서를 정해 프리미어 시퀀스 + 미리보기 mp4 ----------
  const probeSec = async (ff, f) => new Promise((ok) => { let err = ""; const p = spawn(ff, ["-hide_banner", "-i", f], { windowsHide: true }); p.stderr.on("data", (b) => (err += b)); p.on("close", () => { const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err); ok(m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0); }); p.on("error", () => ok(0)); });
  async function folderCut(id, { keys, brief, seconds } = {}) {
    const all = (await sources(id)).filter((x) => x.kind === "video" && x.imported && (!keys || !keys.length || keys.includes(x.key)));
    if (!all.length) throw new Error("컷편집할 영상이 없어요. 포스트 프로덕션에서 영상을 넣거나 영상 폴더를 연결해 주세요.");
    const vids = all.slice(0, 24), ff = await ensureFfmpeg().catch(() => "");
    if (!ff) throw new Error("영상 도구(ffmpeg)를 찾지 못해 영상을 볼 수 없어요.");
    let pj = {}; try { pj = JSON.parse(fs.readFileSync(path.join(projDir(id), "project.json"), "utf8")); } catch {}
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hffold-")), frames = [];
    try {
      for (let k = 0; k < vids.length; k++) {
        const v = vids[k]; progress("영상 살펴보는 중… (" + (k + 1) + "/" + vids.length + ") " + v.name);
        v.sec = await probeSec(ff, v.file);
        for (const [j, at] of [0.15, 0.5, 0.85].entries()) { const o = path.join(tmp, "v" + k + "_" + j + ".jpg"); await run(ff, ["-y", "-ss", String(Math.max(0, (v.sec || 3) * at)), "-i", v.file, "-frames:v", "1", "-vf", "scale=480:-2", o]).catch(() => {}); if (fs.existsSync(o)) frames.push(o); }
      }
      const total = Number(seconds) > 0 ? Number(seconds) : Number(pj.seconds) > 0 ? Number(pj.seconds) : 0;
      const R = "너는 영상 편집자다. 받은 영상 클립(각 클립마다 앞·가운데·끝 3장 그림, 순서대로 v번호_0/1/2)을 직접 보고 사용자 의도에 맞게 컷편집 순서와 쓸 구간을 정한다. 흔들리거나 초점이 나간 구간·같은 내용 반복은 뺀다. 장면 흐름(도입-전개-절정-마무리)이 보이게. JSON만: {\"title\":\"\",\"cuts\":[{\"v\":클립번호,\"in\":시작초,\"out\":끝초,\"why\":\"한 줄\"}],\"note\":\"한 줄 요약\"}";
      const prompt = "## 사용자 의도\n" + (brief || pj.intent || "자연스러운 흐름으로 컷편집") + (total ? "\n## 목표 길이\n약 " + total + "초" : "") + "\n## 클립\n" + vids.map((v, k) => "v" + k + ": " + v.name + " · 길이 " + (v.sec ? v.sec.toFixed(1) + "초" : "모름")).join("\n");
      const r = await invoke("planner:ask", { id, rules: R, images: frames.slice(0, 60), prompt });
      const j = require("./jsonfix").parseLoose(r.text);
      const cuts = (j.cuts || []).map((c) => { const v = vids[Number(c.v)]; if (!v) return null; const a = Math.max(0, Number(c.in) || 0), b = Math.min(v.sec || 9999, Number(c.out) || (v.sec || a + 4)); return b - a >= 0.5 ? { name: v.scene, file: v.file, inSec: a, sec: b - a, fileSec: v.sec, why: c.why || "" } : null; }).filter(Boolean);
      if (!cuts.length) throw new Error("AI가 컷 순서를 정하지 못했어요. 의도를 조금 더 구체적으로 적어 다시 해 주세요.");
      const scr = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(pj.screen || "")), [W, H] = scr ? [+scr[1] + (+scr[1] % 2), +scr[2] + (+scr[2] % 2)] : outSize(pj.ratio);
      const od = outDir(id), base = safe(j.title || pj.name || "폴더") + "_컷편집_" + new Date().toISOString().slice(2, 10).replace(/-/g, "");
      const parts = [];
      for (let k = 0; k < cuts.length; k++) { const c = cuts[k], o = path.join(tmp, "p" + k + ".mp4"); progress("컷 잘라 붙이는 중… (" + (k + 1) + "/" + cuts.length + ")"); await run(ff, ["-y", "-ss", String(c.inSec), "-i", c.file, "-t", String(c.sec), "-an", "-vf", "scale=" + W + ":" + H + ":force_original_aspect_ratio=decrease,pad=" + W + ":" + H + ":(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", o]); parts.push(o); }
      const list = path.join(tmp, "list.txt"); fs.writeFileSync(list, parts.map((f) => "file '" + f.replace(/\\/g, "/").replace(/'/g, "'\\''") + "'").join("\n"), "utf8");
      const mp4 = path.join(od, unique(od, base, ".mp4")); await run(ff, ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", mp4]);
      const xml = path.join(od, unique(od, base + "_프리미어", ".xml"));
      fs.writeFileSync(xml, premiereXml((j.title || pj.name || "컷편집"), cuts, 30, W, H), "utf8");
      const md = path.join(od, unique(od, base + "_컷리스트", ".md"));
      fs.writeFileSync(md, "# " + (j.title || "컷편집") + "\n\n" + (j.note || "") + "\n\n" + cuts.map((c, k) => (k + 1) + ". " + c.name + " — " + c.inSec.toFixed(1) + "~" + (c.inSec + c.sec).toFixed(1) + "초 · " + c.why).join("\n"), "utf8");
      try { process.emit("hs-notify", { title: "하이퍼 플로우 · 폴더 컷편집", body: "컷 " + cuts.length + "개 · 약 " + Math.round(cuts.reduce((n, c) => n + c.sec, 0)) + "초로 정리했어요. 05_edit 폴더", kind: "edit", project: id, tab: "edit" }); } catch {}
      return { mp4, xml, md, clips: cuts.length, total: Math.round(cuts.reduce((n, c) => n + c.sec, 0)), note: j.note || "", outputs: listOut(id) };
    } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }
  }
  handle("edit:folderCut", (a) => folderCut(a.id, a || {}));
  handle("edit:auto", async ({ id, seconds }) => {
    const g = await invoke("gen:read", { id });
    const dir = projDir(id), vdir = path.join(dir, "03_video");
    const clips = [];
    for (const it of g.items || []) {
      const vs = (it.videos || []).filter((v) => v.file && fs.existsSync(path.join(vdir, v.aFile || v.file)));
      const v = vs.find((x) => x.aFile) || vs.find((x) => x.liked) || vs[vs.length - 1];
      if (v) clips.push({ name: it.title, file: path.join(vdir, v.aFile || v.file) });
    }
    // 생성한 장면 영상이 없으면: 가져온 영상·연결한 폴더의 영상으로 AI 컷편집 (플로우 데스크 명령 '컷편집해줘'도 여기로)
    if (!clips.length) return folderCut(id, { seconds });
    let pj = {}; try { pj = JSON.parse(fs.readFileSync(path.join(dir, "project.json"), "utf8")); } catch {}
    const scr = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(pj.screen || ""));
    const [W, H] = scr ? [+scr[1] + (+scr[1] % 2), +scr[2] + (+scr[2] % 2)] : outSize(pj.ratio), sec = Number(seconds) > 0 ? Number(seconds) : (Number(pj.seconds) > 0 && clips.length ? Math.max(1, Math.round(Number(pj.seconds) / clips.length)) : 0);
    const od = outDir(id), stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const base = safe(pj.name || "컷편집") + "_컷편집_" + stamp;
    let mp4 = "", note = "";
    const ff = await ensureFfmpeg().catch(() => "");
    if (ff) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hfcut-"));
      try {
        const parts = [];
        for (let k = 0; k < clips.length; k++) {
          progress("컷편집 중… (" + (k + 1) + "/" + clips.length + ") " + clips[k].name);
          const out = path.join(tmp, "p" + k + ".mp4");
          await run(ff, ["-y", "-i", clips[k].file].concat(sec ? ["-t", String(sec)] : []).concat(["-an", "-vf", "scale=" + W + ":" + H + ":force_original_aspect_ratio=decrease,pad=" + W + ":" + H + ":(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", out]));
          parts.push(out);
        }
        const list = path.join(tmp, "list.txt");
        fs.writeFileSync(list, parts.map((f) => "file '" + f.replace(/\\/g, "/").replace(/'/g, "'\\''") + "'").join("\n"), "utf8");
        mp4 = path.join(od, unique(od, base, ".mp4"));
        await run(ff, ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", mp4]);
      } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }
    } else note = "이 PC에서 영상 합치기 도구(ffmpeg)를 찾지 못해 mp4는 만들지 않았어요. 프리미어 시퀀스로 열어 내보내 주세요.";
    const xml = path.join(od, unique(od, base + "_프리미어", ".xml"));
    fs.writeFileSync(xml, premiereXml((pj.name || "하이퍼 플로우") + " 컷편집", clips.map((c) => ({ name: c.name, file: c.file, sec: sec || 8 })), 30, W, H), "utf8");
    if (!note && pj.screen && /\d+\s*[x×]\s*\d+/.test(pj.screen) && !SIZE[pj.ratio]) note = "LED 규격(" + pj.screen + ")에는 납품 단계에서 맞춰요.";
    try { process.emit("hs-notify", { title: "하이퍼 플로우 · 컷편집", body: "장면 " + clips.length + "개를 이어 붙였어요. 05_edit 폴더", tag: "edit-cut", kind: "edit", project: id, tab: "edit" }); } catch {}
    if (global.HF_TO_WORK) { if (mp4) note += global.HF_TO_WORK(id, mp4, "편집"); global.HF_TO_WORK(id, xml, "편집"); }
    return { mp4, xml, clips: clips.length, total: clips.length * (sec || 8), note };
  });


  // ---------- AI 검수 후 렌더 ----------
  // 검수: 영상(mp4)이나 AE 컴프에서 몇 장을 뽑아 기획 담당 AI(Claude·ChatGPT·Gemini 중 기획 담당)가 직접 본다
  async function reviewFrames(id, frames, what) {
    if (!frames.length) return { ok: true, issues: [], note: "검수할 장면이 없어요" };
    const rules = "너는 영상팀 검수 담당이다. 납품 전 프레임들을 하나씩 직접 열어 본다. 문제: 검은/빈 화면, 깨진 이미지, 일그러짐·뭉개짐, 글자·워터마크, 잘림·비율 이상, 장면 사이 급한 색 차이. JSON만: {\"ok\":true|false,\"issues\":[\"한국어 한 줄\"],\"summary\":\"한국어 한 문장\"}";
    const r = await invoke("planner:ask", { id, images: frames, rules, prompt: what + " 검수. 프레임 파일:\n" + frames.map((f, i) => (i + 1) + ". " + f).join("\n") });
    const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
    try { const j = JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); return { ok: j.ok !== false, issues: (j.issues || []).slice(0, 6), note: String(j.summary || "") }; }
    catch { return { ok: false, issues: ["검수 결과를 읽지 못했어요"], note: "" }; }
  }
  async function mp4Frames(file, n) {
    const ff = await ensureFfmpeg().catch(() => ""); if (!ff) return [];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hfrev-"));
    await run(ff, ["-y", "-i", file, "-vf", "fps=1/3,scale=640:-2", "-frames:v", String(n || 8), path.join(dir, "f%02d.jpg")]).catch(() => {});
    return fs.readdirSync(dir).filter((f) => /\.jpg$/.test(f)).map((f) => path.join(dir, f));
  }
  // 장면 영상 한 개 검수: 시작 이미지(채택 컷)와 디렉션에 맞는지 + AI 티 → 안 맞으면 고친 프롬프트까지 돌려준다
  handle("edit:reviewClip", async ({ id, file, start, scene, rules, prompt }) => {
    if (!file || !fs.existsSync(file)) throw new Error("검수할 영상이 없어요.");
    const ff = await ensureFfmpeg().catch(() => ""); if (!ff) return { ok: true, skipped: true, issues: [], note: "ffmpeg가 없어 검수를 건너뛰었어요" };
    // 프레임은 프로젝트 폴더 안에 둔다 (기획 AI가 프로젝트 폴더의 파일만 열 수 있음)
    const rel = path.join("04_generate", "_review", path.basename(file).replace(/\.[^.]+$/, ""));
    const dir = path.join(projDir(id), rel); fs.mkdirSync(dir, { recursive: true });
    await run(ff, ["-y", "-i", file, "-vf", "select=eq(n\\,0)+not(mod(n\\,36)),scale=640:-2", "-vsync", "vfr", "-frames:v", "6", path.join(dir, "f%02d.jpg")]).catch(() => {});
    let frames = fs.readdirSync(dir).filter((f) => /\.jpg$/.test(f)).sort();
    if (!frames.length) { await run(ff, ["-y", "-i", file, "-vf", "fps=1,scale=640:-2", "-frames:v", "6", path.join(dir, "f%02d.jpg")]).catch(() => {}); frames = fs.readdirSync(dir).filter((f) => /\.jpg$/.test(f)).sort(); }
    if (!frames.length) return { ok: true, skipped: true, issues: [], note: "프레임을 뽑지 못해 검수를 건너뛰었어요" };
    let st = "";
    if (start && fs.existsSync(start)) { st = path.join(rel, "start" + path.extname(start)); try { fs.copyFileSync(start, path.join(projDir(id), st)); } catch { st = ""; } }
    const R = "너는 공연 영상팀 검수 담당이다. AI로 만든 장면 영상의 프레임(시간 순서)을 하나씩 직접 열어 보고, 바로 쓸 수 있는지 판정한다.\n" +
      "탈락 기준: (1) 첫 프레임이 시작 이미지(채택 컷)와 다른 그림 (2) 프로젝트 디렉션에서 금지한 것이 보이거나 반드시 할 것을 어김 (3) 물체가 갑자기 생기거나 사라지거나 합쳐짐, 일그러짐·녹아내림·뭉개짐 (4) 글자·워터마크·로고·사람 얼굴이 새로 생김(디렉션에서 허용하지 않았으면) (5) 장면 설명과 전혀 다른 움직임.\n" +
      "작은 흠은 통과시킨다. 탈락이면 fix에 같은 시작 이미지로 다시 만들 때 쓸 영어 움직임 프롬프트를 짧게(카메라·움직임 위주, 25단어 이내) 새로 쓴다 — 문제를 피하도록.\n" +
      "JSON만: {\"ok\":true|false,\"issues\":[\"한국어 한 줄\"],\"fix\":\"영어 프롬프트 또는 빈 문자열\",\"summary\":\"한국어 한 문장\"}";
    const r = await invoke("planner:ask", { id, images: (st ? [path.join(projDir(id), st)] : []).concat(frames.map((f) => path.join(dir, f))), rules: R,
      prompt: "## 프로젝트 디렉션\n" + (rules || "(따로 없음)") + "\n\n## 장면: " + (scene || "") + "\n보낸 움직임 프롬프트: " + (prompt || "") + "\n\n" + (st ? "시작 이미지(채택 컷): " + st.replace(/\\/g, "/") + "\n" : "") + "영상 프레임(시간 순, 프로젝트 폴더 기준):\n" + frames.map((f, i) => (i + 1) + ". " + path.join(rel, f).replace(/\\/g, "/")).join("\n") });
    const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
    try { const j = JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); return { ok: j.ok !== false, issues: (j.issues || []).slice(0, 5).map(String), fix: String(j.fix || "").trim().slice(0, 400), note: String(j.summary || "") }; }
    catch { return { ok: true, skipped: true, issues: [], note: "검수 결과를 읽지 못해 통과로 뒀어요" }; }
  });
  handle("edit:reviewVideo", async ({ id, file }) => {
    const f = file || (listOut(id).find((x) => /\.mp4$/i.test(x.name)) || {}).path;
    if (!f || !fs.existsSync(f)) throw new Error("검수할 영상이 없어요.");
    const r = await reviewFrames(id, await mp4Frames(f, 8), "컷편집 영상(" + path.basename(f) + ")");
    return Object.assign({ file: f }, r);
  });
  // 애프터 이펙트: 컴프마다 처음·가운데·끝 프레임을 PNG로 뽑아 AI 검수 → 문제없으면 렌더 대기열에 넣고 렌더
  // (사용자가 '검수하고 렌더'를 지시했을 때만 부른다)
  handle("edit:aeReviewRender", async ({ id, aep, render: doRender }) => {
    const ae = findApp("ae"); if (!ae) throw new Error("이 PC에서 애프터 이펙트를 찾지 못했습니다.");
    const file = aep || (listOut(id).find((x) => x.kind === "ae") || {}).path;
    if (!file || !fs.existsSync(file)) throw new Error("먼저 애프터 이펙트 프로젝트를 만들어 주세요.");
    const od = outDir(id), shots = fs.mkdtempSync(path.join(os.tmpdir(), "hfae-")), done1 = path.join(tmpDir(), "ae_shot_" + Date.now() + ".txt");
    progress("애프터 이펙트에서 검수용 프레임을 뽑는 중…");
    runAe(ae, `app.beginSuppressDialogs();
app.open(File(${jsStr(file)}));
var out = Folder(${jsStr(shots)}), n = 0;
for (var i = 1; i <= app.project.numItems; i++) { var c = app.project.item(i); if (!(c instanceof CompItem) || c.parentFolder.name !== "하이퍼 플로우 장면") continue;
  var ts = [0, c.duration / 2, Math.max(0, c.duration - 1 / c.frameRate)];
  for (var k = 0; k < ts.length; k++) { try { c.saveFrameToPng(ts[k], File(out.fsName + "/" + (++n < 10 ? "0" : "") + n + "_" + c.name.replace(/[^\\w가-힣]/g, "_") + ".png")); } catch (e) {} } }
var d = File(${jsStr(done1)}); d.open("w"); d.write(String(n)); d.close();
app.endSuppressDialogs(false);`);
    await waitFile(done1, 10 * 60000);
    await new Promise((r) => setTimeout(r, 3000)); // saveFrameToPng는 뒤에서 끝난다
    const frames = fs.readdirSync(shots).filter((f) => /\.png$/i.test(f)).map((f) => path.join(shots, f));
    const rv = await reviewFrames(id, frames, "애프터 이펙트 컴프(" + path.basename(file) + ")");
    if (!rv.ok || !doRender) return Object.assign({ rendered: false, aep: file }, rv);
    const done2 = path.join(tmpDir(), "ae_render_" + Date.now() + ".txt");
    progress("AI 검수 통과 — 애프터 이펙트 렌더 중…");
    runAe(ae, `app.beginSuppressDialogs();
if (!app.project.file || app.project.file.fsName !== File(${jsStr(file)}).fsName) app.open(File(${jsStr(file)}));
var rq = app.project.renderQueue, made = [];
for (var i = 1; i <= app.project.numItems; i++) { var c = app.project.item(i); if (!(c instanceof CompItem) || c.parentFolder.name !== "하이퍼 플로우 장면") continue;
  var it = rq.items.add(c), om = it.outputModule(1), tpl = om.templates, pick = "";
  var pref = [/H\\.264.*40/i, /H\\.264.*15/i, /H\\.264/i];
  for (var q = 0; q < pref.length && !pick; q++) for (var k = 0; k < tpl.length; k++) if (pref[q].test(tpl[k])) { pick = tpl[k]; break; }
  if (pick) om.applyTemplate(pick);
  var base = ${jsStr(od)} + "/" + c.name.replace(/[^\\w가-힣]/g, "_"); om.file = File(base + (pick ? ".mp4" : "")); made.push(om.file.fsName); }
rq.render();
var d = File(${jsStr(done2)}); d.open("w"); d.write(made.join("\\n")); d.close();
app.endSuppressDialogs(false);`);
    await waitFile(done2, 120 * 60000);
    let made = []; try { made = fs.readFileSync(done2, "utf8").split(/\r?\n/).filter(Boolean); } catch {}
    try { process.emit("hs-notify", { title: "하이퍼 플로우 · 애프터 이펙트", body: "AI 검수 통과 후 렌더를 마쳤어요. 05_edit 폴더", tag: "edit-ae-render", kind: "edit", project: id, tab: "edit" }); } catch {}
    return Object.assign({ rendered: true, aep: file, outputs: made }, rv);
  });

  // 결과 파일을 그 프로그램으로 열기 (프리미어는 XML을 '가져오기')
  // 이미지 단순 확대 (8K 납품용): 가로 w 픽셀로 lanczos 확대 — 디테일이 새로 생기지는 않는다
  handle("edit:upscaleImage", async ({ src, dst, w }) => {
    const ff = await ensureFfmpeg();
    const r = spawnSync(ff, ["-y", "-loglevel", "error", "-i", src, "-vf", "scale=" + (Number(w) || 7680) + ":-2:flags=lanczos", dst], { encoding: "utf8" });
    if (r.status !== 0 || !fs.existsSync(dst)) throw new Error("확대하지 못했어요: " + String(r.stderr || "").slice(0, 200));
    return { file: dst };
  });
  handle("edit:open", ({ file }) => {
    const f = path.resolve(String(file || "")); if (!fs.existsSync(f)) throw new Error("파일을 찾을 수 없습니다.");
    if (/\.mp4$/i.test(f)) { require("./platform").openUrl(f); return true; }
    const kind = /\.psd$/i.test(f) ? "ps" : /\.aep$/i.test(f) ? "ae" : "pr", app = findApp(kind);
    if (isMac) { spawn("open", app ? ["-a", app.path, f] : [f], { detached: true, stdio: "ignore" }).unref(); return true; }
    if (app && kind === "pr" && /\.xml$/i.test(f)) {
      // 프리미어는 XML을 실행 인자로 받지 않는다 → 프리미어를 켜고 파일 위치를 보여 준 뒤 '가져오기(Ctrl+I)'를 안내
      spawn(app.path, [], { detached: true, stdio: "ignore" }).unref(); require("./platform").revealPath(f);
      try { process.emit("hs-notify", { title: "하이퍼 플로우 · 프리미어", body: "프리미어에서 Ctrl+I(가져오기)로 " + path.basename(f) + " 을 고르면 시퀀스가 열려요.", tag: "edit-pr", kind: "edit" }); } catch {}
      return { hint: "프리미어에서 Ctrl+I로 XML을 가져오세요" };
    }
    if (app) { spawn(app.path, [f], { detached: true, stdio: "ignore" }).unref(); return true; }
    require("./platform").openUrl(f); return true;
  });
};
