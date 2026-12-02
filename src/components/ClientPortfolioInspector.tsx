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
  ClientTier,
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

function getDarkAvatarTone(tier: ClientTier): string {
  switch (tier) {
    case 'VIP':
      return 'bg-[#FF9F0A]/18 text-[#FF9F0A] ring-1 ring-[#FF9F0A]/30';
    case 'MARGIN':
      return 'bg-[#0A84FF]/18 text-[#0A84FF] ring-1 ring-[#0A84FF]/30';
    case 'POTENTIAL':
      return 'bg-[#BF5AF2]/18 text-[#BF5AF2] ring-1 ring-[#BF5AF2]/30';
    default:
      return 'bg-white/[0.1] text-white ring-1 ring-white/[0.15]';
  }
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
  const avatarTone = getDarkAvatarTone(client.tier);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#1C1C1E] text-[#F5F5F7]">
      {/* Sticky Apple Contacts-style Detail Header */}
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.08] bg-[#1C1C1E]/95 px-5 py-4 backdrop-blur-xl sm:px-6 sm:py-5">
        <div className="flex min-w-0 items-start gap-3.5">
          <div
            aria-hidden="true"
            className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold tracking-tight ${avatarTone}`}
          >
            {initials}
          </div>

          <div className="min-w-0 space-y-1">
            <h2
              id={showCloseButton ? 'client-detail-drawer-title' : undefined}
              className="font-display truncate text-lg font-bold tracking-tight text-white sm:text-xl"
            >
              {client.fullName}
            </h2>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#A1A1A6]">
              <span className="font-mono-num font-bold text-white">
                {client.accountNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  client.tier === 'VIP'
                    ? 'font-semibold text-[#FF9F0A]'
                    : client.tier === 'MARGIN'
                      ? 'font-semibold text-[#0A84FF]'
                      : 'font-medium text-[#A1A1A6]'
                }
              >
                {CLIENT_TIER_LABELS[client.tier]}
              </span>
              {client.accountStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#A1A1A6]">
                    {client.accountStatus}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className={
                  client.supportStatus === 'NEEDS_SUPPORT'
                    ? 'font-semibold text-[#FF453A]'
                    : client.supportStatus === 'CONTACTED'
                      ? 'font-semibold text-[#30D158]'
                      : 'font-medium text-[#A1A1A6]'
                }
              >
                {CLIENT_SUPPORT_LABELS[client.supportStatus]}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A1A1A6]">
              {formattedPhone ? (
                <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <a
                    href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
                    className="font-mono-num inline-flex items-center gap-1 font-semibold text-[#0A84FF] hover:text-[#409CFF]"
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
                      className="inline-flex items-center gap-1 font-semibold text-[#0A84FF] hover:text-[#409CFF]"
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
                  className="inline-flex items-center gap-1 text-[#A1A1A6] hover:text-[#0A84FF]"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-[#8E8E93]" />
                  <span className="max-w-[200px] truncate">{client.email}</span>
                </a>
              )}
              {client.cashBalanceMillion > 0 && (
                <span className="font-mono-num whitespace-nowrap font-semibold text-[#30D158]">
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
              className="apple-btn-tinted inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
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
            className="apple-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Sửa
          </button>

          {showCloseButton && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng chi tiết khách hàng"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.1] text-[#A1A1A6] hover:bg-white/[0.18] hover:text-white"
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
            className={`apple-well grid divide-y divide-white/[0.08] overflow-hidden rounded-2xl sm:divide-x sm:divide-y-0 ${
              marginSummary.loanCount > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
            }`}
          >
            <div className="px-4 py-3.5">
              <div className="text-xs font-medium text-[#A1A1A6]">Số mã</div>
              <div className="font-mono-num mt-1 text-xl font-bold text-white">
                {holdingsData.visible.length}
              </div>
              {holdingsData.oddLotCount > 0 && (
                <div className="mt-0.5 text-[10px] text-[#8E8E93]">
                  +{holdingsData.oddLotCount} lô lẻ
                </div>
              )}
            </div>

            <div className="px-4 py-3.5">
              <div className="text-xs font-medium text-[#A1A1A6]">Khối lượng</div>
              <div className="font-mono-num mt-1 whitespace-nowrap text-xl font-bold text-white">
                {holdingsData.totalShares.toLocaleString('vi-VN')}{' '}
                <span className="text-xs font-medium text-[#8E8E93]">cp</span>
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="text-xs font-medium text-[#A1A1A6]">Trùng KN</div>
              <div
                className={`font-mono-num mt-1 text-xl font-bold ${
                  holdingsData.matchedCount > 0 ? 'text-[#30D158]' : 'text-white'
                }`}
              >
                {holdingsData.matchedCount}
              </div>
            </div>

            {marginSummary.loanCount > 0 && (
              <div className="min-w-0 px-4 py-3.5">
                <div className="text-xs font-medium text-[#A1A1A6]">Dư nợ</div>
                <div
                  className={`font-mono-num mt-1 whitespace-nowrap text-lg font-bold tracking-tight sm:text-xl ${
                    marginSummary.hasOverdue
                      ? 'text-[#FF453A]'
                      : marginSummary.hasMaturingSoon
                        ? 'text-[#FF9F0A]'
                        : 'text-[#0A84FF]'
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
              <div className="text-xs font-semibold text-[#A1A1A6]">
                Hợp đồng vay Margin ({marginSummary.loanCount} món)
              </div>

              <dl className="apple-well overflow-hidden rounded-2xl divide-y divide-white/[0.08] text-[13.5px]">
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-[#A1A1A6]">Tổng dư nợ hiện tại</dt>
                  <dd className="font-mono-num whitespace-nowrap font-bold text-[#0A84FF]">
                    {formatVndFull(marginSummary.totalCurrentDebt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-[#A1A1A6]">Dư nợ gốc</dt>
                  <dd className="font-mono-num whitespace-nowrap font-semibold text-white">
                    {formatVndFull(marginSummary.totalOriginalDebt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-[#A1A1A6]">Lãi đến hạn (hiện tại / dự kiến)</dt>
                  <dd className="font-mono-num whitespace-nowrap font-semibold text-white">
                    {formatVndFull(marginSummary.totalCurrentInterest)} / {formatVndFull(marginSummary.totalEstimatedInterest)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-[#A1A1A6]">Tỷ lệ ký quỹ thấp nhất</dt>
                  <dd className="font-mono-num whitespace-nowrap font-semibold text-white">
                    {marginSummary.lowestMarginRatio !== null
                      ? formatPercentVi(marginSummary.lowestMarginRatio)
                      : '—'}
                  </dd>
                </div>
                {marginSummary.minDaysRemaining !== null && (() => {
                  const urgency = getMaturityUrgency(marginSummary.minDaysRemaining);
                  const badgeCls =
                    urgency === 'danger'
                      ? 'bg-[#FF453A] text-white'
                      : urgency === 'warning'
                        ? 'bg-[#FF9F0A]/20 text-[#FF9F0A]'
                        : 'bg-[#0A84FF]/18 text-[#0A84FF]';
                  return (
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[#A1A1A6]">Đáo hạn gần nhất</dt>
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
                      ? 'bg-[#FF453A] text-white'
                      : urgency === 'warning'
                        ? 'bg-[#FF9F0A]/20 text-[#FF9F0A]'
                        : 'bg-[#0A84FF]/18 text-[#0A84FF]';
                  const repaidPct = computeLoanRepaymentPct(
                    loan.originalDebt,
                    loan.currentDebt
                  );
                  const repaidAmount = Math.max(0, loan.originalDebt - loan.currentDebt);

                  return (
                    <div
                      key={idx}
                      className="apple-well space-y-3 rounded-2xl p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-white">
                          {formatLoanTypeLabel(loan.loanType, idx)}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {(loan.disbursementDate || loan.maturityDate) && (
                            <span className="font-mono-num whitespace-nowrap text-[#A1A1A6]">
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
                          <div className="flex items-center justify-between text-xs text-[#A1A1A6]">
                            <span>
                              Đã tất toán{' '}
                              <strong className="font-mono-num text-white">
                                {formatVndFull(repaidAmount)}
                              </strong>
                            </span>
                            <span className="font-mono-num font-bold text-[#0A84FF]">
                              {formatPercentVi(repaidPct)}
                            </span>
                          </div>
                          <div
                            aria-hidden="true"
                            className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]"
                          >
                            <div
                              className="h-full rounded-full bg-[#0A84FF]"
                              style={{ width: `${Math.max(repaidPct, 3)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl bg-black/30 px-3.5 py-3 sm:grid-cols-4">
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[#8E8E93]">Dư nợ gốc</div>
                          <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-white">
                            {formatVndFull(loan.originalDebt)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[#8E8E93]">Dư nợ hiện tại</div>
                          <div
                            className={`font-mono-num mt-0.5 whitespace-nowrap text-xs font-bold ${
                              urgency === 'danger'
                                ? 'text-[#FF453A]'
                                : urgency === 'warning'
                                  ? 'text-[#FF9F0A]'
                                  : 'text-[#0A84FF]'
                            }`}
                          >
                            {formatVndFull(loan.currentDebt)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[#8E8E93]">Lãi hiện tại</div>
                          <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-white">
                            {formatVndFull(loan.currentDueInterest)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[#8E8E93]">Lãi dự kiến</div>
                          <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-white">
                            {formatVndFull(loan.estimatedDueInterest)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#A1A1A6]">
                        {typeof loan.currentMarginRatio === 'number' && (
                          <span className="font-mono-num font-semibold text-[#0A84FF]">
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
                <h3 className="text-xs font-semibold text-[#A1A1A6]">
                  Cổ phiếu đang nắm giữ ({holdingsData.visible.length} mã)
                </h3>
                <p className="mt-0.5 text-xs text-[#8E8E93]">
                  Ưu tiên xếp mã trùng khuyến nghị lên đầu, kèm tỷ trọng khối lượng trong tài khoản
                </p>
              </div>

              {holdingsData.oddLotCount > 0 && (
                <button
                  type="button"
                  onClick={() => setHideOddLots((v) => !v)}
                  className={`min-h-[32px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    hideOddLots
                      ? 'apple-btn-primary'
                      : 'apple-btn-secondary'
                  }`}
                >
                  {hideOddLots
                    ? `Đang ẩn ${holdingsData.oddLotCount} lô lẻ`
                    : `Ẩn lô lẻ (${holdingsData.oddLotCount})`}
                </button>
              )}
            </div>

            {holdingsData.visible.length === 0 ? (
              <div className="apple-well rounded-2xl px-4 py-8 text-center text-sm text-[#A1A1A6]">
                {client.holdings.length === 0
                  ? 'Khách hàng này chưa có mã cổ phiếu nào trong hệ thống.'
                  : 'Toàn bộ vị thế của khách là lô lẻ dưới 100 cp. Tắt bộ lọc lô lẻ để xem đầy đủ.'}
              </div>
            ) : (
              <div className="apple-well divide-y divide-white/[0.08] overflow-hidden rounded-2xl">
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
                      ? 'bg-[#FF453A]'
                      : rec.status === 'TARGET_HIT'
                        ? 'bg-[#30D158]'
                        : 'bg-[#0A84FF]'
                    : isOdd
                      ? 'bg-white/20'
                      : 'bg-white/40';

                  return (
                    <div
                      key={h.ticker}
                      className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-white/[0.04] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <span className="font-mono-num text-base font-bold tracking-tight text-white">
                            {h.ticker}
                          </span>
                          <span
                            className={`font-mono-num text-sm font-bold ${
                              isOdd ? 'text-[#8E8E93]' : 'text-[#0A84FF]'
                            }`}
                          >
                            {h.quantity.toLocaleString('vi-VN')} cp
                          </span>
                          <span className="text-xs text-[#A1A1A6]">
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
                          className="h-1.5 w-full max-w-[280px] overflow-hidden rounded-full bg-white/[0.09]"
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
                                  ? 'text-[#FF453A]'
                                  : rec.status === 'TARGET_HIT'
                                    ? 'text-[#30D158]'
                                    : 'text-[#0A84FF]'
                              }`}
                            >
                              Khuyến nghị {rec.action} ·{' '}
                              {rec.status === 'OPEN'
                                ? 'Đang mở'
                                : rec.status === 'TARGET_HIT'
                                  ? 'Đạt mục tiêu'
                                  : 'Chạm cắt lỗ'}
                            </span>
                            <span aria-hidden="true" className="text-[#8E8E93]">
                              ·
                            </span>
                            <span className="font-mono-num text-[#A1A1A6]">
                              HT {rec.currentPrice.toFixed(2)} / MT {rec.targetPrice.toFixed(2)} / CL{' '}
                              {rec.stopLossPrice.toFixed(2)}
                            </span>
                            {pnlPct !== null && (
                              <>
                                <span aria-hidden="true" className="text-[#8E8E93]">
                                  ·
                                </span>
                                <span
                                  className={`font-mono-num font-bold ${
                                    pnlPct >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                                  }`}
                                >
                                  {pnlPct >= 0 ? '+' : ''}
                                  {formatPercentVi(pnlPct)}
                                </span>
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs text-[#8E8E93]">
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
                            className="apple-btn-tinted inline-flex min-h-[32px] items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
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
                          className="apple-btn-secondary inline-flex min-h-[32px] items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5 text-[#30D158]" />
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
            <section className="space-y-3 border-t border-white/[0.08] pt-5">
              <h3 className="text-xs font-semibold text-[#A1A1A6]">
                Thông tin hồ sơ tài khoản
              </h3>
              <dl className="apple-well grid grid-cols-1 divide-y divide-white/[0.08] overflow-hidden rounded-2xl sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-3">
                {profileFields.map((field) => (
                  <div
                    key={field.label}
                    className={`px-4 py-3 ${
                      field.fullWidth ? 'sm:col-span-2 lg:col-span-3 border-t border-white/[0.08]' : ''
                    }`}
                  >
                    <dt className="text-xs font-medium text-[#8E8E93]">
                      {field.label}
                    </dt>
                    <dd
                      className={`mt-1 text-[13px] font-semibold text-white ${
                        field.mono ? 'font-mono-num' : ''
                      }`}
                    >
                      {field.isEmail ? (
                        <a
                          href={`mailto:${field.value}`}
                          className="text-[#0A84FF] hover:text-[#409CFF] break-all"
                        >
                          {field.value}
                        </a>
                      ) : field.isPhone ? (
                        <div className="flex flex-col gap-1">
                          <a
                            href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1.5 text-[#0A84FF] hover:text-[#409CFF]"
                          >
                            <Phone className="h-3.5 w-3.5 shrink-0" />
                            {field.value}
                          </a>
                          {zaloUrl && (
                            <a
                              href={zaloUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#409CFF] break-all"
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
          <div className="space-y-3 border-t border-white/[0.08] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={`client-notes-${client.id}`}
                className="text-xs font-semibold text-[#A1A1A6]"
              >
                Ghi chú tư vấn
              </label>
              <span className="text-[11px] text-[#8E8E93]">
                Cập nhật danh mục: {formatDateTime(client.lastImportedAt)}
              </span>
            </div>

            <textarea
              id={`client-notes-${client.id}`}
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Ghi chú khẩu vị rủi ro, điểm mua/bán khách đang quan tâm..."
              className="apple-input w-full rounded-2xl px-4 py-3 text-sm"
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
                  className="apple-btn-primary inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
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
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#30D158]/16 px-4 py-1.5 text-xs font-semibold text-[#30D158] transition-colors hover:bg-[#30D158]/25 disabled:opacity-50 whitespace-nowrap"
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
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                  client.supportStatus === 'NEEDS_SUPPORT'
                    ? 'apple-btn-secondary'
                    : 'bg-[#FF453A]/16 text-[#FF453A] hover:bg-[#FF453A]/25'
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
      <div className="pb-safe flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.08] bg-[#1C1C1E]/95 px-5 py-3.5 backdrop-blur-xl sm:px-6">
        <div className="flex flex-1 flex-wrap items-center gap-2 sm:flex-none">
          {zaloUrl ? (
            <a
              href={zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={zaloUrl}
              className="apple-btn-primary inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              Gửi Zalo
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}

          {formattedPhone ? (
            <a
              href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
              className="apple-btn-secondary inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <Phone className="h-3.5 w-3.5 text-[#30D158]" />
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
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              zaloUrl
                ? 'apple-btn-secondary'
                : 'apple-btn-primary'
            }`}
          >
            {copiedKey === `care-${client.id}` ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#30D158]" />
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
                  className="min-h-[34px] rounded-full bg-[#FF3B30] px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 whitespace-nowrap"
                >
                  Xác nhận xóa
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="apple-btn-secondary min-h-[34px] rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  Hủy
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#FF453A]/16 px-3.5 py-1.5 text-xs font-semibold text-[#FF453A] transition-colors hover:bg-[#FF453A]/25 whitespace-nowrap"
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
