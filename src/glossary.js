// Glossaire : terme technique (anglais, standard du marché) → explication en français.
// Utilisé pour les info-bulles (survol des termes soulignés) et la page GLOS.

export const GLOSSARY = {
  'Spot': "Prix pour une livraison immédiate (en pratique à 2 jours ouvrés). C'est le prix « au comptant », par opposition aux contrats à terme (futures).",
  'Bid / Ask': "Bid = meilleur prix auquel un acheteur est prêt à acheter. Ask = meilleur prix auquel un vendeur est prêt à vendre. L'écart entre les deux est le spread.",
  'Pip': "Plus petite variation conventionnelle d'une paire de devises : 0,0001 pour la plupart des paires, 0,01 pour les paires contre le yen (JPY).",
  'Base / Quote': "Dans EURUSD, EUR est la devise de base et USD la devise de cotation. Le prix indique combien d'USD vaut 1 EUR.",
  'Majors': "Les 7 paires de devises les plus échangées, toutes contre le dollar américain (EURUSD, USDJPY, GBPUSD…).",
  'Crosses': "Paires de devises qui ne contiennent pas le dollar américain (EURGBP, EURJPY…).",
  'ECB reference rate': "Taux de change de référence publié par la Banque centrale européenne chaque jour ouvré vers 16h00 (heure de Paris). Source officielle, gratuite, mais une seule valeur par jour.",
  'Long': "Position acheteuse : on gagne si le prix monte.",
  'Short': "Position vendeuse : on vend un actif qu'on ne possède pas pour le racheter plus tard. On gagne si le prix baisse.",
  'P&L': "Profit and Loss : le gain ou la perte. Unrealized P&L = latent (position encore ouverte). Realized P&L = réalisé (position fermée).",
  'Equity': "Valeur totale du compte : liquidités + valeur de marché des positions. C'est votre « patrimoine » à l'instant t.",
  'Leverage': "Effet de levier : rapport entre l'exposition totale et l'equity. Un levier de 5x signifie qu'une variation de 1 % du marché fait varier le compte d'environ 5 %.",
  'Gross Exposure': "Somme des valeurs absolues de toutes les positions (longs et shorts). Mesure la taille totale du risque engagé.",
  'Notional': "Valeur nominale d'une position : quantité × prix.",
  'Drawdown': "Baisse depuis le plus haut précédent. Le Max Drawdown est la pire baisse historique : indicateur clé du risque subi.",
  'Win Rate': "Pourcentage de trades clôturés gagnants.",
  'Profit Factor': "Somme des gains / somme des pertes. Au-dessus de 1, la stratégie gagne de l'argent ; au-dessus de 1,5 c'est considéré comme solide.",
  'SMA': "Simple Moving Average : moyenne des N derniers prix. Lisse le bruit et révèle la tendance. SMA 50 = tendance moyen terme, SMA 200 = long terme.",
  'EMA': "Exponential Moving Average : moyenne mobile qui donne plus de poids aux prix récents, donc plus réactive que la SMA.",
  'RSI': "Relative Strength Index (0-100) : mesure la vitesse des hausses face aux baisses sur 14 périodes. Au-dessus de 70 = overbought (surachat), sous 30 = oversold (survente).",
  'MACD': "Moving Average Convergence Divergence : différence entre une EMA 12 et une EMA 26. L'histogram (MACD − signal) positif indique un momentum haussier.",
  'Bollinger Bands': "Bandes placées à ±2 écarts-types autour d'une SMA 20. Environ 95 % des prix restent à l'intérieur ; une sortie signale une extension statistique.",
  '%B': "Position du prix dans les Bollinger Bands : 0 = bande basse, 1 = bande haute, > 1 = au-dessus de la bande haute.",
  'ROC': "Rate of Change : variation en % sur N périodes. Ajusté de la volatilité, il indique si le mouvement est statistiquement significatif.",
  'Momentum': "Force et vitesse d'un mouvement de prix. Un momentum qui s'accélère confirme la tendance ; qui s'essouffle peut annoncer un retournement.",
  'Trend': "Tendance : direction générale du prix. Haussière (higher highs, higher lows) ou baissière.",
  'Realized Volatility': "Volatilité réalisée : écart-type des rendements passés, annualisé, en %. Mesure l'amplitude réelle des mouvements. EURUSD ≈ 6-8 %, or ≈ 15 %, argent ≈ 25-30 %.",
  'Efficiency Ratio': "Ratio de Kaufman : déplacement net du prix ÷ chemin total parcouru. Proche de 1 = tendance nette (TRENDING), proche de 0 = marché qui oscille (RANGING).",
  'Support / Resistance': "Support = niveau où les acheteurs ont arrêté la baisse. Resistance = niveau où les vendeurs ont arrêté la hausse. Ici : plus bas et plus haut des 20 dernières périodes.",
  'Pullback': "Repli temporaire à l'intérieur d'une tendance, avant reprise du mouvement principal.",
  'Overbought / Oversold': "Surachat / survente : le prix a monté (ou baissé) trop vite par rapport à son historique récent ; une pause ou un retour est statistiquement plus probable.",
  'Bias': "Orientation directionnelle de l'analyse : BULLISH (haussier), BEARISH (baissier) ou NEUTRAL.",
  'Score': "Synthèse de 5 indicateurs pondérés, de −100 (très baissier) à +100 (très haussier). Trend 30 %, MACD 20 %, RSI 20 %, ROC 15 %, Bollinger 15 %.",
  'Invalidation': "Niveau de prix qui, s'il est franchi, invalide le scénario de l'analyse. Sert souvent de référence pour placer un stop-loss.",
  'Stop loss': "SL : niveau de prix qui ferme automatiquement une position pour limiter la perte. Sous le prix d'entrée pour un achat, au-dessus pour une vente.",
  'Take profit': "TP : niveau de prix qui ferme automatiquement une position gagnante pour encaisser le gain. Au-dessus du prix d'entrée pour un achat, en dessous pour une vente.",
  'Limit Order': "Ordre à cours limité : acheter seulement à un prix plus bas que le prix actuel (ou vendre plus haut). Exécuté quand le marché atteint ce prix.",
  'Stop Order': "Ordre stop : acheter si le prix monte jusqu'à un niveau, ou vendre s'il descend jusqu'à un niveau. Sert à suivre une cassure.",
  'Risk/Reward': "Ratio gain / risque : distance au take profit divisée par la distance au stop loss. Un ratio de 2 signifie qu'on vise à gagner deux fois ce qu'on risque.",
  'USD Strength': "Force du dollar : variation moyenne de l'USD contre les principales devises. Positif = dollar qui se renforce.",
  'Gold/Silver Ratio': "Nombre d'onces d'argent nécessaires pour acheter une once d'or. Moyenne historique long terme ≈ 60-70. Très élevé = argent bon marché relativement à l'or.",
  'Futures': "Contrat à terme : engagement d'acheter ou vendre une quantité donnée d'un actif à une date future, à un prix fixé aujourd'hui. Pétrole, gaz et produits agricoles se négocient surtout via des futures (CME, ICE). Le « contrat continu » enchaîne les échéances successives.",
  'Roll': "Passage d'un contrat future qui arrive à échéance au suivant. Sur un historique de contrat continu, le roll peut créer un petit saut de prix qui n'est pas un vrai mouvement de marché.",
  'Contango / Backwardation': "Contango : les échéances lointaines sont plus chères que le spot (coût de stockage, taux d'intérêt). Backwardation : l'inverse, signe d'une offre tendue à court terme.",
  'WTI / Brent': "Les deux références mondiales du pétrole brut. WTI (West Texas Intermediate) = pétrole américain, livré à Cushing (Oklahoma). Brent = mer du Nord, référence pour l'Europe et environ deux tiers du pétrole mondial.",
  'Henry Hub': "Point de livraison en Louisiane qui sert de référence au prix du gaz naturel américain, coté en USD par MMBtu (million de British thermal units).",
  'USX': "Cotation en cents de dollar américain : 550 USX = 5,50 USD. Convention des marchés agricoles de Chicago (blé, maïs, soja) et du café ou du sucre.",
  'Bushel (bu)': "Boisseau : unité de volume des céréales aux États-Unis. Un bushel de blé ≈ 27,2 kg, de maïs ≈ 25,4 kg.",
  'Troy ounce (oz)': "Once troy : unité de mesure des métaux précieux, ≈ 31,1 grammes.",
  'Paper trading': "Trading fictif avec un capital virtuel : on s'entraîne dans les conditions de marché réelles sans risquer d'argent.",
  'Market Order': "Ordre exécuté immédiatement au meilleur prix disponible.",
  'Regime': "Contexte de marché : TRENDING (tendance) ou RANGING (range), HIGH VOL ou LOW VOL. Une même stratégie fonctionne rarement dans tous les régimes.",
};

/** Rend un terme avec info-bulle (si présent dans le glossaire). */
export function term(t, label = t) {
  const key = Object.keys(GLOSSARY).find((k) => k.toLowerCase() === t.toLowerCase());
  if (!key) return label;
  return `<span class="term" data-term="${key}">${label}</span>`;
}
