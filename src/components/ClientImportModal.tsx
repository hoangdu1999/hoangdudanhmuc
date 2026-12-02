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
  Upload,
  X,
} from 'lucide-react';
import {
  ClientImportPlan,
  ClientPortfolio,
  ParsedClientImportRow,
} from '../domain/types';
import {
  computeClientImportPlan,
  formatPercentVi,
  formatPhoneVi,
  formatVndFull,
  formatVndReadable,
  ODD_LOT_THRESHOLD,
  parsePastedTextToMatrix,
  parseTableMatrixToClients,
  summarizeClientMarginLoans,
} from '../domain/clientPortfolio';

interface ClientImportModalProps {
  isOpen: boolean;
  existingClients: ClientPortfolio[];
  onClose: () => void;
  onConfirmImport: (plan: ClientImportPlan) => Promise<void>;
}

type InputTab = 'file' | 'paste';

const SAMPLE_PASTE_PLACEHOLDER = `Tài khoản\tTên KH\tGiới tính\tNgày sinh\tDi động\tEmail\tĐịa chỉ\tNgày mở\tTrạng thái\tCổ phiếu đang nắm\tLoại hình vay\tNgày giải ngân\tNgày đến hạn\tDư nợ gốc\tDư nợ hiện tại\tSố ngày còn lại\tLãi đến hạn hiện tại\tLãi đến hạn dự kiến\tTỷ lệ hiện tại\tSố lần gia hạn
007C000754.01\tTrần Mai Thi\tNữ\t15/08/1988\t0909123456\tmaithi@email.vn\tQuận 1, TP.HCM\t12/03/2023\tĐang hoạt động\tDGC: 1000; IJC: 15000; MSN: 10000\tMargin T+90\t01/09/2026\t30/11/2026\t500,000,000\t450,000,000\t5\t8,500,000\t11,200,000\t52.5%\t1`;

export const ClientImportModal: React.FC<ClientImportModalProps> = ({
  isOpen,
  existingClients,
  onClose,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inputTab, setInputTab] = useState<InputTab>('file');
  const [fileName, setFileName] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedClientImportRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [detectedFormat, setDetectedFormat] = useState<'COMPACT' | 'EXTENDED' | 'LONG'>('COMPACT');
  const [detectedGroups, setDetectedGroups] = useState({
    profile: false,
    holdings: false,
    marginLoans: false,
  });
  const [oddLotCount, setOddLotCount] = useState(0);

  const [skipOddLots, setSkipOddLots] = useState(false);
  const [removeMissingAccounts, setRemoveMissingAccounts] = useState(false);
  const [showTips, setShowTips] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const importPlan = useMemo<ClientImportPlan | null>(() => {
    if (parsedRows.length === 0) return null;
    return computeClientImportPlan(parsedRows, existingClients, {
      skipOddLots,
      removeMissingAccounts,
      nowIso: new Date().toISOString(),
    });
  }, [parsedRows, existingClients, skipOddLots, removeMissingAccounts]);

  const marginPreviewTotals = useMemo(() => {
    if (!importPlan) {
      return { hasAny: detectedGroups.marginLoans, totalDebt: 0, accountsWithDebt: 0 };
    }
    let totalDebt = 0;
    let accountsWithDebt = 0;
    for (const item of importPlan.items) {
      const s = summarizeClientMarginLoans(item.record);
      if (s.loanCount > 0) {
        accountsWithDebt++;
        totalDebt += s.totalCurrentDebt;
      }
    }
    return {
      hasAny: detectedGroups.marginLoans || accountsWithDebt > 0,
      totalDebt,
      accountsWithDebt,
    };
  }, [detectedGroups.marginLoans, importPlan]);

  const hasAnyMarginPreview = marginPreviewTotals.hasAny;

  if (!isOpen) return null;

  const resetParsed = () => {
    setParsedRows([]);
    setWarnings([]);
    setDetectedGroups({ profile: false, holdings: false, marginLoans: false });
    setOddLotCount(0);
    setParseError(null);
    setFileName(null);
  };

  const applyMatrix = (matrix: unknown[][], label?: string) => {
    const res = parseTableMatrixToClients(matrix);
    setParsedRows(res.rows);
    setWarnings(res.warnings);
    setDetectedFormat(res.detectedFormat);
    setDetectedGroups(res.detectedGroups);
    setOddLotCount(res.oddLotCount);
    setParseError(
      res.rows.length === 0
        ? 'Không đọc được dòng khách hàng hợp lệ nào. Vui lòng kiểm tra lại cột Tài khoản và Tên KH.'
        : null
    );
    if (label) setFileName(label);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setParseError(null);
    try {
      const ext = file.name.toLowerCase();
      if (ext.endsWith('.csv') || ext.endsWith('.tsv') || ext.endsWith('.txt')) {
        const text = await file.text();
        const matrix = parsePastedTextToMatrix(text);
        applyMatrix(matrix, file.name);
        return;
      }

      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setParseError('File Excel không có sheet dữ liệu nào.');
        return;
      }
      const sheet = workbook.Sheets[firstSheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        raw: false,
      });
      applyMatrix(matrix, file.name);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Không thể đọc file: ${err.message}`
          : 'Không thể đọc file Excel/CSV. Vui lòng kiểm tra định dạng.'
      );
    }
  };

  const handleParsePaste = (text: string) => {
    setPastedText(text);
    if (!text.trim()) {
      resetParsed();
      return;
    }
    const matrix = parsePastedTextToMatrix(text);
    applyMatrix(matrix, 'Dữ liệu dán từ clipboard');
  };

  const handleDownloadTemplate = (variant: 'compact' | 'full') => {
    const data =
      variant === 'compact'
        ? [
            ['Họ tên', 'Số tài khoản', 'Số lượng cổ phiếu đang nắm'],
            ['Trần Mai Thi', '007C000754.01', 'DGC: 1000; IJC: 15000; MSN: 10000; SAB: 1000'],
            ['Lê Thị Thu Mai', '007C000932.01', 'HDC: 9; STB: 10'],
            ['Lê Thanh Hiền', '007C003053.01', 'VBH: 900'],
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
              '007C000754.01',
              'Trần Mai Thi',
              'Nữ',
              '15/08/1988',
              '0909123456',
              'maithi@example.com',
              'Quận 1, TP.HCM',
              '12/03/2023',
              'Đang hoạt động',
              'DGC: 1000 @ 95.5; IJC: 15000; MSN: 10000; SAB: 1000',
              'Margin T+90',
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
            [
              '007C000754.01',
              'Trần Mai Thi',
              'Nữ',
              '15/08/1988',
              '0909123456',
              'maithi@example.com',
              'Quận 1, TP.HCM',
              '12/03/2023',
              'Đang hoạt động',
              'DGC: 1000 @ 95.5; IJC: 15000; MSN: 10000; SAB: 1000',
              'Margin T+90',
              '15/10/2026',
              '15/01/2027',
              300000000,
              300000000,
              45,
              3200000,
              9100000,
              '52.5%',
              0,
            ],
            [
              '007C003053.01',
              'Lê Thanh Hiền',
              'Nam',
              '22/04/1991',
              '0912345678',
              'thanhhien@example.com',
              'Cầu Giấy, Hà Nội',
              '05/07/2024',
              'Đang hoạt động',
              'VBH: 900; OCB: 5000 @ 10.5',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
            ],
          ];

    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] =
      variant === 'compact'
        ? [{ wch: 24 }, { wch: 18 }, { wch: 52 }]
        : [
            { wch: 16 },
            { wch: 22 },
            { wch: 10 },
            { wch: 13 },
            { wch: 14 },
            { wch: 24 },
            { wch: 26 },
            { wch: 13 },
            { wch: 16 },
            { wch: 44 },
            { wch: 16 },
            { wch: 14 },
            { wch: 14 },
            { wch: 15 },
            { wch: 15 },
            { wch: 14 },
            { wch: 18 },
            { wch: 18 },
            { wch: 13 },
            { wch: 13 },
          ];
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
      resetParsed();
      setPastedText('');
      onClose();
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Lỗi khi lưu danh sách khách hàng lên Firestore.'
      );
    } finally {
      setSaving(false);
    }
  };

  const formatLabelMap = {
    COMPACT: '3 cột gộp chuẩn (Họ tên · STK · Cổ phiếu)',
    EXTENDED: 'Bảng đầy đủ (Hồ sơ KH / Cổ phiếu / Margin)',
    LONG: 'Bảng dài 1 mã/dòng (tự động gom theo STK)',
  };

  const detectedGroupLabels = [
    detectedGroups.profile ? 'Hồ sơ KH' : null,
    detectedGroups.holdings ? 'Cổ phiếu đang nắm' : null,
    detectedGroups.marginLoans ? 'Hợp đồng vay Margin' : null,
  ].filter(Boolean) as string[];

  const actionableChanges = importPlan
    ? importPlan.toCreate.length + importPlan.toUpdate.length + importPlan.toDeleteIds.length
    : 0;

  return (
    <div
      className="apple-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-clients-title"
    >
      <div className="apple-sheet-panel pb-safe flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[26px] sm:rounded-[26px]">
        <div className="mx-auto mt-2.5 h-1.5 w-9 rounded-full bg-white/20 sm:hidden" />
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <div>
            <h2
              id="import-clients-title"
              className="font-display text-lg font-bold text-[#F5F5F7] sm:text-xl"
            >
              Import khách hàng, danh mục cổ phiếu &amp; vay Margin
            </h2>
            <p className="mt-1 text-xs text-[#A1A1A6]">
              Tự nhận diện đủ 20 cột (Tài khoản, Tên KH, Giới tính, Ngày sinh, Di động, Email, Địa chỉ, Ngày mở, Trạng thái, Cổ phiếu đang nắm &amp; 10 cột Hợp đồng vay Margin) hoặc file 3 cột gọn.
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
        <div className="fin-scrollbar flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Input method switcher + Template downloads */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="apple-segmented inline-flex rounded-xl">
              <button
                type="button"
                onClick={() => setInputTab('file')}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  inputTab === 'file'
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                }`}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Tải file Excel / CSV
              </button>
              <button
                type="button"
                onClick={() => setInputTab('paste')}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  inputTab === 'paste'
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                }`}
              >
                <ClipboardPaste className="h-4 w-4" />
                Dán nhanh từ Excel (Ctrl+V)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('full')}
                className="apple-btn-tinted inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Mẫu đủ 20 cột (KH + Margin)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('compact')}
                className="apple-btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Mẫu 3 cột (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => setShowTips((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-[#409CFF] hover:bg-[#0A84FF]/14 whitespace-nowrap"
              >
                <Info className="h-3.5 w-3.5" />
                {showTips ? 'Ẩn hướng dẫn cột' : 'Danh sách cột hỗ trợ'}
              </button>
            </div>
          </div>

          {showTips && (
            <div className="rounded-2xl border border-[#0A84FF]/30 bg-[#0A84FF]/10 p-4 text-xs leading-relaxed text-[#A1A1A6] space-y-2">
              <div className="font-bold text-[#409CFF]">
                Hệ thống tự động khớp tiêu đề tiếng Việt (không phụ thuộc thứ tự cột):
              </div>
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>
                  <strong className="text-[#F5F5F7]">Thông tin khách hàng &amp; danh mục:</strong>{' '}
                  <code className="font-mono-num text-[#409CFF]">
                    Tài khoản · Tên KH · Giới tính · Ngày sinh · Di động · Email · Địa chỉ · Ngày mở · Trạng thái · Cổ phiếu đang nắm
                  </code>
                </li>
                <li>
                  <strong className="text-[#F5F5F7]">Hợp đồng vay Margin (tự gom nhiều món vay cùng 1 TK):</strong>{' '}
                  <code className="font-mono-num text-[#409CFF]">
                    Loại hình vay · Ngày giải ngân · Ngày đến hạn · Dư nợ gốc · Dư nợ hiện tại · Số ngày còn lại · Lãi đến hạn hiện tại · Lãi đến hạn dự kiến · Tỷ lệ hiện tại · Số lần gia hạn
                  </code>
                  . Nếu 1 tài khoản có nhiều dòng món vay và lặp lại chuỗi cổ phiếu, hệ thống tự nhận diện và <strong className="text-[#F5F5F7]">không cộng dồn trùng số cổ phiếu</strong>.
                </li>
                <li>
                  <strong className="text-[#F5F5F7]">Ghép thông minh khi import tách file:</strong>{' '}
                  Nếu hôm nay chỉ import file 3 cột cổ phiếu, hệ thống <strong className="text-[#F5F5F7]">giữ nguyên</strong> hồ sơ KH &amp; hợp đồng vay Margin cũ; ngược lại nếu chỉ import file vay Margin (không có cột cổ phiếu), hệ thống <strong className="text-[#F5F5F7]">giữ nguyên</strong> danh mục cổ phiếu hiện có.
                </li>
              </ol>
            </div>
          )}

          {/* Input Zone */}
          {inputTab === 'file' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files?.[0] ?? null;
                void handleFileChange(dropped);
              }}
              className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-white/[0.16] bg-[#2C2C2E]/60 px-5 py-8 text-center transition-colors hover:border-[#0A84FF]/60 hover:bg-[#0A84FF]/10"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.txt"
                onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <div className="fin-icon-well mb-3 flex h-12 w-12 items-center justify-center rounded-2xl text-[#0A84FF]">
                <Upload className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-[#F5F5F7]">
                {fileName ? `Đã nạp: ${fileName}` : 'Kéo thả file Excel (.xlsx, .xls) hoặc CSV vào đây'}
              </p>
              <p className="mt-1 text-xs text-[#8E8E93]">
                Xử lý hoàn toàn trên trình duyệt · Dữ liệu khách hàng lưu riêng tư trong Firestore của Admin
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="apple-btn-primary mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Chọn file từ máy tính
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <label
                htmlFor="paste-client-table"
                className="block text-xs font-semibold text-[#A1A1A6]"
              >
                Bôi đen bảng trong Excel / Google Sheets (Ctrl+C) rồi dán (Ctrl+V) vào ô dưới đây:
              </label>
              <textarea
                id="paste-client-table"
                rows={7}
                value={pastedText}
                onChange={(e) => handleParsePaste(e.target.value)}
                placeholder={SAMPLE_PASTE_PLACEHOLDER}
                className="apple-input font-mono-num w-full rounded-2xl p-3.5 text-xs leading-relaxed"
              />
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
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="apple-well rounded-2xl px-3.5 py-2.5">
                  <div className="text-xs text-[#A1A1A6]">Tài khoản đọc được</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#F5F5F7]">
                    {parsedRows.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#30D158]/30 bg-[#30D158]/14 px-3.5 py-2.5">
                  <div className="text-xs text-[#30D158]">Khách hàng mới</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#30D158]">
                    +{importPlan.toCreate.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#0A84FF]/30 bg-[#0A84FF]/14 px-3.5 py-2.5">
                  <div className="text-xs text-[#409CFF]">Cập nhật danh mục</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#409CFF]">
                    {importPlan.toUpdate.length}
                  </div>
                </div>
                <div className="apple-well rounded-2xl px-3.5 py-2.5">
                  <div className="text-xs text-[#A1A1A6]">Không thay đổi</div>
                  <div className="font-mono-num mt-0.5 text-xl font-bold text-[#8E8E93]">
                    {importPlan.unchangedCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1A6]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Định dạng:{' '}
                    <strong className="text-[#F5F5F7]">{formatLabelMap[detectedFormat]}</strong>
                  </span>
                  {detectedGroupLabels.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-[#636366]">·</span>
                      <span className="font-semibold text-[#409CFF]">
                        Nhóm cột: {detectedGroupLabels.join(' · ')}
                      </span>
                    </>
                  )}
                </div>
                {marginPreviewTotals.totalDebt > 0 && (
                  <span className="font-mono-num font-semibold text-[#409CFF]">
                    Tổng dư nợ Margin: {formatVndReadable(marginPreviewTotals.totalDebt)}{' '}
                    <span className="font-normal text-[#8E8E93]">
                      ({formatVndFull(marginPreviewTotals.totalDebt)})
                    </span>
                  </span>
                )}
                {oddLotCount > 0 && (
                  <span className="text-[#FF9F0A]">
                    Phát hiện <strong className="font-mono-num">{oddLotCount}</strong> vị thế lô lẻ (&lt; {ODD_LOT_THRESHOLD} cp)
                  </span>
                )}
              </div>

              {/* Options */}
              <div className="apple-well grid gap-3 rounded-2xl p-3.5 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#A1A1A6]">
                  <input
                    type="checkbox"
                    checked={skipOddLots}
                    onChange={(e) => setSkipOddLots(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#1C1C1E] text-[#0A84FF] accent-[#0A84FF]"
                  />
                  <span>
                    <strong className="block text-[#F5F5F7]">
                      Bỏ qua cổ phiếu lô lẻ (&lt; 100 cp) khi lưu
                    </strong>
                    Giúp danh mục gọn hơn nếu không cần theo dõi các mã lẻ vài cổ phiếu.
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
                      Xóa tài khoản không có trong file mới ({importPlan.toDeleteIds.length})
                    </strong>
                    Mặc định tắt để giữ nguyên danh sách cũ và chỉ cập nhật tài khoản có mặt.
                  </span>
                </label>
              </div>

              {warnings.length > 0 && (
                <div className="rounded-2xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/12 p-3 text-xs text-[#FFD60A] space-y-1">
                  <div className="font-semibold">
                    Cảnh báo đọc dữ liệu ({warnings.length} dòng):
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 max-h-24 overflow-y-auto text-[#F5F5F7]/90">
                    {warnings.slice(0, 10).map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                    {warnings.length > 10 && (
                      <li>... và {warnings.length - 10} cảnh báo khác.</li>
                    )}
                  </ul>
                </div>
              )}

              {/* Preview Table */}
              <div className="overflow-hidden rounded-2xl border border-white/[0.08]">
                <div className="fin-scrollbar max-h-64 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[#2C2C2E] text-[#A1A1A6]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Trạng thái</th>
                        <th className="px-3.5 py-2.5 font-semibold">Khách hàng &amp; Hồ sơ</th>
                        <th className="px-3.5 py-2.5 font-semibold">Tài khoản</th>
                        <th className="px-3.5 py-2.5 font-semibold">Cổ phiếu đang nắm</th>
                        {hasAnyMarginPreview && (
                          <th className="px-3.5 py-2.5 text-right font-semibold">Vay Margin</th>
                        )}
                        <th className="px-3.5 py-2.5 font-semibold">Biến động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] bg-[#161618]">
                      {importPlan.items.slice(0, 60).map((item) => {
                        const marginSummary = summarizeClientMarginLoans(item.record);
                        const profileLine = [
                          formatPhoneVi(item.record.phone),
                          item.record.email,
                          item.record.accountStatus,
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <tr key={item.record.id} className="hover:bg-white/[0.04]">
                            <td className="px-3.5 py-2.5 font-semibold whitespace-nowrap align-top">
                              {item.action === 'CREATE' ? (
                                <span className="text-[#30D158]">Mới</span>
                              ) : item.action === 'UPDATE' ? (
                                <span className="text-[#409CFF]">Cập nhật</span>
                              ) : (
                                <span className="text-[#8E8E93]">Giữ nguyên</span>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 align-top">
                              <div className="font-semibold text-[#F5F5F7] whitespace-nowrap">
                                {item.record.fullName}
                                {item.record.gender ? (
                                  <span className="ml-1.5 font-normal text-[#8E8E93]">
                                    ({item.record.gender})
                                  </span>
                                ) : null}
                              </div>
                              {profileLine && (
                                <div className="mt-0.5 max-w-[260px] truncate text-[11px] text-[#8E8E93]">
                                  {profileLine}
                                </div>
                              )}
                            </td>
                            <td className="font-mono-num px-3.5 py-2.5 text-[#A1A1A6] whitespace-nowrap align-top">
                              <div className="font-medium text-[#F5F5F7]">{item.record.accountNumber}</div>
                              {item.record.openedDate && (
                                <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                                  Mở: {item.record.openedDate}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-[#F5F5F7] align-top">
                              {item.record.holdings.length === 0 ? (
                                <span className="text-[#8E8E93]">—</span>
                              ) : (
                                <span className="font-mono-num">
                                  {item.record.holdings
                                    .map((h) => `${h.ticker}: ${h.quantity.toLocaleString('vi-VN')}`)
                                    .join('; ')}
                                </span>
                              )}
                            </td>
                            {hasAnyMarginPreview && (
                              <td className="px-3.5 py-2.5 text-right whitespace-nowrap align-top">
                                {marginSummary.loanCount > 0 ? (
                                  <div>
                                    <div className="font-mono-num font-bold text-[#409CFF]">
                                      {formatVndFull(marginSummary.totalCurrentDebt)}
                                    </div>
                                    <div className="font-mono-num mt-0.5 text-[11px] text-[#8E8E93]">
                                      {formatVndReadable(marginSummary.totalCurrentDebt)} · {marginSummary.loanCount} món
                                    </div>
                                    <div
                                      className={`font-mono-num mt-0.5 text-[11px] ${
                                        marginSummary.hasOverdue
                                          ? 'font-semibold text-[#FF453A]'
                                          : marginSummary.hasMaturingSoon
                                            ? 'font-semibold text-[#FF9F0A]'
                                            : 'text-[#8E8E93]'
                                      }`}
                                    >
                                      {marginSummary.minDaysRemaining !== null
                                        ? marginSummary.minDaysRemaining < 0
                                          ? `Quá hạn ${Math.abs(marginSummary.minDaysRemaining)} ngày`
                                          : `Còn ${marginSummary.minDaysRemaining} ngày`
                                        : 'Đang theo dõi'}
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
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-[#A1A1A6] align-top">
                              {item.action === 'CREATE' ? (
                                <span className="text-[#30D158]">
                                  +{item.record.holdings.length} mã
                                  {marginSummary.loanCount > 0
                                    ? ` · ${marginSummary.loanCount} vay`
                                    : ''}
                                </span>
                              ) : item.action === 'UPDATE' ? (
                                <span className="font-mono-num space-x-1.5">
                                  {item.delta.addedTickers.length > 0 && (
                                    <span className="text-[#30D158]">
                                      +{item.delta.addedTickers.join(',')}
                                    </span>
                                  )}
                                  {item.delta.changedTickers.length > 0 && (
                                    <span className="text-[#409CFF]">
                                      ~{item.delta.changedTickers.join(',')}
                                    </span>
                                  )}
                                  {item.delta.removedTickers.length > 0 && (
                                    <span className="text-[#FF453A]">
                                      -{item.delta.removedTickers.join(',')}
                                    </span>
                                  )}
                                  {item.delta.addedTickers.length === 0 &&
                                    item.delta.changedTickers.length === 0 &&
                                    item.delta.removedTickers.length === 0 && (
                                      <span className="text-[#409CFF]">Hồ sơ / Margin</span>
                                    )}
                                </span>
                              ) : (
                                <span className="text-[#8E8E93]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {importPlan.items.length > 60 && (
                  <div className="border-t border-white/[0.08] bg-[#2C2C2E] px-3.5 py-2 text-xs text-[#A1A1A6]">
                    Đang xem trước 60 / {importPlan.items.length} khách hàng. Toàn bộ sẽ được lưu khi xác nhận.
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
                <CheckCircle2 className="h-4 w-4 text-[#30D158]" />
                Tự động giữ nguyên hồ sơ KH, hợp đồng Margin hoặc cổ phiếu không có trong file mới.
              </span>
            ) : (
              'Hỗ trợ .xlsx, .xls, .csv hoặc dán trực tiếp bảng từ Excel.'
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
                <>
                  Xác nhận lưu ({actionableChanges} thay đổi)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
