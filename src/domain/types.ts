export type RecommendationAction = 'MUA' | 'BAN';
export type RecommendationStatus = 'OPEN' | 'TARGET_HIT' | 'STOP_LOSS';
export type PublishStatus = 'PUBLISHED' | 'DRAFT';

export type ExchangeCode = 'HOSE' | 'HNX' | 'UPCOM';

export const STANDARD_SECTORS = [
  'Bất động sản',
  'Ngân hàng',
  'Thực phẩm và đồ uống',
  'Dịch vụ tài chính',
  'Công ty chứng khoán',
  'Dịch vụ đầu tư',
  'Tài chính đa dạng',
  'Quản lý và giám sát tài sản',
  'Các sản phẩm và dịch vụ công nghiệp',
  'Các dịch vụ hạ tầng',
  'Du lịch và giải trí',
  'Tài nguyên cơ bản',
  'Bán lẻ',
  'Viễn thông',
  'Xây dựng và vật liệu xây dựng',
  'Năng lượng',
  'Hóa chất',
  'Công nghệ thông tin',
  'Bảo hiểm',
  'Chăm sóc sức khỏe',
  'Hàng tiêu dùng cá nhân và gia đình',
  'Cửa hàng tiện lợi',
  'Ôtô và linh kiện ôtô',
  'Truyền thông',
] as const;

export const LEGACY_SECTORS = [
  'Thép & Vật liệu',
  'Công nghệ',
  'Chứng khoán',
  'Dầu khí & Năng lượng',
  'Thực phẩm & Đồ uống',
] as const;

export const ALL_SECTORS = [...STANDARD_SECTORS, ...LEGACY_SECTORS] as const;

export type Sector = (typeof ALL_SECTORS)[number];

export interface TechnicalIndicators {
  rsi14: number;
  macdSignal: 'Tích cực' | 'Trung tính' | 'Tiêu cực';
  ma20: number;
  ma50: number;
  volumeRatio: number;
  pe: number;
  pb: number;
  roe: number;
}

export interface PriceCandle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Recommendation {
  id: string;
  ticker: string;
  companyName: string;
  exchange: ExchangeCode;
  sector: Sector;
  action: RecommendationAction;
  analyst: string;
  analystRole: string;
  publishStatus: PublishStatus;
  status: RecommendationStatus;
  createdAt: string;
  closedAt?: string;
  closedPrice?: number;
  closeReason?: 'TAKE_PROFIT' | 'STOP_LOSS';
  closeType?: 'MANUAL' | 'AUTO';
  buyZoneMin: number;
  buyZoneMax: number;
  basePrice: number;
  currentPrice: number;
  targetPrice: number;
  stopLossPrice: number;
  peakReturnPct: number;
  thesis: string;
  risks: string;
  technicals: TechnicalIndicators;
  priceHistory: PriceCandle[];
  lastSyncedAt: string;
  priceSource: string;
}

export type AlertTriggerType = 'TARGET_HIT' | 'STOP_LOSS' | 'BUY_ZONE' | 'TEST';
export type AlertChannel = 'EMAIL' | 'TELEGRAM' | 'IN_APP';
export type AlertDeliveryStatus = 'SENT' | 'FAILED' | 'RECORDED_ONLY';

export interface AlertDeliveryResult {
  channel: AlertChannel;
  status: AlertDeliveryStatus;
  detail: string;
}

export interface AlertLog {
  id: string;
  recommendationId: string;
  ticker: string;
  companyName: string;
  action: RecommendationAction;
  triggerType: AlertTriggerType;
  triggerPrice: number;
  thresholdPrice: number;
  returnPct: number;
  message: string;
  createdAt: string;
  deliveries: AlertDeliveryResult[];
}

export interface NotificationConfig {
  emailEnabled: boolean;
  emailRecipients: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  fromEmail: string;
  telegramEnabled: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  notifyOnTargetHit: boolean;
  notifyOnStopLoss: boolean;
  notifyOnBuyZone: boolean;
}

export interface DashboardSummary {
  total: number;
  open: number;
  targetHit: number;
  stopLoss: number;
  drafts: number;
  winRatePct: number;
  avgReturnPct: number;
}

export interface PeriodPerformanceRow {
  key: string;
  label: string;
  total: number;
  open: number;
  targetHit: number;
  stopLoss: number;
  winRatePct: number;
  avgReturnPct: number;
  cumulativeReturnPct: number;
  bestTicker: string | null;
  bestReturnPct: number | null;
}

export interface SectorPerformanceRow {
  sector: string;
  total: number;
  open: number;
  targetHit: number;
  stopLoss: number;
  winRatePct: number;
  avgReturnPct: number;
  bestTicker: string | null;
  bestReturnPct: number | null;
  worstTicker: string | null;
  worstReturnPct: number | null;
}

export interface AnalystPerformanceRow {
  analyst: string;
  analystRole: string;
  total: number;
  open: number;
  targetHit: number;
  stopLoss: number;
  winRatePct: number;
  avgReturnPct: number;
  avgHoldingDays: number;
  topPickTicker: string | null;
  topPickReturnPct: number | null;
}

export interface PerformanceReport {
  overview: {
    total: number;
    open: number;
    targetHit: number;
    stopLoss: number;
    winRatePct: number;
    avgReturnPct: number;
    medianReturnPct: number;
    bestTicker: string | null;
    bestReturnPct: number | null;
    worstTicker: string | null;
    worstReturnPct: number | null;
    avgHoldingDays: number;
    payoffRatio: number;
  };
  byMonth: PeriodPerformanceRow[];
  byQuarter: PeriodPerformanceRow[];
  bySector: SectorPerformanceRow[];
  byAnalyst: AnalystPerformanceRow[];
}

export type MarketInsightType =
  | 'MORNING_BRIEF'
  | 'MIDDAY_PULSE'
  | 'CLOSING_BELL'
  | 'WEEKLY_OUTLOOK';

export type MarketDataSessionTag =
  | 'TRUOC_PHIEN'
  | 'TRONG_PHIEN'
  | 'CUOI_PHIEN'
  | 'CUOI_TUAN';

export type ScenarioVerificationStatus =
  | 'UNVERIFIED'
  | 'POSITIVE_HIT'
  | 'NEGATIVE_HIT'
  | 'NEUTRAL';

export interface MarketScenarioItem {
  title: string;
  triggerCondition: string;
  targetZone: string;
  actionPlan: string;
}

export interface MarketScenarioVerification {
  status: ScenarioVerificationStatus;
  actualCloseIndex?: number;
  actualIndexChangePct?: number;
  actualSummary?: string;
  verifiedAt?: string;
}

export interface MarketIndexSnapshot {
  vnIndex: number;
  vnIndexChange: number;
  vnIndexChangePct: number;
  vn30: number;
  vn30Change: number;
  vn30ChangePct: number;
  totalLiquidityBillionVnd?: number;
  advancersCount?: number;
  declinersCount?: number;
  unchangedCount?: number;
  foreignNetBillionVnd?: number;
  supportZones: string;
  resistanceZones: string;
}

export interface MarketInsight {
  id: string;
  type: MarketInsightType;
  title: string;
  summary: string;
  publishStatus: PublishStatus;
  sessionDate: string; // YYYY-MM-DD
  scheduledWindow: string;
  dataCutoffTime: string;
  dataSessionTag: MarketDataSessionTag;
  dataSource: string;
  author: string;
  authorRole: string;
  createdAt: string;
  indexSnapshot: MarketIndexSnapshot;
  macroGlobalVietnam: string;
  vnIndexVn30Analysis: string;
  liquidityBreadthAnalysis: string;
  sectorFlowForeignAnalysis: string;
  supportResistanceNote: string;
  positiveScenario: MarketScenarioItem;
  negativeScenario: MarketScenarioItem;
  tradingStrategy: string;
  recommendationReviewNote: string;
  upcomingEvents: string;
  weeklyPerformanceNote: string;
  linkedRecommendationIds: string[];
  scenarioVerification: MarketScenarioVerification;
}

export type InsightSectionKey =
  | 'macroGlobalVietnam'
  | 'vnIndexVn30'
  | 'liquidityBreadth'
  | 'sectorFlowForeign'
  | 'supportResistance'
  | 'scenarios'
  | 'tradingStrategy'
  | 'recommendationReview'
  | 'upcomingEvents'
  | 'recommendationPerformance';

export interface InsightTypeMeta {
  type: MarketInsightType;
  label: string;
  shortLabel: string;
  englishName: string;
  recommendedWindow: string;
  defaultSessionTag: MarketDataSessionTag;
  priorityBadge?: string;
  description: string;
  sections: Record<InsightSectionKey, boolean>;
}

export interface ScenarioAccuracySummary {
  totalBulletins: number;
  verifiedCount: number;
  unverifiedCount: number;
  positiveHitCount: number;
  negativeHitCount: number;
  neutralCount: number;
  directionalHitCount: number;
  verifiedAccuracyPct: number | null;
}

export type ClientTier = 'STANDARD' | 'VIP' | 'MARGIN' | 'POTENTIAL';

export type ClientSupportStatus = 'NEEDS_SUPPORT' | 'MONITORING' | 'CONTACTED';

export type SecurityInstrumentKind = 'STOCK' | 'CW' | 'BOND' | 'ETF';

export interface ClientHolding {
  ticker: string;
  quantity: number;
  avgCost?: number;
}

export interface ClientMarginLoan {
  loanType: string;
  disbursementDate: string;
  maturityDate: string;
  originalDebt: number;
  currentDebt: number;
  daysRemaining?: number;
  currentDueInterest: number;
  estimatedDueInterest: number;
  currentMarginRatio?: number;
  renewalCount: number;
}

export interface ClientMarginRiskSnapshot {
  ratioPct?: number;
  warningLevel?: string;
  isCallMargin: boolean;
  addCashRequired: number;
  sellStockRequired: number;
  totalMarginAssets?: number;
  netMarginEquity?: number;
}

export interface ClientImportSessionDelta {
  recordedAt: string;
  isNewClient?: boolean;
  addedTickers: string[];
  removedTickers: string[];
  changedTickers: string[];
  marginDebtDelta: number;
  cashDeltaMillion: number;
}

export interface ClientPortfolio {
  id: string;
  fullName: string;
  accountNumber: string;
  phone: string;
  gender?: string;
  birthDate?: string;
  email?: string;
  address?: string;
  openedDate?: string;
  accountStatus?: string;
  tier: ClientTier;
  supportStatus: ClientSupportStatus;
  notes: string;
  cashBalanceMillion: number;
  holdings: ClientHolding[];
  holdingTickers: string[];
  marginLoans?: ClientMarginLoan[];
  marginRisk?: ClientMarginRiskSnapshot;
  lastImportDelta?: ClientImportSessionDelta;
  lastImportedAt: string;
  lastContactedAt: string;
  createdAt: string;
}

export interface ParsedClientImportRow {
  fullName: string;
  accountNumber: string;
  phone?: string;
  gender?: string;
  birthDate?: string;
  email?: string;
  address?: string;
  openedDate?: string;
  accountStatus?: string;
  tier?: ClientTier;
  notes?: string;
  cashBalanceMillion?: number;
  holdings: ClientHolding[];
  marginLoans?: ClientMarginLoan[];
  marginRisk?: ClientMarginRiskSnapshot;
  hasHoldingsColumn?: boolean;
  hasMarginLoanColumns?: boolean;
  isClosedOrRejected?: boolean;
  isDormant?: boolean;
  forceNeedsSupport?: boolean;
  marginRatioOverridePct?: number;
  fallbackSummaryLoan?: ClientMarginLoan;
  sourceRowIndex: number;
}

export interface ClientMarginSummary {
  loanCount: number;
  totalOriginalDebt: number;
  totalCurrentDebt: number;
  totalCurrentInterest: number;
  totalEstimatedInterest: number;
  minDaysRemaining: number | null;
  lowestMarginRatio: number | null;
  hasMaturingSoon: boolean;
  hasOverdue: boolean;
}

export interface ClientHoldingDelta {
  addedTickers: string[];
  removedTickers: string[];
  changedTickers: string[];
}

export interface ClientImportPlanItem {
  action: 'CREATE' | 'UPDATE' | 'UNCHANGED';
  record: ClientPortfolio;
  delta: ClientHoldingDelta;
}

import type {
  MarginCatalogItem,
  MarginHoldingEntry,
  MarginLoanEntry,
  MarginSubAccount,
} from './marginEngine';

export interface ParsedMarginSubAccountPatch {
  sub: string;
  baseAccount: string;
  name: string;
  broker?: string;
  intro?: string;
  phone?: string;
  email?: string;
  contract?: string;
  branch?: string;
  pgd?: string;
  accStatus?: string;
  hdStatus?: string;
  group?: string;
  feeGroup?: string;
  opened?: string;
  C?: number;
  C1?: number;
  pendingBuyC3?: number;
  L1?: number;
  Rw?: number;
  Rf?: number;
  Rre?: number;
  hasHoldingsPatch?: boolean;
  holdings?: MarginHoldingEntry[];
  hasLoansPatch?: boolean;
  loans?: MarginLoanEntry[];
  custAsOf?: string;
  pfAsOf?: string;
  debtAsOf?: string;
}

export interface ClientImportPlan {
  items: ClientImportPlanItem[];
  toCreate: ClientPortfolio[];
  toUpdate: ClientPortfolio[];
  unchangedCount: number;
  toDeleteIds: string[];
  skippedOddLotHoldingsCount: number;
  skippedClosedCount?: number;
  skippedEmptyCount?: number;
  marginSubAccountsToUpsert?: MarginSubAccount[];
  marginCatalogToMerge?: MarginCatalogItem[];
}

export interface TickerHolderEntry {
  client: ClientPortfolio;
  quantity: number;
  avgCost?: number;
}

export interface TickerHoldersGroup {
  ticker: string;
  instrumentKind?: SecurityInstrumentKind;
  totalShares: number;
  holdersCount: number;
  holders: TickerHolderEntry[];
  matchedRecommendation: Recommendation | null;
}


