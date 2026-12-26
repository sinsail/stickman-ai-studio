@echo off
title Stickman AI Studio
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Microsoft\WinGet\Links;%USERPROFILE%\.local\bin;%APPDATA%\npm"

rem "all" also installs Claude Code and the voices, and does not ask first. install.bat uses it.
set "ALL="
if /i "%~1"=="all" set "ALL=1"

call :need node OpenJS.NodeJS.LTS "Node.js, which runs the studio" || goto stopped
call :need ffmpeg Gyan.FFmpeg "FFmpeg, which puts the video together" || goto stopped

rem Install or update the studio's own parts when they changed.
fc /b package-lock.json node_modules\.installed-lock >nul 2>nul
if errorlevel 1 (
  echo.
  echo Getting the studio ready. This takes a few minutes the first time.
  call npm ci --no-audit --no-fund || goto stopped
  copy /y package-lock.json node_modules\.installed-lock >nul
)
if not defined ALL goto open
call :need claude Anthropic.ClaudeCode "Claude Code, which writes the scripts"
call npm run setup -- --all || goto stopped
if defined STUDIO_NO_PROMPT goto open
call claude auth status >nul 2>nul && goto open
echo.
echo Last step: sign in to Claude in the browser window that opens.
call claude auth login

:open
call npm start
if errorlevel 1 goto stopped
exit /b 0

:need
where %1 >nul 2>nul && exit /b 0
echo.
echo The studio needs %~3.
if defined ALL goto get
if defined STUDIO_NO_PROMPT exit /b 1
choice /c YN /m "Install it now"
if errorlevel 2 exit /b 1
:get
winget install --id %2 --exact --accept-source-agreements --accept-package-agreements
rem A new program is found through the saved path, which this window has not read yet.
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine')+';'+[Environment]::GetEnvironmentVariable('Path','User')"`) do set "PATH=%PATH%;%%p"
where %1 >nul 2>nul && exit /b 0
echo.
echo It is installed, but Windows has not noticed yet. Close this window and do the same again.
exit /b 1

:stopped
echo.
echo The studio did not start. The reason is written above.
if not defined STUDIO_NO_PROMPT pause
exit /b 1
