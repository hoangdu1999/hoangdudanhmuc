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
      {/* Executive Filter & Search Card */}
      <section className="vbse-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-extrabold tracking-tight text-[#0F172A] sm:text-lg">
              Báo cáo phân tích từng cổ phiếu khuyến nghị
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isAdmin
                ? 'Tổng hợp vùng mua, mục tiêu, cắt lỗ, tỷ lệ lợi nhuận/rủi ro và luận điểm chi tiết từng mã.'
                : 'Tra cứu luận điểm đầu tư, định giá và các mốc quản trị rủi ro theo từng cổ phiếu.'}
            </p>
          </div>
          <span className="font-mono-num rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
            {filtered.length} / {recommendations.length} mã
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã cổ phiếu, doanh nghiệp, luận điểm..."
              aria-label="Tìm kiếm phân tích cổ phiếu"
              className="fin-input min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pr-4 pl-10 text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:bg-white focus:outline-none sm:text-sm"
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
                className="fin-input min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none sm:text-sm"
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
                className="fin-input min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none sm:text-sm"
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
                className="fin-input min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none sm:text-sm"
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
      <section className="vbse-card overflow-hidden rounded-2xl">
        <div className="border-b border-slate-200/80 px-5 py-4 sm:px-6">
          <h2 className="font-display text-base font-bold tracking-tight text-[#0F172A]">
            Ma trận mức giá &amp; Tỷ lệ Lợi nhuận / Rủi ro
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Đơn vị nghìn đồng/cp · Nhấn vào mã cổ phiếu để cuộn nhanh tới thẻ luận điểm bên dưới
          </p>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Không tìm thấy cổ phiếu nào phù hợp với điều kiện lọc hiện tại.
          </div>
        ) : (
          <>
            {/* Mobile Grouped Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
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
                    className="w-full p-4 text-left transition-colors active:bg-slate-50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base font-extrabold text-[#0F172A]">
                            {rec.ticker}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                              rec.action === 'MUA'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                          </span>
                          <span className="text-xs font-medium text-slate-500">
                            {formatStatusLabel(rec.status)}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-slate-500">
                          {rec.companyName}
                        </div>
                      </div>
                      <div className="font-mono-num shrink-0 text-right">
                        <div className="text-sm font-extrabold text-[#0F172A]">
                          {rec.currentPrice.toFixed(2)}
                        </div>
                        <div
                          className={`text-xs font-bold ${
                            ret >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {ret >= 0 ? '+' : ''}
                          {ret.toFixed(1)}%
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <div>
                        <div className="text-[11px] text-slate-500">Vùng mua</div>
                        <div className="font-mono-num font-bold text-[#004E8E]">
                          {rec.buyZoneMin.toFixed(1)}–{rec.buyZoneMax.toFixed(1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Mục tiêu</div>
                        <div className="font-mono-num font-bold text-emerald-700">
                          {rec.targetPrice.toFixed(2)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Cắt lỗ · RR</div>
                        <div className="font-mono-num font-bold text-rose-600">
                          {rec.stopLossPrice.toFixed(2)}{' '}
                          <span className="font-semibold text-slate-500">
                            (1:{rr.toFixed(1)})
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Institutional Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    <th className="py-3 pr-3 pl-6">Mã cổ phiếu</th>
                    <th className="py-3 px-2">Chiều &amp; Trạng thái</th>
                    <th className="py-3 px-2 text-right">Vùng mua</th>
                    <th className="py-3 px-2 text-right">Mục tiêu</th>
                    <th className="py-3 px-2 text-right">Cắt lỗ</th>
                    <th className="py-3 px-2 text-right">Tỷ lệ RR</th>
                    <th className="py-3 pr-6 pl-2 text-right">Hiện tại</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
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
                        className="transition-colors hover:bg-slate-50/80"
                      >
                        <td className="py-3.5 pr-3 pl-6">
                          <button
                            type="button"
                            onClick={() => scrollToCard(rec.id)}
                            className="inline-flex items-center gap-1 text-left font-extrabold text-[#004E8E] hover:underline"
                          >
                            <span>{rec.ticker}</span>
                            <ChevronRight className="h-3.5 w-3.5 opacity-70" />
                          </button>
                          <div className="max-w-[230px] truncate text-xs text-slate-500">
                            {rec.companyName}
                          </div>
                        </td>
                        <td className="py-3.5 px-2 text-xs">
                          <span
                            className={`inline-flex rounded px-2 py-0.5 text-[11px] font-bold ${
                              rec.action === 'MUA'
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                                : 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                            }`}
                          >
                            {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                          </span>
                          <div className="mt-1 text-[11px] font-medium text-slate-500">
                            {formatStatusLabel(rec.status)}
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-bold text-[#004E8E]">
                            {rec.buyZoneMin.toFixed(2)} – {rec.buyZoneMax.toFixed(2)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            KN {rec.basePrice.toFixed(2)}
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-bold text-emerald-700">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-600">
                            +{upside.toFixed(1)}%
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right">
                          <div className="font-bold text-rose-600">
                            {rec.stopLossPrice.toFixed(2)}
                          </div>
                          <div className="text-[11px] font-semibold text-rose-500">
                            -{downside.toFixed(1)}%
                          </div>
                        </td>
                        <td className="font-mono-num py-3.5 px-2 text-right font-bold text-[#0F172A]">
                          1 : {rr.toFixed(2)}
                        </td>
                        <td className="font-mono-num py-3.5 pr-6 pl-2 text-right">
                          <div className="font-extrabold text-[#0F172A]">
                            {rec.currentPrice.toFixed(2)}
                          </div>
                          <div
                            className={`text-xs font-bold ${
                              ret >= 0 ? 'text-emerald-700' : 'text-rose-600'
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

      {/* Detailed Research Cards */}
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
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                : rec.status === 'STOP_LOSS'
                  ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                  : 'bg-[#EFF6FF] text-[#004E8E] ring-1 ring-[#004E8E]/15';

            return (
              <article
                key={rec.id}
                id={`stock-analysis-card-${rec.id}`}
                className="vbse-card-interactive rounded-2xl p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <span
                      className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold text-white shadow-2xs ${
                        rec.action === 'MUA' ? 'bg-[#0B1F3A]' : 'bg-rose-700'
                      }`}
                    >
                      {rec.ticker}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-xl font-extrabold tracking-tight text-[#0F172A]">
                          {rec.ticker}
                        </h3>
                        <span
                          className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            rec.action === 'MUA'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                              : 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                          }`}
                        >
                          Khuyến nghị {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                        </span>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusPillCls}`}>
                          {formatStatusLabel(rec.status)}
                        </span>
                        {rec.publishStatus === 'DRAFT' && (
                          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-500/25">
                            Bản nháp
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-bold text-slate-800">
                        {rec.companyName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {rec.exchange} · {rec.sector} · Mở {formatVnDate(rec.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <button
                      type="button"
                      onClick={() => onOpenCalculator(rec)}
                      className="vbse-btn-secondary inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold sm:flex-initial"
                    >
                      <Calculator className="h-3.5 w-3.5" />
                      Tính vốn mua
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectDetail(rec)}
                      className="vbse-btn-primary inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold sm:flex-initial"
                    >
                      Xem biểu đồ &amp; Hồ sơ
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 4-Tile Price Strip */}
                <div className="mt-5 grid grid-cols-2 divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="px-4 py-3">
                    <div className="text-[11px] font-semibold text-slate-500">Vùng giá mua</div>
                    <div className="font-mono-num mt-1 text-base font-extrabold text-[#004E8E]">
                      {rec.buyZoneMin.toFixed(2)} – {rec.buyZoneMax.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] text-slate-500">
                      Giá KN {rec.basePrice.toFixed(2)}
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-[11px] font-semibold text-slate-500">Giá mục tiêu</div>
                    <div className="font-mono-num mt-1 text-base font-extrabold text-emerald-700">
                      {rec.targetPrice.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] font-semibold text-emerald-600">
                      Kỳ vọng +{upside.toFixed(1)}%
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-[11px] font-semibold text-slate-500">Mức cắt lỗ</div>
                    <div className="font-mono-num mt-1 text-base font-extrabold text-rose-600">
                      {rec.stopLossPrice.toFixed(2)}
                    </div>
                    <div className="font-mono-num text-[11px] font-semibold text-rose-500">
                      Rủi ro -{downside.toFixed(1)}%
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <div className="text-[11px] font-semibold text-slate-500">Hiện tại · RR</div>
                    <div className="font-mono-num mt-1 text-base font-extrabold text-[#0F172A]">
                      {rec.currentPrice.toFixed(2)}{' '}
                      <span
                        className={`text-xs font-bold ${
                          ret >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        ({ret >= 0 ? '+' : ''}
                        {ret.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="font-mono-num text-[11px] text-slate-500">
                      Tỷ lệ RR 1 : {rr.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Thesis + Risks */}
                <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200/80 border-l-4 border-l-[#004E8E] bg-slate-50/50 p-4">
                    <h4 className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#004E8E] uppercase">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Luận điểm đầu tư
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#0F172A]">
                      {rec.thesis}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 border-l-4 border-l-rose-500 bg-rose-50/20 p-4">
                    <h4 className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-rose-700 uppercase">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Rủi ro cần theo dõi
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#0F172A]">
                      {rec.risks}
                    </p>
                  </div>
                </div>

                {/* Technical Metrics Footer */}
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-slate-100 pt-3.5 text-xs text-slate-500">
                  <span>
                    RSI(14):{' '}
                    <strong className="font-mono-num text-[#0F172A]">
                      {rec.technicals.rsi14.toFixed(1)}
                    </strong>
                  </span>
                  <span>
                    MACD:{' '}
                    <strong className="text-[#0F172A]">
                      {rec.technicals.macdSignal}
                    </strong>
                  </span>
                  <span>
                    MA20 / MA50:{' '}
                    <strong className="font-mono-num text-[#0F172A]">
                      {rec.technicals.ma20.toFixed(2)} / {rec.technicals.ma50.toFixed(2)}
                    </strong>
                  </span>
                  <span>
                    P/E dự phóng:{' '}
                    <strong className="font-mono-num text-[#0F172A]">
                      {rec.technicals.pe.toFixed(1)}x
                    </strong>
                  </span>
                  <span>
                    ROE:{' '}
                    <strong className="font-mono-num text-emerald-700">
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
