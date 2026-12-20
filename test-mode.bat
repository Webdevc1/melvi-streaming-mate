@echo off
title Streaming mate - TEST MODE (fake chat)
cd /d "%~dp0"
if not exist "node_modules\ws" call npm install --omit=dev
start "" cmd /c "timeout /t 2 /nobreak >nul & start msedge --app=http://localhost:7777/panel --window-size=1240,800"
start "" cmd /c "timeout /t 3 /nobreak >nul & start msedge http://localhost:7777/overlay?preview"
node server.js --mock
pause
