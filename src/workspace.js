// Workspace = one folder holding presets and projects, same layout the Claude workflow uses:
//   프리셋/장르/*.md, 프리셋/스타일/<name>/style.md + references/, 프리셋/PPT양식/<name>/template.pptx
//   프로젝트/<id>/project.json, brief.md, artwork/, references/, 01_concept/, 02_storyboard/, 03_video/
// artwork/ holds the team's own source artwork the whole project is built from (crops, cut lists, generation refs).
const fs = require("fs");
const EN = require("./ennames");
const path = require("path");
const { pathToFileURL } = require("url");

const D = {
  presets: "프리셋", genres: "장르", styles: "스타일", ppt: "PPT양식", refs: "references",
  projects: "프로젝트", materials: "00_source", art: "artwork", concept: "01_concept", board: "02_storyboard", video: "03_video",
};
const IMG = /\.(png|jpe?g|webp)$/i;
const VID = /\.(mp4|mov|webm)$/i;

// files are served to the browser by server.js at /file?p=<path>
const url = (p) => "/file?p=" + encodeURIComponent(p);
const exists = (p) => fs.existsSync(p);
const mk = (p) => fs.mkdirSync(p, { recursive: true });
const readJson = (p, fallback) => {
  try { return JSON.parse(fs.readFileSync(p, "utf8").replace(/^﻿/, "")); } catch { return fallback; }
};
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2), "utf8");
// 한글 이름 → 영문 폴더 이름 (국어의 로마자 표기법 기본 규칙) — 폴더·파일 이름은 영문으로, 화면에 보이는 이름은 그대로 한글
const RO_I = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
const RO_V = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"];
const RO_F = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t"];
function romanize(str) {
  let out = "";
  for (const ch of String(str || "")) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c >= 0 && c < 11172) out += RO_I[Math.floor(c / 588)] + RO_V[Math.floor((c % 588) / 28)] + RO_F[c % 28];
    else out += ch;
  }
  return out;
}
const enName = (s) => romanize(s).normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/[\\/:*?"<>|·.,'()\[\]{}!@#$%^&+=~`]/g, " ").trim().replace(/\s+/g, "_").replace(/_+/g, "_").toLowerCase().slice(0, 50);
const safeName = (s) => String(s || "").replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "_").replace(/^\.+/, "").slice(0, 60);
const newId = () => Math.random().toString(36).slice(2, 8);

function listFiles(dir, re) {
  if (!exists(dir)) return [];
  return fs.readdirSync(dir).filter((f) => re.test(f)).sort().map((f) => path.join(dir, f));
}
const fileInfo = (p) => ({ path: p, name: path.basename(p), url: url(p) + "&t=" + Math.floor(fs.statSync(p).mtimeMs) });

class Workspace {
  // teamRoot: 팀 공개(함께 작업) 프로젝트를 두는 회사 공유 폴더. 그 안의 프로젝트/<id> 를 내 것처럼 연다
  constructor(root, teamRoot) { this.root = root; this.teamRoot = teamRoot && exists(teamRoot) ? teamRoot : ""; }
  p(...parts) { return path.join(this.root, ...parts); }
  teamBase() { return this.teamRoot ? path.join(this.teamRoot, D.projects) : ""; }
  isShared(id) { const t = this.teamBase(); return !!t && path.dirname(this.projDir(id)) === t; }

  // Refuse any path that escapes the workspace (팀 공유 폴더 안은 허용)
  inside(target) {
    for (const r of [this.root, this.teamRoot].filter(Boolean)) {
      const rel = path.relative(r, path.resolve(target));
      if (!(rel.startsWith("..") || path.isAbsolute(rel))) return target;
    }
    // 프로젝트마다 연결한 작업 폴더 안도 허용
    try {
      for (const id of fs.readdirSync(this.p(D.projects))) {
        let f = ""; try { f = JSON.parse(fs.readFileSync(path.join(this.p(D.projects), id, "project.json"), "utf8")).folder || ""; } catch {}
        if (!f) continue; const rel = path.relative(f, path.resolve(target));
        if (!(rel.startsWith("..") || path.isAbsolute(rel))) return target;
      }
    } catch {}
    throw new Error("작업 폴더 밖의 경로입니다");
  }

  ensure(starterDir) {
    const fresh = !exists(this.p(D.presets));
    for (const d of [[D.presets, D.genres], [D.presets, D.styles], [D.presets, D.ppt], [D.projects]]) mk(this.p(...d));
    if (fresh && starterDir && exists(path.join(starterDir, D.presets))) {
      fs.cpSync(path.join(starterDir, D.presets), this.p(D.presets), { recursive: true });
    }
  }

  // ---------- presets ----------
  listGenres() {
    return listFiles(this.p(D.presets, D.genres), /\.md$/i).map((f) => ({ name: path.basename(f, ".md"), text: fs.readFileSync(f, "utf8") }));
  }
  saveGenre(name, text) {
    const n = safeName(name);
    if (!n) throw new Error("이름을 입력하세요");
    fs.writeFileSync(this.p(D.presets, D.genres, n + ".md"), text, "utf8");
    return n;
  }
  listStyles() {
    try { for (const e of fs.readdirSync(this.p(D.presets, D.styles), { withFileTypes: true })) if (e.isDirectory()) EN.migrate(this.p(D.presets, D.styles, e.name)); } catch {}
    const base = this.p(D.presets, D.styles);
    if (!exists(base)) return [];
    return fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => {
      const dir = path.join(base, d.name);
      const md = path.join(dir, "style.md");
      return { name: d.name, text: exists(md) ? fs.readFileSync(md, "utf8") : "", refs: listFiles(path.join(dir, D.refs), IMG).map(fileInfo) };
    });
  }
  saveStyle(name, text) {
    const n = safeName(name);
    if (!n) throw new Error("이름을 입력하세요");
    mk(this.p(D.presets, D.styles, n, D.refs));
    fs.writeFileSync(this.p(D.presets, D.styles, n, "style.md"), text, "utf8");
    return n;
  }
  addStyleRefs(name, files) { return this.copyInto(this.p(D.presets, D.styles, safeName(name), D.refs), files, IMG); }
  listTemplates() {
    const base = this.p(D.presets, D.ppt);
    if (!exists(base)) return [];
    return fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory() && exists(path.join(base, d.name, "template.pptx"))).map((d) => d.name);
  }
  templatePath(name) { return this.p(D.presets, D.ppt, safeName(name), "template.pptx"); }

  copyInto(dir, files, re) {
    mk(dir);
    const added = [];
    for (const src of files || []) {
      if (!re.test(src) || !exists(src)) continue;
      let dest = path.join(dir, path.basename(src));
      for (let i = 2; exists(dest); i++) dest = path.join(dir, path.basename(src, path.extname(src)) + "_" + i + path.extname(src));
      fs.copyFileSync(src, dest);
      added.push(dest);
    }
    return added;
  }
  removeFile(target) {
    this.inside(target);
    if (exists(target)) fs.rmSync(target);
  }

  // ---------- projects ----------
  localDir(id) { return this.p(D.projects, safeName(id)); }
  projDir(id) {
    const l = this.localDir(id), t = this.teamBase();
    if (exists(l) || !t) return EN.migrate(l);
    const s = path.join(t, safeName(id));
    return exists(s) ? EN.migrate(s) : l; // 예전 한글 폴더 이름은 처음 열 때 영문으로 옮긴다
  }

  listProjects() {
    const seen = new Set(), out = [];
    for (const [base, shared] of [[this.p(D.projects), false], [this.teamBase(), true]]) {
      if (!base || !exists(base)) continue;
      let ents = []; try { ents = fs.readdirSync(base, { withFileTypes: true }); } catch { continue; }
      for (const d of ents) {
        if (!d.isDirectory() || d.name.startsWith("_") || seen.has(d.name)) continue;
        seen.add(d.name);
        const pr = this.readProjectMeta(d.name);
        let thumbs = []; try { thumbs = listFiles(path.join(base, d.name, D.concept), IMG); } catch {}
        out.push({ id: d.name, name: pr.name, genre: pr.genre, styles: pr.styles, status: pr.status, mode: pr.mode || "", method: pr.method || "", due: pr.due || "",
          visibility: pr.visibility === "team" ? "team" : "private", shared, sharedBy: pr.sharedBy || "", folder: pr.folder || "", thumb: thumbs.length ? fileInfo(thumbs[thumbs.length - 1]).url : "" });
      }
    }
    return out.sort((a, b) => b.id.localeCompare(a.id));
  }

  // 팀 공개: 프로젝트 폴더를 공유 폴더로 옮긴다 (같은 드라이브면 이름만 바꾸고, 아니면 복사 후 지운다)
  async moveProject(id, toTeam) {
    const t = this.teamBase();
    if (!t) throw new Error("팀 프로젝트 폴더가 정해지지 않았거나 열 수 없습니다. 설정 → 공유 폴더에서 정해 주세요.");
    const src = this.projDir(id), dst = toTeam ? path.join(t, safeName(id)) : this.localDir(id);
    if (src === dst) return dst;
    if (exists(dst)) throw new Error((toTeam ? "공유 폴더" : "내 작업 폴더") + "에 같은 이름의 프로젝트가 이미 있습니다: " + safeName(id));
    mk(path.dirname(dst));
    try { fs.renameSync(src, dst); return dst; }
    catch (e) {
      if (e.code === "EBUSY" || e.code === "EPERM" || e.code === "EACCES") throw new Error("프로젝트 폴더의 파일이 다른 프로그램에서 열려 있어 옮기지 못했습니다. 닫고 다시 해 주세요.");
      if (e.code !== "EXDEV") throw e;
    }
    await fs.promises.cp(src, dst, { recursive: true, errorOnExist: true, force: false });
    fs.rmSync(src, { recursive: true, force: true });
    return dst;
  }

  // ---------- 프로젝트 삭제: 바로 지우지 않고 프로젝트/_trash 으로 옮긴다 (되돌리기 가능) ----------
  trashDir(team) { return team ? path.join(this.teamBase(), "_trash") : this.p(D.projects, "_trash"); }
  trashProject(id) {
    const src = this.projDir(id), team = this.isShared(id);
    if (!id || id.startsWith("_") || !exists(src)) throw new Error("프로젝트를 찾지 못했습니다");
    const name = this.readProjectMeta(id).name;
    const t = new Date(), pad = (n) => String(n).padStart(2, "0");
    const stamp = String(t.getFullYear()).slice(2) + pad(t.getMonth() + 1) + pad(t.getDate()) + "_" + pad(t.getHours()) + pad(t.getMinutes()) + pad(t.getSeconds());
    mk(this.trashDir(team));
    const dst = path.join(this.trashDir(team), safeName(id) + "__삭제_" + stamp);
    try { fs.renameSync(src, dst); }
    catch (e) { if (e.code === "EBUSY" || e.code === "EPERM" || e.code === "EACCES") throw new Error("프로젝트 폴더의 파일이 다른 프로그램(탐색기·포토샵·애프터이펙트 등)에서 열려 있어 옮기지 못했습니다. 닫고 다시 해 주세요."); throw e; }
    try { fs.writeFileSync(path.join(dst, ".삭제정보.json"), JSON.stringify({ id, name, at: t.toISOString() })); } catch {}
    return { ok: true, id, name };
  }
  // 휴지통 key: 내 것은 폴더 이름, 공유 폴더 것은 앞에 "@"
  trashPath(key) {
    const k = String(key || ""), team = k.startsWith("@"), n = team ? k.slice(1) : k;
    if (!n || /[\\/]|^\.\.?$/.test(n) || (team && !this.teamBase())) throw new Error("휴지통에서 찾지 못했습니다");
    const src = path.join(this.trashDir(team), n);
    if (!exists(src)) throw new Error("휴지통에서 찾지 못했습니다");
    return { src, team };
  }
  listTrash() {
    const out = [];
    for (const team of [false, true]) {
      if (team && !this.teamBase()) continue;
      const base = this.trashDir(team); if (!exists(base)) continue;
      for (const d of fs.readdirSync(base, { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        let info = {}; try { info = JSON.parse(fs.readFileSync(path.join(base, d.name, ".삭제정보.json"), "utf8")); } catch {}
        const id = info.id || d.name.replace(/__삭제_\d{6}_\d{6}$/, "");
        out.push({ key: (team ? "@" : "") + d.name, id, name: info.name || id, at: info.at || "", shared: team });
      }
    }
    return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }
  restoreProject(key) {
    const { src, team } = this.trashPath(key);
    const it = this.listTrash().find((x) => x.key === key) || { id: key };
    const at = (id) => (team ? path.join(this.teamBase(), safeName(id)) : this.localDir(id));
    let id = it.id, n = 2;
    while (exists(this.localDir(id)) || (this.teamBase() && exists(path.join(this.teamBase(), safeName(id))))) id = it.id + "_복원" + (n > 2 ? n - 1 : ""), n++;
    fs.renameSync(src, at(id));
    try { fs.unlinkSync(path.join(at(id), ".삭제정보.json")); } catch {}
    return { ok: true, id };
  }
  purgeProject(key) {
    const { src } = this.trashPath(key);
    fs.rmSync(src, { recursive: true, force: true });
    return { ok: true };
  }

  readProjectMeta(id) {
    const dir = this.projDir(id);
    const def = { name: id, genre: "", styles: [], purpose: "", seconds: 30, ratio: "16:9", resolution: "2K", intent: "", must: "", avoid: "", status: "작업 설명 작성됨", imageTool: "", videoTool: "" };
    const j = readJson(path.join(dir, "project.json"), null);
    if (j) return Object.assign(def, j);
    // Projects created through the Claude workflow only have brief.md: read what we can from it
    const md = path.join(dir, "brief.md");
    if (exists(md)) {
      const text = fs.readFileSync(md, "utf8");
      const title = text.match(/^#\s+(.+)$/m);
      if (title) def.name = title[1].trim();
      const get = (label) => { const m = text.match(new RegExp("^- " + label + "\\s*:\\s*(.*)$", "m")); return m ? m[1].trim() : ""; };
      def.genre = get("장르"); def.styles = get("스타일").split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
      def.purpose = get("용도"); def.seconds = parseInt(get("길이"), 10) || 30; def.ratio = get("화면 비율") || "16:9";
      def.intent = get("기획 의도·내용"); def.must = get("필수 요소"); def.avoid = get("피할 것"); def.status = get("상태") || def.status;
    }
    return def;
  }

  createProject(data) {
    const d = new Date();
    const stamp = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    if (!safeName(data.name)) throw new Error("프로젝트 이름을 입력하세요");
    const name = enName(data.name) || "project"; // 폴더 이름은 영문 (화면 이름은 data.name 그대로)
    let id = stamp + "_" + name;
    for (let n = 2; exists(this.projDir(id)) && n < 50; n++) id = stamp + "_" + name + "_" + n;
    if (exists(this.projDir(id)) || (this.teamBase() && exists(path.join(this.teamBase(), id)))) throw new Error("같은 이름의 프로젝트가 이미 있습니다");
    for (const sub of [D.materials, D.art, D.refs, D.concept, D.board, D.video]) mk(path.join(this.projDir(id), sub));
    this.saveProject(id, Object.assign({ status: "작업 설명 작성됨" }, data));
    return id;
  }

  saveProject(id, pr) {
    const dir = this.projDir(id);
    mk(dir);
    // 작업 폴더는 '폴더 연결'로만 바꾼다 — 화면이 예전 내용을 저장하면서 연결한 폴더를 지워 버리지 않게
    try { const old = readJson(path.join(dir, "project.json"), {}); if (old.editFolders && !pr.editFolders) pr = Object.assign({}, pr, { editFolders: old.editFolders }); if (old.folder && !pr.folder) pr = Object.assign({}, pr, { folder: old.folder }); } catch {}
    writeJson(path.join(dir, "project.json"), pr);
    // brief.md is kept in sync so the Claude workflow can read the same project
    const md = [
      "# " + pr.name, "- 상태: " + (pr.status || ""), "- 출력 유형: " + ({ image: "STILL 스틸", video: "MOTION 모션", stage3d: "PREVIZ 3D 프리비즈", edit: "EDIT 편집·후반", plan: "DOCS 기획 문서" }[pr.mode] || ""), "- 분야: " + (pr.field || pr.genre || ""), "- 마감일: " + (pr.due || ""), "- 장르: " + (pr.genre || ""), "- 스타일: " + (pr.styles || []).join(", "),
      "- 용도: " + (pr.purpose || ""), "- 길이: " + (pr.seconds || "") + "초", "- 화면 비율: " + (pr.ratio || ""),
      "- 기획 의도·내용: " + String(pr.intent || "").replace(/\r?\n/g, " "), "- 필수 요소: " + String(pr.must || "").replace(/\r?\n/g, " "),
      "- 피할 것: " + String(pr.avoid || "").replace(/\r?\n/g, " "),
      "- 참고 이미지 메모: " + (pr.refNotes ? Object.entries(pr.refNotes).map(([k, n]) => k + " — " + n).join(" / ") : ""),
      "- 이미지 도구: " + (pr.imageTool || "매번 묻기"), "- 영상 도구: " + (pr.videoTool || "매번 묻기"), "",
    ].join("\n");
    fs.writeFileSync(path.join(dir, "brief.md"), md, "utf8");
  }

  readProject(id) {
    const dir = this.projDir(id);
    if (!exists(dir)) throw new Error("프로젝트를 찾을 수 없습니다");
    const project = this.readProjectMeta(id);
    const refs = listFiles(path.join(dir, D.refs), IMG).map(fileInfo);
    const artworks = listFiles(path.join(dir, D.art), IMG).map(fileInfo);

    // concepts: concepts.json if present, otherwise every image already in the folder
    const cdir = path.join(dir, D.concept);
    let concepts = readJson(path.join(cdir, "concepts.json"), null);
    if (!concepts) concepts = listFiles(cdir, IMG).map((f) => ({ id: newId(), title: path.basename(f, path.extname(f)), prompt: "", file: path.basename(f), selected: false }));
    for (const c of concepts) c.image = c.file && exists(path.join(cdir, c.file)) ? fileInfo(path.join(cdir, c.file)) : null;

    const bdir = path.join(dir, D.board);
    const vdir = path.join(dir, D.video);
    const board = readJson(path.join(bdir, "storyboard.json"), null) || { title: project.name, subtitle: "", event: "", date: "", template: "", sections: [{ heading: "", program: "", description: "", cuts: [] }] };
    if (!board.sections || !board.sections.length) board.sections = [{ heading: "", program: "", description: "", cuts: [] }];
    for (const s of board.sections) {
      s.cuts = s.cuts || [];
      for (const c of s.cuts) {
        if (!c.id) c.id = newId();
        const ip = c.image ? path.resolve(bdir, c.image) : "";
        c.imageInfo = ip && exists(ip) ? fileInfo(ip) : null;
        const vp = c.video ? path.resolve(vdir, c.video) : "";
        c.videoInfo = vp && exists(vp) ? fileInfo(vp) : null;
      }
    }
    // performance materials and the production list worked out from them
    const materials = this.materialFiles(id).map((f) => Object.assign(fileInfo(f), require("./docs").describe(f)));
    const plan = readJson(path.join(dir, "worklist.json"), null) || { overview: {}, questions: [], items: [], memo: "" };
    for (const it of plan.items || []) if (!it.id) it.id = newId();
    return { id, dir, project, materials, plan, artworks, refs, concepts, board };
  }

  addProjectRefs(id, files) { return this.copyInto(path.join(this.projDir(id), D.refs), files, IMG); }
  addMaterials(id, files) { return this.copyInto(path.join(this.projDir(id), D.materials), files, /\.[a-z0-9]+$/i); }
  // 자료: 프로젝트의 00_source + 프로젝트에 지정한 작업 폴더(공유 폴더 등)의 파일 (하위 폴더 3단계, 최대 80개, 200MB 이하)
  materialFiles(id) {
    const own = listFiles(path.join(this.projDir(id), D.materials), /\.[a-z0-9]+$/i).filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
    const folder = this.readProjectMeta(id).folder;
    if (!folder || !exists(folder)) return own;
    const out = [], skip = /^(\.|~\$|thumbs\.db$|desktop\.ini$)/i;
    const walk = (dir, d) => {
      if (out.length >= 80 || d > 3) return;
      let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (out.length >= 80 || skip.test(e.name)) continue;
        const f = path.join(dir, e.name);
        if (e.isDirectory()) walk(f, d + 1);
        else if (/\.[a-z0-9]+$/i.test(e.name)) { try { if (fs.statSync(f).size < 200 * 1024 * 1024) out.push(f); } catch {} }
      }
    };
    walk(folder, 0);
    return own.concat(out);
  }
  setProjectFolder(id, folder) {
    const f = String(folder || "").trim().replace(/^"|"$/g, "");
    if (f && (!exists(f) || !fs.statSync(f).isDirectory())) throw new Error("폴더를 찾지 못했습니다: " + f);
    const pf = path.join(this.projDir(id), "project.json");
    const pj = readJson(pf, {}); pj.folder = f; writeJson(pf, pj);
    return pj;
  }
  savePlan(id, plan) {
    const f = path.join(this.projDir(id), "worklist.json");
    writeJson(f, plan);
    return f;
  }
  addArtworks(id, files) { return this.copyInto(path.join(this.projDir(id), D.art), files, IMG); }
  artworkFiles(id) { return listFiles(path.join(this.projDir(id), D.art), IMG); }
  // an artwork picked in the UI, checked to really be one of this project's artworks
  artworkPath(id, name) {
    const f = this.artworkFiles(id).find((x) => path.basename(x) === path.basename(String(name || "")));
    if (!f) throw new Error("artwork 파일을 찾을 수 없습니다: " + name);
    return f;
  }

  saveConcepts(id, concepts) {
    const cdir = path.join(this.projDir(id), D.concept);
    mk(cdir);
    writeJson(path.join(cdir, "concepts.json"), concepts.map(({ image, ...rest }) => rest));
  }

  saveBoard(id, board) {
    const bdir = path.join(this.projDir(id), D.board);
    mk(bdir);
    const clean = JSON.parse(JSON.stringify(board));
    for (const s of clean.sections) for (const c of s.cuts) { delete c.imageInfo; delete c.videoInfo; }
    writeJson(path.join(bdir, "storyboard.json"), clean);
    return path.join(bdir, "storyboard.json");
  }

  // Write a generated or imported file; an existing file with the same name is kept as *_prevN
  putFile(id, sub, name, data) {
    const dir = path.join(this.projDir(id), D[sub]);
    mk(dir);
    const dest = path.join(dir, name);
    if (exists(dest)) {
      const ext = path.extname(name), stem = path.basename(name, ext);
      let n = 1;
      while (exists(path.join(dir, stem + "_prev" + n + ext))) n++;
      fs.renameSync(dest, path.join(dir, stem + "_prev" + n + ext));
    }
    if (Buffer.isBuffer(data)) fs.writeFileSync(dest, data);
    else fs.copyFileSync(data, dest);
    return dest;
  }

  // Images attached to a generation, in priority order (tools only read the first few):
  // source artwork > approved concept (cuts only) > project refs > style refs
  generationRefs(id, kind) {
    const pr = this.readProjectMeta(id);
    const out = [];
    for (const f of this.artworkFiles(id)) out.push({ path: f, group: "원본 artwork" });
    if (kind === "cut") {
      const cdir = path.join(this.projDir(id), D.concept);
      const chosen = (readJson(path.join(cdir, "concepts.json"), []) || []).find((c) => c.selected && c.file);
      if (chosen && exists(path.join(cdir, chosen.file))) out.push({ path: path.join(cdir, chosen.file), group: "확정 시안" });
    }
    for (const f of listFiles(path.join(this.projDir(id), D.refs), IMG)) out.push({ path: f, group: "프로젝트 references" });
    for (const s of pr.styles || []) for (const f of listFiles(this.p(D.presets, D.styles, safeName(s), D.refs), IMG)) out.push({ path: f, group: "스타일: " + s });
    const seen = new Set();
    return out.filter((r) => (seen.has(r.path) ? false : seen.add(r.path))).map((r) => Object.assign(fileInfo(r.path), { group: r.group }));
  }

  presetTexts(id) {
    const pr = this.readProjectMeta(id);
    const genre = this.listGenres().find((g) => g.name === pr.genre);
    const styles = this.listStyles().filter((s) => (pr.styles || []).includes(s.name));
    return { project: pr, genreText: genre ? genre.text : "", styleText: styles.map((s) => s.text).join("\n\n") };
  }

  nextPptPath(id) {
    const bdir = path.join(this.projDir(id), D.board);
    mk(bdir);
    let n = 1;
    while (exists(path.join(bdir, "스토리보드_v" + n + ".pptx"))) n++;
    return path.join(bdir, "스토리보드_v" + n + ".pptx");
  }
}

module.exports = { Workspace, D, IMG, VID, newId, safeName, romanize, enName };
