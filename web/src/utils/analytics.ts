import type {
  DashboardData,
  FactorLoading,
  InstrumentOption,
  PerformanceMetrics,
  RebalanceMode,
  RegressionResult,
} from '../types';

export interface ChartPalette {
  text: string;
  muted: string;
  axisLine: string;
  splitLine: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  zoomBg: string;
  zoomBorder: string;
  zoomFiller: string;
  pos: string;
  neg: string;
  portfolio: string;
  sma50: string;
  sma200: string;
  refLine: string;
}

export function getChartPalette(isDark: boolean): ChartPalette {
  if (isDark) {
    return {
      text: '#d4d4d4',
      muted: '#737373',
      axisLine: '#2e2e2e',
      splitLine: '#1c1c1c',
      tooltipBg: '#111111',
      tooltipBorder: '#3a3a3a',
      tooltipText: '#e5e5e5',
      zoomBg: '#0d0d0d',
      zoomBorder: '#262626',
      zoomFiller: 'rgba(229, 160, 13, 0.12)',
      pos: '#3fb950',
      neg: '#e05252',
      portfolio: '#f0f0f0',
      sma50: '#e5a00d',
      sma200: '#8a8a8a',
      refLine: '#4a4a4a',
    };
  }
  return {
    text: '#262626',
    muted: '#737373',
    axisLine: '#d4d4ce',
    splitLine: '#ecece8',
    tooltipBg: '#ffffff',
    tooltipBorder: '#c8c8c0',
    tooltipText: '#121212',
    zoomBg: '#f2f2ef',
    zoomBorder: '#d8d8d2',
    zoomFiller: 'rgba(180, 83, 9, 0.10)',
    pos: '#15803d',
    neg: '#b91c1c',
    portfolio: '#121212',
    sma50: '#b45309',
    sma200: '#737373',
    refLine: '#a3a3a3',
  };
}

export function buildInstrumentOptions(data: DashboardData): InstrumentOption[] {
  const opts: InstrumentOption[] = [
    {
      id: 'PORTFOLIO',
      label: 'My Multi-Factor Portfolio',
      shortLabel: 'Portfolio',
      group: 'Portfolio',
      color: '#1e3a5f',
    },
  ];

  for (const h of data.config.holdings) {
    opts.push({
      id: h.ticker,
      label: `${h.symbol} — ${h.name}`,
      shortLabel: h.symbol,
      group: 'Holdings',
      color: h.color,
    });
  }

  for (const b of data.config.benchmarks) {
    const group =
      b.group === 'core'
        ? 'Core Benchmarks'
        : b.group === 'lifestrategy'
          ? 'Vanguard LifeStrategy'
          : b.group === 'factor'
            ? 'UCITS Factor ETFs'
            : 'Regional Benchmarks';
    opts.push({
      id: b.ticker,
      label: `${b.symbol} — ${b.shortName}`,
      shortLabel: b.shortName,
      group,
      color: b.color,
    });
  }

  return opts;
}

export function getInstrumentMeta(
  data: DashboardData,
  id: string
): { label: string; shortLabel: string; color: string; symbol: string; subtext?: string } {
  if (id === 'PORTFOLIO') {
    return {
      label: 'My Multi-Factor Portfolio',
      shortLabel: 'Portfolio',
      color: '#1e3a5f',
      symbol: 'PORTFOLIO',
      subtext: 'Target allocation',
    };
  }
  const h = data.config.holdings.find((x) => x.ticker === id);
  if (h) {
    return {
      label: `${h.symbol} (${h.role})`,
      shortLabel: h.symbol,
      color: h.color,
      symbol: h.symbol,
      subtext: h.role,
    };
  }
  const b = data.config.benchmarks.find((x) => x.ticker === id);
  if (b) {
    return {
      label: `${b.shortName} (${b.symbol})`,
      shortLabel: b.shortName,
      color: b.color,
      symbol: b.symbol,
      subtext: b.factorTag ?? b.name,
    };
  }
  return { label: id, shortLabel: id, color: '#64748b', symbol: id };
}

function periodKey(dateStr: string, mode: RebalanceMode): string {
  const year = dateStr.slice(0, 4);
  const month = Number(dateStr.slice(5, 7));
  if (mode === 'monthly') return `${year}-${String(month).padStart(2, '0')}`;
  if (mode === 'quarterly') return `${year}-Q${Math.floor((month - 1) / 3) + 1}`;
  if (mode === 'annual') return year;
  return 'none';
}

export function simulatePortfolio(
  dates: string[],
  prices: Record<string, (number | null)[]>,
  weightsMap: Record<string, number>,
  rebalance: RebalanceMode,
  startDate?: string
): (number | null)[] {
  const activeEntries = Object.entries(weightsMap).filter(([, w]) => w > 0);
  const totalW = activeEntries.reduce((acc, [, w]) => acc + w, 0);
  if (totalW <= 0) return dates.map(() => null);

  const normalized = activeEntries.map(([t, w]) => [t, w / totalW] as const);
  const n = dates.length;
  const out: (number | null)[] = new Array(n).fill(null);

  let startIdx = -1;
  for (let i = 0; i < n; i++) {
    if (startDate && dates[i] < startDate) continue;
    if (normalized.every(([t]) => prices[t]?.[i] != null && (prices[t][i] as number) > 0)) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === -1) return out;

  let units = normalized.map(([t, w]) => (100 * w) / (prices[t][startIdx] as number));
  out[startIdx] = 100;
  let prevKey = periodKey(dates[startIdx], rebalance);

  for (let i = startIdx + 1; i < n; i++) {
    const pNow = normalized.map(([t]) => prices[t]?.[i] ?? null);
    if (pNow.some((p) => p == null || p <= 0)) {
      out[i] = out[i - 1];
      continue;
    }
    let val = 0;
    for (let j = 0; j < normalized.length; j++) {
      val += units[j] * (pNow[j] as number);
    }
    out[i] = val;

    const curKey = periodKey(dates[i], rebalance);
    if (rebalance !== 'none' && curKey !== prevKey) {
      units = normalized.map(([, w], j) => (val * w) / (pNow[j] as number));
      prevKey = curKey;
    }
  }

  return out;
}

export function getSeriesById(
  data: DashboardData,
  id: string,
  portfolioSeries: (number | null)[]
): (number | null)[] {
  if (id === 'PORTFOLIO') return portfolioSeries;
  return data.prices[id] ?? data.dates.map(() => null);
}

export function getDateRangeIndices(
  dates: string[],
  startDate: string,
  endDate: string
): { startIdx: number; endIdx: number } {
  let startIdx = 0;
  while (startIdx < dates.length && dates[startIdx] < startDate) startIdx++;
  let endIdx = dates.length - 1;
  while (endIdx > startIdx && dates[endIdx] > endDate) endIdx--;
  return { startIdx, endIdx };
}

export function rebaseSeries(
  series: (number | null)[],
  startIdx: number,
  endIdx: number
): { values: (number | null)[]; effectiveStartIdx: number | null } {
  const out: (number | null)[] = [];
  let base: number | null = null;
  let effectiveStartIdx: number | null = null;

  for (let i = startIdx; i <= endIdx; i++) {
    const v = series[i];
    if (v == null || v <= 0) {
      out.push(null);
      continue;
    }
    if (base === null) {
      base = v;
      effectiveStartIdx = i;
    }
    out.push(Number(((v / base) * 100).toFixed(4)));
  }

  return { values: out, effectiveStartIdx };
}

export function computeFullSMA(series: (number | null)[], window: number): (number | null)[] {
  const n = series.length;
  const out: (number | null)[] = new Array(n).fill(null);
  const validBuf: number[] = [];
  let sum = 0;

  for (let i = 0; i < n; i++) {
    const v = series[i];
    if (v == null || !Number.isFinite(v)) {
      out[i] = null;
      continue;
    }
    validBuf.push(v);
    sum += v;
    if (validBuf.length > window) {
      sum -= validBuf.shift() as number;
    }
    if (validBuf.length === window) {
      out[i] = Number((sum / window).toFixed(4));
    }
  }
  return out;
}

export interface RatioAnalysis {
  dates: string[];
  rawRatio: (number | null)[];
  indexedRatio: (number | null)[];
  sma50Indexed: (number | null)[];
  sma200Indexed: (number | null)[];
  sma50Raw: (number | null)[];
  sma200Raw: (number | null)[];
  relativeDrawdown: (number | null)[];
  effectiveStartDate: string | null;
  effectiveEndDate: string | null;
  latestIndexed: number | null;
  latestRaw: number | null;
  totalRelativeReturn: number | null;
  annualizedRelativeReturn: number | null;
  maxRelativeDrawdown: number | null;
  currentRelativeDrawdown: number | null;
  vsSma50: number | null;
  vsSma200: number | null;
  highIndexed: number | null;
  lowIndexed: number | null;
}

export function computeRatioAnalysis(
  allDates: string[],
  numSeries: (number | null)[],
  denSeries: (number | null)[],
  startDate: string,
  endDate: string
): RatioAnalysis {
  const { startIdx, endIdx } = getDateRangeIndices(allDates, startDate, endDate);
  const n = allDates.length;

  const fullRaw: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const a = numSeries[i];
    const b = denSeries[i];
    if (a != null && b != null && a > 0 && b > 0) {
      fullRaw[i] = a / b;
    }
  }

  let baseRaw: number | null = null;
  let effStartIdx: number | null = null;
  let effEndIdx: number | null = null;
  for (let i = startIdx; i <= endIdx; i++) {
    if (fullRaw[i] != null) {
      if (baseRaw === null) {
        baseRaw = fullRaw[i] as number;
        effStartIdx = i;
      }
      effEndIdx = i;
    }
  }

  const fullIndexed: (number | null)[] = fullRaw.map((r) =>
    r != null && baseRaw != null ? (r / baseRaw) * 100 : null
  );

  const fullSma50Raw = computeFullSMA(fullRaw, 50);
  const fullSma200Raw = computeFullSMA(fullRaw, 200);
  const fullSma50Idx = computeFullSMA(fullIndexed, 50);
  const fullSma200Idx = computeFullSMA(fullIndexed, 200);

  const sliceDates = allDates.slice(startIdx, endIdx + 1);
  const rawRatio = fullRaw
    .slice(startIdx, endIdx + 1)
    .map((v) => (v != null ? Number(v.toFixed(5)) : null));
  const indexedRatio = fullIndexed
    .slice(startIdx, endIdx + 1)
    .map((v) => (v != null ? Number(v.toFixed(3)) : null));
  const sma50Indexed = fullSma50Idx
    .slice(startIdx, endIdx + 1)
    .map((v) => (v != null ? Number(v.toFixed(3)) : null));
  const sma200Indexed = fullSma200Idx
    .slice(startIdx, endIdx + 1)
    .map((v) => (v != null ? Number(v.toFixed(3)) : null));
  const sma50Raw = fullSma50Raw
    .slice(startIdx, endIdx + 1)
    .map((v) => (v != null ? Number(v.toFixed(5)) : null));
  const sma200Raw = fullSma200Raw
    .slice(startIdx, endIdx + 1)
    .map((v) => (v != null ? Number(v.toFixed(5)) : null));

  const relativeDrawdown: (number | null)[] = [];
  let peak = -Infinity;
  let maxRelDD = 0;
  let curRelDD: number | null = null;
  let highIdx = -Infinity;
  let lowIdx = Infinity;

  for (const val of indexedRatio) {
    if (val == null) {
      relativeDrawdown.push(null);
      continue;
    }
    if (val > peak) peak = val;
    if (val > highIdx) highIdx = val;
    if (val < lowIdx) lowIdx = val;
    const dd = (val / peak - 1) * 100;
    if (dd < maxRelDD) maxRelDD = dd;
    curRelDD = dd;
    relativeDrawdown.push(Number(dd.toFixed(2)));
  }

  const latestIndexed =
    effEndIdx != null ? Number((fullIndexed[effEndIdx] as number).toFixed(2)) : null;
  const latestRaw = effEndIdx != null ? Number((fullRaw[effEndIdx] as number).toFixed(5)) : null;
  const latestSma50 = effEndIdx != null ? fullSma50Idx[effEndIdx] : null;
  const latestSma200 = effEndIdx != null ? fullSma200Idx[effEndIdx] : null;

  const effectiveStartDate = effStartIdx != null ? allDates[effStartIdx] : null;
  const effectiveEndDate = effEndIdx != null ? allDates[effEndIdx] : null;

  let totalRelativeReturn: number | null = null;
  let annualizedRelativeReturn: number | null = null;

  if (latestIndexed != null && effectiveStartDate && effectiveEndDate) {
    totalRelativeReturn = latestIndexed / 100 - 1;
    const ms =
      new Date(`${effectiveEndDate}T00:00:00Z`).getTime() -
      new Date(`${effectiveStartDate}T00:00:00Z`).getTime();
    const years = ms / (365.25 * 24 * 3600 * 1000);
    if (years > 0.15) {
      annualizedRelativeReturn = Math.pow(latestIndexed / 100, 1 / years) - 1;
    }
  }

  return {
    dates: sliceDates,
    rawRatio,
    indexedRatio,
    sma50Indexed,
    sma200Indexed,
    sma50Raw,
    sma200Raw,
    relativeDrawdown,
    effectiveStartDate,
    effectiveEndDate,
    latestIndexed,
    latestRaw,
    totalRelativeReturn,
    annualizedRelativeReturn,
    maxRelativeDrawdown: Number.isFinite(maxRelDD) && effStartIdx != null ? maxRelDD / 100 : null,
    currentRelativeDrawdown: curRelDD != null ? curRelDD / 100 : null,
    vsSma50:
      latestIndexed != null && latestSma50 != null && latestSma50 > 0
        ? latestIndexed / latestSma50 - 1
        : null,
    vsSma200:
      latestIndexed != null && latestSma200 != null && latestSma200 > 0
        ? latestIndexed / latestSma200 - 1
        : null,
    highIndexed: Number.isFinite(highIdx) ? Number(highIdx.toFixed(2)) : null,
    lowIndexed: Number.isFinite(lowIdx) ? Number(lowIdx.toFixed(2)) : null,
  };
}

export function computeDrawdownSeries(
  series: (number | null)[],
  startIdx: number,
  endIdx: number
): (number | null)[] {
  const out: (number | null)[] = [];
  let peak = -Infinity;
  for (let i = startIdx; i <= endIdx; i++) {
    const v = series[i];
    if (v == null || v <= 0) {
      out.push(null);
      continue;
    }
    if (v > peak) peak = v;
    out.push(Number(((v / peak - 1) * 100).toFixed(2)));
  }
  return out;
}

export function computePerformanceMetrics(
  allDates: string[],
  series: (number | null)[],
  startDate: string,
  endDate: string,
  refSeries?: (number | null)[]
): PerformanceMetrics | null {
  const { startIdx, endIdx } = getDateRangeIndices(allDates, startDate, endDate);

  const validDates: string[] = [];
  const validVals: number[] = [];
  const alignedRef: (number | null)[] = [];

  for (let i = startIdx; i <= endIdx; i++) {
    const v = series[i];
    if (v != null && v > 0) {
      validDates.push(allDates[i]);
      validVals.push(v);
      alignedRef.push(refSeries ? refSeries[i] : null);
    }
  }

  if (validVals.length < 5) return null;

  const firstDate = validDates[0];
  const lastDate = validDates[validDates.length - 1];
  const totalReturn = validVals[validVals.length - 1] / validVals[0] - 1;
  const ms =
    new Date(`${lastDate}T00:00:00Z`).getTime() - new Date(`${firstDate}T00:00:00Z`).getTime();
  const years = Math.max(ms / (365.25 * 24 * 3600 * 1000), 1 / 252);
  const cagr = Math.pow(1 + totalReturn, 1 / years) - 1;

  const dailyReturns: number[] = [];
  let peak = validVals[0];
  let maxDD = 0;
  let bestDay = -Infinity;
  let worstDay = Infinity;

  for (let i = 1; i < validVals.length; i++) {
    const r = validVals[i] / validVals[i - 1] - 1;
    dailyReturns.push(r);
    if (r > bestDay) bestDay = r;
    if (r < worstDay) worstDay = r;
    if (validVals[i] > peak) peak = validVals[i];
    const dd = validVals[i] / peak - 1;
    if (dd < maxDD) maxDD = dd;
  }
  const currentDrawdown = validVals[validVals.length - 1] / peak - 1;

  const meanR = dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length;
  const variance =
    dailyReturns.reduce((a, b) => a + (b - meanR) ** 2, 0) / Math.max(1, dailyReturns.length - 1);
  const volatility = Math.sqrt(variance) * Math.sqrt(252);

  const downSq =
    dailyReturns.reduce((a, r) => a + (r < 0 ? r * r : 0), 0) / Math.max(1, dailyReturns.length);
  const downsideDev = Math.sqrt(downSq) * Math.sqrt(252);

  const sharpe = volatility > 0 ? cagr / volatility : 0;
  const sortino = downsideDev > 0 ? cagr / downsideDev : 0;
  const calmar = maxDD < 0 ? cagr / Math.abs(maxDD) : 0;

  const metrics: PerformanceMetrics = {
    startDate: firstDate,
    endDate: lastDate,
    tradingDays: validVals.length,
    years,
    totalReturn,
    cagr,
    volatility,
    sharpe,
    sortino,
    maxDrawdown: maxDD,
    currentDrawdown,
    calmar,
    bestDay,
    worstDay,
  };

  if (refSeries) {
    const pairA: number[] = [];
    const pairB: number[] = [];
    const pairDates: string[] = [];
    for (let i = 0; i < validVals.length; i++) {
      const b = alignedRef[i];
      if (b != null && b > 0) {
        pairA.push(validVals[i]);
        pairB.push(b);
        pairDates.push(validDates[i]);
      }
    }

    if (pairA.length >= 10) {
      const retA: number[] = [];
      const retB: number[] = [];
      const diffR: number[] = [];
      let relPeak = pairA[0] / pairB[0];
      let relMaxDD = 0;
      let curRelDD = 0;

      for (let i = 1; i < pairA.length; i++) {
        const ra = pairA[i] / pairA[i - 1] - 1;
        const rb = pairB[i] / pairB[i - 1] - 1;
        retA.push(ra);
        retB.push(rb);
        diffR.push(ra - rb);
        const ratio = pairA[i] / pairB[i];
        if (ratio > relPeak) relPeak = ratio;
        curRelDD = ratio / relPeak - 1;
        if (curRelDD < relMaxDD) relMaxDD = curRelDD;
      }

      const totA = pairA[pairA.length - 1] / pairA[0] - 1;
      const totB = pairB[pairB.length - 1] / pairB[0] - 1;
      const pairMs =
        new Date(`${pairDates[pairDates.length - 1]}T00:00:00Z`).getTime() -
        new Date(`${pairDates[0]}T00:00:00Z`).getTime();
      const pairYrs = Math.max(pairMs / (365.25 * 24 * 3600 * 1000), 1 / 252);
      const cagrA = Math.pow(1 + totA, 1 / pairYrs) - 1;
      const cagrB = Math.pow(1 + totB, 1 / pairYrs) - 1;

      const meanA = retA.reduce((s, v) => s + v, 0) / retA.length;
      const meanB = retB.reduce((s, v) => s + v, 0) / retB.length;
      const meanD = diffR.reduce((s, v) => s + v, 0) / diffR.length;

      let cov = 0;
      let varA = 0;
      let varB = 0;
      let varD = 0;
      for (let i = 0; i < retA.length; i++) {
        const da = retA[i] - meanA;
        const db = retB[i] - meanB;
        cov += da * db;
        varA += da * da;
        varB += db * db;
        varD += (diffR[i] - meanD) ** 2;
      }

      const beta = varB > 0 ? cov / varB : 0;
      const correlation = varA > 0 && varB > 0 ? cov / Math.sqrt(varA * varB) : 0;
      const trackingError = Math.sqrt(varD / Math.max(1, diffR.length - 1)) * Math.sqrt(252);
      const excessCagr = cagrA - cagrB;
      const informationRatio = trackingError > 0 ? excessCagr / trackingError : 0;

      metrics.excessTotalReturn = totA - totB;
      metrics.excessCagr = excessCagr;
      metrics.beta = beta;
      metrics.correlation = correlation;
      metrics.trackingError = trackingError;
      metrics.informationRatio = informationRatio;
      metrics.relativeMaxDrawdown = relMaxDD;
      metrics.currentRelativeDrawdown = curRelDD;
    }
  }

  return metrics;
}

export function computeRollingExcessReturn(
  allDates: string[],
  seriesA: (number | null)[],
  seriesB: (number | null)[],
  windowDays: number,
  startDate: string,
  endDate: string
): { dates: string[]; values: (number | null)[] } {
  const { startIdx, endIdx } = getDateRangeIndices(allDates, startDate, endDate);
  const dates = allDates.slice(startIdx, endIdx + 1);
  const values: (number | null)[] = [];
  const years = windowDays / 252;

  for (let i = startIdx; i <= endIdx; i++) {
    const prev = i - windowDays;
    if (prev < 0) {
      values.push(null);
      continue;
    }
    const aNow = seriesA[i];
    const aPrev = seriesA[prev];
    const bNow = seriesB[i];
    const bPrev = seriesB[prev];
    if (
      aNow == null ||
      aPrev == null ||
      bNow == null ||
      bPrev == null ||
      aPrev <= 0 ||
      bPrev <= 0
    ) {
      values.push(null);
      continue;
    }
    const cagrA = Math.pow(aNow / aPrev, 1 / years) - 1;
    const cagrB = Math.pow(bNow / bPrev, 1 / years) - 1;
    values.push(Number(((cagrA - cagrB) * 100).toFixed(2)));
  }

  return { dates, values };
}

export function computeCorrelationMatrix(
  allDates: string[],
  seriesList: { id: string; label: string; values: (number | null)[] }[],
  startDate: string,
  endDate: string
): number[][] {
  const { startIdx, endIdx } = getDateRangeIndices(allDates, startDate, endDate);
  const k = seriesList.length;
  const matrix: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));

  for (let a = 0; a < k; a++) {
    matrix[a][a] = 1;
    for (let b = a + 1; b < k; b++) {
      const sA = seriesList[a].values;
      const sB = seriesList[b].values;
      const rA: number[] = [];
      const rB: number[] = [];
      for (let i = startIdx + 1; i <= endIdx; i++) {
        const a0 = sA[i - 1];
        const a1 = sA[i];
        const b0 = sB[i - 1];
        const b1 = sB[i];
        if (a0 && a1 && b0 && b1 && a0 > 0 && b0 > 0) {
          rA.push(a1 / a0 - 1);
          rB.push(b1 / b0 - 1);
        }
      }
      if (rA.length < 10) {
        matrix[a][b] = 0;
        matrix[b][a] = 0;
        continue;
      }
      const mA = rA.reduce((s, v) => s + v, 0) / rA.length;
      const mB = rB.reduce((s, v) => s + v, 0) / rB.length;
      let cov = 0;
      let vA = 0;
      let vB = 0;
      for (let i = 0; i < rA.length; i++) {
        const da = rA[i] - mA;
        const db = rB[i] - mB;
        cov += da * db;
        vA += da * da;
        vB += db * db;
      }
      const corr = vA > 0 && vB > 0 ? Number((cov / Math.sqrt(vA * vB)).toFixed(2)) : 0;
      matrix[a][b] = corr;
      matrix[b][a] = corr;
    }
  }
  return matrix;
}

export function fmtPct(v: number | null | undefined, digits = 2, signed = false): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const pct = v * 100;
  const sign = signed && pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(digits)}%`;
}

export function fmtNum(v: number | null | undefined, digits = 2, signed = false): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const sign = signed && v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}`;
}

export function fmtEur(v: number | null | undefined, digits = 2, signed = false): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const sign = signed && v > 0 ? '+' : v < 0 ? '-' : '';
  return `${sign}€${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export type SparplanRebalanceMode = 'periodic' | 'cashflow' | 'none';

export interface SparplanResult {
  dates: string[];
  values: (number | null)[];
  investedSeries: (number | null)[];
  profitPctSeries: (number | null)[];
  effectiveStartDate: string | null;
  effectiveEndDate: string | null;
  contributions: number;
  totalInvested: number;
  endValue: number;
  totalGain: number;
  gainOnInvested: number;
  xirr: number | null;
  twrrCagr: number | null;
  maxDrawdownOnValue: number;
}

/**
 * Solve annualized Money-Weighted Return (XIRR) via bracketed bisection.
 * Cashflows: deposits negative on exact date, final portfolio value positive on endDate.
 */
export function computeXirr(
  cashflows: { date: string; amount: number }[]
): number | null {
  if (cashflows.length < 2) return null;
  const t0 = new Date(`${cashflows[0].date}T00:00:00Z`).getTime();
  const points = cashflows.map((cf) => ({
    years: (new Date(`${cf.date}T00:00:00Z`).getTime() - t0) / (365.25 * 24 * 3600 * 1000),
    amount: cf.amount,
  }));

  const maxYears = points[points.length - 1].years;
  if (maxYears < 0.08) return null; // < ~1 month

  const npv = (rate: number): number => {
    let sum = 0;
    const base = 1 + rate;
    for (const p of points) {
      sum += p.amount / Math.pow(base, p.years);
    }
    return sum;
  };

  let lo = -0.95;
  let hi = 5.0;
  let fLo = npv(lo);
  let fHi = npv(hi);

  // Expand upper bound if needed
  let guard = 0;
  while (fLo * fHi > 0 && hi < 50 && guard < 10) {
    hi *= 2;
    fHi = npv(hi);
    guard++;
  }
  if (fLo * fHi > 0) return null;

  for (let iter = 0; iter < 80; iter++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-9 || hi - lo < 1e-8) {
      return mid;
    }
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

/**
 * Simulate a monthly savings plan (Sparplan) investing `monthlyAmount` on the first
 * trading day of every calendar month within [startDate, endDate] for a single price series.
 */
export function simulateSingleSparplan(
  allDates: string[],
  series: (number | null)[],
  monthlyAmount: number,
  startDate: string,
  endDate: string
): SparplanResult {
  const { startIdx, endIdx } = getDateRangeIndices(allDates, startDate, endDate);
  const dates = allDates.slice(startIdx, endIdx + 1);
  const n = dates.length;
  const values: (number | null)[] = new Array(n).fill(null);
  const investedSeries: (number | null)[] = new Array(n).fill(null);
  const profitPctSeries: (number | null)[] = new Array(n).fill(null);

  let units = 0;
  let totalInvested = 0;
  let contributions = 0;
  let lastDepositMonth = '';
  let effStart: string | null = null;
  let effEnd: string | null = null;
  let firstPrice: number | null = null;
  let lastPrice: number | null = null;
  let peakVal = 0;
  let maxDD = 0;
  const cashflows: { date: string; amount: number }[] = [];

  for (let offset = 0; offset < n; offset++) {
    const idx = startIdx + offset;
    const d = allDates[idx];
    const p = series[idx];
    if (p == null || p <= 0) continue;

    if (firstPrice === null) {
      firstPrice = p;
      effStart = d;
    }
    lastPrice = p;
    effEnd = d;

    const ym = d.slice(0, 7);
    if (ym !== lastDepositMonth) {
      units += monthlyAmount / p;
      totalInvested += monthlyAmount;
      contributions += 1;
      lastDepositMonth = ym;
      cashflows.push({ date: d, amount: -monthlyAmount });
    }

    const val = units * p;
    values[offset] = Number(val.toFixed(4));
    investedSeries[offset] = Number(totalInvested.toFixed(4));
    profitPctSeries[offset] =
      totalInvested > 0 ? Number((((val / totalInvested) - 1) * 100).toFixed(2)) : 0;

    if (val > peakVal) peakVal = val;
    if (peakVal > 0) {
      const dd = val / peakVal - 1;
      if (dd < maxDD) maxDD = dd;
    }
  }

  const endValue = effEnd != null && lastPrice != null ? units * lastPrice : 0;
  if (effEnd != null && endValue > 0) {
    cashflows.push({ date: effEnd, amount: endValue });
  }

  const xirr = computeXirr(cashflows);

  let twrrCagr: number | null = null;
  if (firstPrice && lastPrice && effStart && effEnd) {
    const ms =
      new Date(`${effEnd}T00:00:00Z`).getTime() - new Date(`${effStart}T00:00:00Z`).getTime();
    const yrs = ms / (365.25 * 24 * 3600 * 1000);
    if (yrs > 0.1) {
      twrrCagr = Math.pow(lastPrice / firstPrice, 1 / yrs) - 1;
    }
  }

  const totalGain = endValue - totalInvested;
  const gainOnInvested = totalInvested > 0 ? totalGain / totalInvested : 0;

  return {
    dates,
    values,
    investedSeries,
    profitPctSeries,
    effectiveStartDate: effStart,
    effectiveEndDate: effEnd,
    contributions,
    totalInvested,
    endValue,
    totalGain,
    gainOnInvested,
    xirr,
    twrrCagr,
    maxDrawdownOnValue: maxDD,
  };
}

/**
 * Simulate a multi-ETF portfolio monthly savings plan (Sparplan).
 * Supports:
 *  - 'periodic': each monthly contribution follows target weights + periodic rebalancing
 *  - 'cashflow': tax-free cashflow rebalancing (directs new monthly deposit to underweight ETFs, no selling)
 *  - 'none': each monthly contribution follows target weights, no rebalancing sells
 */
export function simulatePortfolioSparplan(
  allDates: string[],
  prices: Record<string, (number | null)[]>,
  weightsMap: Record<string, number>,
  monthlyAmount: number,
  startDate: string,
  endDate: string,
  sparplanMode: SparplanRebalanceMode,
  periodicRebalance: RebalanceMode
): SparplanResult {
  const active = Object.entries(weightsMap).filter(([, w]) => w > 0);
  const sumW = active.reduce((s, [, w]) => s + w, 0);
  const norm = active.map(([t, w]) => [t, w / sumW] as const);

  const { startIdx, endIdx } = getDateRangeIndices(allDates, startDate, endDate);
  const dates = allDates.slice(startIdx, endIdx + 1);
  const n = dates.length;
  const values: (number | null)[] = new Array(n).fill(null);
  const investedSeries: (number | null)[] = new Array(n).fill(null);
  const profitPctSeries: (number | null)[] = new Array(n).fill(null);

  const units = new Array(norm.length).fill(0);
  let totalInvested = 0;
  let contributions = 0;
  let lastDepositMonth = '';
  let prevRebalKey = '';
  let effStart: string | null = null;
  let effEnd: string | null = null;
  let peakVal = 0;
  let maxDD = 0;
  const cashflows: { date: string; amount: number }[] = [];

  for (let offset = 0; offset < n; offset++) {
    const idx = startIdx + offset;
    const d = allDates[idx];
    const pNow = norm.map(([t]) => prices[t]?.[idx] ?? null);
    if (pNow.some((p) => p == null || p <= 0)) continue;
    const pNums = pNow as number[];

    if (effStart === null) {
      effStart = d;
      prevRebalKey = periodKey(d, periodicRebalance);
    }
    effEnd = d;

    const ym = d.slice(0, 7);
    if (ym !== lastDepositMonth) {
      if (sparplanMode === 'cashflow' && totalInvested > 0) {
        // Direct new cashflow toward underweight positions without selling
        const curVals = units.map((u, j) => u * pNums[j]);
        const curTotal = curVals.reduce((s, v) => s + v, 0);
        const postTotal = curTotal + monthlyAmount;
        const shortfalls = norm.map(([, w], j) => Math.max(0, w * postTotal - curVals[j]));
        const totalShortfall = shortfalls.reduce((s, v) => s + v, 0);
        for (let j = 0; j < norm.length; j++) {
          const alloc =
            totalShortfall > 0
              ? monthlyAmount * (shortfalls[j] / totalShortfall)
              : monthlyAmount * norm[j][1];
          units[j] += alloc / pNums[j];
        }
      } else {
        for (let j = 0; j < norm.length; j++) {
          units[j] += (monthlyAmount * norm[j][1]) / pNums[j];
        }
      }
      totalInvested += monthlyAmount;
      contributions += 1;
      lastDepositMonth = ym;
      cashflows.push({ date: d, amount: -monthlyAmount });
    }

    let val = 0;
    for (let j = 0; j < norm.length; j++) {
      val += units[j] * pNums[j];
    }

    if (sparplanMode === 'periodic' && periodicRebalance !== 'none') {
      const curKey = periodKey(d, periodicRebalance);
      if (curKey !== prevRebalKey) {
        for (let j = 0; j < norm.length; j++) {
          units[j] = (val * norm[j][1]) / pNums[j];
        }
        prevRebalKey = curKey;
      }
    }

    values[offset] = Number(val.toFixed(4));
    investedSeries[offset] = Number(totalInvested.toFixed(4));
    profitPctSeries[offset] =
      totalInvested > 0 ? Number((((val / totalInvested) - 1) * 100).toFixed(2)) : 0;

    if (val > peakVal) peakVal = val;
    if (peakVal > 0) {
      const dd = val / peakVal - 1;
      if (dd < maxDD) maxDD = dd;
    }
  }

  let endValue = 0;
  for (let offset = n - 1; offset >= 0; offset--) {
    if (values[offset] != null) {
      endValue = values[offset] as number;
      break;
    }
  }
  if (effEnd != null && endValue > 0) {
    cashflows.push({ date: effEnd, amount: endValue });
  }

  const xirr = computeXirr(cashflows);

  // Also compute TWRR (Lump-Sum CAGR) over exact same window for direct DCA vs Lump-Sum comparison
  const twrrMode: RebalanceMode =
    sparplanMode === 'periodic' ? periodicRebalance : 'none';
  const twrrSeries = simulatePortfolio(allDates, prices, weightsMap, twrrMode, startDate);
  const twrrMetrics = computePerformanceMetrics(allDates, twrrSeries, startDate, endDate);

  const totalGain = endValue - totalInvested;
  const gainOnInvested = totalInvested > 0 ? totalGain / totalInvested : 0;

  return {
    dates,
    values,
    investedSeries,
    profitPctSeries,
    effectiveStartDate: effStart,
    effectiveEndDate: effEnd,
    contributions,
    totalInvested,
    endValue,
    totalGain,
    gainOnInvested,
    xirr,
    twrrCagr: twrrMetrics?.cagr ?? null,
    maxDrawdownOnValue: maxDD,
  };
}

export interface SparplanRatioAnalysis {
  dates: string[];
  ratio: (number | null)[];
  sma50: (number | null)[];
  sma200: (number | null)[];
  relativeDrawdown: (number | null)[];
  effectiveStartDate: string | null;
  effectiveEndDate: string | null;
  contributions: number;
  numEndValue: number;
  denEndValue: number;
  latestRatio: number | null;
  totalRelativeReturn: number | null;
  maxRelativeDrawdown: number | null;
  currentRelativeDrawdown: number | null;
  vsSma50: number | null;
  vsSma200: number | null;
  highRatio: number | null;
  lowRatio: number | null;
}

/**
 * Compute an apples-to-apples Sparplan wealth ratio (Num Sparplan Value ÷ Den Sparplan Value × 100)
 * where BOTH instruments receive identical monthly deposits on identical dates starting from the
 * later of startDate and both instruments' inception dates.
 */
export function computeSparplanRatioAnalysis(
  data: DashboardData,
  numId: string,
  denId: string,
  targetWeights: Record<string, number>,
  monthlyAmount: number,
  startDate: string,
  endDate: string,
  sparplanMode: SparplanRebalanceMode,
  periodicRebalance: RebalanceMode
): SparplanRatioAnalysis {
  const getInception = (id: string): string => {
    if (id === 'PORTFOLIO') {
      const starts = data.config.holdings
        .map((h) => data.inceptionDates[h.ticker])
        .filter((d): d is string => Boolean(d))
        .sort();
      return starts[starts.length - 1] ?? startDate;
    }
    return data.inceptionDates[id] ?? startDate;
  };

  const numInc = getInception(numId);
  const denInc = getInception(denId);
  const commonStart = [startDate, numInc, denInc].sort()[2];

  const runSide = (id: string): SparplanResult =>
    id === 'PORTFOLIO'
      ? simulatePortfolioSparplan(
          data.dates,
          data.prices,
          targetWeights,
          monthlyAmount,
          commonStart,
          endDate,
          sparplanMode,
          periodicRebalance
        )
      : simulateSingleSparplan(
          data.dates,
          data.prices[id] ?? [],
          monthlyAmount,
          commonStart,
          endDate
        );

  const numRes = runSide(numId);
  const denRes = runSide(denId);

  const ratio: (number | null)[] = [];
  for (let i = 0; i < numRes.dates.length; i++) {
    const a = numRes.values[i];
    const b = denRes.values[i];
    if (a != null && b != null && a > 0 && b > 0) {
      ratio.push(Number(((a / b) * 100).toFixed(3)));
    } else {
      ratio.push(null);
    }
  }

  const sma50 = computeFullSMA(ratio, 50);
  const sma200 = computeFullSMA(ratio, 200);

  const relativeDrawdown: (number | null)[] = [];
  let peak = -Infinity;
  let maxRelDD = 0;
  let curRelDD: number | null = null;
  let highRatio = -Infinity;
  let lowRatio = Infinity;
  let lastValidIdx: number | null = null;

  for (let i = 0; i < ratio.length; i++) {
    const v = ratio[i];
    if (v == null) {
      relativeDrawdown.push(null);
      continue;
    }
    lastValidIdx = i;
    if (v > peak) peak = v;
    if (v > highRatio) highRatio = v;
    if (v < lowRatio) lowRatio = v;
    const dd = (v / peak - 1) * 100;
    if (dd < maxRelDD) maxRelDD = dd;
    curRelDD = dd;
    relativeDrawdown.push(Number(dd.toFixed(2)));
  }

  const latestRatio = lastValidIdx != null ? ratio[lastValidIdx] : null;
  const latestSma50 = lastValidIdx != null ? sma50[lastValidIdx] : null;
  const latestSma200 = lastValidIdx != null ? sma200[lastValidIdx] : null;

  return {
    dates: numRes.dates,
    ratio,
    sma50,
    sma200,
    relativeDrawdown,
    effectiveStartDate: numRes.effectiveStartDate,
    effectiveEndDate: numRes.effectiveEndDate,
    contributions: Math.min(numRes.contributions, denRes.contributions),
    numEndValue: numRes.endValue,
    denEndValue: denRes.endValue,
    latestRatio: latestRatio != null ? Number(latestRatio.toFixed(2)) : null,
    totalRelativeReturn: latestRatio != null ? latestRatio / 100 - 1 : null,
    maxRelativeDrawdown: lastValidIdx != null ? maxRelDD / 100 : null,
    currentRelativeDrawdown: curRelDD != null ? curRelDD / 100 : null,
    vsSma50:
      latestRatio != null && latestSma50 != null && latestSma50 > 0
        ? latestRatio / latestSma50 - 1
        : null,
    vsSma200:
      latestRatio != null && latestSma200 != null && latestSma200 > 0
        ? latestRatio / latestSma200 - 1
        : null,
    highRatio: Number.isFinite(highRatio) ? Number(highRatio.toFixed(2)) : null,
    lowRatio: Number.isFinite(lowRatio) ? Number(lowRatio.toFixed(2)) : null,
  };
}

// ============================================================================
// Exact Client-Side Fama-French OLS Calculator (matches Python pipeline math)
// ============================================================================

function invertSmallMatrix(mat: number[][]): number[][] | null {
  const n = mat.length;
  const aug = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const a = Math.abs(aug[r][col]);
      if (a > maxAbs) {
        maxAbs = a;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-14) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const invP = 1 / aug[col][col];
    for (let c = 0; c < 2 * n; c++) aug[col][c] *= invP;

    for (let r = 0; r < n; r++) {
      if (r !== col) {
        const factor = aug[r][col];
        if (factor !== 0) {
          for (let c = 0; c < 2 * n; c++) aug[r][c] -= factor * aug[col][c];
        }
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

function logGamma(z: number): number {
  // Lanczos approximation (accurate to ~1e-14)
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (zm + i);
  const t = zm + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function studentTTwoTailedP(tStat: number, df: number): number {
  if (df <= 0 || !Number.isFinite(tStat)) return 1;
  const x = Math.abs(tStat);
  if (x > 40) return 0;

  const steps = 160;
  const h = x / steps;
  const norm = Math.exp(logGamma((df + 1) / 2) - logGamma(df / 2) - 0.5 * Math.log(df * Math.PI));
  const pdf = (u: number) => norm * Math.pow(1 + (u * u) / df, -(df + 1) / 2);

  let total = pdf(0) + pdf(x);
  for (let k = 1; k < steps; k++) {
    total += (k % 2 === 1 ? 4 : 2) * pdf(k * h);
  }
  const halfCdf = (h / 3) * total;
  return Math.max(0, Math.min(1, 1 - 2 * halfCdf));
}

/**
 * Run exact FX-aligned Fama-French OLS regression client-side on any daily EUR price series
 * (e.g. a live simulated custom portfolio) over [minMonth, maxMonth].
 */
export function runClientFamaFrenchRegression(
  dates: string[],
  eurSeries: (number | null)[],
  eurusd: (number | null)[] | undefined,
  monthlyFactors: Record<string, Record<string, number>> | undefined,
  factorNames: string[],
  minMonth: string,
  maxMonth?: string
): RegressionResult | null {
  if (!eurusd || !monthlyFactors) return null;

  // Compute month-end USD prices matching pipeline/fetch_data.py
  const monthLastUsd: Record<string, number> = {};
  for (let i = 0; i < dates.length; i++) {
    const p = eurSeries[i];
    const fx = eurusd[i];
    if (p == null || fx == null || p <= 0 || fx <= 0) continue;
    monthLastUsd[dates[i].slice(0, 7)] = p * fx;
  }

  const months = Object.keys(monthLastUsd).sort();
  const monthlyReturns: Record<string, number> = {};
  for (let i = 1; i < months.length; i++) {
    const prev = months[i - 1];
    const cur = months[i];
    const py = Number(prev.slice(0, 4));
    const pm = Number(prev.slice(5, 7));
    const cy = Number(cur.slice(0, 4));
    const cm = Number(cur.slice(5, 7));
    if (cy * 12 + cm - (py * 12 + pm) === 1) {
      monthlyReturns[cur] = monthLastUsd[cur] / monthLastUsd[prev] - 1;
    }
  }

  const commonMonths = Object.keys(monthlyReturns)
    .filter((ym) => ym in monthlyFactors && ym >= minMonth && (!maxMonth || ym <= maxMonth))
    .sort();

  const n = commonMonths.length;
  const k = factorNames.length;
  if (n < k + 6) return null;

  const p = k + 1;
  const xRows: number[][] = [];
  const yVec: number[] = [];
  for (const ym of commonMonths) {
    const f = monthlyFactors[ym];
    xRows.push([1, ...factorNames.map((fn) => f[fn])]);
    yVec.push(monthlyReturns[ym] - f.RF);
  }

  const xtx = Array.from({ length: p }, () => new Array(p).fill(0));
  const xty = new Array(p).fill(0);
  for (let r = 0; r < n; r++) {
    const row = xRows[r];
    const y = yVec[r];
    for (let i = 0; i < p; i++) {
      xty[i] += row[i] * y;
      const ri = row[i];
      for (let j = 0; j < p; j++) {
        xtx[i][j] += ri * row[j];
      }
    }
  }

  const xtxInv = invertSmallMatrix(xtx);
  if (!xtxInv) return null;

  const beta = Array.from({ length: p }, (_, i) => {
    let s = 0;
    for (let j = 0; j < p; j++) s += xtxInv[i][j] * xty[j];
    return s;
  });

  const yMean = yVec.reduce((a, b) => a + b, 0) / n;
  let sse = 0;
  let sst = 0;
  for (let r = 0; r < n; r++) {
    let pred = 0;
    for (let j = 0; j < p; j++) pred += beta[j] * xRows[r][j];
    const resid = yVec[r] - pred;
    sse += resid * resid;
    sst += (yVec[r] - yMean) ** 2;
  }

  const df = n - p;
  const sigma2 = df > 0 ? sse / df : 0;
  const r2 = sst > 0 ? 1 - sse / sst : 0;
  const adjR2 = df > 0 ? 1 - ((1 - r2) * (n - 1)) / df : r2;

  const se = Array.from({ length: p }, (_, i) => Math.sqrt(Math.max(0, sigma2 * xtxInv[i][i])));
  const tStats = beta.map((b, i) => (se[i] > 0 ? b / se[i] : 0));
  const pVals = tStats.map((t) => studentTTwoTailedP(t, df));

  const alphaMonthly = beta[0];
  const alphaAnnualized = alphaMonthly > -0.99 ? Math.pow(1 + alphaMonthly, 12) - 1 : -1;

  const loadings: Record<string, FactorLoading> = {};
  for (let i = 0; i < k; i++) {
    loadings[factorNames[i]] = {
      beta: Number(beta[i + 1].toFixed(4)),
      se: Number(se[i + 1].toFixed(4)),
      tStat: Number(tStats[i + 1].toFixed(2)),
      pValue: Number(pVals[i + 1].toFixed(4)),
    };
  }

  return {
    months: n,
    startMonth: commonMonths[0],
    endMonth: commonMonths[n - 1],
    alphaMonthly: Number(alphaMonthly.toFixed(6)),
    alphaAnnualized: Number(alphaAnnualized.toFixed(4)),
    alphaTStat: Number(tStats[0].toFixed(2)),
    alphaPValue: Number(pVals[0].toFixed(4)),
    r2: Number(r2.toFixed(4)),
    adjR2: Number(adjR2.toFixed(4)),
    residualVolAnnualized: Number((Math.sqrt(Math.max(0, sigma2)) * Math.sqrt(12)).toFixed(4)),
    loadings,
  };
}

