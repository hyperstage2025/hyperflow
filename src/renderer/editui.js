/* 편집 방식 — AI 영상 그대로 / 레이어 분리 → 포토샵 / 레이어 분리 → 애프터 이펙트 / 프리미어로 길게 */
/* global S, ACT, $, esc, ico, btn, call, busy, toast, render, saveProject, METHODS */
const ED = { pid: null, st: null, loading: false, sel: new Set(), psdSel: new Set(), order: null };
async function edLoad(force) {
  if (!S.cur || ED.loading) return;
  if (!force && ED.pid === S.cur.id && ED.st) return;
  ED.loading = true;
  try { ED.st = await call("edit:status", { id: S.cur.id }); ED.pid = S.cur.id; ED.order = null; } catch { ED.st = { sources: [], outputs: [] }; }
  ED.loading = false;
  if (S.tab === "edit") render();
}
const appPill = (a, name) => (a ? '<span class="pill ok">' + esc(a.name) + "</span>" : '<span class="pill warn">' + name + " 없음</span>");

// ---------- 해상도·길이·프레임: 누르면 아래로 펼쳐지는 선택 버튼 (직접 입력은 Custom) ----------
const OF_PRESET = {
  size: ["1920x1080", "1080x1920", "1080x1080", "3840x2160", "2160x3840", "2560x1080"],
  still: [3, 4, 5, 6, 8, 10, 15], video: [5, 6, 8, 10, 15], aeSec: [5, 8, 10, 15, 20, 30], fps: [24, 25, 29.97, 30, 60],
};
const OF_UNIT = { size: "", still: "초", video: "초", aeSec: "초", fps: "fps" };
const sizeName = (v) => ({ "1920x1080": "FHD 16:9", "1080x1920": "세로 9:16", "1080x1080": "정사각 1:1", "3840x2160": "4K 16:9", "2160x3840": "4K 세로", "2560x1080": "와이드 21:9" }[String(v)] || "");
function edOpts() {
  const d = (ED.st && ED.st.defaults) || { size: "1920x1080", still: 5, video: 8, fps: 30 };
  const saved = (S.cur.project && S.cur.project.editOpts) || {};
  if (!ED.opts || ED.opts.pid !== S.cur.id) ED.opts = Object.assign({ pid: S.cur.id, size: d.size, still: d.still, video: d.video, aeSec: d.still, fps: d.fps }, saved);
  return ED.opts;
}
function ofField(k, label) {
  const o = edOpts(), v = o[k], d = (ED.st && ED.st.defaults) || {};
  const shown = k === "size" ? String(v).replace("x", " × ") + (sizeName(v) ? " · " + sizeName(v) : "") : v + (OF_UNIT[k] ? " " + OF_UNIT[k] : "");
  return '<div class="of' + (ED.ofOpen === k ? " open" : "") + '"><span class="ofl">' + label + '</span><button class="ofv" data-act="ofOpen" data-k="' + k + '">' + esc(shown) + (k === "size" && String(v) === String(d.size) ? '<em>처음 설정</em>' : "") + ico("down") + "</button></div>";
}
function ofPanel() {
  const k = ED.ofOpen; if (!k) return "";
  const o = edOpts(), d = (ED.st && ED.st.defaults) || {};
  const list = [...new Set([].concat(k === "size" ? [d.size] : k === "still" || k === "aeSec" ? [d.still] : k === "video" ? [d.video] : [d.fps], OF_PRESET[k]).filter((x) => x != null).map(String))];
  const chip = (x) => '<button class="ofc' + (String(o[k]) === x ? " on" : "") + '" data-act="ofPick" data-k="' + k + '" data-v="' + esc(x) + '"><b>' + esc(k === "size" ? x.replace("x", " × ") : x + " " + OF_UNIT[k]) + "</b>" + (k === "size" && sizeName(x) ? "<span>" + sizeName(x) + "</span>" : "") + ((k === "size" ? x === String(d.size) : (k === "fps" ? x === String(d.fps) : x === String(k === "video" ? d.video : d.still))) ? "<span>처음 설정</span>" : "") + "</button>";
  return '<div class="ofpanel">' + list.map(chip).join("") +
    (ED.ofCustom ? '<span class="ofcus">' + (k === "size" ? sizeInput("ofSz", o[k]) : '<input id="ofIn" type="text" inputmode="numeric" value="' + esc(o[k]) + '" placeholder="숫자">') + btn("적용", "ofCustomOk", { cls: "small primary", data: { k } }) + "</span>" : '<button class="ofc ghost" data-act="ofCustom">Custom</button>') + "</div>";
}

window.tabEdit = function () {
  if (ED.pid !== S.cur.id || !ED.st) { edLoad(); return '<div class="card muted">편집 재료를 불러오는 중…</div>'; }
  const st = ED.st, p = S.cur.project, method = METHODS[p.method] ? p.method : "ai";
  const cards = Object.entries(METHODS).map(([k, x]) => '<button class="edm' + (k === method ? " on" : "") + '" data-act="edMethod" data-k="' + k + '"><b>' + esc(x.label) + "</b><em>" + esc(x.desc) + "</em>" +
    (k === "ps" ? appPill(st.ps, "포토샵") : k === "ae" ? appPill(st.ae, "애프터 이펙트") : k === "premiere" ? appPill(st.pr, "프리미어") : '<span class="pill">Veo 3.1 Lite</span>') + "</button>").join("");
  const imgs = st.sources.filter((x) => x.kind === "image"), vids = st.sources.filter((x) => x.kind === "video");
  let panel = "";
  if (method === "ai") {
    panel = '<div class="card"><b>AI 영상 그대로</b><p class="muted">채택 컷을 시작 컷으로 만든 영상을 그대로 써요. 손으로 고칠 곳이 많다면 아래 다른 방식을 골라 주세요.</p>' +
      btn("영상 만들기로", "sugGo", { cls: "primary", data: { go: "acuts", k: "_" } }) + "</div>";
  } else if (method === "ps") {
    const list = imgs.length ? '<div class="edgrid">' + imgs.map((x) => '<label class="edpick' + (ED.sel.has(x.key) ? " on" : "") + '"><input type="checkbox" class="edSel" data-k="' + esc(x.key) + '"' + (ED.sel.has(x.key) ? " checked" : "") + '><img src="' + esc(x.url) + '" alt="">' + (x.imported ? '<em class="edimptag">가져온 것</em>' + (x.imported === "f" ? '<button class="edx" data-act="edUnimp" data-k="' + esc(x.key) + '" title="빼기">×</button>' : "") : "") + ((x.layers || []).length ? '<em class="nb3tag">NB3 레이어 ' + x.layers.length + "</em>" : "") + '<span>' + esc(x.scene) + "</span></label>").join("") + "</div>" : '<p class="muted">아직 채택 이미지가 없어요. 고르기에서 채택 컷을 먼저 정해 주세요.</p>';
    panel = '<div class="card"><div class="row spread"><b>채택 컷 → 레이어 PSD</b><span class="muted">' + ED.sel.size + "장 고름</span></div>" +
      '<p class="muted">포토샵이 열려 장마다 <b>피사체(레이어 마스크) · 배경(빈 자리 채움) · 원본(숨김)</b> 레이어로 나눠 저장해요. 픽셀을 잘라내지 않고 마스크라서, 잘못 잘린 곳은 마스크로 바로 고치면 돼요. <b>NB3 레이어</b> 표시가 있는 컷은 Flow(Nano Banana 3)로 뽑은 물체 컷을 그대로 레이어로 넣어 더 정확해요 — 고르기 화면 › 이미지 크게 보기 › NB3 편집 › 투명 컷 추출로 만들 수 있어요.</p>' + list +
      '<div class="ofrow">' + ofField("size", "화면 (PSD 크기)") + "</div>" + (ED.ofOpen === "size" ? ofPanel() : "") +
      '<div class="row end">' + btn("모두 고르기", "edAll", { cls: "ghost small" }) + btn("레이어 PSD 만들기", "edPsd", { cls: "primary", ic: "image" }) + "</div></div>";
  } else if (method === "ae") {
    const psds = st.outputs.filter((x) => x.kind === "ps");
    const list = psds.length ? '<div class="edlist">' + psds.map((x) => '<label class="edrow"><input type="checkbox" class="edPsd" data-p="' + esc(x.path) + '"' + (ED.psdSel.has(x.path) || !ED.psdSel.size ? " checked" : "") + "> " + esc(x.name) + "</label>").join("") + "</div>" : '<p class="muted">레이어 PSD가 아직 없어요. 먼저 채택 컷을 레이어로 나눠야 해요.</p>';
    panel = '<div class="card"><b>레이어 PSD → 애프터 이펙트</b><p class="muted">PSD마다 컴프를 만들고, 배경과 피사체를 깊이를 다르게 두어 카메라가 천천히 다가가는 움직임(2.5D)을 넣어요. 글자·로고는 AE에서 얹으면 돼요. <b>렌더는 걸지 않아요</b> — 확인 후에 직접 걸어 주세요.</p>' + list +
      '<div class="ofrow">' + ofField("size", "화면") + ofField("aeSec", "컷 길이") + ofField("fps", "프레임") + "</div>" + (["size", "aeSec", "fps"].includes(ED.ofOpen) ? ofPanel() : "") +
      '<div class="row end">' + (psds.length ? "" : btn("채택 컷을 먼저 레이어로 나누기", "edMethod", { cls: "ghost", data: { k: "ps" } })) + btn("애프터 이펙트 프로젝트 만들기", "edAe", { cls: "primary", ic: "film" }) + "</div></div>";
  } else {
    if (!ED.order) { const by = new Map(); const base = st.sources.some((x) => !x.imported) ? st.sources.filter((x) => !x.imported) : st.sources; for (const x of base) { const c = by.get(x.order); if (!c || (x.kind === "video" && (c.kind !== "video" || x.a))) by.set(x.order, x); } ED.order = [...by.values()].sort((a, b) => a.order - b.order).map((x) => x.key); }
    const byKey = new Map(st.sources.map((x) => [x.key, x]));
    const rows = ED.order.map((k, i) => { const x = byKey.get(k); if (!x) return ""; return '<div class="edrow2">' + (x.kind === "video" ? '<span class="edk v">영상</span>' : '<span class="edk">컷</span>') + '<img src="' + esc(x.kind === "image" ? x.url : "") + '" alt="" class="' + (x.kind === "video" ? "hidden" : "") + '"><b>' + (i + 1) + ". " + esc(x.scene) + '</b><span class="muted grow">' + esc(x.name) + "</span>" + btn("↑", "edUp", { cls: "ghost small", data: { i } }) + btn("↓", "edDown", { cls: "ghost small", data: { i } }) + btn("빼기", "edDrop", { cls: "ghost small", data: { i } }) + "</div>"; }).join("");
    const unused = st.sources.filter((x) => !ED.order.includes(x.key));
    panel = '<div class="card"><b>프리미어 시퀀스 (긴 영상)</b><p class="muted">컷 순서대로 채택 영상(없으면 채택 이미지)을 이어 붙인 시퀀스를 만들어요. 프리미어에서 <b>파일 → 가져오기</b>로 열면 타임라인에 그대로 깔려요. 순서·길이·전환·음악은 프리미어에서 고치면 돼요.</p>' +
      (rows || '<p class="muted">이어 붙일 채택 컷이나 영상이 없어요.</p>') +
      (unused.length ? '<details class="s3det"><summary>더 넣을 수 있는 것 ' + unused.length + "개</summary>" + unused.map((x) => '<div class="edrow2"><span class="edk' + (x.kind === "video" ? " v" : "") + '">' + (x.kind === "video" ? "영상" : "컷") + "</span><b>" + esc(x.scene) + '</b><span class="muted grow">' + esc(x.name) + "</span>" + btn("넣기", "edAdd", { cls: "ghost small", data: { k: x.key } }) + "</div>").join("") + "</details>" : "") +
      '<div class="ofrow">' + ofField("size", "화면") + ofField("still", "컷(이미지) 길이") + ofField("video", "영상 길이") + ofField("fps", "프레임") + "</div>" + (["size", "still", "video", "fps"].includes(ED.ofOpen) ? ofPanel() : "") +
      '<div class="row end">' + btn("프리미어 시퀀스 만들기", "edPr", { cls: "primary", ic: "board" }) + "</div></div>";
  }
  const imp = st.sources.filter((x) => x.imported), impV = imp.filter((x) => x.kind === "video"), folders = st.folders || (S.cur.project && S.cur.project.editFolders) || [];
  const importCard = '<div class="card edimp" id="edImp"><div class="row spread"><b>내 파일로 작업하기</b><span class="muted">가져온 이미지 ' + imp.filter((x) => x.kind === "image").length + " · 영상 " + impV.length + "</span></div>" +
    '<p class="muted">가지고 있던 이미지·영상을 넣으면 레이어 분리(포토샵) · 애프터 이펙트 · 프리미어 컷편집에 그대로 쓸 수 있어요. <b>Ctrl+V</b>로 붙여넣거나 이 칸에 <b>끌어다 놓아도</b> 돼요. 플로우 데스크에 "가져온 영상으로 컷편집해줘"처럼 말해도 돼요.</p>' +
    '<div class="row">' + btn("＋ 이미지·영상 넣기", "edImpPick", { cls: "primary small" }) + '<input id="edFolder" class="edfin" placeholder="영상이 모인 폴더 경로를 붙여넣기 (예: D:\\촬영\\1일차)">' + btn("폴더 연결", "edFolderAdd", { cls: "small" }) + "</div>" +
    // 가져온 파일 미리보기: 넣은 이미지·영상이 바로 썸네일로 보이게
    (imp.length ? '<div class="edthumbs">' + imp.slice(-24).reverse().map((x) => '<figure class="edth" title="' + esc(x.name) + '">' + (x.kind === "video" ? '<video src="' + esc(x.url || "") + '#t=0.5" muted preload="metadata"></video><span class="edk v">영상</span>' : '<img src="' + esc(x.thumb || x.url || "") + '" alt="" loading="lazy">') + "<figcaption>" + esc(x.name) + "</figcaption></figure>").join("") + (imp.length > 24 ? '<span class="muted">외 ' + (imp.length - 24) + "개</span>" : "") + "</div>" : "") +
    (folders.length ? '<div class="edfl">' + folders.map((f) => '<span class="edfc" title="' + esc(f) + '">' + ico("folder") + "<b>" + esc(String(f).split(/[\\/]/).filter(Boolean).slice(-2).join(" / ")) + '</b><button data-act="edFolderDel" data-f="' + esc(f) + '" title="연결 풀기">×</button></span>').join("") + "</div>" : "") + "</div>";
  const folderCut = method === "premiere" && impV.length ? '<div class="card"><b>폴더 컷편집 (AI)</b><p class="muted">가져온 영상 ' + impV.length + "개를 AI가 직접 보고(클립마다 3장) 쓸 구간과 순서를 정해, 프리미어 시퀀스(XML) · 미리보기 mp4 · 컷 리스트를 만들어요. 생성은 하지 않아요.</p>" +
    '<textarea id="edCutBrief" rows="2" placeholder="예) 행사 하이라이트 60초. 입장 → 공연 → 관객 반응 → 마무리 순서, 흔들린 컷 빼기"></textarea><div class="row end"><input id="edCutSec" class="edsec" type="number" min="0" placeholder="목표 초">' + btn("AI 컷편집 하기", "edFolderCut", { cls: "primary", ic: "film" }) + "</div></div>" : "";
  const outs = st.outputs.length ? '<div class="sect"><h2>만든 편집 파일 <span class="muted">05_edit</span></h2><div class="edlist">' + st.outputs.map((x) => '<div class="edrow2"><span class="edk ' + x.kind + '">' + { ps: "PS", ae: "AE", pr: "PR", mp4: "MP4" }[x.kind] + '</span><b class="grow">' + esc(x.name) + "</b>" + btn(x.kind === "pr" ? "프리미어로 열기" : "열기", "edOpen", { cls: "small", data: { p: x.path } }) + btn("폴더", "genShow", { cls: "ghost small", data: { path: x.path } }) + "</div>").join("") + "</div></div>" : "";
  return '<p class="sub edlead">AI로 끝내지 않고, 우리가 고치기 쉬운 파일로 넘겨요. 방식을 고르세요.</p><div class="edms">' + cards + "</div>" + importCard + folderCut + panel + outs;
};
document.addEventListener("change", (e) => {
  const t = e.target; if (!t || !t.classList) return;
  if (t.classList.contains("edSel")) { if (t.checked) ED.sel.add(t.dataset.k); else ED.sel.delete(t.dataset.k); t.closest(".edpick").classList.toggle("on", t.checked); }
  if (t.classList.contains("edPsd")) { ED.psdSel = new Set([...document.querySelectorAll(".edPsd")].filter((x) => x.checked).map((x) => x.dataset.p)); }
});
async function ofSave() { const o = edOpts(); S.cur.project.editOpts = { size: o.size, still: o.still, video: o.video, aeSec: o.aeSec, fps: o.fps }; try { await saveProject(); } catch {} }
Object.assign(ACT, {
  ofOpen(d) { ED.ofOpen = ED.ofOpen === d.k ? null : d.k; ED.ofCustom = false; render(); },
  async ofPick(d) { const o = edOpts(); o[d.k] = d.k === "size" ? d.v : Number(d.v); ED.ofOpen = null; render(); await ofSave(); },
  ofCustom() { ED.ofCustom = true; render(); setTimeout(() => { const i = $("#ofIn") || $("#ofSzW"); if (i) { i.focus(); i.select(); } }, 30); },
  async ofCustomOk(d) {
    const raw = String(($("#ofIn") || {}).value || "").trim(), o = edOpts();
    if (d.k === "size") { const v = whVal("ofSz"); if (!v) return toast("가로·세로 숫자를 넣어 주세요", true); o.size = v; }
    else { const n = Number(raw.replace(/[^0-9.]/g, "")); if (!(n > 0)) return toast("숫자를 입력해 주세요", true); o[d.k] = n; }
    ED.ofOpen = null; ED.ofCustom = false; render(); await ofSave();
  },
  async edMethod(d) { S.cur.project.method = d.k; await saveProject(); render(); },
  edAll() { for (const x of ED.st.sources) if (x.kind === "image") ED.sel.add(x.key); render(); },
  async edPsd() {
    const keys = [...ED.sel]; if (!keys.length) return toast("나눌 이미지를 골라 주세요.", true);
    // 분리 방식 묻기: 포토샵(생성 없음) / 나노바나나 3(요소별 · Flow 생성 — 승인 필요)
    const how = await new Promise((ok) => {
      const own = keys.filter((k) => /^i:/.test(k)).length, imp = keys.length - own;
      const m = dialogBox('<h2>레이어를 어떻게 나눌까요?</h2><div class="edhow">' +
        '<button class="edhw" data-h="graphic"><b>요소별로 바로 나누기 (생성 없음)</b><span>배경 · 도형 · 패턴처럼 색과 모양이 뚜렷한 그림을 요소마다 투명 레이어로. 무료 · 몇 초</span></button>' +
        '<button class="edhw" data-h="nb3"><b>고화질로 다시 만들고 요소별 분리</b><span>' + (imp ? "가져온 이미지는 참고 이미지로 붙여 Flow에서 고화질로 다시 만든 뒤, " : "") + '건물 · 소품 · 인물 · 도형까지 요소마다 투명 레이어로 (가려진 곳까지 채워서). Flow에서 생성해요 — 장 수와 내용을 보여 드리고 승인 받은 뒤 진행</span></button>' +
        '<button class="edhw" data-h="ps"><b>포토샵으로 피사체 · 배경만</b><span>피사체(마스크) · 배경(빈 자리 채움) · 원본 3장 레이어. 생성 없음 · 장당 20~40초</span></button></div>' +
        '<div class="row end"><button class="btn" id="edHowNo">취소</button></div>');
      m.querySelectorAll(".edhw").forEach((b) => (b.onclick = () => { closeDialog(); ok(b.dataset.h); }));
      $("#edHowNo", m).onclick = () => { closeDialog(); ok(null); };
    });
    if (!how) return;
    if (how === "graphic") return edGraphicSplit(keys);
    if (how === "nb3") {
      const own = keys.filter((k) => /^i:/.test(k)).map((k) => k.slice(2));
      const impSrc = keys.filter((k) => !/^i:/.test(k)).map((k) => (ED.st.sources.find((x) => x.key === k) || {}).file).filter(Boolean);
      try {
        let text = "";
        if (impSrc.length) {
          const r = await call("gen:remaster", { id: S.cur.id, paths: impSrc });
          text += "가져온 이미지 " + impSrc.length + "장을 참고 이미지로 붙인 장면(" + r.titles.join(", ") + ")을 Flow에서 고화질로 다시 만들어 줘 — 구도 · 색 · 질감 그대로. 생성되면 원본과 가장 같은 컷을 채택하고, 그 컷을 요소마다(배경 · 도형 · 패턴 · 물체) 투명 레이어로 분리해서 레이어 PSD로 만들어줘. ";
        }
        if (own.length) text += "채택 컷 " + own.length + "장(" + own.join(", ") + ")을 나노바나나 3로 요소별 레이어 분리해서 레이어 PSD로 만들어줘. 가려진 부분은 채워서.";
        await call("ad:order", { id: S.cur.id, text: text.trim() });
        toast("플로우 데스크에 맡겼어요. 생성 전에 장 수와 내용을 보여 드리고 승인을 받아요."); if (window.wchatOpen) wchatOpen("work");
      } catch (e) { toast(e.message, true); }
      return;
    }
    if (!ED.st.ps) return toast("이 PC에서 포토샵을 찾지 못했어요.", true);
    const go = () => busy("포토샵에서 레이어를 나누는 중입니다. 장당 20~40초 걸려요. 다른 작업을 하셔도 돼요.", () => call("edit:psd", { id: S.cur.id, keys, size: edOpts().size }));
    try { const r = await go(); ED.st.outputs = r.outputs; toast("PSD " + r.made.length + "개와 영상용 PNG(피사체·배경·알파)를 만들었어요." + (r.notes ? " " + r.notes : "")); }
    catch (e) {
      if (!/\[PS_WARN\]/.test(e && e.message || "")) return;
      const ok = await askText("포토샵 스크립트 확인창 끄기", "끄기", "포토샵이 자동 작업마다 '실행할까요?' 창을 띄워 멈춰요. 확인을 누르면 포토샵 설정(PSUserConfig.txt)에 WarnRunningScripts 0 을 넣어요. 포토샵을 한 번 껐다 켜야 적용돼요.");
      if (ok === null) return;
      try { await call("edit:psAllow"); toast("확인창을 껐어요. 포토샵을 껐다 켠 뒤 다시 눌러 주세요."); } catch (e2) { toast(e2.message, true); }
    }
    render();
  },
  async edAe() {
    if (!ED.st.ae) return toast("이 PC에서 애프터 이펙트를 찾지 못했어요.", true);
    const psds = [...document.querySelectorAll(".edPsd")].filter((x) => x.checked).map((x) => x.dataset.p);
    const o = edOpts(), secs = Number(o.aeSec) || 10, fps = Number(o.fps) || 30;
    try { const r = await busy("애프터 이펙트에서 컴프를 만드는 중입니다. AE가 처음 켜지면 1~2분 걸려요. (렌더는 하지 않아요)", () => call("edit:ae", { id: S.cur.id, psds, secs, fps, size: o.size })); ED.st.outputs = r.outputs; toast("애프터 이펙트 프로젝트를 만들었어요. 렌더는 확인 후에 걸어 주세요."); } catch { /* 표시됨 */ }
    render();
  },
  async edPr() {
    const keys = ED.order || [];
    try {
      const r = await busy("시퀀스를 만드는 중입니다.", () => call("edit:premiere", { id: S.cur.id, keys, stillSec: Number(edOpts().still) || 5, videoSec: Number(edOpts().video) || 8, fps: Number(edOpts().fps) || 30, size: edOpts().size }));
      ED.st.outputs = r.outputs; toast("시퀀스를 만들었어요: " + r.clips + "개, 약 " + Math.round(r.total) + "초. '프리미어로 열기'를 누르거나 프리미어에서 파일 → 가져오기로 여세요.");
    } catch { /* 표시됨 */ }
    render();
  },
  async edImpPick() { const ps = await pickUpload("image/*,video/*", true); if (ps && ps.length) await edImportPaths(ps); },
  async edUnimp(d) { try { await call("edit:unimport", { id: S.cur.id, key: d.k }); ED.sel.delete(d.k); await edLoad(true); } catch (e) { toast(e.message, true); } },
  async edFolderAdd() {
    const v = String(($("#edFolder") || {}).value || "").trim(); if (!v) return toast("폴더 경로를 붙여넣어 주세요.", true);
    try { const list = await call("edit:linkFolder", { id: S.cur.id, folder: v }); S.cur.project.editFolders = list; await edLoad(true); toast("폴더를 연결했어요. 그 안의 영상·이미지를 그대로 써요(복사하지 않아요)."); } catch (e) { toast(e.message, true); }
  },
  async edFolderDel(d) { try { const list = await call("edit:linkFolder", { id: S.cur.id, folder: d.f, remove: true }); S.cur.project.editFolders = list; await edLoad(true); } catch (e) { toast(e.message, true); } },
  async edFolderCut() {
    const brief = String(($("#edCutBrief") || {}).value || "").trim(), seconds = Number(($("#edCutSec") || {}).value) || 0;
    try { const r = await busy("AI가 영상을 보고 컷을 정리하는 중이에요. 클립 수에 따라 몇 분 걸려요. (생성하지 않아요)", () => call("edit:folderCut", { id: S.cur.id, brief, seconds })); ED.st.outputs = r.outputs; toast("컷 " + r.clips + "개 · 약 " + r.total + "초로 정리했어요. 프리미어 XML · 미리보기 mp4 · 컷 리스트를 05_edit에 저장했어요."); } catch { /* 표시됨 */ }
    render();
  },
  edUp(d) { const i = +d.i; if (i > 0) { const o = ED.order; [o[i - 1], o[i]] = [o[i], o[i - 1]]; render(); } },
  edDown(d) { const i = +d.i, o = ED.order; if (i < o.length - 1) { [o[i + 1], o[i]] = [o[i], o[i + 1]]; render(); } },
  edDrop(d) { ED.order.splice(+d.i, 1); render(); },
  edAdd(d) { ED.order.push(d.k); render(); },
  async edOpen(d) { try { await call("edit:open", { file: d.p }); toast("여는 중이에요. 프리미어는 처음 열 때 '가져오기' 창이 뜰 수 있어요."); } catch { /* 표시됨 */ } },
});

// ---------- 포스트 프로덕션: 내 파일 넣기 (버튼 · Ctrl+V · 끌어다 놓기) ----------
async function edImportPaths(paths) {
  try { const r = await call("edit:import", { id: S.cur.id, paths }); toast((r.made || []).length + "개를 넣었어요."); await edLoad(true); } catch (e) { toast(e.message, true); }
}
async function edImportFiles(files) {
  const ok = files.filter((f) => /^(image|video)\//.test(f.type || "") || /\.(png|jpe?g|webp|tiff?|mp4|mov|m4v|webm|mkv|avi)$/i.test(f.name || ""));
  if (!ok.length) return toast("이미지나 영상 파일만 넣을 수 있어요.", true);
  const paths = await busy("파일을 넣는 중…", () => Promise.all(ok.map((f, i) => upload(f, f.name && !/^image\.(png|jpe?g)$/i.test(f.name) ? f.name : "붙여넣기_" + Date.now() + "_" + i + ".png"))));
  await edImportPaths(paths);
}
const edHere = () => S.view === "project" && S.tab === "edit";
document.addEventListener("paste", (e) => {
  if (!edHere() || e.defaultPrevented) return;
  const t = e.target; if (t && (t.id === "edFolder" || t.id === "edCutBrief" || t.closest && t.closest("#wchat"))) return;
  const dt = e.clipboardData; if (!dt) return;
  const files = [...(dt.files || [])]; for (const it of [...(dt.items || [])]) if (it.kind === "file") { const f = it.getAsFile(); if (f && !files.some((x) => x.name === f.name && x.size === f.size)) files.push(f); }
  if (!files.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); edImportFiles(files);
}, true);
document.addEventListener("dragover", (e) => { if (!edHere() || !e.target.closest || !e.target.closest("#main")) return; e.preventDefault(); const c = document.getElementById("edImp"); if (c) c.classList.add("drop"); }, true);
document.addEventListener("dragleave", (e) => { const c = document.getElementById("edImp"); if (c && !e.relatedTarget) c.classList.remove("drop"); }, true);
document.addEventListener("drop", (e) => {
  if (!edHere() || !e.target.closest || !e.target.closest("#main")) return;
  const c = document.getElementById("edImp"); if (c) c.classList.remove("drop");
  const files = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (!files.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); edImportFiles(files);
}, true);

// 그래픽 요소별 분리: 화면에서 바로 나누고(생성 없음) 레이어 PNG로 저장 → 미리 보기 → PSD로 묶기
async function edGraphicSplit(keys) {
  const srcs = keys.map((k) => ED.st.sources.find((x) => x.key === k)).filter((x) => x && x.kind === "image");
  if (!srcs.length) return toast("나눌 이미지를 골라 주세요.", true);
  const done = [];
  await busy("요소별로 나누는 중입니다…", async () => {
    for (const x of srcs) {
      try { const r = await splitGraphic(x.url); await call("edit:saveLayers", { id: S.cur.id, file: x.file, layers: r.layers.map((l) => ({ name: l.name, data: l.data })) }); done.push({ x, r }); }
      catch (e) { toast(x.name + ": " + (e.message || e), true); }
    }
  });
  if (!done.length) return;
  await edLoad(true);
  const m = dialogBox('<h2>요소별로 나눴어요</h2><p class="sub">아래에서 위 순서로 쌓여요. 배경은 화면 전체를 채워서, 위 요소를 옮겨도 구멍이 보이지 않아요.</p>' +
    done.map(({ x, r }) => '<div class="lsplit"><b>' + esc(x.name) + " · 레이어 " + r.layers.length + '개</b><div class="lsgrid">' + r.layers.map((l, i) => '<figure><div class="lsimg"><img src="' + l.data + '" alt=""></div><figcaption>' + (i + 1) + ". " + esc(l.name) + "</figcaption></figure>").join("") + "</div></div>").join("") +
    '<div class="row end"><button class="btn" id="lsNo">닫기</button>' + (ED.st.ps ? '<button class="btn primary" id="lsPsd">레이어 PSD로 묶기 (포토샵)</button>' : "") + "</div>", "lsplit-dlg");
  $("#lsNo", m).onclick = closeDialog;
  const b = $("#lsPsd", m);
  if (b) b.onclick = async () => {
    closeDialog();
    try { const r = await busy("포토샵에서 레이어 PSD로 묶는 중입니다…", () => call("edit:psd", { id: S.cur.id, keys: done.map((d) => d.x.key), size: edOpts().size })); ED.st.outputs = r.outputs; toast("레이어 PSD " + r.made.length + "개를 만들었어요."); render(); }
    catch (e) { toast(e.message, true); }
  };
}
