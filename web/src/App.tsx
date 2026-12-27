import { useEffect, useMemo, useState } from 'react';
import type { DashboardData, RebalanceMode } from './types';
import { simulatePortfolio } from './utils/analytics';
import { Header, type TabId } from './components/Header';
import { OverviewTab } from './components/OverviewTab';
import { RatiosTab } from './components/RatiosTab';
import { FactorsTab } from './components/FactorsTab';
import { RiskLabTab } from './components/RiskLabTab';

export function App() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');

  const [startDate, setStartDate] = useState<string>('2020-01-01');
  const [endDate, setEndDate] = useState<string>('');
  const [activePreset, setActivePreset] = useState<string>('2020');
  const [rebalance, setRebalance] = useState<RebalanceMode>('quarterly');

  const [primaryBenchmark, setPrimaryBenchmark] = useState<string>('EUNL.DE');
  const [ratioNum, setRatioNum] = useState<string>('PORTFOLIO');
  const [ratioDen, setRatioDen] = useState<string>('EUNL.DE');

  useEffect(() => {
    fetch('./data/dashboard.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((json: DashboardData) => {
        setData(json);
        setStartDate(json.meta.defaultStartDate || '2020-01-01');
        setEndDate(json.meta.latestMarketDate || json.dates[json.dates.length - 1] || '');
        setRebalance(json.meta.defaultRebalance || 'quarterly');
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
      });
  }, []);

  const targetWeights = useMemo(() => {
    if (!data) return {};
    const m: Record<string, number> = {};
    for (const h of data.config.holdings) {
      m[h.ticker] = h.weight;
    }
    return m;
  }, [data]);

  const portfolioSeries = useMemo(() => {
    if (!data) return [];
    return simulatePortfolio(data.dates, data.prices, targetWeights, rebalance);
  }, [data, targetWeights, rebalance]);

  const handleSelectPreset = (preset: string) => {
    if (!data || !data.meta.latestMarketDate) return;
    const latest = data.meta.latestMarketDate;
    setActivePreset(preset);
    setEndDate(latest);

    const latestDt = new Date(`${latest}T00:00:00Z`);
    const shiftYears = (yrs: number) => {
      const d = new Date(latestDt);
      d.setUTCFullYear(d.getUTCFullYear() - yrs);
      return d.toISOString().slice(0, 10);
    };

    if (preset === '2020') {
      setStartDate(data.meta.defaultStartDate || '2020-01-01');
    } else if (preset === 'ls') {
      setStartDate(data.meta.lifestrategyStartDate || '2020-12-10');
    } else if (preset === 'ytd') {
      setStartDate(`${latest.slice(0, 4)}-01-01`);
    } else if (preset === '1y') {
      setStartDate(shiftYears(1));
    } else if (preset === '3y') {
      setStartDate(shiftYears(3));
    } else if (preset === '5y') {
      setStartDate(shiftYears(5));
    } else if (preset === 'max') {
      // First date where all holdings exist
      const holdingStarts = data.config.holdings
        .map((h) => data.inceptionDates[h.ticker])
        .filter((d): d is string => Boolean(d))
        .sort();
      setStartDate(holdingStarts[holdingStarts.length - 1] ?? data.meta.firstMarketDate ?? '2019-01-01');
    }
  };

  const handleOpenRatio = (num: string, den: string) => {
    setRatioNum(num);
    setRatioDen(den);
    setActiveTab('ratios');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-rose-500/40 bg-rose-950/30 p-6 text-center">
          <h1 className="text-base font-semibold text-rose-200">Unable to load dashboard data</h1>
          <p className="mt-2 font-mono text-xs text-rose-300/80">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
          Loading InvestmentGauge…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100">
      <Header
        data={data}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        startDate={startDate}
        endDate={endDate}
        activePreset={activePreset}
        onSelectPreset={handleSelectPreset}
        onStartDateChange={(d) => {
          setActivePreset('custom');
          setStartDate(d);
        }}
        onEndDateChange={(d) => {
          setActivePreset('custom');
          setEndDate(d);
        }}
        rebalance={rebalance}
        onRebalanceChange={setRebalance}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeTab === 'overview' && (
          <OverviewTab
            data={data}
            portfolioSeries={portfolioSeries}
            startDate={startDate}
            endDate={endDate}
            primaryBenchmark={primaryBenchmark}
            onPrimaryBenchmarkChange={setPrimaryBenchmark}
            onOpenRatio={handleOpenRatio}
          />
        )}

        {activeTab === 'ratios' && (
          <RatiosTab
            data={data}
            portfolioSeries={portfolioSeries}
            startDate={startDate}
            endDate={endDate}
            numerator={ratioNum}
            denominator={ratioDen}
            onChangePair={(n, d) => {
              setRatioNum(n);
              setRatioDen(d);
            }}
          />
        )}

        {activeTab === 'factors' && <FactorsTab data={data} />}

        {activeTab === 'risk' && (
          <RiskLabTab
            data={data}
            portfolioSeries={portfolioSeries}
            startDate={startDate}
            endDate={endDate}
            rebalance={rebalance}
            primaryBenchmark={primaryBenchmark}
          />
        )}
      </main>

      <footer className="mt-10 border-t border-slate-800/70 py-5 text-center text-[11px] text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span>
            InvestmentGauge · Daily EUR Xetra prices (Yahoo Finance) &amp; Kenneth French Developed
            5-Factor + Momentum Data Library
          </span>
          <span className="font-mono">
            Last market close: {data.meta.latestMarketDate} · Generated {data.meta.generatedAtUtc}
          </span>
        </div>
      </footer>
    </div>
  );
}
export default App;
