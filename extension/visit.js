// A saved visit: the hits as they were sent, so that opening it reads them again in the same way.
import { parseHit, maskMail } from './hits.js';
const KIND = 'TagWeft visit', STATES = ['sent', 'blocked', 'unsure', 'waiting'];

export function pack(v, hideMail) {
  const m = hideMail ? maskMail : s => s, deep = x => typeof x === 'string' ? m(x) : Array.isArray(x) ? x.map(deep) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [m(k), deep(y)])) : x;
  const sent = [], by = new Map();
  for (const h of v.hits) {
    let g = by.get(h.req);
    if (!g) { g = { url: m(h.url), body: m(h.body || ''), form: !!h.form, t: h.t, at: h.at, since: h.since, took: h.took, load: h.load, state: h.state, status: h.status, seenOn: m(h.seenOn || ''), first: false, gone: h.gone || [], n: [] }; by.set(h.req, g); sent.push(g); }
    g.n.push(h.n); if (h.first) g.first = true;
  }
  return JSON.stringify({ kind: KIND, format: 1, version: v.version, savedAt: new Date().toISOString(), hiddenEmails: !!hideMail, page: deep(v.page), load: v.load, own: v.own, ids: v.ids, products: v.products, sent, layer: deep(v.layer.map(({ src, t, value, title, site }) => ({ src, t, value, title, site }))), tests: deep(v.tests) });
}

// The file may come from someone else, so nothing in it is trusted: hits are read from scratch and every field is checked.
export function unpack(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('This is not a TagWeft visit, or the file is damaged.'); }
  if (j?.kind !== KIND || !Array.isArray(j.sent)) throw new Error('This file is not a TagWeft visit.');
  if (j.format > 1) throw new Error('This visit was saved by a newer TagWeft. Update TagWeft, then open it again.');
  const s = (v, max = 5000) => typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '', n = v => Number.isFinite(v) ? v : 0, l = v => Array.isArray(v) ? v : [], web = v => /^https?:\/\//i.test(s(v)) ? s(v) : '';
  const own = l(j.own).slice(0, 50).map(o => ({ name: s(o?.name, 40), match: s(o?.match, 300).toLowerCase() })).filter(o => o.name && o.match);
  const hits = []; let next = 1, skipped = 0;
  for (const g of j.sent.slice(0, 900)) {
    try {
      if (!web(s(g.url, 1e6))) throw 0;
      const body = s(g.body, 5e6), nums = l(g.n).filter(Number.isInteger), got = parseHit(g.url, body, g.form === true, own).slice(-(nums.length || 1));
      const gone = l(g.gone).map(x => s(x, 100)); got.forEach((h, i) => { if (gone.length) { h.ids = h.ids.filter(x => !gone.includes(x)); h.gone = gone; } const no = nums[i] > 0 ? nums[i] : next; next = Math.max(next, no + 1); hits.push({ ...h, url: g.url, body, req: 'saved' + hits.length, form: g.form === true, n: no, at: n(g.at), t: n(g.t), since: Number.isFinite(g.since) ? g.since : null, took: Number.isFinite(g.took) ? g.took : undefined, load: n(g.load), host: new URL(g.url).hostname, seenOn: s(g.seenOn), state: STATES.includes(g.state) ? g.state : 'unsure', status: n(g.status) || '', first: i === 0 && g.first === true }); });
    } catch { skipped++; }
  }
  if (new Set(hits.map(h => h.n)).size !== hits.length) hits.forEach((h, i) => { h.n = i + 1; });
  const layer = l(j.layer).slice(-1000).filter(x => x && typeof x === 'object').map((x, i) => ({ id: i + 1, src: s(x.src, 100) || 'dataLayer', t: n(x.t), value: x.value ?? '', title: s(x.title, 300), site: s(x.site) }));
  const tests = l(j.tests).slice(-1000).filter(x => x && typeof x === 'object').map(x => ({ p: s(x.p, 60), id: s(x.id, 300), name: s(x.name, 300), vid: s(x.vid, 300), vname: s(x.vname, 300), held: x.held === true, flag: x.flag === true, by: s(x.by, 60), was: s(x.was, 300), load: n(x.load), t: n(x.t), page: s(x.page), n: n(x.n) || undefined }));
  const ids = Object.fromEntries(['ga', 'gtm', 'ads', 'aa', 'dtm'].map(k => [k, new Set(l(j.ids?.[k]).slice(0, 50).map(x => s(x, 100)).filter(Boolean))]));
  return { hits, layer, tests, ids, next, skipped, load: n(j.load), products: new Set(l(j.products).slice(0, 50).map(x => s(x, 60)).filter(Boolean)), page: { title: s(j.page?.title, 500), url: web(j.page?.url), ok: true, gone: false }, savedAt: Date.parse(s(j.savedAt)) || 0, hiddenEmails: j.hiddenEmails === true };
}
