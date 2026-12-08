/**
 * 4CAST — Dashboard, history & score simulator (Google Apps Script, V8)
 * ---------------------------------------------------------------------------
 * Built to last: it always works with the same 4 tabs, whatever the month,
 * the brand, the number of countries or the number of metrics.
 *
 *   4C Data       long history: one line per Month × Brand × Country × score.
 *                 Filled by the importer, never edited by hand.
 *   4C Config     metric weights & blocks, raw-name aliases, brand ids,
 *                 country ids / aliases, settings.
 *   4C Scenarios  the improvement plan: one line per action / dev
 *                 (raise a metric minimum, +X pts, close X % of the gap,
 *                 set a value, match a country, reach the median…) on all
 *                 sites, a list of countries, the bottom N, a score range…
 *   4C Dashboard  rebuilt on every change, colour-coded: KPIs, before/after
 *                 per country and for the whole brand, metric table, heatmap,
 *                 plan trajectory and month-by-month history.
 *
 * Monthly routine: paste the new raw crawl export in any tab, open it,
 * menu 4CAST › Import active sheet. The raw tab can then be deleted.
 *
 * Scoring model (checked on the GeoSuite export):
 *   official Overall = mean of the block scores (Technicals, Context,
 *   Authority, Structure). A block score is modelled as the weighted mean of
 *   its metrics (weights in 4C Config). Simulations are anchored on the
 *   official scores: projected = official + (model after − model before).
 *   Brand score = mean of the country scores, weighted by Number of URLs
 *   (setting "Brand aggregation" = URLS) or not (EQUAL).
 */

var FC = {
  SH: { data: '4C Data', config: '4C Config', scen: '4C Scenarios', dash: '4C Dashboard' },
  DATA_HDR: ['Month', 'Brand', 'Country', 'Type', 'Key', 'Block', 'Value', 'Source', 'Imported at'],
  TYPES: ['FLOOR', 'ADD', 'GAP %', 'SET', 'MATCH COUNTRY', 'PERCENTILE'],
  MODES: ['BEFORE', 'AFTER', 'GAIN', 'VS COMPARE MONTH'],
  ALL: 'ALL',
  ALL_ACTIVE: '(all active)',
  NO_SCEN: '(no simulation)',
  NO_CMP: '(none)',
  BLOCK_ORDER: ['Technicals Score', 'Context Score', 'Authority Score', 'Structure Score'],
  // dashboard control cells: [row, col]
  CTL: { brand: [3, 2], month: [3, 4], cmp: [3, 6], scen: [3, 8], focus: [3, 10], mode: [3, 12] },
  CTL_LABELS: { brand: 'Brand', month: 'Month', cmp: 'Compare to', scen: 'Scenario', focus: 'Focus', mode: 'Heatmap' },
  SCEN_FIRST_ROW: 5,
  SCEN_HDR: ['Active', 'Scenario (one or several: Q1 2027, Fin 2027)', 'Release', 'Action / dev', 'Brand (blank = all)', 'Metric (or block)',
    'Countries (ALL · FR DE · BOTTOM 5 · TOP 3)', 'Exclude', 'Only if score ≥', 'Only if score <', 'Type', 'Value',
    'Status', 'Sites changed', 'Gain (brand pts)', 'Brand score after', 'Countries changed'],
  COL: {
    ink: '#1f2937', head: '#1f3a5f', headFc: '#ffffff', sub: '#dde6f3', tile: '#f3f6fb', brand: '#fff4d6',
    focus: '#e3f2fd', red: '#e67c73', yellow: '#ffd666', green: '#57bb8a', white: '#ffffff', muted: '#6b7280',
    changed: '#0b57d0'
  }
};

/* ============================== ENTRY POINTS ============================== */

function onOpen() {
  var ui;
  try { ui = SpreadsheetApp.getUi(); } catch (err) {
    // Run from the Apps Script editor or from a standalone script: there is no sheet UI to put a menu in.
    Logger.log('4CAST: no menu added. Reload the Google Sheet itself: the 4CAST menu appears there. ' +
      'If it still does not, the script must be created from the Sheet (Extensions > Apps Script), not from script.google.com.');
    return;
  }
  ui.createMenu('4CAST')
    .addItem('Refresh dashboard', 'fcRefresh')
    .addItem('Import active sheet (raw crawl or monthly tab)', 'fcImportActive')
    .addItem('Import all detected source sheets', 'fcImportAll')
    .addSeparator()
    .addItem('Recalibrate weights from the selected month', 'fcRecalibrate')
    .addItem('Remove selected month from history', 'fcDeleteMonth')
    .addItem('Setup / repair the 4 tabs', 'fcSetup')
    .addToUi();
}

/** Simple trigger: any change of a control, a scenario or a weight re-renders. */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var sh = e.range.getSheet(), name = sh.getName(), r = e.range.getRow(), c = e.range.getColumn();
    var opts = {};
    if (name === FC.SH.dash) {
      if (r !== 3) return;
      if (c === FC.CTL.month[1] || c === FC.CTL.brand[1]) opts.resetCompare = true;
    } else if (name === FC.SH.scen) {
      if (r < FC.SCEN_FIRST_ROW || c > 12) return;
    } else if (name === FC.SH.config) {
      if (r < 5) return;
    } else return;
    fcRender_(e.source, opts);
  } catch (err) {
    console.error(err && err.stack || err);
  }
}

/** Alert in the Sheet, or in the execution log when run from the editor. */
function fcAlert_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (err) { Logger.log(msg); }
}

function fcRefresh() { var ss = SpreadsheetApp.getActive(); fcSetup_(ss); fcRender_(ss, {}); }
function fcSetup() { var ss = SpreadsheetApp.getActive(); fcSetup_(ss); fcRender_(ss, {}); }

function fcImportActive() {
  var ss = SpreadsheetApp.getActive(), sh = ss.getActiveSheet();
  if ([FC.SH.data, FC.SH.config, FC.SH.scen, FC.SH.dash].indexOf(sh.getName()) >= 0) {
    fcAlert_('Open the tab that holds the raw 4CAST export first, then run the import.');
    return;
  }
  fcSetup_(ss);
  var res = fcImportSheets_(ss, [sh], false);
  fcRender_(ss, { month: res.latestMonth, brand: res.latestBrand, resetCompare: true });
  fcAlert_(res.report);
}

function fcImportAll() {
  var ss = SpreadsheetApp.getActive();
  fcSetup_(ss);
  var own = [FC.SH.data, FC.SH.config, FC.SH.scen, FC.SH.dash];
  var sheets = ss.getSheets().filter(function (s) { return own.indexOf(s.getName()) < 0; });
  var res = fcImportSheets_(ss, sheets, true);
  fcRender_(ss, { month: res.latestMonth, brand: res.latestBrand, resetCompare: true });
  fcAlert_(res.report);
}

function fcDeleteMonth() {
  var ss = SpreadsheetApp.getActive(), ui = SpreadsheetApp.getUi();
  var ctl = fcReadControls_(ss.getSheetByName(FC.SH.dash));
  if (!ctl.month || !ctl.brand) return;
  if (ui.alert('Remove ' + ctl.brand + ' — ' + ctl.month + ' from 4C Data?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  fcWriteEntries_(ss, [], [ctl.month + '|' + ctl.brand]);
  fcRender_(ss, { resetCompare: true });
}

function fcRecalibrate() {
  var ss = SpreadsheetApp.getActive(), ui = SpreadsheetApp.getUi();
  var cfg = fcReadConfig_(ss), db = fcReadData_(ss);
  var ctl = fcReadControls_(ss.getSheetByName(FC.SH.dash));
  var cur = db.brands[ctl.brand] && db.brands[ctl.brand][ctl.month];
  if (!cur) { ui.alert('Select a brand and a month that exist in 4C Data first.'); return; }
  var fit = fcFitWeights_(cfg, cur);
  var lines = fit.blocks.map(function (b) {
    return b.block + ': ' + (b.ok ? 'R² ' + b.r2.toFixed(3) + ' on ' + b.n + ' countries' : 'not enough complete countries (' + b.n + ')');
  });
  if (ui.alert('Fitted weights on ' + ctl.brand + ' ' + ctl.month + '\n\n' + lines.join('\n') +
    '\n\nWrite these weights into 4C Config? (old weights are kept in a note on each cell)', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var sh = ss.getSheetByName(FC.SH.config);
  Object.keys(fit.weights).forEach(function (m) {
    var meta = cfg.metrics[m];
    if (!meta) return;
    var cell = sh.getRange(meta.row, 3);
    cell.setNote('Before recalibration (' + ctl.month + '): ' + meta.weight);
    cell.setValue(Math.round(fit.weights[m] * 100) / 100);
  });
  fcRender_(ss, {});
}

/* ================================= SETUP ================================== */

function fcSetup_(ss) {
  var dataSh = ss.getSheetByName(FC.SH.data);
  if (!dataSh) {
    dataSh = ss.insertSheet(FC.SH.data);
    dataSh.getRange(1, 1, 1, FC.DATA_HDR.length).setValues([FC.DATA_HDR]).setFontWeight('bold')
      .setBackground(FC.COL.head).setFontColor(FC.COL.headFc);
    dataSh.setFrozenRows(1);
    dataSh.getRange('A:A').setNumberFormat('@');
  }
  if (!ss.getSheetByName(FC.SH.config)) fcSeedConfig_(ss);
  if (!ss.getSheetByName(FC.SH.scen)) fcSeedScenarios_(ss);
  var dash = ss.getSheetByName(FC.SH.dash);
  if (!dash) {
    dash = ss.insertSheet(FC.SH.dash, 0);
  }
  return dash;
}

function fcSeedConfig_(ss) {
  var sh = ss.insertSheet(FC.SH.config);
  var T = 'Technicals Score', X = 'Context Score', A = 'Authority Score', S = 'Structure Score';
  var metrics = [
    ['Page Speed', T, 10, ''], ['Valid Inlinks', T, 10, ''], ['Sitemap Declaration', T, 5, 'Sitemap'],
    ['Meta Tags Optimisation', X, 8.75, ''], ['Query Fan-Out', X, 6.25, ''], ['Relevance & UX', X, 3.75, ''],
    ['Heading Structure', X, 2.5, ''], ['Unique Content', X, 2.5, ''], ['Grammar & Spelling', X, 1.25, ''],
    ['Backlinking Quality', A, 7.81, ''], ['Internal Linking', A, 5.13, ''], ['Backlinking Quantity', A, 4.38, ''],
    ['Reviews Count', A, 3.13, ''], ['Rating Value', A, 3.13, 'Reviews Value'], ['Content Freshness', A, 1.44, ''],
    ['FAQ Declaration', S, 7.54, ''], ['Breadcrumb List Declaration', S, 5.2, 'Breadcrumb List'],
    ['Product BASIC Declaration', S, 3.13, ''], ['Product ADVANCED Declaration', S, 2.5, ''],
    ['Rating & Values Declaration', S, 1.88, 'Rating & Reviews, Rating'], ['Author Declaration', S, 1.73, 'Author'],
    ['Article Declaration', S, 1.73, 'Article'], ['Collection Page Declaration', S, 1.31, 'Collection Page'],
    ['Organization Declaration', S, 0, 'Organization'], ['Offer Declaration', S, 0, 'Offer']
  ];
  var countries = [];
  var old = ss.getSheetByName('Country');
  if (old && old.getLastRow() > 1) {
    old.getRange(2, 1, old.getLastRow() - 1, 2).getValues().forEach(function (r) {
      var code = String(r[0]).trim().toUpperCase(), id = (String(r[1]).match(/(\d+)/) || [])[1];
      if (/^[A-Z]{2,3}$/.test(code) && id && !countries.some(function (x) { return x[0] === id; })) countries.push([id, code, '']);
    });
  }
  countries.push(['', 'UK', 'GB']);
  var scopes = fcFindScopes_(ss);
  var settings = [['Brand aggregation', 'URLS'], ['Default brand', scopes.length ? scopes[0][1] : '']];

  sh.getRange('A1').setValue('4CAST CONFIG — edit weights / blocks / aliases here; the dashboard updates by itself')
    .setFontWeight('bold').setFontSize(13);
  sh.getRange('A2').setValue('Weight: points of the 0-100 score (each block ≈ 100 / number of blocks). New metrics found by the importer are added at the bottom with weight 0: give them a weight. Raw names = other spellings found in exports (comma separated).')
    .setFontColor(FC.COL.muted);
  var hdr = [['Metric', 'Block', 'Weight', 'Raw names (aliases)', 'Notes', '', 'Brand / division ID', 'Brand / division name', '',
    'Country ID', 'Country code', 'Aliases', '', 'Setting', 'Value']];
  sh.getRange(4, 1, 1, 15).setValues(hdr).setFontWeight('bold').setBackground(FC.COL.head).setFontColor(FC.COL.headFc);
  sh.getRange(5, 1, metrics.length, 4).setValues(metrics);
  if (scopes.length) sh.getRange(5, 7, scopes.length, 2).setValues(scopes);
  if (countries.length) sh.getRange(5, 10, countries.length, 3).setValues(countries);
  sh.getRange(5, 14, settings.length, 2).setValues(settings);
  sh.getRange(5, 15).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['URLS', 'EQUAL'], true).build());
  sh.getRange('G:G').setNumberFormat('@');
  sh.getRange('J:J').setNumberFormat('@');
  sh.setColumnWidth(1, 220); sh.setColumnWidth(2, 130); sh.setColumnWidth(4, 220); sh.setColumnWidth(5, 220);
  sh.setColumnWidth(8, 130); sh.setColumnWidth(14, 150);
  sh.setFrozenRows(4);
}

function fcSeedScenarios_(ss) {
  var sh = ss.insertSheet(FC.SH.scen);
  var P = 'Plan NOV 2026';
  // [active, scenario, release, label, brand, metric, countries, exclude, ge, lt, type, value]
  var rows = [
    [true, P, '', 'Fix Speed issues', '', 'Page Speed', 'ALL', '', 0, 90, 'MATCH COUNTRY', 'UK'],
    [true, P, '', 'Fix internal links', '', 'Valid Inlinks', 'ALL', 'BE', 39.98, '', 'MATCH COUNTRY', 'ES'],
    [true, P, '', 'Meta tags rewrite', '', 'Meta Tags Optimisation', 'ALL', 'TH SG', 56.76, 88.53, 'FLOOR', 95],
    [true, P, '', 'Backlink quality', '', 'Backlinking Quality', 'ALL', 'PE SI', 0, 19.23, 'MATCH COUNTRY', 'US'],
    [true, P, '', 'FAQ schema', '', 'FAQ Declaration', 'ALL', 'BR MY PH SG TH', 0, 27.04, 'FLOOR', 25],
    [true, P, '', 'Query fan-out content', '', 'Query Fan-Out', 'ALL', '', 42.24, 75.11, 'ADD', 20],
    [true, P, '', 'Internal linking', '', 'Internal Linking', 'ALL', '', 13.31, 51.44, 'FLOOR', 66],
    [true, P, '', 'Remove sitemap issues', '', 'Sitemap Declaration', 'ALL', 'BE CL DK FI SE', 64.85, 97.19, 'MATCH COUNTRY', 'IN'],
    [true, P, '', 'Backlink acquisition', '', 'Backlinking Quantity', 'ALL', '', 3.18, 83, 'MATCH COUNTRY', 'DE'],
    [true, P, '', 'Relevance & UX', '', 'Relevance & UX', 'ALL', 'TH', 42.24, 72.27, 'FLOOR', 75],
    [true, P, '', 'Review syndication', '', 'Reviews Count', 'ALL', '', '', '', 'GAP %', 50],
    [true, P, '', 'Ratings follow the new reviews', '', 'Rating Value', 'ALL', '', '', '', 'GAP %', 50],
    [true, P, '', 'Fix AggregateRating structured data', '', 'Rating & Values Declaration', 'ALL', '', '', '', 'GAP %', 50],
    [true, P, '', 'Product schema (advanced)', '', 'Product ADVANCED Declaration', 'ALL', '', 19.47, 88.71, 'ADD', 20],
    [true, P, '', 'Heading structure', '', 'Heading Structure', 'ALL', '', 29.47, 70.86, 'ADD', 10],
    [true, P, '', 'Article schema', '', 'Article Declaration', 'ALL', 'ID', 50.48, '', 'MATCH COUNTRY', 'IN'],
    [true, P, '', 'Content freshness', '', 'Content Freshness', 'ALL', '', 0, 42.15, 'FLOOR', 50],
    [true, P, '', 'Collection page schema', '', 'Collection Page Declaration', 'ALL', '', 1.91, 50, 'FLOOR', 80],
    [true, P, '', 'BE: internal links', '', 'Valid Inlinks', 'BE', '', '', '', 'MATCH COUNTRY', 'ES'],
    [true, P, '', 'Sitemap fixes (individual)', '', 'Sitemap Declaration', 'BE CL DK FI SE', '', '', '', 'MATCH COUNTRY', 'IN'],
    [true, P, '', 'Backlink quality (individual)', '', 'Backlinking Quality', 'PE SI', '', '', '', 'MATCH COUNTRY', 'US'],
    [true, P, '', 'FAQ schema (individual)', '', 'FAQ Declaration', 'BR MY PH SG TH', '', '', '', 'FLOOR', 25],
    [true, P, '', 'Meta tags to median', '', 'Meta Tags Optimisation', 'TH SG', '', '', '', 'PERCENTILE', 50],
    [true, P, '', 'Relevance to median', '', 'Relevance & UX', 'TH', '', '', '', 'PERCENTILE', 50],
    [true, P, '', 'Article schema to median', '', 'Article Declaration', 'ID', '', '', '', 'PERCENTILE', 50],
    [true, P, '', 'UA: BreadcrumbList JSON-LD', '', 'Breadcrumb List Declaration', 'UA', '', '', '', 'PERCENTILE', 50],
    [true, P, '', 'UA: duplicate content fix', '', 'Unique Content', 'UA', '', '', '', 'PERCENTILE', 50],
    [true, P, '', 'Proofreading key templates', '', 'Grammar & Spelling', 'BE TH SI', '', '', '', 'PERCENTILE', 50],
    [false, 'Examples', 'Q1 2027', 'Raise Page Speed minimum to 70 on every site', '', 'Page Speed', 'ALL', '', '', '', 'FLOOR', 70],
    [false, 'Examples', 'Q1 2027', 'Internal Linking +15 pts on 3 markets', '', 'Internal Linking', 'FR DE UK', '', '', '', 'ADD', 15],
    [false, 'Examples', 'Q2 2027', 'Bottom 5 Backlinking Quantity up to the median', '', 'Backlinking Quantity', 'BOTTOM 5', '', '', '', 'PERCENTILE', 50],
    [false, 'Examples', 'Q2 2027', 'Whole Structure block +10 on all sites', '', 'Structure Score', 'ALL', '', '', '', 'ADD', 10]
  ];
  sh.getRange('A1').setValue('4CAST SCENARIOS — one line per action / dev, applied in order (top → bottom). Tick "Active" and pick the scenario in the dashboard.')
    .setFontWeight('bold').setFontSize(13);
  sh.getRange('A2').setValue('Types — FLOOR: raise to at least Value (the minimum score of the metric) · ADD: +Value pts · GAP %: close Value % of the gap to 100 · SET: force Value (can lower) · MATCH COUNTRY: raise to the current score of country Value · PERCENTILE: raise to the brand percentile Value of the metric (50 = median). Countries: ALL, a list (FR DE UK), BOTTOM n, TOP n. "Only if" bounds filter sites on their score at that step. Metric can be a block name (e.g. Structure Score) to hit all its metrics. Columns M→Q are computed.')
    .setFontColor(FC.COL.muted).setWrap(true);
  sh.getRange(2, 1, 1, 17).merge();
  sh.setRowHeight(2, 48);
  sh.getRange(4, 1, 1, FC.SCEN_HDR.length).setValues([FC.SCEN_HDR]).setFontWeight('bold').setWrap(true)
    .setBackground(FC.COL.head).setFontColor(FC.COL.headFc).setVerticalAlignment('middle');
  sh.getRange(4, 13, 1, 5).setBackground('#4b5563');
  sh.getRange(FC.SCEN_FIRST_ROW, 1, rows.length, 12).setValues(rows);
  sh.setFrozenRows(4);
  [60, 110, 80, 260, 90, 190, 150, 110, 70, 70, 120, 70, 150, 70, 80, 80, 220].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  fcScenarioValidation_(sh, null);
}

function fcScenarioValidation_(sh, metricList) {
  var n = Math.max(200, sh.getLastRow() + 50);
  if (sh.getMaxRows() < FC.SCEN_FIRST_ROW + n) sh.insertRowsAfter(sh.getMaxRows(), FC.SCEN_FIRST_ROW + n - sh.getMaxRows());
  sh.getRange(FC.SCEN_FIRST_ROW, 1, n, 1).insertCheckboxes();
  sh.getRange(FC.SCEN_FIRST_ROW, 11, n, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(FC.TYPES, true).setAllowInvalid(false).build());
  if (metricList && metricList.length) {
    sh.getRange(FC.SCEN_FIRST_ROW, 6, n, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(metricList.slice(0, 480), true).setAllowInvalid(true).build());
  }
}

/* ============================== CONFIG & DATA ============================= */

function fcNorm_(s) {
  return String(s).toLowerCase().replace(/\s+1$/, '').replace(/[^a-z0-9&+]+/g, ' ').trim();
}

function fcMonthKey_(v) {
  if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2);
  var m = String(v || '').match(/(\d{4})-(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) : '';
}

function fcMonthFromText_(s) {
  var names = { jan: 1, janv: 1, january: 1, janvier: 1, feb: 2, fev: 2, february: 2, fevrier: 2, 'février': 2, mar: 3, march: 3, mars: 3,
    apr: 4, avr: 4, april: 4, avril: 4, may: 5, mai: 5, jun: 6, june: 6, juin: 6, jul: 7, july: 7, juillet: 7, aug: 8, aout: 8, 'août': 8, august: 8,
    sep: 9, sept: 9, september: 9, septembre: 9, oct: 10, october: 10, octobre: 10, nov: 11, november: 11, novembre: 11, dec: 12, december: 12, decembre: 12, 'décembre': 12 };
  var t = String(s || '').toLowerCase(), y = t.match(/(20\d\d)/);
  if (!y) return '';
  var words = t.split(/[^a-zéû]+/);
  for (var i = 0; i < words.length; i++) if (names[words[i]]) return y[1] + '-' + ('0' + names[words[i]]).slice(-2);
  return '';
}

/** Brand / division names already known (used only when 4C Config has no name for the id). */
var FC_KNOWN_SCOPES = { '1219': 'GARNIER', 'div2': 'CPD' };

/** "1219" -> "1219" (brand) · "div2" / "DIV 2" / "division 2" / "d2" -> "div2" (division). */
function fcScopeId_(x) {
  var t = String(x || '').trim().toLowerCase();
  var m = t.match(/^d(?:iv(?:ision)?)?\s*[-_:#]?\s*(\d+)$/);
  if (m) return 'div' + m[1];
  return /^\d+$/.test(t) ? t : '';
}

/** Scope of a GeoSuite URL: brandSelected=1219 -> "1219", divisionSelected=2 -> "div2". */
function fcScopeFromUrl_(u) {
  var b = String(u).match(/[?&]brandSelected=(\d+)/), d = String(u).match(/[?&]divisionSelected=(\d+)/);
  return b ? b[1] : d ? 'div' + d[1] : '';
}

function fcScopeDefaultName_(id) {
  if (FC_KNOWN_SCOPES[id]) return FC_KNOWN_SCOPES[id];
  return /^div/.test(id) ? 'DIVISION ' + id.slice(3) : 'BRAND ' + id;
}

function fcScopeName_(cfg, id) {
  if (id) return cfg.brands[id] || fcScopeDefaultName_(id);
  return cfg.defaultBrand || Object.keys(cfg.brands).map(function (k) { return cfg.brands[k]; })[0] || 'BRAND';
}

/** Brands / divisions present in the raw export tabs: [[id, name], ...] in tab order. */
function fcFindScopes_(ss) {
  var out = [], seen = {};
  ss.getSheets().forEach(function (sh) {
    if (/^4C /.test(sh.getName()) || sh.getLastRow() < 2) return;
    var n = Math.min(sh.getLastRow(), 60), w = Math.min(sh.getLastColumn(), 30);
    var v = sh.getRange(1, 1, n, w).getValues(), f = sh.getRange(1, 1, n, w).getFormulas();
    for (var r = 0; r < n; r++) for (var c = 0; c < w; c++) {
      var t = String(v[r][c]) + ' ' + String(f[r][c] || '');
      if (t.indexOf('Selected=') < 0) continue;
      var id = fcScopeFromUrl_(t);
      if (id && !seen[id]) { seen[id] = true; out.push([id, fcScopeDefaultName_(id)]); }
    }
  });
  return out;
}

function fcReadConfig_(ss) {
  var sh = ss.getSheetByName(FC.SH.config);
  var cfg = { metrics: {}, order: [], alias: {}, brands: {}, ctryById: {}, idByCode: {}, ctryAlias: {}, settings: {}, lastMetricRow: 4, lastBrandRow: 4, lastCtryRow: 4 };
  if (!sh) return cfg;
  var last = Math.max(5, sh.getLastRow());
  var v = sh.getRange(1, 1, last, 15).getValues();
  for (var r = 4; r < last; r++) {
    var row = v[r], m = String(row[0]).trim();
    if (m) {
      cfg.metrics[m] = { name: m, block: String(row[1]).trim() || 'Other', weight: Number(row[2]) || 0, row: r + 1 };
      cfg.order.push(m);
      cfg.alias[fcNorm_(m)] = m;
      String(row[3]).split(/[,;|]/).forEach(function (a) { if (a.trim()) cfg.alias[fcNorm_(a)] = m; });
      cfg.lastMetricRow = r + 1;
    }
    var bids = String(row[6]).split(/[,;|]/).map(fcScopeId_).filter(String);
    if (bids.length) {
      bids.forEach(function (id) { cfg.brands[id] = String(row[7]).trim() || fcScopeDefaultName_(id); });
      cfg.lastBrandRow = r + 1;
    }
    var cid = String(row[9]).trim(), code = String(row[10]).trim().toUpperCase();
    if (code) {
      if (cid && !cfg.ctryById[cid]) cfg.ctryById[cid] = code;
      if (cid && !cfg.idByCode[code]) cfg.idByCode[code] = cid;
      String(row[11]).split(/[,;|\s]+/).forEach(function (a) { a = a.trim().toUpperCase(); if (a) cfg.ctryAlias[a] = code; });
      cfg.lastCtryRow = r + 1;
    }
    var sk = String(row[13]).trim();
    if (sk) cfg.settings[sk] = row[14];
  }
  cfg.agg = String(cfg.settings['Brand aggregation'] || 'URLS').toUpperCase() === 'EQUAL' ? 'EQUAL' : 'URLS';
  cfg.defaultBrand = String(cfg.settings['Default brand'] || '').trim();
  return cfg;
}

function fcReadData_(ss) {
  var db = { brands: {}, metricBlock: {} };
  var sh = ss.getSheetByName(FC.SH.data);
  if (!sh || sh.getLastRow() < 2) return db;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, FC.DATA_HDR.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var r = v[i], month = fcMonthKey_(r[0]), brand = String(r[1]).trim(), ctry = String(r[2]).trim(),
      type = String(r[3]).trim(), key = String(r[4]).trim(), val = r[6];
    if (!month || !brand || !ctry) continue;
    var isLink = type === 'LINK' && /^https?:/i.test(String(val));
    if (!isLink && (typeof val !== 'number' || isNaN(val))) continue;
    var b = db.brands[brand] || (db.brands[brand] = {});
    var mo = b[month] || (b[month] = {});
    var c = mo[ctry] || (mo[ctry] = { code: ctry, metrics: {}, blocks: {}, overall: null, urls: null, links: {} });
    if (isLink) { c.links[key] = String(val); continue; }
    if (type === 'METRIC') { c.metrics[key] = val; if (r[5]) db.metricBlock[key] = String(r[5]).trim(); }
    else if (type === 'BLOCK') c.blocks[key] = val;
    else if (type === 'OVERALL') c.overall = val;
    else if (type === 'URLS') c.urls = val;
  }
  return db;
}

/* ================================ IMPORT ================================== */

function fcImportSheets_(ss, sheets, skipKnownWide) {
  var cfg = fcReadConfig_(ss);
  var existing = fcReadData_(ss);
  var parsed = [], skipped = [];
  sheets.forEach(function (sh) {
    var p = null;
    try { p = fcParseRaw_(sh, cfg) || fcParseWide_(sh, cfg); } catch (err) { p = null; skipped.push(sh.getName() + ' (' + err.message + ')'); return; }
    if (p && p.entries.length) parsed.push(p); else skipped.push(sh.getName());
  });
  // raw exports win over monthly tabs; among monthly tabs, "Dashboard …" (baseline) wins over "Action Plan …" (may hold simulations)
  parsed.sort(function (a, b) {
    if (a.kind !== b.kind) return a.kind === 'raw' ? -1 : 1;
    return (/^dashboard/i.test(b.name) ? 1 : 0) - (/^dashboard/i.test(a.name) ? 1 : 0);
  });
  var taken = {}, entries = [], used = [], replaceKeys = [], unknown = [];
  parsed.forEach(function (p) {
    var keys = Object.keys(p.keys).filter(function (k) {
      if (taken[k]) return false;
      if (skipKnownWide && p.kind === 'wide') {
        var mb = k.split('|');
        if (existing.brands[mb[1]] && existing.brands[mb[1]][mb[0]]) return false;
      }
      return true;
    });
    if (!keys.length) { skipped.push(p.name + ' (already imported)'); return; }
    keys.forEach(function (k) { taken[k] = true; replaceKeys.push(k); });
    p.entries.forEach(function (e) { if (taken[e[0] + '|' + e[1]] && keys.indexOf(e[0] + '|' + e[1]) >= 0) entries.push(e); });
    used.push(p.name + ' → ' + keys.map(function (k) { return k.replace('|', ' ') + ' (' + p.countByKey[k] + ' countries)'; }).join(', '));
    fcRegisterConfig_(ss, cfg, p);
    Object.keys(p.unknown || {}).forEach(function (id) { if (unknown.indexOf(id) < 0) unknown.push(id); });
  });
  if (entries.length) fcWriteEntries_(ss, entries, replaceKeys);
  var latest = replaceKeys.slice().sort().pop() || '';
  var report = (used.length ? 'Imported:\n• ' + used.join('\n• ') : 'Nothing imported.') +
    (skipped.length ? '\n\nSkipped (not a 4CAST source or already there):\n• ' + skipped.slice(0, 25).join('\n• ') : '') +
    (unknown.length ? '\n\nUnknown countrySelected ids (shown as C<id>): ' + unknown.join(', ') +
      ' — add them in 4C Config (Country ID → Country code) and import again.' : '') +
    (cfg._newMetrics && cfg._newMetrics.length ? '\n\nNEW metrics added to 4C Config with weight 0 (set their weight): ' + cfg._newMetrics.join(', ') : '');
  return { report: report, latestMonth: latest.split('|')[0], latestBrand: latest.split('|')[1] };
}

/** Raw crawl export (one row per GeoSuite analytics page). */
function fcParseRaw_(sh, cfg) {
  var v = sh.getDataRange().getValues();
  if (v.length < 2) return null;
  var hdr = v[0].map(function (h) { return String(h).replace(/\s+/g, ' ').trim(); });
  var iAddr = hdr.findIndex(function (h) { return /^address$/i.test(h); });
  if (iAddr < 0) iAddr = hdr.findIndex(function (h) { return /address$/i.test(h); });
  if (iAddr < 0) return null;
  var iCtry = hdr.findIndex(function (h) { return /^country( code)?$/i.test(h); });
  var iCC = hdr.findIndex(function (h) { return /^cc( 1)?$/i.test(h); });
  var rows = [];
  for (var r = 1; r < v.length; r++) {
    var u = String(v[r][iAddr]), m = u.match(/\/analytics\/([a-z0-9-]+)\?/i);
    if (!m) continue;
    if (/[?&]countrySelected=[^&#]*(,|%2C)/i.test(u)) continue; // multi-country aggregates (e.g. "Top 10")
    var q = function (k) { var mm = u.match(new RegExp('[?&]' + k + '=([^&#]+)')); return mm ? decodeURIComponent(mm[1]) : ''; };
    rows.push({ r: r, u: u.replace(/[?&]_rsc=[^&#]*/, ''), page: m[1].toLowerCase(), cid: q('countrySelected'), bid: fcScopeFromUrl_(u),
      month: fcMonthKey_(q('monthSelected') || q('startDateSelected') || q('dateSelected')) });
  }
  if (!rows.length) return null;
  var isCode = function (x) { return /^[A-Z]{2,3}$/.test(x) && x !== 'NA'; };
  // learn countrySelected id -> code from the rows that have both
  var learned = {};
  rows.forEach(function (o) {
    var code = iCtry >= 0 ? String(v[o.r][iCtry]).trim().toUpperCase() : '';
    if (!isCode(code) && iCC >= 0) code = String(v[o.r][iCC]).trim().toUpperCase();
    if (isCode(code) && o.cid && !learned[o.cid]) learned[o.cid] = code;
  });
  rows.forEach(function (o) {
    var code = iCtry >= 0 ? String(v[o.r][iCtry]).trim().toUpperCase() : '';
    if (!isCode(code) && iCC >= 0) code = String(v[o.r][iCC]).trim().toUpperCase();
    if (!isCode(code)) code = learned[o.cid] || cfg.ctryById[o.cid] || (o.cid ? 'C' + o.cid : '');
    o.code = cfg.ctryAlias[code] || code;
  });
  // score columns: header ends with " 1", only numbers (or N/A) on the analytics rows
  var cols = [], scoreMax = 0;
  hdr.forEach(function (h, i) {
    if (i === iAddr || i === iCtry || i === iCC || !/ 1$/.test(h)) return;
    var num = 0, bad = 0, max = 0;
    rows.forEach(function (o) {
      var x = v[o.r][i];
      if (x === '' || x === null) return;
      if (typeof x === 'number') { num++; if (x > max) max = x; }
      else if (!/^(n\/?a|-|—|#n\/a)$/i.test(String(x).trim())) bad++;
    });
    if (!num || bad) return;
    var name = h.replace(/ 1$/, '').replace(/\s+/g, ' ').trim();
    var isUrls = /number of urls/i.test(name);
    if (!isUrls && max > 100.0001) return;
    if (!isUrls) scoreMax = Math.max(scoreMax, max);
    cols.push({ i: i, name: name, isUrls: isUrls });
  });
  if (!cols.length) return null;
  var scale = scoreMax <= 1.0001 ? 100 : 1;
  var fallbackMonth = fcMonthFromText_(sh.getName());
  var brandName = function (bid) { return fcScopeName_(cfg, bid); };
  var out = { kind: 'raw', name: sh.getName(), entries: [], keys: {}, countByKey: {}, newBrands: {}, newCountries: {}, metricBlocks: {}, unknown: {} };
  var seen = {}, blocksAcc = {}, stamp = new Date();
  rows.forEach(function (o) {
    var month = o.month || fallbackMonth;
    if (!month || !o.code) return;
    var brand = brandName(o.bid);
    if (o.bid && !cfg.brands[o.bid]) out.newBrands[o.bid] = brand;
    if (o.cid && !cfg.ctryById[o.cid] && /^[A-Z]{2,3}$/.test(o.code)) out.newCountries[o.cid] = o.code;
    if (o.cid && o.code === 'C' + o.cid) out.unknown[o.cid] = 1;
    var block = fcBlockForPage_(o.page);
    var lk = month + '|' + brand + '|' + o.code + '|LINK|' + o.page;
    if (!seen[lk]) { seen[lk] = true; out.entries.push([month, brand, o.code, 'LINK', o.page, '', o.u, out.name, stamp]); }
    cols.forEach(function (c) {
      var x = v[o.r][c.i];
      if (typeof x !== 'number') return;
      var type, key, blk = '';
      if (c.isUrls) { type = 'URLS'; key = 'Number of URLs'; }
      else if (/score$/i.test(c.name) && !cfg.alias[fcNorm_(c.name)]) {
        type = 'BLOCK'; key = fcCanonBlock_(c.name); x = x * scale;
      } else {
        type = 'METRIC'; key = cfg.alias[fcNorm_(c.name)] || c.name; x = x * scale;
        blk = (cfg.metrics[key] && cfg.metrics[key].block) || out.metricBlocks[key] || (o.page !== '4cast' ? block : 'Other');
        out.metricBlocks[key] = blk;
      }
      var id = month + '|' + brand + '|' + o.code + '|' + type + '|' + key;
      if (seen[id]) return;
      seen[id] = true;
      x = Math.round(x * 10000) / 10000;
      out.entries.push([month, brand, o.code, type, key, blk, x, out.name, stamp]);
      var mb = month + '|' + brand;
      out.keys[mb] = true;
      if (type === 'BLOCK') {
        var bk = mb + '|' + o.code;
        (blocksAcc[bk] = blocksAcc[bk] || []).push(x);
      }
    });
  });
  // official Overall = mean of the block scores
  Object.keys(blocksAcc).forEach(function (bk) {
    var p = bk.split('|'), a = blocksAcc[bk];
    var mean = a.reduce(function (s, x) { return s + x; }, 0) / a.length;
    out.entries.push([p[0], p[1], p[2], 'OVERALL', 'Overall', '', Math.round(mean * 10000) / 10000, out.name, stamp]);
  });
  fcCountCountries_(out);
  return out;
}

/** Monthly "wide" tab (rows = metrics, columns = countries), e.g. old Action Plan / Dashboard tabs. */
function fcParseWide_(sh, cfg) {
  var rng = sh.getDataRange(), v = rng.getValues(), f = rng.getFormulas();
  var hr = -1, mc = -1;
  for (var r = 0; r < Math.min(10, v.length) && hr < 0; r++) {
    for (var c = 0; c < Math.min(10, v[r].length); c++) if (/^metric$/i.test(String(v[r][c]).trim())) { hr = r; mc = c; break; }
  }
  if (hr < 0) return null;
  var bc = v[hr].findIndex(function (x) { return /^block$/i.test(String(x).trim()); });
  var cc = [];
  for (var c2 = mc + 1; c2 < v[hr].length; c2++) {
    var h = String(v[hr][c2]).trim().toUpperCase();
    if (/^[A-Z]{2,3}$/.test(h)) cc.push({ c: c2, code: cfg.ctryAlias[h] || h });
  }
  if (!cc.length) return null;
  var month = '', bid = '';
  for (var r2 = hr + 1; r2 < Math.min(v.length, hr + 40) && !month; r2++) {
    for (var k = 0; k < cc.length; k++) {
      var fx = f[r2][cc[k].c], mm = fx && fx.match(/monthSelected=(\d{4}-\d{2})/);
      if (mm) { month = mm[1]; bid = fcScopeFromUrl_(fx); break; }
    }
  }
  month = month || fcMonthFromText_(sh.getName()) || fcMonthFromText_(v[0][0]);
  if (!month) return null;
  var brand = fcScopeName_(cfg, bid);
  var lines = [], blank = 0, scoreMax = 0;
  for (var r3 = hr + 1; r3 < Math.min(v.length, hr + 80); r3++) {
    var label = String(v[r3][mc]).replace(/\s+/g, ' ').trim();
    if (!label) { if (++blank >= 2) break; continue; }
    blank = 0;
    if (/calculated|weighted|covered|delta|gap|baseline|simulation/i.test(label)) continue;
    var type = /^number of urls/i.test(label) ? 'URLS' : /^overall/i.test(label) ? 'OVERALL' : /score$/i.test(label) && !cfg.alias[fcNorm_(label)] ? 'BLOCK' : 'METRIC';
    var vals = cc.map(function (o) { var x = v[r3][o.c]; return typeof x === 'number' ? x : (x !== '' && !isNaN(Number(x)) ? Number(x) : null); });
    if (vals.every(function (x) { return x === null; })) continue;
    if (type === 'METRIC') vals.forEach(function (x) { if (x !== null) scoreMax = Math.max(scoreMax, x); });
    lines.push({ r: r3, label: label, type: type, block: bc >= 0 ? String(v[r3][bc]).trim() : '', vals: vals });
  }
  if (!lines.some(function (l) { return l.type === 'METRIC'; })) return null;
  var scale = scoreMax <= 1.0001 ? 100 : 1, stamp = new Date();
  var out = { kind: 'wide', name: sh.getName(), entries: [], keys: {}, countByKey: {}, newBrands: {}, newCountries: {}, metricBlocks: {}, _lk: {} };
  if (bid && !cfg.brands[bid]) out.newBrands[bid] = brand;
  lines.forEach(function (l) {
    var key = l.type === 'URLS' ? 'Number of URLs' : l.type === 'OVERALL' ? 'Overall' : l.type === 'BLOCK' ? fcCanonBlock_(l.label) : (cfg.alias[fcNorm_(l.label)] || l.label);
    var blk = '';
    if (l.type === 'METRIC') { blk = (cfg.metrics[key] && cfg.metrics[key].block) || l.block || 'Other'; out.metricBlocks[key] = blk; }
    l.vals.forEach(function (x, j) {
      var fx = f[l.r] ? f[l.r][cc[j].c] : '', um = fx && fx.match(/HYPERLINK\(\s*"([^"]+)"/i);
      if (um) {
        var pg = (um[1].match(/\/analytics\/([a-z0-9-]+)\?/i) || [])[1];
        var lk = cc[j].code + '|' + pg;
        if (pg && !out._lk[lk]) { out._lk[lk] = 1; out.entries.push([month, brand, cc[j].code, 'LINK', pg.toLowerCase(), '', um[1], out.name, stamp]); }
      }
      if (x === null) return;
      if (l.type === 'METRIC') x = x * scale;
      out.entries.push([month, brand, cc[j].code, l.type, key, blk, Math.round(x * 10000) / 10000, out.name, stamp]);
    });
  });
  out.keys[month + '|' + brand] = true;
  fcCountCountries_(out);
  return out;
}

function fcCountCountries_(out) {
  var s = {};
  out.entries.forEach(function (e) { var k = e[0] + '|' + e[1]; (s[k] = s[k] || {})[e[2]] = 1; });
  Object.keys(s).forEach(function (k) { out.countByKey[k] = Object.keys(s[k]).length; });
}

function fcBlockForPage_(page) {
  for (var i = 0; i < FC.BLOCK_ORDER.length; i++) if (FC.BLOCK_ORDER[i].toLowerCase().indexOf(page) === 0) return FC.BLOCK_ORDER[i];
  return page.charAt(0).toUpperCase() + page.slice(1) + ' Score';
}

function fcCanonBlock_(name) {
  var n = fcNorm_(name);
  for (var i = 0; i < FC.BLOCK_ORDER.length; i++) if (fcNorm_(FC.BLOCK_ORDER[i]) === n) return FC.BLOCK_ORDER[i];
  return String(name).replace(/\s+/g, ' ').trim();
}

/** Adds the brands, country ids and metrics met for the first time to 4C Config. */
function fcRegisterConfig_(ss, cfg, p) {
  var sh = ss.getSheetByName(FC.SH.config);
  Object.keys(p.newBrands).forEach(function (id) {
    if (cfg.brands[id]) return;
    cfg.lastBrandRow++;
    sh.getRange(cfg.lastBrandRow, 7, 1, 2).setValues([[id, p.newBrands[id]]]);
    cfg.brands[id] = p.newBrands[id];
  });
  Object.keys(p.newCountries).forEach(function (id) {
    if (cfg.ctryById[id]) return;
    cfg.lastCtryRow++;
    sh.getRange(cfg.lastCtryRow, 10, 1, 2).setValues([[id, p.newCountries[id]]]);
    cfg.ctryById[id] = p.newCountries[id];
  });
  cfg._newMetrics = cfg._newMetrics || [];
  Object.keys(p.metricBlocks).forEach(function (m) {
    if (cfg.metrics[m]) return;
    cfg.lastMetricRow++;
    sh.getRange(cfg.lastMetricRow, 1, 1, 5).setValues([[m, p.metricBlocks[m], 0, '', 'NEW in ' + p.name + ' — set a weight']]);
    sh.getRange(cfg.lastMetricRow, 1, 1, 5).setBackground('#fff4d6');
    cfg.metrics[m] = { name: m, block: p.metricBlocks[m], weight: 0, row: cfg.lastMetricRow };
    cfg.alias[fcNorm_(m)] = m;
    cfg._newMetrics.push(m);
  });
}

/** Replaces every (month|brand) of replaceKeys in 4C Data by the new entries. */
function fcWriteEntries_(ss, entries, replaceKeys) {
  var sh = ss.getSheetByName(FC.SH.data), n = FC.DATA_HDR.length;
  var drop = {};
  replaceKeys.forEach(function (k) { drop[k] = true; });
  var last = sh.getLastRow();
  var old = last > 1 ? sh.getRange(2, 1, last - 1, n).getValues() : [];
  old = old.filter(function (r) { return !drop[fcMonthKey_(r[0]) + '|' + String(r[1]).trim()]; })
    .map(function (r) { r[0] = fcMonthKey_(r[0]); return r; });
  var tOrder = { OVERALL: 0, URLS: 1, BLOCK: 2, METRIC: 3, LINK: 4 };
  var all = old.concat(entries).sort(function (a, b) {
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] < b[2] ? -1 : a[2] > b[2] ? 1 :
      (tOrder[a[3]] - tOrder[b[3]]) || (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : 0);
  });
  if (last > 1) sh.getRange(2, 1, last - 1, n).clearContent();
  if (!all.length) return;
  if (sh.getMaxRows() < all.length + 1) sh.insertRowsAfter(sh.getMaxRows(), all.length + 1 - sh.getMaxRows());
  sh.getRange(2, 1, all.length, 1).setNumberFormat('@');
  sh.getRange(2, 8, all.length, 1).setNumberFormat('@');
  sh.getRange(2, 1, all.length, n).setValues(all);
}

/* ============================== SCORE ENGINE ============================== */

function fcMeta_(cfg, db, m) {
  return cfg.metrics[m] || { name: m, block: db.metricBlock[m] || 'Other', weight: 0 };
}

/** Model score of one country from a {metric: value} map: mean of weighted block means. */
function fcModel_(cfg, db, vals) {
  var acc = {};
  Object.keys(vals).forEach(function (m) {
    var x = vals[m], meta = fcMeta_(cfg, db, m);
    if (typeof x !== 'number' || !(meta.weight > 0)) return;
    var a = acc[meta.block] || (acc[meta.block] = { s: 0, w: 0 });
    a.s += meta.weight * x; a.w += meta.weight;
  });
  var out = { blocks: {}, overall: null }, s = 0, n = 0;
  Object.keys(acc).forEach(function (b) { out.blocks[b] = acc[b].s / acc[b].w; s += out.blocks[b]; n++; });
  if (n) out.overall = s / n;
  return out;
}

/** Projected official scores of a country for simulated values (anchored on the official scores). */
function fcProject_(cfg, db, c, vals) {
  var base = c._model || (c._model = fcModel_(cfg, db, c.metrics));
  var sim = vals === c.metrics ? base : fcModel_(cfg, db, vals);
  var res = { blocks: {}, blocksBefore: {}, overall: null, before: null };
  var blocks = {};
  Object.keys(c.blocks).concat(Object.keys(base.blocks)).forEach(function (b) { blocks[b] = 1; });
  Object.keys(blocks).forEach(function (b) {
    var off = c.blocks[b], bb = base.blocks[b], sb = sim.blocks[b];
    var before = typeof off === 'number' ? off : (bb === undefined ? null : bb);
    var after = before;
    if (before !== null && bb !== undefined && sb !== undefined) after = Math.min(100, Math.max(0, before + sb - bb));
    res.blocksBefore[b] = before; res.blocks[b] = after;
  });
  res.before = typeof c.overall === 'number' ? c.overall : base.overall;
  res.overall = res.before;
  if (res.before !== null && base.overall !== null && sim.overall !== null) res.overall = Math.min(100, Math.max(0, res.before + sim.overall - base.overall));
  return res;
}

function fcAgg_(cfg, items) {
  var s = 0, w = 0;
  items.forEach(function (it) {
    if (typeof it.v !== 'number' || isNaN(it.v)) return;
    var wt = cfg.agg === 'URLS' ? (it.u > 0 ? it.u : 0) : 1;
    s += wt * it.v; w += wt;
  });
  if (!w) { // no URL counts at all: plain mean
    var a = items.filter(function (it) { return typeof it.v === 'number' && !isNaN(it.v); });
    return a.length ? a.reduce(function (t, it) { return t + it.v; }, 0) / a.length : null;
  }
  return s / w;
}

function fcPercentile_(arr, p) {
  var a = arr.filter(function (x) { return typeof x === 'number'; }).sort(function (x, y) { return x - y; });
  if (!a.length) return null;
  var k = (a.length - 1) * Math.min(100, Math.max(0, p)) / 100, lo = Math.floor(k), hi = Math.ceil(k);
  return a[lo] + (a[hi] - a[lo]) * (k - lo);
}

/** Brand score (and per-country projections) for a simulated state. */
function fcBrandScore_(cfg, db, cur, codes, state) {
  var items = [];
  codes.forEach(function (code) {
    var c = cur[code], p = fcProject_(cfg, db, c, state ? state[code] : c.metrics);
    items.push({ v: p.overall, u: c.urls });
  });
  return fcAgg_(cfg, items);
}

function fcReadScenarios_(ss) {
  var sh = ss.getSheetByName(FC.SH.scen);
  if (!sh || sh.getLastRow() < FC.SCEN_FIRST_ROW) return [];
  var v = sh.getRange(FC.SCEN_FIRST_ROW, 1, sh.getLastRow() - FC.SCEN_FIRST_ROW + 1, 12).getValues();
  return v.map(function (r, i) {
    return { row: FC.SCEN_FIRST_ROW + i, active: r[0] === true, scen: String(r[1]).trim(), release: String(r[2]).trim(),
      label: String(r[3]).trim(), brand: String(r[4]).trim(), metric: String(r[5]).trim(), countries: String(r[6]).trim(),
      exclude: String(r[7]).trim(), ge: r[8], lt: r[9], type: String(r[10]).trim().toUpperCase(), value: r[11],
      scens: String(r[1]).split(/[,;|]/).map(function (x) { return x.trim(); }).filter(String) };
  });
}

/** Plain-language explanation of what a scenario line did (shown in the Status column). */
function fcWhy_(nChanged, w, ge, lt, target, nMetrics) {
  var f = function (x) { return (Math.round(x * 10) / 10).toString(); };
  var parts = [];
  var range = (ge !== null && !isNaN(ge) ? '≥ ' + f(ge) : '') + (ge !== null && !isNaN(ge) && lt !== null && !isNaN(lt) ? ' and ' : '') + (lt !== null && !isNaN(lt) ? '< ' + f(lt) : '');
  if (w.below) parts.push(w.below + ' below the "Only if" range (' + range + ')');
  if (w.above) parts.push(w.above + ' above the "Only if" range (' + range + ')');
  if (w.done) parts.push(w.done + ' already at or above ' + (target !== null && target !== undefined ? f(target) : 'the target'));
  if (w.noData) parts.push(w.noData + ' without data (metric missing in the export)');
  var head = nChanged ? '✔ ' + nChanged + ' site' + (nChanged > 1 ? 's' : '') + ' raised' : '✖ no site changed';
  var tail = parts.length ? ' — of ' + w.scope + ' sites in scope' + (nMetrics > 1 ? ' × ' + nMetrics + ' metrics' : '') + ': ' + parts.join(', ') : '';
  if (!nChanged && w.lo !== null && (w.below || w.above)) tail += ' (scores in scope: ' + f(w.lo) + ' → ' + f(w.hi) + ')';
  if (!nChanged && (w.below || w.above)) tail += ' → the "Only if" bounds (columns I/J) exclude every site: clear them or widen them';
  if (!w.scope) tail = ' — no country in scope (check Countries / Exclude)';
  return head + tail;
}

function fcCodesFrom_(cfg, txt) {
  return String(txt || '').toUpperCase().split(/[^A-Z0-9]+/).filter(String).map(function (t) { return cfg.ctryAlias[t] || t; });
}

/**
 * Applies the selected scenario lines in order.
 * Returns the simulated state, the per-step results and the per-cell changes.
 */
function fcSimulate_(cfg, db, cur, codes, metricsAll, blocksOf, scenarios, brand, scenName) {
  var state = {};
  codes.forEach(function (code) { state[code] = Object.assign({}, cur[code].metrics); });
  var steps = [], changes = {}, before = fcBrandScore_(cfg, db, cur, codes, null), score = before;
  var statusByRow = {};
  scenarios.forEach(function (s) {
    var st = { row: s.row, s: s, status: '', changed: [], gain: null, after: null };
    statusByRow[s.row] = st;
    if (!s.metric && !s.label) return;
    if (!s.active) { st.status = 'inactive'; return; }
    if (scenName === FC.NO_SCEN) { st.status = 'not in selected scenario'; return; }
    if (scenName !== FC.ALL_ACTIVE && s.scens.indexOf(scenName) < 0) { st.status = 'not in selected scenario'; return; }
    if (s.brand && s.brand.toUpperCase() !== brand.toUpperCase()) { st.status = 'other brand'; return; }
    var metrics = metricsAll.indexOf(s.metric) >= 0 ? [s.metric] : (blocksOf[s.metric] || []);
    if (!metrics.length) {
      var a = cfg.alias[fcNorm_(s.metric)];
      if (a && metricsAll.indexOf(a) >= 0) metrics = [a];
    }
    if (!metrics.length) { st.status = 'metric not in this month'; return; }
    if (FC.TYPES.indexOf(s.type) < 0) { st.status = 'unknown type'; return; }
    var val = s.value, refCode = '';
    if (s.type === 'MATCH COUNTRY') {
      refCode = fcCodesFrom_(cfg, val)[0] || '';
      if (!cur[refCode]) { st.status = 'reference country ' + (refCode || '?') + ' not in this month'; return; }
    } else if (s.type === 'PERCENTILE') {
      val = val === '' ? 50 : Number(val);
    } else if (typeof val !== 'number') {
      if (val === '' || isNaN(Number(val))) { st.status = 'value missing'; return; }
      val = Number(val);
    }
    // scope
    var toks = fcCodesFrom_(cfg, s.countries), scope;
    var tm = String(s.countries).toUpperCase().match(/(BOTTOM|TOP)\s*(\d+)/);
    if (tm) {
      var n = Number(tm[2]), m0 = metrics[0];
      var ranked = codes.filter(function (cd) { return typeof state[cd][m0] === 'number'; })
        .sort(function (x, y) { return state[x][m0] - state[y][m0]; });
      scope = tm[1] === 'BOTTOM' ? ranked.slice(0, n) : ranked.slice(-n);
    } else if (!toks.length || toks.indexOf('ALL') >= 0) scope = codes.slice();
    else scope = toks.filter(function (cd) { return cur[cd]; });
    var ex = fcCodesFrom_(cfg, s.exclude);
    scope = scope.filter(function (cd) { return ex.indexOf(cd) < 0; });
    var ge = s.ge === '' || s.ge === null ? null : Number(s.ge), lt = s.lt === '' || s.lt === null ? null : Number(s.lt);
    var changedCodes = {}, why = { scope: scope.length, noData: 0, below: 0, above: 0, done: 0, lo: null, hi: null }, tgtSeen = null;
    metrics.forEach(function (m) {
      var target = null;
      if (s.type === 'MATCH COUNTRY') target = cur[refCode].metrics[m];
      if (s.type === 'PERCENTILE') target = fcPercentile_(codes.map(function (cd) { return cur[cd].metrics[m]; }), val);
      if ((s.type === 'MATCH COUNTRY' || s.type === 'PERCENTILE') && typeof target !== 'number') return;
      tgtSeen = target !== null ? target : (s.type === 'FLOOR' || s.type === 'SET' ? val : null);
      scope.forEach(function (cd) {
        var b = state[cd][m];
        if (typeof b !== 'number') { why.noData++; return; }
        if (why.lo === null || b < why.lo) why.lo = b;
        if (why.hi === null || b > why.hi) why.hi = b;
        if (ge !== null && !isNaN(ge) && b < ge) { why.below++; return; }
        if (lt !== null && !isNaN(lt) && !(b < lt)) { why.above++; return; }
        var nv;
        switch (s.type) {
          case 'FLOOR': nv = Math.max(b, val); break;
          case 'ADD': nv = b + val; break;
          case 'GAP %': nv = b + val / 100 * (100 - b); break;
          case 'SET': nv = val; break;
          default: nv = Math.max(b, target);
        }
        nv = Math.min(100, Math.max(0, nv));
        if (Math.abs(nv - b) < 0.005) { why.done++; return; }
        state[cd][m] = nv;
        changedCodes[cd] = true;
        var key = cd + '|' + m;
        (changes[key] = changes[key] || []).push({ b: b, a: nv, step: steps.length + 1, label: s.label || s.metric });
      });
    });
    st.changed = Object.keys(changedCodes);
    var after = fcBrandScore_(cfg, db, cur, codes, state);
    st.gain = after - score; st.after = after; score = after;
    st.status = fcWhy_(st.changed.length, why, ge, lt, tgtSeen, metrics.length);
    st.idx = steps.length + 1;
    steps.push(st);
  });
  return { state: state, steps: steps, changes: changes, before: before, after: score, statusByRow: statusByRow };
}

/** Per-block constrained least squares (w ≥ 0, Σw = block total) against the official block scores. */
function fcFitWeights_(cfg, cur) {
  var codes = Object.keys(cur), byBlock = {};
  cfg.order.forEach(function (m) { var b = cfg.metrics[m].block; (byBlock[b] = byBlock[b] || []).push(m); });
  var nBlocks = Object.keys(byBlock).length || 4, total = 100 / nBlocks, weights = {}, report = [];
  Object.keys(byBlock).forEach(function (b) {
    var ms = byBlock[b].filter(function (m) { return codes.some(function (cd) { return typeof cur[cd].metrics[m] === 'number'; }); });
    var X = [], y = [];
    codes.forEach(function (cd) {
      var c = cur[cd];
      if (typeof c.blocks[b] !== 'number') return;
      if (!ms.every(function (m) { return typeof c.metrics[m] === 'number'; })) return;
      X.push(ms.map(function (m) { return c.metrics[m]; })); y.push(c.blocks[b]);
    });
    var p = ms.length, n = X.length;
    if (!p || n < p + 2) { report.push({ block: b, ok: false, n: n }); return; }
    var w = ms.map(function () { return 1 / p; });
    var L = 0; X.forEach(function (row) { L += row.reduce(function (s, x) { return s + x * x; }, 0); });
    var step = 1 / (L || 1);
    for (var it = 0; it < 20000; it++) {
      var g = ms.map(function () { return 0; });
      for (var i = 0; i < n; i++) {
        var e = -y[i];
        for (var j = 0; j < p; j++) e += X[i][j] * w[j];
        for (var j2 = 0; j2 < p; j2++) g[j2] += e * X[i][j2];
      }
      w = fcProjSimplex_(w.map(function (wj, j) { return wj - step * g[j]; }));
    }
    var mean = y.reduce(function (s, x) { return s + x; }, 0) / n, ssr = 0, sst = 0;
    for (var i2 = 0; i2 < n; i2++) {
      var pr = 0;
      for (var j3 = 0; j3 < p; j3++) pr += X[i2][j3] * w[j3];
      ssr += (y[i2] - pr) * (y[i2] - pr); sst += (y[i2] - mean) * (y[i2] - mean);
    }
    ms.forEach(function (m, j) { weights[m] = w[j] * total; });
    report.push({ block: b, ok: true, n: n, r2: sst ? 1 - ssr / sst : 1 });
  });
  return { weights: weights, blocks: report };
}

function fcProjSimplex_(v) {
  var u = v.slice().sort(function (a, b) { return b - a; }), css = 0, rho = 0, theta = 0;
  for (var i = 0; i < u.length; i++) { css += u[i]; var t = (css - 1) / (i + 1); if (u[i] - t > 0) { rho = i; theta = t; } }
  return v.map(function (x) { return Math.max(0, x - theta); });
}

/* =============================== DASHBOARD ================================ */

function fcReadControls_(dash) {
  var out = {};
  if (!dash) return out;
  var row = dash.getRange(3, 1, 1, 12).getValues()[0];
  Object.keys(FC.CTL).forEach(function (k) {
    var x = row[FC.CTL[k][1] - 1];
    out[k] = (k === 'month' || k === 'cmp') && x !== FC.NO_CMP ? fcMonthKey_(x) || String(x).trim() : String(x).trim();
  });
  return out;
}

function Canvas_() { this.g = []; this.w = 1; this.st = {}; this.cf = []; this.merges = []; this.notes = null; this.text = []; }
Canvas_.prototype.put = function (r, c, v) {
  while (this.g.length < r) this.g.push([]);
  this.g[r - 1][c - 1] = v;
  if (c > this.w) this.w = c;
};
Canvas_.prototype.row = function (r, c, arr) { for (var k = 0; k < arr.length; k++) this.put(r, c + k, arr[k]); };
Canvas_.prototype.style = function (key, r, c, nr, nc) {
  if (!nr || !nc) return;
  (this.st[key] = this.st[key] || []).push(fcA1_(r, c, nr, nc));
};

function fcCol_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function fcA1_(r, c, nr, nc) { nr = nr || 1; nc = nc || 1; return fcCol_(c) + r + (nr > 1 || nc > 1 ? ':' + fcCol_(c + nc - 1) + (r + nr - 1) : ''); }
function fcR1_(x) { return typeof x === 'number' && !isNaN(x) ? (Math.round(x * 10) / 10).toFixed(1) : ''; }
function fcR2_(x) { return typeof x === 'number' && !isNaN(x) ? Math.round(x * 100) / 100 : ''; }
function fcD_(a, b) { return typeof a === 'number' && typeof b === 'number' ? fcR2_(a - b) : ''; }

var FC_STYLES = {
  title: { size: 16, bold: true, fc: '#1f3a5f' },
  subtitle: { fc: FC.COL.muted, italic: true },
  ctlLabel: { bold: true, align: 'right', fc: FC.COL.muted },
  ctl: { bg: '#fffbe6', bold: true, border: true },
  tileLabel: { bg: FC.COL.tile, fc: FC.COL.muted, align: 'center', wrap: true, size: 9 },
  tileValue: { bg: FC.COL.tile, bold: true, size: 18, align: 'center' },
  tileSub: { bg: FC.COL.tile, fc: FC.COL.muted, align: 'center', size: 9 },
  section: { bg: FC.COL.head, fc: FC.COL.headFc, bold: true, size: 11 },
  th: { bg: FC.COL.sub, bold: true, align: 'center', wrap: true, valign: 'middle' },
  brandRow: { bg: FC.COL.brand, bold: true },
  focusRow: { bold: true, border: true },
  label: { bold: true },
  muted: { fc: FC.COL.muted },
  changed: { bold: true, fc: FC.COL.changed, border: true },
  num: { nf: '0.0', align: 'center' },
  int: { nf: '#,##0', align: 'center' },
  delta: { nf: '+0.0;-0.0;0.0', align: 'center' },
  pct: { nf: '0%', align: 'center' },
  center: { align: 'center' }
};

function fcRender_(ss, opts) {
  opts = opts || {};
  var dash = fcSetup_(ss);
  var cfg = fcReadConfig_(ss), db = fcReadData_(ss);
  var brands = Object.keys(db.brands).sort();
  var cv = new Canvas_();
  cv.put(1, 1, '4CAST DASHBOARD'); cv.style('title', 1, 1, 1, 1);
  if (!brands.length) {
    cv.put(2, 1, 'No data yet: paste a raw 4CAST export in a tab, open it and use menu 4CAST › Import active sheet (or Import all detected source sheets).');
    fcFlush_(dash, cv, null);
    return;
  }
  var ctl = fcReadControls_(dash);
  var brand = opts.brand && db.brands[opts.brand] ? opts.brand : (db.brands[ctl.brand] ? ctl.brand : (db.brands[cfg.defaultBrand] ? cfg.defaultBrand : brands[0]));
  var months = Object.keys(db.brands[brand]).sort();
  var month = opts.month && db.brands[brand][opts.month] ? opts.month : (db.brands[brand][ctl.month] ? ctl.month : months[months.length - 1]);
  var prev = months.filter(function (m) { return m < month; });
  var cmp = ctl.cmp;
  if (opts.resetCompare || !(cmp === FC.NO_CMP || (db.brands[brand][cmp] && cmp !== month))) cmp = prev.length ? prev[prev.length - 1] : FC.NO_CMP;
  var scenarios = fcReadScenarios_(ss);
  var scenNames = [];
  scenarios.forEach(function (s) { s.scens.forEach(function (n) { if (scenNames.indexOf(n) < 0) scenNames.push(n); }); });
  var scen = ctl.scen === FC.NO_SCEN || ctl.scen === FC.ALL_ACTIVE || scenNames.indexOf(ctl.scen) >= 0 ? ctl.scen : FC.ALL_ACTIVE;
  var mode = FC.MODES.indexOf(ctl.mode) >= 0 ? ctl.mode : 'BEFORE';

  var cur = db.brands[brand][month], old = cmp !== FC.NO_CMP ? db.brands[brand][cmp] : null;
  // countries, ranked by official score
  var codes = Object.keys(cur);
  codes.forEach(function (cd) { cur[cd]._proj0 = fcProject_(cfg, db, cur[cd], cur[cd].metrics); });
  codes.sort(function (a, b) { return (cur[b]._proj0.before || 0) - (cur[a]._proj0.before || 0); });
  var focus = ctl.focus && cur[ctl.focus] ? ctl.focus : FC.ALL;
  // metrics of the month, by weight
  var mset = {};
  codes.forEach(function (cd) { Object.keys(cur[cd].metrics).forEach(function (m) { mset[m] = 1; }); });
  var metrics = Object.keys(mset).sort(function (a, b) {
    return (fcMeta_(cfg, db, b).weight - fcMeta_(cfg, db, a).weight) || (a < b ? -1 : 1);
  });
  var blocksOf = {}, blockList = [];
  metrics.forEach(function (m) { var b = fcMeta_(cfg, db, m).block; (blocksOf[b] = blocksOf[b] || []).push(m); });
  FC.BLOCK_ORDER.forEach(function (b) { if (blocksOf[b] || codes.some(function (cd) { return typeof cur[cd].blocks[b] === 'number'; })) blockList.push(b); });
  Object.keys(blocksOf).forEach(function (b) { if (blockList.indexOf(b) < 0) blockList.push(b); });

  // ---- simulation
  var sim = fcSimulate_(cfg, db, cur, codes, metrics, blocksOf, scenarios, brand, scen);
  // every scenario that has active lines for this brand is also simulated (comparison table + per-line results)
  var activeNames = [];
  scenarios.forEach(function (s) {
    if (s.active && (!s.brand || s.brand.toUpperCase() === brand.toUpperCase())) s.scens.forEach(function (n) { if (activeNames.indexOf(n) < 0) activeNames.push(n); });
  });
  var simsByName = {};
  activeNames.forEach(function (n) { simsByName[n] = n === scen ? sim : fcSimulate_(cfg, db, cur, codes, metrics, blocksOf, scenarios, brand, n); });
  var simAll = scen === FC.ALL_ACTIVE ? sim : fcSimulate_(cfg, db, cur, codes, metrics, blocksOf, scenarios, brand, FC.ALL_ACTIVE);
  var proj = {};
  codes.forEach(function (cd) { proj[cd] = fcProject_(cfg, db, cur[cd], sim.state[cd]); });
  var rankBefore = codes.slice(), rankAfter = codes.slice().sort(function (a, b) { return (proj[b].overall || 0) - (proj[a].overall || 0); });
  var brandItems = function (fn) { return codes.map(function (cd) { return { v: fn(cd), u: cur[cd].urls }; }); };
  var B = {
    before: fcAgg_(cfg, brandItems(function (cd) { return proj[cd].before; })),
    after: fcAgg_(cfg, brandItems(function (cd) { return proj[cd].overall; })),
    urls: codes.reduce(function (s, cd) { return s + (cur[cd].urls || 0); }, 0)
  };
  var oldCodes = old ? Object.keys(old) : [];
  if (old) oldCodes.forEach(function (cd) { old[cd]._p = fcProject_(cfg, db, old[cd], old[cd].metrics); });
  B.cmp = old ? fcAgg_(cfg, oldCodes.map(function (cd) { return { v: old[cd]._p.before, u: old[cd].urls }; })) : null;
  var mae = (function () {
    var e = [];
    codes.forEach(function (cd) { var c = cur[cd]; if (typeof c.overall === 'number' && c._model && c._model.overall !== null) e.push(Math.abs(c.overall - c._model.overall)); });
    return e.length ? e.reduce(function (s, x) { return s + x; }, 0) / e.length : null;
  })();

  // ---- header + controls
  cv.put(2, 1, 'Brand ' + brand + ' · ' + month + ' · ' + codes.length + ' countries · ' + metrics.length + ' metrics · scenario: ' + scen +
    ' · brand aggregation: ' + (cfg.agg === 'URLS' ? 'URL-weighted' : 'equal') + ' · refreshed ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm'));
  cv.style('subtitle', 2, 1, 1, 1);
  var ctlVals = { brand: brand, month: month, cmp: cmp, scen: scen, focus: focus, mode: mode };
  Object.keys(FC.CTL).forEach(function (k) {
    var p = FC.CTL[k];
    cv.put(p[0], p[1] - 1, FC.CTL_LABELS[k]); cv.style('ctlLabel', p[0], p[1] - 1, 1, 1);
    cv.put(p[0], p[1], ctlVals[k]); cv.style('ctl', p[0], p[1], 1, 1);
  });
  cv.text.push(fcA1_(3, FC.CTL.month[1]), fcA1_(3, FC.CTL.cmp[1]));

  // ---- KPI tiles
  var F = focus !== FC.ALL ? focus : null;
  var kBefore = F ? proj[F].before : B.before, kAfter = F ? proj[F].overall : B.after;
  var kCmp = F ? (old && old[F] ? old[F]._p.before : null) : B.cmp;
  var tiles = [
    [(F ? F : brand) + ' — 4CAST score', fcR2_(kBefore), month, 'num'],
    ['Projected after plan', fcR2_(kAfter), scen, 'num'],
    ['Plan gain (pts)', fcD_(kAfter, kBefore), sim.steps.filter(function (s) { return s.changed.length; }).length + ' actions applied', 'delta'],
    ['vs ' + (cmp === FC.NO_CMP ? 'previous month' : cmp), fcD_(kBefore, kCmp), cmp === FC.NO_CMP ? 'no comparison' : 'was ' + fcR1_(kCmp), 'delta'],
    F ? ['Rank (now → after)', (rankBefore.indexOf(F) + 1) + ' → ' + (rankAfter.indexOf(F) + 1), 'of ' + codes.length + ' countries', 'center']
      : ['Countries · URLs', codes.length, Math.round(B.urls).toLocaleString() + ' URLs', 'int'],
    ['Model accuracy', mae === null ? 'n/a' : '±' + mae.toFixed(1), 'mean gap model vs official', 'center']
  ];
  tiles.forEach(function (t, i) {
    var c = 2 + i * 2;
    cv.put(5, c, t[0]); cv.put(6, c, t[1]); cv.put(7, c, t[2]);
    cv.merges.push(fcA1_(5, c, 1, 2), fcA1_(6, c, 1, 2), fcA1_(7, c, 1, 2));
    cv.style('tileLabel', 5, c, 1, 2); cv.style('tileValue', 6, c, 1, 2); cv.style('tileSub', 7, c, 1, 2);
    cv.style(t[3], 6, c, 1, 1);
    if (t[3] === 'delta') cv.cf.push({ kind: 'delta', a1: fcA1_(6, c) });
  });

  var link = fcLinker_(cfg, brand, month, cur);
  var r = 9;
  // ---- SECTION 1: before / after by country
  cv.put(r, 1, 'BEFORE / AFTER BY COUNTRY — ' + month + (cmp !== FC.NO_CMP ? ' vs ' + cmp : '') + ' · scenario: ' + scen);
  cv.style('section', r, 1, 1, 9 + blockList.length * 2 + 1); r++;
  var h1 = ['Country', 'URLs', cmp === FC.NO_CMP ? 'Previous' : cmp, month, 'Δ month', 'After plan', 'Plan gain', 'Rank now', 'Rank after'];
  blockList.forEach(function (b) { var s = b.replace(/ Score$/, ''); h1.push(s + ' now', s + ' after'); });
  h1.push('Trend (all months)');
  cv.row(r, 1, h1); cv.style('th', r, 1, 1, h1.length);
  var hdrRow1 = r; r++;
  var first1 = r;
  var brandBlocks = function (key) {
    var o = {};
    blockList.forEach(function (b) { o[b] = fcAgg_(cfg, brandItems(function (cd) { return proj[cd][key][b]; })); });
    return o;
  };
  var bb0 = brandBlocks('blocksBefore'), bb1 = brandBlocks('blocks');
  var histBrand = months.filter(function (m) { return m <= month; }).map(function (m) {
    var mo = db.brands[brand][m];
    return fcAgg_(cfg, Object.keys(mo).map(function (cd) { return { v: fcProject_(cfg, db, mo[cd], mo[cd].metrics).before, u: mo[cd].urls }; }));
  });
  var rowB = ['★ ' + brand + ' (all sites)', B.urls, fcR2_(B.cmp), fcR2_(B.before), fcD_(B.before, B.cmp), fcR2_(B.after), fcD_(B.after, B.before), '', ''];
  blockList.forEach(function (b) { rowB.push(fcR2_(bb0[b]), fcR2_(bb1[b])); });
  rowB.push(fcSpark_(histBrand));
  cv.row(r, 1, rowB); cv.style('brandRow', r, 1, 1, rowB.length); r++;
  codes.forEach(function (cd) {
    var c = cur[cd], p = proj[cd], o = old && old[cd] ? old[cd]._p.before : null;
    var hist = months.filter(function (m) { return m <= month; }).map(function (m) {
      var x = db.brands[brand][m][cd]; return x ? fcProject_(cfg, db, x, x.metrics).before : null;
    });
    var line = [cd, c.urls === null ? '' : c.urls, fcR2_(o), fcLink_(link(cd, null), fcR2_(p.before)), fcD_(p.before, o), fcR2_(p.overall), fcD_(p.overall, p.before),
      rankBefore.indexOf(cd) + 1, rankAfter.indexOf(cd) + 1];
    blockList.forEach(function (b) { line.push(fcLink_(link(cd, b), fcR2_(p.blocksBefore[b])), fcR2_(p.blocks[b])); });
    line.push(fcSpark_(hist));
    cv.row(r, 1, line);
    if (cd === F) cv.style('focusRow', r, 1, 1, line.length);
    r++;
  });
  var n1 = r - first1;
  cv.style('label', first1, 1, n1, 1);
  cv.style('int', first1, 2, n1, 1);
  cv.style('num', first1, 3, n1, 2); cv.style('num', first1, 6, n1, 1);
  cv.style('delta', first1, 5, n1, 1); cv.style('delta', first1, 7, n1, 1);
  cv.style('center', first1, 8, n1, 2);
  cv.style('num', first1, 10, n1, blockList.length * 2);
  cv.cf.push({ kind: 'score', a1: fcA1_(first1, 3, n1, 2) }, { kind: 'score', a1: fcA1_(first1, 6, n1, 1) },
    { kind: 'score', a1: fcA1_(first1, 10, n1, blockList.length * 2) },
    { kind: 'delta', a1: fcA1_(first1, 5, n1, 1) }, { kind: 'delta', a1: fcA1_(first1, 7, n1, 1) });
  r++;

  // ---- SECTION 1b: scenarios side by side, all starting from the selected month
  if (activeNames.length) {
    var cmpNames = activeNames.slice(0, 8), cp = {};
    cmpNames.forEach(function (n) {
      var sm = simsByName[n], o = {};
      codes.forEach(function (cd) { o[cd] = fcProject_(cfg, db, cur[cd], sm.state[cd]).overall; });
      var rk = codes.slice().sort(function (a, b) { return (o[b] || 0) - (o[a] || 0); });
      cp[n] = { o: o, rank: rk, brand: fcAgg_(cfg, codes.map(function (cd) { return { v: o[cd], u: cur[cd].urls }; })),
        n: sm.steps.filter(function (x) { return x.changed.length; }).length };
    });
    cv.put(r, 1, 'SCENARIOS COMPARED — all starting from ' + month + ' · one block of 3 columns per scenario (lines can belong to several scenarios: "Q1 2027, Fin 2027")');
    cv.style('section', r, 1, 1, 3 + cmpNames.length * 3); r++;
    var hS = ['Country', 'URLs', month + ' (now)'];
    cmpNames.forEach(function (n) { hS.push(n + ' — score (' + cp[n].n + ' actions)', n + ' — gain', n + ' — rank'); });
    cv.row(r, 1, hS); cv.style('th', r, 1, 1, hS.length); r++;
    var firstS = r;
    var rowS = ['★ ' + brand + ' (all sites)', B.urls, fcR2_(B.before)];
    cmpNames.forEach(function (n) { rowS.push(fcR2_(cp[n].brand), fcD_(cp[n].brand, B.before), ''); });
    cv.row(r, 1, rowS); cv.style('brandRow', r, 1, 1, rowS.length); r++;
    codes.forEach(function (cd) {
      var line = [cd, cur[cd].urls === null ? '' : cur[cd].urls, fcLink_(link(cd, null), fcR2_(proj[cd].before))];
      cmpNames.forEach(function (n) {
        line.push(fcR2_(cp[n].o[cd]), fcD_(cp[n].o[cd], proj[cd].before), (rankBefore.indexOf(cd) + 1) + ' → ' + (cp[n].rank.indexOf(cd) + 1));
      });
      cv.row(r, 1, line);
      if (cd === F) cv.style('focusRow', r, 1, 1, line.length);
      r++;
    });
    var nS = r - firstS;
    cv.style('label', firstS, 1, nS, 1); cv.style('int', firstS, 2, nS, 1); cv.style('num', firstS, 3, nS, 1);
    cv.cf.push({ kind: 'score', a1: fcA1_(firstS, 3, nS, 1) });
    cmpNames.forEach(function (n, k) {
      var c0 = 4 + k * 3;
      cv.style('num', firstS, c0, nS, 1); cv.style('delta', firstS, c0 + 1, nS, 1); cv.style('center', firstS, c0 + 2, nS, 1);
      cv.cf.push({ kind: 'score', a1: fcA1_(firstS, c0, nS, 1) }, { kind: 'delta', a1: fcA1_(firstS, c0 + 1, nS, 1) });
    });
    r++;
  }

  // ---- SECTION 2: metric detail (brand or focus country)
  var who = F || brand + ' (URL-weighted)';
  cv.put(r, 1, 'METRICS — ' + who + ' · before / after / potential');
  cv.style('section', r, 1, 1, 14); r++;
  var h2 = ['Metric', 'Block', 'Weight', cmp === FC.NO_CMP ? 'Previous' : cmp, month, 'Δ month', 'After plan', 'Δ plan',
    'Score gain from plan', 'Score if metric = 100', 'Brand median', 'Best (country)', 'Worst (country)', 'Sites changed'];
  cv.row(r, 1, h2); cv.style('th', r, 1, 1, h2.length); r++;
  var first2 = r;
  var scoreOf = function (state) {
    return F ? fcProject_(cfg, db, cur[F], state[F]).overall : fcBrandScore_(cfg, db, cur, codes, state);
  };
  var baseScore = F ? proj[F].before : B.before;
  metrics.forEach(function (m) {
    var meta = fcMeta_(cfg, db, m);
    var valNow, valAfter, valOld;
    if (F) {
      valNow = cur[F].metrics[m]; valAfter = sim.state[F][m]; valOld = old && old[F] ? old[F].metrics[m] : null;
    } else {
      valNow = fcAgg_(cfg, codes.map(function (cd) { return { v: cur[cd].metrics[m], u: cur[cd].urls }; }));
      valAfter = fcAgg_(cfg, codes.map(function (cd) { return { v: sim.state[cd][m], u: cur[cd].urls }; }));
      valOld = old ? fcAgg_(cfg, oldCodes.map(function (cd) { return { v: old[cd].metrics[m], u: old[cd].urls }; })) : null;
    }
    // gain from the plan on this metric only, and potential at 100
    var only = {}, nChanged = 0;
    codes.forEach(function (cd) {
      only[cd] = Object.assign({}, cur[cd].metrics);
      if (sim.state[cd][m] !== cur[cd].metrics[m]) { only[cd][m] = sim.state[cd][m]; nChanged++; }
    });
    var gainM = meta.weight > 0 ? scoreOf(only) - baseScore : 0;
    var full100 = {};
    codes.forEach(function (cd) {
      full100[cd] = Object.assign({}, cur[cd].metrics);
      if ((!F || cd === F) && typeof full100[cd][m] === 'number') full100[cd][m] = 100;
    });
    var pot = meta.weight > 0 ? scoreOf(full100) - baseScore : 0;
    var vals = codes.map(function (cd) { return [cd, cur[cd].metrics[m]]; }).filter(function (x) { return typeof x[1] === 'number'; })
      .sort(function (a, b) { return b[1] - a[1]; });
    var med = fcPercentile_(vals.map(function (x) { return x[1]; }), 50);
    cv.row(r, 1, [m, meta.block.replace(/ Score$/, ''), meta.weight, fcR2_(valOld), F ? fcLink_(link(F, meta.block), fcR2_(valNow)) : fcR2_(valNow), fcD_(valNow, valOld), fcR2_(valAfter),
      fcD_(valAfter, valNow), fcR2_(gainM), fcR2_(pot), fcR2_(med),
      vals.length ? vals[0][0] + ' ' + fcR1_(vals[0][1]) : '', vals.length ? vals[vals.length - 1][0] + ' ' + fcR1_(vals[vals.length - 1][1]) : '',
      F ? (sim.state[F][m] !== cur[F].metrics[m] ? 'yes' : '') : nChanged]);
    if (!(meta.weight > 0)) cv.style('muted', r, 1, 1, 14);
    r++;
  });
  var n2 = r - first2;
  cv.style('label', first2, 1, n2, 1);
  cv.style('center', first2, 2, n2, 2);
  cv.style('num', first2, 4, n2, 2); cv.style('num', first2, 7, n2, 1); cv.style('num', first2, 11, n2, 1);
  cv.style('delta', first2, 6, n2, 1); cv.style('delta', first2, 8, n2, 3);
  cv.style('center', first2, 12, n2, 3);
  cv.cf.push({ kind: 'score', a1: fcA1_(first2, 4, n2, 2) }, { kind: 'score', a1: fcA1_(first2, 7, n2, 1) },
    { kind: 'score', a1: fcA1_(first2, 11, n2, 1) },
    { kind: 'delta', a1: fcA1_(first2, 6, n2, 1) }, { kind: 'delta', a1: fcA1_(first2, 8, n2, 1) },
    { kind: 'gain', a1: fcA1_(first2, 9, n2, 2) });
  r++;

  // ---- SECTION 3: heatmap
  cv.put(r, 1, 'HEATMAP — ' + mode + (mode === 'VS COMPARE MONTH' ? ' (' + month + ' − ' + cmp + ')' : '') +
    (mode === 'AFTER' ? ' · bold blue = changed by the plan (see notes)' : '') + ' · countries ranked by score · click a score to open its GeoSuite page');
  cv.style('section', r, 1, 1, 4 + codes.length); r++;
  var h3 = ['Metric', 'Block', 'Weight', '★ ' + brand].concat(codes);
  cv.row(r, 1, h3); cv.style('th', r, 1, 1, h3.length); r++;
  var first3 = r, isDelta = mode === 'GAIN' || mode === 'VS COMPARE MONTH';
  var notes = [];
  var cell = function (cd, m) { // m = null → overall score
    var now = m ? cur[cd].metrics[m] : proj[cd].before;
    var aft = m ? sim.state[cd][m] : proj[cd].overall;
    var was = null;
    if (old && old[cd]) was = m ? old[cd].metrics[m] : old[cd]._p.before;
    if (mode === 'BEFORE') return fcR2_(now);
    if (mode === 'AFTER') return fcR2_(aft);
    if (mode === 'GAIN') { var g = fcD_(aft, now); return g === 0 ? '' : g; }
    return fcD_(now, was);
  };
  var brandCell = function (m) {
    if (!m) {
      if (mode === 'BEFORE') return fcR2_(B.before);
      if (mode === 'AFTER') return fcR2_(B.after);
      if (mode === 'GAIN') return fcD_(B.after, B.before);
      return fcD_(B.before, B.cmp);
    }
    var now = fcAgg_(cfg, codes.map(function (cd) { return { v: cur[cd].metrics[m], u: cur[cd].urls }; }));
    var aft = fcAgg_(cfg, codes.map(function (cd) { return { v: sim.state[cd][m], u: cur[cd].urls }; }));
    var was = old ? fcAgg_(cfg, oldCodes.map(function (cd) { return { v: old[cd].metrics[m], u: old[cd].urls }; })) : null;
    if (mode === 'BEFORE') return fcR2_(now);
    if (mode === 'AFTER') return fcR2_(aft);
    if (mode === 'GAIN') return fcD_(aft, now);
    return fcD_(now, was);
  };
  var urlRow = ['Number of URLs', '', '', B.urls].concat(codes.map(function (cd) { return cur[cd].urls === null ? '' : cur[cd].urls; }));
  cv.row(r, 1, urlRow); cv.style('int', r, 4, 1, codes.length + 1); cv.style('muted', r, 1, 1, urlRow.length);
  notes.push(urlRow.map(function () { return ''; })); r++;
  var scoreRow = ['4CAST SCORE', '', '', brandCell(null)].concat(codes.map(function (cd) { return fcLink_(link(cd, null), cell(cd, null)); }));
  cv.row(r, 1, scoreRow); cv.style('brandRow', r, 1, 1, scoreRow.length);
  notes.push(scoreRow.map(function () { return ''; })); r++;
  metrics.forEach(function (m) {
    var meta = fcMeta_(cfg, db, m);
    var line = [m, meta.block.replace(/ Score$/, ''), meta.weight, brandCell(m)], nl = ['', '', '', ''];
    codes.forEach(function (cd, j) {
      line.push(fcLink_(link(cd, meta.block), cell(cd, m)));
      var ch = sim.changes[cd + '|' + m], note = '';
      if (ch && (mode === 'AFTER' || mode === 'GAIN')) {
        note = 'Before ' + fcR1_(ch[0].b) + ' → after ' + fcR1_(ch[ch.length - 1].a) + '\n' +
          ch.map(function (x) { return '#' + x.step + ' ' + x.label; }).join('\n');
        cv.style('changed', r, 5 + j, 1, 1);
      }
      nl.push(note);
    });
    cv.row(r, 1, line); notes.push(nl);
    if (!(meta.weight > 0)) cv.style('muted', r, 1, 1, 3);
    r++;
  });
  var n3 = r - first3;
  cv.notes = { r: first3, c: 1, rows: notes };
  cv.style('label', first3, 1, n3, 1); cv.style('center', first3, 2, n3, 2);
  cv.style(isDelta ? 'delta' : 'num', first3 + 1, 4, n3 - 1, codes.length + 1);
  cv.style('brandRow', first3, 4, n3, 1);
  if (F) cv.style('focusRow', first3 - 1, 5 + codes.indexOf(F), n3 + 1, 1);
  cv.cf.push({ kind: isDelta ? 'delta' : 'score', a1: fcA1_(first3 + 1, 4, n3 - 1, codes.length + 1) });
  r++;

  // ---- SECTION 4: plan trajectory
  cv.put(r, 1, 'PLAN TRAJECTORY — ' + brand + ' · scenario: ' + scen + ' · actions applied in the order of 4C Scenarios');
  cv.style('section', r, 1, 1, 10); r++;
  var h4 = ['Action / dev', '#', 'Release', 'Metric', 'Type', 'Value', 'Sites changed', 'Gain (brand pts)', 'Brand score after', (F ? F + ' gain' : 'Countries changed')];
  cv.row(r, 1, h4); cv.style('th', r, 1, 1, h4.length); r++;
  var first4 = r;
  cv.row(r, 1, ['Baseline ' + month, '', '', '', '', '', '', '', fcR2_(sim.before), '']); cv.style('muted', r, 1, 1, 10); r++;
  var fState = {}, fPrev = F ? proj[F].before : null;
  if (F) fState[F] = Object.assign({}, cur[F].metrics);
  var releases = [], relMap = {};
  sim.steps.forEach(function (st) {
    var s = st.s, extra;
    if (F) {
      Object.keys(sim.changes).forEach(function (k) {
        if (k.indexOf(F + '|') !== 0) return;
        sim.changes[k].forEach(function (x) { if (x.step === st.idx) fState[F][k.slice(F.length + 1)] = x.a; });
      });
      var fNow = fcProject_(cfg, db, cur[F], fState[F]).overall;
      extra = fcD_(fNow, fPrev); fPrev = fNow;
    } else extra = st.changed.join(' ');
    cv.row(r, 1, [s.label || s.metric, st.idx, s.release, s.metric, s.type, s.value, st.changed.length, fcR2_(st.gain), fcR2_(st.after), extra]);
    var rel = s.release || '(no release)';
    if (!relMap[rel]) { relMap[rel] = { gain: 0, after: null }; releases.push(rel); }
    relMap[rel].gain += st.gain || 0; relMap[rel].after = st.after;
    r++;
  });
  var n4 = r - first4;
  cv.style('center', first4, 2, n4, 6); cv.style('delta', first4, 8, n4, 1); cv.style('num', first4, 9, n4, 1);
  if (F) cv.style('delta', first4, 10, n4, 1);
  cv.cf.push({ kind: 'gain', a1: fcA1_(first4, 8, n4, 1) }, { kind: 'score', a1: fcA1_(first4, 9, n4, 1) });
  if (!sim.steps.length) { cv.put(r, 1, 'No active action for this scenario / brand. Tick "Active" in 4C Scenarios.'); cv.style('muted', r, 1, 1, 1); r++; }
  r++;
  if (releases.length) {
    cv.row(r, 1, ['By release', 'Actions', 'Gain (brand pts)', 'Brand score after']); cv.style('th', r, 1, 1, 4); r++;
    var firstRel = r;
    releases.forEach(function (rel) {
      cv.row(r, 1, [rel, sim.steps.filter(function (st) { return (st.s.release || '(no release)') === rel; }).length, fcR2_(relMap[rel].gain), fcR2_(relMap[rel].after)]);
      r++;
    });
    cv.style('label', firstRel, 1, r - firstRel, 1); cv.style('center', firstRel, 2, r - firstRel, 1);
    cv.style('delta', firstRel, 3, r - firstRel, 1); cv.style('num', firstRel, 4, r - firstRel, 1);
    cv.cf.push({ kind: 'gain', a1: fcA1_(firstRel, 3, r - firstRel, 1) }, { kind: 'score', a1: fcA1_(firstRel, 4, r - firstRel, 1) });
    r++;
  }

  // ---- SECTION 5: history
  cv.put(r, 1, 'HISTORY — ' + brand + ' · official scores month by month (' + (F ? F : 'brand') + ')');
  cv.style('section', r, 1, 1, 5 + blockList.length); r++;
  var h5 = ['Month', 'Countries', 'URLs', '4CAST score', 'Δ vs previous'].concat(blockList.map(function (b) { return b.replace(/ Score$/, ''); }));
  cv.row(r, 1, h5); cv.style('th', r, 1, 1, h5.length); r++;
  var first5 = r, prevScore = null;
  months.forEach(function (m) {
    var mo = db.brands[brand][m], cds = Object.keys(mo).filter(function (cd) { return !F || cd === F; });
    var pr = cds.map(function (cd) { return { p: fcProject_(cfg, db, mo[cd], mo[cd].metrics), u: mo[cd].urls }; });
    var sc = fcAgg_(cfg, pr.map(function (x) { return { v: x.p.before, u: x.u }; }));
    var line = [m, cds.length, cds.reduce(function (s, cd) { return s + (mo[cd].urls || 0); }, 0), fcR2_(sc), fcD_(sc, prevScore)];
    blockList.forEach(function (b) { line.push(fcR2_(fcAgg_(cfg, pr.map(function (x) { return { v: x.p.blocksBefore[b], u: x.u }; })))); });
    cv.row(r, 1, line);
    if (m === month) cv.style('focusRow', r, 1, 1, line.length);
    prevScore = sc; r++;
  });
  var n5 = r - first5;
  cv.text.push(fcA1_(first5, 1, n5, 1));
  cv.style('label', first5, 1, n5, 1); cv.style('center', first5, 2, n5, 1); cv.style('int', first5, 3, n5, 1);
  cv.style('num', first5, 4, n5, 1); cv.style('delta', first5, 5, n5, 1); cv.style('num', first5, 6, n5, blockList.length);
  cv.cf.push({ kind: 'score', a1: fcA1_(first5, 4, n5, 1) }, { kind: 'delta', a1: fcA1_(first5, 5, n5, 1) },
    { kind: 'score', a1: fcA1_(first5, 6, n5, blockList.length) });
  r++;
  cv.put(r, 1, 'Colours: red = low, yellow = 50, green = high (0 / 50 / 100) · deltas: red < 0 < green · grey metrics have weight 0 (set it in 4C Config) · "Score gain from plan" = score points brought by that metric only · "Score if metric = 100" = what perfecting the metric would bring · projected = official score + model delta.');
  cv.style('muted', r, 1, 1, 1);

  fcFlush_(dash, cv, {
    brands: brands, months: months.slice().reverse(), cmp: [FC.NO_CMP].concat(months.filter(function (m) { return m !== month; }).reverse()),
    scen: [FC.ALL_ACTIVE, FC.NO_SCEN].concat(scenNames), focus: [FC.ALL].concat(codes.slice().sort()), mode: FC.MODES
  });
  fcWriteScenarioResults_(ss, { sim: sim, byName: simsByName, all: simAll }, brand, month, scen, metrics.concat(blockList));
}

/** Builds the GeoSuite report URL of a country / page (setting "Link template" in 4C Config). */
function fcLinker_(cfg, brand, month, cur) {
  var tpl = String(cfg.settings['Link template'] || 'https://geosuite.e-loreal.com/website-excellence/analytics/{page}?countrySelected={country}&{scope}&monthSelected={month}-01');
  var bid = '';
  Object.keys(cfg.brands).forEach(function (id) { if (!bid && cfg.brands[id] === brand) bid = id; });
  if (!bid) { var mb = String(brand).match(/^(BRAND|DIVISION) (\d+)$/i); if (mb) bid = (/^D/i.test(mb[1]) ? 'div' : '') + mb[2]; }
  var isDiv = /^div/.test(bid), num = bid.replace(/^div/, '');
  var scopeParam = isDiv ? 'divisionSelected=' + num : 'brandSelected=' + num;
  return function (code, block) {
    var page = block ? String(block).split(' ')[0].toLowerCase() : '4cast';
    if (page === 'other' || page === 'overall') page = '4cast';
    var c = cur && cur[code];
    if (c && c.links && Object.keys(c.links).length) return c.links[page] || c.links['4cast'] || '';
    var cid = cfg.idByCode[code] || (String(code).match(/^C(\d+)$/) || [])[1];
    if (!cid || !bid) return '';
    var url = tpl.replace('{page}', page).replace('{country}', cid).replace('{scope}', scopeParam).replace('{month}', month);
    return isDiv ? url.replace('brandSelected={brand}', scopeParam) : url.replace('{brand}', num);
  };
}

/** Number shown as a clickable link to its GeoSuite page. */
function fcLink_(url, v) {
  if (!url || typeof v !== 'number' || isNaN(v)) return v;
  return '=HYPERLINK("' + url.replace(/"/g, '%22') + '",' + v + ')';
}

function fcSpark_(arr) {
  var a = arr.filter(function (x) { return typeof x === 'number'; });
  if (a.length < 2) return '';
  return '=SPARKLINE({' + a.map(function (x) { return x.toFixed(2); }).join(',') + '},{"charttype","line";"linewidth",2;"color","#1a73e8"})';
}

function fcFlush_(sh, cv, lists) {
  var R = Math.max(cv.g.length, 1), C = Math.max(cv.w, 14);
  if (sh.getMaxRows() < R + 5) sh.insertRowsAfter(sh.getMaxRows(), R + 5 - sh.getMaxRows());
  if (sh.getMaxColumns() < C) sh.insertColumnsAfter(sh.getMaxColumns(), C - sh.getMaxColumns());
  var all = sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns());
  sh.setConditionalFormatRules([]);
  all.breakApart();
  all.clearDataValidations();
  all.clear();
  all.clearNote();
  var grid = [];
  for (var i = 0; i < R; i++) {
    var row = cv.g[i] || [], out = [];
    for (var j = 0; j < C; j++) {
      var x = row[j] === undefined || row[j] === null ? '' : row[j];
      // keep "2026-10" and labels starting with + - = as plain text (no date / formula parsing)
      if (typeof x === 'string' && (/^\d{4}-\d{2}$/.test(x) || (/^[+\-=]/.test(x) && x.indexOf('=SPARKLINE(') !== 0 && x.indexOf('=HYPERLINK(') !== 0))) cv.text.push(fcA1_(i + 1, j + 1));
      out.push(x);
    }
    grid.push(out);
  }
  if (cv.text.length) sh.getRangeList(cv.text).setNumberFormat('@');
  sh.getRange(1, 1, R, C).setValues(grid).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
  Object.keys(FC_STYLES).forEach(function (k) {
    if (!cv.st[k]) return;
    var s = FC_STYLES[k], rl = sh.getRangeList(cv.st[k]);
    if (s.bg) rl.setBackground(s.bg);
    if (s.fc) rl.setFontColor(s.fc);
    if (s.bold) rl.setFontWeight('bold');
    if (s.italic) rl.setFontStyle('italic');
    if (s.size) rl.setFontSize(s.size);
    if (s.align) rl.setHorizontalAlignment(s.align);
    if (s.valign) rl.setVerticalAlignment(s.valign);
    if (s.wrap) rl.setWrap(true);
    if (s.nf) rl.setNumberFormat(s.nf);
    if (s.border) rl.setBorder(true, true, true, true, false, false, '#9aa5b1', SpreadsheetApp.BorderStyle.SOLID);
  });
  cv.merges.forEach(function (a1) { sh.getRange(a1).merge(); });
  if (cv.notes) {
    var nr = cv.notes.rows, w = 0;
    nr.forEach(function (x) { w = Math.max(w, x.length); });
    var full = nr.map(function (x) { var y = x.slice(); while (y.length < w) y.push(''); return y; });
    sh.getRange(cv.notes.r, cv.notes.c, full.length, w).setNotes(full);
  }
  var rules = [];
  var byKind = {};
  cv.cf.forEach(function (x) { (byKind[x.kind] = byKind[x.kind] || []).push(sh.getRange(x.a1)); });
  if (byKind.score) rules.push(SpreadsheetApp.newConditionalFormatRule()
    .setGradientMinpointWithValue(FC.COL.red, SpreadsheetApp.InterpolationType.NUMBER, '0')
    .setGradientMidpointWithValue(FC.COL.yellow, SpreadsheetApp.InterpolationType.NUMBER, '50')
    .setGradientMaxpointWithValue(FC.COL.green, SpreadsheetApp.InterpolationType.NUMBER, '100')
    .setRanges(byKind.score).build());
  if (byKind.delta) rules.push(SpreadsheetApp.newConditionalFormatRule()
    .setGradientMinpointWithValue(FC.COL.red, SpreadsheetApp.InterpolationType.NUMBER, '-5')
    .setGradientMidpointWithValue(FC.COL.white, SpreadsheetApp.InterpolationType.NUMBER, '0')
    .setGradientMaxpointWithValue(FC.COL.green, SpreadsheetApp.InterpolationType.NUMBER, '5')
    .setRanges(byKind.delta).build());
  if (byKind.gain) rules.push(SpreadsheetApp.newConditionalFormatRule()
    .setGradientMinpointWithValue(FC.COL.white, SpreadsheetApp.InterpolationType.NUMBER, '0')
    .setGradientMaxpointWithValue(FC.COL.green, SpreadsheetApp.InterpolationType.NUMBER, '2')
    .setRanges(byKind.gain).build());
  sh.setConditionalFormatRules(rules);
  if (lists) {
    var dv = function (k, list) {
      sh.getRange(FC.CTL[k][0], FC.CTL[k][1]).setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(list.map(String).slice(0, 480), true).setAllowInvalid(false).build());
    };
    dv('brand', lists.brands); dv('month', lists.months); dv('cmp', lists.cmp); dv('scen', lists.scen); dv('focus', lists.focus); dv('mode', lists.mode);
  }
  sh.setColumnWidth(1, 230);
  if (C > 1) sh.setColumnWidths(2, C - 1, 74);
  sh.setRowHeight(6, 34);
  sh.setFrozenColumns(1);
  sh.setFrozenRows(3);
  sh.setHiddenGridlines(true);
}

function fcWriteScenarioResults_(ss, sims, brand, month, scen, metricList) {
  var sh = ss.getSheetByName(FC.SH.scen);
  if (!sh) return;
  sh.getRange(4, 1, 1, FC.SCEN_HDR.length).setValues([FC.SCEN_HDR]);
  sh.getRange(3, 13).setValue('Computed for ' + brand + ' · ' + month + ' — each line inside its own scenario, cumulated from the top')
    .setFontColor(FC.COL.muted).setFontStyle('italic');
  sh.setColumnWidth(13, 380);
  var last = sh.getLastRow();
  if (last >= FC.SCEN_FIRST_ROW) {
    var out = [];
    for (var row = FC.SCEN_FIRST_ROW; row <= last; row++) {
      var s0 = sims.sim.statusByRow[row];
      if (!s0 || (!s0.s.metric && !s0.s.label)) { out.push(['', '', '', '', '']); continue; }
      var src = sims.sim, own = '';
      if (!(scen !== FC.ALL_ACTIVE && scen !== FC.NO_SCEN && s0.s.scens.indexOf(scen) >= 0)) {
        var nm = s0.s.scens.filter(function (n) { return sims.byName[n]; })[0];
        src = nm ? sims.byName[nm] : sims.all;
        if (nm && s0.s.scens.length > 1) own = ' [in "' + nm + '"]';
      }
      var st = src.statusByRow[row];
      if (own && st.idx) st = Object.assign({}, st, { status: st.status + own });
      out.push([st.status, st.idx ? st.changed.length : '', st.idx ? fcR2_(st.gain) : '', st.idx ? fcR2_(st.after) : '', st.idx ? st.changed.join(' ') : '']);
    }
    var rg = sh.getRange(FC.SCEN_FIRST_ROW, 13, out.length, 5);
    rg.setValues(out).setFontColor('#374151').setBackground('#f3f4f6');
    sh.getRange(FC.SCEN_FIRST_ROW, 13, out.length, 1).setWrap(true);
    sh.getRange(FC.SCEN_FIRST_ROW, 15, out.length, 1).setNumberFormat('+0.0;-0.0;0.0');
    sh.getRange(FC.SCEN_FIRST_ROW, 16, out.length, 1).setNumberFormat('0.0');
  }
  fcScenarioValidation_(sh, metricList);
}
