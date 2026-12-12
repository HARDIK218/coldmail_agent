/**
 * Client-side Gmail REST API utilities using the in-memory OAuth access token.
 * Mutating calls (send / create draft) MUST only run after explicit user confirmation.
 */

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeHeaderSubject(subject: string): string {
  if (/[^\x20-\x7E]/.test(subject)) {
    const bytes = new TextEncoder().encode(subject);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return `=?UTF-8?B?${btoa(binary)}?=`;
  }
  return subject;
}

function buildRawMimeEmail(params: {
  to: string;
  subject: string;
  body: string;
  fromName?: string;
  fromEmail?: string;
}): string {
  const headers: string[] = [];
  if (params.fromEmail) {
    const fromHeader = params.fromName
      ? `"${params.fromName.replace(/"/g, '')}" <${params.fromEmail}>`
      : params.fromEmail;
    headers.push(`From: ${fromHeader}`);
  }
  headers.push(`To: ${params.to}`);
  headers.push(`Subject: ${encodeHeaderSubject(params.subject)}`);
  headers.push('MIME-Version: 1.0');
  headers.push('Content-Type: text/plain; charset="UTF-8"');
  headers.push('Content-Transfer-Encoding: 7bit');

  const normalizedBody = params.body.replace(/\r?\n/g, '\r\n');
  return toBase64Url(`${headers.join('\r\n')}\r\n\r\n${normalizedBody}`);
}

export async function sendGmailMessage(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
    fromName?: string;
    fromEmail?: string;
    threadId?: string;
  }
): Promise<{ id: string; threadId: string }> {
  const raw = buildRawMimeEmail(params);
  const payload: Record<string, string> = { raw };
  if (params.threadId) {
    payload.threadId = params.threadId;
  }

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 401) {
      throw new Error('GMAIL_AUTH_EXPIRED');
    }
    throw new Error(`Gmail send failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { id: string; threadId: string };
  return { id: data.id, threadId: data.threadId };
}

export async function createGmailDraft(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
    fromName?: string;
    fromEmail?: string;
  }
): Promise<{ id: string }> {
  const raw = buildRawMimeEmail(params);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: { raw },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 401) {
      throw new Error('GMAIL_AUTH_EXPIRED');
    }
    throw new Error(`Gmail draft creation failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { id: string };
  return { id: data.id };
}

interface GmailThreadResponse {
  id: string;
  messages?: Array<{
    id: string;
    snippet?: string;
    payload?: {
      headers?: Array<{ name: string; value: string }>;
    };
  }>;
}

export async function checkThreadForReply(
  accessToken: string,
  threadId: string,
  senderEmail: string
): Promise<{ hasReply: boolean; replySnippet?: string }> {
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(
    threadId
  )}?format=metadata&metadataHeaders=From`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('GMAIL_AUTH_EXPIRED');
    }
    if (res.status === 404) {
      return { hasReply: false };
    }
    throw new Error(`Failed to inspect Gmail thread (${res.status})`);
  }

  const thread = (await res.json()) as GmailThreadResponse;
  const messages = thread.messages ?? [];
  if (messages.length <= 1) {
    return { hasReply: false };
  }

  const lowerSender = senderEmail.toLowerCase();
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    const fromHeader =
      msg.payload?.headers?.find((h) => h.name.toLowerCase() === 'from')?.value ?? '';
    if (fromHeader && !fromHeader.toLowerCase().includes(lowerSender)) {
      return {
        hasReply: true,
        replySnippet: (msg.snippet ?? 'Reply received in Gmail').slice(0, 1400),
      };
    }
  }

  return { hasReply: false };
}

/**
 * Verifies the exact Gmail mailbox address associated with an OAuth access token.
 * Uses gmail.readonly scope via users/me/profile.
 */
export async function fetchConnectedGmailEmail(accessToken: string): Promise<string> {
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('GMAIL_AUTH_EXPIRED');
    }
    throw new Error(`Could not verify connected Gmail profile (${res.status}).`);
  }

  const data = (await res.json()) as { emailAddress?: string };
  if (!data.emailAddress) {
    throw new Error('Gmail profile did not return an email address.');
  }
  return data.emailAddress;
}

