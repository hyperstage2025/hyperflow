/* 프로젝트 삭제 — 바로 지우지 않고 '프로젝트/_trash' 으로 옮긴다. 휴지통에서 되돌리기·완전 삭제. PC·휴대폰 공용 */
/* global S, ACT, esc, call, toast, render, dialogBox, closeDialog */
(function () {
  const when = (iso) => { if (!iso) return ""; const d = new Date(iso); return (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  async function refresh() { try { S.projects = await call("projects:list"); } catch {} if (window.PM) { window.PM.loaded = 0; } render(); }
  async function openTrash() {
    let list = [];
    try { list = await call("project:trashList"); } catch (e) { return toast(e.message, true); }
    const rows = list.map((t) => '<div class="trrow"><div class="trt"><b>' + esc(t.name) + "</b><em>" + esc(when(t.at)) + " 삭제</em></div>" +
      '<button class="btn" data-act="trashRestore" data-key="' + esc(t.key) + '">되돌리기</button>' +
      '<button class="btn danger" data-act="trashPurge" data-key="' + esc(t.key) + '" data-name="' + esc(t.name) + '">완전 삭제</button></div>').join("");
    dialogBox('<h2>프로젝트 휴지통</h2><p class="sub">삭제한 프로젝트는 작업 폴더의 <b>프로젝트/_휴지통</b>에 그대로 있어요. 되돌리면 원래 자리로 돌아갑니다.</p>' +
      '<div class="trlist">' + (rows || '<div class="muted trempty">휴지통이 비어 있어요.</div>') + "</div>" +
      '<div class="row end"><button class="btn" data-act="closeDialog">닫기</button></div>');
  }
  Object.assign(ACT, {
    async projTrash(d) {
      const p = (S.projects || []).find((x) => x.id === d.id) || { id: d.id, name: d.id };
      if (!confirm("'" + p.name + "' 프로젝트를 삭제할까요?\n\n휴지통(프로젝트/_trash)으로 옮겨지고, 언제든 되돌릴 수 있어요.")) return;
      closeDialog();
      try { await call("project:trash", { id: d.id }); } catch (e) { return toast(e.message, true); }
      if (S.cur && S.cur.id === d.id) { S.cur = null; S.gen = null; S.view = "projects"; S.tab = "home"; }
      if (window.PM && window.PM.pid === d.id) { window.PM.pid = null; window.PM.view = null; }
      if (window.PM && window.PM.orders) delete window.PM.orders[d.id];
      toast("'" + p.name + "'을(를) 휴지통으로 옮겼어요. 휴지통에서 되돌릴 수 있어요.");
      await refresh();
    },
    trashOpen: openTrash,
    async trashRestore(d) {
      try { const r = await call("project:restore", { key: d.key }); toast("되돌렸어요" + (r.id ? " (" + r.id + ")" : "") + "."); } catch (e) { return toast(e.message, true); }
      await refresh(); openTrash();
    },
    async trashPurge(d) {
      if (!confirm("'" + (d.name || "") + "'을(를) 완전히 지울까요?\n\n이 프로젝트의 시안·영상·자료 파일이 모두 지워지고 되돌릴 수 없어요.")) return;
      try { await call("project:purge", { key: d.key }); toast("완전히 지웠어요."); } catch (e) { return toast(e.message, true); }
      openTrash();
    },
    closeDialog: () => closeDialog(),
  });
})();
