import React, { useState } from 'react';
import { X, BadgeCheck, AlertCircle } from 'lucide-react';
import { IncidentCase } from '../types/safety';

interface OfficerPinModalProps {
  isOpen: boolean;
  authToken: string;
  cases: IncidentCase[];
  initialCaseId?: string;
  onClose: () => void;
  onCorroborate: (caseId: string, badgeId: string, note: string) => void;
}

export const OfficerPinModal: React.FC<OfficerPinModalProps> = ({
  isOpen,
  authToken,
  cases,
  initialCaseId,
  onClose,
  onCorroborate,
}) => {
  const [selectedCaseId, setSelectedCaseId] = useState(
    initialCaseId || cases[0]?.id || ''
  );
  const [badgeId, setBadgeId] = useState('CCID-44');
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  React.useEffect(() => {
    if (initialCaseId) {
      setSelectedCaseId(initialCaseId);
    } else if (cases.length > 0 && !selectedCaseId) {
      setSelectedCaseId(cases[0].id);
    }
    setError(null);
    if (!isOpen) {
      setPin('');
    }
  }, [initialCaseId, isOpen, cases, selectedCaseId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedCaseId) {
      setError('Please select a case.');
      return;
    }
    if (!badgeId.trim()) {
      setError('Please enter your CCID Badge ID.');
      return;
    }
    if (!pin.trim()) {
      setError('Please enter your 4-digit officer PIN.');
      return;
    }

    setIsVerifying(true);
    try {
      const response = await fetch('/api/officer/corroborate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          caseId: selectedCaseId,
          badgeId: badgeId.trim(),
          pin: pin.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Officer verification failed.');
        return;
      }

      onCorroborate(
        selectedCaseId,
        data.badgeId || badgeId.trim().toUpperCase(),
        note.trim() || 'Incident corroborated by CCID officer on patrol; simulated docket prepared.'
      );
      setPin('');
      setNote('');
      onClose();
    } catch {
      setError('Unable to verify officer credentials right now.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071324]/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="officer-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#fdfbf7] dark:bg-[#0d2039] text-[#0b1f3a] dark:text-[#f5f1e8] border border-[#0b1f3a]/15 dark:border-white/15 shadow-2xl p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-semibold text-[#8a610a] dark:text-[#f2b632] flex items-center gap-1.5">
              <BadgeCheck className="w-4 h-4" />
              <span>CCID Officer Sign-off</span>
            </p>
            <h2 id="officer-modal-title" className="font-display text-2xl font-semibold mt-0.5">
              Corroborate Incident
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-[#0b1f3a]/15 dark:border-white/15 flex items-center justify-center cursor-pointer"
            aria-label="Close officer sign-off"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-xl bg-[#b91c1c]/10 dark:bg-[#b91c1c]/25 border border-[#b91c1c]/30 text-[#991b1b] dark:text-[#fecaca] text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="pin-case" className="block text-xs font-semibold mb-1">
              Case Reference
            </label>
            <select
              id="pin-case"
              value={selectedCaseId}
              onChange={(e) => setSelectedCaseId(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.category} ({c.stage})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pin-badge" className="block text-xs font-semibold mb-1">
                Badge ID
              </label>
              <input
                id="pin-badge"
                type="text"
                value={badgeId}
                onChange={(e) => setBadgeId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="pin-code" className="block text-xs font-semibold mb-1">
                4-Digit PIN (1234)
              </label>
              <input
                id="pin-code"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="1234"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm font-mono-tabular"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pin-note" className="block text-xs font-semibold mb-1">
              Patrol Note (optional)
            </label>
            <input
              id="pin-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Visitor met at Bree & Strand safe point"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isVerifying}
            className="w-full min-h-[46px] rounded-xl bg-[#f2b632] text-[#0b1f3a] font-semibold text-sm hover:bg-[#f5c451] cursor-pointer disabled:opacity-60"
          >
            {isVerifying ? 'Verifying...' : 'Confirm & Prepare Simulated Docket'}
          </button>
        </form>
      </div>
    </div>
  );
};
