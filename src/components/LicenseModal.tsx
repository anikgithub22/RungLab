import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  PRICING_CHECKOUT_URL,
  type LicenseActivationResult,
  type LicenseStatus,
} from '../lib/license';

interface LicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  licenseStatus: LicenseStatus;
  onActivateKey: (licenseKey: string) => Promise<LicenseActivationResult>;
  onClearLicense?: () => void;
}

export function LicenseModal({
  isOpen,
  onClose,
  licenseStatus,
  onActivateKey,
  onClearLicense,
}: LicenseModalProps) {
  const [licenseKey, setLicenseKey] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseKey.trim() || isSubmitting) return;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await onActivateKey(licenseKey.trim());
      if (res.valid) {
        setFeedback({ type: 'success', text: res.message });
        setLicenseKey('');
      } else {
        setFeedback({ type: 'error', text: res.message });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="runglab-license-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700/90 bg-[#101620] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-[#0D121A] flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-lg border ${
                licenseStatus.isLicensed
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                  : licenseStatus.isTrialExpired
                    ? 'border-red-500/40 bg-red-500/10 text-red-400'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
              }`}
            >
              {licenseStatus.isLicensed ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2
                id="runglab-license-modal-title"
                className="text-base font-semibold text-slate-50"
              >
                {licenseStatus.isLicensed
                  ? 'RungLab Premium Active'
                  : 'Upgrade to RungLab Premium'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {licenseStatus.isLicensed
                  ? 'Full offline-first AI logic analysis, cross-vendor translation, and report export unlocked.'
                  : licenseStatus.isTrialExpired
                    ? 'Your 30-day local evaluation period has ended.'
                    : `Local evaluation active · ${licenseStatus.daysRemaining} day${licenseStatus.daysRemaining === 1 ? '' : 's'} remaining.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close license modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          {/* Read-Only Grace Mode Notice when Expired */}
          {licenseStatus.isTrialExpired && !licenseStatus.isLicensed && (
            <div className="p-3.5 rounded-lg border border-amber-500/35 bg-amber-500/8 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-slate-200 leading-relaxed">
                <p className="font-semibold text-amber-300">
                  Read-Only Grace Mode
                </p>
                <p>
                  Your previously analyzed findings, source files, and audit logs remain readable and never locked out. Running new AI reviews, Cross-Vendor Translations, and Export Report (.md / .csv) requires an active RungLab Premium license.
                </p>
              </div>
            </div>
          )}

          {/* Active License Details */}
          {licenseStatus.isLicensed && licenseStatus.activeLicense && (
            <div className="p-3.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {licenseStatus.activeLicense.plan}
                </span>
                <span className="font-mono text-[11px] text-emerald-200/80">
                  {licenseStatus.activeLicense.mode === 'offline_signed_token'
                    ? 'Air-Gapped Offline Token'
                    : `Online (${licenseStatus.activeLicense.provider || 'Provider'})`}
                </span>
              </div>
              <p className="font-mono text-[11px] text-slate-300 break-all">
                Key ID: {licenseStatus.activeLicense.licenseKey}
              </p>
              {licenseStatus.activeLicense.customerEmail && (
                <p className="text-slate-300">
                  Licensed to: {licenseStatus.activeLicense.customerEmail}
                </p>
              )}
              <p className="text-slate-400">
                Activated: {new Date(licenseStatus.activeLicense.activatedAt).toLocaleString()}
              </p>
              {onClearLicense && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onClearLicense}
                    className="text-[11px] text-slate-400 hover:text-red-300 underline"
                  >
                    Deactivate license on this workstation
                  </button>
                </div>
              )}
            </div>
          )}

          {/* License Key Activation Form */}
          {!licenseStatus.isLicensed && (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="runglab-license-key"
                  className="block text-slate-200 font-medium mb-1.5"
                >
                  Enter License Key
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="runglab-license-key"
                      type="text"
                      value={licenseKey}
                      onChange={(e) => setLicenseKey(e.target.value)}
                      placeholder="Paste license key or air-gapped RUNGLAB1... token"
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0A0E14] border border-slate-700 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!licenseKey.trim() || isSubmitting}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    {isSubmitting ? 'Activating...' : 'Activate'}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400 leading-relaxed">
                  Supports online license keys via server verification and signed{' '}
                  <code className="font-mono text-slate-300">RUNGLAB1.*</code>{' '}
                  offline tokens for air-gapped plant laptops.
                </p>
              </div>

              {feedback && (
                <div
                  role="alert"
                  className={`p-3 rounded-lg border text-xs leading-relaxed ${
                    feedback.type === 'success'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-red-500/40 bg-red-500/10 text-red-200'
                  }`}
                >
                  {feedback.text}
                </div>
              )}
            </form>
          )}

          {/* Install Fingerprint Footer */}
          <div className="px-3 py-2 rounded-md border border-slate-800/90 bg-[#0A0E14] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
            <span>Install ID: {licenseStatus.installId}</span>
            {licenseStatus.simulateExpired && (
              <span className="text-amber-400">?simulateExpired=true</span>
            )}
          </div>
        </div>

        {/* Actions Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0D121A] flex flex-wrap items-center justify-between gap-3">
          <a
            href={PRICING_CHECKOUT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-500/45 bg-amber-500/12 hover:bg-amber-500/20 text-xs font-semibold text-amber-200 transition-colors"
          >
            <span>Buy Premium</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-700 bg-[#141A24] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors"
          >
            {licenseStatus.isTrialExpired && !licenseStatus.isLicensed
              ? 'Continue in Read-Only Grace Mode'
              : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
