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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-delete-modal-title"
    >
      <div className="pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white p-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] ring-1 ring-black/[0.06] sm:rounded-[28px] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FF3B30]/12 text-[#FF3B30]">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="bulk-delete-modal-title"
                className="font-display text-base font-bold tracking-tight text-[#1D1D1F]"
              >
                {isAll ? 'Xóa tất cả khuyến nghị?' : `Xóa ${count} khuyến nghị đã chọn?`}
              </h2>
              <p className="mt-0.5 text-xs text-[#86868B]">
                Thao tác này không thể hoàn tác sau khi xác nhận
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng hộp thoại xác nhận xóa"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.06] text-[#6E6E73] transition-colors hover:bg-black/[0.1] hover:text-[#1D1D1F] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 rounded-2xl bg-[#FF3B30]/[0.08] p-4 text-xs text-[#1D1D1F]">
          {isAll ? (
            <p className="leading-relaxed">
              Bạn chuẩn bị xóa toàn bộ{' '}
              <span className="font-mono-num font-bold text-[#D70015]">{totalCount}</span>{' '}
              khuyến nghị hiện có khỏi hệ thống, bao gồm cả các mã đang mở và các mã đã
              đóng vị thế.
            </p>
          ) : (
            <>
              <p className="leading-relaxed">
                Bạn chuẩn bị xóa{' '}
                <span className="font-mono-num font-bold text-[#D70015]">{count}</span>{' '}
                khuyến nghị sau khỏi hệ thống:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {previewTickers.map((rec) => (
                  <span
                    key={rec.id}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-mono-num text-xs font-bold text-[#1D1D1F] shadow-xs"
                  >
                    {rec.ticker}
                    <span
                      className={
                        rec.action === 'MUA' ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                      }
                    >
                      {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                    </span>
                  </span>
                ))}
                {remainingCount > 0 && (
                  <span className="inline-flex items-center rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#D70015] shadow-xs">
                    +{remainingCount} mã khác
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-2xl bg-[#FF3B30]/10 px-4 py-2.5 text-xs font-semibold text-[#D70015]">
            {error}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[42px] rounded-full bg-black/[0.06] px-5 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || count === 0}
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#FF3B30] px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#D70015] disabled:opacity-50 sm:flex-initial"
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
