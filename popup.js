import { snippet, highlight, hostOf } from './search.js';
import { loadIndex, favicon, esc, statusText, badge, removeWithUndo, toast } from './common.js';

const $q = document.getElementById('q'), $list = document.getElementById('list');
const $count = document.getElementById('count'), $status = document.getElementById('status');
let idx = null, results = [], sel = 0, confirmId = null;

async function init() {
  ({ index: idx } = await loadIndex());
  const { state = {} } = await chrome.storage.local.get('state');
  $status.textContent = statusText(state);
  // Bring back the last query (pre-selected, so typing replaces it).
  const { last = '' } = await chrome.storage.session.get('last').catch(() => ({}));
  if (last) { $q.value = last; $q.select(); }
  run();
  chrome.runtime.sendMessage({ type: 'kick' }).catch(() => {});
}

function run() {
  const q = $q.value;
  results = idx.search(q, 60);
  sel = 0; confirmId = null;
  render(q);
  chrome.storage.session.set({ last: q }).catch(() => {});
}

function render(q) {
  const hasTerms = /\S/.test(q.replace(/\b(in|folder|site|is):\S+/gi, ''));
  $count.textContent = hasTerms || q.trim() ? `${results.length}${results.length === 60 ? '+' : ''} hits` : 'recent';
  if (!idx.docs.length) {
    $list.innerHTML = `<li class="empty">Building the index… this takes a second on first run.</li>`; return;
  }
  if (!results.length) {
    $list.innerHTML = `<li class="empty"><b>Nothing matched.</b><br><br>Try fewer or different words — search covers titles, URLs, folders and the text of each page.<br>Filters: <code>in:folder</code> <code>site:domain</code> <code>is:dead</code></li>`;
    return;
  }
  $list.innerHTML = results.map((r, i) => {
    const d = r.doc, host = hostOf(d.url);
    const sn = r.terms.length ? snippet(d, r.terms) : (d.page?.desc || '');
    return `<li class="r${i === sel ? ' sel' : ''}" data-i="${i}">
      <img src="${favicon(d.url)}" alt="">
      <div class="t">${highlight(d.title || host || d.url, r.terms)}</div>${badge(d)}
      <div class="m"><span class="host">${highlight(host, r.terms)}</span>${d.folder ? ' · ' + highlight(d.folder, r.terms) : ''}</div>
      ${sn ? `<div class="s">${highlight(sn, r.terms)}</div>` : ''}
    </li>`;
  }).join('');
}

function move(delta) {
  if (!results.length) return;
  sel = (sel + delta + results.length) % results.length; confirmId = null;
  $list.querySelectorAll('.r').forEach((el, i) => el.classList.toggle('sel', i === sel));
  $list.querySelectorAll('.r.confirm').forEach(el => el.classList.remove('confirm'));
  $list.children[sel]?.scrollIntoView({ block: 'nearest' });
}

async function open(i, mode) {
  const d = results[i]?.doc; if (!d) return;
  if (mode === 'here') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.tabs.update(tab.id, { url: d.url });
  } else if (mode === 'bg') await chrome.tabs.create({ url: d.url, active: false });
  else if (mode === 'window') await chrome.windows.create({ url: d.url });
  else await chrome.tabs.create({ url: d.url });
  if (mode !== 'bg') window.close();
}

async function del(i) {
  const d = results[i]?.doc; if (!d) return;
  const el = $list.children[i];
  if (confirmId !== d.id) { confirmId = d.id; el.classList.add('confirm'); toast('Press Del again to delete'); return; }
  const undo = await removeWithUndo(d.id);
  results.splice(i, 1); confirmId = null; sel = Math.min(sel, results.length - 1);
  render($q.value);
  toast('Deleted ' + (d.title || hostOf(d.url)).slice(0, 40), { label: 'undo', run: async () => { await undo(); setTimeout(reload, 600); } });
}

async function reload() { ({ index: idx } = await loadIndex()); const keep = sel; run(); sel = Math.min(keep, results.length - 1); move(0); }

$q.addEventListener('input', run);
document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) { e.preventDefault(); move(1); }
  else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) { e.preventDefault(); move(-1); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    open(sel, e.shiftKey ? 'here' : (e.ctrlKey || e.metaKey) ? 'bg' : e.altKey ? 'window' : 'new');
  } else if (e.key === 'Delete') { e.preventDefault(); del(sel); }
  else if (e.altKey && e.key.toLowerCase() === 'c') {
    e.preventDefault(); const d = results[sel]?.doc;
    if (d) navigator.clipboard.writeText(d.url).then(() => toast('URL copied'));
  } else if (e.key === 'Escape' && $q.value) { e.preventDefault(); $q.value = ''; run(); }
});
$list.addEventListener('click', (e) => {
  const li = e.target.closest('.r'); if (!li) return;
  open(+li.dataset.i, (e.ctrlKey || e.metaKey || e.button === 1) ? 'bg' : e.shiftKey ? 'here' : 'new');
});
$list.addEventListener('auxclick', (e) => { const li = e.target.closest('.r'); if (li && e.button === 1) open(+li.dataset.i, 'bg'); });
document.getElementById('manage').onclick = (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('manage.html') + ($q.value ? '#q=' + encodeURIComponent($q.value) : '') });
  window.close();
};

let pend = null;
chrome.storage.onChanged.addListener((c) => {
  if (c.state) $status.innerHTML = esc(statusText(c.state.newValue || {})) + (c.state.newValue?.running ? ' <span class="spin">⟳</span>' : '');
  if (c.docs || c.pages) { clearTimeout(pend); pend = setTimeout(reload, 800); }
});

init();
