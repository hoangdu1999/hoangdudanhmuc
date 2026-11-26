export interface PositionSizeInput {
  capitalVnd: number;
  entryPriceVnd: number;
  stopLossVnd: number;
  targetPriceVnd: number;
  riskPct: number;
  targetWeightPct?: number;
  lotSize?: number;
}

export interface PositionSizeResult {
  isValid: boolean;
  error?: string;
  recommendedShares: number;
  lots: number;
  sharesByRisk: number;
  sharesByWeight: number;
  orderValueVnd: number;
  targetWeightPct: number;
  targetAllocationVnd: number;
  actualWeightPct: number;
  capitalUsagePct: number;
  riskBudgetVnd: number;
  riskOnTotalCapitalPct: number;
  lossAtStopVnd: number;
  profitAtTargetVnd: number;
  riskPerShareVnd: number;
  rewardPerShareVnd: number;
  rrRatio: number | null;
  limitingFactor: 'RISK_BUDGET' | 'TARGET_WEIGHT' | 'TOTAL_CAPITAL' | 'NONE';
}

function emptyInvalidResult(
  error: string,
  targetWeightPct = 100
): PositionSizeResult {
  return {
    isValid: false,
    error,
    recommendedShares: 0,
    lots: 0,
    sharesByRisk: 0,
    sharesByWeight: 0,
    orderValueVnd: 0,
    targetWeightPct,
    targetAllocationVnd: 0,
    actualWeightPct: 0,
    capitalUsagePct: 0,
    riskBudgetVnd: 0,
    riskOnTotalCapitalPct: 0,
    lossAtStopVnd: 0,
    profitAtTargetVnd: 0,
    riskPerShareVnd: 0,
    rewardPerShareVnd: 0,
    rrRatio: null,
    limitingFactor: 'NONE',
  };
}

export function calculatePositionSize(
  input: PositionSizeInput
): PositionSizeResult {
  const lotSize = input.lotSize ?? 100;
  const targetWeightPct = input.targetWeightPct ?? 100;
  const { capitalVnd, entryPriceVnd, stopLossVnd, targetPriceVnd, riskPct } = input;

  if (!Number.isFinite(capitalVnd) || capitalVnd <= 0) {
    return emptyInvalidResult('Tổng vốn đầu tư phải lớn hơn 0 đồng.', targetWeightPct);
  }

  if (!Number.isFinite(entryPriceVnd) || entryPriceVnd <= 0) {
    return emptyInvalidResult('Giá mua phải lớn hơn 0 đồng/cổ phiếu.', targetWeightPct);
  }

  if (!Number.isFinite(stopLossVnd) || stopLossVnd <= 0 || stopLossVnd >= entryPriceVnd) {
    return emptyInvalidResult(
      'Giá cắt lỗ phải lớn hơn 0 và thấp hơn giá mua.',
      targetWeightPct
    );
  }

  if (!Number.isFinite(riskPct) || riskPct <= 0 || riskPct > 100) {
    return emptyInvalidResult(
      'Mức rủi ro chấp nhận phải nằm trong khoảng 0% – 100%.',
      targetWeightPct
    );
  }

  if (!Number.isFinite(targetWeightPct) || targetWeightPct <= 0 || targetWeightPct > 100) {
    return emptyInvalidResult(
      'Tỷ trọng dự kiến phải nằm trong khoảng > 0% đến 100%.',
      targetWeightPct
    );
  }

  const targetAllocationVnd = Math.round(capitalVnd * (targetWeightPct / 100));
  // Risk budget is calculated on the allocated capital for this ticker, not total portfolio capital
  const riskBudgetVnd = Math.round(targetAllocationVnd * (riskPct / 100));
  const riskOnTotalCapitalPct =
    Math.round(((riskBudgetVnd / capitalVnd) * 100 + Number.EPSILON) * 100) / 100;
  const riskPerShareVnd = entryPriceVnd - stopLossVnd;

  const rawSharesByRisk = riskBudgetVnd / riskPerShareVnd;
  const rawSharesByWeight = targetAllocationVnd / entryPriceVnd;
  const rawSharesByCapital = capitalVnd / entryPriceVnd;

  const sharesByRisk = Math.floor(rawSharesByRisk / lotSize) * lotSize;
  const sharesByWeight = Math.floor(rawSharesByWeight / lotSize) * lotSize;

  let limitingFactor: 'RISK_BUDGET' | 'TARGET_WEIGHT' | 'TOTAL_CAPITAL' =
    'RISK_BUDGET';
  if (rawSharesByRisk < rawSharesByWeight && rawSharesByRisk <= rawSharesByCapital) {
    limitingFactor = 'RISK_BUDGET';
  } else if (targetWeightPct < 100 && rawSharesByWeight <= rawSharesByRisk) {
    limitingFactor = 'TARGET_WEIGHT';
  } else if (rawSharesByRisk <= rawSharesByCapital) {
    limitingFactor = 'RISK_BUDGET';
  } else {
    limitingFactor = 'TOTAL_CAPITAL';
  }

  const rawShares = Math.min(rawSharesByRisk, rawSharesByWeight, rawSharesByCapital);
  const lots = Math.floor(rawShares / lotSize);
  const recommendedShares = lots * lotSize;

  const orderValueVnd = Math.round(recommendedShares * entryPriceVnd);
  const actualWeightPct =
    Math.round(((orderValueVnd / capitalVnd) * 100 + Number.EPSILON) * 100) / 100;
  const lossAtStopVnd = -Math.round(recommendedShares * riskPerShareVnd);

  const rewardPerShareVnd =
    Number.isFinite(targetPriceVnd) && targetPriceVnd > entryPriceVnd
      ? targetPriceVnd - entryPriceVnd
      : 0;
  const profitAtTargetVnd = Math.round(recommendedShares * rewardPerShareVnd);
  const rrRatio =
    rewardPerShareVnd > 0 && riskPerShareVnd > 0
      ? Math.round((rewardPerShareVnd / riskPerShareVnd + Number.EPSILON) * 100) / 100
      : null;

  return {
    isValid: true,
    recommendedShares,
    lots,
    sharesByRisk,
    sharesByWeight,
    orderValueVnd,
    targetWeightPct,
    targetAllocationVnd,
    actualWeightPct,
    capitalUsagePct: actualWeightPct,
    riskBudgetVnd,
    riskOnTotalCapitalPct,
    lossAtStopVnd,
    profitAtTargetVnd,
    riskPerShareVnd,
    rewardPerShareVnd,
    rrRatio,
    limitingFactor,
  };
}

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount));
}
