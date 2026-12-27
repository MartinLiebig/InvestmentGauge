export type RebalanceMode = 'quarterly' | 'annual' | 'monthly' | 'none';

export interface HoldingConfig {
  ticker: string;
  symbol: string;
  name: string;
  isin: string;
  weight: number;
  role: string;
  sleeveBenchmark: string;
  color: string;
}

export interface BenchmarkConfig {
  ticker: string;
  symbol: string;
  shortName: string;
  name: string;
  isin: string;
  group: 'core' | 'lifestrategy' | 'factor' | 'sleeve';
  factorTag?: string;
  color: string;
}

export interface RatioPreset {
  id: string;
  label: string;
  subtitle: string;
  numerator: string;
  denominator: string;
  category: 'portfolio' | 'lifestrategy' | 'sleeve' | 'ucits_factor';
}

export interface FactorLoading {
  beta: number;
  se: number;
  tStat: number;
  pValue: number;
}

export interface RegressionResult {
  months: number;
  startMonth: string;
  endMonth: string;
  alphaMonthly: number;
  alphaAnnualized: number;
  alphaTStat: number;
  alphaPValue: number;
  r2: number;
  adjR2: number;
  residualVolAnnualized: number;
  loadings: Record<string, FactorLoading>;
}

export interface RollingFactorPoint {
  month: string;
  r2: number;
  alphaAnnualized: number;
  [factor: string]: number | string;
}

export interface FamaFrenchData {
  available: boolean;
  source: string;
  methodology: string;
  factorNames: string[];
  latestFactorMonth: string | null;
  monthlyFactors?: Record<string, Record<string, number>>;
  regressions6F: Record<string, RegressionResult>;
  regressions5F: Record<string, RegressionResult>;
  rollingPortfolio6F: RollingFactorPoint[];
  error?: string;
}

export interface DashboardData {
  meta: {
    generatedAtUtc: string;
    latestMarketDate: string | null;
    firstMarketDate: string | null;
    defaultStartDate: string;
    lifestrategyStartDate: string | null;
    baseCurrency: string;
    defaultRebalance: RebalanceMode;
    tradingDays: number;
  };
  config: {
    name: string;
    description: string;
    holdings: HoldingConfig[];
    benchmarks: BenchmarkConfig[];
    ratioPresets: RatioPreset[];
  };
  inceptionDates: Record<string, string | null>;
  dates: string[];
  prices: Record<string, (number | null)[]>;
  eurusd?: (number | null)[];
  famaFrench: FamaFrenchData;
}

export interface InstrumentOption {
  id: string;
  label: string;
  shortLabel: string;
  group:
    | 'Portfolio'
    | 'Holdings'
    | 'Core Benchmarks'
    | 'Vanguard LifeStrategy'
    | 'UCITS Factor ETFs'
    | 'Regional Benchmarks';
  color: string;
}

export interface PerformanceMetrics {
  startDate: string;
  endDate: string;
  tradingDays: number;
  years: number;
  totalReturn: number;
  cagr: number;
  volatility: number;
  sharpe: number;
  sortino: number;
  maxDrawdown: number;
  currentDrawdown: number;
  calmar: number;
  bestDay: number;
  worstDay: number;
  excessTotalReturn?: number;
  excessCagr?: number;
  beta?: number;
  correlation?: number;
  trackingError?: number;
  informationRatio?: number;
  relativeMaxDrawdown?: number;
  currentRelativeDrawdown?: number;
}
