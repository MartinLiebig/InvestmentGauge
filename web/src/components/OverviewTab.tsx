import { useMemo, useState } from 'react';
import { ArrowUpRight, Info } from 'lucide-react';
import type * as echarts from 'echarts';
import type { DashboardData } from '../types';
import {
  computePerformanceMetrics,
  computeRatioAnalysis,
  fmtNum,
  fmtPct,
  getDateRangeIndices,
  getInstrumentMeta,
  getSeriesById,
  rebaseSeries,
} from '../utils/analytics';
import { EChartBox } from './EChartBox';

interface OverviewTabProps {
  data: DashboardData;
  portfolioSeries: (number | null)[];
  startDate: string;
  endDate: string;
  primaryBenchmark: string;
  onPrimaryBenchmarkChange: (ticker: string) => void;
  onOpenRatio: (num: string, den: string) => void;
}

const DEFAULT_VISIBLE_BENCHMARKS = ['EUNL.DE', 'VWCE.DE', 'V80A.DE', 'V60A.DE'];

export function OverviewTab({
  data,
  portfolioSeries,
  startDate,
  endDate,
  primaryBenchmark,
  onPrimaryBenchmarkChange,
  onOpenRatio,
}: OverviewTabProps) {
  const [visibleBenchmarks, setVisibleBenchmarks] = useState<string[]>(DEFAULT_VISIBLE_BENCHMARKS);

  const mainBenchmarks = useMemo(
    () => data.config.benchmarks.filter((b) => b.group === 'core' || b.group === 'lifestrategy'),
    [data.config.benchmarks]
  );

  const refSeries = useMemo(
    () => getSeriesById(data, primaryBenchmark, portfolioSeries),
    [data, primaryBenchmark, portfolioSeries]
  );
  const refMeta = useMemo(
    () => getInstrumentMeta(data, primaryBenchmark),
    [data, primaryBenchmark]
  );

  const pfMetrics = useMemo(
    () => computePerformanceMetrics(data.dates, portfolioSeries, startDate, endDate, refSeries),
    [data.dates, portfolioSeries, startDate, endDate, refSeries]
  );

  const refMetrics = useMemo(
    () => computePerformanceMetrics(data.dates, refSeries, startDate, endDate),
    [data.dates, refSeries, startDate, endDate]
  );

  const primaryRatio = useMemo(
    () => computeRatioAnalysis(data.dates, portfolioSeries, refSeries, startDate, endDate),
    [data.dates, portfolioSeries, refSeries, startDate, endDate]
  );

  const toggleBenchmark = (ticker: string) => {
    setVisibleBenchmarks((prev) =>
      prev.includes(ticker) ? prev.filter((t) => t !== ticker) : [...prev, ticker]
    );
  };

  // Growth of €100 Chart Option
  const { growthOption, lateStartNotes } = useMemo(() => {
    const { startIdx, endIdx } = getDateRangeIndices(data.dates, startDate, endDate);
    const xDates = data.dates.slice(startIdx, endIdx + 1);
    const pfRebased = rebaseSeries(portfolioSeries, startIdx, endIdx);

    const lateNotes: string[] = [];
    const series: echarts.SeriesOption[] = [
      {
        name: 'My Portfolio',
        type: 'line',
        data: pfRebased.values,
        showSymbol: false,
        lineStyle: { width: 2.6, color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
        z: 10,
      },
    ];

    for (const ticker of visibleBenchmarks) {
      const b = data.config.benchmarks.find((x) => x.ticker === ticker);
      if (!b) continue;
      const rebased = rebaseSeries(data.prices[ticker] ?? [], startIdx, endIdx);
      if (rebased.effectiveStartIdx != null && rebased.effectiveStartIdx > startIdx) {
        const effDate = data.dates[rebased.effectiveStartIdx];
        lateNotes.push(`${b.shortName} starts ${effDate}`);
      }
      series.push({
        name: b.shortName,
        type: 'line',
        data: rebased.values,
        showSymbol: false,
        lineStyle: {
          width: b.ticker === primaryBenchmark ? 2.1 : 1.5,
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
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? `€${v.toFixed(2)}` : '—'),
      },
      legend: {
        top: 0,
        textStyle: { color: '#94a3b8', fontSize: 11 },
        icon: 'roundRect',
        itemWidth: 12,
        itemHeight: 3,
      },
      grid: { left: 52, right: 18, top: 38, bottom: 52 },
      xAxis: {
        type: 'category',
        data: xDates,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: '#64748b', fontSize: 11, formatter: '€{value}' },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      dataZoom: [
        { type: 'inside', start: 0, end: 100 },
        {
          type: 'slider',
          height: 18,
          bottom: 8,
          borderColor: '#1e293b',
          backgroundColor: '#0b1120',
          fillerColor: 'rgba(56, 189, 248, 0.15)',
          textStyle: { color: '#64748b', fontSize: 10 },
        },
      ],
      series,
    };

    return { growthOption: option, lateStartNotes: lateNotes };
  }, [data, portfolioSeries, startDate, endDate, visibleBenchmarks, primaryBenchmark]);

  // Headline Ratio Chart Option
  const ratioOption = useMemo<echarts.EChartsCoreOption>(() => {
    const isPositive = (primaryRatio.totalRelativeReturn ?? 0) >= 0;
    const lineColor = isPositive ? '#10b981' : '#f43f5e';
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : '—'),
      },
      legend: {
        top: 0,
        textStyle: { color: '#94a3b8', fontSize: 11 },
        itemWidth: 12,
        itemHeight: 3,
      },
      grid: { left: 50, right: 18, top: 34, bottom: 26 },
      xAxis: {
        type: 'category',
        data: primaryRatio.dates,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: '#64748b', fontSize: 11 },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      series: [
        {
          name: `Portfolio / ${refMeta.shortLabel} (Idx=100)`,
          type: 'line',
          data: primaryRatio.indexedRatio,
          showSymbol: false,
          lineStyle: { width: 2.3, color: lineColor },
          itemStyle: { color: lineColor },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: isPositive ? 'rgba(16,185,129,0.22)' : 'rgba(244,63,94,0.22)' },
                { offset: 1, color: 'rgba(15,23,42,0)' },
              ],
            },
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#64748b', type: 'dashed', width: 1 },
            label: { formatter: '100', color: '#94a3b8', fontSize: 10 },
            data: [{ yAxis: 100 }],
          },
        },
        {
          name: 'SMA 50',
          type: 'line',
          data: primaryRatio.sma50Indexed,
          showSymbol: false,
          lineStyle: { width: 1.3, color: '#f59e0b' },
          itemStyle: { color: '#f59e0b' },
        },
        {
          name: 'SMA 200',
          type: 'line',
          data: primaryRatio.sma200Indexed,
          showSymbol: false,
          lineStyle: { width: 1.4, color: '#a78bfa', type: 'dashed' },
          itemStyle: { color: '#a78bfa' },
        },
      ],
    };
  }, [primaryRatio, refMeta.shortLabel]);

  // Holdings table rows
  const holdingRows = useMemo(() => {
    return data.config.holdings.map((h) => {
      const s = data.prices[h.ticker] ?? [];
      const bSeries = data.prices[h.sleeveBenchmark] ?? [];
      const bMeta = getInstrumentMeta(data, h.sleeveBenchmark);
      const metrics = computePerformanceMetrics(data.dates, s, startDate, endDate, bSeries);
      const ratio = computeRatioAnalysis(data.dates, s, bSeries, startDate, endDate);
      return { holding: h, bMeta, metrics, ratio };
    });
  }, [data, startDate, endDate]);

  // Benchmark comparison scorecard rows
  const benchmarkScorecard = useMemo(() => {
    const rows = [
      {
        id: 'PORTFOLIO',
        symbol: 'PORTFOLIO',
        name: 'My Multi-Factor Portfolio',
        group: 'portfolio',
        color: '#38bdf8',
        metrics: pfMetrics,
        ratioVsPf: null as number | null,
        effectiveStart: pfMetrics?.startDate ?? startDate,
      },
      ...mainBenchmarks.map((b) => {
        const bSeries = data.prices[b.ticker] ?? [];
        const m = computePerformanceMetrics(data.dates, bSeries, startDate, endDate, portfolioSeries);
        const pfVsB = computeRatioAnalysis(data.dates, portfolioSeries, bSeries, startDate, endDate);
        return {
          id: b.ticker,
          symbol: b.symbol,
          name: b.shortName,
          group: b.group,
          color: b.color,
          metrics: m,
          ratioVsPf: pfVsB.totalRelativeReturn,
          effectiveStart: m?.startDate ?? startDate,
        };
      }),
    ];
    return rows;
  }, [data, mainBenchmarks, portfolioSeries, pfMetrics, startDate, endDate]);

  const excessTone = (v?: number | null) =>
    v == null ? 'text-slate-400' : v >= 0 ? 'text-emerald-400' : 'text-rose-400';

  return (
    <div className="space-y-6">
      {/* Primary Benchmark Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 px-4 py-3">
        <div>
          <div className="text-xs font-medium text-slate-400">Active Comparison Benchmark</div>
          <div className="text-sm font-semibold text-slate-100">
            Comparing Portfolio against <span className="text-sky-300">{refMeta.label}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {mainBenchmarks.map((b) => {
            const active = b.ticker === primaryBenchmark;
            return (
              <button
                key={b.ticker}
                onClick={() => onPrimaryBenchmarkChange(b.ticker)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                    : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                {b.shortName}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <KpiCard
          label="Total Return"
          value={fmtPct(pfMetrics?.totalReturn, 2, true)}
          sub={`vs ${refMeta.symbol}: ${fmtPct(pfMetrics?.excessTotalReturn, 2, true)}`}
          subClass={excessTone(pfMetrics?.excessTotalReturn)}
        />
        <KpiCard
          label="CAGR (Ann.)"
          value={fmtPct(pfMetrics?.cagr, 2, true)}
          sub={`Excess: ${fmtPct(pfMetrics?.excessCagr, 2, true)}/yr`}
          subClass={excessTone(pfMetrics?.excessCagr)}
        />
        <KpiCard
          label="Ratio Index (100)"
          value={primaryRatio.latestIndexed != null ? primaryRatio.latestIndexed.toFixed(2) : '—'}
          sub={`Rel. Spread: ${fmtPct(primaryRatio.totalRelativeReturn, 2, true)}`}
          subClass={excessTone(primaryRatio.totalRelativeReturn)}
        />
        <KpiCard
          label="Volatility (Ann.)"
          value={fmtPct(pfMetrics?.volatility, 2)}
          sub={`Bench: ${fmtPct(refMetrics?.volatility, 2)} · β ${fmtNum(pfMetrics?.beta, 2)}`}
          subClass="text-slate-400"
        />
        <KpiCard
          label="Max Drawdown"
          value={fmtPct(pfMetrics?.maxDrawdown, 2)}
          valueClass="text-rose-400"
          sub={`Rel. Max DD: ${fmtPct(pfMetrics?.relativeMaxDrawdown, 2)}`}
          subClass="text-slate-400"
        />
        <KpiCard
          label="Sharpe / Info Ratio"
          value={fmtNum(pfMetrics?.sharpe, 2)}
          sub={`IR: ${fmtNum(pfMetrics?.informationRatio, 2, true)} · TE ${fmtPct(pfMetrics?.trackingError, 1)}`}
          subClass={excessTone(pfMetrics?.informationRatio)}
        />
      </div>

      {/* Main Charts: Growth + Primary Ratio */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Growth of €100 — Portfolio vs. Benchmarks
              </h2>
              <p className="text-xs text-slate-400">
                Toggle MSCI World, FTSE All-World, ACWI IMI, and Vanguard LifeStrategy series
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {mainBenchmarks.map((b) => {
                const on = visibleBenchmarks.includes(b.ticker);
                return (
                  <button
                    key={b.ticker}
                    onClick={() => toggleBenchmark(b.ticker)}
                    className={`flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      on
                        ? 'bg-slate-800 text-slate-100 ring-1 ring-slate-600'
                        : 'bg-slate-950/60 text-slate-500 ring-1 ring-slate-800/80 hover:text-slate-300'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: on ? b.color : '#475569' }}
                    />
                    {b.symbol}
                  </button>
                );
              })}
            </div>
          </div>

          <EChartBox option={growthOption} height={340} />

          {lateStartNotes.length > 0 && (
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-300/80">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>
                Rebased at inception for later-launched ETFs: {lateStartNotes.join(' · ')}. Use the{' '}
                <strong className="font-semibold">LifeStrategy+</strong> window above for an exact
                common start date.
              </span>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 lg:col-span-5">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Relative Ratio: Portfolio ÷ {refMeta.shortLabel}
              </h2>
              <p className="text-xs text-slate-400">
                Rising = outperformance · Rebased to 100 on{' '}
                <span className="font-mono text-slate-300">
                  {primaryRatio.effectiveStartDate ?? '—'}
                </span>
              </p>
            </div>
            <button
              onClick={() => onOpenRatio('PORTFOLIO', primaryBenchmark)}
              className="flex items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-300 ring-1 ring-sky-500/30 transition hover:bg-sky-500/25"
            >
              Deep Dive
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <EChartBox option={ratioOption} height={310} />

          <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-800/70 pt-2.5 text-center">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">vs SMA 50</div>
              <div className={`font-mono text-xs font-semibold ${excessTone(primaryRatio.vsSma50)}`}>
                {fmtPct(primaryRatio.vsSma50, 2, true)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">vs SMA 200</div>
              <div className={`font-mono text-xs font-semibold ${excessTone(primaryRatio.vsSma200)}`}>
                {fmtPct(primaryRatio.vsSma200, 2, true)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Cur Rel DD</div>
              <div className="font-mono text-xs font-semibold text-rose-400">
                {fmtPct(primaryRatio.currentRelativeDrawdown, 2)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Holdings Breakdown Table */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Portfolio Constituents &amp; Sleeve Factor Premia
            </h2>
            <p className="text-xs text-slate-400">
              Click any row&apos;s ratio badge to open its ETF ÷ Sleeve Benchmark ratio chart
            </p>
          </div>
          <div className="font-mono text-xs text-slate-400">
            100% Weight · ~110% Effective Equity Exposure (10% 2x US)
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">ETF</th>
                <th className="px-2 py-2 text-right">Weight</th>
                <th className="px-2 py-2">Factor Role</th>
                <th className="px-2 py-2 text-right">Total Ret</th>
                <th className="px-2 py-2 text-right">CAGR</th>
                <th className="px-2 py-2 text-right">Vol</th>
                <th className="px-2 py-2 text-right">Max DD</th>
                <th className="px-2 py-2 text-right">Sharpe</th>
                <th className="py-2 pl-2 text-right">Sleeve Ratio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 tabular-nums">
              {holdingRows.map(({ holding, bMeta, metrics, ratio }) => (
                <tr key={holding.ticker} className="hover:bg-slate-800/35">
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: holding.color }}
                      />
                      <div>
                        <div className="font-mono font-semibold text-slate-100">
                          {holding.symbol}
                        </div>
                        <div className="text-[11px] text-slate-400">{holding.name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono font-semibold text-sky-300">
                    {(holding.weight * 100).toFixed(0)}%
                  </td>
                  <td className="px-2 py-2.5 text-slate-300">{holding.role}</td>
                  <td className={`px-2 py-2.5 text-right font-mono ${excessTone(metrics?.totalReturn)}`}>
                    {fmtPct(metrics?.totalReturn, 2, true)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-200">
                    {fmtPct(metrics?.cagr, 2, true)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-300">
                    {fmtPct(metrics?.volatility, 2)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-rose-400">
                    {fmtPct(metrics?.maxDrawdown, 2)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-200">
                    {fmtNum(metrics?.sharpe, 2)}
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    <button
                      onClick={() => onOpenRatio(holding.ticker, holding.sleeveBenchmark)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-800/90 px-2 py-1 font-mono text-[11px] ring-1 ring-slate-700 transition hover:bg-slate-700"
                    >
                      <span className="text-slate-300">/{bMeta.symbol}</span>
                      <span className={excessTone(ratio.totalRelativeReturn)}>
                        {fmtPct(ratio.totalRelativeReturn, 1, true)}
                      </span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Benchmark Scorecard Table */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Benchmark Scorecard — Core Equity &amp; Vanguard LifeStrategy Suite
          </h2>
          <p className="text-xs text-slate-400">
            Click any benchmark to inspect the Portfolio ÷ Benchmark ratio chart
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Instrument</th>
                <th className="px-2 py-2">Window Start</th>
                <th className="px-2 py-2 text-right">Total Ret</th>
                <th className="px-2 py-2 text-right">CAGR</th>
                <th className="px-2 py-2 text-right">Vol</th>
                <th className="px-2 py-2 text-right">Max DD</th>
                <th className="px-2 py-2 text-right">Sharpe</th>
                <th className="px-2 py-2 text-right">Sortino</th>
                <th className="py-2 pl-2 text-right">PF ÷ Bench</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 tabular-nums">
              {benchmarkScorecard.map((row) => (
                <tr
                  key={row.id}
                  className={
                    row.id === 'PORTFOLIO'
                      ? 'bg-sky-500/10 font-medium'
                      : 'cursor-pointer hover:bg-slate-800/40'
                  }
                  onClick={() => row.id !== 'PORTFOLIO' && onOpenRatio('PORTFOLIO', row.id)}
                >
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="font-semibold text-slate-100">{row.name}</span>
                      <span className="font-mono text-[11px] text-slate-500">{row.symbol}</span>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 font-mono text-[11px] text-slate-400">
                    {row.effectiveStart}
                  </td>
                  <td className={`px-2 py-2.5 text-right font-mono ${excessTone(row.metrics?.totalReturn)}`}>
                    {fmtPct(row.metrics?.totalReturn, 2, true)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-200">
                    {fmtPct(row.metrics?.cagr, 2, true)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-300">
                    {fmtPct(row.metrics?.volatility, 2)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-rose-400">
                    {fmtPct(row.metrics?.maxDrawdown, 2)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-200">
                    {fmtNum(row.metrics?.sharpe, 2)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-200">
                    {fmtNum(row.metrics?.sortino, 2)}
                  </td>
                  <td className="py-2.5 pl-2 text-right font-mono">
                    {row.id === 'PORTFOLIO' ? (
                      <span className="text-slate-500">Base</span>
                    ) : (
                      <span className={excessTone(row.ratioVsPf)}>
                        {fmtPct(row.ratioVsPf, 2, true)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  valueClass = 'text-slate-100',
  subClass = 'text-slate-400',
}: {
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
  subClass?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 px-3.5 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`mt-1 font-mono text-lg font-bold tabular-nums ${valueClass}`}>{value}</div>
      <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${subClass}`}>{sub}</div>
    </div>
  );
}
