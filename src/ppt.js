// Storyboard PPT export. Fills the team's original PowerPoint template through PowerPoint itself
// (tools/make_storyboard_ppt.ps1), so the template's look is kept exactly as it is.
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

function exportPpt({ toolsDir, dataPath, templatePath, outPath }) {
  return new Promise((resolve, reject) => {
    const script = path.join(toolsDir, "make_storyboard_ppt.ps1");
    if (process.platform !== "win32") return reject(new Error("PPT 스토리보드 자동 생성은 윈도우(PowerPoint 설치)에서만 됩니다. 맥에서는 스토리보드 이미지를 내보내 PowerPoint/Keynote에 넣어 주세요."));
    if (!fs.existsSync(script)) return reject(new Error("PPT 도구 파일을 찾을 수 없습니다: " + script));
    if (!fs.existsSync(templatePath)) return reject(new Error("PPT 양식 파일을 찾을 수 없습니다: " + templatePath));
    const ps = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-Data", dataPath, "-Template", templatePath, "-Out", outPath], { windowsHide: true });
    let out = "", err = "";
    ps.stdout.on("data", (d) => (out += d.toString()));
    ps.stderr.on("data", (d) => (err += d.toString()));
    ps.on("error", (e) => reject(new Error("PowerShell을 실행할 수 없습니다: " + e.message)));
    ps.on("close", (code) => {
      if (code === 0 && fs.existsSync(outPath)) {
        const warnings = out.split(/\r?\n/).filter((l) => l.trim().startsWith("- ")).map((l) => l.trim().slice(2));
        resolve({ outPath, warnings });
      } else {
        const hint = /PowerPoint\.Application|80040154|ComObject/i.test(err) ? " (이 PC에 Microsoft PowerPoint가 설치되어 있어야 합니다)" : "";
        reject(new Error("PPT를 만들지 못했습니다" + hint + ": " + (err || out).trim().slice(0, 400)));
      }
    });
  });
}

module.exports = { exportPpt };
