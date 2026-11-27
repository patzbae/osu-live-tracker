@echo off
chcp 65001 >nul
echo.
echo  Menghentikan server osu! Live Tracker...
taskkill /f /im node.exe >nul 2>&1
echo  Server dihentikan.
echo.
pause

