// bmgrep search engine: shared by the popup, the manager page and the omnibox.
// Ranked, typo-tolerant search over bookmark title, URL, folder and the page's own
// description/headings/text (fetched by the background indexer).

const STOP = new Set(('a an and are as at be by for from has have i in is it its of on or that the this to was ' +
  'were will with my me you your www com http https html htm php index org net io ' +
  // conversational filler people type when they've forgotten the name
  'that thing things stuff something site website webpage link bookmark bookmarked saved save remember forgot ' +
  'where what which who how some like about there one called named').split(' '));

// Small expansion table so short/slang queries still hit the long form (and back).
const SYN = {
  db: ['database'], database: ['db'], os: ['operating', 'kernel'], ml: ['machine', 'learning'],
  ai: ['llm', 'agent'], llm: ['ai'], re: ['reverse', 'engineering'], k8s: ['kubernetes'], kubernetes: ['k8s'],
  auth: ['authentication', 'login', 'oauth'], js: ['javascript'], javascript: ['js'], ts: ['typescript'],
  py: ['python'], golang: ['go'], go: ['golang'], rust: ['rustlang'], pentest: ['penetration', 'hacking'],
  hacking: ['pentest', 'exploit'], osint: ['reconnaissance', 'recon'], recon: ['osint'], ctf: ['wargames', 'challenges'],
  vm: ['virtual', 'machine'], tts: ['speech', 'voice'], stt: ['speech', 'transcription'], ui: ['interface', 'design'],
  s3: ['object', 'storage'], selfhost: ['self', 'hosted'], selfhosted: ['self', 'hosted'], cpu: ['processor'],
  laptop: ['notebook'], book: ['ebook', 'pdf'], ebook: ['book'], course: ['lecture', 'tutorial'],
  tutorial: ['guide', 'course'], malware: ['virus', 'sample'], forensics: ['dfir', 'artifact'], dfir: ['forensics'],
  siem: ['wazuh', 'splunk', 'detection'], cheatsheet: ['cheat', 'sheet'], hex: ['hexadecimal', 'binary'],
};

const FIELDS = [ // [name, weight]
  ['title', 4], ['domain', 2.5], ['path', 2], ['folder', 1.6], ['desc', 2], ['kw', 1.6], ['heads', 1.2], ['text', 0.6],
];

export function fold(s) {
  return (s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// Splits camelCase / PascalCase / snake / kebab so "PayloadsAllTheThings" -> payloads all the things.
export function tokenize(s, keepStop = false) {
  if (!s) return [];
  const spaced = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  const out = [];
  for (const t of fold(spaced).split(/[^a-z0-9]+/)) {
    if (!t || (!keepStop && STOP.has(t))) continue;
    if (t.length > 40) continue;
    out.push(t);
  }
  return out;
}

export const pageKey = (url) => { try { const u = new URL(url); u.hash = ''; return u.href; } catch { return url; } };

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function urlParts(url) {
  try {
    const u = new URL(url);
    const q = u.searchParams.get('q') || u.searchParams.get('query') || u.searchParams.get('search_query') || '';
    return { domain: u.hostname.replace(/^www\./, ''), path: decodeURIComponent(u.pathname) + ' ' + q };
  } catch { return { domain: '', path: url || '' }; }
}

// Bounded Damerau-Levenshtein (returns max+1 when over the bound).
function editDist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = b.length; let prev2 = null, prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v); if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[n];
}

export class Index {
  // docs: [{id, title, url, folder, dateAdded, page:{title,desc,kw,heads,text,status,dead}}]
  constructor(docs) {
    this.docs = docs;
    this.post = new Map();   // term -> Map(docIdx -> weighted tf)
    this.vocab = [];
    const fieldText = (d) => {
      const { domain, path } = urlParts(d.url);
      const p = d.page || {};
      return {
        title: d.title + ' ' + (p.title && p.title !== d.title ? p.title : ''),
        domain: domain + ' ' + domain.split('.').slice(0, -1).join(' '),
        path, folder: d.folder || '', desc: p.desc || '', kw: p.kw || '', heads: p.heads || '',
        text: (p.text || '').slice(0, 2500),
      };
    };
    docs.forEach((d, i) => {
      const f = fieldText(d);
      d._domain = urlParts(d.url).domain;
      d._hay = fold([f.title, f.domain, f.path, f.folder, f.desc].join(' '));
      for (const [name, w] of FIELDS) {
        const seen = new Map();
        for (const t of tokenize(f[name])) seen.set(t, (seen.get(t) || 0) + 1);
        for (const [t, c] of seen) {
          let m = this.post.get(t);
          if (!m) { m = new Map(); this.post.set(t, m); }
          // saturating tf so long page text can't drown a title hit
          m.set(i, (m.get(i) || 0) + w * (c / (c + 1.2)) * 2.2);
        }
      }
    });
    this.vocab = [...this.post.keys()];
    this.N = docs.length;
  }

  idf(term) {
    const df = this.post.get(term)?.size || 0;
    return Math.log(1 + (this.N - df + 0.5) / (df + 0.5));
  }

  // Terms in the vocabulary that a query token should match, with a match quality 0..1.
  expand(q) {
    const res = new Map();
    const add = (t, s) => { if (s > (res.get(t) || 0)) res.set(t, s); };
    if (this.post.has(q)) add(q, 1);
    const maxEd = q.length >= 8 ? 2 : q.length >= 5 ? 1 : 0;
    for (const t of this.vocab) {
      if (t === q) continue;
      if (q.length >= 2 && t.startsWith(q)) add(t, 0.55 + 0.4 * (q.length / t.length));
      else if (q.length >= 4 && t.length > q.length + 2 && t.includes(q)) add(t, 0.45);
      else if (maxEd && t[0] === q[0] && editDist(q, t, maxEd) <= maxEd) add(t, maxEd === 1 ? 0.7 : 0.6);
    }
    for (const s of SYN[q] || []) if (this.post.has(s)) add(s, 0.6);
    return res;
  }

  search(raw, limit = 50) {
    const { terms, filters, phrase } = parseQuery(raw);
    let cand = null;
    const pass = (d) => {
      if (filters.in && !fold(d.folder).includes(filters.in)) return false;
      if (filters.site && !d._domain.includes(filters.site)) return false;
      if (filters.dead && !(d.page && d.page.dead)) return false;
      return true;
    };
    if (!terms.length) {
      // Filter-only or empty query: newest first.
      return this.docs.map((d, i) => ({ doc: d, i, score: d.dateAdded || 0, hits: 0 }))
        .filter(r => pass(r.doc)).sort((a, b) => b.score - a.score).slice(0, limit)
        .map(r => ({ ...r, terms: [] }));
    }
    const scores = new Map(); const hits = new Map(); const matched = new Set();
    for (const q of terms) {
      const per = new Map();
      for (const [t, quality] of this.expand(q)) {
        matched.add(t);
        const idf = this.idf(t);
        for (const [di, tf] of this.post.get(t)) {
          const s = quality * idf * tf;
          if (s > (per.get(di) || 0)) per.set(di, s);
        }
      }
      for (const [di, s] of per) {
        scores.set(di, (scores.get(di) || 0) + s);
        hits.set(di, (hits.get(di) || 0) + 1);
      }
    }
    const out = [];
    for (const [di, s] of scores) {
      const d = this.docs[di];
      if (!pass(d)) continue;
      const h = hits.get(di);
      let score = s * (h === terms.length ? 1.6 : Math.pow(h / terms.length, 1.5));
      if (phrase && d._hay.includes(phrase)) score *= 1.5;
      if (fold(d.title).includes(terms[0])) score *= 1.15;
      if (d.page && d.page.dead) score *= 0.8;
      out.push({ doc: d, i: di, score, hits: h });
    }
    out.sort((a, b) => b.hits - a.hits || b.score - a.score);
    // Keep partial matches, but only if they're not trivially weak.
    const top = out[0]?.score || 0;
    const full = out.filter(r => r.hits === terms.length).length;
    const floor = full >= 5 ? top * 0.15 : top * 0.05;
    return out.filter(r => r.hits === terms.length || r.score > floor)
      .slice(0, limit).map(r => ({ ...r, terms: [...terms, ...matched] }));
  }
}

export function parseQuery(raw) {
  const filters = {}; const words = [];
  for (const w of (raw || '').trim().split(/\s+/)) {
    const m = w.match(/^(in|folder|site|is):(.+)$/i);
    if (m) {
      const k = m[1].toLowerCase(), v = fold(m[2]);
      if (k === 'in' || k === 'folder') filters.in = v;
      else if (k === 'site') filters.site = v.replace(/^www\./, '');
      else if (k === 'is' && v === 'dead') filters.dead = true;
    } else if (w) words.push(w);
  }
  const terms = [...new Set(words.flatMap(w => tokenize(w)))];
  // If the user typed only stop-ish words, fall back to keeping them.
  if (!terms.length && words.length) terms.push(...tokenize(words.join(' '), true));
  return { terms, filters, phrase: terms.length > 1 ? fold(words.join(' ')) : '' };
}

// Best snippet from the page description/text around the query terms.
export function snippet(doc, terms, len = 140) {
  const p = doc.page || {};
  const sources = [p.desc, p.heads, p.text].filter(Boolean);
  if (!sources.length) return '';
  if (!terms.length) return sources[0].slice(0, len);
  let best = { s: sources[0].slice(0, len), n: 0 };
  for (const src of sources) {
    const low = fold(src);
    for (const t of terms) {
      const at = low.indexOf(t);
      if (at < 0) continue;
      const start = Math.max(0, at - 40);
      const win = src.slice(start, start + len);
      const n = terms.filter(x => fold(win).includes(x)).length;
      if (n > best.n) best = { s: (start ? '…' : '') + win + (start + len < src.length ? '…' : ''), n };
    }
    if (best.n) break;
  }
  return best.s;
}

export function highlight(text, terms) {
  const esc = (s) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  if (!text) return '';
  // Case-insensitive per character, but only at a word start or a camelCase hump,
  // so "os" lights up "OS" and "ImHex"'s "Hex", not the middle of "cfenollosa".
  const ci = (t) => [...t].map(c => /[a-z]/.test(c) ? `[${c}${c.toUpperCase()}]` : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
  const ts = [...new Set(terms)].filter(t => t.length >= 2).sort((a, b) => b.length - a.length).map(ci);
  if (!ts.length) return esc(text);
  const re = new RegExp('((?:(?<![A-Za-z0-9])|(?<=[a-z])(?=[A-Z]))(?:' + ts.join('|') + '))', 'g');
  return text.split(re).map((part, i) => i % 2 ? '<mark>' + esc(part) + '</mark>' : esc(part)).join('');
}
