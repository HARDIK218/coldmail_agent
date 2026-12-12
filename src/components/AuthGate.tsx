import React from 'react';
import { GoogleSignInButton } from './GoogleSignInButton';

import { COMPANY_GMAIL } from '../lib/firebase';

interface AuthGateProps {
  onSignIn: (loginHint?: string) => void;
  isSigningIn: boolean;
  error: string | null;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onSignIn, isSigningIn, error }) => {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar Contract: Brand — Quiet Navigation Anchors — Primary Action */}
      <header className="border-b border-slate-200 px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Cadence
        </span>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <span className="whitespace-nowrap shrink-0">Google Sheets Sync</span>
          <span className="whitespace-nowrap shrink-0">Live Web Research</span>
          <span className="whitespace-nowrap shrink-0">Human Copy Check</span>
          <span className="whitespace-nowrap shrink-0">Gmail Delivery</span>
        </nav>

        <div className="shrink-0">
          <GoogleSignInButton
            onClick={() => onSignIn()}
            disabled={isSigningIn}
            label={isSigningIn ? 'Signing in…' : 'Sign in with Google'}
            compact
          />
        </div>
      </header>

      {/* Full-width balanced 2-column workspace preview */}
      <main className="flex-1 mx-auto w-full max-w-[1280px] px-6 lg:px-10 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs font-medium text-slate-500">
            Orvixflo Outbound Agent · Google Sheets, Live Research &amp; Gmail
          </p>
          <h1
            className="mt-4 font-display text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Import your client sheet, write personal notes, send from Gmail.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-600 max-w-xl">
            Pull leads directly from your Google Sheets, research each company on the live web,
            write short founder-to-founder emails tailored to Orvixflo&apos;s AI automation and
            ETL pipeline builds (with zero AI slop), and send through Gmail after your confirmation.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <GoogleSignInButton
              onClick={() => onSignIn(COMPANY_GMAIL)}
              disabled={isSigningIn}
              label={
                isSigningIn
                  ? 'Connecting orvixflo@gmail.com…'
                  : `Sign in with ${COMPANY_GMAIL}`
              }
            />
            <button
              type="button"
              onClick={() => onSignIn()}
              disabled={isSigningIn}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Use another Google account
            </button>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            You can also sign in with your personal account and connect{' '}
            <span className="font-mono text-slate-700">{COMPANY_GMAIL}</span> separately for
            sending. Every Gmail send requires explicit confirmation.
          </p>

          {error && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* 3-step mechanism-to-outcome chain */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-slate-200 pt-8">
            <div>
              <p className="font-mono text-xs text-slate-400 tabular-nums">01</p>
              <h2 className="mt-1.5 text-sm font-semibold text-slate-900">Google Sheets Import</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Load your client spreadsheet tabs and preserve every extra column as personal
                context.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-slate-400 tabular-nums">02</p>
              <h2 className="mt-1.5 text-sm font-semibold text-slate-900">Zero-Slop Personal Copy</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Writes natural 1:1 emails grounded in real company details and flags robotic AI
                tells.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-slate-400 tabular-nums">03</p>
              <h2 className="mt-1.5 text-sm font-semibold text-slate-900">Confirmed Gmail Sync</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Saves Gmail drafts, sends approved emails, and checks threads for client replies.
              </p>
            </div>
          </div>
        </div>

        {/* Right column: Crisp workbench preview */}
        <div className="lg:col-span-6 flex flex-col justify-center">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 lg:p-7 h-full flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs text-slate-500">
                    Step 1 of 3 · Day 0 · Founder-to-Founder
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    To: Rohan Mehta &lt;rohan@acmeops.in&gt;
                  </p>
                </div>
                <span className="font-mono text-xs text-emerald-700 tabular-nums">
                  69 words · Zero slop
                </span>
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">Subject</p>
                  <p className="mt-1 text-sm font-medium text-slate-900">
                    quick question on invoice sync
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">Body</p>
                  <div className="mt-1.5 space-y-3 text-sm leading-relaxed text-slate-700">
                    <p>Hi Rohan,</p>
                    <p>
                      Noticed you expanded into three new fulfillment hubs this quarter. Usually
                      that&apos;s right when ops teams end up duct-taping spreadsheets between
                      warehouse exports and accounting every Friday.
                    </p>
                    <p>
                      We build small, fixed-scope ETL pipelines and document automations at
                      Orvixflo that go live in 2 to 4 weeks, and your team owns all the code.
                    </p>
                    <p>Curious if that kind of data plumbing is even on your radar right now?</p>
                    <p>
                      Best,
                      <br />
                      Hardik · Orvixflo
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 border-t border-slate-200 pt-4 flex items-center justify-between gap-4 text-xs text-slate-500">
              <span>Grounded in client sheet + web research · 0 AI-slop tells</span>
              <span className="font-mono text-slate-700 tabular-nums">Gmail Ready</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
