// ---------- 작업 채팅: 화면 아래 채팅창 하나로 모든 지시 ----------
// 일 지시 → (프로젝트가 없으면 만들고) 아트디렉터에게 넘김 / 질문 → AI 도우미 / 파일 찾기 → 공유 폴더 색인 검색
// 대화는 PC 앱 데이터 폴더의 작업채팅.json 한 곳에 쌓인다 (프로젝트와 상관없이 한 줄기).
const fs = require("fs");
const path = require("path");
const { appDataDir } = require("./platform");

module.exports = function ({ handle, invoke, progress }) {
  const FILE = appDataDir("작업채팅.json");
  const read = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return []; } };
  const write = (a) => { try { fs.writeFileSync(FILE, JSON.stringify(a.slice(-400), null, 1), "utf8"); } catch {} };
  const now = () => new Date().toISOString();
  const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const push = (m) => { const a = read(); a.push(Object.assign({ id: nid(), at: now() }, m)); write(a); progress({ type: "wchat" }); return a; };
  const patch = (id, fn) => { const a = read(), m = a.find((x) => x.id === id); if (m) { fn(m); write(a); progress({ type: "wchat" }); } };

  // 무엇을 하려는 말인지: 코드로 빠르게 가른다 (AI 호출 한 번 아끼기)
  function intent(t) {
    const s = t.replace(/\s+/g, " ").trim();
    if (/(찾아|어디\s*있|어딨|검색해|찾기)/.test(s) && /(파일|자료|문서|폴더|사진|이미지|영상|psd|ai\b|pdf|pptx?|xlsx?|hwp|mp4|mov|도면|로고|시안)/i.test(s)) return "find";
    if (/^(새\s*프로젝트|새로운\s*프로젝트|프로젝트\s*만들)/.test(s)) return "new";
    const ask = /[?？]\s*$/.test(s) || /(왜\s|왜$|어떻게|뭐야|뭔가요|무엇|알려\s*줘|설명해|가능해|될까|되나요|맞아\??$|상태\s*(는|가)?|어디까지)/.test(s);
    const act = /(만들어|그려|진행|바꿔|고쳐|수정해|추가해|다시|해\s*줘|해줘|하자|시작해|정리해|뽑아|늘려|줄여|빼\s*줘|넣어)/.test(s);
    if (ask && !act) return "ask";
    return "work";
  }

  const MODE_WORDS = [["stage3d", /(무대|도면|3d|조명|트러스)/i], ["video", /(영상|비디오|움직|모션|클립)/], ["plan", /(자료|제작\s*리스트|기획서|정리)/], ["image", /./]];
  async function newProjectFor(text) {
    let name = "", mode = "";
    try {
      const r = await invoke("planner:ask", { id: null, rules: "너는 프로젝트 이름을 짓는다. JSON 한 줄만 답한다: {\"name\":\"짧은 한국어 이름(공백 대신 밑줄 가능, 20자 이내)\",\"mode\":\"image|video|stage3d|plan\"}", prompt: "사용자 지시: " + text });
      const m = /\{[\s\S]*\}/.exec(r.text || ""); if (m) { const j = JSON.parse(m[0]); name = String(j.name || "").trim(); mode = j.mode; }
    } catch {}
    if (!name) name = text.replace(/[^\w가-힣\s]/g, " ").trim().split(/\s+/).slice(0, 3).join("_").slice(0, 20) || "새 작업";
    if (!["image", "video", "stage3d", "plan"].includes(mode)) mode = (MODE_WORDS.find(([, re]) => re.test(text)) || ["image"])[0];
    const id = await invoke("project:create", { data: { name, mode, method: "ai", genre: "", styles: [], intent: text } });
    return { id, name, mode };
  }

  handle("work:history", () => read());
  handle("work:clear", () => { write([]); progress({ type: "wchat" }); return []; });

  handle("work:send", async ({ pid, text, logs }) => {
    text = String(text || "").trim();
    if (!text) throw new Error("할 말을 적어 주세요.");
    const kind = intent(text);
    const um = push({ role: "user", text, pid: pid || null, kind });
    const me = um[um.length - 1];
    const reply = (m) => push(Object.assign({ role: "assistant", pid: pid || null, re: me.id }, m));
    try {
      if (kind === "find") {
        let r = null;
        try { r = await invoke("share:find", { text }); } catch (e) { return reply({ text: e.message || String(e) }); }
        return reply({ text: r.summary, files: r.files || [] });
      }
      if (kind === "ask") {
        const a = await invoke("assist:chat", { id: pid || null, message: text, logs: logs || [] });
        return reply({ text: a.text, actions: a.actions || [] });
      }
      // 일 지시: 프로젝트가 없으면 새로 만든다
      let made = null;
      if (!pid || kind === "new") { made = await newProjectFor(text); pid = made.id; patch(me.id, (m) => { m.pid = pid; }); }
      if (kind === "new" && /^(새\s*프로젝트|새로운\s*프로젝트|프로젝트\s*만들)[^,.]*$/.test(text)) return reply({ pid, text: "'" + made.name + "' 프로젝트를 만들었어요. 무엇을 만들지 말해 주세요.", opened: pid });
      const orders = await invoke("ad:order", { id: pid, text });
      const o = orders && orders[0];
      return reply({ pid, order: o ? o.id : null, opened: made ? pid : null, text: made ? "'" + made.name + "' 프로젝트를 새로 만들고 팀에 일을 나눴어요." : "" });
    } catch (e) {
      return reply({ text: "처리하지 못했어요: " + (e.message || e) });
    }
  });
};
