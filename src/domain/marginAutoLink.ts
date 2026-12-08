import {
  classifySecurityTicker,
  extractBaseAccountNumber,
  formatVndFull,
  formatVndReadable,
  toIsoDateString,
} from './clientPortfolio';
import {
  buildMarginSubAccountId,
  ComputedMarginAccount,
  computeMarginAccount,
  createBlankMarginSubAccount,
  DEFAULT_MARGIN_SETTINGS,
  formatIsoDateVi,
  formatRatioPctVi,
  hydrateAccountWithLiveQuotes,
  MarginCatalogItem,
  MarginGlobalSettings,
  MarginHoldingEntry,
  MarginLoanEntry,
  MarginSubAccount,
} from './marginEngine';
import {
  ClientMarginLoan,
  ClientMarginRiskSnapshot,
  ClientPortfolio,
} from './types';

export const AUTO_LINKED_GROUP_TAG = 'AUTO_LINKED_CLIENT';

/**
 * Determines whether a client in Danh mục khách hàng is currently using Margin
 * and should be automatically linked into Quản lý Ký quỹ (.10).
 */
export function isClientMarginActiveForAutoLink(client: ClientPortfolio): boolean {
  const hasActiveLoan = (client.marginLoans ?? []).some(
    (l) => l.currentDebt > 0 || l.originalDebt > 0
  );
  if (hasActiveLoan) return true;

  if (client.marginRisk) {
    const r = client.marginRisk;
    if (
      r.isCallMargin ||
      r.addCashRequired > 0 ||
      r.sellStockRequired > 0 ||
      (r.totalMarginAssets ?? 0) > 0 ||
      (typeof r.ratioPct === 'number' && Number.isFinite(r.ratioPct) && r.ratioPct !== 0)
    ) {
      return true;
    }
  }

  if (client.tier === 'MARGIN') {
    return true;
  }

  return false;
}

function extractLoanNoFromLabel(loanType: string): string {
  const trimmed = (loanType ?? '').trim();
  const hashMatch = trimmed.match(/#([A-Za-z0-9_-]+)/);
  if (hashMatch) return hashMatch[1];
  return trimmed.slice(0, 40);
}

function mapClientHoldingsToMarginHoldings(
  client: ClientPortfolio,
  settings: MarginGlobalSettings,
  quoteVndByTicker: Record<string, number>
): MarginHoldingEntry[] {
  return (client.holdings ?? [])
    .filter((h) => h.ticker && h.quantity > 0)
    .map((h) => {
      const code = h.ticker.trim().toUpperCase();
      const kind = classifySecurityTicker(code);
      // Only listed Stocks & ETFs are marginable in CTS/VBSE; CWs and Corporate Bonds are non-marginable
      const isMarginableInstrument = kind === 'STOCK' || kind === 'ETF';
      const liveQuote = quoteVndByTicker[code];
      const avgCostVnd =
        typeof h.avgCost === 'number' && Number.isFinite(h.avgCost) && h.avgCost > 0
          ? h.avgCost < 1000
            ? Math.round(h.avgCost * 1000)
            : Math.round(h.avgCost)
          : null;
      const marketPriceVnd =
        typeof liveQuote === 'number' && Number.isFinite(liveQuote) && liveQuote > 0
          ? liveQuote
          : avgCostVnd;

      return {
        code,
        inDM: isMarginableInstrument,
        S: h.quantity,
        S1: 0,
        S2: 0,
        S3: 0,
        C3: 0,
        S4: 0,
        G: marketPriceVnd ?? null,
        MP: null,
        R: isMarginableInstrument ? settings.defR : 1,
        Rm: isMarginableInstrument ? settings.defRm : 0,
        Rn: 0,
        Re: isMarginableInstrument ? 1 : 0,
        Rr: 0,
        cost: avgCostVnd,
      };
    });
}

function mapClientLoansToMarginLoans(
  client: ClientPortfolio,
  todayIso: string
): MarginLoanEntry[] {
  const asOfIso =
    client.lastImportedAt && /^\d{4}-\d{2}-\d{2}/.test(client.lastImportedAt)
      ? client.lastImportedAt.slice(0, 10)
      : todayIso;

  return (client.marginLoans ?? [])
    .filter((l) => l.currentDebt > 0 || l.originalDebt > 0)
    .map((l) => ({
      loanNo: extractLoanNoFromLabel(l.loanType),
      date: toIsoDateString(l.disbursementDate) || todayIso,
      orig: l.originalDebt > 0 ? l.originalDebt : l.currentDebt,
      cur: l.currentDebt,
      due: toIsoDateString(l.maturityDate) || null,
      int0: l.currentDueInterest || 0,
      asOf: asOfIso,
      ext: l.renewalCount || 0,
    }));
}

/**
 * Creates a full .10 MarginSubAccount pre-populated from a ClientPortfolio record.
 */
export function buildAutoLinkedMarginSubAccountFromClient(
  client: ClientPortfolio,
  settings: MarginGlobalSettings = DEFAULT_MARGIN_SETTINGS,
  quoteVndByTicker: Record<string, number> = {},
  todayIso: string = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)
): MarginSubAccount {
  const base = extractBaseAccountNumber(client.accountNumber);
  const sub = `${base}.10`;
  const acc = createBlankMarginSubAccount(settings, sub, client.fullName);
  acc.id = buildMarginSubAccountId(sub);
  acc.baseAccount = base;
  acc.phone = client.phone || undefined;
  acc.email = client.email || undefined;
  acc.accStatus = client.accountStatus || undefined;
  acc.group = AUTO_LINKED_GROUP_TAG;
  if (client.openedDate) {
    acc.opened = toIsoDateString(client.openedDate) || client.openedDate;
  }
  acc.C = Math.round((client.cashBalanceMillion || 0) * 1_000_000);
  acc.holdings = mapClientHoldingsToMarginHoldings(client, settings, quoteVndByTicker);
  acc.loans = mapClientLoansToMarginLoans(client, todayIso);
  acc.createdAt = client.createdAt || new Date().toISOString();
  return acc;
}

/**
 * Reconciles existing MarginSubAccounts with active Margin clients in Danh mục khách hàng:
 * - Preserves dedicated .10 sub-account holdings imported from VBSE Report 2 (3153).
 * - Automatically creates missing .10 sub-accounts for any client with active Margin.
 * - Automatically syncs missing client metadata (name, phone, email, status) and missing loans.
 */
export function reconcileAutoLinkedMarginAccounts(params: {
  clients: ClientPortfolio[];
  existingMarginAccounts: MarginSubAccount[];
  settings: MarginGlobalSettings;
  quoteVndByTicker: Record<string, number>;
  todayIso: string;
  excludedBaseAccounts?: Set<string>;
}): {
  mergedAccounts: MarginSubAccount[];
  accountsToPersist: MarginSubAccount[];
  linkedBaseAccountCount: number;
} {
  const {
    clients,
    existingMarginAccounts,
    settings,
    quoteVndByTicker,
    todayIso,
    excludedBaseAccounts,
  } = params;

  const clientByBase = new Map<string, ClientPortfolio>();
  for (const c of clients) {
    const base = extractBaseAccountNumber(c.accountNumber);
    if (base) {
      clientByBase.set(base, c);
    }
  }

  const coveredBases = new Set<string>();
  const mergedAccounts: MarginSubAccount[] = [];
  const accountsToPersist: MarginSubAccount[] = [];
  let linkedBaseAccountCount = 0;

  for (const acc of existingMarginAccounts) {
    const base = extractBaseAccountNumber(acc.sub) || acc.baseAccount;
    if (base) coveredBases.add(base);
    const linkedClient = base ? clientByBase.get(base) : undefined;

    if (!linkedClient) {
      mergedAccounts.push(acc);
      continue;
    }

    linkedBaseAccountCount++;
    let needsPersist = false;
    const nextAcc: MarginSubAccount = { ...acc };

    // Keep core profile fields automatically synchronized from Danh mục khách hàng
    if (!nextAcc.baseAccount && base) {
      nextAcc.baseAccount = base;
      needsPersist = true;
    }
    if (linkedClient.fullName && nextAcc.name !== linkedClient.fullName) {
      nextAcc.name = linkedClient.fullName;
      needsPersist = true;
    }
    if (linkedClient.phone && nextAcc.phone !== linkedClient.phone) {
      nextAcc.phone = linkedClient.phone;
      needsPersist = true;
    }
    if (linkedClient.email && !nextAcc.email) {
      nextAcc.email = linkedClient.email;
      needsPersist = true;
    }
    if (linkedClient.accountStatus && !nextAcc.accStatus) {
      nextAcc.accStatus = linkedClient.accountStatus;
    }

    // If sub-account has 0 loans while linked client has active marginLoans, sync loans automatically
    const clientLoans = mapClientLoansToMarginLoans(linkedClient, todayIso);
    if (nextAcc.loans.length === 0 && clientLoans.length > 0) {
      nextAcc.loans = clientLoans;
      needsPersist = true;
    }

    // If sub-account was auto-linked (not yet imported with dedicated .10 Report 2 pfAsOf) and has 0 holdings, sync holdings
    if (
      nextAcc.group === AUTO_LINKED_GROUP_TAG &&
      !nextAcc.pfAsOf &&
      nextAcc.holdings.length === 0 &&
      linkedClient.holdings.length > 0
    ) {
      nextAcc.holdings = mapClientHoldingsToMarginHoldings(
        linkedClient,
        settings,
        quoteVndByTicker
      );
      needsPersist = true;
    }

    mergedAccounts.push(nextAcc);
    if (needsPersist) {
      accountsToPersist.push(nextAcc);
    }
  }

  // Auto-create .10 sub-accounts for all Margin-eligible clients not yet present in marginAccounts
  for (const client of clients) {
    if (!isClientMarginActiveForAutoLink(client)) continue;
    const base = extractBaseAccountNumber(client.accountNumber);
    if (!base || coveredBases.has(base) || excludedBaseAccounts?.has(base)) continue;

    coveredBases.add(base);
    linkedBaseAccountCount++;
    const created = buildAutoLinkedMarginSubAccountFromClient(
      client,
      settings,
      quoteVndByTicker,
      todayIso
    );
    mergedAccounts.push(created);
    accountsToPersist.push(created);
  }

  mergedAccounts.sort((a, b) => a.sub.localeCompare(b.sub));

  return {
    mergedAccounts,
    accountsToPersist,
    linkedBaseAccountCount,
  };
}

function formatIsoToVnSlashDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  const s = iso.slice(0, 10);
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
}

/**
 * Reverse Automatic Link: Enriches ClientPortfolios in Danh mục khách hàng with live
 * Margin Ratio (Ra), Call/Force-Sell top-up requirements, and loan ledger updates computed
 * directly from Quản lý Ký quỹ (.10).
 */
export function enrichClientsWithLiveMarginEngine(params: {
  clients: ClientPortfolio[];
  marginAccounts: MarginSubAccount[];
  settings: MarginGlobalSettings;
  catalog: MarginCatalogItem[];
  quoteVndByTicker: Record<string, number>;
  todayIso: string;
}): ClientPortfolio[] {
  const {
    clients,
    marginAccounts,
    settings,
    catalog,
    quoteVndByTicker,
    todayIso,
  } = params;

  if (marginAccounts.length === 0 || clients.length === 0) return clients;

  const subByBase = new Map<string, MarginSubAccount>();
  for (const acc of marginAccounts) {
    const base = extractBaseAccountNumber(acc.sub) || acc.baseAccount;
    if (!base) continue;
    // Prefer canonical .10 sub-account if multiple exist
    if (!subByBase.has(base) || acc.sub.endsWith('.10')) {
      subByBase.set(base, acc);
    }
  }

  return clients.map((client) => {
    const base = extractBaseAccountNumber(client.accountNumber);
    const subAcc = base ? subByBase.get(base) : undefined;
    if (!subAcc) return client;

    const hydrated = hydrateAccountWithLiveQuotes(subAcc, quoteVndByTicker, catalog);
    const calc = computeMarginAccount(hydrated, settings, catalog, todayIso);

    let nextMarginRisk: ClientMarginRiskSnapshot | undefined = client.marginRisk;
    const hasPricedCollateral =
      hydrated.holdings.length === 0 || hydrated.holdings.some((h) => (h.G ?? 0) > 0);

    if (
      calc.D > 0 &&
      hasPricedCollateral &&
      calc.Ra !== null &&
      Number.isFinite(calc.Ra)
    ) {
      const liveRatioPct = Math.round(calc.Ra * 10000) / 100;
      const needRre = calc.need(calc.Rre);
      const isForce = calc.stt.k === 'force';
      const isCall = calc.stt.k === 'call' || isForce;

      nextMarginRisk = {
        ratioPct: liveRatioPct,
        warningLevel: isForce
          ? 'Giải chấp (Mức 2)'
          : isCall
            ? 'Call Margin (Mức 1)'
            : client.marginRisk?.isCallMargin
              ? client.marginRisk.warningLevel
              : 'An toàn',
        isCallMargin: isCall,
        addCashRequired: isCall ? Math.round(needRre.cash) : 0,
        sellStockRequired: isCall ? Math.round(needRre.sell) : 0,
        totalMarginAssets: Math.round(calc.A),
        netMarginEquity: Math.round(calc.At),
      };
    }

    // If client had no marginLoans yet, reflect active loans from Quản lý Ký quỹ (.10)
    let nextLoans: ClientMarginLoan[] | undefined = client.marginLoans;
    if ((!nextLoans || nextLoans.length === 0) && calc.loans.some((l) => l.cur > 0)) {
      nextLoans = calc.loans
        .filter((l) => l.cur > 0)
        .map((l, idx) => ({
          loanType: l.loanNo ? `Khế ước #${l.loanNo}` : `Khoản vay #${idx + 1}`,
          disbursementDate: formatIsoToVnSlashDate(l.date),
          maturityDate: formatIsoToVnSlashDate(l.due),
          originalDebt: Math.round(l.orig || l.cur),
          currentDebt: Math.round(l.cur),
          currentDueInterest: Math.round(l.int),
          estimatedDueInterest: Math.round(l.intDue),
          currentMarginRatio:
            nextMarginRisk?.ratioPct ??
            (calc.Ra !== null && Number.isFinite(calc.Ra)
              ? Math.round(calc.Ra * 10000) / 100
              : undefined),
          renewalCount: l.ext || 0,
        }));
    }

    if (nextMarginRisk === client.marginRisk && nextLoans === client.marginLoans) {
      return client;
    }

    return {
      ...client,
      ...(nextMarginRisk ? { marginRisk: nextMarginRisk } : {}),
      ...(nextLoans ? { marginLoans: nextLoans } : {}),
    };
  });
}

/**
 * Generates an actionable Zalo advisory message directly from Quản lý Ký quỹ's CTS engine
 * metrics for a linked client.
 */
export function buildLiveMarginZaloMessage(
  account: MarginSubAccount,
  calc: ComputedMarginAccount,
  linkedClient?: ClientPortfolio | null
): string {
  const displayName = linkedClient?.fullName || account.name || account.sub;
  const ratioStr =
    calc.Ra !== null && Number.isFinite(calc.Ra)
      ? formatRatioPctVi(calc.Ra, 2)
      : 'Không có dư nợ';
  const needRre = calc.need(calc.Rre);
  const lines: string[] = [];

  if (calc.stt.k === 'force' || calc.stt.k === 'call') {
    lines.push(
      `[Cảnh báo Ký quỹ – VBSE]`,
      `Chào anh/chị ${displayName}, em Hoàng Dự gửi cập nhật nhanh tiểu khoản Ký quỹ ${account.sub}:`,
      `- Tỷ lệ ký quỹ hiện tại (Ra): ${ratioStr} (${calc.stt.t} — ngưỡng duy trì ${formatRatioPctVi(calc.Rre, 0)}).`,
      `- Tổng dư nợ gốc + lãi: ${formatVndFull(Math.round(calc.D))}.`
    );
    if (needRre.cash > 0) {
      lines.push(
        `- Số tiền cần nộp bổ sung để về ngưỡng an toàn: ${formatVndFull(Math.round(needRre.cash))} (${formatVndReadable(Math.round(needRre.cash))}).`
      );
    }
    if (needRre.sell > 0) {
      lines.push(
        `- Hoặc giá trị chứng khoán cần bán hạ tỷ trọng tương ứng: ${formatVndFull(Math.round(needRre.sell))} (${formatVndReadable(Math.round(needRre.sell))}).`
      );
    }
    lines.push(
      `Anh/chị nhắn lại giúp em để mình chủ động nộp tiền hoặc cơ cấu mã tối ưu trong phiên nhé!`
    );
  } else {
    lines.push(
      `[Cập nhật Tiểu khoản Ký quỹ – VBSE]`,
      `Chào anh/chị ${displayName}, em Hoàng Dự gửi thông tin tiểu khoản Ký quỹ ${account.sub}:`,
      `- Tổng tài sản định giá: ${formatVndFull(Math.round(calc.A))} · Tài sản ròng (NAV): ${formatVndFull(Math.round(calc.At))}.`,
      `- Dư nợ hiện tại: ${formatVndFull(Math.round(calc.D))} · Tỷ lệ ký quỹ: ${ratioStr} (An toàn).`,
      `- Sức mua ký quỹ còn lại: ${formatVndFull(Math.round(calc.PPf))}${calc.Cw > 0 ? ` · Tiền có thể rút: ${formatVndFull(Math.round(calc.Cw))}` : ''}.`
    );
    if (calc.next?.roll) {
      lines.push(
        `- Lịch đảo nợ gần nhất: ${formatIsoDateVi(calc.next.roll)} (hạn khế ước ${formatIsoDateVi(calc.next.due)}).`
      );
    }
    lines.push(
      `Khi cần cơ cấu danh mục, tính sức mua mã mới hoặc hỗ trợ gia hạn khoản vay, anh/chị nhắn em nhé!`
    );
  }

  return lines.join('\n');
}
