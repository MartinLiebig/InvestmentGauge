import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import type { DashboardData, RebalanceMode } from '../types';
import {
  computeRatioAnalysis,
  fmtEur,
  fmtPct,
  getChartPalette,
  getInstrumentMeta,
  getSeriesById,
  simulatePortfolio,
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

  const pal = useMemo(() => getChartPalette(isDark), [isDark]);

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

  // Determine aligned start date between Portfolio and Reference Benchmark (fair equal deposits!)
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

  // Aligned Portfolio & Reference Benchmark Sparplans (guaranteed identical monthly buy dates)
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

  // Lump-Sum ratio over the exact same aligned window for direct DCA vs Lump-Sum comparison
  const lumpSumPortfolio = useMemo(
    () =>
      simulatePortfolio(
        data.dates,
        data.prices,
        targetWeights,
        sparplanMode === 'periodic' ? rebalance : 'none'
      ),
    [data.dates, data.prices, targetWeights, sparplanMode, rebalance]
  );

  const lumpSumRatio = useMemo(
    () =>
      computeRatioAnalysis(
        data.dates,
        lumpSumPortfolio,
        getSeriesById(data, primaryBenchmark, lumpSumPortfolio),
        alignedRefStart,
        endDate
      ),
    [data, lumpSumPortfolio, primaryBenchmark, alignedRefStart, endDate]
  );

  // Sparplan Ratio series: (Portfolio Sparplan Value / Reference Benchmark Sparplan Value) * 100
  const sparplanRatioSeries = useMemo(() => {
    const out: (number | null)[] = [];
    for (let i = 0; i < pfAligned.dates.length; i++) {
      const a = pfAligned.values[i];
      const b = refAligned.values[i];
      if (a != null && b != null && b > 0) {
        out.push(Number(((a / b) * 100).toFixed(3)));
      } else {
        out.push(null);
      }
    }
    return out;
  }, [pfAligned.dates, pfAligned.values, refAligned.values]);

  const latestSparplanRatio = useMemo(() => {
    for (let i = sparplanRatioSeries.length - 1; i >= 0; i--) {
      if (sparplanRatioSeries[i] != null) return sparplanRatioSeries[i];
    }
    return null;
  }, [sparplanRatioSeries]);

  const wealthDiff = pfAligned.endValue - refAligned.endValue;
  const wealthAdvPct = refAligned.endValue > 0 ? pfAligned.endValue / refAligned.endValue - 1 : null;
  const dcaMinusLs =
    pfAligned.xirr != null && pfAligned.twrrCagr != null
      ? pfAligned.xirr - pfAligned.twrrCagr
      : null;
  const xirrSpread =
    pfAligned.xirr != null && refAligned.xirr != null ? pfAligned.xirr - refAligned.xirr : null;

  const toggleBench = (ticker: string) => {
    setVisibleBenchmarks((prev) =>
      prev.includes(ticker) ? prev.filter((t) => t !== ticker) : [...prev, ticker]
    );
  };

  // Chart 1: Cumulative Sparplan Value vs Invested Capital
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
        type: 'value',
        scale: false,
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          formatter: (val: number) => `€${val}`,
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
  }, [data, pfSparplan, visibleBenchmarks, monthlyAmount, startDate, endDate, primaryBenchmark, pal]);

  // Chart 2: Sparplan Ratio vs Lump-Sum Ratio Overlay
  const ratioCompareOption = useMemo<echarts.EChartsCoreOption>(() => {
    const isPos = (wealthAdvPct ?? 0) >= 0;
    const spColor = isPos ? pal.pos : pal.neg;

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
      grid: { left: 48, right: 16, top: 36, bottom: 26 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: pfAligned.dates,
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
        scale: true,
        axisLabel: { color: pal.muted, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      series: [
        {
          name: `Sparplan Ratio (€${monthlyAmount}/mo PF ÷ ${refMeta.symbol})`,
          type: 'line',
          data: sparplanRatioSeries,
          showSymbol: false,
          lineStyle: { width: 2.3, color: spColor },
          itemStyle: { color: spColor },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: pal.refLine, type: 'dashed', width: 1 },
            label: { formatter: '100', color: pal.muted, fontSize: 10 },
            data: [{ yAxis: 100 }],
          },
        },
        {
          name: `Lump-Sum Ratio (PF ÷ ${refMeta.symbol})`,
          type: 'line',
          data: lumpSumRatio.indexedRatio,
          showSymbol: false,
          lineStyle: { width: 1.5, color: pal.sma50, type: 'dashed' },
          itemStyle: { color: pal.sma50 },
        },
      ],
    };
  }, [
    pfAligned.dates,
    sparplanRatioSeries,
    lumpSumRatio.indexedRatio,
    monthlyAmount,
    refMeta.symbol,
    wealthAdvPct,
    pal,
  ]);

  // Scorecard rows grouped cleanly
  const scorecardGroups = useMemo(() => {
    const buildSingleRow = (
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

      // Fair apples-to-apples PF ÷ Instrument ratio using aligned start date
      let pfVsInst: number | null = null;
      if (!isPortfolio) {
        const instStart = data.inceptionDates[id] ?? startDate;
        const commonStart = instStart > startDate ? instStart : startDate;
        const pfSame =
          commonStart === startDate
            ? pfSparplan
            : simulatePortfolioSparplan(
                data.dates,
                data.prices,
                targetWeights,
                monthlyAmount,
                commonStart,
                endDate,
                sparplanMode,
                rebalance
              );
        const instSame =
          commonStart === startDate
            ? res
            : simulateSingleSparplan(
                data.dates,
                data.prices[id] ?? [],
                monthlyAmount,
                commonStart,
                endDate
              );
        if (instSame.endValue > 0) {
          pfVsInst = pfSame.endValue / instSame.endValue - 1;
        }
      }

      const dcaDiff =
        res.xirr != null && res.twrrCagr != null ? res.xirr - res.twrrCagr : null;

      return { id, symbol, name, color, res, dcaDiff, pfVsInst, isPortfolio };
    };

    return [
      {
        title: 'Portfolio',
        rows: [
          buildSingleRow('PORTFOLIO', 'PORTFOLIO', 'My Multi-Factor Portfolio', pal.portfolio, true),
        ],
      },
      {
        title: 'Core & Vanguard LifeStrategy Benchmarks',
        rows: mainBenchmarks.map((b) =>
          buildSingleRow(b.ticker, b.symbol, b.shortName, b.color)
        ),
      },
      {
        title: 'Portfolio Constituents (Single-ETF Sparplan)',
        rows: data.config.holdings.map((h) =>
          buildSingleRow(h.ticker, h.symbol, h.role, h.color)
        ),
      },
      {
        title: 'UCITS Single-Factor ETFs (MSCI World)',
        rows: ucitsFactors.map((b) =>
          buildSingleRow(b.ticker, b.symbol, b.factorTag ?? b.shortName, b.color)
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
              title="Custom monthly savings plan contribution in EUR"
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
            Ref
          </span>
          <select
            value={primaryBenchmark}
            onChange={(e) => onPrimaryBenchmarkChange(e.target.value)}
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

      {/* Sparplan KPI Ledger Strip */}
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
            PF Δ: {fmtEur(wealthDiff, eurDigits, true)} ({fmtPct(wealthAdvPct, 2, true)})
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
            Sparplan XIRR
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
            Lump-Sum CAGR
          </div>
          <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink">
            {fmtPct(pfAligned.twrrCagr, 2, true)}
          </div>
          <div className={`mt-0.5 font-mono text-[10px] tabular-nums ${tone(dcaMinusLs)}`}>
            DCA − LS: {fmtPct(dcaMinusLs, 2, true)}/yr
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-mut">
            DCA vs. LS Ratio
          </div>
          <div className={`mt-1 font-mono text-[16px] font-semibold tabular-nums ${tone(wealthAdvPct)}`}>
            {latestSparplanRatio != null ? latestSparplanRatio.toFixed(2) : '—'}
          </div>
          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-mut">
            Lump-Sum Idx:{' '}
            {lumpSumRatio.latestIndexed != null ? lumpSumRatio.latestIndexed.toFixed(2) : '—'}
          </div>
        </div>
      </div>

      {/* Main Charts: Cumulative Sparplan Wealth + DCA vs Lump-Sum Ratio */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="panel p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
                Monthly Savings Plan (€{monthlyAmount}/mo) — Cumulative Wealth
              </h2>
              <p className="text-[11px] text-mut">
                Invested on the 1st trading day of each month · dotted line = cumulative cash paid in
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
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
            </div>
          </div>

          <EChartBox option={wealthOption} height={335} />

          {lateBenchNotes.length > 0 && (
            <p className="mt-2 border-t border-hairline-subtle pt-2 font-mono text-[10px] text-mut">
              Note: Later-launched ETFs accumulate fewer monthly buys on this window ({lateBenchNotes.join(', ')}).
              Ratio chart &amp; KPIs on the right align both series to identical deposit dates.
            </p>
          )}
        </div>

        <div className="panel p-4 lg:col-span-5">
          <div className="mb-3">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
              Sparplan Ratio vs. Lump-Sum Ratio · PF ÷ {refMeta.symbol}
            </h2>
            <p className="text-[11px] text-mut">
              Solid = €{monthlyAmount}/mo wealth ratio · Dashed = €100 lump-sum ratio · Aligned from{' '}
              <span className="font-mono">{pfAligned.effectiveStartDate ?? '—'}</span>
            </p>
          </div>

          <EChartBox option={ratioCompareOption} height={335} />

          <p className="mt-2 border-t border-hairline-subtle pt-2 text-[11px] text-mut">
            When the solid line sits above the dashed line, regular monthly investing improved your
            relative outcome vs. {refMeta.shortLabel} compared to a lump sum (buying factor/leverage
            dips).
          </p>
        </div>
      </div>

      {/* Sparplan Scorecard Table */}
      <div className="panel overflow-hidden">
        <div className="border-b border-hairline px-4 py-2.5">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
            Savings Plan Scorecard (€{monthlyAmount}/month) — XIRR vs. Lump-Sum CAGR
          </h2>
          <p className="mt-0.5 text-[11px] text-mut">
            XIRR is the money-weighted annualized return of monthly deposits. DCA − LS isolates the
            savings-plan timing effect. PF ÷ Bench compares equal deposit schedules.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] table-fixed border-collapse text-left text-xs">
            <colgroup>
              <col style={{ width: '25%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '8.5%' }} />
              <col style={{ width: '8.5%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '9%' }} />
            </colgroup>
            <thead>
              <tr className="border-b border-hairline bg-[var(--bg-subtle)] font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
                <th className="py-2 pl-4 pr-2">Instrument</th>
                <th className="px-2 py-2 text-right">Buys</th>
                <th className="px-2 py-2 text-right">Invested</th>
                <th className="px-2 py-2 text-right">End Value</th>
                <th className="px-2 py-2 text-right">Gain (€)</th>
                <th className="px-2 py-2 text-right">Gain (%)</th>
                <th className="px-2 py-2 text-right">XIRR (DCA)</th>
                <th className="px-2 py-2 text-right">CAGR (LS)</th>
                <th className="px-2 py-2 text-right">DCA − LS</th>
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
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ScorecardSection({
  title,
  rows,
  eurDigits,
  tone,
}: {
  title: string;
  rows: {
    id: string;
    symbol: string;
    name: string;
    color: string;
    res: SparplanResult;
    dcaDiff: number | null;
    pfVsInst: number | null;
    isPortfolio: boolean;
  }[];
  eurDigits: number;
  tone: (v?: number | null) => string;
}) {
  return (
    <>
      <tr className="border-y border-hairline bg-[var(--bg-subtle)]/70">
        <td
          colSpan={10}
          className="px-4 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-mut"
        >
          {title}
        </td>
      </tr>
      {rows.map((r) => (
        <tr
          key={r.id}
          className={`border-b border-hairline-subtle ${
            r.isPortfolio ? 'bg-[var(--accent-soft)] font-medium' : 'hover:bg-[var(--bg-hover)]'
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
          <td className="px-2 py-2 text-right font-mono text-[11px] text-sec">
            {fmtPct(r.res.twrrCagr, 2, true)}
          </td>
          <td className={`px-2 py-2 text-right font-mono text-[11px] ${tone(r.dcaDiff)}`}>
            {fmtPct(r.dcaDiff, 2, true)}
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
