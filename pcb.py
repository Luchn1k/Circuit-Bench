"""PCB generation: circuit (parts + nets) -> placed, routed PCB as SVG (+ schematic, + KiCad files).

The heavy lifting is done by tscircuit through pcb/render.mjs (Node.js). Setup once:
    cd pcb && npm install
"""
import asyncio
import json
import os
import shutil
from pathlib import Path

PCB_DIR = Path(__file__).parent / "pcb"
SCRIPT = PCB_DIR / "render.mjs"
TIMEOUT = float(os.environ.get("PCB_TIMEOUT", "150"))
KEEP = ("ok", "errors", "warnings", "stats", "options", "pcb_svg", "schematic_svg", "kicad", "gerber", "extra")


def status() -> dict:
    node = shutil.which("node")
    java = shutil.which("java")
    jar = Path(os.environ.get("FREEROUTING_JAR") or (PCB_DIR / "tools" / "freerouting.jar"))
    ready = bool(node) and (PCB_DIR / "node_modules" / "tscircuit").is_dir()
    return {"node": node, "installed": ready, "freerouting": bool(java) and jar.is_file(),
            "hint": "" if ready else "Install Node.js, then run `npm install` in circuit-agent/pcb."}


def design_from(parts: list[dict], nets: list[dict], options: dict | None = None, name: str = "", wired_pins: list[str] | None = None) -> dict:
    """Keep only what the generator needs, including optional canvas geometry (x, y, rot, w, h, pin_pos).
    options: {trace_width, power_width (mm), outlines, labels (bool)}."""
    out_parts = []
    for p in parts:
        item = {
            "id": p["id"],
            "type": p["type"],
            "attrs": p.get("attrs") or {},
            "board": bool(p.get("board")),
            "pins": list(p.get("pins") or []),
        }
        for k in ("x", "y", "rot", "w", "h", "pin_pos", "model"):
            if p.get(k) is not None:
                item[k] = p[k]
        out_parts.append(item)
    return {
        "name": name or "circuit_bench",
        "options": options or {},
        "parts": out_parts,
        "wired_pins": list(wired_pins or []),
        "nets": [{"name": n.get("name") or "", "keys": list(n.get("keys") or [])} for n in nets],
    }


async def generate(parts: list[dict], nets: list[dict], options: dict | None = None, name: str = "", wired_pins: list[str] | None = None) -> dict:
    st = status()
    if not st["installed"]:
        return {"ok": False, "setup": True, "errors": [st["hint"]]}
    design = json.dumps(design_from(parts, nets, options, name=name, wired_pins=wired_pins))
    proc = await asyncio.create_subprocess_exec(
        st["node"], str(SCRIPT), cwd=str(PCB_DIR),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        out, err = await asyncio.wait_for(proc.communicate(design.encode()), TIMEOUT)
    except asyncio.TimeoutError:
        proc.kill()
        return {"ok": False, "errors": [f"PCB generation took longer than {TIMEOUT:.0f} s (circuit too large to autoroute?)."]}
    try:
        res = json.loads(out.decode("utf-8", "replace").strip().splitlines()[-1])
    except (ValueError, IndexError):
        return {"ok": False, "errors": ["PCB generator failed: " + (err.decode("utf-8", "replace")[-400:] or "no output")]}
    return {k: res[k] for k in KEEP if k in res}


def summary(res: dict) -> str:
    """Short text for the AI agent."""
    if not res.get("ok"):
        return "PCB not generated: " + "; ".join(res.get("errors") or ["unknown error"])
    s = res.get("stats", {})
    msg = (f"PCB generated ({s.get('layers', 2)}-layer, {s.get('router', 'builtin')}): {s.get('parts')} parts, "
           f"board {s.get('board_mm')} mm, {s.get('traces')} routed traces across {s.get('nets')} nets.")
    if res.get("errors"):
        msg += " Problems: " + "; ".join(res["errors"][:6])
    if res.get("warnings"):
        msg += " Warnings: " + "; ".join(res["warnings"][:4])
    return msg
