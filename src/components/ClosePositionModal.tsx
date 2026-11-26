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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-position-modal-title"
    >
      <div className="pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white shadow-[0_24px_60px_rgba(0,0,0,0.22)] ring-1 ring-black/[0.06] sm:rounded-[28px]">
        <div
          className={`flex items-center justify-between px-5 py-4 text-white transition-colors sm:px-6 ${
            isTakeProfit
              ? 'bg-gradient-to-br from-[#34C759] to-[#1E8E3E]'
              : 'bg-gradient-to-br from-[#FF3B30] to-[#C91D14]'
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
                Chọn kết quả đóng vị thế và ghi nhận mức giá thực hiện ngay lập tức
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
          {error && (
            <div className="rounded-2xl bg-[#FF3B30]/10 px-4 py-3 text-xs font-semibold text-[#D70015]">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F5F5F7] px-4 py-3 text-xs">
            <div>
              <div className="font-bold text-[#1D1D1F]">
                {recommendation.ticker} ·{' '}
                <span
                  className={
                    recommendation.action === 'MUA'
                      ? 'text-[#1E8E3E]'
                      : 'text-[#D70015]'
                  }
                >
                  {recommendation.action === 'MUA' ? 'MUA' : 'BÁN'}
                </span>
              </div>
              <div className="text-[#86868B]">{recommendation.companyName}</div>
            </div>
            <div className="font-mono-num text-right">
              <div className="text-[#86868B]">Giá khuyến nghị</div>
              <div className="font-bold text-[#1D1D1F]">
                {recommendation.basePrice.toFixed(2)}
              </div>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
              Kết quả đóng vị thế
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F2F2F7] p-1">
              <button
                type="button"
                onClick={() => setSelectedOutcome('TARGET_HIT')}
                aria-pressed={isTakeProfit}
                className={`flex min-h-[42px] items-center justify-center gap-2 rounded-[12px] px-3 py-2 text-xs font-bold transition-all ${
                  isTakeProfit
                    ? 'bg-[#34C759] text-white shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                Chốt lời
              </button>
              <button
                type="button"
                onClick={() => setSelectedOutcome('STOP_LOSS')}
                aria-pressed={!isTakeProfit}
                className={`flex min-h-[42px] items-center justify-center gap-2 rounded-[12px] px-3 py-2 text-xs font-bold transition-all ${
                  !isTakeProfit
                    ? 'bg-[#FF3B30] text-white shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
              className="mb-1.5 block text-xs font-semibold text-[#6E6E73]"
            >
              Giá đóng vị thế thực tế (nghìn đồng trên cổ phiếu)
            </label>
            <input
              id="close-position-price"
              type="number"
              step="0.01"
              min="0.01"
              autoFocus
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value)}
              className="font-mono-num min-h-[46px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-4 py-2.5 text-base font-bold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
            />
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setPriceInput(String(recommendation.currentPrice))}
                className="min-h-[36px] truncate rounded-full bg-black/[0.06] px-2.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1]"
              >
                HT ({recommendation.currentPrice.toFixed(2)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedOutcome('TARGET_HIT');
                  setPriceInput(String(recommendation.targetPrice));
                }}
                className="min-h-[36px] truncate rounded-full bg-[#34C759]/14 px-2.5 py-1.5 text-xs font-semibold text-[#1E8E3E] transition-colors hover:bg-[#34C759]/22"
              >
                MT ({recommendation.targetPrice.toFixed(2)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedOutcome('STOP_LOSS');
                  setPriceInput(String(recommendation.stopLossPrice));
                }}
                className="min-h-[36px] truncate rounded-full bg-[#FF3B30]/14 px-2.5 py-1.5 text-xs font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/22"
              >
                CL ({recommendation.stopLossPrice.toFixed(2)})
              </button>
            </div>
          </div>

          <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7] text-xs">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[#6E6E73]">Hiệu suất ghi nhận</span>
              <span
                className={`font-mono-num text-sm font-bold ${
                  previewReturn === null
                    ? 'text-[#86868B]'
                    : previewReturn >= 0
                      ? 'text-[#1E8E3E]'
                      : 'text-[#D70015]'
                }`}
              >
                {previewReturn === null
                  ? '—'
                  : `${previewReturn >= 0 ? '+' : ''}${previewReturn.toFixed(2)}%`}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[#6E6E73]">Trạng thái sau khi đóng</span>
              <span
                className={`font-bold ${
                  isTakeProfit ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                }`}
              >
                {isTakeProfit ? 'Đã chốt lời' : 'Đã cắt lỗ'}
              </span>
            </div>
            <div className="px-4 py-3 text-xs leading-relaxed text-[#86868B]">
              Hệ thống sẽ khóa mức giá đóng vị thế, ghi nhận thời điểm hiện tại và cập nhật báo cáo hiệu suất, lịch sử cũng như gửi cảnh báo nếu đã kích hoạt.
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-full bg-black/[0.06] px-5 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1]"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`min-h-[42px] flex-1 rounded-full px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-50 sm:flex-initial ${
                isTakeProfit
                  ? 'bg-[#34C759] hover:bg-[#1E8E3E]'
                  : 'bg-[#FF3B30] hover:bg-[#D70015]'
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
