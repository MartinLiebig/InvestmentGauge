import { useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import type * as echarts from 'echarts';
import type { DashboardData, RatioPreset, RebalanceMode } from '../types';
import {
  buildInstrumentOptions,
  computeSparplanRatioAnalysis,
  fmtEur,
  fmtPct,
  getChartPalette,
  getInstrumentMeta,
  simulatePortfolioSparplan,
  simulateSingleSparplan,
  type SparplanRebalanceMode,
  type SparplanResult,
} from '../utils/analytics';
import { EChartBox } from './EChartBox';

interface SparplanTabProps {
  data: DashboardData;
  startDate: string;
  endDate: string;
  rebalance: RebalanceMode;
  primaryBenchmark: string;
  onPrimaryBenchmarkChange: (ticker: string) => void;
  isDark: boolean;
}

const AMOUNT_PRESETS = [1, 100, 500, 1000];
const DEFAULT_VISIBLE = ['EUNL.DE', 'VWCE.DE', 'V80A.DE', 'V60A.DE'];

type GridFilter = 'all' | 'portfolio' | 'lifestrategy' | 'sleeve' | 'ucits_factor';

export function SparplanTab({
  data,
  startDate,
  endDate,
  rebalance,
  primaryBenchmark,
  onPrimaryBenchmarkChange,
  isDark,
}: SparplanTabProps) {
  const [monthlyAmount, setMonthlyAmount] = useState<number>(1);
  const [sparplanMode, setSparplanMode] = useState<SparplanRebalanceMode>('cashflow');
  const [visibleBenchmarks, setVisibleBenchmarks] = useState<string[]>(DEFAULT_VISIBLE);

  // Chart toggles
  const [wealthLogScale, setWealthLogScale] = useState<boolean>(false);
  const [ratioLogScale, setRatioLogScale] = useState<boolean>(false);
  const [showSma50, setShowSma50] = useState<boolean>(true);
  const [showSma200, setShowSma200] = useState<boolean>(true);

  // Sparplan Ratio Explorer state
  const [ratioNum, setRatioNum] = useState<string>('PORTFOLIO');
  const [ratioDen, setRatioDen] = useState<string>(primaryBenchmark);
  const [gridFilter, setGridFilter] = useState<GridFilter>('all');

  const pal = useMemo(() => getChartPalette(isDark), [isDark]);
  const options = useMemo(() => buildInstrumentOptions(data), [data]);

  const targetWeights = useMemo(() => {
    const m: Record<string, number> = {};
    for (const h of data.config.holdings) m[h.ticker] = h.weight;
    return m;
  }, [data.config.holdings]);

  const mainBenchmarks = useMemo(
    () => data.config.benchmarks.filter((b) => b.group === 'core' || b.group === 'lifestrategy'),
    [data.config.benchmarks]
  );

  const ucitsFactors = useMemo(
    () => data.config.benchmarks.filter((b) => b.group === 'factor'),
    [data.config.benchmarks]
  );

  const refMeta = useMemo(
    () => getInstrumentMeta(data, primaryBenchmark),
    [data, primaryBenchmark]
  );
  const numMeta = useMemo(() => getInstrumentMeta(data, ratioNum), [data, ratioNum]);
  const denMeta = useMemo(() => getInstrumentMeta(data, ratioDen), [data, ratioDen]);

  const refInception = data.inceptionDates[primaryBenchmark] ?? startDate;
  const alignedRefStart = refInception > startDate ? refInception : startDate;

  // Full-window Portfolio Sparplan
  const pfSparplan = useMemo(
    () =>
      simulatePortfolioSparplan(
        data.dates,
        data.prices,
        targetWeights,
        monthlyAmount,
        startDate,
        endDate,
        sparplanMode,
        rebalance
      ),
    [data.dates, data.prices, targetWeights, monthlyAmount, startDate, endDate, sparplanMode, rebalance]
  );

  // Aligned Portfolio & Reference Benchmark Sparplans (identical deposit schedule)
  const pfAligned = useMemo(
    () =>
      alignedRefStart === startDate
        ? pfSparplan
        : simulatePortfolioSparplan(
            data.dates,
            data.prices,
            targetWeights,
            monthlyAmount,
            alignedRefStart,
            endDate,
            sparplanMode,
            rebalance
          ),
    [
      alignedRefStart,
      startDate,
      pfSparplan,
      data.dates,
      data.prices,
      targetWeights,
      monthlyAmount,
      endDate,
      sparplanMode,
      rebalance,
    ]
  );

  const refAligned = useMemo(
    () =>
      simulateSingleSparplan(
        data.dates,
        data.prices[primaryBenchmark] ?? [],
        monthlyAmount,
        alignedRefStart,
        endDate
      ),
    [data.dates, data.prices, primaryBenchmark, monthlyAmount, alignedRefStart, endDate]
  );

  // Main Sparplan Ratio Explorer computation
  const explorerRatio = useMemo(
    () =>
      computeSparplanRatioAnalysis(
        data,
        ratioNum,
        ratioDen,
        targetWeights,
        monthlyAmount,
        startDate,
        endDate,
        sparplanMode,
        rebalance
      ),
    [data, ratioNum, ratioDen, targetWeights, monthlyAmount, startDate, endDate, sparplanMode, rebalance]
  );

  const wealthDiff = pfAligned.endValue - refAligned.endValue;
  const wealthAdvPct = refAligned.endValue > 0 ? pfAligned.endValue / refAligned.endValue - 1 : null;
  const xirrSpread =
    pfAligned.xirr != null && refAligned.xirr != null ? pfAligned.xirr - refAligned.xirr : null;

  const toggleBench = (ticker: string) => {
    setVisibleBenchmarks((prev) =>
      prev.includes(ticker) ? prev.filter((t) => t !== ticker) : [...prev, ticker]
    );
  };

  // Chart 1: Cumulative Sparplan Wealth vs Invested Capital (with Log option)
  const { wealthOption, lateBenchNotes } = useMemo(() => {
    const late: string[] = [];
    const series: echarts.SeriesOption[] = [
      {
        name: 'Portfolio',
        type: 'line',
        data: pfSparplan.values,
        showSymbol: false,
        lineStyle: { width: 2.3, color: pal.portfolio },
        itemStyle: { color: pal.portfolio },
        z: 10,
      },
      {
        name: 'Invested Capital',
        type: 'line',
        step: 'end',
        data: pfSparplan.investedSeries,
        showSymbol: false,
        lineStyle: { width: 1.3, color: pal.refLine, type: 'dotted' },
        itemStyle: { color: pal.refLine },
      },
    ];

    for (const ticker of visibleBenchmarks) {
      const b = data.config.benchmarks.find((x) => x.ticker === ticker);
      if (!b) continue;
      const bRes = simulateSingleSparplan(
        data.dates,
        data.prices[ticker] ?? [],
        monthlyAmount,
        startDate,
        endDate
      );
      if (bRes.contributions < pfSparplan.contributions) {
        late.push(`${b.symbol}: ${bRes.contributions} buys (since ${bRes.effectiveStartDate})`);
      }
      series.push({
        name: b.shortName,
        type: 'line',
        data: bRes.values,
        showSymbol: false,
        lineStyle: {
          width: b.ticker === primaryBenchmark ? 2.0 : 1.4,
          color: b.color,
          type: b.group === 'lifestrategy' ? 'dashed' : 'solid',
        },
        itemStyle: { color: b.color },
      });
    }

    const option: echarts.EChartsCoreOption = {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? fmtEur(v, monthlyAmount < 10 ? 2 : 0) : '—',
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: pal.muted, fontSize: 11 },
        icon: 'rect',
        itemWidth: 12,
        itemHeight: 2,
      },
      grid: { left: 56, right: 16, top: 36, bottom: 46 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: pfSparplan.dates,
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          showMinLabel: true,
          showMaxLabel: true,
          hideOverlap: true,
        },
      },
      yAxis: {
        type: wealthLogScale ? 'log' : 'value',
        scale: wealthLogScale,
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          formatter: (val: number) =>
            `€${val >= 100 ? Math.round(val) : Number(val.toFixed(1))}`,
        },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      dataZoom: [
        { type: 'inside', start: 0, end: 100 },
        {
          type: 'slider',
          height: 16,
          bottom: 6,
          borderColor: pal.zoomBorder,
          backgroundColor: pal.zoomBg,
          fillerColor: pal.zoomFiller,
          textStyle: { color: pal.muted, fontSize: 10 },
        },
      ],
      series,
    };

    return { wealthOption: option, lateBenchNotes: late };
  }, [
    data,
    pfSparplan,
    visibleBenchmarks,
    monthlyAmount,
    startDate,
    endDate,
    primaryBenchmark,
    wealthLogScale,
    pal,
  ]);

  // Chart 2: Sparplan Ratio Explorer (Num Sparplan ÷ Den Sparplan × 100, with SMA50/200 & Log)
  const explorerRatioOption = useMemo<echarts.EChartsCoreOption>(() => {
    const isPos = (explorerRatio.totalRelativeReturn ?? 0) >= 0;
    const stroke = isPos ? pal.pos : pal.neg;

    const series: echarts.SeriesOption[] = [
      {
        name: `${numMeta.shortLabel} ÷ ${denMeta.shortLabel} (€${monthlyAmount}/mo)`,
        type: 'line',
        data: explorerRatio.ratio,
        showSymbol: false,
        lineStyle: { width: 2.2, color: stroke },
        itemStyle: { color: stroke },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: pal.refLine, type: 'dashed', width: 1 },
          label: { formatter: '100', color: pal.muted, fontSize: 10 },
          data: [{ yAxis: 100 }],
        },
      },
    ];

    if (showSma50) {
      series.push({
        name: 'SMA 50',
        type: 'line',
        data: explorerRatio.sma50,
        showSymbol: false,
        lineStyle: { width: 1.3, color: pal.sma50 },
        itemStyle: { color: pal.sma50 },
      });
    }
    if (showSma200) {
      series.push({
        name: 'SMA 200',
        type: 'line',
        data: explorerRatio.sma200,
        showSymbol: false,
        lineStyle: { width: 1.4, color: pal.sma200, type: 'dashed' },
        itemStyle: { color: pal.sma200 },
      });
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : '—'),
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: pal.muted, fontSize: 11 },
        icon: 'rect',
        itemWidth: 12,
        itemHeight: 2,
      },
      grid: { left: 48, right: 16, top: 34, bottom: 48 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: explorerRatio.dates,
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          showMinLabel: true,
          showMaxLabel: true,
          hideOverlap: true,
        },
      },
      yAxis: {
        type: ratioLogScale ? 'log' : 'value',
        scale: true,
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          formatter: (val: number) => val.toFixed(0),
        },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      dataZoom: [
        { type: 'inside', start: 0, end: 100 },
        {
          type: 'slider',
          height: 16,
          bottom: 6,
          borderColor: pal.zoomBorder,
          backgroundColor: pal.zoomBg,
          fillerColor: pal.zoomFiller,
          textStyle: { color: pal.muted, fontSize: 10 },
        },
      ],
      series,
    };
  }, [
    explorerRatio,
    numMeta.shortLabel,
    denMeta.shortLabel,
    monthlyAmount,
    showSma50,
    showSma200,
    ratioLogScale,
    pal,
  ]);

  const relDrawdownOption = useMemo<echarts.EChartsCoreOption>(() => {
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? `${v.toFixed(2)}%` : '—'),
      },
      grid: { left: 48, right: 16, top: 10, bottom: 24 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: explorerRatio.dates,
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          showMinLabel: true,
          showMaxLabel: true,
          hideOverlap: true,
        },
      },
      yAxis: {
        type: 'value',
        max: 0,
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          formatter: '{value}%',
        },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      series: [
        {
          name: 'Sparplan Relative Drawdown',
          type: 'line',
          data: explorerRatio.relativeDrawdown,
          showSymbol: false,
          lineStyle: { width: 1.4, color: pal.neg },
          itemStyle: { color: pal.neg },
          areaStyle: { color: isDark ? 'rgba(224,82,82,0.14)' : 'rgba(185,28,28,0.10)' },
        },
      ],
    };
  }, [explorerRatio.dates, explorerRatio.relativeDrawdown, pal, isDark]);

  // Precompute all 19 Sparplan Ratio Matrix cards
  const presetCards = useMemo(() => {
    return data.config.ratioPresets.map((preset) => {
      const res = computeSparplanRatioAnalysis(
        data,
        preset.numerator,
        preset.denominator,
        targetWeights,
        monthlyAmount,
        startDate,
        endDate,
        sparplanMode,
        rebalance
      );
      return { preset, res };
    });
  }, [data, targetWeights, monthlyAmount, startDate, endDate, sparplanMode, rebalance]);

  const filteredCards = useMemo(
    () =>
      gridFilter === 'all'
        ? presetCards
        : presetCards.filter((c) => c.preset.category === gridFilter),
    [presetCards, gridFilter]
  );

  // Clean Sparplan Scorecard (NO Lump-Sum columns)
  const scorecardGroups = useMemo(() => {
    const buildRow = (
      id: string,
      symbol: string,
      name: string,
      color: string,
      isPortfolio = false
    ) => {
      const res: SparplanResult = isPortfolio
        ? pfSparplan
        : simulateSingleSparplan(
            data.dates,
            data.prices[id] ?? [],
            monthlyAmount,
            startDate,
            endDate
          );

      let pfVsInst: number | null = null;
      if (!isPortfolio) {
        const pair = computeSparplanRatioAnalysis(
          data,
          'PORTFOLIO',
          id,
          targetWeights,
          monthlyAmount,
          startDate,
          endDate,
          sparplanMode,
          rebalance
        );
        pfVsInst = pair.totalRelativeReturn;
      }

      return { id, symbol, name, color, res, pfVsInst, isPortfolio };
    };

    return [
      {
        title: 'Portfolio',
        rows: [
          buildRow('PORTFOLIO', 'PORTFOLIO', 'My Multi-Factor Portfolio', pal.portfolio, true),
        ],
      },
      {
        title: 'Core & Vanguard LifeStrategy Benchmarks',
        rows: mainBenchmarks.map((b) => buildRow(b.ticker, b.symbol, b.shortName, b.color)),
      },
      {
        title: 'Portfolio Constituents (Single-ETF Sparplan)',
        rows: data.config.holdings.map((h) => buildRow(h.ticker, h.symbol, h.role, h.color)),
      },
      {
        title: 'UCITS Single-Factor ETFs (MSCI World)',
        rows: ucitsFactors.map((b) =>
          buildRow(b.ticker, b.symbol, b.factorTag ?? b.shortName, b.color)
        ),
      },
    ];
  }, [
    data,
    pfSparplan,
    monthlyAmount,
    startDate,
    endDate,
    targetWeights,
    sparplanMode,
    rebalance,
    mainBenchmarks,
    ucitsFactors,
    pal.portfolio,
  ]);

  const groupedOptions = useMemo(() => {
    const groups: Record<string, typeof options> = {};
    for (const o of options) {
      if (!groups[o.group]) groups[o.group] = [];
      groups[o.group].push(o);
    }
    return groups;
  }, [options]);

  const tone = (v?: number | null) =>
    v == null ? 'text-mut' : v >= 0 ? 'text-pos' : 'text-neg';

  const eurDigits = monthlyAmount < 10 ? 2 : 0;

  return (
    <div className="space-y-5">
      {/* Sparplan Controls Bar */}
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
              Monthly
            </span>
            {AMOUNT_PRESETS.map((amt) => (
              <button
                key={amt}
                onClick={() => setMonthlyAmount(amt)}
                className={`px-2 py-0.5 font-mono text-[10px] ${
                  monthlyAmount === amt ? 'btn-flat-active font-semibold' : 'btn-flat'
                }`}
              >
                €{amt}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={100000}
              step={1}
              value={monthlyAmount}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) setMonthlyAmount(v);
              }}
              className="input-flat w-20 px-1.5 py-0.5 font-mono text-[11px]"
              title="Monthly contribution in EUR"
            />
          </div>

          <span className="hidden h-4 w-px bg-[var(--border-main)] sm:inline-block" />

          <div className="flex items-center gap-1">
            <span className="mr-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
              DCA Mode
            </span>
            {(
              [
                ['cashflow', 'Cashflow Rebal (No Sell)'],
                ['periodic', 'Target Split + Rebal'],
                ['none', 'Target Split Only'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                onClick={() => setSparplanMode(mode)}
                className={`px-2 py-0.5 font-mono text-[10px] ${
                  sparplanMode === mode ? 'btn-flat-active font-semibold' : 'btn-flat'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
            Ref Bench
          </span>
          <select
            value={primaryBenchmark}
            onChange={(e) => {
              onPrimaryBenchmarkChange(e.target.value);
              if (ratioNum === 'PORTFOLIO') setRatioDen(e.target.value);
            }}
            className="input-flat px-2 py-0.5 font-mono text-[11px]"
          >
            {mainBenchmarks.map((b) => (
              <option key={b.ticker} value={b.ticker}>
                {b.shortName} ({b.symbol})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Pure Sparplan KPI Ledger Strip */}
      <div className="panel grid grid-cols-2 divide-y divide-[var(--border-subtle)] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        <div className="px-3.5 py-2.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
            Total Invested
          </div>
          <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink">
            {fmtEur(pfAligned.totalInvested, eurDigits)}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-mut">
            {pfAligned.contributions} buys · since {pfAligned.effectiveStartDate ?? '—'}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
            Portfolio Value
          </div>
          <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink">
            {fmtEur(pfAligned.endValue, eurDigits)}
          </div>
          <div className={`mt-0.5 font-mono text-[10px] tabular-nums ${tone(pfAligned.totalGain)}`}>
            {fmtEur(pfAligned.totalGain, eurDigits, true)} ({fmtPct(pfAligned.gainOnInvested, 1, true)})
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
            {refMeta.symbol} Value
          </div>
          <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink">
            {fmtEur(refAligned.endValue, eurDigits)}
          </div>
          <div className={`mt-0.5 font-mono text-[10px] tabular-nums ${tone(wealthDiff)}`}>
            PF Δ: {fmtEur(wealthDiff, eurDigits, true)}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
            Wealth Ratio (÷ {refMeta.symbol})
          </div>
          <div className={`mt-1 font-mono text-[16px] font-semibold tabular-nums ${tone(wealthAdvPct)}`}>
            {wealthAdvPct != null ? ((1 + wealthAdvPct) * 100).toFixed(2) : '—'}
          </div>
          <div className={`mt-0.5 font-mono text-[10px] tabular-nums ${tone(wealthAdvPct)}`}>
            {fmtPct(wealthAdvPct, 2, true)} end wealth
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
            Portfolio XIRR
          </div>
          <div className={`mt-1 font-mono text-[16px] font-semibold tabular-nums ${tone(pfAligned.xirr)}`}>
            {fmtPct(pfAligned.xirr, 2, true)}
          </div>
          <div className={`mt-0.5 font-mono text-[10px] tabular-nums ${tone(xirrSpread)}`}>
            vs {refMeta.symbol}: {fmtPct(xirrSpread, 2, true)}/yr
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
            Max Drawdown (Value)
          </div>
          <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-neg">
            {fmtPct(pfAligned.maxDrawdownOnValue, 2)}
          </div>
          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-mut">
            {refMeta.symbol}: {fmtPct(refAligned.maxDrawdownOnValue, 2)}
          </div>
        </div>
      </div>

      {/* Chart 1: Cumulative Sparplan Wealth (with Log toggle) */}
      <div className="panel p-4">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
              Monthly Savings Plan (€{monthlyAmount}/mo) — Cumulative Wealth
            </h2>
            <p className="text-[11px] text-mut">
              €{monthlyAmount} invested on the 1st trading day of each month · dotted line = cumulative cash paid in
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {mainBenchmarks.map((b) => {
              const on = visibleBenchmarks.includes(b.ticker);
              return (
                <button
                  key={b.ticker}
                  onClick={() => toggleBench(b.ticker)}
                  className={`flex items-center gap-1.5 px-1.5 py-0.5 font-mono text-[10px] ${
                    on ? 'btn-flat-active' : 'btn-flat border-transparent bg-transparent text-mut'
                  }`}
                >
                  <span
                    className="h-2.5 w-[2px]"
                    style={{ backgroundColor: on ? b.color : '#525252' }}
                  />
                  {b.symbol}
                </button>
              );
            })}
            <span className="mx-0.5 h-3.5 w-px bg-[var(--border-main)]" />
            <button
              onClick={() => setWealthLogScale((v) => !v)}
              className={`px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                wealthLogScale ? 'btn-flat-active font-semibold' : 'btn-flat text-mut'
              }`}
            >
              Log
            </button>
          </div>
        </div>

        <EChartBox option={wealthOption} height={330} />

        {lateBenchNotes.length > 0 && (
          <p className="mt-2 border-t border-hairline-subtle pt-2 font-mono text-[10px] text-mut">
            Note: Later-launched ETFs accumulate fewer monthly buys on this window ({lateBenchNotes.join(', ')}).
            All Sparplan Ratio charts below automatically align both instruments to identical deposit dates.
          </p>
        )}
      </div>

      {/* Sparplan Ratio Explorer (Main Feature!) */}
      <div className="panel p-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-3.5">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
                Sparplan Numerator
              </label>
              <select
                value={ratioNum}
                onChange={(e) => setRatioNum(e.target.value)}
                className="input-flat px-2.5 py-1 text-xs font-medium"
              >
                {Object.entries(groupedOptions).map(([grp, list]) => (
                  <optgroup key={grp} label={grp}>
                    {list.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <button
              title="Swap Numerator & Denominator"
              onClick={() => {
                setRatioNum(ratioDen);
                setRatioDen(ratioNum);
              }}
              className="input-flat flex h-[28px] w-8 items-center justify-center text-sec hover:text-ink"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>

            <div>
              <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
                Sparplan Denominator
              </label>
              <select
                value={ratioDen}
                onChange={(e) => setRatioDen(e.target.value)}
                className="input-flat px-2.5 py-1 text-xs font-medium"
              >
                {Object.entries(groupedOptions).map(([grp, list]) => (
                  <optgroup key={grp} label={grp}>
                    {list.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              onClick={() => setShowSma50((v) => !v)}
              className={`flex items-center gap-1.5 px-2 py-1 font-mono text-[10px] uppercase ${
                showSma50 ? 'btn-flat-active font-semibold' : 'btn-flat text-mut'
              }`}
            >
              <span
                className="h-2.5 w-[2px]"
                style={{ backgroundColor: showSma50 ? pal.sma50 : '#525252' }}
              />
              SMA 50
            </button>
            <button
              onClick={() => setShowSma200((v) => !v)}
              className={`flex items-center gap-1.5 px-2 py-1 font-mono text-[10px] uppercase ${
                showSma200 ? 'btn-flat-active font-semibold' : 'btn-flat text-mut'
              }`}
            >
              <span
                className="h-2.5 w-[2px]"
                style={{ backgroundColor: showSma200 ? pal.sma200 : '#525252' }}
              />
              SMA 200
            </button>
            <button
              onClick={() => setRatioLogScale((v) => !v)}
              className={`px-2 py-1 font-mono text-[10px] uppercase ${
                ratioLogScale ? 'btn-flat-active font-semibold' : 'btn-flat text-mut'
              }`}
            >
              Log
            </button>
          </div>
        </div>

        {/* Sparplan Ratio Stats Strip */}
        <div className="mb-3 grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-b border-hairline sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          <div className="px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
              Sparplan Ratio
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink">
              {explorerRatio.latestRatio != null ? explorerRatio.latestRatio.toFixed(2) : '—'}
            </div>
            <div className="font-mono text-[10px] text-mut">
              {explorerRatio.contributions} equal buys · {explorerRatio.effectiveStartDate ?? '—'}
            </div>
          </div>
          <div className="px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
              Ending Wealth Δ
            </div>
            <div
              className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${tone(explorerRatio.totalRelativeReturn)}`}
            >
              {fmtPct(explorerRatio.totalRelativeReturn, 2, true)}
            </div>
            <div className="font-mono text-[10px] text-mut">
              {fmtEur(explorerRatio.numEndValue, eurDigits)} vs{' '}
              {fmtEur(explorerRatio.denEndValue, eurDigits)}
            </div>
          </div>
          <div className="px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-mut">vs 50D SMA</div>
            <div
              className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${tone(explorerRatio.vsSma50)}`}
            >
              {fmtPct(explorerRatio.vsSma50, 2, true)}
            </div>
            <div className="font-mono text-[10px] text-mut">Short-term trend</div>
          </div>
          <div className="px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-mut">vs 200D SMA</div>
            <div
              className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${tone(explorerRatio.vsSma200)}`}
            >
              {fmtPct(explorerRatio.vsSma200, 2, true)}
            </div>
            <div className="font-mono text-[10px] text-mut">Long-term trend</div>
          </div>
          <div className="px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
              Max Relative DD
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-neg">
              {fmtPct(explorerRatio.maxRelativeDrawdown, 2)}
            </div>
            <div className="font-mono text-[10px] text-mut">
              Current: {fmtPct(explorerRatio.currentRelativeDrawdown, 2)}
            </div>
          </div>
          <div className="px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-mut">Range</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink">
              {explorerRatio.lowRatio != null && explorerRatio.highRatio != null
                ? `${explorerRatio.lowRatio.toFixed(1)} – ${explorerRatio.highRatio.toFixed(1)}`
                : '—'}
            </div>
            <div className="font-mono text-[10px] text-mut">Min / Max (Base 100)</div>
          </div>
        </div>

        <EChartBox option={explorerRatioOption} height={330} />

        <div className="mt-3 border-t border-hairline-subtle pt-2.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
              Sparplan Relative Drawdown ({numMeta.shortLabel} ÷ {denMeta.shortLabel} from peak)
            </span>
          </div>
          <EChartBox option={relDrawdownOption} height={130} />
        </div>
      </div>

      {/* Sparplan Ratio Matrix (Small Multiples Grid!) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
              Sparplan Ratio Matrix (€{monthlyAmount}/mo Wealth Ratios)
            </h2>
            <p className="text-[11px] text-mut">
              Equal monthly deposit ratios (100 baseline + 200D SMA). Click any panel to load into
              the Sparplan Ratio Explorer above.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['all', `All (${presetCards.length})`],
                ['portfolio', 'Core'],
                ['lifestrategy', 'LifeStrategy'],
                ['sleeve', 'Sleeves'],
                ['ucits_factor', 'UCITS Factors'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setGridFilter(key)}
                className={`px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide ${
                  gridFilter === key ? 'btn-flat-active font-semibold' : 'btn-flat'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {filteredCards.map(({ preset, res }) => (
            <SparplanRatioMiniCard
              key={preset.id}
              preset={preset}
              dates={res.dates}
              ratio={res.ratio}
              sma200={res.sma200}
              totalRel={res.totalRelativeReturn}
              vsSma200={res.vsSma200}
              effectiveStart={res.effectiveStartDate}
              contributions={res.contributions}
              isSelected={preset.numerator === ratioNum && preset.denominator === ratioDen}
              isDark={isDark}
              onClick={() => {
                setRatioNum(preset.numerator);
                setRatioDen(preset.denominator);
              }}
            />
          ))}
        </div>
      </div>

      {/* Pure Sparplan Scorecard Table */}
      <div className="panel overflow-hidden">
        <div className="border-b border-hairline px-4 py-2.5">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
            Savings Plan Scorecard (€{monthlyAmount}/month)
          </h2>
          <p className="mt-0.5 text-[11px] text-mut">
            XIRR = money-weighted annualized return. Click any row to load Portfolio ÷ Instrument in
            the Sparplan Ratio Explorer.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed border-collapse text-left text-xs">
            <colgroup>
              <col style={{ width: '27%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '9.5%' }} />
              <col style={{ width: '9.5%' }} />
              <col style={{ width: '9.5%' }} />
              <col style={{ width: '8.5%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '9.5%' }} />
              <col style={{ width: '10.5%' }} />
            </colgroup>
            <thead>
              <tr className="border-b border-hairline bg-[var(--bg-subtle)] font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
                <th className="py-2 pl-4 pr-2">Instrument</th>
                <th className="px-2 py-2 text-right">Buys</th>
                <th className="px-2 py-2 text-right">Invested</th>
                <th className="px-2 py-2 text-right">End Value</th>
                <th className="px-2 py-2 text-right">Gain (€)</th>
                <th className="px-2 py-2 text-right">Gain (%)</th>
                <th className="px-2 py-2 text-right">XIRR (Ann.)</th>
                <th className="px-2 py-2 text-right">Max DD</th>
                <th className="py-2 pl-2 pr-4 text-right">PF ÷ Inst</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {scorecardGroups.map((grp) => (
                <ScorecardSection
                  key={grp.title}
                  title={grp.title}
                  rows={grp.rows}
                  eurDigits={eurDigits}
                  tone={tone}
                  onSelect={(id) => {
                    if (id !== 'PORTFOLIO') {
                      setRatioNum('PORTFOLIO');
                      setRatioDen(id);
                    }
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SparplanRatioMiniCard({
  preset,
  dates,
  ratio,
  sma200,
  totalRel,
  vsSma200,
  effectiveStart,
  contributions,
  isSelected,
  isDark,
  onClick,
}: {
  preset: RatioPreset;
  dates: string[];
  ratio: (number | null)[];
  sma200: (number | null)[];
  totalRel: number | null;
  vsSma200: number | null;
  effectiveStart: string | null;
  contributions: number;
  isSelected: boolean;
  isDark: boolean;
  onClick: () => void;
}) {
  const pal = useMemo(() => getChartPalette(isDark), [isDark]);
  const isPos = (totalRel ?? 0) >= 0;
  const stroke = isPos ? pal.pos : pal.neg;

  const option = useMemo<echarts.EChartsCoreOption>(
    () => ({
      backgroundColor: 'transparent',
      animation: false,
      grid: { left: 34, right: 6, top: 8, bottom: 18 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : '—'),
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: dates,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: pal.muted,
          fontSize: 9,
          fontFamily: 'IBM Plex Mono, monospace',
          showMinLabel: true,
          showMaxLabel: true,
          hideOverlap: true,
        },
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: pal.muted, fontSize: 9, fontFamily: 'IBM Plex Mono, monospace' },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      series: [
        {
          name: 'Sparplan Ratio',
          type: 'line',
          data: ratio,
          showSymbol: false,
          lineStyle: { width: 1.7, color: stroke },
          markLine: {
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { color: pal.refLine, type: 'dashed', width: 1 },
            data: [{ yAxis: 100 }],
          },
        },
        {
          name: 'SMA 200',
          type: 'line',
          data: sma200,
          showSymbol: false,
          lineStyle: { width: 1.1, color: pal.sma200, type: 'dashed' },
        },
      ],
    }),
    [dates, ratio, sma200, stroke, pal]
  );

  return (
    <div
      onClick={onClick}
      className={`panel cursor-pointer p-3 transition-colors ${
        isSelected
          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
          : 'hover:border-[var(--border-strong)]'
      }`}
    >
      <div className="mb-1 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-ink">{preset.label}</div>
          <div className="truncate text-[10px] text-mut">{preset.subtitle}</div>
        </div>
        <span
          className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
            isPos ? 'text-pos' : 'text-neg'
          }`}
        >
          {fmtPct(totalRel, 1, true)}
        </span>
      </div>

      <EChartBox option={option} height={135} />

      <div className="mt-1 flex items-center justify-between border-t border-hairline-subtle pt-1 font-mono text-[10px] text-mut">
        <span>
          {contributions} buys · {effectiveStart ?? '—'}
        </span>
        <span>
          vs 200D:{' '}
          <span
            className={vsSma200 == null ? 'text-mut' : vsSma200 >= 0 ? 'text-pos' : 'text-neg'}
          >
            {fmtPct(vsSma200, 1, true)}
          </span>
        </span>
      </div>
    </div>
  );
}

function ScorecardSection({
  title,
  rows,
  eurDigits,
  tone,
  onSelect,
}: {
  title: string;
  rows: {
    id: string;
    symbol: string;
    name: string;
    color: string;
    res: SparplanResult;
    pfVsInst: number | null;
    isPortfolio: boolean;
  }[];
  eurDigits: number;
  tone: (v?: number | null) => string;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      <tr className="border-y border-hairline bg-[var(--bg-subtle)]/70">
        <td
          colSpan={9}
          className="px-4 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-mut"
        >
          {title}
        </td>
      </tr>
      {rows.map((r) => (
        <tr
          key={r.id}
          onClick={() => onSelect(r.id)}
          className={`border-b border-hairline-subtle ${
            r.isPortfolio
              ? 'bg-[var(--accent-soft)] font-medium'
              : 'cursor-pointer hover:bg-[var(--bg-hover)]'
          }`}
        >
          <td className="py-2 pl-4 pr-2">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <span className="h-3.5 w-[2px] shrink-0" style={{ backgroundColor: r.color }} />
              <div className="min-w-0 truncate">
                <span className="font-mono text-xs font-semibold text-ink">{r.symbol}</span>
                <span className="ml-1.5 text-[11px] text-sec">{r.name}</span>
              </div>
            </div>
          </td>
          <td className="px-2 py-2 text-right font-mono text-[11px] text-mut">
            {r.res.contributions}
          </td>
          <td className="px-2 py-2 text-right font-mono text-[11px] text-sec">
            {fmtEur(r.res.totalInvested, eurDigits)}
          </td>
          <td className="px-2 py-2 text-right font-mono text-[11px] font-semibold text-ink">
            {fmtEur(r.res.endValue, eurDigits)}
          </td>
          <td className={`px-2 py-2 text-right font-mono text-[11px] ${tone(r.res.totalGain)}`}>
            {fmtEur(r.res.totalGain, eurDigits, true)}
          </td>
          <td className={`px-2 py-2 text-right font-mono text-[11px] ${tone(r.res.gainOnInvested)}`}>
            {fmtPct(r.res.gainOnInvested, 1, true)}
          </td>
          <td className={`px-2 py-2 text-right font-mono text-[11px] font-semibold ${tone(r.res.xirr)}`}>
            {fmtPct(r.res.xirr, 2, true)}
          </td>
          <td className="px-2 py-2 text-right font-mono text-[11px] text-neg">
            {fmtPct(r.res.maxDrawdownOnValue, 2)}
          </td>
          <td className="py-2 pl-2 pr-4 text-right font-mono text-[11px]">
            {r.isPortfolio ? (
              <span className="text-mut">Base</span>
            ) : (
              <span className={`font-semibold ${tone(r.pfVsInst)}`}>
                {fmtPct(r.pfVsInst, 2, true)}
              </span>
            )}
          </td>
        </tr>
      ))}
    </>
  );
}
