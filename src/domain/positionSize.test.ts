import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePositionSize } from './positionSize';

test('OCB 5% risk without weight cap (100%) matches 9,500 shares and 99.56% actual weight', () => {
  const res = calculatePositionSize({
    capitalVnd: 100_000_000,
    entryPriceVnd: 10_480,
    stopLossVnd: 10_190,
    targetPriceVnd: 10_800,
    riskPct: 5,
    targetWeightPct: 100,
  });

  assert.equal(res.isValid, true);
  assert.equal(res.recommendedShares, 9500);
  assert.equal(res.lots, 95);
  assert.equal(res.orderValueVnd, 99_560_000);
  assert.equal(res.actualWeightPct, 99.56);
  assert.equal(res.riskBudgetVnd, 5_000_000);
  assert.equal(res.riskOnTotalCapitalPct, 5);
  assert.equal(res.lossAtStopVnd, -2_755_000);
  assert.equal(res.profitAtTargetVnd, 3_040_000);
  assert.equal(res.rrRatio, 1.1);
  assert.equal(res.limitingFactor, 'TOTAL_CAPITAL');
});

test('OCB 20% target weight + 1% risk on allocated capital (20M) -> 200,000 VND risk budget, 600 shares, 6.29% actual weight', () => {
  const res = calculatePositionSize({
    capitalVnd: 100_000_000,
    entryPriceVnd: 10_480,
    stopLossVnd: 10_190,
    targetPriceVnd: 10_800,
    riskPct: 1,
    targetWeightPct: 20,
  });

  assert.equal(res.isValid, true);
  assert.equal(res.targetWeightPct, 20);
  assert.equal(res.targetAllocationVnd, 20_000_000);
  assert.equal(res.riskBudgetVnd, 200_000);
  assert.equal(res.riskOnTotalCapitalPct, 0.2);
  assert.equal(res.sharesByRisk, 600);
  assert.equal(res.sharesByWeight, 1900);
  assert.equal(res.recommendedShares, 600);
  assert.equal(res.lots, 6);
  assert.equal(res.orderValueVnd, 6_288_000);
  assert.equal(res.actualWeightPct, 6.29);
  assert.equal(res.lossAtStopVnd, -174_000);
  assert.equal(res.profitAtTargetVnd, 192_000);
  assert.equal(res.limitingFactor, 'RISK_BUDGET');
});

test('OCB 20% target weight + 5% risk on allocated capital (20M) -> 1,000,000 VND risk budget, capped at target weight (1,900 shares, 19.91%)', () => {
  const res = calculatePositionSize({
    capitalVnd: 100_000_000,
    entryPriceVnd: 10_480,
    stopLossVnd: 10_190,
    targetPriceVnd: 10_800,
    riskPct: 5,
    targetWeightPct: 20,
  });

  assert.equal(res.isValid, true);
  assert.equal(res.targetAllocationVnd, 20_000_000);
  assert.equal(res.riskBudgetVnd, 1_000_000);
  assert.equal(res.riskOnTotalCapitalPct, 1);
  assert.equal(res.sharesByRisk, 3400);
  assert.equal(res.sharesByWeight, 1900);
  assert.equal(res.recommendedShares, 1900);
  assert.equal(res.orderValueVnd, 19_912_000);
  assert.equal(res.actualWeightPct, 19.91);
  assert.equal(res.lossAtStopVnd, -551_000);
  assert.equal(res.profitAtTargetVnd, 608_000);
  assert.equal(res.limitingFactor, 'TARGET_WEIGHT');
});

test('Rejects invalid targetWeightPct and stop-loss >= entryPrice', () => {
  const badStop = calculatePositionSize({
    capitalVnd: 100_000_000,
    entryPriceVnd: 10_480,
    stopLossVnd: 10_500,
    targetPriceVnd: 11_000,
    riskPct: 1,
    targetWeightPct: 20,
  });
  assert.equal(badStop.isValid, false);
  assert.ok(badStop.error);

  const badWeight = calculatePositionSize({
    capitalVnd: 100_000_000,
    entryPriceVnd: 10_480,
    stopLossVnd: 10_190,
    targetPriceVnd: 10_800,
    riskPct: 1,
    targetWeightPct: 0,
  });
  assert.equal(badWeight.isValid, false);
  assert.ok(badWeight.error);
});
