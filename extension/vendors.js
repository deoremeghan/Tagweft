// Other tools: product analytics, ad pixels, and any tool a person adds by its address.
const ends = (host, d) => host === d || host.endsWith('.' + d);
const list = (o, at = '', out = {}) => {
  if (o && typeof o === 'object') { const e = Object.entries(o); if (Array.isArray(o) && e.every(([, v]) => typeof v !== 'object' || v === null)) { if (e.length) out[at || 'value'] = o.join(', '); } else for (const [k, v] of e) list(v, at ? `${at}.${k}` : k, out); }
  else if (o != null && o !== '') out[at || 'value'] = String(o);
  return out;
};
const json = s => { try { return JSON.parse(s); } catch { return undefined; } };
const put = (o, k, v) => { if (v != null && v !== '') o[k] = String(v); };
const make = (tool, id, event) => ({ tool, id: String(id || ''), ids: id ? [String(id)] : [], event: String(event || '(no name)'), page: {}, details: {}, vars: {}, context: {}, items: [], user: {}, visit: {}, sentAs: {}, raw: [] });
const unread = (tool, body) => [{ ...make(tool, '', `${tool} hit`), unread: true, raw: [['body', body.slice(0, 2000)]] }];
const goods = l => (Array.isArray(l) ? l : []).filter(p => p && typeof p === 'object').map(p => list(p));
// Page details go under Page, products under Products, the rest stays as event details
function sort(h, props, page) {
  const p = { ...props };
  for (const [name, keys] of Object.entries(page)) for (const k of keys) if (p[k] != null && p[k] !== '' && !h.page[name]) { h.page[name] = String(p[k]); delete p[k]; }
  for (const k of ['products', 'contents', 'items', 'line_items']) { const l = typeof p[k] === 'string' ? json(p[k]) : p[k]; if (Array.isArray(l) && l.some(x => x && typeof x === 'object')) { h.items = goods(l); delete p[k]; break; } }
  Object.assign(h.details, list(p));
  return h;
}

const TOOLS = [
  { name: 'Amplitude', id: 'API key', is: u => /\/2\/httpapi\/?$/.test(u.pathname) || (ends(u.hostname, 'amplitude.com') && /^\/(batch|httpapi)?\/?$/.test(u.pathname) && /^api/.test(u.hostname) && !/^api-?(sr|lab)/.test(u.hostname)),
    read(u, body) {
      let j = json(body), key = j?.api_key, ev = j?.events;
      if (!ev) { const f = new URLSearchParams(body), e = json(f.get('e') || ''); if (e) { ev = [].concat(e); key = f.get('client'); } }
      if (!ev) return unread(this.name, body);
      return ev.map(e => {
        const h = sort(make(this.name, key, e.event_type), e.event_properties || {}, { 'Page address': ['[Amplitude] Page URL', '[Amplitude] Page Location'], 'Page title': ['[Amplitude] Page Title'] });
        Object.assign(h.user, list(e.user_properties)); Object.assign(h.context, list(e.groups, 'groups'));
        for (const k of ['revenue', 'price', 'quantity', 'productId']) put(h.details, k, e[k]);
        put(h.visit, 'User ID', e.user_id); put(h.visit, 'Device ID', e.device_id); put(h.visit, 'Session ID', e.session_id); put(h.visit, 'Language', e.language); put(h.visit, 'Platform', e.platform);
        h.raw = Object.entries(list(e)); return h;
      });
    } },
  { name: 'Segment', id: 'Write key', is: u => (ends(u.hostname, 'segment.io') || ends(u.hostname, 'segmentapis.com')) && /\/v1\/(t|p|i|g|a|s|b|track|page|identify|group|alias|screen|batch)$/.test(u.pathname),
    read(u, body) {
      const j = json(body); if (!j) return unread(this.name, body);
      return (j.batch || [j]).map(e => {
        const type = e.type || { t: 'track', p: 'page', i: 'identify', g: 'group', a: 'alias', s: 'screen' }[u.pathname.split('/').pop()] || u.pathname.split('/').pop(), pg = e.context?.page || {};
        const h = make(this.name, e.writeKey || j.writeKey, e.event || (type === 'page' ? `Page${e.name ? ': ' + e.name : ''}` : type));
        put(h.page, 'Page address', pg.url); put(h.page, 'Page title', pg.title); put(h.page, 'Page before', pg.referrer);
        sort(h, e.properties || {}, {}); Object.assign(h.user, list(e.traits)); put(h.details, 'type', type);
        put(h.visit, 'User ID', e.userId); put(h.visit, 'Anonymous ID', e.anonymousId);
        h.raw = Object.entries(list(e)); return h;
      });
    } },
  { name: 'Mixpanel', id: 'Token', is: u => /^api(-\w+)?\.mixpanel\.com$/.test(u.hostname) && /^\/(track|engage|groups)\/?$/.test(u.pathname),
    read(u, body) {
      let s = new URLSearchParams(body).get('data') || u.searchParams.get('data') || body, j = json(s);
      if (!j) try { j = json(new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)))); } catch { /* not base64 */ }
      if (!j) return unread(this.name, body);
      return [].concat(j).map(e => {
        const { token, distinct_id, $device_id, $user_id, ...p } = e.properties || {}, person = !e.event;
        const h = make(this.name, token || e.$token, e.event || 'Profile update');
        sort(h, person ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== '$token' && k !== '$distinct_id')) : p, { 'Page address': ['$current_url', 'current_url'], 'Page title': ['current_page_title'], 'Page before': ['$referrer'] });
        put(h.visit, 'Visitor ID', distinct_id || e.$distinct_id); put(h.visit, 'User ID', $user_id); put(h.visit, 'Device ID', $device_id);
        h.raw = Object.entries(list(e)); return h;
      });
    } },
  { name: 'Meta', ad: true, id: 'Pixel ID', is: u => /^(www\.)?facebook\.com$/.test(u.hostname) && /^\/tr\/?$/.test(u.pathname),
    read(u, body) {
      const q = [...u.searchParams, ...new URLSearchParams(body)], g = k => q.find(([n]) => n === k)?.[1], h = make(this.name, g('id'), g('ev'));
      put(h.page, 'Page address', g('dl')); put(h.page, 'Page before', g('rl'));
      sort(h, Object.fromEntries(q.filter(([k]) => /^cd\[/.test(k)).map(([k, v]) => [k.slice(3, -1), v])), {}); put(h.details, 'Event ID', g('eid'));
      for (const [k, v] of q) if (/^ud\[/.test(k)) h.user[k.slice(3, -1)] = v;
      put(h.visit, 'Visitor ID', g('fbp')); h.raw = q; return [h];
    } },
  { name: 'TikTok', ad: true, id: 'Pixel ID', is: u => /^analytics[\w-]*\.tiktok\.com$/.test(u.hostname) && /\/api\/v\d+\/pixel(\/(track|act|batch))?\/?$/.test(u.pathname),
    read(u, body) {
      const j = json(body); if (!j) return unread(this.name, body);
      return (j.batch || [j]).map(e => {
        const c = { ...(j.context || {}), ...(e.context || {}) }, h = make(this.name, c.pixel?.code || e.pixel_code, e.event || e.action || (/act/.test(u.pathname) ? 'Click or form' : ''));
        put(h.page, 'Page address', c.page?.url); put(h.page, 'Page before', c.page?.referrer);
        sort(h, e.properties || {}, {}); put(h.details, 'Event ID', e.event_id); Object.assign(h.user, list(c.user)); h.raw = Object.entries(list(e)); return h;
      });
    } },
  { name: 'Google Ads', ad: true, id: 'Conversion ID', is: u => /\/pagead\/(1p-)?(viewthrough)?conversion\/\d+/.test(u.pathname),
    read(u, body) {
      const q = [...u.searchParams, ...new URLSearchParams(body)], g = k => q.find(([n]) => n === k)?.[1], h = make(this.name, 'AW-' + u.pathname.match(/conversion\/(\d+)/)[1], g('label') ? 'Conversion' : g('en') || 'Remarketing');
      for (const [n, k] of [['Page address', 'url'], ['Page title', 'tiba'], ['Page before', 'ref']]) put(h.page, n, g(k));
      for (const [n, k] of [['Label', 'label'], ['value', 'value'], ['currency', 'currency_code'], ['Order ID', 'oid'], ['Event', 'en']]) put(h.details, n, g(k));
      for (const p of (g('data') || '').split(';')) { const i = p.indexOf('='); if (i > 0) h.details[p.slice(0, i)] = p.slice(i + 1); }
      h.raw = q; return [h];
    } },
  { name: 'Microsoft Ads', ad: true, id: 'Tag ID', is: u => ends(u.hostname, 'bat.bing.com') && /^\/actionp?\/\d+/.test(u.pathname),
    read(u, body) {
      const q = [...u.searchParams, ...new URLSearchParams(body)], g = k => q.find(([n]) => n === k)?.[1], h = make(this.name, g('ti'), g('ea') || { pageLoad: 'Page load', pageHide: 'Page hidden', custom: 'Custom' }[g('evt')] || g('evt'));
      for (const [n, k] of [['Page address', 'p'], ['Page title', 'tl'], ['Page before', 'r']]) put(h.page, n, g(k));
      for (const [n, k] of [['Category', 'ec'], ['Label', 'el'], ['Event value', 'ev'], ['value', 'gv'], ['currency', 'gc'], ['Products', 'prodid'], ['Page type', 'pagetype']]) put(h.details, n, g(k));
      h.raw = q; return [h];
    } },
  { name: 'Pinterest', ad: true, id: 'Tag ID', is: u => u.hostname === 'ct.pinterest.com' && /^\/(v3|user)\/?$/.test(u.pathname),
    read(u, body) {
      const q = [...u.searchParams, ...new URLSearchParams(body)], g = k => q.find(([n]) => n === k)?.[1], ad = json(g('ad') || '') || {}, h = make(this.name, g('tid'), g('event') || 'Page load');
      put(h.page, 'Page address', ad.loc || ad.href); put(h.page, 'Page before', ad.ref); sort(h, json(g('ed') || '') || {}, {}); h.raw = q; return [h];
    } },
  { name: 'LinkedIn', ad: true, id: 'Partner ID', is: u => ends(u.hostname, 'ads.linkedin.com') && /^\/(collect|attribution_trigger)\/?$/.test(u.pathname),
    read(u, body) {
      const q = [...u.searchParams], j = json(body), g = k => q.find(([n]) => n === k)?.[1], h = make(this.name, g('pid') || j?.pids?.[0], g('conversionId') || j?.conversionId ? 'Conversion' : 'Page load');
      put(h.page, 'Page address', g('url') || j?.url || j?.pageUrl); put(h.details, 'Conversion ID', g('conversionId') || j?.conversionId); h.raw = [...q, ...(j ? Object.entries(list(j)) : [])]; return [h];
    } }
];
export const BUILT_IN = TOOLS.map(t => t.name);
export const idName = tool => ({ Google: 'Measurement ID', Adobe: 'Report suite' })[tool] || TOOLS.find(t => t.name === tool)?.id || 'ID';
export const fullName = tool => ({ Google: 'Google Analytics', Adobe: 'Adobe Analytics' })[tool] || tool;

// A tool someone added: whatever it sends, under the names it uses itself
const NAMES = ['event', 'event_name', 'eventName', 'event_type', 'eventType', 'en', 'ev', 'evt', 'action', 'type', 'name', 't'], PAGES = ['url', 'page_url', 'pageUrl', 'page', 'dl', 'location', 'href'];
function readOwn(tool, u, body) {
  const q = Object.fromEntries(u.searchParams), j = json(body), form = !j && /^[^=&{}[\]<>]+=/.test(body) ? Object.fromEntries(new URLSearchParams(body)) : {};
  const many = Array.isArray(j) ? j : Array.isArray(j?.events) ? j.events : Array.isArray(j?.batch) ? j.batch : null, common = many && !Array.isArray(j) ? Object.fromEntries(Object.entries(j).filter(([k]) => k !== 'events' && k !== 'batch')) : {};
  return (many?.length ? many : [j && typeof j === 'object' ? j : {}]).map(e => {
    const all = list({ ...q, ...form, ...common, ...(e && typeof e === 'object' ? e : { value: e }) }), h = make(tool.name, '', '');
    const n = NAMES.find(k => all[k] && all[k].length < 100), p = PAGES.find(k => /^https?:/.test(all[k] || ''));
    h.event = n ? all[n] : u.pathname.split('/').filter(Boolean).pop() || u.hostname; if (p) h.page['Page address'] = all[p];
    h.details = all; h.raw = Object.entries(all); if (!Object.keys(all).length && body) h.raw = [['body', body.slice(0, 2000)]];
    return h;
  });
}
const mine = (own, url) => own.find(t => url.toLowerCase().includes(t.match));
export const vendorOf = (u, own = []) => TOOLS.find(t => t.is(u))?.name || mine(own, u.href)?.name || '';
export function parseVendor(u, body, own = []) {
  const t = TOOLS.find(x => x.is(u));
  let out;
  try { out = t ? t.read(u, body) : readOwn(mine(own, u.href), u, body); } catch { out = unread(t?.name || mine(own, u.href).name, body); }
  return out.map(h => ({ ...h, ad: !!t?.ad }));
}
