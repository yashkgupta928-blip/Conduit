export type StorageMode = 'cloud' | 'local';
export type PlanTier = 'free' | 'pro';
export type StudioTab = 'canvas' | 'logs' | 'connections' | 'plans';

export type AppId =
  | 'trigger'
  | 'ai'
  | 'http'
  | 'logic'
  | 'gmail'
  | 'sheets'
  | 'calendar'
  | 'github'
  | 'notion'
  | 'linear'
  | 'slack'
  | 'discord'
  | 'email';

export type ConnectionProvider =
  | 'http'
  | 'github'
  | 'notion'
  | 'linear'
  | 'slack'
  | 'discord'
  | 'email';

export type ErrorHandlingMode = 'stop' | 'continue' | 'branch';
export type StepRunStatus = 'idle' | 'queued' | 'running' | 'retrying' | 'succeeded' | 'failed' | 'skipped';
export type RunStatus = 'running' | 'succeeded' | 'partial' | 'failed';
export type TriggerMode = 'manual' | 'sample_webhook' | 'ai_test';

export interface ErrorPolicy {
  onError: ErrorHandlingMode;
  maxRetries: number;
  retryDelayMs: number;
  timeoutMs: number;
}

export interface WorkflowNode {
  id: string;
  app: AppId;
  action: string;
  label: string;
  position: { x: number; y: number };
  connectionId?: string;
  config: Record<string, string | number | boolean>;
  errorPolicy: ErrorPolicy;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  port: 'success' | 'error';
}

export interface Workflow {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  samplePayload: Record<string, unknown>;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ConnectionProfile {
  id: string;
  ownerId: string;
  provider: ConnectionProvider;
  label: string;
  baseUrl: string;
  secretKey: string;
  notes: string;
  sessionOnly?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StepExecutionRecord {
  nodeId: string;
  label: string;
  app: AppId;
  action: string;
  status: StepRunStatus;
  attempts: number;
  httpStatus: number;
  durationMs: number;
  inputPreview: string;
  outputPreview: string;
  errorMessage: string;
  startedAtMs: number;
}

export interface ExecutionRun {
  id: string;
  ownerId: string;
  workflowId: string;
  workflowName: string;
  status: RunStatus;
  triggerMode: TriggerMode;
  durationMs: number;
  stepCount: number;
  failedStepCount: number;
  steps: StepExecutionRecord[];
  createdAtMs: number;
}

export interface UserWorkspaceProfile {
  uid: string;
  email: string;
  displayName: string;
  planTier: PlanTier;
  runsThisMonth: number;
  monthKey: string;
}

export interface PlanQuota {
  tier: PlanTier;
  name: string;
  audience: string;
  priceLabel: string;
  maxWorkflows: number;
  maxStepsPerWorkflow: number;
  monthlyRuns: number;
  logRetention: number;
  highlights: string[];
}

export const PLAN_QUOTAS: Record<PlanTier, PlanQuota> = {
  free: {
    tier: 'free',
    name: 'Free',
    audience: 'For solo builders & quick experiments',
    priceLabel: '$0 / month',
    maxWorkflows: 3,
    maxStepsPerWorkflow: 6,
    monthlyRuns: 50,
    logRetention: 25,
    highlights: [
      'Up to 3 cloud-synced workflows',
      'Up to 6 steps per workflow',
      '50 test runs per month',
      'Last 25 execution logs retained',
      'Unlimited workflows in Local-Only mode',
    ],
  },
  pro: {
    tier: 'pro',
    name: 'Pro',
    audience: 'For teams running production automations',
    priceLabel: '$29 / month',
    maxWorkflows: 25,
    maxStepsPerWorkflow: 20,
    monthlyRuns: 2000,
    logRetention: 500,
    highlights: [
      'Up to 25 cloud-synced workflows',
      'Up to 20 steps per workflow',
      '2,000 test runs per month',
      'Last 500 execution logs retained',
      'Full multi-branch error recovery & retries',
    ],
  },
};

export interface PendingConfirmation {
  title: string;
  description: string;
  details: Array<{ label: string; value: string }>;
  confirmLabel: string;
  resolve: (confirmed: boolean) => void;
}
