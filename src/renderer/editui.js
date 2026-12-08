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
    const list = imgs.length ? '<div class="edgrid">' + imgs.map((x) => '<label class="edpick' + (ED.sel.has(x.key) ? " on" : "") + '"><input type="checkbox" class="edSel" data-k="' + esc(x.key) + '"' + (ED.sel.has(x.key) ? " checked" : "") + '><img src="' + esc(x.url) + '" alt=""><span>' + esc(x.scene) + "</span></label>").join("") + "</div>" : '<p class="muted">아직 채택 이미지가 없어요. 고르기에서 채택 컷을 먼저 정해 주세요.</p>';
    panel = '<div class="card"><div class="row spread"><b>채택 컷 → 레이어 PSD</b><span class="muted">' + ED.sel.size + "장 고름</span></div>" +
      '<p class="muted">포토샵이 열려 장마다 <b>피사체(레이어 마스크) · 배경(빈 자리 채움) · 원본(숨김)</b> 레이어로 나눠 저장해요. 픽셀을 잘라내지 않고 마스크라서, 잘못 잘린 곳은 마스크로 바로 고치면 돼요.</p>' + list +
      '<div class="row end">' + btn("모두 고르기", "edAll", { cls: "ghost small" }) + btn("레이어 PSD 만들기", "edPsd", { cls: "primary", ic: "image" }) + "</div></div>";
  } else if (method === "ae") {
    const psds = st.outputs.filter((x) => x.kind === "ps");
    const list = psds.length ? '<div class="edlist">' + psds.map((x) => '<label class="edrow"><input type="checkbox" class="edPsd" data-p="' + esc(x.path) + '"' + (ED.psdSel.has(x.path) || !ED.psdSel.size ? " checked" : "") + "> " + esc(x.name) + "</label>").join("") + "</div>" : '<p class="muted">레이어 PSD가 아직 없어요. 먼저 채택 컷을 레이어로 나눠야 해요.</p>';
    panel = '<div class="card"><b>레이어 PSD → 애프터 이펙트</b><p class="muted">PSD마다 컴프를 만들고, 배경과 피사체를 깊이를 다르게 두어 카메라가 천천히 다가가는 움직임(2.5D)을 넣어요. 글자·로고는 AE에서 얹으면 돼요. <b>렌더는 걸지 않아요</b> — 확인 후에 직접 걸어 주세요.</p>' + list +
      '<div class="row"><label class="f edsec"><span>컷 길이 (초)</span><input id="edSec" type="number" min="1" value="10"></label><label class="f edsec"><span>프레임</span><select id="edFps"><option>30</option><option>29.97</option><option>25</option><option>24</option><option>60</option></select></label></div>' +
      '<div class="row end">' + (psds.length ? "" : btn("채택 컷을 먼저 레이어로 나누기", "edMethod", { cls: "ghost", data: { k: "ps" } })) + btn("애프터 이펙트 프로젝트 만들기", "edAe", { cls: "primary", ic: "film" }) + "</div></div>";
  } else {
    if (!ED.order) { const by = new Map(); for (const x of st.sources) { const c = by.get(x.order); if (!c || (x.kind === "video" && (c.kind !== "video" || x.a))) by.set(x.order, x); } ED.order = [...by.values()].sort((a, b) => a.order - b.order).map((x) => x.key); }
    const byKey = new Map(st.sources.map((x) => [x.key, x]));
    const rows = ED.order.map((k, i) => { const x = byKey.get(k); if (!x) return ""; return '<div class="edrow2">' + (x.kind === "video" ? '<span class="edk v">영상</span>' : '<span class="edk">컷</span>') + '<img src="' + esc(x.kind === "image" ? x.url : "") + '" alt="" class="' + (x.kind === "video" ? "hidden" : "") + '"><b>' + (i + 1) + ". " + esc(x.scene) + '</b><span class="muted grow">' + esc(x.name) + "</span>" + btn("↑", "edUp", { cls: "ghost small", data: { i } }) + btn("↓", "edDown", { cls: "ghost small", data: { i } }) + btn("빼기", "edDrop", { cls: "ghost small", data: { i } }) + "</div>"; }).join("");
    const unused = st.sources.filter((x) => !ED.order.includes(x.key));
    panel = '<div class="card"><b>프리미어 시퀀스 (긴 영상)</b><p class="muted">컷 순서대로 채택 영상(없으면 채택 이미지)을 이어 붙인 시퀀스를 만들어요. 프리미어에서 <b>파일 → 가져오기</b>로 열면 타임라인에 그대로 깔려요. 순서·길이·전환·음악은 프리미어에서 고치면 돼요.</p>' +
      (rows || '<p class="muted">이어 붙일 채택 컷이나 영상이 없어요.</p>') +
      (unused.length ? '<details class="s3det"><summary>더 넣을 수 있는 것 ' + unused.length + "개</summary>" + unused.map((x) => '<div class="edrow2"><span class="edk' + (x.kind === "video" ? " v" : "") + '">' + (x.kind === "video" ? "영상" : "컷") + "</span><b>" + esc(x.scene) + '</b><span class="muted grow">' + esc(x.name) + "</span>" + btn("넣기", "edAdd", { cls: "ghost small", data: { k: x.key } }) + "</div>").join("") + "</details>" : "") +
      '<div class="row"><label class="f edsec"><span>컷(이미지) 길이 (초)</span><input id="edStill" type="number" min="1" value="5"></label><label class="f edsec"><span>영상 길이 (초)</span><input id="edVid" type="number" min="1" value="8"></label><label class="f edsec"><span>프레임</span><select id="edFps2"><option>30</option><option>29.97</option><option>25</option><option>24</option><option>60</option></select></label><label class="f edsec"><span>화면</span><input id="edSize" value="' + esc(p.screen || "1920x1080") + '"></label></div>' +
      '<div class="row end">' + btn("프리미어 시퀀스 만들기", "edPr", { cls: "primary", ic: "board" }) + "</div></div>";
  }
  const outs = st.outputs.length ? '<div class="sect"><h2>만든 편집 파일 <span class="muted">05_편집</span></h2><div class="edlist">' + st.outputs.map((x) => '<div class="edrow2"><span class="edk ' + x.kind + '">' + { ps: "PS", ae: "AE", pr: "PR", mp4: "MP4" }[x.kind] + '</span><b class="grow">' + esc(x.name) + "</b>" + btn(x.kind === "pr" ? "프리미어로 열기" : "열기", "edOpen", { cls: "small", data: { p: x.path } }) + btn("폴더", "genShow", { cls: "ghost small", data: { path: x.path } }) + "</div>").join("") + "</div></div>" : "";
  return '<p class="sub edlead">AI로 끝내지 않고, 우리가 고치기 쉬운 파일로 넘겨요. 방식을 고르세요.</p><div class="edms">' + cards + "</div>" + panel + outs;
};
document.addEventListener("change", (e) => {
  const t = e.target; if (!t || !t.classList) return;
  if (t.classList.contains("edSel")) { if (t.checked) ED.sel.add(t.dataset.k); else ED.sel.delete(t.dataset.k); t.closest(".edpick").classList.toggle("on", t.checked); }
  if (t.classList.contains("edPsd")) { ED.psdSel = new Set([...document.querySelectorAll(".edPsd")].filter((x) => x.checked).map((x) => x.dataset.p)); }
});
Object.assign(ACT, {
  async edMethod(d) { S.cur.project.method = d.k; await saveProject(); render(); },
  edAll() { for (const x of ED.st.sources) if (x.kind === "image") ED.sel.add(x.key); render(); },
  async edPsd() {
    const keys = [...ED.sel]; if (!keys.length) return toast("나눌 채택 컷을 골라 주세요.", true);
    if (!ED.st.ps) return toast("이 PC에서 포토샵을 찾지 못했어요.", true);
    const go = () => busy("포토샵에서 레이어를 나누는 중입니다. 장당 20~40초 걸려요. 다른 작업을 하셔도 돼요.", () => call("edit:psd", { id: S.cur.id, keys }));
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
    const secs = Number(($("#edSec") || {}).value) || 10, fps = Number(($("#edFps") || {}).value) || 30;
    try { const r = await busy("애프터 이펙트에서 컴프를 만드는 중입니다. AE가 처음 켜지면 1~2분 걸려요. (렌더는 하지 않아요)", () => call("edit:ae", { id: S.cur.id, psds, secs, fps })); ED.st.outputs = r.outputs; toast("애프터 이펙트 프로젝트를 만들었어요. 렌더는 확인 후에 걸어 주세요."); } catch { /* 표시됨 */ }
    render();
  },
  async edPr() {
    const keys = ED.order || [];
    try {
      const r = await busy("시퀀스를 만드는 중입니다.", () => call("edit:premiere", { id: S.cur.id, keys, stillSec: Number(($("#edStill") || {}).value) || 5, videoSec: Number(($("#edVid") || {}).value) || 8, fps: Number(($("#edFps2") || {}).value) || 30, size: ($("#edSize") || {}).value }));
      ED.st.outputs = r.outputs; toast("시퀀스를 만들었어요: " + r.clips + "개, 약 " + Math.round(r.total) + "초. '프리미어로 열기'를 누르거나 프리미어에서 파일 → 가져오기로 여세요.");
    } catch { /* 표시됨 */ }
    render();
  },
  edUp(d) { const i = +d.i; if (i > 0) { const o = ED.order; [o[i - 1], o[i]] = [o[i], o[i - 1]]; render(); } },
  edDown(d) { const i = +d.i, o = ED.order; if (i < o.length - 1) { [o[i + 1], o[i]] = [o[i], o[i + 1]]; render(); } },
  edDrop(d) { ED.order.splice(+d.i, 1); render(); },
  edAdd(d) { ED.order.push(d.k); render(); },
  async edOpen(d) { try { await call("edit:open", { file: d.p }); toast("여는 중이에요. 프리미어는 처음 열 때 '가져오기' 창이 뜰 수 있어요."); } catch { /* 표시됨 */ } },
});
