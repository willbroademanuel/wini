; Wini installer customisations (electron-builder NSIS, assisted mode).
;   Install:   Welcome > Terms > Install for > Location > Shortcuts > Installing > Finish
;   Uninstall: Goodbye > Clean up > Removing > Finish
; This file is included before the NSIS plugins are registered, so anything calling a plugin
; (WinShell, StdUtils via ${isUpdated}) lives inside a macro that electron-builder expands later.

!include nsDialogs.nsh
!include LogicLib.nsh

; ---- Page text: MUI reads the same names in both programs ----------------
!ifdef BUILD_UNINSTALLER
  !define MUI_WELCOMEPAGE_TITLE "Leaving already?"
  !define MUI_WELCOMEPAGE_TEXT "Oh... it's okay. Maybe your exams are done, or maybe you just need a break.$\r$\n$\r$\nThis will remove Wini from your computer. On the next page you can choose to take everything with you.$\r$\n$\r$\nClick Next to continue."
  !define MUI_FINISHPAGE_TITLE "Goodbye for now"
  !define MUI_FINISHPAGE_TEXT "Thank you for every question you let me help with. You did the hard part, I just pointed at things.$\r$\n$\r$\nWhenever a page stops making sense, I'm always here for you. Just come back.$\r$\n$\r$\nWith love, Wini"
!else
  !define MUI_WELCOMEPAGE_TITLE "Hi, I'm Wini!"
  !define MUI_WELCOMEPAGE_TEXT "Your little screen tutor.$\r$\n$\r$\nReading something and a word, formula or diagram doesn't make sense? Snip it, and I'll explain it right beside it, without you leaving your notes.$\r$\n$\r$\nThis will install Wini ${VERSION} on your computer. Click Next to continue."
  !define MUI_FINISHPAGE_TITLE "All set. Let's study!"
  !define MUI_FINISHPAGE_TEXT "Wini is installed and waits quietly in the system tray.$\r$\n$\r$\nPress Alt+Shift+S anywhere and drag over what you want explained, or highlight text and press Alt+Shift+A.$\r$\n$\r$\nThe first time, Settings opens so you can add an API key."
  !define MUI_FINISHPAGE_RUN_TEXT "Open Wini now"
!endif
!define MUI_LICENSEPAGE_CHECKBOX
!define MUI_LICENSEPAGE_CHECKBOX_TEXT "I understand and accept these terms"

; electron-builder expands this after every page is declared, so the artwork callbacks live here.
!macro customHeader
  BrandingText "WatuLab Digital"
  ; Without this Windows draws the installer at 100% and stretches the whole window, text included,
  ; which looks blurry and pixelated on scaled displays.
  ManifestDPIAware true

  ; electron-builder sets "nevershow"; "hide" adds a Show details button under the progress bar, like Sunrise.
  ShowInstDetails hide
  !ifdef BUILD_UNINSTALLER
    ShowUninstDetails hide
  !endif

  !ifdef BUILD_UNINSTALLER
    Function un.WiniGuiInit
      !insertmacro WiniHeader
    FunctionEnd
    Function un.WiniByeShow
      !insertmacro WiniSide bye $mui.WelcomePage.Image
    FunctionEnd
    Function un.WiniByeFinishShow
      !insertmacro WiniSide bye $mui.FinishPage.Image
    FunctionEnd
  !else
    Function WiniGuiInit
      !insertmacro WiniHeader
    FunctionEnd
    Function WiniWelcomeShow
      !insertmacro WiniSide hello $mui.WelcomePage.Image
    FunctionEnd
    Function WiniFinishShow
      !insertmacro WiniSide shy $mui.FinishPage.Image
    FunctionEnd

    ; The app arrives as one archive that unpacks silently, so once it has landed this lists every
    ; file in the details box. Push "" for $INSTDIR itself; it recurses into subfolders.
    Function WiniListFiles
      Exch $R0
      Push $R1
      Push $R2
      FindFirst $R1 $R2 "$INSTDIR$R0\*.*"
      ${DoWhile} $R2 != ""
        ${If} $R2 != "."
        ${AndIf} $R2 != ".."
          ${If} ${FileExists} "$INSTDIR$R0\$R2\*.*"
            Push "$R0\$R2"
            Call WiniListFiles
          ${Else}
            StrCpy $R2 "$R0\$R2" "" 1
            DetailPrint "Installed: $R2"
          ${EndIf}
        ${EndIf}
        FindNext $R1 $R2
      ${Loop}
      FindClose $R1
      Pop $R2
      Pop $R1
      Pop $R0
    FunctionEnd
  !endif
!macroend

; ---- Sharp artwork ------------------------------------------------------------
; MUI stretches bitmaps with nearest-neighbour scaling, so at 125-250% display scaling they look
; pixelated. scripts/make-installer-art.mjs renders every image at each scale; these macros
; measure the real control and load the matching file, so nothing is ever resized much.
!define WINI_ART "${BUILD_RESOURCES_DIR}\installer\art"
!ifdef BUILD_UNINSTALLER
  !define MUI_CUSTOMFUNCTION_UNGUIINIT un.WiniGuiInit
!else
  !define MUI_CUSTOMFUNCTION_GUIINIT WiniGuiInit
!endif

; Client width of control HWND in pixels -> $2. Uses $1 and $3; callers save them.
; (The handle goes through $3 because System::Call can't parse "$mui.X.Image," inside its string.)
!macro WiniWidth HWND
  StrCpy $3 ${HWND}
  System::Call '*(i, i, i, i) p .r1'
  System::Call 'user32::GetClientRect(p r3, p r1)'
  System::Call '*$1(i, i, i .r2, i)'
  System::Free $1
!macroend

; Sidebar (164 x 314 at 100%) for a welcome or finish page. KIND: hello, shy or bye.
!macro WiniSide KIND HWND
  Push $1
  Push $2
  Push $3
  !insertmacro WiniWidth ${HWND}
  ${If} $2 < 185
    File "/oname=$PLUGINSDIR\wini-${KIND}.bmp" "${WINI_ART}\side-${KIND}-164.bmp"
  ${ElseIf} $2 < 226
    File "/oname=$PLUGINSDIR\wini-${KIND}.bmp" "${WINI_ART}\side-${KIND}-205.bmp"
  ${ElseIf} $2 < 267
    File "/oname=$PLUGINSDIR\wini-${KIND}.bmp" "${WINI_ART}\side-${KIND}-246.bmp"
  ${ElseIf} $2 < 308
    File "/oname=$PLUGINSDIR\wini-${KIND}.bmp" "${WINI_ART}\side-${KIND}-287.bmp"
  ${ElseIf} $2 < 370
    File "/oname=$PLUGINSDIR\wini-${KIND}.bmp" "${WINI_ART}\side-${KIND}-328.bmp"
  ${Else}
    File "/oname=$PLUGINSDIR\wini-${KIND}.bmp" "${WINI_ART}\side-${KIND}-410.bmp"
  ${EndIf}
  ${NSD_SetStretchedImage} ${HWND} "$PLUGINSDIR\wini-${KIND}.bmp" $3
  Pop $3
  Pop $2
  Pop $1
!macroend

; Header (150 x 57 at 100%), top right of the inner pages.
!macro WiniHeader
  Push $0
  Push $1
  Push $2
  Push $3
  GetDlgItem $0 $HWNDPARENT 1046
  !insertmacro WiniWidth $0
  ${If} $2 < 170
    File "/oname=$PLUGINSDIR\wini-header.bmp" "${WINI_ART}\header-150.bmp"
  ${ElseIf} $2 < 207
    File "/oname=$PLUGINSDIR\wini-header.bmp" "${WINI_ART}\header-188.bmp"
  ${ElseIf} $2 < 245
    File "/oname=$PLUGINSDIR\wini-header.bmp" "${WINI_ART}\header-225.bmp"
  ${ElseIf} $2 < 282
    File "/oname=$PLUGINSDIR\wini-header.bmp" "${WINI_ART}\header-263.bmp"
  ${ElseIf} $2 < 338
    File "/oname=$PLUGINSDIR\wini-header.bmp" "${WINI_ART}\header-300.bmp"
  ${Else}
    File "/oname=$PLUGINSDIR\wini-header.bmp" "${WINI_ART}\header-375.bmp"
  ${EndIf}
  SetBrandingImage /IMGID=1046 /RESIZETOFIT "$PLUGINSDIR\wini-header.bmp"
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

; ---- Install: welcome (eyes open) and finish (shy smile) ------------------------
; The SHOW callbacks themselves are in customHeader, after MUI has declared the page variables.
!macro customWelcomePage
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW WiniWelcomeShow
  !insertmacro MUI_PAGE_WELCOME
!macroend

; Same as electron-builder's default finish page, plus the shy sidebar.
!macro customFinishPage
  !ifndef HIDE_RUN_AFTER_FINISH
    Function StartApp
      ${if} ${isUpdated}
        StrCpy $1 "--updated"
      ${else}
        StrCpy $1 ""
      ${endif}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    FunctionEnd

    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !endif

  !define MUI_FINISHPAGE_LINK "A product of WatuLab Digital - watulab.com"
  !define MUI_FINISHPAGE_LINK_LOCATION "https://watulab.com"
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW WiniFinishShow
  !insertmacro MUI_PAGE_FINISH
!macroend

; ---- Install: Shortcuts page ------------------------------------------------
; electron-builder creates both shortcuts; customInstall removes the ones the user unticked.
; Empty means "keep", so silent installs and updates (which skip this page) keep them.
!ifndef BUILD_UNINSTALLER
  ; Defining customCheckAppRunning (below) makes electron-builder skip these, but its default check needs them.
  !include "getProcessInfo.nsh"
  Var pid

  Var WiniDesktopBox
  Var WiniMenuBox
  Var WiniNoDesktop
  Var WiniNoMenu

  !macro customPageAfterChangeDir
    Page custom WiniShortcutsShow WiniShortcutsLeave

    Function WiniShortcutsShow
      ${if} ${isUpdated}
        Abort
      ${endif}
      !insertmacro MUI_HEADER_TEXT "Shortcuts" "Where would you like to find Wini?"
      nsDialogs::Create 1018
      Pop $0
      ${NSD_CreateLabel} 0 0 100% 24u "Wini lives in the system tray once it's running. Pick any extra places you'd like a shortcut:"
      Pop $0
      ${NSD_CreateCheckbox} 0 34u 100% 12u "Create a &desktop shortcut"
      Pop $WiniDesktopBox
      ${NSD_CreateCheckbox} 0 52u 100% 12u "Add to the &Start menu"
      Pop $WiniMenuBox
      ${if} $WiniNoDesktop != "1"
        ${NSD_Check} $WiniDesktopBox
      ${endif}
      ${if} $WiniNoMenu != "1"
        ${NSD_Check} $WiniMenuBox
      ${endif}
      nsDialogs::Show
    FunctionEnd

    Function WiniShortcutsLeave
      ${NSD_GetState} $WiniDesktopBox $0
      ${NSD_GetState} $WiniMenuBox $1
      StrCpy $WiniNoDesktop ""
      StrCpy $WiniNoMenu ""
      ${if} $0 != ${BST_CHECKED}
        StrCpy $WiniNoDesktop "1"
      ${endif}
      ${if} $1 != ${BST_CHECKED}
        StrCpy $WiniNoMenu "1"
      ${endif}
    FunctionEnd
  !macroend

  ; Runs as installing starts (not when the wizard opens, so cancelling changes nothing).
  ; Wini 0.1.0 shipped as com.wini.app; Windows tracks installs by app ID, so remove that copy
  ; quietly instead of leaving a second "Wini" in Apps. Chats and settings are untouched.
  !macro customCheckAppRunning
    ; electron-builder turns the details list off as installing starts; turn it back on so
    ; Show details has something to show.
    SetDetailsPrint both
    DetailPrint "Getting ready to install Wini ${VERSION}..."
    !insertmacro IS_POWERSHELL_AVAILABLE
    !insertmacro _CHECK_APP_RUNNING
    ReadRegStr $R0 HKCU "Software\f708c763-a50a-56ab-806b-e36cb75b6c90" InstallLocation
    ${if} $R0 != ""
    ${andIf} ${FileExists} "$R0\Uninstall Wini.exe"
      ExecWait '"$R0\Uninstall Wini.exe" /S /currentuser _?=$R0'
      Delete "$R0\Uninstall Wini.exe"
      RMDir "$R0"
    ${endif}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.wini.app"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.wini.app"
  !macroend

  ; Runs right after the app files are unpacked into $INSTDIR. Also turns details back on here,
  ; because an elevated "for all users" install skips customCheckAppRunning.
  !macro customFiles_x64
    SetDetailsPrint both
    DetailPrint "Unpacked Wini into $INSTDIR"
    Push ""
    Call WiniListFiles
  !macroend

  !macro customInstall
    ${if} $WiniNoDesktop == "1"
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
    ${endif}
    ${if} $WiniNoMenu == "1"
      WinShell::UninstShortcut "$newStartMenuLink"
      Delete "$newStartMenuLink"
      StrCpy $launchLink "$appExe"
    ${endif}
    System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
  !macroend
!endif

; ---- Uninstall: Clean up page -------------------------------------------------
; Off by default; updates run the old uninstaller silently and must never wipe anything.
!ifdef BUILD_UNINSTALLER
  Var WiniWipeBox
  Var WiniWipe

  !macro customUnWelcomePage
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.WiniByeShow
    !insertmacro MUI_UNPAGE_WELCOME
    UninstPage custom un.WiniCleanShow un.WiniCleanLeave

    Function un.WiniCleanShow
      !insertmacro MUI_HEADER_TEXT "Clean up" "Do you want to take everything with you?"
      nsDialogs::Create 1018
      Pop $0
      ${NSD_CreateLabel} 0 0 100% 30u "Wini keeps a few things on this computer so it's ready when you come back. Leave the box empty to keep them, or tick it to remove every trace of Wini."
      Pop $0
      ${NSD_CreateCheckbox} 0 38u 100% 12u "Also delete all my Wini data"
      Pop $WiniWipeBox
      ${NSD_CreateLabel} 12u 54u -12u 44u "-  Saved chats and snips$\r$\n-  Settings and shortcuts$\r$\n-  API keys (stored encrypted)$\r$\n-  Wini's cache in %APPDATA%\Wini"
      Pop $0
      ${NSD_CreateLabel} 0 104u 100% 20u "This can't be undone. Your API keys stay valid with each provider; delete them there if you no longer need them."
      Pop $0
      SetCtlColors $0 0x6B6680 transparent
      ${if} $WiniWipe == "1"
        ${NSD_Check} $WiniWipeBox
      ${endif}
      nsDialogs::Show
    FunctionEnd

    Function un.WiniCleanLeave
      ${NSD_GetState} $WiniWipeBox $0
      StrCpy $WiniWipe ""
      ${if} $0 == ${BST_CHECKED}
        StrCpy $WiniWipe "1"
      ${endif}
    FunctionEnd
  !macroend

  ; Inserted right before the uninstaller's finish page, which takes this SHOW callback.
  !macro customUninstallPage
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.WiniByeFinishShow
  !macroend

  !macro customUnInstall
    ${ifNot} ${isUpdated}
      ; The app is gone, so its "start with Windows" entry would point nowhere.
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${APP_ID}"
      ${if} $WiniWipe == "1"
        ; Electron keeps app data per user, even for an all-users install.
        SetShellVarContext current
        RMDir /r "$APPDATA\Wini"
        RMDir /r "$LOCALAPPDATA\wini-updater"
        ${if} $installMode == "all"
          SetShellVarContext all
        ${endif}
      ${endif}
    ${endif}
  !macroend
!endif
