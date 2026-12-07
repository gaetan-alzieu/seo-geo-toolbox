# 🔠 H1–H6

Highlight every HTML heading on a page, then audit the heading structure: the full list of H1 to H6 in page order, with the problems found under each heading, ranked by priority and ready to paste into an email or a developer ticket.

## Install

[Open the installation page](https://gaetan-alzieu.github.io/seo-geo-toolbox/#h1-h6) and drag **🔠 H1–H6** to your bookmarks bar.

For manual installation, create a bookmark in a desktop browser. Copy the entire line from [bookmarklet.txt](bookmarklet.txt), including `javascript:`, into the bookmark’s URL field. Open the page you want to inspect and select the bookmark.

## Use

1. Run the bookmarklet. Each heading is labelled [H1] to [H6] and coloured by level.
2. Click **🔠 Audit des titres** at the bottom right. The red badge shows how many problems were found.
3. The side panel lists every heading, indented by level, with its problems underneath. Click a heading to scroll to it on the page.
4. Click **Copier** to copy the report as plain text: page URL, counts, problems sorted P1 → P3, then the indented structure.

Reload the page to remove the highlighting and the panel. Running the bookmarklet again opens or closes the panel.

## Checks

| Priority | Scope | Problems reported |
| --- | --- | --- |
| P1 | H1 | No H1, more than one H1 (“2 H1 alors que le H1 doit être unique”), empty H1, H1 that is not the first heading |
| P2 | H2, H3 | Illogical order (a level is skipped, for example H1 → H3 with no H2 parent), empty heading, same text as a previous heading of the same level |
| P3 | H4, H5, H6 | Same checks as P2 for the lower levels |

“Illogical order” means a heading that goes down more than one level at once (H2 → H4) or a first heading that has no parent (a page that starts with an H3). Going back up a level, such as an H2 after an H3, is normal: it closes a section. Headings hidden with CSS are listed with the note “masqué à l’écran”, because crawlers still read them.

The interface and the copied report are in French.

## Source

[source.js](source.js) is the readable code. `bookmarklet.txt` is `javascript:` followed by `encodeURIComponent` of that source with the indentation removed, and the same value is embedded in the installation page. The bookmarklet adds CSS and a panel to the current document and makes no network requests.
