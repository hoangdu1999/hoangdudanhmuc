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

    // 1. Neutral crisp background
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, W, H);

    // 2. VBSE Royal Cobalt Top Header Band
    const grad = ctx.createLinearGradient(0, 0, W, 320);
    grad.addColorStop(0, '#004378');
    grad.addColorStop(1, '#005A9C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 330);

    // Brand Lockup
    ctx.fillStyle = '#E0F2FE';
    ctx.font = '700 26px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('HOÀNG DỰ KHUYẾN NGHỊ', 72, 78);

    ctx.fillStyle = '#BAE6FD';
    ctx.font = '500 22px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(headlineNote.toUpperCase(), 72, 118);

    // Ticker & Company
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 104px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(rec.ticker, 72, 238);
    const tickerWidth = ctx.measureText(rec.ticker).width;

    // Action badge (MUA = Xanh, BAN = Đo)
    const actionBg = rec.action === 'MUA' ? '#059669' : '#E11D48';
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

    // 3. Main White Metric Card
    drawRoundedRect(ctx, 56, 368, W - 112, 420, 24);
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
        color: '#005A9C',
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
        color: '#E11D48',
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

    // Divider between rows inside card
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 582);
    ctx.lineTo(W - 96, 582);
    ctx.stroke();

    // 4. Thesis Section
    drawRoundedRect(ctx, 56, 816, W - 112, 370, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#005A9C';
    ctx.font = '800 24px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('LUẬN ĐIỂM ĐẦU TƯ CỐT LÕI', 96, 874);

    ctx.fillStyle = '#1E293B';
    ctx.font = '500 27px "Be Vietnam Pro", Arial, sans-serif';
    const thesisLines = wrapLines(ctx, rec.thesis, W - 192, 5);
    thesisLines.forEach((line, idx) => {
      ctx.fillText(line, 96, 928 + idx * 42);
    });

    // Technical Footer strip inside Thesis Card
    ctx.fillStyle = '#64748B';
    ctx.font = '600 19px "JetBrains Mono", monospace';
    ctx.fillText(
      `Sức mạnh giá: ${rec.technicals.rsi14.toFixed(1)}  ·  Xu hướng: ${rec.technicals.macdSignal}  ·  Giá/Lợi nhuận: ${rec.technicals.pe.toFixed(1)}x  ·  Sinh lời vốn: ${rec.technicals.roe.toFixed(1)}%`,
      96,
      1150
    );

    // 5. Footer Disclaimer Band
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, H - 120, W, 120);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `Hoàng Dự Khuyến Nghị · Ngày phát hành: ${formatVnDate(rec.createdAt)}`,
      72,
      H - 68
    );

    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 19px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      'Báo cáo mang tính chất tham khảo đầu tư theo hệ thống quản trị rủi ro Hoàng Dự Khuyến Nghị.',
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
      <div className="apple-widget rounded-[24px] p-8 text-center text-sm text-[#86868B] sm:p-10">
        Chưa có mã khuyến nghị nào để xuất ảnh.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-12">
      <div className="apple-widget space-y-5 rounded-[24px] p-5 sm:p-6 lg:col-span-5">
        <div>
          <h2 className="font-display text-[19px] font-bold tracking-tight text-[#1D1D1F]">
            Xuất ảnh khuyến nghị 1080 × 1350
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#86868B]">
            Chuẩn tỷ lệ 4:5 theo bảng màu thương hiệu Hoàng Dự Khuyến Nghị, sẵn sàng đăng tải trên Telegram, Facebook hoặc Zalo.
          </p>
        </div>

        <div>
          <label htmlFor="poster-rec" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
            Chọn mã khuyến nghị
          </label>
          <select
            id="poster-rec"
            value={rec.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base font-semibold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
          >
            {recommendations.map((item) => (
              <option key={item.id} value={item.id}>
                {item.ticker} ({item.action}) — {item.companyName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="poster-kicker" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
            Tiêu đề phụ trên ảnh
          </label>
          <input
            id="poster-kicker"
            type="text"
            value={headlineNote}
            onChange={(e) => setHeadlineNote(e.target.value)}
            className="min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
          />
        </div>

        <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7] text-xs">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-[#6E6E73]">Kích thước xuất</span>
            <strong className="font-mono-num text-[#1D1D1F]">1080 × 1350 px</strong>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="shrink-0 text-[#6E6E73]">Tỷ lệ khung</span>
            <strong className="text-right text-[#007AFF]">4:5 (Zalo · Facebook · Telegram)</strong>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#007AFF] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6]"
        >
          <Download className="h-4 w-4" />
          Tải xuống ảnh khuyến nghị
        </button>
      </div>

      <div className="apple-widget flex items-center justify-center rounded-[24px] p-4 sm:p-6 lg:col-span-7">
        <canvas
          ref={canvasRef}
          data-testid="vbse-poster-canvas"
          className="h-auto max-h-[680px] w-full max-w-[520px] rounded-2xl bg-white shadow-[0_12px_36px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.06]"
        />
      </div>
    </div>
  );
};
