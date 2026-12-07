"""Part specs database (SQLite).

One row per part type, holding a JSON document (see specs_seed.json for the format).
Seed rows are loaded from specs_seed.json; rows edited by the user or the agent are kept
and never overwritten by the seed.
"""
import json
import sqlite3
import threading
from datetime import datetime, timezone
from fnmatch import fnmatchcase

from config import settings

_lock = threading.Lock()
_db: sqlite3.Connection | None = None
ORIGINS = ("seed", "user", "agent")


def db() -> sqlite3.Connection:
    global _db
    if _db is None:
        settings.specs_db.parent.mkdir(parents=True, exist_ok=True)
        _db = sqlite3.connect(settings.specs_db, check_same_thread=False)
        _db.execute("""CREATE TABLE IF NOT EXISTS specs (
            type TEXT PRIMARY KEY, data TEXT NOT NULL, origin TEXT NOT NULL,
            verified INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL)""")
        _db.commit()
    return _db


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def seed_data() -> dict:
    path = settings.specs_seed
    return json.loads(path.read_text(encoding="utf-8")).get("parts", {}) if path.exists() else {}


def load_seed() -> int:
    """Insert seed specs that aren't in the database yet, and refresh rows that still come from the seed."""
    count = 0
    with _lock:
        con = db()
        for type_, spec in seed_data().items():
            row = con.execute("SELECT origin FROM specs WHERE type=?", (type_,)).fetchone()
            if row and row[0] != "seed":
                continue  # the user or the agent changed it: keep theirs
            con.execute("INSERT OR REPLACE INTO specs VALUES (?,?,?,?,?)",
                        (type_, json.dumps(spec), "seed", int(bool(spec.get("verified"))), now()))
            count += 1
        con.commit()
    return count


def get(type_: str) -> dict | None:
    with _lock:
        row = db().execute("SELECT data, origin, verified, updated FROM specs WHERE type=?", (type_,)).fetchone()
    if not row:
        return None
    return {**json.loads(row[0]), "type": type_, "origin": row[1], "verified": bool(row[2]), "updated": row[3]}


def get_many(types) -> dict:
    return {t: s for t in set(types) if (s := get(t))}


def list_all() -> list[dict]:
    with _lock:
        rows = db().execute("SELECT type, data, origin, verified, updated FROM specs ORDER BY type").fetchall()
    return [{"type": t, "name": json.loads(d).get("name", t), "origin": o, "verified": bool(v), "updated": u}
            for t, d, o, v, u in rows]


def save(type_: str, spec: dict, origin: str = "user", verified: bool | None = None) -> dict:
    if origin not in ORIGINS:
        raise ValueError(f"origin must be one of {ORIGINS}")
    if not isinstance(spec.get("pins"), dict):
        raise ValueError("spec needs a 'pins' object")
    bad = [k for k, v in spec["pins"].items() if not isinstance(v, dict)]
    if bad:
        raise ValueError(f"each pin spec must be an object, e.g. {{\"VCC\": {{\"role\": \"power\"}}}}; bad: {', '.join(map(str, bad[:5]))}")
    clean = {k: v for k, v in spec.items() if k not in ("type", "origin", "updated")}
    if verified is None:
        verified = bool(clean.get("verified")) if origin == "user" else False
    clean["verified"] = verified
    with _lock:
        con = db()
        con.execute("INSERT OR REPLACE INTO specs VALUES (?,?,?,?,?)",
                    (type_, json.dumps(clean), origin, int(verified), now()))
        con.commit()
    return get(type_)


def reset(type_: str) -> dict | None:
    """Drop local edits. Seed parts go back to the seed version; other parts are removed."""
    with _lock:
        con = db()
        con.execute("DELETE FROM specs WHERE type=?", (type_,))
        con.commit()
    seed = seed_data().get(type_)
    if seed:
        return save(type_, seed, origin="seed", verified=bool(seed.get("verified")))
    return None


# ---------- pin lookup ----------

def _merge(base: dict, extra: dict) -> dict:
    out = {**base}
    for k, v in extra.items():
        out[k] = sorted(set(out.get(k, [])) | set(v)) if k == "funcs" else v
    return out


def resolve(spec: dict, variant: str | None = None) -> dict:
    """Apply a variant's overrides to a spec."""
    var = (spec.get("variants") or {}).get(variant or "")
    if not var:
        return spec
    pins = dict(spec.get("pins", {}))
    for key, val in (var.get("pins") or {}).items():
        pins[key + "#variant"] = val  # added last, so it wins
    return {**spec, **{k: v for k, v in var.items() if k != "pins"}, "pins": pins}


def pin_spec(spec: dict, pin: str) -> dict:
    """Merged attributes of every key that matches this pin (exact name, base name before '.', or glob)."""
    base = pin.split(".")[0]
    out: dict = {}
    for key, attrs in (spec.get("pins") or {}).items():
        for item in key.split("#")[0].split(","):
            item = item.strip()
            if item and (fnmatchcase(pin, item) or fnmatchcase(base, item)):
                out = _merge(out, attrs)
                break
    return out


GUESS = [  # used for parts with no spec: a rough role from the pin name
    (("GND", "G", "VSS", "GND1", "GND2", "AGND", "DC-", "IN-", "OUT-", "B-", "V-"), {"role": "ground"}),
    (("VCC", "VIN", "VDD", "5V", "3V3", "3.3V", "V+", "+5V", "+3V3", "VBUS", "DC+", "PWR"), {"role": "power_in"}),
    (("SDA",), {"role": "i2c_sda"}), (("SCL",), {"role": "i2c_scl"}),
    (("TX", "TXD", "TXO"), {"role": "uart_tx"}), (("RX", "RXD", "RXI"), {"role": "uart_rx"}),
    (("MOSI", "DIN", "SDI"), {"role": "spi_mosi"}), (("MISO", "DOUT", "SDO"), {"role": "spi_miso"}),
    (("SCK", "CLK", "SCLK"), {"role": "spi_sck"}), (("CS", "SS", "CSN", "NSS"), {"role": "spi_cs"}),
    (("NC",), {"role": "nc"}),
]


def guess_pin(pin: str) -> dict:
    base = pin.split(".")[0].upper()
    for names, attrs in GUESS:
        if base in names:
            return {**attrs, "guessed": True}
    return {}
