# Circuit Bench AI server

An optional Python backend for the Circuit Bench designer. It serves the designer and adds an
AI assistant that builds circuits and custom modules from a chat message.

- **Agent**: LangChain prebuilt agent (`langchain.agents.create_agent`).
  - Circuit tools: `search_parts`, `get_part_pins`, `get_current_diagram`, `create_custom_module`, `create_diagram`,
    `check_circuit` (it checks its own work and fixes errors), `get_part_specs`, `save_part_specs`.
  - Free web tools: `web_search` (DuckDuckGo via `ddgs`, no API key) and `read_webpage` (page to text).
  - Vision tools, added automatically when the model supports images: `find_images` + `view_image`.
    The picture is passed to the model as an image message, which works with every provider.
  - Optional Playwright MCP (real headless browser) and any other MCP servers via `.env`.
- **LLM**: any model through LiteLLM (`langchain-litellm`): OpenAI, Anthropic, Gemini, Ollama, or a LiteLLM proxy.
- **Server**: FastAPI (async) + Uvicorn. All settings are in `.env`.
- **Specs database + circuit check**: SQLite table of electrical specs per part (seeded from
  `specs_seed.json`, editable in the app, by API or by the agent) and a rules check (`erc.py`) that
  uses them. The check needs no LLM.

The designer works fully without this server; the AI tab simply shows "Not connected".

## Run

```bash
cd circuit-agent
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env        # then set LLM_MODEL and its API key
python server.py
```

Open **http://localhost:8000**. The AI dot in the top bar turns green when the assistant is ready.

## Configure (`.env`)

| Variable | What it does |
|---|---|
| `LLM_MODEL` | LiteLLM model name, e.g. `gpt-4o-mini`, `anthropic/claude-sonnet-4-5`, `gemini/gemini-2.5-flash`, `ollama/llama3.1` |
| `LLM_API_KEY` | Key for that model (or leave empty and use `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`...) |
| `LLM_API_BASE`, `LLM_PROVIDER` | For a LiteLLM proxy or self-hosted model: proxy URL and `openai` |
| `LLM_TEMPERATURE`, `LLM_MAX_TOKENS`, `LLM_TIMEOUT`, `LLM_MAX_RETRIES` | Model call settings |
| `AGENT_MAX_STEPS` | Max agent graph steps per request (each tool call uses about 2) |
| `MAX_HISTORY` | Chat messages sent back as context |
| `AGENT_EXTRA_INSTRUCTIONS` | Extra rules appended to the system prompt |
| `WEB_TOOLS`, `WEB_SEARCH_RESULTS`, `WEB_SEARCH_BACKEND`, `WEB_READ_MAX_CHARS`, `WEB_TIMEOUT` | Free web search and page reader |
| `VISION`, `IMAGE_MAX_BYTES` | Image tools: `auto` (on if the model supports images), `on`, `off` |
| `PLAYWRIGHT_MCP`, `PLAYWRIGHT_MCP_COMMAND`, `PLAYWRIGHT_MCP_ARGS` | Headless browser through Playwright MCP (needs Node.js) |
| `MCP_TOOLS_ALLOW`, `MCP_SERVERS` | Which MCP tools the agent gets; extra MCP servers as JSON |
| `SPECS_DB`, `SPECS_SEED` | SQLite file for specs (default `data/specs.db`) and the seed JSON |
| `AGENT_CAN_SAVE_SPECS` | Let the agent save specs it researched (saved as unverified) |
| `ARDUINO_CLI`, `ARDUINO_BUILD_PROPERTIES`, `ARDUINO_AUTO_INSTALL`, `COMPILE_TIMEOUT` | Compiling sketches |
| `WOKWI_CLI`, `WOKWI_CLI_TOKEN`, `WOKWI_TIMEOUT_MS` | Optional cloud runs on Wokwi |
| `HOST`, `PORT`, `RELOAD`, `LOG_LEVEL` | Server |
| `CORS_ORIGINS` | Origins allowed to call the API |
| `API_TOKEN` | Optional shared secret (header `X-API-Token`) |
| `SERVE_WEB`, `WEB_DIR` | Serve the designer from `./web` |

## Run code (simulation)

Click **▶ Code** in the top bar: the code panel opens under the canvas with an editor, a Serial monitor and
sensor sliders. **▶ Run** sends the sketch to `POST /api/sim/compile` (arduino-cli), then:

- **Arduino Uno / Nano** run live in the browser on [avr8js](https://github.com/wokwi/avr8js) (Wokwi's MIT-licensed AVR
  engine, served from `web/avr8js.mjs`), through your actual wiring, breadboard strips included:
  LEDs (with PWM brightness), RGB LEDs, buzzer, servo, LCD 16×2 / 20×4 (I2C backpack at 0x27/0x3F or 4-bit parallel),
  push buttons, slide switches, potentiometers, HC-SR04 (distance slider), PIR (motion toggle), analog sensor modules
  (level slider), **BME280/BMP280** and **SGP30** on I2C (sliders; they only answer when SDA/SCL go to A4/A5 and they're powered),
  and the Serial monitor (both directions). Compile errors are marked on the editor's line numbers.
- **Other boards** (ESP32, ESP32-C3, Mega, Pico): **Run on Wokwi** compiles, then runs the sketch with your exported
  diagram on Wokwi's cloud simulator via `wokwi-cli`, and shows the serial output. Needs `WOKWI_CLI_TOKEN`
  (free plan: 50 simulated minutes per 30 days). Custom modules aren't part of a Wokwi export.
- The AI agent has a `write_code` tool: it writes the sketch for the circuit it built, compiles it, and fixes compile errors.

Setup on your computer:

```bash
# install arduino-cli: https://arduino.github.io/arduino-cli/latest/installation/
arduino-cli core update-index
arduino-cli core install arduino:avr      # Uno/Nano (done automatically on first Run if ARDUINO_AUTO_INSTALL=true)
arduino-cli core install esp32:esp32      # only for compiling ESP32 sketches for Wokwi
```

Common libraries (Servo, LiquidCrystal I2C, Adafruit BME280/SGP30/SSD1306, DHT, NeoPixel...) install themselves the
first time a sketch includes them (`ARDUINO_AUTO_INSTALL`).

## Circuit check

The **Check** button in the designer sends the parts and nets to `POST /api/check`. The checker:

1. finds each power rail and its voltage (from `power_out` pins such as `3V3`, `5V`),
2. works out the highest voltage each signal can reach (outputs, `level_from`, pull-ups such as an LCD backpack's pull-ups to 5 V),
3. checks every pin against its limits and runs these rules:

| Rule | Example |
|---|---|
| Short / rail fight | `3V3` wired to `GND`; 5 V and 3.3 V rails joined |
| Supply range | nRF24L01 `VCC` on 5 V (max 3.6 V); PMS7003 on 3.3 V (needs 4.5–5.5 V) |
| Logic level | HC-SR04 `ECHO` (5 V) into an ESP32 pin (max 3.6 V); 5 V I2C pull-ups on a 3.3 V board (warning) |
| VIH | 3.3 V data into a WS2812B or MAX7219 running at 5 V |
| Buses | TX→TX, RX→RX, SDA↔SCL, wrong hardware I2C pin on AVR boards, I2C address clash (MPU-6050 + DS1307 at 0x68), no pull-ups |
| Pins | input-only pins (ESP32 GPIO34–39) driving a part, analog signal on a non-ADC pin, strapping-pin notes, NC pins used, missing DS18B20 pull-up |
| Loads | LED without a resistor, relay coil straight from a GPIO, missing flyback diode, rail current over budget |
| Power | part with no supply or no ground, separate grounds, a supply pin that's off by default (Nano RP2040 `5V`) |

Parts without specs still get checked: their pin roles are guessed from the names (`GND`, `VCC`, `SDA`, `TX`...).
Without the server the designer runs a smaller name-based check.

### Specs

Each part type has a JSON document. Example (`specs_seed.json` has 60+ more):

```json
"pms7003": {
  "name": "Plantower PMS7003", "kind": "sensor", "io_max_v": 3.6, "io_severity": "warn",
  "current_ma": {"typ": 100, "max": 100}, "source": "https://...", "verified": true,
  "pins": {
    "VCC": {"role": "power_in", "vmin": 4.5, "vmax": 5.5},
    "GND": {"role": "ground"},
    "TX":  {"role": "uart_tx", "level": 3.3},
    "RX":  {"role": "uart_rx"},
    "NC6,NC8": {"role": "nc"}
  }
}
```

- Pin keys are exact names, comma lists or globs (`D*`); later keys add to earlier ones. `GND.1` matches `GND`.
- `variants` overrides fields for one module variant (see `bme280`).
- `verified` marks values checked against a datasheet. Values you couldn't confirm are left out.
- Edits from the app (`origin: user`) or the agent (`origin: agent`, always unverified) are kept; restarting
  only refreshes rows that still come from the seed. **Reset** in the app goes back to the seed version.
- In the designer: select a part → **Datasheet specs** → Edit / Mark verified / Redo with AI / Reset.
  For parts with no specs, **Draft with AI** makes the agent read the datasheet and save a draft.

## PCB layout

The **PCB** button (top bar) and the agent's `generate_pcb` tool turn the circuit into a placed, autorouted board
(tscircuit, run by `pcb/render.mjs`): resistors, capacitors, LEDs, diodes, transistors and ICs get real footprints,
modules and boards get pin-header footprints. The window shows the PCB and schematic and downloads SVG plus
KiCad `.kicad_pcb`, `.kicad_sch` and `.kicad_pro`. One-time setup: install Node.js, then `cd pcb && npm install`.
`POST /api/pcb` takes the same body as `/api/check` and returns `{ok, pcb_svg, schematic_svg, kicad, stats, errors}`.
Try it without the server: `cd pcb && node test.mjs sample-blink.json` (writes `pcb/out/`; a second argument is an options JSON file).

PCB window controls: **trace width** and **power/GND width** (mm), **part outlines** and **labels** on/off (then
**Regenerate**). Exports follow those settings: SVG, **PNG at a size you choose** (width × height, keep ratio, presets up
to 8192 px), **KiCad project** (.zip with `.kicad_pcb/.kicad_sch/.kicad_pro`), **Gerber + drill** (.zip), BOM CSV and
circuit JSON (tscircuit's native format). `options` in the request: `{trace_width, power_width, outlines, labels}`;
the agent's `generate_pcb` tool takes the same settings ("thicker power traces, no outlines").

## API

- `GET /api/health` → `{ok, model, configured, missing, vision, tools, specs, check}`
- `POST /api/check` with `{parts: [{id, type, attrs, pins, board}], nets: [{name, keys}]}` (or `wires: [{a, b}]`
  instead of nets) → `{summary, issues: [{level, code, title, detail, parts, pins, source}], rails, nets, coverage}`
- `GET /api/specs`, `GET /api/specs/{type}`, `PUT /api/specs/{type}` with `{spec, verified}`, `DELETE /api/specs/{type}` (reset)
- `GET /api/sim/status` → arduino-cli path, installed cores, whether Wokwi is set up
- `POST /api/sim/compile` with `{code, board}` (board = part type, e.g. `arduino-uno`) → `{ok, hex, errors: [{line, col, msg}], size, log, installed}`
- `POST /api/sim/wokwi` with `{code, board, diagram, timeout_ms}` → `{ok, serial, log}`
- `POST /api/specs/{type}/draft` with `{catalog}` → the agent researches and saves a draft (unverified)
- `POST /api/chat/stream` (same body as `/api/chat`) → server-sent events, used by the designer so you see the agent work live:
  `status`, `turn` (a new model turn), `token` (reply text as it's written), `tool_start` / `tool_end` (each tool with a short argument
  and result), then `done` with `{reply, actions, steps}`, or `error`. A `: ping` comment is sent every 15 s while a tool is busy.
  Closing the connection (the Stop button) cancels the agent.
- `POST /api/chat` with `{message, mode: "chat" | "module" | "specs", history, catalog, diagram}` →
  `{reply, actions, steps}` (`steps` lists the tools the agent used, shown under its reply). Actions are `{"type":"diagram", parts, wires, replace}` and
  `{"type":"module", module}`, `{"type":"specs", part_type, spec}`; the browser applies them (and Undo reverts them).

The browser sends its own part catalog (types and pin names) with each request, so new parts
and your custom modules are available to the agent without changing any Python.

## Files

- `config.py`: reads `.env`
- `agent.py`: prompt, circuit tools and `run_agent()`
- `tools_web.py`: web search, page reader, image search/view
- `specs.py`: specs database (SQLite) and pin lookup
- `specs_seed.json`: built-in specs with datasheet links
- `erc.py`: the circuit check
- `sim.py`: compiling (arduino-cli) and Wokwi runs
- `web/avr8js.mjs`: the AVR simulator engine (avr8js 0.21.1, MIT)
- `server.py`: FastAPI app, MCP startup and the web server
- `web/index.html`: the Circuit Bench designer

## Notes

- The browser simulation covers the ATmega328P (Uno/Nano): GPIO, timers/PWM, ADC, USART and I2C. Not simulated yet:
  DHT22, NeoPixels, SPI displays, SoftwareSerial devices (e.g. a PMS7003 on a 5 V Uno) and the Mega's extra peripherals.
- The check is a DC rules check, not a SPICE simulation: it doesn't model timing, analog behaviour or firmware.
  For running code, export to Wokwi (Export → Wokwi diagram.json).
- Seed values marked unverified came from common module listings: check them against your own boards.

- Free search engines rate-limit heavy use; if a search fails, the agent is told and tries other words.
- Playwright MCP downloads on first run (`npx`), so the first start takes a little longer. If your Chrome
  is somewhere unusual, add `--executable-path /path/to/chrome` to `PLAYWRIGHT_MCP_ARGS`.
- Page snapshots from Playwright are saved in `.playwright-mcp/` in the folder you start the server from.

## One-time setup

Windows: `powershell -ExecutionPolicy Bypass -File scripts\setup.ps1` (add `-InstallTools` to install Python and Node.js with winget).
Linux/macOS: `bash scripts/setup.sh` (add `--install-tools` to install them with your package manager).
Both create `.venv`, install the Python packages and `pcb/` packages, create `.env` from the example, and optionally install arduino-cli (`-SkipArduino` / `--skip-arduino` to skip).
