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
    <div className="vbse-card overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6 sm:py-5">
        <div>
          <h2 className="font-display text-base font-extrabold tracking-tight text-[#0F172A] sm:text-lg">
            Sổ cái lịch sử khuyến nghị toàn diện
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isAdmin
              ? 'Lưu vết minh bạch toàn bộ khuyến nghị đã phát hành, bao gồm các vị thế chốt lời và cắt lỗ.'
              : 'Theo dõi minh bạch lịch sử điểm mở, điểm đóng và hiệu suất thực tế của từng khuyến nghị.'}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <div className="vbse-segmented no-scrollbar inline-flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-xl p-1">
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
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  statusFilter === tab.key
                    ? tab.key === 'TARGET_HIT'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : tab.key === 'STOP_LOSS'
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : 'bg-white text-[#004E8E] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="vbse-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Cards */}
      <div className="divide-y divide-slate-100 xl:hidden">
        {rows.map((rec) => {
          const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
          const days = calculateHoldingDays(rec.createdAt, rec.closedAt);
          const statusColor =
            rec.status === 'TARGET_HIT'
              ? 'text-emerald-700'
              : rec.status === 'STOP_LOSS'
                ? 'text-rose-600'
                : 'text-[#004E8E]';

          return (
            <button
              key={rec.id}
              type="button"
              onClick={() => onSelectRecommendation(rec)}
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
                    <span className={`text-xs font-bold ${statusColor}`}>
                      {formatStatusLabel(rec.status)}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">
                    {rec.companyName} · {rec.sector}
                  </div>
                </div>
                <div
                  className={`font-mono-num shrink-0 text-right text-sm font-extrabold ${
                    ret >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {ret >= 0 ? '+' : ''}
                  {ret.toFixed(2)}%
                </div>
              </div>

              <div className="font-mono-num mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500">KN → Đóng/HT</div>
                  <div className="font-bold text-[#0F172A]">
                    {rec.basePrice.toFixed(2)} → {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">MT / CL</div>
                  <div className="font-semibold">
                    <span className="text-emerald-700">{rec.targetPrice.toFixed(2)}</span> /{' '}
                    <span className="text-rose-600">{rec.stopLossPrice.toFixed(2)}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Ngày mở</div>
                  <div className="font-medium text-slate-600">
                    {formatVnDate(rec.createdAt)} · {days}n
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Desktop Institutional Ledger Table */}
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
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
          <tbody className="divide-y divide-slate-100 bg-white">
            {rows.map((rec) => {
              const ret = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
              const days = calculateHoldingDays(rec.createdAt, rec.closedAt);
              const statusPillCls =
                rec.status === 'TARGET_HIT'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                  : rec.status === 'STOP_LOSS'
                    ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                    : 'bg-[#EFF6FF] text-[#004E8E] ring-1 ring-[#004E8E]/15';

              return (
                <tr key={rec.id} className="transition-colors hover:bg-slate-50/80">
                  <td className="py-3.5 pr-3 pl-6">
                    <button
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="inline-flex items-center gap-1.5 text-left font-bold text-[#0F172A] hover:text-[#004E8E]"
                    >
                      <span>{rec.ticker}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          rec.action === 'MUA'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {rec.action === 'MUA' ? 'MUA' : 'BÁN'}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                    <div className="max-w-[190px] truncate text-xs text-slate-500">
                      {rec.companyName}
                    </div>
                  </td>
                  <td className="py-3.5 px-2 text-xs font-medium text-slate-700">
                    {rec.sector}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-xs text-slate-500">
                    {formatVnDate(rec.createdAt)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-xs text-slate-500">
                    {rec.closedAt ? formatVnDateTime(rec.closedAt) : `${days} ngày`}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right text-slate-600">
                    {rec.basePrice.toFixed(2)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right font-bold text-[#0F172A]">
                    {(rec.closedPrice ?? rec.currentPrice).toFixed(2)}
                  </td>
                  <td className="font-mono-num py-3.5 px-2 text-right text-xs">
                    <span className="font-semibold text-emerald-700">
                      {rec.targetPrice.toFixed(2)}
                    </span>{' '}
                    /{' '}
                    <span className="font-semibold text-rose-600">
                      {rec.stopLossPrice.toFixed(2)}
                    </span>
                  </td>
                  <td
                    className={`font-mono-num py-3.5 px-2 text-right font-extrabold ${
                      ret >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {ret >= 0 ? '+' : ''}
                    {ret.toFixed(2)}%
                  </td>
                  <td className="py-3.5 pr-6 pl-2 text-right">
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
