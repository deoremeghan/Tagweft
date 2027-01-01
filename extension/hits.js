// Reads raw Google and Adobe hits into plain names, and checks them. No network, no page access.
import { isClassic, isEdge, parseClassic, parseEdge, checkAdobe } from './adobe.js';
import { vendorOf, parseVendor, idName, fullName } from './vendors.js';
const PAGE = { dl: 'Page address', dt: 'Page title', dr: 'Page before' };
const VISIT = { gcs: 'Consent', cid: 'Visitor ID', uid: 'User ID', sid: 'Session ID', sct: 'Session number', seg: 'Engaged session', _ss: 'Session start', _fv: 'First visit', _et: 'Engaged time (ms)', ul: 'Language', sr: 'Screen size', tt: 'Traffic type', _dbg: 'Debug mode' };
const ITEM = { id: 'item_id', nm: 'item_name', br: 'item_brand', ca: 'item_category', c2: 'item_category2', c3: 'item_category3', c4: 'item_category4', c5: 'item_category5', va: 'item_variant', pr: 'price', qt: 'quantity', ds: 'discount', cp: 'coupon', ln: 'item_list_name', li: 'item_list_id', lp: 'index', af: 'affiliation', lo: 'location_id', pi: 'promotion_id', pn: 'promotion_name', cn: 'creative_name', cs: 'creative_slot' };
const CONSENT = { G111: 'Analytics yes, ads yes', G101: 'Analytics yes, ads no', G110: 'Analytics no, ads yes', G100: 'Analytics no, ads no' };

export function isHit(url, own) {
  const u = new URL(url);
  if (isClassic(u) || isEdge(u)) return 'Adobe';
  return /\/g\/(s\/)?collect$/.test(u.pathname) && u.hostname !== 'stats.g.doubleclick.net' && /^G-/.test(u.searchParams.get('tid') || '') ? 'Google' : vendorOf(u, own);
}

function readItem(s) {
  const it = {}, own = {};
  // Parts are split by one ~; a ~ inside a value is sent as ~~
  for (const p of s.replace(/~~/g, '\u0001').split('~').map(x => x.replace(/\u0001/g, '~'))) {
    const c = p.slice(0, 2), v = p.slice(2);
    if (ITEM[c]) it[ITEM[c]] = v;
    else if (/^k\d/.test(c)) own[c[1]] = v;
    else if (/^v\d/.test(c) && own[c[1]]) it[own[c[1]]] = v;
  }
  return it;
}

export function parseHit(url, body = '', sorted = false, own = []) {
  const u = new URL(url), out = [];
  if (isClassic(u)) return parseClassic(u, body, sorted);
  if (isEdge(u)) return parseEdge(u, body);
  if (isHit(url) !== 'Google') return parseVendor(u, body, own);
  const lines = body.split(/\r?\n/).filter(l => l.trim());
  for (const line of lines.length ? lines : ['']) {
    const q = new URLSearchParams(u.search);
    for (const [k, v] of new URLSearchParams(line)) q.set(k, v);
    const h = { tool: 'Google', vars: {}, context: {}, id: q.get('tid'), ids: [q.get('tid')], event: q.get('en') || '(no name)', page: {}, details: {}, visit: {}, user: {}, items: [], raw: [...q] };
    for (const [k, v] of q) {
      if (PAGE[k]) h.page[PAGE[k]] = v;
      else if (k === 'gcs') h.visit.Consent = CONSENT[v] || v;
      else if (VISIT[k]) h.visit[VISIT[k]] = v;
      else if (/^epn?\./.test(k)) h.details[k.replace(/^epn?\./, '')] = v;
      else if (/^upn?\./.test(k)) h.user[k.replace(/^upn?\./, '')] = v;
      else if (k === 'cu') h.details.currency = v;
      else if (/^pr\d+$/.test(k)) h.items.push(readItem(v));
    }
    out.push(h);
  }
  return out;
}

// A page view that leaves this long after the page opened is called late
export const LATE = 3000;
const MONEY = ['value', 'currency'];
const NEEDS = { purchase: ['transaction_id', ...MONEY], refund: ['transaction_id', ...MONEY], add_to_cart: MONEY, remove_from_cart: MONEY, view_cart: MONEY, view_item: MONEY, begin_checkout: MONEY, add_shipping_info: MONEY, add_payment_info: MONEY, add_to_wishlist: MONEY };
const PRODUCTS = new Set(['purchase', 'add_to_cart', 'remove_from_cart', 'view_cart', 'view_item', 'view_item_list', 'select_item', 'begin_checkout', 'add_shipping_info', 'add_payment_info', 'add_to_wishlist']);
// Bounded on purpose: an open-ended pattern takes seconds on the very long values some sites send
const EMAIL = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){0,4}\.[a-z]{2,24}/i;
const hasMail = v => { const t = String(v); if (t.includes('@') && EMAIL.test(t)) return true; if (!/%(?:25)*40/.test(t)) return false; const p = plain(t); return p.includes('@') && EMAIL.test(p); };
const plain = v => { try { return decodeURIComponent(v); } catch { return v; } };
const same = h => JSON.stringify([h.details, h.items, h.page, h.vars, h.context]);

export function check(hits) {
  const out = [], seen = new Map(), orders = new Map(), views = new Map(), opened = new Set();
  for (const h of hits) {
    if (h.first) views.clear();   // a new page load
    const add = (level, title, why) => out.push({ level, title, why, n: h.n });
    if (h.state === 'blocked') add('bad', `${h.event} did not reach ${h.tool}`, 'Something in this browser stopped it, often an ad blocker.');
    let order;
    if (h.tool === 'Adobe') order = checkAdobe(h, add);
    else if (h.tool === 'Meta') { if (h.event === 'Purchase') for (const k of MONEY) if (!h.details[k]) add('bad', `Meta Purchase has no ${k}`, 'Meta needs this to report sales.'); }
    else if (h.tool === 'Google') {
    for (const k of NEEDS[h.event] || []) if (!h.details[k]) add('bad', `${h.event} has no ${k}`, k === 'transaction_id' ? 'Without an order number, Google cannot remove repeated purchases.' : 'Google needs this to report money correctly.');
    if (h.details.value && isNaN(Number(h.details.value))) add('bad', `${h.event}: value is not a number`, `It says “${h.details.value}”.`);
    if (h.details.currency && !/^[A-Z]{3}$/.test(h.details.currency)) add('bad', `${h.event}: currency is not right`, `It says “${h.details.currency}”. It should be three capital letters, such as INR.`);
    if (PRODUCTS.has(h.event) && !h.items.length) add('bad', `${h.event} has no products`, 'Product reports will miss this hit.');
    h.items.forEach((it, i) => { if (!it.item_id && !it.item_name) add('bad', `${h.event}: product ${i + 1} has no ID or name`, 'Google needs at least one of the two.'); });
    if (h.event.length > 40) add('bad', 'An event name is too long', `“${h.event}” has ${h.event.length} letters. Google allows 40.`);
    else if (h.event !== '(no name)' && !/^[a-z]\w*$/i.test(h.event)) add('warn', `Odd event name: ${h.event}`, 'Use only letters, numbers and _, starting with a letter.');
    for (const [k, v] of Object.entries(h.details)) if (v.length > 100 && !/^page_|^link_url$/.test(k)) add('warn', `${h.event}: ${k} is too long`, `It has ${v.length} letters. Standard Google Analytics keeps the first 100.`);
    order = h.event === 'purchase' && h.details.transaction_id;
    }
    const mail = h.raw.find(([, v]) => hasMail(v));
    if (mail) add('bad', 'An email address is being sent', `Found in “${PAGE[mail[0]] || (/^pr\d/.test(mail[0]) ? 'Products' : h.tool !== 'Google' && h.tool !== 'Adobe' ? mail[0] : h.tool === 'Adobe' ? ({ g: 'Page address', r: 'Page before' }[mail[0]] || mail[0].replace(/^v(?=\d)/, 'eVar').replace(/^c(?=\d)/, 'prop')) : mail[0].replace(/^[eu]pn?\./, ''))}”. ${h.tool !== 'Google' ? 'Personal data should not go to analytics unless your privacy rules allow it.' : 'Google does not allow personal data.'}`);
    if (order) order = `${h.tool}|${h.id}|${order}`;
    const key = `${h.id}|${h.event}|${same(h)}`, before = seen.get(key);
    if (order && orders.has(order)) add('bad', `Order ${h.details.transaction_id || h.details.purchaseID} was sent twice`, `The same order is in hit ${orders.get(order)}.`);
    else if (before && h.at - before.at < 1000) add('warn', `${h.event} was sent twice`, h.at - before.at < 1 ? `Same details as hit ${before.n}, sent together.` : `Same details as hit ${before.n}, ${Math.round(h.at - before.at)} ms apart.`);
    // Only the first page view of a page can be late; later ones come from moving around inside it
    if (/^page[_ ]view$/i.test(h.event) && h.since != null && !opened.has(`${h.load}|${h.tool}|${h.id}`)) {
      opened.add(`${h.load}|${h.tool}|${h.id}`);
      if (h.since >= LATE) { add('warn', 'The page view was sent late', `It left ${secs(h.since)} after the page opened. Visitors who leave before that are not counted. This can be normal if the site waits for cookie consent.`); out.at(-1).late = true; }
    }
    if (/^page[_ ]view$/i.test(h.event) && h.page['Page address']) {
      const last = views.get(h.tool + h.id);
      if (last && last.page['Page address'] === h.page['Page address'] && same(last) !== same(h)) add('warn', 'One page view was sent twice', `Hit ${last.n} is also a page view of this page, with other details. The page may be counted twice.${h.tool === 'Google' ? ' Often one comes from the website and one from Enhanced measurement in Google Analytics.' : ''}`);
      views.set(h.tool + h.id, h);
    }
    if (order && !orders.has(order)) orders.set(order, h.n);
    seen.set(key, h);
  }
  return out;
}

const products = h => Object.assign({}, ...h.items.map((it, i) => Object.fromEntries(Object.entries(it).map(([k, v]) => [h.items.length > 1 ? `${i + 1}. ${k}` : k, v]))));
// In the table a list page would need two rows per product. One row per detail holds them all instead, one product on each line.
const packed = h => {
  const l = h.items; if (!l.length) return {};
  const o = { 'Number of products': String(l.length) };
  for (const k of new Set(l.flatMap(Object.keys))) o[k] = l.map(it => String(it[k] ?? '–').replace(/[\r\n]+/g, ' ')).join('\n');
  return o;
};
const only = (o, test) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => test(k)));
const isList = k => /^list\d$/.test(k);
const secs = ms => `${(ms / 1000).toFixed(1)} s`;
// The time on the clock when the hit left the page, such as 10:15:32
export const clock = (t, ms) => { const d = new Date(t), p = (n, l = 2) => String(n).padStart(l, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${ms ? '.' + p(d.getMilliseconds(), 3) : ''}`; };
const timing = h => h.t ? { 'Captured at': clock(h.t, true), ...(h.since == null ? {} : { 'After page opened': secs(h.since) }), 'Since first hit': secs(h.at), ...(h.took == null ? {} : { 'Answer took': `${Math.round(h.took)} ms` }) } : {};
export const GROUPS = [['Page', h => h.page], ['Event details', h => h.details], ['List variables', h => only(h.vars, isList)], ['eVars and props', h => only(h.vars, k => !isList(k))], ['Context data', h => h.context], ['Products', products], ['About the visitor', h => h.user], ['Visit', h => h.visit], ['Experiments', h => h.tests || {}], ['Timing', timing], ['Sending', h => ({ Tool: fullName(h.tool) + (h.sdk ? ' (Web SDK)' : ''), ...(h.id ? { [h.sdk ? 'Datastream' : idName(h.tool)]: h.id } : {}), 'Sent to': h.host, Result: { sent: 'Received', blocked: 'Blocked', unsure: 'Not confirmed', waiting: 'Waiting' }[h.state] + (h.status ? ` (${h.status})` : '') })]];
// Rows for the table and for Excel: [group, name, values per hit]
export function table(hits) {
  const rows = [];
  for (const [g, get] of GROUPS) {
    const got = hits.map(g === 'Products' ? packed : get), keys = [...new Set([...got.flatMap(Object.keys), ...(g === 'eVars and props' ? hits.flatMap(h => Object.keys(h.sentAs || {}).filter(k => /^(eVar|prop|hier)\d/.test(k))) : []), ...(g === 'List variables' ? hits.flatMap(h => Object.keys(h.sentAs || {}).filter(isList)) : [])])];
    // Said openly: an Adobe hit without lists is common, and a missing row would look like a fault in TagWeft
    if (g === 'List variables' && !keys.length && hits.some(h => h.tool === 'Adobe')) keys.push('list1 to list3');
    if (g === 'eVars and props' || g === 'List variables') keys.sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
    for (const k of keys) rows.push([g, k, got.map(o => o[k])]);
  }
  return rows;
}
// A whole hit as text: one line per detail, name and value with a tab between, so it also pastes into Excel as two columns.
export const asText = h => [['Event', h.event], ...GROUPS.flatMap(([, get]) => Object.entries(get(h)))].map(([k, v]) => `${k}\t${String(v).replace(/[\t\r\n]+/g, ' ')}`).join('\n');
export const asSent = h => h.url + (h.body ? '\n\n' + h.body : '');
// CSV with one row per hit, ready to filter or pivot. Text that a spreadsheet could run as a formula gets a ' in front.
export function asCsv(hits, label = k => k) {
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cols = table(hits).filter(([g, k]) => k !== 'Tool' && k !== 'list1 to list3' && !(g === 'Timing' && k === 'Since first hit'));
  return '\ufeff' + [['Hit', 'Tool', 'Event', 'Seconds since first hit', ...cols.map(c => label(c[1]))], ...hits.map((h, i) => [h.n, h.tool, h.event, (h.at / 1000).toFixed(1), ...cols.map(c => c[2][i])])].map(r => r.map(cell).join(',')).join('\r\n');
}

// Everything a developer needs to look into a problem, as plain text. Email addresses are left out on purpose.
const hide = s => String(s).replace(new RegExp(EMAIL.source, 'gi'), '(email hidden)').replace(/[\w.+-]{1,64}%(?:25)*40[\w-]{1,63}(?:\.[\w-]{1,63}){0,4}\.[a-z]{2,24}/gi, '(email hidden)');
// For a file to share: the address is gone, but it is still clear that one was there
export const maskMail = s => String(s).replace(new RegExp(EMAIL.source, 'gi'), 'hidden@example.invalid').replace(/[\w.+-]{1,64}%(?:25)*40[\w-]{1,63}(?:\.[\w-]{1,63}){0,4}\.[a-z]{2,24}/gi, 'hidden%40example.invalid');
export function report(h, faults, when, browser, layer, label = k => k) {
  const l = [], line = (k, v) => v && l.push(`${k}: ${v}`);
  l.push(faults.length ? 'PROBLEM' : 'HIT TO LOOK AT');
  for (const f of faults) l.push(`- ${f.title}. ${f.why}`);
  l.push('', 'WHERE'); line('Page', h.page['Page address'] || h.seenOn); line('Page name', h.page['Page name'] || h.page['Page title']); line('Time', when); line('Sent after the page opened', h.since == null ? '' : secs(h.since)); line('Browser', browser);
  l.push('', 'HIT'); line('Event', h.event); line('Tool', fullName(h.tool)); line('Sent to', h.id ? `${h.id} (${h.host})` : h.host);
  for (const [g, get] of GROUPS) if (!['Timing', 'Page', 'Visit', 'About the visitor', 'Sending'].includes(g)) for (const [k, v] of Object.entries(get(h))) line(label(k), v + (h.sentAs?.[k] ? ` (sent as ${h.sentAs[k]})` : ''));
  if (layer) l.push('', 'LAST IN THE DATA LAYER BEFORE THIS HIT', layer.length > 3000 ? layer.slice(0, 3000) + '…' : layer);
  return hide(l.join('\n'));
}
