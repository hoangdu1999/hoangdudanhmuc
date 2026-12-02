import React, { useMemo, useState } from 'react';
import { Award, BarChart3, Download, Layers, Sparkles, TrendingUp } from 'lucide-react';
import { Recommendation } from '../domain/types';
import { computePerformanceReport, getQuarterKey } from '../domain/analytics';
import { mergeSectorFilterOptions } from '../domain/rules';
import { requestAiAssist } from '../api';

interface PerformanceAnalyticsViewProps {
  recommendations: Recommendation[];
  isAdmin: boolean;
  onSelectTicker: (rec: Recommendation) => void;
}

export const PerformanceAnalyticsView: React.FC<PerformanceAnalyticsViewProps> = ({
  recommendations,
  isAdmin,
  onSelectTicker,
}) => {
  const [timeGranularity, setTimeGranularity] = useState<'MONTH' | 'QUARTER'>(
    'MONTH'
  );
  const [quarterFilter, setQuarterFilter] = useState<string>('ALL');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [closedOnly, setClosedOnly] = useState<boolean>(false);

  const [aiReport, setAiReport] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string>('');

  const availableQuarters = useMemo(() => {
    const set = new Set<string>();
    recommendations
      .filter((r) => r.publishStatus === 'PUBLISHED')
      .forEach((r) => set.add(getQuarterKey(r.createdAt)));
    return Array.from(set).sort();
  }, [recommendations]);

  const availableSectors = useMemo(
    () =>
      mergeSectorFilterOptions(
        recommendations.filter((r) => r.publishStatus === 'PUBLISHED')
      ),
    [recommendations]
  );

  const report = useMemo(
    () =>
      computePerformanceReport(recommendations, {
        quarter: quarterFilter,
        sector: sectorFilter,
        closedOnly,
      }),
    [recommendations, quarterFilter, sectorFilter, closedOnly]
  );

  const periodRows =
    timeGranularity === 'MONTH' ? report.byMonth : report.byQuarter;
  const maxAbsReturn = Math.max(
    5,
    ...periodRows.map((p) => Math.abs(p.avgReturnPct))
  );

  const handleExportCsv = () => {
    const headers = [
      'Kỳ báo cáo',
      'Tổng khuyến nghị',
      'Đang mở',
      'Đạt mục tiêu',
      'Đã cắt lỗ',
      'Tỷ lệ thành công (%)',
      'Lợi nhuận trung bình (%)',
      'Lợi nhuận tích lũy (%)',
      'Mã tốt nhất',
    ];
    const rows = periodRows.map((p) => [
      p.label,
      p.total,
      p.open,
      p.targetHit,
      p.stopLoss,
      p.winRatePct,
      p.avgReturnPct,
      p.cumulativeReturnPct,
      p.bestTicker ?? '',
    ]);

    const csv = [headers, ...rows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `HoangDu_Phan_tich_hieu_suat_${timeGranularity}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateAiSummary = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await requestAiAssist('PORTFOLIO_REPORT', undefined, undefined, report);
      setAiReport(res.content);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Không thể tạo tóm tắt AI cho báo cáo hiệu suất.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 4 Apple Stocks Bento KPIs */}
      <div className="grid grid-cols-2 gap-3.5 sm:gap-4 xl:grid-cols-4">
        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Tỷ lệ thành công
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#30D158]/16 text-[#30D158]">
              <Award aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-3xl font-bold tracking-tight text-[#30D158] sm:text-[36px]">
              {report.overview.winRatePct.toFixed(1)}%
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#30D158]"
                style={{ width: `${Math.min(100, Math.max(0, report.overview.winRatePct))}%` }}
              />
            </div>
            <div className="font-mono-num mt-1.5 text-xs font-medium text-[#A1A1A6]">
              {report.overview.targetHit} chốt lời · {report.overview.stopLoss} cắt lỗ
            </div>
          </div>
        </div>

        <div className="apple-hero-blue flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 text-white sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-white/90">
              Lợi nhuận TB
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white">
              <BarChart3 aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-3xl font-bold tracking-tight text-white sm:text-[36px]">
              {report.overview.avgReturnPct >= 0 ? '+' : ''}
              {report.overview.avgReturnPct.toFixed(2)}%
            </div>
            <div className="font-mono-num mt-1 text-xs font-medium text-white/85">
              Trung vị {report.overview.medianReturnPct >= 0 ? '+' : ''}
              {report.overview.medianReturnPct.toFixed(2)}% · Payoff {report.overview.payoffRatio.toFixed(2)}x
            </div>
          </div>
        </div>

        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Tổng khuyến nghị
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/16 text-[#0A84FF]">
              <Layers aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-3xl font-bold tracking-tight text-white sm:text-[36px]">
              {report.overview.total}
            </div>
            <div className="font-mono-num mt-1 text-xs font-medium text-[#A1A1A6]">
              {report.overview.open} mở · Nắm giữ TB {report.overview.avgHoldingDays} ngày
            </div>
          </div>
        </div>

        <div className="apple-card flex min-h-[144px] flex-col justify-between rounded-[22px] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#A1A1A6]">
              Mã dẫn đầu
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#30D158]/16 text-[#30D158]">
              <TrendingUp aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="font-mono-num text-3xl font-bold tracking-tight text-white sm:text-[36px]">
              {report.overview.bestTicker ?? '—'}
            </div>
            <div className="font-mono-num mt-1 text-xs font-bold text-[#30D158]">
              {report.overview.bestReturnPct !== null
                ? `Hiệu suất +${report.overview.bestReturnPct.toFixed(2)}%`
                : 'Chưa có dữ liệu'}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="apple-card flex flex-wrap items-center justify-between gap-4 rounded-[22px] p-4 sm:p-5">
        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <select
            id="perf-quarter"
            aria-label="Lọc theo quý"
            value={quarterFilter}
            onChange={(e) => setQuarterFilter(e.target.value)}
            className="apple-input min-h-[38px] flex-1 rounded-[11px] px-3.5 py-1.5 text-xs font-semibold sm:flex-initial"
          >
            <option value="ALL">Tất cả các quý</option>
            {availableQuarters.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>

          <select
            id="perf-sector"
            aria-label="Lọc theo ngành"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="apple-input min-h-[38px] flex-1 rounded-[11px] px-3.5 py-1.5 text-xs font-semibold sm:flex-initial"
          >
            <option value="ALL">Tất cả các ngành</option>
            {availableSectors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <label className="apple-well inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-[11px] px-3.5 py-1.5 text-xs font-semibold text-[#F5F5F7]">
            <input
              type="checkbox"
              checked={closedOnly}
              onChange={(e) => setClosedOnly(e.target.checked)}
              className="h-4 w-4 rounded accent-[#0A84FF]"
            />
            Chỉ tính vị thế đã đóng
          </label>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {isAdmin && (
            <button
              type="button"
              onClick={handleGenerateAiSummary}
              disabled={aiLoading}
              className="apple-btn-tinted inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-50 sm:flex-initial"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiLoading ? 'Đang phân tích...' : 'AI nhận xét'}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="apple-btn-primary inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold sm:flex-initial"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất báo cáo CSV
          </button>
        </div>
      </div>

      {/* Optional AI Summary Output */}
      {isAdmin && (aiReport || aiError) && (
        <div className="apple-card rounded-[22px] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#0A84FF]">
              Nhận xét điều hành từ trợ lý AI Hoàng Dự VBSE
            </h3>
            <button
              type="button"
              onClick={() => {
                setAiReport('');
                setAiError('');
              }}
              className="apple-btn-secondary rounded-full px-3 py-1 text-xs font-semibold"
            >
              Ẩn
            </button>
          </div>
          {aiError ? (
            <p className="text-sm text-[#FF453A]">{aiError}</p>
          ) : (
            <div className="apple-well rounded-2xl p-4 whitespace-pre-wrap text-sm leading-relaxed text-[#F5F5F7]">
              {aiReport}
            </div>
          )}
        </div>
      )}

      {/* Monthly & Quarterly Performance Section */}
      <div className="apple-card overflow-hidden rounded-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
              Kết quả theo {timeGranularity === 'MONTH' ? 'Tháng' : 'Quý'}
            </h2>
            {isAdmin && (
              <p className="mt-0.5 text-xs text-[#A1A1A6]">
                So sánh tỷ lệ thành công và mức sinh lời trung bình qua từng giai đoạn
              </p>
            )}
          </div>

          <div className="apple-segmented inline-flex rounded-[11px]">
            <button
              type="button"
              onClick={() => setTimeGranularity('MONTH')}
              className={`rounded-[8px] px-3.5 py-1.5 text-xs font-semibold transition-all ${
                timeGranularity === 'MONTH'
                  ? 'apple-segment-active'
                  : 'text-[#A1A1A6] hover:text-white'
              }`}
            >
              Theo Tháng
            </button>
            <button
              type="button"
              onClick={() => setTimeGranularity('QUARTER')}
              className={`rounded-[8px] px-3.5 py-1.5 text-xs font-semibold transition-all ${
                timeGranularity === 'QUARTER'
                  ? 'apple-segment-active'
                  : 'text-[#A1A1A6] hover:text-white'
              }`}
            >
              Theo Quý
            </button>
          </div>
        </div>

        {periodRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#A1A1A6]">
            Không có dữ liệu khuyến nghị khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div className="p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {periodRows.map((row) => {
                const barWidth = Math.min(
                  100,
                  Math.max(8, (Math.abs(row.avgReturnPct) / maxAbsReturn) * 100)
                );
                const isPos = row.avgReturnPct >= 0;
                return (
                  <div
                    key={row.key}
                    className="apple-well rounded-2xl p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        {row.label}
                      </span>
                      <span className="font-mono-num text-[11px] font-medium text-[#A1A1A6]">
                        {row.total} mã ({row.targetHit} CL / {row.stopLoss} SL)
                      </span>
                    </div>
                    <div
                      className={`font-mono-num mt-2 text-2xl font-bold tracking-tight ${
                        isPos ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      {isPos ? '+' : ''}
                      {row.avgReturnPct.toFixed(2)}%
                    </div>
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
                      <div
                        className={`h-full rounded-full ${
                          isPos ? 'bg-[#30D158]' : 'bg-[#FF453A]'
                        }`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#A1A1A6]">
                      <span>Thắng {row.winRatePct.toFixed(0)}%</span>
                      <span>
                        Dẫn đầu: <strong className="text-white">{row.bestTicker ?? '—'}</strong>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-hidden rounded-2xl border border-white/[0.08] md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-white/[0.03] text-xs font-medium text-[#8E8E93]">
                    <th className="py-3 pr-4 pl-4">Kỳ báo cáo</th>
                    <th className="py-3 px-3 text-right">Tổng mã</th>
                    <th className="py-3 px-3 text-right">Đang mở</th>
                    <th className="py-3 px-3 text-right">Chốt lời</th>
                    <th className="py-3 px-3 text-right">Cắt lỗ</th>
                    <th className="py-3 px-3 text-right">Tỷ lệ thắng</th>
                    <th className="py-3 px-3 text-right">Lợi nhuận TB</th>
                    <th className="py-3 pr-4 pl-3 text-right">Mã dẫn đầu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.07]">
                  {periodRows.map((row) => {
                    const isPos = row.avgReturnPct >= 0;
                    return (
                      <tr key={row.key} className="transition-colors hover:bg-white/[0.04]">
                        <td className="py-3 pr-4 pl-4 font-bold text-white">
                          {row.label}
                        </td>
                        <td className="font-mono-num py-3 px-3 text-right text-[#F5F5F7]">
                          {row.total}
                        </td>
                        <td className="font-mono-num py-3 px-3 text-right font-semibold text-[#0A84FF]">
                          {row.open}
                        </td>
                        <td className="font-mono-num py-3 px-3 text-right font-semibold text-[#30D158]">
                          {row.targetHit}
                        </td>
                        <td className="font-mono-num py-3 px-3 text-right font-semibold text-[#FF453A]">
                          {row.stopLoss}
                        </td>
                        <td className="font-mono-num py-3 px-3 text-right font-bold text-white">
                          {row.winRatePct.toFixed(1)}%
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span
                            className={`font-mono-num inline-flex min-w-[70px] items-center justify-end rounded-[6px] px-2 py-0.5 text-xs font-bold text-white ${
                              isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                            }`}
                          >
                            {isPos ? '+' : ''}
                            {row.avgReturnPct.toFixed(2)}%
                          </span>
                        </td>
                        <td className="font-mono-num py-3 pr-4 pl-3 text-right text-xs font-semibold text-[#F5F5F7]">
                          {row.bestTicker
                            ? `${row.bestTicker} (${
                                (row.bestReturnPct ?? 0) >= 0 ? '+' : ''
                              }${(row.bestReturnPct ?? 0).toFixed(1)}%)`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Sector Breakdown */}
      <div className="apple-card overflow-hidden rounded-[22px]">
        <div className="border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <h2 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
            Hiệu suất phân bổ theo Ngành
          </h2>
          {isAdmin && (
            <p className="mt-0.5 text-xs text-[#A1A1A6]">
              Tỷ lệ thành công và lợi nhuận trung bình theo từng nhóm ngành
            </p>
          )}
        </div>

        <div className="divide-y divide-white/[0.07] md:hidden">
          {report.bySector.map((sec) => {
            const isPos = sec.avgReturnPct >= 0;
            return (
              <div key={sec.sector} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSectorFilter(sectorFilter === sec.sector ? 'ALL' : sec.sector)
                    }
                    className="text-left text-sm font-bold text-white hover:text-[#0A84FF]"
                  >
                    {sec.sector}
                  </button>
                  <span
                    className={`font-mono-num inline-flex rounded-[6px] px-2 py-0.5 text-xs font-bold text-white ${
                      isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                    }`}
                  >
                    {isPos ? '+' : ''}
                    {sec.avgReturnPct.toFixed(2)}%
                  </span>
                </div>

                <div className="font-mono-num mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1A6]">
                  <span>
                    {sec.total} mã · <span className="font-semibold text-[#30D158]">{sec.targetHit}</span>/
                    <span className="font-semibold text-[#FF453A]">{sec.stopLoss}</span> · Thắng {sec.winRatePct.toFixed(0)}%
                  </span>
                  {sec.bestTicker ? (
                    <button
                      type="button"
                      onClick={() => {
                        const found = recommendations.find((r) => r.ticker === sec.bestTicker);
                        if (found) onSelectTicker(found);
                      }}
                      className="font-semibold text-[#0A84FF] hover:text-[#409CFF]"
                    >
                      {sec.bestTicker} ({(sec.bestReturnPct ?? 0) >= 0 ? '+' : ''}
                      {(sec.bestReturnPct ?? 0).toFixed(1)}%)
                    </button>
                  ) : (
                    <span>—</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02] text-xs font-medium text-[#8E8E93]">
                <th className="py-3 pr-3 pl-6">Ngành</th>
                <th className="py-3 px-2 text-right">Số mã</th>
                <th className="py-3 px-2 text-right">Chốt lời / Cắt lỗ</th>
                <th className="py-3 px-2 text-right">Tỷ lệ thành công</th>
                <th className="py-3 px-2 text-right">Lợi nhuận TB</th>
                <th className="py-3 pr-6 pl-2 text-right">Mã dẫn đầu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07]">
              {report.bySector.map((sec) => {
                const isPos = sec.avgReturnPct >= 0;
                return (
                  <tr key={sec.sector} className="transition-colors hover:bg-white/[0.04]">
                    <td className="py-3.5 pr-3 pl-6">
                      <button
                        type="button"
                        onClick={() =>
                          setSectorFilter(sectorFilter === sec.sector ? 'ALL' : sec.sector)
                        }
                        className="text-left font-bold text-white hover:text-[#0A84FF]"
                      >
                        {sec.sector}
                      </button>
                    </td>
                    <td className="font-mono-num py-3.5 px-2 text-right text-[#F5F5F7]">
                      {sec.total}
                    </td>
                    <td className="font-mono-num py-3.5 px-2 text-right text-xs">
                      <span className="font-bold text-[#30D158]">{sec.targetHit}</span> /{' '}
                      <span className="font-bold text-[#FF453A]">{sec.stopLoss}</span>
                    </td>
                    <td className="font-mono-num py-3.5 px-2 text-right font-bold text-white">
                      {sec.winRatePct.toFixed(1)}%
                    </td>
                    <td className="py-3.5 px-2 text-right">
                      <span
                        className={`font-mono-num inline-flex min-w-[70px] items-center justify-end rounded-[6px] px-2 py-0.5 text-xs font-bold text-white ${
                          isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                        }`}
                      >
                        {isPos ? '+' : ''}
                        {sec.avgReturnPct.toFixed(2)}%
                      </span>
                    </td>
                    <td className="font-mono-num py-3.5 pr-6 pl-2 text-right text-xs">
                      {sec.bestTicker ? (
                        <button
                          type="button"
                          onClick={() => {
                            const found = recommendations.find(
                              (r) => r.ticker === sec.bestTicker
                            );
                            if (found) onSelectTicker(found);
                          }}
                          className="font-bold text-[#0A84FF] hover:text-[#409CFF]"
                        >
                          {sec.bestTicker} ({(sec.bestReturnPct ?? 0) >= 0 ? '+' : ''}
                          {(sec.bestReturnPct ?? 0).toFixed(1)}%)
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
