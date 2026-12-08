import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Layers,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  ClientImportPlan,
  ClientPortfolio,
  ClientSupportStatus,
  ClientTier,
  Recommendation,
  SecurityInstrumentKind,
} from '../domain/types';
import {
  MarginGlobalSettings,
  MarginSubAccount,
} from '../domain/marginEngine';
import {
  buildAllMarginLoanLedgerItems,
  buildRecommendationByTickerMap,
  buildTickerHoldersGroups,
  buildZaloUrl,
  classifyClientLifecycleSegment,
  classifySecurityTicker,
  CLIENT_SUPPORT_LABELS,
  CLIENT_TIER_LABELS,
  computeHoldingVolumeSharePct,
  estimateClientStockNavVnd,
  formatCashMillion,
  formatHoldingsString,
  formatMaturityCountdownLabel,
  formatPercentVi,
  formatPhoneVi,
  formatVndCompact,
  formatVndFull,
  formatVndReadable,
  generateCallMarginWarningMessage,
  generateClientCareMessage,
  generateSingleLoanMaturityMessage,
  generateTickerAlertMessage,
  getClientInitials,
  getClientMatchedRecommendations,
  getEffectiveClientMarginRatioPct,
  getEffectiveLoanDaysRemaining,
  getMarginRatioTone,
  getMaturityUrgency,
  hasRecentPortfolioDelta,
  isClientCallMarginOrLowRatio,
  ODD_LOT_THRESHOLD,
  SECURITY_INSTRUMENT_SHORT_LABELS,
  summarizeClientMarginLoans,
} from '../domain/clientPortfolio';
import {
  formatAppleVndCompact,
  getVietnamExchangeTone,
} from '../domain/appleWidgets';
import { calculateReturnPct } from '../domain/rules';
import { useRealtimeDayTick } from '../hooks/useRealtimeDayTick';
import { ClientImportModal } from './ClientImportModal';
import { ClientFormModal } from './ClientFormModal';
import { ClientDetailDrawer } from './ClientDetailDrawer';
import { ClientPortfolioInspector } from './ClientPortfolioInspector';

interface ClientPortfolioViewProps {
  clients: ClientPortfolio[];
  recommendations: Recommendation[];
  quoteVndByTicker?: Record<string, number>;
  quotesSyncedAt?: string | null;
  syncingQuotes?: boolean;
  onSyncClientQuotes?: () => Promise<void>;
  existingMarginAccounts?: MarginSubAccount[];
  marginSettings?: MarginGlobalSettings;
  onOpenMarginAccount?: (baseAccountNumber: string) => void;
  initialFilter?: ClientFilter;
  initialTickerFilter?: string | null;
  initialClientId?: string | null;
  initialViewTab?: ViewTab;
  globalSearchQuery?: string;
  onImportPlan: (plan: ClientImportPlan) => Promise<void>;
  onSaveClient: (client: ClientPortfolio, isExisting: boolean) => Promise<void>;
  onQuickSupportUpdate: (
    clientId: string,
    payload: {
      supportStatus: ClientSupportStatus;
      lastContactedAt: string;
      notes: string;
    }
  ) => Promise<void>;
  onDeleteClient: (id: string) => Promise<void>;
  onBulkDeleteClients: (ids: string[]) => Promise<void>;
  onSelectRecommendation: (rec: Recommendation) => void;
  onNotify: (msg: string) => void;
}

export type ViewTab = 'clients' | 'by-ticker' | 'loan-ledger';
export type ClientFilter =
  | 'all'
  | 'matched'
  | 'urgent'
  | 'call_margin'
  | 'margin'
  | 'margin_due'
  | 'has_cash'
  | 'recent_delta'
  | 'new_open'
  | 'dormant_stocks'
  | 'vip';
type ClientSort =
  | 'priority'
  | 'nav_desc'
  | 'cash_desc'
  | 'margin_desc'
  | 'holdings_desc'
  | 'volume_desc'
  | 'name_asc';
type LoanLedgerFilter = 'all' | 'overdue' | 'due_7d' | 'due_30d' | 'high_renewal';
type InstrumentFilter = 'ALL' | SecurityInstrumentKind;

function formatShortDate(iso: string): string {
  if (!iso) return 'Chưa LH';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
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

export const ClientPortfolioView: React.FC<ClientPortfolioViewProps> = ({
  clients,
  recommendations,
  quoteVndByTicker = {},
  quotesSyncedAt = null,
  syncingQuotes = false,
  onSyncClientQuotes,
  existingMarginAccounts = [],
  marginSettings,
  onOpenMarginAccount,
  initialFilter = 'all',
  initialTickerFilter = null,
  initialClientId = null,
  initialViewTab = 'clients',
  globalSearchQuery = '',
  onImportPlan,
  onSaveClient,
  onQuickSupportUpdate,
  onDeleteClient,
  onBulkDeleteClients,
  onSelectRecommendation,
  onNotify,
}) => {
  const [viewTab, setViewTab] = useState<ViewTab>(initialViewTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [clientFilter, setClientFilter] = useState<ClientFilter>(initialFilter);
  const [activeTickerFilter, setActiveTickerFilter] = useState<string | null>(
    initialTickerFilter
  );
  const [sortBy, setSortBy] = useState<ClientSort>(
    initialFilter === 'margin' || initialFilter === 'margin_due' ? 'margin_desc' : 'priority'
  );
  const [hideOddLots, setHideOddLots] = useState(false);
  const [onlyRecommendedTickers, setOnlyRecommendedTickers] = useState(false);
  const [instrumentFilter, setInstrumentFilter] = useState<InstrumentFilter>('ALL');
  const [loanLedgerFilter, setLoanLedgerFilter] = useState<LoanLedgerFilter>('all');
  const [visibleLimit, setVisibleLimit] = useState(60);
  const rosterSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setViewTab(initialViewTab);
    setClientFilter(initialFilter);
    setActiveTickerFilter(initialTickerFilter);
    setSortBy(
      initialFilter === 'margin' || initialFilter === 'margin_due' ? 'margin_desc' : 'priority'
    );
  }, [initialFilter, initialTickerFilter, initialViewTab]);

  const [importOpen, setImportOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientPortfolio | null>(null);
  const [activeDesktopClientId, setActiveDesktopClientId] = useState<string | null>(
    initialClientId
  );
  const [drawerClientId, setDrawerClientId] = useState<string | null>(null);

  useEffect(() => {
    if (initialClientId) {
      setActiveDesktopClientId(initialClientId);
    }
  }, [initialClientId]);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const recByTicker = useMemo(
    () => buildRecommendationByTickerMap(recommendations),
    [recommendations]
  );

  const tickerGroups = useMemo(
    () => buildTickerHoldersGroups(clients, recommendations, { hideOddLots }),
    [clients, recommendations, hideOddLots]
  );

  const topTickerHighlights = useMemo(() => {
    return tickerGroups.slice(0, 6);
  }, [tickerGroups]);

  const maxTopHolders = useMemo(() => {
    return topTickerHighlights.reduce((m, g) => Math.max(m, g.holdersCount), 1);
  }, [topTickerHighlights]);

  const oddLotTotalEntries = useMemo(
    () =>
      clients.reduce(
        (sum, c) =>
          sum + c.holdings.filter((h) => h.quantity < ODD_LOT_THRESHOLD).length,
        0
      ),
    [clients]
  );

  const realtimeNow = useRealtimeDayTick();

  const clientMetaMap = useMemo(() => {
    const map = new Map<
      string,
      {
        visibleHoldings: ClientPortfolio['holdings'];
        totalShares: number;
        matched: ReturnType<typeof getClientMatchedRecommendations>;
        marginSummary: ReturnType<typeof summarizeClientMarginLoans>;
        navEstimate: ReturnType<typeof estimateClientStockNavVnd>;
        effectiveRatioPct: number | null;
        ratioTone: ReturnType<typeof getMarginRatioTone>;
        isCallOrLow: boolean;
        lifecycle: ReturnType<typeof classifyClientLifecycleSegment>;
        hasDelta: boolean;
        isUrgent: boolean;
      }
    >();
    for (const c of clients) {
      const visibleHoldings = hideOddLots
        ? c.holdings.filter((h) => h.quantity >= ODD_LOT_THRESHOLD)
        : c.holdings;
      const totalShares = visibleHoldings.reduce((s, h) => s + h.quantity, 0);
      const matched = getClientMatchedRecommendations(c, recByTicker, hideOddLots);
      const marginSummary = summarizeClientMarginLoans(c, realtimeNow);
      const navEstimate = estimateClientStockNavVnd(
        c.holdings,
        quoteVndByTicker,
        recByTicker,
        hideOddLots
      );
      const effectiveRatioPct = getEffectiveClientMarginRatioPct(c, realtimeNow);
      const ratioTone = getMarginRatioTone(effectiveRatioPct);
      const isCallOrLow = isClientCallMarginOrLowRatio(c, realtimeNow);
      const lifecycle = classifyClientLifecycleSegment(c, hideOddLots);
      const hasDelta = hasRecentPortfolioDelta(c);
      const hasAlertRec = matched.some(
        (m) =>
          m.recommendation.status === 'STOP_LOSS' ||
          m.recommendation.status === 'TARGET_HIT'
      );
      const isUrgent =
        c.supportStatus === 'NEEDS_SUPPORT' ||
        isCallOrLow ||
        hasAlertRec ||
        marginSummary.hasOverdue ||
        marginSummary.hasMaturingSoon;
      map.set(c.id, {
        visibleHoldings,
        totalShares,
        matched,
        marginSummary,
        navEstimate,
        effectiveRatioPct,
        ratioTone,
        isCallOrLow,
        lifecycle,
        hasDelta,
        isUrgent,
      });
    }
    return map;
  }, [clients, recByTicker, quoteVndByTicker, hideOddLots, realtimeNow]);

  const kpis = useMemo(() => {
    let matchedClients = 0;
    let urgentClients = 0;
    let callMarginClients = 0;
    let totalAddCashRequired = 0;
    let marginClients = 0;
    let dueSoonMarginClients = 0;
    let totalMarginDebt = 0;
    let totalMarginOriginalDebt = 0;
    let totalMarginCurrentInterest = 0;
    let totalMarginEstimatedInterest = 0;
    let fundedCashClients = 0;
    let totalIdleCashMillion = 0;
    let totalStockNavVnd = 0;
    let recentDeltaClients = 0;
    let newOpenClients = 0;
    let dormantWithStocksClients = 0;
    let vipCount = 0;
    for (const c of clients) {
      const meta = clientMetaMap.get(c.id);
      if (meta && meta.matched.length > 0) matchedClients++;
      if (meta?.isUrgent) urgentClients++;
      if (meta?.isCallOrLow) {
        callMarginClients++;
        totalAddCashRequired += c.marginRisk?.addCashRequired ?? 0;
      }
      if (meta && meta.marginSummary.loanCount > 0) {
        marginClients++;
        totalMarginDebt += meta.marginSummary.totalCurrentDebt;
        totalMarginOriginalDebt += meta.marginSummary.totalOriginalDebt;
        totalMarginCurrentInterest += meta.marginSummary.totalCurrentInterest;
        totalMarginEstimatedInterest += meta.marginSummary.totalEstimatedInterest;
        if (meta.marginSummary.hasOverdue || meta.marginSummary.hasMaturingSoon) {
          dueSoonMarginClients++;
        }
      }
      if (c.cashBalanceMillion > 0) {
        fundedCashClients++;
        totalIdleCashMillion += c.cashBalanceMillion;
      }
      if (meta) {
        totalStockNavVnd += meta.navEstimate.totalStockNavVnd;
        if (meta.hasDelta) recentDeltaClients++;
        if (meta.lifecycle === 'NEW') newOpenClients++;
        if (meta.lifecycle === 'DORMANT_WITH_STOCKS') dormantWithStocksClients++;
      }
      if (c.tier === 'VIP' || c.tier === 'MARGIN') vipCount++;
    }
    return {
      totalClients: clients.length,
      uniqueTickers: tickerGroups.length,
      matchedClients,
      urgentClients,
      callMarginClients,
      totalAddCashRequired,
      marginClients,
      dueSoonMarginClients,
      totalMarginDebt,
      totalMarginOriginalDebt,
      totalMarginCurrentInterest,
      totalMarginEstimatedInterest,
      fundedCashClients,
      totalIdleCashMillion,
      totalStockNavVnd,
      recentDeltaClients,
      newOpenClients,
      dormantWithStocksClients,
      vipCount,
    };
  }, [clients, clientMetaMap, tickerGroups.length]);

  const allLoanLedgerItems = useMemo(
    () => buildAllMarginLoanLedgerItems(clients, realtimeNow),
    [clients, realtimeNow]
  );

  const loanLedgerCounts = useMemo(() => {
    let overdue = 0;
    let due7d = 0;
    let due30d = 0;
    let highRenewal = 0;
    for (const item of allLoanLedgerItems) {
      if (item.urgency === 'overdue') overdue++;
      if (item.urgency === 'due_7d') due7d++;
      if (item.urgency === 'due_30d') due30d++;
      if (item.isHighRenewal) highRenewal++;
    }
    return {
      all: allLoanLedgerItems.length,
      overdue,
      due7d,
      due30d,
      highRenewal,
    };
  }, [allLoanLedgerItems]);

  const filteredLoanLedger = useMemo(() => {
    const q = (searchQuery || globalSearchQuery).trim().toLowerCase();
    return allLoanLedgerItems.filter((item) => {
      if (loanLedgerFilter === 'overdue' && item.urgency !== 'overdue') return false;
      if (loanLedgerFilter === 'due_7d' && item.urgency !== 'due_7d') return false;
      if (loanLedgerFilter === 'due_30d' && item.urgency !== 'due_30d') return false;
      if (loanLedgerFilter === 'high_renewal' && !item.isHighRenewal) return false;
      if (!q) return true;
      return (
        item.client.fullName.toLowerCase().includes(q) ||
        item.client.accountNumber.toLowerCase().includes(q) ||
        item.client.phone.toLowerCase().includes(q) ||
        item.loan.loanType.toLowerCase().includes(q)
      );
    });
  }, [allLoanLedgerItems, loanLedgerFilter, searchQuery, globalSearchQuery]);

  const filteredClients = useMemo(() => {
    const q = (searchQuery || globalSearchQuery).trim().toLowerCase();
    const list = clients.filter((c) => {
      const meta = clientMetaMap.get(c.id);
      if (hideOddLots && (meta?.visibleHoldings.length ?? 0) === 0) {
        return false;
      }
      if (activeTickerFilter) {
        const hasTicker = (meta?.visibleHoldings ?? c.holdings).some(
          (h) => h.ticker === activeTickerFilter
        );
        if (!hasTicker) return false;
      }
      if (clientFilter === 'matched' && (meta?.matched.length ?? 0) === 0) {
        return false;
      }
      if (clientFilter === 'urgent' && !meta?.isUrgent) {
        return false;
      }
      if (clientFilter === 'call_margin' && !meta?.isCallOrLow) {
        return false;
      }
      if (clientFilter === 'margin' && (meta?.marginSummary.loanCount ?? 0) === 0) {
        return false;
      }
      if (
        clientFilter === 'margin_due' &&
        !(meta?.marginSummary.hasOverdue || meta?.marginSummary.hasMaturingSoon)
      ) {
        return false;
      }
      if (clientFilter === 'has_cash' && c.cashBalanceMillion <= 0) {
        return false;
      }
      if (clientFilter === 'recent_delta' && !meta?.hasDelta) {
        return false;
      }
      if (clientFilter === 'new_open' && meta?.lifecycle !== 'NEW') {
        return false;
      }
      if (clientFilter === 'dormant_stocks' && meta?.lifecycle !== 'DORMANT_WITH_STOCKS') {
        return false;
      }
      if (clientFilter === 'vip' && c.tier !== 'VIP' && c.tier !== 'MARGIN') {
        return false;
      }
      if (!q) return true;
      const inName = c.fullName.toLowerCase().includes(q);
      const inAcc = c.accountNumber.toLowerCase().includes(q);
      const inPhone = c.phone.toLowerCase().includes(q);
      const inEmail = (c.email ?? '').toLowerCase().includes(q);
      const inAddress = (c.address ?? '').toLowerCase().includes(q);
      const inStatus = (c.accountStatus ?? '').toLowerCase().includes(q);
      const inNotes = c.notes.toLowerCase().includes(q);
      const inTickers = c.holdingTickers.some((t) => t.toLowerCase().includes(q));
      const inLoans = (c.marginLoans ?? []).some((l) =>
        l.loanType.toLowerCase().includes(q)
      );
      return (
        inName ||
        inAcc ||
        inPhone ||
        inEmail ||
        inAddress ||
        inStatus ||
        inNotes ||
        inTickers ||
        inLoans
      );
    });

    return [...list].sort((a, b) => {
      const ma = clientMetaMap.get(a.id);
      const mb = clientMetaMap.get(b.id);
      if (sortBy === 'nav_desc') {
        const diff =
          (mb?.navEstimate.totalStockNavVnd ?? 0) -
          (ma?.navEstimate.totalStockNavVnd ?? 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'cash_desc') {
        const diff = b.cashBalanceMillion - a.cashBalanceMillion;
        if (diff !== 0) return diff;
      } else if (sortBy === 'margin_desc') {
        const diff =
          (mb?.marginSummary.totalCurrentDebt ?? 0) -
          (ma?.marginSummary.totalCurrentDebt ?? 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'holdings_desc') {
        const diff = (mb?.visibleHoldings.length ?? 0) - (ma?.visibleHoldings.length ?? 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'volume_desc') {
        const diff = (mb?.totalShares ?? 0) - (ma?.totalShares ?? 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'name_asc') {
        return a.fullName.localeCompare(b.fullName, 'vi');
      } else {
        const callDiff = Number(Boolean(mb?.isCallOrLow)) - Number(Boolean(ma?.isCallOrLow));
        if (callDiff !== 0) return callDiff;
        const urgentDiff = Number(Boolean(mb?.isUrgent)) - Number(Boolean(ma?.isUrgent));
        if (urgentDiff !== 0) return urgentDiff;
        const matchDiff = (mb?.matched.length ?? 0) - (ma?.matched.length ?? 0);
        if (matchDiff !== 0) return matchDiff;
        const navDiff =
          (mb?.navEstimate.totalStockNavVnd ?? 0) -
          (ma?.navEstimate.totalStockNavVnd ?? 0);
        if (navDiff !== 0) return navDiff;
        const marginDiff =
          (mb?.marginSummary.totalCurrentDebt ?? 0) -
          (ma?.marginSummary.totalCurrentDebt ?? 0);
        if (marginDiff !== 0) return marginDiff;
        const volDiff = (mb?.totalShares ?? 0) - (ma?.totalShares ?? 0);
        if (volDiff !== 0) return volDiff;
      }
      return a.fullName.localeCompare(b.fullName, 'vi');
    });
  }, [
    clients,
    clientMetaMap,
    clientFilter,
    activeTickerFilter,
    hideOddLots,
    searchQuery,
    globalSearchQuery,
    sortBy,
  ]);

  useEffect(() => {
    if (filteredClients.length === 0) {
      setActiveDesktopClientId(null);
      return;
    }
    if (
      !activeDesktopClientId ||
      !filteredClients.some((c) => c.id === activeDesktopClientId)
    ) {
      setActiveDesktopClientId(filteredClients[0].id);
    }
  }, [filteredClients, activeDesktopClientId]);

  const activeDesktopClient = useMemo(
    () =>
      activeDesktopClientId
        ? clients.find((c) => c.id === activeDesktopClientId) ?? null
        : null,
    [clients, activeDesktopClientId]
  );

  const drawerClient = useMemo(
    () =>
      drawerClientId ? clients.find((c) => c.id === drawerClientId) ?? null : null,
    [clients, drawerClientId]
  );

  useEffect(() => {
    setVisibleLimit(60);
  }, [clientFilter, activeTickerFilter, searchQuery, globalSearchQuery, sortBy, hideOddLots]);

  const visibleRosterClients = useMemo(
    () => filteredClients.slice(0, visibleLimit),
    [filteredClients, visibleLimit]
  );

  useEffect(() => {
    if (viewTab !== 'clients' || visibleLimit >= filteredClients.length) return;
    const node = rosterSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleLimit((prev) => Math.min(filteredClients.length, prev + 60));
        }
      },
      { rootMargin: '260px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [viewTab, visibleLimit, filteredClients.length]);

  const filteredTickerGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickerGroups.filter((g) => {
      const kind = g.instrumentKind ?? classifySecurityTicker(g.ticker);
      if (instrumentFilter !== 'ALL' && kind !== instrumentFilter) return false;
      if (onlyRecommendedTickers && !g.matchedRecommendation) return false;
      if (activeTickerFilter && g.ticker !== activeTickerFilter) return false;
      if (!q) return true;
      if (g.ticker.toLowerCase().includes(q)) return true;
      return g.holders.some(
        (h) =>
          h.client.fullName.toLowerCase().includes(q) ||
          h.client.accountNumber.toLowerCase().includes(q)
      );
    });
  }, [tickerGroups, instrumentFilter, onlyRecommendedTickers, activeTickerFilter, searchQuery]);

  const copyToClipboard = async (text: string, key: string, toastText: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      onNotify(toastText);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      onNotify('Trình duyệt không cho phép sao chép tự động. Vui lòng thử lại.');
    }
  };

  const handleMarkContacted = async (client: ClientPortfolio) => {
    setBusyId(client.id);
    try {
      await onQuickSupportUpdate(client.id, {
        supportStatus: 'CONTACTED',
        lastContactedAt: new Date().toISOString(),
        notes: client.notes,
      });
      onNotify(`Đã đánh dấu hoàn tất chăm sóc cho ${client.fullName}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOne = async (clientId: string) => {
    await onDeleteClient(clientId);
    if (activeDesktopClientId === clientId) setActiveDesktopClientId(null);
    if (drawerClientId === clientId) setDrawerClientId(null);
    setSelectedIds((prev) => {
      if (!prev.has(clientId)) return prev;
      const next = new Set(prev);
      next.delete(clientId);
      return next;
    });
  };

  const handleExportExcel = () => {
    const rows: Record<string, string | number>[] = [];
    for (const c of filteredClients) {
      const holdingsStr = formatHoldingsString(
        hideOddLots
          ? c.holdings.filter((h) => h.quantity >= ODD_LOT_THRESHOLD)
          : c.holdings
      );
      const baseRow = {
        'Tài khoản': c.accountNumber,
        'Tên KH': c.fullName,
        'Giới tính': c.gender ?? '',
        'Ngày sinh': c.birthDate ?? '',
        'Di động': c.phone,
        'Email': c.email ?? '',
        'Địa chỉ': c.address ?? '',
        'Ngày mở': c.openedDate ?? '',
        'Trạng thái': c.accountStatus ?? '',
        'Cổ phiếu đang nắm': holdingsStr,
      };
      const crmTail = {
        'Nhóm': CLIENT_TIER_LABELS[c.tier],
        'Trạng thái chăm sóc': CLIENT_SUPPORT_LABELS[c.supportStatus],
        'Tiền mặt (triệu)': c.cashBalanceMillion,
        'Ghi chú': c.notes,
      };

      const loans = c.marginLoans ?? [];
      if (loans.length === 0) {
        rows.push({
          ...baseRow,
          'Loại hình vay': '',
          'Ngày giải ngân': '',
          'Ngày đến hạn': '',
          'Dư nợ gốc': '',
          'Dư nợ hiện tại': '',
          'Số ngày còn lại': '',
          'Lãi đến hạn hiện tại': '',
          'Lãi đến hạn dự kiến': '',
          'Tỷ lệ hiện tại': '',
          'Số lần gia hạn': '',
          ...crmTail,
        });
      } else {
        for (const loan of loans) {
          rows.push({
            ...baseRow,
            'Loại hình vay': loan.loanType,
            'Ngày giải ngân': loan.disbursementDate,
            'Ngày đến hạn': loan.maturityDate,
            'Dư nợ gốc': loan.originalDebt,
            'Dư nợ hiện tại': loan.currentDebt,
            'Số ngày còn lại':
              getEffectiveLoanDaysRemaining(loan, c.lastImportedAt, realtimeNow) ?? '',
            'Lãi đến hạn hiện tại': loan.currentDueInterest,
            'Lãi đến hạn dự kiến': loan.estimatedDueInterest,
            'Tỷ lệ hiện tại':
              typeof loan.currentMarginRatio === 'number'
                ? `${loan.currentMarginRatio}%`
                : '',
            'Số lần gia hạn': loan.renewalCount,
            ...crmTail,
          });
        }
      }
    }

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 22 },
      { wch: 10 },
      { wch: 13 },
      { wch: 14 },
      { wch: 24 },
      { wch: 26 },
      { wch: 13 },
      { wch: 16 },
      { wch: 44 },
      { wch: 16 },
      { wch: 14 },
      { wch: 14 },
      { wch: 15 },
      { wch: 15 },
      { wch: 14 },
      { wch: 18 },
      { wch: 18 },
      { wch: 13 },
      { wch: 13 },
      { wch: 12 },
      { wch: 16 },
      { wch: 14 },
      { wch: 30 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'KhachHang');
    const dateStr = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `khach-hang-danh-muc-${dateStr}.xlsx`);
    onNotify(`Đã xuất ${filteredClients.length} khách hàng (${rows.length} dòng) ra file Excel.`);
  };

  const toggleSelectAll = () => {
    if (
      filteredClients.length > 0 &&
      filteredClients.every((c) => selectedIds.has(c.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredClients.map((c) => c.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExecuteBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    await onBulkDeleteClients(ids);
    setSelectedIds(new Set());
    setConfirmBulkDelete(false);
  };

  const mostUrgentMarginClient = useMemo(() => {
    let best: { client: ClientPortfolio; days: number; debt: number } | null = null;
    for (const c of clients) {
      const m = clientMetaMap.get(c.id)?.marginSummary;
      if (!m || !(m.hasOverdue || m.hasMaturingSoon)) continue;
      const days = m.minDaysRemaining ?? 0;
      if (
        !best ||
        days < best.days ||
        (days === best.days && m.totalCurrentDebt > best.debt)
      ) {
        best = { client: c, days, debt: m.totalCurrentDebt };
      }
    }
    return best;
  }, [clients, clientMetaMap]);

  const mostUrgentCallMarginClient = useMemo(() => {
    let best: {
      client: ClientPortfolio;
      ratio: number;
      addCash: number;
    } | null = null;
    for (const c of clients) {
      const meta = clientMetaMap.get(c.id);
      if (!meta?.isCallOrLow) continue;
      const ratio = meta.effectiveRatioPct ?? 39.9;
      const addCash = c.marginRisk?.addCashRequired ?? 0;
      if (!best || ratio < best.ratio || (ratio === best.ratio && addCash > best.addCash)) {
        best = { client: c, ratio, addCash };
      }
    }
    return best;
  }, [clients, clientMetaMap]);

  const interestProgressPct =
    kpis.totalMarginEstimatedInterest > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              (kpis.totalMarginCurrentInterest / kpis.totalMarginEstimatedInterest) * 1000
            ) / 10
          )
        )
      : 0;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Executive Action Strip */}
      <section className="apple-card flex flex-col justify-between gap-4 rounded-[22px] px-5 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-lg font-bold tracking-tight text-[#F5F5F7]">
              Quản trị tài khoản &amp; Hợp đồng vay Margin
            </h2>
            {kpis.totalStockNavVnd > 0 && (
              <span className="font-mono-num inline-flex items-center gap-1 rounded-full border border-[#30D158]/30 bg-[#30D158]/12 px-2.5 py-0.5 text-xs font-bold text-[#30D158]">
                Tổng NAV CK: {formatVndCompact(kpis.totalStockNavVnd)}
              </span>
            )}
            {kpis.totalIdleCashMillion > 0 && (
              <span className="font-mono-num inline-flex items-center gap-1 rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/12 px-2.5 py-0.5 text-xs font-semibold text-[#409CFF]">
                Tiền mặt: {formatCashMillion(kpis.totalIdleCashMillion)}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[#A1A1A6]">
            Theo dõi danh mục gộp theo tài khoản gốc <code className="font-mono-num text-[#409CFF]">007Cxxxxxx</code>, cảnh báo Call Margin, lịch đáo hạn món vay và định giá NAV realtime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="apple-btn-primary inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Import VBSE (1–5 file)
          </button>
          {onSyncClientQuotes && clients.length > 0 && (
            <button
              type="button"
              disabled={syncingQuotes}
              onClick={() => void onSyncClientQuotes()}
              title={
                quotesSyncedAt
                  ? `Cập nhật lần cuối: ${new Date(quotesSyncedAt).toLocaleTimeString('vi-VN')}`
                  : 'Lấy báo giá thị trường realtime cho toàn bộ mã cổ phiếu khách nắm'
              }
              className="apple-btn-tinted inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingQuotes ? 'animate-spin' : ''}`} />
              {syncingQuotes
                ? 'Đang lấy giá TT...'
                : Object.keys(quoteVndByTicker).length > 0
                  ? `Cập nhật giá TT (${Object.keys(quoteVndByTicker).length} mã)`
                  : 'Định giá NAV TT'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingClient(null);
              setFormOpen(true);
            }}
            className="apple-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Thêm khách
          </button>
          {clients.length > 0 && (
            <button
              type="button"
              onClick={handleExportExcel}
              className="apple-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Xuất Excel
            </button>
          )}
        </div>
      </section>

      {/* Portfolio-Wide Margin KPI Cards (when Margin loans or Call Margin alerts exist) */}
      {(kpis.marginClients > 0 || kpis.callMarginClients > 0) && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <button
            type="button"
            onClick={() => {
              setViewTab('clients');
              setClientFilter((prev) => (prev === 'margin' ? 'all' : 'margin'));
            }}
            className={`apple-hero-blue flex min-h-[152px] flex-col justify-between rounded-[22px] p-5 text-left text-white ${
              clientFilter === 'margin' ? 'ring-2 ring-white/80' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white/85">
                Dư nợ Margin hiện tại
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/16 text-white">
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="font-mono-num whitespace-nowrap text-[28px] leading-tight font-bold tracking-tight">
                {formatAppleVndCompact(kpis.totalMarginDebt)}
              </div>
              <div className="font-mono-num mt-1 text-xs font-medium text-white/80">
                {kpis.marginClients} / {kpis.totalClients} TK vay · {allLoanLedgerItems.length} món
              </div>
            </div>
          </button>

          {/* Upgrade #1: Call Margin & Low Ratio Alert Card */}
          <div
            data-testid="call-margin-alert-card"
            className={`${
              kpis.callMarginClients > 0 ? 'apple-widget-red' : 'apple-card'
            } flex min-h-[152px] flex-col justify-between rounded-[22px] p-5 ${
              clientFilter === 'call_margin' ? 'ring-2 ring-[#FF453A]' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setViewTab('clients');
                  setClientFilter((prev) =>
                    prev === 'call_margin' ? 'all' : 'call_margin'
                  );
                }}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${
                  kpis.callMarginClients > 0 ? 'text-[#FF453A]' : 'text-[#A1A1A6]'
                }`}
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                Call Margin / TL thấp
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewTab('clients');
                  setClientFilter((prev) =>
                    prev === 'call_margin' ? 'all' : 'call_margin'
                  );
                }}
                className={`font-mono-num rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  kpis.callMarginClients > 0
                    ? 'bg-[#FF3B30] text-white hover:bg-[#FF453A]'
                    : 'bg-white/[0.08] text-[#A1A1A6]'
                }`}
              >
                {kpis.callMarginClients} TK
              </button>
            </div>

            {mostUrgentCallMarginClient ? (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setViewTab('clients');
                    setClientFilter('call_margin');
                    setActiveDesktopClientId(mostUrgentCallMarginClient.client.id);
                  }}
                  className="block w-full text-left"
                >
                  <div className="truncate text-sm font-bold text-[#F5F5F7]">
                    {mostUrgentCallMarginClient.client.fullName}
                  </div>
                  <div className="font-mono-num text-xs font-semibold text-[#FF453A]">
                    TL {formatPercentVi(mostUrgentCallMarginClient.ratio)}
                    {mostUrgentCallMarginClient.addCash > 0
                      ? ` · Nộp +${formatVndCompact(mostUrgentCallMarginClient.addCash)}`
                      : ''}
                  </div>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyToClipboard(
                        generateCallMarginWarningMessage(
                          mostUrgentCallMarginClient.client
                        ),
                        `top-call-${mostUrgentCallMarginClient.client.id}`,
                        `Đã chép tin nhắc Call Margin cho ${mostUrgentCallMarginClient.client.fullName}.`
                      )
                    }
                    className="inline-flex min-h-[28px] items-center rounded-full bg-[#FF3B30] px-3 py-0.5 text-[11px] font-semibold text-white hover:bg-[#FF453A] whitespace-nowrap"
                  >
                    Chép nhắc Zalo
                  </button>
                  {kpis.totalAddCashRequired > 0 && (
                    <span className="font-mono-num truncate text-[11px] text-[#A1A1A6]">
                      Tổng thiếu {formatVndCompact(kpis.totalAddCashRequired)}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-xs font-medium text-[#8E8E93]">
                100% TK Margin trên ngưỡng an toàn 40%
              </div>
            )}
          </div>

          <div className="apple-card flex min-h-[152px] flex-col justify-between rounded-[22px] p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#A1A1A6]">
                Lãi vay đến hạn
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#30D158]/16 text-[#30D158]">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="font-mono-num whitespace-nowrap text-[28px] leading-tight font-bold tracking-tight text-[#F5F5F7]">
                {formatAppleVndCompact(kpis.totalMarginCurrentInterest)}
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-[#30D158]"
                  style={{
                    width: `${Math.max(
                      interestProgressPct,
                      kpis.totalMarginCurrentInterest > 0 ? 4 : 0
                    )}%`,
                  }}
                />
              </div>
              <div className="font-mono-num mt-2 text-xs font-medium text-[#8E8E93]">
                {kpis.totalMarginEstimatedInterest > 0
                  ? `${interestProgressPct.toLocaleString('vi-VN', {
                      maximumFractionDigits: 1,
                    })}% của dự kiến ${formatAppleVndCompact(
                      kpis.totalMarginEstimatedInterest
                    )}`
                  : formatVndFull(kpis.totalMarginCurrentInterest)}
              </div>
            </div>
          </div>

          <div
            data-testid="margin-due-alert-card"
            className={`${
              kpis.dueSoonMarginClients > 0 ? 'apple-widget-red' : 'apple-card'
            } flex min-h-[152px] flex-col justify-between rounded-[22px] p-5 ${
              clientFilter === 'margin_due' ? 'ring-2 ring-[#FF453A]' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setViewTab('clients');
                  setClientFilter((prev) =>
                    prev === 'margin_due' ? 'all' : 'margin_due'
                  );
                }}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${
                  kpis.dueSoonMarginClients > 0 ? 'text-[#FF453A]' : 'text-[#A1A1A6]'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Margin sắp đáo hạn
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewTab('clients');
                  setClientFilter((prev) =>
                    prev === 'margin_due' ? 'all' : 'margin_due'
                  );
                }}
                className={`font-mono-num rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  kpis.dueSoonMarginClients > 0
                    ? 'bg-[#FF3B30] text-white hover:bg-[#FF453A]'
                    : 'bg-white/[0.08] text-[#A1A1A6]'
                }`}
              >
                {kpis.dueSoonMarginClients} TK
              </button>
            </div>

            {mostUrgentMarginClient ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setViewTab('clients');
                    setClientFilter((prev) =>
                      prev === 'margin_due' ? 'all' : 'margin_due'
                    );
                  }}
                  className="block w-full text-left"
                >
                  <div className="truncate text-base font-bold text-[#F5F5F7]">
                    {mostUrgentMarginClient.client.fullName}
                  </div>
                  <div className="font-mono-num text-xs font-semibold text-[#FF453A]">
                    {formatAppleVndCompact(mostUrgentMarginClient.debt)} ·{' '}
                    {formatMaturityCountdownLabel(
                      mostUrgentMarginClient.days
                    ).toLowerCase()}
                  </div>
                </button>
                {(() => {
                  const zalo = buildZaloUrl(mostUrgentMarginClient.client.phone);
                  return zalo ? (
                    <a
                      href={zalo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[30px] items-center rounded-full bg-[#FF3B30] px-3.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#FF453A] whitespace-nowrap"
                    >
                      Nhắc qua Zalo
                    </a>
                  ) : null;
                })()}
              </div>
            ) : (
              <div className="text-xs font-medium text-[#8E8E93]">
                Chưa có hợp đồng đáo hạn ≤ 7 ngày
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setViewTab('clients');
              setClientFilter((prev) => (prev === 'matched' ? 'all' : 'matched'));
            }}
            className={`apple-card-interactive flex min-h-[152px] flex-col justify-between rounded-[22px] p-5 text-left ${
              clientFilter === 'matched' ? 'ring-2 ring-[#0A84FF]' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#A1A1A6]">
                Trùng khuyến nghị
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="font-mono-num whitespace-nowrap text-[30px] leading-tight font-bold tracking-tight text-[#F5F5F7]">
                {kpis.matchedClients}
              </div>
              <div className="mt-1 text-xs font-medium text-[#8E8E93]">
                Tài khoản giữ mã Hoàng Dự khuyến nghị
              </div>
            </div>
          </button>
        </section>
      )}

      {/* 4 Bento KPI Filter Cards */}
      <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setViewTab('clients');
            setClientFilter('all');
            setActiveTickerFilter(null);
          }}
          className={`apple-card-interactive rounded-[22px] p-4 text-left sm:p-5 ${
            viewTab === 'clients' && clientFilter === 'all' && !activeTickerFilter
              ? 'ring-2 ring-[#0A84FF]/70'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#A1A1A6]">Tổng khách hàng</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF]">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-[#F5F5F7] sm:text-3xl">
            {kpis.totalClients}
          </div>
          <div className="mt-1 text-xs text-[#8E8E93]">
            {kpis.vipCount > 0 ? `${kpis.vipCount} tài khoản VIP / Margin` : 'Quản lý theo số tài khoản'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setViewTab('by-ticker')}
          className={`apple-card-interactive rounded-[22px] p-4 text-left sm:p-5 ${
            viewTab === 'by-ticker' ? 'ring-2 ring-[#30D158]/70' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#A1A1A6]">Mã khách đang nắm</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#30D158]/16 text-[#30D158]">
              <Layers className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-[#F5F5F7] sm:text-3xl">
            {kpis.uniqueTickers}
          </div>
          <div className="mt-1 text-xs text-[#8E8E93]">
            {hideOddLots ? 'Đang lọc lô chẵn ≥ 100 cp' : `Gồm ${oddLotTotalEntries} vị thế lô lẻ`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('clients');
            setClientFilter((prev) => (prev === 'matched' ? 'all' : 'matched'));
          }}
          className={`apple-card-interactive rounded-[22px] p-4 text-left sm:p-5 ${
            clientFilter === 'matched' ? 'ring-2 ring-[#0A84FF]/70' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#A1A1A6]">Trùng khuyến nghị</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF]">
              <TrendingUp className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-[#F5F5F7] sm:text-3xl">
            {kpis.matchedClients}
          </div>
          <div className="mt-1 text-xs text-[#8E8E93]">
            Nhấn để lọc khách giữ mã KN
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('clients');
            setClientFilter((prev) => (prev === 'urgent' ? 'all' : 'urgent'));
          }}
          className={`${
            kpis.urgentClients > 0 ? 'apple-widget-red' : 'apple-card-interactive'
          } rounded-[22px] p-4 text-left transition-all sm:p-5 ${
            clientFilter === 'urgent' ? 'ring-2 ring-[#FF453A]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#FF453A]">Cần hỗ trợ ưu tiên</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FF453A]/18 text-[#FF453A]">
              <AlertCircle className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-[#F5F5F7] sm:text-3xl">
            {kpis.urgentClients}
          </div>
          <div className="mt-1 text-xs text-[#A1A1A6]">
            Cần gấp, chạm ngưỡng hoặc sắp đáo hạn
          </div>
        </button>
      </section>

      {clients.length === 0 ? (
        <section className="apple-card flex flex-col items-center justify-center rounded-[22px] px-6 py-14 text-center">
          <div className="fin-icon-well mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-[#0A84FF]">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#F5F5F7]">
            Chưa có danh sách khách hàng nào trong hệ thống
          </h2>
          <p className="mt-2 max-w-lg text-sm text-[#A1A1A6]">
            Nhập trực tiếp bảng Excel đủ 20 cột (<span className="font-semibold text-[#F5F5F7]">Hồ sơ KH · Cổ phiếu đang nắm · Hợp đồng vay Margin</span>) hoặc file 3 cột gọn và dán thẳng từ bảng tính.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="apple-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
            >
              <Upload className="h-4 w-4" />
              Import Excel / Dán bảng ngay
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingClient(null);
                setFormOpen(true);
              }}
              className="apple-btn-secondary inline-flex min-h-[42px] items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold"
            >
              <Plus className="h-4 w-4" />
              Thêm thủ công 1 khách
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Top-Held Tickers Card Strip */}
          {topTickerHighlights.length > 0 && (
            <section className="apple-card rounded-[22px] p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h2 className="font-display text-base font-bold text-[#F5F5F7]">
                    Mã cổ phiếu khách hàng nắm nhiều nhất
                  </h2>
                  <span className="text-xs text-[#8E8E93]">
                    Nhấn vào một mã để lọc nhanh danh sách
                  </span>
                </div>

                {activeTickerFilter && (
                  <button
                    type="button"
                    onClick={() => setActiveTickerFilter(null)}
                    className="apple-btn-tinted inline-flex min-h-[30px] items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
                  >
                    Đang lọc mã {activeTickerFilter}
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {topTickerHighlights.map((group, idx) => {
                  const isActive = activeTickerFilter === group.ticker;
                  const rec = group.matchedRecommendation;
                  const retPct = rec
                    ? calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice)
                    : null;
                  const tone = getVietnamExchangeTone(retPct, idx);
                  const pillCls =
                    retPct !== null
                      ? retPct >= 0
                        ? 'bg-[#34C759] text-white'
                        : 'bg-[#FF3B30] text-white'
                      : 'bg-white/[0.1] text-[#F5F5F7]';
                  const widthPct = Math.max(
                    12,
                    Math.round((group.holdersCount / maxTopHolders) * 100)
                  );

                  return (
                    <button
                      key={group.ticker}
                      type="button"
                      onClick={() =>
                        setActiveTickerFilter((prev) =>
                          prev === group.ticker ? null : group.ticker
                        )
                      }
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        isActive
                          ? 'border-[#0A84FF] bg-[#0A84FF]/16 ring-1 ring-[#0A84FF]'
                          : 'border-white/[0.07] bg-[#2C2C2E] hover:border-white/[0.18] hover:bg-[#343438]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-display text-sm font-bold text-[#F5F5F7]">
                          {group.ticker}
                        </span>
                        <span
                          className={`font-mono-num rounded-md px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${pillCls}`}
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

                      <div
                        aria-hidden="true"
                        className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
                      >
                        <div
                          className={`h-full rounded-full ${tone.barClass}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Unified Controls Bar */}
          <section className="apple-card rounded-[22px] p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="apple-segmented inline-flex flex-wrap self-start rounded-xl">
                <button
                  type="button"
                  onClick={() => setViewTab('clients')}
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewTab === 'clients'
                      ? 'apple-segment-active'
                      : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Khách hàng ({filteredClients.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('by-ticker')}
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewTab === 'by-ticker'
                      ? 'apple-segment-active'
                      : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Tra cứu theo mã ({filteredTickerGroups.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('loan-ledger')}
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewTab === 'loan-ledger'
                      ? 'apple-segment-active'
                      : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                  }`}
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  Sổ món vay &amp; Đáo hạn ({allLoanLedgerItems.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-72 sm:flex-none">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      viewTab === 'clients'
                        ? 'Tìm tên, số TK, SĐT, email hoặc mã CK...'
                        : viewTab === 'by-ticker'
                          ? 'Nhập mã CK / CW / TP / ETF (VD: STB, CHPG...)...'
                          : 'Tìm khách hàng, số TK hoặc mã món vay #...'
                    }
                    className="apple-input min-h-[38px] w-full rounded-xl py-1.5 pr-8 pl-9 text-xs"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-[#8E8E93] hover:bg-white/[0.1] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {viewTab === 'clients' && (
                  <select
                    aria-label="Sắp xếp danh sách khách hàng"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as ClientSort)}
                    className="apple-input min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="priority">Sắp xếp: Ưu tiên hỗ trợ</option>
                    <option value="nav_desc">Sắp xếp: NAV cổ phiếu lớn nhất</option>
                    <option value="cash_desc">Sắp xếp: Tiền mặt / Sức mua lớn nhất</option>
                    <option value="margin_desc">Sắp xếp: Dư nợ Margin lớn nhất</option>
                    <option value="holdings_desc">Sắp xếp: Nhiều mã nhất</option>
                    <option value="volume_desc">Sắp xếp: Khối lượng lớn nhất</option>
                    <option value="name_asc">Sắp xếp: Tên A → Z</option>
                  </select>
                )}

                {viewTab !== 'loan-ledger' && (
                  <button
                    type="button"
                    onClick={() => setHideOddLots((v) => !v)}
                    aria-pressed={hideOddLots}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      hideOddLots
                        ? 'apple-btn-primary'
                        : 'apple-btn-secondary'
                    }`}
                  >
                    {hideOddLots
                      ? 'Đang ẩn lô lẻ (<100 cp)'
                      : `Ẩn lô lẻ (${oddLotTotalEntries})`}
                  </button>
                )}
              </div>
            </div>

            {viewTab === 'clients' ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.08] pt-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'all' as const, label: 'Tất cả', show: true },
                      {
                        key: 'call_margin' as const,
                        label: `Call Margin / TL thấp (${kpis.callMarginClients})`,
                        show: kpis.marginClients > 0 || kpis.callMarginClients > 0,
                      },
                      {
                        key: 'margin_due' as const,
                        label: `Sắp đáo hạn (${kpis.dueSoonMarginClients})`,
                        show: kpis.marginClients > 0,
                      },
                      {
                        key: 'urgent' as const,
                        label: `Cần hỗ trợ (${kpis.urgentClients})`,
                        show: true,
                      },
                      {
                        key: 'matched' as const,
                        label: `Trùng KN (${kpis.matchedClients})`,
                        show: true,
                      },
                      {
                        key: 'has_cash' as const,
                        label: `Sẵn tiền mặt (${kpis.fundedCashClients})`,
                        show: kpis.fundedCashClients > 0,
                      },
                      {
                        key: 'recent_delta' as const,
                        label: `Vừa biến động (${kpis.recentDeltaClients})`,
                        show: kpis.recentDeltaClients > 0,
                      },
                      {
                        key: 'margin' as const,
                        label: `Đang vay Margin (${kpis.marginClients})`,
                        show: kpis.marginClients > 0,
                      },
                      {
                        key: 'vip' as const,
                        label: `VIP / Margin (${kpis.vipCount})`,
                        show: kpis.vipCount > 0,
                      },
                      {
                        key: 'new_open' as const,
                        label: `Mở mới (${kpis.newOpenClients})`,
                        show: kpis.newOpenClients > 0,
                      },
                      {
                        key: 'dormant_stocks' as const,
                        label: `Ngủ đông còn CP (${kpis.dormantWithStocksClients})`,
                        show: kpis.dormantWithStocksClients > 0,
                      },
                    ]
                  )
                    .filter((f) => f.show)
                    .map((f) => {
                      const isDangerKey =
                        f.key === 'margin_due' || f.key === 'call_margin';
                      const dangerActiveCount =
                        f.key === 'call_margin'
                          ? kpis.callMarginClients
                          : kpis.dueSoonMarginClients;
                      return (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setClientFilter(f.key)}
                          className={`min-h-[32px] rounded-full px-3.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                            clientFilter === f.key
                              ? isDangerKey
                                ? 'bg-[#FF3B30] text-white'
                                : 'bg-[#007AFF] text-white'
                              : isDangerKey && dangerActiveCount > 0
                                ? 'border border-[#FF453A]/35 bg-[#FF453A]/14 text-[#FF453A] hover:bg-[#FF453A]/22'
                                : 'bg-white/[0.08] text-[#A1A1A6] hover:bg-white/[0.14] hover:text-[#F5F5F7]'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                </div>

                {selectedIds.size > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-[#0A84FF]">
                      Đã chọn {selectedIds.size} khách
                    </span>
                    {confirmBulkDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleExecuteBulkDelete()}
                          className="min-h-[32px] rounded-full bg-[#FF3B30] px-3.5 py-1 font-bold text-white hover:bg-[#FF453A]"
                        >
                          Xác nhận xóa ({selectedIds.size})
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmBulkDelete(false)}
                          className="apple-btn-secondary min-h-[32px] rounded-full px-3 py-1 font-semibold"
                        >
                          Hủy
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmBulkDelete(true)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-[#FF453A]/30 bg-[#FF453A]/14 px-3.5 py-1 font-semibold text-[#FF453A] hover:bg-[#FF453A]/22"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa đã chọn
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : viewTab === 'by-ticker' ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'ALL' as const, label: 'Tất cả loại CK' },
                      { key: 'STOCK' as const, label: 'Cổ phiếu (CP)' },
                      { key: 'CW' as const, label: 'Chứng quyền (CW)' },
                      { key: 'BOND' as const, label: 'Trái phiếu (TP)' },
                      { key: 'ETF' as const, label: 'Chứng chỉ quỹ ETF' },
                    ]
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setInstrumentFilter(item.key)}
                      className={`min-h-[30px] rounded-full px-3 py-1 font-semibold whitespace-nowrap transition-colors ${
                        instrumentFilter === item.key
                          ? 'bg-[#007AFF] text-white'
                          : 'bg-white/[0.08] text-[#A1A1A6] hover:bg-white/[0.14] hover:text-[#F5F5F7]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setOnlyRecommendedTickers((v) => !v)}
                  className={`min-h-[32px] rounded-full px-3.5 py-1 font-semibold whitespace-nowrap transition-colors ${
                    onlyRecommendedTickers
                      ? 'bg-[#007AFF] text-white'
                      : 'bg-white/[0.08] text-[#A1A1A6] hover:bg-white/[0.14] hover:text-[#F5F5F7]'
                  }`}
                >
                  Chỉ hiện mã trùng khuyến nghị
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      {
                        key: 'all' as const,
                        label: `Tất cả món vay (${loanLedgerCounts.all})`,
                        danger: false,
                      },
                      {
                        key: 'overdue' as const,
                        label: `Đã quá hạn (${loanLedgerCounts.overdue})`,
                        danger: loanLedgerCounts.overdue > 0,
                      },
                      {
                        key: 'due_7d' as const,
                        label: `Sắp đáo hạn ≤ 7 ngày (${loanLedgerCounts.due7d})`,
                        danger: loanLedgerCounts.due7d > 0,
                      },
                      {
                        key: 'due_30d' as const,
                        label: `Đến hạn 8–30 ngày (${loanLedgerCounts.due30d})`,
                        danger: false,
                      },
                      {
                        key: 'high_renewal' as const,
                        label: `Gia hạn ≥ 2 lần (${loanLedgerCounts.highRenewal})`,
                        danger: false,
                      },
                    ]
                  ).map((lf) => (
                    <button
                      key={lf.key}
                      type="button"
                      onClick={() => setLoanLedgerFilter(lf.key)}
                      className={`min-h-[30px] rounded-full px-3.5 py-1 font-semibold whitespace-nowrap transition-colors ${
                        loanLedgerFilter === lf.key
                          ? lf.danger
                            ? 'bg-[#FF3B30] text-white'
                            : 'bg-[#007AFF] text-white'
                          : lf.danger
                            ? 'border border-[#FF453A]/35 bg-[#FF453A]/14 text-[#FF453A] hover:bg-[#FF453A]/22'
                            : 'bg-white/[0.08] text-[#A1A1A6] hover:bg-white/[0.14] hover:text-[#F5F5F7]'
                      }`}
                    >
                      {lf.label}
                    </button>
                  ))}
                </div>
                <span className="text-[#8E8E93]">
                  Tự động đếm ngược theo múi giờ Việt Nam (UTC+7)
                </span>
              </div>
            )}
          </section>

          {/* MAIN WORKSPACE */}
          {viewTab === 'clients' ? (
            filteredClients.length === 0 ? (
              <section className="apple-card rounded-[22px] px-6 py-12 text-center">
                <p className="text-sm font-medium text-[#A1A1A6]">
                  Không tìm thấy khách hàng nào khớp điều kiện lọc hiện tại.
                </p>
                {(searchQuery || clientFilter !== 'all' || activeTickerFilter || hideOddLots) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setClientFilter('all');
                      setActiveTickerFilter(null);
                      setHideOddLots(false);
                    }}
                    className="mt-3 text-xs font-semibold text-[#0A84FF] hover:underline"
                  >
                    Đặt lại tất cả bộ lọc
                  </button>
                )}
              </section>
            ) : (
              <div className="grid items-start gap-5 xl:grid-cols-12">
                {/* LEFT COLUMN: Scannable Client Roster */}
                <section className="apple-card flex flex-col overflow-hidden rounded-[22px] xl:col-span-5 xl:h-[calc(100vh-6.5rem)]">
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#2C2C2E]/65 px-4 py-3 text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#F5F5F7]">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả khách hàng đang lọc"
                        checked={
                          filteredClients.length > 0 &&
                          filteredClients.every((c) => selectedIds.has(c.id))
                        }
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-white/25 bg-[#1C1C1E] text-[#0A84FF] accent-[#0A84FF]"
                      />
                      <span>Danh sách ({filteredClients.length} khách)</span>
                    </label>
                    <span className="text-[11px] text-[#8E8E93]">
                      Nhấn chọn để xem danh mục
                    </span>
                  </div>

                  <div className="fin-scrollbar min-h-0 flex-1 divide-y divide-white/[0.06] xl:overflow-y-auto xl:overscroll-contain">
                    {visibleRosterClients.map((client) => {
                      const meta = clientMetaMap.get(client.id);
                      const visibleHoldings = meta?.visibleHoldings ?? client.holdings;
                      const matched = meta?.matched ?? [];
                      const navVnd = meta?.navEstimate.totalStockNavVnd ?? 0;
                      const ratioPct = meta?.effectiveRatioPct ?? null;
                      const ratioTone = meta?.ratioTone ?? 'neutral';
                      const isActive = activeDesktopClientId === client.id;
                      const isCopied = copiedId === `client-${client.id}`;
                      const initials = getClientInitials(client.fullName);
                      const formattedPhone = formatPhoneVi(client.phone);
                      const previewTickers = visibleHoldings.slice(0, 4);
                      const extraCount = Math.max(
                        0,
                        visibleHoldings.length - previewTickers.length
                      );

                      const avatarCls = getDarkTierAvatarClass(client.tier);

                      return (
                        <div
                          key={client.id}
                          className={`transition-colors ${
                            isActive
                              ? 'xl:bg-[#0A84FF]/14 xl:ring-1 xl:ring-inset xl:ring-[#0A84FF]/35'
                              : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="flex items-start gap-3 px-4 py-3.5">
                            <input
                              type="checkbox"
                              aria-label={`Chọn ${client.fullName}`}
                              checked={selectedIds.has(client.id)}
                              onChange={() => toggleSelectOne(client.id)}
                              className="mt-2.5 h-4 w-4 shrink-0 rounded border-white/25 bg-[#1C1C1E] text-[#0A84FF] accent-[#0A84FF]"
                            />

                            <button
                              type="button"
                              onClick={() => {
                                setActiveDesktopClientId(client.id);
                                if (window.innerWidth < 1280) {
                                  setDrawerClientId(client.id);
                                }
                              }}
                              className="group flex min-w-0 flex-1 items-start gap-3 text-left"
                            >
                              <div
                                aria-hidden="true"
                                className={`font-display mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold tracking-tight transition-colors ${avatarCls}`}
                              >
                                {initials}
                              </div>

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div
                                      className={`truncate text-sm font-bold transition-colors ${
                                        isActive
                                          ? 'text-[#0A84FF]'
                                          : 'text-[#F5F5F7] group-hover:text-white'
                                      }`}
                                    >
                                      {client.fullName}
                                    </div>
                                    <div className="font-mono-num truncate text-xs text-[#8E8E93]">
                                      <span className="font-medium text-[#A1A1A6]">
                                        {client.accountNumber}
                                      </span>
                                      <span> · {CLIENT_TIER_LABELS[client.tier]}</span>
                                      {formattedPhone ? (
                                        <span> · {formattedPhone}</span>
                                      ) : client.lastContactedAt ? (
                                        <span> · LH {formatShortDate(client.lastContactedAt)}</span>
                                      ) : null}
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1 text-right">
                                    <div>
                                      <div className="font-mono-num text-xs font-bold text-[#F5F5F7]">
                                        {navVnd > 0
                                          ? formatVndCompact(navVnd)
                                          : `${visibleHoldings.length} mã`}
                                      </div>
                                      <div
                                        className={`text-[11px] font-semibold ${
                                          meta?.isCallOrLow
                                            ? 'text-[#FF453A]'
                                            : client.supportStatus === 'NEEDS_SUPPORT'
                                              ? 'text-[#FF453A]'
                                              : client.supportStatus === 'CONTACTED'
                                                ? 'text-[#30D158]'
                                                : matched.length > 0
                                                  ? 'text-[#0A84FF]'
                                                  : 'text-[#8E8E93]'
                                        }`}
                                      >
                                        {meta?.isCallOrLow
                                          ? 'Call Margin'
                                          : client.supportStatus === 'NEEDS_SUPPORT'
                                            ? 'Cần hỗ trợ'
                                            : matched.length > 0
                                              ? `${matched.length} trùng KN`
                                              : navVnd > 0
                                                ? `${visibleHoldings.length} mã`
                                                : CLIENT_SUPPORT_LABELS[client.supportStatus]}
                                      </div>
                                    </div>
                                    <ChevronRight
                                      className={`h-4 w-4 shrink-0 transition-transform ${
                                        isActive
                                          ? 'text-[#0A84FF] translate-x-0.5'
                                          : 'text-[#636366] group-hover:text-[#A1A1A6]'
                                      }`}
                                    />
                                  </div>
                                </div>

                                {/* Ticker Chips + Idle Cash + Instrument Type + Recent Import Delta */}
                                {(previewTickers.length > 0 ||
                                  client.cashBalanceMillion > 0 ||
                                  meta?.hasDelta) && (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    {client.cashBalanceMillion > 0 && (
                                      <span className="font-mono-num inline-flex items-center rounded-md border border-[#30D158]/35 bg-[#30D158]/14 px-2 py-0.5 text-[11px] font-semibold text-[#30D158] whitespace-nowrap">
                                        Tiền: {formatCashMillion(client.cashBalanceMillion)}
                                      </span>
                                    )}
                                    {previewTickers.map((h) => {
                                      const rec = recByTicker.get(h.ticker);
                                      const isOdd = h.quantity < ODD_LOT_THRESHOLD;
                                      const inst = classifySecurityTicker(h.ticker);
                                      const chipCls = rec
                                        ? rec.status === 'STOP_LOSS'
                                          ? 'border-[#FF453A]/35 bg-[#FF453A]/16 text-[#FF453A]'
                                          : rec.status === 'TARGET_HIT'
                                            ? 'border-[#30D158]/35 bg-[#30D158]/16 text-[#30D158]'
                                            : 'border-[#0A84FF]/35 bg-[#0A84FF]/16 text-[#409CFF]'
                                        : isOdd
                                          ? 'border-white/[0.06] bg-white/[0.04] text-[#8E8E93]'
                                          : 'border-white/[0.1] bg-white/[0.08] text-[#F5F5F7]';
                                      return (
                                        <span
                                          key={h.ticker}
                                          className={`font-mono-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-tight whitespace-nowrap ${chipCls}`}
                                        >
                                          {h.ticker}
                                          {inst !== 'STOCK' && (
                                            <span className="text-[9px] font-normal opacity-80">
                                              {SECURITY_INSTRUMENT_SHORT_LABELS[inst]}
                                            </span>
                                          )}
                                        </span>
                                      );
                                    })}
                                    {extraCount > 0 && (
                                      <span className="font-mono-num inline-flex items-center rounded-md border border-[#0A84FF]/30 bg-[#0A84FF]/14 px-2 py-0.5 text-[11px] font-semibold text-[#409CFF] whitespace-nowrap">
                                        +{extraCount}
                                      </span>
                                    )}
                                    {meta?.hasDelta && client.lastImportDelta && (
                                      <span
                                        title="Biến động ở lần Import gần nhất"
                                        className="inline-flex items-center gap-0.5 rounded-md border border-[#BF5AF2]/35 bg-[#BF5AF2]/14 px-1.5 py-0.5 text-[10px] font-semibold text-[#DA8FFF] whitespace-nowrap"
                                      >
                                        <Sparkles className="h-2.5 w-2.5" />
                                        {client.lastImportDelta.isNewClient
                                          ? 'Mới'
                                          : client.lastImportDelta.addedTickers.length > 0
                                            ? `+${client.lastImportDelta.addedTickers[0]}`
                                            : client.lastImportDelta.removedTickers.length > 0
                                              ? `-${client.lastImportDelta.removedTickers[0]}`
                                              : 'Biến động'}
                                      </span>
                                    )}
                                  </div>
                                )}

                                {/* Margin Debt, Call Margin Add-Cash & Color-Coded Ratio Strip */}
                                {meta &&
                                  (meta.marginSummary.totalCurrentDebt > 0 ||
                                    meta.isCallOrLow) && (
                                    <div
                                      title={`Dư nợ Margin hiện tại: ${formatVndFull(meta.marginSummary.totalCurrentDebt)}`}
                                      className="font-mono-num flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/[0.06] pt-1.5 text-xs text-[#A1A1A6]"
                                    >
                                      {meta.marginSummary.totalCurrentDebt > 0 && (
                                        <span className="whitespace-nowrap">
                                          Dư nợ:{' '}
                                          <strong
                                            className={
                                              meta.marginSummary.hasOverdue
                                                ? 'text-[#FF453A]'
                                                : meta.marginSummary.hasMaturingSoon
                                                  ? 'text-[#FF9F0A]'
                                                  : 'text-[#409CFF]'
                                            }
                                          >
                                            {formatVndReadable(
                                              meta.marginSummary.totalCurrentDebt
                                            )}
                                          </strong>
                                        </span>
                                      )}
                                      {ratioPct !== null && (
                                        <span
                                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                                            ratioTone === 'danger'
                                              ? 'bg-[#FF453A]/20 text-[#FF453A]'
                                              : ratioTone === 'warning'
                                                ? 'bg-[#FF9F0A]/20 text-[#FF9F0A]'
                                                : 'bg-[#30D158]/16 text-[#30D158]'
                                          }`}
                                        >
                                          TL {formatPercentVi(ratioPct)}
                                        </span>
                                      )}
                                      {(client.marginRisk?.addCashRequired ?? 0) > 0 && (
                                        <span className="font-bold text-[#FF6961] whitespace-nowrap">
                                          Nộp +{formatVndCompact(client.marginRisk!.addCashRequired)}
                                        </span>
                                      )}
                                      {meta.marginSummary.minDaysRemaining !== null &&
                                        (() => {
                                          const urgency = getMaturityUrgency(
                                            meta.marginSummary.minDaysRemaining
                                          );
                                          const badgeCls =
                                            urgency === 'danger'
                                              ? 'border-[#FF453A]/40 bg-[#FF453A]/16 text-[#FF453A]'
                                              : urgency === 'warning'
                                                ? 'border-[#FF9F0A]/40 bg-[#FF9F0A]/16 text-[#FF9F0A]'
                                                : 'border-white/[0.1] bg-white/[0.08] text-[#A1A1A6]';
                                          return (
                                            <span
                                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${badgeCls}`}
                                            >
                                              {formatMaturityCountdownLabel(
                                                meta.marginSummary.minDaysRemaining
                                              )}
                                            </span>
                                          );
                                        })()}
                                    </div>
                                  )}
                              </div>
                            </button>
                          </div>

                          {/* Mobile/Tablet Quick Care Row (< xl) */}
                          <div className="flex items-center gap-2 border-t border-white/[0.06] px-4 py-2.5 xl:hidden">
                            <button
                              type="button"
                              onClick={() => setDrawerClientId(client.id)}
                              className="apple-btn-tinted inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold"
                            >
                              Xem {visibleHoldings.length} mã
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void copyToClipboard(
                                  generateClientCareMessage(client, recByTicker, hideOddLots),
                                  `client-${client.id}`,
                                  `Đã chép tin Zalo cho ${client.fullName}.`
                                )
                              }
                              className="apple-btn-secondary inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold"
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5 text-[#30D158]" />
                              ) : (
                                <MessageSquare className="h-3.5 w-3.5" />
                              )}
                              {isCopied ? 'Đã chép' : 'Chép tin'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === client.id}
                              onClick={() => void handleMarkContacted(client)}
                              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#30D158]/30 bg-[#30D158]/16 px-2.5 py-1 text-xs font-semibold text-[#30D158] disabled:opacity-50"
                            >
                              <CheckCheck className="h-3.5 w-3.5" />
                              Đã hỗ trợ
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {visibleLimit < filteredClients.length && (
                      <div ref={rosterSentinelRef} className="p-3.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleLimit((prev) =>
                              Math.min(filteredClients.length, prev + 60)
                            )
                          }
                          className="apple-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
                        >
                          Hiện thêm khách hàng ({visibleRosterClients.length} /{' '}
                          {filteredClients.length})
                        </button>
                      </div>
                    )}
                  </div>
                </section>

                {/* RIGHT COLUMN: Live Sticky Portfolio Inspector on Desktop (xl+) */}
                <section className="apple-card hidden overflow-hidden rounded-[22px] xl:sticky xl:top-20 xl:col-span-7 xl:flex xl:h-[calc(100vh-6.5rem)] xl:flex-col">
                  {activeDesktopClient ? (
                    <ClientPortfolioInspector
                      client={activeDesktopClient}
                      recByTicker={recByTicker}
                      quoteVndByTicker={quoteVndByTicker}
                      defaultHideOddLots={hideOddLots}
                      onExpand={() => setDrawerClientId(activeDesktopClient.id)}
                      onEdit={(c) => {
                        setEditingClient(c);
                        setFormOpen(true);
                      }}
                      onDelete={handleDeleteOne}
                      onSelectRecommendation={onSelectRecommendation}
                      onOpenMarginAccount={onOpenMarginAccount}
                      onQuickSupportUpdate={onQuickSupportUpdate}
                      onNotify={onNotify}
                    />
                  ) : (
                    <div className="flex min-h-[360px] flex-1 flex-col items-center justify-center p-8 text-center text-sm text-[#8E8E93]">
                      Chọn một khách hàng ở cột bên trái để xem chi tiết danh mục cổ phiếu đang nắm giữ.
                    </div>
                  )}
                </section>
              </div>
            )
          ) : viewTab === 'by-ticker' ? (
            /* VIEW 2: REVERSE LOOKUP BY TICKER */
            filteredTickerGroups.length === 0 ? (
              <section className="apple-card rounded-[22px] px-6 py-12 text-center text-sm text-[#8E8E93]">
                Không tìm thấy mã chứng khoán nào khớp bộ lọc hiện tại.
              </section>
            ) : (
              <div className="space-y-4">
                {filteredTickerGroups.map((group) => {
                  const rec = group.matchedRecommendation;
                  const instKind =
                    group.instrumentKind ?? classifySecurityTicker(group.ticker);
                  const livePriceVnd =
                    quoteVndByTicker[group.ticker] ??
                    (rec ? Math.round(rec.currentPrice * 1000) : 0);
                  const groupMarketValVnd =
                    livePriceVnd > 0 ? Math.round(group.totalShares * livePriceVnd) : 0;
                  const copiedAlert = copiedId === `alert-${group.ticker}`;
                  const copiedList = copiedId === `list-${group.ticker}`;

                  return (
                    <section
                      key={group.ticker}
                      className="apple-card overflow-hidden rounded-[22px]"
                    >
                      <div className="flex flex-col gap-3 border-b border-white/[0.08] bg-[#2C2C2E]/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="font-mono-num text-xl font-bold tracking-tight text-[#F5F5F7]">
                              {group.ticker}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                instKind === 'CW'
                                  ? 'bg-[#BF5AF2]/20 text-[#DA8FFF]'
                                  : instKind === 'BOND'
                                    ? 'bg-[#FF9F0A]/20 text-[#FF9F0A]'
                                    : instKind === 'ETF'
                                      ? 'bg-[#64D2FF]/20 text-[#64D2FF]'
                                      : 'bg-white/[0.08] text-[#A1A1A6]'
                              }`}
                            >
                              {SECURITY_INSTRUMENT_SHORT_LABELS[instKind]}
                            </span>
                            <span className="text-xs text-[#A1A1A6]">
                              <strong className="font-mono-num text-[#F5F5F7]">
                                {group.holdersCount}
                              </strong>{' '}
                              tài khoản nắm · Tổng{' '}
                              <strong className="font-mono-num text-[#409CFF]">
                                {group.totalShares.toLocaleString('vi-VN')}
                              </strong>{' '}
                              cp
                              {groupMarketValVnd > 0 && (
                                <>
                                  {' '}
                                  · Giá trị TT{' '}
                                  <strong className="font-mono-num text-[#30D158]">
                                    ≈ {formatVndCompact(groupMarketValVnd)}
                                  </strong>{' '}
                                  ({livePriceVnd.toLocaleString('vi-VN')} ₫)
                                </>
                              )}
                            </span>
                          </div>

                          {rec && (
                            <button
                              type="button"
                              onClick={() => onSelectRecommendation(rec)}
                              className={`text-xs font-semibold hover:underline ${
                                rec.status === 'STOP_LOSS'
                                  ? 'text-[#FF453A]'
                                  : rec.status === 'TARGET_HIT'
                                    ? 'text-[#30D158]'
                                    : 'text-[#0A84FF]'
                              }`}
                            >
                              Khuyến nghị Hoàng Dự ({rec.action}) ·{' '}
                              {rec.status === 'OPEN'
                                ? `Đang mở · HT ${rec.currentPrice.toFixed(2)} / MT ${rec.targetPrice.toFixed(2)} / CL ${rec.stopLossPrice.toFixed(2)}`
                                : rec.status === 'TARGET_HIT'
                                  ? 'Đã đạt mục tiêu chốt lời'
                                  : 'Đã chạm ngưỡng cắt lỗ'}
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void copyToClipboard(
                                generateTickerAlertMessage(
                                  group.ticker,
                                  rec,
                                  group.holdersCount
                                ),
                                `alert-${group.ticker}`,
                                `Đã chép mẫu tin nhắn cập nhật mã ${group.ticker}.`
                              )
                            }
                            className="apple-btn-tinted inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                          >
                            {copiedAlert ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <MessageSquare className="h-3.5 w-3.5" />
                            )}
                            {copiedAlert ? 'Đã chép tin' : `Chép tin báo ${group.ticker}`}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const text = [
                                `Danh sách khách nắm ${group.ticker} (${group.holdersCount} TK · ${group.totalShares.toLocaleString('vi-VN')} cp):`,
                                ...group.holders.map(
                                  (h, i) =>
                                    `${i + 1}. ${h.client.fullName} | ${h.client.accountNumber} | ${h.quantity.toLocaleString('vi-VN')} cp${h.client.phone ? ` | ${h.client.phone}` : ''}`
                                ),
                              ].join('\n');
                              void copyToClipboard(
                                text,
                                `list-${group.ticker}`,
                                `Đã chép danh sách ${group.holdersCount} khách nắm ${group.ticker}.`
                              );
                            }}
                            className="apple-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                          >
                            {copiedList ? (
                              <Check className="h-3.5 w-3.5 text-[#30D158]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedList ? 'Đã chép DS' : 'Chép DS khách'}
                          </button>
                        </div>
                      </div>

                      {/* Holders Grid */}
                      <div className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-3 sm:p-5">
                        {group.holders.map((holder) => {
                          const sharePct = computeHoldingVolumeSharePct(
                            holder.quantity,
                            group.totalShares
                          );
                          const initials = getClientInitials(holder.client.fullName);

                          return (
                            <button
                              key={`${group.ticker}-${holder.client.id}`}
                              type="button"
                              onClick={() => setDrawerClientId(holder.client.id)}
                              className="group apple-well space-y-2 rounded-2xl px-3.5 py-3 text-left transition-all hover:border-[#0A84FF]/45 hover:bg-[#343438]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <div
                                    aria-hidden="true"
                                    className={`font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${getDarkTierAvatarClass(
                                      holder.client.tier
                                    )}`}
                                  >
                                    {initials}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1 truncate text-xs font-bold text-[#F5F5F7] group-hover:text-white">
                                      <span className="truncate">{holder.client.fullName}</span>
                                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#8E8E93] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0A84FF]" />
                                    </div>
                                    <div className="font-mono-num truncate text-[11px] text-[#8E8E93]">
                                      {holder.client.accountNumber} · {holder.client.holdings.length} mã
                                    </div>
                                  </div>
                                </div>

                                <div className="shrink-0 text-right">
                                  <div className="font-mono-num text-xs font-bold text-[#409CFF]">
                                    {holder.quantity.toLocaleString('vi-VN')} cp
                                  </div>
                                  <div className="font-mono-num text-[11px] text-[#8E8E93]">
                                    {sharePct.toFixed(0)}% nhóm
                                  </div>
                                </div>
                              </div>

                              <div
                                aria-hidden="true"
                                className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
                              >
                                <div
                                  className="h-full rounded-full bg-[#0A84FF]"
                                  style={{ width: `${Math.max(sharePct, 4)}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )
          ) : (
            /* VIEW 3: SỔ MÓN VAY & LỊCH ĐÁO HẠN MARGIN (Upgrade #2) */
            filteredLoanLedger.length === 0 ? (
              <section className="apple-card rounded-[22px] px-6 py-12 text-center text-sm text-[#8E8E93]">
                Không có món vay Margin nào khớp điều kiện lọc hiện tại.
              </section>
            ) : (
              <section className="apple-card overflow-hidden rounded-[22px]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#2C2C2E]/65 px-5 py-3.5 text-xs">
                  <span className="font-semibold text-[#F5F5F7]">
                    Sổ chi tiết {filteredLoanLedger.length} món vay Margin đang dư nợ (sắp xếp theo mức độ khẩn cấp đáo hạn)
                  </span>
                  <span className="font-mono-num text-[#409CFF]">
                    Tổng dư nợ đang lọc:{' '}
                    <strong>
                      {formatVndReadable(
                        filteredLoanLedger.reduce((s, i) => s + i.loan.currentDebt, 0)
                      )}
                    </strong>
                  </span>
                </div>

                <div className="fin-scrollbar overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/[0.08] bg-[#1C1C1E] text-[#A1A1A6]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Khách hàng &amp; TK</th>
                        <th className="px-4 py-3 font-semibold">Món vay &amp; Kỳ hạn</th>
                        <th className="px-4 py-3 font-semibold">Đếm ngược &amp; Gia hạn</th>
                        <th className="px-4 py-3 text-right font-semibold">Dư nợ còn lại</th>
                        <th className="px-4 py-3 text-right font-semibold">Lãi tạm tính</th>
                        <th className="px-4 py-3 text-right font-semibold">TL Ký quỹ</th>
                        <th className="px-4 py-3 text-right font-semibold">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredLoanLedger.map((item) => {
                        const tone = getMarginRatioTone(item.ratioPct);
                        const zalo = buildZaloUrl(item.client.phone);
                        const copyKey = `ledger-${item.key}`;
                        const isCopied = copiedId === copyKey;
                        const countdownBadge =
                          item.urgency === 'overdue'
                            ? 'bg-[#FF3B30] text-white'
                            : item.urgency === 'due_7d'
                              ? 'bg-[#FF453A]/20 text-[#FF6961] border border-[#FF453A]/40'
                              : item.urgency === 'due_30d'
                                ? 'bg-[#FF9F0A]/20 text-[#FF9F0A]'
                                : 'bg-white/[0.08] text-[#A1A1A6]';

                        return (
                          <tr
                            key={item.key}
                            className="transition-colors hover:bg-white/[0.04]"
                          >
                            <td className="px-4 py-3 align-top">
                              <button
                                type="button"
                                onClick={() => setDrawerClientId(item.client.id)}
                                className="text-left group"
                              >
                                <div className="font-bold text-[#F5F5F7] group-hover:text-[#0A84FF]">
                                  {item.client.fullName}
                                </div>
                                <div className="font-mono-num mt-0.5 text-[11px] text-[#8E8E93]">
                                  {item.client.accountNumber}
                                  {item.client.phone
                                    ? ` · ${formatPhoneVi(item.client.phone)}`
                                    : ''}
                                </div>
                              </button>
                            </td>

                            <td className="px-4 py-3 align-top">
                              <div className="font-semibold text-[#F5F5F7]">
                                {item.label}
                              </div>
                              <div className="font-mono-num mt-0.5 text-[11px] text-[#8E8E93]">
                                {item.loan.disbursementDate || '—'} →{' '}
                                <span className="text-[#F5F5F7]">
                                  {item.loan.maturityDate || '—'}
                                </span>
                              </div>
                            </td>

                            <td className="px-4 py-3 align-top whitespace-nowrap">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {item.effectiveDaysRemaining !== null ? (
                                  <span
                                    className={`font-mono-num inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${countdownBadge}`}
                                  >
                                    {formatMaturityCountdownLabel(
                                      item.effectiveDaysRemaining
                                    )}
                                  </span>
                                ) : (
                                  <span className="text-[#8E8E93]">Không kỳ hạn</span>
                                )}
                                {item.loan.renewalCount > 0 && (
                                  <span
                                    className={`font-mono-num inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      item.isHighRenewal
                                        ? 'bg-[#FF9F0A]/22 text-[#FF9F0A]'
                                        : 'bg-white/[0.08] text-[#A1A1A6]'
                                    }`}
                                  >
                                    GH {item.loan.renewalCount} lần
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="font-mono-num px-4 py-3 text-right align-top whitespace-nowrap">
                              <div className="font-bold text-[#409CFF]">
                                {formatVndFull(item.loan.currentDebt)}
                              </div>
                              {item.loan.originalDebt > item.loan.currentDebt && (
                                <div className="mt-0.5 text-[10px] text-[#8E8E93]">
                                  Gốc: {formatVndCompact(item.loan.originalDebt)}
                                </div>
                              )}
                            </td>

                            <td className="font-mono-num px-4 py-3 text-right align-top whitespace-nowrap text-[#F5F5F7]">
                              {formatVndFull(item.loan.currentDueInterest)}
                            </td>

                            <td className="font-mono-num px-4 py-3 text-right align-top whitespace-nowrap">
                              {item.ratioPct !== null ? (
                                <span
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    tone === 'danger'
                                      ? 'bg-[#FF453A]/20 text-[#FF453A]'
                                      : tone === 'warning'
                                        ? 'bg-[#FF9F0A]/20 text-[#FF9F0A]'
                                        : 'bg-[#30D158]/16 text-[#30D158]'
                                  }`}
                                >
                                  {formatPercentVi(item.ratioPct)}
                                </span>
                              ) : (
                                <span className="text-[#8E8E93]">—</span>
                              )}
                            </td>

                            <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyToClipboard(
                                      generateSingleLoanMaturityMessage(
                                        item.client,
                                        item.loan,
                                        item.effectiveDaysRemaining
                                      ),
                                      copyKey,
                                      `Đã chép tin nhắc đáo hạn cho ${item.client.fullName}.`
                                    )
                                  }
                                  className="apple-btn-tinted inline-flex min-h-[30px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                                >
                                  {isCopied ? (
                                    <Check className="h-3 w-3 text-[#30D158]" />
                                  ) : (
                                    <MessageSquare className="h-3 w-3" />
                                  )}
                                  {isCopied ? 'Đã chép' : 'Nhắc món'}
                                </button>
                                {zalo && (
                                  <a
                                    href={zalo}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="apple-btn-secondary inline-flex min-h-[30px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                                  >
                                    Zalo
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                                {onOpenMarginAccount && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenMarginAccount(item.client.accountNumber)
                                    }
                                    title="Mở tiểu khoản .10 trong Quản lý Ký quỹ"
                                    className="inline-flex min-h-[30px] items-center gap-0.5 rounded-full border border-[#30D158]/35 bg-[#30D158]/14 px-2.5 py-1 text-[11px] font-semibold text-[#30D158] hover:bg-[#30D158]/24"
                                  >
                                    Ký quỹ
                                    <ArrowUpRight className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )
          )}
        </>
      )}

      {/* Slide-over Drawer */}
      <ClientDetailDrawer
        client={drawerClient}
        recByTicker={recByTicker}
        quoteVndByTicker={quoteVndByTicker}
        defaultHideOddLots={hideOddLots}
        onClose={() => setDrawerClientId(null)}
        onEdit={(c) => {
          setEditingClient(c);
          setFormOpen(true);
        }}
        onDelete={handleDeleteOne}
        onSelectRecommendation={onSelectRecommendation}
        onOpenMarginAccount={onOpenMarginAccount}
        onQuickSupportUpdate={onQuickSupportUpdate}
        onNotify={onNotify}
      />

      {/* Modals */}
      <ClientImportModal
        isOpen={importOpen}
        existingClients={clients}
        existingMarginAccounts={existingMarginAccounts}
        marginSettings={marginSettings}
        onClose={() => setImportOpen(false)}
        onConfirmImport={onImportPlan}
      />

      <ClientFormModal
        isOpen={formOpen}
        initialData={editingClient}
        onClose={() => {
          setFormOpen(false);
          setEditingClient(null);
        }}
        onSubmit={onSaveClient}
      />
    </div>
  );
};
