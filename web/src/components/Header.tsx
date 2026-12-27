import type { DashboardData, RebalanceMode } from '../types';

export type TabId = 'overview' | 'ratios' | 'sparplan' | 'factors' | 'risk';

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
  { id: 'ratios', label: 'Ratios' },
  { id: 'sparplan', label: 'Sparplan' },
  { id: 'factors', label: 'Fama-French' },
  { id: 'risk', label: 'Risk / Sim' },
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
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2.5">
          <div className="flex items-baseline gap-2.5 pb-2">
            <h1 className="font-mono text-[14px] font-semibold tracking-tight text-ink uppercase">
              {data.config.name}
            </h1>
            <span className="font-mono text-[10px] uppercase tracking-wider text-mut">
              EUR / XETRA
            </span>
          </div>

          <nav className="flex items-center gap-6 self-end overflow-x-auto">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`whitespace-nowrap border-b-2 pb-2 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                    isActive
                      ? 'border-[var(--accent)] font-semibold text-ink'
                      : 'border-transparent text-mut hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 pb-2">
            <span className="hidden font-mono text-[10px] uppercase tracking-wider text-mut md:inline">
              Close {data.meta.latestMarketDate ?? '—'}
            </span>
            <button
              onClick={onToggleTheme}
              className="btn-flat px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider"
            >
              {isDark ? 'Light' : 'Dark'}
            </button>
          </div>
        </div>
      </div>

      {/* Controls Sub-bar */}
      <div className="border-t border-hairline-subtle bg-[var(--bg-subtle)]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1.5 font-mono text-[10px] uppercase tracking-wider text-mut">
              Period
            </span>
            {DATE_PRESETS.map((p) => {
              const on = activePreset === p.id;
              return (
                <button
                  key={p.id}
                  title={p.title}
                  onClick={() => onSelectPreset(p.id)}
                  className={`px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide ${
                    on ? 'btn-flat-active font-semibold' : 'btn-flat border-transparent bg-transparent'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}

            <div className="ml-2 flex items-center gap-1">
              <input
                type="date"
                value={startDate}
                min={data.meta.firstMarketDate ?? undefined}
                max={endDate}
                onChange={(e) => e.target.value && onStartDateChange(e.target.value)}
                className="input-flat px-1.5 py-0.5 font-mono text-[10px]"
              />
              <span className="font-mono text-[10px] text-mut">to</span>
              <input
                type="date"
                value={endDate}
                min={startDate}
                max={data.meta.latestMarketDate ?? undefined}
                onChange={(e) => e.target.value && onEndDateChange(e.target.value)}
                className="input-flat px-1.5 py-0.5 font-mono text-[10px]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="font-mono text-[10px] uppercase tracking-wider text-mut">
              Rebal
            </label>
            <select
              value={rebalance}
              onChange={(e) => onRebalanceChange(e.target.value as RebalanceMode)}
              className="input-flat px-2 py-0.5 font-mono text-[10px]"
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
