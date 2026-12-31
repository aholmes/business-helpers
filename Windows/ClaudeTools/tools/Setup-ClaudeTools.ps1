<#
.SYNOPSIS
    One-step setup for the Big Frog purchase-sheet tools on a Windows computer.
    Usually started by double-clicking Install.cmd in the same folder.

.DESCRIPTION
    Safe to rerun. Each step is skipped if it is already done.
     1. Finds Python 3, or installs it for this user with winget
     2. Creates a private venv in %USERPROFILE%\claude-tools\.venv with every
        package the tools need (the global Python is not touched)
     3. Finds Database.kdbx in the business OneDrive (Documents\Tools)
     4. Stores the KeePass master password in Windows Credential Manager
        (hidden prompt, typed once; skipped if already stored and working)
     5. Copies the proxy and the sheet tools to %USERPROFILE%\claude-tools and
        creates the commands cb-fetch, cb-garments and build-sheet there
        (added to the user PATH)
     6. Registers the credential proxy in every Claude Desktop config found,
        backing up each config first and leaving other servers alone
     7. Tests the vault AND a live, read-only CoreBridge call (prints only the
        HTTP status and record count - never a secret)
     8. Restarts Claude Desktop so it loads the proxy
    Optional: -WithPdfTools also installs Poppler (pdftotext) and LibreOffice,
    which are only needed to read invoices / check print pages without Claude.

.PARAMETER KdbxPath   Full path to Database.kdbx, if auto-detection picks the wrong one.
.PARAMETER Yes        Answer yes to every question (install Python, restart Claude).
.PARAMETER ResetPassword  Ask for the master password again even if one is stored.
.PARAMETER WithPdfTools   Also install Poppler and LibreOffice with winget.
.PARAMETER NoRestart  Don't restart Claude Desktop at the end.

.EXAMPLE
    Install.cmd                      (double-click)
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\Setup-ClaudeTools.ps1 -Yes -WithPdfTools
#>
[CmdletBinding()]
param(
    [string]$KdbxPath,
    [switch]$Yes,
    [switch]$ResetPassword,
    [switch]$WithPdfTools,
    [switch]$NoRestart
)

$ErrorActionPreference = 'Stop'

$KeyringService = 'BigFrogVault'
$KeyringName    = 'Claude_IntegrationKeys'
$VaultRelPath   = 'Documents\Tools\Database.kdbx'
$ToolsDir       = Join-Path $env:USERPROFILE 'claude-tools'
$VenvDir        = Join-Path $ToolsDir '.venv'
$ServerName     = 'credential-proxy'
$Packages       = @('mcp', 'keyring', 'requests', 'pywin32', 'pykeepass', 'openpyxl')
$ToolFiles      = @('credential_proxy_server.py', 'cb_fetch.py', 'cb_garments.py', 'cb_job.py',
                    'build_purchase_sheet.py', 'make_purchase_sheet_template.py')
$CoreBridgeTest = 'https://developer-api.corebridge.net/api/v1/api/order/simplelist'

function Write-Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Write-Note($msg) { Write-Host "    $msg" -ForegroundColor Yellow }
function Confirm-Choice($prompt) {
    if ($Yes) { return $true }
    return (Read-Host "$prompt [Y/n]") -notmatch '^(n|no)$'
}

# 1. Python ---------------------------------------------------------------------
function Find-Python {
    $py = Get-Command py -ErrorAction SilentlyContinue
    if ($py) {
        $exe = & $py.Source -3 -c "import sys; print(sys.executable)" 2>$null
        if ($LASTEXITCODE -eq 0 -and $exe -and (Test-Path $exe.Trim())) { return $exe.Trim() }
    }
    $cmd = Get-Command python -All -ErrorAction SilentlyContinue |
        Where-Object { $_.Source -notlike '*\WindowsApps\*' } | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    return Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs\Python') -Directory -Filter 'Python3*' -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'python.exe' } |
        Where-Object { Test-Path $_ } | Select-Object -First 1
}

$VenvPython = Join-Path $VenvDir 'Scripts\python.exe'
Write-Step 'Python'
if (Test-Path $VenvPython) {
    Write-Ok 'Private environment already exists'
} else {
    $Python = Find-Python
    if (-not $Python) {
        if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
            throw 'Python 3 is not installed and winget is unavailable. Install Python from python.org ("Install for me only"), then run this again.'
        }
        if (-not (Confirm-Choice 'Python 3 not found. Install it for this user now?')) { throw 'Python is required.' }
        winget install --id Python.Python.3.13 --scope user --silent --accept-package-agreements --accept-source-agreements | Out-Null
        $Python = Find-Python
        if (-not $Python) { throw 'Python was installed but cannot be found yet. Close this window and run Install.cmd again.' }
    }
    Write-Ok "Using $Python"
    New-Item -ItemType Directory -Force -Path $ToolsDir | Out-Null
    & $Python -m venv $VenvDir
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $VenvPython)) { throw 'Could not create the private Python environment.' }
    Write-Ok "Created $VenvDir"
}

# 2. Packages -------------------------------------------------------------------
Write-Step 'Installing/updating packages'
& $VenvPython -m pip install --upgrade --quiet --disable-pip-version-check pip @Packages
if ($LASTEXITCODE -ne 0) { throw 'pip install failed (check the internet connection).' }
Write-Ok ($Packages -join ', ')

# 3. Vault ----------------------------------------------------------------------
Write-Step 'Finding the KeePass vault'
if (-not $KdbxPath) {
    $roots = @($env:OneDriveCommercial, $env:OneDrive) + @(
        Get-ChildItem $env:USERPROFILE -Directory -Filter 'OneDrive*' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    $candidates = @($roots | Where-Object { $_ } | Select-Object -Unique |
        ForEach-Object { Join-Path $_ $VaultRelPath } | Where-Object { Test-Path $_ } | Select-Object -Unique)
    if ($candidates.Count -eq 1) { $KdbxPath = $candidates[0] }
    elseif ($candidates.Count -gt 1) {
        for ($i = 0; $i -lt $candidates.Count; $i++) { Write-Host "    [$($i + 1)] $($candidates[$i])" }
        $KdbxPath = $candidates[[int](Read-Host '    More than one vault found. Which one?') - 1]
    } else {
        Write-Note "No $VaultRelPath under any OneDrive folder. Is OneDrive signed in and synced?"
        $KdbxPath = Read-Host '    Full path to Database.kdbx'
    }
}
if (-not (Test-Path $KdbxPath)) { throw "Vault not found: $KdbxPath" }
$KdbxPath = (Resolve-Path $KdbxPath).Path
[Environment]::SetEnvironmentVariable('BIGFROG_KDBX_PATH', $KdbxPath, 'User')
$env:BIGFROG_KDBX_PATH = $KdbxPath
Write-Ok $KdbxPath

# 4. Master password ------------------------------------------------------------
# Python reads it with echo off and hands it straight to Credential Manager;
# PowerShell never sees it. An existing entry is kept if it opens the vault.
Write-Step 'KeePass master password (Windows Credential Manager)'
$check = @"
import keyring, sys
from pykeepass import PyKeePass
pw = keyring.get_password('$KeyringService', '$KeyringName')
if not pw: sys.exit(2)
try: PyKeePass(r'$KdbxPath', password=pw)
except Exception: sys.exit(3)
"@
& $VenvPython -c $check 2>$null
$state = $LASTEXITCODE
if ($state -eq 0 -and -not $ResetPassword) {
    Write-Ok 'Already stored and it opens the vault - keeping it'
} else {
    if ($state -eq 3) { Write-Note 'The stored password no longer opens the vault.' }
    for ($try = 1; $try -le 3; $try++) {
        & $VenvPython -c @"
import getpass, keyring, sys
from pykeepass import PyKeePass
pw = getpass.getpass('    Type the KeePass master password (hidden): ')
try: PyKeePass(r'$KdbxPath', password=pw)
except Exception: sys.exit(1)
keyring.set_password('$KeyringService', '$KeyringName', pw)
"@
        if ($LASTEXITCODE -eq 0) { Write-Ok 'Stored'; break }
        Write-Note 'That password did not open the vault. Try again.'
        if ($try -eq 3) { throw 'Master password not stored.' }
    }
}

# 5. Tools + commands -----------------------------------------------------------
Write-Step "Installing tools in $ToolsDir"
foreach ($f in $ToolFiles) {
    $src = Join-Path $PSScriptRoot $f
    if (Test-Path $src) { Copy-Item $src $ToolsDir -Force; Write-Ok $f }
    elseif ($f -eq 'credential_proxy_server.py') { throw "$f must be in the same folder as this script." }
    else { Write-Note "$f not found next to this script - skipped" }
}
$shims = @{ 'cb-fetch' = 'cb_fetch.py'; 'cb-garments' = 'cb_garments.py'; 'build-sheet' = 'build_purchase_sheet.py' }
foreach ($name in $shims.Keys) {
    $line = "@`"$VenvPython`" `"$ToolsDir\$($shims[$name])`" %*"
    Set-Content -Path (Join-Path $ToolsDir "$name.cmd") -Value $line -Encoding ASCII
}
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (($userPath -split ';') -notcontains $ToolsDir) {
    [Environment]::SetEnvironmentVariable('Path', ($userPath.TrimEnd(';') + ";$ToolsDir"), 'User')
    Write-Ok 'Added to your PATH (new terminals): cb-fetch, cb-garments, build-sheet'
} else {
    Write-Ok 'Commands: cb-fetch, cb-garments, build-sheet'
}

# 6. Claude Desktop config ------------------------------------------------------
# Regular install reads %APPDATA%\Claude; the Microsoft Store version reads
# %LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude. Update all found.
Write-Step 'Registering the proxy with Claude Desktop'
$configDirs = @(Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Packages') -Directory -Filter 'Claude_*' -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'LocalCache\Roaming\Claude' })
$appDataDir = Join-Path $env:APPDATA 'Claude'
if ((Test-Path $appDataDir) -or $configDirs.Count -eq 0) { $configDirs += $appDataDir }
$entry = [pscustomobject]@{
    command = $VenvPython
    args    = @((Join-Path $ToolsDir 'credential_proxy_server.py'))
    env     = [pscustomobject]@{ BIGFROG_KDBX_PATH = $KdbxPath }
}
foreach ($dir in $configDirs) {
    $ConfigPath = Join-Path $dir 'claude_desktop_config.json'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $config = [pscustomobject]@{}
    if (Test-Path $ConfigPath) {
        Copy-Item $ConfigPath "$ConfigPath.bak-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
        $raw = Get-Content $ConfigPath -Raw
        if ($raw -and $raw.Trim()) { $config = $raw | ConvertFrom-Json }
    }
    if (-not ($config.PSObject.Properties.Name -contains 'mcpServers')) {
        $config | Add-Member -NotePropertyName mcpServers -NotePropertyValue ([pscustomobject]@{})
    }
    if ($config.mcpServers.PSObject.Properties.Name -contains $ServerName) { $config.mcpServers.$ServerName = $entry }
    else { $config.mcpServers | Add-Member -NotePropertyName $ServerName -NotePropertyValue $entry }
    [IO.File]::WriteAllText($ConfigPath, ($config | ConvertTo-Json -Depth 20), (New-Object Text.UTF8Encoding($false)))
    Write-Ok "$ConfigPath (backup saved)"
}

# 7. Tests ----------------------------------------------------------------------
Write-Step 'Testing the vault and CoreBridge (read-only)'
& $VenvPython -c @"
import keyring, requests, sys
from pykeepass import PyKeePass
kp = PyKeePass(r'$KdbxPath', password=keyring.get_password('$KeyringService', '$KeyringName'))
print(f'    Vault opened: {len(kp.entries)} entries')
e = kp.find_entries(title='evo.corebridge.net', first=True)
if e is None: sys.exit('    MISSING: KeePass entry evo.corebridge.net')
r = requests.get('$CoreBridgeTest', timeout=30, headers={
    'Authorization': 'Bearer ' + (e.password or '').strip(),
    'Ocp-Apim-Subscription-Key': (e.username or '').strip()})
if r.status_code != 200:
    sys.exit(f'    CoreBridge answered HTTP {r.status_code}. Check the token (password) and key (username) in that entry.')
print(f'    CoreBridge OK: {len(r.json())} orders visible')
"@
if ($LASTEXITCODE -ne 0) { throw 'Test failed (see the message above).' }

# Optional PDF tools --------------------------------------------------------------
if ($WithPdfTools) {
    Write-Step 'Installing Poppler (pdftotext) and LibreOffice'
    foreach ($id in 'oschwartz10612.Poppler', 'TheDocumentFoundation.LibreOffice') {
        winget install --id $id --silent --accept-package-agreements --accept-source-agreements | Out-Null
        Write-Ok $id
    }
}

# 8. Restart Claude Desktop -------------------------------------------------------
Write-Step 'Done'
$running = Get-Process -Name 'Claude' -ErrorAction SilentlyContinue
if ($NoRestart) {
    Write-Note 'Restart Claude Desktop (tray icon > Quit, then reopen) so it loads the proxy.'
} elseif ($running -and (Confirm-Choice 'Restart Claude Desktop now so it loads the proxy?')) {
    $running | Stop-Process -Force
    Start-Sleep -Seconds 2
    $app = Get-StartApps | Where-Object { $_.Name -eq 'Claude' } | Select-Object -First 1
    if ($app) { Start-Process "shell:AppsFolder\$($app.AppID)"; Write-Ok 'Claude Desktop restarted' }
    else { Write-Note 'Claude Desktop stopped. Reopen it from the Start menu.' }
} elseif (-not $running) {
    Write-Ok 'Claude Desktop is not running; it will load the proxy when you open it.'
}
Write-Host "`n    In Claude, ask: 'list the vault entry titles'. It should include evo.corebridge.net."
