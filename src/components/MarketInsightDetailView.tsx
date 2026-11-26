import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  Image as ImageIcon,
  Layers,
  Link2,
  Share2,
  ShieldAlert,
  Trash2,
  Video,
} from 'lucide-react';
import { computePerformanceReport } from '../domain/analytics';
import {
  DATA_SESSION_TAG_LABELS,
  formatInsightSessionDate,
  generateFacebookZaloPost,
  generateVideoScript60to90s,
  getInsightTypeMeta,
  isSectionEnabledForType,
  resolveLinkedRecommendations,
  SCENARIO_STATUS_LABELS,
} from '../domain/insights';
import { buildInsightShareUrl } from '../domain/routes';
import { calculateReturnPct } from '../domain/rules';
import {
  MarketInsight,
  Recommendation,
  ScenarioVerificationStatus,
} from '../domain/types';
import { formatStatusLabel } from '../api';

interface MarketInsightDetailViewProps {
  insight: MarketInsight;
  recommendations: Recommendation[];
  isAdmin: boolean;
  onBack: () => void;
  onEdit: (insight: MarketInsight) => void;
  onDelete: (id: string) => Promise<void>;
  onVerifyScenario: (
    insight: MarketInsight,
    input: {
      status: ScenarioVerificationStatus;
      actualCloseIndex?: number;
      actualIndexChangePct?: number;
      actualSummary?: string;
    }
  ) => Promise<void>;
  onSelectRecommendation: (rec: Recommendation) => void;
  onNotify?: (msg: string) => void;
}

type FormatTab = 'article' | 'social' | 'infographic' | 'video';

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (let idx = 0; idx < words.length; idx++) {
    const word = words[idx];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        let finalLine = current;
        for (let j = idx + 1; j < words.length; j++) {
          const next = `${finalLine} ${words[j]}`;
          if (ctx.measureText(next).width <= maxWidth - 18) {
            finalLine = next;
          } else {
            finalLine = `${finalLine}...`;
            break;
          }
        }
        lines.push(finalLine);
        return lines;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const MarketInsightDetailView: React.FC<MarketInsightDetailViewProps> = ({
  insight,
  recommendations,
  isAdmin,
  onBack,
  onEdit,
  onDelete,
  onVerifyScenario,
  onSelectRecommendation,
  onNotify,
}) => {
  const [formatTab, setFormatTab] = useState<FormatTab>('article');
  const [copiedKey, setCopiedKey] = useState<'social' | 'video' | 'link' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<ScenarioVerificationStatus>(
    insight.scenarioVerification?.status ?? 'UNVERIFIED'
  );
  const [actualCloseInput, setActualCloseInput] = useState<string>(
    insight.scenarioVerification?.actualCloseIndex
      ? String(insight.scenarioVerification.actualCloseIndex)
      : ''
  );
  const [actualPctInput, setActualPctInput] = useState<string>(
    typeof insight.scenarioVerification?.actualIndexChangePct === 'number'
      ? String(insight.scenarioVerification.actualIndexChangePct)
      : ''
  );
  const [actualSummaryInput, setActualSummaryInput] = useState<string>(
    insight.scenarioVerification?.actualSummary ?? ''
  );
  const [savingVerify, setSavingVerify] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setVerifyStatus(insight.scenarioVerification?.status ?? 'UNVERIFIED');
    setActualCloseInput(
      insight.scenarioVerification?.actualCloseIndex
        ? String(insight.scenarioVerification.actualCloseIndex)
        : ''
    );
    setActualPctInput(
      typeof insight.scenarioVerification?.actualIndexChangePct === 'number'
        ? String(insight.scenarioVerification.actualIndexChangePct)
        : ''
    );
    setActualSummaryInput(insight.scenarioVerification?.actualSummary ?? '');
  }, [insight]);

  const meta = getInsightTypeMeta(insight.type);
  const linkedRecs = useMemo(
    () => resolveLinkedRecommendations(insight, recommendations),
    [insight, recommendations]
  );

  const performanceReport = useMemo(
    () => computePerformanceReport(recommendations),
    [recommendations]
  );

  const shareUrl = useMemo(
    () =>
      typeof window !== 'undefined'
        ? buildInsightShareUrl(window.location.origin, insight.id)
        : `/goc-nhin-thi-truong/${encodeURIComponent(insight.id)}`,
    [insight.id]
  );

  const socialPost = useMemo(
    () => generateFacebookZaloPost(insight, linkedRecs, performanceReport),
    [insight, linkedRecs, performanceReport]
  );

  const socialPostWithLink = useMemo(
    () => `${socialPost}\n\nXem chi tiết bản tin: ${shareUrl}`,
    [socialPost, shareUrl]
  );

  const videoScript = useMemo(
    () => generateVideoScript60to90s(insight, linkedRecs, performanceReport),
    [insight, linkedRecs, performanceReport]
  );

  useEffect(() => {
    if (formatTab !== 'infographic') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, W, H);

    const grad = ctx.createLinearGradient(0, 0, W, 330);
    grad.addColorStop(0, '#0B1F3A');
    grad.addColorStop(1, '#004E8E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 335);

    ctx.fillStyle = '#BAE6FD';
    ctx.font = '700 20px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('HOÀNG DỰ VBSE · MARKET INSIGHTS', 64, 60);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 28px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `${meta.englishName.toUpperCase()} · ${formatInsightSessionDate(insight.sessionDate)}`,
      64,
      106
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 31px "Be Vietnam Pro", Arial, sans-serif';
    const titleLines = wrapCanvasLines(ctx, insight.title, W - 128, 3);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, 64, 158 + idx * 40);
    });

    ctx.fillStyle = '#E0F2FE';
    ctx.font = '600 19px "JetBrains Mono", monospace';
    ctx.fillText(
      `Chốt dữ liệu: ${insight.dataCutoffTime}  ·  Nguồn: ${insight.dataSource}`,
      64,
      302
    );

    drawRoundedRect(ctx, 56, 368, W - 112, 235, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    const snap = insight.indexSnapshot;
    const vnSign = snap.vnIndexChange >= 0 ? '+' : '';
    const vn30Sign = snap.vn30Change >= 0 ? '+' : '';

    const statCols = [
      {
        label: 'VN-INDEX',
        val: snap.vnIndex.toFixed(2),
        sub: `${vnSign}${snap.vnIndexChange.toFixed(2)} (${vnSign}${snap.vnIndexChangePct.toFixed(2)}%)`,
        color: snap.vnIndexChange >= 0 ? '#059669' : '#DC2626',
      },
      {
        label: 'VN30',
        val: snap.vn30.toFixed(2),
        sub: `${vn30Sign}${snap.vn30Change.toFixed(2)} (${vn30Sign}${snap.vn30ChangePct.toFixed(2)}%)`,
        color: snap.vn30Change >= 0 ? '#059669' : '#DC2626',
      },
      {
        label: 'HỖ TRỢ / KHÁNG CỰ',
        val: snap.supportZones,
        sub: `Kháng cự: ${snap.resistanceZones}`,
        color: '#004E8E',
      },
    ];

    statCols.forEach((col, i) => {
      const cx = 90 + i * 320;
      ctx.fillStyle = '#64748B';
      ctx.font = '700 18px "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText(col.label, cx, 420);

      ctx.fillStyle = col.color;
      ctx.font = i === 2 ? '800 32px "JetBrains Mono", monospace' : '800 44px "JetBrains Mono", monospace';
      ctx.fillText(col.val, cx, 480);

      ctx.fillStyle = '#334155';
      ctx.font = '600 19px "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText(col.sub, cx, 526);
    });

    const extraLine = [
      typeof snap.totalLiquidityBillionVnd === 'number'
        ? `Thanh khoản: ${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ`
        : null,
      typeof snap.foreignNetBillionVnd === 'number'
        ? `Khối ngoại: ${snap.foreignNetBillionVnd >= 0 ? '+' : ''}${snap.foreignNetBillionVnd.toLocaleString('vi-VN')} tỷ`
        : null,
      typeof snap.advancersCount === 'number' && typeof snap.declinersCount === 'number'
        ? `Độ rộng: ${snap.advancersCount} tăng / ${snap.declinersCount} giảm`
        : null,
    ]
      .filter(Boolean)
      .join('   ·   ');

    if (extraLine) {
      ctx.fillStyle = '#475569';
      ctx.font = '600 19px "JetBrains Mono", monospace';
      ctx.fillText(extraLine, 90, 578);
    }

    const scenarioW = (W - 136) / 2;
    drawRoundedRect(ctx, 56, 630, scenarioW, 290, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#059669';
    ctx.font = '800 20px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('KỊCH BẢN TÍCH CỰC', 84, 678);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 22px "Be Vietnam Pro", Arial, sans-serif';
    wrapCanvasLines(ctx, insight.positiveScenario.title, scenarioW - 56, 2).forEach(
      (line, idx) => ctx.fillText(line, 84, 718 + idx * 30)
    );

    ctx.fillStyle = '#334155';
    ctx.font = '500 20px "Be Vietnam Pro", Arial, sans-serif';
    wrapCanvasLines(
      ctx,
      `Điều kiện: ${insight.positiveScenario.triggerCondition}`,
      scenarioW - 56,
      3
    ).forEach((line, idx) => ctx.fillText(line, 84, 788 + idx * 28));

    ctx.fillStyle = '#059669';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(`Mục tiêu: ${insight.positiveScenario.targetZone}`, 84, 892);

    const negX = 56 + scenarioW + 24;
    drawRoundedRect(ctx, negX, 630, scenarioW, 290, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#FECACA';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#DC2626';
    ctx.font = '800 20px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('KỊCH BẢN TIÊU CỰC', negX + 28, 678);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 22px "Be Vietnam Pro", Arial, sans-serif';
    wrapCanvasLines(ctx, insight.negativeScenario.title, scenarioW - 56, 2).forEach(
      (line, idx) => ctx.fillText(line, negX + 28, 718 + idx * 30)
    );

    ctx.fillStyle = '#334155';
    ctx.font = '500 20px "Be Vietnam Pro", Arial, sans-serif';
    wrapCanvasLines(
      ctx,
      `Điều kiện: ${insight.negativeScenario.triggerCondition}`,
      scenarioW - 56,
      3
    ).forEach((line, idx) => ctx.fillText(line, negX + 28, 788 + idx * 28));

    ctx.fillStyle = '#DC2626';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(`Vùng kiểm định: ${insight.negativeScenario.targetZone}`, negX + 28, 892);

    drawRoundedRect(ctx, 56, 948, W - 112, 254, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#004E8E';
    ctx.font = '800 21px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('CHIẾN LƯỢC GIAO DỊCH & CỔ PHIẾU LIÊN KẾT', 88, 996);

    ctx.fillStyle = '#1E293B';
    ctx.font = '500 23px "Be Vietnam Pro", Arial, sans-serif';
    wrapCanvasLines(ctx, insight.tradingStrategy, W - 176, 3).forEach(
      (line, idx) => ctx.fillText(line, 88, 1042 + idx * 34)
    );

    const tickerStrip =
      linkedRecs.length > 0
        ? linkedRecs
            .slice(0, 4)
            .map((r) => `${r.ticker} (${r.action} · ${r.currentPrice.toFixed(2)} | MT ${r.targetPrice.toFixed(2)})`)
            .join('   ·   ')
        : 'Theo dõi sát các vùng hỗ trợ/kháng cự trọng yếu';
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 19px "JetBrains Mono", monospace';
    ctx.fillText(tickerStrip, 88, 1172);

    ctx.fillStyle = '#0B1F3A';
    ctx.fillRect(0, H - 110, W, 110);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 21px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `Hoàng Dự VBSE · Tác giả: ${insight.author}`,
      64,
      H - 64
    );

    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 18px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `${DATA_SESSION_TAG_LABELS[insight.dataSessionTag]} · Nhận định phục vụ quản trị danh mục đầu tư.`,
      64,
      H - 28
    );
  }, [formatTab, insight, linkedRecs, meta]);

  const handleCopy = async (text: string, key: 'social' | 'video' | 'link') => {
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
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2500);
    if (key === 'link') {
      onNotify?.(`Đã sao chép link bài viết: ${text}`);
    }
  };

  const handleDownloadInfographic = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.download = `HoangDu_${insight.type}_${insight.sessionDate}_1080x1350.png`;
    a.href = url;
    a.click();
  };

  const handleSaveVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVerify(true);
    try {
      const parsedClose = Number(actualCloseInput);
      const parsedPct = actualPctInput.trim() === '' ? undefined : Number(actualPctInput);
      await onVerifyScenario(insight, {
        status: verifyStatus,
        actualCloseIndex:
          Number.isFinite(parsedClose) && parsedClose > 0 ? parsedClose : undefined,
        actualIndexChangePct:
          typeof parsedPct === 'number' && Number.isFinite(parsedPct)
            ? parsedPct
            : undefined,
        actualSummary: actualSummaryInput.trim(),
      });
      setVerifyOpen(false);
    } finally {
      setSavingVerify(false);
    }
  };

  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDeleteClick = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await onDelete(insight.id);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : 'Không thể xóa bản tin lúc này. Vui lòng thử lại.'
      );
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  const snap = insight.indexSnapshot;
  const vnUp = snap.vnIndexChange >= 0;
  const vn30Up = snap.vn30Change >= 0;
  const svStatus = insight.scenarioVerification?.status ?? 'UNVERIFIED';

  const narrativeSections: Array<{
    key: Parameters<typeof isSectionEnabledForType>[1];
    title: string;
    content: string;
  }> = [
    {
      key: 'macroGlobalVietnam',
      title: 'Vĩ mô Việt Nam và thế giới',
      content: insight.macroGlobalVietnam,
    },
    {
      key: 'vnIndexVn30',
      title: 'Diễn biến chỉ số VN-Index và VN30',
      content: insight.vnIndexVn30Analysis,
    },
    {
      key: 'liquidityBreadth',
      title: 'Thanh khoản và độ rộng thị trường',
      content: insight.liquidityBreadthAnalysis,
    },
    {
      key: 'sectorFlowForeign',
      title: 'Dòng tiền nhóm ngành và giao dịch khối ngoại',
      content: insight.sectorFlowForeignAnalysis,
    },
    {
      key: 'supportResistance',
      title: 'Vùng hỗ trợ / kháng cự kỹ thuật',
      content: insight.supportResistanceNote,
    },
    {
      key: 'tradingStrategy',
      title: 'Chiến lược giao dịch hành động',
      content: insight.tradingStrategy,
    },
    {
      key: 'recommendationReview',
      title: 'Đánh giá cổ phiếu trong danh mục khuyến nghị',
      content: insight.recommendationReviewNote,
    },
    {
      key: 'upcomingEvents',
      title: 'Sự kiện kinh tế & Lịch trình sắp tới',
      content: insight.upcomingEvents,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="vbse-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại Góc nhìn thị trường
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy(shareUrl, 'link')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#004E8E]/25 bg-[#EFF6FF] px-3.5 py-1.5 text-xs font-semibold text-[#004E8E] transition-colors hover:bg-[#004E8E] hover:text-white whitespace-nowrap"
          >
            {copiedKey === 'link' ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Đã sao chép link</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                Sao chép link bài viết
              </>
            )}
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setVerifyOpen((v) => !v)}
                className="vbse-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#004E8E]" />
                Đối chiếu kịch bản
              </button>
              <button
                type="button"
                onClick={() => onEdit(insight)}
                className="vbse-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Chỉnh sửa bản tin
              </button>
              {confirmDelete ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteClick}
                    className="min-h-[38px] rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    {deleting ? 'Đang xóa...' : 'Xác nhận xóa'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="vbse-btn-secondary min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700"
        >
          {deleteError}
        </div>
      )}

      {/* Header & Data Cutoff Disclosure */}
      <section className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-1.5 text-xs text-slate-500 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#004E8E]">
              {meta.shortLabel}
            </span>
            <span className="font-semibold text-slate-700">
              {meta.englishName} ({insight.scheduledWindow})
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Tác giả: <strong className="text-slate-700">{insight.author}</strong>
              {insight.authorRole ? ` (${insight.authorRole})` : ''}
            </span>
          </div>

          <div className="font-mono-num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1 text-slate-500">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              Phiên {formatInsightSessionDate(insight.sessionDate)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
              <Clock className="h-3.5 w-3.5 text-[#004E8E]" />
              Chốt dữ liệu: {insight.dataCutoffTime}
            </span>
          </div>
        </div>

        <h1 className="font-display text-xl leading-snug font-extrabold tracking-tight text-[#0F172A] sm:text-2xl">
          {insight.title}
        </h1>
        <p className="text-sm leading-relaxed text-slate-600 sm:text-[15px]">{insight.summary}</p>

        {/* Source & Session Tag Disclosure */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
            insight.dataSessionTag === 'TRONG_PHIEN'
              ? 'border-amber-200 bg-amber-50/70 text-amber-900'
              : 'border-slate-200/80 bg-slate-50/70 text-slate-600'
          }`}
        >
          <div className="flex items-start gap-2 font-medium sm:items-center">
            {insight.dataSessionTag === 'TRONG_PHIEN' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 sm:mt-0" />
            ) : (
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#004E8E] sm:mt-0" />
            )}
            <span>
              {DATA_SESSION_TAG_LABELS[insight.dataSessionTag]} — Chốt lúc{' '}
              <strong className="font-mono-num text-[#0F172A]">{insight.dataCutoffTime}</strong>
              {insight.dataSessionTag === 'TRONG_PHIEN'
                ? ' (Không dùng số liệu tạm tính trong phiên làm kết quả đóng cửa).'
                : ''}
            </span>
          </div>
          <span className="font-mono-num font-semibold text-[#0F172A]">
            Nguồn: {insight.dataSource}
          </span>
        </div>

        {/* Multi-Format Segmented Control */}
        <div className="border-t border-slate-100 pt-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              Định dạng xuất bản
            </span>
            <div className="vbse-segmented no-scrollbar inline-flex w-full items-center gap-0.5 overflow-x-auto rounded-xl p-1 lg:w-fit">
              <button
                type="button"
                onClick={() => setFormatTab('article')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'article'
                    ? 'bg-white text-[#004E8E] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Bài viết Website
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('social')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'social'
                    ? 'bg-white text-[#004E8E] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Share2 className="h-3.5 w-3.5" />
                Facebook / Zalo
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('infographic')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'infographic'
                    ? 'bg-white text-[#004E8E] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Infographic 4:5
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('video')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'video'
                    ? 'bg-white text-[#004E8E] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Video className="h-3.5 w-3.5" />
                Video 60–90s
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Admin Inline Scenario Verification Panel */}
      {isAdmin && verifyOpen && (
        <form
          onSubmit={handleSaveVerification}
          className="vbse-card space-y-4 rounded-2xl border-[#004E8E]/30 p-5 sm:p-6"
        >
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Cập nhật đối chiếu Kịch bản thị trường (Market Scenario Tracker)
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Nhập số liệu đóng cửa thực tế và tóm tắt diễn biến. Nếu thiếu số liệu thực tế, hệ thống giữ nguyên trạng thái Chưa xác minh.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Kết quả đối chiếu
              </label>
              <select
                value={verifyStatus}
                onChange={(e) =>
                  setVerifyStatus(e.target.value as ScenarioVerificationStatus)
                }
                className="fin-input min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A] focus:outline-none"
              >
                <option value="UNVERIFIED">Chưa xác minh</option>
                <option value="POSITIVE_HIT">Khớp kịch bản tích cực</option>
                <option value="NEGATIVE_HIT">Khớp kịch bản tiêu cực</option>
                <option value="NEUTRAL">Diễn biến đi ngang / trung tính</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                VN-Index đóng cửa thực tế
              </label>
              <input
                type="number"
                step="0.01"
                value={actualCloseInput}
                onChange={(e) => setActualCloseInput(e.target.value)}
                placeholder="VD: 1276.40"
                className="fin-input font-mono-num min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Biến động thực tế (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={actualPctInput}
                onChange={(e) => setActualPctInput(e.target.value)}
                placeholder="VD: +0.63"
                className="fin-input font-mono-num min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Diễn biến đối chiếu thực tế
            </label>
            <textarea
              rows={2}
              value={actualSummaryInput}
              onChange={(e) => setActualSummaryInput(e.target.value)}
              placeholder="Ghi chú lại thực tế thị trường cuối phiên (ít nhất 6 ký tự để xác minh)..."
              className="fin-input w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#0F172A] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setVerifyOpen(false)}
              className="vbse-btn-secondary min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-semibold"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={savingVerify}
              className="vbse-btn-primary min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              {savingVerify ? 'Đang lưu...' : 'Lưu đối chiếu kịch bản'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: FULL WEBSITE ARTICLE */}
      {formatTab === 'article' && (
        <div className="space-y-5">
          {/* Index Snapshot Bento Strip */}
          <section className="vbse-card grid grid-cols-2 divide-y divide-slate-200/80 overflow-hidden rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4 sm:p-5">
              <div className="text-[11px] font-semibold text-slate-500">VN-Index</div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-[#0F172A] sm:text-2xl">
                {snap.vnIndex.toFixed(2)}
              </div>
              <div
                className={`font-mono-num mt-1 text-xs font-bold ${
                  vnUp ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {vnUp ? '+' : ''}
                {snap.vnIndexChange.toFixed(2)} ({vnUp ? '+' : ''}
                {snap.vnIndexChangePct.toFixed(2)}%)
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] font-semibold text-slate-500">VN30</div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-[#0F172A] sm:text-2xl">
                {snap.vn30.toFixed(2)}
              </div>
              <div
                className={`font-mono-num mt-1 text-xs font-bold ${
                  vn30Up ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {vn30Up ? '+' : ''}
                {snap.vn30Change.toFixed(2)} ({vn30Up ? '+' : ''}
                {snap.vn30ChangePct.toFixed(2)}%)
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] font-semibold text-slate-500">
                Thanh khoản &amp; Khối ngoại
              </div>
              <div className="font-mono-num mt-1 text-lg font-extrabold text-[#0F172A]">
                {typeof snap.totalLiquidityBillionVnd === 'number'
                  ? `${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ`
                  : 'Chưa ghi nhận'}
              </div>
              <div className="font-mono-num mt-1 text-xs text-slate-500">
                {typeof snap.foreignNetBillionVnd === 'number'
                  ? `Khối ngoại: ${snap.foreignNetBillionVnd >= 0 ? '+' : ''}${snap.foreignNetBillionVnd.toLocaleString('vi-VN')} tỷ`
                  : 'Độ rộng: Theo dõi đầu phiên'}
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] font-semibold text-slate-500">
                Hỗ trợ / Kháng cự
              </div>
              <div className="font-mono-num mt-1 text-sm font-extrabold text-[#004E8E] sm:text-base">
                HT: {snap.supportZones}
              </div>
              <div className="font-mono-num mt-1 text-xs font-bold text-[#0F172A]">
                KC: {snap.resistanceZones}
              </div>
            </div>
          </section>

          {/* Scenarios Tracker Section */}
          <section className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold tracking-tight text-[#0F172A]">
                  Kịch bản thị trường &amp; Đối chiếu thực tế
                </h2>
                {isAdmin && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Hai kịch bản hành động theo điều kiện kích hoạt rõ ràng.
                  </p>
                )}
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  svStatus === 'POSITIVE_HIT'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                    : svStatus === 'NEGATIVE_HIT'
                      ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                      : svStatus === 'NEUTRAL'
                        ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-500/25'
                        : 'bg-slate-100 text-slate-600'
                }`}
              >
                {svStatus === 'UNVERIFIED' ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {SCENARIO_STATUS_LABELS[svStatus]}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-emerald-200 border-l-4 border-l-emerald-600 bg-emerald-50/35 p-4">
                <div className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                  Kịch bản tích cực
                </div>
                <div className="text-sm font-bold text-[#0F172A]">
                  {insight.positiveScenario.title}
                </div>
                <div className="text-sm leading-relaxed text-slate-700">
                  <span className="font-semibold text-[#0F172A]">Điều kiện: </span>
                  {insight.positiveScenario.triggerCondition}
                </div>
                <div className="font-mono-num text-xs font-bold text-emerald-700">
                  Vùng mục tiêu: {insight.positiveScenario.targetZone}
                </div>
                <div className="text-sm leading-relaxed text-slate-600">
                  <span className="font-semibold text-[#0F172A]">Hành động: </span>
                  {insight.positiveScenario.actionPlan}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-rose-200 border-l-4 border-l-rose-600 bg-rose-50/35 p-4">
                <div className="text-[11px] font-bold tracking-wider text-rose-800 uppercase">
                  Kịch bản tiêu cực
                </div>
                <div className="text-sm font-bold text-[#0F172A]">
                  {insight.negativeScenario.title}
                </div>
                <div className="text-sm leading-relaxed text-slate-700">
                  <span className="font-semibold text-[#0F172A]">Điều kiện: </span>
                  {insight.negativeScenario.triggerCondition}
                </div>
                <div className="font-mono-num text-xs font-bold text-rose-600">
                  Vùng kiểm định: {insight.negativeScenario.targetZone}
                </div>
                <div className="text-sm leading-relaxed text-slate-600">
                  <span className="font-semibold text-[#0F172A]">Hành động: </span>
                  {insight.negativeScenario.actionPlan}
                </div>
              </div>
            </div>

            {insight.scenarioVerification?.status !== 'UNVERIFIED' &&
              insight.scenarioVerification?.actualSummary && (
                <div className="space-y-1 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-sm leading-relaxed text-[#0F172A]">
                  <div className="font-bold text-[#0F172A]">
                    Kết quả đối chiếu thực tế
                    {typeof insight.scenarioVerification.actualCloseIndex === 'number'
                      ? ` · VN-Index đóng cửa ${insight.scenarioVerification.actualCloseIndex.toFixed(2)}`
                      : ''}
                    {typeof insight.scenarioVerification.actualIndexChangePct === 'number'
                      ? ` (${insight.scenarioVerification.actualIndexChangePct >= 0 ? '+' : ''}${insight.scenarioVerification.actualIndexChangePct.toFixed(2)}%)`
                      : ''}
                  </div>
                  <p className="text-slate-600">{insight.scenarioVerification.actualSummary}</p>
                </div>
              )}
          </section>

          {/* Dynamic Narrative Sections */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {narrativeSections
              .filter(
                (sec) =>
                  isSectionEnabledForType(insight.type, sec.key) &&
                  sec.content.trim().length > 0
              )
              .map((sec) => (
                <div key={sec.key} className="vbse-card space-y-2 rounded-2xl p-5">
                  <h3 className="font-display text-sm font-bold tracking-wide text-[#004E8E] uppercase">
                    {sec.title}
                  </h3>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[#0F172A] sm:text-[15px]">
                    {sec.content}
                  </p>
                </div>
              ))}
          </section>

          {/* Weekly Recommendation Performance Auto-Summary */}
          {isSectionEnabledForType(insight.type, 'recommendationPerformance') && (
            <section className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6">
              <div>
                <h2 className="font-display text-base font-bold tracking-tight text-[#0F172A]">
                  Thống kê hiệu suất khuyến nghị
                </h2>
                {isAdmin && (
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    Dữ liệu tổng hợp trực tiếp từ danh mục khuyến nghị Hoàng Dự VBSE.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-4">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Tổng khuyến nghị
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-extrabold text-[#0F172A]">
                    {performanceReport.overview.total}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {performanceReport.overview.open} đang mở · {performanceReport.overview.targetHit} đạt mục tiêu
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Tỷ lệ thành công
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-extrabold text-emerald-700">
                    {performanceReport.overview.winRatePct.toFixed(1)}%
                  </div>
                  {isAdmin && (
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Trên các vị thế đã đóng
                    </div>
                  )}
                </div>

                <div className="p-4">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Lợi nhuận trung bình
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-extrabold text-[#004E8E]">
                    {performanceReport.overview.avgReturnPct >= 0 ? '+' : ''}
                    {performanceReport.overview.avgReturnPct.toFixed(2)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Payoff: {performanceReport.overview.payoffRatio.toFixed(2)}x
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Mã nổi bật nhất
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-extrabold text-[#0F172A]">
                    {performanceReport.overview.bestTicker ?? '—'}
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs font-bold text-emerald-700">
                    {performanceReport.overview.bestReturnPct !== null
                      ? `+${performanceReport.overview.bestReturnPct.toFixed(2)}%`
                      : ''}
                  </div>
                </div>
              </div>

              {insight.weeklyPerformanceNote && (
                <p className="text-[15px] leading-relaxed text-[#0F172A]">
                  {insight.weeklyPerformanceNote}
                </p>
              )}
            </section>
          )}

          {/* Connected Stock Recommendations */}
          <section className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6">
            <div>
              <h2 className="font-display flex items-center gap-2 text-base font-bold tracking-tight text-[#0F172A]">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#004E8E]">
                  <Layers className="h-3.5 w-3.5" />
                </span>
                Cổ phiếu khuyến nghị liên kết trực tiếp
              </h2>
              {isAdmin && (
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Giá hiện tại, vùng mua, mục tiêu và cắt lỗ được đồng bộ tự động từ danh sách Khuyến nghị.
                </p>
              )}
            </div>

            {linkedRecs.length === 0 ? (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-sm text-slate-500">
                Bản tin này chưa gắn mã cổ phiếu khuyến nghị cụ thể.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {linkedRecs.map((rec) => {
                  const ret = calculateReturnPct(
                    rec.action,
                    rec.basePrice,
                    rec.currentPrice
                  );
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => onSelectRecommendation(rec)}
                      className="min-h-[44px] rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-[#004E8E]/35 hover:bg-white"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-base font-extrabold text-[#0F172A]">
                              {rec.ticker}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                                rec.action === 'MUA'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {rec.action}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                            {rec.companyName}
                          </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </div>

                      <div className="font-mono-num mt-3 grid grid-cols-2 gap-2.5 border-t border-slate-200/70 pt-3 text-xs">
                        <div>
                          <div className="text-[11px] text-slate-500">Hiện tại</div>
                          <div className="font-bold text-[#0F172A]">
                            {rec.currentPrice.toFixed(2)}{' '}
                            <span
                              className={
                                ret >= 0 ? 'text-emerald-700' : 'text-rose-600'
                              }
                            >
                              ({ret >= 0 ? '+' : ''}
                              {ret.toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Trạng thái</div>
                          <div className="font-bold text-[#004E8E]">
                            {formatStatusLabel(rec.status)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Mục tiêu</div>
                          <div className="font-bold text-emerald-700">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Cắt lỗ</div>
                          <div className="font-bold text-rose-600">
                            {rec.stopLossPrice.toFixed(2)}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: FACEBOOK / ZALO SUMMARY */}
      {formatTab === 'social' && (
        <section className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-[#0F172A]">
                Bản tóm tắt đăng Facebook / Zalo
              </h2>
              {isAdmin && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  Định dạng sẵn cấu trúc rõ ràng kèm mốc thời gian chốt số liệu, nguồn dữ liệu và cổ phiếu liên kết.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(socialPostWithLink, 'social')}
              className="vbse-btn-primary inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap sm:w-auto"
            >
              {copiedKey === 'social' ? (
                <>
                  <Check className="h-4 w-4" />
                  Đã sao chép nội dung
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Sao chép bài Facebook / Zalo
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-[#004E8E]/20 bg-[#EFF6FF]/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-[11px] font-bold tracking-wider text-[#004E8E] uppercase">
                Đường link chia sẻ trực tiếp bài viết
              </div>
              <div className="font-mono-num mt-0.5 truncate text-xs font-semibold text-[#0F172A]">
                {shareUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(shareUrl, 'link')}
              className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#004E8E] shadow-2xs transition-colors hover:bg-[#004E8E] hover:text-white whitespace-nowrap"
            >
              {copiedKey === 'link' ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Đã sao chép link
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Sao chép link
                </>
              )}
            </button>
          </div>

          <pre className="whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 font-sans text-[15px] leading-relaxed text-[#0F172A] sm:p-5 sm:text-sm">
            {socialPostWithLink}
          </pre>
        </section>
      )}

      {/* TAB 3: INFOGRAPHIC 4:5 (1080 x 1350) */}
      {formatTab === 'infographic' && (
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6">
          <div className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6 lg:col-span-4">
            <h2 className="font-display text-base font-bold tracking-tight text-[#0F172A]">
              Xuất Infographic 4:5 (1080 × 1350)
            </h2>
            {isAdmin && (
              <p className="text-sm leading-relaxed text-slate-600 sm:text-xs">
                Tự động trình bày điểm số VN-Index, VN30, vùng hỗ trợ/kháng cự, hai kịch bản, chiến lược và cổ phiếu liên kết theo chuẩn tỷ lệ chia sẻ trên Facebook và Zalo.
              </p>
            )}
            <div className="divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 text-xs">
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-slate-600">Thời điểm chốt</span>
                <strong className="font-mono-num text-[#0F172A]">
                  {insight.dataCutoffTime}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-slate-600">Nguồn dữ liệu</span>
                <strong className="text-right text-[#0F172A]">{insight.dataSource}</strong>
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-slate-600">Kích thước PNG</span>
                <strong className="font-mono-num text-[#0F172A]">
                  1080 × 1350 px
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadInfographic}
              className="vbse-btn-primary inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold"
            >
              <Download className="h-4 w-4" />
              Tải xuống ảnh Infographic PNG
            </button>
          </div>

          <div className="vbse-card flex items-center justify-center rounded-2xl bg-slate-50/50 p-4 sm:p-6 lg:col-span-8">
            <canvas
              ref={canvasRef}
              data-testid="market-insight-infographic-canvas"
              className="h-auto max-h-[680px] w-full max-w-[540px] rounded-xl bg-white shadow-lg ring-1 ring-slate-200"
            />
          </div>
        </section>
      )}

      {/* TAB 4: 60-90s VIDEO VOICEOVER SCRIPT */}
      {formatTab === 'video' && (
        <section className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-[#0F172A]">
                Kịch bản lời đọc Video ngắn (60–90 giây)
              </h2>
              {isAdmin && (
                <p className="font-mono-num mt-0.5 text-xs text-slate-500">
                  Độ dài: {videoScript.wordCount} từ · Thời lượng đọc ước tính:{' '}
                  <strong className="text-[#004E8E]">
                    {videoScript.estimatedSeconds} giây
                  </strong>{' '}
                  (Phù hợp TikTok, Reels &amp; YouTube Shorts)
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleCopy(videoScript.script, 'video')}
              className="vbse-btn-primary inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap sm:w-auto"
            >
              {copiedKey === 'video' ? (
                <>
                  <Check className="h-4 w-4" />
                  Đã sao chép lời đọc
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Sao chép kịch bản Video
                </>
              )}
            </button>
          </div>

          <pre className="whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 font-sans text-[15px] leading-relaxed text-[#0F172A] sm:p-5 sm:text-sm">
            {videoScript.script}
          </pre>
        </section>
      )}
    </div>
  );
};
