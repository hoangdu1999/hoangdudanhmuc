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
      {/* Sticky Apple Detail Header */}
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-black/[0.06] bg-white px-5 py-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 items-start gap-3.5">
          <div
            aria-hidden="true"
            className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-full border text-sm font-extrabold tracking-tight ${avatarTone}`}
          >
            {initials}
          </div>

          <div className="min-w-0 space-y-1">
            <h2
              id={showCloseButton ? 'client-detail-drawer-title' : undefined}
              className="font-display truncate text-lg font-extrabold tracking-tight text-[#1D1D1F] sm:text-xl"
            >
              {client.fullName}
            </h2>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#86868B]">
              <span className="font-mono-num font-bold text-[#1D1D1F]">
                {client.accountNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  client.tier === 'VIP'
                    ? 'font-semibold text-[#C93400]'
                    : client.tier === 'MARGIN'
                      ? 'font-semibold text-[#007AFF]'
                      : 'font-medium text-[#6E6E73]'
                }
              >
                {CLIENT_TIER_LABELS[client.tier]}
              </span>
              {client.accountStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#6E6E73]">
                    {client.accountStatus}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className={
                  client.supportStatus === 'NEEDS_SUPPORT'
                    ? 'font-semibold text-[#D70015]'
                    : client.supportStatus === 'CONTACTED'
                      ? 'font-semibold text-[#1E8E3E]'
                      : 'font-medium text-[#6E6E73]'
                }
              >
                {CLIENT_SUPPORT_LABELS[client.supportStatus]}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E6E73]">
              {formattedPhone ? (
                <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <a
                    href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
                    className="font-mono-num inline-flex items-center gap-1 font-semibold text-[#007AFF] hover:underline"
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
                      className="inline-flex items-center gap-1 font-semibold text-[#007AFF] hover:underline"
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
                  className="inline-flex items-center gap-1 text-[#6E6E73] hover:text-[#007AFF] hover:underline"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-[#86868B]" />
                  <span className="max-w-[200px] truncate">{client.email}</span>
                </a>
              )}
              {client.cashBalanceMillion > 0 && (
                <span className="font-mono-num whitespace-nowrap font-semibold text-[#1E8E3E]">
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
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#007AFF]/10 px-3.5 py-1.5 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/18 whitespace-nowrap"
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
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-black/[0.06] px-3.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Sửa
          </button>

          {showCloseButton && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng chi tiết khách hàng"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full bg-black/[0.06] text-[#6E6E73] hover:bg-black/[0.1] hover:text-[#1D1D1F]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Full Scrollable Apple Dossier Body */}
      <div
        ref={scrollBodyRef}
        data-testid="client-detail-scroll-body"
        className="fin-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="space-y-6 px-5 py-5 pb-10 sm:px-6 sm:py-6 sm:pb-12">
          {/* Apple Soft 4-Column Stat Strip (matching screenshot) */}
          <div
            className={`grid divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7] sm:divide-x sm:divide-y-0 ${
              marginSummary.loanCount > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
            }`}
          >
            <div className="px-4 py-3.5">
              <div className="text-[11px] font-medium text-[#86868B]">Số mã</div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-[#1D1D1F]">
                {holdingsData.visible.length}
              </div>
              {holdingsData.oddLotCount > 0 && (
                <div className="mt-0.5 text-[10px] text-[#86868B]">
                  +{holdingsData.oddLotCount} lô lẻ
                </div>
              )}
            </div>

            <div className="px-4 py-3.5">
              <div className="text-[11px] font-medium text-[#86868B]">Khối lượng</div>
              <div className="font-mono-num mt-1 whitespace-nowrap text-xl font-extrabold text-[#1D1D1F]">
                {holdingsData.totalShares.toLocaleString('vi-VN')}{' '}
                <span className="text-xs font-semibold text-[#6E6E73]">cp</span>
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="text-[11px] font-medium text-[#86868B]">Trùng KN</div>
              <div
                className={`font-mono-num mt-1 text-xl font-extrabold ${
                  holdingsData.matchedCount > 0 ? 'text-[#1E8E3E]' : 'text-[#1D1D1F]'
                }`}
              >
                {holdingsData.matchedCount}
              </div>
            </div>

            {marginSummary.loanCount > 0 && (
              <div className="min-w-0 px-4 py-3.5">
                <div className="text-[11px] font-medium text-[#86868B]">Dư nợ</div>
                <div
                  className={`font-mono-num mt-1 whitespace-nowrap text-lg font-extrabold tracking-tight sm:text-xl ${
                    marginSummary.hasOverdue
                      ? 'text-[#D70015]'
                      : marginSummary.hasMaturingSoon
                        ? 'text-[#C93400]'
                        : 'text-[#1D1D1F]'
                  }`}
                >
                  {formatVndReadable(marginSummary.totalCurrentDebt)}
                </div>
              </div>
            )}
          </div>
        {/* Apple iOS Grouped Margin Ledger (matching screenshot) */}
        {(client.marginLoans?.length ?? 0) > 0 && (
          <section className="space-y-3">
            <div className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
              HỢP ĐỒNG VAY MARGIN · {marginSummary.loanCount} MÓN
            </div>

            {/* iOS Grouped Key-Value Summary Table */}
            <dl className="overflow-hidden rounded-2xl bg-[#F5F5F7] divide-y divide-black/[0.06] text-[13px]">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="text-[#6E6E73]">Tổng dư nợ hiện tại</dt>
                <dd className="font-mono-num whitespace-nowrap font-extrabold text-[#007AFF]">
                  {formatVndFull(marginSummary.totalCurrentDebt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="text-[#6E6E73]">Dư nợ gốc</dt>
                <dd className="font-mono-num whitespace-nowrap font-semibold text-[#1D1D1F]">
                  {formatVndFull(marginSummary.totalOriginalDebt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="text-[#6E6E73]">Lãi đến hạn (hiện tại / dự kiến)</dt>
                <dd className="font-mono-num whitespace-nowrap font-semibold text-[#1D1D1F]">
                  {formatVndFull(marginSummary.totalCurrentInterest)} / {formatVndFull(marginSummary.totalEstimatedInterest)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="text-[#6E6E73]">Tỷ lệ thấp nhất</dt>
                <dd className="font-mono-num whitespace-nowrap font-semibold text-[#1D1D1F]">
                  {marginSummary.lowestMarginRatio !== null
                    ? formatPercentVi(marginSummary.lowestMarginRatio)
                    : '—'}
                </dd>
              </div>
              {marginSummary.minDaysRemaining !== null && (() => {
                const urgency = getMaturityUrgency(marginSummary.minDaysRemaining);
                const badgeCls =
                  urgency === 'danger'
                    ? 'bg-[#FF3B30] text-white'
                    : urgency === 'warning'
                      ? 'bg-[#FF9500]/16 text-[#C93400]'
                      : 'bg-[#007AFF]/12 text-[#007AFF]';
                return (
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <dt className="text-[#6E6E73]">Đáo hạn gần nhất</dt>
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

            {/* Individual Apple Loan Tranche Cards */}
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
                    ? 'bg-[#FF3B30] text-white'
                    : urgency === 'warning'
                      ? 'bg-[#FF9500]/16 text-[#C93400]'
                      : 'bg-[#007AFF]/12 text-[#007AFF]';
                const repaidPct = computeLoanRepaymentPct(
                  loan.originalDebt,
                  loan.currentDebt
                );
                const repaidAmount = Math.max(0, loan.originalDebt - loan.currentDebt);

                return (
                  <div
                    key={idx}
                    className="space-y-3 rounded-2xl border border-black/[0.06] bg-white p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[#1D1D1F]">
                        {formatLoanTypeLabel(loan.loanType, idx)}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {(loan.disbursementDate || loan.maturityDate) && (
                          <span className="font-mono-num whitespace-nowrap text-[#86868B]">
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
                        <div className="flex items-center justify-between text-xs text-[#6E6E73]">
                          <span>
                            Đã tất toán{' '}
                            <strong className="font-mono-num text-[#1D1D1F]">
                              {formatVndFull(repaidAmount)}
                            </strong>
                          </span>
                          <span className="font-mono-num font-bold text-[#1D1D1F]">
                            {formatPercentVi(repaidPct)}
                          </span>
                        </div>
                        <div
                          aria-hidden="true"
                          className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07]"
                        >
                          <div
                            className="h-full rounded-full bg-[#007AFF]"
                            style={{ width: `${Math.max(repaidPct, 3)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl bg-[#F5F5F7] px-3.5 py-3 sm:grid-cols-4">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#86868B]">Dư nợ gốc</div>
                        <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-[#1D1D1F]">
                          {formatVndFull(loan.originalDebt)}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#86868B]">Dư nợ hiện tại</div>
                        <div
                          className={`font-mono-num mt-0.5 whitespace-nowrap text-xs font-extrabold ${
                            urgency === 'danger'
                              ? 'text-[#D70015]'
                              : urgency === 'warning'
                                ? 'text-[#C93400]'
                                : 'text-[#007AFF]'
                          }`}
                        >
                          {formatVndFull(loan.currentDebt)}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#86868B]">Lãi hiện tại</div>
                        <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-[#1D1D1F]">
                          {formatVndFull(loan.currentDueInterest)}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#86868B]">Lãi dự kiến</div>
                        <div className="font-mono-num mt-0.5 whitespace-nowrap text-xs font-semibold text-[#1D1D1F]">
                          {formatVndFull(loan.estimatedDueInterest)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#86868B]">
                      {typeof loan.currentMarginRatio === 'number' && (
                        <span className="font-mono-num font-semibold text-[#007AFF]">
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
              <h3 className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
                Cổ phiếu đang nắm giữ · {holdingsData.visible.length} mã
              </h3>
              <p className="mt-0.5 text-xs text-[#86868B]">
                Ưu tiên xếp mã trùng khuyến nghị lên đầu, kèm tỷ trọng khối lượng trong tài khoản
              </p>
            </div>

            {holdingsData.oddLotCount > 0 && (
              <button
                type="button"
                onClick={() => setHideOddLots((v) => !v)}
                className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  hideOddLots
                    ? 'bg-[#007AFF] text-white'
                    : 'bg-black/[0.06] text-[#1D1D1F] hover:bg-black/[0.1]'
                }`}
              >
                {hideOddLots
                  ? `Đang ẩn ${holdingsData.oddLotCount} lô lẻ`
                  : `Ẩn lô lẻ (${holdingsData.oddLotCount})`}
              </button>
            )}
          </div>

          {holdingsData.visible.length === 0 ? (
            <div className="rounded-2xl bg-[#F5F5F7] px-4 py-8 text-center text-sm text-[#86868B]">
              {client.holdings.length === 0
                ? 'Khách hàng này chưa có mã cổ phiếu nào trong hệ thống.'
                : 'Toàn bộ vị thế của khách là lô lẻ dưới 100 cp. Tắt bộ lọc lô lẻ để xem đầy đủ.'}
            </div>
          ) : (
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7]">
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
                    ? 'bg-[#FF3B30]'
                    : rec.status === 'TARGET_HIT'
                      ? 'bg-[#34C759]'
                      : 'bg-[#007AFF]'
                  : isOdd
                    ? 'bg-[#C7C7CC]'
                    : 'bg-[#8E8E93]';

                return (
                  <div
                    key={h.ticker}
                    className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-black/[0.02] sm:flex-row sm:items-center sm:justify-between"
                  >
                    {/* Left: Ticker + Share Bar + Recommendation context */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <span className="font-mono-num text-base font-extrabold tracking-tight text-[#1D1D1F]">
                          {h.ticker}
                        </span>
                        <span
                          className={`font-mono-num text-sm font-bold ${
                            isOdd ? 'text-[#86868B]' : 'text-[#007AFF]'
                          }`}
                        >
                          {h.quantity.toLocaleString('vi-VN')} cp
                        </span>
                        <span className="text-xs text-[#6E6E73]">
                          {isOdd ? 'Lô lẻ' : `${formatPercentVi(sharePct)} KL`}
                          {h.avgCost
                            ? ` · Giá vốn ${h.avgCost.toLocaleString('vi-VN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`
                            : ''}
                        </span>
                      </div>

                      {/* Proportional share bar */}
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full max-w-[280px] overflow-hidden rounded-full bg-black/[0.08]"
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                          style={{ width: `${Math.max(sharePct, isOdd ? 3 : 6)}%` }}
                        />
                      </div>

                      {/* Matched recommendation line */}
                      {rec ? (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`font-semibold ${
                              rec.status === 'STOP_LOSS'
                                ? 'text-[#D70015]'
                                : rec.status === 'TARGET_HIT'
                                  ? 'text-[#1E8E3E]'
                                  : 'text-[#007AFF]'
                            }`}
                          >
                            Khuyến nghị {rec.action} ·{' '}
                            {rec.status === 'OPEN'
                              ? 'Đang mở'
                              : rec.status === 'TARGET_HIT'
                                ? 'Đạt mục tiêu'
                                : 'Chạm cắt lỗ'}
                          </span>
                          <span aria-hidden="true" className="text-[#C7C7CC]">
                            ·
                          </span>
                          <span className="font-mono-num text-[#6E6E73]">
                            HT {rec.currentPrice.toFixed(2)} / MT {rec.targetPrice.toFixed(2)} / CL{' '}
                            {rec.stopLossPrice.toFixed(2)}
                          </span>
                          {pnlPct !== null && (
                            <>
                              <span aria-hidden="true" className="text-[#C7C7CC]">
                                ·
                              </span>
                              <span
                                className={`font-mono-num font-bold ${
                                  pnlPct >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                                }`}
                              >
                                {pnlPct >= 0 ? '+' : ''}
                                {formatPercentVi(pnlPct)}
                              </span>
                            </>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-[#86868B]">
                          Ngoài danh mục khuyến nghị hiện tại
                        </div>
                      )}
                    </div>

                    {/* Right: Direct actions */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {rec && (
                        <button
                          type="button"
                          onClick={() => {
                            if (showCloseButton && onClose) onClose();
                            onSelectRecommendation(rec);
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[#007AFF]/12 px-3 py-1 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/20 whitespace-nowrap"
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
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#1D1D1F] shadow-xs transition-colors hover:bg-black/[0.06] whitespace-nowrap"
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-[#1E8E3E]" />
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

        {/* Client Profile Metadata Dossier (when populated) */}
        {profileFields.length > 0 && (
          <section className="space-y-3 border-t border-black/[0.06] pt-5">
            <h3 className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
              Thông tin hồ sơ tài khoản
            </h3>
            <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl bg-black/[0.06] sm:grid-cols-2 lg:grid-cols-3">
              {profileFields.map((field) => (
                <div
                  key={field.label}
                  className={`bg-[#F5F5F7] px-4 py-3 ${
                    field.fullWidth ? 'sm:col-span-2 lg:col-span-3' : ''
                  }`}
                >
                  <dt className="text-[11px] font-semibold text-[#86868B]">
                    {field.label}
                  </dt>
                  <dd
                    className={`mt-1 text-[13px] font-semibold text-[#1D1D1F] ${
                      field.mono ? 'font-mono-num' : ''
                    }`}
                  >
                    {field.isEmail ? (
                      <a
                        href={`mailto:${field.value}`}
                        className="text-[#007AFF] hover:underline break-all"
                      >
                        {field.value}
                      </a>
                    ) : field.isPhone ? (
                      <div className="flex flex-col gap-1">
                        <a
                          href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1.5 text-[#007AFF] hover:underline"
                        >
                          <Phone className="h-3.5 w-3.5 shrink-0" />
                          {field.value}
                        </a>
                        {zaloUrl && (
                          <a
                            href={zaloUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#007AFF] hover:underline break-all"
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
        <div className="space-y-3 border-t border-black/[0.06] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={`client-notes-${client.id}`}
              className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase"
            >
              Ghi chú tư vấn
            </label>
            <span className="text-[11px] text-[#86868B]">
              Cập nhật danh mục: {formatDateTime(client.lastImportedAt)}
            </span>
          </div>

          <textarea
            id={`client-notes-${client.id}`}
            rows={3}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            placeholder="Ghi chú khẩu vị rủi ro, điểm mua/bán khách đang quan tâm..."
            className="w-full rounded-2xl border-0 bg-[#F5F5F7] px-4 py-3 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none"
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
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] disabled:opacity-50 whitespace-nowrap"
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
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#34C759]/14 px-4 py-1.5 text-xs font-semibold text-[#1E8E3E] transition-colors hover:bg-[#34C759]/22 disabled:opacity-50 whitespace-nowrap"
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
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                client.supportStatus === 'NEEDS_SUPPORT'
                  ? 'bg-black/[0.06] text-[#1D1D1F] hover:bg-black/[0.1]'
                  : 'bg-[#FF3B30]/14 text-[#D70015] hover:bg-[#FF3B30]/22'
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

      {/* Sticky Apple Pill Footer Action Bar */}
      <div className="pb-safe flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-black/[0.06] bg-white/95 px-5 py-3.5 backdrop-blur-xl sm:px-6">
        <div className="flex flex-1 flex-wrap items-center gap-2 sm:flex-none">
          {zaloUrl ? (
            <a
              href={zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={zaloUrl}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] whitespace-nowrap"
            >
              Gửi Zalo
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}

          {formattedPhone ? (
            <a
              href={`tel:${normalizedPhone || client.phone.replace(/\s+/g, '')}`}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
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
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              zaloUrl
                ? 'bg-black/[0.06] text-[#1D1D1F] hover:bg-black/[0.1]'
                : 'bg-[#007AFF] text-white shadow-xs hover:bg-[#0066D6]'
            }`}
          >
            {copiedKey === `care-${client.id}` ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#1E8E3E]" />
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
                  className="min-h-[34px] rounded-full bg-[#FF3B30] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D70015] whitespace-nowrap"
                >
                  Xác nhận xóa
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[34px] rounded-full bg-black/[0.06] px-3.5 py-1.5 text-xs font-semibold text-[#1D1D1F] whitespace-nowrap"
                >
                  Hủy
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#FF3B30]/10 px-3.5 py-1.5 text-xs font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/18 whitespace-nowrap"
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
