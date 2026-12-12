import type { EmailTone, SenderProfile } from '../types';

export const ORVIXFLO_PROFILE_DEFAULTS: Omit<
  SenderProfile,
  'ownerId' | 'createdAt' | 'updatedAt'
> = {
  senderName: 'Hardik Yadav',
  senderTitle: 'Founder',
  companyName: 'Orvixflo',
  companyWebsite: 'https://www.orvixflo.com/',
  valueProposition:
    'We build practical, production-grade AI automation, unified ETL data pipelines, automated document/invoice extraction, CRM lead routing, and RAG assistants. We pick the simplest architecture that reliably works—fixed-scope builds go live in 2–4 weeks and clients own 100% of the code.',
  socialProof:
    'Built by engineers and operators who have scaled B2B startups, with peer-reviewed LLM/RAG research and production stacks across Python, FastAPI, n8n, LangGraph, PostgreSQL/pgvector, Supabase, GCP, and AWS.',
  calendarLink: '',
  defaultTone: 'Founder-to-Founder' as EmailTone,
  signature: 'Best,\nHardik\nOrvixflo · https://www.orvixflo.com/',
};

export const ORVIXFLO_SAMPLE_CAMPAIGN = {
  name: 'Orvixflo — AI Automation & ETL Pipeline Outreach',
  targetIcp:
    'Founders, COOs, and Heads of Ops/Engineering at growing startups and SMBs dealing with manual spreadsheet handoffs, disconnected CRM/ERP data, repetitive PDF/invoice processing, or messy BI reporting.',
  offerAngle:
    'We replace brittle manual ops and scattered spreadsheets with clean ETL data pipelines and practical AI workflows—fixed-scope builds shipped in 2–4 weeks where your team owns 100% of the code.',
  ctaGoal: 'Worth a quick 10-minute chat to see if any of your manual data workflows are worth automating?',
  tone: 'Founder-to-Founder' as EmailTone,
  sequenceSteps: 3,
};
