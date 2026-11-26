import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Loader2, Plus, Trash2, X } from 'lucide-react';
import {
  ClientMarginLoan,
  ClientPortfolio,
  ClientSupportStatus,
  ClientTier,
} from '../domain/types';
import {
  buildClientDocumentId,
  buildZaloUrl,
  CLIENT_SUPPORT_LABELS,
  CLIENT_TIER_LABELS,
  formatHoldingsString,
  formatMaturityCountdownLabel,
  formatVndFull,
  formatVndReadable,
  getEffectiveLoanDaysRemaining,
  normalizeAccountNumber,
  parseFlexibleNumber,
  parseHoldingsString,
} from '../domain/clientPortfolio';

interface ClientFormModalProps {
  isOpen: boolean;
  initialData: ClientPortfolio | null;
  onClose: () => void;
  onSubmit: (client: ClientPortfolio, isExisting: boolean) => Promise<void>;
}

interface MarginLoanDraft {
  loanType: string;
  disbursementDate: string;
  maturityDate: string;
  originalDebt: string;
  currentDebt: string;
  daysRemaining: string;
  currentDueInterest: string;
  estimatedDueInterest: string;
  currentMarginRatio: string;
  renewalCount: string;
}

function loanToDraft(loan: ClientMarginLoan): MarginLoanDraft {
  return {
    loanType: loan.loanType ?? '',
    disbursementDate: loan.disbursementDate ?? '',
    maturityDate: loan.maturityDate ?? '',
    originalDebt: loan.originalDebt ? String(loan.originalDebt) : '',
    currentDebt: loan.currentDebt ? String(loan.currentDebt) : '',
    daysRemaining:
      typeof loan.daysRemaining === 'number' ? String(loan.daysRemaining) : '',
    currentDueInterest: loan.currentDueInterest ? String(loan.currentDueInterest) : '',
    estimatedDueInterest: loan.estimatedDueInterest ? String(loan.estimatedDueInterest) : '',
    currentMarginRatio:
      typeof loan.currentMarginRatio === 'number' ? String(loan.currentMarginRatio) : '',
    renewalCount: String(loan.renewalCount ?? 0),
  };
}

function emptyLoanDraft(): MarginLoanDraft {
  return {
    loanType: 'Margin T+90',
    disbursementDate: '',
    maturityDate: '',
    originalDebt: '',
    currentDebt: '',
    daysRemaining: '',
    currentDueInterest: '',
    estimatedDueInterest: '',
    currentMarginRatio: '',
    renewalCount: '0',
  };
}

export const ClientFormModal: React.FC<ClientFormModalProps> = ({
  isOpen,
  initialData,
  onClose,
  onSubmit,
}) => {
  const [fullName, setFullName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [openedDate, setOpenedDate] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [tier, setTier] = useState<ClientTier>('STANDARD');
  const [supportStatus, setSupportStatus] = useState<ClientSupportStatus>('MONITORING');
  const [cashBalanceMillion, setCashBalanceMillion] = useState('0');
  const [holdingsText, setHoldingsText] = useState('');
  const [marginLoanDrafts, setMarginLoanDrafts] = useState<MarginLoanDraft[]>([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (initialData) {
      setFullName(initialData.fullName);
      setAccountNumber(initialData.accountNumber);
      setPhone(initialData.phone);
      setGender(initialData.gender ?? '');
      setBirthDate(initialData.birthDate ?? '');
      setEmail(initialData.email ?? '');
      setAddress(initialData.address ?? '');
      setOpenedDate(initialData.openedDate ?? '');
      setAccountStatus(initialData.accountStatus ?? '');
      setTier(initialData.tier);
      setSupportStatus(initialData.supportStatus);
      setCashBalanceMillion(String(initialData.cashBalanceMillion ?? 0));
      setHoldingsText(formatHoldingsString(initialData.holdings));
      setMarginLoanDrafts((initialData.marginLoans ?? []).map(loanToDraft));
      setNotes(initialData.notes);
    } else {
      setFullName('');
      setAccountNumber('');
      setPhone('');
      setGender('');
      setBirthDate('');
      setEmail('');
      setAddress('');
      setOpenedDate('');
      setAccountStatus('Đang hoạt động');
      setTier('STANDARD');
      setSupportStatus('MONITORING');
      setCashBalanceMillion('0');
      setHoldingsText('');
      setMarginLoanDrafts([]);
      setNotes('');
    }
  }, [isOpen, initialData]);

  const parsedHoldings = useMemo(
    () => parseHoldingsString(holdingsText),
    [holdingsText]
  );

  if (!isOpen) return null;

  const updateLoanField = (
    index: number,
    field: keyof MarginLoanDraft,
    value: string
  ) => {
    setMarginLoanDrafts((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = fullName.trim();
    const cleanAcc = normalizeAccountNumber(accountNumber);
    if (!cleanName) {
      setError('Vui lòng nhập họ tên khách hàng.');
      return;
    }
    if (cleanAcc.length < 2) {
      setError('Vui lòng nhập số tài khoản hợp lệ (ví dụ: 007C000754.01).');
      return;
    }

    const cashNum = Number(cashBalanceMillion);
    if (!Number.isFinite(cashNum) || cashNum < 0) {
      setError('Sức mua / tiền mặt phải là số không âm.');
      return;
    }

    const parsedLoans: ClientMarginLoan[] = marginLoanDrafts
      .map((d): ClientMarginLoan | null => {
        const orig = parseFlexibleNumber(d.originalDebt);
        const curr = parseFlexibleNumber(d.currentDebt);
        const days = parseFlexibleNumber(d.daysRemaining);
        const currInt = parseFlexibleNumber(d.currentDueInterest);
        const estInt = parseFlexibleNumber(d.estimatedDueInterest);
        const ratio = parseFlexibleNumber(d.currentMarginRatio);
        const renewals = parseFlexibleNumber(d.renewalCount);

        const hasAny =
          d.loanType.trim() ||
          d.disbursementDate.trim() ||
          d.maturityDate.trim() ||
          (Number.isFinite(orig) && orig > 0) ||
          (Number.isFinite(curr) && curr > 0);
        if (!hasAny) return null;

        return {
          loanType: d.loanType.trim() || 'Vay ký quỹ',
          disbursementDate: d.disbursementDate.trim(),
          maturityDate: d.maturityDate.trim(),
          originalDebt: Number.isFinite(orig) && orig >= 0 ? Math.round(orig) : 0,
          currentDebt: Number.isFinite(curr) && curr >= 0 ? Math.round(curr) : 0,
          ...(Number.isFinite(days) ? { daysRemaining: Math.round(days) } : {}),
          currentDueInterest:
            Number.isFinite(currInt) && currInt >= 0 ? Math.round(currInt) : 0,
          estimatedDueInterest:
            Number.isFinite(estInt) && estInt >= 0 ? Math.round(estInt) : 0,
          ...(Number.isFinite(ratio) && ratio > 0
            ? { currentMarginRatio: Math.round(ratio * 100) / 100 }
            : {}),
          renewalCount:
            Number.isFinite(renewals) && renewals >= 0 ? Math.round(renewals) : 0,
        };
      })
      .filter((x): x is ClientMarginLoan => x !== null)
      .slice(0, 50);

    const nowIso = new Date().toISOString();
    const record: ClientPortfolio = {
      id: initialData?.id || buildClientDocumentId(cleanAcc),
      fullName: cleanName,
      accountNumber: cleanAcc,
      phone: phone.trim(),
      gender: gender.trim(),
      birthDate: birthDate.trim(),
      email: email.trim(),
      address: address.trim(),
      openedDate: openedDate.trim(),
      accountStatus: accountStatus.trim(),
      tier,
      supportStatus,
      notes: notes.trim(),
      cashBalanceMillion: Math.round(cashNum * 100) / 100,
      holdings: parsedHoldings,
      holdingTickers: parsedHoldings.map((h) => h.ticker),
      marginLoans: parsedLoans,
      lastImportedAt: nowIso,
      lastContactedAt: initialData?.lastContactedAt ?? '',
      createdAt: initialData?.createdAt ?? nowIso,
    };

    setSaving(true);
    try {
      await onSubmit(record, Boolean(initialData));
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể lưu hồ sơ khách hàng.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-form-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2
            id="client-form-title"
            className="font-display text-lg font-bold text-slate-900"
          >
            {initialData ? `Cập nhật khách hàng ${initialData.fullName}` : 'Thêm khách hàng mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu khách hàng"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            {/* Core Identity */}
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tên khách hàng *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ví dụ: Trần Mai Thi"
                  className="fin-input w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Số tài khoản *
                </label>
                <input
                  type="text"
                  required
                  value={accountNumber}
                  disabled={Boolean(initialData)}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="007C000754.01"
                  className="fin-input font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#004E8E] focus:outline-none"
                />
              </div>
            </div>

            {/* Profile Details (matching user's Excel columns) */}
            <div className="grid gap-3.5 sm:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Giới tính
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="fin-input w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                >
                  <option value="">Chưa rõ</option>
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Ngày sinh
                </label>
                <input
                  type="text"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  placeholder="15/08/1988"
                  className="fin-input font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Ngày mở TK
                </label>
                <input
                  type="text"
                  value={openedDate}
                  onChange={(e) => setOpenedDate(e.target.value)}
                  placeholder="12/03/2023"
                  className="fin-input font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Trạng thái TK
                </label>
                <input
                  type="text"
                  value={accountStatus}
                  onChange={(e) => setAccountStatus(e.target.value)}
                  placeholder="Đang hoạt động"
                  className="fin-input w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Di động / Zalo
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0919 889 334 hoặc 919889334"
                  className="fin-input font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                />
                {buildZaloUrl(phone) && (
                  <a
                    href={buildZaloUrl(phone) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono-num mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0068FF] hover:underline"
                  >
                    <span>{buildZaloUrl(phone)}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="khachhang@email.vn"
                  className="fin-input w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Địa chỉ
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Số nhà, đường, quận/huyện, tỉnh/thành phố..."
                className="fin-input w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Phân nhóm
                </label>
                <select
                  value={tier}
                  onChange={(e) => setTier(e.target.value as ClientTier)}
                  className="fin-input w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                >
                  {(Object.keys(CLIENT_TIER_LABELS) as ClientTier[]).map((t) => (
                    <option key={t} value={t}>
                      {CLIENT_TIER_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Trạng thái chăm sóc
                </label>
                <select
                  value={supportStatus}
                  onChange={(e) => setSupportStatus(e.target.value as ClientSupportStatus)}
                  className="fin-input w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                >
                  {(Object.keys(CLIENT_SUPPORT_LABELS) as ClientSupportStatus[]).map(
                    (s) => (
                      <option key={s} value={s}>
                        {CLIENT_SUPPORT_LABELS[s]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Sức mua sẵn sàng (triệu VND)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={cashBalanceMillion}
                  onChange={(e) => setCashBalanceMillion(e.target.value)}
                  className="fin-input font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
                />
              </div>
            </div>

            {/* Holdings */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Cổ phiếu đang nắm (dạng: DGC: 1000; IJC: 15000; OCB: 5000 @ 10.5)
              </label>
              <textarea
                rows={2}
                value={holdingsText}
                onChange={(e) => setHoldingsText(e.target.value)}
                placeholder="DGC: 1000; IJC: 15000; MSN: 10000; SAB: 1000"
                className="fin-input font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 focus:border-[#004E8E] focus:outline-none"
              />
              {parsedHoldings.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    Nhận diện {parsedHoldings.length} mã:
                  </span>
                  {parsedHoldings.map((h) => (
                    <span key={h.ticker} className="font-mono-num">
                      <strong className="text-[#004E8E]">{h.ticker}</strong>:{' '}
                      {h.quantity.toLocaleString('vi-VN')}
                      {h.avgCost ? ` @${h.avgCost}` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Margin Loans Editor */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Hợp đồng vay Margin ({marginLoanDrafts.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Theo dõi giải ngân, đáo hạn, dư nợ và lãi vay của tài khoản
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setMarginLoanDrafts((prev) => [...prev, emptyLoanDraft()])
                  }
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-xs font-semibold text-[#004E8E] hover:bg-blue-100 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm món vay
                </button>
              </div>

              {marginLoanDrafts.length > 0 && (
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/50">
                  {marginLoanDrafts.map((loan, idx) => {
                    const origPreview = parseFlexibleNumber(loan.originalDebt);
                    const currPreview = parseFlexibleNumber(loan.currentDebt);
                    const currIntPreview = parseFlexibleNumber(loan.currentDueInterest);
                    const estIntPreview = parseFlexibleNumber(loan.estimatedDueInterest);

                    return (
                      <div key={idx} className="space-y-3 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-800">
                            Món vay #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setMarginLoanDrafts((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            aria-label={`Xóa món vay #${idx + 1}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa món vay
                          </button>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Loại hình vay
                            </label>
                            <input
                              type="text"
                              value={loan.loanType}
                              onChange={(e) =>
                                updateLoanField(idx, 'loanType', e.target.value)
                              }
                              placeholder="VD: Margin T+90"
                              className="fin-input w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Ngày giải ngân
                            </label>
                            <input
                              type="text"
                              value={loan.disbursementDate}
                              onChange={(e) =>
                                updateLoanField(idx, 'disbursementDate', e.target.value)
                              }
                              placeholder="dd/mm/yyyy"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Ngày đến hạn
                            </label>
                            <input
                              type="text"
                              value={loan.maturityDate}
                              onChange={(e) =>
                                updateLoanField(idx, 'maturityDate', e.target.value)
                              }
                              placeholder="dd/mm/yyyy"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <div className="mb-1 flex items-baseline justify-between gap-2">
                              <label className="text-[11px] font-semibold text-slate-600">
                                Dư nợ gốc (VND)
                              </label>
                              {Number.isFinite(origPreview) && origPreview > 0 && (
                                <span className="font-mono-num text-[11px] font-semibold text-slate-500">
                                  {formatVndFull(origPreview)} ({formatVndReadable(origPreview)})
                                </span>
                              )}
                            </div>
                            <input
                              type="text"
                              value={loan.originalDebt}
                              onChange={(e) =>
                                updateLoanField(idx, 'originalDebt', e.target.value)
                              }
                              placeholder="500,000,000"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>

                          <div>
                            <div className="mb-1 flex items-baseline justify-between gap-2">
                              <label className="text-[11px] font-semibold text-slate-600">
                                Dư nợ hiện tại (VND)
                              </label>
                              {Number.isFinite(currPreview) && currPreview > 0 && (
                                <span className="font-mono-num text-[11px] font-bold text-[#004E8C]">
                                  {formatVndFull(currPreview)} ({formatVndReadable(currPreview)})
                                </span>
                              )}
                            </div>
                            <input
                              type="text"
                              value={loan.currentDebt}
                              onChange={(e) =>
                                updateLoanField(idx, 'currentDebt', e.target.value)
                              }
                              placeholder="450,000,000"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <div className="mb-1 flex items-baseline justify-between gap-2">
                              <label className="text-[11px] font-semibold text-slate-600">
                                Lãi đến hạn hiện tại (VND)
                              </label>
                              {Number.isFinite(currIntPreview) && currIntPreview > 0 && (
                                <span className="font-mono-num text-[11px] font-semibold text-slate-500">
                                  {formatVndFull(currIntPreview)}
                                </span>
                              )}
                            </div>
                            <input
                              type="text"
                              value={loan.currentDueInterest}
                              onChange={(e) =>
                                updateLoanField(idx, 'currentDueInterest', e.target.value)
                              }
                              placeholder="8,500,000"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>

                          <div>
                            <div className="mb-1 flex items-baseline justify-between gap-2">
                              <label className="text-[11px] font-semibold text-slate-600">
                                Lãi đến hạn dự kiến (VND)
                              </label>
                              {Number.isFinite(estIntPreview) && estIntPreview > 0 && (
                                <span className="font-mono-num text-[11px] font-semibold text-slate-500">
                                  {formatVndFull(estIntPreview)}
                                </span>
                              )}
                            </div>
                            <input
                              type="text"
                              value={loan.estimatedDueInterest}
                              onChange={(e) =>
                                updateLoanField(idx, 'estimatedDueInterest', e.target.value)
                              }
                              placeholder="11,200,000"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Số ngày còn lại
                            </label>
                            <input
                              type="text"
                              value={loan.daysRemaining}
                              onChange={(e) =>
                                updateLoanField(idx, 'daysRemaining', e.target.value)
                              }
                              placeholder="Tự tính theo ngày đến hạn"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                            {(() => {
                              const liveDays = getEffectiveLoanDaysRemaining({
                                maturityDate: loan.maturityDate,
                              });
                              if (liveDays === null) return null;
                              return (
                                <p className="font-mono-num mt-1 text-[11px] font-medium text-[#004E8E]">
                                  Thời gian thực: {formatMaturityCountdownLabel(liveDays)}
                                </p>
                              );
                            })()}
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Tỷ lệ hiện tại (%)
                            </label>
                            <input
                              type="text"
                              value={loan.currentMarginRatio}
                              onChange={(e) =>
                                updateLoanField(idx, 'currentMarginRatio', e.target.value)
                              }
                              placeholder="VD: 52.5"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Số lần gia hạn
                            </label>
                            <input
                              type="text"
                              value={loan.renewalCount}
                              onChange={(e) =>
                                updateLoanField(idx, 'renewalCount', e.target.value)
                              }
                              placeholder="0"
                              className="fin-input font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#004E8E] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Ghi chú tư vấn &amp; khẩu vị đầu tư
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ví dụ: Thích nhóm ngân hàng & bán lẻ, cần báo ngay khi STB chạm 38 hoặc nhắc gia hạn margin..."
                className="fin-input w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#004E8E] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="fin-btn-secondary min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="fin-btn-3d inline-flex min-h-[40px] items-center gap-2 rounded-xl px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang lưu...
                </>
              ) : initialData ? (
                'Lưu thay đổi'
              ) : (
                'Thêm khách hàng'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
