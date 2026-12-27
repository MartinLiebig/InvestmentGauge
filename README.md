# InvestmentGauge

Static, cron-updated multi-factor ETF & ratio dashboard deployed to **GitHub Pages**.

## Portfolio (`config/portfolio.json`)

| Ticker (Xetra) | Weight | ETF | Role |
|---|---:|---|---|
| **JPGL.DE** | 40% | JPMorgan Global Equity Multi-Factor (`IE00BJRCLL96`) | Developed Multi-Factor |
| **ZPRV.DE** | 25% | SPDR MSCI USA Small Cap Value (`IE00BSPLC413`) | US Size + Value |
| **FLXE.DE** | 15% | Franklin EM Multi-Factor (`IE00BF2B0K52`) | EM Multi-Factor |
| **ZPRX.DE** | 10% | SPDR MSCI Europe Small Cap Value (`IE00BSPLC298`) | Europe Size + Value |
| **18MF.DE** | 10% | Amundi MSCI USA Daily (2x) Leveraged (`FR0010755611`) | 2x US Market Beta |

Default comparison window starts **01.11.2020** (with a one-click **LifeStrategy+** preset starting **2020-12-10** for exact common-date comparison with Vanguard LifeStrategy 20/40/60/80%).

## Benchmarks Included

- **Core Equity:** `EUNL.DE` (iShares Core MSCI World), `VWCE.DE` (Vanguard FTSE All-World), `SPYI.DE` (SPDR MSCI ACWI IMI)
- **Vanguard LifeStrategy (Acc):** `V80A.DE` (80%), `V60A.DE` (60%), `V40A.DE` (40%), `V20A.DE` (20%)
- **UCITS Single-Factor ETFs (MSCI World):** `IS3S.DE` (Value), `IS3T.DE` (Size), `IUSN.DE` (Small Cap), `IS3Q.DE` (Quality), `IS3R.DE` (Momentum), `IQQ0.DE` (Minimum Volatility)
- **Regional Peer Benchmarks:** `SXR8.DE` (S&P 500), `EUNK.DE` (MSCI Europe), `IS3N.DE` (MSCI EM IMI)

## Features

- **Overview:** Growth of €100, headline Portfolio ÷ Benchmark ratio chart, KPI strip, holdings table, and full benchmark scorecard.
- **Ratio Charts:** Custom `Numerator ÷ Denominator` explorer with Indexed-to-100 vs. Raw Ratio, 50D & 200D SMAs, log scale, relative underwater drawdown panel, plus a 13-card Ratio Matrix covering Core Benchmarks, Vanguard LifeStrategy, and Factor Premia.
- **Fama-French Attribution:** 6-Factor (FF5 + Momentum) and 5-Factor regressions against Kenneth French's Developed Factors (EUR prices converted to USD via `EURUSD=X` for currency-consistent factor math) plus Rolling 36-Month Portfolio Factor Loadings.
- **Risk & Simulator Lab:** Interactive client-side weight sliders, underwater drawdown comparison, rolling excess return, and daily return correlation heatmap.

## One-Time GitHub Pages Setup

1. Go to **Settings → Pages** in this repository.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. The workflow `.github/workflows/update-and-deploy.yml` runs automatically on every push to `main`, every weekday at `17:30 UTC` (after Xetra close), and on manual trigger (`Actions → Update Data & Deploy InvestmentGauge → Run workflow`).
4. View the live dashboard at `https://martinliebig.github.io/InvestmentGauge/`.

## Local Development

```bash
# 1. Refresh market & Fama-French data
python3 pipeline/fetch_data.py

# 2. Run the frontend locally
cd web
npm install
npm run dev
```
