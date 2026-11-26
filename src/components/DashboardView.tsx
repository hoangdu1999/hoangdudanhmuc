import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  Search,
  Trash2,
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

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Apple Colorful KPI & Brokerage Widgets */}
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

      {/* Recommendation List Apple Widget Card */}
      <section className="apple-widget rounded-[24px] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F] sm:text-lg">
              Danh sách khuyến nghị
            </h2>
            <span className="font-mono-num text-xs font-semibold text-[#86868B]">
              {filtered.length} kết quả
            </span>
          </div>

          {canBulkDelete && recommendations.length > 0 && (
            <button
              type="button"
              onClick={() => setDeleteModalMode('ALL')}
              aria-label="Xóa tất cả khuyến nghị"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#FF3B30]/10 px-3.5 py-1.5 text-xs font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/18"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa tất cả ({recommendations.length})
            </button>
          )}
        </div>

        {/* Search & Filters */}
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:gap-3 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#86868B]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã cổ phiếu, tên công ty hoặc ngành..."
                aria-label="Tìm mã cổ phiếu"
                className="fin-input min-h-[42px] w-full rounded-xl border border-transparent bg-[#F5F5F7] py-2 pr-4 pl-10 text-base text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#007AFF]/40 focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 md:col-span-6 md:grid-cols-2 md:gap-3">
              <div>
                <select
                  value={actionFilter}
                  onChange={(e) =>
                    setActionFilter(e.target.value as 'ALL' | 'MUA' | 'BAN')
                  }
                  aria-label="Lọc theo loại khuyến nghị"
                  className="fin-input min-h-[42px] w-full rounded-xl border border-transparent bg-[#F5F5F7] px-3 py-2 text-sm font-medium text-[#1D1D1F] focus:border-[#007AFF]/40 focus:bg-white focus:outline-none"
                >
                  <option value="ALL">Tất cả MUA / BÁN</option>
                  <option value="MUA">Khuyến nghị MUA</option>
                  <option value="BAN">Khuyến nghị BÁN</option>
                </select>
              </div>

              <div>
                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  aria-label="Lọc theo ngành"
                  className="fin-input min-h-[42px] w-full rounded-xl border border-transparent bg-[#F5F5F7] px-3 py-2 text-sm font-medium text-[#1D1D1F] focus:border-[#007AFF]/40 focus:bg-white focus:outline-none"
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

          {/* Segmented Status Filter (Single-line horizontally scrollable on narrow mobile) */}
          <div className="fin-segmented no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-xl p-1 sm:w-fit">
            {(
              [
                { key: 'ALL', label: 'Tất cả' },
                { key: 'OPEN', label: 'Đang mở' },
                { key: 'TARGET_HIT', label: 'Chốt lời' },
                { key: 'STOP_LOSS', label: 'Cắt lỗ' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-[38px] shrink-0 flex-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-0 sm:flex-none sm:px-4 ${
                  statusFilter === tab.key
                    ? tab.key === 'TARGET_HIT'
                      ? 'bg-[#259B47] text-white shadow-xs'
                      : tab.key === 'STOP_LOSS'
                        ? 'bg-[#D70015] text-white shadow-xs'
                        : 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Admin Multi-Select Bulk Action Bar */}
          {canBulkDelete && recommendations.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/85 px-3.5 py-2.5">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700 select-none">
                <input
                  ref={selectAllCheckboxRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={filtered.length === 0}
                  onChange={() =>
                    setSelectedIds((prev) => toggleSelectAllVisible(prev, visibleIds))
                  }
                  aria-label="Chọn tất cả khuyến nghị đang hiển thị"
                  className="h-4 w-4 rounded border-slate-300 text-[#005A9C] accent-[#005A9C] focus:ring-[#005A9C] disabled:opacity-40"
                />
                <span>
                  Chọn tất cả đang hiển thị ({filtered.length})
                </span>
              </label>

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-xs font-semibold text-[#005A9C]">
                    Đã chọn {selectedIds.length} khuyến nghị
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    Bỏ chọn
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteModalMode('SELECTED')}
                    aria-label={`Xóa ${selectedIds.length} khuyến nghị đã chọn`}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa đã chọn ({selectedIds.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* List Items */}
        {filtered.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-8 text-center sm:p-10">
            <p className="text-sm text-slate-600">
              {recommendations.length === 0
                ? 'Hiện chưa có khuyến nghị nào trong hệ thống.'
                : 'Không tìm thấy mã khuyến nghị nào khớp bộ lọc hiện tại.'}
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={onCreateNew}
                className="fin-btn-3d mt-3 min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold text-white"
              >
                + Tạo khuyến nghị mới
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 sm:mt-5">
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
              const isPos = ret >= 0;
              const isSelected = selectedIds.includes(rec.id);
              const statusColor =
                rec.status === 'TARGET_HIT'
                  ? 'text-emerald-700'
                  : rec.status === 'STOP_LOSS'
                    ? 'text-rose-600'
                    : 'text-[#005A9C]';

              return (
                <div
                  key={rec.id}
                  className={`flex flex-col gap-3 rounded-xl px-2 py-4 transition-colors sm:px-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4 ${
                    isSelected
                      ? 'bg-blue-50/60 ring-1 ring-inset ring-[#005A9C]/25'
                      : 'hover:bg-slate-50/85'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5 lg:items-center">
                    {canBulkDelete && (
                      <div className="flex shrink-0 items-center pt-1.5 lg:pt-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() =>
                            setSelectedIds((prev) => toggleIdInSelection(prev, rec.id))
                          }
                          aria-label={`Chọn khuyến nghị ${rec.ticker}`}
                          className="h-5 w-5 cursor-pointer rounded border-slate-300 text-[#005A9C] accent-[#005A9C] focus:ring-[#005A9C] lg:h-4 lg:w-4"
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="flex min-w-0 flex-1 flex-col gap-3 text-left lg:flex-row lg:items-center lg:justify-between lg:gap-6 focus-visible:outline-2 focus-visible:outline-[#005A9C]"
                    >
                      <div className="min-w-0 flex-1">
                        {/* Mobile Top Row: Ticker + Action on left, Live Price & Return on right for instant mobile scan */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                                {rec.ticker}
                              </span>
                              <span
                                className={`text-xs font-extrabold tracking-wide ${
                                  rec.action === 'MUA'
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                              </span>
                              <span className="text-slate-300 lg:hidden" aria-hidden="true">·</span>
                              <span className={`text-xs font-semibold lg:hidden ${statusColor}`}>
                                {formatStatusLabel(rec.status)}
                              </span>
                              {rec.publishStatus === 'DRAFT' && (
                                <>
                                  <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                                  <span className="text-xs font-semibold text-amber-700">
                                    Nháp
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-sm font-medium text-slate-800">
                              {rec.companyName}
                            </div>
                          </div>

                          {/* Mobile-only right-aligned instant price & return */}
                          <div className="shrink-0 text-right lg:hidden">
                            <div className="font-mono-num text-base font-extrabold text-slate-900">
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
                          </div>
                        </div>

                        <div className="font-mono-num mt-1 text-xs text-slate-500 leading-relaxed">
                          Mở: {formatVnDate(rec.createdAt)} · {rec.sector}
                          {rec.closedAt ? ` · Đóng: ${formatVnDateTime(rec.closedAt)}` : ''}
                        </div>
                      </div>

                      {/* Clear 3-Column Price Levels */}
                      <div className="grid grid-cols-3 gap-2.5 border-t border-slate-100 pt-2.5 sm:gap-3 lg:w-[390px] lg:shrink-0 lg:border-t-0 lg:pt-0 lg:text-right">
                        <div>
                          <div className="text-xs font-medium text-slate-500">
                            Giá KN
                          </div>
                          <div className="font-mono-num mt-0.5 text-[15px] font-bold text-slate-900">
                            {rec.basePrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-xs text-slate-500">
                            {rec.buyZoneMin.toFixed(2)}–{rec.buyZoneMax.toFixed(2)}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs font-medium text-emerald-700">
                            Mục tiêu
                          </div>
                          <div className="font-mono-num mt-0.5 text-[15px] font-bold text-emerald-700">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-xs font-semibold text-emerald-600">
                            +{upside.toFixed(1)}%
                          </div>
                        </div>

                        <div>
                          <div className="text-xs font-medium text-rose-600">
                            Cắt lỗ
                          </div>
                          <div className="font-mono-num mt-0.5 text-[15px] font-bold text-rose-600">
                            {rec.stopLossPrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-xs font-semibold text-rose-500">
                            -{downside.toFixed(1)}%
                          </div>
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Desktop right-side price summary & Admin Close Position button */}
                  {(isAdmin && onClosePosition && rec.status === 'OPEN') || true ? (
                    <div
                      className={`flex shrink-0 items-center justify-between gap-3 lg:justify-end ${
                        isAdmin && onClosePosition && rec.status === 'OPEN'
                          ? 'border-t border-slate-100 pt-2.5 lg:border-t-0 lg:pt-0'
                          : 'hidden lg:flex'
                      }`}
                    >
                      {isAdmin && onClosePosition && (
                        <div className="w-full lg:flex lg:w-[118px] lg:justify-end">
                          {rec.status === 'OPEN' && (
                            <button
                              type="button"
                              onClick={() => onClosePosition(rec)}
                              aria-label={`Đóng vị thế mã ${rec.ticker}`}
                              className="fin-btn-3d inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap lg:min-h-0 lg:w-auto lg:rounded-lg lg:px-3 lg:py-1.5"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              Đóng vị thế
                            </button>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectRecommendation(rec)}
                        className="hidden min-w-[88px] text-right lg:block focus-visible:outline-2 focus-visible:outline-[#005A9C]"
                      >
                        <div className="font-mono-num text-base font-bold text-slate-900">
                          {rec.currentPrice.toFixed(2)}
                        </div>
                        <div className={`mt-0.5 text-xs font-semibold ${statusColor}`}>
                          {formatStatusLabel(rec.status)}
                        </div>
                        <div
                          className={`font-mono-num mt-0.5 text-sm font-bold ${
                            isPos ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isPos ? '+' : ''}
                          {ret.toFixed(1)}%
                        </div>
                      </button>
                    </div>
                  ) : null}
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
