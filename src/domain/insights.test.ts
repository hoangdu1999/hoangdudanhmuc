import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildScenarioVerificationResult,
  computeScenarioAccuracySummary,
  detectMentionedRecommendationIds,
  extractAutoSummaryFromContent,
  generateFacebookZaloPost,
  generateVideoScript60to90s,
  hasInsightIndexSnapshot,
  hasInsightScenarios,
  isSectionEnabledForType,
  isUnifiedArticleInsight,
  parseQuickBulletinText,
  resolveLinkedRecommendations,
  validateMarketInsightInput,
} from './insights';
import { MarketInsight, Recommendation } from './types';

function makeSampleInsight(overrides: Partial<MarketInsight> = {}): MarketInsight {
  return {
    id: 'insight-closing-20261117',
    type: 'CLOSING_BELL',
    title: 'Closing Bell 17/11: Dòng tiền xoay trục về nhóm Ngân hàng và Công nghệ',
    summary:
      'VN-Index hồi phục cuối phiên nhờ lực cầu chủ động tại nhóm vốn hóa lớn và khối ngoại thu hẹp đà bán ròng.',
    publishStatus: 'PUBLISHED',
    sessionDate: '2026-11-17',
    scheduledWindow: '15:15–17:00',
    dataCutoffTime: '15:00 · 17/11/2026',
    dataSessionTag: 'CUOI_PHIEN',
    dataSource: 'HSX / HNX / FiinTrade',
    author: 'Hoàng Dự',
    authorRole: 'Giám đốc Tư vấn Đầu tư',
    createdAt: '2026-11-17T08:30:00.000Z',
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
      unchangedCount: 64,
      foreignNetBillionVnd: -145,
      supportZones: '1.250 – 1.255',
      resistanceZones: '1.280 – 1.288',
    },
    macroGlobalVietnam: 'Tỷ giá hạ nhiệt nhẹ, lợi suất TPCP Mỹ ổn định quanh 4.28%.',
    vnIndexVn30Analysis: 'VN-Index đóng cửa trên MA20, độ rộng nghiêng về bên mua.',
    liquidityBreadthAnalysis: 'Thanh khoản cải thiện 12% so với bình quân 5 phiên.',
    sectorFlowForeignAnalysis: 'Ngân hàng và Công nghệ dẫn dắt; Thép giữ nền tích lũy.',
    supportResistanceNote: 'Hỗ trợ 1.250-1.255 giữ vững tạo nền cho nhịp kiểm định 1.280.',
    positiveScenario: {
      title: 'Bứt phá vùng 1.275',
      triggerCondition: 'VN-Index vượt 1.275 điểm với thanh khoản trên 20.000 tỷ đồng',
      targetZone: '1.288 – 1.295 điểm',
      actionPlan: 'Gia tăng tỷ trọng nhóm dẫn dắt tại điểm kiểm định thành công.',
    },
    negativeScenario: {
      title: 'Kiểm định lại 1.250',
      triggerCondition: 'Áp lực bán quay lại khiến VN-Index đánh mất mốc 1.258 điểm',
      targetZone: '1.245 – 1.250 điểm',
      actionPlan: 'Giữ kỷ luật dừng lỗ, hạn chế mua đuổi giá xanh.',
    },
    tradingStrategy: 'Duy trì tỷ trọng cổ phiếu ở mức 65-70%, ưu tiên cổ phiếu có nền giá chặt.',
    recommendationReviewNote: 'OCB giữ nền tốt, HPG đạt mục tiêu, FPT tích lũy vùng hỗ trợ.',
    upcomingEvents: '',
    weeklyPerformanceNote: '',
    linkedRecommendationIds: ['rec-ocb', 'rec-hpg'],
    scenarioVerification: {
      status: 'UNVERIFIED',
    },
    ...overrides,
  };
}

const sampleRecs: Recommendation[] = [
  {
    id: 'rec-ocb',
    ticker: 'OCB',
    companyName: 'Ngân hàng TMCP Phương Đông',
    exchange: 'HOSE',
    sector: 'Ngân hàng',
    action: 'MUA',
    analyst: 'Trần Thu Hà',
    analystRole: 'Senior Analyst',
    publishStatus: 'PUBLISHED',
    status: 'OPEN',
    createdAt: '2026-11-14',
    buyZoneMin: 10.2,
    buyZoneMax: 10.6,
    basePrice: 10.48,
    currentPrice: 10.55,
    targetPrice: 10.8,
    stopLossPrice: 10.19,
    peakReturnPct: 1.15,
    thesis: 'Tín dụng Q4 tăng tốc.',
    risks: 'Chi phí dự phòng.',
    technicals: {
      rsi14: 56.4,
      macdSignal: 'Tích cực',
      ma20: 10.38,
      ma50: 10.12,
      volumeRatio: 1.28,
      pe: 6.8,
      pb: 0.92,
      roe: 14.2,
    },
    priceHistory: [],
    lastSyncedAt: '2026-11-17T08:00:00.000Z',
    priceSource: 'VN Market Feed',
  },
  {
    id: 'rec-hpg',
    ticker: 'HPG',
    companyName: 'Tập đoàn Hòa Phát',
    exchange: 'HOSE',
    sector: 'Thép & Vật liệu',
    action: 'MUA',
    analyst: 'Nguyễn Minh Tuấn',
    analystRole: 'Head of Research',
    publishStatus: 'PUBLISHED',
    status: 'TARGET_HIT',
    createdAt: '2026-10-28',
    buyZoneMin: 26.5,
    buyZoneMax: 27.3,
    basePrice: 27.0,
    currentPrice: 29.1,
    targetPrice: 29.0,
    stopLossPrice: 25.4,
    peakReturnPct: 7.78,
    thesis: 'Sản lượng tiêu thụ HRC tăng.',
    risks: 'Giá quặng biến động.',
    technicals: {
      rsi14: 68.2,
      macdSignal: 'Tích cực',
      ma20: 28.1,
      ma50: 27.05,
      volumeRatio: 1.64,
      pe: 12.1,
      pb: 1.52,
      roe: 13.6,
    },
    priceHistory: [],
    lastSyncedAt: '2026-11-17T08:00:00.000Z',
    priceSource: 'VN Market Feed',
  },
];

test('content matrix matches the 4 bulletin specifications exactly', () => {
  assert.equal(isSectionEnabledForType('MORNING_BRIEF', 'macroGlobalVietnam'), true);
  assert.equal(isSectionEnabledForType('MORNING_BRIEF', 'liquidityBreadth'), false);
  assert.equal(isSectionEnabledForType('MORNING_BRIEF', 'upcomingEvents'), true);
  assert.equal(isSectionEnabledForType('MORNING_BRIEF', 'recommendationPerformance'), false);

  assert.equal(isSectionEnabledForType('MIDDAY_PULSE', 'macroGlobalVietnam'), false);
  assert.equal(isSectionEnabledForType('MIDDAY_PULSE', 'liquidityBreadth'), true);
  assert.equal(isSectionEnabledForType('MIDDAY_PULSE', 'sectorFlowForeign'), true);
  assert.equal(isSectionEnabledForType('MIDDAY_PULSE', 'recommendationReview'), true);

  assert.equal(isSectionEnabledForType('CLOSING_BELL', 'macroGlobalVietnam'), true);
  assert.equal(isSectionEnabledForType('CLOSING_BELL', 'upcomingEvents'), false);
  assert.equal(isSectionEnabledForType('CLOSING_BELL', 'recommendationPerformance'), false);

  assert.equal(isSectionEnabledForType('WEEKLY_OUTLOOK', 'recommendationPerformance'), true);
  assert.equal(isSectionEnabledForType('WEEKLY_OUTLOOK', 'upcomingEvents'), true);
});

test('validateMarketInsightInput enforces data cutoff time and data source', () => {
  const missingSource = makeSampleInsight({ dataCutoffTime: '', dataSource: '' });
  const errors = validateMarketInsightInput(missingSource);
  assert.ok(errors.some((e) => e.includes('thời điểm chốt dữ liệu')));
  assert.ok(errors.some((e) => e.includes('nguồn dữ liệu')));

  const validErrors = validateMarketInsightInput(makeSampleInsight());
  assert.equal(validErrors.length, 0);
});

test('buildScenarioVerificationResult keeps UNVERIFIED when actual close data is insufficient', () => {
  const missingClose = buildScenarioVerificationResult({
    requestedStatus: 'POSITIVE_HIT',
    actualCloseIndex: undefined,
    actualSummary: 'Thị trường tăng điểm cuối phiên.',
    nowIso: '2026-11-17T10:00:00.000Z',
  });
  assert.equal(missingClose.status, 'UNVERIFIED');
  assert.equal(missingClose.verifiedAt, undefined);

  const missingSummary = buildScenarioVerificationResult({
    requestedStatus: 'POSITIVE_HIT',
    actualCloseIndex: 1278.5,
    actualSummary: 'Ngắn',
    nowIso: '2026-11-17T10:00:00.000Z',
  });
  assert.equal(missingSummary.status, 'UNVERIFIED');

  const verified = buildScenarioVerificationResult({
    requestedStatus: 'POSITIVE_HIT',
    actualCloseIndex: 1281.4,
    actualIndexChangePct: 1.02,
    actualSummary: 'VN-Index vượt 1.275 với thanh khoản 21.400 tỷ đồng, khớp kịch bản tích cực.',
    nowIso: '2026-11-17T10:00:00.000Z',
  });
  assert.equal(verified.status, 'POSITIVE_HIT');
  assert.equal(verified.actualCloseIndex, 1281.4);
  assert.ok(verified.verifiedAt);
});

test('computeScenarioAccuracySummary excludes unverified bulletins from verified accuracy %', () => {
  const summary = computeScenarioAccuracySummary([
    makeSampleInsight({
      id: 'a',
      scenarioVerification: { status: 'POSITIVE_HIT', actualCloseIndex: 1280, actualSummary: 'Khớp' },
    }),
    makeSampleInsight({
      id: 'b',
      scenarioVerification: { status: 'NEGATIVE_HIT', actualCloseIndex: 1248, actualSummary: 'Khớp' },
    }),
    makeSampleInsight({
      id: 'c',
      scenarioVerification: { status: 'NEUTRAL', actualCloseIndex: 1265, actualSummary: 'Đi ngang' },
    }),
    makeSampleInsight({
      id: 'd',
      scenarioVerification: { status: 'UNVERIFIED' },
    }),
  ]);

  assert.equal(summary.totalBulletins, 4);
  assert.equal(summary.verifiedCount, 3);
  assert.equal(summary.unverifiedCount, 1);
  assert.equal(summary.directionalHitCount, 2);
  assert.equal(summary.verifiedAccuracyPct, 66.67);
});

test('resolveLinkedRecommendations and multi-format outputs include cutoff timestamp and linked tickers', () => {
  const insight = makeSampleInsight();
  const linked = resolveLinkedRecommendations(insight, sampleRecs);
  assert.deepEqual(
    linked.map((r) => r.ticker),
    ['OCB', 'HPG']
  );

  // Verify fallback ticker resolution when live Firestore has a different ID suffix
  const customIdLinked = resolveLinkedRecommendations(
    { linkedRecommendationIds: ['rec-ocb-202611'] },
    [{ ...sampleRecs[0], id: 'rec-ocb-1763450000' }]
  );
  assert.equal(customIdLinked.length, 1);
  assert.equal(customIdLinked[0].id, 'rec-ocb-1763450000');

  const fbPost = generateFacebookZaloPost(insight, linked);
  assert.ok(fbPost.includes('15:00 · 17/11/2026'));
  assert.ok(fbPost.includes('HSX / HNX / FiinTrade'));
  assert.ok(fbPost.includes('OCB'));
  assert.ok(fbPost.includes('HPG'));

  const video = generateVideoScript60to90s(insight, linked);
  assert.ok(video.script.includes('15:00 · 17/11/2026'));
  assert.ok(video.script.includes('OCB'));
  assert.ok(video.estimatedSeconds >= 45 && video.estimatedSeconds <= 110);
});

test('quick 2-field bulletin validates cleanly and renders social/video without 0.00 placeholders', () => {
  const quickInsight = makeSampleInsight({
    title: 'Bản tin nhanh 07/12: Dòng tiền giữ nhịp nhóm Ngân hàng',
    summary: '',
    indexSnapshot: {
      vnIndex: 0,
      vnIndexChange: 0,
      vnIndexChangePct: 0,
      vn30: 0,
      vn30Change: 0,
      vn30ChangePct: 0,
      supportZones: '',
      resistanceZones: '',
    },
    macroGlobalVietnam: '',
    vnIndexVn30Analysis:
      'Thị trường duy trì nhịp tích lũy tích cực với thanh khoản chọn lọc tại nhóm ngân hàng. Nhà đầu tư ưu tiên nắm giữ OCB và HPG, hạn chế mua đuổi giá cao.',
    liquidityBreadthAnalysis: '',
    sectorFlowForeignAnalysis: '',
    supportResistanceNote: '',
    positiveScenario: { title: '', triggerCondition: '', targetZone: '', actionPlan: '' },
    negativeScenario: { title: '', triggerCondition: '', targetZone: '', actionPlan: '' },
    tradingStrategy: '',
    recommendationReviewNote: '',
  });

  assert.equal(validateMarketInsightInput(quickInsight).length, 0);
  assert.equal(hasInsightIndexSnapshot(quickInsight), false);
  assert.equal(hasInsightScenarios(quickInsight), false);
  assert.equal(isUnifiedArticleInsight(quickInsight), true);

  const autoSummary = extractAutoSummaryFromContent(quickInsight.vnIndexVn30Analysis);
  assert.ok(autoSummary.includes('Thị trường duy trì nhịp tích lũy'));

  const fbPost = generateFacebookZaloPost(quickInsight, sampleRecs);
  assert.equal(fbPost.includes('0.00'), false);
  assert.ok(fbPost.includes('Thị trường duy trì nhịp tích lũy'));
  assert.ok(fbPost.includes('OCB'));

  const video = generateVideoScript60to90s(quickInsight, sampleRecs);
  assert.equal(video.script.includes('0.00'), false);
  assert.ok(video.script.includes('OCB'));
});

test('parseQuickBulletinText and detectMentionedRecommendationIds extract headline, metrics, and tickers', () => {
  const raw = `Nhận định cuối phiên 07/12: Ngân hàng dẫn sóng

VN-Index đóng cửa tại 1.278,50 điểm (+10,05 điểm, +0,79%), VN30 đạt 1.345,20, thanh khoản đạt 19.200 tỷ đồng.
Vùng hỗ trợ quanh 1.260 - 1.265, kháng cự gần 1.290 - 1.300.
Cổ phiếu nổi bật hôm nay: OCB và HPG tiếp tục thu hút dòng tiền chủ động.`;

  const parsed = parseQuickBulletinText(raw);
  assert.equal(parsed.suggestedTitle, 'Nhận định cuối phiên 07/12: Ngân hàng dẫn sóng');
  assert.equal(parsed.detectedVnIndex, 1278.5);
  assert.equal(parsed.detectedVnIndexChange, 10.05);
  assert.equal(parsed.detectedVnIndexChangePct, 0.79);
  assert.equal(parsed.detectedVn30, 1345.2);
  assert.equal(parsed.detectedLiquidityBillion, 19200);
  assert.equal(parsed.detectedSupport, '1.260 - 1.265');
  assert.equal(parsed.detectedResistance, '1.290 - 1.300');

  const detectedIds = detectMentionedRecommendationIds(raw, sampleRecs);
  assert.deepEqual(detectedIds, ['rec-ocb', 'rec-hpg']);
});
