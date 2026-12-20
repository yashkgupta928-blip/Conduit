import React from 'react';
import { ArrowRight, Cloud, HardDrive, Loader2 } from 'lucide-react';
import { GoogleLogoSvg } from './AppIcon';

export function EntryGate({
  onSelectCloud,
  onSelectLocal,
  isSigningIn,
  authNotice,
}: {
  onSelectCloud: () => void;
  onSelectLocal: () => void;
  isSigningIn: boolean;
  authNotice: string | null;
}) {
  return (
    <div className="min-h-screen studio-dot-grid flex flex-col">
      <header className="w-full px-6 md:px-10 py-5 flex items-center justify-between gap-8 border-b border-[#E2E8F0] bg-white/90 backdrop-blur-sm">
        <span className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">
          Conduit
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm text-[#475569]">
          <span className="whitespace-nowrap shrink-0">Visual canvas</span>
          <span className="text-[#CBD5E1]" aria-hidden="true">/</span>
          <span className="whitespace-nowrap shrink-0">AI builder</span>
          <span className="text-[#CBD5E1]" aria-hidden="true">/</span>
          <span className="whitespace-nowrap shrink-0">Live testing</span>
        </nav>
        <button
          type="button"
          onClick={onSelectLocal}
          className="px-4 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Open Local Studio
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-medium text-[#2563EB] mb-3 tracking-wide">
              Automation workflow studio
            </p>
            <h1 className="font-display text-4xl md:text-[2.75rem] font-bold tracking-tight text-[#0F172A] leading-[1.1] mb-4 [text-wrap:balance]">
              Build, test, and debug multi-step automations with AI.
            </h1>
            <p className="text-base text-[#475569] leading-relaxed max-w-xl">
              Wire HTTP APIs, Google Workspace, GitHub, Notion, Linear, Slack, Discord, and email webhooks on a visual canvas with retry policies and step-by-step execution logs. Choose where your workspace lives.
            </p>
          </div>

          {authNotice && (
            <div className="mb-6 px-4 py-3 text-sm text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
              {authNotice}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8]">
                    <Cloud className="h-5 w-5" />
                  </span>
                  <span className="text-xs text-[#64748B]">Free &amp; Pro plans</span>
                </div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A] mb-2">
                  Cloud Workspace
                </h2>
                <p className="text-sm text-[#475569] leading-relaxed mb-5">
                  Sign in with Google to sync workflows, execution history, and plan quotas across sessions. Enables direct Gmail, Google Sheets, and Google Calendar steps with user confirmation.
                </p>
                <ul className="space-y-2 text-xs text-[#475569] mb-8">
                  <li>Private cloud database scoped to your account</li>
                  <li>Free tier (3 workflows · 50 runs/mo) or Pro tier</li>
                  <li>Connected Google Workspace actions included</li>
                </ul>
              </div>

              <button
                type="button"
                onClick={onSelectCloud}
                disabled={isSigningIn}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] hover:border-[#94A3B8] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <GoogleLogoSvg className="h-4 w-4 shrink-0" />
                    Sign in with Google
                  </>
                )}
              </button>
            </section>

            <section className="bg-white border border-[#E2E8F0] rounded-xl p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#F1F5F9] border border-[#CBD5E1] text-[#0F172A]">
                    <HardDrive className="h-5 w-5" />
                  </span>
                  <span className="text-xs text-[#64748B]">No sign-in required</span>
                </div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A] mb-2">
                  Local-Only Studio
                </h2>
                <p className="text-sm text-[#475569] leading-relaxed mb-5">
                  Keep workflows, personal API keys, webhook URLs, and execution logs strictly in your browser storage. Outbound API calls run through a stateless proxy with zero key persistence.
                </p>
                <ul className="space-y-2 text-xs text-[#475569] mb-8">
                  <li>Instant launch with zero account creation</li>
                  <li>Unlimited local workflows and JSON backup export</li>
                  <li>Personal API keys stay inside this browser</li>
                </ul>
              </div>

              <button
                type="button"
                onClick={onSelectLocal}
                disabled={isSigningIn}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                Start in Local Mode
                <ArrowRight className="h-4 w-4" />
              </button>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
