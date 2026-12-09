// 설치 용량 줄이기: 앱이 쓰지 않는 WebGPU용 셰이더 컴파일러(D3D12 DXC, 약 28MB)를 뺀다 — 3D는 WebGL(D3D11, d3dcompiler_47)로 그린다
const fs = require("fs"), path = require("path");
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== "win32") return;
  for (const f of ["dxcompiler.dll", "dxil.dll"]) { const p = path.join(ctx.appOutDir, f); try { if (fs.existsSync(p)) { fs.unlinkSync(p); console.log("afterPack: removed", f); } } catch (e) { console.log("afterPack: keep", f, e.message); } }
};
