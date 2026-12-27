import { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import type * as echarts from 'echarts';
import type { DashboardData, RegressionResult } from '../types';
import { fmtNum, fmtPct, getInstrumentMeta } from '../utils/analytics';
import { EChartBox } from './EChartBox';

interface FactorsTabProps {
  data: DashboardData;
}

const FACTOR_META: Record<string, { label: string; desc: string; color: string }> = {
  'Mkt-RF': { label: 'Market (Mkt-RF)', desc: 'Equity market risk premium', color: '#38bdf8' },
  SMB: { label: 'Size (SMB)', desc: 'Small Minus Big market cap', color: '#10b981' },
  HML: { label: 'Value (HML)', desc: 'High Minus Low book-to-market', color: '#f59e0b' },
  RMW: { label: 'Profitability (RMW)', desc: 'Robust Minus Weak operating profit', color: '#a78bfa' },
  CMA: { label: 'Investment (CMA)', desc: 'Conservative Minus Aggressive capex', color: '#2dd4bf' },
  WML: { label: 'Momentum (WML)', desc: 'Winners Minus Losers (12-2m)', color: '#f43f5e' },
};

export function FactorsTab({ data }: FactorsTabProps) {
  const [modelMode, setModelMode] = useState<'6F' | '5F'>('6F');
  const [selectedId, setSelectedId] = useState<string>('PORTFOLIO');

  const ff = data.famaFrench;
  const regressions: Record<string, RegressionResult> =
    modelMode === '6F' ? ff.regressions6F : ff.regressions5F;
  const factorKeys =
    modelMode === '6F'
      ? ['Mkt-RF', 'SMB', 'HML', 'RMW', 'CMA', 'WML']
      : ['Mkt-RF', 'SMB', 'HML', 'RMW', 'CMA'];

  const activeReg = regressions[selectedId];
  const activeMeta = useMemo(() => getInstrumentMeta(data, selectedId), [data, selectedId]);

  const orderedIds = useMemo(() => {
    const list = [
      'PORTFOLIO',
      ...data.config.holdings.map((h) => h.ticker),
      ...data.config.benchmarks.filter((b) => b.group !== 'sleeve').map((b) => b.ticker),
    ];
    return list.filter((id) => Boolean(regressions[id]));
  }, [data, regressions]);

  // Factor Loadings Bar Chart
  const barOption = useMemo<echarts.EChartsCoreOption>(() => {
    if (!activeReg) return {};
    const values = factorKeys.map((k) => {
      const l = activeReg.loadings[k];
      const sig = l && l.pValue < 0.05;
      return {
        value: l?.beta ?? 0,
        itemStyle: {
          color: FACTOR_META[k]?.color ?? '#38bdf8',
          opacity: sig ? 1 : 0.45,
          borderRadius: (l?.beta ?? 0) >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4],
        },
      };
    });

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const item = arr[0] as { name?: string };
          const key = item?.name ?? '';
          const l = activeReg.loadings[key];
          if (!l) return key;
          const sigLabel = l.pValue < 0.01 ? 'p < 0.01 (**)' : l.pValue < 0.05 ? 'p < 0.05 (*)' : `p = ${l.pValue.toFixed(2)} (n.s.)`;
          return `
            <div style="font-weight:600;margin-bottom:4px">${FACTOR_META[key]?.label ?? key}</div>
            <div>Loading (β): <b>${l.beta >= 0 ? '+' : ''}${l.beta.toFixed(3)}</b></div>
            <div>t-stat: <b>${l.tStat.toFixed(2)}</b> (${sigLabel})</div>
            <div>Std Err: ${l.se.toFixed(3)}</div>
          `;
        },
      },
      grid: { left: 46, right: 20, top: 24, bottom: 32 },
      xAxis: {
        type: 'category',
        data: factorKeys,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#cbd5e1', fontSize: 11, fontWeight: 600 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#64748b', fontSize: 11 },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 46,
          data: values,
          label: {
            show: true,
            position: 'top',
            color: '#cbd5e1',
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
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
  }, [activeReg, factorKeys]);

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
      grid: { left: 46, right: 18, top: 34, bottom: 28 },
      xAxis: {
        type: 'category',
        data: months,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#64748b', fontSize: 11 },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      series: fNames.map((fn) => ({
        name: fn,
        type: 'line',
        data: pts.map((p) => Number(p[fn] ?? 0)),
        showSymbol: false,
        lineStyle: { width: fn === 'Mkt-RF' || fn === 'SMB' || fn === 'HML' ? 2.2 : 1.5, color: FACTOR_META[fn].color },
        itemStyle: { color: FACTOR_META[fn].color },
      })),
    };
  }, [ff.rollingPortfolio6F]);

  if (!ff.available) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-6 text-sm text-amber-200">
        Fama-French regression data is currently unavailable: {ff.error ?? 'Unknown error'}.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Fama-French Multi-Factor Attribution
          </h2>
          <p className="text-xs text-slate-400">
            {ff.source} · Latest Ken French factor month:{' '}
            <span className="font-mono text-slate-200">{ff.latestFactorMonth ?? '—'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-950 p-0.5 ring-1 ring-slate-800">
            <button
              onClick={() => setModelMode('6F')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                modelMode === '6F'
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              6-Factor (FF5 + Mom)
            </button>
            <button
              onClick={() => setModelMode('5F')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                modelMode === '5F'
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              5-Factor (FF5)
            </button>
          </div>

          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {orderedIds.map((id) => {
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

      {/* Selected Instrument Factor Bar + Rolling 36M */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 lg:col-span-6">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Factor Loadings — {activeMeta.label}
              </h3>
              <p className="text-xs text-slate-400">
                Solid bars = statistically significant (p &lt; 0.05) · * p&lt;0.05, ** p&lt;0.01
              </p>
            </div>
            {activeReg && (
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                n = {activeReg.months}m ({activeReg.startMonth} → {activeReg.endMonth})
              </span>
            )}
          </div>

          <EChartBox option={barOption} height={290} />

          {activeReg && (
            <div className="mt-3 grid grid-cols-4 gap-2 border-t border-slate-800/70 pt-3 text-center">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">R² / Adj R²</div>
                <div className="font-mono text-xs font-semibold text-sky-300">
                  {(activeReg.r2 * 100).toFixed(1)}% / {(activeReg.adjR2 * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Ann. Alpha</div>
                <div
                  className={`font-mono text-xs font-semibold ${
                    activeReg.alphaAnnualized >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {fmtPct(activeReg.alphaAnnualized, 2, true)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Alpha t-stat</div>
                <div className="font-mono text-xs font-semibold text-slate-200">
                  {fmtNum(activeReg.alphaTStat, 2)} (p={activeReg.alphaPValue.toFixed(2)})
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Resid. Vol</div>
                <div className="font-mono text-xs font-semibold text-slate-300">
                  {fmtPct(activeReg.residualVolAnnualized, 2)}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 lg:col-span-6">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Rolling 36-Month Portfolio Factor Exposures (6F)
            </h3>
            <p className="text-xs text-slate-400">
              Tracks stability of Size (SMB), Value (HML), Quality (RMW), and Market Beta over time
            </p>
          </div>
          <EChartBox option={rollingOption} height={340} />
        </div>
      </div>

      {/* Full Factor Matrix Table */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Factor Exposure Matrix — Portfolio, Holdings &amp; Benchmarks ({modelMode})
          </h3>
          <p className="text-xs text-slate-400">
            Click any row to inspect its loading chart above. Bold cells indicate p &lt; 0.05.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Instrument</th>
                <th className="px-2 py-2 text-right">Months</th>
                {factorKeys.map((k) => (
                  <th key={k} className="px-2 py-2 text-right">
                    {k}
                  </th>
                ))}
                <th className="px-2 py-2 text-right">Ann. α</th>
                <th className="py-2 pl-2 text-right">R²</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 tabular-nums">
              {orderedIds.map((id) => {
                const reg = regressions[id];
                const meta = getInstrumentMeta(data, id);
                const isSelected = id === selectedId;
                return (
                  <tr
                    key={id}
                    onClick={() => setSelectedId(id)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? 'bg-sky-500/15'
                        : id === 'PORTFOLIO'
                          ? 'bg-slate-800/40 hover:bg-slate-800/70'
                          : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="font-semibold text-slate-100">{meta.shortLabel}</span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {id === 'PORTFOLIO' ? 'Target' : id}
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-400">
                      {reg.months}
                    </td>
                    {factorKeys.map((k) => {
                      const l = reg.loadings[k];
                      const sig = l.pValue < 0.05;
                      return (
                        <td key={k} className="px-2 py-2.5 text-right font-mono">
                          <span
                            className={`inline-block rounded px-1.5 py-0.5 ${heatClass(k, l.beta, sig)}`}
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
                      className={`px-2 py-2.5 text-right font-mono ${
                        reg.alphaAnnualized >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {fmtPct(reg.alphaAnnualized, 2, true)}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono text-slate-200">
                      {(reg.r2 * 100).toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-lg bg-slate-950/70 p-3 text-[11px] text-slate-400 ring-1 ring-slate-800/80">
          <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <div className="space-y-1">
            <div>
              <strong className="text-slate-200">Methodology:</strong> {ff.methodology}
            </div>
            <div>
              Note: Vanguard LifeStrategy ETFs hold EUR-hedged global bonds; when converted to USD
              for Ken French regression, EUR/USD covariance adds slight positive USD market beta to
              bond-heavy allocations (V40A/V20A).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function heatClass(factor: string, beta: number, significant: boolean): string {
  if (factor === 'Mkt-RF') {
    return significant ? 'font-semibold text-sky-200 bg-sky-500/15' : 'text-slate-400';
  }
  if (!significant) {
    return 'text-slate-500';
  }
  if (beta >= 0.35) return 'font-semibold bg-emerald-500/25 text-emerald-200';
  if (beta >= 0.12) return 'font-semibold bg-emerald-500/15 text-emerald-300';
  if (beta <= -0.35) return 'font-semibold bg-rose-500/25 text-rose-200';
  if (beta <= -0.12) return 'font-semibold bg-rose-500/15 text-rose-300';
  return 'text-slate-200';
}
