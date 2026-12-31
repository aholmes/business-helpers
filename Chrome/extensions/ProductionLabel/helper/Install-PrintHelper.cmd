@echo off
rem Double-click to install or update the Big Frog Print helper (current Windows user only).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-PrintHelper.ps1" %*
echo.
pause
