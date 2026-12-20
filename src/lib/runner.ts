import {
  ConnectionProfile,
  ExecutionRun,
  PendingConfirmation,
  RunStatus,
  StepExecutionRecord,
  StepRunStatus,
  TriggerMode,
  Workflow,
  WorkflowNode,
} from '../types/workflow';
import { getActionDef } from './catalog';
import { generateId } from './storage';
import {
  calendarCreateEvent,
  calendarListEvents,
  gmailListMessages,
  gmailSendMessage,
  sheetsAppendRow,
  sheetsReadRange,
} from './workspace';

function lookupPath(context: Record<string, unknown>, rawPath: string): unknown {
  const parts = rawPath.trim().split('.').filter(Boolean);
  let cursor: unknown = context;
  for (const part of parts) {
    if (cursor && typeof cursor === 'object' && part in (cursor as Record<string, unknown>)) {
      cursor = (cursor as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cursor;
}

export function interpolateTemplate(template: string, context: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_match, expr: string) => {
    const val = lookupPath(context, expr);
    if (val === undefined || val === null) return '';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  });
}

function truncatePreview(value: unknown, maxLen = 2500): string {
  try {
    const str = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    if (!str) return '';
    return str.length > maxLen ? `${str.slice(0, maxLen)}\n... (truncated)` : str;
  } catch {
    return String(value ?? '');
  }
}

function safeParseJson(str: string, fallback: unknown): unknown {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function findConnection(
  node: WorkflowNode,
  connections: ConnectionProfile[]
): ConnectionProfile | undefined {
  if (node.connectionId) {
    const match = connections.find((c) => c.id === node.connectionId);
    if (match) return match;
  }
  const providerMap: Record<string, string> = {
    http: 'http',
    github: 'github',
    notion: 'notion',
    linear: 'linear',
    slack: 'slack',
    discord: 'discord',
    email: 'email',
  };
  const desired = providerMap[node.app];
  if (!desired) return undefined;
  return connections.find((c) => c.provider === desired);
}

interface SingleAttemptResult {
  ok: boolean;
  httpStatus: number;
  data: unknown;
  durationMs: number;
  error?: string;
}

async function proxyHttpStep(payload: {
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs: number;
}): Promise<SingleAttemptResult> {
  const res = await fetch('/api/execute/step', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  return {
    ok: Boolean(json.ok),
    httpStatus: Number(json.status || 0),
    data: json.data ?? null,
    durationMs: Number(json.durationMs || 0),
    error: json.error,
  };
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          reject(new Error('Run aborted by user.'));
        },
        { once: true }
      );
    }
  });
}

export interface RunCallbacks {
  onNodeStatus: (nodeId: string, status: StepRunStatus, record?: StepExecutionRecord) => void;
  onActiveEdges: (edgeIds: string[]) => void;
  onStepOutput: (nodeId: string, data: unknown) => void;
  requestConfirmation: (req: Omit<PendingConfirmation, 'resolve'>) => Promise<boolean>;
}

async function executeSingleAttempt(
  node: WorkflowNode,
  context: Record<string, unknown>,
  samplePayload: Record<string, unknown>,
  connections: ConnectionProfile[],
  requestConfirmation: RunCallbacks['requestConfirmation']
): Promise<{ result: SingleAttemptResult; inputSummary: unknown }> {
  const cfg = node.config || {};
  const str = (k: string, def = '') => interpolateTemplate(String(cfg[k] ?? def), context);
  const timeoutMs = Math.max(1000, Math.min(25000, node.errorPolicy.timeoutMs || 12000));
  const conn = findConnection(node, connections);

  if (node.app === 'trigger') {
    return {
      inputSummary: { action: node.action },
      result: { ok: true, httpStatus: 200, data: samplePayload, durationMs: 4 },
    };
  }

  if (node.app === 'logic') {
    if (node.action === 'delay_step') {
      const delayMs = Math.max(100, Math.min(5000, Number(cfg.delayMs || 600)));
      const started = Date.now();
      await wait(delayMs);
      return {
        inputSummary: { delayMs },
        result: { ok: true, httpStatus: 200, data: { waitedMs: delayMs }, durationMs: Date.now() - started },
      };
    }

    const left = str('leftValue');
    const operator = String(cfg.operator || 'equals');
    const right = str('rightValue');
    let passed = false;
    if (operator === 'equals') passed = left === right;
    else if (operator === 'not_equals') passed = left !== right;
    else if (operator === 'contains') passed = left.toLowerCase().includes(right.toLowerCase());
    else if (operator === 'exists') passed = left.trim().length > 0;

    return {
      inputSummary: { left, operator, right },
      result: passed
        ? { ok: true, httpStatus: 200, data: { passed: true, left, operator, right }, durationMs: 2 }
        : {
            ok: false,
            httpStatus: 412,
            data: { passed: false, left, operator, right },
            durationMs: 2,
            error: `Condition failed: "${left}" ${operator.replace('_', ' ')} "${right}"`,
          },
    };
  }

  if (node.app === 'ai') {
    const modeMap: Record<string, 'transform' | 'summarize' | 'classify' | 'extract'> = {
      ai_transform: 'transform',
      ai_summarize: 'summarize',
      ai_classify: 'classify',
      ai_extract: 'extract',
    };
    const mode = modeMap[node.action] || 'transform';
    const prompt = str('prompt', 'Summarize the upstream payload.');
    const outputFormat = String(cfg.outputFormat || 'json') === 'text' ? 'text' : 'json';
    const started = Date.now();
    const res = await fetch('/api/ai/run-step', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode,
        prompt,
        inputData: context,
        outputFormat,
      }),
    });
    const json = await res.json();
    return {
      inputSummary: { mode, outputFormat, prompt },
      result: {
        ok: Boolean(json.ok),
        httpStatus: Number(json.status || res.status),
        data: json.data ?? null,
        durationMs: Number(json.durationMs || Date.now() - started),
        error: json.error,
      },
    };
  }

  if (node.app === 'http') {
    const method = (String(cfg.method || 'POST').toUpperCase() as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE');
    const url = str('url') || conn?.baseUrl || '';
    if (!url) {
      return {
        inputSummary: { method, url: '' },
        result: { ok: false, httpStatus: 400, data: null, durationMs: 0, error: 'Endpoint URL is required.' },
      };
    }
    const headers = safeParseJson(str('headersJson', '{}'), {}) as Record<string, string>;
    if (conn?.secretKey && !Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) {
      headers.Authorization = `Bearer ${conn.secretKey}`;
    }
    const rawBody = str('bodyJson', '');
    const body = method === 'GET' ? undefined : rawBody ? safeParseJson(rawBody, rawBody) : undefined;
    const result = await proxyHttpStep({ url, method, headers, body, timeoutMs });
    return { inputSummary: { method, url, body }, result };
  }

  if (node.app === 'gmail') {
    if (node.action === 'gmail_send') {
      const to = str('to');
      const subject = str('subject');
      const body = str('body');
      const confirmed = await requestConfirmation({
        title: 'Confirm Gmail send',
        description: `Conduit is about to send an email from your connected Gmail account during "${node.label}".`,
        details: [
          { label: 'To', value: to || '(missing recipient)' },
          { label: 'Subject', value: subject || '(no subject)' },
          { label: 'Preview', value: body.slice(0, 180) || '(empty body)' },
        ],
        confirmLabel: 'Send email',
      });
      if (!confirmed) {
        return {
          inputSummary: { to, subject },
          result: { ok: false, httpStatus: 499, data: null, durationMs: 0, error: 'Cancelled by user confirmation.' },
        };
      }
      const res = await gmailSendMessage(to, subject, body);
      return { inputSummary: { to, subject }, result: { ...res, httpStatus: res.status } };
    }
    const queryText = str('query', 'is:inbox');
    const maxResults = Number(cfg.maxResults || 5);
    const res = await gmailListMessages(queryText, maxResults);
    return { inputSummary: { query: queryText, maxResults }, result: { ...res, httpStatus: res.status } };
  }

  if (node.app === 'sheets') {
    const spreadsheetId = str('spreadsheetId');
    const range = str('range', 'A1:E20');
    if (node.action === 'sheets_append') {
      const valuesRaw = safeParseJson(str('valuesJson', '[]'), []);
      const values = Array.isArray(valuesRaw) ? valuesRaw : [valuesRaw];
      const confirmed = await requestConfirmation({
        title: 'Confirm Google Sheets update',
        description: `Conduit is about to append a new row to your spreadsheet during "${node.label}".`,
        details: [
          { label: 'Spreadsheet ID', value: spreadsheetId || '(missing ID)' },
          { label: 'Range', value: range },
          { label: 'Row values', value: JSON.stringify(values).slice(0, 200) },
        ],
        confirmLabel: 'Append row',
      });
      if (!confirmed) {
        return {
          inputSummary: { spreadsheetId, range, values },
          result: { ok: false, httpStatus: 499, data: null, durationMs: 0, error: 'Cancelled by user confirmation.' },
        };
      }
      const res = await sheetsAppendRow(spreadsheetId, range, values);
      return { inputSummary: { spreadsheetId, range, values }, result: { ...res, httpStatus: res.status } };
    }
    const res = await sheetsReadRange(spreadsheetId, range);
    return { inputSummary: { spreadsheetId, range }, result: { ...res, httpStatus: res.status } };
  }

  if (node.app === 'calendar') {
    if (node.action === 'calendar_create') {
      const summary = str('summary');
      const description = str('description');
      const startIso = str('startIso');
      const endIso = str('endIso');
      const confirmed = await requestConfirmation({
        title: 'Confirm Google Calendar event',
        description: `Conduit is about to create a new event on your primary Google Calendar during "${node.label}".`,
        details: [
          { label: 'Title', value: summary || '(missing title)' },
          { label: 'Start', value: startIso },
          { label: 'End', value: endIso },
        ],
        confirmLabel: 'Create event',
      });
      if (!confirmed) {
        return {
          inputSummary: { summary, startIso, endIso },
          result: { ok: false, httpStatus: 499, data: null, durationMs: 0, error: 'Cancelled by user confirmation.' },
        };
      }
      const res = await calendarCreateEvent(summary, description, startIso, endIso);
      return { inputSummary: { summary, startIso, endIso }, result: { ...res, httpStatus: res.status } };
    }
    const maxResults = Number(cfg.maxResults || 5);
    const res = await calendarListEvents(maxResults);
    return { inputSummary: { maxResults }, result: { ...res, httpStatus: res.status } };
  }

  if (node.app === 'github') {
    const repo = str('repo');
    if (!repo.includes('/')) {
      return {
        inputSummary: { repo },
        result: { ok: false, httpStatus: 400, data: null, durationMs: 0, error: 'Repository must be in owner/repo format.' },
      };
    }
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (conn?.secretKey) headers.Authorization = `Bearer ${conn.secretKey}`;

    if (node.action === 'github_list_issues') {
      const state = str('state', 'open');
      const url = `https://api.github.com/repos/${repo}/issues?state=${encodeURIComponent(state)}&per_page=10`;
      const result = await proxyHttpStep({ url, method: 'GET', headers, timeoutMs });
      return { inputSummary: { repo, state }, result };
    }
    if (node.action === 'github_comment_pr') {
      const issueNumber = Number(cfg.issueNumber || 1);
      const body = { body: str('body') };
      const url = `https://api.github.com/repos/${repo}/issues/${issueNumber}/comments`;
      const result = await proxyHttpStep({ url, method: 'POST', headers, body, timeoutMs });
      return { inputSummary: { repo, issueNumber, body }, result };
    }
    const labels = str('labels')
      .split(',')
      .map((l) => l.trim())
      .filter(Boolean);
    const body = { title: str('title'), body: str('body'), labels };
    const url = `https://api.github.com/repos/${repo}/issues`;
    const result = await proxyHttpStep({ url, method: 'POST', headers, body, timeoutMs });
    return { inputSummary: { repo, ...body }, result };
  }

  if (node.app === 'notion') {
    const databaseId = str('databaseId');
    if (!conn?.secretKey) {
      return {
        inputSummary: { databaseId },
        result: { ok: false, httpStatus: 401, data: null, durationMs: 0, error: 'Connect a Notion integration token in Connections first.' },
      };
    }
    if (!databaseId) {
      return {
        inputSummary: { databaseId },
        result: { ok: false, httpStatus: 400, data: null, durationMs: 0, error: 'Notion Database ID is required.' },
      };
    }
    const headers = {
      Authorization: `Bearer ${conn.secretKey}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    };
    if (node.action === 'notion_query_db') {
      const body = { page_size: Math.max(1, Math.min(25, Number(cfg.pageSize || 10))) };
      const result = await proxyHttpStep({
        url: `https://api.notion.com/v1/databases/${encodeURIComponent(databaseId)}/query`,
        method: 'POST',
        headers,
        body,
        timeoutMs,
      });
      return { inputSummary: { databaseId, ...body }, result };
    }
    const body = {
      parent: { database_id: databaseId },
      properties: {
        Name: { title: [{ text: { content: str('title', 'Untitled') } }] },
      },
      children: [
        {
          object: 'block',
          type: 'paragraph',
          paragraph: { rich_text: [{ type: 'text', text: { content: str('content') } }] },
        },
      ],
    };
    const result = await proxyHttpStep({
      url: 'https://api.notion.com/v1/pages',
      method: 'POST',
      headers,
      body,
      timeoutMs,
    });
    return { inputSummary: { databaseId, title: str('title') }, result };
  }

  if (node.app === 'linear') {
    if (!conn?.secretKey) {
      return {
        inputSummary: { action: node.action },
        result: { ok: false, httpStatus: 401, data: null, durationMs: 0, error: 'Connect a Linear API key in Connections first.' },
      };
    }
    const headers = {
      Authorization: conn.secretKey,
      'Content-Type': 'application/json',
    };
    const query =
      node.action === 'linear_list_issues'
        ? {
            query: `query { issues(first: ${Math.max(1, Math.min(25, Number(cfg.first || 10)))}) { nodes { id identifier title priority state { name } } } }`,
          }
        : {
            query: `mutation CreateIssue($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier title url } } }`,
            variables: {
              input: {
                teamId: str('teamId'),
                title: str('title', 'Conduit Issue'),
                description: str('description'),
                priority: Number(cfg.priority || 2),
              },
            },
          };
    const result = await proxyHttpStep({
      url: 'https://api.linear.app/graphql',
      method: 'POST',
      headers,
      body: query,
      timeoutMs,
    });
    return { inputSummary: query, result };
  }

  if (node.app === 'slack') {
    const url = str('webhookUrl') || conn?.baseUrl || conn?.secretKey || '';
    if (!url) {
      return {
        inputSummary: { text: str('text') },
        result: {
          ok: false,
          httpStatus: 400,
          data: null,
          durationMs: 0,
          error: 'Slack webhook URL is missing. Add it to this step or save a Slack connection.',
        },
      };
    }
    const body = { text: str('text') };
    const result = await proxyHttpStep({ url, method: 'POST', body, timeoutMs });
    return { inputSummary: { url, body }, result };
  }

  if (node.app === 'discord') {
    const url = str('webhookUrl') || conn?.baseUrl || conn?.secretKey || '';
    if (!url) {
      return {
        inputSummary: { content: str('content') },
        result: {
          ok: false,
          httpStatus: 400,
          data: null,
          durationMs: 0,
          error: 'Discord webhook URL is missing. Add it to this step or save a Discord connection.',
        },
      };
    }
    const body = { username: str('username', 'Conduit'), content: str('content') };
    const result = await proxyHttpStep({ url, method: 'POST', body, timeoutMs });
    return { inputSummary: { url, body }, result };
  }

  if (node.app === 'email') {
    const url = str('endpointUrl') || conn?.baseUrl || 'https://api.resend.com/emails';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (conn?.secretKey) headers.Authorization = `Bearer ${conn.secretKey}`;
    const body = {
      from: str('from'),
      to: str('to'),
      subject: str('subject'),
      text: str('text'),
    };
    const result = await proxyHttpStep({ url, method: 'POST', headers, body, timeoutMs });
    return { inputSummary: { url, to: body.to, subject: body.subject }, result };
  }

  const def = getActionDef(node.app, node.action);
  return {
    inputSummary: cfg,
    result: {
      ok: false,
      httpStatus: 400,
      data: null,
      durationMs: 0,
      error: `Unsupported action: ${def?.label || node.action}`,
    },
  };
}

export async function runWorkflowLive(
  workflow: Workflow,
  ownerId: string,
  connections: ConnectionProfile[],
  triggerMode: TriggerMode,
  callbacks: RunCallbacks
): Promise<ExecutionRun> {
  const runStartedAt = Date.now();
  const nodeMap = new Map(workflow.nodes.map((n) => [n.id, n]));
  const context: Record<string, unknown> = {};
  const records: StepExecutionRecord[] = [];
  const visited = new Set<string>();

  for (const node of workflow.nodes) {
    callbacks.onNodeStatus(node.id, 'queued');
  }

  const triggerNodes = workflow.nodes.filter((n) => n.app === 'trigger');
  const incomingCount = new Map<string, number>();
  for (const e of workflow.edges) {
    incomingCount.set(e.target, (incomingCount.get(e.target) || 0) + 1);
  }
  const roots =
    triggerNodes.length > 0
      ? triggerNodes
      : workflow.nodes.filter((n) => (incomingCount.get(n.id) || 0) === 0);

  const queue: string[] = roots.map((r) => r.id);
  let aborted = false;
  let failedStepCount = 0;
  let errorBranchRecovered = false;

  while (queue.length > 0 && !aborted) {
    const currentId = queue.shift()!;
    if (visited.has(currentId)) continue;
    const node = nodeMap.get(currentId);
    if (!node) continue;
    visited.add(currentId);

    const stepStartedAt = Date.now();
    const maxAttempts = 1 + Math.max(0, Math.min(3, node.errorPolicy.maxRetries || 0));
    let attempts = 0;
    let lastResult: SingleAttemptResult = {
      ok: false,
      httpStatus: 0,
      data: null,
      durationMs: 0,
      error: 'Step did not run.',
    };
    let lastInput: unknown = {};

    while (attempts < maxAttempts) {
      attempts += 1;
      callbacks.onNodeStatus(node.id, attempts === 1 ? 'running' : 'retrying');

      if (attempts > 1) {
        const delay = Math.min(4000, (node.errorPolicy.retryDelayMs || 500) * (attempts - 1));
        await wait(delay);
      }

      const attempt = await executeSingleAttempt(
        node,
        context,
        workflow.samplePayload,
        connections,
        callbacks.requestConfirmation
      );
      lastResult = attempt.result;
      lastInput = attempt.inputSummary;

      if (lastResult.ok) break;
      // Do not retry explicit user cancellation or 4xx validation errors except 408/429
      if (
        lastResult.httpStatus === 499 ||
        (lastResult.httpStatus >= 400 &&
          lastResult.httpStatus < 500 &&
          lastResult.httpStatus !== 408 &&
          lastResult.httpStatus !== 429)
      ) {
        break;
      }
    }

    const finalStatus: StepRunStatus = lastResult.ok ? 'succeeded' : 'failed';
    if (!lastResult.ok) {
      failedStepCount += 1;
    }

    const record: StepExecutionRecord = {
      nodeId: node.id,
      label: node.label,
      app: node.app,
      action: node.action,
      status: finalStatus,
      attempts,
      httpStatus: lastResult.httpStatus,
      durationMs: Date.now() - stepStartedAt,
      inputPreview: truncatePreview(lastInput),
      outputPreview: truncatePreview(lastResult.data),
      errorMessage: (lastResult.error || '').slice(0, 600),
      startedAtMs: stepStartedAt,
    };

    records.push(record);
    context[node.id] = lastResult.ok
      ? lastResult.data
      : { ok: false, error: lastResult.error, status: lastResult.httpStatus, data: lastResult.data };
    callbacks.onStepOutput(node.id, context[node.id]);
    callbacks.onNodeStatus(node.id, finalStatus, record);

    if (lastResult.ok) {
      const successEdges = workflow.edges.filter((e) => e.source === node.id && e.port === 'success');
      callbacks.onActiveEdges(successEdges.map((e) => e.id));
      for (const e of successEdges) {
        if (!visited.has(e.target)) queue.push(e.target);
      }
    } else {
      const policy = node.errorPolicy.onError;
      if (policy === 'branch') {
        const errorEdges = workflow.edges.filter((e) => e.source === node.id && e.port === 'error');
        if (errorEdges.length > 0) {
          errorBranchRecovered = true;
          callbacks.onActiveEdges(errorEdges.map((e) => e.id));
          for (const e of errorEdges) {
            if (!visited.has(e.target)) queue.push(e.target);
          }
        } else {
          aborted = true;
        }
      } else if (policy === 'continue') {
        const successEdges = workflow.edges.filter((e) => e.source === node.id && e.port === 'success');
        callbacks.onActiveEdges(successEdges.map((e) => e.id));
        for (const e of successEdges) {
          if (!visited.has(e.target)) queue.push(e.target);
        }
      } else {
        aborted = true;
      }
    }
  }

  // Mark unvisited nodes as skipped
  for (const node of workflow.nodes) {
    if (!visited.has(node.id)) {
      callbacks.onNodeStatus(node.id, 'skipped');
    }
  }
  callbacks.onActiveEdges([]);

  let runStatus: RunStatus = 'succeeded';
  if (failedStepCount > 0) {
    runStatus = !aborted && (errorBranchRecovered || failedStepCount < records.length) ? 'partial' : 'failed';
  }

  return {
    id: generateId('run'),
    ownerId,
    workflowId: workflow.id,
    workflowName: workflow.name,
    status: runStatus,
    triggerMode,
    durationMs: Date.now() - runStartedAt,
    stepCount: records.length,
    failedStepCount,
    steps: records,
    createdAtMs: runStartedAt,
  };
}
