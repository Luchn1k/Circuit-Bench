"""Coding assistant for the sketch editor: tools that edit the sketch in place, a few lines at a time.

The agent works on a copy of the editor's text. Every edit is recorded as an action
{"type": "code_edit", "op", "start", "end", "text", "old"} with 1-based, inclusive line numbers that refer
to the sketch as it was just before that edit; the browser replays them in order, so only the touched lines
change in the editor. A full rewrite is a separate tool the agent may use only when asked (or when the editor is empty).
"""
from langchain_core.tools import tool

import sim

CODE_PROMPT = """You are the coding assistant inside Circuit Bench's Arduino code editor.
You change the user's sketch only by calling tools. The browser applies each edit to the exact lines; the user can press Undo.

How to edit:
1. Read before editing: read_code shows the sketch with line numbers. Line numbers are 1-based.
2. Make the smallest change that does the job:
   - one line or a few lines: replace_lines(start_line, end_line, new_text) on just those lines
   - new lines: insert_lines(after_line, new_text) (after_line=0 puts them at the top)
   - remove lines: delete_lines(start_line, end_line)
   - a short exact snippet inside a line: replace_text(old, new)
   Never resend unchanged lines. Each tool returns the updated lines with their new numbers: use those numbers next,
   because inserting or deleting shifts the lines below.
3. rewrite_code replaces the whole sketch. Use it only when the editor is empty or the user explicitly asks for a new sketch.
4. After editing, call compile_code when it is available. Fix every error with more small edits, then compile again.
5. Use the pins actually wired in the circuit below. Keep the user's style, names and comments.
   If the user refers to "this line" or "the selection", it means the lines given under Editor context.
6. If it is unclear which lines or what behaviour the user means, ask with ask_user (see below) instead of guessing.

Reply briefly in plain text: what you changed and on which lines, and anything the user must do (install a library, rewire).
Do not paste the whole sketch back in the reply.

Board: {board}
Circuit:
{circuit}

Editor context:
{context}
{extra}"""


def _num(lines: list[str], a: int, b: int) -> str:
    a, b = max(1, a), min(len(lines), b)
    w = len(str(max(b, 1)))
    return "\n".join(f"{i:>{w}}| {lines[i - 1]}" for i in range(a, b + 1)) or "(empty)"


def circuit_text(diagram: dict | None, board: str) -> str:
    """Compact wiring: which part pins share a net with each board pin."""
    if not diagram:
        return "(circuit not sent)"
    parts = diagram.get("parts") or []
    lines = ["Parts: " + ", ".join(f"{p.get('id')} ({p.get('type')})" for p in parts)]
    for n in diagram.get("nets") or []:
        keys = n.get("keys") or []
        if len(keys) > 1:
            lines.append("Net " + (n.get("name") or "") + ": " + " — ".join(keys))
    return "\n".join(lines[:80])


def build_code_tools(code: str, board: str, actions: list[dict]):
    buf = {"lines": (code or "").split("\n")}
    if buf["lines"] == [""]:
        buf["lines"] = []

    def lines() -> list[str]:
        return buf["lines"]

    def record(op: str, start: int, end: int, new: list[str]):
        L = lines()
        old = L[start - 1:end] if end >= start else []
        actions.append({"type": "code_edit", "op": op, "start": start, "end": end, "text": "\n".join(new), "old": "\n".join(old)})
        buf["lines"] = L[:start - 1] + new + L[end:]

    def around(start: int, count: int) -> str:
        L = lines()
        a, b = max(1, start - 2), min(len(L), start + max(count, 1) + 1)
        return f"Sketch now has {len(L)} lines. Around the change:\n" + _num(L, a, b)

    def bad_range(start: int, end: int) -> str | None:
        n = len(lines())
        if start < 1 or end < start or end > n:
            return f"Error: lines {start}–{end} are outside the sketch (it has {n} lines). Call read_code."
        return None

    def split(text: str) -> list[str]:
        t = (text or "").replace("\r\n", "\n")
        return t[:-1].split("\n") if t.endswith("\n") else t.split("\n")

    def indent_of(line: str) -> str:
        return line[:len(line) - len(line.lstrip(" \t"))]

    def reindent(old: list[str], new: list[str]) -> list[str]:
        """Models often drop leading spaces in replacement lines. When every new line is flush left
        but the lines it replaces were indented, give each new line the old indentation."""
        if not old or not new or any(indent_of(x) for x in new if x.strip()):
            return new
        if not any(indent_of(x) for x in old if x.strip()):
            return new
        if len(new) == len(old):                       # line-for-line: keep each line's own indent
            return [(indent_of(o) + n) if n.strip() else n for o, n in zip(old, new)]
        base = indent_of(next(x for x in old if x.strip()))
        return [(base + n) if n.strip() else n for n in new]

    @tool
    def read_code(start_line: int = 1, end_line: int = 0) -> str:
        """Show the sketch with line numbers. end_line=0 means to the end."""
        L = lines()
        if not L:
            return "The editor is empty. Use rewrite_code to write a sketch."
        return f"{len(L)} lines.\n" + _num(L, start_line, end_line or len(L))

    @tool
    def replace_lines(start_line: int, end_line: int, new_text: str) -> str:
        """Replace lines start_line..end_line (inclusive) with new_text (one or more lines). Only those lines change."""
        if err := bad_range(start_line, end_line):
            return err
        new = reindent(lines()[start_line - 1:end_line], split(new_text))
        record("replace", start_line, end_line, new)
        return f"Replaced lines {start_line}–{end_line} with {len(new)} line(s). " + around(start_line, len(new))

    @tool
    def insert_lines(after_line: int, new_text: str) -> str:
        """Insert new_text as new line(s) after line after_line (0 = at the top)."""
        n = len(lines())
        if after_line < 0 or after_line > n:
            return f"Error: after_line must be 0–{n}."
        new = split(new_text)
        record("insert", after_line + 1, after_line, new)
        return f"Inserted {len(new)} line(s) after line {after_line}. " + around(after_line + 1, len(new))

    @tool
    def delete_lines(start_line: int, end_line: int) -> str:
        """Delete lines start_line..end_line (inclusive)."""
        if err := bad_range(start_line, end_line):
            return err
        record("delete", start_line, end_line, [])
        return f"Deleted lines {start_line}–{end_line}. " + around(start_line, 0)

    @tool
    def replace_text(old: str, new: str) -> str:
        """Replace an exact snippet that appears once in the sketch (may span lines). Only the lines it touches change."""
        text = "\n".join(lines())
        count = text.count(old) if old else 0
        if count != 1:
            return f"Error: the snippet appears {count} times; it must appear exactly once. Add more surrounding text or use replace_lines."
        i = text.index(old)
        start = text.count("\n", 0, i) + 1
        end = start + old.count("\n")
        L = lines()
        seg = "\n".join(L[start - 1:end])
        off = i - sum(len(x) + 1 for x in L[:start - 1])
        new_seg = seg[:off] + new + seg[off + len(old):]
        new_lines = new_seg.split("\n")
        record("replace", start, end, new_lines)
        return f"Changed lines {start}–{end}. " + around(start, len(new_lines))

    @tool
    def rewrite_code(code: str) -> str:
        """Replace the WHOLE sketch. Only when the editor is empty or the user asked for a new sketch."""
        new = split(code)
        if lines() and lines()[-1] == "" and new and new[-1] != "":
            new.append("")                              # keep the sketch's final newline
        record("rewrite", 1, len(lines()), new)
        return f"Sketch rewritten: {len(new)} lines."

    tools = [read_code, replace_lines, insert_lines, delete_lines, replace_text, rewrite_code]

    if sim.cli() and board in sim.BOARDS:
        @tool
        async def compile_code() -> str:
            """Compile the current sketch for the circuit's board. Returns OK or the errors with line numbers."""
            res = await sim.compile_sketch("\n".join(lines()), board)
            if res.get("setup"):
                return "Can't compile: " + res.get("log", "")[:300]
            if res.get("ok"):
                s = res.get("size") or {}
                return f"Compiles OK for {board}" + (f": {s['flash']} bytes flash ({s['flash_pct']}%), {s['ram']} bytes RAM." if s else ".")
            errs = res.get("errors") or []
            if errs:
                return "Compile errors:\n" + "\n".join(f"line {e['line']}: {e['msg']}" for e in errs[:12])
            return "Compile failed:\n" + res.get("log", "")[-1500:]
        tools.append(compile_code)

    return tools, buf
