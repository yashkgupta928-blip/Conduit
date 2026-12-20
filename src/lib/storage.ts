import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ConnectionProfile,
  ExecutionRun,
  PlanTier,
  StorageMode,
  UserWorkspaceProfile,
  Workflow,
} from '../types/workflow';
import { db, handleFirestoreError, OperationType } from './firebase';

const LOCAL_KEYS = {
  mode: 'conduit_storage_mode_v1',
  workflows: 'conduit_workflows_v1',
  connections: 'conduit_connections_v1',
  runs: 'conduit_runs_v1',
};

const MAX_LOCAL_RUNS = 100;

export function currentMonthKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function sanitizeId(raw: string, prefix = 'id'): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean.length > 0 ? clean : `${prefix}_${Date.now().toString(36)}`;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export function getSavedStorageMode(): StorageMode | null {
  try {
    const val = localStorage.getItem(LOCAL_KEYS.mode);
    return val === 'cloud' || val === 'local' ? val : null;
  } catch {
    return null;
  }
}

export function saveStorageMode(mode: StorageMode): void {
  try {
    localStorage.setItem(LOCAL_KEYS.mode, mode);
  } catch {
    // Ignore quota errors
  }
}

// Local storage repository
export function loadLocalWorkflows(): Workflow[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEYS.workflows);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalWorkflows(items: Workflow[]): void {
  localStorage.setItem(LOCAL_KEYS.workflows, JSON.stringify(items));
}

export function loadLocalConnections(): ConnectionProfile[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEYS.connections);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalConnections(items: ConnectionProfile[]): void {
  localStorage.setItem(LOCAL_KEYS.connections, JSON.stringify(items.filter((c) => !c.sessionOnly)));
}

export function loadLocalRuns(): ExecutionRun[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEYS.runs);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalRuns(items: ExecutionRun[]): void {
  localStorage.setItem(LOCAL_KEYS.runs, JSON.stringify(items.slice(0, MAX_LOCAL_RUNS)));
}

// Cloud Firestore repository
export async function ensureCloudUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserWorkspaceProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const monthKey = currentMonthKey();

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as {
        uid: string;
        email: string;
        displayName: string;
        planTier: PlanTier;
        runsThisMonth: number;
        monthKey: string;
      };
      if (data.monthKey !== monthKey) {
        await updateDoc(ref, {
          runsThisMonth: 0,
          monthKey,
          updatedAt: serverTimestamp(),
        });
        return {
          uid: data.uid,
          email: data.email,
          displayName: data.displayName,
          planTier: data.planTier,
          runsThisMonth: 0,
          monthKey,
        };
      }
      return {
        uid: data.uid,
        email: data.email,
        displayName: data.displayName,
        planTier: data.planTier,
        runsThisMonth: data.runsThisMonth,
        monthKey: data.monthKey,
      };
    }

    const initial: UserWorkspaceProfile = {
      uid: sanitizeId(uid, 'user'),
      email: (email || 'user@example.com').slice(0, 320),
      displayName: (displayName || email?.split('@')[0] || 'Builder').slice(0, 160),
      planTier: 'free',
      runsThisMonth: 0,
      monthKey,
    };

    await setDoc(ref, {
      ...initial,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return initial;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateCloudPlanTier(uid: string, planTier: PlanTier): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      planTier,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function incrementCloudRunCounter(
  uid: string,
  nextCount: number,
  monthKey: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      runsThisMonth: Math.max(0, Math.min(1000000, Math.round(nextCount))),
      monthKey,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchCloudWorkflows(uid: string): Promise<Workflow[]> {
  const path = `users/${uid}/workflows`;
  try {
    const q = query(
      collection(db, 'users', uid, 'workflows'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId || uid),
        name: String(data.name || 'Untitled Workflow'),
        description: String(data.description || ''),
        nodes: Array.isArray(data.nodes) ? (data.nodes as Workflow['nodes']) : [],
        edges: Array.isArray(data.edges) ? (data.edges as Workflow['edges']) : [],
        samplePayload:
          data.samplePayload && typeof data.samplePayload === 'object'
            ? (data.samplePayload as Record<string, unknown>)
            : {},
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertCloudWorkflow(uid: string, wf: Workflow, isNew: boolean): Promise<void> {
  const wfId = sanitizeId(wf.id, 'wf');
  const path = `users/${uid}/workflows/${wfId}`;
  const ref = doc(db, 'users', uid, 'workflows', wfId);
  const payload = stripUndefined({
    name: wf.name.slice(0, 140) || 'Untitled Workflow',
    description: (wf.description || '').slice(0, 500),
    nodes: wf.nodes.slice(0, 25),
    edges: wf.edges.slice(0, 60),
    samplePayload: wf.samplePayload || {},
  });

  try {
    if (isNew) {
      await setDoc(ref, {
        id: wfId,
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCloudWorkflow(uid: string, workflowId: string): Promise<void> {
  const wfId = sanitizeId(workflowId, 'wf');
  const path = `users/${uid}/workflows/${wfId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'workflows', wfId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchCloudConnections(uid: string): Promise<ConnectionProfile[]> {
  const path = `users/${uid}/connections`;
  try {
    const q = query(
      collection(db, 'users', uid, 'connections'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId || uid),
        provider: data.provider as ConnectionProfile['provider'],
        label: String(data.label || 'Connection'),
        baseUrl: String(data.baseUrl || ''),
        secretKey: String(data.secretKey || ''),
        notes: String(data.notes || ''),
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertCloudConnection(
  uid: string,
  conn: ConnectionProfile,
  isNew: boolean
): Promise<void> {
  const connId = sanitizeId(conn.id, 'conn');
  const path = `users/${uid}/connections/${connId}`;
  const ref = doc(db, 'users', uid, 'connections', connId);
  const payload = {
    provider: conn.provider,
    label: conn.label.slice(0, 120),
    baseUrl: (conn.baseUrl || '').slice(0, 500),
    secretKey: (conn.secretKey || '').slice(0, 2048),
    notes: (conn.notes || '').slice(0, 400),
  };

  try {
    if (isNew) {
      await setDoc(ref, {
        id: connId,
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCloudConnection(uid: string, connectionId: string): Promise<void> {
  const connId = sanitizeId(connectionId, 'conn');
  const path = `users/${uid}/connections/${connId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'connections', connId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchCloudRuns(uid: string, maxItems = 50): Promise<ExecutionRun[]> {
  const path = `users/${uid}/runs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'runs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(200, maxItems)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId || uid),
        workflowId: String(data.workflowId || ''),
        workflowName: String(data.workflowName || 'Workflow'),
        status: data.status as ExecutionRun['status'],
        triggerMode: (data.triggerMode as ExecutionRun['triggerMode']) || 'manual',
        durationMs: Number(data.durationMs || 0),
        stepCount: Number(data.stepCount || 0),
        failedStepCount: Number(data.failedStepCount || 0),
        steps: Array.isArray(data.steps) ? (data.steps as ExecutionRun['steps']) : [],
        createdAtMs: timestampToMs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCloudRun(uid: string, run: ExecutionRun): Promise<void> {
  const runId = sanitizeId(run.id, 'run');
  const path = `users/${uid}/runs/${runId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'runs', runId), {
      id: runId,
      ownerId: uid,
      workflowId: sanitizeId(run.workflowId, 'wf'),
      workflowName: run.workflowName.slice(0, 140) || 'Workflow',
      status: run.status,
      triggerMode: run.triggerMode,
      durationMs: Math.max(0, Math.min(3600000, Math.round(run.durationMs))),
      stepCount: Math.max(0, Math.min(50, Math.round(run.stepCount))),
      failedStepCount: Math.max(0, Math.min(50, Math.round(run.failedStepCount))),
      steps: stripUndefined(run.steps.slice(0, 30)),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCloudRun(uid: string, runId: string): Promise<void> {
  const id = sanitizeId(runId, 'run');
  const path = `users/${uid}/runs/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'runs', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
