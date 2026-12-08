import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  calculateReturnPct,
  isPriceInBuyZone,
  validateRecommendationInput,
} from '../domain/rules';
import {
  DEFAULT_MARGIN_SETTINGS,
  MarginCatalogItem,
  MarginGlobalSettings,
  MarginSubAccount,
} from '../domain/marginEngine';
import {
  AlertLog,
  ClientImportPlan,
  ClientPortfolio,
  ClientSupportStatus,
  MarketInsight,
  NotificationConfig,
  Recommendation,
  ScenarioVerificationStatus,
} from '../domain/types';
import {
  buildScenarioVerificationResult,
  validateMarketInsightInput,
} from '../domain/insights';
import {
  BATCH_2025_META_ID,
  BATCH_2025_RECOMMENDATIONS,
  mergeBatchRecommendationsIfNeeded,
} from '../domain/batchRecommendations2025';
import {
  auth,
  db,
  handleFirestoreError,
  isBootstrappedAdminUser,
  OperationType,
} from './client';
import {
  buildClosedRecommendationRecord,
  buildNewMarketInsightRecord,
  buildNewRecommendationRecord,
  buildSyncedRecommendationRecord,
  buildUpdatedMarketInsightRecord,
  buildUpdatedRecommendationRecord,
  sanitizeAlertForFirestore,
  sanitizeClientPortfolioForFirestore,
  sanitizeMarginConfigForFirestore,
  sanitizeMarginSubAccountForFirestore,
  sanitizeMarketInsightForFirestore,
  sanitizeNotificationConfigForFirestore,
  sanitizeRecommendationForFirestore,
} from './sanitize';

export const DEFAULT_NOTIFICATION_CONFIG: NotificationConfig = {
  emailEnabled: false,
  emailRecipients: '',
  smtpHost: 'smtp.gmail.com',
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: '',
  smtpPass: '',
  fromEmail: 'alerts@hoangdu-khuyennghi.vn',
  telegramEnabled: false,
  telegramBotToken: '',
  telegramChatId: '',
  notifyOnTargetHit: true,
  notifyOnStopLoss: true,
  notifyOnBuyZone: false,
};

async function getBearerHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = await auth.currentUser?.getIdToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchSeedSnapshot(): Promise<{
  recommendations: Recommendation[];
  alerts: AlertLog[];
  notificationConfig?: NotificationConfig;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/recommendations/seed-snapshot', { headers });
  if (!res.ok) {
    throw new Error('Không thể tải dữ liệu khởi tạo ban đầu.');
  }
  return (await res.json()) as {
    recommendations: Recommendation[];
    alerts: AlertLog[];
    notificationConfig?: NotificationConfig;
  };
}

async function dispatchAlertOnServer(payload: {
  config: NotificationConfig;
  recommendation: Recommendation;
  triggerType: 'TARGET_HIT' | 'STOP_LOSS' | 'BUY_ZONE' | 'TEST';
  triggerPrice: number;
  thresholdPrice: number;
}): Promise<AlertLog> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/notifications/dispatch', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { alert?: AlertLog; error?: string };
  if (!res.ok || !data.alert) {
    throw new Error(data.error || 'Không thể gửi cảnh báo qua máy chủ.');
  }
  return data.alert;
}

function sortByCreatedAtDesc<T extends { createdAt: string; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const cmp = b.createdAt.localeCompare(a.createdAt);
    if (cmp !== 0) return cmp;
    return b.id.localeCompare(a.id);
  });
}

function docToRecommendation(data: Record<string, unknown>, id: string): Recommendation {
  return {
    ...(data as unknown as Recommendation),
    id: (data.id as string) || id,
  };
}

function docToAlert(data: Record<string, unknown>, id: string): AlertLog {
  return {
    ...(data as unknown as AlertLog),
    id: (data.id as string) || id,
  };
}

export async function checkIsFirestoreAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (isBootstrappedAdminUser(user)) return true;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export async function ensureFirestoreSeeded(uid: string): Promise<void> {
  const bootstrapRef = doc(db, 'meta', 'bootstrap');
  let bootstrapExists = false;
  try {
    const snap = await getDoc(bootstrapRef);
    bootstrapExists = snap.exists() && snap.data()?.initialized === true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'meta/bootstrap');
  }

  if (bootstrapExists) return;

  const snapshot = await fetchSeedSnapshot();
  const ops: Array<{
    ref: ReturnType<typeof doc>;
    data: Record<string, unknown>;
  }> = [];

  for (const rec of snapshot.recommendations) {
    const clean = sanitizeRecommendationForFirestore(rec);
    const id = clean.id as string;
    ops.push({
      ref: doc(db, 'recommendations', id),
      data: { ...clean, updatedAt: serverTimestamp() },
    });
  }

  for (const alert of snapshot.alerts) {
    const clean = sanitizeAlertForFirestore(alert);
    const id = clean.id as string;
    ops.push({
      ref: doc(db, 'alerts', id),
      data: { ...clean, updatedAt: serverTimestamp() },
    });
  }

  const cfg = snapshot.notificationConfig ?? DEFAULT_NOTIFICATION_CONFIG;
  ops.push({
    ref: doc(db, 'settings', 'notifications'),
    data: {
      ...sanitizeNotificationConfigForFirestore(cfg),
      updatedAt: serverTimestamp(),
    },
  });

  ops.push({
    ref: bootstrapRef,
    data: {
      initialized: true,
      seededBy: uid,
      updatedAt: serverTimestamp(),
    },
  });

  try {
    const chunkSize = 400;
    for (let i = 0; i < ops.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + chunkSize)) {
        batch.set(op.ref, op.data);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/bootstrap');
  }
}

export async function ensureBatch2025Imported(uid: string): Promise<number> {
  const markerRef = doc(db, 'meta', BATCH_2025_META_ID);
  let alreadyImported = false;
  try {
    const snap = await getDoc(markerRef);
    alreadyImported = snap.exists() && snap.data()?.initialized === true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `meta/${BATCH_2025_META_ID}`);
  }

  if (alreadyImported) return 0;

  try {
    const batch = writeBatch(db);
    for (const rec of BATCH_2025_RECOMMENDATIONS) {
      const clean = sanitizeRecommendationForFirestore(rec);
      const id = clean.id as string;
      batch.set(doc(db, 'recommendations', id), {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(markerRef, {
      initialized: true,
      seededBy: uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return BATCH_2025_RECOMMENDATIONS.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `meta/${BATCH_2025_META_ID}`);
  }
}

export function subscribePublicRecommendations(
  onData: (recommendations: Recommendation[]) => void,
  onError: (err: Error) => void
): () => void {
  let cancelled = false;
  let bootstrapInitialized: boolean | null = null;
  let batch2025Initialized: boolean | null = null;

  const checkBootstrap = async () => {
    try {
      const [bootSnap, batchSnap] = await Promise.all([
        getDoc(doc(db, 'meta', 'bootstrap')),
        getDoc(doc(db, 'meta', BATCH_2025_META_ID)),
      ]);
      bootstrapInitialized = bootSnap.exists() && bootSnap.data()?.initialized === true;
      batch2025Initialized = batchSnap.exists() && batchSnap.data()?.initialized === true;
    } catch {
      bootstrapInitialized = false;
      batch2025Initialized = false;
    }
  };

  const bootstrapReady = checkBootstrap();

  const q = query(
    collection(db, 'recommendations'),
    where('publishStatus', '==', 'PUBLISHED')
  );

  const unsubscribe = onSnapshot(
    q,
    async (snapshot) => {
      if (cancelled) return;
      const items = snapshot.docs.map((d) =>
        docToRecommendation(d.data() as Record<string, unknown>, d.id)
      );

      if (bootstrapInitialized === null || batch2025Initialized === null) {
        await bootstrapReady;
        if (cancelled) return;
      }

      if (items.length === 0 && !bootstrapInitialized) {
        try {
          const seed = await fetchSeedSnapshot();
          if (!cancelled) {
            const publishedSeed = seed.recommendations.filter(
              (r) => r.publishStatus === 'PUBLISHED'
            );
            onData(
              sortByCreatedAtDesc(
                mergeBatchRecommendationsIfNeeded(
                  publishedSeed,
                  batch2025Initialized === true
                )
              )
            );
          }
          return;
        } catch {
          // Fall through to merged list
        }
      }

      onData(
        sortByCreatedAtDesc(
          mergeBatchRecommendationsIfNeeded(items, batch2025Initialized === true)
        )
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'recommendations');
      } catch (wrapped) {
        if (!cancelled) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );

  return () => {
    cancelled = true;
    unsubscribe();
  };
}

export function subscribeAdminData(
  uid: string,
  callbacks: {
    onRecommendations: (items: Recommendation[]) => void;
    onAlerts: (items: AlertLog[]) => void;
    onConfig: (config: NotificationConfig) => void;
    onError: (err: Error) => void;
  }
): () => void {
  let cancelled = false;
  let unsubRecs: (() => void) | null = null;
  let unsubAlerts: (() => void) | null = null;
  let unsubConfig: (() => void) | null = null;

  const start = async () => {
    try {
      await ensureFirestoreSeeded(uid);
      if (cancelled) return;
      await ensureBatch2025Imported(uid);
      if (cancelled) return;

      unsubRecs = onSnapshot(
        collection(db, 'recommendations'),
        (snap) => {
          if (cancelled) return;
          const list = snap.docs.map((d) =>
            docToRecommendation(d.data() as Record<string, unknown>, d.id)
          );
          callbacks.onRecommendations(sortByCreatedAtDesc(list));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'recommendations');
          } catch (wrapped) {
            if (!cancelled) {
              callbacks.onError(
                wrapped instanceof Error ? wrapped : new Error(String(wrapped))
              );
            }
          }
        }
      );

      unsubAlerts = onSnapshot(
        collection(db, 'alerts'),
        (snap) => {
          if (cancelled) return;
          const list = snap.docs.map((d) =>
            docToAlert(d.data() as Record<string, unknown>, d.id)
          );
          callbacks.onAlerts(sortByCreatedAtDesc(list));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'alerts');
          } catch (wrapped) {
            if (!cancelled) {
              callbacks.onError(
                wrapped instanceof Error ? wrapped : new Error(String(wrapped))
              );
            }
          }
        }
      );

      unsubConfig = onSnapshot(
        doc(db, 'settings', 'notifications'),
        (snap) => {
          if (cancelled) return;
          if (snap.exists()) {
            callbacks.onConfig({
              ...DEFAULT_NOTIFICATION_CONFIG,
              ...(snap.data() as Partial<NotificationConfig>),
            });
          } else {
            callbacks.onConfig(DEFAULT_NOTIFICATION_CONFIG);
          }
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, 'settings/notifications');
          } catch (wrapped) {
            if (!cancelled) {
              callbacks.onError(
                wrapped instanceof Error ? wrapped : new Error(String(wrapped))
              );
            }
          }
        }
      );
    } catch (err) {
      if (!cancelled) {
        callbacks.onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  };

  void start();

  return () => {
    cancelled = true;
    unsubRecs?.();
    unsubAlerts?.();
    unsubConfig?.();
  };
}

export async function createRecommendationInFirestore(
  payload: Partial<Recommendation>
): Promise<Recommendation> {
  const newRec = buildNewRecommendationRecord(payload, new Date().toISOString());
  const errors = validateRecommendationInput(newRec);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const clean = sanitizeRecommendationForFirestore(newRec);
  const path = `recommendations/${newRec.id}`;
  try {
    await setDoc(doc(db, 'recommendations', newRec.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return newRec;
}

export async function updateRecommendationInFirestore(
  existing: Recommendation,
  payload: Partial<Recommendation> & { forceReopen?: boolean },
  config: NotificationConfig
): Promise<{ recommendation: Recommendation; triggeredAlert: AlertLog | null }> {
  const nowIso = new Date().toISOString();
  const { recommendation: updated, transitioned } =
    buildUpdatedRecommendationRecord(existing, payload, nowIso);

  const errors = validateRecommendationInput(updated);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }

  const clean = sanitizeRecommendationForFirestore(updated);
  const updatePayload: Record<string, unknown> = {
    ...clean,
    updatedAt: serverTimestamp(),
  };

  if (payload.forceReopen && updated.status === 'OPEN') {
    updatePayload.closedAt = deleteField();
    updatePayload.closedPrice = deleteField();
    updatePayload.closeReason = deleteField();
    updatePayload.closeType = deleteField();
  }

  const path = `recommendations/${existing.id}`;
  try {
    await updateDoc(doc(db, 'recommendations', existing.id), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  let triggeredAlert: AlertLog | null = null;
  if (
    transitioned &&
    updated.publishStatus === 'PUBLISHED' &&
    (updated.status === 'TARGET_HIT' || updated.status === 'STOP_LOSS')
  ) {
    const shouldNotify =
      (updated.status === 'TARGET_HIT' && config.notifyOnTargetHit) ||
      (updated.status === 'STOP_LOSS' && config.notifyOnStopLoss);

    if (shouldNotify) {
      const threshold =
        updated.status === 'TARGET_HIT'
          ? updated.targetPrice
          : updated.stopLossPrice;
      try {
        triggeredAlert = await dispatchAlertOnServer({
          config,
          recommendation: updated,
          triggerType: updated.status,
          triggerPrice: updated.currentPrice,
          thresholdPrice: threshold,
        });
      } catch {
        const ret = calculateReturnPct(
          updated.action,
          updated.basePrice,
          updated.currentPrice
        );
        triggeredAlert = {
          id: `alert-${updated.ticker.toLowerCase()}-${Date.now()}`,
          recommendationId: updated.id,
          ticker: updated.ticker,
          companyName: updated.companyName,
          action: updated.action,
          triggerType: updated.status,
          triggerPrice: updated.currentPrice,
          thresholdPrice: threshold,
          returnPct: ret,
          message: `[Hoàng Dự] ${updated.ticker} (${updated.action}) chạm ${updated.status === 'TARGET_HIT' ? 'MỤC TIÊU' : 'CẮT LỖ'} tại ${updated.currentPrice.toFixed(2)}.`,
          createdAt: nowIso,
          deliveries: [
            {
              channel: 'IN_APP',
              status: 'SENT',
              detail: 'Đã ghi nhận vào Firestore.',
            },
          ],
        };
      }
      await saveAlertLogInFirestore(triggeredAlert);
    }
  }

  return { recommendation: updated, triggeredAlert };
}

export async function closeRecommendationInFirestore(
  existing: Recommendation,
  outcome: 'TARGET_HIT' | 'STOP_LOSS',
  closePrice: number,
  config: NotificationConfig
): Promise<{ recommendation: Recommendation; triggeredAlert: AlertLog | null }> {
  const nowIso = new Date().toISOString();
  const updatedRec = buildClosedRecommendationRecord(
    existing,
    outcome,
    closePrice,
    nowIso
  );

  const clean = sanitizeRecommendationForFirestore(updatedRec);
  const path = `recommendations/${existing.id}`;
  try {
    await updateDoc(doc(db, 'recommendations', existing.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  let triggeredAlert: AlertLog | null = null;
  if (updatedRec.publishStatus === 'PUBLISHED') {
    const shouldNotify =
      (outcome === 'TARGET_HIT' && config.notifyOnTargetHit) ||
      (outcome === 'STOP_LOSS' && config.notifyOnStopLoss);

    if (shouldNotify) {
      const threshold =
        outcome === 'TARGET_HIT'
          ? updatedRec.targetPrice
          : updatedRec.stopLossPrice;
      try {
        triggeredAlert = await dispatchAlertOnServer({
          config,
          recommendation: updatedRec,
          triggerType: outcome,
          triggerPrice: updatedRec.closedPrice ?? updatedRec.currentPrice,
          thresholdPrice: threshold,
        });
      } catch {
        const ret = calculateReturnPct(
          updatedRec.action,
          updatedRec.basePrice,
          updatedRec.closedPrice ?? updatedRec.currentPrice
        );
        triggeredAlert = {
          id: `alert-${updatedRec.ticker.toLowerCase()}-${Date.now()}`,
          recommendationId: updatedRec.id,
          ticker: updatedRec.ticker,
          companyName: updatedRec.companyName,
          action: updatedRec.action,
          triggerType: outcome,
          triggerPrice: updatedRec.closedPrice ?? updatedRec.currentPrice,
          thresholdPrice: threshold,
          returnPct: ret,
          message: `[Hoàng Dự] ${updatedRec.ticker} đã đóng vị thế ${outcome === 'TARGET_HIT' ? 'CHỐT LỜI' : 'CẮT LỖ'} tại ${(updatedRec.closedPrice ?? updatedRec.currentPrice).toFixed(2)}.`,
          createdAt: nowIso,
          deliveries: [
            {
              channel: 'IN_APP',
              status: 'SENT',
              detail: 'Đã lưu trạng thái đóng vị thế vào Firestore.',
            },
          ],
        };
      }
      await saveAlertLogInFirestore(triggeredAlert);
    }
  }

  return { recommendation: updatedRec, triggeredAlert };
}

export async function deleteRecommendationInFirestore(id: string): Promise<void> {
  const path = `recommendations/${id}`;
  try {
    await deleteDoc(doc(db, 'recommendations', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function bulkDeleteRecommendationsInFirestore(
  ids: string[]
): Promise<number> {
  if (ids.length === 0) return 0;
  try {
    const chunkSize = 400;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const id of ids.slice(i, i + chunkSize)) {
        batch.delete(doc(db, 'recommendations', id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'recommendations');
  }
  return ids.length;
}

export async function syncMarketPricesInFirestore(
  allRecommendations: Recommendation[],
  config: NotificationConfig,
  options?: { recommendationId?: string; customPrice?: number }
): Promise<{
  updates: Array<{
    id: string;
    ticker: string;
    oldPrice: number;
    newPrice: number;
    oldStatus: string;
    newStatus: string;
    source: string;
  }>;
  newAlerts: AlertLog[];
}> {
  const targetRecs = allRecommendations.filter((rec) => {
    if (options?.recommendationId && rec.id !== options.recommendationId) {
      return false;
    }
    return true;
  });

  if (options?.recommendationId) {
    const single = targetRecs[0];
    if (!single) {
      throw new Error('Không tìm thấy mã cổ phiếu để cập nhật giá.');
    }
    if (single.status !== 'OPEN') {
      throw new Error(
        'Vị thế đã đóng và ghi nhận kết quả. Hãy dùng Chỉnh sửa nếu muốn mở lại vị thế.'
      );
    }
  }

  const openRecs = targetRecs.filter((r) => r.status === 'OPEN');
  if (openRecs.length === 0) {
    return { updates: [], newAlerts: [] };
  }

  const quoteMap = new Map<string, { price: number; source: string }>();

  if (
    options?.recommendationId &&
    typeof options.customPrice === 'number' &&
    Number.isFinite(options.customPrice) &&
    options.customPrice > 0
  ) {
    quoteMap.set(options.recommendationId, {
      price: Math.round((options.customPrice + Number.EPSILON) * 100) / 100,
      source: 'Cập nhật giá kiểm thử thị trường',
    });
  } else {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/market/quotes', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        items: openRecs.map((r) => ({
          id: r.id,
          ticker: r.ticker,
          currentPrice: r.currentPrice,
        })),
      }),
    });
    const data = (await res.json()) as {
      quotes?: Array<{ id: string; price: number; source: string }>;
      error?: string;
    };
    if (!res.ok || !Array.isArray(data.quotes)) {
      throw new Error(data.error || 'Không thể lấy dữ liệu giá thị trường.');
    }
    for (const q of data.quotes) {
      quoteMap.set(q.id, { price: q.price, source: q.source });
    }
  }

  const nowIso = new Date().toISOString();
  const updates: Array<{
    id: string;
    ticker: string;
    oldPrice: number;
    newPrice: number;
    oldStatus: string;
    newStatus: string;
    source: string;
  }> = [];
  const newAlerts: AlertLog[] = [];
  const batch = writeBatch(db);
  let writeCount = 0;

  for (const rec of openRecs) {
    const quote = quoteMap.get(rec.id);
    if (!quote) continue;

    const { recommendation: updatedRec, transitioned } =
      buildSyncedRecommendationRecord(rec, quote.price, quote.source, nowIso);

    const clean = sanitizeRecommendationForFirestore(updatedRec);
    batch.update(doc(db, 'recommendations', rec.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    writeCount++;

    updates.push({
      id: rec.id,
      ticker: rec.ticker,
      oldPrice: rec.currentPrice,
      newPrice: quote.price,
      oldStatus: rec.status,
      newStatus: updatedRec.status,
      source: quote.source,
    });

    if (updatedRec.publishStatus === 'PUBLISHED') {
      if (
        transitioned &&
        (updatedRec.status === 'TARGET_HIT' || updatedRec.status === 'STOP_LOSS')
      ) {
        const enabled =
          (updatedRec.status === 'TARGET_HIT' && config.notifyOnTargetHit) ||
          (updatedRec.status === 'STOP_LOSS' && config.notifyOnStopLoss);
        if (enabled) {
          const threshold =
            updatedRec.status === 'TARGET_HIT'
              ? updatedRec.targetPrice
              : updatedRec.stopLossPrice;
          try {
            const alert = await dispatchAlertOnServer({
              config,
              recommendation: updatedRec,
              triggerType: updatedRec.status,
              triggerPrice: quote.price,
              thresholdPrice: threshold,
            });
            newAlerts.push(alert);
          } catch {
            // Skip external dispatch failure; price update still commits
          }
        }
      } else if (
        updatedRec.status === 'OPEN' &&
        config.notifyOnBuyZone &&
        !isPriceInBuyZone(updatedRec.buyZoneMin, updatedRec.buyZoneMax, rec.currentPrice) &&
        isPriceInBuyZone(updatedRec.buyZoneMin, updatedRec.buyZoneMax, quote.price)
      ) {
        try {
          const alert = await dispatchAlertOnServer({
            config,
            recommendation: updatedRec,
            triggerType: 'BUY_ZONE',
            triggerPrice: quote.price,
            thresholdPrice: updatedRec.buyZoneMax,
          });
          newAlerts.push(alert);
        } catch {
          // Skip external dispatch failure
        }
      }
    }
  }

  for (const alert of newAlerts) {
    const cleanAlert = sanitizeAlertForFirestore(alert);
    batch.set(doc(db, 'alerts', cleanAlert.id as string), {
      ...cleanAlert,
      updatedAt: serverTimestamp(),
    });
    writeCount++;
  }

  if (writeCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'recommendations');
    }
  }

  return { updates, newAlerts };
}

export async function saveNotificationConfigInFirestore(
  config: NotificationConfig
): Promise<void> {
  const clean = sanitizeNotificationConfigForFirestore(config);
  try {
    await setDoc(doc(db, 'settings', 'notifications'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/notifications');
  }
}

export async function saveAlertLogInFirestore(alert: AlertLog): Promise<void> {
  const clean = sanitizeAlertForFirestore(alert);
  const id = clean.id as string;
  try {
    await setDoc(doc(db, 'alerts', id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `alerts/${id}`);
  }
}

export async function sendTestNotificationInFirestore(
  rec: Recommendation,
  config: NotificationConfig
): Promise<AlertLog> {
  const alert = await dispatchAlertOnServer({
    config,
    recommendation: rec,
    triggerType: 'TEST',
    triggerPrice: rec.currentPrice,
    thresholdPrice: rec.targetPrice,
  });
  await saveAlertLogInFirestore(alert);
  return alert;
}

// ==========================================
// Market Insights – Góc nhìn thị trường
// ==========================================

async function fetchInsightsSeedSnapshot(): Promise<MarketInsight[]> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/market-insights/seed-snapshot', { headers });
  if (!res.ok) {
    throw new Error('Không thể tải dữ liệu bản tin thị trường khởi tạo.');
  }
  const data = (await res.json()) as { insights?: MarketInsight[] };
  return Array.isArray(data.insights) ? data.insights : [];
}

function sortInsightsDesc(items: MarketInsight[]): MarketInsight[] {
  return [...items].sort((a, b) => {
    const dateCmp = b.sessionDate.localeCompare(a.sessionDate);
    if (dateCmp !== 0) return dateCmp;
    const createdCmp = b.createdAt.localeCompare(a.createdAt);
    if (createdCmp !== 0) return createdCmp;
    return b.id.localeCompare(a.id);
  });
}

function docToMarketInsight(data: Record<string, unknown>, id: string): MarketInsight {
  return {
    ...(data as unknown as MarketInsight),
    id: (data.id as string) || id,
  };
}

export async function ensureInsightsSeeded(uid: string): Promise<void> {
  const bootstrapRef = doc(db, 'meta', 'insightsBootstrap');
  let bootstrapExists = false;
  try {
    const snap = await getDoc(bootstrapRef);
    bootstrapExists = snap.exists() && snap.data()?.initialized === true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'meta/insightsBootstrap');
  }

  if (bootstrapExists) return;

  const insights = await fetchInsightsSeedSnapshot();
  for (const insight of insights) {
    const clean = sanitizeMarketInsightForFirestore(insight);
    const id = clean.id as string;
    const insightRef = doc(db, 'marketInsights', id);
    let exists = false;
    try {
      const existingSnap = await getDoc(insightRef);
      exists = existingSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `marketInsights/${id}`);
    }

    if (!exists) {
      try {
        await setDoc(insightRef, {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `marketInsights/${id}`);
      }
    }
  }

  try {
    await setDoc(bootstrapRef, {
      initialized: true,
      seededBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/insightsBootstrap');
  }
}

export function subscribePublicMarketInsights(
  onData: (insights: MarketInsight[]) => void,
  onError: (err: Error) => void
): () => void {
  let cancelled = false;
  let bootstrapInitialized: boolean | null = null;

  const checkBootstrap = async () => {
    try {
      const snap = await getDoc(doc(db, 'meta', 'insightsBootstrap'));
      bootstrapInitialized = snap.exists() && snap.data()?.initialized === true;
    } catch {
      bootstrapInitialized = false;
    }
  };

  void checkBootstrap();

  const q = query(
    collection(db, 'marketInsights'),
    where('publishStatus', '==', 'PUBLISHED')
  );

  const unsubscribe = onSnapshot(
    q,
    async (snapshot) => {
      if (cancelled) return;
      const items = snapshot.docs.map((d) =>
        docToMarketInsight(d.data() as Record<string, unknown>, d.id)
      );

      if (items.length === 0) {
        if (bootstrapInitialized === null) {
          await checkBootstrap();
        }
        if (!bootstrapInitialized) {
          try {
            const seedItems = await fetchInsightsSeedSnapshot();
            if (!cancelled) {
              onData(
                sortInsightsDesc(
                  seedItems.filter((i) => i.publishStatus === 'PUBLISHED')
                )
              );
            }
            return;
          } catch {
            // Fall through to empty list
          }
        }
      }

      onData(sortInsightsDesc(items));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'marketInsights');
      } catch (wrapped) {
        if (!cancelled) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );

  return () => {
    cancelled = true;
    unsubscribe();
  };
}

export function subscribeAdminMarketInsights(
  uid: string,
  callbacks: {
    onInsights: (items: MarketInsight[]) => void;
    onError: (err: Error) => void;
  }
): () => void {
  let cancelled = false;
  let unsub: (() => void) | null = null;

  const start = async () => {
    try {
      await ensureInsightsSeeded(uid);
      if (cancelled) return;

      unsub = onSnapshot(
        collection(db, 'marketInsights'),
        (snap) => {
          if (cancelled) return;
          const list = snap.docs.map((d) =>
            docToMarketInsight(d.data() as Record<string, unknown>, d.id)
          );
          callbacks.onInsights(sortInsightsDesc(list));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'marketInsights');
          } catch (wrapped) {
            if (!cancelled) {
              callbacks.onError(
                wrapped instanceof Error ? wrapped : new Error(String(wrapped))
              );
            }
          }
        }
      );
    } catch (err) {
      if (!cancelled) {
        callbacks.onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  };

  void start();

  return () => {
    cancelled = true;
    unsub?.();
  };
}

export async function createMarketInsightInFirestore(
  payload: Partial<MarketInsight>
): Promise<MarketInsight> {
  const newInsight = buildNewMarketInsightRecord(payload, new Date().toISOString());
  const errors = validateMarketInsightInput(newInsight);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const clean = sanitizeMarketInsightForFirestore(newInsight);
  const path = `marketInsights/${newInsight.id}`;
  try {
    await setDoc(doc(db, 'marketInsights', newInsight.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return newInsight;
}

export async function updateMarketInsightInFirestore(
  existing: MarketInsight,
  payload: Partial<MarketInsight>
): Promise<MarketInsight> {
  const updated = buildUpdatedMarketInsightRecord(existing, payload);
  const errors = validateMarketInsightInput(updated);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const clean = sanitizeMarketInsightForFirestore(updated);
  const path = `marketInsights/${existing.id}`;
  try {
    await updateDoc(doc(db, 'marketInsights', existing.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return updated;
}

export async function verifyInsightScenarioInFirestore(
  existing: MarketInsight,
  input: {
    status: ScenarioVerificationStatus;
    actualCloseIndex?: number;
    actualIndexChangePct?: number;
    actualSummary?: string;
  }
): Promise<MarketInsight> {
  const nextVerification = buildScenarioVerificationResult({
    requestedStatus: input.status,
    actualCloseIndex: input.actualCloseIndex,
    actualIndexChangePct: input.actualIndexChangePct,
    actualSummary: input.actualSummary,
    nowIso: new Date().toISOString(),
  });

  const updated = buildUpdatedMarketInsightRecord(existing, {
    scenarioVerification: nextVerification,
  });
  const clean = sanitizeMarketInsightForFirestore(updated);
  const path = `marketInsights/${existing.id}`;
  try {
    await updateDoc(doc(db, 'marketInsights', existing.id), {
      scenarioVerification: clean.scenarioVerification,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return updated;
}

export async function deleteMarketInsightInFirestore(id: string): Promise<void> {
  const path = `marketInsights/${id}`;
  try {
    await deleteDoc(doc(db, 'marketInsights', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function bulkDeleteMarketInsightsInFirestore(
  ids: string[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  try {
    const chunkSize = 400;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, 'marketInsights', id));
      }
      await batch.commit();
    }
    return uniqueIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'marketInsights');
  }
}

// ==========================================
// Client Portfolios – Quản lý khách hàng & Danh mục (Admin only)
// ==========================================

function docToClientPortfolio(
  data: Record<string, unknown>,
  id: string
): ClientPortfolio {
  return {
    ...(data as unknown as ClientPortfolio),
    id: (data.id as string) || id,
    phone: typeof data.phone === 'string' ? data.phone : '',
    gender: typeof data.gender === 'string' ? data.gender : '',
    birthDate: typeof data.birthDate === 'string' ? data.birthDate : '',
    email: typeof data.email === 'string' ? data.email : '',
    address: typeof data.address === 'string' ? data.address : '',
    openedDate: typeof data.openedDate === 'string' ? data.openedDate : '',
    accountStatus: typeof data.accountStatus === 'string' ? data.accountStatus : '',
    holdings: Array.isArray(data.holdings)
      ? (data.holdings as ClientPortfolio['holdings'])
      : [],
    holdingTickers: Array.isArray(data.holdingTickers)
      ? (data.holdingTickers as string[])
      : [],
    marginLoans: Array.isArray(data.marginLoans)
      ? (data.marginLoans as NonNullable<ClientPortfolio['marginLoans']>)
      : [],
  };
}

function sortClients(items: ClientPortfolio[]): ClientPortfolio[] {
  return [...items].sort((a, b) => a.accountNumber.localeCompare(b.accountNumber));
}

export function subscribeAdminClientPortfolios(callbacks: {
  onClients: (items: ClientPortfolio[]) => void;
  onError: (err: Error) => void;
}): () => void {
  let cancelled = false;

  const unsubscribe = onSnapshot(
    collection(db, 'clientPortfolios'),
    (snap) => {
      if (cancelled) return;
      const list = snap.docs.map((d) =>
        docToClientPortfolio(d.data() as Record<string, unknown>, d.id)
      );
      callbacks.onClients(sortClients(list));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'clientPortfolios');
      } catch (wrapped) {
        if (!cancelled) {
          callbacks.onError(
            wrapped instanceof Error ? wrapped : new Error(String(wrapped))
          );
        }
      }
    }
  );

  return () => {
    cancelled = true;
    unsubscribe();
  };
}

export async function saveClientPortfolioInFirestore(
  client: ClientPortfolio,
  isExisting: boolean
): Promise<ClientPortfolio> {
  const clean = sanitizeClientPortfolioForFirestore(client);
  const id = clean.id as string;
  const path = `clientPortfolios/${id}`;
  try {
    await setDoc(doc(db, 'clientPortfolios', id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      isExisting ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
  return {
    ...client,
    id,
  };
}

export async function updateClientSupportInFirestore(
  clientId: string,
  payload: {
    supportStatus: ClientSupportStatus;
    lastContactedAt: string;
    notes: string;
  }
): Promise<void> {
  const path = `clientPortfolios/${clientId}`;
  try {
    await updateDoc(doc(db, 'clientPortfolios', clientId), {
      supportStatus: payload.supportStatus,
      lastContactedAt: payload.lastContactedAt.slice(0, 40),
      notes: payload.notes.trim().slice(0, 1500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function applyClientImportPlanInFirestore(
  plan: ClientImportPlan,
  currentMarginConfig?: {
    settings: MarginGlobalSettings;
    catalog: MarginCatalogItem[];
  }
): Promise<{
  created: number;
  updated: number;
  deleted: number;
  marginSubAccountsSynced: number;
  marginCatalogSynced: number;
}> {
  type BatchOp =
    | { kind: 'set'; col: string; id: string; data: Record<string, unknown> }
    | { kind: 'delete'; col: string; id: string };

  const ops: BatchOp[] = [];

  for (const item of plan.toCreate) {
    const clean = sanitizeClientPortfolioForFirestore(item);
    ops.push({
      kind: 'set',
      col: 'clientPortfolios',
      id: clean.id as string,
      data: { ...clean, updatedAt: serverTimestamp() },
    });
  }

  for (const item of plan.toUpdate) {
    const clean = sanitizeClientPortfolioForFirestore(item);
    ops.push({
      kind: 'set',
      col: 'clientPortfolios',
      id: clean.id as string,
      data: { ...clean, updatedAt: serverTimestamp() },
    });
  }

  for (const id of plan.toDeleteIds) {
    ops.push({ kind: 'delete', col: 'clientPortfolios', id });
  }

  const marginSubs = plan.marginSubAccountsToUpsert ?? [];
  for (const mAcc of marginSubs) {
    const clean = sanitizeMarginSubAccountForFirestore(mAcc);
    ops.push({
      kind: 'set',
      col: 'marginAccounts',
      id: clean.id as string,
      data: { ...clean, updatedAt: serverTimestamp() },
    });
  }

  const incomingCatalog = plan.marginCatalogToMerge ?? [];
  if (incomingCatalog.length > 0) {
    const baseSettings = currentMarginConfig?.settings ?? DEFAULT_MARGIN_SETTINGS;
    const mergedMap = new Map<string, MarginCatalogItem>();
    for (const item of currentMarginConfig?.catalog ?? []) {
      if (item?.code) {
        mergedMap.set(item.code.trim().toUpperCase(), { ...item });
      }
    }
    for (const inc of incomingCatalog) {
      const code = inc.code.trim().toUpperCase();
      if (!code) continue;
      const prev = mergedMap.get(code) ?? { code, inDM: true, Rn: 0, Re: 1 };
      const next: MarginCatalogItem = {
        ...prev,
        code,
        inDM: inc.inDM ?? prev.inDM ?? true,
        ...(inc.ex ? { ex: inc.ex } : {}),
        ...(inc.R !== undefined && inc.R !== null ? { R: inc.R } : {}),
        ...(inc.Rm !== undefined && inc.Rm !== null ? { Rm: inc.Rm } : {}),
        ...(inc.Rn !== undefined && inc.Rn !== null ? { Rn: inc.Rn } : {}),
        ...(inc.Re !== undefined && inc.Re !== null ? { Re: inc.Re } : {}),
        ...(inc.G !== undefined && inc.G !== null ? { G: inc.G } : {}),
        ...(inc.MP !== undefined && inc.MP !== null ? { MP: inc.MP } : {}),
        ...(inc.room !== undefined && inc.room !== null ? { room: inc.room } : {}),
        ...(inc.L7 !== undefined && inc.L7 !== null ? { L7: inc.L7 } : {}),
      };
      mergedMap.set(code, next);
    }
    const cleanCfg = sanitizeMarginConfigForFirestore(
      baseSettings,
      Array.from(mergedMap.values())
    );
    ops.push({
      kind: 'set',
      col: 'settings',
      id: 'marginConfig',
      data: { ...cleanCfg, updatedAt: serverTimestamp() },
    });
  }

  const chunkSize = 400;
  try {
    for (let i = 0; i < ops.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + chunkSize)) {
        const ref = doc(db, op.col, op.id);
        if (op.kind === 'set') {
          batch.set(ref, op.data);
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'clientPortfolios');
  }

  return {
    created: plan.toCreate.length,
    updated: plan.toUpdate.length,
    deleted: plan.toDeleteIds.length,
    marginSubAccountsSynced: marginSubs.length,
    marginCatalogSynced: incomingCatalog.length,
  };
}

export async function deleteClientPortfolioInFirestore(id: string): Promise<void> {
  const path = `clientPortfolios/${id}`;
  try {
    await deleteDoc(doc(db, 'clientPortfolios', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function bulkDeleteClientPortfoliosInFirestore(
  ids: string[]
): Promise<number> {
  if (ids.length === 0) return 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < ids.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const id of ids.slice(i, i + chunkSize)) {
        batch.delete(doc(db, 'clientPortfolios', id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'clientPortfolios');
  }
  return ids.length;
}

// ==========================================
// Margin Management Workspace – Quản lý Ký quỹ (Admin only)
// ==========================================

function docToMarginSubAccount(
  data: Record<string, unknown>,
  id: string
): MarginSubAccount {
  return {
    ...(data as unknown as MarginSubAccount),
    id: (data.id as string) || id,
    sub: typeof data.sub === 'string' ? data.sub : id,
    baseAccount: typeof data.baseAccount === 'string' ? data.baseAccount : '',
    name: typeof data.name === 'string' ? data.name : '',
    C: Number(data.C) || 0,
    C1: Number(data.C1) || 0,
    C4: Number(data.C4) || 0,
    C6: Number(data.C6) || 0,
    Dx: Number(data.Dx) || 0,
    T205: Number(data.T205) || 0,
    pend: Number(data.pend) || 0,
    Rw: typeof data.Rw === 'number' ? data.Rw : DEFAULT_MARGIN_SETTINGS.defRw,
    Rf: typeof data.Rf === 'number' ? data.Rf : DEFAULT_MARGIN_SETTINGS.defRf,
    Rre: typeof data.Rre === 'number' ? data.Rre : DEFAULT_MARGIN_SETTINGS.defRre,
    Rc: Number(data.Rc) || 0,
    X: Number(data.X) || 0,
    Rrut: typeof data.Rrut === 'number' ? data.Rrut : 0.5,
    holdings: Array.isArray(data.holdings)
      ? (data.holdings as MarginSubAccount['holdings'])
      : [],
    loans: Array.isArray(data.loans)
      ? (data.loans as MarginSubAccount['loans'])
      : [],
  };
}

export function subscribeAdminMarginWorkspace(callbacks: {
  onAccounts: (items: MarginSubAccount[]) => void;
  onConfig: (payload: {
    settings: MarginGlobalSettings;
    catalog: MarginCatalogItem[];
  }) => void;
  onError: (err: Error) => void;
}): () => void {
  let cancelled = false;

  const unsubAccounts = onSnapshot(
    collection(db, 'marginAccounts'),
    (snap) => {
      if (cancelled) return;
      const list = snap.docs
        .map((d) => docToMarginSubAccount(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => a.sub.localeCompare(b.sub));
      callbacks.onAccounts(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'marginAccounts');
      } catch (wrapped) {
        if (!cancelled) {
          callbacks.onError(
            wrapped instanceof Error ? wrapped : new Error(String(wrapped))
          );
        }
      }
    }
  );

  const unsubConfig = onSnapshot(
    doc(db, 'settings', 'marginConfig'),
    (snap) => {
      if (cancelled) return;
      if (snap.exists()) {
        const raw = snap.data() as {
          settings?: Partial<MarginGlobalSettings>;
          catalog?: MarginCatalogItem[];
        };
        callbacks.onConfig({
          settings: {
            ...DEFAULT_MARGIN_SETTINGS,
            ...(raw.settings ?? {}),
          },
          catalog: Array.isArray(raw.catalog) ? raw.catalog : [],
        });
      } else {
        callbacks.onConfig({
          settings: DEFAULT_MARGIN_SETTINGS,
          catalog: [],
        });
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'settings/marginConfig');
      } catch (wrapped) {
        if (!cancelled) {
          callbacks.onError(
            wrapped instanceof Error ? wrapped : new Error(String(wrapped))
          );
        }
      }
    }
  );

  return () => {
    cancelled = true;
    unsubAccounts();
    unsubConfig();
  };
}

export async function saveMarginSubAccountInFirestore(
  acc: MarginSubAccount
): Promise<MarginSubAccount> {
  const clean = sanitizeMarginSubAccountForFirestore(acc);
  const id = clean.id as string;
  const path = `marginAccounts/${id}`;
  try {
    await setDoc(doc(db, 'marginAccounts', id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  return {
    ...acc,
    id,
    sub: clean.sub as string,
    baseAccount: clean.baseAccount as string,
  };
}

export async function bulkSaveMarginSubAccountsInFirestore(
  accounts: MarginSubAccount[]
): Promise<number> {
  if (accounts.length === 0) return 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < accounts.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const acc of accounts.slice(i, i + chunkSize)) {
        const clean = sanitizeMarginSubAccountForFirestore(acc);
        const id = clean.id as string;
        batch.set(doc(db, 'marginAccounts', id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'marginAccounts');
  }
  return accounts.length;
}

export async function deleteMarginSubAccountInFirestore(id: string): Promise<void> {
  const path = `marginAccounts/${id}`;
  try {
    await deleteDoc(doc(db, 'marginAccounts', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMarginConfigInFirestore(
  settings: MarginGlobalSettings,
  catalog: MarginCatalogItem[]
): Promise<void> {
  const clean = sanitizeMarginConfigForFirestore(settings, catalog);
  try {
    await setDoc(doc(db, 'settings', 'marginConfig'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/marginConfig');
  }
}

