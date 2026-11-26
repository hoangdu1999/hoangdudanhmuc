import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContactTodayQueue,
  computeAdminWidgetMetrics,
  formatAppleVndCompact,
  formatVietnamAppleDateHeader,
  getVietnamExchangeTone,
} from './appleWidgets';
import { ClientPortfolio, Recommendation } from './types';

function makeClient(partial: Partial<ClientPortfolio>): ClientPortfolio {
  return {
    id: partial.id ?? 'c1',
    accountNumber: partial.accountNumber ?? '007C000001.01',
    fullName: partial.fullName ?? 'Nguyễn Văn A',
    phone: partial.phone ?? '919889334',
    tier: partial.tier ?? 'STANDARD',
    supportStatus: partial.supportStatus ?? 'MONITORING',
    cashBalanceMillion: partial.cashBalanceMillion ?? 0,
    holdings: partial.holdings ?? [],
    holdingTickers: partial.holdingTickers ?? [],
    marginLoans: partial.marginLoans ?? [],
    notes: partial.notes ?? '',
    lastContactedAt: partial.lastContactedAt ?? '',
    lastImportedAt: partial.lastImportedAt ?? '2026-11-19T02:00:00.000Z',
    createdAt: '2026-11-01T00:00:00.000Z',
  };
}

function makeRec(partial: Partial<Recommendation>): Recommendation {
  return {
    id: partial.id ?? 'r1',
    ticker: partial.ticker ?? 'OCB',
    companyName: partial.companyName ?? 'Ngân hàng OCB',
    exchange: 'HOSE',
    sector: partial.sector ?? 'Ngân hàng',
    action: partial.action ?? 'MUA',
    analyst: 'Hoàng Dự',
    analystRole: 'Môi giới VBSE',
    publishStatus: 'PUBLISHED',
    status: partial.status ?? 'OPEN',
    createdAt: partial.createdAt ?? '2026-11-15T00:00:00.000Z',
    buyZoneMin: 11,
    buyZoneMax: 12,
    basePrice: partial.basePrice ?? 11.5,
    currentPrice: partial.currentPrice ?? 12.1,
    targetPrice: 14,
    stopLossPrice: 10.5,
    peakReturnPct: 5.2,
    thesis: 'Tích lũy tốt',
    risks: 'Rủi ro thị trường chung',
    technicals: {
      rsi14: 58,
      macdSignal: 'Tích cực',
      ma20: 11.4,
      ma50: 11.1,
      volumeRatio: 1.3,
      pe: 8.5,
      pb: 1.1,
      roe: 15.2,
    },
    priceHistory: [],
    lastSyncedAt: '2026-11-19T00:00:00.000Z',
    priceSource: 'Test',
  };
}

test('formatVietnamAppleDateHeader formats Thursday 19 Nov in UTC+7 accurately', () => {
  // 2026-11-19T02:00:00Z is 2026-11-19 09:00 in Vietnam (Thursday)
  const date = new Date('2026-11-19T02:00:00.000Z');
  assert.equal(formatVietnamAppleDateHeader(date), 'THỨ NĂM, 19 THÁNG 11');
});

test('computeAdminWidgetMetrics aggregates Margin debt, interest progress, urgent client & open recs', () => {
  const now = new Date('2026-11-19T03:00:00.000Z'); // 2026-11-19 10:00 VN
  const clients: ClientPortfolio[] = [
    makeClient({
      id: 'hung',
      fullName: 'Nguyễn Thanh Hùng',
      phone: '919889334',
      tier: 'MARGIN',
      holdings: [{ ticker: 'CTG', quantity: 1000 }],
      holdingTickers: ['CTG'],
      marginLoans: [
        {
          loanType: 'Margin',
          disbursementDate: '23/08/2026',
          maturityDate: '23/11/2026', // 4 days from 19/11/2026
          originalDebt: 1_500_000_000,
          currentDebt: 1_150_000_000,
          daysRemaining: 4,
          currentDueInterest: 25_000_000,
          estimatedDueInterest: 100_000_000,
          currentMarginRatio: 48,
          renewalCount: 0,
        },
      ],
    }),
    makeClient({
      id: 'ly',
      fullName: 'Huỳnh Minh Lý',
      phone: '908111222',
      tier: 'STANDARD',
      supportStatus: 'MONITORING',
      holdings: [{ ticker: 'OCB', quantity: 500 }],
      holdingTickers: ['OCB'],
    }),
  ];
  const recs = [makeRec({ ticker: 'OCB', status: 'OPEN' })];

  const metrics = computeAdminWidgetMetrics(clients, recs, now);
  assert.equal(metrics.totalClients, 2);
  assert.equal(metrics.marginClients, 1);
  assert.equal(metrics.totalMarginDebt, 1_150_000_000);
  assert.equal(metrics.interestProgressPct, 25);
  assert.equal(metrics.dueSoonCount, 1);
  assert.equal(metrics.mostUrgentMargin?.client.fullName, 'Nguyễn Thanh Hùng');
  assert.equal(metrics.mostUrgentMargin?.daysRemaining, 4);
  assert.equal(metrics.mostUrgentMargin?.countdownLabel, 'còn 4 ngày');
  assert.equal(metrics.mostUrgentMargin?.zaloUrl, 'https://zalo.me/0919889334');
  assert.equal(metrics.primaryOpenRec?.ticker, 'OCB');
  assert.equal(metrics.matchedToOpenClientsCount, 1);
});

test('buildContactTodayQueue prioritizes urgent maturing margin before matched recommendation clients', () => {
  const now = new Date('2026-11-19T03:00:00.000Z');
  const clients: ClientPortfolio[] = [
    makeClient({
      id: 'ly',
      fullName: 'Huỳnh Minh Lý',
      phone: '908111222',
      holdings: [{ ticker: 'OCB', quantity: 500 }],
      holdingTickers: ['OCB'],
    }),
    makeClient({
      id: 'hung',
      fullName: 'Nguyễn Thanh Hùng',
      phone: '919889334',
      tier: 'MARGIN',
      marginLoans: [
        {
          loanType: 'Margin',
          disbursementDate: '23/08/2026',
          maturityDate: '23/11/2026',
          originalDebt: 1_500_000_000,
          currentDebt: 1_150_000_000,
          daysRemaining: 4,
          currentDueInterest: 25_000_000,
          estimatedDueInterest: 100_000_000,
          currentMarginRatio: 48,
          renewalCount: 0,
        },
      ],
    }),
  ];
  const recs = [makeRec({ ticker: 'OCB', status: 'OPEN' })];

  const queue = buildContactTodayQueue(clients, recs, now);
  assert.equal(queue.length, 2);
  assert.equal(queue[0].client.id, 'hung');
  assert.equal(queue[0].reason, 'Margin đáo hạn sau 4 ngày');
  assert.equal(queue[0].tone, 'danger');
  assert.equal(queue[0].zaloUrl, 'https://zalo.me/0919889334');
  assert.equal(queue[1].client.id, 'ly');
  assert.equal(queue[1].reason, 'Trùng khuyến nghị · chưa liên hệ');
});

test('formatAppleVndCompact and getVietnamExchangeTone produce expected labels and tones', () => {
  assert.equal(formatAppleVndCompact(43_110_000_000), '43,11 tỷ');
  assert.equal(formatAppleVndCompact(333_000_000), '333,0 tr');
  assert.ok(getVietnamExchangeTone(6.99).barClass.includes('#AF52DE'));
  assert.ok(getVietnamExchangeTone(1.2).barClass.includes('#34C759'));
  assert.ok(getVietnamExchangeTone(0).barClass.includes('#FF9500'));
  assert.ok(getVietnamExchangeTone(-0.81).barClass.includes('#FF3B30'));
  assert.ok(getVietnamExchangeTone(-6.95).barClass.includes('#32ADE6'));
});
