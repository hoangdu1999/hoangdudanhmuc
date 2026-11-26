import React, { useState } from 'react';
import { PriceCandle } from '../domain/types';

interface StockChartProps {
  candles: PriceCandle[];
  buyZoneMin: number;
  buyZoneMax: number;
  basePrice: number;
  targetPrice: number;
  stopLossPrice: number;
  currentPrice: number;
}

export const StockChart: React.FC<StockChartProps> = ({
  candles,
  buyZoneMin,
  buyZoneMax,
  basePrice,
  targetPrice,
  stopLossPrice,
  currentPrice,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const data =
    candles.length > 0
      ? candles
      : [
          {
            date: new Date().toISOString().slice(0, 10),
            open: basePrice,
            high: Math.max(basePrice, currentPrice),
            low: Math.min(basePrice, currentPrice),
            close: currentPrice,
            volume: 2500000,
          },
        ];

  const width = 760;
  const height = 300;
  const padLeft = 16;
  const padRight = 72;
  const padTop = 20;
  const padBottom = 34;

  const allValues = [
    ...data.flatMap((d) => [d.high, d.low]),
    buyZoneMin,
    buyZoneMax,
    basePrice,
    targetPrice,
    stopLossPrice,
    currentPrice,
  ];
  const minVal = Math.min(...allValues) * 0.985;
  const maxVal = Math.max(...allValues) * 1.015;
  const span = Math.max(0.01, maxVal - minVal);

  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const yOf = (val: number) =>
    padTop + ((maxVal - val) / span) * plotHeight;
  const xOf = (idx: number) =>
    data.length === 1
      ? padLeft + plotWidth / 2
      : padLeft + (idx / (data.length - 1)) * plotWidth;

  const linePath = data
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(idx).toFixed(1)} ${yOf(c.close).toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${xOf(data.length - 1).toFixed(1)} ${(
    padTop + plotHeight
  ).toFixed(1)} L ${xOf(0).toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`;

  const buyTop = yOf(Math.max(buyZoneMin, buyZoneMax));
  const buyBottom = yOf(Math.min(buyZoneMin, buyZoneMax));
  const baseY = yOf(basePrice);
  const targetY = yOf(targetPrice);
  const stopY = yOf(stopLossPrice);
  const currentY = yOf(currentPrice);

  const activeCandle = hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1];

  return (
    <div className="w-full">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className="font-mono-num font-semibold text-slate-900">
            {activeCandle.date}
          </span>
          <span className="font-mono-num">
            Mở: <strong className="text-slate-900">{activeCandle.open.toFixed(2)}</strong>
          </span>
          <span className="font-mono-num">
            Cao: <strong className="text-slate-900">{activeCandle.high.toFixed(2)}</strong>
          </span>
          <span className="font-mono-num">
            Thấp: <strong className="text-slate-900">{activeCandle.low.toFixed(2)}</strong>
          </span>
          <span className="font-mono-num">
            Đóng: <strong className="text-slate-900">{activeCandle.close.toFixed(2)}</strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-medium text-emerald-700">Mục tiêu {targetPrice.toFixed(2)}</span>
          <span className="font-medium text-[#005A9C]">
            Vùng mua {buyZoneMin.toFixed(2)}–{buyZoneMax.toFixed(2)}
          </span>
          <span className="font-medium text-rose-600">Cắt lỗ {stopLossPrice.toFixed(2)}</span>
        </div>
      </div>

      <div className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-52 w-full select-none sm:h-64"
          role="img"
          aria-label="Biểu đồ diễn biến giá và các mốc khuyến nghị"
        >
          <defs>
            <linearGradient id="vbsePriceArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#005A9C" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#005A9C" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid */}
          {[0.2, 0.4, 0.6, 0.8].map((ratio) => {
            const gy = padTop + ratio * plotHeight;
            const gVal = maxVal - ratio * span;
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={gy}
                  x2={padLeft + plotWidth}
                  y2={gy}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft + plotWidth + 8}
                  y={gy + 4}
                  fontSize="10"
                  fill="#64748B"
                  className="font-mono-num"
                >
                  {gVal.toFixed(2)}
                </text>
              </g>
            );
          })}

          {/* Buy Zone Band */}
          <rect
            x={padLeft}
            y={buyTop}
            width={plotWidth}
            height={Math.max(4, buyBottom - buyTop)}
            fill="#005A9C"
            fillOpacity="0.08"
          />

          {/* Base Price Line */}
          <line
            x1={padLeft}
            y1={baseY}
            x2={padLeft + plotWidth}
            y2={baseY}
            stroke="#005A9C"
            strokeWidth="1"
            strokeDasharray="2 3"
            opacity="0.65"
          />

          {/* Target Price Line */}
          <line
            x1={padLeft}
            y1={targetY}
            x2={padLeft + plotWidth}
            y2={targetY}
            stroke="#059669"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
          <rect
            x={padLeft + plotWidth + 4}
            y={targetY - 9}
            width="62"
            height="18"
            rx="4"
            fill="#059669"
          />
          <text
            x={padLeft + plotWidth + 35}
            y={targetY + 4}
            fontSize="10"
            fontWeight="600"
            fill="#FFFFFF"
            textAnchor="middle"
            className="font-mono-num"
          >
            {targetPrice.toFixed(2)}
          </text>

          {/* Stop Loss Price Line */}
          <line
            x1={padLeft}
            y1={stopY}
            x2={padLeft + plotWidth}
            y2={stopY}
            stroke="#E11D48"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
          <rect
            x={padLeft + plotWidth + 4}
            y={stopY - 9}
            width="62"
            height="18"
            rx="4"
            fill="#E11D48"
          />
          <text
            x={padLeft + plotWidth + 35}
            y={stopY + 4}
            fontSize="10"
            fontWeight="600"
            fill="#FFFFFF"
            textAnchor="middle"
            className="font-mono-num"
          >
            {stopLossPrice.toFixed(2)}
          </text>

          {/* Price Area & Line */}
          <path d={areaPath} fill="url(#vbsePriceArea)" />
          <path
            d={linePath}
            fill="none"
            stroke="#005A9C"
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Current Price Marker */}
          <rect
            x={padLeft + plotWidth + 4}
            y={currentY - 9}
            width="62"
            height="18"
            rx="4"
            fill="#0F172A"
          />
          <text
            x={padLeft + plotWidth + 35}
            y={currentY + 4}
            fontSize="10"
            fontWeight="700"
            fill="#FFFFFF"
            textAnchor="middle"
            className="font-mono-num"
          >
            {currentPrice.toFixed(2)}
          </text>

          {/* Data Points & Hover Targets */}
          {data.map((c, idx) => {
            const cx = xOf(idx);
            const cy = yOf(c.close);
            const isHovered = hoveredIdx === idx;
            return (
              <g key={c.date}>
                {(isHovered || idx === data.length - 1) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 5 : 3.5}
                    fill="#005A9C"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                )}
                <rect
                  x={cx - Math.max(8, plotWidth / (data.length * 2))}
                  y={padTop}
                  width={Math.max(16, plotWidth / data.length)}
                  height={plotHeight}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              </g>
            );
          })}

          {/* X-axis labels */}
          {data.length >= 2 && (
            <>
              <text x={padLeft} y={height - 10} fontSize="10" fill="#64748B" className="font-mono-num">
                {data[0].date.slice(5)}
              </text>
              <text
                x={padLeft + plotWidth / 2}
                y={height - 10}
                fontSize="10"
                fill="#64748B"
                textAnchor="middle"
                className="font-mono-num"
              >
                {data[Math.floor(data.length / 2)].date.slice(5)}
              </text>
              <text
                x={padLeft + plotWidth}
                y={height - 10}
                fontSize="10"
                fill="#64748B"
                textAnchor="end"
                className="font-mono-num"
              >
                {data[data.length - 1].date.slice(5)}
              </text>
            </>
          )}
        </svg>
      </div>
    </div>
  );
};
