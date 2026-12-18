"""Circuit Bench agent: a LangChain prebuilt agent (create_agent) whose tools build
diagrams and custom modules. The LLM is reached through LiteLLM, so any provider works.

The browser sends the part catalog and the current diagram with every request, so the
agent always works with exactly the parts the designer knows about.
"""
import json
import random
import re
import string
from typing import Any

from langchain.agents import create_agent
from langchain_core.tools import tool
from langgraph.errors import GraphRecursionError
from pydantic import BaseModel, Field

import erc
import sim
import pcb as pcbgen
import specs as specdb
from config import settings
from ask import ASK_RULE, ask_tool
from code_agent import CODE_PROMPT, build_code_tools, circuit_text
from llm import make_model
from tools_web import web_tools

WIRE_COLORS = ["green", "red", "black", "blue", "yellow", "orange", "purple", "white", "gray", "brown", "cyan", "magenta"]
FEATURES = ["usb", "mcu", "sensor", "screen", "relay", "metal fan", "to92"]

PROMPT = """You are the assistant inside Circuit Bench, a browser circuit designer for Arduino, ESP32 and breakout modules.
You change the user's circuit only by calling tools. The browser applies your tool results; the user can press Undo.

How to work:
1. Find parts with search_parts and check exact pin names with get_part_pins before wiring. Pin names are case sensitive.
2. To build or change a circuit, call create_diagram ONCE with every part and wire. Wire endpoints are "partId:pinName".
   - replace=true builds a new circuit. replace=false adds parts/wires to the current one (new ids must not clash).
   - To change the existing circuit, read it with get_current_diagram, then send the full updated circuit with replace=true.
   - Leave x/y empty; the designer lays parts out. Part ids: short, letters first (uno, led1, r1, bme1).
   - If the tool returns errors, fix them and call it again.
3. If a needed board or module is missing from the catalog, create it first with create_custom_module and use the type it returns.
4. Prefer real modules (Wokwi parts and breakout modules) for Arduino/ESP projects; use schematic symbols (resistor_s, cap, gnd, vcc...) for analog schematics.
5. Electrical care: share GND between boards and modules, use 3.3 V for 3.3 V-logic parts, add current-limit resistors for LEDs, note level shifting when 5 V logic meets 3.3 V parts.
   Use get_part_specs for supply range, logic level and I2C address when unsure.
5b. When the user asks for a PCB, board layout, Gerber or KiCad files, build and check the circuit first, then call generate_pcb
   (it places footprints and autoroutes). Tell them the preview opens in the PCB window and mention routing problems it reports.
6. When the user wants code or a working project, call write_code with a complete sketch for the pins you wired
   (Uno/Nano sketches run live in the designer's simulator).
7. create_diagram answers with the nets that are really connected and a rules check. Read them: every pin you name in
   your reply must be in those nets exactly as you say (an LED "on D9" is board pin 9 -> resistor -> LED, LED -> GND;
   a button "on D2" is D2 -> button -> GND with INPUT_PULLUP, never 5 V straight to GND through the button).
   Fix every ERROR and every wiring mistake by calling create_diagram again, then tell the user about remaining warnings.
8. {ask}

{research}
Reply briefly in plain text: what you built, which pins you used, and any caution. Do not paste JSON.

Part catalog (type: name [category]):
{catalog}
{extra}"""

SPEC_FORMAT = """Spec JSON format (voltages in V, currents in mA, unknown values left out, never guessed):
{"name": "...", "kind": "board|sensor|module|display|actuator|power|led|passive",
 "logic_v": 3.3, "io_max_v": 3.6, "io_max_ma": 20, "pin_matrix": false, "i2c_addr": ["0x76", "0x77"],
 "current_ma": {"typ": 1, "max": 5}, "source": "datasheet URL", "notes": "short practical notes",
 "pins": {"VCC": {"role": "power_in", "vmin": 3.0, "vmax": 5.5}, "GND": {"role": "ground"},
          "SDA": {"role": "i2c_sda", "pullup": "VCC"}, "TX": {"role": "uart_tx", "level": 3.3},
          "OUT": {"role": "output", "level_from": "VCC"}, "3V3": {"role": "power_out", "v": 3.3, "max_ma": 500},
          "D*": {"role": "gpio"}, "D2,D4": {"funcs": ["adc"]}, "D12": {"strap": "boot note"}}}
Pin keys: exact pin name, comma list, or glob; later keys add to earlier ones.
Roles: power_in, power_out, ground, gpio (board I/O), input, output, analog_in, analog_out, i2c_sda, i2c_scl,
spi_mosi, spi_miso, spi_sck, spi_cs, uart_tx, uart_rx, open_drain, passive, switch, led_a, led_k, coil, contact, nc, reset, enable, ref.
Pin fields: vmin/vmax (supply range or max input), v and max_ma (supply outputs), level or level_from (output high level),
pullup (pin name or volts the module pulls the line up to), vih, input_only, funcs (board: adc, pwm, i2c_sda, i2c_scl, uart_tx, uart_rx, spi_*),
strap, required, note."""

SPECS_PROMPT = """
The user wants electrical specs for one part type so the circuit checker can use them.
Research the real datasheet (and the breakout board's docs) with the web tools, then call save_part_specs once.
Only include values you found; put the main source URL in "source". Use the exact pin names given.
Reply in two or three sentences: key limits (supply range, logic level) and anything you could not confirm.
""" + SPEC_FORMAT

MODULE_PROMPT = """
The user is in the custom module builder. Create exactly ONE module with create_custom_module that matches their description
(real pin order of the common breakout board, real size in mm if known, typical PCB colour). Do not call create_diagram.
If the description could mean different boards (several versions with different pins or pin order), ask with ask_user first,
listing each candidate with its pins, e.g. "MAX30102 breakout, 5 pins: VIN, SDA, SCL, INT, GND".
Then reply in one or two sentences, mentioning anything the user should double-check on their own board.
The module fills the builder's form; the user reviews and saves it, so don't say it was added to the library."""


class PartIn(BaseModel):
    id: str = Field(description="Unique part id, e.g. 'led1'")
    type: str = Field(description="Part type from the catalog")
    x: float | None = Field(None, description="Optional canvas x in px; leave empty for auto layout")
    y: float | None = Field(None, description="Optional canvas y in px")
    rot: int = Field(0, description="Rotation: 0, 90, 180 or 270")
    attrs: dict[str, str] = Field(default_factory=dict, description="Optional attributes, e.g. {'color':'red'} or {'value':'220'}")


class WireIn(BaseModel):
    a: str = Field(description="First endpoint 'partId:pin'")
    b: str = Field(description="Second endpoint 'partId:pin'")
    color: str = Field("green", description="Wire colour: " + ", ".join(WIRE_COLORS))


def _as_dict(x: Any) -> dict:
    return x.model_dump() if hasattr(x, "model_dump") else dict(x)


def build_tools(catalog: dict, diagram: dict | None, actions: list[dict]):
    """Tools are closures over this request's catalog, diagram and action list."""
    catalog = dict(catalog)

    @tool
    def search_parts(query: str) -> str:
        """Search the part catalog by words in the type, name or category (e.g. 'bme280', 'servo', 'esp32')."""
        words = query.lower().split()
        hits = [f"{t}: {p.get('name', t)} [{p.get('category', '')}]" for t, p in catalog.items()
                if all(w in f"{t} {p.get('name', '')} {p.get('category', '')}".lower() for w in words)]
        return "\n".join(hits[:25]) or "No match. Try a shorter word, or create a custom module."

    @tool
    def get_part_pins(part_type: str) -> str:
        """List the exact pin names (and options) of a part type."""
        p = catalog.get(part_type)
        if not p:
            return f"Unknown type '{part_type}'. Use search_parts."
        out = {"type": part_type, "name": p.get("name"), "pins": p.get("pins", [])}
        if p.get("options"):
            out["attrs options"] = p["options"]
        return json.dumps(out)

    @tool
    def get_current_diagram() -> str:
        """Return the user's current circuit (parts, attributes and wires)."""
        if not diagram:
            return json.dumps({"parts": [], "wires": []})
        return json.dumps({k: v for k, v in diagram.items() if k != "pcb_parts"})

    @tool
    def create_custom_module(name: str, left: list[str] | None = None, right: list[str] | None = None,
                             top: list[str] | None = None, bottom: list[str] | None = None,
                             color: str = "#1c4f9c", features: str = "sensor", chip: str = "",
                             width_mm: float = 0, height_mm: float = 0, is_board: bool = False,
                             short_label: str = "", prefix: str = "m") -> str:
        """Create a custom breakout module/board and add it to the user's library.
        left/right list pins top-to-bottom, top/bottom list pins left-to-right (2.54 mm pitch).
        Each pin is 'NAME' or 'NAME|label|note'. Pins joined inside the board use NAME.1, NAME.2.
        color: PCB colour hex. features: space-separated from usb, mcu, sensor, screen, relay, metal fan, to92.
        is_board=true for microcontroller boards. Returns the new part type to use in create_diagram."""
        edges = {"L": left or [], "R": right or [], "T": top or [], "B": bottom or []}
        names = [str(p).split("|")[0].strip() for pins in edges.values() for p in pins]
        if not names:
            return "Error: add at least one pin."
        bad = [n for n in names if not n or re.search(r"[\s:]", n)]
        dupes = sorted({n for n in names if names.count(n) > 1})
        if bad or dupes:
            return f"Error: invalid pin names {bad} or duplicates {dupes} (use NAME.1/NAME.2 for joined pins)."
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:24] or "module"
        mtype = f"custom-{slug}-{''.join(random.choices(string.ascii_lowercase + string.digits, k=4))}"
        module = {"type": mtype, "name": name, "short": short_label, "cat": "My modules",
                  "pre": re.sub(r"[^A-Za-z0-9]", "", prefix)[:8] or "m",
                  "color": color if re.fullmatch(r"#[0-9a-fA-F]{6}", color or "") else "#1c4f9c",
                  "deco": " ".join(f for f in FEATURES if f in (features or "")), "chip": chip,
                  "board": 1 if is_board else 0, **{k: [str(p) for p in v] for k, v in edges.items() if v}}
        if width_mm > 0:
            module["w"] = width_mm
        if height_mm > 0:
            module["h"] = height_mm
        actions.append({"type": "module", "module": module})
        catalog[mtype] = {"name": name, "category": "My modules", "pins": names}
        return f"Created module type '{mtype}' with pins {names}."

    @tool
    def create_diagram(name: str, parts: list[PartIn], wires: list[WireIn], replace: bool = True) -> str:
        """Build the circuit in the designer. parts: every part; wires: every connection 'partId:pin'.
        replace=true replaces the canvas, replace=false adds to the current circuit."""
        parts = [_as_dict(p) for p in parts]
        wires = [_as_dict(w) for w in wires]
        errors = []
        # parts this call may refer to: with replace=false, the current circuit plus anything already added this turn
        pending = next((a for a in actions if a["type"] == "diagram"), None)
        existing: dict[str, str] = {}
        if not replace:
            if not (pending and pending.get("replace")):
                existing.update({p["id"]: p["type"] for p in (diagram or {}).get("parts", [])})
            if pending:
                existing.update({p["id"]: p["type"] for p in pending["parts"]})
        ids: dict[str, str] = dict(existing)
        for p in parts:
            if not re.fullmatch(r"[A-Za-z][\w-]{0,30}", p["id"] or ""):
                errors.append(f"bad part id '{p['id']}'")
            elif p["id"] in ids:
                errors.append(f"duplicate part id '{p['id']}'")
            if p["type"] not in catalog:
                errors.append(f"unknown type '{p['type']}' (use search_parts)")
            ids[p["id"]] = p["type"]
        for w in wires:
            for end in (w["a"], w["b"]):
                pid, _, pin = end.partition(":")
                ptype = ids.get(pid)
                if not ptype:
                    errors.append(f"wire end '{end}': no part '{pid}'")
                elif ptype in catalog and catalog[ptype].get("pins") and pin not in catalog[ptype]["pins"]:
                    errors.append(f"wire end '{end}': '{ptype}' has no pin '{pin}' (pins: {', '.join(catalog[ptype]['pins'][:40])})")
            if w.get("color") not in WIRE_COLORS:
                w["color"] = "green"
        if errors:
            return "Not applied. Fix these and call create_diagram again:\n- " + "\n- ".join(errors[:30])
        if not replace and pending:  # a second addition this turn: keep the first one too
            pending["parts"] = pending["parts"] + parts
            pending["wires"] = pending["wires"] + wires
            return (f"Added to the circuit: {len(parts)} parts, {len(wires)} wires (with your earlier changes this turn).\n"
                    + review())
        actions[:] = [a for a in actions if a["type"] != "diagram"]
        actions.append({"type": "diagram", "name": name, "parts": parts, "wires": wires, "replace": replace})
        return f"Diagram '{name}' ready: {len(parts)} parts, {len(wires)} wires.\n" + review()

    def built_circuit() -> dict | None:
        """The circuit as it will be after this turn: the built diagram (plus the current one when adding)."""
        built = next((a for a in reversed(actions) if a["type"] == "diagram"), None)
        if not built:
            return None
        d = {"parts": list(built["parts"]), "wires": list(built["wires"])}
        if not built.get("replace") and diagram:
            d["parts"] = diagram.get("parts", []) + d["parts"]
            d["wires"] = diagram.get("wires", []) + d["wires"]
        return d

    def review() -> str:
        """What every net really connects, and the rules check, written for the model to verify its own wiring."""
        d = built_circuit()
        if not d:
            return ""
        try:
            cp = check_parts(d)
            nets = [n["keys"] for n in erc.nets_from_wires(cp, d["wires"])
                    if len({k.split(":", 1)[0] for k in n["keys"]}) > 1]
            res = erc.check(cp, wires=d["wires"])
        except Exception as e:  # the review is a help, never a reason to fail the build
            return f"(could not review the wiring: {type(e).__name__})"
        lines = ["What is actually connected (one net per line):"]
        lines += [" - " + " = ".join(sorted(n)) for n in nets[:40]]
        issues = [f" - {x['level'].upper()}: {x['title']} - {x['detail']}" for x in res["issues"] if x["level"] != "info"]
        lines += ["Rules check:"] + (issues[:15] or [" - no errors or warnings"])
        lines.append("Before replying, trace every connection you will describe (for example 'LED on D9' must be "
                     "board pin 9 -> resistor -> LED anode, LED cathode -> GND, all in the nets above). "
                     "If anything differs from what you intended, or there is an ERROR, call create_diagram again with the fix. "
                     "Describe only the connections that are really in the nets above. "
                     "If the nets already match and there is no ERROR, you are done: do not call create_diagram again.")
        return "\n".join(lines)

    def check_parts(d: dict) -> list[dict]:
        out = []
        for p in d.get("parts", []):
            c = catalog.get(p.get("type"), {})
            out.append({"id": p["id"], "type": p["type"], "attrs": p.get("attrs") or {}, "pins": c.get("pins", []), "board": bool(c.get("board"))})
        return out

    @tool
    def check_circuit() -> str:
        """Run the electrical rules check on the circuit you just built (or the current one): supply voltages,
        5 V into 3.3 V pins, TX/RX and SDA/SCL mix-ups, I2C address clashes, missing resistors, overloaded rails."""
        d = built_circuit()
        if d:
            res = erc.check(check_parts(d), wires=d["wires"])
        elif diagram:
            res = erc.check(check_parts(diagram), nets=diagram.get("nets"), wires=diagram.get("wires", []))
        else:
            return "No circuit yet."
        lines = [f"{x['level'].upper()}: {x['title']} - {x['detail']}" for x in res["issues"] if x["level"] != "info"]
        cov = res["coverage"]
        tail = f"\n(no specs for: {', '.join(cov['missing'])}; their pins were guessed from names)" if cov["missing"] else ""
        return ("\n".join(lines) or "No errors or warnings.") + tail

    @tool
    async def generate_pcb(layers: int = 2, packing: str = "normal", trace_width: float = 0.25, power_width: float = 0.0, outlines: bool = True, labels: bool = True) -> str:
        """Turn the circuit you just built (or the user's current one) into a real PCB layout: footprints placed and traces
        autorouted, shown to the user as a PCB preview they can download as SVG or KiCad files. Call it when the user asks
        for a PCB, board layout, Gerber or KiCad. Reports routed traces and any routing problems.
        layers: 1 for single-layer (one copper side, no vias/crossings) or 2 for double-layer (default 2);
        packing: 'normal' (default, keeps canvas spacing) or 'tight' (compact board with minimal gaps);
        trace_width: signal trace thickness in mm (0.1-2, default 0.25); power_width: thickness for power/GND nets (0 = same as
        trace_width, use 0.5-1 for power); outlines=false leaves out the part outlines (silkscreen/fabrication drawings);
        labels=false leaves out reference text."""
        d = built_circuit()
        if d:
            cp = check_parts(d)
            nets = erc.nets_from_wires(cp, d["wires"])
            board_name = d.get("name") or ""
            wired_pins = [e for w in d["wires"] for e in (w.get("a"), w.get("b")) if e]
        elif diagram and diagram.get("parts"):
            cp = diagram.get("pcb_parts") or check_parts(diagram)
            nets = diagram.get("nets") or erc.nets_from_wires(check_parts(diagram), diagram.get("wires", []))
            board_name = diagram.get("name") or ""
            wired_pins = [e for w in diagram.get("wires", []) for e in (w.get("a"), w.get("b")) if e]
        else:
            return "No circuit yet. Build one with create_diagram first."
        res = await pcbgen.generate(cp, nets, {"layers": 1 if layers == 1 else 2,
                                               "packing": "tight" if packing == "tight" else "normal",
                                               "trace_width": trace_width,
                                               "power_width": power_width or trace_width,
                                               "outlines": outlines, "labels": labels},
                                    name=board_name, wired_pins=wired_pins)
        if res.get("ok"):
            actions[:] = [a for a in actions if a["type"] != "pcb"]
            actions.append({"type": "pcb", **res})
        return pcbgen.summary(res)

    @tool
    def get_part_specs(part_type: str) -> str:
        """Electrical specs of a part type from the specs database: supply range, logic level, pin roles, I2C address, current."""
        s = specdb.get(part_type)
        return json.dumps(s) if s else f"No specs saved for '{part_type}'."

    @tool
    async def write_code(code: str, board_type: str = "") -> str:
        """Put a complete Arduino sketch (.ino) in the designer's code editor, replacing what's there. Use the pins you wired.
        It is compiled first when the server has arduino-cli; compile errors come back so you can fix them and call again.
        board_type: the board's part type (e.g. arduino-uno); defaults to the board in the circuit."""
        built = next((a for a in reversed(actions) if a["type"] == "diagram"), None)
        parts = (built or {}).get("parts") or (diagram or {}).get("parts", [])
        board = board_type or next((p["type"] for p in parts if catalog.get(p["type"], {}).get("board")), "arduino-uno")
        if sim.cli() and board in sim.BOARDS:
            res = await sim.compile_sketch(code, board)
            if not res.get("ok") and not res.get("setup"):
                errs = "\n".join(f"line {e['line']}: {e['msg']}" for e in res.get("errors", [])[:12]) or res.get("log", "")[-1500:]
                return f"Not placed: it doesn't compile for {board}. Fix and call write_code again:\n{errs}"
            note = (f" Compiled for {board}: {res['size']['flash']} bytes." if res.get("size")
                    else f" (Not compiled: the {board} core isn't installed on the server.)" if res.get("setup") else "")
        else:
            note = " (Not compiled: arduino-cli isn't set up on the server.)"
        actions[:] = [a for a in actions if a["type"] != "code"]
        actions.append({"type": "code", "code": code})
        return "Sketch placed in the editor." + note

    tools = [search_parts, get_part_pins, get_current_diagram, create_custom_module, create_diagram, check_circuit, get_part_specs, write_code, generate_pcb, ask_tool(actions)]

    if settings.agent_can_save_specs:
        @tool
        def save_part_specs(part_type: str, spec_json: str) -> str:
            """Save researched specs for a part type (JSON in the spec format). Saved as unverified until the user checks it."""
            try:
                spec = json.loads(spec_json)
                known = set(catalog.get(part_type, {}).get("pins") or [])
                if known:
                    from fnmatch import fnmatchcase
                    unknown = [k for key in spec.get("pins", {}) for k in key.split(",")
                               if not any(fnmatchcase(n, k.strip()) or fnmatchcase(n.split(".")[0], k.strip()) for n in known)]
                    if unknown:
                        return f"Not saved: pins {unknown} don't exist on '{part_type}'. Its pins are: {sorted(known)}"
                saved = specdb.save(part_type, spec, origin="agent", verified=False)
            except (ValueError, TypeError) as e:
                return f"Not saved: {e}"
            actions.append({"type": "specs", "part_type": part_type, "spec": saved})
            return f"Saved specs for '{part_type}' (unverified)."
        tools.append(save_part_specs)
    return tools


def _text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if not isinstance(content, (list, tuple)):      # tool args can be a bare int / bool / None
        return "" if content is None else str(content)
    return "".join(c.get("text", "") if isinstance(c, dict) else str(c) for c in content)


def research_rules(names: set[str]) -> str:
    if not names & {"web_search", "browser_navigate"}:
        return ""
    rules = ["7. Research before guessing: for a module, board or pinout you are not sure about, use web_search, then read_webpage"
             + (" (or browser_navigate then browser_snapshot for pages that need JavaScript)" if "browser_navigate" in names else "")
             + " on a good source (datasheet, manufacturer, Adafruit, SparkFun, Random Nerd Tutorials)."]
    if "view_image" in names:
        rules.append("   For a pinout picture, use find_images then view_image (try the thumbnail if the full image fails).")
    rules.append("   Name the source URL in your reply. Never invent pin orders: say what you could not confirm.")
    return "\n".join(rules)


def _prepare(message, history, catalog, diagram, mode, model, extra_tools, code=None, board="", context=""):
    actions: list[dict] = []
    pending_images: list[dict] = []
    catalog = catalog or {}
    web, middleware = web_tools(pending_images)
    if mode == "code":  # sketch editor: small in-place edits to the code, no circuit tools
        board = board or next((p["type"] for p in (diagram or {}).get("parts", []) if catalog.get(p["type"], {}).get("board")), "arduino-uno")
        code_tools, _ = build_code_tools(code or "", board, actions)
        code_tools.append(ask_tool(actions))
        prompt = CODE_PROMPT.format(board=board, circuit=circuit_text(diagram, board), context=context or "(none)",
                                    extra=settings.extra_instructions) + "\n" + ASK_RULE + "\n" + research_rules({t.name for t in web})
        agent = create_agent(model or make_model(), code_tools + web, system_prompt=prompt, middleware=middleware)
        msgs = [{"role": m["role"], "content": m["content"]} for m in (history or [])[-settings.max_history:]
                if m.get("role") in ("user", "assistant") and m.get("content")]
        msgs.append({"role": "user", "content": message})
        return agent, {"messages": msgs}, {"recursion_limit": settings.agent_max_steps}, actions
    tools = build_tools(catalog, diagram, actions) + web + list(extra_tools or [])
    listing = "\n".join(f"{t}: {p.get('name', t)} [{p.get('category', '')}]" for t, p in catalog.items()) or "(catalog not sent)"
    prompt = PROMPT.format(catalog=listing, extra=settings.extra_instructions, research=research_rules({t.name for t in tools}), ask=ASK_RULE)
    if mode == "module":
        prompt += MODULE_PROMPT
    elif mode == "specs":
        prompt += SPECS_PROMPT
    agent = create_agent(model or make_model(), tools, system_prompt=prompt, middleware=middleware)
    msgs = [{"role": m["role"], "content": m["content"]} for m in (history or [])[-settings.max_history:]
            if m.get("role") in ("user", "assistant") and m.get("content")]
    msgs.append({"role": "user", "content": message})
    return agent, {"messages": msgs}, {"recursion_limit": settings.agent_max_steps}, actions


def _short(x: Any, n: int = 160) -> str:
    if isinstance(x, dict):
        x = next(iter(x.values()), "") if len(x) == 1 else ", ".join(f"{k}={v}" for k, v in x.items() if not isinstance(v, (list, dict)))
    s = _text(getattr(x, "content", x)) if not isinstance(x, str) else x
    s = " ".join(str(s).split())
    return s[:n] + ("…" if len(s) > n else "")


async def run_agent(message: str, history: list[dict] | None = None, catalog: dict | None = None,
                    diagram: dict | None = None, mode: str = "chat", model=None, extra_tools: list | None = None, **code_kw) -> dict:
    """Run one turn. Returns {"reply", "actions", "steps"}; the browser applies the actions."""
    # one code path for both endpoints: run the streaming version and keep only its final result,
    # so questions, out-of-steps handling and the step list are identical
    async for ev in stream_agent(message, history, catalog, diagram, mode, model, extra_tools, **code_kw):
        if ev["type"] == "done":
            return {"reply": ev["reply"], "actions": ev["actions"], "steps": ev["steps"]}
    return {"reply": "", "actions": [], "steps": []}


def _out_of_steps(actions: list[dict]) -> str:
    done = {"module": "created the module", "diagram": "built the circuit", "code": "wrote the sketch",
            "code_edit": "edited the code", "specs": "saved specs"}
    kept = list(dict.fromkeys(done[a["type"]] for a in actions if a["type"] in done))
    return ("I ran out of steps before finishing (AGENT_MAX_STEPS in .env). "
            + (f"What I finished is applied: I {', '.join(kept)}. " if kept else "Nothing was changed. ")
            + "Ask me to continue, or give me a narrower request.")


async def stream_agent(message: str, history: list[dict] | None = None, catalog: dict | None = None,
                       diagram: dict | None = None, mode: str = "chat", model=None, extra_tools: list | None = None, **code_kw):
    """Same as run_agent, but yields events as they happen:
    {type: "status"} | {type: "token", text} | {type: "tool_start", id, tool, arg} |
    {type: "tool_end", id, tool, result} | {type: "action", action} | {type: "done", reply, actions, steps}.
    "action" is sent as soon as a tool produces one; "done" repeats the full list.
    code_kw (mode "code"): code, board, context for the sketch editor's assistant."""
    agent, inp, cfg, actions = _prepare(message, history, catalog, diagram, mode, model, extra_tools, **code_kw)
    steps, reply, names, sent = [], "", {}, 0
    yield {"type": "status", "text": "Thinking"}
    try:
        async for ev in agent.astream_events(inp, config=cfg, version="v2"):
            kind, data = ev["event"], ev.get("data", {})
            if kind == "on_chat_model_start":
                yield {"type": "turn"}  # a new model turn: text streamed before a tool call is the agent thinking out loud
            elif kind == "on_chat_model_stream":
                text = _text(getattr(data.get("chunk"), "content", ""))
                if text:
                    yield {"type": "token", "text": text}
            elif kind == "on_chat_model_end":
                out = data.get("output")
                if out is not None and not getattr(out, "tool_calls", None):
                    reply = _text(out.content).strip() or reply
            elif kind == "on_tool_start":
                run = ev["run_id"]
                names[run] = ev["name"]
                arg = _short(data.get("input") or {}, 120)
                steps.append({"tool": ev["name"], "arg": arg})
                yield {"type": "tool_start", "id": run, "tool": ev["name"], "arg": arg}
            elif kind == "on_tool_end":
                run = ev["run_id"]
                yield {"type": "tool_end", "id": run, "tool": names.get(run, ev["name"]), "result": _short(data.get("output"), 200)}
                while sent < len(actions):  # results the browser can show right away (module, code, circuit)
                    yield {"type": "action", "action": actions[sent]}
                    sent += 1
    except GraphRecursionError:  # out of steps: finish with what was already built instead of failing
        reply = _out_of_steps(actions)
    asked = next((a for a in reversed(actions) if a["type"] == "question"), None)
    if not asked and not any(a["type"] in ("diagram", "module", "code", "code_edit") for a in actions):
        asked = _question_in_text(reply)   # the model asked in plain text instead of calling ask_user
        if asked:
            actions.append(asked)
            yield {"type": "action", "action": asked}
    if asked:
        reply = asked["question"]
    yield {"type": "done", "reply": reply, "actions": actions, "steps": steps}


_CHOICE = re.compile(r"\b(which|what kind|what type|prefer|choose|pick|or|do you mean|should i use|would you like)\b", re.I)
_ITEM = re.compile(r"^\s*(?:\d+[.)]|[-*•])\s+(.+?)\s*$")


def _question_in_text(reply: str) -> dict | None:
    """Turn a plain-text 'which one? 1. A 2. B' reply into a question action, so the user still gets buttons.
    Needs a line ending in '?' and 2-6 list items; nothing is changed when the reply only reports work."""
    lines = [l for l in (reply or "").splitlines() if l.strip()]
    qs = [l for l in lines if l.rstrip().endswith("?") and not _ITEM.match(l) and _CHOICE.search(l)]
    items = [m.group(1) for l in lines if (m := _ITEM.match(l))]
    if not qs or not 2 <= len(items) <= 6:
        return None
    clean = lambda t: re.sub(r"[*_`]+", "", t).strip()
    opts = []
    for it in items:
        it = clean(it)
        head = re.split(r"\s+[-–—:]\s+|:\s", it, maxsplit=1)[0]   # "DHT22 - digital sensor" -> "DHT22"
        opts.append((head if 2 <= len(head) <= 60 else it)[:140])
    question = clean(qs[-1])[:600]
    intro = clean(lines[0]) if lines and not _ITEM.match(lines[0]) and lines[0] not in qs else ""
    return {"type": "question", "question": (intro + " " + question).strip() if intro and len(intro) < 200 else question,
            "options": list(dict.fromkeys(opts))}
