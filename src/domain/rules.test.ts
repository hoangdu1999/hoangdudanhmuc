import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPriceUpdateWithRules,
  areAllVisibleSelected,
  calculateReturnPct,
  calculateRiskRewardRatio,
  closeRecommendationPosition,
  deleteRecommendationsByIds,
  evaluateStatusForPrice,
  getDefaultCloseOutcome,
  mergeSectorFilterOptions,
  pruneSelectedIds,
  toggleIdInSelection,
  toggleSelectAllVisible,
  validateRecommendationInput,
} from './rules';
import { computeDashboardSummary, computePerformanceReport } from './analytics';
import { ALL_SECTORS, Recommendation, STANDARD_SECTORS } from './types';

function makeMockRec(overrides: Partial<Recommendation> = {}): Recommendation {
  return {
    id: 'rec-1',
    ticker: 'HPG',
    companyName: 'Tập đoàn Hòa Phát',
    exchange: 'HOSE',
    sector: 'Thép & Vật liệu',
    action: 'MUA',
    analyst: 'Nguyễn Minh Tuấn',
    analystRole: 'Trưởng phòng Phân tích',
    publishStatus: 'PUBLISHED',
    status: 'OPEN',
    createdAt: '2026-08-10',
    buyZoneMin: 26.5,
    buyZoneMax: 27.5,
    basePrice: 27.0,
    currentPrice: 27.0,
    targetPrice: 29.0,
    stopLossPrice: 25.5,
    peakReturnPct: 0,
    thesis: 'Sản lượng thép HRC phục hồi mạnh mẽ trong nửa cuối năm.',
    risks: 'Biến động giá nguyên liệu quặng sắt và than cốc.',
    technicals: {
      rsi14: 58,
      macdSignal: 'Tích cực',
      ma20: 26.8,
      ma50: 26.1,
      volumeRatio: 1.35,
      pe: 12.4,
      pb: 1.45,
      roe: 13.8,
    },
    priceHistory: [],
    lastSyncedAt: '2026-11-17T08:00:00Z',
    priceSource: 'Seed',
    ...overrides,
  };
}

test('calculateReturnPct handles MUA and BAN actions accurately', () => {
  assert.equal(calculateReturnPct('MUA', 27.0, 29.1), 7.78);
  assert.equal(calculateReturnPct('MUA', 63.0, 59.8), -5.08);
  assert.equal(calculateReturnPct('BAN', 100.0, 90.0), 10.0);
  assert.equal(calculateReturnPct('BAN', 100.0, 105.0), -5.0);
});

test('evaluateStatusForPrice triggers TARGET_HIT and STOP_LOSS for MUA and BAN', () => {
  assert.equal(evaluateStatusForPrice('MUA', 29.0, 25.5, 29.0), 'TARGET_HIT');
  assert.equal(evaluateStatusForPrice('MUA', 29.0, 25.5, 25.5), 'STOP_LOSS');
  assert.equal(evaluateStatusForPrice('MUA', 29.0, 25.5, 27.8), 'OPEN');

  assert.equal(evaluateStatusForPrice('BAN', 85.0, 105.0, 84.5), 'TARGET_HIT');
  assert.equal(evaluateStatusForPrice('BAN', 85.0, 105.0, 105.2), 'STOP_LOSS');
  assert.equal(evaluateStatusForPrice('BAN', 85.0, 105.0, 95.0), 'OPEN');
});

test('applyPriceUpdateWithRules transitions open recommendation and preserves closed status', () => {
  const openRec = makeMockRec();
  const hitResult = applyPriceUpdateWithRules(openRec, 29.2, '2026-11-17T10:00:00Z');
  assert.equal(hitResult.nextStatus, 'TARGET_HIT');
  assert.equal(hitResult.transitioned, true);
  assert.equal(hitResult.closedAt, '2026-11-17T10:00:00Z');
  assert.equal(hitResult.peakReturnPct, 8.15);

  const alreadyClosed = makeMockRec({
    status: 'STOP_LOSS',
    closedAt: '2026-10-05T09:30:00Z',
    peakReturnPct: 2.0,
  });
  const subsequentTick = applyPriceUpdateWithRules(alreadyClosed, 30.0, '2026-11-17T10:00:00Z');
  assert.equal(subsequentTick.nextStatus, 'STOP_LOSS');
  assert.equal(subsequentTick.transitioned, false);
  assert.equal(subsequentTick.closedAt, '2026-10-05T09:30:00Z');
  assert.equal(subsequentTick.peakReturnPct, 2.0);
});

test('closeRecommendationPosition closes position for Chốt lời and Cắt lỗ and records timestamp from that moment', () => {
  const openBuy = makeMockRec({
    ticker: 'OCB',
    action: 'MUA',
    basePrice: 10.48,
    currentPrice: 10.72,
    targetPrice: 10.8,
    stopLossPrice: 10.19,
    peakReturnPct: 2.0,
  });
  const takeProfit = closeRecommendationPosition(
    openBuy,
    'TARGET_HIT',
    10.75,
    '2026-11-17T14:25:30.000Z'
  );
  assert.equal(takeProfit.status, 'TARGET_HIT');
  assert.equal(takeProfit.closedAt, '2026-11-17T14:25:30.000Z');
  assert.equal(takeProfit.closedPrice, 10.75);
  assert.equal(takeProfit.currentPrice, 10.75);
  assert.equal(takeProfit.returnPct, 2.58);
  assert.equal(takeProfit.peakReturnPct, 2.58);
  assert.equal(takeProfit.closeReason, 'TAKE_PROFIT');
  assert.equal(takeProfit.closeType, 'MANUAL');

  const openSell = makeMockRec({
    ticker: 'PVD',
    action: 'BAN',
    basePrice: 30.0,
    currentPrice: 31.2,
    targetPrice: 27.0,
    stopLossPrice: 31.5,
    peakReturnPct: 1.5,
  });
  const stopLoss = closeRecommendationPosition(
    openSell,
    'STOP_LOSS',
    31.2,
    '2026-11-17T15:00:00.000Z'
  );
  assert.equal(stopLoss.status, 'STOP_LOSS');
  assert.equal(stopLoss.closedAt, '2026-11-17T15:00:00.000Z');
  assert.equal(stopLoss.closedPrice, 31.2);
  assert.equal(stopLoss.returnPct, -4.0);
  assert.equal(stopLoss.peakReturnPct, 1.5);
  assert.equal(stopLoss.closeReason, 'STOP_LOSS');
  assert.equal(stopLoss.closeType, 'MANUAL');

  assert.throws(() =>
    closeRecommendationPosition(
      makeMockRec({ status: 'TARGET_HIT' }),
      'STOP_LOSS',
      25.0,
      '2026-11-17T15:00:00.000Z'
    )
  );
  assert.throws(() =>
    closeRecommendationPosition(openBuy, 'TARGET_HIT', 0, '2026-11-17T15:00:00.000Z')
  );

  assert.equal(getDefaultCloseOutcome(openBuy), 'TARGET_HIT');
  assert.equal(
    getDefaultCloseOutcome(makeMockRec({ action: 'MUA', basePrice: 27.0, currentPrice: 26.5 })),
    'STOP_LOSS'
  );
  assert.equal(
    getDefaultCloseOutcome(makeMockRec({ action: 'BAN', basePrice: 30.0, currentPrice: 28.5 })),
    'TARGET_HIT'
  );
  assert.equal(getDefaultCloseOutcome(openSell), 'STOP_LOSS');
});

test('calculateRiskRewardRatio computes expected R:R', () => {
  assert.equal(calculateRiskRewardRatio('MUA', 100, 115, 95), 3);
  assert.equal(calculateRiskRewardRatio('BAN', 100, 85, 105), 3);
});

test('validateRecommendationInput rejects invalid price boundaries', () => {
  const errors = validateRecommendationInput({
    ticker: 'HPG',
    companyName: 'Hòa Phát',
    action: 'MUA',
    buyZoneMin: 26,
    buyZoneMax: 27,
    basePrice: 27,
    currentPrice: 27,
    targetPrice: 25, // invalid for MUA
    stopLossPrice: 28, // invalid for MUA
    analyst: 'Nguyễn Minh Tuấn',
    thesis: 'Luận điểm đủ dài để kiểm tra.',
  });
  assert.equal(errors.length, 2);
});

test('computeDashboardSummary and computePerformanceReport aggregate month, quarter, sector, analyst', () => {
  const sample: Recommendation[] = [
    makeMockRec({
      id: '1',
      ticker: 'HPG',
      sector: 'Thép & Vật liệu',
      analyst: 'Nguyễn Minh Tuấn',
      status: 'TARGET_HIT',
      createdAt: '2026-10-05',
      closedAt: '2026-11-12T10:15:00.000Z',
      basePrice: 27.0,
      currentPrice: 29.1,
    }),
    makeMockRec({
      id: '2',
      ticker: 'VCB',
      sector: 'Ngân hàng',
      analyst: 'Trần Thu Hà',
      status: 'STOP_LOSS',
      createdAt: '2026-10-12',
      closedAt: '2026-11-05',
      basePrice: 63.0,
      currentPrice: 59.8,
      targetPrice: 69.0,
      stopLossPrice: 60.0,
    }),
    makeMockRec({
      id: '3',
      ticker: 'OCB',
      sector: 'Ngân hàng',
      analyst: 'Trần Thu Hà',
      status: 'OPEN',
      createdAt: '2026-11-14',
      basePrice: 10.48,
      currentPrice: 10.55,
      targetPrice: 10.8,
      stopLossPrice: 9.9,
    }),
    makeMockRec({
      id: '4',
      ticker: 'FPT',
      publishStatus: 'DRAFT',
    }),
  ];

  const summary = computeDashboardSummary(sample);
  assert.equal(summary.total, 3);
  assert.equal(summary.open, 1);
  assert.equal(summary.targetHit, 1);
  assert.equal(summary.stopLoss, 1);
  assert.equal(summary.drafts, 1);
  assert.equal(summary.winRatePct, 50);

  const report = computePerformanceReport(sample, { referenceDateIso: '2026-11-17' });
  assert.equal(report.byMonth.length, 2); // 2026-10, 2026-11
  assert.equal(report.byQuarter.length, 1); // 2026-Q4
  assert.equal(report.bySector.length, 2); // Ngân hàng, Thép & Vật liệu
  assert.equal(report.byAnalyst.length, 2);

  const bankSector = report.bySector.find((s) => s.sector === 'Ngân hàng');
  assert.ok(bankSector);
  assert.equal(bankSector.total, 2);
  assert.equal(bankSector.stopLoss, 1);
  assert.equal(bankSector.open, 1);
});

test('selection and bulk deletion helpers manage multi-select, filtered select-all, and deletion accurately', () => {
  let selected: string[] = [];
  selected = toggleIdInSelection(selected, 'rec-1');
  selected = toggleIdInSelection(selected, 'rec-2');
  assert.deepEqual(selected, ['rec-1', 'rec-2']);

  selected = toggleIdInSelection(selected, 'rec-1');
  assert.deepEqual(selected, ['rec-2']);

  // Select all visible while preserving off-filter selection
  assert.equal(areAllVisibleSelected(selected, ['rec-1', 'rec-3']), false);
  selected = toggleSelectAllVisible(selected, ['rec-1', 'rec-3']);
  assert.deepEqual(selected.sort(), ['rec-1', 'rec-2', 'rec-3']);
  assert.equal(areAllVisibleSelected(selected, ['rec-1', 'rec-3']), true);

  // Unselect visible subset only removes visible IDs
  selected = toggleSelectAllVisible(selected, ['rec-1', 'rec-3']);
  assert.deepEqual(selected, ['rec-2']);

  const items = [
    makeMockRec({ id: 'rec-1', ticker: 'HPG' }),
    makeMockRec({ id: 'rec-2', ticker: 'VCB' }),
    makeMockRec({ id: 'rec-3', ticker: 'OCB' }),
  ];

  // Delete specific IDs
  const partial = deleteRecommendationsByIds(items, ['rec-1', 'rec-3', 'unknown']);
  assert.equal(partial.deletedCount, 2);
  assert.deepEqual(
    partial.remaining.map((r) => r.id),
    ['rec-2']
  );

  // Prune stale selections after deletion
  assert.deepEqual(pruneSelectedIds(['rec-1', 'rec-2', 'rec-3'], partial.remaining), ['rec-2']);

  // Delete all remaining
  const empty = deleteRecommendationsByIds(
    items,
    items.map((r) => r.id)
  );
  assert.equal(empty.deletedCount, 3);
  assert.equal(empty.remaining.length, 0);
});

test('ALL_SECTORS and mergeSectorFilterOptions include all 24 image sectors plus legacy sectors without duplicates', () => {
  assert.equal(STANDARD_SECTORS.length, 24);
  for (const expected of [
    'Bất động sản',
    'Ngân hàng',
    'Thực phẩm và đồ uống',
    'Dịch vụ tài chính',
    'Công ty chứng khoán',
    'Dịch vụ đầu tư',
    'Tài chính đa dạng',
    'Quản lý và giám sát tài sản',
    'Các sản phẩm và dịch vụ công nghiệp',
    'Các dịch vụ hạ tầng',
    'Du lịch và giải trí',
    'Tài nguyên cơ bản',
    'Bán lẻ',
    'Viễn thông',
    'Xây dựng và vật liệu xây dựng',
    'Năng lượng',
    'Hóa chất',
    'Công nghệ thông tin',
    'Bảo hiểm',
    'Chăm sóc sức khỏe',
    'Hàng tiêu dùng cá nhân và gia đình',
    'Cửa hàng tiện lợi',
    'Ôtô và linh kiện ôtô',
    'Truyền thông',
  ]) {
    assert.ok((ALL_SECTORS as readonly string[]).includes(expected), `Missing sector: ${expected}`);
  }

  const merged = mergeSectorFilterOptions([
    makeMockRec({ sector: 'Ngân hàng' }),
    makeMockRec({ sector: 'Thép & Vật liệu' }),
  ]);
  assert.equal(merged.length, new Set(merged).size);
  assert.ok(merged.includes('Ôtô và linh kiện ôtô'));
  assert.ok(merged.includes('Thép & Vật liệu'));
});
