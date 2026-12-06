# 🔗 Liens

A browser bookmarklet that opens a report of the links in the current page. Inspect the destination, see how each URL was written and copy the results into a spreadsheet.

## Install

[Open the installation page](https://gaetan-alzieu.github.io/seo-geo-toolbox/#links-from) and drag **🔗 Liens** to your bookmarks bar.

For manual installation, create a bookmark in a desktop browser. Copy the entire line from [bookmarklet.txt](bookmarklet.txt), including `javascript:`, into the bookmark’s URL field.

Open an ordinary web page and click the bookmark. If the browser blocks the report tab, allow the pop-up and try again.

## Use the report

| Action | Result |
| --- | --- |
| **Copy all links** | Copies every row and the column headers. Paste into cell A1 in Excel or Google Sheets. |
| **Copy + open Google Sheets** | Copies all rows and opens a blank Google Sheet. Paste into A1. |
| **Download TSV** | Downloads the full tab-separated report for spreadsheet import. |
| **Copy filtered links** | Copies every row matching the filters, across all report pages. |

A confirmation shows how many links were copied. Use the search field and filters to find a particular anchor, URL type, destination or link attribute. The report shows 100 rows per page. Repeated destinations stay in the export so you can see each occurrence.

## Read the columns

- **Anchor** shows the link text or a fallback from ARIA labels, image alt text or title.
- **URL** shows the full destination using the document’s base URL. For invalid links, it shows the value as written.
- **URL type** tells you how the link was written in the HTML. It distinguishes absolute URLs, relative variants, and empty or missing hrefs.
- **Destination** marks HTTP(S) links on the inspected page’s exact hostname as internal. Other hostnames, including subdomains, are external. Mail, telephone and other schemes are marked non-web.
- **Attributes** groups rel tokens, target, hreflang, download, page section and repetitions in one column. Repetitions are counted by exact URL, including any query and fragment.

The bookmarklet inspects links in the current document, including links in menus already present in the DOM. Iframe documents and shadow roots are outside its scope. The report makes no requests to destinations, and it measures URL and link attributes without checking HTTP status. The report stays in the browser. Data reaches Google Sheets when you paste it there.

See [source.js](source.js) for the readable source. It is an independent implementation inspired by Liam Delahunty's ExLinks bookmarklet.
