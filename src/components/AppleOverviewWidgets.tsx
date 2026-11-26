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
  // 1. PUBLIC (OR ADMIN WITHOUT CLIENT DATA YET) — 4 EXECUTIVE FINTECH KPI CARDS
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
        {/* Card 1: Khuyến nghị đang mở (Signature VBSE Navy Accent) */}
        <div className="vbse-kpi-card vbse-kpi-card-navy flex min-h-[136px] flex-col justify-between rounded-2xl p-4 sm:min-h-[148px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Đang mở theo dõi
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#004E8E]">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-[28px] leading-none font-extrabold tracking-tight text-[#0B1F3A] sm:text-[34px]">
              {String(summary.open).padStart(2, '0')}
            </div>
            <div className="mt-2 flex items-center gap-1.5 truncate text-xs font-medium text-slate-500">
              {latestOpen ? (
                <>
                  <span>Mới nhất:</span>
                  <span className="font-bold text-[#004E8E]">{latestOpen.ticker}</span>
                  <span
                    className={`rounded px-1.5 py-0.2 text-[10px] font-bold ${
                      latestOpen.action === 'MUA'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {latestOpen.action === 'MUA' ? 'MUA' : 'BÁN'}
                  </span>
                </>
              ) : (
                'Theo dõi tín hiệu thị trường'
              )}
            </div>
          </div>
        </div>

        {/* Card 2: Tỷ lệ thành công */}
        <div className="vbse-kpi-card vbse-kpi-card-emerald flex min-h-[136px] flex-col justify-between rounded-2xl p-4 sm:min-h-[148px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Tỷ lệ thành công
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Award className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-[28px] leading-none font-extrabold tracking-tight text-emerald-700 sm:text-[34px]">
              {summary.winRatePct.toFixed(1)}%
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{ width: `${winProgress}%` }}
              />
            </div>
            <div className="font-mono-num mt-1.5 text-[11px] leading-snug font-medium text-slate-500 sm:text-xs">
              <span className="sm:hidden">
                {summary.targetHit} thắng / {closedTotal} đã đóng
              </span>
              <span className="hidden sm:inline">
                {summary.targetHit} chốt lời / {closedTotal} vị thế đã đóng
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Tổng mã công bố */}
        <div className="vbse-kpi-card vbse-kpi-card-slate flex min-h-[136px] flex-col justify-between rounded-2xl p-4 sm:min-h-[148px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Tổng mã công bố
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-[28px] leading-none font-extrabold tracking-tight text-[#0F172A] sm:text-[34px]">
              {String(summary.total).padStart(2, '0')}
            </div>
            <div className="mt-2 text-[11px] leading-snug font-medium text-slate-500 sm:text-xs">
              <span className="sm:hidden">Minh bạch vùng mua &amp; cắt lỗ</span>
              <span className="hidden sm:inline">Lưu vết minh bạch vùng mua &amp; cắt lỗ</span>
            </div>
          </div>
        </div>

        {/* Card 4: Kết quả đã đóng */}
        <div className="vbse-kpi-card vbse-kpi-card-slate flex min-h-[136px] flex-col justify-between rounded-2xl p-4 sm:min-h-[148px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Kết quả đóng vị thế
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num flex items-baseline gap-2 text-[28px] leading-none font-extrabold tracking-tight sm:text-[34px]">
              <span className="text-emerald-700">{summary.targetHit}</span>
              <span className="text-lg font-medium text-slate-300">/</span>
              <span className="text-2xl font-bold text-rose-600">{summary.stopLoss}</span>
            </div>
            <div className="mt-2 text-[11px] leading-snug font-medium text-slate-500 sm:text-xs">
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
  // 2. ADMIN EXECUTIVE WEALTH SUITE
  // ---------------------------------------------------------------------------
  const urgentMargin = metrics.mostUrgentMargin;

  return (
    <div className="space-y-5">
      {/* Row 1: 4 Executive Brokerage KPI Cards */}
      <section
        aria-label="Chỉ số nổi bật tài khoản & Margin"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* Card 1: Primary Navy Anchor — Dư nợ Margin */}
        <button
          type="button"
          onClick={() => onOpenClientsTab({ filter: 'margin' })}
          className="vbse-navy-banner flex min-h-[154px] flex-col justify-between rounded-2xl p-5 text-left text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004E8E]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-sky-200/90 uppercase">
              Tổng dư nợ Margin
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num whitespace-nowrap text-[30px] leading-tight font-extrabold tracking-tight sm:text-[32px]">
              {formatAppleVndCompact(metrics.totalMarginDebt)}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs font-medium text-sky-100/85">
              <span>
                {metrics.marginClients > 0
                  ? `${metrics.marginClients} / ${metrics.totalClients} tài khoản vay`
                  : `Trên ${metrics.totalClients} tài khoản quản lý`}
              </span>
              <ChevronRight className="h-3.5 w-3.5 opacity-80" />
            </div>
          </div>
        </button>

        {/* Card 2: Lãi đến hạn */}
        <button
          type="button"
          onClick={() => onOpenClientsTab({ filter: 'margin' })}
          className="vbse-kpi-card vbse-kpi-card-emerald flex min-h-[154px] flex-col justify-between rounded-2xl p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004E8E]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Lãi vay đến hạn
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num whitespace-nowrap text-[28px] leading-tight font-extrabold tracking-tight text-[#0F172A] sm:text-[30px]">
              {formatAppleVndCompact(metrics.totalCurrentInterest)}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{
                  width: `${Math.max(
                    metrics.interestProgressPct,
                    metrics.totalCurrentInterest > 0 ? 4 : 0
                  )}%`,
                }}
              />
            </div>
            <div className="font-mono-num mt-2 text-xs font-medium text-slate-500">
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
          className={`vbse-kpi-card ${
            metrics.dueSoonCount > 0
              ? 'vbse-kpi-card-crimson border-rose-200/90 bg-gradient-to-b from-rose-50/45 to-white'
              : 'vbse-kpi-card-slate'
          } flex min-h-[154px] flex-col justify-between rounded-2xl p-5`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase ${
                metrics.dueSoonCount > 0 ? 'text-rose-700' : 'text-slate-500'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Margin sắp đáo hạn
            </span>
            {metrics.dueSoonCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenClientsTab({ filter: 'margin_due' })}
                className="font-mono-num rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white transition-colors hover:bg-rose-700"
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
                <div className="truncate text-base leading-snug font-extrabold text-[#0F172A]">
                  {urgentMargin.client.fullName}
                </div>
                <div className="font-mono-num mt-0.5 text-xs font-semibold text-rose-700">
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
                    className="inline-flex min-h-[32px] items-center justify-center rounded-lg bg-rose-600 px-3.5 py-1 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-rose-700 whitespace-nowrap"
                  >
                    Nhắc qua Zalo
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleOpenZaloWithCare(urgentMargin.client)}
                    className="inline-flex min-h-[32px] items-center justify-center rounded-lg bg-rose-600 px-3.5 py-1 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-rose-700 whitespace-nowrap"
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
              <div className="font-mono-num text-[28px] leading-tight font-extrabold text-[#0F172A]">
                0
              </div>
              <div className="mt-1 text-xs font-medium text-slate-500">
                Không có món vay đáo hạn trong 7 ngày tới
              </div>
            </button>
          )}
        </div>

        {/* Card 4: Khuyến nghị đang mở & Độ phủ khách hàng */}
        <button
          type="button"
          onClick={() => {
            if (metrics.primaryOpenRec) {
              onSelectRecommendation(metrics.primaryOpenRec);
            } else {
              onOpenClientsTab({ filter: 'matched' });
            }
          }}
          className="vbse-kpi-card vbse-kpi-card-navy flex min-h-[154px] flex-col justify-between rounded-2xl p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004E8E]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Tâm điểm khuyến nghị
            </span>
            {metrics.openRecommendations.length > 1 ? (
              <span className="font-mono-num rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#004E8E]">
                {metrics.openRecommendations.length} mã mở
              </span>
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#004E8E]">
                <TrendingUp className="h-4 w-4" />
              </span>
            )}
          </div>
          <div>
            <div className="font-display text-[28px] leading-tight font-extrabold tracking-tight text-[#0B1F3A] sm:text-[32px]">
              {metrics.primaryOpenRec
                ? metrics.primaryOpenRec.ticker
                : `${summary.open} mã`}
            </div>
            <div className="mt-1.5 text-xs font-medium text-slate-500">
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
        <div className="vbse-card flex flex-col justify-between rounded-2xl p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                Phân bổ mã khách hàng nắm nhiều nhất
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Thống kê theo số tài khoản đang sở hữu trong danh mục quản lý
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="vbse-segmented inline-flex items-center rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setTickerViewMode('chart')}
                  aria-label="Xem dạng biểu đồ cột"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    tickerViewMode === 'chart'
                      ? 'bg-white text-[#004E8E] shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <BarChart2 className="h-3.5 w-3.5" />
                  Biểu đồ
                </button>
                <button
                  type="button"
                  onClick={() => setTickerViewMode('cards')}
                  aria-label="Xem dạng thẻ mã"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    tickerViewMode === 'cards'
                      ? 'bg-white text-[#004E8E] shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Thẻ mã
                </button>
              </div>

              <button
                type="button"
                onClick={() => onOpenClientsTab({ tab: 'by-ticker' })}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#004E8E] hover:underline whitespace-nowrap"
              >
                Tra cứu đầy đủ
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {metrics.topTickerGroups.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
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
                      className="group flex flex-col items-center rounded-xl border border-transparent px-2 py-2.5 transition-all hover:border-slate-200 hover:bg-slate-50/80"
                    >
                      <div className="flex h-[148px] w-full flex-col items-center justify-end">
                        <span className="font-mono-num mb-1.5 text-xs font-bold text-[#0F172A]">
                          {group.holdersCount} TK
                        </span>
                        <div
                          className={`w-full max-w-[46px] rounded-t-lg rounded-b-sm transition-transform duration-200 group-hover:scale-[1.03] ${tone.barClass}`}
                          style={{ height: `${heightPx}px` }}
                        />
                      </div>

                      <div className="mt-2.5 text-center">
                        <div className="font-display text-sm font-extrabold text-[#0F172A] group-hover:text-[#004E8E]">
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

              <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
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
                const tone = getVietnamExchangeTone(retPct, idx);

                return (
                  <button
                    key={group.ticker}
                    type="button"
                    onClick={() =>
                      onOpenClientsTab({ filter: 'all', ticker: group.ticker })
                    }
                    className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-left transition-all hover:border-[#004E8E]/35 hover:bg-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-extrabold text-[#0F172A]">
                        {group.ticker}
                      </span>
                      <span
                        className={`font-mono-num rounded-md px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${tone.pillClass}`}
                      >
                        {retPct !== null
                          ? `${retPct >= 0 ? '+' : ''}${retPct.toFixed(1)}%`
                          : `${group.holdersCount} TK`}
                      </span>
                    </div>
                    <div className="font-mono-num mt-1.5 text-base font-bold text-[#0F172A]">
                      {rec
                        ? rec.currentPrice.toLocaleString('vi-VN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : `${group.totalShares.toLocaleString('vi-VN')} cp`}
                    </div>
                    <div className="font-mono-num mt-0.5 truncate text-[11px] text-slate-500">
                      {group.holdersCount} tài khoản · {group.totalShares.toLocaleString('vi-VN')} cp
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Cần liên hệ hôm nay */}
        <div className="vbse-card flex flex-col justify-between rounded-2xl p-5 sm:p-6 xl:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F172A]">
                  Danh sách cần liên hệ hôm nay
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Ưu tiên đáo hạn Margin, chạm ngưỡng giá và cần hỗ trợ
                </p>
              </div>
              {contactQueue.length > 0 && (
                <span className="font-mono-num rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-bold text-[#004E8E]">
                  {contactQueue.length} ưu tiên
                </span>
              )}
            </div>

            {contactQueue.length === 0 ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
                <Sparkles className="h-5 w-5 text-emerald-600" />
                <div className="mt-2 text-sm font-bold text-[#0F172A]">
                  Đã hoàn tất các đầu việc ưu tiên
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Không có khoản Margin sắp đáo hạn hay khách chờ gọi gấp.
                </div>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {contactQueue.map((item) => (
                  <div
                    key={item.client.id}
                    className="flex items-center justify-between gap-3 py-2.5 transition-colors first:pt-1 last:pb-1"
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
                        className={`font-display flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${item.avatarClass}`}
                      >
                        {item.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#0F172A] group-hover:text-[#004E8E]">
                          {item.client.fullName}
                        </div>
                        <div
                          className={`truncate text-xs font-medium ${
                            item.tone === 'danger'
                              ? 'text-rose-600'
                              : 'text-slate-500'
                          }`}
                        >
                          {item.reason}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.phoneHref ? (
                        <a
                          href={item.phoneHref}
                          aria-label={`Gọi điện ${item.client.fullName}`}
                          title={`Gọi ${item.client.fullName}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white"
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-300"
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </span>
                      )}

                      {item.zaloUrl ? (
                        <a
                          href={item.zaloUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Nhắn Zalo ${item.client.fullName}`}
                          title={`Mở Zalo: ${item.zaloUrl}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#004E8E]/20 bg-[#EFF6FF] text-[#004E8E] transition-colors hover:bg-[#004E8E] hover:text-white"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleOpenZaloWithCare(item.client)}
                          aria-label={`Sao chép tin chăm sóc ${item.client.fullName}`}
                          title="Sao chép tin chăm sóc"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#004E8E]/20 bg-[#EFF6FF] text-[#004E8E] transition-colors hover:bg-[#004E8E] hover:text-white"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => onOpenClientsTab({ filter: 'all' })}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#004E8E] hover:underline"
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
        <div className="vbse-card flex flex-col rounded-2xl p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Tra cứu nhanh hồ sơ khách hàng
            </h2>
            <button
              type="button"
              onClick={() => onOpenClientsTab({ filter: 'all' })}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#004E8E] hover:underline"
            >
              Quản lý chi tiết
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="vbse-segmented mt-3.5 grid grid-cols-4 rounded-xl p-1">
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
                className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                  rosterFilter === tab.key
                    ? 'bg-white text-[#004E8E] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200/80 bg-white divide-y divide-slate-100">
            {rosterClients.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                Không có khách hàng trong nhóm lọc này.
              </div>
            ) : (
              rosterClients.slice(0, 6).map(({ client, margin, matched }) => {
                const isSelected = activeClientEntry?.client.id === client.id;
                const urgency = getMaturityUrgency(margin.minDaysRemaining);
                const countdownPillCls =
                  urgency === 'danger'
                    ? 'bg-rose-600 text-white'
                    : urgency === 'warning'
                      ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                      : 'bg-[#EFF6FF] text-[#004E8E]';

                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => setSelectedClientId(client.id)}
                    className={`flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#EFF6FF]/80 ring-1 ring-inset ring-[#004E8E]/20'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        aria-hidden="true"
                        className={`font-display flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${getClientTierAvatarClass(
                          client.tier
                        )}`}
                      >
                        {getClientInitials(client.fullName)}
                      </div>

                      <div className="min-w-0">
                        <div
                          className={`truncate text-sm font-bold ${
                            isSelected ? 'text-[#004E8E]' : 'text-[#0F172A]'
                          }`}
                        >
                          {client.fullName}
                        </div>
                        <div className="font-mono-num truncate text-xs text-slate-500">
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
                        <span className="font-mono-num rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200 whitespace-nowrap">
                          {matched.length} trùng KN
                        </span>
                      ) : null}
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Card: Client Inspector Preview */}
        <div className="vbse-card flex flex-col justify-between rounded-2xl p-5 sm:p-6 xl:col-span-7">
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
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div
                        aria-hidden="true"
                        className={`font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-sm font-extrabold ${getClientTierAvatarClass(
                          client.tier
                        )}`}
                      >
                        {getClientInitials(client.fullName)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display truncate text-lg font-extrabold text-[#0F172A]">
                          {client.fullName}
                        </h3>
                        <div className="font-mono-num mt-0.5 truncate text-xs text-slate-500">
                          <span className="font-semibold text-slate-700">{client.accountNumber}</span> ·{' '}
                          {CLIENT_TIER_LABELS[client.tier]} ·{' '}
                          {CLIENT_SUPPORT_LABELS[client.supportStatus]}
                        </div>
                      </div>
                    </div>

                    {onEditClient && (
                      <button
                        type="button"
                        onClick={() => onEditClient(client)}
                        className="vbse-btn-secondary rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                      >
                        Chỉnh sửa
                      </button>
                    )}
                  </div>

                  {/* 4 Crisp Stat Tiles */}
                  <div className="grid grid-cols-2 divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                    <div className="px-4 py-3">
                      <div className="text-[11px] font-semibold text-slate-500">Số mã</div>
                      <div className="font-mono-num mt-1 text-lg font-extrabold text-[#0F172A]">
                        {client.holdings.length}
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-[11px] font-semibold text-slate-500">Khối lượng</div>
                      <div className="font-mono-num mt-1 whitespace-nowrap text-lg font-extrabold text-[#0F172A]">
                        {totalShares.toLocaleString('vi-VN')} cp
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-[11px] font-semibold text-slate-500">Trùng KN</div>
                      <div
                        className={`font-mono-num mt-1 text-lg font-extrabold ${
                          matched.length > 0 ? 'text-emerald-700' : 'text-[#0F172A]'
                        }`}
                      >
                        {matched.length}
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-[11px] font-semibold text-slate-500">Dư nợ Margin</div>
                      <div className="font-mono-num mt-1 whitespace-nowrap text-lg font-extrabold text-[#004E8E]">
                        {margin.loanCount > 0
                          ? formatAppleVndCompact(margin.totalCurrentDebt)
                          : '0 đ'}
                      </div>
                    </div>
                  </div>

                  {margin.loanCount > 0 ? (
                    <div className="space-y-3">
                      <div className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                        Hợp đồng vay Margin · {margin.loanCount} món
                      </div>

                      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white divide-y divide-slate-100 text-[13px]">
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-slate-500">Tổng dư nợ hiện tại</span>
                          <span className="font-mono-num whitespace-nowrap font-bold text-[#004E8E]">
                            {formatVndFull(margin.totalCurrentDebt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-slate-500">Dư nợ gốc</span>
                          <span className="font-mono-num whitespace-nowrap font-semibold text-[#0F172A]">
                            {formatVndFull(margin.totalOriginalDebt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-slate-500">Lãi đến hạn (hiện tại / dự kiến)</span>
                          <span className="font-mono-num whitespace-nowrap font-semibold text-[#0F172A]">
                            {formatVndFull(margin.totalCurrentInterest)} /{' '}
                            {formatVndFull(margin.totalEstimatedInterest)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-slate-500">Tỷ lệ ký quỹ thấp nhất</span>
                          <span className="font-mono-num font-semibold text-[#0F172A]">
                            {margin.lowestMarginRatio !== null
                              ? formatPercentVi(margin.lowestMarginRatio)
                              : '—'}
                          </span>
                        </div>
                        {margin.minDaysRemaining !== null && (
                          <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                            <span className="text-slate-500">Đáo hạn gần nhất</span>
                            <span
                              className={`font-mono-num rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                                getMaturityUrgency(margin.minDaysRemaining) === 'danger'
                                  ? 'bg-rose-600 text-white'
                                  : getMaturityUrgency(margin.minDaysRemaining) === 'warning'
                                    ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                                    : 'bg-[#EFF6FF] text-[#004E8E]'
                              }`}
                            >
                              {formatMaturityCountdownLabel(margin.minDaysRemaining).toLowerCase()}
                            </span>
                          </div>
                        )}
                      </div>

                      {firstLoan && (
                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#0F172A]">
                              {formatLoanTypeLabel(firstLoan.loanType, 0)}
                            </span>
                            <span className="font-mono-num text-slate-500">
                              {firstLoan.disbursementDate || '—'} → {firstLoan.maturityDate || '—'}
                              {firstLoanEffectiveDays !== null
                                ? ` · ${formatMaturityCountdownLabel(firstLoanEffectiveDays).toLowerCase()}`
                                : ''}
                            </span>
                          </div>
                          <div className="font-mono-num mt-1.5 flex items-center justify-between text-xs text-slate-600">
                            <span>
                              {firstLoanRepaidAmt > 0
                                ? `Đã tất toán ${formatVndFull(firstLoanRepaidAmt)}`
                                : `Dư nợ ${formatVndReadable(firstLoan.currentDebt)}`}
                            </span>
                            <span className="font-bold text-[#004E8E]">
                              {firstLoanRepaidPct.toLocaleString('vi-VN', {
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1,
                              })}
                              %
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-[#004E8E]"
                              style={{ width: `${Math.min(100, Math.max(4, firstLoanRepaidPct))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                        Danh mục cổ phiếu nắm giữ
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {client.holdings.slice(0, 10).map((h) => {
                          const isMatched = recByTicker.has(h.ticker);
                          return (
                            <span
                              key={h.ticker}
                              className={`font-mono-num inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                                isMatched
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 bg-slate-50 text-[#0F172A]'
                              }`}
                            >
                              <span className="font-bold">{h.ticker}</span>
                              <span className="text-slate-500">
                                {h.quantity.toLocaleString('vi-VN')}
                              </span>
                            </span>
                          );
                        })}
                        {client.holdings.length > 10 && (
                          <span className="font-mono-num inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-500">
                            +{client.holdings.length - 10} mã khác
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Strip */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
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
                        className="vbse-btn-primary inline-flex min-h-[38px] items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        Nhắn Zalo chăm sóc
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleOpenZaloWithCare(client)}
                        className="vbse-btn-primary inline-flex min-h-[38px] items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        Chép tin Zalo
                      </button>
                    )}

                    {phoneHref && (
                      <a
                        href={phoneHref}
                        className="vbse-btn-secondary inline-flex min-h-[38px] items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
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
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#004E8E] hover:underline whitespace-nowrap"
                  >
                    Mở hồ sơ đầy đủ
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            );
          })() : (
            <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-slate-500">
              Chọn một khách hàng ở danh sách bên trái để xem nhanh danh mục &amp; hợp đồng Margin.
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
