import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppMode,
  CircuitComponent,
  ComponentType,
  EditorTool,
  Point,
  SelectionItem,
  Wire,
} from '../types/circuit';
import {
  GRID,
  buildOrthogonalSegments,
  computeJunctionDots,
  distToSegment,
  findNearestPin,
  getAllPins,
  getCircuitBounds,
  snapPoint,
} from '../engine/geometry';
import { SchematicSymbol } from './SchematicSymbol';

interface SchematicCanvasProps {
  mode: AppMode;
  components: CircuitComponent[];
  wires: Wire[];
  tool: EditorTool;
  selectedItems: SelectionItem[];
  onSelectItems: (items: SelectionItem[]) => void;
  onToggleSelectItem: (item: SelectionItem) => void;
  onDragStart?: () => void;
  onMoveComponents: (deltas: Array<{ id: string; x: number; y: number }>) => void;
  onPlaceComponent: (type: ComponentType, x: number, y: number) => void;
  onAddWireSegments: (segs: Array<{ x1: number; y1: number; x2: number; y2: number }>) => void;
  onToolChange: (tool: EditorTool) => void;
  fitTrigger: number;
  zoomAction?: { delta: number; seq: number } | null;
}

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const SchematicCanvas: React.FC<SchematicCanvasProps> = ({
  mode,
  components,
  wires,
  tool,
  selectedItems,
  onSelectItems,
  onToggleSelectItem,
  onDragStart,
  onMoveComponents,
  onPlaceComponent,
  onAddWireSegments,
  onToolChange,
  fitTrigger,
  zoomAction,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [viewBox, setViewBox] = useState<ViewBox>({ x: -40, y: 20, w: 920, h: 520 });
  const [hoverWorld, setHoverWorld] = useState<Point | null>(null);
  const [wireStart, setWireStart] = useState<Point | null>(null);
  const [horizontalFirst, setHorizontalFirst] = useState(true);
  const [spaceHeld, setSpaceHeld] = useState(false);

  const selectedCompIds = useMemo(
    () => new Set(selectedItems.filter((i) => i.kind === 'component').map((i) => i.id)),
    [selectedItems]
  );
  const selectedWireIds = useMemo(
    () => new Set(selectedItems.filter((i) => i.kind === 'wire').map((i) => i.id)),
    [selectedItems]
  );

  const panRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    startVb: ViewBox;
  } | null>(null);

  const dragCompRef = useRef<{
    anchorId: string;
    anchorStartX: number;
    anchorStartY: number;
    offsetX: number;
    offsetY: number;
    groupStarts: Array<{ id: string; x: number; y: number }>;
    moved: boolean;
  } | null>(null);

  const pinchRef = useRef<{
    dist: number;
    midWorld: Point;
    startVb: ViewBox;
  } | null>(null);

  // Fit schematic neatly inside viewport
  const fitToView = useCallback(() => {
    const svg = svgRef.current;
    const rect = svg?.getBoundingClientRect();
    const aspect = rect && rect.height > 0 ? rect.width / rect.height : 16 / 10;
    const bounds = getCircuitBounds(components, wires);
    const pad = mode === 'mobile' ? 40 : 60;
    const bw = Math.max(260, bounds.maxX - bounds.minX + pad * 2);
    const bh = Math.max(220, bounds.maxY - bounds.minY + pad * 2);
    let w = bw;
    let h = bh;
    if (bw / bh > aspect) {
      h = bw / aspect;
    } else {
      w = bh * aspect;
    }
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    setViewBox({ x: cx - w / 2, y: cy - h / 2, w, h });
  }, [components, wires, mode]);

  useEffect(() => {
    fitToView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitTrigger]);

  // Clear pending wire start if user leaves wire tool
  useEffect(() => {
    if (tool !== 'wire') setWireStart(null);
  }, [tool]);

  // Apply external zoom buttons (helpful in both mobile & laptop)
  useEffect(() => {
    if (!zoomAction) return;
    setViewBox((vb) => {
      const factor = zoomAction.delta > 0 ? 0.8 : 1.25;
      const nw = Math.min(2800, Math.max(220, vb.w * factor));
      const nh = Math.min(2000, Math.max(160, vb.h * factor));
      const cx = vb.x + vb.w / 2;
      const cy = vb.y + vb.h / 2;
      return { x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh };
    });
  }, [zoomAction]);

  // Spacebar temporary pan & F to flip wire bend
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        setSpaceHeld(true);
      } else if (e.key === 'Tab' && tool === 'wire') {
        e.preventDefault();
        setHorizontalFirst((v) => !v);
      } else if (e.key === 'Escape') {
        setWireStart(null);
        if (tool !== 'select') onToolChange('select');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [tool, onToolChange]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      const nx = (clientX - rect.left) / Math.max(1, rect.width);
      const ny = (clientY - rect.top) / Math.max(1, rect.height);
      return {
        x: viewBox.x + nx * viewBox.w,
        y: viewBox.y + ny * viewBox.h,
      };
    },
    [viewBox]
  );

  const junctionDots = useMemo(
    () => computeJunctionDots(wires, components),
    [wires, components]
  );

  const allPins = useMemo(() => getAllPins(components), [components]);

  const hoveredPin = useMemo(() => {
    if (!hoverWorld) return null;
    if (tool !== 'wire') return null;
    return findNearestPin(hoverWorld, components, mode === 'mobile' ? 26 : 16);
  }, [hoverWorld, tool, components, mode]);

  const snappedHover = useMemo(() => {
    if (hoveredPin) return { x: hoveredPin.x, y: hoveredPin.y };
    return hoverWorld ? snapPoint(hoverWorld) : null;
  }, [hoveredPin, hoverWorld]);

  const wirePreview = useMemo(() => {
    if (tool !== 'wire' || !wireStart || !snappedHover) return [];
    return buildOrthogonalSegments(wireStart, snappedHover, horizontalFirst);
  }, [tool, wireStart, snappedHover, horizontalFirst]);

  // Mouse wheel zoom around pointer (Laptop mode)
  const handleWheel = (e: React.WheelEvent) => {
    if (mode === 'mobile') return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 0.86 : 1.16;
    const cursor = clientToWorld(e.clientX, e.clientY);
    setViewBox((vb) => {
      const nw = Math.min(2800, Math.max(200, vb.w * factor));
      const nh = Math.min(2000, Math.max(140, vb.h * factor));
      const rx = (cursor.x - vb.x) / vb.w;
      const ry = (cursor.y - vb.y) / vb.h;
      return {
        x: cursor.x - rx * nw,
        y: cursor.y - ry * nh,
        w: nw,
        h: nh,
      };
    });
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const world = clientToWorld(e.clientX, e.clientY);
    const isPlaceTool = tool.startsWith('place:');

    // Start pan on middle button, right button, Space+drag, or Pan tool
    if (
      e.button === 1 ||
      e.button === 2 ||
      spaceHeld ||
      tool === 'pan'
    ) {
      e.preventDefault();
      panRef.current = {
        active: true,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startVb: viewBox,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (isPlaceTool) {
      e.preventDefault();
      const compType = tool.replace('place:', '') as ComponentType;
      const pt = snapPoint(world);
      onPlaceComponent(compType, pt.x, pt.y);
      return;
    }

    if (tool === 'wire') {
      e.preventDefault();
      const nearPin = findNearestPin(world, components, mode === 'mobile' ? 28 : 18);
      const pt = nearPin ? { x: nearPin.x, y: nearPin.y } : snapPoint(world);
      if (!wireStart) {
        setWireStart(pt);
      } else if (pt.x === wireStart.x && pt.y === wireStart.y) {
        setWireStart(null);
      } else {
        const segs = buildOrthogonalSegments(wireStart, pt, horizontalFirst);
        if (segs.length > 0) onAddWireSegments(segs);
        // On mobile: finish cleanly after connecting two tapped points;
        // on laptop: continue chaining unless user clicks an existing pin/wire
        if (mode === 'mobile' || nearPin) {
          setWireStart(null);
        } else {
          setWireStart(pt);
        }
      }
      return;
    }

    // Multi-select (Select Together) mode: tap/click wires to toggle them in selection
    if (tool === 'multi-select') {
      const hitWire = wires.find((w) => distToSegment(world, w) <= (mode === 'mobile' ? 14 : 7));
      if (hitWire) {
        onToggleSelectItem({ kind: 'wire', id: hitWire.id });
        return;
      }
      // Allow dragging background to pan in laptop mode without clearing multi-selection
      if (mode === 'laptop') {
        panRef.current = {
          active: true,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startVb: viewBox,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      return;
    }

    // Select mode: check if clicking near a wire
    if (tool === 'select') {
      const hitWire = wires.find((w) => distToSegment(world, w) <= (mode === 'mobile' ? 14 : 7));
      if (hitWire) {
        onSelectItems([{ kind: 'wire', id: hitWire.id }]);
        return;
      }
      // On empty canvas click: deselect (and in laptop mode, allow gentle background drag to pan)
      onSelectItems([]);
      if (mode === 'laptop') {
        panRef.current = {
          active: true,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startVb: viewBox,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panRef.current?.active) {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dx = ((e.clientX - panRef.current.startClientX) / Math.max(1, rect.width)) * panRef.current.startVb.w;
      const dy = ((e.clientY - panRef.current.startClientY) / Math.max(1, rect.height)) * panRef.current.startVb.h;
      setViewBox({
        ...panRef.current.startVb,
        x: panRef.current.startVb.x - dx,
        y: panRef.current.startVb.y - dy,
      });
      return;
    }

    const world = clientToWorld(e.clientX, e.clientY);
    setHoverWorld(world);

    if (dragCompRef.current) {
      if (!dragCompRef.current.moved) {
        onDragStart?.();
      }
      const snapped = snapPoint({
        x: world.x - dragCompRef.current.offsetX,
        y: world.y - dragCompRef.current.offsetY,
      });
      const dx = snapped.x - dragCompRef.current.anchorStartX;
      const dy = snapped.y - dragCompRef.current.anchorStartY;
      dragCompRef.current.moved = true;
      onMoveComponents(
        dragCompRef.current.groupStarts.map((g) => ({
          id: g.id,
          x: g.x + dx,
          y: g.y + dy,
        }))
      );
    }
  };

  const handleSvgPointerUp = () => {
    panRef.current = null;
    dragCompRef.current = null;
  };

  // Handle component pointer-down
  const handleComponentPointerDown = (
    e: React.PointerEvent,
    comp: CircuitComponent
  ) => {
    if (tool === 'wire' || tool.startsWith('place:') || tool === 'pan' || spaceHeld) {
      return; // let canvas handle placement/wiring/panning
    }
    e.stopPropagation();

    if (tool === 'multi-select') {
      onToggleSelectItem({ kind: 'component', id: comp.id });
      return;
    }

    const alreadySelected = selectedCompIds.has(comp.id);
    if (!alreadySelected) {
      onSelectItems([{ kind: 'component', id: comp.id }]);
    }

    const groupStarts = alreadySelected && selectedCompIds.size > 1
      ? components
          .filter((c) => selectedCompIds.has(c.id))
          .map((c) => ({ id: c.id, x: c.x, y: c.y }))
      : [{ id: comp.id, x: comp.x, y: comp.y }];

    const world = clientToWorld(e.clientX, e.clientY);
    dragCompRef.current = {
      anchorId: comp.id,
      anchorStartX: comp.x,
      anchorStartY: comp.y,
      offsetX: world.x - comp.x,
      offsetY: world.y - comp.y,
      groupStarts,
      moved: false,
    };
    svgRef.current?.setPointerCapture?.(e.pointerId);
  };

  // Touch pinch-to-zoom (Mobile convenience when using 2 fingers)
  const handleTouchStart = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const mid = clientToWorld((t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2);
      pinchRef.current = { dist, midWorld: mid, startVb: viewBox };
      dragCompRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2 && pinchRef.current) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const scale = pinchRef.current.dist / Math.max(10, dist);
      const nw = Math.min(2800, Math.max(220, pinchRef.current.startVb.w * scale));
      const nh = Math.min(2000, Math.max(160, pinchRef.current.startVb.h * scale));
      const rx = (pinchRef.current.midWorld.x - pinchRef.current.startVb.x) / pinchRef.current.startVb.w;
      const ry = (pinchRef.current.midWorld.y - pinchRef.current.startVb.y) / pinchRef.current.startVb.h;
      setViewBox({
        x: pinchRef.current.midWorld.x - rx * nw,
        y: pinchRef.current.midWorld.y - ry * nh,
        w: nw,
        h: nh,
      });
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current = null;
  };

  // Drag & drop from Laptop component palette
  const handleDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setHoverWorld(clientToWorld(e.clientX, e.clientY));
  };

  const handleDrop = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rawType = e.dataTransfer.getData('application/x-cmos-component') as ComponentType;
    if (!rawType) return;
    const pt = snapPoint(clientToWorld(e.clientX, e.clientY));
    onPlaceComponent(rawType, pt.x, pt.y);
  };

  const ghostComp: CircuitComponent | null =
    tool.startsWith('place:') && snappedHover
      ? {
          id: '__ghost__',
          type: tool.replace('place:', '') as ComponentType,
          name: '',
          x: snappedHover.x,
          y: snappedHover.y,
          rotation: 0,
          label: 'NET',
        }
      : null;

  const cursorClass =
    spaceHeld || tool === 'pan'
      ? 'cursor-grab'
      : tool === 'wire' || tool.startsWith('place:')
        ? 'cursor-crosshair'
        : 'cursor-default';

  return (
    <div className="canvas-wrapper">
      <svg
        ref={svgRef}
        className={`schematic-svg ${cursorClass}`}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        onWheel={handleWheel}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerLeave={() => {
          setHoverWorld(null);
          panRef.current = null;
          dragCompRef.current = null;
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (tool === 'wire' && wireStart) {
            setWireStart(null);
          } else if (tool !== 'select') {
            onToolChange('select');
          }
        }}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <defs>
          <pattern
            id="grid-minor"
            width={GRID}
            height={GRID}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={0} cy={0} r={1} fill="#cbd5e1" />
          </pattern>
          <pattern
            id="grid-major"
            width={GRID * 5}
            height={GRID * 5}
            patternUnits="userSpaceOnUse"
          >
            <rect width={GRID * 5} height={GRID * 5} fill="url(#grid-minor)" />
            <circle cx={0} cy={0} r={1.6} fill="#94a3b8" />
          </pattern>
        </defs>

        {/* Infinite snapped grid backdrop */}
        <rect
          x={viewBox.x - 1000}
          y={viewBox.y - 1000}
          width={viewBox.w + 2000}
          height={viewBox.h + 2000}
          fill="#fbfcfd"
        />
        <rect
          x={viewBox.x - 1000}
          y={viewBox.y - 1000}
          width={viewBox.w + 2000}
          height={viewBox.h + 2000}
          fill="url(#grid-major)"
        />

        {/* Wires */}
        <g className="layer-wires">
          {wires.map((w) => {
            const isSel = selectedWireIds.has(w.id);
            return (
              <g key={w.id}>
                <line
                  x1={w.x1}
                  y1={w.y1}
                  x2={w.x2}
                  y2={w.y2}
                  stroke={isSel ? '#2563eb' : '#15803d'}
                  strokeWidth={isSel ? 3.2 : 2.1}
                  strokeLinecap="square"
                />
              </g>
            );
          })}
        </g>

        {/* Junction dots */}
        <g className="layer-junctions">
          {junctionDots.map((dot, idx) => (
            <circle
              key={`${dot.x},${dot.y}-${idx}`}
              cx={dot.x}
              cy={dot.y}
              r={3.8}
              fill="#15803d"
            />
          ))}
        </g>

        {/* Components */}
        <g className="layer-components">
          {components.map((comp) => (
            <SchematicSymbol
              key={comp.id}
              component={comp}
              selected={selectedCompIds.has(comp.id)}
              onPointerDown={handleComponentPointerDown}
            />
          ))}
        </g>

        {/* Pin snap dots in Wire mode (especially helpful for Mobile touch tapping!) */}
        {tool === 'wire' && (
          <g className="layer-pins">
            {allPins.map((pin) => {
              const isHot =
                hoveredPin?.componentId === pin.componentId &&
                hoveredPin?.pinId === pin.pinId;
              const isStart =
                wireStart && wireStart.x === pin.x && wireStart.y === pin.y;
              return (
                <circle
                  key={`${pin.componentId}:${pin.pinId}`}
                  cx={pin.x}
                  cy={pin.y}
                  r={isHot || isStart ? 6 : mode === 'mobile' ? 4.8 : 3.2}
                  fill={isStart ? '#16a34a' : isHot ? '#2563eb' : 'rgba(37, 99, 235, 0.25)'}
                  stroke={isStart ? '#14532d' : '#2563eb'}
                  strokeWidth={isHot || isStart ? 2 : 1}
                  style={{ pointerEvents: 'none' }}
                />
              );
            })}
          </g>
        )}

        {/* Active wire start indicator */}
        {tool === 'wire' && wireStart && (
          <circle
            cx={wireStart.x}
            cy={wireStart.y}
            r={6.5}
            fill="rgba(22, 163, 74, 0.22)"
            stroke="#16a34a"
            strokeWidth={2}
            style={{ pointerEvents: 'none' }}
          />
        )}

        {/* Live orthogonal wire preview */}
        {wirePreview.length > 0 && (
          <g style={{ pointerEvents: 'none' }}>
            {wirePreview.map((seg, i) => (
              <line
                key={i}
                x1={seg.x1}
                y1={seg.y1}
                x2={seg.x2}
                y2={seg.y2}
                stroke="#2563eb"
                strokeWidth={2.2}
                strokeDasharray="6 4"
              />
            ))}
          </g>
        )}

        {/* Placement ghost */}
        {ghostComp && <SchematicSymbol component={ghostComp} selected={false} ghost />}
      </svg>

      {/* Subtle status pill for active tool guidance */}
      {(tool === 'wire' || tool === 'multi-select' || tool.startsWith('place:')) && (
        <div className="canvas-hint-pill">
          {tool === 'multi-select'
            ? selectedItems.length === 0
              ? 'Select Together: click multiple items to group them'
              : mode === 'mobile'
                ? `${selectedItems.length} selected · tap more to add/remove, or use Rotate / Delete`
                : `${selectedItems.length} selected · R rotates · M mirrors · D deletes · Esc exits`
            : tool === 'wire'
              ? wireStart
                ? mode === 'mobile'
                  ? 'Tap ending pin or point to connect wire'
                  : 'Click ending pin/point · Tab flips corner · Esc cancels'
                : mode === 'mobile'
                  ? 'Wire mode: tap a starting pin or point'
                  : 'Wire mode: click starting pin or point'
              : mode === 'mobile'
                ? `Tap canvas to place ${tool.replace('place:', '')} (no accidental panning)`
                : `Click canvas to place ${tool.replace('place:', '')} · Esc cancels`}
        </div>
      )}
    </div>
  );
};
