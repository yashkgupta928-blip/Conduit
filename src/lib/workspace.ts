import { getGoogleAccessToken } from './firebase';

export interface WorkspaceStepResult {
  ok: boolean;
  status: number;
  data: unknown;
  durationMs: number;
  error?: string;
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function callGoogleApi(
  url: string,
  options: RequestInit = {}
): Promise<WorkspaceStepResult> {
  const token = getGoogleAccessToken();
  if (!token) {
    return {
      ok: false,
      status: 401,
      data: null,
      durationMs: 0,
      error: 'Google Workspace is not connected. Open Connections and click "Connect Google Workspace".',
    };
  }

  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = text;
    }

    if (!res.ok) {
      const apiErr =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error?: { message?: string } }).error?.message || res.statusText)
          : res.statusText;
      return {
        ok: false,
        status: res.status,
        data,
        durationMs: Date.now() - startedAt,
        error:
          res.status === 401
            ? 'Google session expired. Reconnect Google Workspace in Connections.'
            : `Google API error (${res.status}): ${apiErr}`,
      };
    }

    return {
      ok: true,
      status: res.status,
      data,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Network error calling Google Workspace API.',
    };
  }
}

export async function gmailListMessages(queryText: string, maxResults: number): Promise<WorkspaceStepResult> {
  const limit = Math.max(1, Math.min(20, Math.round(maxResults || 5)));
  const qParam = encodeURIComponent(queryText || 'is:inbox');
  const listRes = await callGoogleApi(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${qParam}&maxResults=${limit}`
  );
  if (!listRes.ok) return listRes;

  const messages = (listRes.data as { messages?: Array<{ id: string }> })?.messages || [];
  if (messages.length === 0) {
    return { ok: true, status: 200, durationMs: listRes.durationMs, data: { messages: [] } };
  }

  const details = await Promise.all(
    messages.slice(0, limit).map(async (m) => {
      const detail = await callGoogleApi(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`
      );
      if (!detail.ok || !detail.data || typeof detail.data !== 'object') {
        return { id: m.id, snippet: '' };
      }
      const d = detail.data as {
        id: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const hdrs = d.payload?.headers || [];
      const findHdr = (name: string) =>
        hdrs.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: d.id,
        subject: findHdr('Subject'),
        from: findHdr('From'),
        date: findHdr('Date'),
        snippet: d.snippet || '',
      };
    })
  );

  return {
    ok: true,
    status: 200,
    durationMs: listRes.durationMs,
    data: { count: details.length, messages: details },
  };
}

export async function gmailSendMessage(
  to: string,
  subject: string,
  body: string
): Promise<WorkspaceStepResult> {
  if (!to.trim()) {
    return { ok: false, status: 400, data: null, durationMs: 0, error: 'Recipient email address is required.' };
  }
  const safeTo = to.replace(/[\r\n]+/g, '').trim();
  const safeSubject = subject.replace(/[\r\n]+/g, ' ').trim();
  const rawEmail = [
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    body,
  ].join('\r\n');

  return callGoogleApi('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: encodeBase64Url(rawEmail) }),
  });
}

export async function sheetsReadRange(spreadsheetId: string, range: string): Promise<WorkspaceStepResult> {
  if (!spreadsheetId.trim()) {
    return { ok: false, status: 400, data: null, durationMs: 0, error: 'Spreadsheet ID is required.' };
  }
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const safeRange = encodeURIComponent(range.trim() || 'A1:E20');
  return callGoogleApi(`https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${safeRange}`);
}

export async function sheetsAppendRow(
  spreadsheetId: string,
  range: string,
  values: unknown[]
): Promise<WorkspaceStepResult> {
  if (!spreadsheetId.trim()) {
    return { ok: false, status: 400, data: null, durationMs: 0, error: 'Spreadsheet ID is required.' };
  }
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const targetRange = encodeURIComponent(range.trim() || 'A1');
  return callGoogleApi(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${targetRange}:append?valueInputOption=USER_ENTERED`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [values.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')))],
      }),
    }
  );
}

export async function calendarListEvents(maxResults: number): Promise<WorkspaceStepResult> {
  const limit = Math.max(1, Math.min(20, Math.round(maxResults || 5)));
  const timeMin = encodeURIComponent(new Date().toISOString());
  return callGoogleApi(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${timeMin}&singleEvents=true&orderBy=startTime&maxResults=${limit}`
  );
}

export async function calendarCreateEvent(
  summary: string,
  description: string,
  startIso: string,
  endIso: string
): Promise<WorkspaceStepResult> {
  if (!summary.trim() || !startIso.trim() || !endIso.trim()) {
    return {
      ok: false,
      status: 400,
      data: null,
      durationMs: 0,
      error: 'Event title, start time, and end time are required.',
    };
  }
  return callGoogleApi('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: summary.trim(),
      description: description || '',
      start: { dateTime: startIso.trim() },
      end: { dateTime: endIso.trim() },
    }),
  });
}
