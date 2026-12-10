# 🆚 Source vs rendu

Compare the HTML sent by the server with the HTML after JavaScript, in one click. A report tab shows both versions of the page side by side and colours what only exists after JavaScript: the content that crawlers which do not run JavaScript (GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, PerplexityBot, according to the [Vercel / MERJ study](https://vercel.com/blog/the-rise-of-the-ai-crawler)) cannot read.

It replaces running **🧩 HTML rendu** and **📄 HTML source** one after the other and diffing the two files by hand.

## Install

[Open the installation page](https://gaetan-alzieu.github.io/seo-geo-toolbox/#source-vs-rendu) and drag **🆚 Source vs rendu** to your bookmarks bar.

For manual installation, create a bookmark in a desktop browser. Copy the entire line from [bookmarklet.txt](bookmarklet.txt), including `javascript:`, into the bookmark’s URL field.

## Use

1. Open the page, wait until it is fully loaded (scroll or open a tab first if the content you want to check appears only then).
2. Click the bookmark. A new tab opens with the comparison.

The report contains:

| Part | What it shows |
| --- | --- |
| Score | Share of the rendered text that is absent from the source HTML (words), with a level: low (< 5 %), partial (5–25 %), strong (≥ 25 %). |
| Cards | Words, links, images and H1–H6 headings without JS → with JS, and the key elements changed by JS. |
| Vue comparée | Both versions of the page rendered side by side, with no script running. Pink: text, links, images and headings added by JS. Orange: images loaded by JS (lazy-load), links with no crawlable URL (`#`, `javascript:`). Blue: source content changed or removed by JS. Desktop (1280 px) or mobile (390 px) width, highlights on or off, synchronised scrolling. |
| Éléments clés | `<title>`, meta description, meta robots, canonical, `lang`, hreflang, H1, `og:title`, `og:image`, JSON-LD types and microdata, each with its source value, rendered value and status (identical, added, modified or removed by JS). |
| Écarts détaillés | Every difference, with a **Voir** button that scrolls to it in the side-by-side view. Items hidden on screen (menus, tabs, accordions) are tagged. |
| Code | Both HTML documents, to copy or download. |

**📋 Copier le rapport** copies a plain-text summary to paste into a ticket. **⬇️ Données (.json)** saves the capture so the report can be opened again later.

The comparison page also accepts two HTML documents pasted by hand (for example the raw and rendered HTML stored by Screaming Frog).

## How it works

- Rendered HTML: `document.documentElement.outerHTML` at the time of the click, plus the CSS rules added by CSS-in-JS libraries so the rendered view looks like the page.
- Source HTML: the bookmarklet requests the URL again **without cookies**, like a crawler, and decodes it with the page’s charset. If the server refuses (bot protection, HTTP 4xx/5xx), it retries with your cookies and the report says so.
- The data goes to the report tab with `postMessage`. If the browser blocks the new tab, or the site cuts the link between tabs (`Cross-Origin-Opener-Policy` header), the bookmarklet downloads a `.json` file to drop on the [comparison page](https://gaetan-alzieu.github.io/seo-geo-toolbox/comparateur/).
- A text is “added by JS” when it appears nowhere in the text of the source HTML. `<noscript>` content counts as visible without JavaScript. JSON inside scripts (for example `__NEXT_DATA__`) does not count.

## Limits

- The source request uses your browser’s user agent, not Googlebot’s or GPTBot’s. A server that varies its HTML by user agent or country is not covered.
- Iframe and Shadow DOM content is not compared.
- Very short texts (one character) are ignored, and a short text that also exists elsewhere in the source counts as present.
- In the side-by-side view, the site’s web fonts may not load.

## Privacy

Nothing leaves your browser. The report page is a static page on GitHub Pages: it receives the data from the bookmarklet in the browser and stores nothing. To draw the two views, it loads the page’s own CSS and images from the audited site.

## Source

[source.js](source.js) is the readable code. `bookmarklet.txt` is `javascript:` followed by `encodeURIComponent` of that source with the indentation removed, and the same value is embedded in the installation page. The report page is [comparateur/index.html](../../comparateur/index.html).
