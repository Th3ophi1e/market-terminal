#!/usr/bin/env python3
"""Archive des actions américaines (S&P 500 + Anthropic + ETF) depuis l'API de données d'Alpaca.

Compte gratuit Alpaca : historique complet (flux SIP), sauf les 15 dernières minutes ;
environ 200 requêtes par minute. Clés lues dans ALPACA_KEY_ID / ALPACA_SECRET_KEY.

Écrit dans OUT (puis publié sur Cloudflare R2 par le workflow) :
  stocks/daily/<SYM>.parquet     bougies quotidiennes depuis 2016 (ajustées des divisions et dividendes)
  minute/<SYM>/<ANNÉE>.parquet   bougies d'une minute, séance régulière (9h30-16h00 New York), ajustées des divisions
  minute/catalog-stocks.json     ce qui est disponible à la minute (lu par le site avec minute/catalog.json)
  stocks/summary.json            dernier cours et variations de chaque titre (écran ACTIONS du site)

Deux modes :
  --mode backfill   télécharge l'historique manquant, dans un temps limité (--budget minutes) ;
                    relancé chaque heure jusqu'à ce que tout soit téléchargé
  --mode update     ajoute la dernière séance de chaque titre (après la clôture de New York)

Usage : python3 scripts/fetch_alpaca.py --mode backfill --out build --budget 50
Dépendance : pyarrow.
"""
import argparse
import io
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import pyarrow as pa
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parent.parent
API = "https://data.alpaca.markets/v2/stocks/bars"
NY = ZoneInfo("America/New_York")
MINUTE_START = datetime(2021, 1, 1, tzinfo=timezone.utc)
DAILY_START = "2016-01-01T00:00:00Z"
SCHEMA = pa.schema([("t", pa.int64()), ("o", pa.float64()), ("h", pa.float64()),
                    ("l", pa.float64()), ("c", pa.float64()), ("v", pa.float64())])
ROW_GROUP = 10_080
UA = "market-terminal/0.7 (+https://github.com/Th3ophi1e/market-terminal)"

KEY = os.environ.get("ALPACA_KEY_ID", "")
SECRET = os.environ.get("ALPACA_SECRET_KEY", "")
PUBLIC = (os.environ.get("R2_PUBLIC_URL") or "").rstrip("/")
_last_call = 0.0


def http(url, headers=None, tries=5):
    """GET avec respect de la limite (~200 requêtes/min) et nouvelles tentatives."""
    global _last_call
    for attempt in range(tries):
        wait = 0.32 - (time.time() - _last_call)
        if wait > 0:
            time.sleep(wait)
        _last_call = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404) and not headers:
                return None  # fichier absent sur R2
            if e.code == 429:
                time.sleep(30)
                continue
            if e.code in (401, 403):
                sys.exit(f"Alpaca a refusé les clés (HTTP {e.code}) : vérifier les secrets ALPACA_KEY_ID / ALPACA_SECRET_KEY.")
            if e.code == 422 or attempt == tries - 1:
                print(f"  ! HTTP {e.code} : {e.read()[:200]!r}", file=sys.stderr)
                return None
        except Exception as e:
            if attempt == tries - 1:
                print(f"  ! {e}", file=sys.stderr)
                return None
        time.sleep(2 * (attempt + 1))
    return None


def bars(symbol, timeframe, start, end, adjustment):
    """Toutes les bougies d'un titre entre start et end (ISO 8601), page par page."""
    out, token = [], None
    while True:
        q = {"symbols": symbol, "timeframe": timeframe, "start": start, "end": end, "limit": 10000,
             "adjustment": adjustment, "feed": "sip", "sort": "asc"}
        if token:
            q["page_token"] = token
        blob = http(f"{API}?{urllib.parse.urlencode(q)}", {"APCA-API-KEY-ID": KEY, "APCA-API-SECRET-KEY": SECRET})
        if not blob:
            break
        data = json.loads(blob)
        for b in (data.get("bars") or {}).get(symbol, []):
            t = int(datetime.fromisoformat(b["t"].replace("Z", "+00:00")).timestamp() * 1000)
            out.append((t, float(b["o"]), float(b["h"]), float(b["l"]), float(b["c"]), float(b["v"])))
        token = data.get("next_page_token")
        if not token:
            break
    return out


def regular_hours(rows):
    """Garde la séance régulière de New York (9h30-16h00, heure locale, été comme hiver)."""
    keep = []
    for r in rows:
        d = datetime.fromtimestamp(r[0] / 1000, NY)
        m = d.hour * 60 + d.minute
        if 570 <= m < 960:
            keep.append(r)
    return keep


def write(path, rows):
    rows = sorted({r[0]: r for r in rows}.values())
    cols = list(zip(*rows))
    tbl = pa.table({k: pa.array(cols[i], type=SCHEMA.field(k).type) for i, k in enumerate(SCHEMA.names)}, schema=SCHEMA)
    path.parent.mkdir(parents=True, exist_ok=True)
    pq.write_table(tbl, path, compression="zstd", row_group_size=ROW_GROUP)
    return len(rows), rows[0][0], rows[-1][0]


def read_public(rel):
    if not PUBLIC:
        return []
    blob = http(f"{PUBLIC}/{rel}")
    if not blob:
        return []
    tbl = pq.read_table(io.BytesIO(blob))
    return list(zip(*[tbl.column(k).to_pylist() for k in SCHEMA.names]))


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["backfill", "update"], default="backfill")
    ap.add_argument("--out", default="build")
    ap.add_argument("--budget", type=float, default=50, help="minutes de travail au maximum")
    ap.add_argument("--only", help="liste de symboles séparés par des virgules (test)")
    args = ap.parse_args()
    if not KEY or not SECRET:
        sys.exit("Clés Alpaca absentes (ALPACA_KEY_ID / ALPACA_SECRET_KEY).")
    out = Path(args.out)
    deadline = time.time() + args.budget * 60
    universe = json.loads((ROOT / "data" / "universe.json").read_text())["symbols"]
    if args.only:
        wanted = set(args.only.split(","))
        universe = [u for u in universe if u["s"] in wanted]

    def load_json(rel, default):
        if not PUBLIC:
            return default
        blob = http(f"{PUBLIC}/{rel}")
        return json.loads(blob) if blob else default

    catalog = load_json("minute/catalog-stocks.json", {"series": {}})["series"]
    summary = load_json("stocks/summary.json", {"symbols": {}})["symbols"]
    end = datetime.now(timezone.utc) - timedelta(minutes=16)  # plan gratuit : pas les 15 dernières minutes
    done = 0

    for u in universe:
        sym = u["s"]
        if time.time() > deadline:
            print(f"Temps écoulé : {done} titres traités, suite à la prochaine exécution.")
            break
        entry = catalog.get(sym)
        complete = entry and entry.get("complete")
        if args.mode == "backfill" and complete:
            continue
        if args.mode == "update" and not complete:
            continue  # le titre n'est pas encore entièrement téléchargé : le backfill s'en charge
        print(sym, flush=True)

        # Quotidien : refait en entier (petit, et les ajustements de dividendes changent l'historique).
        daily = bars(sym, "1Day", DAILY_START, iso(end), "all")
        if daily:
            write(out / "stocks" / "daily" / f"{sym}.parquet", daily)
            last, prev = daily[-1], daily[-2] if len(daily) > 1 else None
            y1 = next((r for r in daily if r[0] >= last[0] - 365 * 86_400_000), daily[0])
            summary[sym] = {"c": last[4], "p": prev[4] if prev else None, "t": last[0], "v": last[5],
                            "y1": (last[4] / y1[4] - 1) * 100 if y1[4] else None, "first": daily[0][0]}

        # Minute : année par année, en reprenant après la dernière minute connue.
        years = dict((entry or {}).get("years", {}))
        start_dt = MINUTE_START
        if daily:
            start_dt = max(start_dt, datetime.fromtimestamp(daily[0][0] / 1000, timezone.utc))
        ok = True
        for year in range(start_dt.year, end.year + 1):
            if time.time() > deadline and args.mode == "backfill":
                ok = False
                break
            y0 = max(start_dt, datetime(year, 1, 1, tzinfo=timezone.utc))
            y1d = min(end, datetime(year + 1, 1, 1, tzinfo=timezone.utc))
            known = years.get(str(year))
            if known and known["last"] >= int(y1d.timestamp() * 1000) - 7 * 86_400_000 and year < end.year:
                continue  # année passée déjà complète
            rows = read_public(f"minute/{sym}/{year}.parquet") if known else []
            from_dt = datetime.fromtimestamp(rows[-1][0] / 1000 + 60, timezone.utc) if rows else y0
            if from_dt >= y1d:
                continue
            new = regular_hours(bars(sym, "1Min", iso(from_dt), iso(y1d), "split"))
            if not new and not rows:
                continue
            n, t0, t1 = write(out / "minute" / sym / f"{year}.parquet", rows + new)
            years[str(year)] = {"rows": n, "first": t0, "last": t1}
        if years:
            catalog[sym] = {"source": "Alpaca (SIP, séance régulière)", "symbol": sym, "proxy": False, "live": False,
                            "name": u["n"], "interval": "1m", "years": years, "complete": ok,
                            "first": min(y["first"] for y in years.values()), "last": max(y["last"] for y in years.values())}
        done += 1

    (out / "minute").mkdir(parents=True, exist_ok=True)
    (out / "stocks").mkdir(parents=True, exist_ok=True)
    now = int(time.time() * 1000)
    (out / "minute" / "catalog-stocks.json").write_text(json.dumps({"generatedAt": now, "source": "Alpaca", "series": catalog}))
    (out / "stocks" / "summary.json").write_text(json.dumps({"generatedAt": now, "source": "Alpaca (SIP)", "symbols": summary}))
    left = sum(1 for u in universe if not catalog.get(u["s"], {}).get("complete"))
    print(f"Terminé : {done} titres traités ce passage, {left} encore incomplets.")


if __name__ == "__main__":
    main()
