# SEO & GEO Toolbox

Five free browser bookmarklets to inspect a page’s links, HTML and heading structure, straight from the page you are auditing. No extension, no account.

**[Install them by drag and drop](https://gaetan-alzieu.github.io/seo-geo-toolbox/)**: show your desktop browser’s bookmarks bar, drag a button into it, then open the page to inspect and click the bookmark.

| Bookmarklet | What it does | Docs |
| --- | --- | --- |
| [🧩 HTML rendu](https://gaetan-alzieu.github.io/seo-geo-toolbox/#html-after-js) | Copy the rendered HTML, after JavaScript runs. | [copy-rendered-html](bookmarklets/copy-rendered-html/) |
| [📄 HTML source](https://gaetan-alzieu.github.io/seo-geo-toolbox/#html-source) | Copy the HTML response sent by the server. | [copy-response-html](bookmarklets/copy-response-html/) |
| [🔗 Liens](https://gaetan-alzieu.github.io/seo-geo-toolbox/#links-from) | List, filter and export every link on the page. | [links-from](bookmarklets/links-from/) |
| [🔠 H1–H6](https://gaetan-alzieu.github.io/seo-geo-toolbox/#h1-h6) | Label and highlight every heading level on the page. | [highlight-headings](bookmarklets/highlight-headings/) |
| [🔍 Ancres](https://gaetan-alzieu.github.io/seo-geo-toolbox/#find-links) | Find links from their anchor text, even in hidden menus. | [find-link-anchors](bookmarklets/find-link-anchors/) |

The emoji at the start of each name stands in for an icon: browsers always show a generic icon for bookmarks that run JavaScript.

## Repository layout

- `index.html`: the installation page published with GitHub Pages.
- `bookmarklets/<tool>/`: each tool’s documentation (`README.md`) and one-line bookmarklet (`bookmarklet.txt`). Liens also has its readable source (`source.js`).
- `posts/linkedin/`: the LinkedIn posts presenting each tool.

## Privacy

The bookmarklets run in your browser on the page you open. They send no data anywhere. HTML source requests the current URL again to read the server response.
