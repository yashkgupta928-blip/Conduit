import React from 'react';
import { Check, Cloud, HardDrive } from 'lucide-react';
import { PLAN_QUOTAS, PlanTier, StorageMode, UserWorkspaceProfile } from '../types/workflow';

function QuotaBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const barColor = pct >= 90 ? 'bg-[#DC2626]' : pct >= 70 ? 'bg-[#D97706]' : 'bg-[#2563EB]';
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1.5">
        <span className="text-[#475569]">{label}</span>
        <span className="font-mono text-[#0F172A] tabular-nums">
          {used} / {limit}
        </span>
      </div>
      <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
        <div className={`h-full ${barColor} rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function PlansView({
  storageMode,
  profile,
  workflowCount,
  runCount,
  onSwitchPlanTier,
  onSwitchToCloud,
  onSwitchToLocal,
}: {
  storageMode: StorageMode;
  profile: UserWorkspaceProfile | null;
  workflowCount: number;
  runCount: number;
  onSwitchPlanTier: (tier: PlanTier) => Promise<void>;
  onSwitchToCloud: () => void;
  onSwitchToLocal: () => void;
}) {
  const currentTier: PlanTier = profile?.planTier || 'free';
  const currentQuota = PLAN_QUOTAS[currentTier];

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto w-full space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
          Storage Mode &amp; Plans
        </h1>
        <p className="text-sm text-[#475569] mt-1">
          Switch between private Local-Only browser storage and Cloud Workspace with Free or Pro plan quotas.
        </p>
      </div>

      {/* Storage mode summary */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="h-10 w-10 rounded-lg bg-[#F1F5F9] border border-[#CBD5E1] text-[#0F172A] inline-flex items-center justify-center shrink-0">
            {storageMode === 'cloud' ? <Cloud className="h-5 w-5 text-[#2563EB]" /> : <HardDrive className="h-5 w-5" />}
          </span>
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Active mode: {storageMode === 'cloud' ? 'Cloud Workspace' : 'Local-Only Studio'}
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {storageMode === 'cloud'
                ? `Signed in as ${profile?.email || 'Google user'} · ${currentQuota.name} plan active`
                : 'Workflows, personal API keys, and logs are stored strictly in this browser.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {storageMode === 'cloud' ? (
            <button
              type="button"
              onClick={onSwitchToLocal}
              className="px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
            >
              Switch to Local-Only
            </button>
          ) : (
            <button
              type="button"
              onClick={onSwitchToCloud}
              className="px-3.5 py-2 text-xs font-medium text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
            >
              Sign in for Cloud Sync
            </button>
          )}
        </div>
      </section>

      {/* Current usage meters in Cloud mode */}
      {storageMode === 'cloud' && profile && (
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Current usage ({profile.monthKey})
            </h2>
            <span className="text-xs text-[#64748B] font-mono tabular-nums">
              Plan limits enforced live
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <QuotaBar label="Cloud workflows" used={workflowCount} limit={currentQuota.maxWorkflows} />
            <QuotaBar label="Monthly test runs" used={profile.runsThisMonth} limit={currentQuota.monthlyRuns} />
            <QuotaBar label="Retained run logs" used={runCount} limit={currentQuota.logRetention} />
          </div>
        </section>
      )}

      {/* Plan cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {(['free', 'pro'] as PlanTier[]).map((tier) => {
          const q = PLAN_QUOTAS[tier];
          const isCurrent = storageMode === 'cloud' && currentTier === tier;
          return (
            <section
              key={tier}
              className={`bg-white rounded-xl p-6 flex flex-col justify-between border ${
                isCurrent ? 'border-[#2563EB]' : 'border-[#E2E8F0]'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <h3 className="font-display text-lg font-semibold text-[#0F172A]">{q.name}</h3>
                  <span className="text-sm font-mono font-semibold text-[#0F172A] tabular-nums">
                    {q.priceLabel}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] mb-5">{q.audience}</p>

                <div className="grid grid-cols-2 gap-3 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg mb-5 text-xs">
                  <div>
                    <p className="text-[#64748B]">Max workflows</p>
                    <p className="font-mono font-semibold text-[#0F172A] tabular-nums mt-0.5">{q.maxWorkflows}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Steps / workflow</p>
                    <p className="font-mono font-semibold text-[#0F172A] tabular-nums mt-0.5">{q.maxStepsPerWorkflow}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Runs / month</p>
                    <p className="font-mono font-semibold text-[#0F172A] tabular-nums mt-0.5">{q.monthlyRuns}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Log retention</p>
                    <p className="font-mono font-semibold text-[#0F172A] tabular-nums mt-0.5">{q.logRetention} runs</p>
                  </div>
                </div>

                <ul className="space-y-2 mb-6">
                  {q.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-xs text-[#475569]">
                      <Check className="h-3.5 w-3.5 text-[#16A34A] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {storageMode === 'cloud' ? (
                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() => void onSwitchPlanTier(tier)}
                  className={`w-full py-2 px-4 text-sm font-medium rounded-lg transition-colors cursor-pointer disabled:cursor-default ${
                    isCurrent
                      ? 'bg-[#F1F5F9] text-[#475569]'
                      : tier === 'pro'
                        ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                        : 'bg-white text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {isCurrent ? 'Current plan' : `Switch to ${q.name} (sandbox)`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSwitchToCloud}
                  className="w-full py-2 px-4 text-sm font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
                >
                  Sign in to use {q.name}
                </button>
              )}
            </section>
          );
        })}
      </div>

      <p className="text-xs text-[#64748B]">
        Plan switching in Cloud Workspace runs in instant preview mode with no credit card required. Local-Only Studio imposes no workflow or run limits.
      </p>
    </div>
  );
}
