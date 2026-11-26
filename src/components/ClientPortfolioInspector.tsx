import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Edit3,
  ExternalLink,
  Loader2,
  Mail,
  Maximize2,
  MessageSquare,
  Phone,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClientPortfolio,
  ClientSupportStatus,
  Recommendation,
} from '../domain/types';
import {
  buildZaloUrl,
  calculateHoldingUnrealizedPct,
  CLIENT_SUPPORT_LABELS,
  CLIENT_TIER_LABELS,
  computeHoldingVolumeSharePct,
  computeLoanRepaymentPct,
  formatCashMillion,
  formatLoanTypeLabel,
  formatMaturityCountdownLabel,
  formatPercentVi,
  formatPhoneVi,
  formatVndFull,
  formatVndReadable,
  generateClientCareMessage,
  generateTickerAlertMessage,
  getClientInitials,
  getClientMatchedRecommendations,
  getClientTierAvatarClass,
  getEffectiveLoanDaysRemaining,
  getMaturityUrgency,
  normalizePhoneVi,
  ODD_LOT_THRESHOLD,
  summarizeClientMarginLoans,
} from '../domain/clientPortfolio';
import { useRealtimeDayTick } from '../hooks/useRealtimeDayTick';

export interface ClientPortfolioInspectorProps {
  client: ClientPortfolio;
  recByTicker: Map<string, Recommendation>;
  defaultHideOddLots: boolean;
  showCloseButton?: boolean;
  onClose?: () => void;
  onExpand?: () => void;
  onEdit: (client: ClientPortfolio) => void;
  onDelete?: (clientId: string) => Promise<void>;
  onSelectRecommendation: (rec: Recommendation) => void;
  onQuickSupportUpdate: (
    clientId: string,
    payload: {
      supportStatus: ClientSupportStatus;
      lastContactedAt: string;
      notes: string;
    }
  ) => Promise<void>;
  onNotify: (msg: string) => void;
}

function formatDateTime(iso: string): string {
  if (!iso) return 'Chưa có';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} · ${hh}:${mi}`;
}

export const ClientPortfolioInspector: React.FC<ClientPortfolioInspectorProps> = ({
  client,
  recByTicker,
  defaultHideOddLots,
  showCloseButton = false,
  onClose,
  onExpand,
  onEdit,
  onDelete,
  onSelectRecommendation,
  onQuickSupportUpdate,
  onNotify,
}) => {
  const [hideOddLots, setHideOddLots] = useState(defaultHideOddLots);
  const [notesDraft, setNotesDraft] = useState(client.notes);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHideOddLots(defaultHideOddLots);
  }, [defaultHideOddLots, client.id]);

  useEffect(() => {
    setNotesDraft(client.notes);
    setConfirmDelete(false);
  }, [client.id, client.notes]);

  useEffect(() => {
    scrollBodyRef.current?.scrollTo({ top: 0 });
  }, [client.id]);

  const holdingsData = useMemo(() => {
    const oddLotCount = client.holdings.filter(
      (h) => h.quantity < ODD_LOT_THRESHOLD
    ).length;
    const filtered = hideOddLots
      ? client.holdings.filter((h) => h.quantity >= ODD_LOT_THRESHOLD)
      : client.holdings;

    const sorted = [...filtered].sort((a, b) => {
      const aMatched = recByTicker.has(a.ticker) ? 1 : 0;
      const bMatched = recByTicker.has(b.ticker) ? 1 : 0;
      if (bMatched !== aMatched) return bMatched - aMatched;
      if (b.quantity !== a.quantity) return b.quantity - a.quantity;
      return a.ticker.localeCompare(b.ticker);
    });

    const totalShares = sorted.reduce((sum, h) => sum + h.quantity, 0);
    const matchedCount = getClientMatchedRecommendations(
      client,
      recByTicker,
      hideOddLots
    ).length;

    return {
      visible: sorted,
      totalShares,
      oddLotCount,
      matchedCount,
    };
  }, [client, hideOddLots, recByTicker]);

  const realtimeNow = useRealtimeDayTick();

  const marginSummary = useMemo(
    () => summarizeClientMarginLoans(client, realtimeNow),
    [client, realtimeNow]
  );

  const normalizedPhone = useMemo(() => normalizePhoneVi(client.phone), [client.phone]);
  const formattedPhone = useMemo(() => formatPhoneVi(client.phone), [client.phone]);
  const zaloUrl = useMemo(() => buildZaloUrl(client.phone), [client.phone]);

  const profileFields = useMemo(
    () =>
      [
        { label: 'Giới tính', value: client.gender },
        { label: 'Ngày sinh', value: client.birthDate, mono: true },
        { label: 'Ngày mở tài khoản', value: client.openedDate, mono: true },
        { label: 'Trạng thái tài khoản', value: client.accountStatus },
        { label: 'Di động / Zalo', value: formattedPhone, mono: true, isPhone: true },
        { label: 'Email', value: client.email, isEmail: true },
        { label: 'Địa chỉ', value: client.address, fullWidth: true },
      ].filter((item) => Boolean(item.value && item.value.trim())),
    [client, formattedPhone]
  );

  const copyText = async (text: string, key: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(toastMsg);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      onNotify('Không thể sao chép tự động trên trình duyệt này.');
    }
  };

  const handleSaveSupport = async (
    nextStatus: ClientSupportStatus,
    updateContactTime: boolean,
    toastText: string
  ) => {
    setSaving(true);
    try {
      await onQuickSupportUpdate(client.id, {
        supportStatus: nextStatus,
        lastContactedAt: updateContactTime
          ? new Date().toISOString()
          : client.lastContactedAt,
        notes: notesDraft,
      });
      onNotify(toastText);
    } finally {
      setSaving(false);
    }
  };

  const notesChanged = notesDraft.trim() !== client.notes.trim();
  const initials = getClientInitials(client.fullName);
  const avatarTone = getClientTierAvatarClass(client.tier);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Sticky Executive Detail Header */}
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200/80 bg-white px-5 py-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 items-start gap-3.5">
          <div
            aria-hidden="true"
            className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border text-sm font-extrabold tracking-tight ${avatarTone}`}
          >
            {initials}
          </div>

          <div className="min-w-0 space-y-1">
            <h2
              id={showCloseButton ? 'client-detail-drawer-title' : undefined}
              className="font-display truncate text-lg font-extrabold tracking-tight text-[#0F172A] sm:text-xl"
            >
              {client.fullName}
            </h2>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span className="font-mono-num font-bold text-[#0F172A]">
                {client.accountNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  client.tier === 'VIP'
                    ? 'font-semibold text-amber-700'
                    : client.tier === 'MARGIN'
                      ? 'font-semibold text-[#004E8E]'
                      : 'font-medium text-slate-600'
                }
              >
                {CLIENT_TIER_LABELS[client.tier]}
              </span>
              {client.accountStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-600">
                    {client.accountStatus}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className={
                  client.supportStatus === 'NEEDS_SUPPORT'
                    ? 'font-semibold text-rose-600'
                    : client.supportStatus === 'CONTACTED'
                      ? 'font-semibold text-emerald-700'
                      : 'font-medium text-slate-600'
                }
              >
                {CLIENT_SUPPORT_LABELS[client.supportStatus]}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              {formattedPhone ? (
                <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <a
                    href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
                    className="font-mono-num inline-flex items-center gap-1 font-semibold text-[#004E8E] hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    {formattedPhone}
                  </a>
                  {zaloUrl && (
                    <a
                      href={zaloUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Nhắn Zalo: ${zaloUrl}`}
                      className="inline-flex items-center gap-1 font-semibold text-[#004E8E] hover:underline"
                    >
                      Zalo
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  )}
                </span>
              ) : (
                <span>Chưa lưu SĐT</span>
              )}
              {client.email && (
                <a
                  href={`mailto:${client.email}`}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-[#004E8E] hover:underline"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="max-w-[200px] truncate">{client.email}</span>
                </a>
              )}
              {client.cashBalanceMillion > 0 && (
                <span className="font-mono-num whitespace-nowrap font-semibold text-emerald-700">
                  Sức mua {formatCashMillion(client.cashBalanceMillion)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!showCloseButton && onExpand && (
            <button
              type="button"
              onClick={onExpand}
              aria-label={`Mở rộng chi tiết ${client.fullName}`}
              title="Mở toàn màn hình để xem rõ hơn"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#004E8E]/20 bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#004E8E] transition-colors hover:bg-[#004E8E] hover:text-white whitespace-nowrap"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Mở lớn
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (showCloseButton && onClose) onClose();
              onEdit(client);
            }}
            className="vbse-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Sửa
          </button>

          {showCloseButton && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng chi tiết khách hàng"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Dossier Body */}
      <div
        ref={scrollBodyRef}
        data-testid="client-detail-scroll-body"
        className="fin-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="space-y-6 px-5 py-5 pb-10 sm:px-6 sm:py-6 sm:pb-12">
          {/* 4-Column Stat Strip */}
          <div
            className={`grid divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 sm:divide-x sm:divide-y-0 ${
              marginSummary.loanCount > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
            }`}
          >
            <div className="px-4 py-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Số mã</div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-[#0F172A]">
                {holdingsData.visible.length}
              </div>
              {holdingsData.oddLotCount > 0 && (
                <div className="mt-0.5 text-[10px] text-slate-400">
                  +{holdingsData.oddLotCount} lô lẻ
                </div>
              )}
            </div>

            <div className="px-4 py-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Khối lượng</div>
              <div className="font-mono-num mt-1 whitespace-nowrap text-xl font-extrabold text-[#0F172A]">
                {holdingsData.totalShares.toLocaleString('vi-VN')}{' '}
                <span className="text-xs font-semibold text-slate-500">cp</span>
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Trùng KN</div>
              <div
                className={`font-mono-num mt-1 text-xl font-extrabold ${
                  holdingsData.matchedCount > 0 ? 'text-emerald-700' : 'text-[#0F172A]'
                }`}
              >
                {holdingsData.matchedCount}
              </div>
            </div>

            {marginSummary.loanCount > 0 && (
              <div className="min-w-0 px-4 py-3.5">
                <div className="text-[11px] font-semibold text-slate-500">Dư nợ</div>
                <div
                  className={`font-mono-num mt-1 whitespace-nowrap text-lg font-extrabold tracking-tight sm:text-xl ${
                    marginSummary.hasOverdue
                      ? 'text-rose-600'
                      : marginSummary.hasMaturingSoon
                        ? 'text-amber-700'
                        : 'text-[#004E8E]'
                  }`}
                >
                  {formatVndReadable(marginSummary.totalCurrentDebt)}
                </div>
              </div>
            )}
          </div>

          {/* Margin Ledger */}
          {(client.marginLoans?.length ?? 0) > 0 && (
            <section className="space-y-3">
              <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Hợp đồng vay Margin · {marginSummary.loanCount} món
              </div>

              <dl className="overflow-hidden rounded-xl border border-slate-200/80 bg-white divide-y divide-slate-100 text-[13px]">
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-slate-600">Tổng dư nợ hiện tại</dt>
                  <dd className="font-mono-num whitespace-nowrap font-extrabold text-[#004E8E]">
                    {formatVndFull(marginSummary.totalCurrentDebt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-slate-600">Dư nợ gốc</dt>
                  <dd className="font-mono-num whitespace-nowrap font-semibold text-[#0F172A]">
                    {formatVndFull(marginSummary.totalOriginalDebt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-slate-600">Lãi đến hạn (hiện tại / dự kiến)</dt>
                  <dd className="font-mono-num whitespace-nowrap font-semibold text-[#0F172A]">
                    {formatVndFull(marginSummary.totalCurrentInterest)} / {formatVndFull(marginSummary.totalEstimatedInterest)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-slate-600">Tỷ lệ ký quỹ thấp nhất</dt>
                  <dd className="font-mono-num whitespace-nowrap font-semibold text-[#0F172A]">
                    {marginSummary.lowestMarginRatio !== null
                      ? formatPercentVi(marginSummary.lowestMarginRatio)
                      : '—'}
                  </dd>
                </div>
                {marginSummary.minDaysRemaining !== null && (() => {
                  const urgency = getMaturityUrgency(marginSummary.minDaysRemaining);
                  const badgeCls =
                    urgency === 'danger'
                      ? 'bg-rose-600 text-white'
                      : urgency === 'warning'
                        ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                        : 'bg-[#EFF6FF] text-[#004E8E]';
                  return (
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-slate-600">Đáo hạn gần nhất</dt>
                      <dd>
                        <span
                          className={`font-mono-num inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${badgeCls}`}
                        >
                          {formatMaturityCountdownLabel(marginSummary.minDaysRemaining).toLowerCase()}
                        </span>
                      </dd>
                    </div>
                  );
                })()}
              </dl>

              {/* Individual Loan Tranche Cards */}
              <div className="space-y-2.5">
                {(client.marginLoans ?? []).map((loan, idx) => {
                  const effectiveDays = getEffectiveLoanDaysRemaining(
                    loan,
                    client.lastImportedAt,
                    realtimeNow
                  );
                  const urgency = getMaturityUrgency(effectiveDays);
                  const loanBadgeCls =
                    urgency === 'danger'
                      ? 'bg-rose-600 text-white'
                      : urgency === 'warning'
                        ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                        : 'bg-[#EFF6FF] text-[#004E8E]';
                  const repaidPct = computeLoanRepaymentPct(
                    loan.originalDebt,
                    loan.currentDebt
                  );
                  const repaidAmount = Math.max(0, loan.originalDebt - loan.currentDebt);

                  return (
                    <div
                      key={idx}
                      className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#0F172A]">
                          {formatLoanTypeLabel(loan.loanType, idx)}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {(loan.disbursementDate || loan.maturityDate) && (
                            <span className="font-mono-num whitespace-nowrap text-slate-500">
                              {loan.disbursementDate || '—'} → {loan.maturityDate || '—'}
                            </span>
                          )}
                          {effectiveDays !== null && (
                            <span
                              className={`font-mono-num inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${loanBadgeCls}`}
                            >
                              {formatMaturityCountdownLabel(effectiveDays).toLowerCase()}
                            </span>
                          )}
                        </div>
                      </div>

                      {repaidPct !== null && repaidAmount > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-slate-600">
                            <span>
                              Đã tất toán{' '}
                              <strong className="font-mono-num text-[#0F172A]">
                                {formatVndFull(repaidAmount)}
                              </strong>
                            </span>
                            <span className="font-mono-num font-bold text-[#004E8E]">
                              {formatPercentVi(repaidPct)}
                            </span>
                          </div>
                          <div
                            aria-hidden="true"
                            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                          >
                            <div
                              className="h-full rounded-full bg-[#004E8E]"
                              style={{ width: `${Math.max(repaidPct, 3)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg bg-slate-50/80 px-3.5 py-3 sm:grid-cols-4">
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-slate-500">Dư nợ gốc</div>
                          <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-[#0F172A]">
                            {formatVndFull(loan.originalDebt)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-slate-500">Dư nợ hiện tại</div>
                          <div
                            className={`font-mono-num mt-0.5 whitespace-nowrap text-xs font-extrabold ${
                              urgency === 'danger'
                                ? 'text-rose-600'
                                : urgency === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-[#004E8E]'
                            }`}
                          >
                            {formatVndFull(loan.currentDebt)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-slate-500">Lãi hiện tại</div>
                          <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-[#0F172A]">
                            {formatVndFull(loan.currentDueInterest)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-slate-500">Lãi dự kiến</div>
                          <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-[#0F172A]">
                            {formatVndFull(loan.estimatedDueInterest)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                        {typeof loan.currentMarginRatio === 'number' && (
                          <span className="font-mono-num font-semibold text-[#004E8E]">
                            Tỷ lệ {formatPercentVi(loan.currentMarginRatio)}
                          </span>
                        )}
                        <span className="font-mono-num">
                          Gia hạn {loan.renewalCount} lần
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Holdings List */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  Cổ phiếu đang nắm giữ · {holdingsData.visible.length} mã
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Ưu tiên xếp mã trùng khuyến nghị lên đầu, kèm tỷ trọng khối lượng trong tài khoản
                </p>
              </div>

              {holdingsData.oddLotCount > 0 && (
                <button
                  type="button"
                  onClick={() => setHideOddLots((v) => !v)}
                  className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    hideOddLots
                      ? 'vbse-btn-primary'
                      : 'vbse-btn-secondary'
                  }`}
                >
                  {hideOddLots
                    ? `Đang ẩn ${holdingsData.oddLotCount} lô lẻ`
                    : `Ẩn lô lẻ (${holdingsData.oddLotCount})`}
                </button>
              )}
            </div>

            {holdingsData.visible.length === 0 ? (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500">
                {client.holdings.length === 0
                  ? 'Khách hàng này chưa có mã cổ phiếu nào trong hệ thống.'
                  : 'Toàn bộ vị thế của khách là lô lẻ dưới 100 cp. Tắt bộ lọc lô lẻ để xem đầy đủ.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white">
                {holdingsData.visible.map((h) => {
                  const rec = recByTicker.get(h.ticker);
                  const isOdd = h.quantity < ODD_LOT_THRESHOLD;
                  const sharePct = computeHoldingVolumeSharePct(
                    h.quantity,
                    holdingsData.totalShares
                  );
                  const pnlPct = rec
                    ? calculateHoldingUnrealizedPct(h.avgCost, rec.currentPrice)
                    : null;
                  const tickerCopyKey = `inspector-${client.id}-${h.ticker}`;
                  const isCopied = copiedKey === tickerCopyKey;

                  const barColor = rec
                    ? rec.status === 'STOP_LOSS'
                      ? 'bg-rose-600'
                      : rec.status === 'TARGET_HIT'
                        ? 'bg-emerald-600'
                        : 'bg-[#004E8E]'
                    : isOdd
                      ? 'bg-slate-300'
                      : 'bg-slate-400';

                  return (
                    <div
                      key={h.ticker}
                      className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <span className="font-mono-num text-base font-extrabold tracking-tight text-[#0F172A]">
                            {h.ticker}
                          </span>
                          <span
                            className={`font-mono-num text-sm font-bold ${
                              isOdd ? 'text-slate-400' : 'text-[#004E8E]'
                            }`}
                          >
                            {h.quantity.toLocaleString('vi-VN')} cp
                          </span>
                          <span className="text-xs text-slate-500">
                            {isOdd ? 'Lô lẻ' : `${formatPercentVi(sharePct)} KL`}
                            {h.avgCost
                              ? ` · Giá vốn ${h.avgCost.toLocaleString('vi-VN', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}`
                              : ''}
                          </span>
                        </div>

                        <div
                          aria-hidden="true"
                          className="h-1.5 w-full max-w-[280px] overflow-hidden rounded-full bg-slate-100"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                            style={{ width: `${Math.max(sharePct, isOdd ? 3 : 6)}%` }}
                          />
                        </div>

                        {rec ? (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span
                              className={`font-semibold ${
                                rec.status === 'STOP_LOSS'
                                  ? 'text-rose-600'
                                  : rec.status === 'TARGET_HIT'
                                    ? 'text-emerald-700'
                                    : 'text-[#004E8E]'
                              }`}
                            >
                              Khuyến nghị {rec.action} ·{' '}
                              {rec.status === 'OPEN'
                                ? 'Đang mở'
                                : rec.status === 'TARGET_HIT'
                                  ? 'Đạt mục tiêu'
                                  : 'Chạm cắt lỗ'}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="font-mono-num text-slate-600">
                              HT {rec.currentPrice.toFixed(2)} / MT {rec.targetPrice.toFixed(2)} / CL{' '}
                              {rec.stopLossPrice.toFixed(2)}
                            </span>
                            {pnlPct !== null && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span
                                  className={`font-mono-num font-bold ${
                                    pnlPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  {pnlPct >= 0 ? '+' : ''}
                                  {formatPercentVi(pnlPct)}
                                </span>
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-400">
                            Ngoài danh mục khuyến nghị hiện tại
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {rec && (
                          <button
                            type="button"
                            onClick={() => {
                              if (showCloseButton && onClose) onClose();
                              onSelectRecommendation(rec);
                            }}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#004E8E]/20 bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#004E8E] transition-colors hover:bg-[#004E8E] hover:text-white whitespace-nowrap"
                          >
                            Phân tích
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              generateTickerAlertMessage(h.ticker, rec ?? null, 1),
                              tickerCopyKey,
                              `Đã chép tin cập nhật ${h.ticker} cho ${client.fullName}.`
                            )
                          }
                          className="vbse-btn-secondary inline-flex min-h-[32px] items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap"
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <MessageSquare className="h-3.5 w-3.5" />
                          )}
                          {isCopied ? 'Đã chép' : 'Báo mã'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Client Profile Metadata Dossier */}
          {profileFields.length > 0 && (
            <section className="space-y-3 border-t border-slate-100 pt-5">
              <h3 className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Thông tin hồ sơ tài khoản
              </h3>
              <dl className="grid grid-cols-1 divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-3">
                {profileFields.map((field) => (
                  <div
                    key={field.label}
                    className={`px-4 py-3 ${
                      field.fullWidth ? 'sm:col-span-2 lg:col-span-3 border-t border-slate-200/80' : ''
                    }`}
                  >
                    <dt className="text-[11px] font-semibold text-slate-500">
                      {field.label}
                    </dt>
                    <dd
                      className={`mt-1 text-[13px] font-semibold text-[#0F172A] ${
                        field.mono ? 'font-mono-num' : ''
                      }`}
                    >
                      {field.isEmail ? (
                        <a
                          href={`mailto:${field.value}`}
                          className="text-[#004E8E] hover:underline break-all"
                        >
                          {field.value}
                        </a>
                      ) : field.isPhone ? (
                        <div className="flex flex-col gap-1">
                          <a
                            href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1.5 text-[#004E8E] hover:underline"
                          >
                            <Phone className="h-3.5 w-3.5 shrink-0" />
                            {field.value}
                          </a>
                          {zaloUrl && (
                            <a
                              href={zaloUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#004E8E] hover:underline break-all"
                            >
                              <span>{zaloUrl}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          )}
                        </div>
                      ) : (
                        field.value
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {/* Notes & Support Controls */}
          <div className="space-y-3 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={`client-notes-${client.id}`}
                className="text-[11px] font-bold tracking-wider text-slate-400 uppercase"
              >
                Ghi chú tư vấn
              </label>
              <span className="text-[11px] text-slate-400">
                Cập nhật danh mục: {formatDateTime(client.lastImportedAt)}
              </span>
            </div>

            <textarea
              id={`client-notes-${client.id}`}
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Ghi chú khẩu vị rủi ro, điểm mua/bán khách đang quan tâm..."
              className="fin-input w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:bg-white focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2">
              {notesChanged && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handleSaveSupport(
                      client.supportStatus,
                      false,
                      `Đã lưu ghi chú cho ${client.fullName}.`
                    )
                  }
                  className="vbse-btn-primary inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Lưu ghi chú
                </button>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void handleSaveSupport(
                    'CONTACTED',
                    true,
                    `Đã đánh dấu hoàn tất chăm sóc cho ${client.fullName}.`
                  )
                }
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCheck className="h-4 w-4" />
                Đã hỗ trợ
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void handleSaveSupport(
                    client.supportStatus === 'NEEDS_SUPPORT'
                      ? 'MONITORING'
                      : 'NEEDS_SUPPORT',
                    false,
                    client.supportStatus === 'NEEDS_SUPPORT'
                      ? `Đã chuyển ${client.fullName} về Đang theo dõi.`
                      : `Đã gắn cờ Cần hỗ trợ ưu tiên cho ${client.fullName}.`
                  )
                }
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                  client.supportStatus === 'NEEDS_SUPPORT'
                    ? 'vbse-btn-secondary'
                    : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                }`}
              >
                <AlertCircle className="h-4 w-4" />
                {client.supportStatus === 'NEEDS_SUPPORT'
                  ? 'Gỡ cờ ưu tiên'
                  : 'Cần hỗ trợ gấp'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Footer Action Bar */}
      <div className="pb-safe flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/80 bg-white/95 px-5 py-3.5 backdrop-blur-xl sm:px-6">
        <div className="flex flex-1 flex-wrap items-center gap-2 sm:flex-none">
          {zaloUrl ? (
            <a
              href={zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={zaloUrl}
              className="vbse-btn-primary inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              Gửi Zalo
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}

          {formattedPhone ? (
            <a
              href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
              className="vbse-btn-secondary inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <Phone className="h-3.5 w-3.5" />
              Gọi điện
            </a>
          ) : null}

          <button
            type="button"
            onClick={() =>
              void copyText(
                generateClientCareMessage(client, recByTicker, hideOddLots),
                `care-${client.id}`,
                `Đã chép mẫu tin chăm sóc Zalo cho ${client.fullName}.`
              )
            }
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              zaloUrl
                ? 'vbse-btn-secondary'
                : 'vbse-btn-primary'
            }`}
          >
            {copiedKey === `care-${client.id}` ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Đã chép mẫu tin
              </>
            ) : (
              <>
                <MessageSquare className="h-3.5 w-3.5" />
                Chép tin chăm sóc
              </>
            )}
          </button>
        </div>

        {onDelete && (
          <div className="flex items-center gap-1.5">
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    await onDelete(client.id);
                    setConfirmDelete(false);
                    if (showCloseButton && onClose) onClose();
                  }}
                  className="min-h-[34px] rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 whitespace-nowrap"
                >
                  Xác nhận xóa
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="vbse-btn-secondary min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  Hủy
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa khách
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
