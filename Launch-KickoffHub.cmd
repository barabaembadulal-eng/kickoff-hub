@echo off
setlocal
title Kickoff Hub
cd /d "%~dp0"

set "KICKOFF_APP_PORT=43120"

:: Start signed OpenJS Node.js backend hidden (no extra console window)
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -WindowStyle Hidden -FilePath 'node' -ArgumentList '--experimental-strip-types desktop\src\daemon.ts'"

:: Wait up to 8s for local controller to come ready
powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 32;$i++){try{$r=Invoke-WebRequest -UseBasicParsing http://127.0.0.1:43120/api/safety -TimeoutSec 1;if($r.StatusCode -eq 200){exit 0}}catch{};Start-Sleep -Milliseconds 250}"

set "EDGE_EXE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE_EXE%" set "EDGE_EXE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"

if exist "%EDGE_EXE%" (
  "%EDGE_EXE%" --app=http://127.0.0.1:43120 --window-size=1360,840 --user-data-dir="%LOCALAPPDATA%\KickoffHub\app-profile" --no-first-run --disable-features=msEdgeSidebarV2
  powershell -NoProfile -WindowStyle Hidden -Command "try{Invoke-WebRequest -UseBasicParsing -Method POST http://127.0.0.1:43120/api/shutdown -TimeoutSec 2 | Out-Null}catch{}"
) else (
  start "" "http://127.0.0.1:43120"
)
endlocal
exit /b 0
