import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import {
  FIELD_LIMITS,
  EMAIL_PATTERN,
  type SenderProfile,
  type Campaign,
  type CampaignStatus,
  type Lead,
  type LeadStatus,
  type OutreachMessage,
  type EmailTone,
} from '../types';

function clamp(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function makeDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export async function getSenderProfile(uid: string): Promise<SenderProfile | null> {
  const path = `senderProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'senderProfiles', uid));
    if (!snap.exists()) return null;
    return snap.data() as SenderProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSenderProfile(
  uid: string,
  input: Omit<SenderProfile, 'ownerId' | 'createdAt' | 'updatedAt'>,
  existsAlready: boolean
): Promise<void> {
  const path = `senderProfiles/${uid}`;
  const ref = doc(db, 'senderProfiles', uid);
  const base = {
    senderName: clamp(input.senderName, FIELD_LIMITS.senderName) || 'Founder',
    senderTitle: clamp(input.senderTitle, FIELD_LIMITS.senderTitle),
    companyName: clamp(input.companyName, FIELD_LIMITS.companyName) || 'My Company',
    companyWebsite: clamp(input.companyWebsite, FIELD_LIMITS.companyWebsite),
    valueProposition: clamp(input.valueProposition, FIELD_LIMITS.valueProposition),
    socialProof: clamp(input.socialProof, FIELD_LIMITS.socialProof),
    calendarLink: clamp(input.calendarLink, FIELD_LIMITS.calendarLink),
    defaultTone: input.defaultTone,
    signature: clamp(input.signature, FIELD_LIMITS.signature),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existsAlready) {
      await updateDoc(ref, base);
    } else {
      await setDoc(ref, {
        ...base,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existsAlready ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function listCampaigns(uid: string): Promise<Campaign[]> {
  const path = 'campaigns';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Campaign, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCampaign(
  uid: string,
  input: {
    name: string;
    targetIcp: string;
    offerAngle: string;
    ctaGoal: string;
    tone: EmailTone;
    sequenceSteps: number;
  }
): Promise<string> {
  const id = makeDocId('camp');
  const path = `campaigns/${id}`;
  try {
    await setDoc(doc(db, 'campaigns', id), {
      ownerId: uid,
      name: clamp(input.name, FIELD_LIMITS.campaignName),
      targetIcp: clamp(input.targetIcp, FIELD_LIMITS.targetIcp),
      offerAngle: clamp(input.offerAngle, FIELD_LIMITS.offerAngle),
      ctaGoal: clamp(input.ctaGoal, FIELD_LIMITS.ctaGoal),
      tone: input.tone,
      sequenceSteps: Math.min(4, Math.max(1, Math.round(input.sequenceSteps))),
      status: 'active' as CampaignStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCampaignStrategy(
  campaignId: string,
  input: {
    name: string;
    targetIcp: string;
    offerAngle: string;
    ctaGoal: string;
    tone: EmailTone;
    sequenceSteps: number;
  }
): Promise<void> {
  const path = `campaigns/${campaignId}`;
  try {
    await updateDoc(doc(db, 'campaigns', campaignId), {
      name: clamp(input.name, FIELD_LIMITS.campaignName),
      targetIcp: clamp(input.targetIcp, FIELD_LIMITS.targetIcp),
      offerAngle: clamp(input.offerAngle, FIELD_LIMITS.offerAngle),
      ctaGoal: clamp(input.ctaGoal, FIELD_LIMITS.ctaGoal),
      tone: input.tone,
      sequenceSteps: Math.min(4, Math.max(1, Math.round(input.sequenceSteps))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCampaignStatus(
  campaignId: string,
  status: CampaignStatus
): Promise<void> {
  const path = `campaigns/${campaignId}`;
  try {
    await updateDoc(doc(db, 'campaigns', campaignId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCampaignCascade(uid: string, campaignId: string): Promise<void> {
  const path = `campaigns/${campaignId}`;
  try {
    const msgQ = query(
      collection(db, 'outreachMessages'),
      where('ownerId', '==', uid),
      where('campaignId', '==', campaignId),
      limit(200)
    );
    const leadQ = query(
      collection(db, 'leads'),
      where('ownerId', '==', uid),
      where('campaignId', '==', campaignId),
      limit(200)
    );
    const [msgSnap, leadSnap] = await Promise.all([getDocs(msgQ), getDocs(leadQ)]);

    const batch = writeBatch(db);
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    leadSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'campaigns', campaignId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listLeads(uid: string, campaignId?: string): Promise<Lead[]> {
  const path = 'leads';
  try {
    const constraints = [where('ownerId', '==', uid)];
    if (campaignId) {
      constraints.push(where('campaignId', '==', campaignId));
    }
    const q = query(collection(db, path), ...constraints, limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Lead, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createLead(
  uid: string,
  input: {
    campaignId: string;
    fullName: string;
    email: string;
    role?: string;
    company: string;
    website?: string;
    notes?: string;
  }
): Promise<string> {
  const cleanEmail = clamp(input.email, FIELD_LIMITS.email);
  if (!EMAIL_PATTERN.test(cleanEmail)) {
    throw new Error('Please enter a valid email address for the prospect.');
  }
  const id = makeDocId('lead');
  const path = `leads/${id}`;
  try {
    await setDoc(doc(db, 'leads', id), {
      ownerId: uid,
      campaignId: input.campaignId,
      fullName: clamp(input.fullName, FIELD_LIMITS.fullName),
      email: cleanEmail,
      role: clamp(input.role, FIELD_LIMITS.role),
      company: clamp(input.company, FIELD_LIMITS.company),
      website: clamp(input.website, FIELD_LIMITS.website),
      notes: clamp(input.notes, FIELD_LIMITS.notes),
      status: 'new' as LeadStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveLeadResearch(
  leadId: string,
  research: {
    summary: string;
    hooks: string[];
    sources: string[];
    nextStatus: 'researched' | 'drafted';
  }
): Promise<void> {
  const path = `leads/${leadId}`;
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      researchSummary: clamp(research.summary, FIELD_LIMITS.researchSummary),
      researchHooks: research.hooks
        .map((h) => clamp(h, 480))
        .filter(Boolean)
        .slice(0, FIELD_LIMITS.researchHooksMax),
      researchSources: research.sources
        .map((s) => clamp(s, 480))
        .filter(Boolean)
        .slice(0, FIELD_LIMITS.researchSourcesMax),
      status: research.nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLeadStatus(leadId: string, status: LeadStatus): Promise<void> {
  const path = `leads/${leadId}`;
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markLeadReplied(leadId: string, replySnippet: string): Promise<void> {
  const path = `leads/${leadId}`;
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      status: 'replied' as LeadStatus,
      replySnippet: clamp(replySnippet, FIELD_LIMITS.replySnippet),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLeadCascade(uid: string, leadId: string): Promise<void> {
  const path = `leads/${leadId}`;
  try {
    const msgQ = query(
      collection(db, 'outreachMessages'),
      where('ownerId', '==', uid),
      where('leadId', '==', leadId),
      limit(50)
    );
    const msgSnap = await getDocs(msgQ);
    const batch = writeBatch(db);
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'leads', leadId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listOutreachMessages(
  uid: string,
  campaignId?: string
): Promise<OutreachMessage[]> {
  const path = 'outreachMessages';
  try {
    const constraints = [where('ownerId', '==', uid)];
    if (campaignId) {
      constraints.push(where('campaignId', '==', campaignId));
    }
    const q = query(collection(db, path), ...constraints, limit(250));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OutreachMessage, 'id'>) }))
      .sort((a, b) => a.stepNumber - b.stepNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function replaceDraftSequenceForLead(
  uid: string,
  campaignId: string,
  leadId: string,
  steps: Array<{
    stepNumber: number;
    delayDays: number;
    subject: string;
    body: string;
    personalizationReason?: string;
  }>
): Promise<OutreachMessage[]> {
  const path = 'outreachMessages';
  try {
    const existingQ = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('leadId', '==', leadId),
      limit(20)
    );
    const existingSnap = await getDocs(existingQ);
    const batch = writeBatch(db);
    existingSnap.docs.forEach((d) => {
      const data = d.data() as OutreachMessage;
      if (data.status === 'draft' || data.status === 'gmail_draft') {
        batch.delete(d.ref);
      }
    });

    const created: OutreachMessage[] = [];
    for (const step of steps) {
      const id = makeDocId('msg');
      const docPayload = {
        ownerId: uid,
        campaignId,
        leadId,
        stepNumber: Math.min(4, Math.max(1, Math.round(step.stepNumber))),
        delayDays: Math.min(60, Math.max(0, Math.round(step.delayDays))),
        subject: clamp(step.subject, FIELD_LIMITS.subject) || 'Quick question',
        body: clamp(step.body, FIELD_LIMITS.body) || 'Hello,',
        personalizationReason: clamp(step.personalizationReason, FIELD_LIMITS.personalizationReason),
        status: 'draft' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, path, id), docPayload);
      created.push({
        id,
        ownerId: uid,
        campaignId,
        leadId,
        stepNumber: docPayload.stepNumber,
        delayDays: docPayload.delayDays,
        subject: docPayload.subject,
        body: docPayload.body,
        personalizationReason: docPayload.personalizationReason,
        status: 'draft',
      });
    }

    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateDraftMessage(
  messageId: string,
  updates: { subject: string; body: string; delayDays: number; personalizationReason?: string }
): Promise<void> {
  const path = `outreachMessages/${messageId}`;
  try {
    await updateDoc(doc(db, 'outreachMessages', messageId), {
      subject: clamp(updates.subject, FIELD_LIMITS.subject),
      body: clamp(updates.body, FIELD_LIMITS.body),
      delayDays: Math.min(60, Math.max(0, Math.round(updates.delayDays))),
      personalizationReason: clamp(updates.personalizationReason, FIELD_LIMITS.personalizationReason),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markMessageSavedAsGmailDraft(
  messageId: string,
  subject: string,
  body: string,
  gmailDraftId: string
): Promise<void> {
  const path = `outreachMessages/${messageId}`;
  try {
    await updateDoc(doc(db, 'outreachMessages', messageId), {
      subject: clamp(subject, FIELD_LIMITS.subject),
      body: clamp(body, FIELD_LIMITS.body),
      status: 'gmail_draft',
      gmailDraftId: clamp(gmailDraftId, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markMessageSent(
  messageId: string,
  subject: string,
  body: string,
  gmailMessageId: string,
  gmailThreadId: string
): Promise<void> {
  const path = `outreachMessages/${messageId}`;
  try {
    await updateDoc(doc(db, 'outreachMessages', messageId), {
      subject: clamp(subject, FIELD_LIMITS.subject),
      body: clamp(body, FIELD_LIMITS.body),
      status: 'sent',
      gmailMessageId: clamp(gmailMessageId, 200),
      gmailThreadId: clamp(gmailThreadId, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markMessageReplied(
  messageId: string,
  replySnippet: string
): Promise<void> {
  const path = `outreachMessages/${messageId}`;
  try {
    await updateDoc(doc(db, 'outreachMessages', messageId), {
      status: 'replied',
      replySnippet: clamp(replySnippet, FIELD_LIMITS.replySnippet),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedSampleCampaign(uid: string): Promise<string> {
  const userEmail = auth.currentUser?.email || '';
  const campaignId = await createCampaign(uid, {
    name: 'Orvixflo — AI Automation & ETL Pipeline Outreach',
    targetIcp:
      'Founders, COOs, and Heads of Ops/Engineering at growing startups and SMBs dealing with manual spreadsheet handoffs, disconnected CRM/ERP data, repetitive PDF/invoice processing, or messy BI reporting.',
    offerAngle:
      'We replace brittle manual ops and scattered spreadsheets with clean ETL data pipelines and practical AI workflows—fixed-scope builds shipped in 2–4 weeks where your team owns 100% of the code.',
    ctaGoal: 'Worth a quick 10-minute chat to see if any manual data workflows are worth automating?',
    tone: 'Founder-to-Founder',
    sequenceSteps: 3,
  });

  const sampleLeads = [
    {
      fullName: 'Rohan Mehta',
      email: userEmail || 'rohan@example.com',
      role: 'Co-Founder & COO',
      company: 'Shiprocket',
      website: 'https://www.shiprocket.in',
      notes: 'High-volume logistics ops; likely syncing order data, invoices, and multi-channel reports.',
    },
    {
      fullName: 'Ananya Sharma',
      email: userEmail || 'ananya@example.com',
      role: 'Head of Revenue Operations',
      company: 'Razorpay',
      website: 'https://razorpay.com',
      notes: 'Fast-moving B2B sales & merchant onboarding; cares about clean CRM lead enrichment.',
    },
    {
      fullName: 'Vikram Nair',
      email: userEmail || 'vikram@example.com',
      role: 'VP of Engineering',
      company: 'Zoho',
      website: 'https://www.zoho.com',
      notes: 'Deep engineering culture; respects pragmatic "simplest thing that works" architecture.',
    },
  ];

  for (const lead of sampleLeads) {
    await createLead(uid, { campaignId, ...lead });
  }

  return campaignId;
}
