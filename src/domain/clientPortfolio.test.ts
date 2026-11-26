import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClientDocumentId,
  buildTickerHoldersGroups,
  calculateHoldingUnrealizedPct,
  computeClientImportPlan,
  computeHoldingVolumeSharePct,
  generateClientCareMessage,
  getClientInitials,
  parseHoldingsString,
  parsePastedTextToMatrix,
  parseTableMatrixToClients,
  buildRecommendationByTickerMap,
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
