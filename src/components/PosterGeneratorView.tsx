import React, { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Recommendation } from '../domain/types';
import {
  calculateDownsideRiskPct,
  calculateReturnPct,
  calculateRiskRewardRatio,
  calculateUpsideToTargetPct,
} from '../domain/rules';
import { formatStatusLabel, formatVnDate } from '../api';

interface PosterGeneratorViewProps {
  recommendations: Recommendation[];
  initialSelectedId?: string | null;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const PosterGeneratorView: React.FC<PosterGeneratorViewProps> = ({
  recommendations,
  initialSelectedId,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    initialSelectedId || recommendations[0]?.id || ''
  );
  const [headlineNote, setHeadlineNote] = useState('KHUYẾN NGHỊ ĐẦU TƯ CỔ PHIẾU');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
    }
  }, [initialSelectedId]);

  const rec =
    recommendations.find((r) => r.id === selectedId) ?? recommendations[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !rec) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, W, H);

    // VBSE Executive Navy Top Header Band
    const grad = ctx.createLinearGradient(0, 0, W, 320);
    grad.addColorStop(0, '#0B1F3A');
    grad.addColorStop(1, '#004E8E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 330);

    ctx.fillStyle = '#BAE6FD';
    ctx.font = '700 24px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('HOÀNG DỰ VBSE · VIETINBANK SECURITIES', 72, 76);

    ctx.fillStyle = '#E0F2FE';
    ctx.font = '500 21px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(headlineNote.toUpperCase(), 72, 116);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 104px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(rec.ticker, 72, 238);
    const tickerWidth = ctx.measureText(rec.ticker).width;

    const actionBg = rec.action === 'MUA' ? '#059669' : '#DC2626';
    const badgeX = 72 + tickerWidth + 28;
    drawRoundedRect(ctx, badgeX, 168, 138, 56, 12);
    ctx.fillStyle = actionBg;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 28px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(rec.action === 'MUA' ? 'MUA' : 'BÁN', badgeX + 69, 206);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#E0F2FE';
    ctx.font = '500 28px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(`${rec.companyName} (${rec.exchange} · ${rec.sector})`, 72, 288);

    drawRoundedRect(ctx, 56, 368, W - 112, 420, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    const upside = calculateUpsideToTargetPct(rec.action, rec.basePrice, rec.targetPrice);
    const downside = calculateDownsideRiskPct(rec.action, rec.basePrice, rec.stopLossPrice);
    const currentRet = calculateReturnPct(rec.action, rec.basePrice, rec.currentPrice);
    const rr = calculateRiskRewardRatio(
      rec.action,
      rec.basePrice,
      rec.targetPrice,
      rec.stopLossPrice
    );

    const cells = [
      {
        label: 'GIÁ KHUYẾN NGHỊ',
        value: `${rec.basePrice.toFixed(2)}`,
        sub: `Hiện tại: ${rec.currentPrice.toFixed(2)} (${currentRet >= 0 ? '+' : ''}${currentRet.toFixed(1)}%)`,
        color: '#0F172A',
      },
      {
        label: 'VÙNG MUA TỐI ƯU',
        value: `${rec.buyZoneMin.toFixed(2)} – ${rec.buyZoneMax.toFixed(2)}`,
        sub: `Trạng thái: ${formatStatusLabel(rec.status)}`,
        color: '#004E8E',
      },
      {
        label: 'GIÁ MỤC TIÊU',
        value: `${rec.targetPrice.toFixed(2)}`,
        sub: `Kỳ vọng lợi nhuận: +${upside.toFixed(1)}%`,
        color: '#059669',
      },
      {
        label: 'MỨC CẮT LỖ',
        value: `${rec.stopLossPrice.toFixed(2)}`,
        sub: `Giới hạn rủi ro: -${downside.toFixed(1)}% · Tỷ lệ 1:${rr.toFixed(1)}`,
        color: '#DC2626',
      },
    ];

    cells.forEach((cell, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = 96 + col * 468;
      const cy = 420 + row * 190;

      ctx.fillStyle = '#64748B';
      ctx.font = '700 22px "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText(cell.label, cx, cy);

      ctx.fillStyle = cell.color;
      ctx.font = '800 54px "JetBrains Mono", monospace';
      ctx.fillText(cell.value, cx, cy + 68);

      ctx.fillStyle = '#475569';
      ctx.font = '500 22px "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText(cell.sub, cx, cy + 112);
    });

    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 582);
    ctx.lineTo(W - 96, 582);
    ctx.stroke();

    drawRoundedRect(ctx, 56, 816, W - 112, 370, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#004E8E';
    ctx.font = '800 24px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('LUẬN ĐIỂM ĐẦU TƯ CỐT LÕI', 96, 874);

    ctx.fillStyle = '#1E293B';
    ctx.font = '500 27px "Be Vietnam Pro", Arial, sans-serif';
    const thesisLines = wrapLines(ctx, rec.thesis, W - 192, 5);
    thesisLines.forEach((line, idx) => {
      ctx.fillText(line, 96, 928 + idx * 42);
    });

    ctx.fillStyle = '#64748B';
    ctx.font = '600 19px "JetBrains Mono", monospace';
    ctx.fillText(
      `RSI(14): ${rec.technicals.rsi14.toFixed(1)}  ·  MACD: ${rec.technicals.macdSignal}  ·  P/E: ${rec.technicals.pe.toFixed(1)}x  ·  ROE: ${rec.technicals.roe.toFixed(1)}%`,
      96,
      1150
    );

    ctx.fillStyle = '#0B1F3A';
    ctx.fillRect(0, H - 120, W, 120);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `Hoàng Dự VBSE · Ngày phát hành: ${formatVnDate(rec.createdAt)}`,
      72,
      H - 68
    );

    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 19px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      'Báo cáo mang tính chất tham khảo đầu tư theo hệ thống quản trị rủi ro Hoàng Dự VBSE.',
      72,
      H - 32
    );
  }, [rec, headlineNote]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas || !rec) return;
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `HoangDu_${rec.ticker}_${rec.action}_1080x1350.png`;
    link.href = dataUrl;
    link.click();
  };

  if (!rec) {
    return (
      <div className="vbse-card rounded-2xl p-8 text-center text-sm text-slate-500 sm:p-10">
        Chưa có mã khuyến nghị nào để xuất ảnh.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-12">
      <div className="vbse-card space-y-5 rounded-2xl p-5 sm:p-6 lg:col-span-5">
        <div>
          <h2 className="font-display text-lg font-extrabold tracking-tight text-[#0F172A]">
            Thiết kế ấn phẩm khuyến nghị 1080 × 1350
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Chuẩn tỷ lệ 4:5 theo bảng màu thương hiệu Hoàng Dự VBSE, sẵn sàng đăng tải trên Telegram, Facebook hoặc Zalo.
          </p>
        </div>

        <div>
          <label htmlFor="poster-rec" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Chọn mã khuyến nghị
          </label>
          <select
            id="poster-rec"
            value={rec.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="fin-input min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A] focus:outline-none"
          >
            {recommendations.map((item) => (
              <option key={item.id} value={item.id}>
                {item.ticker} ({item.action}) — {item.companyName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="poster-kicker" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Tiêu đề phụ trên ấn phẩm
          </label>
          <input
            id="poster-kicker"
            type="text"
            value={headlineNote}
            onChange={(e) => setHeadlineNote(e.target.value)}
            className="fin-input min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:outline-none"
          />
        </div>

        <div className="divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 text-xs">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-slate-600">Kích thước xuất</span>
            <strong className="font-mono-num text-[#0F172A]">1080 × 1350 px</strong>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="shrink-0 text-slate-600">Tỷ lệ khung</span>
            <strong className="text-right text-[#004E8E]">4:5 (Zalo · Facebook · Telegram)</strong>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          className="vbse-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
        >
          <Download className="h-4 w-4" />
          Tải xuống ấn phẩm khuyến nghị
        </button>
      </div>

      <div className="vbse-card flex items-center justify-center rounded-2xl bg-slate-50/50 p-4 sm:p-6 lg:col-span-7">
        <canvas
          ref={canvasRef}
          data-testid="vbse-poster-canvas"
          className="h-auto max-h-[680px] w-full max-w-[520px] rounded-xl bg-white shadow-lg ring-1 ring-slate-200"
        />
      </div>
    </div>
  );
};
