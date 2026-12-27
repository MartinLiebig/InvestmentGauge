import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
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
  getDateRangeIndices,
  getInstrumentMeta,
  getSeriesById,
  rebaseSeries,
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
}

export function RiskLabTab({
  data,
  portfolioSeries,
  startDate,
  endDate,
  rebalance,
  primaryBenchmark,
}: RiskLabTabProps) {
  const defaultWeights = useMemo(() => {
    const m: Record<string, number> = {};
    for (const h of data.config.holdings) {
      m[h.ticker] = Math.round(h.weight * 100);
    }
    return m;
  }, [data.config.holdings]);

  const [simWeights, setSimWeights] = useState<Record<string, number>>(defaultWeights);
  const [rollingWindow, setRollingWindow] = useState<number>(252);

  const totalSimWeight = useMemo(
    () => Object.values(simWeights).reduce((s, v) => s + v, 0),
    [simWeights]
  );

  const simSeries = useMemo(
    () => simulatePortfolio(data.dates, data.prices, simWeights, rebalance),
    [data.dates, data.prices, simWeights, rebalance]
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

  // Simulator Growth + Custom/Target Ratio Chart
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
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? `€${v.toFixed(2)}` : '—'),
      },
      legend: {
        top: 0,
        textStyle: { color: '#94a3b8', fontSize: 11 },
        itemWidth: 12,
        itemHeight: 3,
      },
      grid: { left: 52, right: 18, top: 34, bottom: 28 },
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
      series: [
        {
          name: 'Simulated Portfolio',
          type: 'line',
          data: simRebased,
          showSymbol: false,
          lineStyle: { width: 2.5, color: '#10b981' },
          itemStyle: { color: '#10b981' },
        },
        {
          name: 'Target Portfolio',
          type: 'line',
          data: targetRebased,
          showSymbol: false,
          lineStyle: { width: 2, color: '#38bdf8', type: 'dashed' },
          itemStyle: { color: '#38bdf8' },
        },
        {
          name: refMeta.shortLabel,
          type: 'line',
          data: benchRebased,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#94a3b8' },
          itemStyle: { color: '#94a3b8' },
        },
      ],
    };
  }, [data.dates, portfolioSeries, simSeries, refSeries, refMeta.shortLabel, startDate, endDate]);

  const simVsTargetRatio = useMemo(
    () => computeRatioAnalysis(data.dates, simSeries, portfolioSeries, startDate, endDate),
    [data.dates, simSeries, portfolioSeries, startDate, endDate]
  );

  // Underwater Drawdowns Comparison
  const drawdownOption = useMemo<echarts.EChartsCoreOption>(() => {
    const { startIdx, endIdx } = getDateRangeIndices(data.dates, startDate, endDate);
    const xDates = data.dates.slice(startIdx, endIdx + 1);
    const compareIds = ['EUNL.DE', 'VWCE.DE', 'V80A.DE', 'V60A.DE'];

    const series: echarts.SeriesOption[] = [
      {
        name: 'My Portfolio',
        type: 'line',
        data: computeDrawdownSeries(portfolioSeries, startIdx, endIdx),
        showSymbol: false,
        lineStyle: { width: 2.3, color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
        areaStyle: { color: 'rgba(56, 189, 248, 0.14)' },
      },
      ...compareIds.map((id) => {
        const m = getInstrumentMeta(data, id);
        return {
          name: m.shortLabel,
          type: 'line' as const,
          data: computeDrawdownSeries(data.prices[id] ?? [], startIdx, endIdx),
          showSymbol: false,
          lineStyle: { width: 1.5, color: m.color },
          itemStyle: { color: m.color },
        };
      }),
    ];

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        valueFormatter: (v: unknown) => (typeof v === 'number' ? `${v.toFixed(2)}%` : '—'),
      },
      legend: {
        top: 0,
        textStyle: { color: '#94a3b8', fontSize: 11 },
        itemWidth: 12,
        itemHeight: 3,
      },
      grid: { left: 50, right: 18, top: 34, bottom: 28 },
      xAxis: {
        type: 'category',
        data: xDates,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        max: 0,
        axisLabel: { color: '#64748b', fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      series,
    };
  }, [data, portfolioSeries, startDate, endDate]);

  // Rolling Excess Return Chart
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
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}% / yr` : '—',
      },
      grid: { left: 52, right: 18, top: 20, bottom: 28 },
      xAxis: {
        type: 'category',
        data: res.dates,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#64748b', fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      visualMap: {
        show: false,
        pieces: [
          { gt: 0, color: '#10b981' },
          { lte: 0, color: '#f43f5e' },
        ],
      },
      series: [
        {
          name: `Excess vs ${refMeta.shortLabel}`,
          type: 'line',
          data: res.values,
          showSymbol: false,
          lineStyle: { width: 2 },
          areaStyle: { opacity: 0.18 },
          markLine: {
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { color: '#64748b', type: 'dashed' },
            data: [{ yAxis: 0 }],
          },
        },
      ],
    };
  }, [data.dates, portfolioSeries, refSeries, refMeta.shortLabel, rollingWindow, startDate, endDate]);

  // Correlation Matrix Heatmap
  const corrOption = useMemo<echarts.EChartsCoreOption>(() => {
    const items = [
      { id: 'PORTFOLIO', label: 'PF', values: portfolioSeries },
      ...data.config.holdings.map((h) => ({
        id: h.ticker,
        label: h.symbol,
        values: data.prices[h.ticker] ?? [],
      })),
      ...['EUNL.DE', 'VWCE.DE', 'V80A.DE', 'V60A.DE', 'V20A.DE'].map((t) => ({
        id: t,
        label: t.replace('.DE', ''),
        values: data.prices[t] ?? [],
      })),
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
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        formatter: (p: { value: [number, number, number] }) =>
          `${labels[p.value[1]]} vs ${labels[p.value[0]]}: <b>${p.value[2].toFixed(2)}</b>`,
      },
      grid: { left: 52, right: 16, top: 14, bottom: 48 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: '#cbd5e1', fontSize: 10, rotate: 30 },
        splitArea: { show: true, areaStyle: { color: ['#0b1120', '#0f172a'] } },
      },
      yAxis: {
        type: 'category',
        data: labels,
        inverse: true,
        axisLabel: { color: '#cbd5e1', fontSize: 10 },
        splitArea: { show: true, areaStyle: { color: ['#0b1120', '#0f172a'] } },
      },
      visualMap: {
        min: 0.2,
        max: 1.0,
        show: false,
        inRange: {
          color: ['#0f172a', '#1e3a5f', '#0284c7', '#10b981'],
        },
      },
      series: [
        {
          type: 'heatmap',
          data: points,
          label: {
            show: true,
            color: '#f8fafc',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: (p: { value: [number, number, number] }) => p.value[2].toFixed(2),
          },
          itemStyle: { borderColor: '#070b14', borderWidth: 2 },
        },
      ],
    };
  }, [data, portfolioSeries, startDate, endDate]);

  const applyPreset = (mode: 'target' | 'noLev' | 'equal') => {
    if (mode === 'target') {
      setSimWeights(defaultWeights);
    } else if (mode === 'noLev') {
      setSimWeights({
        'JPGL.DE': 45,
        'ZPRV.DE': 28,
        'FLXE.DE': 16,
        'ZPRX.DE': 11,
        '18MF.DE': 0,
      });
    } else {
      setSimWeights({
        'JPGL.DE': 20,
        'ZPRV.DE': 20,
        'FLXE.DE': 20,
        'ZPRX.DE': 20,
        '18MF.DE': 20,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Interactive Weight & Rebalancing Simulator */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Interactive Portfolio Weight Lab (Live Client-Side Simulation)
            </h2>
            <p className="text-xs text-slate-400">
              Adjust weights to test scenarios (e.g., removing 18MF 2x leverage or increasing SCV tilt)
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => applyPreset('target')}
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Target
            </button>
            <button
              onClick={() => applyPreset('noLev')}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 ring-1 ring-slate-700 hover:bg-slate-800"
            >
              Unlevered (0% 18MF)
            </button>
            <button
              onClick={() => applyPreset('equal')}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 ring-1 ring-slate-700 hover:bg-slate-800"
            >
              Equal Weight (20% each)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Sliders */}
          <div className="space-y-3 rounded-lg bg-slate-950/60 p-3.5 ring-1 ring-slate-800/70 lg:col-span-4">
            {data.config.holdings.map((h) => {
              const raw = simWeights[h.ticker] ?? 0;
              const normPct = totalSimWeight > 0 ? (raw / totalSimWeight) * 100 : 0;
              return (
                <div key={h.ticker}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-slate-200">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: h.color }}
                      />
                      <span className="font-mono">{h.symbol}</span>
                      <span className="text-[11px] text-slate-500">({h.role})</span>
                    </span>
                    <span className="font-mono font-semibold text-sky-300">
                      {normPct.toFixed(1)}%
                    </span>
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
                        [h.ticker]: Number(e.target.value),
                      }))
                    }
                    className="h-1.5 w-full cursor-pointer accent-sky-400"
                  />
                </div>
              );
            })}

            <div className="border-t border-slate-800 pt-2.5 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Normalized Sum</span>
                <span className="font-mono text-slate-200">100.0%</span>
              </div>
              <div className="mt-1 flex justify-between text-slate-400">
                <span>Simulated ÷ Target</span>
                <span
                  className={`font-mono font-semibold ${
                    (simVsTargetRatio.totalRelativeReturn ?? 0) >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {fmtPct(simVsTargetRatio.totalRelativeReturn, 2, true)}
                </span>
              </div>
            </div>

            {/* Compact side-by-side metrics */}
            <table className="mt-2 w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                  <th className="py-1 text-left">Metric</th>
                  <th className="py-1 text-right text-emerald-400">Sim</th>
                  <th className="py-1 text-right text-sky-400">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50 font-mono text-[11px]">
                <tr>
                  <td className="py-1 text-slate-400">CAGR</td>
                  <td className="py-1 text-right text-slate-100">{fmtPct(simMetrics?.cagr, 2, true)}</td>
                  <td className="py-1 text-right text-slate-300">{fmtPct(targetMetrics?.cagr, 2, true)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-slate-400">Volatility</td>
                  <td className="py-1 text-right text-slate-100">{fmtPct(simMetrics?.volatility, 2)}</td>
                  <td className="py-1 text-right text-slate-300">{fmtPct(targetMetrics?.volatility, 2)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-slate-400">Max DD</td>
                  <td className="py-1 text-right text-rose-400">{fmtPct(simMetrics?.maxDrawdown, 2)}</td>
                  <td className="py-1 text-right text-rose-300">{fmtPct(targetMetrics?.maxDrawdown, 2)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-slate-400">Sharpe</td>
                  <td className="py-1 text-right text-slate-100">{fmtNum(simMetrics?.sharpe, 2)}</td>
                  <td className="py-1 text-right text-slate-300">{fmtNum(targetMetrics?.sharpe, 2)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-8">
            <EChartBox option={simOption} height={355} />
          </div>
        </div>
      </div>

      {/* Drawdowns + Rolling Excess Return */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 lg:col-span-6">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Underwater Drawdowns — Portfolio vs. Benchmarks
            </h3>
            <p className="text-xs text-slate-400">
              Peak-to-trough decline in EUR (includes LifeStrategy 80% &amp; 60%)
            </p>
          </div>
          <EChartBox option={drawdownOption} height={300} />
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 lg:col-span-6">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Rolling Annualized Excess Return vs. {refMeta.shortLabel}
              </h3>
              <p className="text-xs text-slate-400">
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
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    rollingWindow === days
                      ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40'
                      : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <EChartBox option={rollingExcessOption} height={300} />
        </div>
      </div>

      {/* Correlation Heatmap */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="mb-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Daily Return Correlation Matrix (EUR)
          </h3>
          <p className="text-xs text-slate-400">
            Diversification across factor sleeves, global equity benchmarks, and LifeStrategy funds
          </p>
        </div>
        <EChartBox option={corrOption} height={390} />
      </div>
    </div>
  );
}
