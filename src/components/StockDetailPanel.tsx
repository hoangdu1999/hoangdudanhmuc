import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ChevronUp,
  Edit3,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Recommendation } from '../domain/types';
import {
  calculateDownsideRiskPct,
  calculateHoldingDays,
  calculateReturnPct,
  calculateRiskRewardRatio,
  calculateUpsideToTargetPct,
} from '../domain/rules';
import {
  formatStatusLabel,
  formatVnDate,
  formatVnDateTime,
  requestAiAssist,
} from '../api';
import { StockChart } from './StockChart';
import { PositionSizeCalculator } from './PositionSizeCalculator';

interface StockDetailPanelProps {
  recommendation: Recommendation;
  isAdmin: boolean;
  onBack: () => void;
  onEdit: (rec: Recommendation) => void;
  onDelete: (id: string) => Promise<void>;
  onClosePosition?: (rec: Recommendation) => void;
  onSyncSinglePrice: (id: string, customPrice?: number) => Promise<void>;
  onOpenPoster: (rec: Recommendation) => void;
  onOpenStandaloneCalculator?: (rec: Recommendation) => void;
}

export const StockDetailPanel: React.FC<StockDetailPanelProps> = ({
  recommendation: rec,
  isAdmin,
  onBack,
  onEdit,
  onDelete,
  onClosePosition,
  onSyncSinglePrice,
  onOpenPoster,
  onOpenStandaloneCalculator,
}) => {
  const [customPriceInput, setCustomPriceInput] = useState(
    String(rec.currentPrice)
  );
  const [syncing, setSyncing] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const calcSectionRef = useRef<HTMLDivElement | null>(null);
  const [aiMode, setAiMode] = useState<
    'STOCK_SUMMARY' | 'UPDATE_SUGGESTION' | 'SOCIAL_POST' | null
  >(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiContent, setAiContent] = useState<string>('');
  const [aiError, setAiError] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
  const upside = calculateUpsideToTargetPct(rec.action, rec.basePrice, rec.targetPrice);
  const downside = calculateDownsideRiskPct(rec.action, rec.basePrice, rec.stopLossPrice);
  const rr = calculateRiskRewardRatio(
    rec.action,
    rec.basePrice,
    rec.targetPrice,
    rec.stopLossPrice
  );
  const holdingDays = calculateHoldingDays(rec.createdAt, rec.closedAt);
  const isPos = ret >= 0;

  const statusPillCls =
    rec.status === 'TARGET_HIT'
      ? 'bg-[#30D158]/16 text-[#30D158]'
      : rec.status === 'STOP_LOSS'
        ? 'bg-[#FF453A]/16 text-[#FF453A]'
        : 'bg-[#0A84FF]/16 text-[#0A84FF]';

  const handleSyncClick = async (overridePrice?: number) => {
    setSyncing(true);
    try {
      await onSyncSinglePrice(rec.id, overridePrice);
    } finally {
      setSyncing(false);
    }
  };

  const handleRunAi = async (
    mode: 'STOCK_SUMMARY' | 'UPDATE_SUGGESTION' | 'SOCIAL_POST'
  ) => {
    setAiMode(mode);
    setAiLoading(true);
    setAiError('');
    try {
      const res = await requestAiAssist(mode, rec.id, rec);
      setAiContent(res.content);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối AI hỗ trợ vào lúc này.'
      );
      setAiContent('');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Navigation & Action Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="apple-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4 text-[#0A84FF]" />
          Danh sách mã
        </button>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {rec.status === 'OPEN' && onClosePosition && (
              <button
                type="button"
                onClick={() => onClosePosition(rec)}
                className="apple-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
              >
                <Lock className="h-3.5 w-3.5" />
                Đóng vị thế
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenPoster(rec)}
              className="apple-btn-tinted inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Xuất ảnh
            </button>
            <button
              type="button"
              onClick={() => onEdit(rec)}
              className="apple-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Chỉnh sửa
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={`Xóa khuyến nghị ${rec.ticker}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#FF453A]/16 px-3.5 py-1.5 text-xs font-semibold text-[#FF453A] transition-colors hover:bg-[#FF453A]/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDelete(rec.id)}
                className="min-h-[38px] rounded-full bg-[#FF3B30] px-4 py-1.5 text-xs font-bold text-white hover:opacity-90"
              >
                Xác nhận xóa {rec.ticker}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Apple Stocks Quote Header Card */}
      <div className="apple-card rounded-[22px] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-6">
          <div>
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {rec.ticker}
              </h1>
              <span className="text-base font-medium text-[#A1A1A6]">
                {rec.companyName}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                  rec.action === 'MUA'
                    ? 'bg-[#30D158]/16 text-[#30D158]'
                    : 'bg-[#FF453A]/16 text-[#FF453A]'
                }`}
              >
                Khuyến nghị {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
              </span>
              <span className={`rounded-full px-3 py-0.5 text-xs font-semibold ${statusPillCls}`}>
                {formatStatusLabel(rec.status)}
              </span>
              {rec.publishStatus === 'DRAFT' && (
                <span className="rounded-full bg-[#FF9F0A]/18 px-3 py-0.5 text-xs font-semibold text-[#FF9F0A]">
                  Bản nháp
                </span>
              )}
              <span className="font-mono-num text-xs text-[#8E8E93]">
                {rec.exchange} · {rec.sector} · Mở {formatVnDate(rec.createdAt)} ·{' '}
                <strong className="text-[#F5F5F7]">{holdingDays} ngày</strong>
              </span>
            </div>
          </div>

          <div className="w-full border-t border-white/[0.08] pt-3 text-left sm:w-auto sm:border-t-0 sm:pt-0 sm:text-right">
            <div className="flex items-baseline gap-2.5 sm:justify-end">
              <span className="font-mono-num text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
              </span>
              <span
                className={`font-mono-num inline-flex items-center rounded-[8px] px-2.5 py-0.5 text-sm font-bold text-white ${
                  isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                }`}
              >
                {isPos ? '+' : ''}
                {ret.toFixed(2)}%
              </span>
            </div>
            <div className="mt-1 text-xs font-medium text-[#8E8E93]">
              {rec.status === 'OPEN' ? 'Thị giá hiện tại' : 'Giá đóng vị thế'} (nghìn đồng/cp)
            </div>
          </div>
        </div>

        {rec.status !== 'OPEN' && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs font-medium ${
              rec.status === 'TARGET_HIT'
                ? 'bg-[#30D158]/14 text-[#30D158] ring-1 ring-[#30D158]/28'
                : 'bg-[#FF453A]/14 text-[#FF453A] ring-1 ring-[#FF453A]/28'
            }`}
          >
            <div className="flex items-center gap-2">
              {rec.status === 'TARGET_HIT' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0" />
              )}
              <span>
                Vị thế đã đóng ({formatStatusLabel(rec.status)}) tại{' '}
                <strong className="font-mono-num text-white">
                  {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
                </strong>
                {rec.closedAt ? ` · ${formatVnDateTime(rec.closedAt)}` : ''}
              </span>
            </div>
            <span className="font-mono-num font-bold">
              Hiệu suất chốt: {isPos ? '+' : ''}
              {ret.toFixed(2)}%
            </span>
          </div>
        )}

        {/* 5-Column Apple Grouped Key Metrics */}
        <div className="apple-well mt-5 grid grid-cols-2 divide-y divide-white/[0.07] overflow-hidden rounded-2xl sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-[#8E8E93]">Giá khuyến nghị</div>
            <div className="font-mono-num mt-1 text-lg font-bold text-white">
              {rec.basePrice.toFixed(2)}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-[#8E8E93]">Vùng mua tối ưu</div>
            <div className="font-mono-num mt-1 text-lg font-bold text-[#0A84FF]">
              {rec.buyZoneMin.toFixed(2)}–{rec.buyZoneMax.toFixed(2)}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-[#8E8E93]">Giá mục tiêu</div>
            <div className="font-mono-num mt-1 text-lg font-bold text-[#30D158]">
              {rec.targetPrice.toFixed(2)}{' '}
              <span className="text-xs font-semibold">+{upside.toFixed(1)}%</span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-[#8E8E93]">Mức cắt lỗ</div>
            <div className="font-mono-num mt-1 text-lg font-bold text-[#FF453A]">
              {rec.stopLossPrice.toFixed(2)}{' '}
              <span className="text-xs font-semibold">-{downside.toFixed(1)}%</span>
            </div>
          </div>
          <div className="col-span-2 px-4 py-3.5 sm:col-span-1">
            <div className="text-xs font-medium text-[#8E8E93]">Tỷ lệ R/R</div>
            <div className="font-mono-num mt-1 text-lg font-bold text-white">
              1:{rr.toFixed(2)}{' '}
              <span className="text-[11px] font-medium text-[#A1A1A6]">
                (Đỉnh {rec.peakReturnPct >= 0 ? '+' : ''}
                {rec.peakReturnPct.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>

        {/* Position Size CTA Bar */}
        <div className={`mt-4 flex flex-wrap items-center gap-3 pt-1 ${isAdmin ? 'justify-between' : 'justify-end'}`}>
          {isAdmin && (
            <div className="text-xs text-[#A1A1A6]">
              Tính nhanh khối lượng cổ phiếu {rec.ticker} phù hợp theo tổng vốn và ngân sách chịu rủi ro.
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !showCalculator;
              setShowCalculator(next);
              if (next) {
                window.setTimeout(() => {
                  calcSectionRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                  });
                }, 50);
              }
            }}
            className="apple-btn-primary inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full px-5 py-2 text-xs font-semibold sm:w-auto"
          >
            {showCalculator ? (
              <>
                <ChevronUp className="h-4 w-4" />
                Ẩn công cụ tính vốn
              </>
            ) : (
              <>
                <Calculator className="h-4 w-4" />
                Tính khối lượng nên mua
              </>
            )}
          </button>
        </div>
      </div>

      {/* Inline Pre-filled Position Size Calculator */}
      {showCalculator && (
        <div ref={calcSectionRef}>
          <PositionSizeCalculator
            initialRecommendation={rec}
            embedded
            isAdmin={isAdmin}
            onOpenStandalone={
              onOpenStandaloneCalculator
                ? () => onOpenStandaloneCalculator(rec)
                : undefined
            }
          />
        </div>
      )}

      {/* Interactive Chart + Quantitative Table */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="apple-card rounded-[22px] p-5 sm:p-6 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                Biểu đồ kỹ thuật &amp; Các mốc khuyến nghị
              </h2>
              {isAdmin && (
                <p className="mt-0.5 text-xs text-[#8E8E93]">
                  Nguồn: {rec.priceSource} · Cập nhật{' '}
                  {new Date(rec.lastSyncedAt).toLocaleTimeString('vi-VN')}
                </p>
              )}
            </div>
            {isAdmin && rec.status === 'OPEN' && (
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <input
                  type="number"
                  step="0.05"
                  value={customPriceInput}
                  onChange={(e) => setCustomPriceInput(e.target.value)}
                  aria-label="Nhập giá khớp kiểm thử"
                  className="apple-input font-mono-num min-h-[36px] w-24 rounded-full px-3.5 py-1.5 text-xs font-bold"
                />
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => {
                    const val = Number(customPriceInput);
                    handleSyncClick(Number.isFinite(val) && val > 0 ? val : undefined);
                  }}
                  className="apple-btn-secondary min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  Áp giá thử
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => handleSyncClick()}
                  className="apple-btn-primary inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  Đồng bộ giá
                </button>
              </div>
            )}
          </div>

          <StockChart
            candles={rec.priceHistory}
            buyZoneMin={rec.buyZoneMin}
            buyZoneMax={rec.buyZoneMax}
            basePrice={rec.basePrice}
            targetPrice={rec.targetPrice}
            stopLossPrice={rec.stopLossPrice}
            currentPrice={rec.currentPrice}
          />
        </div>

        {/* Apple Stocks Quantitative Stats Sheet */}
        <div className="apple-card rounded-[22px] p-5 sm:p-6">
          <h2 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
            Thông số định lượng {rec.ticker}
          </h2>
          <p className="mt-0.5 text-xs text-[#8E8E93]">
            Chỉ báo động lượng &amp; định giá cơ bản
          </p>

          <dl className="apple-well mt-4 overflow-hidden rounded-2xl divide-y divide-white/[0.07] text-[13.5px]">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#A1A1A6]">RSI (14 phiên)</dt>
              <dd className="font-mono-num shrink-0 font-bold text-white">
                {rec.technicals.rsi14.toFixed(1)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#A1A1A6]">Xu hướng MACD</dt>
              <dd
                className={`shrink-0 font-bold ${
                  rec.technicals.macdSignal === 'Tích cực'
                    ? 'text-[#30D158]'
                    : rec.technicals.macdSignal === 'Tiêu cực'
                      ? 'text-[#FF453A]'
                      : 'text-[#FF9F0A]'
                }`}
              >
                {rec.technicals.macdSignal}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#A1A1A6]">MA20 / MA50</dt>
              <dd className="font-mono-num shrink-0 font-bold text-white">
                {rec.technicals.ma20.toFixed(2)} / {rec.technicals.ma50.toFixed(2)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#A1A1A6]">KL / TB 20 phiên</dt>
              <dd className="font-mono-num shrink-0 font-bold text-white">
                {rec.technicals.volumeRatio.toFixed(2)} lần
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#A1A1A6]">P/E dự phóng</dt>
              <dd className="font-mono-num shrink-0 font-bold text-white">
                {rec.technicals.pe.toFixed(1)}x
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#A1A1A6]">P/B</dt>
              <dd className="font-mono-num shrink-0 font-bold text-white">
                {rec.technicals.pb.toFixed(2)}x
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#A1A1A6]">ROE (12 tháng)</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#30D158]">
                {rec.technicals.roe.toFixed(1)}%
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Investment Thesis + AI Assistant */}
      <div className={`grid grid-cols-1 gap-5 ${isAdmin ? 'lg:grid-cols-2' : ''}`}>
        <div className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6">
          <div className="apple-well rounded-2xl p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0A84FF]">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF]/18">
                <TrendingUp aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
              Luận điểm đầu tư cốt lõi
            </h2>
            <p className="mt-2.5 max-w-[72ch] whitespace-pre-line text-sm leading-relaxed text-[#F5F5F7] sm:text-[15px]">
              {rec.thesis}
            </p>
          </div>
          <div className="rounded-2xl border border-[#FF453A]/20 bg-[#FF453A]/[0.08] p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#FF453A]">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FF453A]/18">
                <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
              Rủi ro cần theo dõi
            </h3>
            <p className="mt-2.5 max-w-[72ch] whitespace-pre-line text-sm leading-relaxed text-[#F5F5F7] sm:text-[15px]">
              {rec.risks}
            </p>
          </div>
        </div>

        {/* AI Assistant (Admin only) */}
        {isAdmin && (
          <div className="apple-card rounded-[22px] p-5 sm:p-6">
            <div>
              <h2 className="font-display flex items-center gap-2.5 text-base font-bold tracking-tight text-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#BF5AF2]/18 text-[#BF5AF2]">
                  <Sparkles className="h-4 w-4" />
                </span>
                Trợ lý AI phân tích &amp; soạn nội dung
              </h2>
              <p className="mt-1 text-xs text-[#A1A1A6]">
                Tóm tắt nhanh số liệu, đề xuất cập nhật vị thế và soạn bài đăng Hoàng Dự VBSE
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  { key: 'STOCK_SUMMARY', label: 'Tóm tắt luận điểm' },
                  { key: 'UPDATE_SUGGESTION', label: 'Đề xuất cập nhật' },
                  { key: 'SOCIAL_POST', label: 'Soạn bài đăng cộng đồng' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  disabled={aiLoading}
                  onClick={() => handleRunAi(item.key)}
                  className={`min-h-[36px] rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                    aiMode === item.key
                      ? 'apple-btn-primary'
                      : 'apple-btn-secondary'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="apple-well mt-4 min-h-[148px] rounded-2xl p-4 text-sm leading-relaxed text-[#F5F5F7]">
              {aiLoading && (
                <div className="text-[#A1A1A6]">
                  Đang tổng hợp dữ liệu và phân tích {rec.ticker}...
                </div>
              )}
              {!aiLoading && aiError && (
                <div className="text-[#FF453A]">{aiError}</div>
              )}
              {!aiLoading && !aiError && aiContent && (
                <div className="whitespace-pre-wrap leading-relaxed">{aiContent}</div>
              )}
              {!aiLoading && !aiError && !aiContent && (
                <div className="text-[#8E8E93]">
                  Chọn một tác vụ phía trên để AI tóm tắt số liệu, đề xuất hành động hoặc soạn bản tin cộng đồng cho mã {rec.ticker}.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
