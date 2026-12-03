@echo off
title Kickoff Hub — Launching Ultra-Lightweight Offline RLBot Hub...
cd /d "%~dp0"

echo [Kickoff Hub] Starting signed local desktop engine...
start "KickoffHubDaemon" /min node --experimental-strip-types desktop\src\daemon.ts

:: Wait for local HTTP controller to come online
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){try{$r=Invoke-WebRequest -UseBasicParsing http://127.0.0.1:43120/api/safety -TimeoutSec 1;if($r.StatusCode -eq 200){exit 0}}catch{};Start-Sleep -Milliseconds 250}"

set "EDGE_EXE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE_EXE%" set "EDGE_EXE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"

if exist "%EDGE_EXE%" (
  echo [Kickoff Hub] Opening chromeless native app window...
  start "" "%EDGE_EXE%" --app=http://127.0.0.1:43120 --window-size=1360,840 --disable-features=msEdgeSidebarV2
) else (
  start "" "http://127.0.0.1:43120"
)
exit /b 0
