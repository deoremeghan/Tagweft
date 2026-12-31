import { parseHit, isHit, check, table, GROUPS } from './hits.js';
import { workbook } from './xlsx.js';

const MAX = 500, RULE = 1, APP = chrome.runtime.getManifest();
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const short = (a, site) => { try { const u = new URL(a); return (site ? u.host : '') + u.pathname + u.search; } catch { return a; } };
let hits = [], wrong = [], byRequest = new Map(), next = 1, start = 0, newPage = false, dropped = false;
let tab = null, page = { title: '', url: '', ok: true, gone: false }, ids = { ga: new Set(), gtm: new Set(), ads: new Set() };
const st = { view: 'summary', sel: null, q: '', hide: new Set(), pop: false, keep: true, lock: true, debug: false, msg: '' };

/* ---------- Listening ---------- */
const text = d => {
  const b = d.requestBody;
  if (!b) return '';
  if (b.raw) { const t = new TextDecoder(); return b.raw.map(p => p.bytes ? t.decode(p.bytes, { stream: true }) : '').join('') + t.decode(); }
  return b.formData ? new URLSearchParams(Object.entries(b.formData).flatMap(([k, v]) => v.map(y => [k, y]))).toString() : '';
};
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
  if (d.tabId !== tab) return;
  noteTag(d.url);
  if (!isHit(d.url)) return;
  const known = byRequest.get(d.requestId);
  // Debug mode sends the same request on again with a mark: update it, never count it twice.
  if (known) { const again = parseHit(d.url, text(d)); if (again.length === known.length) known.forEach((h, i) => Object.assign(h, again[i])); return later(); }
  start ||= d.timeStamp;
  const got = parseHit(d.url, text(d)).map(h => ({ ...h, n: next++, at: d.timeStamp - start, host: new URL(d.url).hostname, state: 'waiting' }));
  if (newPage && got.length) { got[0].first = hits.length > 0; newPage = false; }
  byRequest.set(d.requestId, got);
  got.forEach(h => addId(h.id));
  hits.push(...got);
  if (hits.length > MAX) { hits = hits.slice(-MAX); dropped = true; }
  later();
}, { urls: ['http://*/*', 'https://*/*'] }, ['requestBody']);
const finish = (d, state, status) => { const g = byRequest.get(d.requestId); if (g) { g.forEach(h => { h.state = state; h.status = status; }); byRequest.delete(d.requestId); later(); } };
chrome.webRequest.onCompleted.addListener(d => finish(d, d.statusCode < 400 ? 'sent' : 'unsure', d.statusCode), { urls: ['http://*/*', 'https://*/*'] });
chrome.webRequest.onErrorOccurred.addListener(d => finish(d, /BLOCKED/.test(d.error) ? 'blocked' : 'unsure', ''), { urls: ['http://*/*', 'https://*/*'] });

chrome.webNavigation.onCommitted.addListener(d => {
  if (d.frameId !== 0) return;
  if (d.tabId !== tab) return follow();
  if (!st.keep) clear();
  newPage = true;
  ids = { ga: new Set(), gtm: new Set(), ads: new Set() };
  readTab();
});
chrome.webNavigation.onCompleted.addListener(d => { if (d.tabId === tab && d.frameId === 0) readTab(); });
chrome.tabs.onUpdated.addListener((id, c) => { if (id === tab && (c.title || c.url)) readTab(); });
chrome.tabs.onRemoved.addListener(id => { if (id === tab) { page.gone = true; draw(); } });

async function readTab() {
  const t0 = tab;
  try {
    const t = await chrome.tabs.get(t0);
    if (t0 !== tab) return;
    page = { title: t.title || '', url: t.url || '', ok: /^https?:/.test(t.url || ''), gone: false };
  } catch { page.gone = true; }
  later();
  if (!page.ok || page.gone) return;
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: t0 }, world: 'MAIN',
      func: () => [...Object.keys(window.google_tag_manager || {}), ...[...document.scripts].map(s => { try { const u = new URL(s.src); return /\/(gtm|gtag\/js|js)(\.js)?$/.test(u.pathname) ? u.searchParams.get('id') : ''; } catch { return ''; } })].filter(x => /^(GTM|G|AW)-/.test(x || ''))
    });
    if (t0 === tab) (r?.result || []).forEach(addId);
  } catch { page.ok = false; later(); }
}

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
function clear() { hits = []; wrong = []; byRequest.clear(); next = 1; start = 0; st.sel = null; dropped = false; newPage = false; }
async function connect(id, following) {
  if (id == null || id === tab) return;
  const debug = st.debug;
  tab = id; ids = { ga: new Set(), gtm: new Set(), ads: new Set() };
  // Glancing at another tab must not lose the list; clicking the icon on another tab starts a fresh one.
  if (following && st.keep) newPage = true;
  else { clear(); st.hide.clear(); st.q = ''; }
  // Never start marking another website's hits by surprise.
  if (debug) { await setDebug(false); st.msg = 'Debug mode was switched off because you moved to another tab.'; }
  await readTab();
}
// Unlocked: go to the web page the person is looking at. Chrome's own pages and this window are passed over.
async function follow() {
  if (st.lock) return;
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
const later = () => { if (!queued) { queued = true; setTimeout(() => { queued = false; draw(); }, 80); } };
const kv = o => `<div class="kv">${Object.entries(o).map(([k, v]) => `<span>${esc(k)}</span><div>${esc(v)}</div>`).join('')}</div>`;
const lvl = f => `<span class="tag ${f.level}">${f.level === 'bad' ? 'Fix' : 'Check'}</span>`;
const list = s => [...s].join(', ') || 'None found';
const none = () => page.gone ? `<div class="empty"><b>That tab was closed</b><p>Open the website again, then click the TagWeft icon on its tab.</p></div>`
  : !page.ok ? `<div class="empty"><b>Chrome does not let tools look at this page</b><p>Go to a website in that tab, or click the TagWeft icon on another tab.</p></div>`
  : `<div class="empty"><b>No Google Analytics hits yet</b><p>Hits sent before this window opened can't be seen. Reload the page, or click around on it.</p><button class="btn" data-do="reload">Reload the page</button></div>`;
const shown = () => hits.filter(h => !st.hide.has(h.event));

const VIEW = {
  summary() {
    const last = hits.at(-1), ev = {};
    hits.forEach(h => { ev[h.event] = (ev[h.event] || 0) + 1; });
    const card = (name, set, label) => `<div class="card"><h2>${name} <span class="tag ${set.size ? '' : 'no'}">${set.size ? 'On this page' : 'Not found'}</span></h2>${kv({ [label]: list(set) })}</div>`;
    return `<h1>Summary</h1><div class="card"><h2>Google Analytics <span class="tag ${hits.length ? '' : 'no'}">${hits.length ? 'Sending hits' : ids.ga.size ? 'On this page, no hits yet' : 'Not found yet'}</span></h2>${kv({ 'Measurement ID': list(ids.ga), 'Hits seen': hits.length, ...(last ? { Consent: last.visit.Consent || 'Not stated in the hit', 'Debug mode': last.visit['Debug mode'] || last.details.debug_mode ? 'On, hits are marked for DebugView' : 'Off', 'Session ID': last.visit['Session ID'] || 'None' } : {}) })}</div>
    <div class="two">${card('Google Tag Manager', ids.gtm, 'Container ID')}${card('Google Ads', ids.ads, 'Conversion ID')}</div>
    ${hits.length ? `<div class="two"><div class="card"><h2>Events on this visit</h2>${kv(ev)}</div><div class="card"><h2>Checks <span class="tag ${wrong.length ? 'bad' : ''}">${wrong.length ? wrong.length + ' to look at' : 'Nothing found'}</span></h2><div class="kv" style="grid-template-columns:1fr">${wrong.slice(0, 8).map(f => `<div>${esc(f.title)}</div>`).join('') || '<div>No problems in the hits so far.</div>'}${wrong.length > 8 ? `<span>and ${wrong.length - 8} more</span>` : ''}</div></div></div>` : none()}`;
  },
  network() {
    const names = [...new Set(hits.map(h => h.event))].sort(), q = st.q.trim().toLowerCase(), vis = shown(), flag = new Set(wrong.map(f => f.n));
    const bar = `<h1>Network</h1>${dropped ? `<div class="note">Only the last ${MAX} hits are kept.</div>` : ''}<div class="bar"><input id="q" placeholder="Search names and values" aria-label="Search names and values" value="${esc(st.q)}"><button class="btn ${st.hide.size ? 'act' : ''}" data-do="pop" ${hits.length ? '' : 'disabled'}>Filter events${st.hide.size ? ` (${names.filter(n => !st.hide.has(n)).length} of ${names.length})` : ''}</button><button class="btn" data-do="clear" ${hits.length ? '' : 'disabled'}>Clear</button><button class="btn" data-do="excel" ${vis.length ? '' : 'disabled'}>Download Excel</button>${st.pop ? `<div class="pop"><label><input type="checkbox" data-all ${st.hide.size ? '' : 'checked'}><b>All events</b></label>${names.map(n => `<label><input type="checkbox" data-ev="${esc(n)}" ${st.hide.has(n) ? '' : 'checked'}>${esc(n)}<span>${hits.filter(h => h.event === n).length}</span></label>`).join('')}</div>` : ''}</div>`;
    if (!hits.length) return bar + none();
    if (!vis.length) return bar + '<div class="empty"><b>All events are hidden</b><p>Tick some under Filter events.</p></div>';
    let g0 = '';
    const sites = new Set(vis.map(y => { try { return new URL(y.page['Page address']).host; } catch { return ''; } })).size > 1;
    const rows = table(vis).filter(([, k, v]) => !q || k.toLowerCase().includes(q) || v.some(y => String(y ?? '').toLowerCase().includes(q)));
    const cls = h => (h.n === st.sel ? 'sel ' : '') + (h.first ? 'nv ' : '');
    const body = rows.map(([g, k, v]) => {
      const head = g === g0 ? '' : `<tr class="g"><td>${esc(g)}</td>${vis.map(() => '<td></td>').join('')}</tr>`; g0 = g;
      return head + `<tr><td title="${esc(k)}">${esc(k)}</td>${v.map((y, i) => `<td data-n="${vis[i].n}" title="${esc(y)}" class="${cls(vis[i])}${y == null ? 'e' : ''}">${y == null ? '–' : esc(k === 'Page address' ? short(y, sites) : y)}</td>`).join('')}</tr>`;
    }).join('');
    const h = vis.find(y => y.n === st.sel);
    return `${bar}<div class="split"><div class="grid"><table><thead><tr><th>Detail</th>${vis.map(y => `<th data-n="${y.n}" tabindex="0" class="${cls(y)}${flag.has(y.n) ? 'f' : ''}">${esc(y.event)}<small>Hit ${y.n}, ${(y.at / 1000).toFixed(1)} s</small></th>`).join('')}</tr></thead><tbody>${body || `<tr><td>Nothing matches</td></tr>`}</tbody></table></div>${h ? `<div class="side"><div class="top"><span>${esc(h.event)}</span><button class="x" data-n="0" aria-label="Close">×</button></div>${wrong.filter(f => f.n === h.n).map(f => `<div class="fl" style="grid-template-columns:1fr"><div>${lvl(f)} <b>${esc(f.title)}</b><p>${esc(f.why)}</p></div></div>`).join('')}${GROUPS.map(([g, get]) => { const o = get(h); return Object.keys(o).length ? `<h3>${g}</h3>${kv(o)}` : ''; }).join('')}<details><summary>Exactly as sent</summary><div class="kv">${h.raw.map(([k, v]) => `<span>${esc(k)}</span><div>${esc(v)}</div>`).join('')}</div></details></div>` : ''}</div>`;
  },
  checks() {
    if (!hits.length) return '<h1>Checks</h1>' + none();
    return `<h1>Checks</h1><div class="card"><h2>${wrong.length ? `${wrong.length} ${wrong.length === 1 ? 'thing' : 'things'} to look at in ${hits.length} hits` : `Nothing wrong found in ${hits.length} hits`}</h2>${wrong.map(f => `<div class="fl">${lvl(f)}<div><b>${esc(f.title)}</b><p>${esc(f.why)}</p></div><button class="btn" data-n="${f.n}">Open hit ${f.n}</button></div>`).join('')}</div>`;
  }
};
const sw = (id, label, on, tip) => `<button class="sw" role="switch" aria-checked="${on}" data-do="${id}" title="${tip}">${label} <i></i></button>`;
function draw() {
  wrong = check(hits);
  // Keep the place, the search box and an opened raw list while new hits come in
  const g = $('.grid'), s = $('.side'), pos = [g?.scrollLeft, g?.scrollTop, s?.scrollTop, $('main').scrollTop], end = g && g.scrollLeft + g.clientWidth >= g.scrollWidth - 4;
  const raw = $('.side details')?.open, was = $('.side')?.dataset.n, a = document.activeElement, caret = a?.id === 'q' ? [a.selectionStart, a.selectionEnd] : null, popTop = $('.pop')?.scrollTop;
  let host = ''; try { host = new URL(page.url).hostname; } catch { /* no page yet */ }
  $('header').innerHTML = `<div class="logo"><svg viewBox="0 0 24 24" fill="none" stroke="#0b6b63" stroke-width="2.4" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="7.5"/><path d="M16.2 16.2 21 21M7.5 12.5v-1.5M10.5 12.5V8M13.5 12.5V9.7"/></svg>TagWeft</div><div class="page" title="${esc(page.url)}"><span class="dot ${page.gone || !page.ok ? 'off' : ''}"></span>${page.gone ? 'Tab closed' : page.ok ? `${st.lock ? 'Locked to' : 'Following'} ${esc(host)}${page.title ? ', ' + esc(page.title) : ''}` : 'Not connected'}</div>${sw('lock', `<svg class="pad" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="${st.lock ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V5a3 3 0 0 1 5.8-1'}"/></svg>Lock to tab`, st.lock, st.lock ? 'Stays on this tab. Switch off to follow the tab you are looking at' : 'Follows the tab you are looking at. Switch on to stay on this one')}${sw('keep', 'Keep hits', st.keep, 'Keep the hits when the page changes')}${sw('debug', 'Debug mode', st.debug, 'Mark hits from this tab so they show in Google Analytics DebugView')}`;
  const b = (v, l, c = '') => `<button data-v="${v}" class="${st.view === v ? 'on' : ''}">${l}${c}</button>`;
  $('nav').innerHTML = `${b('summary', 'Summary')}<h4>Tools</h4>${b('network', 'Network', hits.length ? `<b>${hits.length}</b>` : '')}${b('checks', 'Checks', wrong.length ? `<b class="r">${wrong.length}</b>` : '')}<footer>TagWeft ${esc(APP.version)}<br>Created by <a href="https://github.com/deoremeghan" target="_blank" rel="noreferrer">${esc(APP.author)}</a></footer>`;
  $('main').innerHTML = (st.msg ? `<div class="note">${esc(st.msg)}</div>` : '') + VIEW[st.view]();
  const g2 = $('.grid'), s2 = $('.side');
  if (s2) { s2.dataset.n = st.sel; if (was === String(st.sel)) { s2.scrollTop = pos[2] || 0; s2.querySelector('details').open = !!raw; } }
  if (g2 && g) { g2.scrollLeft = end && st.sel == null ? 1e7 : pos[0]; g2.scrollTop = pos[1]; } else if (g2 && st.sel == null) g2.scrollLeft = 1e7;
  $('main').scrollTop = pos[3];
  if ($('.pop')) $('.pop').scrollTop = popTop || 0;
  if (caret && $('#q')) { $('#q').focus(); $('#q').setSelectionRange(...caret); }
}
function show(n) {
  st.sel = n || null; st.view = 'network';
  if (n) st.hide.delete(hits.find(h => h.n === n)?.event);
  draw();
  const th = $(`th[data-n="${n}"]`), g = $('.grid');
  if (th && g && (th.offsetLeft - g.scrollLeft < 172 || th.offsetLeft + th.offsetWidth > g.scrollLeft + g.clientWidth)) g.scrollLeft = th.offsetLeft - 180;
}
function excel() {
  const vis = shown();
  const rows = [['Group', 'Detail', ...vis.map(h => `${h.n}. ${h.event}`)], ['', 'Seconds since first hit', ...vis.map(h => (h.at / 1000).toFixed(1))], ...table(vis).map(([g, k, v]) => [g, k, ...v])];
  const f = wrong.filter(y => vis.some(h => h.n === y.n));
  const file = workbook([{ name: 'Network', rows, freeze: 2, widths: [18, 26, ...vis.map(() => 28)] }, { name: 'Checks', rows: [['Level', 'What', 'Why', 'Hit'], ...f.map(y => [y.level === 'bad' ? 'Fix' : 'Check', y.title, y.why, y.n])], widths: [10, 44, 70, 8] }]);
  let host = 'hits'; try { host = new URL(page.url).hostname; } catch { /* keep */ }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = `TagWeft ${host} ${new Date().toLocaleDateString('en-CA')}.xlsx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
document.addEventListener('click', e => {
  if (st.msg) { st.msg = ''; later(); }
  const v = e.target.closest('[data-v]'), n = e.target.closest('[data-n]:not(.side)'), d = e.target.closest('[data-do]')?.dataset.do;
  if (st.pop && !e.target.closest('.pop') && d !== 'pop') { st.pop = false; if (!v && !n && !d) return draw(); }
  if (v) { st.view = v.dataset.v; draw(); }
  else if (d === 'keep') { st.keep = !st.keep; chrome.storage.local.set({ keep: st.keep }); draw(); }
  else if (d === 'lock') { st.lock = !st.lock; chrome.storage.local.set({ lock: st.lock }); draw(); follow(); }
  else if (d === 'debug') setDebug(!st.debug);
  else if (d === 'pop') { st.pop = !st.pop; draw(); }
  else if (d === 'clear') { clear(); draw(); }
  else if (d === 'excel') excel();
  else if (d === 'reload') chrome.tabs.reload(tab);
  else if (n) show(+n.dataset.n);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('th[data-n]')) show(+e.target.dataset.n);
  if (e.key === 'Escape') { if (st.pop) st.pop = false; else st.sel = null; draw(); }
});
document.addEventListener('input', e => { if (e.target.id === 'q') { st.q = e.target.value; draw(); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.ev != null) t.checked ? st.hide.delete(t.dataset.ev) : st.hide.add(t.dataset.ev);
  else if ('all' in t.dataset) st.hide = new Set(t.checked ? [] : hits.map(h => h.event));
  else return;
  draw();
});

/* ---------- Start ---------- */
chrome.storage.session.onChanged.addListener(c => { if (c.tab?.newValue != null) connect(c.tab.newValue); });
const saved = await chrome.storage.local.get(['keep', 'lock']);
if (saved.keep === false) st.keep = false;
if (saved.lock === false) st.lock = false;
draw();
await connect((await chrome.storage.session.get('tab')).tab);
