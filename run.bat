@echo off
title Streaming mate (keep this window open while streaming)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get the LTS version from https://nodejs.org and run this again.
  pause
  exit /b
)

if not exist "node_modules\ws" (
  echo First run: installing a few small packages...
  call npm install --omit=dev
)

rem Open the control panel and the overlay preview as soon as the server is up.
start "" /min cmd /c "%~dp0open-pages.bat"

rem The panel's Restart button makes node stop with code 75.
set MELVI_LOOP=1
:again
node server.js
if %errorlevel%==75 goto again
echo.
echo The streaming mate stopped. Press any key to close.
pause >nul
