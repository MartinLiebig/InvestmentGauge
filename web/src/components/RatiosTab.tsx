import { useMemo, useState } from 'react';
import { ArrowLeftRight, TrendingDown, TrendingUp } from 'lucide-react';
import type * as echarts from 'echarts';
import type { DashboardData, RatioPreset } from '../types';
import {
  buildInstrumentOptions,
  computeRatioAnalysis,
  fmtPct,
  getInstrumentMeta,
  getSeriesById,
} from '../utils/analytics';
import { EChartBox } from './EChartBox';

interface RatiosTabProps {
  data: DashboardData;
  portfolioSeries: (number | null)[];
  startDate: string;
  endDate: string;
  numerator: string;
  denominator: string;
  onChangePair: (num: string, den: string) => void;
}

export function RatiosTab({
  data,
  portfolioSeries,
  startDate,
  endDate,
  numerator,
  denominator,
  onChangePair,
}: RatiosTabProps) {
  const [indexedMode, setIndexedMode] = useState<boolean>(true);
  const [showSma50, setShowSma50] = useState<boolean>(true);
  const [showSma200, setShowSma200] = useState<boolean>(true);
  const [logScale, setLogScale] = useState<boolean>(false);
  const [gridFilter, setGridFilter] = useState<'all' | 'portfolio' | 'lifestrategy' | 'factor'>(
    'all'
  );

  const options = useMemo(() => buildInstrumentOptions(data), [data]);
  const numMeta = useMemo(() => getInstrumentMeta(data, numerator), [data, numerator]);
  const denMeta = useMemo(() => getInstrumentMeta(data, denominator), [data, denominator]);

  const numSeries = useMemo(
    () => getSeriesById(data, numerator, portfolioSeries),
    [data, numerator, portfolioSeries]
  );
  const denSeries = useMemo(
    () => getSeriesById(data, denominator, portfolioSeries),
    [data, denominator, portfolioSeries]
  );

  const analysis = useMemo(
    () => computeRatioAnalysis(data.dates, numSeries, denSeries, startDate, endDate),
    [data.dates, numSeries, denSeries, startDate, endDate]
  );

  const mainRatioOption = useMemo<echarts.EChartsCoreOption>(() => {
    const mainData = indexedMode ? analysis.indexedRatio : analysis.rawRatio;
    const sma50Data = indexedMode ? analysis.sma50Indexed : analysis.sma50Raw;
    const sma200Data = indexedMode ? analysis.sma200Indexed : analysis.sma200Raw;
    const isPos = (analysis.totalRelativeReturn ?? 0) >= 0;
    const stroke = isPos ? '#10b981' : '#f43f5e';

    const series: echarts.SeriesOption[] = [
      {
        name: `${numMeta.shortLabel} ÷ ${denMeta.shortLabel}`,
        type: 'line',
        data: mainData,
        showSymbol: false,
        lineStyle: { width: 2.4, color: stroke },
        itemStyle: { color: stroke },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: isPos ? 'rgba(16,185,129,0.20)' : 'rgba(244,63,94,0.20)' },
              { offset: 1, color: 'rgba(15,23,42,0)' },
            ],
          },
        },
        ...(indexedMode
          ? {
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: '#64748b', type: 'dashed', width: 1 },
                label: { formatter: '100', color: '#94a3b8', fontSize: 10 },
                data: [{ yAxis: 100 }],
              },
            }
          : {}),
      },
    ];

    if (showSma50) {
      series.push({
        name: 'SMA 50',
        type: 'line',
        data: sma50Data,
        showSymbol: false,
        lineStyle: { width: 1.4, color: '#f59e0b' },
        itemStyle: { color: '#f59e0b' },
      });
    }
    if (showSma200) {
      series.push({
        name: 'SMA 200',
        type: 'line',
        data: sma200Data,
        showSymbol: false,
        lineStyle: { width: 1.5, color: '#a78bfa', type: 'dashed' },
        itemStyle: { color: '#a78bfa' },
      });
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? (indexedMode ? v.toFixed(2) : v.toFixed(4)) : '—',
      },
      legend: {
        top: 0,
        textStyle: { color: '#94a3b8', fontSize: 11 },
        itemWidth: 14,
        itemHeight: 3,
      },
      grid: { left: 54, right: 20, top: 36, bottom: 52 },
      xAxis: {
        type: 'category',
        data: analysis.dates,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
      yAxis: {
        type: logScale ? 'log' : 'value',
        scale: true,
        axisLabel: {
          color: '#64748b',
          fontSize: 11,
          formatter: (val: number) => (indexedMode ? val.toFixed(0) : val.toFixed(3)),
        },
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
  }, [analysis, indexedMode, showSma50, showSma200, logScale, numMeta.shortLabel, denMeta.shortLabel]);

  const relDrawdownOption = useMemo<echarts.EChartsCoreOption>(() => {
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? `${v.toFixed(2)}%` : '—'),
      },
      grid: { left: 54, right: 20, top: 14, bottom: 26 },
      xAxis: {
        type: 'category',
        data: analysis.dates,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#64748b', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        max: 0,
        axisLabel: { color: '#64748b', fontSize: 10, formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      series: [
        {
          name: 'Relative Drawdown',
          type: 'line',
          data: analysis.relativeDrawdown,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#f43f5e' },
          itemStyle: { color: '#f43f5e' },
          areaStyle: { color: 'rgba(244, 63, 94, 0.22)' },
        },
      ],
    };
  }, [analysis.dates, analysis.relativeDrawdown]);

  // Precompute all preset ratio cards for the Matrix Grid
  const presetCards = useMemo(() => {
    return data.config.ratioPresets.map((preset) => {
      const a = getSeriesById(data, preset.numerator, portfolioSeries);
      const b = getSeriesById(data, preset.denominator, portfolioSeries);
      const res = computeRatioAnalysis(data.dates, a, b, startDate, endDate);
      return { preset, res };
    });
  }, [data, portfolioSeries, startDate, endDate]);

  const filteredCards = useMemo(
    () =>
      gridFilter === 'all'
        ? presetCards
        : presetCards.filter((c) => c.preset.category === gridFilter),
    [presetCards, gridFilter]
  );

  const groupedOptions = useMemo(() => {
    const groups: Record<string, typeof options> = {};
    for (const o of options) {
      if (!groups[o.group]) groups[o.group] = [];
      groups[o.group].push(o);
    }
    return groups;
  }, [options]);

  const tone = (v?: number | null) =>
    v == null ? 'text-slate-400' : v >= 0 ? 'text-emerald-400' : 'text-rose-400';

  return (
    <div className="space-y-6">
      {/* Custom Ratio Explorer Card */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-800/70 pb-4">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Numerator (Strength)
              </label>
              <select
                value={numerator}
                onChange={(e) => onChangePair(e.target.value, denominator)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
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
              title="Invert Ratio (Swap Numerator & Denominator)"
              onClick={() => onChangePair(denominator, numerator)}
              className="mb-0.5 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-sky-500 hover:text-sky-300"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>

            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Denominator (Benchmark)
              </label>
              <select
                value={denominator}
                onChange={(e) => onChangePair(numerator, e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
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

          {/* Chart Display Toggles */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setIndexedMode(true)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                indexedMode
                  ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40'
                  : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
              }`}
            >
              Indexed (100)
            </button>
            <button
              onClick={() => setIndexedMode(false)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                !indexedMode
                  ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40'
                  : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
              }`}
            >
              Raw Ratio
            </button>
            <span className="mx-1 h-4 w-px bg-slate-800" />
            <TogglePill active={showSma50} color="#f59e0b" onClick={() => setShowSma50((v) => !v)}>
              SMA 50
            </TogglePill>
            <TogglePill
              active={showSma200}
              color="#a78bfa"
              onClick={() => setShowSma200((v) => !v)}
            >
              SMA 200
            </TogglePill>
            <TogglePill active={logScale} color="#38bdf8" onClick={() => setLogScale((v) => !v)}>
              Log
            </TogglePill>
          </div>
        </div>

        {/* Ratio Stats Strip */}
        <div className="grid grid-cols-2 gap-3 py-3 sm:grid-cols-3 lg:grid-cols-6">
          <MiniStat
            label="Latest Ratio"
            value={
              indexedMode
                ? analysis.latestIndexed != null
                  ? analysis.latestIndexed.toFixed(2)
                  : '—'
                : analysis.latestRaw != null
                  ? analysis.latestRaw.toFixed(4)
                  : '—'
            }
            sub={`Since ${analysis.effectiveStartDate ?? '—'}`}
          />
          <MiniStat
            label="Relative Return"
            value={fmtPct(analysis.totalRelativeReturn, 2, true)}
            valueClass={tone(analysis.totalRelativeReturn)}
            sub={`Ann: ${fmtPct(analysis.annualizedRelativeReturn, 2, true)}`}
          />
          <MiniStat
            label="vs 50D SMA"
            value={fmtPct(analysis.vsSma50, 2, true)}
            valueClass={tone(analysis.vsSma50)}
            sub={analysis.vsSma50 != null && analysis.vsSma50 >= 0 ? 'Short-term uptrend' : 'Below 50D trend'}
          />
          <MiniStat
            label="vs 200D SMA"
            value={fmtPct(analysis.vsSma200, 2, true)}
            valueClass={tone(analysis.vsSma200)}
            sub={analysis.vsSma200 != null && analysis.vsSma200 >= 0 ? 'Long-term uptrend' : 'Below 200D trend'}
          />
          <MiniStat
            label="Max Relative DD"
            value={fmtPct(analysis.maxRelativeDrawdown, 2)}
            valueClass="text-rose-400"
            sub={`Cur Rel DD: ${fmtPct(analysis.currentRelativeDrawdown, 2)}`}
          />
          <MiniStat
            label="Range (Idx)"
            value={
              analysis.lowIndexed != null && analysis.highIndexed != null
                ? `${analysis.lowIndexed.toFixed(1)} – ${analysis.highIndexed.toFixed(1)}`
                : '—'
            }
            sub="Window Low / High"
          />
        </div>

        {/* Main Ratio Plot */}
        <EChartBox option={mainRatioOption} height={360} />

        {/* Relative Underwater Drawdown Plot */}
        <div className="mt-3 border-t border-slate-800/70 pt-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Relative Drawdown ({numMeta.shortLabel} ÷ {denMeta.shortLabel} from Peak)
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              Measures factor / relative underperformance cycles
            </span>
          </div>
          <EChartBox option={relDrawdownOption} height={150} />
        </div>
      </div>

      {/* Ratio Charts Matrix (Small Multiples) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Ratio Charts Matrix — Benchmarks, LifeStrategy &amp; Factor Premia
            </h2>
            <p className="text-xs text-slate-400">
              Every card shows the indexed ratio (100 baseline) + 200D SMA. Click any card to load
              it into the explorer above.
            </p>
          </div>
          <div className="flex gap-1">
            {(
              [
                ['all', 'All (13)'],
                ['portfolio', 'Core Benchmarks'],
                ['lifestrategy', 'Vanguard LifeStrategy'],
                ['factor', 'Factor Premia'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setGridFilter(key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  gridFilter === key
                    ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40'
                    : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCards.map(({ preset, res }) => (
            <RatioMiniCard
              key={preset.id}
              preset={preset}
              dates={res.dates}
              indexedRatio={res.indexedRatio}
              sma200={res.sma200Indexed}
              totalRel={res.totalRelativeReturn}
              vsSma200={res.vsSma200}
              effectiveStart={res.effectiveStartDate}
              isSelected={
                preset.numerator === numerator && preset.denominator === denominator
              }
              onClick={() => onChangePair(preset.numerator, preset.denominator)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function RatioMiniCard({
  preset,
  dates,
  indexedRatio,
  sma200,
  totalRel,
  vsSma200,
  effectiveStart,
  isSelected,
  onClick,
}: {
  preset: RatioPreset;
  dates: string[];
  indexedRatio: (number | null)[];
  sma200: (number | null)[];
  totalRel: number | null;
  vsSma200: number | null;
  effectiveStart: string | null;
  isSelected: boolean;
  onClick: () => void;
}) {
  const isPos = (totalRel ?? 0) >= 0;
  const stroke = isPos ? '#10b981' : '#f43f5e';

  const option = useMemo<echarts.EChartsCoreOption>(
    () => ({
      backgroundColor: 'transparent',
      animation: false,
      grid: { left: 36, right: 8, top: 10, bottom: 20 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 11 },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : '—'),
      },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#64748b', fontSize: 9, interval: Math.floor(dates.length / 3) },
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: '#64748b', fontSize: 9 },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dotted' } },
      },
      series: [
        {
          name: 'Ratio',
          type: 'line',
          data: indexedRatio,
          showSymbol: false,
          lineStyle: { width: 1.8, color: stroke },
          areaStyle: {
            color: isPos ? 'rgba(16,185,129,0.12)' : 'rgba(244,63,94,0.12)',
          },
          markLine: {
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { color: '#475569', type: 'dashed', width: 1 },
            data: [{ yAxis: 100 }],
          },
        },
        {
          name: 'SMA 200',
          type: 'line',
          data: sma200,
          showSymbol: false,
          lineStyle: { width: 1.1, color: '#a78bfa', type: 'dashed' },
        },
      ],
    }),
    [dates, indexedRatio, sma200, stroke, isPos]
  );

  return (
    <div
      onClick={onClick}
      className={`cursor-pointer rounded-xl border p-3.5 transition ${
        isSelected
          ? 'border-sky-500/70 bg-sky-950/25 ring-1 ring-sky-500/40'
          : 'border-slate-800/80 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900/80'
      }`}
    >
      <div className="mb-1 flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-100">{preset.label}</div>
          <div className="text-[11px] text-slate-400">{preset.subtitle}</div>
        </div>
        <div
          className={`flex items-center gap-0.5 rounded-md px-2 py-0.5 font-mono text-xs font-semibold ${
            isPos
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30'
          }`}
        >
          {isPos ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
          {fmtPct(totalRel, 1, true)}
        </div>
      </div>

      <EChartBox option={option} height={145} />

      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
        <span className="font-mono">Since {effectiveStart ?? '—'}</span>
        <span className="font-mono">
          vs 200D:{' '}
          <span
            className={
              vsSma200 == null
                ? 'text-slate-400'
                : vsSma200 >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
            }
          >
            {fmtPct(vsSma200, 1, true)}
          </span>
        </span>
      </div>
    </div>
  );
}

function TogglePill({
  active,
  color,
  onClick,
  children,
}: {
  active: boolean;
  color: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
        active
          ? 'bg-slate-800 text-slate-100 ring-1 ring-slate-600'
          : 'bg-slate-950/60 text-slate-500 ring-1 ring-slate-800 hover:text-slate-300'
      }`}
    >
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: active ? color : '#475569' }} />
      {children}
    </button>
  );
}

function MiniStat({
  label,
  value,
  sub,
  valueClass = 'text-slate-100',
}: {
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-lg bg-slate-950/60 px-3 py-2 ring-1 ring-slate-800/70">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${valueClass}`}>{value}</div>
      <div className="font-mono text-[10px] text-slate-500">{sub}</div>
    </div>
  );
}
