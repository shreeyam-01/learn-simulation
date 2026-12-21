import { AppMode, CircuitDocument } from '../types/circuit';

const CIRCUIT_STORAGE_KEY = 'cmos-lab:active-circuit:v1';
const WORKING_CANVAS_KEY = 'cmos-lab:working-canvas:v1';
const SAVED_SLOTS_KEY = 'cmos-lab:saved-circuits:v1';
const MODE_STORAGE_KEY = 'cmos-lab:ui-mode:v1';

export interface SavedCircuitEntry {
  id: string;
  name: string;
  updatedAt: number;
  circuit: CircuitDocument;
}

export function loadWorkingCanvas(): CircuitDocument | null {
  try {
    const raw =
      localStorage.getItem(WORKING_CANVAS_KEY) ??
      localStorage.getItem(CIRCUIT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CircuitDocument;
    if (!parsed || !Array.isArray(parsed.components) || !Array.isArray(parsed.wires)) {
      return null;
    }
    return { ...parsed, name: 'Working Canvas' };
  } catch {
    return null;
  }
}

export function saveWorkingCanvas(circuit: CircuitDocument): boolean {
  try {
    localStorage.setItem(
      WORKING_CANVAS_KEY,
      JSON.stringify({ ...circuit, name: 'Working Canvas' })
    );
    return true;
  } catch {
    return false;
  }
}

export function loadActiveCircuit(): CircuitDocument | null {
  try {
    const raw = localStorage.getItem(CIRCUIT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CircuitDocument;
    if (!parsed || !Array.isArray(parsed.components) || !Array.isArray(parsed.wires)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveCircuit(circuit: CircuitDocument): boolean {
  try {
    localStorage.setItem(CIRCUIT_STORAGE_KEY, JSON.stringify(circuit));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedSlots(): SavedCircuitEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_SLOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCircuitSlot(circuit: CircuitDocument): SavedCircuitEntry[] {
  const slots = loadSavedSlots();
  const id = `save-${Date.now()}`;
  const entry: SavedCircuitEntry = {
    id,
    name: circuit.name || 'Untitled Circuit',
    updatedAt: Date.now(),
    circuit,
  };
  const next = [entry, ...slots.filter((s) => s.name !== entry.name)].slice(0, 12);
  try {
    localStorage.setItem(SAVED_SLOTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function deleteCircuitSlot(id: string): SavedCircuitEntry[] {
  const next = loadSavedSlots().filter((s) => s.id !== id);
  try {
    localStorage.setItem(SAVED_SLOTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function detectViewportMode(): AppMode {
  if (typeof window === 'undefined') return 'laptop';
  return window.innerWidth < 820 ? 'mobile' : 'laptop';
}

export function loadSavedMode(): AppMode | null {
  try {
    const val = localStorage.getItem(MODE_STORAGE_KEY);
    if (val === 'laptop' || val === 'mobile') return val;
    return null;
  } catch {
    return null;
  }
}

export function saveMode(mode: AppMode): void {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
