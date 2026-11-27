@echo off
chcp 65001 >nul
echo.
echo  ╔═══════════════════════════════════════╗
echo  ║       osu! Live Tracker Setup         ║
echo  ╚═══════════════════════════════════════╝
echo.

REM Check Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo  [ERROR] Node.js tidak ditemukan!
    echo.
    echo  Silakan install Node.js dari:
    echo  https://nodejs.org/en/download
    echo.
    echo  Setelah install, jalankan kembali file ini.
    pause
    exit /b 1
)

echo  [OK] Node.js ditemukan: 
node --version

REM Check .env
if not exist ".env" (
    echo.
    echo  [SETUP] File .env tidak ditemukan.
    echo  Menyalin .env.example ke .env...
    copy .env.example .env >nul
    echo.
    echo  ══════════════════════════════════════════════════════
    echo  Buka file .env dan isi:
    echo    OSU_CLIENT_ID=^<Client ID dari osu!^>
    echo    OSU_CLIENT_SECRET=^<Client Secret dari osu!^>
    echo.
    echo  Daftar OAuth di:
    echo    https://osu.ppy.sh/home/account/edit#oauth
    echo  ══════════════════════════════════════════════════════
    echo.
    notepad .env
    echo.
    echo  Setelah mengisi .env, jalankan START.bat lagi.
    pause
    exit /b 0
)

REM Install dependencies if needed
if not exist "node_modules" (
    echo.
    echo  [SETUP] Menginstall dependencies...
    npm install
    if %errorlevel% neq 0 (
        echo  [ERROR] npm install gagal!
        pause
        exit /b 1
    )
)

echo.
echo  [OK] Memulai server...
echo  [OK] Buka browser: http://localhost:3000
echo.
npm start
pause

