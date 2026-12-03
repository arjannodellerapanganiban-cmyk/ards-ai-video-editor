// Size chart monitoring: shared constants, normalisation and comparison logic.
// Used by the server (sync + API) and the client (labels, rule editor).

export const STORE_SITES = [
  { key: 'maison-vance', name: 'Maison Vance', domain: 'www.maison-vance.fr' },
  { key: 'lily-rose', name: 'Lily Rose', domain: 'lilyrose-boutique.co' },
  { key: 'blanc-project', name: 'Blanc Project', domain: 'blanc-project.com' },
];
export const storeName = (k) => STORE_SITES.find((s) => s.key === k)?.name || k;

// Category groups, decoded from the stores' own tag codes (V = women, H = men).
export const GROUPS = {
  dresses: 'Dresses',
  tops: 'Tops & shirts',
  knitwear: 'Knitwear',
  jackets: 'Jackets & coats',
  bottoms: 'Trousers & skirts',
  sets: 'Sets',
  shoes: 'Shoes',
  bags: 'Bags',
  home: 'Home & lighting',
  other: 'Uncategorised',
};
// Order matters: the first prefix that matches a tag's code wins.
const CODE_PREFIXES = [
  ['TOPS', 'tops'], ['TSHIRTS', 'tops'], ['SHIRTS', 'tops'], ['BLOUSES', 'tops'], ['LONGTOPS', 'tops'], ['SLEEVETOP', 'tops'], ['POLO', 'tops'],
  ['TBIG', 'bags'], ['THAND', 'bags'], ['TR', 'knitwear'], ['MAT', 'dresses'],
  ['J', 'jackets'], ['D', 'dresses'], ['P', 'bottoms'], ['O', 'sets'], ['S', 'shoes'], ['M', 'home'],
];
const GROUP_PRIORITY = ['sets', 'dresses', 'jackets', 'knitwear', 'tops', 'bottoms', 'shoes', 'bags', 'home'];
const KEYWORDS = [
  [/ensemble|\bset\b|combinaison|jumpsuit|survêtement|tracksuit/i, 'sets'],
  [/robe|dress/i, 'dresses'],
  [/veste|manteau|doudoune|blouson|parka|trench|jacket|coat|blazer/i, 'jackets'],
  [/pull|cardigan|gilet|sweater|jumper|knit|hoodie|sweat/i, 'knitwear'],
  [/chemise|blouse|top|t-shirt|shirt|polo/i, 'tops'],
  [/pantalon|jean|jupe|short|trouser|pants|skirt|jogger/i, 'bottoms'],
  [/chaussure|botte|basket|mocassin|derby|escarpin|sandal|shoe|boot|sneaker|heel|loafer/i, 'shoes'],
  [/sac|bag/i, 'bags'],
  [/lampe|applique|lanterne|lamp|light/i, 'home'],
];

export function categorize(tags = [], productType = '', title = '') {
  let gender = null;
  const groups = [];
  for (const t of tags) {
    const m = /^([VH])([A-Z0-9]+)$/.exec(t);
    if (!m) continue;
    if (m[2] === 'K') { gender = gender || (m[1] === 'V' ? 'women' : 'men'); continue; }
    const hit = CODE_PREFIXES.find(([p]) => m[2].startsWith(p));
    if (hit) { groups.push(hit[1]); gender = gender || (m[1] === 'V' ? 'women' : 'men'); }
  }
  if (/^L[A-Z]+$/.test(tags.find((t) => /^L[A-Z]+$/.test(t)) || '')) groups.push('home');
  let group = GROUP_PRIORITY.find((g) => groups.includes(g));
  let source = 'tag';
  if (!group) {
    const hay = `${productType} ${title}`;
    group = KEYWORDS.find(([re]) => re.test(hay))?.[1] || 'other';
    source = group === 'other' ? 'none' : 'keywords';
  }
  if (group === 'home') gender = null;
  else if (!gender) gender = /homme|men'?s|\bmen\b|herren/i.test(`${productType} ${title}`) ? 'men' : /femme|women|damen|dames/i.test(`${productType} ${title}`) ? 'women' : null;
  return { group, gender, source };
}
export const categoryLabel = (group, gender) => `${gender === 'women' ? 'Women · ' : gender === 'men' ? 'Men · ' : ''}${GROUPS[group] || group}`;

// ---------- Sizes ----------
export function normSize(s) {
  let v = String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  v = v.replace(/^W(?=\d)/, '');
  const xs = { XXS: '2XS', XXXS: '3XS', XXL: '2XL', XXXL: '3XL', XXXXL: '4XL', XXXXXL: '5XL' };
  if (xs[v]) v = xs[v];
  if (/^ONE ?SIZE|^TAILLE UNIQUE|^UNIQUE$|^OS$/.test(v)) v = 'ONE SIZE';
  return v.replace(',', '.');
}
// "EU 39 / US 6" -> ['EU 39 / US 6', '39', '6']
export function sizeCandidates(s) {
  const n = normSize(s);
  const parts = n.split(/\s*[/|]\s*/).map((x) => x.replace(/^(EU|US|UK|AU|FR|IT)\s*/, ''));
  return [...new Set([n, ...parts])];
}
export const rowFor = (rows, size) => {
  const c = sizeCandidates(size);
  return rows?.find((r) => c.includes(r.size)) || rows?.find((r) => r.alt?.some((a) => c.includes(a))) || null;
};
export const isSizeOption = (name) => /taille|size|pointure|maat|größe/i.test(name || '');

// ---------- Measurements ----------
export const MEASURES = {
  chest: 'Bust / chest',
  waist: 'Waist',
  hips: 'Hips',
  length: 'Length',
  sleeve: 'Sleeve',
  shoulder: 'Shoulder',
  inseam: 'Inseam',
  foot: 'Foot length',
};
// Measures that exist on a body chart and can be compared to a supplier chart.
export const COMPARABLE = ['chest', 'waist', 'hips', 'foot'];

export function measureKey(header, index) {
  const h = String(header || '').toLowerCase();
  if (index === 0) return 'size';
  if (/poitrine|bust|chest|borst/.test(h)) return 'chest';
  if (/hanche|hip|heup/.test(h)) return 'hips';
  if (/pied|foot|voet|semelle|insole/.test(h)) return 'foot';
  if (/manche|sleeve|mouw/.test(h)) return 'sleeve';
  if (/épaule|epaule|shoulder|schouder/.test(h)) return 'shoulder';
  if (/entrejambe|inseam/.test(h)) return 'inseam';
  if (/longueur|length|lengte/.test(h)) return 'length';
  if (/taille|waist/.test(h)) return 'waist';
  if (/\b(eu|us|uk|fr)\b/.test(h)) return `size_${h.match(/\b(eu|us|uk|fr)\b/)[1]}`;
  return null;
}

// "80 – 83" -> [80, 83]; "86" -> [86, 86]; "86,5" -> [86.5, 86.5]
export function parseRange(v) {
  if (v === null || v === undefined || v === '') return null;
  if (Array.isArray(v)) return v.length === 2 && v.every((x) => Number.isFinite(x)) ? v : null;
  const nums = String(v).replace(/,/g, '.').match(/\d+(\.\d+)?/g);
  if (!nums) return null;
  const a = Number(nums[0]), b = Number(nums[1] ?? nums[0]);
  return [Math.min(a, b), Math.max(a, b)];
}
export const fmtRange = (r) => (!r ? '—' : r[0] === r[1] ? `${r[0]}` : `${r[0]} – ${r[1]}`);

// Build a normalised chart from a header row + data rows.
export function chartFromTable(rows, meta) {
  if (!rows || rows.length < 2) return { ...meta, measures: [], rows: [] };
  const keys = rows[0].map((h, i) => measureKey(h, i));
  const measures = [...new Set(keys.filter((k) => k && k !== 'size' && !k.startsWith('size_')))];
  const sizeSystem = (/\b(eu|us|uk)\b/i.exec(rows[0][0]) || [])[1]?.toUpperCase() || null;
  // Columns in inches are converted to cm (rounded to 0.5) so every comparison is in cm.
  const inches = rows[0].map((h) => /\(in\)|\binch|\bpouces?\b|\("\)/i.test(String(h)));
  const toCm = (v) => Math.round(v * 2.54 * 2) / 2;
  const out = [];
  for (const r of rows.slice(1)) {
    if (!r[0]) continue;
    const row = { size: normSize(r[0]), label: String(r[0]).trim() };
    const alt = keys.map((k, i) => (k?.startsWith('size_') && r[i] ? normSize(r[i]) : null)).filter(Boolean);
    if (alt.length) row.alt = alt;
    keys.forEach((k, i) => {
      if (k && k !== 'size' && !k.startsWith('size_')) {
        const p = parseRange(r[i]);
        if (p) { row[k] = inches[i] ? p.map(toCm) : p; if (inches[i]) (row.original ||= {})[k] = p; }
      }
    });
    out.push(row);
  }
  const unit = inches.some(Boolean) ? 'in' : 'cm';
  const basis = meta.basis || (measures.some((m) => ['length', 'sleeve', 'shoulder', 'inseam'].includes(m)) ? 'garment' : 'body');
  return { ...meta, basis, sizeSystem, unit, headers: rows[0], measures, rows: out };
}

// ---------- Settings ----------
export const DEFAULT_SETTINGS = {
  tolerance_cm: 2,
  primary_source: 'theme', // theme | app | description
  sync_interval_hours: 24,
  // Garment circumference minus body circumference, in cm. Starting values; edit under Rules.
  ease: {
    dresses: { chest: 6, waist: 6, hips: 6 },
    tops: { chest: 8, waist: 8, hips: 8 },
    knitwear: { chest: 10, waist: 10, hips: 10 },
    jackets: { chest: 12, waist: 12, hips: 12 },
    bottoms: { waist: 2, hips: 6 },
    sets: { chest: 8, waist: 4, hips: 6 },
    shoes: { foot: 1 },
    other: { chest: 8, waist: 6, hips: 6 },
  },
};

// ---------- Comparison ----------
export const RECS = {
  not_applicable: { label: 'No sizes', tone: 'gray', rank: 0 },
  ok: { label: 'No change', tone: 'green', rank: 1 },
  request_supplier: { label: 'Request supplier chart', tone: 'blue', rank: 2 },
  review: { label: 'Review', tone: 'amber', rank: 3 },
  add_conversion: { label: 'Add size conversion', tone: 'amber', rank: 4 },
  show_cm: { label: 'Show cm', tone: 'amber', rank: 4.5 },
  fix_rows: { label: 'Fix size rows', tone: 'amber', rank: 5 },
  adjust: { label: 'Adjust chart', tone: 'red', rank: 6 },
  remove_duplicate: { label: 'Remove duplicate chart', tone: 'red', rank: 7 },
  add_chart: { label: 'Add size chart', tone: 'red', rank: 8 },
};
const ISSUE_REC = {
  missing_chart: 'add_chart', empty_chart: 'fix_rows', empty_onesize: 'review', conflict: 'remove_duplicate', measure_out: 'adjust', coverage_missing: 'fix_rows',
  size_system: 'add_conversion', inches_only: 'show_cm', mixed_basis: 'review', measure_border: 'review', supplier_missing_sizes: 'review', no_supplier: 'request_supplier',
};
export const NON_APPAREL = ['home', 'bags'];
export const SOURCE_LABEL = { theme: 'Theme chart', app: 'App chart', description: 'Description table' };

const mid = (r) => (r[0] + r[1]) / 2;
const round1 = (x) => Math.round(x * 10) / 10;

// Convert one supplier value to an implied body range.
function supplierToBody(range, basis, ease) {
  let r = range;
  if (basis === 'garment_flat') r = [r[0] * 2, r[1] * 2];
  if (basis === 'garment' || basis === 'garment_flat') r = [r[0] - ease, r[1] - ease];
  return r.map(round1);
}

export function pickPrimary(charts, settings) {
  const withRows = charts.filter((c) => c.rows?.length);
  const pref = settings.primary_source || 'theme';
  return withRows.find((c) => c.source === pref) || withRows.find((c) => c.source === 'theme') || withRows[0] || charts[0] || null;
}

export function evaluate(product, supplier, settingsIn = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...settingsIn, ease: { ...DEFAULT_SETTINGS.ease, ...(settingsIn.ease || {}) } };
  const tol = Number(settings.tolerance_cm) || 0;
  const sizes = (product.sizes || []).map(normSize);
  const issues = [];
  const add = (code, severity, message) => issues.push({ code, severity, message });
  if (!sizes.length) return { issues, recommendation: 'not_applicable', primary: null, comparison: [] };
  if (NON_APPAREL.includes(product.group) || sizes.every((x) => /\d\s*(CM|MM|INCH|")/.test(x))) {
    add('not_apparel', 'info', 'Options are dimensions, not clothing sizes. No size chart needed.');
    return { issues, recommendation: 'not_applicable', primary: null, comparison: [] };
  }
  const oneSize = sizes.length === 1 && sizes[0] === 'ONE SIZE';
  const charts = product.charts || [];
  const primary = pickPrimary(charts, settings);

  if (!oneSize && !charts.some((c) => c.rows?.length)) {
    if (charts.length) add('empty_chart', 'high', 'A size guide is on the page but it shows no rows for this product (the sizes sold do not match the chart rows).');
    else add('missing_chart', 'high', 'No size chart on the product page.');
  }
  if (oneSize && charts.some((c) => c.source === 'theme' && !c.rows?.length)) add('empty_onesize', 'low', 'One-size product shows an empty size guide.');

  // Several charts on one page that disagree.
  const bodyCharts = charts.filter((c) => c.rows?.length && c.basis === 'body');
  if (bodyCharts.length > 1) {
    const diffs = [];
    for (let i = 1; i < bodyCharts.length; i++) {
      for (const r of primary && bodyCharts[i] !== primary ? bodyCharts[i].rows : []) {
        const p = primary.rows.find((x) => x.size === r.size);
        if (!p) continue;
        for (const m of COMPARABLE) {
          if (p[m] && r[m] && (Math.abs(mid(p[m]) - mid(r[m])) > tol || r[m][0] < p[m][0] - tol || r[m][1] > p[m][1] + tol)) diffs.push(`${r.size} ${MEASURES[m].toLowerCase()}: ${fmtRange(p[m])} vs ${fmtRange(r[m])}`);
        }
      }
    }
    const others = bodyCharts.filter((c) => c !== primary).map((c) => `${SOURCE_LABEL[c.source]}${c.title ? ` “${c.title}”` : ''}`);
    if (diffs.length) add('conflict', 'high', `${others.join(', ')} disagrees with the ${SOURCE_LABEL[primary.source].toLowerCase()} (${diffs.slice(0, 3).join('; ')}${diffs.length > 3 ? '…' : ''}).`);
    else add('mixed_basis', 'medium', `More than one size chart is shown (${others.join(', ')}). Customers may be confused.`);
  }
  if (charts.some((c) => c.rows?.length && c.basis === 'body') && charts.some((c) => c.rows?.length && c.basis === 'garment')) {
    add('mixed_basis', 'medium', 'The page mixes a body-measurement chart and a garment-measurement table.');
  }

  if (primary?.rows?.length && primary.unit === 'in') {
    add('inches_only', 'medium', 'The size chart is in inches only. European shoppers expect centimetres. Values were converted to cm for the checks below.');
  }

  // Size coverage of the primary chart.
  let comparison = [];
  if (primary?.rows?.length && !oneSize) {
    const chartSizes = primary.rows.map((r) => r.size);
    const missing = sizes.filter((s) => !rowFor(primary.rows, s));
    const numericSold = sizes.every((s) => /^\d+(\.\d+)?$/.test(s));
    const soldMax = Math.max(...sizes.map(Number)), chartMin = Math.min(...chartSizes.map(Number));
    if (missing.length && numericSold && soldMax <= 16 && chartMin >= 30) {
      add('size_system', 'medium', `Sizes are sold as ${sizes[0]}–${sizes[sizes.length - 1]} (US/UK) but the chart uses ${primary.sizeSystem || 'EU'} sizes ${chartSizes[0]}–${chartSizes[chartSizes.length - 1]}.`);
    } else if (missing.length) {
      add('coverage_missing', 'high', `Chart is missing size${missing.length > 1 ? 's' : ''} ${missing.join(', ')}.`);
    }
    const extra = primary.rows.filter((r) => !sizes.some((s) => rowFor([r], s))).map((r) => r.size);
    if (extra.length && !missing.length) add('coverage_extra', 'low', `Chart lists sizes not sold: ${extra.join(', ')}.`);
  }

  // Supplier comparison.
  if (!oneSize) {
    if (!supplier) add('no_supplier', 'info', 'No supplier chart on file, so measurements cannot be verified.');
    else {
      const ease = settings.ease[product.group] || settings.ease.other || {};
      const sup = new Map(supplier.rows.map((r) => [normSize(r.size), r]));
      const supMissing = sizes.filter((s) => !sup.has(s) && !rowFor(supplier.rows.map((r) => ({ ...r, size: normSize(r.size) })), s));
      if (supMissing.length) add('supplier_missing_sizes', 'medium', `Supplier chart has no values for ${supMissing.join(', ')}.`);
      let worst = 0;
      for (const size of sizes) {
        const shop = rowFor(primary?.rows, size);
        const s = sup.get(size) || rowFor(supplier.rows.map((r) => ({ ...r, size: normSize(r.size) })), size);
        const row = { size, cells: [] };
        for (const m of COMPARABLE) {
          const sv = s && parseRange(s[m]);
          const pv = shop?.[m] || null;
          if (!sv && !pv) continue;
          const cell = { measure: m, shop: pv, supplier: sv, body: null, diff: null, status: 'na' };
          if (sv) cell.body = supplierToBody(sv, supplier.basis, supplier.basis === 'body' ? 0 : Number(ease[m] ?? 0));
          if (sv && pv) {
            const b = mid(cell.body);
            cell.diff = round1(b < pv[0] ? b - pv[0] : b > pv[1] ? b - pv[1] : 0);
            const a = Math.abs(cell.diff);
            cell.status = a === 0 ? 'ok' : a <= tol ? 'border' : 'out';
            const w = (pv[1] - pv[0]) / 2;
            cell.suggested = [round1(b - w), round1(b + w)];
            worst = Math.max(worst, cell.status === 'out' ? 2 : cell.status === 'border' ? 1 : 0);
          }
          row.cells.push(cell);
        }
        comparison.push(row);
      }
      const outs = comparison.flatMap((r) => r.cells.filter((c) => c.status === 'out').map((c) => `${r.size} ${MEASURES[c.measure].toLowerCase()} ${c.diff > 0 ? '+' : ''}${c.diff} cm`));
      const borders = comparison.flatMap((r) => r.cells.filter((c) => c.status === 'border').map((c) => `${r.size} ${MEASURES[c.measure].toLowerCase()}`));
      if (outs.length) add('measure_out', 'high', `Supplier measurements fall outside the chart by more than ${tol} cm: ${outs.slice(0, 4).join(', ')}${outs.length > 4 ? '…' : ''}.`);
      if (borders.length) add('measure_border', 'medium', `Within tolerance but not inside the chart range: ${borders.slice(0, 4).join(', ')}${borders.length > 4 ? '…' : ''}.`);
      if (!primary?.rows?.length && supplier) comparison = comparison.filter((r) => r.cells.length);
      void worst;
    }
  }

  let recommendation = 'ok';
  for (const i of issues) {
    const r = ISSUE_REC[i.code];
    if (r && RECS[r].rank > RECS[recommendation].rank) recommendation = r;
  }
  return { issues, recommendation, primary, comparison };
}

// Suggested chart rows (implied body ranges) for an "Adjust chart" recommendation.
export function suggestedRows(result) {
  return result.comparison.map((r) => ({ size: r.size, ...Object.fromEntries(r.cells.filter((c) => c.suggested).map((c) => [c.measure, c.suggested])) }));
}
