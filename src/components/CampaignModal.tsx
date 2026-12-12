import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { EMAIL_TONES, FIELD_LIMITS, type Campaign, type EmailTone } from '../types';

interface CampaignModalProps {
  open: boolean;
  editingCampaign?: Campaign | null;
  defaultTone: EmailTone;
  onSave: (data: {
    name: string;
    targetIcp: string;
    offerAngle: string;
    ctaGoal: string;
    tone: EmailTone;
    sequenceSteps: number;
  }) => Promise<void>;
  onClose: () => void;
}

export const CampaignModal: React.FC<CampaignModalProps> = ({
  open,
  editingCampaign,
  defaultTone,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [targetIcp, setTargetIcp] = useState('');
  const [offerAngle, setOfferAngle] = useState('');
  const [ctaGoal, setCtaGoal] = useState('');
  const [tone, setTone] = useState<EmailTone>(defaultTone);
  const [sequenceSteps, setSequenceSteps] = useState(3);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (editingCampaign) {
        setName(editingCampaign.name);
        setTargetIcp(editingCampaign.targetIcp);
        setOfferAngle(editingCampaign.offerAngle);
        setCtaGoal(editingCampaign.ctaGoal);
        setTone(editingCampaign.tone);
        setSequenceSteps(editingCampaign.sequenceSteps);
      } else {
        setName('');
        setTargetIcp('');
        setOfferAngle('');
        setCtaGoal('Open to a quick 15-minute intro next week?');
        setTone(defaultTone);
        setSequenceSteps(3);
      }
      setError(null);
    }
  }, [open, editingCampaign, defaultTone]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !targetIcp.trim() || !offerAngle.trim() || !ctaGoal.trim()) {
      setError('Please complete all required campaign fields.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: name.trim(),
        targetIcp: targetIcp.trim(),
        offerAngle: offerAngle.trim(),
        ctaGoal: ctaGoal.trim(),
        tone,
        sequenceSteps,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save campaign.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="campaign-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="campaign-modal-title" className="text-base font-semibold text-slate-900">
            {editingCampaign ? 'Edit Campaign Strategy' : 'New Outreach Campaign'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="camp-name">
              Campaign Name
            </label>
            <input
              id="camp-name"
              type="text"
              required
              maxLength={FIELD_LIMITS.campaignName}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Series B SaaS Founders — Pipeline Automation"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="camp-icp">
              Target Audience / ICP
            </label>
            <textarea
              id="camp-icp"
              required
              rows={2}
              maxLength={FIELD_LIMITS.targetIcp}
              value={targetIcp}
              onChange={(e) => setTargetIcp(e.target.value)}
              placeholder="Who are we emailing? e.g. VP of Sales & Founders at 20–150 person B2B SaaS companies"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="camp-offer">
              Offer Angle &amp; Value Proposition
            </label>
            <textarea
              id="camp-offer"
              required
              rows={3}
              maxLength={FIELD_LIMITS.offerAngle}
              value={offerAngle}
              onChange={(e) => setOfferAngle(e.target.value)}
              placeholder="What concrete problem do we solve and what measurable outcome can we share?"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="camp-cta">
              Call to Action Goal
            </label>
            <input
              id="camp-cta"
              type="text"
              required
              maxLength={FIELD_LIMITS.ctaGoal}
              value={ctaGoal}
              onChange={(e) => setCtaGoal(e.target.value)}
              placeholder="e.g. Open to a 12-minute demo next Tuesday?"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700" htmlFor="camp-tone">
                Writing Tone
              </label>
              <select
                id="camp-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value as EmailTone)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {EMAIL_TONES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700" htmlFor="camp-steps">
                Sequence Length
              </label>
              <select
                id="camp-steps"
                value={sequenceSteps}
                onChange={(e) => setSequenceSteps(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value={1}>1 email (Initial outreach only)</option>
                <option value={2}>2 emails (Initial + 1 follow-up)</option>
                <option value={3}>3 emails (Initial + 2 follow-ups)</option>
                <option value={4}>4 emails (Initial + 3 follow-ups)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving ? 'Saving…' : editingCampaign ? 'Save Changes' : 'Create Campaign'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
