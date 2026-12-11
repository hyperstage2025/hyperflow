// 프로젝트 폴더·파일 영문 이름 (2026-12-11) — 예전 한글 이름 프로젝트는 열 때 한 번 자동으로 옮긴다
// 이름표: [예전 한글, 새 영문] — 긴 것부터 (03_영상_A컷 이 03_영상 보다 먼저)
const fs = require("fs");
const path = require("path");
const DIRS = [
  ["00_자료·레퍼런스", "00_source_references"], ["03_영상_A컷", "03_video_A"], ["02_이미지_A컷", "02_image_A"],
  ["00_자료", "00_source"], ["00_기획", "00_plan"], ["01_기획", "01_plan"], ["01_시안", "01_concept"], ["02_스토리보드", "02_storyboard"],
  ["03_영상", "03_video"], ["04_생성", "04_generate"], ["04_편집", "04_edit"], ["05_편집", "05_edit"], ["05_납품", "05_delivery"], ["06_무대3D", "06_stage3d"],
  ["아트워크", "artwork"], ["레퍼런스", "references"], ["자료이미지", "doc_images"], ["_진단", "_diagnostics"], ["_휴지통", "_trash"], ["_검수", "_review"],
];
const FILES = [
  ["콘티.json", "conti.json"], ["제작리스트.json", "worklist.json"], ["목록.json", "index.json"], ["점검_최근.json", "check_latest.json"],
  ["작업지시.json", "orders.json"], ["자료확인.json", "source_check.json"], ["생성리스트.json", "genlist.json"], ["레이어계획.json", "layer_plan.json"],
  ["디렉팅.json", "directing.json"], ["스타일바이블.json", "style_bible.json"], ["기획안_비교.json", "plan_compare.json"], ["페이퍼설정.json", "paper_settings.json"],
  ["영상리스트.json", "video_list.json"], ["무대3D.json", "stage3d.json"], ["대화기록.json", "chat_log.json"], ["폴더 안내.txt", "README.txt"],
];
const done = new Set();
// 글 안의 예전 경로(상대·절대)도 새 이름으로 — JSON 기록 속 "레퍼런스/a.jpg", "…\\04_생성\\…" 같은 것
function fixText(s) {
  let o = s;
  for (const [a, b] of FILES) o = o.split(a).join(b);
  for (const [a, b] of DIRS) {
    // 폴더 이름으로 쓰인 곳만 (앞이 경로 구분자·따옴표·시작, 뒤가 경로 구분자·따옴표·끝)
    o = o.replace(new RegExp("(^|[\\\\/\"'])" + a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?=$|[\\\\/\"'])", "g"), "$1" + b);
  }
  return o;
}
function walk(dir, depth, fn) {
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) { const p = path.join(dir, e.name); fn(p, e); if (e.isDirectory() && depth > 0) walk(p, depth - 1, fn); }
}
function renameIn(dir) {
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    const map = e.isDirectory() ? DIRS : FILES, hit = map.find(([a]) => a === e.name);
    let p = path.join(dir, e.name);
    if (hit) {
      const q = path.join(dir, hit[1]);
      try {
        if (!fs.existsSync(q)) { fs.renameSync(p, q); p = q; }
        else if (e.isDirectory()) { for (const f of fs.readdirSync(p)) { const s = path.join(p, f), t = path.join(q, f); if (!fs.existsSync(t)) fs.renameSync(s, t); } try { fs.rmdirSync(p); } catch {} p = q; }
      } catch {}
    }
    if (e.isDirectory()) renameIn(p);
  }
}
// 프로젝트 폴더 하나를 영문 구조로 (이미 했으면 건너뜀) — 실패해도 앱은 그대로 동작
function migrate(dir) {
  if (!dir || done.has(dir)) return dir; done.add(dir);
  try {
    if (!fs.existsSync(dir)) return dir;
    const mark = path.join(dir, ".en1");
    if (fs.existsSync(mark)) return dir;
    renameIn(dir);
    walk(dir, 4, (p, e) => { if (e.isFile() && /\.(json|md|txt)$/i.test(e.name)) { try { const s = fs.readFileSync(p, "utf8"), t = fixText(s); if (t !== s) fs.writeFileSync(p, t, "utf8"); } catch {} } });
    fs.writeFileSync(mark, "1");
  } catch {}
  return dir;
}
module.exports = { migrate, fixText, DIRS, FILES };
