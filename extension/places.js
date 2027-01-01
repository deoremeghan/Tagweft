// Tests that a site keeps in a place of its own. The person names one running test, TagWeft finds it and reads that place from then on.

// Runs inside the page, only when the person presses Find. Plain data only, never a getter, and it stops by itself.
export function findInPage(q) {
  const w = window, out = [], seen = new Set(), line = [], end = performance.now() + 900; q = q.toLowerCase(); let n = 0;
  const bq = q.replace(/[^a-z0-9]+/g, ''), has = s => { s = String(s).toLowerCase(); return s.includes(q) || (!!bq && s.replace(/[^a-z0-9]+/g, '').includes(bq)); }, plain = v => v == null || typeof v === 'object' || typeof v === 'function' || typeof v === 'symbol' ? null : String(v);
  const keys = o => { const l = []; for (const k of Object.getOwnPropertyNames(o).slice(0, 4000)) { const d = Object.getOwnPropertyDescriptor(o, k); if (d && 'value' in d && typeof d.value !== 'function' && !(Array.isArray(o) && k === 'length')) l.push([k, d.value]); } return l; };
  const near = o => Object.fromEntries(keys(o).map(([k, v]) => [k, plain(v)]).filter(([, v]) => v != null).slice(0, 25).map(([k, v]) => [k, v.slice(0, 200)]));
  const put = x => { if (out.length < 200) out.push(x); };
  // Stored text comes first: there is little of it, and it is often where a test is kept
  const text = (kind, name, v) => {
    if (v == null) return; let j; if (/^\s*[[{]/.test(v)) try { j = JSON.parse(v); } catch { /* ordinary text */ }
    if (j && typeof j === 'object') { if (has(name) || has(v)) line.push([kind, [name], j]); } else if (has(name) || has(v)) put({ kind, path: [name], value: v.slice(0, 4000) });
  };
  for (const [kind, s] of [['local', 'localStorage'], ['session', 'sessionStorage']]) try { const box = w[s]; for (let i = 0; i < Math.min(box.length, 500); i++) text(kind, box.key(i), box.getItem(box.key(i))); } catch { /* switched off */ }
  try { for (const c of document.cookie.split('; ')) { const i = c.indexOf('='); let v = c.slice(i + 1); try { v = decodeURIComponent(v); } catch { /* as it is */ } if (i > 0) text('cookie', c.slice(0, i), v); } } catch { /* not allowed here */ }
  for (const [k, v] of keys(w)) { if (v && typeof v === 'object') line.push(['page', [k], v]); else if (plain(v) != null && (has(k) || has(v))) put({ kind: 'page', path: [k], value: plain(v).slice(0, 4000) }); }
  for (let at = 0; at < line.length && n < 400000 && (n % 500 || performance.now() < end); at++, n++) {
    const [kind, path, o] = line[at]; line[at] = null;
    try {
      if (o === w || o instanceof Node || o instanceof CSSRule || seen.has(o)) continue; seen.add(o);
      for (const [k, v] of keys(o)) {
        const s = plain(v), p = [...path, k];
        if (s != null) { if (has(s) || has(k)) put({ kind, path: p, value: s.slice(0, 4000), key: has(k) && !has(s), near: near(o) }); }
        else if (v) { if (has(k)) put({ kind, path: p, value: '', key: true, inside: near(v) }); if (path.length < 10) line.push([kind, p, v]); }
      }
    } catch { /* this part cannot be read */ }
  }
  let code = '';
  for (const e of document.scripts) if (!e.src) { const i = e.textContent.toLowerCase().indexOf(q); if (i >= 0) { code = e.textContent.slice(Math.max(0, i - 60), i + 140); break; } }
  return { found: out, code };
}

// Runs inside the page for a remembered place. * stands for every entry.
export function readPlaces(rules) {
  const w = window, own = (o, k) => { const d = o && typeof o === 'object' ? Object.getOwnPropertyDescriptor(o, k) : null; return d && 'value' in d ? d.value : undefined; };
  const open = s => { if (typeof s !== 'string' || !/^\s*[[{]/.test(s)) return s; try { return JSON.parse(s); } catch { return s; } };
  return rules.map(r => {
    try {
      const [first, ...rest] = r.path; let root;
      if (r.kind === 'page') root = own(w, first);
      else if (r.kind === 'cookie') { const c = document.cookie.split('; ').find(x => x.startsWith(first + '=')); let v = c?.slice(first.length + 1); try { v = decodeURIComponent(v); } catch { /* as it is */ } root = c ? open(v) : undefined; }
      else root = open(w[r.kind === 'local' ? 'localStorage' : 'sessionStorage'].getItem(first));
      let l = [[first, root]];
      for (const k of rest) l = l.flatMap(([, v]) => !v || typeof v !== 'object' ? [] : k === '*' ? Object.getOwnPropertyNames(v).filter(x => !(Array.isArray(v) && x === 'length')).slice(0, 300).map(x => [x, own(v, x)]) : [[k, own(v, k)]]).slice(0, 300);
      return l.filter(([, v]) => v != null).map(([k, v]) => {
        if (typeof v !== 'object') return { key: k, value: String(v).slice(0, 4000) };
        return { key: k, fields: Object.fromEntries(Object.getOwnPropertyNames(v).slice(0, 300).map(x => [x, own(v, x)]).filter(([, y]) => y != null && typeof y !== 'object' && typeof y !== 'function').map(([x, y]) => [x, String(y).slice(0, 300)])) };
      });
    } catch { return []; }
  });
}

// The same for a data layer entry, which TagWeft already holds
export function readEntry(path, value) {
  let l = [['', value]];
  for (const k of path) l = l.flatMap(([, v]) => !v || typeof v !== 'object' ? [] : k === '*' ? Object.entries(v).slice(0, 300) : Object.hasOwn(v, k) ? [[k, v[k]]] : []);
  return l.filter(([, v]) => v != null).map(([k, v]) => typeof v === 'object' ? { key: k, fields: Object.fromEntries(Object.entries(v).filter(([, y]) => y != null && typeof y !== 'object').map(([x, y]) => [x, String(y)])) } : { key: k, value: String(v) });
}

export const BETWEEN = ['|', ',', ';', '~', '&', ' '], SPLIT = [':', '=', '~', '-', '_', ',', '|', ' '];
const VERSION = /split|varia|version|bucket|^arm$|group|treatment|cohort|recipe/i, NAME = /name|label|title|campaign|experience|experiment|test|^key$|^id$/i;
// A first guess at how the place is written, for the person to check in the preview
export function guess(place, q) {
  q = q.toLowerCase(); const star = p => p.map((k, i) => i && /^\d+$/.test(k) ? '*' : k);
  if (place.kind !== 'hit') {
    const p = place.path, up = p.slice(0, -1);
    const ver = o => Object.keys(o || {}).find(k => VERSION.test(k));
    if (place.inside && ver(place.inside)) return { mode: 'fields', path: [...star(up), '*'], name: '(key)', ver: ver(place.inside) };
    if (place.near && !place.key && p.length > 1) { const k = p.at(-1), v = Object.keys(place.near).find(x => x !== k && VERSION.test(x)); if (v) return { mode: 'fields', path: star(up), name: k, ver: v }; }
    if (place.near && place.key && p.length > 1) return { mode: 'map', path: star(up) };
  }
  const s = place.value || '', between = ['|', ';', ',', '~'].find(b => s.split(b).filter(x => x.trim()).length > 1 && !(b === ',' && s.split(b).length === 2 && !s.split(b)[1].match(/[:=]/) && !/[:=]/.test(s))) || '';
  const one = (between ? s.split(between) : [s]).find(x => x.toLowerCase().includes(q)) || s, at = one.toLowerCase().indexOf(q) + q.length, rest = one.slice(Math.max(0, at));
  const split = SPLIT.find(x => x !== between && x !== ' ' && rest.includes(x)) || '';
  return { mode: 'text', path: star(place.path), between, split };
}
// What a place says, as tests: { name, id, vname }
export function testsIn(rule, got) {
  const out = [], put = (name, v) => { name = String(name ?? '').trim(); if (!name || name.length > 300) return; const m = /^(.*\D)[_ -](\d{4,})$/.exec(name); out.push({ p: rule.product || '', by: rule.label, id: m ? m[2] : /^\d+$/.test(name) ? name : '', name: m ? m[1] : /^\d+$/.test(name) ? '' : name, vid: '', vname: String(v ?? '').trim().slice(0, 300) || 'Seen, version not named' }); };
  for (const x of got) {
    if (rule.mode === 'fields') { if (x.fields) put(rule.name === '(key)' ? x.key : x.fields[rule.name], x.fields[rule.ver]); }
    else if (rule.mode === 'map') { for (const [k, v] of Object.entries(x.fields || {})) put(k, v); }
    else if (x.value != null) for (const t of rule.between ? x.value.split(rule.between) : [x.value]) { const i = rule.split ? t.lastIndexOf(rule.split) : -1; if (i > 0) put(t.slice(0, i), t.slice(i + rule.split.length)); else put(t, ''); }
  }
  return out.slice(0, 300);
}
// A hit's own values, under the names shown in the table and, if not shown there, as sent
export function hitFields(h) {
  const o = { ...h.page, ...h.details, ...h.vars, ...h.context };
  h.items.forEach(it => { for (const [k, v] of Object.entries(it)) o[k] ??= v; });
  for (const [k, v] of h.raw) if (!(k in o) && !Object.values(o).includes(v)) o[`${k} (as sent)`] = v;
  return o;
}
const clean = (v, n = 200) => typeof v === 'string' ? v.slice(0, n) : '';
export const goodRule = r => r && ['hit', 'layer', 'page', 'local', 'session', 'cookie'].includes(r.kind) && ['text', 'fields', 'map'].includes(r.mode) && Array.isArray(r.path) && r.path.length && r.path.length < 14 && r.host ? { host: clean(r.host), kind: r.kind, tool: clean(r.tool), mode: r.mode, path: r.path.map(x => clean(String(x))), between: clean(r.between, 3), split: clean(r.split, 3), name: clean(r.name), ver: clean(r.ver), label: clean(r.label), product: clean(r.product, 60) } : null;
