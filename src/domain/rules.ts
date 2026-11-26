import {
  ALL_SECTORS,
  Recommendation,
  RecommendationAction,
  RecommendationStatus,
} from './types';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateReturnPct(
  action: RecommendationAction,
  basePrice: number,
  currentPrice: number
): number {
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    return 0;
  }
  const raw =
    action === 'MUA'
      ? ((currentPrice - basePrice) / basePrice) * 100
      : ((basePrice - currentPrice) / basePrice) * 100;
  return round2(raw);
}

export function calculateUpsideToTargetPct(
  action: RecommendationAction,
  basePrice: number,
  targetPrice: number
): number {
  return calculateReturnPct(action, basePrice, targetPrice);
}

export function calculateDownsideRiskPct(
  action: RecommendationAction,
  basePrice: number,
  stopLossPrice: number
): number {
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    return 0;
  }
  const raw =
    action === 'MUA'
      ? ((basePrice - stopLossPrice) / basePrice) * 100
      : ((stopLossPrice - basePrice) / basePrice) * 100;
  return round2(Math.max(0, raw));
}

export function calculateRiskRewardRatio(
  action: RecommendationAction,
  basePrice: number,
  targetPrice: number,
  stopLossPrice: number
): number {
  const reward =
    action === 'MUA' ? targetPrice - basePrice : basePrice - targetPrice;
  const risk =
    action === 'MUA' ? basePrice - stopLossPrice : stopLossPrice - basePrice;
  if (risk <= 0 || reward <= 0) return 0;
  return round2(reward / risk);
}

export function evaluateStatusForPrice(
  action: RecommendationAction,
  targetPrice: number,
  stopLossPrice: number,
  price: number
): RecommendationStatus {
  if (action === 'MUA') {
    if (price >= targetPrice) return 'TARGET_HIT';
    if (price <= stopLossPrice) return 'STOP_LOSS';
    return 'OPEN';
  }
  // Action === 'BAN'
  if (price <= targetPrice) return 'TARGET_HIT';
  if (price >= stopLossPrice) return 'STOP_LOSS';
  return 'OPEN';
}

export interface StatusTransitionResult {
  nextStatus: RecommendationStatus;
  transitioned: boolean;
  closedAt?: string;
  peakReturnPct: number;
}

export function applyPriceUpdateWithRules(
  rec: Pick<
    Recommendation,
    | 'action'
    | 'status'
    | 'basePrice'
    | 'targetPrice'
    | 'stopLossPrice'
    | 'peakReturnPct'
    | 'closedAt'
  >,
  newPrice: number,
  timestampIso: string
): StatusTransitionResult {
  // Once a recommendation has already closed, preserve closed state and peak return
  if (rec.status !== 'OPEN') {
    return {
      nextStatus: rec.status,
      transitioned: false,
      closedAt: rec.closedAt,
      peakReturnPct:
        rec.peakReturnPct ?? calculateReturnPct(rec.action, rec.basePrice, newPrice),
    };
  }

  const currentReturn = calculateReturnPct(rec.action, rec.basePrice, newPrice);
  const nextPeak = round2(Math.max(rec.peakReturnPct ?? currentReturn, currentReturn));

  const evaluated = evaluateStatusForPrice(
    rec.action,
    rec.targetPrice,
    rec.stopLossPrice,
    newPrice
  );

  if (evaluated !== 'OPEN') {
    return {
      nextStatus: evaluated,
      transitioned: true,
      closedAt: timestampIso,
      peakReturnPct: nextPeak,
    };
  }

  return {
    nextStatus: 'OPEN',
    transitioned: false,
    closedAt: undefined,
    peakReturnPct: nextPeak,
  };
}

export interface ClosePositionResult {
  status: 'TARGET_HIT' | 'STOP_LOSS';
  closedAt: string;
  closedPrice: number;
  currentPrice: number;
  peakReturnPct: number;
  returnPct: number;
  closeReason: 'TAKE_PROFIT' | 'STOP_LOSS';
  closeType: 'MANUAL';
}

export function closeRecommendationPosition(
  rec: Pick<
    Recommendation,
    'action' | 'status' | 'basePrice' | 'peakReturnPct'
  >,
  outcome: 'TARGET_HIT' | 'STOP_LOSS',
  closePrice: number,
  timestampIso: string
): ClosePositionResult {
  if (rec.status !== 'OPEN') {
    throw new Error('Khuyến nghị này đã được đóng vị thế trước đó.');
  }
  if (!Number.isFinite(closePrice) || closePrice <= 0) {
    throw new Error('Giá đóng vị thế phải lớn hơn 0.');
  }
  if (!timestampIso || Number.isNaN(Date.parse(timestampIso))) {
    throw new Error('Thời điểm đóng vị thế không hợp lệ.');
  }

  const roundedClosePrice = round2(closePrice);
  const returnPct = calculateReturnPct(rec.action, rec.basePrice, roundedClosePrice);
  const peakReturnPct = round2(
    Math.max(rec.peakReturnPct ?? returnPct, returnPct)
  );

  return {
    status: outcome,
    closedAt: timestampIso,
    closedPrice: roundedClosePrice,
    currentPrice: roundedClosePrice,
    peakReturnPct,
    returnPct,
    closeReason: outcome === 'TARGET_HIT' ? 'TAKE_PROFIT' : 'STOP_LOSS',
    closeType: 'MANUAL',
  };
}

export function getDefaultCloseOutcome(
  rec: Pick<Recommendation, 'action' | 'basePrice' | 'currentPrice'>
): 'TARGET_HIT' | 'STOP_LOSS' {
  return calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice) >= 0
    ? 'TARGET_HIT'
    : 'STOP_LOSS';
}

export function isPriceInBuyZone(
  buyZoneMin: number,
  buyZoneMax: number,
  price: number
): boolean {
  const low = Math.min(buyZoneMin, buyZoneMax);
  const high = Math.max(buyZoneMin, buyZoneMax);
  return price >= low && price <= high;
}

export function calculateHoldingDays(
  createdAt: string,
  closedAt?: string,
  referenceDateIso: string = new Date().toISOString().slice(0, 10)
): number {
  const startMs = Date.parse(createdAt.slice(0, 10));
  const endMs = Date.parse((closedAt ?? referenceDateIso).slice(0, 10));
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return 0;
  const diffDays = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays);
}

export function validateRecommendationInput(input: {
  ticker: string;
  companyName: string;
  action: RecommendationAction;
  buyZoneMin: number;
  buyZoneMax: number;
  basePrice: number;
  currentPrice: number;
  targetPrice: number;
  stopLossPrice: number;
  analyst?: string;
  thesis: string;
}): string[] {
  const errors: string[] = [];
  if (!input.ticker.trim() || !/^[A-Z0-9]{2,6}$/.test(input.ticker.trim().toUpperCase())) {
    errors.push('Mã cổ phiếu phải từ 2–6 ký tự chữ/số (ví dụ: HPG, VCB, FPT).');
  }
  if (!input.companyName.trim()) {
    errors.push('Vui lòng nhập tên doanh nghiệp.');
  }
  if (!input.thesis.trim() || input.thesis.trim().length < 10) {
    errors.push('Vui lòng nhập luận điểm đầu tư tối thiểu 10 ký tự.');
  }
  if (
    !Number.isFinite(input.basePrice) ||
    input.basePrice <= 0 ||
    !Number.isFinite(input.currentPrice) ||
    input.currentPrice <= 0 ||
    !Number.isFinite(input.targetPrice) ||
    input.targetPrice <= 0 ||
    !Number.isFinite(input.stopLossPrice) ||
    input.stopLossPrice <= 0
  ) {
    errors.push('Các mức giá (khuyến nghị, hiện tại, mục tiêu, cắt lỗ) phải lớn hơn 0.');
  }
  if (input.buyZoneMin <= 0 || input.buyZoneMax <= 0 || input.buyZoneMin > input.buyZoneMax) {
    errors.push('Vùng mua/bán không hợp lệ (giá thấp nhất phải <= giá cao nhất).');
  }
  if (input.action === 'MUA') {
    if (input.targetPrice <= input.basePrice) {
      errors.push('Khuyến nghị MUA yêu cầu Giá mục tiêu lớn hơn Giá khuyến nghị.');
    }
    if (input.stopLossPrice >= input.basePrice) {
      errors.push('Khuyến nghị MUA yêu cầu Giá cắt lỗ thấp hơn Giá khuyến nghị.');
    }
  } else {
    if (input.targetPrice >= input.basePrice) {
      errors.push('Khuyến nghị BÁN yêu cầu Giá mục tiêu thấp hơn Giá khuyến nghị.');
    }
    if (input.stopLossPrice <= input.basePrice) {
      errors.push('Khuyến nghị BÁN yêu cầu Giá cắt lỗ cao hơn Giá khuyến nghị.');
    }
  }
  return errors;
}

export function toggleIdInSelection(selectedIds: string[], id: string): string[] {
  if (selectedIds.includes(id)) {
    return selectedIds.filter((item) => item !== id);
  }
  return [...selectedIds, id];
}

export function areAllVisibleSelected(
  selectedIds: string[],
  visibleIds: string[]
): boolean {
  if (visibleIds.length === 0) return false;
  const selectedSet = new Set(selectedIds);
  return visibleIds.every((id) => selectedSet.has(id));
}

export function toggleSelectAllVisible(
  selectedIds: string[],
  visibleIds: string[]
): string[] {
  if (visibleIds.length === 0) return selectedIds;
  const visibleSet = new Set(visibleIds);
  if (areAllVisibleSelected(selectedIds, visibleIds)) {
    return selectedIds.filter((id) => !visibleSet.has(id));
  }
  const merged = new Set(selectedIds);
  for (const id of visibleIds) {
    merged.add(id);
  }
  return Array.from(merged);
}

export function pruneSelectedIds<T extends { id: string }>(
  selectedIds: string[],
  recommendations: T[]
): string[] {
  const validSet = new Set(recommendations.map((r) => r.id));
  return selectedIds.filter((id) => validSet.has(id));
}

export function deleteRecommendationsByIds<T extends { id: string }>(
  recommendations: T[],
  targetIds: string[]
): { remaining: T[]; deletedCount: number } {
  const targetSet = new Set(targetIds);
  if (targetSet.size === 0) {
    return { remaining: recommendations, deletedCount: 0 };
  }
  const remaining = recommendations.filter((r) => !targetSet.has(r.id));
  return {
    remaining,
    deletedCount: recommendations.length - remaining.length,
  };
}

export function mergeSectorFilterOptions(
  recommendations: Array<Pick<Recommendation, 'sector'>>
): string[] {
  const seen = new Set<string>(ALL_SECTORS);
  const extra: string[] = [];
  for (const r of recommendations) {
    if (r.sector && !seen.has(r.sector)) {
      seen.add(r.sector);
      extra.push(r.sector);
    }
  }
  return [...ALL_SECTORS, ...extra.sort()];
}

