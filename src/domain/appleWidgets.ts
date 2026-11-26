import {
  ClientPortfolio,
  Recommendation,
  TickerHoldersGroup,
} from './types';
import {
  buildRecommendationByTickerMap,
  buildTickerHoldersGroups,
  buildZaloUrl,
  formatMaturityCountdownLabel,
  getClientInitials,
  getClientMatchedRecommendations,
  getClientTierAvatarClass,
  normalizePhoneVi,
  summarizeClientMarginLoans,
} from './clientPortfolio';

const VN_WEEKDAYS = [
  'CHỦ NHẬT',
  'THỨ HAI',
  'THỨ BA',
  'THỨ TƯ',
  'THỨ NĂM',
  'THỨ SÁU',
  'THỨ BẢY',
] as const;

/**
 * Formats the live Apple-style Vietnamese date kicker in Asia/Ho_Chi_Minh (UTC+7),
 * e.g. "THỨ NĂM, 19 THÁNG 11".
 */
export function formatVietnamAppleDateHeader(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const weekday = VN_WEEKDAYS[shifted.getUTCDay()];
  const day = shifted.getUTCDate();
  const month = shifted.getUTCMonth() + 1;
  return `${weekday}, ${day} THÁNG ${month}`;
}

export interface UrgentMarginHighlight {
  client: ClientPortfolio;
  currentDebt: number;
  daysRemaining: number;
  countdownLabel: string;
  zaloUrl: string | null;
  normalizedPhone: string;
}

export interface AdminWidgetMetrics {
  totalClients: number;
  marginClients: number;
  totalMarginDebt: number;
  totalCurrentInterest: number;
  totalEstimatedInterest: number;
  interestProgressPct: number;
  dueSoonCount: number;
  mostUrgentMargin: UrgentMarginHighlight | null;
  openRecommendations: Recommendation[];
  primaryOpenRec: Recommendation | null;
  matchedClientsCount: number;
  matchedToOpenClientsCount: number;
  urgentClientsCount: number;
  topTickerGroups: TickerHoldersGroup[];
}

export interface ContactTodayItem {
  client: ClientPortfolio;
  reason: string;
  tone: 'danger' | 'neutral';
  priority: number;
  initials: string;
  avatarClass: string;
  phoneHref: string | null;
  zaloUrl: string | null;
}

export function computeAdminWidgetMetrics(
  clients: ClientPortfolio[],
  recommendations: Recommendation[],
  now: Date = new Date()
): AdminWidgetMetrics {
  const recByTicker = buildRecommendationByTickerMap(recommendations);
  const openRecommendations = recommendations
    .filter((r) => r.status === 'OPEN')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const openRecByTicker = new Map<string, Recommendation>();
  for (const r of openRecommendations) {
    openRecByTicker.set(r.ticker.toUpperCase(), r);
  }

  let marginClients = 0;
  let totalMarginDebt = 0;
  let totalCurrentInterest = 0;
  let totalEstimatedInterest = 0;
  let dueSoonCount = 0;
  let matchedClientsCount = 0;
  let matchedToOpenClientsCount = 0;
  let urgentClientsCount = 0;
  let mostUrgentMargin: UrgentMarginHighlight | null = null;

  for (const client of clients) {
    const margin = summarizeClientMarginLoans(client, now);
    const matched = getClientMatchedRecommendations(client, recByTicker, false);
    if (matched.length > 0) {
      matchedClientsCount++;
    }
    const holdsOpenRec = client.holdings.some((h) =>
      openRecByTicker.has(h.ticker.toUpperCase())
    );
    if (holdsOpenRec) {
      matchedToOpenClientsCount++;
    }

    const hasAlertRec = matched.some(
      (m) =>
        m.recommendation.status === 'STOP_LOSS' ||
        m.recommendation.status === 'TARGET_HIT'
    );
    if (
      client.supportStatus === 'NEEDS_SUPPORT' ||
      hasAlertRec ||
      margin.hasOverdue ||
      margin.hasMaturingSoon
    ) {
      urgentClientsCount++;
    }

    if (margin.loanCount > 0) {
      marginClients++;
      totalMarginDebt += margin.totalCurrentDebt;
      totalCurrentInterest += margin.totalCurrentInterest;
      totalEstimatedInterest += margin.totalEstimatedInterest;

      if (margin.hasOverdue || margin.hasMaturingSoon) {
        dueSoonCount++;
        const days = margin.minDaysRemaining ?? 0;
        const shouldReplace =
          !mostUrgentMargin ||
          days < mostUrgentMargin.daysRemaining ||
          (days === mostUrgentMargin.daysRemaining &&
            margin.totalCurrentDebt > mostUrgentMargin.currentDebt);

        if (shouldReplace) {
          mostUrgentMargin = {
            client,
            currentDebt: margin.totalCurrentDebt,
            daysRemaining: days,
            countdownLabel: formatMaturityCountdownLabel(days).toLowerCase(),
            zaloUrl: buildZaloUrl(client.phone),
            normalizedPhone: normalizePhoneVi(client.phone),
          };
        }
      }
    }
  }

  const interestProgressPct =
    totalEstimatedInterest > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round((totalCurrentInterest / totalEstimatedInterest) * 1000) / 10
          )
        )
      : 0;

  // Pick the open recommendation held by the most clients (or newest open rec)
  let primaryOpenRec: Recommendation | null = openRecommendations[0] ?? null;
  if (openRecommendations.length > 1 && clients.length > 0) {
    let bestHolders = -1;
    for (const rec of openRecommendations) {
      const ticker = rec.ticker.toUpperCase();
      const holders = clients.filter((c) =>
        c.holdings.some((h) => h.ticker.toUpperCase() === ticker)
      ).length;
      if (holders > bestHolders) {
        bestHolders = holders;
        primaryOpenRec = rec;
      }
    }
  }

  const topTickerGroups = buildTickerHoldersGroups(clients, recommendations, {
    hideOddLots: false,
  }).slice(0, 6);

  return {
    totalClients: clients.length,
    marginClients,
    totalMarginDebt,
    totalCurrentInterest,
    totalEstimatedInterest,
    interestProgressPct,
    dueSoonCount,
    mostUrgentMargin,
    openRecommendations,
    primaryOpenRec,
    matchedClientsCount,
    matchedToOpenClientsCount,
    urgentClientsCount,
    topTickerGroups,
  };
}

/**
 * Builds the "Cần liên hệ hôm nay" priority contact queue for the Apple widget.
 */
export function buildContactTodayQueue(
  clients: ClientPortfolio[],
  recommendations: Recommendation[],
  now: Date = new Date(),
  limit = 5
): ContactTodayItem[] {
  const recByTicker = buildRecommendationByTickerMap(recommendations);
  const candidates: ContactTodayItem[] = [];

  for (const client of clients) {
    const margin = summarizeClientMarginLoans(client, now);
    const matched = getClientMatchedRecommendations(client, recByTicker, false);
    const normalizedPhone = normalizePhoneVi(client.phone);
    const phoneHref = normalizedPhone
      ? `tel:${normalizedPhone}`
      : client.phone.trim()
        ? `tel:${client.phone.replace(/\s+/g, '')}`
        : null;
    const zaloUrl = buildZaloUrl(client.phone);

    let priority = 0;
    let reason = '';
    let tone: 'danger' | 'neutral' = 'neutral';

    if (margin.hasOverdue && margin.minDaysRemaining !== null) {
      priority = 1000 + Math.abs(margin.minDaysRemaining);
      reason = `Margin quá hạn ${Math.abs(margin.minDaysRemaining)} ngày`;
      tone = 'danger';
    } else if (margin.hasMaturingSoon && margin.minDaysRemaining !== null) {
      priority = 900 + (8 - margin.minDaysRemaining);
      reason =
        margin.minDaysRemaining === 0
          ? 'Margin đáo hạn hôm nay'
          : `Margin đáo hạn sau ${margin.minDaysRemaining} ngày`;
      tone = 'danger';
    } else if (
      matched.some((m) => m.recommendation.status === 'STOP_LOSS')
    ) {
      priority = 800;
      const stopTicker = matched.find(
        (m) => m.recommendation.status === 'STOP_LOSS'
      )?.holding.ticker;
      reason = `Mã ${stopTicker ?? ''} chạm cắt lỗ · cần hỗ trợ`;
      tone = 'danger';
    } else if (
      matched.some((m) => m.recommendation.status === 'TARGET_HIT')
    ) {
      priority = 700;
      const targetTicker = matched.find(
        (m) => m.recommendation.status === 'TARGET_HIT'
      )?.holding.ticker;
      reason = `Mã ${targetTicker ?? ''} đạt mục tiêu · báo chốt lời`;
      tone = 'neutral';
    } else if (client.supportStatus === 'NEEDS_SUPPORT') {
      priority = 600 + matched.length * 10;
      reason =
        matched.length > 0
          ? `Trùng khuyến nghị · cần hỗ trợ`
          : 'Đang đánh dấu cần hỗ trợ';
      tone = 'danger';
    } else if (matched.length > 0 && client.supportStatus !== 'CONTACTED') {
      priority = 500 + matched.length * 10;
      reason = 'Trùng khuyến nghị · chưa liên hệ';
      tone = 'neutral';
    } else if (matched.length > 0) {
      priority = 300 + matched.length * 10;
      reason = `Trùng ${matched.length} mã khuyến nghị`;
      tone = 'neutral';
    }

    if (priority > 0) {
      candidates.push({
        client,
        reason,
        tone,
        priority,
        initials: getClientInitials(client.fullName),
        avatarClass: getClientTierAvatarClass(client.tier),
        phoneHref,
        zaloUrl,
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.client.fullName.localeCompare(b.client.fullName, 'vi');
  });

  return candidates.slice(0, limit);
}

export interface ExchangeBarTone {
  barClass: string;
  textClass: string;
  pillClass: string;
}

/**
 * Vietnamese stock exchange color convention:
 * Purple = ceiling (>= +6.5%), Green = up (> 0), Orange = reference (0%),
 * Red = down (< 0), Cyan = floor (<= -6.5%).
 */
export function getVietnamExchangeTone(
  changePct: number | null,
  fallbackIndex = 0
): ExchangeBarTone {
  if (changePct === null || !Number.isFinite(changePct)) {
    const palette: ExchangeBarTone[] = [
      {
        barClass: 'bg-[#34C759]',
        textClass: 'text-[#1D8348]',
        pillClass: 'bg-[#34C759]/14 text-[#1D8348]',
      },
      {
        barClass: 'bg-[#FF9500]',
        textClass: 'text-[#C96B00]',
        pillClass: 'bg-[#FF9500]/14 text-[#C96B00]',
      },
      {
        barClass: 'bg-[#AF52DE]',
        textClass: 'text-[#8930B8]',
        pillClass: 'bg-[#AF52DE]/14 text-[#8930B8]',
      },
      {
        barClass: 'bg-[#007AFF]',
        textClass: 'text-[#0062D1]',
        pillClass: 'bg-[#007AFF]/12 text-[#0062D1]',
      },
      {
        barClass: 'bg-[#FF3B30]',
        textClass: 'text-[#C4141A]',
        pillClass: 'bg-[#FF3B30]/12 text-[#C4141A]',
      },
      {
        barClass: 'bg-[#32ADE6]',
        textClass: 'text-[#0277BD]',
        pillClass: 'bg-[#32ADE6]/15 text-[#0277BD]',
      },
    ];
    return palette[Math.abs(fallbackIndex) % palette.length];
  }

  if (changePct >= 6.5) {
    return {
      barClass: 'bg-[#AF52DE]',
      textClass: 'text-[#8930B8]',
      pillClass: 'bg-[#AF52DE]/14 text-[#8930B8]',
    };
  }
  if (changePct > 0.05) {
    return {
      barClass: 'bg-[#34C759]',
      textClass: 'text-[#1D8348]',
      pillClass: 'bg-[#34C759]/14 text-[#1D8348]',
    };
  }
  if (changePct <= -6.5) {
    return {
      barClass: 'bg-[#32ADE6]',
      textClass: 'text-[#0277BD]',
      pillClass: 'bg-[#32ADE6]/15 text-[#0277BD]',
    };
  }
  if (changePct < -0.05) {
    return {
      barClass: 'bg-[#FF3B30]',
      textClass: 'text-[#C4141A]',
      pillClass: 'bg-[#FF3B30]/12 text-[#C4141A]',
    };
  }
  return {
    barClass: 'bg-[#FF9500]',
    textClass: 'text-[#C96B00]',
    pillClass: 'bg-[#FF9500]/14 text-[#C96B00]',
  };
}

/**
 * Formats VND in compact Apple widget style: "43,11 tỷ", "333,0 tr", "13,6 tr".
 */
export function formatAppleVndCompact(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '0 đ';
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) {
    const ty = abs / 1_000_000_000;
    const str = ty.toLocaleString('vi-VN', {
      minimumFractionDigits: ty < 100 ? 2 : 1,
      maximumFractionDigits: 2,
    });
    return `${sign}${str} tỷ`;
  }
  if (abs >= 1_000_000) {
    const tr = abs / 1_000_000;
    const str = tr.toLocaleString('vi-VN', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return `${sign}${str} tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000).toLocaleString('vi-VN')} nghìn`;
  }
  return `${sign}${Math.round(abs).toLocaleString('vi-VN')} đ`;
}
