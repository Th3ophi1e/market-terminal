# TERMINAL — Market Intelligence

> Nom et identité visuelle **provisoires** : la marque définitive se change dans `src/config.js` (nom) et `assets/css/terminal.css` (couleurs).

Terminal d'analyse des marchés **Forex** et **matières premières**, dans l'esprit des terminaux professionnels : interface dense, barre de commande, analyses automatiques permanentes et portefeuille fictif.

- **Monitor (MON)** : 14 paires Forex, 5 métaux, 3 énergies, 6 produits agricoles, 2 indicateurs dérivés, sparklines, Market Brief généré automatiquement.
- **Fiche instrument (DES)** : graphique (SMA 20/50/200, Bollinger, RSI), analyse automatique rédigée, statistiques clés, ticket d'ordre.
- **Signal Scanner (SIG)** : score −100 / +100 et biais de chaque instrument, filtres et tris.
- **Portfolio (PF)** : paper trading avec 100 000 $ virtuels, longs et shorts, effet de levier plafonné, P&L, win rate, profit factor, max drawdown, courbe d'equity, journal des ordres.
- **Glossary (GLOS)** : 41 termes techniques en anglais expliqués en français, aussi visibles au survol partout dans l'interface.

## Démarrage

Aucune installation, aucune étape de build : HTML + JavaScript (modules ES) + CSS.

```bash
cd terminal
python3 -m http.server 8765
```

Puis ouvrir <http://127.0.0.1:8765>. Les tests unitaires : <http://127.0.0.1:8765/tests/>.

> Un serveur local est nécessaire (les modules ES ne se chargent pas en `file://`).

### Commandes

| Commande | Effet |
|---|---|
| `EURUSD`, `XAUUSD`… | Fiche instrument |
| `MON`, `SIG`, `PF`, `GLOS`, `HELP` | Navigation |
| `BUY EURUSD 10000` / `SELL XAUUSD 2` | Ordre rapide (paper trading) |
| `REFRESH` | Force l'actualisation |

Raccourcis : `/` focus commande, `F1`–`F5` pour les écrans.

## Données (gratuites, sans clé)

| Marché | Source | Fréquence | Remarque |
|---|---|---|---|
| Forex | [Frankfurter](https://frankfurter.dev), taux de référence BCE | vérifié toutes les heures | une valeur par jour ouvré (~16h CET), ~1 an d'historique |
| Métaux (or, argent, platine, palladium, cuivre) | spot [gold-api.com](https://gold-api.com) + historique Yahoo Finance | spot chaque minute | l'historique des futures est ramené au niveau du spot |
| Énergie (WTI, Brent, gaz naturel) et agricoles (blé, maïs, soja, café, sucre, cacao) | Yahoo Finance, futures continus | toutes les heures en semaine | cours différés |

Yahoo Finance ne peut pas être appelé depuis le navigateur. Le script `scripts/fetch_history.py` (Python, sans dépendance) collecte donc 2 ans d'historique quotidien dans `data/history.json`. GitHub Actions le relance à chaque déploiement, soit toutes les heures en semaine.

Pour mettre à jour les données en local : `python3 scripts/fetch_history.py`.

**Limites** : les contrats futures continus présentent de petits sauts lors des changements d'échéance (*roll*). Yahoo Finance est une source non officielle, à remplacer par un fournisseur sous licence avant toute exploitation commerciale.

## Architecture

```
index.html                  Coquille de l'application
assets/css/terminal.css     Direction artistique (variables CSS)
src/
  config.js                 Marque, univers d'instruments, fréquences, paramètres du portefeuille
  app.js                    Routeur, barre de commande, horloges, barre d'état, info-bulles
  glossary.js               Glossaire EN → FR
  data/
    market.js               Store central des prix, planificateur, conversion de devises
    storage.js              localStorage + cache avec durée de vie
    providers/              Un fichier par fournisseur de données (interchangeables)
data/history.json           Historique quotidien des matières premières (généré)
scripts/fetch_history.py    Collecte de l'historique (exécuté par GitHub Actions)
  analysis/
    indicators.js           SMA, EMA, RSI, MACD, Bollinger, volatilité… (fonctions pures)
    engine.js               Score, biais, régime, niveaux, texte d'analyse, Market Brief
  portfolio/portfolio.js    Paper trading : ordres, positions, valorisation, statistiques
  ui/
    chart.js                Graphiques SVG (aucune dépendance)
    dom.js                  Helpers d'affichage
    views/                  Un fichier par écran (monitor, instrument, signals, portfolio, glossary, help)
tests/                      Tests unitaires exécutés dans le navigateur
docs/ROADMAP.md             Cahier des charges et feuille de route
```

Principes :
- **Les vues ne parlent jamais aux API** : elles lisent `market.js` et s'abonnent à ses mises à jour. Ajouter une source = ajouter un fichier dans `providers/`.
- **Le moteur d'analyse est déterministe et auditable** : pas de boîte noire, chaque signal affiche sa valeur, son poids et son explication.
- **Zéro dépendance, zéro build** : hébergement gratuit sur GitHub Pages, aucune vulnérabilité de dépendances à surveiller.

## Moteur d'analyse

Score de −100 à +100 = moyenne pondérée de 5 signaux, chacun noté de −1 à +1 :

| Signal | Poids | Logique |
|---|---|---|
| Trend (SMA 20/50/200) | 30 % | position du prix et croisement des moyennes |
| MACD 12/26/9 | 20 % | signe et accélération de l'histogram |
| RSI 14 | 20 % | momentum sain (55-70) vs excès (> 70, lecture contrarienne) |
| ROC 20 ajusté de la volatilité | 15 % | significativité statistique du mouvement |
| Bollinger %B | 15 % | position dans les bandes, extensions |

Biais : BULLISH > +20, BEARISH < −20. Régime : Efficiency Ratio de Kaufman (TRENDING / RANGING) et volatilité réalisée relative (HIGH / NORMAL / LOW VOL).

## Déploiement (GitHub Pages, gratuit)

Le workflow `.github/workflows/pages.yml` publie le site à chaque push sur `main`, et toutes les heures en semaine pour rafraîchir les données. Dans le dépôt GitHub : *Settings → Pages → Source : GitHub Actions*.

## Avertissement

Outil éducatif. Les analyses sont produites automatiquement par des règles techniques et ne constituent pas un conseil en investissement.

## Licence

Tous droits réservés (projet à potentiel commercial, licence à définir).
