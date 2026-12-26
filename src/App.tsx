import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cable,
  CheckSquare,
  Cpu,
  Eraser,
  FileCode2,
  FlipHorizontal2,
  FolderOpen,
  Hand,
  Layers,
  Maximize2,
  MousePointer2,
  Play,
  RotateCw,
  Save,
  SlidersHorizontal,
  Tag,
  Trash2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AppMode,
  CircuitComponent,
  CircuitDocument,
  ComponentType,
  EditorTool,
  SelectionItem,
  SimulationResult,
} from './types/circuit';
import {
  DEFAULT_NMOS_PARAMS,
  DEFAULT_PMOS_PARAMS,
  DEFAULT_PULSE_PARAMS,
  PRESET_LIST,
  createAnd2Preset,
} from './engine/presets';
import {
  compileNetlist,
  formatPulseString,
  formatSpiceNumber,
  parseSpiceNumber,
} from './engine/netlist';
import { runWithBestAdapter } from './engine/solver';
import {
  SavedCircuitEntry,
  deleteCircuitSlot,
  detectViewportMode,
  loadSavedMode,
  loadSavedSlots,
  loadWorkingCanvas,
  saveCircuitSlot,
  saveMode,
  saveWorkingCanvas,
} from './engine/storage';
import { mergeWireList, nextRotation } from './engine/geometry';
import { ModeSwitcher } from './components/ModeSwitcher';
import { SchematicCanvas } from './components/SchematicCanvas';
import { PropertyEditor } from './components/PropertyEditor';
import { WaveformViewer } from './components/WaveformViewer';
import { NetlistModal } from './components/NetlistModal';

const PALETTE_ITEMS: Array<{
  type: ComponentType;
  label: string;
  short: string;
  glyph: string;
  shortcut: string;
}> = [
  { type: 'PMOS', label: 'PMOS', short: 'PMOS', glyph: 'P', shortcut: 'P' },
  { type: 'NMOS', label: 'NMOS', short: 'NMOS', glyph: 'N', shortcut: 'N' },
  { type: 'V_DC', label: 'DC Source', short: 'DC', glyph: 'V=', shortcut: 'V' },
  { type: 'V_PULSE', label: 'PULSE Source', short: 'PULSE', glyph: '⎍', shortcut: 'I' },
  { type: 'GND', label: 'GND', short: 'GND', glyph: '⏚', shortcut: 'G' },
  { type: 'LABEL', label: 'Net Label', short: 'Label', glyph: 'A', shortcut: 'L' },
];

const WORKING_ID = 'working';

function makeNextName(components: CircuitComponent[], type: ComponentType): string {
  const prefix =
    type === 'NMOS' || type === 'PMOS'
      ? 'M'
      : type === 'V_DC' || type === 'V_PULSE'
        ? 'V'
        : type === 'GND'
          ? 'GND'
          : 'L';
  let idx = 1;
  const used = new Set(components.map((c) => c.name));
  while (used.has(`${prefix}${idx}`)) idx++;
  return `${prefix}${idx}`;
}

export default function App() {
  const [suggestedMode, setSuggestedMode] = useState<AppMode>(() => detectViewportMode());
  const [mode, setMode] = useState<AppMode>(() => loadSavedMode() ?? detectViewportMode());

  // Independent canvas store: "Working Canvas" stays preserved when viewing/editing presets
  const [canvasDocs, setCanvasDocs] = useState<Record<string, CircuitDocument>>(() => ({
    [WORKING_ID]: loadWorkingCanvas() ?? { ...createAnd2Preset(), name: 'Working Canvas' },
  }));
  const [activeCanvasId, setActiveCanvasId] = useState<string>(WORKING_ID);

  const circuit = canvasDocs[activeCanvasId] ?? canvasDocs[WORKING_ID];
  const isWorkingCanvas = activeCanvasId === WORKING_ID;

  const canvasDocsRef = useRef(canvasDocs);
  canvasDocsRef.current = canvasDocs;

  const setActiveCircuit = useCallback(
    (
      updater: (prev: CircuitDocument) => CircuitDocument,
      options?: { recordHistory?: boolean }
    ) => {
      const recordHistory = options?.recordHistory ?? true;
      const current = canvasDocsRef.current[activeCanvasId] ?? canvasDocsRef.current[WORKING_ID];
      const next = updater(current);
      if (next === current) return;
      if (recordHistory) {
        const stack = historyRef.current[activeCanvasId] ?? [];
        stack.push(current);
        if (stack.length > 50) stack.shift();
        historyRef.current[activeCanvasId] = stack;
      }
      const nextMap = { ...canvasDocsRef.current, [activeCanvasId]: next };
      canvasDocsRef.current = nextMap;
      setCanvasDocs(nextMap);
    },
    [activeCanvasId]
  );

  const [tool, setTool] = useState<EditorTool>('select');
  const [selectedItems, setSelectedItems] = useState<SelectionItem[]>([]);
  const [fitTrigger, setFitTrigger] = useState(1);
  const [zoomAction, setZoomAction] = useState<{ delta: number; seq: number } | null>(null);

  const [tranStopDraft, setTranStopDraft] = useState(() =>
    formatSpiceNumber(circuit.tran.tStop)
  );
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [visibleNets, setVisibleNets] = useState<string[]>([]);
  const [simRunning, setSimRunning] = useState(false);

  const [showNetlist, setShowNetlist] = useState(false);
  const [showSaves, setShowSaves] = useState(false);
  const [savedSlots, setSavedSlots] = useState<SavedCircuitEntry[]>(() => loadSavedSlots());
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const seqRef = useRef(1);
  const historyRef = useRef<Record<string, CircuitDocument[]>>({});

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 1900);
  }, []);

  const pushHistorySnapshot = useCallback(() => {
    const current = canvasDocsRef.current[activeCanvasId] ?? canvasDocsRef.current[WORKING_ID];
    const stack = historyRef.current[activeCanvasId] ?? [];
    stack.push(current);
    if (stack.length > 50) stack.shift();
    historyRef.current[activeCanvasId] = stack;
  }, [activeCanvasId]);

  const handleUndo = useCallback(() => {
    const stack = historyRef.current[activeCanvasId];
    if (!stack || stack.length === 0) return;
    const prevDoc = stack.pop()!;
    const nextMap = { ...canvasDocsRef.current, [activeCanvasId]: prevDoc };
    canvasDocsRef.current = nextMap;
    setCanvasDocs(nextMap);
    setSelectedItems([]);
    showToast('Undid last change');
  }, [activeCanvasId, showToast]);

  // Track viewport width to keep auto-suggestion fresh
  useEffect(() => {
    const onResize = () => setSuggestedMode(detectViewportMode());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Always persist Working Canvas separately to localStorage
  useEffect(() => {
    const workingDoc = canvasDocs[WORKING_ID];
    if (!workingDoc) return;
    const t = window.setTimeout(() => {
      saveWorkingCanvas(workingDoc);
    }, 250);
    return () => window.clearTimeout(t);
  }, [canvasDocs]);

  // Compile live netlist whenever active circuit changes
  const netlist = useMemo(() => compileNetlist(circuit), [circuit]);

  const selectedCompIds = useMemo(
    () => new Set(selectedItems.filter((i) => i.kind === 'component').map((i) => i.id)),
    [selectedItems]
  );
  const selectedWireIds = useMemo(
    () => new Set(selectedItems.filter((i) => i.kind === 'wire').map((i) => i.id)),
    [selectedItems]
  );

  const selectedComponent = useMemo(() => {
    if (selectedItems.length !== 1 || selectedItems[0].kind !== 'component') return null;
    return circuit.components.find((c) => c.id === selectedItems[0].id) ?? null;
  }, [circuit.components, selectedItems]);

  const selectedWireId =
    selectedItems.length === 1 && selectedItems[0].kind === 'wire'
      ? selectedItems[0].id
      : null;

  const handleToggleSelectItem = useCallback((item: SelectionItem) => {
    setSelectedItems((prev) => {
      const exists = prev.some((i) => i.kind === item.kind && i.id === item.id);
      if (exists) {
        return prev.filter((i) => !(i.kind === item.kind && i.id === item.id));
      }
      return [...prev, item];
    });
  }, []);

  const handleModeChange = (next: AppMode) => {
    setMode(next);
    saveMode(next);
    setMobileSheetOpen(false);
    setTimeout(() => setFitTrigger((v) => v + 1), 60);
  };

  // Switch between Working Canvas and any preset canvas without losing Working Canvas work
  const handleSwitchCanvas = useCallback(
    (targetId: string) => {
      if (targetId === activeCanvasId) return;

      if (targetId === WORKING_ID) {
        const wDoc = canvasDocs[WORKING_ID];
        setActiveCanvasId(WORKING_ID);
        setTranStopDraft(formatSpiceNumber(wDoc.tran.tStop));
        setSelectedItems([]);
        setSimResult(null);
        setVisibleNets([]);
        setTool('select');
        setMobileSheetOpen(false);
        setFitTrigger((v) => v + 1);
        showToast('Returned to Working Canvas');
        return;
      }

      const preset = PRESET_LIST.find((p) => p.id === targetId);
      if (!preset) return;

      const nextDoc = canvasDocs[targetId] ?? preset.factory();
      setCanvasDocs((prev) => (prev[targetId] ? prev : { ...prev, [targetId]: nextDoc }));
      setActiveCanvasId(targetId);
      setTranStopDraft(formatSpiceNumber(nextDoc.tran.tStop));
      setSelectedItems([]);
      setSimResult(null);
      setVisibleNets([]);
      setTool('select');
      setMobileSheetOpen(false);
      setFitTrigger((v) => v + 1);
      showToast(`Viewing ${nextDoc.name} · Working Canvas saved`);
    },
    [activeCanvasId, canvasDocs, showToast]
  );

  const handlePlaceComponent = useCallback(
    (type: ComponentType, x: number, y: number) => {
      const id = `c_${Date.now()}_${seqRef.current++}`;
      const name = makeNextName(circuit.components, type);
      const base: CircuitComponent = { id, type, name, x, y, rotation: 0 };
      if (type === 'NMOS') base.mos = { ...DEFAULT_NMOS_PARAMS };
      if (type === 'PMOS') base.mos = { ...DEFAULT_PMOS_PARAMS };
      if (type === 'V_DC') base.dcVoltage = 5;
      if (type === 'V_PULSE') {
        base.pulse = { ...DEFAULT_PULSE_PARAMS };
        base.pulseText = formatPulseString(DEFAULT_PULSE_PARAMS);
      }
      if (type === 'LABEL') {
        const defaultLabels = ['Va', 'Vb', 'Y_OUT', 'CLK', 'VDD'];
        const existing = new Set(
          circuit.components
            .filter((c) => c.type === 'LABEL')
            .map((c) => (c.label ?? '').toLowerCase())
        );
        const pick =
          defaultLabels.find((l) => !existing.has(l.toLowerCase())) ??
          `N${existing.size + 1}`;
        base.label = pick;
      }

      setActiveCircuit((prev) => ({
        ...prev,
        components: [...prev.components, base],
      }));
      setSelectedItems([{ kind: 'component', id }]);
      if (mode === 'mobile') {
        setTool('select');
      }
    },
    [circuit.components, mode, setActiveCircuit]
  );

  const handleMoveComponents = useCallback(
    (updates: Array<{ id: string; x: number; y: number }>) => {
      const lookup = new Map(updates.map((u) => [u.id, u]));
      setActiveCircuit(
        (prev) => ({
          ...prev,
          components: prev.components.map((c) => {
            const u = lookup.get(c.id);
            if (!u || (c.x === u.x && c.y === u.y)) return c;
            return { ...c, x: u.x, y: u.y };
          }),
        }),
        { recordHistory: false }
      );
    },
    [setActiveCircuit]
  );

  const handleUpdateComponent = useCallback(
    (id: string, patch: Partial<CircuitComponent>) => {
      setActiveCircuit((prev) => ({
        ...prev,
        components: prev.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [setActiveCircuit]
  );

  const handleRotateSelected = useCallback(() => {
    if (selectedCompIds.size === 0) return;
    setActiveCircuit((prev) => ({
      ...prev,
      components: prev.components.map((c) =>
        selectedCompIds.has(c.id) ? { ...c, rotation: nextRotation(c.rotation) } : c
      ),
    }));
  }, [selectedCompIds, setActiveCircuit]);

  const handleMirrorSelected = useCallback(() => {
    if (selectedCompIds.size === 0) return;
    setActiveCircuit((prev) => ({
      ...prev,
      components: prev.components.map((c) =>
        selectedCompIds.has(c.id) && c.type !== 'GND'
          ? { ...c, mirrorX: !c.mirrorX }
          : c
      ),
    }));
  }, [selectedCompIds, setActiveCircuit]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedCompIds.size === 0) return;
    const newIds: string[] = [];
    setActiveCircuit((prev) => {
      const nextComps = [...prev.components];
      for (const orig of prev.components) {
        if (!selectedCompIds.has(orig.id)) continue;
        const copy: CircuitComponent = {
          ...orig,
          id: `c_${Date.now()}_${seqRef.current++}`,
          name: makeNextName(nextComps, orig.type),
          x: orig.x + 40,
          y: orig.y + 40,
          mos: orig.mos ? { ...orig.mos } : undefined,
          pulse: orig.pulse ? { ...orig.pulse } : undefined,
        };
        nextComps.push(copy);
        newIds.push(copy.id);
      }
      return { ...prev, components: nextComps };
    });
    if (newIds.length > 0) {
      setSelectedItems(newIds.map((id) => ({ kind: 'component', id })));
      if (newIds.length > 1) showToast(`Duplicated ${newIds.length} items`);
    }
  }, [selectedCompIds, setActiveCircuit, showToast]);

  const handleDeleteSelection = useCallback(() => {
    if (selectedItems.length === 0) return;
    setActiveCircuit((prev) => ({
      ...prev,
      components: prev.components.filter((c) => !selectedCompIds.has(c.id)),
      wires: prev.wires.filter((w) => !selectedWireIds.has(w.id)),
    }));
    const count = selectedItems.length;
    setSelectedItems([]);
    setMobileSheetOpen(false);
    if (count > 1) showToast(`Deleted ${count} items`);
  }, [selectedItems.length, selectedCompIds, selectedWireIds, setActiveCircuit, showToast]);

  const handleAddWireSegments = useCallback(
    (segs: Array<{ x1: number; y1: number; x2: number; y2: number }>) => {
      setActiveCircuit((prev) => {
        const added = segs.map((s) => ({
          id: `w_${Date.now()}_${seqRef.current++}`,
          ...s,
        }));
        return {
          ...prev,
          wires: mergeWireList([...prev.wires, ...added]),
        };
      });
    },
    [setActiveCircuit]
  );

  const handleSimulate = useCallback(async () => {
    const tStopVal = Math.max(1e-11, parseSpiceNumber(tranStopDraft, circuit.tran.tStop));
    const tran = {
      tStart: 0,
      tStop: tStopVal,
      tStep: tStopVal / 400,
    };
    setSimRunning(true);
    try {
      const compiled = compileNetlist({ ...circuit, tran });
      const res = await runWithBestAdapter({ ...circuit, tran }, compiled, tran);
      setActiveCircuit((prev) => ({ ...prev, tran }), { recordHistory: false });
      setSimResult(res);
      setVisibleNets((prev) => {
        const validPrev = prev.filter((n) => res.nodeVoltages[n]);
        if (validPrev.length > 0 && res.traces.every((t) => prev.includes(t.netName))) {
          return validPrev;
        }
        return res.traces.map((t) => t.netName);
      });
    } finally {
      setSimRunning(false);
    }
  }, [circuit, tranStopDraft, setActiveCircuit]);

  const isCanvasEmpty = circuit.components.length === 0 && circuit.wires.length === 0;

  const handleClearCanvas = useCallback(() => {
    if (isCanvasEmpty) return;
    if (!window.confirm(`Clear everything on "${circuit.name}"?`)) return;
    setActiveCircuit((prev) => ({
      ...prev,
      components: [],
      wires: [],
      defaultTraces: [],
    }));
    setSelectedItems([]);
    setSimResult(null);
    setVisibleNets([]);
    setTool('select');
    setMobileSheetOpen(false);
    showToast(`${circuit.name} cleared`);
  }, [isCanvasEmpty, circuit.name, setActiveCircuit, showToast]);

  const handleSaveSlot = () => {
    const next = saveCircuitSlot(circuit);
    setSavedSlots(next);
    showToast(`Saved "${circuit.name}" to browser`);
  };

  const handleToggleNet = (net: string) => {
    setVisibleNets((prev) =>
      prev.includes(net) ? prev.filter((n) => n !== net) : [...prev, net]
    );
  };

  // Keyboard shortcuts: P/N/V/I/G/L place, W wire, R rotate, M mirror, D/Del delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'c') {
        const hasTextSelection = Boolean(window.getSelection()?.toString());
        if (!hasTextSelection && selectedCompIds.size > 0) {
          e.preventDefault();
          handleDuplicateSelected();
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveWorkingCanvas(canvasDocs[WORKING_ID]);
        showToast('Working Canvas saved to localStorage');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSimulate();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      switch (key) {
        case 'p':
          setTool('place:PMOS');
          break;
        case 'n':
          setTool('place:NMOS');
          break;
        case 'v':
          setTool('place:V_DC');
          break;
        case 'i':
          setTool('place:V_PULSE');
          break;
        case 'g':
          setTool('place:GND');
          break;
        case 'l':
          setTool('place:LABEL');
          break;
        case 'w':
          setTool((t) => (t === 'wire' ? 'select' : 'wire'));
          break;
        case 'r':
          if (selectedCompIds.size > 0) handleRotateSelected();
          break;
        case 'm':
          if (selectedCompIds.size > 0) handleMirrorSelected();
          break;
        case 'd':
        case 'delete':
        case 'backspace':
          if (selectedItems.length > 0) {
            e.preventDefault();
            handleDeleteSelection();
          }
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canvasDocs,
    selectedItems.length,
    selectedCompIds.size,
    handleUndo,
    handleDuplicateSelected,
    handleRotateSelected,
    handleMirrorSelected,
    handleDeleteSelection,
    handleSimulate,
    showToast,
  ]);

  const bumpZoom = (delta: number) => {
    setZoomAction({ delta, seq: seqRef.current++ });
  };

  return (
    <div className={`app-shell mode-${mode}`}>
      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <Cpu size={18} className="brand-icon" />
            <span className="brand-name">CMOS Lab</span>
          </div>
          <ModeSwitcher
            mode={mode}
            suggestedMode={suggestedMode}
            onChange={handleModeChange}
          />
          <button
            type="button"
            className={`canvas-tab-btn ${isWorkingCanvas ? 'active' : ''}`}
            onClick={() => handleSwitchCanvas(WORKING_ID)}
            title="Your Working Canvas (preserved when switching to presets)"
          >
            <Layers size={13} />
            <span>{mode === 'mobile' ? 'Working' : 'Working Canvas'}</span>
            {!isWorkingCanvas && <span className="canvas-saved-dot" title="Your work is preserved" />}
          </button>
        </div>

        {mode === 'laptop' ? (
          <div className="topbar-right">
            <select
              className="preset-select"
              value={isWorkingCanvas ? '' : activeCanvasId}
              aria-label="Open another canvas"
              onChange={(e) => {
                if (e.target.value) handleSwitchCanvas(e.target.value);
              }}
            >
              <option value="">Open Preset…</option>
              {PRESET_LIST.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>

            <button
              type="button"
              className="bar-btn"
              onClick={() => setShowSaves((v) => !v)}
              title="Saved circuits (localStorage)"
            >
              <FolderOpen size={14} /> Saves
            </button>
            <button
              type="button"
              className="bar-btn"
              onClick={handleSaveSlot}
              title="Save to localStorage"
            >
              <Save size={14} /> Save
            </button>
            <button
              type="button"
              className="bar-btn"
              onClick={() => setShowNetlist(true)}
              title="SPICE Netlist / JSON Export"
            >
              <FileCode2 size={14} /> Netlist
            </button>
            <button
              type="button"
              className="bar-btn danger-subtle"
              onClick={handleClearCanvas}
              disabled={isCanvasEmpty}
              title="Clear everything on the canvas"
            >
              <Eraser size={14} /> Clear
            </button>

            <div className="tran-box" title="Transient stop time (.tran 0 <tStop>)">
              <span className="tran-prefix">.tran 0</span>
              <input
                type="text"
                value={tranStopDraft}
                onChange={(e) => setTranStopDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSimulate();
                }}
                aria-label="Transient stop time"
              />
            </div>

            <button
              type="button"
              className="sim-btn"
              onClick={handleSimulate}
              disabled={simRunning}
            >
              <Play size={14} fill="currentColor" />
              <span>{simRunning ? 'Running…' : 'Simulate'}</span>
            </button>
          </div>
        ) : (
          <div className="topbar-right mobile-top-actions">
            <select
              className="preset-select compact"
              value={isWorkingCanvas ? '' : activeCanvasId}
              aria-label="Open Preset"
              onChange={(e) => {
                if (e.target.value) handleSwitchCanvas(e.target.value);
              }}
            >
              <option value="">Presets</option>
              {PRESET_LIST.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowSaves((v) => !v)}
              aria-label="Saves"
            >
              <FolderOpen size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowNetlist(true)}
              aria-label="Netlist"
            >
              <FileCode2 size={16} />
            </button>
            <button
              type="button"
              className="icon-btn danger-subtle"
              onClick={handleClearCanvas}
              disabled={isCanvasEmpty}
              aria-label="Clear canvas"
              title="Clear canvas"
            >
              <Eraser size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setFitTrigger((v) => v + 1)}
              aria-label="Fit schematic"
            >
              <Maximize2 size={16} />
            </button>
          </div>
        )}
      </header>

      {/* Save/Load Popover */}
      {showSaves && (
        <div className="saves-popover">
          <div className="saves-header">
            <span>Saved Circuits (localStorage)</span>
            <button type="button" className="action-btn primary" onClick={handleSaveSlot}>
              <Save size={13} /> Save Current
            </button>
          </div>
          {isWorkingCanvas ? (
            <div className="field-note" style={{ marginBottom: 8 }}>
              Editing <strong>Working Canvas</strong> (auto-saved &amp; preserved when viewing presets).
            </div>
          ) : (
            <label className="field-row" style={{ marginBottom: 8 }}>
              <span>Canvas</span>
              <input
                type="text"
                value={circuit.name}
                onChange={(e) => setActiveCircuit((prev) => ({ ...prev, name: e.target.value }))}
              />
            </label>
          )}
          {savedSlots.length === 0 ? (
            <p className="inspector-hint">No saved slots yet. Working Canvas auto-saves automatically.</p>
          ) : (
            <div className="saves-list">
              {savedSlots.map((slot) => (
                <div key={slot.id} className="saves-row">
                  <button
                    type="button"
                    className="saves-load-btn"
                    onClick={() => {
                      const doc = { ...slot.circuit, name: 'Working Canvas' };
                      setCanvasDocs((prev) => ({ ...prev, [WORKING_ID]: doc }));
                      setActiveCanvasId(WORKING_ID);
                      setTranStopDraft(formatSpiceNumber(doc.tran.tStop));
                      setSelectedItems([]);
                      setShowSaves(false);
                      setFitTrigger((v) => v + 1);
                      showToast(`Loaded "${slot.name}" into Working Canvas`);
                    }}
                  >
                    <strong>{slot.name}</strong>
                    <small>{new Date(slot.updatedAt).toLocaleString()}</small>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setSavedSlots(deleteCircuitSlot(slot.id))}
                    aria-label="Delete saved circuit"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Workspace */}
      <div className="workspace">
        {/* Laptop Left Palette */}
        {mode === 'laptop' && (
          <aside className="laptop-palette">
            <div className="palette-section">
              <div className="palette-heading">Tools</div>
              <button
                type="button"
                className={`palette-btn ${tool === 'select' ? 'active' : ''}`}
                onClick={() => setTool('select')}
              >
                <MousePointer2 size={15} /> Select
              </button>
              <button
                type="button"
                className={`palette-btn ${tool === 'multi-select' ? 'active' : ''}`}
                onClick={() => setTool(tool === 'multi-select' ? 'select' : 'multi-select')}
                title="Click multiple items to rotate (R), mirror (M), or delete (D) them together"
              >
                <CheckSquare size={15} /> Select Together
              </button>
              <button
                type="button"
                className={`palette-btn ${tool === 'wire' ? 'active' : ''}`}
                onClick={() => setTool(tool === 'wire' ? 'select' : 'wire')}
              >
                <Cable size={15} /> Wire <kbd>W</kbd>
              </button>
              <button
                type="button"
                className={`palette-btn ${tool === 'pan' ? 'active' : ''}`}
                onClick={() => setTool(tool === 'pan' ? 'select' : 'pan')}
              >
                <Hand size={15} /> Pan
              </button>
            </div>

            <div className="palette-section">
              <div className="palette-heading">Components</div>
              <div className="palette-hint">Drag, click, or press key</div>
              {PALETTE_ITEMS.map((item) => {
                const placeTool: EditorTool = `place:${item.type}`;
                return (
                  <button
                    key={item.type}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-cmos-component', item.type);
                    }}
                    className={`palette-btn comp ${tool === placeTool ? 'active' : ''}`}
                    onClick={() => setTool(tool === placeTool ? 'select' : placeTool)}
                  >
                    <span className={`comp-glyph glyph-${item.type.toLowerCase()}`}>
                      {item.type === 'LABEL' ? (
                        <Tag size={12} />
                      ) : item.type === 'V_DC' ? (
                        <Zap size={12} />
                      ) : (
                        item.glyph
                      )}
                    </span>
                    <span>{item.label}</span>
                    <kbd>{item.shortcut}</kbd>
                  </button>
                );
              })}
            </div>

            <div className="palette-section palette-bottom">
              <div className="palette-heading">View</div>
              <div className="zoom-row">
                <button type="button" className="icon-btn" onClick={() => bumpZoom(1)} title="Zoom in">
                  <ZoomIn size={15} />
                </button>
                <button type="button" className="icon-btn" onClick={() => bumpZoom(-1)} title="Zoom out">
                  <ZoomOut size={15} />
                </button>
                <button type="button" className="icon-btn" onClick={() => setFitTrigger((v) => v + 1)} title="Fit to view">
                  <Maximize2 size={15} />
                </button>
              </div>
              <div className="model-badge">LEVEL=1 Generic CMOS</div>
            </div>
          </aside>
        )}

        {/* Center Canvas + Waveform Split */}
        <main className="canvas-column">
          <SchematicCanvas
            mode={mode}
            components={circuit.components}
            wires={circuit.wires}
            tool={tool}
            selectedItems={selectedItems}
            onSelectItems={(items) => {
              setSelectedItems(items);
              if (items.length === 0) setMobileSheetOpen(false);
            }}
            onToggleSelectItem={handleToggleSelectItem}
            onDragStart={pushHistorySnapshot}
            onMoveComponents={handleMoveComponents}
            onPlaceComponent={handlePlaceComponent}
            onAddWireSegments={handleAddWireSegments}
            onToolChange={setTool}
            fitTrigger={fitTrigger}
            zoomAction={zoomAction}
          />

          {/* Subtle badge showing which canvas is currently open */}
          <div className="viewing-badge">
            {isWorkingCanvas ? 'Working Canvas' : `${circuit.name} (Working Canvas saved)`}
          </div>

          {/* Mobile floating selection action strip */}
          {mode === 'mobile' && selectedItems.length > 0 && !mobileSheetOpen && (
            <div className="mobile-sel-bar">
              <span className="mobile-sel-name">
                {selectedItems.length > 1
                  ? `${selectedItems.length} selected`
                  : selectedComponent
                    ? selectedComponent.name
                    : 'Wire'}
              </span>
              {selectedCompIds.size > 0 && (
                <>
                  <button type="button" className="m-sel-btn" onClick={handleRotateSelected}>
                    <RotateCw size={14} /> Rotate
                  </button>
                  <button type="button" className="m-sel-btn" onClick={handleMirrorSelected}>
                    <FlipHorizontal2 size={14} /> Mirror
                  </button>
                </>
              )}
              {selectedItems.length === 1 && (
                <button type="button" className="m-sel-btn" onClick={() => setMobileSheetOpen(true)}>
                  <SlidersHorizontal size={14} /> Edit
                </button>
              )}
              <button type="button" className="m-sel-btn danger" onClick={handleDeleteSelection}>
                <Trash2 size={14} />
              </button>
            </div>
          )}

          {/* Stacked Waveforms (both modes) */}
          {simResult && (
            <WaveformViewer
              result={simResult}
              visibleNets={visibleNets}
              onToggleNet={handleToggleNet}
              onClose={() => setSimResult(null)}
              compact={mode === 'mobile'}
            />
          )}
        </main>

        {/* Laptop Right Property Inspector */}
        {mode === 'laptop' && (
          <aside className="laptop-inspector">
            <div className="palette-heading">Properties</div>
            <PropertyEditor
              component={selectedComponent}
              selectedWireId={selectedWireId}
              selectedCount={selectedItems.length}
              selectedCompCount={selectedCompIds.size}
              selectedWireCount={selectedWireIds.size}
              onUpdate={handleUpdateComponent}
              onRotateSelected={handleRotateSelected}
              onMirrorSelected={handleMirrorSelected}
              onDuplicateSelected={handleDuplicateSelected}
              onDelete={handleDeleteSelection}
              onClearSelection={() => setSelectedItems([])}
            />
            <div className="inspector-meta">
              <div className="meta-row">
                <span>Canvas</span>
                <strong>{isWorkingCanvas ? 'Working Canvas' : circuit.name}</strong>
              </div>
              <div className="meta-row">
                <span>Devices</span>
                <span>{netlist.mosfets.length} MOS · {netlist.voltageSources.length} V</span>
              </div>
              <div className="meta-row">
                <span>Nodes</span>
                <span>{netlist.nodes.length}</span>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Touch-First Component & Action Bar */}
      {mode === 'mobile' && (
        <nav className="mobile-bottom-bar" aria-label="Mobile schematic controls">
          <div className="mobile-primary-row">
            <button
              type="button"
              className={`m-action-btn ${tool === 'select' ? 'active' : ''}`}
              onClick={() => setTool('select')}
            >
              <MousePointer2 size={14} />
              <span>Select</span>
            </button>
            <button
              type="button"
              className={`m-action-btn ${tool === 'multi-select' ? 'active' : ''}`}
              onClick={() => setTool(tool === 'multi-select' ? 'select' : 'multi-select')}
              title="Select multiple items together"
            >
              <CheckSquare size={14} />
              <span>Multi</span>
            </button>
            <button
              type="button"
              className={`m-action-btn wire ${tool === 'wire' ? 'active' : ''}`}
              onClick={() => setTool(tool === 'wire' ? 'select' : 'wire')}
            >
              <Cable size={14} />
              <span>Wire</span>
            </button>
            <button
              type="button"
              className="m-sim-btn"
              onClick={handleSimulate}
              disabled={simRunning}
            >
              <Play size={14} fill="currentColor" />
              <span>{simRunning ? 'Run…' : 'Simulate'}</span>
            </button>
          </div>

          <div className="mobile-comp-scroll">
            {PALETTE_ITEMS.map((item) => {
              const placeTool: EditorTool = `place:${item.type}`;
              return (
                <button
                  key={item.type}
                  type="button"
                  className={`m-comp-chip ${tool === placeTool ? 'active' : ''}`}
                  onClick={() => setTool(tool === placeTool ? 'select' : placeTool)}
                >
                  <span className={`comp-glyph tiny glyph-${item.type.toLowerCase()}`}>
                    {item.type === 'LABEL' ? 'A' : item.type === 'V_DC' ? 'V=' : item.glyph}
                  </span>
                  <span>{item.short}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Mobile Bottom Sheet Property Editor */}
      {mode === 'mobile' && mobileSheetOpen && (
        <div className="modal-backdrop bottom" onClick={() => setMobileSheetOpen(false)}>
          <div className="mobile-sheet" onClick={(e) => e.stopPropagation()}>
            <PropertyEditor
              component={selectedComponent}
              selectedWireId={selectedWireId}
              selectedCount={selectedItems.length}
              selectedCompCount={selectedCompIds.size}
              selectedWireCount={selectedWireIds.size}
              onUpdate={handleUpdateComponent}
              onRotateSelected={handleRotateSelected}
              onMirrorSelected={handleMirrorSelected}
              onDuplicateSelected={handleDuplicateSelected}
              onDelete={handleDeleteSelection}
              onClearSelection={() => setSelectedItems([])}
              onClose={() => setMobileSheetOpen(false)}
              compact
            />
          </div>
        </div>
      )}

      {/* Netlist / JSON Modal */}
      {showNetlist && (
        <NetlistModal
          circuit={circuit}
          spiceText={netlist.spiceText}
          onImportJson={(doc) => {
            const workingDoc = { ...doc, name: 'Working Canvas' };
            setCanvasDocs((prev) => ({ ...prev, [WORKING_ID]: workingDoc }));
            setActiveCanvasId(WORKING_ID);
            setTranStopDraft(formatSpiceNumber(workingDoc.tran.tStop));
            setSelectedItems([]);
            setSimResult(null);
            setFitTrigger((v) => v + 1);
            showToast(`Imported "${doc.name}" into Working Canvas`);
          }}
          onClose={() => setShowNetlist(false)}
        />
      )}

      {toast && <div className="toast-pill">{toast}</div>}
    </div>
  );
}
