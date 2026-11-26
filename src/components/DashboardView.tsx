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
      {/* Executive Overview KPIs & Brokerage Suite */}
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

      {/* Institutional Recommendation Board */}
      <section className="vbse-card overflow-hidden rounded-2xl">
        {/* Header & Unified Filter Controls */}
        <div className="border-b border-slate-200/80 bg-white px-5 py-4 sm:px-6 sm:py-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-baseline gap-2.5">
                <h2 className="font-display text-base font-extrabold tracking-tight text-[#0F172A] sm:text-lg">
                  Bảng theo dõi khuyến nghị đầu tư
                </h2>
                <span className="font-mono-num rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {filtered.length} / {recommendations.length} mã
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Đơn vị giá: nghìn đồng/cổ phiếu · Nhấn vào từng dòng để mở biểu đồ kỹ thuật và luận điểm chi tiết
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
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-3.5 w-3.5" />
                  Xóa lọc
                </button>
              )}

              {canBulkDelete && recommendations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDeleteModalMode('ALL')}
                  aria-label="Xóa tất cả khuyến nghị"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa tất cả ({recommendations.length})
                </button>
              )}
            </div>
          </div>

          {/* Search + Dropdown Filters + Status Segmented Bar */}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            {/* Segmented Status Filter */}
            <div className="vbse-segmented no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-xl p-1 xl:w-auto">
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
                    className={`inline-flex min-h-[36px] shrink-0 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all whitespace-nowrap sm:flex-none sm:gap-1.5 sm:px-3.5 sm:text-xs ${
                      active
                        ? tab.key === 'TARGET_HIT'
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : tab.key === 'STOP_LOSS'
                            ? 'bg-rose-600 text-white shadow-2xs'
                            : 'bg-white text-[#004E8E] shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono-num rounded px-1.5 py-0.2 text-[10.5px] ${
                        active
                          ? tab.key === 'TARGET_HIT' || tab.key === 'STOP_LOSS'
                            ? 'bg-white/20 text-white'
                            : 'bg-[#EFF6FF] text-[#004E8E]'
                          : 'bg-slate-200/70 text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search & Selects */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 xl:flex xl:items-center">
              <div className="relative sm:col-span-6 xl:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm mã CK, công ty, ngành..."
                  aria-label="Tìm mã cổ phiếu"
                  className="fin-input min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pr-3.5 pl-9 text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3 xl:w-40">
                <select
                  value={actionFilter}
                  onChange={(e) =>
                    setActionFilter(e.target.value as 'ALL' | 'MUA' | 'BAN')
                  }
                  aria-label="Lọc theo loại khuyến nghị"
                  className="fin-input min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none"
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
                  className="fin-input min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none"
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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2">
              <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700 select-none">
                <input
                  ref={selectAllCheckboxRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={filtered.length === 0}
                  onChange={() =>
                    setSelectedIds((prev) => toggleSelectAllVisible(prev, visibleIds))
                  }
                  aria-label="Chọn tất cả khuyến nghị đang hiển thị"
                  className="h-4 w-4 rounded border-slate-300 text-[#004E8E] accent-[#004E8E] disabled:opacity-40"
                />
                <span>Chọn tất cả đang hiển thị ({filtered.length})</span>
              </label>

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-xs font-bold text-[#004E8E]">
                    Đã chọn {selectedIds.length} mã
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="min-h-[32px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    Bỏ chọn
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteModalMode('SELECTED')}
                    aria-label={`Xóa ${selectedIds.length} khuyến nghị đã chọn`}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa đã chọn ({selectedIds.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Desktop Column Header Strip */}
        {filtered.length > 0 && (
          <div className="hidden border-b border-slate-200/80 bg-slate-50/80 px-6 py-2.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase lg:grid lg:grid-cols-12 lg:gap-4">
            <div className="col-span-4">Cổ phiếu &amp; Ngành</div>
            <div className="col-span-4">Vùng mua · Mục tiêu · Cắt lỗ</div>
            <div className="col-span-2 text-right">Giá hiện tại &amp; Hiệu suất</div>
            <div className="col-span-2 text-right">Trạng thái</div>
          </div>
        )}

        {/* List Body */}
        {filtered.length === 0 ? (
          <div className="p-10 text-center sm:p-12">
            <p className="text-sm font-medium text-slate-600">
              {recommendations.length === 0
                ? 'Hiện chưa có khuyến nghị nào trong hệ thống.'
                : 'Không tìm thấy mã khuyến nghị nào khớp bộ lọc hiện tại.'}
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={onCreateNew}
                className="vbse-btn-primary mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                Tạo khuyến nghị mới
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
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

              const statusBadgeCls =
                rec.status === 'TARGET_HIT'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                  : rec.status === 'STOP_LOSS'
                    ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                    : 'bg-[#EFF6FF] text-[#004E8E] ring-1 ring-[#004E8E]/15';

              return (
                <div
                  key={rec.id}
                  className={`transition-colors ${
                    isSelected
                      ? 'bg-[#EFF6FF]/65'
                      : 'bg-white hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex flex-col gap-3 px-4 py-4 sm:px-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-4">
                    {/* Col 1: Checkbox + Ticker + Company + Meta */}
                    <div className="flex min-w-0 items-start gap-3 lg:col-span-4 lg:items-center">
                      {canBulkDelete && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() =>
                            setSelectedIds((prev) => toggleIdInSelection(prev, rec.id))
                          }
                          aria-label={`Chọn khuyến nghị ${rec.ticker}`}
                          className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 text-[#004E8E] accent-[#004E8E] lg:mt-0"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectRecommendation(rec)}
                        className="group flex min-w-0 flex-1 items-start justify-between gap-2 text-left"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-lg font-extrabold tracking-tight text-[#0F172A] group-hover:text-[#004E8E]">
                              {rec.ticker}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                                rec.action === 'MUA'
                                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                                  : 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                              }`}
                            >
                              {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                            </span>
                            {range.inBuyZone && (
                              <span className="rounded bg-[#EFF6FF] px-2 py-0.5 text-[10.5px] font-bold text-[#004E8E]">
                                Trong vùng mua
                              </span>
                            )}
                            {rec.publishStatus === 'DRAFT' && (
                              <span className="rounded bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700 ring-1 ring-amber-500/25">
                                Bản nháp
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-xs font-semibold text-slate-700">
                            {rec.companyName}
                          </div>
                          <div className="font-mono-num mt-0.5 text-[11px] text-slate-500">
                            {rec.exchange} · {rec.sector} · Mở {formatVnDate(rec.createdAt)}
                            {rec.closedAt ? ` · Đóng ${formatVnDateTime(rec.closedAt)}` : ''}
                          </div>
                        </div>

                        {/* Mobile-only instant price & return */}
                        <div className="shrink-0 text-right lg:hidden">
                          <div className="font-mono-num text-base font-extrabold text-[#0F172A]">
                            {rec.currentPrice.toFixed(2)}
                          </div>
                          <div
                            className={`font-mono-num text-xs font-bold ${
                              isPos ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {isPos ? '+' : ''}
                            {ret.toFixed(1)}%
                          </div>
                          <span
                            className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadgeCls}`}
                          >
                            {formatStatusLabel(rec.status)}
                          </span>
                        </div>
                      </button>
                    </div>

                    {/* Col 2: 3 Price Levels + Visual Position Track */}
                    <button
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="text-left lg:col-span-4"
                    >
                      <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 lg:border-0 lg:bg-transparent lg:p-0">
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">
                            Giá KN / Vùng mua
                          </div>
                          <div className="font-mono-num mt-0.5 text-sm font-bold text-[#0F172A]">
                            {rec.basePrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-[11px] font-semibold text-[#004E8E]">
                            {rec.buyZoneMin.toFixed(2)}–{rec.buyZoneMax.toFixed(2)}
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] font-medium text-slate-500">
                            Mục tiêu
                          </div>
                          <div className="font-mono-num mt-0.5 text-sm font-bold text-emerald-700">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-[11px] font-semibold text-emerald-600">
                            +{upside.toFixed(1)}%
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] font-medium text-slate-500">
                            Cắt lỗ
                          </div>
                          <div className="font-mono-num mt-0.5 text-sm font-bold text-rose-600">
                            {rec.stopLossPrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-[11px] font-semibold text-rose-500">
                            -{downside.toFixed(1)}%
                          </div>
                        </div>
                      </div>

                      {/* Visual Price Position Range Bar */}
                      <div
                        aria-hidden="true"
                        className="relative mt-2 hidden h-1.5 w-full overflow-hidden rounded-full bg-slate-100 lg:block"
                      >
                        <div
                          className="absolute top-0 bottom-0 rounded-full bg-[#004E8E]/20"
                          style={{
                            left: `${range.zoneLeft}%`,
                            width: `${range.zoneWidth}%`,
                          }}
                        />
                        <div
                          className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${
                            isPos ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                          style={{ left: `${range.currentPos}%` }}
                        />
                      </div>
                    </button>

                    {/* Col 3: Desktop Current Price & Return */}
                    <button
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="hidden text-right lg:col-span-2 lg:block"
                    >
                      <div className="font-mono-num text-base font-extrabold text-[#0F172A]">
                        {rec.currentPrice.toFixed(2)}
                      </div>
                      <div
                        className={`font-mono-num mt-0.5 text-xs font-bold ${
                          isPos ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {isPos ? '+' : ''}
                        {ret.toFixed(2)}%
                      </div>
                    </button>

                    {/* Col 4: Status Pill & Admin Close Action */}
                    <div
                      className={`flex items-center justify-end gap-2 lg:col-span-2 ${
                        isAdmin && onClosePosition && rec.status === 'OPEN'
                          ? 'border-t border-slate-100 pt-2.5 lg:border-t-0 lg:pt-0'
                          : 'hidden lg:flex'
                      }`}
                    >
                      {isAdmin && onClosePosition && rec.status === 'OPEN' ? (
                        <button
                          type="button"
                          onClick={() => onClosePosition(rec)}
                          aria-label={`Đóng vị thế mã ${rec.ticker}`}
                          className="vbse-btn-primary inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap lg:min-h-[34px] lg:w-auto"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          Đóng vị thế
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectRecommendation(rec)}
                          className="inline-flex items-center gap-1.5"
                        >
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${statusBadgeCls}`}
                          >
                            {formatStatusLabel(rec.status)}
                          </span>
                          <ChevronRight className="h-4 w-4 text-slate-400" />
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
