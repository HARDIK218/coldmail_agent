import React, { useState, useEffect } from 'react';
import {
  X,
  Globe,
  ExternalLink,
  RefreshCw,
  Send,
  FileText,
  Check,
  AlertTriangle,
  MessageSquare,
  Wand2,
  Ban,
} from 'lucide-react';
import {
  FIELD_LIMITS,
  type Campaign,
  type Lead,
  type OutreachMessage,
  type SenderProfile,
} from '../types';
import { analyzeColdEmail } from '../lib/deliverability';
import { draftReplyWithAi, rewriteDraftWithAi } from '../lib/agentApi';
import { GoogleSignInButton } from './GoogleSignInButton';
import { COMPANY_GMAIL } from '../lib/firebase';

interface LeadStudioDrawerProps {
  lead: Lead | null;
  campaign: Campaign | null;
  senderProfile: SenderProfile | null;
  messages: OutreachMessage[];
  hasGmailToken: boolean;
  connectedGmailEmail: string | null;
  onReconnectGmail: () => void;
  onClose: () => void;
  onRunResearch: (lead: Lead) => Promise<void>;
  onGenerateSequence: (lead: Lead) => Promise<void>;
  onSaveDraftEdits: (
    message: OutreachMessage,
    subject: string,
    body: string
  ) => Promise<void>;
  onRequestSaveGmailDraft: (
    lead: Lead,
    message: OutreachMessage,
    subject: string,
    body: string
  ) => void;
  onRequestSendEmail: (
    lead: Lead,
    message: OutreachMessage,
    subject: string,
    body: string
  ) => void;
  onRequestSendCustomReply: (
    lead: Lead,
    threadId: string | undefined,
    subject: string,
    body: string
  ) => void;
  onMarkDoNotContact: (lead: Lead) => void;
}

function parseSourceEntry(entry: string): { title: string; uri: string } {
  const parts = entry.split(' | ');
  if (parts.length >= 2) {
    return { title: parts[0], uri: parts.slice(1).join(' | ') };
  }
  return { title: entry, uri: entry };
}

function parseStructuredNotes(notes?: string): Array<{ label?: string; value: string }> {
  if (!notes?.trim()) return [];
  return notes
    .split(' | ')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const colonIdx = segment.indexOf(':');
      if (colonIdx > 0 && colonIdx < 32) {
        return {
          label: segment.slice(0, colonIdx).trim(),
          value: segment.slice(colonIdx + 1).trim(),
        };
      }
      return { value: segment };
    });
}

function parseResearchSummary(summary?: string): {
  businessModel?: string;
  orvixfloHelp?: string;
  plain?: string;
} {
  if (!summary?.trim()) return {};
  const bmMatch = summary.match(
    /Business Model:\s*([\s\S]*?)(?=Where Orvixflo Can Help:|$)/i
  );
  const helpMatch = summary.match(/Where Orvixflo Can Help:\s*([\s\S]*)$/i);
  if (bmMatch?.[1]?.trim() || helpMatch?.[1]?.trim()) {
    return {
      businessModel: bmMatch?.[1]?.trim(),
      orvixfloHelp: helpMatch?.[1]?.trim(),
    };
  }
  return { plain: summary.trim() };
}

export const LeadStudioDrawer: React.FC<LeadStudioDrawerProps> = ({
  lead,
  campaign,
  senderProfile,
  messages,
  hasGmailToken,
  connectedGmailEmail,
  onReconnectGmail,
  onClose,
  onRunResearch,
  onGenerateSequence,
  onSaveDraftEdits,
  onRequestSaveGmailDraft,
  onRequestSendEmail,
  onRequestSendCustomReply,
  onMarkDoNotContact,
}) => {
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [dirty, setDirty] = useState(false);

  const [researchBusy, setResearchBusy] = useState(false);
  const [sequenceBusy, setSequenceBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [rewriteBusy, setRewriteBusy] = useState(false);
  const [customInstruction, setCustomInstruction] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reply assistant state
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyDraft, setReplyDraft] = useState<{ subject: string; body: string } | null>(null);

  const sortedMessages = [...messages].sort((a, b) => a.stepNumber - b.stepNumber);
  const activeMessage = sortedMessages[activeStepIndex] ?? null;

  useEffect(() => {
    setActiveStepIndex(0);
    setReplyDraft(null);
    setError(null);
    setSavedNotice(null);
  }, [lead?.id]);

  useEffect(() => {
    if (activeMessage) {
      setSubject(activeMessage.subject);
      setBody(activeMessage.body);
      setDirty(false);
    } else {
      setSubject('');
      setBody('');
      setDirty(false);
    }
  }, [activeMessage?.id, activeMessage?.subject, activeMessage?.body]);

  if (!lead) return null;

  const isLocked = activeMessage
    ? activeMessage.status === 'sent' || activeMessage.status === 'replied'
    : false;
  const isDoNotContact = lead.status === 'do_not_contact';
  const report = analyzeColdEmail(subject, body);

  const handleResearchClick = async () => {
    setResearchBusy(true);
    setError(null);
    try {
      await onRunResearch(lead);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Research failed.');
    } finally {
      setResearchBusy(false);
    }
  };

  const handleGenerateClick = async () => {
    setSequenceBusy(true);
    setError(null);
    try {
      await onGenerateSequence(lead);
      setActiveStepIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sequence generation failed.');
    } finally {
      setSequenceBusy(false);
    }
  };

  const handleSaveChanges = async () => {
    if (!activeMessage || isLocked) return;
    setSaveBusy(true);
    setError(null);
    try {
      await onSaveDraftEdits(activeMessage, subject, body);
      setDirty(false);
      setSavedNotice('Draft saved.');
      setTimeout(() => setSavedNotice(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      setSaveBusy(false);
    }
  };

  const handleRewrite = async (instruction: string) => {
    if (!activeMessage || isLocked || !body.trim()) return;
    setRewriteBusy(true);
    setError(null);
    try {
      const res = await rewriteDraftWithAi({
        subject,
        body,
        instruction,
        leadContext: `${lead.fullName}, ${lead.role || ''} at ${lead.company}`,
      });
      setSubject(res.subject);
      setBody(res.body);
      setDirty(true);
      setCustomInstruction('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rewrite failed.');
    } finally {
      setRewriteBusy(false);
    }
  };

  const handleDraftReply = async () => {
    if (!lead.replySnippet) return;
    setReplyBusy(true);
    setError(null);
    try {
      const sentMsg = sortedMessages.find((m) => m.gmailThreadId) ?? sortedMessages[0];
      const res = await draftReplyWithAi({
        originalSubject: sentMsg?.subject || `Reaching out to ${lead.company}`,
        originalBody: sentMsg?.body || '',
        replySnippet: lead.replySnippet,
        leadName: lead.fullName,
        company: lead.company,
        ctaGoal: campaign?.ctaGoal,
        calendarLink: senderProfile?.calendarLink,
        senderName: senderProfile?.senderName,
      });
      setReplyDraft(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to draft reply.');
    } finally {
      setReplyBusy(false);
    }
  };

  const sentThreadId = sortedMessages.find((m) => m.gmailThreadId)?.gmailThreadId;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-950/35"
      role="dialog"
      aria-modal="true"
      aria-label={`Prospect workspace for ${lead.fullName}`}
    >
      <div className="flex h-full w-full max-w-5xl flex-col bg-white border-l border-slate-200 shadow-2xl">
        {/* Top Drawer Bar */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 text-xs text-slate-500">
              <span className="truncate">{campaign?.name || 'Campaign'}</span>
              <span aria-hidden="true">/</span>
              <span className="font-mono text-slate-700 capitalize">
                {lead.status.replace('_', ' ')}
              </span>
            </div>
            <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900 truncate">
              {lead.fullName}
              {lead.role ? (
                <span className="font-normal text-slate-500"> · {lead.role}</span>
              ) : null}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isDoNotContact && (
              <button
                type="button"
                onClick={() => onMarkDoNotContact(lead)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-red-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Ban className="h-3.5 w-3.5" />
                Do Not Contact
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close prospect studio"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="border-b border-red-200 bg-red-50 px-6 py-2.5 text-sm text-red-700 flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Split-pane Studio Content */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Left Column: Prospect Profile & Live Web Research */}
          <div className="lg:col-span-5 p-6 space-y-6 bg-slate-50/50">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Prospect Details</h3>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="font-mono text-xs text-slate-900 truncate">{lead.email}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Company</dt>
                  <dd className="font-medium text-slate-900 truncate">{lead.company}</dd>
                </div>
                {lead.website && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Website</dt>
                    <dd className="truncate">
                      <a
                        href={
                          lead.website.startsWith('http') ? lead.website : `https://${lead.website}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
                      >
                        {lead.website.replace(/^https?:\/\//, '')}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
              {lead.notes && (
                <div className="mt-3 border-t border-slate-200 pt-3 space-y-1.5">
                  {parseStructuredNotes(lead.notes).map((item, idx) => (
                    <div key={idx} className="text-xs leading-relaxed text-slate-600">
                      {item.label ? (
                        <>
                          <span className="font-medium text-slate-800">{item.label}:</span>{' '}
                          <span>{item.value}</span>
                        </>
                      ) : (
                        <span>{item.value}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Reply Detection & AI Reply Assistant */}
            {lead.replySnippet && (
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Prospect Reply Detected
                  </h3>
                  <button
                    type="button"
                    onClick={handleDraftReply}
                    disabled={replyBusy}
                    className="text-xs font-medium text-blue-700 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {replyBusy ? 'Drafting…' : 'Draft AI Reply'}
                  </button>
                </div>
                <p className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs leading-relaxed text-slate-800">
                  &ldquo;{lead.replySnippet}&rdquo;
                </p>

                {replyDraft && (
                  <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3.5">
                    <p className="text-xs font-medium text-slate-700">Suggested Follow-up Reply</p>
                    <input
                      type="text"
                      value={replyDraft.subject}
                      onChange={(e) =>
                        setReplyDraft({ ...replyDraft, subject: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                    />
                    <textarea
                      rows={5}
                      value={replyDraft.body}
                      onChange={(e) => setReplyDraft({ ...replyDraft, body: e.target.value })}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs leading-relaxed text-slate-900"
                    />
                    <div className="flex justify-end">
                      {hasGmailToken ? (
                        <button
                          type="button"
                          onClick={() =>
                            onRequestSendCustomReply(
                              lead,
                              sentThreadId,
                              replyDraft.subject,
                              replyDraft.body
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Send Reply via Gmail
                        </button>
                      ) : (
                        <GoogleSignInButton
                          onClick={onReconnectGmail}
                          label={`Connect ${COMPANY_GMAIL} to Send`}
                          compact
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Business Model Audit & Orvixflo Fit */}
            <div className="border-t border-slate-200 pt-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Business Model Audit &amp; Orvixflo Fit
                </h3>
                <button
                  type="button"
                  onClick={handleResearchClick}
                  disabled={researchBusy || isDoNotContact}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5" />
                  {researchBusy
                    ? 'Auditing…'
                    : lead.researchSummary
                      ? 'Refresh Audit'
                      : 'Audit Business Model'}
                </button>
              </div>

              {lead.researchSummary ? (
                <div className="space-y-4">
                  {(() => {
                    const parsed = parseResearchSummary(lead.researchSummary);
                    if (parsed.businessModel || parsed.orvixfloHelp) {
                      return (
                        <div className="space-y-3">
                          {parsed.businessModel && (
                            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                Business Model
                              </p>
                              <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                                {parsed.businessModel}
                              </p>
                            </div>
                          )}
                          {parsed.orvixfloHelp && (
                            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-800">
                                Where Orvixflo Can Help
                              </p>
                              <p className="mt-1.5 text-xs leading-relaxed text-slate-800">
                                {parsed.orvixfloHelp}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    }
                    return (
                      <p className="text-sm leading-relaxed text-slate-700">{parsed.plain}</p>
                    );
                  })()}

                  {lead.researchHooks && lead.researchHooks.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        Personal Touch &amp; Improvement Angles
                      </p>
                      <ul className="mt-2 space-y-2 text-xs leading-relaxed text-slate-700">
                        {lead.researchHooks.map((hook, idx) => (
                          <li key={idx} className="flex gap-2">
                            <span className="font-mono text-slate-400 tabular-nums">
                              0{idx + 1}.
                            </span>
                            <span>{hook}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {lead.researchSources && lead.researchSources.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-slate-500">Verified Web Sources</p>
                      <ul className="mt-1.5 space-y-1">
                        {lead.researchSources.map((src, idx) => {
                          const parsed = parseSourceEntry(src);
                          return (
                            <li key={idx} className="truncate">
                              <a
                                href={parsed.uri}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline max-w-full"
                              >
                                <span className="truncate">{parsed.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-xs leading-relaxed text-slate-600">
                  No business-model audit saved yet. Click <strong>Audit Business Model</strong> so
                  the AI agent checks {lead.company}&apos;s live website, diagnoses where Orvixflo
                  can improve their workflows, and finds personal connection angles.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Sequence Writer & Gmail Delivery */}
          <div className="lg:col-span-7 p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              {/* Step Selector + Generate CTA */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {sortedMessages.length > 0 ? (
                  <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                    {sortedMessages.map((msg, idx) => (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => setActiveStepIndex(idx)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          activeStepIndex === idx
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Step {msg.stepNumber}
                        <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                          {msg.delayDays === 0 ? 'D0' : `+${msg.delayDays}d`}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">No email drafts generated yet</span>
                )}

                <button
                  type="button"
                  onClick={handleGenerateClick}
                  disabled={sequenceBusy || isDoNotContact}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${sequenceBusy ? 'animate-spin' : ''}`} />
                  {sequenceBusy
                    ? 'Writing Sequence…'
                    : sortedMessages.length > 0
                      ? 'Regenerate Drafts'
                      : 'Generate Sequence'}
                </button>
              </div>

              {activeMessage ? (
                <div className="space-y-4">
                  {/* Metadata line (zero pills!) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      <span>
                        Status:{' '}
                        <strong
                          className={
                            activeMessage.status === 'sent' || activeMessage.status === 'replied'
                              ? 'text-emerald-700'
                              : activeMessage.status === 'gmail_draft'
                                ? 'text-blue-700'
                                : 'text-slate-800'
                          }
                        >
                          {activeMessage.status === 'gmail_draft'
                            ? 'Saved in Gmail Drafts'
                            : activeMessage.status === 'sent'
                              ? 'Sent via Gmail'
                              : activeMessage.status === 'replied'
                                ? 'Replied'
                                : 'Draft'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{report.wordCount} words</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {report.linkCount} link{report.linkCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    {savedNotice && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <Check className="h-3.5 w-3.5" />
                        {savedNotice}
                      </span>
                    )}
                  </div>

                  {activeMessage.personalizationReason && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2">
                      <span className="font-medium text-slate-800">Personalization angle:</span>{' '}
                      {activeMessage.personalizationReason}
                    </p>
                  )}

                  {/* Subject Input */}
                  <div>
                    <label
                      htmlFor="draft-subject"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Subject
                    </label>
                    <input
                      id="draft-subject"
                      type="text"
                      disabled={isLocked || isDoNotContact}
                      maxLength={FIELD_LIMITS.subject}
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setDirty(true);
                      }}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
                    />
                  </div>

                  {/* Body Textarea */}
                  <div>
                    <label
                      htmlFor="draft-body"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Email Body
                    </label>
                    <textarea
                      id="draft-body"
                      rows={11}
                      disabled={isLocked || isDoNotContact}
                      maxLength={FIELD_LIMITS.body}
                      value={body}
                      onChange={(e) => {
                        setBody(e.target.value);
                        setDirty(true);
                      }}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
                    />
                  </div>

                  {/* AI Quick Rewrite Toolbar */}
                  {!isLocked && !isDoNotContact && (
                    <div className="space-y-2.5 border-t border-slate-200 pt-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-xs font-medium text-slate-500">
                          Refine with AI:
                        </span>
                        {[
                          {
                            label: 'De-Slop & Humanize',
                            cmd: 'Strip every AI-sounding word, cliché, bullet point, or em-dash. Rewrite as a natural 65-word 1:1 note typed by a real founder from their own inbox.',
                          },
                          {
                            label: 'More Personal',
                            cmd: 'Strengthen the personal connection in the opening sentence using the prospect details without sounding sycophantic.',
                          },
                          {
                            label: 'Shorter (<70w)',
                            cmd: 'Cut word count to under 70 words while keeping the personal observation and soft question intact.',
                          },
                          {
                            label: 'More Technical',
                            cmd: 'Speak peer-to-peer as an engineer building ETL pipelines and practical workflow automations.',
                          },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={rewriteBusy}
                            onClick={() => handleRewrite(preset.cmd)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customInstruction}
                          onChange={(e) => setCustomInstruction(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && customInstruction.trim()) {
                              e.preventDefault();
                              handleRewrite(customInstruction.trim());
                            }
                          }}
                          placeholder="Custom instruction (e.g. mention ETL sync with HubSpot or make it warmer)"
                          className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={rewriteBusy || !customInstruction.trim()}
                          onClick={() => handleRewrite(customInstruction.trim())}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Wand2 className="h-3.5 w-3.5" />
                          {rewriteBusy ? 'Rewriting…' : 'Apply'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Deterministic Human-Tone & Deliverability Check */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        Human Tone &amp; Deliverability Check
                      </span>
                      {report.isClean ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <Check className="h-3.5 w-3.5" />
                          Sounds human · Zero slop tells
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {report.issues.length} item{report.issues.length === 1 ? '' : 's'} to
                          review
                        </span>
                      )}
                    </div>
                    {report.issues.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-slate-600">
                        {report.issues.map((issue, idx) => (
                          <li
                            key={idx}
                            className={issue.severity === 'error' ? 'text-red-700 font-medium' : ''}
                          >
                            · {issue.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    Ready to write {lead.fullName}&apos;s sequence
                  </p>
                  <p className="mt-1.5 text-xs text-slate-600 max-w-md mx-auto">
                    Click <strong>Generate Sequence</strong> to draft a personalized{' '}
                    {campaign?.sequenceSteps || 3}-step cold email cadence using your offer profile
                    and any web research gathered on {lead.company}.
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Gmail Action Footer */}
            {activeMessage && (
              <div className="space-y-2.5 border-t border-slate-200 pt-4">
                {!isLocked && !isDoNotContact && hasGmailToken && connectedGmailEmail && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      Sending from:{' '}
                      <span
                        className={`font-mono font-medium ${
                          connectedGmailEmail.toLowerCase() === COMPANY_GMAIL
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {connectedGmailEmail}
                      </span>
                    </span>
                    {connectedGmailEmail.toLowerCase() !== COMPANY_GMAIL && (
                      <button
                        type="button"
                        onClick={onReconnectGmail}
                        className="font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        Switch to {COMPANY_GMAIL}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {dirty && !isLocked && (
                      <button
                        type="button"
                        onClick={handleSaveChanges}
                        disabled={saveBusy}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {saveBusy ? 'Saving…' : 'Save Draft'}
                      </button>
                    )}
                    {isLocked && (
                      <span className="text-xs text-slate-500">
                        This email has been sent and locked for audit history.
                      </span>
                    )}
                  </div>

                  {!isLocked && !isDoNotContact && (
                    <div className="flex items-center gap-2.5">
                      {!hasGmailToken ? (
                        <GoogleSignInButton
                          onClick={onReconnectGmail}
                          label={`Connect ${COMPANY_GMAIL} to Send`}
                          compact
                        />
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onRequestSaveGmailDraft(lead, activeMessage, subject, body)
                            }
                            disabled={!subject.trim() || !body.trim()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Save to Gmail Drafts
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestSendEmail(lead, activeMessage, subject, body)}
                            disabled={!subject.trim() || !body.trim() || report.hasUnfilledBrackets}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Send via Gmail
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
