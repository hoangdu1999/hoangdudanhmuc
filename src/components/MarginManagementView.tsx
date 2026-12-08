import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Calculator,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Layers,
  LayoutGrid,
  Link2,
  ListChecks,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  Sliders,
  Trash2,
  Upload,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  buildMarginSubAccountId,
  buildSellComboCandidates,
  ComputedHoldingInfo,
  ComputedLoanInfo,
  ComputedMarginAccount,
  computeMarginAccount,
  computeSingleLoanInfo,
  createBlankMarginSubAccount,
  DEFAULT_MARGIN_SETTINGS,
  diffIsoDays,
  findMinInteger,
  formatIsoDateVi,
  formatRatioPctVi,
  formatVndInt,
  getVietnameseDow,
  hydrateAccountWithLiveQuotes,
  lim,
  MARGIN_INF,
  MarginCatalogItem,
  MarginGlobalSettings,
  MarginHoldingEntry,
  MarginLoanEntry,
  MarginSellAction,
  MarginSimOptions,
  MarginStatusKind,
  MarginSubAccount,
  nz,
  parseHolidaySet,
  SELL_COMBO_STRATEGIES,
  SellCandidateInfo,
  SellComboStrategyKey,
  shiftWorkdays,
  simulateMarginAccount,
  solveMultiStockSellPlan,
} from '../domain/marginEngine';
import {
  buildZaloUrl,
  CLIENT_SUPPORT_LABELS,
  CLIENT_TIER_LABELS,
  extractBaseAccountNumber,
  formatPhoneVi,
  getClientInitials,
  getVietnamDayKey,
  toIsoDateString,
} from '../domain/clientPortfolio';
import {
  AUTO_LINKED_GROUP_TAG,
  buildLiveMarginZaloMessage,
} from '../domain/marginAutoLink';
import {
  ClientImportPlan,
  ClientPortfolio,
  ClientSupportStatus,
} from '../domain/types';
import { ClientImportModal } from './ClientImportModal';

export type MarginMainTab =
  | 'tong-quan'
  | 'tong-hop'
  | 'tai-khoan'
  | 'dm-kq'
  | 'tinh-huong'
  | 'du-no'
  | 'cong-thuc'
  | 'cai-dat';

export type MarginAccountSubTab = 'tq' | 'nhap' | 'dn' | 'mua' | 'xl' | 'ts';

interface MarginManagementViewProps {
  accounts: MarginSubAccount[];
  settings: MarginGlobalSettings;
  catalog: MarginCatalogItem[];
  clients: ClientPortfolio[];
  quoteVndByTicker: Record<string, number>;
  syncingQuotes?: boolean;
  initialSubAccountQuery?: string | null;
  onSyncQuotes?: () => Promise<void>;
  onSaveAccount: (account: MarginSubAccount) => Promise<MarginSubAccount>;
  onBulkSaveAccounts: (accounts: MarginSubAccount[]) => Promise<number>;
  onDeleteAccount: (id: string) => Promise<void>;
  onSaveConfig: (
    settings: MarginGlobalSettings,
    catalog: MarginCatalogItem[]
  ) => Promise<void>;
  onImportPlan: (plan: ClientImportPlan) => Promise<void>;
  onQuickSupportUpdate?: (
    clientId: string,
    payload: {
      supportStatus: ClientSupportStatus;
      lastContactedAt: string;
      notes: string;
    }
  ) => Promise<void>;
  onOpenClientDossier?: (baseAccountNumber: string) => void;
  onNotify: (msg: string) => void;
}

interface ScenarioState {
  W: number | null;
  sCode: string;
  strat: SellComboStrategyKey;
  sP: number | null;
  sMode: 'adv' | 'settle';
  wT: 'Rw' | 'Rre' | 'C';
  wTC: number | null;
  N: number | null;
  K: number | null;
  tgt: 'Rre' | 'Rw' | 'C';
  tgtC: number | null;
  aCode: string;
  tCode: string;
  tK: number | null;
  tP: number | null;
  tW: number | null;
  eDate: string;
  dCode: string;
  dCash: number | null;
  dSec: number | null;
  dP: number | null;
  dRr: number | null;
  dRc: number | null;
  g: {
    px: number | null;
    dep: number | null;
    wd: number | null;
    sCode: string;
    sQ: number | null;
    sP: number | null;
    sMode: 't0' | 'adv' | 'settle';
    repay: boolean;
    bCode: string;
    bQ: number | null;
    bP: number | null;
  };
}

const createDefaultScenario = (todayIso: string): ScenarioState => ({
  W: null,
  sCode: '*',
  strat: 'auto',
  sP: null,
  sMode: 'adv',
  wT: 'Rw',
  wTC: 0.4,
  N: null,
  K: null,
  tgt: 'Rre',
  tgtC: 0.4,
  aCode: '',
  tCode: '',
  tK: null,
  tP: null,
  tW: null,
  eDate: todayIso,
  dCode: '',
  dCash: null,
  dSec: null,
  dP: null,
  dRr: null,
  dRc: null,
  g: {
    px: null,
    dep: null,
    wd: null,
    sCode: '',
    sQ: null,
    sP: null,
    sMode: 't0',
    repay: true,
    bCode: '',
    bQ: null,
    bP: null,
  },
});

const STATUS_BADGE_LABELS: Record<MarginStatusKind, string> = {
  ok: 'An toàn',
  call: 'Cảnh báo',
  force: 'Xử lý',
  none: 'Không nợ',
  nodm: 'Chưa có DM',
};

function statusBadgeClass(kind: MarginStatusKind): string {
  switch (kind) {
    case 'ok':
      return 'bg-[#30D158]/18 text-[#30D158] border border-[#30D158]/35';
    case 'call':
      return 'bg-[#FF9F0A]/20 text-[#FF9F0A] border border-[#FF9F0A]/40';
    case 'force':
      return 'bg-[#FF453A]/22 text-[#FF6961] border border-[#FF453A]/45';
    case 'nodm':
      return 'bg-[#BF5AF2]/20 text-[#DA8FFF] border border-[#BF5AF2]/35';
    default:
      return 'bg-white/[0.08] text-[#A1A1A6] border border-white/[0.1]';
  }
}

function loanLevelBadgeClass(lv: number): string {
  if (lv >= 3) return 'bg-[#FF3B30] text-white';
  if (lv === 2) return 'bg-[#FF453A]/20 text-[#FF6961] border border-[#FF453A]/40';
  if (lv === 1) return 'bg-[#FF9F0A]/20 text-[#FF9F0A] border border-[#FF9F0A]/40';
  return 'bg-[#30D158]/16 text-[#30D158]';
}

function parseInputNum(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  let norm = cleaned;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(norm)) {
    norm = norm.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(norm)) {
    norm = norm.replace(/,/g, '');
  } else {
    norm = norm.replace(',', '.');
  }
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

const FormulaLabel: React.FC<{ label: string; formula?: string }> = ({
  label,
  formula,
}) => {
  if (!formula) return <span>{label}</span>;
  return (
    <span
      title={formula}
      className="group relative inline-flex cursor-help items-center gap-1 border-b border-dotted border-white/25"
    >
      <span>{label}</span>
      <span className="font-serif text-[11px] font-bold text-[#409CFF] opacity-85">
        ƒ
      </span>
    </span>
  );
};

interface NumberInputCellProps {
  value: number | null | undefined;
  isPercent?: boolean;
  placeholder?: string;
  className?: string;
  onChangeValue: (val: number | null) => void;
}

const NumberInputCell: React.FC<NumberInputCellProps> = ({
  value,
  isPercent = false,
  placeholder = '',
  className = '',
  onChangeValue,
}) => {
  const formatDisplay = useCallback(
    (v: number | null | undefined): string => {
      if (v === null || v === undefined || !Number.isFinite(v)) return '';
      if (isPercent) {
        return Number((v * 100).toFixed(6)).toLocaleString('vi-VN', {
          maximumFractionDigits: 6,
        });
      }
      return v.toLocaleString('vi-VN', { maximumFractionDigits: 4 });
    },
    [isPercent]
  );

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatDisplay(value));

  useEffect(() => {
    if (!focused) {
      setDraft(formatDisplay(value));
    }
  }, [value, focused, formatDisplay]);

  return (
    <div className="relative flex items-center">
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setDraft(formatDisplay(value));
        }}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          const parsed = parseInputNum(text);
          if (text.trim() === '') {
            onChangeValue(null);
          } else if (parsed !== null) {
            onChangeValue(isPercent ? parsed / 100 : parsed);
          }
        }}
        className={`apple-input font-mono-num w-full rounded-xl px-2.5 py-1.5 text-xs ${
          isPercent ? 'pr-6 text-right' : 'text-right'
        } ${className}`}
      />
      {isPercent && (
        <span className="pointer-events-none absolute right-2 text-[11px] text-[#8E8E93]">
          %
        </span>
      )}
    </div>
  );
};

function addDaysIso(iso: string, days: number): string {
  const parts = iso.slice(0, 10).split('-').map(Number);
  const ms = Date.UTC(parts[0] || 1970, (parts[1] || 1) - 1, parts[2] || 1) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

const FORMULA_GROUPS: Array<{
  title: string;
  accent: string;
  rows: Array<[string, string]>;
}> = [
  {
    title: '1. Tài sản & Tỷ lệ Ký quỹ',
    accent: 'border-[#0A84FF]/35',
    rows: [
      [
        'As (Chứng khoán định giá)',
        'Tổng (S + S2 − S1) × Giá tính TS × Re + C3″ ; với C3″ = Nhỏ nhất(C3, KL mua × Giá chặn)',
      ],
      ['Ac (Tiền tính tài sản)', 'Lớn nhất(0, C − C3)'],
      ['Ar (Quyền chờ về)', 'Tổng S4 × Rr × Giá tính TS + C4 × Rc'],
      ['A (Tổng tài sản định giá)', 'As + Ac + C1 + Ar'],
      ['D1 (Tiền mua chưa TT)', 'Lớn nhất(0, C3 − Lớn nhất(0, C − I0))'],
      ['D (Tổng dư nợ)', 'D0 + I0 + D1 + Dx'],
      ['At (Tài sản ròng – NAV)', 'A − D'],
      ['D2 (Nợ có khả năng thu)', 'Nhỏ nhất(D, Lớn nhất(0, Ac + C1))'],
      ['Ra (TL ký quỹ hiện tại)', 'At / (A − D2)'],
      ['Ngưỡng trạng thái', 'Ra ≥ Rw: An toàn · Rf ≤ Ra < Rw: Cảnh báo · Ra < Rf: Xử lý'],
    ],
  },
  {
    title: '2. Định giá & Room theo từng mã',
    accent: 'border-[#30D158]/35',
    rows: [
      [
        'P (Giá tính vay)',
        'Nhỏ nhất(Giá chặn MP, Giá thị trường G); mã ngoài Danh mục KQ có giá tính TS = 0',
      ],
      ['A0i', '(S + S2 − S1) × Giá tính TS + S3 × Giá tính TS'],
      ['A1i', 'Nhỏ nhất(Qmax, S + S2 − S1) × P × Re + C3″'],
      ['A2i (Vay tối đa theo mã)', 'A1i × (Rm + Rn)'],
      ['A3i (Sức vay thực tế mã)', 'Nhỏ nhất(A2i, Room cho khách × P × Re, L7)'],
      [
        'Room cho khách',
        'Room còn lại toàn công ty + Room khách đang dùng (= nợ phân bổ / (P × Re) hoặc ROOM_USED)',
      ],
      ['KL được tính vay', 'Nhỏ nhất(KL, Room cho khách / (Rm + Rn)); phần vượt là KL vượt room'],
    ],
  },
  {
    title: '3. Sức vay & Sức mua',
    accent: 'border-[#64D2FF]/35',
    rows: [
      ['PL (Vay tối đa theo TS)', 'Lớn nhất(0, Tổng A3i + Lớn nhất(0, C + C6 − C3) + C1 − (D0 + I0 + D1))'],
      ['L (Hạn mức vay còn lại)', 'Lớn nhất(0, Nhỏ nhất(L1 − (D0 + D1), L5, L6))'],
      ['TEMP (Trần tiền + HM)', 'Lớn nhất(0, C − C3 − I0) + Nhỏ nhất(L, L7)'],
      [
        'PP (Sức mua công thức)',
        'Nhỏ nhất(PL / R, TEMP); nếu Giá trần > Giá chặn: Nhỏ nhất(PL × Trần / (Trần − Giá chặn + R × Giá chặn), TEMP)',
      ],
      ['PPf (Sức mua cuối cùng)', 'Lớn nhất(PP, Bảo lãnh còn lại)'],
      ['KL mua tối đa', 'Làm tròn xuống theo lô(PPf / (Giá đặt × (1 + Phí mua)))'],
    ],
  },
  {
    title: '4. Phân bổ nợ & Thiếu tiền cuối ngày',
    accent: 'border-[#BF5AF2]/35',
    rows: [
      ['Dmi, Dni (Nợ phân bổ mã)', '(D0 + D1 − C1) × A3i / Tổng A3i × Rm (hoặc Rn) / (Rm + Rn)'],
      ['TL hiện tại của mã', '(KL × Giá × Re − Dmi − Dni) / (KL × Giá × Re)'],
      ['E1 (Tiền thiếu cuối ngày)', 'Lớn nhất(0, C3 − C)'],
      ['E2 (Nợ tối đa giải ngân)', 'Tổng A3i + Lớn nhất(0, C − C3) + C1 − D0 − I0'],
      ['C7 (Bảo lãnh đã dùng)', 'Nhỏ nhất(E1, Lớn nhất(0, E1 − E2))'],
      ['D3 (Giải ngân thực tế)', 'E1 − C7'],
    ],
  },
  {
    title: '5. Xử lý Call Margin & Rút tiền / CK',
    accent: 'border-[#FF9F0A]/35',
    rows: [
      ['Are (Ký quỹ ban đầu)', 'Tổng A0i − Tổng A2i'],
      ['Nộp tiền về Rre', 'Rre × (A − D2) − At'],
      ['Hoặc nộp CK về Rre', '[Rre × (A − D2) − At] / (1 − Rre)'],
      ['Hoặc bán CK về Rre', 'At < 0: D − D2 ; ngược lại: (A − D2) − At / Rre'],
      ['Bán theo mã i', '[(A − D2) × Rre − At] / (1 − Re_i + Re_i × Rre)'],
      ["A'w (TS được rút thô)", 'At − Are − C1 × X − Tiền 205'],
      ['Aw (TS được rút sau PL)', "Nhỏ nhất(A'w, Tổng A3i + Ac + C1 − D)"],
      ['Cw (Tiền có thể rút)', 'Nhỏ nhất(Aw, Ac − (I0 + Dx + Tiền 205))'],
      ['Qw (CK rút được)', 'Nhỏ nhất(Q7 − KL vay / (Rm + Rn), Aw / (P × (Rm + Rn) × Re))'],
      ['WA (Rút tối đa – vay thêm)', 'Nhỏ nhất(PL, Tiền tự có + Hạn mức còn lại L)'],
    ],
  },
];

export const MarginManagementView: React.FC<MarginManagementViewProps> = ({
  accounts,
  settings,
  catalog,
  clients,
  quoteVndByTicker,
  syncingQuotes = false,
  initialSubAccountQuery = null,
  onSyncQuotes,
  onSaveAccount,
  onBulkSaveAccounts,
  onDeleteAccount,
  onSaveConfig,
  onImportPlan,
  onQuickSupportUpdate,
  onOpenClientDossier,
  onNotify,
}) => {
  const todayIso = getVietnamDayKey();
  const [mainTab, setMainTab] = useState<MarginMainTab>('tong-quan');
  const [subTab, setSubTab] = useState<MarginAccountSubTab>('tq');
  const [localAccounts, setLocalAccounts] = useState<MarginSubAccount[]>(accounts);
  const [localSettings, setLocalSettings] = useState<MarginGlobalSettings>(settings);
  const [localCatalog, setLocalCatalog] = useState<MarginCatalogItem[]>(catalog);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(
    accounts[0]?.id ?? null
  );
  const [sumGroup, setSumGroup] = useState<string>('all');
  const [loanFilter, setLoanFilter] = useState<'all' | 'act'>('all');
  const [scen, setScen] = useState<ScenarioState>(() => createDefaultScenario(todayIso));
  const [importOpen, setImportOpen] = useState(false);
  const [syncBadge, setSyncBadge] = useState<string>('Đã đồng bộ Firestore');
  const [armedDeleteAcc, setArmedDeleteAcc] = useState(false);
  const [backupJsonDraft, setBackupJsonDraft] = useState('');
  const [copiedMarginMsgId, setCopiedMarginMsgId] = useState<string | null>(null);
  const [markingContactId, setMarkingContactId] = useState<string | null>(null);

  const clientByBaseAccount = useMemo(() => {
    const map = new Map<string, ClientPortfolio>();
    for (const c of clients) {
      const base = extractBaseAccountNumber(c.accountNumber);
      if (base) {
        map.set(base, c);
      }
    }
    return map;
  }, [clients]);

  const linkedSubAccountsCount = useMemo(() => {
    let count = 0;
    for (const acc of localAccounts) {
      const base = extractBaseAccountNumber(acc.sub) || acc.baseAccount;
      if (base && clientByBaseAccount.has(base)) {
        count++;
      }
    }
    return count;
  }, [localAccounts, clientByBaseAccount]);

  const handleCopyLiveMarginZalo = async (
    acc: MarginSubAccount,
    calc: ComputedMarginAccount
  ) => {
    const base = extractBaseAccountNumber(acc.sub) || acc.baseAccount;
    const linked = base ? clientByBaseAccount.get(base) : null;
    const text = buildLiveMarginZaloMessage(acc, calc, linked);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedMarginMsgId(acc.id);
    window.setTimeout(() => {
      setCopiedMarginMsgId((prev) => (prev === acc.id ? null : prev));
    }, 2200);
    onNotify(`Đã sao chép tin nhắn Ký quỹ cho ${linked?.fullName || acc.name || acc.sub}.`);
  };

  const handleMarkLinkedClientContacted = async (client: ClientPortfolio) => {
    if (!onQuickSupportUpdate) return;
    setMarkingContactId(client.id);
    try {
      await onQuickSupportUpdate(client.id, {
        supportStatus: 'CONTACTED',
        lastContactedAt: new Date().toISOString(),
        notes: client.notes,
      });
      onNotify(`Đã đánh dấu "Đã liên hệ" cho khách hàng ${client.fullName}.`);
    } finally {
      setMarkingContactId(null);
    }
  };

  const renderLinkedClientStrip = (
    acc: MarginSubAccount,
    calc: ComputedMarginAccount
  ) => {
    const base = extractBaseAccountNumber(acc.sub) || acc.baseAccount;
    const linked = base ? clientByBaseAccount.get(base) : undefined;
    const phoneRaw = linked?.phone || acc.phone || '';
    const zaloUrl = buildZaloUrl(phoneRaw);
    const isDedicatedDot10 = Boolean(
      acc.pfAsOf || (acc.group && acc.group !== AUTO_LINKED_GROUP_TAG)
    );

    return (
      <div className="rounded-2xl border border-[#30D158]/25 bg-[#30D158]/[0.07] px-3.5 py-2.5 text-xs">
        <div className="flex flex-col justify-between gap-2.5 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#30D158]">
              <Link2 className="h-3 w-3" />
              {linked
                ? `Đã liên kết KH · ${linked.accountNumber}`
                : 'Tiểu khoản độc lập'}
            </span>
            {linked && (
              <>
                <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] font-semibold text-white">
                  {CLIENT_TIER_LABELS[linked.tier]}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    linked.supportStatus === 'NEEDS_SUPPORT'
                      ? 'bg-[#FF453A]/20 text-[#FF6961]'
                      : linked.supportStatus === 'CONTACTED'
                        ? 'bg-[#30D158]/20 text-[#30D158]'
                        : 'bg-[#0A84FF]/20 text-[#64D2FF]'
                  }`}
                >
                  {CLIENT_SUPPORT_LABELS[linked.supportStatus]}
                </span>
              </>
            )}
            <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10.5px] text-[#A1A1A6]">
              {isDedicatedDot10
                ? 'Danh mục chuẩn tiểu khoản .10 (VBSE)'
                : 'Tự động đồng bộ từ Hồ sơ KH'}
            </span>
            {phoneRaw && (
              <span className="font-mono-num text-[11px] text-[#D1D1D6]">
                · SĐT: {formatPhoneVi(phoneRaw)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyLiveMarginZalo(acc, calc)}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white/[0.1] px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/[0.18]"
            >
              {copiedMarginMsgId === acc.id ? (
                <Check className="h-3 w-3 text-[#30D158]" />
              ) : (
                <Copy className="h-3 w-3 text-[#64D2FF]" />
              )}
              {copiedMarginMsgId === acc.id
                ? 'Đã chép tin Ký quỹ'
                : calc.stt.k === 'call' || calc.stt.k === 'force'
                  ? 'Copy Cảnh báo KQ'
                  : 'Copy tin Ký quỹ'}
            </button>

            {zaloUrl && (
              <a
                href={zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-[#0A84FF]/22 px-3 py-1 text-[11px] font-semibold text-[#64D2FF] transition-colors hover:bg-[#0A84FF]/35"
              >
                <MessageSquare className="h-3 w-3" />
                Chat Zalo
                <ExternalLink className="h-2.5 w-2.5 opacity-75" />
              </a>
            )}

            {linked &&
              onQuickSupportUpdate &&
              linked.supportStatus !== 'CONTACTED' && (
                <button
                  type="button"
                  disabled={markingContactId === linked.id}
                  onClick={() => void handleMarkLinkedClientContacted(linked)}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-[#30D158]/20 px-3 py-1 text-[11px] font-semibold text-[#30D158] transition-colors hover:bg-[#30D158]/32 disabled:opacity-50"
                >
                  <Check className="h-3 w-3" />
                  Đã liên hệ
                </button>
              )}

            {linked && onOpenClientDossier && (
              <button
                type="button"
                onClick={() => onOpenClientDossier(linked.accountNumber)}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1 text-[11px] font-semibold text-[#F5F5F7] transition-colors hover:bg-white/[0.15]"
              >
                Hồ sơ KH
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {linked?.notes && linked.notes.trim() && (
          <div className="mt-1.5 border-t border-white/[0.07] pt-1.5 text-[11px] text-[#D1D1D6]">
            <span className="font-semibold text-[#8E8E93]">Ghi chú chăm sóc: </span>
            {linked.notes}
          </div>
        )}
      </div>
    );
  };

  const pendingAccTimersRef = useRef<Map<string, number>>(new Map());
  const pendingCfgTimerRef = useRef<number | null>(null);
  const latestAccMapRef = useRef<Map<string, MarginSubAccount>>(new Map());
  const latestCfgRef = useRef<{
    settings: MarginGlobalSettings;
    catalog: MarginCatalogItem[];
  }>({ settings, catalog });

  // Sync incoming Firestore snapshots without clobbering actively debounced edits
  useEffect(() => {
    setLocalAccounts((prev) => {
      const pendingIds = new Set(pendingAccTimersRef.current.keys());
      if (pendingIds.size === 0) return accounts;
      const merged = accounts.map((remote) =>
        pendingIds.has(remote.id)
          ? prev.find((p) => p.id === remote.id) ?? remote
          : remote
      );
      for (const p of prev) {
        if (pendingIds.has(p.id) && !merged.some((m) => m.id === p.id)) {
          merged.push(p);
        }
      }
      return merged;
    });
  }, [accounts]);

  useEffect(() => {
    if (pendingCfgTimerRef.current === null) {
      setLocalSettings(settings);
      setLocalCatalog(catalog);
      latestCfgRef.current = { settings, catalog };
    }
  }, [settings, catalog]);

  useEffect(() => {
    if (localAccounts.length === 0) {
      setSelectedAccountId(null);
      return;
    }
    if (!selectedAccountId || !localAccounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(localAccounts[0].id);
    }
  }, [localAccounts, selectedAccountId]);

  // Handle cross-navigation from ClientPortfolioView ("Mở Quản lý Ký quỹ .10 ->")
  useEffect(() => {
    if (!initialSubAccountQuery || localAccounts.length === 0) return;
    const q = initialSubAccountQuery.trim().toUpperCase();
    const base = extractBaseAccountNumber(q);
    const matched =
      localAccounts.find((a) => a.sub.toUpperCase() === q) ??
      localAccounts.find((a) => a.sub.toUpperCase() === `${base}.10`) ??
      localAccounts.find(
        (a) => extractBaseAccountNumber(a.sub) === base || a.baseAccount === base
      );
    if (matched) {
      setSelectedAccountId(matched.id);
      setMainTab('tai-khoan');
      setSubTab('tq');
    }
  }, [initialSubAccountQuery, localAccounts]);

  const queueAccountSave = useCallback(
    (nextAcc: MarginSubAccount) => {
      latestAccMapRef.current.set(nextAcc.id, nextAcc);
      setLocalAccounts((prev) => {
        const idx = prev.findIndex((x) => x.id === nextAcc.id);
        if (idx === -1) return [...prev, nextAcc];
        const copy = [...prev];
        copy[idx] = nextAcc;
        return copy;
      });
      setSyncBadge('Đang lưu...');
      const prevTimer = pendingAccTimersRef.current.get(nextAcc.id);
      if (prevTimer) window.clearTimeout(prevTimer);
      const timer = window.setTimeout(async () => {
        pendingAccTimersRef.current.delete(nextAcc.id);
        const latest = latestAccMapRef.current.get(nextAcc.id);
        if (!latest) return;
        try {
          await onSaveAccount(latest);
          setSyncBadge('Đã lưu Firestore');
        } catch {
          setSyncBadge('Lỗi lưu dữ liệu');
        }
      }, 650);
      pendingAccTimersRef.current.set(nextAcc.id, timer);
    },
    [onSaveAccount]
  );

  const queueConfigSave = useCallback(
    (nextSettings: MarginGlobalSettings, nextCatalog: MarginCatalogItem[]) => {
      setLocalSettings(nextSettings);
      setLocalCatalog(nextCatalog);
      latestCfgRef.current = { settings: nextSettings, catalog: nextCatalog };
      setSyncBadge('Đang lưu...');
      if (pendingCfgTimerRef.current !== null) {
        window.clearTimeout(pendingCfgTimerRef.current);
      }
      pendingCfgTimerRef.current = window.setTimeout(async () => {
        pendingCfgTimerRef.current = null;
        try {
          await onSaveConfig(
            latestCfgRef.current.settings,
            latestCfgRef.current.catalog
          );
          setSyncBadge('Đã lưu Firestore');
        } catch {
          setSyncBadge('Lỗi lưu cài đặt');
        }
      }, 650);
    },
    [onSaveConfig]
  );

  const catalogByCode = useMemo(() => {
    const map = new Map<string, MarginCatalogItem>();
    for (const item of localCatalog) {
      if (item?.code) {
        map.set(item.code.trim().toUpperCase(), item);
      }
    }
    return map;
  }, [localCatalog]);

  const hydrateAndCalc = useCallback(
    (acc: MarginSubAccount): { hydrated: MarginSubAccount; r: ComputedMarginAccount } => {
      const hydrated = hydrateAccountWithLiveQuotes(acc, quoteVndByTicker, localCatalog);
      const r = computeMarginAccount(hydrated, localSettings, localCatalog, todayIso);
      return { hydrated, r };
    },
    [quoteVndByTicker, localCatalog, localSettings, todayIso]
  );

  const simAndCalc = useCallback(
    (acc: MarginSubAccount, opts: MarginSimOptions): ComputedMarginAccount => {
      const hydrated = hydrateAccountWithLiveQuotes(acc, quoteVndByTicker, localCatalog);
      const simmed = simulateMarginAccount(
        hydrated,
        opts,
        localSettings,
        localCatalog,
        todayIso
      );
      return computeMarginAccount(simmed, localSettings, localCatalog, todayIso);
    },
    [quoteVndByTicker, localCatalog, localSettings, todayIso]
  );

  const computedList = useMemo(() => {
    return localAccounts.map((a) => {
      const { hydrated, r } = hydrateAndCalc(a);
      const top = [...r.H].sort((p, q) => q.K - p.K)[0] ?? null;
      const dc = r.dropTo(r.Rw);
      const df = r.dropTo(r.Rf);
      const intTotal = r.loans.reduce((t, l) => t + l.int, 0);
      const nLoan = r.loans.filter((l) => l.cur > 0).length;
      const needCash = r.D > 0 ? r.need(r.Rre).cash : 0;
      return { a, hydrated, r, top, dc, df, intTotal, nLoan, needCash };
    });
  }, [localAccounts, hydrateAndCalc]);

  const activeEntry = useMemo(
    () =>
      computedList.find((x) => x.a.id === selectedAccountId) ??
      computedList[0] ??
      null,
    [computedList, selectedAccountId]
  );

  // Initialize default scenario stock codes when switching sub-accounts
  useEffect(() => {
    const firstCode = activeEntry?.a.holdings[0]?.code ?? '';
    if (!firstCode) return;
    setScen((prev) => ({
      ...prev,
      aCode:
        prev.aCode && activeEntry?.a.holdings.some((h) => h.code === prev.aCode)
          ? prev.aCode
          : firstCode,
      dCode:
        prev.dCode && activeEntry?.a.holdings.some((h) => h.code === prev.dCode)
          ? prev.dCode
          : firstCode,
    }));
  }, [activeEntry?.a.id, activeEntry?.a.holdings]);

  const handleCreateAccount = () => {
    const blank = createBlankMarginSubAccount(
      localSettings,
      `007C${String(localAccounts.length + 1).padStart(6, '0')}.10`,
      'Tiểu khoản ký quỹ mới'
    );
    queueAccountSave(blank);
    setSelectedAccountId(blank.id);
    setMainTab('tai-khoan');
    setSubTab('nhap');
  };

  const handleDuplicateAccount = () => {
    if (!activeEntry) return;
    const src = JSON.parse(JSON.stringify(activeEntry.a)) as MarginSubAccount;
    const newSub = `${src.sub}-COPY`.slice(0, 64);
    src.id = `msub-${Date.now().toString(36)}`;
    src.sub = newSub;
    queueAccountSave(src);
    setSelectedAccountId(src.id);
    onNotify(`Đã nhân bản tiểu khoản ${activeEntry.a.sub}.`);
  };

  const handleDeleteCurrentAccount = async () => {
    if (!activeEntry) return;
    if (!armedDeleteAcc) {
      setArmedDeleteAcc(true);
      window.setTimeout(() => setArmedDeleteAcc(false), 3200);
      return;
    }
    const id = activeEntry.a.id;
    const label = activeEntry.a.sub;
    setArmedDeleteAcc(false);
    setLocalAccounts((prev) => prev.filter((x) => x.id !== id));
    await onDeleteAccount(id);
    onNotify(`Đã xóa tiểu khoản ${label} khỏi Quản lý Ký quỹ.`);
  };

  const handleBootstrapFromExistingMarginClients = async () => {
    const marginClients = clients.filter(
      (c) =>
        (c.marginLoans ?? []).some((l) => l.currentDebt > 0) ||
        Boolean(c.marginRisk)
    );
    if (marginClients.length === 0) {
      onNotify('Chưa có khách hàng vay Margin nào. Hãy bấm Import VBSE 4–5 file để nạp tiểu khoản .10.');
      return;
    }
    const seeded: MarginSubAccount[] = marginClients.map((c) => {
      const base = extractBaseAccountNumber(c.accountNumber);
      const sub = `${base}.10`;
      const blank = createBlankMarginSubAccount(localSettings, sub, c.fullName);
      blank.id = buildMarginSubAccountId(sub);
      blank.phone = c.phone;
      blank.email = c.email;
      blank.accStatus = c.accountStatus;
      blank.C = Math.round((c.cashBalanceMillion || 0) * 1_000_000);
      blank.holdings = c.holdings.map((h) => ({
        code: h.ticker,
        inDM: true,
        S: h.quantity,
        S1: 0,
        S2: 0,
        S3: 0,
        C3: 0,
        S4: 0,
        G: quoteVndByTicker[h.ticker] ?? null,
        MP: null,
        R: localSettings.defR,
        Rm: localSettings.defRm,
        Rn: 0,
        Re: 1,
        Rr: 0,
      }));
      blank.loans = (c.marginLoans ?? [])
        .filter((l) => l.currentDebt > 0)
        .map((l) => ({
          loanNo: l.loanType,
          date: toIsoDateString(l.disbursementDate) || todayIso,
          orig: l.originalDebt || l.currentDebt,
          cur: l.currentDebt,
          due: toIsoDateString(l.maturityDate) || null,
          int0: l.currentDueInterest || 0,
          asOf: c.lastImportedAt ? c.lastImportedAt.slice(0, 10) : todayIso,
          ext: l.renewalCount || 0,
        }));
      return blank;
    });
    await onBulkSaveAccounts(seeded);
    onNotify(
      `Đã khởi tạo ${seeded.length} tiểu khoản .10. Mẹo: Import lại file 3153 để tách riêng cổ phiếu .01 ra khỏi .10 chính xác tuyệt đối!`
    );
  };

  const handlePullCodesIntoCatalog = () => {
    const existingCodes = new Set(
      localCatalog.map((r) => r.code.trim().toUpperCase())
    );
    const additions: MarginCatalogItem[] = [];
    for (const acc of localAccounts) {
      for (const h of acc.holdings) {
        const code = h.code.trim().toUpperCase();
        if (!code || existingCodes.has(code)) continue;
        existingCodes.add(code);
        additions.push({
          code,
          inDM: h.inDM !== false,
          R: h.R ?? localSettings.defR,
          Rm: h.Rm ?? localSettings.defRm,
          Rn: h.Rn ?? 0,
          Re: h.Re ?? 1,
          G: h.G ?? quoteVndByTicker[code] ?? null,
          MP: h.MP ?? null,
          room: h.Q3 ?? h.Q4 ?? null,
          L7: h.L7 ?? null,
        });
      }
    }
    if (additions.length === 0) {
      onNotify('Toàn bộ mã trong các tiểu khoản đã có trong Danh mục KQ.');
      return;
    }
    const nextCatalog = [...localCatalog, ...additions];
    queueConfigSave(localSettings, nextCatalog);
    onNotify(`Đã lấy thêm ${additions.length} mã từ các tiểu khoản vào Danh mục KQ.`);
  };

  const handleFillCatalogLivePrices = async () => {
    if (onSyncQuotes) {
      await onSyncQuotes();
    }
    let updatedCount = 0;
    const nextCatalog = localCatalog.map((item) => {
      const code = item.code.trim().toUpperCase();
      const livePx = quoteVndByTicker[code];
      if (livePx && livePx > 0 && livePx !== item.G) {
        updatedCount++;
        return { ...item, G: livePx };
      }
      return item;
    });
    if (updatedCount > 0) {
      queueConfigSave(localSettings, nextCatalog);
      onNotify(`Đã điền giá thị trường cho ${updatedCount} mã trong Danh mục KQ.`);
    } else {
      onNotify('Đã đồng bộ giá thị trường mới nhất.');
    }
  };

  // =========================================================
  // TAB 1: TỔNG QUAN
  // =========================================================
  const renderOverviewTab = () => {
    const sorted = [...computedList].sort(
      (p, q) => (p.r.Ra ?? 9) - (q.r.Ra ?? 9)
    );
    const tA = sorted.reduce((t, x) => t + x.r.A, 0);
    const tD = sorted.reduce((t, x) => t + x.r.D, 0);
    const tD0 = sorted.reduce((t, x) => t + x.r.D0, 0);
    const tI = sorted.reduce((t, x) => t + x.intTotal, 0);
    const tAt = sorted.reduce((t, x) => t + x.r.At, 0);
    const tDen = sorted.reduce((t, x) => t + x.r.den, 0);
    const tPP = sorted.reduce((t, x) => t + x.r.PPf, 0);
    const tCw = sorted.reduce((t, x) => t + x.r.Cw, 0);
    const tNeed = sorted.reduce((t, x) => t + x.needCash, 0);
    const raAll = tD > 0 && tDen > 0 ? tAt / tDen : null;

    const cnt: Record<MarginStatusKind, number> = {
      ok: 0,
      call: 0,
      force: 0,
      none: 0,
      nodm: 0,
    };
    sorted.forEach((x) => {
      cnt[x.r.stt.k]++;
    });

    const lim30 = addDaysIso(todayIso, 30);
    const rollAll: Array<{
      x: (typeof sorted)[number];
      l: ComputedLoanInfo;
    }> = [];
    sorted.forEach((x) => {
      x.r.loans.forEach((l) => {
        if (l.cur > 0 && l.roll) rollAll.push({ x, l });
      });
    });
    rollAll.sort((p, q) => String(p.l.roll).localeCompare(String(q.l.roll)));
    const roll30 = rollAll.filter((o) => o.l.roll! <= lim30);
    const lateRolls = rollAll.filter((o) => o.l.lv >= 2);

    const symMap = new Map<
      string,
      { code: string; q: number; v: number; d: number; accIds: Set<string> }
    >();
    sorted.forEach((x) => {
      x.r.H.forEach((h) => {
        const prev = symMap.get(h.code) ?? {
          code: h.code,
          q: 0,
          v: 0,
          d: 0,
          accIds: new Set<string>(),
        };
        prev.q += h.q;
        prev.v += h.q * h.Gr;
        prev.d += (h.Dm || 0) + (h.Dn || 0);
        prev.accIds.add(x.a.id);
        symMap.set(h.code, prev);
      });
    });
    const syms = Array.from(symMap.values()).sort((p, q) => q.v - p.v);
    const totalSymVal = syms.reduce((t, o) => t + o.v, 0) || 1;

    const todos: Array<{
      lv: number;
      x: (typeof sorted)[number];
      text: string;
    }> = [];
    sorted.forEach((x) => {
      if (x.r.stt.k === 'nodm') {
        todos.push({
          lv: 2,
          x,
          text: 'Đã có dư nợ nhưng chưa có danh mục chứng khoán định giá (.10)',
        });
      }
      if (x.r.stt.k === 'force') {
        todos.push({
          lv: 3,
          x,
          text: `Dưới tỷ lệ xử lý: Ra ${formatRatioPctVi(x.r.Ra, 2)} – cần nộp ${formatVndInt(x.needCash)} ₫ hoặc bán ${formatVndInt(x.r.need(x.r.Rre).sell)} ₫`,
        });
      } else if (x.r.stt.k === 'call') {
        todos.push({
          lv: 2,
          x,
          text: `Dưới tỷ lệ cảnh báo: Ra ${formatRatioPctVi(x.r.Ra, 2)} – cần nộp ${formatVndInt(x.needCash)} ₫`,
        });
      } else if (x.dc && x.dc.drop > 0 && x.dc.drop < 0.1) {
        todos.push({
          lv: 1,
          x,
          text: `Chỉ còn cách ngưỡng cảnh báo ${formatRatioPctVi(x.dc.drop, 1)} biên độ giảm giá`,
        });
      }
      x.r.loans.forEach((l) => {
        if (l.lv >= 2) {
          todos.push({
            lv: l.lv,
            x,
            text: `Khoản vay ${formatVndInt(l.cur)} ₫: ${l.st.toLowerCase()} (đảo ngày ${formatIsoDateVi(l.roll)})`,
          });
        } else if (l.lv === 1) {
          todos.push({
            lv: 1,
            x,
            text: `Sắp đến ngày đảo nợ ${formatIsoDateVi(l.roll)}: ${formatVndInt(l.val)} ₫`,
          });
        }
      });
    });
    todos.sort((p, q) => q.lv - p.lv);

    return (
      <div className="space-y-5">
        {/* Hero Status Card */}
        <section className="apple-card rounded-[22px] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
                <span>
                  Bảng điều khiển ký quỹ · {getVietnameseDow(todayIso)},{' '}
                  {formatIsoDateVi(todayIso)}
                </span>
                {linkedSubAccountsCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/16 px-2.5 py-0.5 text-[10.5px] font-bold normal-case tracking-normal text-[#30D158]">
                    <Link2 className="h-3 w-3" />
                    Tự động liên kết {linkedSubAccountsCount} KH đang ký quỹ
                  </span>
                )}
              </div>
              <h2 className="font-display mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">
                {cnt.force > 0
                  ? `${cnt.force} tiểu khoản cần xử lý giải chấp ngay`
                  : cnt.call > 0
                    ? `${cnt.call} tiểu khoản đang dưới ngưỡng cảnh báo`
                    : sorted.length > 0
                      ? 'Toàn bộ tiểu khoản ký quỹ đang an toàn'
                      : 'Chưa có tiểu khoản ký quỹ (.10)'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="apple-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
              >
                <Upload className="h-3.5 w-3.5" />
                Import VBSE (1–5 file)
              </button>
              {onSyncQuotes && sorted.length > 0 && (
                <button
                  type="button"
                  disabled={syncingQuotes}
                  onClick={() => void onSyncQuotes()}
                  className="apple-btn-tinted inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncingQuotes ? 'animate-spin' : ''}`}
                  />
                  {syncingQuotes ? 'Đang lấy giá...' : 'Cập nhật giá TT'}
                </button>
              )}
              <button
                type="button"
                onClick={handleCreateAccount}
                className="apple-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm tiểu khoản
              </button>
            </div>
          </div>

          {sorted.length === 0 && (
            <div className="rounded-2xl border border-[#0A84FF]/30 bg-[#0A84FF]/10 p-4 text-xs text-[#A1A1A6] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-bold text-white">
                  Chưa có tiểu khoản Margin (.10) trong phân hệ Ký quỹ
                </div>
                <p className="mt-0.5">
                  Hãy bấm <strong className="text-[#409CFF]">Import VBSE (1–5 file)</strong> để hệ thống tự động tách riêng chứng khoán &amp; dư nợ của tiểu khoản <code className="font-mono-num text-[#30D158]">.10</code> (không lẫn cổ phiếu <code className="font-mono-num">.01</code>), hoặc khởi tạo tạm từ danh sách khách đang vay Margin hiện có.
                </p>
              </div>
              {clients.some((c) => (c.marginLoans?.length ?? 0) > 0) && (
                <button
                  type="button"
                  onClick={() => void handleBootstrapFromExistingMarginClients()}
                  className="apple-btn-tinted shrink-0 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  Khởi tạo nhanh từ KH đang vay
                </button>
              )}
            </div>
          )}

          {/* 8 Executive KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="apple-well rounded-2xl p-3.5">
              <div className="text-xs text-[#A1A1A6]">Tổng tài sản định giá (A)</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-white sm:text-xl">
                {formatVndInt(tA)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                {sorted.length} tiểu khoản · {syms.length} mã
              </div>
            </div>

            <div className="apple-well rounded-2xl p-3.5">
              <div className="text-xs text-[#A1A1A6]">Tổng nợ vay Margin (D0)</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-[#409CFF] sm:text-xl">
                {formatVndInt(tD0)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                {rollAll.length} khoản vay đang mở
              </div>
            </div>

            <div className="apple-well rounded-2xl p-3.5">
              <div className="text-xs text-[#A1A1A6]">Tổng lãi phải trả (I0)</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-white sm:text-xl">
                {formatVndInt(tI)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                Tổng dư nợ D: {formatVndInt(tD)}
              </div>
            </div>

            <div className="apple-well rounded-2xl p-3.5">
              <div className="text-xs text-[#A1A1A6]">Tài sản ròng – NAV (At)</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-[#30D158] sm:text-xl">
                {formatVndInt(tAt)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                Đòn bẩy{' '}
                {tAt > 0
                  ? `${(tA / tAt).toLocaleString('vi-VN', {
                      maximumFractionDigits: 2,
                    })}x`
                  : '—'}
              </div>
            </div>

            <div className="apple-well rounded-2xl p-3.5">
              <div className="text-xs text-[#A1A1A6]">
                <FormulaLabel
                  label="TL toàn danh mục"
                  formula="Tổng At / Tổng (A − D2)"
                />
              </div>
              <div
                className={`font-mono-num mt-1 text-lg font-bold sm:text-xl ${
                  raAll === null
                    ? 'text-white'
                    : raAll < 0.35
                      ? 'text-[#FF453A]'
                      : raAll < 0.4
                        ? 'text-[#FF9F0A]'
                        : 'text-[#30D158]'
                }`}
              >
                {formatRatioPctVi(raAll, 2)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                Bình quân gia quyền giá trị
              </div>
            </div>

            <div className="apple-well rounded-2xl p-3.5">
              <div className="text-xs text-[#A1A1A6]">Tổng sức mua (PPf)</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-white sm:text-xl">
                {formatVndInt(tPP)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                Theo mã muốn mua từng TK
              </div>
            </div>

            <div className="apple-well rounded-2xl p-3.5">
              <div className="text-xs text-[#A1A1A6]">Tổng tiền có thể rút (Cw)</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-[#64D2FF] sm:text-xl">
                {formatVndInt(tCw)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                Rút tiền mặt không vi phạm TL
              </div>
            </div>

            <div
              className={`rounded-2xl p-3.5 ${
                tNeed > 0
                  ? 'border border-[#FF453A]/40 bg-[#FF453A]/14'
                  : 'apple-well'
              }`}
            >
              <div className="text-xs text-[#A1A1A6]">Cần nộp về TL duy trì</div>
              <div
                className={`font-mono-num mt-1 text-lg font-bold sm:text-xl ${
                  tNeed > 0 ? 'text-[#FF6961]' : 'text-white'
                }`}
              >
                {formatVndInt(tNeed)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                {tNeed > 0 ? 'Có tiểu khoản thiếu ký quỹ' : 'Không tiểu khoản nào thiếu'}
              </div>
            </div>
          </div>
        </section>

        {/* 4-Card Operational Grid */}
        {sorted.length > 0 && (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* Card 1: Per-Subaccount 3-Zone Ratio Bars */}
            <div className="apple-card rounded-[22px] p-5 space-y-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Tỷ lệ ký quỹ từng tiểu khoản
                </h3>
                <p className="text-xs text-[#8E8E93]">
                  Đỏ: dưới TL xử lý · Vàng: vùng cảnh báo · Xanh: an toàn. Nhấn để mở chi tiết tiểu khoản.
                </p>
              </div>
              <div className="fin-scrollbar max-h-80 space-y-2 overflow-y-auto pr-1">
                {sorted.slice(0, 40).map((x) => {
                  const clamp100 = (v: number) =>
                    Math.max(0, Math.min(100, (v || 0) * 100));
                  const rfPct = clamp100(x.r.Rf);
                  const rwPct = clamp100(x.r.Rw);
                  const pos = x.r.Ra === null ? 100 : clamp100(x.r.Ra);
                  return (
                    <button
                      key={x.a.id}
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(x.a.id);
                        setMainTab('tai-khoan');
                      }}
                      className="apple-well flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.08]"
                    >
                      <div className="w-36 shrink-0 truncate">
                        <div className="font-mono-num text-xs font-bold text-white">
                          {x.a.sub}
                        </div>
                        <div className="truncate text-[11px] text-[#A1A1A6]">
                          {x.a.name}
                        </div>
                      </div>

                      <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="absolute inset-y-0 left-0 bg-[#FF453A]/55"
                          style={{ width: `${rfPct}%` }}
                        />
                        <div
                          className="absolute inset-y-0 bg-[#FF9F0A]/55"
                          style={{
                            left: `${rfPct}%`,
                            width: `${Math.max(0, rwPct - rfPct)}%`,
                          }}
                        />
                        <div
                          className="absolute inset-y-0 right-0 bg-[#30D158]/35"
                          style={{ left: `${rwPct}%` }}
                        />
                        <div
                          className="absolute top-1/2 h-3.5 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
                          style={{ left: `${pos}%` }}
                        />
                      </div>

                      <div className="flex w-36 shrink-0 items-center justify-end gap-1.5">
                        <span className="font-mono-num text-xs font-bold text-white">
                          {x.r.Ra === null ? 'Không nợ' : formatRatioPctVi(x.r.Ra, 2)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${statusBadgeClass(
                            x.r.stt.k
                          )}`}
                        >
                          {STATUS_BADGE_LABELS[x.r.stt.k]}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Card 2: Status Distribution & Action To-Do List */}
            <div className="apple-card rounded-[22px] p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white">
                Trạng thái &amp; Việc cần xử lý
              </h3>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
                {cnt.force > 0 && (
                  <div
                    className="bg-[#FF453A]"
                    style={{ flex: cnt.force }}
                    title={`Xử lý: ${cnt.force}`}
                  />
                )}
                {cnt.call > 0 && (
                  <div
                    className="bg-[#FF9F0A]"
                    style={{ flex: cnt.call }}
                    title={`Cảnh báo: ${cnt.call}`}
                  />
                )}
                {cnt.ok > 0 && (
                  <div
                    className="bg-[#30D158]"
                    style={{ flex: cnt.ok }}
                    title={`An toàn: ${cnt.ok}`}
                  />
                )}
                {cnt.nodm > 0 && (
                  <div
                    className="bg-[#BF5AF2]"
                    style={{ flex: cnt.nodm }}
                    title={`Chưa có DM: ${cnt.nodm}`}
                  />
                )}
                {cnt.none > 0 && (
                  <div
                    className="bg-white/25"
                    style={{ flex: cnt.none }}
                    title={`Không nợ: ${cnt.none}`}
                  />
                )}
              </div>

              <div className="flex flex-wrap gap-3 text-xs text-[#A1A1A6]">
                <span>
                  <strong className="text-[#FF453A]">●</strong> Xử lý: <b>{cnt.force}</b>
                </span>
                <span>
                  <strong className="text-[#FF9F0A]">●</strong> Cảnh báo: <b>{cnt.call}</b>
                </span>
                <span>
                  <strong className="text-[#30D158]">●</strong> An toàn: <b>{cnt.ok}</b>
                </span>
                <span>
                  <strong className="text-[#BF5AF2]">●</strong> Chưa có DM:{' '}
                  <b>{cnt.nodm}</b>
                </span>
                <span>
                  <strong className="text-white/50">●</strong> Không nợ: <b>{cnt.none}</b>
                </span>
              </div>

              {todos.length === 0 ? (
                <div className="rounded-xl border border-[#30D158]/30 bg-[#30D158]/10 px-4 py-3 text-xs font-semibold text-[#30D158]">
                  Không có cảnh báo tỷ lệ hay khoản vay nào cần đảo gấp hôm nay.
                </div>
              ) : (
                <div className="fin-scrollbar max-h-60 space-y-1.5 overflow-y-auto pr-1">
                  {todos.slice(0, 12).map((t, idx) => (
                    <button
                      key={`${t.x.a.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(t.x.a.id);
                        setMainTab('tai-khoan');
                      }}
                      className={`flex w-full flex-col gap-0.5 rounded-xl border px-3.5 py-2 text-left text-xs transition-colors ${
                        t.lv >= 3
                          ? 'border-[#FF453A]/40 bg-[#FF453A]/14 hover:bg-[#FF453A]/22'
                          : t.lv === 2
                            ? 'border-[#FF9F0A]/35 bg-[#FF9F0A]/12 hover:bg-[#FF9F0A]/20'
                            : 'border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="font-bold text-white">
                        <span className="font-mono-num text-[#409CFF]">{t.x.a.sub}</span>{' '}
                        · {t.x.a.name}
                      </div>
                      <div className="text-[#A1A1A6]">{t.text}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Card 3: 30-Day Rollover Schedule */}
            <div className="apple-card rounded-[22px] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Lịch đảo nợ 30 ngày tới
                  </h3>
                  <p className="text-xs text-[#8E8E93]">
                    {roll30.length} khoản · Giá trị đảo{' '}
                    <strong className="font-mono-num text-white">
                      {formatVndInt(roll30.reduce((t, o) => t + o.l.val, 0))} ₫
                    </strong>
                    {lateRolls.length > 0 && (
                      <span className="ml-1.5 font-bold text-[#FF453A]">
                        · {lateRolls.length} khoản cần đảo / quá hạn
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMainTab('du-no')}
                  className="text-xs font-semibold text-[#409CFF] hover:underline"
                >
                  Xem tất cả →
                </button>
              </div>

              {roll30.length === 0 ? (
                <div className="apple-well rounded-xl px-4 py-6 text-center text-xs text-[#8E8E93]">
                  Không có khoản vay nào đến ngày đảo nợ trong 30 ngày tới.
                </div>
              ) : (
                <div className="fin-scrollbar max-h-64 space-y-2 overflow-y-auto pr-1">
                  {roll30.slice(0, 10).map((o, idx) => (
                    <button
                      key={`${o.x.a.id}-roll-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(o.x.a.id);
                        setMainTab('tai-khoan');
                        setSubTab('dn');
                      }}
                      className="apple-well flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs hover:bg-white/[0.08]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="rounded-lg bg-white/[0.08] px-2.5 py-1 text-center shrink-0">
                          <div className="font-mono-num font-bold text-white">
                            {o.l.roll!.slice(8, 10)}/{o.l.roll!.slice(5, 7)}
                          </div>
                          <div className="text-[10px] text-[#8E8E93]">
                            {getVietnameseDow(o.l.roll)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-bold text-white">
                            <span className="font-mono-num text-[#409CFF]">
                              {o.x.a.sub}
                            </span>{' '}
                            · {o.x.a.name}
                          </div>
                          <div className="truncate text-[11px] text-[#8E8E93]">
                            Đến hạn {formatIsoDateVi(o.l.due)} · {o.l.st}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num shrink-0 font-bold text-[#FF9F0A]">
                        {formatVndInt(o.l.val)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Card 4: Collateral Concentration vs Allocated Debt */}
            <div className="apple-card rounded-[22px] p-5 space-y-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Cơ cấu tài sản ký quỹ &amp; Dư nợ phân bổ theo mã
                </h3>
                <p className="text-xs text-[#8E8E93]">
                  Thanh xanh: Giá trị thị trường trên TK .10 · Thanh cam: Dư nợ phân bổ vào mã.
                </p>
              </div>
              {syms.length === 0 ? (
                <div className="apple-well rounded-xl px-4 py-6 text-center text-xs text-[#8E8E93]">
                  Chưa có mã chứng khoán ký quỹ nào được định giá.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {syms.slice(0, 8).map((o) => (
                    <div key={o.code} className="flex items-center gap-3 text-xs">
                      <div className="w-28 shrink-0">
                        <div className="font-mono-num font-bold text-white">
                          {o.code}
                        </div>
                        <div className="font-mono-num text-[10px] text-[#8E8E93]">
                          {formatVndInt(o.q)} cp · {o.accIds.size} TK
                        </div>
                      </div>
                      <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-[#0A84FF]"
                          style={{
                            width: `${Math.min(100, (o.v / totalSymVal) * 100).toFixed(1)}%`,
                          }}
                        />
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-[#FF9F0A]/85"
                          style={{
                            width: `${Math.min(100, (o.d / totalSymVal) * 100).toFixed(1)}%`,
                          }}
                        />
                      </div>
                      <div className="w-28 shrink-0 text-right font-mono-num">
                        <div className="font-bold text-white">
                          {formatRatioPctVi(o.v / totalSymVal, 1)}
                        </div>
                        <div className="text-[10px] text-[#8E8E93]">
                          {formatVndInt(o.v)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Full Sub-Account Summary Table */}
        {sorted.length > 0 && (
          <section className="apple-card overflow-hidden rounded-[22px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#2C2C2E]/65 px-5 py-3.5">
              <h3 className="font-display text-sm font-bold text-white">
                Chi tiết tiểu khoản Ký quỹ, xếp theo tỷ lệ thấp nhất ({sorted.length} tiểu khoản)
              </h3>
              <button
                type="button"
                onClick={() => setMainTab('tong-hop')}
                className="text-xs font-semibold text-[#409CFF] hover:underline"
              >
                Mở Bảng cân đối tổng hợp →
              </button>
            </div>

            <div className="fin-scrollbar overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.08] bg-[#1C1C1E] text-[#A1A1A6]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Tiểu khoản</th>
                    <th className="px-3.5 py-2.5 font-semibold">Khách hàng</th>
                    <th className="px-3.5 py-2.5 font-semibold">Mã chính</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Tổng TS (A)</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Nợ vay (D0)</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Lãi (I0)</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">NAV (At)</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">TL hiện tại</th>
                    <th className="px-3.5 py-2.5 font-semibold">Trạng thái</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Giảm đến CB</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Giá CB / XL</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Cần nộp</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Sức mua</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Có thể rút</th>
                    <th className="px-3.5 py-2.5 font-semibold">Đảo nợ gần nhất</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {sorted.map(({ a, r, top, dc, df, intTotal, nLoan, needCash }) => (
                    <tr
                      key={a.id}
                      onClick={() => {
                        setSelectedAccountId(a.id);
                        setMainTab('tai-khoan');
                      }}
                      className="cursor-pointer transition-colors hover:bg-white/[0.05]"
                    >
                      <td className="font-mono-num px-3.5 py-2.5 font-bold text-[#409CFF] whitespace-nowrap">
                        {a.sub}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        {(() => {
                          const base =
                            extractBaseAccountNumber(a.sub) || a.baseAccount;
                          const linked = base
                            ? clientByBaseAccount.get(base)
                            : undefined;
                          return (
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-white">
                                  {a.name}
                                </span>
                                {linked && (
                                  <span
                                    title={`Đã tự động liên kết Hồ sơ KH ${linked.accountNumber}`}
                                    className="inline-flex items-center gap-0.5 rounded-full bg-[#30D158]/18 px-1.5 py-0.2 text-[9.5px] font-bold text-[#30D158]"
                                  >
                                    <Link2 className="h-2.5 w-2.5" />
                                    {CLIENT_TIER_LABELS[linked.tier]}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#8E8E93]">
                                {linked ? (
                                  <span
                                    className={
                                      linked.supportStatus === 'NEEDS_SUPPORT'
                                        ? 'font-semibold text-[#FF6961]'
                                        : linked.supportStatus === 'CONTACTED'
                                          ? 'text-[#30D158]'
                                          : 'text-[#A1A1A6]'
                                    }
                                  >
                                    {CLIENT_SUPPORT_LABELS[linked.supportStatus]}
                                  </span>
                                ) : a.broker ? (
                                  <span>NVCS: {a.broker}</span>
                                ) : null}
                                {(linked?.phone || a.phone) && (
                                  <span className="font-mono-num">
                                    · {formatPhoneVi(linked?.phone || a.phone || '')}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 whitespace-nowrap">
                        {top ? (
                          <div>
                            <strong className="text-white">{top.code}</strong>
                            <div className="text-[10px] text-[#8E8E93]">
                              {formatVndInt(top.q)} cp · {formatVndInt(top.Gr)}
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right text-white">
                        {formatVndInt(r.A)}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right text-[#409CFF]">
                        <div>{formatVndInt(r.D0)}</div>
                        <div className="text-[10px] text-[#8E8E93]">{nLoan} khoản</div>
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right text-white">
                        {formatVndInt(intTotal)}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right text-[#30D158]">
                        {formatVndInt(r.At)}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right font-bold text-white">
                        {formatRatioPctVi(r.Ra, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(
                            r.stt.k
                          )}`}
                        >
                          {STATUS_BADGE_LABELS[r.stt.k]}
                        </span>
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right whitespace-nowrap">
                        {dc ? (
                          dc.drop <= 0 ? (
                            <strong className="text-[#FF453A]">Đã chạm</strong>
                          ) : (
                            formatRatioPctVi(dc.drop, 1)
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right whitespace-nowrap text-[#A1A1A6]">
                        {top && dc && dc.k > 0 ? formatVndInt(top.Gr * dc.k) : '—'} /{' '}
                        {top && df && df.k > 0 ? formatVndInt(top.Gr * df.k) : '—'}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right font-bold text-[#FF6961]">
                        {needCash > 0 ? formatVndInt(needCash) : '0'}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right text-white">
                        {formatVndInt(r.PPf)}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 text-right text-[#64D2FF]">
                        {formatVndInt(r.Cw)}
                      </td>
                      <td className="font-mono-num px-3.5 py-2.5 whitespace-nowrap text-[#A1A1A6]">
                        {r.next ? (
                          <div>
                            <div className="text-white">
                              {formatIsoDateVi(r.next.roll)}
                            </div>
                            <div className="text-[10px] text-[#8E8E93]">
                              {formatVndInt(r.next.val)}
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-white/[0.12] bg-[#2C2C2E]/80 font-mono-num font-bold text-white">
                  <tr>
                    <td colSpan={3} className="px-3.5 py-2.5">
                      Tổng cộng
                    </td>
                    <td className="px-3.5 py-2.5 text-right">{formatVndInt(tA)}</td>
                    <td className="px-3.5 py-2.5 text-right text-[#409CFF]">
                      {formatVndInt(tD0)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">{formatVndInt(tI)}</td>
                    <td className="px-3.5 py-2.5 text-right text-[#30D158]">
                      {formatVndInt(tAt)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      {formatRatioPctVi(raAll, 2)}
                    </td>
                    <td colSpan={3} />
                    <td className="px-3.5 py-2.5 text-right text-[#FF6961]">
                      {formatVndInt(tNeed)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">{formatVndInt(tPP)}</td>
                    <td className="px-3.5 py-2.5 text-right text-[#64D2FF]">
                      {formatVndInt(tCw)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )}
      </div>
    );
  };

  // =========================================================
  // TAB 2: TỔNG HỢP (STATEMENT MATRIX)
  // =========================================================
  const renderSummaryMatrixTab = () => {
    if (computedList.length === 0) {
      return (
        <div className="apple-card rounded-[22px] p-10 text-center text-sm text-[#A1A1A6]">
          Chưa có tiểu khoản nào để tổng hợp.
        </div>
      );
    }

    const groups = new Map<string, typeof computedList>();
    for (const item of computedList) {
      const base = extractBaseAccountNumber(item.a.sub) || item.a.baseAccount || 'KHAC';
      const arr = groups.get(base) ?? [];
      arr.push(item);
      groups.set(base, arr);
    }
    const baseKeys = Array.from(groups.keys()).sort();
    const effectiveSel = sumGroup !== 'all' && groups.has(sumGroup) ? sumGroup : 'all';
    const activeItems =
      effectiveSel === 'all' ? computedList : (groups.get(effectiveSel) ?? []);
    // Cap displayed columns at 12 for horizontal readability while Total sums all activeItems
    const shownColumns = activeItems.slice(0, 12);

    type MatrixRow =
      | { section: string }
      | {
          label: string;
          kind?: 'money' | 'pct' | 'status' | 'count' | 'date';
          bold?: boolean;
          fn: (r: ComputedMarginAccount) => number | string | null;
        };

    const rows: MatrixRow[] = [
      { section: 'Tiền' },
      { label: 'Số dư tiền (C)', fn: (r) => r.C },
      { label: 'Tiền bán có thể nhận (C1)', fn: (r) => r.C1 },
      { label: 'Tiền cổ tức chờ về (C4)', fn: (r) => r.C4 },
      { section: 'Chứng khoán định giá' },
      { label: 'Giá trị CK hiện có', fn: (r) => r.sAsS },
      { label: 'Giá trị CK chờ về', fn: (r) => r.sAsW },
      { label: 'Quyền chờ về (Ar)', fn: (r) => r.Ar },
      { label: 'Tổng tài sản định giá (A)', bold: true, fn: (r) => r.A },
      { section: 'Tổng dư nợ' },
      { label: 'Tiền mua chưa thanh toán (D1)', fn: (r) => r.D1 },
      { label: 'Nợ vay Margin (D0)', fn: (r) => r.D0 },
      { label: 'Nợ khác (Dx)', fn: (r) => r.Dx },
      { label: 'Tổng lãi phải trả (I0)', fn: (r) => r.I0 },
      { label: 'Tổng dư nợ (D)', bold: true, fn: (r) => r.D },
      { label: 'Phí tạm tính (Tiền 205)', fn: (r) => r.T205 },
      { section: 'Tài sản ròng & Tỷ lệ' },
      { label: 'Tài sản ròng định giá – NAV (At)', bold: true, fn: (r) => r.At },
      { label: 'TL hiện tại (Ra)', kind: 'pct', bold: true, fn: (r) => r.Ra },
      { label: 'Trạng thái', kind: 'status', fn: (r) => r.stt.k },
      { label: 'Giá trị ký quỹ ban đầu (Are)', fn: (r) => r.Are },
      { label: 'Vay tối đa theo tài sản (PL)', fn: (r) => r.PL },
      { label: 'Tiền có thể rút (Cw)', fn: (r) => r.Cw },
      { label: 'Sức mua (PPf)', fn: (r) => r.PPf },
      {
        label: 'Cần nộp về TL duy trì',
        fn: (r) => (r.D > 0 ? r.need(r.Rre).cash : 0),
      },
      { section: 'Khoản vay' },
      {
        label: 'Số khoản vay đang mở',
        kind: 'count',
        fn: (r) => r.loans.filter((l) => l.cur > 0).length,
      },
      {
        label: 'Ngày đảo nợ gần nhất',
        kind: 'date',
        fn: (r) => r.next?.roll ?? null,
      },
    ];

    const renderAgg = (row: Exclude<MatrixRow, { section: string }>) => {
      if (row.kind === 'pct') {
        const At = activeItems.reduce((t, x) => t + x.r.At, 0);
        const den = activeItems.reduce((t, x) => t + x.r.den, 0);
        const D = activeItems.reduce((t, x) => t + x.r.D, 0);
        return D > 0 && den > 0 ? formatRatioPctVi(At / den, 2) : '—';
      }
      if (row.kind === 'status') {
        return `${activeItems.filter((x) => x.r.stt.k === 'ok').length} AT / ${
          activeItems.filter((x) => x.r.stt.k === 'call' || x.r.stt.k === 'force')
            .length
        } CB-XL`;
      }
      if (row.kind === 'date') {
        const earliest = activeItems
          .map((x) => x.r.next?.roll)
          .filter((d): d is string => Boolean(d))
          .sort()[0];
        return earliest ? formatIsoDateVi(earliest) : '—';
      }
      const sum = activeItems.reduce((t, x) => t + Number(row.fn(x.r) || 0), 0);
      return row.kind === 'count' ? String(sum) : formatVndInt(sum);
    };

    return (
      <div className="space-y-4">
        <section className="apple-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Bảng cân đối tổng hợp ({activeItems.length} tiểu khoản)
            </h2>
            <p className="text-xs text-[#8E8E93]">
              Đối chiếu song song toàn bộ chỉ tiêu Tiền, Tài sản định giá, Dư nợ và Sức mua giữa các tiểu khoản.
            </p>
          </div>
          <select
            aria-label="Lọc theo tài khoản gốc"
            value={effectiveSel}
            onChange={(e) => setSumGroup(e.target.value)}
            className="apple-input min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold"
          >
            <option value="all">Tất cả tiểu khoản ({computedList.length})</option>
            {baseKeys.map((k) => {
              const first = groups.get(k)?.[0];
              return (
                <option key={k} value={k}>
                  TK {k} — {first?.a.name} ({groups.get(k)?.length} TK)
                </option>
              );
            })}
          </select>
        </section>

        <section className="apple-card overflow-hidden rounded-[22px]">
          <div className="fin-scrollbar overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] bg-[#2C2C2E] text-[#A1A1A6]">
                <tr>
                  <th className="sticky left-0 bg-[#2C2C2E] px-4 py-3 font-semibold">
                    Chỉ tiêu
                  </th>
                  {shownColumns.map((col) => (
                    <th
                      key={col.a.id}
                      onClick={() => {
                        setSelectedAccountId(col.a.id);
                        setMainTab('tai-khoan');
                      }}
                      className="cursor-pointer px-3.5 py-3 text-right font-semibold hover:text-white whitespace-nowrap"
                    >
                      <div className="font-mono-num font-bold text-[#409CFF]">
                        {col.a.sub}
                      </div>
                      <div className="max-w-[130px] truncate text-[10px] font-normal text-[#A1A1A6]">
                        {col.a.name}
                      </div>
                    </th>
                  ))}
                  <th className="bg-[#0A84FF]/14 px-4 py-3 text-right font-bold text-white whitespace-nowrap">
                    Tổng cộng ({activeItems.length} TK)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rows.map((row, idx) => {
                  if ('section' in row) {
                    return (
                      <tr key={`sec-${idx}`} className="bg-white/[0.05]">
                        <td
                          colSpan={shownColumns.length + 2}
                          className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-[#409CFF]"
                        >
                          {row.section}
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <tr
                      key={row.label}
                      className={row.bold ? 'bg-white/[0.03] font-bold text-white' : ''}
                    >
                      <td className="sticky left-0 bg-[#161618] px-4 py-2.5 text-[#F5F5F7] whitespace-nowrap">
                        {row.label}
                      </td>
                      {shownColumns.map((col) => {
                        const val = row.fn(col.r);
                        return (
                          <td
                            key={col.a.id}
                            className="font-mono-num px-3.5 py-2.5 text-right whitespace-nowrap"
                          >
                            {row.kind === 'pct' ? (
                              formatRatioPctVi(val as number | null, 2)
                            ) : row.kind === 'status' ? (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(
                                  val as MarginStatusKind
                                )}`}
                              >
                                {STATUS_BADGE_LABELS[val as MarginStatusKind]}
                              </span>
                            ) : row.kind === 'date' ? (
                              formatIsoDateVi(val as string | null)
                            ) : row.kind === 'count' ? (
                              String(val ?? 0)
                            ) : (
                              formatVndInt(val as number)
                            )}
                          </td>
                        );
                      })}
                      <td className="font-mono-num bg-[#0A84FF]/10 px-4 py-2.5 text-right font-bold text-white whitespace-nowrap">
                        {renderAgg(row)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {activeItems.length > shownColumns.length && (
            <div className="border-t border-white/[0.08] bg-[#2C2C2E]/60 px-4 py-2 text-[11px] text-[#A1A1A6]">
              Đang hiển thị {shownColumns.length} tiểu khoản đầu trên bảng ngang (cột Tổng cộng vẫn tính đủ {activeItems.length} tiểu khoản). Chọn một Tài khoản gốc ở góc phải trên để soi riêng từng khách.
            </div>
          )}
        </section>
      </div>
    );
  };

  // =========================================================
  // TAB 3: TIỂU KHOẢN (6 SUB-TABS)
  // =========================================================
  const renderSubAccountTab = () => {
    if (!activeEntry) {
      return (
        <div className="apple-card rounded-[22px] p-10 text-center space-y-3">
          <p className="text-sm text-[#A1A1A6]">Chưa có tiểu khoản nào.</p>
          <button
            type="button"
            onClick={handleCreateAccount}
            className="apple-btn-primary rounded-full px-5 py-2 text-xs font-semibold"
          >
            + Thêm tiểu khoản đầu tiên
          </button>
        </div>
      );
    }

    const { a, r } = activeEntry;
    const updateAcc = (patch: Partial<MarginSubAccount>) => {
      queueAccountSave({ ...a, ...patch });
    };
    const updateHolding = (idx: number, patch: Partial<MarginHoldingEntry>) => {
      const next = a.holdings.map((h, i) => (i === idx ? { ...h, ...patch } : h));
      updateAcc({ holdings: next });
    };
    const updateLoan = (idx: number, patch: Partial<MarginLoanEntry>) => {
      const next = a.loans.map((l, i) => (i === idx ? { ...l, ...patch } : l));
      updateAcc({ loans: next });
    };

    const dc = r.dropTo(r.Rw);
    const df = r.dropTo(r.Rf);
    const needRre = r.need(r.Rre);
    const clamp100 = (v: number) => Math.max(0, Math.min(100, (v || 0) * 100));
    const rfW = clamp100(r.Rf);
    const rwW = clamp100(r.Rw);
    const raPos = r.Ra === null ? 100 : clamp100(r.Ra);

    // Price cap impact comparison (without MP caps)
    const uncappedAcc: MarginSubAccount = {
      ...a,
      holdings: a.holdings.map((h) => ({ ...h, own: true, MP: null })),
      buy: a.buy ? { ...a.buy, own: true, MP: null } : undefined,
    };
    const rUncapped = computeMarginAccount(
      hydrateAccountWithLiveQuotes(uncappedAcc, quoteVndByTicker, localCatalog),
      localSettings,
      localCatalog.map((c) => ({ ...c, MP: null })),
      todayIso
    );

    return (
      <div className="space-y-4">
        {/* Sub-account Header + Ratio Meter */}
        <section className="apple-card rounded-[22px] p-5 space-y-4">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="flex flex-wrap items-center gap-3">
              <div className="font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0A84FF]/18 text-sm font-bold text-[#409CFF] ring-1 ring-[#0A84FF]/30">
                {getClientInitials(a.name || a.sub)}
              </div>
              <div>
                <select
                  aria-label="Chọn tiểu khoản ký quỹ"
                  value={a.id}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="apple-input font-mono-num min-h-[36px] rounded-xl px-3 py-1 text-sm font-bold text-white"
                >
                  {localAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.sub} — {acc.name || 'Chưa đặt tên'}
                    </option>
                  ))}
                </select>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#A1A1A6]">
                  {a.broker && <span>NVCS: {a.broker}</span>}
                  {a.phone && <span>· SĐT: {a.phone}</span>}
                  {a.contract && <span>· HĐ: {a.contract}</span>}
                  {a.debtAsOf && (
                    <span>· Dư nợ ngày {formatIsoDateVi(a.debtAsOf)}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenClientDossier && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenClientDossier(a.baseAccount || extractBaseAccountNumber(a.sub))
                  }
                  className="apple-btn-tinted inline-flex min-h-[34px] items-center gap-1 rounded-full px-3.5 py-1 text-xs font-semibold"
                >
                  Hồ sơ KH gốc
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleCreateAccount}
                className="apple-btn-secondary min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold"
              >
                + Tiểu khoản
              </button>
              <button
                type="button"
                onClick={handleDuplicateAccount}
                className="apple-btn-secondary min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold"
              >
                Nhân bản
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteCurrentAccount()}
                className="min-h-[34px] rounded-full border border-[#FF453A]/35 bg-[#FF453A]/16 px-3.5 py-1 text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/25"
              >
                {armedDeleteAcc ? 'Bấm lần nữa để xóa!' : 'Xóa'}
              </button>
            </div>
          </div>

          {renderLinkedClientStrip(a, r)}

          {/* Ratio Meter + 7 Key Metrics */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="apple-well rounded-2xl p-4 lg:col-span-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#A1A1A6]">
                  <FormulaLabel
                    label="TL hiện tại (Ra)"
                    formula="Ra = At / (A − D2)"
                  />
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadgeClass(
                    r.stt.k
                  )}`}
                >
                  {r.stt.t}
                </span>
              </div>
              <div
                className={`font-mono-num text-3xl font-bold tracking-tight ${
                  r.stt.k === 'force'
                    ? 'text-[#FF453A]'
                    : r.stt.k === 'call'
                      ? 'text-[#FF9F0A]'
                      : r.stt.k === 'ok'
                        ? 'text-[#30D158]'
                        : 'text-white'
                }`}
              >
                {r.Ra === null
                  ? r.stt.k === 'nodm'
                    ? 'Chưa có DM'
                    : 'Không nợ'
                  : formatRatioPctVi(r.Ra, 3)}
              </div>

              <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="absolute inset-y-0 left-0 bg-[#FF453A]/60"
                  style={{ width: `${rfW}%` }}
                />
                <div
                  className="absolute inset-y-0 bg-[#FF9F0A]/60"
                  style={{
                    left: `${rfW}%`,
                    width: `${Math.max(0, rwW - rfW)}%`,
                  }}
                />
                <div
                  className="absolute inset-y-0 right-0 bg-[#30D158]/35"
                  style={{ left: `${rwW}%` }}
                />
                <div
                  className="absolute top-1/2 h-4 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
                  style={{ left: `${raPos}%` }}
                />
              </div>
              <div className="flex justify-between font-mono-num text-[11px] text-[#8E8E93]">
                <span>Xử lý Rf: {formatRatioPctVi(r.Rf, 0)}</span>
                <span>Cảnh báo Rw: {formatRatioPctVi(r.Rw, 0)}</span>
                <span>Duy trì Rre: {formatRatioPctVi(r.Rre, 0)}</span>
              </div>
              <p className="text-xs text-[#A1A1A6]">
                {dc
                  ? dc.drop <= 0
                    ? 'Danh mục đã ở dưới ngưỡng cảnh báo.'
                    : `Danh mục giảm đồng loạt ${formatRatioPctVi(dc.drop, 1)} sẽ chạm Cảnh báo${
                        df && df.drop > 0
                          ? `, giảm ${formatRatioPctVi(df.drop, 1)} chạm Xử lý.`
                          : '.'
                      }`
                  : 'Tiểu khoản hiện không có dư nợ.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:col-span-7">
              {[
                ['Tổng dư nợ (D)', formatVndInt(r.D), 'text-[#409CFF]'],
                ['Tổng TS định giá (A)', formatVndInt(r.A), 'text-white'],
                ['Tài sản ròng (At)', formatVndInt(r.At), 'text-[#30D158]'],
                ['Sức mua (PPf)', formatVndInt(r.PPf), 'text-white'],
                ['Tiền có thể rút (Cw)', formatVndInt(r.Cw), 'text-[#64D2FF]'],
                [
                  'Cần nộp về Rre',
                  formatVndInt(needRre.cash),
                  needRre.cash > 0 ? 'text-[#FF6961]' : 'text-white',
                ],
              ].map(([lab, val, cls]) => (
                <div key={lab} className="apple-well rounded-2xl px-3.5 py-3">
                  <div className="text-[11px] text-[#A1A1A6]">{lab}</div>
                  <div className={`font-mono-num mt-1 text-base font-bold ${cls}`}>
                    {val}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 6 Sub-tabs Switcher */}
          <div className="apple-segmented flex flex-wrap gap-1 rounded-xl p-1">
            {(
              [
                ['tq', 'Tổng quan'],
                ['nhap', 'Nhập dữ liệu'],
                ['dn', `Dư nợ (${r.loans.filter((l) => l.cur > 0).length})`],
                ['mua', 'Sức vay & Sức mua'],
                ['xl', 'Xử lý & Rút tiền'],
                ['ts', 'Chi tiết tài sản'],
              ] as Array<[MarginAccountSubTab, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSubTab(k)}
                className={`min-h-[34px] rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  subTab === k
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* SUB-TAB 1: TỔNG QUAN TIỂU KHOẢN */}
        {subTab === 'tq' && (
          <section className="apple-card overflow-hidden rounded-[22px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#2C2C2E]/60 px-5 py-3.5">
              <h3 className="font-display text-sm font-bold text-white">
                Danh mục chứng khoán ký quỹ trên {a.sub} ({r.H.length} mã)
              </h3>
              <button
                type="button"
                onClick={() => setSubTab('nhap')}
                className="text-xs font-semibold text-[#409CFF] hover:underline"
              >
                Sửa danh mục &amp; tiền →
              </button>
            </div>
            {r.H.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#8E8E93]">
                Chưa có chứng khoán nào trên tiểu khoản này. Bấm &ldquo;Sửa danh mục &amp; tiền&rdquo; hoặc Import file 3153.
              </div>
            ) : (
              <div className="fin-scrollbar overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] bg-[#1C1C1E] text-[#A1A1A6]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Mã</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">KL tính TS</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Giá vốn</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Giá TT</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Giá chặn</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Giá trị TT</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Lãi / Lỗ</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Sức vay A3i</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Nợ phân bổ</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">TL mã</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Giá cảnh báo</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Giá xử lý</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] font-mono-num">
                    {r.H.map((h) => (
                      <tr key={h.code} className="hover:bg-white/[0.04]">
                        <td className="px-3.5 py-2.5 font-bold text-white whitespace-nowrap">
                          {h.code}
                          {!h.inDM && (
                            <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#A1A1A6]">
                              Ngoài DM
                            </span>
                          )}
                          {h.roomOut && (
                            <span className="ml-1.5 rounded bg-[#FF453A]/20 px-1.5 py-0.5 text-[10px] text-[#FF6961]">
                              Hết room
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-white">
                          {formatVndInt(h.q)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-[#A1A1A6]">
                          {h.cost ? formatVndInt(h.cost) : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-white">
                          {formatVndInt(h.Gr)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-[#A1A1A6]">
                          {h.MP === MARGIN_INF ? '—' : formatVndInt(h.MP)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-semibold text-white">
                          {formatVndInt(h.q * h.Gr)}
                        </td>
                        <td
                          className={`px-3.5 py-2.5 text-right ${
                            h.cost
                              ? h.Gr >= h.cost
                                ? 'text-[#30D158]'
                                : 'text-[#FF453A]'
                              : 'text-[#8E8E93]'
                          }`}
                        >
                          {h.cost ? formatVndInt((h.Gr - h.cost) * h.q) : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-[#409CFF]">
                          {formatVndInt(h.A3)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-[#FF9F0A]">
                          {formatVndInt(h.Dm + h.Dn)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          {formatRatioPctVi(h.TL, 2)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-[#FF9F0A]">
                          {dc && dc.k > 0 && h.G > 0 ? formatVndInt(h.G * dc.k) : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-[#FF6961]">
                          {df && df.k > 0 && h.G > 0 ? formatVndInt(h.G * df.k) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* SUB-TAB 2: NHẬP DỮ LIỆU */}
        {subTab === 'nhap' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className="apple-card rounded-[22px] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Thông tin tiểu khoản
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Số tiểu khoản *</span>
                    <input
                      type="text"
                      value={a.sub}
                      onChange={(e) =>
                        updateAcc({
                          sub: e.target.value.toUpperCase(),
                          baseAccount: extractBaseAccountNumber(e.target.value),
                        })
                      }
                      className="apple-input font-mono-num w-full rounded-xl px-3 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Họ tên khách hàng *</span>
                    <input
                      type="text"
                      value={a.name}
                      onChange={(e) => updateAcc({ name: e.target.value })}
                      className="apple-input w-full rounded-xl px-3 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">NVCS</span>
                    <input
                      type="text"
                      value={a.broker ?? ''}
                      onChange={(e) => updateAcc({ broker: e.target.value })}
                      className="apple-input w-full rounded-xl px-3 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Di động</span>
                    <input
                      type="text"
                      value={a.phone ?? ''}
                      onChange={(e) => updateAcc({ phone: e.target.value })}
                      className="apple-input font-mono-num w-full rounded-xl px-3 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Số hợp đồng</span>
                    <input
                      type="text"
                      value={a.contract ?? ''}
                      onChange={(e) => updateAcc({ contract: e.target.value })}
                      className="apple-input font-mono-num w-full rounded-xl px-3 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Nhóm ký quỹ</span>
                    <input
                      type="text"
                      value={a.group ?? ''}
                      onChange={(e) => updateAcc({ group: e.target.value })}
                      className="apple-input w-full rounded-xl px-3 py-1.5"
                    />
                  </label>
                </div>
              </div>

              <div className="apple-card rounded-[22px] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Ngưỡng tỷ lệ của tiểu khoản
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Cảnh báo (Rw) *</span>
                    <NumberInputCell
                      value={a.Rw}
                      isPercent
                      onChangeValue={(v) => updateAcc({ Rw: v ?? 0.4 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Xử lý bán (Rf) *</span>
                    <NumberInputCell
                      value={a.Rf}
                      isPercent
                      onChangeValue={(v) => updateAcc({ Rf: v ?? 0.35 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Duy trì (Rre) *</span>
                    <NumberInputCell
                      value={a.Rre}
                      isPercent
                      onChangeValue={(v) => updateAcc({ Rre: v ?? 0.4 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Vay cổ tức tiền (Rc)</span>
                    <NumberInputCell
                      value={a.Rc}
                      isPercent
                      onChangeValue={(v) => updateAcc({ Rc: v ?? 0 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Giữ lại C1 (X)</span>
                    <NumberInputCell
                      value={a.X}
                      isPercent
                      onChangeValue={(v) => updateAcc({ X: v ?? 0 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Ngày BĐ cảnh báo</span>
                    <input
                      type="date"
                      value={a.warnFrom ?? ''}
                      onChange={(e) => updateAcc({ warnFrom: e.target.value })}
                      className="apple-input font-mono-num w-full rounded-xl px-2.5 py-1.5 text-xs"
                    />
                  </label>
                </div>
              </div>

              <div className="apple-card rounded-[22px] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Số dư tiền &amp; Phí (VND)
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Số dư tiền (C) *</span>
                    <NumberInputCell
                      value={a.C}
                      onChangeValue={(v) => updateAcc({ C: v ?? 0 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Tiền bán chờ về (C1)</span>
                    <NumberInputCell
                      value={a.C1}
                      onChangeValue={(v) => updateAcc({ C1: v ?? 0 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Cổ tức tiền chờ về (C4)</span>
                    <NumberInputCell
                      value={a.C4}
                      onChangeValue={(v) => updateAcc({ C4: v ?? 0 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Bảo lãnh đã cấp (C6)</span>
                    <NumberInputCell
                      value={a.C6}
                      onChangeValue={(v) => updateAcc({ C6: v ?? 0 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Nợ khác (Dx)</span>
                    <NumberInputCell
                      value={a.Dx}
                      onChangeValue={(v) => updateAcc({ Dx: v ?? 0 })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Phí tạm tính (T205)</span>
                    <NumberInputCell
                      value={a.T205}
                      onChangeValue={(v) => updateAcc({ T205: v ?? 0 })}
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[#A1A1A6]">
                      Tổng lãi nhập tay I0 (trống = tự tính theo món)
                    </span>
                    <NumberInputCell
                      value={a.I0m ?? null}
                      placeholder="Tự tính từ các khoản vay"
                      onChangeValue={(v) => updateAcc({ I0m: v })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">Phát vay chờ duyệt</span>
                    <NumberInputCell
                      value={a.pend}
                      onChangeValue={(v) => updateAcc({ pend: v ?? 0 })}
                    />
                  </label>
                </div>
              </div>

              <div className="apple-card rounded-[22px] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Hạn mức cho vay (trống = không chặn)
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">HM hợp đồng (L1)</span>
                    <NumberInputCell
                      value={a.L1 ?? null}
                      placeholder="Không chặn"
                      onChangeValue={(v) => updateAcc({ L1: v })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">HM tối đa 1 KH (Lmax)</span>
                    <NumberInputCell
                      value={a.Lmax ?? null}
                      placeholder="Không chặn"
                      onChangeValue={(v) => updateAcc({ Lmax: v })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">HM nhóm còn lại (L5)</span>
                    <NumberInputCell
                      value={a.L5 ?? null}
                      placeholder="Không chặn"
                      onChangeValue={(v) => updateAcc({ L5: v })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A1A1A6]">HM công ty còn lại (L6)</span>
                    <NumberInputCell
                      value={a.L6 ?? null}
                      placeholder="Không chặn"
                      onChangeValue={(v) => updateAcc({ L6: v })}
                    />
                  </label>
                </div>
                <div className="apple-well rounded-xl px-3.5 py-2.5 text-xs text-[#A1A1A6] flex flex-wrap justify-between gap-2 font-mono-num">
                  <span>Áp dụng: {formatVndInt(r.L1e)}</span>
                  <span>Đã dùng: {formatVndInt(r.D0 + r.D1)}</span>
                  <span className="text-[#30D158]">Còn được vay L: {formatVndInt(r.L)}</span>
                </div>
              </div>
            </div>

            {/* Editable Holdings Table */}
            <div className="apple-card overflow-hidden rounded-[22px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#2C2C2E]/60 px-5 py-3.5">
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    Danh mục chứng khoán của tiểu khoản ({a.holdings.length} mã)
                  </h3>
                  <p className="text-[11px] text-[#8E8E93]">
                    Nếu mã có trong tab Danh mục KQ, app tự lấy Giá chặn / Tỷ lệ / Room chung (trừ khi tích &ldquo;Riêng&rdquo;).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateAcc({
                      holdings: [
                        ...a.holdings,
                        {
                          code: '',
                          inDM: true,
                          S: 0,
                          S1: 0,
                          S2: 0,
                          S3: 0,
                          C3: 0,
                          S4: 0,
                          G: null,
                          MP: null,
                          R: localSettings.defR,
                          Rm: localSettings.defRm,
                          Rn: 0,
                          Re: 1,
                          Rr: 0,
                        },
                      ],
                    })
                  }
                  className="apple-btn-primary rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  + Thêm mã CK
                </button>
              </div>

              <div className="fin-scrollbar overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] bg-[#1C1C1E] text-[#A1A1A6]">
                    <tr>
                      <th className="px-2.5 py-2">Mã *</th>
                      <th className="px-2 py-2 text-center">Riêng</th>
                      <th className="px-2 py-2 text-center">DM</th>
                      <th className="px-2.5 py-2 text-right">Hiện có (S)</th>
                      <th className="px-2.5 py-2 text-right">Bán T0 (S1)</th>
                      <th className="px-2.5 py-2 text-right">Chờ về (S2)</th>
                      <th className="px-2.5 py-2 text-right">Tiền mua T0 (C3)</th>
                      <th className="px-2.5 py-2 text-right">Quyền (S4)</th>
                      <th className="px-2.5 py-2 text-right">Giá TT (G)</th>
                      <th className="px-2.5 py-2 text-right">Giá chặn (MP)</th>
                      <th className="px-2.5 py-2 text-right">TL KQ (R)</th>
                      <th className="px-2.5 py-2 text-right">TL Vay (Rm)</th>
                      <th className="px-2.5 py-2 text-right">Giá vốn</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {a.holdings.map((h, idx) => {
                      const cat = catalogByCode.get(h.code.trim().toUpperCase());
                      const locked = Boolean(cat && !h.own);
                      const liveG =
                        quoteVndByTicker[h.code.trim().toUpperCase()] ?? null;
                      return (
                        <tr key={idx} className="hover:bg-white/[0.03]">
                          <td className="px-2.5 py-2 min-w-[92px]">
                            <input
                              type="text"
                              value={h.code}
                              onChange={(e) =>
                                updateHolding(idx, {
                                  code: e.target.value.toUpperCase(),
                                })
                              }
                              placeholder="HPG"
                              className="apple-input font-mono-num w-full rounded-xl px-2.5 py-1.5 text-xs font-bold uppercase"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            {cat ? (
                              <input
                                type="checkbox"
                                checked={Boolean(h.own)}
                                onChange={(e) =>
                                  updateHolding(idx, { own: e.target.checked })
                                }
                                className="h-4 w-4 accent-[#0A84FF]"
                              />
                            ) : (
                              <span className="text-[10px] text-[#636366]">—</span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={locked ? cat!.inDM !== false : h.inDM !== false}
                              onChange={(e) =>
                                updateHolding(idx, { inDM: e.target.checked })
                              }
                              className="h-4 w-4 accent-[#30D158]"
                            />
                          </td>
                          <td className="px-2.5 py-2 min-w-[105px]">
                            <NumberInputCell
                              value={h.S}
                              onChangeValue={(v) => updateHolding(idx, { S: v ?? 0 })}
                            />
                          </td>
                          <td className="px-2.5 py-2 min-w-[96px]">
                            <NumberInputCell
                              value={h.S1 ?? 0}
                              onChangeValue={(v) => updateHolding(idx, { S1: v ?? 0 })}
                            />
                          </td>
                          <td className="px-2.5 py-2 min-w-[96px]">
                            <NumberInputCell
                              value={h.S2 ?? 0}
                              onChangeValue={(v) => updateHolding(idx, { S2: v ?? 0 })}
                            />
                          </td>
                          <td className="px-2.5 py-2 min-w-[115px]">
                            <NumberInputCell
                              value={h.C3 ?? 0}
                              onChangeValue={(v) => updateHolding(idx, { C3: v ?? 0 })}
                            />
                          </td>
                          <td className="px-2.5 py-2 min-w-[96px]">
                            <NumberInputCell
                              value={h.S4 ?? 0}
                              onChangeValue={(v) => updateHolding(idx, { S4: v ?? 0 })}
                            />
                          </td>
                          <td className="px-2.5 py-2 min-w-[110px]">
                            {locked && cat?.G ? (
                              <div className="font-mono-num text-right text-[#A1A1A6]">
                                {formatVndInt(cat.G)}
                              </div>
                            ) : (
                              <NumberInputCell
                                value={h.G ?? null}
                                placeholder={liveG ? formatVndInt(liveG) : 'Giá TT'}
                                onChangeValue={(v) => updateHolding(idx, { G: v })}
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2 min-w-[110px]">
                            {locked ? (
                              <div className="font-mono-num text-right text-[#A1A1A6]">
                                {cat?.MP ? formatVndInt(cat.MP) : 'Không chặn'}
                              </div>
                            ) : (
                              <NumberInputCell
                                value={h.MP ?? null}
                                placeholder="Không chặn"
                                onChangeValue={(v) => updateHolding(idx, { MP: v })}
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2 min-w-[90px]">
                            {locked ? (
                              <div className="font-mono-num text-right text-[#A1A1A6]">
                                {formatRatioPctVi(cat?.R ?? 0.5, 0)}
                              </div>
                            ) : (
                              <NumberInputCell
                                value={h.R ?? 0.5}
                                isPercent
                                onChangeValue={(v) => updateHolding(idx, { R: v })}
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2 min-w-[90px]">
                            {locked ? (
                              <div className="font-mono-num text-right text-[#A1A1A6]">
                                {formatRatioPctVi(cat?.Rm ?? 0.5, 0)}
                              </div>
                            ) : (
                              <NumberInputCell
                                value={h.Rm ?? 0.5}
                                isPercent
                                onChangeValue={(v) => updateHolding(idx, { Rm: v })}
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2 min-w-[105px]">
                            <NumberInputCell
                              value={h.cost ?? null}
                              placeholder="Giá vốn"
                              onChangeValue={(v) => updateHolding(idx, { cost: v })}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateAcc({
                                  holdings: a.holdings.filter((_, i) => i !== idx),
                                })
                              }
                              className="rounded-lg p-1 text-[#FF6961] hover:bg-[#FF453A]/20"
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 3: DƯ NỢ TIỂU KHOẢN */}
        {subTab === 'dn' && (
          <section className="apple-card overflow-hidden rounded-[22px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#2C2C2E]/60 px-5 py-3.5">
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  Các khoản vay của {a.sub}
                </h3>
                <p className="text-[11px] text-[#8E8E93]">
                  Tổng gốc còn nợ: <strong className="font-mono-num text-white">{formatVndInt(r.D0)} ₫</strong> · Lãi tạm tính: <strong className="font-mono-num text-white">{formatVndInt(r.I0)} ₫</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateAcc({
                    loans: [
                      ...a.loans,
                      { date: todayIso, orig: 0, cur: 0, due: null },
                    ],
                  })
                }
                className="apple-btn-primary rounded-full px-3.5 py-1.5 text-xs font-semibold"
              >
                + Thêm khoản vay
              </button>
            </div>
            <div className="fin-scrollbar overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.08] bg-[#1C1C1E] text-[#A1A1A6]">
                  <tr>
                    <th className="px-3 py-2.5">Ngày vay *</th>
                    <th className="px-3 py-2.5 text-right">Dư nợ gốc</th>
                    <th className="px-3 py-2.5 text-right">Dư nợ hiện tại *</th>
                    <th className="px-3 py-2.5">Ngày đến hạn</th>
                    <th className="px-3 py-2.5 text-right">Số ngày</th>
                    <th className="px-3 py-2.5 text-right">Lãi tạm tính</th>
                    <th className="px-3 py-2.5">Ngày đảo nợ</th>
                    <th className="px-3 py-2.5 text-right">Giá trị đảo</th>
                    <th className="px-3 py-2.5">Trạng thái</th>
                    <th className="px-2 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {a.loans.map((l, idx) => {
                    const cl = r.loans[idx];
                    return (
                      <tr key={idx} className="hover:bg-white/[0.03]">
                        <td className="px-3 py-2">
                          <input
                            type="date"
                            value={l.date}
                            onChange={(e) => updateLoan(idx, { date: e.target.value })}
                            className="apple-input font-mono-num rounded-xl px-2.5 py-1 text-xs"
                          />
                        </td>
                        <td className="px-3 py-2 min-w-[125px]">
                          <NumberInputCell
                            value={l.orig ?? null}
                            onChangeValue={(v) => updateLoan(idx, { orig: v })}
                          />
                        </td>
                        <td className="px-3 py-2 min-w-[125px]">
                          <NumberInputCell
                            value={l.cur}
                            onChangeValue={(v) => updateLoan(idx, { cur: v ?? 0 })}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="date"
                            value={l.due ?? ''}
                            onChange={(e) =>
                              updateLoan(idx, { due: e.target.value || null })
                            }
                            className="apple-input font-mono-num rounded-xl px-2.5 py-1 text-xs"
                          />
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right text-[#A1A1A6]">
                          {cl?.days ?? 0}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right text-white">
                          {formatVndInt(cl?.int ?? 0)}
                        </td>
                        <td className="font-mono-num px-3 py-2 whitespace-nowrap text-white">
                          {cl?.roll
                            ? `${formatIsoDateVi(cl.roll)} · ${getVietnameseDow(cl.roll)}`
                            : '—'}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right font-bold text-[#409CFF]">
                          {formatVndInt(cl?.val ?? 0)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {cl && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${loanLevelBadgeClass(
                                cl.lv
                              )}`}
                            >
                              {cl.st}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateAcc({
                                loans: a.loans.filter((_, i) => i !== idx),
                              })
                            }
                            className="rounded-lg p-1 text-[#FF6961] hover:bg-[#FF453A]/20"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* SUB-TAB 4: SỨC VAY & SỨC MUA + GIÁ CHẶN TÁC ĐỘNG */}
        {subTab === 'mua' && (
          <div className="space-y-4">
            <div className="apple-card rounded-[22px] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-white">
                Mã chứng khoán dự kiến đặt mua
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <label className="space-y-1">
                  <span className="text-[#A1A1A6]">Mã muốn mua *</span>
                  <input
                    type="text"
                    value={a.buy?.code ?? ''}
                    onChange={(e) => {
                      const code = e.target.value.toUpperCase();
                      const live = quoteVndByTicker[code];
                      const cat = catalogByCode.get(code);
                      updateAcc({
                        buy: {
                          ...(a.buy ?? { code: '', inDM: true, R: 0.5 }),
                          code,
                          price: a.buy?.price || cat?.G || live || null,
                        },
                      });
                    }}
                    placeholder="VD: SSI"
                    className="apple-input font-mono-num w-full rounded-xl px-3 py-1.5 font-bold uppercase"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#A1A1A6]">Giá đặt mua (VND) *</span>
                  <NumberInputCell
                    value={a.buy?.price ?? null}
                    onChangeValue={(v) =>
                      updateAcc({ buy: { ...(a.buy ?? { code: '' }), price: v } })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#A1A1A6]">
                    Giá trần ({r.ceilAuto ? `tự tính ${formatVndInt(r.ceilB)}` : 'tùy chọn'})
                  </span>
                  <NumberInputCell
                    value={a.buy?.ceil ?? null}
                    placeholder={r.ceilB ? formatVndInt(r.ceilB) : 'Tự tính'}
                    onChangeValue={(v) =>
                      updateAcc({ buy: { ...(a.buy ?? { code: '' }), ceil: v } })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#A1A1A6]">Giá chặn MP của mã mua</span>
                  <NumberInputCell
                    value={a.buy?.MP ?? null}
                    placeholder="Theo DM KQ"
                    onChangeValue={(v) =>
                      updateAcc({
                        buy: { ...(a.buy ?? { code: '' }), own: true, MP: v },
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#A1A1A6]">TL ký quỹ mã mua (R)</span>
                  <NumberInputCell
                    value={a.buy?.R ?? 0.5}
                    isPercent
                    onChangeValue={(v) =>
                      updateAcc({
                        buy: { ...(a.buy ?? { code: '' }), own: true, R: v ?? 0.5 },
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#A1A1A6]">Room còn cho vay (KL)</span>
                  <NumberInputCell
                    value={a.buy?.room ?? null}
                    placeholder="Không chặn"
                    onChangeValue={(v) =>
                      updateAcc({
                        buy: { ...(a.buy ?? { code: '' }), own: true, room: v },
                      })
                    }
                  />
                </label>
                <label className="flex items-center gap-2 pt-5">
                  <input
                    type="checkbox"
                    checked={a.buy?.inDM !== false}
                    onChange={(e) =>
                      updateAcc({
                        buy: {
                          ...(a.buy ?? { code: '' }),
                          own: true,
                          inDM: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#30D158]"
                  />
                  <span className="text-[#F5F5F7]">Thuộc Danh mục KQ</span>
                </label>
                <label className="flex items-center gap-2 pt-5">
                  <input
                    type="checkbox"
                    checked={Boolean(a.buy?.held)}
                    onChange={(e) =>
                      updateAcc({
                        buy: { ...(a.buy ?? { code: '' }), held: e.target.checked },
                      })
                    }
                    className="h-4 w-4 accent-[#0A84FF]"
                  />
                  <span className="text-[#F5F5F7]">Đang sở hữu mã này</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className="apple-card rounded-[22px] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Kết quả Sức mua &amp; Khối lượng tối đa
                </h3>
                <dl className="divide-y divide-white/[0.07] text-xs">
                  {[
                    ['Vay tối đa theo tài sản (PL)', formatVndInt(r.PL)],
                    ['Hạn mức vay còn lại (L)', formatVndInt(r.L)],
                    ['Tiền tự có (C − C3 − I0)', formatVndInt(r.cashFree)],
                    ['Giới hạn tiền + hạn mức (TEMP)', formatVndInt(r.TEMP)],
                    [`Công thức áp dụng (${r.how})`, formatVndInt(r.PP)],
                    ['Sức mua cuối cùng (PPf)', formatVndInt(r.PPf)],
                    ['Khối lượng mua tối đa', `${formatVndInt(r.KLmax)} cp`],
                  ].map(([k, v], i) => (
                    <div
                      key={k}
                      className={`flex justify-between py-2 ${
                        i >= 5 ? 'font-bold text-[#30D158]' : 'text-[#F5F5F7]'
                      }`}
                    >
                      <dt className="text-[#A1A1A6]">{k}</dt>
                      <dd className="font-mono-num">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="apple-card rounded-[22px] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Giá chặn (MP) tác động thế nào?
                </h3>
                <div className="fin-scrollbar overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/[0.08] text-[#A1A1A6]">
                      <tr>
                        <th className="py-2">Mã</th>
                        <th className="py-2 text-right">Giá TT</th>
                        <th className="py-2 text-right">Giá chặn</th>
                        <th className="py-2 text-right">A3i không chặn</th>
                        <th className="py-2 text-right">A3i thực tế</th>
                        <th className="py-2 text-right">Giảm do chặn</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] font-mono-num">
                      {r.H.map((h, i) => {
                        const unH = rUncapped.H[i];
                        const diff = (unH?.A3 ?? h.A3) - h.A3;
                        return (
                          <tr key={h.code}>
                            <td className="py-2 font-bold text-white">{h.code}</td>
                            <td className="py-2 text-right">{formatVndInt(h.Gr)}</td>
                            <td className="py-2 text-right text-[#A1A1A6]">
                              {h.MP === MARGIN_INF ? 'Không chặn' : formatVndInt(h.MP)}
                            </td>
                            <td className="py-2 text-right">
                              {formatVndInt(unH?.A3 ?? h.A3)}
                            </td>
                            <td className="py-2 text-right font-bold text-[#409CFF]">
                              {formatVndInt(h.A3)}
                            </td>
                            <td className="py-2 text-right text-[#FF9F0A]">
                              {formatVndInt(diff)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-[#A1A1A6]">
                  Sức mua hiện tại: <strong className="font-mono-num text-white">{formatVndInt(r.PPf)} ₫</strong> (nếu không bị giá chặn: <strong className="font-mono-num text-white">{formatVndInt(rUncapped.PPf)} ₫</strong>). Giá chặn không làm giảm tỷ lệ ký quỹ Ra (Ra luôn tính theo giá thị trường).
                </p>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 5: XỬ LÝ & RÚT TIỀN */}
        {subTab === 'xl' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="apple-card rounded-[22px] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-white">
                Xử lý ký quỹ – Đưa về TL duy trì ({formatRatioPctVi(r.Rre, 0)})
              </h3>
              <dl className="divide-y divide-white/[0.07] text-xs">
                <div className="flex justify-between py-2 font-bold text-[#FF6961]">
                  <dt>Nộp bổ sung tiền mặt</dt>
                  <dd className="font-mono-num">{formatVndInt(needRre.cash)}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#A1A1A6]">Hoặc nộp thêm CK (giá trị)</dt>
                  <dd className="font-mono-num">{formatVndInt(needRre.sec)}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#A1A1A6]">Hoặc bán hạ tỷ trọng CK</dt>
                  <dd className="font-mono-num">{formatVndInt(needRre.sell)}</dd>
                </div>
              </dl>
              {r.H.length > 0 && (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] text-[#A1A1A6]">
                    <tr>
                      <th className="py-1.5">Bán riêng từng mã</th>
                      <th className="py-1.5 text-right">Giá trị cần bán</th>
                      <th className="py-1.5 text-right">KL tương ứng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] font-mono-num">
                    {r.H.map((h, i) => (
                      <tr key={h.code}>
                        <td className="py-1.5 font-bold text-white">{h.code}</td>
                        <td className="py-1.5 text-right">
                          {formatVndInt(needRre.by[i])}
                        </td>
                        <td className="py-1.5 text-right text-[#FF9F0A]">
                          {h.G > 0
                            ? formatVndInt(
                                Math.ceil(
                                  needRre.by[i] / h.G / (localSettings.lot || 100)
                                ) *
                                  (localSettings.lot || 100)
                              )
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="apple-card rounded-[22px] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-white">
                Thiếu tiền cuối ngày &amp; Rút tiền / Rút CK
              </h3>
              <dl className="divide-y divide-white/[0.07] text-xs">
                {[
                  ['Tiền thiếu cuối ngày (E1)', formatVndInt(r.E1)],
                  ['Nợ tối đa giải ngân (E2)', formatVndInt(r.E2)],
                  ['Bảo lãnh đã dùng (C7)', formatVndInt(r.C7)],
                  ['Giải ngân thực tế cuối ngày (D3)', formatVndInt(r.D3)],
                  ['Tài sản được rút sau chặn PL (Aw)', formatVndInt(r.Aw)],
                  ['Tiền mặt có thể rút ngay (Cw)', formatVndInt(r.Cw)],
                  ['Rút tối đa – phát vay thêm (WA)', formatVndInt(r.WA)],
                ].map(([k, v], idx) => (
                  <div
                    key={k}
                    className={`flex justify-between py-2 ${
                      idx >= 5 ? 'font-bold text-[#64D2FF]' : ''
                    }`}
                  >
                    <dt className="text-[#A1A1A6]">{k}</dt>
                    <dd className="font-mono-num">{v}</dd>
                  </div>
                ))}
              </dl>
              {r.H.length > 0 && (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] text-[#A1A1A6]">
                    <tr>
                      <th className="py-1.5">Mã</th>
                      <th className="py-1.5 text-right">KL khả dụng (Q7)</th>
                      <th className="py-1.5 text-right">Giữ lại tối thiểu</th>
                      <th className="py-1.5 text-right">CK rút được (Qw)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] font-mono-num">
                    {r.H.map((h) => (
                      <tr key={h.code}>
                        <td className="py-1.5 font-bold text-white">{h.code}</td>
                        <td className="py-1.5 text-right">{formatVndInt(h.Q7)}</td>
                        <td className="py-1.5 text-right">{formatVndInt(h.Qmin)}</td>
                        <td className="py-1.5 text-right font-bold text-[#30D158]">
                          {formatVndInt(h.Qw)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="apple-card rounded-[22px] p-5 xl:col-span-2 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  Phân bổ nợ realtime theo từng mã
                </h3>
                <span className="font-mono-num text-xs text-[#A1A1A6]">
                  Nợ cần phân bổ (D0 + D1 − C1): <b>{formatVndInt(r.base)} ₫</b>
                </span>
              </div>
              <div className="fin-scrollbar overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] text-[#A1A1A6]">
                    <tr>
                      <th className="py-2">Mã</th>
                      <th className="py-2 text-right">Sức vay A3i</th>
                      <th className="py-2 text-right">Nợ ký quỹ Dmi</th>
                      <th className="py-2 text-right">Nợ Tn Dni</th>
                      <th className="py-2 text-right">KL vay</th>
                      <th className="py-2 text-right">TL hiện tại của mã</th>
                      <th className="py-2 text-right">Cảnh báo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] font-mono-num">
                    {r.H.map((h) => (
                      <tr key={h.code}>
                        <td className="py-2 font-bold text-white">{h.code}</td>
                        <td className="py-2 text-right">{formatVndInt(h.A3)}</td>
                        <td className="py-2 text-right text-[#409CFF]">
                          {formatVndInt(h.Dm)}
                        </td>
                        <td className="py-2 text-right">{formatVndInt(h.Dn)}</td>
                        <td className="py-2 text-right">{formatVndInt(h.KLv)}</td>
                        <td className="py-2 text-right">
                          {formatRatioPctVi(h.TL, 2)}
                        </td>
                        <td className="py-2 text-right">
                          {h.over && (
                            <span className="rounded bg-[#FF453A]/20 px-2 py-0.5 text-[10px] font-bold text-[#FF6961]">
                              Vượt sức vay mã
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 6: CHI TIẾT TÀI SẢN */}
        {subTab === 'ts' && (
          <section className="apple-card rounded-[22px] p-5">
            <h3 className="font-display mb-3 text-sm font-bold text-white">
              Chi tiết định giá tài sản, dư nợ và tỷ lệ ký quỹ
            </h3>
            <dl className="divide-y divide-white/[0.07] text-xs">
              {[
                ['Số dư tiền (C)', 'Số dư tiền mặt trên tiểu khoản', formatVndInt(r.C)],
                ['Tiền bán có thể nhận (C1)', 'Đã trừ phí, thuế, phần đã ứng', formatVndInt(r.C1)],
                ['Tiền cổ tức chờ về (C4)', '', formatVndInt(r.C4)],
                ['Tiền mua trong ngày (C3)', 'Tiền mua T0 chưa thanh toán', formatVndInt(r.C3)],
                ['Tiền tính tài sản (Ac)', 'Lớn nhất(0, C − C3)', formatVndInt(r.Ac)],
                ['Giá trị CK hiện có', 'Tổng (S − S1) × Giá TT × Re', formatVndInt(r.sAsS)],
                ['Giá trị CK chờ về', 'Tổng S2 × Giá TT × Re + C3″', formatVndInt(r.sAsW)],
                ['Quyền chờ về (Ar)', 'Tổng S4 × Rr × Giá TT + C4 × Rc', formatVndInt(r.Ar)],
                ['Tổng tài sản định giá (A)', 'CK hiện có + CK chờ về + Ac + C1 + Ar', formatVndInt(r.A)],
                ['Tiền mua chưa TT (D1)', 'Lớn nhất(0, C3 − Lớn nhất(0, C − I0))', formatVndInt(r.D1)],
                ['Nợ vay Margin (D0)', 'Tổng gốc còn nợ các khoản vay', formatVndInt(r.D0)],
                ['Nợ khác (Dx)', 'Phí lưu ký, SMS...', formatVndInt(r.Dx)],
                ['Tổng lãi phải trả (I0)', 'Lãi lũy kế đến hôm nay', formatVndInt(r.I0)],
                ['Tổng dư nợ (D)', 'D0 + I0 + D1 + Dx', formatVndInt(r.D)],
                ['Tài sản ròng – NAV (At)', 'A − D', formatVndInt(r.At)],
                ['Nợ có khả năng thu (D2)', 'Nhỏ nhất(D, Lớn nhất(0, Ac + C1))', formatVndInt(r.D2)],
                ['Tỷ lệ ký quỹ hiện tại (Ra)', 'At / (A − D2)', formatRatioPctVi(r.Ra, 3)],
                ['Giá trị ký quỹ ban đầu (Are)', 'Tổng A0i − Tổng A2i', formatVndInt(r.Are)],
                ['Vay tối đa theo tài sản (PL)', 'Sức vay ròng theo danh mục', formatVndInt(r.PL)],
                ['Tiền có thể rút (Cw)', 'Nhỏ nhất(Aw, Ac − (I0 + Dx + T205))', formatVndInt(r.Cw)],
              ].map(([lab, f, val]) => (
                <div key={lab} className="flex items-center justify-between py-2.5">
                  <dt className="text-[#A1A1A6]">
                    <FormulaLabel label={lab} formula={f || undefined} />
                  </dt>
                  <dd className="font-mono-num font-semibold text-white">{val}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    );
  };

  // =========================================================
  // TAB 4: DANH MỤC KÝ QUỸ DÙNG CHUNG
  // =========================================================
  const renderCatalogTab = () => {
    const usageByCode = new Map<
      string,
      { n: number; q: number; used: number; over: number }
    >();
    computedList.forEach((x) => {
      x.r.H.forEach((h) => {
        const k = h.code.toUpperCase();
        const prev = usageByCode.get(k) ?? { n: 0, q: 0, used: 0, over: 0 };
        prev.n++;
        prev.q += h.q;
        prev.used += h.usedEst || 0;
        prev.over += h.qOver || 0;
        usageByCode.set(k, prev);
      });
    });

    const missingCodes = Array.from(
      new Set(
        localAccounts
          .flatMap((a) => a.holdings.map((h) => h.code.trim().toUpperCase()))
          .filter((c) => c && !catalogByCode.has(c))
      )
    );

    const updateCatItem = (idx: number, patch: Partial<MarginCatalogItem>) => {
      const next = localCatalog.map((item, i) =>
        i === idx ? { ...item, ...patch } : item
      );
      queueConfigSave(localSettings, next);
    };

    return (
      <div className="space-y-4">
        <section className="apple-card flex flex-col justify-between gap-3 rounded-[22px] p-5 lg:flex-row lg:items-center">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Danh mục chứng khoán ký quỹ dùng chung ({localCatalog.length} mã)
            </h2>
            <p className="text-xs text-[#A1A1A6]">
              Khai báo tỷ lệ ký quỹ, tỷ lệ vay, giá chặn và room 1 lần để tự động áp dụng cho toàn bộ tiểu khoản.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {missingCodes.length > 0 && (
              <button
                type="button"
                onClick={handlePullCodesIntoCatalog}
                className="apple-btn-tinted rounded-full px-3.5 py-1.5 text-xs font-semibold"
              >
                Lấy {missingCodes.length} mã từ các tiểu khoản
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleFillCatalogLivePrices()}
              className="apple-btn-secondary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Điền giá TT tự động
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="apple-btn-secondary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            >
              <Upload className="h-3.5 w-3.5" />
              Import file DM KQ / Room
            </button>
            <button
              type="button"
              onClick={() =>
                queueConfigSave(localSettings, [
                  ...localCatalog,
                  {
                    code: '',
                    inDM: true,
                    R: 0.5,
                    Rm: 0.5,
                    Rn: 0,
                    Re: 1,
                    G: null,
                    MP: null,
                    room: null,
                    L7: null,
                  },
                ])
              }
              className="apple-btn-primary rounded-full px-4 py-1.5 text-xs font-semibold"
            >
              + Thêm mã
            </button>
          </div>
        </section>

        <section className="apple-card overflow-hidden rounded-[22px]">
          <div className="border-b border-white/[0.08] px-5 py-3 text-xs text-[#A1A1A6]">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={localSettings.roomNet !== false}
                onChange={(e) =>
                  queueConfigSave(
                    { ...localSettings, roomNet: e.target.checked },
                    localCatalog
                  )
                }
                className="h-4 w-4 accent-[#0A84FF]"
              />
              <span>
                Room nhập vào là <strong className="text-white">room còn lại toàn công ty đã trừ phần khách đang dùng</strong> (màn 4222). App tự cộng lại phần khách đang dùng khi tính sức vay.
              </span>
            </label>
          </div>

          <div className="fin-scrollbar overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] bg-[#1C1C1E] text-[#A1A1A6]">
                <tr>
                  <th className="px-2.5 py-2.5">Mã</th>
                  <th className="px-2.5 py-2.5">Sàn</th>
                  <th className="px-2 py-2.5 text-center">DM</th>
                  <th className="px-2.5 py-2.5 text-right">TL KQ (R)</th>
                  <th className="px-2.5 py-2.5 text-right">TL Vay (Rm)</th>
                  <th className="px-2.5 py-2.5 text-right">TL ĐG (Re)</th>
                  <th className="px-2.5 py-2.5 text-right">Giá định giá</th>
                  <th className="px-2.5 py-2.5 text-right">Giá chặn (MP)</th>
                  <th className="px-2.5 py-2.5 text-right">Room còn (KL)</th>
                  <th className="px-2.5 py-2.5 text-right">TK nắm</th>
                  <th className="px-2.5 py-2.5 text-right">Tổng KL</th>
                  <th className="px-2.5 py-2.5">Kiểm tra</th>
                  <th className="px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {localCatalog.map((item, idx) => {
                  const u = usageByCode.get(item.code.toUpperCase()) ?? {
                    n: 0,
                    q: 0,
                    used: 0,
                    over: 0,
                  };
                  const warns: string[] = [];
                  if (item.inDM !== false) {
                    if (
                      item.R != null &&
                      item.Rm != null &&
                      nz(item.Rm) + nz(item.Rn) > 1 - nz(item.R) + 1e-9
                    ) {
                      warns.push('TL vay > 1−R');
                    }
                    if (item.room !== null && item.room !== undefined && item.room <= 0) {
                      warns.push('Hết room');
                    }
                    if (item.MP && item.G && item.MP > item.G) {
                      warns.push('Giá chặn > Giá');
                    }
                    if (!item.G && !quoteVndByTicker[item.code.toUpperCase()]) {
                      warns.push('Chưa có giá');
                    }
                  }
                  return (
                    <tr key={idx} className="hover:bg-white/[0.03]">
                      <td className="px-2.5 py-2 min-w-[90px]">
                        <input
                          type="text"
                          value={item.code}
                          onChange={(e) =>
                            updateCatItem(idx, {
                              code: e.target.value.toUpperCase(),
                            })
                          }
                          className="apple-input font-mono-num w-full rounded-xl px-2.5 py-1 text-xs font-bold uppercase"
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[88px]">
                        <select
                          value={item.ex ?? 'HOSE'}
                          onChange={(e) => updateCatItem(idx, { ex: e.target.value })}
                          className="apple-input w-full rounded-xl px-2 py-1 text-xs"
                        >
                          <option value="HOSE">HOSE</option>
                          <option value="HNX">HNX</option>
                          <option value="UPCOM">UPCOM</option>
                        </select>
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={item.inDM !== false}
                          onChange={(e) =>
                            updateCatItem(idx, { inDM: e.target.checked })
                          }
                          className="h-4 w-4 accent-[#30D158]"
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[90px]">
                        <NumberInputCell
                          value={item.R ?? 0.5}
                          isPercent
                          onChangeValue={(v) => updateCatItem(idx, { R: v })}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[90px]">
                        <NumberInputCell
                          value={item.Rm ?? 0.5}
                          isPercent
                          onChangeValue={(v) => updateCatItem(idx, { Rm: v })}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[90px]">
                        <NumberInputCell
                          value={item.Re ?? 1}
                          isPercent
                          onChangeValue={(v) => updateCatItem(idx, { Re: v })}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[110px]">
                        <NumberInputCell
                          value={item.G ?? null}
                          placeholder={
                            quoteVndByTicker[item.code.toUpperCase()]
                              ? formatVndInt(quoteVndByTicker[item.code.toUpperCase()])
                              : 'Giá ĐG'
                          }
                          onChangeValue={(v) => updateCatItem(idx, { G: v })}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[110px]">
                        <NumberInputCell
                          value={item.MP ?? null}
                          placeholder="Không chặn"
                          onChangeValue={(v) => updateCatItem(idx, { MP: v })}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[115px]">
                        <NumberInputCell
                          value={item.room ?? null}
                          placeholder="Không chặn"
                          onChangeValue={(v) => updateCatItem(idx, { room: v })}
                        />
                      </td>
                      <td className="font-mono-num px-2.5 py-2 text-right">{u.n}</td>
                      <td className="font-mono-num px-2.5 py-2 text-right">
                        {formatVndInt(u.q)}
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        {warns.length === 0 ? (
                          <span className="rounded-full bg-[#30D158]/16 px-2 py-0.5 text-[10px] font-bold text-[#30D158]">
                            OK
                          </span>
                        ) : (
                          warns.map((w) => (
                            <span
                              key={w}
                              className="mr-1 rounded-full bg-[#FF9F0A]/20 px-2 py-0.5 text-[10px] font-bold text-[#FF9F0A]"
                            >
                              {w}
                            </span>
                          ))
                        )}
                      </td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            queueConfigSave(
                              localSettings,
                              localCatalog.filter((_, i) => i !== idx)
                            )
                          }
                          className="rounded-lg p-1 text-[#FF6961] hover:bg-[#FF453A]/20"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  };

  // =========================================================
  // TAB 5: TÌNH HUỐNG (ALL 9 INTERACTIVE CALCULATORS)
  // =========================================================
  const renderScenariosTab = () => {
    if (!activeEntry) {
      return (
        <div className="apple-card rounded-[22px] p-10 text-center text-sm text-[#A1A1A6]">
          Chọn hoặc thêm một tiểu khoản trước khi tính tình huống.
        </div>
      );
    }

    const { hydrated: a, r: r0 } = activeEntry;
    const L = nz(localSettings.lot) || 100;

    const renderCompareTable = (
      r1: ComputedMarginAccount,
      afterLabel = 'Sau giao dịch'
    ) => (
      <div className="mt-2.5 overflow-x-auto rounded-xl border border-white/[0.08]">
        <table className="w-full text-left text-xs">
          <thead className="bg-white/[0.05] text-[#A1A1A6]">
            <tr>
              <th className="px-3 py-1.5">Chỉ tiêu</th>
              <th className="px-3 py-1.5 text-right">Hiện tại</th>
              <th className="px-3 py-1.5 text-right">{afterLabel}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06] font-mono-num">
            {[
              ['Tổng TS định giá (A)', formatVndInt(r0.A), formatVndInt(r1.A)],
              ['Tổng dư nợ (D)', formatVndInt(r0.D), formatVndInt(r1.D)],
              ['Tài sản ròng (At)', formatVndInt(r0.At), formatVndInt(r1.At)],
              ['TL hiện tại (Ra)', formatRatioPctVi(r0.Ra, 2), formatRatioPctVi(r1.Ra, 2)],
              ['Sức mua (PPf)', formatVndInt(r0.PPf), formatVndInt(r1.PPf)],
              ['Tiền có thể rút (Cw)', formatVndInt(r0.Cw), formatVndInt(r1.Cw)],
            ].map(([k, v0, v1]) => (
              <tr key={k}>
                <td className="px-3 py-1.5 font-sans text-[#A1A1A6]">{k}</td>
                <td className="px-3 py-1.5 text-right">{v0}</td>
                <td className="px-3 py-1.5 text-right font-bold text-white">{v1}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

    // Q1: Sell to withdraw W
    const q1Block = (() => {
      const W = nz(scen.W);
      const t =
        scen.wT === 'Rre' ? nz(a.Rre) : scen.wT === 'C' ? nz(scen.wTC) : nz(a.Rw);
      const okR = (rr: ComputedMarginAccount) =>
        rr.Ra === null || rr.Ra >= t - 1e-9;
      const cash0 = nz(a.C);
      let wMaxNoSell = 0;
      if (t > 0 && t < 1 && cash0 > 0) {
        const k = findMinInteger(0, Math.floor(cash0 / 1000) + 1, (step) => {
          const w = step * 1000;
          return w > cash0 || !okR(simAndCalc(a, { wd: w }));
        });
        wMaxNoSell =
          k === null
            ? Math.floor(cash0 / 1000) * 1000
            : Math.max(0, (k - 1) * 1000);
      }
      if (!W) {
        return (
          <p className="text-xs text-[#A1A1A6]">
            Không cần bán: rút tối đa <strong className="font-mono-num text-white">{formatVndInt(wMaxNoSell)} ₫</strong> vẫn giữ TL ≥ {formatRatioPctVi(t, 0)} · Rút tối đa vay thêm (WA): <strong className="font-mono-num text-[#64D2FF]">{formatVndInt(r0.WA)} ₫</strong>.
          </p>
        );
      }
      if (W <= wMaxNoSell) {
        const r1 = simAndCalc(a, { wd: W });
        return (
          <div className="text-xs text-[#30D158]">
            Không cần bán cổ phiếu! Rút ngay <b>{formatVndInt(W)} ₫</b> từ tiền mặt, TL sau rút <b>{formatRatioPctVi(r1.Ra, 2)}</b>.
            {renderCompareTable(r1, 'Sau rút')}
          </div>
        );
      }
      if (scen.sCode === '*') {
        const cands = buildSellComboCandidates(a, r0);
        if (cands.length === 0) {
          return (
            <p className="text-xs text-[#FF6961]">
              Không có chứng khoán khả dụng có giá để bán.
            </p>
          );
        }
        const sorts: Record<
          Exclude<SellComboStrategyKey, 'auto'>,
          (p: SellCandidateInfo, q: SellCandidateInfo) => number
        > = {
          ratio: (p, q) => p.w - q.w || p.lv - q.lv,
          loan: (p, q) => p.lv - q.lv || p.w - q.w,
          profit: (p, q) => (q.pl ?? -9) - (p.pl ?? -9) || p.w - q.w,
          loss: (p, q) => (p.pl ?? 9) - (q.pl ?? 9) || p.w - q.w,
          big: (p, q) => q.avail * q.p - p.avail * p.p,
        };
        const pred = (sells: MarginSellAction[]) => {
          const b = simulateMarginAccount(
            a,
            { sells, repay: false, wd: W },
            localSettings,
            localCatalog,
            todayIso
          );
          return (
            nz(b.C) >= -0.5 &&
            okR(computeMarginAccount(b, localSettings, localCatalog, todayIso))
          );
        };
        const plans: Array<{
          strat: SellComboStrategyKey;
          sells: MarginSellAction[];
          gross: number;
          r1: ComputedMarginAccount;
        }> = [];
        (['ratio', 'loan', 'profit', 'loss', 'big'] as const).forEach((sk) => {
          const pl = solveMultiStockSellPlan(
            [...cands].sort(sorts[sk]),
            pred,
            scen.sMode,
            L
          );
          if (pl) {
            const b = simulateMarginAccount(
              a,
              { sells: pl, repay: false, wd: W },
              localSettings,
              localCatalog,
              todayIso
            );
            plans.push({
              strat: sk,
              sells: pl,
              gross: pl.reduce((s, z) => s + z.q * nz(z.p), 0),
              r1: computeMarginAccount(b, localSettings, localCatalog, todayIso),
            });
          }
        });
        if (plans.length === 0) {
          return (
            <p className="text-xs text-[#FF6961]">
              Bán hết toàn bộ danh mục khả dụng vẫn không rút được {formatVndInt(W)} ₫ mà giữ TL ≥ {formatRatioPctVi(t, 0)}.
            </p>
          );
        }
        const minGross = Math.min(...plans.map((p) => p.gross));
        const chosen =
          scen.strat === 'auto'
            ? plans
                .filter((p) => p.gross <= minGross * 1.01 + 1)
                .sort((p, q) => (q.r1.Ra ?? 1) - (p.r1.Ra ?? 1))[0]
            : (plans.find((p) => p.strat === scen.strat) ?? plans[0]);

        return (
          <div className="space-y-2 text-xs">
            <div className="font-semibold text-[#30D158]">
              Phương án bán tối ưu (Tổng bán {formatVndInt(chosen.gross)} ₫ → TL sau rút{' '}
              {formatRatioPctVi(chosen.r1.Ra, 2)}):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {chosen.sells.map((s) => (
                <span
                  key={s.code}
                  className="font-mono-num rounded-lg border border-[#0A84FF]/35 bg-[#0A84FF]/14 px-2.5 py-1 font-bold text-white"
                >
                  Bán {formatVndInt(s.q)} cp {s.code} @ {formatVndInt(s.p)}
                </span>
              ))}
            </div>
            {renderCompareTable(chosen.r1, 'Sau bán & rút')}
          </div>
        );
      }

      const h = a.holdings.find((z) => z.code === scen.sCode);
      if (!h) return <p className="text-xs text-[#8E8E93]">Chọn mã cần bán.</p>;
      const p = nz(scen.sP) || nz(h.G);
      const avail = Math.max(0, nz(h.S) - nz(h.S1));
      const lots = Math.ceil(avail / L);
      const nA = findMinInteger(0, lots, (n) => {
        const q = Math.min(n * L, avail);
        const b = simulateMarginAccount(
          a,
          { sell: { code: h.code, q, p, mode: scen.sMode }, repay: false, wd: W },
          localSettings,
          localCatalog,
          todayIso
        );
        return (
          nz(b.C) >= -0.5 &&
          okR(computeMarginAccount(b, localSettings, localCatalog, todayIso))
        );
      });
      if (nA === null) {
        return (
          <p className="text-xs text-[#FF6961]">
            Bán hết {formatVndInt(avail)} cp {h.code} vẫn không đủ rút {formatVndInt(W)} ₫.
          </p>
        );
      }
      const qSell = Math.min(nA * L, avail);
      const r1 = simAndCalc(a, {
        sell: { code: h.code, q: qSell, p, mode: scen.sMode },
        repay: false,
        wd: W,
      });
      return (
        <div className="space-y-2 text-xs">
          <div>
            Cần bán <strong className="font-mono-num text-[#30D158]">{formatVndInt(qSell)} cp {h.code}</strong> giá {formatVndInt(p)} (≈ {formatVndInt(qSell * p)} ₫), rút <b>{formatVndInt(W)} ₫</b> → TL sau rút <b>{formatRatioPctVi(r1.Ra, 2)}</b>.
          </div>
          {renderCompareTable(r1, 'Sau bán & rút')}
        </div>
      );
    })();

    // Q2: Deposit N -> Buy how much
    const buyCode = a.buy?.code || a.holdings[0]?.code || '';
    const buyPrice =
      nz(a.buy?.price) ||
      nz(a.buy?.ceil) ||
      quoteVndByTicker[buyCode] ||
      nz(a.holdings.find((h) => h.code === buyCode)?.G);

    const q2Block = (() => {
      const N = nz(scen.N);
      if (!buyCode || !buyPrice) {
        return (
          <p className="text-xs text-[#8E8E93]">
            Khai báo &ldquo;Mã muốn mua&rdquo; ở tab Tiểu khoản → Sức vay &amp; Sức mua trước.
          </p>
        );
      }
      const r1 = simAndCalc(a, { dep: N });
      const r2 = simAndCalc(a, {
        dep: N,
        buy: { code: buyCode, q: r1.KLmax, p: buyPrice },
      });
      return (
        <div className="text-xs space-y-1.5">
          <div>
            Nạp <b>{formatVndInt(N)} ₫</b> → Sức mua <strong className="font-mono-num text-[#30D158]">{formatVndInt(r1.PPf)} ₫</strong>, mua tối đa <strong className="font-mono-num text-[#409CFF]">{formatVndInt(r1.KLmax)} cp {buyCode}</strong> @ {formatVndInt(buyPrice)}.
          </div>
          {renderCompareTable(r2, 'Sau nạp & mua')}
        </div>
      );
    })();

    // Q3: Want to buy K shares -> Deposit how much
    const q3Block = (() => {
      const K = nz(scen.K);
      if (!buyCode || !buyPrice) {
        return (
          <p className="text-xs text-[#8E8E93]">
            Khai báo mã và giá muốn mua trước.
          </p>
        );
      }
      if (!K) {
        return (
          <p className="text-xs text-[#A1A1A6]">
            Hiện tại mua được tối đa <strong className="font-mono-num text-white">{formatVndInt(r0.KLmax)} cp {buyCode}</strong> không cần nạp thêm.
          </p>
        );
      }
      const hi = Math.ceil(
        (K * buyPrice * (1 + nz(localSettings.feeBuy)) + Math.max(0, r0.D) + 1e6) /
          1000
      );
      const step = findMinInteger(
        0,
        hi,
        (k) => simAndCalc(a, { dep: k * 1000 }).KLmax >= K
      );
      if (step === null) {
        return (
          <p className="text-xs text-[#FF6961]">
            Không mua được {formatVndInt(K)} cp {buyCode} (kiểm tra room hoặc hạn mức mã).
          </p>
        );
      }
      const depReq = step * 1000;
      const r2 = simAndCalc(a, {
        dep: depReq,
        buy: { code: buyCode, q: K, p: buyPrice },
      });
      return (
        <div className="text-xs space-y-1.5">
          <div>
            {depReq === 0 ? (
              <span className="text-[#30D158]">
                Không cần nạp thêm! Sức mua hiện tại đủ mua {formatVndInt(K)} cp {buyCode}.
              </span>
            ) : (
              <span>
                Cần nạp thêm <strong className="font-mono-num text-[#30D158]">{formatVndInt(depReq)} ₫</strong> để mua {formatVndInt(K)} cp {buyCode}.
              </span>
            )}
          </div>
          {renderCompareTable(r2, 'Sau mua')}
        </div>
      );
    })();

    // Q4: Call Margin restoration
    const q4Block = (() => {
      if (r0.D <= 0) {
        return <p className="text-xs text-[#30D158]">Tiểu khoản hiện không có nợ.</p>;
      }
      const t =
        scen.tgt === 'Rw'
          ? nz(a.Rw)
          : scen.tgt === 'C'
            ? nz(scen.tgtC)
            : nz(a.Rre);
      if (r0.Ra !== null && r0.Ra >= t) {
        return (
          <p className="text-xs text-[#30D158]">
            Đã an toàn: Ra {formatRatioPctVi(r0.Ra, 2)} ≥ {formatRatioPctVi(t, 0)}.
          </p>
        );
      }
      const nd = r0.need(t);
      const cashTopUp = Math.ceil(nd.cash / 1000) * 1000;
      const h = a.holdings.find((z) => z.code === scen.aCode) ?? a.holdings[0];
      let sellLotsText = '';
      if (h && nz(h.G) > 0) {
        const avail = Math.max(0, nz(h.S) - nz(h.S1));
        const qb = findMinInteger(0, Math.ceil(avail / L), (k) => {
          const rr = simAndCalc(a, {
            sell: {
              code: h.code,
              q: Math.min(k * L, avail),
              p: nz(h.G),
              mode: 't0',
            },
          });
          return rr.Ra === null || rr.Ra >= t;
        });
        sellLotsText =
          qb === null
            ? `Bán hết ${h.code} chưa đủ về ngưỡng đích.`
            : `Hoặc bán ${formatVndInt(Math.min(qb * L, avail))} cp ${h.code} (≈ ${formatVndInt(Math.min(qb * L, avail) * nz(h.G))} ₫).`;
      }
      const deadline =
        a.warnFrom && nz(localSettings.maxDays)
          ? shiftWorkdays(
              a.warnFrom,
              nz(localSettings.maxDays),
              parseHolidaySet(localSettings)
            )
          : null;
      return (
        <ul className="list-disc pl-4 space-y-1 text-xs text-[#F5F5F7]">
          {deadline && (
            <li className="text-[#FF9F0A]">
              Hạn bổ sung muộn nhất: <b>{formatIsoDateVi(deadline)}</b>
            </li>
          )}
          <li>
            Nộp tiền mặt: <strong className="font-mono-num text-[#30D158]">{formatVndInt(cashTopUp)} ₫</strong>
          </li>
          <li>
            Hoặc nộp thêm CK giá trị: <strong className="font-mono-num">{formatVndInt(nd.sec)} ₫</strong>
          </li>
          {sellLotsText && <li>{sellLotsText}</li>}
        </ul>
      );
    })();

    // Q5: Transfer stock in to withdraw cash
    const q5TransferBlock = (() => {
      const code = scen.tCode.trim().toUpperCase();
      if (!code) {
        return (
          <p className="text-xs text-[#A1A1A6]">
            Nhập mã CK chuyển vào. Hiện rút tối đa vay thêm (WA):{' '}
            <strong className="font-mono-num text-white">{formatVndInt(r0.WA)} ₫</strong>.
          </p>
        );
      }
      const px =
        nz(scen.tP) ||
        nz(catalogByCode.get(code)?.G) ||
        quoteVndByTicker[code] ||
        nz(a.holdings.find((h) => h.code === code)?.G);
      if (!px) {
        return (
          <p className="text-xs text-[#FF9F0A]">
            Chưa có giá định giá cho {code}. Hãy nhập ô &ldquo;Giá định giá&rdquo;.
          </p>
        );
      }
      const parts: React.ReactNode[] = [];
      if (nz(scen.tK) > 0) {
        const r1 = simAndCalc(a, { addSec: { code, q: nz(scen.tK), p: px } });
        parts.push(
          <div key="fwd">
            Chuyển vào <strong className="font-mono-num text-[#30D158]">{formatVndInt(scen.tK)} cp {code}</strong> → Rút tối đa WA tăng lên <strong className="font-mono-num text-[#64D2FF]">{formatVndInt(r1.WA)} ₫</strong> (+{formatVndInt(r1.WA - r0.WA)} ₫), TL {formatRatioPctVi(r1.Ra, 2)}.
          </div>
        );
      }
      if (nz(scen.tW) > 0) {
        const targetW = nz(scen.tW);
        const maxPossible = simAndCalc(a, {
          addSec: { code, q: 1e8, p: px },
        }).WA;
        if (maxPossible + 0.5 < targetW) {
          parts.push(
            <div key="rev" className="text-[#FF6961]">
              Chuyển bao nhiêu {code} cũng chỉ rút tối đa được {formatVndInt(maxPossible)} ₫ (bị chặn bởi room hoặc hạn mức).
            </div>
          );
        } else {
          let hi = L;
          while (
            simAndCalc(a, { addSec: { code, q: hi, p: px } }).WA + 0.5 < targetW &&
            hi < 1e8
          ) {
            hi *= 2;
          }
          const n = findMinInteger(
            0,
            Math.ceil(hi / L),
            (k) =>
              simAndCalc(a, { addSec: { code, q: k * L, p: px } }).WA + 0.5 >=
              targetW
          );
          if (n !== null) {
            parts.push(
              <div key="rev">
                Muốn rút <b>{formatVndInt(targetW)} ₫</b> cần chuyển vào{' '}
                <strong className="font-mono-num text-[#30D158]">
                  {formatVndInt(n * L)} cp {code}
                </strong>{' '}
                (≈ {formatVndInt(n * L * px)} ₫).
              </div>
            );
          }
        }
      }
      return <div className="space-y-1.5 text-xs">{parts}</div>;
    })();

    // Q7: Exact % drop to Warning / Force-sell
    const q7DropBlock = (() => {
      if (r0.D <= 0) {
        return (
          <p className="text-xs text-[#30D158]">
            Tiểu khoản không có nợ, không bị cảnh báo hay giải chấp.
          </p>
        );
      }
      const solveDrop = (target: number): number | null => {
        if (target <= 0) return null;
        const rZero = simAndCalc(a, { px: 0 });
        if ((rZero.Ra ?? -1) < target) return 0;
        let lo = -1;
        let hi = 0;
        for (let i = 0; i < 45; i++) {
          const mid = (lo + hi) / 2;
          const rm = simAndCalc(a, { px: mid });
          if ((rm.Ra ?? -1) >= target) hi = mid;
          else lo = mid;
        }
        return -hi;
      };
      const dw = solveDrop(nz(a.Rw));
      const df = solveDrop(nz(a.Rf));
      return (
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead className="border-b border-white/[0.08] text-[#A1A1A6]">
              <tr>
                <th className="py-1.5">Ngưỡng</th>
                <th className="py-1.5 text-right">Danh mục giảm</th>
                {r0.H.slice(0, 5).map((h) => (
                  <th key={h.code} className="py-1.5 text-right">
                    Giá {h.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] font-mono-num">
              {[
                ['Cảnh báo Rw', dw, 'text-[#FF9F0A]'],
                ['Xử lý Rf', df, 'text-[#FF6961]'],
              ].map(([lab, d, cls]) => (
                <tr key={lab as string}>
                  <td className="py-1.5 font-sans text-[#F5F5F7]">{lab as string}</td>
                  <td className={`py-1.5 text-right font-bold ${cls as string}`}>
                    {d === null
                      ? '—'
                      : (d as number) <= 0
                        ? 'Đã chạm'
                        : `-${formatRatioPctVi(d as number, 2)}`}
                  </td>
                  {r0.H.slice(0, 5).map((h) => (
                    <td key={h.code} className="py-1.5 text-right">
                      {d !== null && h.G > 0
                        ? formatVndInt(h.G * (1 - (d as number)))
                        : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    })();

    // Q8: Payoff, Full Liquidation, Advance C1
    const q8PayoffBlock = (() => {
      const hol = parseHolidaySet(localSettings);
      const dX = scen.eDate || todayIso;
      const loansAtDate = a.loans.map((l) =>
        computeSingleLoanInfo(l, localSettings, dX, hol)
      );
      const goc = loansAtDate.reduce((t, z) => t + z.cur, 0);
      const lai = loansAtDate.reduce((t, z) => t + z.int, 0);
      const totalPayoff = goc + lai + nz(a.Dx) + nz(a.T205);
      const cashNow = Math.max(0, nz(a.C) - r0.C3);
      const fs = nz(localSettings.feeSell) + nz(localSettings.tax);
      const sellProceeds = r0.H.reduce(
        (sum, h) => sum + Math.max(0, h.S - h.S1) * h.Gr * (1 - fs),
        0
      );
      const C1 = nz(a.C1);
      const advFee = C1 * nz(localSettings.advRate) * nz(localSettings.advDays);
      const netAfterLiquidation = cashNow + C1 + sellProceeds - totalPayoff;

      return (
        <ul className="list-disc pl-4 space-y-1 text-xs text-[#F5F5F7]">
          <li>
            Tổng tất toán ngày <b>{formatIsoDateVi(dX)}</b>: Gốc{' '}
            <span className="font-mono-num">{formatVndInt(goc)}</span> + Lãi{' '}
            <span className="font-mono-num">{formatVndInt(lai)}</span> ={' '}
            <strong className="font-mono-num text-[#409CFF]">
              {formatVndInt(totalPayoff)} ₫
            </strong>{' '}
            (cần nộp thêm{' '}
            <strong className="font-mono-num text-[#FF9F0A]">
              {formatVndInt(Math.max(0, totalPayoff - cashNow - C1))} ₫
            </strong>
            ).
          </li>
          <li>
            Nếu bán hết danh mục hiện có: thu ròng{' '}
            <span className="font-mono-num">{formatVndInt(sellProceeds)} ₫</span> →{' '}
            <strong
              className={`font-mono-num ${
                netAfterLiquidation >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
              }`}
            >
              {netAfterLiquidation >= 0
                ? `Khách nhận về ${formatVndInt(netAfterLiquidation)} ₫`
                : `Vẫn thiếu ${formatVndInt(-netAfterLiquidation)} ₫`}
            </strong>
            .
          </li>
          {C1 > 0 && (
            <li>
              Ứng trước tiền bán chờ về ({formatVndInt(C1)} ₫): phí ứng{' '}
              <span className="font-mono-num">{formatVndInt(advFee)} ₫</span> → thực nhận{' '}
              <b className="font-mono-num">{formatVndInt(C1 - advFee)} ₫</b>.
            </li>
          )}
        </ul>
      );
    })();

    // Q9: Cash & Stock Dividend Ex-Date Simulation
    const q9DividendBlock = (() => {
      const h = a.holdings.find((z) => z.code === scen.dCode);
      if (!h) return <p className="text-xs text-[#8E8E93]">Chọn mã chia cổ tức.</p>;
      const cashDiv = nz(scen.dCash);
      const stockDivRatio = nz(scen.dSec);
      if (!cashDiv && !stockDivRatio) {
        return (
          <p className="text-xs text-[#A1A1A6]">
            Nhập cổ tức tiền (đ/cp) hoặc tỷ lệ thưởng cổ phiếu (%).
          </p>
        );
      }
      const hc = r0.H.find((z) => z.code === h.code);
      if (!hc) return null;
      const exPrice =
        nz(scen.dP) || Math.round((hc.Gr - cashDiv) / (1 + stockDivRatio));
      const cloneAcc = JSON.parse(JSON.stringify(a)) as MarginSubAccount;
      const targetH = cloneAcc.holdings.find((z) => z.code === h.code)!;
      targetH.G = exPrice;
      targetH.Gfix = true;
      targetH.S4 = nz(targetH.S4) + Math.floor(hc.q * stockDivRatio);
      if (scen.dRr !== null) targetH.Rr = scen.dRr;
      cloneAcc.C4 = nz(cloneAcc.C4) + hc.q * cashDiv;
      if (scen.dRc !== null) cloneAcc.Rc = scen.dRc;
      const rAfter = computeMarginAccount(
        cloneAcc,
        localSettings,
        localCatalog,
        todayIso
      );

      return (
        <div className="space-y-1.5 text-xs">
          <div>
            Giá điều chỉnh ngày GDKHQ: <b className="font-mono-num">{formatVndInt(exPrice)} ₫</b> · TL ký quỹ từ{' '}
            <b className="font-mono-num">{formatRatioPctVi(r0.Ra, 2)}</b> →{' '}
            <strong className="font-mono-num text-[#409CFF]">
              {formatRatioPctVi(rAfter.Ra, 2)}
            </strong>
            .
          </div>
          {renderCompareTable(rAfter, 'Sau ngày GDKHQ')}
        </div>
      );
    })();

    // Q6: Combined Before / After Simulator
    const q6CombinedBlock = (() => {
      const g = scen.g;
      const opts: MarginSimOptions = {
        px: nz(g.px),
        dep: nz(g.dep),
        wd: nz(g.wd),
        repay: g.repay,
      };
      if (g.sCode && nz(g.sQ) > 0) {
        opts.sell = {
          code: g.sCode,
          q: nz(g.sQ),
          p: nz(g.sP) || undefined,
          mode: g.sMode,
        };
      }
      const bCode = (g.bCode || buyCode).trim().toUpperCase();
      if (bCode && nz(g.bQ) > 0) {
        opts.buy = {
          code: bCode,
          q: nz(g.bQ),
          p: nz(g.bP) || buyPrice,
        };
      }
      const rAfter = simAndCalc(a, opts);
      return renderCompareTable(rAfter, 'Sau mô phỏng');
    })();

    return (
      <div className="space-y-4">
        <section className="apple-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-5">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              9 Tình huống Ký quỹ thực tế — Khách hỏi gì, tính ngay
            </h2>
            <p className="text-xs text-[#A1A1A6]">
              Mọi kết quả đều chạy lại toàn bộ phương trình CTS/VBSE có tính phí, thuế, giá chặn và room.
            </p>
          </div>
          <select
            aria-label="Chọn tiểu khoản tính tình huống"
            value={a.id}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="apple-input font-mono-num min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-bold"
          >
            {localAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.sub} — {acc.name}
              </option>
            ))}
          </select>
        </section>

        {renderLinkedClientStrip(a, r0)}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* 1 */}
          <div className="apple-card rounded-[22px] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              1 · Đang vay ký quỹ, muốn rút tiền phải bán bao nhiêu?
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Số tiền muốn rút (VND)</span>
                <NumberInputCell
                  value={scen.W}
                  onChangeValue={(v) => setScen((p) => ({ ...p, W: v }))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Bán mã</span>
                <select
                  value={scen.sCode}
                  onChange={(e) => setScen((p) => ({ ...p, sCode: e.target.value }))}
                  className="apple-input w-full rounded-xl px-2.5 py-1.5 text-xs"
                >
                  <option value="*">Tự chọn tổ hợp nhiều mã tối ưu</option>
                  {a.holdings.map((h) => (
                    <option key={h.code} value={h.code}>
                      {h.code}
                    </option>
                  ))}
                </select>
              </label>
              {scen.sCode === '*' ? (
                <label className="space-y-1">
                  <span className="text-[#A1A1A6]">Chiến lược ưu tiên</span>
                  <select
                    value={scen.strat}
                    onChange={(e) =>
                      setScen((p) => ({
                        ...p,
                        strat: e.target.value as SellComboStrategyKey,
                      }))
                    }
                    className="apple-input w-full rounded-xl px-2.5 py-1.5 text-xs"
                  >
                    {SELL_COMBO_STRATEGIES.map((s) => (
                      <option key={s.k} value={s.k}>
                        {s.l}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="space-y-1">
                  <span className="text-[#A1A1A6]">Giá bán (trống = Giá TT)</span>
                  <NumberInputCell
                    value={scen.sP}
                    onChangeValue={(v) => setScen((p) => ({ ...p, sP: v }))}
                  />
                </label>
              )}
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Cách nhận tiền</span>
                <select
                  value={scen.sMode}
                  onChange={(e) =>
                    setScen((p) => ({
                      ...p,
                      sMode: e.target.value as 'adv' | 'settle',
                    }))
                  }
                  className="apple-input w-full rounded-xl px-2.5 py-1.5 text-xs"
                >
                  <option value="adv">Ứng trước rút ngay T0</option>
                  <option value="settle">Chờ tiền bán về T+2</option>
                </select>
              </label>
            </div>
            <div className="apple-well rounded-xl p-3">{q1Block}</div>
          </div>

          {/* 2 & 3 */}
          <div className="apple-card rounded-[22px] p-5 space-y-4">
            <div className="space-y-2.5">
              <h3 className="font-display text-sm font-bold text-white">
                2 · Nạp thêm tiền thì mua được bao nhiêu ({buyCode || 'chưa chọn mã'})?
              </h3>
              <label className="block text-xs space-y-1">
                <span className="text-[#A1A1A6]">Số tiền nạp thêm (VND)</span>
                <NumberInputCell
                  value={scen.N}
                  onChangeValue={(v) => setScen((p) => ({ ...p, N: v }))}
                />
              </label>
              <div className="apple-well rounded-xl p-3">{q2Block}</div>
            </div>

            <div className="border-t border-white/[0.08] pt-3 space-y-2.5">
              <h3 className="font-display text-sm font-bold text-white">
                3 · Muốn mua K cổ phiếu {buyCode} thì cần nạp bao nhiêu?
              </h3>
              <label className="block text-xs space-y-1">
                <span className="text-[#A1A1A6]">Số lượng cổ phiếu muốn mua</span>
                <NumberInputCell
                  value={scen.K}
                  onChangeValue={(v) => setScen((p) => ({ ...p, K: v }))}
                />
              </label>
              <div className="apple-well rounded-xl p-3">{q3Block}</div>
            </div>
          </div>

          {/* 4 */}
          <div className="apple-card rounded-[22px] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              4 · Bổ sung bao nhiêu để đưa tỷ lệ về an toàn?
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Đưa tỷ lệ về</span>
                <select
                  value={scen.tgt}
                  onChange={(e) =>
                    setScen((p) => ({
                      ...p,
                      tgt: e.target.value as 'Rre' | 'Rw' | 'C',
                    }))
                  }
                  className="apple-input w-full rounded-xl px-2.5 py-1.5 text-xs"
                >
                  <option value="Rre">
                    TL duy trì ({formatRatioPctVi(a.Rre, 0)})
                  </option>
                  <option value="Rw">
                    TL cảnh báo ({formatRatioPctVi(a.Rw, 0)})
                  </option>
                  <option value="C">Tỷ lệ tự chọn</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Mã dùng để bán hạ nợ</span>
                <select
                  value={scen.aCode}
                  onChange={(e) => setScen((p) => ({ ...p, aCode: e.target.value }))}
                  className="apple-input w-full rounded-xl px-2.5 py-1.5 text-xs"
                >
                  {a.holdings.map((h) => (
                    <option key={h.code} value={h.code}>
                      {h.code}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="apple-well rounded-xl p-3">{q4Block}</div>
          </div>

          {/* 5 */}
          <div className="apple-card rounded-[22px] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              5 · Chuyển cổ phiếu vào để vay rút tiền
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Mã chuyển vào</span>
                <input
                  type="text"
                  value={scen.tCode}
                  onChange={(e) =>
                    setScen((p) => ({ ...p, tCode: e.target.value.toUpperCase() }))
                  }
                  placeholder="VD: HPG"
                  className="apple-input font-mono-num w-full rounded-xl px-2.5 py-1.5 uppercase"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Giá định giá (trống = tự lấy)</span>
                <NumberInputCell
                  value={scen.tP}
                  onChangeValue={(v) => setScen((p) => ({ ...p, tP: v }))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">KL chuyển vào (tính xuôi)</span>
                <NumberInputCell
                  value={scen.tK}
                  onChangeValue={(v) => setScen((p) => ({ ...p, tK: v }))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Muốn rút VND (tính ngược)</span>
                <NumberInputCell
                  value={scen.tW}
                  onChangeValue={(v) => setScen((p) => ({ ...p, tW: v }))}
                />
              </label>
            </div>
            <div className="apple-well rounded-xl p-3">{q5TransferBlock}</div>
          </div>

          {/* 7 */}
          <div className="apple-card rounded-[22px] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              7 · Giá giảm bao nhiêu % thì chạm Cảnh báo &amp; Giải chấp?
            </h3>
            <div className="apple-well rounded-xl p-3">{q7DropBlock}</div>
          </div>

          {/* 8 */}
          <div className="apple-card rounded-[22px] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              8 · Tất toán toàn bộ, bán hết danh mục &amp; ứng trước
            </h3>
            <label className="block text-xs space-y-1 max-w-xs">
              <span className="text-[#A1A1A6]">Ngày dự kiến tất toán</span>
              <input
                type="date"
                value={scen.eDate}
                onChange={(e) => setScen((p) => ({ ...p, eDate: e.target.value }))}
                className="apple-input font-mono-num w-full rounded-xl px-2.5 py-1.5 text-xs"
              />
            </label>
            <div className="apple-well rounded-xl p-3">{q8PayoffBlock}</div>
          </div>

          {/* 9 */}
          <div className="apple-card rounded-[22px] p-5 space-y-3 xl:col-span-2">
            <h3 className="font-display text-sm font-bold text-white">
              9 · Chia cổ tức tiền / thưởng cổ phiếu ngày GDKHQ thì tỷ lệ thay đổi thế nào?
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Mã chia quyền</span>
                <select
                  value={scen.dCode}
                  onChange={(e) => setScen((p) => ({ ...p, dCode: e.target.value }))}
                  className="apple-input w-full rounded-xl px-2.5 py-1.5 text-xs"
                >
                  {a.holdings.map((h) => (
                    <option key={h.code} value={h.code}>
                      {h.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Cổ tức tiền (đồng / cp)</span>
                <NumberInputCell
                  value={scen.dCash}
                  onChangeValue={(v) => setScen((p) => ({ ...p, dCash: v }))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Thưởng / CT cổ phiếu (%)</span>
                <NumberInputCell
                  value={scen.dSec}
                  isPercent
                  placeholder="VD: 20"
                  onChangeValue={(v) => setScen((p) => ({ ...p, dSec: v }))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Giá sau GDKHQ (trống = tự tính)</span>
                <NumberInputCell
                  value={scen.dP}
                  onChangeValue={(v) => setScen((p) => ({ ...p, dP: v }))}
                />
              </label>
            </div>
            <div className="apple-well rounded-xl p-3">{q9DividendBlock}</div>
          </div>

          {/* 6 */}
          <div className="apple-card rounded-[22px] p-5 space-y-3 xl:col-span-2">
            <h3 className="font-display text-sm font-bold text-white">
              6 · Mô phỏng tổng hợp Trước &amp; Sau (Biến động giá → Nạp → Bán → Mua → Rút)
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-5">
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Biến động giá DM (%)</span>
                <NumberInputCell
                  value={scen.g.px}
                  isPercent
                  placeholder="-10"
                  onChangeValue={(v) =>
                    setScen((p) => ({ ...p, g: { ...p.g, px: v } }))
                  }
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Nạp tiền (VND)</span>
                <NumberInputCell
                  value={scen.g.dep}
                  onChangeValue={(v) =>
                    setScen((p) => ({ ...p, g: { ...p.g, dep: v } }))
                  }
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Bán mã</span>
                <select
                  value={scen.g.sCode}
                  onChange={(e) =>
                    setScen((p) => ({
                      ...p,
                      g: { ...p.g, sCode: e.target.value },
                    }))
                  }
                  className="apple-input w-full rounded-xl px-2.5 py-1.5 text-xs"
                >
                  <option value="">— Không bán —</option>
                  {a.holdings.map((h) => (
                    <option key={h.code} value={h.code}>
                      {h.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">KL bán</span>
                <NumberInputCell
                  value={scen.g.sQ}
                  onChangeValue={(v) =>
                    setScen((p) => ({ ...p, g: { ...p.g, sQ: v } }))
                  }
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#A1A1A6]">Rút tiền (VND)</span>
                <NumberInputCell
                  value={scen.g.wd}
                  onChangeValue={(v) =>
                    setScen((p) => ({ ...p, g: { ...p.g, wd: v } }))
                  }
                />
              </label>
            </div>
            <div className="apple-well rounded-xl p-3">{q6CombinedBlock}</div>
          </div>
        </div>
      </div>
    );
  };

  // =========================================================
  // TAB 6: DƯ NỢ & LỊCH ĐẢO NỢ
  // =========================================================
  const renderLoansTab = () => {
    const allLoans: Array<{
      a: MarginSubAccount;
      l: ComputedLoanInfo;
      src: MarginLoanEntry;
    }> = [];
    computedList.forEach(({ a, r }) => {
      r.loans.forEach((l, i) => {
        if (l.cur > 0) allLoans.push({ a, l, src: a.loans[i] });
      });
    });
    const shown =
      loanFilter === 'act' ? allLoans.filter((x) => x.l.lv >= 1) : allLoans;
    shown.sort((p, q) => String(p.l.roll ?? '').localeCompare(String(q.l.roll ?? '')));
    const totDebt = allLoans.reduce((t, x) => t + x.l.cur, 0);
    const totInt = allLoans.reduce((t, x) => t + x.l.int, 0);
    const urgentCount = allLoans.filter((x) => x.l.lv >= 2).length;

    return (
      <div className="space-y-4">
        <section className="apple-card rounded-[22px] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Dư nợ &amp; Lịch đảo nợ theo ngày làm việc
              </h2>
              <p className="text-xs text-[#8E8E93]">
                Ngày đảo nợ = Ngày đến hạn lùi {localSettings.roll} ngày làm việc (tự động bỏ Thứ 7, Chủ nhật và ngày lễ ở tab Cài đặt).
              </p>
            </div>
            <div className="apple-segmented inline-flex rounded-xl">
              <button
                type="button"
                onClick={() => setLoanFilter('all')}
                className={`min-h-[34px] rounded-[9px] px-3.5 py-1 text-xs font-semibold ${
                  loanFilter === 'all' ? 'apple-segment-active' : 'text-[#A1A1A6]'
                }`}
              >
                Tất cả ({allLoans.length})
              </button>
              <button
                type="button"
                onClick={() => setLoanFilter('act')}
                className={`min-h-[34px] rounded-[9px] px-3.5 py-1 text-xs font-semibold ${
                  loanFilter === 'act' ? 'apple-segment-active' : 'text-[#A1A1A6]'
                }`}
              >
                Cần chú ý ({allLoans.filter((x) => x.l.lv >= 1).length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="apple-well rounded-2xl p-3">
              <div className="text-[11px] text-[#A1A1A6]">Số khoản đang vay</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-white">
                {allLoans.length}
              </div>
            </div>
            <div className="apple-well rounded-2xl p-3">
              <div className="text-[11px] text-[#A1A1A6]">Tổng dư nợ gốc</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-[#409CFF]">
                {formatVndInt(totDebt)}
              </div>
            </div>
            <div className="apple-well rounded-2xl p-3">
              <div className="text-[11px] text-[#A1A1A6]">Lãi tạm tính</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-white">
                {formatVndInt(totInt)}
              </div>
            </div>
            <div className="apple-well rounded-2xl p-3">
              <div className="text-[11px] text-[#A1A1A6]">Tổng giá trị đảo</div>
              <div className="font-mono-num mt-1 text-lg font-bold text-[#30D158]">
                {formatVndInt(totDebt + totInt)}
              </div>
            </div>
            <div
              className={`rounded-2xl p-3 ${
                urgentCount > 0
                  ? 'border border-[#FF453A]/40 bg-[#FF453A]/14'
                  : 'apple-well'
              }`}
            >
              <div className="text-[11px] text-[#A1A1A6]">Cần đảo / Quá hạn</div>
              <div
                className={`font-mono-num mt-1 text-lg font-bold ${
                  urgentCount > 0 ? 'text-[#FF6961]' : 'text-white'
                }`}
              >
                {urgentCount}
              </div>
            </div>
          </div>
        </section>

        <section className="apple-card overflow-hidden rounded-[22px]">
          <div className="fin-scrollbar overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] bg-[#1C1C1E] text-[#A1A1A6]">
                <tr>
                  <th className="px-3.5 py-2.5">Tiểu khoản</th>
                  <th className="px-3.5 py-2.5">Khách hàng</th>
                  <th className="px-3.5 py-2.5">Ngày vay</th>
                  <th className="px-3.5 py-2.5 text-right">Dư nợ hiện tại</th>
                  <th className="px-3.5 py-2.5 text-right">Số ngày</th>
                  <th className="px-3.5 py-2.5 text-right">Lãi tạm tính</th>
                  <th className="px-3.5 py-2.5">Đến hạn</th>
                  <th className="px-3.5 py-2.5">Ngày đảo nợ</th>
                  <th className="px-3.5 py-2.5 text-right">Giá trị đảo</th>
                  <th className="px-3.5 py-2.5">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono-num">
                {shown.map(({ a, l, src }, idx) => (
                  <tr
                    key={`${a.id}-${idx}`}
                    onClick={() => {
                      setSelectedAccountId(a.id);
                      setMainTab('tai-khoan');
                      setSubTab('dn');
                    }}
                    className="cursor-pointer hover:bg-white/[0.05]"
                  >
                    <td className="px-3.5 py-2.5 font-bold text-[#409CFF]">{a.sub}</td>
                    <td className="px-3.5 py-2.5 font-sans text-white">{a.name}</td>
                    <td className="px-3.5 py-2.5">{formatIsoDateVi(src.date)}</td>
                    <td className="px-3.5 py-2.5 text-right font-bold text-white">
                      {formatVndInt(l.cur)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-[#A1A1A6]">
                      {l.days}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">{formatVndInt(l.int)}</td>
                    <td className="px-3.5 py-2.5">{formatIsoDateVi(l.due)}</td>
                    <td className="px-3.5 py-2.5 font-bold text-white whitespace-nowrap">
                      {formatIsoDateVi(l.roll)} · {getVietnameseDow(l.roll)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-[#FF9F0A]">
                      {formatVndInt(l.val)}
                    </td>
                    <td className="px-3.5 py-2.5 font-sans whitespace-nowrap">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${loanLevelBadgeClass(
                          l.lv
                        )}`}
                      >
                        {l.st}
                      </span>
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-4 py-8 text-center font-sans text-[#8E8E93]"
                    >
                      Không có khoản vay nào khớp bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  };

  // =========================================================
  // TAB 7: CÔNG THỨC
  // =========================================================
  const renderFormulaTab = () => (
    <div className="space-y-4">
      <section className="apple-card rounded-[22px] p-5">
        <h2 className="font-display text-lg font-bold text-white">
          Bộ công thức Ký quỹ đang áp dụng (Chuẩn nghiệp vụ CTS / VBSE)
        </h2>
        <p className="mt-1 text-xs text-[#A1A1A6]">
          Tài sản định giá tính theo giá thị trường không chặn; sức vay và phân bổ nợ tính theo giá chặn MP và room thực tế.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {FORMULA_GROUPS.map((g) => (
          <section
            key={g.title}
            className={`apple-card rounded-[22px] border p-5 space-y-3 ${g.accent}`}
          >
            <h3 className="font-display text-sm font-bold text-white">{g.title}</h3>
            <dl className="divide-y divide-white/[0.07] text-xs">
              {g.rows.map(([sym, expr]) => (
                <div key={sym} className="py-2 space-y-0.5">
                  <dt className="font-mono-num font-bold text-[#409CFF]">{sym}</dt>
                  <dd className="text-[#F5F5F7]/90 leading-relaxed">{expr}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );

  // =========================================================
  // TAB 8: CÀI ĐẶT & SAO LƯU
  // =========================================================
  const renderSettingsTab = () => {
    const s = localSettings;
    const patchS = (patch: Partial<MarginGlobalSettings>) => {
      queueConfigSave({ ...localSettings, ...patch }, localCatalog);
    };

    const handleCopyBackup = async () => {
      try {
        await navigator.clipboard.writeText(
          JSON.stringify(
            {
              s: { ...localSettings, dmL: localCatalog },
              accounts: localAccounts,
            },
            null,
            2
          )
        );
        onNotify('Đã sao chép bản sao lưu JSON Ký quỹ vào bộ nhớ tạm.');
      } catch {
        onNotify('Trình duyệt không cho phép sao chép tự động.');
      }
    };

    const handleRestoreBackup = async () => {
      try {
        const parsed = JSON.parse(backupJsonDraft) as {
          s?: Partial<MarginGlobalSettings> & { dmL?: MarginCatalogItem[] };
          accounts?: MarginSubAccount[];
        };
        const list = Array.isArray(parsed)
          ? (parsed as unknown as MarginSubAccount[])
          : (parsed.accounts ?? []);
        if (parsed.s) {
          const { dmL, ...restS } = parsed.s;
          const nextS = { ...DEFAULT_MARGIN_SETTINGS, ...restS };
          const nextCat = Array.isArray(dmL) ? dmL : localCatalog;
          await onSaveConfig(nextS, nextCat);
        }
        if (list.length > 0) {
          await onBulkSaveAccounts(list);
        }
        setBackupJsonDraft('');
        onNotify(`Đã khôi phục ${list.length} tiểu khoản ký quỹ lên Firestore.`);
      } catch {
        onNotify('Dữ liệu JSON dán vào không đúng định dạng.');
      }
    };

    return (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="apple-card rounded-[22px] p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-white">
            Lãi suất, Kỳ hạn &amp; Ngày nghỉ lễ
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">
                Lãi suất mỗi ngày (≈ {((s.rate || 0) * 365 * 100).toFixed(2)}%/năm)
              </span>
              <NumberInputCell
                value={s.rate}
                isPercent
                onChangeValue={(v) => patchS({ rate: v ?? 0.0003781 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Lãi quá hạn / ngày</span>
              <NumberInputCell
                value={s.rateOD ?? null}
                isPercent
                placeholder="= Lãi trong hạn"
                onChangeValue={(v) => patchS({ rateOD: v })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Kỳ hạn vay (ngày)</span>
              <NumberInputCell
                value={s.term}
                onChangeValue={(v) => patchS({ term: v ?? 90 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Đảo nợ trước hạn (ngày LV)</span>
              <NumberInputCell
                value={s.roll}
                onChangeValue={(v) => patchS({ roll: v ?? 5 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Cảnh báo trước đảo (ngày LV)</span>
              <NumberInputCell
                value={s.warn}
                onChangeValue={(v) => patchS({ warn: v ?? 5 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Số ngày LV tối đa bổ sung Call</span>
              <NumberInputCell
                value={s.maxDays ?? null}
                onChangeValue={(v) => patchS({ maxDays: v })}
              />
            </label>
          </div>
          <label className="block text-xs space-y-1">
            <span className="text-[#A1A1A6]">
              Ngày nghỉ lễ (dd/mm/yyyy, cách nhau dấu phẩy)
            </span>
            <textarea
              rows={2}
              value={s.holidays}
              onChange={(e) => patchS({ holidays: e.target.value })}
              placeholder="01/01/2027, 30/04/2027, 01/05/2027"
              className="apple-input font-mono-num w-full rounded-xl p-2.5 text-xs"
            />
          </label>
        </section>

        <section className="apple-card rounded-[22px] p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-white">
            Phí giao dịch, Biên độ sàn &amp; Tỷ lệ mặc định
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Phí mua</span>
              <NumberInputCell
                value={s.feeBuy}
                isPercent
                onChangeValue={(v) => patchS({ feeBuy: v ?? 0.0015 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Phí bán</span>
              <NumberInputCell
                value={s.feeSell}
                isPercent
                onChangeValue={(v) => patchS({ feeSell: v ?? 0.0015 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Thuế bán</span>
              <NumberInputCell
                value={s.tax}
                isPercent
                onChangeValue={(v) => patchS({ tax: v ?? 0.001 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Phí ứng / ngày</span>
              <NumberInputCell
                value={s.advRate}
                isPercent
                onChangeValue={(v) => patchS({ advRate: v ?? 0.0004 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Số ngày ứng</span>
              <NumberInputCell
                value={s.advDays}
                onChangeValue={(v) => patchS({ advDays: v ?? 2 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Lô giao dịch</span>
              <NumberInputCell
                value={s.lot}
                onChangeValue={(v) => patchS({ lot: v ?? 100 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Biên độ HOSE</span>
              <NumberInputCell
                value={s.bdHOSE}
                isPercent
                onChangeValue={(v) => patchS({ bdHOSE: v ?? 0.07 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Biên độ HNX</span>
              <NumberInputCell
                value={s.bdHNX}
                isPercent
                onChangeValue={(v) => patchS({ bdHNX: v ?? 0.1 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Biên độ UPCoM</span>
              <NumberInputCell
                value={s.bdUPCOM}
                isPercent
                onChangeValue={(v) => patchS({ bdUPCOM: v ?? 0.15 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Mặc định Rw</span>
              <NumberInputCell
                value={s.defRw}
                isPercent
                onChangeValue={(v) => patchS({ defRw: v ?? 0.4 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Mặc định Rf</span>
              <NumberInputCell
                value={s.defRf}
                isPercent
                onChangeValue={(v) => patchS({ defRf: v ?? 0.35 })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1A6]">Mặc định Rre</span>
              <NumberInputCell
                value={s.defRre}
                isPercent
                onChangeValue={(v) => patchS({ defRre: v ?? 0.4 })}
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-4 pt-2 text-xs text-[#F5F5F7]">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={s.flagOut}
                onChange={(e) => patchS({ flagOut: e.target.checked })}
                className="h-4 w-4 accent-[#0A84FF]"
              />
              <span>Cho mua mã ngoài DM KQ</span>
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={s.flagOutPP}
                onChange={(e) => patchS({ flagOutPP: e.target.checked })}
                className="h-4 w-4 accent-[#0A84FF]"
              />
              <span>Cho giải ngân mã ngoài DM</span>
            </label>
          </div>
        </section>

        <section className="apple-card rounded-[22px] p-5 xl:col-span-2 space-y-3">
          <h3 className="font-display text-sm font-bold text-white">
            Sao lưu &amp; Khôi phục dữ liệu JSON (Tương thích 100% với bản HTML Ký quỹ)
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
            <div className="space-y-2">
              <p className="text-[#A1A1A6]">
                Sao chép toàn bộ tiểu khoản, danh mục ký quỹ và tham số cài đặt ra JSON để lưu trữ.
              </p>
              <button
                type="button"
                onClick={() => void handleCopyBackup()}
                className="apple-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
              >
                <Copy className="h-3.5 w-3.5" />
                Sao chép toàn bộ dữ liệu JSON
              </button>
            </div>
            <div className="space-y-2">
              <textarea
                rows={3}
                value={backupJsonDraft}
                onChange={(e) => setBackupJsonDraft(e.target.value)}
                placeholder="Dán dữ liệu JSON từ bản Quản lý Ký quỹ cũ vào đây để đồng bộ lên Cloud Firestore..."
                className="apple-input font-mono-num w-full rounded-xl p-2.5 text-xs"
              />
              <button
                type="button"
                disabled={!backupJsonDraft.trim()}
                onClick={() => void handleRestoreBackup()}
                className="apple-btn-tinted rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
              >
                Khôi phục &amp; Đồng bộ lên Firestore
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const MAIN_TABS: Array<{
    key: MarginMainTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'tong-quan', label: 'Tổng quan', icon: LayoutGrid },
    { key: 'tong-hop', label: 'Tổng hợp', icon: Layers },
    { key: 'tai-khoan', label: 'Tiểu khoản', icon: UserCheck },
    { key: 'dm-kq', label: 'Danh mục KQ', icon: ListChecks },
    { key: 'tinh-huong', label: 'Tình huống', icon: Calculator },
    { key: 'du-no', label: 'Dư nợ', icon: CalendarClock },
    { key: 'cong-thuc', label: 'Công thức', icon: BookOpen },
    { key: 'cai-dat', label: 'Cài đặt', icon: Settings },
  ];

  return (
    <div className="space-y-5">
      {/* Top 8-Tab Navigation Bar */}
      <div className="apple-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-4 py-3 sm:px-5">
        <nav
          aria-label="Điều hướng phân hệ Quản lý Ký quỹ"
          className="flex flex-wrap items-center gap-1"
        >
          {MAIN_TABS.map((t) => {
            const Icon = t.icon;
            const active = mainTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setMainTab(t.key)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#0A84FF] text-white shadow'
                    : 'text-[#A1A1A6] hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 text-[11px] text-[#8E8E93]">
          {linkedSubAccountsCount > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#30D158]/14 px-2.5 py-0.5 font-semibold text-[#30D158]">
              <Link2 className="h-3 w-3" />
              Liên kết {linkedSubAccountsCount} KH Ký quỹ
            </span>
          )}
          <span className="h-2 w-2 rounded-full bg-[#30D158]" />
          <span>{syncBadge}</span>
        </div>
      </div>

      {/* Active Tab Body */}
      {mainTab === 'tong-quan' && renderOverviewTab()}
      {mainTab === 'tong-hop' && renderSummaryMatrixTab()}
      {mainTab === 'tai-khoan' && renderSubAccountTab()}
      {mainTab === 'dm-kq' && renderCatalogTab()}
      {mainTab === 'tinh-huong' && renderScenariosTab()}
      {mainTab === 'du-no' && renderLoansTab()}
      {mainTab === 'cong-thuc' && renderFormulaTab()}
      {mainTab === 'cai-dat' && renderSettingsTab()}

      {/* Shared Unified VBSE Import Modal */}
      <ClientImportModal
        isOpen={importOpen}
        existingClients={clients}
        existingMarginAccounts={localAccounts}
        marginSettings={localSettings}
        onClose={() => setImportOpen(false)}
        onConfirmImport={onImportPlan}
      />
    </div>
  );
};
