# GPE-3323A Power Supply Simulator

A browser-based interactive simulator of the GW Instek **GPE-3323A** triple-output bench power supply, with a full circuit workbench. Drag parts onto the canvas, wire them to the PSU's terminals, and watch real voltages and currents react — including CV ↔ CC mode, series/parallel channel coupling, and OVP trips.

Built to accompany a Hebrew lab manual for electronics students.

![screenshot placeholder](docs/screenshot.png)

## Features

- **Faithful PSU UI** — the real front panel: display with CV/CC/SER/PARA/OVP/LOCK flags, voltage + current knobs, channel select, POWER and On/Off buttons.
- **Three channels** — CH1 (0–32 V / 3 A), CH2 (0–32 V / 3 A), CH3 (fixed 5 V / 5 A). All three isolated (floating).
- **Independent / Series / Parallel** modes with correct internal tie-points (COM in series, doubled current in parallel).
- **Over-voltage protection** per channel, with a dialog to set the threshold.
- **Lock** mode to prevent accidental knob changes.
- **Interactive workbench**:
  - Palette of components: resistor, LED, lamp, motor, voltmeter, ammeter, junction.
  - Click-to-wire between any two terminals.
  - Drag parts around; right-click to delete.
  - Inspector panel shows live V, I, and P for the selected part, and per-channel output state.
- **Eight preset circuits** matching the lab guide: 6.1 through 7.3.
- **Modified Nodal Analysis** solver with iterative handling of LEDs (piecewise linear) and current-limited sources.

## Running it

It's one static page with no build step:

```bash
# any static server works:
python3 -m http.server 8000
# then open http://localhost:8000
```

Or just open `index.html` directly in a modern browser.

## Project layout

```
index.html         — main page (PSU UI + workbench)
help.html          — inline help
css/style.css      — all styling
js/solver.js       — MNA circuit solver
js/components.js   — component definitions (visual + electrical)
js/psu.js          — PSU state machine + display
js/workbench.js    — SVG canvas: parts, wires, PSU terminals
js/presets.js      — the 8 preset circuits
js/app.js          — event wiring + solver loop + inspector
```

## How the solver works

Each wire merges two node IDs via a union-find. Non-wire components (resistors, LEDs, meters, PSU sources) contribute entries to a Modified Nodal Analysis matrix. The matrix is solved by Gaussian elimination with partial pivoting; LED on/off state and PSU CV/CC state are updated after each solve until no change (typical convergence: 1–3 iterations).

Multiple disconnected sub-circuits are solved separately so each channel can have its own floating reference.

## What's not modeled

- AC / transients / ripple.
- Component tolerances.
- Motor back-EMF (motors are treated as resistive loads).
- Any protection beyond OVP and per-channel current-limit.

## License

MIT.
