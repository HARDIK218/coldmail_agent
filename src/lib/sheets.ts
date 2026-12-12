/**
 * Client-side Google Sheets REST API helper using the in-memory OAuth access token.
 * Always queries spreadsheet metadata first so tab names are never hardcoded.
 */

export interface SheetMetadata {
  spreadsheetId: string;
  title: string;
  sheetNames: string[];
}

export interface SheetTableData {
  headers: string[];
  rows: string[][];
}

export interface SheetColumnMapping {
  fullName: number;
  email: number;
  company: number;
  role: number;
  website: number;
  notes: number;
}

export function extractSpreadsheetId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  // Raw spreadsheet ID
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SheetMetadata> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets.properties.title`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    if (res.status === 401) throw new Error('GOOGLE_AUTH_EXPIRED');
    if (res.status === 403) {
      throw new Error(
        'Access denied to this Google Sheet. Make sure you signed in with the Google account that can view it (and reconnect Google to grant Sheets access).'
      );
    }
    if (res.status === 404) {
      throw new Error('Spreadsheet not found. Double-check the Google Sheet link or ID.');
    }
    throw new Error(`Could not read Google Sheet metadata (${res.status}).`);
  }

  const data = (await res.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const sheetNames = (data.sheets ?? [])
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t));

  return {
    spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    sheetNames,
  };
}

export async function fetchSheetTable(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string
): Promise<SheetTableData> {
  const escapedTab = `'${sheetName.replace(/'/g, "''")}'!A1:Z200`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(escapedTab)}`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    if (res.status === 401) throw new Error('GOOGLE_AUTH_EXPIRED');
    if (res.status === 403) {
      throw new Error(
        'Permission denied reading this tab. Reconnect your Google account so Google Sheets read access is active.'
      );
    }
    throw new Error(`Could not read sheet rows (${res.status}).`);
  }

  const data = (await res.json()) as { values?: string[][] };
  const allRows = data.values ?? [];
  if (allRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = allRows[0].map((h, i) => (h?.trim() ? h.trim() : `Column ${i + 1}`));
  const rows = allRows
    .slice(1)
    .filter((r) => r.some((cell) => Boolean(cell && cell.trim())));

  return { headers, rows };
}

export function autoDetectSheetColumns(headers: string[]): SheetColumnMapping {
  const lower = headers.map((h) => h.toLowerCase());

  const findMatch = (patterns: RegExp[], exclude: number[] = []): number => {
    for (const pattern of patterns) {
      const idx = lower.findIndex((h, i) => !exclude.includes(i) && pattern.test(h));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const email = findMatch([/\be-?mail\b/, /\bmail\b/, /contact.*mail/]);
  const fullName = findMatch(
    [/full\s*name/, /contact\s*name/, /client\s*name/, /^name$/, /first\s*name/, /person/, /lead/],
    [email]
  );
  const company = findMatch(
    [/company/, /organization/, /org\b/, /business/, /account/, /brand/, /startup/, /firm/],
    [email, fullName]
  );
  const role = findMatch(
    [/role/, /title/, /position/, /designation/, /job/],
    [email, fullName, company]
  );
  const website = findMatch(
    [/website/, /web\b/, /url/, /domain/, /site/, /link/],
    [email, fullName, company, role]
  );
  const notes = findMatch(
    [/note/, /context/, /pain/, /need/, /info/, /about/, /detail/, /summary/, /comment/],
    [email, fullName, company, role, website]
  );

  return { fullName, email, company, role, website, notes };
}
