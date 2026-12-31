@echo off
rem Double-click to set up the Big Frog purchase-sheet tools on this computer.
rem Safe to run again at any time (e.g. after changing the KeePass password:
rem   Install.cmd -ResetPassword).
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\Setup-ClaudeTools.ps1" %*
echo.
pause
