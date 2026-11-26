import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCheck,
  ChevronRight,
  Copy,
  Download,
  Layers,
  MessageSquare,
  Plus,
  Search,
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
  Recommendation,
} from '../domain/types';
import {
  buildRecommendationByTickerMap,
  buildTickerHoldersGroups,
  CLIENT_SUPPORT_LABELS,
  CLIENT_TIER_LABELS,
  computeHoldingVolumeSharePct,
  formatHoldingsString,
  formatMaturityCountdownLabel,
  formatPercentVi,
  formatPhoneVi,
  formatVndFull,
  buildZaloUrl,
  formatVndReadable,
  generateClientCareMessage,
  generateTickerAlertMessage,
  getClientInitials,
  getClientMatchedRecommendations,
  getClientTierAvatarClass,
  getEffectiveLoanDaysRemaining,
  getMaturityUrgency,
  ODD_LOT_THRESHOLD,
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

type ViewTab = 'clients' | 'by-ticker';
export type ClientFilter = 'all' | 'matched' | 'urgent' | 'margin' | 'margin_due' | 'vip';
type ClientSort = 'priority' | 'margin_desc' | 'holdings_desc' | 'volume_desc' | 'name_asc';

function formatShortDate(iso: string): string {
  if (!iso) return 'Chưa LH';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

export const ClientPortfolioView: React.FC<ClientPortfolioViewProps> = ({
  clients,
  recommendations,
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
      const hasAlertRec = matched.some(
        (m) =>
          m.recommendation.status === 'STOP_LOSS' ||
          m.recommendation.status === 'TARGET_HIT'
      );
      const isUrgent =
        c.supportStatus === 'NEEDS_SUPPORT' ||
        hasAlertRec ||
        marginSummary.hasOverdue ||
        marginSummary.hasMaturingSoon;
      map.set(c.id, { visibleHoldings, totalShares, matched, marginSummary, isUrgent });
    }
    return map;
  }, [clients, recByTicker, hideOddLots, realtimeNow]);

  const kpis = useMemo(() => {
    let matchedClients = 0;
    let urgentClients = 0;
    let marginClients = 0;
    let dueSoonMarginClients = 0;
    let totalMarginDebt = 0;
    let totalMarginOriginalDebt = 0;
    let totalMarginCurrentInterest = 0;
    let totalMarginEstimatedInterest = 0;
    let vipCount = 0;
    for (const c of clients) {
      const meta = clientMetaMap.get(c.id);
      if (meta && meta.matched.length > 0) matchedClients++;
      if (meta?.isUrgent) urgentClients++;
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
      if (c.tier === 'VIP' || c.tier === 'MARGIN') vipCount++;
    }
    return {
      totalClients: clients.length,
      uniqueTickers: tickerGroups.length,
      matchedClients,
      urgentClients,
      marginClients,
      dueSoonMarginClients,
      totalMarginDebt,
      totalMarginOriginalDebt,
      totalMarginCurrentInterest,
      totalMarginEstimatedInterest,
      vipCount,
    };
  }, [clients, clientMetaMap, tickerGroups.length]);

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
      if (clientFilter === 'margin' && (meta?.marginSummary.loanCount ?? 0) === 0) {
        return false;
      }
      if (
        clientFilter === 'margin_due' &&
        !(meta?.marginSummary.hasOverdue || meta?.marginSummary.hasMaturingSoon)
      ) {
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
      if (sortBy === 'margin_desc') {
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
        const urgentDiff = Number(Boolean(mb?.isUrgent)) - Number(Boolean(ma?.isUrgent));
        if (urgentDiff !== 0) return urgentDiff;
        const matchDiff = (mb?.matched.length ?? 0) - (ma?.matched.length ?? 0);
        if (matchDiff !== 0) return matchDiff;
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

  const filteredTickerGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickerGroups.filter((g) => {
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
  }, [tickerGroups, onlyRecommendedTickers, activeTickerFilter, searchQuery]);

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
      <section className="vbse-card flex flex-col justify-between gap-4 rounded-2xl px-5 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center">
        <div className="min-w-0">
          <div className="text-[11px] font-bold tracking-wider text-[#004E8E] uppercase">
            Quản trị tài khoản · Danh mục cổ phiếu &amp; Hợp đồng vay Margin
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi nắm giữ theo từng tài khoản, đối chiếu khuyến nghị Hoàng Dự VBSE và nhắc đáo hạn Margin qua Zalo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="vbse-btn-primary inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Import Excel / Dán nhanh
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingClient(null);
              setFormOpen(true);
            }}
            className="vbse-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Thêm khách
          </button>
          {clients.length > 0 && (
            <button
              type="button"
              onClick={handleExportExcel}
              className="vbse-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Xuất Excel
            </button>
          )}
        </div>
      </section>

      {/* Portfolio-Wide Margin KPI Cards (when Margin loans exist) */}
      {kpis.marginClients > 0 && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => {
              setViewTab('clients');
              setClientFilter((prev) => (prev === 'margin' ? 'all' : 'margin'));
            }}
            className={`vbse-navy-banner flex min-h-[148px] flex-col justify-between rounded-2xl p-5 text-left text-white ${
              clientFilter === 'margin' ? 'ring-2 ring-offset-2 ring-[#004E8E]' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wider text-sky-200 uppercase">
                Dư nợ Margin hiện tại
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white">
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="font-mono-num whitespace-nowrap text-[30px] leading-tight font-extrabold tracking-tight">
                {formatAppleVndCompact(kpis.totalMarginDebt)}
              </div>
              <div className="font-mono-num mt-1 text-xs font-medium text-sky-100/85">
                {kpis.marginClients} / {kpis.totalClients} tài khoản đang vay
              </div>
            </div>
          </button>

          <div className="vbse-kpi-card vbse-kpi-card-emerald flex min-h-[148px] flex-col justify-between rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Lãi vay đến hạn
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="font-mono-num whitespace-nowrap text-[28px] leading-tight font-extrabold tracking-tight text-[#0F172A]">
                {formatAppleVndCompact(kpis.totalMarginCurrentInterest)}
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600"
                  style={{
                    width: `${Math.max(
                      interestProgressPct,
                      kpis.totalMarginCurrentInterest > 0 ? 4 : 0
                    )}%`,
                  }}
                />
              </div>
              <div className="font-mono-num mt-2 text-xs font-medium text-slate-500">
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
            className={`vbse-kpi-card ${
              kpis.dueSoonMarginClients > 0
                ? 'vbse-kpi-card-crimson border-rose-200/90 bg-gradient-to-b from-rose-50/45 to-white'
                : 'vbse-kpi-card-slate'
            } flex min-h-[148px] flex-col justify-between rounded-2xl p-5 ${
              clientFilter === 'margin_due' ? 'ring-2 ring-offset-2 ring-rose-600' : ''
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
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase hover:underline ${
                  kpis.dueSoonMarginClients > 0 ? 'text-rose-700' : 'text-slate-500'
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
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-slate-100 text-slate-600'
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
                  <div className="truncate text-base font-extrabold text-[#0F172A]">
                    {mostUrgentMarginClient.client.fullName}
                  </div>
                  <div className="font-mono-num text-xs font-semibold text-rose-700">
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
                      className="inline-flex min-h-[30px] items-center rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white hover:bg-rose-700 whitespace-nowrap"
                    >
                      Nhắc qua Zalo
                    </a>
                  ) : null;
                })()}
              </div>
            ) : (
              <div className="text-xs font-medium text-slate-500">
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
            className={`vbse-kpi-card vbse-kpi-card-navy flex min-h-[148px] flex-col justify-between rounded-2xl p-5 text-left ${
              clientFilter === 'matched' ? 'ring-2 ring-offset-2 ring-[#004E8E]' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Trùng khuyến nghị
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#004E8E]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="font-mono-num whitespace-nowrap text-[30px] leading-tight font-extrabold tracking-tight text-[#0B1F3A]">
                {kpis.matchedClients}
              </div>
              <div className="mt-1 text-xs font-medium text-slate-500">
                Tài khoản giữ mã Hoàng Dự khuyến nghị
              </div>
            </div>
          </button>
        </section>
      )}

      {/* 4 Clean White KPI Filter Cards */}
      <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setViewTab('clients');
            setClientFilter('all');
            setActiveTickerFilter(null);
          }}
          className={`vbse-card-interactive rounded-2xl p-4 text-left sm:p-5 ${
            viewTab === 'clients' && clientFilter === 'all' && !activeTickerFilter
              ? 'ring-2 ring-[#004E8E]/40'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#004E8E]">Tổng khách hàng</span>
            <Users className="h-4 w-4 text-[#004E8E]/70" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-extrabold text-[#0F172A] sm:text-3xl">
            {kpis.totalClients}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {kpis.vipCount > 0 ? `${kpis.vipCount} tài khoản VIP / Margin` : 'Quản lý theo số tài khoản'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setViewTab('by-ticker')}
          className={`vbse-card-interactive rounded-2xl p-4 text-left sm:p-5 ${
            viewTab === 'by-ticker' ? 'ring-2 ring-[#004E8E]/40' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-700">Mã khách đang nắm</span>
            <Layers className="h-4 w-4 text-emerald-700/70" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-extrabold text-[#0F172A] sm:text-3xl">
            {kpis.uniqueTickers}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {hideOddLots ? 'Đang lọc lô chẵn ≥ 100 cp' : `Gồm ${oddLotTotalEntries} vị thế lô lẻ`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('clients');
            setClientFilter((prev) => (prev === 'matched' ? 'all' : 'matched'));
          }}
          className={`vbse-card-interactive rounded-2xl p-4 text-left sm:p-5 ${
            clientFilter === 'matched' ? 'ring-2 ring-[#004E8E]/40' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#004E8E]">Trùng khuyến nghị</span>
            <TrendingUp className="h-4 w-4 text-[#004E8E]/70" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-extrabold text-[#0F172A] sm:text-3xl">
            {kpis.matchedClients}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Nhấn để lọc khách giữ mã KN
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('clients');
            setClientFilter((prev) => (prev === 'urgent' ? 'all' : 'urgent'));
          }}
          className={`rounded-2xl border border-rose-200/90 bg-rose-50/45 p-4 text-left transition-all hover:bg-rose-50 sm:p-5 ${
            clientFilter === 'urgent' ? 'ring-2 ring-rose-600/60' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-rose-700">Cần hỗ trợ ưu tiên</span>
            <AlertCircle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-extrabold text-rose-700 sm:text-3xl">
            {kpis.urgentClients}
          </div>
          <div className="mt-1 text-xs text-rose-700/80">
            Cần gấp, chạm ngưỡng hoặc sắp đáo hạn
          </div>
        </button>
      </section>

      {clients.length === 0 ? (
        <section className="vbse-card flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center">
          <div className="fin-icon-well mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-[#004E8E]">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#0F172A]">
            Chưa có danh sách khách hàng nào trong hệ thống
          </h2>
          <p className="mt-2 max-w-lg text-sm text-slate-600">
            Nhập trực tiếp bảng Excel đủ 20 cột (<span className="font-semibold text-slate-800">Hồ sơ KH · Cổ phiếu đang nắm · Hợp đồng vay Margin</span>) hoặc file 3 cột gọn và dán thẳng từ bảng tính.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="vbse-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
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
              className="vbse-btn-secondary inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold"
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
            <section className="vbse-card rounded-2xl p-5 sm:p-6">
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-baseline gap-2.5">
                  <h2 className="font-display text-base font-bold text-[#0F172A]">
                    Mã cổ phiếu khách hàng nắm nhiều nhất
                  </h2>
                  <span className="text-xs text-slate-500">
                    Nhấn vào một mã để lọc nhanh danh sách
                  </span>
                </div>

                {activeTickerFilter && (
                  <button
                    type="button"
                    onClick={() => setActiveTickerFilter(null)}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#004E8E] hover:bg-[#004E8E] hover:text-white whitespace-nowrap"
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
                      className={`rounded-xl border p-3.5 text-left transition-all ${
                        isActive
                          ? 'border-[#004E8E] bg-[#EFF6FF]/70 ring-1 ring-[#004E8E]'
                          : 'border-slate-200/80 bg-slate-50/60 hover:border-[#004E8E]/35 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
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

                      <div className="font-mono-num mt-1 text-base font-bold text-[#0F172A]">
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

                      <div
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80"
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
          <section className="vbse-card rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="vbse-segmented inline-flex self-start rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setViewTab('clients')}
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewTab === 'clients'
                      ? 'bg-white text-[#004E8E] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Danh sách khách hàng ({filteredClients.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('by-ticker')}
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewTab === 'by-ticker'
                      ? 'bg-white text-[#004E8E] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Tra cứu ngược theo mã ({filteredTickerGroups.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-72 sm:flex-none">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      viewTab === 'clients'
                        ? 'Tìm tên, số TK, SĐT, email hoặc mã CK...'
                        : 'Nhập mã cổ phiếu (VD: STB, VBH)...'
                    }
                    className="fin-input min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pr-8 pl-9 text-xs text-[#0F172A] placeholder:text-slate-400 focus:bg-white focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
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
                    className="fin-input min-h-[38px] rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none"
                  >
                    <option value="priority">Sắp xếp: Ưu tiên hỗ trợ</option>
                    <option value="margin_desc">Sắp xếp: Dư nợ Margin lớn nhất</option>
                    <option value="holdings_desc">Sắp xếp: Nhiều mã nhất</option>
                    <option value="volume_desc">Sắp xếp: Khối lượng lớn nhất</option>
                    <option value="name_asc">Sắp xếp: Tên A → Z</option>
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setHideOddLots((v) => !v)}
                  aria-pressed={hideOddLots}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    hideOddLots
                      ? 'vbse-btn-primary'
                      : 'vbse-btn-secondary'
                  }`}
                >
                  {hideOddLots
                    ? 'Đang ẩn lô lẻ (<100 cp)'
                    : `Ẩn lô lẻ (${oddLotTotalEntries})`}
                </button>
              </div>
            </div>

            {viewTab === 'clients' ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'all', label: 'Tất cả' },
                      { key: 'matched', label: `Trùng khuyến nghị (${kpis.matchedClients})` },
                      { key: 'urgent', label: `Cần hỗ trợ (${kpis.urgentClients})` },
                      { key: 'margin', label: `Có vay Margin (${kpis.marginClients})` },
                      {
                        key: 'margin_due',
                        label: `Margin sắp đáo hạn (${kpis.dueSoonMarginClients})`,
                      },
                      { key: 'vip', label: `VIP / Margin (${kpis.vipCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setClientFilter(f.key)}
                      className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                        clientFilter === f.key
                          ? f.key === 'margin_due'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#004E8E] text-white'
                          : f.key === 'margin_due' && kpis.dueSoonMarginClients > 0
                            ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {selectedIds.size > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-[#004E8E]">
                      Đã chọn {selectedIds.size} khách
                    </span>
                    {confirmBulkDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleExecuteBulkDelete()}
                          className="min-h-[32px] rounded-lg bg-rose-600 px-3 py-1 font-bold text-white hover:bg-rose-700"
                        >
                          Xác nhận xóa ({selectedIds.size})
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmBulkDelete(false)}
                          className="vbse-btn-secondary min-h-[32px] rounded-lg px-2.5 py-1 font-semibold"
                        >
                          Hủy
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmBulkDelete(true)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa đã chọn
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                <span className="text-slate-500">
                  Nhấn vào tên bất kỳ khách hàng nào để mở toàn bộ các mã khách đang nắm giữ.
                </span>
                <button
                  type="button"
                  onClick={() => setOnlyRecommendedTickers((v) => !v)}
                  className={`min-h-[32px] rounded-lg px-3 py-1 font-semibold whitespace-nowrap transition-colors ${
                    onlyRecommendedTickers
                      ? 'bg-[#004E8E] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Chỉ hiện mã trùng khuyến nghị
                </button>
              </div>
            )}
          </section>

          {/* MAIN WORKSPACE */}
          {viewTab === 'clients' ? (
            filteredClients.length === 0 ? (
              <section className="vbse-card rounded-2xl px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-600">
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
                    className="mt-3 text-xs font-semibold text-[#004E8E] hover:underline"
                  >
                    Đặt lại tất cả bộ lọc
                  </button>
                )}
              </section>
            ) : (
              <div className="grid items-start gap-5 xl:grid-cols-12">
                {/* LEFT COLUMN: Scannable Client Roster */}
                <section className="vbse-card flex flex-col overflow-hidden rounded-2xl xl:col-span-5 xl:h-[calc(100vh-6.5rem)]">
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/75 px-4 py-3 text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả khách hàng đang lọc"
                        checked={
                          filteredClients.length > 0 &&
                          filteredClients.every((c) => selectedIds.has(c.id))
                        }
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-slate-300 text-[#004E8E] accent-[#004E8E]"
                      />
                      <span>Danh sách ({filteredClients.length} khách)</span>
                    </label>
                    <span className="text-[11px] text-slate-400">
                      Nhấn chọn để xem danh mục
                    </span>
                  </div>

                  <div className="fin-scrollbar min-h-0 flex-1 divide-y divide-slate-100 xl:overflow-y-auto xl:overscroll-contain">
                    {filteredClients.map((client) => {
                      const meta = clientMetaMap.get(client.id);
                      const visibleHoldings = meta?.visibleHoldings ?? client.holdings;
                      const matched = meta?.matched ?? [];
                      const isActive = activeDesktopClientId === client.id;
                      const isCopied = copiedId === `client-${client.id}`;
                      const initials = getClientInitials(client.fullName);
                      const formattedPhone = formatPhoneVi(client.phone);
                      const previewTickers = visibleHoldings.slice(0, 4);
                      const extraCount = Math.max(
                        0,
                        visibleHoldings.length - previewTickers.length
                      );

                      const avatarCls = getClientTierAvatarClass(client.tier);

                      return (
                        <div
                          key={client.id}
                          className={`transition-colors ${
                            isActive
                              ? 'xl:bg-[#EFF6FF]/75 xl:ring-1 xl:ring-inset xl:ring-[#004E8E]/20'
                              : 'bg-white hover:bg-slate-50/75'
                          }`}
                        >
                          <div className="flex items-start gap-3 px-4 py-3.5">
                            <input
                              type="checkbox"
                              aria-label={`Chọn ${client.fullName}`}
                              checked={selectedIds.has(client.id)}
                              onChange={() => toggleSelectOne(client.id)}
                              className="mt-2.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[#004E8E] accent-[#004E8E]"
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
                                className={`font-display mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-extrabold tracking-tight transition-colors ${avatarCls}`}
                              >
                                {initials}
                              </div>

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div
                                      className={`truncate text-sm font-bold transition-colors ${
                                        isActive
                                          ? 'text-[#004E8E]'
                                          : 'text-[#0F172A] group-hover:text-[#004E8E]'
                                      }`}
                                    >
                                      {client.fullName}
                                    </div>
                                    <div className="font-mono-num truncate text-xs text-slate-500">
                                      <span className="font-medium text-slate-700">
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
                                      <div className="font-mono-num text-xs font-extrabold text-[#0F172A]">
                                        {visibleHoldings.length} mã
                                      </div>
                                      <div
                                        className={`text-[11px] font-semibold ${
                                          client.supportStatus === 'NEEDS_SUPPORT'
                                            ? 'text-rose-600'
                                            : client.supportStatus === 'CONTACTED'
                                              ? 'text-emerald-700'
                                              : matched.length > 0
                                                ? 'text-[#004E8E]'
                                                : 'text-slate-400'
                                        }`}
                                      >
                                        {client.supportStatus === 'NEEDS_SUPPORT'
                                          ? 'Cần hỗ trợ'
                                          : matched.length > 0
                                            ? `${matched.length} trùng KN`
                                            : CLIENT_SUPPORT_LABELS[client.supportStatus]}
                                      </div>
                                    </div>
                                    <ChevronRight
                                      className={`h-4 w-4 shrink-0 transition-transform ${
                                        isActive
                                          ? 'text-[#004E8E] translate-x-0.5'
                                          : 'text-slate-300 group-hover:text-[#004E8E]'
                                      }`}
                                    />
                                  </div>
                                </div>

                                {/* Ticker Chips */}
                                {previewTickers.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    {previewTickers.map((h) => {
                                      const rec = recByTicker.get(h.ticker);
                                      const isOdd = h.quantity < ODD_LOT_THRESHOLD;
                                      const chipCls = rec
                                        ? rec.status === 'STOP_LOSS'
                                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                                          : rec.status === 'TARGET_HIT'
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                            : 'border-[#004E8E]/20 bg-[#EFF6FF] text-[#004E8E]'
                                        : isOdd
                                          ? 'border-slate-200 bg-slate-50 text-slate-400'
                                          : 'border-slate-200/90 bg-slate-100/80 text-slate-700';
                                      return (
                                        <span
                                          key={h.ticker}
                                          className={`font-mono-num inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-tight whitespace-nowrap ${chipCls}`}
                                        >
                                          {h.ticker}
                                        </span>
                                      );
                                    })}
                                    {extraCount > 0 && (
                                      <span className="font-mono-num inline-flex items-center rounded-md border border-[#004E8E]/20 bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#004E8E] whitespace-nowrap">
                                        +{extraCount}
                                      </span>
                                    )}
                                  </div>
                                )}

                                {/* Margin Debt & Maturity Badge Strip */}
                                {meta && meta.marginSummary.totalCurrentDebt > 0 && (
                                  <div
                                    title={`Dư nợ Margin hiện tại: ${formatVndFull(meta.marginSummary.totalCurrentDebt)}`}
                                    className="font-mono-num flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-1.5 text-xs text-slate-600"
                                  >
                                    <span className="whitespace-nowrap">
                                      Dư nợ:{' '}
                                      <strong
                                        className={
                                          meta.marginSummary.hasOverdue
                                            ? 'text-rose-600'
                                            : meta.marginSummary.hasMaturingSoon
                                              ? 'text-amber-700'
                                              : 'text-[#004E8E]'
                                        }
                                      >
                                        {formatVndReadable(meta.marginSummary.totalCurrentDebt)}
                                      </strong>
                                    </span>
                                    {meta.marginSummary.minDaysRemaining !== null && (() => {
                                      const urgency = getMaturityUrgency(
                                        meta.marginSummary.minDaysRemaining
                                      );
                                      const badgeCls =
                                        urgency === 'danger'
                                          ? 'border-rose-300 bg-rose-50 text-rose-700'
                                          : urgency === 'warning'
                                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                                            : 'border-slate-200 bg-slate-100 text-slate-600';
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
                                    {meta.marginSummary.lowestMarginRatio !== null && (
                                      <span className="whitespace-nowrap text-slate-500">
                                        TL {formatPercentVi(meta.marginSummary.lowestMarginRatio)}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </button>
                          </div>

                          {/* Mobile/Tablet Quick Care Row (< xl) */}
                          <div className="flex items-center gap-2 border-t border-slate-100/90 px-4 py-2.5 xl:hidden">
                            <button
                              type="button"
                              onClick={() => setDrawerClientId(client.id)}
                              className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#004E8E]/25 bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#004E8E]"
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
                              className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <MessageSquare className="h-3.5 w-3.5" />
                              )}
                              {isCopied ? 'Đã chép' : 'Chép tin'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === client.id}
                              onClick={() => void handleMarkContacted(client)}
                              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-xs font-semibold text-emerald-700 disabled:opacity-50"
                            >
                              <CheckCheck className="h-3.5 w-3.5" />
                              Đã hỗ trợ
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* RIGHT COLUMN: Live Sticky Portfolio Inspector on Desktop (xl+) */}
                <section className="vbse-card hidden overflow-hidden rounded-2xl xl:sticky xl:top-20 xl:col-span-7 xl:flex xl:h-[calc(100vh-6.5rem)] xl:flex-col">
                  {activeDesktopClient ? (
                    <ClientPortfolioInspector
                      client={activeDesktopClient}
                      recByTicker={recByTicker}
                      defaultHideOddLots={hideOddLots}
                      onExpand={() => setDrawerClientId(activeDesktopClient.id)}
                      onEdit={(c) => {
                        setEditingClient(c);
                        setFormOpen(true);
                      }}
                      onDelete={handleDeleteOne}
                      onSelectRecommendation={onSelectRecommendation}
                      onQuickSupportUpdate={onQuickSupportUpdate}
                      onNotify={onNotify}
                    />
                  ) : (
                    <div className="flex min-h-[360px] flex-1 flex-col items-center justify-center p-8 text-center text-sm text-slate-500">
                      Chọn một khách hàng ở cột bên trái để xem chi tiết danh mục cổ phiếu đang nắm giữ.
                    </div>
                  )}
                </section>
              </div>
            )
          ) : (
            /* VIEW 2: REVERSE LOOKUP BY TICKER */
            filteredTickerGroups.length === 0 ? (
              <section className="vbse-card rounded-2xl px-6 py-12 text-center text-sm text-slate-500">
                Không tìm thấy mã cổ phiếu nào khớp bộ lọc hiện tại.
              </section>
            ) : (
              <div className="space-y-4">
                {filteredTickerGroups.map((group) => {
                  const rec = group.matchedRecommendation;
                  const copiedAlert = copiedId === `alert-${group.ticker}`;
                  const copiedList = copiedId === `list-${group.ticker}`;

                  return (
                    <section
                      key={group.ticker}
                      className="vbse-card overflow-hidden rounded-2xl"
                    >
                      <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <span className="font-mono-num text-xl font-extrabold tracking-tight text-[#0F172A]">
                              {group.ticker}
                            </span>
                            <span className="text-xs text-slate-600">
                              <strong className="font-mono-num text-[#0F172A]">
                                {group.holdersCount}
                              </strong>{' '}
                              tài khoản nắm · Tổng{' '}
                              <strong className="font-mono-num text-[#004E8E]">
                                {group.totalShares.toLocaleString('vi-VN')}
                              </strong>{' '}
                              cp
                            </span>
                          </div>

                          {rec && (
                            <button
                              type="button"
                              onClick={() => onSelectRecommendation(rec)}
                              className={`text-xs font-semibold hover:underline ${
                                rec.status === 'STOP_LOSS'
                                  ? 'text-rose-600'
                                  : rec.status === 'TARGET_HIT'
                                    ? 'text-emerald-700'
                                    : 'text-[#004E8E]'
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
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#004E8E]/25 bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#004E8E] hover:bg-[#004E8E] hover:text-white whitespace-nowrap"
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
                            className="vbse-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                          >
                            {copiedList ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                              className="group space-y-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 text-left transition-all hover:border-[#004E8E]/45 hover:bg-[#EFF6FF]/35"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <div
                                    aria-hidden="true"
                                    className="font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-extrabold text-slate-700 group-hover:border-[#004E8E]/25 group-hover:bg-[#EFF6FF] group-hover:text-[#004E8E]"
                                  >
                                    {initials}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1 truncate text-xs font-bold text-[#0F172A] group-hover:text-[#004E8E]">
                                      <span className="truncate">{holder.client.fullName}</span>
                                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#004E8E]" />
                                    </div>
                                    <div className="font-mono-num truncate text-[11px] text-slate-500">
                                      {holder.client.accountNumber} · {holder.client.holdings.length} mã
                                    </div>
                                  </div>
                                </div>

                                <div className="shrink-0 text-right">
                                  <div className="font-mono-num text-xs font-extrabold text-[#004E8E]">
                                    {holder.quantity.toLocaleString('vi-VN')} cp
                                  </div>
                                  <div className="font-mono-num text-[11px] text-slate-400">
                                    {sharePct.toFixed(0)}% nhóm
                                  </div>
                                </div>
                              </div>

                              <div
                                aria-hidden="true"
                                className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                              >
                                <div
                                  className="h-full rounded-full bg-[#004E8E]/80"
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
          )}
        </>
      )}

      {/* Slide-over Drawer */}
      <ClientDetailDrawer
        client={drawerClient}
        recByTicker={recByTicker}
        defaultHideOddLots={hideOddLots}
        onClose={() => setDrawerClientId(null)}
        onEdit={(c) => {
          setEditingClient(c);
          setFormOpen(true);
        }}
        onDelete={handleDeleteOne}
        onSelectRecommendation={onSelectRecommendation}
        onQuickSupportUpdate={onQuickSupportUpdate}
        onNotify={onNotify}
      />

      {/* Modals */}
      <ClientImportModal
        isOpen={importOpen}
        existingClients={clients}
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
