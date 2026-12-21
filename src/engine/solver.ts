import {
  CircuitDocument,
  CompiledNetlist,
  PulseParams,
  SimulationResult,
  SimulatorAdapter,
  TranSettings,
  WaveformTrace,
} from '../types/circuit';

export const TRACE_COLORS = [
  '#16a34a', // green (classic logic input 1 / Va)
  '#2563eb', // blue (classic logic input 2 / Vb)
  '#dc2626', // red (classic output / Y_AND)
  '#9333ea', // purple
  '#ea580c', // orange
  '#0891b2', // cyan
  '#ca8a04', // amber
  '#db2777', // pink
];

/** Evaluate a standard SPICE PULSE(V1 V2 Td Tr Tf Pw Per) source at time t. */
export function evalPulse(p: PulseParams, t: number): number {
  const { v1, v2, td, tr, tf, pw, per } = p;
  if (t <= td) return v1;
  const safeTr = Math.max(1e-13, tr);
  const safeTf = Math.max(1e-13, tf);
  const safePer = Math.max(safeTr + safeTf + pw + 1e-13, per);
  const tau = (t - td) % safePer;
  if (tau < safeTr) {
    return v1 + ((v2 - v1) * tau) / safeTr;
  }
  if (tau < safeTr + pw) {
    return v2;
  }
  if (tau < safeTr + pw + safeTf) {
    return v2 + ((v1 - v2) * (tau - safeTr - pw)) / safeTf;
  }
  return v1;
}

/** Collect pulse edge timestamps in [0, tStop] so the solver steps sharply through edges. */
function collectBreakpoints(netlist: CompiledNetlist, tStop: number): number[] {
  const pts: number[] = [];
  for (const vs of netlist.voltageSources) {
    if (vs.kind !== 'PULSE' || !vs.pulse) continue;
    const { td, tr, tf, pw, per } = vs.pulse;
    const safeTr = Math.max(1e-13, tr);
    const safeTf = Math.max(1e-13, tf);
    const safePer = Math.max(safeTr + safeTf + pw + 1e-13, per);
    const maxCycles = Math.min(200, Math.ceil((tStop - td) / safePer) + 1);
    for (let k = 0; k < maxCycles; k++) {
      const base = td + k * safePer;
      for (const edge of [base, base + safeTr, base + safeTr + pw, base + safeTr + pw + safeTf]) {
        if (edge > 0 && edge < tStop) pts.push(edge);
      }
    }
  }
  pts.sort((a, b) => a - b);
  // Deduplicate very close breakpoints
  const dedup: number[] = [];
  for (const p of pts) {
    if (dedup.length === 0 || p - dedup[dedup.length - 1] > tStop * 1e-7) {
      dedup.push(p);
    }
  }
  return dedup;
}

/** Solve dense linear system Ax = b via Gaussian elimination with partial pivoting. */
function solveLinear(A: Float64Array, b: Float64Array, n: number): Float64Array | null {
  const x = new Float64Array(n);
  // Working copy of b
  const rhs = new Float64Array(b);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotVal = Math.abs(A[col * n + col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(A[row * n + col]);
      if (v > pivotVal) {
        pivotVal = v;
        pivotRow = row;
      }
    }
    if (pivotVal < 1e-18 || !Number.isFinite(pivotVal)) {
      return null;
    }
    if (pivotRow !== col) {
      for (let k = col; k < n; k++) {
        const tmp = A[col * n + k];
        A[col * n + k] = A[pivotRow * n + k];
        A[pivotRow * n + k] = tmp;
      }
      const tr = rhs[col];
      rhs[col] = rhs[pivotRow];
      rhs[pivotRow] = tr;
    }
    const diag = A[col * n + col];
    for (let row = col + 1; row < n; row++) {
      const factor = A[row * n + col] / diag;
      if (factor === 0) continue;
      A[row * n + col] = 0;
      for (let k = col + 1; k < n; k++) {
        A[row * n + k] -= factor * A[col * n + k];
      }
      rhs[row] -= factor * rhs[col];
    }
  }

  for (let row = n - 1; row >= 0; row--) {
    let sum = rhs[row];
    for (let k = row + 1; k < n; k++) {
      sum -= A[row * n + k] * x[k];
    }
    const val = sum / A[row * n + row];
    if (!Number.isFinite(val)) return null;
    x[row] = val;
  }
  return x;
}

interface MosEval {
  ids: number;
  gm: number;
  gds: number;
}

/**
 * Evaluate Level-1 Shichman-Hodges channel current for an effective NMOS
 * with Vgs >= 0 (or cutoff) and Vds >= 0.
 */
function evalLevel1Core(
  vgs: number,
  vds: number,
  beta: number,
  vto: number,
  lambda: number
): MosEval {
  const vov = vgs - vto;
  if (vov <= 0) {
    // Subthreshold leakage for smooth convergence without altering logic levels
    return { ids: 0, gm: 0, gds: 1e-12 };
  }
  if (vds < vov) {
    const lam = 1 + lambda * vds;
    const ids = beta * (vov * vds - 0.5 * vds * vds) * lam;
    const gm = beta * vds * lam;
    const gds = beta * ((vov - vds) * lam + (vov * vds - 0.5 * vds * vds) * lambda);
    return { ids, gm, gds: Math.max(gds, 1e-12) };
  } else {
    const lam = 1 + lambda * vds;
    const ids = 0.5 * beta * vov * vov * lam;
    const gm = beta * vov * lam;
    const gds = Math.max(0.5 * beta * vov * vov * lambda, 1e-12);
    return { ids, gm, gds };
  }
}

export function buildDefaultTraces(
  circuit: CircuitDocument,
  nodeVoltages: Record<string, number[]>,
  displayNames: Record<string, string>
): WaveformTrace[] {
  const availableNodes = Object.keys(nodeVoltages).filter((n) => n !== '0');
  const preferred = (circuit.defaultTraces ?? [])
    .map((n) => n.toLowerCase())
    .filter((n) => availableNodes.includes(n));

  let chosen: string[] = preferred;
  if (chosen.length === 0) {
    // Auto-pick non-supply named nets first (e.g. va, vb, y_and)
    const signalNets = availableNodes.filter(
      (n) => n !== 'vdd' && n !== 'vcc' && !/^n\d{3}$/.test(n)
    );
    chosen = (signalNets.length > 0 ? signalNets : availableNodes).slice(0, 6);
  }

  return chosen.map((net, idx) => {
    const values = nodeVoltages[net] ?? [];
    let min = Infinity;
    let max = -Infinity;
    for (const v of values) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (!Number.isFinite(min)) min = 0;
    if (!Number.isFinite(max)) max = 5;
    const disp = (displayNames[net] ?? net).toLowerCase();
    return {
      id: `v(${net})`,
      netName: net,
      label: `V(${disp})`,
      color: TRACE_COLORS[idx % TRACE_COLORS.length],
      values,
      min,
      max,
    };
  });
}

/**
 * Built-in browser transient MNA + Newton-Raphson + Backward Euler solver
 * for generic LEVEL=1 CMOS circuits. Works reliably offline and on any static host.
 */
export const builtinMnaAdapter: SimulatorAdapter = {
  id: 'builtin-mna',
  name: 'Built-in CMOS MNA Solver',
  description: 'Client-side Level-1 Shichman-Hodges transient solver (Backward Euler + Newton-Raphson)',
  isAvailable: () => true,

  async run(
    circuit: CircuitDocument,
    netlist: CompiledNetlist,
    tran: TranSettings
  ): Promise<SimulationResult> {
    const t0Perf = performance.now();
    const warnings = [...netlist.warnings];

    const nodes = netlist.nodes;
    const nodeIdx = new Map<string, number>();
    nodes.forEach((n, i) => nodeIdx.set(n, i));
    const idxOf = (n: string) => (n === '0' ? -1 : (nodeIdx.get(n) ?? -1));

    const N = nodes.length;
    const M = netlist.voltageSources.length;
    const size = N + M;

    if (N === 0) {
      return {
        engine: builtinMnaAdapter.name,
        elapsedMs: performance.now() - t0Perf,
        times: [0, tran.tStop],
        nodeVoltages: {},
        displayNames: netlist.displayNames,
        traces: [],
        warnings: [...warnings, 'No non-ground nodes found. Connect components and add GND.'],
        converged: false,
        steps: 0,
        error: 'Circuit has no electrical nodes to simulate.',
      };
    }

    const tStop = Math.max(1e-12, tran.tStop);
    const tStart = Math.max(0, Math.min(tran.tStart, tStop * 0.99));
    // Guarantee clean plot resolution between 150 and 1200 points
    const desiredStep = Math.max(
      tStop / 1200,
      Math.min(tran.tStep > 0 ? tran.tStep : tStop / 400, tStop / 150)
    );

    const breakpoints = collectBreakpoints(netlist, tStop);
    // Build strictly increasing simulation time grid combining uniform grid + breakpoints
    const simTimes: number[] = [0];
    let bpIdx = 0;
    let cursor = desiredStep;
    while (cursor < tStop - desiredStep * 0.05) {
      while (bpIdx < breakpoints.length && breakpoints[bpIdx] < cursor - tStop * 1e-7) {
        simTimes.push(breakpoints[bpIdx++]);
      }
      simTimes.push(cursor);
      cursor += desiredStep;
    }
    while (bpIdx < breakpoints.length && breakpoints[bpIdx] < tStop - tStop * 1e-7) {
      simTimes.push(breakpoints[bpIdx++]);
    }
    simTimes.push(tStop);

    const GMIN = 1e-11;
    const A = new Float64Array(size * size);
    const b = new Float64Array(size);

    const addG = (i: number, j: number, g: number) => {
      if (i >= 0) A[i * size + i] += g;
      if (j >= 0) A[j * size + j] += g;
      if (i >= 0 && j >= 0) {
        A[i * size + j] -= g;
        A[j * size + i] -= g;
      }
    };

    /** Single Newton-Raphson solve at time `t` with step `dt` (dt=0 for DC OP). */
    const solveAt = (
      t: number,
      dt: number,
      xPrev: Float64Array,
      xGuess: Float64Array
    ): { ok: boolean; x: Float64Array } => {
      const x = new Float64Array(xGuess);
      const maxIter = dt === 0 ? 120 : 40;
      const vStepLimit = dt === 0 ? 0.9 : 1.5;

      for (let iter = 0; iter < maxIter; iter++) {
        A.fill(0);
        b.fill(0);

        // Gmin to ground on every node for rock-solid nonsingularity
        for (let i = 0; i < N; i++) {
          A[i * size + i] += GMIN;
        }

        // Voltage sources
        for (let k = 0; k < M; k++) {
          const vs = netlist.voltageSources[k];
          const p = idxOf(vs.pos);
          const n = idxOf(vs.neg);
          const row = N + k;
          const vVal =
            vs.kind === 'PULSE' && vs.pulse ? evalPulse(vs.pulse, t) : vs.dcVoltage;
          if (p >= 0) {
            A[p * size + row] += 1;
            A[row * size + p] += 1;
          }
          if (n >= 0) {
            A[n * size + row] -= 1;
            A[row * size + n] -= 1;
          }
          b[row] += vVal;
        }

        // MOSFETs: Level-1 DC current + intrinsic capacitances (Backward Euler)
        for (const m of netlist.mosfets) {
          const d = idxOf(m.d);
          const g = idxOf(m.g);
          const s = idxOf(m.s);

          const vd = d >= 0 ? x[d] : 0;
          const vg = g >= 0 ? x[g] : 0;
          const vs = s >= 0 ? x[s] : 0;

          const w = Math.max(1e-9, m.params.w);
          const l = Math.max(1e-9, m.params.l);
          const beta = Math.max(1e-9, m.params.kp) * (w / l);
          const lambda = Math.max(0, m.params.lambda);
          const vtoAbs = Math.abs(m.params.vto);

          if (m.polarity === 'NMOS') {
            const forward = vd >= vs;
            const hi = forward ? d : s;
            const lo = forward ? s : d;
            const vhi = forward ? vd : vs;
            const vlo = forward ? vs : vd;
            const vgs = vg - vlo;
            const vds = vhi - vlo;
            const { ids, gm, gds } = evalLevel1Core(vgs, vds, beta, vtoAbs, lambda);
            const ieq = ids - gm * vgs - gds * vds;

            if (hi >= 0) {
              A[hi * size + hi] += gds;
              if (g >= 0) A[hi * size + g] += gm;
              if (lo >= 0) A[hi * size + lo] -= gds + gm;
              b[hi] -= ieq;
            }
            if (lo >= 0) {
              if (hi >= 0) A[lo * size + hi] -= gds;
              if (g >= 0) A[lo * size + g] -= gm;
              A[lo * size + lo] += gds + gm;
              b[lo] += ieq;
            }
          } else {
            // PMOS dual: negate voltages so forward mode has vhi = -vd >= -vs (i.e. vs >= vd)
            const vdN = -vd;
            const vgN = -vg;
            const vsN = -vs;
            const forward = vdN >= vsN;
            // Physical current enters D in forward mode (flows S -> D), leaves S
            const pSrc = forward ? s : d;
            const pDrn = forward ? d : s;
            const vSrcPhys = forward ? vs : vd;
            const vDrnPhys = forward ? vd : vs;

            const vsg = vSrcPhys - vg;
            const vsd = vSrcPhys - vDrnPhys;
            const { ids, gm, gds } = evalLevel1Core(vsg, vsd, beta, vtoAbs, lambda);
            // Isd = ids ≈ (gm + gds)*vSrc - gm*vg - gds*vDrn + ieq
            const ieq = ids - (gm + gds) * vSrcPhys + gm * vg + gds * vDrnPhys;

            if (pSrc >= 0) {
              A[pSrc * size + pSrc] += gm + gds;
              if (g >= 0) A[pSrc * size + g] -= gm;
              if (pDrn >= 0) A[pSrc * size + pDrn] -= gds;
              b[pSrc] -= ieq;
            }
            if (pDrn >= 0) {
              if (pSrc >= 0) A[pDrn * size + pSrc] -= gm + gds;
              if (g >= 0) A[pDrn * size + g] += gm;
              A[pDrn * size + pDrn] += gds;
              b[pDrn] += ieq;
            }
            // Silence unused warning clarity
            void vgN;
          }

          // Intrinsic parasitic capacitances (Backward Euler companion model)
          if (dt > 0) {
            const cg = m.params.cg > 0 ? m.params.cg : 12e-15;
            const cd = m.params.cd > 0 ? m.params.cd : 10e-15;
            const cgs = cg * 0.5;
            const cgd = cg * 0.5;

            const stampCap = (aIdx: number, bIdx: number, cap: number) => {
              const gc = cap / dt;
              const vaPrev = aIdx >= 0 ? xPrev[aIdx] : 0;
              const vbPrev = bIdx >= 0 ? xPrev[bIdx] : 0;
              const dvPrev = vaPrev - vbPrev;
              addG(aIdx, bIdx, gc);
              if (aIdx >= 0) b[aIdx] += gc * dvPrev;
              if (bIdx >= 0) b[bIdx] -= gc * dvPrev;
            };

            stampCap(g, s, cgs);
            stampCap(g, d, cgd);
            stampCap(d, -1, cd);
            stampCap(s, -1, cd * 0.5);
          }
        }

        const xNew = solveLinear(A, b, size);
        if (!xNew) return { ok: false, x };

        // Apply voltage-step damping to prevent overshoot across CMOS switching knees
        let maxDiff = 0;
        for (let i = 0; i < N; i++) {
          let dv = xNew[i] - x[i];
          if (dv > vStepLimit) dv = vStepLimit;
          if (dv < -vStepLimit) dv = -vStepLimit;
          x[i] += dv;
          const ad = Math.abs(dv);
          if (ad > maxDiff) maxDiff = ad;
        }
        for (let i = N; i < size; i++) {
          x[i] = xNew[i];
        }

        if (maxDiff < 1e-5) {
          return { ok: true, x };
        }
      }
      return { ok: false, x };
    };

    // Initial guess: midpoint supply voltage for internal nodes
    let vSupply = 5;
    for (const vs of netlist.voltageSources) {
      if (vs.kind === 'DC' && Math.abs(vs.dcVoltage) > 0) {
        vSupply = Math.max(vSupply, Math.abs(vs.dcVoltage));
      }
    }
    const xInit = new Float64Array(size);
    for (let i = 0; i < N; i++) xInit[i] = vSupply * 0.5;

    // 1. Solve DC Operating Point at t = 0
    const dcRes = solveAt(0, 0, xInit, xInit);
    let xState = dcRes.x;
    let allConverged = dcRes.ok;
    if (!dcRes.ok) {
      warnings.push('DC operating point did not fully converge; using best estimate.');
    }

    // Output storage
    const outTimes: number[] = [];
    const nodeVoltages: Record<string, number[]> = {};
    for (const n of nodes) nodeVoltages[n] = [];

    const record = (t: number, state: Float64Array) => {
      if (t < tStart - 1e-15) return;
      outTimes.push(t);
      for (let i = 0; i < N; i++) {
        nodeVoltages[nodes[i]].push(state[i]);
      }
    };

    record(0, xState);

    // 2. Transient march with adaptive step subdivision on NR failure
    let lastT = 0;
    let totalSteps = 0;
    for (let k = 1; k < simTimes.length; k++) {
      const targetT = simTimes[k];
      const span = targetT - lastT;
      if (span <= 0) continue;

      let curT = lastT;
      let dt = span;
      let subGuard = 0;
      while (curT < targetT - 1e-16 && subGuard < 32) {
        subGuard++;
        const nextT = Math.min(targetT, curT + dt);
        const stepDt = nextT - curT;
        const stepRes = solveAt(nextT, stepDt, xState, xState);
        if (stepRes.ok) {
          xState = stepRes.x;
          curT = nextT;
          totalSteps++;
          if (dt < span && subGuard > 1) {
            dt = Math.min(targetT - curT, dt * 1.6);
          }
        } else if (stepDt > span / 16) {
          dt = stepDt * 0.5;
        } else {
          // Accept best damped estimate to avoid stalling
          xState = stepRes.x;
          curT = nextT;
          allConverged = false;
          totalSteps++;
        }
      }
      lastT = targetT;
      record(targetT, xState);
    }

    if (!allConverged) {
      warnings.push('One or more transient steps used relaxed convergence.');
    }

    const traces = buildDefaultTraces(circuit, nodeVoltages, netlist.displayNames);

    return {
      engine: builtinMnaAdapter.name,
      elapsedMs: performance.now() - t0Perf,
      times: outTimes,
      nodeVoltages,
      displayNames: netlist.displayNames,
      traces,
      warnings,
      converged: allConverged,
      steps: totalSteps,
    };
  },
};

/**
 * Optional SPICE WASM hook interface.
 * When a user or deployment mounts an ngspice-wasm bridge on `window.__CMOS_SPICE_WASM__`,
 * the simulator router automatically delegates to it; otherwise it seamlessly runs
 * the built-in Level-1 MNA transient solver.
 */
interface ExternalWasmBridge {
  runTransient: (spiceNetlist: string, tran: TranSettings) => Promise<{
    times: number[];
    nodeVoltages: Record<string, number[]>;
  }>;
}

declare global {
  interface Window {
    __CMOS_SPICE_WASM__?: ExternalWasmBridge;
  }
}

export const optionalSpiceWasmAdapter: SimulatorAdapter = {
  id: 'ngspice-wasm',
  name: 'Client SPICE WASM Bridge',
  description: 'Optional window.__CMOS_SPICE_WASM__ runtime (falls back to Built-in MNA)',
  isAvailable: () =>
    typeof window !== 'undefined' &&
    typeof window.__CMOS_SPICE_WASM__?.runTransient === 'function',

  async run(
    circuit: CircuitDocument,
    netlist: CompiledNetlist,
    tran: TranSettings
  ): Promise<SimulationResult> {
    const t0Perf = performance.now();
    const bridge = window.__CMOS_SPICE_WASM__;
    if (!bridge) {
      return builtinMnaAdapter.run(circuit, netlist, tran);
    }
    try {
      const raw = await bridge.runTransient(netlist.spiceText, tran);
      const traces = buildDefaultTraces(circuit, raw.nodeVoltages, netlist.displayNames);
      return {
        engine: optionalSpiceWasmAdapter.name,
        elapsedMs: performance.now() - t0Perf,
        times: raw.times,
        nodeVoltages: raw.nodeVoltages,
        displayNames: netlist.displayNames,
        traces,
        warnings: [...netlist.warnings],
        converged: true,
        steps: raw.times.length,
      };
    } catch (err) {
      const fallback = await builtinMnaAdapter.run(circuit, netlist, tran);
      fallback.warnings.unshift(
        `SPICE WASM bridge failed (${err instanceof Error ? err.message : 'unknown error'}); fell back to built-in MNA solver.`
      );
      return fallback;
    }
  },
};

export const SIMULATOR_ADAPTERS: SimulatorAdapter[] = [
  optionalSpiceWasmAdapter,
  builtinMnaAdapter,
];

export async function runWithBestAdapter(
  circuit: CircuitDocument,
  netlist: CompiledNetlist,
  tran: TranSettings
): Promise<SimulationResult> {
  const adapter =
    SIMULATOR_ADAPTERS.find((a) => a.isAvailable()) ?? builtinMnaAdapter;
  return adapter.run(circuit, netlist, tran);
}
