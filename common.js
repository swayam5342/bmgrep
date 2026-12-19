// Helpers shared by the popup and the manager page.
import { Index, pageKey, hostOf } from './search.js';

export async function loadIndex() {
  const { docs = [], pages = {}, state = {} } = await chrome.storage.local.get(['docs', 'pages', 'state']);
  const full = docs.map(d => ({ ...d, page: pages[pageKey(d.url)] }));
  return { index: new Index(full), docs: full, state };
}

export const favicon = (url) =>
  chrome.runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(url) + '&size=32');

export const esc = (s) => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function statusText(state) {
  const total = state.total || 0, done = Math.min(state.enriched || 0, total);
  if (state.offline) return `${total} bookmarks · offline, will resume`;
  if (state.running && state.queued) return `${total} bookmarks · reading ${done}/${total}`;
  return `${total} bookmarks · ${done} pages read`;
}

export function badge(doc) {
  const p = doc.page;
  if (!p) return '<span class="badge wait" title="Page not read yet">…</span>';
  if (p.dead) return `<span class="badge dead" title="Page looks gone (${p.status || p.error})">dead</span>`;
  if (p.blocked) return `<span class="badge warn" title="Site refused the indexer (HTTP ${p.status}); searchable by title/URL only">${p.status}</span>`;
  if (p.error) return `<span class="badge warn" title="${esc(p.error)}; will retry">retry</span>`;
  return '';
}

// Remove a bookmark but keep enough to undo it.
export async function removeWithUndo(id) {
  const [node] = await chrome.bookmarks.get(id);
  await chrome.bookmarks.remove(id);
  return () => chrome.bookmarks.create({ parentId: node.parentId, index: node.index, title: node.title, url: node.url });
}

export function normUrl(u) {
  return (u || '').replace(/[?&]tab=readme-ov-file.*$|#.*$/, '').replace(/\/tree\/(master|main)\/?$/, '')
    .replace(/\/$/, '').toLowerCase().replace('://www.', '://');
}

export async function folderList() {
  const [tree] = await chrome.bookmarks.getTree();
  const out = [];
  const walk = (n, path, depth) => {
    for (const c of n.children || []) if (!c.url) {
      const p = c.title ? [...path, c.title] : path;
      out.push({ id: c.id, title: c.title || '(root)', path: p.join(' / '), depth });
      walk(c, p, depth + 1);
    }
  };
  walk(tree, [], 0);
  return out;
}

export function toast(msg, action) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.innerHTML = esc(msg) + (action ? ` <button>${esc(action.label)}</button>` : '');
  t.classList.add('show');
  if (action) t.querySelector('button').onclick = async () => { await action.run(); t.classList.remove('show'); };
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), action ? 7000 : 2500);
}

export { hostOf };
