param([Parameter(Mandatory)][string]$Setup)
$ErrorActionPreference = 'Stop'
$Setup = (Resolve-Path -LiteralPath $Setup).Path
$root = Join-Path ([System.IO.Path]::GetTempPath()) "ripplefold smoke $([guid]::NewGuid())"
$uninstall = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Ripplefold'
$legacyKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SuMasaustu'

function Invoke-Installer([string]$File, [string]$Arguments, [int]$Expected) {
  Write-Host "Running $File $Arguments (expect $Expected)"
  $p = Start-Process -FilePath $File -ArgumentList $Arguments -Wait -PassThru
  if ($p.ExitCode -ne $Expected) {
    throw "Expected exit $Expected, got $($p.ExitCode): $Arguments"
  }
}
function Assert-File([string]$Path, [string]$Value) {
  if ((Get-Content -LiteralPath $Path -Raw).Trim() -ne $Value) {
    throw "Unexpected contents in $Path"
  }
}
if ((Test-Path $uninstall) -or (Test-Path $legacyKey)) {
  throw 'Use a clean Windows test account only.'
}
New-Item -ItemType Directory -Path $root | Out-Null
try {
  $legacy = New-Item -ItemType Directory -Path (Join-Path $root 'old')
  # Unlike the PowerShell registry provider, CreateSubKey creates missing parents.
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($legacyKey.Substring(6))
  try { $key.SetValue('InstallLocation', $legacy.FullName) } finally { $key.Dispose() }
  Set-Content -LiteralPath (Join-Path $legacy.FullName 'Kaldir.exe') -Value 'legacy'
  Set-Content -LiteralPath (Join-Path $legacy.FullName 'keep.txt') -Value 'keep old'
  $shared = New-Item -ItemType Directory -Path (Join-Path $root 'shared')
  Set-Content -LiteralPath (Join-Path $shared.FullName 'keep.txt') -Value 'keep shared'
  Invoke-Installer $Setup "/S /D=$($shared.FullName)" 13
  Assert-File (Join-Path $shared.FullName 'keep.txt') 'keep shared'
  if (Test-Path (Join-Path $shared.FullName 'Ripplefold.exe')) { throw 'Installed in a non-empty folder.' }

  # Fresh install, then simulate files left alongside a v0.4.11 installation.
  $destination = Join-Path $root 'install'
  Invoke-Installer $Setup "/S /D=$destination" 0
  Assert-File (Join-Path $legacy.FullName 'Kaldir.exe') 'legacy'
  Assert-File (Join-Path $legacy.FullName 'keep.txt') 'keep old'
  $uninstaller = Join-Path $destination 'Uninstall Ripplefold.exe'
  if (!(Test-Path $uninstaller)) { throw 'No uninstaller was created.' }
  Set-Content -LiteralPath $uninstaller -Value 'old uninstaller placeholder'
  Set-Content -LiteralPath (Join-Path $destination 'keep.txt') -Value 'keep root'
  Set-Content -LiteralPath (Join-Path $destination 'resources\keep.txt') -Value 'keep nested'
  Invoke-Installer $Setup "/S /D=$destination" 0

  Invoke-Installer $uninstaller '/S' 0
  Assert-File (Join-Path $destination 'keep.txt') 'keep root'
  Assert-File (Join-Path $destination 'resources\keep.txt') 'keep nested'
  Assert-File (Join-Path $legacy.FullName 'keep.txt') 'keep old'
  foreach ($file in @('Ripplefold.exe', 'resources\app.asar', 'Uninstall Ripplefold.exe')) {
    if (Test-Path (Join-Path $destination $file)) { throw "Application file remains: $file" }
  }
  if (Test-Path $uninstall) { throw 'Uninstall registration remains.' }
  Write-Host 'PASS: fresh setup, shared-folder rejection, repair, safe removal and untouched legacy.'
} finally {
  Remove-Item -LiteralPath $root -Recurse -Force
  Remove-Item -Path $uninstall, $legacyKey -Recurse -Force -ErrorAction SilentlyContinue
}
