"""All settings come from environment variables (or a .env file next to this script)."""
import json
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).parent
load_dotenv(BASE_DIR / ".env")


def env(key: str, default: str = "") -> str:
    value = (os.getenv(key) or "").strip()
    return value or default


def env_bool(key: str, default: bool) -> bool:
    return env(key, str(default)).lower() in ("1", "true", "yes", "on")


def env_num(key: str, default: str, cast=float):
    """A number from the environment, with a readable message instead of a bare ValueError."""
    raw = env(key, default)
    try:
        return cast(raw)
    except ValueError:
        raise SystemExit(f"Setting {key}={raw!r} in .env is not a valid {cast.__name__}. Fix it or remove the line.")


def env_list(key: str, default: str) -> list[str]:
    return [x.strip() for x in env(key, default).split(",") if x.strip()]


@dataclass(frozen=True)
class Settings:
    # LLM (any model LiteLLM supports: "gpt-4o-mini", "anthropic/claude-sonnet-4-5",
    # "gemini/gemini-2.5-flash", "ollama/llama3.1", or a LiteLLM proxy model name)
    llm_model: str = env("LLM_MODEL", "auto:balanced")
    llm_api_key: str | None = env("LLM_API_KEY") or None
    llm_api_base: str | None = env("LLM_API_BASE") or env("LLM_BASE_URL") or None
    llm_provider: str | None = env("LLM_PROVIDER") or None
    llm_temperature: float = env_num("LLM_TEMPERATURE", "0.2", float)
    llm_max_tokens: int = env_num("LLM_MAX_TOKENS", "4096", int)
    llm_timeout: float = env_num("LLM_TIMEOUT", "120", float)
    llm_max_retries: int = env_num("LLM_MAX_RETRIES", "2", int)

    # Agent
    agent_max_steps: int = env_num("AGENT_MAX_STEPS", "60", int)
    max_history: int = env_num("MAX_HISTORY", "12", int)
    extra_instructions: str = env("AGENT_EXTRA_INSTRUCTIONS")

    # Free web tools: DuckDuckGo search + page reader (+ image search/view when the model has vision)
    web_tools: bool = env_bool("WEB_TOOLS", True)
    web_search_results: int = env_num("WEB_SEARCH_RESULTS", "6", int)
    web_search_backend: str = env("WEB_SEARCH_BACKEND", "auto")  # auto | duckduckgo | bing | brave | ...
    web_read_max_chars: int = env_num("WEB_READ_MAX_CHARS", "12000", int)
    web_timeout: float = env_num("WEB_TIMEOUT", "20", float)
    vision: str = env("VISION", "auto").lower()  # auto | on | off
    image_max_bytes: int = env_num("IMAGE_MAX_BYTES", "4000000", int)

    # MCP servers (tools are loaded at startup). Playwright MCP needs Node.js (npx).
    playwright_mcp: bool = env_bool("PLAYWRIGHT_MCP", False)
    playwright_mcp_command: str = env("PLAYWRIGHT_MCP_COMMAND", "npx")
    playwright_mcp_args: list[str] = field(default_factory=lambda: env("PLAYWRIGHT_MCP_ARGS", "-y @playwright/mcp@latest --headless --isolated").split())
    mcp_servers_json: str = env("MCP_SERVERS")
    mcp_tools_allow: list[str] = field(default_factory=lambda: env_list(
        "MCP_TOOLS_ALLOW", "browser_navigate,browser_snapshot,browser_click,browser_wait_for,browser_navigate_back"))

    # Specs database + circuit check
    specs_db: Path = BASE_DIR / env("SPECS_DB", "data/specs.db")  # relative paths are relative to this folder
    specs_seed: Path = BASE_DIR / env("SPECS_SEED", "specs_seed.json")
    agent_can_save_specs: bool = env_bool("AGENT_CAN_SAVE_SPECS", True)

    # Running sketches: arduino-cli compiles; Uno/Nano run in the browser, other boards on Wokwi (optional)
    arduino_cli: str = env("ARDUINO_CLI", "arduino-cli")
    arduino_build_properties: list[str] = field(default_factory=lambda: [p.strip() for p in env("ARDUINO_BUILD_PROPERTIES").split(";") if p.strip()])
    arduino_auto_install: bool = env_bool("ARDUINO_AUTO_INSTALL", True)
    compile_timeout: float = env_num("COMPILE_TIMEOUT", "240", float)
    wokwi_cli: str = env("WOKWI_CLI", "wokwi-cli")
    wokwi_cli_token: str | None = env("WOKWI_CLI_TOKEN") or None
    wokwi_timeout_ms: int = env_num("WOKWI_TIMEOUT_MS", "15000", int)

    # Server
    host: str = env("HOST", "127.0.0.1")
    port: int = env_num("PORT", "8000", int)
    reload: bool = env_bool("RELOAD", False)
    log_level: str = env("LOG_LEVEL", "info")
    cors_origins: list[str] = field(default_factory=lambda: env_list("CORS_ORIGINS", "*"))
    api_token: str | None = env("API_TOKEN") or None
    serve_web: bool = env_bool("SERVE_WEB", True)
    web_dir: Path = Path(env("WEB_DIR") or BASE_DIR / "web")


    def mcp_connections(self) -> dict:
        """Playwright (if enabled) plus any servers in MCP_SERVERS (JSON, langchain-mcp-adapters format)."""
        try:
            servers = json.loads(self.mcp_servers_json) if self.mcp_servers_json else {}
            if not isinstance(servers, dict):
                raise ValueError("expected a JSON object")
        except ValueError as e:  # the app still runs, just without those MCP tools
            import logging
            logging.getLogger("config").warning("MCP_SERVERS in .env is not valid JSON (%s): ignoring it", e)
            servers = {}
        if self.playwright_mcp:
            servers.setdefault("playwright", {"command": self.playwright_mcp_command,
                                              "args": self.playwright_mcp_args, "transport": "stdio"})
        return servers


settings = Settings()
