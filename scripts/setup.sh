#!/usr/bin/env bash
# Circuit Bench one-time setup for Linux / macOS.
#   bash scripts/setup.sh [--install-tools] [--skip-arduino]
# --install-tools : install missing Python / Node.js with apt, dnf, pacman or brew (asks for sudo)
# --skip-arduino  : don't install arduino-cli (needed only for compiling sketches)
set -euo pipefail
cd "$(dirname "$0")/.."

INSTALL_TOOLS=0; SKIP_ARDUINO=0
for a in "$@"; do
  case "$a" in
    --install-tools) INSTALL_TOOLS=1 ;;
    --skip-arduino) SKIP_ARDUINO=1 ;;
    *) echo "Unknown option: $a"; exit 1 ;;
  esac
done

have() { command -v "$1" >/dev/null 2>&1; }
step() { printf '\n\033[36m==> %s\033[0m\n' "$1"; }

pkg_install() {  # pkg_install <apt names> | <dnf names> | <pacman names> | <brew names>
  if   have apt-get; then sudo apt-get update && sudo apt-get install -y $1
  elif have dnf;     then sudo dnf install -y $2
  elif have pacman;  then sudo pacman -S --noconfirm $3
  elif have brew;    then brew install $4
  else echo "No supported package manager found; install manually."; exit 1; fi
}

step "Checking Python 3.10+ and Node.js 20+"
if ! have python3 && [ "$INSTALL_TOOLS" = 1 ]; then pkg_install "python3 python3-venv python3-pip" "python3 python3-pip" "python python-pip" "python"; fi
if ! have node    && [ "$INSTALL_TOOLS" = 1 ]; then pkg_install "nodejs npm" "nodejs npm" "nodejs npm" "node"; fi
have python3 || { echo "Python 3 not found. Install it, or re-run with --install-tools."; exit 1; }
have node    || { echo "Node.js not found. Install it, or re-run with --install-tools."; exit 1; }
python3 --version; node --version
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)' || { echo "Python 3.10+ is required."; exit 1; }
if ! python3 -c 'import venv, ensurepip' 2>/dev/null && [ "$INSTALL_TOOLS" = 1 ] && have apt-get; then sudo apt-get install -y python3-venv; fi

step "Python environment (.venv) and packages"
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r requirements.txt

step "PCB generator packages (pcb/)"
( cd pcb && npm install --no-audit --no-fund )

step "Freerouting autorouter (optional, needs Java 21+)"
if [ ! -f pcb/tools/freerouting.jar ] && have curl; then
  mkdir -p pcb/tools
  curl -fsSL "https://github.com/freerouting/freerouting/releases/download/v2.6.0/freerouting-2.6.0.jar" -o pcb/tools/freerouting.jar || echo "Skipped Freerouting download."
elif [ -f pcb/tools/freerouting.jar ]; then
  echo "pcb/tools/freerouting.jar already present."
fi
have java || echo "Note: install Java (JDK 21+) to enable Freerouting; built-in router works without it."

step "Settings file (.env)"
if [ ! -f .env ]; then cp .env.example .env; echo "Created .env: open it and set LLM_MODEL and its API key."
else echo ".env already exists, left unchanged."; fi

if [ "$SKIP_ARDUINO" = 0 ]; then
  step "arduino-cli (optional, for compiling sketches)"
  if have arduino-cli; then echo "arduino-cli already installed."
  elif have brew; then brew install arduino-cli || echo "Skipped."
  elif have curl; then
    mkdir -p "$HOME/.local/bin"
    curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh | BINDIR="$HOME/.local/bin" sh || echo "Skipped."
    echo "Make sure \$HOME/.local/bin is on your PATH."
  else echo "Skipped: install from https://arduino.github.io/arduino-cli/"; fi
fi

step "Done"
echo "Start the server:  .venv/bin/python server.py    then open http://localhost:8000"
echo "Test the PCB generator:  cd pcb && node test.mjs sample-blink.json"
