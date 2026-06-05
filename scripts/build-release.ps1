#Requires -Version 5.1
<#
.SYNOPSIS
  Compileaza extensia si creeaza folderul release/ gata de copiat pe alt PC.
#>
$ErrorActionPreference = 'Stop'

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $repoRoot

$releaseDir = Join-Path $repoRoot 'release'
if (-not (Test-Path $releaseDir)) {
	New-Item -ItemType Directory -Path $releaseDir | Out-Null
}

Write-Host 'Compilare TypeScript...' -ForegroundColor Cyan
npm run compile
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host 'Generare pachet VSIX...' -ForegroundColor Cyan
npx --yes @vscode/vsce@3.9.2 package
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$builtVsix = Get-ChildItem -LiteralPath $repoRoot -Filter 'opencart-old-versions-navigation-*.vsix' -File |
	Sort-Object LastWriteTime -Descending |
	Select-Object -First 1
if (-not $builtVsix) {
	Write-Host 'VSIX negasit dupa vsce package.' -ForegroundColor Red
	exit 1
}
Move-Item -LiteralPath $builtVsix.FullName -Destination $releaseDir -Force

$vsix = Get-ChildItem -LiteralPath $releaseDir -Filter 'opencart-old-versions-navigation-*.vsix' -File |
	Sort-Object LastWriteTime -Descending |
	Select-Object -First 1

if (-not $vsix) {
	Write-Host 'VSIX negasit in release/.' -ForegroundColor Red
	exit 1
}

# Copiaza scripturile de instalare in release/
$installPs1 = Join-Path $PSScriptRoot 'install-extension.ps1'
Copy-Item -LiteralPath $installPs1 -Destination (Join-Path $releaseDir 'install-extension.ps1') -Force

$installBat = @'
@echo off
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-extension.ps1"
if errorlevel 1 pause
endlocal
'@
Set-Content -Path (Join-Path $releaseDir 'Install.bat') -Value $installBat -Encoding ASCII

$readme = @'
OpenCart Old Versions Navigation - instalare
============================================

Pe acest calculator NU ai nevoie de Node.js.

1. Dublu-click pe Install.bat
2. Reporneste VS Code sau Cursor (Developer: Reload Window)
3. Deschide proiectul OpenCart (cu system/engine/loader.php)

Ctrl+click (Go to Definition) pe:
  Modele:
    - $this->model_tool_image->resize(...)
    - $this->load->model('tool/image')
    - $this->customerGroupModel->getCustomerGroups()
  Controllere:
    - $this->load->controller('common/header')
    - new Action('common/login/check')
  Limba:
    - $this->load->language('total/credit')
    - $this->language->get('text_credit')
  Librarii:
    - $this->load->library('mail/email_template')
    - new ClassName(...) dupa load->library

Setari in VS Code (optional):
  opencartOldVersionsNav.preferApplication: auto | admin | catalog
  opencartOldVersionsNav.preferLanguage: english | romana | all

Documentatie completa: README.md din sursele extensiei.
Fisier: opencart-old-versions-navigation-*.vsix
'@
Set-Content -Path (Join-Path $releaseDir 'CITESTE-MA.txt') -Value $readme -Encoding UTF8

Write-Host ''
Write-Host "Release gata: $releaseDir" -ForegroundColor Green
Write-Host "  - $($vsix.Name)" -ForegroundColor Green
Write-Host '  - Install.bat' -ForegroundColor Green
Write-Host '  - install-extension.ps1' -ForegroundColor Green
Write-Host '  - CITESTE-MA.txt' -ForegroundColor Green
Write-Host ''
Write-Host 'Copiaza intreg folderul release/ pe celalalt PC si ruleaza Install.bat.' -ForegroundColor Yellow
Write-Host ''
