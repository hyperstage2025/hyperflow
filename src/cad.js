// STAGE CAD 저장 · 내보내기 · 러프 스케치로 무대 세우기
// 프로덕션 폴더/06_stage3d/모델.hfcad.json 에 저장한다. 내보낸 파일은 06_stage3d/내보내기 에 (덮어쓰지 않음).
const fs = require("fs");
const path = require("path");

const DIR = "06_stage3d";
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
  // 저장(버전): 자동 저장과 별개로, 사용자가 '저장'을 누르면 이름 붙은 버전으로 남긴다 → 언제든 그 시점으로 돌아가기
  const vdir = (id) => dir(id, "저장_버전");
  const vstamp = () => { const d = new Date(), t = (x) => String(x).padStart(2, "0"); return String(d.getFullYear()).slice(2) + t(d.getMonth() + 1) + t(d.getDate()) + "_" + t(d.getHours()) + t(d.getMinutes()) + t(d.getSeconds()); };
  handle("cad:saveVersion", ({ id, model, name }) => {
    if (!model || !Array.isArray(model.ents)) throw new Error("저장할 모델이 없습니다.");
    fs.writeFileSync(file(id), JSON.stringify(model), "utf8");
    const nm = String(name || "").replace(/[\\/:*?"<>|\n]/g, " ").trim().slice(0, 40);
    const f = path.join(vdir(id), vstamp() + (nm ? "_" + nm : "") + ".hfcad.json");
    fs.writeFileSync(f, JSON.stringify(Object.assign({}, model, { savedName: nm, savedAt: Date.now() })), "utf8");
    return { file: path.basename(f), at: Date.now() };
  });
  handle("cad:versions", ({ id }) => {
    const d = vdir(id);
    return fs.readdirSync(d).filter((f) => /\.hfcad\.json$/.test(f)).sort().reverse().map((f) => {
      let n = 0, nm = ""; try { const j = JSON.parse(fs.readFileSync(path.join(d, f), "utf8")); n = (j.ents || []).length; nm = j.savedName || ""; } catch {}
      const m = /^(\d{2})(\d{2})(\d{2})_(\d{2})(\d{2})/.exec(f);
      return { file: f, name: nm, ents: n, when: m ? "20" + m[1] + "." + m[2] + "." + m[3] + " " + m[4] + ":" + m[5] : "" };
    });
  });
  handle("cad:loadVersion", ({ id, file: f }) => {
    const p2 = path.join(vdir(id), path.basename(String(f || "")));
    if (!fs.existsSync(p2)) throw new Error("저장한 버전을 찾지 못했어요.");
    const model = JSON.parse(fs.readFileSync(p2, "utf8")); delete model.savedName; delete model.savedAt;
    // 지금 모델은 덮이기 전에 자동으로 한 번 남겨 둔다
    try { if (fs.existsSync(file(id))) fs.copyFileSync(file(id), path.join(vdir(id), vstamp() + "_불러오기 전 자동 보관.hfcad.json")); } catch {}
    fs.writeFileSync(file(id), JSON.stringify(model), "utf8");
    return { model };
  });
  // 내보내기: text(OBJ·DXF·SVG) 또는 dataUrl(PNG)
  handle("cad:saveFile", ({ id, name, text, dataUrl }) => {
    const d = dir(id, "내보내기"), ext = path.extname(String(name || "모델.txt")), base = path.basename(String(name || "모델"), ext).replace(/[\\/:*?"<>|]/g, "_");
    const out = path.join(d, unique(d, base, ext));
    if (dataUrl) fs.writeFileSync(out, Buffer.from(String(dataUrl).replace(/^data:[^;]+;base64,/, ""), "base64"));
    else fs.writeFileSync(out, String(text || ""), "utf8");
    return { path: out, name: path.basename(out), dir: d };
  });
  const fileUrl = (p) => "/file?p=" + encodeURIComponent(p) + "&t=" + Math.floor(fs.statSync(p).mtimeMs);
  // ---------- 외부 3D 앱 연동: 블렌더(가져오기·렌더) · 스케치업(가져오기) ----------
  const { spawn } = require("child_process");
  const isWin = process.platform === "win32", isMac = process.platform === "darwin";
  function verSort(a, b) { const n = (s) => (String(s).match(/\d+(\.\d+)*/) || ["0"])[0].split(".").map(Number); const x = n(a), y = n(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; }
  function findApp(kind) {
    const c = [];
    if (isWin) {
      const pf = [process.env.ProgramFiles || "C:\\Program Files", process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)"];
      for (const r of pf) {
        if (kind === "blender") { const d = path.join(r, "Blender Foundation"); try { for (const v of fs.readdirSync(d).sort(verSort)) c.push(path.join(d, v, "blender.exe")); } catch {} }
        else { for (const top of ["SketchUp", ""]) { const d = path.join(r, top); try { for (const v of fs.readdirSync(d).filter((x) => /^SketchUp/i.test(x)).sort(verSort)) c.push(path.join(d, v, "SketchUp.exe"), path.join(d, v, "SketchUp", "SketchUp.exe")); } catch {} } }
      }
      if (kind === "blender") { try { const steam = "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe"; c.push(steam); } catch {} }
    } else if (isMac) {
      if (kind === "blender") c.push("/Applications/Blender.app/Contents/MacOS/Blender");
      else { try { for (const v of fs.readdirSync("/Applications").filter((x) => /^SketchUp/i.test(x)).sort(verSort)) { const d = path.join("/Applications", v); c.push(path.join(d, "SketchUp.app"), d.endsWith(".app") ? d : path.join(d, "SketchUp.app")); } } catch {} }
    }
    return c.find((f) => { try { return fs.existsSync(f); } catch { return false; } }) || null;
  }
  handle("cad:extApps", () => ({ blender: findApp("blender"), sketchup: findApp("sketchup") }));
  // 블렌더: glb를 가져와 카메라·조명을 맞추고 (render면 Cycles로 그려서 PNG 저장, 아니면 블렌더 창으로 연다)
  handle("cad:blender", async ({ id, glb, cam, render, samples, size }) => {
    const exe = findApp("blender"); if (!exe) throw new Error("이 PC에서 블렌더를 찾지 못했어요. blender.org에서 설치한 뒤 다시 눌러 주세요.");
    const d = dir(id, "내보내기"), base = "블렌더_" + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const glbPath = path.join(d, unique(d, base, ".glb")); fs.writeFileSync(glbPath, Buffer.from(String(glb || "").replace(/^data:[^;]+;base64,/, ""), "base64"));
    const png = path.join(d, unique(d, base + "_렌더", ".png"));
    const [W, H] = size || [1920, 1080];
    if (cam && cam.fov) cam.hfov = Math.max(W, H) === W ? (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * (W / H)) * 180) / Math.PI : cam.fov;
    const py = [
      "import bpy, math, mathutils",
      "bpy.ops.wm.read_factory_settings(use_empty=True)",
      "bpy.ops.import_scene.gltf(filepath=" + JSON.stringify(glbPath) + ")",
      "sc = bpy.context.scene",
      "sc.unit_settings.system = 'METRIC'",
      "w = bpy.data.worlds.new('HF'); sc.world = w; w.use_nodes = True",
      "bg = w.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.05,0.055,0.07,1); bg.inputs[1].default_value = 0.6",
      "sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 2.2; sun.angle = math.radians(6); so = bpy.data.objects.new('Sun', sun); sc.collection.objects.link(so); so.rotation_euler = (math.radians(50), 0, math.radians(35))",
      "fl = bpy.data.lights.new('Fill', 'AREA'); fl.energy = 900; fl.size = 8; fo = bpy.data.objects.new('Fill', fl); sc.collection.objects.link(fo); fo.location = (0, -10, 8); fo.rotation_euler = (math.radians(55), 0, 0)",
      "bpy.ops.mesh.primitive_plane_add(size=400, location=(0,0,-0.002)); fp = bpy.context.active_object; fp.name = 'Floor'",
      "fm = bpy.data.materials.new('Floor'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.04,0.042,0.05,1); fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.45; fp.data.materials.append(fm)",
      "c = " + JSON.stringify(cam || {}),
      "cd = bpy.data.cameras.new('HF Camera'); co = bpy.data.objects.new('HF Camera', cd); sc.collection.objects.link(co); sc.camera = co",
      "if c.get('pos'):",
      "    co.location = c['pos']",
      "    tgt = mathutils.Vector(c.get('target', [0,0,1])); dirv = tgt - co.location",
      "    co.rotation_euler = dirv.to_track_quat('-Z', 'Y').to_euler()",
      "    cd.angle = math.radians(c.get('hfov', 50))",
      "sc.render.resolution_x = " + W + "; sc.render.resolution_y = " + H,
      "sc.render.engine = 'CYCLES'; sc.cycles.samples = " + (Number(samples) || 128) + "; sc.cycles.use_denoising = True",
      "try:",
      "    prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.get_devices()",
      "    for t in ('OPTIX','CUDA','HIP','METAL','ONEAPI'):",
      "        try:",
      "            prefs.compute_device_type = t; prefs.get_devices(); ok = [x for x in prefs.devices if x.type == t]",
      "            if ok:",
      "                for x in prefs.devices: x.use = True",
      "                sc.cycles.device = 'GPU'; break",
      "        except Exception: pass",
      "except Exception: pass",
      "sc.view_settings.view_transform = 'AgX' if 'AgX' in [v.identifier for v in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'",
      render ? "sc.render.filepath = " + JSON.stringify(png) + "\nbpy.ops.render.render(write_still=True)" : "bpy.ops.wm.save_as_mainfile(filepath=" + JSON.stringify(glbPath.replace(/\.glb$/, ".blend")) + ")",
    ].join("\n");
    const pyPath = path.join(d, "." + base + ".py"); fs.writeFileSync(pyPath, py, "utf8");
    if (!render) {
      // 화면 있는 블렌더에서 스크립트로 장면을 바꾸면 버전에 따라 빈 화면으로 열린다 → 뒤에서 .blend를 먼저 만들고, 그 파일을 블렌더로 연다
      const blend = glbPath.replace(/\.glb$/, ".blend");
      progress && progress({ type: "cad", log: "블렌더 장면 파일을 만드는 중이에요…" });
      const err = await new Promise((ok) => { let e = ""; const ch = spawn(exe, ["-b", "--python", pyPath], { windowsHide: true }); ch.stderr.on("data", (x) => (e = (e + x).slice(-2000))); ch.on("close", () => ok(e)); ch.on("error", (x) => ok(String(x))); });
      try { fs.unlinkSync(pyPath); } catch {}
      if (!fs.existsSync(blend)) throw new Error("블렌더 장면 파일을 만들지 못했어요. " + String(err).split(/\r?\n/).filter(Boolean).slice(-2).join(" "));
      // 열리면 3D 화면을 카메라 시점으로
      const camView = "import bpy\ndef _hf():\n    for w in bpy.context.window_manager.windows:\n        for a in w.screen.areas:\n            if a.type == 'VIEW_3D':\n                a.spaces[0].region_3d.view_perspective = 'CAMERA'\n    return None\nbpy.app.timers.register(_hf, first_interval=1.5)";
      const ch = spawn(exe, [blend, "--python-expr", camView], { detached: true, stdio: "ignore", windowsHide: false }); ch.unref();
      return { opened: true, glb: glbPath, blend };
    }
    progress && progress({ type: "cad", log: "블렌더(Cycles)로 렌더하는 중이에요… 화면은 계속 쓰셔도 돼요." });
    await new Promise((ok, bad) => {
      const ch = spawn(exe, ["-b", "--python", pyPath], { windowsHide: true }); let err = "";
      ch.stdout.on("data", (x) => { const m = /Sample (\d+)\/(\d+)/.exec(String(x)); if (m && progress) progress({ type: "cad", log: "블렌더 렌더 " + m[1] + "/" + m[2] }); });
      ch.stderr.on("data", (x) => { err = (err + x).slice(-3000); });
      ch.on("error", bad); ch.on("close", (code) => (fs.existsSync(png) ? ok() : bad(new Error("블렌더 렌더가 끝나지 않았어요 (" + code + "). " + err.split(/\r?\n/).filter(Boolean).slice(-2).join(" ")))));
    });
    try { fs.unlinkSync(pyPath); } catch {}
    return { png, url: fileUrl(png), glb: glbPath };
  });
  // 다른 3D 프로그램 파일 가져오기: 프로젝트 06_stage3d/가져온모델 에 복사 → 화면이 읽는다. 스케치업(.skp)은 이 PC의 스케치업으로 DAE로 바꿔서
  const MODEL_EXT = [".glb", ".gltf", ".obj", ".fbx", ".stl", ".dae", ".ply", ".3mf", ".3ds", ".skp"];
  async function skpToDae(skp) {
    const exe = findApp("sketchup");
    if (!exe) throw new Error("스케치업(.skp)은 이 PC에 스케치업이 있어야 바로 열 수 있어요. 스케치업에서 파일 › 내보내기 › 3D 모델(DAE·OBJ·FBX)로 저장해 끌어다 놓아 주세요.");
    // 한글 경로는 스케치업 실행 인자·루비에서 깨져 '스케치업만 열리고 아무것도 안 되는' 원인 → 영어로만 된 임시 폴더에서 바꾼다
    const work = fs.mkdtempSync(path.join(require("os").tmpdir(), "hfskp-")), src = path.join(work, "in.skp"), outDae = path.join(work, "out.dae"), flag = path.join(work, "done.txt"), rb = path.join(work, "conv.rb");
    fs.copyFileSync(skp, src);
    const q = (x) => JSON.stringify(x.replace(/\\/g, "/"));
    // 스케치업 창이 다 뜬 뒤(시작 화면 포함) 타이머로 실행 → 열기 · DAE 내보내기 · 저장 안 하고 닫기
    fs.writeFileSync(rb, [
      "# encoding: UTF-8",
      "def hf_conv",
      "  begin",
      "    ok = Sketchup.open_file(" + q(src) + ")",
      "    m = Sketchup.active_model",
      "    raise 'open failed' unless m && m.path.to_s.downcase.end_with?('in.skp')",
      "    r = m.export(" + q(outDae) + ", { :triangulated_faces => true, :doublesided_faces => false, :edges => false, :texture_maps => true, :selectionset_only => false, :preserve_instancing => false })",
      "    File.write(" + q(flag) + ", r ? 'ok' : 'err export returned false')",
      "  rescue => e",
      "    File.write(" + q(flag) + ", 'err ' + e.message.to_s)",
      "  end",
      "  begin; Sketchup.active_model.close(true) if Sketchup.active_model.respond_to?(:close); rescue; end",
      "  UI.start_timer(1, false) { Sketchup.quit }",
      "end",
      "UI.start_timer(3, false) { hf_conv }",
      "",
    ].join("\n"), "utf8");
    progress && progress({ type: "cad", log: "스케치업으로 .skp를 바꾸는 중이에요… (스케치업 창이 잠깐 떴다 닫혀요, 보통 10~40초)" });
    if (isMac) spawn("open", ["-n", "-a", exe, "--args", "-RubyStartup", rb], { detached: true, stdio: "ignore" }).unref();
    else spawn(exe, ["-RubyStartup", rb], { detached: true, stdio: "ignore", windowsHide: false }).unref();
    const t0 = Date.now(); while (!fs.existsSync(flag) && Date.now() - t0 < 150000) await new Promise((r) => setTimeout(r, 1000));
    await new Promise((r) => setTimeout(r, 800)); // 텍스처 파일까지 다 쓰도록
    const st = fs.existsSync(flag) ? fs.readFileSync(flag, "utf8") : "시간 초과 — 스케치업 시작 화면이나 라이선스 창이 떠 있으면 닫고 다시 시도해 주세요";
    if (!/^ok/.test(st) || !fs.existsSync(outDae)) throw new Error("스케치업 변환이 안 됐어요 (" + st + ")");
    // 결과(DAE + 텍스처 폴더)를 원래 자리로 옮긴다
    const dae = skp.replace(/\.skp$/i, ".dae"), base = path.basename(dae, ".dae");
    let txt = fs.readFileSync(outDae, "utf8");
    const texDir = path.join(work, "out");
    if (fs.existsSync(texDir)) { const to = path.join(path.dirname(dae), base); fs.mkdirSync(to, { recursive: true }); for (const f of fs.readdirSync(texDir)) fs.copyFileSync(path.join(texDir, f), path.join(to, f)); txt = txt.split("out/").join(encodeURI(base) + "/"); }
    fs.writeFileSync(dae, txt, "utf8");
    try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
    return dae;
  }
  // 스케치업이 없을 때: 블렌더 + 공개 SketchUp Importer 애드온(github.com/martijnberger/pyslapi)으로 .skp → .glb
  //   애드온은 처음 한 번 사용자 동의를 받고 내려받아 이 앱 폴더에 둔다 (블렌더 설정에는 손대지 않음 — 변환할 때만 임시로 켠다)
  const ADDON_DIR = () => path.join(process.env.APPDATA || (isMac ? path.join(require("os").homedir(), "Library", "Application Support") : path.join(require("os").homedir(), ".config")), "HyperStudio", "blender-addons");
  const addonZip = () => { try { return fs.readdirSync(ADDON_DIR()).filter((f) => /\.zip$/i.test(f)).map((f) => path.join(ADDON_DIR(), f))[0] || ""; } catch { return ""; } };
  async function getSkpAddon() {
    const have = addonZip(); if (have) return have;
    progress && progress({ type: "cad", log: "스케치업 변환 도구(블렌더 애드온)를 처음 한 번 내려받는 중이에요…" });
    const rel = await fetch("https://api.github.com/repos/martijnberger/pyslapi/releases/latest", { headers: { "User-Agent": "HyperFlow" } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const assets = ((rel && rel.assets) || []).filter((a) => /\.zip$/i.test(a.name));
    const pick = assets.find((a) => (isWin ? /win/i : isMac ? /mac|osx|darwin/i : /linux/i).test(a.name)) || assets[0];
    if (!pick) throw new Error("스케치업 변환 도구를 찾지 못했어요. 인터넷 연결을 확인하거나, 스케치업에서 DAE·OBJ로 내보내 넣어 주세요.");
    const buf = Buffer.from(await (await fetch(pick.browser_download_url)).arrayBuffer());
    fs.mkdirSync(ADDON_DIR(), { recursive: true }); const f = path.join(ADDON_DIR(), pick.name.replace(/[^\w.\-]/g, "_"));
    fs.writeFileSync(f, buf); return f;
  }
  async function skpViaBlender(skp) {
    const exe = findApp("blender"); if (!exe) return "";
    const zip = await getSkpAddon();
    // 애드온 폴더 이름 = zip 안 맨 위 폴더
    const JSZip = require("jszip"); const z = await JSZip.loadAsync(fs.readFileSync(zip));
    const top = Object.keys(z.files).map((k) => k.split("/")[0]).find((k) => k && !/^__MACOSX$/.test(k)) || "sketchup_importer";
    const scripts = path.join(ADDON_DIR(), "scripts"), adir = path.join(scripts, "addons");
    if (!fs.existsSync(path.join(adir, top))) {
      for (const [k, f] of Object.entries(z.files)) { if (f.dir || /^__MACOSX/.test(k)) continue; const out = path.join(adir, k); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, await f.async("nodebuffer")); }
    }
    const glb = skp.replace(/\.skp$/i, ".glb"), py = path.join(path.dirname(skp), ".skp2glb.py");
    fs.writeFileSync(py, [
      "import bpy, sys, addon_utils",
      "bpy.ops.wm.read_factory_settings(use_empty=True)",
      "addon_utils.enable(" + JSON.stringify(top) + ", default_set=True)",
      "bpy.ops.import_scene.skp(filepath=" + JSON.stringify(skp) + ")",
      "bpy.ops.export_scene.gltf(filepath=" + JSON.stringify(glb) + ", export_format='GLB')",
    ].join("\n"), "utf8");
    progress && progress({ type: "cad", log: "블렌더로 .skp를 바꾸는 중이에요… (창 없이 뒤에서, 보통 10초~1분)" });
    const err = await new Promise((ok) => {
      let e = ""; const ch = spawn(exe, ["-b", "--python", py], { env: Object.assign({}, process.env, { BLENDER_USER_SCRIPTS: scripts }), windowsHide: true });
      ch.stderr.on("data", (d) => (e += d)); ch.stdout.on("data", (d) => (e += d));
      const t = setTimeout(() => { try { ch.kill(); } catch {} }, 300000);
      ch.on("close", () => { clearTimeout(t); ok(e); }); ch.on("error", (x) => { clearTimeout(t); ok(String(x)); });
    });
    try { fs.unlinkSync(py); } catch {}
    if (!fs.existsSync(glb)) throw new Error("블렌더로 바꾸지 못했어요 (" + (String(err).split(/\r?\n/).filter((l) => /Error|error|오류/.test(l)).slice(-1)[0] || "알 수 없는 오류").slice(0, 160) + "). 스케치업에서 DAE·OBJ로 내보내 넣어 주세요.");
    return glb;
  }
  // .skp → 화면이 읽는 파일: ① 스케치업이 있으면 DAE ② 없고 블렌더가 있으면 (동의 후) GLB ③ 둘 다 없으면 방법 안내
  async function skpConvert(skp, allowAddon) {
    let suErr = null;
    if (findApp("sketchup")) { try { return { p: await skpToDae(skp), ext: ".dae" }; } catch (e) { suErr = e; if (!findApp("blender")) throw e; progress && progress({ type: "cad", log: "스케치업 변환이 안 돼서 블렌더로 다시 해 볼게요… (" + e.message + ")" }); } }
    if (findApp("blender")) {
      if (!addonZip() && !allowAddon) { const e = new Error("NEED_SKP_ADDON"); e.code = "NEED_SKP_ADDON"; throw e; }
      return { p: await skpViaBlender(skp), ext: ".glb" };
    }
    throw new Error("이 PC에 스케치업도 블렌더도 없어서 .skp를 바로 바꾸지 못했어요. 블렌더(무료, blender.org)를 설치하면 다음부터 자동으로 바꿔요. 지금은 스케치업에서 파일 › 내보내기 › 3D 모델(DAE·OBJ)로 저장해 넣어 주세요.");
  }
  // 다른 3D 프로그램 파일 가져오기: 같이 놓은 파일(재질 .mtl · 텍스처)은 이름 그대로 한 폴더에 — 모델 파일마다 주소를 돌려준다
  handle("cad:importFiles", async ({ id, files, allowAddon }) => {
    files = (files || []).filter((f) => f && f.src && fs.existsSync(f.src));
    const main = files.find((f) => MODEL_EXT.includes(path.extname(f.name || "").toLowerCase()));
    if (!main) throw new Error("3D 파일이 없어요. GLB·GLTF·OBJ·FBX·STL·DAE·PLY·3MF·3DS·SKP를 넣어 주세요.");
    const base = path.basename(main.name, path.extname(main.name)).replace(/[\\/:*?"<>|]/g, "_");
    const root = dir(id, "가져온모델"), d = path.join(root, unique(root, base, ""));
    fs.mkdirSync(d, { recursive: true });
    for (const f of files) fs.copyFileSync(f.src, path.join(d, path.basename(String(f.name || f.src)).replace(/[\\/:*?"<>|]/g, "_")));
    const out = [];
    for (const f of files) {
      const ext = path.extname(f.name || "").toLowerCase(); if (!MODEL_EXT.includes(ext)) continue;
      let p = path.join(d, path.basename(f.name).replace(/[\\/:*?"<>|]/g, "_")), e2 = ext;
      if (ext === ".skp") { const c = await skpConvert(p, allowAddon); p = c.p; e2 = c.ext; }
      out.push({ url: fileUrl(p), dir: path.dirname(p), path: p, rel: path.relative(projDir(id), p), ext: e2, name: path.basename(f.name) });
    }
    return { models: out };
  });
  handle("cad:fileUrl", ({ id, rel }) => { const p = path.join(projDir(id), String(rel || "")); if (!fs.existsSync(p)) throw new Error("가져온 모델 파일이 없어요: " + rel); return { url: fileUrl(p), dir: path.dirname(p) }; });
  // 스케치업: OBJ를 저장하고 스케치업을 열어 바로 가져오기 (루비 시작 스크립트)
  handle("cad:sketchup", async ({ id, obj }) => {
    const d = dir(id, "내보내기"), base = "스케치업_" + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const objPath = path.join(d, unique(d, base, ".obj")); fs.writeFileSync(objPath, String(obj || ""), "utf8");
    const exe = findApp("sketchup");
    if (!exe) return { opened: false, obj: objPath };
    const rb = path.join(d, "." + base + ".rb");
    // 스케치업 버전·OBJ 가져오기 지원과 상관없이: 루비로 OBJ를 직접 읽어 그룹·면으로 만든다 (단위 m, Z 위). 스케치업이 다 뜰 때까지 기다렸다가
    const ruby = [
      "# encoding: UTF-8",
      "hf_path = " + JSON.stringify(objPath.replace(/\\/g, "/")),
      "def hf_import(path)",
      "  model = Sketchup.active_model",
      "  model.start_operation('하이퍼 플로우 모델', true)",
      "  verts = []; ents = nil",
      "  File.foreach(path, encoding: 'UTF-8') do |line|",
      "    t = line.split",
      "    next if t.empty?",
      "    if t[0] == 'v' then verts << Geom::Point3d.new(t[1].to_f.m, (-t[3].to_f).m, t[2].to_f.m)",
      "    elsif t[0] == 'g' then grp = model.active_entities.add_group; grp.name = t[1..-1].join(' '); ents = grp.entities",
      "    elsif t[0] == 'f'",
      "      ents ||= model.active_entities.add_group.entities",
      "      pts = t[1..-1].map { |x| verts[x.split('/')[0].to_i - 1] }",
      "      begin; ents.add_face(pts); rescue; end",
      "    end",
      "  end",
      "  model.commit_operation",
      "  model.active_view.zoom_extents",
      "end",
      "hf_tries = 0",
      "hf_timer = UI.start_timer(1, true) {",
      "  hf_tries += 1",
      "  if Sketchup.active_model || hf_tries > 60",
      "    UI.stop_timer(hf_timer)",
      "    begin; hf_import(hf_path); rescue => e; UI.messagebox('하이퍼 플로우: 모델을 넣지 못했어요 (' + e.to_s + '). 파일 > 가져오기로 ' + hf_path); end",
      "  end",
      "}",
    ].join("\n");
    fs.writeFileSync(rb, ruby, "utf8");
    if (isMac) spawn("open", ["-a", exe, "--args", "-RubyStartup", rb], { detached: true, stdio: "ignore" }).unref();
    else spawn(exe, ["-RubyStartup", rb], { detached: true, stdio: "ignore" }).unref();
    return { opened: true, obj: objPath };
  });
  // 재질 텍스처: references에서 바로 만든 그림 저장
  handle("cad:saveTex", ({ id, name, dataUrl }) => {
    const d = dir(id, "재질"), base = String(name || "재질").replace(/[\\/:*?"<>|]/g, "_"), out = path.join(d, unique(d, base, ".png"));
    fs.writeFileSync(out, Buffer.from(String(dataUrl || "").replace(/^data:[^;]+;base64,/, ""), "base64"));
    return { path: out, url: fileUrl(out), name: path.basename(out) };
  });
  // AI 텍스처 생성 (승인 후에만) — references 그림을 참고해 이음매 없는 재질 그림을 Flow(나노바나나 2.1)로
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
  // ---------- AI 모델링: 말(과 참고 그림)로 3D 부재를 만들고 고친다 ----------
  const AI_RULES = [
    "너는 공연 무대·전시 공간을 3D로 모델링하는 디자이너다. 사용자의 말과 지금 장면을 보고, 3D 편집기에 넣을 부재 목록을 JSON 하나로만 답한다.",
    "단위는 밀리미터(mm), Z가 위, 바닥은 z=0, 무대 정면은 -Y 쪽(객석이 -Y), x는 좌우. rz는 Z축 회전(도).",
    "부재 종류(type)와 크기(p):",
    " box{w,d,h} 상자 · cyl{r,h} 원기둥 · deck{w,d,h} 무대 덱 · stairs{w,steps,rise,run} 계단 · truss{len,size} 가로 트러스 · tower{h,size} 트러스 기둥",
    " led{cols,rows,pw,ph,pitch,t} LED 월(가로=cols*pw) · light{kind:'spot'|'wash',tilt} 조명 · speaker{n,w} 라인어레이 · seats{rows,cols,sp,gap,rake} 객석",
    " person{h} 사람 · drape{w,h,kind:'leg'|'border'|'back',open} 막 · prism{pts:[[x,y]...],h} 바닥 다각형을 h만큼 올린 입체",
    " mesh{v:[[x,y,z]...],f:[[i,j,k(,l)]...]} 위로 안 되는 곡면·자유 형태 (점 300개 이하, 면은 점 번호)",
    "재질(mat): white, stage, wood, concrete, metal, black, glass, fabric, red, led, person, accent, 또는 '#rrggbb' 색.",
    "LED 화면: 평평한 LED는 led 타입. 곡면·코너(L자)·건물을 감싸는 LED는 prism(pts=바깥 윤곽, h=높이) 또는 cyl로 만들고 mat:'led', screen:true 를 넣는다 — 그래야 맵핑에서 화면으로 인식된다. LED 뒤 구조물은 별도 부재(black)로.",
    "x,y,z는 부재의 바닥 가운데 위치. 무대 위 물건은 z를 무대 높이로.",
    "답 형식: {\"reply\":\"한국어 한두 문장(무엇을 만들었는지)\",\"ops\":[{\"op\":\"add\",\"type\":..,\"name\":\"한국어 이름\",\"x\":..,\"y\":..,\"z\":..,\"rz\":0,\"mat\":..,\"p\":{..}}, {\"op\":\"update\",\"id\":\"기존 id\",\"x\":..,\"p\":{..}}, {\"op\":\"remove\",\"id\":\"기존 id\"}]}",
    "사용자가 '고쳐', '바꿔', '옮겨'라고 하면 지금 장면의 id로 update/remove 한다. '새로'라고 하면 기존 것은 remove 후 add.",
    "치수를 모르면 일반적인 공연장 기준(무대 높이 1.2m, LED 패널 500mm 등)으로 정하고 reply에 '가정한 것'을 짧게 적는다. 부재는 60개 이하.",
  ].join("\n");
  handle("cad:ai", async ({ id, text, scene, image, selected }) => {
    if (!invoke) throw new Error("이 버전에서는 AI 모델링을 쓸 수 없어요.");
    text = String(text || "").trim(); if (!text) throw new Error("무엇을 만들지 적어 주세요.");
    const imgs = []; if (image && fs.existsSync(image)) { const d = dir(id, "원본/AI모델링"), saved = path.join(d, unique(d, "참고", path.extname(image) || ".png")); fs.copyFileSync(image, saved); imgs.push(saved); }
    const lines = (Array.isArray(scene) ? scene : []).slice(0, 120).map((e) => JSON.stringify(e)).join("\n");
    const prompt = "## 지금 장면 (" + (scene || []).length + "개)\n" + (lines || "(비어 있음)") +
      (selected && selected.length ? "\n\n## 사용자가 선택한 부재 id\n" + selected.join(", ") : "") +
      (imgs.length ? "\n\n## 참고 그림: " + path.relative(projDir(id), imgs[0]).replace(/\\/g, "/") : "") +
      "\n\n## 사용자의 말\n" + text;
    progress && progress("AI가 3D 모델을 짜는 중이에요… (보통 30초~2분)");
    const r = await invoke("planner:ask", { id, rules: AI_RULES, images: imgs, prompt });
    let out;
    try { const t = String(r.text || ""); const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t); out = JSON.parse(m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); }
    catch { throw new Error("AI 답을 모델로 바꾸지 못했어요. 조금 더 구체적으로 적어 다시 해 보세요."); }
    if (!Array.isArray(out.ops) || !out.ops.length) throw new Error(out.reply || "만들 부재를 찾지 못했어요.");
    return { reply: String(out.reply || ""), ops: out.ops.slice(0, 80) };
  });
  // ---------- AI 모델링 (Blender로 정교하게) ----------
  // AI가 Blender 파이썬(bpy)으로 모디파이어(베벨·서브디비전·불리언·배열)·커브·PBR 재질까지 써서 모델을 만들고,
  // 이 PC의 Blender가 뒤에서 실행해 GLB로 내보낸다 → 3D 화면에 그대로 들어온다. 실행 오류가 나면 오류를 AI에게 보여 주고 고쳐서 다시.
  const BL_RULES = [
    "너는 Blender 4.x 파이썬(bpy) 전문 3D 아티스트다. 사용자의 설명(과 참고 그림)대로 고품질 3D 모델을 만드는 파이썬 코드만 답한다 (```python 코드 블록 하나).",
    "참고 그림이 있으면 먼저 그림을 직접 열어 보고 비율(가로·세로·깊이), 부품 구성, 곡면, 재질, 색을 꼼꼼히 읽은 뒤 그대로 만든다. 대충 상자로 때우지 않는다.",
    "품질 규칙: 모서리는 Bevel 모디파이어(segments 2~4)로 둥글게, 곡면은 Subdivision Surface + shade_smooth, 반복 부품은 Array, 구멍·홈은 Boolean, 파이프·케이블은 커브(bevel_depth), 원통은 충분한 vertices(48 이상).",
    "재질: Principled BSDF로 금속(metallic 1, roughness 0.2~0.4), 플라스틱, 나무, 천, 유리(transmission), 발광(Emission Strength)을 실제처럼. 색은 참고 그림에서 뽑는다. 이미지 텍스처 파일은 쓰지 말고 노이즈·보로노이 같은 절차적 노드로 질감을 준다.",
    "단위는 미터, Z가 위, 바닥은 z=0, 정면은 -Y. 실제 크기로 만든다 (모르면 일반적인 크기로 가정).",
    "부품은 절대 하나로 합치지 않는다(join 금지, 한 메쉬에 몰아 만들지 않기): 기둥·판·계단·LED 화면·트러스처럼 사람이 따로 고칠 부품마다 별도 오브젝트로 만들고 알아보기 쉬운 영어 이름을 붙인다(예: Pillar_L, Stair_01). 영상이 걸리는 LED·스크린 면은 이름을 LED_screen_01 처럼 LED_screen 으로 시작한다 — 앱이 이 이름으로 스크린을 자동 인식한다(사용자가 나중에 바꿀 수 있음).",
    "코드 규칙: import bpy, math 로 시작. 장면은 이미 비어 있다. 카메라·조명·렌더 설정·파일 저장·export 코드는 넣지 않는다 (앱이 붙인다). 모디파이어는 그대로 두어도 된다(내보낼 때 적용됨). 오브젝트 이름은 영어로 의미 있게.",
  ].join("\n");
  handle("cad:aiBlender", async ({ id, text, image }) => {
    if (!invoke) throw new Error("이 버전에서는 AI 모델링을 쓸 수 없어요.");
    const exe = findApp("blender"); if (!exe) throw new Error("이 PC에서 블렌더를 찾지 못했어요. blender.org에서 설치하면 AI 모델링이 블렌더로 정교하게 만들어요. [BLENDER_MISSING]");
    text = String(text || "").trim(); if (!text) throw new Error("무엇을 만들지 적어 주세요.");
    const imgs = []; if (image && fs.existsSync(image)) { const d0 = dir(id, "원본/AI모델링"), saved = path.join(d0, unique(d0, "참고", path.extname(image) || ".png")); fs.copyFileSync(image, saved); imgs.push(saved); }
    const d = dir(id, "AI모델링"), base = "AI_" + text.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 24) + "_" + new Date().toISOString().slice(5, 16).replace(/[-:T]/g, "");
    const glb = path.join(d, unique(d, base, ".glb")), py = glb.replace(/\.glb$/, ".py"), log = glb.replace(/\.glb$/, "_log.txt");
    let prompt = (imgs.length ? "## 참고 그림 (프로젝트 폴더 기준): " + path.relative(projDir(id), imgs[0]).replace(/\\/g, "/") + " — 먼저 열어서 자세히 보고 만든다\n\n" : "") + "## 만들 것\n" + text;
    let lastErr = "";
    for (let tryN = 1; tryN <= 3; tryN++) {
      progress && progress(tryN === 1 ? "AI가 블렌더로 3D 모델을 짜는 중이에요… (보통 1~3분)" : "블렌더 오류를 보고 AI가 고쳐서 다시 만드는 중이에요 (" + tryN + "/3)");
      const r = await invoke("planner:ask", { id, rules: BL_RULES, images: imgs, prompt });
      const t = String(r.text || ""), m = /```(?:python|py)?\s*([\s\S]*?)```/.exec(t), code = (m ? m[1] : t).trim();
      if (!/import\s+bpy/.test(code)) { lastErr = "AI 답에 블렌더 코드가 없었어요"; prompt += "\n\n(이전 답에 파이썬 코드가 없었다. ```python 코드 블록 하나로만 답하라.)"; continue; }
      const full = ["import bpy, sys, traceback", "bpy.ops.wm.read_factory_settings(use_empty=True)", "try:", ...code.split("\n").map((l) => "    " + l),
        "except Exception as e:", "    open(" + JSON.stringify(log) + ", 'w', encoding='utf-8').write(traceback.format_exc()); sys.exit(1)",
        "for o in bpy.data.objects:", "    o.select_set(o.type in ('MESH','CURVE','SURFACE','META','FONT'))",
        "bpy.ops.export_scene.gltf(filepath=" + JSON.stringify(glb) + ", export_format='GLB', use_selection=True, export_apply=True)"].join("\n");
      fs.writeFileSync(py, full, "utf8"); try { fs.unlinkSync(log); } catch {}
      const res = await new Promise((ok) => { const ch = spawn(exe.path || exe, ["-b", "--factory-startup", "--python", py], { windowsHide: true }); let err = ""; ch.stderr.on("data", (b) => (err += b)); ch.stdout.on("data", (b) => (err += b)); const to = setTimeout(() => { try { ch.kill(); } catch {} ok({ code: -1, err: "시간 초과(4분)" }); }, 240000); ch.on("close", (c) => { clearTimeout(to); ok({ code: c, err }); }); ch.on("error", (e) => { clearTimeout(to); ok({ code: -1, err: String(e) }); }); });
      if (res.code === 0 && fs.existsSync(glb) && fs.statSync(glb).size > 200) {
        return { model: { url: fileUrl(glb), path: glb, rel: path.relative(projDir(id), glb), ext: ".glb", name: path.basename(glb) }, tries: tryN, reply: "블렌더로 만들었어요" + (tryN > 1 ? " (" + (tryN - 1) + "번 고쳐서)" : "") };
      }
      let tb = ""; try { tb = fs.readFileSync(log, "utf8"); } catch {}
      lastErr = (tb || res.err || "").split("\n").filter((l) => /Error|error|Traceback|line \d+/.test(l)).slice(-6).join("\n").slice(0, 900) || "블렌더가 모델을 내보내지 못했어요";
      prompt += "\n\n## 지난 코드\n```python\n" + code.slice(0, 6000) + "\n```\n## 블렌더 실행 오류 (고쳐서 전체 코드를 다시 답하라)\n" + lastErr;
    }
    throw new Error("블렌더로 만들지 못했어요: " + lastErr.split("\n").pop());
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
