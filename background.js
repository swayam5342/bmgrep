// bmgrep background: keeps the bookmark index in sync automatically and enriches each
// bookmark with its page's title/description/headings/text so you can search by topic.
import { Index, snippet, hostOf, pageKey } from './search.js';

const REFRESH_DAYS = 45;      // re-fetch page info after this long
const CONCURRENCY = 4;
const FETCH_TIMEOUT = 12000;
const MAX_BYTES = 1_500_000;

// ---------- storage helpers ----------
const get = (k) => chrome.storage.local.get(k);
const set = (o) => chrome.storage.local.set(o);

async function getSettings() {
  const { settings } = await get('settings');
  return { enrich: true, ...(settings || {}) };
}

// ---------- 1. mirror the bookmark tree ----------
async function buildDocs() {
  const [tree] = await chrome.bookmarks.getTree();
  const docs = [];
  const walk = (node, path) => {
    for (const c of node.children || []) {
      if (c.url) docs.push({ id: c.id, title: c.title || '', url: c.url, folder: path.join(' / '), parentId: c.parentId, dateAdded: c.dateAdded || 0 });
      else walk(c, c.title ? [...path, c.title] : path);
    }
  };
  walk(tree, []);
  await set({ docs, builtAt: Date.now() });
  await updateState({ total: docs.length });
  kickEnrich();
  return docs;
}

let buildTimer = null;
function scheduleBuild() { clearTimeout(buildTimer); buildTimer = setTimeout(buildDocs, 400); }
for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
  chrome.bookmarks[ev]?.addListener(scheduleBuild);
}

chrome.runtime.onInstalled.addListener(async () => {
  chrome.alarms.create('tick', { periodInMinutes: 1 });
  await buildDocs();
});
chrome.runtime.onStartup.addListener(async () => {
  chrome.alarms.create('tick', { periodInMinutes: 1 });
  await buildDocs();
});
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'tick') kickEnrich(); });

// ---------- 2. page enrichment ----------
function shouldSkip(url) {
  let u; try { u = new URL(url); } catch { return 'invalid'; }
  if (!/^https?:$/.test(u.protocol)) return 'not-web';
  const h = u.hostname;
  if (h === 'localhost' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.endsWith('.local')) return 'private';
  if (/(^|\.)google\.[a-z.]+$/.test(h) && u.pathname.startsWith('/search')) return 'search';
  if (/^(mail\.google|web\.whatsapp|dashboard\.render)\./.test(h) || /\/(logout|signout|sign_out)/i.test(u.pathname)) return 'app';
  return null;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', middot: '·', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch { return ' '; } }
  return ENT[e.toLowerCase()] ?? m;
});
const clean = (s) => decode((s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export function extract(html, url) {
  const meta = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = (tag.match(/\b(?:name|property|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1];
    const content = (tag.match(/\bcontent\s*=\s*("([^"]*)"|'([^']*)')/i) || []);
    if (key) { const k = key.toLowerCase(); if (!meta[k]) meta[k] = decode(content[2] ?? content[3] ?? '').trim(); }
  }
  const title = clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || meta['og:title'] || '');
  const desc = meta['description'] || meta['og:description'] || meta['twitter:description'] || '';
  const kw = [meta['keywords'], meta['og:site_name'], meta['article:tag']].filter(Boolean).join(', ');
  let body = html.replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, ' ');
  // Prefer the real content area (GitHub READMEs, articles, docs).
  const main = body.match(/<article\b[\s\S]*?<\/article>/i) || body.match(/<main\b[\s\S]*?<\/main>/i);
  if (main && main[0].length > 400) body = main[0];
  else body = body.replace(/<(nav|footer|header|aside)\b[\s\S]*?<\/\1>/gi, ' ');
  const heads = [...body.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map(m => clean(m[1]))
    .filter(h => h && h.length < 140).slice(0, 20).join(' · ');
  const text = clean(body).slice(0, 2500);
  return { title: title.slice(0, 300), desc: clean(desc).slice(0, 600), kw: kw.slice(0, 300), heads: heads.slice(0, 800), text };
}

async function fetchPage(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT);
  try {
    // No cookies: we only want the public description of the page, and we never act as you.
    const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', redirect: 'follow', cache: 'no-store' });
    const type = res.headers.get('content-type') || '';
    const base = { status: res.status, finalUrl: res.url, fetchedAt: Date.now(), type: type.split(';')[0] };
    if (res.status === 404 || res.status === 410) return { ...base, dead: true };
    if (!res.ok) return { ...base, blocked: true };
    if (!/html|xml|text\/plain/i.test(type)) {
      if (/pdf/i.test(type)) return { ...base, kw: 'pdf document' };
      return base;
    }
    const reader = res.body.getReader(); const chunks = []; let n = 0;
    while (n < MAX_BYTES) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; }
    try { reader.cancel(); } catch {}
    const html = new TextDecoder('utf-8', { fatal: false }).decode(await new Blob(chunks).arrayBuffer());
    return { ...base, ...extract(html, url) };
  } catch (e) {
    return { status: 0, error: String(e && e.name || e), fetchedAt: Date.now() };
  } finally { clearTimeout(timer); }
}

let running = false;
async function updateState(patch) {
  const { state } = await get('state');
  await set({ state: { ...(state || {}), ...patch, updatedAt: Date.now() } });
}

async function enrichQueue() {
  const [{ docs = [] }, { pages = {} }] = await Promise.all([get('docs'), get('pages')]);
  const now = Date.now();
  const todo = []; const seen = new Set();
  for (const d of docs) {
    const k = pageKey(d.url);
    if (seen.has(k)) continue; seen.add(k);
    const p = pages[k];
    const skip = shouldSkip(d.url);
    if (skip) {
      if (!p || p.skipped !== skip) {
        // Saved Google searches: the query itself is the useful text.
        let kw = '';
        try { const u = new URL(d.url); kw = u.searchParams.get('q') || ''; } catch {}
        pages[k] = { skipped: skip, kw, fetchedAt: now };
      }
      continue;
    }
    if (!p) { todo.push(k); continue; }
    if (p.error) {
      const retryAfter = (p.tries || 1) >= 3 ? 7 : 1;  // days
      if (now - p.fetchedAt > retryAfter * 864e5) todo.push(k);
    } else if (now - (p.fetchedAt || 0) > REFRESH_DAYS * 864e5) todo.push(k);
  }
  // Drop pages for bookmarks that no longer exist.
  for (const k of Object.keys(pages)) if (!seen.has(k)) delete pages[k];
  return { todo, pages };
}

async function kickEnrich() {
  if (running) return;
  const settings = await getSettings();
  running = true;
  try {
    const { todo, pages } = await enrichQueue();
    await set({ pages });
    const total = (await get('docs')).docs?.length || 0;
    const countDone = () => Object.values(pages).filter(p => p.title || p.desc || p.skipped || p.dead || p.blocked || p.status).length;
    if (!navigator.onLine) { await updateState({ running: false, offline: true }); return; }
    if (!settings.enrich || !todo.length) { await updateState({ running: false, queued: 0, enriched: countDone(), total }); return; }
    await updateState({ running: true, queued: todo.length, enriched: countDone(), total });
    let i = 0, sinceSave = 0, netFails = 0, oks = 0, offline = false;
    const before = {};
    const worker = async () => {
      while (i < todo.length && !offline) {
        const k = todo[i++];
        const prev = pages[k];
        const r = await fetchPage(k);
        if (r.error && r.error !== 'AbortError') netFails++; else oks++;
        // Lots of network failures and almost no successes = we're offline / on a captive
        // portal, not looking at dead sites. Stop, and don't count these as failures.
        if (netFails >= 10 && oks <= netFails * 0.1) { offline = true; before[k] = prev; break; }
        before[k] = prev;
        if (r.error) {
          const tries = (prev?.tries || 0) + 1;
          // Unreachable twice in a row (DNS gone, refused): treat as dead.
          pages[k] = { ...(prev && !prev.error ? prev : {}), ...r, tries, dead: tries >= 2 };
        } else pages[k] = r;
        if (++sinceSave >= 8) {
          sinceSave = 0;
          await set({ pages });
          await updateState({ queued: todo.length - i, enriched: countDone() });
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (offline || !navigator.onLine) {
      for (const [k, prev] of Object.entries(before)) { if (pages[k]?.error) { if (prev) pages[k] = prev; else delete pages[k]; } }
      await set({ pages });
      await updateState({ running: false, offline: true, queued: todo.length, enriched: countDone() });
      return;  // the 1-minute alarm retries later
    }
    await set({ pages });
    await updateState({ running: false, offline: false, queued: 0, enriched: countDone(), lastEnrich: Date.now() });
  } finally { running = false; }
}

// ---------- 3. messages from popup / manager ----------
chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  (async () => {
    if (msg.type === 'rebuild') { await buildDocs(); reply({ ok: true }); }
    else if (msg.type === 'refetch') {
      const { pages = {} } = await get('pages');
      if (msg.url) delete pages[pageKey(msg.url)]; else for (const k of Object.keys(pages)) delete pages[k];
      await set({ pages }); running = false; kickEnrich(); reply({ ok: true });
    } else if (msg.type === 'kick') { kickEnrich(); reply({ ok: true }); }
    else reply({ ok: false });
  })();
  return true;
});

// ---------- 4. omnibox: type "bm <words>" in the address bar ----------
let cache = null;
chrome.storage.onChanged.addListener((c) => { if (c.docs || c.pages) cache = null; });
async function index() {
  if (cache) return cache;
  const [{ docs = [] }, { pages = {} }] = await Promise.all([get('docs'), get('pages')]);
  cache = new Index(docs.map(d => ({ ...d, page: pages[pageKey(d.url)] })));
  return cache;
}
const xml = (s) => (s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

chrome.omnibox.setDefaultSuggestion({ description: 'Search bookmarks: <match>%s</match>' });
chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  const idx = await index();
  const res = idx.search(text, 8);
  suggest(res.map(r => {
    const sn = snippet(r.doc, r.terms, 70);
    return {
      content: r.doc.url,
      description: `${xml(r.doc.title || hostOf(r.doc.url))} <dim>— ${xml(r.doc.folder || hostOf(r.doc.url))}</dim>` + (sn ? ` <dim>${xml(sn)}</dim>` : '') + ` <url>${xml(hostOf(r.doc.url))}</url>`,
    };
  }));
});
chrome.omnibox.onInputEntered.addListener(async (text, disposition) => {
  let url = text;
  if (!/^https?:\/\//.test(text)) {
    const top = (await index()).search(text, 1)[0];
    if (!top) { url = chrome.runtime.getURL('manage.html') + '#q=' + encodeURIComponent(text); }
    else url = top.doc.url;
  }
  if (disposition === 'currentTab') chrome.tabs.update({ url });
  else chrome.tabs.create({ url, active: disposition === 'newForegroundTab' });
});
