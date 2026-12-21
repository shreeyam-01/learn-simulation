import React from 'react';
import { CircuitComponent } from '../types/circuit';
import { formatSpiceNumber } from '../engine/netlist';

interface SchematicSymbolProps {
  component: CircuitComponent;
  selected: boolean;
  ghost?: boolean;
  onPointerDown?: (e: React.PointerEvent, component: CircuitComponent) => void;
  onClick?: (e: React.MouseEvent, component: CircuitComponent) => void;
}

export const SchematicSymbol: React.FC<SchematicSymbolProps> = ({
  component,
  selected,
  ghost = false,
  onPointerDown,
  onClick,
}) => {
  const { type, x, y, rotation, mirrorX, name } = component;
  const stroke = selected ? '#2563eb' : '#1e293b';
  const accentStroke = selected ? '#2563eb' : '#0f766e';
  const opacity = ghost ? 0.55 : 1;

  // For upright readable label tags
  if (type === 'LABEL') {
    const labelText = component.label || 'NET';
    const isSupply = /^(vdd|vcc|vss)$/i.test(labelText);
    const isOut = /^y_/i.test(labelText) || /^out/i.test(labelText);
    const padX = 7;
    const width = Math.max(30, labelText.length * 7.2 + padX * 2);
    const height = 20;

    // Orient flag cleanly away from the pin while keeping text upright
    let boxX = 6;
    let boxY = -height / 2;
    let lineX2 = 6;
    let lineY2 = 0;
    if (rotation === 180) {
      boxX = -width - 6;
      lineX2 = -6;
    } else if (rotation === 90) {
      boxX = -width / 2;
      boxY = 6;
      lineX2 = 0;
      lineY2 = 6;
    } else if (rotation === 270) {
      boxX = -width / 2;
      boxY = -height - 6;
      lineX2 = 0;
      lineY2 = -6;
    }

    const fill = selected
      ? '#dbeafe'
      : isOut
        ? '#fee2e2'
        : isSupply
          ? '#fef3c7'
          : '#e0f2fe';
    const tagStroke = selected
      ? '#2563eb'
      : isOut
        ? '#dc2626'
        : isSupply
          ? '#d97706'
          : '#0284c7';
    const textColor = selected
      ? '#1d4ed8'
      : isOut
        ? '#991b1b'
        : isSupply
          ? '#92400e'
          : '#075985';

    return (
      <g
        transform={`translate(${x} ${y})`}
        style={{ opacity, cursor: ghost ? 'none' : 'pointer' }}
        onPointerDown={ghost ? undefined : (e) => onPointerDown?.(e, component)}
        onClick={ghost ? undefined : (e) => onClick?.(e, component)}
      >
        <line x1={0} y1={0} x2={lineX2} y2={lineY2} stroke={tagStroke} strokeWidth={1.6} />
        <rect
          x={boxX}
          y={boxY}
          width={width}
          height={height}
          rx={4}
          fill={fill}
          stroke={tagStroke}
          strokeWidth={selected ? 1.8 : 1.3}
        />
        <text
          x={boxX + width / 2}
          y={boxY + height / 2 + 4}
          textAnchor="middle"
          fontSize={11}
          fontWeight={600}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fill={textColor}
          style={{ userSelect: 'none', pointerEvents: 'none' }}
        >
          {labelText}
        </text>
        <circle cx={0} cy={0} r={2.8} fill={tagStroke} />
      </g>
    );
  }

  const transform = `translate(${x} ${y}) rotate(${rotation}) scale(${mirrorX ? -1 : 1} 1)`;
  const textUnflip = `scale(${mirrorX ? -1 : 1} 1) rotate(${-rotation})`;

  return (
    <g
      transform={transform}
      style={{ opacity, cursor: ghost ? 'none' : 'pointer' }}
      onPointerDown={ghost ? undefined : (e) => onPointerDown?.(e, component)}
      onClick={ghost ? undefined : (e) => onClick?.(e, component)}
    >
      {/* Invisible generous hit area for touch & easy clicking */}
      {type === 'NMOS' || type === 'PMOS' ? (
        <rect x={-42} y={-40} width={76} height={80} fill="transparent" />
      ) : type === 'V_DC' || type === 'V_PULSE' ? (
        <rect x={-30} y={-42} width={60} height={84} fill="transparent" />
      ) : (
        <rect x={-22} y={-8} width={44} height={36} fill="transparent" />
      )}

      {selected && type !== 'GND' && (
        <rect
          x={type === 'NMOS' || type === 'PMOS' ? -36 : -28}
          y={type === 'NMOS' || type === 'PMOS' ? -36 : -34}
          width={type === 'NMOS' || type === 'PMOS' ? 68 : 56}
          height={type === 'NMOS' || type === 'PMOS' ? 72 : 68}
          rx={6}
          fill="rgba(37, 99, 235, 0.08)"
          stroke="#2563eb"
          strokeWidth={1.2}
          strokeDasharray="4 3"
        />
      )}

      {type === 'NMOS' && (
        <g>
          {/* Gate lead & plate */}
          <line x1={-40} y1={0} x2={-16} y2={0} stroke={stroke} strokeWidth={2} />
          <line x1={-16} y1={-18} x2={-16} y2={18} stroke={stroke} strokeWidth={2.2} />
          {/* Channel bar */}
          <line x1={-10} y1={-20} x2={-10} y2={20} stroke={stroke} strokeWidth={2.2} />
          {/* Drain lead (top: 20, -40) */}
          <polyline
            points="-10,-16 20,-16 20,-40"
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            strokeLinejoin="miter"
          />
          {/* Source lead (bottom: 20, 40) */}
          <polyline
            points="-10,16 20,16 20,40"
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            strokeLinejoin="miter"
          />
          {/* Body arrow pointing inward (NMOS) */}
          <line x1={-10} y1={0} x2={20} y2={0} stroke={stroke} strokeWidth={1.4} opacity={0.45} />
          <line x1={20} y1={0} x2={20} y2={16} stroke={stroke} strokeWidth={1.4} opacity={0.45} />
          <polygon points="-9,0 -1,-4 -1,4" fill={stroke} />
          {/* Subtle component name */}
          <g transform={`translate(27 -4) ${textUnflip}`}>
            <text
              x={0}
              y={0}
              fontSize={10.5}
              fontWeight={600}
              fill={selected ? '#1d4ed8' : '#334155'}
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              style={{ userSelect: 'none', pointerEvents: 'none' }}
            >
              {name}
            </text>
            <text
              x={0}
              y={11}
              fontSize={8.5}
              fill="#64748b"
              fontFamily="ui-monospace, monospace"
              style={{ userSelect: 'none', pointerEvents: 'none' }}
            >
              N {component.mos ? `${formatSpiceNumber(component.mos.w, 2)}/${formatSpiceNumber(component.mos.l, 2)}` : ''}
            </text>
          </g>
        </g>
      )}

      {type === 'PMOS' && (
        <g>
          {/* Gate lead + inversion bubble */}
          <line x1={-40} y1={0} x2={-25} y2={0} stroke={stroke} strokeWidth={2} />
          <circle cx={-20.5} cy={0} r={4.2} fill="#fbfcfd" stroke={stroke} strokeWidth={2} />
          {/* Gate plate */}
          <line x1={-14} y1={-18} x2={-14} y2={18} stroke={stroke} strokeWidth={2.2} />
          {/* Channel bar */}
          <line x1={-8} y1={-20} x2={-8} y2={20} stroke={stroke} strokeWidth={2.2} />
          {/* Source lead (top: 20, -40) */}
          <polyline
            points="-8,-16 20,-16 20,-40"
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            strokeLinejoin="miter"
          />
          {/* Drain lead (bottom: 20, 40) */}
          <polyline
            points="-8,16 20,16 20,40"
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            strokeLinejoin="miter"
          />
          {/* Body arrow pointing outward (PMOS) */}
          <line x1={-8} y1={0} x2={20} y2={0} stroke={stroke} strokeWidth={1.4} opacity={0.45} />
          <line x1={20} y1={-16} x2={20} y2={0} stroke={stroke} strokeWidth={1.4} opacity={0.45} />
          <polygon points="1,0 -7,-4 -7,4" fill={stroke} />
          {/* Subtle component name */}
          <g transform={`translate(27 -4) ${textUnflip}`}>
            <text
              x={0}
              y={0}
              fontSize={10.5}
              fontWeight={600}
              fill={selected ? '#1d4ed8' : '#334155'}
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              style={{ userSelect: 'none', pointerEvents: 'none' }}
            >
              {name}
            </text>
            <text
              x={0}
              y={11}
              fontSize={8.5}
              fill="#64748b"
              fontFamily="ui-monospace, monospace"
              style={{ userSelect: 'none', pointerEvents: 'none' }}
            >
              P {component.mos ? `${formatSpiceNumber(component.mos.w, 2)}/${formatSpiceNumber(component.mos.l, 2)}` : ''}
            </text>
          </g>
        </g>
      )}

      {(type === 'V_DC' || type === 'V_PULSE') && (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-22} stroke={stroke} strokeWidth={2} />
          <line x1={0} y1={22} x2={0} y2={40} stroke={stroke} strokeWidth={2} />
          <circle
            cx={0}
            cy={0}
            r={22}
            fill="#ffffff"
            stroke={selected ? '#2563eb' : type === 'V_PULSE' ? '#0284c7' : '#d97706'}
            strokeWidth={2}
          />
          {/* Plus sign */}
          <line x1={-4} y1={-12} x2={4} y2={-12} stroke={stroke} strokeWidth={1.6} />
          <line x1={0} y1={-16} x2={0} y2={-8} stroke={stroke} strokeWidth={1.6} />
          {/* Minus sign */}
          <line x1={-4} y1={13} x2={4} y2={13} stroke={stroke} strokeWidth={1.6} />

          {type === 'V_PULSE' && (
            <polyline
              points="-11,4 -7,4 -7,-5 3,-5 3,4 11,4"
              fill="none"
              stroke={accentStroke}
              strokeWidth={1.7}
            />
          )}
          {type === 'V_DC' && (
            <text
              x={0}
              y={4}
              textAnchor="middle"
              fontSize={10}
              fontWeight={700}
              fill="#b45309"
              style={{ userSelect: 'none', pointerEvents: 'none' }}
            >
              DC
            </text>
          )}

          <g transform={`translate(28 -3) ${textUnflip}`}>
            <text
              x={0}
              y={0}
              fontSize={10.5}
              fontWeight={600}
              fill={selected ? '#1d4ed8' : '#334155'}
              style={{ userSelect: 'none', pointerEvents: 'none' }}
            >
              {name}
            </text>
            <text
              x={0}
              y={11}
              fontSize={9}
              fill="#64748b"
              fontFamily="ui-monospace, monospace"
              style={{ userSelect: 'none', pointerEvents: 'none' }}
            >
              {type === 'V_DC'
                ? `${formatSpiceNumber(component.dcVoltage ?? 5, 3)}V`
                : 'PULSE'}
            </text>
          </g>
        </g>
      )}

      {type === 'GND' && (
        <g>
          <line x1={0} y1={0} x2={0} y2={12} stroke={stroke} strokeWidth={2} />
          <polygon
            points="-12,12 12,12 0,24"
            fill={selected ? '#dbeafe' : '#f1f5f9'}
            stroke={stroke}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
        </g>
      )}
    </g>
  );
};
