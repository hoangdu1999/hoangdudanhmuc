// server.ts
import "dotenv/config";
import express from "express";
import path3 from "path";
import { createServer as createViteServer } from "vite";

// src/domain/types.ts
var STANDARD_SECTORS = [
  "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
  "Ng\xE2n h\xE0ng",
  "Th\u1EF1c ph\u1EA9m v\xE0 \u0111\u1ED3 u\u1ED1ng",
  "D\u1ECBch v\u1EE5 t\xE0i ch\xEDnh",
  "C\xF4ng ty ch\u1EE9ng kho\xE1n",
  "D\u1ECBch v\u1EE5 \u0111\u1EA7u t\u01B0",
  "T\xE0i ch\xEDnh \u0111a d\u1EA1ng",
  "Qu\u1EA3n l\xFD v\xE0 gi\xE1m s\xE1t t\xE0i s\u1EA3n",
  "C\xE1c s\u1EA3n ph\u1EA9m v\xE0 d\u1ECBch v\u1EE5 c\xF4ng nghi\u1EC7p",
  "C\xE1c d\u1ECBch v\u1EE5 h\u1EA1 t\u1EA7ng",
  "Du l\u1ECBch v\xE0 gi\u1EA3i tr\xED",
  "T\xE0i nguy\xEAn c\u01A1 b\u1EA3n",
  "B\xE1n l\u1EBB",
  "Vi\u1EC5n th\xF4ng",
  "X\xE2y d\u1EF1ng v\xE0 v\u1EADt li\u1EC7u x\xE2y d\u1EF1ng",
  "N\u0103ng l\u01B0\u1EE3ng",
  "H\xF3a ch\u1EA5t",
  "C\xF4ng ngh\u1EC7 th\xF4ng tin",
  "B\u1EA3o hi\u1EC3m",
  "Ch\u0103m s\xF3c s\u1EE9c kh\u1ECFe",
  "H\xE0ng ti\xEAu d\xF9ng c\xE1 nh\xE2n v\xE0 gia \u0111\xECnh",
  "C\u1EEDa h\xE0ng ti\u1EC7n l\u1EE3i",
  "\xD4t\xF4 v\xE0 linh ki\u1EC7n \xF4t\xF4",
  "Truy\u1EC1n th\xF4ng"
];
var LEGACY_SECTORS = [
  "Th\xE9p & V\u1EADt li\u1EC7u",
  "C\xF4ng ngh\u1EC7",
  "Ch\u1EE9ng kho\xE1n",
  "D\u1EA7u kh\xED & N\u0103ng l\u01B0\u1EE3ng",
  "Th\u1EF1c ph\u1EA9m & \u0110\u1ED3 u\u1ED1ng"
];
var ALL_SECTORS = [...STANDARD_SECTORS, ...LEGACY_SECTORS];

// src/domain/rules.ts
function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
function calculateReturnPct(action, basePrice, currentPrice) {
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    return 0;
  }
  const raw = action === "MUA" ? (currentPrice - basePrice) / basePrice * 100 : (basePrice - currentPrice) / basePrice * 100;
  return round2(raw);
}
function evaluateStatusForPrice(action, targetPrice, stopLossPrice, price) {
  if (action === "MUA") {
    if (price >= targetPrice) return "TARGET_HIT";
    if (price <= stopLossPrice) return "STOP_LOSS";
    return "OPEN";
  }
  if (price <= targetPrice) return "TARGET_HIT";
  if (price >= stopLossPrice) return "STOP_LOSS";
  return "OPEN";
}
function applyPriceUpdateWithRules(rec, newPrice, timestampIso) {
  if (rec.status !== "OPEN") {
    return {
      nextStatus: rec.status,
      transitioned: false,
      closedAt: rec.closedAt,
      peakReturnPct: rec.peakReturnPct ?? calculateReturnPct(rec.action, rec.basePrice, newPrice)
    };
  }
  const currentReturn = calculateReturnPct(rec.action, rec.basePrice, newPrice);
  const nextPeak = round2(Math.max(rec.peakReturnPct ?? currentReturn, currentReturn));
  const evaluated = evaluateStatusForPrice(
    rec.action,
    rec.targetPrice,
    rec.stopLossPrice,
    newPrice
  );
  if (evaluated !== "OPEN") {
    return {
      nextStatus: evaluated,
      transitioned: true,
      closedAt: timestampIso,
      peakReturnPct: nextPeak
    };
  }
  return {
    nextStatus: "OPEN",
    transitioned: false,
    closedAt: void 0,
    peakReturnPct: nextPeak
  };
}
function closeRecommendationPosition(rec, outcome, closePrice, timestampIso) {
  if (rec.status !== "OPEN") {
    throw new Error("Khuy\u1EBFn ngh\u1ECB n\xE0y \u0111\xE3 \u0111\u01B0\u1EE3c \u0111\xF3ng v\u1ECB th\u1EBF tr\u01B0\u1EDBc \u0111\xF3.");
  }
  if (!Number.isFinite(closePrice) || closePrice <= 0) {
    throw new Error("Gi\xE1 \u0111\xF3ng v\u1ECB th\u1EBF ph\u1EA3i l\u1EDBn h\u01A1n 0.");
  }
  if (!timestampIso || Number.isNaN(Date.parse(timestampIso))) {
    throw new Error("Th\u1EDDi \u0111i\u1EC3m \u0111\xF3ng v\u1ECB th\u1EBF kh\xF4ng h\u1EE3p l\u1EC7.");
  }
  const roundedClosePrice = round2(closePrice);
  const returnPct = calculateReturnPct(rec.action, rec.basePrice, roundedClosePrice);
  const peakReturnPct = round2(
    Math.max(rec.peakReturnPct ?? returnPct, returnPct)
  );
  return {
    status: outcome,
    closedAt: timestampIso,
    closedPrice: roundedClosePrice,
    currentPrice: roundedClosePrice,
    peakReturnPct,
    returnPct,
    closeReason: outcome === "TARGET_HIT" ? "TAKE_PROFIT" : "STOP_LOSS",
    closeType: "MANUAL"
  };
}
function isPriceInBuyZone(buyZoneMin, buyZoneMax, price) {
  const low = Math.min(buyZoneMin, buyZoneMax);
  const high = Math.max(buyZoneMin, buyZoneMax);
  return price >= low && price <= high;
}
function calculateHoldingDays(createdAt, closedAt, referenceDateIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)) {
  const startMs = Date.parse(createdAt.slice(0, 10));
  const endMs = Date.parse((closedAt ?? referenceDateIso).slice(0, 10));
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return 0;
  const diffDays = Math.round((endMs - startMs) / (1e3 * 60 * 60 * 24));
  return Math.max(1, diffDays);
}
function validateRecommendationInput(input) {
  const errors = [];
  if (!input.ticker.trim() || !/^[A-Z0-9]{2,6}$/.test(input.ticker.trim().toUpperCase())) {
    errors.push("M\xE3 c\u1ED5 phi\u1EBFu ph\u1EA3i t\u1EEB 2\u20136 k\xFD t\u1EF1 ch\u1EEF/s\u1ED1 (v\xED d\u1EE5: HPG, VCB, FPT).");
  }
  if (!input.companyName.trim()) {
    errors.push("Vui l\xF2ng nh\u1EADp t\xEAn doanh nghi\u1EC7p.");
  }
  if (!input.thesis.trim() || input.thesis.trim().length < 10) {
    errors.push("Vui l\xF2ng nh\u1EADp lu\u1EADn \u0111i\u1EC3m \u0111\u1EA7u t\u01B0 t\u1ED1i thi\u1EC3u 10 k\xFD t\u1EF1.");
  }
  if (!Number.isFinite(input.basePrice) || input.basePrice <= 0 || !Number.isFinite(input.currentPrice) || input.currentPrice <= 0 || !Number.isFinite(input.targetPrice) || input.targetPrice <= 0 || !Number.isFinite(input.stopLossPrice) || input.stopLossPrice <= 0) {
    errors.push("C\xE1c m\u1EE9c gi\xE1 (khuy\u1EBFn ngh\u1ECB, hi\u1EC7n t\u1EA1i, m\u1EE5c ti\xEAu, c\u1EAFt l\u1ED7) ph\u1EA3i l\u1EDBn h\u01A1n 0.");
  }
  if (input.buyZoneMin <= 0 || input.buyZoneMax <= 0 || input.buyZoneMin > input.buyZoneMax) {
    errors.push("V\xF9ng mua/b\xE1n kh\xF4ng h\u1EE3p l\u1EC7 (gi\xE1 th\u1EA5p nh\u1EA5t ph\u1EA3i <= gi\xE1 cao nh\u1EA5t).");
  }
  if (input.action === "MUA") {
    if (input.targetPrice <= input.basePrice) {
      errors.push("Khuy\u1EBFn ngh\u1ECB MUA y\xEAu c\u1EA7u Gi\xE1 m\u1EE5c ti\xEAu l\u1EDBn h\u01A1n Gi\xE1 khuy\u1EBFn ngh\u1ECB.");
    }
    if (input.stopLossPrice >= input.basePrice) {
      errors.push("Khuy\u1EBFn ngh\u1ECB MUA y\xEAu c\u1EA7u Gi\xE1 c\u1EAFt l\u1ED7 th\u1EA5p h\u01A1n Gi\xE1 khuy\u1EBFn ngh\u1ECB.");
    }
  } else {
    if (input.targetPrice >= input.basePrice) {
      errors.push("Khuy\u1EBFn ngh\u1ECB B\xC1N y\xEAu c\u1EA7u Gi\xE1 m\u1EE5c ti\xEAu th\u1EA5p h\u01A1n Gi\xE1 khuy\u1EBFn ngh\u1ECB.");
    }
    if (input.stopLossPrice <= input.basePrice) {
      errors.push("Khuy\u1EBFn ngh\u1ECB B\xC1N y\xEAu c\u1EA7u Gi\xE1 c\u1EAFt l\u1ED7 cao h\u01A1n Gi\xE1 khuy\u1EBFn ngh\u1ECB.");
    }
  }
  return errors;
}
function deleteRecommendationsByIds(recommendations, targetIds) {
  const targetSet = new Set(targetIds);
  if (targetSet.size === 0) {
    return { remaining: recommendations, deletedCount: 0 };
  }
  const remaining = recommendations.filter((r) => !targetSet.has(r.id));
  return {
    remaining,
    deletedCount: recommendations.length - remaining.length
  };
}

// src/domain/analytics.ts
function computeDashboardSummary(recommendations) {
  const published = recommendations.filter((r) => r.publishStatus === "PUBLISHED");
  const drafts = recommendations.filter((r) => r.publishStatus === "DRAFT").length;
  const open = published.filter((r) => r.status === "OPEN").length;
  const targetHit = published.filter((r) => r.status === "TARGET_HIT").length;
  const stopLoss = published.filter((r) => r.status === "STOP_LOSS").length;
  const closed = targetHit + stopLoss;
  const winRatePct = closed > 0 ? round2(targetHit / closed * 100) : 0;
  const totalReturn = published.reduce(
    (sum, r) => sum + calculateReturnPct(r.action, r.basePrice, r.currentPrice),
    0
  );
  const avgReturnPct = published.length > 0 ? round2(totalReturn / published.length) : 0;
  return {
    total: published.length,
    open,
    targetHit,
    stopLoss,
    drafts,
    winRatePct,
    avgReturnPct
  };
}
function getMonthKey(dateIso) {
  return dateIso.slice(0, 7);
}
function formatMonthLabel(monthKey) {
  const [year, month] = monthKey.split("-");
  return `Th\xE1ng ${Number(month)}/${year}`;
}
function getQuarterKey(dateIso) {
  const year = dateIso.slice(0, 4);
  const month = Number(dateIso.slice(5, 7));
  const q = Math.floor((month - 1) / 3) + 1;
  return `${year}-Q${q}`;
}
function formatQuarterLabel(quarterKey) {
  const [year, qPart] = quarterKey.split("-");
  return `Qu\xFD ${qPart.replace("Q", "")}/${year}`;
}
function computeMedian(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return round2((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return round2(sorted[mid]);
}
function buildPeriodRow(key, label, items) {
  const open = items.filter((r) => r.status === "OPEN").length;
  const targetHit = items.filter((r) => r.status === "TARGET_HIT").length;
  const stopLoss = items.filter((r) => r.status === "STOP_LOSS").length;
  const closed = targetHit + stopLoss;
  const winRatePct = closed > 0 ? round2(targetHit / closed * 100) : 0;
  let totalRet = 0;
  let bestTicker = null;
  let bestReturnPct = null;
  for (const r of items) {
    const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
    totalRet += ret;
    if (bestReturnPct === null || ret > bestReturnPct) {
      bestReturnPct = ret;
      bestTicker = r.ticker;
    }
  }
  return {
    key,
    label,
    total: items.length,
    open,
    targetHit,
    stopLoss,
    winRatePct,
    avgReturnPct: items.length > 0 ? round2(totalRet / items.length) : 0,
    cumulativeReturnPct: round2(totalRet),
    bestTicker,
    bestReturnPct
  };
}
function computePerformanceReport(recommendations, options = {}) {
  const refDate = options.referenceDateIso ?? (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  let pool = recommendations.filter((r) => r.publishStatus === "PUBLISHED");
  if (options.quarter && options.quarter !== "ALL") {
    pool = pool.filter((r) => getQuarterKey(r.createdAt) === options.quarter);
  }
  if (options.sector && options.sector !== "ALL") {
    pool = pool.filter((r) => r.sector === options.sector);
  }
  if (options.analyst && options.analyst !== "ALL") {
    pool = pool.filter((r) => r.analyst === options.analyst);
  }
  if (options.closedOnly) {
    pool = pool.filter((r) => r.status !== "OPEN");
  }
  const open = pool.filter((r) => r.status === "OPEN").length;
  const targetHit = pool.filter((r) => r.status === "TARGET_HIT").length;
  const stopLoss = pool.filter((r) => r.status === "STOP_LOSS").length;
  const closed = targetHit + stopLoss;
  const winRatePct = closed > 0 ? round2(targetHit / closed * 100) : 0;
  const returns = pool.map(
    (r) => calculateReturnPct(r.action, r.basePrice, r.currentPrice)
  );
  const avgReturnPct = returns.length > 0 ? round2(returns.reduce((a, b) => a + b, 0) / returns.length) : 0;
  const medianReturnPct = computeMedian(returns);
  let bestTicker = null;
  let bestReturnPct = null;
  let worstTicker = null;
  let worstReturnPct = null;
  const positiveReturns = [];
  const negativeReturns = [];
  let totalHoldingDays = 0;
  for (const r of pool) {
    const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
    if (bestReturnPct === null || ret > bestReturnPct) {
      bestReturnPct = ret;
      bestTicker = r.ticker;
    }
    if (worstReturnPct === null || ret < worstReturnPct) {
      worstReturnPct = ret;
      worstTicker = r.ticker;
    }
    if (ret > 0) positiveReturns.push(ret);
    if (ret < 0) negativeReturns.push(Math.abs(ret));
    totalHoldingDays += calculateHoldingDays(r.createdAt, r.closedAt, refDate);
  }
  const avgWin = positiveReturns.length > 0 ? positiveReturns.reduce((a, b) => a + b, 0) / positiveReturns.length : 0;
  const avgLoss = negativeReturns.length > 0 ? negativeReturns.reduce((a, b) => a + b, 0) / negativeReturns.length : 0;
  const payoffRatio = avgLoss > 0 ? round2(avgWin / avgLoss) : avgWin > 0 ? 9.99 : 0;
  const monthMap = /* @__PURE__ */ new Map();
  for (const r of pool) {
    const key = getMonthKey(r.createdAt);
    const list = monthMap.get(key) ?? [];
    list.push(r);
    monthMap.set(key, list);
  }
  const byMonth = Array.from(monthMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([key, items]) => buildPeriodRow(key, formatMonthLabel(key), items));
  const quarterMap = /* @__PURE__ */ new Map();
  for (const r of pool) {
    const key = getQuarterKey(r.createdAt);
    const list = quarterMap.get(key) ?? [];
    list.push(r);
    quarterMap.set(key, list);
  }
  const byQuarter = Array.from(quarterMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([key, items]) => buildPeriodRow(key, formatQuarterLabel(key), items));
  const sectorMap = /* @__PURE__ */ new Map();
  for (const r of pool) {
    const list = sectorMap.get(r.sector) ?? [];
    list.push(r);
    sectorMap.set(r.sector, list);
  }
  const bySector = Array.from(sectorMap.entries()).map(([sector, items]) => {
    const sOpen = items.filter((r) => r.status === "OPEN").length;
    const sWin = items.filter((r) => r.status === "TARGET_HIT").length;
    const sLoss = items.filter((r) => r.status === "STOP_LOSS").length;
    const sClosed = sWin + sLoss;
    let sumRet = 0;
    let bTicker = null;
    let bRet = null;
    let wTicker = null;
    let wRet = null;
    for (const r of items) {
      const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
      sumRet += ret;
      if (bRet === null || ret > bRet) {
        bRet = ret;
        bTicker = r.ticker;
      }
      if (wRet === null || ret < wRet) {
        wRet = ret;
        wTicker = r.ticker;
      }
    }
    return {
      sector,
      total: items.length,
      open: sOpen,
      targetHit: sWin,
      stopLoss: sLoss,
      winRatePct: sClosed > 0 ? round2(sWin / sClosed * 100) : 0,
      avgReturnPct: items.length > 0 ? round2(sumRet / items.length) : 0,
      bestTicker: bTicker,
      bestReturnPct: bRet,
      worstTicker: wTicker,
      worstReturnPct: wRet
    };
  }).sort((a, b) => b.avgReturnPct - a.avgReturnPct);
  const analystMap = /* @__PURE__ */ new Map();
  for (const r of pool) {
    const list = analystMap.get(r.analyst) ?? [];
    list.push(r);
    analystMap.set(r.analyst, list);
  }
  const byAnalyst = Array.from(analystMap.entries()).map(([analyst, items]) => {
    const aOpen = items.filter((r) => r.status === "OPEN").length;
    const aWin = items.filter((r) => r.status === "TARGET_HIT").length;
    const aLoss = items.filter((r) => r.status === "STOP_LOSS").length;
    const aClosed = aWin + aLoss;
    let sumRet = 0;
    let sumDays = 0;
    let topTicker = null;
    let topRet = null;
    for (const r of items) {
      const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
      sumRet += ret;
      sumDays += calculateHoldingDays(r.createdAt, r.closedAt, refDate);
      if (topRet === null || ret > topRet) {
        topRet = ret;
        topTicker = r.ticker;
      }
    }
    return {
      analyst,
      analystRole: items[0]?.analystRole ?? "Chuy\xEAn vi\xEAn ph\xE2n t\xEDch",
      total: items.length,
      open: aOpen,
      targetHit: aWin,
      stopLoss: aLoss,
      winRatePct: aClosed > 0 ? round2(aWin / aClosed * 100) : 0,
      avgReturnPct: items.length > 0 ? round2(sumRet / items.length) : 0,
      avgHoldingDays: items.length > 0 ? Math.round(sumDays / items.length) : 0,
      topPickTicker: topTicker,
      topPickReturnPct: topRet
    };
  }).sort((a, b) => b.winRatePct - a.winRatePct || b.avgReturnPct - a.avgReturnPct);
  return {
    overview: {
      total: pool.length,
      open,
      targetHit,
      stopLoss,
      winRatePct,
      avgReturnPct,
      medianReturnPct,
      bestTicker,
      bestReturnPct,
      worstTicker,
      worstReturnPct,
      avgHoldingDays: pool.length > 0 ? Math.round(totalHoldingDays / pool.length) : 0,
      payoffRatio
    },
    byMonth,
    byQuarter,
    bySector,
    byAnalyst
  };
}

// server/store.ts
import fs from "fs";
import path from "path";

// src/domain/batchRecommendations2025.ts
var RAW_BATCH_2025_ROWS = [
  {
    id: "rec-20250801-dig",
    createdAt: "2025-08-01",
    ticker: "DIG",
    companyName: "T\u1ED5ng C\xF4ng ty C\u1ED5 ph\u1EA7n \u0110\u1EA7u t\u01B0 Ph\xE1t tri\u1EC3n X\xE2y d\u1EF1ng (DIC Corp)",
    exchange: "HOSE",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    outcome: "TARGET_HIT",
    buyPrice: 21,
    sellPrice: 23,
    weightPct: 20
  },
  {
    id: "rec-20250614-eib",
    createdAt: "2025-06-14",
    ticker: "EIB",
    companyName: "Ng\xE2n h\xE0ng TMCP Xu\u1EA5t Nh\u1EADp Kh\u1EA9u Vi\u1EC7t Nam (Eximbank)",
    exchange: "HOSE",
    sector: "Ng\xE2n h\xE0ng",
    outcome: "TARGET_HIT",
    buyPrice: 28.5,
    sellPrice: 28.5,
    weightPct: 20
  },
  {
    id: "rec-20250612-evf",
    createdAt: "2025-06-12",
    ticker: "EVF",
    companyName: "C\xF4ng ty T\xE0i ch\xEDnh C\u1ED5 ph\u1EA7n \u0110i\u1EC7n l\u1EF1c (EVN Finance)",
    exchange: "HOSE",
    sector: "D\u1ECBch v\u1EE5 t\xE0i ch\xEDnh",
    outcome: "TARGET_HIT",
    buyPrice: 10.5,
    sellPrice: 11.5,
    weightPct: 20
  },
  {
    id: "rec-20250728-fcn",
    createdAt: "2025-07-28",
    ticker: "FCN",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n FECON",
    exchange: "HOSE",
    sector: "X\xE2y d\u1EF1ng v\xE0 v\u1EADt li\u1EC7u x\xE2y d\u1EF1ng",
    outcome: "TARGET_HIT",
    buyPrice: 15.35,
    sellPrice: 17,
    weightPct: 20
  },
  {
    id: "rec-20250526-fmc",
    createdAt: "2025-05-26",
    ticker: "FMC",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n Th\u1EF1c ph\u1EA9m Sao Ta",
    exchange: "HOSE",
    sector: "Th\u1EF1c ph\u1EA9m v\xE0 \u0111\u1ED3 u\u1ED1ng",
    outcome: "TARGET_HIT",
    buyPrice: 35,
    sellPrice: 38,
    stopLossPrice: 32,
    weightPct: 20
  },
  {
    id: "rec-20250630-fpt",
    createdAt: "2025-06-30",
    ticker: "FPT",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n FPT",
    exchange: "HOSE",
    sector: "C\xF4ng ngh\u1EC7 th\xF4ng tin",
    outcome: "TARGET_HIT",
    buyPrice: 118.5,
    sellPrice: 126.5,
    weightPct: 20
  },
  {
    id: "rec-20250612-gas",
    createdAt: "2025-06-12",
    ticker: "GAS",
    companyName: "T\u1ED5ng C\xF4ng ty Kh\xED Vi\u1EC7t Nam (PV Gas)",
    exchange: "HOSE",
    sector: "N\u0103ng l\u01B0\u1EE3ng",
    outcome: "TARGET_HIT",
    buyPrice: 63,
    sellPrice: 68.9,
    weightPct: 20
  },
  {
    id: "rec-20250526-gmd",
    createdAt: "2025-05-26",
    ticker: "GMD",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n Gemadept",
    exchange: "HOSE",
    sector: "C\xE1c s\u1EA3n ph\u1EA9m v\xE0 d\u1ECBch v\u1EE5 c\xF4ng nghi\u1EC7p",
    outcome: "TARGET_HIT",
    buyPrice: 54.5,
    sellPrice: 60.9,
    stopLossPrice: 52,
    weightPct: 20
  },
  {
    id: "rec-20250724-gvr",
    createdAt: "2025-07-24",
    ticker: "GVR",
    companyName: "T\u1EADp \u0111o\xE0n C\xF4ng nghi\u1EC7p Cao su Vi\u1EC7t Nam",
    exchange: "HOSE",
    sector: "H\xF3a ch\u1EA5t",
    outcome: "TARGET_HIT",
    buyPrice: 31.5,
    sellPrice: 31.5,
    weightPct: 20
  },
  {
    id: "rec-20250919-hdc",
    createdAt: "2025-09-19",
    ticker: "HDC",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n Ph\xE1t tri\u1EC3n Nh\xE0 B\xE0 R\u1ECBa - V\u0169ng T\xE0u (Hodeco)",
    exchange: "HOSE",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    outcome: "TARGET_HIT",
    buyPrice: 35.2,
    sellPrice: 40.5,
    weightPct: 20
  },
  {
    id: "rec-20250509-idc",
    createdAt: "2025-05-09",
    ticker: "IDC",
    companyName: "T\u1ED5ng C\xF4ng ty IDICO",
    exchange: "HNX",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    outcome: "TARGET_HIT",
    buyPrice: 38.3,
    sellPrice: 42.5,
    stopLossPrice: 36,
    weightPct: 20
  },
  {
    id: "rec-20250526-idi",
    createdAt: "2025-05-26",
    ticker: "IDI",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n \u0110\u1EA7u t\u01B0 v\xE0 Ph\xE1t tri\u1EC3n \u0110a Qu\u1ED1c Gia I.D.I",
    exchange: "HOSE",
    sector: "Th\u1EF1c ph\u1EA9m v\xE0 \u0111\u1ED3 u\u1ED1ng",
    outcome: "TARGET_HIT",
    buyPrice: 6.15,
    sellPrice: 6.63,
    stopLossPrice: 5.7,
    weightPct: 20
  },
  {
    id: "rec-20250609-ksb",
    createdAt: "2025-06-09",
    ticker: "KSB",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n Kho\xE1ng s\u1EA3n v\xE0 X\xE2y d\u1EF1ng B\xECnh D\u01B0\u01A1ng",
    exchange: "HOSE",
    sector: "X\xE2y d\u1EF1ng v\xE0 v\u1EADt li\u1EC7u x\xE2y d\u1EF1ng",
    outcome: "TARGET_HIT",
    buyPrice: 16.5,
    sellPrice: 17.2,
    stopLossPrice: 16,
    weightPct: 20
  },
  {
    id: "rec-20250611-mwg",
    createdAt: "2025-06-11",
    ticker: "MWG",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n \u0110\u1EA7u t\u01B0 Th\u1EBF Gi\u1EDBi Di \u0110\u1ED9ng",
    exchange: "HOSE",
    sector: "B\xE1n l\u1EBB",
    outcome: "TARGET_HIT",
    buyPrice: 62.4,
    sellPrice: 66.5,
    weightPct: 20
  },
  {
    id: "rec-20250804-ndn",
    createdAt: "2025-08-04",
    ticker: "NDN",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n \u0110\u1EA7u t\u01B0 Ph\xE1t tri\u1EC3n Nh\xE0 \u0110\xE0 N\u1EB5ng",
    exchange: "HNX",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    outcome: "TARGET_HIT",
    buyPrice: 11,
    sellPrice: 11.8,
    weightPct: 20
  },
  {
    id: "rec-20250716-nt2",
    createdAt: "2025-07-16",
    ticker: "NT2",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n \u0110i\u1EC7n l\u1EF1c D\u1EA7u kh\xED Nh\u01A1n Tr\u1EA1ch 2",
    exchange: "HOSE",
    sector: "C\xE1c d\u1ECBch v\u1EE5 h\u1EA1 t\u1EA7ng",
    outcome: "TARGET_HIT",
    buyPrice: 19.2,
    sellPrice: 20.8,
    weightPct: 20
  },
  {
    id: "rec-20250602-ntl",
    createdAt: "2025-06-02",
    ticker: "NTL",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n Ph\xE1t tri\u1EC3n \u0110\xF4 th\u1ECB T\u1EEB Li\xEAm (Lideco)",
    exchange: "HOSE",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    outcome: "TARGET_HIT",
    buyPrice: 17.25,
    sellPrice: 19,
    weightPct: 20
  },
  {
    id: "rec-20250526-nvl",
    createdAt: "2025-05-26",
    ticker: "NVL",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n T\u1EADp \u0111o\xE0n \u0110\u1EA7u t\u01B0 \u0110\u1ECBa \u1ED1c No Va (Novaland)",
    exchange: "HOSE",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    outcome: "TARGET_HIT",
    buyPrice: 12.5,
    sellPrice: 16.2,
    stopLossPrice: 11.8,
    weightPct: 20
  },
  {
    id: "rec-20250514-pan",
    createdAt: "2025-05-14",
    ticker: "PAN",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n T\u1EADp \u0111o\xE0n PAN",
    exchange: "HOSE",
    sector: "Th\u1EF1c ph\u1EA9m v\xE0 \u0111\u1ED3 u\u1ED1ng",
    outcome: "TARGET_HIT",
    buyPrice: 23.9,
    sellPrice: 27.3,
    stopLossPrice: 23,
    weightPct: 20
  },
  {
    id: "rec-20250514-php",
    createdAt: "2025-05-14",
    ticker: "PHP",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n C\u1EA3ng H\u1EA3i Ph\xF2ng",
    exchange: "HNX",
    sector: "C\xE1c s\u1EA3n ph\u1EA9m v\xE0 d\u1ECBch v\u1EE5 c\xF4ng nghi\u1EC7p",
    outcome: "TARGET_HIT",
    buyPrice: 36.6,
    sellPrice: 38,
    stopLossPrice: 35,
    weightPct: 20
  },
  {
    id: "rec-20250613-pvs",
    createdAt: "2025-06-13",
    ticker: "PVS",
    companyName: "T\u1ED5ng C\xF4ng ty C\u1ED5 ph\u1EA7n D\u1ECBch v\u1EE5 K\u1EF9 thu\u1EADt D\u1EA7u kh\xED Vi\u1EC7t Nam (PTSC)",
    exchange: "HNX",
    sector: "N\u0103ng l\u01B0\u1EE3ng",
    outcome: "TARGET_HIT",
    buyPrice: 32.5,
    sellPrice: 36,
    weightPct: 20
  },
  {
    id: "rec-20250801-sam",
    createdAt: "2025-08-01",
    ticker: "SAM",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n SAM Holdings",
    exchange: "HOSE",
    sector: "T\xE0i ch\xEDnh \u0111a d\u1EA1ng",
    outcome: "TARGET_HIT",
    buyPrice: 7.6,
    sellPrice: 9.2,
    weightPct: 20
  },
  {
    id: "rec-20250514-vgs",
    createdAt: "2025-05-14",
    ticker: "VGS",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n \u1ED0ng th\xE9p Vi\u1EC7t \u0110\u1EE9c VG PIPE",
    exchange: "HNX",
    sector: "T\xE0i nguy\xEAn c\u01A1 b\u1EA3n",
    outcome: "TARGET_HIT",
    buyPrice: 24.6,
    sellPrice: 24.8,
    stopLossPrice: 23,
    weightPct: 20
  },
  {
    id: "rec-20250526-vhc",
    createdAt: "2025-05-26",
    ticker: "VHC",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n V\u0129nh Ho\xE0n",
    exchange: "HOSE",
    sector: "Th\u1EF1c ph\u1EA9m v\xE0 \u0111\u1ED3 u\u1ED1ng",
    outcome: "TARGET_HIT",
    buyPrice: 53,
    sellPrice: 56.5,
    stopLossPrice: 50,
    weightPct: 20
  },
  {
    id: "rec-20250721-vib",
    createdAt: "2025-07-21",
    ticker: "VIB",
    companyName: "Ng\xE2n h\xE0ng TMCP Qu\u1ED1c t\u1EBF Vi\u1EC7t Nam (VIB)",
    exchange: "HOSE",
    sector: "Ng\xE2n h\xE0ng",
    outcome: "TARGET_HIT",
    buyPrice: 17.05,
    sellPrice: 24.5,
    weightPct: 20
  },
  {
    id: "rec-20250805-bid",
    createdAt: "2025-08-05",
    ticker: "BID",
    companyName: "Ng\xE2n h\xE0ng TMCP \u0110\u1EA7u t\u01B0 v\xE0 Ph\xE1t tri\u1EC3n Vi\u1EC7t Nam (BIDV)",
    exchange: "HOSE",
    sector: "Ng\xE2n h\xE0ng",
    outcome: "STOP_LOSS",
    buyPrice: 38.6,
    sellPrice: 38.25,
    weightPct: 20
  },
  {
    id: "rec-20250812-cmg",
    createdAt: "2025-08-12",
    ticker: "CMG",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n T\u1EADp \u0111o\xE0n C\xF4ng ngh\u1EC7 CMC",
    exchange: "HOSE",
    sector: "C\xF4ng ngh\u1EC7 th\xF4ng tin",
    outcome: "STOP_LOSS",
    buyPrice: 42,
    sellPrice: 41.6,
    weightPct: 20
  },
  {
    id: "rec-20250813-cmg",
    createdAt: "2025-08-13",
    ticker: "CMG",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n T\u1EADp \u0111o\xE0n C\xF4ng ngh\u1EC7 CMC",
    exchange: "HOSE",
    sector: "C\xF4ng ngh\u1EC7 th\xF4ng tin",
    outcome: "STOP_LOSS",
    buyPrice: 42,
    sellPrice: 41.6,
    weightPct: 20
  }
];
function buildCompactCandles(buyPrice, sellPrice, createdAt, seedIndex) {
  const candles = [];
  const count = 12;
  const startMs = Date.parse(createdAt);
  let prevClose = buyPrice;
  for (let i = 0; i < count; i++) {
    const d = new Date(startMs + i * 24 * 60 * 60 * 1e3);
    const progress = i / (count - 1);
    const wave = i === 0 || i === count - 1 ? 0 : Math.sin((i + seedIndex) * 0.9) * buyPrice * 8e-3;
    const open = round2(prevClose);
    const close = i === 0 ? round2(buyPrice) : i === count - 1 ? round2(sellPrice) : round2(buyPrice + (sellPrice - buyPrice) * progress + wave);
    const high = round2(Math.max(open, close) * 1.007);
    const low = round2(Math.min(open, close) * 0.993);
    const volume = Math.round(
      18e5 + Math.abs(Math.cos(i + seedIndex)) * 31e5
    );
    candles.push({
      date: d.toISOString().slice(0, 10),
      open,
      high,
      low,
      close,
      volume
    });
    prevClose = close;
  }
  return candles;
}
function buildRecommendationFromBatchRow(row, index) {
  const returnPct = calculateReturnPct("MUA", row.buyPrice, row.sellPrice);
  const isTakeProfit = row.outcome === "TARGET_HIT";
  const targetPrice = row.sellPrice > row.buyPrice ? round2(row.sellPrice) : round2(row.buyPrice * 1.1);
  const stopLossPrice = typeof row.stopLossPrice === "number" && row.stopLossPrice < row.buyPrice ? round2(row.stopLossPrice) : !isTakeProfit && row.sellPrice < row.buyPrice ? round2(row.sellPrice) : round2(row.buyPrice * 0.93);
  const formattedRet = `${returnPct >= 0 ? "+" : ""}${returnPct.toFixed(2)}%`;
  const stopLossText = typeof row.stopLossPrice === "number" ? `M\u1ED1c c\u1EAFt l\u1ED7 k\u1EF7 lu\u1EADt ${row.stopLossPrice.toFixed(2)}.` : `M\u1ED1c qu\u1EA3n tr\u1ECB r\u1EE7i ro t\u1EA1i ${stopLossPrice.toFixed(2)}.`;
  const thesis = isTakeProfit ? `Khuy\u1EBFn ngh\u1ECB MUA ${row.ticker} v\u1EDBi t\u1EF7 tr\u1ECDng ph\xE2n b\u1ED5 ${row.weightPct}% danh m\u1EE5c t\u1EA1i v\xF9ng gi\xE1 mua ${row.buyPrice.toFixed(2)}. \u0110\xE3 \u0111\xF3ng v\u1ECB th\u1EBF Ch\u1ED1t l\u1EDDi t\u1EA1i ${row.sellPrice.toFixed(2)} (${formattedRet}). ${stopLossText}` : `Khuy\u1EBFn ngh\u1ECB MUA ${row.ticker} v\u1EDBi t\u1EF7 tr\u1ECDng ph\xE2n b\u1ED5 ${row.weightPct}% danh m\u1EE5c t\u1EA1i v\xF9ng gi\xE1 mua ${row.buyPrice.toFixed(2)}. \u0110\xE3 ch\u1EE7 \u0111\u1ED9ng \u0111\xF3ng v\u1ECB th\u1EBF C\u1EAFt l\u1ED7 k\u1EF7 lu\u1EADt t\u1EA1i ${row.sellPrice.toFixed(2)} (${formattedRet}) \u0111\u1EC3 b\u1EA3o to\xE0n v\u1ED1n.`;
  return {
    id: row.id,
    ticker: row.ticker,
    companyName: row.companyName,
    exchange: row.exchange,
    sector: row.sector,
    action: "MUA",
    analyst: "Ho\xE0ng D\u1EF1",
    analystRole: "Gi\xE1m \u0111\u1ED1c T\u01B0 v\u1EA5n \u0110\u1EA7u t\u01B0 VBSE",
    publishStatus: "PUBLISHED",
    status: row.outcome,
    createdAt: row.createdAt,
    closedAt: row.createdAt,
    closedPrice: round2(row.sellPrice),
    closeReason: isTakeProfit ? "TAKE_PROFIT" : "STOP_LOSS",
    closeType: "MANUAL",
    buyZoneMin: round2(row.buyPrice),
    buyZoneMax: round2(row.buyPrice),
    basePrice: round2(row.buyPrice),
    currentPrice: round2(row.sellPrice),
    targetPrice,
    stopLossPrice,
    peakReturnPct: round2(Math.max(0, returnPct)),
    thesis,
    risks: `Qu\u1EA3n tr\u1ECB t\u1EF7 tr\u1ECDng t\u1ED1i \u0111a ${row.weightPct}% danh m\u1EE5c v\xE0 tu\xE2n th\u1EE7 k\u1EF7 lu\u1EADt \u0111i\u1EC3m d\u1EEBng l\u1ED7.`,
    technicals: {
      rsi14: isTakeProfit ? 63.5 : 41.2,
      macdSignal: isTakeProfit ? "T\xEDch c\u1EF1c" : "Ti\xEAu c\u1EF1c",
      ma20: round2(row.buyPrice * (isTakeProfit ? 0.99 : 1.01)),
      ma50: round2(row.buyPrice * 0.96),
      volumeRatio: isTakeProfit ? 1.35 : 1.15,
      pe: 12.5,
      pb: 1.4,
      roe: 15
    },
    priceHistory: buildCompactCandles(
      row.buyPrice,
      row.sellPrice,
      row.createdAt,
      index + 1
    ),
    lastSyncedAt: `${row.createdAt}T08:00:00.000Z`,
    priceSource: "B\u1EA3ng khuy\u1EBFn ngh\u1ECB 05\u201309/2025"
  };
}
var BATCH_2025_RECOMMENDATIONS = RAW_BATCH_2025_ROWS.map(
  (row, idx) => buildRecommendationFromBatchRow(row, idx)
);

// server/seed.ts
function buildCandles(basePrice, currentPrice, endDateIso, seedBias) {
  const candles = [];
  const count = 24;
  const endMs = Date.parse(endDateIso);
  let price = basePrice * (0.97 + seedBias % 5 * 0.01);
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(endMs - i * 24 * 60 * 60 * 1e3);
    const progress = (count - 1 - i) / (count - 1);
    const wave = Math.sin((i + seedBias) * 0.7) * basePrice * 0.014;
    const targetTrend = basePrice + (currentPrice - basePrice) * progress + wave;
    const open = round2(price);
    const close = i === 0 ? round2(currentPrice) : round2(targetTrend);
    const high = round2(Math.max(open, close) * (1 + 8e-3 + (i + seedBias) % 3 * 4e-3));
    const low = round2(Math.min(open, close) * (1 - 8e-3 - (i + seedBias) % 2 * 4e-3));
    const volume = Math.round(24e5 + Math.abs(Math.cos(i + seedBias)) * 52e5);
    candles.push({
      date: d.toISOString().slice(0, 10),
      open,
      high,
      low,
      close,
      volume
    });
    price = close;
  }
  return candles;
}
var INITIAL_RECOMMENDATIONS = [
  {
    id: "rec-ocb-202611",
    ticker: "OCB",
    companyName: "Ng\xE2n h\xE0ng TMCP Ph\u01B0\u01A1ng \u0110\xF4ng",
    exchange: "HOSE",
    sector: "Ng\xE2n h\xE0ng",
    action: "MUA",
    analyst: "Tr\u1EA7n Thu H\xE0",
    analystRole: "Chuy\xEAn vi\xEAn cao c\u1EA5p Ng\xE0nh Ng\xE2n h\xE0ng",
    publishStatus: "PUBLISHED",
    status: "OPEN",
    createdAt: "2026-11-14",
    buyZoneMin: 10.2,
    buyZoneMax: 10.6,
    basePrice: 10.48,
    currentPrice: 10.55,
    targetPrice: 10.8,
    stopLossPrice: 10.19,
    peakReturnPct: 1.15,
    thesis: "T\u0103ng tr\u01B0\u1EDFng t\xEDn d\u1EE5ng Q4/2026 t\u0103ng t\u1ED1c nh\u1EDD nhu c\u1EA7u v\u1ED1n doanh nghi\u1EC7p v\u1EEBa v\xE0 nh\u1ECF ph\u1EE5c h\u1ED3i. NIM \u1ED5n \u0111\u1ECBnh quanh m\u1EE9c 3.45% c\xF9ng t\u1EF7 l\u1EC7 bao ph\u1EE7 n\u1EE3 x\u1EA5u c\u1EA3i thi\u1EC7n \u0111\xE1ng k\u1EC3.",
    risks: "Chi ph\xED d\u1EF1 ph\xF2ng r\u1EE7i ro c\xF3 th\u1EC3 t\u0103ng nh\u1EB9 n\u1EBFu n\u1EE3 nh\xF3m 2 t\u1EA1i ph\xE2n kh\xFAc b\xE1n l\u1EBB ch\u1EADm x\u1EED l\xFD.",
    technicals: {
      rsi14: 56.4,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 10.38,
      ma50: 10.12,
      volumeRatio: 1.28,
      pe: 6.8,
      pb: 0.92,
      roe: 14.2
    },
    priceHistory: buildCandles(10.48, 10.55, "2026-11-17", 2),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-hpg-202611",
    ticker: "HPG",
    companyName: "T\u1EADp \u0111o\xE0n H\xF2a Ph\xE1t",
    exchange: "HOSE",
    sector: "Th\xE9p & V\u1EADt li\u1EC7u",
    action: "MUA",
    analyst: "Nguy\u1EC5n Minh Tu\u1EA5n",
    analystRole: "Tr\u01B0\u1EDFng ph\xF2ng Ph\xE2n t\xEDch",
    publishStatus: "PUBLISHED",
    status: "TARGET_HIT",
    createdAt: "2026-10-28",
    closedAt: "2026-11-12",
    buyZoneMin: 26.5,
    buyZoneMax: 27.3,
    basePrice: 27,
    currentPrice: 29.1,
    targetPrice: 29,
    stopLossPrice: 25.4,
    peakReturnPct: 7.78,
    thesis: "S\u1EA3n l\u01B0\u1EE3ng th\xE9p x\xE2y d\u1EF1ng v\xE0 HRC ti\xEAu th\u1EE5 v\u01B0\u1EE3t k\u1EF3 v\u1ECDng nh\u1EDD gi\u1EA3i ng\xE2n \u0111\u1EA7u t\u01B0 c\xF4ng cao \u0111i\u1EC3m cu\u1ED1i n\u0103m. Dung Qu\u1EA5t 2 giai \u0111o\u1EA1n 1 b\u1EAFt \u0111\u1EA7u \u0111\xF3ng g\xF3p bi\xEAn l\u1EE3i nhu\u1EADn g\u1ED9p t\xEDch c\u1EF1c.",
    risks: "Gi\xE1 qu\u1EB7ng s\u1EAFt v\xE0 than luy\u1EC7n c\u1ED1c th\u1EBF gi\u1EDBi bi\u1EBFn \u0111\u1ED9ng b\u1EA5t th\u01B0\u1EDDng trong ng\u1EAFn h\u1EA1n.",
    technicals: {
      rsi14: 68.2,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 28.1,
      ma50: 27.05,
      volumeRatio: 1.64,
      pe: 12.1,
      pb: 1.52,
      roe: 13.6
    },
    priceHistory: buildCandles(27, 29.1, "2026-11-12", 4),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-fpt-202611",
    ticker: "FPT",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n FPT",
    exchange: "HOSE",
    sector: "C\xF4ng ngh\u1EC7",
    action: "MUA",
    analyst: "L\xEA Ho\xE0ng Nam",
    analystRole: "Chuy\xEAn vi\xEAn Ph\xE2n t\xEDch C\xF4ng ngh\u1EC7",
    publishStatus: "PUBLISHED",
    status: "OPEN",
    createdAt: "2026-11-10",
    buyZoneMin: 95,
    buyZoneMax: 98.5,
    basePrice: 98,
    currentPrice: 95.2,
    targetPrice: 105,
    stopLossPrice: 92.5,
    peakReturnPct: 0.82,
    thesis: "Doanh thu chuy\u1EC3n \u0111\u1ED5i s\u1ED1 qu\u1ED1c t\u1EBF t\u1EA1i Nh\u1EADt B\u1EA3n v\xE0 APAC duy tr\xEC t\u0103ng tr\u01B0\u1EDFng tr\xEAn 26% YoY. M\u1EA3ng AI Factory v\xE0 h\u1EA1 t\u1EA7ng GPU b\u1EAFt \u0111\u1EA7u ghi nh\u1EADn h\u1EE3p \u0111\u1ED3ng d\xE0i h\u1EA1n m\u1EDBi.",
    risks: "\xC1p l\u1EF1c ch\u1ED1t l\u1EDDi ng\u1EAFn h\u1EA1n \u1EDF nh\xF3m c\u1ED5 phi\u1EBFu v\u1ED1n h\xF3a l\u1EDBn sau nh\u1ECBp t\u0103ng m\u1EA1nh \u0111\u1EA7u qu\xFD.",
    technicals: {
      rsi14: 44.8,
      macdSignal: "Trung t\xEDnh",
      ma20: 96.4,
      ma50: 94.8,
      volumeRatio: 0.94,
      pe: 22.4,
      pb: 4.15,
      roe: 27.8
    },
    priceHistory: buildCandles(98, 95.2, "2026-11-17", 7),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-vcb-202611",
    ticker: "VCB",
    companyName: "Ng\xE2n h\xE0ng TMCP Ngo\u1EA1i Th\u01B0\u01A1ng Vi\u1EC7t Nam",
    exchange: "HOSE",
    sector: "Ng\xE2n h\xE0ng",
    action: "MUA",
    analyst: "Tr\u1EA7n Thu H\xE0",
    analystRole: "Chuy\xEAn vi\xEAn cao c\u1EA5p Ng\xE0nh Ng\xE2n h\xE0ng",
    publishStatus: "PUBLISHED",
    status: "STOP_LOSS",
    createdAt: "2026-10-18",
    closedAt: "2026-11-05",
    buyZoneMin: 62.2,
    buyZoneMax: 63.5,
    basePrice: 63,
    currentPrice: 59.8,
    targetPrice: 69,
    stopLossPrice: 60,
    peakReturnPct: 1.27,
    thesis: "Ch\u1EA5t l\u01B0\u1EE3ng t\xE0i s\u1EA3n \u0111\u1EA7u ng\xE0nh v\u1EDBi t\u1EF7 l\u1EC7 n\u1EE3 x\u1EA5u duy tr\xEC d\u01B0\u1EDBi 1.0% v\xE0 b\u1ED9 \u0111\u1EC7m d\u1EF1 ph\xF2ng cao nh\u1EA5t h\u1EC7 th\u1ED1ng.",
    risks: "Kh\u1ED1i ngo\u1EA1i b\xE1n r\xF2ng k\xE9o d\xE0i g\xE2y \xE1p l\u1EF1c l\xEAn c\u1ED5 phi\u1EBFu tr\u1EE5, k\xEDch ho\u1EA1t k\u1EF7 lu\u1EADt c\u1EAFt l\u1ED7 t\u1EA1i m\u1ED1c 60.00.",
    technicals: {
      rsi14: 34.2,
      macdSignal: "Ti\xEAu c\u1EF1c",
      ma20: 61.1,
      ma50: 62.4,
      volumeRatio: 1.42,
      pe: 14.2,
      pb: 2.38,
      roe: 20.1
    },
    priceHistory: buildCandles(63, 59.8, "2026-11-05", 9),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-mbb-202609",
    ticker: "MBB",
    companyName: "Ng\xE2n h\xE0ng TMCP Qu\xE2n \u0110\u1ED9i",
    exchange: "HOSE",
    sector: "Ng\xE2n h\xE0ng",
    action: "MUA",
    analyst: "Tr\u1EA7n Thu H\xE0",
    analystRole: "Chuy\xEAn vi\xEAn cao c\u1EA5p Ng\xE0nh Ng\xE2n h\xE0ng",
    publishStatus: "PUBLISHED",
    status: "TARGET_HIT",
    createdAt: "2026-09-04",
    closedAt: "2026-10-11",
    buyZoneMin: 23.2,
    buyZoneMax: 24,
    basePrice: 23.8,
    currentPrice: 26.5,
    targetPrice: 26.2,
    stopLossPrice: 22.1,
    peakReturnPct: 11.34,
    thesis: "CASA d\u1EABn \u0111\u1EA7u h\u1EC7 th\u1ED1ng tr\xEAn 37%, gi\xFAp chi ph\xED v\u1ED1n th\u1EA5p v\u01B0\u1EE3t tr\u1ED9i v\xE0 m\u1EDF r\u1ED9ng d\u01B0 \u0111\u1ECBa t\xEDn d\u1EE5ng b\xE1n l\u1EBB.",
    risks: "R\u1EE7i ro tr\xE1i phi\u1EBFu doanh nghi\u1EC7p t\u1EA1i m\u1ED9t s\u1ED1 kh\xE1ch h\xE0ng l\u1EDBn.",
    technicals: {
      rsi14: 66,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 25.4,
      ma50: 24.1,
      volumeRatio: 1.55,
      pe: 6.4,
      pb: 1.18,
      roe: 22.5
    },
    priceHistory: buildCandles(23.8, 26.5, "2026-10-11", 3),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-kdh-202608",
    ticker: "KDH",
    companyName: "\u0110\u1EA7u t\u01B0 v\xE0 Kinh doanh Nh\xE0 Khang \u0110i\u1EC1n",
    exchange: "HOSE",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    action: "MUA",
    analyst: "Ph\u1EA1m Qu\u1ED1c B\u1EA3o",
    analystRole: "Chuy\xEAn vi\xEAn Ph\xE2n t\xEDch B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    publishStatus: "PUBLISHED",
    status: "TARGET_HIT",
    createdAt: "2026-08-12",
    closedAt: "2026-09-26",
    buyZoneMin: 34.8,
    buyZoneMax: 35.8,
    basePrice: 35.2,
    currentPrice: 39.4,
    targetPrice: 39,
    stopLossPrice: 33,
    peakReturnPct: 11.93,
    thesis: "M\u1EDF b\xE1n c\u1EE5m d\u1EF1 \xE1n li\xEAn doanh khu \u0110\xF4ng TP.HCM v\u1EDBi t\u1EF7 l\u1EC7 h\u1EA5p th\u1EE5 v\u01B0\u1EE3t 80% trong \u0111\u1EE3t \u0111\u1EA7u ti\xEAn, ph\xE1p l\xFD s\u1EA1ch v\xE0 d\xF2ng ti\u1EC1n thu tr\u01B0\u1EDBc d\u1ED3i d\xE0o.",
    risks: "Ti\u1EBFn \u0111\u1ED9 b\xE0n giao ph\u1EE5 thu\u1ED9c c\xF4ng t\xE1c nghi\u1EC7m thu h\u1EA1 t\u1EA7ng khu v\u1EF1c.",
    technicals: {
      rsi14: 64.5,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 38.2,
      ma50: 36.4,
      volumeRatio: 1.38,
      pe: 19.6,
      pb: 1.85,
      roe: 11.2
    },
    priceHistory: buildCandles(35.2, 39.4, "2026-09-26", 6),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-vhm-202607",
    ticker: "VHM",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n Vinhomes",
    exchange: "HOSE",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    action: "MUA",
    analyst: "Ph\u1EA1m Qu\u1ED1c B\u1EA3o",
    analystRole: "Chuy\xEAn vi\xEAn Ph\xE2n t\xEDch B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    publishStatus: "PUBLISHED",
    status: "STOP_LOSS",
    createdAt: "2026-07-15",
    closedAt: "2026-08-22",
    buyZoneMin: 41,
    buyZoneMax: 42.5,
    basePrice: 42,
    currentPrice: 38.9,
    targetPrice: 48,
    stopLossPrice: 39.2,
    peakReturnPct: 2.14,
    thesis: "Qu\u1EF9 \u0111\u1EA5t \u0111\u1EA1i \u0111\xF4 th\u1ECB l\u1EDBn nh\u1EA5t c\u1EA3 n\u01B0\u1EDBc c\xF9ng \u0111\u1ECBnh gi\xE1 P/B th\u1EA5p l\u1ECBch s\u1EED t\u1EA1o bi\xEAn an to\xE0n h\u1EA5p d\u1EABn.",
    risks: "\xC1p l\u1EF1c cung c\u1ED5 phi\u1EBFu ng\u1EAFn h\u1EA1n khi\u1EBFn gi\xE1 ph\xE1 ng\u01B0\u1EE1ng h\u1ED7 tr\u1EE3 k\u1EF9 thu\u1EADt 39.20.",
    technicals: {
      rsi14: 33.1,
      macdSignal: "Ti\xEAu c\u1EF1c",
      ma20: 40.2,
      ma50: 41.3,
      volumeRatio: 1.48,
      pe: 7.2,
      pb: 0.89,
      roe: 16.4
    },
    priceHistory: buildCandles(42, 38.9, "2026-08-22", 11),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-nlg-202610",
    ticker: "NLG",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n \u0110\u1EA7u t\u01B0 Nam Long",
    exchange: "HOSE",
    sector: "B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    action: "MUA",
    analyst: "Ph\u1EA1m Qu\u1ED1c B\u1EA3o",
    analystRole: "Chuy\xEAn vi\xEAn Ph\xE2n t\xEDch B\u1EA5t \u0111\u1ED9ng s\u1EA3n",
    publishStatus: "PUBLISHED",
    status: "OPEN",
    createdAt: "2026-10-20",
    buyZoneMin: 38.5,
    buyZoneMax: 40,
    basePrice: 39.5,
    currentPrice: 41.2,
    targetPrice: 44.5,
    stopLossPrice: 36.8,
    peakReturnPct: 4.81,
    thesis: "Doanh s\u1ED1 b\xE1n h\xE0ng Akari City v\xE0 Southgate ghi nh\u1EADn t\xEDch c\u1EF1c, \u0111i\u1EC3m r\u01A1i b\xE0n giao t\u1EADp trung trong Q4/2026 gi\xFAp l\u1EE3i nhu\u1EADn t\u0103ng \u0111\u1ED9t bi\u1EBFn.",
    risks: "L\xE3i su\u1EA5t cho vay mua nh\xE0 \u0111i\u1EC1u ch\u1EC9nh nh\u1EB9 cu\u1ED1i n\u0103m.",
    technicals: {
      rsi14: 59.8,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 40.1,
      ma50: 38.9,
      volumeRatio: 1.21,
      pe: 17.5,
      pb: 1.48,
      roe: 9.8
    },
    priceHistory: buildCandles(39.5, 41.2, "2026-11-17", 5),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-ssi-202606",
    ticker: "SSI",
    companyName: "C\xF4ng ty C\u1ED5 ph\u1EA7n Ch\u1EE9ng kho\xE1n SSI",
    exchange: "HOSE",
    sector: "Ch\u1EE9ng kho\xE1n",
    action: "MUA",
    analyst: "Nguy\u1EC5n Minh Tu\u1EA5n",
    analystRole: "Tr\u01B0\u1EDFng ph\xF2ng Ph\xE2n t\xEDch",
    publishStatus: "PUBLISHED",
    status: "TARGET_HIT",
    createdAt: "2026-06-08",
    closedAt: "2026-07-24",
    buyZoneMin: 25,
    buyZoneMax: 26,
    basePrice: 25.5,
    currentPrice: 28.9,
    targetPrice: 28.5,
    stopLossPrice: 23.8,
    peakReturnPct: 13.33,
    thesis: "Thanh kho\u1EA3n th\u1ECB tr\u01B0\u1EDDng c\u1EA3i thi\u1EC7n m\u1EA1nh m\u1EBD tr\xEAn 22.000 t\u1EF7/phi\xEAn c\xF9ng k\u1EF3 v\u1ECDng n\xE2ng h\u1EA1ng th\u1ECB tr\u01B0\u1EDDng th\xFAc \u0111\u1EA9y d\u01B0 n\u1EE3 margin t\u0103ng k\u1EF7 l\u1EE5c.",
    risks: "Bi\u1EBFn \u0111\u1ED9ng ch\u1EC9 s\u1ED1 VN-Index \u1EA3nh h\u01B0\u1EDFng danh m\u1EE5c t\u1EF1 doanh.",
    technicals: {
      rsi14: 69.1,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 27.6,
      ma50: 26.2,
      volumeRatio: 1.72,
      pe: 16.4,
      pb: 1.92,
      roe: 13.2
    },
    priceHistory: buildCandles(25.5, 28.9, "2026-07-24", 8),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-mwg-202605",
    ticker: "MWG",
    companyName: "\u0110\u1EA7u t\u01B0 Th\u1EBF Gi\u1EDBi Di \u0110\u1ED9ng",
    exchange: "HOSE",
    sector: "B\xE1n l\u1EBB",
    action: "MUA",
    analyst: "L\xEA Ho\xE0ng Nam",
    analystRole: "Chuy\xEAn vi\xEAn Ph\xE2n t\xEDch C\xF4ng ngh\u1EC7",
    publishStatus: "PUBLISHED",
    status: "TARGET_HIT",
    createdAt: "2026-05-11",
    closedAt: "2026-06-29",
    buyZoneMin: 58,
    buyZoneMax: 60,
    basePrice: 59.2,
    currentPrice: 66.8,
    targetPrice: 66,
    stopLossPrice: 55,
    peakReturnPct: 12.84,
    thesis: "B\xE1ch H\xF3a Xanh ch\xEDnh th\u1EE9c c\xF3 l\xE3i r\xF2ng b\u1EC1n v\u1EEFng v\xE0 m\u1EDF r\u1ED9ng chu\u1ED7i hi\u1EC7u qu\u1EA3; bi\xEAn l\u1EE3i nhu\u1EADn \u0110i\u1EC7n M\xE1y Xanh ph\u1EE5c h\u1ED3i sau t\xE1i c\u1EA5u tr\xFAc.",
    risks: "C\u1EA1nh tranh gi\xE1 b\xE1n l\u1EBB tr\u1EF1c tuy\u1EBFn \u1EDF nh\xF3m ICT.",
    technicals: {
      rsi14: 65.4,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 64.5,
      ma50: 61.3,
      volumeRatio: 1.44,
      pe: 21,
      pb: 3.12,
      roe: 15.8
    },
    priceHistory: buildCandles(59.2, 66.8, "2026-06-29", 1),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-pvd-202604",
    ticker: "PVD",
    companyName: "T\u1ED5ng C\xF4ng ty Khoan v\xE0 D\u1ECBch v\u1EE5 Khoan D\u1EA7u kh\xED",
    exchange: "HOSE",
    sector: "D\u1EA7u kh\xED & N\u0103ng l\u01B0\u1EE3ng",
    action: "BAN",
    analyst: "Nguy\u1EC5n Minh Tu\u1EA5n",
    analystRole: "Tr\u01B0\u1EDFng ph\xF2ng Ph\xE2n t\xEDch",
    publishStatus: "PUBLISHED",
    status: "TARGET_HIT",
    createdAt: "2026-04-06",
    closedAt: "2026-05-18",
    buyZoneMin: 29,
    buyZoneMax: 30.2,
    basePrice: 29.8,
    currentPrice: 26.8,
    targetPrice: 27,
    stopLossPrice: 31.5,
    peakReturnPct: 10.07,
    thesis: "Khuy\u1EBFn ngh\u1ECB B\xC1N ch\u1ED1t l\u1EDDi ng\u1EAFn h\u1EA1n khi gi\xE1 d\u1EA7u Brent \u0111i\u1EC1u ch\u1EC9nh d\u01B0\u1EDBi ng\u01B0\u1EE1ng 72 USD/th\xF9ng v\xE0 \u0111\u1ECBnh gi\xE1 P/B ti\u1EBFn s\xE1t v\xF9ng \u0111\u1EC9nh 3 n\u0103m.",
    risks: "Gi\xE1 d\u1EA7u t\u0103ng b\u1EADt b\u1EA5t ng\u1EDD do c\u0103ng th\u1EB3ng \u0111\u1ECBa ch\xEDnh tr\u1ECB.",
    technicals: {
      rsi14: 38.4,
      macdSignal: "Ti\xEAu c\u1EF1c",
      ma20: 27.6,
      ma50: 28.9,
      volumeRatio: 1.18,
      pe: 18.2,
      pb: 1.08,
      roe: 6.4
    },
    priceHistory: buildCandles(29.8, 26.8, "2026-05-18", 12),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-tcb-202603",
    ticker: "TCB",
    companyName: "Ng\xE2n h\xE0ng TMCP K\u1EF9 Th\u01B0\u01A1ng Vi\u1EC7t Nam",
    exchange: "HOSE",
    sector: "Ng\xE2n h\xE0ng",
    action: "MUA",
    analyst: "Tr\u1EA7n Thu H\xE0",
    analystRole: "Chuy\xEAn vi\xEAn cao c\u1EA5p Ng\xE0nh Ng\xE2n h\xE0ng",
    publishStatus: "PUBLISHED",
    status: "TARGET_HIT",
    createdAt: "2026-03-10",
    closedAt: "2026-04-22",
    buyZoneMin: 21.8,
    buyZoneMax: 22.6,
    basePrice: 22.2,
    currentPrice: 24.8,
    targetPrice: 24.5,
    stopLossPrice: 20.8,
    peakReturnPct: 11.71,
    thesis: "Thu nh\u1EADp ngo\xE0i l\xE3i v\xE0 ph\xED b\u1EA3o l\xE3nh ph\xE1t h\xE0nh ph\u1EE5c h\u1ED3i m\u1EA1nh theo th\u1ECB tr\u01B0\u1EDDng b\u1EA5t \u0111\u1ED9ng s\u1EA3n v\xE0 tr\xE1i phi\u1EBFu.",
    risks: "T\u1EF7 tr\u1ECDng cho vay b\u1EA5t \u0111\u1ED9ng s\u1EA3n \u1EDF m\u1EE9c cao so v\u1EDBi trung b\xECnh ng\xE0nh.",
    technicals: {
      rsi14: 67.2,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 23.9,
      ma50: 22.8,
      volumeRatio: 1.52,
      pe: 7.4,
      pb: 1.12,
      roe: 16.9
    },
    priceHistory: buildCandles(22.2, 24.8, "2026-04-22", 14),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  {
    id: "rec-dgc-draft",
    ticker: "DGC",
    companyName: "T\u1EADp \u0111o\xE0n H\xF3a ch\u1EA5t \u0110\u1EE9c Giang",
    exchange: "HOSE",
    sector: "Th\xE9p & V\u1EADt li\u1EC7u",
    action: "MUA",
    analyst: "Nguy\u1EC5n Minh Tu\u1EA5n",
    analystRole: "Tr\u01B0\u1EDFng ph\xF2ng Ph\xE2n t\xEDch",
    publishStatus: "DRAFT",
    status: "OPEN",
    createdAt: "2026-11-17",
    buyZoneMin: 109,
    buyZoneMax: 112,
    basePrice: 110.5,
    currentPrice: 111.2,
    targetPrice: 124,
    stopLossPrice: 103.5,
    peakReturnPct: 0.63,
    thesis: "B\u1EA3n nh\xE1p n\u1ED9i b\u1ED9: Gi\xE1 ph\u1ED1t pho v\xE0ng ph\u1EE5c h\u1ED3i theo chu k\u1EF3 b\xE1n d\u1EABn ch\xE2u \xC1, d\u1EF1 \xE1n Nghi S\u01A1n chu\u1EA9n b\u1ECB v\u1EADn h\xE0nh th\u01B0\u01A1ng m\u1EA1i.",
    risks: "Bi\u1EBFn \u0111\u1ED9ng c\u01B0\u1EDBc v\u1EADn t\u1EA3i bi\u1EC3n qu\u1ED1c t\u1EBF.",
    technicals: {
      rsi14: 53.5,
      macdSignal: "T\xEDch c\u1EF1c",
      ma20: 110.1,
      ma50: 108.4,
      volumeRatio: 1.18,
      pe: 13.8,
      pb: 3.05,
      roe: 24.5
    },
    priceHistory: buildCandles(110.5, 111.2, "2026-11-17", 5),
    lastSyncedAt: "2026-11-17T09:15:00.000Z",
    priceSource: "VN Market Feed"
  },
  ...BATCH_2025_RECOMMENDATIONS
];
var INITIAL_ALERTS = [
  {
    id: "alert-seed-hpg",
    recommendationId: "rec-hpg-202611",
    ticker: "HPG",
    companyName: "T\u1EADp \u0111o\xE0n H\xF2a Ph\xE1t",
    action: "MUA",
    triggerType: "TARGET_HIT",
    triggerPrice: 29.1,
    thresholdPrice: 29,
    returnPct: 7.78,
    message: "[Ho\xE0ng D\u1EF1] HPG (MUA) \u0111\xE3 \u0110\u1EA0T M\u1EE4C TI\xCAU t\u1EA1i 29.10 (MT: 29.00) | L\u1EE3i nhu\u1EADn: +7.78%",
    createdAt: "2026-11-12T14:20:00.000Z",
    deliveries: [
      {
        channel: "IN_APP",
        status: "SENT",
        detail: "\u0110\xE3 ghi nh\u1EADn c\u1EA3nh b\xE1o h\u1EC7 th\u1ED1ng v\xE0 c\u1EADp nh\u1EADt tr\u1EA1ng th\xE1i \u0110\u1EA1t m\u1EE5c ti\xEAu."
      },
      {
        channel: "TELEGRAM",
        status: "RECORDED_ONLY",
        detail: "Ch\u01B0a c\u1EA5u h\xECnh Telegram Bot Token / Chat ID."
      },
      {
        channel: "EMAIL",
        status: "RECORDED_ONLY",
        detail: "Ch\u01B0a c\u1EA5u h\xECnh SMTP Email."
      }
    ]
  },
  {
    id: "alert-seed-vcb",
    recommendationId: "rec-vcb-202611",
    ticker: "VCB",
    companyName: "Ng\xE2n h\xE0ng TMCP Ngo\u1EA1i Th\u01B0\u01A1ng Vi\u1EC7t Nam",
    action: "MUA",
    triggerType: "STOP_LOSS",
    triggerPrice: 59.8,
    thresholdPrice: 60,
    returnPct: -5.08,
    message: "[Ho\xE0ng D\u1EF1] VCB (MUA) \u0111\xE3 CH\u1EA0M C\u1EAET L\u1ED6 t\u1EA1i 59.80 (C\u1EAFt l\u1ED7: 60.00) | L\u1EE3i nhu\u1EADn: -5.08%",
    createdAt: "2026-11-05T10:05:00.000Z",
    deliveries: [
      {
        channel: "IN_APP",
        status: "SENT",
        detail: "\u0110\xE3 ghi nh\u1EADn c\u1EA3nh b\xE1o k\u1EF7 lu\u1EADt c\u1EAFt l\u1ED7 t\u1EF1 \u0111\u1ED9ng."
      },
      {
        channel: "TELEGRAM",
        status: "RECORDED_ONLY",
        detail: "Ch\u01B0a c\u1EA5u h\xECnh Telegram Bot Token / Chat ID."
      },
      {
        channel: "EMAIL",
        status: "RECORDED_ONLY",
        detail: "Ch\u01B0a c\u1EA5u h\xECnh SMTP Email."
      }
    ]
  }
];
var DEFAULT_NOTIFICATION_CONFIG = {
  emailEnabled: false,
  emailRecipients: "",
  smtpHost: "smtp.gmail.com",
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: "",
  smtpPass: "",
  fromEmail: "alerts@hoangdu-khuyennghi.vn",
  telegramEnabled: false,
  telegramBotToken: "",
  telegramChatId: "",
  notifyOnTargetHit: true,
  notifyOnStopLoss: true,
  notifyOnBuyZone: false
};

// server/store.ts
var DATA_DIR = path.resolve(process.cwd(), "data");
var STORE_PATH = path.join(DATA_DIR, "vbse-store.json");
function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}
function loadStore() {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    const initial = {
      recommendations: INITIAL_RECOMMENDATIONS,
      alerts: INITIAL_ALERTS,
      notificationConfig: DEFAULT_NOTIFICATION_CONFIG,
      adminPasscode: "hoangdu2026"
    };
    saveStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return {
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : INITIAL_RECOMMENDATIONS,
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : INITIAL_ALERTS,
      notificationConfig: {
        ...DEFAULT_NOTIFICATION_CONFIG,
        ...parsed.notificationConfig ?? {}
      },
      adminPasscode: typeof parsed.adminPasscode === "string" && parsed.adminPasscode.trim() ? parsed.adminPasscode : "hoangdu2026"
    };
  } catch {
    const fallback = {
      recommendations: INITIAL_RECOMMENDATIONS,
      alerts: INITIAL_ALERTS,
      notificationConfig: DEFAULT_NOTIFICATION_CONFIG,
      adminPasscode: "hoangdu2026"
    };
    saveStore(fallback);
    return fallback;
  }
}
function saveStore(data) {
  ensureDataDir();
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), "utf-8");
}

// server/insightsSeed.ts
var INITIAL_MARKET_INSIGHTS = [
  {
    id: "insight-closing-20261117",
    type: "CLOSING_BELL",
    title: "Closing Bell 17/11: D\xF2ng ti\u1EC1n xoay tr\u1EE5c v\u1EC1 Ng\xE2n h\xE0ng & C\xF4ng ngh\u1EC7, gi\u1EEF nh\u1ECBp tr\xEAn 1.265 \u0111i\u1EC3m",
    summary: "VN-Index h\u1ED3i ph\u1EE5c thuy\u1EBFt ph\u1EE5c cu\u1ED1i phi\xEAn nh\u1EDD l\u1EF1c c\u1EA7u ch\u1EE7 \u0111\u1ED9ng t\u1EA1i nh\xF3m Ng\xE2n h\xE0ng (OCB, MBB) v\xE0 C\xF4ng ngh\u1EC7 (FPT), trong khi HPG ti\u1EBFp t\u1EE5c c\u1EE7ng c\u1ED1 m\u1EB7t b\u1EB1ng gi\xE1 sau khi ho\xE0n t\u1EA5t m\u1EE5c ti\xEAu ng\u1EAFn h\u1EA1n.",
    publishStatus: "PUBLISHED",
    sessionDate: "2026-11-17",
    scheduledWindow: "15:15\u201317:00",
    dataCutoffTime: "15:00 \xB7 17/11/2026",
    dataSessionTag: "CUOI_PHIEN",
    dataSource: "HSX / HNX / FiinTrade",
    author: "Ho\xE0ng D\u1EF1",
    authorRole: "Gi\xE1m \u0111\u1ED1c T\u01B0 v\u1EA5n \u0110\u1EA7u t\u01B0",
    createdAt: "2026-11-17T08:20:00.000Z",
    indexSnapshot: {
      vnIndex: 1268.45,
      vnIndexChange: 9.82,
      vnIndexChangePct: 0.78,
      vn30: 1334.1,
      vn30Change: 11.4,
      vn30ChangePct: 0.86,
      totalLiquidityBillionVnd: 18450,
      advancersCount: 238,
      declinersCount: 162,
      unchangedCount: 64,
      foreignNetBillionVnd: -145,
      supportZones: "1.250 \u2013 1.255",
      resistanceZones: "1.280 \u2013 1.288"
    },
    macroGlobalVietnam: "L\u1EE3i su\u1EA5t tr\xE1i phi\u1EBFu Ch\xEDnh ph\u1EE7 M\u1EF9 k\u1EF3 h\u1EA1n 10 n\u0103m \u0111i ngang quanh 4.28% gi\xFAp \xE1p l\u1EF1c t\u1EF7 gi\xE1 USD/VND h\u1EA1 nhi\u1EC7t nh\u1EB9. Trong n\u01B0\u1EDBc, t\xEDn d\u1EE5ng h\u1EC7 th\u1ED1ng t\xEDnh \u0111\u1EBFn trung tu\u1EA7n th\xE1ng 11 ti\u1EBFp t\u1EE5c c\u1EA3i thi\u1EC7n \u1EDF nh\xF3m ng\xE2n h\xE0ng b\xE1n l\u1EBB v\xE0 doanh nghi\u1EC7p v\u1EEBa.",
    vnIndexVn30Analysis: "VN-Index \u0111\xF3ng c\u1EEDa \u1EDF m\u1EE9c 1.268,45 \u0111i\u1EC3m (+9,82 \u0111i\u1EC3m), l\u1EA5y l\u1EA1i ho\xE0n to\xE0n \u0111\u01B0\u1EDDng MA20 ng\xE0y. VN30 t\u0103ng +0,86% nh\u1EDD s\u1EE9c k\xE9o t\u1EEB nh\xF3m c\u1ED5 phi\u1EBFu ng\xE2n h\xE0ng v\xE0 b\xE1n l\u1EBB, x\xE1c nh\u1EADn xu h\u01B0\u1EDBng ng\u1EAFn h\u1EA1n chuy\u1EC3n sang c\xE2n b\u1EB1ng t\xEDch c\u1EF1c.",
    liquidityBreadthAnalysis: "Gi\xE1 tr\u1ECB kh\u1EDBp l\u1EC7nh tr\xEAn HSX \u0111\u1EA1t 18.450 t\u1EF7 \u0111\u1ED3ng, t\u0103ng 12% so v\u1EDBi b\xECnh qu\xE2n 5 phi\xEAn g\u1EA7n nh\u1EA5t. \u0110\u1ED9 r\u1ED9ng th\u1ECB tr\u01B0\u1EDDng nghi\xEAng v\u1EC1 phe mua v\u1EDBi 238 m\xE3 t\u0103ng so v\u1EDBi 162 m\xE3 gi\u1EA3m, d\xF2ng ti\u1EC1n lan t\u1ECFa t\u1ED1t h\u01A1n trong phi\xEAn chi\u1EC1u.",
    sectorFlowForeignAnalysis: "D\xF2ng ti\u1EC1n t\u1EADp trung r\xF5 r\u1EC7t v\xE0o Ng\xE2n h\xE0ng (+1,4% to\xE0n ng\xE0nh), C\xF4ng ngh\u1EC7 (+1,1%) v\xE0 Th\xE9p gi\u1EEF nh\u1ECBp \u1ED5n \u0111\u1ECBnh. Kh\u1ED1i ngo\u1EA1i b\xE1n r\xF2ng nh\u1EB9 -145 t\u1EF7 \u0111\u1ED3ng, thu h\u1EB9p \u0111\xE1ng k\u1EC3 so v\u1EDBi chu\u1ED7i b\xE1n r\xF2ng \u0111\u1EA7u tu\u1EA7n.",
    supportResistanceNote: "V\xF9ng h\u1ED7 tr\u1EE3 g\u1EA7n 1.250\u20131.255 \u0111i\u1EC3m ti\u1EBFp t\u1EE5c \u0111\xF3ng vai tr\xF2 b\u1EC7 \u0111\u1EE1 tin c\u1EADy. V\xF9ng kh\xE1ng c\u1EF1 ng\u1EAFn h\u1EA1n 1.280\u20131.288 \u0111i\u1EC3m l\xE0 khu v\u1EF1c c\u1EA7n thanh kho\u1EA3n x\xE1c nh\u1EADn tr\xEAn 20.000 t\u1EF7 \u0111\u1ED3ng \u0111\u1EC3 b\u1EE9t ph\xE1.",
    positiveScenario: {
      title: "K\u1ECBch b\u1EA3n t\xEDch c\u1EF1c: B\u1EE9t ph\xE1 v\xF9ng 1.275",
      triggerCondition: "VN-Index m\u1EDF r\u1ED9ng \u0111\xE0 t\u0103ng v\u01B0\u1EE3t 1.275 \u0111i\u1EC3m k\xE8m thanh kho\u1EA3n kh\u1EDBp l\u1EC7nh > 20.000 t\u1EF7 VND",
      targetZone: "1.288 \u2013 1.295 \u0111i\u1EC3m",
      actionPlan: "N\xE2ng t\u1EF7 tr\u1ECDng c\xE1c c\u1ED5 phi\u1EBFu \u0111ang gi\u1EEF n\u1EC1n gi\xE1 kh\u1ECFe trong danh m\u1EE5c nh\u01B0 OCB v\xE0 FPT."
    },
    negativeScenario: {
      title: "K\u1ECBch b\u1EA3n ti\xEAu c\u1EF1c: R\u0169 b\u1ECF ki\u1EC3m \u0111\u1ECBnh 1.250",
      triggerCondition: "\xC1p l\u1EF1c ch\u1ED1t l\u1EDDi xu\u1EA5t hi\u1EC7n t\u1EA1i v\xF9ng 1.275 khi\u1EBFn ch\u1EC9 s\u1ED1 \u0111\xF3ng c\u1EEDa d\u01B0\u1EDBi 1.258 \u0111i\u1EC3m",
      targetZone: "1.245 \u2013 1.250 \u0111i\u1EC3m",
      actionPlan: "H\u1EA1 b\u1EDBt margin ng\u1EAFn h\u1EA1n, \u01B0u ti\xEAn gi\u1EEF t\u1EF7 tr\u1ECDng ti\u1EC1n m\u1EB7t t\u1ED1i thi\u1EC3u 30% ch\u1EDD c\xE2n b\u1EB1ng."
    },
    tradingStrategy: "Duy tr\xEC t\u1EF7 tr\u1ECDng c\u1ED5 phi\u1EBFu m\u1EE5c ti\xEAu 65\u201370%. Kh\xF4ng mua \u0111u\u1ED5i khi ch\u1EC9 s\u1ED1 ti\u1EBFn s\xE1t 1.280 \u0111i\u1EC3m; \u01B0u ti\xEAn gi\u1EA3i ng\xE2n t\u1EEBng ph\u1EA7n \u1EDF c\xE1c nh\u1ECBp rung l\u1EAFc t\u1EA1i c\u1ED5 phi\u1EBFu c\xF3 \u0111i\u1EC3m mua t\u1ED1i \u01B0u v\xE0 t\u1EF7 l\u1EC7 R\u1EE7i ro/L\u1EE3i nhu\u1EADn t\u1ED1t.",
    recommendationReviewNote: "OCB v\u1EADn \u0111\u1ED9ng s\xE1t v\xF9ng mua t\u1ED1i \u01B0u 10.20\u201310.60 v\u1EDBi n\u1EC1n t\xEDch l\u0169y ch\u1EB7t; HPG \u0111\xE3 \u0111\u1EA1t gi\xE1 m\u1EE5c ti\xEAu 29.00 v\xE0 duy tr\xEC s\u1EE9c m\u1EA1nh; FPT h\u1ED3i ph\u1EE5c t\u1EEB v\xF9ng h\u1ED7 tr\u1EE3 95.00.",
    upcomingEvents: "",
    weeklyPerformanceNote: "",
    linkedRecommendationIds: ["rec-ocb-202611", "rec-hpg-202611", "rec-fpt-202611"],
    scenarioVerification: {
      status: "UNVERIFIED"
    }
  },
  {
    id: "insight-weekly-20261115",
    type: "WEEKLY_OUTLOOK",
    title: "Weekly Outlook Tu\u1EA7n 46: T\xE1i t\xEDch l\u0169y quanh 1.250\u20131.280, ch\u1ECDn l\u1ECDc c\u1ED5 phi\u1EBFu qu\xFD 4",
    summary: "T\u1ED5ng k\u1EBFt tu\u1EA7n giao d\u1ECBch v\u1EDBi nh\u1ECBp ki\u1EC3m \u0111\u1ECBnh th\xE0nh c\xF4ng v\xF9ng h\u1ED7 tr\u1EE3 1.250 \u0111i\u1EC3m v\xE0 \u0111\u1ECBnh h\u01B0\u1EDBng ph\xE2n b\u1ED5 v\u1ED1n v\xE0o nh\xF3m Ng\xE2n h\xE0ng, Th\xE9p \u0111\u1EA7u t\u01B0 c\xF4ng v\xE0 B\u1EA5t \u0111\u1ED9ng s\u1EA3n khu d\xE2n c\u01B0.",
    publishStatus: "PUBLISHED",
    sessionDate: "2026-11-15",
    scheduledWindow: "Cu\u1ED1i tu\u1EA7n",
    dataCutoffTime: "15:00 \xB7 15/11/2026 (Ch\u1ED1t tu\u1EA7n)",
    dataSessionTag: "CUOI_TUAN",
    dataSource: "HSX / HNX / Th\u1ED1ng k\xEA Ho\xE0ng D\u1EF1",
    author: "Ho\xE0ng D\u1EF1",
    authorRole: "Gi\xE1m \u0111\u1ED1c T\u01B0 v\u1EA5n \u0110\u1EA7u t\u01B0",
    createdAt: "2026-11-15T09:00:00.000Z",
    indexSnapshot: {
      vnIndex: 1258.63,
      vnIndexChange: 14.2,
      vnIndexChangePct: 1.14,
      vn30: 1322.7,
      vn30Change: 16.1,
      vn30ChangePct: 1.23,
      totalLiquidityBillionVnd: 17120,
      advancersCount: 256,
      declinersCount: 148,
      unchangedCount: 58,
      foreignNetBillionVnd: -480,
      supportZones: "1.245 \u2013 1.255",
      resistanceZones: "1.280 \u2013 1.295"
    },
    macroGlobalVietnam: "L\u1EA1m ph\xE1t M\u1EF9 (CPI) kh\u1EDBp d\u1EF1 b\xE1o th\u1ECB tr\u01B0\u1EDDng gi\xFAp k\u1EF3 v\u1ECDng l\xE3i su\u1EA5t \u1ED5n \u0111\u1ECBnh h\u01A1n. T\u1EA1i Vi\u1EC7t Nam, gi\u1EA3i ng\xE2n v\u1ED1n \u0111\u1EA7u t\u01B0 c\xF4ng t\u0103ng t\u1ED1c trong hai th\xE1ng cu\u1ED1i n\u0103m ti\u1EBFp t\u1EE5c h\u1ED7 tr\u1EE3 nh\xF3m v\u1EADt li\u1EC7u x\xE2y d\u1EF1ng v\xE0 ng\xE2n h\xE0ng th\u01B0\u01A1ng m\u1EA1i.",
    vnIndexVn30Analysis: "Khung tu\u1EA7n ghi nh\u1EADn n\u1EBFn r\xFAt ch\xE2n t\xEDch c\u1EF1c t\u1EA1i MA20 tu\u1EA7n, VN-Index t\u0103ng +1,14% v\xE0 VN30 d\u1EABn d\u1EAFt v\u1EDBi m\u1EE9c t\u0103ng +1,23%. C\u1EA5u tr\xFAc \u0111\xE1y sau cao h\u01A1n \u0111\xE1y tr\u01B0\u1EDBc v\u1EABn \u0111\u01B0\u1EE3c b\u1EA3o to\xE0n.",
    liquidityBreadthAnalysis: "Thanh kho\u1EA3n b\xECnh qu\xE2n tu\u1EA7n \u0111\u1EA1t 17.120 t\u1EF7 \u0111\u1ED3ng/phi\xEAn, c\u1EA3i thi\u1EC7n d\u1EA7n v\u1EC1 cu\u1ED1i tu\u1EA7n cho th\u1EA5y l\u1EF1c b\xE1n gi\xE1 th\u1EA5p \u0111\xE3 suy y\u1EBFu r\xF5 r\u1EC7t.",
    sectorFlowForeignAnalysis: "D\xF2ng ti\u1EC1n theo tu\u1EA7n ghi nh\u1EADn s\u1EF1 lu\xE2n chuy\u1EC3n l\xE0nh m\u1EA1nh gi\u1EEFa Ng\xE2n h\xE0ng, Th\xE9p v\xE0 B\u1EA5t \u0111\u1ED9ng s\u1EA3n c\xF3 d\u1EF1 \xE1n m\u1EDF b\xE1n th\u1EF1c t\u1EBF. Kh\u1ED1i ngo\u1EA1i v\u1EABn b\xE1n r\xF2ng 480 t\u1EF7 c\u1EA3 tu\u1EA7n nh\u01B0ng c\u01B0\u1EDDng \u0111\u1ED9 gi\u1EA3m 40% so v\u1EDBi tu\u1EA7n tr\u01B0\u1EDBc.",
    supportResistanceNote: "H\u1ED7 tr\u1EE3 chi\u1EBFn l\u01B0\u1EE3c tu\u1EA7n t\u1EA1i 1.245\u20131.255 \u0111i\u1EC3m; v\xF9ng kh\xE1ng c\u1EF1 quan tr\u1ECDng 1.280\u20131.295 \u0111i\u1EC3m.",
    positiveScenario: {
      title: "K\u1ECBch b\u1EA3n t\xEDch c\u1EF1c: M\u1EDF r\u1ED9ng s\xF3ng h\u1ED3i v\u1EC1 1.290",
      triggerCondition: "VN-Index gi\u1EEF v\u1EEFng tr\xEAn 1.260 v\xE0 d\xF2ng ti\u1EC1n ng\xE2n h\xE0ng \u2013 c\xF4ng ngh\u1EC7 lan t\u1ECFa \u0111\u1ED3ng thu\u1EADn",
      targetZone: "1.285 \u2013 1.295 \u0111i\u1EC3m",
      actionPlan: "Duy tr\xEC n\u1EAFm gi\u1EEF c\u1ED5 phi\u1EBFu d\u1EABn d\u1EAFt v\xE0 n\xE2ng m\u1EE9c ch\u1EB7n l\xE3i theo xu h\u01B0\u1EDBng."
    },
    negativeScenario: {
      title: "K\u1ECBch b\u1EA3n ti\xEAu c\u1EF1c: \u0110i\u1EC1u ch\u1EC9nh v\u1EC1 bi\xEAn d\u01B0\u1EDBi h\u1ED9p gi\xE1",
      triggerCondition: "Kh\u1ED1i ngo\u1EA1i b\xE1n r\xF2ng \u0111\u1ED9t bi\u1EBFn > 800 t\u1EF7/phi\xEAn khi\u1EBFn VN-Index th\u1EE7ng 1.245",
      targetZone: "1.225 \u2013 1.235 \u0111i\u1EC3m",
      actionPlan: "Thu g\u1ECDn danh m\u1EE5c v\u1EC1 d\u01B0\u1EDBi 40% c\u1ED5 phi\u1EBFu, tuy\u1EC7t \u0111\u1ED1i tu\xE2n th\u1EE7 gi\xE1 c\u1EAFt l\u1ED7."
    },
    tradingStrategy: "Chi\u1EBFn l\u01B0\u1EE3c tr\u1ECDng t\xE2m tu\u1EA7n m\u1EDBi l\xE0 giao d\u1ECBch theo bi\xEAn \u0111\u1ED9 ch\u1ECDn l\u1ECDc: gi\u1EA3i ng\xE2n c\xF3 k\u1EF7 lu\u1EADt \u1EDF v\xF9ng h\u1ED7 tr\u1EE3 k\u1EF9 thu\u1EADt, tr\xE1nh ph\xE2n b\u1ED5 d\xE0n tr\u1EA3i qu\xE1 5 m\xE3 trong danh m\u1EE5c.",
    recommendationReviewNote: "C\xE1c khuy\u1EBFn ngh\u1ECB HPG v\xE0 MBB ho\xE0n th\xE0nh m\u1EE5c ti\xEAu ch\u1ED1t l\u1EDDi; NLG gi\u1EEF nh\u1ECBp t\u0103ng \u1ED5n \u0111\u1ECBnh +4,3%; VCB \u0111\xE3 th\u1EF1c thi c\u1EAFt l\u1ED7 \u0111\xFAng k\u1EF7 lu\u1EADt \u0111\u1EC3 b\u1EA3o to\xE0n v\u1ED1n.",
    upcomingEvents: "Th\u1EE9 4: \u0110\xE1o h\u1EA1n h\u1EE3p \u0111\u1ED3ng t\u01B0\u01A1ng lai VN30 th\xE1ng 11. Th\u1EE9 5: C\xF4ng b\u1ED1 s\u1ED1 li\u1EC7u PMI s\u1EA3n xu\u1EA5t v\xE0 c\u1EADp nh\u1EADt ti\u1EBFn \u0111\u1ED9 gi\u1EA3i ng\xE2n \u0111\u1EA7u t\u01B0 c\xF4ng.",
    weeklyPerformanceNote: "Hi\u1EC7u su\u1EA5t h\u1EC7 th\u1ED1ng ti\u1EBFp t\u1EE5c duy tr\xEC k\u1EF7 lu\u1EADt ch\u1ED1t l\u1EDDi/c\u1EAFt l\u1ED7 r\xF5 r\xE0ng, t\u1EF7 l\u1EC7 th\xE0nh c\xF4ng gi\u1EEF \u1EDF m\u1EE9c cao nh\u1EDD lo\u1EA1i b\u1ECF s\u1EDBm c\xE1c v\u1ECB th\u1EBF vi ph\u1EA1m ng\u01B0\u1EE1ng h\u1ED7 tr\u1EE3.",
    linkedRecommendationIds: ["rec-hpg-202611", "rec-nlg-202610", "rec-ocb-202611"],
    scenarioVerification: {
      status: "POSITIVE_HIT",
      actualCloseIndex: 1268.45,
      actualIndexChangePct: 0.78,
      actualSummary: "Phi\xEAn \u0111\u1EA7u tu\u1EA7n 17/11 VN-Index gi\u1EEF v\u1EEFng tr\xEAn 1.260 v\xE0 b\u1EE9t l\xEAn 1.268,45 \u0111i\u1EC3m v\u1EDBi s\u1EF1 \u0111\u1ED3ng thu\u1EADn c\u1EE7a nh\xF3m Ng\xE2n h\xE0ng \u2013 C\xF4ng ngh\u1EC7.",
      verifiedAt: "2026-11-17T08:30:00.000Z"
    }
  },
  {
    id: "insight-morning-20261117",
    type: "MORNING_BRIEF",
    title: "Morning Brief 17/11: Ch\u1EE9ng kho\xE1n M\u1EF9 \u1ED5n \u0111\u1ECBnh, VN-Index ch\u1EDD l\u1EF1c c\u1EA7u v\xF9ng 1.258",
    summary: "Th\u1ECB tr\u01B0\u1EDDng qu\u1ED1c t\u1EBF di\u1EC5n bi\u1EBFn c\xE2n b\u1EB1ng, gi\xE1 d\u1EA7u Brent gi\u1EEF d\u01B0\u1EDBi 73 USD/th\xF9ng h\u1ED7 tr\u1EE3 t\xE2m l\xFD \u0111\u1EA7u phi\xEAn. Theo d\xF5i kh\u1EA3 n\u0103ng h\u1EA5p th\u1EE5 cung t\u1EA1i v\xF9ng 1.260\u20131.265.",
    publishStatus: "PUBLISHED",
    sessionDate: "2026-11-17",
    scheduledWindow: "07:30\u201308:45",
    dataCutoffTime: "08:15 \xB7 17/11/2026",
    dataSessionTag: "TRUOC_PHIEN",
    dataSource: "Bloomberg / TradingView / VNDirect",
    author: "Ho\xE0ng D\u1EF1",
    authorRole: "Gi\xE1m \u0111\u1ED1c T\u01B0 v\u1EA5n \u0110\u1EA7u t\u01B0",
    createdAt: "2026-11-17T01:15:00.000Z",
    indexSnapshot: {
      vnIndex: 1258.63,
      vnIndexChange: 4.12,
      vnIndexChangePct: 0.33,
      vn30: 1322.7,
      vn30Change: 5.05,
      vn30ChangePct: 0.38,
      supportZones: "1.248 \u2013 1.255",
      resistanceZones: "1.272 \u2013 1.280"
    },
    macroGlobalVietnam: "S&P 500 t\u0103ng nh\u1EB9 +0,35%, ch\u1EC9 s\u1ED1 DXY h\u1EA1 v\u1EC1 105.6 \u0111i\u1EC3m, l\u1EE3i su\u1EA5t TPCP M\u1EF9 10Y \u1EDF m\u1EE9c 4.28%. Gi\xE1 v\xE0ng th\u1EBF gi\u1EDBi \u1ED5n \u0111\u1ECBnh quanh 2.585 USD/oz, d\u1EA7u Brent giao d\u1ECBch 72.1 USD/th\xF9ng.",
    vnIndexVn30Analysis: "Tr\u1EA1ng th\xE1i m\u1EDF c\u1EEDa d\u1EF1 ki\u1EBFn ki\u1EC3m \u0111\u1ECBnh quanh tham chi\u1EBFu 1.258 \u0111i\u1EC3m. VN30 \u0111ang t\xEDch l\u0169y h\u1EB9p v\u1EDBi k\u1EF3 v\u1ECDng nh\xF3m Ng\xE2n h\xE0ng t\u1EA7m trung gi\u1EEF nh\u1ECBp cho th\u1ECB tr\u01B0\u1EDDng chung.",
    liquidityBreadthAnalysis: "",
    sectorFlowForeignAnalysis: "",
    supportResistanceNote: "H\u1ED7 tr\u1EE3 trong ng\xE0y: 1.248\u20131.255 \u0111i\u1EC3m. Kh\xE1ng c\u1EF1 g\u1EA7n: 1.272\u20131.280 \u0111i\u1EC3m.",
    positiveScenario: {
      title: "K\u1ECBch b\u1EA3n t\xEDch c\u1EF1c: H\u1EA5p th\u1EE5 cung v\xE0 v\u01B0\u1EE3t 1.265",
      triggerCondition: "L\u1EF1c c\u1EA7u \u0111\u1EA7u phi\xEAn s\xE1ng n\xE2ng thanh kho\u1EA3n cao h\u01A1n c\xF9ng th\u1EDDi \u0111i\u1EC3m phi\xEAn tr\u01B0\u1EDBc > 15%",
      targetZone: "1.272 \u2013 1.278 \u0111i\u1EC3m",
      actionPlan: "Canh gi\u1EA3i ng\xE2n t\u1EEBng ph\u1EA7n v\xE0o c\xE1c m\xE3 trong v\xF9ng mua nh\u01B0 OCB, FPT."
    },
    negativeScenario: {
      title: "K\u1ECBch b\u1EA3n ti\xEAu c\u1EF1c: L\xF9i v\u1EC1 ki\u1EC3m \u0111\u1ECBnh 1.250",
      triggerCondition: "Cung gi\xE1 th\u1EA5p gia t\u0103ng t\u1EEB nh\xF3m b\u1EA5t \u0111\u1ED9ng s\u1EA3n v\xE0 ch\u1EE9ng kho\xE1n sau 10:00",
      targetZone: "1.248 \u2013 1.252 \u0111i\u1EC3m",
      actionPlan: "Quan s\xE1t ph\u1EA3n \u1EE9ng t\u1EA1i 1.250 \u0111i\u1EC3m, ch\u01B0a v\u1ED9i m\u1EDF v\u1ECB th\u1EBF m\u1EDBi n\u1EBFu thanh kho\u1EA3n y\u1EBFu."
    },
    tradingStrategy: "\u01AFu ti\xEAn quan s\xE1t 30 ph\xFAt \u0111\u1EA7u phi\xEAn \u0111\u1EC3 \u0111\xE1nh gi\xE1 \u0111\u1ED9 r\u1ED9ng d\xF2ng ti\u1EC1n. Ch\u1EC9 m\u1EDF v\u1ECB th\u1EBF m\u1EDBi t\u1EA1i v\xF9ng gi\xE1 khuy\u1EBFn ngh\u1ECB v\xE0 tu\xE2n th\u1EE7 gi\u1EDBi h\u1EA1n r\u1EE7i ro d\u01B0\u1EDBi 6% m\u1ED7i l\u1EC7nh.",
    recommendationReviewNote: "",
    upcomingEvents: "20:30 t\u1ED1i nay (gi\u1EDD VN): C\xF4ng b\u1ED1 d\u1EEF li\u1EC7u nh\xE0 \u1EDF m\u1EDBi t\u1EA1i M\u1EF9 v\xE0 ph\xE1t bi\u1EC3u c\u1EE7a th\xE0nh vi\xEAn Fed.",
    weeklyPerformanceNote: "",
    linkedRecommendationIds: ["rec-ocb-202611", "rec-fpt-202611"],
    scenarioVerification: {
      status: "POSITIVE_HIT",
      actualCloseIndex: 1268.45,
      actualIndexChangePct: 0.78,
      actualSummary: "K\u1EBFt phi\xEAn 17/11 VN-Index \u0111\u1EA1t 1.268,45 \u0111i\u1EC3m v\u1EDBi thanh kho\u1EA3n c\u1EA3i thi\u1EC7n +12% v\xE0 nh\xF3m Ng\xE2n h\xE0ng gi\u1EEF nh\u1ECBp t\xEDch c\u1EF1c.",
      verifiedAt: "2026-11-17T08:25:00.000Z"
    }
  },
  {
    id: "insight-midday-20261117",
    type: "MIDDAY_PULSE",
    title: "Midday Pulse 17/11: Phi\xEAn s\xE1ng gi\u1EB1ng co nh\u1EB9, Ng\xE2n h\xE0ng gi\u1EEF s\u1EAFc xanh n\xE2ng \u0111\u1EE1 ch\u1EC9 s\u1ED1",
    summary: "K\u1EBFt th\xFAc phi\xEAn s\xE1ng (s\u1ED1 li\u1EC7u t\u1EA1m t\xEDnh), VN-Index t\u0103ng nh\u1EB9 nh\u1EDD l\u1EF1c \u0111\u1EE1 t\u1EA1i c\u1ED5 phi\u1EBFu ng\xE2n h\xE0ng t\u1EA7m trung trong khi thanh kho\u1EA3n duy tr\xEC \u1EDF m\u1EE9c trung b\xECnh kh\xE1.",
    publishStatus: "PUBLISHED",
    sessionDate: "2026-11-17",
    scheduledWindow: "11:30\u201312:30",
    dataCutoffTime: "11:30 \xB7 17/11/2026 (T\u1EA1m ch\u1ED1t phi\xEAn s\xE1ng)",
    dataSessionTag: "TRONG_PHIEN",
    dataSource: "HSX Intraday / FiinTrade",
    author: "Ho\xE0ng D\u1EF1",
    authorRole: "Gi\xE1m \u0111\u1ED1c T\u01B0 v\u1EA5n \u0110\u1EA7u t\u01B0",
    createdAt: "2026-11-17T04:45:00.000Z",
    indexSnapshot: {
      vnIndex: 1262.18,
      vnIndexChange: 3.55,
      vnIndexChangePct: 0.28,
      vn30: 1326.85,
      vn30Change: 4.15,
      vn30ChangePct: 0.31,
      totalLiquidityBillionVnd: 8420,
      advancersCount: 204,
      declinersCount: 171,
      unchangedCount: 72,
      foreignNetBillionVnd: -62,
      supportZones: "1.254 \u2013 1.258",
      resistanceZones: "1.270 \u2013 1.275"
    },
    macroGlobalVietnam: "",
    vnIndexVn30Analysis: "T\u1EA1m d\u1EEBng phi\xEAn s\xE1ng t\u1EA1i 1.262,18 \u0111i\u1EC3m (+3,55 \u0111i\u1EC3m). VN30 gi\u1EEF s\u1EAFc xanh nh\u1EB9 v\u1EDBi \u0111\u1ED9 ph\xE2n h\xF3a r\xF5 r\u1EC7t gi\u1EEFa nh\xF3m Ng\xE2n h\xE0ng v\xE0 nh\xF3m B\u1EA5t \u0111\u1ED9ng s\u1EA3n.",
    liquidityBreadthAnalysis: "Thanh kho\u1EA3n kh\u1EDBp l\u1EC7nh phi\xEAn s\xE1ng \u0111\u1EA1t 8.420 t\u1EF7 \u0111\u1ED3ng (ch\u1EC9 mang t\xEDnh t\u1EA1m t\xEDnh n\u1EEDa phi\xEAn), s\u1ED1 m\xE3 t\u0103ng chi\u1EBFm \u01B0u th\u1EBF nh\u1EB9 204/171.",
    sectorFlowForeignAnalysis: "Nh\xF3m Ng\xE2n h\xE0ng h\xFAt ti\u1EC1n t\u1ED1t nh\u1EA5t bu\u1ED5i s\xE1ng; C\xF4ng ngh\u1EC7 giao d\u1ECBch \u1ED5n \u0111\u1ECBnh quanh tham chi\u1EBFu. Kh\u1ED1i ngo\u1EA1i b\xE1n r\xF2ng nh\u1EB9 62 t\u1EF7 \u0111\u1ED3ng.",
    supportResistanceNote: "Phi\xEAn chi\u1EC1u c\u1EA7n gi\u1EEF v\u1EEFng 1.258 \u0111i\u1EC3m \u0111\u1EC3 duy tr\xEC \u0111\xE0 ti\u1EBFn l\xEAn v\xF9ng kh\xE1ng c\u1EF1 1.270\u20131.275.",
    positiveScenario: {
      title: "K\u1ECBch b\u1EA3n phi\xEAn chi\u1EC1u: T\u0103ng t\u1ED1c khi d\xF2ng ti\u1EC1n v\xE0o th\xEAm",
      triggerCondition: "Thanh kho\u1EA3n phi\xEAn chi\u1EC1u v\u01B0\u1EE3t 10.000 t\u1EF7 \u0111\u1ED3ng v\xE0 nh\xF3m t\xE0i ch\xEDnh lan t\u1ECFa",
      targetZone: "1.268 \u2013 1.275 \u0111i\u1EC3m",
      actionPlan: "N\u1EAFm gi\u1EEF v\u1ECB th\u1EBF s\u1EB5n c\xF3, theo d\xF5i \u0111i\u1EC3m b\u1EE9t ph\xE1 c\u1EE7a OCB."
    },
    negativeScenario: {
      title: "K\u1ECBch b\u1EA3n phi\xEAn chi\u1EC1u: Suy y\u1EBFu v\u1EC1 tham chi\u1EBFu",
      triggerCondition: "L\u1EF1c c\u1EA7u suy gi\u1EA3m \u0111\u1EA7u gi\u1EDD chi\u1EC1u, \xE1p l\u1EF1c b\xE1n gia t\u0103ng sau 14:00",
      targetZone: "1.254 \u2013 1.258 \u0111i\u1EC3m",
      actionPlan: "Kh\xF4ng gia t\u0103ng t\u1EF7 tr\u1ECDng trong phi\xEAn chi\u1EC1u n\u1EBFu \u0111\u1ED9 r\u1ED9ng \u0111\u1EA3o chi\u1EC1u."
    },
    tradingStrategy: "Gi\u1EEF k\u1EF7 lu\u1EADt v\u1ECB th\u1EBF \u0111\xE3 m\u1EDF, ch\u1EDD x\xE1c nh\u1EADn \u0111\xF3ng c\u1EEDa phi\xEAn chi\u1EC1u tr\u01B0\u1EDBc khi n\xE2ng t\u1EF7 tr\u1ECDng m\u1EDBi.",
    recommendationReviewNote: "OCB t\u0103ng nh\u1EB9 +0,7% l\xEAn 10.55; FPT giao d\u1ECBch h\u1EB9p quanh 95.20 v\u1EDBi thanh kho\u1EA3n ti\u1EBFt gi\u1EA3m.",
    upcomingEvents: "",
    weeklyPerformanceNote: "",
    linkedRecommendationIds: ["rec-ocb-202611", "rec-fpt-202611"],
    scenarioVerification: {
      status: "UNVERIFIED"
    }
  }
];

// server/marketData.ts
async function fetchYahooQuote(ticker) {
  const symbol = `${ticker.toUpperCase()}.VN`;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=1d&range=5d`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(3e3),
    headers: {
      "User-Agent": "Mozilla/5.0"
    }
  });
  if (!res.ok) return null;
  const data = await res.json();
  const rawPrice = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
  if (typeof rawPrice !== "number" || !Number.isFinite(rawPrice) || rawPrice <= 0) {
    return null;
  }
  const normalized = rawPrice > 1e3 ? round2(rawPrice / 1e3) : round2(rawPrice);
  return {
    ticker: ticker.toUpperCase(),
    price: normalized,
    source: "Yahoo Finance (HOSE/HNX)",
    live: true
  };
}
function generateMarketTick(rec) {
  const driftPct = (Math.random() - 0.46) * 0.026;
  const nextPrice = Math.max(0.5, round2(rec.currentPrice * (1 + driftPct)));
  return {
    ticker: rec.ticker,
    price: nextPrice,
    source: "VN Market Feed (Simulated Fallback)",
    live: false
  };
}
async function fetchStockQuote(rec) {
  try {
    const liveQuote = await fetchYahooQuote(rec.ticker);
    if (liveQuote) return liveQuote;
  } catch {
  }
  return generateMarketTick(rec);
}

// server/notifications.ts
import nodemailer from "nodemailer";
function formatTriggerLabel(triggerType) {
  switch (triggerType) {
    case "TARGET_HIT":
      return "CH\u1ED0T L\u1EDCI";
    case "STOP_LOSS":
      return "C\u1EAET L\u1ED6";
    case "BUY_ZONE":
      return "V\xC0O V\xD9NG MUA";
    case "TEST":
      return "KI\u1EC2M TRA K\u1EBET N\u1ED0I";
  }
}
function buildAlertMessage(rec, triggerType, triggerPrice, thresholdPrice) {
  const ret = calculateReturnPct(rec.action, rec.basePrice, triggerPrice);
  const retStr = `${ret >= 0 ? "+" : ""}${ret.toFixed(2)}%`;
  const label = formatTriggerLabel(triggerType);
  return `[Ho\xE0ng D\u1EF1] ${rec.ticker} (${rec.action}) ${label} t\u1EA1i ${triggerPrice.toFixed(
    2
  )} (M\u1ED1c: ${thresholdPrice.toFixed(2)}) | Hi\u1EC7u su\u1EA5t: ${retStr}`;
}
async function sendTelegramAlert(config, text) {
  if (!config.telegramEnabled) {
    return {
      channel: "TELEGRAM",
      status: "RECORDED_ONLY",
      detail: "K\xEAnh Telegram \u0111ang t\u1EAFt trong c\u1EA5u h\xECnh."
    };
  }
  if (!config.telegramBotToken.trim() || !config.telegramChatId.trim()) {
    return {
      channel: "TELEGRAM",
      status: "RECORDED_ONLY",
      detail: "Thi\u1EBFu Telegram Bot Token ho\u1EB7c Chat ID."
    };
  }
  try {
    const endpoint = `https://api.telegram.org/bot${config.telegramBotToken.trim()}/sendMessage`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(6e3),
      body: JSON.stringify({
        chat_id: config.telegramChatId.trim(),
        text,
        parse_mode: "HTML"
      })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return {
        channel: "TELEGRAM",
        status: "FAILED",
        detail: data.description || `Telegram HTTP ${res.status}`
      };
    }
    return {
      channel: "TELEGRAM",
      status: "SENT",
      detail: `\u0110\xE3 g\u1EEDi t\u1EDBi Chat ID ${config.telegramChatId.trim()}`
    };
  } catch (err) {
    return {
      channel: "TELEGRAM",
      status: "FAILED",
      detail: err instanceof Error ? err.message : "L\u1ED7i k\u1EBFt n\u1ED1i Telegram API"
    };
  }
}
async function sendEmailAlert(config, subject, textBody, htmlBody) {
  if (!config.emailEnabled) {
    return {
      channel: "EMAIL",
      status: "RECORDED_ONLY",
      detail: "K\xEAnh Email \u0111ang t\u1EAFt trong c\u1EA5u h\xECnh."
    };
  }
  const recipients = config.emailRecipients.split(",").map((s) => s.trim()).filter(Boolean);
  if (recipients.length === 0) {
    return {
      channel: "EMAIL",
      status: "RECORDED_ONLY",
      detail: "Ch\u01B0a nh\u1EADp danh s\xE1ch Email ng\u01B0\u1EDDi nh\u1EADn."
    };
  }
  if (!config.smtpHost.trim() || !config.smtpUser.trim() || !config.smtpPass.trim()) {
    return {
      channel: "EMAIL",
      status: "RECORDED_ONLY",
      detail: "Thi\u1EBFu th\xF4ng s\u1ED1 m\xE1y ch\u1EE7 SMTP (Host / User / Password)."
    };
  }
  try {
    const transporter = nodemailer.createTransport({
      host: config.smtpHost.trim(),
      port: Number(config.smtpPort) || 587,
      secure: Boolean(config.smtpSecure),
      auth: {
        user: config.smtpUser.trim(),
        pass: config.smtpPass.trim()
      },
      connectionTimeout: 6e3
    });
    await transporter.sendMail({
      from: config.fromEmail.trim() || config.smtpUser.trim(),
      to: recipients.join(", "),
      subject,
      text: textBody,
      html: htmlBody
    });
    return {
      channel: "EMAIL",
      status: "SENT",
      detail: `\u0110\xE3 g\u1EEDi t\u1EDBi ${recipients.length} ng\u01B0\u1EDDi nh\u1EADn (${recipients[0]})`
    };
  } catch (err) {
    return {
      channel: "EMAIL",
      status: "FAILED",
      detail: err instanceof Error ? err.message : "L\u1ED7i g\u1EEDi SMTP Email"
    };
  }
}
async function dispatchRecommendationAlert(config, rec, triggerType, triggerPrice, thresholdPrice) {
  const retPct = calculateReturnPct(rec.action, rec.basePrice, triggerPrice);
  const plainMsg = buildAlertMessage(rec, triggerType, triggerPrice, thresholdPrice);
  const label = formatTriggerLabel(triggerType);
  const telegramHtml = [
    `<b>${label}: ${rec.ticker} (${rec.action})</b>`,
    `Doanh nghi\u1EC7p: ${rec.companyName}`,
    `Gi\xE1 hi\u1EC7n t\u1EA1i: <b>${triggerPrice.toFixed(2)}</b> | M\u1ED1c c\u1EA3nh b\xE1o: ${thresholdPrice.toFixed(2)}`,
    `Gi\xE1 khuy\u1EBFn ngh\u1ECB: ${rec.basePrice.toFixed(2)} | Hi\u1EC7u su\u1EA5t: <b>${retPct >= 0 ? "+" : ""}${retPct.toFixed(2)}%</b>`
  ].join("\n");
  const emailHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
      <div style="background: #005A9C; color: #ffffff; padding: 16px 20px;">
        <div style="font-size: 12px; opacity: 0.85; letter-spacing: 0.04em;">HO\xC0NG D\u1EF0 KHUY\u1EBEN NGH\u1ECA \xB7 C\u1EA2NH B\xC1O T\u1EF0 \u0110\u1ED8NG</div>
        <h2 style="margin: 4px 0 0; font-size: 18px;">${rec.ticker} \u2014 ${label}</h2>
      </div>
      <div style="padding: 20px; color: #0f172a;">
        <p style="margin: 0 0 12px;"><strong>${rec.companyName}</strong> (${rec.exchange} \xB7 ${rec.sector})</p>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: #64748b;">Khuy\u1EBFn ngh\u1ECB:</td><td style="padding: 6px 0; font-weight: 600;">${rec.action}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Gi\xE1 khuy\u1EBFn ngh\u1ECB:</td><td style="padding: 6px 0;">${rec.basePrice.toFixed(2)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Gi\xE1 k\xEDch ho\u1EA1t:</td><td style="padding: 6px 0; font-weight: 700;">${triggerPrice.toFixed(2)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Ng\u01B0\u1EE1ng \u0111\u1ECBnh s\u1EB5n:</td><td style="padding: 6px 0;">${thresholdPrice.toFixed(2)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Hi\u1EC7u su\u1EA5t:</td><td style="padding: 6px 0; font-weight: 700; color: ${retPct >= 0 ? "#059669" : "#E11D48"};">${retPct >= 0 ? "+" : ""}${retPct.toFixed(2)}%</td></tr>
        </table>
      </div>
    </div>
  `;
  const [telegramResult, emailResult] = await Promise.all([
    sendTelegramAlert(config, telegramHtml),
    sendEmailAlert(
      config,
      `[Ho\xE0ng D\u1EF1 C\u1EA3nh b\xE1o] ${rec.ticker} (${rec.action}) ${label} t\u1EA1i ${triggerPrice.toFixed(2)}`,
      plainMsg,
      emailHtml
    )
  ]);
  return {
    id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    recommendationId: rec.id,
    ticker: rec.ticker,
    companyName: rec.companyName,
    action: rec.action,
    triggerType,
    triggerPrice,
    thresholdPrice,
    returnPct: retPct,
    message: plainMsg,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    deliveries: [
      {
        channel: "IN_APP",
        status: "SENT",
        detail: "\u0110\xE3 hi\u1EC3n th\u1ECB tr\xEAn Trung t\xE2m C\u1EA3nh b\xE1o VBSE."
      },
      telegramResult,
      emailResult
    ]
  };
}

// server/ai.ts
import { GoogleGenAI } from "@google/genai";

// src/domain/aiDraftParser.ts
function cleanText(text) {
  return text.replace(/^```(?:json|markdown|text)?\s*/i, "").replace(/\s*```$/i, "").trim();
}
function clampAiDraftLengths(draft) {
  return {
    thesis: draft.thesis.trim().slice(0, 4e3),
    risks: draft.risks.trim().slice(0, 2e3)
  };
}
function parseAiThesisAndRisks(rawText) {
  const normalized = cleanText(rawText);
  if (!normalized) {
    throw new Error("AI kh\xF4ng tr\u1EA3 v\u1EC1 n\u1ED9i dung ph\xE2n t\xEDch. Vui l\xF2ng th\u1EED l\u1EA1i.");
  }
  const tagThesisMatch = normalized.match(
    /\[LUAN_DIEM\]([\s\S]*?)\[\/LUAN_DIEM\]/i
  );
  const tagRisksMatch = normalized.match(/\[RUI_RO\]([\s\S]*?)\[\/RUI_RO\]/i);
  if (tagThesisMatch && tagRisksMatch) {
    return clampAiDraftLengths({
      thesis: tagThesisMatch[1],
      risks: tagRisksMatch[1]
    });
  }
  if (normalized.startsWith("{") && normalized.endsWith("}")) {
    try {
      const parsed = JSON.parse(normalized);
      const thesis = parsed.thesis ?? parsed.luanDiem ?? "";
      const risks = parsed.risks ?? parsed.ruiRo ?? "";
      if (thesis.trim() && risks.trim()) {
        return clampAiDraftLengths({ thesis, risks });
      }
    } catch {
    }
  }
  const riskHeadingRegex = /(?:^|\n)\s*(?:#{1,3}\s*|\*{0,2})?(?:Rủi ro cần lưu ý|Rủi ro chính|Rủi ro)(?:\*{0,2})\s*[:\-]?\s*/i;
  const splitParts = normalized.split(riskHeadingRegex);
  if (splitParts.length >= 2) {
    const rawThesis = splitParts[0].replace(
      /^(?:\s*(?:#{1,3}\s*|\*{0,2})?(?:Luận điểm đầu tư|Luận điểm chính|Luận điểm)(?:\*{0,2})\s*[:\-]?\s*)/i,
      ""
    );
    const rawRisks = splitParts.slice(1).join("\n");
    if (rawThesis.trim() && rawRisks.trim()) {
      return clampAiDraftLengths({
        thesis: rawThesis,
        risks: rawRisks
      });
    }
  }
  return clampAiDraftLengths({
    thesis: normalized,
    risks: "Theo d\xF5i bi\u1EBFn \u0111\u1ED9ng th\u1ECB tr\u01B0\u1EDDng chung, thanh kho\u1EA3n ng\xE0nh v\xE0 \xE1p l\u1EF1c b\xE1n r\xF2ng c\u1EE7a kh\u1ED1i ngo\u1EA1i."
  });
}
function extractGroundingSources(chunks) {
  if (!Array.isArray(chunks)) return [];
  const seen = /* @__PURE__ */ new Set();
  const sources = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    const title = chunk.web?.title?.trim() || uri;
    sources.push({ title, uri });
    if (sources.length >= 6) break;
  }
  return sources;
}

// server/ai.ts
function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Ch\u01B0a t\xECm th\u1EA5y GEMINI_API_KEY trong c\u1EA5u h\xECnh m\xF4i tr\u01B0\u1EDDng m\xE1y ch\u1EE7 (Settings > Secrets)."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
function normalizeGeminiError(err) {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return new Error(
      "Kh\xF3a GEMINI_API_KEY ch\u01B0a h\u1EE3p l\u1EC7 ho\u1EB7c ch\u01B0a c\xF3 quy\u1EC1n truy c\u1EADp. Vui l\xF2ng ki\u1EC3m tra trong Settings > Secrets."
    );
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return new Error(
      "\u0110\xE3 ch\u1EA1m gi\u1EDBi h\u1EA1n l\u01B0\u1EE3t g\u1ECDi Gemini API (429). Vui l\xF2ng th\u1EED l\u1EA1i sau \xEDt ph\xFAt ho\u1EB7c n\xE2ng c\u1EA5p h\u1EA1n m\u1EE9c trong Settings > Secrets."
    );
  }
  return err instanceof Error ? err : new Error(raw);
}
async function generateRecommendationAiAssist(params) {
  const ai = getClient();
  let prompt = "";
  if (params.mode === "PORTFOLIO_REPORT" && params.report) {
    const { overview, bySector } = params.report;
    prompt = `B\u1EA1n l\xE0 Tr\u01B0\u1EDFng b\u1ED9 ph\u1EADn Ph\xE2n t\xEDch Ch\u1EE9ng kho\xE1n t\u1EA1i Ho\xE0ng D\u1EF1 Khuy\u1EBFn Ngh\u1ECB. H\xE3y vi\u1EBFt m\u1ED9t b\u1EA3n t\xF3m t\u1EAFt \u0111i\u1EC1u h\xE0nh ng\u1EAFn g\u1ECDn (3-4 \u0111o\u1EA1n g\u1EA1ch \u0111\u1EA7u d\xF2ng r\xF5 r\xE0ng, ti\u1EBFng Vi\u1EC7t chuy\xEAn nghi\u1EC7p) d\u1EF1a tr\xEAn s\u1ED1 li\u1EC7u th\u1EF1c t\u1EBF sau:
- T\u1ED5ng khuy\u1EBFn ngh\u1ECB: ${overview.total} (\u0110ang m\u1EDF: ${overview.open}, \u0110\xE3 ch\u1ED1t l\u1EDDi: ${overview.targetHit}, \u0110\xE3 c\u1EAFt l\u1ED7: ${overview.stopLoss})
- T\u1EF7 l\u1EC7 th\xE0nh c\xF4ng (Win rate): ${overview.winRatePct}%
- L\u1EE3i nhu\u1EADn trung b\xECnh: ${overview.avgReturnPct}% (Trung v\u1ECB: ${overview.medianReturnPct}%)
- Payoff Ratio: ${overview.payoffRatio}x | Ng\xE0y n\u1EAFm gi\u1EEF TB: ${overview.avgHoldingDays} ng\xE0y
- M\xE3 t\u1ED1t nh\u1EA5t: ${overview.bestTicker ?? "N/A"} (${overview.bestReturnPct ?? 0}%) | M\xE3 k\xE9m nh\u1EA5t: ${overview.worstTicker ?? "N/A"} (${overview.worstReturnPct ?? 0}%)
- Top ng\xE0nh: ${bySector.slice(0, 3).map((s) => `${s.sector}: TB ${s.avgReturnPct}% (Win ${s.winRatePct}%)`).join("; ")}

H\xE3y \u0111\u01B0a ra nh\u1EADn x\xE9t th\u1EF1c ch\u1EA5t v\u1EC1 \u0111i\u1EC3m m\u1EA1nh, ng\xE0nh d\u1EABn d\u1EAFt v\xE0 2 \u0111\u1EC1 xu\u1EA5t qu\u1EA3n tr\u1ECB r\u1EE7i ro cho giai \u0111o\u1EA1n ti\u1EBFp theo.`;
  } else if (params.recommendation) {
    const r = params.recommendation;
    const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
    const context = `M\xE3: ${r.ticker} (${r.companyName} - ${r.exchange}, Ng\xE0nh: ${r.sector})
Khuy\u1EBFn ngh\u1ECB: ${r.action} | Tr\u1EA1ng th\xE1i: ${r.status}
Gi\xE1 khuy\u1EBFn ngh\u1ECB: ${r.basePrice} | Gi\xE1 hi\u1EC7n t\u1EA1i: ${r.currentPrice} (${ret >= 0 ? "+" : ""}${ret}%)
V\xF9ng mua: ${r.buyZoneMin} - ${r.buyZoneMax} | M\u1EE5c ti\xEAu: ${r.targetPrice} | C\u1EAFt l\u1ED7: ${r.stopLossPrice}
Ch\u1EC9 b\xE1o k\u1EF9 thu\u1EADt: RSI(14)=${r.technicals.rsi14}, MACD=${r.technicals.macdSignal}, MA20=${r.technicals.ma20}, MA50=${r.technicals.ma50}, P/E=${r.technicals.pe}, ROE=${r.technicals.roe}%
Lu\u1EADn \u0111i\u1EC3m: ${r.thesis}
R\u1EE7i ro: ${r.risks}`;
    if (params.mode === "STOCK_SUMMARY") {
      prompt = `D\u1EF1a tr\xEAn d\u1EEF li\u1EC7u khuy\u1EBFn ngh\u1ECB d\u01B0\u1EDBi \u0111\xE2y, h\xE3y t\xF3m t\u1EAFt nhanh trong 4 g\u1EA1ch \u0111\u1EA7u d\xF2ng s\xFAc t\xEDch (Lu\u1EADn \u0111i\u1EC3m ch\xEDnh, \u0110\u1ECBnh gi\xE1 & K\u1EF9 thu\u1EADt, V\u1ECB th\u1EBF gi\xE1 hi\u1EC7n t\u1EA1i, \u0110i\u1EC3m c\u1EA7n theo d\xF5i):
${context}`;
    } else if (params.mode === "UPDATE_SUGGESTION") {
      prompt = `D\u1EF1a tr\xEAn di\u1EC5n bi\u1EBFn gi\xE1 v\xE0 ch\u1EC9 b\xE1o k\u1EF9 thu\u1EADt hi\u1EC7n t\u1EA1i c\u1EE7a ${r.ticker}, h\xE3y \u0111\u1EC1 xu\u1EA5t h\xE0nh \u0111\u1ED9ng c\u1EADp nh\u1EADt khuy\u1EBFn ngh\u1ECB (v\xED d\u1EE5: gi\u1EEF nguy\xEAn, d\u1EDDi \u0111i\u1EC3m c\u1EAFt l\u1ED7 l\xEAn h\xF2a v\u1ED1n, ch\u1ED1t l\u1EDDi m\u1ED9t ph\u1EA7n, ho\u1EB7c n\xE2ng m\u1EE5c ti\xEAu) k\xE8m l\xFD do ng\u1EAFn g\u1ECDn b\u1EB1ng ti\u1EBFng Vi\u1EC7t:
${context}`;
    } else {
      prompt = `So\u1EA1n m\u1ED9t b\xE0i \u0111\u0103ng truy\u1EC1n th\xF4ng \u0111\u1EA7u t\u01B0 chuy\xEAn nghi\u1EC7p theo phong c\xE1ch Ho\xE0ng D\u1EF1 Khuy\u1EBFn Ngh\u1ECB \u0111\u1EC3 \u0111\u0103ng l\xEAn Telegram / Facebook c\u1ED9ng \u0111\u1ED3ng nh\xE0 \u0111\u1EA7u t\u01B0 (c\xF3 ti\xEAu \u0111\u1EC1 r\xF5 r\xE0ng, t\xF3m t\u1EAFt m\u1EE9c gi\xE1 khuy\u1EBFn ngh\u1ECB/v\xF9ng mua/m\u1EE5c ti\xEAu/c\u1EAFt l\u1ED7, 3 \xFD lu\u1EADn \u0111i\u1EC3m ng\u1EAFn v\xE0 l\u01B0u \xFD mi\u1EC5n tr\u1EEB tr\xE1ch nhi\u1EC7m \u1EDF cu\u1ED1i). Kh\xF4ng d\xF9ng emoji qu\xE1 \u0111\xE0:
${context}`;
    }
  } else {
    throw new Error("Thi\u1EBFu d\u1EEF li\u1EC7u \u0111\u1EA7u v\xE0o \u0111\u1EC3 AI ph\xE2n t\xEDch.");
  }
  try {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        systemInstruction: "B\u1EA1n l\xE0 chuy\xEAn gia ph\xE2n t\xEDch t\xE0i ch\xEDnh cao c\u1EA5p c\u1EE7a Ho\xE0ng D\u1EF1 Khuy\u1EBFn Ngh\u1ECB. Lu\xF4n tr\u1EA3 l\u1EDDi b\u1EB1ng ti\u1EBFng Vi\u1EC7t m\u1EA1ch l\u1EA1c, chu\u1EA9n x\xE1c, kh\xE1ch quan v\xE0 b\xE1m s\xE1t s\u1ED1 li\u1EC7u \u0111\u01B0\u1EE3c cung c\u1EA5p."
      }
    });
    return (response.text ?? "").trim();
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}
async function generateRealtimeThesisAndRisks(input) {
  const ticker = input.ticker.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(ticker)) {
    throw new Error("M\xE3 c\u1ED5 phi\u1EBFu ph\u1EA3i t\u1EEB 2\u20136 k\xFD t\u1EF1 h\u1EE3p l\u1EC7 tr\u01B0\u1EDBc khi t\u1EA1o ph\xE2n t\xEDch AI.");
  }
  const ai = getClient();
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const vnTime = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh"
  }).format(/* @__PURE__ */ new Date());
  let livePrice;
  let priceSource;
  try {
    const quote = await fetchStockQuote({
      ticker,
      currentPrice: Number(input.currentPrice || input.basePrice || 20)
    });
    if (quote.live) {
      livePrice = quote.price;
      priceSource = quote.source;
    }
  } catch {
  }
  const priceLines = [
    livePrice ? `Gi\xE1 kh\u1EDBp l\u1EC7nh th\u1EDDi gian th\u1EF1c (${priceSource}): ${livePrice} ngh\xECn \u0111\u1ED3ng` : "",
    input.basePrice ? `Gi\xE1 khuy\u1EBFn ngh\u1ECB d\u1EF1 ki\u1EBFn: ${input.basePrice}` : "",
    input.currentPrice ? `Gi\xE1 hi\u1EC7n t\u1EA1i nh\u1EADp tr\xEAn form: ${input.currentPrice}` : "",
    input.targetPrice ? `Gi\xE1 m\u1EE5c ti\xEAu: ${input.targetPrice}` : "",
    input.stopLossPrice ? `M\u1EE9c c\u1EAFt l\u1ED7: ${input.stopLossPrice}` : "",
    input.buyZoneMin && input.buyZoneMax ? `V\xF9ng mua: ${input.buyZoneMin} - ${input.buyZoneMax}` : ""
  ].filter(Boolean).join("\n");
  const prompt = `Th\u1EDDi \u0111i\u1EC3m hi\u1EC7n t\u1EA1i (gi\u1EDD Vi\u1EC7t Nam): ${vnTime}.
H\xE3y t\xECm ki\u1EBFm th\xF4ng tin th\u1ECB tr\u01B0\u1EDDng ch\u1EE9ng kho\xE1n Vi\u1EC7t Nam M\u1EDAI NH\u1EA4T theo th\u1EDDi gian th\u1EF1c v\u1EC1 c\u1ED5 phi\u1EBFu ${ticker}${input.companyName ? ` (${input.companyName})` : ""} tr\xEAn s\xE0n ${input.exchange || "HOSE"}, thu\u1ED9c ng\xE0nh ${input.sector || "Ch\u1EE9ng kho\xE1n Vi\u1EC7t Nam"}, chi\u1EC1u khuy\u1EBFn ngh\u1ECB: ${input.action === "BAN" ? "B\xC1N" : "MUA"}.
${priceLines ? `
Th\xF4ng s\u1ED1 giao d\u1ECBch tham chi\u1EBFu:
${priceLines}
` : ""}
Y\xEAu c\u1EA7u:
1. S\u1EED d\u1EE5ng d\u1EEF li\u1EC7u th\u1EDDi gian th\u1EF1c t\u1EEB Google Search (k\u1EBFt qu\u1EA3 kinh doanh qu\xFD g\u1EA7n nh\u1EA5t, tin t\u1EE9c doanh nghi\u1EC7p m\u1EDBi nh\u1EA5t, tri\u1EC3n v\u1ECDng ng\xE0nh, \u0111\u1ECBnh gi\xE1 P/E ho\u1EB7c P/B hi\u1EC7n t\u1EA1i, d\xF2ng ti\u1EC1n/k\u1EF9 thu\u1EADt g\u1EA7n \u0111\xE2y). Kh\xF4ng b\u1ECBa \u0111\u1EB7t s\u1ED1 li\u1EC7u ch\u01B0a ki\u1EC3m ch\u1EE9ng; n\u1EBFu th\xF4ng s\u1ED1 n\xE0o kh\xF4ng t\xECm th\u1EA5y r\xF5, n\xEAu nh\u1EADn \u0111\u1ECBnh \u0111\u1ECBnh t\xEDnh chu\u1EA9n x\xE1c.
2. Vi\u1EBFt s\xFAc t\xEDch, chuy\xEAn nghi\u1EC7p b\u1EB1ng ti\u1EBFng Vi\u1EC7t, ph\xF9 h\u1EE3p hi\u1EC3n th\u1ECB trong phi\u1EBFu khuy\u1EBFn ngh\u1ECB \u0111\u1EA7u t\u01B0 ch\u1EE9ng kho\xE1n.
3. B\u1EAET BU\u1ED8C tr\u1EA3 v\u1EC1 \u0111\xFAng \u0111\u1ECBnh d\u1EA1ng 2 th\u1EBB sau (kh\xF4ng th\xEAm v\u0103n b\u1EA3n ngo\xE0i 2 th\u1EBB):

[LUAN_DIEM]
(Vi\u1EBFt 3\u20134 g\u1EA1ch \u0111\u1EA7u d\xF2ng ng\u1EAFn g\u1ECDn, r\xF5 s\u1ED1 li\u1EC7u m\u1EDBi nh\u1EA5t v\u1EC1 \u0111\u1ED9ng l\u1EF1c t\u0103ng tr\u01B0\u1EDFng/KQKD, tri\u1EC3n v\u1ECDng ng\xE0nh, \u0111\u1ECBnh gi\xE1 & xu h\u01B0\u1EDBng gi\xE1 hi\u1EC7n t\u1EA1i; t\u1ED1i \u0111a 900 k\xFD t\u1EF1)
[/LUAN_DIEM]

[RUI_RO]
(Vi\u1EBFt 2\u20133 \xFD s\xFAc t\xEDch v\u1EC1 r\u1EE7i ro \u0111\u1EB7c th\xF9 c\u1EE7a c\u1ED5 phi\u1EBFu/ng\xE0nh v\xE0 r\u1EE7i ro th\u1ECB tr\u01B0\u1EDDng hi\u1EC7n h\u1EEFu c\u1EA7n l\u01B0u \xFD; t\u1ED1i \u0111a 500 k\xFD t\u1EF1)
[/RUI_RO]`;
  try {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        systemInstruction: "B\u1EA1n l\xE0 Gi\xE1m \u0111\u1ED1c Ph\xE2n t\xEDch C\u1ED5 phi\u1EBFu Vi\u1EC7t Nam. Lu\xF4n d\xF9ng t\xECm ki\u1EBFm th\u1EDDi gian th\u1EF1c (Google Search) \u0111\u1EC3 c\u1EADp nh\u1EADt b\u1ED1i c\u1EA3nh m\u1EDBi nh\u1EA5t c\u1EE7a m\xE3 c\u1ED5 phi\u1EBFu tr\xEAn s\xE0n HOSE/HNX/UPCOM, vi\u1EBFt ng\u1EAFn g\u1ECDn, kh\xE1ch quan, s\u1EAFc b\xE9n v\xE0 tu\xE2n th\u1EE7 \u0111\xFAng th\u1EBB [LUAN_DIEM]...[/LUAN_DIEM] v\xE0 [RUI_RO]...[/RUI_RO]."
      }
    });
    const parsed = parseAiThesisAndRisks(response.text ?? "");
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    const sources = extractGroundingSources(groundingChunks);
    return {
      thesis: parsed.thesis,
      risks: parsed.risks,
      sources,
      generatedAt: nowIso,
      livePrice,
      priceSource
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

// server/auth.ts
import crypto from "crypto";
import fs2 from "fs";
import path2 from "path";
var activeTokens = /* @__PURE__ */ new Set();
var ADMIN_EMAIL = "hoangdu612@gmail.com";
var verifiedFirebaseCache = /* @__PURE__ */ new Map();
function readFirebaseApiKey() {
  try {
    const cfgPath = path2.resolve(process.cwd(), "firebase-applet-config.json");
    if (!fs2.existsSync(cfgPath)) return null;
    const raw = fs2.readFileSync(cfgPath, "utf-8");
    const parsed = JSON.parse(raw);
    return typeof parsed.apiKey === "string" && parsed.apiKey ? parsed.apiKey : null;
  } catch {
    return null;
  }
}
function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
}
async function isFirebaseAdminToken(token) {
  const cached = verifiedFirebaseCache.get(token);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.email.toLowerCase() === ADMIN_EMAIL;
  }
  const apiKey = readFirebaseApiKey();
  if (!apiKey) return false;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(4e3)
      }
    );
    if (!res.ok) return false;
    const data = await res.json();
    const user = data.users?.[0];
    if (user && user.emailVerified && typeof user.email === "string" && user.email.toLowerCase() === ADMIN_EMAIL) {
      verifiedFirebaseCache.set(token, {
        email: user.email,
        expiresAt: Date.now() + 5 * 60 * 1e3
      });
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
async function isAnyAdminRequest(req) {
  const token = extractBearerToken(req);
  if (!token) return false;
  if (activeTokens.has(token)) return true;
  return isFirebaseAdminToken(token);
}
function requireAdmin(req, res, next) {
  void isAnyAdminRequest(req).then((ok) => {
    if (!ok) {
      res.status(401).json({
        error: "Y\xEAu c\u1EA7u quy\u1EC1n Qu\u1EA3n tr\u1ECB vi\xEAn (Admin) \u0111\u1EC3 th\u1EF1c hi\u1EC7n thao t\xE1c n\xE0y."
      });
      return;
    }
    next();
  }).catch(() => {
    res.status(401).json({
      error: "Y\xEAu c\u1EA7u quy\u1EC1n Qu\u1EA3n tr\u1ECB vi\xEAn (Admin) \u0111\u1EC3 th\u1EF1c hi\u1EC7n thao t\xE1c n\xE0y."
    });
  });
}
function verifyPasscode(inputPasscode) {
  const store = loadStore();
  const expected = process.env.ADMIN_PASSCODE || store.adminPasscode || "hoangdu2026";
  return inputPasscode.trim() === expected;
}
function createSessionToken() {
  const token = crypto.randomBytes(24).toString("hex");
  activeTokens.add(token);
  return token;
}
function revokeSessionToken(token) {
  if (token) {
    activeTokens.delete(token);
  }
}

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  });
  app.get("/api/auth/me", async (req, res) => {
    res.json({ isAdmin: await isAnyAdminRequest(req) });
  });
  app.post("/api/auth/login", (req, res) => {
    const { passcode } = req.body ?? {};
    if (!passcode || !verifyPasscode(passcode)) {
      res.status(401).json({ error: "M\u1EADt kh\u1EA9u qu\u1EA3n tr\u1ECB kh\xF4ng ch\xEDnh x\xE1c." });
      return;
    }
    const token = createSessionToken();
    res.json({ token, isAdmin: true });
  });
  app.post("/api/auth/logout", (req, res) => {
    const token = extractBearerToken(req);
    revokeSessionToken(token);
    res.json({ ok: true });
  });
  app.post("/api/auth/password", requireAdmin, (req, res) => {
    const { newPasscode } = req.body ?? {};
    if (!newPasscode || newPasscode.trim().length < 4) {
      res.status(400).json({ error: "M\u1EADt kh\u1EA9u m\u1EDBi ph\u1EA3i c\xF3 \xEDt nh\u1EA5t 4 k\xFD t\u1EF1." });
      return;
    }
    const store = loadStore();
    store.adminPasscode = newPasscode.trim();
    saveStore(store);
    res.json({ ok: true });
  });
  app.get("/api/recommendations", async (req, res) => {
    const store = loadStore();
    const isAdmin = await isAnyAdminRequest(req);
    const visibleRecs = isAdmin ? store.recommendations : store.recommendations.filter((r) => r.publishStatus === "PUBLISHED");
    const summary = computeDashboardSummary(store.recommendations);
    res.json({
      recommendations: visibleRecs,
      summary,
      isAdmin
    });
  });
  app.get("/api/recommendations/seed-snapshot", async (req, res) => {
    const store = loadStore();
    const isAdmin = await isAnyAdminRequest(req);
    if (isAdmin) {
      res.json({
        recommendations: store.recommendations,
        alerts: store.alerts,
        notificationConfig: store.notificationConfig
      });
      return;
    }
    res.json({
      recommendations: store.recommendations.filter((r) => r.publishStatus === "PUBLISHED"),
      alerts: []
    });
  });
  app.get("/api/market-insights/seed-snapshot", async (req, res) => {
    const isAdmin = await isAnyAdminRequest(req);
    const insights = isAdmin ? INITIAL_MARKET_INSIGHTS : INITIAL_MARKET_INSIGHTS.filter((i) => i.publishStatus === "PUBLISHED");
    res.json({ insights });
  });
  app.post("/api/recommendations", requireAdmin, (req, res) => {
    const store = loadStore();
    const body = req.body;
    const ticker = (body.ticker ?? "").trim().toUpperCase();
    const companyName = (body.companyName ?? "").trim();
    const analyst = (body.analyst ?? "Ho\xE0ng D\u1EF1").trim() || "Ho\xE0ng D\u1EF1";
    const thesis = (body.thesis ?? "").trim();
    const action = body.action === "BAN" ? "BAN" : "MUA";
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
      thesis
    });
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const today = nowIso.slice(0, 10);
    const initialRet = calculateReturnPct(action, basePrice, currentPrice);
    const initialCandle = {
      date: today,
      open: round2(basePrice),
      high: round2(Math.max(basePrice, currentPrice) * 1.01),
      low: round2(Math.min(basePrice, currentPrice) * 0.99),
      close: round2(currentPrice),
      volume: 325e4
    };
    const newRec = {
      id: `rec-${ticker.toLowerCase()}-${Date.now()}`,
      ticker,
      companyName,
      exchange: body.exchange ?? "HOSE",
      sector: body.sector ?? "Ng\xE2n h\xE0ng",
      action,
      analyst,
      analystRole: (body.analystRole ?? "").trim(),
      publishStatus: body.publishStatus === "DRAFT" ? "DRAFT" : "PUBLISHED",
      status: "OPEN",
      createdAt: (body.createdAt ?? today).slice(0, 10),
      buyZoneMin: round2(buyZoneMin),
      buyZoneMax: round2(buyZoneMax),
      basePrice: round2(basePrice),
      currentPrice: round2(currentPrice),
      targetPrice: round2(targetPrice),
      stopLossPrice: round2(stopLossPrice),
      peakReturnPct: initialRet,
      thesis,
      risks: (body.risks ?? "Bi\u1EBFn \u0111\u1ED9ng chung c\u1EE7a th\u1ECB tr\u01B0\u1EDDng v\xE0 thanh kho\u1EA3n ng\xE0nh.").trim(),
      technicals: body.technicals ?? {
        rsi14: 55,
        macdSignal: "T\xEDch c\u1EF1c",
        ma20: round2(basePrice * 0.99),
        ma50: round2(basePrice * 0.96),
        volumeRatio: 1.25,
        pe: 12.5,
        pb: 1.4,
        roe: 15
      },
      priceHistory: Array.isArray(body.priceHistory) && body.priceHistory.length > 0 ? body.priceHistory : [initialCandle],
      lastSyncedAt: nowIso,
      priceSource: "Kh\u1EDFi t\u1EA1o th\u1EE7 c\xF4ng"
    };
    const ruleOutcome = applyPriceUpdateWithRules(newRec, currentPrice, nowIso);
    newRec.status = ruleOutcome.nextStatus;
    newRec.closedAt = ruleOutcome.closedAt;
    newRec.peakReturnPct = ruleOutcome.peakReturnPct;
    store.recommendations.unshift(newRec);
    saveStore(store);
    res.status(201).json({
      recommendation: newRec,
      summary: computeDashboardSummary(store.recommendations)
    });
  });
  app.put("/api/recommendations/:id", requireAdmin, async (req, res) => {
    const store = loadStore();
    const idx = store.recommendations.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y khuy\u1EBFn ngh\u1ECB." });
      return;
    }
    const existing = store.recommendations[idx];
    const body = req.body;
    const updatedCandidate = {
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
      buyZoneMax: round2(Number(body.buyZoneMax ?? existing.buyZoneMax))
    };
    const errors = validateRecommendationInput(updatedCandidate);
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }
    if (body.forceReopen) {
      updatedCandidate.status = "OPEN";
      updatedCandidate.closedAt = void 0;
      updatedCandidate.closedPrice = void 0;
      updatedCandidate.closeReason = void 0;
      updatedCandidate.closeType = void 0;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const prevStatus = existing.status;
    if (prevStatus !== "OPEN" && !body.forceReopen) {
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
      updatedCandidate.closeReason = ruleResult.nextStatus === "TARGET_HIT" ? "TAKE_PROFIT" : "STOP_LOSS";
      updatedCandidate.closeType = "AUTO";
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
          volume: 28e5
        });
      }
    }
    store.recommendations[idx] = updatedCandidate;
    let triggeredAlert = null;
    if (prevStatus === "OPEN" && updatedCandidate.publishStatus === "PUBLISHED" && (updatedCandidate.status === "TARGET_HIT" || updatedCandidate.status === "STOP_LOSS")) {
      const shouldNotify = updatedCandidate.status === "TARGET_HIT" && store.notificationConfig.notifyOnTargetHit || updatedCandidate.status === "STOP_LOSS" && store.notificationConfig.notifyOnStopLoss;
      if (shouldNotify) {
        const threshold = updatedCandidate.status === "TARGET_HIT" ? updatedCandidate.targetPrice : updatedCandidate.stopLossPrice;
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
      summary: computeDashboardSummary(store.recommendations)
    });
  });
  app.post("/api/recommendations/bulk-delete", requireAdmin, (req, res) => {
    const store = loadStore();
    const { ids, deleteAll } = req.body ?? {};
    if (deleteAll === true) {
      const deletedCount = store.recommendations.length;
      store.recommendations = [];
      saveStore(store);
      res.json({
        ok: true,
        deletedCount,
        recommendations: [],
        summary: computeDashboardSummary(store.recommendations)
      });
      return;
    }
    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn \xEDt nh\u1EA5t m\u1ED9t khuy\u1EBFn ngh\u1ECB \u0111\u1EC3 x\xF3a." });
      return;
    }
    const result = deleteRecommendationsByIds(store.recommendations, ids);
    if (result.deletedCount === 0) {
      res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y khuy\u1EBFn ngh\u1ECB n\xE0o kh\u1EDBp \u0111\u1EC3 x\xF3a." });
      return;
    }
    store.recommendations = result.remaining;
    saveStore(store);
    res.json({
      ok: true,
      deletedCount: result.deletedCount,
      recommendations: store.recommendations,
      summary: computeDashboardSummary(store.recommendations)
    });
  });
  app.delete("/api/recommendations/:id", requireAdmin, (req, res) => {
    const store = loadStore();
    const before = store.recommendations.length;
    store.recommendations = store.recommendations.filter(
      (r) => r.id !== req.params.id
    );
    if (store.recommendations.length === before) {
      res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y khuy\u1EBFn ngh\u1ECB \u0111\u1EC3 x\xF3a." });
      return;
    }
    saveStore(store);
    res.json({
      ok: true,
      summary: computeDashboardSummary(store.recommendations)
    });
  });
  app.post("/api/recommendations/:id/close", requireAdmin, async (req, res) => {
    const store = loadStore();
    const idx = store.recommendations.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y khuy\u1EBFn ngh\u1ECB \u0111\u1EC3 \u0111\xF3ng v\u1ECB th\u1EBF." });
      return;
    }
    const existing = store.recommendations[idx];
    const { outcome, closePrice } = req.body ?? {};
    if (outcome !== "TARGET_HIT" && outcome !== "STOP_LOSS") {
      res.status(400).json({ error: "Lo\u1EA1i \u0111\xF3ng v\u1ECB th\u1EBF ph\u1EA3i l\xE0 Ch\u1ED1t l\u1EDDi ho\u1EB7c C\u1EAFt l\u1ED7." });
      return;
    }
    const executionPrice = typeof closePrice === "number" && Number.isFinite(closePrice) && closePrice > 0 ? closePrice : existing.currentPrice;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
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
        error: err instanceof Error ? err.message : "Kh\xF4ng th\u1EC3 \u0111\xF3ng v\u1ECB th\u1EBF."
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
          volume: Math.round(last.volume * 1.1)
        });
      }
    }
    const updatedRec = {
      ...existing,
      status: closedResult.status,
      closedAt: closedResult.closedAt,
      closedPrice: closedResult.closedPrice,
      currentPrice: closedResult.currentPrice,
      peakReturnPct: closedResult.peakReturnPct,
      closeReason: closedResult.closeReason,
      closeType: closedResult.closeType,
      lastSyncedAt: nowIso,
      priceSource: outcome === "TARGET_HIT" ? "\u0110\xF3ng v\u1ECB th\u1EBF Ch\u1ED1t l\u1EDDi" : "\u0110\xF3ng v\u1ECB th\u1EBF C\u1EAFt l\u1ED7",
      priceHistory: updatedHistory
    };
    store.recommendations[idx] = updatedRec;
    let triggeredAlert = null;
    if (updatedRec.publishStatus === "PUBLISHED") {
      const shouldNotify = outcome === "TARGET_HIT" && store.notificationConfig.notifyOnTargetHit || outcome === "STOP_LOSS" && store.notificationConfig.notifyOnStopLoss;
      if (shouldNotify) {
        const threshold = outcome === "TARGET_HIT" ? updatedRec.targetPrice : updatedRec.stopLossPrice;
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
      alerts: store.alerts
    });
  });
  app.post("/api/prices/sync", requireAdmin, async (req, res) => {
    const store = loadStore();
    const { recommendationId, customPrice } = req.body ?? {};
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const today = nowIso.slice(0, 10);
    const updates = [];
    const newAlerts = [];
    for (let i = 0; i < store.recommendations.length; i++) {
      const rec = store.recommendations[i];
      if (recommendationId && rec.id !== recommendationId) continue;
      if (rec.status !== "OPEN") {
        if (recommendationId) {
          res.status(400).json({
            error: "V\u1ECB th\u1EBF \u0111\xE3 \u0111\xF3ng v\xE0 ghi nh\u1EADn k\u1EBFt qu\u1EA3. H\xE3y d\xF9ng Ch\u1EC9nh s\u1EEDa n\u1EBFu mu\u1ED1n m\u1EDF l\u1EA1i v\u1ECB th\u1EBF."
          });
          return;
        }
        continue;
      }
      let nextPrice;
      let source;
      if (recommendationId && typeof customPrice === "number" && Number.isFinite(customPrice) && customPrice > 0) {
        nextPrice = round2(customPrice);
        source = "C\u1EADp nh\u1EADt gi\xE1 ki\u1EC3m th\u1EED th\u1ECB tr\u01B0\u1EDDng";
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
            volume: Math.round(last.volume * (0.85 + Math.random() * 0.4))
          });
        }
      }
      const updatedRec = {
        ...rec,
        currentPrice: nextPrice,
        status: ruleOutcome.nextStatus,
        closedAt: ruleOutcome.closedAt,
        closedPrice: ruleOutcome.transitioned ? nextPrice : rec.closedPrice,
        closeReason: ruleOutcome.transitioned ? ruleOutcome.nextStatus === "TARGET_HIT" ? "TAKE_PROFIT" : "STOP_LOSS" : rec.closeReason,
        closeType: ruleOutcome.transitioned ? "AUTO" : rec.closeType,
        peakReturnPct: ruleOutcome.peakReturnPct,
        lastSyncedAt: nowIso,
        priceSource: source,
        priceHistory: updatedHistory
      };
      store.recommendations[i] = updatedRec;
      updates.push({
        id: rec.id,
        ticker: rec.ticker,
        oldPrice,
        newPrice: nextPrice,
        oldStatus,
        newStatus: updatedRec.status,
        source
      });
      if (updatedRec.publishStatus === "PUBLISHED") {
        if (ruleOutcome.transitioned && (updatedRec.status === "TARGET_HIT" || updatedRec.status === "STOP_LOSS")) {
          const enabled = updatedRec.status === "TARGET_HIT" && store.notificationConfig.notifyOnTargetHit || updatedRec.status === "STOP_LOSS" && store.notificationConfig.notifyOnStopLoss;
          if (enabled) {
            const threshold = updatedRec.status === "TARGET_HIT" ? updatedRec.targetPrice : updatedRec.stopLossPrice;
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
        } else if (updatedRec.status === "OPEN" && store.notificationConfig.notifyOnBuyZone && !isPriceInBuyZone(updatedRec.buyZoneMin, updatedRec.buyZoneMax, oldPrice) && isPriceInBuyZone(updatedRec.buyZoneMin, updatedRec.buyZoneMax, nextPrice)) {
          const alert = await dispatchRecommendationAlert(
            store.notificationConfig,
            updatedRec,
            "BUY_ZONE",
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
      alerts: store.alerts
    });
  });
  app.get("/api/analytics", (req, res) => {
    const store = loadStore();
    const quarter = typeof req.query.quarter === "string" ? req.query.quarter : "ALL";
    const sector = typeof req.query.sector === "string" ? req.query.sector : "ALL";
    const analyst = typeof req.query.analyst === "string" ? req.query.analyst : "ALL";
    const closedOnly = req.query.closedOnly === "true";
    const report = computePerformanceReport(store.recommendations, {
      quarter,
      sector,
      analyst,
      closedOnly
    });
    res.json({ report });
  });
  app.get("/api/notifications", requireAdmin, (_req, res) => {
    const store = loadStore();
    res.json({
      alerts: store.alerts,
      config: store.notificationConfig
    });
  });
  app.put("/api/notifications/config", requireAdmin, (req, res) => {
    const store = loadStore();
    const incoming = req.body;
    store.notificationConfig = {
      ...store.notificationConfig,
      ...incoming,
      smtpPort: Number(incoming.smtpPort ?? store.notificationConfig.smtpPort) || 587
    };
    saveStore(store);
    res.json({ config: store.notificationConfig });
  });
  app.post("/api/notifications/test", requireAdmin, async (req, res) => {
    const store = loadStore();
    const { recommendationId } = req.body ?? {};
    const rec = store.recommendations.find((r) => r.id === recommendationId) ?? store.recommendations[0];
    if (!rec) {
      res.status(400).json({ error: "Kh\xF4ng c\xF3 khuy\u1EBFn ngh\u1ECB n\xE0o \u0111\u1EC3 g\u1EEDi th\u1EED." });
      return;
    }
    const alert = await dispatchRecommendationAlert(
      store.notificationConfig,
      rec,
      "TEST",
      rec.currentPrice,
      rec.targetPrice
    );
    store.alerts.unshift(alert);
    saveStore(store);
    res.json({
      alert,
      alerts: store.alerts
    });
  });
  app.post("/api/market/quotes", requireAdmin, async (req, res) => {
    const { items } = req.body ?? {};
    if (!Array.isArray(items)) {
      res.status(400).json({ error: "Danh s\xE1ch m\xE3 c\u1ED5 phi\u1EBFu kh\xF4ng h\u1EE3p l\u1EC7." });
      return;
    }
    const quotes = [];
    for (const item of items) {
      if (!item || !item.id || !item.ticker) continue;
      const quote = await fetchStockQuote({
        ticker: item.ticker,
        currentPrice: Number(item.currentPrice) || 10
      });
      quotes.push({
        id: item.id,
        ticker: quote.ticker,
        price: quote.price,
        source: quote.source
      });
    }
    res.json({ quotes });
  });
  app.post("/api/notifications/dispatch", requireAdmin, async (req, res) => {
    const { config, recommendation, triggerType, triggerPrice, thresholdPrice } = req.body ?? {};
    if (!config || !recommendation || !triggerType) {
      res.status(400).json({ error: "Thi\u1EBFu d\u1EEF li\u1EC7u g\u1EEDi c\u1EA3nh b\xE1o." });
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
  app.post("/api/ai/assist", requireAdmin, async (req, res) => {
    const store = loadStore();
    const { mode, recommendationId, recommendation, report } = req.body ?? {};
    try {
      if (mode === "PORTFOLIO_REPORT") {
        const effectiveReport = report ?? computePerformanceReport(store.recommendations);
        const content2 = await generateRecommendationAiAssist({ mode, report: effectiveReport });
        res.json({ content: content2 });
        return;
      }
      const rec = recommendation ?? store.recommendations.find((r) => r.id === recommendationId);
      if (!rec) {
        res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y c\u1ED5 phi\u1EBFu \u0111\u1EC3 ph\xE2n t\xEDch." });
        return;
      }
      const content = await generateRecommendationAiAssist({
        mode,
        recommendation: rec
      });
      res.json({ content });
    } catch (err) {
      const message = err instanceof Error ? err.message : "L\u1ED7i kh\xF4ng x\xE1c \u0111\u1ECBnh khi g\u1ECDi AI.";
      res.status(500).json({ error: message });
    }
  });
  app.post("/api/ai/draft-thesis", requireAdmin, async (req, res) => {
    try {
      const body = req.body ?? {};
      const result = await generateRealtimeThesisAndRisks({
        ticker: body.ticker ?? "",
        companyName: body.companyName,
        exchange: body.exchange,
        sector: body.sector,
        action: body.action === "BAN" ? "BAN" : "MUA",
        basePrice: Number(body.basePrice) || void 0,
        currentPrice: Number(body.currentPrice) || void 0,
        targetPrice: Number(body.targetPrice) || void 0,
        stopLossPrice: Number(body.stopLossPrice) || void 0,
        buyZoneMin: Number(body.buyZoneMin) || void 0,
        buyZoneMax: Number(body.buyZoneMax) || void 0
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Kh\xF4ng th\u1EC3 t\u1EA1o n\u1ED9i dung AI th\u1EDDi gian th\u1EF1c.";
      res.status(500).json({ error: message });
    }
  });
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path3.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Hoang Du Khuyen Nghi server running on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
