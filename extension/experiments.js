// A/B tests and personalisation: which test the visitor is in, and which version. Only read, never changed.

// Runs inside the page and asks each product, by the way its own guide describes, what this visitor is seeing.
export function pageTests(wide) {
  const out = [], s = v => v == null || typeof v === 'object' || typeof v === 'function' ? '' : String(v).slice(0, 300), vals = o => o && typeof o === 'object' ? Object.values(o).slice(0, 300) : [];
  const add = (p, id, name, vid, vname, more) => { if ((s(id) || s(name)) && (s(vid) || s(vname) || more?.held)) out.push({ p, id: s(id), name: s(name), vid: s(vid), vname: s(vname), ...more }); };
  const ask = f => { try { f(); } catch { /* this product is not here, or not ready */ } };
  const w = window;
  ask(() => vals(w.optimizely.get('state').getCampaignStates({ isActive: true })).forEach(c => add('Optimizely', c.id, c.campaignName || c.experiment?.name, c.variation?.id, c.variation?.name, { held: !!c.isInCampaignHoldback })));
  ask(() => vals(w.optimizelyEdge.get('state').getActiveExperiments()).forEach(c => add('Optimizely Edge', c.id, c.name, c.variation?.id, c.variation?.name)));
  ask(() => Object.entries(w._vwo_exp).slice(0, 300).forEach(([id, e]) => e.combination_chosen != null && add('VWO', id, e.name, e.combination_chosen, e.comb_n?.[e.combination_chosen])));
  ask(() => Object.entries(w.ABTasty.getTestsOnPage()).slice(0, 300).forEach(([id, t]) => add('AB Tasty', id, t.name, t.variationID, t.variationName || (String(t.variationID) === '0' ? 'Original' : ''))));
  ask(() => w.monetate.campaigns.slice(0, 300).forEach(c => add('Monetate', c.id, String(c.key || '').replace(new RegExp('_' + Number(c.id) + '$'), ''), '', c.split)));
  ask(() => [].concat(w.ttMETA).slice(0, 300).forEach(t => add('Adobe Target', t.CampaignId, t.CampaignName, t.RecipeId, t.RecipeName)));
  for (const part of ['Experiments', 'Personalizations']) ask(() => w.Kameleoon.API[part].getActive().slice(0, 300).forEach(e => e.associatedVariation && add('Kameleoon', e.id, e.name, e.associatedVariation.id, e.associatedVariation.name || (String(e.associatedVariation.id) === '0' ? 'Original' : ''))));
  ask(() => {
    const d = w.convert.data || {}, all = vals(d.experiences || d.experiments), named = (id, e) => all.find(x => String(x?.id) === String(id))?.name || d.experiments?.[id]?.n || e.name;
    for (const [id, e] of Object.entries(w.convert.currentData.experiences || w.convert.currentData.experiments || {}).slice(0, 300)) add('Convert', id, named(id, e), e.variation?.id ?? e.variation_id, e.variation?.name ?? e.variation_name);
  });
  ask(() => [...w._growthbook.getAllResults()].slice(0, 300).forEach(([id, { experiment: e, result: r }]) => r.inExperiment && add('GrowthBook', id, e.name, r.key ?? r.variationId, r.name)));
  ask(() => w.DYO.getUserObjectsAndVariations().slice(0, 300).forEach(o => { const v = vals(o.variations); add('Dynamic Yield', o.objectId ?? o.id, o.objectName ?? o.name, vals(o.variationIds).filter(x => typeof x !== 'object').join(', ') || v.map(x => x?.id).filter(Boolean).join(', '), v.map(x => x?.name ?? '').filter(Boolean).join(', ')); }));
  ask(() => Object.entries(w.posthog.featureFlags.getFlagVariants()).slice(0, 300).forEach(([k, v]) => typeof v === 'string' ? add('PostHog', k, '', v, '') : v && add('PostHog', k, '', 'on', '', { flag: true })));
  // Monetate has no single home: newer set-ups keep its answer in the page's own data. Plain data only, never a getter, and never for long.
  if (wide) ask(() => {
    const end = performance.now() + 30, seen = new Set(), line = []; let n = 0;
    const own = o => { const l = []; for (const k of Object.getOwnPropertyNames(o).slice(0, 3000)) { const v = Object.getOwnPropertyDescriptor(o, k)?.value; if (v && typeof v === 'object' && v !== w && !(v instanceof Node)) l.push(v); } return l; };
    line.push(...own(w).map(v => [v, 0]));
    while (line.length && n++ < 40000 && (n % 200 || performance.now() < end)) {
      const [o, deep] = line.shift(); if (seen.has(o)) continue; seen.add(o);
      try {
        const at = k => Object.getOwnPropertyDescriptor(o, k)?.value;
        if (at('experience_id') != null && at('variant_label') != null) add('Monetate', at('experience_id'), at('experience_name') || at('experience_label'), '', at('variant_label'));
        else if (typeof at('split') === 'string' && /_\d{3,9}$/.test(at('key'))) add('Monetate', /\d+$/.exec(at('key'))[0], at('key').replace(/_\d+$/, ''), '', at('split'));
        if (deep < 8) for (const v of own(o)) line.push([v, deep + 1]);
      } catch { /* this part cannot be read */ }
    }
  });
  return { tests: out, scripts: [...document.scripts].map(x => x.src).filter(Boolean).slice(0, 400) };
}

// Known by the address of their files. Having one on the page does not mean a test is running.
const SEEN = [['Optimizely', /(^|\.)optimizely\.com$/], ['VWO', /(^|\.)(visualwebsiteoptimizer|vwo)\.com$/], ['AB Tasty', /(^|\.)(abtasty|flagship)\.(com|io)$/], ['Monetate', /(^|\.)monetate\.net$/], ['Adobe Target', /(^|\.)tt\.omtrdc\.net$/], ['Dynamic Yield', /(^|\.)dynamicyield\.(com|eu)$/], ['Kameleoon', /(^|\.)kameleoon\.(com|eu|io|net)$/], ['Convert', /(^|\.)convertexperiments\.com$/], ['GrowthBook', /(^|\.)growthbook\.io$/], ['LaunchDarkly', /(^|\.)launchdarkly\.(com|us)$/], ['Statsig', /(^|\.)(statsig(api|cdn)?\.(com|net)|featureassets\.org|featuregates\.org|prodregistryv2\.org)$/], ['Split', /(^|\.)split\.io$/], ['Amplitude Experiment', /(^|\.)lab\.(eu\.)?amplitude\.com$/], ['Eppo', /(^|\.)(eppo\.cloud|geteppo\.com)$/], ['Webflow Optimize', /(^|\.)intellimize\.(co|com|io)$/], ['Zoho PageSense', /(^|\.)pagesense\.io$/], ['Omniconvert', /(^|\.)omniconvert\.com$/], ['Symplify', /(^|\.)symplify\.com$/], ['Webtrends Optimize', /(^|\.)webtrends-optimize\.com$/], ['Intelligems', /(^|\.)intelligems\.io$/], ['Shoplift', /(^|\.)shoplift\.ai$/], ['Crazy Egg', /(^|\.)crazyegg\.com$/], ['Insider', /(^|\.)useinsider\.com$/], ['Bloomreach', /(^|\.)exponea\.com$/], ['Nosto', /(^|\.)nosto\.com$/], ['Mida', /(^|\.)mida\.so$/], ['Varify', /(^|\.)varify\.io$/], ['Flagsmith', /(^|\.)flagsmith\.com$/], ['ConfigCat', /(^|\.)configcat\.com$/], ['DevCycle', /(^|\.)devcycle\.com$/]];
export const PRODUCTS = SEEN.map(x => x[0]);
export function productOf(url) { try { const h = new URL(url).hostname; return SEEN.find(([, r]) => r.test(h))?.[0] || ''; } catch { return ''; } }

const json = s => { try { return JSON.parse(s); } catch { return undefined; } };
const str = v => v == null ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 300) : String(v).slice(0, 300);
const one = (p, id, name, vid, vname, more) => ({ p, id: str(id), name: str(name), vid: str(vid), vname: str(vname), ...more });
const arr = v => Array.isArray(v) ? v : [];

// Messages the products send home, or that carry a test along
const ASK = [
  [u => /(^|\.)launchdarkly\.(com|us)$/.test(u.hostname) && /\/events\//.test(u.pathname), j => arr(j).flatMap(e => e?.kind === 'feature' ? [one('LaunchDarkly', e.key, '', e.variation, e.variationName || str(e.value), { flag: !e.reason?.inExperiment })] : e?.kind === 'summary' ? Object.entries(e.features || {}).map(([k, f]) => { const c = arr(f?.counters).at(-1); return c && one('LaunchDarkly', k, '', c.variation, str(c.value), { flag: true }); }) : [])],
  [u => /(^|\.)(statsigapi\.net|prodregistryv2\.org|statsig\.com)$/.test(u.hostname) && /\/(rgstr|log_event)/.test(u.pathname), j => arr(j?.events).flatMap(e => { const m = e?.metadata || {}; return e?.eventName === 'statsig::experiment_exposure' || e?.eventName === 'statsig::config_exposure' ? [one('Statsig', m.config, '', m.ruleID, m.groupName)] : e?.eventName === 'statsig::gate_exposure' ? [one('Statsig', m.gate, '', m.gateValue === 'true' ? 'on' : 'off', '', { flag: true })] : []; })],
  [u => /(^|\.)split\.io$/.test(u.hostname) && /testImpressions/i.test(u.pathname), j => arr(Array.isArray(j) ? j : j?.entries).flatMap(f => arr(f?.i).slice(-1).map(i => one('Split', f.f, '', i.t, '', { flag: /^(on|off)$/.test(i.t) })))],
  [u => /(^|\.)optimizely\.com$/.test(u.hostname) && /\/v1\/events/.test(u.pathname), j => arr(j?.visitors).flatMap(v => arr(v?.snapshots)).flatMap(x => arr(x?.decisions)).filter(d => d?.metadata?.flag_key).map(d => one('Optimizely Feature', d.experiment_id || d.metadata.flag_key, d.metadata.rule_key || d.metadata.flag_key, d.variation_id, d.metadata.variation_key, { flag: d.metadata.rule_type !== 'experiment' && d.metadata.rule_type !== 'feature-test' }))],
  [u => /\/ee\/(.+\/)?v\d+\/(interact|collect)$/.test(u.pathname), j => arr(j?.events).flatMap(e => arr(e?.xdm?._experience?.decisioning?.propositions)).filter(p => p?.scopeDetails?.activity?.id).map(p => { const m = arr(p.items).find(i => i?.meta)?.meta || {}; return one(p.scopeDetails.decisionProvider === 'AJO' ? 'Adobe Journey Optimizer' : 'Adobe Target', p.scopeDetails.activity.id, m['activity.name'], p.scopeDetails.experience?.id, m['experience.name']); })]
];
export const carries = url => { try { const u = new URL(url); return ASK.some(([is]) => is(u)); } catch { return false; } };
export function fromRequest(url, body) {
  try { const u = new URL(url), a = ASK.find(([is]) => is(u)), j = a && json(body); return j ? a[1](j).filter(Boolean).slice(0, 300) : []; } catch { return []; }
}

// Monetate names a test and its number together, then the version: Winter-Sale_217022:Experiment
const SPLIT = /^(experiment|control|[a-z][- ]?control)$/i;
function monetateText(s, here) {
  const out = [];
  if (typeof s === 'string' && s.length < 20000) for (const m of s.matchAll(/([^|:,;=&?/\s][^|:,;=&?]{0,200})_(\d{3,9})\s*[:,]\s*([^|:,;]{1,80})/g)) if (here || SPLIT.test(m[3].trim())) out.push(one('Monetate', m[2], m[1].trim(), '', m[3].trim()));
  return out;
}
export function monetateIn(value, here) {
  const out = [], line = [[value, 0]]; let n = 0;
  while (line.length && n++ < 5000) {
    const [o, deep] = line.shift();
    if (typeof o === 'string') { out.push(...monetateText(o, here)); continue; }
    if (!o || typeof o !== 'object') continue;
    if (o.experience_id != null && o.variant_label != null) out.push(one('Monetate', o.experience_id, o.experience_name || o.experience_label, '', o.variant_label));
    else if (typeof o.split === 'string' && /_\d{3,9}$/.test(o.key)) out.push(one('Monetate', /\d+$/.exec(o.key)[0], o.key.replace(/_\d+$/, ''), '', o.split));
    if (deep < 8) for (const v of Object.values(o).slice(0, 500)) line.push([v, deep + 1]);
  }
  return out.slice(0, 100);
}
function monetateHit(h, here) {
  if (/^monetate$/i.test(h.details.event_category || '')) { const m = /^(.*)_(\d{3,9})$/.exec(h.event); return [one('Monetate', m?.[2], m ? m[1] : h.event, '', h.details.event_label)]; }
  const link = h.raw.some(([k, v]) => k === 'pev2' && /^monetate$/i.test(v)), adobe = h.tool === 'Adobe', vals = h.raw.filter(([k]) => adobe ? /^([vcl]|list)\d+$|evar\d|prop\d|list\d/i.test(k) : !/^(pr\d|products?|items?|dl|dr|url|body)/i.test(k)).map(([, v]) => v);
  const out = vals.flatMap(v => monetateText(v, adobe && (here || link)));
  // A site can choose its own words for a test. Monetate's own message still tells them apart.
  if (!out.length && link) for (const v of vals) for (const t of String(v).split('|')) { const i = t.lastIndexOf(':'); if (i > 0 && t[i + 1]) out.push(one('Monetate', '', t.slice(0, i).trim(), '', t.slice(i + 1).trim())); }
  return out;
}

// A test named in a hit or in the data layer. A version alone is not enough: shops call a colour a variant too.
const TEST = ['experimentname', 'expname', 'testname', 'abtestname', 'experiencename', 'flagkey', 'featureflag'], TEST_ID = ['experimentid', 'expid', 'testid', 'abtestid', 'experimentkey'], VER = ['variationname', 'variantname', 'expvariation', 'expvariant', 'experimentvariant', 'experimentvariation'], VER_ID = ['variationid', 'variantid', 'variationkey', 'variant', 'variation', 'featureflagresponse'], CAMPAIGN = ['campaignname', 'campaignid'];
export function named(o) {
  if (!o || typeof o !== 'object') return [];
  const k = {}; let dy = false;
  const look = (x, deep) => { for (const [n, v] of Object.entries(x).slice(0, 200)) { if (v && typeof v === 'object') { if (deep && !Array.isArray(v)) look(v, 0); continue; } if (/^dy_/i.test(n)) dy = true; const key = n.replace(/^dy_/i, '').replace(/[^a-z]/gi, '').toLowerCase(); if (v != null && v !== '' && !(key in k)) k[key] = v; } };
  look(o, 1);
  const get = l => { const n = l.find(x => x in k); return n ? str(k[n]) : ''; };
  const ver = get(VER), vid = get(VER_ID); let name = get(dy ? ['campaignname'] : TEST), id = get(dy ? ['campaignid'] : TEST_ID);
  if (!name && !id && (k.variationname || k.variationid)) { name = str(k[CAMPAIGN[0]]); id = str(k[CAMPAIGN[1]]); }
  if (name || id) return ver || vid ? [one(dy ? 'Dynamic Yield' : '', id, name, vid, ver)] : [];
  // Google's own way: TOOL-test-version
  const g = /^([^-]+)-(.+)-([^-]+)$/.exec(str(k.expvariantstring));
  return g ? [one('', g[2], '', g[3], '', { by: g[1] })] : [];
}
export function fromHit(h, monetate) {
  const out = [...monetateHit(h, monetate), ...named(h.details)];
  // Adobe Target results that travel in an Adobe Analytics hit: activity:experience:traffic|event
  const a = h.tool === 'Adobe' && h.raw.find(([k]) => k === 'tnta')?.[1];
  if (a) for (const p of a.split(',').slice(0, 50)) { const m = /^(\d+):(\d+)/.exec(p); if (m) out.push(one('Adobe Target', m[1], '', m[2], '')); }
  return out;
}

export const testName = t => t.name || t.id;
export const version = t => t.held ? 'Held back (sees no test)' : t.vname || t.vid;
// Keeps one line per test and page. True when something new was learned.
export function note(list, t, at) {
  const same = x => x.load === at.load && (x.id && t.id ? x.id === t.id : testName(x) === testName(t)), old = list.find(x => x.p === t.p && same(x)) || (!t.p && list.find(same)) || (t.p && list.find(x => !x.p && same(x)));
  if (!old) { list.push({ ...t, ...at, was: '' }); if (list.length > 1000) list.splice(0, list.length - 1000); return true; }
  const before = JSON.stringify(old), v = version(old);
  if (t.p || !old.p) { for (const k of ['p', 'name', 'id']) if (t[k]) old[k] = t[k]; if (t.p && t.vid === old.vid) { if (t.vname) old.vname = t.vname; } else if (version(t)) { old.vid = t.vid; old.vname = t.vname; } old.held = t.held; old.flag = t.flag; }
  if (at.n && !old.n) old.n = at.n;
  if (v !== version(old) && !(old.vname && v === old.vid)) old.was = v;
  return before !== JSON.stringify(old);
}
// One line per test for the whole visit, the newest page first
export function overall(list, load) {
  const m = new Map();
  for (const t of list) { const k = `${t.p}|${t.id || t.name}`, x = m.get(k); m.set(k, x ? { ...t, was: t.was || (version(x) !== version(t) ? version(x) : x.was), pages: new Set([...x.pages, t.page]) } : { ...t, pages: new Set([t.page]) }); }
  return [...m.values()].map(t => ({ ...t, now: t.load === load })).sort((a, b) => b.now - a.now || a.p.localeCompare(b.p) || testName(a).localeCompare(testName(b)));
}
