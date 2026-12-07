"""Free web tools for the agent: DuckDuckGo search, a page reader, image search and image viewing.

view_image only exists when the model can see images (VISION=auto asks LiteLLM). The picture is
handed to the model as a user message right before its next call, which works with every provider.
"""
import asyncio
import base64
import html
import re

import httpx
from ddgs import DDGS
from langchain.agents.middleware import before_model
from langchain_core.messages import HumanMessage
from langchain_core.tools import tool

from config import settings
from llm import supports_vision

HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) CircuitBench-Agent/1.0"}
IMAGE_TYPES = ("image/png", "image/jpeg", "image/webp", "image/gif")


def vision_enabled() -> bool:
    if settings.vision in ("on", "true", "1"):
        return True
    if settings.vision in ("off", "false", "0"):
        return False
    return supports_vision()


def html_to_text(page: str) -> str:
    page = re.sub(r"(?is)<(script|style|noscript|svg|head)[^>]*>.*?</\1>", " ", page)
    page = re.sub(r"(?i)</t[dh]>", " | ", page)
    page = re.sub(r"(?i)<br\s*/?>|</(p|div|li|tr|h[1-6]|section|article|table|ul|ol|pre)>", "\n", page)
    text = html.unescape(re.sub(r"<[^>]+>", " ", page))
    lines = (re.sub(r"[ \t ]+", " ", line).strip(" |") for line in text.splitlines())
    return "\n".join(line for line in lines if line)


async def _get(url: str) -> httpx.Response:
    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=settings.web_timeout) as client:
        r = await client.get(url)
        r.raise_for_status()
        return r


@tool
async def web_search(query: str) -> str:
    """Search the web with DuckDuckGo (free). Use it for pinouts, datasheets, board sizes and wiring guides.
    Returns title, URL and snippet for each result; open the best one with read_webpage."""
    try:
        rows = await asyncio.to_thread(lambda: DDGS().text(query, max_results=settings.web_search_results, backend=settings.web_search_backend))
    except Exception as e:
        return f"Search failed ({type(e).__name__}: {e}). Try different words."
    return "\n\n".join(f"{r.get('title', '')}\n{r.get('href', '')}\n{r.get('body', '')}" for r in rows) or "No results."


@tool
async def read_webpage(url: str, start: int = 0) -> str:
    """Read a web page as plain text (tables become 'a | b | c' rows). Use start to continue a long page."""
    try:
        r = await _get(url)
    except Exception as e:
        return f"Could not open {url}: {type(e).__name__}: {e}"
    kind = r.headers.get("content-type", "")
    if "pdf" in kind:
        return "This is a PDF, which this reader can't parse. Look for an HTML page with the same pinout."
    text = html_to_text(r.text) if "html" in kind or "<html" in r.text[:500].lower() else r.text
    end = start + settings.web_read_max_chars
    more = f"\n\n[{len(text) - end} more characters: call again with start={end}]" if len(text) > end else ""
    return f"Source: {r.url}\n\n{text[start:end]}{more}"


@tool
async def find_images(query: str) -> str:
    """Find pictures (e.g. 'ESP32-C3 SuperMini pinout') with DuckDuckGo image search.
    Returns titles and image URLs; look at one with view_image."""
    try:
        rows = await asyncio.to_thread(lambda: DDGS().images(query, max_results=settings.web_search_results, backend=settings.web_search_backend))
    except Exception as e:
        return f"Image search failed ({type(e).__name__}: {e})."
    return "\n\n".join(f"{r.get('title', '')}\nimage: {r.get('image', '')}\nthumbnail: {r.get('thumbnail', '')}\npage: {r.get('url', '')}"
                       for r in rows) or "No images found."


def make_view_image(pending: list[dict]):
    @tool
    async def view_image(url: str) -> str:
        """Look at an image (PNG, JPEG, WebP or GIF) from a URL, e.g. a pinout diagram from find_images.
        If the full image fails or is too large, try its thumbnail URL."""
        try:
            r = await _get(url)
        except Exception as e:
            return f"Could not download the image: {type(e).__name__}: {e}"
        kind = r.headers.get("content-type", "").split(";")[0].strip()
        if kind not in IMAGE_TYPES:
            return f"Not a supported image ({kind or 'unknown type'}). Try the thumbnail URL."
        if len(r.content) > settings.image_max_bytes:
            return f"Image is {len(r.content) // 1024} KB, over the limit. Try the thumbnail URL."
        pending.append({"url": url, "data": f"data:{kind};base64,{base64.b64encode(r.content).decode()}"})
        return "Image loaded. It is shown to you in the next message."

    return view_image


def make_image_middleware(pending: list[dict]):
    """Before each model call, hand over any image that view_image downloaded."""

    @before_model
    def show_pending_images(state, runtime):
        if not pending:
            return None
        msgs = [HumanMessage(content=[{"type": "text", "text": f"Image from view_image: {img['url']}"},
                                      {"type": "image_url", "image_url": {"url": img["data"]}}]) for img in pending]
        pending.clear()
        return {"messages": msgs}

    return show_pending_images


def web_tools(pending: list[dict]) -> tuple[list, list]:
    """Return (tools, middleware) for this request, based on .env settings."""
    if not settings.web_tools:
        return [], []
    tools = [web_search, read_webpage]
    if vision_enabled():
        tools += [find_images, make_view_image(pending)]
        return tools, [make_image_middleware(pending)]
    return tools, []
