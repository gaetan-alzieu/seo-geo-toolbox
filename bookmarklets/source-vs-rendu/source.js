(() => {
  "use strict";

  // Page that receives the two HTML versions and draws the comparison.
  const REPORT = "https://gaetan-alzieu.github.io/seo-geo-toolbox/comparateur/";
  const ORIGIN = new URL(REPORT).origin;

  // 1. Open the report tab now: popup blockers only allow it during the click.
  const win = window.open(REPORT, "_blank");

  // 2. Rendered HTML: the DOM as it is now, after JavaScript.
  const doctype = document.doctype ? new XMLSerializer().serializeToString(document.doctype) + "\n" : "";
  const rendered = doctype + document.documentElement.outerHTML;

  // CSS-in-JS libraries write their rules with insertRule: the rules are not in the HTML.
  // Keep them so the rendered view in the report looks like the page.
  const css = [];
  document.querySelectorAll("style").forEach((style, index) => {
    try {
      const rules = [...style.sheet.cssRules].map((rule) => rule.cssText).join("\n");
      if (rules.length > style.textContent.length + 20) css.push([index, style.textContent.length, rules]);
    } catch (error) { /* stylesheet not readable */ }
  });
  let adopted = "";
  try {
    adopted = [...(document.adoptedStyleSheets || [])].map((sheet) => [...sheet.cssRules].map((rule) => rule.cssText).join("\n")).join("\n");
  } catch (error) { /* ignore */ }

  // 3. Source HTML: request the URL again, without cookies, like a crawler.
  //    If the server refuses (bot protection), retry with the browser cookies.
  const pick = (response) => ({
    status: response.status,
    url: response.url,
    redirected: response.redirected,
    contentType: response.headers.get("content-type"),
    xRobotsTag: response.headers.get("x-robots-tag")
  });
  const get = (credentials) => fetch(location.href, { credentials, cache: "no-store", redirect: "follow" })
    // Decode with the charset the browser used for the page (not always UTF-8).
    .then((response) => response.arrayBuffer().then((buffer) => {
      let html;
      try { html = new TextDecoder(document.characterSet).decode(buffer); } catch (error) { html = new TextDecoder().decode(buffer); }
      return Object.assign(pick(response), { html, withCookies: credentials === "include" });
    }));

  const data = get("omit")
    .then((source) => (source.status >= 400 ? get("include").catch(() => source) : source))
    .catch(() => get("include"))
    .catch((error) => ({ error: String(error), html: "" }))
    .then((source) => ({
      type: "jsdiff-data",
      version: 1,
      url: location.href,
      capturedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      viewport: [innerWidth, innerHeight],
      rendered,
      css,
      adopted,
      source
    }));

  // 4. Hand the data to the report tab once it says it is ready.
  let sent = false;
  const onMessage = (event) => {
    if (event.origin !== ORIGIN || event.source !== win || !event.data || event.data.type !== "jsdiff-ready") return;
    data.then((payload) => {
      if (sent) return;
      sent = true;
      win.postMessage(payload, ORIGIN);
      removeEventListener("message", onMessage);
    });
  };
  addEventListener("message", onMessage);

  // 5. Fallback: popup blocked, or the site cuts the link between tabs (COOP header).
  //    Download the data as a file to drop on the report page.
  const fallback = () => data.then((payload) => {
    if (sent) return;
    sent = true;
    removeEventListener("message", onMessage);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
    link.download = "source-vs-rendu-" + location.hostname + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    alert("L’onglet de comparaison n’a pas pu recevoir les données (fenêtre bloquée par le navigateur, ou lien entre onglets coupé par le site).\n\nLe fichier " + link.download + " vient d’être téléchargé : ouvrez " + REPORT + " et déposez-le dans la page.");
  });
  if (!win || win.closed) fallback();
  else setTimeout(fallback, 15000);
})();
