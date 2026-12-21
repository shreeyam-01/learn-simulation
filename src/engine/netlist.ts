import {
  CircuitDocument,
  CompiledNetlist,
  MosParams,
  PulseParams,
} from '../types/circuit';
import {
  getComponentPins,
  isPointOnSegment,
  pointKey,
} from './geometry';

const UNIT_MAP: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  'µ': 1e-6,
  m: 1e-3,
  k: 1e3,
  meg: 1e6,
  g: 1e9,
};

/** Parse SPICE engineering numbers like "25n", "2u", "1.5k", "5V", "0.5e-6". */
export function parseSpiceNumber(raw: string, fallback = 0): number {
  const cleaned = raw.trim().replace(/[VvAaSsFfΩ]+$/i, '');
  if (!cleaned) return fallback;
  const m = cleaned.match(/^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*(meg|[fpnumµkg])?/i);
  if (!m) return fallback;
  const base = Number(m[1]);
  if (!Number.isFinite(base)) return fallback;
  const suffix = (m[2] ?? '').toLowerCase();
  const mult = suffix ? (UNIT_MAP[suffix] ?? 1) : 1;
  return base * mult;
}

/** Format a number in crisp SPICE engineering notation (e.g. 25n, 2u, 12f). */
export function formatSpiceNumber(val: number, precision = 3): string {
  if (!Number.isFinite(val)) return '0';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  const scales: Array<[number, string]> = [
    [1e9, 'G'],
    [1e6, 'Meg'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'u'],
    [1e-9, 'n'],
    [1e-12, 'p'],
    [1e-15, 'f'],
  ];
  for (const [factor, unit] of scales) {
    if (abs >= factor * 0.9995) {
      const num = val / factor;
      const rounded = Number(num.toPrecision(precision));
      return `${rounded}${unit}`;
    }
  }
  return val.toExponential(precision - 1);
}

export function formatPulseString(p: PulseParams): string {
  return `PULSE(${formatSpiceNumber(p.v1)} ${formatSpiceNumber(p.v2)} ${formatSpiceNumber(p.td)} ${formatSpiceNumber(p.tr)} ${formatSpiceNumber(p.tf)} ${formatSpiceNumber(p.pw)} ${formatSpiceNumber(p.per)})`;
}

export function parsePulseString(text: string): PulseParams | null {
  const m = text.trim().match(/^(?:PULSE\s*)?\(?\s*([^)]+?)\s*\)?$/i);
  if (!m) return null;
  const parts = m[1]
    .replace(/,/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length < 2) return null;
  const v1 = parseSpiceNumber(parts[0], 0);
  const v2 = parseSpiceNumber(parts[1], 5);
  const td = parts[2] !== undefined ? parseSpiceNumber(parts[2], 0) : 0;
  const tr = parts[3] !== undefined ? Math.max(1e-12, parseSpiceNumber(parts[3], 1e-9)) : 1e-9;
  const tf = parts[4] !== undefined ? Math.max(1e-12, parseSpiceNumber(parts[4], 1e-9)) : 1e-9;
  const pw = parts[5] !== undefined ? Math.max(1e-12, parseSpiceNumber(parts[5], 20e-9)) : 20e-9;
  const per = parts[6] !== undefined ? Math.max(tr + tf + pw, parseSpiceNumber(parts[6], 50e-9)) : Math.max(50e-9, td + tr + tf + pw);
  return { v1, v2, td, tr, tf, pw, per };
}

/** Disjoint-set (Union-Find) for electrical node extraction. */
class UnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      return x;
    }
    let root = x;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export function normalizeLabel(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/\s+/g, '_');
}

/**
 * Compile schematic components + wires into an electrical netlist
 * and a clean SPICE-compatible text representation with generic LEVEL=1 models.
 */
export function compileNetlist(circuit: CircuitDocument): CompiledNetlist {
  const uf = new UnionFind();
  const warnings: string[] = [];

  // Register every wire's endpoints and union them together
  for (const w of circuit.wires) {
    const k1 = `pt:${pointKey(w.x1, w.y1)}`;
    const k2 = `pt:${pointKey(w.x2, w.y2)}`;
    uf.union(k1, k2);
  }

  // Register every pin point and check T-junctions onto wire interiors
  const allPoints: Array<{ x: number; y: number; key: string }> = [];
  for (const w of circuit.wires) {
    allPoints.push({ x: w.x1, y: w.y1, key: `pt:${pointKey(w.x1, w.y1)}` });
    allPoints.push({ x: w.x2, y: w.y2, key: `pt:${pointKey(w.x2, w.y2)}` });
  }

  for (const comp of circuit.components) {
    for (const pin of getComponentPins(comp)) {
      const pk = `pt:${pointKey(pin.x, pin.y)}`;
      uf.find(pk);
      allPoints.push({ x: pin.x, y: pin.y, key: pk });
    }
  }

  // Union any point that lies directly on a wire segment
  for (const pt of allPoints) {
    for (const w of circuit.wires) {
      if (isPointOnSegment(pt, w)) {
        uf.union(pt.key, `pt:${pointKey(w.x1, w.y1)}`);
      }
    }
  }

  // Union GND symbols to canonical ground token
  const GND_KEY = 'net:0';
  let hasGround = false;
  for (const comp of circuit.components) {
    if (comp.type === 'GND') {
      hasGround = true;
      const pin = getComponentPins(comp)[0];
      if (pin) uf.union(`pt:${pointKey(pin.x, pin.y)}`, GND_KEY);
    }
  }

  // Union same-name net labels (case-insensitive, SPICE style)
  const labelDisplay = new Map<string, string>(); // lower -> preferred display name
  for (const comp of circuit.components) {
    if (comp.type === 'LABEL') {
      const clean = normalizeLabel(comp.label);
      if (!clean) continue;
      const lower = clean.toLowerCase();
      const pin = getComponentPins(comp)[0];
      if (!pin) continue;
      const pk = `pt:${pointKey(pin.x, pin.y)}`;
      if (lower === '0' || lower === 'gnd') {
        hasGround = true;
        uf.union(pk, GND_KEY);
      } else {
        if (!labelDisplay.has(lower)) labelDisplay.set(lower, clean);
        uf.union(pk, `lbl:${lower}`);
      }
    }
  }

  if (!hasGround) {
    warnings.push('No GND symbol found. Add a GND reference for accurate node voltages.');
  }

  // Map each root to a canonical node name
  const gndRoot = uf.find(GND_KEY);
  const rootToNames = new Map<string, string[]>();
  for (const [lower] of labelDisplay) {
    const r = uf.find(`lbl:${lower}`);
    const list = rootToNames.get(r) ?? [];
    list.push(lower);
    rootToNames.set(r, list);
  }

  const rootToNode = new Map<string, string>();
  const displayNames: Record<string, string> = { '0': 'GND' };
  const autoNodeCounter = { n: 1 };

  const getNodeForKey = (key: string): string => {
    const root = uf.find(key);
    if (root === gndRoot) return '0';
    const existing = rootToNode.get(root);
    if (existing) return existing;
    const labelCandidates = rootToNames.get(root);
    let nodeName: string;
    if (labelCandidates && labelCandidates.length > 0) {
      // Pick shortest friendly label deterministically
      labelCandidates.sort((a, b) => a.length - b.length || a.localeCompare(b));
      nodeName = labelCandidates[0];
      displayNames[nodeName] = labelDisplay.get(nodeName) ?? nodeName;
    } else {
      nodeName = `n${String(autoNodeCounter.n++).padStart(3, '0')}`;
      displayNames[nodeName] = nodeName.toUpperCase();
    }
    rootToNode.set(root, nodeName);
    return nodeName;
  };

  // Resolve pin->node and wire->node maps
  const pinToNode = new Map<string, string>();
  const wireToNode = new Map<string, string>();
  const nodeSet = new Set<string>();

  for (const comp of circuit.components) {
    for (const pin of getComponentPins(comp)) {
      const n = getNodeForKey(`pt:${pointKey(pin.x, pin.y)}`);
      pinToNode.set(`${comp.id}:${pin.pinId}`, n);
      if (n !== '0') nodeSet.add(n);
    }
  }

  for (const w of circuit.wires) {
    const n = getNodeForKey(`pt:${pointKey(w.x1, w.y1)}`);
    wireToNode.set(w.id, n);
    if (n !== '0') nodeSet.add(n);
  }

  // Extract devices
  const voltageSources: CompiledNetlist['voltageSources'] = [];
  const mosfets: CompiledNetlist['mosfets'] = [];

  for (const comp of circuit.components) {
    if (comp.type === 'V_DC') {
      const pos = pinToNode.get(`${comp.id}:+`) ?? '0';
      const neg = pinToNode.get(`${comp.id}:-`) ?? '0';
      if (pos === neg) {
        warnings.push(`Voltage source ${comp.name} is shorted (${pos} to ${neg}).`);
      }
      voltageSources.push({
        id: comp.id,
        name: comp.name || 'V',
        pos,
        neg,
        kind: 'DC',
        dcVoltage: comp.dcVoltage ?? 5,
      });
    } else if (comp.type === 'V_PULSE') {
      const pos = pinToNode.get(`${comp.id}:+`) ?? '0';
      const neg = pinToNode.get(`${comp.id}:-`) ?? '0';
      if (pos === neg) {
        warnings.push(`Pulse source ${comp.name} is shorted (${pos} to ${neg}).`);
      }
      const parsed =
        comp.pulse ??
        (comp.pulseText ? parsePulseString(comp.pulseText) : null) ?? {
          v1: 0,
          v2: 5,
          td: 20e-9,
          tr: 2e-9,
          tf: 2e-9,
          pw: 48e-9,
          per: 100e-9,
        };
      voltageSources.push({
        id: comp.id,
        name: comp.name || 'V',
        pos,
        neg,
        kind: 'PULSE',
        dcVoltage: parsed.v1,
        pulse: parsed,
      });
    } else if (comp.type === 'NMOS' || comp.type === 'PMOS') {
      const d = pinToNode.get(`${comp.id}:D`) ?? '0';
      const g = pinToNode.get(`${comp.id}:G`) ?? '0';
      const s = pinToNode.get(`${comp.id}:S`) ?? '0';
      const defaults: MosParams =
        comp.type === 'NMOS'
          ? { w: 2e-6, l: 0.5e-6, vto: 0.7, kp: 110e-6, lambda: 0.04, cg: 12e-15, cd: 10e-15 }
          : { w: 4e-6, l: 0.5e-6, vto: -0.7, kp: 50e-6, lambda: 0.05, cg: 18e-15, cd: 12e-15 };
      const params: MosParams = {
        ...defaults,
        ...(comp.mos ?? {}),
      };
      mosfets.push({
        id: comp.id,
        name: comp.name || 'M',
        polarity: comp.type,
        d,
        g,
        s,
        params,
      });
    }
  }

  // Generate clean SPICE-compatible netlist text (generic LEVEL=1 models only!)
  const lines: string[] = [
    `* ${circuit.name}`,
    `* Generated by CMOS Lab — Generic LEVEL=1 CMOS Models (No proprietary PDK)`,
    '',
    '.model NMOS_GEN NMOS (LEVEL=1 VTO=0.7 KP=110u LAMBDA=0.04 GAMMA=0)',
    '.model PMOS_GEN PMOS (LEVEL=1 VTO=-0.7 KP=50u LAMBDA=0.05 GAMMA=0)',
    '',
  ];

  for (const v of voltageSources) {
    if (v.kind === 'DC') {
      lines.push(`${v.name} ${v.pos} ${v.neg} DC ${formatSpiceNumber(v.dcVoltage)}`);
    } else if (v.pulse) {
      lines.push(`${v.name} ${v.pos} ${v.neg} ${formatPulseString(v.pulse)}`);
    }
  }

  if (voltageSources.length > 0) lines.push('');

  for (const m of mosfets) {
    const model = m.polarity === 'NMOS' ? 'NMOS_GEN' : 'PMOS_GEN';
    // Bulk tied to source (GAMMA=0 generic Level-1 model)
    lines.push(
      `${m.name} ${m.d} ${m.g} ${m.s} ${m.s} ${model} W=${formatSpiceNumber(m.params.w)} L=${formatSpiceNumber(m.params.l)}`
    );
  }

  lines.push('');
  const tStep = formatSpiceNumber(circuit.tran.tStep);
  const tStop = formatSpiceNumber(circuit.tran.tStop);
  const tStart = circuit.tran.tStart ? ` ${formatSpiceNumber(circuit.tran.tStart)}` : '';
  lines.push(`.tran ${tStep} ${tStop}${tStart}`);
  lines.push('.end');

  return {
    spiceText: lines.join('\n'),
    nodes: Array.from(nodeSet).sort(),
    displayNames,
    pinToNode,
    wireToNode,
    voltageSources,
    mosfets,
    hasGround,
    warnings,
  };
}
