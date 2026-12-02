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
  const height = 310;
  const padLeft = 16;
  const padRight = 78;
  const padTop = 22;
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

  const isPositiveTrend = currentPrice >= basePrice;
  const curveColor = isPositiveTrend ? '#30D158' : '#FF453A';
  const activeCandle = hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1];

  return (
    <div className="w-full">
      {/* Apple Stocks Scrubbed OHLC Strip */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#2C2C2E]/75 px-4 py-2.5 text-xs text-[#A1A1A6]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-mono-num font-bold text-white">
            {activeCandle.date}
          </span>
          <span className="font-mono-num">
            Mở <strong className="text-[#F5F5F7]">{activeCandle.open.toFixed(2)}</strong>
          </span>
          <span className="font-mono-num">
            Cao <strong className="text-[#30D158]">{activeCandle.high.toFixed(2)}</strong>
          </span>
          <span className="font-mono-num">
            Thấp <strong className="text-[#FF453A]">{activeCandle.low.toFixed(2)}</strong>
          </span>
          <span className="font-mono-num">
            Đóng <strong className="text-white">{activeCandle.close.toFixed(2)}</strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-semibold">
          <span className="inline-flex items-center gap-1.5 text-[#30D158]">
            <span className="h-2 w-2 rounded-full bg-[#30D158]" />
            MT {targetPrice.toFixed(2)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#0A84FF]">
            <span className="h-2 w-2 rounded-full bg-[#0A84FF]" />
            Mua {buyZoneMin.toFixed(2)}–{buyZoneMax.toFixed(2)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#FF453A]">
            <span className="h-2 w-2 rounded-full bg-[#FF453A]" />
            CL {stopLossPrice.toFixed(2)}
          </span>
        </div>
      </div>

      {/* Apple Stocks Pure Dark Canvas */}
      <div className="relative w-full overflow-hidden rounded-2xl border border-white/[0.07] bg-[#121214]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full select-none sm:h-70"
          role="img"
          aria-label="Biểu đồ diễn biến giá và các mốc khuyến nghị"
        >
          <defs>
            <linearGradient id="appleStocksArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={curveColor} stopOpacity="0.3" />
              <stop offset="100%" stopColor={curveColor} stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle Apple Stocks Dotted Grid */}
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
                  stroke="rgba(255, 255, 255, 0.07)"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <text
                  x={padLeft + plotWidth + 8}
                  y={gy + 4}
                  fontSize="10"
                  fill="#8E8E93"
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
            height={Math.max(5, buyBottom - buyTop)}
            fill="#0A84FF"
            fillOpacity="0.13"
          />

          {/* Base Price Reference Line */}
          <line
            x1={padLeft}
            y1={baseY}
            x2={padLeft + plotWidth}
            y2={baseY}
            stroke="#0A84FF"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.7"
          />

          {/* Target Price Line + Apple Green Pill */}
          <line
            x1={padLeft}
            y1={targetY}
            x2={padLeft + plotWidth}
            y2={targetY}
            stroke="#30D158"
            strokeWidth="1.4"
            strokeDasharray="5 4"
          />
          <rect
            x={padLeft + plotWidth + 5}
            y={targetY - 9}
            width="66"
            height="18"
            rx="6"
            fill="#34C759"
          />
          <text
            x={padLeft + plotWidth + 38}
            y={targetY + 3.5}
            fontSize="10"
            fontWeight="700"
            fill="#FFFFFF"
            textAnchor="middle"
            className="font-mono-num"
          >
            {targetPrice.toFixed(2)}
          </text>

          {/* Stop Loss Price Line + Apple Red Pill */}
          <line
            x1={padLeft}
            y1={stopY}
            x2={padLeft + plotWidth}
            y2={stopY}
            stroke="#FF453A"
            strokeWidth="1.4"
            strokeDasharray="5 4"
          />
          <rect
            x={padLeft + plotWidth + 5}
            y={stopY - 9}
            width="66"
            height="18"
            rx="6"
            fill="#FF3B30"
          />
          <text
            x={padLeft + plotWidth + 38}
            y={stopY + 3.5}
            fontSize="10"
            fontWeight="700"
            fill="#FFFFFF"
            textAnchor="middle"
            className="font-mono-num"
          >
            {stopLossPrice.toFixed(2)}
          </text>

          {/* Glowing Price Area & Curve */}
          <path d={areaPath} fill="url(#appleStocksArea)" />
          <path
            d={linePath}
            fill="none"
            stroke={curveColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Current Price Marker */}
          <rect
            x={padLeft + plotWidth + 5}
            y={currentY - 9}
            width="66"
            height="18"
            rx="6"
            fill="#0A84FF"
          />
          <text
            x={padLeft + plotWidth + 38}
            y={currentY + 3.5}
            fontSize="10"
            fontWeight="700"
            fill="#FFFFFF"
            textAnchor="middle"
            className="font-mono-num"
          >
            {currentPrice.toFixed(2)}
          </text>

          {/* Interactive Scrubber Crosshair */}
          {data.map((c, idx) => {
            const cx = xOf(idx);
            const cy = yOf(c.close);
            const isHovered = hoveredIdx === idx;
            return (
              <g key={c.date}>
                {isHovered && (
                  <line
                    x1={cx}
                    y1={padTop}
                    x2={cx}
                    y2={padTop + plotHeight}
                    stroke="rgba(255, 255, 255, 0.35)"
                    strokeWidth="1"
                  />
                )}
                {(isHovered || idx === data.length - 1) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 5.2 : 4}
                    fill={curveColor}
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
              <text x={padLeft} y={height - 10} fontSize="10" fill="#8E8E93" className="font-mono-num">
                {data[0].date.slice(5)}
              </text>
              <text
                x={padLeft + plotWidth / 2}
                y={height - 10}
                fontSize="10"
                fill="#8E8E93"
                textAnchor="middle"
                className="font-mono-num"
              >
                {data[Math.floor(data.length / 2)].date.slice(5)}
              </text>
              <text
                x={padLeft + plotWidth}
                y={height - 10}
                fontSize="10"
                fill="#8E8E93"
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
