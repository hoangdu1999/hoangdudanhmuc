import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BATCH_2025_RECOMMENDATIONS,
  mergeBatchRecommendationsIfNeeded,
} from './batchRecommendations2025';
import { calculateReturnPct, validateRecommendationInput } from './rules';
import { sanitizeRecommendationForFirestore } from '../firebase/sanitize';

const EXPECTED_ROWS: Array<{
  date: string;
  ticker: string;
  status: 'TARGET_HIT' | 'STOP_LOSS';
  buy: number;
  sell: number;
  expectedPct: number;
}> = [
  { date: '2025-08-01', ticker: 'DIG', status: 'TARGET_HIT', buy: 21, sell: 23, expectedPct: 9.52 },
  { date: '2025-06-14', ticker: 'EIB', status: 'TARGET_HIT', buy: 28.5, sell: 28.5, expectedPct: 0 },
  { date: '2025-06-12', ticker: 'EVF', status: 'TARGET_HIT', buy: 10.5, sell: 11.5, expectedPct: 9.52 },
  { date: '2025-07-28', ticker: 'FCN', status: 'TARGET_HIT', buy: 15.35, sell: 17, expectedPct: 10.75 },
  { date: '2025-05-26', ticker: 'FMC', status: 'TARGET_HIT', buy: 35, sell: 38, expectedPct: 8.57 },
  { date: '2025-06-30', ticker: 'FPT', status: 'TARGET_HIT', buy: 118.5, sell: 126.5, expectedPct: 6.75 },
  { date: '2025-06-12', ticker: 'GAS', status: 'TARGET_HIT', buy: 63, sell: 68.9, expectedPct: 9.37 },
  { date: '2025-05-26', ticker: 'GMD', status: 'TARGET_HIT', buy: 54.5, sell: 60.9, expectedPct: 11.74 },
  { date: '2025-07-24', ticker: 'GVR', status: 'TARGET_HIT', buy: 31.5, sell: 31.5, expectedPct: 0 },
  { date: '2025-09-19', ticker: 'HDC', status: 'TARGET_HIT', buy: 35.2, sell: 40.5, expectedPct: 15.06 },
  { date: '2025-05-09', ticker: 'IDC', status: 'TARGET_HIT', buy: 38.3, sell: 42.5, expectedPct: 10.97 },
  { date: '2025-05-26', ticker: 'IDI', status: 'TARGET_HIT', buy: 6.15, sell: 6.63, expectedPct: 7.8 },
  { date: '2025-06-09', ticker: 'KSB', status: 'TARGET_HIT', buy: 16.5, sell: 17.2, expectedPct: 4.24 },
  { date: '2025-06-11', ticker: 'MWG', status: 'TARGET_HIT', buy: 62.4, sell: 66.5, expectedPct: 6.57 },
  { date: '2025-08-04', ticker: 'NDN', status: 'TARGET_HIT', buy: 11, sell: 11.8, expectedPct: 7.27 },
  { date: '2025-07-16', ticker: 'NT2', status: 'TARGET_HIT', buy: 19.2, sell: 20.8, expectedPct: 8.33 },
  { date: '2025-06-02', ticker: 'NTL', status: 'TARGET_HIT', buy: 17.25, sell: 19, expectedPct: 10.14 },
  { date: '2025-05-26', ticker: 'NVL', status: 'TARGET_HIT', buy: 12.5, sell: 16.2, expectedPct: 29.6 },
  { date: '2025-05-14', ticker: 'PAN', status: 'TARGET_HIT', buy: 23.9, sell: 27.3, expectedPct: 14.23 },
  { date: '2025-05-14', ticker: 'PHP', status: 'TARGET_HIT', buy: 36.6, sell: 38, expectedPct: 3.83 },
  { date: '2025-06-13', ticker: 'PVS', status: 'TARGET_HIT', buy: 32.5, sell: 36, expectedPct: 10.77 },
  { date: '2025-08-01', ticker: 'SAM', status: 'TARGET_HIT', buy: 7.6, sell: 9.2, expectedPct: 21.05 },
  { date: '2025-05-14', ticker: 'VGS', status: 'TARGET_HIT', buy: 24.6, sell: 24.8, expectedPct: 0.81 },
  { date: '2025-05-26', ticker: 'VHC', status: 'TARGET_HIT', buy: 53, sell: 56.5, expectedPct: 6.6 },
  { date: '2025-07-21', ticker: 'VIB', status: 'TARGET_HIT', buy: 17.05, sell: 24.5, expectedPct: 43.7 },
  { date: '2025-08-05', ticker: 'BID', status: 'STOP_LOSS', buy: 38.6, sell: 38.25, expectedPct: -0.91 },
  { date: '2025-08-12', ticker: 'CMG', status: 'STOP_LOSS', buy: 42, sell: 41.6, expectedPct: -0.95 },
  { date: '2025-08-13', ticker: 'CMG', status: 'STOP_LOSS', buy: 42, sell: 41.6, expectedPct: -0.95 },
];

test('BATCH_2025_RECOMMENDATIONS matches all 28 spreadsheet rows, exact return %, validation, and Firestore schema', () => {
  assert.equal(BATCH_2025_RECOMMENDATIONS.length, 28);

  const ids = new Set<string>();
  for (let i = 0; i < EXPECTED_ROWS.length; i++) {
    const expected = EXPECTED_ROWS[i];
    const rec = BATCH_2025_RECOMMENDATIONS[i];

    assert.equal(ids.has(rec.id), false, `Duplicate id: ${rec.id}`);
    ids.add(rec.id);
    assert.match(rec.id, /^[a-zA-Z0-9_-]{2,128}$/);
    assert.equal(rec.createdAt, expected.date);
    assert.equal(rec.ticker, expected.ticker);
    assert.equal(rec.status, expected.status);
    assert.equal(rec.basePrice, expected.buy);
    assert.equal(rec.currentPrice, expected.sell);
    assert.equal(rec.closedPrice, expected.sell);

    const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
    assert.equal(ret, expected.expectedPct, `Return mismatch for ${rec.ticker}`);

    const validationErrors = validateRecommendationInput(rec);
    assert.deepEqual(
      validationErrors,
      [],
      `Validation errors for ${rec.ticker}: ${validationErrors.join(', ')}`
    );

    const sanitized = sanitizeRecommendationForFirestore(rec);
    assert.equal(sanitized.id, rec.id);
    assert.equal(sanitized.ticker, rec.ticker);
    assert.equal(sanitized.publishStatus, 'PUBLISHED');
    assert.ok(typeof sanitized.thesis === 'string' && sanitized.thesis.length >= 10);
  }
});

test('mergeBatchRecommendationsIfNeeded merges only before initialization and avoids duplicates', () => {
  const existing = [BATCH_2025_RECOMMENDATIONS[0]];
  const merged = mergeBatchRecommendationsIfNeeded(existing, false);
  assert.equal(merged.length, 28);

  const afterInit = mergeBatchRecommendationsIfNeeded(existing, true);
  assert.equal(afterInit.length, 1);
});
