#!/usr/bin/env python3
"""Archive minute (barres OHLCV d'une minute) en fichiers Parquet, un fichier par instrument et par année.

Deux sources :
  1. data.binance.vision (archives publiques et gratuites de Binance), 2 ans d'historique :
     - cryptos (BTC, ETH, SOL, XRP, BNB)
     - EURUSD <- EURUSDT  (équivalent : stablecoin euro contre dollar numérique, suit EUR/USD à quelques pips)
     - XAUUSD <- PAXGUSDT (équivalent : jeton adossé à une once d'or physique)
  2. Yahoo Finance (minute des 30 derniers jours) pour les autres instruments : Forex, métaux,
     énergie, agriculture. Chaque exécution ajoute les nouvelles minutes à l'archive, qui
     s'allonge donc dans le temps (archive « vers l'avant »).

Fonctionnement incrémental : le script relit les fichiers déjà publiés (variable R2_PUBLIC_URL),
ne télécharge que les jours manquants, puis écrit dans OUT :
  minute/<ID>/<ANNÉE>.parquet   colonnes t (ms UTC), o, h, l, c, v
  minute/catalog.json           ce qui est disponible, pour le site

Usage : python3 scripts/fetch_minute.py [--out build] [--days 730]
Dépendance : pyarrow.
"""
import argparse
import csv
import io
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import date, datetime, timedelta, timezone

import pyarrow as pa
import pyarrow.parquet as pq

SERIES = {
    "BTCUSD": {"symbol": "BTCUSDT", "proxy": False, "name": "Bitcoin / US Dollar"},
    "EURUSD": {"symbol": "EURUSDT", "proxy": True, "name": "Euro / US Dollar (équivalent EURUSDT)"},
    "XAUUSD": {"symbol": "PAXGUSDT", "proxy": True, "name": "Gold (équivalent PAXG, 1 jeton = 1 oz)"},
    "ETHUSD": {"symbol": "ETHUSDT", "proxy": False, "name": "Ether / US Dollar"},
    "SOLUSD": {"symbol": "SOLUSDT", "proxy": False, "name": "Solana / US Dollar"},
    "XRPUSD": {"symbol": "XRPUSDT", "proxy": False, "name": "XRP / US Dollar"},
    "BNBUSD": {"symbol": "BNBUSDT", "proxy": False, "name": "BNB / US Dollar"},
}
# Instruments archivés depuis Yahoo Finance (contrat future continu pour les matières premières).
YAHOO = {
    "GBPUSD": "GBPUSD=X", "USDJPY": "JPY=X", "USDCHF": "CHF=X", "AUDUSD": "AUDUSD=X", "USDCAD": "CAD=X",
    "NZDUSD": "NZDUSD=X", "EURGBP": "EURGBP=X", "EURJPY": "EURJPY=X", "EURCHF": "EURCHF=X", "GBPJPY": "GBPJPY=X",
    "USDCNY": "CNY=X", "USDMXN": "MXN=X", "USDBRL": "BRL=X",
    "XAGUSD": "SI=F", "XPTUSD": "PL=F", "XPDUSD": "PA=F", "HGUSD": "HG=F",
    "WTI": "CL=F", "BRENT": "BZ=F", "NATGAS": "NG=F",
    "WHEAT": "ZW=F", "CORN": "ZC=F", "SOYBEAN": "ZS=F", "COFFEE": "KC=F", "SUGAR": "SB=F", "COCOA": "CC=F",
    "ANT": "ANT", "NVDA": "NVDA", "MSFT": "MSFT", "GOOGL": "GOOGL", "AMZN": "AMZN", "AAPL": "AAPL",
    "SPX": "^GSPC", "NASDAQ": "^IXIC", "CAC40": "^FCHI",
}
YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1m&period1={}&period2={}"
BASE = "https://data.binance.vision/data/spot"
SCHEMA = pa.schema([("t", pa.int64()), ("o", pa.float64()), ("h", pa.float64()),
                    ("l", pa.float64()), ("c", pa.float64()), ("v", pa.float64())])
ROW_GROUP = 10_080  # une semaine de minutes : le site ne lit que les semaines demandées
DAY_MS = 86_400_000
UA = {"User-Agent": "market-terminal/0.5 (+https://github.com/Th3ophi1e/market-terminal)"}


def get(url, tries=3):
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):  # absent (R2 répond 403 ou 404 pour un fichier inexistant)
                return None
            if attempt == tries - 1:
                raise
        except Exception:
            if attempt == tries - 1:
                raise
        time.sleep(2 * (attempt + 1))


def parse_zip(blob):
    """CSV Binance -> liste de tuples (t_ms, o, h, l, c, v). Les fichiers récents sont en microsecondes."""
    rows = []
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        for name in z.namelist():
            for rec in csv.reader(io.TextIOWrapper(z.open(name), encoding="utf-8")):
                if not rec or not rec[0].isdigit():
                    continue  # ligne d'en-tête éventuelle
                t = int(rec[0])
                if t > 10**14:
                    t //= 1000
                rows.append((t, float(rec[1]), float(rec[2]), float(rec[3]), float(rec[4]), float(rec[5])))
    return rows


def existing_year(public, sid, year):
    if not public:
        return []
    blob = get(f"{public}/minute/{sid}/{year}.parquet")
    if not blob:
        return []
    tbl = pq.read_table(io.BytesIO(blob))
    cols = [tbl.column(k).to_pylist() for k in ("t", "o", "h", "l", "c", "v")]
    return list(zip(*cols))


def month_start(d):
    return d.replace(day=1)


def fetch_range(symbol, first, last):
    """Toutes les minutes du jour `first` au jour `last` inclus : archives mensuelles quand
    le mois entier est demandé et publié, archives quotidiennes sinon."""
    rows, d = [], first
    this_month = month_start(date.today())
    while d <= last:
        m0 = month_start(d)
        m1 = (m0 + timedelta(days=32)).replace(day=1)
        whole = d == m0 and m1 - timedelta(days=1) <= last and m0 < this_month
        if whole:
            ym = m0.strftime("%Y-%m")
            blob = get(f"{BASE}/monthly/klines/{symbol}/1m/{symbol}-1m-{ym}.zip")
            if blob:
                rows += parse_zip(blob)
                print(f"  {symbol} {ym} mois", flush=True)
                d = m1
                continue
        ds = d.isoformat()
        blob = get(f"{BASE}/daily/klines/{symbol}/1m/{symbol}-1m-{ds}.zip")
        if blob:
            rows += parse_zip(blob)
        d += timedelta(days=1)
    return rows


def fetch_yahoo(symbol, from_s):
    """Minutes Yahoo depuis `from_s` (secondes) : fenêtres de 7 jours, au plus 29 jours en arrière."""
    now = int(time.time())
    start = max(from_s, now - 29 * 86400)
    rows = []
    while start < now:
        end = min(start + 7 * 86400, now)
        blob = get(YAHOO_URL.format(urllib.parse.quote(symbol), start, end))
        start = end
        if not blob:
            continue
        res = (json.loads(blob).get("chart", {}).get("result") or [None])[0]
        if not res or not res.get("timestamp"):
            continue
        q = res["indicators"]["quote"][0]
        for i, ts in enumerate(res["timestamp"]):
            o, h, l, c = q["open"][i], q["high"][i], q["low"][i], q["close"][i]
            if None in (o, h, l, c) or ts % 60:
                continue  # minute vide, ou point « dernier prix » hors grille
            rows.append((ts * 1000, o, max(h, o, c), min(l, o, c), c, float(q["volume"][i] or 0)))
        time.sleep(0.4)
    return rows


def collect_yahoo(public, old_catalog, out):
    """Ajoute les nouvelles minutes Yahoo à l'archive de chaque instrument."""
    catalog = {}
    for sid, symbol in YAHOO.items():
        prev = old_catalog.get(sid, {})
        years = dict(prev.get("years", {}))
        cur = str(datetime.now(timezone.utc).year)
        rows = existing_year(public, sid, cur) if cur in years else []
        last_s = max((r[0] for r in rows), default=prev.get("last", 0)) // 1000
        try:
            new = fetch_yahoo(symbol, last_s - 3600 if last_s else 0)
        except Exception as e:
            print(f"! {sid} ({symbol}) : {e}", file=sys.stderr)
            new = []
        if new:
            by_year = {}
            for r in rows + new:
                by_year.setdefault(str(datetime.fromtimestamp(r[0] / 1000, timezone.utc).year), []).append(r)
            for y, yrows in by_year.items():
                if y != cur and y in years and not any(r[0] > years[y]["last"] for r in yrows):
                    continue
                if y != cur and y in years:
                    yrows = existing_year(public, sid, y) + yrows
                n, t0, t1 = write_year(os.path.join(out, "minute", sid, f"{y}.parquet"), yrows)
                years[y] = {"rows": n, "first": t0, "last": t1}
            print(f"{sid} ({symbol}) : +{len(new)} minutes", flush=True)
        if years:
            catalog[sid] = {
                "source": f"Yahoo Finance {symbol}", "symbol": symbol, "proxy": symbol.endswith("=F"),
                "name": sid, "interval": "1m", "years": years, "live": False,
                "first": min(y["first"] for y in years.values()), "last": max(y["last"] for y in years.values()),
            }
    return catalog


def write_year(path, rows):
    rows = sorted({r[0]: r for r in rows}.values())  # dédoublonnage par horodatage
    cols = list(zip(*rows))
    tbl = pa.table({k: pa.array(cols[i], type=SCHEMA.field(k).type) for i, k in enumerate(SCHEMA.names)}, schema=SCHEMA)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pq.write_table(tbl, path, compression="zstd", row_group_size=ROW_GROUP)
    return len(rows), rows[0][0], rows[-1][0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="build")
    ap.add_argument("--days", type=int, default=730)
    ap.add_argument("--binance-only", action="store_true")
    args = ap.parse_args()
    public = (os.environ.get("R2_PUBLIC_URL") or "").rstrip("/")
    yesterday = date.today() - timedelta(days=1)  # Binance publie la journée le lendemain
    start = yesterday - timedelta(days=args.days - 1)

    old_catalog = {}
    if public:
        blob = get(f"{public}/minute/catalog.json")
        if blob:
            old_catalog = json.loads(blob).get("series", {})

    catalog = {}
    for sid, spec in SERIES.items():
        print(f"{sid} ({spec['symbol']})", flush=True)
        years = {}
        for year in range(start.year, yesterday.year + 1):
            y0, y1 = max(start, date(year, 1, 1)), min(yesterday, date(year, 12, 31))
            known = old_catalog.get(sid, {}).get("years", {}).get(str(year))
            end_ms = int(datetime(y1.year, y1.month, y1.day, 23, 59, tzinfo=timezone.utc).timestamp() * 1000)
            if known and known["last"] >= end_ms:
                years[str(year)] = known  # déjà à jour (jusqu'à hier) : aucun téléchargement
                continue
            rows = existing_year(public, sid, year) if known else []
            have_to = datetime.fromtimestamp(rows[-1][0] / 1000, timezone.utc).date() if rows else None
            if have_to and have_to >= y1:
                years[str(year)] = known  # année complète déjà publiée : rien à faire
                continue
            first = have_to + timedelta(days=1) if have_to else y0
            rows += fetch_range(spec["symbol"], first, y1)
            if not rows:
                continue
            n, t0, t1 = write_year(os.path.join(args.out, "minute", sid, f"{year}.parquet"), rows)
            years[str(year)] = {"rows": n, "first": t0, "last": t1}
            print(f"  {year} : {n} minutes", flush=True)
        if years:
            catalog[sid] = {
                "source": f"Binance {spec['symbol']}", "symbol": spec["symbol"], "proxy": spec["proxy"],
                "name": spec["name"], "interval": "1m", "years": years, "live": True,
                "first": min(y["first"] for y in years.values()), "last": max(y["last"] for y in years.values()),
            }

    if not args.binance_only:
        catalog.update(collect_yahoo(public, old_catalog, args.out))

    os.makedirs(os.path.join(args.out, "minute"), exist_ok=True)
    with open(os.path.join(args.out, "minute", "catalog.json"), "w") as f:
        json.dump({"generatedAt": int(time.time() * 1000), "source": "data.binance.vision + Yahoo Finance", "series": catalog}, f)
    if not catalog:
        sys.exit("Aucune donnée récupérée")


if __name__ == "__main__":
    main()
