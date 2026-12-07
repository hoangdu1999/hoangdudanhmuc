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
  Newspaper,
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
  extractAutoSummaryFromContent,
  formatInsightSessionDate,
  getInsightTypeMeta,
  hasInsightIndexSnapshot,
  hasInsightScenarios,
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
      return 'bg-[#30D158]/16 text-[#30D158]';
    case 'NEGATIVE_HIT':
      return 'bg-[#FF453A]/16 text-[#FF453A]';
    case 'NEUTRAL':
      return 'bg-[#FF9F0A]/18 text-[#FF9F0A]';
    default:
      return 'bg-white/[0.08] text-[#A1A1A6]';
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
      {/* 4 Apple Stocks Business News Bento KPIs */}
      <section
        aria-label="Thống kê theo dõi kịch bản thị trường"
        className="grid grid-cols-2 gap-3.5 sm:gap-4 xl:grid-cols-4"
      >
        <div className="apple-hero-blue flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 text-white sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-white/90">
              Tổng số bản tin
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white">
              <Newspaper aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-3xl font-bold tracking-tight text-white sm:text-[36px]">
              {accuracy.totalBulletins}
            </div>
            <div className="mt-1 text-xs font-medium text-white/85">
              Nhận định theo phiên &amp; chiến lược tuần
            </div>
          </div>
        </div>

        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Khớp kịch bản
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#30D158]/16 text-[#30D158]">
              <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-3xl font-bold tracking-tight text-[#30D158] sm:text-[36px]">
              {accuracy.verifiedAccuracyPct !== null
                ? `${accuracy.verifiedAccuracyPct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#30D158]"
                style={{
                  width: `${Math.min(100, Math.max(0, accuracy.verifiedAccuracyPct ?? 0))}%`,
                }}
              />
            </div>
            <div className="mt-1.5 text-xs font-medium text-[#A1A1A6]">
              {accuracy.verifiedCount} bản tin đã đối chiếu thực tế
            </div>
          </div>
        </div>

        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Đã đối chiếu
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF]">
              <Layers aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-3xl font-bold tracking-tight text-white sm:text-[36px]">
              {accuracy.verifiedCount}
            </div>
            <div className="font-mono-num mt-1 truncate text-xs font-medium text-[#A1A1A6]">
              {accuracy.positiveHitCount} tích cực · {accuracy.negativeHitCount} tiêu cực
            </div>
          </div>
        </div>

        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Chờ xác minh
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF9F0A]/16 text-[#FF9F0A]">
              <Clock aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-3xl font-bold tracking-tight text-white sm:text-[36px]">
              {accuracy.unverifiedCount}
            </div>
            <div className="mt-1 text-xs font-medium text-[#A1A1A6]">
              Chờ dữ liệu đóng cửa kết phiên
            </div>
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="apple-card rounded-[22px] p-4 sm:p-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="apple-segmented no-scrollbar inline-flex w-full items-center gap-0.5 overflow-x-auto rounded-[11px] xl:w-fit">
            <button
              type="button"
              onClick={() => setTypeFilter('ALL')}
              className={`shrink-0 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                typeFilter === 'ALL'
                  ? 'apple-segment-active'
                  : 'text-[#A1A1A6] hover:text-white'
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
                  className={`shrink-0 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                    typeFilter === t
                      ? 'apple-segment-active'
                      : 'text-[#A1A1A6] hover:text-white'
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
              className="apple-input min-h-[38px] w-full rounded-[11px] px-3 py-1.5 text-xs font-semibold sm:w-auto"
            >
              <option value="ALL">Mọi trạng thái kịch bản</option>
              <option value="VERIFIED">Đã đối chiếu thực tế</option>
              <option value="UNVERIFIED">Chưa xác minh</option>
            </select>

            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm bản tin, mã OCB, HPG..."
                className="apple-input min-h-[38px] w-full rounded-[11px] py-1.5 pr-3.5 pl-9 text-xs font-medium"
              />
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={onCreateNew}
                className="apple-btn-primary inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Tạo bản tin
              </button>
            )}
          </div>
        </div>

        {/* Admin Bulk Selection Bar */}
        {isAdmin && filteredInsights.length > 0 && onBulkDeleteInsights && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.08] pt-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className="apple-btn-secondary inline-flex min-h-[32px] items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold"
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${
                    allFilteredSelected
                      ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                      : 'border-white/30 bg-transparent text-transparent'
                  }`}
                >
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
                {allFilteredSelected
                  ? 'Bỏ chọn tất cả'
                  : `Chọn tất cả (${filteredInsights.length})`}
              </button>

              {selectedIds.length > 0 && (
                <span className="font-mono-num text-xs font-bold text-[#0A84FF]">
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
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#FF3B30] px-3.5 py-1 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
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
                      className="apple-btn-secondary min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
                    >
                      Hủy
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="apple-btn-secondary min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
                    >
                      Bỏ chọn
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(true)}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#FF453A]/16 px-3.5 py-1 text-xs font-semibold text-[#FF453A] hover:bg-[#FF453A]/25 whitespace-nowrap"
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
          className="rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/14 px-4 py-3 text-xs font-semibold text-[#FF453A]"
        >
          {actionError}
        </div>
      )}

      {/* Apple News+ Style Bulletins List */}
      {filteredInsights.length === 0 ? (
        <div className="apple-card rounded-[22px] p-10 text-center">
          <FileText className="mx-auto h-9 w-9 text-[#8E8E93]" />
          <div className="mt-3 text-base font-bold text-white">
            Chưa có bản tin thị trường phù hợp bộ lọc
          </div>
          <p className="mt-1 text-sm text-[#A1A1A6]">
            {isAdmin
              ? 'Hãy tạo bản tin mới để cập nhật nhận định phiên và liên kết khuyến nghị.'
              : 'Vui lòng thay đổi bộ lọc loại bản tin hoặc từ khóa tìm kiếm.'}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={onCreateNew}
              className="apple-btn-primary mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold"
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
            const hasIndex = hasInsightIndexSnapshot(insight);
            const hasScen = hasInsightScenarios(insight);
            const vnUp = snap.vnIndexChange >= 0;
            const vn30Up = snap.vn30Change >= 0;
            const linkedRecs = resolveLinkedRecommendations(insight, recommendations);
            const svStatus = insight.scenarioVerification?.status ?? 'UNVERIFIED';
            const showVerificationBadge = hasScen || svStatus !== 'UNVERIFIED';
            const previewText =
              insight.summary.trim() ||
              extractAutoSummaryFromContent(
                insight.vnIndexVn30Analysis || insight.tradingStrategy,
                260
              );
            const isSelected = selectedIds.includes(insight.id);
            const isConfirmingDelete = confirmDeleteId === insight.id;
            const isDeletingThis = deletingId === insight.id;

            return (
              <article
                key={insight.id}
                className={`apple-card-interactive rounded-[22px] p-5 sm:p-6 ${
                  isSelected ? 'ring-2 ring-[#0A84FF]' : ''
                }`}
              >
                {/* Metadata Header */}
                <div className="flex flex-col gap-1.5 text-xs text-[#A1A1A6] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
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
                        className={`mr-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                          isSelected
                            ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                            : 'border-white/30 bg-transparent text-transparent hover:border-[#0A84FF]'
                        }`}
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </button>
                    )}
                    <span className="rounded-full bg-[#0A84FF]/18 px-3 py-0.5 text-[11px] font-bold text-[#0A84FF]">
                      {meta.shortLabel}
                    </span>
                    <span className="font-semibold text-[#F5F5F7]">
                      {meta.englishName} · {insight.scheduledWindow}
                    </span>
                    {meta.priorityBadge && (
                      <span className="rounded-full bg-[#FF9F0A]/18 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF9F0A]">
                        {meta.priorityBadge}
                      </span>
                    )}
                    {isAdmin && insight.publishStatus === 'DRAFT' && (
                      <span className="rounded-full bg-[#FF453A]/18 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF453A]">
                        Bản nháp
                      </span>
                    )}
                  </div>

                  <div className="font-mono-num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8E8E93]">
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
                      className="font-display text-left text-lg leading-snug font-bold tracking-tight text-white transition-colors hover:text-[#0A84FF] sm:text-xl"
                    >
                      {insight.title}
                    </button>
                    {previewText && (
                      <p className="mt-1.5 line-clamp-3 max-w-[76ch] text-sm leading-relaxed text-[#A1A1A6]">
                        {previewText}
                      </p>
                    )}
                    <div className="mt-1.5 text-[11px] font-medium text-[#8E8E93]">
                      {DATA_SESSION_TAG_LABELS[insight.dataSessionTag]}
                    </div>
                  </div>

                  {showVerificationBadge && (
                    <div className="shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap ${getVerificationBadgeClass(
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
                  )}
                </div>

                {/* Optional 4-Tile Index Strip (only rendered when bulletin attaches index numbers) */}
                {hasIndex && (
                  <div className="apple-well mt-4 grid grid-cols-2 divide-y divide-white/[0.07] overflow-hidden rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                    <div className="px-4 py-3">
                      <div className="text-xs font-medium text-[#8E8E93]">VN-Index</div>
                      <div className="font-mono-num mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                        <span className="text-base font-bold text-white">
                          {snap.vnIndex.toFixed(2)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                            vnUp ? 'text-[#30D158]' : 'text-[#FF453A]'
                          }`}
                        >
                          {vnUp ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                          {vnUp ? '+' : ''}
                          {snap.vnIndexChangePct.toFixed(2)}%
                        </span>
                      </div>
                    </div>

                    <div className="px-4 py-3">
                      <div className="text-xs font-medium text-[#8E8E93]">
                        {snap.vn30 > 0 ? 'VN30' : 'Thanh khoản'}
                      </div>
                      {snap.vn30 > 0 ? (
                        <div className="font-mono-num mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                          <span className="text-base font-bold text-white">
                            {snap.vn30.toFixed(2)}
                          </span>
                          <span
                            className={`text-xs font-bold ${
                              vn30Up ? 'text-[#30D158]' : 'text-[#FF453A]'
                            }`}
                          >
                            {vn30Up ? '+' : ''}
                            {snap.vn30ChangePct.toFixed(2)}%
                          </span>
                        </div>
                      ) : (
                        <div className="font-mono-num mt-0.5 text-sm font-bold text-white">
                          {typeof snap.totalLiquidityBillionVnd === 'number'
                            ? `${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ`
                            : '—'}
                        </div>
                      )}
                    </div>

                    <div className="px-4 py-3">
                      <div className="text-xs font-medium text-[#8E8E93]">Vùng hỗ trợ</div>
                      <div className="font-mono-num mt-0.5 text-sm font-bold text-[#0A84FF]">
                        {snap.supportZones.trim() || '—'}
                      </div>
                    </div>

                    <div className="px-4 py-3">
                      <div className="text-xs font-medium text-[#8E8E93]">Vùng kháng cự</div>
                      <div className="font-mono-num mt-0.5 text-sm font-bold text-white">
                        {snap.resistanceZones.trim() || '—'}
                      </div>
                    </div>
                  </div>
                )}

                {/* Footer: Linked Tickers & Actions */}
                <div className="mt-4 flex flex-col gap-3 border-t border-white/[0.08] pt-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A1A1A6]">
                      <Layers className="h-3.5 w-3.5 text-[#0A84FF]" />
                      Liên kết:
                    </span>
                    {linkedRecs.length === 0 ? (
                      <span className="text-xs text-[#8E8E93]">Không gắn mã cụ thể</span>
                    ) : (
                      linkedRecs.map((rec) => {
                        const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => onSelectRecommendation(rec)}
                            className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full bg-[#2C2C2E] px-3 py-1 text-xs font-bold text-white ring-1 ring-white/[0.08] transition-colors hover:bg-[#3A3A3C] whitespace-nowrap"
                          >
                            <span>{rec.ticker}</span>
                            <span
                              className={`font-mono-num text-[11px] ${
                                ret >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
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
                      className="apple-btn-secondary inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                    >
                      {copiedInsightId === insight.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#30D158]" />
                          <span className="text-[#30D158]">Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5 text-[#0A84FF]" />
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
                          className="apple-btn-secondary inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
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
                              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full bg-[#FF3B30] px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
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
                              className="apple-btn-secondary min-h-[36px] rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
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
                            className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full bg-[#FF453A]/16 px-3.5 py-1.5 text-xs font-semibold text-[#FF453A] hover:bg-[#FF453A]/25 whitespace-nowrap"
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
                      className="apple-btn-primary inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap sm:flex-initial"
                    >
                      Đọc bản tin &amp; Ấn phẩm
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
