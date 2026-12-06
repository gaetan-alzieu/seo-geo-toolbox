# SEO & GEO Toolbox

Cinq bookmarklets pour inspecter les liens, le HTML et la structure des titres d’une page, directement depuis le navigateur.

**[Installer les bookmarklets par glisser-déposer](https://gaetan-alzieu.github.io/seo-geo-toolbox/)** : affichez la barre de favoris de votre navigateur sur ordinateur, glissez-y le bouton de l’outil, puis ouvrez la page à analyser et cliquez sur le favori.

| Bookmarklet | Ce qu’il fait | Mode d’emploi |
| --- | --- | --- |
| [HTML After JS](https://gaetan-alzieu.github.io/seo-geo-toolbox/#html-after-js) | Copie le HTML rendu, après exécution du JavaScript. | [Lire](bookmarklets/copy-rendered-html/README.md) |
| [HTML Source](https://gaetan-alzieu.github.io/seo-geo-toolbox/#html-source) | Copie le HTML renvoyé par le serveur. | [Lire](bookmarklets/copy-response-html/README.md) |
| [Links From](https://gaetan-alzieu.github.io/seo-geo-toolbox/#links-from) | Liste, filtre et exporte les liens de la page. | [Lire](bookmarklets/links-from/README.md) |
| [H1-H6](https://gaetan-alzieu.github.io/seo-geo-toolbox/#h1-h6) | Affiche le niveau de chaque titre de la page. | [Lire](bookmarklets/highlight-headings/README.md) |
| [Find Links](https://gaetan-alzieu.github.io/seo-geo-toolbox/#find-links) | Surligne les liens à partir de leur texte d’ancre. | [Lire](bookmarklets/find-link-anchors/README.md) |

## Installation manuelle

Si le glisser-déposer ne fonctionne pas, créez un favori dans votre navigateur sur ordinateur et collez dans son champ URL la ligne complète du fichier `bookmarklet.txt` de l’outil, préfixe `javascript:` compris.

## Contenu du dépôt

- `index.html` : la page d’installation publiée sur GitHub Pages.
- `bookmarklets/<outil>/bookmarklet.txt` : le code prêt à coller dans un favori.
- `bookmarklets/<outil>/README.md` : le mode d’emploi de chaque outil.
- `bookmarklets/links-from/links-from.js` : la source lisible de Links From.

Les bookmarklets s’exécutent dans votre navigateur. Aucun ne vérifie le code HTTP des liens ni n’envoie de données à un serveur tiers.
