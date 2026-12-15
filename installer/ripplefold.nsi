; Ripplefold — Windows installer (NSIS 3, Unicode)
; Per-user install (no admin rights). Uninstalling brings the Windows desktop back exactly as it was.
Unicode true
ManifestDPIAware true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "0.2.0"
!endif
!define APPNAME "Ripplefold"
!define EXE "Ripplefold.exe"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ripplefold"
!define OLDKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SuMasaustu"
!define SRC "..\dist\win-unpacked"

Name "${APPNAME}"
OutFile "..\dist\Ripplefold-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\Ripplefold"
InstallDirRegKey HKCU "${UNKEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Ripplefold ${VERSION}"

!define MUI_ICON "..\build\icon.ico"
!define MUI_UNICON "..\build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Ripplefold setup"
!define MUI_WELCOMEPAGE_TEXT "Ripplefold shows the folders on your Windows desktop as drops on a water surface, on top of your own wallpaper.$\r$\n$\r$\nNo files are moved or changed. While it runs, only the Windows desktop icons are hidden.$\r$\n$\r$\nTo turn it off: the drop icon next to the clock, or Settings > Turn off Ripplefold. Uninstalling brings your desktop back exactly as it was."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Start Ripplefold now"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductName" "Ripplefold"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileDescription" "Ripplefold Setup"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "LegalCopyright" "Yunus"

; Make the Windows desktop icons visible again (only shows that window, changes no setting)
!macro RfShowIcons UN
Function ${UN}RfShowIcons
  ; leave it alone if the user hid desktop icons in Windows themselves
  ClearErrors
  ReadRegDWORD $R4 HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced" "HideIcons"
  IfErrors +2
  IntCmp $R4 1 done
  StrCpy $R1 0
  FindWindow $R0 "Progman" ""
  StrCmp $R0 0 scan
  FindWindow $R1 "SHELLDLL_DefView" "" $R0
  StrCmp $R1 0 scan found
  scan:
    StrCpy $R2 0
  loop:
    FindWindow $R2 "WorkerW" "" 0 $R2
    StrCmp $R2 0 done
    FindWindow $R1 "SHELLDLL_DefView" "" $R2
    StrCmp $R1 0 loop found
  found:
    FindWindow $R3 "SysListView32" "" $R1
    StrCmp $R3 0 done
    ShowWindow $R3 5
  done:
FunctionEnd
!macroend
!insertmacro RfShowIcons ""
!insertmacro RfShowIcons "un."

!macro RfStopApp
  ; close it if running (the watchdog brings the icons back right away)
  nsExec::Exec 'taskkill /IM "${EXE}" /F'
  Pop $0
  nsExec::Exec 'taskkill /IM "SuMasaustu.exe" /F'
  Pop $0
  Sleep 1500
!macroend

; The earlier build was called "Su Masaüstü": remove it quietly (its files and settings only)
Function RemoveOldBuild
  ClearErrors
  ReadRegStr $R0 HKCU "${OLDKEY}" "InstallLocation"
  IfErrors noold
  StrCmp $R0 "" noold
  IfFileExists "$R0\Kaldir.exe" 0 +3
    ExecWait '"$R0\Kaldir.exe" /S _?=$R0'
    Delete "$R0\Kaldir.exe"
  RMDir /r "$R0"
  noold:
  DeleteRegKey HKCU "${OLDKEY}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SuMasaustu"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "SuMasaustu"
  Delete "$SMPROGRAMS\Su Masaüstü.lnk"
  RMDir /r "$APPDATA\Su Masaüstü"
  Call RfShowIcons
FunctionEnd

Section "Install"
  !insertmacro RfStopApp
  Call RemoveOldBuild
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Ripplefold.exe"
  CreateShortCut "$SMPROGRAMS\Ripplefold.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Ripplefold"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "Yunus"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall Ripplefold.exe"'
  WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall Ripplefold.exe" /S'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  !insertmacro RfStopApp
  Call un.RfShowIcons
  ; "Start with Windows" entry
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Ripplefold"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Ripplefold"
  Delete "$SMPROGRAMS\Ripplefold.lnk"
  RMDir /r "$INSTDIR"
  ; the app's own settings (state.json, sort orders). Files on the desktop are never touched.
  RMDir /r "$APPDATA\Ripplefold"
  DeleteRegKey HKCU "${UNKEY}"
  Call un.RfShowIcons
SectionEnd
