import React, { useEffect, useState } from 'react';
import { Check, Layers, Loader2, Trash2, X } from 'lucide-react';
import {
  DATA_SESSION_TAG_LABELS,
  getInsightTypeMeta,
  INSIGHT_TYPE_ORDER,
  isSectionEnabledForType,
  validateMarketInsightInput,
} from '../domain/insights';
import {
  MarketDataSessionTag,
  MarketInsight,
  MarketInsightType,
  PublishStatus,
  Recommendation,
} from '../domain/types';

interface MarketInsightFormModalProps {
  isOpen: boolean;
  initialData: MarketInsight | null;
  recommendations: Recommendation[];
  onClose: () => void;
  onSubmit: (
    payload: Partial<MarketInsight>,
    editingId?: string
  ) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

function getDefaultCutoffForType(
  type: MarketInsightType,
  dateStr: string
): string {
  const parts = dateStr.split('-');
  const vnDate =
    parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr;
  switch (type) {
    case 'MORNING_BRIEF':
      return `08:15 · ${vnDate}`;
    case 'MIDDAY_PULSE':
      return `11:30 · ${vnDate} (Tạm chốt phiên sáng)`;
    case 'WEEKLY_OUTLOOK':
      return `15:00 · ${vnDate} (Chốt tuần)`;
    default:
      return `15:00 · ${vnDate}`;
  }
}

export const MarketInsightFormModal: React.FC<MarketInsightFormModalProps> = ({
  isOpen,
  initialData,
  recommendations,
  onClose,
  onSubmit,
  onDelete,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [type, setType] = useState<MarketInsightType>('CLOSING_BELL');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [publishStatus, setPublishStatus] = useState<PublishStatus>('PUBLISHED');
  const [sessionDate, setSessionDate] = useState(todayIso);
  const [dataCutoffTime, setDataCutoffTime] = useState(
    getDefaultCutoffForType('CLOSING_BELL', todayIso)
  );
  const [dataSessionTag, setDataSessionTag] =
    useState<MarketDataSessionTag>('CUOI_PHIEN');
  const [dataSource, setDataSource] = useState('HSX / HNX / FiinTrade');
  const [author, setAuthor] = useState('Hoàng Dự');
  const [authorRole, setAuthorRole] = useState('Giám đốc Tư vấn Đầu tư');

  // Index snapshot
  const [vnIndex, setVnIndex] = useState('1268.45');
  const [vnIndexChange, setVnIndexChange] = useState('9.82');
  const [vnIndexChangePct, setVnIndexChangePct] = useState('0.78');
  const [vn30, setVn30] = useState('1334.10');
  const [vn30Change, setVn30Change] = useState('11.40');
  const [vn30ChangePct, setVn30ChangePct] = useState('0.86');
  const [totalLiquidity, setTotalLiquidity] = useState('18450');
  const [advancersCount, setAdvancersCount] = useState('238');
  const [declinersCount, setDeclinersCount] = useState('162');
  const [foreignNet, setForeignNet] = useState('-145');
  const [supportZones, setSupportZones] = useState('1.250 – 1.255');
  const [resistanceZones, setResistanceZones] = useState('1.280 – 1.288');

  // Narrative sections
  const [macroGlobalVietnam, setMacroGlobalVietnam] = useState('');
  const [vnIndexVn30Analysis, setVnIndexVn30Analysis] = useState('');
  const [liquidityBreadthAnalysis, setLiquidityBreadthAnalysis] = useState('');
  const [sectorFlowForeignAnalysis, setSectorFlowForeignAnalysis] =
    useState('');
  const [supportResistanceNote, setSupportResistanceNote] = useState('');
  const [tradingStrategy, setTradingStrategy] = useState('');
  const [recommendationReviewNote, setRecommendationReviewNote] = useState('');
  const [upcomingEvents, setUpcomingEvents] = useState('');
  const [weeklyPerformanceNote, setWeeklyPerformanceNote] = useState('');

  // Two Scenarios
  const [posTitle, setPosTitle] = useState('Kịch bản tích cực: Bứt phá vùng kháng cự');
  const [posTrigger, setPosTrigger] = useState('');
  const [posTarget, setPosTarget] = useState('');
  const [posPlan, setPosPlan] = useState('');

  const [negTitle, setNegTitle] = useState('Kịch bản tiêu cực: Kiểm định lại vùng hỗ trợ');
  const [negTrigger, setNegTrigger] = useState('');
  const [negTarget, setNegTarget] = useState('');
  const [negPlan, setNegPlan] = useState('');

  // Linked recommendations
  const [linkedIds, setLinkedIds] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialData) {
      setType(initialData.type);
      setTitle(initialData.title);
      setSummary(initialData.summary);
      setPublishStatus(initialData.publishStatus);
      setSessionDate(initialData.sessionDate);
      setDataCutoffTime(initialData.dataCutoffTime);
      setDataSessionTag(initialData.dataSessionTag);
      setDataSource(initialData.dataSource);
      setAuthor(initialData.author);
      setAuthorRole(initialData.authorRole);

      const s = initialData.indexSnapshot;
      setVnIndex(String(s.vnIndex));
      setVnIndexChange(String(s.vnIndexChange));
      setVnIndexChangePct(String(s.vnIndexChangePct));
      setVn30(String(s.vn30));
      setVn30Change(String(s.vn30Change));
      setVn30ChangePct(String(s.vn30ChangePct));
      setTotalLiquidity(
        typeof s.totalLiquidityBillionVnd === 'number'
          ? String(s.totalLiquidityBillionVnd)
          : ''
      );
      setAdvancersCount(
        typeof s.advancersCount === 'number' ? String(s.advancersCount) : ''
      );
      setDeclinersCount(
        typeof s.declinersCount === 'number' ? String(s.declinersCount) : ''
      );
      setForeignNet(
        typeof s.foreignNetBillionVnd === 'number'
          ? String(s.foreignNetBillionVnd)
          : ''
      );
      setSupportZones(s.supportZones);
      setResistanceZones(s.resistanceZones);

      setMacroGlobalVietnam(initialData.macroGlobalVietnam);
      setVnIndexVn30Analysis(initialData.vnIndexVn30Analysis);
      setLiquidityBreadthAnalysis(initialData.liquidityBreadthAnalysis);
      setSectorFlowForeignAnalysis(initialData.sectorFlowForeignAnalysis);
      setSupportResistanceNote(initialData.supportResistanceNote);
      setTradingStrategy(initialData.tradingStrategy);
      setRecommendationReviewNote(initialData.recommendationReviewNote);
      setUpcomingEvents(initialData.upcomingEvents);
      setWeeklyPerformanceNote(initialData.weeklyPerformanceNote);

      setPosTitle(initialData.positiveScenario.title);
      setPosTrigger(initialData.positiveScenario.triggerCondition);
      setPosTarget(initialData.positiveScenario.targetZone);
      setPosPlan(initialData.positiveScenario.actionPlan);

      setNegTitle(initialData.negativeScenario.title);
      setNegTrigger(initialData.negativeScenario.triggerCondition);
      setNegTarget(initialData.negativeScenario.targetZone);
      setNegPlan(initialData.negativeScenario.actionPlan);

      setLinkedIds(initialData.linkedRecommendationIds ?? []);
    } else {
      const defType: MarketInsightType = 'CLOSING_BELL';
      setType(defType);
      setTitle('');
      setSummary('');
      setPublishStatus('PUBLISHED');
      setSessionDate(todayIso);
      setDataCutoffTime(getDefaultCutoffForType(defType, todayIso));
      setDataSessionTag('CUOI_PHIEN');
      setDataSource('HSX / HNX / FiinTrade');
      setAuthor('Hoàng Dự');
      setAuthorRole('Giám đốc Tư vấn Đầu tư');

      setVnIndex('1268.45');
      setVnIndexChange('0.00');
      setVnIndexChangePct('0.00');
      setVn30('1334.10');
      setVn30Change('0.00');
      setVn30ChangePct('0.00');
      setTotalLiquidity('18000');
      setAdvancersCount('');
      setDeclinersCount('');
      setForeignNet('');
      setSupportZones('1.250 – 1.255');
      setResistanceZones('1.280 – 1.288');

      setMacroGlobalVietnam('');
      setVnIndexVn30Analysis('');
      setLiquidityBreadthAnalysis('');
      setSectorFlowForeignAnalysis('');
      setSupportResistanceNote('');
      setTradingStrategy('');
      setRecommendationReviewNote('');
      setUpcomingEvents('');
      setWeeklyPerformanceNote('');

      setPosTitle('Kịch bản tích cực: Mở rộng đà tăng');
      setPosTrigger('');
      setPosTarget('');
      setPosPlan('');

      setNegTitle('Kịch bản tiêu cực: Kiểm định lại hỗ trợ');
      setNegTrigger('');
      setNegTarget('');
      setNegPlan('');

      setLinkedIds([]);
    }
    setErrorMsg(null);
    setConfirmDelete(false);
    setDeleting(false);
  }, [isOpen, initialData, todayIso]);

  if (!isOpen) return null;

  const meta = getInsightTypeMeta(type);

  const handleTypeChange = (nextType: MarketInsightType) => {
    setType(nextType);
    const nextMeta = getInsightTypeMeta(nextType);
    if (!initialData) {
      setDataSessionTag(nextMeta.defaultSessionTag);
      setDataCutoffTime(getDefaultCutoffForType(nextType, sessionDate));
    }
  };

  const toggleLinkedId = (id: string) => {
    setLinkedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const payload: Partial<MarketInsight> = {
      type,
      title: title.trim(),
      summary: summary.trim(),
      publishStatus,
      sessionDate: sessionDate.slice(0, 10),
      scheduledWindow: meta.recommendedWindow,
      dataCutoffTime: dataCutoffTime.trim(),
      dataSessionTag,
      dataSource: dataSource.trim(),
      author: author.trim() || 'Hoàng Dự',
      authorRole: authorRole.trim(),
      indexSnapshot: {
        vnIndex: Number(vnIndex),
        vnIndexChange: Number(vnIndexChange) || 0,
        vnIndexChangePct: Number(vnIndexChangePct) || 0,
        vn30: Number(vn30),
        vn30Change: Number(vn30Change) || 0,
        vn30ChangePct: Number(vn30ChangePct) || 0,
        ...(totalLiquidity.trim() !== '' && Number.isFinite(Number(totalLiquidity))
          ? { totalLiquidityBillionVnd: Number(totalLiquidity) }
          : {}),
        ...(advancersCount.trim() !== '' && Number.isFinite(Number(advancersCount))
          ? { advancersCount: Number(advancersCount) }
          : {}),
        ...(declinersCount.trim() !== '' && Number.isFinite(Number(declinersCount))
          ? { declinersCount: Number(declinersCount) }
          : {}),
        ...(foreignNet.trim() !== '' && Number.isFinite(Number(foreignNet))
          ? { foreignNetBillionVnd: Number(foreignNet) }
          : {}),
        supportZones: supportZones.trim(),
        resistanceZones: resistanceZones.trim(),
      },
      macroGlobalVietnam: macroGlobalVietnam.trim(),
      vnIndexVn30Analysis: vnIndexVn30Analysis.trim(),
      liquidityBreadthAnalysis: liquidityBreadthAnalysis.trim(),
      sectorFlowForeignAnalysis: sectorFlowForeignAnalysis.trim(),
      supportResistanceNote: supportResistanceNote.trim(),
      positiveScenario: {
        title: posTitle.trim(),
        triggerCondition: posTrigger.trim(),
        targetZone: posTarget.trim(),
        actionPlan: posPlan.trim(),
      },
      negativeScenario: {
        title: negTitle.trim(),
        triggerCondition: negTrigger.trim(),
        targetZone: negTarget.trim(),
        actionPlan: negPlan.trim(),
      },
      tradingStrategy: tradingStrategy.trim(),
      recommendationReviewNote: recommendationReviewNote.trim(),
      upcomingEvents: upcomingEvents.trim(),
      weeklyPerformanceNote: weeklyPerformanceNote.trim(),
      linkedRecommendationIds: linkedIds,
    };

    const errs = validateMarketInsightInput(payload);
    if (errs.length > 0) {
      setErrorMsg(errs[0]);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(payload, initialData?.id);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể lưu bản tin thị trường.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCurrent = async () => {
    if (!initialData || !onDelete) return;
    setErrorMsg(null);
    setDeleting(true);
    try {
      await onDelete(initialData.id);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể xóa bản tin thị trường. Vui lòng thử lại.'
      );
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  const inputClass =
    'fin-input min-h-[42px] w-full rounded-xl bg-white px-3.5 py-2 text-base text-[#1D1D1F] ring-1 ring-black/[0.08] placeholder:text-[#AEAEB2] focus:ring-2 focus:ring-[#007AFF]/40 focus:outline-none sm:text-sm';
  const softInputClass =
    'fin-input min-h-[42px] w-full rounded-xl bg-[#F5F5F7] px-3.5 py-2 text-base text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/35 focus:outline-none sm:text-sm';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="insight-modal-title"
    >
      <div className="pb-safe flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl ring-1 ring-black/[0.08] sm:rounded-[28px]">
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="insight-modal-title" className="font-display text-lg font-extrabold tracking-tight text-[#1D1D1F]">
              {initialData
                ? 'Chỉnh sửa bản tin Góc nhìn thị trường'
                : 'Tạo bản tin Góc nhìn thị trường mới'}
            </h2>
            <p className="mt-0.5 text-xs text-[#86868B]">
              Biểu mẫu tự động hiển thị đúng các hạng mục chuẩn cho từng phiên ({meta.englishName} · {meta.recommendedWindow}).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-[#6E6E73] transition-colors hover:bg-black/[0.1] hover:text-[#1D1D1F]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5"
        >
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl bg-[#FF3B30]/10 px-4 py-3 text-sm font-semibold text-[#D70015]"
            >
              {errorMsg}
            </div>
          )}

          {/* 1. Bulletin Type Selector */}
          <div className="space-y-2.5">
            <label className="block text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
              1. Loại bản tin thị trường
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {INSIGHT_TYPE_ORDER.map((t) => {
                const m = getInsightTypeMeta(t);
                const selected = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTypeChange(t)}
                    className={`min-h-[56px] rounded-2xl p-3.5 text-left transition-all ${
                      selected
                        ? 'bg-[#007AFF]/10 ring-2 ring-[#007AFF]'
                        : 'bg-[#F5F5F7] hover:bg-[#EBEBF0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-extrabold text-[#007AFF]">
                        {m.englishName}
                      </span>
                      {m.priorityBadge && (
                        <span className="rounded-full bg-[#FF9500]/14 px-2 py-0.5 text-[10px] font-bold text-[#C93400]">
                          {m.priorityBadge}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-sm font-bold text-[#1D1D1F]">
                      {m.shortLabel}
                    </div>
                    <div className="font-mono-num mt-0.5 text-xs text-[#86868B]">
                      Khung giờ: {m.recommendedWindow}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Title, Date, Data Cutoff & Source */}
          <div className="space-y-4 rounded-2xl bg-[#F5F5F7] p-4 sm:p-5">
            <div className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
              2. Thông tin chung &amp; Thời điểm chốt dữ liệu (Bắt buộc)
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-8">
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Tiêu đề bản tin *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Closing Bell 18/11: Dòng tiền xoay trục về nhóm Ngân hàng..."
                  className={`${inputClass} font-semibold`}
                />
              </div>

              <div className="sm:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Trạng thái hiển thị
                </label>
                <select
                  value={publishStatus}
                  onChange={(e) =>
                    setPublishStatus(e.target.value as PublishStatus)
                  }
                  className={`${inputClass} font-semibold`}
                >
                  <option value="PUBLISHED">Công bố công khai</option>
                  <option value="DRAFT">Lưu bản nháp nội bộ</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                Tóm tắt nhanh (hiển thị trên danh sách &amp; Facebook/Zalo)
              </label>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Tóm lược diễn biến chính của phiên/tuần trong 1-2 câu..."
                className="fin-input w-full rounded-xl bg-white px-3.5 py-2.5 text-base leading-relaxed text-[#1D1D1F] ring-1 ring-black/[0.08] placeholder:text-[#AEAEB2] focus:ring-2 focus:ring-[#007AFF]/40 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Ngày giao dịch *
                </label>
                <input
                  type="date"
                  required
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Thời điểm chốt số liệu *
                </label>
                <input
                  type="text"
                  required
                  value={dataCutoffTime}
                  onChange={(e) => setDataCutoffTime(e.target.value)}
                  placeholder="15:00 · 18/11/2026"
                  className={`${inputClass} font-mono-num`}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Phân loại dữ liệu *
                </label>
                <select
                  value={dataSessionTag}
                  onChange={(e) =>
                    setDataSessionTag(e.target.value as MarketDataSessionTag)
                  }
                  className={`${inputClass} font-semibold`}
                >
                  {(Object.keys(DATA_SESSION_TAG_LABELS) as MarketDataSessionTag[]).map(
                    (tag) => (
                      <option key={tag} value={tag}>
                        {DATA_SESSION_TAG_LABELS[tag]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Nguồn dữ liệu *
                </label>
                <input
                  type="text"
                  required
                  value={dataSource}
                  onChange={(e) => setDataSource(e.target.value)}
                  placeholder="HSX / HNX / FiinTrade"
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* 3. Index Snapshot */}
          <div className="space-y-4 rounded-2xl bg-[#F5F5F7] p-4 sm:p-5">
            <div className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
              3. Dữ liệu chỉ số VN-Index, VN30 &amp; Mốc Hỗ trợ / Kháng cự
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  VN-Index *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={vnIndex}
                  onChange={(e) => setVnIndex(e.target.value)}
                  className={`${inputClass} font-mono-num font-bold`}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  +/- Điểm
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={vnIndexChange}
                  onChange={(e) => setVnIndexChange(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  +/- %
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={vnIndexChangePct}
                  onChange={(e) => setVnIndexChangePct(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  VN30 *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={vn30}
                  onChange={(e) => setVn30(e.target.value)}
                  className={`${inputClass} font-mono-num font-bold`}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  VN30 +/-
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={vn30Change}
                  onChange={(e) => setVn30Change(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  VN30 %
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={vn30ChangePct}
                  onChange={(e) => setVn30ChangePct(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {isSectionEnabledForType(type, 'liquidityBreadth') && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                      Thanh khoản (Tỷ VND)
                    </label>
                    <input
                      type="number"
                      step="1"
                      value={totalLiquidity}
                      onChange={(e) => setTotalLiquidity(e.target.value)}
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                      Số mã tăng / giảm
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        placeholder="Tăng"
                        value={advancersCount}
                        onChange={(e) => setAdvancersCount(e.target.value)}
                        className={`${inputClass} font-mono-num w-1/2`}
                      />
                      <input
                        type="number"
                        placeholder="Giảm"
                        value={declinersCount}
                        onChange={(e) => setDeclinersCount(e.target.value)}
                        className={`${inputClass} font-mono-num w-1/2`}
                      />
                    </div>
                  </div>
                </>
              )}

              {isSectionEnabledForType(type, 'sectorFlowForeign') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                    Khối ngoại ròng (Tỷ VND)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={foreignNet}
                    onChange={(e) => setForeignNet(e.target.value)}
                    placeholder="VD: -145"
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Vùng hỗ trợ VN-Index *
                </label>
                <input
                  type="text"
                  required
                  value={supportZones}
                  onChange={(e) => setSupportZones(e.target.value)}
                  placeholder="1.250 – 1.255"
                  className={`${inputClass} font-mono-num font-bold`}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Vùng kháng cự VN-Index *
                </label>
                <input
                  type="text"
                  required
                  value={resistanceZones}
                  onChange={(e) => setResistanceZones(e.target.value)}
                  placeholder="1.280 – 1.288"
                  className={`${inputClass} font-mono-num font-bold`}
                />
              </div>
            </div>
          </div>

          {/* 4. Matrix-Driven Narrative Sections */}
          <div className="space-y-4">
            <div className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
              4. Nội dung phân tích chuẩn cho {meta.shortLabel}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {isSectionEnabledForType(type, 'macroGlobalVietnam') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                    Vĩ mô Việt Nam &amp; Thế giới
                  </label>
                  <textarea
                    rows={3}
                    value={macroGlobalVietnam}
                    onChange={(e) => setMacroGlobalVietnam(e.target.value)}
                    placeholder="Chứng khoán Mỹ, DXY, lợi suất TPCP, tỷ giá, vàng, dầu, vĩ mô trong nước..."
                    className={`${softInputClass} leading-relaxed`}
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Phân tích VN-Index &amp; VN30
                </label>
                <textarea
                  rows={3}
                  value={vnIndexVn30Analysis}
                  onChange={(e) => setVnIndexVn30Analysis(e.target.value)}
                  placeholder="Xu hướng giá, cấu trúc nến, các đường MA và tín hiệu kỹ thuật..."
                  className={`${softInputClass} leading-relaxed`}
                />
              </div>

              {isSectionEnabledForType(type, 'liquidityBreadth') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                    Thanh khoản &amp; Độ rộng thị trường
                  </label>
                  <textarea
                    rows={3}
                    value={liquidityBreadthAnalysis}
                    onChange={(e) => setLiquidityBreadthAnalysis(e.target.value)}
                    placeholder="So sánh giá trị khớp lệnh với bình quân 5-20 phiên, số mã tăng/giảm..."
                    className={`${softInputClass} leading-relaxed`}
                  />
                </div>
              )}

              {isSectionEnabledForType(type, 'sectorFlowForeign') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                    Dòng tiền ngành &amp; Khối ngoại
                  </label>
                  <textarea
                    rows={3}
                    value={sectorFlowForeignAnalysis}
                    onChange={(e) => setSectorFlowForeignAnalysis(e.target.value)}
                    placeholder="Nhóm ngành dẫn dắt, luân chuyển dòng tiền, hành vi khối ngoại..."
                    className={`${softInputClass} leading-relaxed`}
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Nhận xét Hỗ trợ / Kháng cự
                </label>
                <textarea
                  rows={2}
                  value={supportResistanceNote}
                  onChange={(e) => setSupportResistanceNote(e.target.value)}
                  placeholder="Ý nghĩa kỹ thuật của các vùng hỗ trợ/kháng cự..."
                  className={`${softInputClass} leading-relaxed`}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                  Chiến lược giao dịch hành động *
                </label>
                <textarea
                  rows={2}
                  required
                  value={tradingStrategy}
                  onChange={(e) => setTradingStrategy(e.target.value)}
                  placeholder="Tỷ trọng cổ phiếu/tiền mặt khuyến nghị, nguyên tắc giải ngân & quản trị rủi ro..."
                  className={`${softInputClass} leading-relaxed`}
                />
              </div>

              {isSectionEnabledForType(type, 'recommendationReview') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                    Đánh giá khuyến nghị đã phát hành
                  </label>
                  <textarea
                    rows={2}
                    value={recommendationReviewNote}
                    onChange={(e) => setRecommendationReviewNote(e.target.value)}
                    placeholder="Nhận xét diễn biến các mã đang mở trong danh mục..."
                    className={`${softInputClass} leading-relaxed`}
                  />
                </div>
              )}

              {isSectionEnabledForType(type, 'upcomingEvents') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                    Sự kiện kinh tế sắp tới
                  </label>
                  <textarea
                    rows={2}
                    value={upcomingEvents}
                    onChange={(e) => setUpcomingEvents(e.target.value)}
                    placeholder="Lịch công bố CPI, Fed, đáo hạn phái sinh, KQKD quý..."
                    className={`${softInputClass} leading-relaxed`}
                  />
                </div>
              )}

              {isSectionEnabledForType(type, 'recommendationPerformance') && (
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]">
                    Ghi chú bổ sung về Hiệu suất khuyến nghị tuần (số liệu tự động lấy từ danh mục)
                  </label>
                  <textarea
                    rows={2}
                    value={weeklyPerformanceNote}
                    onChange={(e) => setWeeklyPerformanceNote(e.target.value)}
                    placeholder="Tổng kết bài học giao dịch và kỷ luật danh mục tuần qua..."
                    className={`${softInputClass} leading-relaxed`}
                  />
                </div>
              )}
            </div>
          </div>

          {/* 5. Two Scenarios Builder */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2.5 rounded-2xl bg-[#34C759]/[0.08] p-4 ring-1 ring-[#34C759]/20">
              <div className="text-[11px] font-extrabold tracking-wider text-[#1E8E3E] uppercase">
                5A. Kịch bản tích cực *
              </div>
              <input
                type="text"
                required
                value={posTitle}
                onChange={(e) => setPosTitle(e.target.value)}
                placeholder="Tên kịch bản tích cực"
                className={`${inputClass} font-bold`}
              />
              <textarea
                rows={2}
                required
                value={posTrigger}
                onChange={(e) => setPosTrigger(e.target.value)}
                placeholder="Điều kiện kích hoạt (VD: VN-Index vượt 1.275 kèm thanh khoản > 20.000 tỷ)..."
                className="fin-input w-full rounded-xl bg-white px-3.5 py-2 text-base leading-relaxed text-[#1D1D1F] ring-1 ring-black/[0.08] focus:ring-2 focus:ring-[#34C759]/40 focus:outline-none sm:text-sm"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={posTarget}
                  onChange={(e) => setPosTarget(e.target.value)}
                  placeholder="Vùng mục tiêu (VD: 1.288–1.295)"
                  className={`${inputClass} font-mono-num`}
                />
                <input
                  type="text"
                  value={posPlan}
                  onChange={(e) => setPosPlan(e.target.value)}
                  placeholder="Kế hoạch hành động"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl bg-[#FF3B30]/[0.07] p-4 ring-1 ring-[#FF3B30]/20">
              <div className="text-[11px] font-extrabold tracking-wider text-[#D70015] uppercase">
                5B. Kịch bản tiêu cực *
              </div>
              <input
                type="text"
                required
                value={negTitle}
                onChange={(e) => setNegTitle(e.target.value)}
                placeholder="Tên kịch bản tiêu cực"
                className={`${inputClass} font-bold`}
              />
              <textarea
                rows={2}
                required
                value={negTrigger}
                onChange={(e) => setNegTrigger(e.target.value)}
                placeholder="Điều kiện kích hoạt (VD: Đóng cửa dưới 1.258 với lực bán lan rộng)..."
                className="fin-input w-full rounded-xl bg-white px-3.5 py-2 text-base leading-relaxed text-[#1D1D1F] ring-1 ring-black/[0.08] focus:ring-2 focus:ring-[#FF3B30]/40 focus:outline-none sm:text-sm"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={negTarget}
                  onChange={(e) => setNegTarget(e.target.value)}
                  placeholder="Vùng kiểm định (VD: 1.245–1.250)"
                  className={`${inputClass} font-mono-num`}
                />
                <input
                  type="text"
                  value={negPlan}
                  onChange={(e) => setNegPlan(e.target.value)}
                  placeholder="Kế hoạch phòng thủ"
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* 6. Recommendation Link Multi-Selector */}
          <div className="space-y-3 rounded-2xl bg-[#F5F5F7] p-4 sm:p-5">
            <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-[#1D1D1F] uppercase">
              <Layers className="h-4 w-4 text-[#007AFF]" />
              6. Liên kết trực tiếp với Khuyến nghị cổ phiếu (Recommendation Link)
            </div>
            <p className="text-xs leading-relaxed text-[#6E6E73]">
              Chọn các cổ phiếu nhắc tới trong bản tin để hệ thống tự động hiển thị giá, mục tiêu, cắt lỗ và liên kết sang trang chi tiết cổ phiếu.
            </p>
            <div className="grid max-h-52 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-4">
              {recommendations.map((rec) => {
                const selected = linkedIds.includes(rec.id);
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => toggleLinkedId(rec.id)}
                    className={`flex min-h-[52px] items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-left text-xs transition-all ${
                      selected
                        ? 'bg-[#007AFF]/12 text-[#007AFF] ring-1 ring-[#007AFF]'
                        : 'bg-white text-[#1D1D1F] ring-1 ring-black/[0.06] hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold">
                        {rec.ticker}{' '}
                        <span className="text-xs font-medium">
                          ({rec.action})
                        </span>
                      </div>
                      <div className="font-mono-num text-xs text-[#86868B]">
                        {rec.currentPrice.toFixed(2)} · MT {rec.targetPrice.toFixed(2)}
                      </div>
                    </div>
                    {selected && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex flex-col-reverse gap-3 border-t border-black/[0.06] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {initialData && onDelete && (
                confirmDelete ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={deleting || submitting}
                      onClick={handleDeleteCurrent}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full bg-[#FF3B30] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#D70015] disabled:opacity-50 whitespace-nowrap"
                    >
                      {deleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      {deleting ? 'Đang xóa...' : 'Xác nhận xóa bản tin'}
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[42px] rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-full bg-[#FF3B30]/12 px-4 py-2 text-xs font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/20 disabled:opacity-50 sm:w-auto whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa bản tin này
                  </button>
                )
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={submitting || deleting}
                onClick={onClose}
                className="min-h-[42px] flex-1 rounded-full bg-black/[0.06] px-5 py-2 text-sm font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] disabled:opacity-50 sm:flex-initial"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={submitting || deleting}
                className="min-h-[42px] flex-1 rounded-full bg-[#007AFF] px-6 py-2 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#0066D6] disabled:opacity-50 sm:flex-initial"
              >
                {submitting
                  ? 'Đang lưu...'
                  : initialData
                  ? 'Lưu cập nhật bản tin'
                  : 'Đăng bản tin thị trường'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
