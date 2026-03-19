@echo off
chcp 65001 > nul
title RAM Analyzer Builder

echo ============================================================
echo   RAM Analyzer Build and Run
echo   DAEATI Co., Ltd.
echo ============================================================
echo.

REM GCC PATH 추가
set PATH=C:\msys64\ucrt64\bin;C:\msys64\usr\bin;%PATH%

REM GCC 존재 여부 확인
where gcc > nul 2>&1
if errorlevel 1 (
    echo [ERROR] GCC not found. Check MSYS2 installation.
    pause
    exit /b 1
)

echo [1/2] Building...
gcc main.c ram_calc.c -lm -o ram_analyzer.exe -Wall

if errorlevel 1 (
    echo.
    echo [ERROR] Build failed.
    pause
    exit /b 1
)

echo Build OK!
echo.
echo [2/2] Running...
echo ============================================================
echo.

ram_analyzer.exe

echo.
echo ============================================================
echo   Done.
echo ============================================================
pause
