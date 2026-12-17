@echo off
chcp 65001 >nul
echo ============================================
echo   Building AI Teacher Desktop App (.exe)
echo ============================================
echo.

python -m pip install --upgrade pip pywebview pyinstaller
if errorlevel 1 (
    echo [ERROR] Failed to install required packages.
    pause
    exit /b 1
)

python -m PyInstaller ^
    --noconfirm ^
    --clean ^
    --onefile ^
    --windowed ^
    --name "AI_Teacher" ^
    --icon "assets\favicon.ico" ^
    --add-data "index.html;." ^
    --add-data "style.css;." ^
    --add-data "app.js;." ^
    --add-data "manifest.json;." ^
    --add-data "assets;assets" ^
    desktop_app.py

if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
)

echo.
echo [DONE] Your app is ready at: dist\AI_Teacher.exe
pause
