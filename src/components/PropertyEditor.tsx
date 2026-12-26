import React, { useEffect, useState } from 'react';
import { Copy, FlipHorizontal2, RotateCw, Trash2, X } from 'lucide-react';
import { CircuitComponent, MosParams, PulseParams } from '../types/circuit';
import {
  formatPulseString,
  formatSpiceNumber,
  parsePulseString,
  parseSpiceNumber,
} from '../engine/netlist';
import { DEFAULT_NMOS_PARAMS, DEFAULT_PMOS_PARAMS, DEFAULT_PULSE_PARAMS } from '../engine/presets';

interface PropertyEditorProps {
  component: CircuitComponent | null;
  selectedWireId: string | null;
  selectedCount: number;
  selectedCompCount: number;
  selectedWireCount: number;
  onUpdate: (id: string, patch: Partial<CircuitComponent>) => void;
  onRotateSelected: () => void;
  onMirrorSelected: () => void;
  onDuplicateSelected: () => void;
  onDelete: () => void;
  onClearSelection?: () => void;
  onClose?: () => void;
  compact?: boolean;
}

export const PropertyEditor: React.FC<PropertyEditorProps> = ({
  component,
  selectedWireId,
  selectedCount,
  selectedCompCount,
  selectedWireCount,
  onUpdate,
  onRotateSelected,
  onMirrorSelected,
  onDuplicateSelected,
  onDelete,
  onClearSelection,
  onClose,
  compact = false,
}) => {
  const [pulseDraft, setPulseDraft] = useState('');
  const [pulseError, setPulseError] = useState<string | null>(null);
  const [dcDraft, setDcDraft] = useState('5');

  useEffect(() => {
    if (!component) return;
    if (component.type === 'V_PULSE') {
      const p = component.pulse ?? DEFAULT_PULSE_PARAMS;
      setPulseDraft(component.pulseText || formatPulseString(p));
      setPulseError(null);
    }
    if (component.type === 'V_DC') {
      setDcDraft(String(component.dcVoltage ?? 5));
    }
  }, [component]);

  if (selectedCount > 1) {
    return (
      <div className={`inspector-card ${compact ? 'compact' : ''}`}>
        <div className="inspector-header">
          <span className="inspector-badge multi">Group</span>
          <span className="inspector-title">{selectedCount} items selected</span>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector">
              <X size={15} />
            </button>
          )}
        </div>
        <p className="inspector-hint">
          {selectedCompCount} component{selectedCompCount === 1 ? '' : 's'}
          {selectedWireCount > 0 ? ` · ${selectedWireCount} wire${selectedWireCount === 1 ? '' : 's'}` : ''}.
          Changes apply to all selected items together.
        </p>
        <div className="inspector-actions">
          {selectedCompCount > 0 && (
            <>
              <button type="button" className="action-btn" onClick={onRotateSelected} title="Rotate all (R)">
                <RotateCw size={14} /> Rotate All (R)
              </button>
              <button type="button" className="action-btn" onClick={onMirrorSelected} title="Mirror all (M)">
                <FlipHorizontal2 size={14} /> Mirror All (M)
              </button>
              <button type="button" className="action-btn" onClick={onDuplicateSelected} title="Duplicate all (Ctrl+C)">
                <Copy size={14} /> Duplicate All
              </button>
            </>
          )}
          <button type="button" className="action-btn danger" onClick={onDelete} title="Delete all (D)">
            <Trash2 size={14} /> Delete All (D)
          </button>
          {onClearSelection && (
            <button type="button" className="action-btn" onClick={onClearSelection}>
              Clear Selection
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!component && !selectedWireId) {
    return (
      <div className={`inspector-empty ${compact ? 'compact' : ''}`}>
        <p className="inspector-hint">
          Select a component or wire to edit properties, rotate, mirror, or delete.
        </p>
        <div className="shortcut-list">
          <div><kbd>P</kbd> PMOS</div>
          <div><kbd>N</kbd> NMOS</div>
          <div><kbd>V</kbd> DC Source</div>
          <div><kbd>I</kbd> Pulse</div>
          <div><kbd>G</kbd> Ground</div>
          <div><kbd>L</kbd> Label</div>
          <div><kbd>W</kbd> Wire</div>
          <div><kbd>R</kbd> Rotate</div>
          <div><kbd>M</kbd> Mirror</div>
          <div><kbd>D</kbd> Delete</div>
          <div><kbd>Ctrl+C</kbd> Duplicate</div>
        </div>
      </div>
    );
  }

  if (selectedWireId && !component) {
    return (
      <div className={`inspector-card ${compact ? 'compact' : ''}`}>
        <div className="inspector-header">
          <span className="inspector-badge wire">Wire</span>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector">
              <X size={15} />
            </button>
          )}
        </div>
        <p className="inspector-hint">Orthogonal wire segment selected.</p>
        <div className="inspector-actions">
          <button type="button" className="action-btn danger" onClick={onDelete} title="Delete Wire (D)">
            <Trash2 size={14} /> Delete Wire (D)
          </button>
        </div>
      </div>
    );
  }

  if (!component) return null;

  const isMos = component.type === 'NMOS' || component.type === 'PMOS';
  const mos: MosParams =
    component.mos ??
    (component.type === 'PMOS' ? DEFAULT_PMOS_PARAMS : DEFAULT_NMOS_PARAMS);

  const updateMosField = (field: keyof MosParams, raw: string) => {
    const val = parseSpiceNumber(raw, mos[field]);
    onUpdate(component.id, {
      mos: { ...mos, [field]: val },
    });
  };

  const applyPulseString = (text: string) => {
    setPulseDraft(text);
    const parsed = parsePulseString(text);
    if (!parsed) {
      setPulseError('Expected PULSE(V1 V2 Td Tr Tf Pw Per)');
      return;
    }
    setPulseError(null);
    onUpdate(component.id, { pulse: parsed, pulseText: text });
  };

  const updatePulseField = (field: keyof PulseParams, raw: string) => {
    const current = component.pulse ?? DEFAULT_PULSE_PARAMS;
    const val = parseSpiceNumber(raw, current[field]);
    const next = { ...current, [field]: val };
    const formatted = formatPulseString(next);
    setPulseDraft(formatted);
    setPulseError(null);
    onUpdate(component.id, { pulse: next, pulseText: formatted });
  };

  return (
    <div className={`inspector-card ${compact ? 'compact' : ''}`}>
      <div className="inspector-header">
        <span className={`inspector-badge ${component.type.toLowerCase()}`}>
          {component.type}
        </span>
        <span className="inspector-title">{component.name}</span>
        {onClose && (
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector">
            <X size={15} />
          </button>
        )}
      </div>

      {/* Quick transforms */}
      <div className="inspector-actions">
        <button type="button" className="action-btn" onClick={onRotateSelected} title="Rotate 90° (R)">
          <RotateCw size={14} /> Rotate
        </button>
        {component.type !== 'GND' && (
          <button type="button" className="action-btn" onClick={onMirrorSelected} title="Mirror X (M)">
            <FlipHorizontal2 size={14} /> Mirror
          </button>
        )}
        <button type="button" className="action-btn" onClick={onDuplicateSelected} title="Duplicate (Ctrl+C)">
          <Copy size={14} /> Duplicate
        </button>
        <button type="button" className="action-btn danger" onClick={onDelete} title="Delete (D)">
          <Trash2 size={14} />
        </button>
      </div>

      <div className="inspector-fields">
        {component.type !== 'LABEL' && component.type !== 'GND' && (
          <label className="field-row">
            <span>Name</span>
            <input
              type="text"
              value={component.name}
              onChange={(e) => onUpdate(component.id, { name: e.target.value })}
            />
          </label>
        )}

        {component.type === 'LABEL' && (
          <label className="field-row">
            <span>Net Label</span>
            <input
              type="text"
              placeholder="e.g. Va, Vb, Y_AND"
              value={component.label ?? ''}
              onChange={(e) => onUpdate(component.id, { label: e.target.value })}
            />
          </label>
        )}

        {component.type === 'V_DC' && (
          <label className="field-row">
            <span>DC Voltage (V)</span>
            <input
              type="text"
              value={dcDraft}
              onChange={(e) => {
                setDcDraft(e.target.value);
                const val = parseSpiceNumber(e.target.value, component.dcVoltage ?? 5);
                onUpdate(component.id, { dcVoltage: val });
              }}
            />
          </label>
        )}

        {component.type === 'V_PULSE' && (
          <>
            <label className="field-col">
              <span>SPICE PULSE string</span>
              <input
                type="text"
                className="mono-input"
                value={pulseDraft}
                onChange={(e) => applyPulseString(e.target.value)}
              />
              {pulseError && <span className="field-error">{pulseError}</span>}
            </label>
            <div className="field-grid">
              {([
                ['v1', 'V1 (low)'],
                ['v2', 'V2 (high)'],
                ['td', 'Td'],
                ['tr', 'Tr'],
                ['tf', 'Tf'],
                ['pw', 'Pw'],
                ['per', 'Per'],
              ] as Array<[keyof PulseParams, string]>).map(([k, lbl]) => {
                const p = component.pulse ?? DEFAULT_PULSE_PARAMS;
                return (
                  <label key={k} className="field-mini">
                    <span>{lbl}</span>
                    <input
                      type="text"
                      className="mono-input"
                      defaultValue={formatSpiceNumber(p[k])}
                      key={`${component.id}-${k}-${p[k]}`}
                      onBlur={(e) => updatePulseField(k, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          updatePulseField(k, (e.target as HTMLInputElement).value);
                        }
                      }}
                    />
                  </label>
                );
              })}
            </div>
          </>
        )}

        {isMos && (
          <>
            <div className="field-note">Generic LEVEL=1 model · Bulk tied to S (γ = 0)</div>
            <div className="field-grid">
              {([
                ['w', 'W (width)'],
                ['l', 'L (length)'],
                ['vto', 'Vto (V)'],
                ['kp', 'KP (A/V²)'],
                ['lambda', 'Lambda'],
                ['cd', 'Cdb (F)'],
              ] as Array<[keyof MosParams, string]>).map(([k, lbl]) => (
                <label key={k} className="field-mini">
                  <span>{lbl}</span>
                  <input
                    type="text"
                    className="mono-input"
                    defaultValue={formatSpiceNumber(mos[k])}
                    key={`${component.id}-${k}-${mos[k]}`}
                    onBlur={(e) => updateMosField(k, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        updateMosField(k, (e.target as HTMLInputElement).value);
                      }
                    }}
                  />
                </label>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
