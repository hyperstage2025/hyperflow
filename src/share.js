// ---------- 공유 폴더 (share) 색인 · 파일 찾기 · 프로젝트 작업 폴더 ----------
// 설정에 등록한 공유 폴더들을 PC에서 훑어 이름·경로·크기·날짜를 색인해 두고, 채팅의 "○○ 파일 찾아줘"에 답한다.
// 문서(docx·pptx·xlsx·hwpx·txt) 내용은 이름으로 부족할 때만 최근 문서 일부를 열어 본다.
const fs = require("fs");
const path = require("path");
const settings = require("./settings");
const platform = require("./platform");
const docs = require("./docs");

const IDX_FILE = platform.appDataDir("공유폴더_색인.json");
const MAX_FILES = 300000;
const SKIP_DIR = /^(\.|\$|node_modules$|__MACOSX$|System Volume Information$|\$RECYCLE\.BIN$|Adobe After Effects Auto-Save$|Adobe Premiere Pro Auto-Save$|Cache|Media Cache)/i;
const SKIP_FILE = /^(\.|~\$|thumbs\.db$|desktop\.ini$)/i;
const TYPE_WORDS = [
  [/(도면|캐드|cad|dwg)/i, /\.(dwg|dxf|pdf)$/i],
  [/(로고|logo|ci|bi)/i, /\.(ai|eps|svg|png|pdf|psd)$/i],
  [/(영상|비디오|동영상|클립|mp4|mov)/i, /\.(mp4|mov|avi|mkv|m4v|mxf|webm)$/i],
  [/(사진|이미지|그림|jpg|png)/i, /\.(jpe?g|png|webp|tiff?|heic|bmp|gif)$/i],
  [/(포토샵|psd)/i, /\.psd$/i],
  [/(일러|ai파일|일러스트)/i, /\.(ai|eps)$/i],
  [/(에펙|애프터|aep|after ?effects)/i, /\.aep$/i],
  [/(프리미어|prproj)/i, /\.prproj$/i],
  [/(ppt|피피티|발표|프레젠테이션|슬라이드)/i, /\.(pptx?|key|pdf)$/i],
  [/(엑셀|xlsx|표|견적|예산)/i, /\.(xlsx?|csv)$/i],
  [/(한글|hwp|기획서|문서|워드|docx|대본|큐시트|시나리오|계약)/i, /\.(hwpx?|docx?|pdf|txt|md)$/i],
  [/(음악|음원|mp3|wav|bgm|사운드)/i, /\.(mp3|wav|aif+|m4a|flac)$/i],
  [/(폰트|글꼴)/i, /\.(otf|ttf|ttc|woff2?)$/i],
];
const STOP = /^(찾아|찾아줘|찾아줄래|찾아봐|좀|줘|주세요|파일|자료|폴더|문서|share|쉐어|공유|공유폴더|에서|있는|어디|어딨어|있어|있니|검색|해줘|그|그거|것|거|최근|요즘|어제|오늘|지난주|이번|이번주|달|이번달|지난달|올해|작년|에|의|을|를|이|가|은|는|으로|로|랑|하고|좀|혹시|중에|안에|모두|전부)$/;

let idx = null, building = null;
const roots = () => (settings.publicView().shareRoots || []).filter((r) => { try { return fs.statSync(r).isDirectory(); } catch { return false; } });
const loadIdx = () => { if (idx) return idx; try { idx = JSON.parse(fs.readFileSync(IDX_FILE, "utf8")); } catch { idx = null; } return idx; };
const human = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + "GB" : n > 1e6 ? (n / 1e6).toFixed(1) + "MB" : n > 1e3 ? Math.round(n / 1e3) + "KB" : n + "B");
const day = (ms) => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

async function build(progress) {
  if (building) return building;
  building = (async () => {
    const rs = roots(), files = [];
    let dirs = 0, lastTick = Date.now();
    for (const r of rs) {
      const stack = [r];
      while (stack.length && files.length < MAX_FILES) {
        const dir = stack.pop(); dirs++;
        let ents = [];
        try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
        for (const e of ents) {
          const f = path.join(dir, e.name);
          if (e.isDirectory()) { if (!SKIP_DIR.test(e.name)) stack.push(f); continue; }
          if (!e.isFile() || SKIP_FILE.test(e.name)) continue;
          let st; try { st = await fs.promises.stat(f); } catch { continue; }
          files.push([path.relative(r, f), rs.indexOf(r), st.size, Math.floor(st.mtimeMs)]);
        }
        if (progress && Date.now() - lastTick > 1500) { lastTick = Date.now(); progress("공유 폴더를 훑는 중… 파일 " + files.length.toLocaleString() + "개"); }
      }
    }
    idx = { at: Date.now(), roots: rs, files, dirs, cut: files.length >= MAX_FILES };
    try { fs.writeFileSync(IDX_FILE, JSON.stringify(idx)); } catch {}
    return idx;
  })().finally(() => { building = null; });
  return building;
}

function dateRange(t) {
  const now = new Date(), d0 = (y, m, dd) => new Date(y, m, dd).getTime(), Y = now.getFullYear(), M = now.getMonth(), D = now.getDate();
  if (/오늘/.test(t)) return [d0(Y, M, D), Infinity];
  if (/어제/.test(t)) return [d0(Y, M, D - 1), d0(Y, M, D)];
  if (/이번\s*주/.test(t)) return [d0(Y, M, D - ((now.getDay() + 6) % 7)), Infinity];
  if (/지난\s*주/.test(t)) { const s = d0(Y, M, D - ((now.getDay() + 6) % 7) - 7); return [s, s + 7 * 864e5]; }
  if (/이번\s*달/.test(t)) return [d0(Y, M, 1), Infinity];
  if (/지난\s*달/.test(t)) return [d0(Y, M - 1, 1), d0(Y, M, 1)];
  if (/(올해|금년)/.test(t)) return [d0(Y, 0, 1), Infinity];
  if (/작년/.test(t)) return [d0(Y - 1, 0, 1), d0(Y, 0, 1)];
  const y = /(20\d\d)\s*년?/.exec(t); if (y) return [d0(+y[1], 0, 1), d0(+y[1] + 1, 0, 1)];
  if (/(최근|요즘)/.test(t)) return [Date.now() - 30 * 864e5, Infinity];
  return null;
}

function tokens(t) {
  return t.replace(/["'“”‘’`()[\]{}.,!?~]/g, " ").split(/\s+/).map((w) => w.replace(/(에서|에|의|을|를|이랑|랑|하고|으로|로|이|가|은|는|도|만)$/, "")).filter((w) => w && w.length > 0 && !STOP.test(w));
}

async function find(text, progress) {
  if (!roots().length) return { files: [], summary: "아직 공유 폴더가 연결되어 있지 않아요. 설정 → 공유 폴더에서 share 폴더를 추가해 주세요.", noRoots: true };
  let I = loadIdx();
  if (!I || Date.now() - I.at > 6 * 3600e3 || JSON.stringify(I.roots) !== JSON.stringify(roots())) I = await build(progress);
  const t = String(text || "");
  const types = TYPE_WORDS.filter(([w]) => w.test(t)).map(([, re]) => re);
  const range = dateRange(t);
  const words = tokens(t).filter((w) => !TYPE_WORDS.some(([re]) => re.test(w) && w.length <= 4));
  const scored = [];
  for (const [rel, ri, size, mt] of I.files) {
    if (range && (mt < range[0] || mt >= range[1])) continue;
    const name = path.basename(rel), low = rel.toLowerCase(), nl = name.toLowerCase();
    let sc = 0;
    for (const w of words) { const lw = w.toLowerCase(); if (nl.includes(lw)) sc += 10; else if (low.includes(lw)) sc += 4; else sc -= 3; }
    if (types.length) { if (types.some((re) => re.test(name))) sc += 6; else sc -= 8; }
    if (!words.length && !types.length && !range) continue;
    if (sc <= 0 && words.length) continue;
    sc += Math.max(0, 3 - (Date.now() - mt) / (90 * 864e5)); // 최근 것 조금 위로
    scored.push([sc, rel, ri, size, mt]);
  }
  scored.sort((a, b) => b[0] - a[0] || b[4] - a[4]);
  let top = scored.slice(0, 30);
  let byContent = false;
  // 이름으로 거의 못 찾았으면 최근 문서 내용을 열어 본다 (최대 120개)
  if (top.length < 3 && words.length) {
    const cand = I.files.filter(([rel]) => /\.(docx|pptx|xlsx|hwpx|txt|md|csv)$/i.test(rel)).sort((a, b) => b[3] - a[3]).slice(0, 120);
    for (const [rel, ri, size, mt] of cand) {
      if (size > 25 * 1024 * 1024) continue;
      let r = null; try { r = docs.extract(path.join(I.roots[ri], rel)); } catch {}
      const tx = r && r.text ? r.text.toLowerCase() : "";
      const hit = words.filter((w) => tx.includes(w.toLowerCase())).length;
      if (hit && hit >= Math.ceil(words.length / 2)) { top.push([hit * 5, rel, ri, size, mt]); byContent = true; }
      if (top.length >= 15) break;
    }
  }
  const files = top.slice(0, 15).map(([, rel, ri, size, mt]) => ({ name: path.basename(rel), rel, path: path.join(I.roots[ri], rel), size: human(size), mtime: day(mt) }));
  const summary = files.length
    ? "공유 폴더에서 " + (scored.length > files.length ? scored.length + "개 중 맞는 순서로 " : "") + files.length + "개를 찾았어요" + (byContent ? " (문서 내용까지 찾아봄)" : "") + "."
    : "공유 폴더에서 맞는 파일을 찾지 못했어요. 파일 이름에 들어갈 만한 낱말로 다시 말해 주세요. (색인 " + I.files.length.toLocaleString() + "개 · " + new Date(I.at).toLocaleString("ko-KR") + ")";
  return { files, summary };
}

// 공유 폴더·프로젝트 작업 폴더 안의 파일만 열 수 있다
function allowed(p, workspace) {
  const f = path.resolve(String(p || ""));
  const ok = (r) => { const R = path.resolve(r); return f === R || f.startsWith(R + path.sep); };
  if (roots().some(ok)) return f;
  try { if (workspace && ok(workspace().root)) return f; } catch {}
  throw new Error("공유 폴더 밖의 파일은 열 수 없어요.");
}

module.exports = function ({ handle, workspace, progress }) {
  handle("share:status", () => { const I = loadIdx(); return { roots: settings.publicView().shareRoots || [], ok: roots(), indexed: I ? { at: I.at, files: I.files.length, cut: I.cut } : null, building: !!building }; });
  handle("share:addRoot", ({ path: p }) => {
    const f = String(p || "").trim().replace(/^"|"$/g, "");
    if (!f) throw new Error("폴더 경로를 넣어 주세요.");
    try { if (!fs.statSync(f).isDirectory()) throw 0; } catch { throw new Error("폴더를 찾지 못했어요: " + f); }
    const rs = settings.publicView().shareRoots || [];
    if (!rs.includes(f)) settings.update({ shareRoots: rs.concat([f]) });
    idx = null; build(progress).catch(() => {});
    return settings.publicView().shareRoots;
  });
  handle("share:removeRoot", ({ path: p }) => { settings.update({ shareRoots: (settings.publicView().shareRoots || []).filter((r) => r !== p) }); idx = null; return settings.publicView().shareRoots; });
  handle("share:reindex", async () => { const I = await build(progress); return { at: I.at, files: I.files.length, cut: I.cut }; });
  handle("share:find", ({ text }) => find(text, progress));
  handle("share:open", ({ path: p }) => platform.openPath(allowed(p, workspace)));
  handle("share:reveal", ({ path: p }) => platform.revealPath(allowed(p, workspace)));
  handle("project:setFolder", ({ id, folder }) => workspace().setProjectFolder(id, folder));
  handle("project:openFolder", ({ id }) => { const f = workspace().readProjectMeta(id).folder; if (!f || !fs.existsSync(f)) throw new Error("작업 폴더가 연결되어 있지 않거나 지금 찾을 수 없어요."); return platform.openPath(f); });
  // 시작할 때 색인이 오래됐으면 뒤에서 새로 만든다
  setTimeout(() => { const I = loadIdx(); if (roots().length && (!I || Date.now() - I.at > 6 * 3600e3)) build().catch(() => {}); }, 20000).unref();
};
