@echo off
rem Big Frog Production Label: double-click to install or update it for this Windows user.
rem Uses ProductionLabel.zip if it is in the same folder; otherwise downloads the latest one.
setlocal
set "BF_HERE=%~dp0"
set "BF_URL=https://raw.githubusercontent.com/aholmes/business-helpers/main/Chrome/extensions/ProductionLabel/install/ProductionLabel.zip"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $t=Join-Path $env:TEMP ('bf-label-'+[guid]::NewGuid()); try { New-Item -ItemType Directory $t | Out-Null; $z=Join-Path $env:BF_HERE 'ProductionLabel.zip'; if (Test-Path -LiteralPath $z) { Write-Host 'Using ProductionLabel.zip from this folder.' } else { Write-Host 'Downloading the latest version...'; $z=Join-Path $t 'p.zip'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest $env:BF_URL -OutFile $z -UseBasicParsing }; Expand-Archive -LiteralPath $z -DestinationPath (Join-Path $t 'x'); & (Join-Path $t 'x\Install-ProductionLabel.ps1') } catch { Write-Host ''; Write-Host ('Setup stopped: '+$_.Exception.Message) -ForegroundColor Red; exit 1 } finally { Remove-Item -LiteralPath $t -Recurse -Force -ErrorAction SilentlyContinue }"
echo.
pause
