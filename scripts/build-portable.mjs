import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import esbuild from "esbuild";

const ROOT = process.cwd();
const RELEASE_ROOT = path.join(ROOT, "release");
const PORTABLE_DIR = path.join(RELEASE_ROOT, "KickoffHub-Portable-win64");
const ZIP_PATH = path.join(RELEASE_ROOT, "KickoffHub-Portable-win64.zip");

const SIGNED_NODE_EXE = process.execPath;

console.log("[1/5] Preparing clean portable release folder...");
fs.rmSync(PORTABLE_DIR, { recursive: true, force: true });
fs.rmSync(ZIP_PATH, { force: true });
fs.mkdirSync(path.join(PORTABLE_DIR, "runtime"), { recursive: true });
fs.mkdirSync(path.join(PORTABLE_DIR, "app"), { recursive: true });

console.log("[2/5] Bundling desktop daemon into single zero-dependency app/daemon.cjs...");
await esbuild.build({
  entryPoints: [path.join(ROOT, "desktop", "src", "daemon.ts")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  minify: true,
  outfile: path.join(PORTABLE_DIR, "app", "daemon.cjs"),
});

console.log("[3/5] Copying compiled production frontend (dist/) & signed Node.js runtime...");
fs.cpSync(path.join(ROOT, "dist"), path.join(PORTABLE_DIR, "app", "dist"), { recursive: true });
fs.copyFileSync(SIGNED_NODE_EXE, path.join(PORTABLE_DIR, "runtime", "node.exe"));
const iconSrc = path.join(ROOT, "src-tauri", "icons", "icon.ico");
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(PORTABLE_DIR, "app", "icon.ico"));
}

console.log("[4/5] Writing zero-install signed launchers & teammate guide...");

const kickoffCmd = `@echo off
setlocal
title Kickoff Hub
cd /d "%~dp0"

set "NODE_BIN=%~dp0runtime\\node.exe"
set "DAEMON_JS=%~dp0app\\daemon.cjs"
set "KICKOFF_DIST_DIR=%~dp0app\\dist"
set "KICKOFF_APP_PORT=43120"

:: Cleanly stop any stale Kickoff Hub daemon before starting this build
powershell -NoProfile -WindowStyle Hidden -Command "try{Invoke-WebRequest -UseBasicParsing -Method POST http://127.0.0.1:43120/api/shutdown -TimeoutSec 1 | Out-Null; Start-Sleep -Milliseconds 350}catch{}"

:: Start signed OpenJS Node.js backend hidden (no extra console window)
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -WindowStyle Hidden -FilePath $env:NODE_BIN -ArgumentList ('\\"' + $env:DAEMON_JS + '\\"')"

:: Wait up to 8s for local controller to come ready
powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 32;$i++){try{$r=Invoke-WebRequest -UseBasicParsing http://127.0.0.1:43120/api/safety -TimeoutSec 1;if($r.StatusCode -eq 200){exit 0}}catch{};Start-Sleep -Milliseconds 250}"

set "EDGE_EXE=C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
if not exist "%EDGE_EXE%" set "EDGE_EXE=C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"

if exist "%EDGE_EXE%" (
  :: Launch dedicated chromeless native Edge App window & wait until closed
  "%EDGE_EXE%" --app=http://127.0.0.1:43120 --window-size=1360,840 --user-data-dir="%LOCALAPPDATA%\\KickoffHub\\app-profile" --no-first-run --disable-features=msEdgeSidebarV2
  :: Cleanly shut down background daemon + RLBotServer when window closes (0 MB residue)
  powershell -NoProfile -WindowStyle Hidden -Command "try{Invoke-WebRequest -UseBasicParsing -Method POST http://127.0.0.1:43120/api/shutdown -TimeoutSec 2 | Out-Null}catch{}"
) else (
  start "" "http://127.0.0.1:43120"
)
endlocal
exit /b 0
`;

const silentVbs = `Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)
rootDir = fso.GetParentFolderName(appDir)
WshShell.Run Chr(34) & rootDir & "\\KickoffHub.cmd" & Chr(34), 0, False
`;

const shortcutCmd = `@echo off
setlocal
set "APP_DIR=%~dp0"
set "APP_DIR=%APP_DIR:~0,-1%"
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\\Kickoff Hub.lnk'); $s.TargetPath = 'wscript.exe'; $s.Arguments = '\"%APP_DIR%\\app\\KickoffHub-Silent.vbs\"'; $s.WorkingDirectory = '%APP_DIR%'; $s.IconLocation = '%APP_DIR%\\app\\icon.ico'; $s.Description = 'Kickoff Hub — Offline Rocket League & RLBot Multiplayer'; $s.Save()"
echo.
echo [Kickoff Hub] Desktop shortcut created! You can now launch Kickoff Hub straight from your Desktop.
timeout /t 3 >nul
exit /b 0
`;

const howToTxt = `======================================================================
  KICKOFF HUB — OFFLINE ROCKET LEAGUE & RLBOT MULTIPLAYER (PORTABLE)
======================================================================

NO INSTALL REQUIRED - NO NODE.JS, NO PYTHON, NO HAMACHI, NO RADMIN!
The only program inside is node.exe, digitally signed by the OpenJS
Foundation, so Windows Smart App Control lets it run.

BEFORE UNZIPPING (IMPORTANT FOR WINDOWS 11 SMART APP CONTROL!):
  Because browsers tag downloaded .zip files from the internet,
  Windows 11 Smart App Control blocks .cmd scripts unless you unblock
  the zip FIRST:
    1. Right-click "KickoffHub-Portable-win64.zip" -> Properties
    2. Tick "Unblock" at the bottom -> click Apply -> OK
    3. NOW extract the zip and double-click "KickoffHub.cmd"

HOW TO PLAY PRIVATE MULTIPLAYER WITH FRIENDS (ZERO EAC!):
1. Double-click "KickoffHub.cmd".
2. Click "Finish Setup" -> click "Check Latest" or "Install / Update All"
   (at minimum install "RLBot v5 Server Core (~6 MB)" for Cloud Bots).
3. On Tactical Pitch (left rail) pick Steam or Epic Games.
   (Epic tip: add "-noeac" once in Epic Library -> Rocket League -> Manage -> Launch Options.)
4. Click "Friends" (Tab key) -> share Friend Code or join your squad's KICK-XXXX code.
5. Vote 1v1 / 2v2 / 3v3 (including 3v3 vs 3 Bots) & Diamond / Champ / GC-SSL,
   then press "Launch Offline Match"!

LIVE FRIENDS SERVER (ALREADY PRE-CONFIGURED):
  wss://kickoff-hub.dreccandevelopment.workers.dev/ws

SAFETY GUARANTEE:
  Kickoff Hub launches strictly through RLBotServer.exe v5 (Steam / Epic / Heroic / Legendary
  No-EAC mode) and NEVER launches RocketLeague_EAC.exe or Psyonix online matchmaking.
`;

fs.writeFileSync(path.join(PORTABLE_DIR, "KickoffHub.cmd"), kickoffCmd, "utf8");
fs.writeFileSync(path.join(PORTABLE_DIR, "app", "KickoffHub-Silent.vbs"), silentVbs, "utf8");
fs.writeFileSync(path.join(PORTABLE_DIR, "Create-Desktop-Shortcut.cmd"), shortcutCmd, "utf8");
fs.writeFileSync(path.join(PORTABLE_DIR, "HOW-TO-PLAY.txt"), howToTxt, "utf8");

console.log("[5/5] Creating ready-to-share KickoffHub-Portable-win64.zip...");
const tarBin = fs.existsSync("C:\\Windows\\System32\\tar.exe")
  ? "C:\\Windows\\System32\\tar.exe"
  : "tar.exe";
execFileSync(tarBin, ["-a", "-c", "-f", ZIP_PATH, "-C", RELEASE_ROOT, "KickoffHub-Portable-win64"], {
  stdio: "inherit",
});

const zipSizeMb = (fs.statSync(ZIP_PATH).size / (1024 * 1024)).toFixed(1);
const daemonKb = (fs.statSync(path.join(PORTABLE_DIR, "app", "daemon.cjs")).size / 1024).toFixed(1);
console.log(`\nDONE! Built ${ZIP_PATH} (${zipSizeMb} MB) | daemon.cjs = ${daemonKb} KB`);
