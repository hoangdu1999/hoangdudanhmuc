import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiveMarginZaloMessage,
  enrichClientsWithLiveMarginEngine,
  isClientMarginActiveForAutoLink,
  reconcileAutoLinkedMarginAccounts,
} from './marginAutoLink';
import {
  computeMarginAccount,
  createBlankMarginSubAccount,
  DEFAULT_MARGIN_SETTINGS,
  MarginSubAccount,
} from './marginEngine';
import { ClientPortfolio } from './types';

function makeClient(overrides: Partial<ClientPortfolio>): ClientPortfolio {
  return {
    id: 'client-007c910001',
    fullName: 'Nguyễn Hoàng Nam',
    accountNumber: '007C910001',
    phone: '0909111222',
    email: 'nam.demo@example.com',
    accountStatus: 'Đang hoạt động',
    tier: 'STANDARD',
    supportStatus: 'MONITORING',
    notes: 'Ưu tiên nhóm ngân hàng & công nghệ',
    cashBalanceMillion: 50,
    holdings: [
      { ticker: 'FPT', quantity: 10_000 },
      { ticker: 'CACB2623', quantity: 30_000 }, // CW -> non-marginable
      { ticker: 'CII425021', quantity: 2_000 }, // Bond -> non-marginable
      { ticker: 'E1VFVN30', quantity: 5_000 }, // ETF -> marginable
    ],
    holdingTickers: ['FPT', 'CACB2623', 'CII425021', 'E1VFVN30'],
    lastImportedAt: '2026-12-08T08:00:00.000Z',
    lastContactedAt: '',
    createdAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}

test('reconcileAutoLinkedMarginAccounts automatically creates .10 sub-accounts for Margin clients while skipping pure cash clients', () => {
  const cashClient = makeClient({
    id: 'client-007c910000',
    accountNumber: '007C910000',
    fullName: 'Khách Tiền Mặt Thuần',
    tier: 'VIP',
  });

  const marginClient = makeClient({
    id: 'client-007c910001',
    accountNumber: '007C910001',
    tier: 'MARGIN',
    marginLoans: [
      {
        loanType: 'Giải ngân mua #77881',
        disbursementDate: '01/11/2026',
        maturityDate: '30/01/2027',
        originalDebt: 600_000_000,
        currentDebt: 550_000_000,
        currentDueInterest: 7_200_000,
        estimatedDueInterest: 18_500_000,
        renewalCount: 1,
      },
    ],
  });

  assert.equal(isClientMarginActiveForAutoLink(cashClient), false);
  assert.equal(isClientMarginActiveForAutoLink(marginClient), true);

  const reconciled = reconcileAutoLinkedMarginAccounts({
    clients: [cashClient, marginClient],
    existingMarginAccounts: [],
    settings: DEFAULT_MARGIN_SETTINGS,
    quoteVndByTicker: {
      FPT: 130_000,
      CACB2623: 1_850,
      E1VFVN30: 23_500,
    },
    todayIso: '2026-12-08',
  });

  assert.equal(reconciled.mergedAccounts.length, 1);
  assert.equal(reconciled.accountsToPersist.length, 1);
  assert.equal(reconciled.linkedBaseAccountCount, 1);

  const sub = reconciled.mergedAccounts[0];
  assert.equal(sub.sub, '007C910001.10');
  assert.equal(sub.baseAccount, '007C910001');
  assert.equal(sub.name, 'Nguyễn Hoàng Nam');
  assert.equal(sub.phone, '0909111222');
  assert.equal(sub.C, 50_000_000);
  assert.equal(sub.loans.length, 1);
  assert.equal(sub.loans[0].loanNo, '77881');
  assert.equal(sub.loans[0].cur, 550_000_000);
  assert.equal(sub.loans[0].ext, 1);

  // Stocks & ETFs marked inDM=true; CWs & Bonds marked inDM=false so they never inflate Margin collateral!
  assert.equal(sub.holdings.find((h) => h.code === 'FPT')?.inDM, true);
  assert.equal(sub.holdings.find((h) => h.code === 'E1VFVN30')?.inDM, true);
  assert.equal(sub.holdings.find((h) => h.code === 'CACB2623')?.inDM, false);
  assert.equal(sub.holdings.find((h) => h.code === 'CII425021')?.inDM, false);
});

test('reconcileAutoLinkedMarginAccounts preserves dedicated VBSE .10 holdings while syncing updated client phone/name', () => {
  const client = makeClient({
    fullName: 'Nguyễn Hoàng Nam (Cập nhật)',
    phone: '0988777666',
    tier: 'MARGIN',
    holdings: [
      { ticker: 'FPT', quantity: 25_000 }, // Rolled .01 + .10
      { ticker: 'VNM', quantity: 5_000 }, // Held in .01 cash account
    ],
  });

  const existingDedicatedDot10: MarginSubAccount = {
    ...createBlankMarginSubAccount(DEFAULT_MARGIN_SETTINGS, '007C910001.10', 'Nguyễn Hoàng Nam'),
    phone: '0909111222',
    group: 'VBSE_KIM_CUONG',
    pfAsOf: '2026-12-08',
    holdings: [{ code: 'FPT', inDM: true, S: 10_000, G: 130_000 }], // Dedicated .10 holding ONLY
    loans: [{ loanNo: '101', date: '2026-11-15', cur: 400_000_000, due: '2027-02-13' }],
  };

  const reconciled = reconcileAutoLinkedMarginAccounts({
    clients: [client],
    existingMarginAccounts: [existingDedicatedDot10],
    settings: DEFAULT_MARGIN_SETTINGS,
    quoteVndByTicker: { FPT: 132_000 },
    todayIso: '2026-12-08',
  });

  assert.equal(reconciled.mergedAccounts.length, 1);
  const synced = reconciled.mergedAccounts[0];
  assert.equal(synced.name, 'Nguyễn Hoàng Nam (Cập nhật)');
  assert.equal(synced.phone, '0988777666');
  // Dedicated .10 holdings (10,000 FPT, no VNM from .01) preserved intact!
  assert.equal(synced.holdings.length, 1);
  assert.equal(synced.holdings[0].S, 10_000);
});

test('enrichClientsWithLiveMarginEngine & buildLiveMarginZaloMessage propagate live Call Margin calculations back to Danh mục khách hàng', () => {
  const client = makeClient({
    tier: 'MARGIN',
    cashBalanceMillion: 0,
    holdings: [{ ticker: 'HPG', quantity: 40_000 }],
    holdingTickers: ['HPG'],
  });

  const subAcc: MarginSubAccount = {
    ...createBlankMarginSubAccount(DEFAULT_MARGIN_SETTINGS, '007C910001.10', client.fullName),
    C: 0,
    holdings: [{ code: 'HPG', inDM: true, S: 40_000, G: 25_000, R: 0.5, Rm: 0.5, Re: 1 }], // As = 1,000,000,000
    loans: [
      {
        loanNo: '8801',
        date: '2026-12-01',
        orig: 680_000_000,
        cur: 680_000_000,
        due: '2027-03-01',
        int0: 0,
        asOf: '2026-12-08',
      },
    ], // At = 320M, Ra = 32.00% < Rf (35%) -> Force-Sell! Need 80M cash to reach 40%
  };

  const enriched = enrichClientsWithLiveMarginEngine({
    clients: [client],
    marginAccounts: [subAcc],
    settings: DEFAULT_MARGIN_SETTINGS,
    catalog: [],
    quoteVndByTicker: { HPG: 25_000 },
    todayIso: '2026-12-08',
  });

  assert.equal(enriched[0].marginRisk?.isCallMargin, true);
  assert.equal(enriched[0].marginRisk?.ratioPct, 32);
  assert.equal(enriched[0].marginRisk?.addCashRequired, 80_000_000);
  assert.equal(enriched[0].marginLoans?.length, 1);
  assert.equal(enriched[0].marginLoans?.[0].currentDebt, 680_000_000);

  const calc = computeMarginAccount(subAcc, DEFAULT_MARGIN_SETTINGS, [], '2026-12-08');
  const msg = buildLiveMarginZaloMessage(subAcc, calc, enriched[0]);
  assert.ok(msg.includes('[Cảnh báo Ký quỹ – VBSE]'));
  assert.ok(msg.includes('32,00%'));
  assert.ok(msg.includes('80.000.000'));
});
