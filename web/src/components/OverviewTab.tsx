import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import type { DashboardData, PerformanceMetrics } from '../types';
import {
  computePerformanceMetrics,
  computeRatioAnalysis,
  fmtNum,
  fmtPct,
  getChartPalette,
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
  isDark: boolean;
}

const DEFAULT_VISIBLE_BENCHMARKS = ['EUNL.DE', 'VWCE.DE', 'V80A.DE', 'V60A.DE'];

interface AlignedTableRow {
  id: string;
  symbol: string;
  name: string;
  subLabel: string;
  color: string;
  col2: string;
  startDate: string;
  metrics: PerformanceMetrics | null;
  ratioLabel: string;
  ratioValue: number | null;
  ratioTooltip?: string;
  isHighlight?: boolean;
  onRatioClick?: () => void;
}

export function OverviewTab({
  data,
  portfolioSeries,
  startDate,
  endDate,
  primaryBenchmark,
  onPrimaryBenchmarkChange,
  onOpenRatio,
  isDark,
}: OverviewTabProps) {
  const [visibleBenchmarks, setVisibleBenchmarks] = useState<string[]>(DEFAULT_VISIBLE_BENCHMARKS);
  const [growthLogScale, setGrowthLogScale] = useState<boolean>(false);
  const [ratioLogScale, setRatioLogScale] = useState<boolean>(false);
  const pal = useMemo(() => getChartPalette(isDark), [isDark]);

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
        name: 'Portfolio',
        type: 'line',
        data: pfRebased.values,
        showSymbol: false,
        lineStyle: { width: 2.4, color: pal.portfolio },
        itemStyle: { color: pal.portfolio },
        z: 10,
      },
    ];

    for (const ticker of visibleBenchmarks) {
      const b = data.config.benchmarks.find((x) => x.ticker === ticker);
      if (!b) continue;
      const rebased = rebaseSeries(data.prices[ticker] ?? [], startIdx, endIdx);
      if (rebased.effectiveStartIdx != null && rebased.effectiveStartIdx > startIdx) {
        lateNotes.push(`${b.shortName} (${data.dates[rebased.effectiveStartIdx]})`);
      }
      series.push({
        name: b.shortName,
        type: 'line',
        data: rebased.values,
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
        valueFormatter: (v: unknown) => (typeof v === 'number' ? `€${v.toFixed(2)}` : '—'),
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: pal.muted, fontSize: 11 },
        icon: 'rect',
        itemWidth: 12,
        itemHeight: 2,
      },
      grid: { left: 48, right: 14, top: 34, bottom: 46 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: xDates,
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
        type: growthLogScale ? 'log' : 'value',
        scale: true,
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          formatter: (val: number) => `€${Math.round(val)}`,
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

    return { growthOption: option, lateStartNotes: lateNotes };
  }, [data, portfolioSeries, startDate, endDate, visibleBenchmarks, primaryBenchmark, growthLogScale, pal]);

  // Headline Ratio Chart Option
  const ratioOption = useMemo<echarts.EChartsCoreOption>(() => {
    const isPos = (primaryRatio.totalRelativeReturn ?? 0) >= 0;
    const lineColor = isPos ? pal.pos : pal.neg;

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
      grid: { left: 46, right: 14, top: 34, bottom: 26 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: primaryRatio.dates,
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
      series: [
        {
          name: `Portfolio ÷ ${refMeta.symbol}`,
          type: 'line',
          data: primaryRatio.indexedRatio,
          showSymbol: false,
          lineStyle: { width: 2.1, color: lineColor },
          itemStyle: { color: lineColor },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: pal.refLine, type: 'dashed', width: 1 },
            label: { formatter: '100', color: pal.muted, fontSize: 10 },
            data: [{ yAxis: 100 }],
          },
        },
        {
          name: 'SMA 50',
          type: 'line',
          data: primaryRatio.sma50Indexed,
          showSymbol: false,
          lineStyle: { width: 1.2, color: pal.sma50 },
          itemStyle: { color: pal.sma50 },
        },
        {
          name: 'SMA 200',
          type: 'line',
          data: primaryRatio.sma200Indexed,
          showSymbol: false,
          lineStyle: { width: 1.3, color: pal.sma200, type: 'dashed' },
          itemStyle: { color: pal.sma200 },
        },
      ],
    };
  }, [primaryRatio, refMeta.symbol, ratioLogScale, pal]);

  // Aligned Table 1: Portfolio Constituents
  const constituentRows = useMemo<AlignedTableRow[]>(() => {
    return data.config.holdings.map((h) => {
      const s = data.prices[h.ticker] ?? [];
      const bSeries = data.prices[h.sleeveBenchmark] ?? [];
      const bMeta = getInstrumentMeta(data, h.sleeveBenchmark);
      const metrics = computePerformanceMetrics(data.dates, s, startDate, endDate, bSeries);
      const ratio = computeRatioAnalysis(data.dates, s, bSeries, startDate, endDate);
      return {
        id: h.ticker,
        symbol: h.symbol,
        name: h.name,
        subLabel: h.role,
        color: h.color,
        col2: `${(h.weight * 100).toFixed(0)}%`,
        startDate: metrics?.startDate ?? startDate,
        metrics,
        ratioLabel: `÷ ${bMeta.symbol}`,
        ratioValue: ratio.totalRelativeReturn,
        ratioTooltip: `Relative performance of ${h.symbol} divided by its regional market-cap benchmark (${bMeta.shortLabel})`,
        onRatioClick: () => onOpenRatio(h.ticker, h.sleeveBenchmark),
      };
    });
  }, [data, startDate, endDate, onOpenRatio]);

  // Aligned Table 2: Portfolio & Benchmarks Scorecard
  const benchmarkRows = useMemo<AlignedTableRow[]>(() => {
    return [
      {
        id: 'PORTFOLIO',
        symbol: 'PORTFOLIO',
        name: 'My Multi-Factor Portfolio',
        subLabel: '40% JPGL · 25% ZPRV · 15% FLXE · 10% ZPRX · 10% 18MF',
        color: pal.portfolio,
        col2: '100%',
        startDate: pfMetrics?.startDate ?? startDate,
        metrics: pfMetrics,
        ratioLabel: 'Base',
        ratioValue: null,
        isHighlight: true,
      },
      ...mainBenchmarks.map((b) => {
        const bSeries = data.prices[b.ticker] ?? [];
        const m = computePerformanceMetrics(data.dates, bSeries, startDate, endDate, portfolioSeries);
        const pfVsB = computeRatioAnalysis(data.dates, portfolioSeries, bSeries, startDate, endDate);
        return {
          id: b.ticker,
          symbol: b.symbol,
          name: b.shortName,
          subLabel: b.name,
          color: b.color,
          col2: b.group === 'lifestrategy' ? 'LifeStrategy' : 'Core Index',
          startDate: m?.startDate ?? startDate,
          metrics: m,
          ratioLabel: 'PF ÷ B',
          ratioValue: pfVsB.totalRelativeReturn,
          ratioTooltip: `Portfolio divided by ${b.shortName} (${b.symbol}) over overlapping dates`,
          onRatioClick: () => onOpenRatio('PORTFOLIO', b.ticker),
        };
      }),
    ];
  }, [data, mainBenchmarks, portfolioSeries, pfMetrics, startDate, endDate, onOpenRatio, pal.portfolio]);

  const tone = (v?: number | null) =>
    v == null ? 'text-mut' : v >= 0 ? 'text-pos' : 'text-neg';

  return (
    <div className="space-y-5">
      {/* Reference Benchmark Selector */}
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-2">
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-mut">
            Ref Benchmark
          </span>
          <span className="font-mono text-xs font-medium text-ink">{refMeta.label}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {mainBenchmarks.map((b) => {
            const active = b.ticker === primaryBenchmark;
            return (
              <button
                key={b.ticker}
                onClick={() => onPrimaryBenchmarkChange(b.ticker)}
                className={`px-2 py-0.5 font-mono text-[10px] ${
                  active ? 'btn-flat-active font-semibold' : 'btn-flat'
                }`}
              >
                {b.shortName}
              </button>
            );
          })}
        </div>
      </div>

      {/* Flat Hairline KPI Ledger Strip */}
      <div className="panel grid grid-cols-2 divide-y divide-[var(--border-subtle)] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        <LedgerCell
          label="Total Return"
          value={fmtPct(pfMetrics?.totalReturn, 2, true)}
          sub={`vs ${refMeta.symbol}: ${fmtPct(pfMetrics?.excessTotalReturn, 2, true)}`}
          subClass={tone(pfMetrics?.excessTotalReturn)}
        />
        <LedgerCell
          label="CAGR (Ann.)"
          value={fmtPct(pfMetrics?.cagr, 2, true)}
          sub={`Excess: ${fmtPct(pfMetrics?.excessCagr, 2, true)}/yr`}
          subClass={tone(pfMetrics?.excessCagr)}
        />
        <LedgerCell
          label={`Ratio (÷ ${refMeta.symbol})`}
          value={primaryRatio.latestIndexed != null ? primaryRatio.latestIndexed.toFixed(2) : '—'}
          sub={`Spread: ${fmtPct(primaryRatio.totalRelativeReturn, 2, true)}`}
          subClass={tone(primaryRatio.totalRelativeReturn)}
        />
        <LedgerCell
          label="Volatility (Ann.)"
          value={fmtPct(pfMetrics?.volatility, 2)}
          sub={`Ref ${fmtPct(refMetrics?.volatility, 2)} · β ${fmtNum(pfMetrics?.beta, 2)}`}
        />
        <LedgerCell
          label="Max Drawdown"
          value={fmtPct(pfMetrics?.maxDrawdown, 2)}
          valueClass="text-neg"
          sub={`Rel. Max DD: ${fmtPct(pfMetrics?.relativeMaxDrawdown, 2)}`}
        />
        <LedgerCell
          label="Sharpe / Info Ratio"
          value={fmtNum(pfMetrics?.sharpe, 2)}
          sub={`IR ${fmtNum(pfMetrics?.informationRatio, 2, true)} · TE ${fmtPct(pfMetrics?.trackingError, 1)}`}
          subClass={tone(pfMetrics?.informationRatio)}
        />
      </div>

      {/* Main Charts: Growth + Primary Ratio */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="panel p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
                Cumulative Growth (€100)
              </h2>
              <p className="text-[11px] text-mut">
                Portfolio vs. core indices &amp; Vanguard LifeStrategy
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {mainBenchmarks.map((b) => {
                const on = visibleBenchmarks.includes(b.ticker);
                return (
                  <button
                    key={b.ticker}
                    onClick={() => toggleBenchmark(b.ticker)}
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
                onClick={() => setGrowthLogScale((v) => !v)}
                className={`px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                  growthLogScale ? 'btn-flat-active font-semibold' : 'btn-flat text-mut'
                }`}
              >
                Log
              </button>
            </div>
          </div>

          <EChartBox option={growthOption} height={330} />

          {lateStartNotes.length > 0 && (
            <p className="mt-2 border-t border-hairline-subtle pt-2 text-[11px] text-mut">
              Note: Later-launched ETFs are rebased to €100 on their first trading day:{' '}
              {lateStartNotes.join(', ')}. Select <strong className="text-sec">LifeStrategy+</strong>{' '}
              above for an aligned start date.
            </p>
          )}
        </div>

        <div className="panel p-4 lg:col-span-5">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
                Relative Ratio · PF ÷ {refMeta.symbol}
              </h2>
              <p className="text-[11px] text-mut">
                Base 100 on <span className="font-mono">{primaryRatio.effectiveStartDate ?? '—'}</span>
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setRatioLogScale((v) => !v)}
                className={`px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                  ratioLogScale ? 'btn-flat-active font-semibold' : 'btn-flat text-mut'
                }`}
              >
                Log
              </button>
              <button
                onClick={() => onOpenRatio('PORTFOLIO', primaryBenchmark)}
                className="btn-flat px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider"
              >
                Explorer →
              </button>
            </div>
          </div>

          <EChartBox option={ratioOption} height={295} />

          <div className="mt-2 grid grid-cols-3 border-t border-hairline-subtle pt-2.5 text-center">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-mut">vs 50D SMA</div>
              <div className={`font-mono text-xs font-medium ${tone(primaryRatio.vsSma50)}`}>
                {fmtPct(primaryRatio.vsSma50, 2, true)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-mut">vs 200D SMA</div>
              <div className={`font-mono text-xs font-medium ${tone(primaryRatio.vsSma200)}`}>
                {fmtPct(primaryRatio.vsSma200, 2, true)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-mut">Cur. Rel. DD</div>
              <div className="font-mono text-xs font-medium text-neg">
                {fmtPct(primaryRatio.currentRelativeDrawdown, 2)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Aligned Table 1: Portfolio Constituents */}
      <AlignedPerformanceTable
        title="Portfolio Constituents"
        subtitle="Target weights (100% total · ~110% effective equity exposure via 10% 2x US). Peer Ratio compares each ETF to its own regional market-cap benchmark."
        col2Header="Weight"
        ratioHeader="Peer Ratio"
        rows={constituentRows}
      />

      {/* Aligned Table 2: Portfolio & Benchmarks Scorecard */}
      <AlignedPerformanceTable
        title="Portfolio vs. Benchmarks (Core Indices & Vanguard LifeStrategy)"
        subtitle="Columns align directly with the constituents table above. Click any benchmark row to open Portfolio ÷ Benchmark in Ratio Charts."
        col2Header="Category"
        ratioHeader="PF ÷ Bench"
        rows={benchmarkRows}
      />
    </div>
  );
}

function LedgerCell({
  label,
  value,
  sub,
  valueClass = 'text-ink',
  subClass = 'text-mut',
}: {
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
  subClass?: string;
}) {
  return (
    <div className="px-3.5 py-2.5">
      <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-mut">{label}</div>
      <div className={`mt-1 font-mono text-[16px] font-semibold tabular-nums ${valueClass}`}>
        {value}
      </div>
      <div className={`mt-0.5 font-mono text-[10px] tabular-nums ${subClass}`}>{sub}</div>
    </div>
  );
}

function AlignedPerformanceTable({
  title,
  subtitle,
  col2Header,
  ratioHeader,
  rows,
}: {
  title: string;
  subtitle: string;
  col2Header: string;
  ratioHeader: string;
  rows: AlignedTableRow[];
}) {
  const tone = (v?: number | null) =>
    v == null ? 'text-mut' : v >= 0 ? 'text-pos' : 'text-neg';

  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-hairline px-4 py-2.5">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
          {title}
        </h2>
        <p className="mt-0.5 text-[11px] text-mut">{subtitle}</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] table-fixed border-collapse text-left text-xs">
          <colgroup>
            <col style={{ width: '27%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '8.5%' }} />
            <col style={{ width: '7.5%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '11%' }} />
          </colgroup>
          <thead>
            <tr className="border-b border-hairline bg-[var(--bg-subtle)] text-[10px] font-semibold uppercase tracking-wider text-mut">
              <th className="py-2 pl-4 pr-2">Instrument</th>
              <th className="px-2 py-2 text-right">{col2Header}</th>
              <th className="px-2 py-2 text-right">Start</th>
              <th className="px-2 py-2 text-right">Total Ret</th>
              <th className="px-2 py-2 text-right">CAGR</th>
              <th className="px-2 py-2 text-right">Vol</th>
              <th className="px-2 py-2 text-right">Max DD</th>
              <th className="px-2 py-2 text-right">Sharpe</th>
              <th className="px-2 py-2 text-right">Sortino</th>
              <th className="py-2 pl-2 pr-4 text-right">{ratioHeader}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
            {rows.map((row) => (
              <tr
                key={row.id}
                onClick={row.onRatioClick}
                className={`${
                  row.isHighlight
                    ? 'bg-[var(--accent-soft)] font-medium'
                    : row.onRatioClick
                      ? 'cursor-pointer hover:bg-[var(--bg-hover)]'
                      : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <td className="py-2 pl-4 pr-2">
                  <div className="flex items-center gap-2.5 overflow-hidden">
                    <span
                      className="h-3.5 w-[2px] shrink-0"
                      style={{ backgroundColor: row.color }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-xs font-semibold text-ink">
                          {row.symbol}
                        </span>
                        <span className="truncate text-[11px] text-sec">{row.name}</span>
                      </div>
                      <div className="truncate text-[10px] text-mut">{row.subLabel}</div>
                    </div>
                  </div>
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-[11px] text-sec">
                  {row.col2}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-[11px] text-mut">
                  {row.startDate}
                </td>
                <td className={`px-2 py-2.5 text-right font-mono ${tone(row.metrics?.totalReturn)}`}>
                  {fmtPct(row.metrics?.totalReturn, 2, true)}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-ink">
                  {fmtPct(row.metrics?.cagr, 2, true)}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-sec">
                  {fmtPct(row.metrics?.volatility, 2)}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-neg">
                  {fmtPct(row.metrics?.maxDrawdown, 2)}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-ink">
                  {fmtNum(row.metrics?.sharpe, 2)}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-sec">
                  {fmtNum(row.metrics?.sortino, 2)}
                </td>
                <td className="py-2 pl-2 pr-4 text-right font-mono text-[11px]">
                  {row.ratioValue == null ? (
                    <span className="text-mut">{row.ratioLabel}</span>
                  ) : (
                    <button
                      type="button"
                      title={row.ratioTooltip}
                      onClick={(e) => {
                        e.stopPropagation();
                        row.onRatioClick?.();
                      }}
                      className="btn-flat inline-flex items-baseline gap-1.5 px-1.5 py-0.5"
                    >
                      <span className="text-[10px] text-mut">{row.ratioLabel}</span>
                      <span className={`font-semibold ${tone(row.ratioValue)}`}>
                        {fmtPct(row.ratioValue, 1, true)}
                      </span>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
