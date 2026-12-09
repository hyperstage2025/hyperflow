/* 데모 테스트 · 피드백 — '의견 보내기'(지금 화면 캡처 + 메모) · 모아 보기 · 라이선스 잠금 화면(켜져 있을 때만) */
/* global S, ACT, $, esc, call, toast, dialogBox, closeDialog */
(function () {
  const where = () => ({ view: S.view, tab: (typeof TAB_TITLE !== "undefined" && TAB_TITLE[S.tab]) || S.tab || "", project: (S.cur && S.cur.project && S.cur.project.name) || "" });
  Object.assign(ACT, {
    async fbOpen() {
      const shot = await call("feedback:shot").catch(() => ({ file: "" }));
      const m = dialogBox('<h2>의견 보내기</h2><p class="muted">지금 화면이 같이 저장돼요. 고칠 점 · 버그 · 아이디어 무엇이든 적어 주세요.</p>' +
        (shot.url ? '<img class="fb-shot" src="' + esc(shot.url) + '" alt="지금 화면">' : "") +
        '<div class="fb-kinds">' + ["고칠 점", "버그", "아이디어"].map((k, i) => '<label><input type="radio" name="fbk" value="' + k + '"' + (i ? "" : " checked") + "> " + k + "</label>").join("") + "</div>" +
        '<textarea id="fbNote" rows="5" placeholder="예: 3D 화면에서 카메라 버튼이 잘려 보여요"></textarea>' +
        '<div class="row end"><button class="btn" id="fbList">모아 보기</button><button class="btn" id="fbX">닫기</button><button class="btn primary" id="fbGo">보내기</button></div>');
      $("#fbNote", m).focus();
      $("#fbX", m).onclick = closeDialog; $("#fbList", m).onclick = () => ACT.fbList();
      $("#fbGo", m).onclick = async () => {
        const note = $("#fbNote", m).value.trim(); if (!note) return toast("내용을 적어 주세요.", true);
        await call("feedback:add", { note, kind: (m.querySelector("input[name=fbk]:checked") || {}).value, where: where(), shot: shot.file, version: window.HF_VERSION || "" });
        closeDialog(); toast("의견을 남겼어요. '모아 보기'에서 볼 수 있어요.");
      };
    },
    async fbList() {
      const l = await call("feedback:list");
      const row = (x) => '<div class="fb-it' + (x.status === "고침" ? " done" : "") + '">' + (x.shotUrl ? '<img src="' + esc(x.shotUrl) + '" alt="">' : '<span class="fb-noimg"></span>') +
        '<div><b>[' + esc(x.kind) + "] " + esc(x.where.tab || x.where.view || "") + (x.where.project ? " · " + esc(x.where.project) : "") + "</b><p>" + esc(x.note) + "</p><em>" + new Date(x.at).toLocaleString("ko-KR") + " · v" + esc(x.version || "?") + " · " + esc(x.status) + "</em></div>" +
        '<div class="fb-b">' + (x.status === "고침" ? "" : '<button class="btn small" data-fbdone="' + x.id + '">고침</button>') + '<button class="btn small ghost" data-fbdel="' + x.id + '">지우기</button></div></div>';
      const m = dialogBox('<h2>모은 의견 ' + l.length + '개</h2><p class="muted">고친 것은 \'고침\'으로 표시해요. \'정리 문서\'는 아직 안 고친 의견을 한 문서로 묶어서 Claude에게 넘기기 좋아요.</p><div class="fb-list">' + (l.length ? l.map(row).join("") : '<p class="muted">아직 없어요.</p>') + '</div><div class="row end"><button class="btn" id="fbExp">정리 문서 만들기</button><button class="btn" id="fbDir">폴더 열기</button><button class="btn primary" id="fbX2">닫기</button></div>', "wide");
      $("#fbX2", m).onclick = closeDialog;
      $("#fbDir", m).onclick = async () => call("shell:show", { target: await call("feedback:folder") }).catch(() => {});
      $("#fbExp", m).onclick = async () => { const r = await call("feedback:export"); toast(r.count + "개를 정리했어요."); call("shell:show", { target: r.path }).catch(() => {}); };
      m.querySelectorAll("[data-fbdone]").forEach((b) => (b.onclick = async () => { await call("feedback:set", { id: b.dataset.fbdone, status: "고침" }); ACT.fbList(); }));
      m.querySelectorAll("[data-fbdel]").forEach((b) => (b.onclick = async () => { await call("feedback:del", { id: b.dataset.fbdel }); ACT.fbList(); }));
    },
  });
  // 라이선스: 잠금을 켠 빌드에서만 확인한다 (지금은 꺼져 있음)
  async function checkLicense() {
    const st = await call("license:status").catch(() => null);
    if (!st || !st.required || st.ok) return;
    const el = document.createElement("div"); el.className = "lic-lock";
    el.innerHTML = '<div class="lic-box"><h2>라이선스 키를 넣어 주세요</h2><p class="muted">' + esc(st.why || "") + '</p><input id="licKey" placeholder="HYPERSTAGE에서 받은 키"><p class="muted small">이 PC의 ID: <b>' + esc(st.machine) + '</b></p><button class="btn primary" id="licGo">확인</button></div>';
    document.body.appendChild(el);
    el.querySelector("#licGo").onclick = async () => { const r = await call("license:set", { key: el.querySelector("#licKey").value }).catch((e) => ({ ok: false, why: e.message })); if (r.ok) { el.remove(); toast("라이선스를 확인했어요."); } else toast(r.why || "올바른 키가 아니에요", true); };
  }
  setTimeout(checkLicense, 800);
})();
