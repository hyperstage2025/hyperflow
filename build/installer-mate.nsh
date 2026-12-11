; 하이퍼 메이트(팀 메신저) — 하이퍼 플로우와 따로 설치되는 앱
!macro hsKillOld
  nsExec::Exec 'taskkill /F /T /IM HyperMate.exe'
  Sleep 600
!macroend
!macro preInit
  SetRegView 64
  WriteRegExpandStr HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\HyperMate"
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\HyperMate"
  SetRegView 32
  WriteRegExpandStr HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\HyperMate"
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\HyperMate"
!macroend
!macro customInit
  !insertmacro hsKillOld
!macroend
!macro customUnInit
  !insertmacro hsKillOld
!macroend
!macro customInstall
  ; 예전(플로우와 한 설치였던) 하이퍼 팩토리 바로가기 정리
  SetShellVarContext current
  Delete "$DESKTOP\HyperFactory.lnk"
  Delete "$DESKTOP\HyperMate.lnk"
  SetShellVarContext all
  Delete "$DESKTOP\HyperFactory.lnk"
  Delete "$SMPROGRAMS\HyperFactory.lnk"
  CreateShortCut "$DESKTOP\HyperMate.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\factory.ico" 0
!macroend
!macro customUnInstall
  Delete "$DESKTOP\HyperMate.lnk"
!macroend
