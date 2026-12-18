# Circuit Bench one-time setup for Windows (PowerShell).
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 [-InstallTools] [-SkipArduino]
# -InstallTools : install missing Python / Node.js with winget
# -SkipArduino  : don't install arduino-cli (needed only for compiling sketches)
param([switch]$InstallTools, [switch]$SkipArduino)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Have($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }
function Winget($id) { if (Have winget) { winget install -e --id $id --accept-package-agreements --accept-source-agreements } else { throw "winget not found; install $id manually." } }

Step "Checking Python 3.10+ and Node.js 20+"
if (-not (Have python) -and $InstallTools) { Winget "Python.Python.3.12"; $env:Path += ";$env:LOCALAPPDATA\Programs\Python\Python312;$env:LOCALAPPDATA\Programs\Python\Python312\Scripts" }
if (-not (Have node) -and $InstallTools)   { Winget "OpenJS.NodeJS.LTS"; $env:Path += ";$env:ProgramFiles\nodejs" }
if (-not (Have python)) { throw "Python not found. Install it from python.org, or re-run with -InstallTools." }
if (-not (Have node))   { throw "Node.js not found. Install it from nodejs.org, or re-run with -InstallTools." }
python --version; node --version

Step "Python environment (.venv) and packages"
if (-not (Test-Path ".venv\Scripts\python.exe")) { python -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt

Step "PCB generator packages (pcb/)"
Push-Location pcb
npm.cmd install --no-audit --no-fund
Pop-Location

Step "Freerouting autorouter (optional, needs Java 21+)"
if (-not (Test-Path "pcb\tools\freerouting.jar")) {
  New-Item -ItemType Directory -Force pcb\tools | Out-Null
  try {
    Invoke-WebRequest -Uri "https://github.com/freerouting/freerouting/releases/download/v2.6.0/freerouting-2.6.0.jar" -OutFile "pcb\tools\freerouting.jar"
    Write-Host "Downloaded pcb\tools\freerouting.jar"
  } catch { Write-Host "Skipped Freerouting download: $_" -ForegroundColor Yellow }
} else { Write-Host "pcb\tools\freerouting.jar already present." }
if (-not (Have java)) { Write-Host "Note: install Java (JDK 21+) to enable Freerouting; built-in router works without it." -ForegroundColor Yellow }

Step "Settings file (.env)"
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env"; Write-Host "Created .env: open it and set LLM_MODEL and its API key." }
else { Write-Host ".env already exists, left unchanged." }

if (-not $SkipArduino) {
  Step "arduino-cli (optional, for compiling sketches)"
  if (Have arduino-cli) { Write-Host "arduino-cli already installed." }
  elseif (Have winget) { try { Winget "ArduinoSA.CLI" } catch { Write-Host "Skipped: $_" -ForegroundColor Yellow } }
  else { Write-Host "Skipped: install from https://arduino.github.io/arduino-cli/" -ForegroundColor Yellow }
}

Step "Done"
Write-Host "Start the server:  .\.venv\Scripts\python.exe server.py    then open http://localhost:8000"
Write-Host "Test the PCB generator:  cd pcb; node test.mjs sample-blink.json"
