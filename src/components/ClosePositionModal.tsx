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
      className="apple-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-position-modal-title"
    >
      <div className="apple-sheet-panel pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[26px] sm:rounded-[26px]">
        <div className="mx-auto mt-2.5 h-1.5 w-9 rounded-full bg-white/20 sm:hidden" />
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                isTakeProfit
                  ? 'bg-[#30D158]/18 text-[#30D158]'
                  : 'bg-[#FF453A]/18 text-[#FF453A]'
              }`}
            >
              {isTakeProfit ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <ShieldAlert className="h-5 w-5" />
              )}
            </span>
            <div>
              <h2 id="close-position-modal-title" className="font-display text-base font-bold text-white">
                Đóng vị thế {recommendation.ticker}
              </h2>
              <p className="text-xs text-[#A1A1A6]">
                Chọn kết quả đóng vị thế và ghi nhận mức giá thực hiện
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.1] text-[#A1A1A6] transition-colors hover:bg-white/[0.18] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
          {error && (
            <div className="rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/14 px-4 py-3 text-xs font-semibold text-[#FF453A]">
              {error}
            </div>
          )}

          <div className="apple-well flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs">
            <div>
              <div className="font-bold text-white">
                {recommendation.ticker} ·{' '}
                <span
                  className={
                    recommendation.action === 'MUA'
                      ? 'text-[#30D158]'
                      : 'text-[#FF453A]'
                  }
                >
                  {recommendation.action === 'MUA' ? 'MUA' : 'BÁN'}
                </span>
              </div>
              <div className="text-[#A1A1A6]">{recommendation.companyName}</div>
            </div>
            <div className="font-mono-num text-right">
              <div className="text-[#8E8E93]">Giá khuyến nghị</div>
              <div className="font-bold text-white">
                {recommendation.basePrice.toFixed(2)}
              </div>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
              Kết quả đóng vị thế
            </span>
            <div className="apple-segmented grid grid-cols-2 gap-1 rounded-[11px]">
              <button
                type="button"
                onClick={() => setSelectedOutcome('TARGET_HIT')}
                aria-pressed={isTakeProfit}
                className={`flex min-h-[40px] items-center justify-center gap-2 rounded-[8px] px-3 py-2 text-xs font-bold transition-all ${
                  isTakeProfit
                    ? 'bg-[#34C759] text-white shadow-sm'
                    : 'text-[#A1A1A6] hover:text-white'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                Chốt lời
              </button>
              <button
                type="button"
                onClick={() => setSelectedOutcome('STOP_LOSS')}
                aria-pressed={!isTakeProfit}
                className={`flex min-h-[40px] items-center justify-center gap-2 rounded-[8px] px-3 py-2 text-xs font-bold transition-all ${
                  !isTakeProfit
                    ? 'bg-[#FF3B30] text-white shadow-sm'
                    : 'text-[#A1A1A6] hover:text-white'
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
              className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]"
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
              className="apple-input font-mono-num min-h-[44px] w-full rounded-[12px] px-4 py-2 text-base font-bold sm:text-sm"
            />
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setPriceInput(String(recommendation.currentPrice))}
                className="apple-btn-secondary min-h-[34px] truncate rounded-full px-2.5 py-1.5 text-xs font-semibold"
              >
                HT ({recommendation.currentPrice.toFixed(2)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedOutcome('TARGET_HIT');
                  setPriceInput(String(recommendation.targetPrice));
                }}
                className="min-h-[34px] truncate rounded-full bg-[#30D158]/16 px-2.5 py-1.5 text-xs font-semibold text-[#30D158] transition-colors hover:bg-[#30D158]/25"
              >
                MT ({recommendation.targetPrice.toFixed(2)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedOutcome('STOP_LOSS');
                  setPriceInput(String(recommendation.stopLossPrice));
                }}
                className="min-h-[34px] truncate rounded-full bg-[#FF453A]/16 px-2.5 py-1.5 text-xs font-semibold text-[#FF453A] transition-colors hover:bg-[#FF453A]/25"
              >
                CL ({recommendation.stopLossPrice.toFixed(2)})
              </button>
            </div>
          </div>

          <div className="apple-well divide-y divide-white/[0.08] overflow-hidden rounded-2xl text-xs">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[#A1A1A6]">Hiệu suất ghi nhận</span>
              <span
                className={`font-mono-num text-sm font-bold ${
                  previewReturn === null
                    ? 'text-[#8E8E93]'
                    : previewReturn >= 0
                      ? 'text-[#30D158]'
                      : 'text-[#FF453A]'
                }`}
              >
                {previewReturn === null
                  ? '—'
                  : `${previewReturn >= 0 ? '+' : ''}${previewReturn.toFixed(2)}%`}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[#A1A1A6]">Trạng thái sau khi đóng</span>
              <span
                className={`font-bold ${
                  isTakeProfit ? 'text-[#30D158]' : 'text-[#FF453A]'
                }`}
              >
                {isTakeProfit ? 'Đã chốt lời' : 'Đã cắt lỗ'}
              </span>
            </div>
            <div className="px-4 py-3 text-xs leading-relaxed text-[#8E8E93]">
              Hệ thống sẽ khóa mức giá đóng vị thế, ghi nhận thời điểm hiện tại và cập nhật báo cáo hiệu suất, lịch sử cũng như gửi cảnh báo nếu đã bật.
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="apple-btn-secondary min-h-[40px] rounded-full px-4 py-2 text-xs font-semibold"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`min-h-[40px] flex-1 rounded-full px-5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50 sm:flex-initial ${
                isTakeProfit ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
              }`}
            >
              {submitting
                ? 'Đang ghi nhận...'
                : isTakeProfit
                  ? 'Xác nhận · Chốt lời'
                  : 'Xác nhận · Cắt lỗ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
