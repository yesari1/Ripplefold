; Ripplefold — Windows installer (NSIS 3, Unicode)
; Per-user install (no admin rights). Uninstalling brings the Windows desktop back exactly as it was.
Unicode true
ManifestDPIAware true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "..\dist\ripplefold-inventory.nsh"

!ifndef VERSION
  !define VERSION "0.2.0"
!endif
!define APPNAME "Ripplefold"
!define EXE "Ripplefold.exe"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ripplefold"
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
!insertmacro RfShowIcons "un."

!macro RfStopApp
  ; close it if running (the watchdog brings the icons back right away)
  nsExec::Exec 'taskkill /IM "${EXE}" /F'
  Pop $0
  Sleep 1500
!macroend

; Do not run the Su Masaüstü uninstaller or delete its directory or settings.
; Both install and uninstall refuse reparse points in the paths they touch.
!macro RfPathChecks Prefix
Function ${Prefix}RfCheckPath
  ; $R3 is the full path. Missing paths are safe; unexpected errors are not.
  System::Call 'kernel32::GetFileAttributesW(w r13) i .r14 ?e'
  Pop $R5
  IntCmp $R4 -1 rf_missing
  IntOp $R4 $R4 & 0x400
  IntCmp $R4 0 rf_safe rf_bad rf_bad
  rf_missing:
  StrCmp $R5 2 rf_safe
  StrCmp $R5 3 rf_safe
  rf_bad:
  SetErrorLevel 11
  MessageBox MB_OK|MB_ICONSTOP "Ripplefold could not safely access $R3. No installation files were changed." /SD IDOK
  Abort
  rf_safe:
FunctionEnd

Function ${Prefix}RfCheckRoot
  ; The NSIS instruction requires an existing path; the Win32 API also
  ; canonicalizes a not-yet-created installation directory.
  StrCpy $R3 $INSTDIR
  StrCpy $R4 $R3 2 1
  StrCmp $R4 ":\\" 0 rf_badroot
  System::Call 'kernel32::GetFullPathNameW(w r13, i ${NSIS_MAX_STRLEN}, w .r14, p 0) i .r15'
  IntCmp $R5 0 rf_badroot rf_badroot
  IntCmp $R5 ${NSIS_MAX_STRLEN} rf_badroot 0 rf_badroot
  StrCpy $INSTDIR $R4
  StrCpy $R3 $INSTDIR
  StrCpy $R4 $R3 2 1
  StrCmp $R4 ":\" 0 rf_badroot
  StrLen $R4 $R3
  IntCmp $R4 3 rf_badroot rf_badroot rf_checkparent
  rf_checkparent:
  Call ${Prefix}RfCheckPath
  ${GetParent} "$R3" $R4
  StrLen $R5 $R4
  IntCmp $R5 3 rf_rootdone rf_rootdone
  StrCmp $R4 $R3 rf_rootdone
  StrCpy $R3 $R4
  Goto rf_checkparent
  rf_badroot:
  SetErrorLevel 12
  MessageBox MB_OK|MB_ICONSTOP "Choose a Ripplefold folder on a local drive, not the drive root." /SD IDOK
  Abort
  rf_rootdone:
FunctionEnd
!macroend
!insertmacro RfPathChecks ""
!insertmacro RfPathChecks "un."

!macro RfValidateDestination
  ; A previous Ripplefold install must be repaired at the same location so
  ; its old uninstaller is replaced. New installs may only use empty folders.
  ReadRegStr $1 HKCU "${UNKEY}" "InstallLocation"
  StrCmp $1 "" rf_new_install
  GetFullPathName $1 "$1"
  StrCmp $INSTDIR $1 0 rf_wrong_dir
  IfFileExists "$INSTDIR\${EXE}" 0 rf_new_install
  IfFileExists "$INSTDIR\Uninstall Ripplefold.exe" rf_destination_ok
  rf_new_install:
  System::Call 'kernel32::GetFileAttributesW(w "$INSTDIR") i .r3'
  IntCmp $3 -1 rf_destination_ok
  ClearErrors
  FindFirst $1 $2 "$INSTDIR\*"
  IfErrors rf_wrong_dir
  rf_dir_next:
    StrCmp $2 "" rf_close_dir
    StrCmp $2 "." rf_scan_next
    StrCmp $2 ".." rf_scan_next
    FindClose $1
    Goto rf_wrong_dir
  rf_scan_next:
    FindNext $1 $2
    IfErrors rf_close_dir
    Goto rf_dir_next
  rf_close_dir:
    FindClose $1
    Goto rf_destination_ok
  rf_wrong_dir:
    SetErrorLevel 13
    MessageBox MB_OK|MB_ICONSTOP "For a new installation, choose an empty folder. For an update, use the existing Ripplefold folder." /SD IDOK
    Abort
  rf_destination_ok:
!macroend

Section "Install"
  Call RfCheckRoot
  !insertmacro RfValidateDestination
  !insertmacro RfCheckInventory ""
  !insertmacro RfStopApp
  SetOutPath "$INSTDIR"
  ClearErrors
  WriteUninstaller "$INSTDIR\Uninstall Ripplefold.exe"
  IfErrors rf_write_failed
  File /r "${SRC}\*.*"
  IfErrors rf_write_failed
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
  Goto rf_install_done
  rf_write_failed:
  SetErrorLevel 14
  MessageBox MB_OK|MB_ICONSTOP "Ripplefold could not finish writing its installation files." /SD IDOK
  Abort
  rf_install_done:
SectionEnd

Section "Uninstall"
  Call un.RfCheckRoot
  ReadRegStr $1 HKCU "${UNKEY}" "InstallLocation"
  StrCmp $1 "" rf_uninstall_wrong_dir
  GetFullPathName $1 "$1"
  StrCmp $INSTDIR $1 rf_uninstall_expected_dir
  rf_uninstall_wrong_dir:
    SetErrorLevel 15
    MessageBox MB_OK|MB_ICONSTOP "This uninstaller is not in the registered Ripplefold folder." /SD IDOK
    Abort
  rf_uninstall_expected_dir:
  !insertmacro RfCheckInventory "un."
  !insertmacro RfStopApp
  Call un.RfShowIcons
  SetOutPath "$TEMP"
  !insertmacro RfDeleteInventory
  !insertmacro RfVerifyRemoval
  ; Preserve user settings and any unrecognized files (including legacy data).
  Delete "$INSTDIR\Uninstall Ripplefold.exe"
  RMDir "$INSTDIR"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Ripplefold"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Ripplefold"
  Delete "$SMPROGRAMS\Ripplefold.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  Call un.RfShowIcons
  Goto rf_uninstall_done
  rf_files_remain:
    SetErrorLevel 16
    MessageBox MB_OK|MB_ICONSTOP "Some Ripplefold files could not be removed. Close Ripplefold and try again." /SD IDOK
    Abort
  rf_uninstall_done:
SectionEnd
