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
        // Fill final line and append ellipsis if truncated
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

  // Admin Scenario Verification state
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

  // Render 4:5 (1080 x 1350) Market Insight Infographic on Canvas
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

    // 1. Background
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, W, H);

    // 2. Institutional Header Band
    const grad = ctx.createLinearGradient(0, 0, W, 330);
    grad.addColorStop(0, '#002F57');
    grad.addColorStop(1, '#005A9C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 335);

    ctx.fillStyle = '#BAE6FD';
    ctx.font = '700 20px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('HOÀNG DỰ INVESTMENT TRACKER · MARKET INSIGHTS', 64, 60);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 28px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `${meta.englishName.toUpperCase()} · ${formatInsightSessionDate(insight.sessionDate)}`,
      64,
      106
    );

    // Headline wrapped cleanly with room for 3 lines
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

    // 3. Index Metrics Card
    drawRoundedRect(ctx, 56, 368, W - 112, 235, 22);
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
        color: snap.vnIndexChange >= 0 ? '#059669' : '#E11D48',
      },
      {
        label: 'VN30',
        val: snap.vn30.toFixed(2),
        sub: `${vn30Sign}${snap.vn30Change.toFixed(2)} (${vn30Sign}${snap.vn30ChangePct.toFixed(2)}%)`,
        color: snap.vn30Change >= 0 ? '#059669' : '#E11D48',
      },
      {
        label: 'HỖ TRỢ / KHÁNG CỰ',
        val: snap.supportZones,
        sub: `Kháng cự: ${snap.resistanceZones}`,
        color: '#005A9C',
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

    // 4. Two Scenarios Cards
    const scenarioW = (W - 136) / 2;
    // Positive Scenario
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

    // Negative Scenario
    const negX = 56 + scenarioW + 24;
    drawRoundedRect(ctx, negX, 630, scenarioW, 290, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#FECDD3';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#E11D48';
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

    ctx.fillStyle = '#E11D48';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(`Vùng kiểm định: ${insight.negativeScenario.targetZone}`, negX + 28, 892);

    // 5. Trading Strategy & Linked Tickers Card
    drawRoundedRect(ctx, 56, 948, W - 112, 254, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#005A9C';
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

    // 6. Footer Band
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, H - 110, W, 110);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 21px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `Hoàng Dự Investment Tracker · Tác giả: ${insight.author}`,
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
      {/* Top Apple Pill Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại Góc nhìn thị trường
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy(shareUrl, 'link')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#007AFF]/10 px-4 py-2 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/18 whitespace-nowrap"
          >
            {copiedKey === 'link' ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#1E8E3E]" />
                <span className="text-[#1E8E3E]">Đã sao chép link</span>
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
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#007AFF]/12 px-4 py-2 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/20 whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Đối chiếu kịch bản
              </button>
              <button
                type="button"
                onClick={() => onEdit(insight)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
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
                    className="min-h-[38px] rounded-full bg-[#FF3B30] px-4 py-2 text-xs font-bold text-white hover:bg-[#D70015] disabled:opacity-50 whitespace-nowrap"
                  >
                    {deleting ? 'Đang xóa...' : 'Xác nhận xóa'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[38px] rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] whitespace-nowrap"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#FF3B30]/12 px-4 py-2 text-xs font-semibold text-[#D70015] hover:bg-[#FF3B30]/20 whitespace-nowrap"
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
          className="rounded-2xl bg-[#FF3B30]/10 px-4 py-3 text-xs font-semibold text-[#D70015]"
        >
          {deleteError}
        </div>
      )}

      {/* Header & Data Cutoff Disclosure */}
      <section className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6">
        <div className="flex flex-col gap-1.5 text-xs text-[#6E6E73] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#007AFF]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#007AFF]">
              {meta.shortLabel}
            </span>
            <span className="font-semibold text-[#1D1D1F]">
              {meta.englishName} ({insight.scheduledWindow})
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Tác giả: {insight.author}
              {insight.authorRole ? ` (${insight.authorRole})` : ''}
            </span>
          </div>

          <div className="font-mono-num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1 text-[#6E6E73]">
              <Calendar className="h-3.5 w-3.5 text-[#86868B]" />
              Phiên {formatInsightSessionDate(insight.sessionDate)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-[#1D1D1F]">
              <Clock className="h-3.5 w-3.5 text-[#007AFF]" />
              Chốt dữ liệu: {insight.dataCutoffTime}
            </span>
          </div>
        </div>

        <h1 className="font-display text-xl leading-snug font-extrabold tracking-tight text-[#1D1D1F] sm:text-2xl">
          {insight.title}
        </h1>
        <p className="text-sm leading-relaxed text-[#6E6E73] sm:text-[15px]">{insight.summary}</p>

        {/* Source & Session Tag Disclosure */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs leading-relaxed ${
            insight.dataSessionTag === 'TRONG_PHIEN'
              ? 'bg-[#FF9500]/12 text-[#9A3412]'
              : 'bg-[#F5F5F7] text-[#6E6E73]'
          }`}
        >
          <div className="flex items-start gap-2 font-medium sm:items-center">
            {insight.dataSessionTag === 'TRONG_PHIEN' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF9500] sm:mt-0" />
            ) : (
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#007AFF] sm:mt-0" />
            )}
            <span>
              {DATA_SESSION_TAG_LABELS[insight.dataSessionTag]} — Chốt lúc{' '}
              <strong className="font-mono-num text-[#1D1D1F]">{insight.dataCutoffTime}</strong>
              {insight.dataSessionTag === 'TRONG_PHIEN'
                ? ' (Không dùng số liệu tạm tính trong phiên làm kết quả đóng cửa).'
                : ''}
            </span>
          </div>
          <span className="font-mono-num font-semibold text-[#1D1D1F]">
            Nguồn: {insight.dataSource}
          </span>
        </div>

        {/* Multi-Format Apple Segmented Control */}
        <div className="border-t border-black/[0.06] pt-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <span className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
              Định dạng xuất bản
            </span>
            <div className="no-scrollbar inline-flex w-full items-center gap-0.5 overflow-x-auto rounded-[12px] bg-[#F2F2F7] p-1 lg:w-fit">
              <button
                type="button"
                onClick={() => setFormatTab('article')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'article'
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Bài viết Website
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('social')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'social'
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <Share2 className="h-3.5 w-3.5" />
                Facebook / Zalo
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('infographic')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'infographic'
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Infographic 4:5
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('video')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'video'
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
          className="apple-widget space-y-4 rounded-[24px] p-5 ring-1 ring-[#007AFF]/20 sm:p-6"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#1D1D1F]">
                Cập nhật đối chiếu Kịch bản thị trường (Market Scenario Tracker)
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[#86868B]">
                Nhập số liệu đóng cửa thực tế và tóm tắt diễn biến. Nếu thiếu số liệu thực tế, hệ thống giữ nguyên trạng thái Chưa xác minh.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                Kết quả đối chiếu
              </label>
              <select
                value={verifyStatus}
                onChange={(e) =>
                  setVerifyStatus(e.target.value as ScenarioVerificationStatus)
                }
                className="min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2 text-base font-semibold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
              >
                <option value="UNVERIFIED">Chưa xác minh</option>
                <option value="POSITIVE_HIT">Khớp kịch bản tích cực</option>
                <option value="NEGATIVE_HIT">Khớp kịch bản tiêu cực</option>
                <option value="NEUTRAL">Diễn biến đi ngang / trung tính</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                VN-Index đóng cửa thực tế
              </label>
              <input
                type="number"
                step="0.01"
                value={actualCloseInput}
                onChange={(e) => setActualCloseInput(e.target.value)}
                placeholder="VD: 1276.40"
                className="font-mono-num min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2 text-base text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                Biến động thực tế (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={actualPctInput}
                onChange={(e) => setActualPctInput(e.target.value)}
                placeholder="VD: +0.63"
                className="font-mono-num min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2 text-base text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
              Diễn biến đối chiếu thực tế
            </label>
            <textarea
              rows={2}
              value={actualSummaryInput}
              onChange={(e) => setActualSummaryInput(e.target.value)}
              placeholder="Ghi chú lại thực tế thị trường cuối phiên (ít nhất 6 ký tự để xác minh)..."
              className="w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base leading-relaxed text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setVerifyOpen(false)}
              className="min-h-[40px] rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1]"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={savingVerify}
              className="min-h-[40px] rounded-full bg-[#007AFF] px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] disabled:opacity-50"
            >
              {savingVerify ? 'Đang lưu...' : 'Lưu đối chiếu kịch bản'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: FULL WEBSITE ARTICLE */}
      {formatTab === 'article' && (
        <div className="space-y-5">
          {/* Index Snapshot Apple Bento Strip */}
          <section className="apple-widget grid grid-cols-2 divide-y divide-black/[0.06] overflow-hidden rounded-[24px] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4 sm:p-5">
              <div className="text-[11px] font-semibold text-[#86868B]">VN-Index</div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-[#1D1D1F] sm:text-2xl">
                {snap.vnIndex.toFixed(2)}
              </div>
              <div
                className={`font-mono-num mt-1 text-xs font-bold ${
                  vnUp ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                }`}
              >
                {vnUp ? '+' : ''}
                {snap.vnIndexChange.toFixed(2)} ({vnUp ? '+' : ''}
                {snap.vnIndexChangePct.toFixed(2)}%)
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] font-semibold text-[#86868B]">VN30</div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-[#1D1D1F] sm:text-2xl">
                {snap.vn30.toFixed(2)}
              </div>
              <div
                className={`font-mono-num mt-1 text-xs font-bold ${
                  vn30Up ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                }`}
              >
                {vn30Up ? '+' : ''}
                {snap.vn30Change.toFixed(2)} ({vn30Up ? '+' : ''}
                {snap.vn30ChangePct.toFixed(2)}%)
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] font-semibold text-[#86868B]">
                Thanh khoản &amp; Khối ngoại
              </div>
              <div className="font-mono-num mt-1 text-lg font-extrabold text-[#1D1D1F]">
                {typeof snap.totalLiquidityBillionVnd === 'number'
                  ? `${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ`
                  : 'Chưa ghi nhận'}
              </div>
              <div className="font-mono-num mt-1 text-xs text-[#6E6E73]">
                {typeof snap.foreignNetBillionVnd === 'number'
                  ? `Khối ngoại: ${snap.foreignNetBillionVnd >= 0 ? '+' : ''}${snap.foreignNetBillionVnd.toLocaleString('vi-VN')} tỷ`
                  : 'Độ rộng: Theo dõi đầu phiên'}
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] font-semibold text-[#86868B]">
                Hỗ trợ / Kháng cự
              </div>
              <div className="font-mono-num mt-1 text-sm font-extrabold text-[#007AFF] sm:text-base">
                HT: {snap.supportZones}
              </div>
              <div className="font-mono-num mt-1 text-xs font-bold text-[#1D1D1F]">
                KC: {snap.resistanceZones}
              </div>
            </div>
          </section>

          {/* Scenarios Tracker Section */}
          <section className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F]">
                  Kịch bản thị trường &amp; Đối chiếu thực tế
                </h2>
                {isAdmin && (
                  <p className="mt-0.5 text-xs text-[#86868B]">
                    Hai kịch bản hành động theo điều kiện kích hoạt rõ ràng.
                  </p>
                )}
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  svStatus === 'POSITIVE_HIT'
                    ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                    : svStatus === 'NEGATIVE_HIT'
                      ? 'bg-[#FF3B30]/14 text-[#D70015]'
                      : svStatus === 'NEUTRAL'
                        ? 'bg-[#FF9500]/14 text-[#C93400]'
                        : 'bg-black/[0.06] text-[#6E6E73]'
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

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <div className="space-y-2 rounded-2xl bg-[#34C759]/10 p-4">
                <div className="text-[11px] font-bold tracking-wider text-[#1E8E3E] uppercase">
                  Kịch bản tích cực
                </div>
                <div className="text-sm font-bold text-[#1D1D1F]">
                  {insight.positiveScenario.title}
                </div>
                <div className="text-sm leading-relaxed text-[#1D1D1F]/85">
                  <span className="font-semibold">Điều kiện: </span>
                  {insight.positiveScenario.triggerCondition}
                </div>
                <div className="font-mono-num text-xs font-bold text-[#1E8E3E]">
                  Vùng mục tiêu: {insight.positiveScenario.targetZone}
                </div>
                <div className="text-sm leading-relaxed text-[#6E6E73]">
                  <span className="font-semibold text-[#1D1D1F]">Hành động: </span>
                  {insight.positiveScenario.actionPlan}
                </div>
              </div>

              <div className="space-y-2 rounded-2xl bg-[#FF3B30]/10 p-4">
                <div className="text-[11px] font-bold tracking-wider text-[#D70015] uppercase">
                  Kịch bản tiêu cực
                </div>
                <div className="text-sm font-bold text-[#1D1D1F]">
                  {insight.negativeScenario.title}
                </div>
                <div className="text-sm leading-relaxed text-[#1D1D1F]/85">
                  <span className="font-semibold">Điều kiện: </span>
                  {insight.negativeScenario.triggerCondition}
                </div>
                <div className="font-mono-num text-xs font-bold text-[#D70015]">
                  Vùng kiểm định: {insight.negativeScenario.targetZone}
                </div>
                <div className="text-sm leading-relaxed text-[#6E6E73]">
                  <span className="font-semibold text-[#1D1D1F]">Hành động: </span>
                  {insight.negativeScenario.actionPlan}
                </div>
              </div>
            </div>

            {insight.scenarioVerification?.status !== 'UNVERIFIED' &&
              insight.scenarioVerification?.actualSummary && (
                <div className="space-y-1 rounded-2xl bg-[#F5F5F7] p-4 text-sm leading-relaxed text-[#1D1D1F]">
                  <div className="font-bold text-[#1D1D1F]">
                    Kết quả đối chiếu thực tế
                    {typeof insight.scenarioVerification.actualCloseIndex === 'number'
                      ? ` · VN-Index đóng cửa ${insight.scenarioVerification.actualCloseIndex.toFixed(2)}`
                      : ''}
                    {typeof insight.scenarioVerification.actualIndexChangePct === 'number'
                      ? ` (${insight.scenarioVerification.actualIndexChangePct >= 0 ? '+' : ''}${insight.scenarioVerification.actualIndexChangePct.toFixed(2)}%)`
                      : ''}
                  </div>
                  <p className="text-[#6E6E73]">{insight.scenarioVerification.actualSummary}</p>
                </div>
              )}
          </section>

          {/* Dynamic Matrix Narrative Sections */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {narrativeSections
              .filter(
                (sec) =>
                  isSectionEnabledForType(insight.type, sec.key) &&
                  sec.content.trim().length > 0
              )
              .map((sec) => (
                <div key={sec.key} className="apple-widget space-y-2 rounded-[24px] p-5">
                  <h3 className="font-display text-[15px] font-bold text-[#007AFF]">
                    {sec.title}
                  </h3>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[#1D1D1F] sm:text-[15px]">
                    {sec.content}
                  </p>
                </div>
              ))}
          </section>

          {/* Weekly Recommendation Performance Auto-Summary */}
          {isSectionEnabledForType(insight.type, 'recommendationPerformance') && (
            <section className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F]">
                    Thống kê hiệu suất khuyến nghị
                  </h2>
                  {isAdmin && (
                    <p className="mt-0.5 text-xs leading-relaxed text-[#86868B]">
                      Dữ liệu tổng hợp trực tiếp từ các khuyến nghị cổ phiếu trên Hoàng Dự Investment Tracker.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-4">
                  <div className="text-[11px] font-semibold text-[#86868B]">
                    Tổng khuyến nghị
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-extrabold text-[#1D1D1F]">
                    {performanceReport.overview.total}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#86868B]">
                    {performanceReport.overview.open} đang mở · {performanceReport.overview.targetHit} đạt mục tiêu
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-[11px] font-semibold text-[#86868B]">
                    Tỷ lệ thành công
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-extrabold text-[#1E8E3E]">
                    {performanceReport.overview.winRatePct.toFixed(1)}%
                  </div>
                  {isAdmin && (
                    <div className="mt-0.5 text-[11px] text-[#86868B]">
                      Trên các vị thế đã đóng
                    </div>
                  )}
                </div>

                <div className="p-4">
                  <div className="text-[11px] font-semibold text-[#86868B]">
                    Lợi nhuận trung bình
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-extrabold text-[#007AFF]">
                    {performanceReport.overview.avgReturnPct >= 0 ? '+' : ''}
                    {performanceReport.overview.avgReturnPct.toFixed(2)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#86868B]">
                    Payoff: {performanceReport.overview.payoffRatio.toFixed(2)}x
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-[11px] font-semibold text-[#86868B]">
                    Mã nổi bật nhất
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-extrabold text-[#1D1D1F]">
                    {performanceReport.overview.bestTicker ?? '—'}
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs font-bold text-[#1E8E3E]">
                    {performanceReport.overview.bestReturnPct !== null
                      ? `+${performanceReport.overview.bestReturnPct.toFixed(2)}%`
                      : ''}
                  </div>
                </div>
              </div>

              {insight.weeklyPerformanceNote && (
                <p className="text-[15px] leading-relaxed text-[#1D1D1F]">
                  {insight.weeklyPerformanceNote}
                </p>
              )}
            </section>
          )}

          {/* Recommendation Link: Live Connected Stock Recommendations */}
          <section className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display flex items-center gap-2 text-[17px] font-bold tracking-tight text-[#1D1D1F]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#007AFF]/12 text-[#007AFF]">
                    <Layers className="h-3.5 w-3.5" />
                  </span>
                  Cổ phiếu khuyến nghị được liên kết trực tiếp
                </h2>
                {isAdmin && (
                  <p className="mt-1 text-xs leading-relaxed text-[#86868B]">
                    Giá hiện tại, vùng mua, mục tiêu và cắt lỗ được đồng bộ tự động từ danh sách Khuyến nghị — nhấn vào mã để xem biểu đồ &amp; luận điểm đầy đủ.
                  </p>
                )}
              </div>
            </div>

            {linkedRecs.length === 0 ? (
              <div className="rounded-2xl bg-[#F5F5F7] p-4 text-sm text-[#86868B]">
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
                      className="min-h-[44px] rounded-2xl bg-[#F5F5F7] p-4 text-left transition-all hover:bg-[#ECECF0]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-base font-extrabold text-[#1D1D1F]">
                              {rec.ticker}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                rec.action === 'MUA'
                                  ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                                  : 'bg-[#FF3B30]/14 text-[#D70015]'
                              }`}
                            >
                              {rec.action}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-xs text-[#86868B]">
                            {rec.companyName}
                          </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-[#86868B]" />
                      </div>

                      <div className="font-mono-num mt-3 grid grid-cols-2 gap-2.5 border-t border-black/[0.06] pt-3 text-xs">
                        <div>
                          <div className="text-[11px] text-[#86868B]">Hiện tại</div>
                          <div className="font-bold text-[#1D1D1F]">
                            {rec.currentPrice.toFixed(2)}{' '}
                            <span
                              className={
                                ret >= 0 ? 'text-[#1E8E3E]' : 'text-[#D70015]'
                              }
                            >
                              ({ret >= 0 ? '+' : ''}
                              {ret.toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#86868B]">Trạng thái</div>
                          <div className="font-bold text-[#007AFF]">
                            {formatStatusLabel(rec.status)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#86868B]">Mục tiêu</div>
                          <div className="font-bold text-[#1E8E3E]">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#86868B]">Cắt lỗ</div>
                          <div className="font-bold text-[#D70015]">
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
        <section className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F]">
                Bản tóm tắt đăng Facebook / Zalo
              </h2>
              {isAdmin && (
                <p className="mt-0.5 text-xs leading-relaxed text-[#86868B]">
                  Định dạng sẵn cấu trúc rõ ràng kèm mốc thời gian chốt số liệu, nguồn dữ liệu và cổ phiếu liên kết.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(socialPostWithLink, 'social')}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] whitespace-nowrap sm:w-auto"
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

          <div className="flex flex-col gap-2 rounded-2xl bg-[#007AFF]/[0.06] p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-[11px] font-bold tracking-wider text-[#007AFF] uppercase">
                Đường link chia sẻ trực tiếp bài viết
              </div>
              <div className="font-mono-num mt-0.5 truncate text-xs font-semibold text-[#1D1D1F]">
                {shareUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(shareUrl, 'link')}
              className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#007AFF] shadow-xs ring-1 ring-black/[0.06] transition-colors hover:bg-[#007AFF] hover:text-white whitespace-nowrap"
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

          <pre className="whitespace-pre-wrap rounded-2xl bg-[#F5F5F7] p-4 font-sans text-[15px] leading-relaxed text-[#1D1D1F] sm:p-5 sm:text-sm">
            {socialPostWithLink}
          </pre>
        </section>
      )}

      {/* TAB 3: INFOGRAPHIC 4:5 (1080 x 1350) */}
      {formatTab === 'infographic' && (
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6">
          <div className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6 lg:col-span-4">
            <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F]">
              Xuất Infographic 4:5 (1080 × 1350)
            </h2>
            {isAdmin && (
              <p className="text-sm leading-relaxed text-[#6E6E73] sm:text-xs">
                Tự động trình bày điểm số VN-Index, VN30, vùng hỗ trợ/kháng cự, hai kịch bản, chiến lược và cổ phiếu liên kết theo chuẩn tỷ lệ chia sẻ trên Facebook và Zalo.
              </p>
            )}
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7] text-xs">
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-[#6E6E73]">Thời điểm chốt</span>
                <strong className="font-mono-num text-[#1D1D1F]">
                  {insight.dataCutoffTime}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-[#6E6E73]">Nguồn dữ liệu</span>
                <strong className="text-right text-[#1D1D1F]">{insight.dataSource}</strong>
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-[#6E6E73]">Kích thước PNG</span>
                <strong className="font-mono-num text-[#1D1D1F]">
                  1080 × 1350 px
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadInfographic}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#007AFF] px-4 py-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6]"
            >
              <Download className="h-4 w-4" />
              Tải xuống ảnh Infographic PNG
            </button>
          </div>

          <div className="apple-widget flex items-center justify-center rounded-[24px] p-4 sm:p-6 lg:col-span-8">
            <canvas
              ref={canvasRef}
              data-testid="market-insight-infographic-canvas"
              className="h-auto max-h-[680px] w-full max-w-[540px] rounded-2xl bg-white shadow-[0_12px_36px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.06]"
            />
          </div>
        </section>
      )}

      {/* TAB 4: 60-90s VIDEO VOICEOVER SCRIPT */}
      {formatTab === 'video' && (
        <section className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[17px] font-bold tracking-tight text-[#1D1D1F]">
                Kịch bản lời đọc Video ngắn (60–90 giây)
              </h2>
              {isAdmin && (
                <p className="font-mono-num mt-0.5 text-xs text-[#86868B]">
                  Độ dài: {videoScript.wordCount} từ · Thời lượng đọc ước tính:{' '}
                  <strong className="text-[#007AFF]">
                    {videoScript.estimatedSeconds} giây
                  </strong>{' '}
                  (Phù hợp TikTok, Reels &amp; YouTube Shorts)
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleCopy(videoScript.script, 'video')}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] whitespace-nowrap sm:w-auto"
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

          <pre className="whitespace-pre-wrap rounded-2xl bg-[#F5F5F7] p-4 font-sans text-[15px] leading-relaxed text-[#1D1D1F] sm:p-5 sm:text-sm">
            {videoScript.script}
          </pre>
        </section>
      )}
    </div>
  );
};
