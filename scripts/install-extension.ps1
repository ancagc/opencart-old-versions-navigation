#Requires -Version 5.1
<#
.SYNOPSIS
  Instaleaza extensia OpenCart Old Versions Navigation in VS Code sau Cursor.

.DESCRIPTION
  Cauta un fisier .vsix langa acest script sau in folderul release/ si ruleaza
  --install-extension. Nu necesita Node.js pe calculatorul tinta.

.PARAMETER VsixPath
  Cale explicita catre fisierul .vsix.

.PARAMETER Force
  Reinstaleaza daca extensia exista deja.
#>
param(
	[string]$VsixPath = '',
	[switch]$Force
)

$ErrorActionPreference = 'Stop'

function Get-ScriptRoot {
	if ($PSScriptRoot) { return $PSScriptRoot }
	return Split-Path -Parent $MyInvocation.MyCommand.Path
}

function Find-VsixFile {
	param([string]$StartDir)

	if ($VsixPath -and (Test-Path -LiteralPath $VsixPath)) {
		return (Resolve-Path -LiteralPath $VsixPath).Path
	}

	$searchDirs = @(
		$StartDir,
		(Join-Path $StartDir 'release'),
		(Join-Path $StartDir '..'),
		(Join-Path $StartDir '..\release')
	)

	foreach ($dir in $searchDirs) {
		if (-not (Test-Path -LiteralPath $dir)) { continue }
		$vsix = Get-ChildItem -LiteralPath $dir -Filter 'opencart-old-versions-navigation-*.vsix' -File |
			Sort-Object LastWriteTime -Descending |
			Select-Object -First 1
		if ($vsix) {
			return $vsix.FullName
		}
	}

	return $null
}

function Find-EditorCli {
	$candidates = @()

	if (Get-Command code -ErrorAction SilentlyContinue) {
		$candidates += @{ Name = 'VS Code'; Cli = 'code' }
	}
	if (Get-Command cursor -ErrorAction SilentlyContinue) {
		$candidates += @{ Name = 'Cursor'; Cli = 'cursor' }
	}

	$codePaths = @(
		"${env:LOCALAPPDATA}\Programs\Microsoft VS Code\bin\code.cmd",
		"${env:ProgramFiles}\Microsoft VS Code\bin\code.cmd",
		"${env:ProgramFiles(x86)}\Microsoft VS Code\bin\code.cmd"
	)
	foreach ($p in $codePaths) {
		if (Test-Path -LiteralPath $p) {
			$candidates += @{ Name = 'VS Code'; Cli = $p }
			break
		}
	}

	$cursorPaths = @(
		"${env:LOCALAPPDATA}\Programs\cursor\resources\app\bin\cursor.cmd",
		"${env:LOCALAPPDATA}\Programs\Cursor\resources\app\bin\cursor.cmd",
		"${env:LOCALAPPDATA}\Programs\cursor\Cursor.exe",
		"${env:LOCALAPPDATA}\Programs\Cursor\Cursor.exe"
	)
	foreach ($p in $cursorPaths) {
		if (Test-Path -LiteralPath $p) {
			$candidates += @{ Name = 'Cursor'; Cli = $p }
			break
		}
	}

	# dedupe by Cli path
	$seen = @{}
	$unique = @()
	foreach ($c in $candidates) {
		$key = $c.Cli.ToLowerInvariant()
		if (-not $seen.ContainsKey($key)) {
			$seen[$key] = $true
			$unique += $c
		}
	}
	return $unique
}

function Install-WithCli {
	param(
		[hashtable]$Editor,
		[string]$Vsix,
		[bool]$ForceInstall
	)

	$args = @('--install-extension', $Vsix)
	if ($ForceInstall) { $args += '--force' }

	Write-Host "Instalez in $($Editor.Name): $($Editor.Cli)" -ForegroundColor Cyan
	& $Editor.Cli @args
	if ($LASTEXITCODE -ne 0) {
		throw "Comanda a esuat cu codul $LASTEXITCODE"
	}
}

$root = Get-ScriptRoot
$vsixFile = Find-VsixFile -StartDir $root

if (-not $vsixFile) {
	Write-Host ''
	Write-Host 'Nu am gasit fisierul .vsix (opencart-old-versions-navigation-*.vsix).' -ForegroundColor Red
	Write-Host 'Copiaza folderul release/ de pe calculatorul de build sau ruleaza Build-Release.bat aici.' -ForegroundColor Yellow
	Write-Host ''
	exit 1
}

Write-Host "Fisier extensie: $vsixFile" -ForegroundColor Green

$editors = Find-EditorCli
if ($editors.Count -eq 0) {
	Write-Host ''
	Write-Host 'Nu am gasit VS Code sau Cursor (comanda code/cursor sau instalare standard Windows).' -ForegroundColor Red
	Write-Host 'Instaleaza VS Code sau Cursor, apoi ruleaza din nou acest script.' -ForegroundColor Yellow
	Write-Host ''
	Write-Host 'Alternativ manual: Extensions -> ... -> Install from VSIX -> selecteaza:' -ForegroundColor Yellow
	Write-Host "  $vsixFile" -ForegroundColor White
	Write-Host ''
	exit 1
}

if ($editors.Count -eq 1) {
	Install-WithCli -Editor $editors[0] -Vsix $vsixFile -ForceInstall:$Force
} else {
	Write-Host ''
	Write-Host 'Am gasit mai multe editoare:' -ForegroundColor Yellow
	for ($i = 0; $i -lt $editors.Count; $i++) {
		Write-Host "  [$($i + 1)] $($editors[$i].Name) - $($editors[$i].Cli)"
	}
	Write-Host '  [A] Toate' -ForegroundColor Cyan
	Write-Host ''
	$choice = Read-Host 'Alege numarul (Enter = 1)'
	if ([string]::IsNullOrWhiteSpace($choice)) { $choice = '1' }
	if ($choice -eq 'A' -or $choice -eq 'a') {
		foreach ($ed in $editors) {
			Install-WithCli -Editor $ed -Vsix $vsixFile -ForceInstall:$Force
		}
	} else {
		$idx = [int]$choice - 1
		if ($idx -lt 0 -or $idx -ge $editors.Count) {
			throw 'Selectie invalida.'
		}
		Install-WithCli -Editor $editors[$idx] -Vsix $vsixFile -ForceInstall:$Force
	}
}

Write-Host ''
Write-Host 'Instalare reusita. Reporneste VS Code/Cursor sau reincarca fereastra (Developer: Reload Window).' -ForegroundColor Green
Write-Host 'Deschide proiectul OpenCart (cu system/engine/loader.php) si foloseste Ctrl+click.' -ForegroundColor Green
Write-Host ''
