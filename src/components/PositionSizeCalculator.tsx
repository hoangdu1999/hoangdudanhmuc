import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { Recommendation } from '../domain/types';
import { calculatePositionSize, formatVnd } from '../domain/positionSize';

interface PositionSizeCalculatorProps {
  recommendations?: Recommendation[];
  initialRecommendation?: Recommendation | null;
  embedded?: boolean;
  isAdmin?: boolean;
  onOpenStandalone?: (rec?: Recommendation | null) => void;
}

const CAPITAL_PRESETS = [
  { label: '50 triệu', value: 50_000_000 },
  { label: '100 triệu', value: 100_000_000 },
  { label: '200 triệu', value: 200_000_000 },
  { label: '500 triệu', value: 500_000_000 },
];

const WEIGHT_PRESETS = [10, 15, 20, 30, 50, 100];
const RISK_PRESETS = [0.5, 1, 2, 3, 5, 10];

function formatCommaDecimal(value: number, digits = 2): string {
  return value.toFixed(digits).replace('.', ',');
}

function formatPctLabel(value: number): string {
  return Number.isInteger(value) ? `${value}%` : `${String(value).replace('.', ',')}%`;
}

export const PositionSizeCalculator: React.FC<PositionSizeCalculatorProps> = ({
  recommendations = [],
  initialRecommendation = null,
  embedded = false,
  isAdmin = false,
  onOpenStandalone,
}) => {
  const defaultSelected = useMemo(() => {
    if (initialRecommendation) return initialRecommendation;
    if (recommendations.length === 0) return null;
    const ocb = recommendations.find((r) => r.ticker === 'OCB');
    return ocb ?? recommendations.find((r) => r.action === 'MUA') ?? recommendations[0];
  }, [initialRecommendation, recommendations]);

  const [selectedId, setSelectedId] = useState<string>(
    defaultSelected ? defaultSelected.id : 'CUSTOM'
  );
  const [capitalVnd, setCapitalVnd] = useState<number>(100_000_000);
  const [targetWeightPct, setTargetWeightPct] = useState<number>(20);
  const [entryPriceVnd, setEntryPriceVnd] = useState<number>(
    defaultSelected ? Math.round(defaultSelected.basePrice * 1000) : 10_480
  );
  const [stopLossVnd, setStopLossVnd] = useState<number>(
    defaultSelected ? Math.round(defaultSelected.stopLossPrice * 1000) : 10_190
  );
  const [targetPriceVnd, setTargetPriceVnd] = useState<number>(
    defaultSelected ? Math.round(defaultSelected.targetPrice * 1000) : 10_800
  );
  const [riskPct, setRiskPct] = useState<number>(1);
  const [priceBasis, setPriceBasis] = useState<'BASE' | 'CURRENT'>('BASE');

  const activeRec = useMemo(() => {
    if (embedded && initialRecommendation) return initialRecommendation;
    if (selectedId === 'CUSTOM') return null;
    return (
      recommendations.find((r) => r.id === selectedId) ??
      (initialRecommendation?.id === selectedId ? initialRecommendation : null)
    );
  }, [embedded, initialRecommendation, recommendations, selectedId]);

  const applyRecommendationPrices = (
    rec: Recommendation,
    basis: 'BASE' | 'CURRENT' = 'BASE'
  ) => {
    const entry = basis === 'CURRENT' ? rec.currentPrice : rec.basePrice;
    setEntryPriceVnd(Math.round(entry * 1000));
    setStopLossVnd(Math.round(rec.stopLossPrice * 1000));
    setTargetPriceVnd(Math.round(rec.targetPrice * 1000));
    setPriceBasis(basis);
  };

  useEffect(() => {
    if (initialRecommendation) {
      setSelectedId(initialRecommendation.id);
      applyRecommendationPrices(initialRecommendation, 'BASE');
    }
  }, [initialRecommendation]);

  const handleSelectStockChange = (id: string) => {
    setSelectedId(id);
    if (id === 'CUSTOM') return;
    const found = recommendations.find((r) => r.id === id);
    if (found) {
      applyRecommendationPrices(found, 'BASE');
    }
  };

  const handleResetDefaults = () => {
    setCapitalVnd(100_000_000);
    setTargetWeightPct(20);
    setRiskPct(1);
    if (activeRec) {
      applyRecommendationPrices(activeRec, 'BASE');
    } else {
      setEntryPriceVnd(10_480);
      setStopLossVnd(10_190);
      setTargetPriceVnd(10_800);
    }
  };

  const result = useMemo(
    () =>
      calculatePositionSize({
        capitalVnd,
        entryPriceVnd,
        stopLossVnd,
        targetPriceVnd,
        riskPct,
        targetWeightPct,
      }),
    [capitalVnd, entryPriceVnd, stopLossVnd, targetPriceVnd, riskPct, targetWeightPct]
  );

  const isSellRec = activeRec?.action === 'BAN';

  const limitingFactorText =
    result.limitingFactor === 'TARGET_WEIGHT'
      ? `Giới hạn theo tỷ trọng (${formatPctLabel(result.targetWeightPct)})`
      : result.limitingFactor === 'RISK_BUDGET'
        ? `Giới hạn theo rủi ro ${formatPctLabel(riskPct)} trên vốn phân bổ`
        : 'Giới hạn theo tổng vốn hiện có';

  return (
    <div className="space-y-5">
      {!embedded && (
        <section className="apple-widget flex flex-wrap items-center justify-between gap-4 rounded-[24px] p-5 sm:p-6">
          <div className="max-w-3xl">
            <h2 className="font-display text-lg font-extrabold tracking-tight text-[#1D1D1F] sm:text-xl">
              Công cụ tính vốn đầu tư
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6E6E73] sm:text-sm">
              Tính số lượng cổ phiếu nên mua dựa trên <strong className="text-[#1D1D1F]">tỷ trọng dự kiến</strong> và{' '}
              <strong className="text-[#1D1D1F]">ngưỡng rủi ro tối đa</strong> trên phần vốn phân bổ, làm tròn xuống lô 100 cổ phiếu.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Đặt lại mặc định
          </button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Apple Input Controls Card */}
        <section className="apple-widget rounded-[24px] p-5 sm:p-6 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.06] pb-4">
            <div>
              <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F]">
                {activeRec
                  ? `Thông số vị thế ${activeRec.ticker}`
                  : 'Thông số tính quy mô mua'}
              </h2>
              {isAdmin && (
                <p className="mt-0.5 text-xs text-[#86868B]">
                  Đơn vị VND · Tính tức thời theo lô 100 cổ phiếu
                </p>
              )}
            </div>

            {embedded && activeRec && onOpenStandalone && (
              <button
                type="button"
                onClick={() => onOpenStandalone(activeRec)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[#007AFF]/10 px-3 py-1 text-xs font-semibold text-[#007AFF] hover:bg-[#007AFF]/18"
              >
                Mở trang đầy đủ
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="mt-5 space-y-5">
            {/* Stock preset selector */}
            {!embedded && recommendations.length > 0 && (
              <div>
                <label
                  htmlFor="calc-stock-select"
                  className="mb-1.5 block text-xs font-semibold text-[#6E6E73]"
                >
                  Chọn mã từ khuyến nghị Hoàng Dự
                </label>
                <select
                  id="calc-stock-select"
                  value={selectedId}
                  onChange={(e) => handleSelectStockChange(e.target.value)}
                  className="fin-input min-h-[44px] w-full rounded-2xl bg-[#F5F5F7] px-3.5 py-2.5 text-sm font-semibold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none"
                >
                  {recommendations.map((rec) => (
                    <option key={rec.id} value={rec.id}>
                      {rec.ticker} ({rec.action}) — KN {formatVnd(rec.basePrice * 1000)} đ · SL{' '}
                      {formatVnd(rec.stopLossPrice * 1000)} đ · MT{' '}
                      {formatVnd(rec.targetPrice * 1000)} đ
                    </option>
                  ))}
                  <option value="CUSTOM">Tự nhập thông số thủ công</option>
                </select>
              </div>
            )}

            {/* Apple Segmented Price Basis Toggle */}
            {activeRec && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F5F5F7] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[#6E6E73]">
                  Lấy giá mua {activeRec.ticker} theo:
                </span>
                <div className="inline-flex rounded-[10px] bg-black/[0.06] p-0.5">
                  <button
                    type="button"
                    onClick={() => applyRecommendationPrices(activeRec, 'BASE')}
                    className={`rounded-[8px] px-3 py-1.5 font-semibold transition-all ${
                      priceBasis === 'BASE'
                        ? 'bg-white text-[#1D1D1F] shadow-xs'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    Giá KN ({formatVnd(activeRec.basePrice * 1000)} đ)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyRecommendationPrices(activeRec, 'CURRENT')}
                    className={`rounded-[8px] px-3 py-1.5 font-semibold transition-all ${
                      priceBasis === 'CURRENT'
                        ? 'bg-white text-[#1D1D1F] shadow-xs'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    Giá HT ({formatVnd(activeRec.currentPrice * 1000)} đ)
                  </button>
                </div>
              </div>
            )}

            {isSellRec && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-[#FF3B30]/10 p-3.5 text-xs leading-relaxed text-[#D70015]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Khuyến nghị {activeRec?.ticker} đang ở trạng thái <strong>BÁN</strong> (mức cắt lỗ{' '}
                  {formatVnd((activeRec?.stopLossPrice ?? 0) * 1000)} đ cao hơn giá khuyến nghị). Bạn có thể tự
                  điều chỉnh các mức giá bên dưới nếu muốn tính kịch bản mua vào.
                </span>
              </div>
            )}

            {/* Total Capital */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="calc-capital-input"
                  className="text-xs font-semibold text-[#6E6E73]"
                >
                  Tổng vốn (đ)
                </label>
                <span className="font-mono-num text-xs font-bold text-[#007AFF]">
                  {formatVnd(capitalVnd || 0)} đ
                </span>
              </div>
              <input
                id="calc-capital-input"
                type="number"
                min={1000000}
                step={1000000}
                value={capitalVnd || ''}
                onChange={(e) => setCapitalVnd(Number(e.target.value))}
                className="fin-input font-mono-num min-h-[44px] w-full rounded-2xl bg-[#F5F5F7] px-4 py-2.5 text-base font-bold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none sm:text-sm"
              />
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {CAPITAL_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setCapitalVnd(preset.value)}
                    className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                      capitalVnd === preset.value
                        ? 'bg-[#007AFF] text-white shadow-xs'
                        : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-black/[0.08]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Target Portfolio Weight (%) */}
            <div className="rounded-2xl bg-[#F5F5F7] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label
                    htmlFor="calc-weight-input"
                    className="text-xs font-bold text-[#1D1D1F]"
                  >
                    Tỷ trọng dự kiến tối đa (% tổng vốn)
                  </label>
                  <div className="font-mono-num mt-0.5 text-xs text-[#6E6E73]">
                    Vốn phân bổ tối đa:{' '}
                    <span className="font-bold text-[#1D1D1F]">
                      {formatVnd(
                        Math.round(
                          (Number.isFinite(capitalVnd) ? capitalVnd : 0) *
                            ((Number.isFinite(targetWeightPct) ? targetWeightPct : 0) / 100)
                        )
                      )}{' '}
                      đ
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="calc-weight-input"
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={targetWeightPct || ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTargetWeightPct(Number.isFinite(val) ? val : 0);
                    }}
                    aria-label="Nhập tỷ trọng dự kiến (%)"
                    className="font-mono-num min-h-[38px] w-16 rounded-xl bg-white px-2.5 py-1 text-right text-sm font-extrabold text-[#007AFF] shadow-xs focus:ring-2 focus:ring-[#007AFF]/25 focus:outline-none"
                  />
                  <span className="text-sm font-extrabold text-[#007AFF]">%</span>
                </div>
              </div>

              <input
                id="calc-weight-slider"
                type="range"
                min={5}
                max={100}
                step={5}
                value={Math.min(100, Math.max(5, targetWeightPct || 5))}
                onChange={(e) => setTargetWeightPct(Number(e.target.value))}
                aria-label="Thanh trượt tỷ trọng dự kiến"
                className="mt-3.5 h-2 w-full cursor-pointer accent-[#007AFF]"
              />

              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-[#86868B]">
                <span>Phân tán · 5%</span>
                <span>Tối đa · 100%</span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {WEIGHT_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    data-testid={`weight-preset-${pct}`}
                    onClick={() => setTargetWeightPct(pct)}
                    className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      targetWeightPct === pct
                        ? 'bg-[#007AFF] text-white shadow-xs'
                        : 'bg-white text-[#1D1D1F] hover:bg-black/[0.06]'
                    }`}
                  >
                    {pct === 100 ? '100% (Tối đa)' : `${pct}%`}
                  </button>
                ))}
              </div>
            </div>

            {/* Price Inputs Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="calc-entry-input"
                  className="mb-1.5 block text-xs font-semibold text-[#6E6E73]"
                >
                  Giá mua (đ/cp)
                </label>
                <input
                  id="calc-entry-input"
                  type="number"
                  min={100}
                  step={10}
                  value={entryPriceVnd || ''}
                  onChange={(e) => setEntryPriceVnd(Number(e.target.value))}
                  className="fin-input font-mono-num min-h-[44px] w-full rounded-2xl bg-[#F5F5F7] px-3.5 py-2 text-sm font-bold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none"
                />
                <div className="font-mono-num mt-1 text-[11px] text-[#86868B]">
                  {formatVnd(entryPriceVnd || 0)} đ/cp
                </div>
              </div>

              <div>
                <label
                  htmlFor="calc-stoploss-input"
                  className="mb-1.5 block text-xs font-semibold text-[#6E6E73]"
                >
                  Giá cắt lỗ (đ/cp)
                </label>
                <input
                  id="calc-stoploss-input"
                  type="number"
                  min={100}
                  step={10}
                  value={stopLossVnd || ''}
                  onChange={(e) => setStopLossVnd(Number(e.target.value))}
                  className="fin-input font-mono-num min-h-[44px] w-full rounded-2xl bg-[#F5F5F7] px-3.5 py-2 text-sm font-bold text-[#D70015] focus:bg-white focus:ring-2 focus:ring-[#FF3B30]/20 focus:outline-none"
                />
                <div className="font-mono-num mt-1 text-[11px] font-medium text-[#D70015]">
                  {formatVnd(stopLossVnd || 0)} đ/cp
                </div>
              </div>

              <div>
                <label
                  htmlFor="calc-target-input"
                  className="mb-1.5 block text-xs font-semibold text-[#6E6E73]"
                >
                  Giá mục tiêu (đ/cp)
                </label>
                <input
                  id="calc-target-input"
                  type="number"
                  min={100}
                  step={10}
                  value={targetPriceVnd || ''}
                  onChange={(e) => setTargetPriceVnd(Number(e.target.value))}
                  className="fin-input font-mono-num min-h-[44px] w-full rounded-2xl bg-[#F5F5F7] px-3.5 py-2 text-sm font-bold text-[#1E8E3E] focus:bg-white focus:ring-2 focus:ring-[#34C759]/20 focus:outline-none"
                />
                <div className="font-mono-num mt-1 text-[11px] font-medium text-[#1E8E3E]">
                  {formatVnd(targetPriceVnd || 0)} đ/cp
                </div>
              </div>
            </div>

            {/* Risk Percentage Slider & Quick Pills */}
            <div className="rounded-2xl bg-[#F5F5F7] p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label
                    htmlFor="calc-risk-slider"
                    className="text-xs font-bold text-[#1D1D1F]"
                  >
                    Mức rủi ro tối đa trên vốn phân bổ
                  </label>
                  <div className="font-mono-num mt-0.5 text-xs text-[#6E6E73]">
                    Ngân sách rủi ro:{' '}
                    <span className="font-bold text-[#1D1D1F]">
                      {formatVnd(result.riskBudgetVnd)} đ
                    </span>{' '}
                    ({formatCommaDecimal(result.riskOnTotalCapitalPct, 2)}% tổng vốn)
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="calc-risk-input"
                    type="number"
                    min={0.1}
                    max={100}
                    step={0.5}
                    value={riskPct || ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setRiskPct(Number.isFinite(val) ? val : 0);
                    }}
                    aria-label="Nhập mức rủi ro trên vốn phân bổ (%)"
                    className="font-mono-num min-h-[38px] w-16 rounded-xl bg-white px-2.5 py-1 text-right text-sm font-extrabold text-[#007AFF] shadow-xs focus:ring-2 focus:ring-[#007AFF]/25 focus:outline-none"
                  />
                  <span className="text-sm font-extrabold text-[#007AFF]">%</span>
                </div>
              </div>

              <input
                id="calc-risk-slider"
                type="range"
                min={0.5}
                max={10}
                step={0.5}
                value={Math.min(10, Math.max(0.5, riskPct || 0.5))}
                onChange={(e) => setRiskPct(Number(e.target.value))}
                className="mt-3.5 h-2 w-full cursor-pointer accent-[#007AFF]"
              />

              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-[#86868B]">
                <span>Thận trọng · 0,5%</span>
                <span>Linh hoạt · 10%</span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {RISK_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    data-testid={`risk-preset-${pct}`}
                    onClick={() => setRiskPct(pct)}
                    className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      riskPct === pct
                        ? 'bg-[#007AFF] text-white shadow-xs'
                        : 'bg-white text-[#1D1D1F] hover:bg-black/[0.06]'
                    }`}
                  >
                    {formatPctLabel(pct)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right: Apple Colorful Hero Result + iOS Grouped Breakdown */}
        <section className="apple-widget flex flex-col justify-between gap-5 rounded-[24px] p-5 sm:p-6 lg:col-span-6">
          <div className="space-y-4">
            {!result.isValid ? (
              <div className="flex items-start gap-3 rounded-2xl bg-[#FF3B30]/10 p-4 text-sm text-[#D70015]">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <div className="font-bold">Thông số chưa hợp lệ</div>
                  <p className="mt-1 text-xs">{result.error}</p>
                </div>
              </div>
            ) : (
              <>
                {/* Vivid Apple Blue Hero Result Widget */}
                <div className="apple-widget-blue rounded-[22px] p-5 text-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-white/90">
                      Quy mô mua tham khảo
                    </span>
                    <span
                      data-testid="calc-limiting-factor"
                      className="rounded-full bg-white/18 px-2.5 py-0.5 text-[11px] font-semibold text-white"
                    >
                      {limitingFactorText}
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline gap-2.5">
                    <span
                      data-testid="calc-recommended-shares"
                      className="font-mono-num text-4xl font-extrabold tracking-tight text-white sm:text-[42px]"
                    >
                      {formatVnd(result.recommendedShares)}
                    </span>
                    <span className="text-base font-semibold text-white/85">
                      cổ phiếu
                    </span>
                  </div>

                  <div className="mt-3 text-xs leading-relaxed text-white/85">
                    Tương đương{' '}
                    <span className="font-mono-num font-bold text-white">
                      {result.lots} lô
                    </span>{' '}
                    (100 cp/lô) · Theo cắt lỗ tối đa{' '}
                    <span className="font-mono-num font-bold text-white">
                      {formatVnd(result.sharesByRisk)} cp
                    </span>{' '}
                    · Theo tỷ trọng {formatPctLabel(result.targetWeightPct)} tối đa{' '}
                    <span className="font-mono-num font-bold text-white">
                      {formatVnd(result.sharesByWeight)} cp
                    </span>
                  </div>
                </div>

                {/* Portfolio Weight Comparison Block */}
                <div className="rounded-2xl bg-[#F5F5F7] p-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-[11px] font-medium text-[#86868B]">
                        Tỷ trọng dự kiến
                      </div>
                      <div
                        data-testid="calc-target-weight"
                        className="font-mono-num mt-0.5 text-xl font-extrabold text-[#1D1D1F]"
                      >
                        {formatPctLabel(result.targetWeightPct)}
                      </div>
                      <div className="font-mono-num text-[11px] text-[#6E6E73]">
                        Tối đa {formatVnd(result.targetAllocationVnd)} đ
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[11px] font-medium text-[#86868B]">
                        Tỷ trọng thực tế
                      </div>
                      <div
                        data-testid="calc-actual-weight"
                        className="font-mono-num mt-0.5 text-xl font-extrabold text-[#007AFF]"
                      >
                        {formatCommaDecimal(result.actualWeightPct, 2)}%
                      </div>
                      <div className="font-mono-num text-[11px] text-[#6E6E73]">
                        {formatVnd(result.orderValueVnd)} đ / {formatVnd(capitalVnd)} đ
                      </div>
                    </div>
                  </div>

                  <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#007AFF] transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, result.actualWeightPct))}%`,
                      }}
                    />
                    {result.targetWeightPct < 100 && (
                      <div
                        title={`Mục tiêu tỷ trọng dự kiến ${result.targetWeightPct}%`}
                        className="absolute top-0 bottom-0 w-0.5 bg-[#1D1D1F]/60"
                        style={{ left: `${Math.min(100, result.targetWeightPct)}%` }}
                      />
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#86868B]">
                    <span>0%</span>
                    <span className="font-medium text-[#6E6E73]">
                      {result.actualWeightPct <= result.targetWeightPct
                        ? `Nằm trong giới hạn (${formatPctLabel(result.targetWeightPct)})`
                        : 'Đạt tối đa theo lô giao dịch'}
                    </span>
                    <span>100%</span>
                  </div>
                </div>

                {/* iOS Grouped Breakdown List (exact style matching screenshot) */}
                <div>
                  <div className="mb-2 text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
                    CHI TIẾT PHÂN BỔ &amp; RỦI RO
                  </div>
                  <dl className="overflow-hidden rounded-2xl bg-[#F5F5F7] divide-y divide-black/[0.06] text-[13px]">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#6E6E73]">Giá trị vị thế (Số tiền mua)</dt>
                      <dd
                        data-testid="calc-order-value"
                        className="font-mono-num shrink-0 font-extrabold text-[#007AFF]"
                      >
                        {formatVnd(result.orderValueVnd)} đ
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#6E6E73]">
                        Ngân sách chịu rủi ro ({formatPctLabel(riskPct)} vốn phân bổ)
                      </dt>
                      <dd
                        data-testid="calc-risk-budget"
                        className="font-mono-num shrink-0 font-bold text-[#1D1D1F]"
                      >
                        {formatVnd(result.riskBudgetVnd)} đ
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#6E6E73]">Lỗ nếu chạm giá cắt lỗ</dt>
                      <dd
                        data-testid="calc-loss-at-stop"
                        className="font-mono-num shrink-0 font-bold text-[#D70015]"
                      >
                        −{formatVnd(Math.abs(result.lossAtStopVnd))} đ
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#6E6E73]">Lãi nếu đạt giá mục tiêu</dt>
                      <dd
                        data-testid="calc-profit-at-target"
                        className="font-mono-num shrink-0 font-bold text-[#1E8E3E]"
                      >
                        +{formatVnd(result.profitAtTargetVnd)} đ
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#6E6E73]">Tỷ lệ Lợi nhuận / Rủi ro</dt>
                      <dd
                        data-testid="calc-rr-ratio"
                        className="font-mono-num shrink-0 font-extrabold text-[#1D1D1F]"
                      >
                        {result.rrRatio !== null
                          ? `${formatCommaDecimal(result.rrRatio, 2)} : 1`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </>
            )}
          </div>

          {/* Formula & Disclaimer */}
          <div className="space-y-1.5 rounded-2xl bg-[#F5F5F7] p-4 text-xs leading-relaxed text-[#6E6E73]">
            <div>
              <span className="font-bold text-[#1D1D1F]">Công thức: </span>
              Vốn phân bổ = Tổng vốn × Tỷ trọng · Ngân sách rủi ro = Vốn phân bổ × Tỷ lệ rủi ro · Số cp = min[Ngân sách rủi ro / (Giá mua − Cắt lỗ), Vốn phân bổ / Giá mua], làm tròn xuống lô 100.
            </div>
            <div className="border-t border-black/[0.06] pt-2 text-[11px] text-[#86868B]">
              Giả định không dùng margin và chưa tính phí, thuế, trượt giá. Giá cắt lỗ không bảo đảm khớp chính xác tuyệt đối.
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
