import fs from 'fs';
import path from 'path';
import {
  AlertLog,
  NotificationConfig,
  Recommendation,
} from '../src/domain/types';
import {
  DEFAULT_NOTIFICATION_CONFIG,
  INITIAL_ALERTS,
  INITIAL_RECOMMENDATIONS,
} from './seed';

export interface StoreData {
  recommendations: Recommendation[];
  alerts: AlertLog[];
  notificationConfig: NotificationConfig;
  adminPasscode: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'vbse-store.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): StoreData {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    const initial: StoreData = {
      recommendations: INITIAL_RECOMMENDATIONS,
      alerts: INITIAL_ALERTS,
      notificationConfig: DEFAULT_NOTIFICATION_CONFIG,
      adminPasscode: 'hoangdu2026',
    };
    saveStore(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      recommendations: Array.isArray(parsed.recommendations)
        ? parsed.recommendations
        : INITIAL_RECOMMENDATIONS,
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : INITIAL_ALERTS,
      notificationConfig: {
        ...DEFAULT_NOTIFICATION_CONFIG,
        ...(parsed.notificationConfig ?? {}),
      },
      adminPasscode:
        typeof parsed.adminPasscode === 'string' && parsed.adminPasscode.trim()
          ? parsed.adminPasscode
          : 'hoangdu2026',
    };
  } catch {
    const fallback: StoreData = {
      recommendations: INITIAL_RECOMMENDATIONS,
      alerts: INITIAL_ALERTS,
      notificationConfig: DEFAULT_NOTIFICATION_CONFIG,
      adminPasscode: 'hoangdu2026',
    };
    saveStore(fallback);
    return fallback;
  }
}

export function saveStore(data: StoreData): void {
  ensureDataDir();
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf-8');
}
