// The tag plan: what a website should send, one row per event and detail, compared with what it did send.
import { workbook } from './xlsx.js';

const HEAD = { tool: ['tool', 'platform'], property: ['property', 'measurementid', 'reportsuite', 'propertyid'], page: ['page', 'pageaddress', 'url', 'onpage'], event: ['event', 'eventname', 'hit', 'tag', 'tagname'], detail: ['detail', 'parameter', 'parametername', 'variable', 'details', 'dimension'], expected: ['expected', 'expectedvalue', 'value', 'rule'], must: ['must', 'required', 'mandatory', 'musthave'], note: ['note', 'notes', 'comment', 'comments', 'description'] };
const squash = s => String(s ?? '').toLowerCase().replace(/[\s_\-()?*]+/g, '');
const ALSO = { pagelocation: 'pageaddress', pageurl: 'pageaddress', url: 'pageaddress', pagereferrer: 'pagebefore', referrer: 'pagebefore', campaign: 'campaigntrackingcode', trackingcode: 'campaigntrackingcode', channel: 'sitesection' };
const nameKey = s => { const k = squash(s), m = k.match(/^([vc])(\d+)$/); return m ? (m[1] === 'v' ? 'eVar' : 'prop').toLowerCase() + m[2] : ALSO[k] || k; };
const like = (text, want) => new RegExp('^' + want.split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\S]*') + '$').test(text);

// Rows of text from a sheet -> events with their details. Throws a plain sentence when it can't be used.
export function readPlan(rows) {
  let at = -1, cols = {};
  for (let i = 0; i < Math.min(rows.length, 20) && at < 0; i++) {
    const c = {};
    rows[i].forEach((v, j) => { const k = Object.keys(HEAD).find(h => HEAD[h].includes(squash(v))); if (k && !(k in c)) c[k] = j; });
    if ('event' in c && ('detail' in c || 'expected' in c || Object.keys(c).length > 1 || rows[i].filter(Boolean).length === 1)) { at = i; cols = c; }
  }
  if (at < 0) throw new Error('No column called Event was found. Download the example to see the layout.');
  const events = new Map(); let last = {};
  rows.slice(at + 1).forEach((r, i) => {
    const g = k => k in cols ? String(r[cols[k]] ?? '').trim() : '';
    if (!r.some(v => String(v ?? '').trim())) return;
    let e = { tool: g('tool'), event: g('event'), page: g('page'), property: g('property') };
    // An empty event means "the same as the row above", as people write it in Excel
    if (!e.event) { if (!last.event || !g('detail')) return; e = { ...last }; }
    last = e;
    const tool = /google ?ads|adwords/i.test(e.tool) ? 'Google Ads' : /adobe|omniture/i.test(e.tool) ? 'Adobe' : /^(google.*|ga4?)$/i.test(e.tool) ? 'Google' : /facebook/i.test(e.tool) ? 'Meta' : e.tool;
    const key = [tool, e.event, e.page, e.property].join('|');
    if (!events.has(key)) events.set(key, { ...e, tool, rows: [] });
    if (g('detail')) events.get(key).rows.push({ name: g('detail'), rule: g('expected'), must: !/^(no|n|false|0|optional|x?\s*optional.*)$/i.test(g('must')), note: g('note'), line: at + i + 2 });
  });
  if (!events.size) throw new Error('The plan has headings but no events under them.');
  return [...events.values()];
}

const isNum = s => /^-?\d+(\.\d+)?$/.test(s);
export function fits(value, rule) {
  const v = String(value).trim(), r = rule.trim();
  if (!r || /^(any|filled|anything|\*)$/i.test(r)) return v !== '';
  if (/^(a )?number$/i.test(r)) return isNum(v);
  const m = r.match(/^(>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$/);
  if (m) return isNum(v) && ({ '>': +v > +m[2], '<': +v < +m[2], '>=': +v >= +m[2], '<=': +v <= +m[2] })[m[1]];
  return r.split('|').map(x => x.trim()).filter(Boolean).some(x => v === x || (x.includes('*') && like(v, x)) || (isNum(v) && isNum(x) && !/^-?0\d/.test(v + ' ' + x) && !/^-?0\d/.test(x) && +v === +x));
}
export const inWords = rule => { const r = rule.trim(); return !r || /^(any|filled|anything|\*)$/i.test(r) ? 'any value' : /^(a )?number$/i.test(r) ? 'a number' : /^[<>]/.test(r) ? r.replace(/^>=/, 'at least ').replace(/^<=/, 'at most ').replace(/^>/, 'more than ').replace(/^</, 'less than ').replace(/  +/, ' ') : r.split('|').map(x => x.trim()).join(' or '); };

// name -> values. A product detail has one value per product, so that each product is checked.
function valuesOf(h) {
  const m = new Map();
  for (const o of [h.page, h.details, h.vars, h.context, h.user, h.visit]) for (const [k, v] of Object.entries(o)) if (!m.has(nameKey(k))) m.set(nameKey(k), [v]);
  for (const k of new Set(h.items.flatMap(Object.keys))) if (!m.has(nameKey(k))) m.set(nameKey(k), h.items.map(it => it[k]));
  return m;
}
const where = (h, page) => { const a = h.page['Page address'] || ''; let p = a; try { p = new URL(a).pathname; } catch { /* as it is */ } return page.includes('*') ? like(p, page) || like(a, page) : page === '/' ? p === '/' : a.includes(page); };

export function judge(plan, hits) {
  const read = hits.filter(h => !h.unread), vals = new Map(), known = new Set();
  const named = (h, e) => (!e.tool || e.tool.toLowerCase() === h.tool.toLowerCase()) && (h.event === e.event || (e.event.includes('*') && like(h.event, e.event)));
  const events = plan.map(e => {
    const mine = read.filter(h => { if (!named(h, e)) return false; known.add(h); return (!e.page || where(h, e.page)) && (!e.property || h.ids.includes(e.property)); }), wrong = [];
    for (const r of e.rows) {
      const add = (kind, got, n) => { const old = wrong.find(w => w.row === r && w.kind === kind && w.got === got); if (old) { if (!old.ns.includes(n)) old.ns.push(n); } else wrong.push({ row: r, kind, got, ns: [n] }); };
      for (const h of mine) {
        if (!vals.has(h)) vals.set(h, valuesOf(h));
        const got = vals.get(h).get(nameKey(r.name));
        if (!got || got.some(v => v == null || v === '')) { if (r.must) add('missing', '', h.n); if (!got) continue; }
        for (const v of got) if (v != null && v !== '' && !fits(v, r.rule)) add('value', String(v), h.n);
      }
    }
    return { ...e, seen: mine.map(h => h.n), wrong };
  });
  const extra = new Map();
  const planned = new Set(plan.map(e => e.tool.toLowerCase())), any = planned.has('');
  // A tool the plan never mentions is not a surprise, only its own events are
  for (const h of read) if (!known.has(h) && (any ? !h.ad || planned.has(h.tool.toLowerCase()) : planned.has(h.tool.toLowerCase()))) { const k = h.tool + '|' + h.event; if (!extra.has(k)) extra.set(k, { tool: h.tool, event: h.event, ns: [] }); extra.get(k).ns.push(h.n); }
  // "addToCart" came where "add_to_cart" was planned
  for (const e of events) if (!e.seen.length) e.near = [...extra.values()].find(x => (!e.tool || x.tool.toLowerCase() === e.tool.toLowerCase()) && squash(x.event) === squash(e.event))?.event;
  return { events, extra: [...extra.values()] };
}
export const saysWrong = w => w.kind === 'missing' ? `${w.row.name} is missing` : `${w.row.name} is “${w.got.length > 60 ? w.got.slice(0, 60) + '…' : w.got}”, expected ${inWords(w.row.rule)}`;

const TOP = ['Tool', 'Page', 'Event', 'Detail', 'Expected', 'Must', 'Note'];
const HELP = [['Column', 'What to write'], ['Tool', 'Google, Adobe, Amplitude, Meta or any other name TagWeft shows. Empty means any of them.'], ['Page', 'Only check on these pages: part of the address, such as /product. Empty means every page. / means the home page only.'], ['Event', 'The name as TagWeft shows it, such as add_to_cart, Page view, or Link: Add to bag. A * stands for anything: Link: *'], ['Detail', 'The name of the detail, such as value, item_id, eVar5, prop3 or events. Leave Event empty to add another detail to the event above. Leave Detail empty to only check that the event is sent.'], ['Expected', 'Empty: any value.  number: any number.  >0: more than 0.  INR: exactly this.  home | list | product: one of these.  /shop/*: starts with this.  *event12*: has this in it.'], ['Must', 'yes: must be there (also when empty).  no: may be left out, but is checked when it is there.'], ['Note', 'For yourself. It is shown beside a problem.'], ['Property', 'You can add this column to check only one property or report suite.']];
const file = rows => workbook([{ name: 'Tag plan', rows: [TOP, ...rows], widths: [10, 16, 26, 26, 34, 8, 44] }, { name: 'How to fill it', rows: HELP, widths: [14, 120] }]);
export const example = () => file([
  ['Google', '', 'page_view', 'page_type', 'home | list | product | checkout | thanks', 'yes', 'Every page'],
  ['Google', '', 'add_to_cart', 'currency', 'INR', 'yes', ''], ['', '', '', 'value', '>0', 'yes', ''], ['', '', '', 'item_id', '', 'yes', 'Checked for every product'], ['', '', '', 'coupon', '', 'no', ''],
  ['Google', '', 'purchase', 'transaction_id', '', 'yes', 'The order number'], ['', '', '', 'value', 'number', 'yes', ''],
  ['Adobe', '/product', 'Page view', 'Page name', 'product*', 'yes', ''], ['', '', '', 'events', '*prodView*', 'yes', ''], ['', '', '', 'eVar5', '', 'yes', ''],
  ['Adobe', '', 'Link: Add to bag', 'events', '*scAdd*', 'yes', '']]);
// A first plan from what was just seen: only names and simple rules, for a person to go through.
export function planFrom(hits) {
  const by = new Map();
  for (const h of hits) if (!h.unread) { const k = h.tool + '|' + h.event; if (!by.has(k)) by.set(k, []); by.get(k).push(h); }
  const rows = [];
  for (const l of by.values()) {
    const names = new Map();
    for (const h of l) {
      const page = h.page['Page name'] ? { 'Page name': h.page['Page name'] } : {}, prod = {};
      for (const it of h.items) for (const [k, v] of Object.entries(it)) (prod[k] ||= []).push(v);
      for (const [k, v] of [...Object.entries({ ...page, ...h.details, ...h.vars, ...h.context }).map(([k, v]) => [k, [v]]), ...Object.entries(prod)]) { if (!names.has(k)) names.set(k, { in: 0, all: [] }); const o = names.get(k); if (!(k in prod) || v.length === h.items.length) o.in++; o.all.push(...v); }
    }
    const list = [...names]; if (!list.length) list.push(['', null]);
    list.forEach(([k, o], i) => rows.push([i ? '' : l[0].tool, '', i ? '' : l[0].event, k, !o ? '' : /^currency$/i.test(k) && new Set(o.all).size === 1 ? o.all[0] : /^(value|price|quantity|tax|shipping|total price|order total)$/i.test(k) && o.all.every(isNum) ? 'number' : '', o && o.in < l.length ? 'no' : 'yes', o ? 'Seen: ' + String(o.all[0]).slice(0, 80) : '']));
  }
  return file(rows);
}
export const results = r => workbook([{ name: 'Tag plan result', widths: [14, 10, 28, 26, 34, 40, 20, 40], rows: [['Result', 'Tool', 'Event', 'Detail', 'Expected', 'Found', 'Hits', 'Note'], ...r.events.flatMap(e => !e.seen.length ? [['Not seen', e.tool, e.event, '', '', e.near ? `“${e.near}” came instead` : '', '', '']] : e.rows.length ? e.rows.flatMap(d => { const w = e.wrong.filter(x => x.row === d); return w.length ? w.map(x => ['Wrong', e.tool, e.event, d.name, inWords(d.rule), x.kind === 'missing' ? 'Missing' : x.got, x.ns.join(', '), d.note]) : [['Right', e.tool, e.event, d.name, inWords(d.rule), '', e.seen.join(', '), d.note]]; }) : [['Right', e.tool, e.event, '', '', '', e.seen.join(', '), '']]), ...r.extra.map(x => ['Not in plan', x.tool, x.event, '', '', '', x.ns.join(', '), ''])] }]);

/* ---------- Reading files ---------- */
function csv(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows = [[]]; let s = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { s += '"'; i++; } else q = false; } else s += c; }
    else if (c === '"' && !s) q = true;
    else if (c === sep) { rows.at(-1).push(s); s = ''; }
    else if (c === '\n') { rows.at(-1).push(s.replace(/\r$/, '')); s = ''; rows.push([]); }
    else s += c;
  }
  rows.at(-1).push(s);
  return rows;
}
async function unzip(buf) {
  const b = new Uint8Array(buf), d = new DataView(buf); let e = b.length - 22;
  while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This is not an Excel file that can be read. Save it as .xlsx or .csv.');
  const out = {}; let p = d.getUint32(e + 16, true);
  for (let i = d.getUint16(e + 10, true); i--;) {
    const how = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), n = d.getUint16(p + 28, true), at = d.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + n));
    const from = at + 30 + d.getUint16(at + 26, true) + d.getUint16(at + 28, true), part = b.subarray(from, from + size);
    out[name] = async () => new TextDecoder().decode(how ? await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : part);
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return out;
}
async function sheets(buf) {
  const z = await unzip(buf), xml = async n => n in z ? new DOMParser().parseFromString(await z[n](), 'application/xml') : null, all = (n, t) => [...n.getElementsByTagNameNS('*', t)];
  const words = s => all(s, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const shared = await xml('xl/sharedStrings.xml'), strings = shared ? all(shared, 'si').map(words) : [];
  const list = Object.keys(z).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), out = [];
  for (const n of list) out.push(all(await xml(n), 'row').slice(0, 5000).map(r => {
    const cells = [];
    all(r, 'c').forEach((c, i) => {
      const ref = c.getAttribute('r')?.match(/^[A-Z]+/)?.[0], j = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : i, t = c.getAttribute('t'), v = all(c, 'v')[0]?.textContent ?? '';
      if (j < 100) cells[j] = t === 's' ? strings[+v] ?? '' : t === 'inlineStr' ? words(c) : t === 'b' ? (v === '1' ? 'yes' : 'no') : t === 'e' ? '' : v;
    });
    return Array.from(cells, x => x ?? '');
  }));
  return out;
}
export async function loadPlan(f) {
  if (f.size > 10e6) throw new Error('This file is too big. A tag plan should be under 10 MB.');
  const buf = await f.arrayBuffer();
  if (/\.(csv|txt|tsv)$/i.test(f.name)) { const rows = csv(new TextDecoder().decode(buf)).slice(0, 5000); return { rows, plan: readPlan(rows) }; }
  let why;
  for (const rows of await sheets(buf)) try { return { rows, plan: readPlan(rows) }; } catch (e) { why ||= e; }
  throw why || new Error('The file has no sheets.');
}
