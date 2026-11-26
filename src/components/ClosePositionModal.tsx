import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { Recommendation } from '../domain/types';
import { calculateReturnPct, getDefaultCloseOutcome } from '../domain/rules';

interface ClosePositionModalProps {
  isOpen: boolean;
  recommendation: Recommendation | null;
  onClose: () => void;
  onConfirm: (
    id: string,
    outcome: 'TARGET_HIT' | 'STOP_LOSS',
    closePrice: number
  ) => Promise<void>;
}

export const ClosePositionModal: React.FC<ClosePositionModalProps> = ({
  isOpen,
  recommendation,
  onClose,
  onConfirm,
}) => {
  const [selectedOutcome, setSelectedOutcome] = useState<'TARGET_HIT' | 'STOP_LOSS'>('TARGET_HIT');
  const [priceInput, setPriceInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !recommendation) return;
    setPriceInput(String(recommendation.currentPrice));
    setSelectedOutcome(getDefaultCloseOutcome(recommendation));
    setError('');
  }, [isOpen, recommendation]);

  if (!isOpen || !recommendation) return null;

  const isTakeProfit = selectedOutcome === 'TARGET_HIT';
  const parsedPrice = Number(priceInput);
  const validPrice = Number.isFinite(parsedPrice) && parsedPrice > 0;
  const previewReturn = validPrice
    ? calculateReturnPct(recommendation.action, recommendation.basePrice, parsedPrice)
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validPrice) {
      setError('Vui lòng nhập mức giá đóng vị thế hợp lệ lớn hơn 0.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onConfirm(recommendation.id, selectedOutcome, parsedPrice);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đóng vị thế vào lúc này.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="vbse-modal-backdrop fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-position-modal-title"
    >
      <div className="vbse-modal-panel pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl sm:rounded-2xl">
        <div
          className={`flex items-center justify-between px-5 py-4 text-white transition-colors sm:px-6 ${
            isTakeProfit
              ? 'bg-gradient-to-r from-[#065F46] to-[#059669]'
              : 'bg-gradient-to-r from-[#991B1B] to-[#DC2626]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {isTakeProfit ? (
              <CheckCircle2 className="h-5 w-5 shrink-0" />
            ) : (
              <ShieldAlert className="h-5 w-5 shrink-0" />
            )}
            <div>
              <h2 id="close-position-modal-title" className="font-display text-base font-bold">
                Đóng vị thế {recommendation.ticker}
              </h2>
              <p className="text-xs text-white/90">
                Chọn kết quả đóng vị thế và ghi nhận mức giá thực hiện
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-white transition-colors hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs">
            <div>
              <div className="font-bold text-[#0F172A]">
                {recommendation.ticker} ·{' '}
                <span
                  className={
                    recommendation.action === 'MUA'
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                  }
                >
                  {recommendation.action === 'MUA' ? 'MUA' : 'BÁN'}
                </span>
              </div>
              <div className="text-slate-500">{recommendation.companyName}</div>
            </div>
            <div className="font-mono-num text-right">
              <div className="text-slate-500">Giá khuyến nghị</div>
              <div className="font-bold text-[#0F172A]">
                {recommendation.basePrice.toFixed(2)}
              </div>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">
              Kết quả đóng vị thế
            </span>
            <div className="vbse-segmented grid grid-cols-2 gap-1 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setSelectedOutcome('TARGET_HIT')}
                aria-pressed={isTakeProfit}
                className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
                  isTakeProfit
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                Chốt lời
              </button>
              <button
                type="button"
                onClick={() => setSelectedOutcome('STOP_LOSS')}
                aria-pressed={!isTakeProfit}
                className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
                  !isTakeProfit
                    ? 'bg-rose-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldAlert className="h-4 w-4" />
                Cắt lỗ
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="close-position-price"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Giá đóng vị thế thực tế (nghìn đồng / cổ phiếu)
            </label>
            <input
              id="close-position-price"
              type="number"
              step="0.01"
              min="0.01"
              autoFocus
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value)}
              className="fin-input font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-base font-bold text-[#0F172A] focus:outline-none sm:text-sm"
            />
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setPriceInput(String(recommendation.currentPrice))}
                className="vbse-btn-secondary min-h-[34px] truncate rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              >
                HT ({recommendation.currentPrice.toFixed(2)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedOutcome('TARGET_HIT');
                  setPriceInput(String(recommendation.targetPrice));
                }}
                className="min-h-[34px] truncate rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
              >
                MT ({recommendation.targetPrice.toFixed(2)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedOutcome('STOP_LOSS');
                  setPriceInput(String(recommendation.stopLossPrice));
                }}
                className="min-h-[34px] truncate rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
              >
                CL ({recommendation.stopLossPrice.toFixed(2)})
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 text-xs">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-slate-600">Hiệu suất ghi nhận</span>
              <span
                className={`font-mono-num text-sm font-bold ${
                  previewReturn === null
                    ? 'text-slate-400'
                    : previewReturn >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                }`}
              >
                {previewReturn === null
                  ? '—'
                  : `${previewReturn >= 0 ? '+' : ''}${previewReturn.toFixed(2)}%`}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-slate-600">Trạng thái sau khi đóng</span>
              <span
                className={`font-bold ${
                  isTakeProfit ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {isTakeProfit ? 'Đã chốt lời' : 'Đã cắt lỗ'}
              </span>
            </div>
            <div className="px-4 py-3 text-xs leading-relaxed text-slate-500">
              Hệ thống sẽ khóa mức giá đóng vị thế, ghi nhận thời điểm hiện tại và cập nhật báo cáo hiệu suất, lịch sử cũng như gửi cảnh báo nếu đã bật.
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="vbse-btn-secondary min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`min-h-[40px] flex-1 rounded-lg px-5 py-2 text-xs font-bold text-white shadow-2xs transition-colors disabled:opacity-50 sm:flex-initial ${
                isTakeProfit
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {submitting
                ? 'Đang ghi nhận...'
                : isTakeProfit
                  ? 'Xác nhận Đóng · Chốt lời'
                  : 'Xác nhận Đóng · Cắt lỗ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
