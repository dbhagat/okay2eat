// USDA FoodData Central (FDC): free US database of branded foods with the maker's ingredient list, searchable by UPC.
// Used as the second barcode source, after Open Food Facts. The key stays on the server (FDC_API_KEY);
// without one it falls back to api.data.gov's DEMO_KEY, which only allows a few dozen lookups an hour.
const FDC = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const HIT_MS = 24 * 60 * 60 * 1000;   // remember a found product for a day
const MISS_MS = 6 * 60 * 60 * 1000;   // and a miss for six hours
const MAX_CACHE = 5000;

// Barcodes match whatever their leading zeros: a scanned EAN-13 "0016000275287" is UPC "016000275287",
// and FDC sometimes stores it as GTIN-14 "00016000275287".
export const sameGtin = (a, b) => {
  const x = String(a || '').replace(/\D/g, '').replace(/^0+/, ''), y = String(b || '').replace(/\D/g, '').replace(/^0+/, '');
  return x.length >= 6 && x === y;
};

// The forms to search for, most likely first: the 12-digit UPC for a 13-digit code that starts with 0, then the code as scanned.
export function queryForms(code) {
  const forms = [];
  if (code.length === 13 && code.startsWith('0')) forms.push(code.slice(1));
  if (code.length === 14 && code.startsWith('00')) forms.push(code.slice(2));
  forms.push(code);
  return [...new Set(forms)];
}

// FDC text is often ALL CAPS. Show it in normal case; matching doesn't care either way.
export function tidy(s) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  const letters = s.replace(/[^A-Za-z]/g, '');
  if (letters && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.8) s = s.toLowerCase().replace(/^\w/, c => c.toUpperCase());
  return s;
}
const titleCase = s => tidy(s).replace(/\b([a-z])([a-z']*)/g, (m, a, b) => (/^(and|or|of|with|in|the)$/.test(m) ? m : a.toUpperCase() + b));

// Of the search hits, keep the ones whose UPC really matches and that list ingredients; prefer what's still on sale and the newest.
export function pickFood(foods, code) {
  const date = f => Date.parse(f.modifiedDate || f.publishedDate || '') || 0;
  const hits = (foods || []).filter(f => f && sameGtin(f.gtinUpc, code) && typeof f.ingredients === 'string' && f.ingredients.trim());
  hits.sort((a, b) => (!!a.discontinuedDate - !!b.discontinuedDate) || date(b) - date(a));
  const f = hits[0];
  if (!f) return null;
  return {
    code,
    name: titleCase(f.description || ''),
    brand: titleCase(f.brandName || f.brandOwner || ''),
    text: tidy(f.ingredients),
    fdcId: f.fdcId,
    updated: f.modifiedDate || f.publishedDate || '',
  };
}

const cache = new Map();
function remember(code, product) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(code, { product, until: Date.now() + (product ? HIT_MS : MISS_MS) });
}

// Returns { product } (null when FDC doesn't have it). Throws when FDC can't be reached, so the app can say so.
export async function lookupUsda(code, fetchImpl = fetch) {
  const c = cache.get(code);
  if (c && c.until > Date.now()) return { product: c.product, cached: true };
  const key = process.env.FDC_API_KEY || 'DEMO_KEY';
  for (const form of queryForms(code)) {
    const url = FDC + '?' + new URLSearchParams({ query: form, dataType: 'Branded', pageSize: '25', api_key: key });
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
    let j;
    try {
      const r = await fetchImpl(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
      if (!r.ok) { const e = new Error('FDC returned ' + r.status); e.status = r.status; throw e; }
      j = await r.json();
    } finally { clearTimeout(to); }
    const product = pickFood(j && j.foods, code);
    if (product) { remember(code, product); return { product }; }
  }
  remember(code, null);
  return { product: null };
}

export const _clearCache = () => cache.clear();
