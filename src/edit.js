// 편집 방식 — AI로 끝내지 않고 우리 손으로 고치기 쉽게 넘긴다.
//   포토샵: A컷을 '피사체(레이어 마스크) · 배경(빈 자리 채움) · 원본' 레이어 PSD로 나눈다 (픽셀을 자르지 않고 마스크로)
//   애프터 이펙트: 레이어 PSD를 컴프로 불러와 깊이감(2.5D) 카메라 움직임을 넣은 .aep 를 만든다 (렌더는 걸지 않는다)
//   프리미어: 장면 순서대로 영상·컷을 이어 붙인 시퀀스(XML)를 만든다 — 프리미어에서 가져오기만 하면 된다
// 결과는 프로젝트의 05_편집 폴더에 쌓이고, 기존 파일은 덮어쓰지 않는다.
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn, spawnSync } = require("child_process");

const EDIT_DIR = "05_편집";
const isWin = process.platform === "win32", isMac = process.platform === "darwin";
const now = () => new Date().toLocaleString("ko-KR", { hour12: false });
const unique = (dir, base, ext) => { let n = base + ext, k = 1; while (fs.existsSync(path.join(dir, n))) n = base + "_v" + ++k + ext; return n; };
const safe = (s) => String(s || "장면").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
const jsStr = (s) => JSON.stringify(String(s).replace(/\\/g, "/"));

// ---------- 어도비 프로그램 찾기 ----------
function adobeDirs() {
  const out = [];
  if (isWin) for (const b of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) { const d = b && path.join(b, "Adobe"); if (d && fs.existsSync(d)) for (const n of fs.readdirSync(d)) out.push(path.join(d, n)); }
  if (isMac && fs.existsSync("/Applications")) for (const n of fs.readdirSync("/Applications")) if (/^Adobe /.test(n)) out.push(path.join("/Applications", n));
  return out.sort().reverse(); // 최신 버전 먼저
}
function findApp(kind) {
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
function psJsx(jobs, done) {
  return `#target photoshop
app.displayDialogs = DialogModes.NO;
var jobs = ${JSON.stringify(jobs.map((j) => ({ src: j.src.replace(/\\/g, "/"), out: j.out.replace(/\\/g, "/") })))};
var log = [];
function sid(s){ return stringIDToTypeID(s); } function cid(s){ return charIDToTypeID(s); }
for (var i = 0; i < jobs.length; i++) {
  var j = jobs[i], note = "";
  try {
    var doc = app.open(File(j.src));
    if (doc.mode !== DocumentMode.RGB) doc.changeMode(ChangeMode.RGB);
    var base = doc.activeLayer;
    if (base.isBackgroundLayer) base.isBackgroundLayer = false;
    base.name = "원본";
    var plate = base.duplicate(); plate.name = "배경 (빈 자리 채움)";
    var subj = base.duplicate(); subj.name = "피사체 (마스크로 고치기)";
    doc.activeLayer = subj;
    var got = false;
    try { var d = new ActionDescriptor(); d.putBoolean(sid("sampleAllLayers"), false); executeAction(sid("autoCutout"), d, DialogModes.NO); got = true; } catch (e) { note = "피사체를 자동으로 찾지 못했어요 — 마스크를 직접 그려 주세요"; }
    if (got) {
      // 넉넉하게 + 페더 (나중에 마스크로 고치기 쉽게)
      doc.selection.expand(new UnitValue(Math.max(6, Math.round(doc.width.as("px") / 300)), "px"));
      doc.selection.feather(new UnitValue(Math.max(3, Math.round(doc.width.as("px") / 600)), "px"));
      var ch = doc.channels.add(); ch.name = "피사체 영역"; doc.selection.store(ch); doc.activeChannels = doc.componentChannels;
      // 피사체 레이어에 레이어 마스크
      var m = new ActionDescriptor(); m.putClass(cid("Nw  "), cid("Chnl"));
      var r = new ActionReference(); r.putEnumerated(cid("Chnl"), cid("Chnl"), cid("Msk ")); m.putReference(cid("At  "), r);
      m.putEnumerated(cid("Usng"), cid("UsrM"), cid("RvlS")); executeAction(cid("Mk  "), m, DialogModes.NO);
      // 배경: 피사체 자리를 주변으로 채운다 (내용 인식 채우기)
      doc.activeLayer = plate; doc.selection.load(ch); doc.selection.expand(new UnitValue(8, "px"));
      try { var f = new ActionDescriptor(); f.putEnumerated(cid("Usng"), cid("FlCn"), sid("contentAware")); f.putUnitDouble(cid("Opct"), cid("#Prc"), 100); f.putEnumerated(cid("Md  "), cid("BlnM"), cid("Nrml")); executeAction(cid("Fl  "), f, DialogModes.NO); } catch (e2) { note = "배경 채우기를 못 했어요 — 배경 레이어는 원본과 같아요"; }
      doc.selection.deselect();
    }
    base.visible = false;
    // 폴더를 접어 둔 것처럼 깔끔하게: 위에서부터 피사체 · 배경 · 원본(숨김)
    var o = new PhotoshopSaveOptions(); o.layers = true; o.alphaChannels = true;
    doc.saveAs(File(j.out), o, true);
    doc.close(SaveOptions.DONOTSAVECHANGES);
    log.push({ out: j.out, ok: true, note: note });
  } catch (e) { log.push({ out: j.out, ok: false, note: String(e) }); try { app.activeDocument.close(SaveOptions.DONOTSAVECHANGES); } catch (e3) {} }
}
var lf = File(${jsStr(done)}); lf.encoding = "UTF-8"; lf.open("w"); lf.write(log.toSource ? log.toSource() : String(log)); lf.close();
`;
}

// ---------- 애프터 이펙트: PSD → 컴프 + 깊이감 카메라 ----------
function aeJsx(jobs, aep, secs, fps, errf) {
  return `app.beginSuppressDialogs();
var errs = [];
var jobs = ${JSON.stringify(jobs.map((j) => ({ psd: j.psd.replace(/\\/g, "/"), name: j.name })))};
var proj = app.project;
// 열려 있던 작업은 먼저 저장해 두고(제목 없는 작업은 임시 보관 파일로) 새 프로젝트에서 만든다
try { if (proj.file !== null && proj.dirty) proj.save(); else if (proj.file === null && proj.numItems > 0) proj.save(File(${jsStr(aep.replace(/\.aep$/i, "_열려있던작업_보관.aep"))})); } catch (e0) { errs.push("keep: " + e0); }
if (proj.numItems > 0 || proj.file !== null) { app.newProject(); proj = app.project; }
var folder = proj.items.addFolder("하이퍼 플로우 장면");
for (var i = 0; i < jobs.length; i++) {
  try {
    var io = new ImportOptions(File(jobs[i].psd)); io.importAs = ImportAsType.COMP;
    var comp = proj.importFile(io); comp.name = jobs[i].name; comp.parentFolder = folder;
    comp.duration = ${Number(secs) || 10}; comp.frameRate = ${Number(fps) || 30};
    var W = comp.width, H = comp.height;
    var cam = comp.layers.addCamera("카메라 (천천히 다가가기)", [W / 2, H / 2]);
    var zoom = cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom").value;
    for (var k = 1; k <= comp.numLayers; k++) {
      var L = comp.layer(k); if (L === cam) continue;
      L.inPoint = 0; L.outPoint = comp.duration;
      if (L.name.indexOf("원본") === 0) { L.enabled = false; continue; }
      L.threeDLayer = true;
      var z = L.name.indexOf("배경") === 0 ? zoom * 0.6 : 0;
      var p = L.property("ADBE Transform Group").property("ADBE Position"); var v = p.value; p.setValue([v[0], v[1], z]);
      var s = (100 * (zoom + z) / zoom) * 1.06; L.property("ADBE Transform Group").property("ADBE Scale").setValue([s, s, s]);
    }
    var cp = cam.property("ADBE Transform Group").property("ADBE Position");
    cp.setValueAtTime(0, [W / 2, H / 2, -zoom]); cp.setValueAtTime(comp.duration, [W / 2, H / 2, -zoom * 0.9]);
    var ease = new KeyframeEase(0, 40); cp.setTemporalEaseAtKey(1, [ease], [ease]); cp.setTemporalEaseAtKey(2, [ease], [ease]);
  } catch (e) { errs.push(jobs[i].name + ": " + e); }
}
try { proj.save(File(${jsStr(aep)})); } catch (e4) { errs.push("save: " + e4); }
if (errs.length) { var ef = File(${jsStr(errf)}); ef.encoding = "UTF-8"; ef.open("w"); ef.write(errs.join("\\n")); ef.close(); }
app.endSuppressDialogs(false);
`;
}

// ---------- 프리미어: 시퀀스 XML (FCP 7 XML — 프리미어 '가져오기'로 열림) ----------
function premiereXml(name, clips, fps, w, h) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const url = (f) => "file://localhost/" + encodeURI(f.replace(/\\/g, "/").replace(/^\//, "")).replace(/#/g, "%23");
  const tb = Math.round(fps);
  let t = 0;
  const items = clips.map((c, i) => {
    const d = Math.max(1, Math.round(c.sec * tb)), x = `<clipitem id="c${i + 1}"><name>${esc(c.name)}</name><duration>${d}</duration><rate><timebase>${tb}</timebase></rate><start>${t}</start><end>${t + d}</end><in>0</in><out>${d}</out>` +
      `<file id="f${i + 1}"><name>${esc(path.basename(c.file))}</name><pathurl>${esc(url(c.file))}</pathurl><rate><timebase>${tb}</timebase></rate><duration>${d}</duration><media><video><samplecharacteristics><width>${w}</width><height>${h}</height></samplecharacteristics></video></media></file></clipitem>`;
    t += d; return x;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><sequence id="seq1"><name>${esc(name)}</name><duration>${t}</duration><rate><timebase>${tb}</timebase></rate>` +
    `<media><video><format><samplecharacteristics><width>${w}</width><height>${h}</height><rate><timebase>${tb}</timebase></rate></samplecharacteristics></format><track>${items}</track></video><audio><track/></audio></media></sequence></xmeml>\n`;
}

module.exports = function ({ handle, workspace, invoke, progress }) {
  const projDir = (id) => workspace().projDir(id);
  const outDir = (id) => { const d = path.join(projDir(id), EDIT_DIR); fs.mkdirSync(d, { recursive: true }); return d; };
  const fileUrl = (p) => "/file?p=" + encodeURIComponent(p) + "&t=" + Math.floor(fs.statSync(p).mtimeMs);

  // 쓸 수 있는 재료: A컷 이미지 · 영상 (장면 순서대로)
  async function sources(id) {
    const g = await invoke("gen:read", { id });
    const dir = projDir(id), out = [];
    (g.items || []).forEach((it, idx) => {
      for (const r of it.results || []) if (r.aFile) { const f = path.join(dir, "01_시안", r.aFile); if (fs.existsSync(f)) out.push({ kind: "image", scene: it.title, order: idx, file: f, url: fileUrl(f), name: r.aFile, key: "i:" + r.aFile }); }
      for (const v of it.videos || []) { const fn = v.aFile || (v.liked ? v.file : ""); if (!fn) continue; const f = path.join(dir, "03_영상", fn); if (fs.existsSync(f)) out.push({ kind: "video", scene: it.title, order: idx, file: f, url: fileUrl(f), name: fn, key: "v:" + fn, a: !!v.aFile }); }
    });
    return out;
  }
  function listOut(id) {
    const d = path.join(projDir(id), EDIT_DIR);
    if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d).filter((f) => /\.(psd|aep|xml|mp4)$/i.test(f)).map((f) => { const p = path.join(d, f), st = fs.statSync(p); return { name: f, path: p, kind: /\.psd$/i.test(f) ? "ps" : /\.aep$/i.test(f) ? "ae" : "pr", at: st.mtimeMs }; }).sort((a, b) => b.at - a.at);
  }

  handle("edit:status", async ({ id }) => ({ ps: findApp("ps"), ae: findApp("ae"), pr: findApp("pr"), sources: id ? await sources(id) : [], outputs: id ? listOut(id) : [], dir: id ? path.join(projDir(id), EDIT_DIR) : "" }));

  handle("edit:psd", async ({ id, keys }) => {
    const ps = findApp("ps"); if (!ps) throw new Error("이 PC에서 포토샵을 찾지 못했습니다.");
    const src = (await sources(id)).filter((x) => x.kind === "image" && (!keys || keys.includes(x.key)));
    if (!src.length) throw new Error("레이어로 나눌 A컷 이미지를 골라 주세요.");
    const od = outDir(id), jobs = src.map((x) => ({ src: x.file, out: path.join(od, unique(od, safe(x.scene) + "_레이어", ".psd")) }));
    const done = path.join(tmpDir(), "ps_done_" + Date.now() + ".txt");
    progress("포토샵에서 레이어를 나누는 중입니다… (" + jobs.length + "장)");
    await runPs(psJsx(jobs, done), ps);
    await waitFile(done, 15 * 60000).catch(() => {});
    const made = jobs.filter((j) => fs.existsSync(j.out));
    if (!made.length) throw new Error("포토샵이 작업을 끝내지 못했어요. 포토샵 창에 확인 메시지(스크립트 실행 허용 등)가 떠 있으면 눌러 주시고 다시 시도해 주세요.");
    let notes = ""; try { notes = fs.readFileSync(done, "utf8"); } catch {}
    try { process.emit("hs-notify", { title: "하이퍼 플로우 · 포토샵 레이어", body: "PSD " + made.length + "개를 만들었어요. 05_편집 폴더", tag: "edit-ps", kind: "edit" }); } catch {}
    return { made: made.map((j) => j.out), notes: /피사체를 자동으로|배경 채우기를/.test(notes) ? "일부 장면은 자동 분리가 덜 됐어요. PSD를 열어 마스크를 확인해 주세요." : "", outputs: listOut(id) };
  });

  handle("edit:ae", async ({ id, psds, secs, fps }) => {
    const ae = findApp("ae"); if (!ae) throw new Error("이 PC에서 애프터 이펙트를 찾지 못했습니다.");
    const list = (psds && psds.length ? psds : listOut(id).filter((x) => x.kind === "ps").map((x) => x.path)).filter((f) => fs.existsSync(f));
    if (!list.length) throw new Error("먼저 포토샵 레이어 PSD를 만들어 주세요.");
    const od = outDir(id), aep = path.join(od, unique(od, "하이퍼플로우_장면", ".aep"));
    const jobs = list.map((f) => ({ psd: f, name: path.basename(f, ".psd") }));
    progress("애프터 이펙트에서 컴프를 만드는 중입니다… (렌더는 하지 않아요)");
    const errf = path.join(tmpDir(), "ae_err_" + Date.now() + ".txt");
    runAe(ae, aeJsx(jobs, aep, secs, fps, errf));
    await waitFile(aep, 15 * 60000).catch((e) => { let t = ""; try { t = fs.readFileSync(errf, "utf8"); } catch {} throw t ? new Error("애프터 이펙트 오류: " + t.slice(0, 200)) : e; });
    try { process.emit("hs-notify", { title: "하이퍼 플로우 · 애프터 이펙트", body: "컴프 " + jobs.length + "개를 담은 프로젝트를 만들었어요. 렌더는 확인 후에 걸어 주세요.", tag: "edit-ae", kind: "edit" }); } catch {}
    return { aep, outputs: listOut(id) };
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
    const m = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(size || pj.screen || "1920x1080")) || [0, 1920, 1080];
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
  handle("edit:auto", async ({ id, seconds }) => {
    const g = await invoke("gen:read", { id });
    const dir = projDir(id), vdir = path.join(dir, "03_영상");
    const clips = [];
    for (const it of g.items || []) {
      const vs = (it.videos || []).filter((v) => v.file && fs.existsSync(path.join(vdir, v.aFile || v.file)));
      const v = vs.find((x) => x.aFile) || vs.find((x) => x.liked) || vs[vs.length - 1];
      if (v) clips.push({ name: it.title, file: path.join(vdir, v.aFile || v.file) });
    }
    if (!clips.length) throw new Error("이어 붙일 영상이 없어요.");
    let pj = {}; try { pj = JSON.parse(fs.readFileSync(path.join(dir, "project.json"), "utf8")); } catch {}
    const [W, H] = outSize(pj.ratio), sec = Number(seconds) > 0 ? Number(seconds) : 0;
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
    try { process.emit("hs-notify", { title: "하이퍼 플로우 · 컷편집", body: "장면 " + clips.length + "개를 이어 붙였어요. 05_편집 폴더", tag: "edit-cut", kind: "edit" }); } catch {}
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
  for (var k = 0; k < tpl.length; k++) if (/H\\.264/i.test(tpl[k])) { pick = tpl[k]; break; }
  if (pick) om.applyTemplate(pick);
  var base = ${jsStr(od)} + "/" + c.name.replace(/[^\\w가-힣]/g, "_"); om.file = File(base); made.push(om.file.fsName); }
rq.render();
var d = File(${jsStr(done2)}); d.open("w"); d.write(made.join("\\n")); d.close();
app.endSuppressDialogs(false);`);
    await waitFile(done2, 120 * 60000);
    let made = []; try { made = fs.readFileSync(done2, "utf8").split(/\r?\n/).filter(Boolean); } catch {}
    try { process.emit("hs-notify", { title: "하이퍼 플로우 · 애프터 이펙트", body: "AI 검수 통과 후 렌더를 마쳤어요. 05_편집 폴더", tag: "edit-ae-render", kind: "edit" }); } catch {}
    return Object.assign({ rendered: true, aep: file, outputs: made }, rv);
  });

  // 결과 파일을 그 프로그램으로 열기 (프리미어는 XML을 '가져오기')
  handle("edit:open", ({ file }) => {
    const f = path.resolve(String(file || "")); if (!fs.existsSync(f)) throw new Error("파일을 찾을 수 없습니다.");
    if (/\.mp4$/i.test(f)) { require("./platform").openUrl(f); return true; }
    const kind = /\.psd$/i.test(f) ? "ps" : /\.aep$/i.test(f) ? "ae" : "pr", app = findApp(kind);
    if (isMac) { spawn("open", app ? ["-a", app.path, f] : [f], { detached: true, stdio: "ignore" }).unref(); return true; }
    if (app) { spawn(app.path, [f], { detached: true, stdio: "ignore" }).unref(); return true; }
    require("./platform").openUrl(f); return true;
  });
};
