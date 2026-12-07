# 4CAST : dashboard, historique et simulateur de score (Google Sheets)

Ce script Apps Script remplace les scripts mensuels (`PLAN_NOV26`…). Il fonctionne avec **n'importe quel mois, n'importe quelle marque, n'importe quel nombre de pays et de métriques**, et il n'utilise **que 4 onglets** :

| Onglet | Rôle |
|---|---|
| **4C Dashboard** | Tableau de bord coloré, reconstruit à chaque changement. |
| **4C Scenarios** | Le plan d'actions/devs, à raison d'une ligne par action, appliquées de haut en bas. |
| **4C Config** | Poids et blocs des métriques, alias des noms bruts, IDs marque/pays, réglages. |
| **4C Data** | L'historique complet au format long (mois × marque × pays × score). Ne pas éditer à la main. |

## Installation (une fois)
1. Ouvrir le Google Sheet, puis **Extensions › Apps Script**.
2. Supprimer l'ancien script (`PLAN_NOV26`) et coller `Code.gs`. Si le projet contient déjà un `onOpen` ou un `onEdit` dans un autre fichier, il faut les fusionner.
3. Enregistrer, recharger le Sheet : un menu **4CAST** apparaît.
4. Lancer **4CAST › Import all detected source sheets** : tous les exports bruts (NOV-ALL, OCTOBER-ALL, AUGUST, JUNE, MAY…) et les anciens onglets mensuels (Action Plan / Dashboard) sont importés dans l'historique.

## Routine mensuelle
1. Coller le nouvel export brut 4CAST (crawl GeoSuite) dans un onglet, peu importe son nom.
2. Ouvrir cet onglet, puis **4CAST › Import active sheet**.
3. Le dashboard passe automatiquement sur le nouveau mois, comparé au mois précédent. L'onglet brut peut ensuite être supprimé.

Ré-importer le même mois remplace les données de ce mois, sans doublon. Le script détecte automatiquement :
- le mois (`monthSelected` / `startDateSelected` dans l'URL, sinon le nom de l'onglet), la marque (`brandSelected`) et le pays (colonne Country / CC, sinon `countrySelected`) ;
- les colonnes de score (toute colonne « … 1 » contenant uniquement des nombres), avec passage de l'échelle 0‑1 à 0‑100 ;
- les **nouvelles métriques** : elles sont ajoutées dans 4C Config avec un poids de 0, à renseigner. Les **nouvelles marques** et les **nouveaux pays** sont ajoutés aussi. Les IDs pays inconnus apparaissent sous la forme `C905` : il suffit de les mapper dans 4C Config.

## Dashboard
Les contrôles de la ligne 3 sont des menus déroulants. Tout changement recalcule le dashboard instantanément.
- **Brand / Month / Compare to** : la marque, le mois affiché et le mois de comparaison.
- **Scenario** : `(all active)`, `(no simulation)` ou le nom d'un scénario.
- **Focus** : `ALL` affiche la marque entière (moyenne pondérée par le nombre d'URLs), un code pays affiche ce pays.
- **Heatmap** : `BEFORE` / `AFTER` / `GAIN` / `VS COMPARE MONTH`. En mode AFTER, les cellules modifiées par le plan sont en gras bleu, avec une note indiquant l'avant, l'après et les actions responsables.

Les sections :
1. **KPI** : score officiel, score projeté après le plan, gain, variation vs le mois comparé, rang du pays, précision du modèle.
2. **Avant / après par pays**, avec la ligne marque en tête : score du mois précédent, du mois, du mois après plan, rangs, blocs avant/après, tendance (sparkline).
3. **Métriques** (marque ou pays en focus) : variation sur le mois, gain apporté par le plan sur chaque métrique, **score si la métrique passait à 100** (pour prioriser), médiane, meilleur et pire pays.
4. **Heatmap** métriques × pays.
5. **Trajectoire du plan** : gain de chaque action et score cumulé, puis le récapitulatif par release (Q1 2027…).
6. **Historique** mois par mois (marque ou pays en focus).

## Scénarios (4C Scenarios)
Chaque ligne est une action ou un dev, appliquée dans l'ordre :

| Type | Effet |
|---|---|
| `FLOOR` | Remonte la métrique **au minimum** à *Value*. |
| `ADD` | Ajoute *Value* points. |
| `GAP %` | Comble *Value* % de l'écart restant jusqu'à 100. |
| `SET` | Force la valeur à *Value*, éventuellement vers le bas. |
| `MATCH COUNTRY` | Aligne sur le score actuel du pays *Value* (ex. `UK`). |
| `PERCENTILE` | Aligne sur le percentile *Value* de la marque (50 = médiane). |

- **Countries** : `ALL`, une liste (`FR DE UK`), `BOTTOM 5` ou `TOP 3`. **Exclude** retire des pays de la portée.
- **Only if score ≥ / <** : limite l'action aux sites dont la métrique est dans cette plage au moment où l'action s'applique.
- **Metric** : une métrique, ou un nom de bloc (`Structure Score`) pour agir sur toutes les métriques du bloc.
- **Brand** : laisser vide pour toutes les marques.
- Les colonnes M → Q sont calculées : statut, nombre de sites modifiés, gain en points de marque, score après l'action, pays touchés.

Le plan de novembre 2026 de l'ancien script est déjà saisi (scénario `Plan NOV 2026`), avec quatre exemples inactifs (scénario `Examples`).

## Modèle de score
- Le score officiel *Overall* est la moyenne des blocs (Technicals, Context, Authority, Structure). Cela a été vérifié sur l'export GeoSuite.
- Chaque bloc est modélisé comme la moyenne pondérée de ses métriques, avec les poids de 4C Config. Le score **projeté** est égal au score officiel + (modèle après − modèle avant) : le point de départ reste toujours le chiffre officiel.
- Le score marque est la moyenne des pays pondérée par le nombre d'URLs. Le réglage `Brand aggregation` = `EQUAL` donne une moyenne simple.
- **4CAST › Recalibrate weights from the selected month** ajuste les poids de chaque bloc par moindres carrés sous contraintes (poids ≥ 0) sur les scores officiels, puis affiche le R². Les anciens poids sont conservés en note sur chaque cellule.
