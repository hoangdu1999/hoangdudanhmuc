import {
  buildMarginSubAccountId,
  createBlankMarginSubAccount,
  DEFAULT_MARGIN_SETTINGS,
  MarginCatalogItem,
  MarginGlobalSettings,
  MarginHoldingEntry,
  MarginLoanEntry,
  MarginSubAccount,
  nz,
} from './marginEngine';
import {
  ClientHolding,
  ClientHoldingDelta,
  ClientImportPlan,
  ClientImportPlanItem,
  ClientImportSessionDelta,
  ClientMarginLoan,
  ClientMarginRiskSnapshot,
  ClientMarginSummary,
  ClientPortfolio,
  ClientSupportStatus,
  ClientTier,
  ParsedClientImportRow,
  ParsedMarginSubAccountPatch,
  Recommendation,
  SecurityInstrumentKind,
  TickerHoldersGroup,
} from './types';

export const ODD_LOT_THRESHOLD = 100;

export const CLIENT_TIER_LABELS: Record<ClientTier, string> = {
  STANDARD: 'Tiêu chuẩn',
  VIP: 'VIP',
  MARGIN: 'Margin',
  POTENTIAL: 'Tiềm năng',
};

export const CLIENT_SUPPORT_LABELS: Record<ClientSupportStatus, string> = {
  NEEDS_SUPPORT: 'Cần hỗ trợ',
  MONITORING: 'Đang theo dõi',
  CONTACTED: 'Đã liên hệ',
};

export function normalizeAccountNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

/**
 * Extracts the canonical 10-character custody base account number by stripping
 * brokerage sub-account suffixes (.01, .10, .20, .80, etc.).
 * Example: "007C534475.10" -> "007C534475", "007C000754.01" -> "007C000754".
 */
export function extractBaseAccountNumber(raw: string): string {
  const cleaned = normalizeAccountNumber(raw);
  const custodyMatch = cleaned.match(/^([0-9]{3}[A-Z][0-9A-Z]{5,10})\.[0-9]{1,3}$/);
  if (custodyMatch) {
    return custodyMatch[1];
  }
  return cleaned;
}

export function buildClientDocumentId(accountNumber: string): string {
  const normalized = normalizeAccountNumber(accountNumber)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const id = `client-${normalized || Date.now()}`;
  return id.slice(0, 128);
}

function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function parseFlexibleNumber(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/(?:vnd|vnđ|đ|₫|%)$/i, '')
    .replace(/\s+/g, '');
  if (!cleaned) return NaN;

  const sign = cleaned.startsWith('-') ? -1 : 1;
  const unsigned = cleaned.replace(/^[+-]/, '');
  if (!unsigned) return NaN;

  // Handle Vietnamese/English thousands separators like "15,000", "500,000,000", or "15.000"
  if (/^\d{1,3}([.,]\d{3})+$/.test(unsigned)) {
    return sign * Number(unsigned.replace(/[.,]/g, ''));
  }

  // Handle both '.' and ',' present (last separator is the decimal point)
  if (unsigned.includes('.') && unsigned.includes(',')) {
    const lastDot = unsigned.lastIndexOf('.');
    const lastComma = unsigned.lastIndexOf(',');
    if (lastComma > lastDot) {
      const num = Number(unsigned.replace(/\./g, '').replace(',', '.'));
      return Number.isFinite(num) ? sign * num : NaN;
    }
    const num = Number(unsigned.replace(/,/g, ''));
    return Number.isFinite(num) ? sign * num : NaN;
  }

  // Handle decimal comma like "95,5" or "52,5"
  const normalized =
    unsigned.includes(',') && !unsigned.includes('.')
      ? unsigned.replace(',', '.')
      : unsigned.replace(/,/g, '');

  const num = Number(normalized);
  return Number.isFinite(num) ? sign * num : NaN;
}

function roundMoney(value: number): number {
  return Math.round(value);
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function marginLoanSignature(loan: ClientMarginLoan): string {
  return [
    loan.loanType.trim().toLowerCase(),
    loan.disbursementDate.trim(),
    loan.maturityDate.trim(),
    loan.originalDebt,
    loan.currentDebt,
    loan.daysRemaining ?? '',
    loan.currentDueInterest,
    loan.estimatedDueInterest,
    loan.currentMarginRatio ?? '',
    loan.renewalCount,
  ].join('|');
}

function mergeMarginLoansList(loans: ClientMarginLoan[]): ClientMarginLoan[] {
  const seen = new Set<string>();
  const merged: ClientMarginLoan[] = [];
  for (const loan of loans) {
    const sig = marginLoanSignature(loan);
    if (seen.has(sig)) continue;
    seen.add(sig);
    merged.push(loan);
    if (merged.length >= 50) break;
  }
  return merged;
}

function areMarginLoansEqual(
  a: ClientMarginLoan[] | undefined,
  b: ClientMarginLoan[] | undefined
): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    if (marginLoanSignature(listA[i]) !== marginLoanSignature(listB[i])) {
      return false;
    }
  }
  return true;
}

const MS_PER_DAY = 86_400_000;

/**
 * Returns the YYYY-MM-DD calendar key for a given Date in Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7).
 */
export function getVietnamDayKey(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getVietnamDayUtcMs(date: Date = new Date()): number {
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate()
  );
}

/**
 * Parses common Vietnamese brokerage & ISO date strings into UTC midnight milliseconds.
 * Supports: dd/MM/yyyy, d/M/yyyy, dd-MM-yyyy, dd.MM.yyyy, dd/MM/yy, yyyy-MM-dd, yyyy/MM/dd, and ISO timestamps.
 */
export function parseVietnameseDateToDayUtcMs(raw: string): number | null {
  const text = (raw ?? '').trim();
  if (!text) return null;

  // ISO / yyyy-MM-dd or yyyy/MM/dd (optionally followed by T...)
  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const utc = Date.UTC(year, month - 1, day);
      const verify = new Date(utc);
      if (
        verify.getUTCFullYear() === year &&
        verify.getUTCMonth() === month - 1 &&
        verify.getUTCDate() === day
      ) {
        return utc;
      }
    }
  }

  // Vietnamese dd/MM/yyyy, dd-MM-yyyy, dd.MM.yyyy, dd/MM/yy
  const vnMatch = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (vnMatch) {
    const day = Number(vnMatch[1]);
    const month = Number(vnMatch[2]);
    let year = Number(vnMatch[3]);
    if (year < 100) {
      year += year >= 70 ? 1900 : 2000;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const utc = Date.UTC(year, month - 1, day);
      const verify = new Date(utc);
      if (
        verify.getUTCFullYear() === year &&
        verify.getUTCMonth() === month - 1 &&
        verify.getUTCDate() === day
      ) {
        return utc;
      }
    }
  }

  return null;
}

/**
 * Computes real-time days remaining until a Margin loan's maturity date (in Vietnam timezone).
 * - If `maturityDate` is parseable, returns exact calendar-day difference (maturityDate - todayVN),
 *   so e.g. 4 days today automatically becomes 3 days tomorrow.
 * - Otherwise, if `loan.daysRemaining` and `referenceImportedAt` exist, decrements by elapsed
 *   calendar days since import.
 * - Falls back to static `loan.daysRemaining` if neither date is available.
 */
export function getEffectiveLoanDaysRemaining(
  loan: Pick<ClientMarginLoan, 'maturityDate' | 'daysRemaining'>,
  referenceImportedAt?: string,
  now: Date = new Date()
): number | null {
  const todayUtcMs = getVietnamDayUtcMs(now);

  const maturityUtcMs = parseVietnameseDateToDayUtcMs(loan.maturityDate);
  if (maturityUtcMs !== null) {
    return Math.round((maturityUtcMs - todayUtcMs) / MS_PER_DAY);
  }

  if (typeof loan.daysRemaining === 'number' && Number.isFinite(loan.daysRemaining)) {
    const baseDays = Math.round(loan.daysRemaining);
    if (referenceImportedAt) {
      const parsedImport = new Date(referenceImportedAt);
      if (!Number.isNaN(parsedImport.getTime())) {
        const importDayUtcMs = getVietnamDayUtcMs(parsedImport);
        const elapsedDays = Math.round((todayUtcMs - importDayUtcMs) / MS_PER_DAY);
        if (elapsedDays > 0) {
          return baseDays - elapsedDays;
        }
      }
    }
    return baseDays;
  }

  return null;
}

export function formatMaturityCountdownLabel(daysRemaining: number): string {
  if (daysRemaining < 0) {
    return `Quá hạn ${Math.abs(daysRemaining)} ngày`;
  }
  if (daysRemaining === 0) {
    return 'Đáo hạn hôm nay';
  }
  return `Còn ${daysRemaining} ngày`;
}

export function summarizeClientMarginLoans(
  client: Pick<ClientPortfolio, 'marginLoans'> & { lastImportedAt?: string },
  now: Date = new Date()
): ClientMarginSummary {
  const loans = Array.isArray(client.marginLoans) ? client.marginLoans : [];
  let totalOriginalDebt = 0;
  let totalCurrentDebt = 0;
  let totalCurrentInterest = 0;
  let totalEstimatedInterest = 0;
  let minDaysRemaining: number | null = null;
  let lowestMarginRatio: number | null = null;
  let hasMaturingSoon = false;
  let hasOverdue = false;

  for (const loan of loans) {
    const orig = Number.isFinite(loan.originalDebt) ? Math.max(0, loan.originalDebt) : 0;
    const curr = Number.isFinite(loan.currentDebt) ? Math.max(0, loan.currentDebt) : 0;
    const currInt = Number.isFinite(loan.currentDueInterest)
      ? Math.max(0, loan.currentDueInterest)
      : 0;
    const estInt = Number.isFinite(loan.estimatedDueInterest)
      ? Math.max(0, loan.estimatedDueInterest)
      : 0;

    totalOriginalDebt += orig;
    totalCurrentDebt += curr;
    totalCurrentInterest += currInt;
    totalEstimatedInterest += estInt;

    const effectiveDays = getEffectiveLoanDaysRemaining(
      loan,
      client.lastImportedAt,
      now
    );
    if (effectiveDays !== null) {
      if (minDaysRemaining === null || effectiveDays < minDaysRemaining) {
        minDaysRemaining = effectiveDays;
      }
      if (curr > 0 || orig > 0) {
        if (effectiveDays < 0) hasOverdue = true;
        if (effectiveDays <= 7) hasMaturingSoon = true;
      }
    }

    if (
      typeof loan.currentMarginRatio === 'number' &&
      Number.isFinite(loan.currentMarginRatio) &&
      loan.currentMarginRatio !== 0
    ) {
      if (lowestMarginRatio === null || loan.currentMarginRatio < lowestMarginRatio) {
        lowestMarginRatio = loan.currentMarginRatio;
      }
    }
  }

  return {
    loanCount: loans.length,
    totalOriginalDebt,
    totalCurrentDebt,
    totalCurrentInterest,
    totalEstimatedInterest,
    minDaysRemaining,
    lowestMarginRatio,
    hasMaturingSoon,
    hasOverdue,
  };
}

export function formatVndCompact(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '0 đ';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    const val = Math.round((abs / 1_000_000_000) * 100) / 100;
    return `${sign}${val.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`;
  }
  if (abs >= 1_000_000) {
    const val = Math.round((abs / 1_000_000) * 10) / 10;
    return `${sign}${val.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`;
  }
  return `${sign}${Math.round(abs).toLocaleString('vi-VN')} đ`;
}

export function formatVndFull(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '0 ₫';
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
}

export function formatVndReadable(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '0 ₫';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    const val = Math.round((abs / 1_000_000_000) * 100) / 100;
    return `${sign}${val.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ ₫`;
  }
  if (abs >= 1_000_000) {
    const val = Math.round((abs / 1_000_000) * 10) / 10;
    return `${sign}${val.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} triệu ₫`;
  }
  return `${sign}${Math.round(abs).toLocaleString('vi-VN')} ₫`;
}

export function formatCashMillion(million: number): string {
  if (!Number.isFinite(million) || million <= 0) return '0 ₫';
  if (million >= 1000) {
    const ty = Math.round((million / 1000) * 100) / 100;
    return `${ty.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ ₫`;
  }
  return `${million.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} triệu ₫`;
}

export function formatPercentVi(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;
}

export function normalizePhoneVi(phone: string): string {
  const trimmed = (phone ?? '').trim();
  if (!trimmed) return '';
  const withoutZaloPrefix = trimmed.replace(/^(?:https?:\/\/)?(?:www\.)?zalo\.me\//i, '');
  const segments = withoutZaloPrefix.split(/[/,;]+/);
  const candidate =
    segments.find((part) => part.replace(/\D/g, '').length >= 8) ?? withoutZaloPrefix;
  const digits = candidate.replace(/\D/g, '');
  if (!digits) return '';

  // Excel often strips leading '0' from 10-digit Vietnamese mobile numbers (e.g. 919889334 -> 0919889334)
  if (digits.length === 9 && !digits.startsWith('0')) {
    return `0${digits}`;
  }
  if (digits.length === 10 && digits.startsWith('0')) {
    return digits;
  }
  if (digits.length === 11 && digits.startsWith('84')) {
    return `0${digits.slice(2)}`;
  }
  if (digits.length === 12 && digits.startsWith('840')) {
    return `0${digits.slice(3)}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits;
  }
  if (digits.length < 8) {
    return '';
  }
  return digits;
}

export function buildZaloUrl(phone: string): string | null {
  const normalized = normalizePhoneVi(phone);
  if (!normalized) return null;
  return `https://zalo.me/${normalized}`;
}

export function formatPhoneVi(phone: string): string {
  const trimmed = (phone ?? '').trim();
  if (!trimmed) return '';
  const normalized = normalizePhoneVi(trimmed);
  if (normalized.length === 10 && normalized.startsWith('0')) {
    return `${normalized.slice(0, 4)} ${normalized.slice(4, 7)} ${normalized.slice(7)}`;
  }
  return trimmed;
}

export function computeLoanRepaymentPct(
  originalDebt: number,
  currentDebt: number
): number | null {
  if (!Number.isFinite(originalDebt) || originalDebt <= 0) return null;
  if (!Number.isFinite(currentDebt) || currentDebt < 0) return null;
  const paid = Math.max(0, originalDebt - currentDebt);
  return Math.min(100, Math.round((paid / originalDebt) * 1000) / 10);
}

/**
 * Strips duplicate leading numbering from brokerage loan types (e.g. "1.Margin" -> "Margin")
 * before prefixing with a clean sequential index ("1. Margin").
 */
export function formatLoanTypeLabel(loanType: string, index: number): string {
  let cleaned = (loanType ?? '').trim();
  while (/^\d+\s*[.):\-]\s*/.test(cleaned)) {
    cleaned = cleaned.replace(/^\d+\s*[.):\-]\s*/, '').trim();
  }
  return `${index + 1}. ${cleaned || 'Vay ký quỹ'}`;
}

export type MaturityUrgency = 'danger' | 'warning' | 'normal';

/**
 * Classifies remaining days until Margin maturity:
 * - danger: <= 7 days (including overdue < 0) -> red badge
 * - warning: 8..30 days -> orange/amber badge
 * - normal: > 30 days -> neutral slate badge
 */
export function getMaturityUrgency(
  daysRemaining: number | null | undefined
): MaturityUrgency | null {
  if (typeof daysRemaining !== 'number' || !Number.isFinite(daysRemaining)) {
    return null;
  }
  if (daysRemaining <= 7) return 'danger';
  if (daysRemaining <= 30) return 'warning';
  return 'normal';
}

export function getClientTierAvatarClass(tier: ClientTier): string {
  if (tier === 'VIP') {
    return 'bg-amber-100 text-amber-800 border-amber-300/90';
  }
  if (tier === 'MARGIN') {
    return 'bg-blue-100 text-[#005A9C] border-blue-300/90';
  }
  return 'bg-slate-100 text-slate-700 border-slate-300/80';
}

function mergeHoldingsList(holdings: ClientHolding[]): ClientHolding[] {
  const map = new Map<string, ClientHolding>();
  for (const h of holdings) {
    const ticker = h.ticker.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,12}$/.test(ticker)) continue;
    const qty = Math.round(Number(h.quantity));
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const existing = map.get(ticker);
    if (existing) {
      const totalQty = existing.quantity + qty;
      let nextAvgCost = existing.avgCost;
      if (
        typeof existing.avgCost === 'number' &&
        typeof h.avgCost === 'number' &&
        existing.avgCost > 0 &&
        h.avgCost > 0
      ) {
        nextAvgCost =
          Math.round(
            ((existing.avgCost * existing.quantity + h.avgCost * qty) / totalQty) * 100
          ) / 100;
      } else if (typeof h.avgCost === 'number' && h.avgCost > 0) {
        nextAvgCost = Math.round(h.avgCost * 100) / 100;
      }
      map.set(ticker, {
        ticker,
        quantity: totalQty,
        ...(typeof nextAvgCost === 'number' && nextAvgCost > 0
          ? { avgCost: nextAvgCost }
          : {}),
      });
    } else {
      map.set(ticker, {
        ticker,
        quantity: qty,
        ...(typeof h.avgCost === 'number' && Number.isFinite(h.avgCost) && h.avgCost > 0
          ? { avgCost: Math.round(h.avgCost * 100) / 100 }
          : {}),
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => {
      if (b.quantity !== a.quantity) return b.quantity - a.quantity;
      return a.ticker.localeCompare(b.ticker);
    })
    .slice(0, 100);
}

/**
 * Parses brokerage holding strings such as:
 * - "DGC: 1000; IJC: 15000; MSN: 10000; SAB: 1000"
 * - "CTG: 4; DIC: 1,212; HAG: 6"
 * - "DGC: 1000 @ 95.5; STB: 2000 (34.2)"
 */
export function parseHoldingsString(raw: string): ClientHolding[] {
  if (!raw || typeof raw !== 'string') return [];

  // Split by semicolon, newline, pipe, or comma followed by a ticker token
  const tokens = raw
    .split(/[;\n|]+|,(?=\s*[A-Za-z0-9]{2,12}\s*[:=\-])/)
    .map((t) => t.trim())
    .filter(Boolean);

  const parsed: ClientHolding[] = [];

  for (const token of tokens) {
    // Match: TICKER [:|-|=|space] QUANTITY [optional @avgCost or (avgCost)]
    const match = token.match(
      /^([A-Za-z0-9]{2,12})\s*(?:[:=\-]|\s+)\s*([0-9][0-9.,]*)(?:\s*(?:@|\()\s*([0-9][0-9.,]*)\s*\)?)?$/
    );
    if (!match) continue;

    const ticker = match[1].toUpperCase();
    const quantity = Math.round(parseFlexibleNumber(match[2]));
    const avgCost = match[3] ? parseFlexibleNumber(match[3]) : undefined;

    if (!Number.isFinite(quantity) || quantity <= 0) continue;

    parsed.push({
      ticker,
      quantity,
      ...(typeof avgCost === 'number' && Number.isFinite(avgCost) && avgCost > 0
        ? { avgCost: Math.round(avgCost * 100) / 100 }
        : {}),
    });
  }

  return mergeHoldingsList(parsed);
}

export function formatHoldingsString(holdings: ClientHolding[]): string {
  return holdings
    .map((h) =>
      typeof h.avgCost === 'number' && h.avgCost > 0
        ? `${h.ticker}: ${h.quantity} @ ${h.avgCost}`
        : `${h.ticker}: ${h.quantity}`
    )
    .join('; ');
}

function parseTierValue(raw: string | undefined): ClientTier | undefined {
  if (!raw) return undefined;
  const norm = stripVietnameseDiacritics(raw);
  if (!norm) return undefined;
  if (norm.includes('vip') || norm.includes('uu tien')) return 'VIP';
  if (norm.includes('margin') || norm.includes('ky quy')) return 'MARGIN';
  if (norm.includes('tiem nang') || norm.includes('potential')) return 'POTENTIAL';
  if (norm.includes('thuong') || norm.includes('tieu chuan') || norm.includes('standard')) {
    return 'STANDARD';
  }
  return undefined;
}

function countUnquotedChar(line: string, target: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === target && !inQuotes) {
      count++;
    }
  }
  return count;
}

function cleanCellText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cleanCellText(current));
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(cleanCellText(current));
  return cells;
}

/**
 * Parses clipboard-pasted TSV (from Excel/Google Sheets) or CSV text into a 2D cell matrix.
 * Resilient against VBSE CSV exports that embed stray tab characters inside header labels.
 */
export function parsePastedTextToMatrix(text: string): string[][] {
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length === 0) return [];

  const t0 = countUnquotedChar(lines[0], '\t');
  const c0 = countUnquotedChar(lines[0], ',');
  let delimiter: '\t' | ',' = '\t';

  if (lines.length >= 2) {
    const t1 = countUnquotedChar(lines[1], '\t');
    const c1 = countUnquotedChar(lines[1], ',');
    if (t0 >= 1 && t1 >= 1 && !(c0 > t0 && c1 > t1 * 2)) {
      delimiter = '\t';
    } else if (c0 >= 1 && c1 >= 1) {
      delimiter = ',';
    } else {
      delimiter = t0 > 0 ? '\t' : c0 > 0 ? ',' : '\t';
    }
  } else {
    delimiter = t0 >= 1 && t0 >= c0 ? '\t' : c0 >= 1 ? ',' : '\t';
  }

  if (delimiter === '\t') {
    return lines.map((line) => line.split('\t').map((cell) => cleanCellText(cell)));
  }

  return lines.map((line) => parseCsvLine(line, delimiter));
}

function isLikelyFreshHeaderLine(line: string): boolean {
  const cCount = countUnquotedChar(line, ',');
  const tCount = countUnquotedChar(line, '\t');
  const cells =
    cCount > tCount ? parseCsvLine(line, ',') : line.split('\t').map((c) => cleanCellText(c));
  if (cells.length < 3) return false;

  // Data rows contain custody account numbers like 007C000754 or 007C000754.10
  const hasCustodyDataCell = cells.some((c) => /^[0-9]{3}[A-Z][0-9]{5,10}(?:\.[0-9]{1,3})?$/i.test(c));
  if (hasCustodyDataCell) return false;

  const normCells = cells.map(stripVietnameseDiacritics);
  const hasAccHeader = normCells.some((h) =>
    /^(so\s*tai\s*khoan|tai\s*khoan|tieu\s*khoan|stk|account)$/.test(h)
  );
  const hasCompanionHeader = normCells.some((h) =>
    /^(ho\s*ten|ten\s*kh|khach\s*hang|ma\s*ck|tong\s*tai\s*san\s*margin|ngay\s*vay|so\s*luong\s*co\s*phieu|co\s*phieu\s*dang\s*nam)$/.test(
      h
    )
  );
  return hasAccHeader && hasCompanionHeader;
}

/**
 * Splits a multi-report clipboard paste (e.g. pasting VBSE Report 3 + Report 4 back-to-back)
 * into separate single-table strings.
 */
export function splitMultiTablePastedText(text: string): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length === 0) return [];

  const blocks: string[][] = [];
  let current: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (current.length >= 2 && isLikelyFreshHeaderLine(line)) {
      blocks.push(current);
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) {
    blocks.push(current);
  }
  return blocks.map((b) => b.join('\n'));
}

export type DetectedImportReportKind =
  | 'VBSE_CUSTOMER_PROFILE'
  | 'VBSE_STOCK_HOLDINGS'
  | 'VBSE_MARGIN_STATUS'
  | 'VBSE_MARGIN_LOANS'
  | 'VBSE_MARGIN_CATALOG'
  | 'CUSTOM_COMPACT'
  | 'CUSTOM_EXTENDED'
  | 'CUSTOM_LONG';

export const IMPORT_REPORT_KIND_LABELS: Record<DetectedImportReportKind, string> = {
  VBSE_CUSTOMER_PROFILE: '1. Hồ sơ khách hàng VBSE',
  VBSE_STOCK_HOLDINGS: '2. Danh mục CK tiểu khoản VBSE',
  VBSE_MARGIN_STATUS: '3. Trạng thái & Tỷ lệ TK Margin VBSE',
  VBSE_MARGIN_LOANS: '4. Chi tiết món vay Margin VBSE',
  VBSE_MARGIN_CATALOG: '5. Danh mục ký quỹ & Room',
  CUSTOM_COMPACT: 'Bảng 3 cột gọn (Tên · STK · Cổ phiếu)',
  CUSTOM_EXTENDED: 'Bảng tổng hợp KH & Margin',
  CUSTOM_LONG: 'Bảng dài 1 mã/dòng',
};

export interface ImportSourceInput {
  id: string;
  name: string;
  matrix: unknown[][];
}

export interface ImportSourceReportBadge {
  id: string;
  name: string;
  kind: DetectedImportReportKind;
  kindLabel: string;
  rawRowCount: number;
  accountCount: number;
  warnings: string[];
}

export interface VbseFourReportChecklist {
  customerProfile: boolean;
  stockHoldings: boolean;
  marginStatus: boolean;
  marginLoans: boolean;
  marginCatalog?: boolean;
}

export interface ParseMatrixResult {
  rows: ParsedClientImportRow[];
  warnings: string[];
  detectedFormat: 'COMPACT' | 'EXTENDED' | 'LONG';
  detectedGroups: {
    profile: boolean;
    holdings: boolean;
    marginLoans: boolean;
  };
  oddLotCount: number;
  sourceBadges?: ImportSourceReportBadge[];
  vbseChecklist?: VbseFourReportChecklist;
  marginSubAccountPatches?: ParsedMarginSubAccountPatch[];
  marginCatalogItems?: MarginCatalogItem[];
}

export function cleanVbseDate(raw: string): string {
  const text = cleanCellText(raw);
  if (!text) return '';
  if (/^(9999|1900)[/.-]/.test(text) || /[/.-](9999|1900)$/.test(text)) {
    return '';
  }

  const ymd = text.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (year >= 1905 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
    }
  }

  const dmy = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (year >= 1905 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
    }
  }

  return text.slice(0, 32);
}

export function cleanVbseEmail(raw: string): string {
  const text = cleanCellText(raw);
  if (!text || !text.includes('@')) return '';
  const lower = text.toLowerCase();
  if (
    lower.startsWith('khongcoemail@') ||
    lower.startsWith('noemail@') ||
    lower.startsWith('none@') ||
    lower === 'n/a'
  ) {
    return '';
  }
  return text.slice(0, 160);
}

export function cleanVbsePhone(raw: string): string {
  const text = cleanCellText(raw);
  if (!text) return '';

  const tokens = text
    .split(/[;,/|\s:]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    const norm = normalizePhoneVi(token);
    if (/^0[35789]\d{8}$/.test(norm)) {
      return norm;
    }
  }

  for (const token of tokens) {
    const norm = normalizePhoneVi(token);
    if (norm.length >= 9 && norm.length <= 11) {
      return norm;
    }
  }

  return normalizePhoneVi(text).slice(0, 40);
}

export function cleanVbseGender(rawGender: string, rawEntityType?: string): string {
  const entityNorm = stripVietnameseDiacritics(rawEntityType ?? '');
  if (entityNorm.startsWith('2:') || entityNorm.includes('to chuc')) {
    return 'Tổ chức';
  }
  const stripped = cleanCellText(rawGender).replace(/^\d+\s*:\s*/, '').trim();
  const norm = stripVietnameseDiacritics(stripped);
  if (!norm || norm === 'khac' || norm === '0') return '';
  if (norm === 'nam' || norm === 'male') return 'Nam';
  if (norm === 'nu' || norm === 'female') return 'Nữ';
  return stripped.slice(0, 20);
}

export function cleanVbseAccountStatus(
  rawStatus: string,
  rawVsdStatus?: string,
  rawDossierStatus?: string
): {
  label: string;
  rank: number;
  isClosedOrRejected: boolean;
  isDormant: boolean;
} {
  const vsdNorm = stripVietnameseDiacritics(rawVsdStatus ?? '');
  if (vsdNorm.startsWith('4:') || vsdNorm.includes('tu choi')) {
    return { label: 'Từ chối VSD', rank: 1, isClosedOrRejected: true, isDormant: false };
  }

  const stripped = cleanCellText(rawStatus).replace(/^-?\d+\s*:\s*/, '').trim();
  const norm = stripVietnameseDiacritics(stripped);

  if (norm === 'close' || norm === 'closed' || norm.includes('da dong')) {
    return { label: 'Đã đóng', rank: 2, isClosedOrRejected: true, isDormant: false };
  }
  if (norm === 'sleeping' || norm.includes('ngu dong')) {
    return { label: 'Ngủ đông', rank: 3, isClosedOrRejected: false, isDormant: true };
  }
  if (norm === 'new' || norm.includes('mo moi')) {
    return { label: 'Mở mới', rank: 4, isClosedOrRejected: false, isDormant: false };
  }
  if (
    norm === 'active' ||
    norm === 'reactive' ||
    norm.includes('dang hoat dong') ||
    norm.includes('hoat dong')
  ) {
    return { label: 'Đang hoạt động', rank: 5, isClosedOrRejected: false, isDormant: false };
  }

  const dossierNorm = stripVietnameseDiacritics(rawDossierStatus ?? '');
  if (dossierNorm.includes('tk rong') && !stripped) {
    return { label: 'TK rỗng', rank: 2, isClosedOrRejected: true, isDormant: true };
  }

  return {
    label: stripped.slice(0, 40),
    rank: stripped ? 4 : 0,
    isClosedOrRejected: false,
    isDormant: false,
  };
}

function parseVbseFeeGroupTier(rawFeeGroup: string | undefined): ClientTier | undefined {
  if (!rawFeeGroup) return undefined;
  const norm = stripVietnameseDiacritics(rawFeeGroup).replace(/\s+/g, '_');
  if (
    norm.includes('kim_cuong') ||
    norm.includes('bach_kim') ||
    norm.includes('vbse_vang') ||
    norm === 'vang' ||
    norm.includes('vip')
  ) {
    return 'VIP';
  }
  return parseTierValue(rawFeeGroup);
}

function findBestHeaderRowIndex(cleanMatrix: string[][]): number {
  const limit = Math.min(15, cleanMatrix.length);
  let bestIdx = 0;
  let bestScore = 0;

  for (let i = 0; i < limit; i++) {
    const row = cleanMatrix[i];
    if (row.some((c) => /^[0-9]{3}[A-Z][0-9]{5,10}(?:\.[0-9]{1,3})?$/i.test(c))) {
      continue;
    }
    const normCells = row.map(stripVietnameseDiacritics);
    let score = 0;
    for (const h of normCells) {
      if (/^(so\s*tai\s*khoan|tai\s*khoan|tieu\s*khoan|stk|account)$/.test(h)) score += 3;
      else if (/^(ho\s*ten|ten\s*kh|khach\s*hang|ten|name)$/.test(h)) score += 2;
      else if (
        /^(ma|ma\s*ck|ma\s*cp|ma\s*chung\s*khoan|so\s*du\s*hien\s*tai|tong\s*tai\s*san\s*margin|tai\s*san\s*thuc\s*margin|ngay\s*vay|con\s*no|trang\s*thai\s*ho\s*so|so\s*luong\s*co\s*phieu|co\s*phieu\s*dang\s*nam|du\s*no\s*hien\s*tai|gia\s*chan|gia\s*toi\s*da|ty\s*le\s*ky\s*quy|ty\s*le\s*vay|ty\s*le\s*cho\s*vay|room|room\s*con\s*lai)$/.test(
          h
        )
      ) {
        score += 3;
      }
    }
    if (i === 0 && score >= 2) {
      return 0;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestScore >= 3 ? bestIdx : 0;
}

function classifyHeaderKind(
  headerCells: string[]
):
  | 'VBSE_CUSTOMER_PROFILE'
  | 'VBSE_STOCK_HOLDINGS'
  | 'VBSE_MARGIN_STATUS'
  | 'VBSE_MARGIN_LOANS'
  | 'VBSE_MARGIN_CATALOG'
  | null {
  const has = (patterns: RegExp[]) =>
    headerCells.some((h) => patterns.some((p) => p.test(h)));

  if (
    has([
      /tong\s*tai\s*san\s*margin/,
      /tai\s*san\s*thuc\s*margin/,
      /gtck\s*margin/,
      /tong\s*no\s*\+\s*lai/,
      /muc\s*canh\s*bao/,
    ])
  ) {
    return 'VBSE_MARGIN_STATUS';
  }

  if (
    has([/^ngay\s*vay$/, /loai\s*giai\s*ngan/, /lai\s*den\s*ngay\s*hien\s*tai/]) &&
    has([/^con\s*no$/, /^tong\s*no$/, /du\s*no/])
  ) {
    return 'VBSE_MARGIN_LOANS';
  }

  if (
    has([/^ma$/, /^ma\s*ck$/, /^ma\s*cp$/, /^ma\s*chung\s*khoan$/]) &&
    has([
      /room/,
      /gia\s*chan/,
      /gia\s*toi\s*da/,
      /ty\s*le\s*(cho\s*)?vay/,
      /ty\s*le\s*ky\s*quy/,
      /gia\s*dinh\s*gia/,
    ]) &&
    !has([
      /tieu\s*khoan/,
      /so\s*tai\s*khoan/,
      /^tai\s*khoan$/,
      /so\s*du\s*hien\s*tai/,
      /^ngay\s*vay$/,
    ])
  ) {
    return 'VBSE_MARGIN_CATALOG';
  }

  if (
    has([/^ma\s*ck$/, /^ma\s*cp$/, /^ma\s*chung\s*khoan$/]) &&
    has([
      /so\s*du\s*hien\s*tai/,
      /^dau\s*ngay$/,
      /ps\s*tang/,
      /ps\s*giam/,
      /co\s*the\s*ban/,
      /tong\s*cho\s*ve/,
      /quyen\s*cho\s*ve/,
    ])
  ) {
    return 'VBSE_STOCK_HOLDINGS';
  }

  if (
    has([
      /trang\s*thai\s*ho\s*so/,
      /loai\s*giay\s*dksh/,
      /^so\s*dksh$/,
      /nhom\s*phi\s*gd/,
      /trang\s*thai\s*vsd/,
    ])
  ) {
    return 'VBSE_CUSTOMER_PROFILE';
  }

  return null;
}

export function toIsoDateString(raw: string): string {
  const ms = parseVietnameseDateToDayUtcMs(raw);
  if (ms === null) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

function parseRatioDecimal01(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = parseFlexibleNumber(trimmed);
  if (!Number.isFinite(n) || n < 0) return undefined;
  const dec = trimmed.endsWith('%') || n > 1.5 ? n / 100 : n;
  return Math.round(Math.min(1, Math.max(0, dec)) * 10000) / 10000;
}

function parseCatalogPriceVnd(raw: string | undefined): number | null {
  if (!raw || !raw.trim()) return null;
  const n = parseFlexibleNumber(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1000 ? Math.round(n * 1000) : Math.round(n);
}

interface MarginSubAccountSnapshot {
  totalAssets: number;
  netEquity: number;
  cashVnd: number;
  totalDebtWithInterest: number;
  netDebt: number;
  ratioPct?: number;
  warningLevel: string;
  isCallMargin: boolean;
  addCashReq: number;
  sellStockReq: number;
}

interface MergedVbseAccountAcc {
  accountNumber: string;
  fullName: string;
  hasRealName: boolean;
  phone?: string;
  gender?: string;
  birthDate?: string;
  email?: string;
  address?: string;
  openedDate?: string;
  accountStatus?: string;
  statusRank: number;
  isClosedOrRejected: boolean;
  isDormant: boolean;
  tier?: ClientTier;
  notes?: string;
  customCashMillion?: number;
  seenInHoldingsReport: boolean;
  subHoldingsMap: Map<string, number>;
  customHoldings: ClientHolding[];
  hasCustomHoldingsColumn: boolean;
  marginStatusBySubAcc: Map<string, MarginSubAccountSnapshot>;
  seenInLoansReport: boolean;
  loansByKey: Map<string, ClientMarginLoan>;
  hasCustomLoansColumn: boolean;
  sourceRowIndex: number;
}

function parseCustomTableMatrix(cleanMatrix: string[][]): ParseMatrixResult {
  const warnings: string[] = [];
  const headerIdx = findBestHeaderRowIndex(cleanMatrix);
  const headerCells = cleanMatrix[headerIdx].map(stripVietnameseDiacritics);
  const findCol = (patterns: RegExp[], exclude?: RegExp): number =>
    headerCells.findIndex(
      (h) => patterns.some((p) => p.test(h)) && (!exclude || !exclude.test(h))
    );

  let nameCol = findCol([/ho\s*ten/, /ten\s*kh/, /khach\s*hang/, /^ten$/, /^name$/]);
  let accountCol = findCol([
    /so\s*tai\s*khoan/,
    /tieu\s*khoan/,
    /tai\s*khoan/,
    /^stk$/,
    /account/,
  ]);
  let holdingsCol = findCol([
    /so\s*luong\s*co\s*phieu/,
    /co\s*phieu\s*dang\s*nam/,
    /danh\s*muc/,
    /holdings/,
    /^co\s*phieu$/,
  ]);
  const tickerCol = findCol([
    /^ma\s*ck$/,
    /^ma\s*cp$/,
    /^ma\s*co\s*phieu$/,
    /^ma$/,
    /^ticker$/,
    /^symbol$/,
  ]);
  const qtyCol = findCol([
    /so\s*du\s*hien\s*tai/,
    /^so\s*luong$/,
    /^kl$/,
    /khoi\s*luong/,
    /^sl$/,
    /^qty$/,
    /^quantity$/,
  ]);
  const avgCostCol = findCol([/gia\s*von/, /gia\s*tb/, /cost/]);

  const phoneCol = findCol([
    /^sdt$/,
    /dien\s*thoai/,
    /di\s*dong/,
    /mobile/,
    /zalo/,
    /phone/,
    /lien\s*he/,
  ]);
  const genderCol = findCol([/gioi\s*tinh/, /^gender$/, /^sex$/]);
  const birthDateCol = findCol([/ngay\s*sinh/, /nam\s*sinh/, /^dob$/, /birth/]);
  const emailCol = findCol([/^email$/, /e-?mail/, /thu\s*dien\s*tu/]);
  const addressCol = findCol([/dia\s*chi/, /address/]);
  const openedDateCol = findCol([/ngay\s*mo/, /open.*date/]);
  const accountStatusCol = findCol(
    [/^trang\s*thai$/, /trang\s*thai\s*(tk|tai\s*khoan)/, /account\s*status/, /^status$/],
    /cham\s*soc/
  );
  const tierCol = findCol([/nhom/, /hang/, /phan\s*loai/, /tier/]);
  const cashCol = findCol([/tien\s*mat/, /suc\s*mua/, /cash/]);
  const noteCol = findCol([/ghi\s*chu/, /note/]);

  const loanTypeCol = findCol([/loai\s*hinh\s*vay/, /loai\s*vay/, /loai\s*giai\s*ngan/, /loan\s*type/]);
  const disbursementDateCol = findCol([
    /ngay\s*giai\s*ngan/,
    /^ngay\s*vay$/,
    /giai\s*ngan/,
    /disbursement/,
  ]);
  const maturityDateCol = findCol([/ngay\s*den\s*han/, /dao\s*han/, /maturity/]);
  const originalDebtCol = findCol([/du\s*no\s*goc/, /^tong\s*no$/, /original\s*debt/]);
  const currentDebtCol = findCol([
    /du\s*no\s*hien\s*tai/,
    /^du\s*no$/,
    /^con\s*no$/,
    /current\s*debt/,
  ]);
  const daysRemainingCol = findCol([
    /so\s*ngay\s*con\s*lai/,
    /ngay\s*con\s*lai/,
    /days\s*remaining/,
  ]);
  const currentDueInterestCol = findCol([
    /lai\s*den\s*(han|ngay)\s*hien\s*tai/,
    /lai\s*hien\s*tai/,
    /current.*interest/,
  ]);
  const estimatedDueInterestCol = findCol([
    /lai\s*den\s*han\s*du\s*kien/,
    /lai\s*du\s*kien/,
    /estimated.*interest/,
  ]);
  const currentMarginRatioCol = findCol([
    /ty\s*le\s*hien\s*tai/,
    /^tl\s*hien\s*tai$/,
    /ty\s*le\s*ky\s*quy/,
    /^rtt$/,
    /margin\s*ratio/,
  ]);
  const renewalCountCol = findCol([/so\s*lan\s*gia\s*han/, /gia\s*han/, /renewal/]);

  const hasProfileCols =
    phoneCol !== -1 ||
    genderCol !== -1 ||
    birthDateCol !== -1 ||
    emailCol !== -1 ||
    addressCol !== -1 ||
    openedDateCol !== -1 ||
    accountStatusCol !== -1;

  const hasCoreLoanCol =
    loanTypeCol !== -1 ||
    disbursementDateCol !== -1 ||
    maturityDateCol !== -1 ||
    originalDebtCol !== -1 ||
    currentDebtCol !== -1 ||
    currentDueInterestCol !== -1 ||
    estimatedDueInterestCol !== -1 ||
    currentMarginRatioCol !== -1 ||
    renewalCountCol !== -1;

  const hasMarginLoanColumns =
    hasCoreLoanCol || (!hasProfileCols && daysRemainingCol !== -1);

  const hasHeader =
    nameCol !== -1 ||
    accountCol !== -1 ||
    holdingsCol !== -1 ||
    (tickerCol !== -1 && qtyCol !== -1) ||
    hasProfileCols ||
    hasMarginLoanColumns;

  const isLongFormat = tickerCol !== -1 && qtyCol !== -1 && holdingsCol === -1;
  const hasExtendedCols =
    hasProfileCols ||
    hasMarginLoanColumns ||
    tierCol !== -1 ||
    cashCol !== -1 ||
    noteCol !== -1;

  if (!hasHeader) {
    nameCol = 0;
    accountCol = 1;
    holdingsCol = 2;
  } else {
    if (accountCol === -1 && nameCol === -1) {
      nameCol = 0;
      accountCol = 1;
    } else if (nameCol === -1) {
      nameCol = accountCol === 0 ? 1 : 0;
    } else if (accountCol === -1) {
      accountCol = nameCol === 0 ? 1 : 0;
    }
    if (!isLongFormat && holdingsCol === -1 && !hasProfileCols && !hasMarginLoanColumns) {
      holdingsCol = 2;
    }
  }

  const hasHoldingsColumn = isLongFormat || holdingsCol !== -1;
  const startIndex = hasHeader ? headerIdx + 1 : 0;
  const grouped = new Map<string, ParsedClientImportRow>();
  const seenCompactHoldingsByAcc = new Map<string, Set<string>>();

  for (let i = startIndex; i < cleanMatrix.length; i++) {
    const row = cleanMatrix[i];
    const lineNo = i + 1;
    const rawName = (row[nameCol] ?? '').trim();
    const rawAccount = (row[accountCol] ?? '').trim();

    if (!rawAccount && !rawName) continue;
    if (!rawAccount) {
      warnings.push(`Dòng ${lineNo}: Thiếu Số tài khoản cho "${rawName}".`);
      continue;
    }

    const accountNumber = normalizeAccountNumber(rawAccount);
    if (accountNumber.length < 2) {
      warnings.push(`Dòng ${lineNo}: Số tài khoản "${rawAccount}" không hợp lệ.`);
      continue;
    }

    let rowHoldings: ClientHolding[] = [];
    let shouldMergeHoldings = true;
    if (isLongFormat) {
      const ticker = (row[tickerCol] ?? '').trim().toUpperCase();
      const qty = Math.round(parseFlexibleNumber(row[qtyCol] ?? ''));
      const avgCost = avgCostCol !== -1 ? parseFlexibleNumber(row[avgCostCol] ?? '') : NaN;
      if (/^[A-Z0-9]{2,12}$/.test(ticker) && Number.isFinite(qty) && qty > 0) {
        rowHoldings = [
          {
            ticker,
            quantity: qty,
            ...(Number.isFinite(avgCost) && avgCost > 0
              ? { avgCost: round2(avgCost) }
              : {}),
          },
        ];
      } else if (ticker && (!Number.isFinite(qty) || qty < 0)) {
        warnings.push(
          `Dòng ${lineNo}: Không đọc được mã/số lượng "${ticker} / ${row[qtyCol] ?? ''}".`
        );
      }
    } else if (holdingsCol !== -1) {
      const rawHoldings = (row[holdingsCol] ?? '').trim();
      const normalizedRaw = rawHoldings.replace(/\s+/g, ' ').toUpperCase();
      let seenSet = seenCompactHoldingsByAcc.get(accountNumber);
      if (!seenSet) {
        seenSet = new Set<string>();
        seenCompactHoldingsByAcc.set(accountNumber, seenSet);
      }

      if (normalizedRaw && seenSet.has(normalizedRaw)) {
        shouldMergeHoldings = false;
      } else if (rawHoldings) {
        rowHoldings = parseHoldingsString(rawHoldings);
        if (rowHoldings.length === 0) {
          warnings.push(
            `Dòng ${lineNo} (${accountNumber}): Không nhận diện được chuỗi cổ phiếu "${rawHoldings}".`
          );
        } else {
          seenSet.add(normalizedRaw);
        }
      }
    }

    const phone = phoneCol !== -1 ? cleanVbsePhone(row[phoneCol] ?? '') || (row[phoneCol] ?? '').trim() : undefined;
    const gender = genderCol !== -1 ? (row[genderCol] ?? '').trim() : undefined;
    const birthDate = birthDateCol !== -1 ? cleanVbseDate(row[birthDateCol] ?? '') : undefined;
    const email = emailCol !== -1 ? cleanVbseEmail(row[emailCol] ?? '') : undefined;
    const address = addressCol !== -1 ? (row[addressCol] ?? '').trim() : undefined;
    const openedDate = openedDateCol !== -1 ? cleanVbseDate(row[openedDateCol] ?? '') : undefined;
    const accountStatus =
      accountStatusCol !== -1 ? (row[accountStatusCol] ?? '').trim() : undefined;
    const tier = tierCol !== -1 ? parseVbseFeeGroupTier(row[tierCol]) : undefined;
    const notes = noteCol !== -1 ? (row[noteCol] ?? '').trim() : undefined;
    const parsedCash = cashCol !== -1 ? parseFlexibleNumber(row[cashCol] ?? '') : NaN;
    const cashBalanceMillion =
      Number.isFinite(parsedCash) && parsedCash >= 0 ? round2(parsedCash) : undefined;

    const rowLoans: ClientMarginLoan[] = [];
    if (hasMarginLoanColumns) {
      const loanType = loanTypeCol !== -1 ? (row[loanTypeCol] ?? '').trim() : '';
      const disbursementDate =
        disbursementDateCol !== -1 ? cleanVbseDate(row[disbursementDateCol] ?? '') : '';
      const maturityDate =
        maturityDateCol !== -1 ? cleanVbseDate(row[maturityDateCol] ?? '') : '';
      const rawOriginalDebt =
        originalDebtCol !== -1 ? parseFlexibleNumber(row[originalDebtCol] ?? '') : NaN;
      const rawCurrentDebt =
        currentDebtCol !== -1 ? parseFlexibleNumber(row[currentDebtCol] ?? '') : NaN;
      const rawDaysRemaining =
        daysRemainingCol !== -1 ? parseFlexibleNumber(row[daysRemainingCol] ?? '') : NaN;
      const rawCurrentInterest =
        currentDueInterestCol !== -1
          ? parseFlexibleNumber(row[currentDueInterestCol] ?? '')
          : NaN;
      const rawEstimatedInterest =
        estimatedDueInterestCol !== -1
          ? parseFlexibleNumber(row[estimatedDueInterestCol] ?? '')
          : NaN;
      const rawMarginRatio =
        currentMarginRatioCol !== -1
          ? parseFlexibleNumber(row[currentMarginRatioCol] ?? '')
          : NaN;
      const rawRenewalCount =
        renewalCountCol !== -1 ? parseFlexibleNumber(row[renewalCountCol] ?? '') : NaN;

      const hasLoanPayload =
        Boolean(loanType) ||
        Boolean(disbursementDate) ||
        Boolean(maturityDate) ||
        (Number.isFinite(rawOriginalDebt) && rawOriginalDebt > 0) ||
        (Number.isFinite(rawCurrentDebt) && rawCurrentDebt > 0) ||
        (Number.isFinite(rawCurrentInterest) && rawCurrentInterest > 0) ||
        (Number.isFinite(rawEstimatedInterest) && rawEstimatedInterest > 0) ||
        (Number.isFinite(rawMarginRatio) && rawMarginRatio !== 0);

      if (hasLoanPayload) {
        rowLoans.push({
          loanType: loanType || 'Vay ký quỹ',
          disbursementDate,
          maturityDate,
          originalDebt:
            Number.isFinite(rawOriginalDebt) && rawOriginalDebt >= 0
              ? roundMoney(rawOriginalDebt)
              : 0,
          currentDebt:
            Number.isFinite(rawCurrentDebt) && rawCurrentDebt >= 0
              ? roundMoney(rawCurrentDebt)
              : 0,
          ...(Number.isFinite(rawDaysRemaining)
            ? { daysRemaining: Math.round(rawDaysRemaining) }
            : {}),
          currentDueInterest:
            Number.isFinite(rawCurrentInterest) && rawCurrentInterest >= 0
              ? roundMoney(rawCurrentInterest)
              : 0,
          estimatedDueInterest:
            Number.isFinite(rawEstimatedInterest) && rawEstimatedInterest >= 0
              ? roundMoney(rawEstimatedInterest)
              : 0,
          ...(Number.isFinite(rawMarginRatio) && rawMarginRatio !== 0
            ? { currentMarginRatio: round2(rawMarginRatio) }
            : {}),
          renewalCount:
            Number.isFinite(rawRenewalCount) && rawRenewalCount >= 0
              ? Math.round(rawRenewalCount)
              : 0,
        });
      }
    }

    const existing = grouped.get(accountNumber);
    if (existing) {
      if (shouldMergeHoldings && rowHoldings.length > 0) {
        existing.holdings = mergeHoldingsList([...existing.holdings, ...rowHoldings]);
      }
      if (rowLoans.length > 0) {
        existing.marginLoans = mergeMarginLoansList([
          ...(existing.marginLoans ?? []),
          ...rowLoans,
        ]);
      }
      if (!existing.fullName && rawName) existing.fullName = rawName;
      if (!existing.phone && phone) existing.phone = phone;
      if (!existing.gender && gender) existing.gender = gender;
      if (!existing.birthDate && birthDate) existing.birthDate = birthDate;
      if (!existing.email && email) existing.email = email;
      if (!existing.address && address) existing.address = address;
      if (!existing.openedDate && openedDate) existing.openedDate = openedDate;
      if (!existing.accountStatus && accountStatus) existing.accountStatus = accountStatus;
      if (!existing.tier && tier) existing.tier = tier;
      if (!existing.notes && notes) existing.notes = notes;
      if (existing.cashBalanceMillion === undefined && cashBalanceMillion !== undefined) {
        existing.cashBalanceMillion = cashBalanceMillion;
      }
    } else {
      grouped.set(accountNumber, {
        fullName: rawName || accountNumber,
        accountNumber,
        ...(phone ? { phone } : {}),
        ...(gender ? { gender } : {}),
        ...(birthDate ? { birthDate } : {}),
        ...(email ? { email } : {}),
        ...(address ? { address } : {}),
        ...(openedDate ? { openedDate } : {}),
        ...(accountStatus ? { accountStatus } : {}),
        ...(tier ? { tier } : {}),
        ...(notes ? { notes } : {}),
        ...(cashBalanceMillion !== undefined ? { cashBalanceMillion } : {}),
        holdings: rowHoldings,
        ...(hasMarginLoanColumns ? { marginLoans: rowLoans } : {}),
        hasHoldingsColumn,
        hasMarginLoanColumns,
        sourceRowIndex: lineNo,
      });
    }
  }

  const rows = Array.from(grouped.values());
  const oddLotCount = rows.reduce(
    (sum, r) => sum + r.holdings.filter((h) => h.quantity < ODD_LOT_THRESHOLD).length,
    0
  );

  const detectedFormat = isLongFormat ? 'LONG' : hasExtendedCols ? 'EXTENDED' : 'COMPACT';
  return {
    rows,
    warnings,
    detectedFormat,
    detectedGroups: {
      profile: hasProfileCols,
      holdings: hasHoldingsColumn,
      marginLoans: hasMarginLoanColumns,
    },
    oddLotCount,
  };
}

function capMarginLoansToFirestoreLimit(loans: ClientMarginLoan[]): ClientMarginLoan[] {
  const sorted = [...loans].sort((a, b) => {
    const da = typeof a.daysRemaining === 'number' ? a.daysRemaining : 9999;
    const db = typeof b.daysRemaining === 'number' ? b.daysRemaining : 9999;
    if (da !== db) return da - db;
    return b.currentDebt - a.currentDebt;
  });

  if (sorted.length <= 50) return sorted;

  const head = sorted.slice(0, 49);
  const tail = sorted.slice(49);
  const rolled: ClientMarginLoan = {
    loanType: `Gộp ${tail.length} món vay khác`,
    disbursementDate: tail[0]?.disbursementDate ?? '',
    maturityDate: tail[0]?.maturityDate ?? '',
    originalDebt: tail.reduce((s, l) => s + l.originalDebt, 0),
    currentDebt: tail.reduce((s, l) => s + l.currentDebt, 0),
    ...(typeof tail[0]?.daysRemaining === 'number'
      ? { daysRemaining: tail[0].daysRemaining }
      : {}),
    currentDueInterest: tail.reduce((s, l) => s + l.currentDueInterest, 0),
    estimatedDueInterest: tail.reduce((s, l) => s + l.estimatedDueInterest, 0),
    ...(typeof tail[0]?.currentMarginRatio === 'number'
      ? { currentMarginRatio: tail[0].currentMarginRatio }
      : {}),
    renewalCount: Math.max(...tail.map((l) => l.renewalCount)),
  };
  return [...head, rolled];
}

/**
 * Unified multi-file parser & cross-report merger supporting all 4 VBSE reports:
 * 1. VBSE_CUSTOMER_PROFILE (3128 - Danh sách khách hàng, 53 cols -> keeps only essential profile fields)
 * 2. VBSE_STOCK_HOLDINGS (3153 - Danh mục CK tiểu khoản .01/.10/.20 -> sums Số dư hiện tại > 0 by base account)
 * 3. VBSE_MARGIN_STATUS (Trạng thái & Tỷ lệ TK Margin -> Tiền mặt, TL hiện tại %, Cảnh báo Call Margin Mức 1/2/3)
 * 4. VBSE_MARGIN_LOANS (Chi tiết món vay Margin -> Còn nợ, Ngày hết hạn, Số ngày còn lại / quá hạn, Lãi vay)
 * Also seamlessly merges custom 3-column / 20-column / long sheets.
 */
export function parseAndMergeImportSources(sources: ImportSourceInput[]): ParseMatrixResult {
  if (sources.length === 0) {
    return {
      rows: [],
      warnings: ['Chưa có file hoặc bảng dữ liệu nào được chọn.'],
      detectedFormat: 'COMPACT',
      detectedGroups: { profile: false, holdings: false, marginLoans: false },
      oddLotCount: 0,
      sourceBadges: [],
      vbseChecklist: {
        customerProfile: false,
        stockHoldings: false,
        marginStatus: false,
        marginLoans: false,
      },
    };
  }

  // First classify every source
  const classifiedSources = sources.map((src) => {
    const cleanMatrix = src.matrix
      .map((row) => (Array.isArray(row) ? row.map((cell) => cleanCellText(cell)) : []))
      .filter((row) => row.some((cell) => cell.length > 0));
    const headerIdx = cleanMatrix.length > 0 ? findBestHeaderRowIndex(cleanMatrix) : 0;
    const headerNorm =
      cleanMatrix.length > 0 ? cleanMatrix[headerIdx].map(stripVietnameseDiacritics) : [];
    const vbseKind = cleanMatrix.length > 0 ? classifyHeaderKind(headerNorm) : null;
    return { src, cleanMatrix, headerIdx, headerNorm, vbseKind };
  });

  // Pure single custom source -> preserve exact legacy single-table behavior (including .01 suffix if present)
  if (classifiedSources.length === 1 && classifiedSources[0].vbseKind === null) {
    const single = classifiedSources[0];
    if (single.cleanMatrix.length === 0) {
      return {
        rows: [],
        warnings: ['Không tìm thấy dữ liệu hợp lệ trong file/bảng dán.'],
        detectedFormat: 'COMPACT',
        detectedGroups: { profile: false, holdings: false, marginLoans: false },
        oddLotCount: 0,
        sourceBadges: [],
        vbseChecklist: {
          customerProfile: false,
          stockHoldings: false,
          marginStatus: false,
          marginLoans: false,
        },
      };
    }
    const res = parseCustomTableMatrix(single.cleanMatrix);
    const kind: DetectedImportReportKind =
      res.detectedFormat === 'LONG'
        ? 'CUSTOM_LONG'
        : res.detectedFormat === 'EXTENDED'
          ? 'CUSTOM_EXTENDED'
          : 'CUSTOM_COMPACT';
    return {
      ...res,
      sourceBadges: [
        {
          id: single.src.id,
          name: single.src.name,
          kind,
          kindLabel: IMPORT_REPORT_KIND_LABELS[kind],
          rawRowCount: Math.max(0, single.cleanMatrix.length - 1),
          accountCount: res.rows.length,
          warnings: res.warnings,
        },
      ],
      vbseChecklist: {
        customerProfile: false,
        stockHoldings: false,
        marginStatus: false,
        marginLoans: false,
      },
    };
  }

  const useCanonicalBaseAccount = classifiedSources.some((s) => s.vbseKind !== null);
  const toAccKey = (raw: string): string =>
    useCanonicalBaseAccount ? extractBaseAccountNumber(raw) : normalizeAccountNumber(raw);

  const byAccount = new Map<string, MergedVbseAccountAcc>();
  const allWarnings: string[] = [];
  const sourceBadges: ImportSourceReportBadge[] = [];
  const vbseChecklist: VbseFourReportChecklist = {
    customerProfile: false,
    stockHoldings: false,
    marginStatus: false,
    marginLoans: false,
    marginCatalog: false,
  };

  interface ProfileExtraMeta {
    name?: string;
    broker?: string;
    intro?: string;
    phone?: string;
    email?: string;
    contract?: string;
    branch?: string;
    pgd?: string;
    accStatus?: string;
    hdStatus?: string;
    feeGroup?: string;
    opened?: string;
  }

  const profileExtraByBaseAcc = new Map<string, ProfileExtraMeta>();
  const marginPatchesBySub = new Map<string, ParsedMarginSubAccountPatch>();
  const candidateMarginHoldingsBySub = new Map<
    string,
    {
      baseAccount: string;
      name: string;
      pfAsOf?: string;
      byTicker: Map<string, MarginHoldingEntry>;
    }
  >();
  const marginLoansBySub = new Map<string, Map<string, MarginLoanEntry>>();
  const marginCatalogByCode = new Map<string, MarginCatalogItem>();

  const getOrCreateMarginPatch = (
    sub: string,
    baseAccount: string,
    rawName: string
  ): ParsedMarginSubAccountPatch => {
    let patch = marginPatchesBySub.get(sub);
    const trimmedName = rawName.trim();
    if (!patch) {
      patch = {
        sub,
        baseAccount,
        name: trimmedName || baseAccount,
      };
      marginPatchesBySub.set(sub, patch);
    } else if (
      trimmedName &&
      (!patch.name || patch.name.toUpperCase() === patch.baseAccount)
    ) {
      patch.name = trimmedName;
    }
    return patch;
  };

  let anyProfileGroup = false;
  let anyHoldingsGroup = false;
  let anyMarginGroup = false;
  let batchHasVbseHoldingsReport = false;
  let anyVbseHoldingsTruncatedAt1000 = false;
  let batchHasVbseLoansReport = false;
  let anyVbseLoansTruncatedAt1000 = false;

  const getOrCreateAcc = (
    accountNumber: string,
    rawName: string,
    lineNo: number
  ): MergedVbseAccountAcc => {
    let acc = byAccount.get(accountNumber);
    const trimmedName = rawName.trim();
    if (!acc) {
      acc = {
        accountNumber,
        fullName: trimmedName || accountNumber,
        hasRealName: Boolean(trimmedName && trimmedName.toUpperCase() !== accountNumber),
        statusRank: 0,
        isClosedOrRejected: false,
        isDormant: false,
        seenInHoldingsReport: false,
        subHoldingsMap: new Map(),
        customHoldings: [],
        hasCustomHoldingsColumn: false,
        marginStatusBySubAcc: new Map(),
        seenInLoansReport: false,
        loansByKey: new Map(),
        hasCustomLoansColumn: false,
        sourceRowIndex: lineNo,
      };
      byAccount.set(accountNumber, acc);
    } else if (!acc.hasRealName && trimmedName && trimmedName.toUpperCase() !== accountNumber) {
      acc.fullName = trimmedName;
      acc.hasRealName = true;
    }
    return acc;
  };

  for (const entry of classifiedSources) {
    const { src, cleanMatrix, headerIdx, headerNorm, vbseKind } = entry;
    const srcWarnings: string[] = [];
    const seenAccountsInSrc = new Set<string>();

    if (cleanMatrix.length <= headerIdx) {
      srcWarnings.push(`${src.name}: Không tìm thấy dòng dữ liệu hợp lệ.`);
      allWarnings.push(...srcWarnings);
      continue;
    }

    const findCol = (patterns: RegExp[], exclude?: RegExp): number =>
      headerNorm.findIndex(
        (h) => patterns.some((p) => p.test(h)) && (!exclude || !exclude.test(h))
      );

    const dataRowCount = Math.max(0, cleanMatrix.length - (headerIdx + 1));

    if (vbseKind === 'VBSE_CUSTOMER_PROFILE') {
      vbseChecklist.customerProfile = true;
      anyProfileGroup = true;

      const accCol = findCol([/^tai\s*khoan$/, /so\s*tai\s*khoan/, /tieu\s*khoan/]);
      const nameCol = findCol([/^ten\s*kh$/, /ho\s*ten/, /khach\s*hang/]);
      const dossierCol = findCol([/trang\s*thai\s*ho\s*so/]);
      const genderCol = findCol([/gioi\s*tinh/]);
      const dobCol = findCol([/ngay\s*sinh/]);
      const phoneCol = findCol([/di\s*dong/, /dien\s*thoai/, /^sdt$/]);
      const emailCol = findCol([/^email$/]);
      const addressCol = findCol([/dia\s*chi/]);
      const entityTypeCol = findCol([/ca\s*nhan.*to\s*chuc/]);
      const feeGroupCol = findCol([/nhom\s*phi\s*gd/, /nhom\s*phi/]);
      const openDateCol = findCol([/^ngay\s*mo$/]);
      const statusCol = findCol([/^trang\s*thai$/]);
      const vsdStatusCol = findCol([/trang\s*thai\s*vsd/]);
      const hdStatusCol = findCol([/trang\s*thai\s*hd/]);
      const contractCol = findCol([/^so\s*hd$/, /so\s*hop\s*dong/]);
      const brokerCol = findCol([/^nvcs$/]);
      const introCol = findCol([/nv\s*gioi\s*thieu/]);
      const branchCol = findCol([/chi\s*nhanh/]);
      const pgdCol = findCol([/diem\s*giao\s*dich/]);
      const stripCodePrefix = (val: string) => cleanCellText(val).replace(/^-?\d+\s*:\s*/, '').trim();

      for (let i = headerIdx + 1; i < cleanMatrix.length; i++) {
        const row = cleanMatrix[i];
        const rawAcc = accCol !== -1 ? row[accCol] ?? '' : '';
        const rawName = nameCol !== -1 ? row[nameCol] ?? '' : '';
        if (!rawAcc && !rawName) continue;
        if (!rawAcc) continue;

        const baseAcc = toAccKey(rawAcc);
        if (baseAcc.length < 2) continue;
        seenAccountsInSrc.add(baseAcc);

        const acc = getOrCreateAcc(baseAcc, rawName, i + 1);
        const statusInfo = cleanVbseAccountStatus(
          statusCol !== -1 ? row[statusCol] ?? '' : '',
          vsdStatusCol !== -1 ? row[vsdStatusCol] ?? '' : '',
          dossierCol !== -1 ? row[dossierCol] ?? '' : ''
        );

        const phone = phoneCol !== -1 ? cleanVbsePhone(row[phoneCol] ?? '') : '';
        const email = emailCol !== -1 ? cleanVbseEmail(row[emailCol] ?? '') : '';
        const gender = cleanVbseGender(
          genderCol !== -1 ? row[genderCol] ?? '' : '',
          entityTypeCol !== -1 ? row[entityTypeCol] ?? '' : ''
        );
        const birthDate = dobCol !== -1 ? cleanVbseDate(row[dobCol] ?? '') : '';
        const address = addressCol !== -1 ? (row[addressCol] ?? '').slice(0, 300) : '';
        const openedDate = openDateCol !== -1 ? cleanVbseDate(row[openDateCol] ?? '') : '';
        const openedIso = openDateCol !== -1 ? toIsoDateString(row[openDateCol] ?? '') : '';
        const feeGroupRaw = feeGroupCol !== -1 ? stripCodePrefix(row[feeGroupCol] ?? '') : '';
        const tier = feeGroupCol !== -1 ? parseVbseFeeGroupTier(row[feeGroupCol]) : undefined;
        const hdStatus = hdStatusCol !== -1 ? stripCodePrefix(row[hdStatusCol] ?? '') : '';
        const contract = contractCol !== -1 ? cleanCellText(row[contractCol] ?? '') : '';
        const broker = brokerCol !== -1 ? stripCodePrefix(row[brokerCol] ?? '') : '';
        const intro = introCol !== -1 ? stripCodePrefix(row[introCol] ?? '') : '';
        const branch = branchCol !== -1 ? stripCodePrefix(row[branchCol] ?? '') : '';
        const pgd = pgdCol !== -1 ? stripCodePrefix(row[pgdCol] ?? '') : '';

        const isBetterRank = statusInfo.rank >= acc.statusRank;
        if (isBetterRank) {
          if (rawName.trim()) {
            acc.fullName = rawName.trim();
            acc.hasRealName = true;
          }
          if (statusInfo.label) acc.accountStatus = statusInfo.label;
          acc.statusRank = statusInfo.rank;
          acc.isClosedOrRejected = statusInfo.isClosedOrRejected;
          acc.isDormant = statusInfo.isDormant;
          if (phone) acc.phone = phone;
          if (email) acc.email = email;
          if (gender) acc.gender = gender;
          if (birthDate) acc.birthDate = birthDate;
          if (address) acc.address = address;
          if (openedDate) acc.openedDate = openedDate;
          if (tier === 'VIP' || !acc.tier) acc.tier = tier ?? acc.tier;
        } else {
          if (!acc.phone && phone) acc.phone = phone;
          if (!acc.email && email) acc.email = email;
          if (!acc.gender && gender) acc.gender = gender;
          if (!acc.birthDate && birthDate) acc.birthDate = birthDate;
          if (!acc.address && address) acc.address = address;
          if (!acc.openedDate && openedDate) acc.openedDate = openedDate;
          if (tier === 'VIP') acc.tier = 'VIP';
        }

        const prevExtra = profileExtraByBaseAcc.get(baseAcc) ?? {};
        profileExtraByBaseAcc.set(baseAcc, {
          name: acc.fullName || prevExtra.name,
          broker: (isBetterRank && broker) ? broker : (prevExtra.broker || broker || undefined),
          intro: (isBetterRank && intro) ? intro : (prevExtra.intro || intro || undefined),
          phone: acc.phone || prevExtra.phone,
          email: acc.email || prevExtra.email,
          contract: (isBetterRank && contract) ? contract : (prevExtra.contract || contract || undefined),
          branch: (isBetterRank && branch) ? branch : (prevExtra.branch || branch || undefined),
          pgd: (isBetterRank && pgd) ? pgd : (prevExtra.pgd || pgd || undefined),
          accStatus: acc.accountStatus || prevExtra.accStatus,
          hdStatus: (isBetterRank && hdStatus) ? hdStatus : (prevExtra.hdStatus || hdStatus || undefined),
          feeGroup: (isBetterRank && feeGroupRaw) ? feeGroupRaw : (prevExtra.feeGroup || feeGroupRaw || undefined),
          opened: openedIso || prevExtra.opened,
        });
      }

      sourceBadges.push({
        id: src.id,
        name: src.name,
        kind: vbseKind,
        kindLabel: IMPORT_REPORT_KIND_LABELS[vbseKind],
        rawRowCount: dataRowCount,
        accountCount: seenAccountsInSrc.size,
        warnings: srcWarnings,
      });
    } else if (vbseKind === 'VBSE_STOCK_HOLDINGS') {
      vbseChecklist.stockHoldings = true;
      anyHoldingsGroup = true;
      batchHasVbseHoldingsReport = true;
      if (dataRowCount >= 1000) {
        anyVbseHoldingsTruncatedAt1000 = true;
      }

      const tradeDateCol = findCol([/^ngay\s*gd$/]);
      const subAccCol = findCol([/tieu\s*khoan/, /tai\s*khoan/, /^stk$/]);
      const nameCol = findCol([/ho\s*ten/, /ten\s*kh/, /khach\s*hang/]);
      const secTypeCol = findCol([/loai\s*ck/]);
      const tickerCol = findCol([/^ma\s*ck$/, /^ma\s*cp$/, /^ma\s*chung\s*khoan$/, /^ticker$/]);
      const currentQtyCol = findCol([/so\s*du\s*hien\s*tai/, /^tong$/, /^so\s*luong$/]);
      const availQtyCol = findCol([/co\s*the\s*ban/]);
      const pendingQtyCol = findCol([/tong\s*cho\s*ve/, /^cho\s*ve$/]);
      const rightQtyCol = findCol([/quyen\s*cho\s*ve/]);
      const avgCostCol = findCol([/gia\s*tb/, /gia\s*von/]);
      const curPriceCol = findCol([/gia\s*hien\s*tai/]);

      for (let i = headerIdx + 1; i < cleanMatrix.length; i++) {
        const row = cleanMatrix[i];
        const rawSubAcc = subAccCol !== -1 ? normalizeAccountNumber(row[subAccCol] ?? '') : '';
        const rawName = nameCol !== -1 ? row[nameCol] ?? '' : '';
        if (!rawSubAcc) continue;

        const baseAcc = toAccKey(rawSubAcc);
        if (baseAcc.length < 2) continue;
        seenAccountsInSrc.add(baseAcc);

        const acc = getOrCreateAcc(baseAcc, rawName, i + 1);
        acc.seenInHoldingsReport = true;

        const pfAsOf = tradeDateCol !== -1 ? toIsoDateString(row[tradeDateCol] ?? '') : '';
        const isNonCashSub = !/\.(00|01|80)$/.test(rawSubAcc);
        if (isNonCashSub) {
          let cand = candidateMarginHoldingsBySub.get(rawSubAcc);
          if (!cand) {
            cand = {
              baseAccount: baseAcc,
              name: rawName.trim() || acc.fullName || baseAcc,
              ...(pfAsOf ? { pfAsOf } : {}),
              byTicker: new Map(),
            };
            candidateMarginHoldingsBySub.set(rawSubAcc, cand);
          } else if (pfAsOf && !cand.pfAsOf) {
            cand.pfAsOf = pfAsOf;
          }
        }

        const ticker = (tickerCol !== -1 ? row[tickerCol] ?? '' : '').trim().toUpperCase();
        const qty = Math.round(
          parseFlexibleNumber(currentQtyCol !== -1 ? row[currentQtyCol] ?? '' : '')
        );
        const secType = secTypeCol !== -1 ? (row[secTypeCol] ?? '').trim() : '10';

        if (!ticker) continue;
        if (/^[A-Z0-9]{2,12}$/.test(ticker) && Number.isFinite(qty) && qty >= 0) {
          acc.subHoldingsMap.set(`${rawSubAcc}|${secType}|${ticker}`, qty);

          if (isNonCashSub && qty > 0) {
            const cand = candidateMarginHoldingsBySub.get(rawSubAcc)!;
            const s2Raw =
              pendingQtyCol !== -1
                ? Math.max(0, Math.round(parseFlexibleNumber(row[pendingQtyCol] ?? '') || 0))
                : 0;
            const s4Raw =
              rightQtyCol !== -1
                ? Math.max(0, Math.round(parseFlexibleNumber(row[rightQtyCol] ?? '') || 0))
                : 0;
            const sCur = Math.max(0, qty - s2Raw - s4Raw);
            const avail =
              availQtyCol !== -1
                ? Math.max(0, Math.round(parseFlexibleNumber(row[availQtyCol] ?? '') || 0))
                : sCur;
            const pxVnd =
              curPriceCol !== -1 ? parseCatalogPriceVnd(row[curPriceCol] ?? '') : null;
            const avgVnd =
              avgCostCol !== -1 ? parseCatalogPriceVnd(row[avgCostCol] ?? '') : null;

            const prevEntry = cand.byTicker.get(ticker);
            if (prevEntry) {
              prevEntry.S += sCur;
              prevEntry.S2 = (prevEntry.S2 ?? 0) + s2Raw;
              prevEntry.S4 = (prevEntry.S4 ?? 0) + s4Raw;
              if (pxVnd !== null) prevEntry.G = pxVnd;
              if (avgVnd !== null) prevEntry.cost = avgVnd;
            } else {
              cand.byTicker.set(ticker, {
                code: ticker,
                inDM: true,
                S: sCur,
                S1: 0,
                S2: s2Raw,
                S3: 0,
                C3: 0,
                S4: s4Raw,
                G: pxVnd,
                MP: null,
                R: 0.5,
                Rm: 0.5,
                Rn: 0,
                Re: 1,
                Rr: 0,
                Qmax: null,
                Q3: null,
                Q4: null,
                L7: null,
                Q7adj: Math.max(0, sCur - avail),
                cost: avgVnd,
              });
            }
          }
        } else {
          srcWarnings.push(
            `${src.name} (dòng ${i + 1}): Bỏ qua mã/số lượng không hợp lệ "${ticker} / ${row[currentQtyCol] ?? ''}".`
          );
        }
      }

      sourceBadges.push({
        id: src.id,
        name: src.name,
        kind: vbseKind,
        kindLabel: IMPORT_REPORT_KIND_LABELS[vbseKind],
        rawRowCount: dataRowCount,
        accountCount: seenAccountsInSrc.size,
        warnings: srcWarnings,
      });
    } else if (vbseKind === 'VBSE_MARGIN_STATUS') {
      vbseChecklist.marginStatus = true;
      anyMarginGroup = true;

      const subAccCol = findCol([/tieu\s*khoan/, /tai\s*khoan/]);
      const nameCol = findCol([/ho\s*ten/, /ten\s*kh/]);
      const totalAssetsCol = findCol([/tong\s*tai\s*san\s*margin/]);
      const netEquityCol = findCol([/tai\s*san\s*thuc\s*margin/]);
      const cashCol = findCol([/^tien\s*mat$/]);
      const pendingSellCashCol = findCol([/tien\s*ban\s*cho\s*ve/]);
      const unsettledBuyCashCol = findCol([/tien\s*mua\s*chua\s*thanh\s*toan/]);
      const totalDebtCol = findCol([/tong\s*no\s*\+\s*lai/, /^tong\s*no$/]);
      const netDebtCol = findCol([/tong\s*no\s*rong/]);
      const ratioCol = findCol([/^tl\s*hien\s*tai$/, /ty\s*le\s*hien\s*tai/]);
      const warningLevelCol = findCol([/muc\s*canh\s*bao/]);
      const sellStockReqCol = findCol([/gt\s*ck\s*can\s*ban/]);
      const addCashReqCol = findCol([/gt\s*tien\s*bo\s*sung/]);
      const rreCol = findCol([/^tl\s*duy\s*tri$/]);
      const rwCol = findCol([/^tl\s*canh\s*bao$/]);
      const rfCol = findCol([/^tl\s*giai\s*chap$/, /^tl\s*xu\s*ly$/]);
      const limitCol = findCol([/han\s*muc\s*margin/]);
      const brokerCol = findCol([/^nvcs$/]);
      const groupCol = findCol([/^ma\s*nhom$/]);
      const statusCol = findCol([/^trang\s*thai$/]);

      for (let i = headerIdx + 1; i < cleanMatrix.length; i++) {
        const row = cleanMatrix[i];
        const rawSubAcc = subAccCol !== -1 ? normalizeAccountNumber(row[subAccCol] ?? '') : '';
        const rawName = nameCol !== -1 ? row[nameCol] ?? '' : '';
        if (!rawSubAcc) continue;

        const baseAcc = toAccKey(rawSubAcc);
        if (baseAcc.length < 2) continue;
        seenAccountsInSrc.add(baseAcc);

        const acc = getOrCreateAcc(baseAcc, rawName, i + 1);
        const stInfo = statusCol !== -1 ? cleanVbseAccountStatus(row[statusCol] ?? '') : null;
        if (acc.statusRank === 0 && stInfo && stInfo.label) {
          acc.accountStatus = stInfo.label;
          acc.statusRank = stInfo.rank;
        }

        const totalAssets =
          totalAssetsCol !== -1 ? parseFlexibleNumber(row[totalAssetsCol] ?? '') || 0 : 0;
        const netEquity =
          netEquityCol !== -1 ? parseFlexibleNumber(row[netEquityCol] ?? '') || 0 : 0;
        const cashVnd =
          cashCol !== -1 ? Math.max(0, roundMoney(parseFlexibleNumber(row[cashCol] ?? '') || 0)) : 0;
        const pendingSellVnd =
          pendingSellCashCol !== -1
            ? Math.max(0, roundMoney(parseFlexibleNumber(row[pendingSellCashCol] ?? '') || 0))
            : 0;
        const unsettledBuyVnd =
          unsettledBuyCashCol !== -1
            ? Math.max(0, roundMoney(parseFlexibleNumber(row[unsettledBuyCashCol] ?? '') || 0))
            : 0;
        const totalDebtWithInterest =
          totalDebtCol !== -1
            ? Math.max(0, roundMoney(parseFlexibleNumber(row[totalDebtCol] ?? '') || 0))
            : 0;
        const netDebt =
          netDebtCol !== -1
            ? Math.max(0, roundMoney(parseFlexibleNumber(row[netDebtCol] ?? '') || 0))
            : 0;

        const rawRatioCell = ratioCol !== -1 ? (row[ratioCol] ?? '').trim() : '';
        const rawRatioNum = parseFlexibleNumber(rawRatioCell);
        let ratioPct: number | undefined;
        if (Number.isFinite(rawRatioNum)) {
          const converted = rawRatioCell.endsWith('%')
            ? round2(rawRatioNum)
            : round2(rawRatioNum * 100);
          if (totalDebtWithInterest > 0 || converted < 99.99) {
            ratioPct = converted;
          }
        }

        const warningLevel = warningLevelCol !== -1 ? (row[warningLevelCol] ?? '').trim() : '';
        const warningNorm = stripVietnameseDiacritics(warningLevel);
        const isCallMargin = Boolean(
          warningNorm && warningNorm !== 'muc 0' && warningNorm !== '0'
        );
        const addCashReq =
          addCashReqCol !== -1
            ? Math.max(0, roundMoney(parseFlexibleNumber(row[addCashReqCol] ?? '') || 0))
            : 0;
        const sellStockReq =
          sellStockReqCol !== -1
            ? Math.max(0, roundMoney(parseFlexibleNumber(row[sellStockReqCol] ?? '') || 0))
            : 0;

        acc.marginStatusBySubAcc.set(rawSubAcc, {
          totalAssets,
          netEquity,
          cashVnd,
          totalDebtWithInterest,
          netDebt,
          ratioPct,
          warningLevel,
          isCallMargin,
          addCashReq,
          sellStockReq,
        });

        if (!/\.(00|01|80)$/.test(rawSubAcc)) {
          const patch = getOrCreateMarginPatch(rawSubAcc, baseAcc, rawName || acc.fullName);
          patch.C = cashVnd;
          patch.C1 = pendingSellVnd;
          patch.pendingBuyC3 = unsettledBuyVnd;
          const l1Val =
            limitCol !== -1 ? roundMoney(parseFlexibleNumber(row[limitCol] ?? '') || 0) : 0;
          if (l1Val > 0) patch.L1 = l1Val;
          const rw = rwCol !== -1 ? parseRatioDecimal01(row[rwCol]) : undefined;
          const rf = rfCol !== -1 ? parseRatioDecimal01(row[rfCol]) : undefined;
          const rre = rreCol !== -1 ? parseRatioDecimal01(row[rreCol]) : undefined;
          if (rw !== undefined && rw > 0) patch.Rw = rw;
          if (rf !== undefined && rf > 0) patch.Rf = rf;
          if (rre !== undefined && rre > 0) patch.Rre = rre;
          const brokerVal =
            brokerCol !== -1
              ? cleanCellText(row[brokerCol] ?? '').replace(/^-?\d+\s*:\s*/, '').trim()
              : '';
          if (brokerVal && !patch.broker) patch.broker = brokerVal;
          const grpVal = groupCol !== -1 ? cleanCellText(row[groupCol] ?? '') : '';
          if (grpVal && !patch.group) patch.group = grpVal;
          if (stInfo?.label && !patch.accStatus) patch.accStatus = stInfo.label;
        }
      }

      sourceBadges.push({
        id: src.id,
        name: src.name,
        kind: vbseKind,
        kindLabel: IMPORT_REPORT_KIND_LABELS[vbseKind],
        rawRowCount: dataRowCount,
        accountCount: seenAccountsInSrc.size,
        warnings: srcWarnings,
      });
    } else if (vbseKind === 'VBSE_MARGIN_LOANS') {
      vbseChecklist.marginLoans = true;
      anyMarginGroup = true;
      batchHasVbseLoansReport = true;
      if (dataRowCount >= 1000) {
        anyVbseLoansTruncatedAt1000 = true;
      }

      const tradeDateCol = findCol([/^ngay\s*gd$/]);
      const loanIdCol = findCol([/^so\s*tt$/, /ma\s*mon\s*vay/, /^id$/]);
      const subAccCol = findCol([/tieu\s*khoan/, /tai\s*khoan/]);
      const nameCol = findCol([/ho\s*ten/, /ten\s*kh/]);
      const disburseDateCol = findCol([/^ngay\s*vay$/, /ngay\s*giai\s*ngan/]);
      const maturityDateCol = findCol([/ngay\s*het\s*han/, /ngay\s*den\s*han/, /dao\s*han/]);
      const origDebtCol = findCol([/^tong\s*no$/, /du\s*no\s*goc/]);
      const currDebtCol = findCol([/^con\s*no$/, /du\s*no\s*hien\s*tai/]);
      const currIntCol = findCol([/lai\s*den\s*(ngay|han)\s*hien\s*tai/, /lai\s*hien\s*tai/]);
      const estIntCol = findCol([/lai\s*den\s*han\s*du\s*kien/, /lai\s*du\s*kien/]);
      const currFeeCol = findCol([/phi\s*ql\s*den\s*ngay\s*hien\s*tai/]);
      const estFeeCol = findCol([/phi\s*ql\s*den\s*han\s*du\s*kien/]);
      const daysRemCol = findCol([/so\s*ngay\s*con\s*lai/, /ngay\s*con\s*lai/]);
      const renewalCol = findCol([/so\s*lan\s*gia\s*han/]);
      const disburseTypeCol = findCol([/loai\s*giai\s*ngan/, /loai\s*hinh\s*vay/]);
      const limitCol = findCol([/han\s*muc\s*kh/]);
      const brokerCol = findCol([/^nvcs$/]);
      const introCol = findCol([/nv\s*gioi\s*thieu/]);
      const groupCol = findCol([/ten\s*nhom/]);
      const branchCol = findCol([/chi\s*nhanh/]);
      const todayIso = getVietnamDayKey();

      for (let i = headerIdx + 1; i < cleanMatrix.length; i++) {
        const row = cleanMatrix[i];
        const rawSubAcc = subAccCol !== -1 ? normalizeAccountNumber(row[subAccCol] ?? '') : '';
        const rawName = nameCol !== -1 ? row[nameCol] ?? '' : '';
        if (!rawSubAcc) continue;

        const baseAcc = toAccKey(rawSubAcc);
        if (baseAcc.length < 2) continue;
        seenAccountsInSrc.add(baseAcc);

        const acc = getOrCreateAcc(baseAcc, rawName, i + 1);
        acc.seenInLoansReport = true;

        const debtAsOf =
          tradeDateCol !== -1 ? toIsoDateString(row[tradeDateCol] ?? '') || todayIso : todayIso;
        const isMarginSub = !/\.(00|01|80)$/.test(rawSubAcc);
        if (isMarginSub) {
          const patch = getOrCreateMarginPatch(rawSubAcc, baseAcc, rawName || acc.fullName);
          patch.hasLoansPatch = true;
          patch.debtAsOf = debtAsOf;
          const limVal =
            limitCol !== -1 ? roundMoney(parseFlexibleNumber(row[limitCol] ?? '') || 0) : 0;
          if (limVal > 0 && !patch.L1) patch.L1 = limVal;
          const bVal =
            brokerCol !== -1
              ? cleanCellText(row[brokerCol] ?? '').replace(/^-?\d+\s*:\s*/, '').trim()
              : '';
          if (bVal && !patch.broker) patch.broker = bVal;
          const iVal =
            introCol !== -1
              ? cleanCellText(row[introCol] ?? '').replace(/^-?\d+\s*:\s*/, '').trim()
              : '';
          if (iVal && !patch.intro) patch.intro = iVal;
          const gVal = groupCol !== -1 ? cleanCellText(row[groupCol] ?? '') : '';
          if (gVal && !patch.group) patch.group = gVal;
          const brVal =
            branchCol !== -1
              ? cleanCellText(row[branchCol] ?? '').replace(/^-?\d+\s*:\s*/, '').trim()
              : '';
          if (brVal && !patch.branch) patch.branch = brVal;
          if (!marginLoansBySub.has(rawSubAcc)) {
            marginLoansBySub.set(rawSubAcc, new Map());
          }
        }

        const currDebtRaw =
          currDebtCol !== -1 ? parseFlexibleNumber(row[currDebtCol] ?? '') : NaN;
        const currDebt = Number.isFinite(currDebtRaw) ? roundMoney(currDebtRaw) : 0;
        if (currDebt <= 0) continue;

        const origDebtRaw =
          origDebtCol !== -1 ? parseFlexibleNumber(row[origDebtCol] ?? '') : NaN;
        const origDebt =
          Number.isFinite(origDebtRaw) && origDebtRaw > 0 ? roundMoney(origDebtRaw) : currDebt;

        const currInt =
          Math.max(
            0,
            roundMoney(
              (currIntCol !== -1 ? parseFlexibleNumber(row[currIntCol] ?? '') : 0) || 0
            )
          ) +
          Math.max(
            0,
            roundMoney(
              (currFeeCol !== -1 ? parseFlexibleNumber(row[currFeeCol] ?? '') : 0) || 0
            )
          );

        const estInt =
          Math.max(
            0,
            roundMoney(
              (estIntCol !== -1 ? parseFlexibleNumber(row[estIntCol] ?? '') : 0) || 0
            )
          ) +
          Math.max(
            0,
            roundMoney(
              (estFeeCol !== -1 ? parseFlexibleNumber(row[estFeeCol] ?? '') : 0) || 0
            )
          );

        const daysRemRaw =
          daysRemCol !== -1 ? parseFlexibleNumber(row[daysRemCol] ?? '') : NaN;
        const renewalRaw =
          renewalCol !== -1 ? parseFlexibleNumber(row[renewalCol] ?? '') : NaN;
        const renewalCount =
          Number.isFinite(renewalRaw) && renewalRaw >= 0 ? Math.round(renewalRaw) : 0;

        const rawType = (disburseTypeCol !== -1 ? row[disburseTypeCol] ?? '' : '')
          .replace(/^\d+\s*:\s*/, '')
          .trim();
        const cleanType = rawType || 'Giải ngân mua';
        const loanId = loanIdCol !== -1 ? (row[loanIdCol] ?? '').trim() : '';
        const loanType = loanId ? `${cleanType} #${loanId}` : cleanType;

        const loan: ClientMarginLoan = {
          loanType,
          disbursementDate:
            disburseDateCol !== -1 ? cleanVbseDate(row[disburseDateCol] ?? '') : '',
          maturityDate:
            maturityDateCol !== -1 ? cleanVbseDate(row[maturityDateCol] ?? '') : '',
          originalDebt: origDebt,
          currentDebt: currDebt,
          ...(Number.isFinite(daysRemRaw) ? { daysRemaining: Math.round(daysRemRaw) } : {}),
          currentDueInterest: currInt,
          estimatedDueInterest: estInt,
          renewalCount,
        };

        const dedupKey = loanId ? `id:${rawSubAcc}:${loanId}` : `sig:${marginLoanSignature(loan)}`;
        acc.loansByKey.set(dedupKey, loan);

        if (isMarginSub) {
          const isoLoanDate =
            disburseDateCol !== -1
              ? toIsoDateString(row[disburseDateCol] ?? '') || debtAsOf
              : debtAsOf;
          const isoDueDate =
            maturityDateCol !== -1 ? toIsoDateString(row[maturityDateCol] ?? '') : '';
          const subMap = marginLoansBySub.get(rawSubAcc)!;
          subMap.set(dedupKey, {
            ...(loanId ? { loanNo: loanId } : {}),
            date: isoLoanDate,
            orig: origDebt,
            cur: currDebt,
            due: isoDueDate || null,
            int0: currInt,
            asOf: debtAsOf,
            ext: renewalCount,
          });
        }
      }

      sourceBadges.push({
        id: src.id,
        name: src.name,
        kind: vbseKind,
        kindLabel: IMPORT_REPORT_KIND_LABELS[vbseKind],
        rawRowCount: dataRowCount,
        accountCount: seenAccountsInSrc.size,
        warnings: srcWarnings,
      });
    } else if (vbseKind === 'VBSE_MARGIN_CATALOG') {
      vbseChecklist.marginCatalog = true;

      const codeCol = findCol([/^ma$/, /^ma\s*ck$/, /^ma\s*cp$/, /^ma\s*chung\s*khoan$/]);
      const exCol = findCol([/^san$/, /san\s*gd/, /^exchange$/]);
      const rCol = findCol([/ty\s*le\s*ky\s*quy/, /^ky\s*quy$/]);
      const rmCol = findCol([/ty\s*le\s*(cho\s*)?vay/, /^tl\s*vay$/], /vay\s*tn/);
      const rnCol = findCol([/vay\s*tn/]);
      const reCol = findCol([/ty\s*le\s*dinh\s*gia/]);
      const gCol = findCol([/gia\s*dinh\s*gia/, /gia\s*tham\s*chieu/, /^gia$/]);
      const mpCol = findCol([/gia\s*chan/, /gia\s*toi\s*da/, /^max$/]);
      const roomCol = findCol([/room\s*con/, /^room$/]);
      const l7Col = findCol([/han\s*muc/]);
      const inDmCol = findCol([/trang\s*thai/, /duoc\s*cho\s*vay/]);

      let parsedCodesCount = 0;
      for (let i = headerIdx + 1; i < cleanMatrix.length; i++) {
        const row = cleanMatrix[i];
        const code = (codeCol !== -1 ? row[codeCol] ?? '' : '').trim().toUpperCase();
        if (!/^[A-Z0-9]{2,12}$/.test(code)) continue;
        parsedCodesCount++;

        const prev = marginCatalogByCode.get(code) ?? { code, inDM: true };
        if (exCol !== -1) {
          const exRaw = (row[exCol] ?? '').trim().toUpperCase();
          if (exRaw === 'HSX' || exRaw === 'HOSE') prev.ex = 'HOSE';
          else if (exRaw === 'HNX') prev.ex = 'HNX';
          else if (exRaw === 'UPCOM') prev.ex = 'UPCOM';
        }
        if (inDmCol !== -1) {
          const stNorm = stripVietnameseDiacritics(row[inDmCol] ?? '');
          if (stNorm) {
            prev.inDM = !(
              stNorm === '0' ||
              stNorm === 'false' ||
              stNorm.includes('khong') ||
              stNorm.includes('ngung')
            );
          }
        }
        let R = rCol !== -1 ? parseRatioDecimal01(row[rCol]) : undefined;
        let Rm = rmCol !== -1 ? parseRatioDecimal01(row[rmCol]) : undefined;
        const Rn = rnCol !== -1 ? parseRatioDecimal01(row[rnCol]) : undefined;
        const Re = reCol !== -1 ? parseRatioDecimal01(row[reCol]) : undefined;
        if (Rm === undefined && R !== undefined) {
          Rm = Math.round(Math.max(0, 1 - R) * 10000) / 10000;
        }
        if (R === undefined && Rm !== undefined) {
          R = Math.round(Math.max(0, 1 - Rm) * 10000) / 10000;
        }
        if (R !== undefined) prev.R = R;
        if (Rm !== undefined) prev.Rm = Rm;
        if (Rn !== undefined) prev.Rn = Rn;
        if (Re !== undefined) prev.Re = Re;
        if (gCol !== -1) {
          const gVal = parseCatalogPriceVnd(row[gCol]);
          if (gVal !== null) prev.G = gVal;
        }
        if (mpCol !== -1) {
          const mpVal = parseCatalogPriceVnd(row[mpCol]);
          if (mpVal !== null) prev.MP = mpVal;
        }
        if (roomCol !== -1 && (row[roomCol] ?? '').trim() !== '') {
          const rmNum = parseFlexibleNumber(row[roomCol] ?? '');
          if (Number.isFinite(rmNum) && rmNum >= 0) prev.room = Math.round(rmNum);
        }
        if (l7Col !== -1 && (row[l7Col] ?? '').trim() !== '') {
          const l7Num = parseFlexibleNumber(row[l7Col] ?? '');
          if (Number.isFinite(l7Num) && l7Num >= 0) prev.L7 = Math.round(l7Num);
        }

        marginCatalogByCode.set(code, prev);
      }

      sourceBadges.push({
        id: src.id,
        name: src.name,
        kind: vbseKind,
        kindLabel: IMPORT_REPORT_KIND_LABELS[vbseKind],
        rawRowCount: dataRowCount,
        accountCount: parsedCodesCount,
        warnings: srcWarnings,
      });
    } else {
      // Custom / Legacy table mixed in multi-file queue
      const customRes = parseCustomTableMatrix(cleanMatrix);
      if (customRes.detectedGroups.profile) anyProfileGroup = true;
      if (customRes.detectedGroups.holdings) anyHoldingsGroup = true;
      if (customRes.detectedGroups.marginLoans) anyMarginGroup = true;

      for (const r of customRes.rows) {
        const baseAcc = toAccKey(r.accountNumber);
        seenAccountsInSrc.add(baseAcc);
        const acc = getOrCreateAcc(baseAcc, r.fullName, r.sourceRowIndex);
        if (r.phone && !acc.phone) acc.phone = r.phone;
        if (r.gender && !acc.gender) acc.gender = r.gender;
        if (r.birthDate && !acc.birthDate) acc.birthDate = r.birthDate;
        if (r.email && !acc.email) acc.email = r.email;
        if (r.address && !acc.address) acc.address = r.address;
        if (r.openedDate && !acc.openedDate) acc.openedDate = r.openedDate;
        if (r.accountStatus && !acc.accountStatus) acc.accountStatus = r.accountStatus;
        if (r.tier && !acc.tier) acc.tier = r.tier;
        if (r.notes && !acc.notes) acc.notes = r.notes;
        if (r.cashBalanceMillion !== undefined && acc.customCashMillion === undefined) {
          acc.customCashMillion = r.cashBalanceMillion;
        }
        if (r.hasHoldingsColumn) {
          acc.hasCustomHoldingsColumn = true;
          acc.customHoldings = mergeHoldingsList([...acc.customHoldings, ...r.holdings]);
        }
        if (r.hasMarginLoanColumns) {
          acc.hasCustomLoansColumn = true;
          for (const loan of r.marginLoans ?? []) {
            acc.loansByKey.set(`custom:${marginLoanSignature(loan)}`, loan);
          }
        }
      }

      const kind: DetectedImportReportKind =
        customRes.detectedFormat === 'LONG'
          ? 'CUSTOM_LONG'
          : customRes.detectedFormat === 'EXTENDED'
            ? 'CUSTOM_EXTENDED'
            : 'CUSTOM_COMPACT';
      srcWarnings.push(...customRes.warnings.map((w) => `${src.name}: ${w}`));
      sourceBadges.push({
        id: src.id,
        name: src.name,
        kind,
        kindLabel: IMPORT_REPORT_KIND_LABELS[kind],
        rawRowCount: dataRowCount,
        accountCount: seenAccountsInSrc.size,
        warnings: customRes.warnings,
      });
    }

    allWarnings.push(...srcWarnings);
  }

  // Finalize merged rows across all uploaded sources
  const finalRows: ParsedClientImportRow[] = [];

  for (const acc of byAccount.values()) {
    // 1. Roll up holdings across sub-accounts (.01 + .10 + .20)
    const vbseRolledHoldings: ClientHolding[] = [];
    for (const [compoundKey, qty] of acc.subHoldingsMap.entries()) {
      if (qty <= 0) continue;
      const parts = compoundKey.split('|');
      const ticker = parts[parts.length - 1];
      vbseRolledHoldings.push({ ticker, quantity: qty });
    }
    const mergedHoldings = mergeHoldingsList([
      ...vbseRolledHoldings,
      ...acc.customHoldings,
    ]);
    const hasHoldingsColumn =
      acc.seenInHoldingsReport ||
      acc.hasCustomHoldingsColumn ||
      (batchHasVbseHoldingsReport && !anyVbseHoldingsTruncatedAt1000);

    // 2. Roll up Margin Account Status (Report 3)
    const subSnapshots = Array.from(acc.marginStatusBySubAcc.values());
    let cashBalanceMillion = acc.customCashMillion;
    let totalMarginDebtFromStatus = 0;
    let totalMarginAssets = 0;
    let netMarginEquity = 0;
    let totalAddCashReq = 0;
    let totalSellStockReq = 0;
    let minRatioPct: number | undefined;
    let highestWarningLevel = '';
    let callMarginLabel = '';
    let isCallMargin = false;

    if (subSnapshots.length > 0) {
      const totalCashVnd = subSnapshots.reduce((s, snap) => s + snap.cashVnd, 0);
      cashBalanceMillion = totalCashVnd >= 10_000 ? round2(totalCashVnd / 1_000_000) : 0;
      totalMarginDebtFromStatus = subSnapshots.reduce(
        (s, snap) => s + snap.totalDebtWithInterest,
        0
      );
      totalMarginAssets = subSnapshots.reduce((s, snap) => s + snap.totalAssets, 0);
      netMarginEquity = subSnapshots.reduce((s, snap) => s + snap.netEquity, 0);
      totalAddCashReq = subSnapshots.reduce((s, snap) => s + snap.addCashReq, 0);
      totalSellStockReq = subSnapshots.reduce((s, snap) => s + snap.sellStockReq, 0);

      for (const snap of subSnapshots) {
        if (typeof snap.ratioPct === 'number' && Number.isFinite(snap.ratioPct)) {
          if (minRatioPct === undefined || snap.ratioPct < minRatioPct) {
            minRatioPct = snap.ratioPct;
          }
        }
        if (snap.warningLevel && !highestWarningLevel) {
          highestWarningLevel = snap.warningLevel;
        }
        if (snap.isCallMargin) {
          isCallMargin = true;
          highestWarningLevel = snap.warningLevel || highestWarningLevel;
          const reqPart =
            snap.addCashReq > 0 ? ` (+${formatVndCompact(snap.addCashReq)})` : '';
          callMarginLabel = `Call Margin ${snap.warningLevel}${reqPart}`;
        }
      }
    }

    let marginRisk: ClientMarginRiskSnapshot | undefined;
    if (
      subSnapshots.length > 0 &&
      (totalMarginDebtFromStatus > 0 ||
        isCallMargin ||
        totalAddCashReq > 0 ||
        totalSellStockReq > 0 ||
        minRatioPct !== undefined)
    ) {
      marginRisk = {
        ...(minRatioPct !== undefined ? { ratioPct: minRatioPct } : {}),
        ...(highestWarningLevel ? { warningLevel: highestWarningLevel.slice(0, 32) } : {}),
        isCallMargin,
        addCashRequired: totalAddCashReq,
        sellStockRequired: totalSellStockReq,
        ...(totalMarginAssets > 0 ? { totalMarginAssets: Math.round(totalMarginAssets) } : {}),
        ...(Number.isFinite(netMarginEquity) && netMarginEquity !== 0
          ? { netMarginEquity: Math.round(netMarginEquity) }
          : {}),
      };
    }

    // 3. Roll up Margin Loan Tranches (Report 4) & stamp live Margin Ratio from Report 3
    let rawLoans = Array.from(acc.loansByKey.values());
    if (minRatioPct !== undefined && rawLoans.length > 0) {
      rawLoans = rawLoans.map((l) => ({
        ...l,
        currentMarginRatio: l.currentMarginRatio ?? minRatioPct,
      }));
    }
    const cappedLoans = capMarginLoansToFirestoreLimit(rawLoans);

    let hasMarginLoanColumns = false;
    let marginLoans: ClientMarginLoan[] | undefined;
    let fallbackSummaryLoan: ClientMarginLoan | undefined;
    let marginRatioOverridePct: number | undefined;

    if (cappedLoans.length > 0) {
      hasMarginLoanColumns = true;
      marginLoans = cappedLoans;
    } else if (subSnapshots.length > 0) {
      if (totalMarginDebtFromStatus <= 0) {
        hasMarginLoanColumns = true;
        marginLoans = [];
      } else {
        const summaryLoan: ClientMarginLoan = {
          loanType: batchHasVbseLoansReport
            ? 'Dư nợ Margin / Ứng mua T+'
            : 'Dư nợ Margin tổng hợp',
          disbursementDate: '',
          maturityDate: '',
          originalDebt: totalMarginDebtFromStatus,
          currentDebt: totalMarginDebtFromStatus,
          currentDueInterest: 0,
          estimatedDueInterest: 0,
          ...(minRatioPct !== undefined ? { currentMarginRatio: minRatioPct } : {}),
          renewalCount: 0,
        };
        if (batchHasVbseLoansReport) {
          hasMarginLoanColumns = true;
          marginLoans = [summaryLoan];
        } else {
          hasMarginLoanColumns = false;
          fallbackSummaryLoan = summaryLoan;
          marginRatioOverridePct = minRatioPct;
        }
      }
    } else if (
      acc.seenInLoansReport ||
      acc.hasCustomLoansColumn ||
      (batchHasVbseLoansReport && !anyVbseLoansTruncatedAt1000)
    ) {
      hasMarginLoanColumns = true;
      marginLoans = [];
    }

    // 4. Tier & Account Status enrichment
    let effectiveTier = acc.tier;
    if (!effectiveTier) {
      if (totalMarginAssets >= 5_000_000_000 || netMarginEquity >= 3_000_000_000) {
        effectiveTier = 'VIP';
      } else if (
        cappedLoans.some((l) => l.currentDebt > 0) ||
        totalMarginDebtFromStatus > 0
      ) {
        effectiveTier = 'MARGIN';
      }
    }

    let accountStatus = acc.accountStatus;
    if (isCallMargin && callMarginLabel) {
      accountStatus = accountStatus
        ? `${accountStatus} · ${callMarginLabel}`.slice(0, 60)
        : callMarginLabel.slice(0, 60);
    }

    const hasUrgentLoan = cappedLoans.some(
      (l) => typeof l.daysRemaining === 'number' && l.daysRemaining <= 7 && l.currentDebt > 0
    );
    const forceNeedsSupport = isCallMargin || hasUrgentLoan;

    finalRows.push({
      fullName: acc.fullName || acc.accountNumber,
      accountNumber: acc.accountNumber,
      ...(acc.phone ? { phone: acc.phone } : {}),
      ...(acc.gender ? { gender: acc.gender } : {}),
      ...(acc.birthDate ? { birthDate: acc.birthDate } : {}),
      ...(acc.email ? { email: acc.email } : {}),
      ...(acc.address ? { address: acc.address } : {}),
      ...(acc.openedDate ? { openedDate: acc.openedDate } : {}),
      ...(accountStatus ? { accountStatus } : {}),
      ...(effectiveTier ? { tier: effectiveTier } : {}),
      ...(acc.notes ? { notes: acc.notes } : {}),
      ...(cashBalanceMillion !== undefined ? { cashBalanceMillion } : {}),
      holdings: mergedHoldings,
      ...(marginLoans !== undefined ? { marginLoans } : {}),
      ...(marginRisk !== undefined ? { marginRisk } : {}),
      hasHoldingsColumn,
      hasMarginLoanColumns,
      ...(acc.isClosedOrRejected ? { isClosedOrRejected: true } : {}),
      ...(acc.isDormant ? { isDormant: true } : {}),
      ...(forceNeedsSupport ? { forceNeedsSupport: true } : {}),
      ...(marginRatioOverridePct !== undefined ? { marginRatioOverridePct } : {}),
      ...(fallbackSummaryLoan ? { fallbackSummaryLoan } : {}),
      sourceRowIndex: acc.sourceRowIndex,
    });
  }

  // Finalize Margin Sub-Account patches (.10 and explicitly margin-tracked sub-accounts; never .01 or non-margin .20)
  for (const [sub, cand] of candidateMarginHoldingsBySub.entries()) {
    const isDedicatedMarginSub =
      /\.10$/.test(sub) ||
      marginPatchesBySub.has(sub) ||
      (!/\.\d+$/.test(sub) && classifiedSources.length === 1);
    if (!isDedicatedMarginSub) continue;

    const patch = getOrCreateMarginPatch(sub, cand.baseAccount, cand.name);
    patch.hasHoldingsPatch = true;
    patch.holdings = Array.from(cand.byTicker.values());
    if (cand.pfAsOf) patch.pfAsOf = cand.pfAsOf;
  }

  for (const [sub, patch] of marginPatchesBySub.entries()) {
    if (
      !patch.hasHoldingsPatch &&
      batchHasVbseHoldingsReport &&
      !anyVbseHoldingsTruncatedAt1000
    ) {
      patch.hasHoldingsPatch = true;
      patch.holdings = [];
    }

    if (marginLoansBySub.has(sub)) {
      patch.hasLoansPatch = true;
      patch.loans = Array.from(marginLoansBySub.get(sub)!.values());
    } else if (
      !patch.hasLoansPatch &&
      batchHasVbseLoansReport &&
      !anyVbseLoansTruncatedAt1000
    ) {
      patch.hasLoansPatch = true;
      patch.loans = [];
    }

    const baseExtra = profileExtraByBaseAcc.get(patch.baseAccount);
    const mergedBase = byAccount.get(patch.baseAccount);
    if (mergedBase?.hasRealName && (!patch.name || patch.name === patch.baseAccount)) {
      patch.name = mergedBase.fullName;
    }
    if (baseExtra) {
      if (baseExtra.name && (!patch.name || patch.name === patch.baseAccount)) {
        patch.name = baseExtra.name;
      }
      if (baseExtra.broker && !patch.broker) patch.broker = baseExtra.broker;
      if (baseExtra.intro && !patch.intro) patch.intro = baseExtra.intro;
      if (baseExtra.phone && !patch.phone) patch.phone = baseExtra.phone;
      if (baseExtra.email && !patch.email) patch.email = baseExtra.email;
      if (baseExtra.contract && !patch.contract) patch.contract = baseExtra.contract;
      if (baseExtra.branch && !patch.branch) patch.branch = baseExtra.branch;
      if (baseExtra.pgd && !patch.pgd) patch.pgd = baseExtra.pgd;
      if (baseExtra.accStatus) patch.accStatus = baseExtra.accStatus;
      if (baseExtra.hdStatus && !patch.hdStatus) patch.hdStatus = baseExtra.hdStatus;
      if (baseExtra.feeGroup && !patch.feeGroup) patch.feeGroup = baseExtra.feeGroup;
      if (baseExtra.opened && !patch.opened) patch.opened = baseExtra.opened;
      patch.custAsOf = getVietnamDayKey();
    }
  }

  const oddLotCount = finalRows.reduce(
    (sum, r) => sum + r.holdings.filter((h) => h.quantity < ODD_LOT_THRESHOLD).length,
    0
  );

  const detectedFormat: 'COMPACT' | 'EXTENDED' | 'LONG' =
    anyProfileGroup || anyMarginGroup
      ? 'EXTENDED'
      : vbseChecklist.stockHoldings
        ? 'LONG'
        : 'COMPACT';

  return {
    rows: finalRows,
    warnings: allWarnings,
    detectedFormat,
    detectedGroups: {
      profile: anyProfileGroup,
      holdings: anyHoldingsGroup,
      marginLoans: anyMarginGroup,
    },
    oddLotCount,
    sourceBadges,
    vbseChecklist,
    marginSubAccountPatches: Array.from(marginPatchesBySub.values()),
    marginCatalogItems: Array.from(marginCatalogByCode.values()),
  };
}

/**
 * Single-matrix entry point (auto-detects all 4 VBSE reports as well as 3-col, 20-col, and 1-ticker-per-row tables).
 */
export function parseTableMatrixToClients(matrix: unknown[][]): ParseMatrixResult {
  return parseAndMergeImportSources([
    {
      id: 'single-source',
      name: 'Bảng dữ liệu',
      matrix,
    },
  ]);
}

function diffHoldings(
  prevHoldings: ClientHolding[],
  nextHoldings: ClientHolding[]
): ClientHoldingDelta {
  const prevMap = new Map(prevHoldings.map((h) => [h.ticker, h]));
  const nextMap = new Map(nextHoldings.map((h) => [h.ticker, h]));

  const addedTickers: string[] = [];
  const removedTickers: string[] = [];
  const changedTickers: string[] = [];

  for (const [ticker, nextH] of nextMap) {
    const prevH = prevMap.get(ticker);
    if (!prevH) {
      addedTickers.push(ticker);
    } else if (
      prevH.quantity !== nextH.quantity ||
      (prevH.avgCost ?? 0) !== (nextH.avgCost ?? 0)
    ) {
      changedTickers.push(ticker);
    }
  }

  for (const ticker of prevMap.keys()) {
    if (!nextMap.has(ticker)) {
      removedTickers.push(ticker);
    }
  }

  return { addedTickers, removedTickers, changedTickers };
}

function areMarginRisksEqual(
  a: ClientMarginRiskSnapshot | undefined,
  b: ClientMarginRiskSnapshot | undefined
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    (a.ratioPct ?? null) === (b.ratioPct ?? null) &&
    (a.warningLevel ?? '') === (b.warningLevel ?? '') &&
    a.isCallMargin === b.isCallMargin &&
    a.addCashRequired === b.addCashRequired &&
    a.sellStockRequired === b.sellStockRequired &&
    (a.totalMarginAssets ?? 0) === (b.totalMarginAssets ?? 0) &&
    (a.netMarginEquity ?? 0) === (b.netMarginEquity ?? 0)
  );
}

function sumCurrentLoansDebt(loans: ClientMarginLoan[] | undefined): number {
  if (!Array.isArray(loans)) return 0;
  return loans.reduce(
    (sum, l) => sum + (Number.isFinite(l.currentDebt) ? Math.max(0, l.currentDebt) : 0),
    0
  );
}

export function computeMarginSubAccountsUpsert(params: {
  patches: ParsedMarginSubAccountPatch[];
  parsedClientRows: ParsedClientImportRow[];
  existingAccounts: MarginSubAccount[];
  settings?: MarginGlobalSettings;
  catalog?: MarginCatalogItem[];
  skipOddLots?: boolean;
  nowIso: string;
}): MarginSubAccount[] {
  const settings = params.settings ?? DEFAULT_MARGIN_SETTINGS;
  const catalogByCode = new Map<string, MarginCatalogItem>();
  for (const item of params.catalog ?? []) {
    if (item?.code) {
      catalogByCode.set(item.code.trim().toUpperCase(), item);
    }
  }

  const existingBySub = new Map<string, MarginSubAccount>();
  for (const acc of params.existingAccounts) {
    if (acc.sub) {
      existingBySub.set(normalizeAccountNumber(acc.sub), acc);
    }
  }

  const rowByBase = new Map<string, ParsedClientImportRow>();
  for (const r of params.parsedClientRows) {
    const b = extractBaseAccountNumber(r.accountNumber);
    if (!rowByBase.has(b)) rowByBase.set(b, r);
  }

  const upserts: MarginSubAccount[] = [];
  const touchedSubs = new Set<string>();

  for (const patch of params.patches) {
    const cleanSub = normalizeAccountNumber(patch.sub);
    if (!cleanSub || /\.(00|01|80)$/.test(cleanSub)) continue;
    touchedSubs.add(cleanSub);

    const existing = existingBySub.get(cleanSub);
    const incomingHoldingsRaw = patch.hasHoldingsPatch ? (patch.holdings ?? []) : [];
    const incomingHoldingsFiltered = params.skipOddLots
      ? incomingHoldingsRaw.filter((h) => nz(h.S) + nz(h.S2) + nz(h.S4) >= ODD_LOT_THRESHOLD)
      : incomingHoldingsRaw;
    const incomingLoans = patch.hasLoansPatch ? (patch.loans ?? []) : [];

    const isFundedOrActive =
      incomingHoldingsFiltered.length > 0 ||
      incomingLoans.some((l) => nz(l.cur) > 0) ||
      (patch.C ?? 0) >= 10_000 ||
      (patch.C1 ?? 0) > 0 ||
      (patch.pendingBuyC3 ?? 0) > 0;

    if (!existing && !isFundedOrActive) {
      continue;
    }

    const baseAcc = patch.baseAccount || extractBaseAccountNumber(cleanSub);
    const baseRow = rowByBase.get(baseAcc);
    const baseTarget: MarginSubAccount = existing
      ? { ...existing }
      : {
          ...createBlankMarginSubAccount(
            settings,
            cleanSub,
            patch.name || baseRow?.fullName || baseAcc
          ),
          id: buildMarginSubAccountId(cleanSub),
          createdAt: params.nowIso,
        };

    // Merge holdings non-destructively (preserving custom MP / R / Rm / G if already entered)
    let nextHoldings = baseTarget.holdings.map((h) => ({ ...h }));
    if (patch.hasHoldingsPatch) {
      const prevByCode = new Map(
        baseTarget.holdings.map((h) => [h.code.trim().toUpperCase(), h])
      );
      nextHoldings = incomingHoldingsFiltered.slice(0, 150).map((inc) => {
        const code = inc.code.trim().toUpperCase();
        const prev = prevByCode.get(code);
        const cat = catalogByCode.get(code);
        if (prev) {
          return {
            ...prev,
            code,
            S: inc.S,
            S2: inc.S2 ?? prev.S2 ?? 0,
            S4: inc.S4 ?? prev.S4 ?? 0,
            G: inc.G ?? prev.G ?? cat?.G ?? null,
            cost: inc.cost ?? prev.cost ?? null,
            Q7adj: inc.Q7adj ?? prev.Q7adj ?? 0,
          };
        }
        return {
          ...inc,
          code,
          inDM: cat ? cat.inDM !== false : true,
          G: inc.G ?? cat?.G ?? null,
          MP: cat?.MP ?? null,
          R: cat?.R ?? settings.defR,
          Rm: cat?.Rm ?? settings.defRm,
          Rn: cat?.Rn ?? 0,
          Re: cat?.Re ?? 1,
          Q3: cat?.room ?? null,
          Q4: cat?.room ?? null,
          L7: cat?.L7 ?? null,
        };
      });
    }

    if (patch.pendingBuyC3 !== undefined) {
      nextHoldings = nextHoldings.map((h, idx) => ({
        ...h,
        C3: idx === 0 && patch.pendingBuyC3! > 0 ? patch.pendingBuyC3! : 0,
      }));
    }

    const nextLoans = patch.hasLoansPatch
      ? incomingLoans.slice(0, 100).map((l) => ({ ...l }))
      : baseTarget.loans;

    const nextAcc: MarginSubAccount = {
      ...baseTarget,
      sub: cleanSub,
      baseAccount: baseAcc,
      name: (patch.name && patch.name !== baseAcc ? patch.name : baseTarget.name) || baseRow?.fullName || baseAcc,
      ...(patch.broker || baseTarget.broker ? { broker: patch.broker || baseTarget.broker } : {}),
      ...(patch.intro || baseTarget.intro ? { intro: patch.intro || baseTarget.intro } : {}),
      ...(patch.phone || baseRow?.phone || baseTarget.phone
        ? { phone: patch.phone || baseRow?.phone || baseTarget.phone }
        : {}),
      ...(patch.email || baseRow?.email || baseTarget.email
        ? { email: patch.email || baseRow?.email || baseTarget.email }
        : {}),
      ...(patch.contract || baseTarget.contract
        ? { contract: patch.contract || baseTarget.contract }
        : {}),
      ...(patch.branch || baseTarget.branch ? { branch: patch.branch || baseTarget.branch } : {}),
      ...(patch.pgd || baseTarget.pgd ? { pgd: patch.pgd || baseTarget.pgd } : {}),
      ...(patch.accStatus || baseRow?.accountStatus || baseTarget.accStatus
        ? { accStatus: patch.accStatus || baseRow?.accountStatus || baseTarget.accStatus }
        : {}),
      ...(patch.hdStatus || baseTarget.hdStatus
        ? { hdStatus: patch.hdStatus || baseTarget.hdStatus }
        : {}),
      ...(patch.group || baseTarget.group ? { group: patch.group || baseTarget.group } : {}),
      ...(patch.feeGroup || baseTarget.feeGroup
        ? { feeGroup: patch.feeGroup || baseTarget.feeGroup }
        : {}),
      ...(patch.opened || baseTarget.opened ? { opened: patch.opened || baseTarget.opened } : {}),
      C: patch.C !== undefined ? patch.C : baseTarget.C,
      C1: patch.C1 !== undefined ? patch.C1 : baseTarget.C1,
      L1: patch.L1 !== undefined ? patch.L1 : (baseTarget.L1 ?? null),
      Rw: patch.Rw !== undefined ? patch.Rw : baseTarget.Rw,
      Rf: patch.Rf !== undefined ? patch.Rf : baseTarget.Rf,
      Rre: patch.Rre !== undefined ? patch.Rre : baseTarget.Rre,
      ...(patch.hasLoansPatch ? { I0m: null } : {}),
      holdings: nextHoldings,
      loans: nextLoans,
      ...(patch.custAsOf || baseTarget.custAsOf
        ? { custAsOf: patch.custAsOf || baseTarget.custAsOf }
        : {}),
      ...(patch.pfAsOf || baseTarget.pfAsOf ? { pfAsOf: patch.pfAsOf || baseTarget.pfAsOf } : {}),
      ...(patch.debtAsOf || baseTarget.debtAsOf
        ? { debtAsOf: patch.debtAsOf || baseTarget.debtAsOf }
        : {}),
    };

    if (!existing || JSON.stringify(existing) !== JSON.stringify(nextAcc)) {
      upserts.push(nextAcc);
    }
  }

  // Also enrich existing margin accounts when a customer profile report (Report 1) is imported alone
  for (const existing of params.existingAccounts) {
    const cleanSub = normalizeAccountNumber(existing.sub);
    if (touchedSubs.has(cleanSub)) continue;
    const baseAcc = existing.baseAccount || extractBaseAccountNumber(cleanSub);
    const baseRow = rowByBase.get(baseAcc);
    if (!baseRow) continue;

    const nextName = baseRow.fullName?.trim() || existing.name;
    const nextPhone = baseRow.phone || existing.phone;
    const nextEmail = baseRow.email || existing.email;
    const nextStatus = baseRow.accountStatus || existing.accStatus;
    if (
      nextName !== existing.name ||
      nextPhone !== existing.phone ||
      nextEmail !== existing.email ||
      nextStatus !== existing.accStatus
    ) {
      upserts.push({
        ...existing,
        name: nextName,
        ...(nextPhone ? { phone: nextPhone } : {}),
        ...(nextEmail ? { email: nextEmail } : {}),
        ...(nextStatus ? { accStatus: nextStatus } : {}),
        custAsOf: getVietnamDayKey(),
      });
    }
  }

  return upserts;
}

export function computeClientImportPlan(
  parsedRows: ParsedClientImportRow[],
  existingClients: ClientPortfolio[],
  options: {
    skipOddLots: boolean;
    removeMissingAccounts: boolean;
    skipClosedOrRejected?: boolean;
    onlyActiveOrFunded?: boolean;
    nowIso: string;
    existingMarginAccounts?: MarginSubAccount[];
    incomingMarginPatches?: ParsedMarginSubAccountPatch[];
    incomingMarginCatalog?: MarginCatalogItem[];
    marginSettings?: MarginGlobalSettings;
  }
): ClientImportPlan {
  const existingByExactAcc = new Map<string, ClientPortfolio>();
  const existingByBaseAcc = new Map<string, ClientPortfolio>();
  for (const c of existingClients) {
    const exact = normalizeAccountNumber(c.accountNumber);
    const base = extractBaseAccountNumber(c.accountNumber);
    existingByExactAcc.set(exact, c);
    if (!existingByBaseAcc.has(base)) {
      existingByBaseAcc.set(base, c);
    }
  }

  const items: ClientImportPlanItem[] = [];
  const toCreate: ClientPortfolio[] = [];
  const toUpdate: ClientPortfolio[] = [];
  let unchangedCount = 0;
  let skippedOddLotHoldingsCount = 0;
  let skippedClosedCount = 0;
  let skippedEmptyCount = 0;
  const importedBaseAccountSet = new Set<string>();
  const matchedExistingIds = new Set<string>();

  for (const row of parsedRows) {
    const acc = normalizeAccountNumber(row.accountNumber);
    const baseAcc = extractBaseAccountNumber(acc);

    const existingCandidate =
      existingByExactAcc.get(acc) ?? existingByBaseAcc.get(baseAcc);
    const existing =
      existingCandidate && !matchedExistingIds.has(existingCandidate.id)
        ? existingCandidate
        : undefined;

    const hasIncomingHoldings = row.hasHoldingsColumn !== false;
    const previewHoldings = hasIncomingHoldings
      ? options.skipOddLots
        ? row.holdings.filter((h) => h.quantity >= ODD_LOT_THRESHOLD)
        : row.holdings
      : (existing?.holdings ?? []);

    const effectiveLoansPreview = row.hasMarginLoanColumns
      ? (row.marginLoans ?? [])
      : row.fallbackSummaryLoan
        ? [row.fallbackSummaryLoan]
        : (existing?.marginLoans ?? []);

    const hasAnyAssets =
      previewHoldings.length > 0 ||
      effectiveLoansPreview.some((l) => l.currentDebt > 0 || l.originalDebt > 0) ||
      (row.cashBalanceMillion ?? existing?.cashBalanceMillion ?? 0) > 0;

    if (options.skipClosedOrRejected && row.isClosedOrRejected && !hasAnyAssets) {
      skippedClosedCount++;
      continue;
    }

    if (options.onlyActiveOrFunded && !hasAnyAssets) {
      const isActivelyTrading =
        !row.isDormant &&
        !row.isClosedOrRejected &&
        Boolean(
          row.accountStatus &&
            (row.accountStatus.includes('Đang hoạt động') ||
              row.accountStatus.includes('Mở mới'))
        );
      if (!isActivelyTrading) {
        skippedEmptyCount++;
        continue;
      }
    }

    importedBaseAccountSet.add(baseAcc);
    if (existing) {
      matchedExistingIds.add(existing.id);
    }

    const filteredHoldings = hasIncomingHoldings
      ? options.skipOddLots
        ? row.holdings.filter((h) => {
            const keep = h.quantity >= ODD_LOT_THRESHOLD;
            if (!keep) skippedOddLotHoldingsCount++;
            return keep;
          })
        : row.holdings
      : [];

    const mergedHoldings = mergeHoldingsList(filteredHoldings);
    const holdingTickers = mergedHoldings.map((h) => h.ticker);
    const incomingLoans = row.hasMarginLoanColumns
      ? capMarginLoansToFirestoreLimit(mergeMarginLoansList(row.marginLoans ?? []))
      : undefined;

    if (!existing) {
      const initialLoans =
        incomingLoans ?? (row.fallbackSummaryLoan ? [row.fallbackSummaryLoan] : []);
      const hasActiveMargin = initialLoans.some(
        (l) => l.currentDebt > 0 || l.originalDebt > 0
      );
      const initialDebt = sumCurrentLoansDebt(initialLoans);
      const initialCash = row.cashBalanceMillion ?? 0;
      const shouldRecordInitialDelta =
        holdingTickers.length > 0 || initialDebt > 0 || initialCash >= 1;
      const initialDelta: ClientImportSessionDelta | undefined = shouldRecordInitialDelta
        ? {
            recordedAt: options.nowIso,
            isNewClient: true,
            addedTickers: holdingTickers.slice(0, 30),
            removedTickers: [],
            changedTickers: [],
            marginDebtDelta: initialDebt,
            cashDeltaMillion: round2(initialCash),
          }
        : undefined;

      const created: ClientPortfolio = {
        id: buildClientDocumentId(acc),
        fullName: row.fullName.trim() || acc,
        accountNumber: acc,
        phone: row.phone ?? '',
        gender: row.gender ?? '',
        birthDate: row.birthDate ?? '',
        email: row.email ?? '',
        address: row.address ?? '',
        openedDate: row.openedDate ?? '',
        accountStatus: row.accountStatus ?? '',
        tier: row.tier ?? (hasActiveMargin ? 'MARGIN' : 'STANDARD'),
        supportStatus: row.forceNeedsSupport ? 'NEEDS_SUPPORT' : 'MONITORING',
        notes: row.notes ?? '',
        cashBalanceMillion: initialCash,
        holdings: mergedHoldings,
        holdingTickers,
        marginLoans: initialLoans,
        ...(row.marginRisk ? { marginRisk: row.marginRisk } : {}),
        ...(initialDelta ? { lastImportDelta: initialDelta } : {}),
        lastImportedAt: options.nowIso,
        lastContactedAt: '',
        createdAt: options.nowIso,
      };
      toCreate.push(created);
      items.push({
        action: 'CREATE',
        record: created,
        delta: {
          addedTickers: holdingTickers,
          removedTickers: [],
          changedTickers: [],
        },
      });
    } else {
      const nextHoldings = hasIncomingHoldings ? mergedHoldings : existing.holdings;
      const nextHoldingTickers = hasIncomingHoldings
        ? holdingTickers
        : existing.holdingTickers;
      const delta = diffHoldings(existing.holdings, nextHoldings);

      const nextFullName = row.fullName.trim() || existing.fullName;
      const nextPhone =
        row.phone !== undefined && row.phone !== '' ? row.phone : existing.phone;
      const nextGender =
        row.gender !== undefined && row.gender !== ''
          ? row.gender
          : (existing.gender ?? '');
      const nextBirthDate =
        row.birthDate !== undefined && row.birthDate !== ''
          ? row.birthDate
          : (existing.birthDate ?? '');
      const nextEmail =
        row.email !== undefined && row.email !== '' ? row.email : (existing.email ?? '');
      const nextAddress =
        row.address !== undefined && row.address !== ''
          ? row.address
          : (existing.address ?? '');
      const nextOpenedDate =
        row.openedDate !== undefined && row.openedDate !== ''
          ? row.openedDate
          : (existing.openedDate ?? '');
      const nextAccountStatus =
        row.accountStatus !== undefined && row.accountStatus !== ''
          ? row.accountStatus
          : (existing.accountStatus ?? '');

      let nextMarginLoans: ClientMarginLoan[];
      if (incomingLoans !== undefined) {
        nextMarginLoans = incomingLoans;
      } else if (row.fallbackSummaryLoan) {
        const prevLoans = existing.marginLoans ?? [];
        const hasDetailedPrevLoans = prevLoans.some(
          (l) => Boolean(l.maturityDate) || l.loanType.includes('#')
        );
        if (hasDetailedPrevLoans) {
          nextMarginLoans =
            row.marginRatioOverridePct !== undefined
              ? prevLoans.map((l) => ({
                  ...l,
                  currentMarginRatio: row.marginRatioOverridePct,
                }))
              : prevLoans;
        } else {
          nextMarginLoans = [row.fallbackSummaryLoan];
        }
      } else {
        nextMarginLoans = existing.marginLoans ?? [];
      }

      const hasActiveMargin = nextMarginLoans.some(
        (l) => l.currentDebt > 0 || l.originalDebt > 0
      );
      let nextTier: ClientTier = existing.tier;
      if (row.tier === 'VIP' || existing.tier === 'VIP') {
        nextTier = 'VIP';
      } else if (row.tier) {
        nextTier = row.tier;
      } else if (existing.tier === 'STANDARD' && hasActiveMargin) {
        nextTier = 'MARGIN';
      }

      const nextSupportStatus: ClientSupportStatus =
        row.forceNeedsSupport && existing.supportStatus === 'MONITORING'
          ? 'NEEDS_SUPPORT'
          : existing.supportStatus;

      const nextNotes =
        row.notes !== undefined && row.notes !== '' ? row.notes : existing.notes;
      const nextCash =
        row.cashBalanceMillion !== undefined
          ? row.cashBalanceMillion
          : existing.cashBalanceMillion;

      const nextMarginRisk: ClientMarginRiskSnapshot | undefined =
        row.marginRisk !== undefined
          ? row.marginRisk
          : row.hasMarginLoanColumns && !hasActiveMargin
            ? undefined
            : existing.marginRisk;

      const prevDebt = sumCurrentLoansDebt(existing.marginLoans);
      const nextDebt = sumCurrentLoansDebt(nextMarginLoans);
      const marginDebtDelta = roundMoney(nextDebt - prevDebt);
      const cashDeltaMillion = round2(nextCash - existing.cashBalanceMillion);
      const hasPortfolioMovement =
        delta.addedTickers.length > 0 ||
        delta.removedTickers.length > 0 ||
        delta.changedTickers.length > 0 ||
        Math.abs(marginDebtDelta) >= 100_000 ||
        Math.abs(cashDeltaMillion) >= 1;

      const nowDayKey = getVietnamDayKey(new Date(options.nowIso));
      const prevDeltaDayKey = existing.lastImportDelta?.recordedAt
        ? getVietnamDayKey(new Date(existing.lastImportDelta.recordedAt))
        : '';

      let nextImportDelta: ClientImportSessionDelta | undefined = existing.lastImportDelta;
      if (hasPortfolioMovement) {
        nextImportDelta = {
          recordedAt: options.nowIso,
          addedTickers: delta.addedTickers.slice(0, 30),
          removedTickers: delta.removedTickers.slice(0, 30),
          changedTickers: delta.changedTickers.slice(0, 30),
          marginDebtDelta,
          cashDeltaMillion,
        };
      } else if (prevDeltaDayKey && prevDeltaDayKey !== nowDayKey && hasIncomingHoldings) {
        nextImportDelta = undefined;
      }

      const isChanged =
        acc !== existing.accountNumber ||
        delta.addedTickers.length > 0 ||
        delta.removedTickers.length > 0 ||
        delta.changedTickers.length > 0 ||
        nextFullName !== existing.fullName ||
        nextPhone !== existing.phone ||
        nextGender !== (existing.gender ?? '') ||
        nextBirthDate !== (existing.birthDate ?? '') ||
        nextEmail !== (existing.email ?? '') ||
        nextAddress !== (existing.address ?? '') ||
        nextOpenedDate !== (existing.openedDate ?? '') ||
        nextAccountStatus !== (existing.accountStatus ?? '') ||
        !areMarginLoansEqual(existing.marginLoans, nextMarginLoans) ||
        !areMarginRisksEqual(existing.marginRisk, nextMarginRisk) ||
        nextTier !== existing.tier ||
        nextSupportStatus !== existing.supportStatus ||
        nextNotes !== existing.notes ||
        nextCash !== existing.cashBalanceMillion;

      const updated: ClientPortfolio = {
        ...existing,
        fullName: nextFullName,
        accountNumber: acc,
        phone: nextPhone,
        gender: nextGender,
        birthDate: nextBirthDate,
        email: nextEmail,
        address: nextAddress,
        openedDate: nextOpenedDate,
        accountStatus: nextAccountStatus,
        tier: nextTier,
        supportStatus: nextSupportStatus,
        notes: nextNotes,
        cashBalanceMillion: nextCash,
        holdings: nextHoldings,
        holdingTickers: nextHoldingTickers,
        marginLoans: nextMarginLoans,
        marginRisk: nextMarginRisk,
        lastImportDelta: nextImportDelta,
        lastImportedAt: options.nowIso,
      };
      if (!nextMarginRisk) {
        delete updated.marginRisk;
      }
      if (!nextImportDelta) {
        delete updated.lastImportDelta;
      }

      if (isChanged) {
        toUpdate.push(updated);
        items.push({
          action: 'UPDATE',
          record: updated,
          delta,
        });
      } else {
        unchangedCount++;
        items.push({
          action: 'UNCHANGED',
          record: existing,
          delta,
        });
      }
    }
  }

  const toDeleteIds = options.removeMissingAccounts
    ? existingClients
        .filter(
          (c) =>
            !matchedExistingIds.has(c.id) &&
            !importedBaseAccountSet.has(extractBaseAccountNumber(c.accountNumber))
        )
        .map((c) => c.id)
    : [];

  const marginSubAccountsToUpsert =
    options.incomingMarginPatches && options.incomingMarginPatches.length > 0
      ? computeMarginSubAccountsUpsert({
          patches: options.incomingMarginPatches,
          parsedClientRows: parsedRows,
          existingAccounts: options.existingMarginAccounts ?? [],
          settings: options.marginSettings,
          catalog: options.incomingMarginCatalog,
          skipOddLots: options.skipOddLots,
          nowIso: options.nowIso,
        })
      : options.existingMarginAccounts && options.existingMarginAccounts.length > 0
        ? computeMarginSubAccountsUpsert({
            patches: [],
            parsedClientRows: parsedRows,
            existingAccounts: options.existingMarginAccounts,
            settings: options.marginSettings,
            catalog: options.incomingMarginCatalog,
            skipOddLots: options.skipOddLots,
            nowIso: options.nowIso,
          })
        : [];

  return {
    items,
    toCreate,
    toUpdate,
    unchangedCount,
    toDeleteIds,
    skippedOddLotHoldingsCount,
    skippedClosedCount,
    skippedEmptyCount,
    marginSubAccountsToUpsert,
    marginCatalogToMerge: options.incomingMarginCatalog ?? [],
  };
}

export function buildRecommendationByTickerMap(
  recommendations: Recommendation[]
): Map<string, Recommendation> {
  const map = new Map<string, Recommendation>();
  // Prefer OPEN recommendations first, then most recent createdAt
  const sorted = [...recommendations].sort((a, b) => {
    if (a.status === 'OPEN' && b.status !== 'OPEN') return -1;
    if (b.status === 'OPEN' && a.status !== 'OPEN') return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
  for (const rec of sorted) {
    const key = rec.ticker.trim().toUpperCase();
    if (!map.has(key)) {
      map.set(key, rec);
    }
  }
  return map;
}

export function buildTickerHoldersGroups(
  clients: ClientPortfolio[],
  recommendations: Recommendation[],
  options: { hideOddLots: boolean }
): TickerHoldersGroup[] {
  const recMap = buildRecommendationByTickerMap(recommendations);
  const groupMap = new Map<string, TickerHoldersGroup>();

  for (const client of clients) {
    for (const holding of client.holdings) {
      if (options.hideOddLots && holding.quantity < ODD_LOT_THRESHOLD) continue;
      const ticker = holding.ticker.trim().toUpperCase();
      let group = groupMap.get(ticker);
      if (!group) {
        group = {
          ticker,
          instrumentKind: classifySecurityTicker(ticker),
          totalShares: 0,
          holdersCount: 0,
          holders: [],
          matchedRecommendation: recMap.get(ticker) ?? null,
        };
        groupMap.set(ticker, group);
      }
      group.totalShares += holding.quantity;
      group.holdersCount += 1;
      group.holders.push({
        client,
        quantity: holding.quantity,
        avgCost: holding.avgCost,
      });
    }
  }

  const groups = Array.from(groupMap.values());
  for (const g of groups) {
    g.holders.sort((a, b) => b.quantity - a.quantity);
  }

  // Sort: matched recommendations first (OPEN/STOP_LOSS/TARGET_HIT), then most holders, then total shares
  groups.sort((a, b) => {
    const aMatched = a.matchedRecommendation ? 1 : 0;
    const bMatched = b.matchedRecommendation ? 1 : 0;
    if (bMatched !== aMatched) return bMatched - aMatched;
    if (b.holdersCount !== a.holdersCount) return b.holdersCount - a.holdersCount;
    if (b.totalShares !== a.totalShares) return b.totalShares - a.totalShares;
    return a.ticker.localeCompare(b.ticker);
  });

  return groups;
}

export function getClientMatchedRecommendations(
  client: ClientPortfolio,
  recByTicker: Map<string, Recommendation>,
  hideOddLots: boolean
): Array<{ holding: ClientHolding; recommendation: Recommendation }> {
  const result: Array<{ holding: ClientHolding; recommendation: Recommendation }> = [];
  for (const holding of client.holdings) {
    if (hideOddLots && holding.quantity < ODD_LOT_THRESHOLD) continue;
    const rec = recByTicker.get(holding.ticker.toUpperCase());
    if (rec) {
      result.push({ holding, recommendation: rec });
    }
  }
  return result;
}

export function generateClientCareMessage(
  client: ClientPortfolio,
  recByTicker: Map<string, Recommendation>,
  hideOddLots: boolean
): string {
  const visibleHoldings = hideOddLots
    ? client.holdings.filter((h) => h.quantity >= ODD_LOT_THRESHOLD)
    : client.holdings;
  const matched = getClientMatchedRecommendations(client, recByTicker, hideOddLots);

  const lines: string[] = [
    `Chào anh/chị ${client.fullName}, em Hoàng Dự gửi cập nhật nhanh danh mục tài khoản ${client.accountNumber}:`,
  ];

  if (matched.length > 0) {
    lines.push('');
    lines.push('Các mã đang nằm trong danh mục theo dõi khuyến nghị:');
    for (const { holding, recommendation: rec } of matched) {
      const statusLabel =
        rec.status === 'TARGET_HIT'
          ? 'Đã chạm mục tiêu chốt lời'
          : rec.status === 'STOP_LOSS'
            ? 'Đã chạm ngưỡng cắt lỗ – cần xử lý quản trị rủi ro'
            : `Đang mở (${rec.action})`;
      lines.push(
        `- ${holding.ticker} (${holding.quantity.toLocaleString('vi-VN')} cp): ${statusLabel}. Giá hiện tại ${rec.currentPrice.toFixed(2)} · Mục tiêu ${rec.targetPrice.toFixed(2)} · Cắt lỗ ${rec.stopLossPrice.toFixed(2)}.`
      );
    }
  } else if (visibleHoldings.length > 0) {
    lines.push('');
    lines.push(
      `Danh mục hiện nắm: ${visibleHoldings
        .slice(0, 6)
        .map((h) => `${h.ticker} (${h.quantity.toLocaleString('vi-VN')} cp)`)
        .join(', ')}.`
    );
  }

  const marginSummary = summarizeClientMarginLoans(client);
  if (marginSummary.totalCurrentDebt > 0) {
    lines.push('');
    const dueInfo =
      marginSummary.minDaysRemaining !== null
        ? marginSummary.minDaysRemaining < 0
          ? ` (có khoản quá hạn ${Math.abs(marginSummary.minDaysRemaining)} ngày)`
          : marginSummary.minDaysRemaining === 0
            ? ' (đáo hạn hôm nay)'
            : marginSummary.minDaysRemaining <= 7
              ? ` (sắp đến hạn trong ${marginSummary.minDaysRemaining} ngày)`
              : ` (còn ${marginSummary.minDaysRemaining} ngày đến hạn)`
        : '';
    lines.push(
      `Lưu ý Margin: Dư nợ hiện tại ${formatVndFull(marginSummary.totalCurrentDebt)} (${formatVndReadable(marginSummary.totalCurrentDebt)})${dueInfo}.`
    );
  }

  lines.push('');
  lines.push(
    'Anh/chị cần em đánh giá điểm mua/bán, cơ cấu tỷ trọng hoặc hỗ trợ gia hạn margin cứ nhắn lại để em xử lý kịp thời nhé!'
  );

  return lines.join('\n');
}

export function generateTickerAlertMessage(
  ticker: string,
  recommendation: Recommendation | null,
  holdersCount: number
): string {
  if (recommendation) {
    const statusText =
      recommendation.status === 'TARGET_HIT'
        ? 'đã đạt vùng chốt lời mục tiêu'
        : recommendation.status === 'STOP_LOSS'
          ? 'đã vi phạm ngưỡng cắt lỗ, cần ưu tiên quản trị rủi ro'
          : `đang giao dịch quanh ${recommendation.currentPrice.toFixed(2)} (Mục tiêu ${recommendation.targetPrice.toFixed(2)} / Cắt lỗ ${recommendation.stopLossPrice.toFixed(2)})`;
    return `[Cập nhật ${ticker} – Hoàng Dự]\nAnh/chị đang nắm giữ ${ticker} lưu ý: Cổ phiếu ${statusText}.\nVùng giá theo dõi: ${recommendation.buyZoneMin.toFixed(2)} – ${recommendation.buyZoneMax.toFixed(2)}.\nAnh/chị nhắn lại để em hỗ trợ kế hoạch hành động phù hợp tỷ trọng tài khoản nhé!`;
  }
  return `[Cập nhật ${ticker} – Hoàng Dự]\nGửi anh/chị đang nắm giữ mã ${ticker} (${holdersCount} tài khoản trong nhóm theo dõi): Anh/chị cần em cập nhật diễn biến kỹ thuật và vùng hỗ trợ/kháng cự mới nhất của ${ticker} trong phiên hôm nay cứ phản hồi lại để em hỗ trợ ngay nhé!`;
}

export function calculateHoldingUnrealizedPct(
  avgCost: number | undefined,
  currentPrice: number | undefined
): number | null {
  if (
    typeof avgCost !== 'number' ||
    typeof currentPrice !== 'number' ||
    !Number.isFinite(avgCost) ||
    !Number.isFinite(currentPrice) ||
    avgCost <= 0 ||
    currentPrice <= 0
  ) {
    return null;
  }
  return Math.round(((currentPrice - avgCost) / avgCost) * 1000) / 10;
}

export function getClientInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'KH';
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const secondLast = parts[parts.length - 2];
  const last = parts[parts.length - 1];
  return `${secondLast[0] ?? ''}${last[0] ?? ''}`.toUpperCase();
}

export function computeHoldingVolumeSharePct(
  quantity: number,
  totalShares: number
): number {
  if (
    !Number.isFinite(quantity) ||
    !Number.isFinite(totalShares) ||
    quantity <= 0 ||
    totalShares <= 0
  ) {
    return 0;
  }
  return Math.min(100, Math.round((quantity / totalShares) * 1000) / 10);
}

// ===============================================================
// 6 Display Upgrades Helpers (Instrument Type, Call Margin, Loan Ledger,
// Lifecycle Segments, Import Session Deltas, & Live Stock NAV Valuation)
// ===============================================================

export const SECURITY_INSTRUMENT_LABELS: Record<SecurityInstrumentKind, string> = {
  STOCK: 'Cổ phiếu',
  CW: 'Chứng quyền',
  BOND: 'Trái phiếu',
  ETF: 'Chứng chỉ quỹ ETF',
};

export const SECURITY_INSTRUMENT_SHORT_LABELS: Record<SecurityInstrumentKind, string> = {
  STOCK: 'CP',
  CW: 'CW',
  BOND: 'TP',
  ETF: 'ETF',
};

export function classifySecurityTicker(rawTicker: string): SecurityInstrumentKind {
  const ticker = (rawTicker ?? '').trim().toUpperCase();
  if (!ticker) return 'STOCK';
  if (/^(E1VF[A-Z0-9]{2,8}|FUE[A-Z0-9]{3,9})$/.test(ticker)) {
    return 'ETF';
  }
  if (/^C[A-Z]{3}\d{4}$/.test(ticker)) {
    return 'CW';
  }
  if (/^[A-Z]{2,5}\d{5,9}$/.test(ticker) || ticker.length >= 9) {
    return 'BOND';
  }
  return 'STOCK';
}

export function getEffectiveClientMarginRatioPct(
  client: Pick<ClientPortfolio, 'marginRisk' | 'marginLoans' | 'lastImportedAt'>,
  now: Date = new Date()
): number | null {
  if (
    typeof client.marginRisk?.ratioPct === 'number' &&
    Number.isFinite(client.marginRisk.ratioPct) &&
    client.marginRisk.ratioPct !== 0
  ) {
    return client.marginRisk.ratioPct;
  }
  return summarizeClientMarginLoans(client, now).lowestMarginRatio;
}

export type MarginRatioTone = 'danger' | 'warning' | 'safe' | 'neutral';

export function getMarginRatioTone(ratioPct: number | null | undefined): MarginRatioTone {
  if (typeof ratioPct !== 'number' || !Number.isFinite(ratioPct)) {
    return 'neutral';
  }
  if (ratioPct < 35) return 'danger';
  if (ratioPct < 40) return 'warning';
  return 'safe';
}

export function isClientCallMarginOrLowRatio(
  client: Pick<ClientPortfolio, 'marginRisk' | 'marginLoans' | 'lastImportedAt' | 'accountStatus'>,
  now: Date = new Date()
): boolean {
  if (client.marginRisk?.isCallMargin) return true;
  if ((client.marginRisk?.addCashRequired ?? 0) > 0) return true;
  if ((client.marginRisk?.sellStockRequired ?? 0) > 0) return true;
  if (client.accountStatus && /call\s*margin/i.test(client.accountStatus)) return true;

  const summary = summarizeClientMarginLoans(client, now);
  const ratio = getEffectiveClientMarginRatioPct(client, now);
  if (ratio !== null && ratio < 40 && summary.totalCurrentDebt > 0) {
    return true;
  }
  return false;
}

export type ClientLifecycleSegment = 'ACTIVE' | 'NEW' | 'DORMANT_WITH_STOCKS' | 'OTHER';

export function classifyClientLifecycleSegment(
  client: Pick<ClientPortfolio, 'accountStatus' | 'holdings'>,
  hideOddLots = false
): ClientLifecycleSegment {
  const status = (client.accountStatus ?? '').toLowerCase();
  const visibleHoldings = hideOddLots
    ? client.holdings.filter((h) => h.quantity >= ODD_LOT_THRESHOLD)
    : client.holdings;

  if (status.includes('mở mới') || status.includes('mo moi') || status.includes('new')) {
    return 'NEW';
  }
  if (status.includes('ngủ đông') || status.includes('ngu dong') || status.includes('sleeping')) {
    return visibleHoldings.length > 0 ? 'DORMANT_WITH_STOCKS' : 'OTHER';
  }
  if (status.includes('đang hoạt động') || status.includes('hoạt động') || !status) {
    return 'ACTIVE';
  }
  return 'OTHER';
}

export function hasRecentPortfolioDelta(
  client: Pick<ClientPortfolio, 'lastImportDelta'>
): boolean {
  const d = client.lastImportDelta;
  if (!d) return false;
  return Boolean(
    d.isNewClient ||
      d.addedTickers.length > 0 ||
      d.removedTickers.length > 0 ||
      d.changedTickers.length > 0 ||
      Math.abs(d.marginDebtDelta) >= 100_000 ||
      Math.abs(d.cashDeltaMillion) >= 1
  );
}

export interface ClientStockNavEstimate {
  totalStockNavVnd: number;
  pricedHoldingsCount: number;
  totalHoldingsCount: number;
  byTickerVnd: Record<string, { priceVnd: number; valueVnd: number; weightPct: number }>;
}

/**
 * Computes real-time market valuation (VND) of a client's holdings using live market quotes (VND/share)
 * and falling back to active Recommendations (which store thousand-VND prices, e.g. 28.5 -> 28,500 VND).
 */
export function estimateClientStockNavVnd(
  holdings: ClientHolding[],
  quoteVndByTicker: Record<string, number>,
  recByTicker?: Map<string, Recommendation>,
  hideOddLots = false
): ClientStockNavEstimate {
  const visible = hideOddLots
    ? holdings.filter((h) => h.quantity >= ODD_LOT_THRESHOLD)
    : holdings;

  let totalStockNavVnd = 0;
  let pricedHoldingsCount = 0;
  const rawValues: Array<{ ticker: string; priceVnd: number; valueVnd: number }> = [];

  for (const h of visible) {
    const ticker = h.ticker.trim().toUpperCase();
    let priceVnd = quoteVndByTicker[ticker];
    if (!(typeof priceVnd === 'number' && Number.isFinite(priceVnd) && priceVnd > 0)) {
      const rec = recByTicker?.get(ticker);
      if (rec && Number.isFinite(rec.currentPrice) && rec.currentPrice > 0) {
        priceVnd = Math.round(rec.currentPrice * 1000);
      } else if (typeof h.avgCost === 'number' && Number.isFinite(h.avgCost) && h.avgCost > 0) {
        priceVnd = h.avgCost < 1000 ? Math.round(h.avgCost * 1000) : Math.round(h.avgCost);
      } else {
        priceVnd = 0;
      }
    }

    if (priceVnd > 0) {
      const valueVnd = Math.round(h.quantity * priceVnd);
      totalStockNavVnd += valueVnd;
      pricedHoldingsCount++;
      rawValues.push({ ticker, priceVnd, valueVnd });
    }
  }

  const byTickerVnd: Record<string, { priceVnd: number; valueVnd: number; weightPct: number }> =
    {};
  for (const item of rawValues) {
    byTickerVnd[item.ticker] = {
      priceVnd: item.priceVnd,
      valueVnd: item.valueVnd,
      weightPct:
        totalStockNavVnd > 0
          ? Math.round((item.valueVnd / totalStockNavVnd) * 1000) / 10
          : 0,
    };
  }

  return {
    totalStockNavVnd,
    pricedHoldingsCount,
    totalHoldingsCount: visible.length,
    byTickerVnd,
  };
}

export type LoanLedgerUrgency = 'overdue' | 'due_7d' | 'due_30d' | 'normal';

export interface MarginLoanLedgerItem {
  key: string;
  client: ClientPortfolio;
  loan: ClientMarginLoan;
  loanIndex: number;
  label: string;
  effectiveDaysRemaining: number | null;
  urgency: LoanLedgerUrgency;
  isHighRenewal: boolean;
  ratioPct: number | null;
}

export function buildAllMarginLoanLedgerItems(
  clients: ClientPortfolio[],
  now: Date = new Date()
): MarginLoanLedgerItem[] {
  const items: MarginLoanLedgerItem[] = [];

  for (const client of clients) {
    const loans = Array.isArray(client.marginLoans) ? client.marginLoans : [];
    const clientRatio = getEffectiveClientMarginRatioPct(client, now);

    loans.forEach((loan, idx) => {
      if (loan.currentDebt <= 0 && loan.originalDebt <= 0) return;
      const days = getEffectiveLoanDaysRemaining(loan, client.lastImportedAt, now);
      let urgency: LoanLedgerUrgency = 'normal';
      if (days !== null) {
        if (days < 0) urgency = 'overdue';
        else if (days <= 7) urgency = 'due_7d';
        else if (days <= 30) urgency = 'due_30d';
      }
      const ratioPct =
        typeof loan.currentMarginRatio === 'number' &&
        Number.isFinite(loan.currentMarginRatio) &&
        loan.currentMarginRatio !== 0
          ? loan.currentMarginRatio
          : clientRatio;

      items.push({
        key: `${client.id}-loan-${idx}`,
        client,
        loan,
        loanIndex: idx,
        label: formatLoanTypeLabel(loan.loanType, idx),
        effectiveDaysRemaining: days,
        urgency,
        isHighRenewal: (loan.renewalCount ?? 0) >= 2,
        ratioPct,
      });
    });
  }

  const urgencyOrder: Record<LoanLedgerUrgency, number> = {
    overdue: 0,
    due_7d: 1,
    due_30d: 2,
    normal: 3,
  };

  items.sort((a, b) => {
    const ua = urgencyOrder[a.urgency];
    const ub = urgencyOrder[b.urgency];
    if (ua !== ub) return ua - ub;
    const da = a.effectiveDaysRemaining ?? 99999;
    const db = b.effectiveDaysRemaining ?? 99999;
    if (da !== db) return da - db;
    if (a.isHighRenewal !== b.isHighRenewal) return a.isHighRenewal ? -1 : 1;
    return b.loan.currentDebt - a.loan.currentDebt;
  });

  return items;
}

export function generateCallMarginWarningMessage(client: ClientPortfolio): string {
  const ratio = getEffectiveClientMarginRatioPct(client);
  const risk = client.marginRisk;
  const ratioStr =
    ratio !== null ? `${ratio.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%` : 'dưới ngưỡng quy định';
  const warnStr = risk?.warningLevel ? ` (${risk.warningLevel})` : '';
  const lines = [
    `[Cảnh báo Tỷ lệ Ký quỹ – VBSE]`,
    `Chào anh/chị ${client.fullName}, em Hoàng Dự xin thông báo nhanh về tài khoản Margin ${client.accountNumber}:`,
    `- Tỷ lệ ký quỹ hiện tại: ${ratioStr}${warnStr}.`,
  ];
  if (risk && risk.addCashRequired > 0) {
    lines.push(
      `- Số tiền cần nộp bổ sung dự kiến: ${formatVndFull(risk.addCashRequired)} (${formatVndReadable(risk.addCashRequired)}).`
    );
  }
  if (risk && risk.sellStockRequired > 0) {
    lines.push(
      `- Hoặc giá trị chứng khoán cần bán hạ tỷ trọng tương ứng: ${formatVndFull(risk.sellStockRequired)} (${formatVndReadable(risk.sellStockRequired)}).`
    );
  }
  lines.push(
    `Anh/chị phản hồi sớm giúp em để mình chủ động nộp tiền hoặc cơ cấu mã tối ưu, tránh rủi ro bị xử lý tự động nhé!`
  );
  return lines.join('\n');
}

export function generateSingleLoanMaturityMessage(
  client: ClientPortfolio,
  loan: ClientMarginLoan,
  effectiveDaysRemaining: number | null
): string {
  const dueText =
    effectiveDaysRemaining === null
      ? loan.maturityDate
        ? `đáo hạn ngày ${loan.maturityDate}`
        : 'đang theo dõi kỳ hạn'
      : effectiveDaysRemaining < 0
        ? `đã quá hạn ${Math.abs(effectiveDaysRemaining)} ngày (hạn ${loan.maturityDate || '—'})`
        : effectiveDaysRemaining === 0
          ? `đáo hạn ngay hôm nay (${loan.maturityDate || '—'})`
          : `còn ${effectiveDaysRemaining} ngày đến hạn (${loan.maturityDate || '—'})`;

  const renewNote =
    loan.renewalCount >= 2
      ? `\n- Lưu ý: Món vay này đã gia hạn ${loan.renewalCount} lần, cần kiểm tra điều kiện gia hạn tiếp hoặc thu xếp tất toán/đảo nợ.`
      : loan.renewalCount === 1
        ? `\n- Món vay đã gia hạn 1 lần.`
        : '';

  return [
    `[Nhắc lịch Đáo hạn Margin – VBSE]`,
    `Chào anh/chị ${client.fullName}, em Hoàng Dự gửi thông tin món vay ký quỹ trên TK ${client.accountNumber}:`,
    `- Khoản vay: ${loan.loanType}${loan.disbursementDate ? ` (giải ngân ${loan.disbursementDate})` : ''}.`,
    `- Dư nợ gốc còn lại: ${formatVndFull(loan.currentDebt)}${loan.currentDueInterest > 0 ? ` · Lãi/phí tạm tính: ${formatVndFull(loan.currentDueInterest)}` : ''}.`,
    `- Thời hạn: ${dueText}.${renewNote}`,
    `Anh/chị nhắn lại giúp em để em hỗ trợ thủ tục gia hạn hoặc phương án tất toán/cơ cấu thuận tiện nhất nhé!`,
  ].join('\n');
}

