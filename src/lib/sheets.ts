/**
 * Google Sheets REST API + RFC 4180 CSV helper & intelligent prospect normalizer.
 * Handles quoted commas, multi-email cells (e.g. "a@x.com / b@x.com"), and combined
 * "Decision Maker / Notes" columns like "Name (Role), Name 2 (Role 2)".
 */

import { EMAIL_PATTERN, FIELD_LIMITS } from '../types';

export const ORVIXFLO_LEADS_SHEET_URL = '/assets/aistudio/Orvixflo_Delhi_NCR_Leads_731d867d';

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

export interface NormalizedSheetLead {
  fullName: string;
  email: string;
  role?: string;
  company: string;
  website?: string;
  notes?: string;
}

export interface SheetParseResult {
  valid: NormalizedSheetLead[];
  skippedCount: number;
  skippedLabels: string[];
}

export function extractSpreadsheetId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Proper RFC 4180 CSV parser handling quoted fields, embedded commas, escaped quotes, and CRLF.
 */
export function parseCsvToTable(csvText: string): SheetTableData {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rawRows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell.trim());
        rawRows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell.trim());
        rawRows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rawRows.push(row);
  }

  const nonEmpty = rawRows.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmpty[0].map((h, i) => (h.trim() ? h.trim() : `Column ${i + 1}`));
  const rows = nonEmpty.slice(1);
  return { headers, rows };
}

export async function fetchAttachedOrvixfloSheet(): Promise<SheetTableData> {
  const res = await fetch(ORVIXFLO_LEADS_SHEET_URL);
  if (!res.ok) {
    throw new Error('Could not load the attached Orvixflo Delhi NCR leads sheet.');
  }
  const text = await res.text();
  return parseCsvToTable(text);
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
    [
      /full\s*name/,
      /contact\s*name/,
      /client\s*name/,
      /decision\s*maker/,
      /^name$/,
      /first\s*name/,
      /founder/,
      /person/,
      /lead/,
    ],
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
    [
      /automation/,
      /pitch/,
      /opportunity/,
      /note/,
      /context/,
      /pain/,
      /need/,
      /info/,
      /about/,
      /detail/,
      /summary/,
      /comment/,
    ],
    [email, fullName, company, role, website]
  );

  return { fullName, email, company, role, website, notes };
}

/**
 * Extracts valid email addresses from a cell (handles "a@x.com / b@x.com", comma lists, etc.).
 */
export function extractEmailsFromCell(raw: string): { primary: string; alternates: string[] } {
  const matches = raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
  const unique = Array.from(new Set(matches.map((m) => m.trim()))).filter((m) =>
    EMAIL_PATTERN.test(m)
  );
  if (unique.length === 0) {
    return { primary: '', alternates: [] };
  }
  return { primary: unique[0], alternates: unique.slice(1) };
}

/**
 * Parses a "Decision Maker / Notes" cell such as:
 * "Abhishek Chaturvedi (Director of Operations), Mayank Pal (Director of Marketing)"
 * into a clean primary name, role, and preserved extra contact details.
 */
export function parseDecisionMakerCell(raw: string): {
  fullName: string;
  extractedRole: string;
  extraNotes: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { fullName: '', extractedRole: '', extraNotes: '' };
  }

  // Handle descriptive non-person cells like "Testing, Certification & EPR Consultancy (est. 2019; reach Business Development team)"
  if (/consultancy|company|agency|reach\s+/i.test(trimmed)) {
    const reachMatch = trimmed.match(/reach\s+([^);,]+)/i);
    if (reachMatch && reachMatch[1]) {
      const target = reachMatch[1].trim();
      const formatted = target
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      return {
        fullName: formatted,
        extractedRole: 'Business Development',
        extraNotes: trimmed,
      };
    }
  }

  // Match "First Last (Role...)" optionally followed by ", Second Person (Role)"
  // Handles inner nickname parentheses like "Rishe (Rishi) Singh (Founder & Director)"
  const personWithRole = trimmed.match(
    /^([A-Za-z][A-Za-z.\s'-]+(?:\([A-Za-z]+\)\s*[A-Za-z.\s'-]+)?)\s*\(([^)]+)\)(.*)$/
  );
  if (personWithRole) {
    const rawName = personWithRole[1].trim().replace(/\s+/g, ' ');
    const roleChunk = personWithRole[2].trim();
    const remainder = personWithRole[3].replace(/^[,;\s]+/, '').trim();

    const [roleMain, ...roleExtraParts] = roleChunk.split(';').map((s) => s.trim());
    const extras: string[] = [];
    if (roleExtraParts.length > 0) {
      extras.push(roleExtraParts.join('; '));
    }
    if (remainder) {
      extras.push(`Other decision makers: ${remainder}`);
    }

    return {
      fullName: rawName,
      extractedRole: roleMain,
      extraNotes: extras.join(' | '),
    };
  }

  // Fallback: comma-separated list of names
  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    return {
      fullName: parts[0],
      extractedRole: '',
      extraNotes: `Other contacts: ${parts.slice(1).join(', ')}`,
    };
  }

  return { fullName: trimmed, extractedRole: '', extraNotes: '' };
}

export function buildLeadsFromSheetTable(
  table: SheetTableData | null,
  mapping: SheetColumnMapping,
  includeExtraColumns: boolean
): SheetParseResult {
  if (!table || mapping.email < 0) {
    return { valid: [], skippedCount: table?.rows.length ?? 0, skippedLabels: [] };
  }

  const mappedIndices = new Set(
    [
      mapping.fullName,
      mapping.email,
      mapping.company,
      mapping.role,
      mapping.website,
      mapping.notes,
    ].filter((i) => i >= 0)
  );

  const valid: NormalizedSheetLead[] = [];
  let skippedCount = 0;
  const skippedLabels: string[] = [];

  for (const row of table.rows) {
    const rawEmailCell = (row[mapping.email] ?? '').trim();
    const { primary: email, alternates } = extractEmailsFromCell(rawEmailCell);
    const rawCompany = mapping.company >= 0 ? (row[mapping.company] ?? '').trim() : '';

    if (!email) {
      skippedCount++;
      if (rawCompany) skippedLabels.push(rawCompany);
      continue;
    }

    const rawNameCell = mapping.fullName >= 0 ? (row[mapping.fullName] ?? '').trim() : '';
    const parsedPerson = parseDecisionMakerCell(rawNameCell);

    const emailLocal = email.split('@')[0]?.replace(/[._-]+/g, ' ') || 'Contact';
    const fallbackName = emailLocal
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    const fullName = (parsedPerson.fullName || fallbackName).slice(0, FIELD_LIMITS.fullName);

    const domainPart = (email.split('@')[1] ?? '').split('.')[0] || 'Company';
    const fallbackCompany = domainPart.charAt(0).toUpperCase() + domainPart.slice(1);
    const company = (rawCompany || fallbackCompany).slice(0, FIELD_LIMITS.company);

    const explicitRole = mapping.role >= 0 ? (row[mapping.role] ?? '').trim() : '';
    const role = (explicitRole || parsedPerson.extractedRole).slice(0, FIELD_LIMITS.role);

    const rawWebsite = mapping.website >= 0 ? (row[mapping.website] ?? '').trim() : '';
    const website = rawWebsite.slice(0, FIELD_LIMITS.website);

    const noteParts: string[] = [];
    if (includeExtraColumns) {
      table.headers.forEach((header, idx) => {
        if (!mappedIndices.has(idx) && row[idx]?.trim()) {
          noteParts.push(`${header}: ${row[idx].trim()}`);
        }
      });
    }
    if (mapping.notes >= 0 && row[mapping.notes]?.trim()) {
      const headerLabel = table.headers[mapping.notes] || 'Notes';
      noteParts.push(`${headerLabel}: ${row[mapping.notes].trim()}`);
    }
    if (parsedPerson.extraNotes) {
      noteParts.push(parsedPerson.extraNotes);
    }
    if (alternates.length > 0) {
      noteParts.push(`Alternate Email: ${alternates.join(', ')}`);
    }

    valid.push({
      fullName,
      email: email.slice(0, FIELD_LIMITS.email),
      company,
      role,
      website,
      notes: noteParts.join(' | ').slice(0, FIELD_LIMITS.notes),
    });
  }

  return { valid, skippedCount, skippedLabels };
}
