import React, { useState } from 'react';
import { Copy, Check, Link2, Trash2, X } from 'lucide-react';
import { APP_MAP, getActionDef } from '../lib/catalog';
import {
  ConnectionProfile,
  ErrorHandlingMode,
  StepExecutionRecord,
  WorkflowNode,
} from '../types/workflow';
import { AppIcon } from './AppIcon';

type InspectorTab = 'configure' | 'errors' | 'output';

export function StepInspector({
  node,
  allNodes,
  connections,
  lastRecord,
  lastOutput,
  isGoogleConnected,
  onClose,
  onUpdateNode,
  onDeleteNode,
  onOpenConnections,
}: {
  node: WorkflowNode;
  allNodes: WorkflowNode[];
  connections: ConnectionProfile[];
  lastRecord?: StepExecutionRecord;
  lastOutput?: unknown;
  isGoogleConnected: boolean;
  onClose: () => void;
  onUpdateNode: (nodeId: string, updater: (prev: WorkflowNode) => WorkflowNode) => void;
  onDeleteNode: (nodeId: string) => void;
  onOpenConnections: () => void;
}) {
  const [tab, setTab] = useState<InspectorTab>('configure');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  const appDef = APP_MAP[node.app];
  const actionDef = getActionDef(node.app, node.action);
  const upstreamNodes = allNodes.filter((n) => n.id !== node.id);
  const matchingConnections = appDef?.connectionProvider
    ? connections.filter((c) => c.provider === appDef.connectionProvider)
    : [];

  const handleInsertToken = async (token: string) => {
    if (focusedField) {
      onUpdateNode(node.id, (prev) => ({
        ...prev,
        config: {
          ...prev.config,
          [focusedField]: `${String(prev.config[focusedField] ?? '')}${token}`,
        },
      }));
      return;
    }
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <aside className="w-full md:w-[340px] lg:w-[360px] shrink-0 bg-white border-l border-[#E2E8F0] flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <AppIcon app={node.app} size="sm" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A] truncate">{node.label}</h2>
            <p className="text-[11px] text-[#64748B] truncate font-mono">{node.id} · {appDef?.name}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Segmented tabs */}
      <div className="px-4 py-2.5 border-b border-[#E2E8F0]">
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
          {([
            ['configure', 'Configure'],
            ['errors', 'Errors'],
            ['output', 'Output'],
          ] as Array<[InspectorTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === id
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
        {tab === 'configure' && (
          <>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Step label</label>
              <input
                type="text"
                value={node.label}
                onChange={(e) =>
                  onUpdateNode(node.id, (prev) => ({ ...prev, label: e.target.value.slice(0, 80) }))
                }
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>

            {appDef && appDef.actions.length > 1 && (
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Action</label>
                <select
                  value={node.action}
                  onChange={(e) => {
                    const nextAction = getActionDef(node.app, e.target.value);
                    onUpdateNode(node.id, (prev) => ({
                      ...prev,
                      action: e.target.value,
                      config: nextAction ? { ...nextAction.defaultConfig } : prev.config,
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                >
                  {appDef.actions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {appDef?.requiresGoogleAuth && (
              <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#0F172A]">Google Workspace</p>
                  <p className="text-[11px] text-[#64748B]">
                    {isGoogleConnected ? 'Connected in this session' : 'Not connected yet'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenConnections}
                  className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap cursor-pointer"
                >
                  {isGoogleConnected ? 'Manage' : 'Connect'}
                </button>
              </div>
            )}

            {appDef?.connectionProvider && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#334155]">Credential profile</label>
                  <button
                    type="button"
                    onClick={onOpenConnections}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                  >
                    <Link2 className="h-3 w-3" />
                    Add key
                  </button>
                </div>
                <select
                  value={node.connectionId || ''}
                  onChange={(e) =>
                    onUpdateNode(node.id, (prev) => ({
                      ...prev,
                      connectionId: e.target.value || undefined,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                >
                  <option value="">
                    {matchingConnections.length > 0 ? 'Auto-match first saved key' : 'No saved key (inline URL/public)'}
                  </option>
                  {matchingConnections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Dynamic action fields */}
            {actionDef?.fields.map((field) => {
              const value = node.config[field.key] ?? '';
              return (
                <div key={field.key}>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    {field.label}
                  </label>
                  {field.type === 'textarea' ? (
                    <textarea
                      rows={4}
                      value={String(value)}
                      placeholder={field.placeholder}
                      onFocus={() => setFocusedField(field.key)}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: { ...prev.config, [field.key]: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs font-mono leading-relaxed bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] resize-y"
                    />
                  ) : field.type === 'select' ? (
                    <select
                      value={String(value)}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: { ...prev.config, [field.key]: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                    >
                      {field.options?.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type === 'number' ? 'number' : 'text'}
                      value={String(value)}
                      placeholder={field.placeholder}
                      onFocus={() => setFocusedField(field.key)}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: {
                            ...prev.config,
                            [field.key]:
                              field.type === 'number' ? Number(e.target.value) : e.target.value,
                          },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                    />
                  )}
                </div>
              );
            })}

            {/* Upstream variable helper */}
            {node.app !== 'trigger' && upstreamNodes.length > 0 && (
              <div className="pt-3 border-t border-[#E2E8F0]">
                <p className="text-[11px] font-medium text-[#475569] mb-2">
                  Insert upstream variable {focusedField ? `into "${focusedField}"` : '(click to copy)'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {upstreamNodes.map((u) => {
                    const token = `{{${u.id}.summary}}`;
                    const altToken = u.app === 'trigger' ? `{{${u.id}.title}}` : token;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => void handleInsertToken(altToken)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] rounded-md transition-colors cursor-pointer"
                      >
                        {copiedToken === altToken ? (
                          <Check className="h-3 w-3 text-[#16A34A]" />
                        ) : (
                          <Copy className="h-3 w-3 text-[#64748B]" />
                        )}
                        {altToken}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'errors' && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">
                On step failure
              </label>
              <div className="space-y-2">
                {([
                  ['stop', 'Stop workflow', 'Abort remaining steps and mark run as failed.'],
                  ['continue', 'Continue & pass error', 'Pass error object downstream and keep running.'],
                  ['branch', 'Route to error branch', 'Follow wires connected to the red error port.'],
                ] as Array<[ErrorHandlingMode, string, string]>).map(([mode, title, desc]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onUpdateNode(node.id, (prev) => ({
                        ...prev,
                        errorPolicy: { ...prev.errorPolicy, onError: mode },
                      }))
                    }
                    className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      node.errorPolicy.onError === mode
                        ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                        : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#0F172A]">{title}</p>
                    <p className="text-[11px] text-[#64748B] mt-0.5">{desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Max retries</label>
                <select
                  value={node.errorPolicy.maxRetries}
                  onChange={(e) =>
                    onUpdateNode(node.id, (prev) => ({
                      ...prev,
                      errorPolicy: {
                        ...prev.errorPolicy,
                        maxRetries: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg tabular-nums"
                >
                  <option value={0}>0 (no retry)</option>
                  <option value={1}>1 retry</option>
                  <option value={2}>2 retries</option>
                  <option value={3}>3 retries</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Backoff (ms)</label>
                <input
                  type="number"
                  min={100}
                  max={5000}
                  step={100}
                  value={node.errorPolicy.retryDelayMs}
                  onChange={(e) =>
                    onUpdateNode(node.id, (prev) => ({
                      ...prev,
                      errorPolicy: {
                        ...prev.errorPolicy,
                        retryDelayMs: Math.max(100, Math.min(5000, Number(e.target.value) || 500)),
                      },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Timeout (ms)
              </label>
              <input
                type="number"
                min={1000}
                max={25000}
                step={1000}
                value={node.errorPolicy.timeoutMs}
                onChange={(e) =>
                  onUpdateNode(node.id, (prev) => ({
                    ...prev,
                    errorPolicy: {
                      ...prev.errorPolicy,
                      timeoutMs: Math.max(1000, Math.min(25000, Number(e.target.value) || 12000)),
                    },
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg tabular-nums"
              />
            </div>
          </div>
        )}

        {tab === 'output' && (
          <div className="space-y-3">
            {lastRecord ? (
              <>
                <div className="flex items-center justify-between text-xs pb-2 border-b border-[#E2E8F0]">
                  <span
                    className={`font-semibold ${
                      lastRecord.status === 'succeeded' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {lastRecord.status === 'succeeded' ? 'Succeeded' : 'Failed'}
                  </span>
                  <span className="font-mono text-[#64748B] tabular-nums">
                    HTTP {lastRecord.httpStatus || '—'} · {lastRecord.durationMs}ms · {lastRecord.attempts}{' '}
                    {lastRecord.attempts === 1 ? 'try' : 'tries'}
                  </span>
                </div>
                {lastRecord.errorMessage && (
                  <div className="p-2.5 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
                    {lastRecord.errorMessage}
                  </div>
                )}
                <div>
                  <p className="text-[11px] font-medium text-[#475569] mb-1">Response payload</p>
                  <pre className="p-3 text-[11px] font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg overflow-auto max-h-72 text-[#0F172A] whitespace-pre-wrap break-all">
                    {lastOutput !== undefined
                      ? typeof lastOutput === 'string'
                        ? lastOutput
                        : JSON.stringify(lastOutput, null, 2)
                      : lastRecord.outputPreview || '(empty)'}
                  </pre>
                </div>
              </>
            ) : (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#0F172A] mb-1">No test output yet</p>
                <p className="text-xs text-[#64748B]">
                  Click Test Run in the top bar to execute this step live and inspect its response here.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer actions */}
      <div className="px-4 py-3 border-t border-[#E2E8F0] flex items-center justify-between">
        <button
          type="button"
          onClick={() => onDeleteNode(node.id)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626] hover:text-[#B91C1C] px-2.5 py-1.5 rounded-md hover:bg-[#FEF2F2] transition-colors cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Remove step
        </button>
        <span className="text-[11px] text-[#64748B] font-mono tabular-nums">
          x:{node.position.x} y:{node.position.y}
        </span>
      </div>
    </aside>
  );
}
