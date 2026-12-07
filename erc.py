"""Electrical rules check (ERC) with a simple DC model.

Works on nets (groups of connected pins) plus the part specs:
  1. finds every power rail and its voltage (from power_out pins),
  2. works out the highest voltage each signal net can reach (outputs, pull-ups, rails),
  3. checks each pin against its datasheet limits and runs the wiring rules below.

No SPICE here: it catches the mistakes that fry parts or stop a circuit working
(shorts, wrong supply, 5 V into 3.3 V pins, TX to TX, SDA to SCL, address clashes,
missing resistors, overloaded regulators) and says why, with the datasheet link.
"""
from collections import defaultdict

import specs as specdb

INPUT_ROLES = {"gpio", "input", "uart_rx", "i2c_sda", "i2c_scl", "spi_mosi", "spi_sck", "spi_cs",
               "analog_in", "reset", "enable", "open_drain", "shift", "i2c_aux"}
DRIVEN_INPUTS = {"input", "uart_rx", "spi_mosi", "spi_sck", "spi_cs", "i2c_scl", "coil", "led_a"}
OUTPUT_ROLES = {"output", "analog_out", "uart_tx", "spi_miso"}
RESISTIVE = ("resistor", "pot")
DIODES = ("diode", "schottky", "zener")
GROUND_NAMES = {"GND", "0V", "VSS", "AGND"}


def _volts(name: str):
    """'5V' -> 5.0, '3V3' -> 3.3, '+3.3V' -> 3.3, else None."""
    s = (name or "").upper().lstrip("+").replace("VCC", "").strip()
    try:
        if s.endswith("V"):
            return float(s[:-1])
        if "V" in s:
            a, b = s.split("V", 1)
            return float(f"{a}.{b}")
    except ValueError:
        pass
    return None


def nets_from_wires(parts: list[dict], wires: list[dict]) -> list[dict]:
    """Group pins into nets from pin-to-pin wires (pins named X.1, X.2 on one part are joined)."""
    parent: dict[str, str] = {}

    def find(k):
        parent.setdefault(k, k)
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k

    def union(a, b):
        parent[find(a)] = find(b)

    for p in parts:
        first: dict[str, str] = {}
        for pin in p.get("pins") or []:
            key, base = f"{p['id']}:{pin}", pin.split(".")[0]
            find(key)
            if base in first:
                union(key, first[base])
            else:
                first[base] = key
    for w in wires:
        if w.get("a") and w.get("b"):
            union(w["a"], w["b"])
    groups = defaultdict(list)
    for k in parent:
        groups[find(k)].append(k)
    return [{"name": "", "keys": v} for v in groups.values() if len(v) > 1]


class Check:
    def __init__(self, parts, nets, spec_map):
        self.parts = {p["id"]: p for p in parts}
        self.issues: list[dict] = []
        self.spec: dict[str, dict] = {}
        self.guessed: set[str] = set()
        for pid, p in self.parts.items():
            s = spec_map.get(p["type"])
            if s:
                self.spec[pid] = specdb.resolve(s, (p.get("attrs") or {}).get("variant"))
            else:
                self.spec[pid] = {"pins": {}, "kind": "board" if p.get("board") else ""}
                self.guessed.add(pid)
        # pin attributes
        self.pa: dict[str, dict] = {}
        for pid, p in self.parts.items():
            for pin in p.get("pins") or []:
                a = specdb.pin_spec(self.spec[pid], pin) if pid not in self.guessed else {}
                if not a:
                    a = specdb.guess_pin(pin)
                    if p.get("board") and a.get("role") == "power_in" and _volts(pin.split(".")[0]):
                        a = {"role": "power_out", "v": _volts(pin.split(".")[0]), "guessed": True}
                    elif p.get("board") and not a:
                        a = {"role": "gpio", "guessed": True}
                self.pa[f"{pid}:{pin}"] = a
        # nets: every pin belongs to exactly one net (unconnected pins get their own)
        self.nets: list[dict] = []
        self.net_of: dict[str, int] = {}
        for n in nets:
            keys = [k for k in dict.fromkeys(n.get("keys") or []) if k.split(":", 1)[0] in self.parts]
            if not keys:
                continue
            idx = len(self.nets)
            self.nets.append({"name": n.get("name") or "", "keys": keys})
            for k in keys:
                self.net_of[k] = idx
        for k in self.pa:
            if k not in self.net_of:
                self.net_of[k] = len(self.nets)
                self.nets.append({"name": "", "keys": [k]})

    # ---------- helpers ----------
    def role(self, k):
        return self.pa.get(k, {}).get("role")

    def part(self, k):
        return k.split(":", 1)[0]

    def pin(self, k):
        return k.split(":", 1)[1]

    def kind(self, pid):
        return self.spec[pid].get("kind", "")

    def is_board(self, pid):
        return self.kind(pid) == "board" or bool(self.parts[pid].get("board"))

    def others(self, k):
        """Pins on the same net as k, on other parts."""
        return [x for x in self.nets[self.net_of[k]]["keys"] if self.part(x) != self.part(k)]

    def connected(self, k):
        return bool(self.others(k))

    def attached(self, k):
        """Wired to another part, or to a named supply/ground rail (a +12V or GND symbol in a schematic)."""
        if self.connected(k):
            return True
        i = self.net_of[k]
        return bool(self.nets[i]["name"]) and (self.ngnd[i] or self.nv[i] is not None)

    def label(self, k):
        return f"{self.part(k)}.{self.pin(k)}"

    def src(self, pid):
        return self.spec[pid].get("source")

    def add(self, level, code, title, detail, parts=(), pins=(), source=None):
        parts = list(dict.fromkeys(parts))
        if source is None:
            source = next((self.src(p) for p in parts if self.src(p)), None)
        self.issues.append({"level": level, "code": code, "title": title, "detail": detail,
                            "parts": parts, "pins": list(dict.fromkeys(pins)), "source": source})

    def pin_v(self, pid, pin_name):
        """Voltage on the net of a named pin of a part (first pin whose base name matches)."""
        for k in self.pa:
            if self.part(k) == pid and (self.pin(k) == pin_name or self.pin(k).split(".")[0] == pin_name):
                v = self.nv[self.net_of[k]]
                if v is not None:
                    return v
        return None

    def supply_v(self, pid):
        vs = [self.nv[self.net_of[k]] for k in self.pa if self.part(k) == pid and self.role(k) == "power_in"]
        vs = [v for v in vs if v is not None]
        return max(vs) if vs else None

    # ---------- the model ----------
    def rails(self):
        self.nv: list = [None] * len(self.nets)       # rail voltage per net
        self.nsrc = [[] for _ in self.nets]
        self.ngnd = [False] * len(self.nets)
        for i, n in enumerate(self.nets):
            name = n["name"].upper()
            if name in GROUND_NAMES:
                self.ngnd[i] = True
            for k in n["keys"]:
                a = self.pa.get(k, {})
                if a.get("role") == "ground":
                    self.ngnd[i] = True
                if a.get("role") == "power_out" and not a.get("off"):
                    self.nsrc[i].append(k)
            vs = {self.pa[k].get("v") for k in self.nsrc[i]}
            known = sorted(v for v in vs if v is not None)
            if known:
                self.nv[i] = known[-1]
            elif not self.ngnd[i] and _volts(name):
                self.nv[i] = _volts(name)
            if self.ngnd[i] and not self.nsrc[i]:
                self.nv[i] = 0.0
            # shorts and rail fights
            if self.ngnd[i] and self.nsrc[i]:
                self.add("error", "short", "Short circuit: supply wired to ground",
                         f"{', '.join(self.label(k) for k in self.nsrc[i])} is connected straight to ground. "
                         "This shorts the supply: it can kill the regulator, the USB port or the board.",
                         [self.part(k) for k in n["keys"]], n["keys"])
            if len(known) > 1 and known[-1] - known[0] > 0.3:
                by_v = ", ".join(f"{self.label(k)} ({self.pa[k].get('v')} V)" for k in self.nsrc[i])
                self.add("error", "rail_conflict", "Two different supply voltages tied together",
                         f"{by_v} are on the same net. The regulators fight each other; "
                         "the lower rail gets back-fed. Keep each rail on its own net.",
                         [self.part(k) for k in self.nsrc[i]], self.nsrc[i])
            if any(self.pa[k].get("v") is None for k in self.nsrc[i]):
                ks = [k for k in self.nsrc[i] if self.pa[k].get("v") is None]
                self.add("info", "rail_unknown", "Adjustable supply: voltage unknown",
                         f"{', '.join(self.label(k) for k in ks)} has an adjustable output. Set it with a meter "
                         "before connecting, and check it suits every part on this rail.",
                         [self.part(k) for k in ks], ks)

    def levels(self):
        """Highest voltage each net can be driven or pulled to, and who does it."""
        self.lvl = [None] * len(self.nets)
        self.drivers = [[] for _ in self.nets]  # (key, volts, how)
        for i, n in enumerate(self.nets):
            if self.nv[i] is not None and (self.nsrc[i] or self.ngnd[i]):
                self.lvl[i] = self.nv[i]
                self.drivers[i] = [(k, self.nv[i], "rail") for k in self.nsrc[i]]
                continue
            seen = set()
            for k in n["keys"]:
                a, pid = self.pa.get(k, {}), self.part(k)
                if (pid, self.pin(k).split(".")[0]) in seen:
                    continue  # A4 and A4.2 are the same pin
                seen.add((pid, self.pin(k).split(".")[0]))
                r, v, how = a.get("role"), None, "output"
                if r == "gpio" and self.is_board(pid) and not a.get("input_only"):
                    v = self.spec[pid].get("logic_v")
                elif r in OUTPUT_ROLES and not (r == "spi_miso" and self.is_board(pid)):
                    v = a.get("level")
                    if v is None and a.get("level_from"):
                        v = self.pin_v(pid, a["level_from"])
                    if v is None:
                        v = self.spec[pid].get("logic_v")
                pu = a.get("pullup")
                if v is None and pu not in (None, True, False):
                    v = pu if isinstance(pu, (int, float)) else self.pin_v(pid, pu)
                    how = "pull-up"
                if v is not None:
                    self.drivers[i].append((k, float(v), how))
            if self.drivers[i]:
                self.lvl[i] = max(d[1] for d in self.drivers[i])

    def check_power(self):
        for pid, p in self.parts.items():
            keys = [k for k in self.pa if self.part(k) == pid]
            if not any(self.attached(k) for k in keys):
                if not self.is_board(pid):
                    self.add("info", "unconnected", f"{pid} isn't wired yet", "Nothing is connected to this part.", [pid])
                continue
            pins_in = [k for k in keys if self.role(k) == "power_in"]
            grounds = [k for k in keys if self.role(k) == "ground"]
            need = [k for k in pins_in if self.pa[k].get("required", True)]
            fed = []
            for k in pins_in:
                i = self.net_of[k]
                if not self.attached(k):
                    continue
                if any(self.pa[s].get("off") for s in self.nets[i]["keys"] if self.role(s) == "power_out") and not self.nsrc[i]:
                    off = [s for s in self.nets[i]["keys"] if self.pa.get(s, {}).get("off")]
                    self.add("error", "dead_supply", f"{self.label(k)} is fed from a pin that's off by default",
                             f"{', '.join(self.label(s) for s in off)}: {self.pa[off[0]].get('note', 'not connected by default.')}",
                             [pid] + [self.part(s) for s in off], [k] + off)
                    continue
                v = self.nv[i]
                if self.ngnd[i] and not self.nsrc[i]:
                    self.add("error", "power_to_gnd", f"{self.label(k)} is wired to ground",
                             f"{self.pin(k)} is the supply pin, but its net is ground. Connect it to a 3.3 V or 5 V rail.", [pid], [k])
                    continue
                if v is None:
                    if not self.ngnd[i]:
                        self.add("warn", "no_source", f"{self.label(k)} is on a net with no supply",
                                 "Nothing on this net provides power. Connect it to a board's 3V3/5V pin or a supply.",
                                 [pid], [k])
                    continue
                fed.append(k)
                a = self.pa[k]
                if a.get("vmax") is not None and v > a["vmax"] + 0.05:
                    self.add("error", "overvoltage", f"{self.label(k)} gets {v:g} V (max {a['vmax']:g} V)",
                             f"{self.spec[pid].get('name', pid)} accepts {a.get('vmin', '?')}–{a['vmax']:g} V on {self.pin(k)}. "
                             f"{v:g} V will damage it. Feed it from {'a 3.3 V' if a['vmax'] < 5 else 'a regulated 5 V'} rail instead.",
                             [pid] + [self.part(s) for s in self.nsrc[i]], [k] + self.nsrc[i])
                elif a.get("vmin") is not None and v < a["vmin"] - 0.05 and v > 0:
                    self.add("warn", "undervoltage", f"{self.label(k)} gets {v:g} V (needs {a['vmin']:g} V or more)",
                             f"{self.spec[pid].get('name', pid)} is specified for {a['vmin']:g}–{a.get('vmax', '?')} V on {self.pin(k)}. "
                             "It may not start or may read wrong.", [pid] + [self.part(s) for s in self.nsrc[i]], [k] + self.nsrc[i])
            if need and not fed and not any(self.role(k) == "power_out" for k in keys):
                if not any(self.attached(k) for k in pins_in):
                    self.add("error", "unpowered", f"{pid} has no power",
                             f"Connect {' or '.join(self.pin(k) for k in need)} to a supply.", [pid], need)
            if grounds and not any(self.attached(k) for k in grounds) and not self.is_board(pid):
                self.add("error", "no_ground", f"{pid} has no ground", f"Connect {self.pin(grounds[0])} to GND.", [pid], grounds)
        gnets = {i for i, g in enumerate(self.ngnd) if g and len(self.nets[i]["keys"]) > 1}
        named = {i for i in gnets if any(self.role(k) == "ground" for k in self.nets[i]["keys"])}
        if len(named) > 1:
            keys = [self.nets[i]["keys"][0] for i in named]
            self.add("warn", "split_ground", "Grounds aren't all connected",
                     f"There are {len(named)} separate ground nets. Signals need a shared ground: join them.",
                     [self.part(k) for k in keys], keys)

    def check_levels(self):
        for i, n in enumerate(self.nets):
            lvl = self.lvl[i]
            for k in n["keys"]:
                a, pid = self.pa.get(k, {}), self.part(k)
                r = a.get("role")
                if r not in INPUT_ROLES:
                    continue
                if r == "gpio" and not self.is_board(pid):
                    continue
                limit = a.get("vmax")
                if limit is None and a.get("vmax_from"):
                    ref = self.pin_v(pid, a["vmax_from"])
                    limit = ref + 0.3 if ref is not None else None
                if limit is None:
                    limit = self.spec[pid].get("io_max_v")
                ds = [d for d in self.drivers[i] if self.part(d[0]) != pid]
                if limit is not None and lvl is not None:
                    hot = [d for d in ds if d[1] > limit + 0.15]
                    if hot:
                        v = max(d[1] for d in hot)
                        pull = all(d[2] == "pull-up" for d in hot)
                        sev = "warn" if pull else self.spec[pid].get("io_severity", "error")
                        who = ", ".join(f"{self.label(d[0])} ({d[1]:g} V {d[2]})" for d in hot)
                        fix = ("Use a level shifter, or power the pull-up side from 3.3 V." if pull
                               else "Use a level shifter or a resistor divider (e.g. 1 kΩ + 2 kΩ) on this line.")
                        self.add(sev, "io_overvoltage", f"{self.label(k)} sees {v:g} V (max {limit:g} V)",
                                 f"{who} can put {v:g} V on {self.label(k)}, which only tolerates {limit:g} V. {fix}",
                                 [pid] + [self.part(d[0]) for d in hot], [k] + [d[0] for d in hot])
                vih = a.get("vih")
                if vih is None and a.get("vih_ratio") and a.get("vih_ref"):
                    ref = self.pin_v(pid, a["vih_ref"])
                    vih = a["vih_ratio"] * ref if ref else None
                real = [d for d in ds if d[2] != "rail"]
                if vih and real and max(d[1] for d in real) < vih - 0.05:
                    v = max(d[1] for d in real)
                    self.add("warn", "logic_low", f"{self.label(k)} needs {vih:.2g} V for a logic high",
                             f"It's driven by {', '.join(self.label(d[0]) for d in real)} at {v:g} V, below its VIH of {vih:.2g} V. "
                             "It often works, but isn't guaranteed: a level shifter (e.g. 74AHCT125) fixes it.",
                             [pid] + [self.part(d[0]) for d in real], [k] + [d[0] for d in real])

    def matrix(self, pid):
        return bool(self.spec[pid].get("pin_matrix"))

    def funcs(self, k):
        return set(self.pa.get(k, {}).get("funcs") or [])

    def check_buses(self):
        i2c_nets = defaultdict(set)  # net -> {sda, scl}
        for i, n in enumerate(self.nets):
            keys = n["keys"]
            if len(keys) < 2:
                continue
            # UART
            tx = [k for k in keys if self.role(k) == "uart_tx" or (self.is_board(self.part(k)) and not self.matrix(self.part(k)) and "uart_tx" in self.funcs(k) and any(self.role(x) == "uart_tx" for x in keys if x != k))]
            rx = [k for k in keys if self.role(k) == "uart_rx" or (self.is_board(self.part(k)) and not self.matrix(self.part(k)) and "uart_rx" in self.funcs(k) and any(self.role(x) == "uart_rx" for x in keys if x != k))]
            if len({self.part(k) for k in tx}) > 1:
                self.add("error", "uart_tx_tx", "TX wired to TX",
                         f"{' and '.join(self.label(k) for k in tx)} are both transmit pins. UART lines cross: TX goes to the other side's RX.",
                         [self.part(k) for k in tx], tx)
            elif len({self.part(k) for k in rx}) > 1 and not tx:
                self.add("error", "uart_rx_rx", "RX wired to RX",
                         f"{' and '.join(self.label(k) for k in rx)} are both receive pins. Cross them: RX goes to the other side's TX.",
                         [self.part(k) for k in rx], rx)
            # I2C
            sda = [k for k in keys if self.role(k) == "i2c_sda"]
            scl = [k for k in keys if self.role(k) == "i2c_scl"]
            if sda and scl:
                self.add("error", "i2c_swap", "SDA wired to SCL",
                         f"{', '.join(self.label(k) for k in sda)} (SDA) and {', '.join(self.label(k) for k in scl)} (SCL) are on one net. Swap the two I2C wires.",
                         [self.part(k) for k in sda + scl], sda + scl)
            for line, mods in (("sda", sda), ("scl", scl)):
                if mods:
                    i2c_nets[i].add(line)
                    for b in keys:
                        pid = self.part(b)
                        if not self.is_board(pid) or self.role(b) != "gpio":
                            continue
                        f = self.funcs(b)
                        other = "i2c_scl" if line == "sda" else "i2c_sda"
                        if self.matrix(pid):
                            continue
                        if other in f and f"i2c_{line}" not in f:
                            self.add("error", "i2c_swap", f"{line.upper()} wired to the board's {other[4:].upper()} pin",
                                     f"{self.label(b)} is the board's {other[4:].upper()} pin but {', '.join(self.label(k) for k in mods)} is {line.upper()}. Swap the two I2C wires.",
                                     [pid] + [self.part(k) for k in mods], [b] + mods)
                        elif f"i2c_{line}" not in f and pid not in self.guessed:
                            want = next((self.pin(x) for x in self.pa if self.part(x) == pid and f"i2c_{line}" in self.funcs(x)), None)
                            self.add("error", "i2c_pin", f"{self.label(b)} isn't an I2C {line.upper()} pin",
                                     f"On {self.spec[pid].get('name', pid)} hardware I2C {line.upper()} is {want or 'a fixed pin'}. Move the wire there.",
                                     [pid] + [self.part(k) for k in mods], [b] + mods)
            # SPI MISO to MISO between modules is fine (shared bus); MOSI from a module output is not.
            # input-only board pins can't drive anything
            for b in keys:
                pid = self.part(b)
                if self.is_board(pid) and self.pa.get(b, {}).get("input_only"):
                    driven = [k for k in keys if self.part(k) != pid and self.role(k) in DRIVEN_INPUTS]
                    if driven:
                        self.add("error", "input_only", f"{self.label(b)} is input-only",
                                 f"{', '.join(self.label(k) for k in driven)} must be driven by the board, but {self.pin(b)} can't output. Pick another pin.",
                                 [pid] + [self.part(k) for k in driven], [b] + driven)
            # analog outputs need an ADC pin
            aout = [k for k in keys if self.role(k) == "analog_out"]
            if aout:
                for b in keys:
                    pid = self.part(b)
                    if self.is_board(pid) and self.role(b) in ("gpio", "analog_in") and "adc" not in self.funcs(b) and pid not in self.guessed:
                        self.add("warn", "not_adc", f"{self.label(b)} can't read analog",
                                 f"{', '.join(self.label(k) for k in aout)} is an analog signal, but {self.pin(b)} has no ADC. Use an analog pin.",
                                 [pid] + [self.part(k) for k in aout], [b] + aout)
            # board pin notes: strapping pins, shared USB serial, ADC2...
            for b in keys:
                pid, a = self.part(b), self.pa.get(b, {})
                if self.is_board(pid) and a.get("role") in ("gpio", "analog_in") and (a.get("strap") or a.get("note")) and self.others(b):
                    txt = a.get("strap") or a.get("note")
                    self.add("info", "pin_note", f"{self.label(b)}: {'boot strapping pin' if a.get('strap') else 'note'}", txt, [pid], [b])
            # NC pins, pull-ups
            for k in keys:
                a = self.pa.get(k, {})
                if a.get("role") == "nc" and self.others(k):
                    self.add("warn", "nc_used", f"{self.label(k)} should stay unconnected", a.get("note", "This pin is not connected internally or is reserved."), [self.part(k)], [k])
                if a.get("needs_pullup") and self.others(k):
                    has = any(self.pa.get(x, {}).get("pullup") for x in keys) or any(self.parts[self.part(x)]["type"].startswith(RESISTIVE) or "resistor" in self.parts[self.part(x)]["type"] for x in keys)
                    if not has:
                        self.add("warn", "pullup", f"{self.label(k)} needs a pull-up", a.get("note", "Add a pull-up resistor to the supply."), [self.part(k)], [k])
        # I2C bus level: pull-ups present, address clashes, incomplete buses
        for i in i2c_nets:
            keys = self.nets[i]["keys"]
            devs = sorted({self.part(k) for k in keys if self.role(k) in ("i2c_sda", "i2c_scl") and not self.is_board(self.part(k))})
            if "sda" not in i2c_nets[i]:
                continue
            has_pu = any(self.pa.get(k, {}).get("pullup") for k in keys) or any("resistor" in self.parts[self.part(k)]["type"] for k in keys)
            if devs and not has_pu:
                self.add("warn", "i2c_pullup", "I2C bus has no pull-ups",
                         "None of the parts on this bus has pull-up resistors listed. Add 4.7 kΩ from SDA and SCL to 3.3 V (or your logic voltage).",
                         devs, keys)
            addr = defaultdict(list)
            for d in devs:
                al = self.spec[d].get("i2c_addr") or []
                if al:
                    addr[al[0].lower()].append(d)
            for a, ds in addr.items():
                if len(ds) > 1:
                    alt = {d: self.spec[d].get("i2c_addr", [])[1:] for d in ds}
                    hint = "; ".join(f"{d} can use {', '.join(v)}" for d, v in alt.items() if v) or "Neither can change address: use a second I2C bus or a TCA9548A multiplexer."
                    self.add("error", "i2c_addr", f"I2C address clash at {a}",
                             f"{' and '.join(ds)} both answer at {a}. {hint}", ds, [])
        for pid in self.parts:
            ks = {self.role(k): k for k in self.pa if self.part(k) == pid}
            if "i2c_sda" in ks and "i2c_scl" in ks and not self.is_board(pid):
                a, b = self.connected(ks["i2c_sda"]), self.connected(ks["i2c_scl"])
                if a != b:
                    miss = ks["i2c_scl"] if a else ks["i2c_sda"]
                    self.add("warn", "i2c_half", f"{self.label(miss)} isn't connected", "I2C needs both SDA and SCL.", [pid], [miss])
            for k in self.pa:
                if self.part(k) == pid and self.pa[k].get("required") is True and self.role(k) not in ("power_in", "ground") and not self.connected(k) and any(self.connected(x) for x in self.pa if self.part(x) == pid):
                    self.add("warn", "required", f"{self.label(k)} isn't connected", self.pa[k].get("note", "This pin is needed for the part to work."), [pid], [k])

    def check_loads(self):
        for pid, p in self.parts.items():
            keys = [k for k in self.pa if self.part(k) == pid]
            # LEDs need a series resistor
            a = next((k for k in keys if self.role(k) == "led_a"), None)
            c = next((k for k in keys if self.role(k) == "led_k"), None)
            if a and c and self.connected(a) and self.connected(c):
                around = self.nets[self.net_of[a]]["keys"] + self.nets[self.net_of[c]]["keys"]
                if not any(any(r in self.parts[self.part(x)]["type"] for r in RESISTIVE) for x in around if self.part(x) != pid):
                    self.add("warn", "led_resistor", f"{pid} has no series resistor",
                             f"Without a resistor the LED pulls as much current as the pin gives and can burn out the LED or the pin. {self.spec[pid].get('notes', 'Add 220 Ω (5 V) or ~100 Ω (3.3 V).')}",
                             [pid], [a, c])
            # relay coils straight from a GPIO
            coil = [k for k in keys if self.role(k) == "coil"]
            if coil and any(self.connected(k) for k in coil):
                ma = self.pa[coil[0]].get("coil_ma")
                for k in coil:
                    for x in self.others(k):
                        if self.is_board(self.part(x)) and self.role(x) == "gpio":
                            io = self.spec[self.part(x)].get("io_max_ma")
                            self.add("error", "coil_gpio", f"{self.label(x)} drives a relay coil directly",
                                     f"The coil needs about {ma} mA; the pin is rated {io or '~20'} mA. Use a transistor (e.g. 2N2222 + 1 kΩ) and a flyback diode.",
                                     [pid, self.part(x)], [k, x])
                around = [x for k in coil for x in self.nets[self.net_of[k]]["keys"]]
                if not any(any(d in self.parts[self.part(x)]["type"] for d in DIODES) for x in around):
                    self.add("warn", "flyback", f"{pid} has no flyback diode",
                             "Switching a coil off makes a voltage spike. Put a diode (e.g. 1N4148/1N4007) across the coil, cathode to +.",
                             [pid], coil)

    def budget(self):
        rails = []
        for i, n in enumerate(self.nets):
            if not self.nsrc[i] or self.nv[i] is None or self.ngnd[i]:
                continue
            loads, total = [], 0.0
            for pid in sorted({self.part(k) for k in n["keys"] if self.role(k) == "power_in"}):
                cur = self.spec[pid].get("current_ma") or {}
                ma = cur.get("max", cur.get("typ"))
                loads.append({"part": pid, "ma": ma})
                total += ma or 0
            caps = [self.pa[k].get("max_ma") for k in self.nsrc[i]]
            budget = sum(caps) if caps and all(c is not None for c in caps) else None
            name = n["name"] or self.label(self.nsrc[i][0])
            rails.append({"net": name, "v": self.nv[i], "sources": self.nsrc[i], "loads": loads,
                          "total_ma": round(total, 2), "budget_ma": budget})
            if budget is not None and total > budget:
                self.add("warn", "overload", f"{name} rail is overloaded: {total:g} mA of {budget:g} mA",
                         f"The parts on this rail can draw up to {total:g} mA, but {', '.join(self.label(k) for k in self.nsrc[i])} supplies {budget:g} mA. "
                         "Use a separate supply (with a shared ground) for the big loads.",
                         [l["part"] for l in loads] + [self.part(k) for k in self.nsrc[i]], self.nsrc[i])
        return rails

    def check_switches(self):
        """What happens when a button or switch is pressed: its two sides join. Pins named 1.l / 1.r are one side."""
        for pid in self.parts:
            if self.kind(pid) != "switch":
                continue
            sides: dict[str, int] = {}
            ext: set[str] = set()       # pins on other parts that this button touches
            for k in self.pa:
                if self.part(k) == pid and self.connected(k):
                    sides.setdefault(self.pin(k).split(".")[0], self.net_of[k])
                    ext.update(self.others(k))
            nets = list(dict.fromkeys(sides.values()))
            # both wired pins on one side (joined inside the button), or both sides on one net
            if (len(sides) >= 2 and len(nets) == 1) or (len(sides) == 1 and len(ext) >= 2):
                self.add("warn", "switch_bypassed", f"{pid} is wired across itself",
                         f"Both sides of {pid} are on the same net, so pressing it changes nothing. Pins with the same "
                         "number (e.g. 1.l and 1.r) are joined inside the button: use one pin from each side (1.x and 2.x).",
                         [pid], [k for k in self.pa if self.part(k) == pid])
                continue
            if len(nets) != 2:
                continue
            a, b = nets
            live = lambda i: bool(self.nsrc[i]) and not self.ngnd[i]
            if (live(a) and self.ngnd[b]) or (live(b) and self.ngnd[a]):
                rail = a if live(a) else b
                self.add("error", "switch_short", f"Pressing {pid} shorts the supply to ground",
                         f"One side of {pid} is on {', '.join(self.label(k) for k in self.nsrc[rail])} and the other on GND. "
                         "Pressing it shorts the supply. Put the button between a GPIO pin and GND (use INPUT_PULLUP), "
                         "or between the supply and a GPIO pin with a 10 kΩ pull-down.",
                         [pid] + [self.part(k) for k in self.nsrc[rail]], [k for k in self.pa if self.part(k) == pid])

    def run(self):
        self.rails()
        self.levels()
        self.check_power()
        self.check_switches()
        self.check_levels()
        self.check_buses()
        self.check_loads()
        rails = self.budget()
        order = {"error": 0, "warn": 1, "info": 2}
        seen, issues = set(), []
        for x in sorted(self.issues, key=lambda x: order[x["level"]]):
            key = (x["code"], x["title"])
            if key not in seen:
                seen.add(key)
                issues.append(x)
        nets = []
        for i, n in enumerate(self.nets):
            if len(n["keys"]) < 2:
                continue
            kind = "ground" if self.ngnd[i] else "rail" if self.nsrc[i] else "signal"
            nets.append({"name": n["name"], "keys": n["keys"], "kind": kind,
                         "v": self.nv[i] if kind != "signal" else self.lvl[i]})
        return {
            "summary": {lv: sum(1 for x in issues if x["level"] == lv) for lv in order},
            "issues": issues,
            "rails": rails,
            "nets": nets,
            "coverage": {
                "specs": sorted({self.parts[p]["type"] for p in self.parts if p not in self.guessed}),
                "missing": sorted({self.parts[p]["type"] for p in self.guessed}),
                "unverified": sorted({self.parts[p]["type"] for p in self.parts if p not in self.guessed and not self.spec[p].get("verified")}),
            },
        }


def check(parts: list[dict], nets: list[dict] | None = None, wires: list[dict] | None = None) -> dict:
    """parts: [{id, type, attrs, pins, board}], nets: [{name, keys}] or wires: [{a, b}]."""
    if nets is None:
        nets = nets_from_wires(parts, wires or [])
    spec_map = specdb.get_many(p["type"] for p in parts)
    return Check(parts, nets, spec_map).run()
