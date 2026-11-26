import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Calculator,
  Check,
  ExternalLink,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  Menu,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  X,
  Youtube,
} from 'lucide-react';
import {
  AlertLog,
  ClientImportPlan,
  ClientPortfolio,
  ClientSupportStatus,
  MarketInsight,
  NotificationConfig,
  Recommendation,
  ScenarioVerificationStatus,
} from './domain/types';
import { computeDashboardSummary } from './domain/analytics';
import { summarizeClientMarginLoans } from './domain/clientPortfolio';
import { formatVietnamAppleDateHeader } from './domain/appleWidgets';
import { useRealtimeDayTick } from './hooks/useRealtimeDayTick';
import { auth, testConnection } from './firebase/client';
import {
  applyClientImportPlanInFirestore,
  bulkDeleteClientPortfoliosInFirestore,
  bulkDeleteMarketInsightsInFirestore,
  bulkDeleteRecommendationsInFirestore,
  checkIsFirestoreAdmin,
  closeRecommendationInFirestore,
  createMarketInsightInFirestore,
  createRecommendationInFirestore,
  DEFAULT_NOTIFICATION_CONFIG,
  deleteClientPortfolioInFirestore,
  deleteMarketInsightInFirestore,
  deleteRecommendationInFirestore,
  saveClientPortfolioInFirestore,
  saveNotificationConfigInFirestore,
  sendTestNotificationInFirestore,
  subscribeAdminClientPortfolios,
  subscribeAdminData,
  subscribeAdminMarketInsights,
  subscribePublicMarketInsights,
  subscribePublicRecommendations,
  syncMarketPricesInFirestore,
  updateClientSupportInFirestore,
  updateMarketInsightInFirestore,
  updateRecommendationInFirestore,
  verifyInsightScenarioInFirestore,
} from './firebase/firestoreService';
import { DashboardView } from './components/DashboardView';
import { StockDetailPanel } from './components/StockDetailPanel';
import { PerformanceAnalyticsView } from './components/PerformanceAnalyticsView';
import { HistoryView } from './components/HistoryView';
import { NotificationsView } from './components/NotificationsView';
import { PosterGeneratorView } from './components/PosterGeneratorView';
import { RecommendationFormModal } from './components/RecommendationFormModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { PositionSizeCalculator } from './components/PositionSizeCalculator';
import { StockAnalysisView } from './components/StockAnalysisView';
import { ClosePositionModal } from './components/ClosePositionModal';
import { MarketInsightsView } from './components/MarketInsightsView';
import { MarketInsightDetailView } from './components/MarketInsightDetailView';
import { MarketInsightFormModal } from './components/MarketInsightFormModal';
import { ClientFilter, ClientPortfolioView } from './components/ClientPortfolioView';
import {
  buildAppPath,
  buildPublicShareUrl,
  isAdminOnlyTab,
  NavTab,
  parseAppLocation,
  ViewMode,
} from './domain/routes';

export const VBSE_OPEN_ACCOUNT_URL =
  'https://itrade.vbse.vn/webview/?referralKey=a7b53cb763eaac4e4ff5980bfe1673921d084c2f3fa1fe93737a5d05edd3faaf';

const DEFAULT_CONFIG: NotificationConfig = DEFAULT_NOTIFICATION_CONFIG;

export default function App() {
  const initialRoute =
    typeof window !== 'undefined'
      ? parseAppLocation(window.location.pathname, window.location.hash)
      : {
          viewMode: 'publish' as ViewMode,
          tab: 'dashboard' as NavTab,
          insightId: null,
          recId: null,
        };

  const [viewMode, setViewMode] = useState<ViewMode>(initialRoute.viewMode);
  const [authReady, setAuthReady] = useState(false);
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>(initialRoute.tab);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [marketInsights, setMarketInsights] = useState<MarketInsight[]>([]);
  const [clientPortfolios, setClientPortfolios] = useState<ClientPortfolio[]>([]);
  const [alerts, setAlerts] = useState<AlertLog[]>([]);
  const [notifConfig, setNotifConfig] =
    useState<NotificationConfig>(DEFAULT_CONFIG);

  const [selectedRecId, setSelectedRecId] = useState<string | null>(
    initialRoute.recId
  );
  const [selectedInsightId, setSelectedInsightId] = useState<string | null>(
    initialRoute.insightId
  );
  const [posterTargetId, setPosterTargetId] = useState<string | null>(null);
  const [calculatorTargetId, setCalculatorTargetId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<Recommendation | null>(null);
  const [insightFormOpen, setInsightFormOpen] = useState(false);
  const [editingInsight, setEditingInsight] = useState<MarketInsight | null>(null);
  const [closeModalRec, setCloseModalRec] = useState<Recommendation | null>(null);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedHeaderLink, setCopiedHeaderLink] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [clientsNavState, setClientsNavState] = useState<{
    filter: ClientFilter;
    ticker: string | null;
    clientId: string | null;
    viewTab: 'clients' | 'by-ticker';
  }>({
    filter: initialRoute.tab === 'margin' ? 'margin' : 'all',
    ticker: null,
    clientId: null,
    viewTab: 'clients',
  });

  const isPoppingRouteRef = useRef(false);
  const hasHydratedRouteRef = useRef(false);

  const summary = useMemo(
    () => computeDashboardSummary(recommendations),
    [recommendations]
  );

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  useEffect(() => {
    void testConnection();
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (user) {
        const isAdmin = await checkIsFirestoreAdmin(user);
        setAdminUser(isAdmin ? user : null);
        setIsAdminAuthenticated(isAdmin);
      } else {
        setAdminUser(null);
        setIsAdminAuthenticated(false);
      }
      setAuthReady(true);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!authReady) return;
    setLoading(true);
    if (isAdminAuthenticated && adminUser) {
      const unsubMain = subscribeAdminData(adminUser.uid, {
        onRecommendations: (items) => {
          setRecommendations(items);
          setLoading(false);
        },
        onAlerts: (items) => {
          setAlerts(items);
        },
        onConfig: (cfg) => {
          setNotifConfig(cfg);
        },
        onError: (err) => {
          setFatalError(err);
          setLoading(false);
        },
      });
      const unsubInsights = subscribeAdminMarketInsights(adminUser.uid, {
        onInsights: (items) => {
          setMarketInsights(items);
        },
        onError: (err) => {
          setFatalError(err);
        },
      });
      const unsubClients = subscribeAdminClientPortfolios({
        onClients: (items) => {
          setClientPortfolios(items);
        },
        onError: (err) => {
          setFatalError(err);
        },
      });
      return () => {
        unsubMain();
        unsubInsights();
        unsubClients();
      };
    }

    setAlerts([]);
    setClientPortfolios([]);
    const unsubPublicRecs = subscribePublicRecommendations(
      (items) => {
        setRecommendations(items);
        setLoading(false);
      },
      (err) => {
        setFatalError(err);
        setLoading(false);
      }
    );
    const unsubPublicInsights = subscribePublicMarketInsights(
      (items) => {
        setMarketInsights(items);
      },
      (err) => {
        setFatalError(err);
      }
    );
    return () => {
      unsubPublicRecs();
      unsubPublicInsights();
    };
  }, [authReady, isAdminAuthenticated, adminUser]);

  // If user directly navigated to /admin while unauthenticated, open login modal after auth check
  useEffect(() => {
    if (authReady && viewMode === 'admin' && !isAdminAuthenticated) {
      setLoginModalOpen(true);
    }
  }, [authReady, viewMode, isAdminAuthenticated]);

  // Listen to browser Back / Forward navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      isPoppingRouteRef.current = true;
      const parsed = parseAppLocation(
        window.location.pathname,
        window.location.hash
      );
      setViewMode(parsed.viewMode);
      setActiveTab(parsed.tab);
      setSelectedInsightId(parsed.insightId);
      setSelectedRecId(parsed.recId);
      if (parsed.tab === 'margin') {
        setClientsNavState((prev) => ({
          ...prev,
          filter: 'margin',
          viewTab: 'clients',
        }));
      } else if (parsed.tab === 'clients') {
        setClientsNavState((prev) => ({
          ...prev,
          filter: 'all',
          viewTab: 'clients',
        }));
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Synchronize clean URL path whenever route state changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const targetPath = buildAppPath({
      viewMode,
      tab: activeTab,
      insightId: activeTab === 'market-insights' ? selectedInsightId : null,
      recId: selectedRecId,
    });

    if (!hasHydratedRouteRef.current) {
      hasHydratedRouteRef.current = true;
      if (
        window.location.pathname !== targetPath ||
        window.location.hash === '#admin'
      ) {
        window.history.replaceState(null, '', targetPath);
      }
      return;
    }

    if (isPoppingRouteRef.current) {
      isPoppingRouteRef.current = false;
      return;
    }

    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  }, [viewMode, activeTab, selectedInsightId, selectedRecId]);

  if (fatalError) {
    throw fatalError;
  }

  const effectiveAdminUi = viewMode === 'admin' && isAdminAuthenticated;

  const visibleRecommendations = effectiveAdminUi
    ? recommendations
    : recommendations.filter((r) => r.publishStatus === 'PUBLISHED');

  const visibleInsights = effectiveAdminUi
    ? marketInsights
    : marketInsights.filter((i) => i.publishStatus === 'PUBLISHED');

  const handleEnterAdminMode = () => {
    if (isAdminAuthenticated) {
      setViewMode('admin');
    } else {
      setLoginModalOpen(true);
    }
    setMobileMenuOpen(false);
  };

  const handleSwitchToPublishPreview = () => {
    setViewMode('publish');
    if (isAdminOnlyTab(activeTab)) {
      setActiveTab('dashboard');
    }
    setSelectedRecId(null);
    setMobileMenuOpen(false);
  };

  const handleLogout = async () => {
    await signOut(auth);
    setAdminUser(null);
    setIsAdminAuthenticated(false);
    setViewMode('publish');
    if (isAdminOnlyTab(activeTab)) {
      setActiveTab('dashboard');
    }
    setSelectedRecId(null);
    showToast('Đã đăng xuất khỏi chế độ Quản trị.');
  };

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      const res = await syncMarketPricesInFirestore(recommendations, notifConfig);
      if (res.newAlerts.length > 0) {
        showToast(
          `Đồng bộ ${res.updates.length} mã đang mở · Kích hoạt ${res.newAlerts.length} cảnh báo mới!`
        );
      } else {
        showToast(`Đã đồng bộ giá thị trường cho ${res.updates.length} mã đang mở.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi đồng bộ giá.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncSingle = async (id: string, customPrice?: number) => {
    const res = await syncMarketPricesInFirestore(recommendations, notifConfig, {
      recommendationId: id,
      customPrice,
    });
    if (res.newAlerts.length > 0) {
      showToast(res.newAlerts[0].message);
    } else if (res.updates.length > 0) {
      const u = res.updates[0];
      showToast(
        `Đã cập nhật ${u.ticker}: ${u.oldPrice.toFixed(2)} → ${u.newPrice.toFixed(2)}`
      );
    }
  };

  const handleFormSubmit = async (
    payload: Partial<Recommendation> & { forceReopen?: boolean },
    editingId?: string
  ) => {
    if (editingId) {
      const existing = recommendations.find((r) => r.id === editingId);
      if (!existing) {
        throw new Error('Không tìm thấy khuyến nghị cần chỉnh sửa.');
      }
      const res = await updateRecommendationInFirestore(
        existing,
        payload,
        notifConfig
      );
      if (res.triggeredAlert) {
        showToast(res.triggeredAlert.message);
      } else {
        showToast(`Đã lưu thay đổi khuyến nghị ${res.recommendation.ticker} lên Firestore.`);
      }
    } else {
      const created = await createRecommendationInFirestore(payload);
      showToast(`Đã tạo và lưu khuyến nghị ${created.ticker} lên Firestore.`);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteRecommendationInFirestore(id);
    setSelectedRecId(null);
    showToast('Đã xóa khuyến nghị khỏi cơ sở dữ liệu Firestore.');
  };

  const handleBulkDelete = async (payload: {
    ids?: string[];
    deleteAll?: boolean;
  }) => {
    const targetIds = payload.deleteAll
      ? recommendations.map((r) => r.id)
      : payload.ids ?? [];
    const deletedCount = await bulkDeleteRecommendationsInFirestore(targetIds);
    setSelectedRecId(null);
    if (payload.deleteAll) {
      showToast(`Đã xóa tất cả ${deletedCount} khuyến nghị khỏi Firestore.`);
    } else {
      showToast(`Đã xóa ${deletedCount} khuyến nghị đã chọn khỏi Firestore.`);
    }
  };

  const handleClosePosition = async (
    id: string,
    outcome: 'TARGET_HIT' | 'STOP_LOSS',
    closePrice: number
  ) => {
    const existing = recommendations.find((r) => r.id === id);
    if (!existing) {
      throw new Error('Không tìm thấy khuyến nghị để đóng vị thế.');
    }
    const res = await closeRecommendationInFirestore(
      existing,
      outcome,
      closePrice,
      notifConfig
    );
    const label = outcome === 'TARGET_HIT' ? 'Chốt lời' : 'Cắt lỗ';
    showToast(
      `Đã ${label} và đóng vị thế ${res.recommendation.ticker} tại mức giá ${closePrice.toFixed(2)}.`
    );
  };

  const handleSaveConfig = async (config: NotificationConfig) => {
    await saveNotificationConfigInFirestore(config);
  };

  const handleSendTest = async (recommendationId?: string) => {
    const rec =
      recommendations.find((r) => r.id === recommendationId) ??
      recommendations[0];
    if (!rec) {
      showToast('Không có khuyến nghị nào để gửi thử.');
      return;
    }
    const alert = await sendTestNotificationInFirestore(rec, notifConfig);
    showToast(`Đã ghi nhận cảnh báo thử cho ${alert.ticker} trên Firestore.`);
  };

  const handleInsightFormSubmit = async (
    payload: Partial<MarketInsight>,
    editingId?: string
  ) => {
    if (editingId) {
      const existing = marketInsights.find((i) => i.id === editingId);
      if (!existing) {
        throw new Error('Không tìm thấy bản tin cần chỉnh sửa.');
      }
      const updated = await updateMarketInsightInFirestore(existing, payload);
      showToast(`Đã cập nhật bản tin "${updated.title}" lên Firestore.`);
    } else {
      const created = await createMarketInsightInFirestore(payload);
      setSelectedInsightId(created.id);
      showToast(`Đã đăng bản tin Market Insights lên Firestore.`);
    }
  };

  const handleDeleteInsight = async (id: string) => {
    await deleteMarketInsightInFirestore(id);
    setSelectedInsightId((prev) => (prev === id ? null : prev));
    setEditingInsight((prev) => {
      if (prev?.id === id) {
        setInsightFormOpen(false);
        return null;
      }
      return prev;
    });
    showToast('Đã xóa bản tin Góc nhìn thị trường khỏi Firestore.');
  };

  const handleBulkDeleteInsights = async (ids: string[]) => {
    const count = await bulkDeleteMarketInsightsInFirestore(ids);
    const deletedSet = new Set(ids);
    setSelectedInsightId((prev) => (prev && deletedSet.has(prev) ? null : prev));
    setEditingInsight((prev) => {
      if (prev && deletedSet.has(prev.id)) {
        setInsightFormOpen(false);
        return null;
      }
      return prev;
    });
    showToast(`Đã xóa ${count} bản tin Góc nhìn thị trường khỏi Firestore.`);
  };

  const handleVerifyInsightScenario = async (
    insight: MarketInsight,
    input: {
      status: ScenarioVerificationStatus;
      actualCloseIndex?: number;
      actualIndexChangePct?: number;
      actualSummary?: string;
    }
  ) => {
    const updated = await verifyInsightScenarioInFirestore(insight, input);
    showToast(
      updated.scenarioVerification.status === 'UNVERIFIED'
        ? 'Đã lưu trạng thái Chưa xác minh (thiếu dữ liệu đối chiếu cuối phiên).'
        : 'Đã cập nhật đối chiếu kịch bản thị trường thực tế lên Firestore.'
    );
  };

  const handleImportClients = async (plan: ClientImportPlan) => {
    const res = await applyClientImportPlanInFirestore(plan);
    const parts: string[] = [];
    if (res.created > 0) parts.push(`thêm mới ${res.created}`);
    if (res.updated > 0) parts.push(`cập nhật ${res.updated}`);
    if (res.deleted > 0) parts.push(`xóa ${res.deleted}`);
    showToast(
      `Đã đồng bộ danh sách khách hàng lên Firestore (${parts.join(', ') || 'không có thay đổi'}).`
    );
  };

  const handleSaveClient = async (
    client: ClientPortfolio,
    isExisting: boolean
  ) => {
    await saveClientPortfolioInFirestore(client, isExisting);
    showToast(
      isExisting
        ? `Đã cập nhật hồ sơ khách hàng ${client.fullName}.`
        : `Đã thêm khách hàng ${client.fullName} (${client.accountNumber}).`
    );
  };

  const handleQuickClientSupport = async (
    clientId: string,
    payload: {
      supportStatus: ClientSupportStatus;
      lastContactedAt: string;
      notes: string;
    }
  ) => {
    await updateClientSupportInFirestore(clientId, payload);
  };

  const handleDeleteClient = async (id: string) => {
    await deleteClientPortfolioInFirestore(id);
    showToast('Đã xóa hồ sơ khách hàng khỏi Firestore.');
  };

  const handleBulkDeleteClients = async (ids: string[]) => {
    const count = await bulkDeleteClientPortfoliosInFirestore(ids);
    showToast(`Đã xóa ${count} khách hàng đã chọn khỏi Firestore.`);
  };

  const selectedRec = selectedRecId
    ? visibleRecommendations.find((r) => r.id === selectedRecId) ?? null
    : null;

  const selectedInsight = selectedInsightId
    ? visibleInsights.find((i) => i.id === selectedInsightId) ?? null
    : null;

  const realtimeNow = useRealtimeDayTick();

  const marginNavCounts = useMemo(() => {
    let marginClients = 0;
    let dueSoonMarginClients = 0;
    for (const c of clientPortfolios) {
      const m = summarizeClientMarginLoans(c, realtimeNow);
      if (m.loanCount > 0) {
        marginClients++;
        if (m.hasOverdue || m.hasMaturingSoon) {
          dueSoonMarginClients++;
        }
      }
    }
    return { marginClients, dueSoonMarginClients };
  }, [clientPortfolios, realtimeNow]);

  interface NavItemConfig {
    key: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    iconBg: string;
    badge?: number;
    badgeTone?: 'muted' | 'danger';
    section?: 'primary' | 'secondary';
  }

  const publicNavItems: NavItemConfig[] = [
    {
      key: 'dashboard',
      label: 'Tổng quan',
      icon: LayoutDashboard,
      iconBg: 'bg-[#007AFF]',
      section: 'primary',
    },
    {
      key: 'stock-analysis',
      label: 'Khuyến nghị',
      icon: TrendingUp,
      iconBg: 'bg-[#AF52DE]',
      badge: visibleRecommendations.length > 0 ? visibleRecommendations.length : undefined,
      badgeTone: 'muted',
      section: 'primary',
    },
    {
      key: 'market-insights',
      label: 'Góc nhìn thị trường',
      icon: Newspaper,
      iconBg: 'bg-[#5856D6]',
      badge: visibleInsights.length > 0 ? visibleInsights.length : undefined,
      badgeTone: 'muted',
      section: 'secondary',
    },
    {
      key: 'analytics',
      label: 'Phân tích hiệu suất',
      icon: BarChart3,
      iconBg: 'bg-[#34C759]',
      section: 'secondary',
    },
    {
      key: 'history',
      label: 'Lịch sử khuyến nghị',
      icon: History,
      iconBg: 'bg-[#8E8E93]',
      section: 'secondary',
    },
    {
      key: 'calculator',
      label: 'Tính vốn đầu tư',
      icon: Calculator,
      iconBg: 'bg-[#FF9500]',
      section: 'secondary',
    },
  ];

  const adminNavItems: NavItemConfig[] = [
    {
      key: 'dashboard',
      label: 'Tổng quan',
      icon: LayoutDashboard,
      iconBg: 'bg-[#007AFF]',
      section: 'primary',
    },
    {
      key: 'clients',
      label: 'Khách hàng',
      icon: Users,
      iconBg: 'bg-[#34C759]',
      badge: clientPortfolios.length,
      badgeTone: 'muted',
      section: 'primary',
    },
    {
      key: 'margin',
      label: 'Margin',
      icon: Wallet,
      iconBg: 'bg-[#FF9500]',
      badge:
        marginNavCounts.dueSoonMarginClients > 0
          ? marginNavCounts.dueSoonMarginClients
          : marginNavCounts.marginClients,
      badgeTone: marginNavCounts.dueSoonMarginClients > 0 ? 'danger' : 'muted',
      section: 'primary',
    },
    {
      key: 'stock-analysis',
      label: 'Khuyến nghị',
      icon: TrendingUp,
      iconBg: 'bg-[#AF52DE]',
      badge: visibleRecommendations.length > 0 ? visibleRecommendations.length : undefined,
      badgeTone: 'muted',
      section: 'primary',
    },
    {
      key: 'poster',
      label: 'Ảnh khuyến nghị',
      icon: ImageIcon,
      iconBg: 'bg-[#FF2D55]',
      section: 'primary',
    },
    {
      key: 'notifications',
      label: 'Cảnh báo',
      icon: Bell,
      iconBg: 'bg-[#FF3B30]',
      badge: alerts.length + marginNavCounts.dueSoonMarginClients,
      badgeTone:
        alerts.length + marginNavCounts.dueSoonMarginClients > 0 ? 'muted' : 'muted',
      section: 'primary',
    },
    {
      key: 'market-insights',
      label: 'Góc nhìn thị trường',
      icon: Newspaper,
      iconBg: 'bg-[#5856D6]',
      badge: visibleInsights.length > 0 ? visibleInsights.length : undefined,
      badgeTone: 'muted',
      section: 'secondary',
    },
    {
      key: 'analytics',
      label: 'Phân tích hiệu suất',
      icon: BarChart3,
      iconBg: 'bg-[#30B0C7]',
      section: 'secondary',
    },
    {
      key: 'history',
      label: 'Lịch sử khuyến nghị',
      icon: History,
      iconBg: 'bg-[#8E8E93]',
      section: 'secondary',
    },
    {
      key: 'calculator',
      label: 'Tính vốn đầu tư',
      icon: Calculator,
      iconBg: 'bg-[#FF9500]',
      section: 'secondary',
    },
  ];

  const navItems = effectiveAdminUi ? adminNavItems : publicNavItems;
  const primaryNavItems = navItems.filter((item) => item.section === 'primary');
  const secondaryNavItems = navItems.filter((item) => item.section !== 'primary');

  const pageTitleMap: Record<NavTab, string> = {
    dashboard: 'Tổng quan',
    'market-insights': 'Góc nhìn thị trường',
    'stock-analysis': 'Khuyến nghị',
    analytics: 'Phân tích hiệu suất',
    history: 'Lịch sử khuyến nghị',
    calculator: 'Tính vốn đầu tư',
    clients: 'Khách hàng',
    margin: 'Quản lý Margin',
    notifications: 'Cảnh báo',
    poster: 'Ảnh khuyến nghị',
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prefix = selectedRec
      ? `${selectedRec.ticker} — Khuyến nghị`
      : selectedInsight
        ? selectedInsight.title
        : pageTitleMap[activeTab];
    document.title = `${prefix} | Hoàng Dự VBSE`;
  }, [activeTab, selectedRec, selectedInsight]);

  const handleCopyCurrentPageLink = async () => {
    if (typeof window === 'undefined') return;
    const shareUrl = buildPublicShareUrl(window.location.origin, {
      tab: activeTab,
      insightId: activeTab === 'market-insights' ? selectedInsightId : null,
      recId: selectedRecId,
    });
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const el = document.createElement('textarea');
      el.value = shareUrl;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedHeaderLink(true);
    window.setTimeout(() => setCopiedHeaderLink(false), 2000);
    showToast(`Đã sao chép đường link chia sẻ: ${shareUrl}`);
  };

  const navigateTo = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedRecId(null);
    setSelectedInsightId(null);
    setCalculatorTargetId(null);
    if (tab === 'clients') {
      setClientsNavState({
        filter: 'all',
        ticker: null,
        clientId: null,
        viewTab: 'clients',
      });
    } else if (tab === 'margin') {
      setClientsNavState({
        filter: 'margin',
        ticker: null,
        clientId: null,
        viewTab: 'clients',
      });
    }
    setMobileMenuOpen(false);
  };

  const handleOpenClientsFromWidget = (opts?: {
    filter?: ClientFilter;
    ticker?: string | null;
    clientId?: string | null;
    tab?: 'clients' | 'by-ticker';
  }) => {
    const nextFilter = opts?.filter ?? 'all';
    setClientsNavState({
      filter: nextFilter,
      ticker: opts?.ticker ?? null,
      clientId: opts?.clientId ?? null,
      viewTab: opts?.tab ?? 'clients',
    });
    setActiveTab(nextFilter === 'margin' || nextFilter === 'margin_due' ? 'margin' : 'clients');
    setSelectedRecId(null);
    setSelectedInsightId(null);
  };

  const appleDateHeader = useMemo(
    () => formatVietnamAppleDateHeader(realtimeNow),
    [realtimeNow]
  );

  const renderSidebarFooter = () => (
    <div className="border-t border-black/[0.06] px-4 py-3.5 space-y-1.5 text-xs">
      <div className="px-1.5 pb-0.5 text-[11px] font-semibold text-[#86868B]">
        Tài khoản &amp; Hệ thống
      </div>
      <div className="space-y-0.5">
        <a
          href={VBSE_OPEN_ACCOUNT_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Mở tài khoản VBSE"
          className="flex items-center justify-between rounded-xl px-2.5 py-2 text-[13px] font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/10"
        >
          <span>Mở tài khoản VBSE</span>
          <ExternalLink className="h-3.5 w-3.5 opacity-75" />
        </a>

        {effectiveAdminUi ? (
          <>
            <button
              type="button"
              onClick={handleSwitchToPublishPreview}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.045]"
            >
              <span>Xem bản công bố</span>
              <Eye className="h-3.5 w-3.5 text-[#86868B]" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-[#D70015] transition-colors hover:bg-[#FF3B30]/10"
            >
              <span>Đăng xuất quản trị</span>
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={handleEnterAdminMode}
            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.045]"
          >
            <span>
              {isAdminAuthenticated ? 'Vào chế độ Quản trị' : 'Quản trị hệ thống'}
            </span>
            {isAdminAuthenticated ? (
              <ShieldCheck className="h-3.5 w-3.5 text-[#007AFF]" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-[#86868B]" />
            )}
          </button>
        )}
      </div>
    </div>
  );

  const mobileBottomTabs: Array<{
    key: NavTab;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'dashboard', shortLabel: 'Tổng quan', icon: LayoutDashboard },
    { key: 'market-insights', shortLabel: 'Thị trường', icon: Newspaper },
    { key: 'stock-analysis', shortLabel: 'Cổ phiếu', icon: FileText },
    { key: 'analytics', shortLabel: 'Hiệu suất', icon: BarChart3 },
  ];

  const isDrawerExtraTabActive =
    !selectedRec &&
    !selectedInsight &&
    (activeTab === 'history' ||
      activeTab === 'calculator' ||
      activeTab === 'clients' ||
      activeTab === 'margin' ||
      activeTab === 'notifications' ||
      activeTab === 'poster');

  const currentHeaderTitle = selectedRec
    ? `Chi tiết / ${selectedRec.ticker}`
    : selectedInsight
      ? `Thị trường / ${selectedInsight.sessionDate}`
      : pageTitleMap[activeTab];

  return (
    <div className="flex min-h-screen bg-[#F5F5F7] text-[#1D1D1F]">
      {/* Apple macOS Desktop Sidebar */}
      <aside className="apple-sidebar hidden w-[252px] shrink-0 flex-col lg:flex">
        {/* Top Profile Lockup */}
        <div className="px-4 pt-5 pb-3">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('dashboard');
            }}
            className="flex items-center gap-3 rounded-xl px-1.5 py-1 transition-colors hover:bg-black/[0.04]"
          >
            <img
              src="/assets/aistudio/image_7de44c79.png"
              alt="Logo Hoàng Dự VBSE"
              className="h-11 w-11 shrink-0 rounded-[14px] object-cover shadow-xs ring-1 ring-black/[0.08]"
            />
            <span className="min-w-0">
              <span className="font-display block truncate text-[14.5px] leading-tight font-bold text-[#1D1D1F]">
                Hoàng Dự VBSE
              </span>
              <span className="block truncate text-[11px] font-medium text-[#86868B]">
                VietinBank Securities
              </span>
            </span>
          </a>
        </div>

        <nav className="fin-scrollbar flex-1 space-y-4 overflow-y-auto px-3 py-2" aria-label="Điều hướng chính">
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-semibold text-[#86868B]">
              Quản lý
            </div>
            {primaryNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key && !selectedRec;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateTo(item.key)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[13.5px] font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#007AFF] text-white shadow-xs'
                      : 'text-[#1D1D1F] hover:bg-black/[0.05]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-white ${
                        active ? 'bg-white/20' : item.iconBg
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && (
                    item.badgeTone === 'danger' && !active ? (
                      <span className="font-mono-num inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#FF3B30] px-1.5 text-[11px] font-bold text-white">
                        {item.badge}
                      </span>
                    ) : (
                      <span
                        className={`font-mono-num text-[12px] font-semibold ${
                          active ? 'text-white/90' : 'text-[#86868B]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>

          {secondaryNavItems.length > 0 && (
            <div className="space-y-0.5 border-t border-black/[0.06] pt-3">
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-[#86868B]">
                Công cụ &amp; Báo cáo
              </div>
              {secondaryNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key && !selectedRec;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigateTo(item.key)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[13.5px] font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#007AFF] text-white shadow-xs'
                        : 'text-[#1D1D1F] hover:bg-black/[0.05]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-white ${
                          active ? 'bg-white/20' : item.iconBg
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && (
                      <span
                        className={`font-mono-num text-[12px] font-semibold ${
                          active ? 'text-white/90' : 'text-[#86868B]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {renderSidebarFooter()}
      </aside>

      {/* Mobile Slide Drawer (Full navigation, Media Channels, VBSE & Admin) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[84vw] max-w-[320px] flex-col bg-[#F5F5F7] shadow-2xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-black/[0.06] bg-white/85 px-4 backdrop-blur-xl">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/image_7de44c79.png"
                  alt="Logo Hoàng Dự VBSE"
                  className="h-10 w-10 shrink-0 rounded-[12px] object-cover shadow-xs ring-1 ring-black/[0.08]"
                />
                <div>
                  <span className="font-display block text-[14.5px] leading-tight font-bold text-[#1D1D1F]">
                    Hoàng Dự VBSE
                  </span>
                  <span className="block text-[11px] font-medium text-[#86868B]">
                    VietinBank Securities
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-black/[0.05] text-[#6E6E73] hover:bg-black/[0.1] hover:text-[#1D1D1F]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <nav className="space-y-1 p-4" aria-label="Menu điều hướng di động">
                <div className="px-2 pb-1 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Danh mục chức năng
                </div>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key && !selectedRec;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => navigateTo(item.key)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
                        active
                          ? 'bg-[#007AFF] text-white'
                          : 'text-[#1D1D1F] hover:bg-black/[0.05]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-white ${
                            active ? 'bg-white/20' : item.iconBg
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && (
                        item.badgeTone === 'danger' && !active ? (
                          <span className="font-mono-num inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#FF3B30] px-1.5 text-[11px] font-bold text-white">
                            {item.badge}
                          </span>
                        ) : (
                          <span
                            className={`font-mono-num text-xs font-semibold ${
                              active ? 'text-white/90' : 'text-[#86868B]'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Media Channels & VBSE inside Drawer for uncluttered Mobile Header */}
              <div className="border-t border-slate-100 px-4 py-3.5 space-y-2.5">
                <div className="px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Kênh Hoàng Dự &amp; Mở tài khoản
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <a
                    href="https://www.youtube.com/@hoangdu99"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50/70 px-2 py-2 text-xs font-semibold text-slate-800 hover:border-rose-200 hover:text-rose-700"
                  >
                    <Youtube className="h-4 w-4 text-rose-600" />
                    <span>YouTube</span>
                  </a>
                  <a
                    href="https://www.tiktok.com/@hoangdu124"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50/70 px-2 py-2 text-xs font-semibold text-slate-800 hover:border-slate-300"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4 text-slate-900">
                      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
                    </svg>
                    <span>TikTok</span>
                  </a>
                  <a
                    href="https://www.facebook.com/profile.php?id=61596528203341"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50/70 px-2 py-2 text-xs font-semibold text-slate-800 hover:border-blue-200 hover:text-[#005A9C]"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4 text-[#1877F2]">
                      <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.1 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.77-1.63 1.57v1.88h2.78l-.44 2.91h-2.34V22c4.78-.76 8.44-4.92 8.44-9.94z" />
                    </svg>
                    <span>Fanpage</span>
                  </a>
                </div>
                <a
                  href={VBSE_OPEN_ACCOUNT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Mở tài khoản VBSE"
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-[#005A9C]/25 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-[#005A9C] transition-colors hover:bg-[#005A9C] hover:text-white"
                >
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <UserPlus className="h-4 w-4 shrink-0" />
                    Mở tài khoản VBSE
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" />
                </a>

                {effectiveAdminUi && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSyncAll();
                    }}
                    disabled={syncing}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                    Đồng bộ giá thị trường
                  </button>
                )}
              </div>
            </div>

            {renderSidebarFooter()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Apple Top Workspace Header: Live Date Kicker + Bold Title + Search Pill + Actions */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-[#F5F5F7]/88 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-8 lg:pt-5 lg:pb-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full bg-white text-[#1D1D1F] shadow-xs hover:bg-[#EBEBF0] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('dashboard');
              }}
              aria-label="Hoàng Dự VBSE — Trang chủ"
              className="shrink-0 lg:hidden"
            >
              <img
                src="/assets/aistudio/image_7de44c79.png"
                alt="Logo Hoàng Dự VBSE"
                className="h-9 w-9 rounded-[11px] object-cover shadow-xs ring-1 ring-black/[0.08]"
              />
            </a>

            <div className="min-w-0">
              <div className="font-mono-num hidden text-[11px] font-semibold tracking-wider text-[#86868B] uppercase sm:block">
                {appleDateHeader}
              </div>
              <h1 className="font-display truncate text-xl leading-tight font-extrabold tracking-tight text-[#1D1D1F] sm:text-[28px]">
                {currentHeaderTitle}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {/* Horizontal Social Media Channels Pill Bar (YouTube, TikTok, Fanpage) */}
            <div
              aria-label="Kênh truyền thông Hoàng Dự"
              className="hidden items-center gap-0.5 rounded-full bg-white/95 p-1 shadow-[0_1px_3px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.05] lg:inline-flex"
            >
              <a
                href="https://www.youtube.com/@hoangdu99"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Kênh YouTube Hoàng Dự"
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#FF3B30]/10 hover:text-[#D70015] whitespace-nowrap"
              >
                <Youtube className="h-3.5 w-3.5 text-[#FF3B30]" />
                <span>YouTube</span>
              </a>
              <a
                href="https://www.tiktok.com/@hoangdu124"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Kênh TikTok Hoàng Dự"
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.06] whitespace-nowrap"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-3.5 w-3.5 text-[#1D1D1F]">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
                </svg>
                <span>TikTok</span>
              </a>
              <a
                href="https://www.facebook.com/profile.php?id=61596528203341"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Fanpage Hoàng Dự"
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#007AFF]/10 hover:text-[#007AFF] whitespace-nowrap"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-3.5 w-3.5 text-[#1877F2]">
                  <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.1 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.77-1.63 1.57v1.88h2.78l-.44 2.91h-2.34V22c4.78-.76 8.44-4.92 8.44-9.94z" />
                </svg>
                <span>Fanpage</span>
              </a>
            </div>

            {/* Apple Pill Quick Search (Desktop) */}
            {(activeTab === 'dashboard' || activeTab === 'clients' || activeTab === 'margin') && (
              <div className="relative hidden md:block">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
                <input
                  type="search"
                  value={globalSearchQuery}
                  onChange={(e) => setGlobalSearchQuery(e.target.value)}
                  placeholder="Tìm kiếm"
                  aria-label="Tìm kiếm nhanh"
                  className="w-40 rounded-full bg-black/[0.055] py-2 pr-3.5 pl-9 text-xs font-medium text-[#1D1D1F] placeholder:text-[#86868B] transition-all focus:w-52 focus:bg-white focus:ring-2 focus:ring-[#007AFF]/25 focus:outline-none xl:w-48"
                />
              </div>
            )}

            {/* Compact Copy Public Share Link Pill Button */}
            {(!isAdminOnlyTab(activeTab) || Boolean(selectedRecId)) && (
              <button
                type="button"
                onClick={() => void handleCopyCurrentPageLink()}
                aria-label="Sao chép link trang hiện tại"
                title="Sao chép link chia sẻ trang này"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 text-xs font-semibold text-[#1D1D1F] shadow-[0_1px_3px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.06] transition-colors hover:bg-white hover:text-[#007AFF] whitespace-nowrap"
              >
                {copiedHeaderLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#1E8E3E]" />
                    <span className="hidden xl:inline text-[#1E8E3E]">Đã sao chép</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-[#007AFF]" />
                    <span className="hidden xl:inline">Sao chép link</span>
                  </>
                )}
              </button>
            )}

            {effectiveAdminUi ? (
              <>
                <button
                  type="button"
                  onClick={handleSyncAll}
                  disabled={syncing}
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] disabled:opacity-50 sm:inline-flex whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  Cập nhật giá
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab === 'market-insights') {
                      setEditingInsight(null);
                      setInsightFormOpen(true);
                    } else {
                      setEditingRec(null);
                      setFormOpen(true);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span className="sm:hidden">
                    {activeTab === 'market-insights' ? 'Tạo tin' : 'Tạo mới'}
                  </span>
                  <span className="hidden sm:inline">
                    {activeTab === 'market-insights'
                      ? 'Tạo bản tin thị trường'
                      : 'Tạo khuyến nghị'}
                  </span>
                </button>
              </>
            ) : (
              <>
                <a
                  href={VBSE_OPEN_ACCOUNT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Mở tài khoản VBSE"
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] sm:inline-flex whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" />
                  <span>Mở tài khoản VBSE</span>
                </a>
                <button
                  type="button"
                  onClick={handleEnterAdminMode}
                  aria-label={isAdminAuthenticated ? 'Vào chế độ Quản trị' : 'Đăng nhập Quản trị'}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-black/[0.06] px-3.5 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1] whitespace-nowrap"
                >
                  {isAdminAuthenticated ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-[#007AFF]" />
                      <span className="hidden sm:inline">Quản trị viên</span>
                      <span className="sm:hidden">Quản trị</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5 text-[#6E6E73]" />
                      <span className="hidden sm:inline">Đăng nhập Quản trị</span>
                      <span className="sm:hidden">Quản trị</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </header>

        {/* Toast Notification Banner (Apple Floating Pill Notice) */}
        {toastMessage && (
          <div
            role="status"
            className="apple-widget mx-3.5 mt-2 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-[#1D1D1F] sm:mx-6 lg:mx-8"
          >
            <span className="leading-snug">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Đóng thông báo"
              className="flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-full bg-black/[0.05] text-[#6E6E73] hover:bg-black/[0.1] hover:text-[#1D1D1F]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Viewport Body (Full-width layout; pb-24 on mobile clears the 64px fixed bottom tab bar) */}
        <main className="w-full flex-1 p-3.5 pb-24 sm:p-6 sm:pb-24 lg:px-7 lg:py-6 lg:pb-8">
          {loading ? (
            <div className="space-y-4">
              <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-200" />
                ))}
              </div>
              <div className="h-72 animate-pulse rounded-xl bg-slate-200" />
            </div>
          ) : selectedRec ? (
            <StockDetailPanel
              recommendation={selectedRec}
              isAdmin={effectiveAdminUi}
              onBack={() => setSelectedRecId(null)}
              onEdit={(rec) => {
                setEditingRec(rec);
                setFormOpen(true);
              }}
              onDelete={handleDelete}
              onClosePosition={(rec) => setCloseModalRec(rec)}
              onSyncSinglePrice={handleSyncSingle}
              onOpenPoster={(rec) => {
                setPosterTargetId(rec.id);
                setSelectedRecId(null);
                setActiveTab('poster');
              }}
              onOpenStandaloneCalculator={(rec) => {
                setCalculatorTargetId(rec.id);
                setSelectedRecId(null);
                setActiveTab('calculator');
              }}
            />
          ) : activeTab === 'dashboard' ? (
            <DashboardView
              recommendations={visibleRecommendations}
              clients={effectiveAdminUi ? clientPortfolios : []}
              summary={summary}
              syncing={syncing}
              isAdmin={effectiveAdminUi}
              globalSearchQuery={globalSearchQuery}
              onSyncPrices={handleSyncAll}
              onSelectRecommendation={(rec) => setSelectedRecId(rec.id)}
              onClosePosition={(rec) => setCloseModalRec(rec)}
              onBulkDelete={handleBulkDelete}
              onCreateNew={() => {
                setEditingRec(null);
                setFormOpen(true);
              }}
              onOpenClientsTab={handleOpenClientsFromWidget}
              onNotify={showToast}
            />
          ) : activeTab === 'market-insights' ? (
            selectedInsight ? (
              <MarketInsightDetailView
                insight={selectedInsight}
                recommendations={visibleRecommendations}
                isAdmin={effectiveAdminUi}
                onBack={() => setSelectedInsightId(null)}
                onEdit={(item) => {
                  setEditingInsight(item);
                  setInsightFormOpen(true);
                }}
                onDelete={handleDeleteInsight}
                onVerifyScenario={handleVerifyInsightScenario}
                onSelectRecommendation={(rec) => setSelectedRecId(rec.id)}
                onNotify={showToast}
              />
            ) : (
              <MarketInsightsView
                insights={visibleInsights}
                recommendations={visibleRecommendations}
                isAdmin={effectiveAdminUi}
                onSelectInsight={(item) => setSelectedInsightId(item.id)}
                onCreateNew={() => {
                  setEditingInsight(null);
                  setInsightFormOpen(true);
                }}
                onEditInsight={(item) => {
                  setEditingInsight(item);
                  setInsightFormOpen(true);
                }}
                onDeleteInsight={handleDeleteInsight}
                onBulkDeleteInsights={handleBulkDeleteInsights}
                onSelectRecommendation={(rec) => setSelectedRecId(rec.id)}
                onNotify={showToast}
              />
            )
          ) : activeTab === 'stock-analysis' ? (
            <StockAnalysisView
              recommendations={visibleRecommendations}
              isAdmin={effectiveAdminUi}
              onSelectDetail={(rec) => setSelectedRecId(rec.id)}
              onOpenCalculator={(rec) => {
                setCalculatorTargetId(rec.id);
                setSelectedRecId(null);
                setActiveTab('calculator');
              }}
            />
          ) : activeTab === 'analytics' ? (
            <PerformanceAnalyticsView
              recommendations={visibleRecommendations}
              isAdmin={effectiveAdminUi}
              onSelectTicker={(rec) => setSelectedRecId(rec.id)}
            />
          ) : activeTab === 'history' ? (
            <HistoryView
              recommendations={visibleRecommendations}
              isAdmin={effectiveAdminUi}
              onSelectRecommendation={(rec) => setSelectedRecId(rec.id)}
            />
          ) : activeTab === 'calculator' ? (
            <PositionSizeCalculator
              recommendations={visibleRecommendations}
              isAdmin={effectiveAdminUi}
              initialRecommendation={
                calculatorTargetId
                  ? visibleRecommendations.find((r) => r.id === calculatorTargetId) ?? null
                  : null
              }
            />
          ) : (activeTab === 'clients' || activeTab === 'margin') && effectiveAdminUi ? (
            <ClientPortfolioView
              clients={clientPortfolios}
              recommendations={recommendations}
              initialFilter={clientsNavState.filter}
              initialTickerFilter={clientsNavState.ticker}
              initialClientId={clientsNavState.clientId}
              initialViewTab={clientsNavState.viewTab}
              globalSearchQuery={globalSearchQuery}
              onImportPlan={handleImportClients}
              onSaveClient={handleSaveClient}
              onQuickSupportUpdate={handleQuickClientSupport}
              onDeleteClient={handleDeleteClient}
              onBulkDeleteClients={handleBulkDeleteClients}
              onSelectRecommendation={(rec) => setSelectedRecId(rec.id)}
              onNotify={showToast}
            />
          ) : activeTab === 'notifications' && effectiveAdminUi ? (
            <NotificationsView
              alerts={alerts}
              config={notifConfig}
              recommendations={recommendations}
              onSaveConfig={handleSaveConfig}
              onSendTest={handleSendTest}
            />
          ) : activeTab === 'poster' && effectiveAdminUi ? (
            <PosterGeneratorView
              recommendations={recommendations}
              initialSelectedId={posterTargetId}
            />
          ) : (
            <DashboardView
              recommendations={visibleRecommendations}
              clients={effectiveAdminUi ? clientPortfolios : []}
              summary={summary}
              syncing={syncing}
              isAdmin={effectiveAdminUi}
              globalSearchQuery={globalSearchQuery}
              onSyncPrices={handleSyncAll}
              onSelectRecommendation={(rec) => setSelectedRecId(rec.id)}
              onClosePosition={(rec) => setCloseModalRec(rec)}
              onBulkDelete={handleBulkDelete}
              onCreateNew={() => {
                setEditingRec(null);
                setFormOpen(true);
              }}
              onOpenClientsTab={handleOpenClientsFromWidget}
              onNotify={showToast}
            />
          )}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar (Apple iOS Tab Bar, 64px + compact top bar <= 15% cap) */}
      <nav
        aria-label="Thanh điều hướng nhanh di động"
        className="pb-safe fixed right-0 bottom-0 left-0 z-40 border-t border-black/[0.07] bg-white/90 backdrop-blur-xl lg:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-stretch">
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key && !selectedRec;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => navigateTo(tab.key)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  active
                    ? 'font-bold text-[#007AFF]'
                    : 'font-medium text-[#86868B] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon className={`h-5 w-5 shrink-0 ${active ? 'stroke-[2.25]' : ''}`} />
                <span className="text-[11px] leading-tight whitespace-nowrap">
                  {tab.shortLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Mở thêm tính năng và kênh Hoàng Dự"
            className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
              isDrawerExtraTabActive
                ? 'font-bold text-[#007AFF]'
                : 'font-medium text-[#86868B] hover:text-[#1D1D1F]'
            }`}
          >
            <Menu className="h-5 w-5 shrink-0" />
            <span className="text-[11px] leading-tight whitespace-nowrap">Thêm</span>
          </button>
        </div>
      </nav>

      {/* Admin Create/Edit Modal */}
      {effectiveAdminUi && (
        <RecommendationFormModal
          isOpen={formOpen}
          initialData={editingRec}
          onClose={() => {
            setFormOpen(false);
            setEditingRec(null);
          }}
          onSubmit={handleFormSubmit}
        />
      )}

      {/* Admin Create/Edit Market Insight Modal */}
      {effectiveAdminUi && (
        <MarketInsightFormModal
          isOpen={insightFormOpen}
          initialData={editingInsight}
          recommendations={recommendations}
          onClose={() => {
            setInsightFormOpen(false);
            setEditingInsight(null);
          }}
          onSubmit={handleInsightFormSubmit}
          onDelete={handleDeleteInsight}
        />
      )}

      {/* Admin Close Position (Đóng vị thế) Modal */}
      {effectiveAdminUi && (
        <ClosePositionModal
          isOpen={Boolean(closeModalRec)}
          recommendation={closeModalRec}
          onClose={() => setCloseModalRec(null)}
          onConfirm={handleClosePosition}
        />
      )}

      {/* Admin Login Modal */}
      <AdminLoginModal
        isOpen={loginModalOpen}
        onClose={() => {
          setLoginModalOpen(false);
          if (!isAdminAuthenticated && viewMode === 'admin') {
            setViewMode('publish');
            if (isAdminOnlyTab(activeTab)) {
              setActiveTab('dashboard');
            }
          }
        }}
        onSuccess={async () => {
          setIsAdminAuthenticated(true);
          setViewMode('admin');
          showToast('Đã đăng nhập quản trị & kết nối Firebase Firestore.');
        }}
      />
    </div>
  );
}
