import React, { useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { getProviderLabel } from '../lib/catalog';
import { generateId } from '../lib/storage';
import { ConnectionProfile, ConnectionProvider, StorageMode, Workflow } from '../types/workflow';
import { AppIcon, GoogleLogoSvg } from './AppIcon';

const PROVIDERS: Array<{ id: ConnectionProvider; placeholderUrl: string; secretLabel: string; secretPlaceholder: string }> = [
  { id: 'github', placeholderUrl: 'https://api.github.com', secretLabel: 'Personal access token', secretPlaceholder: 'ghp_...' },
  { id: 'notion', placeholderUrl: 'https://api.notion.com/v1', secretLabel: 'Internal integration token', secretPlaceholder: 'ntn_...' },
  { id: 'linear', placeholderUrl: 'https://api.linear.app/graphql', secretLabel: 'Linear API key', secretPlaceholder: 'lin_api_...' },
  { id: 'slack', placeholderUrl: 'https://hooks.slack.com/services/...', secretLabel: 'Webhook URL (optional if set as URL)', secretPlaceholder: 'https://hooks.slack.com/...' },
  { id: 'discord', placeholderUrl: 'https://discord.com/api/webhooks/...', secretLabel: 'Webhook URL (optional if set as URL)', secretPlaceholder: 'https://discord.com/api/webhooks/...' },
  { id: 'email', placeholderUrl: 'https://api.resend.com/emails', secretLabel: 'Resend API key / bearer token', secretPlaceholder: 're_...' },
  { id: 'http', placeholderUrl: 'https://api.example.com', secretLabel: 'Bearer token / API key', secretPlaceholder: 'Bearer secret...' },
];

export function ConnectionsView({
  storageMode,
  ownerId,
  connections,
  workflows,
  googleEmail,
  isGoogleConnected,
  isConnectingGoogle,
  onConnectGoogle,
  onDisconnectGoogle,
  onSaveConnection,
  onDeleteConnection,
  onImportWorkflows,
}: {
  storageMode: StorageMode;
  ownerId: string;
  connections: ConnectionProfile[];
  workflows: Workflow[];
  googleEmail: string | null;
  isGoogleConnected: boolean;
  isConnectingGoogle: boolean;
  onConnectGoogle: () => void;
  onDisconnectGoogle: () => void;
  onSaveConnection: (conn: ConnectionProfile, isNew: boolean) => Promise<void>;
  onDeleteConnection: (id: string) => Promise<void>;
  onImportWorkflows: (items: Workflow[]) => Promise<void>;
}) {
  const [provider, setProvider] = useState<ConnectionProvider>('github');
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [notes, setNotes] = useState('');
  const [sessionOnly, setSessionOnly] = useState(storageMode === 'cloud');
  const [saving, setSaving] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectedMeta = PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    setFeedback(null);
    const now = Date.now();
    try {
      await onSaveConnection(
        {
          id: generateId('conn'),
          ownerId,
          provider,
          label: label.trim().slice(0, 120),
          baseUrl: baseUrl.trim().slice(0, 500),
          secretKey: secretKey.trim().slice(0, 2048),
          notes: notes.trim().slice(0, 400),
          sessionOnly: storageMode === 'cloud' ? sessionOnly : false,
          createdAtMs: now,
          updatedAtMs: now,
        },
        true
      );
      setLabel('');
      setBaseUrl('');
      setSecretKey('');
      setNotes('');
      setFeedback('Connection profile saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify({ version: 1, workflows }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `conduit-workflows-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { workflows?: Workflow[] } | Workflow[];
      const items = Array.isArray(parsed) ? parsed : parsed.workflows;
      if (!Array.isArray(items) || items.length === 0) {
        setFeedback('Backup file does not contain any valid workflows.');
        return;
      }
      await onImportWorkflows(items);
      setFeedback(`Imported ${items.length} workflow(s).`);
    } catch {
      setFeedback('Could not read backup JSON file.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const maskSecret = (val: string) => {
    if (!val) return 'Not set';
    if (val.length <= 8) return '••••••••';
    return `${val.slice(0, 4)}••••••${val.slice(-4)}`;
  };

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto w-full space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
          Connections Vault
        </h1>
        <p className="text-sm text-[#475569] mt-1">
          {storageMode === 'cloud'
            ? 'Connect Google Workspace for live Gmail, Sheets, and Calendar actions, and store reusable API keys privately in your cloud account or session memory.'
            : 'All personal API keys and webhook URLs stay inside this browser’s local storage and are only sent per request during live tests.'}
        </p>
      </div>

      {/* Google Workspace section */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="h-10 w-10 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] inline-flex items-center justify-center shrink-0">
            <GoogleLogoSvg className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Google Workspace
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              Gmail (read &amp; send) · Google Sheets (read &amp; append) · Google Calendar (list &amp; create)
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              {isGoogleConnected
                ? `Connected as ${googleEmail || 'Google user'} (token held in memory only).`
                : 'Not connected in this session. Access tokens are never persisted to browser storage.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isGoogleConnected ? (
            <>
              <button
                type="button"
                onClick={onConnectGoogle}
                disabled={isConnectingGoogle}
                className="px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
              >
                Reconnect
              </button>
              <button
                type="button"
                onClick={onDisconnectGoogle}
                className="px-3.5 py-2 text-xs font-medium text-[#DC2626] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] cursor-pointer whitespace-nowrap"
              >
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onConnectGoogle}
              disabled={isConnectingGoogle}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {isConnectingGoogle ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GoogleLogoSvg className="h-3.5 w-3.5" />}
              Connect Google Workspace
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Add connection form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-[#0F172A]">
            Add API Key or Webhook
          </h2>

          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">App provider</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as ConnectionProvider)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {getProviderLabel(p.id)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">Connection label</label>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={`Production ${getProviderLabel(provider)}`}
              className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">
              Base URL or Webhook URL
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={selectedMeta.placeholderUrl}
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">
              {selectedMeta.secretLabel}
            </label>
            <input
              type="password"
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              placeholder={selectedMeta.secretPlaceholder}
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">Notes (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Workspace scope or owner"
              className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>

          {storageMode === 'cloud' && (
            <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
              <input
                type="checkbox"
                checked={sessionOnly}
                onChange={(e) => setSessionOnly(e.target.checked)}
                className="mt-0.5 rounded border-[#CBD5E1]"
              />
              <span>Keep this key in session memory only (do not write to cloud database)</span>
            </label>
          )}

          {feedback && (
            <p className="text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
              {feedback}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || !label.trim()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Save connection
          </button>
        </form>

        {/* Saved connections + backup */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Saved connections ({connections.length})
              </h2>
              <span className="text-xs text-[#64748B]">
                {storageMode === 'cloud' ? 'Cloud + session' : 'Browser storage'}
              </span>
            </div>

            {connections.length === 0 ? (
              <div className="py-10 px-6 text-center">
                <p className="text-sm font-medium text-[#0F172A] mb-1">No saved keys yet</p>
                <p className="text-xs text-[#64748B]">
                  Add a GitHub, Notion, Linear, Slack, Discord, Email, or custom API credential on the left to reuse it across steps.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {connections.map((conn) => {
                  const revealed = Boolean(revealedIds[conn.id]);
                  return (
                    <div key={conn.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <AppIcon app={conn.provider} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0F172A] truncate">
                            {conn.label}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {getProviderLabel(conn.provider)}
                            {conn.sessionOnly ? ' · Session only' : ''}
                          </p>
                          {conn.baseUrl && (
                            <p className="text-[11px] font-mono text-[#475569] truncate mt-1">
                              {conn.baseUrl}
                            </p>
                          )}
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[11px] font-mono text-[#334155] break-all">
                              {revealed ? conn.secretKey || 'Not set' : maskSecret(conn.secretKey)}
                            </span>
                            {conn.secretKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedIds((prev) => ({ ...prev, [conn.id]: !prev[conn.id] }))
                                }
                                aria-label={revealed ? 'Hide secret' : 'Reveal secret'}
                                className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                              >
                                {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteConnection(conn.id)}
                        aria-label={`Delete ${conn.label}`}
                        className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] rounded-md hover:bg-[#FEF2F2] cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Workflow backup &amp; migration
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Export or import workflows as JSON to move between Local-Only and Cloud workspaces.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                onChange={(e) => void handleImport(e)}
                className="hidden"
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
