import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ExecutionRun, RunStatus } from '../types/workflow';
import { AppIcon } from './AppIcon';

type FilterStatus = 'all' | RunStatus;

function StatusLabel({ status }: { status: RunStatus }) {
  if (status === 'succeeded') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Succeeded
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309]">
        <AlertCircle className="h-3.5 w-3.5" />
        Partial
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C]">
        <XCircle className="h-3.5 w-3.5" />
        Failed
      </span>
    );
  }
  return <span className="text-xs font-medium text-[#2563EB]">Running</span>;
}

export function LogsPanel({
  runs,
  compact = false,
  onDeleteRun,
  onRunNow,
}: {
  runs: ExecutionRun[];
  compact?: boolean;
  onDeleteRun: (runId: string) => void;
  onRunNow?: () => void;
}) {
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [queryText, setQueryText] = useState('');
  const [expandedRunId, setExpandedRunId] = useState<string | null>(runs[0]?.id ?? null);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return runs.filter((run) => {
      if (filter !== 'all' && run.status !== filter) return false;
      if (!q) return true;
      return (
        run.workflowName.toLowerCase().includes(q) ||
        run.steps.some(
          (s) =>
            s.label.toLowerCase().includes(q) ||
            s.errorMessage.toLowerCase().includes(q) ||
            s.app.toLowerCase().includes(q)
        )
      );
    });
  }, [runs, filter, queryText]);

  const formatTime = (ms: number) =>
    new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

  return (
    <div className={`flex flex-col h-full bg-white ${compact ? '' : 'p-6 md:p-8 max-w-6xl mx-auto w-full'}`}>
      {!compact && (
        <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
              Execution Logs
            </h1>
            <p className="text-sm text-[#475569] mt-1">
              Inspect every workflow run, retry attempt, response payload, and handled error.
            </p>
          </div>
          {onRunNow && (
            <button
              type="button"
              onClick={onRunNow}
              className="px-4 py-2 text-sm font-medium text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Run current workflow
            </button>
          )}
        </div>
      )}

      {/* Filter bar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${compact ? 'px-4 py-2.5 border-b border-[#E2E8F0]' : 'mb-4'}`}>
        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
          {([
            ['all', 'All'],
            ['succeeded', 'Succeeded'],
            ['partial', 'Partial'],
            ['failed', 'Failed'],
          ] as Array<[FilterStatus, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filter === id
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 max-w-xs min-w-[180px]">
          <Search className="h-3.5 w-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Filter by workflow, step, or error..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Run table */}
      <div className={`flex-1 overflow-y-auto studio-scroll ${compact ? '' : 'border border-[#E2E8F0] rounded-xl'}`}>
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-[#0F172A] mb-1">No execution logs yet</p>
            <p className="text-xs text-[#64748B]">
              {runs.length > 0
                ? 'No runs match the current search or status filter.'
                : 'Click Test Run on a workflow to record real-time step inputs, outputs, and timings here.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {filtered.map((run) => {
              const isOpen = expandedRunId === run.id;
              return (
                <div key={run.id} className="bg-white">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setExpandedRunId(isOpen ? null : run.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpandedRunId(isOpen ? null : run.id);
                      }
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 text-[#64748B] shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-[#64748B] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0F172A] truncate">
                          {run.workflowName}
                        </p>
                        <p className="text-[11px] text-[#64748B] font-mono tabular-nums truncate">
                          {formatTime(run.createdAtMs)} · {run.stepCount} steps
                          {run.failedStepCount > 0 ? ` · ${run.failedStepCount} failed` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <StatusLabel status={run.status} />
                      <span className="text-xs font-mono text-[#475569] tabular-nums w-16 text-right">
                        {run.durationMs}ms
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteRun(run.id);
                        }}
                        aria-label={`Delete run ${run.id}`}
                        className="p-1 text-[#94A3B8] hover:text-[#DC2626] rounded cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 bg-[#F8FAFC] border-t border-[#F1F5F9] space-y-2.5">
                      {run.steps.map((step, idx) => (
                        <div
                          key={`${step.nodeId}_${idx}`}
                          className="bg-white border border-[#E2E8F0] rounded-lg p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <AppIcon app={step.app} size="sm" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#0F172A] truncate">
                                  {idx + 1}. {step.label}
                                </p>
                                <p className="text-[11px] font-mono text-[#64748B] truncate">
                                  {step.nodeId} · {step.action}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                              <span
                                className={
                                  step.status === 'succeeded'
                                    ? 'text-[#15803D] font-semibold'
                                    : 'text-[#B91C1C] font-semibold'
                                }
                              >
                                {step.status === 'succeeded' ? 'OK' : 'ERR'} ({step.httpStatus || '—'})
                              </span>
                              <span className="text-[#64748B]">{step.attempts} try</span>
                              <span className="text-[#64748B]">{step.durationMs}ms</span>
                            </div>
                          </div>

                          {step.errorMessage && (
                            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-2.5 py-1.5 mb-2">
                              {step.errorMessage}
                            </p>
                          )}

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            <div>
                              <p className="text-[10px] font-medium text-[#64748B] mb-1">Input</p>
                              <pre className="p-2 text-[11px] font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md overflow-auto max-h-36 text-[#334155] whitespace-pre-wrap break-all">
                                {step.inputPreview || '{}'}
                              </pre>
                            </div>
                            <div>
                              <p className="text-[10px] font-medium text-[#64748B] mb-1">Output</p>
                              <pre className="p-2 text-[11px] font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-md overflow-auto max-h-36 text-[#0F172A] whitespace-pre-wrap break-all">
                                {step.outputPreview || '{}'}
                              </pre>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
