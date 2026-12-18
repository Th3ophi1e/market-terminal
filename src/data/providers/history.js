// Historique quotidien des matières premières : fichier statique data/history.json,
// régénéré toutes les heures par GitHub Actions (scripts/fetch_history.py, source Yahoo Finance).

export const history = {
  id: 'HISTORY',
  label: 'Yahoo Finance (futures continus)',

  async load() {
    // Paramètre horaire : évite qu'un cache navigateur serve une version périmée.
    const v = Math.floor(Date.now() / 3600000);
    const res = await fetch(`data/history.json?v=${v}`);
    if (!res.ok) throw new Error(`history.json HTTP ${res.status}`);
    const json = await res.json();
    if (!json.series) throw new Error('history.json invalide');
    return json;
  },
};
