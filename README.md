# SEO & GEO Toolbox

Six free browser bookmarklets to inspect a page’s links, HTML and heading structure, straight from the page you are auditing. No extension, no account.

**[Install them by drag and drop](https://gaetan-alzieu.github.io/seo-geo-toolbox/)**: show your desktop browser’s bookmarks bar, drag a button into it, then open the page to inspect and click the bookmark.

| Bookmarklet | What it does | Docs |
| --- | --- | --- |
| [🆚 Source vs rendu](https://gaetan-alzieu.github.io/seo-geo-toolbox/#source-vs-rendu) | Compare the source HTML with the HTML after JavaScript, side by side, and highlight what a crawler without JavaScript cannot see. | [source-vs-rendu](bookmarklets/source-vs-rendu/) |
| [🧩 HTML rendu](https://gaetan-alzieu.github.io/seo-geo-toolbox/#html-after-js) | Copy the rendered HTML, after JavaScript runs. | [html-rendu](bookmarklets/html-rendu/) |
| [📄 HTML source](https://gaetan-alzieu.github.io/seo-geo-toolbox/#html-source) | Copy the HTML response sent by the server. | [html-source](bookmarklets/html-source/) |
| [🔗 Liens](https://gaetan-alzieu.github.io/seo-geo-toolbox/#links-from) | List, filter and export every link on the page. | [liens](bookmarklets/liens/) |
| [🔠 H1–H6](https://gaetan-alzieu.github.io/seo-geo-toolbox/#h1-h6) | Highlight every heading, then list them with their problems (P1, P2, P3) to copy into a ticket. | [h1-h6](bookmarklets/h1-h6/) |
| [🔍 Ancres](https://gaetan-alzieu.github.io/seo-geo-toolbox/#find-links) | Find links from their anchor text, even in hidden menus. | [ancres](bookmarklets/ancres/) |

The emoji at the start of each name stands in for an icon: browsers always show a generic icon for bookmarks that run JavaScript.

## Repository layout

- `index.html`: the installation page published with GitHub Pages.
- `comparateur/index.html`: the report page opened by Source vs rendu.
- `bookmarklets/<outil>/`: each tool’s documentation (`README.md`) and one-line bookmarklet (`bookmarklet.txt`). Liens, H1–H6 and Source vs rendu also have their readable source (`source.js`).
- `posts/linkedin/`: the LinkedIn posts presenting each tool.

## Privacy

The bookmarklets run in your browser on the page you open. They send no data anywhere. HTML source and Source vs rendu request the current URL again to read the server response. Source vs rendu passes the two HTML versions to its report page in your browser; the report page stores nothing and loads the audited site’s CSS and images to draw the comparison.
