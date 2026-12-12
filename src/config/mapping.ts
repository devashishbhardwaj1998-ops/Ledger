export type Axis = 'production' | 'review';

export interface CategoryDef {
  axis: Axis;
  planLabel: string;
  timeCode: string | null;
  tracked: boolean;
  allowAnyColumn?: boolean;
}

export const CATEGORY_DEFS: CategoryDef[] = [
  { axis: 'production', planLabel: 'Full',    timeCode: 'full',        tracked: true },
  { axis: 'production', planLabel: 'Limited', timeCode: 'limited',     tracked: true },
  { axis: 'production', planLabel: 'Semi',    timeCode: 'semiCurated', tracked: true },

  { axis: 'production', planLabel: 'Update (full)',    timeCode: 'updatedFull',    tracked: true },
  { axis: 'production', planLabel: 'Update (limited)', timeCode: 'updatedLimited', tracked: true },

  { axis: 'review', planLabel: 'Full first',    timeCode: 'firstReview',            tracked: true },
  { axis: 'review', planLabel: 'Full final',    timeCode: 'finalReviewFull',        tracked: true },
  { axis: 'review', planLabel: 'Limited final', timeCode: 'finalReviewLimited',     tracked: true },
  { axis: 'review', planLabel: 'Semi Final',    timeCode: 'finalReviewSemiCurated', tracked: true },

  { axis: 'review', planLabel: 'Update R (full)',    timeCode: 'updatedReviewFull',    tracked: true, allowAnyColumn: true },
  { axis: 'review', planLabel: 'Update R (limited)', timeCode: 'updatedReviewLimited', tracked: true, allowAnyColumn: true },

  { axis: 'production', planLabel: 'Minimal',      timeCode: 'minimal',                 tracked: false },
  { axis: 'production', planLabel: 'In the news',  timeCode: 'partialNews',             tracked: false },
  { axis: 'production', planLabel: 'Full news',    timeCode: 'fullNews',                tracked: false },
  { axis: 'review',     planLabel: 'Mini-update',  timeCode: 'partialNewsReview',       tracked: false },
  { axis: 'review',     planLabel: 'Full news rev',timeCode: 'fullNewsReview',          tracked: false },
  { axis: 'production', planLabel: 'Update (LtF)', timeCode: 'conversionLimitedToFull', tracked: false }
];

export const DEFAULT_STRICT_LABELS = true;

const PLACEHOLDERS = new Set(['', '-', '—', '–', 'n/a', 'na', 'none', '0']);

const IGNORED_EXACT_LOOSE = new Set([
  'minimal',
  'inthenews',
  'inthenws',
  'news',
  'partialnews',
  'fullnews',
  'partialnewsreview',
  'fullnewsreview',
  'miniupdate',
  'updateltf',
  'conversionlimitedtofull'
]);

const loose = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export type LabelSide = 'plan' | 'time';

export interface LabelResolution {
  category: string | null;
  axis: Axis | null;
  ignored: boolean;
  nearMiss: { suggestion: string } | null;
}

function labelOf(def: CategoryDef, side: LabelSide): string | null {
  return side === 'plan' ? def.planLabel : def.timeCode;
}

function columnMatchesDef(def: CategoryDef, axis: Axis | null): boolean {
  if (!axis) return true;
  if (def.axis === axis) return true;
  if (def.allowAnyColumn) return true;
  return false;
}

export function resolveLabel(
  raw: unknown,
  side: LabelSide,
  axis: Axis | null,
  strict: boolean
): LabelResolution {
  const ignoredRes: LabelResolution = { category: null, axis: null, ignored: true, nearMiss: null };
  const text = String(raw ?? '').trim();
  const lowerTrimmed = text.toLowerCase();
  if (!text || PLACEHOLDERS.has(lowerTrimmed)) return ignoredRes;

  const compact = loose(text);
  if (IGNORED_EXACT_LOOSE.has(compact)) return ignoredRes;

  const candidates = CATEGORY_DEFS.filter((d) => labelOf(d, side) !== null);

  const exactHit = candidates.find(
    (d) => columnMatchesDef(d, axis) && text === labelOf(d, side)!
  );
  if (exactHit) {
    if (!exactHit.tracked) return ignoredRes;
    return { category: exactHit.planLabel, axis: exactHit.axis, ignored: false, nearMiss: null };
  }

  const trackedCandidates = candidates.filter((d) => d.tracked);
  const compactSameColHit = trackedCandidates.find(
    (d) => columnMatchesDef(d, axis) && loose(labelOf(d, side)!) === compact
  );

  if (compactSameColHit) {
    if (!strict) {
      return {
        category: compactSameColHit.planLabel,
        axis: compactSameColHit.axis,
        ignored: false,
        nearMiss: null
      };
    }
    return {
      category: null,
      axis: null,
      ignored: false,
      nearMiss: { suggestion: labelOf(compactSameColHit, side)! }
    };
  }

  const compactAnyColHit = trackedCandidates.find(
    (d) => loose(labelOf(d, side)!) === compact
  );
  if (compactAnyColHit && axis) {
    return {
      category: null,
      axis: null,
      ignored: false,
      nearMiss: {
        suggestion: `${compactAnyColHit.planLabel} (in ${compactAnyColHit.axis === 'review' ? 'Review' : 'Production'} column)`
      }
    };
  }

  const editDistance = (a: string, b: string): number => {
    const m = a.length;
    const n = b.length;
    if (Math.abs(m - n) > 2) return 99;
    const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const temp = dp[j];
        if (a[i - 1] === b[j - 1]) {
          dp[j] = prev;
        } else {
          dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
        }
        prev = temp;
      }
    }
    return dp[n];
  };

  if (compact.length >= 4) {
    let bestDef: CategoryDef | null = null;
    let bestDist = 3;
    for (const d of trackedCandidates) {
      const targetCompact = loose(labelOf(d, side)!);
      const dist = editDistance(compact, targetCompact);
      if (dist < bestDist) {
        bestDist = dist;
        bestDef = d;
      }
    }
    if (bestDef && bestDist <= 2) {
      return {
        category: null,
        axis: null,
        ignored: false,
        nearMiss: { suggestion: labelOf(bestDef, side)! }
      };
    }
  }

  const untrackedCandidates = candidates.filter((d) => !d.tracked);
  const untrackedHit = untrackedCandidates.find((d) => loose(labelOf(d, side)!) === compact);
  if (untrackedHit) {
    return ignoredRes;
  }

  return ignoredRes;
}

export const TRACKED_DEFS = CATEGORY_DEFS.filter((d) => d.tracked);
