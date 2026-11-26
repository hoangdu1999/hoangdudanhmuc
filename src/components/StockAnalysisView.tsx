import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  ChevronRight,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { Recommendation, RecommendationStatus } from '../domain/types';
import {
  calculateDownsideRiskPct,
  calculateReturnPct,
  calculateRiskRewardRatio,
  calculateUpsideToTargetPct,
  mergeSectorFilterOptions,
} from '../domain/rules';
import { formatStatusLabel, formatVnDate } from '../api';

interface StockAnalysisViewProps {
  recommendations: Recommendation[];
  isAdmin?: boolean;
  onSelectDetail: (rec: Recommendation) => void;
  onOpenCalculator: (rec: Recommendation) => void;
}

export const StockAnalysisView: React.FC<StockAnalysisViewProps> = ({
  recommendations,
  isAdmin = false,
  onSelectDetail,
  onOpenCalculator,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'ALL' | 'MUA' | 'BAN'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RecommendationStatus>('ALL');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');

  const sectors = useMemo(
    () => mergeSectorFilterOptions(recommendations),
    [recommendations]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recommendations.filter((r) => {
      if (actionFilter !== 'ALL' && r.action !== actionFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (sectorFilter !== 'ALL' && r.sector !== sectorFilter) return false;
      if (q) {
        const hay = [
          r.ticker,
          r.companyName,
          r.sector,
          r.thesis,
          r.risks,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recommendations, searchQuery, actionFilter, statusFilter, sectorFilter]);

  const scrollToCard = (id: string) => {
    const el = document.getElementById(`stock-analysis-card-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Apple Filter & Search Card */}
      <section className="apple-widget rounded-[24px] p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-[#1D1D1F]">
              Phân tích từng cổ phiếu
            </h2>
            {isAdmin && (
              <p className="mt-1 text-xs leading-relaxed text-[#6E6E73]">
                Vùng giá mua, giá mục tiêu, mức cắt lỗ, luận điểm đầu tư và rủi ro theo dõi cho từng mã.
              </p>
            )}
          </div>
          <span className="font-mono-num text-xs font-semibold text-[#86868B]">
            {filtered.length} / {recommendations.length} mã
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#86868B]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã cổ phiếu, doanh nghiệp, luận điểm..."
              aria-label="Tìm kiếm phân tích cổ phiếu"
              className="fin-input min-h-[42px] w-full rounded-full bg-[#F5F5F7] py-2 pr-4 pl-10 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-7 md:col-span-7">
            <div className="sm:col-span-2">
              <select
                value={actionFilter}
                onChange={(e) =>
                  setActionFilter(e.target.value as 'ALL' | 'MUA' | 'BAN')
                }
                aria-label="Lọc theo hành động khuyến nghị"
                className="fin-input min-h-[42px] w-full rounded-full bg-[#F5F5F7] px-3.5 py-2 text-sm font-medium text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none"
              >
                <option value="ALL">Tất cả KN</option>
                <option value="MUA">Khuyến nghị MUA</option>
                <option value="BAN">Khuyến nghị BÁN</option>
              </select>
            </div>

            <div className="sm:col-span-2 md:order-3">
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | RecommendationStatus)
                }
                aria-label="Lọc theo trạng thái khuyến nghị"
                className="fin-input min-h-[42px] w-full rounded-full bg-[#F5F5F7] px-3.5 py-2 text-sm font-medium text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none"
              >
                <option value="ALL">Mọi trạng thái</option>
                <option value="OPEN">Đang mở</option>
                <option value="TARGET_HIT">Đã chốt lời</option>
                <option value="STOP_LOSS">Đã cắt lỗ</option>
              </select>
            </div>

            <div className="col-span-2 sm:col-span-3 md:order-2">
              <select
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                aria-label="Lọc theo nhóm ngành"
                className="fin-input min-h-[42px] w-full rounded-full bg-[#F5F5F7] px-3.5 py-2 text-sm font-medium text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20 focus:outline-none"
              >
                <option value="ALL">Tất cả các ngành</option>
                {sectors.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Apple Grouped Matrix Overview */}
      <section className="apple-widget rounded-[24px] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F]">
              Bảng tổng hợp mức giá &amp; chiến lược
            </h2>
            {isAdmin && (
              <p className="mt-0.5 text-xs text-[#86868B]">
                Đơn vị nghìn đồng/cp · Bấm vào mã cổ phiếu để cuộn xuống hồ sơ chi tiết
              </p>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#F5F5F7] p-8 text-center text-sm text-[#6E6E73]">
            Không tìm thấy cổ phiếu nào phù hợp với điều kiện lọc hiện tại.
          </div>
        ) : (
          <>
            {/* Mobile iOS Grouped Cards */}
            <div className="overflow-hidden rounded-2xl bg-[#F5F5F7] divide-y divide-black/[0.06] md:hidden">
              {filtered.map((rec) => {
                const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
                const rr = calculateRiskRewardRatio(
                  rec.action,
                  rec.basePrice,
                  rec.targetPrice,
                  rec.stopLossPrice
                );

                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => scrollToCard(rec.id)}
                    className="w-full p-4 text-left transition-colors active:bg-black/[0.04]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base font-extrabold text-[#1D1D1F]">
                            {rec.ticker}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              rec.action === 'MUA'
                                ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                                : 'bg-[#FF3B30]/14 text-[#D70015]'
                            }`}
                          >
                            {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                          </span>
                          <span className="text-xs font-medium text-[#6E6E73]">
                            {formatStatusLabel(rec.status)}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-[#6E6E73]">
                          {rec.companyName}
                        </div>
                      </div>
                      <div className="font-mono-num shrink-0 text-right">
                        <div className="text-sm font-extrabold text-[#1D1D1F]">
                          {rec.currentPrice.toFixed(2)}
                        </div>
                        <div
                          className={`text-xs font-bold ${
                            ret >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                          }`}
                        >
                          {ret >= 0 ? '+' : ''}
                          {ret.toFixed(1)}%
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 border-t border-black/[0.06] pt-2.5 text-xs">
                      <div>
                        <div className="text-[#86868B]">Vùng mua</div>
                        <div className="font-mono-num font-semibold text-[#1D1D1F]">
                          {rec.buyZoneMin.toFixed(1)}–{rec.buyZoneMax.toFixed(1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#86868B]">Mục tiêu</div>
                        <div className="font-mono-num font-bold text-[#1E8E3E]">
                          {rec.targetPrice.toFixed(2)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[#86868B]">Cắt lỗ · RR</div>
                        <div className="font-mono-num font-bold text-[#D70015]">
                          {rec.stopLossPrice.toFixed(2)}{' '}
                          <span className="font-semibold text-[#6E6E73]">
                            (1:{rr.toFixed(1)})
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Apple Grouped Table */}
            <div className="hidden overflow-hidden rounded-2xl bg-[#F5F5F7] md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[11px] font-semibold tracking-wider text-[#86868B] uppercase">
                    <th className="py-3 pr-3 pl-4">Mã cổ phiếu</th>
                    <th className="py-3 px-2">Khuyến nghị</th>
                    <th className="py-3 px-2 text-right">Vùng mua</th>
                    <th className="py-3 px-2 text-right">Mục tiêu</th>
                    <th className="py-3 px-2 text-right">Cắt lỗ</th>
                    <th className="py-3 px-2 text-right">Tỷ lệ RR</th>
                    <th className="py-3 pr-4 pl-2 text-right">Hiện tại</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {filtered.map((rec) => {
                    const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
                    const upside = calculateUpsideToTargetPct(rec.action, rec.basePrice, rec.targetPrice);
                    const downside = calculateDownsideRiskPct(rec.action, rec.basePrice, rec.stopLossPrice);
                    const rr = calculateRiskRewardRatio(
                      rec.action,
                      rec.basePrice,
                      rec.targetPrice,
                      rec.stopLossPrice
                    );

                    return (
                      <tr
                        key={rec.id}
                        className="transition-colors hover:bg-black/[0.03]"
                      >
                        <td className="py-3.5 pr-3 pl-4">
                          <button
                            type="button"
                            onClick={() => scrollToCard(rec.id)}
                            className="inline-flex items-center gap-1.5 text-left font-bold text-[#007AFF] hover:underline"
                          >
                            <span>{rec.ticker}</span>
                            <ChevronRight className="h-3.5 w-3.5 opacity-70" />
                          </button>
                          <div className="max-w-[230px] truncate text-xs text-[#6E6E73]">
                            {rec.companyName}
                          </div>
                        </td>
                        <td className="py-3.5 px-2 text-xs">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              rec.action === 'MUA'
                                ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                                : 'bg-[#FF3B30]/14 text-[#D70015]'
                            }`}
                          >
                            {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                          </span>
                          <div className="mt-1 text-[11px] text-[#6E6E73]">
                            {formatStatusLabel(rec.status)}
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-semibold text-[#1D1D1F]">
                            {rec.buyZoneMin.toFixed(2)} – {rec.buyZoneMax.toFixed(2)}
                          </div>
                          <div className="text-[11px] text-[#86868B]">
                            KN {rec.basePrice.toFixed(2)}
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-bold text-[#1E8E3E]">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                          <div className="text-[11px] font-semibold text-[#1E8E3E]">
                            +{upside.toFixed(1)}%
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-bold text-[#D70015]">
                            {rec.stopLossPrice.toFixed(2)}
                          </div>
                          <div className="text-[11px] font-semibold text-[#D70015]">
                            -{downside.toFixed(1)}%
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right font-semibold text-[#1D1D1F]">
                          1 : {rr.toFixed(2)}
                        </td>
                        <td className="font-mono-num py-3.5 pr-4 pl-2 text-right">
                          <div className="font-bold text-[#1D1D1F]">
                            {rec.currentPrice.toFixed(2)}
                          </div>
                          <div
                            className={`text-xs font-bold ${
                              ret >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                            }`}
                          >
                            {ret >= 0 ? '+' : ''}
                            {ret.toFixed(1)}%
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Detailed Apple Profile Cards for Every Stock */}
      {filtered.length > 0 && (
        <section className="space-y-4">
          {filtered.map((rec) => {
            const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
            const upside = calculateUpsideToTargetPct(rec.action, rec.basePrice, rec.targetPrice);
            const downside = calculateDownsideRiskPct(rec.action, rec.basePrice, rec.stopLossPrice);
            const rr = calculateRiskRewardRatio(
              rec.action,
              rec.basePrice,
              rec.targetPrice,
              rec.stopLossPrice
            );

            const statusPillCls =
              rec.status === 'TARGET_HIT'
                ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                : rec.status === 'STOP_LOSS'
                  ? 'bg-[#FF3B30]/14 text-[#D70015]'
                  : 'bg-[#007AFF]/12 text-[#007AFF]';

            return (
              <article
                key={rec.id}
                id={`stock-analysis-card-${rec.id}`}
                className="apple-widget-interactive rounded-[24px] p-5 sm:p-6"
              >
                {/* Header matching Apple Detail Card style */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <span
                      className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white ${
                        rec.action === 'MUA' ? 'bg-[#007AFF]' : 'bg-[#FF3B30]'
                      }`}
                    >
                      {rec.ticker}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-xl font-extrabold tracking-tight text-[#1D1D1F]">
                          {rec.ticker}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            rec.action === 'MUA'
                              ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                              : 'bg-[#FF3B30]/14 text-[#D70015]'
                          }`}
                        >
                          Khuyến nghị {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                        </span>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusPillCls}`}>
                          {formatStatusLabel(rec.status)}
                        </span>
                        {rec.publishStatus === 'DRAFT' && (
                          <span className="rounded-full bg-[#FF9500]/14 px-2.5 py-0.5 text-[11px] font-bold text-[#C93400]">
                            Bản nháp
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#1D1D1F]">
                        {rec.companyName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#86868B]">
                        {rec.exchange} · {rec.sector} · Mở {formatVnDate(rec.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <button
                      type="button"
                      onClick={() => onOpenCalculator(rec)}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] sm:flex-initial"
                    >
                      <Calculator className="h-3.5 w-3.5" />
                      Tính số lượng nên mua
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectDetail(rec)}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] sm:flex-initial"
                    >
                      Xem biểu đồ chi tiết
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Apple 4-Tile Grouped Price Strip (matching screenshot) */}
                <div className="mt-5 grid grid-cols-2 divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="px-4 py-3.5">
                    <div className="text-[11px] font-medium text-[#86868B]">Vùng giá mua</div>
                    <div className="font-mono-num mt-1 text-base font-extrabold text-[#007AFF]">
                      {rec.buyZoneMin.toFixed(2)} – {rec.buyZoneMax.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#6E6E73]">
                      Giá KN {rec.basePrice.toFixed(2)}
                    </div>
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="text-[11px] font-medium text-[#86868B]">Giá mục tiêu</div>
                    <div className="font-mono-num mt-1 text-base font-extrabold text-[#1E8E3E]">
                      {rec.targetPrice.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] font-semibold text-[#1E8E3E]">
                      Kỳ vọng +{upside.toFixed(1)}%
                    </div>
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="text-[11px] font-medium text-[#86868B]">Mức cắt lỗ</div>
                    <div className="font-mono-num mt-1 text-base font-extrabold text-[#D70015]">
                      {rec.stopLossPrice.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] font-semibold text-[#D70015]">
                      Rủi ro -{downside.toFixed(1)}%
                    </div>
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="text-[11px] font-medium text-[#86868B]">Hiện tại · RR</div>
                    <div className="font-mono-num mt-1 text-base font-extrabold text-[#1D1D1F]">
                      {rec.currentPrice.toFixed(2)}{' '}
                      <span
                        className={`text-xs font-bold ${
                          ret >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                        }`}
                      >
                        ({ret >= 0 ? '+' : ''}
                        {ret.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="font-mono-num text-[11px] text-[#6E6E73]">
                      Tỷ lệ RR 1 : {rr.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Thesis + Risks Apple Soft Panels */}
                <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                  <div className="rounded-2xl bg-[#F5F5F7] p-4">
                    <h4 className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#007AFF] uppercase">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Luận điểm đầu tư
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#1D1D1F]">
                      {rec.thesis}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#F5F5F7] p-4">
                    <h4 className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#D70015] uppercase">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Rủi ro cần theo dõi
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#1D1D1F]">
                      {rec.risks}
                    </p>
                  </div>
                </div>

                {/* iOS Technical Metrics Row */}
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-black/[0.06] pt-3.5 text-xs text-[#6E6E73]">
                  <span>
                    RSI (14 phiên):{' '}
                    <strong className="font-mono-num text-[#1D1D1F]">
                      {rec.technicals.rsi14.toFixed(1)}
                    </strong>
                  </span>
                  <span>
                    Xu hướng:{' '}
                    <strong className="text-[#1D1D1F]">
                      {rec.technicals.macdSignal}
                    </strong>
                  </span>
                  <span>
                    MA20 / MA50:{' '}
                    <strong className="font-mono-num text-[#1D1D1F]">
                      {rec.technicals.ma20.toFixed(2)} / {rec.technicals.ma50.toFixed(2)}
                    </strong>
                  </span>
                  <span>
                    P/E dự phóng:{' '}
                    <strong className="font-mono-num text-[#1D1D1F]">
                      {rec.technicals.pe.toFixed(1)} lần
                    </strong>
                  </span>
                  <span>
                    ROE:{' '}
                    <strong className="font-mono-num text-[#1E8E3E]">
                      {rec.technicals.roe.toFixed(1)}%
                    </strong>
                  </span>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
};
