# Links From

Ouvre un rapport des liens de la page courante. Vous y voyez la destination de chaque lien, la façon dont l’URL est écrite dans le HTML, et vous pouvez copier le tout dans un tableur.

## Installation

[Ouvrez la page d’installation](https://gaetan-alzieu.github.io/seo-geo-toolbox/#links-from) et glissez **Links From** dans votre barre de favoris.

Pour une installation manuelle, créez un favori dans un navigateur sur ordinateur et collez dans son champ URL la ligne complète de [bookmarklet.txt](bookmarklet.txt), préfixe `javascript:` compris.

Ouvrez ensuite une page web ordinaire et cliquez sur le favori. Si le navigateur bloque l’onglet du rapport, autorisez la fenêtre pop-up et recommencez.

## Utiliser le rapport

L’interface du rapport est en anglais.

| Bouton | Résultat |
| --- | --- |
| **Copy all links** | Copie toutes les lignes avec les en-têtes de colonnes. Collez en cellule A1 dans Excel ou Google Sheets. |
| **Copy + open Google Sheets** | Copie toutes les lignes et ouvre une feuille Google Sheets vierge. Collez en A1. |
| **Download TSV** | Télécharge le rapport complet au format TSV (tabulations) pour l’importer dans un tableur. |
| **Copy filtered links** | Copie toutes les lignes qui correspondent aux filtres, sur toutes les pages du rapport. |

Un message confirme le nombre de liens copiés. Le champ de recherche et les filtres permettent de retrouver une ancre, un type d’URL, une destination ou un attribut de lien. Le rapport affiche 100 lignes par page. Les destinations répétées restent dans l’export pour que chaque occurrence soit visible.

## Lire les colonnes

- **Anchor** : le texte du lien, ou à défaut le label ARIA, le texte alternatif de l’image ou l’attribut title.
- **URL** : la destination complète, résolue avec l’URL de base du document. Pour un lien invalide, la valeur telle qu’écrite.
- **URL type** : la façon dont le lien est écrit dans le HTML (absolu, relatif à la racine, relatif au chemin, sans protocole, requête seule, fragment seul, href vide ou absent).
- **Destination** : *Internal* pour les liens HTTP(S) vers le nom d’hôte exact de la page inspectée ; *External* pour les autres noms d’hôte, sous-domaines compris ; *Non-web* pour mailto, tel et autres schémas.
- **Attributes** : regroupe les valeurs de rel, target, hreflang, download, la section de la page et le nombre de répétitions. Les répétitions sont comptées sur l’URL exacte, paramètres et fragment compris.

## Périmètre

Links From inspecte les liens du document courant, y compris ceux des menus déjà présents dans le DOM. Le contenu des iframes et des shadow roots n’est pas pris en compte. Le rapport n’envoie aucune requête vers les destinations et ne vérifie pas leur code HTTP. Les données restent dans le navigateur ; elles n’arrivent dans Google Sheets que lorsque vous les y collez.

La source lisible est dans [links-from.js](links-from.js). Links From est une implémentation indépendante inspirée du bookmarklet ExLinks de Liam Delahunty.
