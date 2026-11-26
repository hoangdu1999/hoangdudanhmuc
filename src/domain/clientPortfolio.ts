import {
  ClientHolding,
  ClientHoldingDelta,
  ClientImportPlan,
  ClientImportPlanItem,
  ClientMarginLoan,
  ClientMarginSummary,
  ClientPortfolio,
  ClientSupportStatus,
  ClientTier,
  ParsedClientImportRow,
  Recommendation,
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
      loan.currentMarginRatio > 0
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
    if (!/^[A-Z0-9]{2,6}$/.test(ticker)) continue;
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
    .split(/[;\n|]+|,(?=\s*[A-Za-z0-9]{2,6}\s*[:=\-])/)
    .map((t) => t.trim())
    .filter(Boolean);

  const parsed: ClientHolding[] = [];

  for (const token of tokens) {
    // Match: TICKER [:|-|=|space] QUANTITY [optional @avgCost or (avgCost)]
    const match = token.match(
      /^([A-Za-z0-9]{2,6})\s*(?:[:=\-]|\s+)\s*([0-9][0-9.,]*)(?:\s*(?:@|\()\s*([0-9][0-9.,]*)\s*\)?)?$/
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

/**
 * Parses clipboard-pasted TSV (from Excel/Google Sheets) or CSV text into a 2D cell matrix.
 */
export function parsePastedTextToMatrix(text: string): string[][] {
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length === 0) return [];

  // Detect delimiter: tabs from Excel/Sheets take priority
  const firstLine = lines[0];
  const hasTabs = lines.some((l) => l.includes('\t'));
  const delimiter = hasTabs ? '\t' : firstLine.includes(',') ? ',' : '\t';

  if (delimiter === '\t') {
    return lines.map((line) => line.split('\t').map((cell) => cell.trim()));
  }

  // RFC-4180 style CSV line parser so quoted holdings don't split incorrectly
  return lines.map((line) => {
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
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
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
}

/**
 * Auto-detects brokerage export formats:
 * 1. COMPACT (3-column): Họ tên | Số tài khoản | Số lượng cổ phiếu đang nắm
 * 2. EXTENDED (up to 20+ columns): adds Giới tính, Ngày sinh, Di động, Email, Địa chỉ, Ngày mở,
 *    Trạng thái, Nhóm, Tiền mặt, Ghi chú, and Margin loan columns (Loại hình vay, Ngày giải ngân,
 *    Ngày đến hạn, Dư nợ gốc, Dư nợ hiện tại, Số ngày còn lại, Lãi đến hạn hiện tại,
 *    Lãi đến hạn dự kiến, Tỷ lệ hiện tại, Số lần gia hạn).
 * 3. LONG (1 row per ticker): Số tài khoản | Họ tên | Mã CK | Số lượng | Giá vốn (auto-grouped)
 */
export function parseTableMatrixToClients(matrix: unknown[][]): ParseMatrixResult {
  const warnings: string[] = [];
  const cleanMatrix = matrix
    .map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
    )
    .filter((row) => row.some((cell) => cell.length > 0));

  if (cleanMatrix.length === 0) {
    return {
      rows: [],
      warnings: ['Không tìm thấy dữ liệu hợp lệ trong file/bảng dán.'],
      detectedFormat: 'COMPACT',
      detectedGroups: { profile: false, holdings: false, marginLoans: false },
      oddLotCount: 0,
    };
  }

  // Detect if row 0 is a header
  const headerCells = cleanMatrix[0].map(stripVietnameseDiacritics);
  const findCol = (patterns: RegExp[], exclude?: RegExp): number =>
    headerCells.findIndex(
      (h) => patterns.some((p) => p.test(h)) && (!exclude || !exclude.test(h))
    );

  let nameCol = findCol([/ho\s*ten/, /ten\s*kh/, /khach\s*hang/, /^ten$/, /^name$/]);
  let accountCol = findCol([/so\s*tai\s*khoan/, /tai\s*khoan/, /^stk$/, /account/]);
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
    /^so\s*luong$/,
    /^kl$/,
    /khoi\s*luong/,
    /^sl$/,
    /^qty$/,
    /^quantity$/,
  ]);
  const avgCostCol = findCol([/gia\s*von/, /gia\s*tb/, /cost/]);

  // Client profile columns
  const phoneCol = findCol([/^sdt$/, /dien\s*thoai/, /di\s*dong/, /mobile/, /zalo/, /phone/, /lien\s*he/]);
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

  // Margin loan columns (Columns M-V in brokerage report)
  const loanTypeCol = findCol([/loai\s*hinh\s*vay/, /loai\s*vay/, /loan\s*type/]);
  const disbursementDateCol = findCol([/ngay\s*giai\s*ngan/, /giai\s*ngan/, /disbursement/]);
  const maturityDateCol = findCol([/ngay\s*den\s*han/, /dao\s*han/, /maturity/]);
  const originalDebtCol = findCol([/du\s*no\s*goc/, /original\s*debt/]);
  const currentDebtCol = findCol([/du\s*no\s*hien\s*tai/, /^du\s*no$/, /current\s*debt/]);
  const daysRemainingCol = findCol([/so\s*ngay\s*con\s*lai/, /ngay\s*con\s*lai/, /days\s*remaining/]);
  const currentDueInterestCol = findCol([
    /lai\s*den\s*han\s*hien\s*tai/,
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

  const hasMarginLoanColumns =
    loanTypeCol !== -1 ||
    disbursementDateCol !== -1 ||
    maturityDateCol !== -1 ||
    originalDebtCol !== -1 ||
    currentDebtCol !== -1 ||
    daysRemainingCol !== -1 ||
    currentDueInterestCol !== -1 ||
    estimatedDueInterestCol !== -1 ||
    currentMarginRatioCol !== -1 ||
    renewalCountCol !== -1;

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
    // Fallback to exact 3-column layout: Họ tên | Số tài khoản | Số lượng cổ phiếu đang nắm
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
    // Only fallback holdingsCol = 2 when no extended profile/margin columns exist
    if (!isLongFormat && holdingsCol === -1 && !hasProfileCols && !hasMarginLoanColumns) {
      holdingsCol = 2;
    }
  }

  const hasHoldingsColumn = isLongFormat || holdingsCol !== -1;
  const startIndex = hasHeader ? 1 : 0;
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
      if (/^[A-Z0-9]{2,6}$/.test(ticker) && Number.isFinite(qty) && qty > 0) {
        rowHoldings = [
          {
            ticker,
            quantity: qty,
            ...(Number.isFinite(avgCost) && avgCost > 0
              ? { avgCost: round2(avgCost) }
              : {}),
          },
        ];
      } else if (ticker) {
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
        // Multi-row margin export repeating the same holdings string on each tranche: skip re-adding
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

    const phone = phoneCol !== -1 ? (row[phoneCol] ?? '').trim() : undefined;
    const gender = genderCol !== -1 ? (row[genderCol] ?? '').trim() : undefined;
    const birthDate = birthDateCol !== -1 ? (row[birthDateCol] ?? '').trim() : undefined;
    const email = emailCol !== -1 ? (row[emailCol] ?? '').trim() : undefined;
    const address = addressCol !== -1 ? (row[addressCol] ?? '').trim() : undefined;
    const openedDate = openedDateCol !== -1 ? (row[openedDateCol] ?? '').trim() : undefined;
    const accountStatus =
      accountStatusCol !== -1 ? (row[accountStatusCol] ?? '').trim() : undefined;
    const tier = tierCol !== -1 ? parseTierValue(row[tierCol]) : undefined;
    const notes = noteCol !== -1 ? (row[noteCol] ?? '').trim() : undefined;
    const parsedCash = cashCol !== -1 ? parseFlexibleNumber(row[cashCol] ?? '') : NaN;
    const cashBalanceMillion =
      Number.isFinite(parsedCash) && parsedCash >= 0 ? round2(parsedCash) : undefined;

    // Parse optional margin loan entry on this row
    const rowLoans: ClientMarginLoan[] = [];
    if (hasMarginLoanColumns) {
      const loanType = loanTypeCol !== -1 ? (row[loanTypeCol] ?? '').trim() : '';
      const disbursementDate =
        disbursementDateCol !== -1 ? (row[disbursementDateCol] ?? '').trim() : '';
      const maturityDate =
        maturityDateCol !== -1 ? (row[maturityDateCol] ?? '').trim() : '';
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
        (Number.isFinite(rawMarginRatio) && rawMarginRatio > 0);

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
          ...(Number.isFinite(rawMarginRatio) && rawMarginRatio > 0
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

  return {
    rows,
    warnings,
    detectedFormat: isLongFormat ? 'LONG' : hasExtendedCols ? 'EXTENDED' : 'COMPACT',
    detectedGroups: {
      profile: hasProfileCols,
      holdings: hasHoldingsColumn,
      marginLoans: hasMarginLoanColumns,
    },
    oddLotCount,
  };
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

export function computeClientImportPlan(
  parsedRows: ParsedClientImportRow[],
  existingClients: ClientPortfolio[],
  options: {
    skipOddLots: boolean;
    removeMissingAccounts: boolean;
    nowIso: string;
  }
): ClientImportPlan {
  const existingByAcc = new Map(
    existingClients.map((c) => [normalizeAccountNumber(c.accountNumber), c])
  );

  const items: ClientImportPlanItem[] = [];
  const toCreate: ClientPortfolio[] = [];
  const toUpdate: ClientPortfolio[] = [];
  let unchangedCount = 0;
  let skippedOddLotHoldingsCount = 0;
  const importedAccountSet = new Set<string>();

  for (const row of parsedRows) {
    const acc = normalizeAccountNumber(row.accountNumber);
    importedAccountSet.add(acc);

    const hasIncomingHoldings = row.hasHoldingsColumn !== false;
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
      ? mergeMarginLoansList(row.marginLoans ?? [])
      : undefined;
    const existing = existingByAcc.get(acc);

    if (!existing) {
      const hasActiveMargin =
        (incomingLoans ?? []).some((l) => l.currentDebt > 0 || l.originalDebt > 0);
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
        supportStatus: 'MONITORING',
        notes: row.notes ?? '',
        cashBalanceMillion: row.cashBalanceMillion ?? 0,
        holdings: mergedHoldings,
        holdingTickers,
        marginLoans: incomingLoans ?? [],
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
      const nextPhone = row.phone !== undefined && row.phone !== '' ? row.phone : existing.phone;
      const nextGender =
        row.gender !== undefined && row.gender !== '' ? row.gender : (existing.gender ?? '');
      const nextBirthDate =
        row.birthDate !== undefined && row.birthDate !== ''
          ? row.birthDate
          : (existing.birthDate ?? '');
      const nextEmail =
        row.email !== undefined && row.email !== '' ? row.email : (existing.email ?? '');
      const nextAddress =
        row.address !== undefined && row.address !== '' ? row.address : (existing.address ?? '');
      const nextOpenedDate =
        row.openedDate !== undefined && row.openedDate !== ''
          ? row.openedDate
          : (existing.openedDate ?? '');
      const nextAccountStatus =
        row.accountStatus !== undefined && row.accountStatus !== ''
          ? row.accountStatus
          : (existing.accountStatus ?? '');
      const nextMarginLoans =
        incomingLoans !== undefined ? incomingLoans : (existing.marginLoans ?? []);

      const nextTier = row.tier ?? existing.tier;
      const nextNotes = row.notes !== undefined && row.notes !== '' ? row.notes : existing.notes;
      const nextCash =
        row.cashBalanceMillion !== undefined
          ? row.cashBalanceMillion
          : existing.cashBalanceMillion;

      const isChanged =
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
        nextTier !== existing.tier ||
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
        notes: nextNotes,
        cashBalanceMillion: nextCash,
        holdings: nextHoldings,
        holdingTickers: nextHoldingTickers,
        marginLoans: nextMarginLoans,
        lastImportedAt: options.nowIso,
      };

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
        .filter((c) => !importedAccountSet.has(normalizeAccountNumber(c.accountNumber)))
        .map((c) => c.id)
    : [];

  return {
    items,
    toCreate,
    toUpdate,
    unchangedCount,
    toDeleteIds,
    skippedOddLotHoldingsCount,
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

