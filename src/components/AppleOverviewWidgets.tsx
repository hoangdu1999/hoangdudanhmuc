import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart2,
  CheckCircle2,
  ChevronRight,
  Layers,
  LayoutGrid,
  MessageCircle,
  Phone,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  ClientPortfolio,
  ClientTier,
  DashboardSummary,
  Recommendation,
} from '../domain/types';
import {
  buildContactTodayQueue,
  computeAdminWidgetMetrics,
  formatAppleVndCompact,
  getVietnamExchangeTone,
} from '../domain/appleWidgets';
import {
  buildRecommendationByTickerMap,
  buildZaloUrl,
  CLIENT_SUPPORT_LABELS,
  CLIENT_TIER_LABELS,
  computeLoanRepaymentPct,
  formatLoanTypeLabel,
  formatMaturityCountdownLabel,
  formatPercentVi,
  formatVndFull,
  formatVndReadable,
  generateClientCareMessage,
  getClientInitials,
  getClientMatchedRecommendations,
  getEffectiveLoanDaysRemaining,
  getMaturityUrgency,
  normalizePhoneVi,
  summarizeClientMarginLoans,
} from '../domain/clientPortfolio';
import { calculateReturnPct } from '../domain/rules';
import { useRealtimeDayTick } from '../hooks/useRealtimeDayTick';

export type OverviewClientFilter = 'all' | 'urgent' | 'margin' | 'matched';

interface AppleOverviewWidgetsProps {
  isAdmin: boolean;
  clients: ClientPortfolio[];
  recommendations: Recommendation[];
  summary: DashboardSummary;
  onOpenClientsTab: (opts?: {
    filter?: 'all' | 'matched' | 'urgent' | 'margin' | 'margin_due' | 'vip';
    ticker?: string | null;
    clientId?: string | null;
    tab?: 'clients' | 'by-ticker';
  }) => void;
  onSelectRecommendation: (rec: Recommendation) => void;
  onEditClient?: (client: ClientPortfolio) => void;
  onNotify?: (msg: string) => void;
}

function getDarkTierAvatarClass(tier: ClientTier): string {
  switch (tier) {
    case 'VIP':
      return 'bg-[#FF9F0A]/18 text-[#FF9F0A] ring-1 ring-[#FF9F0A]/30';
    case 'MARGIN':
      return 'bg-[#0A84FF]/18 text-[#0A84FF] ring-1 ring-[#0A84FF]/30';
    case 'POTENTIAL':
      return 'bg-[#BF5AF2]/18 text-[#BF5AF2] ring-1 ring-[#BF5AF2]/30';
    default:
      return 'bg-white/[0.09] text-[#F5F5F7] ring-1 ring-white/[0.12]';
  }
}

function getDarkExchangeTextClass(changePct: number | null, fallbackIndex = 0): {
  text: string;
  pill: string;
} {
  if (changePct === null || !Number.isFinite(changePct)) {
    const palette = [
      { text: 'text-[#30D158]', pill: 'bg-[#30D158]/18 text-[#30D158]' },
      { text: 'text-[#FF9F0A]', pill: 'bg-[#FF9F0A]/18 text-[#FF9F0A]' },
      { text: 'text-[#BF5AF2]', pill: 'bg-[#BF5AF2]/18 text-[#BF5AF2]' },
      { text: 'text-[#0A84FF]', pill: 'bg-[#0A84FF]/18 text-[#0A84FF]' },
      { text: 'text-[#FF453A]', pill: 'bg-[#FF453A]/18 text-[#FF453A]' },
      { text: 'text-[#64D2FF]', pill: 'bg-[#64D2FF]/18 text-[#64D2FF]' },
    ];
    return palette[Math.abs(fallbackIndex) % palette.length];
  }
  if (changePct >= 6.5) return { text: 'text-[#BF5AF2]', pill: 'bg-[#BF5AF2]/18 text-[#BF5AF2]' };
  if (changePct > 0.05) return { text: 'text-[#30D158]', pill: 'bg-[#30D158]/18 text-[#30D158]' };
  if (changePct <= -6.5) return { text: 'text-[#64D2FF]', pill: 'bg-[#64D2FF]/18 text-[#64D2FF]' };
  if (changePct < -0.05) return { text: 'text-[#FF453A]', pill: 'bg-[#FF453A]/18 text-[#FF453A]' };
  return { text: 'text-[#FF9F0A]', pill: 'bg-[#FF9F0A]/18 text-[#FF9F0A]' };
}

export const AppleOverviewWidgets: React.FC<AppleOverviewWidgetsProps> = ({
  isAdmin,
  clients,
  recommendations,
  summary,
  onOpenClientsTab,
  onSelectRecommendation,
  onEditClient,
  onNotify,
}) => {
  const realtimeNow = useRealtimeDayTick();
  const [tickerViewMode, setTickerViewMode] = useState<'chart' | 'cards'>('chart');
  const [rosterFilter, setRosterFilter] = useState<OverviewClientFilter>('all');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  const recByTicker = useMemo(
    () => buildRecommendationByTickerMap(recommendations),
    [recommendations]
  );

  const metrics = useMemo(
    () => computeAdminWidgetMetrics(clients, recommendations, realtimeNow),
    [clients, recommendations, realtimeNow]
  );

  const contactQueue = useMemo(
    () => buildContactTodayQueue(clients, recommendations, realtimeNow, 5),
    [clients, recommendations, realtimeNow]
  );

  const rosterClients = useMemo(() => {
    const decorated = clients.map((c) => {
      const margin = summarizeClientMarginLoans(c, realtimeNow);
      const matched = getClientMatchedRecommendations(c, recByTicker, false);
      const isUrgent =
        c.supportStatus === 'NEEDS_SUPPORT' ||
        margin.hasOverdue ||
        margin.hasMaturingSoon ||
        matched.some(
          (m) =>
            m.recommendation.status === 'STOP_LOSS' ||
            m.recommendation.status === 'TARGET_HIT'
        );
      return { client: c, margin, matched, isUrgent };
    });

    const filtered = decorated.filter((item) => {
      if (rosterFilter === 'urgent') return item.isUrgent;
      if (rosterFilter === 'margin') return item.margin.loanCount > 0;
      if (rosterFilter === 'matched') return item.matched.length > 0;
      return true;
    });

    filtered.sort((a, b) => {
      const dueA = a.margin.hasOverdue || a.margin.hasMaturingSoon ? 1 : 0;
      const dueB = b.margin.hasOverdue || b.margin.hasMaturingSoon ? 1 : 0;
      if (dueB !== dueA) return dueB - dueA;
      if (a.margin.loanCount > 0 && b.margin.loanCount === 0) return -1;
      if (b.margin.loanCount > 0 && a.margin.loanCount === 0) return 1;
      if (b.margin.totalCurrentDebt !== a.margin.totalCurrentDebt) {
        return b.margin.totalCurrentDebt - a.margin.totalCurrentDebt;
      }
      if (b.matched.length !== a.matched.length) {
        return b.matched.length - a.matched.length;
      }
      return b.client.holdings.length - a.client.holdings.length;
    });

    return filtered;
  }, [clients, realtimeNow, recByTicker, rosterFilter]);

  useEffect(() => {
    if (rosterClients.length === 0) {
      setSelectedClientId(null);
      return;
    }
    if (
      !selectedClientId ||
      !rosterClients.some((item) => item.client.id === selectedClientId)
    ) {
      setSelectedClientId(rosterClients[0].client.id);
    }
  }, [rosterClients, selectedClientId]);

  const activeClientEntry = useMemo(
    () =>
      rosterClients.find((item) => item.client.id === selectedClientId) ??
      rosterClients[0] ??
      null,
    [rosterClients, selectedClientId]
  );

  const handleOpenZaloWithCare = async (client: ClientPortfolio) => {
    const msg = generateClientCareMessage(client, recByTicker, false);
    const zaloUrl = buildZaloUrl(client.phone);
    try {
      await navigator.clipboard.writeText(msg);
      onNotify?.(
        zaloUrl
          ? `Đã sao chép tin nhắn chăm sóc cho ${client.fullName} · Đang mở Zalo.`
          : `Đã sao chép tin nhắn chăm sóc cho ${client.fullName}.`
      );
    } catch {
      // Clipboard may be blocked in restricted contexts; still allow Zalo link
    }
    if (zaloUrl) {
      window.open(zaloUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const showAdminClientWidgets = isAdmin && clients.length > 0;
  const maxBarHolders = Math.max(
    ...metrics.topTickerGroups.map((g) => g.holdersCount),
    1
  );

  const openRecHoldersCount = useMemo(() => {
    if (!metrics.primaryOpenRec) return 0;
    const targetTicker = metrics.primaryOpenRec.ticker.toUpperCase();
    return clients.filter((c) =>
      c.holdings.some((h) => h.ticker.toUpperCase() === targetTicker)
    ).length;
  }, [clients, metrics.primaryOpenRec]);

  // ---------------------------------------------------------------------------
  // 1. PUBLIC (OR ADMIN WITHOUT CLIENT DATA YET) — 4 APPLE STOCKS BENTO CARDS
  // ---------------------------------------------------------------------------
  if (!showAdminClientWidgets) {
    const closedTotal = summary.targetHit + summary.stopLoss;
    const winProgress = Math.min(100, Math.max(0, summary.winRatePct));
    const latestOpen = metrics.openRecommendations[0] ?? null;

    return (
      <section
        aria-label="Tổng quan chỉ số khuyến nghị"
        className="grid grid-cols-2 gap-3.5 sm:gap-4 xl:grid-cols-4"
      >
        {/* Bento 1: Khuyến nghị đang mở (Apple System Blue Anchor) */}
        <div className="apple-hero-blue flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 text-white sm:min-h-[156px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-white/90">
              Đang theo dõi
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white">
              <TrendingUp aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-[32px] leading-none font-bold tracking-tight text-white sm:text-[38px]">
              {summary.open}
            </div>
            <div className="mt-2 flex items-center gap-1.5 truncate text-xs font-medium text-white/85">
              {latestOpen ? (
                <>
                  <span>Mới nhất:</span>
                  <span className="font-bold text-white">{latestOpen.ticker}</span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                    {latestOpen.action === 'MUA' ? 'MUA' : 'BÁN'}
                  </span>
                </>
              ) : (
                'Theo dõi tín hiệu phiên'
              )}
            </div>
          </div>
        </div>

        {/* Bento 2: Tỷ lệ thành công */}
        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:min-h-[156px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Tỷ lệ thành công
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#30D158]/16 text-[#30D158]">
              <Award aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-[32px] leading-none font-bold tracking-tight text-[#30D158] sm:text-[38px]">
              {summary.winRatePct.toFixed(1)}%
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#30D158] transition-all"
                style={{ width: `${winProgress}%` }}
              />
            </div>
            <div className="font-mono-num mt-2 text-xs font-medium text-[#A1A1A6]">
              <span className="sm:hidden">
                {summary.targetHit} thắng / {closedTotal} đã đóng
              </span>
              <span className="hidden sm:inline">
                {summary.targetHit} chốt lời trên {closedTotal} vị thế đóng
              </span>
            </div>
          </div>
        </div>

        {/* Bento 3: Tổng mã công bố */}
        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:min-h-[156px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Tổng mã công bố
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF]">
              <Layers aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-[32px] leading-none font-bold tracking-tight text-[#F5F5F7] sm:text-[38px]">
              {summary.total}
            </div>
            <div className="mt-2 text-xs leading-snug font-medium text-[#A1A1A6]">
              <span className="sm:hidden">Minh bạch vùng mua &amp; cắt lỗ</span>
              <span className="hidden sm:inline">Lưu vết minh bạch vùng mua &amp; cắt lỗ</span>
            </div>
          </div>
        </div>

        {/* Bento 4: Kết quả đóng vị thế */}
        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:min-h-[156px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Đóng vị thế
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-[#F5F5F7]">
              <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num flex items-baseline gap-2 text-[32px] leading-none font-bold tracking-tight sm:text-[38px]">
              <span className="text-[#30D158]">{summary.targetHit}</span>
              <span className="text-xl font-normal text-[#8E8E93]">/</span>
              <span className="text-[26px] font-bold text-[#FF453A]">{summary.stopLoss}</span>
            </div>
            <div className="mt-2 text-xs leading-snug font-medium text-[#A1A1A6]">
              <span className="sm:hidden">
                {summary.targetHit} chốt lời · {summary.stopLoss} cắt lỗ
              </span>
              <span className="hidden sm:inline">
                {summary.targetHit} đạt mục tiêu · {summary.stopLoss} chạm cắt lỗ
              </span>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. ADMIN APPLE WEALTH & MARGIN SUITE
  // ---------------------------------------------------------------------------
  const urgentMargin = metrics.mostUrgentMargin;

  return (
    <div className="space-y-5">
      {/* Row 1: 4 Apple Bento KPI Cards */}
      <section
        aria-label="Chỉ số nổi bật tài khoản & Margin"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* Card 1: Primary Apple Blue — Dư nợ Margin */}
        <button
          type="button"
          onClick={() => onOpenClientsTab({ filter: 'margin' })}
          className="apple-hero-blue flex min-h-[158px] flex-col justify-between rounded-[22px] p-5 text-left text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A84FF]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-white/90">
              Tổng dư nợ Margin
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white">
              <Wallet aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num whitespace-nowrap text-[30px] leading-tight font-bold tracking-tight sm:text-[34px]">
              {formatAppleVndCompact(metrics.totalMarginDebt)}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs font-medium text-white/85">
              <span>
                {metrics.marginClients > 0
                  ? `${metrics.marginClients} / ${metrics.totalClients} tài khoản vay`
                  : `Trên ${metrics.totalClients} tài khoản quản lý`}
              </span>
              <ChevronRight className="h-4 w-4 opacity-80" />
            </div>
          </div>
        </button>

        {/* Card 2: Lãi vay đến hạn */}
        <button
          type="button"
          onClick={() => onOpenClientsTab({ filter: 'margin' })}
          className="apple-card-interactive flex min-h-[158px] flex-col justify-between rounded-[22px] p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A84FF]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Lãi vay đến hạn
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#30D158]/16 text-[#30D158]">
              <Activity aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num whitespace-nowrap text-[28px] leading-tight font-bold tracking-tight text-[#F5F5F7] sm:text-[32px]">
              {formatAppleVndCompact(metrics.totalCurrentInterest)}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#30D158] transition-all"
                style={{
                  width: `${Math.max(
                    metrics.interestProgressPct,
                    metrics.totalCurrentInterest > 0 ? 4 : 0
                  )}%`,
                }}
              />
            </div>
            <div className="font-mono-num mt-2 text-xs font-medium text-[#A1A1A6]">
              {metrics.totalEstimatedInterest > 0
                ? `${metrics.interestProgressPct.toLocaleString('vi-VN', {
                    maximumFractionDigits: 1,
                  })}% của dự kiến ${formatAppleVndCompact(metrics.totalEstimatedInterest)}`
                : 'Chưa phát sinh lãi dự kiến'}
            </div>
          </div>
        </button>

        {/* Card 3: Cảnh báo Sắp đáo hạn */}
        <div
          data-testid="apple-widget-margin-due"
          className={`${
            metrics.dueSoonCount > 0 ? 'apple-widget-red' : 'apple-card'
          } flex min-h-[158px] flex-col justify-between rounded-[22px] p-5`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-[13px] font-semibold ${
                metrics.dueSoonCount > 0 ? 'text-[#FF453A]' : 'text-[#A1A1A6]'
              }`}
            >
              <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
              Margin sắp đáo hạn
            </span>
            {metrics.dueSoonCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenClientsTab({ filter: 'margin_due' })}
                className="font-mono-num rounded-full bg-[#FF453A] px-2.5 py-0.5 text-[11px] font-bold text-white transition-opacity hover:opacity-90"
              >
                {metrics.dueSoonCount} TK
              </button>
            )}
          </div>

          {urgentMargin ? (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onOpenClientsTab({ filter: 'margin_due' })}
                className="block w-full text-left"
              >
                <div className="truncate text-base leading-snug font-bold text-white">
                  {urgentMargin.client.fullName}
                </div>
                <div className="font-mono-num mt-0.5 text-xs font-semibold text-[#FF453A]">
                  {formatAppleVndCompact(urgentMargin.currentDebt)} · {urgentMargin.countdownLabel}
                </div>
              </button>

              <div className="flex items-center gap-2">
                {urgentMargin.zaloUrl ? (
                  <a
                    href={urgentMargin.zaloUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      const msg = generateClientCareMessage(
                        urgentMargin.client,
                        recByTicker,
                        false
                      );
                      void navigator.clipboard?.writeText(msg).catch(() => {});
                      onNotify?.(
                        `Đã sao chép lời nhắc đáo hạn cho ${urgentMargin.client.fullName} · Đang mở Zalo.`
                      );
                    }}
                    className="inline-flex min-h-[34px] items-center justify-center rounded-full bg-[#FF3B30] px-4 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap"
                  >
                    Nhắc qua Zalo
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleOpenZaloWithCare(urgentMargin.client)}
                    className="inline-flex min-h-[34px] items-center justify-center rounded-full bg-[#FF3B30] px-4 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap"
                  >
                    Sao chép tin nhắc
                  </button>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenClientsTab({ filter: 'margin' })}
              className="block w-full text-left"
            >
              <div className="font-mono-num text-[30px] leading-tight font-bold text-[#F5F5F7]">
                0
              </div>
              <div className="mt-1 text-xs font-medium text-[#A1A1A6]">
                Không có món vay đáo hạn trong 7 ngày tới
              </div>
            </button>
          )}
        </div>

        {/* Card 4: Tâm điểm khuyến nghị */}
        <button
          type="button"
          onClick={() => {
            if (metrics.primaryOpenRec) {
              onSelectRecommendation(metrics.primaryOpenRec);
            } else {
              onOpenClientsTab({ filter: 'matched' });
            }
          }}
          className="apple-card-interactive flex min-h-[158px] flex-col justify-between rounded-[22px] p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A84FF]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Tâm điểm khuyến nghị
            </span>
            {metrics.openRecommendations.length > 1 ? (
              <span className="font-mono-num rounded-full bg-[#0A84FF]/16 px-2.5 py-0.5 text-[11px] font-semibold text-[#0A84FF]">
                {metrics.openRecommendations.length} mã mở
              </span>
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF]">
                <TrendingUp aria-hidden="true" className="h-4 w-4" />
              </span>
            )}
          </div>
          <div>
            <div className="font-display text-[30px] leading-tight font-bold tracking-tight text-white sm:text-[34px]">
              {metrics.primaryOpenRec
                ? metrics.primaryOpenRec.ticker
                : `${summary.open} mã`}
            </div>
            <div className="mt-1.5 text-xs font-medium text-[#A1A1A6]">
              {metrics.primaryOpenRec && openRecHoldersCount > 0
                ? `${openRecHoldersCount} khách nắm ${metrics.primaryOpenRec.ticker} · ${metrics.matchedClientsCount} TK trùng KN`
                : `${metrics.matchedClientsCount} khách hàng đang trùng khuyến nghị`}
            </div>
          </div>
        </button>
      </section>

      {/* Row 2: 2-Column Bento — "Mã khách nắm nhiều nhất" + "Cần liên hệ hôm nay" */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Mã khách nắm nhiều nhất */}
        <div className="apple-card flex flex-col justify-between rounded-[22px] p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Phân bổ mã khách hàng nắm nhiều nhất
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A1A6]">
                Thống kê theo số tài khoản đang sở hữu trong danh mục quản lý
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="apple-segmented inline-flex items-center rounded-[10px]">
                <button
                  type="button"
                  onClick={() => setTickerViewMode('chart')}
                  aria-label="Xem dạng biểu đồ cột"
                  className={`inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-xs font-semibold transition-all ${
                    tickerViewMode === 'chart'
                      ? 'apple-segment-active'
                      : 'text-[#A1A1A6] hover:text-white'
                  }`}
                >
                  <BarChart2 className="h-3.5 w-3.5" />
                  Biểu đồ
                </button>
                <button
                  type="button"
                  onClick={() => setTickerViewMode('cards')}
                  aria-label="Xem dạng thẻ mã"
                  className={`inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-xs font-semibold transition-all ${
                    tickerViewMode === 'cards'
                      ? 'apple-segment-active'
                      : 'text-[#A1A1A6] hover:text-white'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Thẻ mã
                </button>
              </div>

              <button
                type="button"
                onClick={() => onOpenClientsTab({ tab: 'by-ticker' })}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0A84FF] hover:text-[#409CFF] whitespace-nowrap"
              >
                Tra cứu đầy đủ
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {metrics.topTickerGroups.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#A1A1A6]">
              Chưa có dữ liệu cổ phiếu khách hàng nắm giữ.
            </div>
          ) : tickerViewMode === 'chart' ? (
            <div className="mt-5">
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-6 sm:gap-4">
                {metrics.topTickerGroups.map((group, idx) => {
                  const rec = group.matchedRecommendation;
                  const retPct = rec
                    ? calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice)
                    : null;
                  const tone = getVietnamExchangeTone(retPct, idx);
                  const darkTone = getDarkExchangeTextClass(retPct, idx);
                  const heightPx = Math.max(
                    12,
                    Math.round((group.holdersCount / maxBarHolders) * 124)
                  );

                  return (
                    <button
                      key={group.ticker}
                      type="button"
                      onClick={() =>
                        onOpenClientsTab({ filter: 'all', ticker: group.ticker })
                      }
                      title={`Xem ${group.holdersCount} tài khoản nắm ${group.ticker}`}
                      className="group flex flex-col items-center rounded-2xl px-2 py-2.5 transition-colors hover:bg-white/[0.06]"
                    >
                      <div className="flex h-[148px] w-full flex-col items-center justify-end">
                        <span className="font-mono-num mb-1.5 text-xs font-bold text-[#F5F5F7]">
                          {group.holdersCount} TK
                        </span>
                        <div
                          className={`w-full max-w-[44px] rounded-t-[10px] rounded-b-[4px] transition-transform duration-200 group-hover:scale-[1.03] ${tone.barClass}`}
                          style={{ height: `${heightPx}px` }}
                        />
                      </div>

                      <div className="mt-2.5 text-center">
                        <div className="font-display text-sm font-bold text-white group-hover:text-[#0A84FF]">
                          {group.ticker}
                        </div>
                        <div
                          className={`font-mono-num mt-0.5 text-[11px] font-semibold whitespace-nowrap ${darkTone.text}`}
                        >
                          {retPct !== null
                            ? `${retPct >= 0 ? '+' : ''}${retPct.toLocaleString('vi-VN', {
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1,
                              })}%`
                            : `${group.totalShares.toLocaleString('vi-VN')} cp`}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 border-t border-white/[0.08] pt-3 text-xs text-[#8E8E93]">
                Nhấn vào từng cột cổ phiếu để lọc danh sách các tài khoản đang nắm giữ mã đó.
              </div>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {metrics.topTickerGroups.map((group, idx) => {
                const rec = group.matchedRecommendation;
                const retPct = rec
                  ? calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice)
                  : null;
                const darkTone = getDarkExchangeTextClass(retPct, idx);

                return (
                  <button
                    key={group.ticker}
                    type="button"
                    onClick={() =>
                      onOpenClientsTab({ filter: 'all', ticker: group.ticker })
                    }
                    className="apple-well rounded-2xl p-3.5 text-left transition-colors hover:bg-[#3A3A3C]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {group.ticker}
                      </span>
                      <span
                        className={`font-mono-num rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${darkTone.pill}`}
                      >
                        {retPct !== null
                          ? `${retPct >= 0 ? '+' : ''}${retPct.toFixed(1)}%`
                          : `${group.holdersCount} TK`}
                      </span>
                    </div>
                    <div className="font-mono-num mt-1.5 text-base font-bold text-[#F5F5F7]">
                      {rec
                        ? rec.currentPrice.toLocaleString('vi-VN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : `${group.totalShares.toLocaleString('vi-VN')} cp`}
                    </div>
                    <div className="font-mono-num mt-0.5 truncate text-[11px] text-[#A1A1A6]">
                      {group.holdersCount} tài khoản · {group.totalShares.toLocaleString('vi-VN')} cp
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Cần liên hệ hôm nay */}
        <div className="apple-card flex flex-col justify-between rounded-[22px] p-5 sm:p-6 xl:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Cần liên hệ hôm nay
                </h2>
                <p className="mt-0.5 text-xs text-[#A1A1A6]">
                  Ưu tiên đáo hạn Margin, chạm ngưỡng giá và cần hỗ trợ
                </p>
              </div>
              {contactQueue.length > 0 && (
                <span className="font-mono-num rounded-full bg-[#0A84FF]/16 px-2.5 py-0.5 text-xs font-semibold text-[#0A84FF]">
                  {contactQueue.length} ưu tiên
                </span>
              )}
            </div>

            {contactQueue.length === 0 ? (
              <div className="apple-well mt-6 flex flex-col items-center justify-center rounded-2xl px-4 py-8 text-center">
                <Sparkles className="h-5 w-5 text-[#30D158]" />
                <div className="mt-2 text-sm font-bold text-white">
                  Đã hoàn tất các đầu việc ưu tiên
                </div>
                <div className="mt-1 text-xs text-[#A1A1A6]">
                  Không có khoản Margin sắp đáo hạn hay khách chờ gọi gấp.
                </div>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-white/[0.07]">
                {contactQueue.map((item) => (
                  <div
                    key={item.client.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClientId(item.client.id);
                        setRosterFilter('all');
                      }}
                      className="group flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div
                        aria-hidden="true"
                        className={`font-display flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${getDarkTierAvatarClass(
                          item.client.tier
                        )}`}
                      >
                        {item.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-white group-hover:text-[#0A84FF]">
                          {item.client.fullName}
                        </div>
                        <div
                          className={`truncate text-xs font-medium ${
                            item.tone === 'danger'
                              ? 'text-[#FF453A]'
                              : 'text-[#A1A1A6]'
                          }`}
                        >
                          {item.reason}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      {item.phoneHref ? (
                        <a
                          href={item.phoneHref}
                          aria-label={`Gọi điện ${item.client.fullName}`}
                          title={`Gọi ${item.client.fullName}`}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#30D158]/16 text-[#30D158] transition-colors hover:bg-[#30D158] hover:text-black"
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.05] text-[#636366]"
                        >
                          <Phone className="h-4 w-4" />
                        </span>
                      )}

                      {item.zaloUrl ? (
                        <a
                          href={item.zaloUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Nhắn Zalo ${item.client.fullName}`}
                          title={`Mở Zalo: ${item.zaloUrl}`}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF] transition-colors hover:bg-[#0A84FF] hover:text-white"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleOpenZaloWithCare(item.client)}
                          aria-label={`Sao chép tin chăm sóc ${item.client.fullName}`}
                          title="Sao chép tin chăm sóc"
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF] transition-colors hover:bg-[#0A84FF] hover:text-white"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 border-t border-white/[0.08] pt-3">
            <button
              type="button"
              onClick={() => onOpenClientsTab({ filter: 'all' })}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0A84FF] hover:text-[#409CFF]"
            >
              Mở toàn bộ {metrics.totalClients.toLocaleString('vi-VN')} tài khoản khách hàng
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Row 3: Master-Detail Quick Client Inspector */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left Card: Segmented Filter + Compact Client List */}
        <div className="apple-card flex flex-col rounded-[22px] p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-white">
              Tra cứu nhanh hồ sơ khách hàng
            </h2>
            <button
              type="button"
              onClick={() => onOpenClientsTab({ filter: 'all' })}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0A84FF] hover:text-[#409CFF]"
            >
              Chi tiết
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="apple-segmented mt-3.5 grid grid-cols-4 rounded-[11px]">
            {(
              [
                { key: 'all', label: 'Tất cả' },
                { key: 'urgent', label: 'Ưu tiên' },
                { key: 'margin', label: 'Margin' },
                { key: 'matched', label: 'Trùng KN' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setRosterFilter(tab.key)}
                className={`rounded-[8px] px-2 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                  rosterFilter === tab.key
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#2C2C2E]/60 divide-y divide-white/[0.07]">
            {rosterClients.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#A1A1A6]">
                Không có khách hàng trong nhóm lọc này.
              </div>
            ) : (
              rosterClients.slice(0, 6).map(({ client, margin, matched }) => {
                const isSelected = activeClientEntry?.client.id === client.id;
                const urgency = getMaturityUrgency(margin.minDaysRemaining);
                const countdownPillCls =
                  urgency === 'danger'
                    ? 'bg-[#FF453A] text-white'
                    : urgency === 'warning'
                      ? 'bg-[#FF9F0A]/20 text-[#FF9F0A]'
                      : 'bg-[#0A84FF]/18 text-[#0A84FF]';

                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => setSelectedClientId(client.id)}
                    className={`flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#0A84FF]/18'
                        : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        aria-hidden="true"
                        className={`font-display flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${getDarkTierAvatarClass(
                          client.tier
                        )}`}
                      >
                        {getClientInitials(client.fullName)}
                      </div>

                      <div className="min-w-0">
                        <div
                          className={`truncate text-sm font-semibold ${
                            isSelected ? 'text-[#409CFF]' : 'text-white'
                          }`}
                        >
                          {client.fullName}
                        </div>
                        <div className="font-mono-num truncate text-xs text-[#A1A1A6]">
                          {CLIENT_TIER_LABELS[client.tier]} · {client.holdings.length} mã
                          {margin.loanCount > 0
                            ? ` · dư nợ ${formatAppleVndCompact(margin.totalCurrentDebt)}`
                            : matched.length > 0
                              ? ` · ${matched.length} trùng KN`
                              : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {margin.minDaysRemaining !== null ? (
                        <span
                          className={`font-mono-num rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${countdownPillCls}`}
                        >
                          {formatMaturityCountdownLabel(margin.minDaysRemaining).toLowerCase()}
                        </span>
                      ) : matched.length > 0 ? (
                        <span className="font-mono-num rounded-full bg-[#30D158]/16 px-2.5 py-0.5 text-[11px] font-semibold text-[#30D158] whitespace-nowrap">
                          {matched.length} trùng KN
                        </span>
                      ) : null}
                      <ChevronRight className="h-4 w-4 text-[#8E8E93]" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Card: Client Inspector Preview */}
        <div className="apple-card flex flex-col justify-between rounded-[22px] p-5 sm:p-6 xl:col-span-7">
          {activeClientEntry ? (() => {
            const { client, margin, matched } = activeClientEntry;
            const totalShares = client.holdings.reduce((s, h) => s + h.quantity, 0);
            const firstLoan = (client.marginLoans ?? [])[0] ?? null;
            const firstLoanRepaidPct = firstLoan
              ? computeLoanRepaymentPct(firstLoan.originalDebt, firstLoan.currentDebt) ?? 0
              : 0;
            const firstLoanRepaidAmt = firstLoan
              ? Math.max(0, firstLoan.originalDebt - firstLoan.currentDebt)
              : 0;
            const firstLoanEffectiveDays = firstLoan
              ? getEffectiveLoanDaysRemaining(firstLoan, client.lastImportedAt, realtimeNow)
              : null;
            const phoneNorm = normalizePhoneVi(client.phone);
            const phoneHref = phoneNorm
              ? `tel:${phoneNorm}`
              : client.phone.trim()
                ? `tel:${client.phone.replace(/\s+/g, '')}`
                : null;
            const zaloUrl = buildZaloUrl(client.phone);

            return (
              <>
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div
                        aria-hidden="true"
                        className={`font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${getDarkTierAvatarClass(
                          client.tier
                        )}`}
                      >
                        {getClientInitials(client.fullName)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display truncate text-lg font-bold text-white">
                          {client.fullName}
                        </h3>
                        <div className="font-mono-num mt-0.5 truncate text-xs text-[#A1A1A6]">
                          <span className="font-semibold text-[#F5F5F7]">{client.accountNumber}</span> ·{' '}
                          {CLIENT_TIER_LABELS[client.tier]} ·{' '}
                          {CLIENT_SUPPORT_LABELS[client.supportStatus]}
                        </div>
                      </div>
                    </div>

                    {onEditClient && (
                      <button
                        type="button"
                        onClick={() => onEditClient(client)}
                        className="apple-btn-secondary rounded-full px-3.5 py-1.5 text-xs font-semibold"
                      >
                        Chỉnh sửa
                      </button>
                    )}
                  </div>

                  {/* 4 Apple Grouped Stat Tiles */}
                  <div className="apple-well grid grid-cols-2 divide-y divide-white/[0.07] overflow-hidden rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                    <div className="px-4 py-3">
                      <div className="text-xs font-medium text-[#A1A1A6]">Số mã</div>
                      <div className="font-mono-num mt-1 text-lg font-bold text-white">
                        {client.holdings.length}
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-xs font-medium text-[#A1A1A6]">Khối lượng</div>
                      <div className="font-mono-num mt-1 whitespace-nowrap text-lg font-bold text-white">
                        {totalShares.toLocaleString('vi-VN')} cp
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-xs font-medium text-[#A1A1A6]">Trùng KN</div>
                      <div
                        className={`font-mono-num mt-1 text-lg font-bold ${
                          matched.length > 0 ? 'text-[#30D158]' : 'text-white'
                        }`}
                      >
                        {matched.length}
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-xs font-medium text-[#A1A1A6]">Dư nợ Margin</div>
                      <div className="font-mono-num mt-1 whitespace-nowrap text-lg font-bold text-[#0A84FF]">
                        {margin.loanCount > 0
                          ? formatAppleVndCompact(margin.totalCurrentDebt)
                          : '0 đ'}
                      </div>
                    </div>
                  </div>

                  {margin.loanCount > 0 ? (
                    <div className="space-y-3">
                      <div className="text-xs font-semibold text-[#A1A1A6]">
                        Hợp đồng vay Margin ({margin.loanCount} món)
                      </div>

                      <div className="apple-well overflow-hidden rounded-2xl divide-y divide-white/[0.07] text-[13px]">
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-[#A1A1A6]">Tổng dư nợ hiện tại</span>
                          <span className="font-mono-num whitespace-nowrap font-bold text-[#0A84FF]">
                            {formatVndFull(margin.totalCurrentDebt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-[#A1A1A6]">Dư nợ gốc</span>
                          <span className="font-mono-num whitespace-nowrap font-semibold text-[#F5F5F7]">
                            {formatVndFull(margin.totalOriginalDebt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-[#A1A1A6]">Lãi đến hạn (hiện tại / dự kiến)</span>
                          <span className="font-mono-num whitespace-nowrap font-semibold text-[#F5F5F7]">
                            {formatVndFull(margin.totalCurrentInterest)} /{' '}
                            {formatVndFull(margin.totalEstimatedInterest)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-[#A1A1A6]">Tỷ lệ ký quỹ thấp nhất</span>
                          <span className="font-mono-num font-semibold text-[#F5F5F7]">
                            {margin.lowestMarginRatio !== null
                              ? formatPercentVi(margin.lowestMarginRatio)
                              : '—'}
                          </span>
                        </div>
                        {margin.minDaysRemaining !== null && (
                          <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                            <span className="text-[#A1A1A6]">Đáo hạn gần nhất</span>
                            <span
                              className={`font-mono-num rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                                getMaturityUrgency(margin.minDaysRemaining) === 'danger'
                                  ? 'bg-[#FF453A] text-white'
                                  : getMaturityUrgency(margin.minDaysRemaining) === 'warning'
                                    ? 'bg-[#FF9F0A]/20 text-[#FF9F0A]'
                                    : 'bg-[#0A84FF]/18 text-[#0A84FF]'
                              }`}
                            >
                              {formatMaturityCountdownLabel(margin.minDaysRemaining).toLowerCase()}
                            </span>
                          </div>
                        )}
                      </div>

                      {firstLoan && (
                        <div className="apple-well rounded-2xl px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-white">
                              {formatLoanTypeLabel(firstLoan.loanType, 0)}
                            </span>
                            <span className="font-mono-num text-[#A1A1A6]">
                              {firstLoan.disbursementDate || '—'} → {firstLoan.maturityDate || '—'}
                              {firstLoanEffectiveDays !== null
                                ? ` · ${formatMaturityCountdownLabel(firstLoanEffectiveDays).toLowerCase()}`
                                : ''}
                            </span>
                          </div>
                          <div className="font-mono-num mt-1.5 flex items-center justify-between text-xs text-[#A1A1A6]">
                            <span>
                              {firstLoanRepaidAmt > 0
                                ? `Đã tất toán ${formatVndFull(firstLoanRepaidAmt)}`
                                : `Dư nợ ${formatVndReadable(firstLoan.currentDebt)}`}
                            </span>
                            <span className="font-bold text-[#0A84FF]">
                              {firstLoanRepaidPct.toLocaleString('vi-VN', {
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1,
                              })}
                              %
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                            <div
                              className="h-full rounded-full bg-[#0A84FF]"
                              style={{ width: `${Math.min(100, Math.max(4, firstLoanRepaidPct))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold text-[#A1A1A6]">
                        Danh mục cổ phiếu nắm giữ
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {client.holdings.slice(0, 10).map((h) => {
                          const isMatched = recByTicker.has(h.ticker);
                          return (
                            <span
                              key={h.ticker}
                              className={`font-mono-num inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                                isMatched
                                  ? 'bg-[#30D158]/16 text-[#30D158] ring-1 ring-[#30D158]/30'
                                  : 'bg-[#2C2C2E] text-[#F5F5F7] ring-1 ring-white/[0.08]'
                              }`}
                            >
                              <span className="font-bold">{h.ticker}</span>
                              <span className="text-[#A1A1A6]">
                                {h.quantity.toLocaleString('vi-VN')}
                              </span>
                            </span>
                          );
                        })}
                        {client.holdings.length > 10 && (
                          <span className="font-mono-num inline-flex items-center rounded-full bg-[#2C2C2E] px-3 py-1 text-xs font-semibold text-[#A1A1A6]">
                            +{client.holdings.length - 10} mã khác
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Strip */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {zaloUrl ? (
                      <a
                        href={zaloUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          const msg = generateClientCareMessage(client, recByTicker, false);
                          void navigator.clipboard?.writeText(msg).catch(() => {});
                          onNotify?.(
                            `Đã sao chép tin nhắn chăm sóc cho ${client.fullName} · Đang mở Zalo.`
                          );
                        }}
                        className="apple-btn-primary inline-flex min-h-[38px] items-center justify-center rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        Nhắn Zalo chăm sóc
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleOpenZaloWithCare(client)}
                        className="apple-btn-primary inline-flex min-h-[38px] items-center justify-center rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        Chép tin Zalo
                      </button>
                    )}

                    {phoneHref && (
                      <a
                        href={phoneHref}
                        className="apple-btn-secondary inline-flex min-h-[38px] items-center justify-center rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        Gọi điện
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenClientsTab({ filter: 'all', clientId: client.id })
                    }
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0A84FF] hover:text-[#409CFF] whitespace-nowrap"
                  >
                    Mở hồ sơ đầy đủ
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            );
          })() : (
            <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-[#A1A1A6]">
              Chọn một khách hàng ở danh sách bên trái để xem nhanh danh mục &amp; hợp đồng Margin.
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
