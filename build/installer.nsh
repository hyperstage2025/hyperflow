; 설치·업데이트 전에 실행 중인 예전 하이퍼 플로우(트레이에 숨어 있는 것 포함)를 닫는다
!macro hsKillOld
  nsExec::Exec 'taskkill /F /T /IM HyperStudio.exe'
  nsExec::Exec 'taskkill /F /T /IM HyperFlow.exe'
  nsExec::Exec 'taskkill /F /T /IM HyperFactory.exe'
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
; 설치 하나로 두 앱: 바탕화면·시작 메뉴에 하이퍼 플로우 / 하이퍼 팩토리(같은 프로그램 + --factory)
!macro customInstall
  ; 예전 따로 설치한 하이퍼 팩토리·예전 바로가기(내 바탕화면)를 정리하고 새로 만든다
  SetShellVarContext current
  Delete "$DESKTOP\HyperFlow.lnk"
  Delete "$DESKTOP\HyperFactory.lnk"
  Delete "$DESKTOP\하이퍼 플로우.lnk"
  SetShellVarContext all
  Delete "$DESKTOP\하이퍼 플로우.lnk"
  CreateShortCut "$DESKTOP\HyperFlow.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  CreateShortCut "$DESKTOP\HyperFactory.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--factory" "$INSTDIR\factory.ico" 0
  CreateShortCut "$SMPROGRAMS\HyperFactory.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--factory" "$INSTDIR\factory.ico" 0
!macroend
!macro customUnInstall
  Delete "$DESKTOP\HyperFlow.lnk"
  Delete "$DESKTOP\HyperFactory.lnk"
  Delete "$SMPROGRAMS\HyperFactory.lnk"
!macroend
