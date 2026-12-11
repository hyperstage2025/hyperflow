// 함께 작업 + 파일 보내기
// 1) 팀 공개 프로젝트: 프로젝트 폴더를 회사 공유 폴더(teamRoot/프로젝트)로 옮겨 팀원 모두 같은 파일로 작업한다.
//    제작리스트의 상태·담당·마감·메모와 댓글은 팀 서버로도 동기화해 사무실 밖(휴대폰)에서도 보고 고칠 수 있다.
//    밖에서 고친 내용은 팀 서버에 rev 번호로 쌓이고, 그 프로젝트 파일을 열 수 있는 PC가 worklist.json 에 넣는다.
// 2) 파일 보내기(에어드롭처럼): 받는 사람이 수락하면 팀 서버를 거쳐 바로 전송한다(서버에는 남지 않음).
//    상대 PC가 꺼져 있으면 공유 폴더에 놓아두고 메신저로 알려 준다.
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const CHUNK = 128 * 1024; // 팀 서버 한 번에 256KB 제한 → base64 로 늘어나도 넉넉하게
const WINDOW = 8 * 1024 * 1024; // 받는 쪽 확인 없이 먼저 보낼 수 있는 양
const MAX_TOTAL = Infinity; // 용량 제한 없음 (팀 서버를 거쳐 조각으로 바로 전송, 서버에는 남지 않음)
const UPLOADS = path.join(os.tmpdir(), "hyperstudio-uploads");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJ = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch { return fb; } };
const safe = (s) => String(s || "").replace(/[\\/:*?"<>|]/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";
const stamp = () => { const t = new Date(), p = (n) => String(n).padStart(2, "0"); return String(t.getFullYear()).slice(2) + p(t.getMonth() + 1) + p(t.getDate()) + "_" + p(t.getHours()) + p(t.getMinutes()); };

module.exports = function collab({ handle, progress, workspace, settings, platform }) {
  let board = null;
  const lastSig = {};
  const send = (o) => new Promise((r) => { let done = false; process.emit("hs-team-send", o, (ok) => { done = true; r(ok); }); if (!done) setTimeout(() => r(false), 0); });
  const team = () => new Promise((r) => { let done = false; process.emit("hs-team-me", (me, users) => { done = true; r({ me, users: users || [] }); }); if (!done) setTimeout(() => r({ me: null, users: [] }), 0); });
  const buffered = () => new Promise((r) => { let v = 0; process.emit("hs-team-buffered", (n) => { v = n; }); r(v); });
  const ws = () => { try { return workspace(); } catch { return null; } };
  const planFile = (w, id) => path.join(w.projDir(id), "worklist.json");
  const emit = (o) => progress(Object.assign({ type: "projects" }, o));

  // ---------- 팀 서버 보드 → 밖에서 고친 제작리스트를 파일에 넣기 ----------
  function applyRemote() {
    const w = ws(); if (!w || !board) return;
    const s = settings.publicView();
    // 팀에서 정한 공유 폴더를 아직 안 정했으면 그대로 따른다 (이 PC에서 열리는 경우만)
    if (!s.teamRoot && board.teamRoot) { try { if (fs.statSync(board.teamRoot).isDirectory()) { settings.update({ teamRoot: board.teamRoot }); emit({ ev: "list" }); } } catch {} }
    for (const P of Object.values(board.collab || {})) {
      if (!P || !P.rev) continue;
      let dir; try { dir = w.projDir(P.pid); } catch { continue; }
      if (!fs.existsSync(dir)) continue;
      const f = planFile(w, P.pid), plan = readJ(f, null);
      if (!plan || !Array.isArray(plan.items)) continue;
      const base = Number(plan.collabRev) || 0;
      if (P.rev <= base) continue;
      const log = P.log || [], oldest = log.length ? log[0].rev : P.rev + 1;
      if (base < oldest - 1) {
        // 기록이 잘려 나간 만큼은 서버 값을 그대로 쓴다
        for (const it of P.items || []) { const x = plan.items.find((y) => y.id === it.id); if (x) for (const k of ["status", "owner", "due", "memo"]) x[k] = it[k]; }
      } else for (const e of log) if (e.rev > base) { const x = plan.items.find((y) => y.id === e.id); if (x) Object.assign(x, e.patch); }
      plan.collabRev = P.rev;
      try { fs.writeFileSync(f, JSON.stringify(plan, null, 2), "utf8"); } catch { continue; }
      lastSig[P.pid] = "";
      emit({ ev: "plan", id: P.pid });
    }
  }
  process.on("hs-team-board", (b) => { if (b) { board = b; try { applyRemote(); } catch (e) { console.log("함께 작업 반영 실패:", e.message); } } });

  // ---------- 내 쪽 → 팀 서버: 팀 공개 프로젝트의 제작리스트 요약을 올린다 ----------
  const norm = (x) => ({ id: String(x.id || "").slice(0, 16), name: String(x.name || "").slice(0, 80), category: String(x.category || "").slice(0, 30), status: String(x.status || "대기").slice(0, 10), owner: String(x.owner || "").slice(0, 30), due: String(x.due || "").slice(0, 20), memo: String(x.memo || "").slice(0, 300) });
  let pushing = false;
  async function pushAll() {
    if (pushing) return; pushing = true;
    try {
      const w = ws(); if (!w) return;
      const { me } = await team(); if (!me) return;
      for (const p of w.listProjects()) {
        if (p.visibility !== "team") continue;
        const plan = readJ(planFile(w, p.id), { items: [] });
        const items = (plan.items || []).map(norm).filter((x) => x.id);
        const o = { t: "collab:put", pid: p.id, rev: Number(plan.collabRev) || 0, name: p.name, mode: p.mode, status: p.status, due: p.due, shared: !!p.shared, items };
        const sig = JSON.stringify(o); if (sig === lastSig[p.id] && (!board || (board.collab || {})[p.id])) continue; // 팀 서버가 잃어버렸으면 다시 올린다
        const P = board && board.collab && board.collab[p.id];
        if (P && (P.rev || 0) === o.rev && P.name === o.name && (P.status || "") === (o.status || "") && (P.due || "") === (o.due || "") && !!P.shared === o.shared && JSON.stringify((P.items || []).map(norm)) === JSON.stringify(items)) { lastSig[p.id] = sig; continue; }
        if (await send(o)) lastSig[p.id] = sig;
      }
    } finally { pushing = false; }
  }
  setInterval(() => { pushAll().catch(() => {}); }, 6000);
  process.on("hs-project-trashed", (id) => { if (board && board.collab && board.collab[id]) send({ t: "collab:del", pid: id }); });

  // 팀 공개 ↔ 비공개
  handle("collab:share", async ({ id, on }) => {
    const w = ws(); if (!w) throw new Error("작업 폴더가 정해지지 않았습니다.");
    const { me } = await team();
    const pr = w.readProjectMeta(id);
    let moved = false;
    if (on) {
      if (w.teamBase() && !w.isShared(id)) { progress("프로젝트를 공유 폴더로 옮기는 중… (파일이 많으면 시간이 걸려요)"); await w.moveProject(id, true); moved = true; }
      pr.visibility = "team";
      if (!pr.sharedById) { pr.sharedBy = (me && me.name) || ""; pr.sharedById = (me && me.id) || ""; }
      w.saveProject(id, pr);
      if (w.teamRoot && board && board.teamRoot !== w.teamRoot) send({ t: "collab:root", path: w.teamRoot });
      lastSig[id] = ""; pushAll().catch(() => {});
    } else {
      if (w.isShared(id)) {
        if (pr.sharedById && me && pr.sharedById !== me.id) throw new Error((pr.sharedBy || "다른 팀원") + "님이 공개한 프로젝트예요. 공개한 사람만 비공개로 바꿀 수 있어요.");
        progress("프로젝트를 내 작업 폴더로 가져오는 중…"); await w.moveProject(id, false); moved = true;
      }
      pr.visibility = "private"; delete pr.sharedBy; delete pr.sharedById;
      w.saveProject(id, pr);
      send({ t: "collab:del", pid: id });
    }
    emit({ ev: "list" });
    return { ok: true, moved, shared: w.isShared(id), teamRoot: w.teamRoot };
  });
  handle("collab:status", () => { const w = ws(); const s = settings.publicView(); return { teamRoot: s.teamRoot || "", ok: !!(w && w.teamRoot), suggest: board && board.teamRoot ? board.teamRoot : "" }; });
  handle("collab:setRoot", ({ path: p }) => {
    const r = String(p || "").trim().replace(/[\\/]+$/, "");
    if (r) {
      try { fs.mkdirSync(path.join(r, "프로젝트"), { recursive: true }); } catch (e) { throw new Error("그 폴더를 열거나 만들 수 없어요: " + r); }
    }
    settings.update({ teamRoot: r });
    if (r) send({ t: "collab:root", path: r });
    emit({ ev: "list" });
    return { ok: true, teamRoot: r };
  });

  // ---------- 파일 보내기 ----------
  const OUT = new Map(), IN = new Map();
  const view = (m) => [...m.values()].map((x) => ({ id: x.id, peer: x.peer, peerName: x.peerName || "", files: x.files.map((f) => ({ name: f.name, size: f.size })), total: x.total, done: x.done || 0, state: x.state, note: x.note || "", at: x.at, dir: x.dir || "", error: x.error || "", quiet: !!x.quiet }));
  const tell = () => progress({ type: "drop", out: view(OUT), in: view(IN) });
  let tellT = 0; const tellSoon = () => { if (tellT) return; tellT = setTimeout(() => { tellT = 0; tell(); }, 250); };
  function canSend(p) {
    const f = path.resolve(String(p || ""));
    const under = (r) => { if (!r) return false; const R = path.resolve(r); return f.startsWith(R + path.sep); };
    const w = ws(), s = settings.publicView();
    if (under(UPLOADS) || (w && (under(w.root) || under(w.teamRoot))) || (s.shareRoots || []).some(under)) return f;
    throw new Error("보낼 수 없는 위치의 파일이에요: " + path.basename(f));
  }
  function fileList(paths) {
    const files = (Array.isArray(paths) ? paths : [paths]).slice(0, 200).map((p) => { const f = canSend(p); let st; try { st = fs.statSync(f); } catch { throw new Error("파일을 찾지 못했어요: " + path.basename(f)); } if (!st.isFile()) throw new Error("폴더는 보낼 수 없어요. 파일을 골라 주세요: " + path.basename(f)); return { path: f, name: path.basename(f), size: st.size }; });
    if (!files.length) throw new Error("보낼 파일을 골라 주세요.");
    const total = files.reduce((a, f) => a + f.size, 0);
    return { files, total };
  }
  // 받은 파일은 한 폴더로 (설치할 때·설정에서 고른 폴더, 없으면 다운로드\하이퍼플로우 받은 파일) — 받을 때마다 새 폴더를 만들지 않는다
  const inboxRoot = () => { let d = ""; try { d = String((settings.publicView() || {}).downloadDir || ""); } catch {} return d || path.join(os.homedir(), "Downloads", "HyperFlow Inbox"); };
  function freeName(dir, name) {
    let n = name, i = 2; const ext = path.extname(name), b = name.slice(0, name.length - ext.length);
    while (fs.existsSync(path.join(dir, n))) n = b + " (" + i++ + ")" + ext;
    return n;
  }

  handle("drop:inboxDir", () => inboxRoot());
  handle("drop:setInboxDir", ({ dir }) => {
    const d = String(dir || "").trim();
    if (d && !path.isAbsolute(d)) throw new Error("폴더 전체 경로를 적어 주세요.");
    if (d) fs.mkdirSync(d, { recursive: true });
    settings.update({ downloadDir: d });
    return inboxRoot();
  });
  handle("drop:openInbox", () => { const d = inboxRoot(); fs.mkdirSync(d, { recursive: true }); return platform.openPath(d); });
  handle("drop:send", async ({ to, paths, note, notify }) => {
    const { me, users } = await team(); if (!me) throw new Error("팀 메신저에 들어가야 파일을 보낼 수 있어요.");
    const { files, total } = fileList(paths);
    const peerName = (users.find((y) => y.id === String(to)) || {}).name || "";
    const id = crypto.randomBytes(6).toString("hex");
    const quiet = notify === false;
    const x = { id, peer: String(to), peerName, files, total, done: 0, acked: 0, state: "ask", note: String(note || "").slice(0, 300), at: Date.now(), quiet };
    OUT.set(id, x);
    if (!(await send({ t: "drop", to: x.peer, k: "offer", id, files: files.map((f) => ({ name: f.name, size: f.size })), total, note: x.note, quiet }))) { OUT.delete(id); throw new Error("팀 서버에 연결되어 있지 않아요."); }
    // 바로 알린 상자는 2분, 알리지 않은 상자는 상대가 채팅을 볼 때까지 12시간 기다린다
    setTimeout(() => { if (x.state === "ask") { x.state = "noanswer"; tell(); } }, quiet ? 12 * 3600e3 : 120000);
    tell();
    return { id };
  });
  // 상대가 없을 때: 공유 폴더에 두고 메신저로 알린다
  handle("drop:park", async ({ to, paths, note, id }) => {
    const { me, users } = await team(); if (!me) throw new Error("팀 메신저에 들어가야 해요.");
    const w = ws(); if (!w || !w.teamRoot) throw new Error("공유 폴더(팀 프로젝트 폴더)를 설정에서 먼저 정해 주세요.");
    const prev = id && OUT.get(id);
    const { files } = prev ? prev : fileList(paths);
    const u = users.find((y) => y.id === (prev ? prev.peer : to)) || { name: "팀원" };
    const dir = path.join(w.teamRoot, "_보낸파일", safe(u.name)); // 받는 사람마다 한 폴더 (보낼 때마다 새 폴더를 만들지 않음)
    fs.mkdirSync(dir, { recursive: true });
    progress("공유 폴더에 파일을 두는 중…");
    for (const f of files) await fs.promises.copyFile(f.path, path.join(dir, freeName(dir, f.name)));
    const txt = "📦 파일 " + files.length + "개를 공유 폴더에 두었어요" + (note || (prev && prev.note) ? " — " + (note || prev.note) : "") + "\n" + dir;
    await send({ t: "msg", to: prev ? prev.peer : to, text: txt });
    if (prev) { prev.state = "parked"; prev.dir = dir; prev.done = prev.total; }
    tell();
    return { ok: true, dir };
  });
  handle("drop:answer", async ({ id, ok }) => {
    const x = IN.get(id); if (!x || x.state !== "ask") throw new Error("이미 끝났거나 취소된 파일이에요.");
    if (!ok) { x.state = "rejected"; await send({ t: "drop", to: x.peer, k: "reject", id }); tell(); return true; }
    x.dir = inboxRoot();
    fs.mkdirSync(x.dir, { recursive: true });
    x.state = "recv"; x.done = 0; x.lastAck = 0; x.fi = -1;
    await send({ t: "drop", to: x.peer, k: "accept", id });
    tell(); return true;
  });
  handle("drop:cancel", async ({ id }) => {
    const x = OUT.get(id) || IN.get(id); if (!x) return true;
    if (["ask", "recv", "send"].includes(x.state)) { await send({ t: "drop", to: x.peer, k: "cancel", id }); closeIn(x, true); x.state = "canceled"; }
    tell(); return true;
  });
  handle("drop:list", () => ({ out: view(OUT), in: view(IN) }));
  handle("drop:clear", () => { for (const m of [OUT, IN]) for (const [k, x] of m) if (!["ask", "recv", "send", "confirm"].includes(x.state)) m.delete(k); tell(); return true; });
  handle("drop:reveal", ({ id }) => { const x = IN.get(id) || OUT.get(id); if (!x || !x.dir) throw new Error("폴더를 찾지 못했어요."); return platform.openPath(x.dir); });

  function closeIn(x, remove) {
    if (x.stream) { try { x.stream.end(); } catch {} x.stream = null; }
    if (remove && x.cur) { try { fs.unlinkSync(x.cur); } catch {} }
  }

  async function stream(x) {
    x.state = "send"; tell();
    try {
      for (let i = 0; i < x.files.length; i++) {
        const f = x.files[i];
        await send({ t: "drop", to: x.peer, k: "fstart", id: x.id, i, name: f.name, size: f.size });
        const fd = await fs.promises.open(f.path, "r");
        try {
          const buf = Buffer.alloc(CHUNK); let pos = 0;
          for (;;) {
            if (x.state !== "send") return;
            while (x.done - x.acked > WINDOW || (await buffered()) > 2 * 1024 * 1024) { if (x.state !== "send") return; await sleep(30); if (Date.now() - (x.ackAt || Date.now()) > 60000) throw new Error("받는 쪽 응답이 끊겼어요."); }
            const { bytesRead } = await fd.read(buf, 0, CHUNK, pos);
            if (!bytesRead) break;
            pos += bytesRead;
            if (!(await send({ t: "drop", to: x.peer, k: "chunk", id: x.id, i, data: buf.subarray(0, bytesRead).toString("base64") }))) throw new Error("팀 서버 연결이 끊겼어요.");
            x.done += bytesRead; tellSoon();
          }
        } finally { await fd.close(); }
        await send({ t: "drop", to: x.peer, k: "fend", id: x.id, i });
      }
      await send({ t: "drop", to: x.peer, k: "end", id: x.id });
      // 받는 쪽이 다 받았다고 알려 줘야 '도착'으로 표시한다 (예전엔 보내기만 끝나도 도착으로 보였다)
      x.state = "confirm"; x.done = x.total; tell();
      const t0 = Date.now(); while (x.state === "confirm" && Date.now() - t0 < 90000) await sleep(500);
      if (x.state === "confirm") { x.state = "error"; x.error = "받는 쪽에서 받았다는 확인이 오지 않았어요. 받는 사람 하이퍼 플로우가 켜져 있는지 확인하고 다시 보내 주세요."; }
    } catch (e) {
      x.state = "error"; x.error = e.message;
      send({ t: "drop", to: x.peer, k: "cancel", id: x.id, why: e.message });
    }
    tell();
  }

  process.on("hs-team-drop", async (d) => {
    const k = d.k, id = String(d.id || "");
    if (k === "offer") {
      if (IN.has(id)) return;
      const { users } = await team();
      const u = users.find((y) => y.id === d.from) || {};
      const files = (Array.isArray(d.files) ? d.files : []).slice(0, 200).map((f) => ({ name: safe(f.name), size: Number(f.size) || 0 }));
      IN.set(id, { id, peer: d.from, peerName: u.name || "팀원", files, total: files.reduce((a, f) => a + f.size, 0), done: 0, state: "ask", note: String(d.note || "").slice(0, 300), at: Date.now(), quiet: !!d.quiet });
      if (!d.quiet) try { process.emit("hs-notify", { kind: "chat", title: "📦 " + (u.name || "팀원") + "님이 파일 " + files.length + "개를 보내려고 해요", body: files.slice(0, 3).map((f) => f.name).join(", ") + " — 하이퍼 플로우에서 받기를 눌러 주세요", tag: "drop-" + id }); } catch {}
      return tell();
    }
    const o = OUT.get(id);
    if (o && o.peer === d.from) {
      if (k === "accept" && o.state === "ask") { o.acked = 0; o.ackAt = Date.now(); stream(o); }
      else if (k === "accept" && o.state !== "ask") send({ t: "drop", to: o.peer, k: "cancel", id, why: "다른 PC에서 이미 받았어요." });
      else if (k === "reject") { o.state = "rejected"; tell(); }
      else if (k === "ack") { o.acked = Number(d.n) || o.acked; o.ackAt = Date.now(); }
      else if (k === "cancel") { o.state = "canceled"; o.error = d.why || ""; tell(); }
      else if (k === "done") { o.state = "sent"; o.done = o.total; o.dir = d.dir || o.dir; tell(); }
      return;
    }
    const x = IN.get(id);
    if (!x || x.peer !== d.from) return;
    if (k === "cancel") { if (["ask", "recv"].includes(x.state)) { closeIn(x, true); x.state = "canceled"; x.error = d.why || ""; } return tell(); }
    if (x.state !== "recv") return;
    try {
      if (k === "fstart") {
        closeIn(x);
        const name = freeName(x.dir, safe(d.name));
        x.cur = path.join(x.dir, name); x.stream = fs.createWriteStream(x.cur);
      } else if (k === "chunk" && x.stream) {
        const b = Buffer.from(String(d.data || ""), "base64");
        x.stream.write(b); x.done += b.length;
        if (x.done - x.lastAck >= 2 * 1024 * 1024) { x.lastAck = x.done; send({ t: "drop", to: x.peer, k: "ack", id, n: x.done }); }
        tellSoon();
      } else if (k === "fend") { closeIn(x); x.cur = null; }
      else if (k === "end") {
        closeIn(x); x.state = "got"; x.done = x.total;
        send({ t: "drop", to: x.peer, k: "done", id, dir: x.dir });
        try { process.emit("hs-notify", { kind: "chat", title: "📦 파일을 받았어요", body: x.files.length + "개 · " + x.dir, tag: "drop-" + id }); } catch {}
        tell();
      }
    } catch (e) { closeIn(x, true); x.state = "error"; x.error = e.message; send({ t: "drop", to: x.peer, k: "cancel", id, why: "받는 쪽 저장 실패: " + e.message }); tell(); }
  });
};
