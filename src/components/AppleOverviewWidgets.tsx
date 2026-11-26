import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  ChevronRight,
  LayoutGrid,
  MessageCircle,
  Phone,
  Sparkles,
} from 'lucide-react';
import {
  ClientPortfolio,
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
  getClientTierAvatarClass,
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
  // 1. PUBLIC (OR ADMIN WITHOUT CLIENT DATA YET) — 4 APPLE COLORFUL KPI WIDGETS
  // ---------------------------------------------------------------------------
  if (!showAdminClientWidgets) {
    const closedTotal = summary.targetHit + summary.stopLoss;
    const winProgress = Math.min(100, Math.max(0, summary.winRatePct));
    const latestOpen = metrics.openRecommendations[0] ?? null;

    return (
      <section
        aria-label="Tổng quan chỉ số khuyến nghị"
        className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
      >
        {/* Blue Apple Widget: Đang mở */}
        <div className="apple-widget-blue flex min-h-[132px] flex-col justify-between rounded-[22px] p-4 text-white sm:min-h-[156px] sm:rounded-[24px] sm:p-5">
          <div className="text-[12px] font-semibold text-white/85 sm:text-[13px]">
            Khuyến nghị đang mở
          </div>
          <div>
            <div className="font-mono-num text-[30px] leading-none font-extrabold tracking-tight sm:text-[38px]">
              {String(summary.open).padStart(2, '0')}
            </div>
            <div className="mt-1.5 truncate text-[11px] font-medium text-white/85 sm:mt-2 sm:text-xs">
              {latestOpen
                ? `Mới nhất: ${latestOpen.ticker} · ${latestOpen.action === 'MUA' ? 'MUA' : 'BÁN'}`
                : 'Theo dõi tín hiệu thị trường'}
            </div>
          </div>
        </div>

        {/* Green Apple Widget: Tỷ lệ thành công + Progress Bar */}
        <div className="apple-widget-green flex min-h-[132px] flex-col justify-between rounded-[22px] p-4 text-white sm:min-h-[156px] sm:rounded-[24px] sm:p-5">
          <div className="text-[12px] font-semibold text-white/85 sm:text-[13px]">
            Tỷ lệ thành công
          </div>
          <div>
            <div className="font-mono-num text-[30px] leading-none font-extrabold tracking-tight sm:text-[38px]">
              {summary.winRatePct.toFixed(1)}%
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/25 sm:mt-3">
              <div
                className="h-full rounded-full bg-white transition-all"
                style={{ width: `${winProgress}%` }}
              />
            </div>
            <div className="font-mono-num mt-1.5 truncate text-[11px] font-medium text-white/85 sm:mt-2 sm:text-xs">
              {summary.targetHit} chốt lời / {closedTotal} đã đóng
            </div>
          </div>
        </div>

        {/* Purple Apple Widget: Tổng mã công bố */}
        <div className="apple-widget-purple flex min-h-[132px] flex-col justify-between rounded-[22px] p-4 text-white sm:min-h-[156px] sm:rounded-[24px] sm:p-5">
          <div className="text-[12px] font-semibold text-white/85 sm:text-[13px]">
            Tổng mã công bố
          </div>
          <div>
            <div className="font-mono-num text-[30px] leading-none font-extrabold tracking-tight sm:text-[38px]">
              {String(summary.total).padStart(2, '0')}
            </div>
            <div className="mt-1.5 line-clamp-2 text-[11px] font-medium text-white/85 sm:mt-2 sm:text-xs">
              Lưu vết minh bạch điểm mua &amp; cắt lỗ
            </div>
          </div>
        </div>

        {/* Red / Slate Apple Widget: Hiệu suất đóng vị thế */}
        <div
          className={`${
            summary.stopLoss > 0 && summary.stopLoss >= summary.targetHit
              ? 'apple-widget-red'
              : 'apple-widget-slate'
          } flex min-h-[132px] flex-col justify-between rounded-[22px] p-4 text-white sm:min-h-[156px] sm:rounded-[24px] sm:p-5`}
        >
          <div className="text-[12px] font-semibold text-white/85 sm:text-[13px]">
            Kết quả đã đóng
          </div>
          <div>
            <div className="font-mono-num flex items-baseline gap-1.5 text-[28px] leading-none font-extrabold tracking-tight sm:gap-2 sm:text-[34px]">
              <span>{summary.targetHit}</span>
              <span className="text-base font-semibold text-white/60 sm:text-lg">/</span>
              <span className="text-xl font-bold text-white/80 sm:text-2xl">{summary.stopLoss}</span>
            </div>
            <div className="mt-1.5 truncate text-[11px] font-medium text-white/85 sm:mt-2 sm:text-xs">
              {summary.targetHit} chốt lời · {summary.stopLoss} cắt lỗ
            </div>
          </div>
        </div>
      </section>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. ADMIN APPLE WIDGET SUITE (Combines Image 1 + Image 2 Reference Widgets)
  // ---------------------------------------------------------------------------
  const urgentMargin = metrics.mostUrgentMargin;

  return (
    <div className="space-y-5">
      {/* Row 1: 4 Iconic Apple Colorful KPI Widgets */}
      <section
        aria-label="Chỉ số nổi bật tài khoản & Margin"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* Widget 1: Blue — Dư nợ Margin */}
        <button
          type="button"
          onClick={() => onOpenClientsTab({ filter: 'margin' })}
          className="apple-widget-blue flex min-h-[162px] flex-col justify-between rounded-[24px] p-5 text-left text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
        >
          <div className="text-[13px] font-semibold text-white/85">
            Dư nợ Margin
          </div>
          <div>
            <div className="font-mono-num whitespace-nowrap text-[34px] leading-tight font-extrabold tracking-tight sm:text-[36px]">
              {formatAppleVndCompact(metrics.totalMarginDebt)}
            </div>
            <div className="mt-1.5 text-xs font-medium text-white/85">
              {metrics.marginClients > 0
                ? `${metrics.marginClients} / ${metrics.totalClients} tài khoản đang vay`
                : `Trên ${metrics.totalClients} tài khoản quản lý`}
            </div>
          </div>
        </button>

        {/* Widget 2: Green — Lãi đến hạn + Progress Bar */}
        <button
          type="button"
          onClick={() => onOpenClientsTab({ filter: 'margin' })}
          className="apple-widget-green flex min-h-[162px] flex-col justify-between rounded-[24px] p-5 text-left text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E8E3E]"
        >
          <div className="text-[13px] font-semibold text-white/85">
            Lãi đến hạn
          </div>
          <div>
            <div className="font-mono-num whitespace-nowrap text-[34px] leading-tight font-extrabold tracking-tight sm:text-[36px]">
              {formatAppleVndCompact(metrics.totalCurrentInterest)}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full rounded-full bg-white transition-all"
                style={{ width: `${Math.max(metrics.interestProgressPct, metrics.totalCurrentInterest > 0 ? 4 : 0)}%` }}
              />
            </div>
            <div className="font-mono-num mt-2 text-xs font-medium text-white/85">
              {metrics.totalEstimatedInterest > 0
                ? `${metrics.interestProgressPct.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% của dự kiến ${formatAppleVndCompact(metrics.totalEstimatedInterest)}`
                : 'Chưa có lãi dự kiến'}
            </div>
          </div>
        </button>

        {/* Widget 3: Red — Sắp đáo hạn (Real-time countdown + Nhắc qua Zalo pill) */}
        <div
          data-testid="apple-widget-margin-due"
          className={`${
            metrics.dueSoonCount > 0 ? 'apple-widget-red' : 'apple-widget-slate'
          } flex min-h-[162px] flex-col justify-between rounded-[24px] p-5 text-white`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white/95">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Sắp đáo hạn
            </span>
            {metrics.dueSoonCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenClientsTab({ filter: 'margin_due' })}
                className="font-mono-num rounded-full bg-white/18 px-2.5 py-0.5 text-[11px] font-bold text-white transition-colors hover:bg-white/28"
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
                <div className="truncate text-[18px] leading-snug font-bold text-white">
                  {urgentMargin.client.fullName}
                </div>
                <div className="font-mono-num mt-0.5 text-xs font-medium text-white/90">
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
                    className="inline-flex min-h-[34px] items-center justify-center rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#C4141A] shadow-xs transition-colors hover:bg-white/92 whitespace-nowrap"
                  >
                    Nhắc qua Zalo
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleOpenZaloWithCare(urgentMargin.client)}
                    className="inline-flex min-h-[34px] items-center justify-center rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#C4141A] shadow-xs transition-colors hover:bg-white/92 whitespace-nowrap"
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
              <div className="font-mono-num text-[34px] leading-tight font-extrabold">
                0
              </div>
              <div className="mt-1 text-xs font-medium text-white/80">
                Không có món vay đáo hạn trong 7 ngày tới
              </div>
            </button>
          )}
        </div>

        {/* Widget 4: Purple — Khuyến nghị đang mở */}
        <button
          type="button"
          onClick={() => {
            if (metrics.primaryOpenRec) {
              onSelectRecommendation(metrics.primaryOpenRec);
            } else {
              onOpenClientsTab({ filter: 'matched' });
            }
          }}
          className="apple-widget-purple flex min-h-[162px] flex-col justify-between rounded-[24px] p-5 text-left text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3AED]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-white/85">
              Khuyến nghị đang mở
            </span>
            {metrics.openRecommendations.length > 1 && (
              <span className="font-mono-num rounded-full bg-white/18 px-2 py-0.5 text-[11px] font-bold">
                {metrics.openRecommendations.length} mã
              </span>
            )}
          </div>
          <div>
            <div className="font-display text-[36px] leading-tight font-extrabold tracking-tight">
              {metrics.primaryOpenRec
                ? metrics.primaryOpenRec.ticker
                : `${summary.open} mã`}
            </div>
            <div className="mt-1.5 text-xs font-medium text-white/85">
              {metrics.primaryOpenRec && openRecHoldersCount > 0
                ? `${openRecHoldersCount} khách đang nắm ${metrics.primaryOpenRec.ticker} · ${metrics.matchedClientsCount} trùng KN`
                : `${metrics.matchedClientsCount} khách đang trùng khuyến nghị`}
            </div>
          </div>
        </button>
      </section>

      {/* Row 2: 2-Column Apple Bento — "Mã khách nắm nhiều nhất" + "Cần liên hệ hôm nay" */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Mã khách nắm nhiều nhất (Vertical Bar Chart + Toggle to Clean Apple Cards) */}
        <div className="apple-widget flex flex-col justify-between rounded-[24px] p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display text-[17px] font-bold text-[#1D1D1F]">
                Mã khách nắm nhiều nhất
              </h2>
              <span className="text-xs font-medium text-[#86868B]">
                Theo số tài khoản đang giữ
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="fin-segmented inline-flex items-center rounded-full p-0.5">
                <button
                  type="button"
                  onClick={() => setTickerViewMode('chart')}
                  aria-label="Xem dạng biểu đồ cột"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    tickerViewMode === 'chart'
                      ? 'bg-white text-[#1D1D1F] shadow-xs'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  <BarChart2 className="h-3.5 w-3.5" />
                  Cột
                </button>
                <button
                  type="button"
                  onClick={() => setTickerViewMode('cards')}
                  aria-label="Xem dạng thẻ mã"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    tickerViewMode === 'cards'
                      ? 'bg-white text-[#1D1D1F] shadow-xs'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Thẻ
                </button>
              </div>

              <button
                type="button"
                onClick={() => onOpenClientsTab({ tab: 'by-ticker' })}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#007AFF] hover:underline whitespace-nowrap"
              >
                Xem tất cả
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {metrics.topTickerGroups.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#86868B]">
              Chưa có dữ liệu cổ phiếu khách hàng nắm giữ.
            </div>
          ) : tickerViewMode === 'chart' ? (
            <div className="mt-6">
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-6 sm:gap-4">
                {metrics.topTickerGroups.map((group, idx) => {
                  const rec = group.matchedRecommendation;
                  const retPct = rec
                    ? calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice)
                    : null;
                  const tone = getVietnamExchangeTone(retPct, idx);
                  const heightPx = Math.max(
                    10,
                    Math.round((group.holdersCount / maxBarHolders) * 126)
                  );

                  return (
                    <button
                      key={group.ticker}
                      type="button"
                      onClick={() =>
                        onOpenClientsTab({ filter: 'all', ticker: group.ticker })
                      }
                      title={`Xem ${group.holdersCount} tài khoản nắm ${group.ticker}`}
                      className="group flex flex-col items-center rounded-2xl px-1.5 py-2 transition-colors hover:bg-[#F5F5F7]"
                    >
                      <div className="flex h-[152px] w-full flex-col items-center justify-end">
                        <span className="font-mono-num mb-1.5 text-xs font-bold text-[#1D1D1F]">
                          {group.holdersCount}
                        </span>
                        <div
                          className={`w-full max-w-[54px] rounded-[10px] transition-transform duration-200 group-hover:scale-[1.03] ${tone.barClass}`}
                          style={{ height: `${heightPx}px` }}
                        />
                      </div>

                      <div className="mt-2.5 text-center">
                        <div className="font-display text-sm font-bold text-[#1D1D1F]">
                          {group.ticker}
                        </div>
                        <div
                          className={`font-mono-num mt-0.5 text-[11px] font-semibold whitespace-nowrap ${tone.textClass}`}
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

              <div className="mt-4 border-t border-black/[0.05] pt-3 text-[11px] text-[#86868B]">
                Số trên cột = số tài khoản đang nắm giữ · Nhấn vào cột để lọc danh sách khách theo mã.
              </div>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {metrics.topTickerGroups.map((group, idx) => {
                const rec = group.matchedRecommendation;
                const retPct = rec
                  ? calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice)
                  : null;
                const tone = getVietnamExchangeTone(retPct, idx);

                return (
                  <button
                    key={group.ticker}
                    type="button"
                    onClick={() =>
                      onOpenClientsTab({ filter: 'all', ticker: group.ticker })
                    }
                    className="rounded-2xl bg-[#F5F5F7] p-3.5 text-left transition-colors hover:bg-[#EBEBF0]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-[15px] font-bold text-[#1D1D1F]">
                        {group.ticker}
                      </span>
                      <span
                        className={`font-mono-num rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${tone.pillClass}`}
                      >
                        {retPct !== null
                          ? `${retPct >= 0 ? '+' : ''}${retPct.toFixed(1)}%`
                          : `${group.holdersCount} TK`}
                      </span>
                    </div>
                    <div className="font-mono-num mt-1 text-base font-bold text-[#1D1D1F]">
                      {rec
                        ? rec.currentPrice.toLocaleString('vi-VN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : `${group.totalShares.toLocaleString('vi-VN')} cp`}
                    </div>
                    <div className="font-mono-num mt-1 truncate text-[11px] text-[#6E6E73]">
                      {group.holdersCount} tài khoản · {group.totalShares.toLocaleString('vi-VN')} cp
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Cần liên hệ hôm nay Widget (Exact Image 2 layout) */}
        <div className="apple-widget flex flex-col justify-between rounded-[24px] p-5 sm:p-6 xl:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[17px] font-bold text-[#1D1D1F]">
                Cần liên hệ hôm nay
              </h2>
              {contactQueue.length > 0 && (
                <span className="font-mono-num text-xs font-semibold text-[#86868B]">
                  {contactQueue.length} ưu tiên
                </span>
              )}
            </div>

            {contactQueue.length === 0 ? (
              <div className="mt-8 flex flex-col items-center justify-center rounded-2xl bg-[#F5F5F7] px-4 py-8 text-center">
                <Sparkles className="h-5 w-5 text-[#34C759]" />
                <div className="mt-2 text-sm font-semibold text-[#1D1D1F]">
                  Đã xử lý gọn các đầu việc ưu tiên
                </div>
                <div className="mt-1 text-xs text-[#6E6E73]">
                  Không có khoản Margin sắp đáo hạn hay khách chờ gọi gấp.
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {contactQueue.map((item) => (
                  <div
                    key={item.client.id}
                    className="flex items-center justify-between gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-[#F5F5F7]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClientId(item.client.id);
                        setRosterFilter('all');
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div
                        aria-hidden="true"
                        className={`font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${item.avatarClass}`}
                      >
                        {item.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#1D1D1F]">
                          {item.client.fullName}
                        </div>
                        <div
                          className={`truncate text-xs font-medium ${
                            item.tone === 'danger'
                              ? 'text-[#D70015]'
                              : 'text-[#6E6E73]'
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
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#34C759]/14 text-[#1E8E3E] transition-colors hover:bg-[#34C759] hover:text-white"
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.04] text-[#AEAEB2]"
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
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#007AFF]/12 text-[#007AFF] transition-colors hover:bg-[#007AFF] hover:text-white"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleOpenZaloWithCare(item.client)}
                          aria-label={`Sao chép tin chăm sóc ${item.client.fullName}`}
                          title="Sao chép tin chăm sóc"
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#007AFF]/12 text-[#007AFF] transition-colors hover:bg-[#007AFF] hover:text-white"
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

          <div className="mt-4 border-t border-black/[0.05] pt-3">
            <button
              type="button"
              onClick={() => onOpenClientsTab({ filter: 'all' })}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#007AFF] hover:underline"
            >
              Xem tất cả {metrics.totalClients.toLocaleString('vi-VN')} khách
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Row 3: Apple Master-Detail "Khách hàng" Widget (Exact Image 1 Layout) */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left Card: Segmented Filter + Compact Apple Client List */}
        <div className="apple-widget flex flex-col rounded-[24px] p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[17px] font-bold text-[#1D1D1F]">
              Khách hàng
            </h2>
            <button
              type="button"
              onClick={() => onOpenClientsTab({ filter: 'all' })}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#007AFF] hover:underline"
            >
              Quản lý đủ
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Apple iOS Segmented Control */}
          <div className="fin-segmented mt-3.5 grid grid-cols-4 rounded-xl p-1">
            {(
              [
                { key: 'all', label: 'Tất cả' },
                { key: 'urgent', label: 'Cần hỗ trợ' },
                { key: 'margin', label: 'Margin' },
                { key: 'matched', label: 'Trùng KN' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setRosterFilter(tab.key)}
                className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                  rosterFilter === tab.key
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Grouped Client Rows */}
          <div className="mt-4 overflow-hidden rounded-2xl bg-[#F5F5F7]/75 divide-y divide-black/[0.05]">
            {rosterClients.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#86868B]">
                Không có khách hàng trong nhóm lọc này.
              </div>
            ) : (
              rosterClients.slice(0, 6).map(({ client, margin, matched }) => {
                const isSelected = activeClientEntry?.client.id === client.id;
                const urgency = getMaturityUrgency(margin.minDaysRemaining);
                const countdownPillCls =
                  urgency === 'danger'
                    ? 'bg-[#D70015] text-white'
                    : urgency === 'warning'
                      ? 'bg-[#FF9500]/16 text-[#B25E00]'
                      : 'bg-[#007AFF]/12 text-[#0062D1]';

                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => setSelectedClientId(client.id)}
                    className={`flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#007AFF]/12'
                        : 'hover:bg-black/[0.03]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        aria-hidden="true"
                        className={`font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${getClientTierAvatarClass(
                          client.tier
                        )}`}
                      >
                        {getClientInitials(client.fullName)}
                      </div>

                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#1D1D1F]">
                          {client.fullName}
                        </div>
                        <div className="font-mono-num truncate text-xs text-[#6E6E73]">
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
                        <span className="font-mono-num rounded-full bg-[#34C759]/14 px-2.5 py-0.5 text-[11px] font-bold text-[#1D8348] whitespace-nowrap">
                          {matched.length} trùng KN
                        </span>
                      ) : null}
                      <ChevronRight className="h-4 w-4 text-[#AEAEB2]" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Card: Apple Client Inspector Preview */}
        <div className="apple-widget flex flex-col justify-between rounded-[24px] p-5 sm:p-6 xl:col-span-7">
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
                  {/* Profile Header */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div
                        aria-hidden="true"
                        className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-full border text-sm font-extrabold ${getClientTierAvatarClass(
                          client.tier
                        )}`}
                      >
                        {getClientInitials(client.fullName)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display truncate text-xl font-bold text-[#1D1D1F]">
                          {client.fullName}
                        </h3>
                        <div className="font-mono-num mt-0.5 truncate text-xs text-[#6E6E73]">
                          {client.accountNumber} · {CLIENT_TIER_LABELS[client.tier]} ·{' '}
                          {CLIENT_SUPPORT_LABELS[client.supportStatus]}
                        </div>
                      </div>
                    </div>

                    {onEditClient && (
                      <button
                        type="button"
                        onClick={() => onEditClient(client)}
                        className="rounded-full bg-[#F5F5F7] px-4 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E5E5EA]"
                      >
                        Sửa
                      </button>
                    )}
                  </div>

                  {/* 4 Soft Gray Apple Stat Tiles */}
                  <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-black/[0.06] sm:grid-cols-4">
                    <div className="bg-[#F5F5F7] px-4 py-3">
                      <div className="text-[11px] font-medium text-[#6E6E73]">Số mã</div>
                      <div className="font-mono-num mt-1 text-lg font-extrabold text-[#1D1D1F]">
                        {client.holdings.length}
                      </div>
                    </div>
                    <div className="bg-[#F5F5F7] px-4 py-3">
                      <div className="text-[11px] font-medium text-[#6E6E73]">Khối lượng</div>
                      <div className="font-mono-num mt-1 whitespace-nowrap text-lg font-extrabold text-[#1D1D1F]">
                        {totalShares.toLocaleString('vi-VN')} cp
                      </div>
                    </div>
                    <div className="bg-[#F5F5F7] px-4 py-3">
                      <div className="text-[11px] font-medium text-[#6E6E73]">Trùng KN</div>
                      <div
                        className={`font-mono-num mt-1 text-lg font-extrabold ${
                          matched.length > 0 ? 'text-[#1D8348]' : 'text-[#1D1D1F]'
                        }`}
                      >
                        {matched.length}
                      </div>
                    </div>
                    <div className="bg-[#F5F5F7] px-4 py-3">
                      <div className="text-[11px] font-medium text-[#6E6E73]">Dư nợ</div>
                      <div className="font-mono-num mt-1 whitespace-nowrap text-lg font-extrabold text-[#1D1D1F]">
                        {margin.loanCount > 0
                          ? formatAppleVndCompact(margin.totalCurrentDebt)
                          : '0 đ'}
                      </div>
                    </div>
                  </div>

                  {/* Margin Grouped Table OR Holdings Summary */}
                  {margin.loanCount > 0 ? (
                    <div className="space-y-3">
                      <div className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
                        Hợp đồng vay Margin · {margin.loanCount} món
                      </div>

                      <div className="overflow-hidden rounded-2xl bg-[#F5F5F7] divide-y divide-black/[0.05] text-[13px]">
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-[#6E6E73]">Tổng dư nợ hiện tại</span>
                          <span className="font-mono-num whitespace-nowrap font-bold text-[#007AFF]">
                            {formatVndFull(margin.totalCurrentDebt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-[#6E6E73]">Dư nợ gốc</span>
                          <span className="font-mono-num whitespace-nowrap font-semibold text-[#1D1D1F]">
                            {formatVndFull(margin.totalOriginalDebt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-[#6E6E73]">Lãi đến hạn (hiện tại / dự kiến)</span>
                          <span className="font-mono-num whitespace-nowrap font-semibold text-[#1D1D1F]">
                            {formatVndFull(margin.totalCurrentInterest)} /{' '}
                            {formatVndFull(margin.totalEstimatedInterest)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-[#6E6E73]">Tỷ lệ thấp nhất</span>
                          <span className="font-mono-num font-semibold text-[#1D1D1F]">
                            {margin.lowestMarginRatio !== null
                              ? formatPercentVi(margin.lowestMarginRatio)
                              : '—'}
                          </span>
                        </div>
                        {margin.minDaysRemaining !== null && (
                          <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                            <span className="text-[#6E6E73]">Đáo hạn gần nhất</span>
                            <span
                              className={`font-mono-num rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                                getMaturityUrgency(margin.minDaysRemaining) === 'danger'
                                  ? 'bg-[#D70015] text-white'
                                  : getMaturityUrgency(margin.minDaysRemaining) === 'warning'
                                    ? 'bg-[#FF9500]/18 text-[#B25E00]'
                                    : 'bg-[#007AFF]/12 text-[#0062D1]'
                              }`}
                            >
                              {formatMaturityCountdownLabel(margin.minDaysRemaining).toLowerCase()}
                            </span>
                          </div>
                        )}
                      </div>

                      {firstLoan && (
                        <div className="rounded-2xl border border-black/[0.06] bg-white px-4 py-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#1D1D1F]">
                              {formatLoanTypeLabel(firstLoan.loanType, 0)}
                            </span>
                            <span className="font-mono-num text-[#86868B]">
                              {firstLoan.disbursementDate || '—'} → {firstLoan.maturityDate || '—'}
                              {firstLoanEffectiveDays !== null
                                ? ` · ${formatMaturityCountdownLabel(firstLoanEffectiveDays).toLowerCase()}`
                                : ''}
                            </span>
                          </div>
                          <div className="font-mono-num mt-1.5 flex items-center justify-between text-xs text-[#6E6E73]">
                            <span>
                              {firstLoanRepaidAmt > 0
                                ? `Đã tất toán ${formatVndFull(firstLoanRepaidAmt)}`
                                : `Dư nợ ${formatVndReadable(firstLoan.currentDebt)}`}
                            </span>
                            <span className="font-bold text-[#1D1D1F]">
                              {firstLoanRepaidPct.toLocaleString('vi-VN', {
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1,
                              })}
                              %
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08]">
                            <div
                              className="h-full rounded-full bg-[#007AFF]"
                              style={{ width: `${Math.min(100, Math.max(4, firstLoanRepaidPct))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
                        Danh mục nắm giữ nổi bật
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {client.holdings.slice(0, 10).map((h) => {
                          const isMatched = recByTicker.has(h.ticker);
                          return (
                            <span
                              key={h.ticker}
                              className={`font-mono-num inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                                isMatched
                                  ? 'bg-[#34C759]/14 text-[#1D8348]'
                                  : 'bg-[#F5F5F7] text-[#1D1D1F]'
                              }`}
                            >
                              <span className="font-bold">{h.ticker}</span>
                              <span className="text-[#6E6E73]">
                                {h.quantity.toLocaleString('vi-VN')}
                              </span>
                            </span>
                          );
                        })}
                        {client.holdings.length > 10 && (
                          <span className="font-mono-num inline-flex items-center rounded-full bg-[#F5F5F7] px-3 py-1 text-xs font-semibold text-[#6E6E73]">
                            +{client.holdings.length - 10} mã khác
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Strip */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.05] pt-4">
                  <div className="flex flex-wrap items-center gap-2.5">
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
                        className="inline-flex min-h-[38px] items-center justify-center rounded-full bg-[#007AFF] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#0066D6] whitespace-nowrap"
                      >
                        Gửi Zalo
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleOpenZaloWithCare(client)}
                        className="inline-flex min-h-[38px] items-center justify-center rounded-full bg-[#007AFF] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#0066D6] whitespace-nowrap"
                      >
                        Gửi Zalo
                      </button>
                    )}

                    {phoneHref && (
                      <a
                        href={phoneHref}
                        className="inline-flex min-h-[38px] items-center justify-center rounded-full bg-[#F5F5F7] px-5 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E5E5EA] whitespace-nowrap"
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
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#007AFF] hover:underline whitespace-nowrap"
                  >
                    Xem danh mục
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            );
          })() : (
            <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-[#86868B]">
              Chọn một khách hàng ở danh sách bên trái để xem nhanh hồ sơ &amp; hợp đồng Margin.
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
