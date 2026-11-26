import {
  calculateHoldingDays,
  calculateReturnPct,
  round2,
} from './rules';
import {
  AnalystPerformanceRow,
  DashboardSummary,
  PerformanceReport,
  PeriodPerformanceRow,
  Recommendation,
  SectorPerformanceRow,
} from './types';

export function computeDashboardSummary(
  recommendations: Recommendation[]
): DashboardSummary {
  const published = recommendations.filter((r) => r.publishStatus === 'PUBLISHED');
  const drafts = recommendations.filter((r) => r.publishStatus === 'DRAFT').length;
  const open = published.filter((r) => r.status === 'OPEN').length;
  const targetHit = published.filter((r) => r.status === 'TARGET_HIT').length;
  const stopLoss = published.filter((r) => r.status === 'STOP_LOSS').length;
  const closed = targetHit + stopLoss;

  const winRatePct = closed > 0 ? round2((targetHit / closed) * 100) : 0;
  const totalReturn = published.reduce(
    (sum, r) => sum + calculateReturnPct(r.action, r.basePrice, r.currentPrice),
    0
  );
  const avgReturnPct = published.length > 0 ? round2(totalReturn / published.length) : 0;

  return {
    total: published.length,
    open,
    targetHit,
    stopLoss,
    drafts,
    winRatePct,
    avgReturnPct,
  };
}

export interface AnalyticsFilterOptions {
  quarter?: string; // e.g., 'ALL' | '2026-Q1' | '2026-Q2' | '2026-Q3' | '2026-Q4'
  sector?: string; // 'ALL' or sector name
  analyst?: string; // 'ALL' or analyst name
  closedOnly?: boolean;
  referenceDateIso?: string;
}

export function getMonthKey(dateIso: string): string {
  return dateIso.slice(0, 7); // YYYY-MM
}

export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  return `Tháng ${Number(month)}/${year}`;
}

export function getQuarterKey(dateIso: string): string {
  const year = dateIso.slice(0, 4);
  const month = Number(dateIso.slice(5, 7));
  const q = Math.floor((month - 1) / 3) + 1;
  return `${year}-Q${q}`;
}

export function formatQuarterLabel(quarterKey: string): string {
  const [year, qPart] = quarterKey.split('-');
  return `Quý ${qPart.replace('Q', '')}/${year}`;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return round2((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return round2(sorted[mid]);
}

function buildPeriodRow(
  key: string,
  label: string,
  items: Recommendation[]
): PeriodPerformanceRow {
  const open = items.filter((r) => r.status === 'OPEN').length;
  const targetHit = items.filter((r) => r.status === 'TARGET_HIT').length;
  const stopLoss = items.filter((r) => r.status === 'STOP_LOSS').length;
  const closed = targetHit + stopLoss;
  const winRatePct = closed > 0 ? round2((targetHit / closed) * 100) : 0;

  let totalRet = 0;
  let bestTicker: string | null = null;
  let bestReturnPct: number | null = null;

  for (const r of items) {
    const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
    totalRet += ret;
    if (bestReturnPct === null || ret > bestReturnPct) {
      bestReturnPct = ret;
      bestTicker = r.ticker;
    }
  }

  return {
    key,
    label,
    total: items.length,
    open,
    targetHit,
    stopLoss,
    winRatePct,
    avgReturnPct: items.length > 0 ? round2(totalRet / items.length) : 0,
    cumulativeReturnPct: round2(totalRet),
    bestTicker,
    bestReturnPct,
  };
}

export function computePerformanceReport(
  recommendations: Recommendation[],
  options: AnalyticsFilterOptions = {}
): PerformanceReport {
  const refDate = options.referenceDateIso ?? new Date().toISOString().slice(0, 10);

  let pool = recommendations.filter((r) => r.publishStatus === 'PUBLISHED');

  if (options.quarter && options.quarter !== 'ALL') {
    pool = pool.filter((r) => getQuarterKey(r.createdAt) === options.quarter);
  }
  if (options.sector && options.sector !== 'ALL') {
    pool = pool.filter((r) => r.sector === options.sector);
  }
  if (options.analyst && options.analyst !== 'ALL') {
    pool = pool.filter((r) => r.analyst === options.analyst);
  }
  if (options.closedOnly) {
    pool = pool.filter((r) => r.status !== 'OPEN');
  }

  const open = pool.filter((r) => r.status === 'OPEN').length;
  const targetHit = pool.filter((r) => r.status === 'TARGET_HIT').length;
  const stopLoss = pool.filter((r) => r.status === 'STOP_LOSS').length;
  const closed = targetHit + stopLoss;
  const winRatePct = closed > 0 ? round2((targetHit / closed) * 100) : 0;

  const returns = pool.map((r) =>
    calculateReturnPct(r.action, r.basePrice, r.currentPrice)
  );
  const avgReturnPct =
    returns.length > 0
      ? round2(returns.reduce((a, b) => a + b, 0) / returns.length)
      : 0;
  const medianReturnPct = computeMedian(returns);

  let bestTicker: string | null = null;
  let bestReturnPct: number | null = null;
  let worstTicker: string | null = null;
  let worstReturnPct: number | null = null;

  const positiveReturns: number[] = [];
  const negativeReturns: number[] = [];
  let totalHoldingDays = 0;

  for (const r of pool) {
    const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
    if (bestReturnPct === null || ret > bestReturnPct) {
      bestReturnPct = ret;
      bestTicker = r.ticker;
    }
    if (worstReturnPct === null || ret < worstReturnPct) {
      worstReturnPct = ret;
      worstTicker = r.ticker;
    }
    if (ret > 0) positiveReturns.push(ret);
    if (ret < 0) negativeReturns.push(Math.abs(ret));
    totalHoldingDays += calculateHoldingDays(r.createdAt, r.closedAt, refDate);
  }

  const avgWin =
    positiveReturns.length > 0
      ? positiveReturns.reduce((a, b) => a + b, 0) / positiveReturns.length
      : 0;
  const avgLoss =
    negativeReturns.length > 0
      ? negativeReturns.reduce((a, b) => a + b, 0) / negativeReturns.length
      : 0;
  const payoffRatio = avgLoss > 0 ? round2(avgWin / avgLoss) : avgWin > 0 ? 9.99 : 0;

  // Group by Month
  const monthMap = new Map<string, Recommendation[]>();
  for (const r of pool) {
    const key = getMonthKey(r.createdAt);
    const list = monthMap.get(key) ?? [];
    list.push(r);
    monthMap.set(key, list);
  }
  const byMonth: PeriodPerformanceRow[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, items]) => buildPeriodRow(key, formatMonthLabel(key), items));

  // Group by Quarter
  const quarterMap = new Map<string, Recommendation[]>();
  for (const r of pool) {
    const key = getQuarterKey(r.createdAt);
    const list = quarterMap.get(key) ?? [];
    list.push(r);
    quarterMap.set(key, list);
  }
  const byQuarter: PeriodPerformanceRow[] = Array.from(quarterMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, items]) => buildPeriodRow(key, formatQuarterLabel(key), items));

  // Group by Sector
  const sectorMap = new Map<string, Recommendation[]>();
  for (const r of pool) {
    const list = sectorMap.get(r.sector) ?? [];
    list.push(r);
    sectorMap.set(r.sector, list);
  }
  const bySector: SectorPerformanceRow[] = Array.from(sectorMap.entries())
    .map(([sector, items]) => {
      const sOpen = items.filter((r) => r.status === 'OPEN').length;
      const sWin = items.filter((r) => r.status === 'TARGET_HIT').length;
      const sLoss = items.filter((r) => r.status === 'STOP_LOSS').length;
      const sClosed = sWin + sLoss;
      let sumRet = 0;
      let bTicker: string | null = null;
      let bRet: number | null = null;
      let wTicker: string | null = null;
      let wRet: number | null = null;
      for (const r of items) {
        const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
        sumRet += ret;
        if (bRet === null || ret > bRet) {
          bRet = ret;
          bTicker = r.ticker;
        }
        if (wRet === null || ret < wRet) {
          wRet = ret;
          wTicker = r.ticker;
        }
      }
      return {
        sector,
        total: items.length,
        open: sOpen,
        targetHit: sWin,
        stopLoss: sLoss,
        winRatePct: sClosed > 0 ? round2((sWin / sClosed) * 100) : 0,
        avgReturnPct: items.length > 0 ? round2(sumRet / items.length) : 0,
        bestTicker: bTicker,
        bestReturnPct: bRet,
        worstTicker: wTicker,
        worstReturnPct: wRet,
      };
    })
    .sort((a, b) => b.avgReturnPct - a.avgReturnPct);

  // Group by Analyst
  const analystMap = new Map<string, Recommendation[]>();
  for (const r of pool) {
    const list = analystMap.get(r.analyst) ?? [];
    list.push(r);
    analystMap.set(r.analyst, list);
  }
  const byAnalyst: AnalystPerformanceRow[] = Array.from(analystMap.entries())
    .map(([analyst, items]) => {
      const aOpen = items.filter((r) => r.status === 'OPEN').length;
      const aWin = items.filter((r) => r.status === 'TARGET_HIT').length;
      const aLoss = items.filter((r) => r.status === 'STOP_LOSS').length;
      const aClosed = aWin + aLoss;
      let sumRet = 0;
      let sumDays = 0;
      let topTicker: string | null = null;
      let topRet: number | null = null;
      for (const r of items) {
        const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
        sumRet += ret;
        sumDays += calculateHoldingDays(r.createdAt, r.closedAt, refDate);
        if (topRet === null || ret > topRet) {
          topRet = ret;
          topTicker = r.ticker;
        }
      }
      return {
        analyst,
        analystRole: items[0]?.analystRole ?? 'Chuyên viên phân tích',
        total: items.length,
        open: aOpen,
        targetHit: aWin,
        stopLoss: aLoss,
        winRatePct: aClosed > 0 ? round2((aWin / aClosed) * 100) : 0,
        avgReturnPct: items.length > 0 ? round2(sumRet / items.length) : 0,
        avgHoldingDays: items.length > 0 ? Math.round(sumDays / items.length) : 0,
        topPickTicker: topTicker,
        topPickReturnPct: topRet,
      };
    })
    .sort((a, b) => b.winRatePct - a.winRatePct || b.avgReturnPct - a.avgReturnPct);

  return {
    overview: {
      total: pool.length,
      open,
      targetHit,
      stopLoss,
      winRatePct,
      avgReturnPct,
      medianReturnPct,
      bestTicker,
      bestReturnPct,
      worstTicker,
      worstReturnPct,
      avgHoldingDays: pool.length > 0 ? Math.round(totalHoldingDays / pool.length) : 0,
      payoffRatio,
    },
    byMonth,
    byQuarter,
    bySector,
    byAnalyst,
  };
}
