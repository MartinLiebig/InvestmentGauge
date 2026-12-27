import { useEffect, useMemo, useState } from 'react';
import type { DashboardData, RebalanceMode } from './types';
import { simulatePortfolio } from './utils/analytics';
import { Header, type TabId } from './components/Header';
import { OverviewTab } from './components/OverviewTab';
import { RatiosTab } from './components/RatiosTab';
import { SparplanTab } from './components/SparplanTab';
import { FactorsTab } from './components/FactorsTab';
import { RiskLabTab } from './components/RiskLabTab';

export function App() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ig-theme-v2');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  const [startDate, setStartDate] = useState<string>('2020-11-01');
  const [endDate, setEndDate] = useState<string>('');
  const [activePreset, setActivePreset] = useState<string>('default');
  const [rebalance, setRebalance] = useState<RebalanceMode>('quarterly');

  const [primaryBenchmark, setPrimaryBenchmark] = useState<string>('EUNL.DE');
  const [ratioNum, setRatioNum] = useState<string>('PORTFOLIO');
  const [ratioDen, setRatioDen] = useState<string>('EUNL.DE');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('ig-theme-v2', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    const url = `./data/dashboard.json?v=${encodeURIComponent(__BUILD_ID__)}`;
    fetch(url, { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((json: DashboardData) => {
        setData(json);
        setStartDate(json.meta.defaultStartDate || '2020-11-01');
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

    if (preset === 'default') {
      setStartDate(data.meta.defaultStartDate || '2020-11-01');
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
      const holdingStarts = data.config.holdings
        .map((h) => data.inceptionDates[h.ticker])
        .filter((d): d is string => Boolean(d))
        .sort();
      setStartDate(
        holdingStarts[holdingStarts.length - 1] ?? data.meta.firstMarketDate ?? '2019-01-01'
      );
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
        <div className="panel max-w-md p-6 text-center">
          <h1 className="text-sm font-semibold text-neg">Unable to load dashboard data</h1>
          <p className="mt-2 font-mono text-xs text-mut">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center text-xs text-mut">
        Loading InvestmentGauge…
      </div>
    );
  }

  return (
    <div className="min-h-screen">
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
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
      />

      <main className="mx-auto max-w-[1340px] px-4 py-5 sm:px-6">
        {activeTab === 'overview' && (
          <OverviewTab
            data={data}
            portfolioSeries={portfolioSeries}
            startDate={startDate}
            endDate={endDate}
            primaryBenchmark={primaryBenchmark}
            onPrimaryBenchmarkChange={setPrimaryBenchmark}
            onOpenRatio={handleOpenRatio}
            isDark={isDark}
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
            isDark={isDark}
          />
        )}

        {activeTab === 'sparplan' && (
          <SparplanTab
            data={data}
            startDate={startDate}
            endDate={endDate}
            rebalance={rebalance}
            primaryBenchmark={primaryBenchmark}
            onPrimaryBenchmarkChange={setPrimaryBenchmark}
            isDark={isDark}
          />
        )}

        {activeTab === 'factors' && (
          <FactorsTab
            data={data}
            portfolioSeries={portfolioSeries}
            startDate={startDate}
            endDate={endDate}
            onOpenRatio={handleOpenRatio}
            isDark={isDark}
          />
        )}

        {activeTab === 'risk' && (
          <RiskLabTab
            data={data}
            portfolioSeries={portfolioSeries}
            startDate={startDate}
            endDate={endDate}
            rebalance={rebalance}
            primaryBenchmark={primaryBenchmark}
            isDark={isDark}
          />
        )}
      </main>

      <footer className="mt-8 border-t border-hairline py-4 text-[11px] text-mut">
        <div className="mx-auto flex max-w-[1340px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span>
            InvestmentGauge · Daily EUR Xetra closes (Yahoo Finance) &amp; Kenneth French Developed
            5-Factor + Momentum Data Library
          </span>
          <span className="font-mono">
            Close {data.meta.latestMarketDate} · Synced {data.meta.generatedAtUtc}
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
