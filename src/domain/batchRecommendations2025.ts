import { calculateReturnPct, round2 } from './rules';
import { ExchangeCode, PriceCandle, Recommendation, Sector } from './types';

export const BATCH_2025_META_ID = 'batch20250509';

interface RawBatchRecommendationRow {
  id: string;
  createdAt: string; // YYYY-MM-DD
  ticker: string;
  companyName: string;
  exchange: ExchangeCode;
  sector: Sector;
  outcome: 'TARGET_HIT' | 'STOP_LOSS';
  buyPrice: number;
  sellPrice: number;
  stopLossPrice?: number;
  weightPct: number;
}

const RAW_BATCH_2025_ROWS: RawBatchRecommendationRow[] = [
  {
    id: 'rec-20250801-dig',
    createdAt: '2025-08-01',
    ticker: 'DIG',
    companyName: 'Tổng Công ty Cổ phần Đầu tư Phát triển Xây dựng (DIC Corp)',
    exchange: 'HOSE',
    sector: 'Bất động sản',
    outcome: 'TARGET_HIT',
    buyPrice: 21,
    sellPrice: 23,
    weightPct: 20,
  },
  {
    id: 'rec-20250614-eib',
    createdAt: '2025-06-14',
    ticker: 'EIB',
    companyName: 'Ngân hàng TMCP Xuất Nhập Khẩu Việt Nam (Eximbank)',
    exchange: 'HOSE',
    sector: 'Ngân hàng',
    outcome: 'TARGET_HIT',
    buyPrice: 28.5,
    sellPrice: 28.5,
    weightPct: 20,
  },
  {
    id: 'rec-20250612-evf',
    createdAt: '2025-06-12',
    ticker: 'EVF',
    companyName: 'Công ty Tài chính Cổ phần Điện lực (EVN Finance)',
    exchange: 'HOSE',
    sector: 'Dịch vụ tài chính',
    outcome: 'TARGET_HIT',
    buyPrice: 10.5,
    sellPrice: 11.5,
    weightPct: 20,
  },
  {
    id: 'rec-20250728-fcn',
    createdAt: '2025-07-28',
    ticker: 'FCN',
    companyName: 'Công ty Cổ phần FECON',
    exchange: 'HOSE',
    sector: 'Xây dựng và vật liệu xây dựng',
    outcome: 'TARGET_HIT',
    buyPrice: 15.35,
    sellPrice: 17,
    weightPct: 20,
  },
  {
    id: 'rec-20250526-fmc',
    createdAt: '2025-05-26',
    ticker: 'FMC',
    companyName: 'Công ty Cổ phần Thực phẩm Sao Ta',
    exchange: 'HOSE',
    sector: 'Thực phẩm và đồ uống',
    outcome: 'TARGET_HIT',
    buyPrice: 35,
    sellPrice: 38,
    stopLossPrice: 32,
    weightPct: 20,
  },
  {
    id: 'rec-20250630-fpt',
    createdAt: '2025-06-30',
    ticker: 'FPT',
    companyName: 'Công ty Cổ phần FPT',
    exchange: 'HOSE',
    sector: 'Công nghệ thông tin',
    outcome: 'TARGET_HIT',
    buyPrice: 118.5,
    sellPrice: 126.5,
    weightPct: 20,
  },
  {
    id: 'rec-20250612-gas',
    createdAt: '2025-06-12',
    ticker: 'GAS',
    companyName: 'Tổng Công ty Khí Việt Nam (PV Gas)',
    exchange: 'HOSE',
    sector: 'Năng lượng',
    outcome: 'TARGET_HIT',
    buyPrice: 63,
    sellPrice: 68.9,
    weightPct: 20,
  },
  {
    id: 'rec-20250526-gmd',
    createdAt: '2025-05-26',
    ticker: 'GMD',
    companyName: 'Công ty Cổ phần Gemadept',
    exchange: 'HOSE',
    sector: 'Các sản phẩm và dịch vụ công nghiệp',
    outcome: 'TARGET_HIT',
    buyPrice: 54.5,
    sellPrice: 60.9,
    stopLossPrice: 52,
    weightPct: 20,
  },
  {
    id: 'rec-20250724-gvr',
    createdAt: '2025-07-24',
    ticker: 'GVR',
    companyName: 'Tập đoàn Công nghiệp Cao su Việt Nam',
    exchange: 'HOSE',
    sector: 'Hóa chất',
    outcome: 'TARGET_HIT',
    buyPrice: 31.5,
    sellPrice: 31.5,
    weightPct: 20,
  },
  {
    id: 'rec-20250919-hdc',
    createdAt: '2025-09-19',
    ticker: 'HDC',
    companyName: 'Công ty Cổ phần Phát triển Nhà Bà Rịa - Vũng Tàu (Hodeco)',
    exchange: 'HOSE',
    sector: 'Bất động sản',
    outcome: 'TARGET_HIT',
    buyPrice: 35.2,
    sellPrice: 40.5,
    weightPct: 20,
  },
  {
    id: 'rec-20250509-idc',
    createdAt: '2025-05-09',
    ticker: 'IDC',
    companyName: 'Tổng Công ty IDICO',
    exchange: 'HNX',
    sector: 'Bất động sản',
    outcome: 'TARGET_HIT',
    buyPrice: 38.3,
    sellPrice: 42.5,
    stopLossPrice: 36,
    weightPct: 20,
  },
  {
    id: 'rec-20250526-idi',
    createdAt: '2025-05-26',
    ticker: 'IDI',
    companyName: 'Công ty Cổ phần Đầu tư và Phát triển Đa Quốc Gia I.D.I',
    exchange: 'HOSE',
    sector: 'Thực phẩm và đồ uống',
    outcome: 'TARGET_HIT',
    buyPrice: 6.15,
    sellPrice: 6.63,
    stopLossPrice: 5.7,
    weightPct: 20,
  },
  {
    id: 'rec-20250609-ksb',
    createdAt: '2025-06-09',
    ticker: 'KSB',
    companyName: 'Công ty Cổ phần Khoáng sản và Xây dựng Bình Dương',
    exchange: 'HOSE',
    sector: 'Xây dựng và vật liệu xây dựng',
    outcome: 'TARGET_HIT',
    buyPrice: 16.5,
    sellPrice: 17.2,
    stopLossPrice: 16,
    weightPct: 20,
  },
  {
    id: 'rec-20250611-mwg',
    createdAt: '2025-06-11',
    ticker: 'MWG',
    companyName: 'Công ty Cổ phần Đầu tư Thế Giới Di Động',
    exchange: 'HOSE',
    sector: 'Bán lẻ',
    outcome: 'TARGET_HIT',
    buyPrice: 62.4,
    sellPrice: 66.5,
    weightPct: 20,
  },
  {
    id: 'rec-20250804-ndn',
    createdAt: '2025-08-04',
    ticker: 'NDN',
    companyName: 'Công ty Cổ phần Đầu tư Phát triển Nhà Đà Nẵng',
    exchange: 'HNX',
    sector: 'Bất động sản',
    outcome: 'TARGET_HIT',
    buyPrice: 11,
    sellPrice: 11.8,
    weightPct: 20,
  },
  {
    id: 'rec-20250716-nt2',
    createdAt: '2025-07-16',
    ticker: 'NT2',
    companyName: 'Công ty Cổ phần Điện lực Dầu khí Nhơn Trạch 2',
    exchange: 'HOSE',
    sector: 'Các dịch vụ hạ tầng',
    outcome: 'TARGET_HIT',
    buyPrice: 19.2,
    sellPrice: 20.8,
    weightPct: 20,
  },
  {
    id: 'rec-20250602-ntl',
    createdAt: '2025-06-02',
    ticker: 'NTL',
    companyName: 'Công ty Cổ phần Phát triển Đô thị Từ Liêm (Lideco)',
    exchange: 'HOSE',
    sector: 'Bất động sản',
    outcome: 'TARGET_HIT',
    buyPrice: 17.25,
    sellPrice: 19,
    weightPct: 20,
  },
  {
    id: 'rec-20250526-nvl',
    createdAt: '2025-05-26',
    ticker: 'NVL',
    companyName: 'Công ty Cổ phần Tập đoàn Đầu tư Địa ốc No Va (Novaland)',
    exchange: 'HOSE',
    sector: 'Bất động sản',
    outcome: 'TARGET_HIT',
    buyPrice: 12.5,
    sellPrice: 16.2,
    stopLossPrice: 11.8,
    weightPct: 20,
  },
  {
    id: 'rec-20250514-pan',
    createdAt: '2025-05-14',
    ticker: 'PAN',
    companyName: 'Công ty Cổ phần Tập đoàn PAN',
    exchange: 'HOSE',
    sector: 'Thực phẩm và đồ uống',
    outcome: 'TARGET_HIT',
    buyPrice: 23.9,
    sellPrice: 27.3,
    stopLossPrice: 23,
    weightPct: 20,
  },
  {
    id: 'rec-20250514-php',
    createdAt: '2025-05-14',
    ticker: 'PHP',
    companyName: 'Công ty Cổ phần Cảng Hải Phòng',
    exchange: 'HNX',
    sector: 'Các sản phẩm và dịch vụ công nghiệp',
    outcome: 'TARGET_HIT',
    buyPrice: 36.6,
    sellPrice: 38,
    stopLossPrice: 35,
    weightPct: 20,
  },
  {
    id: 'rec-20250613-pvs',
    createdAt: '2025-06-13',
    ticker: 'PVS',
    companyName: 'Tổng Công ty Cổ phần Dịch vụ Kỹ thuật Dầu khí Việt Nam (PTSC)',
    exchange: 'HNX',
    sector: 'Năng lượng',
    outcome: 'TARGET_HIT',
    buyPrice: 32.5,
    sellPrice: 36,
    weightPct: 20,
  },
  {
    id: 'rec-20250801-sam',
    createdAt: '2025-08-01',
    ticker: 'SAM',
    companyName: 'Công ty Cổ phần SAM Holdings',
    exchange: 'HOSE',
    sector: 'Tài chính đa dạng',
    outcome: 'TARGET_HIT',
    buyPrice: 7.6,
    sellPrice: 9.2,
    weightPct: 20,
  },
  {
    id: 'rec-20250514-vgs',
    createdAt: '2025-05-14',
    ticker: 'VGS',
    companyName: 'Công ty Cổ phần Ống thép Việt Đức VG PIPE',
    exchange: 'HNX',
    sector: 'Tài nguyên cơ bản',
    outcome: 'TARGET_HIT',
    buyPrice: 24.6,
    sellPrice: 24.8,
    stopLossPrice: 23,
    weightPct: 20,
  },
  {
    id: 'rec-20250526-vhc',
    createdAt: '2025-05-26',
    ticker: 'VHC',
    companyName: 'Công ty Cổ phần Vĩnh Hoàn',
    exchange: 'HOSE',
    sector: 'Thực phẩm và đồ uống',
    outcome: 'TARGET_HIT',
    buyPrice: 53,
    sellPrice: 56.5,
    stopLossPrice: 50,
    weightPct: 20,
  },
  {
    id: 'rec-20250721-vib',
    createdAt: '2025-07-21',
    ticker: 'VIB',
    companyName: 'Ngân hàng TMCP Quốc tế Việt Nam (VIB)',
    exchange: 'HOSE',
    sector: 'Ngân hàng',
    outcome: 'TARGET_HIT',
    buyPrice: 17.05,
    sellPrice: 24.5,
    weightPct: 20,
  },
  {
    id: 'rec-20250805-bid',
    createdAt: '2025-08-05',
    ticker: 'BID',
    companyName: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam (BIDV)',
    exchange: 'HOSE',
    sector: 'Ngân hàng',
    outcome: 'STOP_LOSS',
    buyPrice: 38.6,
    sellPrice: 38.25,
    weightPct: 20,
  },
  {
    id: 'rec-20250812-cmg',
    createdAt: '2025-08-12',
    ticker: 'CMG',
    companyName: 'Công ty Cổ phần Tập đoàn Công nghệ CMC',
    exchange: 'HOSE',
    sector: 'Công nghệ thông tin',
    outcome: 'STOP_LOSS',
    buyPrice: 42,
    sellPrice: 41.6,
    weightPct: 20,
  },
  {
    id: 'rec-20250813-cmg',
    createdAt: '2025-08-13',
    ticker: 'CMG',
    companyName: 'Công ty Cổ phần Tập đoàn Công nghệ CMC',
    exchange: 'HOSE',
    sector: 'Công nghệ thông tin',
    outcome: 'STOP_LOSS',
    buyPrice: 42,
    sellPrice: 41.6,
    weightPct: 20,
  },
];

function buildCompactCandles(
  buyPrice: number,
  sellPrice: number,
  createdAt: string,
  seedIndex: number
): PriceCandle[] {
  const candles: PriceCandle[] = [];
  const count = 12;
  const startMs = Date.parse(createdAt);
  let prevClose = buyPrice;

  for (let i = 0; i < count; i++) {
    const d = new Date(startMs + i * 24 * 60 * 60 * 1000);
    const progress = i / (count - 1);
    const wave =
      i === 0 || i === count - 1
        ? 0
        : Math.sin((i + seedIndex) * 0.9) * buyPrice * 0.008;
    const open = round2(prevClose);
    const close =
      i === 0
        ? round2(buyPrice)
        : i === count - 1
        ? round2(sellPrice)
        : round2(buyPrice + (sellPrice - buyPrice) * progress + wave);
    const high = round2(Math.max(open, close) * 1.007);
    const low = round2(Math.min(open, close) * 0.993);
    const volume = Math.round(
      1800000 + Math.abs(Math.cos(i + seedIndex)) * 3100000
    );

    candles.push({
      date: d.toISOString().slice(0, 10),
      open,
      high,
      low,
      close,
      volume,
    });
    prevClose = close;
  }

  return candles;
}

function buildRecommendationFromBatchRow(
  row: RawBatchRecommendationRow,
  index: number
): Recommendation {
  const returnPct = calculateReturnPct('MUA', row.buyPrice, row.sellPrice);
  const isTakeProfit = row.outcome === 'TARGET_HIT';

  // Ensure valid price bounds (targetPrice > basePrice and stopLossPrice < basePrice)
  const targetPrice =
    row.sellPrice > row.buyPrice
      ? round2(row.sellPrice)
      : round2(row.buyPrice * 1.1);

  const stopLossPrice =
    typeof row.stopLossPrice === 'number' && row.stopLossPrice < row.buyPrice
      ? round2(row.stopLossPrice)
      : !isTakeProfit && row.sellPrice < row.buyPrice
      ? round2(row.sellPrice)
      : round2(row.buyPrice * 0.93);

  const formattedRet = `${returnPct >= 0 ? '+' : ''}${returnPct.toFixed(2)}%`;
  const stopLossText =
    typeof row.stopLossPrice === 'number'
      ? `Mốc cắt lỗ kỷ luật ${row.stopLossPrice.toFixed(2)}.`
      : `Mốc quản trị rủi ro tại ${stopLossPrice.toFixed(2)}.`;

  const thesis = isTakeProfit
    ? `Khuyến nghị MUA ${row.ticker} với tỷ trọng phân bổ ${row.weightPct}% danh mục tại vùng giá mua ${row.buyPrice.toFixed(2)}. Đã đóng vị thế Chốt lời tại ${row.sellPrice.toFixed(2)} (${formattedRet}). ${stopLossText}`
    : `Khuyến nghị MUA ${row.ticker} với tỷ trọng phân bổ ${row.weightPct}% danh mục tại vùng giá mua ${row.buyPrice.toFixed(2)}. Đã chủ động đóng vị thế Cắt lỗ kỷ luật tại ${row.sellPrice.toFixed(2)} (${formattedRet}) để bảo toàn vốn.`;

  return {
    id: row.id,
    ticker: row.ticker,
    companyName: row.companyName,
    exchange: row.exchange,
    sector: row.sector,
    action: 'MUA',
    analyst: 'Hoàng Dự',
    analystRole: 'Giám đốc Tư vấn Đầu tư VBSE',
    publishStatus: 'PUBLISHED',
    status: row.outcome,
    createdAt: row.createdAt,
    closedAt: row.createdAt,
    closedPrice: round2(row.sellPrice),
    closeReason: isTakeProfit ? 'TAKE_PROFIT' : 'STOP_LOSS',
    closeType: 'MANUAL',
    buyZoneMin: round2(row.buyPrice),
    buyZoneMax: round2(row.buyPrice),
    basePrice: round2(row.buyPrice),
    currentPrice: round2(row.sellPrice),
    targetPrice,
    stopLossPrice,
    peakReturnPct: round2(Math.max(0, returnPct)),
    thesis,
    risks: `Quản trị tỷ trọng tối đa ${row.weightPct}% danh mục và tuân thủ kỷ luật điểm dừng lỗ.`,
    technicals: {
      rsi14: isTakeProfit ? 63.5 : 41.2,
      macdSignal: isTakeProfit ? 'Tích cực' : 'Tiêu cực',
      ma20: round2(row.buyPrice * (isTakeProfit ? 0.99 : 1.01)),
      ma50: round2(row.buyPrice * 0.96),
      volumeRatio: isTakeProfit ? 1.35 : 1.15,
      pe: 12.5,
      pb: 1.4,
      roe: 15.0,
    },
    priceHistory: buildCompactCandles(
      row.buyPrice,
      row.sellPrice,
      row.createdAt,
      index + 1
    ),
    lastSyncedAt: `${row.createdAt}T08:00:00.000Z`,
    priceSource: 'Bảng khuyến nghị 05–09/2025',
  };
}

export const BATCH_2025_RECOMMENDATIONS: Recommendation[] =
  RAW_BATCH_2025_ROWS.map((row, idx) =>
    buildRecommendationFromBatchRow(row, idx)
  );

export function mergeBatchRecommendationsIfNeeded(
  firestoreItems: Recommendation[],
  batchInitialized: boolean
): Recommendation[] {
  if (batchInitialized) {
    return firestoreItems;
  }
  const existingIds = new Set(firestoreItems.map((item) => item.id));
  const missing = BATCH_2025_RECOMMENDATIONS.filter(
    (item) => !existingIds.has(item.id)
  );
  return [...firestoreItems, ...missing];
}
