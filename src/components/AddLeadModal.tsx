import React, { useState, useEffect, useMemo } from 'react';
import { X, Search, ExternalLink, ArrowRight, Table2, Check } from 'lucide-react';
import { EMAIL_PATTERN, FIELD_LIMITS, type DiscoveredCompany } from '../types';
import { discoverCompaniesWithAi } from '../lib/agentApi';
import { getAccessToken } from '../lib/firebase';
import {
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  fetchSheetTable,
  autoDetectSheetColumns,
  type SheetMetadata,
  type SheetTableData,
  type SheetColumnMapping,
} from '../lib/sheets';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface LeadInput {
  fullName: string;
  email: string;
  role?: string;
  company: string;
  website?: string;
  notes?: string;
}

export type AddLeadModalInitialTab = 'sheet' | 'single' | 'bulk' | 'discover';

interface AddLeadModalProps {
  open: boolean;
  initialTab?: AddLeadModalInitialTab;
  campaignName: string;
  defaultIcp?: string;
  hasGoogleToken: boolean;
  onReconnectGoogle: () => void;
  onAddLeads: (leads: LeadInput[]) => Promise<void>;
  onClose: () => void;
}

function parseBulkLines(raw: string): { valid: LeadInput[]; invalidCount: number } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const valid: LeadInput[] = [];
  let invalidCount = 0;

  for (const line of lines) {
    if (/^name\s*[,\t]/i.test(line) && /email/i.test(line)) {
      continue;
    }
    const sep = line.includes('\t') ? '\t' : ',';
    const parts = line.split(sep).map((p) => p.trim().replace(/^"|"$/g, ''));
    const [fullName, email, company, role, website] = parts;
    if (fullName && email && EMAIL_PATTERN.test(email) && company) {
      valid.push({
        fullName: fullName.slice(0, FIELD_LIMITS.fullName),
        email: email.slice(0, FIELD_LIMITS.email),
        company: company.slice(0, FIELD_LIMITS.company),
        role: (role ?? '').slice(0, FIELD_LIMITS.role),
        website: (website ?? '').slice(0, FIELD_LIMITS.website),
      });
    } else {
      invalidCount++;
    }
  }
  return { valid, invalidCount };
}

function buildLeadsFromSheet(
  table: SheetTableData | null,
  mapping: SheetColumnMapping,
  includeExtraColumns: boolean
): { valid: LeadInput[]; skippedCount: number } {
  if (!table || mapping.email < 0) {
    return { valid: [], skippedCount: table?.rows.length ?? 0 };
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

  const valid: LeadInput[] = [];
  let skippedCount = 0;

  for (const row of table.rows) {
    const email = (row[mapping.email] ?? '').trim();
    if (!email || !EMAIL_PATTERN.test(email)) {
      skippedCount++;
      continue;
    }

    const rawName = mapping.fullName >= 0 ? (row[mapping.fullName] ?? '').trim() : '';
    const emailLocal = email.split('@')[0]?.replace(/[._-]+/g, ' ') || 'Contact';
    const fallbackName = emailLocal
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    const fullName = (rawName || fallbackName).slice(0, FIELD_LIMITS.fullName);

    const rawCompany = mapping.company >= 0 ? (row[mapping.company] ?? '').trim() : '';
    const domainPart = (email.split('@')[1] ?? '').split('.')[0] || 'Company';
    const fallbackCompany = domainPart.charAt(0).toUpperCase() + domainPart.slice(1);
    const company = (rawCompany || fallbackCompany).slice(0, FIELD_LIMITS.company);

    const role = mapping.role >= 0 ? (row[mapping.role] ?? '').trim().slice(0, FIELD_LIMITS.role) : '';
    const website =
      mapping.website >= 0 ? (row[mapping.website] ?? '').trim().slice(0, FIELD_LIMITS.website) : '';

    const noteParts: string[] = [];
    if (mapping.notes >= 0 && row[mapping.notes]?.trim()) {
      noteParts.push(row[mapping.notes].trim());
    }
    if (includeExtraColumns) {
      table.headers.forEach((header, idx) => {
        if (!mappedIndices.has(idx) && row[idx]?.trim()) {
          noteParts.push(`${header}: ${row[idx].trim()}`);
        }
      });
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

  return { valid, skippedCount };
}

export const AddLeadModal: React.FC<AddLeadModalProps> = ({
  open,
  initialTab = 'sheet',
  campaignName,
  defaultIcp,
  hasGoogleToken,
  onReconnectGoogle,
  onAddLeads,
  onClose,
}) => {
  const [tab, setTab] = useState<AddLeadModalInitialTab>(initialTab);

  // Single Prospect state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');
  const [company, setCompany] = useState('');
  const [website, setWebsite] = useState('');
  const [notes, setNotes] = useState('');

  // Google Sheets state
  const [sheetUrl, setSheetUrl] = useState('');
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [sheetMeta, setSheetMeta] = useState<SheetMetadata | null>(null);
  const [selectedTabName, setSelectedTabName] = useState('');
  const [sheetTable, setSheetTable] = useState<SheetTableData | null>(null);
  const [mapping, setMapping] = useState<SheetColumnMapping>({
    fullName: -1,
    email: -1,
    company: -1,
    role: -1,
    website: -1,
    notes: -1,
  });
  const [includeExtraCols, setIncludeExtraCols] = useState(true);

  // Bulk CSV state
  const [bulkText, setBulkText] = useState('');

  // AI Company Discovery state
  const [icpQuery, setIcpQuery] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredCompany[]>([]);
  const [discoverSources, setDiscoverSources] = useState<Array<{ title: string; uri: string }>>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setFullName('');
      setEmail('');
      setRole('');
      setCompany('');
      setWebsite('');
      setNotes('');
      setBulkText('');
      setIcpQuery(defaultIcp || '');
      setDiscovered([]);
      setDiscoverSources([]);
      setError(null);
    }
  }, [open, initialTab, defaultIcp]);

  const sheetParsed = useMemo(
    () => buildLeadsFromSheet(sheetTable, mapping, includeExtraCols),
    [sheetTable, mapping, includeExtraCols]
  );

  const bulkParsed = useMemo(() => parseBulkLines(bulkText), [bulkText]);

  if (!open) return null;

  const loadTabData = async (token: string, spreadsheetId: string, tabName: string) => {
    setLoadingSheet(true);
    setError(null);
    try {
      const table = await fetchSheetTable(token, spreadsheetId, tabName);
      setSheetTable(table);
      setMapping(autoDetectSheetColumns(table.headers));
      if (table.rows.length === 0) {
        setError(`The tab "${tabName}" has no data rows below the header.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sheet tab.');
    } finally {
      setLoadingSheet(false);
    }
  };

  const handleLoadSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getAccessToken();
    if (!token) {
      setError('Connect your Google account first so Cadence can read your Google Sheet.');
      return;
    }
    const spreadsheetId = extractSpreadsheetId(sheetUrl);
    if (!spreadsheetId) {
      setError(
        'Paste a valid Google Sheets URL (e.g. https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.'
      );
      return;
    }

    setLoadingSheet(true);
    setError(null);
    try {
      const meta = await fetchSpreadsheetMetadata(token, spreadsheetId);
      setSheetMeta(meta);
      if (meta.sheetNames.length === 0) {
        setError('This spreadsheet does not contain any readable tabs.');
        setSheetTable(null);
        return;
      }
      const firstTab = meta.sheetNames[0];
      setSelectedTabName(firstTab);
      await loadTabData(token, spreadsheetId, firstTab);
    } catch (err) {
      setSheetMeta(null);
      setSheetTable(null);
      setError(
        err instanceof Error && err.message === 'GOOGLE_AUTH_EXPIRED'
          ? 'Your Google session expired. Click "Reconnect Google" below and try again.'
          : err instanceof Error
            ? err.message
            : 'Could not open Google Sheet.'
      );
    } finally {
      setLoadingSheet(false);
    }
  };

  const handleTabChange = async (nextTab: string) => {
    setSelectedTabName(nextTab);
    const token = getAccessToken();
    if (token && sheetMeta) {
      await loadTabData(token, sheetMeta.spreadsheetId, nextTab);
    }
  };

  const handleImportSheet = async () => {
    if (sheetParsed.valid.length === 0) {
      setError('Map the Email column so at least one valid client email is ready to import.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onAddLeads(sheetParsed.valid.slice(0, 100));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import prospects from Google Sheet.');
    } finally {
      setSaving(false);
    }
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !company.trim()) {
      setError('Full name, email, and company are required.');
      return;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Enter a valid prospect email address.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onAddLeads([
        {
          fullName: fullName.trim(),
          email: email.trim(),
          role: role.trim(),
          company: company.trim(),
          website: website.trim(),
          notes: notes.trim(),
        },
      ]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add prospect.');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSubmit = async () => {
    if (bulkParsed.valid.length === 0) {
      setError(
        'No valid rows found. Format each line as: Full Name, email@company.com, Company, Role, Website'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onAddLeads(bulkParsed.valid.slice(0, 50));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import prospects.');
    } finally {
      setSaving(false);
    }
  };

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!icpQuery.trim()) return;
    setDiscovering(true);
    setError(null);
    try {
      const res = await discoverCompaniesWithAi({ icpQuery: icpQuery.trim(), count: 5 });
      setDiscovered(res.companies);
      setDiscoverSources(res.sources);
      if (res.companies.length === 0) {
        setError('No matching companies returned. Try refining your target industry or stage.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search for companies.');
    } finally {
      setDiscovering(false);
    }
  };

  const applyDiscoveredCompany = (item: DiscoveredCompany) => {
    setCompany(item.company);
    setWebsite(item.website);
    setRole(item.targetRole);
    setNotes(item.reason);
    setTab('single');
    setError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-lead-modal-title"
    >
      <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="add-lead-modal-title" className="text-base font-semibold text-slate-900">
              Add Prospects
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">Campaign: {campaignName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented Mode Tabs */}
        <div className="border-b border-slate-200 px-6 py-3 bg-slate-50/70 overflow-x-auto">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {(
              [
                { id: 'sheet', label: 'Google Sheet' },
                { id: 'single', label: 'Single Prospect' },
                { id: 'bulk', label: 'Bulk CSV Paste' },
                { id: 'discover', label: 'AI Company Discovery' },
              ] as Array<{ id: AddLeadModalInitialTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setError(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* TAB 1: GOOGLE SHEETS DIRECT IMPORTER */}
          {tab === 'sheet' && (
            <div className="space-y-5">
              {!hasGoogleToken ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-900">
                    Connect Google to read your client spreadsheet
                  </p>
                  <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                    Sign in with Google so Cadence can read your Google Sheet columns (client name,
                    email, company, and any extra context columns) directly into this campaign.
                  </p>
                  <div className="pt-1 flex justify-center">
                    <GoogleSignInButton
                      onClick={onReconnectGoogle}
                      label="Connect Google Sheets & Gmail"
                      compact
                    />
                  </div>
                </div>
              ) : (
                <>
                  <form onSubmit={handleLoadSheet} className="space-y-2">
                    <label
                      htmlFor="google-sheet-url"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Google Sheet Link or Spreadsheet ID
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="google-sheet-url"
                        type="text"
                        value={sheetUrl}
                        onChange={(e) => setSheetUrl(e.target.value)}
                        placeholder="https://docs.google.com/spreadsheets/d/1AbC.../edit"
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={loadingSheet || !sheetUrl.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Table2 className="h-3.5 w-3.5" />
                        {loadingSheet ? 'Loading…' : 'Load Sheet'}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500">
                      Every extra column in your sheet (industry, notes, pain point, LinkedIn, etc.)
                      is preserved so the AI writes a genuine, personal cold email instead of
                      generic templates.
                    </p>
                  </form>

                  {sheetMeta && sheetTable && (
                    <div className="space-y-4 border-t border-slate-200 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{sheetMeta.title}</p>
                          <p className="font-mono text-xs text-slate-500 tabular-nums">
                            {sheetTable.rows.length} row{sheetTable.rows.length === 1 ? '' : 's'} ·{' '}
                            {sheetTable.headers.length} column
                            {sheetTable.headers.length === 1 ? '' : 's'}
                          </p>
                        </div>

                        {sheetMeta.sheetNames.length > 1 && (
                          <div className="flex items-center gap-2">
                            <label
                              htmlFor="sheet-tab-select"
                              className="text-xs font-medium text-slate-600"
                            >
                              Tab:
                            </label>
                            <select
                              id="sheet-tab-select"
                              value={selectedTabName}
                              onChange={(e) => handleTabChange(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            >
                              {sheetMeta.sheetNames.map((name) => (
                                <option key={name} value={name}>
                                  {name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      {/* Column Mapping Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                        {(
                          [
                            { key: 'email', label: 'Email (Required)' },
                            { key: 'fullName', label: 'Client Name' },
                            { key: 'company', label: 'Company' },
                            { key: 'role', label: 'Role / Title' },
                            { key: 'website', label: 'Website' },
                            { key: 'notes', label: 'Primary Notes' },
                          ] as Array<{ key: keyof SheetColumnMapping; label: string }>
                        ).map((field) => (
                          <div key={field.key}>
                            <label className="block text-[11px] font-medium text-slate-600">
                              {field.label}
                            </label>
                            <select
                              value={mapping[field.key]}
                              onChange={(e) =>
                                setMapping((prev) => ({
                                  ...prev,
                                  [field.key]: Number(e.target.value),
                                }))
                              }
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            >
                              <option value={-1}>— Not mapped —</option>
                              {sheetTable.headers.map((h, idx) => (
                                <option key={idx} value={idx}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>

                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeExtraCols}
                          onChange={(e) => setIncludeExtraCols(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <span>
                          Include all other sheet columns as personal context notes for the AI
                          writer
                        </span>
                      </label>

                      {/* Preview Table */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 font-mono tabular-nums">
                            <Check className="h-3.5 w-3.5" />
                            {sheetParsed.valid.length} valid prospect
                            {sheetParsed.valid.length === 1 ? '' : 's'} ready
                            {sheetParsed.skippedCount > 0
                              ? ` · ${sheetParsed.skippedCount} skipped (invalid/empty email)`
                              : ''}
                          </span>
                          <span className="text-slate-400">Previewing first 5 rows</span>
                        </div>

                        {sheetParsed.valid.length > 0 && (
                          <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                                  <th className="px-3 py-2 font-medium">Name</th>
                                  <th className="px-3 py-2 font-medium">Email</th>
                                  <th className="px-3 py-2 font-medium">Company</th>
                                  <th className="px-3 py-2 font-medium">Context Notes</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {sheetParsed.valid.slice(0, 5).map((item, idx) => (
                                  <tr key={idx}>
                                    <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">
                                      {item.fullName}
                                    </td>
                                    <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                                      {item.email}
                                    </td>
                                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                      {item.company}
                                    </td>
                                    <td className="px-3 py-2 text-slate-500 max-w-[220px] truncate">
                                      {item.notes || '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 2: SINGLE PROSPECT */}
          {tab === 'single' && (
            <form id="single-lead-form" onSubmit={handleSingleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700" htmlFor="lead-name">
                    Full Name
                  </label>
                  <input
                    id="lead-name"
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.fullName}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Jordan Patel"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700" htmlFor="lead-email">
                    Work Email
                  </label>
                  <input
                    id="lead-email"
                    type="email"
                    required
                    maxLength={FIELD_LIMITS.email}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jordan@company.com"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    className="block text-xs font-medium text-slate-700"
                    htmlFor="lead-company"
                  >
                    Company
                  </label>
                  <input
                    id="lead-company"
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.company}
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="e.g. Acme Logistics"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700" htmlFor="lead-role">
                    Job Title
                  </label>
                  <input
                    id="lead-role"
                    type="text"
                    maxLength={FIELD_LIMITS.role}
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="e.g. Founder / Head of Ops"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700" htmlFor="lead-website">
                  Company Website (helps AI research accurately)
                </label>
                <input
                  id="lead-website"
                  type="text"
                  maxLength={FIELD_LIMITS.website}
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://company.com"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700" htmlFor="lead-notes">
                  Personal Context / Sheet Notes (optional)
                </label>
                <textarea
                  id="lead-notes"
                  rows={2}
                  maxLength={FIELD_LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Something specific about their workflow, tech stack, podcast, post, or mutual connection"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </form>
          )}

          {/* TAB 3: BULK CSV PASTE */}
          {tab === 'bulk' && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-slate-600">
                Paste comma- or tab-separated rows (one prospect per line) in this column order:
                <span className="ml-1 font-mono text-slate-900">
                  Full Name, Email, Company, Role, Website
                </span>
              </p>
              <textarea
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={
                  'Alex Rivera, alex@acme.io, Acme Cloud, CTO, https://acme.io\nPriya Nair, priya@northstar.dev, Northstar, Head of Ops, https://northstar.dev'
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  {bulkParsed.valid.length} valid row{bulkParsed.valid.length === 1 ? '' : 's'} ready
                  {bulkParsed.invalidCount > 0 ? ` · ${bulkParsed.invalidCount} skipped` : ''}
                </span>
                <span>Up to 50 prospects per batch</span>
              </div>
            </div>
          )}

          {/* TAB 4: AI COMPANY DISCOVERY */}
          {tab === 'discover' && (
            <div className="space-y-4">
              <form onSubmit={handleDiscover} className="flex gap-2">
                <input
                  type="text"
                  value={icpQuery}
                  onChange={(e) => setIcpQuery(e.target.value)}
                  placeholder="e.g. D2C e-commerce brands or SaaS teams scaling ops and data pipelines"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={discovering || !icpQuery.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Search className="h-4 w-4" />
                  {discovering ? 'Searching…' : 'Find Companies'}
                </button>
              </form>

              <p className="text-xs text-slate-500">
                Searches the live web for real companies matching your ICP. Select a company to
                pre-fill the prospect form with its website and trigger, then enter your verified
                contact&apos;s name and email.
              </p>

              {discovered.length > 0 && (
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {discovered.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-start justify-between gap-4 px-4 py-3 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <span>{item.company}</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs font-normal text-slate-500 truncate">
                            {item.targetRole}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.reason}</p>
                        {item.website && (
                          <a
                            href={
                              item.website.startsWith('http')
                                ? item.website
                                : `https://${item.website}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
                          >
                            {item.website}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => applyDiscoveredCompany(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Use Company
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {discoverSources.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-medium text-slate-500">Web Sources</p>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {discoverSources.map((src, i) => (
                      <a
                        key={i}
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-700 hover:underline truncate max-w-xs"
                      >
                        {src.title}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancel
          </button>
          {tab === 'sheet' && sheetTable && (
            <button
              type="button"
              onClick={handleImportSheet}
              disabled={saving || sheetParsed.valid.length === 0}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving
                ? 'Importing…'
                : `Import ${Math.min(sheetParsed.valid.length, 100)} Prospect${
                    sheetParsed.valid.length === 1 ? '' : 's'
                  }`}
            </button>
          )}
          {tab === 'single' && (
            <button
              type="submit"
              form="single-lead-form"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving ? 'Adding…' : 'Add Prospect'}
            </button>
          )}
          {tab === 'bulk' && (
            <button
              type="button"
              onClick={handleBulkSubmit}
              disabled={saving || bulkParsed.valid.length === 0}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving ? 'Importing…' : `Import ${bulkParsed.valid.length} Prospects`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
