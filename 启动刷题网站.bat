@echo off
setlocal EnableExtensions
cd /d "%~dp0"
set "PORT=8765"
set "URL=http://127.0.0.1:%PORT%/index.html"

rem 1) server already up? then just open the page
powershell -NoProfile -Command "try { if ((Invoke-WebRequest -UseBasicParsing -Uri '%URL%' -TimeoutSec 2).StatusCode -eq 200) { exit 0 } } catch {}; exit 1" >nul 2>nul
if not errorlevel 1 (
  start "" "%URL%"
  exit /b 0
)

rem 2) locate a working python.exe (bundled runtime first, then PATH)
set "PY="
for /d %%D in ("%USERPROFILE%\.workbuddy\binaries\python\versions\*") do (
  if exist "%%~fD\python.exe" set "PY=%%~fD\python.exe"
)
if not defined PY (
  for /f "delims=" %%P in ('where python 2^>nul') do (
    if not defined PY (
      "%%~fP" -c "import sys" >nul 2>nul && set "PY=%%~fP"
    )
  )
)

if not defined PY (
  echo [cet-free] Python not found, opening index.html directly...
  start "" "%~dp0index.html"
  exit /b 1
)

rem 3) start local static server in a minimized window (tools\serve.py supports Range for audio seeking)
start "cet-free local server - close this window to stop" /min cmd /c ""%PY%" "%~dp0tools\serve.py" --port %PORT% --bind 127.0.0.1"

rem 4) wait until the server answers (max ~10s)
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { if ((Invoke-WebRequest -UseBasicParsing -Uri '%URL%' -TimeoutSec 2).StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 300 }; exit 1" >nul 2>nul
if errorlevel 1 (
  echo [cet-free] Server did not start, opening index.html directly...
  start "" "%~dp0index.html"
  exit /b 1
)

rem 5) open in the default browser (Edge / Chrome)
start "" "%URL%"
exit /b 0
