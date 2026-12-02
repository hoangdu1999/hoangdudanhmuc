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
      {/* Apple Bento Filter & Search Header */}
      <section className="apple-card rounded-[22px] p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
              Báo cáo phân tích cổ phiếu
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1A6]">
              {isAdmin
                ? 'Tổng hợp vùng mua, mục tiêu, cắt lỗ, tỷ lệ lợi nhuận/rủi ro và luận điểm chi tiết từng mã.'
                : 'Tra cứu luận điểm đầu tư, định giá và các mốc quản trị rủi ro theo từng cổ phiếu.'}
            </p>
          </div>
          <span className="font-mono-num rounded-full bg-white/[0.08] px-3 py-0.5 text-xs font-semibold text-[#A1A1A6]">
            {filtered.length} / {recommendations.length} mã
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã cổ phiếu, doanh nghiệp, luận điểm..."
              aria-label="Tìm kiếm phân tích cổ phiếu"
              className="apple-input min-h-[42px] w-full rounded-[12px] py-2 pr-4 pl-10 text-xs font-medium sm:text-sm"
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
                className="apple-input min-h-[42px] w-full rounded-[12px] px-3 py-2 text-xs font-semibold sm:text-sm"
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
                className="apple-input min-h-[42px] w-full rounded-[12px] px-3 py-2 text-xs font-semibold sm:text-sm"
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
                className="apple-input min-h-[42px] w-full rounded-[12px] px-3 py-2 text-xs font-semibold sm:text-sm"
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

      {/* Matrix Overview Table */}
      <section className="apple-card overflow-hidden rounded-[22px]">
        <div className="border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <h2 className="font-display text-base font-bold tracking-tight text-white">
            Ma trận mức giá &amp; Tỷ lệ Lợi nhuận / Rủi ro
          </h2>
          <p className="mt-0.5 text-xs text-[#8E8E93]">
            Đơn vị nghìn đồng/cp · Nhấn vào mã cổ phiếu để cuộn nhanh tới thẻ luận điểm bên dưới
          </p>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#A1A1A6]">
            Không tìm thấy cổ phiếu nào phù hợp với điều kiện lọc hiện tại.
          </div>
        ) : (
          <>
            {/* Mobile Grouped Cards */}
            <div className="divide-y divide-white/[0.07] md:hidden">
              {filtered.map((rec) => {
                const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
                const rr = calculateRiskRewardRatio(
                  rec.action,
                  rec.basePrice,
                  rec.targetPrice,
                  rec.stopLossPrice
                );
                const isPos = ret >= 0;

                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => scrollToCard(rec.id)}
                    className="w-full p-4 text-left transition-colors active:bg-white/[0.05]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base font-bold text-white">
                            {rec.ticker}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              rec.action === 'MUA'
                                ? 'bg-[#30D158]/16 text-[#30D158]'
                                : 'bg-[#FF453A]/16 text-[#FF453A]'
                            }`}
                          >
                            {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                          </span>
                          <span className="text-xs font-medium text-[#A1A1A6]">
                            {formatStatusLabel(rec.status)}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-[#8E8E93]">
                          {rec.companyName}
                        </div>
                      </div>
                      <div className="font-mono-num shrink-0 text-right">
                        <div className="text-sm font-bold text-white">
                          {rec.currentPrice.toFixed(2)}
                        </div>
                        <span
                          className={`mt-0.5 inline-flex rounded-[6px] px-2 py-0.5 text-xs font-bold text-white ${
                            isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                          }`}
                        >
                          {isPos ? '+' : ''}
                          {ret.toFixed(1)}%
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-[#2C2C2E]/70 px-3 py-2 text-xs">
                      <div>
                        <div className="text-[11px] text-[#8E8E93]">Vùng mua</div>
                        <div className="font-mono-num font-bold text-[#0A84FF]">
                          {rec.buyZoneMin.toFixed(1)}–{rec.buyZoneMax.toFixed(1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#8E8E93]">Mục tiêu</div>
                        <div className="font-mono-num font-bold text-[#30D158]">
                          {rec.targetPrice.toFixed(2)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#8E8E93]">Cắt lỗ · R/R</div>
                        <div className="font-mono-num font-bold text-[#FF453A]">
                          {rec.stopLossPrice.toFixed(2)}{' '}
                          <span className="font-semibold text-[#A1A1A6]">
                            (1:{rr.toFixed(1)})
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Apple Stocks Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-white/[0.02] text-xs font-medium text-[#8E8E93]">
                    <th className="py-3 pr-3 pl-6">Mã cổ phiếu</th>
                    <th className="py-3 px-2">Chiều &amp; Trạng thái</th>
                    <th className="py-3 px-2 text-right">Vùng mua</th>
                    <th className="py-3 px-2 text-right">Mục tiêu</th>
                    <th className="py-3 px-2 text-right">Cắt lỗ</th>
                    <th className="py-3 px-2 text-right">Tỷ lệ R/R</th>
                    <th className="py-3 pr-6 pl-2 text-right">Hiện tại</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.07]">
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
                    const isPos = ret >= 0;

                    return (
                      <tr
                        key={rec.id}
                        className="transition-colors hover:bg-white/[0.04]"
                      >
                        <td className="py-3.5 pr-3 pl-6">
                          <button
                            type="button"
                            onClick={() => scrollToCard(rec.id)}
                            className="inline-flex items-center gap-1 text-left font-bold text-[#0A84FF] hover:text-[#409CFF]"
                          >
                            <span>{rec.ticker}</span>
                            <ChevronRight className="h-3.5 w-3.5 opacity-70" />
                          </button>
                          <div className="max-w-[230px] truncate text-xs text-[#A1A1A6]">
                            {rec.companyName}
                          </div>
                        </td>
                        <td className="py-3.5 px-2 text-xs">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              rec.action === 'MUA'
                                ? 'bg-[#30D158]/16 text-[#30D158]'
                                : 'bg-[#FF453A]/16 text-[#FF453A]'
                            }`}
                          >
                            {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                          </span>
                          <div className="mt-1 text-[11px] font-medium text-[#8E8E93]">
                            {formatStatusLabel(rec.status)}
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-bold text-[#0A84FF]">
                            {rec.buyZoneMin.toFixed(2)} – {rec.buyZoneMax.toFixed(2)}
                          </div>
                          <div className="text-[11px] text-[#8E8E93]">
                            KN {rec.basePrice.toFixed(2)}
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-bold text-[#30D158]">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                          <div className="text-[11px] font-medium text-[#30D158]/85">
                            +{upside.toFixed(1)}%
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-bold text-[#FF453A]">
                            {rec.stopLossPrice.toFixed(2)}
                          </div>
                          <div className="text-[11px] font-medium text-[#FF453A]/85">
                            -{downside.toFixed(1)}%
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right font-bold text-white">
                          1 : {rr.toFixed(2)}
                        </td>
                        <td className="font-mono-num py-3.5 pr-6 pl-2 text-right">
                          <div className="font-bold text-white">
                            {rec.currentPrice.toFixed(2)}
                          </div>
                          <span
                            className={`mt-0.5 inline-flex min-w-[68px] items-center justify-end rounded-[6px] px-2 py-0.5 text-xs font-bold text-white ${
                              isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                            }`}
                          >
                            {isPos ? '+' : ''}
                            {ret.toFixed(1)}%
                          </span>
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

      {/* Detailed Research Bento Cards */}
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
            const isPos = ret >= 0;

            const statusPillCls =
              rec.status === 'TARGET_HIT'
                ? 'bg-[#30D158]/16 text-[#30D158]'
                : rec.status === 'STOP_LOSS'
                  ? 'bg-[#FF453A]/16 text-[#FF453A]'
                  : 'bg-[#0A84FF]/16 text-[#0A84FF]';

            return (
              <article
                key={rec.id}
                id={`stock-analysis-card-${rec.id}`}
                className="apple-card-interactive rounded-[22px] p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <span
                      className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white ${
                        rec.action === 'MUA'
                          ? 'bg-[#0A84FF]'
                          : 'bg-[#FF3B30]'
                      }`}
                    >
                      {rec.ticker}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-xl font-bold tracking-tight text-white">
                          {rec.ticker}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            rec.action === 'MUA'
                              ? 'bg-[#30D158]/16 text-[#30D158]'
                              : 'bg-[#FF453A]/16 text-[#FF453A]'
                          }`}
                        >
                          Khuyến nghị {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                        </span>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusPillCls}`}>
                          {formatStatusLabel(rec.status)}
                        </span>
                        {rec.publishStatus === 'DRAFT' && (
                          <span className="rounded-full bg-[#FF9F0A]/18 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF9F0A]">
                            Bản nháp
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#F5F5F7]">
                        {rec.companyName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#8E8E93]">
                        {rec.exchange} · {rec.sector} · Mở {formatVnDate(rec.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <button
                      type="button"
                      onClick={() => onOpenCalculator(rec)}
                      className="apple-btn-secondary inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold sm:flex-initial"
                    >
                      <Calculator className="h-3.5 w-3.5 text-[#0A84FF]" />
                      Tính vốn mua
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectDetail(rec)}
                      className="apple-btn-primary inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold sm:flex-initial"
                    >
                      Xem đồ thị &amp; Hồ sơ
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 4-Tile Price Strip */}
                <div className="apple-well mt-5 grid grid-cols-2 divide-y divide-white/[0.07] overflow-hidden rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="px-4 py-3">
                    <div className="text-xs font-medium text-[#8E8E93]">Vùng giá mua</div>
                    <div className="font-mono-num mt-1 text-base font-bold text-[#0A84FF]">
                      {rec.buyZoneMin.toFixed(2)} – {rec.buyZoneMax.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#A1A1A6]">
                      Giá KN {rec.basePrice.toFixed(2)}
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-xs font-medium text-[#8E8E93]">Giá mục tiêu</div>
                    <div className="font-mono-num mt-1 text-base font-bold text-[#30D158]">
                      {rec.targetPrice.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] font-medium text-[#30D158]/85">
                      Kỳ vọng +{upside.toFixed(1)}%
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-xs font-medium text-[#8E8E93]">Mức cắt lỗ</div>
                    <div className="font-mono-num mt-1 text-base font-bold text-[#FF453A]">
                      {rec.stopLossPrice.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] font-medium text-[#FF453A]/85">
                      Rủi ro -{downside.toFixed(1)}%
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-xs font-medium text-[#8E8E93]">Hiện tại · R/R</div>
                    <div className="font-mono-num mt-1 text-base font-bold text-white">
                      {rec.currentPrice.toFixed(2)}{' '}
                      <span
                        className={`text-xs font-bold ${
                          isPos ? 'text-[#30D158]' : 'text-[#FF453A]'
                        }`}
                      >
                        ({isPos ? '+' : ''}
                        {ret.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="font-mono-num text-[11px] text-[#A1A1A6]">
                      Tỷ lệ R/R 1 : {rr.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Thesis + Risks (Clean Bento Wells, zero side stripes) */}
                <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                  <div className="apple-well rounded-2xl p-4">
                    <h4 className="flex items-center gap-2 text-xs font-bold text-[#0A84FF]">
                      <TrendingUp aria-hidden="true" className="h-3.5 w-3.5" />
                      Luận điểm đầu tư
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#F5F5F7]">
                      {rec.thesis}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#FF453A]/20 bg-[#FF453A]/[0.07] p-4">
                    <h4 className="flex items-center gap-2 text-xs font-bold text-[#FF453A]">
                      <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5" />
                      Rủi ro cần theo dõi
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#F5F5F7]">
                      {rec.risks}
                    </p>
                  </div>
                </div>

                {/* Technical Metrics Footer */}
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-white/[0.07] pt-3.5 text-xs text-[#8E8E93]">
                  <span>
                    RSI(14):{' '}
                    <strong className="font-mono-num text-[#F5F5F7]">
                      {rec.technicals.rsi14.toFixed(1)}
                    </strong>
                  </span>
                  <span>
                    MACD:{' '}
                    <strong className="text-[#F5F5F7]">
                      {rec.technicals.macdSignal}
                    </strong>
                  </span>
                  <span>
                    MA20 / MA50:{' '}
                    <strong className="font-mono-num text-[#F5F5F7]">
                      {rec.technicals.ma20.toFixed(2)} / {rec.technicals.ma50.toFixed(2)}
                    </strong>
                  </span>
                  <span>
                    P/E dự phóng:{' '}
                    <strong className="font-mono-num text-[#F5F5F7]">
                      {rec.technicals.pe.toFixed(1)}x
                    </strong>
                  </span>
                  <span>
                    ROE:{' '}
                    <strong className="font-mono-num text-[#30D158]">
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
