import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import type { DashboardData, RegressionResult } from '../types';
import {
  computePerformanceMetrics,
  computeRatioAnalysis,
  fmtNum,
  fmtPct,
  getChartPalette,
  getInstrumentMeta,
} from '../utils/analytics';
import { EChartBox } from './EChartBox';

interface FactorsTabProps {
  data: DashboardData;
  portfolioSeries: (number | null)[];
  startDate: string;
  endDate: string;
  onOpenRatio: (num: string, den: string) => void;
  isDark: boolean;
}

const FACTOR_META: Record<string, { label: string; desc: string; color: string }> = {
  'Mkt-RF': { label: 'Market (Mkt-RF)', desc: 'Equity market risk premium', color: '#1e3a5f' },
  SMB: { label: 'Size (SMB)', desc: 'Small Minus Big market cap', color: '#15803d' },
  HML: { label: 'Value (HML)', desc: 'High Minus Low book-to-market', color: '#b45309' },
  RMW: { label: 'Profitability (RMW)', desc: 'Robust Minus Weak operating profit', color: '#6d28d9' },
  CMA: { label: 'Investment (CMA)', desc: 'Conservative Minus Aggressive capex', color: '#0f766e' },
  WML: { label: 'Momentum (WML)', desc: 'Winners Minus Losers (12-2m)', color: '#b91c1c' },
};

export function FactorsTab({
  data,
  portfolioSeries,
  startDate,
  endDate,
  onOpenRatio,
  isDark,
}: FactorsTabProps) {
  const [modelMode, setModelMode] = useState<'6F' | '5F'>('6F');
  const [selectedId, setSelectedId] = useState<string>('PORTFOLIO');

  const pal = useMemo(() => getChartPalette(isDark), [isDark]);
  const ff = data.famaFrench;
  const regressions: Record<string, RegressionResult> =
    modelMode === '6F' ? ff.regressions6F : ff.regressions5F;
  const factorKeys =
    modelMode === '6F'
      ? ['Mkt-RF', 'SMB', 'HML', 'RMW', 'CMA', 'WML']
      : ['Mkt-RF', 'SMB', 'HML', 'RMW', 'CMA'];

  const ucitsFactorBenchmarks = useMemo(
    () => data.config.benchmarks.filter((b) => b.group === 'factor'),
    [data.config.benchmarks]
  );

  const activeReg = regressions[selectedId];
  const activeMeta = useMemo(() => getInstrumentMeta(data, selectedId), [data, selectedId]);

  const tableGroups = useMemo(() => {
    const groups = [
      {
        title: 'Portfolio',
        ids: ['PORTFOLIO'].filter((id) => Boolean(regressions[id])),
      },
      {
        title: 'Portfolio Constituents',
        ids: data.config.holdings.map((h) => h.ticker).filter((id) => Boolean(regressions[id])),
      },
      {
        title: 'UCITS Single-Factor ETFs (MSCI World: Value, Size, Small Cap, Quality, Momentum, Low Vol)',
        ids: ucitsFactorBenchmarks.map((b) => b.ticker).filter((id) => Boolean(regressions[id])),
      },
      {
        title: 'Core & Vanguard LifeStrategy Benchmarks',
        ids: data.config.benchmarks
          .filter((b) => b.group === 'core' || b.group === 'lifestrategy')
          .map((b) => b.ticker)
          .filter((id) => Boolean(regressions[id])),
      },
    ];
    return groups.filter((g) => g.ids.length > 0);
  }, [data, regressions, ucitsFactorBenchmarks]);

  const allSelectableIds = useMemo(
    () => tableGroups.flatMap((g) => g.ids),
    [tableGroups]
  );

  // Investable UCITS Factor ETFs vs MSCI World (EUNL) Relative Ratio Chart
  const ucitsRatioOption = useMemo<echarts.EChartsCoreOption>(() => {
    const eunl = data.prices['EUNL.DE'] ?? [];
    const pfRatio = computeRatioAnalysis(data.dates, portfolioSeries, eunl, startDate, endDate);

    const series: echarts.SeriesOption[] = [
      {
        name: 'My Portfolio ÷ EUNL',
        type: 'line',
        data: pfRatio.indexedRatio,
        showSymbol: false,
        lineStyle: { width: 2.5, color: pal.portfolio },
        itemStyle: { color: pal.portfolio },
        z: 10,
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: pal.refLine, type: 'dashed', width: 1 },
          label: { formatter: '100', color: pal.muted, fontSize: 10 },
          data: [{ yAxis: 100 }],
        },
      },
      ...ucitsFactorBenchmarks.map((b) => {
        const r = computeRatioAnalysis(data.dates, data.prices[b.ticker] ?? [], eunl, startDate, endDate);
        return {
          name: `${b.factorTag ?? b.shortName} (${b.symbol})`,
          type: 'line' as const,
          data: r.indexedRatio,
          showSymbol: false,
          lineStyle: { width: 1.5, color: b.color },
          itemStyle: { color: b.color },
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
      grid: { left: 48, right: 16, top: 44, bottom: 28 },
      xAxis: {
        type: 'category',
        data: pfRatio.dates,
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: pal.muted, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: pal.muted, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      series,
    };
  }, [data, portfolioSeries, ucitsFactorBenchmarks, startDate, endDate, pal]);

  // Compact UCITS Factor ETF summary rows (return, CAGR, vol, ratio vs EUNL)
  const ucitsFactorStats = useMemo(() => {
    const eunl = data.prices['EUNL.DE'] ?? [];
    return ucitsFactorBenchmarks.map((b) => {
      const s = data.prices[b.ticker] ?? [];
      const m = computePerformanceMetrics(data.dates, s, startDate, endDate, eunl);
      const r = computeRatioAnalysis(data.dates, s, eunl, startDate, endDate);
      return { b, m, r };
    });
  }, [data, ucitsFactorBenchmarks, startDate, endDate]);

  // Factor Loadings Bar Chart
  const barOption = useMemo<echarts.EChartsCoreOption>(() => {
    if (!activeReg) return {};
    const values = factorKeys.map((k) => {
      const l = activeReg.loadings[k];
      const sig = l && l.pValue < 0.05;
      const baseColor =
        k === 'Mkt-RF' && isDark ? '#60a5fa' : (FACTOR_META[k]?.color ?? pal.portfolio);
      return {
        value: l?.beta ?? 0,
        itemStyle: {
          color: baseColor,
          opacity: sig ? 1 : 0.35,
          borderRadius: 2,
        },
      };
    });

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const item = arr[0] as { name?: string };
          const key = item?.name ?? '';
          const l = activeReg.loadings[key];
          if (!l) return key;
          const sigLabel =
            l.pValue < 0.01
              ? 'p < 0.01 (**)'
              : l.pValue < 0.05
                ? 'p < 0.05 (*)'
                : `p = ${l.pValue.toFixed(2)} (n.s.)`;
          return `
            <div style="font-weight:600;margin-bottom:3px">${FACTOR_META[key]?.label ?? key}</div>
            <div>Beta: <b>${l.beta >= 0 ? '+' : ''}${l.beta.toFixed(3)}</b></div>
            <div>t-stat: <b>${l.tStat.toFixed(2)}</b> (${sigLabel})</div>
            <div>SE: ${l.se.toFixed(3)}</div>
          `;
        },
      },
      grid: { left: 42, right: 16, top: 24, bottom: 28 },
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
          type: 'bar',
          barMaxWidth: 42,
          data: values,
          label: {
            show: true,
            position: 'top',
            color: pal.text,
            fontSize: 10,
            fontFamily: 'IBM Plex Mono, monospace',
            formatter: (p: { dataIndex: number }) => {
              const key = factorKeys[p.dataIndex];
              const l = activeReg.loadings[key];
              if (!l) return '';
              const stars = l.pValue < 0.01 ? '**' : l.pValue < 0.05 ? '*' : '';
              return `${l.beta >= 0 ? '+' : ''}${l.beta.toFixed(2)}${stars}`;
            },
          },
        },
      ],
    };
  }, [activeReg, factorKeys, pal, isDark]);

  // Rolling 36M Portfolio Factor Loadings
  const rollingOption = useMemo<echarts.EChartsCoreOption>(() => {
    const pts = ff.rollingPortfolio6F ?? [];
    if (!pts.length) return {};
    const months = pts.map((p) => p.month);
    const fNames = ['Mkt-RF', 'SMB', 'HML', 'RMW', 'CMA', 'WML'];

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
      grid: { left: 42, right: 16, top: 34, bottom: 26 },
      xAxis: {
        type: 'category',
        data: months,
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: pal.muted, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: pal.muted, fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' },
        splitLine: { lineStyle: { color: pal.splitLine } },
      },
      series: fNames.map((fn) => {
        const col = fn === 'Mkt-RF' && isDark ? '#60a5fa' : FACTOR_META[fn].color;
        return {
          name: fn,
          type: 'line',
          data: pts.map((p) => Number(p[fn] ?? 0)),
          showSymbol: false,
          lineStyle: { width: fn === 'Mkt-RF' || fn === 'SMB' || fn === 'HML' ? 2.1 : 1.3, color: col },
          itemStyle: { color: col },
        };
      }),
    };
  }, [ff.rollingPortfolio6F, pal, isDark]);

  if (!ff.available) {
    return (
      <div className="panel p-6 text-xs text-neg">
        Fama-French regression data is unavailable: {ff.error ?? 'Unknown error'}.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Investable UCITS Single-Factor ETFs vs MSCI World */}
      <div className="panel p-4">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[13px] font-semibold text-ink">
              Investable UCITS Factor Premia vs. MSCI World (EUNL)
            </h2>
            <p className="text-[11px] text-mut">
              Indexed ratios (100 baseline) of standard iShares Edge MSCI World factor ETFs (Value,
              Size, Small Cap, Quality, Momentum, Min Vol) alongside your Portfolio
            </p>
          </div>
          <span className="font-mono text-[11px] text-mut">
            Window: {startDate} → {endDate}
          </span>
        </div>

        <EChartBox option={ucitsRatioOption} height={310} />

        {/* Compact horizontal strip of UCITS factor cards */}
        <div className="mt-3 grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-t border-hairline sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          {ucitsFactorStats.map(({ b, m, r }) => (
            <button
              key={b.ticker}
              onClick={() => onOpenRatio(b.ticker, 'EUNL.DE')}
              className="px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
              title={`Open ${b.symbol} ÷ EUNL in Ratio Explorer`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: b.color }}
                  />
                  {b.symbol}
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    (r.totalRelativeReturn ?? 0) >= 0 ? 'text-pos' : 'text-neg'
                  }`}
                >
                  {fmtPct(r.totalRelativeReturn, 1, true)}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-mut">{b.factorTag}</div>
              <div className="mt-1 font-mono text-[10px] text-sec">
                CAGR {fmtPct(m?.cagr, 1, true)} · Vol {fmtPct(m?.volatility, 1)}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Regression Controls */}
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div>
          <span className="text-[13px] font-semibold text-ink">
            Fama-French Academic Factor Regressions
          </span>
          <span className="ml-2 font-mono text-[11px] text-mut">
            Ken French Developed Factors · Latest month {ff.latestFactorMonth ?? '—'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-[2px] border border-hairline">
            <button
              onClick={() => setModelMode('6F')}
              className={`px-2.5 py-1 text-[11px] font-medium ${
                modelMode === '6F'
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--bg-panel)] text-sec hover:text-ink'
              }`}
            >
              6-Factor (FF5 + Mom)
            </button>
            <button
              onClick={() => setModelMode('5F')}
              className={`border-l border-hairline px-2.5 py-1 text-[11px] font-medium ${
                modelMode === '5F'
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--bg-panel)] text-sec hover:text-ink'
              }`}
            >
              5-Factor (FF5)
            </button>
          </div>

          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="input-flat px-2.5 py-1 text-xs font-medium"
          >
            {allSelectableIds.map((id) => {
              const m = getInstrumentMeta(data, id);
              return (
                <option key={id} value={id}>
                  {m.label}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Bar Chart + Rolling 36M Loadings */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="panel p-4 lg:col-span-6">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[13px] font-semibold text-ink">
                Factor Loadings — {activeMeta.label}
              </h3>
              <p className="text-[11px] text-mut">
                Solid bars: p &lt; 0.05 (* p &lt; 0.05, ** p &lt; 0.01) · Faded bars: not significant
              </p>
            </div>
            {activeReg && (
              <span className="font-mono text-[11px] text-mut">
                n={activeReg.months}m ({activeReg.startMonth} – {activeReg.endMonth})
              </span>
            )}
          </div>

          <EChartBox option={barOption} height={275} />

          {activeReg && (
            <div className="mt-2 grid grid-cols-4 border-t border-hairline-subtle pt-2.5 text-center">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-mut">R² / Adj R²</div>
                <div className="font-mono text-xs font-semibold text-ink">
                  {(activeReg.r2 * 100).toFixed(1)}% / {(activeReg.adjR2 * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-mut">Ann. Alpha</div>
                <div
                  className={`font-mono text-xs font-semibold ${
                    activeReg.alphaAnnualized >= 0 ? 'text-pos' : 'text-neg'
                  }`}
                >
                  {fmtPct(activeReg.alphaAnnualized, 2, true)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-mut">Alpha t-stat</div>
                <div className="font-mono text-xs font-semibold text-ink">
                  {fmtNum(activeReg.alphaTStat, 2)} (p={activeReg.alphaPValue.toFixed(2)})
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-mut">Resid. Vol</div>
                <div className="font-mono text-xs font-semibold text-sec">
                  {fmtPct(activeReg.residualVolAnnualized, 2)}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="panel p-4 lg:col-span-6">
          <div className="mb-2">
            <h3 className="text-[13px] font-semibold text-ink">
              Rolling 36-Month Portfolio Factor Loadings (6F)
            </h3>
            <p className="text-[11px] text-mut">
              Stability of Market Beta, Size (SMB), Value (HML), Quality (RMW), Investment (CMA),
              and Momentum (WML)
            </p>
          </div>
          <EChartBox option={rollingOption} height={325} />
        </div>
      </div>

      {/* Grouped Factor Exposure Matrix */}
      <div className="panel overflow-hidden">
        <div className="border-b border-hairline px-4 py-3">
          <h3 className="text-[13px] font-semibold text-ink">
            Factor Loading Matrix — Portfolio, Holdings, UCITS Factor ETFs &amp; Benchmarks ({modelMode})
          </h3>
          <p className="text-[11px] text-mut">
            Select any row to inspect its bar chart above. Shaded values indicate statistical
            significance (p &lt; 0.05).
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-hairline bg-[var(--bg-subtle)] text-[10px] font-semibold uppercase tracking-wider text-mut">
                <th className="py-2 pl-4 pr-2">Instrument</th>
                <th className="px-2 py-2 text-right">n (mo)</th>
                {factorKeys.map((k) => (
                  <th key={k} className="px-2 py-2 text-right">
                    {k}
                  </th>
                ))}
                <th className="px-2 py-2 text-right">Ann. α</th>
                <th className="py-2 pl-2 pr-4 text-right">R²</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {tableGroups.map((group) => (
                <FragmentGroup
                  key={group.title}
                  title={group.title}
                  ids={group.ids}
                  data={data}
                  regressions={regressions}
                  factorKeys={factorKeys}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                />
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t border-hairline bg-[var(--bg-subtle)] px-4 py-3 text-[11px] text-sec">
          <strong className="font-semibold text-ink">Methodology:</strong> {ff.methodology} Low
          Volatility (IQQ0) typically exhibits a defensive market beta (&lt; 0.85) with positive
          RMW/CMA tilt. Note that Vanguard LifeStrategy bond allocations are EUR-hedged, which adds
          modest USD equity covariance when converted via EURUSD=X.
        </div>
      </div>
    </div>
  );
}

function FragmentGroup({
  title,
  ids,
  data,
  regressions,
  factorKeys,
  selectedId,
  onSelect,
}: {
  title: string;
  ids: string[];
  data: DashboardData;
  regressions: Record<string, RegressionResult>;
  factorKeys: string[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      <tr className="border-y border-hairline bg-[var(--bg-subtle)]/70">
        <td
          colSpan={factorKeys.length + 4}
          className="px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-mut"
        >
          {title}
        </td>
      </tr>
      {ids.map((id) => {
        const reg = regressions[id];
        const meta = getInstrumentMeta(data, id);
        const isSelected = id === selectedId;
        return (
          <tr
            key={id}
            onClick={() => onSelect(id)}
            className={`cursor-pointer border-b border-hairline-subtle transition-colors ${
              isSelected
                ? 'bg-[var(--accent-soft)]'
                : 'hover:bg-[var(--bg-hover)]'
            }`}
          >
            <td className="py-2 pl-4 pr-2">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                <span className="font-mono text-xs font-semibold text-ink">{meta.symbol}</span>
                <span className="text-[11px] text-sec">{meta.shortLabel}</span>
                {meta.subtext && meta.subtext !== meta.shortLabel && (
                  <span className="hidden text-[10px] text-mut xl:inline">· {meta.subtext}</span>
                )}
              </div>
            </td>
            <td className="px-2 py-2 text-right font-mono text-[11px] text-mut">{reg.months}</td>
            {factorKeys.map((k) => {
              const l = reg.loadings[k];
              const sig = l.pValue < 0.05;
              return (
                <td key={k} className="px-2 py-2 text-right font-mono text-[11px]">
                  <span
                    className={`inline-block rounded-[2px] px-1.5 py-0.5 ${heatStyle(k, l.beta, sig)}`}
                    title={`t = ${l.tStat.toFixed(2)}, p = ${l.pValue.toFixed(3)}`}
                  >
                    {l.beta >= 0 ? '+' : ''}
                    {l.beta.toFixed(2)}
                    {l.pValue < 0.01 ? '**' : l.pValue < 0.05 ? '*' : ''}
                  </span>
                </td>
              );
            })}
            <td
              className={`px-2 py-2 text-right font-mono text-[11px] ${
                reg.alphaAnnualized >= 0 ? 'text-pos' : 'text-neg'
              }`}
            >
              {fmtPct(reg.alphaAnnualized, 2, true)}
            </td>
            <td className="py-2 pl-2 pr-4 text-right font-mono text-[11px] text-ink">
              {(reg.r2 * 100).toFixed(1)}%
            </td>
          </tr>
        );
      })}
    </>
  );
}

function heatStyle(factor: string, beta: number, sig: boolean): string {
  if (factor === 'Mkt-RF') {
    return sig ? 'font-semibold text-ink' : 'text-mut';
  }
  if (!sig) return 'text-mut';
  if (beta >= 0.12) return 'font-semibold bg-[var(--pos-bg)] text-pos';
  if (beta <= -0.12) return 'font-semibold bg-[var(--neg-bg)] text-neg';
  return 'text-ink';
}
