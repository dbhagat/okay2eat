// Joins the text read from several photos of one ingredient list (a round pack shot side by side)
// into a single list. Rule-based, runs on the phone: no AI service.
//
// Each photo's text is split into items at top-level commas and semicolons. Neighbouring photos
// usually overlap, so where the end of one photo's items matches the start of another's, the
// overlap is kept once. Items at a photo's edge may be cut mid-word ("onion pow" / "der"), so
// those are matched by prefix/suffix and the longer reading wins. Photos can be in any order.

const HEADER = /^\s*ingred[a-z]*\s*[:;.\-]?\s*/i;

export function norm(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9%()]+/g, ' ').trim();
}

function lev(a, b) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const similar = (a, b) => !!a && !!b && 1 - lev(a, b) / Math.max(a.length, b.length) >= 0.8;

// Split one photo's text into items, respecting brackets: "chocolate (sugar, cocoa)" stays one item.
export function items(text) {
  let t = String(text || '')
    .replace(/-\s*\n\s*/g, '')          // a word broken across lines
    .replace(/\s*\n\s*/g, ' ')          // other line breaks are just spaces
    .replace(/[ \t]+/g, ' ').trim();
  const hm = t.match(HEADER);
  const header = hm ? (/^\s*ingredientes?/i.test(hm[0]) ? 'Ingredientes: ' : 'Ingredients: ') : '';
  t = t.replace(HEADER, '');
  // A bracket a photo read opened but never closed would swallow the rest of the list: ignore brackets then.
  const open = (t.match(/[([{]/g) || []).length, close = (t.match(/[)\]}]/g) || []).length;
  const nest = open === close;
  const out = []; let depth = 0, cur = '';
  for (const ch of t) {
    if (!nest) { if (ch === ',' || ch === ';') { out.push(cur); cur = ''; } else cur += ch; continue; }
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    if ((ch === ',' || ch === ';') && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return { header, list: out.map(s => s.trim().replace(/\.+$/, '').trim()).filter(s => norm(s)) };
}

// How many items at the end of a overlap the start of b (0 = none). Edge items may be cut.
function overlap(a, b) {
  for (let k = Math.min(a.length, b.length); k >= 1; k--) {
    let ok = true;
    for (let i = 0; i < k && ok; i++) {
      const x = norm(a[a.length - k + i]), y = norm(b[i]);
      if (similar(x, y)) continue;
      // A one-item overlap must be a real match: "salt" then "salted butter" are two items, not one cut in half.
      if (k === 1) { ok = false; break; }
      // b's first item may be the cut-off tail of a's item; a's last item may be the cut-off head of b's.
      if (i === 0 && y.length >= 3 && x.endsWith(y)) continue;
      if (i === k - 1 && x.length >= 3 && y.startsWith(x)) continue;
      ok = false;
    }
    if (ok) return k;
  }
  return 0;
}

function join(a, b, k) {
  const mid = [];
  for (let i = 0; i < k; i++) {
    const x = a[a.length - k + i], y = b[i];
    mid.push(norm(y).length > norm(x).length ? y : x);
  }
  return [...a.slice(0, a.length - k), ...mid, ...b.slice(k)];
}

// texts: the raw text of each photo. Returns one clean ingredient list.
export function mergeLabels(texts) {
  const parts = texts.map(items).filter(p => p.list.length);
  if (!parts.length) return '';
  const header = (parts.find(p => p.header) || {}).header || '';
  let chunks = parts.map(p => p.list);
  // Greedily join the pair with the biggest overlap, in whichever order fits, until none overlap.
  for (;;) {
    let best = null;
    for (let i = 0; i < chunks.length; i++) for (let j = 0; j < chunks.length; j++) {
      if (i === j) continue;
      const k = overlap(chunks[i], chunks[j]);
      if (k && (!best || k > best.k)) best = { i, j, k };
    }
    if (!best) break;
    const merged = join(chunks[best.i], chunks[best.j], best.k);
    chunks = chunks.filter((_, n) => n !== best.i && n !== best.j);
    chunks.splice(Math.min(best.i, best.j), 0, merged);
  }
  // Whatever doesn't overlap goes on the end in photo order, without repeating items already listed.
  const seen = new Set(), list = [];
  for (const c of chunks) for (const it of c) {
    const n = norm(it);
    if (seen.has(n)) continue;
    seen.add(n); list.push(it);
  }
  return header + list.join(', ') + '.';
}
