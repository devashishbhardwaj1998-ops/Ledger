import * as XLSX from 'xlsx';
import {
  RawEmployeeRow,
  RawEmployerRow,
  FlaggedTask,
  CleanTask,
  AuditReportData,
  NoteTagMeta,
  AnalystSummary,
  NoteTagType
} from '../types';
import { resolveLabel, DEFAULT_STRICT_LABELS } from '../config/mapping';
import {
  normAsset,
  formatDateDDMMYYYY,
  weekStartKey,
  matchAnalyst,
  normalizeCountryCode
} from './parser';

export const NOTE_TAGS: NoteTagMeta[] = [
  {
    tag: 'mismatch',
    label: 'Category mismatch',
    description: 'Data Pull Sheet and Daily Planning Sheet disagree on production / review category'
  },
  {
    tag: 'country-mismatch',
    label: 'Country mismatch',
    description: 'Matched asset entry has different country/geography codes in Daily Planning Sheet vs. Data Pull Sheet'
  },
  {
    tag: 'status-not-done',
    label: 'Status not "Done"',
    description: 'Asset and category match, but status in Daily Planning Sheet is not marked "Done"'
  },
  {
    tag: 'missing-employer',
    label: 'Missing in Daily Planning Sheet',
    description: 'Logged in backend Data Pull Sheet, but missing in Daily Planning Sheet'
  },
  {
    tag: 'missing-employee',
    label: 'Missing in Data Pull Sheet',
    description: 'Logged in Daily Planning Sheet, but missing in backend Data Pull Sheet'
  },
  {
    tag: 'unmapped',
    label: 'Unrecognized label',
    description: 'A type code (Data Pull Sheet) or category label (Daily Planning Sheet) looks like a tracked category but is misspelled, mis-cased or in the wrong column'
  }
];

interface PreparedPullItem {
  id: string;
  analyst: string;
  country?: string;
  assetName: string;
  assetKey: string;
  date: string | null;
  minutes: number;
  rawType: string;
  category: string | null;
  axis: 'production' | 'review';
  nearMissHint?: string | null;
}

interface PreparedPlanItem {
  id: string;
  analyst: string;
  country?: string;
  assetName: string;
  assetKey: string;
  date: string | null;
  category: string;
  axis: 'production' | 'review';
  status: string;
  isDone: boolean;
}

export function runInvestigation(
  employeeRows: RawEmployeeRow[],
  employerRows: RawEmployerRow[],
  selectedWeekId: string = '',
  windowStart: string = '',
  windowEnd: string = '',
  empFileName: string = 'Data Pull Sheet',
  erFileName: string = 'Daily Planning Sheet',
  disabledAnalystNames?: string[] | Set<string>,
  strictLabels: boolean = DEFAULT_STRICT_LABELS
): AuditReportData {
  if (!employeeRows || !employeeRows.length) {
    throw new Error('Data Pull Sheet contains no rows');
  }
  if (!employerRows || !employerRows.length) {
    throw new Error('Daily Planning Sheet contains no rows');
  }

  if (!employerRows.some((r) => r.employee && r.employee.trim())) {
    throw new Error(
      'The Daily Planning Sheet has no analyst name (no Analyst column and none found above the table). ' +
        'Enter the analyst name in the box under the sheet upload, then run the audit again.'
    );
  }

  const disabledSet = new Set(
    Array.from(disabledAnalystNames || [])
      .map((n) => String(n).trim().toLowerCase())
      .filter(Boolean)
  );

  const isAnalystDisabled = (name?: string | null): boolean => {
    if (!name || !disabledSet.size) return false;
    const clean = String(name).trim().toLowerCase();
    if (disabledSet.has(clean)) return true;
    for (const d of disabledSet) {
      if (matchAnalyst(name, d)) return true;
    }
    return false;
  };

  // 1. Determine Scope for Employer (Daily Planning) Rows by Week / Date
  let planRowsInScope = employerRows.filter((r) => Boolean(r.assetName && r.assetName.trim()));

  if (selectedWeekId && selectedWeekId !== 'all') {
    planRowsInScope = planRowsInScope.filter((r) => {
      if (r.week && r.week === selectedWeekId) return true;
      if (r.date && (weekStartKey(r.date) === selectedWeekId || r.date === selectedWeekId)) return true;
      return false;
    });
  } else if (windowStart && windowEnd) {
    planRowsInScope = planRowsInScope.filter((r) => {
      if (!r.date) return true;
      return r.date >= windowStart && r.date <= windowEnd;
    });
  }

  // Exclude disabled analysts from planning rows
  planRowsInScope = planRowsInScope.filter((r) => !isAnalystDisabled(r.employee));

  const planDates = planRowsInScope
    .map((r) => r.date)
    .filter(Boolean)
    .sort() as string[];
  const effectiveStart = windowStart || (planDates.length ? planDates[0] : '');
  const effectiveEnd = windowEnd || (planDates.length ? planDates[planDates.length - 1] : '');

  // 2. Determine Scope for Employee (Data Pull / Timesheet) Rows
  const timesheetWeeks = new Set<string>();
  planRowsInScope.forEach((r) => {
    if (r.date) {
      const wk = weekStartKey(r.date);
      if (wk) timesheetWeeks.add(wk);
    }
  });

  let ignoredTimeRows = 0;
  let notInPlanningRows = 0;

  // Only active (non-disabled) analysts named in the Daily Planning Sheet are audited.
  const planningAnalysts = Array.from(
    new Set(
      planRowsInScope
        .map((r) => (r.employee || '').trim())
        .filter(Boolean)
    )
  );

  const empRowsInScope = employeeRows.filter((r) => {
    if (isAnalystDisabled(r.name)) {
      return false;
    }

    if (!planningAnalysts.some((n) => matchAnalyst(r.name, n))) {
      notInPlanningRows++;
      return false;
    }

    const res = resolveLabel(r.type, 'time', null, strictLabels);
    if (!res.category && !res.nearMiss) {
      ignoredTimeRows++;
      return false;
    }

    if (effectiveStart && effectiveEnd && r.date) {
      if (r.date < effectiveStart || r.date > effectiveEnd) {
        const wk = weekStartKey(r.date);
        if (!wk || !timesheetWeeks.has(wk)) return false;
      }
    }

    return true;
  });

  // 3. Collect Unique Active Analysts from Planning Sheet
  const analystMap = new Map<string, { canonicalName: string; nameKey: string }>();
  planRowsInScope.forEach((r) => {
    if (r.employee && r.employee.trim()) {
      const clean = r.employee.trim();
      const key = clean.toLowerCase();
      if (!analystMap.has(key)) {
        analystMap.set(key, { canonicalName: clean, nameKey: key });
      }
    }
  });

  const targetAnalysts = Array.from(analystMap.values()).sort((a, b) =>
    a.canonicalName.localeCompare(b.canonicalName)
  );

  const allFlagged: FlaggedTask[] = [];
  const allClean: CleanTask[] = [];
  const analystSummaries: AnalystSummary[] = [];

  let overallFlaggedMinutes = 0;
  let overallTotalMinutes = 0;
  let globalTaskCounter = 1;

  // 4. Cross-check entries per analyst
  for (const analyst of targetAnalysts) {
    const { canonicalName, nameKey } = analyst;

    const analystPlanRows = planRowsInScope.filter((r) =>
      matchAnalyst(r.employee, canonicalName)
    );

    const analystPullRows = empRowsInScope.filter((r) =>
      matchAnalyst(r.name, canonicalName) || r.nameKey === nameKey
    );

    const planItems: PreparedPlanItem[] = [];
    const planNearMisses: {
      country?: string;
      asset: string;
      date: string | null;
      label: string;
      col: string;
      suggestion: string;
    }[] = [];

    analystPlanRows.forEach((r, idx) => {
      const statusRaw = String(r.status || '').trim();
      const isDone = statusRaw.toLowerCase() === 'done';
      const prodRes = resolveLabel(r.production, 'plan', 'production', strictLabels);
      const revRes = resolveLabel(r.review, 'plan', 'review', strictLabels);
      const prodCat = prodRes.category;
      const revCat = revRes.category;
      const itemCountry = r.geography ? normalizeCountryCode(r.geography) : undefined;

      (
        [
          [prodRes, r.production, 'Production'],
          [revRes, r.review, 'Review']
        ] as const
      ).forEach(([res, rawLabel, col]) => {
        if (res.nearMiss) {
          planNearMisses.push({
            country: itemCountry,
            asset: r.assetName,
            date: r.date,
            label: String(rawLabel).trim(),
            col,
            suggestion: res.nearMiss.suggestion
          });
        }
      });

      if (prodCat) {
        planItems.push({
          id: `plan-${nameKey}-prod-${idx + 1}`,
          analyst: canonicalName,
          country: itemCountry,
          assetName: r.assetName,
          assetKey: r.assetKey || normAsset(r.assetName),
          date: r.date,
          category: prodCat,
          axis: 'production',
          status: statusRaw,
          isDone
        });
      }

      if (revCat) {
        planItems.push({
          id: `plan-${nameKey}-rev-${idx + 1}`,
          analyst: canonicalName,
          country: itemCountry,
          assetName: r.assetName,
          assetKey: r.assetKey || normAsset(r.assetName),
          date: r.date,
          category: revCat,
          axis: 'review',
          status: statusRaw,
          isDone
        });
      }
    });

    const pullItems: PreparedPullItem[] = analystPullRows.map((r, idx) => {
      const res = resolveLabel(r.type, 'time', null, strictLabels);
      const category = res.category;
      const axis: 'production' | 'review' = res.axis || 'production';
      const nearMissHint = res.nearMiss ? res.nearMiss.suggestion : null;

      return {
        id: `pull-${nameKey}-${idx + 1}`,
        analyst: canonicalName,
        country: r.country ? normalizeCountryCode(r.country) : undefined,
        assetName: r.assetName,
        assetKey: r.assetKey || normAsset(r.assetName),
        date: r.date,
        minutes: r.minutes || 0,
        rawType: r.type,
        category,
        axis,
        nearMissHint
      };
    });

    const matchedPlanIds = new Set<string>();
    const analystFlagged: FlaggedTask[] = [];
    const analystClean: CleanTask[] = [];
    let analystFlaggedMinutes = 0;
    let analystTotalMinutes = 0;

    const nearMissAssetKeys = new Set<string>([
      ...planNearMisses.map((nm) => normAsset(nm.asset)),
      ...pullItems.filter((p) => p.nearMissHint).map((p) => p.assetKey)
    ]);

    planNearMisses.forEach((nm) => {
      analystFlagged.push({
        id: `flagged-${globalTaskCounter++}`,
        analyst: canonicalName,
        country: nm.country,
        planCountry: nm.country,
        asset: nm.asset,
        date: nm.date,
        empSide: nm.label,
        erSide: '—',
        minutes: 0,
        note: `Unrecognized label "${nm.label}" in the Daily Planning Sheet ${nm.col} column (expected "${nm.suggestion}" — check spelling / case / column). Entry was not compared.`,
        tag: 'unmapped'
      });
    });

    const discrepanciesByType: Record<NoteTagType, number> = {
      mismatch: 0,
      'country-mismatch': 0,
      'status-not-done': 0,
      'missing-employer': 0,
      'missing-employee': 0,
      unmapped: planNearMisses.length
    };

    const hasCountryMismatch = (planC?: string, pullC?: string): boolean => {
      if (!planC || !pullC) return false;
      return normalizeCountryCode(planC) !== normalizeCountryCode(pullC);
    };

    for (const pull of pullItems) {
      analystTotalMinutes += pull.minutes;

      if (!pull.category) {
        const flagItem: FlaggedTask = {
          id: `flagged-${globalTaskCounter++}`,
          analyst: canonicalName,
          country: pull.country,
          pullCountry: pull.country,
          asset: pull.assetName,
          date: pull.date,
          empSide: '—',
          erSide: pull.rawType,
          minutes: pull.minutes,
          note: `Unrecognized type code in Data Pull Sheet: "${pull.rawType}"${pull.nearMissHint ? ` (expected "${pull.nearMissHint}" — check spelling / case)` : ''}`,
          tag: 'unmapped'
        };
        analystFlagged.push(flagItem);
        discrepanciesByType.unmapped++;
        analystFlaggedMinutes += pull.minutes;
        continue;
      }

      // 1. Category + Asset Match
      const categoryPlanMatch = planItems.find(
        (p) =>
          !matchedPlanIds.has(p.id) &&
          p.assetKey === pull.assetKey &&
          p.category === pull.category
      );

      if (categoryPlanMatch) {
        matchedPlanIds.add(categoryPlanMatch.id);
        const resolvedCountry = pull.country || categoryPlanMatch.country;

        if (hasCountryMismatch(categoryPlanMatch.country, pull.country)) {
          const flagItem: FlaggedTask = {
            id: `flagged-${globalTaskCounter++}`,
            analyst: canonicalName,
            country: `${categoryPlanMatch.country} vs ${pull.country}`,
            planCountry: categoryPlanMatch.country,
            pullCountry: pull.country,
            asset: pull.assetName,
            date: pull.date || categoryPlanMatch.date,
            empSide: `${categoryPlanMatch.category} (${categoryPlanMatch.country})`,
            erSide: `${pull.rawType} (${pull.country})`,
            minutes: pull.minutes,
            note: `Country mismatch: Daily Planning Sheet has "${categoryPlanMatch.country}" but Data Pull Sheet has "${pull.country}"`,
            tag: 'country-mismatch'
          };
          analystFlagged.push(flagItem);
          discrepanciesByType['country-mismatch']++;
          analystFlaggedMinutes += pull.minutes;
        } else if (!categoryPlanMatch.isDone) {
          const flagItem: FlaggedTask = {
            id: `flagged-${globalTaskCounter++}`,
            analyst: canonicalName,
            country: resolvedCountry,
            planCountry: categoryPlanMatch.country,
            pullCountry: pull.country,
            asset: pull.assetName,
            date: pull.date || categoryPlanMatch.date,
            empSide: categoryPlanMatch.category,
            erSide: pull.rawType,
            minutes: pull.minutes,
            note: `Category matches (${pull.category}), but status in Daily Planning Sheet is "${categoryPlanMatch.status || 'blank'}" (expected "Done")`,
            tag: 'status-not-done'
          };
          analystFlagged.push(flagItem);
          discrepanciesByType['status-not-done']++;
          analystFlaggedMinutes += pull.minutes;
        } else {
          analystClean.push({
            id: `clean-${globalTaskCounter++}`,
            analyst: canonicalName,
            country: resolvedCountry,
            asset: pull.assetName,
            date: pull.date || categoryPlanMatch.date,
            category: pull.category,
            minutes: pull.minutes
          });
        }
        continue;
      }

      // 2. Same-Axis Category Mismatch
      const sameAxisMismatch = planItems.find(
        (p) => !matchedPlanIds.has(p.id) && p.assetKey === pull.assetKey && p.axis === pull.axis
      );

      if (sameAxisMismatch) {
        matchedPlanIds.add(sameAxisMismatch.id);
        const countryNote = hasCountryMismatch(sameAxisMismatch.country, pull.country)
          ? ` (Country also differs: Plan "${sameAxisMismatch.country}" vs Pull "${pull.country}")`
          : '';
        const flagItem: FlaggedTask = {
          id: `flagged-${globalTaskCounter++}`,
          analyst: canonicalName,
          country: hasCountryMismatch(sameAxisMismatch.country, pull.country)
            ? `${sameAxisMismatch.country} vs ${pull.country}`
            : pull.country || sameAxisMismatch.country,
          planCountry: sameAxisMismatch.country,
          pullCountry: pull.country,
          asset: pull.assetName,
          date: pull.date || sameAxisMismatch.date,
          empSide: sameAxisMismatch.category,
          erSide: pull.rawType,
          minutes: pull.minutes,
          note: `Category mismatch: Daily Planning Sheet has "${sameAxisMismatch.category}" but Timesheet has "${pull.rawType}"${countryNote}`,
          tag: 'mismatch'
        };
        analystFlagged.push(flagItem);
        discrepanciesByType.mismatch++;
        analystFlaggedMinutes += pull.minutes;
        continue;
      }

      // 3. General Mismatch across any axis for this asset
      const generalMismatch = planItems.find(
        (p) => !matchedPlanIds.has(p.id) && p.assetKey === pull.assetKey
      );

      if (generalMismatch) {
        matchedPlanIds.add(generalMismatch.id);
        const countryNote = hasCountryMismatch(generalMismatch.country, pull.country)
          ? ` (Country also differs: Plan "${generalMismatch.country}" vs Pull "${pull.country}")`
          : '';
        const flagItem: FlaggedTask = {
          id: `flagged-${globalTaskCounter++}`,
          analyst: canonicalName,
          country: hasCountryMismatch(generalMismatch.country, pull.country)
            ? `${generalMismatch.country} vs ${pull.country}`
            : pull.country || generalMismatch.country,
          planCountry: generalMismatch.country,
          pullCountry: pull.country,
          asset: pull.assetName,
          date: pull.date || generalMismatch.date,
          empSide: generalMismatch.category,
          erSide: pull.rawType,
          minutes: pull.minutes,
          note: `Category mismatch: Daily Planning Sheet has "${generalMismatch.category}" but Timesheet has "${pull.rawType}"${countryNote}`,
          tag: 'mismatch'
        };
        analystFlagged.push(flagItem);
        discrepanciesByType.mismatch++;
        analystFlaggedMinutes += pull.minutes;
        continue;
      }

      // 4. Missing in Daily Planning Sheet
      if (nearMissAssetKeys.has(pull.assetKey)) {
        analystFlaggedMinutes += pull.minutes;
        continue;
      }
      const flagItem: FlaggedTask = {
        id: `flagged-${globalTaskCounter++}`,
        analyst: canonicalName,
        country: pull.country,
        pullCountry: pull.country,
        asset: pull.assetName,
        date: pull.date,
        empSide: '—',
        erSide: pull.rawType,
        minutes: pull.minutes,
        note: `Logged in Data Pull Sheet (Country: ${pull.country || 'N/A'}); no matching entry found in Daily Planning Sheet for ${canonicalName}`,
        tag: 'missing-employer'
      };
      analystFlagged.push(flagItem);
      discrepanciesByType['missing-employer']++;
      analystFlaggedMinutes += pull.minutes;
    }

    // 5. Remaining plan items missing in Data Pull Sheet
    for (const plan of planItems) {
      if (!matchedPlanIds.has(plan.id)) {
        if (nearMissAssetKeys.has(plan.assetKey)) continue;
        const flagItem: FlaggedTask = {
          id: `flagged-${globalTaskCounter++}`,
          analyst: canonicalName,
          country: plan.country,
          planCountry: plan.country,
          asset: plan.assetName,
          date: plan.date,
          empSide: plan.category,
          erSide: '—',
          minutes: 0,
          note: `Selected "${plan.category}"${plan.country ? ` (${plan.country})` : ''} in Daily Planning Sheet; no matching entry found in Data Pull Sheet for ${canonicalName}`,
          tag: 'missing-employee'
        };
        analystFlagged.push(flagItem);
        discrepanciesByType['missing-employee']++;
      }
    }

    analystSummaries.push({
      analystName: canonicalName,
      nameKey,
      cleanCount: analystClean.length,
      flaggedCount: analystFlagged.length,
      flaggedMinutes: Math.round(analystFlaggedMinutes * 10) / 10,
      totalMinutes: Math.round(analystTotalMinutes * 10) / 10,
      totalTasks: analystClean.length + analystFlagged.length,
      discrepanciesByType,
      status: analystFlagged.length === 0 ? 'clean' : 'has-discrepancies'
    });

    allFlagged.push(...analystFlagged);
    allClean.push(...analystClean);
    overallFlaggedMinutes += analystFlaggedMinutes;
    overallTotalMinutes += analystTotalMinutes;
  }

  allFlagged.sort((a, b) =>
    (a.date || '').localeCompare(b.date || '') ||
    a.analyst.localeCompare(b.analyst) ||
    a.asset.localeCompare(b.asset)
  );

  allClean.sort((a, b) =>
    (a.date || '').localeCompare(b.date || '') ||
    a.analyst.localeCompare(b.analyst) ||
    a.asset.localeCompare(b.asset)
  );

  analystSummaries.sort((a, b) => {
    if (a.flaggedCount > 0 && b.flaggedCount === 0) return -1;
    if (a.flaggedCount === 0 && b.flaggedCount > 0) return 1;
    return b.flaggedCount - a.flaggedCount || a.analystName.localeCompare(b.analystName);
  });

  const disabledList = Array.from(disabledSet);

  return {
    selectedWeek: selectedWeekId || 'All Weeks',
    windowStart: effectiveStart,
    windowEnd: effectiveEnd,
    analysts: analystSummaries,
    disabledAnalysts: disabledList,
    flagged: allFlagged,
    clean: allClean,
    flaggedMinutes: Math.round(overallFlaggedMinutes * 10) / 10,
    totalMinutes: Math.round(overallTotalMinutes * 10) / 10,
    totalLines: allFlagged.length + allClean.length,
    employeeName: targetAnalysts.length === 1 ? targetAnalysts[0].canonicalName : `All Analysts (${targetAnalysts.length})`,
    empFile: empFileName,
    erFile: erFileName,
    trackedRowCount: empRowsInScope.length,
    ignoredRowCount: ignoredTimeRows,
    notInPlanningRowCount: notInPlanningRows,
    strictLabels,
    totalRowCount: employeeRows.length,
    runAt: new Date().toLocaleString()
  };
}

export function buildReportMatrix(
  rep: AuditReportData,
  flaggedList: FlaggedTask[]
): (string | number)[][] {
  const rows: (string | number)[][] = [
    [
      'Section',
      'Country',
      'Analyst',
      'Asset Name',
      'Date (DD-MM-YYYY)',
      'Daily Planning Sheet (Category)',
      'Data Pull Sheet (Logged Type)',
      'Minutes',
      'Audit Finding / Note'
    ]
  ];

  flaggedList.forEach((f) => {
    rows.push([
      'Flagged',
      f.country || '—',
      f.analyst,
      f.asset,
      formatDateDDMMYYYY(f.date),
      f.empSide,
      f.erSide,
      f.minutes,
      f.note
    ]);
  });

  rep.clean.forEach((c) => {
    rows.push([
      'Matched Clean',
      c.country || '—',
      c.analyst,
      c.asset,
      formatDateDDMMYYYY(c.date),
      c.category,
      c.category,
      c.minutes,
      'Matches (Status: Done)'
    ]);
  });

  rows.push([]);
  rows.push(['Summary Information']);
  rows.push(['Disabled / Excluded Analysts', rep.disabledAnalysts && rep.disabledAnalysts.length ? rep.disabledAnalysts.join(', ') : 'None']);
  rows.push(['Data Pull Rows Skipped (analyst not in Daily Planning Sheet)', rep.notInPlanningRowCount || 0]);
  rows.push(['Data Pull Rows Ignored (untracked / news / Minimal)', rep.ignoredRowCount || 0]);
  rows.push(['Label Matching', rep.strictLabels ? 'Strict (case / spelling sensitive)' : 'Tolerant (ignores case / spacing)']);
  rows.push(['Week Identifier', rep.selectedWeek]);
  rows.push(['Total Analysts Audited', rep.analysts.length]);
  rows.push(['Data Pull Sheet', rep.empFile]);
  rows.push(['Daily Planning Sheet', rep.erFile]);
  rows.push(['Audit Date Window', `${formatDateDDMMYYYY(rep.windowStart)} to ${formatDateDDMMYYYY(rep.windowEnd)}`]);
  rows.push(['Total Tasks Compared', rep.clean.length + flaggedList.length]);
  rows.push(['Clean Matched Tasks', rep.clean.length]);
  rows.push(['Flagged Tasks (Current View)', flaggedList.length]);
  rows.push(['Flagged Tasks (All)', rep.flagged.length]);
  rows.push(['Flagged Minutes (All)', rep.flaggedMinutes]);
  rows.push(['Total Logged Minutes', rep.totalMinutes]);
  rows.push(['Run Timestamp', rep.runAt]);

  rows.push([]);
  rows.push(['Analyst Roster Breakdown']);
  rows.push(['Analyst Name', 'Clean Tasks', 'Flagged Tasks', 'Flagged Minutes', 'Total Minutes', 'Status']);
  rep.analysts.forEach((a) => {
    rows.push([
      a.analystName,
      a.cleanCount,
      a.flaggedCount,
      a.flaggedMinutes,
      a.totalMinutes,
      a.flaggedCount === 0 ? 'All Clean' : `${a.flaggedCount} Discrepancies`
    ]);
  });

  return rows;
}

export function exportReportAsCsv(rep: AuditReportData, flaggedList: FlaggedTask[]): void {
  const rows = buildReportMatrix(rep, flaggedList);
  const csv = rows
    .map((r) =>
      r
        .map((cell) => {
          const s = String(cell ?? '');
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    )
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerFileDownload(
    blob,
    `ledger-audit-week-${rep.selectedWeek || 'all'}-${formatDateDDMMYYYY(rep.windowStart)}-to-${formatDateDDMMYYYY(rep.windowEnd)}.csv`
  );
}

export function exportReportAsXlsx(rep: AuditReportData, flaggedList: FlaggedTask[]): void {
  const rows = buildReportMatrix(rep, flaggedList);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Audit Report');
  XLSX.writeFile(
    wb,
    `ledger-audit-week-${rep.selectedWeek || 'all'}-${formatDateDDMMYYYY(rep.windowStart)}-to-${formatDateDDMMYYYY(rep.windowEnd)}.xlsx`
  );
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
