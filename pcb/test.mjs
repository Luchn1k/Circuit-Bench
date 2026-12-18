// Usage: node test.mjs sample-blink.json ["{\"trace_width\":0.4,\"outlines\":false}"]
// Writes out/<name>.pcb.svg, .sch.svg, KiCad, Gerber and BOM files.
import fs from "fs";
import { spawnSync } from "child_process";
const f = process.argv[2] || "sample-blink.json";
const design = JSON.parse(fs.readFileSync(f, "utf8"));
if (process.argv[3]) design.options = (process.argv[3].endsWith(".json") ? JSON.parse(fs.readFileSync(process.argv[3], "utf8")) : JSON.parse(process.argv[3]));
const r = spawnSync(process.execPath, ["render.mjs"], { input: JSON.stringify(design), maxBuffer: 1 << 28, encoding: "utf8" });
const res = JSON.parse(r.stdout.trim().split("\n").pop());
fs.mkdirSync("out/gerber", { recursive: true });
const base = "out/" + f.replace(/\.json$/, "");
if (res.pcb_svg) fs.writeFileSync(base + ".pcb.svg", res.pcb_svg);
if (res.schematic_svg) fs.writeFileSync(base + ".sch.svg", res.schematic_svg);
for (const [n, t] of Object.entries(res.kicad || {})) fs.writeFileSync("out/" + n, t);
for (const [n, t] of Object.entries(res.extra || {})) fs.writeFileSync("out/" + n, t);
for (const [n, t] of Object.entries(res.gerber || {})) fs.writeFileSync("out/gerber/" + n, t);
console.log(JSON.stringify({ ok: res.ok, options: res.options, stats: res.stats, errors: res.errors, warnings: res.warnings, kicad: Object.keys(res.kicad || {}), gerber: Object.keys(res.gerber || {}), extra: Object.keys(res.extra || {}) }, null, 1));

