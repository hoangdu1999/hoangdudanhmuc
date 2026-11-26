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

  const statusPillCls =
    rec.status === 'TARGET_HIT'
      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
      : rec.status === 'STOP_LOSS'
        ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
        : 'bg-[#EFF6FF] text-[#004E8E] ring-1 ring-[#004E8E]/15';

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
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="vbse-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold sm:text-sm"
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
                className="vbse-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold"
              >
                <Lock className="h-3.5 w-3.5" />
                Đóng vị thế
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenPoster(rec)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#004E8E]/25 bg-[#EFF6FF] px-3.5 py-1.5 text-xs font-semibold text-[#004E8E] transition-colors hover:bg-[#004E8E] hover:text-white"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Xuất ảnh khuyến nghị
            </button>
            <button
              type="button"
              onClick={() => onEdit(rec)}
              className="vbse-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Chỉnh sửa
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={`Xóa khuyến nghị ${rec.ticker}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDelete(rec.id)}
                className="min-h-[38px] rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
              >
                Xác nhận xóa {rec.ticker}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Executive Research Header Card */}
      <div className="vbse-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-6">
          <div className="flex items-start gap-4">
            <span
              className={`font-display flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-base font-extrabold text-white shadow-xs ${
                rec.action === 'MUA' ? 'bg-[#0B1F3A]' : 'bg-rose-700'
              }`}
            >
              {rec.ticker}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
                  {rec.ticker}
                </h1>
                <span
                  className={`rounded-md px-2.5 py-0.5 text-xs font-bold uppercase ${
                    rec.action === 'MUA'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                      : 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                  }`}
                >
                  Khuyến nghị {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusPillCls}`}>
                  {formatStatusLabel(rec.status)}
                </span>
                {rec.publishStatus === 'DRAFT' && (
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700 ring-1 ring-amber-500/25">
                    Bản nháp
                  </span>
                )}
              </div>
              <p className="mt-1 text-base font-bold text-slate-800">
                {rec.companyName}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {rec.exchange} · {rec.sector} · Mở {formatVnDate(rec.createdAt)} · Nắm giữ{' '}
                <span className="font-mono-num font-bold text-[#0F172A]">
                  {holdingDays} ngày
                </span>
              </p>
            </div>
          </div>

          <div className="w-full border-t border-slate-100 pt-3 text-left sm:w-auto sm:border-t-0 sm:pt-0 sm:text-right">
            <div className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              {rec.status === 'OPEN' ? 'Giá thị trường' : 'Giá đóng vị thế'}
            </div>
            <div className="font-mono-num mt-0.5 text-3xl font-extrabold tracking-tight text-[#0F172A]">
              {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
            </div>
            <div
              className={`font-mono-num text-sm font-bold ${
                ret >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {ret >= 0 ? '+' : ''}
              {ret.toFixed(2)}% so với giá khuyến nghị
            </div>
          </div>
        </div>

        {rec.status !== 'OPEN' && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
              rec.status === 'TARGET_HIT'
                ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800'
                : 'border-rose-200 bg-rose-50/80 text-rose-800'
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

        {/* 5-Column Key Price Strip */}
        <div className="mt-5 grid grid-cols-2 divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Giá khuyến nghị</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[#0F172A]">
              {rec.basePrice.toFixed(2)}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Vùng mua tối ưu</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[#004E8E]">
              {rec.buyZoneMin.toFixed(2)}–{rec.buyZoneMax.toFixed(2)}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Giá mục tiêu</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-emerald-700">
              {rec.targetPrice.toFixed(2)}{' '}
              <span className="text-xs font-semibold">+{upside.toFixed(1)}%</span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Mức cắt lỗ</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-rose-600">
              {rec.stopLossPrice.toFixed(2)}{' '}
              <span className="text-xs font-semibold">-{downside.toFixed(1)}%</span>
            </div>
          </div>
          <div className="col-span-2 px-4 py-3.5 sm:col-span-1">
            <div className="text-[11px] font-semibold text-slate-500">Tỷ lệ Lợi nhuận / Rủi ro</div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[#0F172A]">
              1:{rr.toFixed(2)}{' '}
              <span className="text-[11px] font-medium text-slate-500">
                (Đỉnh {rec.peakReturnPct >= 0 ? '+' : ''}
                {rec.peakReturnPct.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>

        {/* Position Size CTA Bar */}
        <div className={`mt-4 flex flex-wrap items-center gap-3 pt-1 ${isAdmin ? 'justify-between' : 'justify-end'}`}>
          {isAdmin && (
            <div className="text-xs text-slate-500">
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
            className="vbse-btn-primary inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold sm:w-auto"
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

      {/* Chart + Technical Indicators */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="vbse-card rounded-2xl p-5 sm:p-6 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-[#0F172A]">
                Biểu đồ kỹ thuật &amp; Các mốc khuyến nghị
              </h2>
              {isAdmin && (
                <p className="mt-0.5 text-xs text-slate-500">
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
                  className="fin-input font-mono-num min-h-[36px] w-24 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#0F172A] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => {
                    const val = Number(customPriceInput);
                    handleSyncClick(Number.isFinite(val) && val > 0 ? val : undefined);
                  }}
                  className="vbse-btn-secondary min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  Áp giá kiểm thử
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => handleSyncClick()}
                  className="vbse-btn-primary inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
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

        {/* Technical & Fundamental Indicators */}
        <div className="vbse-card rounded-2xl p-5 sm:p-6">
          <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Chỉ báo kỹ thuật &amp; Định giá
          </div>
          <h2 className="font-display mt-1 text-base font-bold tracking-tight text-[#0F172A]">
            Thông số định lượng {rec.ticker}
          </h2>

          <dl className="mt-4 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/50 divide-y divide-slate-200/70 text-[13px]">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-slate-600">RSI (14 phiên)</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#0F172A]">
                {rec.technicals.rsi14.toFixed(1)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-slate-600">Xu hướng MACD</dt>
              <dd
                className={`shrink-0 font-bold ${
                  rec.technicals.macdSignal === 'Tích cực'
                    ? 'text-emerald-700'
                    : rec.technicals.macdSignal === 'Tiêu cực'
                      ? 'text-rose-600'
                      : 'text-amber-700'
                }`}
              >
                {rec.technicals.macdSignal}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-slate-600">MA20 / MA50</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#0F172A]">
                {rec.technicals.ma20.toFixed(2)} / {rec.technicals.ma50.toFixed(2)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-slate-600">KL / TB 20 phiên</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#0F172A]">
                {rec.technicals.volumeRatio.toFixed(2)} lần
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-slate-600">P/E dự phóng</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#0F172A]">
                {rec.technicals.pe.toFixed(1)}x
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-slate-600">P/B</dt>
              <dd className="font-mono-num shrink-0 font-bold text-[#0F172A]">
                {rec.technicals.pb.toFixed(2)}x
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-slate-600">ROE (12 tháng)</dt>
              <dd className="font-mono-num shrink-0 font-bold text-emerald-700">
                {rec.technicals.roe.toFixed(1)}%
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Investment Thesis + AI Assistant (Admin only) */}
      <div className={`grid grid-cols-1 gap-5 ${isAdmin ? 'lg:grid-cols-2' : ''}`}>
        <div className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6">
          <div className="rounded-xl border border-slate-200/80 border-l-4 border-l-[#004E8E] bg-slate-50/60 p-4">
            <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#004E8E] uppercase">
              <TrendingUp className="h-3.5 w-3.5" />
              Luận điểm đầu tư cốt lõi
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#0F172A] sm:text-[15px]">
              {rec.thesis}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 border-l-4 border-l-rose-500 bg-rose-50/25 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-rose-700 uppercase">
              <ShieldAlert className="h-3.5 w-3.5" />
              Rủi ro cần theo dõi
            </h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#0F172A] sm:text-[15px]">
              {rec.risks}
            </p>
          </div>
        </div>

        {/* AI Assistant (Admin only) */}
        {isAdmin && (
          <div className="vbse-card rounded-2xl p-5 sm:p-6">
            <div>
              <h2 className="font-display flex items-center gap-2 text-base font-bold tracking-tight text-[#0F172A]">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#004E8E]">
                  <Sparkles className="h-4 w-4" />
                </span>
                Trợ lý AI phân tích &amp; soạn nội dung
              </h2>
              <p className="mt-1 text-xs text-slate-500">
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
                  className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    aiMode === item.key
                      ? 'vbse-btn-primary'
                      : 'vbse-btn-secondary'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="mt-4 min-h-[148px] rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-sm leading-relaxed text-[#0F172A]">
              {aiLoading && (
                <div className="text-slate-500">
                  Đang tổng hợp dữ liệu và phân tích {rec.ticker}...
                </div>
              )}
              {!aiLoading && aiError && (
                <div className="text-rose-600">{aiError}</div>
              )}
              {!aiLoading && !aiError && aiContent && (
                <div className="whitespace-pre-wrap leading-relaxed">{aiContent}</div>
              )}
              {!aiLoading && !aiError && !aiContent && (
                <div className="text-slate-500">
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
