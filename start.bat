@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem ==================================================================
rem  cet-free launcher (Windows, generic / fork-friendly)
rem
rem  Double-click to start the local preview server and open the site.
rem  Needs Python 3 (python.org installer, Microsoft Store, or py launcher).
rem
rem  Usage:
rem      start.bat             -> http://127.0.0.1:8765/index.html
rem      start.bat 9000        -> custom port
rem  macOS / Linux:
rem      python3 tools/serve.py --port 8765
rem
rem  Why not double-click index.html?
rem      The pages fetch local JSON files and seek audio ranges; browsers
rem      only allow that over http://, not file://.
rem ==================================================================

set "PORT=8765"
if not "%~1"=="" set "PORT=%~1"
set "URL=http://127.0.0.1:%PORT%/index.html"
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

if not exist "%ROOT%\index.html" (
  echo [cet-free] index.html not found. Keep start.bat in the project root.
  pause
  exit /b 1
)
if not exist "%ROOT%\tools\serve.py" (
  echo [cet-free] tools\serve.py not found. Keep the tools folder next to start.bat.
  pause
  exit /b 1
)

rem ---- 1) already running on this port? ----
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%URL%' -TimeoutSec 2; if ($r.StatusCode -eq 200 -and (($r.Headers['X-Served-By'] -join ',') -like '*CetFreeLocal*')) { exit 0 } else { exit 2 } } catch { exit 1 }" >nul 2>nul
set "CHK=%errorlevel%"
if "%CHK%"=="0" (
  start "" "%URL%"
  exit /b 0
)
if "%CHK%"=="2" (
  echo [cet-free] Port %PORT% is in use by another program.
  echo [cet-free] Try another port, for example:  start.bat 9000
  pause
  exit /b 1
)

rem ---- 2) find Python 3 ----
set "PYEXE="
set "PYARGS="
call :try_py py -3
if defined PYEXE goto :have_py
call :try_py python
if defined PYEXE goto :have_py
call :try_py python3
if defined PYEXE goto :have_py
for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*") do (
  if not defined PYEXE if exist "%%~fD\python.exe" call :try_py "%%~fD\python.exe"
)
if defined PYEXE goto :have_py
for /d %%D in ("%ProgramFiles%\Python3*") do (
  if not defined PYEXE if exist "%%~fD\python.exe" call :try_py "%%~fD\python.exe"
)
if defined PYEXE goto :have_py
for /d %%D in ("%USERPROFILE%\.workbuddy\binaries\python\versions\*") do (
  if not defined PYEXE if exist "%%~fD\python.exe" call :try_py "%%~fD\python.exe"
)
if defined PYEXE goto :have_py

echo [cet-free] Python 3 was not found on this computer.
echo.
echo   Install Python 3 first - any ONE of these:
echo     1. https://www.python.org/downloads/   ^(tick "Add python.exe to PATH"^)
echo     2. winget install -e --id Python.Python.3.12
echo     3. Microsoft Store: search "Python 3"
echo.
echo   Then double-click start.bat again.
echo   No Python? Any static web server will do, for example:  npx serve .
echo.
pause
exit /b 1

:have_py
echo [cet-free] Python: %PYEXE% %PYARGS%
echo [cet-free] Starting local server on port %PORT% ...

rem ---- 3) start the local server in a minimized window ----
start "cet-free local server - close this window to stop" /min cmd /c ""%PYEXE%" %PYARGS% "%ROOT%\tools\serve.py" --port %PORT% --bind 127.0.0.1"

rem ---- 4) wait until it answers (about 10 seconds max) ----
powershell -NoProfile -Command "for ($i=0; $i -lt 40; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%URL%' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 250 }; exit 1" >nul 2>nul
if errorlevel 1 (
  echo [cet-free] The local server did not start on port %PORT%.
  echo [cet-free] Make sure Python works, or try another port:  start.bat 9000
  pause
  exit /b 1
)

rem ---- 5) open in default browser ----
start "" "%URL%"
exit /b 0

rem ---- helper: test a Python candidate ----
:try_py
if defined PYEXE exit /b 0
set "CAND=%~1"
set "CARGS=%~2"
"%CAND%" %CARGS% -c "import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)" >nul 2>nul
if errorlevel 1 exit /b 0
set "PYEXE=%CAND%"
set "PYARGS=%CARGS%"
exit /b 0
