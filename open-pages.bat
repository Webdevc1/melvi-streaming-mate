@echo off
rem Opens Melvi's two pages once the server is answering:
rem   1. the control panel (in Edge, so speech-to-text works)
rem   2. the overlay preview
rem run.bat starts this by itself. To stop the preview opening, delete the line under "rem PREVIEW".
set PORT=7777
set /a TRIES=0

:wait
curl -s -o nul http://localhost:%PORT%/panel && goto open
set /a TRIES+=1
if %TRIES% geq 60 goto open
timeout /t 1 /nobreak >nul
goto wait

:open
start "" msedge --app=http://localhost:%PORT%/panel --window-size=1240,800 || start "" http://localhost:%PORT%/panel
rem PREVIEW
start "" msedge --new-window http://localhost:%PORT%/overlay?preview || start "" http://localhost:%PORT%/overlay?preview
