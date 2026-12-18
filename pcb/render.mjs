// PCB generator for Circuit Bench. Reads a design on stdin, writes one JSON result to stdout.
//   in : { name, parts:[{id,type,attrs,pins:[names],x?,y?,rot?,w?,h?,pin_pos?:[{name,x,y}]}],
//          nets:[{name,keys:["id:pin",...]}], options?:{trace_width,power_width,outlines,labels} }
//   out: { ok, pcb_svg, schematic_svg, kicad, gerber, extra, stats, options, warnings, errors }
// Mirrors the user's canvas layout (96 DPI = 3.78 px/mm): boards and modules get custom footprints with
// their real pin positions, real pin names and outline; discrete parts get standard footprints at their
// canvas positions and rotations. tscircuit autoroutes the traces and exports KiCad, Gerber and BOM.
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import React from "react";
import { RootCircuit } from "tscircuit";
import { convertCircuitJsonToPcbSvg, convertCircuitJsonToSchematicSvg } from "circuit-to-svg";

const __dir = path.dirname(fileURLToPath(import.meta.url));
const FREEROUTING_JAR = process.env.FREEROUTING_JAR || path.join(__dir, "tools", "freerouting.jar");
const readStdin = async () => { let s = ""; for await (const c of process.stdin) s += c; return JSON.parse(s); };
const h = React.createElement;
const log = console.log; console.log = (...a) => console.error(...a); // keep stdout clean for JSON

const MM = 3.78; // canvas px per mm (96 DPI, 2.54 mm = 9.6 px)
const num = (v, d) => { const m = String(v ?? "").match(/[\d.]+\s*[pnuµmkMG]?/); return m ? m[0].replace(/\s/g, "").replace("µ", "u") : d; };
const safe = (s) => String(s).replace(/[^A-Za-z0-9_]/g, "_");
const netId = (s) => { const t = safe(s).replace(/^_+|_+$/g, "") || "NET"; return /^\d/.test(t) ? "V" + t : t; };
const pinLabelId = (name, idx) => {
  const s = String(name || "").trim();
  if (s === "+") return "POS";
  if (s === "-") return "NEG";
  const t = safe(s).replace(/^_+|_+$/g, "");
  if (!t) return `P${idx + 1}`;
  return /^\d/.test(t) ? `P${t}` : t;
};

// ---- 1. Classify parts and build footprint dimensions ----
function classify(p) {
  const t = (p.type || "").toLowerCase(), n = (p.pins || []).length;
  if (/^(gnd|agnd)/.test(t)) return { kind: "net", net: "GND" };
  if (/^(vcc|vdd|pwr)/.test(t)) return { kind: "net", net: netId(p.attrs?.value || "VCC") };
  if (/^netlabel/.test(t)) return { kind: "net", net: netId(p.attrs?.value || p.id) };
  if (/^breadboard/.test(t)) return { kind: "skip" };
  if (/^resistor/.test(t)) return { kind: "resistor", w: 4.2, h: 2.4, value: num(p.attrs?.value, "1k") + "ohm" };
  if (/^cap_pol|electrolytic/.test(t)) return { kind: "capacitor", polarized: true, w: 4.8, h: 3.0, value: num(p.attrs?.value, "10u") + "F" };
  if (/^cap/.test(t)) return { kind: "capacitor", w: 4.2, h: 2.4, value: num(p.attrs?.value, "100n") + "F" };
  if (/^led/.test(t)) return { kind: "led", w: 4.2, h: 2.4, color: p.attrs?.color };
  if (/^diode|^zener|^schottky|^1n\d/.test(t)) return { kind: "diode", w: 4.2, h: 2.4 };
  if (/^(npn|pnp|nmos|pmos)/.test(t) && n === 3) return { kind: "chip", footprint: "to92", w: 5.5, h: 5.5 };
  if (/^reg/.test(t) && n === 3) return { kind: "chip", footprint: "to220_3", w: 10.5, h: 6.0, pinOrder: ["IN", "GND", "OUT"] };
  if (/^(ic|opamp)/.test(t) && n >= 3 && n <= 16) {
    const f = n <= 8 ? "dip8" : n <= 14 ? "dip14" : "dip16", rows = Number(f.slice(3)) / 2;
    return { kind: "chip", footprint: f, w: 9.5, h: rows * 2.54 + 3 };
  }
  // Boards, breakout modules, sensors, displays, power supplies -> custom footprint
  return { kind: "module" };
}

// Compute real pin coordinates (in mm, relative to footprint center, Y-up) and outline size (Wmm, Hmm)
function buildModuleGeom(it) {
  const rot = ((Number(it.rot) || 0) % 360 + 360) % 360;
  const r = (rot * Math.PI) / 180, cs = Math.round(Math.cos(r)), sn = Math.round(Math.sin(r));
  const sw = rot % 180 !== 0;

  if (Array.isArray(it.pin_pos) && it.pin_pos.length > 0 && it.cw > 0 && it.ch > 0) {
    const Wmm = (sw ? it.ch : it.cw) / MM;
    const Hmm = (sw ? it.cw : it.ch) / MM;
    const pins = it.pin_pos.map((q) => {
      const dx = (q.x - it.cw / 2) / MM;
      const dy = (q.y - it.ch / 2) / MM;
      const rx = dx * cs - dy * sn;
      const ry = dx * sn + dy * cs;
      return { name: q.name, x: +rx.toFixed(2), y: +(-ry).toFixed(2) };
    });
    // Ensure outline encloses all pins with a small margin
    const maxX = Math.max(Wmm / 2, ...pins.map((q) => Math.abs(q.x) + 1.5));
    const maxY = Math.max(Hmm / 2, ...pins.map((q) => Math.abs(q.y) + 1.5));
    return { w: +(maxX * 2).toFixed(2), h: +(maxY * 2).toFixed(2), pinCoords: pins };
  }

  // Fallback when canvas pin_pos is unavailable (e.g. CLI samples or fresh AI circuit)
  const names = it.pins || [];
  const n = Math.max(1, names.length);
  const P = 2.54;
  if (n > 8) {
    // Dual-row layout (top row + bottom row like a microcontroller board / shield)
    const topN = Math.ceil(n / 2), botN = n - topN;
    const rowW = (Math.max(topN, botN) - 1) * P;
    const rowSep = it.board ? 30 : 15.24;
    const pins = [];
    for (let i = 0; i < topN; i++) {
      pins.push({ name: names[i], x: +(-rowW / 2 + i * P).toFixed(2), y: +(rowSep / 2).toFixed(2) });
    }
    for (let i = 0; i < botN; i++) {
      pins.push({ name: names[topN + i], x: +(-rowW / 2 + i * P).toFixed(2), y: +(-rowSep / 2).toFixed(2) });
    }
    return { w: +(rowW + 6).toFixed(2), h: +(rowSep + 6).toFixed(2), pinCoords: pins };
  }
  // Compact single-row header module
  const rowW = (n - 1) * P;
  const pins = names.map((nm, i) => ({ name: nm, x: +(-rowW / 2 + i * P).toFixed(2), y: 0 }));
  return { w: +Math.max(6, rowW + 4).toFixed(2), h: 6, pinCoords: pins };
}

// Compute minimum pin-to-pin distance to size plated holes safely without shorting
function padSizes(pinCoords) {
  let minD = 2.54;
  for (let i = 0; i < pinCoords.length; i++) {
    for (let j = i + 1; j < pinCoords.length; j++) {
      const d = Math.hypot(pinCoords[i].x - pinCoords[j].x, pinCoords[i].y - pinCoords[j].y);
      if (d > 0.05 && d < minD) minD = d;
    }
  }
  const outer = Math.min(1.65, Math.max(0.75, +(minD * 0.65).toFixed(2)));
  const hole = Math.min(0.95, Math.max(0.4, +(outer * 0.56).toFixed(2)));
  return { outer, hole };
}

// ---- 2. Layout: mirror canvas positions when available, else connectivity-aware ----
function separateOverlaps(items, pad = 3.0) {
  for (let iter = 0; iter < 60; iter++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const ox = (a.w + b.w) / 2 + pad - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + pad - Math.abs(a.y - b.y);
        if (ox > 0 && oy > 0) {
          moved = true;
          if (ox < oy) {
            const s = a.x <= b.x ? -1 : 1;
            a.x += (s * ox) / 2; b.x -= (s * ox) / 2;
          } else {
            const s = a.y <= b.y ? -1 : 1;
            a.y += (s * oy) / 2; b.y -= (s * oy) / 2;
          }
        }
      }
    }
    if (!moved) break;
  }
}

function layout(items, nets, layers = 2, packing = "normal") {
  const tight = packing === "tight";
  const haveCanvas = items.every((it) => Number.isFinite(it.cx) && Number.isFinite(it.cy));
  if (haveCanvas) {
    // Convert canvas top-left px + size -> center mm (Y flipped so up is +Y)
    for (const it of items) {
      const cw = it.cw || it.w * MM, ch = it.ch || it.h * MM;
      it.x = (it.cx + cw / 2) / MM;
      it.y = -(it.cy + ch / 2) / MM;
    }
    if (tight) {
      // Pull parts inward toward centroid while preserving relative canvas arrangement,
      // separating overlaps after each step so footprints pack snugly without colliding.
      const mx = items.reduce((s, it) => s + it.x, 0) / items.length;
      const my = items.reduce((s, it) => s + it.y, 0) / items.length;
      for (let step = 0; step < 12; step++) {
        for (const it of items) {
          it.x = mx + (it.x - mx) * 0.84;
          it.y = my + (it.y - my) * 0.84;
        }
        separateOverlaps(items, 2.5);
      }
    } else {
      // Normal: keep 1:1 canvas spacing (only compress if spread across > 180 mm)
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const it of items) {
        minX = Math.min(minX, it.x - it.w / 2); maxX = Math.max(maxX, it.x + it.w / 2);
        minY = Math.min(minY, it.y - it.h / 2); maxY = Math.max(maxY, it.y + it.h / 2);
      }
      const spanX = maxX - minX, spanY = maxY - minY;
      const sx = spanX > 180 ? 165 / spanX : 1;
      const sy = spanY > 130 ? 115 / spanY : 1;
      if (sx < 1 || sy < 1) {
        const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
        for (const it of items) { it.x = mx + (it.x - mx) * sx; it.y = my + (it.y - my) * sy; }
      }
      separateOverlaps(items, 3.0);
    }
  } else {
    // Connectivity-aware fallback: place largest part/board first, then neighbors near connected parts
    const adj = new Map(items.map((it) => [it.orig, new Set()]));
    for (const net of nets || []) {
      const pids = [...new Set((net.keys || []).map((k) => k.split(":")[0]).filter((id) => adj.has(id)))];
      for (const a of pids) for (const b of pids) if (a !== b) adj.get(a).add(b);
    }
    const sorted = [...items].sort((a, b) => (b.board ? 1 : 0) - (a.board ? 1 : 0) || b.w * b.h - a.w * a.h);
    const placed = [];
    for (const it of sorted) {
      const nbrs = placed.filter((p) => adj.get(it.orig)?.has(p.orig));
      if (!placed.length) {
        it.x = 0; it.y = 0;
      } else if (nbrs.length) {
        const cx = nbrs.reduce((s, p) => s + p.x, 0) / nbrs.length;
        const cy = nbrs.reduce((s, p) => s + p.y, 0) / nbrs.length;
        const ang = (placed.length * 1.15) % (Math.PI * 2);
        const dist = Math.max(it.w, it.h) / 2 + (tight ? 4 : 10);
        it.x = cx + Math.cos(ang) * dist;
        it.y = cy + Math.sin(ang) * dist;
      } else {
        const last = placed[placed.length - 1];
        it.x = last.x + (last.w + it.w) / 2 + (tight ? 3 : 8);
        it.y = last.y;
      }
      placed.push(it);
      separateOverlaps(placed, tight ? 2.5 : 4.0);
    }
  }

  // Center the bounding box around (0, 0) and add board margin
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const it of items) {
    minX = Math.min(minX, it.x - it.w / 2); maxX = Math.max(maxX, it.x + it.w / 2);
    minY = Math.min(minY, it.y - it.h / 2); maxY = Math.max(maxY, it.y + it.h / 2);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  for (const it of items) { it.x -= cx; it.y -= cy; }
  const MARGIN = tight ? (layers === 1 ? 7 : 3.5) : (layers === 1 ? 14 : 6);
  const W = Math.max(20, maxX - minX + MARGIN * 2);
  const H = Math.max(16, maxY - minY + MARGIN * 2);
  return { W, H };
}

// ---- 3. Build tscircuit element for each item ----
function buildModuleElement(it) {
  const { outer, hole } = padSizes(it.pinCoords);
  const pinLabels = {};
  const usedLabels = new Set();
  const fpChildren = [];

  // Module outline on silkscreen (toggleable in UI & stripped from CAD when outlines=false)
  fpChildren.push(h("silkscreenrect", { pcbX: 0, pcbY: 0, width: it.w, height: it.h }));

  // Module reference + model label (placed inside if large and clear of pins, else above top edge)
  const rawModel = String(it.model || it.type || "").replace(/\s*\([^)]*\)/g, "").trim();
  const shortModel = rawModel.slice(0, 18);
  const centerClear = it.w >= 22 && it.h >= 16 && !it.pinCoords.some((q) => Math.abs(q.x) < 9 && Math.abs(q.y) < 5);
  if (centerClear) {
    fpChildren.push(h("silkscreentext", { text: it.orig, pcbX: 0, pcbY: 1.6, fontSize: 1.8, anchorAlignment: "center" }));
    if (shortModel && shortModel.toLowerCase() !== it.orig.toLowerCase()) {
      fpChildren.push(h("silkscreentext", { text: shortModel, pcbX: 0, pcbY: -1.4, fontSize: 1.15, anchorAlignment: "center" }));
    }
  } else {
    const title = shortModel && shortModel.toLowerCase() !== it.orig.toLowerCase() && it.w >= 14
      ? `${it.orig} ${shortModel.slice(0, 12)}`
      : it.orig;
    fpChildren.push(h("silkscreentext", { text: title, pcbX: 0, pcbY: +(it.h / 2 + 1.5).toFixed(2), fontSize: 1.15, anchorAlignment: "center" }));
  }

  it.pinCoords.forEach((q, idx) => {
    const pKey = `pin${idx + 1}`;
    let lbl = pinLabelId(q.name, idx);
    if (usedLabels.has(lbl)) lbl = `${lbl}_${idx + 1}`;
    usedLabels.add(lbl);
    pinLabels[pKey] = lbl;

    fpChildren.push(h("platedhole", {
      portHints: [pKey],
      pcbX: q.x,
      pcbY: q.y,
      outerDiameter: `${outer}mm`,
      holeDiameter: `${hole}mm`,
      shape: "circle",
    }));

    // Detect pin row orientation from nearest neighbor to avoid overlapping adjacent labels
    let minD = Infinity, nDx = 0, nDy = 0;
    for (let j = 0; j < it.pinCoords.length; j++) {
      if (j === idx) continue;
      const dx = Math.abs(it.pinCoords[j].x - q.x), dy = Math.abs(it.pinCoords[j].y - q.y);
      const dd = Math.hypot(dx, dy);
      if (dd > 0.05 && dd < minD) { minD = dd; nDx = dx; nDy = dy; }
    }
    const shortName = String(q.name || "").replace(/\.\d+$/, "").slice(0, 8);
    const padOff = outer / 2 + 0.75;

    if (minD < 4.5 && nDx > nDy) {
      // Horizontal pin row (e.g. 2.54 mm header): rotate label 90 deg and grow inward so neighbors never collide
      const dirY = q.y >= 0 ? -1 : 1;
      fpChildren.push(h("silkscreentext", {
        text: shortName,
        pcbX: q.x,
        pcbY: +(q.y + dirY * padOff).toFixed(2),
        fontSize: minD < 2.0 ? 0.7 : 0.95,
        pcbRotation: 90,
        anchorAlignment: dirY > 0 ? "center_left" : "center_right",
      }));
    } else if (minD < 4.5 && nDy >= nDx) {
      // Vertical pin row: keep horizontal and grow inward away from the pad
      const dirX = q.x >= 0 ? -1 : 1;
      fpChildren.push(h("silkscreentext", {
        text: shortName,
        pcbX: +(q.x + dirX * padOff).toFixed(2),
        pcbY: q.y,
        fontSize: minD < 2.0 ? 0.7 : 0.95,
        anchorAlignment: dirX > 0 ? "center_left" : "center_right",
      }));
    } else {
      // Widely spaced pin (e.g. power terminal + / -): horizontal centered label
      const dirY = q.y >= 0 ? -1 : 1;
      fpChildren.push(h("silkscreentext", {
        text: shortName,
        pcbX: q.x,
        pcbY: +(q.y + dirY * (outer / 2 + 1.1)).toFixed(2),
        fontSize: 1.05,
        anchorAlignment: "center",
      }));
    }
  });

  return h("chip", {
    name: it.id,
    pcbX: +it.x.toFixed(2),
    pcbY: +it.y.toFixed(2),
    pinLabels,
    footprint: h("footprint", null, ...fpChildren),
  });
}

const pinSelector = (it, name) => {
  const list = it.pinOrder || it.pins;
  const i = list.indexOf(name);
  return i < 0 ? null : `.${it.id} > .pin${i + 1}`;
};

async function routeWithFreerouting(baseJson, { layers, traceW, powerW, warnings }) {
  if (!fs.existsSync(FREEROUTING_JAR)) return null;
  const dsn = await import("dsn-converter");
  const dsnPcb = dsn.convertCircuitJsonToDsnJson(baseJson);

  // Set copper layer stackup and trace width rules (Specctra uses micrometers)
  const wUm = Math.round(traceW * 1000);
  const pUm = Math.round(powerW * 1000);
  if (dsnPcb.structure) {
    dsnPcb.structure.rule = {
      width: wUm,
      clearances: [{ value: 200 }, { value: 100, type: "smd_smd" }],
    };
    if (layers === 1) {
      dsnPcb.structure.layers = [{ name: "F.Cu", type: "signal", property: { index: 0 } }];
      delete dsnPcb.structure.via;
    }
  }
  if (dsnPcb.network?.classes) {
    for (const cls of dsnPcb.network.classes) {
      const isPower = (cls.net_names || []).some((n) => /^(GND|AGND|V?5V|V?3V3|V?3_3V|VIN|VCC|VBUS)$/i.test(n));
      cls.rule = { width: isPower ? pUm : wUm, clearances: [{ value: 200 }] };
    }
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cb-fr-"));
  const inF = path.join(tmp, "board.dsn"), outF = path.join(tmp, "board.ses");
  try {
    const dsnStr = dsn.stringifyDsnJson(dsnPcb);
    fs.writeFileSync(inF, dsnStr, "utf8");
    const passes = layers === 1 ? "25" : "20";
    const r = spawnSync(
      "java",
      ["-Djava.awt.headless=true", "-jar", FREEROUTING_JAR, "-de", inF, "-do", outF, "-mp", passes, "--gui.enabled=false"],
      { encoding: "utf8", timeout: 75000 }
    );
    if (r.error || !fs.existsSync(outF)) {
      warnings.push("Freerouting unavailable (" + (r.error?.message || `exit ${r.status}`) + "); fell back to built-in router.");
      return null;
    }
    const sesStr = fs.readFileSync(outF, "utf8");
    const ses = dsn.parseDsnToDsnJson(sesStr);
    const routed = dsn.convertDsnSessionToCircuitJson(dsnPcb, ses, baseJson);

    // Keep all silkscreen outlines, labels, schematic, footprints and pads from baseJson,
    // and graft in Freerouting's routed traces and vias.
    const merged = [
      ...baseJson.filter((e) => e.type !== "pcb_trace" && e.type !== "pcb_via"),
      ...routed.filter((e) => e.type === "pcb_trace" || e.type === "pcb_via"),
    ];

    // Check if Freerouting left any multi-pin net unrouted (it never draws illegal crossings)
    const expectedNets = (dsnPcb.network?.nets || []).filter((n) => (n.pins || []).length >= 2).map((n) => n.name);
    const routedNets = new Set(
      (ses.routes?.network_out?.nets || [])
        .filter((n) => (n.wires || []).length > 0)
        .map((n) => n.name)
    );
    const unrouted = expectedNets.filter((nm) => !routedNets.has(nm));
    if (unrouted.length > 0) {
      warnings.push(
        layers === 1
          ? `${unrouted.length} net(s) (${unrouted.slice(0, 4).join(", ")}) could not be routed on 1 layer without crossing — rearrange parts or switch to Double (2L).`
          : `${unrouted.length} net(s) (${unrouted.slice(0, 4).join(", ")}) could not be completely routed.`
      );
    }
    return { json: merged, dsnStr, sesStr };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const d = await readStdin();
  const o = d.options || {};
  const clampW = (v, def) => { const x = Number(v); return Number.isFinite(x) ? Math.min(2, Math.max(0.1, x)) : def; };
  const traceW = clampW(o.trace_width, 0.25), powerW = clampW(o.power_width, traceW);
  const layers = Number(o.layers) === 1 ? 1 : 2;
  const packing = o.packing === "tight" ? "tight" : "normal";
  const wantRouter = o.router === "builtin" ? "builtin" : "freerouting";
  const outlines = o.outlines !== false, labels = o.labels !== false;
  const wiredPins = new Set(d.wired_pins || []);
  const warnings = [];
  const items = [], symbol = new Map();

  for (const p of d.parts || []) {
    const c = classify(p);
    if (c.kind === "skip") continue;
    if (c.kind === "net") { symbol.set(p.id, c.net); continue; }
    const it = {
      ...c,
      id: safe(p.id),
      orig: p.id,
      type: p.type,
      model: p.model || p.attrs?.chip || p.attrs?.value || "",
      board: !!p.board,
      pins: p.pins || [],
      pin_pos: p.pin_pos || null,
      cx: Number.isFinite(p.x) ? Number(p.x) : NaN,
      cy: Number.isFinite(p.y) ? Number(p.y) : NaN,
      cw: Number.isFinite(p.w) ? Number(p.w) : 0,
      ch: Number.isFinite(p.h) ? Number(p.h) : 0,
      rot: Number(p.rot) || 0,
    };
    if (it.kind === "module") {
      const g = buildModuleGeom(it);
      it.w = g.w; it.h = g.h; it.pinCoords = g.pinCoords;
    } else if (it.rot % 180 !== 0) {
      const tmp = it.w; it.w = it.h; it.h = tmp;
    }
    items.push(it);
  }
  if (!items.length) return { ok: false, errors: ["No parts to put on a PCB (only symbols or a breadboard)."] };

  const byOrig = new Map(items.map((i) => [i.orig, i]));
  const { W, H } = layout(items, d.nets, layers, packing);

  // ---- nets -> traces ----
  const traces = [];
  const named = (net) => {
    const keys = net.keys || [];
    for (const k of keys) { const s = symbol.get(k.split(":")[0]); if (s) return s; }
    return /^(GND|AGND|5V|3V3|3\.3V|VIN|VCC|VBUS)$/i.test(net.name || "") ? netId(net.name).toUpperCase() : null;
  };
  let activeNets = 0, expectedTraces = 0;
  for (const net of d.nets || []) {
    // Group pins by part so we never route unnecessary traces between duplicate internal pins
    // on the same microcontroller board (e.g. Uno GND.1/GND.2/GND.3 or dual A4/A5 headers).
    const byPart = new Map();
    for (const k of net.keys || []) {
      const [pid, ...rest] = k.split(":"), pn = rest.join(":");
      const it = byOrig.get(pid);
      const sel = it && pinSelector(it, pn);
      if (!sel) continue;
      if (!byPart.has(pid)) byPart.set(pid, []);
      byPart.get(pid).push({ key: k, sel, it });
    }
    const pins = [];
    for (const [, list] of byPart) {
      if (list.length > 1 && list[0].it.board) {
        // On a board, keep only pins the user actually wired (or just the first if none directly wired)
        const wired = list.filter((x) => wiredPins.has(x.key));
        const pick = wired.length ? wired : [list[0]];
        for (const x of pick) if (!pins.includes(x.sel)) pins.push(x.sel);
      } else {
        for (const x of list) if (!pins.includes(x.sel)) pins.push(x.sel);
      }
    }
    // Skip nets that only touch a single board (no external component connected)
    if (byPart.size === 1 && [...byPart.values()][0][0].it.board) continue;

    const nm = named(net);
    if (nm && pins.length >= 1) {
      activeNets++;
      if (pins.length >= 2) expectedTraces += pins.length - 1;
      pins.forEach((s) => traces.push(h("trace", { from: s, to: "net." + nm, thickness: `${powerW}mm` })));
    } else if (pins.length >= 2) {
      activeNets++;
      expectedTraces += pins.length - 1;
      for (let j = 1; j < pins.length; j++) {
        traces.push(h("trace", { from: pins[0], to: pins[j], thickness: `${traceW}mm` }));
      }
    }
  }

  // ---- parts -> tscircuit elements ----
  const els = items.map((it) => {
    if (it.kind === "module") return buildModuleElement(it);
    const pcbRot = (360 - ((it.rot || 0) % 360)) % 360;
    const base = { name: it.id, pcbX: +it.x.toFixed(2), pcbY: +it.y.toFixed(2), pcbRotation: pcbRot };
    switch (it.kind) {
      case "resistor": return h("resistor", { ...base, resistance: it.value, footprint: "0805" });
      case "capacitor": return h("capacitor", { ...base, capacitance: it.value, footprint: it.polarized ? "1206" : "0805", polarized: !!it.polarized });
      case "led": return h("led", { ...base, footprint: "0805", color: it.color || undefined });
      case "diode": return h("diode", { ...base, footprint: "0805" });
      case "chip": {
        const pinLabels = it.pinOrder ? Object.fromEntries(it.pinOrder.map((nm, i) => [`pin${i + 1}`, pinLabelId(nm, i)])) : undefined;
        return h("chip", { ...base, footprint: it.footprint, ...(pinLabels ? { pinLabels } : {}) });
      }
      default: return buildModuleElement(it);
    }
  });

  let json = null;
  let usedRouter = "builtin";
  let dsnExtra = null;

  if (wantRouter === "freerouting" && fs.existsSync(FREEROUTING_JAR)) {
    const baseCircuit = new RootCircuit();
    baseCircuit.add(h("board", { width: `${Math.ceil(W)}mm`, height: `${Math.ceil(H)}mm`, layers, routingDisabled: true }, ...els, ...traces));
    await baseCircuit.renderUntilSettled();
    const fr = await routeWithFreerouting(baseCircuit.getCircuitJson(), { layers, traceW, powerW, warnings });
    if (fr) {
      json = fr.json;
      usedRouter = "freerouting";
      dsnExtra = { dsn: fr.dsnStr, ses: fr.sesStr };
    }
  }

  if (!json) {
    const circuit = new RootCircuit();
    const boardProps = { width: `${Math.ceil(W)}mm`, height: `${Math.ceil(H)}mm`, layers };
    if (layers === 1) {
      boardProps.autorouter = { availableJumperTypes: ["0603", "1206x4"], traceClearance: "0.2mm" };
    }
    circuit.add(h("board", boardProps, ...els, ...traces));
    await circuit.renderUntilSettled();
    json = circuit.getCircuitJson();

    // Check connectivity for built-in router
    const routedTraces = json.filter((e) => e.type === "pcb_trace").length;
    if (expectedTraces > 0 && routedTraces < expectedTraces) {
      const miss = expectedTraces - routedTraces;
      warnings.push(
        layers === 1
          ? `${miss} of ${expectedTraces} connection(s) could not be routed on 1 layer without crossing — switch to Double (2L) or rearrange parts.`
          : `${miss} of ${expectedTraces} expected connection(s) could not be routed.`
      );
    }
  }

  // Keep full outlines & labels in pcb_svg so the web UI can toggle them on/off instantly;
  // CAD exports (KiCad, Gerber, circuit JSON) respect options.outlines / options.labels directly.
  const fullPcbSvg = convertCircuitJsonToPcbSvg(json);
  const fullSchSvg = convertCircuitJsonToSchematicSvg(json);
  const OUTLINE = /^pcb_silkscreen_(path|line|rect|circle|oval|pill)$|^pcb_fabrication_note_(path|rect|line)$|courtyard/;
  const LABEL = /^pcb_silkscreen_text$|^pcb_fabrication_note_text$/;
  json = json.filter((e) => !(!outlines && OUTLINE.test(e.type)) && !(!labels && LABEL.test(e.type)));

  const errors = json.filter((e) => /error/.test(e.type)).map((e) => e.message || e.type);
  const count = (t) => json.filter((e) => e.type === t).length;
  const out = {
    ok: true,
    errors: [...new Set(errors)].slice(0, 25),
    warnings,
    stats: {
      parts: items.length,
      board_mm: [Math.ceil(W), Math.ceil(H)],
      layers,
      packing,
      router: usedRouter,
      traces: count("pcb_trace"),
      nets: activeNets,
      vias: count("pcb_via"),
      canvas_layout: items.every((it) => Number.isFinite(it.cx) && Number.isFinite(it.cy)),
    },
    pcb_svg: fullPcbSvg,
    schematic_svg: fullSchSvg,
  };

  // KiCad project: board, schematic and project file
  try {
    const K = await import("circuit-json-to-kicad");
    const run = (C, ...args) => { const c = new C(json, ...args); c.runUntilFinished(); return c.getOutputString(); };
    const base = safe(d.name || "circuit_bench").toLowerCase();
    out.kicad = {};
    for (const [ext, C, args] of [
      ["kicad_pcb", K.CircuitJsonToKicadPcbConverter, []],
      ["kicad_sch", K.CircuitJsonToKicadSchConverter, []],
      ["kicad_pro", K.CircuitJsonToKicadProConverter, [{ projectName: base }]],
    ]) {
      try { out.kicad[`${base}.${ext}`] = run(C, ...args); } catch (e) { warnings.push(`KiCad ${ext} failed: ${e.message}`); }
    }
  } catch (e) { warnings.push("KiCad export unavailable: " + e.message); }

  try {
    const G = await import("circuit-json-to-gerber");
    out.gerber = G.convertCircuitJsonToGerberFiles(json);
  } catch (e) { warnings.push("Gerber export failed: " + e.message); }

  const baseName = safe(d.name || "circuit_bench").toLowerCase();
  out.extra = { [`${baseName}.circuit.json`]: JSON.stringify(json) };
  if (dsnExtra) {
    out.extra[`${baseName}.dsn`] = dsnExtra.dsn;
    out.extra[`${baseName}.ses`] = dsnExtra.ses;
  }
  try {
    const B = await import("circuit-json-to-bom-csv");
    out.extra["bom.csv"] = B.convertBomRowsToCsv(await B.convertCircuitJsonToBomRows({ circuitJson: json }));
  } catch (e) { warnings.push("BOM export failed: " + e.message); }

  out.options = { router: usedRouter, layers, packing, trace_width: traceW, power_width: powerW, outlines, labels };
  return out;
}

main().then(
  (r) => log(JSON.stringify(r)),
  (e) => { log(JSON.stringify({ ok: false, errors: [String((e && e.stack) || e).slice(0, 800)] })); }
);
