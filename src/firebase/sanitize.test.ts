import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClosedRecommendationRecord,
  buildNewMarketInsightRecord,
  buildNewRecommendationRecord,
  buildSyncedRecommendationRecord,
  buildUpdatedMarketInsightRecord,
  buildUpdatedRecommendationRecord,
  sanitizeAlertForFirestore,
  sanitizeClientPortfolioForFirestore,
  sanitizeFirestoreId,
  sanitizeMarginConfigForFirestore,
  sanitizeMarginSubAccountForFirestore,
  sanitizeMarketInsightForFirestore,
  sanitizeNotificationConfigForFirestore,
  sanitizeRecommendationForFirestore,
} from './sanitize';
import { DEFAULT_MARGIN_SETTINGS } from '../domain/marginEngine';

test('sanitizeFirestoreId strips invalid chars and enforces length >= 2', () => {
  assert.equal(sanitizeFirestoreId('rec-hpg/2026$1'), 'rec-hpg-2026-1');
  assert.ok(sanitizeFirestoreId('a').length >= 2);
});

test('sanitizeRecommendationForFirestore omits undefined fields and clamps bounds', () => {
  const rec = buildNewRecommendationRecord(
    {
      ticker: 'hpg',
      companyName: 'Hòa Phát',
      exchange: 'HOSE',
      sector: 'Tài nguyên cơ bản',
      action: 'MUA',
      buyZoneMin: 26,
      buyZoneMax: 27,
      basePrice: 26.5,
      currentPrice: 26.8,
      targetPrice: 30,
      stopLossPrice: 24.5,
      thesis: 'Sản lượng thép tăng trưởng tích cực trong quý 4.',
      risks: 'Biến động giá nguyên liệu.',
    },
    '2026-11-18T10:00:00.000Z'
  );

  const sanitized = sanitizeRecommendationForFirestore(rec);
  assert.equal('closedAt' in sanitized, false);
  assert.equal('closedPrice' in sanitized, false);
  assert.equal(sanitized.ticker, 'HPG');
  assert.equal(sanitized.status, 'OPEN');
});

test('buildClosedRecommendationRecord records manual close fields cleanly', () => {
  const rec = buildNewRecommendationRecord(
    {
      ticker: 'OCB',
      companyName: 'OCB Bank',
      action: 'MUA',
      buyZoneMin: 10.2,
      buyZoneMax: 10.6,
      basePrice: 10.48,
      currentPrice: 10.55,
      targetPrice: 11.5,
      stopLossPrice: 10.0,
      thesis: 'Tăng trưởng tín dụng phục hồi mạnh.',
    },
    '2026-11-18T10:00:00.000Z'
  );

  const closed = buildClosedRecommendationRecord(
    rec,
    'TARGET_HIT',
    11.4,
    '2026-11-19T14:30:00.000Z'
  );
  assert.equal(closed.status, 'TARGET_HIT');
  assert.equal(closed.closedPrice, 11.4);
  assert.equal(closed.closeType, 'MANUAL');

  const sanitized = sanitizeRecommendationForFirestore(closed);
  assert.equal(sanitized.closedPrice, 11.4);
  assert.equal(sanitized.closeReason, 'TAKE_PROFIT');
});

test('buildUpdatedRecommendationRecord supports forceReopen and removes closed fields', () => {
  const rec = buildNewRecommendationRecord(
    {
      ticker: 'FPT',
      companyName: 'FPT Corp',
      action: 'MUA',
      buyZoneMin: 95,
      buyZoneMax: 98,
      basePrice: 97,
      currentPrice: 97,
      targetPrice: 108,
      stopLossPrice: 91,
      thesis: 'Doanh thu chuyển đổi số tiếp tục mở rộng.',
    },
    '2026-11-18T10:00:00.000Z'
  );
  const closed = buildClosedRecommendationRecord(
    rec,
    'TARGET_HIT',
    108.5,
    '2026-11-19T14:30:00.000Z'
  );
  const { recommendation: reopened } = buildUpdatedRecommendationRecord(
    closed,
    { forceReopen: true, currentPrice: 101, targetPrice: 112 },
    '2026-11-20T09:00:00.000Z'
  );
  assert.equal(reopened.status, 'OPEN');
  const sanitized = sanitizeRecommendationForFirestore(reopened);
  assert.equal('closedAt' in sanitized, false);
  assert.equal('closedPrice' in sanitized, false);
});

test('buildSyncedRecommendationRecord triggers TARGET_HIT when price crosses target', () => {
  const rec = buildNewRecommendationRecord(
    {
      ticker: 'MBB',
      companyName: 'MB Bank',
      action: 'MUA',
      buyZoneMin: 23,
      buyZoneMax: 24,
      basePrice: 23.5,
      currentPrice: 24.0,
      targetPrice: 26.0,
      stopLossPrice: 22.0,
      thesis: 'CASA dẫn đầu ngành ngân hàng.',
    },
    '2026-11-18T10:00:00.000Z'
  );

  const synced = buildSyncedRecommendationRecord(
    rec,
    26.2,
    'Yahoo Finance (HOSE/HNX)',
    '2026-11-19T09:30:00.000Z'
  );
  assert.equal(synced.transitioned, true);
  assert.equal(synced.recommendation.status, 'TARGET_HIT');
  assert.equal(synced.recommendation.closeType, 'AUTO');
});

test('sanitizeAlertForFirestore & sanitizeNotificationConfigForFirestore clamp values', () => {
  const alert = sanitizeAlertForFirestore({
    id: 'alert/1',
    recommendationId: 'rec 1',
    ticker: 'vcb',
    companyName: 'Vietcombank',
    action: 'MUA',
    triggerType: 'TEST',
    triggerPrice: 60,
    thresholdPrice: 65,
    returnPct: 1.5,
    message: 'Test alert',
    createdAt: '2026-11-18T10:00:00.000Z',
    deliveries: [],
  });
  assert.equal(alert.id, 'alert-1');
  assert.equal(alert.ticker, 'VCB');

  const cfg = sanitizeNotificationConfigForFirestore({
    emailEnabled: true,
    emailRecipients: 'a@b.com',
    smtpHost: 'smtp.gmail.com',
    smtpPort: 999999,
    smtpSecure: false,
    smtpUser: 'u',
    smtpPass: 'p',
    fromEmail: 'f@b.com',
    telegramEnabled: false,
    telegramBotToken: '',
    telegramChatId: '',
    notifyOnTargetHit: true,
    notifyOnStopLoss: true,
    notifyOnBuyZone: false,
  });
  assert.equal(cfg.smtpPort, 65535);
});

test('sanitizeMarketInsightForFirestore omits undefined optional fields and enforces keys', () => {
  const rec = buildNewMarketInsightRecord(
    {
      type: 'CLOSING_BELL',
      title: 'Closing Bell 17/11: Dòng tiền cải thiện cuối phiên',
      summary: 'VN-Index tăng điểm nhờ nhóm ngân hàng.',
      sessionDate: '2026-11-17',
      dataCutoffTime: '15:00 · 17/11/2026',
      dataSource: 'HSX / HNX',
      indexSnapshot: {
        vnIndex: 1268.45,
        vnIndexChange: 9.82,
        vnIndexChangePct: 0.78,
        vn30: 1334.1,
        vn30Change: 11.4,
        vn30ChangePct: 0.86,
        supportZones: '1.250 – 1.255',
        resistanceZones: '1.280 – 1.288',
      },
      positiveScenario: {
        title: 'Kịch bản tăng',
        triggerCondition: 'Vượt 1.275',
        targetZone: '1.290',
        actionPlan: 'Gia tăng tỷ trọng',
      },
      negativeScenario: {
        title: 'Kịch bản giảm',
        triggerCondition: 'Mất 1.258',
        targetZone: '1.248',
        actionPlan: 'Giữ tiền mặt',
      },
      tradingStrategy: 'Duy trì tỷ trọng 65% cổ phiếu, không mua đuổi.',
      linkedRecommendationIds: ['rec-ocb-202611', 'rec-ocb-202611', 'rec-hpg-202611'],
    },
    '2026-11-17T08:30:00.000Z'
  );

  const sanitized = sanitizeMarketInsightForFirestore(rec);
  const snap = sanitized.indexSnapshot as Record<string, unknown>;
  assert.equal('totalLiquidityBillionVnd' in snap, false);
  assert.deepEqual(sanitized.linkedRecommendationIds, [
    'rec-ocb-202611',
    'rec-hpg-202611',
  ]);
  const sv = sanitized.scenarioVerification as Record<string, unknown>;
  assert.equal(sv.status, 'UNVERIFIED');
  assert.equal('actualCloseIndex' in sv, false);
});

test('buildUpdatedMarketInsightRecord preserves id/createdAt, clears emptied optional snapshot metrics, and emits 27 keys', () => {
  const existing = buildNewMarketInsightRecord(
    {
      type: 'CLOSING_BELL',
      title: 'Closing Bell 17/11: Dòng tiền cải thiện cuối phiên',
      summary: 'Tóm tắt ban đầu.',
      sessionDate: '2026-11-17',
      dataCutoffTime: '15:00 · 17/11/2026',
      dataSource: 'HSX / HNX',
      indexSnapshot: {
        vnIndex: 1268.45,
        vnIndexChange: 9.82,
        vnIndexChangePct: 0.78,
        vn30: 1334.1,
        vn30Change: 11.4,
        vn30ChangePct: 0.86,
        totalLiquidityBillionVnd: 18450,
        advancersCount: 238,
        declinersCount: 162,
        unchangedCount: 54,
        foreignNetBillionVnd: -145,
        supportZones: '1.250 – 1.255',
        resistanceZones: '1.280 – 1.288',
      },
      positiveScenario: {
        title: 'Kịch bản tăng',
        triggerCondition: 'Vượt 1.275',
        targetZone: '1.290',
        actionPlan: 'Gia tăng tỷ trọng',
      },
      negativeScenario: {
        title: 'Kịch bản giảm',
        triggerCondition: 'Mất 1.258',
        targetZone: '1.248',
        actionPlan: 'Giữ tiền mặt',
      },
      tradingStrategy: 'Duy trì tỷ trọng 65% cổ phiếu, không mua đuổi.',
      linkedRecommendationIds: ['rec-ocb-202611'],
    },
    '2026-11-17T08:30:00.000Z'
  );

  const updated = buildUpdatedMarketInsightRecord(existing, {
    id: 'should-not-change',
    createdAt: '2099-01-01T00:00:00.000Z',
    title: 'Closing Bell 17/11 (Đã cập nhật): Ngân hàng dẫn sóng',
    publishStatus: 'DRAFT',
    indexSnapshot: {
      vnIndex: 1272.1,
      vnIndexChange: 13.47,
      vnIndexChangePct: 1.07,
      vn30: 1340.5,
      vn30Change: 17.8,
      vn30ChangePct: 1.35,
      supportZones: '1.260 – 1.265',
      resistanceZones: '1.290 – 1.295',
    },
    linkedRecommendationIds: ['rec-hpg-202611'],
  });

  assert.equal(updated.id, existing.id);
  assert.equal(updated.createdAt, existing.createdAt);
  assert.equal(updated.publishStatus, 'DRAFT');
  assert.equal(updated.indexSnapshot.vnIndex, 1272.1);
  assert.equal(updated.indexSnapshot.unchangedCount, 54);
  assert.equal(updated.indexSnapshot.totalLiquidityBillionVnd, undefined);
  assert.equal(updated.indexSnapshot.advancersCount, undefined);
  assert.equal(updated.indexSnapshot.declinersCount, undefined);
  assert.equal(updated.indexSnapshot.foreignNetBillionVnd, undefined);

  const sanitized = sanitizeMarketInsightForFirestore(updated);
  assert.equal(Object.keys(sanitized).length, 27);
  const snap = sanitized.indexSnapshot as Record<string, unknown>;
  assert.equal('totalLiquidityBillionVnd' in snap, false);
  assert.equal('advancersCount' in snap, false);
  assert.equal('declinersCount' in snap, false);
  assert.equal('foreignNetBillionVnd' in snap, false);
  assert.equal(snap.unchangedCount, 54);
  assert.deepEqual(sanitized.linkedRecommendationIds, ['rec-hpg-202611']);
});

test('buildNewMarketInsightRecord and sanitizeMarketInsightForFirestore support 2-field quick bulletin without fake index/scenarios', () => {
  const quick = buildNewMarketInsightRecord(
    {
      type: 'CLOSING_BELL',
      title: 'Bản tin nhanh 07/12: Giữ nhịp tích lũy',
      vnIndexVn30Analysis:
        'Dòng tiền phân hóa rõ nét, ưu tiên nắm giữ cổ phiếu ngân hàng có nền tích lũy chặt chẽ.',
    },
    '2026-12-07T08:15:00.000Z'
  );

  const sanitized = sanitizeMarketInsightForFirestore(quick);
  assert.equal(Object.keys(sanitized).length, 27);
  const snap = sanitized.indexSnapshot as Record<string, unknown>;
  assert.equal(snap.vnIndex, 0);
  assert.equal(snap.vn30, 0);
  assert.equal(snap.supportZones, '');
  assert.equal(snap.resistanceZones, '');
  assert.ok((sanitized.summary as string).includes('Dòng tiền phân hóa'));
  const pos = sanitized.positiveScenario as Record<string, unknown>;
  assert.equal(pos.triggerCondition, '');
  assert.equal(sanitized.tradingStrategy, '');
});

test('sanitizeClientPortfolioForFirestore enforces valid doc ID, bounded holdings, and exact schema keys', () => {
  const sanitized = sanitizeClientPortfolioForFirestore({
    id: '',
    fullName: '  Trần Mai Thi  ',
    accountNumber: '007c000754.01',
    phone: '0909 123 456',
    tier: 'VIP',
    supportStatus: 'MONITORING',
    notes: 'Ưu tiên cổ phiếu cơ bản',
    cashBalanceMillion: -50,
    holdings: [
      { ticker: 'dgc', quantity: 1000, avgCost: 94.5 },
      { ticker: 'IJC', quantity: 15000 },
      { ticker: 'INVALID-LONG-TICKER', quantity: 500 },
    ],
    holdingTickers: [],
    lastImportedAt: '2026-11-18T09:00:00.000Z',
    lastContactedAt: '',
    createdAt: '2026-11-18T09:00:00.000Z',
  });

  assert.equal(sanitized.id, 'client-007c000754-01');
  assert.equal(sanitized.accountNumber, '007C000754.01');
  assert.equal(sanitized.fullName, 'Trần Mai Thi');
  assert.equal(sanitized.cashBalanceMillion, 0);
  assert.deepEqual(sanitized.holdingTickers, ['DGC', 'IJC']);
  const holdings = sanitized.holdings as Array<Record<string, unknown>>;
  assert.equal(holdings.length, 2);
  assert.equal('avgCost' in holdings[1], false);
  assert.deepEqual(sanitized.marginLoans, []);
});

test('sanitizeClientPortfolioForFirestore clamps profile fields and bounds marginLoans to 50 items', () => {
  const manyLoans = Array.from({ length: 60 }, (_, idx) => ({
    loanType: `Margin ${idx}`,
    disbursementDate: '01/10/2026',
    maturityDate: '01/01/2027',
    originalDebt: idx === 0 ? -100 : 100_000_000,
    currentDebt: 90_000_000,
    daysRemaining: idx === 0 ? -4 : 15,
    currentDueInterest: 1_200_000,
    estimatedDueInterest: 3_500_000,
    currentMarginRatio: idx === 0 ? 0 : 51.256,
    renewalCount: idx === 0 ? -2 : 1,
  }));

  const sanitized = sanitizeClientPortfolioForFirestore({
    id: 'client-007c000754-01',
    fullName: 'Trần Mai Thi',
    accountNumber: '007C000754.01',
    phone: '0909123456',
    gender: 'Nữ',
    birthDate: '15/08/1988',
    email: 'maithi@example.com',
    address: 'A'.repeat(400),
    openedDate: '12/03/2023',
    accountStatus: 'Đang hoạt động',
    tier: 'MARGIN',
    supportStatus: 'MONITORING',
    notes: '',
    cashBalanceMillion: 50,
    holdings: [{ ticker: 'STB', quantity: 1000 }],
    holdingTickers: ['STB'],
    marginLoans: manyLoans,
    lastImportedAt: '2026-11-18T09:00:00.000Z',
    lastContactedAt: '',
    createdAt: '2026-11-18T09:00:00.000Z',
  });

  assert.equal(sanitized.gender, 'Nữ');
  assert.equal(sanitized.birthDate, '15/08/1988');
  assert.equal(sanitized.email, 'maithi@example.com');
  assert.equal((sanitized.address as string).length, 300);
  assert.equal(sanitized.openedDate, '12/03/2023');
  assert.equal(sanitized.accountStatus, 'Đang hoạt động');

  const loans = sanitized.marginLoans as Array<Record<string, unknown>>;
  assert.equal(loans.length, 50);
  assert.equal(loans[0].originalDebt, 0);
  assert.equal(loans[0].daysRemaining, -4);
  assert.equal('currentMarginRatio' in loans[0], false);
  assert.equal(loans[0].renewalCount, 0);
  assert.equal(loans[1].currentMarginRatio, 51.26);
});

test('sanitizeClientPortfolioForFirestore preserves 8-9 char Covered Warrants / Bonds and negative Call Margin ratios', () => {
  const sanitized = sanitizeClientPortfolioForFirestore({
    id: 'client-007c999001',
    fullName: 'Khách Thử Nghiệm CW',
    accountNumber: '007C999001',
    phone: '0901234567',
    tier: 'MARGIN',
    supportStatus: 'NEEDS_SUPPORT',
    notes: '',
    cashBalanceMillion: 1555,
    holdings: [
      { ticker: 'FPT', quantity: 10000 },
      { ticker: 'CACB2623', quantity: 50000 },
      { ticker: 'CII425021', quantity: 5833 },
    ],
    holdingTickers: [],
    marginLoans: [
      {
        loanType: 'Giải ngân mua #90001',
        disbursementDate: '10/11/2026',
        maturityDate: '08/02/2027',
        originalDebt: 1_700_000_000,
        currentDebt: 424_000_000,
        daysRemaining: 63,
        currentDueInterest: 4_300_000,
        estimatedDueInterest: 14_400_000,
        currentMarginRatio: -594.77,
        renewalCount: 0,
      },
    ],
    lastImportedAt: '2026-12-07T09:00:00.000Z',
    lastContactedAt: '',
    createdAt: '2026-12-07T09:00:00.000Z',
  });

  assert.deepEqual(sanitized.holdingTickers, ['FPT', 'CACB2623', 'CII425021']);
  const loans = sanitized.marginLoans as Array<Record<string, unknown>>;
  assert.equal(loans[0].currentMarginRatio, -594.77);
});

test('sanitizeClientPortfolioForFirestore, sanitizeMarginSubAccountForFirestore, and sanitizeMarginConfigForFirestore conform to Firestore security rules', () => {
  const clientClean = sanitizeClientPortfolioForFirestore({
    id: 'client-007c999002',
    fullName: 'Khách Test Margin Risk',
    accountNumber: '007C999002',
    phone: '0909888777',
    tier: 'MARGIN',
    supportStatus: 'NEEDS_SUPPORT',
    notes: '',
    cashBalanceMillion: 120,
    holdings: [{ ticker: 'HPG', quantity: 10000 }],
    holdingTickers: ['HPG'],
    marginRisk: {
      ratioPct: 37.5,
      warningLevel: 'Mức 1',
      isCallMargin: true,
      addCashRequired: 25_000_000,
      sellStockRequired: 50_000_000,
      totalMarginAssets: 400_000_000,
      netMarginEquity: 150_000_000,
    },
    lastImportDelta: {
      recordedAt: '2026-12-08T08:00:00.000Z',
      isNewClient: false,
      addedTickers: ['HPG'],
      removedTickers: [],
      changedTickers: [],
      cashDeltaMillion: 20,
      marginDebtDelta: -50_000_000,
    },
    lastImportedAt: '2026-12-08T08:00:00.000Z',
    lastContactedAt: '',
    createdAt: '2026-12-08T08:00:00.000Z',
  });

  assert.ok(clientClean.marginRisk);
  assert.ok(clientClean.lastImportDelta);
  assert.equal((clientClean.marginRisk as Record<string, unknown>).ratioPct, 37.5);
  assert.equal(
    (clientClean.lastImportDelta as Record<string, unknown>).marginDebtDelta,
    -50_000_000
  );

  const subClean = sanitizeMarginSubAccountForFirestore({
    id: 'msub-007c999002-10',
    sub: '007c999002.10',
    baseAccount: '',
    name: 'Khách Test Tiểu Khoản KQ',
    C: 120_000_000,
    C1: 0,
    C4: 0,
    C6: 0,
    BL: null,
    Dx: 0,
    T205: 0,
    I0m: null,
    pend: 0,
    L1: 2_000_000_000,
    Rw: 0.4,
    Rf: 0.35,
    Rre: 0.4,
    Rc: 0,
    X: 0,
    Rrut: 0.5,
    holdings: [{ code: 'hpg', inDM: true, S: 10_000, G: 28_000, MP: 32_000 }],
    loans: [{ loanNo: '991', date: '2026-11-01', cur: 250_000_000, due: '2027-01-30' }],
  });

  assert.equal(subClean.sub, '007C999002.10');
  assert.equal(subClean.baseAccount, '007C999002');
  assert.equal('broker' in subClean, false); // undefined omitted for Firestore!
  assert.equal(subClean.BL, null);
  assert.equal(subClean.L1, 2_000_000_000);
  const holdings = subClean.holdings as Array<Record<string, unknown>>;
  assert.equal(holdings[0].code, 'HPG');

  const cfgClean = sanitizeMarginConfigForFirestore(DEFAULT_MARGIN_SETTINGS, [
    { code: 'fpt', ex: 'hose', inDM: true, R: 0.5, Rm: 0.5, MP: 135_000 },
  ]);
  const catList = cfgClean.catalog as Array<Record<string, unknown>>;
  assert.equal(catList.length, 1);
  assert.equal(catList[0].code, 'FPT');
  assert.equal(catList[0].ex, 'HOSE');
});
