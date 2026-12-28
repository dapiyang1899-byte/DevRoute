@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
node.exe app.cjs menu
if errorlevel 1 pause
