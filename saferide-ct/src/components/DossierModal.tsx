import React, { useState } from 'react';
import { X, Copy, Check, FileText, Building2 } from 'lucide-react';
import { CountryInfo, IncidentCase } from '../types/safety';
import { SAPS_CAS_STATIONS } from '../data/capeTownSafetyData';

interface DossierModalProps {
  incidentCase: IncidentCase | null;
  countryInfo: CountryInfo;
  onClose: () => void;
  onAttachCas: (caseId: string, casNumber: string) => void;
}

export const DossierModal: React.FC<DossierModalProps> = ({
  incidentCase,
  countryInfo,
  onClose,
  onAttachCas,
}) => {
  const [casInput, setCasInput] = useState(incidentCase?.sapsCasNumber ?? '');
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    setCasInput(incidentCase?.sapsCasNumber ?? '');
  }, [incidentCase]);

  if (!incidentCase) return null;

  const handleSaveCas = (e: React.FormEvent) => {
    e.preventDefault();
    if (!casInput.trim()) return;
    onAttachCas(incidentCase.id, casInput.trim());
  };

  const handleCopySummary = async () => {
    const summaryText = [
      `UBUNTUTRAIL — POST-INCIDENT SUMMARY DOSSIER`,
      `Case ID: ${incidentCase.id}`,
      `Stage: ${incidentCase.stage}`,
      `Category: ${incidentCase.category}`,
      `Location: ${incidentCase.location}`,
      `Logged: ${incidentCase.createdAt}`,
      `Affected Items: ${incidentCase.stolenItems}`,
      `Summary: ${incidentCase.summary}`,
      `SAPS CAS Reference: ${incidentCase.sapsCasNumber || 'Pending SAPS station visit'}`,
      `Consulate Contact (${countryInfo.label}): ${countryInfo.consulateName} (${countryInfo.consulatePhone})`,
      incidentCase.docket
        ? `CCID Corroboration Docket: ${incidentCase.docket.docketRef} (Badge ${incidentCase.docket.badgeId}) — ${incidentCase.docket.simulationNotice}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071324]/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dossier-title"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#fdfbf7] dark:bg-[#0d2039] text-[#0b1f3a] dark:text-[#f5f1e8] border border-[#0b1f3a]/15 dark:border-white/15 shadow-2xl my-auto">
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-mono-tabular text-xs font-semibold text-[#8a610a] dark:text-[#f2b632] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>POST-INCIDENT INSURANCE &amp; CONSULATE DOSSIER · {incidentCase.id}</span>
              </p>
              <h2 id="dossier-title" className="font-display text-2xl font-semibold mt-1">
                {incidentCase.category}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl border border-[#0b1f3a]/15 dark:border-white/15 flex items-center justify-center hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close dossier"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Core Incident Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/10 dark:border-white/10 text-sm">
            <div>
              <p className="text-xs text-[#0b1f3a]/60 dark:text-[#f5f1e8]/60">Status Stage</p>
              <p className="font-semibold">{incidentCase.stage}</p>
            </div>
            <div>
              <p className="text-xs text-[#0b1f3a]/60 dark:text-[#f5f1e8]/60">Location</p>
              <p className="font-semibold">{incidentCase.location}</p>
            </div>
            <div>
              <p className="text-xs text-[#0b1f3a]/60 dark:text-[#f5f1e8]/60">Stolen / Affected Items</p>
              <p className="font-semibold">{incidentCase.stolenItems}</p>
            </div>
            <div>
              <p className="text-xs text-[#0b1f3a]/60 dark:text-[#f5f1e8]/60">Logged Timestamp</p>
              <p className="font-mono-tabular font-semibold">{incidentCase.createdAt}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-[#0b1f3a]/60 dark:text-[#f5f1e8]/60">Incident Summary</p>
              <p className="mt-0.5">{incidentCase.summary}</p>
            </div>
          </div>

          {/* SAPS CAS Number Attachment */}
          <form onSubmit={handleSaveCas} className="space-y-2">
            <label htmlFor="saps-cas-input" className="block text-sm font-semibold">
              Attach SAPS CAS Reference (required by travel insurers)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="saps-cas-input"
                type="text"
                value={casInput}
                onChange={(e) => setCasInput(e.target.value)}
                placeholder="e.g. CAS 308/11/2026"
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm font-mono-tabular focus:outline-2 focus:outline-[#f2b632]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#0b1f3a] text-[#f5f1e8] dark:bg-[#f2b632] dark:text-[#0b1f3a] font-semibold text-sm hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                Save CAS number
              </button>
            </div>
          </form>

          {/* Tailored Consulate & SAPS Stations */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/10 dark:border-white/10">
              <p className="text-xs font-semibold text-[#8a610a] dark:text-[#f2b632] flex items-center gap-1.5 mb-1.5">
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Home Consulate ({countryInfo.label})</span>
              </p>
              <p className="text-sm font-semibold">{countryInfo.consulateName}</p>
              <p className="text-xs text-[#0b1f3a]/70 dark:text-[#f5f1e8]/70 mt-1">
                {countryInfo.consulateLocation}
              </p>
              <p className="font-mono-tabular text-xs font-semibold mt-2">
                {countryInfo.consulatePhone}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/10 dark:border-white/10">
              <p className="text-xs font-semibold text-[#8a610a] dark:text-[#f2b632] mb-1.5">
                Nearest 24h SAPS Charge Offices
              </p>
              <ul className="space-y-1.5 text-xs">
                {SAPS_CAS_STATIONS.slice(0, 3).map((st) => (
                  <li key={st.station}>
                    <span className="font-semibold">{st.station}:</span>{' '}
                    <span className="text-[#0b1f3a]/75 dark:text-[#f5f1e8]/75">{st.address}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {incidentCase.docket && (
            <div className="p-4 rounded-xl bg-[#0b1f3a] text-[#f5f1e8] text-xs space-y-1">
              <p className="font-mono-tabular font-semibold text-[#f2b632]">
                CCID CORROBORATED DOCKET · {incidentCase.docket.docketRef} · Badge {incidentCase.docket.badgeId}
              </p>
              <p>{incidentCase.docket.note}</p>
              <p className="text-white/70">{incidentCase.docket.simulationNotice}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#0b1f3a]/10 dark:border-white/10">
            <button
              type="button"
              onClick={handleCopySummary}
              className="min-h-[44px] px-5 rounded-xl bg-[#f2b632] text-[#0b1f3a] font-semibold text-sm inline-flex items-center gap-2 hover:bg-[#f5c451] transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied summary' : 'Copy dossier summary'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-xl border border-[#0b1f3a]/20 dark:border-white/20 text-sm font-semibold hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
