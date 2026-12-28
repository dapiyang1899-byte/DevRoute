@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
powershell.exe -NoProfile -STA -Command "Add-Type -AssemblyName System.Windows.Forms; $dlg=New-Object System.Windows.Forms.OpenFileDialog; $dlg.Filter='Mihomo YAML (*.yaml;*.yml)|*.yaml;*.yml';if($dlg.ShowDialog() -eq 'OK'){node.exe .\app.cjs import $dlg.FileName}"
pause
