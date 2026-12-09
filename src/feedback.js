// 데모 테스트 · 피드백 (2026-12)
// 앱 안의 '의견 보내기'로 지금 화면 캡처 + 메모 + 어디서(탭·프로젝트) 를 남긴다. 목록에서 보고 '고침'으로 표시.
// 저장: 앱 데이터/피드백/피드백.json + 캡처 PNG. 팀 서버가 연결돼 있으면 팀 메신저로도 알린다(선택).
const fs = require("fs");
const path = require("path");

module.exports = function register({ handle, progress }) {
  const dir = () => { const d = require("./platform").appDataDir("피드백"); fs.mkdirSync(d, { recursive: true }); return d; };
  const file = () => path.join(dir(), "피드백.json");
  const read = () => { try { return JSON.parse(fs.readFileSync(file(), "utf8")); } catch { return []; } };
  const write = (l) => fs.writeFileSync(file(), JSON.stringify(l, null, 2), "utf8");
  const fileUrl = (p) => "/file?p=" + encodeURIComponent(p);

  async function capture() {
    let electron = null; try { electron = require("electron"); } catch {}
    if (!electron || !electron.BrowserWindow) return null;
    const w = electron.BrowserWindow.getFocusedWindow() || electron.BrowserWindow.getAllWindows().find((x) => x.isVisible());
    if (!w) return null;
    const img = await w.webContents.capturePage();
    const out = path.join(dir(), "캡처_" + Date.now() + ".png");
    fs.writeFileSync(out, img.toPNG());
    return out;
  }
  handle("feedback:shot", async () => { const f = await capture().catch(() => null); return f ? { file: f, url: fileUrl(f) } : { file: "" }; });
  handle("feedback:add", ({ note, kind, where, shot, version, who }) => {
    const l = read();
    const it = { id: Date.now().toString(36), at: Date.now(), kind: kind || "고칠 점", note: String(note || "").slice(0, 4000), where: where || {}, shot: shot && fs.existsSync(shot) ? shot : "", version: version || "", who: who || "", status: "새로" };
    l.unshift(it); write(l.slice(0, 500));
    if (progress) progress({ type: "feedback", count: l.filter((x) => x.status === "새로").length });
    return it;
  });
  handle("feedback:list", () => read().map((x) => Object.assign({}, x, { shotUrl: x.shot && fs.existsSync(x.shot) ? fileUrl(x.shot) : "" })));
  handle("feedback:set", ({ id, status }) => { const l = read(); const x = l.find((y) => y.id === id); if (x) { x.status = status || "고침"; x.doneAt = Date.now(); write(l); } return true; });
  handle("feedback:del", ({ id }) => { const l = read(); const x = l.find((y) => y.id === id); if (x && x.shot) try { fs.unlinkSync(x.shot); } catch {} write(l.filter((y) => y.id !== id)); return true; });
  handle("feedback:folder", () => dir());
  // Claude에게 맡기기 쉽게: 아직 안 고친 의견을 한 장의 정리 문서(MD)로
  handle("feedback:export", () => {
    const l = read().filter((x) => x.status !== "고침");
    const md = ["# 하이퍼 플로우 피드백 (" + new Date().toLocaleDateString("ko-KR") + ")", ""].concat(l.map((x, i) => ["## " + (i + 1) + ". [" + x.kind + "] " + (x.where.tab || "") + (x.where.project ? " · " + x.where.project : ""), x.note, x.shot ? "캡처: " + x.shot : "", "버전 " + (x.version || "?") + " · " + new Date(x.at).toLocaleString("ko-KR"), ""].filter(Boolean).join("\n")));
    const out = path.join(dir(), "피드백_정리_" + new Date().toISOString().slice(0, 10) + ".md");
    fs.writeFileSync(out, md.join("\n"), "utf8");
    return { path: out, count: l.length };
  });
};
