import React, { useState, useEffect } from 'react';
import { Check, Mail } from 'lucide-react';
import { EMAIL_TONES, FIELD_LIMITS, type EmailTone, type SenderProfile } from '../types';
import { ORVIXFLO_PROFILE_DEFAULTS } from '../lib/orvixfloDefaults';
import { COMPANY_GMAIL } from '../lib/firebase';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SenderProfileViewProps {
  profile: SenderProfile | null;
  userDisplayName: string;
  userEmail: string;
  connectedGmailEmail: string | null;
  connectingGmail: boolean;
  onConnectCompanyGmail: (loginHint?: string) => void;
  onSave: (input: Omit<SenderProfile, 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
}

export const SenderProfileView: React.FC<SenderProfileViewProps> = ({
  profile,
  userDisplayName,
  userEmail,
  connectedGmailEmail,
  connectingGmail,
  onConnectCompanyGmail,
  onSave,
}) => {
  const [senderName, setSenderName] = useState(
    profile?.senderName || userDisplayName || ORVIXFLO_PROFILE_DEFAULTS.senderName
  );
  const [senderTitle, setSenderTitle] = useState(
    profile?.senderTitle ?? ORVIXFLO_PROFILE_DEFAULTS.senderTitle ?? ''
  );
  const [companyName, setCompanyName] = useState(
    profile?.companyName || ORVIXFLO_PROFILE_DEFAULTS.companyName
  );
  const [companyWebsite, setCompanyWebsite] = useState(
    profile?.companyWebsite ?? ORVIXFLO_PROFILE_DEFAULTS.companyWebsite ?? ''
  );
  const [valueProposition, setValueProposition] = useState(
    profile?.valueProposition ?? ORVIXFLO_PROFILE_DEFAULTS.valueProposition ?? ''
  );
  const [socialProof, setSocialProof] = useState(
    profile?.socialProof ?? ORVIXFLO_PROFILE_DEFAULTS.socialProof ?? ''
  );
  const [calendarLink, setCalendarLink] = useState(
    profile?.calendarLink ?? ORVIXFLO_PROFILE_DEFAULTS.calendarLink ?? ''
  );
  const [defaultTone, setDefaultTone] = useState<EmailTone>(
    profile?.defaultTone || ORVIXFLO_PROFILE_DEFAULTS.defaultTone
  );
  const [signature, setSignature] = useState(
    profile?.signature ?? ORVIXFLO_PROFILE_DEFAULTS.signature ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setSenderName(profile.senderName);
      setSenderTitle(profile.senderTitle || '');
      setCompanyName(profile.companyName);
      setCompanyWebsite(profile.companyWebsite || '');
      setValueProposition(profile.valueProposition || '');
      setSocialProof(profile.socialProof || '');
      setCalendarLink(profile.calendarLink || '');
      setDefaultTone(profile.defaultTone);
      setSignature(profile.signature || '');
    }
  }, [profile]);

  const applyOrvixfloDefaults = () => {
    setSenderName(userDisplayName || ORVIXFLO_PROFILE_DEFAULTS.senderName);
    setSenderTitle(ORVIXFLO_PROFILE_DEFAULTS.senderTitle || '');
    setCompanyName(ORVIXFLO_PROFILE_DEFAULTS.companyName);
    setCompanyWebsite(ORVIXFLO_PROFILE_DEFAULTS.companyWebsite || '');
    setValueProposition(ORVIXFLO_PROFILE_DEFAULTS.valueProposition || '');
    setSocialProof(ORVIXFLO_PROFILE_DEFAULTS.socialProof || '');
    setDefaultTone(ORVIXFLO_PROFILE_DEFAULTS.defaultTone);
    setSignature(ORVIXFLO_PROFILE_DEFAULTS.signature || '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderName.trim() || !companyName.trim()) {
      setError('Your name and company name are required.');
      return;
    }
    setSaving(true);
    setError(null);
    setSavedBanner(false);
    try {
      await onSave({
        senderName: senderName.trim(),
        senderTitle: senderTitle.trim(),
        companyName: companyName.trim(),
        companyWebsite: companyWebsite.trim(),
        valueProposition: valueProposition.trim(),
        socialProof: socialProof.trim(),
        calendarLink: calendarLink.trim(),
        defaultTone,
        signature: signature.trim(),
      });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save sender profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
            Agent Identity &amp; Offer Profile
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pre-configured with Orvixflo&apos;s positioning from orvixflo.com. Workspace login:{' '}
            <span className="font-mono text-slate-800">{userEmail}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={applyOrvixfloDefaults}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Load Orvixflo Defaults
        </button>
      </div>

      {/* Company Gmail Sending Connection */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <Mail className="h-5 w-5 text-blue-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">Company Gmail Sending Account</p>
            {connectedGmailEmail ? (
              <p className="mt-0.5 text-xs text-slate-600">
                Currently sending &amp; drafting via{' '}
                <span
                  className={`font-mono font-medium ${
                    connectedGmailEmail.toLowerCase() === COMPANY_GMAIL
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {connectedGmailEmail}
                </span>
                {connectedGmailEmail.toLowerCase() !== COMPANY_GMAIL
                  ? ` — connect ${COMPANY_GMAIL} to send from Orvixflo's company inbox without switching your workspace.`
                  : ' (verified company inbox).'}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-600">
                No Gmail account connected for this session. Connect{' '}
                <span className="font-mono text-slate-800">{COMPANY_GMAIL}</span> to send cold
                emails directly from Orvixflo&apos;s inbox.
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {connectedGmailEmail?.toLowerCase() !== COMPANY_GMAIL ? (
            <GoogleSignInButton
              onClick={() => onConnectCompanyGmail(COMPANY_GMAIL)}
              disabled={connectingGmail}
              label={
                connectingGmail ? 'Connecting…' : `Connect ${COMPANY_GMAIL}`
              }
              compact
            />
          ) : (
            <button
              type="button"
              onClick={() => onConnectCompanyGmail('')}
              disabled={connectingGmail}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Switch Gmail Account
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {savedBanner && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <Check className="h-4 w-4 shrink-0" />
            <span>Sender profile saved to Firestore.</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="prof-name">
              Your Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              maxLength={FIELD_LIMITS.senderName}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="e.g. Hardik Yadav"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="prof-title">
              Your Role / Title
            </label>
            <input
              id="prof-title"
              type="text"
              maxLength={FIELD_LIMITS.senderTitle}
              value={senderTitle}
              onChange={(e) => setSenderTitle(e.target.value)}
              placeholder="e.g. Founder & CEO"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="prof-company">
              Company Name
            </label>
            <input
              id="prof-company"
              type="text"
              required
              maxLength={FIELD_LIMITS.companyName}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. ScaleGrid Labs"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="prof-web">
              Company Website
            </label>
            <input
              id="prof-web"
              type="text"
              maxLength={FIELD_LIMITS.companyWebsite}
              value={companyWebsite}
              onChange={(e) => setCompanyWebsite(e.target.value)}
              placeholder="https://yourcompany.com"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700" htmlFor="prof-vp">
            Core Value Proposition
          </label>
          <textarea
            id="prof-vp"
            rows={3}
            maxLength={FIELD_LIMITS.valueProposition}
            value={valueProposition}
            onChange={(e) => setValueProposition(e.target.value)}
            placeholder="Describe clearly what your product or service does and the exact bottleneck it removes for buyers."
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700" htmlFor="prof-proof">
            Social Proof &amp; Customer Results
          </label>
          <textarea
            id="prof-proof"
            rows={2}
            maxLength={FIELD_LIMITS.socialProof}
            value={socialProof}
            onChange={(e) => setSocialProof(e.target.value)}
            placeholder="e.g. Helped 18 Series A–B engineering teams cut AWS spend by 32% in 14 days."
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="prof-cal">
              Calendar Booking Link (optional)
            </label>
            <input
              id="prof-cal"
              type="text"
              maxLength={FIELD_LIMITS.calendarLink}
              value={calendarLink}
              onChange={(e) => setCalendarLink(e.target.value)}
              placeholder="https://cal.com/yourname/15min"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="prof-tone">
              Default Writing Tone
            </label>
            <select
              id="prof-tone"
              value={defaultTone}
              onChange={(e) => setDefaultTone(e.target.value as EmailTone)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {EMAIL_TONES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700" htmlFor="prof-sig">
            Email Signature
          </label>
          <textarea
            id="prof-sig"
            rows={3}
            maxLength={FIELD_LIMITS.signature}
            value={signature}
            onChange={(e) => setSignature(e.target.value)}
            placeholder={'Best,\nHardik Yadav\nFounder, ScaleGrid Labs'}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {saving ? 'Saving Profile…' : 'Save Agent Profile'}
          </button>
        </div>
      </form>
    </div>
  );
};
