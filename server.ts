import 'dotenv/config';
import express, { Request, Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isPrivateIp(address: string): boolean {
  const normalized = address.trim().toLowerCase();
  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    return isPrivateIp(normalized.slice(7));
  }

  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (version === 6) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
      return true;
    }
    if (normalized.startsWith('ff')) return true;
    return false;
  }

  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not permitted.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Private or local network hosts are blocked for security.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private or loopback IP addresses are blocked for security.');
    }
    return parsed;
  }

  // Block integer / octal / hex obfuscated IP hostnames
  if (/^(0x[0-9a-f]+|\d+)$/i.test(hostname)) {
    throw new Error('Invalid hostname format.');
  }

  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve host "${hostname}".`);
  }

  if (!records.length) {
    throw new Error(`Host "${hostname}" did not resolve to any address.`);
  }

  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Target host resolves to a restricted private network address.');
    }
  }

  return parsed;
}

async function readResponseWithCap(response: globalThis.Response): Promise<{ text: string; truncated: boolean }> {
  if (!response.body) {
    return { text: '', truncated: false };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      const remaining = MAX_RESPONSE_BYTES - (total - value.byteLength);
      if (remaining > 0) {
        chunks.push(value.slice(0, remaining));
      }
      truncated = true;
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(chunks.reduce((acc, c) => acc + c.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { text: new TextDecoder('utf-8', { fatal: false }).decode(combined), truncated };
}

const ExecuteStepSchema = z.object({
  url: z.string().min(1).max(2048),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).default('POST'),
  headers: z.record(z.string(), z.string()).optional().default({}),
  body: z.unknown().optional(),
  timeoutMs: z.number().int().min(500).max(25000).optional().default(12000),
});

const BLOCKED_REQUEST_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
  'keep-alive',
  'upgrade',
  'cookie',
]);

app.post('/api/execute/step', async (req: Request, res: Response) => {
  const parsed = ExecuteStepSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      ok: false,
      status: 0,
      statusText: 'Bad Request',
      durationMs: 0,
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    });
    return;
  }

  const { url, method, headers, body, timeoutMs } = parsed.data;
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = await assertSafePublicUrl(url);
    const sanitizedHeaders = new Headers();
    for (const [rawKey, rawVal] of Object.entries(headers)) {
      const key = rawKey.trim().toLowerCase();
      if (!key || BLOCKED_REQUEST_HEADERS.has(key)) continue;
      if (rawVal.length > 4096) continue;
      sanitizedHeaders.set(rawKey.trim(), rawVal);
    }

    const hasBody = method !== 'GET' && body !== undefined && body !== null && body !== '';
    let serializedBody: string | undefined;
    if (hasBody) {
      if (typeof body === 'string') {
        serializedBody = body;
      } else {
        serializedBody = JSON.stringify(body);
        if (!sanitizedHeaders.has('content-type')) {
          sanitizedHeaders.set('Content-Type', 'application/json');
        }
      }
    }

    let response: globalThis.Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(currentUrl.toString(), {
        method,
        headers: sanitizedHeaders,
        body: serializedBody,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) break;
        if (hop === MAX_REDIRECTS) {
          throw new Error('Too many redirects.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await assertSafePublicUrl(nextUrl);
        continue;
      }
      break;
    }

    if (!response) {
      throw new Error('No response received from upstream endpoint.');
    }

    const { text, truncated } = await readResponseWithCap(response);
    const contentType = response.headers.get('content-type') || '';
    let parsedData: unknown = text;
    if (text && (contentType.includes('application/json') || text.trim().startsWith('{') || text.trim().startsWith('['))) {
      try {
        parsedData = JSON.parse(text);
      } catch {
        parsedData = text;
      }
    }

    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      if (['content-type', 'x-ratelimit-remaining', 'x-request-id', 'retry-after'].includes(key.toLowerCase())) {
        responseHeaders[key] = value;
      }
    });

    res.status(200).json({
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
      data: parsedData,
      truncated,
      durationMs: Date.now() - startedAt,
      error: response.ok ? undefined : `HTTP ${response.status} ${response.statusText}`,
    });
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const message = isAbort
      ? `Request timed out after ${timeoutMs}ms.`
      : err instanceof Error
        ? err.message
        : 'Outbound request failed.';
    res.status(200).json({
      ok: false,
      status: isAbort ? 408 : 0,
      statusText: isAbort ? 'Timeout' : 'Network Error',
      headers: {},
      data: null,
      durationMs,
      error: message,
    });
  } finally {
    clearTimeout(timer);
  }
});

const RunAiStepSchema = z.object({
  mode: z.enum(['transform', 'summarize', 'classify', 'extract']).default('transform'),
  prompt: z.string().min(1).max(4000),
  inputData: z.unknown().optional(),
  outputFormat: z.enum(['text', 'json']).default('json'),
});

app.post('/api/ai/run-step', async (req: Request, res: Response) => {
  const parsed = RunAiStepSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid AI step input.' });
    return;
  }

  const startedAt = Date.now();
  try {
    const ai = getGeminiClient();
    const { mode, prompt, inputData, outputFormat } = parsed.data;
    const serializedInput =
      typeof inputData === 'string'
        ? inputData.slice(0, 12000)
        : JSON.stringify(inputData ?? {}, null, 2).slice(0, 12000);

    const systemInstruction = `You are an automation workflow step executor operating in "${mode}" mode. Follow the user's instruction accurately using the provided upstream step payload. ${
      outputFormat === 'json'
        ? 'Return valid JSON with clear, concise fields useful to downstream automation steps.'
        : 'Return clean, concise plain text ready to send in a message or email.'
    }`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `Instruction:\n${prompt}\n\nUpstream Payload:\n${serializedInput}`,
      generation_config: { thinking_level: 'low' },
      ...(outputFormat === 'json'
        ? { response_format: { type: 'text', mime_type: 'application/json' } }
        : {}),
      store: false,
    });

    const rawText = interaction.output_text?.trim() ?? '';
    let result: unknown = rawText;
    if (outputFormat === 'json') {
      try {
        result = rawText ? JSON.parse(rawText) : {};
      } catch {
        result = { text: rawText };
      }
    }

    res.status(200).json({
      ok: true,
      status: 200,
      data: result,
      durationMs: Date.now() - startedAt,
    });
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const msg = err instanceof Error ? err.message : 'AI step execution failed.';
    if (msg === 'MISSING_GEMINI_API_KEY') {
      res.status(503).json({
        ok: false,
        status: 503,
        durationMs,
        error: 'Gemini API key is not configured. Please check Settings > Secrets.',
      });
      return;
    }
    const status = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') ? 429 : 500;
    res.status(status).json({
      ok: false,
      status,
      durationMs,
      error: status === 429
        ? 'AI rate limit reached. Try again shortly or check your billing tier in Settings > Secrets.'
        : `AI execution error: ${msg}`,
    });
  }
});

const GenerateWorkflowSchema = z.object({
  prompt: z.string().min(4).max(2000),
});

app.post('/api/ai/generate-workflow', async (req: Request, res: Response) => {
  const parsed = GenerateWorkflowSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please describe the workflow you want to build (at least 4 characters).' });
    return;
  }

  try {
    const ai = getGeminiClient();
    const systemInstruction = `You design multi-step automation workflows for Conduit, a visual node studio.
Available apps and actions:
- trigger: webhook_received, manual_trigger, schedule_event
- ai: ai_transform, ai_summarize, ai_classify, ai_extract
- http: http_request
- logic: condition_check, delay_step
- gmail: gmail_list, gmail_send
- sheets: sheets_read, sheets_append
- calendar: calendar_list, calendar_create
- github: github_create_issue, github_list_issues, github_comment_pr
- notion: notion_create_page, notion_query_db
- linear: linear_create_issue, linear_list_issues
- slack: slack_send_message
- discord: discord_send_message
- email: email_send_webhook

Rules:
1. Always start with exactly one node where app="trigger".
2. Use simple short ids like "trigger_1", "step_1", "step_2", "fallback_1".
3. Position nodes left-to-right cleanly on a drafting grid: trigger at x=60,y=180; each sequential column +290px x; error fallback branches at y=380 below the failing step.
4. Connect nodes with edges specifying source, target, and port ("success" or "error"). Include at least one meaningful error-handling route or retry policy (maxRetries 1-3, onError "retry_then_branch" | "continue" | "stop").
5. Reference upstream values using {{trigger_1.field}} or {{step_1.field}} placeholders in config fields.
6. Keep total nodes between 3 and 7 for clarity. Return strict JSON matching the schema.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: parsed.data.prompt,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Concise human-readable workflow title.' },
            description: { type: 'string', description: 'One-sentence summary of what the workflow automates.' },
            samplePayloadJson: { type: 'string', description: 'Valid JSON object string representing a realistic sample trigger payload.' },
            nodes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  app: {
                    type: 'string',
                    enum: ['trigger', 'ai', 'http', 'logic', 'gmail', 'sheets', 'calendar', 'github', 'notion', 'linear', 'slack', 'discord', 'email'],
                  },
                  action: { type: 'string' },
                  label: { type: 'string' },
                  x: { type: 'number' },
                  y: { type: 'number' },
                  configJson: { type: 'string', description: 'Valid JSON object string of configuration fields for this action.' },
                  onError: { type: 'string', enum: ['stop', 'continue', 'branch'] },
                  maxRetries: { type: 'number' },
                  retryDelayMs: { type: 'number' },
                  timeoutMs: { type: 'number' },
                },
                required: ['id', 'app', 'action', 'label', 'x', 'y', 'configJson', 'onError', 'maxRetries', 'retryDelayMs', 'timeoutMs'],
              },
            },
            edges: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  source: { type: 'string' },
                  target: { type: 'string' },
                  port: { type: 'string', enum: ['success', 'error'] },
                },
                required: ['id', 'source', 'target', 'port'],
              },
            },
          },
          required: ['name', 'description', 'samplePayloadJson', 'nodes', 'edges'],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: 'The AI returned an empty workflow. Try adding more detail to your prompt.' });
      return;
    }

    const raw = JSON.parse(text) as {
      name: string;
      description: string;
      samplePayloadJson: string;
      nodes: Array<{
        id: string;
        app: string;
        action: string;
        label: string;
        x: number;
        y: number;
        configJson: string;
        onError: 'stop' | 'continue' | 'branch';
        maxRetries: number;
        retryDelayMs: number;
        timeoutMs: number;
      }>;
      edges: Array<{ id: string; source: string; target: string; port: 'success' | 'error' }>;
    };

    const safeJson = (val: string): Record<string, unknown> => {
      try {
        const parsedObj = JSON.parse(val);
        return parsedObj && typeof parsedObj === 'object' && !Array.isArray(parsedObj) ? parsedObj : {};
      } catch {
        return {};
      }
    };

    const cleanWorkflow = {
      name: String(raw.name || 'Generated Workflow').slice(0, 140),
      description: String(raw.description || '').slice(0, 500),
      samplePayload: safeJson(raw.samplePayloadJson),
      nodes: (raw.nodes || []).slice(0, 20).map((n, idx) => ({
        id: String(n.id || `node_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48),
        app: n.app,
        action: n.action,
        label: String(n.label || n.action).slice(0, 80),
        position: {
          x: Number.isFinite(n.x) ? Math.max(20, Math.min(2400, Math.round(n.x))) : 60 + idx * 290,
          y: Number.isFinite(n.y) ? Math.max(20, Math.min(1400, Math.round(n.y))) : 180,
        },
        config: safeJson(n.configJson),
        errorPolicy: {
          onError: n.onError === 'continue' || n.onError === 'branch' ? n.onError : 'stop',
          maxRetries: Math.max(0, Math.min(3, Math.round(Number(n.maxRetries) || 0))),
          retryDelayMs: Math.max(100, Math.min(5000, Math.round(Number(n.retryDelayMs) || 600))),
          timeoutMs: Math.max(1000, Math.min(25000, Math.round(Number(n.timeoutMs) || 12000))),
        },
      })),
      edges: (raw.edges || []).slice(0, 50).map((e, idx) => ({
        id: String(e.id || `edge_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
        source: String(e.source).replace(/[^a-zA-Z0-9_-]/g, '_'),
        target: String(e.target).replace(/[^a-zA-Z0-9_-]/g, '_'),
        port: e.port === 'error' ? 'error' : 'success',
      })),
    };

    res.status(200).json({ workflow: cleanWorkflow });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to generate workflow.';
    if (msg === 'MISSING_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'Gemini API key is not configured. Please check Settings > Secrets.',
      });
      return;
    }
    const status = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') ? 429 : 500;
    res.status(status).json({
      error: status === 429
        ? 'AI rate limit reached. Try again shortly or check your billing tier in Settings > Secrets.'
        : `Could not generate workflow: ${msg}`,
    });
  }
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({ ok: true });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Conduit server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
