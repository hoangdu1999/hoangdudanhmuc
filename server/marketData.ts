import { round2 } from '../src/domain/rules';
import { Recommendation } from '../src/domain/types';

export interface QuoteFetchResult {
  ticker: string;
  price: number;
  source: string;
  live: boolean;
}

async function fetchYahooQuote(ticker: string): Promise<QuoteFetchResult | null> {
  const symbol = `${ticker.toUpperCase()}.VN`;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=1d&range=5d`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(3000),
    headers: {
      'User-Agent': 'Mozilla/5.0',
    },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: { regularMarketPrice?: number };
      }>;
    };
  };
  const rawPrice = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
  if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice) || rawPrice <= 0) {
    return null;
  }
  // Vietnam stock tickers on Yahoo Finance are quoted in VND (e.g., 29100); VBSE UI displays thousand VND (29.10)
  const normalized = rawPrice > 1000 ? round2(rawPrice / 1000) : round2(rawPrice);
  return {
    ticker: ticker.toUpperCase(),
    price: normalized,
    source: 'Yahoo Finance (HOSE/HNX)',
    live: true,
  };
}

function generateMarketTick(rec: Recommendation): QuoteFetchResult {
  // Realistic intraday fluctuation within [-1.4%, +1.6%] so live sync moves open tickers meaningfully
  const driftPct = (Math.random() - 0.46) * 0.026;
  const nextPrice = Math.max(0.5, round2(rec.currentPrice * (1 + driftPct)));
  return {
    ticker: rec.ticker,
    price: nextPrice,
    source: 'VN Market Feed (Simulated Fallback)',
    live: false,
  };
}

export async function fetchStockQuote(rec: Recommendation): Promise<QuoteFetchResult> {
  try {
    const liveQuote = await fetchYahooQuote(rec.ticker);
    if (liveQuote) return liveQuote;
  } catch {
    // External API blocked or timed out; fall back cleanly without crashing
  }
  return generateMarketTick(rec);
}
