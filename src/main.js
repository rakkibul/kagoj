import './style.css';
import { createBackend } from './backend.js';
import { TEMPLATES } from './templates.js';
import { installApp, isInstalled } from './install.js';
import { h, icon, toast, prompt, confirmBox, avatar, timeAgo, isText, dropdown, downloadBlob } from './util.js';

const app = document.getElementById('app');
let backend;
let user = null;
let view = null; // current view: {destroy()}

function setView(el, destroy) {
  try { view?.destroy?.(); } catch (e) { console.error('cleanup failed', e); }
  app.replaceChildren(el);
  view = { destroy };
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

async function boot() {
  try {
    backend = await createBackend();
  } catch (e) {
    app.replaceChildren(h('div', { class: 'boot' }, 'Could not start: ' + e.message));
    return;
  }
  backend.onUser((u) => { user = u; route(); });
  window.addEventListener('hashchange', route);
}

function route() {
  if (!user) return renderLogin();
  const m = location.hash.match(/^#\/p\/([\w-]+)/);
  if (m) {
    import('./workspace.js').then(({ renderWorkspace }) => {
      const el = h('div', { class: 'workspace-host' });
      let ws = null;
      setView(el, () => ws?.destroy());
      renderWorkspace(el, { backend, user, pid: m[1] }).then((w) => { ws = w; });
    });
  } else renderDashboard();
}

/* ------------------------------------------------------------------ login */

function renderLogin() {
  const local = backend.mode === 'local';
  const btn = h('button', { class: 'btn primary big google', onclick: async () => {
    btn.disabled = true;
    try { await backend.signIn(); } catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; }
  } }, local ? 'Start writing' : [h('span', { class: 'g-logo', html: GOOGLE_G }), 'Continue with Google']);

  setView(h('main', { class: 'login' },
    h('div', { class: 'login-card' },
      h('div', { class: 'brand big' }, h('img', { src: './favicon.svg', alt: '' }), 'Kagoj'),
      h('h1', null, 'Write LaTeX anywhere. Free.'),
      h('p', { class: 'lead' }, 'A light LaTeX editor that runs in your browser — on your phone or your computer. No install, no compile limits.'),
      btn,
      isInstalled() ? null : h('button', { class: 'btn big install-btn', onclick: installApp }, icon('download'), 'Install app on this device'),
      local ? h('p', { class: 'note warn' }, 'Local mode: Firebase is not set up yet, so projects are saved only in this browser and sharing is off. See SETUP.md.') : null,
      h('ul', { class: 'features' },
        h('li', null, h('b', null, 'Live PDF preview'), ' — compile with one tap or Ctrl+S'),
        h('li', null, h('b', null, 'Invite people'), ' — edit together in real time'),
        h('li', null, h('b', null, 'Templates'), ' — CV, paper, thesis, slides, letter'),
        h('li', null, h('b', null, 'Works on phones'), ' — add it to your home screen')),
    ),
    h('footer', { class: 'login-foot' }, 'Open source · TeX Live 2026'),
  ));
}

const GOOGLE_G = '<svg viewBox="0 0 48 48" width="18" height="18"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

/* ------------------------------------------------------------------ dashboard */

function renderDashboard() {
  let projects = [];
  let invites = [];
  let filter = sessionStorage.getItem('kagoj-filter') || 'all';
  let sort = { key: 'updated', dir: -1 };
  const FILTERS = [['all', 'All projects'], ['mine', 'Your projects'], ['shared', 'Shared with you']];

  const search = h('input', { class: 'input search', type: 'search', placeholder: 'Search in all projects…', 'aria-label': 'Search projects' });
  const title = h('h1', null);
  const tableBody = h('tbody');
  const invitesBox = h('div', { class: 'invites' });
  const nav = h('nav', { class: 'side-nav' });
  const filterSelect = h('select', { class: 'input mobile-only', 'aria-label': 'Filter projects', onchange: (e) => setFilter(e.target.value) },
    FILTERS.map(([k, l]) => h('option', { value: k }, l)));

  const setFilter = (k) => { filter = k; sessionStorage.setItem('kagoj-filter', k); draw(); };
  const head = (key, label, cls) => h('th', { class: cls },
    h('button', { class: 'th-sort', onclick: () => { sort = { key, dir: sort.key === key ? -sort.dir : key === 'name' ? 1 : -1 }; draw(); } },
      label, sort.key === key ? h('span', { class: 'sort-arrow' }, sort.dir > 0 ? '▲' : '▼') : null));

  const table = h('table', { class: 'project-table' }, h('thead'), tableBody);

  function draw() {
    nav.replaceChildren(...FILTERS.map(([k, l]) => h('button', { class: `side-link${filter === k ? ' on' : ''}`, onclick: () => setFilter(k) }, l)));
    filterSelect.value = filter;
    title.textContent = FILTERS.find(([k]) => k === filter)[1];
    table.tHead.replaceChildren(h('tr', null, head('name', 'Title', 'col-title'), head('ownerName', 'Owner', 'col-owner'), head('updated', 'Last modified', 'col-date'), h('th', { class: 'col-actions' }, 'Actions')));
    const q = search.value.trim().toLowerCase();
    const shown = projects
      .filter((p) => filter === 'all' || (filter === 'mine' ? p.role === 'owner' : p.role !== 'owner'))
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const x = a[sort.key] ?? '', y = b[sort.key] ?? '';
        return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sort.dir;
      });
    if (!shown.length) {
      tableBody.replaceChildren(h('tr', null, h('td', { colspan: 4, class: 'empty' },
        projects.length ? 'No projects match.' : h('div', null, h('p', null, 'You have no projects yet.'), newProjectButton()))));
      return;
    }
    tableBody.replaceChildren(...shown.map((p) => h('tr', null,
      h('td', { class: 'col-title' }, h('a', { href: `#/p/${p.id}` }, p.name),
        h('div', { class: 'mobile-meta' }, p.role === 'owner' ? 'You' : p.ownerName || '', ' · ', timeAgo(p.updated))),
      h('td', { class: 'col-owner' }, p.role === 'owner' ? 'You' : p.ownerName || '—'),
      h('td', { class: 'col-date' }, timeAgo(p.updated)),
      h('td', { class: 'col-actions' },
        h('button', { class: 'icon-btn small', title: 'Copy', 'aria-label': `Copy ${p.name}`, onclick: () => copyProject(p) }, icon('copy')),
        h('button', { class: 'icon-btn small', title: 'Download', 'aria-label': `Download ${p.name}`, onclick: () => downloadProject(p) }, icon('download')),
        p.role === 'owner'
          ? h('button', { class: 'icon-btn small', title: 'Rename', 'aria-label': `Rename ${p.name}`, onclick: () => renameProject(p) }, icon('pencil'))
          : null,
        p.role === 'owner'
          ? h('button', { class: 'icon-btn small', title: 'Delete', 'aria-label': `Delete ${p.name}`, onclick: () => deleteProject(p) }, icon('trash'))
          : h('button', { class: 'icon-btn small', title: 'Leave', 'aria-label': `Leave ${p.name}`, onclick: () => leaveProject(p) }, icon('logout'))))));
  }
  search.addEventListener('input', draw);

  const drawInvites = () => invitesBox.replaceChildren(...invites.map((i) => h('div', { class: 'invite-card' },
    h('span', null, icon('share'), h('b', null, i.from || 'Someone'), ' invited you to ', h('b', null, i.name || 'a project')),
    h('span', { class: 'row-actions' },
      h('button', { class: 'btn small', onclick: () => backend.declineInvite(i.pid).catch((e) => toast(e.message, 'error')) }, 'Decline'),
      h('button', { class: 'btn small primary', onclick: async () => {
        try { await backend.acceptInvite(i.pid); location.hash = `#/p/${i.pid}`; } catch (e) { toast(e.message, 'error'); }
      } }, 'Join project')))));

  const unsubP = backend.watchProjects((ps) => { projects = ps; draw(); });
  const unsubI = backend.watchInvites((inv) => { invites = inv; drawInvites(); });
  draw();

  setView(h('div', { class: 'dash' },
    h('header', { class: 'topbar' },
      h('a', { class: 'brand', href: '#/' }, h('img', { src: './favicon.svg', alt: '' }), 'Kagoj'),
      h('div', { class: 'spacer' }),
      accountMenu()),
    h('div', { class: 'dash-layout' },
      h('aside', { class: 'dash-side' }, newProjectButton(true), nav),
      h('main', { class: 'dash-main' },
        invitesBox,
        h('div', { class: 'dash-head' }, title, h('div', { class: 'mobile-only' }, newProjectButton())),
        h('div', { class: 'dash-tools' }, search, filterSelect),
        h('div', { class: 'table-wrap' }, table)))),
  () => { unsubP?.(); unsubI?.(); });
}

function newProjectButton(full = false) {
  return h('button', { class: `btn primary${full ? ' full' : ''}`, 'aria-haspopup': 'menu', onclick: (e) => dropdown(e.currentTarget, [
    { label: 'Blank project', onClick: () => createFrom(TEMPLATES.find((t) => t.id === 'blank')) },
    { label: 'Example project', onClick: () => createFrom(TEMPLATES.find((t) => t.id === 'article')) },
    { label: 'Upload project', onClick: uploadZipProject },
    { divider: true },
    { heading: 'Templates' },
    ...TEMPLATES.filter((t) => !['blank', 'article'].includes(t.id)).map((t) => ({ label: t.name, onClick: () => createFrom(t) })),
  ], { width: 220 }) }, 'New project', icon('chevronDown'));
}

function accountMenu() {
  return h('button', { class: 'account-btn', 'aria-haspopup': 'menu', onclick: (e) => dropdown(e.currentTarget, [
    { node: h('div', { class: 'dd-account' }, h('b', null, user.name), user.email ? h('small', null, user.email) : null) },
    { divider: true },
    ...(isInstalled() ? [] : [{ label: 'Install app', icon: 'download', onClick: installApp }]),
    { label: backend.mode === 'local' ? 'Leave' : 'Log out', icon: 'logout', onClick: () => backend.signOut() },
  ], { align: 'right', width: 220 }) }, avatar(user, 30), h('span', { class: 'user-name hide-sm' }, 'Account'), icon('chevronDown'));
}

async function createFrom(t) {
  const name = await prompt(`New ${t.name.toLowerCase()}`, { label: 'Project name', placeholder: t.id === 'blank' ? 'Untitled project' : t.name, okLabel: 'Create' });
  if (name === null) return;
  try {
    const pid = await backend.createProject(name || (t.id === 'blank' ? 'Untitled project' : t.name), t.files);
    location.hash = `#/p/${pid}`;
  } catch (e) { toast(e.message, 'error'); }
}

async function renameProject(p) {
  const name = await prompt('Rename project', { value: p.name, okLabel: 'Rename' });
  if (name) backend.renameProject(p.id, name).catch((e) => toast(e.message, 'error'));
}
async function deleteProject(p) {
  if (await confirmBox('Delete project?', `"${p.name}" and all its files will be deleted for everyone. This cannot be undone.`)) backend.deleteProject(p.id).catch((e) => toast(e.message, 'error'));
}
async function leaveProject(p) {
  if (await confirmBox('Leave project?', `You will lose access to "${p.name}" until the owner invites you again.`, 'Leave')) backend.leaveProject(p.id).catch((e) => toast(e.message, 'error'));
}

/** Reads every file of a project: {files:{path:text}, assets:{path:{bytes,type}}} */
async function readProject(pid) {
  const s = await backend.openProject(pid);
  try {
    const files = {}; const assets = {};
    s.doc.getMap('files').forEach((t, p) => { files[p] = t.toString(); });
    for (const [p, a] of s.doc.getMap('assets').entries()) { const b = await s.blobs.get(a.id); if (b) assets[p] = { bytes: b, type: a.type }; }
    return { files, assets };
  } finally { s.destroy(); }
}
async function copyProject(p) {
  const name = await prompt('Copy project', { label: 'New project name', value: `Copy of ${p.name}`, okLabel: 'Copy' });
  if (!name) return;
  try { const { files, assets } = await readProject(p.id); await backend.createProject(name, files, assets); toast('Project copied', 'ok'); } catch (e) { toast(e.message, 'error'); }
}
async function downloadProject(p) {
  try {
    const [{ files, assets }, { default: JSZip }] = await Promise.all([readProject(p.id), import('jszip')]);
    const zip = new JSZip();
    for (const [path, text] of Object.entries(files)) zip.file(path, text);
    for (const [path, a] of Object.entries(assets)) zip.file(path, a.bytes);
    downloadBlob(await zip.generateAsync({ type: 'blob' }), `${p.name}.zip`);
  } catch (e) { toast(e.message, 'error'); }
}

async function uploadZipProject() {
  const input = h('input', { type: 'file', accept: '.zip,application/zip' });
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(f);
      const entries = Object.values(zip.files).filter((z) => !z.dir && !z.name.startsWith('__MACOSX') && !/(^|\/)\./.test(z.name));
      // strip a single common top folder
      const tops = new Set(entries.map((z) => z.name.split('/')[0]));
      const strip = tops.size === 1 && entries.every((z) => z.name.includes('/')) ? [...tops][0].length + 1 : 0;
      const files = {}; const assets = {};
      for (const z of entries) {
        const path = z.name.slice(strip);
        if (isText(path)) files[path] = await z.async('string');
        else {
          const bytes = await z.async('uint8array');
          if (bytes.length > 4 * 1024 * 1024) { toast(`Skipped ${path} (over 4 MB)`, 'warn'); continue; }
          assets[path] = { bytes, type: '' };
        }
      }
      if (!Object.keys(files).some((p) => p.endsWith('.tex'))) throw new Error('No .tex file found in the zip.');
      const pid = await backend.createProject(f.name.replace(/\.zip$/i, ''), files, assets);
      location.hash = `#/p/${pid}`;
    } catch (e) { toast(e.message, 'error'); }
  };
  input.click();
}

boot();
