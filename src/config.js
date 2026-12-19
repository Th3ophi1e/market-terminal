// ─────────────────────────────────────────────────────────────
//  Configuration centrale. Tout ce qui change souvent est ici.
//  Le nom de marque est provisoire : il se change en un seul endroit.
// ─────────────────────────────────────────────────────────────

export const BRAND = {
  name: 'TERMINAL',          // nom provisoire, identité de marque à définir
  tagline: 'Market Intelligence',
  version: '0.3.1',
};

export const BASE_CCY = 'USD';

// Paires Forex : prix = combien de `quote` pour 1 `base`.
export const FX_PAIRS = [
  { id: 'EURUSD', base: 'EUR', quote: 'USD', name: 'Euro / US Dollar', digits: 4, group: 'Majors' },
  { id: 'GBPUSD', base: 'GBP', quote: 'USD', name: 'British Pound / US Dollar', digits: 4, group: 'Majors' },
  { id: 'USDJPY', base: 'USD', quote: 'JPY', name: 'US Dollar / Japanese Yen', digits: 2, group: 'Majors' },
  { id: 'USDCHF', base: 'USD', quote: 'CHF', name: 'US Dollar / Swiss Franc', digits: 4, group: 'Majors' },
  { id: 'AUDUSD', base: 'AUD', quote: 'USD', name: 'Australian Dollar / US Dollar', digits: 4, group: 'Majors' },
  { id: 'USDCAD', base: 'USD', quote: 'CAD', name: 'US Dollar / Canadian Dollar', digits: 4, group: 'Majors' },
  { id: 'NZDUSD', base: 'NZD', quote: 'USD', name: 'New Zealand Dollar / US Dollar', digits: 4, group: 'Majors' },
  { id: 'EURGBP', base: 'EUR', quote: 'GBP', name: 'Euro / British Pound', digits: 4, group: 'Crosses' },
  { id: 'EURJPY', base: 'EUR', quote: 'JPY', name: 'Euro / Japanese Yen', digits: 2, group: 'Crosses' },
  { id: 'EURCHF', base: 'EUR', quote: 'CHF', name: 'Euro / Swiss Franc', digits: 4, group: 'Crosses' },
  { id: 'GBPJPY', base: 'GBP', quote: 'JPY', name: 'British Pound / Japanese Yen', digits: 2, group: 'Crosses' },
  { id: 'USDCNY', base: 'USD', quote: 'CNY', name: 'US Dollar / Chinese Yuan', digits: 4, group: 'Emerging' },
  { id: 'USDMXN', base: 'USD', quote: 'MXN', name: 'US Dollar / Mexican Peso', digits: 4, group: 'Emerging' },
  { id: 'USDBRL', base: 'USD', quote: 'BRL', name: 'US Dollar / Brazilian Real', digits: 4, group: 'Emerging' },
];

// Matières premières.
//  - `spot`  : symbole gold-api.com pour le prix temps réel (métaux uniquement)
//  - `yahoo` : contrat future continu servant d'historique quotidien (data/history.json)
//  - `quote` : devise de cotation ; 'USX' = cents de dollar (convention des marchés agricoles US)
export const COMMODITIES = [
  { id: 'XAUUSD', spot: 'XAU', yahoo: 'GC=F', name: 'Gold', unit: 'oz', quote: 'USD', digits: 2, group: 'Metals' },
  { id: 'XAGUSD', spot: 'XAG', yahoo: 'SI=F', name: 'Silver', unit: 'oz', quote: 'USD', digits: 3, group: 'Metals' },
  { id: 'XPTUSD', spot: 'XPT', yahoo: 'PL=F', name: 'Platinum', unit: 'oz', quote: 'USD', digits: 2, group: 'Metals' },
  { id: 'XPDUSD', spot: 'XPD', yahoo: 'PA=F', name: 'Palladium', unit: 'oz', quote: 'USD', digits: 2, group: 'Metals' },
  { id: 'HGUSD', spot: 'HG', yahoo: 'HG=F', name: 'Copper', unit: 'lb', quote: 'USD', digits: 4, group: 'Metals' },
  { id: 'WTI', yahoo: 'CL=F', name: 'WTI Crude Oil', unit: 'bbl', quote: 'USD', digits: 2, group: 'Energy' },
  { id: 'BRENT', yahoo: 'BZ=F', name: 'Brent Crude Oil', unit: 'bbl', quote: 'USD', digits: 2, group: 'Energy' },
  { id: 'NATGAS', yahoo: 'NG=F', name: 'Natural Gas (Henry Hub)', unit: 'MMBtu', quote: 'USD', digits: 3, group: 'Energy' },
  { id: 'WHEAT', yahoo: 'ZW=F', name: 'Wheat (CBOT)', unit: 'bu', quote: 'USX', digits: 2, group: 'Agriculture' },
  { id: 'CORN', yahoo: 'ZC=F', name: 'Corn (CBOT)', unit: 'bu', quote: 'USX', digits: 2, group: 'Agriculture' },
  { id: 'SOYBEAN', yahoo: 'ZS=F', name: 'Soybeans (CBOT)', unit: 'bu', quote: 'USX', digits: 2, group: 'Agriculture' },
  { id: 'COFFEE', yahoo: 'KC=F', name: 'Coffee Arabica', unit: 'lb', quote: 'USX', digits: 2, group: 'Agriculture' },
  { id: 'SUGAR', yahoo: 'SB=F', name: 'Sugar #11', unit: 'lb', quote: 'USX', digits: 2, group: 'Agriculture' },
  { id: 'COCOA', yahoo: 'CC=F', name: 'Cocoa', unit: 't', quote: 'USD', digits: 0, group: 'Agriculture' },
  { id: 'BTCUSD', yahoo: 'BTC-USD', name: 'Bitcoin', unit: 'BTC', quote: 'USD', digits: 0, group: 'Crypto' },
];

// Fréquences d'actualisation adaptées à chaque marché (réponse « D »).
// La BCE publie les taux de change une fois par jour : inutile de l'interroger chaque seconde.
export const REFRESH = {
  fx: 60 * 60 * 1000,       // 1 h (source quotidienne BCE)
  metals: 60 * 1000,        // 1 min (spot temps réel)
  history: 30 * 60 * 1000,  // 30 min (data/history.json, régénéré toutes les heures par GitHub Actions)
  fxHistoryDays: 400,       // ~1 an de séances + marge pour la SMA 200
};

export const PORTFOLIO = {
  initialCash: 100_000,
  maxLeverage: 10,
  defaultLeverage: 1,
};

// Archive minute (Parquet sur Cloudflare R2, alimentée chaque nuit par .github/workflows/minute-data.yml).
// `live` : paire Binance interrogée directement par le navigateur pour les minutes du jour.
export const MINUTE = {
  baseUrl: 'https://pub-a68881b9e26945c58ba09b6c79bece73.r2.dev/minute',
  duckdb: 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/+esm',
  live: { BTCUSD: 'BTCUSDT', EURUSD: 'EURUSDT', XAUUSD: 'PAXGUSDT' },
};

export const STORAGE_PREFIX = 'mi.v1.';
