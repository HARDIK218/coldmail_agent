import React, { useState, useEffect, useMemo, useCallback } from 'react';
import type { User } from 'firebase/auth';
import {
  Plus,
  Mail,
  Users,
  SlidersHorizontal,
  Play,
  Trash2,
  Pencil,
  Search,
  LogOut,
  ArrowUpRight,
  Check,
  AlertTriangle,
  Table2,
} from 'lucide-react';
import {
  COMPANY_GMAIL,
  initAuth,
  googleSignIn,
  connectGmailSenderAccount,
  logout,
  getGmailAccessToken,
  getConnectedGmailEmail,
  clearGmailAccessToken,
} from './lib/firebase';
import {
  getSenderProfile,
  saveSenderProfile,
  listCampaigns,
  createCampaign,
  updateCampaignStrategy,
  deleteCampaignCascade,
  listLeads,
  createLead,
  saveLeadResearch,
  updateLeadStatus,
  markLeadReplied,
  deleteLeadCascade,
  listOutreachMessages,
  replaceDraftSequenceForLead,
  updateDraftMessage,
  markMessageSavedAsGmailDraft,
  markMessageSent,
  markMessageReplied,
  seedSampleCampaign,
} from './lib/firestoreService';
import { researchLeadWithAi, generateSequenceWithAi } from './lib/agentApi';
import {
  sendGmailMessage,
  createGmailDraft,
  checkThreadForReply,
} from './lib/gmail';
import type {
  Campaign,
  Lead,
  LeadStatus,
  OutreachMessage,
  SenderProfile,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { ConfirmDialog, type ConfirmDialogItem } from './components/ConfirmDialog';
import { CampaignModal } from './components/CampaignModal';
import { AddLeadModal, type AddLeadModalInitialTab } from './components/AddLeadModal';
import { LeadStudioDrawer } from './components/LeadStudioDrawer';
import { SenderProfileView } from './components/SenderProfileView';
import { OutreachQueueView } from './components/OutreachQueueView';
import { ORVIXFLO_PROFILE_DEFAULTS } from './lib/orvixfloDefaults';

type NavSection = 'campaigns' | 'outbox' | 'profile';

interface PendingConfirm {
  title: string;
  description: string;
  items?: ConfirmDialogItem[];
  confirmLabel: string;
  variant?: 'primary' | 'danger';
  icon?: 'send' | 'draft' | 'warning';
  action: () => Promise<void>;
}

const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  new: 'New',
  researched: 'Researched',
  drafted: 'Drafted',
  sent: 'Sent',
  replied: 'Replied',
  do_not_contact: 'Do Not Contact',
};

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [connectedGmailEmail, setConnectedGmailEmail] = useState<string | null>(null);
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [navSection, setNavSection] = useState<NavSection>('campaigns');
  const [loadingData, setLoadingData] = useState(false);
  const [senderProfile, setSenderProfile] = useState<SenderProfile | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [messages, setMessages] = useState<OutreachMessage[]>([]);

  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [leadFilter, setLeadFilter] = useState<'all' | LeadStatus>('all');
  const [leadSearch, setLeadSearch] = useState('');

  // Modals & Confirmation
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [addLeadModalOpen, setAddLeadModalOpen] = useState(false);
  const [addLeadInitialTab, setAddLeadInitialTab] = useState<AddLeadModalInitialTab>('sheet');
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const openAddLeadModal = useCallback((tab: AddLeadModalInitialTab = 'sheet') => {
    setAddLeadInitialTab(tab);
    setAddLeadModalOpen(true);
  }, []);

  // Agent batch runner & feedback
  const [agentProgress, setAgentProgress] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [checkingReplies, setCheckingReplies] = useState(false);
  const [replySyncSummary, setReplySyncSummary] = useState<string | null>(null);

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Auth subscription
  useEffect(() => {
    const unsub = initAuth((u, workspaceTok, senderTok, senderEmail) => {
      setUser(u);
      setGoogleToken(workspaceTok);
      setGmailToken(senderTok);
      setConnectedGmailEmail(senderEmail);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const [profile, campList, leadList, msgList] = await Promise.all([
        getSenderProfile(uid),
        listCampaigns(uid),
        listLeads(uid),
        listOutreachMessages(uid),
      ]);
      setSenderProfile(profile);
      setCampaigns(campList);
      setLeads(leadList);
      setMessages(msgList);
      setSelectedCampaignId((prev) =>
        prev && campList.some((c) => c.id === prev) ? prev : (campList[0]?.id ?? null)
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (authReady && user) {
      loadWorkspaceData(user.uid);
    }
  }, [authReady, user, loadWorkspaceData]);

  const handleSignIn = async (loginHint?: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await googleSignIn(loginHint);
      setUser(res.user);
      setGoogleToken(res.accessToken);
      setGmailToken(getGmailAccessToken());
      setConnectedGmailEmail(res.gmailEmail);
      setAuthReady(true);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Sign-in was canceled or blocked. Please try again.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleReconnectGoogle = async () => {
    try {
      const res = await googleSignIn();
      setUser(res.user);
      setGoogleToken(res.accessToken);
      setGmailToken(getGmailAccessToken());
      setConnectedGmailEmail(getConnectedGmailEmail());
      showToast('success', 'Google Sheets & Workspace session connected.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not reconnect Google.');
    }
  };

  const handleConnectCompanyGmail = async (loginHint: string = COMPANY_GMAIL) => {
    setConnectingGmail(true);
    try {
      const res = await connectGmailSenderAccount(loginHint);
      setGmailToken(res.accessToken);
      setConnectedGmailEmail(res.email);
      if (!googleToken) {
        setGoogleToken(res.accessToken);
      }
      showToast(
        'success',
        `Connected ${res.email} for sending cold emails & checking replies.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect Gmail account.';
      showToast(
        'error',
        msg.includes('popup-closed-by-user')
          ? 'Google sign-in popup was closed before finishing.'
          : `${msg} If Google blocks ${COMPANY_GMAIL}, add it under Test Users in your Google Cloud OAuth Consent Screen.`
      );
    } finally {
      setConnectingGmail(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setGoogleToken(null);
    setGmailToken(null);
    setConnectedGmailEmail(null);
    setCampaigns([]);
    setLeads([]);
    setMessages([]);
    setSenderProfile(null);
  };

  // Derived maps
  const campaignsById = useMemo(
    () => new Map(campaigns.map((c) => [c.id, c])),
    [campaigns]
  );
  const leadsById = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);

  const activeCampaign = useMemo(
    () => (selectedCampaignId ? (campaignsById.get(selectedCampaignId) ?? null) : null),
    [selectedCampaignId, campaignsById]
  );

  const campaignLeads = useMemo(() => {
    if (!selectedCampaignId) return [];
    return leads.filter((l) => l.campaignId === selectedCampaignId);
  }, [leads, selectedCampaignId]);

  const visibleLeads = useMemo(() => {
    return campaignLeads.filter((lead) => {
      if (leadFilter !== 'all' && lead.status !== leadFilter) return false;
      if (!leadSearch.trim()) return true;
      const q = leadSearch.toLowerCase();
      return (
        lead.fullName.toLowerCase().includes(q) ||
        lead.company.toLowerCase().includes(q) ||
        lead.email.toLowerCase().includes(q) ||
        (lead.role?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [campaignLeads, leadFilter, leadSearch]);

  const messagesByLeadId = useMemo(() => {
    const map = new Map<string, OutreachMessage[]>();
    for (const m of messages) {
      const arr = map.get(m.leadId) ?? [];
      arr.push(m);
      map.set(m.leadId, arr);
    }
    return map;
  }, [messages]);

  const activeLead = activeLeadId ? (leadsById.get(activeLeadId) ?? null) : null;
  const activeLeadMessages = activeLead ? (messagesByLeadId.get(activeLead.id) ?? []) : [];

  // Default to Orvixflo's real profile details even before the user saves Agent Profile
  const effectiveSenderProfile: SenderProfile | null = useMemo(() => {
    if (senderProfile) return senderProfile;
    if (!user) return null;
    return {
      ownerId: user.uid,
      ...ORVIXFLO_PROFILE_DEFAULTS,
      senderName: user.displayName || ORVIXFLO_PROFILE_DEFAULTS.senderName,
    };
  }, [senderProfile, user]);

  // Campaign metrics
  const metrics = useMemo(() => {
    const scopeLeads = activeCampaign ? campaignLeads : leads;
    const total = scopeLeads.length;
    const drafted = scopeLeads.filter((l) =>
      ['drafted', 'sent', 'replied'].includes(l.status)
    ).length;
    const sent = scopeLeads.filter((l) => ['sent', 'replied'].includes(l.status)).length;
    const replied = scopeLeads.filter((l) => l.status === 'replied').length;
    return { total, drafted, sent, replied };
  }, [activeCampaign, campaignLeads, leads]);

  // =========================================================================
  // Core AI Agent Operations
  // =========================================================================

  const runResearchForLead = async (lead: Lead): Promise<Lead> => {
    const campaign = campaignsById.get(lead.campaignId);
    const research = await researchLeadWithAi({ lead, campaign });
    const nextStatus = lead.status === 'new' ? 'researched' : 'drafted';
    const persistStatus: 'researched' | 'drafted' =
      lead.status === 'new' || lead.status === 'researched' ? 'researched' : 'drafted';

    await saveLeadResearch(lead.id, {
      summary: research.summary,
      hooks: research.hooks,
      sources: research.sources,
      nextStatus: persistStatus,
    });

    const updatedLead: Lead = {
      ...lead,
      researchSummary: research.summary,
      researchHooks: research.hooks,
      researchSources: research.sources,
      status:
        lead.status === 'sent' || lead.status === 'replied' ? lead.status : nextStatus,
    };
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? updatedLead : l)));
    return updatedLead;
  };

  const generateSequenceForLead = async (lead: Lead): Promise<void> => {
    if (!user) return;
    const campaign = campaignsById.get(lead.campaignId);
    if (!campaign) throw new Error('Campaign not found.');

    const res = await generateSequenceWithAi({
      senderProfile: effectiveSenderProfile,
      campaign,
      lead,
    });

    if (!res.steps || res.steps.length === 0) {
      throw new Error('The AI agent returned no email steps. Please try again.');
    }

    const created = await replaceDraftSequenceForLead(
      user.uid,
      campaign.id,
      lead.id,
      res.steps
    );

    if (lead.status === 'new' || lead.status === 'researched') {
      await updateLeadStatus(lead.id, 'drafted');
      setLeads((prev) =>
        prev.map((l) => (l.id === lead.id ? { ...l, status: 'drafted' } : l))
      );
    }

    setMessages((prev) => {
      const kept = prev.filter(
        (m) => m.leadId !== lead.id || (m.status !== 'draft' && m.status !== 'gmail_draft')
      );
      return [...kept, ...created];
    });
  };

  // Autonomous Batch Agent Runner: Research -> Write Personalized Sequence for selected leads
  const handleRunBatchAgent = async () => {
    if (!user || !activeCampaign) return;
    const targets = visibleLeads.filter(
      (l) =>
        l.status !== 'do_not_contact' &&
        (selectedLeadIds.size > 0
          ? selectedLeadIds.has(l.id)
          : l.status === 'new' || l.status === 'researched')
    );

    if (targets.length === 0) {
      showToast(
        'error',
        'Select one or more prospects (or add new prospects) to run the AI agent.'
      );
      return;
    }

    let completed = 0;
    try {
      for (const lead of targets) {
        let currentLead = lead;
        if (!currentLead.researchSummary) {
          setAgentProgress(
            `Auditing ${currentLead.company}'s business model & Orvixflo fit (${
              completed + 1
            } of ${targets.length})…`
          );
          currentLead = await runResearchForLead(currentLead);
        }
        setAgentProgress(
          `Writing personal ${activeCampaign.sequenceSteps}-step sequence for ${
            currentLead.fullName
          } (${completed + 1} of ${targets.length})…`
        );
        await generateSequenceForLead(currentLead);
        completed++;
      }
      setSelectedLeadIds(new Set());
      showToast(
        'success',
        `Audited business models & drafted personal sequences for ${completed} prospect${
          completed === 1 ? '' : 's'
        }.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? `Agent stopped after ${completed} prospect(s): ${err.message}`
          : 'AI Agent encountered an error.'
      );
    } finally {
      setAgentProgress(null);
    }
  };

  // =========================================================================
  // Gmail Delivery (ALL mutations gated behind ConfirmDialog!)
  // =========================================================================

  const activeSenderEmail =
    connectedGmailEmail || getConnectedGmailEmail() || user?.email || COMPANY_GMAIL;

  const handleGmailAuthError = (err: unknown): string => {
    if (err instanceof Error && err.message === 'GMAIL_AUTH_EXPIRED') {
      clearGmailAccessToken();
      setGmailToken(null);
      setConnectedGmailEmail(null);
      return `Your Gmail session expired. Click "Connect ${COMPANY_GMAIL}" to re-authorize and try again.`;
    }
    return err instanceof Error ? err.message : 'Gmail request failed.';
  };

  const requestSaveGmailDraft = (
    lead: Lead,
    message: OutreachMessage,
    subject: string,
    body: string
  ) => {
    setConfirmState({
      title: 'Save Draft to Gmail?',
      description: `This will create a new draft in the Gmail Drafts folder of ${activeSenderEmail} addressed to ${lead.fullName}. It will not send the email yet.`,
      items: [{ primary: `${lead.fullName} <${lead.email}>`, secondary: `Subject: ${subject}` }],
      confirmLabel: 'Save Gmail Draft',
      icon: 'draft',
      action: async () => {
        const token = getGmailAccessToken();
        if (!token) throw new Error('GMAIL_AUTH_EXPIRED');
        const fromEmail = getConnectedGmailEmail() || user?.email || undefined;
        const created = await createGmailDraft(token, {
          to: lead.email,
          subject,
          body,
          fromName: effectiveSenderProfile?.senderName || user?.displayName || undefined,
          fromEmail,
        });
        await markMessageSavedAsGmailDraft(message.id, subject, body, created.id);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === message.id
              ? { ...m, subject, body, status: 'gmail_draft', gmailDraftId: created.id }
              : m
          )
        );
        showToast(
          'success',
          `Saved draft for ${lead.fullName} in ${fromEmail || 'Gmail'} Drafts.`
        );
      },
    });
  };

  const requestSendSingleEmail = (
    lead: Lead,
    message: OutreachMessage,
    subject: string,
    body: string
  ) => {
    setConfirmState({
      title: 'Send Cold Email via Gmail?',
      description: `Cadence will immediately send this email from ${activeSenderEmail}. This action cannot be undone once sent.`,
      items: [
        {
          primary: `${lead.fullName} <${lead.email}> · ${lead.company}`,
          secondary: `Subject: ${subject}`,
        },
      ],
      confirmLabel: 'Confirm & Send Email',
      icon: 'send',
      action: async () => {
        const token = getGmailAccessToken();
        if (!token) throw new Error('GMAIL_AUTH_EXPIRED');
        const fromEmail = getConnectedGmailEmail() || user?.email || undefined;
        const sent = await sendGmailMessage(token, {
          to: lead.email,
          subject,
          body,
          fromName: effectiveSenderProfile?.senderName || user?.displayName || undefined,
          fromEmail,
        });
        await markMessageSent(message.id, subject, body, sent.id, sent.threadId);
        if (lead.status !== 'replied') {
          await updateLeadStatus(lead.id, 'sent');
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === message.id
              ? {
                  ...m,
                  subject,
                  body,
                  status: 'sent',
                  gmailMessageId: sent.id,
                  gmailThreadId: sent.threadId,
                }
              : m
          )
        );
        setLeads((prev) =>
          prev.map((l) =>
            l.id === lead.id && l.status !== 'replied' ? { ...l, status: 'sent' } : l
          )
        );
        showToast(
          'success',
          `Email sent to ${lead.fullName} from ${fromEmail || 'Gmail'}.`
        );
      },
    });
  };

  const requestSendCustomReply = (
    lead: Lead,
    threadId: string | undefined,
    subject: string,
    body: string
  ) => {
    setConfirmState({
      title: 'Send Reply via Gmail?',
      description: `This will send your AI-assisted reply from ${activeSenderEmail} directly into the Gmail thread with ${lead.fullName}.`,
      items: [{ primary: `${lead.fullName} <${lead.email}>`, secondary: `Subject: ${subject}` }],
      confirmLabel: 'Confirm & Send Reply',
      icon: 'send',
      action: async () => {
        const token = getGmailAccessToken();
        if (!token) throw new Error('GMAIL_AUTH_EXPIRED');
        const fromEmail = getConnectedGmailEmail() || user?.email || undefined;
        await sendGmailMessage(token, {
          to: lead.email,
          subject,
          body,
          threadId,
          fromName: effectiveSenderProfile?.senderName || user?.displayName || undefined,
          fromEmail,
        });
        showToast(
          'success',
          `Reply sent to ${lead.fullName} from ${fromEmail || 'Gmail'}.`
        );
      },
    });
  };

  const requestBatchSend = (items: Array<{ lead: Lead; message: OutreachMessage }>) => {
    setConfirmState({
      title: `Send ${items.length} Cold Email${items.length === 1 ? '' : 's'} via Gmail?`,
      description: `Cadence will send ${items.length} real email${
        items.length === 1 ? '' : 's'
      } directly from ${activeSenderEmail}. Review the recipients below before confirming.`,
      items: items.map(({ lead, message }) => ({
        primary: `${lead.fullName} <${lead.email}> · ${lead.company}`,
        secondary: `Step ${message.stepNumber} — ${message.subject}`,
      })),
      confirmLabel: `Confirm & Send ${items.length} Email${items.length === 1 ? '' : 's'}`,
      icon: 'send',
      action: async () => {
        const token = getGmailAccessToken();
        if (!token) throw new Error('GMAIL_AUTH_EXPIRED');
        const fromEmail = getConnectedGmailEmail() || user?.email || undefined;
        let sentCount = 0;
        for (const { lead, message } of items) {
          const sent = await sendGmailMessage(token, {
            to: lead.email,
            subject: message.subject,
            body: message.body,
            fromName: effectiveSenderProfile?.senderName || user?.displayName || undefined,
            fromEmail,
          });
          await markMessageSent(
            message.id,
            message.subject,
            message.body,
            sent.id,
            sent.threadId
          );
          if (lead.status !== 'replied') {
            await updateLeadStatus(lead.id, 'sent');
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === message.id
                ? { ...m, status: 'sent', gmailMessageId: sent.id, gmailThreadId: sent.threadId }
                : m
            )
          );
          setLeads((prev) =>
            prev.map((l) =>
              l.id === lead.id && l.status !== 'replied' ? { ...l, status: 'sent' } : l
            )
          );
          sentCount++;
        }
        showToast(
          'success',
          `Sent ${sentCount} email${sentCount === 1 ? '' : 's'} from ${fromEmail || 'Gmail'}.`
        );
      },
    });
  };

  const handleCheckReplies = async () => {
    const token = getGmailAccessToken();
    const senderAddr = getConnectedGmailEmail() || user?.email;
    if (!token || !senderAddr) {
      showToast('error', `Connect ${COMPANY_GMAIL} first to check for prospect replies.`);
      return;
    }
    const sentMessages = messages.filter(
      (m) => m.status === 'sent' && Boolean(m.gmailThreadId)
    );
    if (sentMessages.length === 0) {
      setReplySyncSummary('No sent Gmail threads to check yet.');
      return;
    }

    setCheckingReplies(true);
    setReplySyncSummary(null);
    let foundReplies = 0;
    try {
      for (const msg of sentMessages) {
        if (!msg.gmailThreadId) continue;
        const result = await checkThreadForReply(token, msg.gmailThreadId, senderAddr);
        if (result.hasReply) {
          const snippet = result.replySnippet || 'Reply received in Gmail.';
          await markMessageReplied(msg.id, snippet);
          await markLeadReplied(msg.leadId, snippet);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id ? { ...m, status: 'replied', replySnippet: snippet } : m
            )
          );
          setLeads((prev) =>
            prev.map((l) =>
              l.id === msg.leadId ? { ...l, status: 'replied', replySnippet: snippet } : l
            )
          );
          foundReplies++;
        }
      }
      setReplySyncSummary(
        `Checked ${sentMessages.length} sent Gmail thread${
          sentMessages.length === 1 ? '' : 's'
        } in ${senderAddr}: ${foundReplies} new repl${foundReplies === 1 ? 'y' : 'ies'} detected.`
      );
    } catch (err) {
      showToast('error', handleGmailAuthError(err));
    } finally {
      setCheckingReplies(false);
    }
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      showToast('error', handleGmailAuthError(err));
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  // =========================================================================
  // CRUD Handlers
  // =========================================================================

  const handleSaveCampaign = async (data: {
    name: string;
    targetIcp: string;
    offerAngle: string;
    ctaGoal: string;
    tone: Campaign['tone'];
    sequenceSteps: number;
  }) => {
    if (!user) return;
    if (editingCampaign) {
      await updateCampaignStrategy(editingCampaign.id, data);
      setCampaigns((prev) =>
        prev.map((c) => (c.id === editingCampaign.id ? { ...c, ...data } : c))
      );
      showToast('success', 'Campaign strategy updated.');
    } else {
      const id = await createCampaign(user.uid, data);
      await loadWorkspaceData(user.uid);
      setSelectedCampaignId(id);
      setNavSection('campaigns');
      showToast('success', 'Campaign created.');
    }
  };

  const requestDeleteCampaign = (campaign: Campaign) => {
    setConfirmState({
      title: `Delete "${campaign.name}"?`,
      description:
        'This permanently deletes the campaign, all prospects in it, and all saved drafts from your workspace.',
      confirmLabel: 'Delete Campaign',
      variant: 'danger',
      icon: 'warning',
      action: async () => {
        if (!user) return;
        await deleteCampaignCascade(user.uid, campaign.id);
        await loadWorkspaceData(user.uid);
        showToast('success', 'Campaign deleted.');
      },
    });
  };

  const handleAddLeads = async (
    newLeads: Array<{
      fullName: string;
      email: string;
      role?: string;
      company: string;
      website?: string;
      notes?: string;
    }>
  ) => {
    if (!user || !activeCampaign) return;
    for (const item of newLeads) {
      await createLead(user.uid, {
        campaignId: activeCampaign.id,
        ...item,
      });
    }
    const updatedLeads = await listLeads(user.uid);
    setLeads(updatedLeads);
    showToast(
      'success',
      `Added ${newLeads.length} prospect${newLeads.length === 1 ? '' : 's'} to ${
        activeCampaign.name
      }.`
    );
  };

  const requestDeleteLead = (lead: Lead) => {
    setConfirmState({
      title: `Remove ${lead.fullName}?`,
      description: `This removes ${lead.fullName} (${lead.company}) and their email drafts from this campaign.`,
      confirmLabel: 'Remove Prospect',
      variant: 'danger',
      icon: 'warning',
      action: async () => {
        if (!user) return;
        await deleteLeadCascade(user.uid, lead.id);
        setLeads((prev) => prev.filter((l) => l.id !== lead.id));
        setMessages((prev) => prev.filter((m) => m.leadId !== lead.id));
        if (activeLeadId === lead.id) setActiveLeadId(null);
        showToast('success', `Removed ${lead.fullName}.`);
      },
    });
  };

  const requestMarkDoNotContact = (lead: Lead) => {
    setConfirmState({
      title: `Mark ${lead.fullName} as Do Not Contact?`,
      description:
        'This locks the prospect record so Cadence will never draft or send future emails to this address.',
      confirmLabel: 'Confirm Do Not Contact',
      variant: 'danger',
      icon: 'warning',
      action: async () => {
        await updateLeadStatus(lead.id, 'do_not_contact');
        setLeads((prev) =>
          prev.map((l) => (l.id === lead.id ? { ...l, status: 'do_not_contact' } : l))
        );
        showToast('success', `${lead.fullName} marked as Do Not Contact.`);
      },
    });
  };

  const handleSeedSample = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      const id = await seedSampleCampaign(user.uid);
      await loadWorkspaceData(user.uid);
      setSelectedCampaignId(id);
      setNavSection('campaigns');
      showToast(
        'success',
        'Sample campaign loaded with 3 prospects addressed to your inbox for safe testing.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not load sample campaign.');
    } finally {
      setSeeding(false);
    }
  };

  // =========================================================================
  // Auth Loading / Gate
  // =========================================================================

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <p className="text-sm text-slate-500">Loading Cadence…</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate onSignIn={handleSignIn} isSigningIn={signingIn} error={authError} />;
  }

  const toggleLeadSelection = (id: string) => {
    setSelectedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectableLeads = visibleLeads.filter((l) => l.status !== 'do_not_contact');
  const allVisibleSelected =
    selectableLeads.length > 0 && selectableLeads.every((l) => selectedLeadIds.has(l.id));

  return (
    <div className="min-h-screen bg-white text-slate-900 flex">
      {/* Sidebar Navigation (248px fixed on desktop) */}
      <aside className="hidden md:flex w-[248px] shrink-0 flex-col border-r border-slate-200 bg-slate-50/70">
        <div className="h-14 flex items-center px-5 border-b border-slate-200">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Cadence
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setNavSection('campaigns')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                navSection === 'campaigns'
                  ? 'bg-slate-200/80 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Users className="h-4 w-4 shrink-0" />
              Campaigns
            </button>
            <button
              type="button"
              onClick={() => setNavSection('outbox')}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                navSection === 'outbox'
                  ? 'bg-slate-200/80 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0" />
                Outbox &amp; Replies
              </span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {messages.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setNavSection('profile')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                navSection === 'profile'
                  ? 'bg-slate-200/80 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
              Agent Profile
            </button>
          </div>

          {/* Campaign Switcher List */}
          <div>
            <div className="flex items-center justify-between px-3 mb-2">
              <span className="text-xs font-medium text-slate-500">Your Campaigns</span>
              <button
                type="button"
                onClick={() => {
                  setEditingCampaign(null);
                  setCampaignModalOpen(true);
                }}
                aria-label="New Campaign"
                className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-0.5">
              {campaigns.length === 0 ? (
                <p className="px-3 py-1.5 text-xs text-slate-400">No campaigns yet</p>
              ) : (
                campaigns.map((camp) => (
                  <button
                    key={camp.id}
                    type="button"
                    onClick={() => {
                      setSelectedCampaignId(camp.id);
                      setNavSection('campaigns');
                      setSelectedLeadIds(new Set());
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                      navSection === 'campaigns' && selectedCampaignId === camp.id
                        ? 'bg-white text-slate-900 border border-slate-200'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="truncate">{camp.name}</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                      {leads.filter((l) => l.campaignId === camp.id).length}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </nav>

        {/* Sending Gmail & Account Footer */}
        <div className="border-t border-slate-200 p-3.5 space-y-3">
          {/* Dedicated Company Sending Gmail Box */}
          <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">Sending Gmail</span>
              {connectedGmailEmail && (
                <button
                  type="button"
                  onClick={() =>
                    handleConnectCompanyGmail(
                      connectedGmailEmail.toLowerCase() === COMPANY_GMAIL ? '' : COMPANY_GMAIL
                    )
                  }
                  disabled={connectingGmail}
                  className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {connectingGmail
                    ? 'Connecting…'
                    : connectedGmailEmail.toLowerCase() === COMPANY_GMAIL
                      ? 'Switch'
                      : 'Use Orvixflo'}
                </button>
              )}
            </div>
            {connectedGmailEmail ? (
              <p
                className={`font-mono text-[11px] font-medium truncate ${
                  connectedGmailEmail.toLowerCase() === COMPANY_GMAIL
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
                title={connectedGmailEmail}
              >
                {connectedGmailEmail}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500">Not connected this session</p>
            )}
            {connectedGmailEmail?.toLowerCase() !== COMPANY_GMAIL && (
              <button
                type="button"
                onClick={() => handleConnectCompanyGmail(COMPANY_GMAIL)}
                disabled={connectingGmail}
                className="w-full rounded-md bg-blue-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {connectingGmail ? 'Connecting…' : `Connect ${COMPANY_GMAIL}`}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-900 truncate">
                {senderProfile?.senderName || user.displayName || 'Account'}
              </p>
              <p className="font-mono text-[11px] text-slate-500 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800 cursor-pointer shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Contextual Top Bar (Breadcrumb + Primary Actions) */}
        <header className="h-14 border-b border-slate-200 px-6 flex items-center justify-between gap-4 bg-white">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="md:hidden font-display font-bold text-slate-900 mr-2">Cadence</span>
            <span className="text-slate-400 hidden sm:inline">Workspace</span>
            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
              /
            </span>
            <span className="font-medium text-slate-900 truncate">
              {navSection === 'campaigns'
                ? activeCampaign?.name || 'Campaigns'
                : navSection === 'outbox'
                  ? 'Outbox & Replies'
                  : 'Agent Profile'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Compact mobile section switcher */}
            <div className="flex md:hidden items-center gap-1">
              <button
                type="button"
                onClick={() => setNavSection('campaigns')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  navSection === 'campaigns' ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                }`}
              >
                Campaigns
              </button>
              <button
                type="button"
                onClick={() => setNavSection('outbox')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  navSection === 'outbox' ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                }`}
              >
                Outbox
              </button>
              <button
                type="button"
                onClick={() => setNavSection('profile')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  navSection === 'profile' ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                }`}
              >
                Profile
              </button>
            </div>

            {navSection === 'campaigns' && activeCampaign && (
              <>
                <button
                  type="button"
                  onClick={() => openAddLeadModal('sheet')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Table2 className="h-3.5 w-3.5 text-blue-700" />
                  Import / Add Leads
                </button>
                <button
                  type="button"
                  onClick={handleRunBatchAgent}
                  disabled={Boolean(agentProgress) || visibleLeads.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {selectedLeadIds.size > 0
                    ? `Run AI Agent (${selectedLeadIds.size})`
                    : 'Run AI Agent'}
                </button>
              </>
            )}

            {navSection === 'campaigns' && !activeCampaign && (
              <button
                type="button"
                onClick={() => {
                  setEditingCampaign(null);
                  setCampaignModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                New Campaign
              </button>
            )}
          </div>
        </header>

        {/* Live Agent Progress Banner */}
        {agentProgress && (
          <div className="border-b border-blue-200 bg-blue-50 px-6 py-2.5 text-xs font-medium text-blue-900 flex items-center justify-between">
            <span>{agentProgress}</span>
            <span className="font-mono text-blue-700">
              Business Model Audit + Personal Email Writer
            </span>
          </div>
        )}

        {/* Transient Toast Notification */}
        {toast && (
          <div
            className={`border-b px-6 py-2.5 text-xs font-medium flex items-center justify-between gap-4 ${
              toast.kind === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.kind === 'error' ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Check className="h-3.5 w-3.5 shrink-0" />
              )}
              {toast.text}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 overflow-y-auto px-6 py-6">
          {loadingData ? (
            <div className="space-y-4">
              <div className="h-8 w-64 rounded bg-slate-100" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-20 rounded-xl border border-slate-200 bg-slate-50" />
                ))}
              </div>
              <div className="h-64 rounded-xl border border-slate-200 bg-slate-50" />
            </div>
          ) : navSection === 'profile' ? (
            <SenderProfileView
              profile={senderProfile}
              userDisplayName={user.displayName || ''}
              userEmail={user.email || ''}
              connectedGmailEmail={connectedGmailEmail}
              connectingGmail={connectingGmail}
              onConnectCompanyGmail={handleConnectCompanyGmail}
              onSave={async (input) => {
                await saveSenderProfile(user.uid, input, Boolean(senderProfile));
                const fresh = await getSenderProfile(user.uid);
                setSenderProfile(fresh);
              }}
            />
          ) : navSection === 'outbox' ? (
            <OutreachQueueView
              messages={messages}
              leadsById={leadsById}
              campaignsById={campaignsById}
              hasGmailToken={Boolean(gmailToken)}
              connectedGmailEmail={connectedGmailEmail}
              checkingReplies={checkingReplies}
              replySyncSummary={replySyncSummary}
              onConnectCompanyGmail={handleConnectCompanyGmail}
              onCheckReplies={handleCheckReplies}
              onOpenLead={(lead) => setActiveLeadId(lead.id)}
              onRequestBatchSend={requestBatchSend}
            />
          ) : !activeCampaign ? (
            /* Empty Workspace State */
            <div className="mx-auto max-w-2xl py-16 text-center space-y-5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Launch your first cold email campaign
              </h1>
              <p className="text-sm leading-relaxed text-slate-600">
                Import your client list straight from Google Sheets, research each company on the
                live web, and write short, peer-level cold emails for Orvixflo with zero AI slop.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCampaign(null);
                    setCampaignModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Create Campaign
                </button>
                <button
                  type="button"
                  onClick={handleSeedSample}
                  disabled={seeding}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Table2 className="h-4 w-4 text-blue-700" />
                  {seeding ? 'Importing Delhi NCR Sheet…' : 'Load Delhi NCR Sheet (15 Leads)'}
                </button>
              </div>
              {!senderProfile && (
                <p className="pt-4 text-xs text-slate-500">
                  Orvixflo defaults are pre-loaded. Customize your signature anytime in{' '}
                  <button
                    type="button"
                    onClick={() => setNavSection('profile')}
                    className="font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Agent Profile
                  </button>
                  .
                </p>
              )}
            </div>
          ) : (
            /* Active Campaign Workspace */
            <div className="space-y-6">
              {/* Campaign Header & Strategy Summary */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                <div className="max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{activeCampaign.tone}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeCampaign.sequenceSteps}-step sequence
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>CTA: {activeCampaign.ctaGoal}</span>
                  </div>
                  <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
                    {activeCampaign.name}
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {activeCampaign.offerAngle}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCampaign(activeCampaign);
                      setCampaignModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Strategy
                  </button>
                  <button
                    type="button"
                    onClick={() => requestDeleteCampaign(activeCampaign)}
                    aria-label="Delete campaign"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Clean 4-Column Metric Strip (Tabular Numerals, Hairline Dividers) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white">
                <div className="px-5 py-4">
                  <p className="text-xs text-slate-500">Total Prospects</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {metrics.total}
                  </p>
                </div>
                <div className="px-5 py-4">
                  <p className="text-xs text-slate-500">Sequences Drafted</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {metrics.drafted}
                  </p>
                </div>
                <div className="px-5 py-4">
                  <p className="text-xs text-slate-500">Sent via Gmail</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {metrics.sent}
                  </p>
                </div>
                <div className="px-5 py-4">
                  <p className="text-xs text-slate-500">Prospect Replies</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                    {metrics.replied}
                  </p>
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 overflow-x-auto max-w-full">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'new', label: 'New' },
                      { id: 'researched', label: 'Researched' },
                      { id: 'drafted', label: 'Drafted' },
                      { id: 'sent', label: 'Sent' },
                      { id: 'replied', label: 'Replied' },
                    ] as Array<{ id: 'all' | LeadStatus; label: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setLeadFilter(item.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        leadFilter === item.id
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
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    placeholder="Search prospects or companies…"
                    className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* High-Density Prospects Data Grid */}
              {visibleLeads.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    {campaignLeads.length === 0
                      ? 'No prospects in this campaign yet'
                      : 'No prospects match your filter'}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {campaignLeads.length === 0
                      ? 'Import your client list from Google Sheets, add a single prospect, paste CSV rows, or use AI Company Discovery.'
                      : 'Try clearing your search or switching to All.'}
                  </p>
                  {campaignLeads.length === 0 && (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => openAddLeadModal('sheet')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Table2 className="h-3.5 w-3.5" />
                        Import from Google Sheet
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddLeadModal('single')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Single Prospect
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="w-10 px-4 py-3">
                          <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            onChange={() => {
                              if (allVisibleSelected) {
                                setSelectedLeadIds(new Set());
                              } else {
                                setSelectedLeadIds(new Set(selectableLeads.map((l) => l.id)));
                              }
                            }}
                            aria-label="Select all prospects"
                            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                          />
                        </th>
                        <th className="px-4 py-3">Prospect</th>
                        <th className="px-4 py-3">Company</th>
                        <th className="px-4 py-3">Stage</th>
                        <th className="px-4 py-3">Sequence</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {visibleLeads.map((lead) => {
                        const leadMsgs = messagesByLeadId.get(lead.id) ?? [];
                        const sentCount = leadMsgs.filter(
                          (m) => m.status === 'sent' || m.status === 'replied'
                        ).length;
                        const isDnc = lead.status === 'do_not_contact';
                        return (
                          <tr
                            key={lead.id}
                            className="hover:bg-slate-50/80 transition-colors group"
                          >
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                disabled={isDnc}
                                checked={selectedLeadIds.has(lead.id)}
                                onChange={() => toggleLeadSelection(lead.id)}
                                aria-label={`Select ${lead.fullName}`}
                                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-30 cursor-pointer"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => setActiveLeadId(lead.id)}
                                className="text-left cursor-pointer"
                              >
                                <div className="font-medium text-slate-900 group-hover:text-blue-700">
                                  {lead.fullName}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {lead.role ? `${lead.role} · ` : ''}
                                  <span className="font-mono">{lead.email}</span>
                                </div>
                              </button>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-800">{lead.company}</div>
                              {(lead.researchSummary || lead.notes) && (
                                <div className="mt-0.5 text-xs text-slate-500 truncate max-w-[280px]">
                                  {(lead.researchSummary || lead.notes || '')
                                    .replace(/^Business Model:\s*/i, '')
                                    .replace(/\s+/g, ' ')}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                              <span
                                className={
                                  lead.status === 'replied' || lead.status === 'sent'
                                    ? 'text-emerald-700'
                                    : lead.status === 'drafted'
                                      ? 'text-blue-700'
                                      : lead.status === 'do_not_contact'
                                        ? 'text-red-700'
                                        : 'text-slate-600'
                                }
                              >
                                {LEAD_STATUS_LABEL[lead.status]}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                              {leadMsgs.length > 0
                                ? `${leadMsgs.length} drafted · ${sentCount} sent`
                                : 'Not drafted'}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => setActiveLeadId(lead.id)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                                >
                                  Open Studio
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteLead(lead)}
                                  aria-label={`Delete ${lead.fullName}`}
                                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <CampaignModal
        open={campaignModalOpen}
        editingCampaign={editingCampaign}
        defaultTone={effectiveSenderProfile?.defaultTone || 'Founder-to-Founder'}
        onSave={handleSaveCampaign}
        onClose={() => {
          setCampaignModalOpen(false);
          setEditingCampaign(null);
        }}
      />

      <AddLeadModal
        open={addLeadModalOpen}
        initialTab={addLeadInitialTab}
        campaignName={activeCampaign?.name || ''}
        defaultIcp={activeCampaign?.targetIcp}
        hasGoogleToken={Boolean(googleToken || gmailToken)}
        onReconnectGoogle={handleReconnectGoogle}
        onAddLeads={handleAddLeads}
        onClose={() => setAddLeadModalOpen(false)}
      />

      <LeadStudioDrawer
        lead={activeLead}
        campaign={activeLead ? (campaignsById.get(activeLead.campaignId) ?? null) : null}
        senderProfile={effectiveSenderProfile}
        messages={activeLeadMessages}
        hasGmailToken={Boolean(gmailToken)}
        connectedGmailEmail={connectedGmailEmail}
        onReconnectGmail={() => handleConnectCompanyGmail(COMPANY_GMAIL)}
        onClose={() => setActiveLeadId(null)}
        onRunResearch={async (lead) => {
          await runResearchForLead(lead);
          showToast('success', `Saved business-model audit & Orvixflo fit for ${lead.company}.`);
        }}
        onGenerateSequence={async (lead) => {
          await generateSequenceForLead(lead);
          showToast('success', `Generated personalized sequence for ${lead.fullName}.`);
        }}
        onSaveDraftEdits={async (msg, subject, body) => {
          await updateDraftMessage(msg.id, {
            subject,
            body,
            delayDays: msg.delayDays,
            personalizationReason: msg.personalizationReason,
          });
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.id ? { ...m, subject, body } : m))
          );
        }}
        onRequestSaveGmailDraft={requestSaveGmailDraft}
        onRequestSendEmail={requestSendSingleEmail}
        onRequestSendCustomReply={requestSendCustomReply}
        onMarkDoNotContact={requestMarkDoNotContact}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        items={confirmState?.items}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        variant={confirmState?.variant}
        icon={confirmState?.icon}
        busy={confirmBusy}
        onConfirm={executeConfirm}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
