import { CircuitDocument, MosParams, PulseParams } from '../types/circuit';

/**
 * Built-in generic LEVEL=1 CMOS MOSFET parameters (textbook/academic values).
 * No proprietary foundry PDK files or external model libraries are used.
 */
export const DEFAULT_NMOS_PARAMS: MosParams = {
  w: 2e-6,
  l: 0.5e-6,
  vto: 0.7,
  kp: 110e-6,
  lambda: 0.04,
  cg: 12e-15,
  cd: 10e-15,
};

export const DEFAULT_PMOS_PARAMS: MosParams = {
  w: 4e-6,
  l: 0.5e-6,
  vto: -0.7,
  kp: 50e-6,
  lambda: 0.05,
  cg: 18e-15,
  cd: 12e-15,
};

export const DEFAULT_PULSE_PARAMS: PulseParams = {
  v1: 0,
  v2: 5,
  td: 20e-9,
  tr: 2e-9,
  tf: 2e-9,
  pw: 48e-9,
  per: 100e-9,
};

const nmos = (): MosParams => ({ ...DEFAULT_NMOS_PARAMS });
const pmos = (): MosParams => ({ ...DEFAULT_PMOS_PARAMS });

export function createAnd2Preset(): CircuitDocument {
  return {
    version: 1,
    name: 'CMOS 2-Input AND Gate',
    description: 'Generic LEVEL=1 CMOS NAND2 + Inverter producing Y_AND = Va · Vb',
    tran: { tStart: 0, tStop: 200e-9, tStep: 0.5e-9 },
    defaultTraces: ['va', 'vb', 'y_and'],
    components: [
      // Power supply & input sources (left strip)
      { id: 'vdd_src', type: 'V_DC', name: 'Vdd', x: 80, y: 160, rotation: 0, dcVoltage: 5 },
      { id: 'lbl_vdd_src', type: 'LABEL', name: 'L1', x: 80, y: 120, rotation: 0, label: 'VDD' },
      { id: 'gnd_vdd', type: 'GND', name: 'GND1', x: 80, y: 220, rotation: 0 },

      {
        id: 'va_src',
        type: 'V_PULSE',
        name: 'V1',
        x: 80,
        y: 320,
        rotation: 0,
        pulse: { v1: 0, v2: 5, td: 25e-9, tr: 2e-9, tf: 2e-9, pw: 23e-9, per: 50e-9 },
        pulseText: 'PULSE(0 5 25n 2n 2n 23n 50n)',
      },
      { id: 'lbl_va_src', type: 'LABEL', name: 'L2', x: 80, y: 280, rotation: 0, label: 'Va' },
      { id: 'gnd_va', type: 'GND', name: 'GND2', x: 80, y: 380, rotation: 0 },

      {
        id: 'vb_src',
        type: 'V_PULSE',
        name: 'V2',
        x: 180,
        y: 320,
        rotation: 0,
        pulse: { v1: 0, v2: 5, td: 50e-9, tr: 2e-9, tf: 2e-9, pw: 48e-9, per: 100e-9 },
        pulseText: 'PULSE(0 5 50n 2n 2n 48n 100n)',
      },
      { id: 'lbl_vb_src', type: 'LABEL', name: 'L3', x: 180, y: 280, rotation: 0, label: 'Vb' },
      { id: 'gnd_vb', type: 'GND', name: 'GND3', x: 180, y: 380, rotation: 0 },

      // NAND2 Stage: Parallel PMOS pull-up
      { id: 'mp1', type: 'PMOS', name: 'M1', x: 380, y: 160, rotation: 0, mos: pmos() },
      { id: 'lbl_va_mp1', type: 'LABEL', name: 'L4', x: 320, y: 160, rotation: 180, label: 'Va' },

      { id: 'mp2', type: 'PMOS', name: 'M2', x: 500, y: 160, rotation: 0, mos: pmos() },
      { id: 'lbl_vb_mp2', type: 'LABEL', name: 'L5', x: 440, y: 160, rotation: 180, label: 'Vb' },

      // NAND2 Stage: Series NMOS pull-down
      { id: 'mn1', type: 'NMOS', name: 'M3', x: 440, y: 280, rotation: 0, mos: nmos() },
      { id: 'lbl_va_mn1', type: 'LABEL', name: 'L6', x: 380, y: 280, rotation: 180, label: 'Va' },

      { id: 'mn2', type: 'NMOS', name: 'M4', x: 440, y: 380, rotation: 0, mos: nmos() },
      { id: 'lbl_vb_mn2', type: 'LABEL', name: 'L7', x: 380, y: 380, rotation: 180, label: 'Vb' },

      // Inverter Stage: NAND -> Y_AND
      { id: 'mp3', type: 'PMOS', name: 'M5', x: 660, y: 160, rotation: 0, mos: pmos() },
      { id: 'mn3', type: 'NMOS', name: 'M6', x: 660, y: 340, rotation: 0, mos: nmos() },

      // Rail labels & GND & Output
      { id: 'lbl_vdd_rail', type: 'LABEL', name: 'L8', x: 400, y: 100, rotation: 0, label: 'VDD' },
      { id: 'lbl_nand', type: 'LABEL', name: 'L9', x: 560, y: 220, rotation: 0, label: 'n_nand' },
      { id: 'lbl_out', type: 'LABEL', name: 'L10', x: 740, y: 260, rotation: 0, label: 'Y_AND' },
      { id: 'gnd_core', type: 'GND', name: 'GND4', x: 560, y: 440, rotation: 0 },
    ],
    wires: [
      // Source grounds
      { id: 'w1', x1: 80, y1: 200, x2: 80, y2: 220 },
      { id: 'w2', x1: 80, y1: 360, x2: 80, y2: 380 },
      { id: 'w3', x1: 180, y1: 360, x2: 180, y2: 380 },

      // Gate stubs
      { id: 'w4', x1: 320, y1: 160, x2: 340, y2: 160 },
      { id: 'w5', x1: 440, y1: 160, x2: 460, y2: 160 },
      { id: 'w6', x1: 380, y1: 280, x2: 400, y2: 280 },
      { id: 'w7', x1: 380, y1: 380, x2: 400, y2: 380 },

      // VDD rail
      { id: 'w8', x1: 400, y1: 120, x2: 400, y2: 100 },
      { id: 'w9', x1: 400, y1: 100, x2: 520, y2: 100 },
      { id: 'w10', x1: 520, y1: 100, x2: 680, y2: 100 },
      { id: 'w11', x1: 520, y1: 100, x2: 520, y2: 120 },
      { id: 'w12', x1: 680, y1: 100, x2: 680, y2: 120 },

      // NAND output bus (PMOS drains -> NMOS top drain -> Inverter gates)
      { id: 'w13', x1: 400, y1: 200, x2: 400, y2: 220 },
      { id: 'w14', x1: 400, y1: 220, x2: 460, y2: 220 },
      { id: 'w15', x1: 460, y1: 220, x2: 520, y2: 220 },
      { id: 'w16', x1: 520, y1: 200, x2: 520, y2: 220 },
      { id: 'w17', x1: 460, y1: 220, x2: 460, y2: 240 },
      { id: 'w18', x1: 520, y1: 220, x2: 620, y2: 220 },

      // Series NMOS middle node
      { id: 'w19', x1: 460, y1: 320, x2: 460, y2: 340 },

      // Inverter gates joined vertically
      { id: 'w20', x1: 620, y1: 160, x2: 620, y2: 220 },
      { id: 'w21', x1: 620, y1: 220, x2: 620, y2: 340 },

      // Inverter output Y_AND
      { id: 'w22', x1: 680, y1: 200, x2: 680, y2: 260 },
      { id: 'w23', x1: 680, y1: 260, x2: 680, y2: 300 },
      { id: 'w24', x1: 680, y1: 260, x2: 740, y2: 260 },

      // GND rail
      { id: 'w25', x1: 460, y1: 420, x2: 460, y2: 440 },
      { id: 'w26', x1: 460, y1: 440, x2: 560, y2: 440 },
      { id: 'w27', x1: 560, y1: 440, x2: 680, y2: 440 },
      { id: 'w28', x1: 680, y1: 380, x2: 680, y2: 440 },
    ],
  };
}

export function createInverterPreset(): CircuitDocument {
  return {
    version: 1,
    name: 'CMOS Inverter',
    description: 'Basic generic LEVEL=1 CMOS inverter (Y_NOT = ¬Vin)',
    tran: { tStart: 0, tStop: 200e-9, tStep: 0.5e-9 },
    defaultTraces: ['vin', 'y_not'],
    components: [
      { id: 'vdd', type: 'V_DC', name: 'Vdd', x: 100, y: 180, rotation: 0, dcVoltage: 5 },
      { id: 'lbl_vdd1', type: 'LABEL', name: 'L1', x: 100, y: 140, rotation: 0, label: 'VDD' },
      { id: 'gnd1', type: 'GND', name: 'GND1', x: 100, y: 240, rotation: 0 },

      {
        id: 'vin',
        type: 'V_PULSE',
        name: 'V1',
        x: 100,
        y: 340,
        rotation: 0,
        pulse: { v1: 0, v2: 5, td: 20e-9, tr: 2e-9, tf: 2e-9, pw: 48e-9, per: 100e-9 },
        pulseText: 'PULSE(0 5 20n 2n 2n 48n 100n)',
      },
      { id: 'lbl_vin1', type: 'LABEL', name: 'L2', x: 100, y: 300, rotation: 0, label: 'Vin' },
      { id: 'gnd2', type: 'GND', name: 'GND2', x: 100, y: 400, rotation: 0 },

      { id: 'mp1', type: 'PMOS', name: 'M1', x: 340, y: 180, rotation: 0, mos: pmos() },
      { id: 'mn1', type: 'NMOS', name: 'M2', x: 340, y: 340, rotation: 0, mos: nmos() },
      { id: 'lbl_vdd2', type: 'LABEL', name: 'L3', x: 360, y: 120, rotation: 0, label: 'VDD' },
      { id: 'lbl_vin2', type: 'LABEL', name: 'L4', x: 260, y: 260, rotation: 180, label: 'Vin' },
      { id: 'lbl_out', type: 'LABEL', name: 'L5', x: 440, y: 260, rotation: 0, label: 'Y_NOT' },
      { id: 'gnd3', type: 'GND', name: 'GND3', x: 360, y: 420, rotation: 0 },
    ],
    wires: [
      { id: 'w1', x1: 100, y1: 220, x2: 100, y2: 240 },
      { id: 'w2', x1: 100, y1: 380, x2: 100, y2: 400 },
      { id: 'w3', x1: 360, y1: 120, x2: 360, y2: 140 },
      { id: 'w4', x1: 300, y1: 180, x2: 300, y2: 260 },
      { id: 'w5', x1: 300, y1: 260, x2: 300, y2: 340 },
      { id: 'w6', x1: 260, y1: 260, x2: 300, y2: 260 },
      { id: 'w7', x1: 360, y1: 220, x2: 360, y2: 260 },
      { id: 'w8', x1: 360, y1: 260, x2: 360, y2: 300 },
      { id: 'w9', x1: 360, y1: 260, x2: 440, y2: 260 },
      { id: 'w10', x1: 360, y1: 380, x2: 360, y2: 420 },
    ],
  };
}

export function createNand2Preset(): CircuitDocument {
  return {
    version: 1,
    name: 'CMOS 2-Input NAND Gate',
    description: 'Generic LEVEL=1 CMOS NAND2 gate (Y_NAND = ¬(Va · Vb))',
    tran: { tStart: 0, tStop: 200e-9, tStep: 0.5e-9 },
    defaultTraces: ['va', 'vb', 'y_nand'],
    components: [
      { id: 'vdd', type: 'V_DC', name: 'Vdd', x: 80, y: 160, rotation: 0, dcVoltage: 5 },
      { id: 'lbl_vdd_src', type: 'LABEL', name: 'L1', x: 80, y: 120, rotation: 0, label: 'VDD' },
      { id: 'gnd1', type: 'GND', name: 'GND1', x: 80, y: 220, rotation: 0 },

      {
        id: 'va',
        type: 'V_PULSE',
        name: 'V1',
        x: 80,
        y: 320,
        rotation: 0,
        pulse: { v1: 0, v2: 5, td: 25e-9, tr: 2e-9, tf: 2e-9, pw: 23e-9, per: 50e-9 },
        pulseText: 'PULSE(0 5 25n 2n 2n 23n 50n)',
      },
      { id: 'lbl_va_src', type: 'LABEL', name: 'L2', x: 80, y: 280, rotation: 0, label: 'Va' },
      { id: 'gnd2', type: 'GND', name: 'GND2', x: 80, y: 380, rotation: 0 },

      {
        id: 'vb',
        type: 'V_PULSE',
        name: 'V2',
        x: 180,
        y: 320,
        rotation: 0,
        pulse: { v1: 0, v2: 5, td: 50e-9, tr: 2e-9, tf: 2e-9, pw: 48e-9, per: 100e-9 },
        pulseText: 'PULSE(0 5 50n 2n 2n 48n 100n)',
      },
      { id: 'lbl_vb_src', type: 'LABEL', name: 'L3', x: 180, y: 280, rotation: 0, label: 'Vb' },
      { id: 'gnd3', type: 'GND', name: 'GND3', x: 180, y: 380, rotation: 0 },

      { id: 'mp1', type: 'PMOS', name: 'M1', x: 380, y: 160, rotation: 0, mos: pmos() },
      { id: 'lbl_va1', type: 'LABEL', name: 'L4', x: 320, y: 160, rotation: 180, label: 'Va' },
      { id: 'mp2', type: 'PMOS', name: 'M2', x: 500, y: 160, rotation: 0, mos: pmos() },
      { id: 'lbl_vb1', type: 'LABEL', name: 'L5', x: 440, y: 160, rotation: 180, label: 'Vb' },

      { id: 'mn1', type: 'NMOS', name: 'M3', x: 440, y: 280, rotation: 0, mos: nmos() },
      { id: 'lbl_va2', type: 'LABEL', name: 'L6', x: 380, y: 280, rotation: 180, label: 'Va' },
      { id: 'mn2', type: 'NMOS', name: 'M4', x: 440, y: 380, rotation: 0, mos: nmos() },
      { id: 'lbl_vb2', type: 'LABEL', name: 'L7', x: 380, y: 380, rotation: 180, label: 'Vb' },

      { id: 'lbl_vdd_r', type: 'LABEL', name: 'L8', x: 400, y: 100, rotation: 0, label: 'VDD' },
      { id: 'lbl_out', type: 'LABEL', name: 'L9', x: 580, y: 220, rotation: 0, label: 'Y_NAND' },
      { id: 'gnd4', type: 'GND', name: 'GND4', x: 460, y: 440, rotation: 0 },
    ],
    wires: [
      { id: 'w1', x1: 80, y1: 200, x2: 80, y2: 220 },
      { id: 'w2', x1: 80, y1: 360, x2: 80, y2: 380 },
      { id: 'w3', x1: 180, y1: 360, x2: 180, y2: 380 },
      { id: 'w4', x1: 320, y1: 160, x2: 340, y2: 160 },
      { id: 'w5', x1: 440, y1: 160, x2: 460, y2: 160 },
      { id: 'w6', x1: 380, y1: 280, x2: 400, y2: 280 },
      { id: 'w7', x1: 380, y1: 380, x2: 400, y2: 380 },
      { id: 'w8', x1: 400, y1: 120, x2: 400, y2: 100 },
      { id: 'w9', x1: 400, y1: 100, x2: 520, y2: 100 },
      { id: 'w10', x1: 520, y1: 100, x2: 520, y2: 120 },
      { id: 'w11', x1: 400, y1: 200, x2: 400, y2: 220 },
      { id: 'w12', x1: 400, y1: 220, x2: 460, y2: 220 },
      { id: 'w13', x1: 460, y1: 220, x2: 520, y2: 220 },
      { id: 'w14', x1: 520, y1: 200, x2: 520, y2: 220 },
      { id: 'w15', x1: 520, y1: 220, x2: 580, y2: 220 },
      { id: 'w16', x1: 460, y1: 220, x2: 460, y2: 240 },
      { id: 'w17', x1: 460, y1: 320, x2: 460, y2: 340 },
      { id: 'w18', x1: 460, y1: 420, x2: 460, y2: 440 },
    ],
  };
}

export function createNor2Preset(): CircuitDocument {
  return {
    version: 1,
    name: 'CMOS 2-Input NOR Gate',
    description: 'Generic LEVEL=1 CMOS NOR2 gate (Y_NOR = ¬(Va + Vb))',
    tran: { tStart: 0, tStop: 200e-9, tStep: 0.5e-9 },
    defaultTraces: ['va', 'vb', 'y_nor'],
    components: [
      { id: 'vdd', type: 'V_DC', name: 'Vdd', x: 80, y: 160, rotation: 0, dcVoltage: 5 },
      { id: 'lbl_vdd_src', type: 'LABEL', name: 'L1', x: 80, y: 120, rotation: 0, label: 'VDD' },
      { id: 'gnd1', type: 'GND', name: 'GND1', x: 80, y: 220, rotation: 0 },

      {
        id: 'va',
        type: 'V_PULSE',
        name: 'V1',
        x: 80,
        y: 320,
        rotation: 0,
        pulse: { v1: 0, v2: 5, td: 25e-9, tr: 2e-9, tf: 2e-9, pw: 23e-9, per: 50e-9 },
        pulseText: 'PULSE(0 5 25n 2n 2n 23n 50n)',
      },
      { id: 'lbl_va_src', type: 'LABEL', name: 'L2', x: 80, y: 280, rotation: 0, label: 'Va' },
      { id: 'gnd2', type: 'GND', name: 'GND2', x: 80, y: 380, rotation: 0 },

      {
        id: 'vb',
        type: 'V_PULSE',
        name: 'V2',
        x: 180,
        y: 320,
        rotation: 0,
        pulse: { v1: 0, v2: 5, td: 50e-9, tr: 2e-9, tf: 2e-9, pw: 48e-9, per: 100e-9 },
        pulseText: 'PULSE(0 5 50n 2n 2n 48n 100n)',
      },
      { id: 'lbl_vb_src', type: 'LABEL', name: 'L3', x: 180, y: 280, rotation: 0, label: 'Vb' },
      { id: 'gnd3', type: 'GND', name: 'GND3', x: 180, y: 380, rotation: 0 },

      // Series PMOS pull-up
      { id: 'mp1', type: 'PMOS', name: 'M1', x: 440, y: 140, rotation: 0, mos: pmos() },
      { id: 'lbl_va1', type: 'LABEL', name: 'L4', x: 380, y: 140, rotation: 180, label: 'Va' },
      { id: 'mp2', type: 'PMOS', name: 'M2', x: 440, y: 240, rotation: 0, mos: pmos() },
      { id: 'lbl_vb1', type: 'LABEL', name: 'L5', x: 380, y: 240, rotation: 180, label: 'Vb' },

      // Parallel NMOS pull-down
      { id: 'mn1', type: 'NMOS', name: 'M3', x: 380, y: 360, rotation: 0, mos: nmos() },
      { id: 'lbl_va2', type: 'LABEL', name: 'L6', x: 320, y: 360, rotation: 180, label: 'Va' },
      { id: 'mn2', type: 'NMOS', name: 'M4', x: 500, y: 360, rotation: 0, mos: nmos() },
      { id: 'lbl_vb2', type: 'LABEL', name: 'L7', x: 440, y: 360, rotation: 180, label: 'Vb' },

      { id: 'lbl_vdd_r', type: 'LABEL', name: 'L8', x: 460, y: 80, rotation: 0, label: 'VDD' },
      { id: 'lbl_out', type: 'LABEL', name: 'L9', x: 580, y: 300, rotation: 0, label: 'Y_NOR' },
      { id: 'gnd4', type: 'GND', name: 'GND4', x: 460, y: 420, rotation: 0 },
    ],
    wires: [
      { id: 'w1', x1: 80, y1: 200, x2: 80, y2: 220 },
      { id: 'w2', x1: 80, y1: 360, x2: 80, y2: 380 },
      { id: 'w3', x1: 180, y1: 360, x2: 180, y2: 380 },
      { id: 'w4', x1: 380, y1: 140, x2: 400, y2: 140 },
      { id: 'w5', x1: 380, y1: 240, x2: 400, y2: 240 },
      { id: 'w6', x1: 320, y1: 360, x2: 340, y2: 360 },
      { id: 'w7', x1: 440, y1: 360, x2: 460, y2: 360 },
      { id: 'w8', x1: 460, y1: 80, x2: 460, y2: 100 },
      { id: 'w9', x1: 460, y1: 180, x2: 460, y2: 200 },
      { id: 'w10', x1: 460, y1: 280, x2: 460, y2: 300 },
      { id: 'w11', x1: 400, y1: 300, x2: 460, y2: 300 },
      { id: 'w12', x1: 460, y1: 300, x2: 520, y2: 300 },
      { id: 'w13', x1: 520, y1: 300, x2: 580, y2: 300 },
      { id: 'w14', x1: 400, y1: 300, x2: 400, y2: 320 },
      { id: 'w15', x1: 520, y1: 300, x2: 520, y2: 320 },
      { id: 'w16', x1: 400, y1: 400, x2: 400, y2: 420 },
      { id: 'w17', x1: 400, y1: 420, x2: 460, y2: 420 },
      { id: 'w18', x1: 460, y1: 420, x2: 520, y2: 420 },
      { id: 'w19', x1: 520, y1: 400, x2: 520, y2: 420 },
    ],
  };
}

export function createBlankPreset(): CircuitDocument {
  return {
    version: 1,
    name: 'Untitled CMOS Circuit',
    description: 'Blank schematic sheet',
    tran: { tStart: 0, tStop: 200e-9, tStep: 0.5e-9 },
    defaultTraces: [],
    components: [],
    wires: [],
  };
}

export const PRESET_LIST = [
  { id: 'and2', label: 'CMOS AND2 (Starter)', factory: createAnd2Preset },
  { id: 'inv', label: 'CMOS Inverter', factory: createInverterPreset },
  { id: 'nand2', label: 'CMOS NAND2', factory: createNand2Preset },
  { id: 'nor2', label: 'CMOS NOR2', factory: createNor2Preset },
  { id: 'blank', label: 'Blank Canvas', factory: createBlankPreset },
] as const;
