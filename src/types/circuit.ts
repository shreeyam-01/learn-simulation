export type ComponentType = 'NMOS' | 'PMOS' | 'V_DC' | 'V_PULSE' | 'GND' | 'LABEL';

export type Rotation = 0 | 90 | 180 | 270;

export type AppMode = 'laptop' | 'mobile';

export type EditorTool =
  | 'select'
  | 'multi-select'
  | 'wire'
  | 'pan'
  | 'place:NMOS'
  | 'place:PMOS'
  | 'place:V_DC'
  | 'place:V_PULSE'
  | 'place:GND'
  | 'place:LABEL';

export interface SelectionItem {
  kind: 'component' | 'wire';
  id: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface PinDef {
  id: string;
  label: string;
  x: number; // local coords (multiple of GRID)
  y: number;
}

export interface MosParams {
  w: number;      // channel width in meters (e.g. 2e-6 = 2u)
  l: number;      // channel length in meters (e.g. 0.5e-6 = 0.5u)
  vto: number;    // threshold voltage (V), positive for NMOS, negative for PMOS
  kp: number;     // transconductance parameter (A/V^2)
  lambda: number; // channel-length modulation (1/V)
  cg: number;     // lumped gate capacitance (F), optional override; derived from W*L if omitted
  cd: number;     // lumped drain-bulk capacitance (F)
}

export interface PulseParams {
  v1: number;     // initial voltage (V)
  v2: number;     // pulsed voltage (V)
  td: number;     // delay time (s)
  tr: number;     // rise time (s)
  tf: number;     // fall time (s)
  pw: number;     // pulse width (s)
  per: number;    // period (s)
}

export interface CircuitComponent {
  id: string;
  type: ComponentType;
  name: string;         // e.g. M1, V1, Va
  x: number;            // snapped grid coordinate
  y: number;
  rotation: Rotation;
  mirrorX?: boolean;
  // Type-specific parameters
  dcVoltage?: number;   // for V_DC
  pulse?: PulseParams;  // for V_PULSE
  pulseText?: string;   // raw SPICE string cache, e.g. "PULSE(0 5 25n 2n 2n 23n 50n)"
  mos?: MosParams;      // for NMOS / PMOS
  label?: string;       // for LABEL
}

export interface Wire {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TranSettings {
  tStop: number;   // seconds, e.g. 200e-9
  tStep: number;   // max/print step in seconds, e.g. 0.5e-9
  tStart: number;  // seconds, default 0
  relTol?: number;
}

export interface CircuitDocument {
  version: number;
  name: string;
  description?: string;
  components: CircuitComponent[];
  wires: Wire[];
  tran: TranSettings;
  defaultTraces?: string[]; // lowercase net names to plot automatically
}

export interface ResolvedPin {
  componentId: string;
  componentName: string;
  pinId: string;
  pinLabel: string;
  x: number;
  y: number;
}

export interface CompiledNetlist {
  spiceText: string;
  nodes: string[];                 // canonical lowercase node names (excluding '0')
  displayNames: Record<string, string>; // lowercase -> pretty display name
  pinToNode: Map<string, string>;  // `${compId}:${pinId}` -> node name ('0' or canonical)
  wireToNode: Map<string, string>; // wireId -> node name
  voltageSources: Array<{
    id: string;
    name: string;
    pos: string;
    neg: string;
    kind: 'DC' | 'PULSE';
    dcVoltage: number;
    pulse?: PulseParams;
  }>;
  mosfets: Array<{
    id: string;
    name: string;
    polarity: 'NMOS' | 'PMOS';
    d: string;
    g: string;
    s: string;
    params: MosParams;
  }>;
  hasGround: boolean;
  warnings: string[];
}

export interface WaveformTrace {
  id: string;         // e.g. "v(va)"
  netName: string;    // e.g. "va"
  label: string;      // e.g. "V(va)"
  color: string;
  values: number[];   // voltage at each time point
  min: number;
  max: number;
}

export interface SimulationResult {
  engine: string;
  elapsedMs: number;
  times: number[];                 // seconds
  nodeVoltages: Record<string, number[]>; // lowercase node -> array of voltages
  displayNames: Record<string, string>;
  traces: WaveformTrace[];
  warnings: string[];
  converged: boolean;
  steps: number;
  error?: string;
}

export interface SimulatorAdapter {
  id: string;
  name: string;
  description: string;
  isAvailable(): boolean;
  run(
    circuit: CircuitDocument,
    netlist: CompiledNetlist,
    tran: TranSettings
  ): Promise<SimulationResult>;
}
