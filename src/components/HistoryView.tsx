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
    <div className="apple-widget space-y-5 rounded-[24px] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold tracking-tight text-[#1D1D1F]">
            Lịch sử khuyến nghị toàn diện
          </h2>
          {isAdmin && (
            <p className="mt-0.5 text-xs text-[#86868B]">
              Lưu vết minh bạch mọi khuyến nghị đã công bố, bao gồm cả các vị thế đã chốt lời và cắt lỗ
            </p>
          )}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <div className="no-scrollbar inline-flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-[12px] bg-[#F2F2F7] p-1">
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
                className={`shrink-0 rounded-[9px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  statusFilter === tab.key
                    ? tab.key === 'TARGET_HIT'
                      ? 'bg-[#34C759] text-white shadow-xs'
                      : tab.key === 'STOP_LOSS'
                        ? 'bg-[#FF3B30] text-white shadow-xs'
                        : 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#3A3A3C]"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất bảng tính
          </button>
        </div>
      </div>

      {/* Mobile iOS Grouped Cards */}
      <div className="overflow-hidden rounded-2xl bg-[#F5F5F7] divide-y divide-black/[0.06] md:hidden">
        {rows.map((rec) => {
          const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
          const days = calculateHoldingDays(rec.createdAt, rec.closedAt);
          const statusColor =
            rec.status === 'TARGET_HIT'
              ? 'text-[#1E8E3E]'
              : rec.status === 'STOP_LOSS'
                ? 'text-[#D70015]'
                : 'text-[#007AFF]';

          return (
            <button
              key={rec.id}
              type="button"
              onClick={() => onSelectRecommendation(rec)}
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
                    <span className={`text-xs font-bold ${statusColor}`}>
                      {formatStatusLabel(rec.status)}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-[#6E6E73]">
                    {rec.companyName} · {rec.sector}
                  </div>
                </div>
                <div
                  className={`font-mono-num shrink-0 text-right text-sm font-extrabold ${
                    ret >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                  }`}
                >
                  {ret >= 0 ? '+' : ''}
                  {ret.toFixed(2)}%
                </div>
              </div>

              <div className="font-mono-num mt-2.5 grid grid-cols-3 gap-2 border-t border-black/[0.06] pt-2.5 text-xs">
                <div>
                  <div className="text-[#86868B]">KN → HT</div>
                  <div className="font-semibold text-[#1D1D1F]">
                    {rec.basePrice.toFixed(2)} → {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[#86868B]">MT / CL</div>
                  <div className="font-semibold">
                    <span className="text-[#1E8E3E]">{rec.targetPrice.toFixed(2)}</span> /{' '}
                    <span className="text-[#D70015]">{rec.stopLossPrice.toFixed(2)}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[#86868B]">Ngày mở</div>
                  <div className="font-medium text-[#6E6E73]">
                    {formatVnDate(rec.createdAt)} · {days}n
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
              <th className="py-3 px-2">Ngành</th>
              <th className="py-3 px-2">Ngày mở</th>
              <th className="py-3 px-2">Thời gian</th>
              <th className="py-3 px-2 text-right">Giá KN</th>
              <th className="py-3 px-2 text-right">Hiện tại</th>
              <th className="py-3 px-2 text-right">MT / CL</th>
              <th className="py-3 px-2 text-right">Hiệu suất</th>
              <th className="py-3 pr-4 pl-2 text-right">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/[0.06]">
            {rows.map((rec) => {
              const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
              const days = calculateHoldingDays(rec.createdAt, rec.closedAt);
              const statusPillCls =
                rec.status === 'TARGET_HIT'
                  ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                  : rec.status === 'STOP_LOSS'
                    ? 'bg-[#FF3B30]/14 text-[#D70015]'
                    : 'bg-[#007AFF]/12 text-[#007AFF]';

              return (
                <tr key={rec.id} className="transition-colors hover:bg-black/[0.03]">
                  <td className="py-3.5 pr-3 pl-4">
                    <button
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="inline-flex items-center gap-1.5 text-left font-bold text-[#1D1D1F] hover:text-[#007AFF]"
                    >
                      <span>{rec.ticker}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rec.action === 'MUA'
                            ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                            : 'bg-[#FF3B30]/14 text-[#D70015]'
                        }`}
                      >
                        {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#AEAEB2]" />
                    </button>
                    <div className="max-w-[190px] truncate text-xs text-[#6E6E73]">
                      {rec.companyName}
                    </div>
                  </td>
                  <td className="py-3.5 px-2 text-xs font-medium text-[#1D1D1F]">
                    {rec.sector}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-xs text-[#6E6E73]">
                    {formatVnDate(rec.createdAt)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-xs text-[#6E6E73]">
                    {rec.closedAt ? formatVnDateTime(rec.closedAt) : `${days} ngày`}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right text-[#6E6E73]">
                    {rec.basePrice.toFixed(2)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right font-bold text-[#1D1D1F]">
                    {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right text-xs">
                    <span className="font-semibold text-[#1E8E3E]">
                      {rec.targetPrice.toFixed(2)}
                    </span>{' '}
                    /{' '}
                    <span className="font-semibold text-[#D70015]">
                      {rec.stopLossPrice.toFixed(2)}
                    </span>
                  </td>
                  <td
                    className={`font-mono-num py-3.5 px-2 text-right font-extrabold ${
                      ret >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                    }`}
                  >
                    {ret >= 0 ? '+' : ''}
                    {ret.toFixed(2)}%
                  </td>
                  <td className="py-3.5 pr-4 pl-2 text-right">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusPillCls}`}>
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
