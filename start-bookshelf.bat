@echo off
rem Starts the Academy Bookshelf on this Windows PC.
rem Keep this window open while classes use the bookshelf. Close it to stop.
cd /d "%~dp0"
title Academy Bookshelf

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed on this PC.
  echo Install the LTS version from https://nodejs.org and then double-click this file again.
  pause
  exit /b 1
)

if not exist settings.json (
  copy settings.example.json settings.json >nul
  echo A settings file was made for you. Notepad will open it now.
  echo Change the passwords and the LIBRARY_DIR line, save, close Notepad, and double-click this file again.
  notepad settings.json
  pause
  exit /b 0
)

if not exist node_modules (
  echo Getting the app ready for the first time. This needs internet and takes a minute...
  call npm install --omit=dev --omit=optional
)

echo.
echo The bookshelf is starting. Leave this window open.
echo Open it on a smartboard at  http://THIS-PC-ADDRESS:8080
echo.
node server.js
pause
