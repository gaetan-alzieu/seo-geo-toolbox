(() => {
  "use strict";

  const hostId = "__seo_h1h6_audit__";
  const styleId = "__seo_h1h6_style__";
  const flashClass = "__seo_h1h6_flash__";

  // 1. Highlight every heading on the page (same colours as the original bookmarklet).
  if (!document.getElementById(styleId)) {
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = [
      "h1{outline:1px dashed black!important;background-color:lightgreen!important}",
      "h2{outline:1px dashed black!important;background-color:#ffc966!important}",
      "h3{outline:1px dashed black!important;background-color:lightblue!important}",
      "h4,h5,h6{outline:1px dashed black!important;background-color:#ddd!important}",
      "h1:before,h2:before,h3:before,h4:before,h5:before,h6:before{font-size:12px!important;margin-right:4px!important}",
      "h1:before{content:' [H1]'!important}h2:before{content:' [H2]'!important}h3:before{content:' [H3]'!important}",
      "h4:before{content:' [H4]'!important}h5:before{content:' [H5]'!important}h6:before{content:' [H6]'!important}",
      "." + flashClass + "{outline:4px solid #d33!important;outline-offset:3px!important}"
    ].join("");
    (document.head || document.documentElement).append(style);
  }

  // Running the bookmarklet again only toggles the existing panel.
  const existing = document.getElementById(hostId);
  if (existing) {
    const shadow = existing.shadowRoot;
    shadow.querySelector(shadow.querySelector(".panel").hidden ? ".toggle" : ".actions button:last-of-type").click();
    return;
  }

  // 2. Collect headings in document order and detect problems.
  const collapse = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
  const priority = (level) => (level === 1 ? "P1" : level <= 3 ? "P2" : "P3");
  const crawlerNote = "Les sections paraîtront mal imbriquées aux yeux d’un crawler.";

  function headingText(element) {
    const text = collapse(element.textContent);
    if (text) return text;
    const alt = collapse([...element.querySelectorAll("img[alt]")].map((image) => image.alt).join(" "));
    return alt ? "(image) " + alt : "";
  }

  function isHidden(element) {
    if (!element.getClientRects().length) return true;
    const style = getComputedStyle(element);
    return style.visibility === "hidden" || style.opacity === "0";
  }

  const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")]
    .filter((element) => !element.closest("#" + hostId))
    .map((element, index) => ({
      element,
      index,
      level: Number(element.localName[1]),
      text: headingText(element),
      hidden: isHidden(element),
      issues: []
    }));

  const globalIssues = [];
  const add = (heading, level, message) => heading.issues.push({ priority: priority(level), message });
  const h1s = headings.filter((heading) => heading.level === 1);

  if (!h1s.length) {
    globalIssues.push({ priority: "P1", message: "Aucun H1 : la page doit avoir un H1 unique qui annonce son sujet." });
  } else if (h1s.length > 1) {
    globalIssues.push({ priority: "P1", message: h1s.length + " H1 alors que le H1 doit être unique." });
    h1s.forEach((heading, rank) =>
      add(heading, 1, "H1 n°" + (rank + 1) + " sur " + h1s.length + " : un seul doit rester, les autres passent en H2 ou plus bas."));
  }
  if (h1s.length && h1s[0].index > 0) {
    const before = h1s[0].index;
    add(h1s[0], 1, "Le H1 n’est pas le premier titre : " + before + (before > 1 ? " titres le précèdent." : " titre le précède."));
  }

  const seen = new Set();

  let previous = null;
  for (const heading of headings) {
    const { level } = heading;
    if (!heading.text) add(heading, level, "H" + level + " vide : aucun texte lisible.");
    if (previous && level > previous.level + 1) {
      const missing = [];
      for (let skipped = previous.level + 1; skipped < level; skipped += 1) missing.push("H" + skipped);
      add(heading, level, "Ordre illogique : H" + previous.level + " → H" + level + ", il manque " + missing.join(", ") + ". " + crawlerNote);
    } else if (!previous && level > 2) {
      add(heading, level, "Ordre illogique : H" + level + " sans H" + (level - 1) + " parent, c’est le premier titre de la page. " + crawlerNote);
    }
    const key = level + "|" + heading.text.toLowerCase();
    if (heading.text && seen.has(key) && level > 1) add(heading, level, "Même texte qu’un H" + level + " précédent : titre en double.");
    seen.add(key);
    if (heading.hidden) heading.note = "masqué à l’écran";
    previous = heading;
  }

  const allIssues = [...globalIssues, ...headings.flatMap((heading) => heading.issues)];
  const totals = { P1: 0, P2: 0, P3: 0 };
  allIssues.forEach((issue) => { totals[issue.priority] += 1; });
  const levelCounts = [1, 2, 3, 4, 5, 6].map((level) => headings.filter((heading) => heading.level === level).length);

  // 3. Plain-text report for an email or a developer ticket.
  function plainText() {
    const lines = [
      "Audit des titres H1–H6",
      "Page : " + location.href,
      "Date : " + new Date().toLocaleString("fr-FR"),
      "Titres : " + levelCounts.map((count, index) => count + " H" + (index + 1)).join(", "),
      "Problèmes : " + totals.P1 + " P1 · " + totals.P2 + " P2 · " + totals.P3 + " P3",
      ""
    ];
    if (allIssues.length) {
      lines.push("PROBLÈMES (par priorité)");
      for (const level of ["P1", "P2", "P3"]) {
        globalIssues.filter((issue) => issue.priority === level).forEach((issue) => lines.push("- " + issue.priority + " · " + issue.message));
        headings.forEach((heading) => heading.issues.filter((issue) => issue.priority === level).forEach((issue) =>
          lines.push("- " + issue.priority + " · [H" + heading.level + "] « " + (heading.text || "(vide)") + " » : " + issue.message)));
      }
      lines.push("");
    } else {
      lines.push("Aucun problème détecté.", "");
    }
    lines.push("STRUCTURE");
    for (const heading of headings) {
      const indent = "  ".repeat(heading.level - 1);
      lines.push(indent + "H" + heading.level + " " + (heading.text || "(vide)") + (heading.note ? " (" + heading.note + ")" : ""));
      heading.issues.forEach((issue) => lines.push(indent + "  ⚠ " + issue.priority + " · " + issue.message));
    }
    return lines.join("\n");
  }

  // 4. Side panel, isolated from the page's CSS with a shadow root.
  const host = document.createElement("div");
  host.id = hostId;
  Object.assign(host.style, { position: "fixed", inset: "auto 0 0 auto", zIndex: "2147483647" });
  const root = host.attachShadow({ mode: "open" });

  const create = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  const css = create("style", [
    ":host{all:initial}*{box-sizing:border-box;font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#1a263a}",
    ".toggle{position:fixed;right:16px;bottom:16px;padding:10px 14px;border:0;border-radius:999px;background:#174ca3;color:#fff;font-weight:600;cursor:pointer;box-shadow:0 4px 14px #0003}",
    ".toggle[hidden]{display:none}.toggle *{color:#fff}.badge{margin-left:6px;padding:1px 7px;border-radius:999px;background:#d33;font-size:12px}",
    ".panel{position:fixed;top:0;right:0;width:min(440px,100vw);height:100vh;display:flex;flex-direction:column;background:#fff;border-left:1px solid #d8e0eb;box-shadow:-6px 0 24px #0002}",
    ".panel[hidden]{display:none}header{padding:14px 16px;border-bottom:1px solid #e3e8f0;background:#f6f8fb}",
    "h2{margin:0 0 4px;font-size:17px;font-weight:700}.meta{margin:0;color:#53627a;font-size:12px}",
    ".actions{display:flex;gap:8px;margin-top:10px}button{cursor:pointer;font-weight:600}",
    ".actions button{padding:6px 12px;border:1px solid #d8e0eb;border-radius:7px;background:#fff}.actions .primary{background:#174ca3;border-color:#174ca3;color:#fff}",
    ".totals{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}.pill{padding:2px 8px;border-radius:6px;font-weight:600;font-size:12px}",
    ".P1{background:#fde2e1;color:#9b1c1c}.P2{background:#fff0d6;color:#8a4b00}.P3{background:#e7eefb;color:#1f4f9c}.ok{background:#e1f3e9;color:#1a5d43}",
    ".body{overflow:auto;padding:10px 12px 24px;flex:1}.global{margin:0 0 10px;padding:0;list-style:none}",
    ".global li,.issue{margin:3px 0;font-size:12px}.item{margin:2px 0;padding:4px 6px;border-radius:6px;cursor:pointer}.item:hover{background:#f1f5fb}",
    ".tag{display:inline-block;min-width:26px;margin-right:6px;padding:0 4px;border-radius:4px;background:#eef1f5;font-weight:700;font-size:11px;text-align:center}",
    ".l1 .tag{background:lightgreen}.l2 .tag{background:#ffc966}.l3 .tag{background:lightblue}",
    ".text{word-break:break-word}.empty{color:#999;font-style:italic}.note{color:#53627a;font-size:11px;margin-left:4px}",
    ".issue{display:block;margin-left:32px}.issue .pill{margin-right:5px;padding:0 5px}.done{margin-left:8px;color:#1a5d43;font-size:12px}"
  ].join(""));

  const panel = create("aside", undefined, "panel");
  panel.hidden = true;
  const header = create("header");
  const title = create("h2", "🔠 Audit des titres");
  const meta = create("p", headings.length + " titres · " + levelCounts.map((count, index) => count + " H" + (index + 1)).join(" · "), "meta");
  const totalsRow = create("div", undefined, "totals");
  if (allIssues.length) {
    ["P1", "P2", "P3"].forEach((level) => totalsRow.append(create("span", level + " : " + totals[level], "pill " + level)));
  } else {
    totalsRow.append(create("span", "Aucun problème détecté", "pill ok"));
  }
  const actions = create("div", undefined, "actions");
  const copyButton = create("button", "Copier", "primary");
  const closeButton = create("button", "Fermer");
  const copied = create("span", "", "done");
  actions.append(copyButton, closeButton, copied);
  header.append(title, meta, totalsRow, actions);

  const body = create("div", undefined, "body");
  if (globalIssues.length) {
    const list = create("ul", undefined, "global");
    globalIssues.forEach((issue) => {
      const line = create("li");
      line.append(create("span", issue.priority, "pill " + issue.priority), " " + issue.message);
      list.append(line);
    });
    body.append(list);
  }
  if (!headings.length) body.append(create("p", "Aucune balise H1 à H6 sur cette page.", "empty"));
  for (const heading of headings) {
    const item = create("div", undefined, "item l" + heading.level);
    item.style.marginLeft = (heading.level - 1) * 14 + "px";
    item.title = "Afficher ce titre dans la page";
    item.append(create("span", "H" + heading.level, "tag"), create("span", heading.text || "(vide)", heading.text ? "text" : "text empty"));
    if (heading.note) item.append(create("span", "(" + heading.note + ")", "note"));
    heading.issues.forEach((issue) => {
      const line = create("span", undefined, "issue");
      line.append(create("span", issue.priority, "pill " + issue.priority), issue.message);
      item.append(line);
    });
    item.addEventListener("click", () => {
      heading.element.scrollIntoView({ behavior: "smooth", block: "center" });
      heading.element.classList.add(flashClass);
      setTimeout(() => heading.element.classList.remove(flashClass), 2000);
    });
    body.append(item);
  }
  panel.append(header, body);

  const toggle = create("button", undefined, "toggle");
  toggle.append("🔠 Audit des titres");
  const problemCount = allIssues.length;
  if (problemCount) toggle.append(create("span", String(problemCount), "badge"));
  toggle.title = "Lister les titres et leurs problèmes";
  const show = (open) => { panel.hidden = !open; toggle.hidden = open; };
  toggle.addEventListener("click", () => show(true));
  closeButton.addEventListener("click", () => show(false));

  function legacyCopy(text) {
    const buffer = document.createElement("textarea");
    buffer.value = text;
    Object.assign(buffer.style, { position: "fixed", top: "0", left: "0", opacity: "0" });
    root.append(buffer);
    buffer.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    buffer.remove();
    return ok;
  }

  copyButton.addEventListener("click", async () => {
    const text = plainText();
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = legacyCopy(text);
    }
    copied.textContent = ok ? "Copié !" : "Copie impossible";
    setTimeout(() => { copied.textContent = ""; }, 3000);
  });

  root.append(css, toggle, panel);
  document.body.append(host);
})();
