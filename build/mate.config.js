// 하이퍼 메이트(팀 메신저) 설치 파일 — 하이퍼 플로우와 같은 코드, 따로 설치되는 별개 앱
// 사용: npx electron-builder --config build/mate.config.js --win nsis --x64
const base = JSON.parse(JSON.stringify(require("../package.json").build));
module.exports = Object.assign(base, {
  appId: "kr.hyperstage.hypermate",
  productName: "HyperMate",
  extraMetadata: { hfApp: "factory" },
  directories: { output: "dist-mate", buildResources: "build" },
  win: Object.assign({}, base.win, { icon: "build/factory.ico", artifactName: "HyperMate-Setup-${version}.${ext}", extraFiles: [{ from: "build/factory.ico", to: "factory.ico" }] }),
  nsis: Object.assign({}, base.nsis, { shortcutName: "HyperMate", uninstallDisplayName: "하이퍼 메이트", installerIcon: "build/factory.ico", uninstallerIcon: "build/factory.ico", include: "build/installer-mate.nsh" }),
  mac: Object.assign({}, base.mac, { icon: "build/factory.png", artifactName: "HyperMate-mac-${arch}-${version}.${ext}", extendInfo: { CFBundleDisplayName: "HyperMate", NSHumanReadableCopyright: "HYPERSTAGE" } }),
});
