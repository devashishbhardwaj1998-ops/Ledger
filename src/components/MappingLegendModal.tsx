import React from 'react';
import { X, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';
import { CATEGORY_DEFS, TRACKED_DEFS } from '../config/mapping';

interface MappingLegendModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MappingLegendModal: React.FC<MappingLegendModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-[var(--card-bg)] border-2 border-[var(--card-border)] w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="p-4 sm:p-5 border-b border-[var(--card-border)] flex items-center justify-between bg-[var(--table-header-bg)]">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-[var(--brass)] font-semibold">
              Specification Matrix
            </div>
            <h2 className="font-serif font-bold text-2xl text-[var(--ink)]">
              Unified Category Translation Matrix
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--ink)] hover:bg-[var(--brass-light)] transition-colors cursor-pointer rounded-xs"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-6 custom-scrollbar text-[13px] leading-relaxed">
          <div className="border border-[var(--ok-border)] bg-[var(--ok-bg)] p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[var(--ok)] shrink-0 mt-0.5" />
            <div>
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ok)]">
                Unified Audit Scope ({TRACKED_DEFS.length} Tracked Categories)
              </div>
              <div className="font-sans text-[12.5px] text-[var(--ok-text)] mt-1 leading-relaxed">
                Audits both Initial Curation/Review and Update/Update Review entries across planning and time-entry sheets. Items such as{' '}
                <code className="bg-[var(--card-bg)] border border-[var(--ok-border)] px-1 py-0.5 mx-0.5 font-mono text-[11px] font-semibold text-[var(--ink)]">Minimal</code> and{' '}
                <code className="bg-[var(--card-bg)] border border-[var(--ok-border)] px-1 py-0.5 mx-0.5 font-mono text-[11px] font-semibold text-[var(--ink)]">In the news</code> are ignored on both sides. Editable in{' '}
                <code className="font-mono text-[11px]">src/config/mapping.ts</code>.
              </div>
            </div>
          </div>

          <div>
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--brass)] mb-2 font-bold">
              Complete Translation Table
            </div>
            <table className="w-full border-collapse border border-[var(--card-border)] bg-[var(--card-bg)] text-[12px] font-mono">
              <thead>
                <tr className="bg-[var(--table-header-bg)] text-[10.5px] uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--card-border)]">
                  <th className="p-3 text-left font-bold">Axis</th>
                  <th className="p-3 text-left font-bold">Daily Planning Sheet</th>
                  <th className="p-3 text-left font-bold">Data Pull Type</th>
                  <th className="p-3 text-center font-bold">Scope</th>
                </tr>
              </thead>
              <tbody>
                {CATEGORY_DEFS.map((d) => (
                  <tr
                    key={`${d.axis}-${d.planLabel}-${d.timeCode}`}
                    className={`border-b border-[var(--rule)] ${
                      d.tracked ? 'bg-[var(--ok-bg)]/40 font-semibold' : 'hover:bg-[var(--table-row-hover)]'
                    }`}
                  >
                    <td className="p-3 capitalize text-[var(--text-muted)]">{d.axis}</td>
                    <td className="p-3 text-[var(--ink)]">{d.planLabel}</td>
                    <td className="p-3 text-[var(--ink)] font-mono">{d.timeCode ?? '—'}</td>
                    <td className="p-3 text-center">
                      {d.tracked ? (
                        <span className="inline-flex items-center gap-1 text-[var(--ok)] text-[11px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Tracked
                        </span>
                      ) : (
                        <span className="text-[var(--text-subtle)] text-[11px]">Ignored</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border border-[var(--card-border)] p-4 bg-[var(--paper-card)] space-y-2">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--brass)] mb-1 font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              Reconciliation &amp; Country Comparison Rules
            </div>
            <ul className="list-disc list-inside space-y-1.5 font-sans text-[12.5px] text-[var(--text-muted)]">
              <li>
                <strong className="text-[var(--ink)]">Direct 1-to-1 Country Comparison</strong>: No hardcoded region buckets. Matched asset entries compare Daily Planning <code className="font-mono text-[11px]">Geography</code> directly against Data Pull <code className="font-mono text-[11px]">countryCode</code> (with standard aliases like <code className="font-mono text-[11px]">UK</code> &rarr; <code className="font-mono text-[11px]">GB</code>) and flag a <strong>Country mismatch</strong> only when they disagree.
              </li>
              <li>
                <strong className="text-[var(--ink)]">Analyst Roster &amp; Exclusion</strong>: Only enabled analysts from the Daily Planning Sheet are audited; disabled analysts are excluded automatically across runs.
              </li>
              <li>
                <strong className="text-[var(--ink)]">Asset &amp; Category Matching</strong>: Asset names are normalized for punctuation/accents/spacing, and categories match across both Initial Curation and Update workflows.
              </li>
              <li>
                <strong className="text-[var(--ink)]">Status Requirement</strong>: Matched entries require <code className="bg-[var(--card-bg)] border border-[var(--rule)] px-1 font-mono font-bold text-[var(--ink)]">Done</code> in the Daily Planning Sheet&apos;s <em>Status</em> column.
              </li>
            </ul>
          </div>
        </div>

        <div className="p-4 border-t border-[var(--card-border)] bg-[var(--table-header-bg)] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="font-mono text-[11px] font-bold tracking-wider uppercase bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] px-5 py-2.5 hover:bg-[var(--btn-primary-hover)] transition-colors cursor-pointer shadow-xs"
          >
            Close Matrix
          </button>
        </div>
      </div>
    </div>
  );
};
