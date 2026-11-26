import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Sparkles, X } from 'lucide-react';
import {
  ExchangeCode,
  LEGACY_SECTORS,
  PublishStatus,
  Recommendation,
  RecommendationAction,
  Sector,
  STANDARD_SECTORS,
} from '../domain/types';
import {
  calculateDownsideRiskPct,
  calculateRiskRewardRatio,
  calculateUpsideToTargetPct,
  validateRecommendationInput,
} from '../domain/rules';
import { formatVnDateTime, requestAiThesisAndRisks } from '../api';

interface RecommendationFormModalProps {
  isOpen: boolean;
  initialData?: Recommendation | null;
  onClose: () => void;
  onSubmit: (
    payload: Partial<Recommendation> & { forceReopen?: boolean },
    editingId?: string
  ) => Promise<void>;
}

export const RecommendationFormModal: React.FC<RecommendationFormModalProps> = ({
  isOpen,
  initialData,
  onClose,
  onSubmit,
}) => {
  const [ticker, setTicker] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [exchange, setExchange] = useState<ExchangeCode>('HOSE');
  const [sector, setSector] = useState<Sector>('Ngân hàng');
  const [action, setAction] = useState<RecommendationAction>('MUA');
  const [publishStatus, setPublishStatus] = useState<PublishStatus>('PUBLISHED');
  const [buyZoneMin, setBuyZoneMin] = useState('25.00');
  const [buyZoneMax, setBuyZoneMax] = useState('26.00');
  const [basePrice, setBasePrice] = useState('25.50');
  const [currentPrice, setCurrentPrice] = useState('25.50');
  const [targetPrice, setTargetPrice] = useState('29.00');
  const [stopLossPrice, setStopLossPrice] = useState('23.80');
  const [thesis, setThesis] = useState('');
  const [risks, setRisks] = useState('');
  const [forceReopen, setForceReopen] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiMeta, setAiMeta] = useState<{
    generatedAt: string;
    sources: Array<{ title: string; uri: string }>;
    livePrice?: number;
    priceSource?: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrors([]);
    setForceReopen(false);
    setAiGenerating(false);
    setAiError('');
    setAiMeta(null);
    if (initialData) {
      setTicker(initialData.ticker);
      setCompanyName(initialData.companyName);
      setExchange(initialData.exchange);
      setSector(initialData.sector);
      setAction(initialData.action);
      setPublishStatus(initialData.publishStatus);
      setBuyZoneMin(String(initialData.buyZoneMin));
      setBuyZoneMax(String(initialData.buyZoneMax));
      setBasePrice(String(initialData.basePrice));
      setCurrentPrice(String(initialData.currentPrice));
      setTargetPrice(String(initialData.targetPrice));
      setStopLossPrice(String(initialData.stopLossPrice));
      setThesis(initialData.thesis);
      setRisks(initialData.risks);
    } else {
      setTicker('');
      setCompanyName('');
      setExchange('HOSE');
      setSector('Ngân hàng');
      setAction('MUA');
      setPublishStatus('PUBLISHED');
      setBuyZoneMin('');
      setBuyZoneMax('');
      setBasePrice('');
      setCurrentPrice('');
      setTargetPrice('');
      setStopLossPrice('');
      setThesis('');
      setRisks('');
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleAiGenerate = async () => {
    const cleanTicker = ticker.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,6}$/.test(cleanTicker)) {
      setAiError(
        'Vui lòng nhập mã cổ phiếu hợp lệ (2–6 ký tự, ví dụ: HPG, VCB, FPT) trước khi tạo nội dung AI.'
      );
      return;
    }

    setAiGenerating(true);
    setAiError('');
    try {
      const res = await requestAiThesisAndRisks({
        ticker: cleanTicker,
        companyName: companyName.trim() || undefined,
        exchange,
        sector,
        action,
        basePrice: Number(basePrice) > 0 ? Number(basePrice) : undefined,
        currentPrice: Number(currentPrice) > 0 ? Number(currentPrice) : undefined,
        targetPrice: Number(targetPrice) > 0 ? Number(targetPrice) : undefined,
        stopLossPrice: Number(stopLossPrice) > 0 ? Number(stopLossPrice) : undefined,
        buyZoneMin: Number(buyZoneMin) > 0 ? Number(buyZoneMin) : undefined,
        buyZoneMax: Number(buyZoneMax) > 0 ? Number(buyZoneMax) : undefined,
      });

      setThesis(res.thesis);
      setRisks(res.risks);
      if (!currentPrice.trim() && typeof res.livePrice === 'number' && res.livePrice > 0) {
        setCurrentPrice(res.livePrice.toFixed(2));
      }
      setAiMeta({
        generatedAt: res.generatedAt,
        sources: res.sources,
        livePrice: res.livePrice,
        priceSource: res.priceSource,
      });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Không thể tạo nội dung AI theo thời gian thực vào lúc này.'
      );
    } finally {
      setAiGenerating(false);
    }
  };

  const numBase = Number(basePrice);
  const numTarget = Number(targetPrice);
  const numStop = Number(stopLossPrice);
  const previewUpside =
    numBase > 0 && numTarget > 0
      ? calculateUpsideToTargetPct(action, numBase, numTarget)
      : null;
  const previewRisk =
    numBase > 0 && numStop > 0
      ? calculateDownsideRiskPct(action, numBase, numStop)
      : null;
  const previewRR =
    numBase > 0 && numTarget > 0 && numStop > 0
      ? calculateRiskRewardRatio(action, numBase, numTarget, numStop)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = {
      ticker: ticker.trim().toUpperCase(),
      companyName: companyName.trim(),
      action,
      buyZoneMin: Number(buyZoneMin),
      buyZoneMax: Number(buyZoneMax),
      basePrice: Number(basePrice),
      currentPrice: Number(currentPrice || basePrice),
      targetPrice: Number(targetPrice),
      stopLossPrice: Number(stopLossPrice),
      thesis: thesis.trim(),
    };

    const validationErrors = validateRecommendationInput(parsed);
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    setErrors([]);
    try {
      await onSubmit(
        {
          ...parsed,
          exchange,
          sector,
          publishStatus,
          risks: risks.trim() || 'Biến động chung của thị trường và thanh khoản ngành.',
          forceReopen,
        },
        initialData?.id
      );
      onClose();
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Không thể lưu khuyến nghị.']);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rec-modal-title"
    >
      <div className="pb-safe flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 id="rec-modal-title" className="font-display text-lg font-bold text-slate-900">
              {initialData
                ? `Chỉnh sửa khuyến nghị ${initialData.ticker}`
                : 'Tạo khuyến nghị mới'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Hệ thống tự động kiểm tra quy tắc Đạt mục tiêu / Cắt lỗ ngay sau khi lưu.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu khuyến nghị"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {errors.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <ul className="list-disc space-y-1 pl-4">
                {errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="rec-ticker" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Mã cổ phiếu
              </label>
              <input
                id="rec-ticker"
                type="text"
                value={ticker}
                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                placeholder="Ví dụ: VNM"
                className="fin-input min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base font-semibold uppercase text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="rec-company" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Tên doanh nghiệp
              </label>
              <input
                id="rec-company"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Ví dụ: Công ty Cổ phần Sữa Việt Nam"
                className="fin-input min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="rec-action" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Khuyến nghị
              </label>
              <select
                id="rec-action"
                value={action}
                onChange={(e) => setAction(e.target.value as RecommendationAction)}
                className="fin-input min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base font-semibold text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              >
                <option value="MUA">MUA</option>
                <option value="BAN">BÁN</option>
              </select>
            </div>

            <div>
              <label htmlFor="rec-exchange" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Sàn giao dịch
              </label>
              <select
                id="rec-exchange"
                value={exchange}
                onChange={(e) => setExchange(e.target.value as ExchangeCode)}
                className="fin-input min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              >
                <option value="HOSE">HOSE</option>
                <option value="HNX">HNX</option>
                <option value="UPCOM">UPCOM</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="rec-sector" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Ngành
              </label>
              <select
                id="rec-sector"
                value={sector}
                onChange={(e) => setSector(e.target.value as Sector)}
                className="fin-input min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              >
                <optgroup label="Danh sách ngành">
                  {STANDARD_SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Ngành hiện có khác">
                  {LEGACY_SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4">
            <div>
              <label htmlFor="rec-base" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Giá khuyến nghị (nghìn đồng)
              </label>
              <input
                id="rec-base"
                type="number"
                step="0.01"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                placeholder="25.50"
                className="fin-input font-mono-num min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="rec-current" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Giá hiện tại (nghìn đồng)
              </label>
              <input
                id="rec-current"
                type="number"
                step="0.01"
                value={currentPrice}
                onChange={(e) => setCurrentPrice(e.target.value)}
                placeholder="25.50"
                className="fin-input font-mono-num min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="rec-target" className="mb-1.5 block text-xs font-semibold text-emerald-700">
                Giá mục tiêu
              </label>
              <input
                id="rec-target"
                type="number"
                step="0.01"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                placeholder="29.00"
                className="fin-input font-mono-num min-h-[44px] w-full rounded-xl border border-emerald-300 px-3.5 py-2 text-base text-slate-900 focus:border-emerald-600 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="rec-stoploss" className="mb-1.5 block text-xs font-semibold text-rose-700">
                Mức cắt lỗ
              </label>
              <input
                id="rec-stoploss"
                type="number"
                step="0.01"
                value={stopLossPrice}
                onChange={(e) => setStopLossPrice(e.target.value)}
                placeholder="23.80"
                className="fin-input font-mono-num min-h-[44px] w-full rounded-xl border border-rose-300 px-3.5 py-2 text-base text-slate-900 focus:border-rose-600 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="rec-zone-min" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Vùng mua từ
              </label>
              <input
                id="rec-zone-min"
                type="number"
                step="0.01"
                value={buyZoneMin}
                onChange={(e) => setBuyZoneMin(e.target.value)}
                placeholder="24.80"
                className="fin-input font-mono-num min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="rec-zone-max" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Vùng mua đến
              </label>
              <input
                id="rec-zone-max"
                type="number"
                step="0.01"
                value={buyZoneMax}
                onChange={(e) => setBuyZoneMax(e.target.value)}
                placeholder="26.00"
                className="fin-input font-mono-num min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          {previewUpside !== null && previewRisk !== null && previewRR !== null && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="text-slate-600">
                Kỳ vọng mục tiêu:{' '}
                <strong className="font-mono-num text-emerald-700">
                  +{previewUpside.toFixed(2)}%
                </strong>
              </span>
              <span className="text-slate-600">
                Rủi ro cắt lỗ:{' '}
                <strong className="font-mono-num text-rose-600">
                  -{previewRisk.toFixed(2)}%
                </strong>
              </span>
              <span className="text-slate-600">
                Tỷ lệ lợi nhuận trên rủi ro:{' '}
                <strong className="font-mono-num text-slate-900">1 : {previewRR.toFixed(2)}</strong>
              </span>
            </div>
          )}

          <div>
            <label htmlFor="rec-publish" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Trạng thái công bố
            </label>
            <select
              id="rec-publish"
              value={publishStatus}
              onChange={(e) => setPublishStatus(e.target.value as PublishStatus)}
              className="fin-input min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
            >
              <option value="PUBLISHED">Công bố ngay</option>
              <option value="DRAFT">Lưu nháp nội bộ</option>
            </select>
          </div>

          <div className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-blue-50/85 via-white to-slate-50 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm font-bold text-[#004E8E]">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>Trợ lý AI viết Luận điểm &amp; Rủi ro theo thời gian thực</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Tự động tìm kiếm tin tức, KQKD mới nhất, định giá và bối cảnh ngành hiện tại cho mã{' '}
                  <span className="font-semibold text-slate-800">
                    {ticker.trim() || '...'}
                  </span>
                  .
                </p>
              </div>
              <button
                type="button"
                disabled={aiGenerating}
                onClick={handleAiGenerate}
                className="fin-btn-3d inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 sm:w-auto"
              >
                {aiGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Đang tìm dữ liệu thời gian thực...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    AI viết Luận điểm &amp; Rủi ro
                  </>
                )}
              </button>
            </div>

            {aiError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {aiError}
              </div>
            )}

            {aiMeta && (
              <div className="mt-3 space-y-2 border-t border-blue-100 pt-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-emerald-700">
                    Đã điền Luận điểm &amp; Rủi ro lúc {formatVnDateTime(aiMeta.generatedAt)}
                  </span>
                  {typeof aiMeta.livePrice === 'number' && (
                    <span className="font-mono-num rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-800">
                      Giá tham chiếu {aiMeta.livePrice.toFixed(2)} ({aiMeta.priceSource})
                    </span>
                  )}
                </div>
                {aiMeta.sources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-700">Nguồn thời gian thực:</span>
                    {aiMeta.sources.map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-[#004E8E] hover:border-[#004E8E]"
                      >
                        <span className="max-w-[200px] truncate">{src.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="rec-thesis" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Luận điểm đầu tư
            </label>
            <textarea
              id="rec-thesis"
              rows={4}
              value={thesis}
              onChange={(e) => setThesis(e.target.value)}
              placeholder="Trình bày động lực tăng trưởng, định giá và tín hiệu kỹ thuật chính hoặc bấm AI viết Luận điểm & Rủi ro..."
              className="fin-input w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base leading-relaxed text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="rec-risks" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Rủi ro cần lưu ý
            </label>
            <textarea
              id="rec-risks"
              rows={3}
              value={risks}
              onChange={(e) => setRisks(e.target.value)}
              placeholder="Ví dụ: Biến động tỷ giá hoặc áp lực bán ròng khối ngoại"
              className="fin-input w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base leading-relaxed text-slate-900 focus:border-[#004E8E] focus:outline-none sm:text-sm"
            />
          </div>

          {initialData && initialData.status !== 'OPEN' && (
            <label className="flex min-h-[44px] items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={forceReopen}
                onChange={(e) => setForceReopen(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#004E8E]"
              />
              <span>Mở lại trạng thái Đang mở để đánh giá lại theo mức giá mới</span>
            </label>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:flex-initial"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="fin-btn-3d min-h-[44px] flex-1 rounded-xl px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:flex-initial"
            >
              {submitting
                ? 'Đang lưu...'
                : initialData
                  ? 'Lưu thay đổi'
                  : publishStatus === 'PUBLISHED'
                    ? 'Công bố khuyến nghị'
                    : 'Lưu bản nháp'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
