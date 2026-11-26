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

  const statusPillCls =
    rec.status === 'TARGET_HIT'
      ? 'bg-[#34C759]/14 text-[#1E8E3E]'
      : rec.status === 'STOP_LOSS'
        ? 'bg-[#FF3B30]/14 text-[#D70015]'
        : 'bg-[#007AFF]/12 text-[#007AFF]';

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
      {/* Apple Pill Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại danh sách
        </button>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {rec.status === 'OPEN' && onClosePosition && (
              <button
                type="button"
                onClick={() => onClosePosition(rec)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6]"
              >
                <Lock className="h-3.5 w-3.5" />
                Đóng vị thế
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenPoster(rec)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#007AFF]/12 px-4 py-2 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/20"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Xuất ảnh khuyến nghị
            </button>
            <button
              type="button"
              onClick={() => onEdit(rec)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Chỉnh sửa
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={`Xóa khuyến nghị ${rec.ticker}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#FF3B30]/12 px-4 py-2 text-xs font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDelete(rec.id)}
                className="min-h-[38px] rounded-full bg-[#FF3B30] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D70015]"
              >
                Xác nhận xóa {rec.ticker}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Apple Detail Sheet Card */}
      <div className="apple-widget rounded-[24px] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-6">
          <div className="flex items-start gap-3.5">
            <span
              className={`font-display flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-base font-extrabold text-white ${
                rec.action === 'MUA' ? 'bg-[#007AFF]' : 'bg-[#FF3B30]'
              }`}
            >
              {rec.ticker}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#1D1D1F] sm:text-3xl">
                  {rec.ticker}
                </h1>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                    rec.action === 'MUA'
                      ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                      : 'bg-[#FF3B30]/14 text-[#D70015]'
                  }`}
                >
                  {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusPillCls}`}>
                  {formatStatusLabel(rec.status)}
                </span>
                {rec.publishStatus === 'DRAFT' && (
                  <span className="rounded-full bg-[#FF9500]/14 px-2.5 py-0.5 text-xs font-bold text-[#C93400]">
                    Bản nháp
                  </span>
                )}
              </div>
              <p className="mt-1 text-base font-semibold text-[#1D1D1F]">
                {rec.companyName}
              </p>
              <p className="mt-1 text-xs text-[#86868B]">
                {rec.exchange} · {rec.sector} · Mở {formatVnDate(rec.createdAt)} · Nắm giữ{' '}
                <span className="font-mono-num font-semibold text-[#1D1D1F]">
                  {holdingDays} ngày
                </span>
              </p>
            </div>
          </div>

          <div className="w-full border-t border-black/[0.06] pt-3 text-left sm:w-auto sm:border-t-0 sm:pt-0 sm:text-right">
            <div className="text-xs font-medium text-[#86868B]">
              {rec.status === 'OPEN' ? 'Giá thị trường' : 'Giá đóng vị thế'}
            </div>
            <div className="font-mono-num text-3xl font-extrabold tracking-tight text-[#1D1D1F]">
              {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
            </div>
            <div
              className={`font-mono-num text-sm font-bold ${
                ret >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
              }`}
            >
              {ret >= 0 ? '+' : ''}
              {ret.toFixed(2)}% so với giá khuyến nghị
            </div>
          </div>
        </div>

        {rec.status !== 'OPEN' && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs font-medium ${
              rec.status === 'TARGET_HIT'
                ? 'bg-[#34C759]/12 text-[#1E8E3E]'
                : 'bg-[#FF3B30]/12 text-[#D70015]'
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
                <strong className="font-mono-num">
                  {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
                </strong>
                {rec.closedAt ? ` · ${formatVnDateTime(rec.closedAt)}` : ''}
              </span>
            </div>
            <span className="font-mono-num font-bold">
              Hiệu suất chốt: {ret >= 0 ? '+' : ''}
              {ret.toFixed(2)}%
            </span>
          </div>
        )}

        {/* Apple 5-Column Soft Stat Tile Strip */}
        <div className="mt-5 grid grid-cols-2 divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-[#86868B]">Giá khuyến nghị</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[#1D1D1F]">
              {rec.basePrice.toFixed(2)}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-[#86868B]">Vùng mua tối ưu</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[#007AFF]">
              {rec.buyZoneMin.toFixed(2)}–{rec.buyZoneMax.toFixed(2)}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-[#86868B]">Giá mục tiêu</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[#1E8E3E]">
              {rec.targetPrice.toFixed(2)}{' '}
              <span className="text-xs font-semibold">+{upside.toFixed(1)}%</span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-[#86868B]">Mức cắt lỗ</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[#D70015]">
              {rec.stopLossPrice.toFixed(2)}{' '}
              <span className="text-xs font-semibold">-{downside.toFixed(1)}%</span>
            </div>
          </div>
          <div className="col-span-2 px-4 py-3.5 sm:col-span-1">
            <div className="text-[11px] font-medium text-[#86868B]">Tỷ lệ RR</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[#1D1D1F]">
              1:{rr.toFixed(2)}{' '}
              <span className="text-[11px] font-medium text-[#86868B]">
                (Đỉnh {rec.peakReturnPct >= 0 ? '+' : ''}
                {rec.peakReturnPct.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>

        {/* Position Size CTA Bar */}
        <div className={`mt-4 flex flex-wrap items-center gap-3 pt-1 ${isAdmin ? 'justify-between' : 'justify-end'}`}>
          {isAdmin && (
            <div className="text-xs text-[#6E6E73]">
              Tính nhanh số cổ phiếu {rec.ticker} phù hợp theo tổng vốn và mức rủi ro tối đa.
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
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full bg-[#007AFF] px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] sm:w-auto"
          >
            {showCalculator ? (
              <>
                <ChevronUp className="h-4 w-4" />
                Ẩn công cụ tính vốn
              </>
            ) : (
              <>
                <Calculator className="h-4 w-4" />
                Tính số lượng nên mua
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

      {/* Chart + iOS Grouped Technical Indicators */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="apple-widget rounded-[24px] p-5 sm:p-6 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F]">
                Biểu đồ kỹ thuật &amp; Mốc khuyến nghị
              </h2>
              {isAdmin && (
                <p className="mt-0.5 text-xs text-[#86868B]">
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
                  className="font-mono-num min-h-[38px] w-24 rounded-full bg-[#F5F5F7] px-3.5 py-1.5 text-xs font-semibold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => {
                    const val = Number(customPriceInput);
                    handleSyncClick(Number.isFinite(val) && val > 0 ? val : undefined);
                  }}
                  className="min-h-[38px] rounded-full bg-black/[0.06] px-3.5 py-1.5 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.1] disabled:opacity-50"
                >
                  Áp giá kiểm tra
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => handleSyncClick()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#007AFF] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0066D6] disabled:opacity-50"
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

        {/* Technical & Fundamental Indicators — iOS Grouped List */}
        <div className="apple-widget rounded-[24px] p-5 sm:p-6">
          <div className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
            CHỈ BÁO KỸ THUẬT &amp; ĐỊNH GIÁ
          </div>
          <h2 className="font-display mt-1 text-[17px] font-bold tracking-tight text-[#1D1D1F]">
            Thông số {rec.ticker}
          </h2>

          <dl className="mt-4 overflow-hidden rounded-2xl bg-[#F5F5F7] divide-y divide-black/[0.06] text-[13px]">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#6E6E73]">RSI (14 phiên)</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#1D1D1F]">
                {rec.technicals.rsi14.toFixed(1)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#6E6E73]">Xu hướng MACD</dt>
              <dd
                className={`shrink-0 font-bold ${
                  rec.technicals.macdSignal === 'Tích cực'
                    ? 'text-[#1E8E3E]'
                    : rec.technicals.macdSignal === 'Tiêu cực'
                      ? 'text-[#D70015]'
                      : 'text-[#C93400]'
                }`}
              >
                {rec.technicals.macdSignal}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#6E6E73]">MA20 / MA50</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#1D1D1F]">
                {rec.technicals.ma20.toFixed(2)} / {rec.technicals.ma50.toFixed(2)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#6E6E73]">KL / TB 20 phiên</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#1D1D1F]">
                {rec.technicals.volumeRatio.toFixed(2)} lần
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#6E6E73]">P/E dự phóng</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#1D1D1F]">
                {rec.technicals.pe.toFixed(1)} lần
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#6E6E73]">P/B</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#1D1D1F]">
                {rec.technicals.pb.toFixed(2)} lần
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[#6E6E73]">ROE (12 tháng)</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#1E8E3E]">
                {rec.technicals.roe.toFixed(1)}%
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Investment Thesis + AI Assistant (Admin only) */}
      <div className={`grid grid-cols-1 gap-5 ${isAdmin ? 'lg:grid-cols-2' : ''}`}>
        <div className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6">
          <div className="rounded-2xl bg-[#F5F5F7] p-4">
            <h2 className="text-[11px] font-bold tracking-wider text-[#007AFF] uppercase">
              Luận điểm đầu tư
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[#1D1D1F]">
              {rec.thesis}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F5F5F7] p-4">
            <h3 className="text-[11px] font-bold tracking-wider text-[#D70015] uppercase">
              Rủi ro cần theo dõi
            </h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#1D1D1F]">
              {rec.risks}
            </p>
          </div>
        </div>

        {/* AI Assistant (Admin only) */}
        {isAdmin && (
          <div className="apple-widget rounded-[24px] p-5 sm:p-6">
            <div>
              <h2 className="font-display flex items-center gap-2 text-[17px] font-bold tracking-tight text-[#1D1D1F]">
                <Sparkles className="h-4 w-4 text-[#007AFF]" />
                Trợ lý phân tích &amp; soạn nội dung
              </h2>
              <p className="mt-0.5 text-xs text-[#86868B]">
                Tóm tắt dữ liệu, đề xuất cập nhật vị thế và soạn bài đăng Hoàng Dự Khuyến Nghị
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
                  className={`min-h-[38px] rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                    aiMode === item.key
                      ? 'bg-[#007AFF] text-white shadow-xs'
                      : 'bg-black/[0.06] text-[#1D1D1F] hover:bg-black/[0.1]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="mt-4 min-h-[140px] rounded-2xl bg-[#F5F5F7] p-4 text-sm leading-relaxed text-[#1D1D1F]">
              {aiLoading && (
                <div className="text-[#6E6E73]">
                  Đang tổng hợp dữ liệu và phân tích {rec.ticker}...
                </div>
              )}
              {!aiLoading && aiError && (
                <div className="text-[#D70015]">{aiError}</div>
              )}
              {!aiLoading && !aiError && aiContent && (
                <div className="whitespace-pre-wrap leading-relaxed">{aiContent}</div>
              )}
              {!aiLoading && !aiError && !aiContent && (
                <div className="text-[#6E6E73]">
                  Chọn một tác vụ phía trên để tóm tắt số liệu, đề xuất cập nhật hoặc soạn bài đăng cho mã {rec.ticker}.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
