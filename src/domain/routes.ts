export type NavTab =
  | 'dashboard'
  | 'market-insights'
  | 'stock-analysis'
  | 'analytics'
  | 'history'
  | 'calculator'
  | 'clients'
  | 'margin'
  | 'notifications'
  | 'poster';

export type ViewMode = 'publish' | 'admin';

export interface ParsedAppRoute {
  viewMode: ViewMode;
  tab: NavTab;
  insightId: string | null;
  recId: string | null;
}

const TAB_TO_SLUG: Record<NavTab, string> = {
  dashboard: '',
  'stock-analysis': 'khuyen-nghi',
  'market-insights': 'goc-nhin-thi-truong',
  analytics: 'phan-tich-hieu-suat',
  history: 'lich-su-khuyen-nghi',
  calculator: 'tinh-von-dau-tu',
  clients: 'khach-hang',
  margin: 'margin',
  notifications: 'canh-bao',
  poster: 'anh-khuyen-nghi',
};

const SLUG_TO_TAB: Record<string, NavTab> = {
  '': 'dashboard',
  'tong-quan': 'dashboard',
  'khuyen-nghi': 'stock-analysis',
  'goc-nhin-thi-truong': 'market-insights',
  'market-insights': 'market-insights',
  'phan-tich-hieu-suat': 'analytics',
  'lich-su-khuyen-nghi': 'history',
  'tinh-von-dau-tu': 'calculator',
  'khach-hang': 'clients',
  margin: 'margin',
  'canh-bao': 'notifications',
  'anh-khuyen-nghi': 'poster',
};

const ADMIN_ONLY_TABS: ReadonlySet<NavTab> = new Set([
  'clients',
  'margin',
  'notifications',
  'poster',
]);

export function isAdminOnlyTab(tab: NavTab): boolean {
  return ADMIN_ONLY_TABS.has(tab);
}

export function parseAppLocation(
  pathname: string,
  hash = ''
): ParsedAppRoute {
  const cleanPath = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const rawSegments = cleanPath
    .split('/')
    .filter(Boolean)
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    });

  let viewMode: ViewMode = hash === '#admin' ? 'admin' : 'publish';
  let segments = rawSegments;

  if (segments[0]?.toLowerCase() === 'admin') {
    viewMode = 'admin';
    segments = segments.slice(1);
  }

  const first = (segments[0] ?? '').toLowerCase();
  const second = segments[1]?.trim() || null;

  const matchedTab = SLUG_TO_TAB[first];

  if (!matchedTab) {
    return {
      viewMode,
      tab: 'dashboard',
      insightId: null,
      recId: null,
    };
  }

  if (isAdminOnlyTab(matchedTab)) {
    viewMode = 'admin';
  }

  if (matchedTab === 'market-insights' && second) {
    return {
      viewMode,
      tab: 'market-insights',
      insightId: second,
      recId: null,
    };
  }

  if (matchedTab === 'stock-analysis' && second) {
    return {
      viewMode,
      tab: 'stock-analysis',
      insightId: null,
      recId: second,
    };
  }

  return {
    viewMode,
    tab: matchedTab,
    insightId: null,
    recId: null,
  };
}

export function buildAppPath(route: ParsedAppRoute): string {
  const prefix = route.viewMode === 'admin' ? '/admin' : '';

  if (route.recId) {
    return `${prefix}/khuyen-nghi/${encodeURIComponent(route.recId)}`;
  }

  if (route.tab === 'market-insights' && route.insightId) {
    return `${prefix}/goc-nhin-thi-truong/${encodeURIComponent(route.insightId)}`;
  }

  const slug = TAB_TO_SLUG[route.tab] ?? '';
  if (!slug) {
    return prefix || '/';
  }

  return `${prefix}/${slug}`;
}

export function buildPublicShareUrl(
  origin: string,
  target: {
    tab: NavTab;
    insightId?: string | null;
    recId?: string | null;
  }
): string {
  const safeOrigin = origin.replace(/\/+$/, '');
  const shareTab: NavTab = isAdminOnlyTab(target.tab) ? 'dashboard' : target.tab;
  const path = buildAppPath({
    viewMode: 'publish',
    tab: shareTab,
    insightId: target.insightId ?? null,
    recId: target.recId ?? null,
  });
  return `${safeOrigin}${path}`;
}

export function buildInsightShareUrl(origin: string, insightId: string): string {
  return buildPublicShareUrl(origin, {
    tab: 'market-insights',
    insightId,
  });
}

export function buildRecommendationShareUrl(
  origin: string,
  recId: string
): string {
  return buildPublicShareUrl(origin, {
    tab: 'stock-analysis',
    recId,
  });
}
