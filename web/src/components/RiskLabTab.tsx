import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import type { DashboardData, RebalanceMode } from '../types';
import {
  computeCorrelationMatrix,
  computeDrawdownSeries,
  computePerformanceMetrics,
  computeRatioAnalysis,
  computeRollingExcessReturn,
  fmtNum,
  fmtPct,
  getChartPalette,
  getDateRangeIndices,
  getInstrumentMeta,
  getSeriesById,
  rebaseSeries,
  runClientFamaFrenchRegression,
  simulatePortfolio,
} from '../utils/analytics';
import { EChartBox } from './EChartBox';

interface RiskLabTabProps {
  data: DashboardData;
  portfolioSeries: (number | null)[];
  startDate: string;
  endDate: string;
  rebalance: RebalanceMode;
  primaryBenchmark: string;
  isDark: boolean;
}

export function RiskLabTab({
  data,
  portfolioSeries,
  startDate,
  endDate,
  rebalance,
  primaryBenchmark,
  isDark,
}: RiskLabTabProps) {
  const pal = useMemo(() => getChartPalette(isDark), [isDark]);

  const defaultWeights = useMemo(() => {
    const m: Record<string, number> = {};
    for (const h of data.config.holdings) {
      m[h.ticker] = Math.round(h.weight * 100);
    }
    return m;
  }, [data.config.holdings]);

  const [simWeights, setSimWeights] = useState<Record<string, number>>(defaultWeights);
  const [extraTickers, setExtraTickers] = useState<string[]>([]);
  const [addTickerChoice, setAddTickerChoice] = useState<string>('');
  const [simLogScale, setSimLogScale] = useState<boolean>(false);
  const [ffModelMode, setFfModelMode] = useState<'6F' | '5F'>('6F');
  const [rollingWindow, setRollingWindow] = useState<number>(252);

  const activeSimTickers = useMemo(
    () => [...data.config.holdings.map((h) => h.ticker), ...extraTickers],
    [data.config.holdings, extraTickers]
  );

  const addableBenchmarks = useMemo(() => {
    const used = new Set(activeSimTickers);
    return data.config.benchmarks.filter((b) => !used.has(b.ticker) && b.group !== 'sleeve');
  }, [data.config.benchmarks, activeSimTickers]);

  const totalSimWeight = useMemo(
    () => activeSimTickers.reduce((s, t) => s + (simWeights[t] ?? 0), 0),
    [activeSimTickers, simWeights]
  );

  const activeWeightMap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of activeSimTickers) {
      const w = simWeights[t] ?? 0;
      if (w > 0) m[t] = w;
    }
    return m;
  }, [activeSimTickers, simWeights]);

  const simSeries = useMemo(
    () => simulatePortfolio(data.dates, data.prices, activeWeightMap, rebalance),
    [data.dates, data.prices, activeWeightMap, rebalance]
  );

  const refSeries = useMemo(
    () => getSeriesById(data, primaryBenchmark, portfolioSeries),
    [data, primaryBenchmark, portfolioSeries]
  );
  const refMeta = useMemo(
    () => getInstrumentMeta(data, primaryBenchmark),
    [data, primaryBenchmark]
  );

  const targetMetrics = useMemo(
    () => computePerformanceMetrics(data.dates, portfolioSeries, startDate, endDate, refSeries),
    [data.dates, portfolioSeries, startDate, endDate, refSeries]
  );
  const simMetrics = useMemo(
    () => computePerformanceMetrics(data.dates, simSeries, startDate, endDate, refSeries),
    [data.dates, simSeries, startDate, endDate, refSeries]
  );

  // Live Exact Fama-French Loadings Calculator (Target vs Simulated vs Ref Benchmark)
  const factorKeys = useMemo(
    () =>
      ffModelMode === '6F'
        ? ['Mkt-RF', 'SMB', 'HML', 'RMW', 'CMA', 'WML']
        : ['Mkt-RF', 'SMB', 'HML', 'RMW', 'CMA'],
    [ffModelMode]
  );

  const minMonth = startDate.slice(0, 7);
  const maxMonth = endDate ? endDate.slice(0, 7) : undefined;

  const targetReg = useMemo(
    () =>
      runClientFamaFrenchRegression(
        data.dates,
        portfolioSeries,
        data.eurusd,
        data.famaFrench.monthlyFactors,
        factorKeys,
        minMonth,
        maxMonth
      ),
    [data.dates, portfolioSeries, data.eurusd, data.famaFrench.monthlyFactors, factorKeys, minMonth, maxMonth]
  );

  const simReg = useMemo(
    () =>
      runClientFamaFrenchRegression(
        data.dates,
        simSeries,
        data.eurusd,
        data.famaFrench.monthlyFactors,
        factorKeys,
        minMonth,
        maxMonth
      ),
    [data.dates, simSeries, data.eurusd, data.famaFrench.monthlyFactors, factorKeys, minMonth, maxMonth]
  );

  const refReg = useMemo(
    () =>
      runClientFamaFrenchRegression(
        data.dates,
        refSeries,
        data.eurusd,
        data.famaFrench.monthlyFactors,
        factorKeys,
        minMonth,
        maxMonth
      ),
    [data.dates, refSeries, data.eurusd, data.famaFrench.monthlyFactors, factorKeys, minMonth, maxMonth]
  );

  // Loadings Comparison Grouped Bar Chart
  const loadingsCompareOption = useMemo<echarts.EChartsCoreOption>(() => {
    if (!targetReg || !simReg) return {};
    const simColor = isDark ? '#e5a00d' : '#b45309';
    const tgtColor = isDark ? '#d4d4d4' : '#262626';
    const refColor = isDark ? '#4a4a4a' : '#a3a3a3';

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? `${v >= 0 ? '+' : ''}${v.toFixed(3)}` : '—',
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: pal.muted, fontSize: 11 },
        icon: 'rect',
        itemWidth: 10,
        itemHeight: 8,
      },
      grid: { left: 42, right: 16, top: 34, bottom: 28 },
      xAxis: {
        type: 'category',
        data: factorKeys,
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: pal.text, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: pal.muted, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      series: [
        {
          name: 'Target PF',
          type: 'bar',
          barGap: '12%',
          barMaxWidth: 22,
          data: factorKeys.map((k) => targetReg.loadings[k]?.beta ?? 0),
          itemStyle: { color: tgtColor, borderRadius: 1 },
        },
        {
          name: 'Simulated PF',
          type: 'bar',
          barMaxWidth: 22,
          data: factorKeys.map((k) => simReg.loadings[k]?.beta ?? 0),
          itemStyle: { color: simColor, borderRadius: 1 },
        },
        ...(refReg
          ? [
              {
                name: refMeta.symbol,
                type: 'bar' as const,
                barMaxWidth: 22,
                data: factorKeys.map((k) => refReg.loadings[k]?.beta ?? 0),
                itemStyle: { color: refColor, borderRadius: 1 },
              },
            ]
          : []),
      ],
    };
  }, [targetReg, simReg, refReg, factorKeys, refMeta.symbol, pal, isDark]);

  // Simulator Growth Chart
  const simOption = useMemo<echarts.EChartsCoreOption>(() => {
    const { startIdx, endIdx } = getDateRangeIndices(data.dates, startDate, endDate);
    const xDates = data.dates.slice(startIdx, endIdx + 1);
    const targetRebased = rebaseSeries(portfolioSeries, startIdx, endIdx).values;
    const simRebased = rebaseSeries(simSeries, startIdx, endIdx).values;
    const benchRebased = rebaseSeries(refSeries, startIdx, endIdx).values;

    return {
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
      grid: { left: 48, right: 16, top: 34, bottom: 26 },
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
        type: simLogScale ? 'log' : 'value',
        scale: true,
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          formatter: (val: number) => `€${Math.round(val)}`,
        },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      series: [
        {
          name: 'Simulated PF',
          type: 'line',
          data: simRebased,
          showSymbol: false,
          lineStyle: { width: 2.3, color: pal.sma50 },
          itemStyle: { color: pal.sma50 },
        },
        {
          name: 'Target PF',
          type: 'line',
          data: targetRebased,
          showSymbol: false,
          lineStyle: { width: 1.8, color: pal.portfolio, type: 'dashed' },
          itemStyle: { color: pal.portfolio },
        },
        {
          name: refMeta.shortLabel,
          type: 'line',
          data: benchRebased,
          showSymbol: false,
          lineStyle: { width: 1.4, color: pal.muted },
          itemStyle: { color: pal.muted },
        },
      ],
    };
  }, [
    data.dates,
    portfolioSeries,
    simSeries,
    refSeries,
    refMeta.shortLabel,
    startDate,
    endDate,
    simLogScale,
    pal,
  ]);

  const simVsTargetRatio = useMemo(
    () => computeRatioAnalysis(data.dates, simSeries, portfolioSeries, startDate, endDate),
    [data.dates, simSeries, portfolioSeries, startDate, endDate]
  );

  const drawdownOption = useMemo<echarts.EChartsCoreOption>(() => {
    const { startIdx, endIdx } = getDateRangeIndices(data.dates, startDate, endDate);
    const xDates = data.dates.slice(startIdx, endIdx + 1);
    const compareIds = ['EUNL.DE', 'VWCE.DE', 'V80A.DE', 'V60A.DE'];

    const series: echarts.SeriesOption[] = [
      {
        name: 'Portfolio',
        type: 'line',
        data: computeDrawdownSeries(portfolioSeries, startIdx, endIdx),
        showSymbol: false,
        lineStyle: { width: 2.2, color: pal.portfolio },
        itemStyle: { color: pal.portfolio },
        areaStyle: { color: isDark ? 'rgba(240,240,240,0.06)' : 'rgba(18,18,18,0.06)' },
      },
      ...compareIds.map((id) => {
        const m = getInstrumentMeta(data, id);
        return {
          name: m.shortLabel,
          type: 'line' as const,
          data: computeDrawdownSeries(data.prices[id] ?? [], startIdx, endIdx),
          showSymbol: false,
          lineStyle: { width: 1.4, color: m.color },
          itemStyle: { color: m.color },
        };
      }),
    ];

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
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: pal.muted, fontSize: 11 },
        icon: 'rect',
        itemWidth: 12,
        itemHeight: 2,
      },
      grid: { left: 46, right: 16, top: 34, bottom: 26 },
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
      series,
    };
  }, [data, portfolioSeries, startDate, endDate, pal, isDark]);

  const rollingExcessOption = useMemo<echarts.EChartsCoreOption>(() => {
    const res = computeRollingExcessReturn(
      data.dates,
      portfolioSeries,
      refSeries,
      rollingWindow,
      startDate,
      endDate
    );

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}% / yr` : '—',
      },
      grid: { left: 48, right: 16, top: 18, bottom: 26 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: res.dates,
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
        axisLabel: {
          color: pal.muted,
          fontSize: 10,
          fontFamily: 'IBM Plex Mono, monospace',
          formatter: '{value}%',
        },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      visualMap: {
        show: false,
        pieces: [
          { gt: 0, color: pal.pos },
          { lte: 0, color: pal.neg },
        ],
      },
      series: [
        {
          name: `Excess vs ${refMeta.symbol}`,
          type: 'line',
          data: res.values,
          showSymbol: false,
          lineStyle: { width: 1.9 },
          areaStyle: { opacity: 0.12 },
          markLine: {
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { color: pal.refLine, type: 'dashed' },
            data: [{ yAxis: 0 }],
          },
        },
      ],
    };
  }, [data.dates, portfolioSeries, refSeries, refMeta.symbol, rollingWindow, startDate, endDate, pal]);

  const corrOption = useMemo<echarts.EChartsCoreOption>(() => {
    const items = [
      { id: 'PORTFOLIO', label: 'PF', values: portfolioSeries },
      ...data.config.holdings.map((h) => ({
        id: h.ticker,
        label: h.symbol,
        values: data.prices[h.ticker] ?? [],
      })),
      ...['EUNL.DE', 'VWCE.DE', 'V80A.DE', 'V60A.DE', 'V20A.DE', 'IS3S.DE', 'IS3R.DE', 'IQQ0.DE'].map(
        (t) => ({
          id: t,
          label: t.replace('.DE', ''),
          values: data.prices[t] ?? [],
        })
      ),
    ];

    const labels = items.map((x) => x.label);
    const mat = computeCorrelationMatrix(data.dates, items, startDate, endDate);
    const points: [number, number, number][] = [];
    for (let r = 0; r < labels.length; r++) {
      for (let c = 0; c < labels.length; c++) {
        points.push([c, r, mat[r][c]]);
      }
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        position: 'top',
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        formatter: (p: { value: [number, number, number] }) =>
          `${labels[p.value[1]]} vs ${labels[p.value[0]]}: <b>${p.value[2].toFixed(2)}</b>`,
      },
      grid: { left: 50, right: 14, top: 10, bottom: 44 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: pal.text, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace', rotate: 30 },
      },
      yAxis: {
        type: 'category',
        data: labels,
        inverse: true,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: pal.text, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
      },
      visualMap: {
        min: 0.2,
        max: 1.0,
        show: false,
        inRange: {
          color: isDark
            ? ['#141414', '#242424', '#404040', '#73591f']
            : ['#f4f4f1', '#e0dfd9', '#b8b6ac', '#78623a'],
        },
      },
      series: [
        {
          type: 'heatmap',
          data: points,
          label: {
            show: true,
            fontSize: 9,
            fontFamily: 'IBM Plex Mono, monospace',
            formatter: (p: { value: [number, number, number] }) => p.value[2].toFixed(2),
            color: (p: { value: [number, number, number] }) =>
              isDark ? '#f1f3f5' : p.value[2] >= 0.78 ? '#ffffff' : '#111315',
          },
          itemStyle: { borderColor: isDark ? '#111111' : '#ffffff', borderWidth: 1.5 },
        },
      ],
    };
  }, [data, portfolioSeries, startDate, endDate, pal, isDark]);

  const applyPreset = (mode: 'target' | 'noLev' | 'equal' | 'addMom') => {
    if (mode === 'target') {
      setExtraTickers([]);
      setSimWeights(defaultWeights);
    } else if (mode === 'noLev') {
      setExtraTickers([]);
      setSimWeights({
        'JPGL.DE': 45,
        'ZPRV.DE': 28,
        'FLXE.DE': 16,
        'ZPRX.DE': 11,
        '18MF.DE': 0,
      });
    } else if (mode === 'equal') {
      setExtraTickers([]);
      setSimWeights({
        'JPGL.DE': 20,
        'ZPRV.DE': 20,
        'FLXE.DE': 20,
        'ZPRX.DE': 20,
        '18MF.DE': 20,
      });
    } else if (mode === 'addMom') {
      setExtraTickers(['IS3R.DE']);
      setSimWeights({
        'JPGL.DE': 30,
        'ZPRV.DE': 25,
        'FLXE.DE': 15,
        'ZPRX.DE': 10,
        '18MF.DE': 5,
        'IS3R.DE': 15,
      });
    }
  };

  const handleAddTicker = (ticker: string) => {
    if (!ticker || extraTickers.includes(ticker)) return;
    setExtraTickers((prev) => [...prev, ticker]);
    setSimWeights((prev) => ({ ...prev, [ticker]: 10 }));
    setAddTickerChoice('');
  };

  const handleRemoveExtra = (ticker: string) => {
    setExtraTickers((prev) => prev.filter((t) => t !== ticker));
    setSimWeights((prev) => {
      const next = { ...prev };
      delete next[ticker];
      return next;
    });
  };

  const deltaClass = (d: number) => {
    if (Math.abs(d) < 0.005) return 'text-mut';
    return d > 0 ? 'text-pos font-semibold' : 'text-neg font-semibold';
  };

  return (
    <div className="space-y-5">
      {/* Portfolio Weight Simulator */}
      <div className="panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
          <div>
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
              Portfolio Weight Simulator
            </h2>
            <p className="text-[11px] text-mut">
              Adjust weights or add UCITS factor ETFs — updates growth &amp; Fama-French factor
              loadings live below
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              onClick={() => applyPreset('target')}
              className="btn-flat px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide"
            >
              Reset
            </button>
            <button
              onClick={() => applyPreset('noLev')}
              className="btn-flat px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide"
            >
              0% 18MF
            </button>
            <button
              onClick={() => applyPreset('addMom')}
              className="btn-flat px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide"
            >
              +15% IS3R Mom
            </button>
            <button
              onClick={() => applyPreset('equal')}
              className="btn-flat px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide"
            >
              Equal Weight
            </button>
            <span className="mx-0.5 h-3.5 w-px bg-[var(--border-main)]" />
            <button
              onClick={() => setSimLogScale((v) => !v)}
              className={`px-2 py-0.5 font-mono text-[10px] uppercase ${
                simLogScale ? 'btn-flat-active font-semibold' : 'btn-flat text-mut'
              }`}
            >
              Log
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="panel-subtle space-y-2.5 p-3.5 lg:col-span-4">
            {activeSimTickers.map((ticker) => {
              const meta = getInstrumentMeta(data, ticker);
              const raw = simWeights[ticker] ?? 0;
              const normPct = totalSimWeight > 0 ? (raw / totalSimWeight) * 100 : 0;
              const isExtra = extraTickers.includes(ticker);
              return (
                <div key={ticker}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-ink">
                      <span
                        className="h-3 w-[2px]"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="font-mono font-semibold">{meta.symbol}</span>
                      <span className="truncate text-[10px] text-mut">
                        {meta.subtext ?? meta.shortLabel}
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-ink">
                        {normPct.toFixed(1)}%
                      </span>
                      {isExtra && (
                        <button
                          onClick={() => handleRemoveExtra(ticker)}
                          title="Remove from simulation"
                          className="font-mono text-[11px] text-mut hover:text-neg"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={1}
                    value={raw}
                    onChange={(e) =>
                      setSimWeights((prev) => ({
                        ...prev,
                        [ticker]: Number(e.target.value),
                      }))
                    }
                    className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                  />
                </div>
              );
            })}

            {/* Add UCITS Factor or Benchmark ETF to Simulation */}
            {addableBenchmarks.length > 0 && (
              <div className="border-t border-hairline pt-2">
                <select
                  value={addTickerChoice}
                  onChange={(e) => handleAddTicker(e.target.value)}
                  className="input-flat w-full px-2 py-1 font-mono text-[10px]"
                >
                  <option value="">+ Add Factor / Benchmark ETF to simulation…</option>
                  {addableBenchmarks.map((b) => (
                    <option key={b.ticker} value={b.ticker}>
                      {b.symbol} — {b.factorTag ?? b.shortName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="border-t border-hairline pt-2 text-xs">
              <div className="flex justify-between text-mut">
                <span>Simulated ÷ Target</span>
                <span
                  className={`font-mono font-semibold ${
                    (simVsTargetRatio.totalRelativeReturn ?? 0) >= 0 ? 'text-pos' : 'text-neg'
                  }`}
                >
                  {fmtPct(simVsTargetRatio.totalRelativeReturn, 2, true)}
                </span>
              </div>
            </div>

            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b border-hairline font-mono text-[10px] uppercase tracking-wider text-mut">
                  <th className="py-1 text-left">Metric</th>
                  <th className="py-1 text-right text-[var(--accent)]">Simulated</th>
                  <th className="py-1 text-right text-ink">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
                <tr>
                  <td className="py-1 text-mut">CAGR</td>
                  <td className="py-1 text-right text-ink">{fmtPct(simMetrics?.cagr, 2, true)}</td>
                  <td className="py-1 text-right text-sec">{fmtPct(targetMetrics?.cagr, 2, true)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-mut">Volatility</td>
                  <td className="py-1 text-right text-ink">{fmtPct(simMetrics?.volatility, 2)}</td>
                  <td className="py-1 text-right text-sec">{fmtPct(targetMetrics?.volatility, 2)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-mut">Max DD</td>
                  <td className="py-1 text-right text-neg">{fmtPct(simMetrics?.maxDrawdown, 2)}</td>
                  <td className="py-1 text-right text-neg">{fmtPct(targetMetrics?.maxDrawdown, 2)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-mut">Sharpe</td>
                  <td className="py-1 text-right text-ink">{fmtNum(simMetrics?.sharpe, 2)}</td>
                  <td className="py-1 text-right text-sec">{fmtNum(targetMetrics?.sharpe, 2)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-8">
            <EChartBox option={simOption} height={375} />
          </div>
        </div>
      </div>

      {/* Live Fama-French Factor Loadings Calculator */}
      <div className="panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
          <div>
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
              Live Fama-French Loadings Calculator (Target vs. Simulated)
            </h2>
            <p className="text-[11px] text-mut">
              Exact client-side OLS regression on monthly USD-converted returns against Kenneth
              French Developed factors
              {simReg ? ` · n=${simReg.months}m (${simReg.startMonth} – ${simReg.endMonth})` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setFfModelMode('6F')}
              className={`px-2 py-0.5 font-mono text-[10px] uppercase ${
                ffModelMode === '6F' ? 'btn-flat-active font-semibold' : 'btn-flat'
              }`}
            >
              6F (FF5 + Mom)
            </button>
            <button
              onClick={() => setFfModelMode('5F')}
              className={`px-2 py-0.5 font-mono text-[10px] uppercase ${
                ffModelMode === '5F' ? 'btn-flat-active font-semibold' : 'btn-flat'
              }`}
            >
              5F (FF5)
            </button>
          </div>
        </div>

        {targetReg && simReg ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <EChartBox option={loadingsCompareOption} height={305} />
            </div>

            <div className="lg:col-span-5">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-hairline bg-[var(--bg-subtle)] font-mono text-[10px] uppercase tracking-wider text-mut">
                      <th className="py-1.5 pl-2.5 pr-2">Factor</th>
                      <th className="px-2 py-1.5 text-right">Target β</th>
                      <th className="px-2 py-1.5 text-right text-[var(--accent)]">Sim β</th>
                      <th className="px-2 py-1.5 text-right">Δ (Sim−Tgt)</th>
                      <th className="py-1.5 pl-2 pr-2.5 text-right">t (Sim)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
                    {factorKeys.map((k) => {
                      const tB = targetReg.loadings[k]?.beta ?? 0;
                      const sL = simReg.loadings[k];
                      const sB = sL?.beta ?? 0;
                      const diff = sB - tB;
                      const stars =
                        sL && sL.pValue < 0.01 ? '**' : sL && sL.pValue < 0.05 ? '*' : '';
                      return (
                        <tr key={k} className="hover:bg-[var(--bg-hover)]">
                          <td className="py-2 pl-2.5 pr-2 font-semibold text-ink">{k}</td>
                          <td className="px-2 py-2 text-right text-sec">
                            {tB >= 0 ? '+' : ''}
                            {tB.toFixed(2)}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold text-ink">
                            {sB >= 0 ? '+' : ''}
                            {sB.toFixed(2)}
                            <span className="text-[10px] text-mut">{stars}</span>
                          </td>
                          <td className={`px-2 py-2 text-right ${deltaClass(diff)}`}>
                            {diff >= 0 ? '+' : ''}
                            {diff.toFixed(2)}
                          </td>
                          <td className="py-2 pl-2 pr-2.5 text-right text-mut">
                            {sL ? sL.tStat.toFixed(2) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                    {/* Model fit summary rows */}
                    <tr className="border-t border-hairline bg-[var(--bg-subtle)]/50">
                      <td className="py-1.5 pl-2.5 pr-2 text-mut">R²</td>
                      <td className="px-2 py-1.5 text-right text-sec">
                        {(targetReg.r2 * 100).toFixed(1)}%
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold text-ink">
                        {(simReg.r2 * 100).toFixed(1)}%
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right ${deltaClass(simReg.r2 - targetReg.r2)}`}
                      >
                        {fmtPct(simReg.r2 - targetReg.r2, 1, true)}
                      </td>
                      <td className="py-1.5 pl-2 pr-2.5 text-right text-mut">—</td>
                    </tr>
                    <tr className="bg-[var(--bg-subtle)]/50">
                      <td className="py-1.5 pl-2.5 pr-2 text-mut">Ann. α</td>
                      <td className="px-2 py-1.5 text-right text-sec">
                        {fmtPct(targetReg.alphaAnnualized, 2, true)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold text-ink">
                        {fmtPct(simReg.alphaAnnualized, 2, true)}
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right ${deltaClass(
                          simReg.alphaAnnualized - targetReg.alphaAnnualized
                        )}`}
                      >
                        {fmtPct(simReg.alphaAnnualized - targetReg.alphaAnnualized, 2, true)}
                      </td>
                      <td className="py-1.5 pl-2 pr-2.5 text-right text-mut">
                        {simReg.alphaTStat.toFixed(2)}
                      </td>
                    </tr>
                    <tr className="bg-[var(--bg-subtle)]/50">
                      <td className="py-1.5 pl-2.5 pr-2 text-mut">Resid. Vol</td>
                      <td className="px-2 py-1.5 text-right text-sec">
                        {fmtPct(targetReg.residualVolAnnualized, 2)}
                      </td>
                      <td className="px-2 py-1.5 text-right text-ink">
                        {fmtPct(simReg.residualVolAnnualized, 2)}
                      </td>
                      <td className="px-2 py-1.5 text-right text-mut">
                        {fmtPct(
                          simReg.residualVolAnnualized - targetReg.residualVolAnnualized,
                          2,
                          true
                        )}
                      </td>
                      <td className="py-1.5 pl-2 pr-2.5 text-right text-mut">—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <p className="py-4 font-mono text-xs text-mut">
            Insufficient overlapping monthly history (&lt; 12 months) in the selected date window to
            compute OLS factor loadings. Widen the Period window above (e.g. Nov 2020 or 3Y+).
          </p>
        )}
      </div>

      {/* Drawdowns + Rolling Excess Return */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="panel p-4 lg:col-span-6">
          <div className="mb-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
              Underwater Drawdowns
            </h3>
            <p className="text-[11px] text-mut">
              Peak-to-trough decline in EUR across Portfolio, MSCI World, FTSE All-World &amp;
              LifeStrategy
            </p>
          </div>
          <EChartBox option={drawdownOption} height={295} />
        </div>

        <div className="panel p-4 lg:col-span-6">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
                Rolling Annualized Excess Return vs. {refMeta.shortLabel}
              </h3>
              <p className="text-[11px] text-mut">
                Portfolio annualized return minus benchmark over trailing window
              </p>
            </div>
            <div className="flex gap-1">
              {[
                [126, '6M'],
                [252, '1Y'],
                [756, '3Y'],
              ].map(([days, label]) => (
                <button
                  key={days}
                  onClick={() => setRollingWindow(Number(days))}
                  className={`px-2 py-0.5 font-mono text-[10px] ${
                    rollingWindow === days ? 'btn-flat-active font-semibold' : 'btn-flat'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <EChartBox option={rollingExcessOption} height={295} />
        </div>
      </div>

      {/* Correlation Heatmap */}
      <div className="panel p-4">
        <div className="mb-2">
          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
            Daily Return Correlation Matrix (EUR)
          </h3>
          <p className="text-[11px] text-mut">
            Portfolio, holdings, core benchmarks, LifeStrategy funds, and UCITS Value / Momentum /
            Min Vol ETFs
          </p>
        </div>
        <EChartBox option={corrOption} height={430} />
      </div>
    </div>
  );
}
