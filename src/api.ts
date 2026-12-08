import {
  AlertLog,
  DashboardSummary,
  NotificationConfig,
  PerformanceReport,
  Recommendation,
} from './domain/types';

export interface SyncPricesResponse {
  syncedAt: string;
  updates: Array<{
    id: string;
    ticker: string;
    oldPrice: number;
    newPrice: number;
    oldStatus: string;
    newStatus: string;
    source: string;
  }>;
  newAlerts: AlertLog[];
  recommendations: Recommendation[];
  summary: DashboardSummary;
  alerts: AlertLog[];
}

const TOKEN_STORAGE_KEY = 'hoangdu_admin_token';

export function getAdminToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getAdminToken();
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401) {
      setAdminToken(null);
    }
    throw new Error(data.error || `HTTP Error ${res.status}`);
  }
  return data;
}

export async function checkAdminSession(): Promise<{ isAdmin: boolean }> {
  const res = await fetch('/api/auth/me', {
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function loginAdmin(
  passcode: string
): Promise<{ token: string; isAdmin: boolean }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await handleJson<{ token: string; isAdmin: boolean }>(res);
  setAdminToken(data.token);
  return data;
}

export async function logoutAdmin(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
    });
  } finally {
    setAdminToken(null);
  }
}

export async function changeAdminPassword(newPasscode: string): Promise<{ ok: boolean }> {
  const res = await fetch('/api/auth/password', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ newPasscode }),
  });
  return handleJson(res);
}

export async function fetchRecommendations(): Promise<{
  recommendations: Recommendation[];
  summary: DashboardSummary;
  isAdmin: boolean;
}> {
  const res = await fetch('/api/recommendations', {
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function createRecommendation(
  payload: Partial<Recommendation>
): Promise<{ recommendation: Recommendation; summary: DashboardSummary }> {
  const res = await fetch('/api/recommendations', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updateRecommendation(
  id: string,
  payload: Partial<Recommendation> & { forceReopen?: boolean }
): Promise<{
  recommendation: Recommendation;
  triggeredAlert: AlertLog | null;
  summary: DashboardSummary;
}> {
  const res = await fetch(`/api/recommendations/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function deleteRecommendation(
  id: string
): Promise<{ ok: boolean; summary: DashboardSummary }> {
  const res = await fetch(`/api/recommendations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function bulkDeleteRecommendations(payload: {
  ids?: string[];
  deleteAll?: boolean;
}): Promise<{
  ok: boolean;
  deletedCount: number;
  recommendations: Recommendation[];
  summary: DashboardSummary;
}> {
  const res = await fetch('/api/recommendations/bulk-delete', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function closeRecommendationPosition(
  id: string,
  payload: { outcome: 'TARGET_HIT' | 'STOP_LOSS'; closePrice?: number }
): Promise<{
  recommendation: Recommendation;
  triggeredAlert: AlertLog | null;
  summary: DashboardSummary;
  alerts: AlertLog[];
}> {
  const res = await fetch(
    `/api/recommendations/${encodeURIComponent(id)}/close`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleJson(res);
}

export async function syncMarketPrices(payload?: {
  recommendationId?: string;
  customPrice?: number;
}): Promise<SyncPricesResponse> {
  const res = await fetch('/api/prices/sync', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload ?? {}),
  });
  return handleJson(res);
}

export async function fetchPerformanceReport(params: {
  quarter?: string;
  sector?: string;
  analyst?: string;
  closedOnly?: boolean;
}): Promise<{ report: PerformanceReport }> {
  const sp = new URLSearchParams();
  if (params.quarter) sp.set('quarter', params.quarter);
  if (params.sector) sp.set('sector', params.sector);
  if (params.analyst) sp.set('analyst', params.analyst);
  if (params.closedOnly) sp.set('closedOnly', 'true');
  const res = await fetch(`/api/analytics?${sp.toString()}`);
  return handleJson(res);
}

export async function fetchNotifications(): Promise<{
  alerts: AlertLog[];
  config: NotificationConfig;
}> {
  const res = await fetch('/api/notifications', {
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function updateNotificationConfig(
  config: NotificationConfig
): Promise<{ config: NotificationConfig }> {
  const res = await fetch('/api/notifications/config', {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(config),
  });
  return handleJson(res);
}

export async function sendTestNotification(
  recommendationId?: string
): Promise<{ alert: AlertLog; alerts: AlertLog[] }> {
  const res = await fetch('/api/notifications/test', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ recommendationId }),
  });
  return handleJson(res);
}

export async function requestAiAssist(
  mode: 'STOCK_SUMMARY' | 'UPDATE_SUGGESTION' | 'SOCIAL_POST' | 'PORTFOLIO_REPORT',
  recommendationId?: string,
  recommendation?: Recommendation,
  report?: PerformanceReport
): Promise<{ content: string }> {
  const headers = authHeaders({ 'Content-Type': 'application/json' });
  try {
    const { auth } = await import('./firebase/client');
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // Fallback to existing auth headers
  }
  const res = await fetch('/api/ai/assist', {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode, recommendationId, recommendation, report }),
  });
  return handleJson(res);
}

export interface AiThesisDraftResponse {
  thesis: string;
  risks: string;
  sources: Array<{ title: string; uri: string }>;
  generatedAt: string;
  livePrice?: number;
  priceSource?: string;
}

export async function requestAiThesisAndRisks(payload: {
  ticker: string;
  companyName?: string;
  exchange?: string;
  sector?: string;
  action?: 'MUA' | 'BAN';
  basePrice?: number;
  currentPrice?: number;
  targetPrice?: number;
  stopLossPrice?: number;
  buyZoneMin?: number;
  buyZoneMax?: number;
}): Promise<AiThesisDraftResponse> {
  const headers = authHeaders({ 'Content-Type': 'application/json' });
  try {
    const { auth } = await import('./firebase/client');
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // Fallback to existing auth headers
  }
  const res = await fetch('/api/ai/draft-thesis', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleJson<AiThesisDraftResponse>(res);
}

export function formatVnDate(dateIso: string): string {
  if (!dateIso) return '—';
  const clean = dateIso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatVnDateTime(dateIso?: string): string {
  if (!dateIso) return '—';
  if (dateIso.length <= 10) {
    return formatVnDate(dateIso);
  }
  const parsed = new Date(dateIso);
  if (Number.isNaN(parsed.getTime())) {
    return formatVnDate(dateIso);
  }
  const timeStr = parsed.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const dateStr = parsed.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return `${timeStr} · ${dateStr}`;
}

export function formatStatusLabel(status: Recommendation['status']): string {
  switch (status) {
    case 'OPEN':
      return 'Đang mở';
    case 'TARGET_HIT':
      return 'Đã chốt lời';
    case 'STOP_LOSS':
      return 'Đã cắt lỗ';
  }
}

export interface ClientQuoteEntry {
  priceVnd: number;
  source: string;
}

const CLIENT_QUOTES_CACHE_KEY = 'hoangdu_client_quotes_v1';

export function loadCachedClientQuotes(): {
  quotes: Record<string, ClientQuoteEntry>;
  syncedAt: string | null;
} {
  try {
    const raw = window.localStorage.getItem(CLIENT_QUOTES_CACHE_KEY);
    if (!raw) return { quotes: {}, syncedAt: null };
    const parsed = JSON.parse(raw) as {
      quotes?: Record<string, ClientQuoteEntry>;
      syncedAt?: string;
    };
    return {
      quotes: parsed?.quotes && typeof parsed.quotes === 'object' ? parsed.quotes : {},
      syncedAt: typeof parsed?.syncedAt === 'string' ? parsed.syncedAt : null,
    };
  } catch {
    return { quotes: {}, syncedAt: null };
  }
}

export async function fetchClientTickerQuotes(tickers: string[]): Promise<{
  quotes: Record<string, ClientQuoteEntry>;
  syncedAt: string;
}> {
  const unique = Array.from(
    new Set(
      tickers
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().toUpperCase())
        .filter(
          (t) =>
            /^[A-Z0-9]{2,12}$/.test(t) &&
            // Skip unlisted 9+ char corporate bonds (keep ETFs like E1VFVN30 / FUEVFVND and 8-char CWs)
            !(!/^(E1VF[A-Z0-9]{2,8}|FUE[A-Z0-9]{3,9})$/.test(t) && (/^[A-Z]{2,5}\d{5,9}$/.test(t) || t.length >= 9))
        )
    )
  );

  const cached = loadCachedClientQuotes();
  if (unique.length === 0) {
    return {
      quotes: cached.quotes,
      syncedAt: cached.syncedAt ?? new Date().toISOString(),
    };
  }

  const headers = authHeaders({ 'Content-Type': 'application/json' });
  try {
    const { auth } = await import('./firebase/client');
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // Fallback to existing auth headers
  }

  const chunkSize = 20;
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += chunkSize) {
    chunks.push(unique.slice(i, i + chunkSize));
  }

  const mergedQuotes: Record<string, ClientQuoteEntry> = { ...cached.quotes };
  let latestSyncedAt = new Date().toISOString();

  // Process 2 chunks concurrently to stay responsive while respecting upstream rate limits
  for (let i = 0; i < chunks.length; i += 2) {
    const pair = chunks.slice(i, i + 2);
    const pairResults = await Promise.all(
      pair.map(async (chunk) => {
        const res = await fetch('/api/market/client-quotes', {
          method: 'POST',
          headers,
          body: JSON.stringify({ tickers: chunk }),
        });
        return handleJson<{
          quotes: Record<string, ClientQuoteEntry>;
          syncedAt: string;
        }>(res);
      })
    );
    for (const r of pairResults) {
      Object.assign(mergedQuotes, r.quotes);
      if (r.syncedAt) latestSyncedAt = r.syncedAt;
    }
  }

  try {
    window.localStorage.setItem(
      CLIENT_QUOTES_CACHE_KEY,
      JSON.stringify({ quotes: mergedQuotes, syncedAt: latestSyncedAt })
    );
  } catch {
    // Ignore storage quota errors
  }

  return {
    quotes: mergedQuotes,
    syncedAt: latestSyncedAt,
  };
}
