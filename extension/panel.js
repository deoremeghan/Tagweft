import { parseHit, isHit, check, table, asText, asSent, asCsv, report, clock, GROUPS } from './hits.js';
import { workbook } from './xlsx.js';
import { fullName, idName, BUILT_IN } from './vendors.js';
import { pageLayers, added, changes, flatten, titleOf } from './layer.js';
import { loadPlan, readPlan, judge, saysWrong, example, planFrom, results } from './plan.js';
import { pageTests, productOf, PRODUCTS, carries, fromRequest, fromHit, monetateIn, named, note, overall, testName, version } from './experiments.js';
import { findInPage, readPlaces, readEntry, guess, testsIn, hitFields, goodRule, BETWEEN, SPLIT } from './places.js';
import { pack, unpack as openVisit } from './visit.js';

const MAX = 500, RULE = 1, APP = chrome.runtime.getManifest();
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const short = (a, site) => { try { const u = new URL(a); return (site ? u.host : '') + u.pathname + u.search; } catch { return a; } };
const noIds = () => ({ ga: new Set(), gtm: new Set(), ads: new Set(), aa: new Set(), dtm: new Set() });
let own = [], load = 0, opened = 0;
let layer = [], layerKnown = {}, layerId = 1, layerTurn = 0, reading = false;
let tests = [], products = new Set(), saved = null;
let plan = null, planName = '', verdict = null;
let names = {}, namesFile = '';
let hits = [], wrong = [], byRequest = new Map(), next = 1, start = 0, newPage = false, dropped = false;
let tab = null, page = { title: '', url: '', ok: true, gone: false }, ids = noIds();
const st = { view: 'summary', sel: null, q: '', hide: new Set(), tool: 'All', prop: '', only: 'all', lq: '', open: new Set(), pop: '', keep: true, lock: true, debug: false, msg: '' };

/* ---------- Listening ---------- */
const text = d => {
  const b = d.requestBody;
  if (!b) return '';
  if (b.raw) { const t = new TextDecoder(); return b.raw.map(p => p.bytes ? t.decode(p.bytes, { stream: true }) : '').join('') + t.decode(); }
  return b.formData ? new URLSearchParams(Object.entries(b.formData).flatMap(([k, v]) => v.map(y => [k, y]))).toString() : '';
};
// Some tools squeeze their hits first (gzip). They are opened a moment later and put in place of the unread one.
const first = d => { const b = d.requestBody?.raw?.[0]?.bytes; return b && new Uint8Array(b); };
const isPacked = d => { const b = first(d); return !!b && b[0] === 0x1f && b[1] === 0x8b; };
async function unpack(d, empty) {
  try {
    const sent = await new Response(new Blob(d.requestBody.raw.map(p => p.bytes)).stream().pipeThrough(new DecompressionStream('gzip'))).text(), i = hits.indexOf(empty);
    if (i < 0) return;
    const { n, at, since, took, host, seenOn, t, load: l, state, status, url, first: f } = empty, got = parseHit(d.url, sent, false, own).map((h, k) => ({ ...h, url, body: sent, n: k ? next++ : n, at, since, took, host, seenOn, t, load: l, state, status, first: k ? undefined : f }));
    got.forEach(h => { h.req = empty.req; h.form = false; }); got.forEach(readTests);
    hits.splice(i, 1, ...got); if (byRequest.has(d.requestId)) byRequest.set(d.requestId, got); later();
  } catch { /* stays unread */ }
}
// Ad pixels are many: they get their own room, so they never push out analytics hits
function trim() {
  for (const [ad, max] of [[false, MAX], [true, 300]]) { const n = hits.filter(h => !!h.ad === ad).length - max; if (n > 0) { let left = n; hits = hits.filter(h => !!h.ad !== ad || left-- <= 0); if (!ad) dropped = true; } }
}
function noteTag(url) {
  const u = new URL(url), id = u.searchParams.get('id') || '';
  if (/\/gtm\.js$/.test(u.pathname) || /\/gtag\/js$/.test(u.pathname)) addId(id);
  const ad = u.pathname.match(/\/pagead\/(?:1p-)?(?:viewthrough)?conversion\/(\d+)/);
  if (ad) addId('AW-' + ad[1]);
}
function addId(id) {
  const to = /^GTM-/.test(id) ? ids.gtm : /^AW-/.test(id) ? ids.ads : /^G-/.test(id) ? ids.ga : null;
  if (to && !to.has(id)) { to.add(id); later(); }
}
chrome.webRequest.onBeforeRequest.addListener(d => {
  if (d.tabId !== tab || saved) return;
  noteTag(d.url);
  const made = productOf(d.url);
  if (made) { addProduct(made); sentTo.push({ product: made, text: d.url + (d.requestBody && !isPacked(d) ? '\n' + text(d) : '') }); if (sentTo.length > 60) sentTo.shift(); }
  if (carries(d.url)) { const at = here(undefined, d.timeStamp); bodyOf(d).then(b => addTests(fromRequest(d.url, b), at)).catch(() => {}); }
  if (!isHit(d.url, own)) return;
  const known = byRequest.get(d.requestId);
  // Debug mode sends the same request on again with a mark: update it, never count it twice.
  // Adobe can answer with a redirect to the same hit; the first one is complete, so the second is passed over.
  if (known && known[0]?.tool !== 'Google') return;
  if (known) { const again = parseHit(d.url, text(d)); if (again.length === known.length) known.forEach((h, i) => Object.assign(h, again[i])); return later(); }
  start ||= d.timeStamp;
  const sent = text(d);
  let read;
  try { read = parseHit(d.url, sent, !!d.requestBody?.formData, own); }
  catch (e) { read = [{ tool: isHit(d.url, own), id: '', ids: [], event: 'Hit that could not be read', unread: true, page: {}, details: { Reason: e.message }, vars: {}, context: {}, items: [], user: {}, visit: {}, sentAs: {}, raw: [['address', d.url], ['body', sent]] }]; }
  const got = read.map(h => ({ ...h, url: d.url, body: sent, n: next++, at: d.timeStamp - start, since: opened ? Math.max(0, d.timeStamp - opened) : null, host: new URL(d.url).hostname, seenOn: page.url, t: d.timeStamp, load, state: 'waiting', req: d.requestId, form: !!d.requestBody?.formData }));
  got.forEach(readTests);
  if (newPage && got.length) { got[0].first = hits.length > 0; newPage = false; }
  byRequest.set(d.requestId, got);
  got.forEach(h => h.tool === 'Adobe' ? h.ids.forEach(x => ids.aa.add(x)) : /^Google/.test(h.tool) && addId(h.id));
  hits.push(...got);
  readLayer(d.timeStamp);
  if (got[0]?.unread && isPacked(d)) unpack(d, got[0]);
  trim();
  later();
}, { urls: ['http://*/*', 'https://*/*'] }, ['requestBody']);
// Tests the page or a message names. `at` is fixed first: a body that is unpacked slowly still belongs to its own page.
const bodyOf = async d => isPacked(d) ? new Response(new Blob(d.requestBody.raw.map(p => p.bytes)).stream().pipeThrough(new DecompressionStream('gzip'))).text() : text(d);
const here = (n, t) => ({ load, t: t || Date.now(), page: page.url, n });
function addTests(list, at) { if (saved) return; let any = false; for (const t of list) any = note(tests, t, at) || any; if (any) later(); }
function readTests(h) { addTests([...ruleHit(h), ...fromHit(h, products.has('Monetate'))], { load: h.load, t: h.t, page: h.page['Page address'] || h.seenOn, n: h.n }); }
// Monetate is often noticed after the first hits: those are read once more
function addProduct(p) { if (!p || products.has(p)) return; products.add(p); if (p === 'Monetate') hits.filter(h => h.load === load).forEach(readTests); later(); }
// Places the person showed: read beside everything else
let rules = [], sentTo = [];
const hostOf = u => { try { return new URL(u).host; } catch { return ''; } };
const mine = (url, kinds) => { const h = hostOf(url); return rules.filter(r => kinds.includes(r.kind) && (r.host === '*' || r.host === h)); };
const ruleHit = h => mine(h.seenOn || page.url, ['hit']).filter(r => r.tool === h.tool).flatMap(r => { const v = hitFields(h)[r.path[0]]; return v == null ? [] : testsIn(r, [{ value: String(v) }]); });
const ruleLayer = (value, url) => mine(url, ['layer']).flatMap(r => testsIn(r, readEntry(r.path, value)));
let asking = false, asked = 0;
async function askPage() {
  if (tab == null || !page.ok || page.gone || saved || asking) return;
  asking = true; const turn = layerTurn, at = here();
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab }, world: 'MAIN', func: pageTests, args: [asked++ % 5 < 2] });
    if (turn !== layerTurn || saved || !r?.result) return;
    for (const u of r.result.scripts) addProduct(productOf(u));
    addTests(r.result.tests, at);
    const own = mine(page.url, ['page', 'local', 'session', 'cookie']);
    if (own.length) {
      const [o] = await chrome.scripting.executeScript({ target: { tabId: tab }, world: 'MAIN', func: readPlaces, args: [own] });
      if (turn === layerTurn && !saved && o?.result) addTests(own.flatMap((x, i) => testsIn(x, o.result[i] || [])), at);
    }
  } catch { /* the page is changing or closed */ } finally { asking = false; }
}
const finish = (d, state, status) => { const g = byRequest.get(d.requestId); if (g) { g.forEach(h => { h.state = state; h.status = status; h.took = d.timeStamp - h.t; }); byRequest.delete(d.requestId); later(); } };
chrome.webRequest.onCompleted.addListener(d => finish(d, d.statusCode < 400 ? 'sent' : 'unsure', d.statusCode), { urls: ['http://*/*', 'https://*/*'] });
chrome.webRequest.onErrorOccurred.addListener(d => finish(d, /BLOCKED/.test(d.error) ? 'blocked' : 'unsure', ''), { urls: ['http://*/*', 'https://*/*'] });

chrome.webNavigation.onCommitted.addListener(d => {
  if (d.frameId !== 0) return;
  if (d.tabId !== tab) return follow();
  if (saved) { saved.moved = d.timeStamp; return; }
  if (!st.keep) clear();
  newPage = true; load++; opened = d.timeStamp; layerKnown = {}; layerTurn++; products = new Set();
  ids = noIds();
  readTab();
});
chrome.webNavigation.onCompleted.addListener(d => { if (d.tabId === tab && d.frameId === 0) readTab(); });
chrome.tabs.onUpdated.addListener((id, c) => { if (id === tab && (c.title || c.url)) readTab(); });
chrome.tabs.onRemoved.addListener(id => { if (id === tab) { page.gone = true; draw(); } });

async function readTab() {
  if (saved) return;
  const t0 = tab;
  try {
    const t = await chrome.tabs.get(t0);
    if (t0 !== tab || saved) return;
    page = { title: t.title || '', url: t.url || '', ok: /^https?:/.test(t.url || ''), gone: false };
  } catch { page.gone = true; }
  later();
  if (!page.ok || page.gone) return;
  askPage();
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: t0 }, world: 'MAIN',
      func: () => ({ dtm: [window._satellite?.property?.name || [...document.scripts].map(s => s.src.match(/assets\.adobedtm\.com\/.*\/((?:launch|satelliteLib)-[^/?]+?)(?:\.min)?\.js/)?.[1]).find(Boolean)].filter(Boolean).map(String), ids: [...Object.keys(window.google_tag_manager || {}), ...[...document.scripts].map(s => { try { const u = new URL(s.src); return /\/(gtm|gtag\/js|js)(\.js)?$/.test(u.pathname) ? u.searchParams.get('id') : ''; } catch { return ''; } })].filter(x => /^(GTM|G|AW)-/.test(x || '')) })
    });
    if (t0 === tab && !saved && r?.result) { r.result.ids.forEach(addId); r.result.dtm.forEach(x => ids.dtm.add(x)); later(); }
  } catch { page.ok = false; later(); }
}

// Read passively: at every hit and once a second. What a hit brings to light was there before that hit.
async function readLayer(hitTime) {
  if (tab == null || !page.ok || page.gone || reading || saved) return;
  reading = true;
  const turn = layerTurn, now = hitTime ? hitTime - 1 : Date.now();
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab }, world: 'MAIN', func: pageLayers, args: [Object.fromEntries(Object.entries(layerKnown).map(([k, v]) => [k, { size: v.size, last: v.last }]))] });
    if (turn !== layerTurn || saved || !r?.result) return;
    let any = false;
    for (const [src, x] of Object.entries(r.result)) {
      const old = layerKnown[src]; layerKnown[src] = x;
      const more = x.list ? added(old?.all || [], x.all) : x.all;
      more.forEach(s => { const value = !x.list && old ? changes(old.last, s) : JSON.parse(s); layer.push({ id: layerId++, src, t: now, value, title: x.list ? titleOf(value) : old ? 'changed' : 'whole object', site: page.url }); addTests([...ruleLayer(value, page.url), ...monetateIn(value, products.has('Monetate')), ...named(Array.isArray(value) && value[0] === 'event' ? value[2] : value)], here()); any = true; });
    }
    if (layer.length > 1000) layer = layer.slice(-1000);
    if (any) later();
  } catch { /* the page is changing or closed */ } finally { reading = false; }
}
setInterval(() => { readLayer(); askPage(); }, 1000);
async function setDebug(on) {
  st.debug = on; st.msg = '';
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [RULE],
      addRules: on && tab != null ? [{
        id: RULE, priority: 1,
        action: { type: 'redirect', redirect: { transform: { queryTransform: { addOrReplaceParams: [{ key: '_dbg', value: '1' }] } } } },
        condition: { regexFilter: '/g/(s/)?collect\\?.*tid=G-', tabIds: [tab], resourceTypes: ['ping', 'xmlhttprequest', 'image', 'script', 'other'] }
      }] : []
    });
  } catch (e) { st.debug = false; st.msg = 'Debug mode could not be switched on: ' + e.message; }
  draw();
}
function clear() { tests = []; sentTo = []; hits = []; layer = []; wrong = []; byRequest.clear(); next = 1; start = 0; st.sel = null; dropped = false; newPage = false; }
async function connect(id, following) {
  if (id == null || id === tab) return;
  if (saved) { if (following) return; leaveVisit(); }
  const debug = st.debug;
  tab = id; products = new Set(); load++; opened = 0; ids = noIds(); layerKnown = {}; layerTurn++;
  // Glancing at another tab must not lose the list; clicking the icon on another tab starts a fresh one.
  if (following && st.keep) newPage = true;
  else { clear(); st.hide.clear(); st.q = ''; st.tool = 'All'; st.prop = ''; }
  // Never start marking another website's hits by surprise.
  if (debug) { await setDebug(false); st.msg = 'Debug mode was switched off because you moved to another tab.'; }
  await readTab();
}
// Unlocked: go to the web page the person is looking at. Chrome's own pages and this window are passed over.
async function follow() {
  if (st.lock || saved) return;
  try {
    const w = await chrome.windows.getLastFocused({ populate: true, windowTypes: ['normal'] });
    const t = w.tabs?.find(y => y.active);
    if (!st.lock && t && /^https?:/.test(t.url || t.pendingUrl || '')) await connect(t.id, true);
  } catch { /* no browser window open */ }
}
chrome.tabs.onActivated.addListener(follow);
chrome.windows.onFocusChanged.addListener(follow);

/* ---------- Screens ---------- */
let queued = false;
// While the mouse button is down the page is left alone, or a hit arriving mid-click would swallow the click.
let down = null, waiting = false;
const later = () => { if (!queued) { queued = true; setTimeout(() => { queued = false; if (down?.held) waiting = true; else draw(); }, 80); } };
addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, held: true }; }, true);
for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, () => { if (down) down.held = false; if (waiting) { waiting = false; later(); } }, true);
// Search that ignores the separators between words, so 'page name', 'pagename' and 'page-name' all match 'page_name'
const bare = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const hits_q = (hay, q, bq) => { hay = String(hay ?? '').toLowerCase(); return hay.includes(q) || (!!bq && bare(hay).includes(bq)); };
const cp = v => `data-c="${esc(v)}" title="Click to copy"`;
// Adobe sends numbers (eVar1, prop3, list2); their meaning lives in the site's SDR. The person can load it, or TagWeft guesses from the values.
const canon = k => { let m; return (m = /^(?:v|eVar)([1-9]\d{0,2})$/.exec(k)) ? 'eVar' + m[1] : (m = /^(?:c|prop)([1-9]\d?)$/.exec(k)) ? 'prop' + m[1] : (m = /^(?:l|list)([1-3])$/.exec(k)) ? 'list' + m[1] : (m = /^(?:h|hier)([1-5])$/.exec(k)) ? 'hier' + m[1] : k; };
const VARRE = /^(?:eVar\d|prop\d|list\d|hier\d)/;
const vName = k => names[canon(k)] || '';
// Tier 1: the variable holds the same value as a standard field on the same hit, so it is probably that field
function guessField(h, k) {
  if (!h || !VARRE.test(k)) return '';
  const v = h.vars?.[k]; if (v == null || v === '') return '';
  const std = [['Page name', h.page['Page name']], ['Page address', h.page['Page address']], ['Previous page', h.page['Page before']], ['Site section', h.page['Site section']], ['Page type', h.page['Page type']], ['Server', h.page.Server], ['Campaign', h.vars['Campaign (tracking code)']], ['Events', h.details.events], ['Currency', h.details.currency], ['Order ID', h.details.purchaseID || h.details.transactionID], ['Postcode', h.details.zip], ['Region', h.details.state]];
  for (const [n, val] of std) if (val != null && val !== '' && String(val) === String(v)) return n;
  for (const it of h.items || []) { if (it.Product && String(it.Product) === String(v)) return 'Product name'; if (it.Category && String(it.Category) === String(v)) return 'Product category'; }
  return '';
}
// Tier 2: no field matches, but the shape of the value hints at what kind of thing it is
const TOKENS = { plp: 'a page type (listing)', pdp: 'a page type (product)', pcp: 'a page type', clp: 'a page type', home: 'a page type (home)', checkout: 'a page type (checkout)', cart: 'a page type (cart)', ecom: 'a platform or channel', app: 'a platform or channel', web: 'a platform or channel' };
function guessKind(v) {
  const s = String(v ?? '').trim(); if (!s || s.length > 200) return '';
  if (TOKENS[s.toLowerCase()]) return TOKENS[s.toLowerCase()];
  if (/^https?:\/\//i.test(s)) return 'a web address';
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(s)) return 'an email address';
  if (/^(true|false|yes|no|y|n|0|1|on|off|guest|member|anonymous|authenticated|logged[ _-]?(in|out)|signed[ _-]?(in|out))$/i.test(s)) return 'a yes/no or login status';
  if (/^\d{1,2}:\d{2}/.test(s) || /^\d{4}-\d{2}-\d{2}/.test(s) || /\b(mon|tue|wed|thu|fri|sat|sun)(day)?\b/i.test(s)) return 'a date or time';
  if (/^[a-z]{2}[:|/_-][a-z]{2,3}$/i.test(s)) return 'a locale (country and language)';
  if (/^[£$€₹]\s?\d/.test(s) || /^\d+([.,]\d+)?$/.test(s)) return 'a number or amount';
  if (/^[A-Za-z0-9]{12,}$/.test(s) && /\d/.test(s) && /[A-Za-z]/.test(s)) return 'an ID';
  return '';
}
// The loaded name wins; then a field match; then the value's shape
function guessText(h, k) { const f = guessField(h, k); if (f) return 'looks like ' + f; const kind = guessKind(h?.vars?.[k]); return kind ? 'maybe ' + kind : ''; }
// For the side panel: HTML, green for a loaded name and faint for a guess
const varNoteHtml = (h, k) => { const n = vName(k); if (n) return `<small class="vn">${esc(n)}</small>`; const g = guessText(h, k); return g ? `<small class="vn guess">${esc(g)}</small>` : ''; };
const exportLabel = k => vName(k) ? `${k} (${vName(k)})` : k;
// Many products in one cell: shown side by side, copied one per line, so they paste down an Excel column
const cellText = (y, q) => {
  const l = String(y).split('\n'); if (l.length < 2) return esc(y);
  const bq = bare(q), hit = q ? l.filter(x => hits_q(x, q, bq)) : [];
  return hit.length && hit.length < l.length ? `<b>${hit.length} of ${l.length}:</b> ${esc(hit.join(', '))}` : esc(l.join(', '));
};
const goods = h => h.items.map((it, i) => {
  const o = {}; for (const [k, v] of Object.entries(it)) if (/^Product (eVars|events)$/.test(k)) { for (const p of String(v).split('|')) { const e = p.indexOf('='); if (p) o[e < 0 ? p : p.slice(0, e)] = e < 0 ? 'set' : p.slice(e + 1) || '(empty)'; } } else o[k] = v;
  const name = it.item_name || it.Product || it.item_id || it.name || it.id || 'No name';
  return h.items.length === 1 ? kv(o) : `<details class="pr"><summary>${i + 1}. ${esc(name)}</summary>${kv(o)}</details>`;
}).join('');
const kv = (o, as, note) => `<div class="kv">${Object.entries(o).map(([k, v]) => { const n = note ? note(k) : ''; return `<span ${cp(k)}>${esc(k)}${n || ''}</span><div ${cp(v)}>${esc(v)}${as?.[k] ? `<small>sent as ${esc(as[k])}</small>` : ''}</div>`; }).join('')}</div>`;
const COPY = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.2V3A1.5 1.5 0 0 0 9 1.5H3A1.5 1.5 0 0 0 1.5 3v6A1.5 1.5 0 0 0 3 10.5h.2"/></svg>';
const lvl = f => `<span class="tag ${f.level}">${f.level === 'bad' ? 'Fix' : 'Check'}</span>`;
const list = s => [...s].join(', ') || 'None found';
const none = () => saved ? '<div class="empty"><b>This visit has no hits</b><p>It was saved before any hit was seen.</p></div>' : page.gone ? `<div class="empty"><b>That tab was closed</b><p>Open the website again, then click the TagWeft icon on its tab.</p></div>`
  : !page.ok ? `<div class="empty"><b>Chrome does not let tools look at this page</b><p>Go to a website in that tab, or click the TagWeft icon on another tab.</p></div>`
  : `<div class="empty"><b>No hits yet</b><p>Hits sent before this window opened can't be seen.${layer.length || tests.length ? ` ${[layer.length && 'Data layer', tests.length && 'Experiments'].filter(Boolean).join(' and ')} still ${layer.length && tests.length ? 'have' : 'has'} what is in the page, because those stay there, but hits happen once and are gone.` : ''} Reload the page, or click around on it.</p><span class="row"><button class="btn" data-do="reload">Reload the page</button><button class="btn" data-do="openvisit">Open a saved visit</button></span></div>`;
// All means all analytics; ad pixels have a place of their own, unless there is nothing else
const onlyAds = () => hits.length > 0 && hits.every(h => h.ad);
const inTool = h => st.tool === 'All' ? !h.ad || onlyAds() : st.tool === 'Ads' ? h.ad : h.tool === st.tool;
const shown = () => hits.filter(h => !st.hide.has(h.event) && inTool(h) && (!st.prop || h.ids.includes(st.prop)));
const perId = l => { const o = {}; l.forEach(h => h.ids.forEach(x => { o[x] = (o[x] || 0) + 1; })); return o; };
// Every property seen: with several, each gets its own count
// What can be cleared on its own: every property, and tools that name none
const piles = () => { const m = new Map(); for (const h of hits) for (const x of h.ids.length ? h.ids : ['']) { const k = `${h.tool}|${x}`, o = m.get(k) || { k, tool: h.tool, id: x, n: 0 }; o.n++; m.set(k, o); } return [...m.values()].sort((a, b) => (b.id === st.prop) - (a.id === st.prop) || a.tool.localeCompare(b.tool) || a.id.localeCompare(b.id)); };
// One Adobe hit can go to several properties. It leaves the one that is cleared and stays in the others.
function clearOne(k) {
  const o = piles().find(x => x.k === k); if (!o) return;
  hits = hits.filter(h => {
    if (h.tool !== o.tool || (o.id ? !h.ids.includes(o.id) : h.ids.length)) return true;
    if (h.ids.length < 2) return false;
    h.ids = h.ids.filter(x => x !== o.id); h.gone = [...h.gone || [], o.id]; return true;
  });
  if (st.prop === o.id) st.prop = '';
  if (st.tool !== 'All' && !hits.some(inTool)) st.tool = 'All';
  if (!hits.some(h => h.n === st.sel)) st.sel = null;
  say(`Cleared ${o.id || o.tool}. ${hits.length} ${hits.length === 1 ? 'hit' : 'hits'} left.`);
}
const byId = (l, set, one, many) => { const c = perId(l), all = [...new Set([...set, ...Object.keys(c)])]; return all.length < 2 ? { [one]: all[0] || 'None found', 'Hits seen': l.length } : { [many]: `${all.length} on this page`, ...Object.fromEntries(all.map(x => [x, `${c[x] || 0} ${c[x] === 1 ? 'hit' : 'hits'}`])) }; };

const VIEW = {
  summary() {
    const g = hits.filter(h => h.tool === 'Google'), a = hits.filter(h => h.tool === 'Adobe'), last = g.at(-1), lastA = a.at(-1), ev = {}, others = [...new Set(hits.map(h => h.tool))].filter(t => t !== 'Google' && t !== 'Adobe').sort().map(t => { const l = hits.filter(h => h.tool === t), i = Object.keys(perId(l)); return [t, `${l.length} ${l.length === 1 ? 'hit' : 'hits'}${i.length ? `, ${idName(t)} ${i.join(', ')}` : ''}`]; });
    hits.filter(h => !h.ad || onlyAds()).forEach(h => { ev[h.event] = (ev[h.event] || 0) + 1; });
    const card = (name, set, label) => `<div class="card"><h2>${name} <span class="tag ${set.size ? '' : 'no'}">${set.size ? 'On this page' : 'Not found'}</span></h2>${kv({ [label]: list(set) })}</div>`;
    return `<h1>Summary</h1><div class="two"><div class="card"><h2>Google Analytics <span class="tag ${g.length ? '' : 'no'}">${g.length ? 'Sending hits' : ids.ga.size ? 'On this page, no hits yet' : 'Not found yet'}</span></h2>${kv({ ...byId(g, ids.ga, 'Measurement ID', 'Properties'), ...(last ? { Consent: last.visit.Consent || 'Not stated in the hit', 'Debug mode': last.visit['Debug mode'] || last.details.debug_mode ? 'On, hits are marked for DebugView' : 'Off', 'Session ID': last.visit['Session ID'] || 'None' } : {}) })}</div>
    <div class="card"><h2>Adobe Analytics <span class="tag ${a.length ? '' : 'no'}">${a.length ? 'Sending hits' : 'No hits yet'}</span></h2>${kv({ ...byId(a, ids.aa, a.length && a.every(h => h.sdk) ? 'Datastream' : 'Report suite', 'Report suites and datastreams'), ...(lastA ? { 'Sent with': [...new Set(a.map(h => h.sdk ? 'Web SDK' : 'AppMeasurement'))].join(', '), 'Experience Cloud ID': lastA.visit['Experience Cloud ID'] || 'Not in the hit' } : {}) })}</div></div>
    <div class="three">${card('Google Tag Manager', ids.gtm, 'Container ID')}${card('Google Ads', ids.ads, 'Conversion ID')}${card('Adobe Tags', ids.dtm, 'Property')}</div>
    <div class="card"><h2>Adobe variable names</h2>${Object.keys(names).length ? `<div class="fl" style="grid-template-columns:1fr auto auto"><b>${esc(namesFile || 'Loaded')}</b><span class="mut">${Object.keys(names).length} names</span><button class="btn" data-do="dropnames">Remove</button></div>` : '<p class="mut">Adobe sends numbers like eVar1 and prop3. Load your SDR to see what each one means, or TagWeft will guess from the values. A file is two columns: the variable and its name.</p><span class="row"><button class="btn main" data-do="loadnames">Load names</button><button class="btn" data-do="examplenames">Download example</button></span>'}</div>
    <div class="card"><h2>Other tools <button class="btn" data-do="tools">Add a tool</button></h2>${others.length ? kv(Object.fromEntries(others)) : '<div class="tally mut">None seen. TagWeft knows ' + esc(BUILT_IN.slice(0, -1).join(', ') + ' and ' + BUILT_IN.at(-1)) + '. You can add any other tool.</div>'}</div>
    ${hits.length ? `<div class="two"><div class="card"><h2>Events on this visit</h2>${kv(ev)}</div><div class="card"><h2>Checks <span class="tag ${wrong.length ? 'bad' : ''}">${wrong.length ? wrong.length + ' to look at' : 'Nothing found'}</span></h2><div class="kv" style="grid-template-columns:1fr">${wrong.slice(0, 8).map(f => `<div>${esc(f.title)}</div>`).join('') || '<div>No problems in the hits so far.</div>'}${wrong.length > 8 ? `<span>and ${wrong.length - 8} more</span>` : ''}</div></div></div>` : none()}`;
  },
  network() {
    const names = [...new Set(hits.filter(inTool).map(h => h.event))].sort(), q = st.q.trim().toLowerCase(), bq = bare(q), vis = shown(), late = new Set(wrong.filter(f => f.late).map(f => f.n)), flag = new Set([...wrong.map(f => f.n), ...planFaults().map(f => f.n)]);
    const bar = `<h1>Network</h1>${dropped ? `<div class="note">Only the last ${MAX} hits are kept.</div>` : ''}<div class="bar"><input id="q" placeholder="Search names and values" aria-label="Search names and values" value="${esc(st.q)}"><button class="btn ${st.hide.size ? 'act' : ''}" data-do="filter" ${hits.length ? '' : 'disabled'}>Filter events${st.hide.size ? ` (${names.filter(n => !st.hide.has(n)).length} of ${names.length})` : ''}</button><button class="btn" data-do="clear" ${hits.length && !saved ? '' : 'disabled'} ${piles().length > 1 ? 'aria-haspopup="true">Clear ▾' : '>Clear'}</button><button class="btn" data-do="save" aria-haspopup="true">Save or open ▾</button>${st.pop === 'save' ? `<div class="pop menu"><button data-do="excel" ${vis.length ? '' : 'disabled'}><b>Excel</b>Hits side by side, and the checks</button><button data-do="csv" ${vis.length ? '' : 'disabled'}><b>CSV</b>One row per hit, to filter or pivot</button><button data-do="png"><b>Picture</b>This window as you see it</button><button data-do="copypng"><b>Copy picture</b>To paste in a chat or ticket</button><hr><button data-do="savevisit" ${hits.length ? '' : 'disabled'}><b>Save this visit</b>To open in TagWeft later, or send to a colleague</button><button data-do="openvisit"><b>Open a saved visit</b>See it just as it was</button></div>` : ''}${st.pop === 'clear' ? `<div class="pop menu clr">${piles().map(o => `<button data-clear="${esc(o.k)}"><b>${esc(o.id || o.tool)}</b>${o.id ? esc(o.tool) + ', ' : ''}${o.n} ${o.n === 1 ? 'hit' : 'hits'}</button>`).join('')}<hr><button data-do="clearall"><b>Everything</b>All hits, the data layer and the tests</button></div>` : ''}${st.pop === 'filter' ? `<div class="pop"><label><input type="checkbox" data-all ${st.hide.size ? '' : 'checked'}><b>All events</b></label>${names.map(n => `<label><input type="checkbox" data-ev="${esc(n)}" ${st.hide.has(n) ? '' : 'checked'}>${esc(n)}<span>${hits.filter(h => h.event === n).length}</span></label>`).join('')}</div>` : ''}</div>`;
    const both = new Set(vis.map(h => h.tool)).size > 1, many = Object.keys(perId(vis)).length > 1;
    if (!hits.length) return bar + none();
    if (!vis.length) return bar + tools(both) + '<div class="empty"><b>All events are hidden</b><p>Tick some under Filter events, or choose another property.</p></div>';
    let g0 = '';
    const sites = new Set(vis.map(y => { try { return new URL(y.page['Page address']).host; } catch { return ''; } })).size > 1;
    const rows = [['Event', 'Event name', vis.map(y => y.event)], ...table(vis)].filter(([, k, v]) => !q || hits_q(k, q, bq) || v.some(y => hits_q(y, q, bq)));
    const starts = new Set(vis.filter((h, i) => i && h.load !== vis[i - 1].load)), cls = h => (h.n === st.sel ? 'sel ' : '') + (starts.has(h) ? 'nv ' : '');
    const body = rows.map(([g, k, v]) => {
      const head = g === g0 ? '' : `<tr class="g"><td>${esc(g)}</td>${vis.map(() => '<td></td>').join('')}</tr>`; g0 = g;
      // A loaded name is authoritative; a guess is shown only when every hit that has this variable agrees on it
      const vn = vName(k);
      let note = vn ? `<small class="vn">${esc(vn)}</small>` : '';
      if (!vn && VARRE.test(k)) { const gs = new Set(); v.forEach((y, i) => { if (y != null && y !== '') { const gg = guessText(vis[i], k); if (gg) gs.add(gg); } }); if (gs.size === 1) note = `<small class="vn guess">${esc([...gs][0])}</small>`; }
      return head + `<tr><td data-c="${esc(k)}" title="${esc(k)}">${esc(k)}${note}</td>${v.map((y, i) => `<td ${y ? `data-c="${esc(y)}" title="Click to copy: ${esc(y)}${vis[i].sentAs?.[k] ? `\nSent as ${esc(vis[i].sentAs[k])}` : ''}"` : ''} class="${cls(vis[i])}${k === 'After page opened' && late.has(vis[i].n) ? 'late ' : ''}${y == null ? 'e' : vis[i].sentAs?.[k] ? 'via' : ''}">${y == null ? (vis[i].sentAs?.[k] ? `empty (${esc(vis[i].sentAs[k])})` : '–')  : k === 'Page address' ? esc(short(y, sites)) : cellText(y, q)}</td>`).join('')}</tr>`;
    }).join('');
    const h = vis.find(y => y.n === st.sel);
    return `${bar}${tools(both)}<div class="split"><div class="grid"><table><thead><tr><th>Detail</th>${vis.map(y => `<th data-n="${y.n}" tabindex="0" class="${cls(y)}${flag.has(y.n) ? 'f' : ''}" title="Open ${esc(y.event)}
Sent ${(y.at / 1000).toFixed(1)} seconds after the first hit${starts.has(y) ? '\nA new page opened here' : ''}"><button class="cph" data-hit="${y.n}" title="Copy this hit" aria-label="Copy hit ${y.n}">${COPY}</button>${esc(y.event)}<small>${both ? y.tool + ', hit' : 'Hit'} ${y.n}, ${clock(y.t)}${late.has(y.n) ? ', <b>late</b>' : ''}</small>${many ? `<small class="id" title="${esc(y.ids.join(', '))}">${esc(y.ids[0] || (y.tool === 'Google' || y.tool === 'Adobe' ? 'no ID' : y.host))}${y.ids.length > 1 ? ` +${y.ids.length - 1}` : ''}</small>` : ''}</th>`).join('')}</tr></thead><tbody>${body || `<tr><td>Nothing matches</td></tr>`}</tbody></table></div>${h ? `<div class="side"><div class="top"><span>${esc(h.event)}</span><button class="x" data-n="0" aria-label="Close">×</button></div><div class="cps"><button class="btn" data-hit="${h.n}">Copy this hit</button><button class="btn" data-sent="${h.n}">Copy as sent</button><button class="btn" data-report="${h.n}">Report</button>${layer.some(x => x.t < h.t) ? `<button class="btn" data-before="${h.n}">Data layer before</button>` : ''}</div>${[...wrong, ...planFaults()].filter(f => f.n === h.n).map(f => `<div class="fl" style="grid-template-columns:1fr"><div>${lvl(f)} <b>${esc(f.title)}</b><p>${esc(f.why)}</p></div></div>`).join('')}${GROUPS.map(([g, get]) => { const o = get(h); return Object.keys(o).length ? `<h3>${g}${g === 'Products' && h.items.length > 1 ? ` (${h.items.length})` : ''}</h3>${g === 'Products' ? goods(h) : kv(o, h.sentAs, (g === 'eVars and props' || g === 'List variables') ? k => varNoteHtml(h, k) : null)}` : ''; }).join('')}<details><summary>Exactly as sent</summary><div class="kv">${h.raw.map(([k, v]) => `<span>${esc(k)}</span><div ${cp(v)}>${esc(v)}</div>`).join('')}</div></details></div>` : ''}</div>`;
  },
  tests() {
    const all = overall(tests, saved ? Math.max(0, ...tests.map(t => t.load)) : load), run = all.filter(t => !t.flag), flags = all.filter(t => t.flag), quiet = [...products].filter(p => !all.some(t => t.p && (t.p === p || t.p.startsWith(p + ' ')))).sort();
    const row = t => `<div class="ex"><div><b ${cp(testName(t))}>${esc(testName(t))}</b>${t.name && t.id ? `<small>ID <span ${cp(t.id)}>${esc(t.id)}</span></small>` : ''}</div><div><b ${cp(version(t))}>${esc(version(t))}</b>${t.vname && t.vid && !t.held ? `<small>ID <span ${cp(t.vid)}>${esc(t.vid)}</span></small>` : ''}${t.was ? `<small class="chg">Changed, it was ${esc(t.was)}</small>` : ''}</div><div>${esc(t.p || t.by || 'Not named')}${t.p ? '' : '<small>Named by the page or a hit</small>'}</div><div><span class="tag ${t.now ? '' : 'no'}">${t.now ? 'On this page' : 'Earlier page'}</span>${t.n && hits.some(h => h.n === t.n) ? `<small><button class="lnk" data-n="${t.n}">hit ${t.n}</button></small>` : ''}</div></div>`;
    const box = (title, l) => `<div class="card"><h2>${title}</h2><div class="ex exh"><span>Test</span><span>Version shown</span><span>Product</span><span>Seen</span></div>${l.map(row).join('')}</div>`;
    const TIP = { Monetate: 'Press Find a test and type the name or number of one that is running. If it is nowhere on the page, a custom third-party report in Monetate can share it, with this line: <code>window.monetate.campaigns = campaigns;</code>', 'Adobe Target': 'In Adobe Target, switch on the response tokens for activity and experience names, and let the page keep them in <code>ttMETA</code>.' };
    return `<h1>Experiments</h1>${run.length ? box('Tests this visitor is in', run) : `<div class="empty"><b>${quiet.length ? 'TagWeft could not read the tests here' : hits.length ? 'No tests found' : 'No tests seen yet'}</b><p>${!hits.length && !saved ? 'No hits have been seen either, so this page may have loaded before TagWeft was watching. Tests are often named in the hits. Reload the page to see them.</p><button class="btn" data-do="reload">Reload the page</button><p>' : ''}${quiet.length ? 'A testing product is on this page, and tests may well be running. This site keeps their names in a place TagWeft does not know yet. Type one test you know is running, and TagWeft will find the place and remember it.' : 'TagWeft looks for the well-known testing products, and for tests named in hits or in the data layer.'}</p><button class="btn ${quiet.length ? 'main' : ''}" data-do="teach">Find a test</button></div>`}${flags.length ? box('Feature flags', flags) : ''}${quiet.length ? `<div class="card"><h2>On the page, but no test shared</h2>${quiet.map(p => `<div class="fl" style="grid-template-columns:160px 1fr"><b>${esc(p)}</b><div class="mut">${TIP[p] || 'TagWeft cannot tell if a test is running. Press Find a test if you know one is.'}</div></div>`).join('')}</div>` : ''}<div class="hint" style="margin-top:14px"><span>Each hit also shows its tests, under Experiments near the bottom. TagWeft knows ${PRODUCTS.length + 1} testing products by sight. Not all of them share the version.</span>${run.length ? '<button class="btn" data-do="teach">Find a test that is missing</button>' : ''}</div>${rules.length ? `<div class="card"><h2>Places you showed TagWeft</h2>${rules.map((r, i) => `<div class="fl" style="grid-template-columns:1fr 200px auto"><b>${esc(r.label)}</b><span class="mut">${r.host === '*' ? 'Every site' : esc(r.host)}</span><button class="btn" data-rule="${i}">Remove</button></div>`).join('')}</div>` : ''}`;
  },
  layer() {
    const q = st.lq.trim().toLowerCase(), bq = bare(q);
    const bar = `<h1>Data layer</h1><div class="bar"><input id="lq" placeholder="Search names and values" aria-label="Search the data layer" value="${esc(st.lq)}">${layer.length ? '<button class="btn" data-do="clearlayer">Clear</button>' : ''}</div>`;
    if (!layer.length) return bar + `<div class="empty"><b>No data layer found yet</b><p>TagWeft looks for dataLayer, adobeDataLayer, digitalData and utag_data. This page has none of them, or nothing is in them yet.</p></div>`;
    const item = x => {
      const f = flatten(x.value), all = Object.entries(f), hit = q ? all.filter(([k, v]) => hits_q(k, q, bq) || hits_q(v, q, bq)) : all, open = st.open.has(x.id) || (q && hit.length);
      if (q && !hit.length && !hits_q(x.title, q, bq)) return '';
      return `<div class="dl"><div class="dlh"><button class="dlt" data-dl="${x.id}" aria-expanded="${!!open}"><i>${open ? '▾' : '▸'}</i><b>${esc(x.title)}</b> <span class="mut">${esc(x.src)}, ${all.length} ${all.length === 1 ? 'value' : 'values'}</span></button><button class="cph" data-dlc="${x.id}" title="Copy as JSON" aria-label="Copy as JSON">${COPY}</button></div>${open ? kv(Object.fromEntries((q && hit.length ? hit : all).slice(0, 300))) : ''}</div>`;
    };
    // Newest first: what came after the last hit, then what came before each hit
    const main = onlyAds() ? hits : hits.filter(h => !h.ad), out = []; let end = Infinity;
    for (const h of [null, ...[...main].reverse()]) {
      const from = h ? h.t : main.at(-1)?.t ?? -1;
      if (!h) { const l = layer.filter(x => x.t >= from).reverse().map(item).join(''); if (l) out.push(`<div class="card"><h2>${main.length ? 'Since the last hit' : 'So far, before any hit'}</h2>${l}</div>`); end = from; continue; }
      if (h.t < end || h === main.at(-1)) {
        const same = main.filter(y => y.t === h.t), before = main.filter(y => y.t < h.t).at(-1)?.t ?? -Infinity, l = layer.filter(x => x.t < h.t && x.t >= before).reverse().map(item).join('');
        if (l) out.push(`<div class="card" id="before-${h.n}"><h2><span>Before ${same.map(y => `<button class="lnk" data-n="${y.n}">hit ${y.n}, ${esc(y.event)}</button>`).join(' and ')}</span></h2>${l}</div>`);
        end = h.t;
      }
    }
    return bar + '<div class="hint"><span>What the page handed over, newest first. Click a line to open it. The order is close, not exact.</span></div>' + (out.join('') || '<div class="empty"><b>Nothing matches</b></div>');
  },
  plan() {
    const pick = '<button class="btn main" data-do="load">Load a plan</button>', ex = '<button class="btn" data-do="example">Download example</button>', from = `<button class="btn" data-do="from" ${hits.length ? '' : 'disabled'}>Make one from these hits</button>`;
    if (!plan) return `<h1>Tag plan</h1><div class="empty"><b>Compare the website with your tag plan</b><p>Load an Excel or CSV file that lists the events and details a website should send. TagWeft then shows what is right, wrong or not seen yet.</p><div class="row">${pick}${ex}${from}</div></div>`;
    const v = verdict, bad = v.events.filter(e => e.wrong.length), no = v.events.filter(e => !e.seen.length), ok = v.events.filter(e => e.seen.length && !e.wrong.length);
    const tabs = [['all', 'All', v.events.length + v.extra.length], ['bad', 'Wrong', bad.length], ['no', 'Not seen yet', no.length], ['ok', 'Right', ok.length], ['extra', 'Not in the plan', v.extra.length]];
    const name = e => `<b>${esc(e.event)}</b> <span class="mut">${esc([e.tool, e.page && 'on ' + e.page, e.property].filter(Boolean).join(', '))}</span>`;
    const open = ns => ns.slice(0, 4).map(n => `<button class="lnk" data-n="${n}">hit ${n}</button>`).join(', ') + (ns.length > 4 ? ` and ${ns.length - 4} more` : '');
    const row = (cls, tag, head, text) => `<div class="fl pl"><span class="tag ${cls}">${tag}</span><div>${head}${text}</div></div>`;
    const list = { bad: bad.map(e => row('bad', 'Wrong', name(e), e.wrong.map(w => `<p>${esc(saysWrong(w))} <span>(${open(w.ns)})</span>${w.row.note ? `<br><i>${esc(w.row.note)}</i>` : ''}</p>`).join(''))), no: no.map(e => row('no', 'Not seen', name(e), e.near ? `<p>“${esc(e.near)}” came instead. Is it the same event?</p>` : '')), ok: ok.map(e => row('', 'Right', name(e), `<p>${e.rows.length ? `${e.rows.length} ${e.rows.length === 1 ? 'detail' : 'details'} checked in ` : 'Seen in '}${open(e.seen)}</p>`)), extra: v.extra.map(e => row('warn', 'Not in plan', name(e), `<p>${open(e.ns)}</p>`)) };
    const show = st.only === 'all' ? [...list.bad, ...list.no, ...list.ok, ...list.extra] : list[st.only];
    return `<h1>Tag plan</h1><div class="card"><h2>${esc(planName)}<span class="row"><button class="btn" data-do="result" ${hits.length ? '' : 'disabled'}>Download result</button><button class="btn" data-do="load">Load another</button><button class="btn" data-do="unload">Remove</button></span></h2><div class="tally">${v.events.length - no.length} of ${v.events.length} planned events seen. ${bad.length ? `${bad.length} ${bad.length === 1 ? 'has' : 'have'} something wrong.` : hits.length ? 'Nothing wrong so far.' : 'Click around on the website to begin.'}</div></div>
    <div class="hint"><div class="seg">${tabs.map(([k, l, c]) => `<button data-only="${k}" class="${st.only === k ? 'on' : ''}" aria-pressed="${st.only === k}">${l} (${c})</button>`).join('')}</div></div><div class="card">${show.join('') || '<div class="tally">Nothing here.</div>'}</div>`;
  },
  checks() {
    if (!hits.length) return '<h1>Checks</h1>' + none();
    return `<h1>Checks</h1><div class="card"><h2>${wrong.length ? `${wrong.length} ${wrong.length === 1 ? 'thing' : 'things'} to look at in ${hits.length} hits` : `Nothing wrong found in ${hits.length} hits`}</h2>${wrong.map(f => `<div class="fl">${lvl(f)}<div><b>${esc(f.title)}</b><p>${esc(f.why)}</p></div><span class="row"><button class="btn" data-n="${f.n}">Open hit ${f.n}</button><button class="btn" data-report="${f.n}">Report</button></span></div>`).join('')}</div>`;
  }
};
const idPick = () => { const c = perId(hits.filter(inTool)), k = Object.keys(c); return k.length > 1 ? `<select id="prop" aria-label="Property"><option value="">All properties (${k.length})</option>${k.map(x => `<option ${x === st.prop ? 'selected' : ''} value="${esc(x)}">${esc(x)} (${c[x]})</option>`).join('')}</select>` : ''; };
const tools = () => { const l = [...new Set(hits.filter(h => !h.ad).map(h => h.tool))].sort((a, b) => (b === 'Google') - (a === 'Google') || (b === 'Adobe') - (a === 'Adobe') || a.localeCompare(b)), ads = hits.filter(h => h.ad).length, k = ['All', ...(l.length > 1 ? l : []), ...(ads && l.length ? ['Ads'] : [])]; return `<div class="hint">${k.length > 1 ? `<div class="seg">${k.map(t => `<button data-tool="${esc(t)}" class="${st.tool === t ? 'on' : ''}" aria-pressed="${st.tool === t}">${t === 'All' && ads ? 'Analytics' : t === 'Ads' ? `Ads (${ads})` : esc(t)}</button>`).join('')}</div>` : ''}${idPick()}<span>Click any name or value to copy it. Click a hit's name to open it. Arrow keys move from hit to hit.</span></div>`; };
let toastEnd;
const say = t => { const o = $('#toast'); o.textContent = t; o.classList.add('on'); clearTimeout(toastEnd); toastEnd = setTimeout(() => o.classList.remove('on'), t.length > 30 ? 4500 : 2200); };
async function copy(textToCopy, said) {
  try { await navigator.clipboard.writeText(textToCopy); } catch { said = 'Chrome did not allow copying'; }
  const t = $('#toast'); t.textContent = said; t.classList.add('on');
  clearTimeout(toastEnd); toastEnd = setTimeout(() => t.classList.remove('on'), 1800);
}
const sw = (id, label, on, tip) => `<button class="sw" role="switch" aria-checked="${on}" data-do="${id}" ${saved ? 'disabled' : ''} title="${tip}">${label} <i></i></button>`;
const planFaults = () => (verdict?.events || []).flatMap(e => e.wrong.flatMap(w => w.ns.map(n => ({ n, level: 'bad', title: 'Tag plan: ' + saysWrong(w), why: w.row.note || `From your plan, ${e.event}.` }))));
async function openPlan(f) {
  try {
    const r = await loadPlan(f);
    plan = r.plan; planName = f.name; st.only = 'all'; st.msg = '';
    await chrome.storage.local.set({ plan: { name: f.name, rows: r.rows } });
  } catch (e) { st.msg = `${f.name} could not be loaded. ${e.message}`; }
  draw();
}
function draw() {
  wrong = check(hits);
  verdict = plan && judge(plan, hits);
  // Keep the place, the search box and an opened raw list while new hits come in
  for (const h of hits) h.tests = Object.fromEntries(tests.filter(t => t.load === h.load && !t.flag).map(t => [(t.p || t.by ? (t.p || t.by) + ': ' : '') + testName(t), version(t)]));
  const nTests = new Set(tests.filter(t => !t.flag).map(t => `${t.p}|${t.id || t.name}`)).size;
  const g = $('.grid'), s = $('.side'), pos = [g?.scrollLeft, g?.scrollTop, s?.scrollTop, $('main').scrollTop], end = g && g.scrollLeft + g.clientWidth >= g.scrollWidth - 4;
  const raw = $('.side details')?.open, was = $('.side')?.dataset.n, a = document.activeElement, caret = a?.id === 'q' || a?.id === 'lq' ? [a.id, a.selectionStart, a.selectionEnd] : null, popTop = $('.pop')?.scrollTop;
  let host = ''; try { host = new URL(page.url).hostname; } catch { /* no page yet */ }
  $('header').innerHTML = `<div class="logo"><svg viewBox="0 0 24 24" fill="none" stroke="#0b6b63" stroke-width="2.4" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="7.5"/><path d="M16.2 16.2 21 21M7.5 12.5v-1.5M10.5 12.5V8M13.5 12.5V9.7"/></svg>TagWeft</div><div class="page" title="${esc(page.url)}"><span class="dot ${saved || page.gone || !page.ok ? 'off' : ''}"></span>${saved ? `Saved visit: ${esc(host || 'no address')}${page.title ? ', ' + esc(page.title) : ''}` : page.gone ? 'Tab closed' : page.ok ? `${st.lock ? 'Locked to' : 'Following'} ${esc(host)}${page.title ? ', ' + esc(page.title) : ''}` : 'Not connected'}</div>${sw('lock', `<svg class="pad" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="${st.lock ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V5a3 3 0 0 1 5.8-1'}"/></svg>Lock to tab`, st.lock, st.lock ? 'Stays on this tab. Switch off to follow the tab you are looking at' : 'Follows the tab you are looking at. Switch on to stay on this one')}${sw('keep', 'Keep hits', st.keep, 'Keep the hits when the page changes')}${sw('debug', 'Debug mode', st.debug, 'Google only: mark hits from this tab so they show in DebugView')}`;
  const b = (v, l, c = '') => `<button data-v="${v}" class="${st.view === v ? 'on' : ''}">${l}${c}</button>`;
  $('nav').innerHTML = `${b('summary', 'Summary')}<h4>Tools</h4>${b('network', 'Network', hits.length ? `<b>${hits.length}</b>` : '')}${b('layer', 'Data layer', layer.length ? `<b>${layer.length}</b>` : '')}${b('tests', 'Experiments', nTests ? `<b>${nTests}</b>` : '')}${b('checks', 'Checks', wrong.length ? `<b class="r">${wrong.length}</b>` : '')}${b('plan', 'Tag plan', verdict?.events.some(e => e.wrong.length) ? `<b class="r">${verdict.events.filter(e => e.wrong.length).length}</b>` : '')}<button class="how" data-do="guide">How to read this</button><footer>TagWeft ${esc(APP.version)}<br>Created by <a href="https://www.linkedin.com/in/deoremeghan" target="_blank" rel="noreferrer">${esc(APP.author)}</a><br><a href="https://github.com/deoremeghan/Tagweft/blob/main/PRIVACY.md" target="_blank" rel="noreferrer">Privacy</a></footer>`;
  let view;
  try { view = VIEW[st.view](); } catch (e) { view = `<div class="empty"><b>This page could not be shown</b><p>${esc(e.message)}</p><p>Send a picture of this to the maker of TagWeft. Clear on the Network page often helps.</p></div>`; }
  $('main').innerHTML = (saved ? `<div class="note upd"><span>You are looking at a saved visit${saved.at ? ' from ' + esc(new Date(saved.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })) : ''}${saved.hidden ? ', with email addresses hidden' : ''}${saved.skipped ? `. ${saved.skipped} could not be read` : ''}. Live hits are paused.</span><button class="btn" data-do="leavevisit">Back to live</button></div>` : '') + (ready && !saved ? `<div class="note upd"><span>TagWeft ${esc(ready)} is ready. The window closes and opens again on this tab${hits.length ? ', and the list starts empty' : ''}.</span><button class="btn" data-do="update">Update now</button></div>` : '') + (st.msg ? `<div class="note">${esc(st.msg)}</div>` : '') + view;
  const g2 = $('.grid'), s2 = $('.side');
  if (s2) { s2.dataset.n = st.sel; if (was === String(st.sel)) { s2.scrollTop = pos[2] || 0; s2.querySelector('details').open = !!raw; } }
  if (g2 && g) { g2.scrollLeft = end && st.sel == null ? 1e7 : pos[0]; g2.scrollTop = pos[1]; } else if (g2 && st.sel == null) g2.scrollLeft = 1e7;
  $('main').scrollTop = pos[3];
  if ($('.pop')) $('.pop').scrollTop = popTop || 0;
  if (caret && $('#' + caret[0])) { $('#' + caret[0]).focus(); $('#' + caret[0]).setSelectionRange(caret[1], caret[2]); }
}
function show(n) {
  st.sel = n || null; st.view = 'network';
  if (n) { const h = hits.find(y => y.n === n); st.hide.delete(h?.event); if (h && !inTool(h)) st.tool = h.ad ? 'Ads' : 'All'; if (!h?.ids.includes(st.prop)) st.prop = ''; }
  draw();
  const th = $(`th[data-n="${n}"]`), g = $('.grid');
  if (th && g && (th.offsetLeft - g.scrollLeft < 172 || th.offsetLeft + th.offsetWidth > g.scrollLeft + g.clientWidth)) g.scrollLeft = th.offsetLeft - 180;
}
// Arrow keys: left and right go hit by hit, up and down move the rows. With a hit open, left and right open the one beside it.
function keys(e) {
  const g = $('.grid'), box = g || $('main'), k = e.key, page = box.clientHeight - 80;
  const down = { ArrowDown: 70, ArrowUp: -70, PageDown: page, PageUp: -page }[k];
  if (down) { e.preventDefault(); box.scrollTop += down; return; }
  if (!g) { if (k === 'Home' || k === 'End') { e.preventDefault(); box.scrollTop = k === 'Home' ? 0 : 1e7; } return; }
  const cols = [...g.querySelectorAll('th[data-n]')]; if (!cols.length) return;
  e.preventDefault();
  if (st.sel != null) {
    const i = cols.findIndex(c => +c.dataset.n === st.sel), to = k === 'Home' ? 0 : k === 'End' ? cols.length - 1 : Math.min(cols.length - 1, Math.max(0, i + (k === 'ArrowRight' ? 1 : -1)));
    if (to !== i) show(+cols[to].dataset.n);
    return;
  }
  const at = c => c.offsetLeft - cols[0].offsetLeft, x = g.scrollLeft;
  g.scrollLeft = k === 'Home' ? 0 : k === 'End' ? 1e7 : k === 'ArrowRight' ? at(cols.find(c => at(c) > x + 2) || cols.at(-1)) : at(cols.findLast(c => at(c) < x - 2) || cols[0]);
}
function save(blob, ext, what = '') {
  let host = 'hits'; try { host = new URL(page.url).hostname; } catch { /* keep */ }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `TagWeft ${what === 'example tag plan' ? '' : host + ' '}${what && what + ' '}${new Date().toLocaleDateString('en-CA')}.${ext}`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
// The problem, the page, the hit and a picture of it, for a ticket. Shown first, so it can be read and changed.
let shot = null;
async function openReport(n) {
  show(n);
  const h = hits.find(y => y.n === n); if (!h) return;
  $('.side').scrollTop = 0; $('#toast').classList.remove('on');
  await new Promise(r => setTimeout(r, 300));
  shot = null;
  try { shot = await (await fetch(await chrome.tabs.captureVisibleTab((await chrome.windows.getCurrent()).id, { format: 'png' }))).blob(); } catch { /* the text still works */ }
  const ua = navigator.userAgentData, browser = `${ua?.brands?.find(b => /Chrome|Edge/.test(b.brand))?.brand || 'Chrome'} ${ua?.brands?.find(b => /Chrom|Edge/.test(b.brand))?.version || ''} on ${ua?.platform || 'computer'}`;
  const last = layer.filter(x => x.t < h.t && x.src !== 'digitalData' && x.src !== 'utag_data').at(-1);
  $('#rtext').value = report(h, [...wrong, ...planFaults()].filter(f => f.n === n), new Date(h.t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'medium' }), browser, last && `${last.src}: ${JSON.stringify(last.value, null, 2)}`, exportLabel);
  const img = $('#rpic'); URL.revokeObjectURL(img.src); img.hidden = !shot; if (shot) img.src = URL.createObjectURL(shot);
  $('#rcopypic').disabled = $('#rsavepic').disabled = !shot; $('#rsaid').textContent = '';
  $('#report').showModal();
  $('#rtext').setSelectionRange(0, 0); $('#rtext').scrollTop = 0;
}
// Tools a person adds: a name and part of the address their hits go to
function listOwn(note = '') {
  $('#olist').innerHTML = own.map((t, i) => `<div class="fl"><b>${esc(t.name)}</b><span class="mut">${esc(t.match)}</span><button class="btn" data-drop="${i}">Remove</button></div>`).join('') || '<div class="tally mut">None added yet.</div>';
  $('#onote').textContent = note;
}
const keepOwn = () => chrome.storage.local.set({ own });
$('#oform').onsubmit = e => {
  e.preventDefault();
  const name = $('#oname').value.trim().slice(0, 40), match = $('#omatch').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\*/g, '');
  if (!name || !match) return listOwn('Fill in both boxes.');
  if (match.length < 5 || !/[./]/.test(match)) return listOwn('The address is too short. Use something like api.tool.com/track.');
  if (['google', 'adobe', 'all', 'ads', ...BUILT_IN.map(x => x.toLowerCase())].includes(name.toLowerCase()) || own.some(t => t.name.toLowerCase() === name.toLowerCase())) return listOwn('That name is already in use.');
  own.push({ name, match }); keepOwn(); $('#oform').reset(); listOwn(`${name} is added. Reload the website to see its hits.`);
};
$('#olist').onclick = e => { const b = e.target.closest('[data-drop]'); if (b) { own.splice(+b.dataset.drop, 1); keepOwn(); listOwn(); } };
// A saved visit takes the place of the live list. The live list waits untouched, and comes back after.
// A two-column file: variable, friendly name. Anything that is not a real Adobe variable is ignored.
function readNames(rows) {
  const out = {};
  for (const line of rows.slice(0, 2000)) { const [a, b] = line; const k = canon(String(a || '').trim()); const n = String(b || '').trim().slice(0, 120); if (VARRE.test(k) && n) out[k] = n; }
  return out;
}
$('#names').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    if (f.size > 2e6) throw new Error('That file is too large.');
    const text = await f.text(), rows = text.split(/\r?\n/).filter(Boolean).map(l => { const c = l.split(/[,\t;]/); return [c[0], c.slice(1).join(' ')]; });
    const map = readNames(rows);
    if (!Object.keys(map).length) { say('No Adobe variables found in that file. Use two columns: the variable (eVar1) and its name.'); return; }
    names = map; namesFile = f.name; chrome.storage.local.set({ names: { map: rows, file: f.name } }); say(`${Object.keys(map).length} variable names loaded.`); draw();
  } catch (x) { say(x.message); }
};
$('#visit').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    if (f.size > 6e7) throw new Error('This file is too large.');
    const v = openVisit(await f.text());
    if (st.debug) await setDebug(false);
    const live = saved?.live || { hits, layer, tests, products, ids, page, next, start, dropped, layerId, load, opened, newPage, st: { sel: st.sel, hide: st.hide, tool: st.tool, prop: st.prop, q: st.q, lq: st.lq } }, moved = saved?.moved;
    saved = { live, moved, at: v.savedAt, hidden: v.hiddenEmails, skipped: v.skipped };
    ({ hits, layer, tests, products, ids, page, next } = v); dropped = false;
    Object.assign(st, { sel: null, hide: new Set(), tool: 'All', prop: '', q: '', lq: '', view: 'network' }); st.open.clear(); draw();
  } catch (x) { say(x.message); }
};
function leaveVisit() {
  if (!saved) return;
  const { live, moved } = saved; saved = null;
  ({ hits, layer, tests, products, ids, page, next, start, dropped, layerId, load, opened, newPage } = live); Object.assign(st, live.st); st.open.clear();
  if (moved) { if (!st.keep) clear(); newPage = true; load++; opened = moved; layerKnown = {}; layerTurn++; ids = noIds(); products = new Set(); }
  readTab();
}
$('#vclose').onclick = () => $('#keepv').close();
$('#vsave').onclick = () => { const v = { hits, layer, tests, page, load, own, version: APP.version, products: [...products], ids: Object.fromEntries(Object.entries(ids).map(([k, x]) => [k, [...x]])) }; save(new Blob([pack(v, $('#vmail').checked)], { type: 'application/json' }), 'json', 'visit'); $('#keepv').close(); say('Visit saved'); };
// Show TagWeft where the tests are: find one by name, check the preview, and that place is read from then on
const WHERE = { page: 'In the page', local: 'Kept by the browser', session: 'Kept for this visit', cookie: 'Cookie', layer: 'Data layer', code: 'In the page code', sent: 'Sent to' };
const placeName = f => f.kind === 'hit' ? `${f.tool}: ${f.path[0]}` : `${WHERE[f.kind]}: ${f.path.join('.')}`;
let teach = { list: [], pick: -1, rule: null, q: '', word: '' };
async function findTest(q) {
  const found = [], put = f => { const k = `${f.kind}|${f.tool || ''}|${f.path.map(x => /^\d+$/.test(x) ? '*' : x).join('.')}`, o = found.find(x => x.k === k); if (o) o.times++; else found.push({ ...f, k, times: 1 }); }, low = q.toLowerCase(), blow = bare(q);
  for (const h of [...hits].reverse()) for (const [k, v] of Object.entries(hitFields(h))) if (hits_q(v, low, blow)) put({ kind: 'hit', tool: h.tool, path: [k], value: String(v) });
  const walk = (v, path, near) => { if (v && typeof v === 'object') { const n = Object.fromEntries(Object.entries(v).filter(([, y]) => y != null && typeof y !== 'object').slice(0, 25).map(([x, y]) => [x, String(y)])); for (const [k, x] of Object.entries(v)) if (path.length < 10) { if (x && typeof x === 'object' && hits_q(k, low, blow)) put({ kind: 'layer', path: [...path, k], value: '', key: true, inside: Object.fromEntries(Object.entries(x).filter(([, y]) => y != null && typeof y !== 'object').map(([a, y]) => [a, String(y)])) }); walk(x, [...path, k], n); } } else if (v != null && path.length && (hits_q(v, low, blow) || hits_q(path.at(-1), low, blow))) put({ kind: 'layer', path, value: String(v), near, key: !String(v).toLowerCase().includes(low) }); };
  for (const x of [...layer].reverse()) walk(x.value, []);
  let failed = '';
  if (!saved && tab != null && page.ok && !page.gone) try {
    const [o] = await chrome.scripting.executeScript({ target: { tabId: tab }, world: 'MAIN', func: findInPage, args: [q] });
    for (const f of o?.result?.found || []) if (!/^(dataLayer|digitalData|utag_data|adobeDataLayer)$/.test(f.path[0]) || f.kind !== 'page') put(f);
    if (o?.result?.code) put({ kind: 'code', path: ['script'], value: o.result.code });
  } catch { failed = ' The page itself could not be searched. Reload it and try again.'; }
  for (const s of sentTo) { let t = s.text; try { t = decodeURIComponent(t); } catch { /* as it is */ } const i = t.toLowerCase().indexOf(low); if (i >= 0) put({ kind: 'sent', path: [s.product], value: t.slice(Math.max(0, i - 60), i + 140) }); }
  return { found: found.slice(0, 40), failed };
}
const learns = f => !['code', 'sent'].includes(f.kind);
function drawTeach() {
  const { list, pick, rule, q } = teach, f = list[pick], opt = (v, on, t) => `<option value="${esc(v)}" ${v === on ? 'selected' : ''}>${esc(t)}</option>`, say1 = c => c === '' ? 'Nothing' : c === ' ' ? 'A space' : c;
  $('#tlist').innerHTML = list.map((x, i) => `<div class="fl ${i === pick ? 'on' : ''}"><div><b>${esc(x.kind === 'sent' ? 'Sent to ' + x.path[0] : placeName(x))}</b>${x.times > 1 ? ` <span class="mut">${x.times} times</span>` : ''}<p>${esc((x.value || Object.entries(x.inside || {}).map(([a, b]) => `${a}: ${b}`).join(', ') || '(a group of values)').slice(0, 220))}</p></div>${learns(x) ? `<button class="btn" data-place="${i}">${i === pick ? 'Chosen' : 'Read tests from here'}</button>` : '<span class="mut">To look at only</span>'}</div>`).join('');
  $('#tpick').hidden = !f; if (!f) return;
  const fields = Object.keys(f.near || f.inside || {}), got = f.kind === 'hit' ? hits.filter(h => h.tool === f.tool).slice(-1).map(() => ({ value: f.value })) : null;
  $('#tform').innerHTML = rule.mode === 'text' ? `<label>Between two tests<select data-set="between">${opt('', rule.between, 'Nothing, only one test')}${BETWEEN.map(c => opt(c, rule.between, say1(c))).join('')}</select></label><label>Between test and version<select data-set="split">${opt('', rule.split, 'Nothing, no version')}${SPLIT.map(c => opt(c, rule.split, say1(c))).join('')}</select></label>`
    : rule.mode === 'fields' ? `<label>Test name<select data-set="name">${f.inside ? opt('(key)', rule.name, 'The name of the group') : ''}${fields.map(k => opt(k, rule.name, k)).join('')}</select></label><label>Version<select data-set="ver">${fields.map(k => opt(k, rule.ver, k)).join('')}</select></label>` : '<p>Each name is read as a test, and its value as the version.</p>';
  const one = rule.mode === 'text' ? [{ value: f.value }] : rule.mode === 'map' ? [{ fields: f.near || {} }] : [{ key: f.path.at(-1), fields: f.near || f.inside || {} }], seen = testsIn(rule, one);
  $('#tshow').innerHTML = seen.length ? seen.slice(0, 12).map(t => `<div class="fl"><b>${esc(testName(t))}</b><span>${esc(version(t))}</span></div>`).join('') + (seen.length > 12 ? `<div class="tally mut">And ${seen.length - 12} more.</div>` : '') : '<div class="tally mut">Nothing can be read this way. Change the choices above.</div>';
  $('#tsave').disabled = !seen.length;
}
function openTeach(word) { teach = { list: [], pick: -1, rule: null, q: '', word }; $('#tq').value = ''; $('#tnote').textContent = ''; drawTeach(); $('#tword').hidden = !word; $('#tword').textContent = `Look for anything named ${word}`; $('#teach').showModal(); $('#tq').focus(); }
async function runFind(q) {
  q = q.trim(); if (q.length < 3) { $('#tnote').textContent = 'Type at least 3 letters or numbers.'; return; }
  $('#tnote').textContent = 'Looking…'; const { found, failed } = await findTest(q);
  Object.assign(teach, { list: found, pick: -1, rule: null, q });
  $('#tnote').textContent = (found.length ? `Found in ${found.length} ${found.length === 1 ? 'place' : 'places'}. Choose the one that holds the test and its version.` : `"${q}" is nowhere in the hits, the data layer, the page or what the browser keeps for this site. Check the spelling, or try the test's number.`) + failed; drawTeach();
}
$('#tfind').onsubmit = e => { e.preventDefault(); runFind($('#tq').value); };
$('#tword').onclick = () => { $('#tq').value = teach.word; runFind(teach.word); };
$('#tclose').onclick = () => $('#teach').close();
$('#tlist').onclick = e => {
  const b = e.target.closest('[data-place]'); if (!b) return; const f = teach.list[teach.pick = +b.dataset.place], quiet = [...products].filter(p => !tests.some(t => t.p === p));
  teach.rule = { name: '', ver: '', between: '', split: '', ...guess(f, teach.q), kind: f.kind, tool: f.tool || '', label: placeName({ ...f, path: f.path.map(x => /^\d+$/.test(x) ? '*' : x) }), product: quiet.length === 1 ? quiet[0] : '', host: hostOf(page.url) };
  $('#thost').textContent = hostOf(page.url) || 'this site'; $('#tonly').checked = true; drawTeach(); $('#tpick').scrollIntoView({ block: 'nearest' });
};
$('#tform').onchange = e => { const k = e.target.dataset.set; if (k) { teach.rule[k] = e.target.value; drawTeach(); } };
const keepRules = () => chrome.storage.local.set({ rules });
$('#tsave').onclick = () => {
  const x = goodRule({ ...teach.rule, host: $('#tonly').checked ? teach.rule.host : '*' }); if (!x) { $('#tnote').textContent = 'Open a website first, then try again.'; return; }
  rules = rules.filter(r => !(r.label === x.label && r.host === x.host)); rules.push(x); keepRules(); $('#teach').close();
  if (x.kind === 'hit') hits.forEach(readTests);
  if (x.kind === 'layer') layer.forEach(l => { if (x.host === '*' || hostOf(l.site) === x.host) addTests(testsIn(x, readEntry(x.path, l.value)), here(undefined, l.t)); });
  askPage(); say('Saved. Tests are read from there now.'); draw();
};
$('#gclose').onclick = () => $('#guide').close();
$('#guide').onclick = e => { if (e.target.id === 'guide') e.target.close(); };
$('#oclose').onclick = () => $('#own').close();
const said = t => { $('#rsaid').textContent = t; };
$('#rcopy').onclick = async () => { try { await navigator.clipboard.writeText($('#rtext').value); said('Text copied. Paste it in the ticket.'); } catch { said('Chrome did not allow copying.'); } };
$('#rcopypic').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': shot })]); said('Picture copied. Paste it under the text.'); } catch { said('Chrome did not allow copying the picture.'); } };
$('#rsavepic').onclick = () => { save(shot, 'png', 'report'); said('Picture saved.'); };
$('#rclose').onclick = () => $('#report').close();
async function picture(toClipboard) {
  st.pop = ''; draw(); $('#toast').classList.remove('on');
  await new Promise(r => setTimeout(r, 250));
  try {
    const w = await chrome.windows.getCurrent(), blob = await (await fetch(await chrome.tabs.captureVisibleTab(w.id, { format: 'png' }))).blob();
    if (toClipboard) await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); else save(blob, 'png');
    say(toClipboard ? 'Picture copied' : 'Picture saved');
  } catch (e) { say('The picture could not be made: ' + e.message); }
}
function excel() {
  const vis = shown();
  const rows = [['Group', 'Detail', ...vis.map(h => `${h.n}. ${h.event}`)], ['', 'Seconds since first hit', ...vis.map(h => (h.at / 1000).toFixed(1))], ...table(vis).filter(([g, k]) => !(g === 'Timing' && k === 'Since first hit')).map(([g, k, v]) => [g, exportLabel(k), ...v])];
  const f = wrong.filter(y => vis.some(h => h.n === y.n));
  const file = workbook([{ name: 'Network', rows, freeze: 2, widths: [18, 26, ...vis.map(() => 28)] }, { name: 'Checks', rows: [['Level', 'What', 'Why', 'Hit'], ...f.map(y => [y.level === 'bad' ? 'Fix' : 'Check', y.title, y.why, y.n])], widths: [10, 44, 70, 8] }, ...(tests.length ? [{ name: 'Experiments', rows: [['Product', 'Test', 'Test ID', 'Version', 'Version ID', 'Kind', 'Page'], ...tests.map(t => [t.p || t.by || '', testName(t), t.id, version(t), t.vid, t.flag ? 'Flag' : 'Test', t.page])], widths: [20, 36, 20, 28, 20, 8, 50] }] : []), ...(layer.length ? [{ name: 'Data layer', rows: [['Before hit', 'From', 'Entry', 'Name', 'Value'], ...layer.slice(-300).flatMap(x => { const h = hits.find(y => y.t > x.t); return Object.entries(flatten(x.value)).slice(0, 300).map(([k, v]) => [h ? h.n : '', x.src, x.title, k, v]); })], widths: [10, 18, 30, 40, 60] }] : [])]);
  save(file, 'xlsx');
}
document.addEventListener('click', e => {
  if (st.msg) { st.msg = ''; later(); }
  const v = e.target.closest('[data-v]'), n = e.target.closest('[data-n]:not(.side)'), d = e.target.closest('[data-do]')?.dataset.do;
  const hit = e.target.closest('[data-hit]'), sent = e.target.closest('[data-sent]'), tool = e.target.closest('[data-tool]'), c = e.target.closest('[data-c]'), one = (hit || sent) && hits.find(h => h.n === +(hit?.dataset.hit || sent.dataset.sent));
  const rep = e.target.closest('[data-report]'), dl = e.target.closest('[data-dl]'), dlc = e.target.closest('[data-dlc]'), bef = e.target.closest('[data-before]');
  if (rep) return openReport(+rep.dataset.report);
  if (dlc) { const x = layer.find(y => y.id === +dlc.dataset.dlc); return x && copy(JSON.stringify(x.value, null, 2), `Copied from ${x.src}: ${x.title}`); }
  if (dl) { const i = +dl.dataset.dl; st.open.has(i) ? st.open.delete(i) : st.open.add(i); return draw(); }
  if (bef) { const h = hits.find(y => y.n === +bef.dataset.before), x = layer.filter(y => y.t < h.t).at(-1); st.lq = ''; if (x) st.open.add(x.id); st.view = 'layer'; draw(); $(`[data-dl="${x?.id}"]`)?.scrollIntoView({ block: 'center' }); return; }
  if (one) return copy(hit ? asText(one) : asSent(one), hit ? `Copied hit ${one.n}: ${one.event}` : `Copied hit ${one.n} as sent`);
  // Dragging over part of a value marks it as usual; anything shorter is a click, also right after a double click
  if (c && !st.pop) { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 24 && getSelection().toString()) return; getSelection().removeAllRanges(); c.classList.add('done'); setTimeout(() => c.classList.remove('done'), 600); const v0 = c.dataset.c, many = v0.split('\n').length; return copy(v0, many > 1 && c.tagName === 'TD' ? `Copied ${many} values, one per line` : `Copied: ${v0.length > 60 ? v0.slice(0, 60) + '…' : v0}`); }
  const gone = e.target.closest('[data-rule]'); if (gone) { const [x] = rules.splice(+gone.dataset.rule, 1); keepRules(); if (x) tests = tests.filter(t => t.by !== x.label); return draw(); }
  const pile = e.target.closest('[data-clear]'); if (pile) { st.pop = ''; clearOne(pile.dataset.clear); return draw(); }
  if (tool) { st.tool = tool.dataset.tool; st.prop = ''; return draw(); }
  if (st.pop && !e.target.closest('.pop') && d !== 'filter' && d !== 'save' && d !== 'clear') { st.pop = ''; if (!v && !n && !d) return draw(); }
  if (v) { st.view = v.dataset.v; draw(); }
  else if (d === 'keep') { st.keep = !st.keep; chrome.storage.local.set({ keep: st.keep }); draw(); }
  else if (d === 'lock') { st.lock = !st.lock; chrome.storage.local.set({ lock: st.lock }); draw(); follow(); }
  else if (d === 'debug') setDebug(!st.debug);
  else if (d === 'filter' || d === 'save') { st.pop = st.pop === d ? '' : d; draw(); }
  else if (d === 'clear') { if (piles().length > 1) st.pop = st.pop === d ? '' : d; else { clear(); st.prop = ''; } draw(); }
  else if (d === 'clearall') { st.pop = ''; clear(); st.prop = ''; st.tool = 'All'; draw(); }
  else if (d === 'clearlayer') { layer = []; say('Data layer cleared. New pushes will still show.'); draw(); }
  else if (d === 'excel') { st.pop = ''; draw(); excel(); }
  else if (d === 'csv') { st.pop = ''; draw(); save(new Blob([asCsv(shown(), exportLabel)], { type: 'text/csv' }), 'csv'); }
  else if (d === 'load') $('#file').click();
  else if (d === 'update') update();
  else if (d === 'openvisit') { st.pop = ''; draw(); $('#visit').click(); }
  else if (d === 'savevisit') { st.pop = ''; draw(); $('#vmail').checked = true; $('#keepv').showModal(); }
  else if (d === 'leavevisit') { leaveVisit(); draw(); }
  else if (d === 'teach') openTeach([...products].find(p => !tests.some(t => t.p === p)) || '');
  else if (d === 'guide') { $('#guide').showModal(); $('#guide').scrollTop = 0; }
  else if (d === 'tools') { listOwn(); $('#own').showModal(); }
  else if (d === 'example') save(example(), 'xlsx', 'example tag plan');
  else if (d === 'from') save(planFrom(hits), 'xlsx', 'tag plan');
  else if (d === 'result') save(results(verdict), 'xlsx', 'tag plan result');
  else if (d === 'unload') { plan = null; planName = ''; chrome.storage.local.remove('plan'); draw(); }
  else if (d === 'loadnames') { $('#names').click(); }
  else if (d === 'dropnames') { names = {}; namesFile = ''; chrome.storage.local.remove('names'); draw(); }
  else if (d === 'examplenames') { save(new Blob(['variable,name\r\neVar1,Page name\r\neVar5,Customer type\r\nprop3,Internal search\r\nlist2,Product categories\r\nhier1,Site hierarchy\r\n'], { type: 'text/csv' }), 'csv', 'variable-names'); }
  else if (e.target.closest('[data-only]')) { st.only = e.target.closest('[data-only]').dataset.only; draw(); }
  else if (d === 'png' || d === 'copypng') picture(d === 'copypng');
  else if (d === 'reload') chrome.tabs.reload(tab);
  else if (n) show(+n.dataset.n);
});
document.addEventListener('keydown', e => {
  if ($('dialog[open]')) return;
  if (e.key === 'Enter' && e.target.matches('th[data-n]')) show(+e.target.dataset.n);
  if (/^(Arrow|Page|Home$|End$)/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.target.matches('input, select, textarea')) return keys(e);
  if (e.key === 'Escape') { if (st.pop) st.pop = ''; else st.sel = null; draw(); }
});
document.addEventListener('input', e => { if (e.target.id === 'q') { st.q = e.target.value; draw(); } if (e.target.id === 'lq') { st.lq = e.target.value; draw(); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'file') { if (t.files[0]) openPlan(t.files[0]); t.value = ''; return; }
  if (t.id === 'prop') { st.prop = t.value; return draw(); }
  if (t.dataset.ev != null) t.checked ? st.hide.delete(t.dataset.ev) : st.hide.add(t.dataset.ev);
  else if ('all' in t.dataset) st.hide = new Set(t.checked ? [] : hits.map(h => h.event));
  else return;
  draw();
});

/* ---------- Updating ---------- */
// After git pull the new files are already on disk. Chrome only needs to be told to load them.
let ready = '', seenOnDisk = '';
const update = () => chrome.storage.local.set({ reopen: { tab, view: st.view } }).then(() => chrome.runtime.reload());
setInterval(async () => {
  try {
    const v = (await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()).version;
    // Seen twice, so that a download that is still running is left to finish
    if (v !== APP.version && v === seenOnDisk && !ready) { ready = v; if (!hits.length && !layer.length) return update(); later(); }
    seenOnDisk = v;
  } catch { /* being replaced right now */ }
}, 4000);

/* ---------- Start ---------- */
chrome.storage.session.onChanged.addListener(c => { if (c.tab?.newValue != null) connect(c.tab.newValue); });
const stored = await chrome.storage.local.get(['keep', 'lock', 'plan', 'own', 'reopen', 'rules', 'names']);
if (stored.reopen) { if (stored.reopen.view in VIEW) st.view = stored.reopen.view; chrome.storage.local.remove('reopen'); }
if (Array.isArray(stored.own)) own = stored.own;
if (Array.isArray(stored.rules)) rules = stored.rules.map(goodRule).filter(Boolean);
if (stored.plan) try { plan = readPlan(stored.plan.rows); planName = stored.plan.name; } catch { /* an unusable plan is left out */ }
if (stored.names && typeof stored.names.map === 'object') { names = readNames(stored.names.map); namesFile = String(stored.names.file || ''); }
if (stored.keep === false) st.keep = false;
if (stored.lock === false) st.lock = false;
draw();
await connect((await chrome.storage.session.get('tab')).tab);
