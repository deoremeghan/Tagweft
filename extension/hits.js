// Reads raw GA4 hits into plain names, and checks them. No network, no page access.
const PAGE = { dl: 'Page address', dt: 'Page title', dr: 'Page before' };
const VISIT = { gcs: 'Consent', cid: 'Visitor ID', uid: 'User ID', sid: 'Session ID', sct: 'Session number', seg: 'Engaged session', _ss: 'Session start', _fv: 'First visit', _et: 'Engaged time (ms)', ul: 'Language', sr: 'Screen size', tt: 'Traffic type', _dbg: 'Debug mode' };
const ITEM = { id: 'item_id', nm: 'item_name', br: 'item_brand', ca: 'item_category', c2: 'item_category2', c3: 'item_category3', c4: 'item_category4', c5: 'item_category5', va: 'item_variant', pr: 'price', qt: 'quantity', ds: 'discount', cp: 'coupon', ln: 'item_list_name', li: 'item_list_id', lp: 'index', af: 'affiliation', lo: 'location_id', pi: 'promotion_id', pn: 'promotion_name', cn: 'creative_name', cs: 'creative_slot' };
const CONSENT = { G111: 'Analytics yes, ads yes', G101: 'Analytics yes, ads no', G110: 'Analytics no, ads yes', G100: 'Analytics no, ads no' };

export function isHit(url) {
  const u = new URL(url);
  return /\/g\/(s\/)?collect$/.test(u.pathname) && u.hostname !== 'stats.g.doubleclick.net' && /^G-/.test(u.searchParams.get('tid') || '');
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

export function parseHit(url, body = '') {
  const u = new URL(url), out = [];
  const lines = body.split(/\r?\n/).filter(l => l.trim());
  for (const line of lines.length ? lines : ['']) {
    const q = new URLSearchParams(u.search);
    for (const [k, v] of new URLSearchParams(line)) q.set(k, v);
    const h = { id: q.get('tid'), event: q.get('en') || '(no name)', page: {}, details: {}, visit: {}, user: {}, items: [], raw: [...q] };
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

const MONEY = ['value', 'currency'];
const NEEDS = { purchase: ['transaction_id', ...MONEY], refund: ['transaction_id', ...MONEY], add_to_cart: MONEY, remove_from_cart: MONEY, view_cart: MONEY, view_item: MONEY, begin_checkout: MONEY, add_shipping_info: MONEY, add_payment_info: MONEY, add_to_wishlist: MONEY };
const PRODUCTS = new Set(['purchase', 'add_to_cart', 'remove_from_cart', 'view_cart', 'view_item', 'view_item_list', 'select_item', 'begin_checkout', 'add_shipping_info', 'add_payment_info', 'add_to_wishlist']);
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}/i;
const plain = v => { try { return decodeURIComponent(v); } catch { return v; } };
const same = h => JSON.stringify([h.details, h.items, h.page]);

export function check(hits) {
  const out = [], seen = new Map(), orders = new Map();
  for (const h of hits) {
    const add = (level, title, why) => out.push({ level, title, why, n: h.n });
    if (h.state === 'blocked') add('bad', `${h.event} did not reach Google`, 'Something in this browser stopped it, often an ad blocker.');
    for (const k of NEEDS[h.event] || []) if (!h.details[k]) add('bad', `${h.event} has no ${k}`, k === 'transaction_id' ? 'Without an order number, Google cannot remove repeated purchases.' : 'Google needs this to report money correctly.');
    if (h.details.value && isNaN(Number(h.details.value))) add('bad', `${h.event}: value is not a number`, `It says “${h.details.value}”.`);
    if (h.details.currency && !/^[A-Z]{3}$/.test(h.details.currency)) add('bad', `${h.event}: currency is not right`, `It says “${h.details.currency}”. It should be three capital letters, such as INR.`);
    if (PRODUCTS.has(h.event) && !h.items.length) add('bad', `${h.event} has no products`, 'Product reports will miss this hit.');
    h.items.forEach((it, i) => { if (!it.item_id && !it.item_name) add('bad', `${h.event}: product ${i + 1} has no ID or name`, 'Google needs at least one of the two.'); });
    const mail = h.raw.find(([, v]) => EMAIL.test(plain(v)));
    if (mail) add('bad', 'An email address is being sent', `Found in “${PAGE[mail[0]] || (/^pr\d/.test(mail[0]) ? 'Products' : mail[0].replace(/^[eu]pn?\./, ''))}”. Google does not allow personal data.`);
    if (h.event.length > 40) add('bad', 'An event name is too long', `“${h.event}” has ${h.event.length} letters. Google allows 40.`);
    else if (h.event !== '(no name)' && !/^[a-z]\w*$/i.test(h.event)) add('warn', `Odd event name: ${h.event}`, 'Use only letters, numbers and _, starting with a letter.');
    for (const [k, v] of Object.entries(h.details)) if (v.length > 100 && !/^page_|^link_url$/.test(k)) add('warn', `${h.event}: ${k} is too long`, `It has ${v.length} letters. Standard Google Analytics keeps the first 100.`);
    const order = h.event === 'purchase' && h.details.transaction_id && `${h.id}|${h.details.transaction_id}`;
    const key = `${h.id}|${h.event}|${same(h)}`, before = seen.get(key);
    if (order && orders.has(order)) add('bad', `Order ${h.details.transaction_id} was sent twice`, `The same order is in hit ${orders.get(order)}.`);
    else if (before && h.at - before.at < 1000) add('warn', `${h.event} was sent twice`, h.at - before.at < 1 ? `Same details as hit ${before.n}, sent together.` : `Same details as hit ${before.n}, ${Math.round(h.at - before.at)} ms apart.`);
    if (order && !orders.has(order)) orders.set(order, h.n);
    seen.set(key, h);
  }
  return out;
}

const products = h => Object.assign({}, ...h.items.map((it, i) => Object.fromEntries(Object.entries(it).map(([k, v]) => [h.items.length > 1 ? `${i + 1}. ${k}` : k, v]))));
export const GROUPS = [['Page', h => h.page], ['Event details', h => h.details], ['Products', products], ['About the visitor', h => h.user], ['Visit', h => h.visit], ['Sending', h => ({ 'Measurement ID': h.id, 'Sent to': h.host, Result: { sent: 'Received', blocked: 'Blocked', unsure: 'Not confirmed', waiting: 'Waiting' }[h.state] + (h.status ? ` (${h.status})` : '') })]];
// Rows for the table and for Excel: [group, name, values per hit]
export function table(hits) {
  const rows = [];
  for (const [g, get] of GROUPS) {
    const got = hits.map(get), keys = [...new Set(got.flatMap(Object.keys))];
    if (g === 'Products') keys.sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0));
    for (const k of keys) rows.push([g, k, got.map(o => o[k])]);
  }
  return rows;
}
