# Cahier des charges et feuille de route

## Décisions de cadrage

| Sujet | Décision |
|---|---|
| Ambition | Plateforme potentiellement commercialisable |
| Budget | Gratuit pour commencer |
| Direction artistique | Terminal professionnel dense (fond noir, ambre, monospace) |
| Actualisation | Adaptée à chaque marché et au budget |
| Marchés initiaux | Forex et matières premières |
| IA | Analyses automatiques permanentes |
| Portefeuille fictif | Oui, capital virtuel et suivi de performance |
| Langue | Termes techniques en anglais, explications en français |
| Marque | Nouvelle identité à créer (nom provisoire : TERMINAL) |
| Forme | Véritable projet GitHub |

## V0.1 — livré

- [x] Monitor Forex (14 paires) + métaux (5) + dérivés (XAUEUR, Gold/Silver Ratio)
- [x] Données réelles gratuites : BCE (Frankfurter), gold-api.com
- [x] Actualisation adaptée (FX 1 h, métaux 1 min), pause quand l'onglet est masqué
- [x] Fiche instrument : graphique SVG, SMA 20/50/200, Bollinger, RSI, crosshair
- [x] Moteur d'analyse : score, biais, confiance, régime, niveaux, invalidation, texte en français
- [x] Market Brief automatique (force du dollar, biais marqués, excès, volatilité, top movers)
- [x] Signal Scanner filtrable
- [x] Paper trading : long/short, levier plafonné, P&L réalisé/latent, statistiques, courbe d'equity
- [x] Glossaire bilingue + info-bulles
- [x] Barre de commande style terminal, raccourcis clavier
- [x] Tests unitaires des indicateurs et du moteur

## V0.2 — données (toujours gratuit)

- [ ] Historique quotidien des matières premières via un fournisseur à clé gratuite (Alpha Vantage, Twelve Data, FRED pour le pétrole WTI/Brent et le gaz) — la clé est saisie par l'utilisateur dans un écran Settings et stockée localement
- [ ] Pétrole (WTI, Brent), gaz naturel, produits agricoles
- [ ] Forex intrajournalier (Twelve Data, plan gratuit)
- [ ] Calendrier économique (événements majeurs : NFP, CPI, décisions de banques centrales)

## V0.3 — portefeuille

- [ ] Spread et frais simulés, ordres limit / stop-loss / take-profit
- [ ] Sizing par le risque (% de l'equity risqué jusqu'au niveau d'invalidation)
- [ ] Ratio de Sharpe, Sortino, exposition par devise
- [ ] Export CSV du journal

## V0.4 — backend (passage à une plateforme)

Nécessaire dès qu'il y a des comptes utilisateurs ou des clés API à protéger.

- [ ] Backend léger (Cloudflare Workers ou Vercel Functions, offres gratuites) : proxy des API, cache partagé, masquage des clés
- [ ] Base de données (Supabase, offre gratuite) : comptes, portefeuilles synchronisés, historique des cotations partagé entre utilisateurs (résout le démarrage à froid des métaux)
- [ ] Authentification

## V0.5 — IA générative

- [ ] Brief quotidien rédigé par un LLM à partir des sorties du moteur (le moteur reste la source des chiffres, le LLM ne fait que rédiger)
- [ ] Assistant conversationnel sur demande (« pourquoi EURUSD est BEARISH ? »)
- [ ] Appels faits côté backend uniquement (la clé ne doit jamais être dans le navigateur)

## V1 — élargissement

- [ ] Actions et indices, taux et obligations, macroéconomie (FRED)
- [ ] Backtesting du moteur de signaux sur l'historique
- [ ] Identité de marque définitive, nom de domaine, version anglaise complète
- [ ] Modèle économique (freemium : données différées gratuites, temps réel et IA en abonnement)

## Points de vigilance

- **Licences des données** : vérifier les conditions d'usage commercial de chaque source avant toute monétisation (les taux BCE sont libres ; les autres sources varient).
- **Réglementation** : ne jamais présenter les signaux comme des conseils en investissement (statut de CIF en France) ; conserver les avertissements.
- **Marque** : vérifier la disponibilité du nom définitif (INPI, EUIPO, nom de domaine).
