import { Moon, Sun } from 'lucide-react';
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
  isDark: boolean;
  onToggleTheme: () => void;
}

const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'ratios', label: 'Ratio Charts' },
  { id: 'factors', label: 'Fama-French & UCITS Factors' },
  { id: 'risk', label: 'Risk & Simulator' },
];

const DATE_PRESETS: { id: string; label: string; title: string }[] = [
  { id: 'default', label: 'Nov 2020', title: 'Default start date: 01.11.2020' },
  { id: 'ls', label: 'LifeStrategy+', title: 'Common inception for Vanguard LifeStrategy (2020-12-10)' },
  { id: 'ytd', label: 'YTD', title: 'Year to date' },
  { id: '1y', label: '1Y', title: 'Trailing 1 year' },
  { id: '3y', label: '3Y', title: 'Trailing 3 years' },
  { id: '5y', label: '5Y', title: 'Trailing 5 years' },
  { id: 'max', label: 'MAX', title: 'Full common holding history' },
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
  isDark,
  onToggleTheme,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-[var(--bg-panel)]">
      <div className="mx-auto max-w-[1340px] px-4 sm:px-6">
        {/* Top Row: Wordmark + Underline Nav + Market Close & Theme */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
          <div className="flex items-baseline gap-2.5 pb-2.5">
            <h1 className="text-[17px] font-semibold tracking-tight text-ink">
              {data.config.name}
            </h1>
            <span className="font-mono text-[11px] uppercase tracking-wide text-mut">
              EUR / Xetra
            </span>
          </div>

          <nav className="flex items-center gap-5 self-end overflow-x-auto">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`whitespace-nowrap border-b-2 pb-2.5 text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'border-[var(--accent)] text-ink'
                      : 'border-transparent text-mut hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 pb-2.5">
            <span className="hidden font-mono text-[11px] text-mut md:inline">
              Close {data.meta.latestMarketDate ?? '—'}
            </span>
            <button
              onClick={onToggleTheme}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="input-flat flex h-7 w-7 items-center justify-center text-sec transition hover:text-ink"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Sub-bar: Window + Date Range + Rebalancing */}
      <div className="border-t border-hairline-subtle bg-[var(--bg-subtle)]">
        <div className="mx-auto flex max-w-[1340px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1.5 text-[11px] font-medium uppercase tracking-wider text-mut">
              Window
            </span>
            {DATE_PRESETS.map((p) => {
              const on = activePreset === p.id;
              return (
                <button
                  key={p.id}
                  title={p.title}
                  onClick={() => onSelectPreset(p.id)}
                  className={`rounded-[2px] px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    on
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-sec hover:bg-[var(--bg-panel)] hover:text-ink'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}

            <div className="ml-2 flex items-center gap-1 text-[11px]">
              <input
                type="date"
                value={startDate}
                min={data.meta.firstMarketDate ?? undefined}
                max={endDate}
                onChange={(e) => e.target.value && onStartDateChange(e.target.value)}
                className="input-flat px-1.5 py-0.5 font-mono text-[11px]"
              />
              <span className="text-mut">–</span>
              <input
                type="date"
                value={endDate}
                min={startDate}
                max={data.meta.latestMarketDate ?? undefined}
                onChange={(e) => e.target.value && onEndDateChange(e.target.value)}
                className="input-flat px-1.5 py-0.5 font-mono text-[11px]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[11px] font-medium uppercase tracking-wider text-mut">
              Rebalancing
            </label>
            <select
              value={rebalance}
              onChange={(e) => onRebalanceChange(e.target.value as RebalanceMode)}
              className="input-flat px-2 py-0.5 text-[11px] font-medium"
            >
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
              <option value="monthly">Monthly</option>
              <option value="none">None (Buy &amp; Hold)</option>
            </select>
          </div>
        </div>
      </div>
    </header>
  );
}
