"""Compile Arduino sketches (arduino-cli) and optionally run them on Wokwi's cloud simulator (wokwi-cli).

The browser runs the compiled AVR firmware itself (avr8js), so for Uno/Nano the server only compiles.
ESP32 boards can't be simulated locally with sensors; "Run on Wokwi" sends the sketch and diagram
to wokwi-cli (needs WOKWI_CLI_TOKEN) and returns the serial output.
"""
import asyncio
import hashlib
import json
import logging
import re
import shutil
import tempfile
from pathlib import Path

from config import settings

log = logging.getLogger("circuit-agent.sim")

BOARDS = {  # designer part type -> (fqbn, runs in the browser)
    "arduino-uno": ("arduino:avr:uno", True),
    "arduino-nano": ("arduino:avr:nano:cpu=atmega328", True),
    "arduino-mega": ("arduino:avr:mega:cpu=atmega2560", False),
    "esp32-devkit-v1": ("esp32:esp32:esp32", False),
    "esp32-c3-supermini": ("esp32:esp32:esp32c3:CDCOnBoot=cdc", False),
    "nano-rp2040-connect": ("arduino:mbed_nano:nanorp2040connect", False),
    "rpi-pico": ("arduino:mbed_rp2040:pico", False),   # official core: installs without an extra board-manager URL
}
CORES = {"arduino:avr": "arduino:avr", "esp32:esp32": "esp32:esp32", "arduino:mbed_nano": "arduino:mbed_nano",
         "arduino:mbed_rp2040": "arduino:mbed_rp2040"}
# header -> Arduino Library Manager name, for automatic installs
LIBS = {
    "Servo.h": "Servo", "LiquidCrystal.h": "LiquidCrystal", "LiquidCrystal_I2C.h": "LiquidCrystal I2C",
    "Adafruit_BME280.h": "Adafruit BME280 Library", "Adafruit_BMP280.h": "Adafruit BMP280 Library",
    "Adafruit_Sensor.h": "Adafruit Unified Sensor", "Adafruit_BusIO_Register.h": "Adafruit BusIO",
    "Adafruit_SGP30.h": "Adafruit SGP30 Sensor", "Adafruit_SHT31.h": "Adafruit SHT31 Library",
    "Adafruit_SSD1306.h": "Adafruit SSD1306", "Adafruit_GFX.h": "Adafruit GFX Library",
    "Adafruit_NeoPixel.h": "Adafruit NeoPixel", "DHT.h": "DHT sensor library", "RTClib.h": "RTClib",
    "PMS.h": "PMS Library", "OneWire.h": "OneWire", "DallasTemperature.h": "DallasTemperature",
    "IRremote.h": "IRremote", "IRremote.hpp": "IRremote", "HX711.h": "HX711", "MPU6050.h": "MPU6050",
    "Adafruit_MPU6050.h": "Adafruit MPU6050", "Keypad.h": "Keypad", "Stepper.h": "Stepper",
    "Encoder.h": "Encoder", "TM1637Display.h": "TM1637", "MFRC522.h": "MFRC522", "RF24.h": "RF24",
    "TinyGPS++.h": "TinyGPSPlus", "Adafruit_INA219.h": "Adafruit INA219", "Adafruit_ADS1X15.h": "Adafruit ADS1X15",
}
_cache: dict[str, dict] = {}
_lock = asyncio.Lock()  # arduino-cli doesn't like parallel installs


async def _run(args: list[str], timeout: float, cwd: str | None = None) -> tuple[int, str]:
    proc = await asyncio.create_subprocess_exec(*args, cwd=cwd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout)
    except asyncio.TimeoutError:
        proc.kill()
        return 124, f"Timed out after {timeout:.0f} s"
    # plain text: Windows line endings and terminal colour codes removed
    return proc.returncode, re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", out.decode(errors="replace")).replace("\r\n", "\n").replace("\r", "\n")


def cli() -> str | None:
    return shutil.which(settings.arduino_cli) or (settings.arduino_cli if Path(settings.arduino_cli).is_file() else None)


def _props() -> list[str]:
    out = []
    for p in settings.arduino_build_properties:
        out += ["--build-property", p]
    return out


async def status() -> dict:
    exe = cli()
    cores = []
    if exe:
        code, out = await _run([exe, "core", "list", "--format", "json"], 30)
        try:
            data = json.loads(out)
            items = data.get("platforms", data) if isinstance(data, dict) else data
            cores = [p.get("id") for p in items or []]
        except (ValueError, AttributeError):
            pass
    return {"arduino_cli": exe, "cores": cores, "auto_install": settings.arduino_auto_install,
            "wokwi": bool(settings.wokwi_cli_token and shutil.which(settings.wokwi_cli)),
            "boards": {k: {"fqbn": v[0], "browser": v[1]} for k, v in BOARDS.items()}}


def _errors(log_text: str, sketch_dir: str) -> list[dict]:
    """Pull 'file:line:col: error: msg' lines out of the compiler output."""
    out = []
    for m in re.finditer(r"^(.*?):(\d+):(\d+): (fatal error|error|warning): (.*?)\s*$", log_text, re.M):
        f = Path(m.group(1)).name
        if f.endswith((".ino", ".ino.cpp")) or sketch_dir in m.group(1):
            out.append({"line": int(m.group(2)), "col": int(m.group(3)), "kind": "error" if m.group(4) == "fatal error" else m.group(4), "msg": m.group(5)})
    return out[:40]


async def _install(exe: str, what: str, name: str) -> str:
    if what == "core":
        await _run([exe, "core", "update-index"], 300)
        code, out = await _run([exe, "core", "install", name], 900)
    else:
        code, out = await _run([exe, "lib", "install", name], 300)
    log.info("arduino-cli %s install %s -> %s", what, name, code)
    return f"$ arduino-cli {what} install {name}\n{out[-1500:]}"


async def compile_sketch(code: str, board: str) -> dict:
    """Returns {ok, hex?, bin?, fqbn, log, errors, size, installed}."""
    exe = cli()
    if not exe:
        return {"ok": False, "log": "arduino-cli not found. Install it (https://arduino.github.io/arduino-cli/) "
                "or set ARDUINO_CLI in .env to its path.", "errors": [], "setup": True}
    if board not in BOARDS:
        return {"ok": False, "log": f"Can't compile for '{board}'. Supported: {', '.join(BOARDS)}", "errors": []}
    fqbn = BOARDS[board][0]
    key = hashlib.sha256(f"{fqbn}\n{code}".encode()).hexdigest()
    if key in _cache:
        return {**_cache[key], "cached": True}
    installed, logs = [], []
    async with _lock:
        with tempfile.TemporaryDirectory(prefix="cb-") as tmp:
            sk = Path(tmp) / "sketch"
            sk.mkdir()
            (sk / "sketch.ino").write_text(code, encoding="utf-8")
            outdir = Path(tmp) / "out"
            for attempt in range(4):
                rc, out = await _run([exe, "compile", "--fqbn", fqbn, "--warnings", "default", *_props(),
                                      "--output-dir", str(outdir), str(sk)], settings.compile_timeout)
                logs.append(out)
                if rc == 0 or not settings.arduino_auto_install:
                    break
                core = re.search(r"[Pp]latform '?([\w-]+:[\w-]+)'? (?:is )?not (?:found|installed)", out)
                header = re.search(r"fatal error: ([\w.+/-]+\.h(?:pp)?): No such file", out)
                if core and core.group(1) in CORES:
                    logs.append(await _install(exe, "core", core.group(1)))
                    installed.append(core.group(1))
                elif header and Path(header.group(1)).name in LIBS and LIBS[Path(header.group(1)).name] not in installed:
                    lib = LIBS[Path(header.group(1)).name]
                    logs.append(await _install(exe, "lib", lib))
                    installed.append(lib)
                else:
                    break
            text = "\n".join(logs)
            res = {"ok": rc == 0, "fqbn": fqbn, "log": text[-8000:], "errors": _errors(text, str(sk)), "installed": installed}
            if rc != 0 and re.search(r"[Pp]latform '?[\w-]+:[\w-]+'? (?:is )?not (?:found|installed)", text):
                res["setup"] = True  # the board's core isn't installed: not a problem with the code
                res["log"] = f"The core for {fqbn} isn't installed. Run: arduino-cli core install {':'.join(fqbn.split(':')[:2])}\n\n" + res["log"]
            if rc == 0:
                hexes = sorted(outdir.glob("*.ino.hex"))
                bins = sorted(outdir.glob("*.ino.bin"))
                elfs = sorted(outdir.glob("*.ino.elf"))
                if hexes:
                    res["hex"] = hexes[0].read_text()
                if bins:
                    res["bin_path"] = str(bins[0])
                m = re.search(r"Sketch uses (\d+) bytes \((\d+)%\).*?Global variables use (\d+) bytes \((\d+)%\)", text, re.S)
                if m:
                    res["size"] = {"flash": int(m.group(1)), "flash_pct": int(m.group(2)), "ram": int(m.group(3)), "ram_pct": int(m.group(4))}
                # keep the firmware for a Wokwi run
                keep = Path(tempfile.gettempdir()) / "cb-firmware" / key
                keep.mkdir(parents=True, exist_ok=True)
                for f in hexes + bins + elfs + sorted(outdir.glob("*.ino.merged.bin")):
                    shutil.copy(f, keep / f.name)
                res["firmware_dir"] = str(keep)
    if res["ok"]:
        _cache[key] = res
        if len(_cache) > 50:
            _cache.pop(next(iter(_cache)))
    return {k: v for k, v in res.items() if k not in ("bin_path",)}


async def run_on_wokwi(code: str, board: str, diagram: dict, timeout_ms: int | None = None) -> dict:
    """Compile, then run on Wokwi's cloud simulator with wokwi-cli. Returns {ok, serial, log}."""
    if not settings.wokwi_cli_token:
        return {"ok": False, "log": "Set WOKWI_CLI_TOKEN in .env (create one at https://wokwi.com/dashboard/ci).", "setup": True}
    exe = shutil.which(settings.wokwi_cli)
    if not exe:
        return {"ok": False, "log": "wokwi-cli not found: install it (https://docs.wokwi.com/wokwi-ci/cli-installation) or set WOKWI_CLI.", "setup": True}
    comp = await compile_sketch(code, board)
    if not comp.get("ok"):
        return {"ok": False, "stage": "compile", **comp}
    fw = Path(comp["firmware_dir"])
    firmware = next(iter(sorted(fw.glob("*.merged.bin")) + sorted(fw.glob("*.hex")) + sorted(fw.glob("*.bin"))), None)
    elf = next(iter(sorted(fw.glob("*.elf"))), None)
    if not firmware:
        return {"ok": False, "log": "Compiled, but no firmware file was found."}
    timeout_ms = min(timeout_ms or settings.wokwi_timeout_ms, 60000)
    with tempfile.TemporaryDirectory(prefix="cb-wokwi-") as tmp:
        (Path(tmp) / "diagram.json").write_text(json.dumps(diagram), encoding="utf-8")
        toml = f'[wokwi]\nversion = 1\nfirmware = "{firmware.as_posix()}"\n' + (f'elf = "{elf.as_posix()}"\n' if elf else "")
        (Path(tmp) / "wokwi.toml").write_text(toml, encoding="utf-8")
        serial = Path(tmp) / "serial.log"
        env_args = [exe, "--timeout", str(timeout_ms), "--serial-log-file", str(serial), tmp]
        proc = await asyncio.create_subprocess_exec(*env_args, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
                                                    env={**__import__("os").environ, "WOKWI_CLI_TOKEN": settings.wokwi_cli_token})
        try:
            out, _ = await asyncio.wait_for(proc.communicate(), timeout_ms / 1000 + 60)
        except asyncio.TimeoutError:
            proc.kill()
            out = b"wokwi-cli did not finish in time"
        text = serial.read_text(errors="replace") if serial.exists() else ""
    log_text = out.decode(errors="replace")
    ok = proc.returncode == 0 or bool(text)  # a run usually ends at the timeout, which is fine
    return {"ok": ok, "serial": text[-20000:], "log": log_text[-4000:], "size": comp.get("size")}
