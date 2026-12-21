# CMOS Lab

A lightweight, deployable React + Vite + TypeScript web app for transistor-level CMOS schematic editing and transient simulation — designed to run 100% client-side with **no proprietary foundry PDK files or external library dependencies**.

## Features

- **Top-Level Mode Switcher**: Auto-suggests **Laptop** or **Mobile** mode from viewport width on load, with instant manual switching anytime.
- **Laptop Mode (LTspice-style)**:
  - Pan/zoom schematic canvas with 20 px snap-to-grid.
  - Component palette with drag-and-drop (or click-to-place) for **PMOS**, **NMOS**, **DC voltage sources**, **PULSE voltage sources**, **GND**, and **Net Labels** (`Va`, `Vb`, `Y_AND`, `VDD`, etc.).
  - Orthogonal wiring between pins with automatic T-junction dots, rotate (`R`), mirror (`M`), delete (`Del`), and a compact property editor for DC voltages, SPICE `PULSE(...)` strings, MOSFET sizing (`W`, `L`, `Vto`, `KP`, `Lambda`, `Cdb`), and net labels.
  - `.tran` stop-time control (default `0` to `200n`) and **Simulate** button.
- **Mobile Mode (Touch-first & minimal)**:
  - Bottom component bar to tap/select and place transistors, voltage sources, GND, and labels without accidental panning (`touch-action: none`).
  - **Wire** toggle: tap a starting pin/point and tap an ending pin/point to draw an orthogonal connecting wire.
  - Prominent **Simulate** button right in the bar.
- **Transient Waveform Output (both modes)**:
  - Stacked waveform panes (e.g., `V(va)` green, `V(vb)` blue, `V(y_and)` red) with a shared time axis, independent per-pane voltage scales, toggleable net chips, and a synchronized readout cursor.
- **Modular Simulator Adapter** ([solver.ts](src/engine/solver.ts)):
  - Includes a built-in client-side **Level-1 Shichman-Hodges CMOS MNA transient solver** (Backward Euler + damped Newton-Raphson + intrinsic MOSFET capacitances) so simulation works reliably offline and on any static host.
  - Includes an optional `window.__CMOS_SPICE_WASM__` bridge hook for plugging in an `ngspice-wasm` runtime later, with automatic fallback to the built-in solver.
- **Generic CMOS Models Only**:
  - Uses standard textbook `LEVEL=1` models (`NMOS_GEN` / `PMOS_GEN` with `GAMMA=0`, bulk tied to source).
- **Local Save/Load & Export**:
  - Auto-saves active circuit to `localStorage`, supports named save slots, SPICE `.cir` netlist preview/download, and JSON export/import.

## Starter Presets

- **CMOS 2-Input AND Gate (Default)** — `NAND2 + Inverter` producing `Y_AND = Va · Vb`
- **CMOS Inverter**
- **CMOS 2-Input NAND Gate**
- **CMOS 2-Input NOR Gate**
- **Blank Canvas**

## Local Development

```bash
npm install
npm run dev
```

Build and verify production bundle:

```bash
npm run build
npm run preview
```

## Deploying Outside Your Home

This app compiles to a static bundle in `dist/` with no backend required.

### Deploy to Vercel

1. Push this folder to a GitHub/GitLab/Bitbucket repository.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Confirm settings:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Click **Deploy**.

### Deploy to Netlify

1. Push this folder to a Git repository (or drag-and-drop the `dist/` folder directly in Netlify Drop).
2. In Netlify site configuration:
   - **Build Command**: `npm run build`
   - **Publish Directory**: `dist`
3. Click **Deploy site**.

## Extending with SPICE WASM (Optional)

To attach an `ngspice-wasm` (or similar) runtime without changing UI code, mount a bridge before simulating:

```ts
window.__CMOS_SPICE_WASM__ = {
  async runTransient(spiceNetlist, tran) {
    // Run WASM engine and return { times: number[], nodeVoltages: Record<string, number[]> }
  },
};
```
