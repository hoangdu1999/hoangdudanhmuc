import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Layers,
  Link2,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  computeScenarioAccuracySummary,
  DATA_SESSION_TAG_LABELS,
  formatInsightSessionDate,
  getInsightTypeMeta,
  INSIGHT_TYPE_ORDER,
  resolveLinkedRecommendations,
  SCENARIO_STATUS_LABELS,
} from '../domain/insights';
import { buildInsightShareUrl } from '../domain/routes';
import { calculateReturnPct } from '../domain/rules';
import {
  MarketInsight,
  MarketInsightType,
  Recommendation,
  ScenarioVerificationStatus,
} from '../domain/types';

interface MarketInsightsViewProps {
  insights: MarketInsight[];
  recommendations: Recommendation[];
  isAdmin: boolean;
  onSelectInsight: (insight: MarketInsight) => void;
  onCreateNew: () => void;
  onEditInsight: (insight: MarketInsight) => void;
  onDeleteInsight: (id: string) => Promise<void>;
  onBulkDeleteInsights?: (ids: string[]) => Promise<void>;
  onSelectRecommendation: (rec: Recommendation) => void;
  onNotify?: (msg: string) => void;
}

type TypeFilter = 'ALL' | MarketInsightType;
type VerificationFilter = 'ALL' | 'VERIFIED' | 'UNVERIFIED';

function getVerificationBadgeClass(status: ScenarioVerificationStatus): string {
  switch (status) {
    case 'POSITIVE_HIT':
      return 'bg-[#34C759]/14 text-[#1E8E3E]';
    case 'NEGATIVE_HIT':
      return 'bg-[#FF3B30]/14 text-[#D70015]';
    case 'NEUTRAL':
      return 'bg-[#FF9500]/14 text-[#C93400]';
    default:
      return 'bg-black/[0.06] text-[#6E6E73]';
  }
}

export const MarketInsightsView: React.FC<MarketInsightsViewProps> = ({
  insights,
  recommendations,
  isAdmin,
  onSelectInsight,
  onCreateNew,
  onEditInsight,
  onDeleteInsight,
  onBulkDeleteInsights,
  onSelectRecommendation,
  onNotify,
}) => {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [verificationFilter, setVerificationFilter] =
    useState<VerificationFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedInsightId, setCopiedInsightId] = useState<string | null>(null);

  useEffect(() => {
    const validIds = new Set(insights.map((item) => item.id));
    setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
    if (confirmDeleteId && !validIds.has(confirmDeleteId)) {
      setConfirmDeleteId(null);
    }
  }, [insights, confirmDeleteId]);

  const accuracy = useMemo(
    () => computeScenarioAccuracySummary(insights),
    [insights]
  );

  const filteredInsights = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return insights.filter((item) => {
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
      const svStatus = item.scenarioVerification?.status ?? 'UNVERIFIED';
      if (verificationFilter === 'VERIFIED' && svStatus === 'UNVERIFIED') {
        return false;
      }
      if (verificationFilter === 'UNVERIFIED' && svStatus !== 'UNVERIFIED') {
        return false;
      }
      if (q) {
        const linkedTickers = resolveLinkedRecommendations(item, recommendations)
          .map((r) => r.ticker.toLowerCase())
          .join(' ');
        const haystack = [
          item.title,
          item.summary,
          item.dataSource,
          item.sessionDate,
          linkedTickers,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [insights, typeFilter, verificationFilter, searchTerm, recommendations]);

  const filteredIds = useMemo(
    () => filteredInsights.map((item) => item.id),
    [filteredInsights]
  );

  const allFilteredSelected =
    filteredIds.length > 0 &&
    filteredIds.every((id) => selectedIds.includes(id));

  const toggleSelectOne = (id: string) => {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    setConfirmBulkDelete(false);
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredIds);
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const handleConfirmDeleteSingle = async (id: string) => {
    setActionError(null);
    setDeletingId(id);
    try {
      await onDeleteInsight(id);
      setConfirmDeleteId(null);
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Không thể xóa bản tin thị trường. Vui lòng thử lại.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!onBulkDeleteInsights || selectedIds.length === 0) return;
    setActionError(null);
    setBulkDeleting(true);
    try {
      await onBulkDeleteInsights(selectedIds);
      setSelectedIds([]);
      setConfirmBulkDelete(false);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Không thể xóa hàng loạt bản tin. Vui lòng thử lại.'
      );
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleCopyInsightLink = async (insight: MarketInsight) => {
    if (typeof window === 'undefined') return;
    const shareUrl = buildInsightShareUrl(window.location.origin, insight.id);
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const el = document.createElement('textarea');
      el.value = shareUrl;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedInsightId(insight.id);
    window.setTimeout(() => {
      setCopiedInsightId((prev) => (prev === insight.id ? null : prev));
    }, 2000);
    onNotify?.(`Đã sao chép link bài viết: ${shareUrl}`);
  };

  return (
    <div className="space-y-5">
      {/* 4 Vivid Apple Colorful KPI Widgets */}
      <section
        aria-label="Thống kê theo dõi kịch bản thị trường"
        className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
      >
        <div className="apple-widget-blue flex min-h-[142px] flex-col justify-between rounded-[22px] p-4 text-white sm:p-5">
          <div className="text-[12px] font-semibold text-white/90 sm:text-[13px]">
            Tổng số bản tin
          </div>
          <div>
            <div className="font-mono-num text-2xl font-extrabold tracking-tight sm:text-[32px]">
              {String(accuracy.totalBulletins).padStart(2, '0')}
            </div>
            <div className="mt-1 text-[11px] font-medium text-white/85">
              Theo phiên &amp; chiến lược tuần
            </div>
          </div>
        </div>

        <div className="apple-widget-green flex min-h-[142px] flex-col justify-between rounded-[22px] p-4 text-white sm:p-5">
          <div className="text-[12px] font-semibold text-white/90 sm:text-[13px]">
            Tỷ lệ khớp kịch bản
          </div>
          <div>
            <div className="font-mono-num text-2xl font-extrabold tracking-tight sm:text-[32px]">
              {accuracy.verifiedAccuracyPct !== null
                ? `${accuracy.verifiedAccuracyPct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full rounded-full bg-white"
                style={{
                  width: `${Math.min(100, Math.max(0, accuracy.verifiedAccuracyPct ?? 0))}%`,
                }}
              />
            </div>
            <div className="mt-1.5 text-[11px] font-medium text-white/85">
              {accuracy.verifiedCount} bản tin đã xác minh
            </div>
          </div>
        </div>

        <div className="apple-widget-purple flex min-h-[142px] flex-col justify-between rounded-[22px] p-4 text-white sm:p-5">
          <div className="text-[12px] font-semibold text-white/90 sm:text-[13px]">
            Đã đối chiếu cuối phiên
          </div>
          <div>
            <div className="font-mono-num text-2xl font-extrabold tracking-tight sm:text-[32px]">
              {String(accuracy.verifiedCount).padStart(2, '0')}
            </div>
            <div className="font-mono-num mt-1 text-[11px] font-medium text-white/85">
              {accuracy.positiveHitCount} tích cực · {accuracy.negativeHitCount} tiêu cực · {accuracy.neutralCount} đi ngang
            </div>
          </div>
        </div>

        <div className="apple-widget-slate flex min-h-[142px] flex-col justify-between rounded-[22px] p-4 text-white sm:p-5">
          <div className="text-[12px] font-semibold text-white/85 sm:text-[13px]">
            Đang chờ xác minh
          </div>
          <div>
            <div className="font-mono-num text-2xl font-extrabold tracking-tight sm:text-[32px]">
              {String(accuracy.unverifiedCount).padStart(2, '0')}
            </div>
            <div className="mt-1 text-[11px] font-medium text-white/75">
              Chờ dữ liệu đóng cửa cuối phiên
            </div>
          </div>
        </div>
      </section>

      {/* Apple Filter & Search Bar */}
      <section className="apple-widget rounded-[24px] p-4 sm:p-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="no-scrollbar inline-flex w-full items-center gap-0.5 overflow-x-auto rounded-[12px] bg-[#F2F2F7] p-1 xl:w-fit">
            <button
              type="button"
              onClick={() => setTypeFilter('ALL')}
              className={`shrink-0 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                typeFilter === 'ALL'
                  ? 'bg-white text-[#1D1D1F] shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Tất cả ({insights.length})
            </button>
            {INSIGHT_TYPE_ORDER.map((t) => {
              const meta = getInsightTypeMeta(t);
              const count = insights.filter((i) => i.type === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`shrink-0 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                    typeFilter === t
                      ? 'bg-white text-[#1D1D1F] shadow-xs'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {meta.shortLabel} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <select
              aria-label="Lọc trạng thái xác minh kịch bản"
              value={verificationFilter}
              onChange={(e) =>
                setVerificationFilter(e.target.value as VerificationFilter)
              }
              className="fin-input min-h-[40px] w-full rounded-full bg-[#F5F5F7] px-4 py-2 text-xs font-semibold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none sm:w-auto"
            >
              <option value="ALL">Mọi trạng thái kịch bản</option>
              <option value="VERIFIED">Đã đối chiếu thực tế</option>
              <option value="UNVERIFIED">Chưa xác minh</option>
            </select>

            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm bản tin, mã OCB, HPG..."
                className="fin-input min-h-[40px] w-full rounded-full bg-[#F5F5F7] py-2 pr-3.5 pl-9 text-xs font-medium text-[#1D1D1F] placeholder:text-[#86868B] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none"
              />
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Tạo bản tin
              </button>
            )}
          </div>
        </div>

        {/* Admin Bulk Selection Bar */}
        {isAdmin && filteredInsights.length > 0 && onBulkDeleteInsights && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-black/[0.06] pt-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className="inline-flex min-h-[34px] items-center gap-2 rounded-full bg-[#F5F5F7] px-3 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED]"
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-md border transition-colors ${
                    allFilteredSelected
                      ? 'border-[#007AFF] bg-[#007AFF] text-white'
                      : 'border-black/20 bg-white text-transparent'
                  }`}
                >
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
                {allFilteredSelected
                  ? 'Bỏ chọn tất cả'
                  : `Chọn tất cả (${filteredInsights.length})`}
              </button>

              {selectedIds.length > 0 && (
                <span className="font-mono-num text-xs font-semibold text-[#007AFF]">
                  Đã chọn {selectedIds.length} bản tin
                </span>
              )}
            </div>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {confirmBulkDelete ? (
                  <>
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={handleConfirmBulkDelete}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#FF3B30] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#D70015] disabled:opacity-50 whitespace-nowrap"
                    >
                      {bulkDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      {bulkDeleting
                        ? 'Đang xóa...'
                        : `Xác nhận xóa ${selectedIds.length} bản tin`}
                    </button>
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() => setConfirmBulkDelete(false)}
                      className="min-h-[34px] rounded-full bg-black/[0.06] px-3.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
                    >
                      Hủy
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="min-h-[34px] rounded-full bg-black/[0.06] px-3 py-1.5 text-xs font-semibold text-[#6E6E73] transition-colors hover:bg-black/[0.1] hover:text-[#1D1D1F] whitespace-nowrap"
                    >
                      Bỏ chọn
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(true)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#FF3B30]/12 px-3.5 py-1.5 text-xs font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/20 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa đã chọn ({selectedIds.length})
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FF3B30]/10 px-4 py-3 text-xs font-semibold text-[#D70015]"
        >
          {actionError}
        </div>
      )}

      {/* Bulletins List */}
      {filteredInsights.length === 0 ? (
        <div className="apple-widget rounded-[24px] p-10 text-center">
          <FileText className="mx-auto h-9 w-9 text-[#AEAEB2]" />
          <div className="mt-3 text-base font-bold text-[#1D1D1F]">
            Chưa có bản tin thị trường phù hợp bộ lọc
          </div>
          <p className="mt-1 text-sm text-[#6E6E73]">
            {isAdmin
              ? 'Hãy tạo bản tin mới để cập nhật nhận định phiên và liên kết khuyến nghị.'
              : 'Vui lòng thay đổi bộ lọc loại bản tin hoặc từ khóa tìm kiếm.'}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#007AFF] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0066D6]"
            >
              <Plus className="h-4 w-4" />
              Tạo bản tin đầu tiên
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredInsights.map((insight) => {
            const meta = getInsightTypeMeta(insight.type);
            const snap = insight.indexSnapshot;
            const vnUp = snap.vnIndexChange >= 0;
            const vn30Up = snap.vn30Change >= 0;
            const linkedRecs = resolveLinkedRecommendations(insight, recommendations);
            const svStatus = insight.scenarioVerification?.status ?? 'UNVERIFIED';
            const isSelected = selectedIds.includes(insight.id);
            const isConfirmingDelete = confirmDeleteId === insight.id;
            const isDeletingThis = deletingId === insight.id;

            return (
              <article
                key={insight.id}
                className={`apple-widget-interactive rounded-[24px] p-5 transition-all sm:p-6 ${
                  isSelected ? 'ring-2 ring-[#007AFF]/50' : ''
                }`}
              >
                {/* Metadata Header */}
                <div className="flex flex-col gap-1.5 text-xs text-[#6E6E73] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isAdmin && onBulkDeleteInsights && (
                      <button
                        type="button"
                        onClick={() => toggleSelectOne(insight.id)}
                        aria-label={
                          isSelected
                            ? `Bỏ chọn bản tin ${insight.title}`
                            : `Chọn bản tin ${insight.title}`
                        }
                        aria-pressed={isSelected}
                        className={`mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          isSelected
                            ? 'border-[#007AFF] bg-[#007AFF] text-white'
                            : 'border-black/20 bg-white text-transparent hover:border-[#007AFF]/60'
                        }`}
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </button>
                    )}
                    <span className="rounded-full bg-[#007AFF]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#007AFF]">
                      {meta.shortLabel}
                    </span>
                    <span className="font-semibold text-[#1D1D1F]">
                      {meta.englishName} · {insight.scheduledWindow}
                    </span>
                    {meta.priorityBadge && (
                      <span className="rounded-full bg-[#FF9500]/14 px-2 py-0.5 text-[11px] font-bold text-[#C93400]">
                        {meta.priorityBadge}
                      </span>
                    )}
                    {isAdmin && insight.publishStatus === 'DRAFT' && (
                      <span className="rounded-full bg-[#FF3B30]/12 px-2 py-0.5 text-[11px] font-bold text-[#D70015]">
                        Bản nháp
                      </span>
                    )}
                  </div>

                  <div className="font-mono-num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#86868B]">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatInsightSessionDate(insight.sessionDate)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      Chốt {insight.dataCutoffTime}
                    </span>
                    <span>Nguồn: {insight.dataSource}</span>
                  </div>
                </div>

                {/* Title & Verification Badge */}
                <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onSelectInsight(insight)}
                      className="font-display text-left text-lg leading-snug font-extrabold tracking-tight text-[#1D1D1F] transition-colors hover:text-[#007AFF] sm:text-xl"
                    >
                      {insight.title}
                    </button>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#6E6E73]">
                      {insight.summary}
                    </p>
                    <div className="mt-1.5 text-[11px] font-medium text-[#86868B]">
                      {DATA_SESSION_TAG_LABELS[insight.dataSessionTag]}
                    </div>
                  </div>

                  <div className="shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap ${getVerificationBadgeClass(
                        svStatus
                      )}`}
                    >
                      {svStatus === 'UNVERIFIED' ? (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {SCENARIO_STATUS_LABELS[svStatus]}
                    </span>
                  </div>
                </div>

                {/* Apple 4-Tile Index Strip */}
                <div className="mt-4 grid grid-cols-2 divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="px-4 py-3">
                    <div className="text-[11px] font-medium text-[#86868B]">VN-Index</div>
                    <div className="font-mono-num mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                      <span className="text-base font-extrabold text-[#1D1D1F]">
                        {snap.vnIndex.toFixed(2)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                          vnUp ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                        }`}
                      >
                        {vnUp ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                        {vnUp ? '+' : ''}
                        {snap.vnIndexChangePct.toFixed(2)}%
                      </span>
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-[11px] font-medium text-[#86868B]">VN30</div>
                    <div className="font-mono-num mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                      <span className="text-base font-extrabold text-[#1D1D1F]">
                        {snap.vn30.toFixed(2)}
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          vn30Up ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                        }`}
                      >
                        {vn30Up ? '+' : ''}
                        {snap.vn30ChangePct.toFixed(2)}%
                      </span>
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-[11px] font-medium text-[#86868B]">Vùng hỗ trợ</div>
                    <div className="font-mono-num mt-0.5 text-sm font-bold text-[#1D1D1F]">
                      {snap.supportZones}
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-[11px] font-medium text-[#86868B]">Vùng kháng cự</div>
                    <div className="font-mono-num mt-0.5 text-sm font-bold text-[#1D1D1F]">
                      {snap.resistanceZones}
                    </div>
                  </div>
                </div>

                {/* Footer: Linked Tickers & Pill CTA */}
                <div className="mt-4 flex flex-col gap-3 border-t border-black/[0.06] pt-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#86868B]">
                      <Layers className="h-3.5 w-3.5 text-[#007AFF]" />
                      Liên kết:
                    </span>
                    {linkedRecs.length === 0 ? (
                      <span className="text-xs text-[#AEAEB2]">Không gắn mã cụ thể</span>
                    ) : (
                      linkedRecs.map((rec) => {
                        const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => onSelectRecommendation(rec)}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#F5F5F7] px-3 py-1 text-xs font-bold text-[#1D1D1F] transition-colors hover:bg-[#007AFF]/12 hover:text-[#007AFF] whitespace-nowrap"
                          >
                            <span>{rec.ticker}</span>
                            <span
                              className={`font-mono-num text-[11px] ${
                                ret >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                              }`}
                            >
                              {ret >= 0 ? '+' : ''}
                              {ret.toFixed(1)}%
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
                    <button
                      type="button"
                      onClick={() => void handleCopyInsightLink(insight)}
                      aria-label={`Sao chép link bài viết ${insight.title}`}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-[#007AFF]/10 px-3.5 py-2 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/18 whitespace-nowrap"
                    >
                      {copiedInsightId === insight.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#1E8E3E]" />
                          <span className="text-[#1E8E3E]">Đã sao chép</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5" />
                          Sao chép link
                        </>
                      )}
                    </button>

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditInsight(insight)}
                          aria-label={`Chỉnh sửa bản tin ${insight.title}`}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-black/[0.06] px-3.5 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Sửa
                        </button>

                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeletingThis}
                              onClick={() => handleConfirmDeleteSingle(insight.id)}
                              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-[#FF3B30] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#D70015] disabled:opacity-50 whitespace-nowrap"
                            >
                              {isDeletingThis && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              )}
                              {isDeletingThis ? 'Đang xóa...' : 'Xác nhận xóa'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeletingThis}
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[38px] rounded-full bg-black/[0.06] px-3 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setConfirmDeleteId(insight.id);
                            }}
                            aria-label={`Xóa bản tin ${insight.title}`}
                            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-[#FF3B30]/12 px-3.5 py-2 text-xs font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/20 whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
                          </button>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectInsight(insight)}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] whitespace-nowrap sm:flex-initial"
                    >
                      Xem chi tiết &amp; Xuất ấn phẩm
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
