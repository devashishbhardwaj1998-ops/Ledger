import React, { useState, useMemo } from 'react';
import { Calendar, Users, ChevronDown, Clock, Search, UserCheck, UserX } from 'lucide-react';
import { WeekInfo, RawEmployeeRow, RawEmployerRow } from '../types';
import { formatDateDDMMYYYY, matchAnalyst } from '../utils/parser';

interface WeekPickerProps {
  availableWeeks: WeekInfo[];
  selectedWeekId: string;
  onSelectWeek: (weekId: string, startDate: string, endDate: string) => void;
  rangeStart: string;
  rangeEnd: string;
  onRangeStartChange: (val: string) => void;
  onRangeEndChange: (val: string) => void;
  employeeRows: RawEmployeeRow[] | null;
  employerRows: RawEmployerRow[] | null;
  disabledAnalysts: string[];
  onToggleAnalystDisabled: (analystName: string) => void;
  onSetDisabledAnalysts: (names: string[]) => void;
}

export const WeekPicker: React.FC<WeekPickerProps> = ({
  availableWeeks,
  selectedWeekId,
  onSelectWeek,
  rangeStart,
  rangeEnd,
  onRangeStartChange,
  onRangeEndChange,
  employeeRows,
  employerRows,
  disabledAnalysts,
  onToggleAnalystDisabled,
  onSetDisabledAnalysts
}) => {
  const [analystSearch, setAnalystSearch] = useState('');
  const [showRosterPreview, setShowRosterPreview] = useState(true);

  const isDisabled = (name: string): boolean => {
    const lower = name.trim().toLowerCase();
    return disabledAnalysts.some(
      (d) => d.trim().toLowerCase() === lower || matchAnalyst(name, d)
    );
  };

  const analystRoster = useMemo(() => {
    const list = new Map<
      string,
      { name: string; inTimesheet: boolean; inPlanning: boolean; taskCount: number }
    >();

    if (employerRows) {
      employerRows.forEach((r) => {
        if (!r.employee || !r.employee.trim()) return;
        const name = r.employee.trim();
        const key = name.toLowerCase();

        if (selectedWeekId && selectedWeekId !== 'all') {
          if (r.week && r.week !== selectedWeekId) return;
        }

        if (!list.has(key)) {
          list.set(key, {
            name,
            inTimesheet: false,
            inPlanning: true,
            taskCount: 0
          });
        }
        const item = list.get(key)!;
        item.inPlanning = true;
        if (r.assetName) item.taskCount++;
      });
    }

    if (employeeRows) {
      employeeRows.forEach((r) => {
        if (!r.name || !r.name.trim()) return;
        const name = r.name.trim();
        for (const [, val] of list.entries()) {
          if (matchAnalyst(val.name, name)) {
            val.inTimesheet = true;
            break;
          }
        }
      });
    }

    return Array.from(list.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [employerRows, employeeRows, selectedWeekId]);

  const activeAnalystsCount = useMemo(
    () => analystRoster.filter((a) => !isDisabled(a.name)).length,
    [analystRoster, disabledAnalysts]
  );

  const excludedInRosterCount = analystRoster.length - activeAnalystsCount;

  const filteredAnalysts = useMemo(() => {
    if (!analystSearch.trim()) return analystRoster;
    const q = analystSearch.toLowerCase().trim();
    return analystRoster.filter((a) => a.name.toLowerCase().includes(q));
  }, [analystRoster, analystSearch]);

  const currentWeek = availableWeeks.find((w) => w.weekId === selectedWeekId) || availableWeeks[0];

  const handleEnableAll = () => {
    const rosterNamesLower = new Set(analystRoster.map((a) => a.name.trim().toLowerCase()));
    const remaining = disabledAnalysts.filter((d) => !rosterNamesLower.has(d.trim().toLowerCase()));
    onSetDisabledAnalysts(remaining);
  };

  const handleDisableAllInRoster = () => {
    const merged = Array.from(
      new Set([
        ...disabledAnalysts,
        ...analystRoster.map((a) => a.name.trim())
      ])
    );
    onSetDisabledAnalysts(merged);
  };

  return (
    <div className="bg-[var(--paper-card)] border-2 border-[var(--card-border)] p-5 sm:p-7 shadow-[4px_4px_0px_0px_var(--card-border)] mb-8 transition-colors">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-5 border-b border-[var(--rule)]">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--brass)] flex items-center gap-2 mb-1">
            <Calendar className="w-3.5 h-3.5" />
            <span>Audit Scope &amp; Analyst Roster</span>
          </div>
          <h2 className="font-serif font-bold text-2xl text-[var(--ink)] tracking-tight">
            Week Selection &amp; Active Analysts
          </h2>
        </div>

        <div className="inline-flex items-center gap-2 bg-[var(--brass-light)] border border-[var(--brass-border)] px-3.5 py-1.5 font-mono text-[12px] text-[var(--ink)]">
          <Users className="w-3.5 h-3.5 text-[var(--brass)]" />
          <span className="font-bold text-[var(--brass)]">{activeAnalystsCount}</span>
          <span>Active Analysts</span>
          {excludedInRosterCount > 0 && (
            <>
              <span className="text-[var(--text-muted)]">•</span>
              <span className="text-[var(--warn)] font-semibold">{excludedInRosterCount} Disabled</span>
            </>
          )}
        </div>
      </div>

      {/* Week Selector and Date Window Controls */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 mt-5">
        <div className="md:col-span-6 flex flex-col justify-between">
          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold mb-2">
              Select Week from Planning Sheet
            </label>
            <div className="relative">
              <select
                value={selectedWeekId}
                onChange={(e) => {
                  const id = e.target.value;
                  const wk = availableWeeks.find((w) => w.weekId === id);
                  if (wk) {
                    onSelectWeek(wk.weekId, wk.startDate, wk.endDate);
                  } else {
                    onSelectWeek(id, rangeStart, rangeEnd);
                  }
                }}
                className="w-full bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--input-text)] font-mono text-[13px] px-3.5 py-2.5 pr-9 rounded-none focus:outline-none focus:border-[var(--brass)] cursor-pointer"
              >
                {availableWeeks.length > 0 ? (
                  availableWeeks.map((wk) => (
                    <option key={wk.weekId} value={wk.weekId}>
                      {wk.label} ({wk.analystCount} analysts, {wk.taskCount} tasks)
                    </option>
                  ))
                ) : (
                  <option value="">No weeks detected in uploaded files</option>
                )}
                {availableWeeks.length > 1 && (
                  <option value="all">Audit All Detected Weeks Combined</option>
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[var(--text-dim)] absolute right-3 top-3 pointer-events-none" />
            </div>
            <p className="font-sans text-[12px] text-[var(--text-muted)] mt-2 leading-relaxed">
              Audits all enabled analysts in the planning sheet for the selected week and compares each matched task&apos;s <code className="font-mono text-[11px]">Geography</code> directly against Data Pull <code className="font-mono text-[11px]">countryCode</code>.
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--rule-subtle)] flex items-center gap-3">
            <Clock className="w-3.5 h-3.5 text-[var(--text-dim)]" />
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              Date window: <strong className="text-[var(--ink)]">{formatDateDDMMYYYY(rangeStart)}</strong> to <strong className="text-[var(--ink)]">{formatDateDDMMYYYY(rangeEnd)}</strong>
            </span>
          </div>
        </div>

        <div className="md:col-span-6 bg-[var(--card-subtle)] border border-[var(--card-border)] p-4 flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                Audit Date Bounds
              </label>
              {currentWeek && currentWeek.startDate && (
                <button
                  type="button"
                  onClick={() => {
                    onRangeStartChange(currentWeek.startDate);
                    onRangeEndChange(currentWeek.endDate);
                  }}
                  className="font-mono text-[10px] text-[var(--brass)] hover:underline uppercase tracking-wider font-semibold cursor-pointer"
                >
                  Reset to Week Bounds
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block font-mono text-[10px] text-[var(--text-dim)] uppercase mb-1">From (Sunday)</span>
                <input
                  type="date"
                  value={rangeStart}
                  onChange={(e) => onRangeStartChange(e.target.value)}
                  className="w-full bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--input-text)] font-mono text-[12px] px-2.5 py-1.5 focus:outline-none focus:border-[var(--brass)]"
                />
              </div>
              <div>
                <span className="block font-mono text-[10px] text-[var(--text-dim)] uppercase mb-1">To (Saturday/Sunday)</span>
                <input
                  type="date"
                  value={rangeEnd}
                  onChange={(e) => onRangeEndChange(e.target.value)}
                  className="w-full bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--input-text)] font-mono text-[12px] px-2.5 py-1.5 focus:outline-none focus:border-[var(--brass)]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between mt-3 text-[11px] font-mono text-[var(--text-muted)]">
            <span>Includes: Sunday through Saturday payroll window</span>
          </div>
        </div>
      </div>

      {/* Analyst Enable / Disable Roster */}
      {analystRoster.length > 0 && (
        <div className="mt-5 pt-4 border-t border-[var(--rule)]">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Users className="w-3.5 h-3.5 text-[var(--brass)]" />
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink)]">
                Planning Analysts ({activeAnalystsCount}/{analystRoster.length} Enabled)
              </span>
              <span className="font-sans text-[11px] text-[var(--text-dim)]">
                &mdash; uncheck an analyst to omit their output from the report (saved automatically)
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono text-[10.5px] uppercase tracking-wider font-semibold">
              <button
                type="button"
                onClick={handleEnableAll}
                className="text-[var(--ok)] hover:underline cursor-pointer"
              >
                Enable All
              </button>
              <span className="text-[var(--rule)]">|</span>
              <button
                type="button"
                onClick={handleDisableAllInRoster}
                className="text-[var(--text-muted)] hover:underline cursor-pointer"
              >
                Disable All
              </button>
              <span className="text-[var(--rule)]">|</span>
              <button
                type="button"
                onClick={() => setShowRosterPreview((prev) => !prev)}
                className="text-[var(--brass)] hover:underline cursor-pointer"
              >
                {showRosterPreview ? 'Hide ▲' : 'Show ▼'}
              </button>
            </div>
          </div>

          {showRosterPreview && (
            <div className="bg-[var(--card-subtle)] border border-[var(--card-border)] p-4 mt-2">
              <div className="flex items-center gap-2 mb-3">
                <Search className="w-3.5 h-3.5 text-[var(--text-dim)]" />
                <input
                  type="text"
                  placeholder="Filter analysts by name..."
                  value={analystSearch}
                  onChange={(e) => setAnalystSearch(e.target.value)}
                  className="w-full bg-transparent border-b border-[var(--input-border)] text-[var(--input-text)] font-mono text-[12px] py-1 px-1 focus:outline-none focus:border-[var(--brass)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                {filteredAnalysts.map((a) => {
                  const disabled = isDisabled(a.name);
                  return (
                    <label
                      key={a.name}
                      className={`flex items-center justify-between gap-2 border px-2.5 py-2 text-[11px] font-mono cursor-pointer transition-colors select-none ${
                        disabled
                          ? 'bg-[var(--card-bg)]/50 border-[var(--rule)] opacity-55'
                          : 'bg-[var(--paper-card)] border-[var(--rule)] hover:border-[var(--brass)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={!disabled}
                          onChange={() => onToggleAnalystDisabled(a.name)}
                          className="w-3.5 h-3.5 accent-[var(--brass)] cursor-pointer shrink-0"
                        />
                        <span
                          className={`truncate font-semibold ${
                            disabled ? 'line-through text-[var(--text-dim)]' : 'text-[var(--ink)]'
                          }`}
                          title={a.name}
                        >
                          {a.name}
                        </span>
                      </div>

                      {disabled ? (
                        <span
                          className="inline-flex items-center gap-0.5 text-[9px] uppercase px-1.5 py-0.5 font-bold bg-[var(--warn-bg)] text-[var(--warn)] border border-[var(--warn-border)] shrink-0"
                          title="Disabled from audit output"
                        >
                          <UserX className="w-2.5 h-2.5" />
                          Off
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-0.5 text-[9px] uppercase px-1.5 py-0.5 font-bold shrink-0 ${
                            a.inTimesheet
                              ? 'bg-[var(--ok-bg)] text-[var(--ok)] border border-[var(--ok-border)]'
                              : 'bg-[var(--card-subtle)] text-[var(--text-muted)] border border-[var(--rule)]'
                          }`}
                          title={a.inTimesheet ? 'Enabled & matched in Data Pull' : 'Enabled (plan entries only)'}
                        >
                          <UserCheck className="w-2.5 h-2.5" />
                          {a.inTimesheet ? 'Active' : 'Plan'}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
