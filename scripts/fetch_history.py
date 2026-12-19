#!/usr/bin/env python3
"""Collecte l'historique quotidien des matières premières (Yahoo Finance, contrats futures continus).

Exécuté par GitHub Actions à chaque déploiement (toutes les heures en semaine) : le navigateur
ne peut pas interroger Yahoo directement (CORS), donc on publie un fichier statique
data/history.json que le site lit au démarrage. Aucune clé API, aucune dépendance.

Usage : python3 scripts/fetch_history.py
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

SYMBOLS = [
    # Métaux (l'historique sert de base, le spot temps réel vient de gold-api.com)
    "GC=F", "SI=F", "PL=F", "PA=F", "HG=F",
    # Énergie
    "CL=F", "BZ=F", "NG=F",
    # Agricoles
    "ZW=F", "ZC=F", "ZS=F", "KC=F", "SB=F", "CC=F",
    # Crypto
    "BTC-USD",
]
RANGE = "2y"
OUT = Path(__file__).resolve().parent.parent / "data" / "history.json"
UA = {"User-Agent": "Mozilla/5.0 (compatible; market-terminal/0.2)"}


def fetch(symbol):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range={RANGE}&interval=1d"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
                res = json.load(r)["chart"]["result"][0]
            break
        except Exception as e:  # réseau, 429, format inattendu
            if attempt == 2:
                raise
            time.sleep(2 * (attempt + 1))
    meta = res["meta"]
    closes = res["indicators"]["quote"][0]["close"]
    t, c = [], []
    for ts, v in zip(res.get("timestamp", []), closes):
        if v is not None:
            t.append(ts)
            c.append(float(f"{v:.6g}"))
    return {
        "currency": meta.get("currency"),
        "last": meta.get("regularMarketPrice"),
        "lastTime": meta.get("regularMarketTime"),
        "t": t,
        "c": c,
    }


def main():
    previous = {}
    if OUT.exists():
        try:
            previous = json.loads(OUT.read_text())["series"]
        except Exception:
            previous = {}
    series, failed = {}, []
    for s in SYMBOLS:
        try:
            series[s] = fetch(s)
        except Exception as e:
            failed.append(s)
            print(f"! {s}: {e}", file=sys.stderr)
            if s in previous:
                series[s] = previous[s]  # on garde la dernière version connue
        time.sleep(0.4)
    if not series:
        sys.exit("Aucune donnée récupérée.")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({
        "generatedAt": int(time.time()),
        "source": "Yahoo Finance (futures continus, différé)",
        "series": series,
    }, separators=(",", ":")))
    print(f"{len(series)} séries écrites dans {OUT.name}" + (f", échecs : {failed}" if failed else ""))


if __name__ == "__main__":
    main()
