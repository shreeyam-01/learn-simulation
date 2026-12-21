import {
  CircuitComponent,
  ComponentType,
  PinDef,
  Point,
  ResolvedPin,
  Rotation,
  Wire,
} from '../types/circuit';

export const GRID = 20;

export function snap(val: number): number {
  return Math.round(val / GRID) * GRID;
}

export function snapPoint(p: Point): Point {
  return { x: snap(p.x), y: snap(p.y) };
}

export function getLocalPins(type: ComponentType): PinDef[] {
  switch (type) {
    case 'NMOS':
      return [
        { id: 'G', label: 'G', x: -40, y: 0 },
        { id: 'D', label: 'D', x: 20, y: -40 },
        { id: 'S', label: 'S', x: 20, y: 40 },
      ];
    case 'PMOS':
      return [
        { id: 'G', label: 'G', x: -40, y: 0 },
        { id: 'S', label: 'S', x: 20, y: -40 },
        { id: 'D', label: 'D', x: 20, y: 40 },
      ];
    case 'V_DC':
    case 'V_PULSE':
      return [
        { id: '+', label: '+', x: 0, y: -40 },
        { id: '-', label: '−', x: 0, y: 40 },
      ];
    case 'GND':
      return [{ id: 'gnd', label: '0', x: 0, y: 0 }];
    case 'LABEL':
      return [{ id: 'p', label: 'net', x: 0, y: 0 }];
  }
}

export function transformPoint(
  lx: number,
  ly: number,
  cx: number,
  cy: number,
  rotation: Rotation,
  mirrorX = false
): Point {
  const mx = mirrorX ? -lx : lx;
  const my = ly;
  let rx = mx;
  let ry = my;
  switch (rotation) {
    case 90:
      rx = -my;
      ry = mx;
      break;
    case 180:
      rx = -mx;
      ry = -my;
      break;
    case 270:
      rx = my;
      ry = -mx;
      break;
    default:
      break;
  }
  return { x: cx + rx, y: cy + ry };
}

export function getComponentPins(comp: CircuitComponent): ResolvedPin[] {
  return getLocalPins(comp.type).map((pin) => {
    const pt = transformPoint(
      pin.x,
      pin.y,
      comp.x,
      comp.y,
      comp.rotation,
      Boolean(comp.mirrorX)
    );
    return {
      componentId: comp.id,
      componentName: comp.name,
      pinId: pin.id,
      pinLabel: pin.label,
      x: pt.x,
      y: pt.y,
    };
  });
}

export function getAllPins(components: CircuitComponent[]): ResolvedPin[] {
  const out: ResolvedPin[] = [];
  for (const c of components) {
    out.push(...getComponentPins(c));
  }
  return out;
}

export function pointKey(x: number, y: number): string {
  return `${Math.round(x)},${Math.round(y)}`;
}

export function isPointOnSegment(p: Point, w: Wire, eps = 0.5): boolean {
  const minX = Math.min(w.x1, w.x2) - eps;
  const maxX = Math.max(w.x1, w.x2) + eps;
  const minY = Math.min(w.y1, w.y2) - eps;
  const maxY = Math.max(w.y1, w.y2) + eps;
  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return false;
  const dx = w.x2 - w.x1;
  const dy = w.y2 - w.y1;
  if (Math.abs(dx) < eps && Math.abs(dy) < eps) {
    return Math.hypot(p.x - w.x1, p.y - w.y1) <= eps;
  }
  const cross = Math.abs((p.x - w.x1) * dy - (p.y - w.y1) * dx);
  const len = Math.hypot(dx, dy);
  return cross / len <= eps;
}

export function isPointInteriorOfSegment(p: Point, w: Wire, eps = 0.5): boolean {
  if (!isPointOnSegment(p, w, eps)) return false;
  const d1 = Math.hypot(p.x - w.x1, p.y - w.y1);
  const d2 = Math.hypot(p.x - w.x2, p.y - w.y2);
  return d1 > eps && d2 > eps;
}

/** Route an orthogonal Manhattan path between two grid-snapped points. */
export function buildOrthogonalSegments(
  start: Point,
  end: Point,
  horizontalFirst = true
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const s = snapPoint(start);
  const e = snapPoint(end);
  if (s.x === e.x && s.y === e.y) return [];
  if (s.x === e.x || s.y === e.y) {
    return [{ x1: s.x, y1: s.y, x2: e.x, y2: e.y }];
  }
  const corner: Point = horizontalFirst ? { x: e.x, y: s.y } : { x: s.x, y: e.y };
  return [
    { x1: s.x, y1: s.y, x2: corner.x, y2: corner.y },
    { x1: corner.x, y1: corner.y, x2: e.x, y2: e.y },
  ];
}

/**
 * Compute schematic junction dots: any point where 3+ wire/pin branches meet,
 * or where a wire endpoint / pin lands in the interior of another wire segment.
 */
export function computeJunctionDots(
  wires: Wire[],
  components: CircuitComponent[]
): Point[] {
  const degreeMap = new Map<string, { x: number; y: number; wireEnds: number; pinCount: number; onInterior: boolean }>();

  const ensure = (x: number, y: number) => {
    const key = pointKey(x, y);
    let entry = degreeMap.get(key);
    if (!entry) {
      entry = { x: Math.round(x), y: Math.round(y), wireEnds: 0, pinCount: 0, onInterior: false };
      degreeMap.set(key, entry);
    }
    return entry;
  };

  for (const w of wires) {
    ensure(w.x1, w.y1).wireEnds += 1;
    ensure(w.x2, w.y2).wireEnds += 1;
  }

  for (const c of components) {
    for (const p of getComponentPins(c)) {
      if (c.type === 'LABEL') continue; // label flags don't force a dot unless wire T exists
      ensure(p.x, p.y).pinCount += 1;
    }
  }

  for (const entry of degreeMap.values()) {
    const pt = { x: entry.x, y: entry.y };
    for (const w of wires) {
      if (isPointInteriorOfSegment(pt, w)) {
        entry.onInterior = true;
        break;
      }
    }
  }

  const dots: Point[] = [];
  for (const entry of degreeMap.values()) {
    const total = entry.wireEnds + entry.pinCount;
    if (total >= 3 || (entry.onInterior && (entry.wireEnds >= 1 || entry.pinCount >= 1))) {
      dots.push({ x: entry.x, y: entry.y });
    }
  }
  return dots;
}

/** Distance from point to line segment. */
export function distToSegment(p: Point, w: Wire): number {
  const dx = w.x2 - w.x1;
  const dy = w.y2 - w.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - w.x1, p.y - w.y1);
  let t = ((p.x - w.x1) * dx + (p.y - w.y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (w.x1 + t * dx), p.y - (w.y1 + t * dy));
}

export function findNearestPin(
  pt: Point,
  components: CircuitComponent[],
  maxDist = 18
): ResolvedPin | null {
  let best: ResolvedPin | null = null;
  let bestDist = maxDist;
  for (const comp of components) {
    for (const pin of getComponentPins(comp)) {
      const d = Math.hypot(pt.x - pin.x, pt.y - pin.y);
      if (d <= bestDist) {
        bestDist = d;
        best = pin;
      }
    }
  }
  return best;
}

export function nextRotation(r: Rotation): Rotation {
  return (((r + 90) % 360) as Rotation);
}

export function getCircuitBounds(
  components: CircuitComponent[],
  wires: Wire[]
): { minX: number; minY: number; maxX: number; maxY: number } {
  if (components.length === 0 && wires.length === 0) {
    return { minX: 0, minY: 0, maxX: 640, maxY: 420 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of components) {
    minX = Math.min(minX, c.x - 60);
    maxX = Math.max(maxX, c.x + 80);
    minY = Math.min(minY, c.y - 60);
    maxY = Math.max(maxY, c.y + 60);
  }
  for (const w of wires) {
    minX = Math.min(minX, w.x1 - 20, w.x2 - 20);
    maxX = Math.max(maxX, w.x1 + 20, w.x2 + 20);
    minY = Math.min(minY, w.y1 - 20, w.y2 - 20);
    maxY = Math.max(maxY, w.y1 + 20, w.y2 + 20);
  }
  return { minX, minY, maxX, maxY };
}

/** Check if two wire segments share a collinear overlapping span for cleanup. */
export function mergeWireList(wires: Wire[]): Wire[] {
  // Filter zero-length segments and exact duplicates
  const seen = new Set<string>();
  const clean: Wire[] = [];
  for (const w of wires) {
    if (w.x1 === w.x2 && w.y1 === w.y2) continue;
    const a = `${w.x1},${w.y1}`;
    const b = `${w.x2},${w.y2}`;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(w);
  }
  return clean;
}
