# RAM Analyzer - Build and Run Script
# DAEATI Co., Ltd.

$GccPath = "C:\msys64\ucrt64\bin\gcc.exe"
$Env:PATH = "C:\msys64\ucrt64\bin;C:\msys64\usr\bin;" + $Env:PATH

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  RAM Analyzer v1.0  (T1 Support Tool)" -ForegroundColor Cyan
Write-Host "  DAEATI Co., Ltd." -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# Check GCC
if (-not (Test-Path $GccPath)) {
    Write-Host "[ERROR] GCC not found: $GccPath" -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

# Build
Write-Host "[1/2] Building..." -ForegroundColor Yellow
& $GccPath main.c ram_calc.c -lm -o ram_analyzer.exe -Wall

if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERROR] Build failed." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Host "Build OK!" -ForegroundColor Green
Write-Host ""
Write-Host "[2/2] Running..." -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

& ".\ram_analyzer.exe"

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Done." -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Cyan
Read-Host "Press Enter to exit"
