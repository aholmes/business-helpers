<#
  Installs or updates the Big Frog Production Label for the current Windows user (no admin
  needed): the print helper, and a copy of the Chrome extension in a folder that stays put.
  Run by Install-ProductionLabel.cmd from the unpacked ProductionLabel.zip.

  Chrome does not let an installer add an extension from outside the Web Store on an
  unmanaged PC, so the last step is done by hand in Chrome, once per Chrome profile.
#>
$ErrorActionPreference = 'Stop'
$Source = Join-Path $PSScriptRoot 'ProductionLabel'
$Root   = Join-Path $env:LOCALAPPDATA 'BigFrogPrint'
$Dest   = Join-Path $Root 'extension'

# 1. The print helper: SumatraPDF, printer choices, registration with Chrome
& (Join-Path (Join-Path $Source 'helper') 'Install-PrintHelper.ps1')

# 2. The extension. Copy to a new folder first, so a failed copy leaves the old one working.
$new = "$Dest.new"
if (Test-Path -LiteralPath $new) { Remove-Item -LiteralPath $new -Recurse -Force }
New-Item -ItemType Directory -Force -Path $new | Out-Null
Get-ChildItem -LiteralPath $Source | Where-Object { $_.Name -ne 'helper' } | Copy-Item -Destination $new -Recurse
$version = (Get-Content -LiteralPath (Join-Path $new 'manifest.json') -Raw | ConvertFrom-Json).version
if (Test-Path -LiteralPath $Dest) { Remove-Item -LiteralPath $Dest -Recurse -Force }
Move-Item -LiteralPath $new -Destination $Dest

# 3. Which Chrome profiles already load the extension from that folder?
$loaded = @()
$userData = Join-Path (Join-Path (Join-Path $env:LOCALAPPDATA 'Google') 'Chrome') 'User Data'
$needle = $Dest.Replace('\', '\\')
if (Test-Path -LiteralPath $userData) {
    foreach ($dir in Get-ChildItem -LiteralPath $userData -Directory) {
        foreach ($name in 'Secure Preferences', 'Preferences') {
            $file = Join-Path $dir.FullName $name
            if (-not (Test-Path -LiteralPath $file)) { continue }
            try { $text = [IO.File]::ReadAllText($file) } catch { continue }
            if ($text.IndexOf($needle, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $loaded += $dir.Name; break }
        }
    }
}

Write-Host ''
Write-Host "Production Label $version is ready on this PC." -ForegroundColor Green
if ($loaded.Count) {
    Write-Host ''
    Write-Host "Already added to Chrome profile(s): $($loaded -join ', ')"
    Write-Host 'To finish the update there: close every Chrome window and open Chrome again.' -ForegroundColor Cyan
    Write-Host ''
    Write-Host 'To add it to another Chrome profile:' -ForegroundColor Cyan
} else {
    Write-Host ''
    Write-Host 'Last step, in the Chrome profile you use for CoreBridge:' -ForegroundColor Cyan
}
$copied = $false
try { Set-Clipboard -Value $Dest; $copied = $true } catch { }
Write-Host '  1. Go to   chrome://extensions'
Write-Host '  2. If "Big Frog Production Label" is listed from an older setup, click Remove on it.'
Write-Host '  3. Turn on "Developer mode" (top right), then click "Load unpacked".'
if ($copied) { Write-Host '  4. In the Folder box, press Ctrl+V (this path is copied for you), then click "Select Folder":' }
else         { Write-Host '  4. In the Folder box, enter this path, then click "Select Folder":' }
Write-Host "       $Dest" -ForegroundColor Yellow
Write-Host '  5. Refresh any open CoreBridge tabs.'
