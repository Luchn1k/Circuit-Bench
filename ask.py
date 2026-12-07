"""ask_user: lets any agent mode stop and ask the user a clarifying question instead of guessing.

The tool ends the agent's turn (return_direct). It records {"type": "question", "question", "options"} so the
browser can show the options as buttons; the user's answer comes back as the next message, with the history.
"""
from langchain_core.tools import tool

ASK_RULE = """When the request is unclear, ask instead of guessing: if several different parts or modules could match
(for example MAX30102 vs MAX30100, a 4-pin vs a 6-pin version, I2C vs SPI board), the pin order differs between versions,
or a key choice is missing (which board, which pin), call ask_user ONCE with a short question and 2–4 concrete options,
then stop. Make the options specific (name, interface, pins), using what you already found. Only ask when a wrong guess
would build the wrong thing; for small details pick a sensible default and say which one you picked.
Never ask a question in your text reply: every question to the user goes through ask_user, so the app can show the
options as buttons. Always give at least 2 options."""


def ask_tool(actions: list[dict]):
    @tool(return_direct=True)
    def ask_user(question: str, options: list[str] | None = None) -> str:
        """Ask the user to choose or confirm before continuing, when the request is ambiguous.
        question: one short question. options: 2–4 short concrete answers the user can click (they may also type their own).
        Your turn ends here; the answer arrives as the user's next message."""
        opts = [" ".join(str(o).split())[:140] for o in (options or []) if str(o).strip()][:6]
        if len(opts) == 1:  # a single option is not a choice: let the user also say no
            opts.append("Something else (I'll describe it)")
        q = " ".join(str(question).split())[:600]
        actions.append({"type": "question", "question": q, "options": opts})
        return q + ("".join(f"\n- {o}" for o in opts) if opts else "")
    return ask_user
