// 웹페이지 읽기 — AD 채팅에 붙인 링크(클로드 아티팩트처럼 자바스크립트로 그려지는 페이지·iframe 안 내용 포함)를
// 앱 안 보이지 않는 창으로 실제로 열어서 글자 전체와 이미지를 가져온다. 결과는 프로젝트 자료로 넣어 기획에 쓴다.
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");

const URL_RE = /https?:\/\/[^\s<>"'）)\]]+/g;
const urlsIn = (t) => Array.from(new Set(String(t || "").match(URL_RE) || [])).map((u) => u.replace(/[.,]+$/, "")).slice(0, 3);
const safe = (s) => String(s || "").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40) || "웹페이지";

async function readUrl(url, { maxImages = 12 } = {}) {
  let electron; try { electron = require("electron"); } catch {}
  if (!electron || !electron.BrowserWindow) throw new Error("웹페이지 읽기는 설치한 앱에서만 됩니다");
  const { BrowserWindow, session } = electron;
  const ses = session.fromPartition("persist:webread");
  const win = new BrowserWindow({ show: false, width: 1400, height: 1000, webPreferences: { session: ses, sandbox: true, offscreen: false, backgroundThrottling: false } });
  const out = { url, title: "", text: "", images: [], frames: 0 };
  try {
    await Promise.race([win.loadURL(url), new Promise((_, bad) => setTimeout(() => bad(new Error("페이지가 30초 안에 열리지 않았어요")), 30000))]).catch((e) => { if (!/ERR_ABORTED/.test(String(e))) throw e; });
    // 자바스크립트로 그려지는 페이지(아티팩트 등)는 iframe 안 내용이 늦게 뜬다 — 글자가 더 늘지 않을 때까지 기다린다
    let last = -1;
    for (let k = 0; k < 14; k++) {
      await new Promise((ok) => setTimeout(ok, 1200));
      const n = await total(win).catch(() => 0);
      if (n > 200 && n === last) break; last = n;
    }
    out.title = win.getTitle();
    const parts = [], imgs = new Set();
    for (const f of win.webContents.mainFrame.framesInSubtree) {
      try {
        const r = await f.executeJavaScript(`(() => { for (let y = 0; y < document.body.scrollHeight; y += 900) window.scrollTo(0, y); window.scrollTo(0, 0);
          const t = (document.body && document.body.innerText || "").trim();
          const im = Array.from(document.images).filter((i) => (i.naturalWidth || i.width) >= 240).map((i) => i.currentSrc || i.src).filter((s) => /^https?:|^data:image/.test(s));
          return { t, im, u: location.href }; })()`, true);
        if (r && r.t && r.t.length > 20) parts.push(r.t);
        for (const s of (r && r.im) || []) imgs.add(s);
        out.frames++;
      } catch {}
    }
    // 같은 글이 겉 페이지와 iframe에 겹치면 긴 쪽만
    parts.sort((a, b) => b.length - a.length);
    out.text = parts.filter((p, i) => !parts.slice(0, i).some((q) => q.includes(p.slice(0, 200)))).join("\n\n").slice(0, 60000);
    // 이미지 받기 (그 페이지의 세션으로)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hf-web-"));
    let k = 0;
    for (const s of Array.from(imgs).slice(0, maxImages)) {
      try {
        let buf, ext = ".jpg";
        if (s.startsWith("data:")) { const m = /^data:image\/(\w+);base64,(.*)$/.exec(s); if (!m) continue; buf = Buffer.from(m[2], "base64"); ext = "." + m[1].replace("jpeg", "jpg"); }
        else { const r = await ses.fetch(s); if (!r.ok) continue; buf = Buffer.from(await r.arrayBuffer()); const ct = r.headers.get("content-type") || ""; ext = /png/.test(ct) ? ".png" : /webp/.test(ct) ? ".webp" : /gif/.test(ct) ? ".gif" : ".jpg"; }
        if (buf.length < 8000) continue;
        const f = path.join(dir, String(++k).padStart(2, "0") + ext); fs.writeFileSync(f, buf); out.images.push(f);
      } catch {}
    }
    // 화면 모습도 한 장 (레이아웃 참고용)
    try { const img = await win.webContents.capturePage(); const f = path.join(dir, "00_screen.png"); fs.writeFileSync(f, img.toPNG()); out.shot = f; } catch {}
    out.dir = dir;
    return out;
  } finally { try { win.destroy(); } catch {} }
}
async function total(win) {
  let n = 0;
  for (const f of win.webContents.mainFrame.framesInSubtree) { try { n += await f.executeJavaScript("(document.body && document.body.innerText || '').length", true); } catch {} }
  return n;
}
// 읽은 내용을 자료 파일로 묶는다: 글은 .md, 이미지는 그대로 — 채팅의 첨부 파일처럼 프로젝트에 넣을 수 있게
function toFiles(r) {
  const host = (() => { try { return new URL(r.url).hostname.replace(/^www\./, ""); } catch { return "web"; } })();
  const md = path.join(r.dir, "웹자료_" + safe(r.title || host) + ".md");
  fs.writeFileSync(md, "# " + (r.title || host) + "\n\n원본: " + r.url + "\n읽은 시각: " + new Date().toLocaleString("ko-KR") + "\n\n" + r.text, "utf8");
  const imgs = r.images.map((f, i) => { const to = path.join(r.dir, "웹_" + safe(r.title || host).slice(0, 20) + "_" + String(i + 1).padStart(2, "0") + path.extname(f)); try { fs.renameSync(f, to); return to; } catch { return f; } });
  return [md].concat(imgs);
}
module.exports = { urlsIn, readUrl, toFiles };
