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
  extractAutoSummaryFromContent,
  formatInsightSessionDate,
  generateFacebookZaloPost,
  generateVideoScript60to90s,
  getInsightTypeMeta,
  hasInsightIndexSnapshot,
  hasInsightScenarios,
  isSectionEnabledForType,
  isUnifiedArticleInsight,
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

    // Apple Stocks Dark Editorial Infographic
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    const grad = ctx.createLinearGradient(0, 0, W, 335);
    grad.addColorStop(0, '#0A84FF');
    grad.addColorStop(1, '#0040A8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 335);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '700 20px "Inter", "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('HOÀNG DỰ VBSE · APPLE STOCKS INSIGHTS', 64, 60);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 28px "Inter", "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `${meta.englishName.toUpperCase()} · ${formatInsightSessionDate(insight.sessionDate)}`,
      64,
      106
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 31px "Inter", "Be Vietnam Pro", Arial, sans-serif';
    const titleLines = wrapCanvasLines(ctx, insight.title, W - 128, 3);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, 64, 158 + idx * 40);
    });

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '600 19px "JetBrains Mono", monospace';
    ctx.fillText(
      `Chốt dữ liệu: ${insight.dataCutoffTime}  ·  Nguồn: ${insight.dataSource}`,
      64,
      302
    );

    const snap = insight.indexSnapshot;
    const hasIndex = hasInsightIndexSnapshot(insight);
    const hasScen = hasInsightScenarios(insight);

    if (hasIndex && hasScen) {
      drawRoundedRect(ctx, 56, 368, W - 112, 235, 26);
      ctx.fillStyle = '#1C1C1E';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();

      const vnSign = snap.vnIndexChange >= 0 ? '+' : '';
      const vn30Sign = snap.vn30Change >= 0 ? '+' : '';

      const statCols = [
        {
          label: 'VN-INDEX',
          val: snap.vnIndex.toFixed(2),
          sub: `${vnSign}${snap.vnIndexChange.toFixed(2)} (${vnSign}${snap.vnIndexChangePct.toFixed(2)}%)`,
          color: snap.vnIndexChange >= 0 ? '#30D158' : '#FF453A',
        },
        {
          label: snap.vn30 > 0 ? 'VN30' : 'THANH KHOẢN',
          val:
            snap.vn30 > 0
              ? snap.vn30.toFixed(2)
              : typeof snap.totalLiquidityBillionVnd === 'number'
                ? `${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ`
                : '—',
          sub:
            snap.vn30 > 0
              ? `${vn30Sign}${snap.vn30Change.toFixed(2)} (${vn30Sign}${snap.vn30ChangePct.toFixed(2)}%)`
              : 'Khớp lệnh toàn thị trường',
          color: snap.vn30 > 0 ? (snap.vn30Change >= 0 ? '#30D158' : '#FF453A') : '#F5F5F7',
        },
        {
          label: 'HỖ TRỢ / KHÁNG CỰ',
          val: snap.supportZones.trim() || '—',
          sub: `Kháng cự: ${snap.resistanceZones.trim() || '—'}`,
          color: '#0A84FF',
        },
      ];

      statCols.forEach((col, i) => {
        const cx = 90 + i * 320;
        ctx.fillStyle = '#A1A1A6';
        ctx.font = '700 18px "Inter", "Be Vietnam Pro", Arial, sans-serif';
        ctx.fillText(col.label, cx, 420);

        ctx.fillStyle = col.color;
        ctx.font =
          i === 2
            ? '800 32px "JetBrains Mono", monospace'
            : '800 44px "JetBrains Mono", monospace';
        ctx.fillText(col.val, cx, 480);

        ctx.fillStyle = '#F5F5F7';
        ctx.font = '600 19px "Inter", "Be Vietnam Pro", Arial, sans-serif';
        ctx.fillText(col.sub, cx, 526);
      });

      const extraLine = [
        typeof snap.totalLiquidityBillionVnd === 'number'
          ? `Thanh khoản: ${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ`
          : null,
        typeof snap.foreignNetBillionVnd === 'number'
          ? `Khối ngoại: ${snap.foreignNetBillionVnd >= 0 ? '+' : ''}${snap.foreignNetBillionVnd.toLocaleString('vi-VN')} tỷ`
          : null,
        typeof snap.advancersCount === 'number' &&
        typeof snap.declinersCount === 'number'
          ? `Độ rộng: ${snap.advancersCount} tăng / ${snap.declinersCount} giảm`
          : null,
      ]
        .filter(Boolean)
        .join('   ·   ');

      if (extraLine) {
        ctx.fillStyle = '#A1A1A6';
        ctx.font = '600 19px "JetBrains Mono", monospace';
        ctx.fillText(extraLine, 90, 578);
      }

      const scenarioW = (W - 136) / 2;
      drawRoundedRect(ctx, 56, 630, scenarioW, 290, 26);
      ctx.fillStyle = '#1C1C1E';
      ctx.fill();
      ctx.strokeStyle = 'rgba(48, 209, 88, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#30D158';
      ctx.font = '800 20px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText('KỊCH BẢN TÍCH CỰC', 84, 678);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 22px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      wrapCanvasLines(ctx, insight.positiveScenario.title, scenarioW - 56, 2).forEach(
        (line, idx) => ctx.fillText(line, 84, 718 + idx * 30)
      );

      ctx.fillStyle = '#A1A1A6';
      ctx.font = '500 20px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      wrapCanvasLines(
        ctx,
        `Điều kiện: ${insight.positiveScenario.triggerCondition}`,
        scenarioW - 56,
        3
      ).forEach((line, idx) => ctx.fillText(line, 84, 788 + idx * 28));

      ctx.fillStyle = '#30D158';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillText(
        `Mục tiêu: ${insight.positiveScenario.targetZone || 'Theo dõi dòng tiền'}`,
        84,
        892
      );

      const negX = 56 + scenarioW + 24;
      drawRoundedRect(ctx, negX, 630, scenarioW, 290, 26);
      ctx.fillStyle = '#1C1C1E';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 69, 58, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#FF453A';
      ctx.font = '800 20px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText('KỊCH BẢN TIÊU CỰC', negX + 28, 678);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 22px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      wrapCanvasLines(ctx, insight.negativeScenario.title, scenarioW - 56, 2).forEach(
        (line, idx) => ctx.fillText(line, negX + 28, 718 + idx * 30)
      );

      ctx.fillStyle = '#A1A1A6';
      ctx.font = '500 20px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      wrapCanvasLines(
        ctx,
        `Điều kiện: ${insight.negativeScenario.triggerCondition}`,
        scenarioW - 56,
        3
      ).forEach((line, idx) => ctx.fillText(line, negX + 28, 788 + idx * 28));

      ctx.fillStyle = '#FF453A';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillText(
        `Vùng kiểm định: ${insight.negativeScenario.targetZone || 'Quản trị tỷ trọng'}`,
        negX + 28,
        892
      );

      drawRoundedRect(ctx, 56, 948, W - 112, 254, 26);
      ctx.fillStyle = '#1C1C1E';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0A84FF';
      ctx.font = '800 21px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText('CHIẾN LƯỢC GIAO DỊCH & CỔ PHIẾU LIÊN KẾT', 88, 996);

      ctx.fillStyle = '#F5F5F7';
      ctx.font = '500 23px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      wrapCanvasLines(
        ctx,
        insight.tradingStrategy || insight.vnIndexVn30Analysis || insight.summary,
        W - 176,
        3
      ).forEach((line, idx) => ctx.fillText(line, 88, 1042 + idx * 34));

      const tickerStrip =
        linkedRecs.length > 0
          ? linkedRecs
              .slice(0, 4)
              .map(
                (r) =>
                  `${r.ticker} (${r.action} · ${r.currentPrice.toFixed(2)} | MT ${r.targetPrice.toFixed(2)})`
              )
              .join('   ·   ')
          : 'Theo dõi sát các vùng hỗ trợ/kháng cự trọng yếu';
      ctx.fillStyle = '#30D158';
      ctx.font = '700 19px "JetBrains Mono", monospace';
      ctx.fillText(tickerStrip, 88, 1172);
    } else {
      // Quick Editorial Bulletin 4:5 Poster Layout (clean full-card key takeaways, zero 0.00 placeholders)
      let contentY = 368;
      if (hasIndex) {
        drawRoundedRect(ctx, 56, 368, W - 112, 148, 26);
        ctx.fillStyle = '#1C1C1E';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        ctx.stroke();

        const vnSign = snap.vnIndexChange >= 0 ? '+' : '';
        ctx.fillStyle = '#A1A1A6';
        ctx.font = '700 18px "Inter", "Be Vietnam Pro", Arial, sans-serif';
        ctx.fillText('VN-INDEX', 88, 416);

        ctx.fillStyle = snap.vnIndexChange >= 0 ? '#30D158' : '#FF453A';
        ctx.font = '800 40px "JetBrains Mono", monospace';
        ctx.fillText(
          `${snap.vnIndex.toFixed(2)} (${vnSign}${snap.vnIndexChangePct.toFixed(2)}%)`,
          88,
          472
        );

        if (snap.supportZones.trim() || snap.resistanceZones.trim()) {
          ctx.fillStyle = '#F5F5F7';
          ctx.font = '600 20px "JetBrains Mono", monospace';
          ctx.fillText(
            `HT: ${snap.supportZones.trim() || '—'}   ·   KC: ${snap.resistanceZones.trim() || '—'}`,
            560,
            466
          );
        }
        contentY = 540;
      }

      const mainCardH = 1202 - contentY;
      drawRoundedRect(ctx, 56, contentY, W - 112, mainCardH, 26);
      ctx.fillStyle = '#1C1C1E';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0A84FF';
      ctx.font = '800 22px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText('ĐIỂM NHẤN NHẬN ĐỊNH & CHIẾN LƯỢC', 88, contentY + 52);

      const editorialSource = [
        insight.vnIndexVn30Analysis.trim(),
        insight.tradingStrategy.trim(),
        insight.summary.trim(),
      ]
        .filter(Boolean)
        .join('\n\n');

      const rawParagraphs = editorialSource
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean);

      ctx.fillStyle = '#F5F5F7';
      ctx.font = '500 24px "Inter", "Be Vietnam Pro", Arial, sans-serif';
      let cursorY = contentY + 104;
      const maxTextBottom = 1110;

      for (const para of rawParagraphs) {
        if (cursorY > maxTextBottom - 36) break;
        const remainingLines = Math.max(
          1,
          Math.floor((maxTextBottom - cursorY) / 36)
        );
        const wrapped = wrapCanvasLines(
          ctx,
          para,
          W - 176,
          Math.min(5, remainingLines)
        );
        for (const line of wrapped) {
          ctx.fillText(line, 88, cursorY);
          cursorY += 36;
        }
        cursorY += 16;
      }

      const tickerStrip =
        linkedRecs.length > 0
          ? linkedRecs
              .slice(0, 4)
              .map(
                (r) =>
                  `${r.ticker} (${r.action} · ${r.currentPrice.toFixed(2)} | MT ${r.targetPrice.toFixed(2)})`
              )
              .join('   ·   ')
          : 'Theo dõi danh mục chi tiết trực tiếp tại ghiendautu.com';
      ctx.fillStyle = '#30D158';
      ctx.font = '700 19px "JetBrains Mono", monospace';
      ctx.fillText(tickerStrip, 88, 1168);
    }

    ctx.fillStyle = '#141416';
    ctx.fillRect(0, H - 110, W, 110);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 21px "Inter", "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(
      `Hoàng Dự VBSE · Tác giả: ${insight.author}`,
      64,
      H - 64
    );

    ctx.fillStyle = '#8E8E93';
    ctx.font = '400 18px "Inter", "Be Vietnam Pro", Arial, sans-serif';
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
  const hasIndex = hasInsightIndexSnapshot(insight);
  const hasScen = hasInsightScenarios(insight);
  const isUnified = isUnifiedArticleInsight(insight);
  const vnUp = snap.vnIndexChange >= 0;
  const vn30Up = snap.vn30Change >= 0;
  const svStatus = insight.scenarioVerification?.status ?? 'UNVERIFIED';
  const showScenariosSection = hasScen || svStatus !== 'UNVERIFIED';
  const autoDerivedSummary = extractAutoSummaryFromContent(
    insight.vnIndexVn30Analysis,
    240
  );
  const showHeaderSummary =
    Boolean(insight.summary.trim()) &&
    !(isUnified && insight.summary.trim() === autoDerivedSummary);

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
          className="apple-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4 text-[#0A84FF]" />
          Góc nhìn thị trường
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy(shareUrl, 'link')}
            className="apple-btn-tinted inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
          >
            {copiedKey === 'link' ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Đã sao chép link</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                Sao chép link
              </>
            )}
          </button>

          {isAdmin && (
            <>
              {showScenariosSection && (
                <button
                  type="button"
                  onClick={() => setVerifyOpen((v) => !v)}
                  className="apple-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#30D158]" />
                  Đối chiếu kịch bản
                </button>
              )}
              <button
                type="button"
                onClick={() => onEdit(insight)}
                className="apple-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Chỉnh sửa
              </button>
              {confirmDelete ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteClick}
                    className="min-h-[38px] rounded-full bg-[#FF3B30] px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                  >
                    {deleting ? 'Đang xóa...' : 'Xác nhận xóa'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="apple-btn-secondary min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#FF453A]/16 px-3.5 py-1.5 text-xs font-semibold text-[#FF453A] hover:bg-[#FF453A]/25 whitespace-nowrap"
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
          className="rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/14 px-4 py-3 text-xs font-semibold text-[#FF453A]"
        >
          {deleteError}
        </div>
      )}

      {/* Header & Data Cutoff Disclosure */}
      <section className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6">
        <div className="flex flex-col gap-1.5 text-xs text-[#A1A1A6] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#0A84FF]/18 px-3 py-0.5 text-[11px] font-bold text-[#0A84FF]">
              {meta.shortLabel}
            </span>
            <span className="font-semibold text-[#F5F5F7]">
              {meta.englishName} ({insight.scheduledWindow})
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Tác giả: <strong className="text-white">{insight.author}</strong>
              {insight.authorRole ? ` (${insight.authorRole})` : ''}
            </span>
          </div>

          <div className="font-mono-num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1 text-[#A1A1A6]">
              <Calendar className="h-3.5 w-3.5" />
              Phiên {formatInsightSessionDate(insight.sessionDate)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-white">
              <Clock className="h-3.5 w-3.5 text-[#0A84FF]" />
              Chốt dữ liệu: {insight.dataCutoffTime}
            </span>
          </div>
        </div>

        <h1 className="font-display text-xl leading-snug font-bold tracking-tight text-white sm:text-2xl">
          {insight.title}
        </h1>
        {showHeaderSummary && (
          <p className="max-w-[74ch] text-sm leading-relaxed text-[#A1A1A6] sm:text-[15px]">
            {insight.summary}
          </p>
        )}

        {/* Source & Session Tag Disclosure */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs leading-relaxed ${
            insight.dataSessionTag === 'TRONG_PHIEN'
              ? 'border border-[#FF9F0A]/30 bg-[#FF9F0A]/12 text-[#FF9F0A]'
              : 'apple-well text-[#A1A1A6]'
          }`}
        >
          <div className="flex items-start gap-2 font-medium sm:items-center">
            {insight.dataSessionTag === 'TRONG_PHIEN' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF9F0A] sm:mt-0" />
            ) : (
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#0A84FF] sm:mt-0" />
            )}
            <span>
              {DATA_SESSION_TAG_LABELS[insight.dataSessionTag]} — Chốt lúc{' '}
              <strong className="font-mono-num text-white">{insight.dataCutoffTime}</strong>
              {insight.dataSessionTag === 'TRONG_PHIEN'
                ? ' (Không dùng số liệu tạm tính trong phiên làm kết quả đóng cửa).'
                : ''}
            </span>
          </div>
          <span className="font-mono-num font-semibold text-white">
            Nguồn: {insight.dataSource}
          </span>
        </div>

        {/* Multi-Format Segmented Control */}
        <div className="border-t border-white/[0.08] pt-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <span className="text-xs font-semibold text-[#A1A1A6]">
              Định dạng xuất bản
            </span>
            <div className="apple-segmented no-scrollbar inline-flex w-full items-center gap-0.5 overflow-x-auto rounded-[11px] lg:w-fit">
              <button
                type="button"
                onClick={() => setFormatTab('article')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'article'
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-white'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Bài viết Website
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('social')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'social'
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-white'
                }`}
              >
                <Share2 className="h-3.5 w-3.5" />
                Facebook / Zalo
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('infographic')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'infographic'
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-white'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Infographic 4:5
              </button>
              <button
                type="button"
                onClick={() => setFormatTab('video')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  formatTab === 'video'
                    ? 'apple-segment-active'
                    : 'text-[#A1A1A6] hover:text-white'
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
          className="apple-card space-y-4 rounded-[22px] border-[#0A84FF]/35 p-5 sm:p-6"
        >
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Cập nhật đối chiếu Kịch bản thị trường
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[#A1A1A6]">
              Nhập số liệu đóng cửa thực tế và tóm tắt diễn biến. Nếu thiếu số liệu thực tế, hệ thống giữ nguyên trạng thái Chưa xác minh.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                Kết quả đối chiếu
              </label>
              <select
                value={verifyStatus}
                onChange={(e) =>
                  setVerifyStatus(e.target.value as ScenarioVerificationStatus)
                }
                className="apple-input min-h-[42px] w-full rounded-[12px] px-3.5 py-2 text-sm font-semibold"
              >
                <option value="UNVERIFIED">Chưa xác minh</option>
                <option value="POSITIVE_HIT">Khớp kịch bản tích cực</option>
                <option value="NEGATIVE_HIT">Khớp kịch bản tiêu cực</option>
                <option value="NEUTRAL">Diễn biến đi ngang / trung tính</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                VN-Index đóng cửa thực tế
              </label>
              <input
                type="number"
                step="0.01"
                value={actualCloseInput}
                onChange={(e) => setActualCloseInput(e.target.value)}
                placeholder="VD: 1276.40"
                className="apple-input font-mono-num min-h-[42px] w-full rounded-[12px] px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                Biến động thực tế (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={actualPctInput}
                onChange={(e) => setActualPctInput(e.target.value)}
                placeholder="VD: +0.63"
                className="apple-input font-mono-num min-h-[42px] w-full rounded-[12px] px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
              Diễn biến đối chiếu thực tế
            </label>
            <textarea
              rows={2}
              value={actualSummaryInput}
              onChange={(e) => setActualSummaryInput(e.target.value)}
              placeholder="Ghi chú lại thực tế thị trường cuối phiên (ít nhất 6 ký tự để xác minh)..."
              className="apple-input w-full rounded-[12px] px-3.5 py-2.5 text-sm leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setVerifyOpen(false)}
              className="apple-btn-secondary min-h-[38px] rounded-full px-4 py-1.5 text-xs font-semibold"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={savingVerify}
              className="apple-btn-primary min-h-[38px] rounded-full px-5 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              {savingVerify ? 'Đang lưu...' : 'Lưu đối chiếu kịch bản'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: FULL WEBSITE ARTICLE */}
      {formatTab === 'article' && (
        <div className="space-y-5">
          {/* Index Snapshot Bento Strip (only rendered when attached) */}
          {hasIndex && (
            <section className="apple-card grid grid-cols-2 divide-y divide-white/[0.08] overflow-hidden rounded-[22px] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-4 sm:p-5">
                <div className="text-xs font-medium text-[#A1A1A6]">VN-Index</div>
                <div className="font-mono-num mt-1 text-xl font-bold text-white sm:text-2xl">
                  {snap.vnIndex.toFixed(2)}
                </div>
                <div
                  className={`font-mono-num mt-1 text-xs font-bold ${
                    vnUp ? 'text-[#30D158]' : 'text-[#FF453A]'
                  }`}
                >
                  {vnUp ? '+' : ''}
                  {snap.vnIndexChange.toFixed(2)} ({vnUp ? '+' : ''}
                  {snap.vnIndexChangePct.toFixed(2)}%)
                </div>
              </div>

              <div className="p-4 sm:p-5">
                <div className="text-xs font-medium text-[#A1A1A6]">VN30</div>
                {snap.vn30 > 0 ? (
                  <>
                    <div className="font-mono-num mt-1 text-xl font-bold text-white sm:text-2xl">
                      {snap.vn30.toFixed(2)}
                    </div>
                    <div
                      className={`font-mono-num mt-1 text-xs font-bold ${
                        vn30Up ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      {vn30Up ? '+' : ''}
                      {snap.vn30Change.toFixed(2)} ({vn30Up ? '+' : ''}
                      {snap.vn30ChangePct.toFixed(2)}%)
                    </div>
                  </>
                ) : (
                  <div className="font-mono-num mt-1 text-lg font-bold text-[#8E8E93]">
                    —
                  </div>
                )}
              </div>

              <div className="p-4 sm:p-5">
                <div className="text-xs font-medium text-[#A1A1A6]">
                  Thanh khoản &amp; Khối ngoại
                </div>
                <div className="font-mono-num mt-1 text-lg font-bold text-white">
                  {typeof snap.totalLiquidityBillionVnd === 'number'
                    ? `${snap.totalLiquidityBillionVnd.toLocaleString('vi-VN')} tỷ`
                    : '—'}
                </div>
                <div className="font-mono-num mt-1 text-xs text-[#8E8E93]">
                  {typeof snap.foreignNetBillionVnd === 'number'
                    ? `Khối ngoại: ${snap.foreignNetBillionVnd >= 0 ? '+' : ''}${snap.foreignNetBillionVnd.toLocaleString('vi-VN')} tỷ`
                    : 'Toàn thị trường'}
                </div>
              </div>

              <div className="p-4 sm:p-5">
                <div className="text-xs font-medium text-[#A1A1A6]">
                  Hỗ trợ / Kháng cự
                </div>
                <div className="font-mono-num mt-1 text-sm font-bold text-[#0A84FF] sm:text-base">
                  HT: {snap.supportZones.trim() || '—'}
                </div>
                <div className="font-mono-num mt-1 text-xs font-semibold text-white">
                  KC: {snap.resistanceZones.trim() || '—'}
                </div>
              </div>
            </section>
          )}

          {/* Scenarios Tracker Section (only rendered when scenarios exist or verified) */}
          {showScenariosSection && (
            <section className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                    Kịch bản thị trường &amp; Đối chiếu thực tế
                  </h2>
                  {isAdmin && (
                    <p className="mt-0.5 text-xs text-[#A1A1A6]">
                      Hai kịch bản hành động theo điều kiện kích hoạt rõ ràng.
                    </p>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    svStatus === 'POSITIVE_HIT'
                      ? 'bg-[#30D158]/16 text-[#30D158]'
                      : svStatus === 'NEGATIVE_HIT'
                        ? 'bg-[#FF453A]/16 text-[#FF453A]'
                        : svStatus === 'NEUTRAL'
                          ? 'bg-[#FF9F0A]/18 text-[#FF9F0A]'
                          : 'bg-white/[0.08] text-[#A1A1A6]'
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

              {hasScen && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2 rounded-2xl border border-[#30D158]/25 bg-[#30D158]/[0.07] p-4 sm:p-5">
                    <div className="text-xs font-bold text-[#30D158]">
                      Kịch bản tích cực
                    </div>
                    <div className="text-sm font-bold text-white">
                      {insight.positiveScenario.title}
                    </div>
                    <div className="text-sm leading-relaxed text-[#F5F5F7]">
                      <span className="font-semibold text-white">Điều kiện: </span>
                      {insight.positiveScenario.triggerCondition}
                    </div>
                    {insight.positiveScenario.targetZone && (
                      <div className="font-mono-num text-xs font-bold text-[#30D158]">
                        Vùng mục tiêu: {insight.positiveScenario.targetZone}
                      </div>
                    )}
                    {insight.positiveScenario.actionPlan && (
                      <div className="text-sm leading-relaxed text-[#A1A1A6]">
                        <span className="font-semibold text-[#F5F5F7]">Hành động: </span>
                        {insight.positiveScenario.actionPlan}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 rounded-2xl border border-[#FF453A]/25 bg-[#FF453A]/[0.07] p-4 sm:p-5">
                    <div className="text-xs font-bold text-[#FF453A]">
                      Kịch bản tiêu cực
                    </div>
                    <div className="text-sm font-bold text-white">
                      {insight.negativeScenario.title}
                    </div>
                    <div className="text-sm leading-relaxed text-[#F5F5F7]">
                      <span className="font-semibold text-white">Điều kiện: </span>
                      {insight.negativeScenario.triggerCondition}
                    </div>
                    {insight.negativeScenario.targetZone && (
                      <div className="font-mono-num text-xs font-bold text-[#FF453A]">
                        Vùng kiểm định: {insight.negativeScenario.targetZone}
                      </div>
                    )}
                    {insight.negativeScenario.actionPlan && (
                      <div className="text-sm leading-relaxed text-[#A1A1A6]">
                        <span className="font-semibold text-[#F5F5F7]">Hành động: </span>
                        {insight.negativeScenario.actionPlan}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {insight.scenarioVerification?.status !== 'UNVERIFIED' &&
                insight.scenarioVerification?.actualSummary && (
                  <div className="apple-well space-y-1 rounded-2xl p-4 text-sm leading-relaxed text-[#F5F5F7]">
                    <div className="font-bold text-white">
                      Kết quả đối chiếu thực tế
                      {typeof insight.scenarioVerification.actualCloseIndex === 'number'
                        ? ` · VN-Index đóng cửa ${insight.scenarioVerification.actualCloseIndex.toFixed(2)}`
                        : ''}
                      {typeof insight.scenarioVerification.actualIndexChangePct === 'number'
                        ? ` (${insight.scenarioVerification.actualIndexChangePct >= 0 ? '+' : ''}${insight.scenarioVerification.actualIndexChangePct.toFixed(2)}%)`
                        : ''}
                    </div>
                    <p className="text-[#A1A1A6]">{insight.scenarioVerification.actualSummary}</p>
                  </div>
                )}
            </section>
          )}

          {/* Main Article Body: Unified Editorial View vs Legacy Multi-Section Grid */}
          {isUnified ? (
            <section className="apple-card space-y-5 rounded-[22px] p-5 sm:p-7">
              <div className="max-w-[74ch] space-y-3.5 text-[15px] leading-relaxed text-[#F5F5F7] sm:text-base sm:leading-7">
                {insight.vnIndexVn30Analysis
                  .split(/\n{2,}/)
                  .map((block) => block.trim())
                  .filter(Boolean)
                  .map((block, idx) => (
                    <p key={idx} className="whitespace-pre-line">
                      {block}
                    </p>
                  ))}
              </div>

              {insight.tradingStrategy.trim().length > 0 && (
                <div className="apple-well max-w-[74ch] space-y-1.5 rounded-2xl p-4 sm:p-5">
                  <h3 className="font-display text-sm font-bold text-[#0A84FF]">
                    Chiến lược giao dịch hành động
                  </h3>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[#F5F5F7] sm:text-[15px]">
                    {insight.tradingStrategy}
                  </p>
                </div>
              )}
            </section>
          ) : (
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {narrativeSections
                .filter(
                  (sec) =>
                    isSectionEnabledForType(insight.type, sec.key) &&
                    sec.content.trim().length > 0
                )
                .map((sec) => (
                  <div key={sec.key} className="apple-card space-y-2 rounded-[22px] p-5">
                    <h3 className="font-display text-sm font-bold text-[#0A84FF]">
                      {sec.title}
                    </h3>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-[#F5F5F7] sm:text-[15px]">
                      {sec.content}
                    </p>
                  </div>
                ))}
            </section>
          )}

          {/* Weekly Recommendation Performance Auto-Summary */}
          {isSectionEnabledForType(insight.type, 'recommendationPerformance') && (
            <section className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6">
              <div>
                <h2 className="font-display text-base font-bold tracking-tight text-white">
                  Thống kê hiệu suất khuyến nghị
                </h2>
                {isAdmin && (
                  <p className="mt-0.5 text-xs leading-relaxed text-[#A1A1A6]">
                    Dữ liệu tổng hợp trực tiếp từ danh mục khuyến nghị Hoàng Dự VBSE.
                  </p>
                )}
              </div>

              <div className="apple-well grid grid-cols-2 divide-y divide-white/[0.08] overflow-hidden rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-4">
                  <div className="text-xs font-medium text-[#A1A1A6]">
                    Tổng khuyến nghị
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-bold text-white">
                    {performanceReport.overview.total}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                    {performanceReport.overview.open} đang mở · {performanceReport.overview.targetHit} đạt mục tiêu
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-xs font-medium text-[#A1A1A6]">
                    Tỷ lệ thành công
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-bold text-[#30D158]">
                    {performanceReport.overview.winRatePct.toFixed(1)}%
                  </div>
                  {isAdmin && (
                    <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                      Trên các vị thế đã đóng
                    </div>
                  )}
                </div>

                <div className="p-4">
                  <div className="text-xs font-medium text-[#A1A1A6]">
                    Lợi nhuận TB
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-bold text-[#0A84FF]">
                    {performanceReport.overview.avgReturnPct >= 0 ? '+' : ''}
                    {performanceReport.overview.avgReturnPct.toFixed(2)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                    Payoff: {performanceReport.overview.payoffRatio.toFixed(2)}x
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-xs font-medium text-[#A1A1A6]">
                    Mã nổi bật nhất
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-bold text-white">
                    {performanceReport.overview.bestTicker ?? '—'}
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs font-bold text-[#30D158]">
                    {performanceReport.overview.bestReturnPct !== null
                      ? `+${performanceReport.overview.bestReturnPct.toFixed(2)}%`
                      : ''}
                  </div>
                </div>
              </div>

              {insight.weeklyPerformanceNote && (
                <p className="text-[15px] leading-relaxed text-[#F5F5F7]">
                  {insight.weeklyPerformanceNote}
                </p>
              )}
            </section>
          )}

          {/* Connected Stock Recommendations */}
          <section className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6">
            <div>
              <h2 className="font-display flex items-center gap-2 text-base font-bold tracking-tight text-white">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF]/18 text-[#0A84FF]">
                  <Layers className="h-3.5 w-3.5" />
                </span>
                Cổ phiếu khuyến nghị liên kết
              </h2>
              {isAdmin && (
                <p className="mt-1 text-xs leading-relaxed text-[#A1A1A6]">
                  Giá hiện tại, vùng mua, mục tiêu và cắt lỗ được đồng bộ tự động từ danh sách Khuyến nghị.
                </p>
              )}
            </div>

            {linkedRecs.length === 0 ? (
              <div className="apple-well rounded-2xl p-4 text-sm text-[#A1A1A6]">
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
                      className="apple-well min-h-[44px] rounded-2xl p-4 text-left transition-colors hover:bg-[#3A3A3C]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-base font-bold text-white">
                              {rec.ticker}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                rec.action === 'MUA'
                                  ? 'bg-[#30D158]/16 text-[#30D158]'
                                  : 'bg-[#FF453A]/16 text-[#FF453A]'
                              }`}
                            >
                              {rec.action}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-xs text-[#A1A1A6]">
                            {rec.companyName}
                          </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-[#8E8E93]" />
                      </div>

                      <div className="font-mono-num mt-3 grid grid-cols-2 gap-2.5 border-t border-white/[0.08] pt-3 text-xs">
                        <div>
                          <div className="text-[11px] text-[#8E8E93]">Hiện tại</div>
                          <div className="font-bold text-white">
                            {rec.currentPrice.toFixed(2)}{' '}
                            <span
                              className={
                                ret >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                              }
                            >
                              ({ret >= 0 ? '+' : ''}
                              {ret.toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#8E8E93]">Trạng thái</div>
                          <div className="font-bold text-[#0A84FF]">
                            {formatStatusLabel(rec.status)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#8E8E93]">Mục tiêu</div>
                          <div className="font-bold text-[#30D158]">
                            {rec.targetPrice.toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#8E8E93]">Cắt lỗ</div>
                          <div className="font-bold text-[#FF453A]">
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
        <section className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Bản tóm tắt đăng Facebook / Zalo
              </h2>
              {isAdmin && (
                <p className="mt-0.5 text-xs leading-relaxed text-[#A1A1A6]">
                  Định dạng sẵn cấu trúc rõ ràng kèm mốc thời gian chốt số liệu, nguồn dữ liệu và cổ phiếu liên kết.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(socialPostWithLink, 'social')}
              className="apple-btn-primary inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap sm:w-auto"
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

          <div className="apple-well flex flex-col gap-2 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#0A84FF]">
                Đường link chia sẻ trực tiếp bài viết
              </div>
              <div className="font-mono-num mt-0.5 truncate text-xs font-medium text-[#F5F5F7]">
                {shareUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(shareUrl, 'link')}
              className="apple-btn-tinted inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
            >
              {copiedKey === 'link' ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Đã chép link
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Sao chép link
                </>
              )}
            </button>
          </div>

          <pre className="apple-well whitespace-pre-wrap rounded-2xl p-4 font-sans text-[15px] leading-relaxed text-[#F5F5F7] sm:p-5 sm:text-sm">
            {socialPostWithLink}
          </pre>
        </section>
      )}

      {/* TAB 3: INFOGRAPHIC 4:5 (1080 x 1350) */}
      {formatTab === 'infographic' && (
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6">
          <div className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6 lg:col-span-4">
            <h2 className="font-display text-base font-bold tracking-tight text-white">
              Xuất Infographic 4:5 (1080 × 1350)
            </h2>
            {isAdmin && (
              <p className="text-sm leading-relaxed text-[#A1A1A6] sm:text-xs">
                Tự động trình bày điểm số VN-Index, VN30, vùng hỗ trợ/kháng cự, hai kịch bản, chiến lược và cổ phiếu liên kết theo chuẩn tỷ lệ 4:5 Apple Stocks Dark.
              </p>
            )}
            <div className="apple-well divide-y divide-white/[0.08] overflow-hidden rounded-2xl text-xs">
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-[#A1A1A6]">Thời điểm chốt</span>
                <strong className="font-mono-num text-white">
                  {insight.dataCutoffTime}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-[#A1A1A6]">Nguồn dữ liệu</span>
                <strong className="text-right text-white">{insight.dataSource}</strong>
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="text-[#A1A1A6]">Kích thước PNG</span>
                <strong className="font-mono-num text-white">
                  1080 × 1350 px
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadInfographic}
              className="apple-btn-primary inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold"
            >
              <Download className="h-4 w-4" />
              Tải xuống ảnh Infographic PNG
            </button>
          </div>

          <div className="apple-card flex items-center justify-center rounded-[22px] p-4 sm:p-6 lg:col-span-8">
            <canvas
              ref={canvasRef}
              data-testid="market-insight-infographic-canvas"
              className="h-auto max-h-[680px] w-full max-w-[540px] rounded-2xl bg-black shadow-2xl ring-1 ring-white/15"
            />
          </div>
        </section>
      )}

      {/* TAB 4: 60-90s VIDEO VOICEOVER SCRIPT */}
      {formatTab === 'video' && (
        <section className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Kịch bản lời đọc Video ngắn (60–90 giây)
              </h2>
              {isAdmin && (
                <p className="font-mono-num mt-0.5 text-xs text-[#A1A1A6]">
                  Độ dài: {videoScript.wordCount} từ · Thời lượng đọc ước tính:{' '}
                  <strong className="text-[#0A84FF]">
                    {videoScript.estimatedSeconds} giây
                  </strong>{' '}
                  (Phù hợp TikTok, Reels &amp; YouTube Shorts)
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleCopy(videoScript.script, 'video')}
              className="apple-btn-primary inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap sm:w-auto"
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

          <pre className="apple-well whitespace-pre-wrap rounded-2xl p-4 font-sans text-[15px] leading-relaxed text-[#F5F5F7] sm:p-5 sm:text-sm">
            {videoScript.script}
          </pre>
        </section>
      )}
    </div>
  );
};
