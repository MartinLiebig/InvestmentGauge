import { useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import type * as echarts from 'echarts';
import type { DashboardData, RatioPreset } from '../types';
import {
  buildInstrumentOptions,
  computeRatioAnalysis,
  fmtPct,
  getChartPalette,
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
  isDark: boolean;
}

type GridFilter = 'all' | 'portfolio' | 'lifestrategy' | 'sleeve' | 'ucits_factor';

export function RatiosTab({
  data,
  portfolioSeries,
  startDate,
  endDate,
  numerator,
  denominator,
  onChangePair,
  isDark,
}: RatiosTabProps) {
  const [indexedMode, setIndexedMode] = useState<boolean>(true);
  const [showSma50, setShowSma50] = useState<boolean>(true);
  const [showSma200, setShowSma200] = useState<boolean>(true);
  const [logScale, setLogScale] = useState<boolean>(false);
  const [gridFilter, setGridFilter] = useState<GridFilter>('all');

  const pal = useMemo(() => getChartPalette(isDark), [isDark]);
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
    const stroke = isPos ? pal.pos : pal.neg;

    const series: echarts.SeriesOption[] = [
      {
        name: `${numMeta.shortLabel} ÷ ${denMeta.shortLabel}`,
        type: 'line',
        data: mainData,
        showSymbol: false,
        lineStyle: { width: 2.2, color: stroke },
        itemStyle: { color: stroke },
        ...(indexedMode
          ? {
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: pal.refLine, type: 'dashed', width: 1 },
                label: { formatter: '100', color: pal.muted, fontSize: 10 },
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
        lineStyle: { width: 1.3, color: pal.sma50 },
        itemStyle: { color: pal.sma50 },
      });
    }
    if (showSma200) {
      series.push({
        name: 'SMA 200',
        type: 'line',
        data: sma200Data,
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
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? (indexedMode ? v.toFixed(2) : v.toFixed(4)) : '—',
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: pal.muted, fontSize: 11 },
        icon: 'rect',
        itemWidth: 12,
        itemHeight: 2,
      },
      grid: { left: 50, right: 16, top: 34, bottom: 48 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: analysis.dates,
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
        type: logScale ? 'log' : 'value',
        scale: true,
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          formatter: (val: number) => (indexedMode ? val.toFixed(0) : val.toFixed(3)),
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
    analysis,
    indexedMode,
    showSma50,
    showSma200,
    logScale,
    numMeta.shortLabel,
    denMeta.shortLabel,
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
      grid: { left: 50, right: 16, top: 12, bottom: 24 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: analysis.dates,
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
          name: 'Relative Drawdown',
          type: 'line',
          data: analysis.relativeDrawdown,
          showSymbol: false,
          lineStyle: { width: 1.4, color: pal.neg },
          itemStyle: { color: pal.neg },
          areaStyle: { color: isDark ? 'rgba(248,113,113,0.16)' : 'rgba(185,28,28,0.10)' },
        },
      ],
    };
  }, [analysis.dates, analysis.relativeDrawdown, pal, isDark]);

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
    v == null ? 'text-mut' : v >= 0 ? 'text-pos' : 'text-neg';

  return (
    <div className="space-y-5">
      {/* Custom Ratio Explorer */}
      <div className="panel p-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-3.5">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-mut">
                Numerator
              </label>
              <select
                value={numerator}
                onChange={(e) => onChangePair(e.target.value, denominator)}
                className="input-flat px-2.5 py-1.5 text-xs font-medium"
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
              className="input-flat flex h-[30px] w-8 items-center justify-center text-sec hover:text-ink"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-mut">
                Denominator
              </label>
              <select
                value={denominator}
                onChange={(e) => onChangePair(numerator, e.target.value)}
                className="input-flat px-2.5 py-1.5 text-xs font-medium"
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
            <FlatToggle active={indexedMode} onClick={() => setIndexedMode(true)}>
              Indexed (100)
            </FlatToggle>
            <FlatToggle active={!indexedMode} onClick={() => setIndexedMode(false)}>
              Raw Ratio
            </FlatToggle>
            <span className="mx-1 h-4 w-px bg-[var(--border-main)]" />
            <FlatToggle active={showSma50} dot={pal.sma50} onClick={() => setShowSma50((v) => !v)}>
              SMA 50
            </FlatToggle>
            <FlatToggle active={showSma200} dot={pal.sma200} onClick={() => setShowSma200((v) => !v)}>
              SMA 200
            </FlatToggle>
            <FlatToggle active={logScale} onClick={() => setLogScale((v) => !v)}>
              Log
            </FlatToggle>
          </div>
        </div>

        {/* Hairline Ratio Stats Strip */}
        <div className="mb-3 grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-b border-hairline sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          <StatCell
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
          <StatCell
            label="Relative Return"
            value={fmtPct(analysis.totalRelativeReturn, 2, true)}
            valueClass={tone(analysis.totalRelativeReturn)}
            sub={`Ann. ${fmtPct(analysis.annualizedRelativeReturn, 2, true)}`}
          />
          <StatCell
            label="vs 50D SMA"
            value={fmtPct(analysis.vsSma50, 2, true)}
            valueClass={tone(analysis.vsSma50)}
            sub={analysis.vsSma50 != null && analysis.vsSma50 >= 0 ? 'Above 50D' : 'Below 50D'}
          />
          <StatCell
            label="vs 200D SMA"
            value={fmtPct(analysis.vsSma200, 2, true)}
            valueClass={tone(analysis.vsSma200)}
            sub={analysis.vsSma200 != null && analysis.vsSma200 >= 0 ? 'Above 200D' : 'Below 200D'}
          />
          <StatCell
            label="Max Relative DD"
            value={fmtPct(analysis.maxRelativeDrawdown, 2)}
            valueClass="text-neg"
            sub={`Current: ${fmtPct(analysis.currentRelativeDrawdown, 2)}`}
          />
          <StatCell
            label="Window Range"
            value={
              analysis.lowIndexed != null && analysis.highIndexed != null
                ? `${analysis.lowIndexed.toFixed(1)} – ${analysis.highIndexed.toFixed(1)}`
                : '—'
            }
            sub="Min / Max (Idx)"
          />
        </div>

        <EChartBox option={mainRatioOption} height={350} />

        <div className="mt-3 border-t border-hairline-subtle pt-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-mut">
              Relative Drawdown ({numMeta.shortLabel} ÷ {denMeta.shortLabel} from peak)
            </span>
            <span className="font-mono text-[10px] text-mut">
              Tracks periods of relative underperformance
            </span>
          </div>
          <EChartBox option={relDrawdownOption} height={140} />
        </div>
      </div>

      {/* Small Multiples Ratio Matrix */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
              Ratio Matrix
            </h2>
            <p className="text-[11px] text-mut">
              Indexed ratios (100 baseline) with 200D SMA. Click any panel to open above.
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
            <RatioMiniCard
              key={preset.id}
              preset={preset}
              dates={res.dates}
              indexedRatio={res.indexedRatio}
              sma200={res.sma200Indexed}
              totalRel={res.totalRelativeReturn}
              vsSma200={res.vsSma200}
              effectiveStart={res.effectiveStartDate}
              isSelected={preset.numerator === numerator && preset.denominator === denominator}
              isDark={isDark}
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
  isDark,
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
        data: dates,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: pal.muted,
          fontSize: 9,
          fontFamily: 'IBM Plex Mono, monospace',
          interval: Math.floor(dates.length / 3),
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
          name: 'Ratio',
          type: 'line',
          data: indexedRatio,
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
    [dates, indexedRatio, sma200, stroke, pal]
  );

  return (
    <div
      onClick={onClick}
      className={`panel cursor-pointer p-3 transition-colors ${
        isSelected
          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
          : 'hover:border-[var(--text-muted)]'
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
        <span>Since {effectiveStart ?? '—'}</span>
        <span>
          vs 200D:{' '}
          <span
            className={
              vsSma200 == null ? 'text-mut' : vsSma200 >= 0 ? 'text-pos' : 'text-neg'
            }
          >
            {fmtPct(vsSma200, 1, true)}
          </span>
        </span>
      </div>
    </div>
  );
}

function FlatToggle({
  active,
  dot,
  onClick,
  children,
}: {
  active: boolean;
  dot?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-2 py-1 font-mono text-[10px] uppercase tracking-wide ${
        active ? 'btn-flat-active font-semibold' : 'btn-flat text-mut'
      }`}
    >
      {dot && (
        <span
          className="h-2.5 w-[2px]"
          style={{ backgroundColor: active ? dot : '#525252' }}
        />
      )}
      {children}
    </button>
  );
}

function StatCell({
  label,
  value,
  sub,
  valueClass = 'text-ink',
}: {
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
}) {
  return (
    <div className="px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-mut">{label}</div>
      <div className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${valueClass}`}>
        {value}
      </div>
      <div className="font-mono text-[10px] text-mut">{sub}</div>
    </div>
  );
}
