import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAppPath,
  buildInsightShareUrl,
  buildPublicShareUrl,
  buildRecommendationShareUrl,
  parseAppLocation,
} from './routes';

test('parseAppLocation parses every public section and deep link accurately', () => {
  assert.deepEqual(parseAppLocation('/'), {
    viewMode: 'publish',
    tab: 'dashboard',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(parseAppLocation('/khuyen-nghi'), {
    viewMode: 'publish',
    tab: 'stock-analysis',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(parseAppLocation('/khuyen-nghi/rec-ocb-202611'), {
    viewMode: 'publish',
    tab: 'stock-analysis',
    insightId: null,
    recId: 'rec-ocb-202611',
  });
  assert.deepEqual(parseAppLocation('/goc-nhin-thi-truong'), {
    viewMode: 'publish',
    tab: 'market-insights',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(
    parseAppLocation('/goc-nhin-thi-truong/insight-closing-20261117'),
    {
      viewMode: 'publish',
      tab: 'market-insights',
      insightId: 'insight-closing-20261117',
      recId: null,
    }
  );
  assert.deepEqual(parseAppLocation('/phan-tich-hieu-suat'), {
    viewMode: 'publish',
    tab: 'analytics',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(parseAppLocation('/lich-su-khuyen-nghi'), {
    viewMode: 'publish',
    tab: 'history',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(parseAppLocation('/tinh-von-dau-tu'), {
    viewMode: 'publish',
    tab: 'calculator',
    insightId: null,
    recId: null,
  });
});

test('parseAppLocation parses admin routes and elevates admin-only tabs to admin mode', () => {
  assert.deepEqual(parseAppLocation('/admin'), {
    viewMode: 'admin',
    tab: 'dashboard',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(
    parseAppLocation('/admin/goc-nhin-thi-truong/insight-weekly-20261115'),
    {
      viewMode: 'admin',
      tab: 'market-insights',
      insightId: 'insight-weekly-20261115',
      recId: null,
    }
  );
  assert.deepEqual(parseAppLocation('/khach-hang'), {
    viewMode: 'admin',
    tab: 'clients',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(parseAppLocation('/admin/margin'), {
    viewMode: 'admin',
    tab: 'margin',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(parseAppLocation('/admin/canh-bao'), {
    viewMode: 'admin',
    tab: 'notifications',
    insightId: null,
    recId: null,
  });
  assert.deepEqual(parseAppLocation('/admin/anh-khuyen-nghi'), {
    viewMode: 'admin',
    tab: 'poster',
    insightId: null,
    recId: null,
  });
});

test('buildAppPath and share URL builders emit clean public share URLs without /admin prefix', () => {
  assert.equal(
    buildAppPath({
      viewMode: 'publish',
      tab: 'market-insights',
      insightId: 'insight-closing-20261117',
      recId: null,
    }),
    '/goc-nhin-thi-truong/insight-closing-20261117'
  );
  assert.equal(
    buildAppPath({
      viewMode: 'admin',
      tab: 'clients',
      insightId: null,
      recId: null,
    }),
    '/admin/khach-hang'
  );
  assert.equal(
    buildInsightShareUrl('https://example.com/', 'insight-closing-20261117'),
    'https://example.com/goc-nhin-thi-truong/insight-closing-20261117'
  );
  assert.equal(
    buildRecommendationShareUrl('https://example.com', 'rec-ocb-202611'),
    'https://example.com/khuyen-nghi/rec-ocb-202611'
  );
  assert.equal(
    buildPublicShareUrl('https://example.com', { tab: 'clients' }),
    'https://example.com/'
  );
});
