// Reads Adobe Analytics hits: AppMeasurement (/b/ss/) and the Web SDK (/ee/…/interact or collect).
export const isClassic = u => /^\/b\/ss\/[^/]+\//.test(u.pathname);
export const isEdge = u => /\/ee[\w-]*\/(?:[\w-]+\/)?v\d+\/(?:interact|collect)$/.test(u.pathname);
const LINK = { lnk_o: 'Link', lnk_d: 'Download', lnk_e: 'Exit link', o: 'Link', d: 'Download', e: 'Exit link', other: 'Link', download: 'Download', exit: 'Exit link' };
const blank = tool => ({ tool, id: '', ids: [], event: '', page: {}, details: {}, vars: {}, context: {}, items: [], user: {}, visit: {}, sentAs: {}, raw: [] });

// category;name;quantity;price;events;eVars, with a comma between products
const products = s => String(s).split(',').filter(p => p.trim()).map(p => {
  const [c, n, q, pr, e, v] = p.split(';'), it = {};
  for (const [k, y] of [['Category', c], ['Product', n], ['Quantity', q], ['Total price', pr], ['Product events', e], ['Product eVars', v]]) if (y) it[k] = y;
  return it;
});
// One Adobe variable, by its short name on the wire or its long name. True when it was understood.
function take(h, k, v) {
  let m;
  if (v == null || v === '') return true;
  if (k === 'v0' || k === 'campaign') h.vars['Campaign (tracking code)'] = v;
  else if ((m = k.match(/^(?:v|eVar)([1-9]\d{0,2})$/))) h.vars['eVar' + m[1]] = v;
  else if ((m = k.match(/^(?:c|prop)([1-9]\d?)$/))) h.vars['prop' + m[1]] = v;
  else if ((m = k.match(/^(?:l|list)([1-3])$/))) h.vars['list' + m[1]] = v;
  else if ((m = k.match(/^(?:h|hier)([1-5])$/))) h.vars['hier' + m[1]] = v;
  else if (k === 'pageName' || k === 'gn') h.page['Page name'] = v;
  else if (k === 'g' || k === 'pageURL') h.page['Page address'] = v;
  else if (k === 'r' || k === 'referrer') h.page['Page before'] = v;
  else if (k === 'ch' || k === 'channel') h.page['Site section'] = v;
  else if (k === 'server' || k === 'sv') h.page.Server = v;
  else if (k === 'pageType' || k === 'gt') h.page['Page type'] = v;
  else if (k === 'events' || k === 'ev') h.details.events = Array.isArray(v) ? v.join(',') : v;
  else if (k === 'products' || k === 'pl') h.items = products(Array.isArray(v) ? v.join(',') : v);
  else if (k === 'purchaseID' || k === 'pi') h.details.purchaseID = v;
  else if (k === 'xact' || k === 'transactionID') h.details.transactionID = v;
  else if (k === 'cc' || k === 'currencyCode') h.details.currency = v;
  else if (k === 'state' || k === 'zip') h.details[k] = v;
  else if (k === 'pe' || k === 'linkType') h.details['Link type'] = LINK[v] || v;
  else if (k === 'pev1' || k === 'linkURL') h.details['Link address'] = v;
  else if (k === 'pev2' || k === 'linkName') h.details['Link name'] = v;
  else if (k === 'mid') h.visit['Experience Cloud ID'] = v;
  else if (k === 'aid') h.visit['Analytics visitor ID'] = v;
  else if (k === 'vid' || k === 'visitorID') h.visit['Own visitor ID'] = v;
  else if (k === 's') h.visit['Screen size'] = v;
  else if (k === 'bw') h.visit['Window width'] = v;
  else if (k === 'bh') h.visit['Window height'] = v;
  else return false;
  return true;
}
const byNumber = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })));
function finish(h, link) {
  const t = h.details['Link type'];
  h.event = t || link ? `${t || 'Link'}: ${h.details['Link name'] || h.details['Link address'] || 'no name'}` : h.event || 'Page view';
  h.vars = byNumber(h.vars);
  return h;
}

// Web SDK: events sit in groups of a hundred, with a value and sometimes an ID
const eventsIn = a => Object.entries(a || {}).filter(([k, v]) => /^event\d+(to|-)\d+$/.test(k) && v && typeof v === 'object').flatMap(([, g]) => Object.entries(g)).filter(([k, v]) => /^event\d+$/.test(k) && v != null).map(([k, v]) => k + (v.value != null && String(v.value) !== '1' ? `=${v.value}` : '') + (v.id ? `:${v.id}` : ''));
// A list arrives as { list: [{ value }] }, { values: [] } or a plain array. Adobe joins it with the delimiter set in the report suite.
const joined = v => { const l = Array.isArray(v) ? v : v?.list || v?.values; return Array.isArray(l) ? l.map(x => x && typeof x === 'object' ? x.value ?? '' : x).filter(x => x !== '').join(v.delimiter || ',') : v && typeof v === 'object' ? '' : v; };

// Technical names that say nothing about the visit; still shown under Exactly as sent
const PLAIN = new Set('AQB AQE ndh pf t ts ce ns c j v k ct fid pid pidt oid oidt ot lt cl D vmt vmf mcorgid sdid aamb aamlh callback et lrt pccr vidn -g pev3 tnt tnta mtp cp hp p sess'.split(' '));
// D=c3 means "copy what is in prop3". Adobe fills it in on its side, so the real value is looked up here.
const HEADERS = { 'user-agent': () => globalThis.navigator?.userAgent, 'accept-language': () => globalThis.navigator?.languages?.join(',') };
function lookUp(v, all, prefix, deep = 0) {
  if (!v.startsWith(prefix) || deep > 4) return v;
  // Pieces can be joined: D=c1+"|"+v2
  const parts = v.slice(prefix.length).match(/"[^"]*"|'[^']*'|[^+]+/g) || [];
  return parts.map(p => {
    p = p.trim();
    if (/^(["']).*\1$/.test(p)) return p.slice(1, -1);
    const n = p.replace(/^\[|\]$/g, '');
    if (all.has(n)) return lookUp(all.get(n), all, prefix, deep + 1);
    const long = n.replace(/^eVar(?=\d)/, 'v').replace(/^prop(?=\d)/, 'c');
    if (all.has(long)) return lookUp(all.get(long), all, prefix, deep + 1);
    const head = Object.hasOwn(HEADERS, n.toLowerCase()) && HEADERS[n.toLowerCase()];
    return head ? head() || '(the browser name)' : /^[A-Z][\w]*(-[A-Z][\w]*)*$/.test(n) ? `(filled in by Adobe: ${n})` : '';
  }).join('');
}
export function parseClassic(u, body, sorted) {
  const h = blank('Adobe'), q = [...u.searchParams, ...new URLSearchParams(body)], path = [];
  h.id = decodeURIComponent(u.pathname.split('/')[3]);
  const more = q.find(([k]) => k === '-g')?.[1] || '';
  const all = new Map(q), prefix = all.get('D') || 'D=';
  for (const [k, sent] of q) {
    const v = k === 'D' ? sent : lookUp(sent, all, prefix);
    if (v !== sent) { const t = blank(''); if (take(t, k, sent)) for (const o of [t.page, t.details, t.vars, t.visit]) for (const n of Object.keys(o)) h.sentAs[n] = sent; }
    // Context data comes nested: c.=&a.=&page=x&.a=&.c=
    // A form body reaches us in ABC order, so its nesting is gone: unknown names are taken as context data.
    if (sorted) { if (!/^\.|\.$/.test(k) && !take(h, k, k === 'g' ? v + more : v) && !PLAIN.has(k)) h.context[k] = v; }
    else if (/^[\w-]+\.$/.test(k)) path.push(k.slice(0, -1));
    else if (/^\.[\w-]+$/.test(k) && path.length) path.pop();
    else if (path[0] === 'c') h.context[[...path.slice(1), k].join('.')] = v;
    else if (!path.length) take(h, k, k === 'g' ? v + more : v);
  }
  h.raw = q;
  h.ids = h.id.split(',').filter(Boolean);
  const names = q.map(([k]) => k);
  h.cut = names.includes('AQB') && !names.includes('AQE');
  return [finish(h, false)];
}

const flat = (o, at, out) => {
  if (o && typeof o === 'object') { for (const [k, v] of Object.entries(o)) flat(v, at ? `${at}.${k}` : k, out); }
  else if (o != null && o !== '') out[at] = String(o);
  return out;
};
export function parseEdge(u, body) {
  let j = null;
  try { j = JSON.parse(body); } catch { /* shown as unreadable below */ }
  const list = j?.events || (j?.event ? [j.event] : null), id = u.searchParams.get('configId') || u.searchParams.get('datastreamId') || '';
  if (!list) return [{ ...blank('Adobe'), sdk: true, id, ids: [id].filter(Boolean), event: 'Web SDK hit', unread: !j, raw: [...u.searchParams, ['body', body]] }];
  return list.map(e => {
    const h = blank('Adobe'), x = structuredClone({ ...(j.xdm || {}), ...(e.xdm || {}) }), web = x.web || {}, d = web.webPageDetails || {}, i = web.webInteraction || {}, own = e.data?.__adobe?.analytics || {};
    Object.assign(h, { id, ids: [id].filter(Boolean), sdk: true, raw: Object.entries(flat({ xdm: x, data: e.data }, '', {})) });
    const set = (o, k, v) => { if (v != null && v !== '') o[k] = String(v); };
    set(h.page, 'Page address', d.URL); set(h.page, 'Page name', d.name); set(h.page, 'Site section', d.siteSection); set(h.page, 'Page before', web.webReferrer?.URL);
    set(h.details, 'eventType', x.eventType); set(h.visit, 'Experience Cloud ID', x.identityMap?.ECID?.[0]?.id);
    set(h.details, 'Link type', LINK[i.type] || i.type); set(h.details, 'Link name', i.name); set(h.details, 'Link address', i.URL);
    set(h.details, 'purchaseID', x.commerce?.order?.purchaseID); set(h.details, 'currency', x.commerce?.order?.currencyCode); set(h.details, 'Order total', x.commerce?.order?.priceTotal);
    const acts = Object.entries(x.commerce || {}).filter(([k, v]) => k !== 'order' && v && (v.value != null || v.id != null)).map(([k]) => k);
    if (acts.length) h.details.commerce = acts.join(',');
    h.items = (x.productListItems || []).map(p => { const it = {}; set(it, 'Product', p.name || p.SKU); if (p.name) set(it, 'SKU', p.SKU); set(it, 'Quantity', p.quantity); set(it, 'Total price', p.priceTotal);
      const a = p._experience?.analytics; set(it, 'Product events', eventsIn(a).join('|')); set(it, 'Product eVars', Object.entries(a?.customDimensions?.eVars || {}).filter(([, v]) => v != null).map(([k, v]) => `${k}=${v}`).join('|')); return it; });
    const dims = x._experience?.analytics?.customDimensions || {};
    for (const [k, v] of Object.entries({ ...dims.eVars, ...dims.props })) take(h, k, v);
    for (const [k, v] of Object.entries({ ...dims.lists, ...dims.hierarchies, ...dims.listProps })) take(h, k, joined(v));
    const evs = eventsIn(x._experience?.analytics); if (evs.length) h.details.events = evs.join(',');
    for (const [k, v] of Object.entries(own)) if (k === 'contextData') flat(v, '', h.context); else if (typeof v !== 'object' || Array.isArray(v)) { if (!take(h, k, /^(l|list|h|hier)\d$/.test(k) ? joined(v) : v)) set(h.details, k, v); }
    // Whatever is left of the XDM and data, under its own name
    for (const k of ['eventType', 'productListItems', 'identityMap', 'commerce', 'web', 'implementationDetails', 'placeContext', 'device', 'environment', 'timestamp']) delete x[k];
    if (x._experience?.analytics) delete x._experience.analytics;
    const rest = { ...(e.data || {}) }; delete rest.__adobe;
    Object.assign(h.context, flat(x, '', {}), flat(rest, 'data', {}));
    const page = d.name || d.URL || own.pageName || own.pageURL || own.gn || own.g, type = h.details.eventType;
    h.event = type && !/pageview/i.test(type) ? type : page || type ? 'Page view' : 'Web SDK hit';
    return h.details['Link type'] ? finish(h, true) : finish(h, false);
  });
}

const bytes = s => new TextEncoder().encode(s).length;
const LIMIT = k => /^eVar|^Campaign/.test(k) ? 255 : /^prop/.test(k) ? 100 : 0;
export function checkAdobe(h, add) {
  const ev = new Set(String(h.details.events || '').split(',').map(e => e.split(/[=:]/)[0].trim())), bought = ev.has('purchase') || /purchases/.test(h.details.commerce || '');
  if (h.cut) add('bad', 'An Adobe hit was cut off', 'It has a start mark but no end mark, so some details may be lost.');
  if (h.unread) add('warn', 'An Adobe hit could not be read', 'Chrome does not show extensions the contents of hits sent this way. The hit itself did go out.');
  if (bought && !h.details.purchaseID) add('bad', `${h.event}: purchase has no purchaseID`, 'Without an order number, Adobe cannot remove repeated purchases.');
  if (!h.items.length) for (const [e, name] of [['purchase', 'purchase'], ['prodView', 'product view'], ['scAdd', 'add to cart']]) if (ev.has(e)) add('bad', `${h.event}: ${name} has no products`, 'Product reports will miss this hit.');
  if (h.event === 'Page view' && !h.page['Page name'] && !h.sdk) add('warn', 'Page view has no page name', 'Adobe will show the page address instead.');
  for (const [k, v] of Object.entries(h.vars)) if (LIMIT(k) && !h.sentAs[k] && bytes(v) > LIMIT(k)) add('warn', `${k} is too long`, `It has ${bytes(v)} bytes. Adobe keeps the first ${LIMIT(k)}.`);
  if (h.page['Page name'] && !h.sentAs['Page name'] && bytes(h.page['Page name']) > 100) add('warn', 'The page name is too long', `It has ${bytes(h.page['Page name'])} bytes. Adobe keeps the first 100.`);
  return bought && h.details.purchaseID;
}
