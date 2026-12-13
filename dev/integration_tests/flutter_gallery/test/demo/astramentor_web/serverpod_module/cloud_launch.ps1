# AstraMentor Serverpod Cloud Auth & Launch Script (Windows PowerShell)
# Run this in your local PowerShell terminal (outside sandbox) for interactive browser login.

param(
  [string]$TargetDir = "$PSScriptRoot\..\..\astramentor_serverpod"
)

Write-Host "=== AstraMentor Serverpod Cloud Auth & Launch ===" -ForegroundColor Cyan

if (-not (Get-Command dart -ErrorAction SilentlyContinue)) {
  Write-Error "Dart SDK not found in PATH. Install Dart/Flutter first."
  exit 1
}

$ServerDir = Join-Path $TargetDir "astramentor_server"
if (-not (Test-Path $ServerDir)) {
  Write-Host "Local Serverpod project not found. Running setup_serverpod.ps1 first..." -ForegroundColor Yellow
  & "$PSScriptRoot\setup_serverpod.ps1" -TargetDir $TargetDir
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (-not (Get-Command scloud -ErrorAction SilentlyContinue)) {
  Write-Host "Installing serverpod_cloud_cli (scloud)..." -ForegroundColor Yellow
  dart pub global activate serverpod_cloud_cli
}

if (-not $env:SERVERPOD_CLOUD_TOKEN) {
  Write-Host "Step 1: Authenticating with Serverpod Cloud (browser login)..." -ForegroundColor Cyan
  scloud auth login
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
  Write-Host "Using SERVERPOD_CLOUD_TOKEN environment variable for auth." -ForegroundColor Green
}

Set-Location $ServerDir

if (-not (Test-Path (Join-Path $ServerDir "scloud.yaml"))) {
  Write-Host "Step 2: First-time cloud launch (scloud launch)..." -ForegroundColor Cyan
  scloud launch
} else {
  Write-Host "Step 2: scloud.yaml found - deploying update (scloud deploy)..." -ForegroundColor Cyan
  scloud deploy
}

if ($LASTEXITCODE -eq 0) {
  Write-Host ""
  Write-Host "Cloud launch/deploy complete!" -ForegroundColor Green
  Write-Host "1. Copy your API URL (https://<your-project>.api.serverpod.space)"
  Write-Host "2. Paste it in AstraMentor -> Login -> Serverpod Connect (or set SERVERPOD_URL)"
  Write-Host "3. Use the same API URL in Flutter: Client('https://<your-project>.api.serverpod.space/')"
}
