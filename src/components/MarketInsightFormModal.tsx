import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileText,
  Layers,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  buildSuggestedInsightTitle,
  DATA_SESSION_TAG_LABELS,
  detectMentionedRecommendationIds,
  extractAutoSummaryFromContent,
  getDefaultCutoffForType,
  getInsightTypeMeta,
  hasInsightIndexSnapshot,
  hasInsightScenarios,
  INSIGHT_TYPE_ORDER,
  isSectionEnabledForType,
  isUnifiedArticleInsight,
  parseQuickBulletinText,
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

const QUICK_TEMPLATES: Array<{
  id: string;
  label: string;
  content: string;
}> = [
  {
    id: 'brief-3',
    label: 'Sườn 3 ý nhanh',
    content: `• Diễn biến thị trường: \n\n• Nhóm ngành & cổ phiếu tâm điểm: \n\n• Chiến lược hành động: `,
  },
  {
    id: 'closing',
    label: 'Tổng kết cuối phiên',
    content: `• Tổng quan phiên giao dịch: \n\n• Dòng tiền & giao dịch khối ngoại: \n\n• Vùng điểm số đáng chú ý (Hỗ trợ / Kháng cự): \n\n• Khuyến nghị hành động cho phiên tới: `,
  },
  {
    id: 'morning',
    label: 'Kế hoạch đầu ngày / tuần',
    content: `• Bối cảnh vĩ mô & quốc tế: \n\n• Xu hướng thị trường chung: \n\n• Kế hoạch giải ngân & quản trị danh mục: `,
  },
];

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
  const [mainContent, setMainContent] = useState('');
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

  // Optional Index Snapshot toggle & values
  const [attachIndex, setAttachIndex] = useState(false);
  const [indexPanelOpen, setIndexPanelOpen] = useState(false);
  const [vnIndex, setVnIndex] = useState('');
  const [vnIndexChange, setVnIndexChange] = useState('');
  const [vnIndexChangePct, setVnIndexChangePct] = useState('');
  const [vn30, setVn30] = useState('');
  const [vn30Change, setVn30Change] = useState('');
  const [vn30ChangePct, setVn30ChangePct] = useState('');
  const [totalLiquidity, setTotalLiquidity] = useState('');
  const [advancersCount, setAdvancersCount] = useState('');
  const [declinersCount, setDeclinersCount] = useState('');
  const [foreignNet, setForeignNet] = useState('');
  const [supportZones, setSupportZones] = useState('');
  const [resistanceZones, setResistanceZones] = useState('');

  // Optional Advanced Sections (legacy multi-section + 2 scenarios)
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [hasLegacySplitSections, setHasLegacySplitSections] = useState(false);
  const [macroGlobalVietnam, setMacroGlobalVietnam] = useState('');
  const [liquidityBreadthAnalysis, setLiquidityBreadthAnalysis] = useState('');
  const [sectorFlowForeignAnalysis, setSectorFlowForeignAnalysis] = useState('');
  const [supportResistanceNote, setSupportResistanceNote] = useState('');
  const [tradingStrategy, setTradingStrategy] = useState('');
  const [recommendationReviewNote, setRecommendationReviewNote] = useState('');
  const [upcomingEvents, setUpcomingEvents] = useState('');
  const [weeklyPerformanceNote, setWeeklyPerformanceNote] = useState('');

  const [posTitle, setPosTitle] = useState('Kịch bản tích cực');
  const [posTrigger, setPosTrigger] = useState('');
  const [posTarget, setPosTarget] = useState('');
  const [posPlan, setPosPlan] = useState('');

  const [negTitle, setNegTitle] = useState('Kịch bản tiêu cực');
  const [negTrigger, setNegTrigger] = useState('');
  const [negTarget, setNegTarget] = useState('');
  const [negPlan, setNegPlan] = useState('');

  // Linked recommendations
  const [linkedIds, setLinkedIds] = useState<string[]>([]);
  const [showAllTickers, setShowAllTickers] = useState(false);
  const [tickerQuery, setTickerQuery] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [smartNotice, setSmartNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialData) {
      const hasIdx = hasInsightIndexSnapshot(initialData);
      const hasScen = hasInsightScenarios(initialData);
      const unified = isUnifiedArticleInsight(initialData);

      setType(initialData.type);
      setTitle(initialData.title);
      setMainContent(initialData.vnIndexVn30Analysis);
      const autoDerived = extractAutoSummaryFromContent(
        initialData.vnIndexVn30Analysis,
        240
      );
      setSummary(
        unified && initialData.summary.trim() === autoDerived
          ? ''
          : initialData.summary
      );
      setPublishStatus(initialData.publishStatus);
      setSessionDate(initialData.sessionDate);
      setDataCutoffTime(initialData.dataCutoffTime);
      setDataSessionTag(initialData.dataSessionTag);
      setDataSource(initialData.dataSource);
      setAuthor(initialData.author);
      setAuthorRole(initialData.authorRole);

      const s = initialData.indexSnapshot;
      setAttachIndex(hasIdx);
      setIndexPanelOpen(false);
      setVnIndex(hasIdx ? String(s.vnIndex) : '');
      setVnIndexChange(hasIdx ? String(s.vnIndexChange) : '');
      setVnIndexChangePct(hasIdx ? String(s.vnIndexChangePct) : '');
      setVn30(s.vn30 > 0 ? String(s.vn30) : '');
      setVn30Change(s.vn30 > 0 ? String(s.vn30Change) : '');
      setVn30ChangePct(s.vn30 > 0 ? String(s.vn30ChangePct) : '');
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

      const hasSplit = !unified && Boolean(
        initialData.macroGlobalVietnam.trim() ||
          initialData.liquidityBreadthAnalysis.trim() ||
          initialData.sectorFlowForeignAnalysis.trim() ||
          initialData.supportResistanceNote.trim() ||
          initialData.recommendationReviewNote.trim() ||
          initialData.upcomingEvents.trim()
      );
      setHasLegacySplitSections(hasSplit);
      setAdvancedOpen(hasSplit || hasScen);

      setMacroGlobalVietnam(initialData.macroGlobalVietnam);
      setLiquidityBreadthAnalysis(initialData.liquidityBreadthAnalysis);
      setSectorFlowForeignAnalysis(initialData.sectorFlowForeignAnalysis);
      setSupportResistanceNote(initialData.supportResistanceNote);
      setTradingStrategy(initialData.tradingStrategy);
      setRecommendationReviewNote(initialData.recommendationReviewNote);
      setUpcomingEvents(initialData.upcomingEvents);
      setWeeklyPerformanceNote(initialData.weeklyPerformanceNote);

      setPosTitle(initialData.positiveScenario.title || 'Kịch bản tích cực');
      setPosTrigger(initialData.positiveScenario.triggerCondition);
      setPosTarget(initialData.positiveScenario.targetZone);
      setPosPlan(initialData.positiveScenario.actionPlan);

      setNegTitle(initialData.negativeScenario.title || 'Kịch bản tiêu cực');
      setNegTrigger(initialData.negativeScenario.triggerCondition);
      setNegTarget(initialData.negativeScenario.targetZone);
      setNegPlan(initialData.negativeScenario.actionPlan);

      setLinkedIds(initialData.linkedRecommendationIds ?? []);
    } else {
      const defType: MarketInsightType = 'CLOSING_BELL';
      setType(defType);
      setTitle('');
      setMainContent('');
      setSummary('');
      setPublishStatus('PUBLISHED');
      setSessionDate(todayIso);
      setDataCutoffTime(getDefaultCutoffForType(defType, todayIso));
      setDataSessionTag('CUOI_PHIEN');
      setDataSource('HSX / HNX / FiinTrade');
      setAuthor('Hoàng Dự');
      setAuthorRole('Giám đốc Tư vấn Đầu tư');

      setAttachIndex(false);
      setIndexPanelOpen(false);
      setVnIndex('');
      setVnIndexChange('');
      setVnIndexChangePct('');
      setVn30('');
      setVn30Change('');
      setVn30ChangePct('');
      setTotalLiquidity('');
      setAdvancersCount('');
      setDeclinersCount('');
      setForeignNet('');
      setSupportZones('');
      setResistanceZones('');

      setHasLegacySplitSections(false);
      setAdvancedOpen(false);
      setMacroGlobalVietnam('');
      setLiquidityBreadthAnalysis('');
      setSectorFlowForeignAnalysis('');
      setSupportResistanceNote('');
      setTradingStrategy('');
      setRecommendationReviewNote('');
      setUpcomingEvents('');
      setWeeklyPerformanceNote('');

      setPosTitle('Kịch bản tích cực');
      setPosTrigger('');
      setPosTarget('');
      setPosPlan('');

      setNegTitle('Kịch bản tiêu cực');
      setNegTrigger('');
      setNegTarget('');
      setNegPlan('');

      setLinkedIds([]);
    }
    setShowAllTickers(false);
    setTickerQuery('');
    setErrorMsg(null);
    setSmartNotice(null);
    setConfirmDelete(false);
    setDeleting(false);
  }, [isOpen, initialData, todayIso]);

  const parsedHints = useMemo(
    () => parseQuickBulletinText(mainContent),
    [mainContent]
  );

  const detectedIdsInText = useMemo(
    () =>
      detectMentionedRecommendationIds(
        `${title}\n${mainContent}\n${tradingStrategy}`,
        recommendations
      ),
    [title, mainContent, tradingStrategy, recommendations]
  );

  const unlinkedDetectedRecs = useMemo(() => {
    const idSet = new Set(linkedIds);
    const detectedSet = new Set(detectedIdsInText);
    return recommendations.filter(
      (r) => detectedSet.has(r.id) && !idSet.has(r.id)
    );
  }, [detectedIdsInText, linkedIds, recommendations]);

  const compactVisibleRecs = useMemo(() => {
    const q = tickerQuery.trim().toLowerCase();
    if (showAllTickers || q) {
      return recommendations.filter((r) => {
        if (!q) return true;
        return (
          r.ticker.toLowerCase().includes(q) ||
          r.companyName.toLowerCase().includes(q)
        );
      });
    }
    const selectedSet = new Set(linkedIds);
    const detectedSet = new Set(detectedIdsInText);
    const priority = recommendations.filter(
      (r) =>
        r.status === 'OPEN' || selectedSet.has(r.id) || detectedSet.has(r.id)
    );
    return priority.length > 0 ? priority : recommendations.slice(0, 8);
  }, [
    recommendations,
    showAllTickers,
    tickerQuery,
    linkedIds,
    detectedIdsInText,
  ]);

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

  const handleDateChange = (nextDate: string) => {
    setSessionDate(nextDate);
    if (!initialData) {
      setDataCutoffTime(getDefaultCutoffForType(type, nextDate));
    }
  };

  const toggleLinkedId = (id: string) => {
    setLinkedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleApplyDetectedTickers = () => {
    setLinkedIds((prev) =>
      Array.from(new Set([...prev, ...detectedIdsInText])).slice(0, 20)
    );
    setSmartNotice(
      `Đã gắn ${unlinkedDetectedRecs.map((r) => r.ticker).join(', ')} vào bản tin.`
    );
  };

  const handleApplyDetectedMetrics = () => {
    if (parsedHints.detectedVnIndex) {
      setAttachIndex(true);
      setIndexPanelOpen(true);
      setVnIndex(String(parsedHints.detectedVnIndex));
      if (parsedHints.detectedVnIndexChange !== undefined) {
        setVnIndexChange(String(parsedHints.detectedVnIndexChange));
      }
      if (parsedHints.detectedVnIndexChangePct !== undefined) {
        setVnIndexChangePct(String(parsedHints.detectedVnIndexChangePct));
      }
      if (parsedHints.detectedVn30 !== undefined) {
        setVn30(String(parsedHints.detectedVn30));
      }
      if (parsedHints.detectedLiquidityBillion !== undefined) {
        setTotalLiquidity(String(parsedHints.detectedLiquidityBillion));
      }
      if (parsedHints.detectedSupport) {
        setSupportZones(parsedHints.detectedSupport);
      }
      if (parsedHints.detectedResistance) {
        setResistanceZones(parsedHints.detectedResistance);
      }
      setSmartNotice('Đã tự động điền bảng chỉ số từ nội dung bài viết.');
    }
  };

  const handleMainPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (title.trim() !== '' || mainContent.trim() !== '') return;
    const pasted = e.clipboardData.getData('text');
    if (!pasted || pasted.trim().length < 25) return;

    const parsed = parseQuickBulletinText(pasted);
    const autoTickerIds = detectMentionedRecommendationIds(
      pasted,
      recommendations
    );

    if (parsed.suggestedTitle) {
      e.preventDefault();
      setTitle(parsed.suggestedTitle);
      setMainContent(parsed.remainingBody);
      if (autoTickerIds.length > 0) {
        setLinkedIds((prev) =>
          Array.from(new Set([...prev, ...autoTickerIds])).slice(0, 20)
        );
      }
      const notes: string[] = ['Đã tự tách dòng đầu tiên làm Tiêu đề'];
      if (autoTickerIds.length > 0) {
        const names = recommendations
          .filter((r) => autoTickerIds.includes(r.id))
          .map((r) => r.ticker);
        notes.push(`gắn tự động mã ${names.join(', ')}`);
      }
      setSmartNotice(`${notes.join(' và ')}.`);
    } else if (autoTickerIds.length > 0) {
      setLinkedIds((prev) =>
        Array.from(new Set([...prev, ...autoTickerIds])).slice(0, 20)
      );
    }
  };

  const handleInsertTemplate = (templateText: string) => {
    setMainContent((prev) =>
      prev.trim() ? `${prev.trim()}\n\n${templateText}` : templateText
    );
    if (!title.trim()) {
      setTitle(buildSuggestedInsightTitle(type, sessionDate));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanTitle = title.trim();
    const cleanMain = mainContent.trim();
    const effectiveSummary =
      summary.trim() ||
      extractAutoSummaryFromContent(
        cleanMain || tradingStrategy.trim() || macroGlobalVietnam.trim(),
        240
      );

    const effectiveCutoff =
      dataCutoffTime.trim() || getDefaultCutoffForType(type, sessionDate);
    const effectiveSource = dataSource.trim() || 'HSX / HNX / FiinTrade';

    const shouldSaveIndex = attachIndex && Number(vnIndex) > 0;

    const payload: Partial<MarketInsight> = {
      type,
      title: cleanTitle,
      summary: effectiveSummary,
      publishStatus,
      sessionDate: sessionDate.slice(0, 10),
      scheduledWindow: meta.recommendedWindow,
      dataCutoffTime: effectiveCutoff,
      dataSessionTag,
      dataSource: effectiveSource,
      author: author.trim() || 'Hoàng Dự',
      authorRole: authorRole.trim(),
      indexSnapshot: shouldSaveIndex
        ? {
            vnIndex: Number(vnIndex) || 0,
            vnIndexChange: Number(vnIndexChange) || 0,
            vnIndexChangePct: Number(vnIndexChangePct) || 0,
            vn30: Number(vn30) > 0 ? Number(vn30) : 0,
            vn30Change: Number(vn30Change) || 0,
            vn30ChangePct: Number(vn30ChangePct) || 0,
            ...(totalLiquidity.trim() !== '' &&
            Number.isFinite(Number(totalLiquidity))
              ? { totalLiquidityBillionVnd: Number(totalLiquidity) }
              : {}),
            ...(advancersCount.trim() !== '' &&
            Number.isFinite(Number(advancersCount))
              ? { advancersCount: Number(advancersCount) }
              : {}),
            ...(declinersCount.trim() !== '' &&
            Number.isFinite(Number(declinersCount))
              ? { declinersCount: Number(declinersCount) }
              : {}),
            ...(foreignNet.trim() !== '' && Number.isFinite(Number(foreignNet))
              ? { foreignNetBillionVnd: Number(foreignNet) }
              : {}),
            supportZones: supportZones.trim(),
            resistanceZones: resistanceZones.trim(),
          }
        : {
            vnIndex: 0,
            vnIndexChange: 0,
            vnIndexChangePct: 0,
            vn30: 0,
            vn30Change: 0,
            vn30ChangePct: 0,
            supportZones: '',
            resistanceZones: '',
          },
      macroGlobalVietnam: macroGlobalVietnam.trim(),
      vnIndexVn30Analysis: cleanMain,
      liquidityBreadthAnalysis: liquidityBreadthAnalysis.trim(),
      sectorFlowForeignAnalysis: sectorFlowForeignAnalysis.trim(),
      supportResistanceNote: supportResistanceNote.trim(),
      positiveScenario: posTrigger.trim()
        ? {
            title: posTitle.trim() || 'Kịch bản tích cực',
            triggerCondition: posTrigger.trim(),
            targetZone: posTarget.trim(),
            actionPlan: posPlan.trim(),
          }
        : {
            title: '',
            triggerCondition: '',
            targetZone: '',
            actionPlan: '',
          },
      negativeScenario: negTrigger.trim()
        ? {
            title: negTitle.trim() || 'Kịch bản tiêu cực',
            triggerCondition: negTrigger.trim(),
            targetZone: negTarget.trim(),
            actionPlan: negPlan.trim(),
          }
        : {
            title: '',
            triggerCondition: '',
            targetZone: '',
            actionPlan: '',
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
    'apple-input min-h-[42px] w-full rounded-xl px-3.5 py-2 text-base sm:text-sm';

  return (
    <div
      className="apple-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="insight-modal-title"
    >
      <div className="apple-sheet-panel pb-safe flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[26px] sm:rounded-[26px]">
        <div className="mx-auto mt-2.5 h-1.5 w-9 rounded-full bg-white/20 sm:hidden" />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2
              id="insight-modal-title"
              className="font-display text-lg font-bold tracking-tight text-[#F5F5F7]"
            >
              {initialData ? 'Chỉnh sửa bản tin' : 'Soạn nhanh bản tin thị trường'}
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1A6]">
              Chỉ cần nhập Tiêu đề và Nội dung (hoặc dán nguyên bài từ Zalo / Facebook) là có thể đăng ngay.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.1] text-[#A1A1A6] transition-colors hover:bg-white/[0.18] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="fin-scrollbar flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5"
        >
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-[#FF453A]/35 bg-[#FF453A]/14 px-4 py-3 text-sm font-semibold text-[#FF6961]"
            >
              {errorMsg}
            </div>
          )}

          {smartNotice && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#0A84FF]/30 bg-[#0A84FF]/12 px-4 py-2.5 text-xs font-medium text-[#64D2FF]">
              <span>{smartNotice}</span>
              <button
                type="button"
                onClick={() => setSmartNotice(null)}
                className="text-[#A1A1A6] hover:text-white"
                aria-label="Ẩn thông báo"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Compact Top Bar: Type Segmented Control + Date + Publish Status */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Loại bản tin"
              className="apple-segmented no-scrollbar inline-flex w-full items-center gap-0.5 overflow-x-auto rounded-[11px] sm:w-fit"
            >
              {INSIGHT_TYPE_ORDER.map((t) => {
                const m = getInsightTypeMeta(t);
                const selected = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTypeChange(t)}
                    className={`shrink-0 rounded-[8px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                      selected
                        ? 'apple-segment-active'
                        : 'text-[#A1A1A6] hover:text-white'
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                required
                aria-label="Ngày bản tin"
                value={sessionDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="apple-input font-mono-num min-h-[36px] rounded-[10px] px-3 py-1 text-xs font-semibold"
              />
              <select
                aria-label="Trạng thái hiển thị"
                value={publishStatus}
                onChange={(e) =>
                  setPublishStatus(e.target.value as PublishStatus)
                }
                className="apple-input min-h-[36px] rounded-[10px] px-3 py-1 text-xs font-semibold"
              >
                <option value="PUBLISHED">Công khai</option>
                <option value="DRAFT">Lưu nháp</option>
              </select>
            </div>
          </div>

          {/* Field 1: Headline */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="quick-insight-title"
                className="text-xs font-semibold text-[#F5F5F7]"
              >
                Tiêu đề bản tin *
              </label>
              <button
                type="button"
                onClick={() =>
                  setTitle(buildSuggestedInsightTitle(type, sessionDate))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] transition-colors hover:text-[#409CFF]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Điền tiêu đề gợi ý
              </button>
            </div>
            <input
              id="quick-insight-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`VD: ${buildSuggestedInsightTitle(type, sessionDate)}`}
              className="apple-input min-h-[46px] w-full rounded-xl px-4 py-2.5 text-base font-semibold text-white"
            />
          </div>

          {/* Field 2: Unified Single Editor */}
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="quick-insight-body"
                className="text-xs font-semibold text-[#F5F5F7]"
              >
                Nội dung bản tin *
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleInsertTemplate(tpl.content)}
                    className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 text-[11px] font-semibold text-[#A1A1A6] transition-colors hover:bg-white/[0.14] hover:text-white"
                  >
                    <FileText className="h-3 w-3 text-[#0A84FF]" />
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              id="quick-insight-body"
              rows={10}
              value={mainContent}
              onPaste={handleMainPaste}
              onChange={(e) => setMainContent(e.target.value)}
              placeholder="Viết tự nhiên hoặc dán nguyên bài nhận định thị trường vào đây (diễn biến phiên, nhóm ngành chú ý, chiến lược hành động...). Hệ thống tự tạo tóm tắt, tự nhận diện mã cổ phiếu và xuất sẵn bài Facebook/Zalo."
              className="apple-input min-h-[230px] w-full rounded-2xl px-4 py-3 text-base leading-relaxed text-[#F5F5F7] sm:text-[15px]"
            />

            {/* Smart Auto-Detect Action Chips */}
            {(unlinkedDetectedRecs.length > 0 ||
              (parsedHints.detectedVnIndex && !attachIndex)) && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {unlinkedDetectedRecs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleApplyDetectedTickers}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#0A84FF]/35 bg-[#0A84FF]/14 px-3 py-1 text-xs font-semibold text-[#64D2FF] transition-colors hover:bg-[#0A84FF]/24"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Phát hiện mã trong bài:{' '}
                    <strong>
                      {unlinkedDetectedRecs.map((r) => r.ticker).join(', ')}
                    </strong>{' '}
                    · Bấm để gắn
                  </button>
                )}

                {parsedHints.detectedVnIndex && !attachIndex && (
                  <button
                    type="button"
                    onClick={handleApplyDetectedMetrics}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#30D158]/35 bg-[#30D158]/14 px-3 py-1 text-xs font-semibold text-[#30D158] transition-colors hover:bg-[#30D158]/24"
                  >
                    <TrendingUp className="h-3.5 w-3.5" />
                    Phát hiện VN-Index {parsedHints.detectedVnIndex} trong bài · Đính kèm thẻ chỉ số
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Compact Stock Recommendation Chips */}
          {recommendations.length > 0 && (
            <div className="space-y-2 border-t border-white/[0.08] pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A1A1A6]">
                  <Layers className="h-3.5 w-3.5 text-[#0A84FF]" />
                  Gắn mã cổ phiếu liên kết
                  {linkedIds.length > 0 && (
                    <span className="rounded-full bg-[#0A84FF]/20 px-2 py-0.5 text-[11px] font-bold text-[#409CFF]">
                      Đã chọn {linkedIds.length}
                    </span>
                  )}
                </span>

                <div className="flex items-center gap-2">
                  {showAllTickers && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-[#8E8E93]" />
                      <input
                        type="search"
                        value={tickerQuery}
                        onChange={(e) => setTickerQuery(e.target.value)}
                        placeholder="Tìm mã..."
                        className="apple-input h-7 w-32 rounded-full pr-2.5 pl-7 text-xs"
                      />
                    </div>
                  )}
                  {recommendations.length > compactVisibleRecs.length &&
                    !showAllTickers && (
                      <button
                        type="button"
                        onClick={() => setShowAllTickers(true)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#409CFF]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Xem tất cả ({recommendations.length} mã)
                      </button>
                    )}
                </div>
              </div>

              <div className="fin-scrollbar flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {compactVisibleRecs.map((rec) => {
                  const selected = linkedIds.includes(rec.id);
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => toggleLinkedId(rec.id)}
                      className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                        selected
                          ? 'bg-[#0A84FF] text-white'
                          : 'bg-[#2C2C2E] text-[#F5F5F7] hover:bg-[#3A3A3C]'
                      }`}
                    >
                      <span>{rec.ticker}</span>
                      <span
                        className={`font-mono-num text-[11px] ${
                          selected ? 'text-white/85' : 'text-[#8E8E93]'
                        }`}
                      >
                        {rec.currentPrice.toFixed(2)}
                      </span>
                      {selected && <Check className="h-3 w-3 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Collapsible 1: Index Snapshot */}
          <div className="border-t border-white/[0.08] pt-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const nextOpen = !indexPanelOpen;
                  setIndexPanelOpen(nextOpen);
                  if (nextOpen && !attachIndex) {
                    setAttachIndex(true);
                  }
                }}
                className="flex flex-1 items-center justify-between gap-2 py-1.5 text-left text-xs font-semibold text-[#A1A1A6] transition-colors hover:text-white"
              >
                <span className="inline-flex items-center gap-2">
                  <TrendingUp className="h-3.5 w-3.5 text-[#30D158]" />
                  <span>Bảng chỉ số VN-Index / VN30 &amp; Hỗ trợ - Kháng cự</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      attachIndex && Number(vnIndex) > 0
                        ? 'bg-[#30D158]/18 text-[#30D158]'
                        : 'bg-white/[0.07] text-[#8E8E93]'
                    }`}
                  >
                    {attachIndex && Number(vnIndex) > 0
                      ? `Đang bật (${vnIndex})`
                      : 'Tùy chọn · Không bắt buộc'}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 transition-transform ${
                    indexPanelOpen ? 'rotate-180 text-white' : ''
                  }`}
                />
              </button>

              {attachIndex && (
                <button
                  type="button"
                  onClick={() => {
                    setAttachIndex(false);
                    setIndexPanelOpen(false);
                  }}
                  className="text-[11px] font-semibold text-[#FF453A] hover:underline"
                >
                  Bỏ đính kèm
                </button>
              )}
            </div>

            {indexPanelOpen && (
              <div className="apple-well mt-2.5 space-y-3 rounded-2xl p-4">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      VN-Index
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={vnIndex}
                      onChange={(e) => {
                        setVnIndex(e.target.value);
                        setAttachIndex(Number(e.target.value) > 0);
                      }}
                      placeholder="1275.50"
                      className={`${inputClass} font-mono-num font-bold`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      +/- Điểm
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={vnIndexChange}
                      onChange={(e) => setVnIndexChange(e.target.value)}
                      placeholder="+8.40"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      +/- %
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={vnIndexChangePct}
                      onChange={(e) => setVnIndexChangePct(e.target.value)}
                      placeholder="+0.66"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      VN30
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={vn30}
                      onChange={(e) => setVn30(e.target.value)}
                      placeholder="1340.20"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      VN30 +/-
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={vn30Change}
                      onChange={(e) => setVn30Change(e.target.value)}
                      placeholder="+9.10"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      VN30 %
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={vn30ChangePct}
                      onChange={(e) => setVn30ChangePct(e.target.value)}
                      placeholder="+0.68"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      Thanh khoản (Tỷ)
                    </label>
                    <input
                      type="number"
                      step="1"
                      value={totalLiquidity}
                      onChange={(e) => setTotalLiquidity(e.target.value)}
                      placeholder="18500"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      Khối ngoại (Tỷ)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={foreignNet}
                      onChange={(e) => setForeignNet(e.target.value)}
                      placeholder="-145"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      Vùng hỗ trợ
                    </label>
                    <input
                      type="text"
                      value={supportZones}
                      onChange={(e) => setSupportZones(e.target.value)}
                      placeholder="1.255 – 1.260"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                      Vùng kháng cự
                    </label>
                    <input
                      type="text"
                      value={resistanceZones}
                      onChange={(e) => setResistanceZones(e.target.value)}
                      placeholder="1.285 – 1.295"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Optional Collapsible 2: Scenarios & Advanced Metadata */}
          <div className="border-t border-white/[0.08] pt-3">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-xs font-semibold text-[#A1A1A6] transition-colors hover:text-white"
            >
              <span className="inline-flex items-center gap-2">
                <span>
                  Tùy chọn nâng cao (Tóm tắt riêng, 2 Kịch bản đối chiếu &amp; Nguồn số liệu)
                </span>
                <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-bold text-[#8E8E93]">
                  Không bắt buộc
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform ${
                  advancedOpen ? 'rotate-180 text-white' : ''
                }`}
              />
            </button>

            {advancedOpen && (
              <div className="mt-2.5 space-y-4">
                <div className="apple-well space-y-3 rounded-2xl p-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#A1A1A6]">
                      Tóm tắt riêng (để trống sẽ tự lấy 2 câu đầu của bài viết)
                    </label>
                    <textarea
                      rows={2}
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      placeholder="Tóm tắt ngắn hiển thị ngoài danh sách..."
                      className="apple-input w-full rounded-xl px-3.5 py-2 text-sm leading-relaxed"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#A1A1A6]">
                      Khung Chiến lược hành động nổi bật riêng (tùy chọn)
                    </label>
                    <textarea
                      rows={2}
                      value={tradingStrategy}
                      onChange={(e) => setTradingStrategy(e.target.value)}
                      placeholder="Nếu muốn tách riêng một hộp Chiến lược nổi bật ở cuối bài..."
                      className="apple-input w-full rounded-xl px-3.5 py-2 text-sm leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                        Thời điểm chốt số liệu
                      </label>
                      <input
                        type="text"
                        value={dataCutoffTime}
                        onChange={(e) => setDataCutoffTime(e.target.value)}
                        className={`${inputClass} font-mono-num`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                        Phân loại phiên
                      </label>
                      <select
                        value={dataSessionTag}
                        onChange={(e) =>
                          setDataSessionTag(
                            e.target.value as MarketDataSessionTag
                          )
                        }
                        className={`${inputClass} font-semibold`}
                      >
                        {(
                          Object.keys(
                            DATA_SESSION_TAG_LABELS
                          ) as MarketDataSessionTag[]
                        ).map((tag) => (
                          <option key={tag} value={tag}>
                            {DATA_SESSION_TAG_LABELS[tag]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                        Nguồn dữ liệu
                      </label>
                      <input
                        type="text"
                        value={dataSource}
                        onChange={(e) => setDataSource(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Optional 2 Scenarios */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="space-y-2 rounded-2xl border border-[#30D158]/25 bg-[#30D158]/[0.08] p-3.5">
                    <div className="text-xs font-bold text-[#30D158]">
                      Kịch bản tích cực (Tùy chọn)
                    </div>
                    <input
                      type="text"
                      value={posTitle}
                      onChange={(e) => setPosTitle(e.target.value)}
                      placeholder="Tên kịch bản tích cực"
                      className={`${inputClass} font-semibold`}
                    />
                    <textarea
                      rows={2}
                      value={posTrigger}
                      onChange={(e) => setPosTrigger(e.target.value)}
                      placeholder="Điều kiện kích hoạt (bỏ trống nếu không dùng 2 kịch bản)..."
                      className="apple-input w-full rounded-xl px-3.5 py-2 text-sm leading-relaxed"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={posTarget}
                        onChange={(e) => setPosTarget(e.target.value)}
                        placeholder="Vùng mục tiêu"
                        className={`${inputClass} font-mono-num`}
                      />
                      <input
                        type="text"
                        value={posPlan}
                        onChange={(e) => setPosPlan(e.target.value)}
                        placeholder="Hành động"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="space-y-2 rounded-2xl border border-[#FF453A]/25 bg-[#FF453A]/[0.08] p-3.5">
                    <div className="text-xs font-bold text-[#FF453A]">
                      Kịch bản tiêu cực (Tùy chọn)
                    </div>
                    <input
                      type="text"
                      value={negTitle}
                      onChange={(e) => setNegTitle(e.target.value)}
                      placeholder="Tên kịch bản tiêu cực"
                      className={`${inputClass} font-semibold`}
                    />
                    <textarea
                      rows={2}
                      value={negTrigger}
                      onChange={(e) => setNegTrigger(e.target.value)}
                      placeholder="Điều kiện kích hoạt (bỏ trống nếu không dùng 2 kịch bản)..."
                      className="apple-input w-full rounded-xl px-3.5 py-2 text-sm leading-relaxed"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={negTarget}
                        onChange={(e) => setNegTarget(e.target.value)}
                        placeholder="Vùng kiểm định"
                        className={`${inputClass} font-mono-num`}
                      />
                      <input
                        type="text"
                        value={negPlan}
                        onChange={(e) => setNegPlan(e.target.value)}
                        placeholder="Phòng thủ"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Preserve legacy split sections only when editing an older multi-box bulletin */}
                {hasLegacySplitSections && (
                  <div className="apple-well space-y-3 rounded-2xl p-4">
                    <div className="text-xs font-bold text-[#F5F5F7]">
                      Các mục chi tiết của bản tin cũ
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {isSectionEnabledForType(type, 'macroGlobalVietnam') && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                            Vĩ mô Việt Nam &amp; Thế giới
                          </label>
                          <textarea
                            rows={2}
                            value={macroGlobalVietnam}
                            onChange={(e) =>
                              setMacroGlobalVietnam(e.target.value)
                            }
                            className="apple-input w-full rounded-xl px-3 py-2 text-sm"
                          />
                        </div>
                      )}
                      {isSectionEnabledForType(type, 'liquidityBreadth') && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                            Thanh khoản &amp; Độ rộng
                          </label>
                          <textarea
                            rows={2}
                            value={liquidityBreadthAnalysis}
                            onChange={(e) =>
                              setLiquidityBreadthAnalysis(e.target.value)
                            }
                            className="apple-input w-full rounded-xl px-3 py-2 text-sm"
                          />
                        </div>
                      )}
                      {isSectionEnabledForType(type, 'sectorFlowForeign') && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                            Dòng tiền ngành &amp; Khối ngoại
                          </label>
                          <textarea
                            rows={2}
                            value={sectorFlowForeignAnalysis}
                            onChange={(e) =>
                              setSectorFlowForeignAnalysis(e.target.value)
                            }
                            className="apple-input w-full rounded-xl px-3 py-2 text-sm"
                          />
                        </div>
                      )}
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                          Nhận xét Hỗ trợ / Kháng cự
                        </label>
                        <textarea
                          rows={2}
                          value={supportResistanceNote}
                          onChange={(e) =>
                            setSupportResistanceNote(e.target.value)
                          }
                          className="apple-input w-full rounded-xl px-3 py-2 text-sm"
                        />
                      </div>
                      {isSectionEnabledForType(type, 'recommendationReview') && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                            Đánh giá khuyến nghị
                          </label>
                          <textarea
                            rows={2}
                            value={recommendationReviewNote}
                            onChange={(e) =>
                              setRecommendationReviewNote(e.target.value)
                            }
                            className="apple-input w-full rounded-xl px-3 py-2 text-sm"
                          />
                        </div>
                      )}
                      {isSectionEnabledForType(type, 'upcomingEvents') && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#A1A1A6]">
                            Sự kiện kinh tế sắp tới
                          </label>
                          <textarea
                            rows={2}
                            value={upcomingEvents}
                            onChange={(e) => setUpcomingEvents(e.target.value)}
                            className="apple-input w-full rounded-xl px-3 py-2 text-sm"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Buttons */}
          <div className="flex flex-col-reverse gap-3 border-t border-white/[0.08] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {initialData && onDelete && (
                confirmDelete ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={deleting || submitting}
                      onClick={handleDeleteCurrent}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full bg-[#FF3B30] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#FF453A] disabled:opacity-50 whitespace-nowrap"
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
                      className="apple-btn-secondary min-h-[42px] rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-full border border-[#FF453A]/30 bg-[#FF453A]/14 px-4 py-2 text-xs font-semibold text-[#FF453A] transition-colors hover:bg-[#FF453A]/22 disabled:opacity-50 sm:w-auto whitespace-nowrap"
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
                className="apple-btn-secondary min-h-[42px] flex-1 rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-50 sm:flex-initial"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting || deleting}
                className="apple-btn-primary min-h-[42px] flex-1 rounded-full px-6 py-2 text-sm font-semibold disabled:opacity-50 sm:flex-initial"
              >
                {submitting
                  ? 'Đang lưu...'
                  : initialData
                    ? 'Lưu cập nhật'
                    : 'Đăng bản tin ngay'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
