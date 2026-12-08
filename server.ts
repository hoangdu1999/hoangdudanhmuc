import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  applyPriceUpdateWithRules,
  calculateReturnPct,
  closeRecommendationPosition,
  deleteRecommendationsByIds,
  isPriceInBuyZone,
  round2,
  validateRecommendationInput,
} from './src/domain/rules';
import {
  computeDashboardSummary,
  computePerformanceReport,
} from './src/domain/analytics';
import {
  NotificationConfig,
  PriceCandle,
  Recommendation,
} from './src/domain/types';
import { loadStore, saveStore } from './server/store';
import { INITIAL_MARKET_INSIGHTS } from './server/insightsSeed';
import { fetchStockQuote, fetchVerifiedMarketQuoteVnd } from './server/marketData';
import { dispatchRecommendationAlert } from './server/notifications';
import {
  AiTaskMode,
  generateRealtimeThesisAndRisks,
  generateRecommendationAiAssist,
} from './server/ai';
import {
  createSessionToken,
  extractBearerToken,
  isAnyAdminRequest,
  requireAdmin,
  revokeSessionToken,
  verifyPasscode,
} from './server/auth';

const PORT = Number(process.env.PORT) || 3000;

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Admin Auth Endpoints
  app.get('/api/auth/me', async (req: Request, res: Response) => {
    res.json({ isAdmin: await isAnyAdminRequest(req) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { passcode } = (req.body ?? {}) as { passcode?: string };
    if (!passcode || !verifyPasscode(passcode)) {
      res.status(401).json({ error: 'Mật khẩu quản trị không chính xác.' });
      return;
    }
    const token = createSessionToken();
    res.json({ token, isAdmin: true });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    revokeSessionToken(token);
    res.json({ ok: true });
  });

  app.post('/api/auth/password', requireAdmin, (req: Request, res: Response) => {
    const { newPasscode } = (req.body ?? {}) as { newPasscode?: string };
    if (!newPasscode || newPasscode.trim().length < 4) {
      res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 4 ký tự.' });
      return;
    }
    const store = loadStore();
    store.adminPasscode = newPasscode.trim();
    saveStore(store);
    res.json({ ok: true });
  });

  // Public + Admin recommendations feed (Public only sees PUBLISHED; Admin sees all including DRAFT)
  app.get('/api/recommendations', async (req: Request, res: Response) => {
    const store = loadStore();
    const isAdmin = await isAnyAdminRequest(req);
    const visibleRecs = isAdmin
      ? store.recommendations
      : store.recommendations.filter((r) => r.publishStatus === 'PUBLISHED');
    const summary = computeDashboardSummary(store.recommendations);
    res.json({
      recommendations: visibleRecs,
      summary,
      isAdmin,
    });
  });

  // Initial seed snapshot for bootstrapping Firestore
  app.get('/api/recommendations/seed-snapshot', async (req: Request, res: Response) => {
    const store = loadStore();
    const isAdmin = await isAnyAdminRequest(req);
    if (isAdmin) {
      res.json({
        recommendations: store.recommendations,
        alerts: store.alerts,
        notificationConfig: store.notificationConfig,
      });
      return;
    }
    res.json({
      recommendations: store.recommendations.filter((r) => r.publishStatus === 'PUBLISHED'),
      alerts: [],
    });
  });

  // Initial Market Insights seed snapshot for bootstrapping Firestore
  app.get('/api/market-insights/seed-snapshot', async (req: Request, res: Response) => {
    const isAdmin = await isAnyAdminRequest(req);
    const insights = isAdmin
      ? INITIAL_MARKET_INSIGHTS
      : INITIAL_MARKET_INSIGHTS.filter((i) => i.publishStatus === 'PUBLISHED');
    res.json({ insights });
  });

  // Admin: Create new recommendation
  app.post('/api/recommendations', requireAdmin, (req: Request, res: Response) => {
    const store = loadStore();
    const body = req.body as Partial<Recommendation>;

    const ticker = (body.ticker ?? '').trim().toUpperCase();
    const companyName = (body.companyName ?? '').trim();
    const analyst = (body.analyst ?? 'Hoàng Dự').trim() || 'Hoàng Dự';
    const thesis = (body.thesis ?? '').trim();
    const action = body.action === 'BAN' ? 'BAN' : 'MUA';
    const basePrice = Number(body.basePrice);
    const currentPrice = Number(body.currentPrice ?? body.basePrice);
    const targetPrice = Number(body.targetPrice);
    const stopLossPrice = Number(body.stopLossPrice);
    const buyZoneMin = Number(body.buyZoneMin);
    const buyZoneMax = Number(body.buyZoneMax);

    const errors = validateRecommendationInput({
      ticker,
      companyName,
      action,
      buyZoneMin,
      buyZoneMax,
      basePrice,
      currentPrice,
      targetPrice,
      stopLossPrice,
      analyst,
      thesis,
    });

    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }

    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const initialRet = calculateReturnPct(action, basePrice, currentPrice);
    const initialCandle: PriceCandle = {
      date: today,
      open: round2(basePrice),
      high: round2(Math.max(basePrice, currentPrice) * 1.01),
      low: round2(Math.min(basePrice, currentPrice) * 0.99),
      close: round2(currentPrice),
      volume: 3250000,
    };

    const newRec: Recommendation = {
      id: `rec-${ticker.toLowerCase()}-${Date.now()}`,
      ticker,
      companyName,
      exchange: body.exchange ?? 'HOSE',
      sector: body.sector ?? 'Ngân hàng',
      action,
      analyst,
      analystRole: (body.analystRole ?? '').trim(),
      publishStatus: body.publishStatus === 'DRAFT' ? 'DRAFT' : 'PUBLISHED',
      status: 'OPEN',
      createdAt: (body.createdAt ?? today).slice(0, 10),
      buyZoneMin: round2(buyZoneMin),
      buyZoneMax: round2(buyZoneMax),
      basePrice: round2(basePrice),
      currentPrice: round2(currentPrice),
      targetPrice: round2(targetPrice),
      stopLossPrice: round2(stopLossPrice),
      peakReturnPct: initialRet,
      thesis,
      risks: (body.risks ?? 'Biến động chung của thị trường và thanh khoản ngành.').trim(),
      technicals: body.technicals ?? {
        rsi14: 55,
        macdSignal: 'Tích cực',
        ma20: round2(basePrice * 0.99),
        ma50: round2(basePrice * 0.96),
        volumeRatio: 1.25,
        pe: 12.5,
        pb: 1.4,
        roe: 15.0,
      },
      priceHistory:
        Array.isArray(body.priceHistory) && body.priceHistory.length > 0
          ? body.priceHistory
          : [initialCandle],
      lastSyncedAt: nowIso,
      priceSource: 'Khởi tạo thủ công',
    };

    const ruleOutcome = applyPriceUpdateWithRules(newRec, currentPrice, nowIso);
    newRec.status = ruleOutcome.nextStatus;
    newRec.closedAt = ruleOutcome.closedAt;
    newRec.peakReturnPct = ruleOutcome.peakReturnPct;

    store.recommendations.unshift(newRec);
    saveStore(store);

    res.status(201).json({
      recommendation: newRec,
      summary: computeDashboardSummary(store.recommendations),
    });
  });

  // Admin: Update recommendation
  app.put('/api/recommendations/:id', requireAdmin, async (req: Request, res: Response) => {
    const store = loadStore();
    const idx = store.recommendations.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy khuyến nghị.' });
      return;
    }

    const existing = store.recommendations[idx];
    const body = req.body as Partial<Recommendation> & { forceReopen?: boolean };

    const updatedCandidate: Recommendation = {
      ...existing,
      ...body,
      ticker: (body.ticker ?? existing.ticker).trim().toUpperCase(),
      companyName: (body.companyName ?? existing.companyName).trim(),
      analyst: (body.analyst ?? existing.analyst).trim(),
      thesis: (body.thesis ?? existing.thesis).trim(),
      risks: (body.risks ?? existing.risks).trim(),
      basePrice: round2(Number(body.basePrice ?? existing.basePrice)),
      currentPrice: round2(Number(body.currentPrice ?? existing.currentPrice)),
      targetPrice: round2(Number(body.targetPrice ?? existing.targetPrice)),
      stopLossPrice: round2(Number(body.stopLossPrice ?? existing.stopLossPrice)),
      buyZoneMin: round2(Number(body.buyZoneMin ?? existing.buyZoneMin)),
      buyZoneMax: round2(Number(body.buyZoneMax ?? existing.buyZoneMax)),
    };

    const errors = validateRecommendationInput(updatedCandidate);
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }

    if (body.forceReopen) {
      updatedCandidate.status = 'OPEN';
      updatedCandidate.closedAt = undefined;
      updatedCandidate.closedPrice = undefined;
      updatedCandidate.closeReason = undefined;
      updatedCandidate.closeType = undefined;
    }

    const nowIso = new Date().toISOString();
    const prevStatus = existing.status;

    if (prevStatus !== 'OPEN' && !body.forceReopen) {
      updatedCandidate.currentPrice = existing.currentPrice;
      updatedCandidate.closedAt = existing.closedAt;
      updatedCandidate.closedPrice = existing.closedPrice;
      updatedCandidate.closeReason = existing.closeReason;
      updatedCandidate.closeType = existing.closeType;
    }

    const ruleResult = applyPriceUpdateWithRules(
      updatedCandidate,
      updatedCandidate.currentPrice,
      nowIso
    );
    updatedCandidate.status = ruleResult.nextStatus;
    updatedCandidate.closedAt = ruleResult.closedAt;
    updatedCandidate.peakReturnPct = ruleResult.peakReturnPct;
    if (ruleResult.transitioned) {
      updatedCandidate.closedPrice = updatedCandidate.currentPrice;
      updatedCandidate.closeReason =
        ruleResult.nextStatus === 'TARGET_HIT' ? 'TAKE_PROFIT' : 'STOP_LOSS';
      updatedCandidate.closeType = 'AUTO';
    }
    updatedCandidate.lastSyncedAt = nowIso;

    if (updatedCandidate.priceHistory.length > 0) {
      const last = updatedCandidate.priceHistory[updatedCandidate.priceHistory.length - 1];
      const today = nowIso.slice(0, 10);
      if (last.date === today) {
        last.close = updatedCandidate.currentPrice;
        last.high = Math.max(last.high, updatedCandidate.currentPrice);
        last.low = Math.min(last.low, updatedCandidate.currentPrice);
      } else {
        updatedCandidate.priceHistory.push({
          date: today,
          open: last.close,
          high: Math.max(last.close, updatedCandidate.currentPrice),
          low: Math.min(last.close, updatedCandidate.currentPrice),
          close: updatedCandidate.currentPrice,
          volume: 2800000,
        });
      }
    }

    store.recommendations[idx] = updatedCandidate;

    let triggeredAlert = null;
    if (
      prevStatus === 'OPEN' &&
      updatedCandidate.publishStatus === 'PUBLISHED' &&
      (updatedCandidate.status === 'TARGET_HIT' ||
        updatedCandidate.status === 'STOP_LOSS')
    ) {
      const shouldNotify =
        (updatedCandidate.status === 'TARGET_HIT' &&
          store.notificationConfig.notifyOnTargetHit) ||
        (updatedCandidate.status === 'STOP_LOSS' &&
          store.notificationConfig.notifyOnStopLoss);

      if (shouldNotify) {
        const threshold =
          updatedCandidate.status === 'TARGET_HIT'
            ? updatedCandidate.targetPrice
            : updatedCandidate.stopLossPrice;
        triggeredAlert = await dispatchRecommendationAlert(
          store.notificationConfig,
          updatedCandidate,
          updatedCandidate.status,
          updatedCandidate.currentPrice,
          threshold
        );
        store.alerts.unshift(triggeredAlert);
      }
    }

    saveStore(store);

    res.json({
      recommendation: updatedCandidate,
      triggeredAlert,
      summary: computeDashboardSummary(store.recommendations),
    });
  });

  // Admin: Bulk delete selected recommendations or delete all recommendations
  app.post('/api/recommendations/bulk-delete', requireAdmin, (req: Request, res: Response) => {
    const store = loadStore();
    const { ids, deleteAll } = (req.body ?? {}) as {
      ids?: string[];
      deleteAll?: boolean;
    };

    if (deleteAll === true) {
      const deletedCount = store.recommendations.length;
      store.recommendations = [];
      saveStore(store);
      res.json({
        ok: true,
        deletedCount,
        recommendations: [],
        summary: computeDashboardSummary(store.recommendations),
      });
      return;
    }

    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ error: 'Vui lòng chọn ít nhất một khuyến nghị để xóa.' });
      return;
    }

    const result = deleteRecommendationsByIds(store.recommendations, ids);
    if (result.deletedCount === 0) {
      res.status(404).json({ error: 'Không tìm thấy khuyến nghị nào khớp để xóa.' });
      return;
    }

    store.recommendations = result.remaining;
    saveStore(store);
    res.json({
      ok: true,
      deletedCount: result.deletedCount,
      recommendations: store.recommendations,
      summary: computeDashboardSummary(store.recommendations),
    });
  });

  // Admin: Delete recommendation
  app.delete('/api/recommendations/:id', requireAdmin, (req: Request, res: Response) => {
    const store = loadStore();
    const before = store.recommendations.length;
    store.recommendations = store.recommendations.filter(
      (r) => r.id !== req.params.id
    );
    if (store.recommendations.length === before) {
      res.status(404).json({ error: 'Không tìm thấy khuyến nghị để xóa.' });
      return;
    }
    saveStore(store);
    res.json({
      ok: true,
      summary: computeDashboardSummary(store.recommendations),
    });
  });

  // Admin: Close open position via Chốt lời (TARGET_HIT) or Cắt lỗ (STOP_LOSS)
  app.post('/api/recommendations/:id/close', requireAdmin, async (req: Request, res: Response) => {
    const store = loadStore();
    const idx = store.recommendations.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy khuyến nghị để đóng vị thế.' });
      return;
    }

    const existing = store.recommendations[idx];
    const { outcome, closePrice } = (req.body ?? {}) as {
      outcome?: string;
      closePrice?: number;
    };

    if (outcome !== 'TARGET_HIT' && outcome !== 'STOP_LOSS') {
      res.status(400).json({ error: 'Loại đóng vị thế phải là Chốt lời hoặc Cắt lỗ.' });
      return;
    }

    const executionPrice =
      typeof closePrice === 'number' && Number.isFinite(closePrice) && closePrice > 0
        ? closePrice
        : existing.currentPrice;

    const nowIso = new Date().toISOString();
    let closedResult;
    try {
      closedResult = closeRecommendationPosition(
        existing,
        outcome,
        executionPrice,
        nowIso
      );
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Không thể đóng vị thế.',
      });
      return;
    }

    const today = nowIso.slice(0, 10);
    const updatedHistory = [...existing.priceHistory];
    if (updatedHistory.length > 0) {
      const last = { ...updatedHistory[updatedHistory.length - 1] };
      if (last.date === today) {
        last.close = closedResult.closedPrice;
        last.high = Math.max(last.high, closedResult.closedPrice);
        last.low = Math.min(last.low, closedResult.closedPrice);
        updatedHistory[updatedHistory.length - 1] = last;
      } else {
        updatedHistory.push({
          date: today,
          open: last.close,
          high: Math.max(last.close, closedResult.closedPrice),
          low: Math.min(last.close, closedResult.closedPrice),
          close: closedResult.closedPrice,
          volume: Math.round(last.volume * 1.1),
        });
      }
    }

    const updatedRec: Recommendation = {
      ...existing,
      status: closedResult.status,
      closedAt: closedResult.closedAt,
      closedPrice: closedResult.closedPrice,
      currentPrice: closedResult.currentPrice,
      peakReturnPct: closedResult.peakReturnPct,
      closeReason: closedResult.closeReason,
      closeType: closedResult.closeType,
      lastSyncedAt: nowIso,
      priceSource:
        outcome === 'TARGET_HIT' ? 'Đóng vị thế Chốt lời' : 'Đóng vị thế Cắt lỗ',
      priceHistory: updatedHistory,
    };
    store.recommendations[idx] = updatedRec;

    let triggeredAlert = null;
    if (updatedRec.publishStatus === 'PUBLISHED') {
      const shouldNotify =
        (outcome === 'TARGET_HIT' && store.notificationConfig.notifyOnTargetHit) ||
        (outcome === 'STOP_LOSS' && store.notificationConfig.notifyOnStopLoss);

      if (shouldNotify) {
        const threshold =
          outcome === 'TARGET_HIT'
            ? updatedRec.targetPrice
            : updatedRec.stopLossPrice;
        triggeredAlert = await dispatchRecommendationAlert(
          store.notificationConfig,
          updatedRec,
          outcome,
          closedResult.closedPrice,
          threshold
        );
        store.alerts.unshift(triggeredAlert);
      }
    }

    saveStore(store);

    res.json({
      recommendation: updatedRec,
      triggeredAlert,
      summary: computeDashboardSummary(store.recommendations),
      alerts: store.alerts,
    });
  });

  // Admin: Sync market prices
  app.post('/api/prices/sync', requireAdmin, async (req: Request, res: Response) => {
    const store = loadStore();
    const { recommendationId, customPrice } = (req.body ?? {}) as {
      recommendationId?: string;
      customPrice?: number;
    };

    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const updates: Array<{
      id: string;
      ticker: string;
      oldPrice: number;
      newPrice: number;
      oldStatus: string;
      newStatus: string;
      source: string;
    }> = [];
    const newAlerts = [];

    for (let i = 0; i < store.recommendations.length; i++) {
      const rec = store.recommendations[i];
      if (recommendationId && rec.id !== recommendationId) continue;
      if (rec.status !== 'OPEN') {
        if (recommendationId) {
          res.status(400).json({
            error:
              'Vị thế đã đóng và ghi nhận kết quả. Hãy dùng Chỉnh sửa nếu muốn mở lại vị thế.',
          });
          return;
        }
        continue;
      }

      let nextPrice: number;
      let source: string;
      if (
        recommendationId &&
        typeof customPrice === 'number' &&
        Number.isFinite(customPrice) &&
        customPrice > 0
      ) {
        nextPrice = round2(customPrice);
        source = 'Cập nhật giá kiểm thử thị trường';
      } else {
        const quote = await fetchStockQuote(rec);
        nextPrice = quote.price;
        source = quote.source;
      }

      const oldPrice = rec.currentPrice;
      const oldStatus = rec.status;
      const ruleOutcome = applyPriceUpdateWithRules(rec, nextPrice, nowIso);

      const updatedHistory = [...rec.priceHistory];
      if (updatedHistory.length > 0) {
        const last = { ...updatedHistory[updatedHistory.length - 1] };
        if (last.date === today) {
          last.close = nextPrice;
          last.high = Math.max(last.high, nextPrice);
          last.low = Math.min(last.low, nextPrice);
          updatedHistory[updatedHistory.length - 1] = last;
        } else {
          updatedHistory.push({
            date: today,
            open: last.close,
            high: Math.max(last.close, nextPrice),
            low: Math.min(last.close, nextPrice),
            close: nextPrice,
            volume: Math.round(last.volume * (0.85 + Math.random() * 0.4)),
          });
        }
      }

      const updatedRec: Recommendation = {
        ...rec,
        currentPrice: nextPrice,
        status: ruleOutcome.nextStatus,
        closedAt: ruleOutcome.closedAt,
        closedPrice: ruleOutcome.transitioned ? nextPrice : rec.closedPrice,
        closeReason: ruleOutcome.transitioned
          ? ruleOutcome.nextStatus === 'TARGET_HIT'
            ? 'TAKE_PROFIT'
            : 'STOP_LOSS'
          : rec.closeReason,
        closeType: ruleOutcome.transitioned ? 'AUTO' : rec.closeType,
        peakReturnPct: ruleOutcome.peakReturnPct,
        lastSyncedAt: nowIso,
        priceSource: source,
        priceHistory: updatedHistory,
      };
      store.recommendations[i] = updatedRec;

      updates.push({
        id: rec.id,
        ticker: rec.ticker,
        oldPrice,
        newPrice: nextPrice,
        oldStatus,
        newStatus: updatedRec.status,
        source,
      });

      if (updatedRec.publishStatus === 'PUBLISHED') {
        if (
          ruleOutcome.transitioned &&
          (updatedRec.status === 'TARGET_HIT' || updatedRec.status === 'STOP_LOSS')
        ) {
          const enabled =
            (updatedRec.status === 'TARGET_HIT' &&
              store.notificationConfig.notifyOnTargetHit) ||
            (updatedRec.status === 'STOP_LOSS' &&
              store.notificationConfig.notifyOnStopLoss);
          if (enabled) {
            const threshold =
              updatedRec.status === 'TARGET_HIT'
                ? updatedRec.targetPrice
                : updatedRec.stopLossPrice;
            const alert = await dispatchRecommendationAlert(
              store.notificationConfig,
              updatedRec,
              updatedRec.status,
              nextPrice,
              threshold
            );
            store.alerts.unshift(alert);
            newAlerts.push(alert);
          }
        } else if (
          updatedRec.status === 'OPEN' &&
          store.notificationConfig.notifyOnBuyZone &&
          !isPriceInBuyZone(updatedRec.buyZoneMin, updatedRec.buyZoneMax, oldPrice) &&
          isPriceInBuyZone(updatedRec.buyZoneMin, updatedRec.buyZoneMax, nextPrice)
        ) {
          const alert = await dispatchRecommendationAlert(
            store.notificationConfig,
            updatedRec,
            'BUY_ZONE',
            nextPrice,
            updatedRec.buyZoneMax
          );
          store.alerts.unshift(alert);
          newAlerts.push(alert);
        }
      }
    }

    saveStore(store);

    res.json({
      syncedAt: nowIso,
      updates,
      newAlerts,
      recommendations: store.recommendations,
      summary: computeDashboardSummary(store.recommendations),
      alerts: store.alerts,
    });
  });

  // Public Performance analytics endpoint (published only)
  app.get('/api/analytics', (req: Request, res: Response) => {
    const store = loadStore();
    const quarter = typeof req.query.quarter === 'string' ? req.query.quarter : 'ALL';
    const sector = typeof req.query.sector === 'string' ? req.query.sector : 'ALL';
    const analyst = typeof req.query.analyst === 'string' ? req.query.analyst : 'ALL';
    const closedOnly = req.query.closedOnly === 'true';

    const report = computePerformanceReport(store.recommendations, {
      quarter,
      sector,
      analyst,
      closedOnly,
    });

    res.json({ report });
  });

  // Admin Notifications endpoints
  app.get('/api/notifications', requireAdmin, (_req: Request, res: Response) => {
    const store = loadStore();
    res.json({
      alerts: store.alerts,
      config: store.notificationConfig,
    });
  });

  app.put('/api/notifications/config', requireAdmin, (req: Request, res: Response) => {
    const store = loadStore();
    const incoming = req.body as Partial<NotificationConfig>;
    store.notificationConfig = {
      ...store.notificationConfig,
      ...incoming,
      smtpPort: Number(incoming.smtpPort ?? store.notificationConfig.smtpPort) || 587,
    };
    saveStore(store);
    res.json({ config: store.notificationConfig });
  });

  app.post('/api/notifications/test', requireAdmin, async (req: Request, res: Response) => {
    const store = loadStore();
    const { recommendationId } = (req.body ?? {}) as { recommendationId?: string };
    const rec =
      store.recommendations.find((r) => r.id === recommendationId) ??
      store.recommendations[0];
    if (!rec) {
      res.status(400).json({ error: 'Không có khuyến nghị nào để gửi thử.' });
      return;
    }

    const alert = await dispatchRecommendationAlert(
      store.notificationConfig,
      rec,
      'TEST',
      rec.currentPrice,
      rec.targetPrice
    );
    store.alerts.unshift(alert);
    saveStore(store);

    res.json({
      alert,
      alerts: store.alerts,
    });
  });

  // Admin: Fetch live stock quotes without mutating server JSON store (used by Firestore sync)
  app.post('/api/market/quotes', requireAdmin, async (req: Request, res: Response) => {
    const { items } = (req.body ?? {}) as {
      items?: Array<{ id: string; ticker: string; currentPrice: number }>;
    };
    if (!Array.isArray(items)) {
      res.status(400).json({ error: 'Danh sách mã cổ phiếu không hợp lệ.' });
      return;
    }

    const quotes: Array<{ id: string; ticker: string; price: number; source: string }> = [];
    for (const item of items) {
      if (!item || !item.id || !item.ticker) continue;
      const quote = await fetchStockQuote({
        ticker: item.ticker,
        currentPrice: Number(item.currentPrice) || 10,
      } as Recommendation);
      quotes.push({
        id: item.id,
        ticker: quote.ticker,
        price: quote.price,
        source: quote.source,
      });
    }

    res.json({ quotes });
  });

  app.post('/api/market/client-quotes', requireAdmin, async (req: Request, res: Response) => {
    const { tickers } = (req.body ?? {}) as { tickers?: string[] };
    if (!Array.isArray(tickers)) {
      res.status(400).json({ error: 'Danh sách mã chứng khoán không hợp lệ.' });
      return;
    }

    const uniqueTickers = Array.from(
      new Set(
        tickers
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().toUpperCase())
          .filter((t) => /^[A-Z0-9]{2,12}$/.test(t))
      )
    ).slice(0, 25);

    const results = await Promise.all(
      uniqueTickers.map((ticker) => fetchVerifiedMarketQuoteVnd(ticker))
    );

    const quotes: Record<string, { priceVnd: number; source: string }> = {};
    for (const r of results) {
      if (r && r.priceVnd > 0) {
        quotes[r.ticker] = { priceVnd: r.priceVnd, source: r.source };
      }
    }

    res.json({
      quotes,
      syncedAt: new Date().toISOString(),
    });
  });

  // Admin: Dispatch Email & Telegram notification from server (returns AlertLog to store in Firestore)
  app.post('/api/notifications/dispatch', requireAdmin, async (req: Request, res: Response) => {
    const { config, recommendation, triggerType, triggerPrice, thresholdPrice } =
      (req.body ?? {}) as {
        config?: NotificationConfig;
        recommendation?: Recommendation;
        triggerType?: 'TARGET_HIT' | 'STOP_LOSS' | 'BUY_ZONE' | 'TEST';
        triggerPrice?: number;
        thresholdPrice?: number;
      };

    if (!config || !recommendation || !triggerType) {
      res.status(400).json({ error: 'Thiếu dữ liệu gửi cảnh báo.' });
      return;
    }

    const alert = await dispatchRecommendationAlert(
      config,
      recommendation,
      triggerType,
      Number(triggerPrice ?? recommendation.currentPrice),
      Number(thresholdPrice ?? recommendation.targetPrice)
    );
    res.json({ alert });
  });

  // Admin AI assistant endpoint
  app.post('/api/ai/assist', requireAdmin, async (req: Request, res: Response) => {
    const store = loadStore();
    const { mode, recommendationId, recommendation, report } = (req.body ?? {}) as {
      mode: AiTaskMode;
      recommendationId?: string;
      recommendation?: Recommendation;
      report?: ReturnType<typeof computePerformanceReport>;
    };

    try {
      if (mode === 'PORTFOLIO_REPORT') {
        const effectiveReport = report ?? computePerformanceReport(store.recommendations);
        const content = await generateRecommendationAiAssist({ mode, report: effectiveReport });
        res.json({ content });
        return;
      }

      const rec =
        recommendation ??
        store.recommendations.find((r) => r.id === recommendationId);
      if (!rec) {
        res.status(404).json({ error: 'Không tìm thấy cổ phiếu để phân tích.' });
        return;
      }
      const content = await generateRecommendationAiAssist({
        mode,
        recommendation: rec,
      });
      res.json({ content });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Lỗi không xác định khi gọi AI.';
      res.status(500).json({ error: message });
    }
  });

  // Admin AI real-time draft generator for Luận điểm đầu tư & Rủi ro cần lưu ý
  app.post('/api/ai/draft-thesis', requireAdmin, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        ticker?: string;
        companyName?: string;
        exchange?: string;
        sector?: string;
        action?: 'MUA' | 'BAN';
        basePrice?: number;
        currentPrice?: number;
        targetPrice?: number;
        stopLossPrice?: number;
        buyZoneMin?: number;
        buyZoneMax?: number;
      };

      const result = await generateRealtimeThesisAndRisks({
        ticker: body.ticker ?? '',
        companyName: body.companyName,
        exchange: body.exchange,
        sector: body.sector,
        action: body.action === 'BAN' ? 'BAN' : 'MUA',
        basePrice: Number(body.basePrice) || undefined,
        currentPrice: Number(body.currentPrice) || undefined,
        targetPrice: Number(body.targetPrice) || undefined,
        stopLossPrice: Number(body.stopLossPrice) || undefined,
        buyZoneMin: Number(body.buyZoneMin) || undefined,
        buyZoneMax: Number(body.buyZoneMax) || undefined,
      });

      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Không thể tạo nội dung AI thời gian thực.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hoang Du Khuyen Nghi server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
