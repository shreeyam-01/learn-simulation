import React, { useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, ChevronDown, ChevronUp, X } from 'lucide-react';
import { SimulationResult } from '../types/circuit';
import { TRACE_COLORS } from '../engine/solver';
import { formatSpiceNumber } from '../engine/netlist';

interface WaveformViewerProps {
  result: SimulationResult | null;
  visibleNets: string[];
  onToggleNet: (net: string) => void;
  onClose: () => void;
  compact?: boolean;
}

function niceBounds(values: number[]): { min: number; max: number; ticks: number[] } {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: -0.5, max: 5.5, ticks: [0, 2.5, 5] };
  }
  const span = max - min;
  if (span < 0.05) {
    const c = (min + max) / 2;
    return {
      min: c - 0.5,
      max: c + 0.5,
      ticks: [c - 0.5, c, c + 0.5].map((n) => Number(n.toFixed(2))),
    };
  }
  const pad = span * 0.14;
  const lo = min - pad;
  const hi = max + pad;
  const mid = (min + max) / 2;
  return {
    min: lo,
    max: hi,
    ticks: [
      Number(min.toFixed(2)),
      Number(mid.toFixed(2)),
      Number(max.toFixed(2)),
    ],
  };
}

function findTimeIndex(times: number[], target: number): number {
  if (times.length === 0) return 0;
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(times[lo - 1] - target) < Math.abs(times[lo] - target)) {
    return lo - 1;
  }
  return lo;
}

export const WaveformViewer: React.FC<WaveformViewerProps> = ({
  result,
  visibleNets,
  onToggleNet,
  onClose,
  compact = false,
}) => {
  const [cursorTime, setCursorTime] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const plotAreaRef = useRef<HTMLDivElement | null>(null);

  const allNets = useMemo(() => {
    if (!result) return [];
    return Object.keys(result.nodeVoltages).filter((n) => n !== '0');
  }, [result]);

  const activeTraces = useMemo(() => {
    if (!result) return [];
    const nets = visibleNets.filter((n) => result.nodeVoltages[n]);
    return nets.map((net, i) => {
      const values = result.nodeVoltages[net];
      const disp = (result.displayNames[net] ?? net).toLowerCase();
      return {
        net,
        label: `V(${disp})`,
        color: TRACE_COLORS[i % TRACE_COLORS.length],
        values,
        scale: niceBounds(values),
      };
    });
  }, [result, visibleNets]);

  if (!result) return null;

  const times = result.times;
  const tMin = times[0] ?? 0;
  const tMax = times[times.length - 1] ?? 200e-9;
  const tSpan = Math.max(1e-12, tMax - tMin);

  const cursorIdx = cursorTime !== null ? findTimeIndex(times, cursorTime) : null;
  const cursorFrac =
    cursorTime !== null ? Math.max(0, Math.min(1, (cursorTime - tMin) / tSpan)) : null;

  const updateCursorFromClientX = (clientX: number) => {
    const el = plotAreaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    setCursorTime(tMin + frac * tSpan);
  };

  // Shared time axis ticks (5 evenly spaced)
  const timeTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    frac: f,
    label: `${formatSpiceNumber(tMin + f * tSpan, 3)}s`,
  }));

  const paneHeight = expanded ? 120 : compact ? 68 : 82;

  return (
    <div className={`waveform-panel ${compact ? 'compact' : ''} ${expanded ? 'expanded' : ''}`}>
      <div className="waveform-header">
        <div className="waveform-title">
          <Activity size={15} className="wf-icon" />
          <span>Transient Waveforms</span>
          <span className="wf-meta">
            {result.engine} · {result.elapsedMs.toFixed(1)} ms · {times.length} pts
          </span>
        </div>

        <div className="waveform-actions">
          {cursorTime !== null && (
            <span className="cursor-readout-pill">
              t = {formatSpiceNumber(cursorTime, 3)}s
            </span>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Compact panes' : 'Expand panes'}
          >
            {expanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Hide waveforms"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Trace toggle chips */}
      <div className="waveform-chips">
        {allNets.map((net) => {
          const activeIdx = visibleNets.indexOf(net);
          const isActive = activeIdx >= 0;
          const color = isActive ? TRACE_COLORS[activeIdx % TRACE_COLORS.length] : '#94a3b8';
          const disp = (result.displayNames[net] ?? net).toLowerCase();
          return (
            <button
              key={net}
              type="button"
              className={`trace-chip ${isActive ? 'active' : ''}`}
              style={isActive ? { borderColor: color, color: '#0f172a' } : undefined}
              onClick={() => onToggleNet(net)}
            >
              <span className="trace-swatch" style={{ backgroundColor: color }} />
              <span>V({disp})</span>
            </button>
          );
        })}
      </div>

      {result.warnings.length > 0 && (
        <div className="waveform-warning">
          <AlertTriangle size={13} />
          <span>{result.warnings[0]}</span>
        </div>
      )}

      {result.error ? (
        <div className="waveform-error">{result.error}</div>
      ) : activeTraces.length === 0 ? (
        <div className="waveform-empty">Toggle a net chip above to inspect its voltage waveform.</div>
      ) : (
        <div className="waveform-stack-shell">
          {/* Stacked individual panes with independent Y scales */}
          <div className="waveform-panes">
            {activeTraces.map((trace, paneIdx) => {
              const ySpan = Math.max(1e-6, trace.scale.max - trace.scale.min);
              const pts = trace.values
                .map((v, i) => {
                  const x = ((times[i] - tMin) / tSpan) * 1000;
                  const y = (1 - (v - trace.scale.min) / ySpan) * 100;
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(' ');
              const valAtCursor =
                cursorIdx !== null ? trace.values[cursorIdx] : undefined;

              return (
                <div
                  key={trace.net}
                  className="waveform-pane-row"
                  style={{ height: paneHeight }}
                >
                  {/* Individual voltage scale rail */}
                  <div className="pane-yaxis">
                    <div className="pane-label" style={{ color: trace.color }}>
                      {trace.label}
                    </div>
                    <div className="pane-ticks">
                      <span>{trace.scale.ticks[2]}V</span>
                      <span>{trace.scale.ticks[1]}V</span>
                      <span>{trace.scale.ticks[0]}V</span>
                    </div>
                  </div>

                  {/* Interactive SVG plot strip */}
                  <div
                    className="pane-plot"
                    ref={paneIdx === 0 ? plotAreaRef : undefined}
                    onPointerMove={(e) => updateCursorFromClientX(e.clientX)}
                    onPointerDown={(e) => updateCursorFromClientX(e.clientX)}
                    onPointerLeave={() => setCursorTime(null)}
                  >
                    <svg
                      viewBox="0 0 1000 100"
                      preserveAspectRatio="none"
                      className="pane-svg"
                    >
                      {/* Horizontal grid */}
                      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                        <line
                          key={`h-${f}`}
                          x1={0}
                          x2={1000}
                          y1={f * 100}
                          y2={f * 100}
                          stroke={f === 0.5 ? '#e2e8f0' : '#f1f5f9'}
                          strokeWidth={1}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                      {/* Vertical time grid */}
                      {timeTicks.map((tk) => (
                        <line
                          key={`v-${tk.frac}`}
                          x1={tk.frac * 1000}
                          x2={tk.frac * 1000}
                          y1={0}
                          y2={100}
                          stroke="#f1f5f9"
                          strokeWidth={1}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                      {/* Waveform polyline */}
                      <polyline
                        points={pts}
                        fill="none"
                        stroke={trace.color}
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                        strokeLinejoin="round"
                      />
                    </svg>

                    {/* Synchronized vertical cursor line */}
                    {cursorFrac !== null && (
                      <>
                        <div
                          className="cursor-line"
                          style={{ left: `${cursorFrac * 100}%` }}
                        />
                        {valAtCursor !== undefined && (
                          <div
                            className="cursor-dot"
                            style={{
                              left: `${cursorFrac * 100}%`,
                              top: `${(1 - (valAtCursor - trace.scale.min) / ySpan) * 100}%`,
                              backgroundColor: trace.color,
                            }}
                          />
                        )}
                      </>
                    )}

                    {/* Value readout badge */}
                    <div className="pane-value-badge" style={{ color: trace.color }}>
                      {valAtCursor !== undefined
                        ? `${(Math.abs(valAtCursor) < 0.005 ? 0 : valAtCursor).toFixed(2)} V`
                        : `${trace.scale.ticks[0]}–${trace.scale.ticks[2]} V`}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Shared bottom time axis */}
          <div className="shared-time-axis">
            <div className="pane-yaxis-spacer">Time</div>
            <div className="time-ticks-bar">
              {timeTicks.map((tk) => (
                <span
                  key={tk.frac}
                  className="time-tick-label"
                  style={{
                    left: `${tk.frac * 100}%`,
                    transform:
                      tk.frac === 0
                        ? 'translateX(0%)'
                        : tk.frac === 1
                          ? 'translateX(-100%)'
                          : 'translateX(-50%)',
                  }}
                >
                  {tk.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
