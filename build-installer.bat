@echo off
chcp 65001 >nul 2>&1
setlocal enabledelayedexpansion
title VideoUtil - Build NSIS Installer

echo ============================================
echo   VideoUtil NSIS Installer Build Script
echo ============================================
echo.

cd /d "%~dp0"

echo [1/5] Checking environment...
if not exist "node_modules\.bin\electron-builder.cmd" (
    echo [ERROR] electron-builder not found. Run "npm install" first.
    pause
    exit /b 1
)
echo   electron-builder ready.
echo.

echo [2/5] Killing stale processes...
taskkill /F /IM "VideoUtil*.exe" >nul 2>&1
taskkill /F /IM "app-builder.exe" >nul 2>&1
timeout /t 2 /nobreak >nul
echo   Done.
echo.

REM Try to clean dist\win-unpacked; if locked, use alternate output dir
set OUTPUT_DIR=dist
if exist "dist\win-unpacked" (
    rmdir /s /q "dist\win-unpacked" >nul 2>&1
    if exist "dist\win-unpacked" (
        echo   [WARN] dist\win-unpacked is locked, using alternate output directory.
        set OUTPUT_DIR=dist-build
    )
)
if exist "!OUTPUT_DIR!" rmdir /s /q "!OUTPUT_DIR!" >nul 2>&1
echo.

echo [3/5] Bumping version...
powershell -NoProfile -ExecutionPolicy Bypass -File bump-version.ps1
if errorlevel 1 (
    echo [ERROR] Version bump failed.
    pause
    exit /b 1
)
echo.

echo [4/5] Building NSIS installer...
echo.
call "node_modules\.bin\electron-builder.cmd" --win nsis --config.directories.output=!OUTPUT_DIR!
if errorlevel 1 (
    echo.
    echo [ERROR] Build failed. Check error messages above.
    pause
    exit /b 1
)

REM If we used alternate dir, copy output back to dist
if not "!OUTPUT_DIR!"=="dist" (
    echo   Copying output from !OUTPUT_DIR! to dist...
    if not exist "dist" mkdir "dist" >nul 2>&1
    copy /y "!OUTPUT_DIR!\*.exe" dist\ >nul 2>&1
    copy /y "!OUTPUT_DIR!\*.yml" dist\ >nul 2>&1
    REM Clean up alternate dir
    rmdir /s /q "!OUTPUT_DIR!" >nul 2>&1
)

echo.
echo [5/5] Build complete!
echo   Output: dist\
for /f "delims=" %%i in ('powershell -NoProfile -Command "(Get-Content 'version.json' -Raw | ConvertFrom-Json).version"') do set BUILT_VER=%%i
echo   File:   VideoUtil-Setup-!BUILT_VER!.exe
echo.
echo Press any key to exit...
pause >nul
