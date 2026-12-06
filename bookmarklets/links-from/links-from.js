(() => {
  "use strict";

  const scopes = ["Internal", "External", "Non-web", "Missing", "Invalid"];
  const formats = [
    "Absolute", "Protocol-relative", "Root-relative", "Path-relative",
    "Query only", "Fragment only", "Empty href", "No href"
  ];
  const pageSize = 100;
  const sheetsUrl = "https://sheets.new";
  const httpProtocols = new Set(["http:", "https:"]);
  const relFlags = ["nofollow", "sponsored", "ugc", "noopener", "noreferrer", "external"];
  const relFilters = [...relFlags, "No rel", "Repeated destination", "Download"];

  function collapse(text) {
    return String(text ?? "").replace(/\s+/g, " ").trim();
  }

  function urlFormat(href) {
    if (href === null) return "No href";
    if (!href) return "Empty href";
    if (/^[a-z][a-z\d+.-]*:/i.test(href)) return "Absolute";
    if (href.startsWith("//")) return "Protocol-relative";
    if (href.startsWith("/")) return "Root-relative";
    if (href.startsWith("?")) return "Query only";
    if (href.startsWith("#")) return "Fragment only";
    return "Path-relative";
  }

  function describeUrl(literal, baseUrl, sourceHostname) {
    const href = literal === null ? null : literal.trim().replace(/[\t\r\n]/g, "");
    const format = urlFormat(href);
    if (!href) return { format, scope: "Missing", resolved: "" };

    try {
      const url = new URL(href, baseUrl);
      const web = httpProtocols.has(url.protocol);
      const scope = web ? (url.hostname === sourceHostname ? "Internal" : "External") : "Non-web";
      return { format, scope, resolved: url.href };
    } catch {
      return { format, scope: "Invalid", resolved: "" };
    }
  }

  function collectLinks(doc, sourceHostname) {
    const destinations = new Map();
    const elements = doc.querySelectorAll("a, area, [role='link']");
    const rows = Array.from(elements, (element) => {
      const read = (name) => element.getAttribute(name);
      const literal = read("href") ?? element.getAttributeNS("http://www.w3.org/1999/xlink", "href");
      const url = describeUrl(literal, doc.baseURI, sourceHostname);
      const anchorText = collapse(element.textContent);
      const ariaLabel = collapse(read("aria-label"));
      const labelledBy = collapse(read("aria-labelledby"))
        .split(" ")
        .filter(Boolean)
        .map((id) => collapse(doc.getElementById(id)?.textContent))
        .filter(Boolean)
        .join(" ");
      const imageAlt = collapse(read("alt")) || [...element.querySelectorAll("img[alt]")]
        .map((image) => collapse(image.getAttribute("alt")))
        .filter(Boolean)
        .join(" ");
      const title = collapse(read("title"));
      const label = anchorText || ariaLabel || labelledBy || imageAlt || title;
      const rel = collapse(read("rel"));
      const tokens = new Set(rel.toLowerCase().split(" ").filter(Boolean));
      const region = element.closest("nav, header, main, footer, aside, [role='navigation'], [role='main'], [role='contentinfo']");
      const location = region ? (region.getAttribute("role") || region.localName) : "";
      const download = element.hasAttribute("download");

      if (url.scope === "Internal" || url.scope === "External") {
        destinations.set(url.resolved, (destinations.get(url.resolved) || 0) + 1);
      }

      return {
        ...url, address: url.resolved || (url.scope === "Invalid" ? literal : ""), label,
        rel, tokens, target: read("target") ?? "", hreflang: read("hreflang") ?? "",
        download, filename: download ? read("download") : "", location, repeats: 0
      };
    });

    for (const row of rows) {
      row.repeats = destinations.get(row.resolved) || 0;
      row.attributes = [
        row.rel && "rel=" + row.rel,
        row.target && "target=" + row.target,
        row.hreflang && "hreflang=" + row.hreflang,
        row.download && (row.filename ? "download=" + row.filename : "download"),
        row.location && "section=" + row.location,
        row.repeats > 1 && row.repeats + " occurrences"
      ].filter(Boolean).join(" · ");
      row.search = [row.label, row.address, row.attributes, row.format, row.scope].join(" ").toLowerCase();
    }

    return rows;
  }

  const columns = [
    ["Anchor", (row) => row.label],
    ["URL", (row) => row.address],
    ["URL type", (row) => row.format],
    ["Destination", (row) => row.scope],
    ["Attributes", (row) => row.attributes]
  ];

  function spreadsheetCell(value) {
    const text = String(value ?? "").replace(/[\t\r\n\u0000]/g, " ");
    return /^[\s"']*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u.test(text) ? "'" + text : text;
  }

  function toTsv(rows) {
    return [
      columns.map(([title]) => title).join("\t"),
      ...rows.map((row) => columns.map(([, value]) => spreadsheetCell(value(row))).join("\t"))
    ].join("\r\n");
  }

  function mountReport(reportWindow, sourceUrl, rows) {
    const report = reportWindow.document;
    const sourceName = sourceUrl.hostname || sourceUrl.href;
    report.documentElement.lang = "en";
    report.title = "Links From — " + sourceName;

    function create(tag, text, className) {
      const node = report.createElement(tag);
      if (text !== undefined) node.textContent = text;
      if (className) node.className = className;
      return node;
    }

    function button(text, action, className) {
      const control = create("button", text, className);
      control.type = "button";
      control.addEventListener("click", action);
      return control;
    }

    function select(label, placeholder, options) {
      const control = create("select");
      control.setAttribute("aria-label", label);
      const all = create("option", placeholder);
      all.value = "";
      control.append(all, ...options.map((option) => create("option", option)));
      control.addEventListener("change", updateFilter);
      return control;
    }

    const viewport = create("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    const style = create("style", stylesheet);
    report.head.append(viewport, style);

    const main = create("main");
    const header = create("header", undefined, "hero");
    const title = create("h1", "Links From");
    const address = create("p", sourceName, "source");
    address.title = sourceUrl.href;
    const actions = create("div", undefined, "actions");
    const feedback = create("aside", undefined, "feedback");
    const status = create("p", "", "status");
    status.setAttribute("role", "status");
    const manual = create("textarea");
    manual.hidden = true;
    manual.readOnly = true;
    manual.setAttribute("aria-label", "Link export, ready to copy as TSV");
    const dismiss = button("×", hideFeedback, "dismiss");
    dismiss.setAttribute("aria-label", "Dismiss notification");
    feedback.append(status, dismiss, manual);
    const copyAll = button("Copy all links", () => copy(rows), "primary");
    const openSheets = button("Copy + open Google Sheets", () => copy(rows, true));
    const downloadAll = button("Download TSV", download);
    actions.append(copyAll, openSheets, downloadAll);
    header.append(title, address, actions);

    const statistics = create("section", undefined, "stats");
    statistics.setAttribute("aria-label", "Link totals");
    const totals = new Map();
    for (const row of rows) totals.set(row.scope, (totals.get(row.scope) || 0) + 1);

    for (const [label, count] of [
      ["Links on page", rows.length],
      ["Internal", totals.get("Internal") || 0],
      ["External", totals.get("External") || 0],
      ["Missing or invalid href", (totals.get("Missing") || 0) + (totals.get("Invalid") || 0)]
    ]) {
      const item = create("div", undefined, "stat");
      item.append(create("strong", count.toLocaleString()), create("span", label));
      statistics.append(item);
    }

    const results = create("section", undefined, "results");
    results.setAttribute("aria-label", "Link results");
    const filters = create("div", undefined, "filters");
    const search = create("input");
    search.type = "search";
    search.placeholder = "Search anchors, URLs or attributes";
    search.setAttribute("aria-label", search.placeholder);
    search.addEventListener("input", updateFilter);
    const scopeFilter = select("Destination scope", "All destinations", scopes);
    const formatFilter = select("URL type", "All URL types", formats);
    const relFilter = select("Link attributes", "All attributes", relFilters);
    const copyMatches = button("Copy filtered links", () => copy(filtered));
    filters.append(search, scopeFilter, formatFilter, relFilter, copyMatches);

    const tableWrap = create("div", undefined, "table-wrap");
    const table = create("table");
    table.setAttribute("aria-label", "Links on the inspected page");
    const head = create("thead");
    const heading = create("tr");
    for (const [name] of columns) {
      const cell = create("th", name);
      cell.scope = "col";
      heading.append(cell);
    }
    head.append(heading);
    const body = create("tbody");
    table.append(head, body);
    tableWrap.append(table);

    const navigation = create("div", undefined, "pagination");
    const count = create("span", "", "count");
    count.setAttribute("aria-live", "polite");
    const previous = button("Previous", () => { page -= 1; render(); });
    const next = button("Next", () => { page += 1; render(); });
    navigation.append(count, previous, next);
    results.append(filters, tableWrap, navigation);
    main.append(header, statistics, results);
    report.body.replaceChildren(main, feedback);

    let filtered = rows;
    let page = 0;
    let allTsv;
    let feedbackTimer;
    for (const control of [copyAll, openSheets, downloadAll]) control.disabled = rows.length === 0;
    render();

    function tsvFor(selection) {
      if (selection !== rows) return toTsv(selection);
      allTsv ??= toTsv(rows);
      return allTsv;
    }

    function hideFeedback() {
      reportWindow.clearTimeout(feedbackTimer);
      feedback.classList.remove("visible");
      status.textContent = "";
      manual.hidden = true;
    }

    function showFeedback(message, persistent = false) {
      hideFeedback();
      feedback.classList.add("visible");
      status.textContent = message;
      if (!persistent) {
        feedbackTimer = reportWindow.setTimeout(() => {
          if (!feedback.contains(report.activeElement)) hideFeedback();
        }, 4000);
      }
    }

    function legacyCopy(text) {
      const previousFocus = report.activeElement;
      const buffer = create("textarea");
      buffer.tabIndex = -1;
      buffer.readOnly = true;
      buffer.value = text;
      Object.assign(buffer.style, {
        position: "fixed", top: "0", left: "0", width: "1px", height: "1px",
        opacity: "0", pointerEvents: "none"
      });
      report.body.append(buffer);
      try {
        buffer.focus({ preventScroll: true });
        buffer.select();
        return report.execCommand("copy");
      } catch {
        return false;
      } finally {
        buffer.remove();
        previousFocus?.focus({ preventScroll: true });
      }
    }

    async function copy(selection, openGoogle = false) {
      const text = tsvFor(selection);
      // Copy synchronously first for the Sheets action, while the report still has focus.
      let copied = openGoogle && legacyCopy(text);
      if (!copied) {
        try {
          const clipboard = reportWindow.navigator.clipboard;
          if (clipboard?.writeText) {
            await clipboard.writeText(text);
            copied = true;
          } else {
            copied = legacyCopy(text);
          }
        } catch {
          copied = legacyCopy(text);
        }
      }

      if (copied) {
        const message = selection.length.toLocaleString() + (selection.length === 1 ? " link copied." : " links copied.");
        showFeedback(message + (openGoogle ? " Paste into A1 in Google Sheets." : ""), openGoogle);
        if (openGoogle) {
          const sheet = reportWindow.open("about:blank", "_blank");
          if (sheet) {
            sheet.opener = null;
            sheet.location.replace(sheetsUrl);
          } else {
            offerSheetsLink();
          }
        }
      } else {
        showFeedback("Automatic copy was unavailable. Copy this text and paste it into A1.", true);
        manual.value = text;
        manual.hidden = false;
        manual.focus({ preventScroll: true });
        manual.select();
        if (openGoogle) offerSheetsLink();
      }
    }

    function offerSheetsLink() {
      const link = create("a", "Open Google Sheets");
      link.href = sheetsUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      status.append(" ", link);
    }

    function download() {
      const file = new reportWindow.Blob(["\uFEFF", tsvFor(rows)], { type: "text/tab-separated-values;charset=utf-8" });
      const url = reportWindow.URL.createObjectURL(file);
      const link = create("a");
      link.href = url;
      link.download = "links-from-" + (sourceUrl.hostname || "page") + ".tsv";
      report.body.append(link);
      link.click();
      link.remove();
      reportWindow.setTimeout(() => reportWindow.URL.revokeObjectURL(url), 15000);
      showFeedback("TSV export prepared for " + rows.length.toLocaleString() + " links.");
    }

    function matchesAttribute(row, value) {
      if (!value) return true;
      if (value === "No rel") return !row.rel;
      if (value === "Repeated destination") return row.repeats > 1;
      if (value === "Download") return row.download;
      return row.tokens.has(value);
    }

    function updateFilter() {
      const term = search.value.trim().toLowerCase();
      const scope = scopeFilter.value;
      const format = formatFilter.value;
      const attribute = relFilter.value;
      filtered = rows.filter((row) =>
        (!term || row.search.includes(term)) &&
        (!scope || row.scope === scope) &&
        (!format || row.format === format) &&
        matchesAttribute(row, attribute)
      );
      page = 0;
      render();
    }

    function renderRow(row) {
      const line = create("tr");
      const anchor = create("td", row.label || "(No anchor text)");
      if (!row.label) anchor.className = "muted";
      const url = create("td", row.address || "—", "urls");
      const destination = create("td");
      destination.append(create("span", row.scope, "scope scope-" + row.scope.toLowerCase()));
      const attributes = create("td", row.attributes || "—", "attributes");
      line.append(anchor, url,
        create("td", row.format), destination, attributes);
      return line;
    }

    function render() {
      const fragment = report.createDocumentFragment();
      const start = page * pageSize;
      const end = Math.min(start + pageSize, filtered.length);
      for (const row of filtered.slice(start, end)) fragment.append(renderRow(row));
      if (!filtered.length) {
        const line = create("tr");
        const empty = create("td", rows.length ? "No links match these filters." : "No links found on this page.", "empty");
        empty.colSpan = columns.length;
        line.append(empty);
        fragment.append(line);
      }
      body.replaceChildren(fragment);
      count.textContent = filtered.length
        ? (start + 1).toLocaleString() + "–" + end.toLocaleString() + " of " +
          filtered.length.toLocaleString() + " matches"
        : "0 matches";
      previous.disabled = page === 0;
      next.disabled = end === filtered.length;
      copyMatches.disabled = !filtered.length;
      tableWrap.scrollTop = 0;
    }
  }

  const stylesheet = [
    ":root{color-scheme:light;--bg:#f6f8fb;--surface:#fff;--ink:#1a263a;--muted:#53627a;--line:#d8e0eb;--accent:#174ca3;font:15px/1.5 system-ui,-apple-system,BlinkMacSystemFont,sans-serif}",
    "*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink)}",
    "main{max-width:1460px;margin:auto;padding:clamp(16px,3.5vw,48px)}",
    ".hero{border-top:4px solid var(--accent);padding:22px 0 16px}h1{margin:0;font-size:clamp(32px,4vw,52px);line-height:1.05;letter-spacing:-.055em}",
    ".source{margin:8px 0 18px;color:var(--muted);overflow-wrap:anywhere}",
    ".actions,.filters,.pagination{display:flex;gap:8px;flex-wrap:wrap;align-items:center}",
    "button,input,select,textarea{font:inherit;color:inherit}button,input,select{min-height:40px;border:1px solid var(--line);background:var(--surface);border-radius:7px;padding:7px 12px}",
    "button{cursor:pointer;font-weight:600}button:hover:not(:disabled){background:#eaf0fa}button:disabled{opacity:.45;cursor:default}",
    "button.primary{background:var(--accent);color:#fff;border-color:var(--accent)}button.primary:hover:not(:disabled){background:#123b80}",
    ":focus-visible{outline:2px solid #255ab6;outline-offset:2px}",
    ".feedback{position:fixed;right:16px;bottom:16px;z-index:10;max-width:min(420px,calc(100vw - 32px));pointer-events:none}",
    ".feedback.visible{padding:12px 44px 12px 15px;border:1px solid #bedbcf;border-radius:9px;background:#edf8f2;color:#19563f;box-shadow:0 6px 20px #17362626;pointer-events:auto}",
    ".status{margin:0;font-weight:600}.status a{color:inherit}.feedback:not(.visible) .dismiss{display:none}",
    ".dismiss{position:absolute;top:4px;right:5px;min-height:34px;padding:4px 10px;border:0;background:transparent;font-size:19px;line-height:1}",
    "textarea:not([hidden]){width:100%;min-height:100px;margin-top:8px;border:1px solid var(--line);border-radius:7px;padding:8px}",
    ".stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:4px 0 22px}",
    ".stat{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:11px 15px}.stat strong,.stat span{display:block}",
    ".stat strong{font-size:27px;font-variant-numeric:tabular-nums}.stat span,.muted,.count{color:var(--muted)}",
    ".results{background:var(--surface);border:1px solid var(--line);border-radius:11px;overflow:hidden}.filters,.pagination{padding:12px}",
    ".filters input{flex:1 1 230px;min-width:0}.filters select{max-width:100%}",
    ".table-wrap{max-height:67vh;overflow:auto;border-block:1px solid var(--line)}",
    "table{border-collapse:separate;border-spacing:0;width:100%;min-width:675px;text-align:left;font-size:13px}",
    "th{position:sticky;top:0;background:#eaf0f8;color:#30445e;font-size:12px;z-index:1}",
    "th,td{padding:9px 11px;vertical-align:top;border-bottom:1px solid #edf0f5}tr:nth-child(even) td{background:#f9fbfe}tbody tr:last-child td{border-bottom:0}",
    ".urls{width:36%;font-family:ui-monospace,Consolas,monospace;overflow-wrap:anywhere;word-break:break-word}.attributes{min-width:140px;overflow-wrap:anywhere}",
    ".scope{display:inline-block;padding:1px 7px;border-radius:6px;background:#edf1f7;white-space:nowrap}.scope-external{background:#e5efff;color:#17458b}",
    ".scope-internal{background:#e1f3e9;color:#1a5d43}.scope-invalid,.scope-missing{background:#fff0db;color:#7a4b10}",
    ".count{margin-right:auto;font-size:13px}.empty{padding:22px;text-align:center;color:var(--muted)}",
    "@media(max-width:650px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.filters select{flex:1 1 145px}}"
  ].join("");

  const sourceUrl = new URL(location.href);
  const reportWindow = window.open("about:blank", "_blank");
  if (!reportWindow) {
    window.alert("Links From could not open a report tab. Allow pop-ups for this site and run the bookmarklet again.");
    return;
  }

  reportWindow.opener = null;
  mountReport(reportWindow, sourceUrl, collectLinks(document, sourceUrl.hostname));
})();
