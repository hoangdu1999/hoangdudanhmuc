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
  if (!input.title || input.title.trim().length < 6) {
    errors.push('Tiêu đề bản tin phải có ít nhất 6 ký tự.');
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
  const vnIndex = Number(input.indexSnapshot?.vnIndex);
  const vn30 = Number(input.indexSnapshot?.vn30);
  if (!Number.isFinite(vnIndex) || vnIndex <= 0) {
    errors.push('Điểm số VN-Index phải là số dương hợp lệ.');
  }
  if (!Number.isFinite(vn30) || vn30 <= 0) {
    errors.push('Điểm số VN30 phải là số dương hợp lệ.');
  }
  if (
    !input.indexSnapshot?.supportZones?.trim() ||
    !input.indexSnapshot?.resistanceZones?.trim()
  ) {
    errors.push('Cần nhập đầy đủ vùng hỗ trợ và vùng kháng cự của VN-Index.');
  }
  if (
    !input.positiveScenario?.title?.trim() ||
    !input.positiveScenario?.triggerCondition?.trim()
  ) {
    errors.push('Cần nhập tên và điều kiện kích hoạt cho Kịch bản tích cực.');
  }
  if (
    !input.negativeScenario?.title?.trim() ||
    !input.negativeScenario?.triggerCondition?.trim()
  ) {
    errors.push('Cần nhập tên và điều kiện kích hoạt cho Kịch bản tiêu cực.');
  }
  if (!input.tradingStrategy || input.tradingStrategy.trim().length < 8) {
    errors.push('Cần nhập định hướng Chiến lược giao dịch.');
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
      unverifiedCount++;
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
  const vnSign = snap.vnIndexChange >= 0 ? '+' : '';
  const vn30Sign = snap.vn30Change >= 0 ? '+' : '';
  const sessionTagLabel = DATA_SESSION_TAG_LABELS[insight.dataSessionTag];

  const lines: string[] = [
    `[${meta.englishName.toUpperCase()} | ${formatInsightSessionDate(insight.sessionDate)}] ${insight.title}`,
    `Thời điểm chốt dữ liệu: ${insight.dataCutoffTime} (${sessionTagLabel})`,
    `Nguồn: ${insight.dataSource}`,
    '',
    `1) CHỈ SỐ THỊ TRƯỜNG`,
    `• VN-Index: ${snap.vnIndex.toFixed(2)} (${vnSign}${snap.vnIndexChange.toFixed(2)}đ | ${vnSign}${snap.vnIndexChangePct.toFixed(2)}%)`,
    `• VN30: ${snap.vn30.toFixed(2)} (${vn30Sign}${snap.vn30Change.toFixed(2)}đ | ${vn30Sign}${snap.vn30ChangePct.toFixed(2)}%)`,
  ];

  if (typeof snap.totalLiquidityBillionVnd === 'number' && snap.totalLiquidityBillionVnd > 0) {
    lines.push(`• Thanh khoản: ${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ VND`);
  }
  if (typeof snap.foreignNetBillionVnd === 'number') {
    const fSign = snap.foreignNetBillionVnd >= 0 ? 'mua ròng +' : 'bán ròng ';
    lines.push(`• Khối ngoại: ${fSign}${snap.foreignNetBillionVnd.toLocaleString('vi-VN')} tỷ VND`);
  }

  lines.push(
    `• Hỗ trợ: ${snap.supportZones} | Kháng cự: ${snap.resistanceZones}`,
    '',
    `2) TỔNG QUAN & KỊCH BẢN`,
    `${insight.summary}`,
    `• Kịch bản tích cực (${insight.positiveScenario.title}): ${insight.positiveScenario.triggerCondition} -> Mục tiêu ${insight.positiveScenario.targetZone}`,
    `• Kịch bản tiêu cực (${insight.negativeScenario.title}): ${insight.negativeScenario.triggerCondition} -> Vùng kiểm định ${insight.negativeScenario.targetZone}`,
    '',
    `3) CHIẾN LƯỢC HÀNH ĐỘNG`,
    `${insight.tradingStrategy}`
  );

  if (linkedRecommendations.length > 0) {
    lines.push('', `4) CỔ PHIẾU TRỌNG TÂM ĐANG THEO DÕI`);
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
      `5) HIỆU SUẤT KHUYẾN NGHỊ HỆ THỐNG`,
      `• Tỷ lệ thành công: ${report.overview.winRatePct.toFixed(1)}% | Lợi nhuận TB: ${report.overview.avgReturnPct >= 0 ? '+' : ''}${report.overview.avgReturnPct.toFixed(2)}% | Payoff: ${report.overview.payoffRatio.toFixed(2)}x`
    );
  }

  lines.push(
    '',
    `---`,
    `Hoàng Dự Investment Tracker | Nhận định mang tính tham khảo quản trị rủi ro.`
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
  const trendWord = snap.vnIndexChange >= 0 ? 'tăng' : 'điều chỉnh';
  const absChange = Math.abs(snap.vnIndexChange).toFixed(2);
  const absPct = Math.abs(snap.vnIndexChangePct).toFixed(2);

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

  const liquiditySentence =
    typeof snap.totalLiquidityBillionVnd === 'number' && snap.totalLiquidityBillionVnd > 0
      ? `Thanh khoản ghi nhận khoảng ${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ đồng.`
      : '';

  const segments = [
    `[00:00 - 00:12 | MỞ ĐẦU]`,
    `Xin chào quý nhà đầu tư, đây là bản tin ${meta.shortLabel} ngày ${formatInsightSessionDate(insight.sessionDate)} từ Hoàng Dự Investment Tracker, số liệu cập nhật lúc ${insight.dataCutoffTime} theo nguồn ${insight.dataSource}.`,
    '',
    `[00:12 - 00:35 | DIỄN BIẾN CHỈ SỐ & DÒNG TIỀN]`,
    `VN-Index ghi nhận trạng thái ${trendWord} ${absChange} điểm, tương ứng ${absPct} phần trăm, đạt ${snap.vnIndex.toFixed(2)} điểm; trong khi VN30 đứng tại ${snap.vn30.toFixed(2)} điểm. ${liquiditySentence} ${insight.summary}`,
    '',
    `[00:35 - 01:02 | MỐC KỸ THUẬT & HAI KỊCH BẢN]`,
    `Về mặt kỹ thuật, vùng hỗ trợ gần của VN-Index đặt tại ${snap.supportZones} và kháng cự quanh ${snap.resistanceZones}. Ở kịch bản tích cực, ${insight.positiveScenario.triggerCondition}, chỉ số có thể hướng tới ${insight.positiveScenario.targetZone}. Ngược lại nếu ${insight.negativeScenario.triggerCondition}, cần lưu ý kiểm định lại vùng ${insight.negativeScenario.targetZone}.`,
    '',
    `[01:02 - 01:25 | CHIẾN LƯỢC & CỔ PHIẾU LIÊN QUAN]`,
    `${insight.tradingStrategy} ${stockSection} ${weeklySection}`.trim(),
    '',
    `[01:25 - 01:30 | KẾT THÚC]`,
    `Theo dõi chi tiết vùng mua, mục tiêu và điểm cắt lỗ trực tiếp trên website Hoàng Dự Khuyến Nghị để quản trị danh mục chủ động.`,
  ];

  const script = segments.join('\n');
  const words = script
    .replace(/\[[^\]]+\]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  // Natural Vietnamese finance narration speed: ~2.65 words/sec -> ~160 words = 60s
  const estimatedSeconds = Math.max(45, Math.min(110, Math.round(words.length / 2.6)));

  return {
    script,
    wordCount: words.length,
    estimatedSeconds,
  };
}
