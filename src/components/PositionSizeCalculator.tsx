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
        <section className="apple-card flex flex-wrap items-center justify-between gap-4 rounded-[22px] p-5 sm:p-6">
          <div className="max-w-3xl">
            <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
              Tính quy mô vị thế &amp; Quản trị rủi ro
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#A1A1A6] sm:text-sm">
              Tính khối lượng cổ phiếu nên mua dựa trên <strong className="text-white">tỷ trọng dự kiến</strong> và{' '}
              <strong className="text-white">ngưỡng rủi ro tối đa</strong> trên phần vốn phân bổ, làm tròn xuống lô chẵn 100 cổ phiếu.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="apple-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#0A84FF]" />
            Đặt lại mặc định
          </button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Input Controls Bento Card */}
        <section className="apple-card rounded-[22px] p-5 sm:p-6 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                {activeRec
                  ? `Thông số vị thế ${activeRec.ticker}`
                  : 'Thông số tính quy mô mua'}
              </h2>
              {isAdmin && (
                <p className="mt-0.5 text-xs text-[#8E8E93]">
                  Đơn vị VND · Tự động làm tròn theo lô chẵn 100 cổ phiếu
                </p>
              )}
            </div>

            {embedded && activeRec && onOpenStandalone && (
              <button
                type="button"
                onClick={() => onOpenStandalone(activeRec)}
                className="apple-btn-tinted inline-flex min-h-[34px] items-center gap-1 rounded-full px-3.5 py-1 text-xs font-semibold"
              >
                Mở trang đầy đủ
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="mt-5 space-y-5">
            {!embedded && recommendations.length > 0 && (
              <div>
                <label
                  htmlFor="calc-stock-select"
                  className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]"
                >
                  Chọn mã từ khuyến nghị Hoàng Dự VBSE
                </label>
                <select
                  id="calc-stock-select"
                  value={selectedId}
                  onChange={(e) => handleSelectStockChange(e.target.value)}
                  className="apple-input min-h-[42px] w-full rounded-[12px] px-3.5 py-2 text-sm font-semibold"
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

            {activeRec && (
              <div className="apple-well flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-xs">
                <span className="font-semibold text-[#A1A1A6]">
                  Lấy giá mua {activeRec.ticker} theo:
                </span>
                <div className="apple-segmented inline-flex rounded-[10px]">
                  <button
                    type="button"
                    onClick={() => applyRecommendationPrices(activeRec, 'BASE')}
                    className={`rounded-[7px] px-3 py-1.5 font-semibold transition-all ${
                      priceBasis === 'BASE'
                        ? 'apple-segment-active'
                        : 'text-[#A1A1A6] hover:text-white'
                    }`}
                  >
                    Giá KN ({formatVnd(activeRec.basePrice * 1000)} đ)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyRecommendationPrices(activeRec, 'CURRENT')}
                    className={`rounded-[7px] px-3 py-1.5 font-semibold transition-all ${
                      priceBasis === 'CURRENT'
                        ? 'apple-segment-active'
                        : 'text-[#A1A1A6] hover:text-white'
                    }`}
                  >
                    Giá HT ({formatVnd(activeRec.currentPrice * 1000)} đ)
                  </button>
                </div>
              </div>
            )}

            {isSellRec && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/12 p-3.5 text-xs leading-relaxed text-[#FF453A]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Khuyến nghị {activeRec?.ticker} đang ở trạng thái <strong className="text-white">BÁN</strong> (mức cắt lỗ{' '}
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
                  className="text-xs font-semibold text-[#A1A1A6]"
                >
                  Tổng vốn đầu tư (VND)
                </label>
                <span className="font-mono-num text-xs font-bold text-[#0A84FF]">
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
                className="apple-input font-mono-num min-h-[42px] w-full rounded-[12px] px-3.5 py-2 text-base font-bold sm:text-sm"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CAPITAL_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setCapitalVnd(preset.value)}
                    className={`min-h-[32px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                      capitalVnd === preset.value
                        ? 'apple-btn-primary'
                        : 'apple-btn-secondary'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Target Portfolio Weight (%) */}
            <div className="apple-well rounded-2xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label
                    htmlFor="calc-weight-input"
                    className="text-xs font-bold text-white"
                  >
                    Tỷ trọng dự kiến tối đa (% tổng vốn)
                  </label>
                  <div className="font-mono-num mt-0.5 text-xs text-[#A1A1A6]">
                    Vốn phân bổ tối đa:{' '}
                    <span className="font-bold text-white">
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
                    className="apple-input font-mono-num min-h-[36px] w-16 rounded-[10px] px-2.5 py-1 text-right text-sm font-bold text-[#0A84FF]"
                  />
                  <span className="text-sm font-bold text-[#0A84FF]">%</span>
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
                className="mt-3.5 h-2 w-full cursor-pointer accent-[#0A84FF]"
              />

              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-[#8E8E93]">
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
                    className={`min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      targetWeightPct === pct
                        ? 'apple-btn-primary'
                        : 'bg-white/[0.08] text-[#F5F5F7] hover:bg-white/[0.15]'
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
                  className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]"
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
                  className="apple-input font-mono-num min-h-[42px] w-full rounded-[12px] px-3 py-2 text-sm font-bold"
                />
                <div className="font-mono-num mt-1 text-[11px] text-[#8E8E93]">
                  {formatVnd(entryPriceVnd || 0)} đ/cp
                </div>
              </div>

              <div>
                <label
                  htmlFor="calc-stoploss-input"
                  className="mb-1.5 block text-xs font-semibold text-[#FF453A]"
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
                  className="apple-input font-mono-num min-h-[42px] w-full rounded-[12px] border-[#FF453A]/35 px-3 py-2 text-sm font-bold text-[#FF453A]"
                />
                <div className="font-mono-num mt-1 text-[11px] font-medium text-[#FF453A]">
                  {formatVnd(stopLossVnd || 0)} đ/cp
                </div>
              </div>

              <div>
                <label
                  htmlFor="calc-target-input"
                  className="mb-1.5 block text-xs font-semibold text-[#30D158]"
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
                  className="apple-input font-mono-num min-h-[42px] w-full rounded-[12px] border-[#30D158]/35 px-3 py-2 text-sm font-bold text-[#30D158]"
                />
                <div className="font-mono-num mt-1 text-[11px] font-medium text-[#30D158]">
                  {formatVnd(targetPriceVnd || 0)} đ/cp
                </div>
              </div>
            </div>

            {/* Risk Percentage Slider & Quick Pills */}
            <div className="apple-well rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label
                    htmlFor="calc-risk-slider"
                    className="text-xs font-bold text-white"
                  >
                    Mức rủi ro tối đa trên vốn phân bổ
                  </label>
                  <div className="font-mono-num mt-0.5 text-xs text-[#A1A1A6]">
                    Ngân sách rủi ro:{' '}
                    <span className="font-bold text-white">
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
                    className="apple-input font-mono-num min-h-[36px] w-16 rounded-[10px] px-2.5 py-1 text-right text-sm font-bold text-[#0A84FF]"
                  />
                  <span className="text-sm font-bold text-[#0A84FF]">%</span>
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
                className="mt-3.5 h-2 w-full cursor-pointer accent-[#0A84FF]"
              />

              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-[#8E8E93]">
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
                    className={`min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      riskPct === pct
                        ? 'apple-btn-primary'
                        : 'bg-white/[0.08] text-[#F5F5F7] hover:bg-white/[0.15]'
                    }`}
                  >
                    {formatPctLabel(pct)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right: Apple System Blue Result Banner + Breakdown */}
        <section className="apple-card flex flex-col justify-between gap-5 rounded-[22px] p-5 sm:p-6 lg:col-span-6">
          <div className="space-y-4">
            {!result.isValid ? (
              <div className="flex items-start gap-3 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/14 p-4 text-sm text-[#FF453A]">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <div className="font-bold text-white">Thông số chưa hợp lệ</div>
                  <p className="mt-1 text-xs">{result.error}</p>
                </div>
              </div>
            ) : (
              <>
                {/* Apple System Blue Result Bento */}
                <div className="apple-hero-blue rounded-[22px] p-5 text-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-white/90">
                      Quy mô mua tham khảo
                    </span>
                    <span
                      data-testid="calc-limiting-factor"
                      className="rounded-full bg-white/20 px-3 py-0.5 text-[11px] font-semibold text-white"
                    >
                      {limitingFactorText}
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline gap-2.5">
                    <span
                      data-testid="calc-recommended-shares"
                      className="font-mono-num text-4xl font-bold tracking-tight text-white sm:text-[44px]"
                    >
                      {formatVnd(result.recommendedShares)}
                    </span>
                    <span className="text-base font-medium text-white/90">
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
                <div className="apple-well rounded-2xl p-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs font-medium text-[#A1A1A6]">
                        Tỷ trọng dự kiến
                      </div>
                      <div
                        data-testid="calc-target-weight"
                        className="font-mono-num mt-0.5 text-xl font-bold text-white"
                      >
                        {formatPctLabel(result.targetWeightPct)}
                      </div>
                      <div className="font-mono-num text-[11px] text-[#8E8E93]">
                        Tối đa {formatVnd(result.targetAllocationVnd)} đ
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs font-medium text-[#A1A1A6]">
                        Tỷ trọng thực tế
                      </div>
                      <div
                        data-testid="calc-actual-weight"
                        className="font-mono-num mt-0.5 text-xl font-bold text-[#0A84FF]"
                      >
                        {formatCommaDecimal(result.actualWeightPct, 2)}%
                      </div>
                      <div className="font-mono-num text-[11px] text-[#8E8E93]">
                        {formatVnd(result.orderValueVnd)} đ / {formatVnd(capitalVnd)} đ
                      </div>
                    </div>
                  </div>

                  <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-white/[0.1]">
                    <div
                      className="h-full rounded-full bg-[#0A84FF] transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, result.actualWeightPct))}%`,
                      }}
                    />
                    {result.targetWeightPct < 100 && (
                      <div
                        title={`Mục tiêu tỷ trọng dự kiến ${result.targetWeightPct}%`}
                        className="absolute top-0 bottom-0 w-0.5 bg-white"
                        style={{ left: `${Math.min(100, result.targetWeightPct)}%` }}
                      />
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#8E8E93]">
                    <span>0%</span>
                    <span className="font-medium text-[#A1A1A6]">
                      {result.actualWeightPct <= result.targetWeightPct
                        ? `Nằm trong giới hạn (${formatPctLabel(result.targetWeightPct)})`
                        : 'Đạt tối đa theo lô giao dịch'}
                    </span>
                    <span>100%</span>
                  </div>
                </div>

                {/* Breakdown Ledger */}
                <div>
                  <div className="mb-2 text-xs font-semibold text-[#A1A1A6]">
                    Chi tiết phân bổ &amp; Kịch bản lãi / lỗ
                  </div>
                  <dl className="apple-well overflow-hidden rounded-2xl divide-y divide-white/[0.07] text-[13.5px]">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#A1A1A6]">Giá trị vị thế (Số tiền giải ngân)</dt>
                      <dd
                        data-testid="calc-order-value"
                        className="font-mono-num shrink-0 font-bold text-[#0A84FF]"
                      >
                        {formatVnd(result.orderValueVnd)} đ
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#A1A1A6]">
                        Ngân sách chịu rủi ro ({formatPctLabel(riskPct)} vốn phân bổ)
                      </dt>
                      <dd
                        data-testid="calc-risk-budget"
                        className="font-mono-num shrink-0 font-bold text-white"
                      >
                        {formatVnd(result.riskBudgetVnd)} đ
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#A1A1A6]">Lỗ tối đa nếu chạm giá cắt lỗ</dt>
                      <dd
                        data-testid="calc-loss-at-stop"
                        className="font-mono-num shrink-0 font-bold text-[#FF453A]"
                      >
                        −{formatVnd(Math.abs(result.lossAtStopVnd))} đ
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#A1A1A6]">Lãi dự kiến nếu đạt giá mục tiêu</dt>
                      <dd
                        data-testid="calc-profit-at-target"
                        className="font-mono-num shrink-0 font-bold text-[#30D158]"
                      >
                        +{formatVnd(result.profitAtTargetVnd)} đ
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#A1A1A6]">Tỷ lệ Lợi nhuận / Rủi ro</dt>
                      <dd
                        data-testid="calc-rr-ratio"
                        className="font-mono-num shrink-0 font-bold text-white"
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
          <div className="apple-well space-y-1.5 rounded-2xl p-4 text-xs leading-relaxed text-[#A1A1A6]">
            <div>
              <span className="font-bold text-white">Công thức: </span>
              Vốn phân bổ = Tổng vốn × Tỷ trọng · Ngân sách rủi ro = Vốn phân bổ × Tỷ lệ rủi ro · Số cp = min[Ngân sách rủi ro / (Giá mua − Cắt lỗ), Vốn phân bổ / Giá mua], làm tròn xuống lô 100.
            </div>
            <div className="border-t border-white/[0.07] pt-2 text-[11px] text-[#8E8E93]">
              Giả định không dùng margin và chưa tính phí, thuế, trượt giá. Giá cắt lỗ không bảo đảm khớp chính xác tuyệt đối.
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
