import { snippet, highlight, hostOf, fold } from './search.js';
import { loadIndex, favicon, esc, statusText, badge, removeWithUndo, normUrl, folderList, toast } from './common.js';

const $ = (id) => document.getElementById(id);
const $q = $('q'), $rows = $('rows');
let idx, docs, folders = [], view = 'all', folderId = null, picked = new Set(), editing = null, limit = 300;

const VIEWS = [
  ['all', 'All bookmarks', () => docs],
  ['recent', 'Recently added', () => [...docs].sort((a, b) => b.dateAdded - a.dateAdded).slice(0, 100)],
  ['dupes', 'Duplicates', () => dupes().flat()],
  ['dead', 'Possibly dead', () => docs.filter(d => d.page?.dead)],
  ['blocked', 'Not readable', () => docs.filter(d => d.page && !d.page.dead && (d.page.blocked || d.page.error))],
  ['unfiled', 'Not in a folder', () => docs.filter(d => !d.folder || d.folder === 'Other bookmarks' || d.folder === 'Bookmarks bar')],
];

function dupes() {
  const g = new Map();
  for (const d of docs) { const k = normUrl(d.url); (g.get(k) || g.set(k, []).get(k)).push(d); }
  return [...g.values()].filter(x => x.length > 1);
}

async function load() {
  ({ index: idx, docs } = await loadIndex());
  folders = await folderList();
  const { settings = {}, state = {} } = await chrome.storage.local.get(['settings', 'state']);
  $('enrich').checked = settings.enrich !== false;
  $('stat').textContent = statusText(state);
  // Drop selections for bookmarks that no longer exist.
  const ids = new Set(docs.map(d => d.id)); picked = new Set([...picked].filter(id => ids.has(id)));
  sidebar(); render();
}

function sidebar() {
  $('views').innerHTML = VIEWS.map(([k, label, fn]) =>
    `<div class="nav${view === k && !folderId ? ' on' : ''}" data-view="${k}">${label}<i>${fn().length}</i></div>`).join('');
  const counts = new Map();
  for (const d of docs) counts.set(d.parentId, (counts.get(d.parentId) || 0) + 1);
  $('folders').innerHTML = folders.map(f =>
    `<div class="nav${folderId === f.id ? ' on' : ''}" data-folder="${f.id}" style="padding-left:${16 + f.depth * 14}px" title="${esc(f.path)}">${esc(f.title)}<i>${counts.get(f.id) || ''}</i></div>`).join('');
  $('moveTo').innerHTML = folders.map(f => `<option value="${f.id}">${esc(f.path || f.title)}</option>`).join('');
}

function current() {
  const q = $q.value.trim();
  let list, terms = [];
  if (q) { const r = idx.search(q, 500); list = r.map(x => x.doc); terms = r[0]?.terms || []; }
  else list = VIEWS.find(v => v[0] === view)[2]();
  if (folderId) list = list.filter(d => d.parentId === folderId);
  return { list, terms };
}

function row(d, terms) {
  const host = hostOf(d.url);
  const sn = terms.length ? snippet(d, terms, 180) : '';
  const date = d.dateAdded ? new Date(d.dateAdded).toISOString().slice(0, 10) : '';
  const ed = editing === d.id ? `
    <div class="edit">
      <label>title</label><input id="eTitle" value="${esc(d.title)}">
      <label>url</label><input id="eUrl" value="${esc(d.url)}">
      <label>folder</label><select id="eFolder">${folders.map(f => `<option value="${f.id}"${f.id === d.parentId ? ' selected' : ''}>${esc(f.path || f.title)}</option>`).join('')}</select>
      <div class="btns"><button data-a="save">save</button><button data-a="cancel">cancel</button></div>
    </div>` : '';
  return `<tr data-id="${d.id}" class="${picked.has(d.id) ? 'picked' : ''}${editing === d.id ? ' editing' : ''}">
    <td class="cb"><input type="checkbox" ${picked.has(d.id) ? 'checked' : ''}></td>
    <td><div class="tt"><img src="${favicon(d.url)}" alt=""><div>
      <a href="${esc(d.url)}" target="_blank" rel="noreferrer">${highlight(d.title || host || d.url, terms)}</a>
      <div class="sub">${highlight(d.url.replace(/^https?:\/\/(www\.)?/, ''), terms)}</div>
      ${sn ? `<div class="sn">${highlight(sn, terms)}</div>` : ''}${ed}
    </div></div></td>
    <td class="fo" title="${esc(d.folder)}">${highlight(d.folder, terms)}</td>
    <td class="da">${date} ${badge(d)}</td>
    <td class="act"><button data-a="edit">edit</button> <button data-a="reread" title="re-read page">↻</button> <button data-a="del" class="danger">del</button></td>
  </tr>`;
}

function render() {
  const { list, terms } = current();
  const head = `<table><thead><tr><th class="cb"><input type="checkbox" id="all"></th><th>bookmark</th><th style="width:22%">folder</th><th style="width:130px">added</th><th style="width:120px"></th></tr></thead><tbody>`;
  let body;
  if (view === 'dupes' && !$q.value.trim() && !folderId) {
    body = dupes().map(g => `<tr class="grp"><td></td><td colspan="4">${g.length}× ${esc(normUrl(g[0].url).replace(/^https?:\/\//, ''))}</td></tr>` + g.map(d => row(d, [])).join('')).join('');
    if (!body) body = `<tr><td></td><td colspan="4" class="more">No duplicates. Nice.</td></tr>`;
  } else {
    body = list.slice(0, limit).map(d => row(d, terms)).join('') ||
      `<tr><td></td><td colspan="4" class="more">${$q.value ? 'Nothing matched. Try other words — page text is searched too.' : 'Empty.'}</td></tr>`;
  }
  $rows.innerHTML = head + body + '</tbody></table>' +
    (list.length > limit && view !== 'dupes' ? `<div class="more">${list.length - limit} more… <button id="more">show all</button></div>` : '');
  $('more')?.addEventListener('click', () => { limit = 1e9; render(); });
  $('all').onchange = (e) => { for (const d of list.slice(0, limit)) e.target.checked ? picked.add(d.id) : picked.delete(d.id); render(); bulkBar(); };
  bulkBar();
  if (editing) $('eTitle')?.focus();
}

function bulkBar() {
  $('bulk').classList.toggle('show', picked.size > 0);
  $('nsel').textContent = `${picked.size} selected`;
}

// ---------- events ----------
let t = null;
$q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { limit = 300; render(); history.replaceState(null, '', $q.value ? '#q=' + encodeURIComponent($q.value) : '#'); }, 60); });
$q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $q.value = ''; render(); } });

document.querySelector('aside').addEventListener('click', (e) => {
  const n = e.target.closest('.nav'); if (!n) return;
  if (n.dataset.view) { view = n.dataset.view; folderId = null; }
  else { folderId = folderId === n.dataset.folder ? null : n.dataset.folder; }
  $q.value = ''; limit = 300; sidebar(); render();
});

$rows.addEventListener('change', (e) => {
  if (e.target.type !== 'checkbox' || e.target.id === 'all') return;
  const id = e.target.closest('tr').dataset.id;
  e.target.checked ? picked.add(id) : picked.delete(id);
  e.target.closest('tr').classList.toggle('picked', e.target.checked); bulkBar();
});

$rows.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = b.closest('tr').dataset.id; const d = docs.find(x => x.id === id);
  const a = b.dataset.a;
  if (a === 'edit') { editing = editing === id ? null : id; render(); }
  else if (a === 'cancel') { editing = null; render(); }
  else if (a === 'save') {
    const title = $('eTitle').value, url = $('eUrl').value.trim(), parentId = $('eFolder').value;
    try {
      await chrome.bookmarks.update(id, { title, url });
      if (parentId !== d.parentId) await chrome.bookmarks.move(id, { parentId });
      editing = null; toast('Saved');
    } catch (err) { toast('Could not save: ' + err.message); }
  } else if (a === 'reread') { await chrome.runtime.sendMessage({ type: 'refetch', url: d.url }); toast('Re-reading page…'); }
  else if (a === 'del') {
    const undo = await removeWithUndo(id);
    toast('Deleted ' + (d.title || hostOf(d.url)).slice(0, 40), { label: 'undo', run: undo });
  }
});
$rows.addEventListener('keydown', (e) => {
  if (e.target.closest('.edit') && e.key === 'Enter') $rows.querySelector('button[data-a="save"]')?.click();
  if (e.target.closest('.edit') && e.key === 'Escape') { editing = null; render(); }
});

$('doMove').onclick = async () => {
  const parentId = $('moveTo').value; const ids = [...picked];
  for (const id of ids) await chrome.bookmarks.move(id, { parentId });
  picked.clear(); toast(`Moved ${ids.length}`);
};
$('bDel').onclick = async () => {
  const ids = [...picked]; if (!confirm(`Delete ${ids.length} bookmark(s)? You can undo right after.`)) return;
  const undos = []; for (const id of ids) undos.push(await removeWithUndo(id));
  picked.clear();
  toast(`Deleted ${ids.length}`, { label: 'undo', run: async () => { for (const u of undos.reverse()) await u(); } });
};
$('bReread').onclick = async () => {
  for (const id of picked) { const d = docs.find(x => x.id === id); if (d) await chrome.runtime.sendMessage({ type: 'refetch', url: d.url }); }
  toast(`Re-reading ${picked.size} page(s)…`);
};
$('bClear').onclick = () => { picked.clear(); render(); };
$('enrich').onchange = async (e) => {
  const { settings = {} } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, enrich: e.target.checked } });
  if (e.target.checked) chrome.runtime.sendMessage({ type: 'kick' });
};
$('refetch').onclick = async () => {
  if (!confirm('Re-read every bookmarked page from scratch? Takes a few minutes in the background.')) return;
  await chrome.runtime.sendMessage({ type: 'refetch' }); toast('Re-reading all pages in the background');
};

let pend = null;
chrome.storage.onChanged.addListener((c) => {
  if (c.state) $('stat').textContent = statusText(c.state.newValue || {});
  if (c.docs || c.pages) {
    clearTimeout(pend);
    // Don't yank the table out from under an open editor.
    pend = setTimeout(() => { if (!editing || c.docs) load(); }, c.docs ? 300 : 1500);
  }
});

const h = new URLSearchParams(location.hash.slice(1));
if (h.get('q')) $q.value = h.get('q');
load();
