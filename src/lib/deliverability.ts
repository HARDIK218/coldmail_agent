/**
 * Deterministic cold email deliverability & Anti-AI-Slop copy diagnostics.
 */

const SPAM_PHRASES = [
  'act now',
  '100% free',
  'guaranteed',
  'no obligation',
  'risk-free',
  'risk free',
  'limited time',
  'buy now',
  'click here',
  'urgent',
  'winner',
  'double your',
  'cash bonus',
  'earn extra',
];

const AI_SLOP_PHRASES = [
  'hope this finds you well',
  'hope this email finds you well',
  'i came across your profile',
  'i was really impressed by',
  "in today's fast-paced",
  'delve',
  'leverage',
  'streamline',
  'supercharge',
  'unlock',
  'elevate',
  'seamlessly',
  'robust',
  'cutting-edge',
  'game-changer',
  'game changer',
  'synergy',
  'revolutionize',
  'revolutionary',
  'harness',
  'tailored solution',
  'end-to-end',
];

export interface DeliverabilityReport {
  wordCount: number;
  subjectWordCount: number;
  linkCount: number;
  spamMatches: string[];
  aiSlopMatches: string[];
  emDashCount: number;
  hasBulletList: boolean;
  hasUnfilledBrackets: boolean;
  hasExclamationInSubject: boolean;
  hasAllCapsSubject: boolean;
  issues: Array<{ severity: 'warning' | 'error'; message: string }>;
  isClean: boolean;
}

export function analyzeColdEmail(subject: string, body: string): DeliverabilityReport {
  const cleanSubject = subject.trim();
  const cleanBody = body.trim();
  const words = cleanBody ? cleanBody.split(/\s+/).filter(Boolean) : [];
  const subjectWords = cleanSubject ? cleanSubject.split(/\s+/).filter(Boolean) : [];

  const combinedLower = `${cleanSubject} ${cleanBody}`.toLowerCase();
  const spamMatches = SPAM_PHRASES.filter((phrase) => combinedLower.includes(phrase));
  const aiSlopMatches = AI_SLOP_PHRASES.filter((phrase) => combinedLower.includes(phrase));

  const emDashCount = (cleanBody.match(/—/g) ?? []).length;
  const hasBulletList = /^\s*[-*•]\s+/m.test(cleanBody);

  const urlRegex = /https?:\/\/[^\s)]+/gi;
  const linkCount = (cleanBody.match(urlRegex) ?? []).length;

  const hasUnfilledBrackets = /\[[A-Za-z0-9\s_-]{2,40}\]|\{\{[^}]+\}\}/.test(
    `${cleanSubject} ${cleanBody}`
  );
  const hasExclamationInSubject = cleanSubject.includes('!');
  const hasAllCapsSubject =
    cleanSubject.length >= 6 &&
    cleanSubject === cleanSubject.toUpperCase() &&
    /[A-Z]/.test(cleanSubject);

  const issues: Array<{ severity: 'warning' | 'error'; message: string }> = [];

  if (hasUnfilledBrackets) {
    issues.push({
      severity: 'error',
      message: 'Unfilled template placeholder detected (e.g. [Company] or {{name}}).',
    });
  }
  if (aiSlopMatches.length > 0) {
    issues.push({
      severity: 'warning',
      message: `AI-slop phrase detected: "${aiSlopMatches.slice(0, 3).join('", "')}". Rewrite in plain human language.`,
    });
  }
  if (emDashCount >= 2) {
    issues.push({
      severity: 'warning',
      message: `${emDashCount} em-dashes (—) found. Excessive em-dashes are a common tell of AI-generated emails.`,
    });
  }
  if (hasBulletList) {
    issues.push({
      severity: 'warning',
      message: 'Bullet list detected. Short plain paragraphs feel more like a 1:1 personal email.',
    });
  }
  if (spamMatches.length > 0) {
    issues.push({
      severity: 'warning',
      message: `Spam trigger detected: "${spamMatches.slice(0, 3).join('", "')}".`,
    });
  }
  if (words.length > 125) {
    issues.push({
      severity: 'warning',
      message: `Body is ${words.length} words. Keep first-touch personal emails under 100–115 words.`,
    });
  }
  if (subjectWords.length > 7) {
    issues.push({
      severity: 'warning',
      message: `Subject is ${subjectWords.length} words. Aim for 2–5 natural words.`,
    });
  }
  if (hasExclamationInSubject || hasAllCapsSubject) {
    issues.push({
      severity: 'warning',
      message: 'Avoid exclamation marks or ALL CAPS in subject lines.',
    });
  }
  if (linkCount > 1) {
    issues.push({
      severity: 'warning',
      message: `${linkCount} links found. Keep cold first-touch emails to 0–1 link to avoid spam filters.`,
    });
  }

  return {
    wordCount: words.length,
    subjectWordCount: subjectWords.length,
    linkCount,
    spamMatches,
    aiSlopMatches,
    emDashCount,
    hasBulletList,
    hasUnfilledBrackets,
    hasExclamationInSubject,
    hasAllCapsSubject,
    issues,
    isClean: issues.length === 0,
  };
}
