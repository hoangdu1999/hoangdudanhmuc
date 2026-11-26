import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Calculator,
  Check,
  ChevronRight,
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

  useEffect(() => {
    if (authReady && viewMode === 'admin' && !isAdminAuthenticated) {
      setLoginModalOpen(true);
    }
  }, [authReady, viewMode, isAdminAuthenticated]);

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
    badge?: number;
    badgeTone?: 'muted' | 'danger';
    section?: 'primary' | 'secondary';
  }

  const publicNavItems: NavItemConfig[] = [
    {
      key: 'dashboard',
      label: 'Tổng quan',
      icon: LayoutDashboard,
      section: 'primary',
    },
    {
      key: 'stock-analysis',
      label: 'Khuyến nghị cổ phiếu',
      icon: TrendingUp,
      badge: visibleRecommendations.length > 0 ? visibleRecommendations.length : undefined,
      badgeTone: 'muted',
      section: 'primary',
    },
    {
      key: 'market-insights',
      label: 'Góc nhìn thị trường',
      icon: Newspaper,
      badge: visibleInsights.length > 0 ? visibleInsights.length : undefined,
      badgeTone: 'muted',
      section: 'primary',
    },
    {
      key: 'analytics',
      label: 'Phân tích hiệu suất',
      icon: BarChart3,
      section: 'secondary',
    },
    {
      key: 'history',
      label: 'Lịch sử khuyến nghị',
      icon: History,
      section: 'secondary',
    },
    {
      key: 'calculator',
      label: 'Tính vốn đầu tư',
      icon: Calculator,
      section: 'secondary',
    },
  ];

  const adminNavItems: NavItemConfig[] = [
    {
      key: 'dashboard',
      label: 'Tổng quan điều hành',
      icon: LayoutDashboard,
      section: 'primary',
    },
    {
      key: 'clients',
      label: 'Danh mục khách hàng',
      icon: Users,
      badge: clientPortfolios.length,
      badgeTone: 'muted',
      section: 'primary',
    },
    {
      key: 'margin',
      label: 'Quản trị Margin',
      icon: Wallet,
      badge:
        marginNavCounts.dueSoonMarginClients > 0
          ? marginNavCounts.dueSoonMarginClients
          : marginNavCounts.marginClients,
      badgeTone: marginNavCounts.dueSoonMarginClients > 0 ? 'danger' : 'muted',
      section: 'primary',
    },
    {
      key: 'stock-analysis',
      label: 'Khuyến nghị cổ phiếu',
      icon: TrendingUp,
      badge: visibleRecommendations.length > 0 ? visibleRecommendations.length : undefined,
      badgeTone: 'muted',
      section: 'primary',
    },
    {
      key: 'market-insights',
      label: 'Góc nhìn thị trường',
      icon: Newspaper,
      badge: visibleInsights.length > 0 ? visibleInsights.length : undefined,
      badgeTone: 'muted',
      section: 'primary',
    },
    {
      key: 'analytics',
      label: 'Phân tích hiệu suất',
      icon: BarChart3,
      section: 'secondary',
    },
    {
      key: 'history',
      label: 'Lịch sử khuyến nghị',
      icon: History,
      section: 'secondary',
    },
    {
      key: 'calculator',
      label: 'Tính vốn đầu tư',
      icon: Calculator,
      section: 'secondary',
    },
    {
      key: 'poster',
      label: 'Xuất ảnh khuyến nghị',
      icon: ImageIcon,
      section: 'secondary',
    },
    {
      key: 'notifications',
      label: 'Cảnh báo tự động',
      icon: Bell,
      badge:
        alerts.length + marginNavCounts.dueSoonMarginClients > 0
          ? alerts.length + marginNavCounts.dueSoonMarginClients
          : undefined,
      badgeTone: marginNavCounts.dueSoonMarginClients > 0 ? 'danger' : 'muted',
      section: 'secondary',
    },
  ];

  const navItems = effectiveAdminUi ? adminNavItems : publicNavItems;
  const primaryNavItems = navItems.filter((item) => item.section === 'primary');
  const secondaryNavItems = navItems.filter((item) => item.section !== 'primary');

  const pageTitleMap: Record<NavTab, string> = {
    dashboard: effectiveAdminUi ? 'Tổng quan điều hành' : 'Tổng quan khuyến nghị',
    'market-insights': 'Góc nhìn thị trường',
    'stock-analysis': 'Phân tích cổ phiếu',
    analytics: 'Phân tích hiệu suất',
    history: 'Lịch sử khuyến nghị',
    calculator: 'Công cụ tính vốn đầu tư',
    clients: 'Quản lý danh mục khách hàng',
    margin: 'Quản trị hợp đồng Margin',
    notifications: 'Cảnh báo Email & Telegram',
    poster: 'Thiết kế ấn phẩm khuyến nghị',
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

  const renderNavButton = (item: NavItemConfig) => {
    const Icon = item.icon;
    const active = activeTab === item.key && !selectedRec;
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => navigateTo(item.key)}
        className={`group relative flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] transition-all whitespace-nowrap ${
          active
            ? 'bg-[#EFF6FF] font-bold text-[#004E8E]'
            : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-[#004E8E]"
          />
        )}
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon
            className={`h-[18px] w-[18px] shrink-0 transition-colors ${
              active
                ? 'text-[#004E8E]'
                : 'text-slate-400 group-hover:text-slate-700'
            }`}
          />
          <span className="truncate">{item.label}</span>
        </span>
        {typeof item.badge === 'number' && (
          item.badgeTone === 'danger' ? (
            <span className="font-mono-num inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold text-white">
              {item.badge}
            </span>
          ) : (
            <span
              className={`font-mono-num rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                active
                  ? 'bg-[#004E8E]/12 text-[#004E8E]'
                  : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200/70 group-hover:text-slate-700'
              }`}
            >
              {item.badge}
            </span>
          )
        )}
      </button>
    );
  };

  const renderSidebarFooter = () => (
    <div className="border-t border-slate-200/80 bg-slate-50/50 p-3.5 space-y-3">
      {/* Compact Social Media Links */}
      <div className="flex items-center justify-between gap-1 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5">
        <span className="text-[11px] font-semibold text-slate-500">Kênh Hoàng Dự</span>
        <div className="flex items-center gap-1">
          <a
            href="https://www.youtube.com/@hoangdu99"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Kênh YouTube Hoàng Dự"
            title="YouTube Hoàng Dự"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
          >
            <Youtube className="h-3.5 w-3.5" />
          </a>
          <a
            href="https://www.tiktok.com/@hoangdu124"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Kênh TikTok Hoàng Dự"
            title="TikTok Hoàng Dự"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-3.5 w-3.5">
              <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
            </svg>
          </a>
          <a
            href="https://www.facebook.com/profile.php?id=61596528203341"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Fanpage Hoàng Dự"
            title="Fanpage Hoàng Dự"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-[#EFF6FF] hover:text-[#004E8E]"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-3.5 w-3.5">
              <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.1 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.77-1.63 1.57v1.88h2.78l-.44 2.91h-2.34V22c4.78-.76 8.44-4.92 8.44-9.94z" />
            </svg>
          </a>
        </div>
      </div>

      {/* Brokerage CTA */}
      <a
        href={VBSE_OPEN_ACCOUNT_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Mở tài khoản VBSE"
        className="flex items-center justify-between rounded-xl border border-[#004E8E]/20 bg-[#EFF6FF]/80 px-3 py-2.5 text-xs font-bold text-[#004E8E] transition-colors hover:bg-[#004E8E] hover:text-white"
      >
        <span className="flex items-center gap-2">
          <UserPlus className="h-3.5 w-3.5 shrink-0" />
          <span>Mở tài khoản chứng khoán VBSE</span>
        </span>
        <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" />
      </a>

      {/* Admin / Public Mode Switch */}
      <div className="space-y-1 pt-0.5">
        {effectiveAdminUi ? (
          <>
            <button
              type="button"
              onClick={handleSwitchToPublishPreview}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200/60"
            >
              <span>Xem giao diện Công bố</span>
              <Eye className="h-3.5 w-3.5 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
            >
              <span>Đăng xuất Quản trị</span>
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={handleEnterAdminMode}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900"
          >
            <span>
              {isAdminAuthenticated ? 'Chuyển sang Quản trị' : 'Đăng nhập Quản trị'}
            </span>
            {isAdminAuthenticated ? (
              <ShieldCheck className="h-3.5 w-3.5 text-[#004E8E]" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-slate-400" />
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
    { key: 'stock-analysis', shortLabel: 'Cổ phiếu', icon: FileText },
    { key: 'market-insights', shortLabel: 'Thị trường', icon: Newspaper },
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
    ? `${selectedRec.ticker} — Hồ sơ Khuyến nghị`
    : selectedInsight
      ? `Bản tin phiên ${selectedInsight.sessionDate}`
      : pageTitleMap[activeTab];

  const mobilePageTitleMap: Record<NavTab, string> = {
    dashboard: 'Tổng quan',
    'stock-analysis': 'Khuyến nghị',
    'market-insights': 'Thị trường',
    analytics: 'Hiệu suất',
    history: 'Lịch sử',
    calculator: 'Khối lượng',
    clients: 'Khách hàng',
    margin: 'Margin',
    notifications: 'Thông báo',
    poster: 'Tạo Poster',
  };

  const currentMobileHeaderTitle = selectedRec
    ? `${selectedRec.ticker} · Chi tiết`
    : selectedInsight
      ? `Phiên ${selectedInsight.sessionDate}`
      : mobilePageTitleMap[activeTab];

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Executive Desktop Sidebar */}
      <aside className="vbse-sidebar sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col lg:flex">
        {/* Institutional Brand Header */}
        <div className="border-b border-slate-100 px-4 py-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('dashboard');
            }}
            className="flex items-center gap-3 rounded-xl p-1.5 transition-colors hover:bg-slate-50"
          >
            <img
              src="/assets/aistudio/image_7de44c79.png"
              alt="Logo Hoàng Dự VBSE"
              className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-xs ring-1 ring-slate-900/10"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-display truncate text-[15px] leading-tight font-extrabold tracking-tight text-[#0B1F3A]">
                  Hoàng Dự VBSE
                </span>
              </div>
              <span className="block truncate text-[11px] font-medium text-slate-500">
                VietinBank Securities
              </span>
            </div>
          </a>

          <div className="mt-2.5 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  effectiveAdminUi ? 'bg-[#004E8E]' : 'bg-emerald-500'
                }`}
              />
              {effectiveAdminUi ? 'Không gian Quản trị' : 'Cổng Công bố Đầu tư'}
            </span>
            <span className="font-mono-num text-[10px] font-semibold text-slate-400">
              HOSE · HNX
            </span>
          </div>
        </div>

        <nav
          className="fin-scrollbar flex-1 space-y-5 overflow-y-auto px-3 py-4"
          aria-label="Điều hướng chính"
        >
          <div className="space-y-1">
            <div className="px-3 pb-1 text-[10.5px] font-bold tracking-wider text-slate-400 uppercase">
              {effectiveAdminUi ? 'Điều hành & Tư vấn' : 'Nghiên cứu & Khuyến nghị'}
            </div>
            {primaryNavItems.map(renderNavButton)}
          </div>

          {secondaryNavItems.length > 0 && (
            <div className="space-y-1 border-t border-slate-100 pt-4">
              <div className="px-3 pb-1 text-[10.5px] font-bold tracking-wider text-slate-400 uppercase">
                Báo cáo &amp; Công cụ
              </div>
              {secondaryNavItems.map(renderNavButton)}
            </div>
          )}
        </nav>

        {renderSidebarFooter()}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[86vw] max-w-[320px] flex-col bg-white shadow-2xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200/80 px-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/image_7de44c79.png"
                  alt="Logo Hoàng Dự VBSE"
                  className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-slate-900/10"
                />
                <div>
                  <span className="font-display block text-sm leading-tight font-extrabold text-[#0B1F3A]">
                    Hoàng Dự VBSE
                  </span>
                  <span className="block text-[11px] font-medium text-slate-500">
                    VietinBank Securities
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="fin-scrollbar flex-1 overflow-y-auto p-3 space-y-4">
              <nav className="space-y-1" aria-label="Menu điều hướng di động">
                <div className="px-3 pb-1 text-[10.5px] font-bold tracking-wider text-slate-400 uppercase">
                  Danh mục chức năng
                </div>
                {navItems.map(renderNavButton)}
              </nav>

              {effectiveAdminUi && (
                <div className="border-t border-slate-100 pt-3 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSyncAll();
                    }}
                    disabled={syncing}
                    className="vbse-btn-secondary flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    Đồng bộ giá thị trường
                  </button>
                </div>
              )}
            </div>

            {renderSidebarFooter()}
          </aside>
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Crisp Institutional Top Header */}
        <header className="vbse-topbar sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8 lg:py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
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
                className="h-8 w-8 rounded-lg object-cover ring-1 ring-slate-900/10"
              />
            </a>

            <div className="min-w-0">
              <div className="font-mono-num hidden items-center gap-1.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase sm:flex">
                <span>{appleDateHeader}</span>
                {(selectedRec || selectedInsight) && (
                  <>
                    <ChevronRight className="h-3 w-3 text-slate-400" />
                    <span className="text-[#004E8E]">{pageTitleMap[activeTab]}</span>
                  </>
                )}
              </div>
              <h1 className="font-display truncate text-base leading-tight font-extrabold tracking-tight text-[#0F172A] sm:text-[22px]">
                <span className="sm:hidden">{currentMobileHeaderTitle}</span>
                <span className="hidden sm:inline">{currentHeaderTitle}</span>
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Share Link Button */}
            {(!isAdminOnlyTab(activeTab) || Boolean(selectedRecId)) && (
              <button
                type="button"
                onClick={() => void handleCopyCurrentPageLink()}
                aria-label="Sao chép link trang hiện tại"
                title="Sao chép link chia sẻ trang này"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:border-[#004E8E]/35 hover:text-[#004E8E] whitespace-nowrap"
              >
                {copiedHeaderLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="hidden md:inline text-emerald-700">Đã sao chép</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-[#004E8E]" />
                    <span className="hidden md:inline">Chia sẻ link</span>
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
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 sm:inline-flex whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#004E8E] ${syncing ? 'animate-spin' : ''}`} />
                  <span>Cập nhật giá</span>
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
                  className="vbse-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span className="sm:hidden">
                    {activeTab === 'market-insights' ? 'Tạo tin' : 'Tạo mới'}
                  </span>
                  <span className="hidden sm:inline">
                    {activeTab === 'market-insights'
                      ? 'Đăng bản tin thị trường'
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
                  className="vbse-btn-primary hidden min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold sm:inline-flex whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" />
                  <span>Mở tài khoản VBSE</span>
                </a>
                <button
                  type="button"
                  onClick={handleEnterAdminMode}
                  aria-label={isAdminAuthenticated ? 'Vào chế độ Quản trị' : 'Đăng nhập Quản trị'}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                >
                  {isAdminAuthenticated ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-[#004E8E]" />
                      <span className="hidden sm:inline">Quản trị viên</span>
                      <span className="sm:hidden">Quản trị</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                      <span className="hidden sm:inline">Quản trị</span>
                      <span className="sm:hidden">Admin</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </header>

        {/* Executive Toast Notification */}
        {toastMessage && (
          <div
            role="status"
            className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#004E8E]/20 bg-[#EFF6FF] px-4 py-2.5 text-xs font-semibold text-[#0B1F3A] shadow-xs sm:mx-6 lg:mx-8"
          >
            <span className="leading-snug">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Đóng thông báo"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-[#004E8E]/10 hover:text-[#0B1F3A]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Main Content Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:px-8 lg:py-6 lg:pb-10">
          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-32 animate-pulse rounded-2xl border border-slate-200/70 bg-white"
                  />
                ))}
              </div>
              <div className="h-96 animate-pulse rounded-2xl border border-slate-200/70 bg-white" />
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

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Thanh điều hướng nhanh di động"
        className="pb-safe fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-xl lg:hidden"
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
                    ? 'font-bold text-[#004E8E]'
                    : 'font-medium text-slate-500 hover:text-slate-900'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 right-3 left-3 h-0.5 rounded-b-full bg-[#004E8E]"
                  />
                )}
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
                ? 'font-bold text-[#004E8E]'
                : 'font-medium text-slate-500 hover:text-slate-900'
            }`}
          >
            {isDrawerExtraTabActive && (
              <span
                aria-hidden="true"
                className="absolute top-0 right-3 left-3 h-0.5 rounded-b-full bg-[#004E8E]"
              />
            )}
            <Menu className="h-5 w-5 shrink-0" />
            <span className="text-[11px] leading-tight whitespace-nowrap">Thêm</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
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

      {effectiveAdminUi && (
        <ClosePositionModal
          isOpen={Boolean(closeModalRec)}
          recommendation={closeModalRec}
          onClose={() => setCloseModalRec(null)}
          onConfirm={handleClosePosition}
        />
      )}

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
