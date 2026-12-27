import { Activity, Calendar, Layers, RefreshCw, Sliders, TrendingUp } from 'lucide-react';
import type { DashboardData, RebalanceMode } from '../types';

export type TabId = 'overview' | 'ratios' | 'factors' | 'risk';

interface HeaderProps {
  data: DashboardData;
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  startDate: string;
  endDate: string;
  activePreset: string;
  onSelectPreset: (preset: string) => void;
  onStartDateChange: (d: string) => void;
  onEndDateChange: (d: string) => void;
  rebalance: RebalanceMode;
  onRebalanceChange: (r: RebalanceMode) => void;
}

const TABS: { id: TabId; label: string; icon: typeof Activity }[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'ratios', label: 'Ratio Charts', icon: TrendingUp },
  { id: 'factors', label: 'Fama-French', icon: Layers },
  { id: 'risk', label: 'Risk & Lab', icon: Sliders },
];

const DATE_PRESETS: { id: string; label: string; title: string }[] = [
  { id: '2020', label: 'Since 2020', title: 'Default start date: 01.01.2020' },
  { id: 'ls', label: 'LifeStrategy+', title: 'Common start date for Vanguard LifeStrategy ETFs' },
  { id: 'ytd', label: 'YTD', title: 'Year to date' },
  { id: '1y', label: '1Y', title: 'Trailing 1 year' },
  { id: '3y', label: '3Y', title: 'Trailing 3 years' },
  { id: '5y', label: '5Y', title: 'Trailing 5 years' },
  { id: 'max', label: 'MAX', title: 'Full available history' },
];

export function Header({
  data,
  activeTab,
  onTabChange,
  startDate,
  endDate,
  activePreset,
  onSelectPreset,
  onStartDateChange,
  onEndDateChange,
  rebalance,
  onRebalanceChange,
}: HeaderProps) {
  const updatedShort = data.meta.generatedAtUtc
    ? data.meta.generatedAtUtc.replace('T', ' ').replace('Z', ' UTC')
    : '—';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070b14]/90 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Top Row: Brand + Nav + Freshness */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500/20 to-emerald-500/20 ring-1 ring-sky-400/40">
              <TrendingUp className="h-5 w-5 text-sky-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-100">
                  {data.config.name}
                </h1>
                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-300 ring-1 ring-sky-500/30">
                  EUR · XETRA
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Multi-Factor Fama-French Portfolio &amp; Relative Ratio Monitor
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-xl bg-slate-900/90 p-1 ring-1 ring-slate-800">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2 text-right xl:flex">
            <div className="rounded-lg bg-slate-900/80 px-2.5 py-1 ring-1 ring-slate-800">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span className="font-mono">Close: {data.meta.latestMarketDate ?? '—'}</span>
              </div>
              <div className="font-mono text-[10px] text-slate-500">Sync {updatedShort}</div>
            </div>
          </div>
        </div>

        {/* Second Row: Global Timeframe & Rebalancing Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/60 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 flex items-center gap-1 text-[11px] font-medium text-slate-400">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              Window:
            </span>
            {DATE_PRESETS.map((p) => (
              <button
                key={p.id}
                title={p.title}
                onClick={() => onSelectPreset(p.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  activePreset === p.id
                    ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40'
                    : 'bg-slate-900/70 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}

            <div className="ml-1 flex items-center gap-1 text-[11px]">
              <input
                type="date"
                value={startDate}
                min={data.meta.firstMarketDate ?? undefined}
                max={endDate}
                onChange={(e) => e.target.value && onStartDateChange(e.target.value)}
                className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
              />
              <span className="text-slate-500">→</span>
              <input
                type="date"
                value={endDate}
                min={startDate}
                max={data.meta.latestMarketDate ?? undefined}
                onChange={(e) => e.target.value && onEndDateChange(e.target.value)}
                className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-[11px] text-slate-400">
              <RefreshCw className="h-3 w-3 text-slate-500" />
              Rebalance:
            </span>
            <select
              value={rebalance}
              onChange={(e) => onRebalanceChange(e.target.value as RebalanceMode)}
              className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
              <option value="monthly">Monthly</option>
              <option value="none">Buy &amp; Hold (No Rebal)</option>
            </select>
          </div>
        </div>
      </div>
    </header>
  );
}
