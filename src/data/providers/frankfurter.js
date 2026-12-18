// Fournisseur Forex : Frankfurter (taux de référence de la BCE).
// Gratuit, sans clé, CORS ouvert. Une valeur par jour ouvré (~16h00 CET).
// https://frankfurter.dev

const API = 'https://api.frankfurter.dev/v1';

export const frankfurter = {
  id: 'ECB',
  label: 'ECB reference rates (Frankfurter)',

  /**
   * Série temporelle de taux, base USD.
   * @returns {Promise<{dates: string[], rates: Record<string, number[]>}>}
   *   rates[CCY][i] = nombre de CCY pour 1 USD à la date dates[i]
   */
  async timeseries(currencies, days) {
    const start = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const symbols = currencies.filter((c) => c !== 'USD').join(',');
    const res = await fetch(`${API}/${start}..?base=USD&symbols=${symbols}`);
    if (!res.ok) throw new Error(`Frankfurter HTTP ${res.status}`);
    const json = await res.json();
    const dates = Object.keys(json.rates).sort();
    const rates = { USD: dates.map(() => 1) };
    for (const c of currencies) {
      if (c === 'USD') continue;
      rates[c] = dates.map((d) => json.rates[d][c]);
    }
    return { dates, rates };
  },
};
