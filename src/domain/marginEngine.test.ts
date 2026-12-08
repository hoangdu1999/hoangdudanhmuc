import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHolidaySet,
  buildSellComboCandidates,
  computeMarginAccount,
  computeSingleLoanInfo,
  createBlankMarginSubAccount,
  DEFAULT_MARGIN_SETTINGS,
  hydrateAccountWithLiveQuotes,
  MarginCatalogItem,
  MarginGlobalSettings,
  MarginSubAccount,
  shiftWorkdays,
  simulateMarginAccount,
  solveMultiStockSellPlan,
} from './marginEngine';

const TEST_SETTINGS: MarginGlobalSettings = {
  ...DEFAULT_MARGIN_SETTINGS,
  rate: 0.0003781, // ~13.8%/năm
  term: 90,
  roll: 5,
  warn: 5,
  feeBuy: 0.0015,
  feeSell: 0.0015,
  tax: 0.001,
  advRate: 0.0004,
  advDays: 2,
  lot: 100,
  holidays: '01/01/2027, 02/09/2026',
  defRw: 0.4,
  defRf: 0.35,
  defRre: 0.4,
  defR: 0.5,
  defRm: 0.5,
};

const TEST_CATALOG: MarginCatalogItem[] = [
  {
    code: 'FPT',
    ex: 'HOSE',
    inDM: true,
    R: 0.5,
    Rm: 0.5,
    Rn: 0,
    Re: 1,
    G: 130_000,
    MP: 120_000, // Giá chặn 120,000 VND
    room: 500_000,
    L7: 10_000_000_000,
  },
  {
    code: 'HPG',
    ex: 'HOSE',
    inDM: true,
    R: 0.5,
    Rm: 0.5,
    Rn: 0,
    Re: 1,
    G: 28_000,
    MP: 32_000,
    room: 1_000_000,
    L7: 8_000_000_000,
  },
  {
    code: 'NVL',
    ex: 'HOSE',
    inDM: false,
    R: 1,
    Rm: 0,
    Rn: 0,
    Re: 0,
    G: 11_000,
    MP: null,
    room: 0,
    L7: 0,
  },
];

test('shiftWorkdays skips weekends and Vietnamese holidays accurately', () => {
  const hol = buildHolidaySet('01/01/2027, 04/01/2027');
  // 2027-01-05 is Tuesday; going back 5 workdays skipping Mon 04/01 (holiday), Sun 03/01, Sat 02/01, Fri 01/01 (holiday):
  // Workdays counted backwards: Thu 31/12, Wed 30/12, Tue 29/12, Mon 28/12, Fri 25/12 -> 2026-12-25
  const rollDate = shiftWorkdays('2027-01-05', -5, hol);
  assert.equal(rollDate, '2026-12-25');
});

test('computeSingleLoanInfo computes interest from file snapshot (int0 + asOf) and rollover alerts', () => {
  const hol = buildHolidaySet('');
  const info = computeSingleLoanInfo(
    {
      loanNo: '47187',
      date: '2026-10-01',
      orig: 500_000_000,
      cur: 400_000_000,
      due: '2026-12-30',
      int0: 10_000_000,
      asOf: '2026-12-20',
      ext: 1,
    },
    TEST_SETTINGS,
    '2026-12-25',
    hol
  );

  // 5 days elapsed since asOf (2026-12-20 -> 2026-12-25)
  const expectedInt = 10_000_000 + 400_000_000 * 0.0003781 * 5;
  assert.ok(Math.abs(info.int - expectedInt) < 1);
  assert.equal(info.sys, true);
  assert.equal(info.ext, 1);
  // Due 2026-12-30 (Wed), -5 workdays = 2026-12-23 (Wed). On 2026-12-25, today >= roll and today < due -> lv = 2 (Cần đảo nợ)
  assert.equal(info.roll, '2026-12-23');
  assert.equal(info.lv, 2);
});

test('computeMarginAccount enforces price cap MP, computes Ra, PPf, Cw, dropTo, and need(Rre)', () => {
  const acc: MarginSubAccount = {
    ...createBlankMarginSubAccount(TEST_SETTINGS, '007C999111.10', 'Khách Thử Nghiệm KQ'),
    C: 50_000_000,
    holdings: [
      {
        code: 'FPT',
        inDM: true,
        S: 10_000, // Market value 1.3B, capped by MP=120,000 -> 1.2B
        G: 130_000,
        MP: 120_000,
        R: 0.5,
        Rm: 0.5,
        Re: 1,
      },
      {
        code: 'NVL',
        inDM: false,
        S: 20_000, // Out of DM KQ -> excluded from Margin collateral
        G: 11_000,
      },
    ],
    loans: [
      {
        loanNo: '1001',
        date: '2026-12-01',
        orig: 650_000_000,
        cur: 650_000_000,
        due: '2027-03-01',
        int0: 0,
        asOf: '2026-12-08',
      },
    ],
    buy: {
      code: 'HPG',
      inDM: true,
      R: 0.5,
      price: 28_000,
    },
  };

  const res = computeMarginAccount(acc, TEST_SETTINGS, TEST_CATALOG, '2026-12-08');

  // In CTS/VBSE rules:
  // - As (Tài sản CK tính TL Ký quỹ Ra) uses market price G * Re = 130k * 10,000 = 1,300,000,000 (NVL out-of-DM is 0)
  // - sA1 / sA3 (Giá trị tính sức mua & cho vay tối đa) enforces price cap P = min(130k, MP=120k) = 1,200,000,000 -> sA3 = 600,000,000
  assert.equal(res.As, 1_300_000_000);
  assert.equal(res.sA1, 1_200_000_000);
  assert.equal(res.sA3, 600_000_000);
  // Principal debt D0 = 650M, Total debt D = 650M, Cash C = 50M -> Cash-offset D2 = 50M, At = 1,350M - 650M = 700M, den = 1,300M
  assert.equal(res.D0, 650_000_000);
  assert.equal(res.D, 650_000_000);
  assert.equal(res.D2, 50_000_000);
  assert.equal(res.At, 700_000_000);
  // Ra = 700M / 1,300M = 53.85% -> An toàn
  assert.ok(res.Ra !== null && Math.abs(res.Ra - 700 / 1300) < 1e-6);
  assert.equal(res.stt.k, 'ok');

  // Drop threshold to Call Margin (Rw = 40%): verify drop > 0
  const dropCall = res.dropTo(0.4);
  assert.ok(dropCall !== null && dropCall.drop > 0.2 && dropCall.drop < 0.25);

  // Simulate Force-Sell state (debt = 900M, cash = 0 -> At = 400M, Ra = 400/1300 = 30.77% < Rf = 35% -> Force Sell)
  const forceAcc: MarginSubAccount = {
    ...acc,
    C: 0,
    loans: [{ ...acc.loans[0], cur: 900_000_000 }],
  };
  const forceRes = computeMarginAccount(forceAcc, TEST_SETTINGS, TEST_CATALOG, '2026-12-08');
  assert.equal(forceRes.stt.k, 'force');
  const needTo40 = forceRes.need(0.4);
  // At = 400M, As = 1,300M, target 0.4 * 1,300M = 520M -> need 120M cash top-up!
  assert.equal(Math.round(needTo40.cash), 120_000_000);
});

test('solveMultiStockSellPlan & simulateMarginAccount find optimal lot-rounded sell plan to withdraw cash keeping Ra >= Rw', () => {
  const acc: MarginSubAccount = {
    ...createBlankMarginSubAccount(TEST_SETTINGS, '007C999222.10', 'Khách Cơ Cấu Danh Mục'),
    C: 10_000_000,
    holdings: [
      {
        code: 'FPT',
        inDM: true,
        S: 5_000,
        G: 120_000,
        MP: 120_000,
        R: 0.5,
        Rm: 0.5,
        Re: 1,
        cost: 100_000,
      },
      {
        code: 'HPG',
        inDM: true,
        S: 20_000,
        G: 28_000,
        MP: 32_000,
        R: 0.5,
        Rm: 0.5,
        Re: 1,
        cost: 30_000,
      },
    ],
    loans: [
      {
        loanNo: '2001',
        date: '2026-12-01',
        orig: 550_000_000,
        cur: 550_000_000,
        due: '2027-03-01',
        int0: 0,
        asOf: '2026-12-08',
      },
    ],
  };

  const r0 = computeMarginAccount(acc, TEST_SETTINGS, TEST_CATALOG, '2026-12-08');
  const cands = buildSellComboCandidates(acc, r0);
  assert.equal(cands.length, 2);

  const withdrawAmount = 100_000_000;
  const plan = solveMultiStockSellPlan(
    cands,
    (sells) => {
      const sim = simulateMarginAccount(
        acc,
        { sells, repay: false, wd: withdrawAmount },
        TEST_SETTINGS,
        TEST_CATALOG,
        '2026-12-08'
      );
      const r1 = computeMarginAccount(sim, TEST_SETTINGS, TEST_CATALOG, '2026-12-08');
      const r0PreWd = computeMarginAccount(
        simulateMarginAccount(
          acc,
          { sells, repay: false },
          TEST_SETTINGS,
          TEST_CATALOG,
          '2026-12-08'
        ),
        TEST_SETTINGS,
        TEST_CATALOG,
        '2026-12-08'
      );
      return r0PreWd.Cw >= withdrawAmount - 0.5 && (r1.Ra === null || r1.Ra >= 0.4 - 1e-9);
    },
    'adv',
    100
  );

  assert.ok(plan !== null && plan.length > 0);
  for (const leg of plan) {
    assert.equal(leg.q % 100, 0);
  }
  const afterSim = simulateMarginAccount(
    acc,
    { sells: plan, repay: false, wd: withdrawAmount },
    TEST_SETTINGS,
    TEST_CATALOG,
    '2026-12-08'
  );
  const afterRes = computeMarginAccount(afterSim, TEST_SETTINGS, TEST_CATALOG, '2026-12-08');
  assert.ok(afterRes.Ra === null || afterRes.Ra >= 0.4 - 1e-6);
});

test('hydrateAccountWithLiveQuotes hydrates exact VND/share for both stocks and low-priced CWs without 1000x inflation', () => {
  const acc: MarginSubAccount = {
    ...createBlankMarginSubAccount(TEST_SETTINGS, '007C999333.10', 'Khách Test Giá Live'),
    holdings: [
      { code: 'MWG', inDM: true, S: 2_000, G: null },
      { code: 'CACB2623', inDM: false, S: 50_000, G: null },
    ],
  };

  const hydrated = hydrateAccountWithLiveQuotes(
    acc,
    {
      MWG: 61_500,
      CACB2623: 1_850,
    },
    []
  );

  assert.equal(hydrated.holdings[0].G, 61_500);
  assert.equal(hydrated.holdings[1].G, 1_850);
});
