import { round2 } from '../src/domain/rules';
import { Recommendation } from '../src/domain/types';

export interface QuoteFetchResult {
  ticker: string;
  price: number;
  source: string;
  live: boolean;
}

export interface VerifiedQuoteVndResult {
  ticker: string;
  priceVnd: number;
  source: string;
}

async function fetchYahooRawPrice(ticker: string): Promise<number | null> {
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
  return rawPrice;
}

async function fetchYahooQuote(ticker: string): Promise<QuoteFetchResult | null> {
  const rawPrice = await fetchYahooRawPrice(ticker);
  if (rawPrice === null) return null;
  // Vietnam stock tickers on Yahoo Finance are quoted in VND (e.g., 29100); VBSE UI displays thousand VND (29.10)
  const normalized = rawPrice > 1000 ? round2(rawPrice / 1000) : round2(rawPrice);
  return {
    ticker: ticker.toUpperCase(),
    price: normalized,
    source: 'Yahoo Finance (HOSE/HNX)',
    live: true,
  };
}

async function fetchVndirectQuoteVnd(ticker: string): Promise<number | null> {
  const clean = ticker.trim().toUpperCase();
  const toSec = Math.floor(Date.now() / 1000);
  const fromSec = toSec - 14 * 86400;
  const url = `https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=${encodeURIComponent(
    clean
  )}&from=${fromSec}&to=${toSec}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(3000),
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0',
    },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { s?: string; c?: number[] };
  if (!Array.isArray(data?.c) || data.c.length === 0) return null;
  const lastClose = data.c[data.c.length - 1];
  if (typeof lastClose !== 'number' || !Number.isFinite(lastClose) || lastClose <= 0) {
    return null;
  }
  // VNDirect dchart quotes prices in thousand VND (e.g. 27.15 -> 27,150 VND)
  return lastClose < 1000 ? Math.round(lastClose * 1000) : Math.round(lastClose);
}

/**
 * Fetches verified market price in exact VND/share for client NAV & Margin collateral valuation.
 * Tries Yahoo Finance (.VN) first, then VNDirect dchart (covering HOSE, HNX, UPCOM, ETFs, and CWs).
 * Returns null if unquoted (never fabricates simulated prices).
 */
export async function fetchVerifiedMarketQuoteVnd(
  rawTicker: string
): Promise<VerifiedQuoteVndResult | null> {
  const ticker = rawTicker.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(ticker)) return null;
  const isCw = /^C[A-Z]{3}\d{4}$/.test(ticker);

  try {
    const yahooRaw = await fetchYahooRawPrice(ticker);
    if (yahooRaw !== null && yahooRaw > 0) {
      const priceVnd =
        !isCw && yahooRaw < 500 ? Math.round(yahooRaw * 1000) : Math.round(yahooRaw);
      return {
        ticker,
        priceVnd,
        source: 'Yahoo Finance',
      };
    }
  } catch {
    // Try VNDirect fallback next
  }

  try {
    const vndPrice = await fetchVndirectQuoteVnd(ticker);
    if (vndPrice !== null && vndPrice > 0) {
      return {
        ticker,
        priceVnd: vndPrice,
        source: 'VNDirect Market',
      };
    }
  } catch {
    // Unquoted or offline
  }

  return null;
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
