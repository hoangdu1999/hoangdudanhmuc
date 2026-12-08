import {
  applyPriceUpdateWithRules,
  calculateReturnPct,
  closeRecommendationPosition,
  round2,
} from '../domain/rules';
import {
  extractAutoSummaryFromContent,
  getDefaultCutoffForType,
  INSIGHT_TYPE_CONFIG,
} from '../domain/insights';
import {
  buildClientDocumentId,
  extractBaseAccountNumber,
  normalizeAccountNumber,
} from '../domain/clientPortfolio';
import {
  buildMarginSubAccountId,
  DEFAULT_MARGIN_SETTINGS,
  MarginBuyTarget,
  MarginCatalogItem,
  MarginGlobalSettings,
  MarginHoldingEntry,
  MarginLoanEntry,
  MarginSubAccount,
} from '../domain/marginEngine';
import {
  AlertLog,
  ClientHolding,
  ClientMarginLoan,
  ClientPortfolio,
  ClientSupportStatus,
  ClientTier,
  MarketInsight,
  MarketInsightType,
  NotificationConfig,
  PriceCandle,
  Recommendation,
} from '../domain/types';

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  const str = typeof value === 'string' ? value.trim() : fallback;
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

export function sanitizeFirestoreId(raw: string, prefix = 'doc'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (cleaned.length >= 2) return cleaned;
  return `${prefix}-${Date.now()}`;
}

export function sanitizeRecommendationForFirestore(
  rec: Recommendation
): Record<string, unknown> {
  const safeId = sanitizeFirestoreId(rec.id, 'rec');
  const safeTicker = clampString(rec.ticker.toUpperCase(), 6, 'VN');
  const buyZoneMin = round2(Math.max(0.01, Number(rec.buyZoneMin) || 0.01));
  const buyZoneMax = round2(Math.max(buyZoneMin, Number(rec.buyZoneMax) || buyZoneMin));
  const basePrice = round2(Math.max(0.01, Number(rec.basePrice) || 0.01));
  const currentPrice = round2(Math.max(0.01, Number(rec.currentPrice) || basePrice));
  const targetPrice = round2(Math.max(0.01, Number(rec.targetPrice) || basePrice));
  const stopLossPrice = round2(Math.max(0.01, Number(rec.stopLossPrice) || basePrice));
  const thesisRaw = clampString(rec.thesis, 4000);
  const thesis = thesisRaw.length >= 10 ? thesisRaw : `${thesisRaw} (Cập nhật khuyến nghị)`.slice(0, 4000);

  const safeHistory: PriceCandle[] = Array.isArray(rec.priceHistory)
    ? rec.priceHistory.slice(-365).map((c) => ({
        date: clampString(c.date, 32, rec.createdAt.slice(0, 10)),
        open: round2(Number(c.open) || basePrice),
        high: round2(Number(c.high) || basePrice),
        low: round2(Number(c.low) || basePrice),
        close: round2(Number(c.close) || currentPrice),
        volume: Math.max(0, Math.round(Number(c.volume) || 0)),
      }))
    : [];

  const docData: Record<string, unknown> = {
    id: safeId,
    ticker: safeTicker,
    companyName: clampString(rec.companyName, 200, safeTicker),
    exchange: rec.exchange === 'HNX' || rec.exchange === 'UPCOM' ? rec.exchange : 'HOSE',
    sector: clampString(rec.sector, 100, 'Ngân hàng'),
    action: rec.action === 'BAN' ? 'BAN' : 'MUA',
    analyst: clampString(rec.analyst, 120, 'Hoàng Dự'),
    analystRole: clampString(rec.analystRole ?? '', 120),
    publishStatus: rec.publishStatus === 'DRAFT' ? 'DRAFT' : 'PUBLISHED',
    status:
      rec.status === 'TARGET_HIT' || rec.status === 'STOP_LOSS'
        ? rec.status
        : 'OPEN',
    createdAt: clampString(rec.createdAt, 32, new Date().toISOString().slice(0, 10)),
    buyZoneMin,
    buyZoneMax,
    basePrice,
    currentPrice,
    targetPrice,
    stopLossPrice,
    peakReturnPct: round2(Number(rec.peakReturnPct) || 0),
    thesis,
    risks: clampString(rec.risks ?? '', 2000),
    technicals: {
      rsi14: round2(Number(rec.technicals?.rsi14 ?? 55)),
      macdSignal:
        rec.technicals?.macdSignal === 'Trung tính' ||
        rec.technicals?.macdSignal === 'Tiêu cực'
          ? rec.technicals.macdSignal
          : 'Tích cực',
      ma20: round2(Number(rec.technicals?.ma20 ?? round2(basePrice * 0.99))),
      ma50: round2(Number(rec.technicals?.ma50 ?? round2(basePrice * 0.96))),
      volumeRatio: round2(Number(rec.technicals?.volumeRatio ?? 1.25)),
      pe: round2(Number(rec.technicals?.pe ?? 12.5)),
      pb: round2(Number(rec.technicals?.pb ?? 1.4)),
      roe: round2(Number(rec.technicals?.roe ?? 15.0)),
    },
    priceHistory: safeHistory,
    lastSyncedAt: clampString(rec.lastSyncedAt, 40, new Date().toISOString()),
    priceSource: clampString(rec.priceSource, 120, 'Khởi tạo thủ công'),
  };

  if (typeof rec.closedAt === 'string' && rec.closedAt.trim()) {
    docData.closedAt = clampString(rec.closedAt, 40);
  }
  if (typeof rec.closedPrice === 'number' && Number.isFinite(rec.closedPrice) && rec.closedPrice > 0) {
    docData.closedPrice = round2(rec.closedPrice);
  }
  if (rec.closeReason === 'TAKE_PROFIT' || rec.closeReason === 'STOP_LOSS') {
    docData.closeReason = rec.closeReason;
  }
  if (rec.closeType === 'MANUAL' || rec.closeType === 'AUTO') {
    docData.closeType = rec.closeType;
  }

  return docData;
}

export function sanitizeAlertForFirestore(alert: AlertLog): Record<string, unknown> {
  return {
    id: sanitizeFirestoreId(alert.id, 'alert'),
    recommendationId: sanitizeFirestoreId(alert.recommendationId, 'rec'),
    ticker: clampString(alert.ticker.toUpperCase(), 6, 'VN'),
    companyName: clampString(alert.companyName, 200),
    action: alert.action === 'BAN' ? 'BAN' : 'MUA',
    triggerType:
      alert.triggerType === 'TARGET_HIT' ||
      alert.triggerType === 'STOP_LOSS' ||
      alert.triggerType === 'BUY_ZONE'
        ? alert.triggerType
        : 'TEST',
    triggerPrice: round2(Math.max(0.01, Number(alert.triggerPrice) || 0.01)),
    thresholdPrice: round2(Math.max(0.01, Number(alert.thresholdPrice) || 0.01)),
    returnPct: round2(Number(alert.returnPct) || 0),
    message: clampString(alert.message, 1000),
    createdAt: clampString(alert.createdAt, 40, new Date().toISOString()),
    deliveries: Array.isArray(alert.deliveries)
      ? alert.deliveries.slice(0, 10).map((d) => ({
          channel: d.channel,
          status: d.status,
          detail: clampString(d.detail, 300),
        }))
      : [],
  };
}

export function sanitizeNotificationConfigForFirestore(
  config: NotificationConfig
): Record<string, unknown> {
  const port = Math.round(Number(config.smtpPort) || 587);
  return {
    emailEnabled: Boolean(config.emailEnabled),
    emailRecipients: clampString(config.emailRecipients, 1000),
    smtpHost: clampString(config.smtpHost, 200, 'smtp.gmail.com'),
    smtpPort: Math.min(65535, Math.max(1, port)),
    smtpSecure: Boolean(config.smtpSecure),
    smtpUser: clampString(config.smtpUser, 200),
    smtpPass: clampString(config.smtpPass, 200),
    fromEmail: clampString(config.fromEmail, 200, 'alerts@hoangdu-khuyennghi.vn'),
    telegramEnabled: Boolean(config.telegramEnabled),
    telegramBotToken: clampString(config.telegramBotToken, 200),
    telegramChatId: clampString(config.telegramChatId, 100),
    notifyOnTargetHit: Boolean(config.notifyOnTargetHit),
    notifyOnStopLoss: Boolean(config.notifyOnStopLoss),
    notifyOnBuyZone: Boolean(config.notifyOnBuyZone),
  };
}

export function buildNewRecommendationRecord(
  body: Partial<Recommendation>,
  nowIso: string
): Recommendation {
  const ticker = (body.ticker ?? '').trim().toUpperCase();
  const companyName = (body.companyName ?? '').trim();
  const analyst = (body.analyst ?? 'Hoàng Dự').trim() || 'Hoàng Dự';
  const thesis = (body.thesis ?? '').trim();
  const action = body.action === 'BAN' ? 'BAN' : 'MUA';
  const basePrice = round2(Number(body.basePrice));
  const currentPrice = round2(Number(body.currentPrice ?? body.basePrice));
  const targetPrice = round2(Number(body.targetPrice));
  const stopLossPrice = round2(Number(body.stopLossPrice));
  const buyZoneMin = round2(Number(body.buyZoneMin));
  const buyZoneMax = round2(Number(body.buyZoneMax));

  const today = nowIso.slice(0, 10);
  const initialRet = calculateReturnPct(action, basePrice, currentPrice);
  const initialCandle: PriceCandle = {
    date: today,
    open: basePrice,
    high: round2(Math.max(basePrice, currentPrice) * 1.01),
    low: round2(Math.min(basePrice, currentPrice) * 0.99),
    close: currentPrice,
    volume: 3250000,
  };

  const newRec: Recommendation = {
    id: sanitizeFirestoreId(`rec-${ticker.toLowerCase()}-${Date.now()}`, 'rec'),
    ticker,
    companyName,
    exchange: body.exchange ?? 'HOSE',
    sector: body.sector ?? 'Ngân hàng',
    action,
    analyst,
    analystRole: (body.analystRole ?? '').trim(),
    publishStatus: body.publishStatus === 'DRAFT' ? 'DRAFT' : 'PUBLISHED',
    status: 'OPEN',
    createdAt: (body.createdAt ?? today).slice(0, 10),
    buyZoneMin,
    buyZoneMax,
    basePrice,
    currentPrice,
    targetPrice,
    stopLossPrice,
    peakReturnPct: initialRet,
    thesis,
    risks: (body.risks ?? 'Biến động chung của thị trường và thanh khoản ngành.').trim(),
    technicals: body.technicals ?? {
      rsi14: 55,
      macdSignal: 'Tích cực',
      ma20: round2(basePrice * 0.99),
      ma50: round2(basePrice * 0.96),
      volumeRatio: 1.25,
      pe: 12.5,
      pb: 1.4,
      roe: 15.0,
    },
    priceHistory:
      Array.isArray(body.priceHistory) && body.priceHistory.length > 0
        ? body.priceHistory
        : [initialCandle],
    lastSyncedAt: nowIso,
    priceSource: 'Khởi tạo thủ công',
  };

  const ruleOutcome = applyPriceUpdateWithRules(newRec, currentPrice, nowIso);
  newRec.status = ruleOutcome.nextStatus;
  newRec.closedAt = ruleOutcome.closedAt;
  newRec.peakReturnPct = ruleOutcome.peakReturnPct;
  if (ruleOutcome.transitioned) {
    newRec.closedPrice = currentPrice;
    newRec.closeReason =
      ruleOutcome.nextStatus === 'TARGET_HIT' ? 'TAKE_PROFIT' : 'STOP_LOSS';
    newRec.closeType = 'AUTO';
  }

  return newRec;
}

export function buildUpdatedRecommendationRecord(
  existing: Recommendation,
  body: Partial<Recommendation> & { forceReopen?: boolean },
  nowIso: string
): { recommendation: Recommendation; transitioned: boolean } {
  const updatedCandidate: Recommendation = {
    ...existing,
    ...body,
    id: existing.id,
    createdAt: existing.createdAt,
    ticker: (body.ticker ?? existing.ticker).trim().toUpperCase(),
    companyName: (body.companyName ?? existing.companyName).trim(),
    analyst: (body.analyst ?? existing.analyst).trim(),
    thesis: (body.thesis ?? existing.thesis).trim(),
    risks: (body.risks ?? existing.risks).trim(),
    basePrice: round2(Number(body.basePrice ?? existing.basePrice)),
    currentPrice: round2(Number(body.currentPrice ?? existing.currentPrice)),
    targetPrice: round2(Number(body.targetPrice ?? existing.targetPrice)),
    stopLossPrice: round2(Number(body.stopLossPrice ?? existing.stopLossPrice)),
    buyZoneMin: round2(Number(body.buyZoneMin ?? existing.buyZoneMin)),
    buyZoneMax: round2(Number(body.buyZoneMax ?? existing.buyZoneMax)),
  };

  if (body.forceReopen) {
    updatedCandidate.status = 'OPEN';
    updatedCandidate.closedAt = undefined;
    updatedCandidate.closedPrice = undefined;
    updatedCandidate.closeReason = undefined;
    updatedCandidate.closeType = undefined;
  }

  const prevStatus = existing.status;
  if (prevStatus !== 'OPEN' && !body.forceReopen) {
    updatedCandidate.currentPrice = existing.currentPrice;
    updatedCandidate.closedAt = existing.closedAt;
    updatedCandidate.closedPrice = existing.closedPrice;
    updatedCandidate.closeReason = existing.closeReason;
    updatedCandidate.closeType = existing.closeType;
  }

  const ruleResult = applyPriceUpdateWithRules(
    updatedCandidate,
    updatedCandidate.currentPrice,
    nowIso
  );
  updatedCandidate.status = ruleResult.nextStatus;
  updatedCandidate.closedAt = ruleResult.closedAt;
  updatedCandidate.peakReturnPct = ruleResult.peakReturnPct;
  if (ruleResult.transitioned) {
    updatedCandidate.closedPrice = updatedCandidate.currentPrice;
    updatedCandidate.closeReason =
      ruleResult.nextStatus === 'TARGET_HIT' ? 'TAKE_PROFIT' : 'STOP_LOSS';
    updatedCandidate.closeType = 'AUTO';
  }
  updatedCandidate.lastSyncedAt = nowIso;

  const updatedHistory = [...updatedCandidate.priceHistory];
  if (updatedHistory.length > 0) {
    const last = { ...updatedHistory[updatedHistory.length - 1] };
    const today = nowIso.slice(0, 10);
    if (last.date === today) {
      last.close = updatedCandidate.currentPrice;
      last.high = Math.max(last.high, updatedCandidate.currentPrice);
      last.low = Math.min(last.low, updatedCandidate.currentPrice);
      updatedHistory[updatedHistory.length - 1] = last;
    } else {
      updatedHistory.push({
        date: today,
        open: last.close,
        high: Math.max(last.close, updatedCandidate.currentPrice),
        low: Math.min(last.close, updatedCandidate.currentPrice),
        close: updatedCandidate.currentPrice,
        volume: 2800000,
      });
    }
    updatedCandidate.priceHistory = updatedHistory;
  }

  const transitioned =
    prevStatus === 'OPEN' &&
    (updatedCandidate.status === 'TARGET_HIT' ||
      updatedCandidate.status === 'STOP_LOSS');

  return { recommendation: updatedCandidate, transitioned };
}

export function buildClosedRecommendationRecord(
  existing: Recommendation,
  outcome: 'TARGET_HIT' | 'STOP_LOSS',
  closePrice: number,
  nowIso: string
): Recommendation {
  const closedResult = closeRecommendationPosition(
    existing,
    outcome,
    closePrice,
    nowIso
  );

  const today = nowIso.slice(0, 10);
  const updatedHistory = [...existing.priceHistory];
  if (updatedHistory.length > 0) {
    const last = { ...updatedHistory[updatedHistory.length - 1] };
    if (last.date === today) {
      last.close = closedResult.closedPrice;
      last.high = Math.max(last.high, closedResult.closedPrice);
      last.low = Math.min(last.low, closedResult.closedPrice);
      updatedHistory[updatedHistory.length - 1] = last;
    } else {
      updatedHistory.push({
        date: today,
        open: last.close,
        high: Math.max(last.close, closedResult.closedPrice),
        low: Math.min(last.close, closedResult.closedPrice),
        close: closedResult.closedPrice,
        volume: Math.round(last.volume * 1.1),
      });
    }
  }

  return {
    ...existing,
    status: closedResult.status,
    closedAt: closedResult.closedAt,
    closedPrice: closedResult.closedPrice,
    currentPrice: closedResult.currentPrice,
    peakReturnPct: closedResult.peakReturnPct,
    closeReason: closedResult.closeReason,
    closeType: closedResult.closeType,
    lastSyncedAt: nowIso,
    priceSource:
      outcome === 'TARGET_HIT' ? 'Đóng vị thế Chốt lời' : 'Đóng vị thế Cắt lỗ',
    priceHistory: updatedHistory,
  };
}

export function buildSyncedRecommendationRecord(
  rec: Recommendation,
  nextPrice: number,
  source: string,
  nowIso: string
): { recommendation: Recommendation; transitioned: boolean } {
  const today = nowIso.slice(0, 10);
  const ruleOutcome = applyPriceUpdateWithRules(rec, nextPrice, nowIso);

  const updatedHistory = [...rec.priceHistory];
  if (updatedHistory.length > 0) {
    const last = { ...updatedHistory[updatedHistory.length - 1] };
    if (last.date === today) {
      last.close = nextPrice;
      last.high = Math.max(last.high, nextPrice);
      last.low = Math.min(last.low, nextPrice);
      updatedHistory[updatedHistory.length - 1] = last;
    } else {
      updatedHistory.push({
        date: today,
        open: last.close,
        high: Math.max(last.close, nextPrice),
        low: Math.min(last.close, nextPrice),
        close: nextPrice,
        volume: Math.round(last.volume * 1.05),
      });
    }
  }

  const updatedRec: Recommendation = {
    ...rec,
    currentPrice: nextPrice,
    status: ruleOutcome.nextStatus,
    closedAt: ruleOutcome.closedAt,
    closedPrice: ruleOutcome.transitioned ? nextPrice : rec.closedPrice,
    closeReason: ruleOutcome.transitioned
      ? ruleOutcome.nextStatus === 'TARGET_HIT'
        ? 'TAKE_PROFIT'
        : 'STOP_LOSS'
      : rec.closeReason,
    closeType: ruleOutcome.transitioned ? 'AUTO' : rec.closeType,
    peakReturnPct: ruleOutcome.peakReturnPct,
    lastSyncedAt: nowIso,
    priceSource: source,
    priceHistory: updatedHistory,
  };

  return { recommendation: updatedRec, transitioned: ruleOutcome.transitioned };
}

export function sanitizeMarketInsightForFirestore(
  insight: MarketInsight
): Record<string, unknown> {
  const safeType: MarketInsightType =
    insight.type && INSIGHT_TYPE_CONFIG[insight.type] ? insight.type : 'CLOSING_BELL';
  const meta = INSIGHT_TYPE_CONFIG[safeType];
  const safeId = sanitizeFirestoreId(insight.id, 'insight');

  const rawSnap = insight.indexSnapshot ?? ({} as MarketInsight['indexSnapshot']);
  const parsedVn = Number(rawSnap.vnIndex);
  const parsedVn30 = Number(rawSnap.vn30);
  const indexSnapshot: Record<string, unknown> = {
    vnIndex: Number.isFinite(parsedVn) && parsedVn > 0 ? round2(parsedVn) : 0,
    vnIndexChange: round2(Number(rawSnap.vnIndexChange) || 0),
    vnIndexChangePct: round2(Number(rawSnap.vnIndexChangePct) || 0),
    vn30: Number.isFinite(parsedVn30) && parsedVn30 > 0 ? round2(parsedVn30) : 0,
    vn30Change: round2(Number(rawSnap.vn30Change) || 0),
    vn30ChangePct: round2(Number(rawSnap.vn30ChangePct) || 0),
    supportZones: clampString(rawSnap.supportZones, 160, ''),
    resistanceZones: clampString(rawSnap.resistanceZones, 160, ''),
  };

  if (
    typeof rawSnap.totalLiquidityBillionVnd === 'number' &&
    Number.isFinite(rawSnap.totalLiquidityBillionVnd) &&
    rawSnap.totalLiquidityBillionVnd >= 0
  ) {
    indexSnapshot.totalLiquidityBillionVnd = round2(rawSnap.totalLiquidityBillionVnd);
  }
  if (
    typeof rawSnap.advancersCount === 'number' &&
    Number.isFinite(rawSnap.advancersCount) &&
    rawSnap.advancersCount >= 0
  ) {
    indexSnapshot.advancersCount = Math.round(rawSnap.advancersCount);
  }
  if (
    typeof rawSnap.declinersCount === 'number' &&
    Number.isFinite(rawSnap.declinersCount) &&
    rawSnap.declinersCount >= 0
  ) {
    indexSnapshot.declinersCount = Math.round(rawSnap.declinersCount);
  }
  if (
    typeof rawSnap.unchangedCount === 'number' &&
    Number.isFinite(rawSnap.unchangedCount) &&
    rawSnap.unchangedCount >= 0
  ) {
    indexSnapshot.unchangedCount = Math.round(rawSnap.unchangedCount);
  }
  if (
    typeof rawSnap.foreignNetBillionVnd === 'number' &&
    Number.isFinite(rawSnap.foreignNetBillionVnd)
  ) {
    indexSnapshot.foreignNetBillionVnd = round2(rawSnap.foreignNetBillionVnd);
  }

  const sv = insight.scenarioVerification ?? { status: 'UNVERIFIED' as const };
  const scenarioVerification: Record<string, unknown> = {
    status:
      sv.status === 'POSITIVE_HIT' ||
      sv.status === 'NEGATIVE_HIT' ||
      sv.status === 'NEUTRAL'
        ? sv.status
        : 'UNVERIFIED',
  };
  if (
    typeof sv.actualCloseIndex === 'number' &&
    Number.isFinite(sv.actualCloseIndex) &&
    sv.actualCloseIndex > 0
  ) {
    scenarioVerification.actualCloseIndex = round2(sv.actualCloseIndex);
  }
  if (
    typeof sv.actualIndexChangePct === 'number' &&
    Number.isFinite(sv.actualIndexChangePct)
  ) {
    scenarioVerification.actualIndexChangePct = round2(sv.actualIndexChangePct);
  }
  if (typeof sv.actualSummary === 'string' && sv.actualSummary.trim()) {
    scenarioVerification.actualSummary = clampString(sv.actualSummary, 800);
  }
  if (typeof sv.verifiedAt === 'string' && sv.verifiedAt.trim()) {
    scenarioVerification.verifiedAt = clampString(sv.verifiedAt, 40);
  }

  const safeLinkedIds = Array.isArray(insight.linkedRecommendationIds)
    ? Array.from(
        new Set(
          insight.linkedRecommendationIds
            .filter((x): x is string => typeof x === 'string' && x.trim().length >= 2)
            .map((x) => sanitizeFirestoreId(x, 'rec'))
        )
      ).slice(0, 20)
    : [];

  const tradingStrategy = clampString(insight.tradingStrategy, 5000);

  const titleRaw = clampString(insight.title, 240);
  const title = titleRaw.length >= 4 ? titleRaw : `${meta.shortLabel} - ${titleRaw}`;

  const validTags = new Set(['TRUOC_PHIEN', 'TRONG_PHIEN', 'CUOI_PHIEN', 'CUOI_TUAN']);
  const dataSessionTag = validTags.has(insight.dataSessionTag)
    ? insight.dataSessionTag
    : meta.defaultSessionTag;

  const posTrigger = clampString(insight.positiveScenario?.triggerCondition, 500);
  const negTrigger = clampString(insight.negativeScenario?.triggerCondition, 500);

  const mainNarrative = clampString(insight.vnIndexVn30Analysis, 20000);
  const rawSummary = clampString(insight.summary, 2000);
  const effectiveSummary =
    rawSummary ||
    clampString(
      extractAutoSummaryFromContent(mainNarrative || tradingStrategy, 240),
      2000
    );

  return {
    id: safeId,
    type: safeType,
    title,
    summary: effectiveSummary,
    publishStatus: insight.publishStatus === 'DRAFT' ? 'DRAFT' : 'PUBLISHED',
    sessionDate: clampString(insight.sessionDate, 20, new Date().toISOString().slice(0, 10)).slice(0, 10),
    scheduledWindow: clampString(insight.scheduledWindow || meta.recommendedWindow, 40, meta.recommendedWindow),
    dataCutoffTime: clampString(insight.dataCutoffTime, 80, '15:00'),
    dataSessionTag,
    dataSource: clampString(insight.dataSource, 160, 'HSX / HNX'),
    author: clampString(insight.author, 120, 'Hoàng Dự'),
    authorRole: clampString(insight.authorRole, 120),
    createdAt: clampString(insight.createdAt, 40, new Date().toISOString()),
    indexSnapshot,
    macroGlobalVietnam: clampString(insight.macroGlobalVietnam, 3000),
    vnIndexVn30Analysis: mainNarrative,
    liquidityBreadthAnalysis: clampString(insight.liquidityBreadthAnalysis, 3000),
    sectorFlowForeignAnalysis: clampString(insight.sectorFlowForeignAnalysis, 3000),
    supportResistanceNote: clampString(insight.supportResistanceNote, 2000),
    positiveScenario: posTrigger
      ? {
          title: clampString(insight.positiveScenario?.title, 200, 'Kịch bản tích cực') || 'Kịch bản tích cực',
          triggerCondition: posTrigger,
          targetZone: clampString(insight.positiveScenario?.targetZone, 160),
          actionPlan: clampString(insight.positiveScenario?.actionPlan, 500),
        }
      : {
          title: '',
          triggerCondition: '',
          targetZone: '',
          actionPlan: '',
        },
    negativeScenario: negTrigger
      ? {
          title: clampString(insight.negativeScenario?.title, 200, 'Kịch bản tiêu cực') || 'Kịch bản tiêu cực',
          triggerCondition: negTrigger,
          targetZone: clampString(insight.negativeScenario?.targetZone, 160),
          actionPlan: clampString(insight.negativeScenario?.actionPlan, 500),
        }
      : {
          title: '',
          triggerCondition: '',
          targetZone: '',
          actionPlan: '',
        },
    tradingStrategy,
    recommendationReviewNote: clampString(insight.recommendationReviewNote, 3000),
    upcomingEvents: clampString(insight.upcomingEvents, 2000),
    weeklyPerformanceNote: clampString(insight.weeklyPerformanceNote, 2000),
    linkedRecommendationIds: safeLinkedIds,
    scenarioVerification,
  };
}

export function buildNewMarketInsightRecord(
  body: Partial<MarketInsight>,
  nowIso: string
): MarketInsight {
  const safeType: MarketInsightType =
    body.type && INSIGHT_TYPE_CONFIG[body.type] ? body.type : 'CLOSING_BELL';
  const meta = INSIGHT_TYPE_CONFIG[safeType];
  const sessionDate = (body.sessionDate ?? nowIso.slice(0, 10)).slice(0, 10);
  const slug = safeType.toLowerCase().replace(/_/g, '-');

  const mainBody = (body.vnIndexVn30Analysis ?? '').trim();
  const stratBody = (body.tradingStrategy ?? '').trim();
  const explicitSummary = (body.summary ?? '').trim();
  const derivedSummary =
    explicitSummary || extractAutoSummaryFromContent(mainBody || stratBody, 240);

  return {
    id: sanitizeFirestoreId(`insight-${slug}-${Date.now()}`, 'insight'),
    type: safeType,
    title: (body.title ?? '').trim(),
    summary: derivedSummary,
    publishStatus: body.publishStatus === 'DRAFT' ? 'DRAFT' : 'PUBLISHED',
    sessionDate,
    scheduledWindow: (body.scheduledWindow ?? meta.recommendedWindow).trim() || meta.recommendedWindow,
    dataCutoffTime: (body.dataCutoffTime ?? '').trim() || getDefaultCutoffForType(safeType, sessionDate),
    dataSessionTag: body.dataSessionTag ?? meta.defaultSessionTag,
    dataSource: (body.dataSource ?? '').trim() || 'HSX / HNX / FiinTrade',
    author: (body.author ?? 'Hoàng Dự').trim() || 'Hoàng Dự',
    authorRole: (body.authorRole ?? 'Giám đốc Tư vấn Đầu tư').trim(),
    createdAt: nowIso,
    indexSnapshot: {
      vnIndex: round2(Number(body.indexSnapshot?.vnIndex) || 0),
      vnIndexChange: round2(Number(body.indexSnapshot?.vnIndexChange) || 0),
      vnIndexChangePct: round2(Number(body.indexSnapshot?.vnIndexChangePct) || 0),
      vn30: round2(Number(body.indexSnapshot?.vn30) || 0),
      vn30Change: round2(Number(body.indexSnapshot?.vn30Change) || 0),
      vn30ChangePct: round2(Number(body.indexSnapshot?.vn30ChangePct) || 0),
      ...(typeof body.indexSnapshot?.totalLiquidityBillionVnd === 'number' &&
      Number.isFinite(body.indexSnapshot.totalLiquidityBillionVnd)
        ? { totalLiquidityBillionVnd: round2(body.indexSnapshot.totalLiquidityBillionVnd) }
        : {}),
      ...(typeof body.indexSnapshot?.advancersCount === 'number' &&
      Number.isFinite(body.indexSnapshot.advancersCount)
        ? { advancersCount: Math.round(body.indexSnapshot.advancersCount) }
        : {}),
      ...(typeof body.indexSnapshot?.declinersCount === 'number' &&
      Number.isFinite(body.indexSnapshot.declinersCount)
        ? { declinersCount: Math.round(body.indexSnapshot.declinersCount) }
        : {}),
      ...(typeof body.indexSnapshot?.unchangedCount === 'number' &&
      Number.isFinite(body.indexSnapshot.unchangedCount)
        ? { unchangedCount: Math.round(body.indexSnapshot.unchangedCount) }
        : {}),
      ...(typeof body.indexSnapshot?.foreignNetBillionVnd === 'number' &&
      Number.isFinite(body.indexSnapshot.foreignNetBillionVnd)
        ? { foreignNetBillionVnd: round2(body.indexSnapshot.foreignNetBillionVnd) }
        : {}),
      supportZones: (body.indexSnapshot?.supportZones ?? '').trim(),
      resistanceZones: (body.indexSnapshot?.resistanceZones ?? '').trim(),
    },
    macroGlobalVietnam: (body.macroGlobalVietnam ?? '').trim(),
    vnIndexVn30Analysis: (body.vnIndexVn30Analysis ?? '').trim(),
    liquidityBreadthAnalysis: (body.liquidityBreadthAnalysis ?? '').trim(),
    sectorFlowForeignAnalysis: (body.sectorFlowForeignAnalysis ?? '').trim(),
    supportResistanceNote: (body.supportResistanceNote ?? '').trim(),
    positiveScenario: {
      title: (body.positiveScenario?.title ?? '').trim(),
      triggerCondition: (body.positiveScenario?.triggerCondition ?? '').trim(),
      targetZone: (body.positiveScenario?.targetZone ?? '').trim(),
      actionPlan: (body.positiveScenario?.actionPlan ?? '').trim(),
    },
    negativeScenario: {
      title: (body.negativeScenario?.title ?? '').trim(),
      triggerCondition: (body.negativeScenario?.triggerCondition ?? '').trim(),
      targetZone: (body.negativeScenario?.targetZone ?? '').trim(),
      actionPlan: (body.negativeScenario?.actionPlan ?? '').trim(),
    },
    tradingStrategy: (body.tradingStrategy ?? '').trim(),
    recommendationReviewNote: (body.recommendationReviewNote ?? '').trim(),
    upcomingEvents: (body.upcomingEvents ?? '').trim(),
    weeklyPerformanceNote: (body.weeklyPerformanceNote ?? '').trim(),
    linkedRecommendationIds: Array.isArray(body.linkedRecommendationIds)
      ? body.linkedRecommendationIds
      : [],
    scenarioVerification: body.scenarioVerification ?? { status: 'UNVERIFIED' },
  };
}

export function buildUpdatedMarketInsightRecord(
  existing: MarketInsight,
  body: Partial<MarketInsight>
): MarketInsight {
  const nextType = body.type && INSIGHT_TYPE_CONFIG[body.type] ? body.type : existing.type;
  const meta = INSIGHT_TYPE_CONFIG[nextType];

  const nextIndexSnapshot = body.indexSnapshot
    ? {
        ...body.indexSnapshot,
        ...(body.indexSnapshot.unchangedCount === undefined &&
        typeof existing.indexSnapshot.unchangedCount === 'number'
          ? { unchangedCount: existing.indexSnapshot.unchangedCount }
          : {}),
      }
    : existing.indexSnapshot;

  return {
    ...existing,
    ...body,
    id: existing.id,
    createdAt: existing.createdAt,
    type: nextType,
    scheduledWindow: (body.scheduledWindow ?? existing.scheduledWindow ?? meta.recommendedWindow).trim(),
    indexSnapshot: nextIndexSnapshot,
    positiveScenario: {
      ...existing.positiveScenario,
      ...(body.positiveScenario ?? {}),
    },
    negativeScenario: {
      ...existing.negativeScenario,
      ...(body.negativeScenario ?? {}),
    },
    scenarioVerification: body.scenarioVerification ?? existing.scenarioVerification ?? { status: 'UNVERIFIED' },
    linkedRecommendationIds: Array.isArray(body.linkedRecommendationIds)
      ? body.linkedRecommendationIds
      : existing.linkedRecommendationIds,
  };
}

export function sanitizeClientPortfolioForFirestore(
  client: ClientPortfolio
): Record<string, unknown> {
  const safeAccount = clampString(normalizeAccountNumber(client.accountNumber), 64, 'ACC');
  const safeId = sanitizeFirestoreId(
    client.id || buildClientDocumentId(safeAccount),
    'client'
  );
  const safeFullName = clampString(client.fullName, 160, safeAccount) || safeAccount;

  const validTiers: ClientTier[] = ['STANDARD', 'VIP', 'MARGIN', 'POTENTIAL'];
  const safeTier: ClientTier = validTiers.includes(client.tier) ? client.tier : 'STANDARD';

  const validStatuses: ClientSupportStatus[] = [
    'NEEDS_SUPPORT',
    'MONITORING',
    'CONTACTED',
  ];
  const safeSupportStatus: ClientSupportStatus = validStatuses.includes(
    client.supportStatus
  )
    ? client.supportStatus
    : 'MONITORING';

  const safeHoldings: ClientHolding[] = Array.isArray(client.holdings)
    ? client.holdings
        .slice(0, 100)
        .map((h) => {
          const ticker = typeof h.ticker === 'string' ? h.ticker.trim().toUpperCase() : '';
          const quantity = Math.max(0, Math.round(Number(h.quantity) || 0));
          const avgCost =
            typeof h.avgCost === 'number' && Number.isFinite(h.avgCost) && h.avgCost > 0
              ? round2(h.avgCost)
              : undefined;
          return {
            ticker,
            quantity,
            ...(avgCost !== undefined ? { avgCost } : {}),
          };
        })
        .filter((h) => /^[A-Z0-9]{2,12}$/.test(h.ticker) && h.quantity > 0)
    : [];

  const holdingTickers = Array.from(
    new Set(safeHoldings.map((h) => h.ticker))
  ).slice(0, 100);

  const safeMarginLoans: ClientMarginLoan[] = Array.isArray(client.marginLoans)
    ? client.marginLoans.slice(0, 50).map((loan) => {
        const originalDebt = Number(loan.originalDebt);
        const currentDebt = Number(loan.currentDebt);
        const currentDueInterest = Number(loan.currentDueInterest);
        const estimatedDueInterest = Number(loan.estimatedDueInterest);
        const renewalCount = Number(loan.renewalCount);

        const cleanLoan: ClientMarginLoan = {
          loanType: clampString(loan.loanType, 80, 'Vay ký quỹ') || 'Vay ký quỹ',
          disbursementDate: clampString(loan.disbursementDate ?? '', 32),
          maturityDate: clampString(loan.maturityDate ?? '', 32),
          originalDebt:
            Number.isFinite(originalDebt) && originalDebt >= 0
              ? Math.round(originalDebt)
              : 0,
          currentDebt:
            Number.isFinite(currentDebt) && currentDebt >= 0
              ? Math.round(currentDebt)
              : 0,
          currentDueInterest:
            Number.isFinite(currentDueInterest) && currentDueInterest >= 0
              ? Math.round(currentDueInterest)
              : 0,
          estimatedDueInterest:
            Number.isFinite(estimatedDueInterest) && estimatedDueInterest >= 0
              ? Math.round(estimatedDueInterest)
              : 0,
          renewalCount:
            Number.isFinite(renewalCount) && renewalCount >= 0
              ? Math.round(renewalCount)
              : 0,
        };

        if (
          typeof loan.daysRemaining === 'number' &&
          Number.isFinite(loan.daysRemaining)
        ) {
          cleanLoan.daysRemaining = Math.round(loan.daysRemaining);
        }
        if (
          typeof loan.currentMarginRatio === 'number' &&
          Number.isFinite(loan.currentMarginRatio) &&
          loan.currentMarginRatio !== 0
        ) {
          cleanLoan.currentMarginRatio = round2(loan.currentMarginRatio);
        }

        return cleanLoan;
      })
    : [];

  const rawCash = Number(client.cashBalanceMillion);
  const safeCash =
    Number.isFinite(rawCash) && rawCash >= 0 ? round2(rawCash) : 0;

  const nowIso = new Date().toISOString();

  const docData: Record<string, unknown> = {
    id: safeId,
    fullName: safeFullName,
    accountNumber: safeAccount,
    phone: clampString(client.phone ?? '', 40),
    gender: clampString(client.gender ?? '', 20),
    birthDate: clampString(client.birthDate ?? '', 32),
    email: clampString(client.email ?? '', 160),
    address: clampString(client.address ?? '', 300),
    openedDate: clampString(client.openedDate ?? '', 32),
    accountStatus: clampString(client.accountStatus ?? '', 60),
    tier: safeTier,
    supportStatus: safeSupportStatus,
    notes: clampString(client.notes ?? '', 1500),
    cashBalanceMillion: safeCash,
    holdings: safeHoldings,
    holdingTickers,
    marginLoans: safeMarginLoans,
    lastImportedAt: clampString(client.lastImportedAt, 40, nowIso),
    lastContactedAt: clampString(client.lastContactedAt ?? '', 40),
    createdAt: clampString(client.createdAt, 40, nowIso),
  };

  if (client.marginRisk && typeof client.marginRisk === 'object') {
    const r = client.marginRisk;
    const cleanRisk: Record<string, unknown> = {
      isCallMargin: Boolean(r.isCallMargin),
      addCashRequired: Math.max(0, Math.round(Number(r.addCashRequired) || 0)),
      sellStockRequired: Math.max(0, Math.round(Number(r.sellStockRequired) || 0)),
    };
    if (typeof r.ratioPct === 'number' && Number.isFinite(r.ratioPct)) {
      cleanRisk.ratioPct = round2(r.ratioPct);
    }
    if (typeof r.warningLevel === 'string' && r.warningLevel.trim()) {
      cleanRisk.warningLevel = clampString(r.warningLevel, 32);
    }
    if (
      typeof r.totalMarginAssets === 'number' &&
      Number.isFinite(r.totalMarginAssets) &&
      r.totalMarginAssets >= 0
    ) {
      cleanRisk.totalMarginAssets = Math.round(r.totalMarginAssets);
    }
    if (typeof r.netMarginEquity === 'number' && Number.isFinite(r.netMarginEquity)) {
      cleanRisk.netMarginEquity = Math.round(r.netMarginEquity);
    }
    docData.marginRisk = cleanRisk;
  }

  if (client.lastImportDelta && typeof client.lastImportDelta === 'object') {
    const d = client.lastImportDelta;
    const toTickerList = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? arr
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x) => clampString(x.toUpperCase(), 16))
            .slice(0, 30)
        : [];
    const cleanDelta: Record<string, unknown> = {
      recordedAt: clampString(d.recordedAt, 40, nowIso),
      addedTickers: toTickerList(d.addedTickers),
      removedTickers: toTickerList(d.removedTickers),
      changedTickers: toTickerList(d.changedTickers),
      marginDebtDelta: Math.round(Number(d.marginDebtDelta) || 0),
      cashDeltaMillion: round2(Number(d.cashDeltaMillion) || 0),
    };
    if (typeof d.isNewClient === 'boolean') {
      cleanDelta.isNewClient = d.isNewClient;
    }
    docData.lastImportDelta = cleanDelta;
  }

  return docData;
}

function finiteNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function finiteOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function sanitizeMarginHoldingItem(h: MarginHoldingEntry): Record<string, unknown> {
  const item: Record<string, unknown> = {
    code: clampString(String(h.code ?? '').toUpperCase(), 16),
    inDM: h.inDM !== false,
    S: Math.max(0, Math.round(finiteNum(h.S, 0))),
    S1: Math.max(0, Math.round(finiteNum(h.S1, 0))),
    S2: Math.max(0, Math.round(finiteNum(h.S2, 0))),
    S3: Math.max(0, Math.round(finiteNum(h.S3, 0))),
    C3: Math.max(0, Math.round(finiteNum(h.C3, 0))),
    S4: Math.max(0, Math.round(finiteNum(h.S4, 0))),
    G: finiteOrNull(h.G),
    MP: finiteOrNull(h.MP),
    R: finiteOrNull(h.R),
    Rm: finiteOrNull(h.Rm),
    Rn: finiteOrNull(h.Rn),
    Re: finiteOrNull(h.Re),
    Rr: finiteOrNull(h.Rr),
    Qmax: finiteOrNull(h.Qmax),
    Q3: finiteOrNull(h.Q3),
    Q4: finiteOrNull(h.Q4),
    L7: finiteOrNull(h.L7),
    Q7adj: Math.max(0, Math.round(finiteNum(h.Q7adj, 0))),
    roomUsed: finiteOrNull(h.roomUsed),
    cost: finiteOrNull(h.cost),
  };
  if (typeof h.own === 'boolean') item.own = h.own;
  if (typeof h.Gfix === 'boolean') item.Gfix = h.Gfix;
  return item;
}

function sanitizeMarginLoanItem(l: MarginLoanEntry): Record<string, unknown> {
  const item: Record<string, unknown> = {
    date: clampString(l.date, 20, new Date().toISOString().slice(0, 10)),
    orig: finiteOrNull(l.orig),
    cur: Math.max(0, Math.round(finiteNum(l.cur, 0))),
    due: typeof l.due === 'string' && l.due.trim() ? clampString(l.due, 20) : null,
    int0: finiteOrNull(l.int0),
    asOf: typeof l.asOf === 'string' && l.asOf.trim() ? clampString(l.asOf, 20) : null,
    ext: Math.max(0, Math.round(finiteNum(l.ext, 0))),
  };
  if (typeof l.loanNo === 'string' && l.loanNo.trim()) {
    item.loanNo = clampString(l.loanNo, 32);
  }
  return item;
}

function sanitizeMarginBuyTarget(buy: MarginBuyTarget | undefined): Record<string, unknown> {
  const b = buy ?? { code: '' };
  const out: Record<string, unknown> = {
    code: clampString(String(b.code ?? '').toUpperCase(), 16),
    inDM: b.inDM !== false,
    held: Boolean(b.held),
    R: finiteOrNull(b.R),
    MP: finiteOrNull(b.MP),
    ceil: finiteOrNull(b.ceil),
    price: finiteOrNull(b.price),
    room: finiteOrNull(b.room),
    L7: finiteOrNull(b.L7),
  };
  if (typeof b.own === 'boolean') out.own = b.own;
  return out;
}

export function sanitizeMarginSubAccountForFirestore(
  acc: MarginSubAccount
): Record<string, unknown> {
  const rawSub = clampString(String(acc.sub ?? '').toUpperCase(), 64);
  const safeId = sanitizeFirestoreId(
    acc.id || (rawSub ? buildMarginSubAccountId(rawSub) : ''),
    'msub'
  );
  const safeSub = rawSub || safeId.slice(0, 64);
  const safeBase = clampString(
    acc.baseAccount || extractBaseAccountNumber(safeSub),
    64,
    safeSub
  );
  const safeName = clampString(acc.name, 160, safeBase);

  const safeHoldings = Array.isArray(acc.holdings)
    ? acc.holdings.slice(0, 150).map(sanitizeMarginHoldingItem)
    : [];
  const safeLoans = Array.isArray(acc.loans)
    ? acc.loans.slice(0, 100).map(sanitizeMarginLoanItem)
    : [];

  const docData: Record<string, unknown> = {
    id: safeId,
    sub: safeSub,
    name: safeName,
    baseAccount: safeBase,
    C: Math.round(finiteNum(acc.C, 0)),
    C1: Math.round(finiteNum(acc.C1, 0)),
    C4: Math.round(finiteNum(acc.C4, 0)),
    C6: Math.round(finiteNum(acc.C6, 0)),
    BL: finiteOrNull(acc.BL),
    Dx: Math.round(finiteNum(acc.Dx, 0)),
    T205: Math.round(finiteNum(acc.T205, 0)),
    I0m: finiteOrNull(acc.I0m),
    pend: Math.round(finiteNum(acc.pend, 0)),
    Lmax: finiteOrNull(acc.Lmax),
    L1: finiteOrNull(acc.L1),
    L5: finiteOrNull(acc.L5),
    L6: finiteOrNull(acc.L6),
    Rw: finiteNum(acc.Rw, DEFAULT_MARGIN_SETTINGS.defRw),
    Rf: finiteNum(acc.Rf, DEFAULT_MARGIN_SETTINGS.defRf),
    Rre: finiteNum(acc.Rre, DEFAULT_MARGIN_SETTINGS.defRre),
    Rc: finiteNum(acc.Rc, 0),
    X: finiteNum(acc.X, 0),
    Rrut: finiteNum(acc.Rrut, 0.5),
    holdings: safeHoldings,
    loans: safeLoans,
    buy: sanitizeMarginBuyTarget(acc.buy),
  };

  const optStrings: Array<[keyof MarginSubAccount, number]> = [
    ['broker', 120],
    ['intro', 120],
    ['phone', 40],
    ['email', 160],
    ['contract', 64],
    ['branch', 120],
    ['pgd', 120],
    ['accStatus', 60],
    ['hdStatus', 60],
    ['group', 64],
    ['feeGroup', 64],
    ['opened', 32],
    ['warnFrom', 20],
    ['custAsOf', 20],
    ['pfAsOf', 20],
    ['debtAsOf', 20],
    ['createdAt', 40],
  ];

  for (const [key, maxLen] of optStrings) {
    const val = acc[key];
    if (typeof val === 'string' && val.trim()) {
      docData[key] = clampString(val, maxLen);
    }
  }

  return docData;
}

export function sanitizeMarginConfigForFirestore(
  settings: MarginGlobalSettings,
  catalog: MarginCatalogItem[]
): Record<string, unknown> {
  const s = { ...DEFAULT_MARGIN_SETTINGS, ...(settings ?? {}) };
  const cleanSettings: Record<string, unknown> = {
    rate: finiteNum(s.rate, DEFAULT_MARGIN_SETTINGS.rate),
    term: Math.max(1, Math.round(finiteNum(s.term, DEFAULT_MARGIN_SETTINGS.term))),
    roll: Math.max(0, Math.round(finiteNum(s.roll, DEFAULT_MARGIN_SETTINGS.roll))),
    warn: Math.max(0, Math.round(finiteNum(s.warn, DEFAULT_MARGIN_SETTINGS.warn))),
    feeBuy: finiteNum(s.feeBuy, DEFAULT_MARGIN_SETTINGS.feeBuy),
    feeSell: finiteNum(s.feeSell, DEFAULT_MARGIN_SETTINGS.feeSell),
    tax: finiteNum(s.tax, DEFAULT_MARGIN_SETTINGS.tax),
    advRate: finiteNum(s.advRate, DEFAULT_MARGIN_SETTINGS.advRate),
    advDays: Math.max(0, Math.round(finiteNum(s.advDays, DEFAULT_MARGIN_SETTINGS.advDays))),
    lot: Math.max(1, Math.round(finiteNum(s.lot, DEFAULT_MARGIN_SETTINGS.lot))),
    holidays: clampString(s.holidays ?? '', 2000),
    flagOut: Boolean(s.flagOut),
    flagOutPP: Boolean(s.flagOutPP),
    allowCheck: Boolean(s.allowCheck),
    defRw: finiteNum(s.defRw, DEFAULT_MARGIN_SETTINGS.defRw),
    defRf: finiteNum(s.defRf, DEFAULT_MARGIN_SETTINGS.defRf),
    defRre: finiteNum(s.defRre, DEFAULT_MARGIN_SETTINGS.defRre),
    roomNet: Boolean(s.roomNet),
    rateOD: finiteOrNull(s.rateOD),
    defR: finiteNum(s.defR, DEFAULT_MARGIN_SETTINGS.defR),
    defRm: finiteNum(s.defRm, DEFAULT_MARGIN_SETTINGS.defRm),
    bdHOSE: finiteNum(s.bdHOSE, DEFAULT_MARGIN_SETTINGS.bdHOSE),
    bdHNX: finiteNum(s.bdHNX, DEFAULT_MARGIN_SETTINGS.bdHNX),
    bdUPCOM: finiteNum(s.bdUPCOM, DEFAULT_MARGIN_SETTINGS.bdUPCOM),
    maxDays: finiteOrNull(s.maxDays),
  };

  const cleanCatalog = Array.isArray(catalog)
    ? catalog
        .filter((item) => item && typeof item.code === 'string')
        .slice(0, 1000)
        .map((item) => {
          const row: Record<string, unknown> = {
            code: clampString(item.code.toUpperCase(), 16),
            inDM: item.inDM !== false,
            R: finiteOrNull(item.R),
            Rm: finiteOrNull(item.Rm),
            Rn: finiteOrNull(item.Rn),
            Re: finiteOrNull(item.Re),
            G: finiteOrNull(item.G),
            MP: finiteOrNull(item.MP),
            room: finiteOrNull(item.room),
            L7: finiteOrNull(item.L7),
          };
          if (typeof item.ex === 'string' && item.ex.trim()) {
            row.ex = clampString(item.ex.toUpperCase(), 12);
          }
          return row;
        })
    : [];

  return {
    settings: cleanSettings,
    catalog: cleanCatalog,
  };
}

