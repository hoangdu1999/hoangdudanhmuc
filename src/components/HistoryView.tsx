import React, { useMemo, useState } from 'react';
import { ChevronRight, Download } from 'lucide-react';
import { Recommendation } from '../domain/types';
import { calculateHoldingDays, calculateReturnPct } from '../domain/rules';
import { formatStatusLabel, formatVnDate, formatVnDateTime } from '../api';

interface HistoryViewProps {
  recommendations: Recommendation[];
  isAdmin?: boolean;
  onSelectRecommendation: (rec: Recommendation) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  recommendations,
  isAdmin = false,
  onSelectRecommendation,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | Recommendation['status']>('ALL');

  const rows = useMemo(() => {
    const list =
      statusFilter === 'ALL'
        ? recommendations
        : recommendations.filter((r) => r.status === statusFilter);
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [recommendations, statusFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Mã cổ phiếu',
      'Doanh nghiệp',
      'Ngành',
      'Hành động',
      'Ngày mở',
      'Ngày đóng',
      'Số ngày',
      'Giá khuyến nghị',
      'Giá hiện tại/Đóng',
      'Mục tiêu',
      'Cắt lỗ',
      'Lợi nhuận (%)',
      'Đỉnh (%)',
      'Trạng thái',
    ];

    const data = rows.map((r) => [
      r.ticker,
      r.companyName,
      r.sector,
      r.action,
      r.createdAt,
      r.closedAt ?? '',
      calculateHoldingDays(r.createdAt, r.closedAt),
      r.basePrice.toFixed(2),
      (r.closedPrice ?? r.currentPrice).toFixed(2),
      r.targetPrice.toFixed(2),
      r.stopLossPrice.toFixed(2),
      calculateReturnPct(r.action, r.basePrice, r.currentPrice).toFixed(2),
      r.peakReturnPct.toFixed(2),
      formatStatusLabel(r.status),
    ]);

    const csv = [headers, ...data]
      .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'HoangDu_Lich_su_khuyen_nghi.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="apple-card overflow-hidden rounded-[22px]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 sm:px-6 sm:py-5">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
            Lịch sử khuyến nghị toàn diện
          </h2>
          <p className="mt-0.5 text-xs text-[#A1A1A6]">
            {isAdmin
              ? 'Lưu vết minh bạch toàn bộ khuyến nghị đã phát hành, bao gồm các vị thế chốt lời và cắt lỗ.'
              : 'Theo dõi minh bạch lịch sử điểm mở, điểm đóng và hiệu suất thực tế của từng khuyến nghị.'}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <div className="apple-segmented no-scrollbar inline-flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-[11px]">
            {(
              [
                { key: 'ALL', label: 'Tất cả' },
                { key: 'OPEN', label: 'Đang mở' },
                { key: 'TARGET_HIT', label: 'Chốt lời' },
                { key: 'STOP_LOSS', label: 'Cắt lỗ' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`shrink-0 rounded-[8px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  statusFilter === tab.key
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="apple-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Grouped Cards */}
      <div className="divide-y divide-white/[0.07] xl:hidden">
        {rows.map((rec) => {
          const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
          const days = calculateHoldingDays(rec.createdAt, rec.closedAt);
          const isPos = ret >= 0;
          const statusColor =
            rec.status === 'TARGET_HIT'
              ? 'text-[#30D158]'
              : rec.status === 'STOP_LOSS'
                ? 'text-[#FF453A]'
                : 'text-[#0A84FF]';

          return (
            <button
              key={rec.id}
              type="button"
              onClick={() => onSelectRecommendation(rec)}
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
                    <span className={`text-xs font-semibold ${statusColor}`}>
                      {formatStatusLabel(rec.status)}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-[#A1A1A6]">
                    {rec.companyName} · {rec.sector}
                  </div>
                </div>
                <span
                  className={`font-mono-num inline-flex min-w-[72px] shrink-0 items-center justify-end rounded-[7px] px-2.5 py-0.5 text-xs font-bold text-white ${
                    isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                  }`}
                >
                  {isPos ? '+' : ''}
                  {ret.toFixed(2)}%
                </span>
              </div>

              <div className="font-mono-num mt-2.5 grid grid-cols-3 gap-2 rounded-2xl bg-[#2C2C2E]/70 px-3 py-2 text-xs">
                <div>
                  <div className="text-[11px] text-[#8E8E93]">KN → Đóng/HT</div>
                  <div className="font-bold text-white">
                    {rec.basePrice.toFixed(2)} → {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8E8E93]">MT / CL</div>
                  <div className="font-semibold">
                    <span className="text-[#30D158]">{rec.targetPrice.toFixed(2)}</span> /{' '}
                    <span className="text-[#FF453A]">{rec.stopLossPrice.toFixed(2)}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#8E8E93]">Ngày mở</div>
                  <div className="font-medium text-[#F5F5F7]">
                    {formatVnDate(rec.createdAt)} · {days}n
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Desktop Apple Stocks Ledger Table */}
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] bg-white/[0.02] text-xs font-medium text-[#8E8E93]">
              <th className="py-3 pr-3 pl-6">Mã cổ phiếu</th>
              <th className="py-3 px-2">Ngành</th>
              <th className="py-3 px-2">Ngày mở</th>
              <th className="py-3 px-2">Thời gian</th>
              <th className="py-3 px-2 text-right">Giá KN</th>
              <th className="py-3 px-2 text-right">Đóng / HT</th>
              <th className="py-3 px-2 text-right">MT / CL</th>
              <th className="py-3 px-2 text-right">Hiệu suất</th>
              <th className="py-3 pr-6 pl-2 text-right">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.07]">
            {rows.map((rec) => {
              const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
              const days = calculateHoldingDays(rec.createdAt, rec.closedAt);
              const isPos = ret >= 0;
              const statusPillCls =
                rec.status === 'TARGET_HIT'
                  ? 'bg-[#30D158]/16 text-[#30D158]'
                  : rec.status === 'STOP_LOSS'
                    ? 'bg-[#FF453A]/16 text-[#FF453A]'
                    : 'bg-[#0A84FF]/16 text-[#0A84FF]';

              return (
                <tr key={rec.id} className="transition-colors hover:bg-white/[0.04]">
                  <td className="py-3.5 pr-3 pl-6">
                    <button
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="inline-flex items-center gap-1.5 text-left font-bold text-white hover:text-[#0A84FF]"
                    >
                      <span>{rec.ticker}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rec.action === 'MUA'
                            ? 'bg-[#30D158]/16 text-[#30D158]'
                            : 'bg-[#FF453A]/16 text-[#FF453A]'
                        }`}
                      >
                        {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8E8E93]" />
                    </button>
                    <div className="max-w-[190px] truncate text-xs text-[#A1A1A6]">
                      {rec.companyName}
                    </div>
                  </td>
                  <td className="py-3.5 px-2 text-xs font-medium text-[#A1A1A6]">
                    {rec.sector}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-xs text-[#A1A1A6]">
                    {formatVnDate(rec.createdAt)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-xs text-[#A1A1A6]">
                    {rec.closedAt ? formatVnDateTime(rec.closedAt) : `${days} ngày`}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right text-[#A1A1A6]">
                    {rec.basePrice.toFixed(2)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right font-bold text-white">
                    {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right text-xs">
                    <span className="font-semibold text-[#30D158]">
                      {rec.targetPrice.toFixed(2)}
                    </span>{' '}
                    /{' '}
                    <span className="font-semibold text-[#FF453A]">
                      {rec.stopLossPrice.toFixed(2)}
                    </span>
                  </td>
                  <td className="py-3.5 px-2 text-right">
                    <span
                      className={`font-mono-num inline-flex min-w-[74px] items-center justify-end rounded-[7px] px-2.5 py-0.5 text-xs font-bold text-white ${
                        isPos ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                      }`}
                    >
                      {isPos ? '+' : ''}
                      {ret.toFixed(2)}%
                    </span>
                  </td>
                  <td className="py-3.5 pr-6 pl-2 text-right">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusPillCls}`}>
                      {formatStatusLabel(rec.status)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
