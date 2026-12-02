import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { Recommendation } from '../domain/types';

export type BulkDeleteMode = 'SELECTED' | 'ALL';

interface BulkDeleteModalProps {
  isOpen: boolean;
  mode: BulkDeleteMode;
  selectedRecommendations: Recommendation[];
  totalCount: number;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const BulkDeleteModal: React.FC<BulkDeleteModalProps> = ({
  isOpen,
  mode,
  selectedRecommendations,
  totalCount,
  onClose,
  onConfirm,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const isAll = mode === 'ALL';
  const count = isAll ? totalCount : selectedRecommendations.length;
  const previewTickers = selectedRecommendations.slice(0, 8);
  const remainingCount = Math.max(0, selectedRecommendations.length - previewTickers.length);

  const handleConfirm = async () => {
    setError('');
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể xóa khuyến nghị lúc này.'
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
      aria-labelledby="bulk-delete-modal-title"
    >
      <div className="apple-sheet-panel pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[26px] p-5 sm:rounded-[26px] sm:p-6">
        <div className="mx-auto mb-3 h-1.5 w-9 rounded-full bg-white/20 sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FF453A]/18 text-[#FF453A]">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="bulk-delete-modal-title"
                className="font-display text-base font-bold tracking-tight text-white"
              >
                {isAll ? 'Xóa tất cả khuyến nghị?' : `Xóa ${count} khuyến nghị đã chọn?`}
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A1A6]">
                Thao tác này không thể hoàn tác sau khi xác nhận
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng hộp thoại xác nhận xóa"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.1] text-[#A1A1A6] transition-colors hover:bg-white/[0.18] hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 rounded-2xl border border-[#FF453A]/25 bg-[#FF453A]/10 p-4 text-xs text-[#F5F5F7]">
          {isAll ? (
            <p className="leading-relaxed">
              Bạn chuẩn bị xóa toàn bộ{' '}
              <span className="font-mono-num font-bold text-[#FF453A]">{totalCount}</span>{' '}
              khuyến nghị hiện có khỏi hệ thống, bao gồm cả các mã đang mở và các mã đã
              đóng vị thế.
            </p>
          ) : (
            <>
              <p className="leading-relaxed">
                Bạn chuẩn bị xóa{' '}
                <span className="font-mono-num font-bold text-[#FF453A]">{count}</span>{' '}
                khuyến nghị sau khỏi hệ thống:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {previewTickers.map((rec) => (
                  <span
                    key={rec.id}
                    className="inline-flex items-center gap-1 rounded-full bg-[#2C2C2E] px-2.5 py-0.5 font-mono-num text-xs font-bold text-white ring-1 ring-white/10"
                  >
                    {rec.ticker}
                    <span
                      className={
                        rec.action === 'MUA' ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }
                    >
                      {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                    </span>
                  </span>
                ))}
                {remainingCount > 0 && (
                  <span className="inline-flex items-center rounded-full bg-[#2C2C2E] px-2.5 py-0.5 text-xs font-semibold text-[#FF453A]">
                    +{remainingCount} mã khác
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/14 px-4 py-2.5 text-xs font-semibold text-[#FF453A]">
            {error}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="apple-btn-secondary min-h-[40px] rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || count === 0}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#FF3B30] px-5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50 sm:flex-initial"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {submitting
              ? 'Đang xóa...'
              : isAll
                ? `Xác nhận xóa tất cả (${totalCount})`
                : `Xác nhận xóa (${count})`}
          </button>
        </div>
      </div>
    </div>
  );
};
