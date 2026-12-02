import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClientPortfolio,
  DashboardSummary,
  Recommendation,
  RecommendationStatus,
} from '../domain/types';
import {
  areAllVisibleSelected,
  calculateDownsideRiskPct,
  calculateReturnPct,
  calculateUpsideToTargetPct,
  isPriceInBuyZone,
  mergeSectorFilterOptions,
  pruneSelectedIds,
  toggleIdInSelection,
  toggleSelectAllVisible,
} from '../domain/rules';
import { formatStatusLabel, formatVnDate, formatVnDateTime } from '../api';
import { BulkDeleteModal, BulkDeleteMode } from './BulkDeleteModal';
import { AppleOverviewWidgets } from './AppleOverviewWidgets';

interface DashboardViewProps {
  recommendations: Recommendation[];
  clients?: ClientPortfolio[];
  summary: DashboardSummary;
  syncing: boolean;
  isAdmin: boolean;
  globalSearchQuery?: string;
  onSyncPrices: () => Promise<void>;
  onSelectRecommendation: (rec: Recommendation) => void;
  onClosePosition?: (rec: Recommendation) => void;
  onBulkDelete?: (payload: { ids?: string[]; deleteAll?: boolean }) => Promise<void>;
  onCreateNew: () => void;
  onOpenClientsTab?: (opts?: {
    filter?: 'all' | 'matched' | 'urgent' | 'margin' | 'margin_due' | 'vip';
    ticker?: string | null;
    clientId?: string | null;
    tab?: 'clients' | 'by-ticker';
  }) => void;
  onNotify?: (msg: string) => void;
}

function computePriceRangeMetrics(rec: Recommendation) {
  const low = Math.min(
    rec.stopLossPrice,
    rec.buyZoneMin,
    rec.basePrice,
    rec.currentPrice,
    rec.targetPrice
  );
  const high = Math.max(
    rec.stopLossPrice,
    rec.buyZoneMax,
    rec.basePrice,
    rec.currentPrice,
    rec.targetPrice
  );
  const span = Math.max(0.01, high - low);
  const toPct = (v: number) =>
    Math.min(100, Math.max(0, ((v - low) / span) * 100));

  const zoneLeft = toPct(Math.min(rec.buyZoneMin, rec.buyZoneMax));
  const zoneRight = toPct(Math.max(rec.buyZoneMin, rec.buyZoneMax));
  return {
    zoneLeft,
    zoneWidth: Math.max(4, zoneRight - zoneLeft),
    currentPos: toPct(rec.currentPrice),
    inBuyZone:
      rec.status === 'OPEN' &&
      isPriceInBuyZone(rec.buyZoneMin, rec.buyZoneMax, rec.currentPrice),
  };
}

const MiniSparkline: React.FC<{
  rec: Recommendation;
  positive: boolean;
}> = ({ rec, positive }) => {
  const rawPoints =
    rec.priceHistory && rec.priceHistory.length >= 2
      ? rec.priceHistory.map((c) => c.close)
      : [rec.basePrice, (rec.basePrice + rec.currentPrice) / 2, rec.currentPrice];

  const min = Math.min(...rawPoints, rec.basePrice) * 0.995;
  const max = Math.max(...rawPoints, rec.basePrice) * 1.005;
  const span = Math.max(0.01, max - min);
  const w = 84;
  const h = 30;
  const padY = 3;

  const coords = rawPoints.map((v, idx) => {
    const x = (idx / Math.max(1, rawPoints.length - 1)) * w;
    const y = padY + ((max - v) / span) * (h - padY * 2);
    return { x, y };
  });

  const line = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const area = `${line} L ${w} ${h} L 0 ${h} Z`;
  const strokeColor = positive ? '#30D158' : '#FF453A';
  const gradId = `spark-${rec.id}`;
  const baseY = padY + ((max - rec.basePrice) / span) * (h - padY * 2);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      className="h-[30px] w-[84px] shrink-0 overflow-visible"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.32" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line
        x1="0"
        y1={baseY}
        x2={w}
        y2={baseY}
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1"
        strokeDasharray="2 2"
      />
      <path d={area} fill={`url(#${gradId})`} />
      <path
        d={line}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  recommendations,
  clients = [],
  summary,
  isAdmin,
  globalSearchQuery = '',
  onSelectRecommendation,
  onClosePosition,
  onBulkDelete,
  onCreateNew,
  onOpenClientsTab,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RecommendationStatus>('ALL');
  const [actionFilter, setActionFilter] = useState<'ALL' | 'MUA' | 'BAN'>('ALL');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteModalMode, setDeleteModalMode] = useState<BulkDeleteMode | null>(null);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);

  const effectiveQuery = (searchQuery || globalSearchQuery).trim().toLowerCase();

  const sectors = useMemo(
    () => mergeSectorFilterOptions(recommendations),
    [recommendations]
  );

  const statusCounts = useMemo(() => {
    let open = 0;
    let targetHit = 0;
    let stopLoss = 0;
    for (const r of recommendations) {
      if (r.status === 'OPEN') open++;
      else if (r.status === 'TARGET_HIT') targetHit++;
      else if (r.status === 'STOP_LOSS') stopLoss++;
    }
    return { all: recommendations.length, open, targetHit, stopLoss };
  }, [recommendations]);

  const filtered = useMemo(() => {
    const q = effectiveQuery;
    return recommendations.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (actionFilter !== 'ALL' && r.action !== actionFilter) return false;
      if (sectorFilter !== 'ALL' && r.sector !== sectorFilter) return false;
      if (q) {
        const matches =
          r.ticker.toLowerCase().includes(q) ||
          r.companyName.toLowerCase().includes(q) ||
          r.sector.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [recommendations, effectiveQuery, statusFilter, actionFilter, sectorFilter]);

  useEffect(() => {
    setSelectedIds((prev) => pruneSelectedIds(prev, recommendations));
  }, [recommendations]);

  const visibleIds = useMemo(() => filtered.map((r) => r.id), [filtered]);
  const allVisibleSelected = areAllVisibleSelected(selectedIds, visibleIds);
  const someVisibleSelected = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return visibleIds.some((id) => selectedSet.has(id));
  }, [selectedIds, visibleIds]);

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate =
        someVisibleSelected && !allVisibleSelected;
    }
  }, [someVisibleSelected, allVisibleSelected]);

  const selectedRecommendations = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return recommendations.filter((r) => selectedSet.has(r.id));
  }, [recommendations, selectedIds]);

  const canBulkDelete = isAdmin && Boolean(onBulkDelete);
  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== 'ALL' ||
    actionFilter !== 'ALL' ||
    sectorFilter !== 'ALL';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Apple Bento Overview Widgets */}
      <AppleOverviewWidgets
        isAdmin={isAdmin}
        clients={clients}
        recommendations={recommendations}
        summary={summary}
        onOpenClientsTab={(opts) => onOpenClientsTab?.(opts)}
        onSelectRecommendation={onSelectRecommendation}
        onEditClient={(client) =>
          onOpenClientsTab?.({ filter: 'all', clientId: client.id })
        }
        onNotify={onNotify}
      />

      {/* Apple Stocks Watchlist & Recommendation Board */}
      <section className="apple-card overflow-hidden rounded-[22px]">
        {/* Header & Apple Segmented Filter Controls */}
        <div className="border-b border-white/[0.08] px-5 py-4 sm:px-6 sm:py-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-baseline gap-2.5">
                <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
                  Danh mục theo dõi
                </h2>
                <span className="font-mono-num rounded-full bg-white/[0.08] px-2.5 py-0.5 text-xs font-semibold text-[#A1A1A6]">
                  {filtered.length} / {recommendations.length} mã
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#8E8E93]">
                Đơn vị: nghìn đồng/cp · Nhấn vào mã bất kỳ để xem đồ thị kỹ thuật và luận điểm
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('ALL');
                    setActionFilter('ALL');
                    setSectorFilter('ALL');
                  }}
                  className="apple-btn-secondary inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold"
                >
                  <X className="h-3.5 w-3.5" />
                  Đặt lại
                </button>
              )}

              {canBulkDelete && recommendations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDeleteModalMode('ALL')}
                  aria-label="Xóa tất cả khuyến nghị"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#FF453A]/16 px-3.5 py-1.5 text-xs font-semibold text-[#FF453A] transition-colors hover:bg-[#FF453A]/25"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa tất cả ({recommendations.length})
                </button>
              )}
            </div>
          </div>

          {/* Segmented Bar + Recessed Apple Search */}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="apple-segmented no-scrollbar flex w-full items-center gap-0.5 overflow-x-auto rounded-[11px] xl:w-auto">
              {(
                [
                  { key: 'ALL', label: 'Tất cả', count: statusCounts.all },
                  { key: 'OPEN', label: 'Đang mở', count: statusCounts.open },
                  { key: 'TARGET_HIT', label: 'Chốt lời', count: statusCounts.targetHit },
                  { key: 'STOP_LOSS', label: 'Cắt lỗ', count: statusCounts.stopLoss },
                ] as const
              ).map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`inline-flex min-h-[34px] shrink-0 flex-1 items-center justify-center gap-1 rounded-[8px] px-2 py-1.5 text-[11.5px] font-semibold transition-all whitespace-nowrap sm:flex-none sm:gap-1.5 sm:px-3.5 sm:text-xs ${
                      active
                        ? 'apple-segment-active'
                        : 'text-[#A1A1A6] hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono-num rounded-full px-1.5 py-0.2 text-[10.5px] ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-white/[0.08] text-[#A1A1A6]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 xl:flex xl:items-center">
              <div className="relative sm:col-span-6 xl:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm mã CK, công ty, ngành..."
                  aria-label="Tìm mã cổ phiếu"
                  className="apple-input min-h-[38px] w-full rounded-[11px] py-1.5 pr-3.5 pl-9 text-xs font-medium"
                />
              </div>

              <div className="sm:col-span-3 xl:w-40">
                <select
                  value={actionFilter}
                  onChange={(e) =>
                    setActionFilter(e.target.value as 'ALL' | 'MUA' | 'BAN')
                  }
                  aria-label="Lọc theo loại khuyến nghị"
                  className="apple-input min-h-[38px] w-full rounded-[11px] px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="ALL">MUA &amp; BÁN</option>
                  <option value="MUA">Khuyến nghị MUA</option>
                  <option value="BAN">Khuyến nghị BÁN</option>
                </select>
              </div>

              <div className="sm:col-span-3 xl:w-44">
                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  aria-label="Lọc theo ngành"
                  className="apple-input min-h-[38px] w-full rounded-[11px] px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="ALL">Tất cả các ngành</option>
                  {sectors.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Admin Multi-Select Bulk Action Bar */}
          {canBulkDelete && recommendations.length > 0 && (
            <div className="apple-well flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3.5 py-2">
              <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-2.5 text-xs font-semibold text-[#F5F5F7] select-none">
                <input
                  ref={selectAllCheckboxRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={filtered.length === 0}
                  onChange={() =>
                    setSelectedIds((prev) => toggleSelectAllVisible(prev, visibleIds))
                  }
                  aria-label="Chọn tất cả khuyến nghị đang hiển thị"
                  className="h-4 w-4 rounded accent-[#0A84FF] disabled:opacity-40"
                />
                <span>Chọn tất cả đang hiển thị ({filtered.length})</span>
              </label>

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-xs font-bold text-[#0A84FF]">
                    Đã chọn {selectedIds.length} mã
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="apple-btn-secondary min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold"
                  >
                    Bỏ chọn
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteModalMode('SELECTED')}
                    aria-label={`Xóa ${selectedIds.length} khuyến nghị đã chọn`}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#FF453A] px-3.5 py-1 text-xs font-bold text-white transition-opacity hover:opacity-90"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa đã chọn ({selectedIds.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Desktop Watchlist Column Strip */}
        {filtered.length > 0 && (
          <div className="hidden border-b border-white/[0.06] bg-white/[0.02] px-6 py-2.5 text-xs font-medium text-[#8E8E93] lg:grid lg:grid-cols-12 lg:gap-4">
            <div className="col-span-4">Mã chứng khoán</div>
            <div className="col-span-4">Vùng mua · Mục tiêu · Cắt lỗ</div>
            <div className="col-span-2 text-center">Xu hướng</div>
            <div className="col-span-2 text-right">Thị giá &amp; Hiệu suất</div>
          </div>
        )}

        {/* Watchlist Rows */}
        {filtered.length === 0 ? (
          <div className="p-10 text-center sm:p-12">
            <p className="text-sm font-medium text-[#A1A1A6]">
              {recommendations.length === 0
                ? 'Hiện chưa có khuyến nghị nào trong hệ thống.'
                : 'Không tìm thấy mã khuyến nghị nào khớp bộ lọc hiện tại.'}
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={onCreateNew}
                className="apple-btn-primary mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                Tạo khuyến nghị mới
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.07]">
            {filtered.map((rec) => {
              const ret = calculateReturnPct(
                rec.action,
                rec.basePrice,
                rec.currentPrice
              );
              const upside = calculateUpsideToTargetPct(
                rec.action,
                rec.basePrice,
                rec.targetPrice
              );
              const downside = calculateDownsideRiskPct(
                rec.action,
                rec.basePrice,
                rec.stopLossPrice
              );
              const range = computePriceRangeMetrics(rec);
              const isPos = ret >= 0;
              const isSelected = selectedIds.includes(rec.id);

              const statusTextCls =
                rec.status === 'TARGET_HIT'
                  ? 'text-[#30D158]'
                  : rec.status === 'STOP_LOSS'
                    ? 'text-[#FF453A]'
                    : 'text-[#0A84FF]';

              return (
                <div
                  key={rec.id}
                  className={`transition-colors ${
                    isSelected
                      ? 'bg-[#0A84FF]/14'
                      : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex flex-col gap-3 px-4 py-4 sm:px-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-4">
                    {/* Col 1: Ticker + Company + Status */}
                    <div className="flex min-w-0 items-start gap-3 lg:col-span-4 lg:items-center">
                      {canBulkDelete && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() =>
                            setSelectedIds((prev) => toggleIdInSelection(prev, rec.id))
                          }
                          aria-label={`Chọn khuyến nghị ${rec.ticker}`}
                          className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded accent-[#0A84FF] lg:mt-0"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectRecommendation(rec)}
                        className="group flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-[18px] font-bold tracking-tight text-white group-hover:text-[#0A84FF]">
                              {rec.ticker}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                                rec.action === 'MUA'
                                  ? 'bg-[#30D158]/16 text-[#30D158]'
                                  : 'bg-[#FF453A]/16 text-[#FF453A]'
                              }`}
                            >
                              {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                            </span>
                            <span className={`text-[11px] font-semibold ${statusTextCls}`}>
                              {formatStatusLabel(rec.status)}
                            </span>
                            {range.inBuyZone && (
                              <span className="rounded-full bg-[#0A84FF]/18 px-2 py-0.5 text-[10.5px] font-semibold text-[#409CFF]">
                                Vùng mua
                              </span>
                            )}
                            {rec.publishStatus === 'DRAFT' && (
                              <span className="rounded-full bg-[#FF9F0A]/18 px-2 py-0.5 text-[10.5px] font-semibold text-[#FF9F0A]">
                                Nháp
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-xs font-medium text-[#A1A1A6]">
                            {rec.companyName}
                          </div>
                          <div className="font-mono-num mt-0.5 text-[11px] text-[#8E8E93]">
                            {rec.exchange} · {rec.sector} · {formatVnDate(rec.createdAt)}
                            {rec.closedAt ? ` → ${formatVnDateTime(rec.closedAt)}` : ''}
                          </div>
                        </div>

                        {/* Mobile Apple Stocks Price + Solid Return Pill */}
                        <div className="flex shrink-0 items-center gap-2.5 lg:hidden">
                          <MiniSparkline rec={rec} positive={isPos} />
                          <div className="text-right">
                            <div className="font-mono-num text-[16px] font-bold text-white">
                              {rec.currentPrice.toFixed(2)}
                            </div>
                            <span
                              className={`font-mono-num mt-1 inline-flex min-w-[68px] items-center justify-end rounded-[7px] px-2 py-0.5 text-xs font-bold text-white ${
                                isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                              }`}
                            >
                              {isPos ? '+' : ''}
                              {ret.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                      </button>
                    </div>

                    {/* Col 2: Buy Zone · Target · Stop-Loss + Position Track */}
                    <button
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="text-left lg:col-span-4"
                    >
                      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#2C2C2E]/65 px-3 py-2 lg:bg-transparent lg:p-0">
                        <div>
                          <div className="text-[11px] font-medium text-[#8E8E93]">
                            Giá KN / Vùng mua
                          </div>
                          <div className="font-mono-num mt-0.5 text-sm font-bold text-[#F5F5F7]">
                            {rec.basePrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-[11px] font-semibold text-[#0A84FF]">
                            {rec.buyZoneMin.toFixed(2)}–{rec.buyZoneMax.toFixed(2)}
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] font-medium text-[#8E8E93]">
                            Mục tiêu
                          </div>
                          <div className="font-mono-num mt-0.5 text-sm font-bold text-[#30D158]">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-[11px] font-medium text-[#30D158]/85">
                            +{upside.toFixed(1)}%
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] font-medium text-[#8E8E93]">
                            Cắt lỗ
                          </div>
                          <div className="font-mono-num mt-0.5 text-sm font-bold text-[#FF453A]">
                            {rec.stopLossPrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-[11px] font-medium text-[#FF453A]/85">
                            -{downside.toFixed(1)}%
                          </div>
                        </div>
                      </div>

                      {/* Dark Glowing Range Bar */}
                      <div
                        aria-hidden="true"
                        className="relative mt-2 hidden h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08] lg:block"
                      >
                        <div
                          className="absolute top-0 bottom-0 rounded-full bg-[#0A84FF]/35"
                          style={{
                            left: `${range.zoneLeft}%`,
                            width: `${range.zoneWidth}%`,
                          }}
                        />
                        <div
                          className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#1C1C1E] ${
                            isPos ? 'bg-[#30D158]' : 'bg-[#FF453A]'
                          }`}
                          style={{ left: `${range.currentPos}%` }}
                        />
                      </div>
                    </button>

                    {/* Col 3: Desktop Apple Stocks Mini Sparkline */}
                    <button
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="hidden items-center justify-center lg:col-span-2 lg:flex"
                    >
                      <MiniSparkline rec={rec} positive={isPos} />
                    </button>

                    {/* Col 4: Desktop Current Price + Iconic Apple Stocks Return Badge + Admin Close */}
                    <div
                      className={`flex items-center justify-end gap-2.5 lg:col-span-2 ${
                        isAdmin && onClosePosition && rec.status === 'OPEN'
                          ? 'border-t border-white/[0.06] pt-2.5 lg:border-t-0 lg:pt-0'
                          : 'hidden lg:flex'
                      }`}
                    >
                      {isAdmin && onClosePosition && rec.status === 'OPEN' ? (
                        <div className="flex w-full items-center justify-between gap-2 lg:w-auto lg:flex-col lg:items-end">
                          <button
                            type="button"
                            onClick={() => onSelectRecommendation(rec)}
                            className="hidden items-center gap-2 lg:inline-flex"
                          >
                            <span className="font-mono-num text-[15px] font-bold text-white">
                              {rec.currentPrice.toFixed(2)}
                            </span>
                            <span
                              className={`font-mono-num inline-flex min-w-[74px] items-center justify-end rounded-[7px] px-2 py-0.5 text-xs font-bold text-white ${
                                isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                              }`}
                            >
                              {isPos ? '+' : ''}
                              {ret.toFixed(2)}%
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onClosePosition(rec)}
                            aria-label={`Đóng vị thế mã ${rec.ticker}`}
                            className="apple-btn-tinted inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap lg:min-h-[30px] lg:w-auto"
                          >
                            <Lock className="h-3 w-3" />
                            Đóng vị thế
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectRecommendation(rec)}
                          className="inline-flex items-center gap-2.5 text-right"
                        >
                          <div>
                            <div className="font-mono-num text-[16px] font-bold text-white">
                              {rec.currentPrice.toFixed(2)}
                            </div>
                            <span
                              className={`font-mono-num mt-1 inline-flex min-w-[78px] items-center justify-end rounded-[8px] px-2.5 py-0.5 text-xs font-bold text-white ${
                                isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                              }`}
                            >
                              {isPos ? '+' : ''}
                              {ret.toFixed(2)}%
                            </span>
                          </div>
                          <ChevronRight className="h-4 w-4 text-[#8E8E93]" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {canBulkDelete && deleteModalMode && (
        <BulkDeleteModal
          isOpen={Boolean(deleteModalMode)}
          mode={deleteModalMode}
          selectedRecommendations={selectedRecommendations}
          totalCount={recommendations.length}
          onClose={() => setDeleteModalMode(null)}
          onConfirm={async () => {
            if (!onBulkDelete) return;
            if (deleteModalMode === 'ALL') {
              await onBulkDelete({ deleteAll: true });
            } else {
              await onBulkDelete({ ids: selectedIds });
            }
            setSelectedIds([]);
          }}
        />
      )}
    </div>
  );
};
