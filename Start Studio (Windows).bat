@echo off
title Stickman AI Studio
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Microsoft\WinGet\Links;%USERPROFILE%\.local\bin;%APPDATA%\npm"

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
call npm start
if errorlevel 1 goto stopped
exit /b 0

:need
where %1 >nul 2>nul && exit /b 0
echo.
echo The studio needs %~3.
if defined STUDIO_NO_PROMPT exit /b 1
choice /c YN /m "Install it now"
if errorlevel 2 exit /b 1
winget install --id %2 --exact --accept-source-agreements --accept-package-agreements
where %1 >nul 2>nul && exit /b 0
echo.
echo It is installed, but Windows has not noticed yet. Close this window and start the studio again.
exit /b 1

:stopped
echo.
echo The studio did not start. The reason is written above.
if not defined STUDIO_NO_PROMPT pause
exit /b 1
