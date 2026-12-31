<#
.SYNOPSIS
  Installs the Big Frog Print helper for the "Big Frog Production Label" Chrome extension.

.DESCRIPTION
  For the current Windows user only (no admin needed). It:
    - copies BigFrogPrintHelper.exe and the label page to %LOCALAPPDATA%\BigFrogPrint
    - downloads SumatraPDF (portable, from sumatrapdfreader.org) there, unless it's already installed
    - asks which printer gets labels and which gets invoices/estimates, and saves config.json
    - registers the helper with Chrome (and Edge) as a native messaging host, for this
      extension only
  Re-run it any time to change printers or update the helper; it keeps your previous choices
  as the defaults.

.PARAMETER LabelPrinter
  Printer name for the 4 x 6 labels. Leave out to choose from a list.

.PARAMETER DocumentPrinter
  Printer name for invoices and estimates. Leave out to choose from a list.
#>
[CmdletBinding()]
param(
    [string]$LabelPrinter,
    [string]$DocumentPrinter
)
$ErrorActionPreference = 'Stop'

$HostName    = 'com.bigfrog.printhelper'
$ExtensionId = 'knfmpogfokngnbjhomhlakcmecgjgbjj'   # fixed by the "key" in manifest.json
$SumatraUrl  = 'https://www.sumatrapdfreader.org/dl/rel/3.6.1/SumatraPDF-3.6.1-64.zip'
$Here        = $PSScriptRoot
$Dest        = Join-Path $env:LOCALAPPDATA 'BigFrogPrint'

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }

Say ''
Say 'Big Frog Print helper setup' 'Cyan'
Say "Installs to $Dest (this Windows user only)."
Say ''

# ---------- 1. The helper exe ----------
$exe = Join-Path $Here 'dist\BigFrogPrintHelper.exe'
if (-not (Test-Path $exe)) {
    if (Get-Command dotnet -ErrorAction SilentlyContinue) {
        Say 'Building the helper with the .NET SDK...'
        & dotnet publish (Join-Path $Here 'BigFrogPrintHelper.csproj') -c Release -r win-x64 -o (Join-Path $Here 'dist') | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'The build failed.' }
    } else {
        throw "dist\BigFrogPrintHelper.exe is missing and the .NET SDK isn't installed to build it."
    }
}
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
Copy-Item $exe (Join-Path $Dest 'BigFrogPrintHelper.exe') -Force
Say 'Copied the helper.' 'Green'

# ---------- 2. The label page (the helper draws labels with it) ----------
$labelSrc = Join-Path $Here '..\label'
if (-not (Test-Path (Join-Path $labelSrc 'label.html'))) { throw "The label page wasn't found at $labelSrc." }
$labelDest = Join-Path $Dest 'label'
if (Test-Path $labelDest) { Remove-Item $labelDest -Recurse -Force }
Copy-Item $labelSrc $labelDest -Recurse
Say 'Copied the label page.' 'Green'

# ---------- 3. SumatraPDF (prints PDFs without a dialog) ----------
$sumatraCandidates = @(
    (Join-Path $Dest 'SumatraPDF.exe'),
    (Join-Path $env:LOCALAPPDATA 'SumatraPDF\SumatraPDF.exe'),
    (Join-Path $env:ProgramFiles 'SumatraPDF\SumatraPDF.exe')
)
$sumatra = $sumatraCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if ($sumatra) {
    Say "SumatraPDF found: $sumatra" 'Green'
} else {
    Say "SumatraPDF isn't installed. It's a free, open-source PDF reader (GPLv3) used here only to print."
    $ans = Read-Host "Download the portable version from sumatrapdfreader.org into ${Dest}? (Y/n)"
    if ($ans -and $ans -notmatch '^(y|yes)$') { throw 'SumatraPDF is needed to print without a dialog. Install it, then run this again.' }
    $zip = Join-Path $env:TEMP 'SumatraPDF-portable.zip'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $SumatraUrl -OutFile $zip -UseBasicParsing
    $tmp = Join-Path $env:TEMP ('sumatra-' + [guid]::NewGuid())
    Expand-Archive $zip -DestinationPath $tmp -Force
    $found = Get-ChildItem $tmp -Filter 'SumatraPDF*.exe' -Recurse | Select-Object -First 1
    if (-not $found) { throw "The SumatraPDF download didn't contain SumatraPDF.exe." }
    Copy-Item $found.FullName (Join-Path $Dest 'SumatraPDF.exe') -Force
    Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue
    $sumatra = Join-Path $Dest 'SumatraPDF.exe'
    Say "Downloaded SumatraPDF to $sumatra" 'Green'
}

# ---------- 4. Printers ----------
$configPath = Join-Path $Dest 'config.json'
$old = $null
if (Test-Path $configPath) { try { $old = Get-Content $configPath -Raw | ConvertFrom-Json } catch { $old = $null } }

$printers = @(Get-Printer | Sort-Object Name | Select-Object -ExpandProperty Name)
if (-not $printers) { throw 'No printers are installed on this PC.' }

function Choose-Printer([string]$what, [string]$current, [string]$guessPattern) {
    if ($current -and ($printers -contains $current)) { $default = $current }
    else { $default = $printers | Where-Object { $_ -match $guessPattern } | Select-Object -First 1 }
    Say ''
    Say "Which printer gets the ${what}?" 'Cyan'
    for ($i = 0; $i -lt $printers.Count; $i++) {
        $mark = if ($printers[$i] -eq $default) { '  <- default' } else { '' }
        Say ("  {0,2}. {1}{2}" -f ($i + 1), $printers[$i], $mark)
    }
    while ($true) {
        $prompt = if ($default) { "Number (Enter for '$default')" } else { 'Number' }
        $ans = Read-Host $prompt
        if (-not $ans -and $default) { return $default }
        $n = 0
        if ([int]::TryParse($ans, [ref]$n) -and $n -ge 1 -and $n -le $printers.Count) { return $printers[$n - 1] }
        Say 'Type one of the numbers above.' 'Yellow'
    }
}

if (-not $LabelPrinter) {
    $LabelPrinter = Choose-Printer '4 x 6 production labels' ($old.labelPrinter) 'rollo|zebra|label|4x6|4 x 6|thermal|zd4|zd6|lp2844|munbyn|xprinter'
} elseif ($printers -notcontains $LabelPrinter) { throw "There's no printer named '$LabelPrinter'." }
if (-not $DocumentPrinter) {
    $DocumentPrinter = Choose-Printer 'invoices and estimates' ($old.documentPrinter) 'HL-L2405W'
} elseif ($printers -notcontains $DocumentPrinter) { throw "There's no printer named '$DocumentPrinter'." }

$config = [ordered]@{
    labelPrinter          = $LabelPrinter
    documentPrinter       = $DocumentPrinter
    labelPrintSettings    = if ($old.labelPrintSettings) { $old.labelPrintSettings } else { 'noscale' }
    documentPrintSettings = if ($old.documentPrintSettings) { $old.documentPrintSettings } else { 'fit' }
    sumatraPath           = $sumatra
    browserPath           = if ($old.browserPath) { $old.browserPath } else { '' }
    keepLast              = $true
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText($configPath, ($config | ConvertTo-Json), $utf8)
Say ''
Say "Labels   -> $LabelPrinter" 'Green'
Say "Invoices -> $DocumentPrinter" 'Green'

# ---------- 5. Register with Chrome (and Edge) ----------
$manifestPath = Join-Path $Dest "$HostName.json"
$manifest = [ordered]@{
    name            = $HostName
    description     = 'Big Frog Print helper: prints production labels and invoices/estimates'
    path            = (Join-Path $Dest 'BigFrogPrintHelper.exe')
    type            = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
}
[IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json), $utf8)
foreach ($root in 'HKCU:\Software\Google\Chrome\NativeMessagingHosts', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts') {
    $key = Join-Path $root $HostName
    New-Item -Path $key -Force | Out-Null
    Set-ItemProperty -Path $key -Name '(default)' -Value $manifestPath
}
Say 'Registered with Chrome and Edge.' 'Green'

# ---------- 6. Check ----------
Say ''
Say 'Checking the helper...' 'Cyan'
& (Join-Path $Dest 'BigFrogPrintHelper.exe') --ping | Out-Host
$ans = Read-Host 'Print a test label to the label printer now? (y/N)'
if ($ans -match '^(y|yes)$') { & (Join-Path $Dest 'BigFrogPrintHelper.exe') --test-label | Out-Host }

Say ''
Say 'Done. In Chrome, reload the Big Frog Production Label extension (chrome://extensions) and refresh any open CoreBridge tabs.' 'Cyan'
