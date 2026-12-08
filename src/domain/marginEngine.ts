export const MARGIN_INF = Number.POSITIVE_INFINITY;

export interface MarginCatalogItem {
  code: string;
  ex?: string; // HOSE | HNX | UPCOM
  inDM: boolean;
  R?: number | null; // Tỷ lệ ký quỹ (0..1), e.g. 0.5
  Rm?: number | null; // Tỷ lệ vay ký quỹ (0..1), e.g. 0.5
  Rn?: number | null; // Tỷ lệ vay Tn (0..1)
  Re?: number | null; // Tỷ lệ định giá (0..1), default 1
  G?: number | null; // Giá định giá (VND)
  MP?: number | null; // Giá chặn (VND)
  room?: number | null; // Room còn lại (KL)
  L7?: number | null; // Hạn mức dư nợ mã còn lại (VND)
}

export interface MarginGlobalSettings {
  rate: number; // Lãi suất mỗi ngày (0.0003151 ~ 11.5%/năm, hoặc 0.0003781 ~ 13.8%/năm)
  term: number; // Kỳ hạn vay (90 ngày)
  roll: number; // Đảo nợ trước hạn (5 ngày làm việc)
  warn: number; // Cảnh báo trước ngày đảo (5 ngày làm việc)
  feeBuy: number; // Phí mua (0.0015)
  feeSell: number; // Phí bán (0.0015)
  tax: number; // Thuế bán (0.001)
  advRate: number; // Phí ứng trước mỗi ngày (0.0004)
  advDays: number; // Số ngày ứng trước (2)
  lot: number; // Lô giao dịch (100)
  holidays: string; // dd/mm/yyyy, comma-separated
  flagOut: boolean; // Cho phép mua mã ngoài DM KQ
  flagOutPP: boolean; // Cho giải ngân khi mua mã ngoài DM
  allowCheck: boolean; // Kiểm tra tỷ lệ KQ khi rút CK
  defRw: number; // Cảnh báo mặc định (0.4)
  defRf: number; // Xử lý mặc định (0.35)
  defRre: number; // Duy trì mặc định (0.4)
  roomNet: boolean; // Room nhập vào đã trừ phần khách đang dùng
  rateOD?: number | null; // Lãi suất quá hạn mỗi ngày
  defR: number; // Tỷ lệ KQ mặc định (0.5)
  defRm: number; // Tỷ lệ vay mặc định (0.5)
  bdHOSE: number; // Biên độ HOSE (0.07)
  bdHNX: number; // Biên độ HNX (0.10)
  bdUPCOM: number; // Biên độ UPCoM (0.15)
  maxDays?: number | null; // Số ngày làm việc tối đa bổ sung khi bị cảnh báo
}

export const DEFAULT_MARGIN_SETTINGS: MarginGlobalSettings = {
  rate: 0.0003781,
  term: 90,
  roll: 5,
  warn: 5,
  feeBuy: 0.0015,
  feeSell: 0.0015,
  tax: 0.001,
  advRate: 0.0004,
  advDays: 2,
  lot: 100,
  holidays: '',
  flagOut: false,
  flagOutPP: false,
  allowCheck: true,
  defRw: 0.4,
  defRf: 0.35,
  defRre: 0.4,
  roomNet: true,
  rateOD: 0.00056715,
  defR: 0.5,
  defRm: 0.5,
  bdHOSE: 0.07,
  bdHNX: 0.1,
  bdUPCOM: 0.15,
  maxDays: 3,
};

export interface MarginHoldingEntry {
  code: string;
  own?: boolean;
  inDM?: boolean;
  S: number; // CK hiện có
  S1?: number; // Đã bán chưa thanh toán
  S2?: number; // Mua chờ về T-1, T-2
  S3?: number; // Mua trong ngày
  C3?: number; // Tiền mua trong ngày
  S4?: number; // CK quyền chờ về
  G?: number | null; // Giá thị trường (VND)
  Gfix?: boolean;
  MP?: number | null; // Giá chặn (VND)
  R?: number | null; // Tỷ lệ KQ
  Rm?: number | null; // Tỷ lệ vay KQ
  Rn?: number | null; // Tỷ lệ vay Tn
  Re?: number | null; // Tỷ lệ định giá
  Rr?: number | null; // Tỷ lệ vay CK quyền
  Qmax?: number | null;
  Q3?: number | null;
  Q4?: number | null;
  L7?: number | null;
  Q7adj?: number;
  roomUsed?: number | null;
  cost?: number | null; // Giá vốn TB (VND)
}

export interface MarginLoanEntry {
  loanNo?: string;
  date: string; // YYYY-MM-DD
  orig?: number | null;
  cur: number;
  due?: string | null; // YYYY-MM-DD
  int0?: number | null; // Lãi tính đến ngày asOf
  asOf?: string | null; // YYYY-MM-DD
  ext?: number; // Số lần gia hạn
}

export interface MarginBuyTarget {
  code: string;
  own?: boolean;
  inDM?: boolean;
  held?: boolean;
  R?: number | null;
  MP?: number | null;
  ceil?: number | null;
  price?: number | null;
  room?: number | null;
  L7?: number | null;
}

export interface MarginSubAccount {
  id: string;
  sub: string; // e.g. 007C534475.10
  baseAccount: string; // e.g. 007C534475
  name: string;
  broker?: string;
  intro?: string;
  phone?: string;
  email?: string;
  contract?: string;
  branch?: string;
  pgd?: string;
  accStatus?: string;
  hdStatus?: string;
  group?: string;
  feeGroup?: string;
  opened?: string;
  C: number; // Số dư tiền (VND)
  C1: number; // Tiền bán có thể nhận (VND)
  C4: number; // Tiền cổ tức chờ về (VND)
  C6: number; // Bảo lãnh đã cấp (VND)
  BL?: number | null; // Bảo lãnh còn lại
  Dx: number; // Nợ khác (VND)
  T205: number; // Phí tạm tính (VND)
  I0m?: number | null; // Tổng lãi phải trả nhập tay/hệ thống
  pend: number; // Phát vay chờ duyệt
  Lmax?: number | null;
  L1?: number | null; // Hạn mức hợp đồng
  L5?: number | null;
  L6?: number | null;
  Rw: number; // Tỷ lệ cảnh báo (0.4)
  Rf: number; // Tỷ lệ xử lý (0.35)
  Rre: number; // Tỷ lệ duy trì (0.4)
  Rc: number; // Tỷ lệ vay cổ tức tiền
  X: number; // Giữ lại tiền bán chờ về
  Rrut: number; // Tỷ lệ rút tiền mặt
  warnFrom?: string; // YYYY-MM-DD
  holdings: MarginHoldingEntry[];
  loans: MarginLoanEntry[];
  buy?: MarginBuyTarget;
  custAsOf?: string;
  pfAsOf?: string;
  debtAsOf?: string;
  createdAt?: string;
}

export interface ComputedLoanInfo {
  loanNo?: string;
  date: string;
  orig: number;
  cur: number;
  days: number;
  int: number;
  due: string | null;
  roll: string | null;
  intDue: number;
  val: number;
  st: string;
  lv: number; // -1 paid, 0 ok, 1 warn, 2 need roll, 3 due/overdue
  odDays: number;
  intOD: number;
  sys: boolean;
  ext: number;
}

export interface ComputedHoldingInfo {
  code: string;
  useM: boolean;
  inDM: boolean;
  G: number;
  Gr: number;
  P: number;
  MP: number;
  S: number;
  S1: number;
  S2: number;
  S3: number;
  S4: number;
  q: number;
  qm: number;
  C3h: number;
  C3pp: number;
  Re: number;
  Rm: number;
  Rn: number;
  rl: number;
  Rr: number;
  A0: number;
  A1: number;
  A2: number;
  A2n: number;
  A3: number;
  asS: number;
  asW: number;
  asv: number;
  arv: number;
  K: number;
  L7: number;
  roomRem: number;
  usedEst: number;
  roomEff: number;
  roomOut: boolean;
  roomV: number;
  qLoan: number;
  qOver: number;
  Dm: number;
  Dn: number;
  KLv: number;
  TL: number | null;
  over: boolean;
  Q7: number;
  Q7adj: number;
  Qmin: number;
  byV: number;
  Qw: number;
  cost: number | null;
}

export type MarginStatusKind = 'ok' | 'call' | 'force' | 'none' | 'nodm';

export interface MarginNeedResult {
  cash: number;
  sec: number;
  sell: number;
  by: number[];
}

export interface MarginDropResult {
  k: number;
  drop: number;
}

export interface ComputedMarginAccount {
  loans: ComputedLoanInfo[];
  H: ComputedHoldingInfo[];
  D0: number;
  I0: number;
  I0a: number;
  I0man: boolean;
  C: number;
  C1: number;
  C3: number;
  C4: number;
  C6: number;
  Dx: number;
  T205: number;
  D1: number;
  Dm: number;
  D: number;
  sAsS: number;
  sAsW: number;
  As: number;
  Ac: number;
  Ar: number;
  A: number;
  At: number;
  D2: number;
  den: number;
  Ra: number | null;
  sA0: number;
  sA1: number;
  sA2: number;
  sA3: number;
  Are: number;
  PL: number;
  L1e: number;
  L4: number;
  L: number;
  cashFree: number;
  TEMP: number;
  PP: number;
  PPf: number;
  BL: number;
  how: string;
  Rview: number | null;
  KLmax: number;
  price: number;
  ceilAuto: boolean;
  ceilB: number | null;
  bEff: MarginBuyTarget;
  useMB: boolean;
  Apw: number;
  PLr: number;
  Aw: number;
  Acp: number;
  Cw: number;
  WA: number;
  base: number;
  useA3: boolean;
  E1: number;
  E2: number;
  C7: number;
  D3: number;
  Xr: number;
  Rw: number;
  Rf: number;
  Rre: number;
  stt: { k: MarginStatusKind; t: string };
  next: ComputedLoanInfo | null;
  need: (targetRatio: number) => MarginNeedResult;
  dropTo: (targetRatio: number) => MarginDropResult | null;
}

export function nz(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function lim(v: unknown): number {
  if (v === null || v === undefined || v === '') return MARGIN_INF;
  const n = Number(v);
  return Number.isFinite(n) ? n : MARGIN_INF;
}

export function buildMarginSubAccountId(sub: string): string {
  const clean = sub
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `msub-${clean || Date.now()}`.slice(0, 128);
}

export function createBlankMarginSubAccount(
  settings: MarginGlobalSettings = DEFAULT_MARGIN_SETTINGS,
  sub = '',
  name = ''
): MarginSubAccount {
  const cleanSub = sub.trim().toUpperCase();
  const baseAccount = cleanSub.replace(/\.\d+$/, '');
  return {
    id: cleanSub ? buildMarginSubAccountId(cleanSub) : `msub-${Date.now().toString(36)}`,
    sub: cleanSub,
    baseAccount,
    name: name.trim(),
    C: 0,
    C1: 0,
    C4: 0,
    C6: 0,
    BL: null,
    Dx: 0,
    T205: 0,
    I0m: null,
    pend: 0,
    L1: null,
    L5: null,
    L6: null,
    Rw: settings.defRw,
    Rf: settings.defRf,
    Rre: settings.defRre,
    Rc: 0,
    X: 0,
    Rrut: 0.5,
    holdings: [],
    loans: [],
    buy: {
      code: '',
      inDM: true,
      held: false,
      R: 0.5,
      MP: null,
      ceil: null,
      price: null,
      room: null,
      L7: null,
    },
  };
}

export function isoDateToUtcMs(iso: string): number {
  const parts = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(parts[0] || 1970, (parts[1] || 1) - 1, parts[2] || 1);
}

export function utcMsToIsoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addCalendarDays(iso: string, days: number): string {
  return utcMsToIsoDate(isoDateToUtcMs(iso) + days * 86_400_000);
}

export function diffCalendarDays(aIso: string, bIso: string): number {
  return Math.round((isoDateToUtcMs(bIso) - isoDateToUtcMs(aIso)) / 86_400_000);
}

export const diffIsoDays = diffCalendarDays;

export function buildHolidaySet(
  holidaysRaw: string | { holidays?: string } | null | undefined
): Set<string> {
  const out = new Set<string>();
  const rawStr =
    typeof holidaysRaw === 'string'
      ? holidaysRaw
      : typeof holidaysRaw === 'object' && holidaysRaw !== null
        ? holidaysRaw.holidays ?? ''
        : '';
  String(rawStr || '')
    .split(/[\s,;]+/)
    .forEach((t) => {
      const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (m) {
        out.add(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
        out.add(t);
      }
    });
  return out;
}

export const parseHolidaySet = buildHolidaySet;

export function isVietnamWorkday(iso: string, holidays: Set<string>): boolean {
  const dow = new Date(isoDateToUtcMs(iso)).getUTCDay();
  return dow !== 0 && dow !== 6 && !holidays.has(iso);
}

export function shiftWorkdays(iso: string, deltaWorkdays: number, holidays: Set<string>): string {
  let curr = iso;
  const step = deltaWorkdays < 0 ? -1 : 1;
  let rem = Math.abs(deltaWorkdays);
  let guard = 0;
  while (rem > 0 && guard++ < 4000) {
    curr = addCalendarDays(curr, step);
    if (isVietnamWorkday(curr, holidays)) {
      rem--;
    }
  }
  return curr;
}

export function countWorkdaysBetween(
  startIso: string,
  endIso: string,
  holidays: Set<string>
): number {
  if (endIso <= startIso) return 0;
  let curr = startIso;
  let count = 0;
  let guard = 0;
  while (curr < endIso && guard++ < 4000) {
    curr = addCalendarDays(curr, 1);
    if (isVietnamWorkday(curr, holidays)) count++;
  }
  return count;
}

export function formatIsoDateVi(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return '—';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function getDayOfWeekVi(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return '';
  const names = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  return names[new Date(isoDateToUtcMs(iso)).getUTCDay()] ?? '';
}

export const getVietnameseDow = getDayOfWeekVi;

export function computeSingleLoanInfo(
  loan: MarginLoanEntry,
  settings: MarginGlobalSettings,
  todayIso: string,
  holidays: Set<string>
): ComputedLoanInfo {
  const cur = nz(loan.cur);
  const orig = nz(loan.orig) || cur;
  const ext = Math.max(0, Math.round(nz(loan.ext)));
  if (!loan.date || !/^\d{4}-\d{2}-\d{2}$/.test(loan.date)) {
    return {
      loanNo: loan.loanNo,
      date: loan.date || '',
      orig,
      cur,
      days: 0,
      int: nz(loan.int0),
      due: loan.due || null,
      roll: null,
      intDue: nz(loan.int0),
      val: cur + nz(loan.int0),
      st: 'Thiếu ngày vay',
      lv: 0,
      odDays: 0,
      intOD: 0,
      sys: false,
      ext,
    };
  }

  const days = Math.max(0, diffCalendarDays(loan.date, todayIso));
  const due =
    loan.due && /^\d{4}-\d{2}-\d{2}$/.test(loan.due)
      ? loan.due
      : addCalendarDays(loan.date, nz(settings.term) || 90);
  const roll = shiftWorkdays(due, -(nz(settings.roll) || 5), holidays);
  const hasSysInt =
    loan.int0 !== null &&
    loan.int0 !== undefined &&
    Boolean(loan.asOf && /^\d{4}-\d{2}-\d{2}$/.test(loan.asOf));
  let int = hasSysInt
    ? nz(loan.int0) +
      cur * nz(settings.rate) * Math.max(0, diffCalendarDays(loan.asOf!, todayIso))
    : cur * nz(settings.rate) * days;
  const intDue = cur * nz(settings.rate) * Math.max(0, diffCalendarDays(loan.date, due));
  const odDays =
    settings.rateOD !== null &&
    settings.rateOD !== undefined &&
    todayIso > due
      ? diffCalendarDays(due, todayIso)
      : 0;
  const intOD =
    odDays > 0 ? cur * Math.max(0, nz(settings.rateOD) - nz(settings.rate)) * odDays : 0;
  int += intOD;

  let st = 'Trong hạn';
  let lv = 0;
  if (cur <= 0) {
    st = 'Đã tất toán';
    lv = -1;
  } else if (todayIso > due) {
    st = 'Quá hạn';
    lv = 3;
  } else if (todayIso === due) {
    st = 'Đến hạn';
    lv = 3;
  } else if (todayIso >= roll) {
    st = 'Cần đảo nợ';
    lv = 2;
  } else if (countWorkdaysBetween(todayIso, roll, holidays) <= nz(settings.warn)) {
    st = 'Sắp đến ngày đảo';
    lv = 1;
  }

  return {
    loanNo: loan.loanNo,
    date: loan.date,
    orig,
    cur,
    days,
    int,
    due,
    roll,
    intDue,
    val: cur + int,
    st,
    lv,
    odDays,
    intOD,
    sys: hasSysInt,
    ext,
  };
}

export function computeExchangeCeilingVnd(
  refPriceVnd: number,
  exchange: string | undefined,
  settings: MarginGlobalSettings
): number | null {
  if (!(refPriceVnd > 0)) return null;
  const ex = String(exchange || '').toUpperCase().replace(/\s+/g, '');
  const band =
    ex === 'HNX'
      ? settings.bdHNX
      : ex === 'UPCOM'
        ? settings.bdUPCOM
        : ex === 'HOSE' || ex === 'HSX'
          ? settings.bdHOSE
          : null;
  if (band === null || band === undefined) return null;
  const raw = refPriceVnd * (1 + Number(band));
  const tick =
    ex === 'HOSE' || ex === 'HSX' ? (raw < 10_000 ? 10 : raw < 50_000 ? 50 : 100) : 100;
  return Math.floor(raw / tick + 1e-9) * tick;
}

export function buildCatalogMap(
  catalog: MarginCatalogItem[]
): Record<string, MarginCatalogItem> {
  const map: Record<string, MarginCatalogItem> = {};
  for (const item of catalog || []) {
    const key = String(item?.code || '').trim().toUpperCase();
    if (key) map[key] = item;
  }
  return map;
}

/**
 * Hydrates missing market prices (in VND/share) on holdings from live quoteVndByTicker (in VND/share)
 */
export function hydrateAccountWithLiveQuotes(
  account: MarginSubAccount,
  quoteVndByTicker: Record<string, number>,
  catalog: MarginCatalogItem[]
): MarginSubAccount {
  const catMap = buildCatalogMap(catalog);
  const nextHoldings = (account.holdings || []).map((h) => {
    const code = String(h.code || '').trim().toUpperCase();
    const cat = catMap[code];
    if (h.G && h.G > 0) return h;
    if (cat?.G && cat.G > 0 && !h.own) return h;
    const rawLive = quoteVndByTicker[code];
    if (typeof rawLive === 'number' && Number.isFinite(rawLive) && rawLive > 0) {
      const isCw = /^C[A-Z]{3}\d{4}$/.test(code);
      const priceVnd =
        !isCw && rawLive < 500 ? Math.round(rawLive * 1000) : Math.round(rawLive);
      return {
        ...h,
        G: priceVnd,
      };
    }
    return h;
  });
  return {
    ...account,
    holdings: nextHoldings,
  };
}

/**
 * Full CTS / VBSE Margin Valuation, Buying Power, Debt Allocation & Withdrawal Engine
 */
export function computeMarginAccount(
  account: MarginSubAccount,
  settings: MarginGlobalSettings = DEFAULT_MARGIN_SETTINGS,
  catalog: MarginCatalogItem[] = [],
  todayIso: string = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)
): ComputedMarginAccount {
  const MM = buildCatalogMap(catalog);
  const roomNet = settings.roomNet !== false;
  const hol = buildHolidaySet(settings.holidays);

  const loans = (account.loans || []).map((l) =>
    computeSingleLoanInfo(l, settings, todayIso, hol)
  );
  let D0 = 0;
  let I0a = 0;
  for (const l of loans) {
    D0 += l.cur;
    I0a += l.int;
  }
  const I0man = account.I0m !== null && account.I0m !== undefined;
  const I0 = I0man ? nz(account.I0m) : I0a;

  const C = nz(account.C);
  const C1 = nz(account.C1);
  const C4 = nz(account.C4);
  const C6 = nz(account.C6);
  const Dx = nz(account.Dx);
  const T205 = nz(account.T205);
  const Rw = nz(account.Rw) || settings.defRw;
  const Rf = nz(account.Rf) || settings.defRf;
  const Rre = nz(account.Rre) || settings.defRre;

  const H: ComputedHoldingInfo[] = (account.holdings || []).map((h0) => {
    const code = String(h0.code || '').trim().toUpperCase();
    const m = MM[code];
    const useM = Boolean(m && !h0.own);
    const h: MarginHoldingEntry = useM ? { ...h0 } : h0;
    if (useM && m) {
      if (m.inDM !== undefined) h.inDM = m.inDM;
      if (!h0.Gfix && m.G !== null && m.G !== undefined) h.G = m.G;
      if (m.MP !== null && m.MP !== undefined) h.MP = m.MP;
      if (m.R !== null && m.R !== undefined) h.R = m.R;
      if (m.Rm !== null && m.Rm !== undefined) h.Rm = m.Rm;
      if (m.Rn !== null && m.Rn !== undefined) h.Rn = m.Rn;
      if (m.Re !== null && m.Re !== undefined) h.Re = m.Re;
      if (m.L7 !== null && m.L7 !== undefined) h.L7 = m.L7;
    }

    const roomRem = useM && m ? lim(m.room) : Math.min(lim(h.Q3), lim(h.Q4));
    const inDM = h.inDM !== false;
    const Gr = nz(h.G);
    const G = inDM ? Gr : 0;
    const MP = lim(h.MP);
    const P = inDM ? Math.min(MP, Gr) : 0;
    const S = nz(h.S);
    const S1 = nz(h.S1);
    const S2 = nz(h.S2);
    const S3 = nz(h.S3);
    const S4 = nz(h.S4);
    const q = S + S2 - S1;
    const C3h = nz(h.C3);
    const C3pp = inDM ? Math.min(C3h, S3 * (MP === MARGIN_INF ? Gr : MP)) : 0;
    const Re = h.Re === null || h.Re === undefined ? 1 : Number(h.Re);
    const Rm = h.Rm === null || h.Rm === undefined ? settings.defRm : nz(h.Rm);
    const Rn = nz(h.Rn);
    const rl = Rm + Rn;
    const Rr = nz(h.Rr);
    const A0 = (q + S3) * G;
    const qm = Math.min(lim(h.Qmax), q);
    const A1 = qm * P * Re + C3pp;
    const A1n = q * P * Re + C3pp;
    const A2 = A1 * rl;
    const A2n = A1n * rl;
    const asS = Math.max(0, S - S1) * G * Re;
    const asW = S2 * G * Re + C3pp;

    return {
      code: code || '?',
      useM,
      inDM,
      G,
      Gr,
      P,
      MP,
      S,
      S1,
      S2,
      S3,
      S4,
      q,
      qm,
      C3h,
      C3pp,
      Re,
      Rm,
      Rn,
      rl,
      Rr,
      A0,
      A1,
      A2,
      A2n,
      A3: 0,
      asS,
      asW,
      asv: q * G * Re + C3pp,
      arv: S4 * Rr * G,
      K: q * G * Re + S4 * Rr * G,
      L7: lim(h.L7),
      roomRem,
      usedEst: 0,
      roomEff: MARGIN_INF,
      roomOut: false,
      roomV: MARGIN_INF,
      qLoan: 0,
      qOver: 0,
      Dm: 0,
      Dn: 0,
      KLv: 0,
      TL: null,
      over: false,
      Q7: 0,
      Q7adj: nz(h.Q7adj),
      Qmin: 0,
      byV: MARGIN_INF,
      Qw: 0,
      cost: nz(h.cost) || null,
    };
  });

  const sumH = (fn: (item: ComputedHoldingInfo) => number) =>
    H.reduce((acc, item) => acc + fn(item), 0);

  const C3 = sumH((x) => x.C3h);
  const D1 = Math.max(0, C3 - Math.max(0, C - I0));
  const Dm = D0 + I0 + D1;
  const D = Dm + Dx;
  const base0 = Math.max(0, D0 + D1 - C1);
  const sA2n0 = sumH((x) => x.A2n);

  H.forEach((h, idx) => {
    const srcH = account.holdings[idx];
    const pr = h.P * h.Re;
    h.usedEst =
      srcH?.roomUsed !== null && srcH?.roomUsed !== undefined
        ? Number(srcH.roomUsed)
        : pr > 0 && sA2n0 > 0
          ? Math.min(h.q, (base0 * h.A2n) / sA2n0 / pr)
          : 0;
    h.roomEff =
      h.roomRem === MARGIN_INF ? MARGIN_INF : h.roomRem + (roomNet ? h.usedEst : 0);
    h.roomOut = h.roomEff !== MARGIN_INF && h.roomEff <= 0 && h.inDM && h.rl > 0;
    h.roomV =
      pr > 0 ? (h.roomEff === MARGIN_INF ? MARGIN_INF : Math.max(0, h.roomEff) * pr) : 0;
    h.A3 = Math.max(0, Math.min(h.A2, h.roomV, Math.max(0, h.L7)));
    h.qLoan =
      h.rl > 0 && h.P > 0
        ? h.roomEff === MARGIN_INF
          ? h.qm
          : Math.max(0, Math.min(h.qm, h.roomEff / h.rl))
        : 0;
    h.qOver = h.inDM && h.rl > 0 && h.P > 0 ? Math.max(0, h.qm - h.qLoan) : 0;
  });

  const As = sumH((x) => x.asv);
  const Ac = Math.max(0, C - C3);
  const Ar = sumH((x) => x.arv) + C4 * nz(account.Rc);
  const A = As + Ac + C1 + Ar;
  const At = A - D;
  const D2 = Math.min(D, Math.max(0, Ac + C1));
  const den = A - D2;
  const Ra = D <= 0 || H.length === 0 ? null : den > 0 ? At / den : -MARGIN_INF;

  const sAsS = sumH((x) => x.asS);
  const sAsW = sumH((x) => x.asW);
  const sA0 = sumH((x) => x.A0);
  const sA1 = sumH((x) => x.A1);
  const sA2 = sumH((x) => x.A2);
  const sA3 = sumH((x) => x.A3);
  const sK = sumH((x) => x.K);
  const Are = sA0 - sA2;
  const PL = Math.max(0, sA3 + Math.max(0, C + C6 - C3) + C1 - Dm);
  const L1e = Math.min(lim(account.L1), lim(account.Lmax));
  const L4 = L1e === MARGIN_INF ? MARGIN_INF : L1e - (D0 + D1);
  const L = Math.max(0, Math.min(L4, lim(account.L5), lim(account.L6)));
  const cashFree = Math.max(0, C - C3 - I0);

  // Rút tiền / CK
  const Apw = At - Are - C1 * nz(account.X) - T205;
  const PLr = sA3 + Ac + C1 - Dm;
  const Aw = Math.min(Apw, PLr);
  const Acp = Ac - (I0 + Dx + T205);
  const Cw = Math.max(0, Math.min(Aw, Acp));

  // Sức mua
  const b0: MarginBuyTarget = account.buy || { code: '' };
  const bCode = String(b0.code || '').trim().toUpperCase();
  const mb = MM[bCode];
  const useMB = Boolean(mb && !b0.own);
  const b: MarginBuyTarget = useMB ? { ...b0 } : { ...b0 };
  if (useMB && mb) {
    if (mb.inDM !== undefined) b.inDM = mb.inDM;
    if (mb.R !== null && mb.R !== undefined) b.R = mb.R;
    if (mb.MP !== null && mb.MP !== undefined) b.MP = mb.MP;
    if (mb.L7 !== null && mb.L7 !== undefined) b.L7 = mb.L7;
    if (mb.room !== null && mb.room !== undefined) b.room = mb.room;
    if ((b0.price === null || b0.price === undefined) && mb.G) b.price = mb.G;
  }
  if (useMB) {
    const hh = H.find((x) => x.code.toUpperCase() === bCode);
    if (hh && hh.q > 0) b.held = true;
  }

  const Rb = b.R === null || b.R === undefined ? 1 : Number(b.R);
  const MPb = lim(b.MP);
  let ceilAuto = false;
  let ceil = b.ceil === null || b.ceil === undefined ? null : Number(b.ceil);
  if (ceil === null && mb?.G && mb.ex) {
    ceil = computeExchangeCeilingVnd(mb.G, mb.ex, settings);
    ceilAuto = ceil !== null;
  }
  const price = nz(b.price) || ceil || 0;
  const TEMP = cashFree + Math.max(0, Math.min(L, lim(b.L7)));
  let PP = 0;
  let how = '';
  let Rview: number | null = null;

  if (b.inDM === false) {
    if (!settings.flagOut) {
      PP = 0;
      how = 'Không cho phép mua mã ngoài danh mục: sức mua = 0';
    } else if (settings.flagOutPP) {
      PP = Math.min(PL, cashFree + L);
      how = 'Mã ngoài danh mục, được giải ngân: PP = Nhỏ nhất(PL, Tiền tự có + L)';
    } else {
      PP = Cw;
      how = 'Mã ngoài danh mục, không giải ngân: PP = Cw (tiền có thể rút)';
    }
  } else {
    const room = b.room === null || b.room === undefined ? MARGIN_INF : Number(b.room);
    Rview = Rb >= 1 ? MARGIN_INF : b.held ? room : room / (1 - Rb);
    if (Rview <= 0) {
      PP = cashFree + C6;
      how = 'Hết room (Rview ≤ 0), chỉ mua bằng tiền: PP = Tiền tự có + C6';
    } else if (ceil === null || MPb === MARGIN_INF || ceil <= MPb) {
      PP = Math.min(Rb > 0 ? PL / Rb : MARGIN_INF, TEMP);
      how = 'PP = Nhỏ nhất(PL / R, TEMP)';
    } else {
      PP = Math.min((PL * ceil) / (ceil - MPb + Rb * MPb), TEMP);
      how = 'Giá trần > giá chặn: PP = Nhỏ nhất(PL × Trần / (Trần − Giá chặn + R × Giá chặn), TEMP)';
    }
  }

  const BL = account.BL === null || account.BL === undefined ? C6 : Number(account.BL);
  const PPf = Math.max(PP, BL);
  const lotSize = nz(settings.lot) || 100;
  let KLmax =
    price > 0 && Number.isFinite(PPf)
      ? Math.floor(PPf / (price * (1 + nz(settings.feeBuy))) / lotSize) * lotSize
      : 0;
  if (price > 0 && Rview !== null && Rview !== MARGIN_INF && Rview > 0) {
    const KLc =
      Math.floor(cashFree / (price * (1 + nz(settings.feeBuy))) / lotSize) * lotSize;
    KLmax = Math.min(KLmax, KLc + Math.floor(Rview / lotSize) * lotSize);
  }

  // Phân bổ nợ realtime
  const base = Math.max(0, D0 + D1 - C1);
  const useA3 = sA3 > 0;
  const sw = useA3 ? sA3 : sumH((x) => x.A2n);

  H.forEach((h, idx) => {
    const srcH = account.holdings[idx];
    const w = useA3 ? h.A3 : h.A2n;
    const share = sw > 0 ? (base * w) / sw : 0;
    h.Dm = h.rl > 0 ? (share * h.Rm) / h.rl : 0;
    h.Dn = h.rl > 0 ? (share * h.Rn) / h.rl : 0;
    h.KLv = h.P * h.Re > 0 ? (h.Dm + h.Dn) / (h.P * h.Re) : 0;
    const v = (h.S + h.S2) * h.G * h.Re;
    h.TL = v > 0 ? (v - h.Dm - h.Dn) / v : null;
    h.over = h.Dm + h.Dn > h.A3 + 1;
    const Q7 = Math.max(0, h.S - h.S1 - h.Q7adj);
    h.Q7 = Q7;

    if (!settings.allowCheck) {
      h.Qw = Q7;
      h.Qmin = 0;
      h.byV = MARGIN_INF;
    } else if ((h.Re === 0 || h.G === 0) && (h.TL === null || h.TL > Rre)) {
      h.Qw = Q7;
      h.Qmin = 0;
      h.byV = MARGIN_INF;
    } else {
      const ru =
        srcH?.roomUsed !== null && srcH?.roomUsed !== undefined
          ? Number(srcH.roomUsed)
          : h.KLv;
      h.Qmin = h.rl > 0 ? ru / h.rl : 0;
      h.byV = h.P * h.rl * h.Re > 0 ? Aw / (h.P * h.rl * h.Re) : MARGIN_INF;
      h.Qw = Math.max(0, Math.floor(Math.min(Q7 - h.Qmin, h.byV)));
    }
  });

  // Thiếu tiền cuối ngày
  const E1 = Math.max(0, C3 - C);
  const E2 = sA3 + Math.max(0, C - C3) + C1 - D0 - I0;
  const C7 = Math.min(E1, Math.max(0, E1 - E2));
  const D3 = E1 - C7;

  // Phát vay rút tiền
  const WA = Math.max(0, Math.min(PL, cashFree + L));
  const Xr = Math.max(
    0,
    Math.min((A - Ac) * (1 - nz(account.Rrut)) - D - nz(account.pend), L)
  );

  const need = (t: number): MarginNeedResult => {
    const cash = Math.max(0, t * den - At);
    const sec = t < 1 ? cash / (1 - t) : MARGIN_INF;
    const sell = At < 0 ? Math.max(0, D - D2) : t > 0 ? Math.max(0, den - At / t) : 0;
    const by = H.map((h) =>
      At < 0 ? h.q * h.G : Math.max(0, (den * t - At) / (1 - h.Re + h.Re * t))
    );
    return { cash, sec, sell, by };
  };

  const dropTo = (t: number): MarginDropResult | null => {
    if (D <= 0 || sK <= 0 || t >= 1) return null;
    const Astar = D2 + (D - D2) / (1 - t);
    const k = (Astar - (A - sK)) / sK;
    return { k, drop: 1 - k };
  };

  const stt: { k: MarginStatusKind; t: string } =
    D > 0 && H.length === 0
      ? { k: 'nodm', t: 'Chưa nhập danh mục CK' }
      : D <= 0
        ? { k: 'none', t: 'Không nợ' }
        : Ra !== null && Ra >= Rw
          ? { k: 'ok', t: 'An toàn' }
          : Ra !== null && Ra >= Rf
            ? { k: 'call', t: 'Cảnh báo – cần bổ sung' }
            : { k: 'force', t: 'Xử lý – bán giải chấp' };

  let next: ComputedLoanInfo | null = null;
  for (const l of loans) {
    if (l.cur > 0 && l.roll && (!next || !next.roll || l.roll < next.roll)) {
      next = l;
    }
  }

  return {
    loans,
    H,
    D0,
    I0,
    I0a,
    I0man,
    C,
    C1,
    C3,
    C4,
    C6,
    Dx,
    T205,
    D1,
    Dm,
    D,
    sAsS,
    sAsW,
    As,
    Ac,
    Ar,
    A,
    At,
    D2,
    den,
    Ra,
    sA0,
    sA1,
    sA2,
    sA3,
    Are,
    PL,
    L1e,
    L4,
    L,
    cashFree,
    TEMP,
    PP,
    PPf,
    BL,
    how,
    Rview,
    KLmax,
    price,
    ceilAuto,
    ceilB: ceil,
    bEff: b,
    useMB,
    Apw,
    PLr,
    Aw,
    Acp,
    Cw,
    WA,
    base,
    useA3,
    E1,
    E2,
    C7,
    D3,
    Xr,
    Rw,
    Rf,
    Rre,
    stt,
    next,
    need,
    dropTo,
  };
}

export interface MarginSellAction {
  code: string;
  q: number;
  p?: number | null;
  mode: 't0' | 'adv' | 'settle';
}

export interface MarginSimOptions {
  px?: number; // % price change (-0.1 = -10%)
  dep?: number; // Nạp tiền (VND)
  wd?: number; // Rút tiền (VND)
  repay?: boolean; // Tiền bán tự thu nợ
  sell?: MarginSellAction | null;
  sells?: MarginSellAction[];
  buy?: { code: string; q: number; p: number } | null;
  addSec?: { code: string; q: number; p?: number | null } | null;
}

export interface SimulatedMarginAccount extends MarginSubAccount {
  _paid?: number;
  _sold?: { q: number; gross: number; net: number };
}

function repayDebtInSim(
  b: SimulatedMarginAccount,
  cashInput: number,
  settings: MarginGlobalSettings,
  catalog: MarginCatalogItem[],
  todayIso: string
): number {
  let cash = cashInput;
  const r = computeMarginAccount(b, settings, catalog, todayIso);
  const payI = Math.min(cash, r.I0);
  b.I0m = r.I0 - payI;
  cash -= payI;
  let paid = payI;

  const sortedLoans = [...(b.loans || [])].sort((x, y) =>
    String(x.date).localeCompare(String(y.date))
  );
  for (const loan of sortedLoans) {
    const target = b.loans.find((orig) => orig === loan);
    if (!target) continue;
    const p = Math.min(cash, nz(target.cur));
    target.cur = nz(target.cur) - p;
    cash -= p;
    paid += p;
  }
  b._paid = (b._paid || 0) + paid;
  return cash;
}

export function simulateMarginAccount(
  account: MarginSubAccount,
  opts: MarginSimOptions,
  settings: MarginGlobalSettings,
  catalog: MarginCatalogItem[],
  todayIso: string
): SimulatedMarginAccount {
  const b: SimulatedMarginAccount = JSON.parse(JSON.stringify(account));
  b.holdings = b.holdings || [];
  b.loans = b.loans || [];
  const fs = nz(settings.feeSell) + nz(settings.tax);
  const MM = buildCatalogMap(catalog);

  if (opts.px) {
    for (const h of b.holdings) {
      const mp = MM[String(h.code || '').trim().toUpperCase()];
      const g =
        mp && !h.own && !h.Gfix && mp.G
          ? Number(mp.G)
          : h.G !== null && h.G !== undefined
            ? Number(h.G)
            : null;
      if (g !== null) {
        h.G = g * (1 + opts.px);
        h.Gfix = true;
      }
    }
  }

  if (opts.dep) {
    b.C = nz(b.C) + opts.dep;
  }

  const sells: MarginSellAction[] = [];
  if (opts.sell) sells.push(opts.sell);
  if (opts.sells) sells.push(...opts.sells);
  b._sold = { q: 0, gross: 0, net: 0 };

  for (const sl of sells) {
    if (!(sl && sl.q > 0)) continue;
    const h = b.holdings.find(
      (x) => String(x.code).toUpperCase() === String(sl.code).toUpperCase()
    );
    if (!h) continue;
    const avail = Math.max(0, nz(h.S) - nz(h.S1));
    const q = Math.min(sl.q, avail);
    const mp = MM[String(h.code || '').trim().toUpperCase()];
    const p = sl.p || nz(h.G) || nz(mp?.G);
    const gross = q * p;
    let net = gross * (1 - fs);

    if (sl.mode === 't0') {
      h.S1 = nz(h.S1) + q;
      b.C1 = nz(b.C1) + net;
    } else {
      if (sl.mode === 'adv') {
        net -= gross * nz(settings.advRate) * nz(settings.advDays);
        h.S1 = nz(h.S1) + q;
      } else {
        h.S = nz(h.S) - q;
      }
      let cash = net;
      if (opts.repay) {
        cash = repayDebtInSim(b, cash, settings, catalog, todayIso);
      }
      b.C = nz(b.C) + cash;
    }
    b._sold.q += q;
    b._sold.gross += gross;
    b._sold.net += net;
  }

  if (opts.buy && opts.buy.q > 0 && opts.buy.code) {
    const buyCode = opts.buy.code.trim().toUpperCase();
    let hb = b.holdings.find((x) => String(x.code).toUpperCase() === buyCode);
    const pb = opts.buy.p;
    if (!hb) {
      const bb = account.buy || { code: buyCode };
      const R = bb.R === null || bb.R === undefined ? 1 : Number(bb.R);
      hb = {
        code: buyCode,
        inDM: bb.inDM !== false,
        S: 0,
        S1: 0,
        S2: 0,
        S3: 0,
        C3: 0,
        S4: 0,
        G: pb,
        MP: bb.MP ?? null,
        R,
        Rm: Math.max(0, 1 - R),
        Rn: 0,
        Re: 1,
        Rr: 0,
        Qmax: null,
        Q3: bb.room ?? null,
        Q4: bb.room ?? null,
        L7: bb.L7 ?? null,
      };
      b.holdings.push(hb);
    }
    hb.S3 = nz(hb.S3) + opts.buy.q;
    hb.C3 = nz(hb.C3) + opts.buy.q * pb * (1 + nz(settings.feeBuy));
  }

  if (opts.addSec && opts.addSec.q > 0 && opts.addSec.code) {
    const cd = opts.addSec.code.trim().toUpperCase();
    let ha = b.holdings.find((x) => String(x.code).toUpperCase() === cd);
    if (!ha) {
      const mm = MM[cd];
      ha = {
        code: cd,
        inDM: mm ? mm.inDM !== false : true,
        S: 0,
        S1: 0,
        S2: 0,
        S3: 0,
        C3: 0,
        S4: 0,
        G: opts.addSec.p || mm?.G || null,
        MP: mm?.MP ?? null,
        R: mm?.R ?? settings.defR,
        Rm: mm?.Rm ?? settings.defRm,
        Rn: mm?.Rn ?? 0,
        Re: mm?.Re ?? 1,
        Rr: 0,
        Qmax: null,
        Q3: null,
        Q4: null,
        L7: null,
      };
      b.holdings.push(ha);
    }
    ha.S = nz(ha.S) + opts.addSec.q;
  }

  if (opts.wd) {
    b.C = nz(b.C) - opts.wd;
  }

  return b;
}

/**
 * Binary search for smallest integer n in [lo, hi] satisfying pred(n); null if pred(hi) is false
 */
export function findMinInteger(
  loInput: number,
  hiInput: number,
  pred: (n: number) => boolean
): number | null {
  let lo = Math.floor(loInput);
  let hi = Math.ceil(hiInput);
  if (hi < lo) return null;
  if (!pred(hi)) return null;
  if (pred(lo)) return lo;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (pred(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

export type SellComboStrategyKey = 'auto' | 'ratio' | 'loan' | 'profit' | 'loss' | 'big';

export const SELL_COMBO_STRATEGIES: Array<{ k: SellComboStrategyKey; l: string }> = [
  { k: 'auto', l: 'Tốt nhất tổng thể (khuyến nghị)' },
  { k: 'ratio', l: 'Giữ TL hiện tại cao nhất' },
  { k: 'loan', l: 'Giữ vay tối đa theo tài sản cao nhất' },
  { k: 'profit', l: 'Chốt lãi trước' },
  { k: 'loss', l: 'Cắt lỗ trước' },
  { k: 'big', l: 'Bán mã tỷ trọng lớn trước' },
];

export interface SellCandidateInfo {
  code: string;
  p: number;
  avail: number;
  cost: number | null;
  w: number;
  lv: number;
  pl: number | null;
}

export function buildSellComboCandidates(
  account: MarginSubAccount,
  r0: ComputedMarginAccount
): SellCandidateInfo[] {
  return account.holdings
    .map((h) => {
      const code = String(h.code || '').trim().toUpperCase();
      const c = r0.H.find((z) => z.code === code);
      const p = c?.Gr || nz(h.G);
      const avail = Math.max(0, nz(h.S) - nz(h.S1));
      const mv = c ? c.q * c.Gr : 0;
      return {
        code,
        p,
        avail,
        cost: nz(h.cost) || null,
        w: p > 0 && c ? (c.G * c.Re) / p : 1,
        lv: mv > 0 && c ? c.A3 / mv : 0,
        pl: h.cost && nz(h.cost) > 0 ? p / nz(h.cost) - 1 : null,
      };
    })
    .filter((i) => i.avail > 0 && i.p > 0);
}

export function solveMultiStockSellPlan(
  order: SellCandidateInfo[],
  pred: (sells: MarginSellAction[]) => boolean,
  mode: 'adv' | 'settle',
  lotSize: number
): MarginSellAction[] | null {
  const fixed: MarginSellAction[] = [];
  for (const it of order) {
    const lots = Math.ceil(it.avail / lotSize);
    const mk = (n: number): MarginSellAction[] =>
      n > 0
        ? [
            ...fixed,
            { code: it.code, q: Math.min(n * lotSize, it.avail), p: it.p, mode },
          ]
        : [...fixed];
    const n = findMinInteger(0, lots, (k) => pred(mk(k)));
    if (n !== null) return mk(n);
    fixed.push({ code: it.code, q: it.avail, p: it.p, mode });
  }
  return null;
}

export function formatVndInt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n) || n === -MARGIN_INF) return '—';
  if (n === MARGIN_INF) return 'Không giới hạn';
  const v = Math.round(n);
  return v < 0
    ? `(${Math.abs(v).toLocaleString('vi-VN')})`
    : v.toLocaleString('vi-VN');
}

export function formatRatioPctVi(ratioDecimal: number | null | undefined, digits = 2): string {
  if (ratioDecimal === null || ratioDecimal === undefined || !Number.isFinite(ratioDecimal)) {
    return '—';
  }
  return `${(ratioDecimal * 100).toLocaleString('vi-VN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}
