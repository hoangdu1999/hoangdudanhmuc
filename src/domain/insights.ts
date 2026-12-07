import { calculateReturnPct, round2 } from './rules';
import {
  InsightSectionKey,
  InsightTypeMeta,
  MarketDataSessionTag,
  MarketInsight,
  MarketInsightType,
  PerformanceReport,
  Recommendation,
  ScenarioAccuracySummary,
  ScenarioVerificationStatus,
} from './types';

export const INSIGHT_TYPE_CONFIG: Record<MarketInsightType, InsightTypeMeta> = {
  CLOSING_BELL: {
    type: 'CLOSING_BELL',
    label: 'Closing Bell – Tổng kết cuối phiên',
    shortLabel: 'Cuối phiên',
    englishName: 'Closing Bell',
    recommendedWindow: '15:15–17:00',
    defaultSessionTag: 'CUOI_PHIEN',
    priorityBadge: 'Ưu tiên cao',
    description:
      'Đánh giá diễn biến chỉ số, thanh khoản, dòng tiền, khối ngoại, nhóm ngành, chỉ báo kỹ thuật và kịch bản phiên tiếp theo.',
    sections: {
      macroGlobalVietnam: true,
      vnIndexVn30: true,
      liquidityBreadth: true,
      sectorFlowForeign: true,
      supportResistance: true,
      scenarios: true,
      tradingStrategy: true,
      recommendationReview: true,
      upcomingEvents: false,
      recommendationPerformance: false,
    },
  },
  WEEKLY_OUTLOOK: {
    type: 'WEEKLY_OUTLOOK',
    label: 'Weekly Outlook – Chiến lược tuần',
    shortLabel: 'Chiến lược tuần',
    englishName: 'Weekly Outlook',
    recommendedWindow: 'Cuối tuần',
    defaultSessionTag: 'CUOI_TUAN',
    priorityBadge: 'Ưu tiên cao',
    description:
      'Tổng kết hiệu suất chỉ số, dòng tiền ngành, tác động vĩ mô, hiệu suất khuyến nghị và các kịch bản cho tuần tới.',
    sections: {
      macroGlobalVietnam: true,
      vnIndexVn30: true,
      liquidityBreadth: true,
      sectorFlowForeign: true,
      supportResistance: true,
      scenarios: true,
      tradingStrategy: true,
      recommendationReview: true,
      upcomingEvents: true,
      recommendationPerformance: true,
    },
  },
  MORNING_BRIEF: {
    type: 'MORNING_BRIEF',
    label: 'Morning Brief – Nhận định trước phiên',
    shortLabel: 'Trước phiên',
    englishName: 'Morning Brief',
    recommendedWindow: '07:30–08:45',
    defaultSessionTag: 'TRUOC_PHIEN',
    description:
      'Tổng hợp chứng khoán Mỹ, DXY, lợi suất trái phiếu, tỷ giá, vàng, dầu, vĩ mô và vùng hỗ trợ/kháng cự đầu ngày.',
    sections: {
      macroGlobalVietnam: true,
      vnIndexVn30: true,
      liquidityBreadth: false,
      sectorFlowForeign: false,
      supportResistance: true,
      scenarios: true,
      tradingStrategy: true,
      recommendationReview: false,
      upcomingEvents: true,
      recommendationPerformance: false,
    },
  },
  MIDDAY_PULSE: {
    type: 'MIDDAY_PULSE',
    label: 'Midday Pulse – Nhận định giữa phiên',
    shortLabel: 'Giữa phiên',
    englishName: 'Midday Pulse',
    recommendedWindow: '11:30–12:30',
    defaultSessionTag: 'TRONG_PHIEN',
    description:
      'Theo dõi VN-Index, thanh khoản buổi sáng, độ rộng, nhóm dẫn dắt, khối ngoại và cổ phiếu khuyến nghị.',
    sections: {
      macroGlobalVietnam: false,
      vnIndexVn30: true,
      liquidityBreadth: true,
      sectorFlowForeign: true,
      supportResistance: true,
      scenarios: true,
      tradingStrategy: true,
      recommendationReview: true,
      upcomingEvents: false,
      recommendationPerformance: false,
    },
  },
};

export const INSIGHT_TYPE_ORDER: MarketInsightType[] = [
  'CLOSING_BELL',
  'WEEKLY_OUTLOOK',
  'MORNING_BRIEF',
  'MIDDAY_PULSE',
];

export const DATA_SESSION_TAG_LABELS: Record<MarketDataSessionTag, string> = {
  TRUOC_PHIEN: 'Dữ liệu tham chiếu trước phiên',
  TRONG_PHIEN: 'Số liệu tạm tính giữa phiên (chưa kết phiên)',
  CUOI_PHIEN: 'Số liệu chốt cuối phiên',
  CUOI_TUAN: 'Số liệu tổng kết cuối tuần',
};

export const SCENARIO_STATUS_LABELS: Record<ScenarioVerificationStatus, string> = {
  UNVERIFIED: 'Chưa xác minh',
  POSITIVE_HIT: 'Khớp kịch bản tích cực',
  NEGATIVE_HIT: 'Khớp kịch bản tiêu cực',
  NEUTRAL: 'Diễn biến đi ngang / trung tính',
};

export function isSectionEnabledForType(
  type: MarketInsightType,
  section: InsightSectionKey
): boolean {
  return Boolean(INSIGHT_TYPE_CONFIG[type]?.sections[section]);
}

export function getInsightTypeMeta(type: MarketInsightType): InsightTypeMeta {
  return INSIGHT_TYPE_CONFIG[type];
}

export function formatInsightSessionDate(dateStr: string): string {
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function getDefaultCutoffForType(
  type: MarketInsightType,
  dateStr: string
): string {
  const vnDate = formatInsightSessionDate(dateStr);
  switch (type) {
    case 'MORNING_BRIEF':
      return `08:15 · ${vnDate}`;
    case 'MIDDAY_PULSE':
      return `11:30 · ${vnDate} (Tạm chốt phiên sáng)`;
    case 'WEEKLY_OUTLOOK':
      return `15:00 · ${vnDate} (Chốt tuần)`;
    default:
      return `15:00 · ${vnDate}`;
  }
}

export function buildSuggestedInsightTitle(
  type: MarketInsightType,
  dateStr: string
): string {
  const meta = getInsightTypeMeta(type);
  const shortDate = formatInsightSessionDate(dateStr).slice(0, 5);
  switch (type) {
    case 'MORNING_BRIEF':
      return `Nhận định trước phiên ${shortDate}: Tâm điểm thị trường & Kế hoạch hành động`;
    case 'MIDDAY_PULSE':
      return `Cập nhật giữa phiên ${shortDate}: Diễn biến dòng tiền & Nhóm ngành chú ý`;
    case 'WEEKLY_OUTLOOK':
      return `Chiến lược tuần (${shortDate}): Xu hướng thị trường & Danh mục trọng tâm`;
    default:
      return `Bản tin cuối phiên ${shortDate}: Tổng kết thị trường & Chiến lược giao dịch`;
  }
}

export function hasInsightIndexSnapshot(
  insight: Pick<MarketInsight, 'indexSnapshot'>
): boolean {
  return Boolean(
    insight.indexSnapshot &&
      typeof insight.indexSnapshot.vnIndex === 'number' &&
      Number.isFinite(insight.indexSnapshot.vnIndex) &&
      insight.indexSnapshot.vnIndex > 0
  );
}

export function hasInsightScenarios(
  insight: Pick<MarketInsight, 'positiveScenario' | 'negativeScenario'>
): boolean {
  return Boolean(
    insight.positiveScenario?.triggerCondition?.trim() &&
      insight.negativeScenario?.triggerCondition?.trim()
  );
}

export function isUnifiedArticleInsight(insight: MarketInsight): boolean {
  const hasMainBody = insight.vnIndexVn30Analysis.trim().length > 0;
  const hasOtherSplitSections = Boolean(
    insight.macroGlobalVietnam.trim() ||
      insight.liquidityBreadthAnalysis.trim() ||
      insight.sectorFlowForeignAnalysis.trim() ||
      insight.supportResistanceNote.trim() ||
      insight.recommendationReviewNote.trim() ||
      insight.upcomingEvents.trim()
  );
  return hasMainBody && !hasOtherSplitSections;
}

export function extractAutoSummaryFromContent(
  content: string,
  maxLen = 240
): string {
  const cleanedLines = content
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^[•\-*▪▸►+]\s*/, '')
        .replace(/^\d+[.)]\s*/, '')
        .trim()
    )
    .filter((line) => line.length > 0);

  if (cleanedLines.length === 0) return '';
  const joined = cleanedLines.slice(0, 2).join(' ');
  if (joined.length <= maxLen) return joined;
  const sliced = joined.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function detectMentionedRecommendationIds(
  text: string,
  allRecommendations: Recommendation[]
): string[] {
  if (!text.trim() || allRecommendations.length === 0) return [];
  const upperText = text.toUpperCase();
  const matchedIds: string[] = [];
  const seenTickers = new Set<string>();

  // Group recommendations by ticker, preferring OPEN positions first
  const sortedRecs = [...allRecommendations].sort((a, b) => {
    if (a.status === 'OPEN' && b.status !== 'OPEN') return -1;
    if (a.status !== 'OPEN' && b.status === 'OPEN') return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });

  for (const rec of sortedRecs) {
    const ticker = rec.ticker.trim().toUpperCase();
    if (!ticker || seenTickers.has(ticker)) continue;
    const escaped = ticker.replace(/[^A-Z0-9]/g, '');
    if (escaped.length < 3) continue;
    const pattern = new RegExp(`(^|[^A-Z0-9À-Ỹ])(${escaped})(?=$|[^A-Z0-9À-Ỹ])`, 'i');
    if (pattern.test(upperText)) {
      seenTickers.add(ticker);
      matchedIds.push(rec.id);
    }
  }

  return matchedIds.slice(0, 20);
}

function parseVnDecimal(raw: string): number | null {
  const trimmed = raw.trim().replace(/^\+/, '');
  if (!trimmed) return null;
  // Format like 1.268,45 or 1,268.45 or 1268.45 or 1268,45 or 18.450
  let normalized = trimmed;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(trimmed)) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) {
    normalized = trimmed.replace(/,/g, '');
  } else if (trimmed.includes(',') && !trimmed.includes('.')) {
    normalized = trimmed.replace(',', '.');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? round2(num) : null;
}

export interface ParsedQuickBulletinHints {
  suggestedTitle: string | null;
  remainingBody: string;
  detectedVnIndex?: number;
  detectedVnIndexChange?: number;
  detectedVnIndexChangePct?: number;
  detectedVn30?: number;
  detectedLiquidityBillion?: number;
  detectedSupport?: string;
  detectedResistance?: string;
}

export function parseQuickBulletinText(rawText: string): ParsedQuickBulletinHints {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { suggestedTitle: null, remainingBody: '' };
  }

  const lines = normalized.split('\n');
  const firstLine = lines[0].trim();
  let suggestedTitle: string | null = null;
  let remainingBody = normalized;

  const isBulletFirst = /^[•\-*▪▸►+]|\d+[.)]\s/.test(firstLine);
  if (
    lines.length >= 2 &&
    !isBulletFirst &&
    firstLine.length >= 8 &&
    firstLine.length <= 150
  ) {
    const rest = lines.slice(1).join('\n').trim();
    if (rest.length >= 15) {
      suggestedTitle = firstLine.replace(/^#+\s*/, '').trim();
      remainingBody = rest;
    }
  }

  const hints: ParsedQuickBulletinHints = {
    suggestedTitle,
    remainingBody,
  };

  const vnMatch =
    /VN-?INDEX[^0-9\n]{0,25}([12][.,]?\d{3}(?:[.,]\d{1,2})?|\d{3,4}(?:[.,]\d{1,2})?)(?:[^\n]{0,25}?([+-]\s*\d{1,3}(?:[.,]\d{1,2})?)\s*(?:đ|điểm))?(?:[^\n]{0,20}?([+-]?\s*\d{1,2}(?:[.,]\d{1,2})?)\s*%)?/i.exec(
      normalized
    );
  if (vnMatch) {
    const val = parseVnDecimal(vnMatch[1]);
    if (val && val >= 500 && val <= 4000) {
      hints.detectedVnIndex = val;
      if (vnMatch[2]) {
        const chg = parseVnDecimal(vnMatch[2].replace(/\s+/g, ''));
        if (chg !== null) hints.detectedVnIndexChange = chg;
      }
      if (vnMatch[3]) {
        const pct = parseVnDecimal(vnMatch[3].replace(/\s+/g, ''));
        if (pct !== null) {
          hints.detectedVnIndexChangePct =
            hints.detectedVnIndexChange !== undefined &&
            hints.detectedVnIndexChange < 0 &&
            pct > 0
              ? -pct
              : pct;
        }
      }
    }
  }

  const vn30Match =
    /VN30[^0-9\n]{0,25}([12][.,]?\d{3}(?:[.,]\d{1,2})?|\d{3,4}(?:[.,]\d{1,2})?)/i.exec(
      normalized
    );
  if (vn30Match) {
    const val30 = parseVnDecimal(vn30Match[1]);
    if (val30 && val30 >= 500 && val30 <= 4500) {
      hints.detectedVn30 = val30;
    }
  }

  const liqMatch =
    /thanh\s+khoản[^0-9\n]{0,25}(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d{4,6})\s*tỷ/i.exec(
      normalized
    );
  if (liqMatch) {
    const liq = parseVnDecimal(liqMatch[1]);
    if (liq && liq >= 500 && liq <= 200000) {
      hints.detectedLiquidityBillion = Math.round(liq);
    }
  }

  const supMatch =
    /hỗ\s+trợ[^0-9\n]{0,20}([12][.,]?\d{3}(?:\s*[-–~]\s*[12][.,]?\d{3})?)/i.exec(
      normalized
    );
  if (supMatch) {
    hints.detectedSupport = supMatch[1].trim();
  }

  const resMatch =
    /kháng\s+cự[^0-9\n]{0,20}([12][.,]?\d{3}(?:\s*[-–~]\s*[12][.,]?\d{3})?)/i.exec(
      normalized
    );
  if (resMatch) {
    hints.detectedResistance = resMatch[1].trim();
  }

  return hints;
}

export function resolveLinkedRecommendations(
  insight: Pick<MarketInsight, 'linkedRecommendationIds'>,
  allRecommendations: Recommendation[]
): Recommendation[] {
  if (!Array.isArray(insight.linkedRecommendationIds)) return [];
  const byId = new Map(allRecommendations.map((r) => [r.id, r]));
  const result: Recommendation[] = [];
  const seenIds = new Set<string>();

  for (const id of insight.linkedRecommendationIds) {
    let found = byId.get(id);
    if (!found) {
      const match = /^rec-([a-z0-9]{2,6})(?:-|$)/i.exec(id.trim());
      const ticker = match ? match[1].toUpperCase() : null;
      if (ticker) {
        const candidates = allRecommendations.filter(
          (r) => r.ticker.toUpperCase() === ticker
        );
        found =
          candidates.find((r) => r.status === 'OPEN') ?? candidates[0];
      }
    }
    if (found && !seenIds.has(found.id)) {
      seenIds.add(found.id);
      result.push(found);
    }
  }
  return result;
}

export function validateMarketInsightInput(
  input: Partial<MarketInsight>
): string[] {
  const errors: string[] = [];
  if (!input.title || input.title.trim().length < 4) {
    errors.push('Tiêu đề bản tin phải có ít nhất 4 ký tự.');
  }
  if (!input.type || !INSIGHT_TYPE_CONFIG[input.type]) {
    errors.push('Vui lòng chọn loại bản tin thị trường hợp lệ.');
  }
  if (!input.sessionDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.sessionDate.slice(0, 10))) {
    errors.push('Ngày giao dịch bản tin phải theo định dạng YYYY-MM-DD.');
  }
  if (!input.dataCutoffTime || input.dataCutoffTime.trim().length < 3) {
    errors.push('Bắt buộc ghi rõ thời điểm chốt dữ liệu (ví dụ: 15:00 · 17/11/2026).');
  }
  if (!input.dataSource || input.dataSource.trim().length < 2) {
    errors.push('Bắt buộc ghi rõ nguồn dữ liệu (ví dụ: HSX / HNX / FiinTrade).');
  }

  const vnIndexRaw = input.indexSnapshot?.vnIndex;
  const vn30Raw = input.indexSnapshot?.vn30;
  if (vnIndexRaw !== undefined && (!Number.isFinite(Number(vnIndexRaw)) || Number(vnIndexRaw) < 0)) {
    errors.push('Điểm số VN-Index không hợp lệ.');
  }
  if (vn30Raw !== undefined && (!Number.isFinite(Number(vn30Raw)) || Number(vn30Raw) < 0)) {
    errors.push('Điểm số VN30 không hợp lệ.');
  }

  const combinedBodyLength = [
    input.vnIndexVn30Analysis,
    input.tradingStrategy,
    input.summary,
    input.macroGlobalVietnam,
    input.liquidityBreadthAnalysis,
    input.sectorFlowForeignAnalysis,
    input.supportResistanceNote,
    input.recommendationReviewNote,
    input.upcomingEvents,
    input.weeklyPerformanceNote,
  ]
    .map((part) => (part ?? '').trim())
    .join('')
    .length;

  if (combinedBodyLength < 10) {
    errors.push('Vui lòng nhập nội dung bản tin (ít nhất 10 ký tự).');
  }

  return errors;
}

/**
 * Safely normalizes or verifies scenario outcome against actual end-of-session data.
 * If actual close data or summary is missing/insufficient, MUST keep status = 'UNVERIFIED'.
 */
export function buildScenarioVerificationResult(input: {
  requestedStatus: ScenarioVerificationStatus;
  actualCloseIndex?: number;
  actualIndexChangePct?: number;
  actualSummary?: string;
  nowIso: string;
}): MarketInsight['scenarioVerification'] {
  const hasValidClose =
    typeof input.actualCloseIndex === 'number' &&
    Number.isFinite(input.actualCloseIndex) &&
    input.actualCloseIndex > 0;
  const cleanSummary = (input.actualSummary ?? '').trim();

  if (
    input.requestedStatus === 'UNVERIFIED' ||
    !hasValidClose ||
    cleanSummary.length < 6
  ) {
    return {
      status: 'UNVERIFIED',
      ...(hasValidClose ? { actualCloseIndex: round2(input.actualCloseIndex!) } : {}),
      ...(typeof input.actualIndexChangePct === 'number' &&
      Number.isFinite(input.actualIndexChangePct)
        ? { actualIndexChangePct: round2(input.actualIndexChangePct) }
        : {}),
      ...(cleanSummary ? { actualSummary: cleanSummary } : {}),
    };
  }

  return {
    status: input.requestedStatus,
    actualCloseIndex: round2(input.actualCloseIndex!),
    actualIndexChangePct:
      typeof input.actualIndexChangePct === 'number' &&
      Number.isFinite(input.actualIndexChangePct)
        ? round2(input.actualIndexChangePct)
        : 0,
    actualSummary: cleanSummary,
    verifiedAt: input.nowIso,
  };
}

export function computeScenarioAccuracySummary(
  insights: MarketInsight[]
): ScenarioAccuracySummary {
  const totalBulletins = insights.length;
  let verifiedCount = 0;
  let unverifiedCount = 0;
  let positiveHitCount = 0;
  let negativeHitCount = 0;
  let neutralCount = 0;

  for (const item of insights) {
    const status = item.scenarioVerification?.status ?? 'UNVERIFIED';
    if (status === 'UNVERIFIED') {
      if (hasInsightScenarios(item)) {
        unverifiedCount++;
      }
    } else {
      verifiedCount++;
      if (status === 'POSITIVE_HIT') positiveHitCount++;
      else if (status === 'NEGATIVE_HIT') negativeHitCount++;
      else if (status === 'NEUTRAL') neutralCount++;
    }
  }

  const directionalHitCount = positiveHitCount + negativeHitCount;
  const verifiedAccuracyPct =
    verifiedCount > 0
      ? round2((directionalHitCount / verifiedCount) * 100)
      : null;

  return {
    totalBulletins,
    verifiedCount,
    unverifiedCount,
    positiveHitCount,
    negativeHitCount,
    neutralCount,
    directionalHitCount,
    verifiedAccuracyPct,
  };
}

export function generateFacebookZaloPost(
  insight: MarketInsight,
  linkedRecommendations: Recommendation[],
  report?: PerformanceReport
): string {
  const meta = getInsightTypeMeta(insight.type);
  const snap = insight.indexSnapshot;
  const hasIndex = hasInsightIndexSnapshot(insight);
  const hasScenarios = hasInsightScenarios(insight);
  const isUnified = isUnifiedArticleInsight(insight);
  const sessionTagLabel = DATA_SESSION_TAG_LABELS[insight.dataSessionTag];

  const lines: string[] = [
    `[${meta.englishName.toUpperCase()} | ${formatInsightSessionDate(insight.sessionDate)}] ${insight.title}`,
    `Thời điểm chốt dữ liệu: ${insight.dataCutoffTime} (${sessionTagLabel})`,
    `Nguồn: ${insight.dataSource}`,
  ];

  let sectionIdx = 1;

  if (hasIndex) {
    const vnSign = snap.vnIndexChange >= 0 ? '+' : '';
    lines.push(
      '',
      `${sectionIdx++}) CHỈ SỐ THỊ TRƯỜNG`,
      `• VN-Index: ${snap.vnIndex.toFixed(2)} (${vnSign}${snap.vnIndexChange.toFixed(2)}đ | ${vnSign}${snap.vnIndexChangePct.toFixed(2)}%)`
    );
    if (snap.vn30 > 0) {
      const vn30Sign = snap.vn30Change >= 0 ? '+' : '';
      lines.push(
        `• VN30: ${snap.vn30.toFixed(2)} (${vn30Sign}${snap.vn30Change.toFixed(2)}đ | ${vn30Sign}${snap.vn30ChangePct.toFixed(2)}%)`
      );
    }
    if (typeof snap.totalLiquidityBillionVnd === 'number' && snap.totalLiquidityBillionVnd > 0) {
      lines.push(`• Thanh khoản: ${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ VND`);
    }
    if (typeof snap.foreignNetBillionVnd === 'number') {
      const fSign = snap.foreignNetBillionVnd >= 0 ? 'mua ròng +' : 'bán ròng ';
      lines.push(`• Khối ngoại: ${fSign}${snap.foreignNetBillionVnd.toLocaleString('vi-VN')} tỷ VND`);
    }
    if (snap.supportZones.trim() || snap.resistanceZones.trim()) {
      const srParts = [
        snap.supportZones.trim() ? `Hỗ trợ: ${snap.supportZones}` : null,
        snap.resistanceZones.trim() ? `Kháng cự: ${snap.resistanceZones}` : null,
      ].filter(Boolean);
      lines.push(`• ${srParts.join(' | ')}`);
    }
  }

  if (isUnified) {
    lines.push('', insight.vnIndexVn30Analysis.trim());
    if (insight.tradingStrategy.trim()) {
      lines.push('', `CHIẾN LƯỢC HÀNH ĐỘNG`, insight.tradingStrategy.trim());
    }
  } else {
    if (insight.summary.trim() || hasScenarios) {
      lines.push('', `${sectionIdx++}) TỔNG QUAN${hasScenarios ? ' & KỊCH BẢN' : ''}`);
      if (insight.summary.trim()) {
        lines.push(insight.summary.trim());
      }
      if (hasScenarios) {
        lines.push(
          `• Kịch bản tích cực (${insight.positiveScenario.title}): ${insight.positiveScenario.triggerCondition}${
            insight.positiveScenario.targetZone ? ` -> Mục tiêu ${insight.positiveScenario.targetZone}` : ''
          }`,
          `• Kịch bản tiêu cực (${insight.negativeScenario.title}): ${insight.negativeScenario.triggerCondition}${
            insight.negativeScenario.targetZone ? ` -> Vùng kiểm định ${insight.negativeScenario.targetZone}` : ''
          }`
        );
      }
    }
    if (insight.tradingStrategy.trim()) {
      lines.push('', `${sectionIdx++}) CHIẾN LƯỢC HÀNH ĐỘNG`, insight.tradingStrategy.trim());
    }
  }

  if (linkedRecommendations.length > 0) {
    lines.push(
      '',
      `${isUnified ? 'CỔ PHIẾU TRỌNG TÂM ĐANG THEO DÕI' : `${sectionIdx++}) CỔ PHIẾU TRỌNG TÂM ĐANG THEO DÕI`}`
    );
    for (const rec of linkedRecommendations) {
      const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
      const rSign = ret >= 0 ? '+' : '';
      lines.push(
        `• ${rec.ticker} (${rec.action}): Giá ${rec.currentPrice.toFixed(2)} (${rSign}${ret.toFixed(1)}%) | MT ${rec.targetPrice.toFixed(2)} | Cắt lỗ ${rec.stopLossPrice.toFixed(2)}`
      );
    }
  }

  if (insight.type === 'WEEKLY_OUTLOOK' && report) {
    lines.push(
      '',
      `${isUnified ? 'HIỆU SUẤT KHUYẾN NGHỊ HỆ THỐNG' : `${sectionIdx++}) HIỆU SUẤT KHUYẾN NGHỊ HỆ THỐNG`}`,
      `• Tỷ lệ thành công: ${report.overview.winRatePct.toFixed(1)}% | Lợi nhuận TB: ${report.overview.avgReturnPct >= 0 ? '+' : ''}${report.overview.avgReturnPct.toFixed(2)}% | Payoff: ${report.overview.payoffRatio.toFixed(2)}x`
    );
  }

  lines.push(
    '',
    `---`,
    `Hoàng Dự VBSE | Nhận định mang tính tham khảo quản trị rủi ro.`
  );

  return lines.join('\n');
}

export interface VideoScriptResult {
  script: string;
  wordCount: number;
  estimatedSeconds: number;
}

export function generateVideoScript60to90s(
  insight: MarketInsight,
  linkedRecommendations: Recommendation[],
  report?: PerformanceReport
): VideoScriptResult {
  const meta = getInsightTypeMeta(insight.type);
  const snap = insight.indexSnapshot;
  const hasIndex = hasInsightIndexSnapshot(insight);
  const hasScenarios = hasInsightScenarios(insight);

  const stockSection =
    linkedRecommendations.length > 0
      ? `Trong danh mục theo dõi, nổi bật là ${linkedRecommendations
          .slice(0, 3)
          .map((r) => {
            const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
            return `${r.ticker} hiện giao dịch quanh vùng ${r.currentPrice.toFixed(2)}, ${ret >= 0 ? 'tạm lãi' : 'biến động'} ${Math.abs(ret).toFixed(1)} phần trăm, mục tiêu ${r.targetPrice.toFixed(2)}`;
          })
          .join('; ')}.`
      : 'Nhà đầu tư ưu tiên chọn lọc các doanh nghiệp đầu ngành có dòng tiền xác nhận.';

  const weeklySection =
    insight.type === 'WEEKLY_OUTLOOK' && report
      ? `Về hiệu suất hệ thống, tỷ lệ khuyến nghị đạt mục tiêu hiện đạt ${report.overview.winRatePct.toFixed(1)} phần trăm với mức sinh lời trung bình ${report.overview.avgReturnPct.toFixed(1)} phần trăm.`
      : '';

  const mainNarrative =
    insight.vnIndexVn30Analysis.trim() ||
    insight.summary.trim() ||
    insight.macroGlobalVietnam.trim();

  let marketSegment: string;
  if (hasIndex) {
    const trendWord = snap.vnIndexChange >= 0 ? 'tăng' : 'điều chỉnh';
    const absChange = Math.abs(snap.vnIndexChange).toFixed(2);
    const absPct = Math.abs(snap.vnIndexChangePct).toFixed(2);
    const vn30Part =
      snap.vn30 > 0 ? `; trong khi VN30 đứng tại ${snap.vn30.toFixed(2)} điểm` : '';
    const liquiditySentence =
      typeof snap.totalLiquidityBillionVnd === 'number' && snap.totalLiquidityBillionVnd > 0
        ? `Thanh khoản ghi nhận khoảng ${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ đồng.`
        : '';
    marketSegment = `VN-Index ghi nhận trạng thái ${trendWord} ${absChange} điểm, tương ứng ${absPct} phần trăm, đạt ${snap.vnIndex.toFixed(2)} điểm${vn30Part}. ${liquiditySentence} ${insight.summary || extractAutoSummaryFromContent(mainNarrative, 220)}`.trim();
  } else {
    marketSegment = mainNarrative.slice(0, 480);
  }

  let technicalSegment: string;
  if (hasScenarios) {
    const srIntro =
      snap.supportZones.trim() && snap.resistanceZones.trim()
        ? `Về mặt kỹ thuật, vùng hỗ trợ gần của VN-Index đặt tại ${snap.supportZones} và kháng cự quanh ${snap.resistanceZones}. `
        : '';
    technicalSegment = `${srIntro}Ở kịch bản tích cực, ${insight.positiveScenario.triggerCondition}${
      insight.positiveScenario.targetZone ? `, chỉ số có thể hướng tới ${insight.positiveScenario.targetZone}` : ''
    }. Ngược lại nếu ${insight.negativeScenario.triggerCondition}${
      insight.negativeScenario.targetZone ? `, cần lưu ý kiểm định lại vùng ${insight.negativeScenario.targetZone}` : ''
    }.`;
  } else {
    const paragraphs = mainNarrative
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    technicalSegment =
      paragraphs.length > 1
        ? paragraphs.slice(1, 3).join(' ')
        : 'Nhà đầu tư cần theo dõi sát phản ứng dòng tiền tại các vùng giá quan trọng và giữ tỷ trọng danh mục cân bằng.';
  }

  const strategyText =
    insight.tradingStrategy.trim() ||
    'Ưu tiên quản trị rủi ro chặt chẽ và tuân thủ vùng mua, điểm cắt lỗ đã đề ra.';

  const segments = [
    `[00:00 - 00:12 | MỞ ĐẦU]`,
    `Xin chào quý nhà đầu tư, đây là bản tin ${meta.shortLabel} ngày ${formatInsightSessionDate(insight.sessionDate)} từ Hoàng Dự VBSE, số liệu cập nhật lúc ${insight.dataCutoffTime} theo nguồn ${insight.dataSource}.`,
    '',
    `[00:12 - 00:35 | DIỄN BIẾN THỊ TRƯỜNG]`,
    marketSegment,
    '',
    `[00:35 - 01:02 | ĐIỂM NHẤN & XU HƯỚNG]`,
    technicalSegment,
    '',
    `[01:02 - 01:25 | CHIẾN LƯỢC & CỔ PHIẾU LIÊN QUAN]`,
    `${strategyText} ${stockSection} ${weeklySection}`.trim(),
    '',
    `[01:25 - 01:30 | KẾT THÚC]`,
    `Theo dõi chi tiết vùng mua, mục tiêu và điểm cắt lỗ trực tiếp trên website ghiendautu.com để quản trị danh mục chủ động.`,
  ];

  const script = segments.join('\n');
  const words = script
    .replace(/\[[^\]]+\]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const estimatedSeconds = Math.max(45, Math.min(110, Math.round(words.length / 2.6)));

  return {
    script,
    wordCount: words.length,
    estimatedSeconds,
  };
}
