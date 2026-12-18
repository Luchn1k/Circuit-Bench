"""FastAPI server: serves the Circuit Bench web app and the async AI endpoints.

Run:  python server.py     then open http://localhost:8000
"""
import logging
import mimetypes
from contextlib import AsyncExitStack, asynccontextmanager

import uvicorn
import asyncio
import json

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from langchain_mcp_adapters.client import MultiServerMCPClient
from langchain_mcp_adapters.tools import load_mcp_tools

import erc
import pcb as pcbgen
import sim
import specs as specdb
from agent import run_agent, stream_agent
from config import settings
from llm import missing_env, probe
from tools_web import vision_enabled

logging.basicConfig(level=settings.log_level.upper(), format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("circuit-agent")

# Windows' registry can map these to the wrong types; browsers need the right ones for the icons and manifest
for _ext, _type in ((".svg", "image/svg+xml"), (".webmanifest", "application/manifest+json"), (".ico", "image/x-icon"),
                    (".mjs", "text/javascript"), (".png", "image/png")):
    mimetypes.add_type(_type, _ext)

MCP_TOOLS: list = []  # tools from MCP servers (e.g. Playwright), loaded once at startup


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Start each MCP server once and keep its session open, so a browser page survives between tool calls."""
    log.info("Specs database: %s (%d seed specs loaded)", settings.specs_db, specdb.load_seed())
    connections = settings.mcp_connections()
    client = MultiServerMCPClient(connections) if connections else None
    async with AsyncExitStack() as stack:
        for name in connections:
            try:
                session = await stack.enter_async_context(client.session(name))
                tools = await load_mcp_tools(session)
                keep = [t for t in tools if not settings.mcp_tools_allow or t.name in settings.mcp_tools_allow]
                MCP_TOOLS.extend(keep)
                log.info("MCP '%s': %d tools (%s)", name, len(keep), ", ".join(t.name for t in keep))
            except Exception as e:  # e.g. Node.js not installed: the app still runs without these tools
                log.warning("MCP '%s' not started: %s", name, e)
        yield


app = FastAPI(title="Circuit Bench AI", version="1.1", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"])


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    mode: str = "chat"  # "chat" builds/edits diagrams, "module" drafts one custom module, "code" edits the sketch
    history: list[dict] = []
    catalog: dict = {}
    diagram: dict | None = None
    code: str | None = None      # mode "code": the sketch in the editor
    board: str = ""              # mode "code": board part type to compile for
    context: str = ""            # mode "code": cursor line / selected lines

    def code_kw(self) -> dict:
        return {"code": self.code, "board": self.board, "context": self.context} if self.mode == "code" else {}


class _Loose(BaseModel):
    model_config = ConfigDict(extra="allow")     # keep any extra fields the checker may read


class CheckPart(_Loose):
    id: str = Field(min_length=1)
    type: str = Field(min_length=1)
    attrs: dict = {}
    pins: list[str] = []
    board: bool | int | None = None


class CheckNet(_Loose):
    name: str = ""
    keys: list[str] = []


class CheckWire(_Loose):
    a: str
    b: str


class CheckRequest(BaseModel):
    # typed, so malformed input gets a 422 instead of crashing the checker with a 500
    parts: list[CheckPart]       # [{id, type, attrs, pins, board}]
    nets: list[CheckNet] | None = None   # [{name, keys: ["part:pin", ...]}]; built from wires when missing
    wires: list[CheckWire] | None = None


class SpecIn(BaseModel):
    spec: dict
    verified: bool = False


class DraftRequest(BaseModel):
    catalog: dict = {}
    note: str = ""


def check_token(token: str | None):
    if settings.api_token and token != settings.api_token:
        raise HTTPException(401, "Missing or wrong X-API-Token")


@app.get("/api/health")
async def health(recheck: bool = False):
    missing = missing_env()
    reach = await probe(force=recheck)   # cached; ?recheck=1 checks again now
    tools = (["web_search", "read_webpage"] if settings.web_tools else []) + \
        (["find_images", "view_image"] if settings.web_tools and vision_enabled() else []) + [t.name for t in MCP_TOOLS]
    return {"ok": True, "model": settings.llm_model, "configured": not missing and reach["reachable"] is not False,
            "missing": missing, "reachable": reach["reachable"], "llm_error": reach["error"],
            "vision": vision_enabled(), "tools": tools, "specs": len(specdb.list_all()), "check": True,
            "pcb": pcbgen.status()["installed"]}


@app.post("/api/check")
def check(req: CheckRequest, x_api_token: str | None = Header(None)):
    """Electrical rules check: works without an LLM."""
    check_token(x_api_token)
    dump = lambda xs: None if xs is None else [x.model_dump() for x in xs]
    try:
        return erc.check(dump(req.parts), nets=dump(req.nets), wires=dump(req.wires))
    except (KeyError, TypeError, AttributeError, ValueError) as e:   # e.g. a stored spec with a bad shape
        log.exception("check failed")
        raise HTTPException(422, f"Could not check this circuit: {type(e).__name__}: {str(e)[:200]}")


class PcbRequest(CheckRequest):
    name: str = ""
    wired_pins: list[str] = Field(default_factory=list)
    options: dict = Field(default_factory=dict)   # {router, layers, trace_width, power_width (mm), outlines, labels}


@app.post("/api/pcb")
async def make_pcb(req: PcbRequest, x_api_token: str | None = Header(None)):
    """Placed + routed PCB (SVG, schematic SVG, KiCad files) from the circuit's parts and nets. No LLM needed."""
    check_token(x_api_token)
    dump = lambda xs: None if xs is None else [x.model_dump() for x in xs]
    parts = dump(req.parts)
    nets = dump(req.nets)
    if nets is None:
        nets = erc.nets_from_wires(parts, dump(req.wires) or [])
    return await pcbgen.generate(parts, nets, req.options, name=req.name, wired_pins=req.wired_pins)


class CompileRequest(BaseModel):
    code: str = Field(min_length=1, max_length=200_000)
    board: str = "arduino-uno"


class WokwiRequest(CompileRequest):
    diagram: dict
    timeout_ms: int | None = None


@app.get("/api/sim/status")
async def sim_status():
    return await sim.status()


@app.post("/api/sim/compile")
async def sim_compile(req: CompileRequest, x_api_token: str | None = Header(None)):
    """Compile a sketch. For Uno/Nano the browser runs the returned hex itself."""
    check_token(x_api_token)
    res = await sim.compile_sketch(req.code, req.board)
    return {k: v for k, v in res.items() if k != "firmware_dir"}


@app.post("/api/sim/wokwi")
async def sim_wokwi(req: WokwiRequest, x_api_token: str | None = Header(None)):
    """Compile and run on Wokwi's cloud simulator (needs WOKWI_CLI_TOKEN). Returns the serial output."""
    check_token(x_api_token)
    return await sim.run_on_wokwi(req.code, req.board, req.diagram, req.timeout_ms)


@app.get("/api/specs")
def list_specs():
    return specdb.list_all()


@app.get("/api/specs/{part_type}")
def get_spec(part_type: str, missing: str | None = None):
    s = specdb.get(part_type)
    if not s:
        if missing == "ok":       # the web app asks this way, so parts without specs don't log 404s in the console
            return None
        raise HTTPException(404, f"No specs for '{part_type}'")
    return s


@app.put("/api/specs/{part_type}")
def put_spec(part_type: str, body: SpecIn, x_api_token: str | None = Header(None)):
    check_token(x_api_token)
    try:
        return specdb.save(part_type, body.spec, origin="user", verified=body.verified)
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.delete("/api/specs/{part_type}")
def reset_spec(part_type: str, x_api_token: str | None = Header(None)):
    """Undo local edits: back to the seed version, or removed if the part isn't in the seed."""
    check_token(x_api_token)
    return {"spec": specdb.reset(part_type)}


@app.post("/api/specs/{part_type}/draft")
async def draft_spec(part_type: str, req: DraftRequest, x_api_token: str | None = Header(None)):
    """Ask the agent to research the datasheet and save specs (marked unverified)."""
    check_token(x_api_token)
    info = req.catalog.get(part_type, {})
    if not isinstance(info, dict):
        raise HTTPException(422, f"catalog['{part_type}'] must be an object")
    if not isinstance(info.get("pins", []), list):
        raise HTTPException(422, "catalog pins must be a list")
    msg = (f"Create specs for part type '{part_type}' ({info.get('name', part_type)}). "
           f"Exact pin names: {', '.join(info.get('pins', [])) or 'unknown'}. {req.note}").strip()
    try:
        res = await run_agent(msg, [], req.catalog, None, "specs", extra_tools=MCP_TOOLS)
    except Exception as e:
        log.exception("draft failed")
        raise HTTPException(502, f"{type(e).__name__}: {str(e)[:400]}")
    return {**res, "spec": specdb.get(part_type)}


@app.post("/api/chat")
async def chat(req: ChatRequest, x_api_token: str | None = Header(None)):
    check_token(x_api_token)
    log.info("chat mode=%s parts=%d msg=%r", req.mode, len((req.diagram or {}).get("parts", [])), req.message[:80])
    try:
        return await run_agent(req.message, req.history, req.catalog, req.diagram, req.mode,
                               extra_tools=[] if req.mode == "code" else MCP_TOOLS, **req.code_kw())
    except Exception as e:  # show the real cause in the browser (bad key, model name, rate limit, ...)
        log.exception("agent failed")
        raise HTTPException(502, f"{type(e).__name__}: {str(e)[:400]}")


@app.post("/api/chat/stream")
async def chat_stream(req: ChatRequest, request: Request, x_api_token: str | None = Header(None)):
    """Server-sent events: the browser shows the agent's steps and its reply as they happen."""
    check_token(x_api_token)
    log.info("chat/stream mode=%s msg=%r", req.mode, req.message[:80])

    async def events():
        queue: asyncio.Queue = asyncio.Queue()

        async def pump():
            try:
                async for ev in stream_agent(req.message, req.history, req.catalog, req.diagram, req.mode,
                                            extra_tools=[] if req.mode == "code" else MCP_TOOLS, **req.code_kw()):
                    await queue.put(ev)
            except Exception as e:  # show the real cause (bad key, model name, rate limit, ...)
                log.exception("agent failed")
                await queue.put({"type": "error", "error": f"{type(e).__name__}: {str(e)[:400]}"})
            finally:
                await queue.put(None)

        task = asyncio.create_task(pump())
        try:
            while True:
                try:
                    ev = await asyncio.wait_for(queue.get(), timeout=15)
                except asyncio.TimeoutError:
                    yield ": ping\n\n"  # keeps proxies from closing a quiet connection (e.g. a slow page load)
                    continue
                if ev is None or await request.is_disconnected():
                    break
                yield f"event: {ev['type']}\ndata: {json.dumps(ev)}\n\n"
        finally:
            task.cancel()  # browser pressed Stop or went away: stop the agent too

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


if settings.serve_web and settings.web_dir.is_dir():
    app.mount("/", StaticFiles(directory=settings.web_dir, html=True), name="web")

if __name__ == "__main__":
    log.info("Circuit Bench on http://%s:%s  (model: %s)", settings.host, settings.port, settings.llm_model)
    uvicorn.run("server:app", host=settings.host, port=settings.port, reload=settings.reload, log_level=settings.log_level)
