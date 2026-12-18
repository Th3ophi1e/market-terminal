// Fournisseur métaux : gold-api.com (spot temps réel, gratuit, sans clé, CORS ouvert).
// L'historique y est payant : nous construisons donc notre propre historique
// intrajournalier en enregistrant chaque cotation reçue (voir market.js).

const API = 'https://api.gold-api.com';

export const goldapi = {
  id: 'GOLDAPI',
  label: 'gold-api.com spot',

  /** @returns {Promise<{price: number, updatedAt: number}>} */
  async quote(symbol) {
    const res = await fetch(`${API}/price/${symbol}`);
    if (!res.ok) throw new Error(`gold-api HTTP ${res.status}`);
    const json = await res.json();
    if (typeof json.price !== 'number') throw new Error('gold-api: réponse invalide');
    return { price: json.price, updatedAt: Date.parse(json.updatedAt) || Date.now() };
  },
};
