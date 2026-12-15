@echo off
title ESE Civil Flashcards (local)
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles%\nodejs"

where node >nul 2>nul
if not errorlevel 1 goto haveNode
echo Node.js is not installed - installing Node.js LTS with winget...
echo If Windows asks for permission, click Yes.
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>nul
if errorlevel 1 goto nonode

:haveNode
if exist node_modules goto run
echo Installing dependencies - first run only, takes a minute...
call npm install
if errorlevel 1 goto failed

:run
echo.
echo Starting ESE Civil Flashcards at http://127.0.0.1:5173
echo Keep this window open while you study. Close it to stop the app.
echo.
call npm start
goto end

:nonode
echo Node.js could not be installed automatically.
echo Install the LTS version from https://nodejs.org then double-click this file again.
pause
goto end

:failed
echo.
echo npm install failed - see the messages above.
pause

:end
pause
