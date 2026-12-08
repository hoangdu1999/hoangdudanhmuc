import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAllMarginLoanLedgerItems,
  buildClientDocumentId,
  buildRecommendationByTickerMap,
  buildTickerHoldersGroups,
  calculateHoldingUnrealizedPct,
  classifyClientLifecycleSegment,
  classifySecurityTicker,
  computeClientImportPlan,
  computeHoldingVolumeSharePct,
  estimateClientStockNavVnd,
  generateCallMarginWarningMessage,
  generateClientCareMessage,
  generateSingleLoanMaturityMessage,
  getClientInitials,
  hasRecentPortfolioDelta,
  isClientCallMarginOrLowRatio,
  parseAndMergeImportSources,
  parseHoldingsString,
  parsePastedTextToMatrix,
  parseTableMatrixToClients,
} from './clientPortfolio';
import { ClientPortfolio, Recommendation } from './types';

function makeRec(overrides: Partial<Recommendation>): Recommendation {
  return {
    id: 'rec-stb-1',
    ticker: 'STB',
    companyName: 'Sacombank',
    exchange: 'HOSE',
    sector: 'Ngân hàng',
    action: 'MUA',
    analyst: 'Hoàng Dự',
    analystRole: 'Giám đốc Tư vấn',
    publishStatus: 'PUBLISHED',
    status: 'OPEN',
    createdAt: '2026-11-10',
    buyZoneMin: 32,
    buyZoneMax: 33.5,
    basePrice: 33,
    currentPrice: 35.2,
    targetPrice: 38,
    stopLossPrice: 30.5,
    peakReturnPct: 6.7,
    thesis: 'Tăng trưởng tín dụng và xử lý tài sản tồn đọng tích cực.',
    risks: 'Rủi ro biến động thị trường chung.',
    technicals: {
      rsi14: 58,
      macdSignal: 'Tích cực',
      ma20: 33.5,
      ma50: 32.1,
      volumeRatio: 1.3,
      pe: 8.5,
      pb: 1.2,
      roe: 18.2,
    },
    priceHistory: [],
    lastSyncedAt: '2026-11-18T08:00:00.000Z',
    priceSource: 'HSX',
    ...overrides,
  };
}

test('parseHoldingsString parses exact brokerage screenshot format, commas, and optional cost basis', () => {
  const holdings = parseHoldingsString('DGC: 1000; IJC: 15,000; MSN: 10.000; SAB: 1000 @ 58.5');
  assert.equal(holdings.length, 4);
  assert.equal(holdings[0].ticker, 'IJC');
  assert.equal(holdings[0].quantity, 15000);
  assert.equal(holdings[1].ticker, 'MSN');
  assert.equal(holdings[1].quantity, 10000);
  const sab = holdings.find((h) => h.ticker === 'SAB');
  assert.equal(sab?.quantity, 1000);
  assert.equal(sab?.avgCost, 58.5);
});

test('parseTableMatrixToClients handles exact 3-column screenshot layout with or without header', () => {
  const pasted = [
    'Họ tên\tSố tài khoản\tSố lượng cổ phiếu đang nắm',
    'Vũ Thanh Sơn\t007C000506.01\tJVC: 3',
    'Trần Mai Thi\t007C000754.01\tDGC: 1000; IJC: 15000; MSN: 10000; SAB: 1000',
    'Lê Thị Thu Mai\t007C000932.01\tHDC: 9; STB: 10',
  ].join('\n');

  const matrix = parsePastedTextToMatrix(pasted);
  const parsed = parseTableMatrixToClients(matrix);

  assert.equal(parsed.detectedFormat, 'COMPACT');
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.oddLotCount, 3); // JVC: 3, HDC: 9, STB: 10
  assert.equal(parsed.rows[1].fullName, 'Trần Mai Thi');
  assert.equal(parsed.rows[1].accountNumber, '007C000754.01');
  assert.equal(parsed.rows[1].holdings.length, 4);
  assert.equal(buildClientDocumentId('007C000754.01'), 'client-007c000754-01');
});

test('parseTableMatrixToClients auto-groups 1-row-per-ticker LONG format by accountNumber', () => {
  const matrix = [
    ['Số tài khoản', 'Họ tên', 'Mã CK', 'Số lượng', 'Giá vốn'],
    ['007C000754.01', 'Trần Mai Thi', 'DGC', '1000', '94.5'],
    ['007C000754.01', 'Trần Mai Thi', 'IJC', '15000', '14.2'],
    ['007C003053.01', 'Lê Thanh Hiền', 'VBH', '900', '20.1'],
  ];

  const parsed = parseTableMatrixToClients(matrix);
  assert.equal(parsed.detectedFormat, 'LONG');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].holdings.length, 2);
  assert.equal(parsed.rows[0].holdings[0].ticker, 'IJC');
  assert.equal(parsed.rows[0].holdings[0].avgCost, 14.2);
});

test('computeClientImportPlan preserves existing phone, notes, tier, and support history on smart merge', () => {
  const existing: ClientPortfolio[] = [
    {
      id: 'client-007c000754-01',
      fullName: 'Trần Mai Thi',
      accountNumber: '007C000754.01',
      phone: '0909123456',
      tier: 'VIP',
      supportStatus: 'CONTACTED',
      notes: 'Ưa thích cổ phiếu đầu ngành, giữ trung hạn.',
      cashBalanceMillion: 500,
      holdings: [
        { ticker: 'DGC', quantity: 1000 },
        { ticker: 'IJC', quantity: 10000 },
      ],
      holdingTickers: ['DGC', 'IJC'],
      lastImportedAt: '2026-11-10T08:00:00.000Z',
      lastContactedAt: '2026-11-15T09:00:00.000Z',
      createdAt: '2026-11-01T08:00:00.000Z',
    },
  ];

  const incoming = parseTableMatrixToClients([
    ['Họ tên', 'Số tài khoản', 'Số lượng cổ phiếu đang nắm'],
    ['Trần Mai Thi', '007C000754.01', 'DGC: 1000; IJC: 15000; MSN: 10000'],
    ['Vũ Thanh Sơn', '007C000506.01', 'JVC: 3'],
  ]).rows;

  const plan = computeClientImportPlan(incoming, existing, {
    skipOddLots: false,
    removeMissingAccounts: false,
    nowIso: '2026-11-18T10:00:00.000Z',
  });

  assert.equal(plan.toUpdate.length, 1);
  assert.equal(plan.toCreate.length, 1);
  assert.equal(plan.toUpdate[0].phone, '0909123456');
  assert.equal(plan.toUpdate[0].tier, 'VIP');
  assert.equal(plan.toUpdate[0].notes, 'Ưa thích cổ phiếu đầu ngành, giữ trung hạn.');
  assert.equal(plan.toUpdate[0].lastContactedAt, '2026-11-15T09:00:00.000Z');
  assert.deepEqual(plan.items[0].delta.addedTickers, ['MSN']);
  assert.deepEqual(plan.items[0].delta.changedTickers, ['IJC']);
});

test('buildTickerHoldersGroups prioritizes matched recommendations, sorts largest holders first, and respects hideOddLots', () => {
  const clients: ClientPortfolio[] = [
    {
      id: 'client-1',
      fullName: 'Khách A',
      accountNumber: '007C000001.01',
      phone: '',
      tier: 'VIP',
      supportStatus: 'MONITORING',
      notes: '',
      cashBalanceMillion: 0,
      holdings: [
        { ticker: 'STB', quantity: 5000 },
        { ticker: 'VBH', quantity: 900 },
      ],
      holdingTickers: ['STB', 'VBH'],
      lastImportedAt: '2026-11-18T00:00:00.000Z',
      lastContactedAt: '',
      createdAt: '2026-11-18T00:00:00.000Z',
    },
    {
      id: 'client-2',
      fullName: 'Khách B',
      accountNumber: '007C000002.01',
      phone: '',
      tier: 'STANDARD',
      supportStatus: 'MONITORING',
      notes: '',
      cashBalanceMillion: 0,
      holdings: [
        { ticker: 'STB', quantity: 10 }, // odd lot
        { ticker: 'VBH', quantity: 1000 },
      ],
      holdingTickers: ['STB', 'VBH'],
      lastImportedAt: '2026-11-18T00:00:00.000Z',
      lastContactedAt: '',
      createdAt: '2026-11-18T00:00:00.000Z',
    },
  ];

  const recs = [makeRec({ ticker: 'STB', status: 'TARGET_HIT' })];
  const groupsNoOdd = buildTickerHoldersGroups(clients, recs, { hideOddLots: true });

  // STB should appear first because it matches Hoàng Dự's recommendation
  assert.equal(groupsNoOdd[0].ticker, 'STB');
  assert.equal(groupsNoOdd[0].holdersCount, 1); // Khách B's 10 odd-lot shares filtered out
  assert.equal(groupsNoOdd[0].totalShares, 5000);

  // VBH has 2 holders sorted descending (1000 then 900)
  assert.equal(groupsNoOdd[1].ticker, 'VBH');
  assert.equal(groupsNoOdd[1].holders[0].quantity, 1000);
  assert.equal(groupsNoOdd[1].holders[1].quantity, 900);

  // Care message includes recommendation status
  const recMap = buildRecommendationByTickerMap(recs);
  const msg = generateClientCareMessage(clients[0], recMap, true);
  assert.ok(msg.includes('STB'));
  assert.ok(msg.includes('Đã chạm mục tiêu chốt lời'));
});

test('calculateHoldingUnrealizedPct computes percentage return cleanly and returns null when invalid', () => {
  assert.equal(calculateHoldingUnrealizedPct(10, 11.5), 15);
  assert.equal(calculateHoldingUnrealizedPct(20, 18.5), -7.5);
  assert.equal(calculateHoldingUnrealizedPct(undefined, 15), null);
  assert.equal(calculateHoldingUnrealizedPct(0, 15), null);
});

test('getClientInitials and computeHoldingVolumeSharePct format visual indicators accurately', () => {
  assert.equal(getClientInitials('Trần Mai Thi'), 'MT');
  assert.equal(getClientInitials('Vũ Thanh Sơn'), 'TS');
  assert.equal(getClientInitials('Sơn'), 'SƠ');
  assert.equal(getClientInitials('   '), 'KH');
  assert.equal(computeHoldingVolumeSharePct(15000, 27000), 55.6);
  assert.equal(computeHoldingVolumeSharePct(0, 1000), 0);
  assert.equal(computeHoldingVolumeSharePct(500, 0), 0);
});

test('parseTableMatrixToClients parses all 20 profile + holdings + margin loan columns and groups multi-row loans without doubling holdings', () => {
  const matrix = [
    [
      'Tài khoản',
      'Tên KH',
      'Giới tính',
      'Ngày sinh',
      'Di động',
      'Email',
      'Địa chỉ',
      'Ngày mở',
      'Trạng thái',
      'Cổ phiếu đang nắm',
      'Loại hình vay',
      'Ngày giải ngân',
      'Ngày đến hạn',
      'Dư nợ gốc',
      'Dư nợ hiện tại',
      'Số ngày còn lại',
      'Lãi đến hạn hiện tại',
      'Lãi đến hạn dự kiến',
      'Tỷ lệ hiện tại',
      'Số lần gia hạn',
    ],
    [
      '007C000754.01',
      'Trần Mai Thi',
      'Nữ',
      '15/08/1988',
      '0909123456',
      'maithi@example.com',
      'Quận 1, TP.HCM',
      '12/03/2023',
      'Đang hoạt động',
      'DGC: 1000; IJC: 15000',
      'Margin T+90',
      '01/09/2026',
      '30/11/2026',
      '500,000,000',
      '450,000,000',
      '5',
      '8,500,000',
      '11,200,000',
      '52.5%',
      '1',
    ],
    [
      '007C000754.01',
      'Trần Mai Thi',
      'Nữ',
      '15/08/1988',
      '0909123456',
      'maithi@example.com',
      'Quận 1, TP.HCM',
      '12/03/2023',
      'Đang hoạt động',
      'DGC: 1000; IJC: 15000', // repeated holdings string on 2nd margin tranche row
      'Margin T+90',
      '15/10/2026',
      '15/01/2027',
      '300.000.000',
      '300.000.000',
      '-2',
      '3.200.000',
      '9.100.000',
      '48,2%',
      '0',
    ],
  ];

  const parsed = parseTableMatrixToClients(matrix);
  assert.equal(parsed.detectedFormat, 'EXTENDED');
  assert.deepEqual(parsed.detectedGroups, {
    profile: true,
    holdings: true,
    marginLoans: true,
  });
  assert.equal(parsed.rows.length, 1);

  const clientRow = parsed.rows[0];
  assert.equal(clientRow.accountNumber, '007C000754.01');
  assert.equal(clientRow.fullName, 'Trần Mai Thi');
  assert.equal(clientRow.gender, 'Nữ');
  assert.equal(clientRow.birthDate, '15/08/1988');
  assert.equal(clientRow.phone, '0909123456');
  assert.equal(clientRow.email, 'maithi@example.com');
  assert.equal(clientRow.address, 'Quận 1, TP.HCM');
  assert.equal(clientRow.openedDate, '12/03/2023');
  assert.equal(clientRow.accountStatus, 'Đang hoạt động');

  // Holdings MUST NOT be doubled when repeated across 2 margin loan rows
  assert.equal(clientRow.holdings.length, 2);
  assert.equal(clientRow.holdings.find((h) => h.ticker === 'DGC')?.quantity, 1000);
  assert.equal(clientRow.holdings.find((h) => h.ticker === 'IJC')?.quantity, 15000);

  // Both margin loans preserved accurately
  assert.equal(clientRow.marginLoans?.length, 2);
  assert.equal(clientRow.marginLoans?.[0].originalDebt, 500000000);
  assert.equal(clientRow.marginLoans?.[0].currentDebt, 450000000);
  assert.equal(clientRow.marginLoans?.[0].daysRemaining, 5);
  assert.equal(clientRow.marginLoans?.[0].currentMarginRatio, 52.5);
  assert.equal(clientRow.marginLoans?.[0].renewalCount, 1);
  assert.equal(clientRow.marginLoans?.[1].daysRemaining, -2);
  assert.equal(clientRow.marginLoans?.[1].currentMarginRatio, 48.2);
});

test('computeClientImportPlan auto-tags MARGIN tier on new loans and preserves holdings/profile/loans across partial imports', () => {
  // Step 1: Import full 20-column row -> creates client with MARGIN tier
  const fullParsed = parseTableMatrixToClients([
    [
      'Tài khoản',
      'Tên KH',
      'Giới tính',
      'Email',
      'Cổ phiếu đang nắm',
      'Loại hình vay',
      'Dư nợ gốc',
      'Dư nợ hiện tại',
      'Số ngày còn lại',
      'Tỷ lệ hiện tại',
    ],
    [
      '007C001111.01',
      'Nguyễn Minh Anh',
      'Nam',
      'minhanh@example.com',
      'STB: 5000',
      'Margin T+90',
      '200,000,000',
      '200,000,000',
      '4',
      '55%',
    ],
  ]);

  const createPlan = computeClientImportPlan(fullParsed.rows, [], {
    skipOddLots: false,
    removeMissingAccounts: false,
    nowIso: '2026-11-18T10:00:00.000Z',
  });
  assert.equal(createPlan.toCreate.length, 1);
  const created = createPlan.toCreate[0];
  assert.equal(created.tier, 'MARGIN');
  assert.equal(created.email, 'minhanh@example.com');
  assert.equal(created.marginLoans?.length, 1);

  // Step 2: Import 3-column holdings-only update later -> preserves profile & marginLoans
  const holdingsOnly = parseTableMatrixToClients([
    ['Họ tên', 'Số tài khoản', 'Số lượng cổ phiếu đang nắm'],
    ['Nguyễn Minh Anh', '007C001111.01', 'STB: 6000; HPG: 2000'],
  ]);
  const updatePlan1 = computeClientImportPlan(holdingsOnly.rows, [created], {
    skipOddLots: false,
    removeMissingAccounts: false,
    nowIso: '2026-11-19T10:00:00.000Z',
  });
  assert.equal(updatePlan1.toUpdate.length, 1);
  const afterHoldings = updatePlan1.toUpdate[0];
  assert.equal(afterHoldings.email, 'minhanh@example.com');
  assert.equal(afterHoldings.gender, 'Nam');
  assert.equal(afterHoldings.marginLoans?.length, 1);
  assert.equal(afterHoldings.holdings.length, 2);

  // Step 3: Import margin-only report (no holdings column) -> preserves existing holdings!
  const marginOnly = parseTableMatrixToClients([
    ['Tài khoản', 'Tên KH', 'Loại hình vay', 'Dư nợ hiện tại', 'Số ngày còn lại'],
    ['007C001111.01', 'Nguyễn Minh Anh', 'Margin T+90', '150,000,000', '2'],
  ]);
  assert.equal(marginOnly.detectedGroups.holdings, false);
  assert.equal(marginOnly.detectedGroups.marginLoans, true);
  const updatePlan2 = computeClientImportPlan(marginOnly.rows, [afterHoldings], {
    skipOddLots: false,
    removeMissingAccounts: false,
    nowIso: '2026-11-20T10:00:00.000Z',
  });
  assert.equal(updatePlan2.toUpdate.length, 1);
  const afterMargin = updatePlan2.toUpdate[0];
  assert.equal(afterMargin.holdings.length, 2);
  assert.equal(afterMargin.marginLoans?.[0].currentDebt, 150000000);
  assert.equal(afterMargin.marginLoans?.[0].daysRemaining, 2);
});

test('summarizeClientMarginLoans and formatVndCompact aggregate debt, interest, overdue/maturing status', async () => {
  const { summarizeClientMarginLoans, formatVndCompact } = await import('./clientPortfolio');
  const refNow = new Date('2026-11-18T10:00:00+07:00');
  const summary = summarizeClientMarginLoans(
    {
      marginLoans: [
        {
          loanType: 'Margin T+90',
          disbursementDate: '01/09/2026',
          maturityDate: '24/11/2026',
          originalDebt: 500_000_000,
          currentDebt: 450_000_000,
          daysRemaining: 6,
          currentDueInterest: 8_500_000,
          estimatedDueInterest: 11_200_000,
          currentMarginRatio: 52.5,
          renewalCount: 1,
        },
        {
          loanType: 'Margin T+90',
          disbursementDate: '15/08/2026',
          maturityDate: '15/11/2026',
          originalDebt: 800_000_000,
          currentDebt: 800_000_000,
          daysRemaining: -3,
          currentDueInterest: 14_000_000,
          estimatedDueInterest: 14_500_000,
          currentMarginRatio: 44.1,
          renewalCount: 2,
        },
      ],
    },
    refNow
  );

  assert.equal(summary.loanCount, 2);
  assert.equal(summary.totalOriginalDebt, 1_300_000_000);
  assert.equal(summary.totalCurrentDebt, 1_250_000_000);
  assert.equal(summary.totalCurrentInterest, 22_500_000);
  assert.equal(summary.totalEstimatedInterest, 25_700_000);
  assert.equal(summary.minDaysRemaining, -3);
  assert.equal(summary.lowestMarginRatio, 44.1);
  assert.equal(summary.hasMaturingSoon, true);
  assert.equal(summary.hasOverdue, true);
  assert.equal(formatVndCompact(1_250_000_000), '1,25 tỷ');
  assert.equal(formatVndCompact(450_000_000), '450 tr');
  assert.equal(formatVndCompact(450_000), '450.000 đ');
});

test('Vietnamese financial formatters format VND, cash, percentage, phone, Zalo URL, and loan repayment cleanly', async () => {
  const {
    formatVndFull,
    formatVndReadable,
    formatCashMillion,
    formatPercentVi,
    normalizePhoneVi,
    buildZaloUrl,
    formatPhoneVi,
    computeLoanRepaymentPct,
  } = await import('./clientPortfolio');

  assert.equal(formatVndFull(450_000_000), '450.000.000 ₫');
  assert.equal(formatVndFull(0), '0 ₫');
  assert.equal(formatVndReadable(1_250_000_000), '1,25 tỷ ₫');
  assert.equal(formatVndReadable(450_000_000), '450 triệu ₫');
  assert.equal(formatVndReadable(8_500_000), '8,5 triệu ₫');
  assert.equal(formatVndReadable(750_000), '750.000 ₫');
  assert.equal(formatCashMillion(1250), '1,25 tỷ ₫');
  assert.equal(formatCashMillion(250), '250 triệu ₫');
  assert.equal(formatPercentVi(52.5), '52,5%');

  // Phone normalization & Zalo link (including Excel-stripped leading 0)
  assert.equal(normalizePhoneVi('919889334'), '0919889334');
  assert.equal(normalizePhoneVi('0919 889 334'), '0919889334');
  assert.equal(normalizePhoneVi('+84919889334'), '0919889334');
  assert.equal(normalizePhoneVi('840919889334'), '0919889334');
  assert.equal(normalizePhoneVi('https://zalo.me/0919889334'), '0919889334');
  assert.equal(normalizePhoneVi('919889334 / 0901234567'), '0919889334');
  assert.equal(normalizePhoneVi('12345'), '');

  assert.equal(buildZaloUrl('919889334'), 'https://zalo.me/0919889334');
  assert.equal(buildZaloUrl('0919.889.334'), 'https://zalo.me/0919889334');
  assert.equal(buildZaloUrl('+84 919 889 334'), 'https://zalo.me/0919889334');
  assert.equal(buildZaloUrl(''), null);

  assert.equal(formatPhoneVi('919889334'), '0919 889 334');
  assert.equal(formatPhoneVi('0909123456'), '0909 123 456');
  assert.equal(formatPhoneVi('+84909123456'), '0909 123 456');
  assert.equal(computeLoanRepaymentPct(500_000_000, 450_000_000), 10);
  assert.equal(computeLoanRepaymentPct(500_000_000, 500_000_000), 0);
  assert.equal(computeLoanRepaymentPct(0, 0), null);
});

test('formatLoanTypeLabel deduplicates leading numbers and getMaturityUrgency classifies <=7 and <=30 day thresholds', async () => {
  const {
    formatLoanTypeLabel,
    getMaturityUrgency,
    getClientTierAvatarClass,
  } = await import('./clientPortfolio');

  // Prevents "1. 1.Margin" duplication
  assert.equal(formatLoanTypeLabel('1.Margin', 0), '1. Margin');
  assert.equal(formatLoanTypeLabel('1. 1.Margin', 0), '1. Margin');
  assert.equal(formatLoanTypeLabel('2) Vay T+90', 1), '2. Vay T+90');
  assert.equal(formatLoanTypeLabel('Margin thường', 2), '3. Margin thường');
  assert.equal(formatLoanTypeLabel('', 0), '1. Vay ký quỹ');

  // Maturity urgency badge rules: <=7 danger (red), <=30 warning (orange), >30 normal
  assert.equal(getMaturityUrgency(-3), 'danger');
  assert.equal(getMaturityUrgency(0), 'danger');
  assert.equal(getMaturityUrgency(7), 'danger');
  assert.equal(getMaturityUrgency(8), 'warning');
  assert.equal(getMaturityUrgency(30), 'warning');
  assert.equal(getMaturityUrgency(31), 'normal');
  assert.equal(getMaturityUrgency(null), null);

  // Tier avatar tones: VIP gold, Margin blue, Standard gray
  assert.match(getClientTierAvatarClass('VIP'), /amber/);
  assert.match(getClientTierAvatarClass('MARGIN'), /blue/);
  assert.match(getClientTierAvatarClass('STANDARD'), /slate/);
});

test('real-time maturity countdown decrements daily in Vietnam timezone (4 today -> 3 tomorrow -> 0 due -> -1 overdue)', async () => {
  const {
    getEffectiveLoanDaysRemaining,
    formatMaturityCountdownLabel,
    summarizeClientMarginLoans,
  } = await import('./clientPortfolio');

  const loan = { maturityDate: '23/11/2026', daysRemaining: 99 }; // static number ignored when maturityDate exists

  const day1 = new Date('2026-11-19T09:00:00+07:00');
  const day2 = new Date('2026-11-20T00:05:00+07:00'); // just past midnight VN
  const dueDay = new Date('2026-11-23T15:00:00+07:00');
  const overdueDay = new Date('2026-11-24T08:00:00+07:00');

  assert.equal(getEffectiveLoanDaysRemaining(loan, undefined, day1), 4);
  assert.equal(formatMaturityCountdownLabel(4), 'Còn 4 ngày');

  assert.equal(getEffectiveLoanDaysRemaining(loan, undefined, day2), 3);
  assert.equal(formatMaturityCountdownLabel(3), 'Còn 3 ngày');

  assert.equal(getEffectiveLoanDaysRemaining(loan, undefined, dueDay), 0);
  assert.equal(formatMaturityCountdownLabel(0), 'Đáo hạn hôm nay');

  assert.equal(getEffectiveLoanDaysRemaining(loan, undefined, overdueDay), -1);
  assert.equal(formatMaturityCountdownLabel(-1), 'Quá hạn 1 ngày');

  // ISO & short-year formats also work
  assert.equal(
    getEffectiveLoanDaysRemaining({ maturityDate: '2026-11-23' }, undefined, day1),
    4
  );
  assert.equal(
    getEffectiveLoanDaysRemaining({ maturityDate: '23-11-26' }, undefined, day2),
    3
  );

  // Fallback when maturityDate is blank: decrements from lastImportedAt
  const importedOnDay1 = '2026-11-19T08:30:00+07:00';
  assert.equal(
    getEffectiveLoanDaysRemaining({ maturityDate: '', daysRemaining: 4 }, importedOnDay1, day1),
    4
  );
  assert.equal(
    getEffectiveLoanDaysRemaining({ maturityDate: '', daysRemaining: 4 }, importedOnDay1, day2),
    3
  );

  // Summary dynamically updates hasMaturingSoon and hasOverdue across calendar days
  const dynamicLoan = {
    loanType: '1.Margin',
    disbursementDate: '01/10/2026',
    maturityDate: '27/11/2026',
    originalDebt: 100_000_000,
    currentDebt: 100_000_000,
    daysRemaining: 8,
    currentDueInterest: 1_000_000,
    estimatedDueInterest: 1_500_000,
    renewalCount: 0,
  };
  const summarySafe = summarizeClientMarginLoans({ marginLoans: [dynamicLoan] }, day1); // 8 days left
  assert.equal(summarySafe.minDaysRemaining, 8);
  assert.equal(summarySafe.hasMaturingSoon, false);

  const summaryDueSoon = summarizeClientMarginLoans({ marginLoans: [dynamicLoan] }, day2); // 7 days left
  assert.equal(summaryDueSoon.minDaysRemaining, 7);
  assert.equal(summaryDueSoon.hasMaturingSoon, true);
});

test('parseAndMergeImportSources joins all 4 VBSE reports by base account 007Cxxxxxx, cleans raw codes, rolls up .01/.10/.20 holdings, and flags Call Margin / overdue loans', async () => {
  const {
    extractBaseAccountNumber,
    parseAndMergeImportSources,
    parsePastedTextToMatrix,
    splitMultiTablePastedText,
    computeClientImportPlan,
    summarizeClientMarginLoans,
  } = await import('./clientPortfolio');

  assert.equal(extractBaseAccountNumber('007C900111.01'), '007C900111');
  assert.equal(extractBaseAccountNumber('007C900111.10'), '007C900111');
  assert.equal(extractBaseAccountNumber('007C900111.20'), '007C900111');
  assert.equal(extractBaseAccountNumber('007C900111'), '007C900111');

  // 1. Report 1: VBSE Customer Profile (3128 - 53-col style subset with NFD headers, 9999/12/31 DOB, dummy email, duplicate status rows, closed account)
  const report1Csv = [
    'Chọn,Tài khoản,Tên KH,Trạng thái hồ sơ,Số ngày còn lại,Giới tính,Ngày sinh,Loại giấy ĐKSH,Số ĐKSH,Di động,Email,Địa chỉ,Cá nhân/ Tổ chức,Nhóm phí GD,Ngày mở,Trạng thái,Trạng thái VSD',
    ',007C900111,Nguyễn Minh Anh,1:Đã hoàn thiện,0,1:Nam,1986/05/20,1:CMND,079086000111,912345678,khongcoemail@vbse.vn,"Quận 3, TP.HCM",1:Cá nhân,VBSE_KIM_CUONG,2024/11/01,Active,2:VSD xác nhận',
    ',007C900111,Nguyễn Minh Anh,0:Chưa hoàn thiện,15,1:Nam,9999/12/31,1:CMND,079086000111,,khongcoemail@vbse.vn,,1:Cá nhân,VBSE_PHO_THONG,2024/10/28,New,4:Từ chối bởi Gate',
    ',007C900222,Lê Thu Hương,1:Đã hoàn thiện,0,2:Nữ,9999/12/31,1:CMND,079090000222,0988111222;0903111222,huong.demo@example.com,Hà Nội,1:Cá nhân,VBSE_PHO_THONG,2025/02/10,Active,2:VSD xác nhận',
    ',007C900333,Trần Quốc Đạt,3:Chưa hoàn thiện và TK rỗng,0,1:Nam,9999/12/31,1:CMND,079091000333,0905000333,khongcoemail@vbse.vn,Đà Nẵng,1:Cá nhân,VBSE_PHO_THONG,2024/01/15,Close,2:VSD xác nhận',
    ',007C900444,Phạm Văn Bình,1:Đã hoàn thiện,0,0:Khác,9999/12/31,1:CMND,079092000444,0905000444,khongcoemail@vbse.vn,Cần Thơ,1:Cá nhân,VBSE_PHO_THONG,2023/06/01,Sleeping,-1:Offline',
  ].join('\n');

  // 2. Report 2: VBSE Sub-Account Stock Holdings (3153 - 11 cols, cross-subaccount sum .10 + .20, sold-out 0 balance, CW 8 chars, Bond 9 chars)
  const report2Csv = [
    'Ngày GD,Tiểu khoản,Họ tên,Loại CK,Mã CK,Đầu ngày,PS tăng,PS giảm,Số dư hiện tại,Loại KH,Cá nhân/TC',
    '2026/12/04,007C900111.10,Nguyễn Minh Anh,10:Chuyển nhượng tự do,FPT,12600,0,0,12600,1:Trong nước,1:Cá nhân',
    '2026/12/04,007C900111.20,Nguyễn Minh Anh,10:Chuyển nhượng tự do,FPT,20400,0,0,20400,1:Trong nước,1:Cá nhân',
    '2026/12/04,007C900111.20,Nguyễn Minh Anh,10:Chuyển nhượng tự do,CACB2623,50000,0,0,50000,1:Trong nước,1:Cá nhân',
    '2026/12/04,007C900111.01,Nguyễn Minh Anh,10:Chuyển nhượng tự do,NBC,300,0,300,0,1:Trong nước,1:Cá nhân',
    '2026/12/04,007C900222.01,Lê Thu Hương,10:Chuyển nhượng tự do,CII425021,5833,0,0,5833,1:Trong nước,1:Cá nhân',
    '2026/12/04,007C900222.10,Lê Thu Hương,10:Chuyển nhượng tự do,VIX,0,1200,0,1200,1:Trong nước,1:Cá nhân',
  ].join('\n');

  // 3. Report 3 + Report 4 pasted together (with stray tabs inside Report 3 CSV header labels!)
  const combinedReport3And4Paste = [
    'Chọn,Tiểu khoản,Họ tên,Nguồn giải ngân,Chi tiết,Tổng tài sản Margin,Tài sản thực Margin\t\t\t,Tiền mặt,Tiền bán chờ về,Tiền mua chưa thanh toán,GTCK margin,GT Quyền margin,Tổng nợ + lãi,Tổng nợ ròng,TL hiện tại\t,Mức cảnh báo,GT CK cần bán\t\t,GT tiền bổ sung\t\t,TL duy trì,TL cảnh báo,TL giải chấp,Số ngày chạm liên tiếp,NVCS,Trạng thái,Hạn mức Margin',
    'False,007C900111.10,Nguyễn Minh Anh,LOCAL,Chi tiết,2263771150,1116820063,64184467,0,0,2263771150,0,1146951087,1146951087,0.49334,Mức 0,0,0,0.4,0.4,0.35,0,00276,1:ACTIVE,4000000000',
    'False,007C900222.10,Lê Thu Hương,LOCAL,Chi tiết,2579550305,-717133021,1555002750,903974400,1559605905,1675575905,0,3296683326,837706176,-5.9477,Mức 2,"837,706,176","765,362,283",0.4,0.4,0.35,2,00276,1:ACTIVE,3000000000',
    'Sel,Ngày GD,Số TT,Nguồn giải ngân,Ngày vay,Ngày hết hạn,Tiểu khoản,Họ tên,Tổng nợ,Đã trả,Trả nợ chờ duyệt,Còn nợ,Lãi đã trả,Lãi đến ngày hiện tại,Lãi đến hạn dự kiến,Phí QL đã trả,Phí QL đến ngày hiện tại,Phí QL đến hạn dự kiến,Số ngày vay,Số ngày còn lại,Số lần gia hạn,Loại giải ngân',
    'False,2026/12/07,47187,LOCAL,2026/11/06,2027/02/04,007C900111.10,Nguyễn Minh Anh,173509875,0,0,173509875,0,2033724,5904365,0,0,0,31,59,0,0:Giải ngân mua',
    'False,2026/12/07,41132,LOCAL,2026/08/25,2027/02/21,007C900111.10,Nguyễn Minh Anh,893488225,11935242,0,881552983,30376194,4666410,29998364,0,0,0,104,76,1,0:Giải ngân mua',
    'False,2026/12/07,39232,LOCAL,2026/08/04,2026/11/02,007C900222.10,Lê Thu Hương,781170000,642860724,0,138309276,28074060,7451993,7451993,0,0,0,125,-35,0,0:Giải ngân mua',
  ].join('\n');

  const splitBlocks = splitMultiTablePastedText(combinedReport3And4Paste);
  assert.equal(splitBlocks.length, 2);

  const merged = parseAndMergeImportSources([
    { id: 'r1', name: '3128-KH.xlsx', matrix: parsePastedTextToMatrix(report1Csv) },
    { id: 'r2', name: '3153-CK.xlsx', matrix: parsePastedTextToMatrix(report2Csv) },
    { id: 'r3', name: 'MarginStatus.csv', matrix: parsePastedTextToMatrix(splitBlocks[0]) },
    { id: 'r4', name: 'MarginLoans.csv', matrix: parsePastedTextToMatrix(splitBlocks[1]) },
  ]);

  assert.deepEqual(merged.vbseChecklist, {
    customerProfile: true,
    stockHoldings: true,
    marginStatus: true,
    marginLoans: true,
    marginCatalog: false,
  });
  assert.equal(merged.rows.length, 4); // 900111, 900222, 900333 (Closed), 900444 (Sleeping empty)

  // Verify smart filtering in computeClientImportPlan
  const planFiltered = computeClientImportPlan(merged.rows, [], {
    skipOddLots: false,
    removeMissingAccounts: false,
    skipClosedOrRejected: true,
    onlyActiveOrFunded: true,
    incomingMarginPatches: merged.marginSubAccountPatches,
    incomingMarginCatalog: merged.marginCatalogItems,
    nowIso: '2026-12-07T09:00:00.000Z',
  });

  assert.equal(planFiltered.skippedClosedCount, 1); // 007C900333 (Close, 0 assets)
  assert.equal(planFiltered.skippedEmptyCount, 1); // 007C900444 (Sleeping, 0 assets)
  assert.equal(planFiltered.toCreate.length, 2);

  const c1 = planFiltered.toCreate.find((c) => c.accountNumber === '007C900111')!;
  assert.ok(c1);
  assert.equal(c1.fullName, 'Nguyễn Minh Anh');
  assert.equal(c1.phone, '0912345678'); // restored leading 0
  assert.equal(c1.email, ''); // stripped khongcoemail@vbse.vn
  assert.equal(c1.gender, 'Nam');
  assert.equal(c1.birthDate, '20/05/1986'); // ignored 9999/12/31 from rejected duplicate row
  assert.equal(c1.openedDate, '01/11/2024');
  assert.equal(c1.accountStatus, 'Đang hoạt động'); // Active ranked above rejected New row
  assert.equal(c1.tier, 'VIP'); // VBSE_KIM_CUONG
  assert.equal(c1.cashBalanceMillion, 64.18); // 64,184,467 VND -> 64.18 triệu
  // Holdings: FPT summed 12,600 (.10) + 20,400 (.20) = 33,000; CW CACB2623 = 50,000; NBC (0) excluded
  assert.equal(c1.holdings.length, 2);
  assert.equal(c1.holdings.find((h) => h.ticker === 'FPT')?.quantity, 33000);
  assert.equal(c1.holdings.find((h) => h.ticker === 'CACB2623')?.quantity, 50000);
  assert.equal(c1.marginLoans?.length, 2);
  assert.equal(c1.marginLoans?.[0].currentMarginRatio, 49.33); // 0.49334 * 100

  const c2 = planFiltered.toCreate.find((c) => c.accountNumber === '007C900222')!;
  assert.ok(c2);
  assert.equal(c2.phone, '0988111222'); // extracted first valid VN mobile
  assert.equal(c2.email, 'huong.demo@example.com');
  assert.equal(c2.birthDate, ''); // 9999/12/31 stripped
  assert.equal(c2.cashBalanceMillion, 1555); // 1,555,002,750 VND -> 1555 triệu
  assert.equal(c2.supportStatus, 'NEEDS_SUPPORT'); // Call Margin Mức 2 + overdue -35 days
  assert.ok(c2.accountStatus?.includes('Call Margin Mức 2'));
  assert.equal(c2.holdings.find((h) => h.ticker === 'CII425021')?.quantity, 5833);
  assert.equal(c2.holdings.find((h) => h.ticker === 'VIX')?.quantity, 1200);

  const c2Margin = summarizeClientMarginLoans(c2, new Date('2026-12-07T09:00:00+07:00'));
  assert.equal(c2Margin.lowestMarginRatio, -594.77);
  assert.equal(c2Margin.hasOverdue, true);
  assert.equal(c2Margin.minDaysRemaining, -35);

  // Verify seamless upgrade of legacy .01 existing client without creating duplicate document
  const legacyExisting: ClientPortfolio[] = [
    {
      ...c1,
      id: 'client-007c900111-01',
      accountNumber: '007C900111.01',
      notes: 'Khách VIP lâu năm',
      holdings: [{ ticker: 'FPT', quantity: 10000 }],
      holdingTickers: ['FPT'],
    },
  ];
  const upgradePlan = computeClientImportPlan(merged.rows, legacyExisting, {
    skipOddLots: false,
    removeMissingAccounts: true,
    skipClosedOrRejected: true,
    onlyActiveOrFunded: true,
    nowIso: '2026-12-07T10:00:00.000Z',
  });
  assert.equal(upgradePlan.toDeleteIds.length, 0);
  const upgraded = upgradePlan.toUpdate.find((u) => u.id === 'client-007c900111-01')!;
  assert.ok(upgraded);
  assert.equal(upgraded.accountNumber, '007C900111');
  assert.equal(upgraded.notes, 'Khách VIP lâu năm');
  assert.equal(upgraded.holdings.find((h) => h.ticker === 'FPT')?.quantity, 33000);

  // Verify strict sub-account separation for Quản lý Ký quỹ (.10 ONLY; excludes .01 & .20)
  const marginSubs = planFiltered.marginSubAccountsToUpsert ?? [];
  assert.equal(marginSubs.length, 2); // 007C900111.10 and 007C900222.10
  const m1 = marginSubs.find((s) => s.sub === '007C900111.10')!;
  assert.ok(m1);
  // In Report 2 above: 007C900111.10 held FPT=12,600, while 007C900111.20 held FPT=20,400 & CACB2623=50,000.
  // Margin sub-account .10 MUST ONLY have 12,600 FPT (never mixing FPT or CACB2623 from non-margin .20)!
  assert.equal(m1.holdings.find((h) => h.code === 'FPT')?.S, 12600);
  assert.equal(m1.holdings.find((h) => h.code === 'CACB2623'), undefined);
  assert.equal(m1.loans.length, 2);
  assert.equal(m1.C, 64184467);

  const m2 = marginSubs.find((s) => s.sub === '007C900222.10')!;
  assert.ok(m2);
  // 007C900222.01 held CII425021=5,833 (cash sub-account) and 007C900222.10 held VIX=1,200 (margin sub-account).
  // Margin sub-account .10 MUST NOT contain CII425021 from .01!
  assert.equal(m2.holdings.find((h) => h.code === 'CII425021'), undefined);
  assert.equal(m2.holdings.find((h) => h.code === 'VIX')?.S, 1200);

  // Verify marginRisk snapshot & Call Margin warning detection on c2
  assert.equal(isClientCallMarginOrLowRatio(c2), true);
  assert.equal(c2.marginRisk?.isCallMargin, true);
  assert.equal(c2.marginRisk?.addCashRequired, 765362283);
  assert.equal(c2.marginRisk?.sellStockRequired, 837706176);

  // Verify upgradePlan recorded lastImportDelta for upgraded client (+23,000 FPT & +CACB2623)
  assert.ok(upgraded.lastImportDelta);
  assert.equal(hasRecentPortfolioDelta(upgraded), true);
  assert.deepEqual(upgraded.lastImportDelta?.addedTickers, ['CACB2623']);
  assert.deepEqual(upgraded.lastImportDelta?.changedTickers, ['FPT']);
});

test('VBSE 5th report (Danh mục ký quỹ & Room) auto-detects and merges with security instrument classification, NAV valuation, and loan ledger', () => {
  assert.equal(classifySecurityTicker('FPT'), 'STOCK');
  assert.equal(classifySecurityTicker('CACB2623'), 'CW');
  assert.equal(classifySecurityTicker('CII425021'), 'BOND');
  assert.equal(classifySecurityTicker('E1VFVN30'), 'ETF');
  assert.equal(classifySecurityTicker('FUEVFVND'), 'ETF');

  const catalogCsv = [
    'Mã CK,Sàn,Tỷ lệ KQ,Tỷ lệ vay,Giá chặn,Room còn lại,Hạn mức mã',
    'FPT,HOSE,50%,50%,135000,800000,15000000000',
    'HPG,HOSE,0.5,0.5,32000,1500000,12000000000',
  ].join('\n');

  const merged = parseAndMergeImportSources([
    { id: 'cat', name: 'DanhMucKyQuy.csv', matrix: parsePastedTextToMatrix(catalogCsv) },
  ]);

  assert.equal(merged.vbseChecklist?.marginCatalog, true);
  assert.equal(merged.marginCatalogItems?.length, 2);
  assert.equal(merged.marginCatalogItems?.[0].code, 'FPT');
  assert.equal(merged.marginCatalogItems?.[0].MP, 135000);
  assert.equal(merged.marginCatalogItems?.[0].R, 0.5);

  const plan = computeClientImportPlan(merged.rows, [], {
    skipOddLots: false,
    removeMissingAccounts: false,
    incomingMarginCatalog: merged.marginCatalogItems,
    nowIso: '2026-12-08T08:00:00.000Z',
  });
  assert.equal(plan.marginCatalogToMerge?.length, 2);

  // Realtime Stock NAV valuation
  const nav = estimateClientStockNavVnd(
    [
      { ticker: 'FPT', quantity: 10000 },
      { ticker: 'CACB2623', quantity: 20000 },
    ],
    { FPT: 132000, CACB2623: 1800 }
  );
  assert.equal(nav.totalStockNavVnd, 10000 * 132000 + 20000 * 1800);
  assert.equal(nav.pricedHoldingsCount, 2);

  // Lifecycle segment & Loan ledger + Zalo care messages
  const sampleClient: ClientPortfolio = {
    id: 'client-007c888111',
    fullName: 'Phạm Quốc Bảo',
    accountNumber: '007C888111',
    phone: '0903111222',
    accountStatus: 'Ngủ đông',
    tier: 'MARGIN',
    supportStatus: 'NEEDS_SUPPORT',
    notes: '',
    cashBalanceMillion: 25,
    holdings: [{ ticker: 'HPG', quantity: 5000 }],
    holdingTickers: ['HPG'],
    marginRisk: {
      ratioPct: 33.8,
      warningLevel: 'Mức 2',
      isCallMargin: true,
      addCashRequired: 45_000_000,
      sellStockRequired: 90_000_000,
      totalMarginAssets: 450_000_000,
      netMarginEquity: 152_000_000,
    },
    marginLoans: [
      {
        loanType: 'Giải ngân mua #5001',
        disbursementDate: '10/09/2026',
        maturityDate: '09/12/2026',
        originalDebt: 300_000_000,
        currentDebt: 298_000_000,
        daysRemaining: 1,
        currentDueInterest: 9_800_000,
        estimatedDueInterest: 9_900_000,
        currentMarginRatio: 33.8,
        renewalCount: 2,
      },
    ],
    lastImportedAt: '2026-12-08T08:00:00.000Z',
    lastContactedAt: '',
    createdAt: '2026-12-08T08:00:00.000Z',
  };

  assert.equal(classifyClientLifecycleSegment(sampleClient), 'DORMANT_WITH_STOCKS');
  const ledger = buildAllMarginLoanLedgerItems(
    [sampleClient],
    new Date('2026-12-08T09:00:00+07:00')
  );
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].urgency, 'due_7d');
  assert.equal(ledger[0].isHighRenewal, true);

  const callMsg = generateCallMarginWarningMessage(sampleClient);
  assert.ok(callMsg.includes('33,8%'));
  assert.ok(callMsg.includes('45.000.000'));

  const loanMsg = generateSingleLoanMaturityMessage(
    sampleClient,
    sampleClient.marginLoans![0],
    1
  );
  assert.ok(loanMsg.includes('gia hạn 2 lần'));
});
