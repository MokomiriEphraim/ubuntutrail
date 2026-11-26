import React from 'react';
import { ShieldAlert, X, Phone } from 'lucide-react';

interface DeterrentModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeLocation: string;
  latestCaseId?: string;
}

export const DeterrentModal: React.FC<DeterrentModalProps> = ({
  isOpen,
  onClose,
  activeLocation,
  latestCaseId,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071324]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deterrent-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#0b1f3a] border-2 border-[#f2b632] p-6 sm:p-8 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#f2b632] text-[#0b1f3a] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#f2b632]">
                UbuntuTrail · High-Visibility Notice
              </p>
              <h2 id="deterrent-title" className="font-display text-2xl font-semibold text-white">
                Incident &amp; Location Logged
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-white/25 text-white flex items-center justify-center hover:bg-white/10 cursor-pointer"
            aria-label="Close deterrent notice"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 rounded-xl bg-[#071324] border border-white/15 space-y-3 mb-6">
          <p className="text-base sm:text-lg font-semibold text-white leading-snug">
            This encounter, location, and reported details have been logged with UbuntuTrail Tourism Safety Ops.
          </p>
          <div className="text-sm text-white/80 space-y-1 pt-2 border-t border-white/10">
            <p>
              <span className="text-white/60">Location:</span>{' '}
              <span className="font-medium text-white">{activeLocation}</span>
            </p>
            {latestCaseId && (
              <p>
                <span className="text-white/60">Case Reference:</span>{' '}
                <span className="font-mono-tabular font-semibold text-[#f2b632]">{latestCaseId}</span>
              </p>
            )}
            <p>
              <span className="text-white/60">Timestamp:</span>{' '}
              <span className="font-mono-tabular">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </p>
          </div>
        </div>

        <p className="text-xs text-white/70 mb-6 leading-relaxed">
          Honesty note: This notice confirms the report is logged in UbuntuTrail for visitor safety tracking and CCID corroboration. It does not claim police or CCID officers were automatically dispatched.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="tel:10111"
            className="min-h-[48px] px-4 rounded-xl bg-[#f2b632] text-[#0b1f3a] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#f5c451] transition-colors"
          >
            <Phone className="w-4 h-4" aria-hidden="true" />
            <span>Call SAPS 10111</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-xl border border-white/30 text-white font-semibold text-sm hover:bg-white/10 transition-colors cursor-pointer"
          >
            Return to safety chat
          </button>
        </div>
      </div>
    </div>
  );
};
