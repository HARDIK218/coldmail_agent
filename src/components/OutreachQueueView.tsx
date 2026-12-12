import React, { useState } from 'react';
import { RefreshCw, Send, Search } from 'lucide-react';
import type { Campaign, Lead, OutreachMessage } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { COMPANY_GMAIL } from '../lib/firebase';

interface OutreachQueueViewProps {
  messages: OutreachMessage[];
  leadsById: Map<string, Lead>;
  campaignsById: Map<string, Campaign>;
  hasGmailToken: boolean;
  connectedGmailEmail: string | null;
  checkingReplies: boolean;
  replySyncSummary: string | null;
  onConnectCompanyGmail: (loginHint?: string) => void;
  onCheckReplies: () => void;
  onOpenLead: (lead: Lead) => void;
  onRequestBatchSend: (items: Array<{ lead: Lead; message: OutreachMessage }>) => void;
}

type QueueFilter = 'all' | 'draft' | 'gmail_draft' | 'sent' | 'replied';

export const OutreachQueueView: React.FC<OutreachQueueViewProps> = ({
  messages,
  leadsById,
  campaignsById,
  hasGmailToken,
  connectedGmailEmail,
  checkingReplies,
  replySyncSummary,
  onConnectCompanyGmail,
  onCheckReplies,
  onOpenLead,
  onRequestBatchSend,
}) => {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filtered = messages.filter((msg) => {
    if (filter !== 'all' && msg.status !== filter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const lead = leadsById.get(msg.leadId);
    return (
      msg.subject.toLowerCase().includes(q) ||
      (lead?.fullName.toLowerCase().includes(q) ?? false) ||
      (lead?.company.toLowerCase().includes(q) ?? false) ||
      (lead?.email.toLowerCase().includes(q) ?? false)
    );
  });

  const sendableSelected = filtered
    .filter((m) => selectedIds.has(m.id) && (m.status === 'draft' || m.status === 'gmail_draft'))
    .map((m) => {
      const lead = leadsById.get(m.leadId);
      return lead && lead.status !== 'do_not_contact' ? { lead, message: m } : null;
    })
    .filter((item): item is { lead: Lead; message: OutreachMessage } => item !== null);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
            Outbox &amp; Replies
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {connectedGmailEmail ? (
              <>
                Sending from{' '}
                <span
                  className={`font-mono font-medium ${
                    connectedGmailEmail.toLowerCase() === COMPANY_GMAIL
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {connectedGmailEmail}
                </span>
                {' · '}Review generated sequences, batch-send approved drafts, and check threads
                for replies.
              </>
            ) : (
              <>
                Connect <span className="font-mono text-slate-800">{COMPANY_GMAIL}</span> to
                batch-send approved drafts and check Gmail threads for replies.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!hasGmailToken ? (
            <GoogleSignInButton
              onClick={() => onConnectCompanyGmail(COMPANY_GMAIL)}
              label={`Connect ${COMPANY_GMAIL}`}
              compact
            />
          ) : (
            <>
              {connectedGmailEmail?.toLowerCase() !== COMPANY_GMAIL && (
                <button
                  type="button"
                  onClick={() => onConnectCompanyGmail(COMPANY_GMAIL)}
                  className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Switch to {COMPANY_GMAIL}
                </button>
              )}
              <button
                type="button"
                onClick={onCheckReplies}
                disabled={checkingReplies}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checkingReplies ? 'animate-spin' : ''}`} />
                {checkingReplies ? 'Checking Gmail…' : 'Check Gmail Replies'}
              </button>

              {sendableSelected.length > 0 && (
                <button
                  type="button"
                  onClick={() => onRequestBatchSend(sendableSelected)}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send Selected ({sendableSelected.length})
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {replySyncSummary && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
          {replySyncSummary}
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'draft', label: 'Drafts' },
              { id: 'gmail_draft', label: 'In Gmail Drafts' },
              { id: 'sent', label: 'Sent' },
              { id: 'replied', label: 'Replied' },
            ] as Array<{ id: QueueFilter; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter recipient or subject…"
            className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {/* High-Density Outreach Table */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
          <p className="text-sm font-semibold text-slate-900">No messages match this view</p>
          <p className="mt-1 text-xs text-slate-600">
            Generate personalized email sequences for prospects in your campaigns to populate your
            outbox.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="w-10 px-4 py-3">
                  <span className="sr-only">Select</span>
                </th>
                <th className="px-4 py-3">Prospect</th>
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Step</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((msg) => {
                const lead = leadsById.get(msg.leadId);
                const campaign = campaignsById.get(msg.campaignId);
                const canSelect =
                  (msg.status === 'draft' || msg.status === 'gmail_draft') &&
                  lead &&
                  lead.status !== 'do_not_contact';
                return (
                  <tr key={msg.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        disabled={!canSelect}
                        checked={selectedIds.has(msg.id)}
                        onChange={() => toggleSelect(msg.id)}
                        aria-label={`Select message to ${lead?.fullName || 'prospect'}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-30 cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {lead?.fullName || 'Unknown Prospect'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {lead?.company} · <span className="font-mono">{lead?.email}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 max-w-[180px] truncate">
                      {campaign?.name || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      Step {msg.stepNumber} · {msg.delayDays === 0 ? 'Day 0' : `+${msg.delayDays}d`}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="truncate font-medium text-slate-900">{msg.subject}</div>
                      {msg.replySnippet && (
                        <div className="mt-0.5 truncate text-xs text-emerald-700">
                          Reply: &ldquo;{msg.replySnippet}&rdquo;
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                      {msg.status === 'replied' ? (
                        <span className="text-emerald-700">Replied</span>
                      ) : msg.status === 'sent' ? (
                        <span className="text-emerald-700">Sent</span>
                      ) : msg.status === 'gmail_draft' ? (
                        <span className="text-blue-700">Gmail Draft</span>
                      ) : (
                        <span className="text-slate-600">Draft</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {lead && (
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead)}
                          className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Open Studio
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
