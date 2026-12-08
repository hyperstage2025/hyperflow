// ---------- 라이브러리: every image generated in every project ----------
const LIB = { items: null, q: "", project: "", only: "", loading: false };

function viewLibrary() {
  if (!LIB.items && !LIB.loading) { LIB.loading = true; call("lib:list").then((x) => { LIB.items = x; }).catch(() => { LIB.items = []; }).finally(() => { LIB.loading = false; if (S.view === "library") render(); }); }
  const all = LIB.items || [];
  const projects = [...new Map(all.map((x) => [x.project, x.projectName])).entries()];
  const q = LIB.q.trim().toLowerCase();
  const list = all.filter((x) => (!LIB.project || x.project === LIB.project) && (LIB.only !== "acut" || x.acut) && (LIB.only !== "liked" || x.liked || x.acut) &&
    (!q || (x.prompt + " " + x.item + " " + x.projectName + " " + x.variant).toLowerCase().includes(q)));
  return '<div class="row spread"><div><h1>라이브러리</h1><p class="sub">모든 프로덕션에서 생성한 이미지입니다. 좋았던 결과를 찾아 다른 프로젝트의 레퍼런스로 가져올 수 있습니다.</p></div>' +
    '<button class="btn ghost" data-act="libReload">새로고침</button></div>' +
    '<div class="card row libbar"><input id="libQ" placeholder="검색: 프롬프트·컷·프로젝트" value="' + esc(LIB.q) + '">' +
    '<select id="libP"><option value="">모든 프로덕션</option>' + projects.map(([id, nm]) => '<option value="' + esc(id) + '"' + (LIB.project === id ? " selected" : "") + ">" + esc(nm) + "</option>").join("") + "</select>" +
    '<select id="libO"><option value="">전체</option><option value="liked"' + (LIB.only === "liked" ? " selected" : "") + '>좋음·채택 컷</option><option value="acut"' + (LIB.only === "acut" ? " selected" : "") + ">채택 컷만</option></select>" +
    '<span class="muted">' + (LIB.items ? list.length + " / " + all.length + "장" : "불러오는 중…") + "</span></div>" +
    '<div class="libgrid">' + list.slice(0, 400).map((x, i) => '<div class="libc" data-act="libOpen" data-i="' + all.indexOf(x) + '"><img src="' + esc(x.url) + '" alt="" loading="lazy">' +
      '<div class="small"><b>' + esc(x.item) + "</b> " + (x.acut ? '<span class="gbadge pink">채택 컷</span>' : x.liked ? '<span class="gbadge ok">좋음</span>' : "") + "</div>" +
      '<div class="muted small">' + esc(x.projectName) + " · R" + x.round + (x.variant ? " · " + esc(x.variant) : "") + "</div></div>").join("") + "</div>" +
    (list.length > 400 ? '<p class="muted">앞의 400장만 보입니다. 검색으로 좁혀 주세요.</p>' : "");
}

let libTimer = null;
document.addEventListener("input", (e) => {
  if (e.target.id === "libQ") { LIB.q = e.target.value; clearTimeout(libTimer); libTimer = setTimeout(() => { const pos = e.target.selectionStart; render(); const el = $("#libQ"); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }, 250); }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "libP") { LIB.project = e.target.value; render(); }
  if (e.target.id === "libO") { LIB.only = e.target.value; render(); }
});

Object.assign(ACT, {
  async libReload() { LIB.items = await call("lib:list"); render(); },
  libOpen(d) {
    const x = LIB.items[Number(d.i)];
    const targets = (S.projects || []).map((p) => '<option value="' + esc(p.id) + '"' + (S.cur && S.cur.id === p.id ? " selected" : "") + ">" + esc(p.name || p.id) + "</option>").join("");
    const m = dialogBox('<img src="' + esc(x.url) + '" alt="" class="zoomimg">' +
      '<div class="small mt8"><b>' + esc(x.projectName) + " · " + esc(x.item) + "</b> · R" + x.round + " " + esc(x.stage) + (x.variant ? " · " + esc(x.variant) : "") + " · " + esc(x.model) + " · " + esc(x.at) + "</div>" +
      '<div class="muted small" id="libPrompt">' + esc(x.prompt) + "</div>" +
      '<div class="row spread mt12"><div class="row"><button class="btn small" id="lCopy">프롬프트 복사</button><button class="btn small" id="lShow">파일 위치 열기</button></div>' +
      '<div class="row"><select id="lTarget">' + targets + '</select><button class="btn small primary" id="lImport">이 프로젝트 레퍼런스로 가져오기</button></div></div>' +
      '<div class="row end"><button class="btn" id="lNo">닫기</button></div>', "wide");
    $("#lNo", m).onclick = closeDialog;
    $("#lCopy", m).onclick = () => { navigator.clipboard.writeText(x.prompt).then(() => toast("프롬프트를 복사했습니다."), () => toast("복사하지 못했습니다.", true)); };
    $("#lShow", m).onclick = () => call("shell:show", { target: x.file }).catch(() => call("shell:open", { target: x.file }));
    $("#lImport", m).onclick = async () => {
      const id = $("#lTarget", m).value;
      if (!id) return toast("가져올 프로젝트를 고르세요.", true);
      const rel = await call("lib:import", { id, file: x.file });
      closeDialog(); toast("가져왔습니다: " + rel + " (레퍼런스 고르기에서 쓸 수 있습니다)");
      if (S.cur && S.cur.id === id) { S.gen = await call("gen:read", { id }); }
    };
  },
});
