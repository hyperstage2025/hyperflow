// 저장 공간 정리 — 작업하다 보면 PC에 쌓이는 것들을 한 화면에서 보고 지운다.
//   임시 파일 · 휴지통(이미지·영상) · 진단 기록 · 오래된 후보(좋음·채택 아닌 것) · 브라우저 캐시(로그인은 그대로)
// 지우지 않는 것: 채택 컷(01_concept) · 채택/좋음 영상 · 05_edit · 자료·references · Flow 로그인(쿠키)
const fs = require("fs");
const path = require("path");
const os = require("os");

function sizeOf(p) {
  let n = 0;
  try {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) return 0;
    if (!st.isDirectory()) return st.size;
    for (const f of fs.readdirSync(p)) n += sizeOf(path.join(p, f));
  } catch {}
  return n;
}
const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); return true; } catch { return false; } };
const human = (b) => b >= 1 << 30 ? (b / (1 << 30)).toFixed(1) + "GB" : b >= 1 << 20 ? Math.round(b / (1 << 20)) + "MB" : b >= 1024 ? Math.round(b / 1024) + "KB" : b + "B";

module.exports = function ({ handle, workspace, invoke, progress }) {
  const TMP_RE = /^(hyperstudio|hs-|hfcut-|hf-sheet-|hf-plan-|hyperstudio-planner-rules-)/;
  const OLD_DAYS = 30;

  function tmpItems() {
    const d = os.tmpdir(), out = [], hour = Date.now() - 3600000;
    try { for (const f of fs.readdirSync(d)) if (TMP_RE.test(f)) { const p = path.join(d, f); try { if (fs.statSync(p).mtimeMs < hour) out.push(p); } catch {} } } catch {}
    return out;
  }
  function cacheItems() {
    const base = require("./platform").appDataDir("flow-browser"), out = [];
    // 캐시만 (쿠키·로그인 정보가 있는 파일은 건드리지 않는다)
    const sub = ["Cache", "Code Cache", "GPUCache", path.join("Service Worker", "CacheStorage"), path.join("Service Worker", "ScriptCache"), "DawnCache", "DawnGraphiteCache", "DawnWebGPUCache"];
    const profiles = ["Default"].concat((() => { try { return fs.readdirSync(base).filter((f) => /^Profile \d+$/.test(f)); } catch { return []; } })());
    for (const pr of profiles) for (const s of sub) { const p = path.join(base, pr, s); if (fs.existsSync(p)) out.push(p); }
    for (const s of ["GrShaderCache", "ShaderCache", "component_crx_cache"]) { const p = path.join(base, s); if (fs.existsSync(p)) out.push(p); }
    return out;
  }
  async function projItems() {
    const ws = workspace(), out = { trash: [], diag: [], old: [] };
    let list = []; try { list = ws.listProjects(); } catch {}
    const limit = Date.now() - OLD_DAYS * 86400000;
    for (const p of list) {
      const dir = ws.projDir(p.id);
      for (const t of [path.join(dir, "04_generate", "_trash"), path.join(dir, "03_video", "_trash")]) if (fs.existsSync(t)) out.trash.push({ id: p.id, name: p.name, path: t });
      const dg = path.join(dir, "04_generate", "_diagnostics"); if (fs.existsSync(dg)) out.diag.push({ id: p.id, name: p.name, path: dg });
      try {
        const g = await invoke("gen:read", { id: p.id });
        const picks = [];
        for (const it of g.items || []) for (const r of it.results || []) {
          if (r.liked || r.aFile || r.hearted || !r.file) continue;
          const f = path.join(dir, "04_generate", r.file);
          try { if (fs.statSync(f).mtimeMs < limit) picks.push({ itemId: it.id, mediaId: r.mediaId, file: f }); } catch {}
        }
        if (picks.length) out.old.push({ id: p.id, name: p.name, picks });
      } catch {}
    }
    return out;
  }

  // 켤 때마다 하루 지난 임시 파일은 조용히 지운다 (쌓이지 않게)
  setTimeout(() => { const day = Date.now() - 86400000; for (const p of tmpItems()) { try { if (fs.statSync(p).mtimeMs < day) rm(p); } catch {} } }, 90000).unref();

  // 켤 때: 작업 브라우저 캐시가 400MB를 넘으면 (Flow 창이 꺼져 있을 때) 자동으로 비운다 — 로그인·쿠키는 그대로
  setTimeout(async () => {
    try {
      const st = await invoke("flow:status", {}).catch(() => null); if (st && (st.running || st.busy)) return;
      const items = cacheItems(), total = items.reduce((n, p) => n + sizeOf(p), 0);
      if (total > 400 * 1024 * 1024) { for (const p of items) rm(p); progress && progress({ type: "storage", log: "작업 브라우저 캐시 " + human(total) + "를 정리했어요." }); }
    } catch {}
  }, 25000).unref();

  handle("storage:scan", async () => {
    const tmp = tmpItems(), cache = cacheItems(), pj = await projItems();
    const cats = [
      { key: "tmp", title: "임시 파일", desc: "생성·업로드·편집 중에 잠깐 쓰고 남은 파일", size: tmp.reduce((n, p) => n + sizeOf(p), 0), count: tmp.length, on: true },
      { key: "trash", title: "휴지통 (이미지·영상)", desc: "삭제해서 휴지통에 옮겨 둔 것 — 비우면 되돌릴 수 없어요", size: pj.trash.reduce((n, x) => n + sizeOf(x.path), 0), count: pj.trash.length, on: true, projects: [...new Set(pj.trash.map((x) => x.name))] },
      { key: "diag", title: "오류 진단 기록", desc: "생성이 실패했을 때 남긴 화면 캡처·기록", size: pj.diag.reduce((n, x) => n + sizeOf(x.path), 0), count: pj.diag.length, on: true },
      { key: "cache", title: "작업 브라우저 캐시", desc: "Flow 창이 쌓아 둔 캐시 — 로그인은 그대로 남아요 (Flow 창이 닫혀 있을 때만)", size: cache.reduce((n, p) => n + sizeOf(p), 0), count: cache.length, on: true },
      { key: "old", title: OLD_DAYS + "일 지난 후보 이미지", desc: "좋음·채택을 누르지 않은 오래된 후보 — 휴지통으로 옮겨요", size: pj.old.reduce((n, x) => n + x.picks.reduce((m, r) => m + sizeOf(r.file), 0), 0), count: pj.old.reduce((n, x) => n + x.picks.length, 0), on: false },
    ];
    for (const c of cats) c.human = human(c.size);
    return { cats, total: human(cats.reduce((n, c) => n + c.size, 0)) };
  });

  handle("storage:clean", async ({ keys }) => {
    keys = new Set(keys || []);
    let freed = 0; const notes = [];
    if (keys.has("old")) {
      const pj = await projItems();
      for (const x of pj.old) { try { await invoke("gen:trash", { id: x.id, picks: x.picks.map((r) => ({ itemId: r.itemId, mediaId: r.mediaId })) }); } catch (e) { notes.push(x.name + ": " + (e.message || e)); } }
    }
    if (keys.has("tmp")) for (const p of tmpItems()) { const s = sizeOf(p); if (rm(p)) freed += s; }
    if (keys.has("diag")) for (const x of (await projItems()).diag) { const s = sizeOf(x.path); if (rm(x.path)) freed += s; }
    if (keys.has("trash")) {
      for (const x of (await projItems()).trash) {
        const s = sizeOf(x.path);
        if (/04_generate/.test(x.path)) { try { await invoke("gen:trashEmpty", { id: x.id }); } catch {} }
        rm(x.path); freed += s;
      }
    }
    if (keys.has("cache")) {
      let running = false;
      try { const st = await invoke("flow:status", {}); running = !!(st && (st.running || st.busy)); } catch {}
      if (running) notes.push("Flow 창이 열려 있어서 브라우저 캐시는 건너뛰었어요. Flow 창을 닫고 다시 정리해 주세요.");
      else for (const p of cacheItems()) { const s = sizeOf(p); if (rm(p)) freed += s; }
      try { await new Promise((r) => { process.emit("hs-clear-cache", r); setTimeout(r, 3000); }); } catch {}
    }
    return { freed: human(freed), notes };
  });
};
