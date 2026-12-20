import { AppId, ConnectionProvider, Workflow } from '../types/workflow';

export interface ConfigFieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'number' | 'password';
  placeholder?: string;
  options?: Array<{ label: string; value: string }>;
  required?: boolean;
  help?: string;
}

export interface ActionDef {
  id: string;
  label: string;
  description: string;
  mutatingGoogle?: boolean;
  defaultConfig: Record<string, string | number | boolean>;
  fields: ConfigFieldDef[];
}

export interface AppCatalogEntry {
  id: AppId;
  name: string;
  category: 'Triggers' | 'AI & Logic' | 'APIs' | 'Google Workspace' | 'Developer' | 'Messaging';
  description: string;
  connectionProvider?: ConnectionProvider;
  requiresGoogleAuth?: boolean;
  actions: ActionDef[];
}

export const APP_CATALOG: AppCatalogEntry[] = [
  {
    id: 'trigger',
    name: 'Trigger',
    category: 'Triggers',
    description: 'Entry point payload that starts a workflow run.',
    actions: [
      {
        id: 'webhook_received',
        label: 'Webhook payload',
        description: 'Start from an incoming JSON webhook event.',
        defaultConfig: { path: '/webhooks/events', method: 'POST' },
        fields: [
          { key: 'path', label: 'Endpoint path', type: 'text', placeholder: '/webhooks/issues' },
          {
            key: 'method',
            label: 'Method',
            type: 'select',
            options: [
              { label: 'POST', value: 'POST' },
              { label: 'PUT', value: 'PUT' },
              { label: 'GET', value: 'GET' },
            ],
          },
        ],
      },
      {
        id: 'manual_trigger',
        label: 'Manual test trigger',
        description: 'Run on demand with custom JSON input.',
        defaultConfig: { label: 'On-demand run' },
        fields: [{ key: 'label', label: 'Trigger note', type: 'text', placeholder: 'Weekly sync' }],
      },
      {
        id: 'schedule_event',
        label: 'Scheduled tick',
        description: 'Simulated cron/interval trigger payload.',
        defaultConfig: { cron: '0 9 * * 1-5' },
        fields: [{ key: 'cron', label: 'Cron expression', type: 'text', placeholder: '0 9 * * 1-5' }],
      },
    ],
  },
  {
    id: 'ai',
    name: 'AI Step',
    category: 'AI & Logic',
    description: 'Transform, summarize, classify, or extract structured data with Gemini.',
    actions: [
      {
        id: 'ai_transform',
        label: 'Transform payload',
        description: 'Reshape or enrich upstream data into clean JSON or text.',
        defaultConfig: {
          prompt: 'Summarize the incoming payload into { "title": "...", "severity": "low|medium|high", "summary": "..." }.',
          outputFormat: 'json',
        },
        fields: [
          {
            key: 'prompt',
            label: 'Instruction',
            type: 'textarea',
            placeholder: 'Describe how to transform {{trigger_1.body}}...',
          },
          {
            key: 'outputFormat',
            label: 'Output format',
            type: 'select',
            options: [
              { label: 'Structured JSON', value: 'json' },
              { label: 'Plain text', value: 'text' },
            ],
          },
        ],
      },
      {
        id: 'ai_summarize',
        label: 'Summarize text',
        description: 'Condense long emails, issues, or API responses.',
        defaultConfig: {
          prompt: 'Write a crisp 2-sentence engineering summary highlighting action items.',
          outputFormat: 'text',
        },
        fields: [
          { key: 'prompt', label: 'Summary focus', type: 'textarea', placeholder: 'Focus on urgency and owner...' },
          {
            key: 'outputFormat',
            label: 'Output format',
            type: 'select',
            options: [
              { label: 'Plain text', value: 'text' },
              { label: 'Structured JSON', value: 'json' },
            ],
          },
        ],
      },
      {
        id: 'ai_classify',
        label: 'Classify & score',
        description: 'Categorize tickets, leads, or alerts into JSON fields.',
        defaultConfig: {
          prompt: 'Classify the request into category, priority (p0-p3), and confidence (0-1). Return JSON.',
          outputFormat: 'json',
        },
        fields: [
          { key: 'prompt', label: 'Classification rules', type: 'textarea' },
          {
            key: 'outputFormat',
            label: 'Output format',
            type: 'select',
            options: [
              { label: 'Structured JSON', value: 'json' },
              { label: 'Plain text', value: 'text' },
            ],
          },
        ],
      },
      {
        id: 'ai_extract',
        label: 'Extract fields',
        description: 'Pull names, IDs, dates, or numbers from unstructured text.',
        defaultConfig: {
          prompt: 'Extract sender, topic, dueDate, and actionItems as JSON.',
          outputFormat: 'json',
        },
        fields: [
          { key: 'prompt', label: 'Fields to extract', type: 'textarea' },
          {
            key: 'outputFormat',
            label: 'Output format',
            type: 'select',
            options: [
              { label: 'Structured JSON', value: 'json' },
              { label: 'Plain text', value: 'text' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'http',
    name: 'HTTP & Webhook',
    category: 'APIs',
    description: 'Call any external REST API or webhook endpoint.',
    connectionProvider: 'http',
    actions: [
      {
        id: 'http_request',
        label: 'HTTP request',
        description: 'Send GET, POST, PUT, PATCH, or DELETE to an external URL.',
        defaultConfig: {
          method: 'POST',
          url: 'https://httpbin.org/post',
          headersJson: '{"Content-Type": "application/json"}',
          bodyJson: '{\n  "event": "{{trigger_1.event}}",\n  "summary": "{{step_1.summary}}"\n}',
        },
        fields: [
          {
            key: 'method',
            label: 'Method',
            type: 'select',
            options: [
              { label: 'GET', value: 'GET' },
              { label: 'POST', value: 'POST' },
              { label: 'PUT', value: 'PUT' },
              { label: 'PATCH', value: 'PATCH' },
              { label: 'DELETE', value: 'DELETE' },
            ],
          },
          { key: 'url', label: 'Endpoint URL', type: 'text', placeholder: 'https://api.example.com/v1/events' },
          { key: 'headersJson', label: 'Headers (JSON)', type: 'textarea', placeholder: '{"Authorization": "Bearer ..."}' },
          { key: 'bodyJson', label: 'Request body (JSON)', type: 'textarea', placeholder: '{"hello": "world"}' },
        ],
      },
    ],
  },
  {
    id: 'logic',
    name: 'Logic',
    category: 'AI & Logic',
    description: 'Validate conditions or pause between steps.',
    actions: [
      {
        id: 'condition_check',
        label: 'Assert condition',
        description: 'Check a value and route to the error port if it fails.',
        defaultConfig: {
          leftValue: '{{trigger_1.severity}}',
          operator: 'equals',
          rightValue: 'high',
        },
        fields: [
          { key: 'leftValue', label: 'Value / variable', type: 'text', placeholder: '{{step_1.severity}}' },
          {
            key: 'operator',
            label: 'Operator',
            type: 'select',
            options: [
              { label: 'Equals', value: 'equals' },
              { label: 'Not equals', value: 'not_equals' },
              { label: 'Contains', value: 'contains' },
              { label: 'Is not empty', value: 'exists' },
            ],
          },
          { key: 'rightValue', label: 'Expected value', type: 'text', placeholder: 'high' },
        ],
      },
      {
        id: 'delay_step',
        label: 'Delay',
        description: 'Pause execution briefly before the next step.',
        defaultConfig: { delayMs: 800 },
        fields: [{ key: 'delayMs', label: 'Delay (ms)', type: 'number', placeholder: '800' }],
      },
    ],
  },
  {
    id: 'gmail',
    name: 'Gmail',
    category: 'Google Workspace',
    description: 'Read recent threads or send emails using your connected Google account.',
    requiresGoogleAuth: true,
    actions: [
      {
        id: 'gmail_list',
        label: 'List messages',
        description: 'Search and fetch recent Gmail messages.',
        defaultConfig: { query: 'is:inbox', maxResults: 5 },
        fields: [
          { key: 'query', label: 'Search query', type: 'text', placeholder: 'is:unread label:inbox' },
          { key: 'maxResults', label: 'Max messages', type: 'number', placeholder: '5' },
        ],
      },
      {
        id: 'gmail_send',
        label: 'Send email',
        description: 'Send a message from your connected Gmail account (asks confirmation).',
        mutatingGoogle: true,
        defaultConfig: {
          to: '',
          subject: '[Conduit] {{trigger_1.title}}',
          body: 'Summary:\n{{step_1.summary}}',
        },
        fields: [
          { key: 'to', label: 'Recipient email', type: 'text', placeholder: 'team@company.com' },
          { key: 'subject', label: 'Subject', type: 'text', placeholder: 'Workflow update' },
          { key: 'body', label: 'Message body', type: 'textarea', placeholder: 'Write your message...' },
        ],
      },
    ],
  },
  {
    id: 'sheets',
    name: 'Google Sheets',
    category: 'Google Workspace',
    description: 'Read or append rows directly to your Google Sheets.',
    requiresGoogleAuth: true,
    actions: [
      {
        id: 'sheets_read',
        label: 'Read range',
        description: 'Read cell values from a spreadsheet range.',
        defaultConfig: { spreadsheetId: '', range: 'A1:E20' },
        fields: [
          { key: 'spreadsheetId', label: 'Spreadsheet ID', type: 'text', placeholder: '1BxiMVs0XRA5...' },
          { key: 'range', label: 'Cell range', type: 'text', placeholder: 'Sheet1!A1:E20' },
        ],
      },
      {
        id: 'sheets_append',
        label: 'Append row',
        description: 'Add a row to a Google Sheet (asks confirmation).',
        mutatingGoogle: true,
        defaultConfig: {
          spreadsheetId: '',
          range: 'A1',
          valuesJson: '["{{trigger_1.event}}", "{{step_1.summary}}", "open"]',
        },
        fields: [
          { key: 'spreadsheetId', label: 'Spreadsheet ID', type: 'text', placeholder: '1BxiMVs0XRA5...' },
          { key: 'range', label: 'Target range / sheet', type: 'text', placeholder: 'Sheet1!A1' },
          { key: 'valuesJson', label: 'Row values (JSON array)', type: 'textarea', placeholder: '["col1", "col2"]' },
        ],
      },
    ],
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    category: 'Google Workspace',
    description: 'List upcoming events or create new calendar invites.',
    requiresGoogleAuth: true,
    actions: [
      {
        id: 'calendar_list',
        label: 'List upcoming events',
        description: 'Read upcoming events from your primary Google Calendar.',
        defaultConfig: { maxResults: 5 },
        fields: [{ key: 'maxResults', label: 'Max events', type: 'number', placeholder: '5' }],
      },
      {
        id: 'calendar_create',
        label: 'Create event',
        description: 'Schedule a calendar event (asks confirmation).',
        mutatingGoogle: true,
        defaultConfig: {
          summary: 'Follow-up: {{trigger_1.title}}',
          description: '{{step_1.summary}}',
          startIso: '2026-12-21T10:00:00Z',
          endIso: '2026-12-21T10:30:00Z',
        },
        fields: [
          { key: 'summary', label: 'Event title', type: 'text', placeholder: 'Incident triage' },
          { key: 'description', label: 'Description', type: 'textarea' },
          { key: 'startIso', label: 'Start time (ISO 8601)', type: 'text', placeholder: '2026-12-21T10:00:00Z' },
          { key: 'endIso', label: 'End time (ISO 8601)', type: 'text', placeholder: '2026-12-21T10:30:00Z' },
        ],
      },
    ],
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'Developer',
    description: 'Create issues, list repo activity, or comment on pull requests.',
    connectionProvider: 'github',
    actions: [
      {
        id: 'github_create_issue',
        label: 'Create issue',
        description: 'Open a new issue via the GitHub REST API.',
        defaultConfig: {
          repo: 'owner/repository',
          title: '{{trigger_1.title}}',
          body: '{{step_1.summary}}',
          labels: 'automation,triage',
        },
        fields: [
          { key: 'repo', label: 'Repository (owner/repo)', type: 'text', placeholder: 'acme/web-app' },
          { key: 'title', label: 'Issue title', type: 'text' },
          { key: 'body', label: 'Issue body', type: 'textarea' },
          { key: 'labels', label: 'Labels (comma-separated)', type: 'text', placeholder: 'bug,triage' },
        ],
      },
      {
        id: 'github_list_issues',
        label: 'List issues',
        description: 'Fetch open issues from a repository.',
        defaultConfig: { repo: 'owner/repository', state: 'open' },
        fields: [
          { key: 'repo', label: 'Repository (owner/repo)', type: 'text', placeholder: 'acme/web-app' },
          {
            key: 'state',
            label: 'Issue state',
            type: 'select',
            options: [
              { label: 'Open', value: 'open' },
              { label: 'Closed', value: 'closed' },
              { label: 'All', value: 'all' },
            ],
          },
        ],
      },
      {
        id: 'github_comment_pr',
        label: 'Comment on issue/PR',
        description: 'Post a comment to an existing issue or pull request.',
        defaultConfig: { repo: 'owner/repository', issueNumber: 1, body: '{{step_1.summary}}' },
        fields: [
          { key: 'repo', label: 'Repository (owner/repo)', type: 'text', placeholder: 'acme/web-app' },
          { key: 'issueNumber', label: 'Issue / PR number', type: 'number', placeholder: '42' },
          { key: 'body', label: 'Comment body', type: 'textarea' },
        ],
      },
    ],
  },
  {
    id: 'notion',
    name: 'Notion',
    category: 'Developer',
    description: 'Create pages or query databases in Notion.',
    connectionProvider: 'notion',
    actions: [
      {
        id: 'notion_create_page',
        label: 'Create database page',
        description: 'Insert a new item into a Notion database.',
        defaultConfig: {
          databaseId: '',
          title: '{{trigger_1.title}}',
          content: '{{step_1.summary}}',
        },
        fields: [
          { key: 'databaseId', label: 'Database ID', type: 'text', placeholder: '32-char Notion DB ID' },
          { key: 'title', label: 'Page title', type: 'text' },
          { key: 'content', label: 'Page body text', type: 'textarea' },
        ],
      },
      {
        id: 'notion_query_db',
        label: 'Query database',
        description: 'Fetch records from a Notion database.',
        defaultConfig: { databaseId: '', pageSize: 10 },
        fields: [
          { key: 'databaseId', label: 'Database ID', type: 'text', placeholder: '32-char Notion DB ID' },
          { key: 'pageSize', label: 'Max items', type: 'number', placeholder: '10' },
        ],
      },
    ],
  },
  {
    id: 'linear',
    name: 'Linear',
    category: 'Developer',
    description: 'Create or list engineering issues via Linear GraphQL API.',
    connectionProvider: 'linear',
    actions: [
      {
        id: 'linear_create_issue',
        label: 'Create issue',
        description: 'Create a new Linear issue inside a team.',
        defaultConfig: {
          teamId: '',
          title: '{{trigger_1.title}}',
          description: '{{step_1.summary}}',
          priority: 2,
        },
        fields: [
          { key: 'teamId', label: 'Team ID', type: 'text', placeholder: 'Linear team UUID' },
          { key: 'title', label: 'Issue title', type: 'text' },
          { key: 'description', label: 'Description', type: 'textarea' },
          {
            key: 'priority',
            label: 'Priority',
            type: 'select',
            options: [
              { label: 'Urgent (1)', value: '1' },
              { label: 'High (2)', value: '2' },
              { label: 'Medium (3)', value: '3' },
              { label: 'Low (4)', value: '4' },
            ],
          },
        ],
      },
      {
        id: 'linear_list_issues',
        label: 'List recent issues',
        description: 'Fetch the most recent issues from Linear.',
        defaultConfig: { first: 10 },
        fields: [{ key: 'first', label: 'Count', type: 'number', placeholder: '10' }],
      },
    ],
  },
  {
    id: 'slack',
    name: 'Slack',
    category: 'Messaging',
    description: 'Send formatted notifications to Slack via incoming webhook.',
    connectionProvider: 'slack',
    actions: [
      {
        id: 'slack_send_message',
        label: 'Send webhook message',
        description: 'Post a message to a Slack channel webhook URL.',
        defaultConfig: {
          webhookUrl: '',
          text: '*{{trigger_1.title}}*\n{{step_1.summary}}',
        },
        fields: [
          { key: 'webhookUrl', label: 'Webhook URL (or use connection)', type: 'text', placeholder: 'https://hooks.slack.com/services/...' },
          { key: 'text', label: 'Message text', type: 'textarea' },
        ],
      },
    ],
  },
  {
    id: 'discord',
    name: 'Discord',
    category: 'Messaging',
    description: 'Deliver alerts to Discord channels using webhooks.',
    connectionProvider: 'discord',
    actions: [
      {
        id: 'discord_send_message',
        label: 'Send webhook message',
        description: 'Post a message to a Discord webhook URL.',
        defaultConfig: {
          webhookUrl: '',
          username: 'Conduit Bot',
          content: '**{{trigger_1.title}}**\n{{step_1.summary}}',
        },
        fields: [
          { key: 'webhookUrl', label: 'Webhook URL (or use connection)', type: 'text', placeholder: 'https://discord.com/api/webhooks/...' },
          { key: 'username', label: 'Sender name', type: 'text', placeholder: 'Conduit Bot' },
          { key: 'content', label: 'Message content', type: 'textarea' },
        ],
      },
    ],
  },
  {
    id: 'email',
    name: 'Email Webhook',
    category: 'Messaging',
    description: 'Send transactional emails via Resend API or a custom email webhook.',
    connectionProvider: 'email',
    actions: [
      {
        id: 'email_send_webhook',
        label: 'Send via Resend / webhook',
        description: 'Dispatch an email through Resend or your custom webhook URL.',
        defaultConfig: {
          endpointUrl: 'https://api.resend.com/emails',
          from: 'Conduit Alerts <onboarding@resend.dev>',
          to: 'ops@example.com',
          subject: '{{trigger_1.title}}',
          text: '{{step_1.summary}}',
        },
        fields: [
          { key: 'endpointUrl', label: 'API / Webhook URL', type: 'text', placeholder: 'https://api.resend.com/emails' },
          { key: 'from', label: 'From address', type: 'text', placeholder: 'Alerts <noreply@yourdomain.com>' },
          { key: 'to', label: 'To address', type: 'text', placeholder: 'team@yourdomain.com' },
          { key: 'subject', label: 'Subject', type: 'text' },
          { key: 'text', label: 'Plain text body', type: 'textarea' },
        ],
      },
    ],
  },
];

export const APP_MAP: Record<AppId, AppCatalogEntry> = APP_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AppId, AppCatalogEntry>
);

export function getActionDef(app: AppId, actionId: string): ActionDef | undefined {
  const entry = APP_MAP[app];
  return entry?.actions.find((a) => a.id === actionId) ?? entry?.actions[0];
}

export function getProviderLabel(provider: ConnectionProvider): string {
  switch (provider) {
    case 'http':
      return 'HTTP / REST API';
    case 'github':
      return 'GitHub';
    case 'notion':
      return 'Notion';
    case 'linear':
      return 'Linear';
    case 'slack':
      return 'Slack';
    case 'discord':
      return 'Discord';
    case 'email':
      return 'Email Webhook';
  }
}

export function createStarterWorkflow(ownerId: string): Workflow {
  const now = Date.now();
  return {
    id: `wf_triage_${now.toString(36)}`,
    ownerId,
    name: 'Incident Triage & Dispatch',
    description: 'Classifies an incoming alert with AI, forwards the enriched payload to an API, and routes failures to a fallback webhook.',
    samplePayload: {
      event: 'api_error_spike',
      title: 'Checkout 502 spike in us-east',
      service: 'payments-gateway',
      errorRate: 8.4,
      details: 'Upstream timeout rate rose from 0.2% to 8.4% over the last 4 minutes after deploy v2.14.3.',
    },
    nodes: [
      {
        id: 'trigger_1',
        app: 'trigger',
        action: 'webhook_received',
        label: 'Alert Webhook',
        position: { x: 60, y: 150 },
        config: { path: '/webhooks/alerts', method: 'POST' },
        errorPolicy: { onError: 'stop', maxRetries: 0, retryDelayMs: 500, timeoutMs: 10000 },
      },
      {
        id: 'step_ai_1',
        app: 'ai',
        action: 'ai_classify',
        label: 'AI Severity Triage',
        position: { x: 350, y: 150 },
        config: {
          prompt:
            'Classify this alert into JSON with keys: severity ("p0"|"p1"|"p2"), summary (concise 1 sentence), recommendedOwner, and shouldPage (boolean).',
          outputFormat: 'json',
        },
        errorPolicy: { onError: 'branch', maxRetries: 1, retryDelayMs: 600, timeoutMs: 15000 },
      },
      {
        id: 'step_http_1',
        app: 'http',
        action: 'http_request',
        label: 'Dispatch to API',
        position: { x: 640, y: 150 },
        config: {
          method: 'POST',
          url: 'https://httpbin.org/post',
          headersJson: '{"Content-Type": "application/json"}',
          bodyJson:
            '{\n  "title": "{{trigger_1.title}}",\n  "service": "{{trigger_1.service}}",\n  "severity": "{{step_ai_1.severity}}",\n  "summary": "{{step_ai_1.summary}}"\n}',
        },
        errorPolicy: { onError: 'branch', maxRetries: 2, retryDelayMs: 500, timeoutMs: 10000 },
      },
      {
        id: 'fallback_1',
        app: 'slack',
        action: 'slack_send_message',
        label: 'Error Escalation',
        position: { x: 640, y: 360 },
        config: {
          webhookUrl: '',
          text: 'Automation fallback triggered for {{trigger_1.title}}. Configure a Slack webhook in Connections to deliver live.',
        },
        errorPolicy: { onError: 'continue', maxRetries: 0, retryDelayMs: 500, timeoutMs: 8000 },
      },
    ],
    edges: [
      { id: 'edge_1', source: 'trigger_1', target: 'step_ai_1', port: 'success' },
      { id: 'edge_2', source: 'step_ai_1', target: 'step_http_1', port: 'success' },
      { id: 'edge_3', source: 'step_ai_1', target: 'fallback_1', port: 'error' },
      { id: 'edge_4', source: 'step_http_1', target: 'fallback_1', port: 'error' },
    ],
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function createWorkspaceTemplate(ownerId: string): Workflow {
  const now = Date.now();
  return {
    id: `wf_inbox_${now.toString(36)}`,
    ownerId,
    name: 'Inbox Digest to Sheets',
    description: 'Reads recent Gmail threads, summarizes priorities with AI, and appends a row to Google Sheets after confirmation.',
    samplePayload: {
      event: 'scheduled_digest',
      title: 'Daily Inbox Digest',
      window: 'last_24h',
    },
    nodes: [
      {
        id: 'trigger_1',
        app: 'trigger',
        action: 'schedule_event',
        label: 'Morning Schedule',
        position: { x: 60, y: 160 },
        config: { cron: '0 9 * * 1-5' },
        errorPolicy: { onError: 'stop', maxRetries: 0, retryDelayMs: 500, timeoutMs: 10000 },
      },
      {
        id: 'step_gmail_1',
        app: 'gmail',
        action: 'gmail_list',
        label: 'Fetch Gmail Inbox',
        position: { x: 350, y: 160 },
        config: { query: 'is:inbox', maxResults: 5 },
        errorPolicy: { onError: 'stop', maxRetries: 1, retryDelayMs: 500, timeoutMs: 12000 },
      },
      {
        id: 'step_ai_1',
        app: 'ai',
        action: 'ai_summarize',
        label: 'Summarize Threads',
        position: { x: 640, y: 160 },
        config: {
          prompt: 'Summarize these recent email snippets into a concise action digest for a team standup.',
          outputFormat: 'text',
        },
        errorPolicy: { onError: 'continue', maxRetries: 1, retryDelayMs: 500, timeoutMs: 15000 },
      },
      {
        id: 'step_sheets_1',
        app: 'sheets',
        action: 'sheets_append',
        label: 'Append to Sheet',
        position: { x: 930, y: 160 },
        config: {
          spreadsheetId: '',
          range: 'A1',
          valuesJson: '["{{trigger_1.title}}", "{{step_ai_1.text}}"]',
        },
        errorPolicy: { onError: 'stop', maxRetries: 1, retryDelayMs: 500, timeoutMs: 12000 },
      },
    ],
    edges: [
      { id: 'edge_1', source: 'trigger_1', target: 'step_gmail_1', port: 'success' },
      { id: 'edge_2', source: 'step_gmail_1', target: 'step_ai_1', port: 'success' },
      { id: 'edge_3', source: 'step_ai_1', target: 'step_sheets_1', port: 'success' },
    ],
    createdAtMs: now,
    updatedAtMs: now,
  };
}
