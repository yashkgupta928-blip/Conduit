import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LayoutGrid,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { APP_MAP, getActionDef } from '../lib/catalog';
import { StepRunStatus, Workflow, WorkflowEdge, WorkflowNode } from '../types/workflow';
import { AppIcon } from './AppIcon';

export const NODE_WIDTH = 232;
const INPUT_PORT_Y = 52;
const SUCCESS_PORT_Y = 38;
const ERROR_PORT_Y = 66;

interface DragState {
  type: 'pan' | 'node';
  nodeId?: string;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
}

function getStatusMeta(status: StepRunStatus) {
  switch (status) {
    case 'running':
      return {
        label: 'Running',
        border: 'border-[#2563EB]',
        text: 'text-[#1D4ED8]',
        Icon: Loader2,
        spin: true,
      };
    case 'retrying':
      return {
        label: 'Retrying',
        border: 'border-[#D97706]',
        text: 'text-[#B45309]',
        Icon: RefreshCw,
        spin: true,
      };
    case 'succeeded':
      return {
        label: 'Succeeded',
        border: 'border-[#16A34A]',
        text: 'text-[#15803D]',
        Icon: CheckCircle2,
        spin: false,
      };
    case 'failed':
      return {
        label: 'Failed',
        border: 'border-[#DC2626]',
        text: 'text-[#B91C1C]',
        Icon: AlertCircle,
        spin: false,
      };
    case 'queued':
      return {
        label: 'Queued',
        border: 'border-[#94A3B8]',
        text: 'text-[#475569]',
        Icon: Clock,
        spin: false,
      };
    case 'skipped':
      return {
        label: 'Skipped',
        border: 'border-[#CBD5E1]',
        text: 'text-[#64748B]',
        Icon: Minus,
        spin: false,
      };
    default:
      return null;
  }
}

export function WorkflowCanvas({
  workflow,
  selectedNodeId,
  nodeStatuses,
  activeEdgeIds,
  onSelectNode,
  onMoveNode,
  onMoveNodeEnd,
  onConnectEdge,
  onDeleteEdge,
  onAutoLayout,
  onOpenNodeCatalog,
}: {
  workflow: Workflow;
  selectedNodeId: string | null;
  nodeStatuses: Record<string, StepRunStatus>;
  activeEdgeIds: string[];
  onSelectNode: (id: string | null) => void;
  onMoveNode: (id: string, pos: { x: number; y: number }) => void;
  onMoveNodeEnd: () => void;
  onConnectEdge: (source: string, target: string, port: 'success' | 'error') => void;
  onDeleteEdge: (edgeId: string) => void;
  onAutoLayout: () => void;
  onOpenNodeCatalog: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [pendingWire, setPendingWire] = useState<{ source: string; port: 'success' | 'error' } | null>(null);
  const [pointerWorld, setPointerWorld] = useState({ x: 0, y: 0 });
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom]
  );

  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      if (pendingWire) {
        setPointerWorld(clientToWorld(e.clientX, e.clientY));
      }
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const moved = drag.moved || Math.hypot(dx, dy) > 3;

      if (drag.type === 'pan') {
        setPan({ x: drag.originX + dx, y: drag.originY + dy });
        if (moved !== drag.moved) setDrag({ ...drag, moved });
      } else if (drag.type === 'node' && drag.nodeId) {
        const nextX = Math.max(16, Math.round(drag.originX + dx / zoom));
        const nextY = Math.max(16, Math.round(drag.originY + dy / zoom));
        onMoveNode(drag.nodeId, { x: nextX, y: nextY });
        if (moved !== drag.moved) setDrag({ ...drag, moved });
      }
    },
    [clientToWorld, drag, onMoveNode, pendingWire, zoom]
  );

  const handlePointerUp = useCallback(() => {
    if (drag?.type === 'node' && drag.moved) {
      onMoveNodeEnd();
    }
    setDrag(null);
  }, [drag, onMoveNodeEnd]);

  useEffect(() => {
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [handlePointerMove, handlePointerUp]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.canvasSurface) {
      return;
    }
    if (pendingWire) {
      setPendingWire(null);
      return;
    }
    onSelectNode(null);
    setDrag({
      type: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false,
    });
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: WorkflowNode) => {
    e.stopPropagation();
    onSelectNode(node.id);
    setDrag({
      type: 'node',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      originX: node.position.x,
      originY: node.position.y,
      moved: false,
    });
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setZoom((prev) => Math.max(0.5, Math.min(1.5, Number((prev + delta).toFixed(2)))));
    }
  };

  const nodeMap = new Map(workflow.nodes.map((n) => [n.id, n]));

  const buildCurve = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = Math.max(56, Math.abs(x2 - x1) * 0.45);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  };

  const renderEdge = (edge: WorkflowEdge) => {
    const source = nodeMap.get(edge.source);
    const target = nodeMap.get(edge.target);
    if (!source || !target) return null;

    const x1 = source.position.x + NODE_WIDTH;
    const y1 = source.position.y + (edge.port === 'error' ? ERROR_PORT_Y : SUCCESS_PORT_Y);
    const x2 = target.position.x;
    const y2 = target.position.y + INPUT_PORT_Y;
    const path = buildCurve(x1, y1, x2, y2);
    const isActive = activeEdgeIds.includes(edge.id);
    const isHovered = hoveredEdgeId === edge.id;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;

    const stroke =
      edge.port === 'error'
        ? isActive
          ? '#DC2626'
          : isHovered
            ? '#B91C1C'
            : '#F87171'
        : isActive
          ? '#2563EB'
          : isHovered
            ? '#0F172A'
            : '#94A3B8';

    return (
      <g
        key={edge.id}
        onMouseEnter={() => setHoveredEdgeId(edge.id)}
        onMouseLeave={() => setHoveredEdgeId(null)}
        className="cursor-pointer"
        onClick={(ev) => {
          ev.stopPropagation();
          onDeleteEdge(edge.id);
        }}
      >
        <path d={path} fill="none" stroke="transparent" strokeWidth={16} />
        <path
          d={path}
          fill="none"
          stroke={stroke}
          strokeWidth={isActive ? 2.5 : isHovered ? 2.2 : 1.75}
          className={isActive ? 'animate-wire-flow' : ''}
        />
        {edge.port === 'error' && (
          <text
            x={midX}
            y={midY - 6}
            textAnchor="middle"
            className="fill-[#B91C1C] text-[10px] font-medium select-none pointer-events-none"
          >
            on error
          </text>
        )}
        {isHovered && (
          <g transform={`translate(${midX}, ${midY})`}>
            <circle r={10} fill="#FFFFFF" stroke="#DC2626" strokeWidth={1.25} />
            <line x1={-3.5} y1={-3.5} x2={3.5} y2={3.5} stroke="#DC2626" strokeWidth={1.5} />
            <line x1={3.5} y1={-3.5} x2={-3.5} y2={3.5} stroke="#DC2626" strokeWidth={1.5} />
          </g>
        )}
      </g>
    );
  };

  const pendingSourceNode = pendingWire ? nodeMap.get(pendingWire.source) : undefined;

  return (
    <div
      ref={containerRef}
      onPointerDown={handleCanvasPointerDown}
      onWheel={handleWheel}
      data-canvas-surface="true"
      className="relative flex-1 overflow-hidden studio-dot-grid select-none cursor-grab active:cursor-grabbing"
    >
      {/* Transformed world layer */}
      <div
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        data-canvas-surface="true"
        className="absolute inset-0 w-[3000px] h-[2000px]"
      >
        <svg className="absolute inset-0 w-[3000px] h-[2000px] overflow-visible pointer-events-auto">
          {workflow.edges.map(renderEdge)}
          {pendingWire && pendingSourceNode && (
            <path
              d={buildCurve(
                pendingSourceNode.position.x + NODE_WIDTH,
                pendingSourceNode.position.y + (pendingWire.port === 'error' ? ERROR_PORT_Y : SUCCESS_PORT_Y),
                pointerWorld.x,
                pointerWorld.y
              )}
              fill="none"
              stroke={pendingWire.port === 'error' ? '#DC2626' : '#2563EB'}
              strokeWidth={2}
              strokeDasharray="5 5"
              className="pointer-events-none"
            />
          )}
        </svg>

        {workflow.nodes.map((node) => {
          const entry = APP_MAP[node.app];
          const actionDef = getActionDef(node.app, node.action);
          const isSelected = selectedNodeId === node.id;
          const runStatus = nodeStatuses[node.id] || 'idle';
          const statusMeta = getStatusMeta(runStatus);
          const StatusIcon = statusMeta?.Icon;

          return (
            <div
              key={node.id}
              onPointerDown={(e) => handleNodePointerDown(e, node)}
              style={{
                left: node.position.x,
                top: node.position.y,
                width: NODE_WIDTH,
              }}
              className={`absolute bg-white rounded-lg border transition-shadow duration-150 cursor-pointer ${
                statusMeta
                  ? `${statusMeta.border} shadow-sm`
                  : isSelected
                    ? 'border-[#2563EB] ring-2 ring-[#2563EB]/15 shadow-sm'
                    : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
              }`}
            >
              {/* Input port (hidden on triggers) */}
              {node.app !== 'trigger' && (
                <button
                  type="button"
                  title="Connect incoming wire here"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (pendingWire && pendingWire.source !== node.id) {
                      onConnectEdge(pendingWire.source, node.id, pendingWire.port);
                      setPendingWire(null);
                    }
                  }}
                  style={{ top: INPUT_PORT_Y - 7 }}
                  className={`absolute -left-[7px] h-3.5 w-3.5 rounded-full border-2 bg-white transition-transform hover:scale-125 cursor-crosshair ${
                    pendingWire && pendingWire.source !== node.id
                      ? 'border-[#2563EB] ring-4 ring-[#2563EB]/20'
                      : 'border-[#94A3B8]'
                  }`}
                  aria-label={`Input port for ${node.label}`}
                />
              )}

              {/* Success output port */}
              <button
                type="button"
                title="Drag or click to wire next step (success)"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingWire(
                    pendingWire?.source === node.id && pendingWire.port === 'success'
                      ? null
                      : { source: node.id, port: 'success' }
                  );
                  setPointerWorld({ x: node.position.x + NODE_WIDTH + 60, y: node.position.y + SUCCESS_PORT_Y });
                }}
                style={{ top: SUCCESS_PORT_Y - 7 }}
                className={`absolute -right-[7px] h-3.5 w-3.5 rounded-full border-2 bg-white transition-transform hover:scale-125 cursor-crosshair ${
                  pendingWire?.source === node.id && pendingWire.port === 'success'
                    ? 'border-[#16A34A] ring-4 ring-[#16A34A]/20'
                    : 'border-[#16A34A]'
                }`}
                aria-label={`Success output port for ${node.label}`}
              />

              {/* Error output port */}
              {node.app !== 'trigger' && (
                <button
                  type="button"
                  title="Wire fallback error route"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingWire(
                      pendingWire?.source === node.id && pendingWire.port === 'error'
                        ? null
                        : { source: node.id, port: 'error' }
                    );
                    setPointerWorld({ x: node.position.x + NODE_WIDTH + 60, y: node.position.y + ERROR_PORT_Y });
                  }}
                  style={{ top: ERROR_PORT_Y - 7 }}
                  className={`absolute -right-[7px] h-3.5 w-3.5 rounded-full border-2 bg-white transition-transform hover:scale-125 cursor-crosshair ${
                    pendingWire?.source === node.id && pendingWire.port === 'error'
                      ? 'border-[#DC2626] ring-4 ring-[#DC2626]/20'
                      : 'border-[#DC2626]'
                  }`}
                  aria-label={`Error output port for ${node.label}`}
                />
              )}

              <div className="p-3.5">
                <div className="flex items-start gap-2.5 mb-2.5">
                  <AppIcon app={node.app} size="md" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[13px] font-semibold text-[#0F172A] truncate leading-snug">
                      {node.label}
                    </h3>
                    <p className="text-[11px] text-[#64748B] truncate leading-snug mt-0.5">
                      {entry?.name || node.app} · {actionDef?.label || node.action}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] text-[11px]">
                  <span className="font-mono text-[#64748B] truncate tabular-nums">
                    {node.errorPolicy.maxRetries > 0
                      ? `${node.errorPolicy.maxRetries} ${node.errorPolicy.maxRetries === 1 ? 'retry' : 'retries'}`
                      : 'no retry'}
                    {' · '}
                    {node.errorPolicy.onError === 'branch'
                      ? 'branch'
                      : node.errorPolicy.onError === 'continue'
                        ? 'continue'
                        : 'stop'}
                  </span>

                  {statusMeta && StatusIcon ? (
                    <span className={`inline-flex items-center gap-1 font-medium shrink-0 ${statusMeta.text}`}>
                      <StatusIcon className={`h-3 w-3 ${statusMeta.spin ? 'animate-spin' : ''}`} />
                      {statusMeta.label}
                    </span>
                  ) : (
                    <span className="font-mono text-[#94A3B8] shrink-0 text-[10px]">{node.id}</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Empty state */}
      {workflow.nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="pointer-events-auto bg-white border border-[#E2E8F0] rounded-xl p-8 text-center max-w-sm">
            <h3 className="font-display text-base font-semibold text-[#0F172A] mb-1.5">
              Empty workflow canvas
            </h3>
            <p className="text-sm text-[#475569] mb-5">
              Generate a multi-step flow with AI above, or add your first trigger node to start wiring.
            </p>
            <button
              type="button"
              onClick={onOpenNodeCatalog}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add first step
            </button>
          </div>
        </div>
      )}

      {/* Wiring instruction hint */}
      {pendingWire && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-[#0F172A] text-white text-xs px-4 py-2 rounded-lg flex items-center gap-3 shadow-md">
          <span>
            Click an input port on any target node to connect{' '}
            <strong>{pendingWire.port === 'error' ? 'on error' : 'success'}</strong> wire.
          </span>
          <button
            type="button"
            onClick={() => setPendingWire(null)}
            className="text-[#CBD5E1] hover:text-white underline cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Bottom-left canvas toolbar */}
      <div className="absolute bottom-4 left-4 flex items-center gap-1 bg-white border border-[#E2E8F0] rounded-lg p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
          aria-label="Zoom out"
          className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="px-2 text-xs font-mono text-[#475569] tabular-nums w-12 text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
          aria-label="Zoom in"
          className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <span className="w-px h-4 bg-[#E2E8F0] mx-0.5" />
        <button
          type="button"
          onClick={() => {
            setPan({ x: 24, y: 24 });
            setZoom(1);
          }}
          title="Reset view"
          className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onAutoLayout}
          title="Auto-arrange nodes"
          className="h-7 px-2 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          Tidy
        </button>
      </div>

      {/* Bottom-right port legend */}
      <div className="hidden sm:flex absolute bottom-4 right-4 items-center gap-4 bg-white/95 border border-[#E2E8F0] rounded-lg px-3 py-1.5 text-[11px] text-[#475569]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-[#16A34A] bg-white" />
          Success port
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-[#DC2626] bg-white" />
          Error port
        </span>
        <span className="inline-flex items-center gap-1 text-[#64748B]">
          <Trash2 className="h-3 w-3" />
          Click wire to remove
        </span>
      </div>
    </div>
  );
}
