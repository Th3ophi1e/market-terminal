// ─────────────────────────────────────────────────────────────
//  Configuration centrale. Tout ce qui change souvent est ici.
//  Le nom de marque est provisoire : il se change en un seul endroit.
// ─────────────────────────────────────────────────────────────

export const BRAND = {
  name: 'TERMINAL',          // nom provisoire, identité de marque à définir
  tagline: 'Market Intelligence',
  version: '0.8.0',
};

export const BASE_CCY = 'USD';

// Paires Forex : prix = combien de `quote` pour 1 `base`.
// `yahoo` : symbole des bougies quotidiennes (graphique) ; les cours et analyses restent ceux de la BCE.
export const FX_PAIRS = [
  { id: 'EURUSD', yahoo: 'EURUSD=X', base: 'EUR', quote: 'USD', name: 'Euro / US Dollar', digits: 4, group: 'Majors' },
  { id: 'GBPUSD', yahoo: 'GBPUSD=X', base: 'GBP', quote: 'USD', name: 'British Pound / US Dollar', digits: 4, group: 'Majors' },
  { id: 'USDJPY', yahoo: 'JPY=X', base: 'USD', quote: 'JPY', name: 'US Dollar / Japanese Yen', digits: 2, group: 'Majors' },
  { id: 'USDCHF', yahoo: 'CHF=X', base: 'USD', quote: 'CHF', name: 'US Dollar / Swiss Franc', digits: 4, group: 'Majors' },
  { id: 'AUDUSD', yahoo: 'AUDUSD=X', base: 'AUD', quote: 'USD', name: 'Australian Dollar / US Dollar', digits: 4, group: 'Majors' },
  { id: 'USDCAD', yahoo: 'CAD=X', base: 'USD', quote: 'CAD', name: 'US Dollar / Canadian Dollar', digits: 4, group: 'Majors' },
  { id: 'NZDUSD', yahoo: 'NZDUSD=X', base: 'NZD', quote: 'USD', name: 'New Zealand Dollar / US Dollar', digits: 4, group: 'Majors' },
  { id: 'EURGBP', yahoo: 'EURGBP=X', base: 'EUR', quote: 'GBP', name: 'Euro / British Pound', digits: 4, group: 'Crosses' },
  { id: 'EURJPY', yahoo: 'EURJPY=X', base: 'EUR', quote: 'JPY', name: 'Euro / Japanese Yen', digits: 2, group: 'Crosses' },
  { id: 'EURCHF', yahoo: 'EURCHF=X', base: 'EUR', quote: 'CHF', name: 'Euro / Swiss Franc', digits: 4, group: 'Crosses' },
  { id: 'GBPJPY', yahoo: 'GBPJPY=X', base: 'GBP', quote: 'JPY', name: 'British Pound / Japanese Yen', digits: 2, group: 'Crosses' },
  { id: 'USDCNY', yahoo: 'CNY=X', base: 'USD', quote: 'CNY', name: 'US Dollar / Chinese Yuan', digits: 4, group: 'Emerging' },
  { id: 'USDMXN', yahoo: 'MXN=X', base: 'USD', quote: 'MXN', name: 'US Dollar / Mexican Peso', digits: 4, group: 'Emerging' },
  { id: 'USDBRL', yahoo: 'BRL=X', base: 'USD', quote: 'BRL', name: 'US Dollar / Brazilian Real', digits: 4, group: 'Emerging' },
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
  { id: 'ETHUSD', yahoo: 'ETH-USD', name: 'Ether', unit: 'ETH', quote: 'USD', digits: 2, group: 'Crypto' },
  { id: 'SOLUSD', yahoo: 'SOL-USD', name: 'Solana', unit: 'SOL', quote: 'USD', digits: 2, group: 'Crypto' },
  { id: 'XRPUSD', yahoo: 'XRP-USD', name: 'XRP', unit: 'XRP', quote: 'USD', digits: 4, group: 'Crypto' },
  { id: 'BNBUSD', yahoo: 'BNB-USD', name: 'BNB', unit: 'BNB', quote: 'USD', digits: 2, group: 'Crypto' },
  // Actions (Nasdaq) et indices : Yahoo Finance, différé.
  { id: 'ANT', yahoo: 'ANT', name: 'Anthropic', unit: 'action', quote: 'USD', digits: 2, group: 'Stocks' },
  { id: 'NVDA', yahoo: 'NVDA', name: 'Nvidia', unit: 'action', quote: 'USD', digits: 2, group: 'Stocks' },
  { id: 'MSFT', yahoo: 'MSFT', name: 'Microsoft', unit: 'action', quote: 'USD', digits: 2, group: 'Stocks' },
  { id: 'GOOGL', yahoo: 'GOOGL', name: 'Alphabet (Google)', unit: 'action', quote: 'USD', digits: 2, group: 'Stocks' },
  { id: 'AMZN', yahoo: 'AMZN', name: 'Amazon', unit: 'action', quote: 'USD', digits: 2, group: 'Stocks' },
  { id: 'AAPL', yahoo: 'AAPL', name: 'Apple', unit: 'action', quote: 'USD', digits: 2, group: 'Stocks' },
  { id: 'SPX', yahoo: '^GSPC', name: 'S&P 500', unit: 'pt', quote: 'USD', digits: 2, group: 'Indices' },
  { id: 'NASDAQ', yahoo: '^IXIC', name: 'Nasdaq Composite', unit: 'pt', quote: 'USD', digits: 2, group: 'Indices' },
  { id: 'CAC40', yahoo: '^FCHI', name: 'CAC 40', unit: 'pt', quote: 'EUR', digits: 2, group: 'Indices' },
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
// Actions américaines (S&P 500 + Anthropic + ETF) : archive Alpaca sur R2.
export const STOCKS = {
  baseUrl: 'https://pub-a68881b9e26945c58ba09b6c79bece73.r2.dev/stocks',
};

export const MINUTE = {
  baseUrl: 'https://pub-a68881b9e26945c58ba09b6c79bece73.r2.dev/minute',
  duckdb: 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/+esm',
  live: { BTCUSD: 'BTCUSDT', EURUSD: 'EURUSDT', XAUUSD: 'PAXGUSDT', ETHUSD: 'ETHUSDT', SOLUSD: 'SOLUSDT', XRPUSD: 'XRPUSDT', BNBUSD: 'BNBUSDT' },
};

export const STORAGE_PREFIX = 'mi.v1.';
