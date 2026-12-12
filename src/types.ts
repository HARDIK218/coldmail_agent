import type { Timestamp } from 'firebase/firestore';

export type EmailTone =
  | 'Direct & Concise'
  | 'Consultative'
  | 'Founder-to-Founder'
  | 'Warm & Casual';

export const EMAIL_TONES: EmailTone[] = [
  'Direct & Concise',
  'Consultative',
  'Founder-to-Founder',
  'Warm & Casual',
];

export type CampaignStatus = 'active' | 'paused' | 'archived';

export type LeadStatus =
  | 'new'
  | 'researched'
  | 'drafted'
  | 'sent'
  | 'replied'
  | 'do_not_contact';

export type MessageStatus = 'draft' | 'gmail_draft' | 'sent' | 'replied';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  senderName: 120,
  senderTitle: 120,
  companyName: 120,
  companyWebsite: 300,
  valueProposition: 2000,
  socialProof: 1200,
  calendarLink: 300,
  signature: 600,
  campaignName: 140,
  targetIcp: 1200,
  offerAngle: 1600,
  ctaGoal: 300,
  fullName: 140,
  email: 254,
  role: 140,
  company: 140,
  website: 300,
  notes: 1200,
  researchSummary: 3500,
  researchHooksMax: 6,
  researchSourcesMax: 8,
  subject: 240,
  body: 6000,
  personalizationReason: 600,
  replySnippet: 1500,
} as const;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SenderProfile {
  ownerId: string;
  senderName: string;
  senderTitle?: string;
  companyName: string;
  companyWebsite?: string;
  valueProposition?: string;
  socialProof?: string;
  calendarLink?: string;
  defaultTone: EmailTone;
  signature?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Campaign {
  id: string;
  ownerId: string;
  name: string;
  targetIcp: string;
  offerAngle: string;
  ctaGoal: string;
  tone: EmailTone;
  sequenceSteps: number;
  status: CampaignStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Lead {
  id: string;
  ownerId: string;
  campaignId: string;
  fullName: string;
  email: string;
  role?: string;
  company: string;
  website?: string;
  notes?: string;
  researchSummary?: string;
  researchHooks?: string[];
  researchSources?: string[];
  status: LeadStatus;
  replySnippet?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OutreachMessage {
  id: string;
  ownerId: string;
  campaignId: string;
  leadId: string;
  stepNumber: number;
  delayDays: number;
  subject: string;
  body: string;
  personalizationReason?: string;
  status: MessageStatus;
  gmailDraftId?: string;
  gmailMessageId?: string;
  gmailThreadId?: string;
  replySnippet?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DiscoveredCompany {
  company: string;
  website: string;
  targetRole: string;
  reason: string;
}
