import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  FileJson,
  Loader2,
  LogOut,
  Menu,
  Play,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppCatalogEntry, createStarterWorkflow, createWorkspaceTemplate, getActionDef } from './lib/catalog';
import {
  connectWorkspaceAccount,
  getGoogleAccessToken,
  signInWithGoogle,
  signOutAccount,
  subscribeToAuth,
} from './lib/firebase';
import { runWorkflowLive } from './lib/runner';
import {
  createCloudRun,
  currentMonthKey,
  deleteCloudConnection,
  deleteCloudRun,
  deleteCloudWorkflow,
  ensureCloudUserProfile,
  fetchCloudConnections,
  fetchCloudRuns,
  fetchCloudWorkflows,
  generateId,
  getSavedStorageMode,
  incrementCloudRunCounter,
  loadLocalConnections,
  loadLocalRuns,
  loadLocalWorkflows,
  saveLocalConnections,
  saveLocalRuns,
  saveLocalWorkflows,
  saveStorageMode,
  updateCloudPlanTier,
  upsertCloudConnection,
  upsertCloudWorkflow,
} from './lib/storage';
import {
  ConnectionProfile,
  ExecutionRun,
  PendingConfirmation,
  PLAN_QUOTAS,
  PlanTier,
  StepExecutionRecord,
  StepRunStatus,
  StorageMode,
  StudioTab,
  UserWorkspaceProfile,
  Workflow,
  WorkflowNode,
} from './types/workflow';
import { ConfirmModal } from './components/ConfirmModal';
import { ConnectionsView } from './components/ConnectionsView';
import { EntryGate } from './components/EntryGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LogsPanel } from './components/LogsPanel';
import { NodeCatalogModal } from './components/NodeCatalogModal';
import { PlansView } from './components/PlansView';
import { SamplePayloadModal } from './components/SamplePayloadModal';
import { StepInspector } from './components/StepInspector';
import { WorkflowCanvas } from './components/WorkflowCanvas';

function ConduitStudio() {
  const [storageMode, setStorageMode] = useState<StorageMode | null>(() => getSavedStorageMode());
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [googleTokenPresent, setGoogleTokenPresent] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(false);

  const [profile, setProfile] = useState<UserWorkspaceProfile | null>(null);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [connections, setConnections] = useState<ConnectionProfile[]>([]);
  const [runs, setRuns] = useState<ExecutionRun[]>([]);

  const [activeTab, setActiveTab] = useState<StudioTab>('canvas');
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [aiPrompt, setAiPrompt] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const [nodeStatuses, setNodeStatuses] = useState<Record<string, StepRunStatus>>({});
  const [activeEdgeIds, setActiveEdgeIds] = useState<string[]>([]);
  const [lastStepRecords, setLastStepRecords] = useState<Record<string, StepExecutionRecord>>({});
  const [lastStepOutputs, setLastStepOutputs] = useState<Record<string, unknown>>({});
  const [logDrawerOpen, setLogDrawerOpen] = useState(false);

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [payloadOpen, setPayloadOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const [toast, setToast] = useState<{ kind: 'info' | 'success' | 'error'; message: string } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string, kind: 'info' | 'success' | 'error' = 'info') => {
    setToast({ kind, message });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const requestConfirmation = useCallback(
    (req: Omit<PendingConfirmation, 'resolve'>): Promise<boolean> => {
      return new Promise((resolve) => {
        setConfirmation({ ...req, resolve });
      });
    },
    []
  );

  // Subscribe to Firebase auth state
  useEffect(() => {
    const unsub = subscribeToAuth((user, token) => {
      setAuthUser(user);
      setGoogleTokenPresent(Boolean(token));
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load local data when in local mode
  const loadLocalState = useCallback(() => {
    const existing = loadLocalWorkflows();
    const initial = existing.length > 0 ? existing : [createStarterWorkflow('local')];
    if (existing.length === 0) {
      saveLocalWorkflows(initial);
    }
    setWorkflows(initial);
    setActiveWorkflowId((prev) => (prev && initial.some((w) => w.id === prev) ? prev : initial[0].id));
    setConnections(loadLocalConnections());
    setRuns(loadLocalRuns());
    setProfile(null);
    setIsDirty(false);
  }, []);

  // Load cloud data when signed in & in cloud mode
  const loadCloudState = useCallback(
    async (user: User) => {
      setIsLoadingData(true);
      try {
        const userProf = await ensureCloudUserProfile(
          user.uid,
          user.email || '',
          user.displayName || user.email?.split('@')[0] || 'Builder'
        );
        setProfile(userProf);

        const [wfs, conns, runList] = await Promise.all([
          fetchCloudWorkflows(user.uid),
          fetchCloudConnections(user.uid),
          fetchCloudRuns(user.uid, PLAN_QUOTAS[userProf.planTier].logRetention),
        ]);

        if (wfs.length === 0) {
          const starter = createStarterWorkflow(user.uid);
          await upsertCloudWorkflow(user.uid, starter, true);
          setWorkflows([starter]);
          setActiveWorkflowId(starter.id);
        } else {
          setWorkflows(wfs);
          setActiveWorkflowId((prev) => (prev && wfs.some((w) => w.id === prev) ? prev : wfs[0].id));
        }

        // Preserve any session-only connections already entered
        setConnections((prev) => {
          const sessionOnes = prev.filter((c) => c.sessionOnly);
          return [...sessionOnes, ...conns];
        });
        setRuns(runList);
        setIsDirty(false);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load cloud workspace.';
        showToast(message.includes('Quota') ? 'Cloud daily quota reached. Switch to Local mode temporarily.' : 'Could not load cloud workspace data.', 'error');
      } finally {
        setIsLoadingData(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (!authReady) return;
    if (storageMode === 'local') {
      loadLocalState();
    } else if (storageMode === 'cloud' && authUser) {
      void loadCloudState(authUser);
    }
  }, [authReady, storageMode, authUser, loadLocalState, loadCloudState]);

  const ownerId = storageMode === 'cloud' && authUser ? authUser.uid : 'local';

  const activeWorkflow = useMemo(
    () => workflows.find((w) => w.id === activeWorkflowId) ?? workflows[0] ?? null,
    [workflows, activeWorkflowId]
  );

  const selectedNode = useMemo(
    () => activeWorkflow?.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [activeWorkflow, selectedNodeId]
  );

  const activeQuota = storageMode === 'cloud' && profile ? PLAN_QUOTAS[profile.planTier] : null;

  // Mode transitions
  const handleEnterCloud = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const { user, accessToken } = await signInWithGoogle(true);
      setAuthUser(user);
      setGoogleTokenPresent(Boolean(accessToken));
      saveStorageMode('cloud');
      setStorageMode('cloud');
      showToast('Signed in to Cloud Workspace.', 'success');
    } catch {
      setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again, or use Local-Only mode.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleEnterLocal = () => {
    saveStorageMode('local');
    setStorageMode('local');
    setAuthNotice(null);
    showToast('Working in Local-Only Studio. Data stays in this browser.', 'info');
  };

  const handleSignOut = async () => {
    await signOutAccount();
    setAuthUser(null);
    setGoogleTokenPresent(false);
    setProfile(null);
    setStorageMode(null);
    localStorage.removeItem('conduit_storage_mode_v1');
  };

  const handleConnectGoogle = async () => {
    setIsSigningIn(true);
    try {
      const { user, accessToken } = await connectWorkspaceAccount();
      setAuthUser(user);
      setGoogleTokenPresent(Boolean(accessToken));
      showToast('Google Workspace connected for this session.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not connect Google Workspace.', 'error');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await signOutAccount();
    setGoogleTokenPresent(false);
    if (storageMode === 'cloud') {
      setStorageMode('local');
      saveStorageMode('local');
      showToast('Disconnected Google Workspace and switched to Local mode.', 'info');
    } else {
      showToast('Google Workspace session disconnected.', 'info');
    }
  };

  // Persistence helpers
  const persistWorkflow = useCallback(
    async (wf: Workflow, isNew = false) => {
      if (storageMode === 'cloud' && authUser) {
        await upsertCloudWorkflow(authUser.uid, wf, isNew);
      } else {
        setWorkflows((prev) => {
          const next = prev.some((item) => item.id === wf.id)
            ? prev.map((item) => (item.id === wf.id ? wf : item))
            : [wf, ...prev];
          saveLocalWorkflows(next);
          return next;
        });
      }
      setIsDirty(false);
    },
    [storageMode, authUser]
  );

  const updateActiveWorkflow = useCallback(
    (updater: (wf: Workflow) => Workflow) => {
      if (!activeWorkflow) return;
      const updated: Workflow = { ...updater(activeWorkflow), updatedAtMs: Date.now() };
      setWorkflows((prev) => {
        const next = prev.map((w) => (w.id === updated.id ? updated : w));
        if (storageMode === 'local') {
          saveLocalWorkflows(next);
        }
        return next;
      });
      setIsDirty(true);
    },
    [activeWorkflow, storageMode]
  );

  const handleSaveActive = async () => {
    if (!activeWorkflow) return;
    setIsSaving(true);
    try {
      await persistWorkflow(activeWorkflow, false);
      showToast('Workflow saved.', 'success');
    } catch {
      showToast('Failed to save workflow.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateWorkflow = async (template: 'starter' | 'blank' | 'workspace' = 'starter') => {
    if (activeQuota && workflows.length >= activeQuota.maxWorkflows) {
      showToast(
        `${activeQuota.name} plan allows up to ${activeQuota.maxWorkflows} cloud workflows. Upgrade in Plans or switch to Local mode.`,
        'error'
      );
      setActiveTab('plans');
      return;
    }

    const now = Date.now();
    const newWf: Workflow =
      template === 'workspace'
        ? createWorkspaceTemplate(ownerId)
        : template === 'blank'
          ? {
              id: generateId('wf'),
              ownerId,
              name: 'Untitled Workflow',
              description: 'Multi-step automation workflow.',
              samplePayload: { event: 'manual_test', title: 'Sample event' },
              nodes: [
                {
                  id: 'trigger_1',
                  app: 'trigger',
                  action: 'manual_trigger',
                  label: 'Manual Trigger',
                  position: { x: 80, y: 180 },
                  config: { label: 'On-demand run' },
                  errorPolicy: { onError: 'stop', maxRetries: 0, retryDelayMs: 500, timeoutMs: 10000 },
                },
              ],
              edges: [],
              createdAtMs: now,
              updatedAtMs: now,
            }
          : createStarterWorkflow(ownerId);

    setWorkflows((prev) => {
      const next = [newWf, ...prev];
      if (storageMode === 'local') saveLocalWorkflows(next);
      return next;
    });
    setActiveWorkflowId(newWf.id);
    setSelectedNodeId(null);
    setNodeStatuses({});
    setActiveTab('canvas');

    if (storageMode === 'cloud' && authUser) {
      try {
        await upsertCloudWorkflow(authUser.uid, newWf, true);
      } catch {
        showToast('Could not save new workflow to cloud.', 'error');
      }
    }
  };

  const handleDeleteWorkflow = async (wf: Workflow) => {
    const confirmed = await requestConfirmation({
      title: 'Delete workflow?',
      description: `Remove "${wf.name}" permanently from your ${storageMode === 'cloud' ? 'cloud' : 'local'} workspace?`,
      details: [{ label: 'Steps', value: String(wf.nodes.length) }],
      confirmLabel: 'Delete workflow',
    });
    if (!confirmed) return;

    const remaining = workflows.filter((w) => w.id !== wf.id);
    setWorkflows(remaining);
    if (storageMode === 'local') {
      saveLocalWorkflows(remaining);
    } else if (authUser) {
      try {
        await deleteCloudWorkflow(authUser.uid, wf.id);
      } catch {
        showToast('Could not delete workflow from cloud.', 'error');
      }
    }
    if (activeWorkflowId === wf.id) {
      setActiveWorkflowId(remaining[0]?.id ?? null);
      setSelectedNodeId(null);
    }
    showToast(`Deleted "${wf.name}".`, 'info');
  };

  // AI Workflow Generator
  const handleGenerateAiWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiPrompt.trim().length < 4) {
      showToast('Describe the automation steps you want AI to build.', 'error');
      return;
    }
    if (activeQuota && workflows.length >= activeQuota.maxWorkflows) {
      showToast(`You hit the ${activeQuota.name} plan workflow limit (${activeQuota.maxWorkflows}).`, 'error');
      setActiveTab('plans');
      return;
    }

    setIsGeneratingAi(true);
    try {
      const res = await fetch('/api/ai/generate-workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiPrompt.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.workflow) {
        showToast(json.error || 'AI generation failed. Try again.', 'error');
        return;
      }

      const now = Date.now();
      const generated: Workflow = {
        id: generateId('wf'),
        ownerId,
        name: json.workflow.name,
        description: json.workflow.description,
        samplePayload: json.workflow.samplePayload || {},
        nodes: (json.workflow.nodes || []).slice(0, activeQuota ? activeQuota.maxStepsPerWorkflow : 25),
        edges: json.workflow.edges || [],
        createdAtMs: now,
        updatedAtMs: now,
      };

      setWorkflows((prev) => {
        const next = [generated, ...prev];
        if (storageMode === 'local') saveLocalWorkflows(next);
        return next;
      });
      setActiveWorkflowId(generated.id);
      setSelectedNodeId(generated.nodes[0]?.id ?? null);
      setNodeStatuses({});
      setAiPrompt('');
      setActiveTab('canvas');

      if (storageMode === 'cloud' && authUser) {
        await upsertCloudWorkflow(authUser.uid, generated, true);
      }
      showToast(`Generated "${generated.name}" with ${generated.nodes.length} steps.`, 'success');
    } catch {
      showToast('Network error while generating workflow.', 'error');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  // Canvas editing handlers
  const handleAddNode = (entry: AppCatalogEntry, actionId: string) => {
    if (!activeWorkflow) return;
    if (activeQuota && activeWorkflow.nodes.length >= activeQuota.maxStepsPerWorkflow) {
      showToast(
        `${activeQuota.name} plan allows up to ${activeQuota.maxStepsPerWorkflow} steps per workflow.`,
        'error'
      );
      setActiveTab('plans');
      return;
    }

    const actionDef = getActionDef(entry.id, actionId);
    const id = `${entry.id}_${Math.random().toString(36).slice(2, 6)}`;
    const lastNode = activeWorkflow.nodes[activeWorkflow.nodes.length - 1];
    const x = lastNode ? lastNode.position.x + 280 : 80;
    const y = lastNode ? lastNode.position.y : 160;

    const newNode: WorkflowNode = {
      id,
      app: entry.id,
      action: actionDef?.id || actionId,
      label: `${entry.name}: ${actionDef?.label || 'Step'}`,
      position: { x: Math.min(2400, x), y },
      config: actionDef ? { ...actionDef.defaultConfig } : {},
      errorPolicy: { onError: 'stop', maxRetries: 1, retryDelayMs: 500, timeoutMs: 12000 },
    };

    updateActiveWorkflow((wf) => ({
      ...wf,
      nodes: [...wf.nodes, newNode],
      edges:
        lastNode && entry.id !== 'trigger'
          ? [...wf.edges, { id: generateId('edge'), source: lastNode.id, target: id, port: 'success' }]
          : wf.edges,
    }));
    setSelectedNodeId(id);
  };

  const handleMoveNode = (id: string, position: { x: number; y: number }) => {
    if (!activeWorkflow) return;
    setWorkflows((prev) =>
      prev.map((wf) =>
        wf.id !== activeWorkflow.id
          ? wf
          : {
              ...wf,
              nodes: wf.nodes.map((n) => (n.id === id ? { ...n, position } : n)),
            }
      )
    );
    setIsDirty(true);
  };

  const handleMoveNodeEnd = () => {
    if (!activeWorkflow) return;
    if (storageMode === 'local') {
      saveLocalWorkflows(workflows);
    }
  };

  const handleConnectEdge = (source: string, target: string, port: 'success' | 'error') => {
    if (!activeWorkflow || source === target) return;
    const exists = activeWorkflow.edges.some(
      (e) => e.source === source && e.target === target && e.port === port
    );
    if (exists) return;
    updateActiveWorkflow((wf) => ({
      ...wf,
      edges: [...wf.edges, { id: generateId('edge'), source, target, port }],
    }));
  };

  const handleDeleteEdge = (edgeId: string) => {
    updateActiveWorkflow((wf) => ({
      ...wf,
      edges: wf.edges.filter((e) => e.id !== edgeId),
    }));
  };

  const handleUpdateNode = (nodeId: string, updater: (prev: WorkflowNode) => WorkflowNode) => {
    updateActiveWorkflow((wf) => ({
      ...wf,
      nodes: wf.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
    }));
  };

  const handleDeleteNode = (nodeId: string) => {
    updateActiveWorkflow((wf) => ({
      ...wf,
      nodes: wf.nodes.filter((n) => n.id !== nodeId),
      edges: wf.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    }));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  };

  const handleAutoLayout = () => {
    if (!activeWorkflow) return;
    updateActiveWorkflow((wf) => {
      const successNodes = wf.nodes.filter((n) => !wf.edges.some((e) => e.target === n.id && e.port === 'error' && !wf.edges.some((s) => s.target === n.id && s.port === 'success')));
      const errorOnlyNodes = wf.nodes.filter((n) => !successNodes.some((s) => s.id === n.id));
      const nextNodes = wf.nodes.map((n) => {
        const mainIdx = successNodes.findIndex((s) => s.id === n.id);
        if (mainIdx >= 0) {
          return { ...n, position: { x: 60 + mainIdx * 290, y: 150 } };
        }
        const errIdx = errorOnlyNodes.findIndex((s) => s.id === n.id);
        return { ...n, position: { x: 350 + errIdx * 290, y: 360 } };
      });
      return { ...wf, nodes: nextNodes };
    });
  };

  // Real-time test runner
  const handleRunWorkflow = async () => {
    if (!activeWorkflow || isRunning) return;
    if (activeWorkflow.nodes.length === 0) {
      showToast('Add at least one step before running a test.', 'error');
      return;
    }
    if (storageMode === 'cloud' && profile && activeQuota) {
      if (profile.runsThisMonth >= activeQuota.monthlyRuns) {
        showToast(`Monthly run limit reached (${activeQuota.monthlyRuns}). Upgrade in Plans or switch to Local mode.`, 'error');
        setActiveTab('plans');
        return;
      }
    }

    // Ensure latest changes are saved locally / cloud
    setIsRunning(true);
    setActiveTab('canvas');
    setLogDrawerOpen(true);
    setNodeStatuses({});
    setActiveEdgeIds([]);
    setLastStepRecords({});
    setLastStepOutputs({});

    try {
      const run = await runWorkflowLive(activeWorkflow, ownerId, connections, 'manual', {
        onNodeStatus: (nodeId, status, record) => {
          setNodeStatuses((prev) => ({ ...prev, [nodeId]: status }));
          if (record) {
            setLastStepRecords((prev) => ({ ...prev, [nodeId]: record }));
          }
        },
        onActiveEdges: (edgeIds) => setActiveEdgeIds(edgeIds),
        onStepOutput: (nodeId, data) => {
          setLastStepOutputs((prev) => ({ ...prev, [nodeId]: data }));
        },
        requestConfirmation,
      });

      setRuns((prev) => {
        const next = [run, ...prev].slice(0, activeQuota ? activeQuota.logRetention : 100);
        if (storageMode === 'local') saveLocalRuns(next);
        return next;
      });

      if (storageMode === 'cloud' && authUser && profile) {
        await createCloudRun(authUser.uid, run);
        const mk = currentMonthKey();
        const nextCount = profile.monthKey === mk ? profile.runsThisMonth + 1 : 1;
        await incrementCloudRunCounter(authUser.uid, nextCount, mk);
        setProfile((prev) => (prev ? { ...prev, runsThisMonth: nextCount, monthKey: mk } : prev));
      }

      if (run.status === 'succeeded') {
        showToast(`Test run succeeded in ${run.durationMs}ms.`, 'success');
      } else if (run.status === 'partial') {
        showToast(`Run completed with handled error route (${run.failedStepCount} step failed).`, 'info');
      } else {
        showToast(`Run failed after ${run.stepCount} step(s). Inspect error details below.`, 'error');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Test run failed unexpectedly.', 'error');
    } finally {
      setIsRunning(false);
    }
  };

  // Connections & Plans handlers
  const handleSaveConnection = async (conn: ConnectionProfile, isNew: boolean) => {
    setConnections((prev) => {
      const next = isNew ? [conn, ...prev] : prev.map((c) => (c.id === conn.id ? conn : c));
      if (storageMode === 'local') saveLocalConnections(next);
      return next;
    });
    if (storageMode === 'cloud' && authUser && !conn.sessionOnly) {
      await upsertCloudConnection(authUser.uid, conn, isNew);
    }
  };

  const handleDeleteConnection = async (id: string) => {
    const target = connections.find((c) => c.id === id);
    setConnections((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (storageMode === 'local') saveLocalConnections(next);
      return next;
    });
    if (storageMode === 'cloud' && authUser && target && !target.sessionOnly) {
      await deleteCloudConnection(authUser.uid, id);
    }
    showToast('Connection removed.', 'info');
  };

  const handleDeleteRun = async (runId: string) => {
    setRuns((prev) => {
      const next = prev.filter((r) => r.id !== runId);
      if (storageMode === 'local') saveLocalRuns(next);
      return next;
    });
    if (storageMode === 'cloud' && authUser) {
      await deleteCloudRun(authUser.uid, runId);
    }
  };

  const handleImportWorkflows = async (items: Workflow[]) => {
    const now = Date.now();
    const cleaned = items.map((w) => ({
      ...w,
      id: generateId('wf'),
      ownerId,
      createdAtMs: now,
      updatedAtMs: now,
    }));
    setWorkflows((prev) => {
      const next = [...cleaned, ...prev];
      if (storageMode === 'local') saveLocalWorkflows(next);
      return next;
    });
    if (storageMode === 'cloud' && authUser) {
      for (const wf of cleaned.slice(0, activeQuota ? Math.max(0, activeQuota.maxWorkflows - workflows.length) : 10)) {
        await upsertCloudWorkflow(authUser.uid, wf, true);
      }
    }
    if (cleaned[0]) setActiveWorkflowId(cleaned[0].id);
  };

  const handleSwitchPlanTier = async (tier: PlanTier) => {
    if (!authUser || !profile) return;
    await updateCloudPlanTier(authUser.uid, tier);
    setProfile((prev) => (prev ? { ...prev, planTier: tier } : prev));
    showToast(`Switched to ${PLAN_QUOTAS[tier].name} plan (sandbox preview).`, 'success');
  };

  // Loading auth gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  // Entry gate when no mode chosen or cloud mode without signed-in user
  if (!storageMode || (storageMode === 'cloud' && !authUser)) {
    return (
      <EntryGate
        onSelectCloud={() => void handleEnterCloud()}
        onSelectLocal={handleEnterLocal}
        isSigningIn={isSigningIn}
        authNotice={authNotice}
      />
    );
  }

  const navItems: Array<{ id: StudioTab; label: string }> = [
    { id: 'canvas', label: 'Canvas' },
    { id: 'logs', label: 'Logs' },
    { id: 'connections', label: 'Connections' },
    { id: 'plans', label: 'Plans' },
  ];

  return (
    <div className="h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] overflow-hidden">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="h-14 shrink-0 px-5 md:px-6 bg-white border-b border-[#E2E8F0] flex items-center justify-between gap-8 z-20">
        <button
          type="button"
          onClick={() => setActiveTab('canvas')}
          className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Conduit
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                activeTab === item.id
                  ? 'text-[#0F172A] border-[#2563EB]'
                  : 'text-[#64748B] border-transparent hover:text-[#0F172A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="md:hidden p-2 text-[#475569] hover:text-[#0F172A] rounded-lg hover:bg-[#F1F5F9] cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <button
            type="button"
            disabled={isRunning || !activeWorkflow}
            onClick={() => void handleRunWorkflow()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {isRunning ? 'Running...' : 'Test Run'}
          </button>
        </div>
      </header>

      {/* Mobile nav dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white border-b border-[#E2E8F0] px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                activeTab === item.id ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'text-[#475569]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {activeTab === 'canvas' && (
          <>
            {/* Left collapsible workflow sidebar */}
            {sidebarOpen && (
              <aside className="hidden lg:flex w-[248px] shrink-0 bg-white border-r border-[#E2E8F0] flex-col">
                <div className="p-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F172A]">Workflows</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCreateWorkflow('blank')}
                      title="New blank workflow"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F172A] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-md cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      New
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto studio-scroll p-2 space-y-1">
                  {isLoadingData ? (
                    <div className="space-y-2 p-2">
                      <div className="h-10 bg-[#F1F5F9] rounded-lg animate-pulse" />
                      <div className="h-10 bg-[#F1F5F9] rounded-lg animate-pulse" />
                    </div>
                  ) : (
                    workflows.map((wf) => {
                      const active = wf.id === activeWorkflow?.id;
                      return (
                        <div
                          key={wf.id}
                          onClick={() => {
                            setActiveWorkflowId(wf.id);
                            setSelectedNodeId(null);
                            setNodeStatuses({});
                          }}
                          className={`group px-3 py-2.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            active ? 'bg-[#EFF6FF] text-[#0F172A]' : 'text-[#475569] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className={`text-xs truncate ${active ? 'font-semibold text-[#0F172A]' : 'font-medium'}`}>
                              {wf.name}
                            </p>
                            <p className="text-[11px] text-[#64748B] font-mono tabular-nums mt-0.5">
                              {wf.nodes.length} steps · {wf.edges.length} links
                            </p>
                          </div>
                          {workflows.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteWorkflow(wf);
                              }}
                              aria-label={`Delete ${wf.name}`}
                              className="opacity-0 group-hover:opacity-100 p-1 text-[#94A3B8] hover:text-[#DC2626] rounded cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}

                  <div className="pt-3 mt-3 border-t border-[#F1F5F9] px-1">
                    <p className="text-[11px] font-medium text-[#64748B] px-2 mb-1.5">Starter templates</p>
                    <button
                      type="button"
                      onClick={() => void handleCreateWorkflow('workspace')}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-[#334155] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                    >
                      Inbox Digest to Sheets
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCreateWorkflow('starter')}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-[#334155] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                    >
                      Incident Triage &amp; Dispatch
                    </button>
                  </div>
                </div>

                <div className="p-3 border-t border-[#E2E8F0] space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span>
                      {storageMode === 'cloud'
                        ? `Cloud · ${PLAN_QUOTAS[profile?.planTier || 'free'].name}`
                        : 'Local-Only'}
                    </span>
                    {activeQuota && profile && (
                      <span className="font-mono tabular-nums">
                        {profile.runsThisMonth}/{activeQuota.monthlyRuns} runs
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => (storageMode === 'cloud' ? void handleSignOut() : setStorageMode(null))}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                  >
                    <LogOut className="h-3 w-3" />
                    {storageMode === 'cloud' ? 'Sign out' : 'Switch storage mode'}
                  </button>
                </div>
              </aside>
            )}

            {/* Center canvas + AI prompt toolbar + collapsible live log drawer */}
            <main className="flex-1 flex flex-col min-w-0 min-h-0">
              {/* Studio toolbar */}
              <div className="px-4 py-2.5 bg-white border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSidebarOpen((v) => !v)}
                    className="hidden lg:inline-flex p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                    title="Toggle workflows sidebar"
                  >
                    <Menu className="h-4 w-4" />
                  </button>
                  {activeWorkflow && (
                    <input
                      type="text"
                      value={activeWorkflow.name}
                      onChange={(e) =>
                        updateActiveWorkflow((wf) => ({ ...wf, name: e.target.value.slice(0, 140) }))
                      }
                      aria-label="Workflow name"
                      className="text-sm font-semibold text-[#0F172A] bg-transparent border border-transparent hover:border-[#E2E8F0] focus:border-[#2563EB] focus:bg-white rounded-md px-2 py-1 focus:outline-none min-w-[160px] max-w-[260px]"
                    />
                  )}
                </div>

                {/* AI generator input */}
                <form
                  onSubmit={(e) => void handleGenerateAiWorkflow(e)}
                  className="flex-1 max-w-xl flex items-center gap-2 min-w-[240px]"
                >
                  <div className="relative flex-1">
                    <Cpu className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="Describe an automation (e.g. Triage webhook with AI, log to Sheets, alert Slack)..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] focus:bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isGeneratingAi}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isGeneratingAi && <Loader2 className="h-3 w-3 animate-spin" />}
                    {isGeneratingAi ? 'Building...' : 'Generate'}
                  </button>
                </form>

                {/* Canvas secondary actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCatalogOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add step
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayloadOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#475569] bg-white border border-[#E2E8F0] rounded-lg hover:text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    Payload
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveActive()}
                    disabled={isSaving || !activeWorkflow}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                      isDirty
                        ? 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE] hover:bg-[#DBEAFE]'
                        : 'text-[#475569] bg-white border-[#E2E8F0] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    {isDirty ? 'Save*' : 'Saved'}
                  </button>
                </div>
              </div>

              {/* Canvas + optional right inspector */}
              <div className="flex-1 flex min-h-0 overflow-hidden">
                {activeWorkflow ? (
                  <WorkflowCanvas
                    workflow={activeWorkflow}
                    selectedNodeId={selectedNodeId}
                    nodeStatuses={nodeStatuses}
                    activeEdgeIds={activeEdgeIds}
                    onSelectNode={setSelectedNodeId}
                    onMoveNode={handleMoveNode}
                    onMoveNodeEnd={handleMoveNodeEnd}
                    onConnectEdge={handleConnectEdge}
                    onDeleteEdge={handleDeleteEdge}
                    onAutoLayout={handleAutoLayout}
                    onOpenNodeCatalog={() => setCatalogOpen(true)}
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center studio-dot-grid">
                    <button
                      type="button"
                      onClick={() => void handleCreateWorkflow('starter')}
                      className="px-4 py-2 text-sm font-medium text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] cursor-pointer"
                    >
                      Create first workflow
                    </button>
                  </div>
                )}

                {selectedNode && activeWorkflow && (
                  <StepInspector
                    node={selectedNode}
                    allNodes={activeWorkflow.nodes}
                    connections={connections}
                    lastRecord={lastStepRecords[selectedNode.id]}
                    lastOutput={lastStepOutputs[selectedNode.id]}
                    isGoogleConnected={googleTokenPresent || Boolean(getGoogleAccessToken())}
                    onClose={() => setSelectedNodeId(null)}
                    onUpdateNode={handleUpdateNode}
                    onDeleteNode={handleDeleteNode}
                    onOpenConnections={() => setActiveTab('connections')}
                  />
                )}
              </div>

              {/* Collapsible bottom live log drawer */}
              <div className={`shrink-0 bg-white border-t border-[#E2E8F0] transition-all ${logDrawerOpen ? 'h-[240px]' : 'h-9'} flex flex-col`}>
                <button
                  type="button"
                  onClick={() => setLogDrawerOpen((v) => !v)}
                  className="h-9 px-4 flex items-center justify-between text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer shrink-0"
                >
                  <span>
                    Live execution logs ·{' '}
                    <span className="font-mono text-[#64748B] tabular-nums">{runs.length} recorded</span>
                  </span>
                  {logDrawerOpen ? <ChevronDown className="h-4 w-4 text-[#64748B]" /> : <ChevronUp className="h-4 w-4 text-[#64748B]" />}
                </button>
                {logDrawerOpen && (
                  <div className="flex-1 min-h-0 overflow-hidden">
                    <LogsPanel runs={runs} compact onDeleteRun={(id) => void handleDeleteRun(id)} />
                  </div>
                )}
              </div>
            </main>
          </>
        )}

        {activeTab === 'logs' && (
          <main className="flex-1 overflow-y-auto studio-scroll bg-[#F8FAFC]">
            <LogsPanel
              runs={runs}
              onDeleteRun={(id) => void handleDeleteRun(id)}
              onRunNow={() => void handleRunWorkflow()}
            />
          </main>
        )}

        {activeTab === 'connections' && (
          <main className="flex-1 overflow-y-auto studio-scroll bg-[#F8FAFC]">
            <ConnectionsView
              storageMode={storageMode}
              ownerId={ownerId}
              connections={connections}
              workflows={workflows}
              googleEmail={authUser?.email || null}
              isGoogleConnected={googleTokenPresent || Boolean(getGoogleAccessToken())}
              isConnectingGoogle={isSigningIn}
              onConnectGoogle={() => void handleConnectGoogle()}
              onDisconnectGoogle={() => void handleDisconnectGoogle()}
              onSaveConnection={handleSaveConnection}
              onDeleteConnection={handleDeleteConnection}
              onImportWorkflows={handleImportWorkflows}
            />
          </main>
        )}

        {activeTab === 'plans' && (
          <main className="flex-1 overflow-y-auto studio-scroll bg-[#F8FAFC]">
            <PlansView
              storageMode={storageMode}
              profile={profile}
              workflowCount={workflows.length}
              runCount={runs.length}
              onSwitchPlanTier={handleSwitchPlanTier}
              onSwitchToCloud={() => void handleEnterCloud()}
              onSwitchToLocal={() => {
                saveStorageMode('local');
                setStorageMode('local');
                showToast('Switched to Local-Only Studio.', 'info');
              }}
            />
          </main>
        )}
      </div>

      {/* Modals */}
      <NodeCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        onAddNode={handleAddNode}
      />

      <SamplePayloadModal
        open={payloadOpen}
        payload={activeWorkflow?.samplePayload || {}}
        onClose={() => setPayloadOpen(false)}
        onSave={(nextPayload) => updateActiveWorkflow((wf) => ({ ...wf, samplePayload: nextPayload }))}
      />

      <ConfirmModal confirmation={confirmation} onClose={() => setConfirmation(null)} />

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-12 right-5 z-50 px-4 py-2.5 text-xs font-medium rounded-lg border shadow-md max-w-sm ${
            toast.kind === 'error'
              ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
              : toast.kind === 'success'
                ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                : 'bg-[#0F172A] text-white border-[#0F172A]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ConduitStudio />
    </ErrorBoundary>
  );
}
