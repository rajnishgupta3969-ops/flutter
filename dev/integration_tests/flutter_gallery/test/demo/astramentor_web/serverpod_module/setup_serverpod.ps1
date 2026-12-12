# AstraMentor Serverpod Auto-Setup Script (Windows PowerShell)
# Run this in your own terminal outside sandbox where Dart, Docker & Serverpod CLI are installed.

param(
  [string]$TargetDir = "$PSScriptRoot\..\..\astramentor_serverpod"
)

Write-Host "=== AstraMentor Serverpod Setup ===" -ForegroundColor Cyan

if (-not (Get-Command dart -ErrorAction SilentlyContinue)) {
  Write-Error "Dart SDK not found in PATH. Install Dart/Flutter first."
  exit 1
}

if (-not (Get-Command serverpod -ErrorAction SilentlyContinue)) {
  Write-Host "Installing serverpod_cli..." -ForegroundColor Yellow
  dart pub global activate serverpod_cli
}

if (-not (Test-Path $TargetDir)) {
  New-Item -ItemType Directory -Path $TargetDir | Out-Null
  Set-Location $TargetDir
  serverpod create astramentor
} else {
  Set-Location $TargetDir
}

$ServerDir = Join-Path $TargetDir "astramentor_server"
$ModelsDst = Join-Path $ServerDir "lib\src\models"
$EndpointsDst = Join-Path $ServerDir "lib\src\endpoints"

Copy-Item "$PSScriptRoot\models\*.spy.yaml" -Destination $ModelsDst -Force
Copy-Item "$PSScriptRoot\*.dart" -Destination $EndpointsDst -Force

Set-Location $ServerDir
dart pub add crypto
serverpod generate

Write-Host ""
Write-Host "Next steps:" -ForegroundColor Green
Write-Host "1. Start Docker Desktop and run: docker compose up -d"
Write-Host "2. Apply migrations & start Serverpod: dart bin/main.dart --apply-migrations"
Write-Host "3. In AstraMentor Web App -> Login -> Serverpod Connect, enter http://127.0.0.1:8080 (or your Serverpod port) and click Connect!"
