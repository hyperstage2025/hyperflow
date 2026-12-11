; 설치·업데이트 전에 실행 중인 예전 하이퍼 플로우(트레이에 숨어 있는 것 포함)를 닫는다
!macro hsKillOld
  nsExec::Exec 'taskkill /F /T /IM HyperStudio.exe'
  nsExec::Exec 'taskkill /F /T /IM HyperFlow.exe'
  Sleep 800
!macroend
; 설치 폴더: 예전 이름(HyperStudio)을 기억하지 않고 항상 Program Files\HyperFlow 로
!macro preInit
  SetRegView 64
  WriteRegExpandStr HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\HyperFlow"
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\HyperFlow"
  SetRegView 32
  WriteRegExpandStr HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\HyperFlow"
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\HyperFlow"
!macroend
!macro customInit
  !insertmacro hsKillOld
!macroend
!macro customUnInit
  !insertmacro hsKillOld
!macroend
; 하이퍼 플로우만 설치 (하이퍼 메이트는 따로 설치하는 별개 앱) — 예전 한 설치였던 팩토리 바로가기는 정리
!macro customInstall
  SetShellVarContext current
  Delete "$DESKTOP\HyperFlow.lnk"
  Delete "$DESKTOP\HyperFactory.lnk"
  Delete "$DESKTOP\하이퍼 플로우.lnk"
  SetShellVarContext all
  Delete "$DESKTOP\하이퍼 플로우.lnk"
  Delete "$DESKTOP\HyperFactory.lnk"
  Delete "$SMPROGRAMS\HyperFactory.lnk"
  CreateShortCut "$DESKTOP\HyperFlow.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
!macroend
!macro customUnInstall
  Delete "$DESKTOP\HyperFlow.lnk"
!macroend
