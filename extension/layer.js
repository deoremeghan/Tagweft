// The data layer: what the page handed over. It is only read, never changed.

// Runs inside the page. `known` says what was read last time, so an unchanged list costs almost nothing.
export function pageLayers(known) {
  let left = 6000;
  const clean = (v, deep, up) => {
    if (--left < 0) return '(too much to show)';
    if (v === null || typeof v === 'number' || typeof v === 'boolean') return v;
    if (typeof v === 'string') return v.length > 2000 ? v.slice(0, 2000) + '…' : v;
    if (typeof v === 'function') return '(function)';
    if (typeof v !== 'object') return v === undefined ? '(undefined)' : String(v);
    if (typeof v.nodeType === 'number' && v.nodeName) return `(${String(v.nodeName).toLowerCase()} on the page)`;
    if (v === window || deep > 8) return '(object)';
    if (up.includes(v)) return '(same object again)';
    if (v instanceof Date) return String(v);
    const to = [...up, v];
    if (Array.isArray(v) || Object.prototype.toString.call(v) === '[object Arguments]') return Array.from(v).slice(0, 100).map(x => clean(x, deep + 1, to));
    const o = {};
    for (const k of Object.keys(v).slice(0, 200)) { try { o[k] = clean(v[k], deep + 1, to); } catch { o[k] = '(not readable)'; } }
    return o;
  };
  const out = {}, names = new Set(['dataLayer', 'adobeDataLayer']);
  for (const s of document.scripts) { try { const u = new URL(s.src), l = u.searchParams.get('l'); if (l && /\/(gtm|gtag\/js|js)/.test(u.pathname)) names.add(l); } catch { /* no address */ } }
  for (const n of names) {
    const a = window[n];
    if (!Array.isArray(a)) continue;
    const all = a.slice(-300), last = all.length ? JSON.stringify(clean(all[all.length - 1], 0, [])) : '';
    if (known[n] && known[n].size === a.length && known[n].last === last) continue;
    left = 40000;
    out[n] = { list: true, size: a.length, last, all: all.map(x => JSON.stringify(clean(x, 0, []))) };
  }
  for (const n of ['digitalData', 'utag_data']) {
    const v = window[n];
    if (!v || typeof v !== 'object') continue;
    left = 6000;
    const s = JSON.stringify(clean(v, 0, []));
    if (known[n]?.last !== s) out[n] = { list: false, last: s, all: [s] };
  }
  return out;
}

// What was added since last time. Tag Manager drops the oldest ones from a long list, so the two may overlap anywhere.
export function added(before, now) {
  // Tag Manager writes notes into entries it has handled: those are the same entries, not new ones
  const eq = (x, y) => x === y || (x.endsWith('}') && x.length > 2 && !!y?.startsWith(x.slice(0, -1) + ','));
  if (now.length >= before.length) { const same = before.filter((x, i) => eq(x, now[i])).length; if (same >= before.length - 3 && same * 2 > before.length) return now.slice(before.length); }
  for (let s = 0; s <= before.length; s++) {
    const n = before.length - s;
    if (n <= now.length && before.slice(s).every((x, i) => eq(x, now[i]))) return now.slice(n);
  }
  return now;
}
export function flatten(v, at = '', out = {}) {
  if (v && typeof v === 'object') {
    const e = Object.entries(v);
    if (!e.length && at) out[at] = Array.isArray(v) ? '(empty list)' : '(empty)';
    for (const [k, x] of e) flatten(x, at ? `${at}.${k}` : k, out);
  } else out[at || 'value'] = String(v);
  return out;
}
export function titleOf(v) {
  if (Array.isArray(v)) return v.filter(x => typeof x === 'string').slice(0, 3).join(' ') || 'list';
  if (v && typeof v === 'object') { if (v.event) return typeof v.event === 'string' ? v.event : 'event'; const k = Object.keys(v); return k.slice(0, 4).join(', ') + (k.length > 4 ? ` and ${k.length - 4} more` : '') || 'empty'; }
  return String(v);
}
// Only what is different, for an object that is changed in place
export function changes(before, now) {
  const a = flatten(JSON.parse(before)), b = flatten(JSON.parse(now)), out = {};
  for (const [k, v] of Object.entries(b)) if (a[k] !== v) out[k] = v;
  for (const k of Object.keys(a)) if (!(k in b)) out[k] = '(removed)';
  return out;
}
