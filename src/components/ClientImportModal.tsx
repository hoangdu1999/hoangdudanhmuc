import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ClientImportPlan,
  ClientPortfolio,
} from '../domain/types';
import {
  MarginGlobalSettings,
  MarginSubAccount,
} from '../domain/marginEngine';
import {
  computeClientImportPlan,
  formatCashMillion,
  formatPercentVi,
  formatPhoneVi,
  formatVndFull,
  formatVndReadable,
  ImportSourceInput,
  ODD_LOT_THRESHOLD,
  parseAndMergeImportSources,
  parsePastedTextToMatrix,
  splitMultiTablePastedText,
  summarizeClientMarginLoans,
} from '../domain/clientPortfolio';

interface ClientImportModalProps {
  isOpen: boolean;
  existingClients: ClientPortfolio[];
  existingMarginAccounts?: MarginSubAccount[];
  marginSettings?: MarginGlobalSettings;
  onClose: () => void;
  onConfirmImport: (plan: ClientImportPlan) => Promise<void>;
}

type InputTab = 'file' | 'paste';

const SAMPLE_PASTE_PLACEHOLDER = `Dán trực tiếp bảng Excel hoặc CSV từ hệ thống VBSE (hỗ trợ dán nối tiếp nhiều báo cáo cùng lúc):
1) Danh sách khách hàng (3128): Chọn, Tài khoản, Tên KH, Giới tính, Ngày sinh, Di động, Email, Địa chỉ, Nhóm phí GD, Ngày mở, Trạng thái...
2) Danh mục chứng khoán (3153): Ngày GD, Tiểu khoản, Họ tên, Loại CK, Mã CK, Đầu ngày, PS tăng, PS giảm, Số dư hiện tại...
3) Trạng thái TK Margin (4209): Chọn, Tiểu khoản, Họ tên, Tổng tài sản Margin, Tài sản thực Margin, Tiền mặt, Tổng nợ + lãi, TL hiện tại, Mức cảnh báo...
4) Chi tiết món vay Margin (4206): Sel, Ngày GD, Số TT, Ngày vay, Ngày hết hạn, Tiểu khoản, Họ tên, Tổng nợ, Còn nợ, Lãi đến ngày hiện tại, Số ngày còn lại...
5) Danh mục ký quỹ & Room (tùy chọn): Mã CK, Tỷ lệ ký quỹ, Tỷ lệ cho vay, Giá chặn, Giá định giá, Room còn lại...`;

const VBSE_CHECKLIST_ITEMS = [
  {
    key: 'customerProfile' as const,
    shortTitle: '1. Hồ sơ KH (3128)',
    desc: 'Tên, SĐT/Zalo, Email, NVCS, Số HĐ, VIP',
  },
  {
    key: 'stockHoldings' as const,
    shortTitle: '2. Danh mục CK (3153)',
    desc: 'Gộp .01/.10/.20 cho KH · Tách .10 cho Ký quỹ',
  },
  {
    key: 'marginStatus' as const,
    shortTitle: '3. Tài sản Margin (4209)',
    desc: 'Tiền mặt, Tiền chờ về, TL hiện tại, Call Margin',
  },
  {
    key: 'marginLoans' as const,
    shortTitle: '4. Công nợ Margin (4206)',
    desc: 'Món vay, Ngày đáo hạn, Lãi lũy kế, Gia hạn',
  },
  {
    key: 'marginCatalog' as const,
    shortTitle: '5. Danh mục KQ / Room',
    desc: 'Tùy chọn: Tỷ lệ KQ, Giá chặn, Room cho vay',
  },
];

function parseHtmlTableToMatrix(htmlText: string): unknown[][] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  let bestRows: string[][] = [];
  for (const tbl of tables) {
    const rows = Array.from(tbl.querySelectorAll('tr'))
      .map((tr) =>
        Array.from(tr.querySelectorAll('th,td')).map((cell) =>
          (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
        )
      )
      .filter((r) => r.some((c) => c.length > 0));
    if (rows.length > bestRows.length) {
      bestRows = rows;
    }
  }
  return bestRows;
}

export const ClientImportModal: React.FC<ClientImportModalProps> = ({
  isOpen,
  existingClients,
  existingMarginAccounts = [],
  marginSettings,
  onClose,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inputTab, setInputTab] = useState<InputTab>('file');
  const [queuedSources, setQueuedSources] = useState<ImportSourceInput[]>([]);
  const [pastedText, setPastedText] = useState('');

  // Smart filtering defaults ("các thông tin cần thiết thôi ko phải all")
  const [skipClosedOrRejected, setSkipClosedOrRejected] = useState(true);
  const [onlyActiveOrFunded, setOnlyActiveOrFunded] = useState(true);
  const [skipOddLots, setSkipOddLots] = useState(false);
  const [removeMissingAccounts, setRemoveMissingAccounts] = useState(false);

  const [previewSearch, setPreviewSearch] = useState('');
  const [showTips, setShowTips] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [saving, setSaving] = useState(false);

  // Build live pasted sources when user types/pastes in the Paste tab (before/without clicking "Gộp vào danh sách")
  const livePasteSources = useMemo<ImportSourceInput[]>(() => {
    const trimmed = pastedText.trim();
    if (!trimmed) return [];
    const blocks = splitMultiTablePastedText(trimmed);
    return blocks
      .map((block, idx) => ({
        id: `live-paste-${idx}`,
        name:
          blocks.length > 1
            ? `Bảng dán #${idx + 1}`
            : 'Dữ liệu dán từ clipboard',
        matrix: parsePastedTextToMatrix(block),
      }))
      .filter((s) => s.matrix.length > 0);
  }, [pastedText]);

  const effectiveSources = useMemo<ImportSourceInput[]>(() => {
    return [...queuedSources, ...livePasteSources];
  }, [queuedSources, livePasteSources]);

  const mergedParse = useMemo(() => {
    if (effectiveSources.length === 0) return null;
    return parseAndMergeImportSources(effectiveSources);
  }, [effectiveSources]);

  const parsedRows = mergedParse?.rows ?? [];
  const warnings = mergedParse?.warnings ?? [];
  const detectedGroups = mergedParse?.detectedGroups ?? {
    profile: false,
    holdings: false,
    marginLoans: false,
  };
  const oddLotCount = mergedParse?.oddLotCount ?? 0;
  const sourceBadges = mergedParse?.sourceBadges ?? [];
  const vbseChecklist = mergedParse?.vbseChecklist ?? {
    customerProfile: false,
    stockHoldings: false,
    marginStatus: false,
    marginLoans: false,
    marginCatalog: false,
  };
  const marginPatches = mergedParse?.marginSubAccountPatches ?? [];
  const marginCatalogItems = mergedParse?.marginCatalogItems ?? [];

  const importPlan = useMemo<ClientImportPlan | null>(() => {
    if (
      parsedRows.length === 0 &&
      marginPatches.length === 0 &&
      marginCatalogItems.length === 0
    ) {
      return null;
    }
    return computeClientImportPlan(parsedRows, existingClients, {
      skipOddLots,
      removeMissingAccounts,
      skipClosedOrRejected,
      onlyActiveOrFunded,
      nowIso: new Date().toISOString(),
      existingMarginAccounts,
      incomingMarginPatches: marginPatches,
      incomingMarginCatalog: marginCatalogItems,
      marginSettings,
    });
  }, [
    parsedRows,
    existingClients,
    existingMarginAccounts,
    marginPatches,
    marginCatalogItems,
    marginSettings,
    skipOddLots,
    removeMissingAccounts,
    skipClosedOrRejected,
    onlyActiveOrFunded,
  ]);

  const marginPreviewTotals = useMemo(() => {
    if (!importPlan) {
      return {
        hasAny: detectedGroups.marginLoans,
        totalDebt: 0,
        accountsWithDebt: 0,
        urgentCount: 0,
      };
    }
    let totalDebt = 0;
    let accountsWithDebt = 0;
    let urgentCount = 0;
    for (const item of importPlan.items) {
      const s = summarizeClientMarginLoans(item.record);
      if (s.loanCount > 0 && s.totalCurrentDebt > 0) {
        accountsWithDebt++;
        totalDebt += s.totalCurrentDebt;
      }
      if (
        item.record.supportStatus === 'NEEDS_SUPPORT' ||
        s.hasOverdue ||
        s.hasMaturingSoon ||
        (s.lowestMarginRatio !== null && s.lowestMarginRatio <= 40)
      ) {
        urgentCount++;
      }
    }
    return {
      hasAny: detectedGroups.marginLoans || accountsWithDebt > 0,
      totalDebt,
      accountsWithDebt,
      urgentCount,
    };
  }, [detectedGroups.marginLoans, importPlan]);

  const filteredPreviewItems = useMemo(() => {
    if (!importPlan) return [];
    const q = previewSearch.trim().toLowerCase();
    if (!q) return importPlan.items;
    return importPlan.items.filter((item) => {
      const r = item.record;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.accountNumber.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        (r.accountStatus ?? '').toLowerCase().includes(q) ||
        r.holdingTickers.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [importPlan, previewSearch]);

  if (!isOpen) return null;

  const hasAnyMarginPreview = marginPreviewTotals.hasAny;

  const resetAll = () => {
    setQueuedSources([]);
    setPastedText('');
    setPreviewSearch('');
    setParseError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const readSingleFileToSources = async (file: File): Promise<ImportSourceInput[]> => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
      const text = await file.text();
      const blocks = splitMultiTablePastedText(text);
      return blocks.map((block, idx) => ({
        id: `file-${file.name}-${idx}`,
        name: blocks.length > 1 ? `${file.name} (#${idx + 1})` : file.name,
        matrix: parsePastedTextToMatrix(block),
      }));
    }

    const buffer = await file.arrayBuffer();
    const headBytes = new Uint8Array(buffer.slice(0, 256));
    const headStr = new TextDecoder('utf-8', { fatal: false }).decode(headBytes).trimStart();
    if (/^(<!doctype|<html|<table|<\?xml.*<table)/i.test(headStr) || headStr.startsWith('<table')) {
      const fullHtml = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buffer));
      const htmlMatrix = parseHtmlTableToMatrix(fullHtml);
      if (htmlMatrix.length >= 2) {
        return [
          {
            id: `file-${file.name}-html`,
            name: file.name,
            matrix: htmlMatrix,
          },
        ];
      }
    }

    const workbook = XLSX.read(buffer, { type: 'array' });
    if (workbook.SheetNames.length === 0) {
      throw new Error(`File "${file.name}" không có sheet dữ liệu nào.`);
    }

    const results: ImportSourceInput[] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        raw: false,
      });
      const nonEmptyRows = matrix.filter(
        (r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim().length > 0)
      );
      if (nonEmptyRows.length >= 2) {
        const displayLabel =
          workbook.SheetNames.length > 1 ? `${file.name} (${sheetName})` : file.name;
        results.push({
          id: `file-${file.name}-${sheetName}`,
          name: displayLabel,
          matrix: nonEmptyRows,
        });
      }
    }

    if (results.length === 0) {
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
        header: 1,
        defval: '',
        raw: false,
      });
      results.push({
        id: `file-${file.name}-0`,
        name: file.name,
        matrix,
      });
    }

    return results;
  };

  const handleFilesSelected = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    setParseError(null);
    setLoadingFiles(true);

    try {
      const files = Array.from(fileList);
      const newlyLoaded: ImportSourceInput[] = [];
      for (const file of files) {
        const extracted = await readSingleFileToSources(file);
        newlyLoaded.push(...extracted);
      }

      setQueuedSources((prev) => {
        const incomingIds = new Set(newlyLoaded.map((s) => s.id));
        const kept = prev.filter((s) => !incomingIds.has(s.id));
        const combined = [...kept, ...newlyLoaded];
        const check = parseAndMergeImportSources(combined);
        if (
          check.rows.length === 0 &&
          (check.marginCatalogItems?.length ?? 0) === 0
        ) {
          setParseError(
            'Không đọc được tài khoản khách hàng hoặc mã Danh mục Ký quỹ hợp lệ từ file vừa chọn.'
          );
        }
        return combined;
      });
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Không thể đọc file: ${err.message}`
          : 'Không thể đọc file Excel/CSV. Vui lòng kiểm tra định dạng.'
      );
    } finally {
      setLoadingFiles(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCommitPasteToQueue = () => {
    if (livePasteSources.length === 0) return;
    const stamp = Date.now();
    const committed = livePasteSources.map((s, idx) => ({
      ...s,
      id: `pasted-${stamp}-${idx}`,
      name: `Bảng dán #${queuedSources.length + idx + 1}`,
    }));
    setQueuedSources((prev) => [...prev, ...committed]);
    setPastedText('');
  };

  const handleRemoveSource = (id: string) => {
    if (id.startsWith('live-paste-')) {
      setPastedText('');
      return;
    }
    setQueuedSources((prev) => prev.filter((s) => s.id !== id));
  };

  const handleDownloadTemplate = (variant: 'compact' | 'full') => {
    const data =
      variant === 'compact'
        ? [
            ['Họ tên', 'Số tài khoản', 'Số lượng cổ phiếu đang nắm'],
            ['Nguyễn Văn Minh', '007C000101', 'DGC: 1000; FPT: 2500; MSN: 1000'],
            ['Trần Thu Hà', '007C000202', 'ACB: 5000; STB: 3000'],
          ]
        : [
            [
              'Tài khoản',
              'Tên KH',
              'Giới tính',
              'Ngày sinh',
              'Di động',
              'Email',
              'Địa chỉ',
              'Ngày mở',
              'Trạng thái',
              'Cổ phiếu đang nắm',
              'Loại hình vay',
              'Ngày giải ngân',
              'Ngày đến hạn',
              'Dư nợ gốc',
              'Dư nợ hiện tại',
              'Số ngày còn lại',
              'Lãi đến hạn hiện tại',
              'Lãi đến hạn dự kiến',
              'Tỷ lệ hiện tại',
              'Số lần gia hạn',
            ],
            [
              '007C000101',
              'Nguyễn Văn Minh',
              'Nam',
              '15/08/1988',
              '0909123456',
              'minh@example.com',
              'Quận 1, TP.HCM',
              '12/03/2024',
              'Đang hoạt động',
              'DGC: 1000 @ 95.5; FPT: 2500',
              'Giải ngân mua #1001',
              '01/09/2026',
              '30/11/2026',
              500000000,
              450000000,
              5,
              8500000,
              11200000,
              '52.5%',
              1,
            ],
          ];

    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] =
      variant === 'compact'
        ? [{ wch: 24 }, { wch: 16 }, { wch: 48 }]
        : Array.from({ length: 20 }, (_, i) => ({ wch: i === 9 ? 36 : 16 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'KhachHang');
    XLSX.writeFile(
      wb,
      variant === 'compact'
        ? 'mau-import-khach-hang-3-cot.xlsx'
        : 'mau-import-khach-hang-day-du-margin.xlsx'
    );
  };

  const handleConfirm = async () => {
    if (!importPlan) return;
    setSaving(true);
    setParseError(null);
    try {
      await onConfirmImport(importPlan);
      resetAll();
      onClose();
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Lỗi khi lưu danh sách khách hàng lên Firestore.'
      );
    } finally {
      setSaving(false);
    }
  };

  const marginSyncCount =
    (importPlan?.marginSubAccountsToUpsert?.length ?? 0) +
    ((importPlan?.marginCatalogToMerge?.length ?? 0) > 0 ? 1 : 0);

  const actionableChanges = importPlan
    ? importPlan.toCreate.length +
      importPlan.toUpdate.length +
      importPlan.toDeleteIds.length +
      marginSyncCount
    : 0;

  return (
    <div
      className="apple-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-clients-title"
    >
      <div className="apple-sheet-panel pb-safe flex max-h-[93dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-[26px] sm:rounded-[26px]">
        <div className="mx-auto mt-2.5 h-1.5 w-9 rounded-full bg-white/20 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <div>
            <h2
              id="import-clients-title"
              className="font-display text-lg font-bold text-[#F5F5F7] sm:text-xl"
            >
              Import đồng bộ VBSE (Danh mục KH &amp; Quản lý Ký quỹ)
            </h2>
            <p className="mt-1 text-xs text-[#A1A1A6]">
              Kéo thả cùng lúc 1–5 file Excel/CSV gốc từ VBSE. Một lần import tự động cập nhật cả <strong className="text-[#F5F5F7]">Danh mục khách hàng</strong> (<code className="font-mono-num text-[#409CFF]">007Cxxxxxx</code>) lẫn <strong className="text-[#30D158]">Quản lý Ký quỹ</strong> (tách riêng tiểu khoản <code className="font-mono-num text-[#30D158]">.10</code>).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại import"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.1] text-[#A1A1A6] transition-colors hover:bg-white/[0.18] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="fin-scrollbar flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {/* 5-Report VBSE Status Checklist */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {VBSE_CHECKLIST_ITEMS.map((item) => {
              const active = Boolean(vbseChecklist[item.key]);
              return (
                <div
                  key={item.key}
                  className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 transition-colors ${
                    active
                      ? 'border-[#30D158]/40 bg-[#30D158]/12'
                      : 'border-white/[0.08] bg-[#1C1C1E]/80'
                  }`}
                >
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      active ? 'text-[#30D158]' : 'text-[#636366]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-bold ${
                        active ? 'text-[#30D158]' : 'text-[#F5F5F7]'
                      }`}
                    >
                      {item.shortTitle}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#8E8E93]">
                      {item.desc}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Input method switcher + Template downloads */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="apple-segmented inline-flex rounded-xl">
              <button
                type="button"
                onClick={() => setInputTab('file')}
                className={`inline-flex min-h-[36px] items-center gap-2 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  inputTab === 'file'
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                }`}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Chọn / Kéo thả nhiều file (.xlsx, .csv)
              </button>
              <button
                type="button"
                onClick={() => setInputTab('paste')}
                className={`inline-flex min-h-[36px] items-center gap-2 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  inputTab === 'paste'
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                }`}
              >
                <ClipboardPaste className="h-4 w-4" />
                Dán nhanh CSV / Excel (Ctrl+V)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('compact')}
                className="apple-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Mẫu 3 cột
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('full')}
                className="apple-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Mẫu 20 cột
              </button>
              <button
                type="button"
                onClick={() => setShowTips((v) => !v)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-[#409CFF] hover:bg-[#0A84FF]/14 whitespace-nowrap"
              >
                <Info className="h-3.5 w-3.5" />
                {showTips ? 'Ẩn quy tắc gộp' : 'Quy tắc lọc & ghép 4 file'}
              </button>
            </div>
          </div>

          {showTips && (
            <div className="rounded-2xl border border-[#0A84FF]/30 bg-[#0A84FF]/10 p-4 text-xs leading-relaxed text-[#A1A1A6] space-y-1.5">
              <div className="font-bold text-[#409CFF]">
                Quy tắc tự động rút gọn thông tin thiết yếu từ 4 file VBSE:
              </div>
              <ul className="list-disc space-y-1 pl-4">
                <li>
                  <strong className="text-[#F5F5F7]">Gộp tiểu khoản về tài khoản gốc:</strong>{' '}
                  Mọi tiểu khoản <code className="font-mono-num text-[#409CFF]">.01</code>,{' '}
                  <code className="font-mono-num text-[#409CFF]">.10</code>,{' '}
                  <code className="font-mono-num text-[#409CFF]">.20</code> đều tự khớp về{' '}
                  <code className="font-mono-num text-[#409CFF]">007Cxxxxxx</code> và cộng dồn số dư cổ phiếu trùng mã.
                </li>
                <li>
                  <strong className="text-[#F5F5F7]">Làm sạch dữ liệu thô:</strong> Tự bỏ ngày sinh giả{' '}
                  <code className="font-mono-num">9999/12/31</code>, email mặc định{' '}
                  <code className="font-mono-num">khongcoemail@vbse.vn</code>, khôi phục số <code className="font-mono-num">0</code> đầu SĐT, lấy đúng cột <strong className="text-[#F5F5F7]">Số dư hiện tại &gt; 0</strong> (gồm cả Chứng quyền &amp; Trái phiếu).
                </li>
                <li>
                  <strong className="text-[#F5F5F7]">Cảnh báo rủi ro Margin tức thì:</strong> Tự quy đổi <strong className="text-[#F5F5F7]">Tiền mặt</strong> sang triệu đồng, đổi <strong className="text-[#F5F5F7]">TL hiện tại</strong> sang <code className="font-mono-num">%</code> (hỗ trợ cả tỷ lệ âm), gắn nhãn <strong className="text-[#FF453A]">Cần hỗ trợ</strong> cho tài khoản bị <strong className="text-[#FF453A]">Call Margin Mức 1/2</strong> hoặc món vay <strong className="text-[#FF9F0A]">quá hạn / còn &le; 7 ngày</strong>.
                </li>
              </ul>
            </div>
          )}

          {/* Input Zone */}
          {inputTab === 'file' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFilesSelected(e.dataTransfer.files);
              }}
              className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-white/[0.16] bg-[#2C2C2E]/55 px-5 py-6 text-center transition-colors hover:border-[#0A84FF]/60 hover:bg-[#0A84FF]/10"
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".xlsx,.xls,.csv,.tsv,.txt"
                onChange={(e) => void handleFilesSelected(e.target.files)}
                className="hidden"
              />
              <div className="fin-icon-well mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl text-[#0A84FF]">
                {loadingFiles ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Upload className="h-5 w-5" />
                )}
              </div>
              <p className="text-sm font-semibold text-[#F5F5F7]">
                {queuedSources.length > 0
                  ? `Đã nạp ${queuedSources.length} nguồn báo cáo — Kéo thả thêm file khác để ghép tiếp`
                  : 'Kéo thả cùng lúc 4 file báo cáo VBSE (.xlsx, .xls, .csv) vào đây'}
              </p>
              <p className="mt-1 text-xs text-[#8E8E93]">
                Bạn có thể bôi chọn nhiều file một lượt hoặc kéo từng file vừa tải xuống từ trình duyệt · Xử lý 100% cục bộ
              </p>
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loadingFiles}
                  className="apple-btn-primary inline-flex min-h-[38px] items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold"
                >
                  {queuedSources.length > 0 ? (
                    <>
                      <Plus className="h-4 w-4" />
                      Thêm file báo cáo khác
                    </>
                  ) : (
                    <>
                      <FileSpreadsheet className="h-4 w-4" />
                      Chọn 1 hoặc nhiều file từ máy tính
                    </>
                  )}
                </button>
                {effectiveSources.length > 0 && (
                  <button
                    type="button"
                    onClick={resetAll}
                    className="apple-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-[#FF6961]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa danh sách đã nạp
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="paste-client-table"
                  className="block text-xs font-semibold text-[#A1A1A6]"
                >
                  Dán bảng Excel / CSV từ VBSE (hỗ trợ dán gộp nhiều báo cáo liên tiếp, kết hợp chung với các file đã tải ở tab bên cạnh):
                </label>
                {livePasteSources.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCommitPasteToQueue}
                    className="apple-btn-tinted inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Lưu bảng này để dán thêm báo cáo tiếp theo
                  </button>
                )}
              </div>
              <textarea
                id="paste-client-table"
                rows={6}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={SAMPLE_PASTE_PLACEHOLDER}
                className="apple-input font-mono-num w-full rounded-2xl p-3.5 text-xs leading-relaxed"
              />
            </div>
          )}

          {/* Loaded Sources Pills */}
          {sourceBadges.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#1C1C1E]/85 px-3.5 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                Nguồn đang ghép ({sourceBadges.length}):
              </span>
              {sourceBadges.map((b) => (
                <span
                  key={b.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#0A84FF]/35 bg-[#0A84FF]/14 px-3 py-1 text-xs text-[#F5F5F7]"
                >
                  <strong className="font-semibold text-[#409CFF]">{b.kindLabel}</strong>
                  <span className="max-w-[170px] truncate text-[#A1A1A6]" title={b.name}>
                    · {b.name}
                  </span>
                  <span className="font-mono-num text-[11px] text-[#30D158]">
                    ({b.accountCount} TK)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveSource(b.id)}
                    aria-label={`Gỡ nguồn ${b.name}`}
                    className="ml-0.5 rounded-full p-0.5 text-[#A1A1A6] hover:bg-white/[0.15] hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {parseError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#FF453A]/35 bg-[#FF453A]/14 px-4 py-3 text-xs font-medium text-[#FF6961]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Import options & Diff Preview */}
          {importPlan && (
            <div className="space-y-4 border-t border-white/[0.08] pt-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="apple-well rounded-2xl px-3.5 py-2.5">
                  <div className="text-xs text-[#A1A1A6]">Khách hàng sau lọc</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#F5F5F7]">
                    {importPlan.items.length}
                    {importPlan.items.length < parsedRows.length && (
                      <span className="ml-1.5 text-xs font-normal text-[#8E8E93]">
                        / {parsedRows.length}
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#30D158]/30 bg-[#30D158]/14 px-3.5 py-2.5">
                  <div className="text-xs text-[#30D158]">Khách hàng mới</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#30D158]">
                    +{importPlan.toCreate.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#0A84FF]/30 bg-[#0A84FF]/14 px-3.5 py-2.5">
                  <div className="text-xs text-[#409CFF]">Cập nhật dữ liệu</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#409CFF]">
                    {importPlan.toUpdate.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/12 px-3.5 py-2.5">
                  <div className="text-xs text-[#FF9F0A]">Cần chú ý / Đáo hạn</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#FF9F0A]">
                    {marginPreviewTotals.urgentCount}
                  </div>
                </div>
                <div className="apple-well col-span-2 rounded-2xl px-3.5 py-2.5 sm:col-span-1">
                  <div className="text-xs text-[#A1A1A6]">Không đổi</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#8E8E93]">
                    {importPlan.unchangedCount}
                  </div>
                </div>
              </div>

              {((importPlan.marginSubAccountsToUpsert?.length ?? 0) > 0 ||
                (importPlan.marginCatalogToMerge?.length ?? 0) > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#30D158]/30 bg-[#30D158]/10 px-4 py-2.5 text-xs">
                  <span className="text-[#F5F5F7]">
                    Đồng bộ tự động sang <strong className="text-[#30D158]">Quản lý Ký quỹ</strong> (chỉ lấy tiểu khoản Margin <code className="font-mono-num text-[#30D158]">.10</code>, tách biệt hoàn toàn khỏi <code className="font-mono-num">.01</code>):
                  </span>
                  <span className="font-mono-num font-bold text-[#30D158]">
                    {(importPlan.marginSubAccountsToUpsert?.length ?? 0) > 0
                      ? `${importPlan.marginSubAccountsToUpsert?.length} tiểu khoản KQ`
                      : ''}
                    {(importPlan.marginSubAccountsToUpsert?.length ?? 0) > 0 &&
                    (importPlan.marginCatalogToMerge?.length ?? 0) > 0
                      ? ' · '
                      : ''}
                    {(importPlan.marginCatalogToMerge?.length ?? 0) > 0
                      ? `${importPlan.marginCatalogToMerge?.length} mã Danh mục KQ / Room`
                      : ''}
                  </span>
                </div>
              )}

              {/* 4 Smart Filter Checkboxes */}
              <div className="apple-well grid gap-3 rounded-2xl p-3.5 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#A1A1A6]">
                  <input
                    type="checkbox"
                    checked={skipClosedOrRejected}
                    onChange={(e) => setSkipClosedOrRejected(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#1C1C1E] text-[#0A84FF] accent-[#0A84FF]"
                  />
                  <span>
                    <strong className="block text-[#F5F5F7]">
                      Bỏ qua TK Đã đóng / Từ chối VSD không có tài sản
                      {(importPlan.skippedClosedCount ?? 0) > 0
                        ? ` (đã lọc ${importPlan.skippedClosedCount} TK)`
                        : ''}
                    </strong>
                    Giữ danh sách gọn sạch, loại bỏ tài khoản đã đóng hoặc lỗi mở mới.
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#A1A1A6]">
                  <input
                    type="checkbox"
                    checked={onlyActiveOrFunded}
                    onChange={(e) => setOnlyActiveOrFunded(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#1C1C1E] text-[#0A84FF] accent-[#0A84FF]"
                  />
                  <span>
                    <strong className="block text-[#F5F5F7]">
                      Chỉ lấy KH đang hoạt động hoặc có tài sản (CP / Margin / Tiền)
                      {(importPlan.skippedEmptyCount ?? 0) > 0
                        ? ` (đã lọc ${importPlan.skippedEmptyCount} TK ngủ đông rỗng)`
                        : ''}
                    </strong>
                    Bật mục này nếu bạn muốn ẩn luôn các tài khoản Ngủ đông 0 cổ phiếu, 0 nợ, 0 tiền.
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#A1A1A6]">
                  <input
                    type="checkbox"
                    checked={skipOddLots}
                    onChange={(e) => setSkipOddLots(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#1C1C1E] text-[#0A84FF] accent-[#0A84FF]"
                  />
                  <span>
                    <strong className="block text-[#F5F5F7]">
                      Bỏ qua cổ phiếu lô lẻ (&lt; {ODD_LOT_THRESHOLD} cp)
                      {oddLotCount > 0 ? ` (${oddLotCount} vị thế lẻ)` : ''}
                    </strong>
                    Chỉ lưu các mã nắm từ 100 cổ phiếu trở lên để danh mục tập trung hơn.
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#A1A1A6]">
                  <input
                    type="checkbox"
                    checked={removeMissingAccounts}
                    onChange={(e) => setRemoveMissingAccounts(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#1C1C1E] text-[#FF453A] accent-[#FF453A]"
                  />
                  <span>
                    <strong className="block text-[#F5F5F7]">
                      Xóa tài khoản cũ không nằm trong đợt import này ({importPlan.toDeleteIds.length})
                    </strong>
                    Mặc định tắt để an toàn khi bạn chỉ import bổ sung từng báo cáo lẻ.
                  </span>
                </label>
              </div>

              {warnings.length > 0 && (
                <div className="rounded-2xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/12 p-3 text-xs text-[#FFD60A] space-y-1">
                  <div className="font-semibold">
                    Lưu ý đọc dữ liệu ({warnings.length} dòng):
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 max-h-20 overflow-y-auto text-[#F5F5F7]/90">
                    {warnings.slice(0, 8).map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                    {warnings.length > 8 && (
                      <li>... và {warnings.length - 8} dòng khác.</li>
                    )}
                  </ul>
                </div>
              )}

              {/* Preview Table Header + Quick Search */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#A1A1A6]">
                  Xem trước thông tin thiết yếu sau khi ghép ({filteredPreviewItems.length} khách hàng):
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder="Tìm tên KH, 007C..., mã CK, Call Margin..."
                    className="apple-input w-full rounded-full py-1.5 pr-3 pl-8 text-xs"
                  />
                </div>
              </div>

              {/* Preview Table */}
              <div className="overflow-hidden rounded-2xl border border-white/[0.08]">
                <div className="fin-scrollbar max-h-72 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[#2C2C2E] text-[#A1A1A6]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Thao tác</th>
                        <th className="px-3.5 py-2.5 font-semibold">Khách hàng &amp; Liên hệ</th>
                        <th className="px-3.5 py-2.5 font-semibold">Tài khoản gốc</th>
                        <th className="px-3.5 py-2.5 font-semibold">Danh mục đang nắm</th>
                        {hasAnyMarginPreview && (
                          <th className="px-3.5 py-2.5 text-right font-semibold">
                            Dư nợ &amp; Tỷ lệ Margin
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] bg-[#161618]">
                      {filteredPreviewItems.slice(0, 80).map((item) => {
                        const r = item.record;
                        const marginSummary = summarizeClientMarginLoans(r);
                        const isCallAlert = (r.accountStatus ?? '').includes('Call Margin');
                        const isLowRatio =
                          marginSummary.lowestMarginRatio !== null &&
                          marginSummary.lowestMarginRatio <= 40;
                        const contactLine = [
                          formatPhoneVi(r.phone),
                          r.email,
                          r.birthDate ? `NS ${r.birthDate}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <tr key={r.id} className="hover:bg-white/[0.04]">
                            <td className="px-3.5 py-2.5 font-semibold whitespace-nowrap align-top">
                              <div>
                                {item.action === 'CREATE' ? (
                                  <span className="text-[#30D158]">Mới</span>
                                ) : item.action === 'UPDATE' ? (
                                  <span className="text-[#409CFF]">Cập nhật</span>
                                ) : (
                                  <span className="text-[#8E8E93]">Giữ nguyên</span>
                                )}
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {r.tier === 'VIP' && (
                                  <span className="rounded-full bg-[#FF9F0A]/18 px-2 py-0.5 text-[10px] font-bold text-[#FF9F0A]">
                                    VIP
                                  </span>
                                )}
                                {r.supportStatus === 'NEEDS_SUPPORT' && (
                                  <span className="rounded-full bg-[#FF453A]/18 px-2 py-0.5 text-[10px] font-bold text-[#FF6961]">
                                    Cần hỗ trợ
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="px-3.5 py-2.5 align-top">
                              <div className="font-semibold text-[#F5F5F7]">
                                {r.fullName}
                                {r.gender ? (
                                  <span className="ml-1.5 font-normal text-[#8E8E93]">
                                    ({r.gender})
                                  </span>
                                ) : null}
                              </div>
                              {contactLine && (
                                <div className="font-mono-num mt-0.5 max-w-[280px] truncate text-[11px] text-[#A1A1A6]">
                                  {contactLine}
                                </div>
                              )}
                              {r.accountStatus && (
                                <div
                                  className={`mt-0.5 text-[11px] ${
                                    isCallAlert
                                      ? 'font-bold text-[#FF453A]'
                                      : 'text-[#8E8E93]'
                                  }`}
                                >
                                  {r.accountStatus}
                                </div>
                              )}
                            </td>

                            <td className="font-mono-num px-3.5 py-2.5 whitespace-nowrap align-top">
                              <div className="font-semibold text-[#F5F5F7]">
                                {r.accountNumber}
                              </div>
                              {r.cashBalanceMillion > 0 && (
                                <div className="mt-0.5 text-[11px] text-[#30D158]">
                                  Tiền: {formatCashMillion(r.cashBalanceMillion)}
                                </div>
                              )}
                              {r.openedDate && (
                                <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                                  Mở: {r.openedDate}
                                </div>
                              )}
                            </td>

                            <td className="px-3.5 py-2.5 text-[#F5F5F7] align-top">
                              {r.holdings.length === 0 ? (
                                <span className="text-[#8E8E93]">—</span>
                              ) : (
                                <div className="font-mono-num max-w-[320px] leading-relaxed">
                                  {r.holdings
                                    .slice(0, 8)
                                    .map(
                                      (h) =>
                                        `${h.ticker}: ${h.quantity.toLocaleString('vi-VN')}`
                                    )
                                    .join('; ')}
                                  {r.holdings.length > 8 && (
                                    <span className="text-[#8E8E93]">
                                      {' '}
                                      (+{r.holdings.length - 8} mã)
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            {hasAnyMarginPreview && (
                              <td className="px-3.5 py-2.5 text-right whitespace-nowrap align-top">
                                {marginSummary.totalCurrentDebt > 0 ? (
                                  <div>
                                    <div className="font-mono-num font-bold text-[#409CFF]">
                                      {formatVndReadable(marginSummary.totalCurrentDebt)}
                                    </div>
                                    <div className="font-mono-num mt-0.5 text-[11px] text-[#8E8E93]">
                                      {marginSummary.loanCount} món · Lãi{' '}
                                      {formatVndReadable(
                                        marginSummary.totalCurrentInterest
                                      )}
                                    </div>
                                    <div
                                      className={`font-mono-num mt-0.5 text-[11px] ${
                                        marginSummary.hasOverdue || isLowRatio
                                          ? 'font-bold text-[#FF453A]'
                                          : marginSummary.hasMaturingSoon
                                            ? 'font-semibold text-[#FF9F0A]'
                                            : 'text-[#8E8E93]'
                                      }`}
                                    >
                                      {marginSummary.minDaysRemaining !== null
                                        ? marginSummary.minDaysRemaining < 0
                                          ? `Quá hạn ${Math.abs(marginSummary.minDaysRemaining)} ngày`
                                          : `Còn ${marginSummary.minDaysRemaining} ngày`
                                        : 'Dư nợ T+'}
                                      {marginSummary.lowestMarginRatio !== null
                                        ? ` · TL ${formatPercentVi(marginSummary.lowestMarginRatio)}`
                                        : ''}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-[#8E8E93]">—</span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {filteredPreviewItems.length > 80 && (
                  <div className="border-t border-white/[0.08] bg-[#2C2C2E] px-3.5 py-2 text-xs text-[#A1A1A6]">
                    Đang hiển thị 80 / {filteredPreviewItems.length} khách hàng (có thể dùng ô Tìm kiếm phía trên để tra bất kỳ TK nào). Toàn bộ {importPlan.items.length} khách hàng sẽ được đồng bộ khi xác nhận.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#161618] px-5 py-3.5 sm:px-6">
          <div className="text-xs text-[#A1A1A6]">
            {importPlan ? (
              <span className="inline-flex items-center gap-1.5 text-[#F5F5F7]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#30D158]" />
                Ghép an toàn: tự giữ nguyên ghi chú chăm sóc cũ và dữ liệu từ các báo cáo chưa chọn hôm nay.
              </span>
            ) : (
              'Mẹo: Bôi chọn cả 4 file Excel/CSV của VBSE rồi kéo thả một lần vào khung trên.'
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="apple-btn-secondary min-h-[40px] rounded-full px-5 py-2 text-xs font-semibold"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!importPlan || actionableChanges === 0 || saving}
              className="apple-btn-primary inline-flex min-h-[40px] items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang đồng bộ Firestore...
                </>
              ) : (
                <>Xác nhận lưu ({actionableChanges} thay đổi)</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
