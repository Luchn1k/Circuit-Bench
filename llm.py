"""Single place that knows how to reach the LLM (via LiteLLM). Everything else imports from here.

Provider cheat sheet (set in .env):
  Direct provider    LLM_MODEL=gpt-4o-mini | anthropic/claude-sonnet-4-5 | gemini/gemini-2.5-flash
  Local Ollama       LLM_MODEL=ollama/llama3.1   LLM_API_BASE=http://localhost:11434
  LiteLLM proxy / any OpenAI-compatible gateway or local server (LM Studio, vLLM, llama.cpp...)
                     LLM_MODEL=<name the gateway exposes, e.g. auto:balanced>  (openai/ is added for you)
                     LLM_API_BASE=http://host:port/v1   LLM_API_KEY=<gateway key, or anything>
"""
import litellm
from langchain_litellm import ChatLiteLLM

from config import settings


def litellm_model() -> str:
    """Same rule as the book agent: behind a gateway/proxy, a bare name (e.g. auto:balanced) means openai/<name>."""
    m = settings.llm_model
    if settings.llm_api_base and "/" not in m and not settings.llm_provider:
        return f"openai/{m}"
    return m


def litellm_kwargs() -> dict:
    """Connection args shared by every LiteLLM call. Gateways that ignore auth still need a non-empty key."""
    return {
        "model": litellm_model(),
        "api_key": settings.llm_api_key or ("dummy" if settings.llm_api_base else None),
        "api_base": settings.llm_api_base,
        "custom_llm_provider": settings.llm_provider,
    }


def make_model() -> ChatLiteLLM:
    return ChatLiteLLM(
        **litellm_kwargs(),
        temperature=settings.llm_temperature,
        max_tokens=settings.llm_max_tokens,
        request_timeout=settings.llm_timeout,
        max_retries=settings.llm_max_retries,
    )


def missing_env() -> list[str]:
    """Env vars LiteLLM says are still needed for the configured model (empty = ready)."""
    if settings.llm_api_base:  # gateway/local server: key is optional
        return []
    try:
        env = litellm.validate_environment(model=settings.llm_model, api_key=settings.llm_api_key,
                                           api_base=settings.llm_api_base)
        return env.get("missing_keys", [])
    except Exception:
        return []


def provider_error() -> str:
    """A readable error when LiteLLM can't tell which provider LLM_MODEL belongs to (empty = fine)."""
    try:
        litellm.get_llm_provider(model=litellm_model(), custom_llm_provider=settings.llm_provider or None,
                                 api_base=settings.llm_api_base or None)
        return ""
    except Exception as e:
        return (f"LLM_MODEL '{settings.llm_model}' has no known provider. Use a provider prefix "
                f"(e.g. openai/, anthropic/, gemini/, ollama/) or set LLM_API_BASE for a gateway. ({str(e)[:120]})")


_probe: dict = {"t": 0.0, "res": None}
_probe_lock = None
PROBE_TTL = 300  # seconds between real checks


async def probe(force: bool = False) -> dict:
    """Can the LLM actually be reached? {"reachable": True/False/None, "error": str}.
    Gateways / local servers: GET {api_base}/models (lists models, runs none, so it costs no generation requests).
    Direct providers (no LLM_API_BASE): not probed (that would need a paid call), reachable is None.
    Cached for PROBE_TTL seconds so the health endpoint stays cheap."""
    import asyncio, time
    import httpx
    global _probe_lock
    if err := provider_error():
        return {"reachable": False, "error": err}
    if not settings.llm_api_base:
        return {"reachable": None, "error": ""}
    if _probe_lock is None:
        _probe_lock = asyncio.Lock()
    async with _probe_lock:
        if not force and _probe["res"] is not None and time.time() - _probe["t"] < PROBE_TTL:
            return _probe["res"]
        url = settings.llm_api_base.rstrip("/") + "/models"
        headers = {"Authorization": f"Bearer {settings.llm_api_key}"} if settings.llm_api_key else {}
        try:
            async with httpx.AsyncClient(timeout=6) as c:
                r = await c.get(url, headers=headers)
            if r.status_code in (401, 403):
                res = {"reachable": False, "error": f"The LLM gateway rejected the key (HTTP {r.status_code}). Check LLM_API_KEY."}
            elif r.status_code >= 500:
                res = {"reachable": False, "error": f"The LLM gateway is up but failing (HTTP {r.status_code}). Try again later."}
            else:  # 200, or 404 on servers without /models: the server answered, so it is reachable
                res = {"reachable": True, "error": ""}
        except httpx.HTTPError as e:
            res = {"reachable": False, "error": f"Can't reach the LLM at {settings.llm_api_base} ({type(e).__name__}). "
                                                "Check LLM_API_BASE and that the gateway is running."}
        _probe.update(t=time.time(), res=res)
        return res


def supports_vision() -> bool:
    try:
        return bool(litellm.supports_vision(model=litellm_model(),custom_llm_provider=settings.llm_provider))
    except Exception:
        return False
