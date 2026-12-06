# Repérer un lien par son texte

Locate links by their anchor text, including links in menus and accordions.

## Install

[Open the installation page](https://gaetan-alzieu.github.io/seo-geo-toolbox/) and drag **Repérer un lien par son texte** to your bookmarks bar.

For manual installation, create a bookmark in a desktop browser. Copy the entire line from [bookmarklet.txt](bookmarklet.txt), including `javascript:`, into the bookmark’s URL field. Open the page you want to inspect and select the bookmark.

## Use

1. Paste one anchor per line from a crawler export or an audit report.
2. Select **Analyser** to highlight matches. Use the panel arrows to move between occurrences.
3. Enable **Inclure les masqués** to count hidden matches. Enable **Forcer l’affichage** to reveal some hidden matches in the current page.
4. Select **Copier le rapport** to copy the results as TSV, or close the panel to remove the highlights.

The panel is in French. It looks for text in the current document and can temporarily change how hidden elements display. It remembers the anchors, settings and panel position in the current site's local browser storage. The tool uses the anchor text you give it and does not check the HTTP status of each destination.
