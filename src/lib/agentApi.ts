import type { Campaign, DiscoveredCompany, Lead, SenderProfile } from '../types';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function researchLeadWithAi(params: {
  lead: Lead;
  campaign?: Campaign;
}): Promise<{ summary: string; hooks: string[]; sources: string[] }> {
  return postJson('/api/agent/research', {
    fullName: params.lead.fullName,
    role: params.lead.role,
    company: params.lead.company,
    website: params.lead.website,
    notes: params.lead.notes,
    targetIcp: params.campaign?.targetIcp,
    offerAngle: params.campaign?.offerAngle,
  });
}

export async function generateSequenceWithAi(params: {
  senderProfile: SenderProfile | null;
  campaign: Campaign;
  lead: Lead;
}): Promise<{
  steps: Array<{
    stepNumber: number;
    delayDays: number;
    subject: string;
    body: string;
    personalizationReason: string;
  }>;
}> {
  return postJson('/api/agent/generate-sequence', params);
}

export async function rewriteDraftWithAi(params: {
  subject: string;
  body: string;
  instruction: string;
  leadContext?: string;
}): Promise<{ subject: string; body: string }> {
  return postJson('/api/agent/rewrite', params);
}

export async function draftReplyWithAi(params: {
  originalSubject: string;
  originalBody: string;
  replySnippet: string;
  leadName: string;
  company: string;
  ctaGoal?: string;
  calendarLink?: string;
  senderName?: string;
}): Promise<{ subject: string; body: string }> {
  return postJson('/api/agent/draft-reply', params);
}

export async function discoverCompaniesWithAi(params: {
  icpQuery: string;
  count?: number;
}): Promise<{
  companies: DiscoveredCompany[];
  sources: Array<{ title: string; uri: string }>;
}> {
  return postJson('/api/agent/discover-companies', params);
}
