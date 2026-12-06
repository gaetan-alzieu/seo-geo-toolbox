# Find Links

Repère les liens à partir de leur texte d’ancre, y compris dans les menus et les accordéons.

## Installation

[Ouvrez la page d’installation](https://gaetan-alzieu.github.io/seo-geo-toolbox/#find-links) et glissez **Find Links** dans votre barre de favoris.

Pour une installation manuelle, créez un favori dans un navigateur sur ordinateur et collez dans son champ URL la ligne complète de [bookmarklet.txt](bookmarklet.txt), préfixe `javascript:` compris.

## Utilisation

1. Collez une ancre par ligne, par exemple depuis un export de crawler ou un rapport d’audit.
2. Cliquez sur **Analyser** pour surligner les correspondances. Les flèches du panneau permettent de passer d’une occurrence à l’autre.
3. Cochez **Inclure les masqués** pour compter les correspondances masquées, et **Forcer l’affichage** pour faire apparaître certaines d’entre elles dans la page.
4. Cliquez sur **Copier le rapport** pour copier les résultats au format TSV, ou fermez le panneau pour retirer les surlignages.

L’outil cherche le texte dans le document courant et peut modifier temporairement l’affichage des éléments masqués. Il mémorise les ancres, les réglages et la position du panneau dans le stockage local du navigateur pour le site visité. Il se base sur le texte d’ancre fourni et ne vérifie pas le code HTTP des destinations.
