#!/usr/bin/env python3
"""
InvestmentGauge Data & Fama-French Analytics Pipeline

Fetches daily EUR ETF prices (Yahoo Finance via yfinance if available, with
built-in urllib fallback) and official Kenneth French Developed 5-Factor +
Momentum datasets, runs FX-aligned Fama-French regressions, and emits a compact
JSON bundle for the static GitHub Pages dashboard.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import json
import math
import pathlib
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from typing import Any

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT_DIR / "config" / "portfolio.json"
OUTPUT_PATH = ROOT_DIR / "web" / "public" / "data" / "dashboard.json"

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

FF5_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/Developed_5_Factors_CSV.zip"
MOM_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/Developed_Mom_Factor_CSV.zip"


def http_get_bytes(url: str, timeout: int = 30, retries: int = 3) -> bytes:
    """Fetch raw bytes using curl (HTTP/2 + modern TLS) with urllib fallback."""
    curl_bin = shutil.which("curl")
    last_err: Exception | None = None

    for attempt in range(retries):
        if curl_bin is not None:
            try:
                proc = subprocess.run(
                    [
                        curl_bin,
                        "-fsSL",
                        "--max-time",
                        str(timeout),
                        "-A",
                        USER_AGENT,
                        "-H",
                        "Accept: */*",
                        url,
                    ],
                    capture_output=True,
                    check=True,
                )
                if proc.stdout:
                    return proc.stdout
            except Exception as err:  # noqa: BLE001
                last_err = err
        else:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "*/*",
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    return resp.read()
            except Exception as err:  # noqa: BLE001
                last_err = err

        if attempt + 1 < retries:
            time.sleep(1.5 * (attempt + 1))

    raise RuntimeError(f"Failed to fetch {url}: {last_err}") from last_err


def fetch_yahoo_direct(ticker: str, start_date: str) -> dict[str, float]:
    """Fetch daily adjusted close prices directly from Yahoo Finance v8 chart API."""
    start_dt = dt.datetime.strptime(start_date, "%Y-%m-%d").replace(tzinfo=dt.timezone.utc)
    period1 = int(start_dt.timestamp())
    period2 = int((dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=2)).timestamp())
    encoded = urllib.parse.quote(ticker, safe="")

    hosts = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]
    last_err: Exception | None = None
    payload: dict[str, Any] | None = None

    for host in hosts:
        url = (
            f"https://{host}/v8/finance/chart/{encoded}"
            f"?period1={period1}&period2={period2}&interval=1d&events=div%2Csplits"
        )
        try:
            raw = http_get_bytes(url, timeout=30, retries=2)
            payload = json.loads(raw.decode("utf-8"))
            break
        except Exception as err:  # noqa: BLE001
            last_err = err

    if payload is None:
        raise RuntimeError(f"Yahoo Finance direct fetch failed for {ticker}: {last_err}")

    chart = payload.get("chart", {})
    if chart.get("error"):
        raise RuntimeError(f"Yahoo Finance error for {ticker}: {chart['error']}")

    results = chart.get("result") or []
    if not results:
        raise RuntimeError(f"No chart result returned for {ticker}")

    result = results[0]
    timestamps = result.get("timestamp") or []
    indicators = result.get("indicators", {})
    adj_list = (indicators.get("adjclose") or [{}])[0].get("adjclose")
    close_list = (indicators.get("quote") or [{}])[0].get("close") or []
    values = adj_list if adj_list and any(v is not None for v in adj_list) else close_list

    tz_offset = int(result.get("meta", {}).get("gmtoffset", 0) or 0)
    tzinfo = dt.timezone(dt.timedelta(seconds=tz_offset))

    series: dict[str, float] = {}
    for ts, val in zip(timestamps, values):
        if val is None or not math.isfinite(val) or val <= 0:
            continue
        date_str = dt.datetime.fromtimestamp(ts, tz=tzinfo).strftime("%Y-%m-%d")
        series[date_str] = round(float(val), 6)

    return series


def fetch_prices_yfinance(tickers: list[str], start_date: str) -> dict[str, dict[str, float]]:
    """Fetch daily prices via yfinance if installed, falling back per ticker if needed."""
    try:
        import yfinance as yf  # type: ignore[import-not-found]
    except ImportError:
        yf = None

    results: dict[str, dict[str, float]] = {}

    for ticker in tickers:
        series: dict[str, float] = {}
        if yf is not None:
            try:
                hist = yf.Ticker(ticker).history(start=start_date, auto_adjust=True)
                if hist is not None and not hist.empty and "Close" in hist.columns:
                    for idx, val in hist["Close"].items():
                        if val is not None and math.isfinite(float(val)) and float(val) > 0:
                            date_str = idx.strftime("%Y-%m-%d")
                            series[date_str] = round(float(val), 6)
            except Exception as err:  # noqa: BLE001
                print(f"[warn] yfinance failed for {ticker}: {err}; trying direct API", file=sys.stderr)

        if not series:
            series = fetch_yahoo_direct(ticker, start_date)

        if not series:
            raise RuntimeError(f"Empty price history for {ticker}")

        print(
            f"[ok] {ticker:10s}: {len(series):4d} daily points "
            f"({min(series)} -> {max(series)})"
        )
        results[ticker] = series
        time.sleep(0.15)

    return results


def build_aligned_calendar(
    raw_series: dict[str, dict[str, float]],
    anchor_tickers: list[str],
    all_tickers: list[str],
) -> tuple[list[str], dict[str, list[float | None]]]:
    """
    Build a unified trading-day calendar based on anchor tickers (holdings + core benchmarks),
    keeping each ticker null before its inception date and forward-filling short internal gaps.
    """
    calendar_set: set[str] = set()
    for t in anchor_tickers:
        calendar_set.update(raw_series[t].keys())
    dates = sorted(calendar_set)

    aligned: dict[str, list[float | None]] = {}
    for ticker in all_tickers:
        src = raw_series[ticker]
        if not src:
            aligned[ticker] = [None] * len(dates)
            continue
        first_date = min(src.keys())
        last_val: float | None = None
        gap_days = 0
        out: list[float | None] = []
        for d in dates:
            if d < first_date:
                out.append(None)
                continue
            v = src.get(d)
            if v is not None:
                last_val = v
                gap_days = 0
                out.append(round(v, 4))
            elif last_val is not None and gap_days < 7:
                gap_days += 1
                out.append(round(last_val, 4))
            else:
                out.append(round(last_val, 4) if last_val is not None else None)
        aligned[ticker] = out

    return dates, aligned


def simulate_portfolio_series(
    dates: list[str],
    aligned_prices: dict[str, list[float | None]],
    holdings: list[dict[str, Any]],
    rebalance: str = "quarterly",
    start_date: str | None = None,
) -> list[float | None]:
    """Simulate a daily portfolio index starting at 100.0 once all holdings have prices."""
    tickers = [h["ticker"] for h in holdings]
    weights = [float(h["weight"]) for h in holdings]
    total_w = sum(weights)
    weights = [w / total_w for w in weights]

    n = len(dates)
    out: list[float | None] = [None] * n

    start_idx: int | None = None
    for i, d in enumerate(dates):
        if start_date and d < start_date:
            continue
        if all(aligned_prices[t][i] is not None for t in tickers):
            start_idx = i
            break

    if start_idx is None:
        return out

    units = [
        (100.0 * w) / float(aligned_prices[t][start_idx])  # type: ignore[arg-type]
        for t, w in zip(tickers, weights)
    ]
    out[start_idx] = 100.0
    prev_key = _rebalance_period_key(dates[start_idx], rebalance)

    for i in range(start_idx + 1, n):
        prices_i = [aligned_prices[t][i] for t in tickers]
        if any(p is None for p in prices_i):
            out[i] = out[i - 1]
            continue

        val = sum(u * float(p) for u, p in zip(units, prices_i))  # type: ignore[arg-type]
        out[i] = round(val, 4)

        cur_key = _rebalance_period_key(dates[i], rebalance)
        if rebalance != "none" and cur_key != prev_key:
            units = [(val * w) / float(p) for w, p in zip(weights, prices_i)]  # type: ignore[arg-type]
            prev_key = cur_key

    return out


def _rebalance_period_key(date_str: str, mode: str) -> str:
    year = date_str[:4]
    month = int(date_str[5:7])
    if mode == "monthly":
        return f"{year}-{month:02d}"
    if mode == "quarterly":
        q = (month - 1) // 3 + 1
        return f"{year}-Q{q}"
    if mode == "annual":
        return year
    return "none"


def parse_ken_french_monthly_csv(zip_bytes: bytes) -> dict[str, dict[str, float]]:
    """Parse monthly factor returns (in decimal form) from a Kenneth French CSV ZIP."""
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        csv_name = next(name for name in zf.namelist() if name.lower().endswith(".csv"))
        text = zf.read(csv_name).decode("latin-1")

    lines = text.splitlines()
    header: list[str] | None = None
    data: dict[str, dict[str, float]] = {}
    started = False

    for raw_line in lines:
        line = raw_line.strip()
        if not line:
            if started:
                break  # Stop before Annual Factors section
            continue

        parts = [p.strip() for p in next(csv.reader([line]))]
        if not started:
            if len(parts) >= 2 and parts[0] == "" and any(
                k in parts for k in ("Mkt-RF", "WML", "Mom", "SMB")
            ):
                header = [p.strip() for p in parts[1:]]
                continue
            if header is not None and len(parts[0]) == 6 and parts[0].isdigit():
                started = True

        if started and header is not None:
            ym = parts[0]
            if len(ym) != 6 or not ym.isdigit():
                break
            row: dict[str, float] = {}
            valid = True
            for col, val_str in zip(header, parts[1:]):
                try:
                    val = float(val_str)
                except ValueError:
                    valid = False
                    break
                if val <= -99.0:
                    valid = False
                    break
                row[col] = val / 100.0
            if valid:
                key = f"{ym[:4]}-{ym[4:6]}"
                data[key] = row

    return data


def fetch_ken_french_factors() -> dict[str, dict[str, float]]:
    """Download and merge Kenneth French Developed 5-Factor + Developed Momentum monthly data."""
    print("[info] Downloading Kenneth French Developed 5-Factor + Momentum data...")
    ff5_bytes = http_get_bytes(FF5_URL, timeout=45, retries=3)
    mom_bytes = http_get_bytes(MOM_URL, timeout=45, retries=3)

    ff5 = parse_ken_french_monthly_csv(ff5_bytes)
    mom = parse_ken_french_monthly_csv(mom_bytes)

    merged: dict[str, dict[str, float]] = {}
    for ym, row in ff5.items():
        if ym in mom:
            wml = mom[ym].get("WML", mom[ym].get("Mom"))
            if wml is not None:
                merged[ym] = {
                    "Mkt-RF": row["Mkt-RF"],
                    "SMB": row["SMB"],
                    "HML": row["HML"],
                    "RMW": row["RMW"],
                    "CMA": row["CMA"],
                    "WML": wml,
                    "RF": row["RF"],
                }

    if not merged:
        raise RuntimeError("Failed to parse Kenneth French factor datasets")

    keys = sorted(merged.keys())
    print(f"[ok] Ken French Developed 5F+Mom: {len(keys)} months ({keys[0]} -> {keys[-1]})")
    return merged


def compute_monthly_usd_returns(
    dates: list[str],
    eur_prices: list[float | None],
    eurusd_prices: list[float | None],
) -> dict[str, float]:
    """
    Convert daily EUR prices to USD via EURUSD=X and compute calendar month-end returns.
    Only includes months that have a genuine end-of-month price (excluding partial current month
    unless matched by Ken French's published month).
    """
    month_last_price: dict[str, float] = {}
    for d, p_eur, fx in zip(dates, eur_prices, eurusd_prices):
        if p_eur is None or fx is None or p_eur <= 0 or fx <= 0:
            continue
        ym = d[:7]
        month_last_price[ym] = p_eur * fx

    months = sorted(month_last_price.keys())
    returns: dict[str, float] = {}
    for i in range(1, len(months)):
        prev_ym = months[i - 1]
        cur_ym = months[i]
        # Verify consecutive calendar months
        py, pm = int(prev_ym[:4]), int(prev_ym[5:7])
        cy, cm = int(cur_ym[:4]), int(cur_ym[5:7])
        if (cy * 12 + cm) - (py * 12 + pm) == 1:
            returns[cur_ym] = (month_last_price[cur_ym] / month_last_price[prev_ym]) - 1.0

    return returns


def invert_matrix(mat: list[list[float]]) -> list[list[float]]:
    """Invert a small square matrix using Gauss-Jordan elimination with partial pivoting."""
    n = len(mat)
    aug = [row[:] + [1.0 if i == j else 0.0 for j in range(n)] for i, row in enumerate(mat)]

    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(aug[r][col]))
        pivot = aug[pivot_row][col]
        if abs(pivot) < 1e-14:
            raise ValueError("Singular matrix in OLS regression")
        if pivot_row != col:
            aug[col], aug[pivot_row] = aug[pivot_row], aug[col]

        inv_p = 1.0 / aug[col][col]
        aug[col] = [v * inv_p for v in aug[col]]

        for r in range(n):
            if r != col:
                factor = aug[r][col]
                if factor != 0.0:
                    aug[r] = [aug[r][c] - factor * aug[col][c] for c in range(2 * n)]

    return [row[n:] for row in aug]


def student_t_two_tailed_p(t_stat: float, df: int) -> float:
    """Accurate two-tailed Student-t p-value via numerical integration of the t-PDF."""
    if df <= 0 or not math.isfinite(t_stat):
        return 1.0
    x = abs(t_stat)
    if x > 40.0:
        return 0.0

    # Integrate t-density from 0 to x using composite Simpson's rule (200 steps)
    steps = 200
    h = x / steps
    log_norm = (
        math.lgamma((df + 1.0) / 2.0)
        - math.lgamma(df / 2.0)
        - 0.5 * math.log(df * math.pi)
    )
    norm = math.exp(log_norm)

    def pdf(u: float) -> float:
        return norm * ((1.0 + (u * u) / df) ** (-(df + 1.0) / 2.0))

    total = pdf(0.0) + pdf(x)
    for k in range(1, steps):
        coeff = 4.0 if k % 2 == 1 else 2.0
        total += coeff * pdf(k * h)
    cdf_half = (h / 3.0) * total
    p_val = max(0.0, min(1.0, 1.0 - 2.0 * cdf_half))
    return p_val


def run_ols_regression(
    monthly_returns: dict[str, float],
    factors: dict[str, dict[str, float]],
    factor_names: list[str],
    min_month: str = "2020-01",
) -> dict[str, Any] | None:
    """Run OLS regression of (R - RF) on selected Fama-French factors."""
    common_months = sorted(
        ym for ym in monthly_returns if ym in factors and ym >= min_month
    )
    n = len(common_months)
    k = len(factor_names)
    if n < k + 6:
        return None

    # Design matrix X with intercept first, and excess return vector y
    x_rows: list[list[float]] = []
    y_vec: list[float] = []
    for ym in common_months:
        f = factors[ym]
        x_rows.append([1.0] + [f[name] for name in factor_names])
        y_vec.append(monthly_returns[ym] - f["RF"])

    p = k + 1
    xtx = [[0.0] * p for _ in range(p)]
    xty = [0.0] * p
    for row, y in zip(x_rows, y_vec):
        for i in range(p):
            xty[i] += row[i] * y
            ri = row[i]
            for j in range(p):
                xtx[i][j] += ri * row[j]

    try:
        xtx_inv = invert_matrix(xtx)
    except ValueError:
        return None

    beta = [sum(xtx_inv[i][j] * xty[j] for j in range(p)) for i in range(p)]

    y_mean = sum(y_vec) / n
    residuals = [
        y - sum(beta[j] * row[j] for j in range(p)) for row, y in zip(x_rows, y_vec)
    ]
    sse = sum(r * r for r in residuals)
    sst = sum((y - y_mean) ** 2 for y in y_vec)
    df = n - p
    sigma2 = sse / df if df > 0 else 0.0

    r2 = 1.0 - (sse / sst) if sst > 0 else 0.0
    adj_r2 = 1.0 - (1.0 - r2) * (n - 1) / df if df > 0 else r2

    se = [math.sqrt(max(0.0, sigma2 * xtx_inv[i][i])) for i in range(p)]
    t_stats = [beta[i] / se[i] if se[i] > 0 else 0.0 for i in range(p)]
    p_vals = [student_t_two_tailed_p(t, df) for t in t_stats]

    alpha_monthly = beta[0]
    alpha_annualized = ((1.0 + alpha_monthly) ** 12 - 1.0) if alpha_monthly > -0.99 else -1.0

    loadings: dict[str, dict[str, float]] = {}
    for idx, fname in enumerate(factor_names, start=1):
        loadings[fname] = {
            "beta": round(beta[idx], 4),
            "se": round(se[idx], 4),
            "tStat": round(t_stats[idx], 2),
            "pValue": round(p_vals[idx], 4),
        }

    return {
        "months": n,
        "startMonth": common_months[0],
        "endMonth": common_months[-1],
        "alphaMonthly": round(alpha_monthly, 6),
        "alphaAnnualized": round(alpha_annualized, 4),
        "alphaTStat": round(t_stats[0], 2),
        "alphaPValue": round(p_vals[0], 4),
        "r2": round(r2, 4),
        "adjR2": round(adj_r2, 4),
        "residualVolAnnualized": round(math.sqrt(max(0.0, sigma2)) * math.sqrt(12.0), 4),
        "loadings": loadings,
    }


def compute_rolling_factor_loadings(
    monthly_returns: dict[str, float],
    factors: dict[str, dict[str, float]],
    factor_names: list[str],
    window: int = 36,
    min_month: str = "2019-01",
) -> list[dict[str, Any]]:
    """Compute rolling 36-month Fama-French loadings for the portfolio."""
    common_months = sorted(
        ym for ym in monthly_returns if ym in factors and ym >= min_month
    )
    if len(common_months) < window:
        return []

    out: list[dict[str, Any]] = []
    for end_idx in range(window, len(common_months) + 1):
        window_months = common_months[end_idx - window : end_idx]
        sub_ret = {ym: monthly_returns[ym] for ym in window_months}
        res = run_ols_regression(sub_ret, factors, factor_names, min_month=window_months[0])
        if res is None:
            continue
        point: dict[str, Any] = {
            "month": window_months[-1],
            "r2": res["r2"],
            "alphaAnnualized": res["alphaAnnualized"],
        }
        for fn in factor_names:
            point[fn] = res["loadings"][fn]["beta"]
        out.append(point)

    return out


def main() -> None:
    with CONFIG_PATH.open("r", encoding="utf-8") as fh:
        config = json.load(fh)

    holdings: list[dict[str, Any]] = config["holdings"]
    benchmarks: list[dict[str, Any]] = config["benchmarks"]
    fetch_start: str = config.get("fetchStartDate", "2019-01-01")
    default_start: str = config.get("defaultStartDate", "2020-01-01")
    min_ff_month = default_start[:7]

    holding_tickers = [h["ticker"] for h in holdings]
    benchmark_tickers = [b["ticker"] for b in benchmarks]
    all_etf_tickers = holding_tickers + benchmark_tickers
    fetch_tickers = all_etf_tickers + ["EURUSD=X"]

    print(f"[info] Fetching {len(fetch_tickers)} series from {fetch_start}...")
    raw_series = fetch_prices_yfinance(fetch_tickers, fetch_start)

    anchor_tickers = holding_tickers + [
        b["ticker"] for b in benchmarks if b.get("group") == "core"
    ]
    dates, aligned = build_aligned_calendar(raw_series, anchor_tickers, fetch_tickers)

    eurusd_series = aligned.pop("EURUSD=X")

    # Compute inception dates for every ETF inside the calendar
    inception_dates: dict[str, str | None] = {}
    for t in all_etf_tickers:
        first_idx = next((i for i, v in enumerate(aligned[t]) if v is not None), None)
        inception_dates[t] = dates[first_idx] if first_idx is not None else None

    # Common inception date for all LifeStrategy ETFs (helpful UI preset!)
    ls_tickers = [b["ticker"] for b in benchmarks if b.get("group") == "lifestrategy"]
    ls_inceptions = [inception_dates[t] for t in ls_tickers if inception_dates.get(t)]
    lifestrategy_common_start = max(ls_inceptions) if ls_inceptions else None

    # Precompute portfolio series (from fetchStartDate for rolling FF warmup)
    pf_quarterly_full = simulate_portfolio_series(
        dates, aligned, holdings, rebalance=config.get("defaultRebalance", "quarterly")
    )

    # Fetch Kenneth French factors & run FX-aligned regressions
    fama_french_payload: dict[str, Any] = {
        "available": False,
        "source": "Kenneth French Data Library (Developed 5-Factor + Developed Momentum)",
        "methodology": (
            "Monthly EUR ETF prices converted to USD via EURUSD=X to match USD-denominated "
            "Kenneth French Developed factors and US 1M T-bill RF rate."
        ),
        "factorNames": ["Mkt-RF", "SMB", "HML", "RMW", "CMA", "WML"],
        "latestFactorMonth": None,
        "monthlyFactors": {},
        "regressions6F": {},
        "regressions5F": {},
        "rollingPortfolio6F": [],
    }

    try:
        ff_factors = fetch_ken_french_factors()
        factor_months = sorted(ff_factors.keys())
        fama_french_payload["available"] = True
        fama_french_payload["latestFactorMonth"] = factor_months[-1]
        fama_french_payload["monthlyFactors"] = {
            ym: {k: round(v, 6) for k, v in ff_factors[ym].items()}
            for ym in factor_months
            if ym >= fetch_start[:7]
        }

        series_for_ff: dict[str, list[float | None]] = {"PORTFOLIO": pf_quarterly_full}
        for t in all_etf_tickers:
            series_for_ff[t] = aligned[t]

        ff6_names = ["Mkt-RF", "SMB", "HML", "RMW", "CMA", "WML"]
        ff5_names = ["Mkt-RF", "SMB", "HML", "RMW", "CMA"]

        for key, eur_series in series_for_ff.items():
            m_ret = compute_monthly_usd_returns(dates, eur_series, eurusd_series)
            reg6 = run_ols_regression(m_ret, ff_factors, ff6_names, min_month=min_ff_month)
            reg5 = run_ols_regression(m_ret, ff_factors, ff5_names, min_month=min_ff_month)
            if reg6 is not None:
                fama_french_payload["regressions6F"][key] = reg6
            if reg5 is not None:
                fama_french_payload["regressions5F"][key] = reg5

        pf_m_ret = compute_monthly_usd_returns(dates, pf_quarterly_full, eurusd_series)
        fama_french_payload["rollingPortfolio6F"] = compute_rolling_factor_loadings(
            pf_m_ret, ff_factors, ff6_names, window=36, min_month="2019-01"
        )
        print(
            f"[ok] Computed Fama-French regressions for "
            f"{len(fama_french_payload['regressions6F'])} instruments "
            f"and {len(fama_french_payload['rollingPortfolio6F'])} rolling 36M points."
        )
    except Exception as err:  # noqa: BLE001
        print(f"[warn] Fama-French computation failed: {err}", file=sys.stderr)
        fama_french_payload["error"] = str(err)

    payload = {
        "meta": {
            "generatedAtUtc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "latestMarketDate": dates[-1] if dates else None,
            "firstMarketDate": dates[0] if dates else None,
            "defaultStartDate": default_start,
            "lifestrategyStartDate": lifestrategy_common_start,
            "baseCurrency": config.get("baseCurrency", "EUR"),
            "defaultRebalance": config.get("defaultRebalance", "quarterly"),
            "tradingDays": len(dates),
        },
        "config": {
            "name": config["name"],
            "description": config["description"],
            "holdings": holdings,
            "benchmarks": benchmarks,
            "ratioPresets": config["ratioPresets"],
        },
        "inceptionDates": inception_dates,
        "dates": dates,
        "prices": aligned,
        "eurusd": eurusd_series,
        "famaFrench": fama_french_payload,
    }

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, separators=(",", ":"))

    size_kb = OUTPUT_PATH.stat().st_size / 1024.0
    print(f"[done] Wrote {OUTPUT_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
