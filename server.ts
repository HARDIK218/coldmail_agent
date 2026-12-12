import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleApiError(res: express.Response, err: unknown, fallbackMsg: string) {
  console.error('[AI Agent Error]:', err);
  const message = err instanceof Error ? err.message : fallbackMsg;
  const status =
    message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')
      ? 403
      : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
        ? 429
        : 500;
  return res.status(status).json({ error: message || fallbackMsg });
}

function sanitizeInput(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Live Business Model Audit & Orvixflo Opportunity Analysis (Google Search Grounding)
  app.post('/api/agent/research', async (req, res) => {
    try {
      const fullName = sanitizeInput(req.body?.fullName, 140);
      const role = sanitizeInput(req.body?.role, 140);
      const company = sanitizeInput(req.body?.company, 140);
      const website = sanitizeInput(req.body?.website, 300);
      const notes = sanitizeInput(req.body?.notes, 1200);
      const targetIcp = sanitizeInput(req.body?.targetIcp, 1200);
      const offerAngle = sanitizeInput(req.body?.offerAngle, 1600);

      if (!company || !fullName) {
        return res.status(400).json({ error: 'Prospect name and company are required for research.' });
      }

      const ai = getAiClient();
      const prompt = [
        `You are a senior solutions architect at Orvixflo (https://www.orvixflo.com/, a Delhi NCR AI automation & data engineering team).`,
        `Orvixflo builds practical, production-grade AI workflows, unified ETL data pipelines, OCR/vision document & invoice extraction (into Tally/ERP/CRM), CRM lead enrichment & routing, and guardrailed WhatsApp/Slack/web RAG assistants. Fixed-scope builds ship in 2-4 weeks and clients own 100% of the code.`,
        '',
        `Audit this potential client's business model via live Google Search so our founder can see exactly where Orvixflo can improve/help them and make a genuine personal connection:`,
        `Decision Maker: ${fullName}${role ? ` (${role})` : ''}`,
        `Company: ${company}${website ? ` (Website: ${website})` : ''}`,
        notes ? `Client Sheet Data (Industry, Location, Proposed Automation, Notes): ${notes}` : '',
        targetIcp ? `Campaign ICP context: ${targetIcp}` : '',
        offerAngle ? `Campaign offer angle: ${offerAngle}` : '',
        '',
        `Use Google Search to check ${company}${website ? ` (${website})` : ''}: understand how their business model actually works (who their customers are, what products/services or verticals they run, regulatory/portal/support/fulfillment touchpoints, and any recent news or specific offerings on their site).`,
        `Then diagnose the highest-ROI operational bottleneck in their business model where Orvixflo can practically help them (validate and sharpen the sheet's Automation to Pitch if present, or highlight an even sharper workflow improvement grounded in their real business).`,
        '',
        `Format your response with EXACTLY these three sections and nothing else:`,
        '',
        `BUSINESS_MODEL:`,
        `Write 2-3 clear, factual sentences explaining how ${company} makes money, who they serve, and where operational complexity or manual work actually happens in their day-to-day workflow.`,
        '',
        `ORVIXFLO_OPPORTUNITY:`,
        `Write 2-3 specific, practical sentences explaining where Orvixflo can improve or help ${company} (name the exact bottleneck and the simplest 2-4 week automation, OCR/ETL pipeline, CRM sync, or WhatsApp/RAG workflow that directly saves team hours or captures lost revenue).`,
        '',
        `HOOKS:`,
        `- Hook 1 (a genuine 1:1 personal touch grounded in ${company}'s specific offering, ${fullName}'s role, or local Delhi NCR context — zero generic flattery)`,
        `- Hook 2 (a sharp operational insight showing you actually understood their business model and daily friction)`,
        `- Hook 3 (a concrete, low-friction Orvixflo improvement idea or peer question tailored specifically to ${company})`,
        `Keep everything grounded in real search findings and the client sheet. Never invent fake metrics, fake press mentions, or sycophantic compliments.`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();

      let businessModel = '';
      let opportunity = '';
      const hooks: string[] = [];

      const bmMatch = rawText.match(/BUSINESS_MODEL:\s*([\s\S]*?)(?=ORVIXFLO_OPPORTUNITY:|HOOKS:|$)/i);
      if (bmMatch && bmMatch[1]) {
        businessModel = bmMatch[1].trim();
      }

      const oppMatch = rawText.match(/ORVIXFLO_OPPORTUNITY:\s*([\s\S]*?)(?=HOOKS:|$)/i);
      if (oppMatch && oppMatch[1]) {
        opportunity = oppMatch[1].trim();
      }

      const summary =
        businessModel || opportunity
          ? [
              businessModel ? `Business Model:\n${businessModel}` : '',
              opportunity ? `Where Orvixflo Can Help:\n${opportunity}` : '',
            ]
              .filter(Boolean)
              .join('\n\n')
          : rawText;

      const hooksMatch = rawText.match(/HOOKS:\s*([\s\S]*)$/i);
      if (hooksMatch && hooksMatch[1]) {
        const lines = hooksMatch[1]
          .split('\n')
          .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
          .filter((l) => l.length > 8);
        hooks.push(...lines.slice(0, 6));
      }

      // Extract verified sources from Google Search grounding chunks
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seenUrls = new Set<string>();
      const sources: string[] = [];
      for (const chunk of chunks) {
        const web = (chunk as { web?: { uri?: string; title?: string } }).web;
        if (web?.uri && !seenUrls.has(web.uri)) {
          seenUrls.add(web.uri);
          const title = (web.title || web.uri).replace(/\|/g, '-').slice(0, 140);
          sources.push(`${title} | ${web.uri}`.slice(0, 480));
          if (sources.length >= 8) break;
        }
      }

      return res.json({
        summary: summary.slice(0, 3400),
        hooks: hooks.map((h) => h.slice(0, 480)),
        sources,
      });
    } catch (err) {
      return handleApiError(res, err, 'Failed to audit prospect business model.');
    }
  });

  // 2. Generate Personalized Multi-Step Cold Email Sequence (Anti-AI-Slop Human Style)
  app.post('/api/agent/generate-sequence', async (req, res) => {
    try {
      const sender = req.body?.senderProfile ?? {};
      const campaign = req.body?.campaign ?? {};
      const lead = req.body?.lead ?? {};

      const stepCount = Math.min(4, Math.max(1, Number(campaign.sequenceSteps) || 3));

      if (!lead.fullName || !lead.company) {
        return res.status(400).json({ error: 'Lead name and company are required.' });
      }

      const senderName = sanitizeInput(sender.senderName, 120) || 'Hardik';
      const senderTitle = sanitizeInput(sender.senderTitle, 120) || 'Founder';
      const companyName = sanitizeInput(sender.companyName, 120) || 'Orvixflo';
      const companyWebsite = sanitizeInput(sender.companyWebsite, 300) || 'https://www.orvixflo.com/';
      const valueProp =
        sanitizeInput(sender.valueProposition, 2000) ||
        'We build practical, production-grade AI automation, unified ETL data pipelines, automated document/invoice extraction, CRM lead routing, and RAG assistants. We pick the simplest architecture that reliably works—fixed-scope builds go live in 2–4 weeks and clients own 100% of the code.';
      const socialProof =
        sanitizeInput(sender.socialProof, 1200) ||
        'Delhi NCR-based engineering team working across Python, FastAPI, n8n, LangGraph, PostgreSQL/pgvector, GCP, and AWS.';

      const ai = getAiClient();
      const systemInstruction = [
        'You write 1-to-1 cold emails as a thoughtful founder and engineer writing directly from your own inbox.',
        'Your #1 job is to create a genuine personal connection grounded in their actual business model so the email NEVER reads like AI slop or an automated blast.',
        '',
        'STRICT ANTI-AI-SLOP RULES (NEVER VIOLATE):',
        '- BANNED OPENERS: Never write "I hope this finds you well", "I came across your profile", "I was really impressed by", "Congratulations on", "Reaching out because", "In today\'s fast-paced", or "As a fellow".',
        '- BANNED AI BUZZWORDS: Never use "delve", "leverage", "streamline", "supercharge", "unlock", "elevate", "transform", "seamlessly", "robust", "cutting-edge", "game-changer", "synergy", "revolutionize", "harness", "tailored solution", "end-to-end", or "optimize your workflow".',
        '- BANNED FORMATTING TELLS: Do NOT use em-dashes (—). Do NOT use bullet point lists inside cold emails. Do NOT use exclamation marks in subject lines. Do NOT sound like a marketing brochure.',
        '',
        'HOW TO SOUND GENUINELY HUMAN & PERSONAL:',
        '- Write like a real founder typing a quick, thoughtful note in 60 seconds: plain everyday words, contractions ("we\'ve", "don\'t", "it\'s"), short 1-2 sentence paragraphs.',
        '- Greeting rule: Use the person\'s first name ("Hi Abhishek,") if it\'s a real person. If the contact is a team (e.g. "Business Development Team"), greet them naturally ("Hi team at Infinite Technologies,").',
        '- Personal touch: Open with a grounded observation about their actual business model, a specific service/product line from their website, or a natural local peer nod if they are in Delhi NCR (Gurgaon, Noida, Greater Noida, Ghaziabad, New Delhi) since Orvixflo is also based in Delhi NCR.',
        '- Pitch ONE concrete, practical workflow improvement tailored to their business model (e.g., PAN/GST mismatch OCR before CPCB filing, TallyPrime LR/POD extraction, 60-sec WhatsApp site-visit qualification, or sale-day WhatsApp order support)—never list a generic menu of services.',
        '- Mention Orvixflo\'s practical edge lightly and naturally when relevant (e.g., fixed-scope 2-4 week build, you own the code, simplest setup that works).',
        '- Keep Step 1 between 60 and 95 words total. Keep follow-ups between 35 and 65 words.',
        '- Subject lines: 2 to 5 plain lowercase or natural words specific to their workflow (e.g., "quick thought on CPCB filings" or "WhatsApp leads at Silverdome"), never salesy.',
        '- End with a zero-pressure, human question rather than pushing a calendar link in Step 1.',
        '- Never leave placeholder brackets like [Your Name] or [Company]; always use real values.',
      ].join('\n');

      const prompt = [
        `Write a ${stepCount}-step human cold email sequence for this specific client.`,
        '',
        'SENDER CONTEXT:',
        `Name: ${senderName} (${senderTitle})`,
        `Company: ${companyName} (${companyWebsite})`,
        `What we actually do: ${valueProp}`,
        `Credibility: ${socialProof}`,
        sender.calendarLink ? `Calendar link (only mention in later follow-up if natural): ${sanitizeInput(sender.calendarLink, 300)}` : '',
        sender.signature ? `Signature:\n${sanitizeInput(sender.signature, 600)}` : `Sign off simply as:\n${senderName}\n${companyName}`,
        '',
        'CAMPAIGN STRATEGY:',
        `Campaign Name: ${sanitizeInput(campaign.name, 140)}`,
        `Target ICP: ${sanitizeInput(campaign.targetIcp, 1200)}`,
        `Offer Angle: ${sanitizeInput(campaign.offerAngle, 1600)}`,
        `Goal / Soft CTA: ${sanitizeInput(campaign.ctaGoal, 300)}`,
        `Tone: ${sanitizeInput(campaign.tone, 60) || 'Founder-to-Founder'}`,
        '',
        'CLIENT DETAILS & BUSINESS MODEL AUDIT (USE THIS TO MAKE A REAL PERSONAL CONNECTION):',
        `Full Name: ${sanitizeInput(lead.fullName, 140)}`,
        lead.role ? `Role: ${sanitizeInput(lead.role, 140)}` : '',
        `Company: ${sanitizeInput(lead.company, 140)}`,
        lead.website ? `Website: ${sanitizeInput(lead.website, 300)}` : '',
        lead.notes ? `Client Sheet Info (Tier, Industry, Location, Automation to Pitch, Notes): ${sanitizeInput(lead.notes, 1200)}` : '',
        lead.researchSummary ? `Business Model Audit & Where Orvixflo Can Help:\n${sanitizeInput(lead.researchSummary, 3500)}` : '',
        Array.isArray(lead.researchHooks) && lead.researchHooks.length > 0
          ? `Personal Touch & Improvement Angles:\n${lead.researchHooks.map((h: string) => `- ${sanitizeInput(h, 480)}`).join('\n')}`
          : '',
        '',
        `Cadence timing: Step 1 delayDays=0, Step 2 delayDays=3, Step 3 delayDays=7, Step 4 delayDays=14.`,
        'Follow-up rules: Step 2 should share one quick practical thought or concrete workflow sketch relevant to their business model (never "just bumping this"). Step 3 should be a short, respectful close-the-loop note (even offering to grab coffee in Delhi NCR if they are local).',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    stepNumber: { type: Type.INTEGER },
                    delayDays: { type: Type.INTEGER },
                    subject: { type: Type.STRING },
                    body: { type: Type.STRING },
                    personalizationReason: {
                      type: Type.STRING,
                      description:
                        'One concise sentence explaining the business-model insight and personal touch used in this email.',
                    },
                  },
                  required: ['stepNumber', 'delayDays', 'subject', 'body', 'personalizationReason'],
                },
              },
            },
            required: ['steps'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{"steps":[]}').trim()) as {
        steps?: Array<{
          stepNumber: number;
          delayDays: number;
          subject: string;
          body: string;
          personalizationReason: string;
        }>;
      };

      const steps = (parsed.steps ?? []).slice(0, stepCount).map((s, idx) => ({
        stepNumber: idx + 1,
        delayDays: idx === 0 ? 0 : Math.min(60, Math.max(1, Number(s.delayDays) || idx * 3)),
        subject: sanitizeInput(s.subject, 240) || `quick question for ${lead.company}`,
        body: sanitizeInput(s.body, 6000) || '',
        personalizationReason: sanitizeInput(s.personalizationReason, 600) || '',
      }));

      return res.json({ steps });
    } catch (err) {
      return handleApiError(res, err, 'Failed to generate cold email sequence.');
    }
  });

  // 3. Refine / Rewrite an Email Draft
  app.post('/api/agent/rewrite', async (req, res) => {
    try {
      const subject = sanitizeInput(req.body?.subject, 240);
      const body = sanitizeInput(req.body?.body, 6000);
      const instruction = sanitizeInput(req.body?.instruction, 500);
      const leadContext = sanitizeInput(req.body?.leadContext, 1000);

      if (!body || !instruction) {
        return res.status(400).json({ error: 'Draft body and rewrite instruction are required.' });
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [
          `Rewrite this cold email following the instruction: "${instruction}".`,
          leadContext ? `Prospect context: ${leadContext}` : '',
          `Current Subject: ${subject}`,
          `Current Body:\n${body}`,
          'Hard rules: Remove all AI-slop clichés (no em-dashes "—", no "delve/leverage/streamline/supercharge/seamlessly/robust", no bullet lists, no fake flattery). Make it read like a genuine 1:1 founder email.',
        ]
          .filter(Boolean)
          .join('\n\n'),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              body: { type: Type.STRING },
            },
            required: ['subject', 'body'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as { subject?: string; body?: string };
      return res.json({
        subject: sanitizeInput(parsed.subject, 240) || subject,
        body: sanitizeInput(parsed.body, 6000) || body,
      });
    } catch (err) {
      return handleApiError(res, err, 'Failed to rewrite email draft.');
    }
  });

  // 4. Draft a Reply to a Prospect Response
  app.post('/api/agent/draft-reply', async (req, res) => {
    try {
      const originalSubject = sanitizeInput(req.body?.originalSubject, 240);
      const originalBody = sanitizeInput(req.body?.originalBody, 3000);
      const replySnippet = sanitizeInput(req.body?.replySnippet, 1500);
      const leadName = sanitizeInput(req.body?.leadName, 140);
      const company = sanitizeInput(req.body?.company, 140);
      const ctaGoal = sanitizeInput(req.body?.ctaGoal, 300);
      const calendarLink = sanitizeInput(req.body?.calendarLink, 300);
      const senderName = sanitizeInput(req.body?.senderName, 120);

      if (!replySnippet) {
        return res.status(400).json({ error: 'Prospect reply text is required.' });
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [
          `A prospect replied to our cold email. Draft a helpful, concise, non-pushy reply that moves the conversation forward.`,
          `Prospect: ${leadName} at ${company}`,
          `Our original subject: ${originalSubject}`,
          `Our original email:\n${originalBody}`,
          `Prospect's reply:\n${replySnippet}`,
          ctaGoal ? `Desired next step: ${ctaGoal}` : '',
          calendarLink ? `Calendar link (use if they expressed interest): ${calendarLink}` : '',
          senderName ? `Sign off as: ${senderName}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              body: { type: Type.STRING },
            },
            required: ['subject', 'body'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as { subject?: string; body?: string };
      return res.json({
        subject:
          sanitizeInput(parsed.subject, 240) ||
          (originalSubject.toLowerCase().startsWith('re:') ? originalSubject : `Re: ${originalSubject}`),
        body: sanitizeInput(parsed.body, 6000) || '',
      });
    } catch (err) {
      return handleApiError(res, err, 'Failed to draft reply.');
    }
  });

  // 5. AI Company & Target Discovery (Google Search Grounding)
  app.post('/api/agent/discover-companies', async (req, res) => {
    try {
      const icpQuery = sanitizeInput(req.body?.icpQuery, 800);
      const count = Math.min(8, Math.max(3, Number(req.body?.count) || 5));

      if (!icpQuery) {
        return res.status(400).json({ error: 'Describe your target customer profile to search for companies.' });
      }

      const ai = getAiClient();
      const prompt = [
        `Find ${count} real, active companies matching this B2B ideal customer profile: "${icpQuery}".`,
        `Use Google Search to verify each company actually exists and find a real recent signal (product launch, hiring, funding, expansion).`,
        `Return each company on its own block in this exact format:`,
        `COMPANY: <Company Name>`,
        `WEBSITE: <https://domain.com>`,
        `TARGET_ROLE: <Recommended buyer title, e.g. VP of Engineering>`,
        `WHY: <One concise sentence explaining why they fit and a real outreach trigger>`,
        `---`,
        `Do not fabricate personal email addresses.`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();
      const blocks = rawText
        .split(/---+/)
        .map((b) => b.trim())
        .filter(Boolean);

      const companies: Array<{
        company: string;
        website: string;
        targetRole: string;
        reason: string;
      }> = [];

      for (const block of blocks) {
        const companyMatch = block.match(/COMPANY:\s*(.+)/i);
        const websiteMatch = block.match(/WEBSITE:\s*(.+)/i);
        const roleMatch = block.match(/TARGET_ROLE:\s*(.+)/i);
        const whyMatch = block.match(/WHY:\s*([\s\S]+)/i);
        if (companyMatch && companyMatch[1]) {
          companies.push({
            company: companyMatch[1].trim().slice(0, 140),
            website: (websiteMatch?.[1] ?? '').trim().replace(/[<>]/g, '').slice(0, 300),
            targetRole: (roleMatch?.[1] ?? 'Head of Growth').trim().slice(0, 140),
            reason: (whyMatch?.[1] ?? '').trim().replace(/\n+/g, ' ').slice(0, 600),
          });
        }
      }

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seenUrls = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      for (const chunk of chunks) {
        const web = (chunk as { web?: { uri?: string; title?: string } }).web;
        if (web?.uri && !seenUrls.has(web.uri)) {
          seenUrls.add(web.uri);
          sources.push({ title: web.title || web.uri, uri: web.uri });
          if (sources.length >= 8) break;
        }
      }

      return res.json({ companies: companies.slice(0, count), sources });
    } catch (err) {
      return handleApiError(res, err, 'Failed to discover target companies.');
    }
  });

  // Vite middleware in development; static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence server running on http://localhost:${PORT}`);
  });
}

startServer();
