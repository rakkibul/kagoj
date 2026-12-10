import * as Y from 'yjs';
import { createEditor, outline, currentHeading, DEFAULT_OPTIONS } from './editor.js';
import { compile, deviceEngineCached } from './compile.js';
import { filesMap, assetsMap, settingsMap, randomId } from './projectdoc.js';
import { h, icon, toast, modal, prompt, confirmBox, avatar, isText, downloadBlob, isMobile, dropdown } from './util.js';

const LS = {
  get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  json: (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return d; } },
};
const IMG = /\.(png|jpe?g|gif|svg|webp)$/i;
const HEADINGS = [['normal', 'Normal text'], ['section', 'Section'], ['subsection', 'Subsection'], ['subsubsection', 'Subsubsection'], ['paragraph', 'Paragraph'], ['subparagraph', 'Subparagraph']];

export async function renderWorkspace(host, { backend, user, pid }) {
  host.replaceChildren(h('div', { class: 'boot' }, 'Opening project…'));
  let session;
  try {
    session = await backend.openProject(pid);
  } catch (e) {
    host.replaceChildren(accessScreen(e, backend, pid));
    return { destroy() {} };
  }

  const { doc, awareness, meta, role } = session;
  const files = filesMap(doc);
  const assets = assetsMap(doc);
  const settings = settingsMap(doc);
  const folders = doc.getMap('folders');
  const isOwner = role === 'owner';

  let current = null;          // open file path
  let selected = null;         // selected tree node (file or folder path)
  const collapsed = new Set(JSON.parse(LS.get(`kagoj-collapsed-${pid}`, '[]')));
  let engine = LS.get('kagoj-engine', 'cloud');
  let autoCompile = LS.get('kagoj-auto', '0') === '1';
  let edOpts = LS.json('kagoj-editor', DEFAULT_OPTIONS);
  let ui = LS.json('kagoj-ui', { treeW: 230, pdfRatio: 0.5, layout: 'split', treeOpen: true, outlineOpen: true });
  let lastPdf = null, compiling = false, queued = false, lastErrors = [], lastLog = '', pdfView = null, objectUrl = null;
  const saveUi = () => LS.set('kagoj-ui', JSON.stringify(ui));

  /* ============================================================ top bar */
  const nameEl = h('button', { class: 'ide-name', title: isOwner ? 'Rename project' : meta.name, onclick: renameProject }, meta.name);
  const statusDot = h('span', { class: 'status-dot', title: 'Connecting…' });
  const people = h('div', { class: 'people' });
  const layoutBtn = h('button', { class: 'top-btn hide-sm', 'aria-haspopup': 'menu', onclick: (e) => layoutMenu(e.currentTarget) }, icon('layout'), h('span', null, 'Layout'), icon('chevronDown'));
  const mobileCompile = h('button', { class: 'top-btn accent mobile-only', 'aria-label': 'Recompile', onclick: () => runCompile(true) }, icon('play'));
  const topbar = h('header', { class: 'ide-top' },
    h('div', { class: 'ide-left' },
      h('button', { class: 'top-btn', onclick: openDrawer, 'aria-label': 'Menu' }, icon('menu'), h('span', { class: 'hide-sm' }, 'Menu')),
      h('a', { class: 'top-btn', href: '#/', title: 'Back to projects', 'aria-label': 'Back to projects' }, icon('home'))),
    h('div', { class: 'ide-center' }, statusDot, nameEl),
    h('div', { class: 'ide-right' },
      people,
      h('button', { class: 'top-btn', onclick: openShare, 'aria-label': 'Share' }, icon('share'), h('span', { class: 'hide-sm' }, 'Share')),
      layoutBtn, mobileCompile));

  /* ============================================================ file tree */
  const tree = h('div', { class: 'tree', role: 'tree', tabindex: '-1' });
  const renameBtn = h('button', { class: 'tb-btn', title: 'Rename', 'aria-label': 'Rename', onclick: () => selected && renameNode(selected) }, icon('pencil'));
  const deleteBtn = h('button', { class: 'tb-btn', title: 'Delete', 'aria-label': 'Delete', onclick: () => selected && deleteNode(selected) }, icon('trash'));
  const outlineList = h('div', { class: 'outline-list' });
  const outlineHead = h('button', { class: 'outline-head', 'aria-expanded': String(ui.outlineOpen), onclick: () => {
    ui.outlineOpen = !ui.outlineOpen; saveUi(); outlineHead.setAttribute('aria-expanded', String(ui.outlineOpen)); outlineBox.classList.toggle('open', ui.outlineOpen);
  } }, icon('chevronRight'), 'File outline');
  const outlineBox = h('div', { class: `outline${ui.outlineOpen ? ' open' : ''}` }, outlineHead, outlineList);
  const treePane = h('aside', { class: 'pane tree-pane' },
    h('div', { class: 'tree-toolbar' },
      h('button', { class: 'tb-btn', title: 'New file', 'aria-label': 'New file', onclick: () => newFile() }, icon('filePlus')),
      h('button', { class: 'tb-btn', title: 'New folder', 'aria-label': 'New folder', onclick: () => newFolder() }, icon('folderPlus')),
      h('button', { class: 'tb-btn', title: 'Upload', 'aria-label': 'Upload', onclick: () => uploadFiles() }, icon('upload')),
      h('span', { class: 'spacer' }), renameBtn, deleteBtn),
    tree, outlineBox);

  /* ============================================================ editor */
  const headingBtn = h('button', { class: 'tb-btn wide', 'aria-haspopup': 'menu', title: 'Heading', onclick: (e) => headingMenu(e.currentTarget) }, h('span', { class: 'heading-label' }, 'Normal text'), icon('chevronDown'));
  const tbtn = (ic, title, fn) => h('button', { class: 'tb-btn', title, 'aria-label': title, onmousedown: (e) => e.preventDefault(), onclick: fn }, icon(ic));
  const sep = () => h('span', { class: 'tb-sep' });
  const edToolbar = h('div', { class: 'ed-toolbar' },
    h('div', { class: 'mode-switch' }, h('span', { class: 'on' }, 'Code Editor')),
    sep(),
    tbtn('undo', 'Undo (Ctrl+Z)', () => editor.command('undo')),
    tbtn('redo', 'Redo (Ctrl+Y)', () => editor.command('redo')),
    sep(), headingBtn, sep(),
    tbtn('bold', 'Bold (Ctrl+B)', () => editor.command('bold')),
    tbtn('italic', 'Italic (Ctrl+I)', () => editor.command('italic')),
    sep(),
    h('button', { class: 'tb-btn', title: 'Math', 'aria-haspopup': 'menu', onmousedown: (e) => e.preventDefault(), onclick: (e) => dropdown(e.currentTarget, [
      { label: 'Inline math', hint: '$…$', onClick: () => editor.command('math') },
      { label: 'Display math', hint: '\\[…\\]', onClick: () => editor.command('displayMath') }]) }, icon('math')),
    sep(),
    tbtn('link', 'Insert link', () => editor.command('link')),
    tbtn('ref', 'Insert cross-reference', () => editor.command('ref')),
    tbtn('cite', 'Insert citation', () => editor.command('cite')),
    sep(),
    tbtn('image', 'Insert figure', () => editor.command('figure')),
    h('button', { class: 'tb-btn', title: 'Insert table', 'aria-haspopup': 'menu', onmousedown: (e) => e.preventDefault(), onclick: (e) => tableMenu(e.currentTarget) }, icon('table')),
    sep(),
    tbtn('list', 'Bulleted list', () => editor.command('bullets')),
    tbtn('listOl', 'Numbered list', () => editor.command('numbered')),
    sep(),
    tbtn('comment', 'Toggle comment (Ctrl+/)', () => editor.command('comment')),
    h('span', { class: 'spacer' }),
    tbtn('search', 'Search (Ctrl+F)', () => editor.command('search')));
  const editorHost = h('div', { class: 'editor-host' });
  const assetView = h('div', { class: 'asset-view', hidden: true });
  const editorPane = h('section', { class: 'pane editor-pane' }, edToolbar, editorHost, assetView);

  /* ============================================================ pdf */
  const recompileBtn = h('button', { class: 'recompile-main', onclick: () => runCompile(true), title: 'Recompile (Ctrl+S / Ctrl+Enter)' }, icon('play'), h('span', { class: 'recompile-label' }, 'Recompile'));
  const recompileMore = h('button', { class: 'recompile-more', 'aria-label': 'Compile options', 'aria-haspopup': 'menu', onclick: (e) => compileMenu(e.currentTarget) }, icon('chevronDown'));
  const logsBadge = h('span', { class: 'logs-badge', hidden: true });
  const logsBtn = h('button', { class: 'tb-btn', title: 'Logs and output files', 'aria-label': 'Logs', onclick: () => toggleLogs() }, icon('logs'), logsBadge);
  const pageInfo = h('span', { class: 'page-info' }, '');
  const zoomBtn = h('button', { class: 'tb-btn wide zoom-btn', 'aria-haspopup': 'menu', onclick: (e) => zoomMenu(e.currentTarget) }, h('span', { class: 'zoom-label' }, 'Fit width'), icon('chevronDown'));
  const pdfToolbar = h('div', { class: 'pdf-toolbar' },
    h('div', { class: 'recompile' }, recompileBtn, recompileMore),
    logsBtn,
    h('button', { class: 'tb-btn', title: 'Download PDF', 'aria-label': 'Download PDF', onclick: downloadPdf }, icon('download')),
    h('span', { class: 'spacer' }),
    pageInfo,
    h('button', { class: 'tb-btn', title: 'Zoom out', 'aria-label': 'Zoom out', onclick: () => pdfView?.zoomBy(-1) }, icon('zoomOut')),
    zoomBtn,
    h('button', { class: 'tb-btn', title: 'Zoom in', 'aria-label': 'Zoom in', onclick: () => pdfView?.zoomBy(1) }, icon('zoomIn')));
  const pdfHost = h('div', { class: 'pdf-host' }, h('div', { class: 'pdf-empty' }, 'Click ', h('b', null, 'Recompile'), ' to see your PDF.'));
  const logsView = h('div', { class: 'logs-view', hidden: true });
  const pdfPane = h('section', { class: 'pane pdf-pane' }, pdfToolbar, logsView, pdfHost);

  /* ============================================================ layout */
  const gutter1 = h('div', { class: 'gutter g-tree' },
    h('button', { class: 'gutter-toggle', title: 'Show/hide file tree', 'aria-label': 'Show or hide file tree', onclick: () => { ui.treeOpen = !ui.treeOpen; saveUi(); applyLayout(); } }, icon('chevronLeft')));
  const gutter2 = h('div', { class: 'gutter g-pdf' });
  const body = h('div', { class: 'ide-body', 'data-tab': 'code' }, treePane, gutter1, editorPane, gutter2, pdfPane);
  const tabs = h('nav', { class: 'mobile-tabs' },
    [['files', 'folder', 'Files'], ['code', 'code', 'Code'], ['pdf', 'pdf', 'PDF']].map(([t, ic, l]) =>
      h('button', { class: `mtab${t === 'code' ? ' on' : ''}`, 'data-t': t, onclick: () => setTab(t) }, icon(ic), l)));
  const root = h('div', { class: 'ide' }, topbar, body, tabs);
  host.replaceChildren(root);

  function applyLayout() {
    body.dataset.layout = ui.layout;
    body.dataset.tree = ui.treeOpen ? 'open' : 'closed';
    body.style.setProperty('--tree-w', ui.treeW + 'px');
    body.style.setProperty('--ed-fr-v', `${(1 - ui.pdfRatio).toFixed(4)}fr`);
    body.style.setProperty('--pdf-fr-v', `${ui.pdfRatio.toFixed(4)}fr`);
    gutter1.querySelector('.gutter-toggle').innerHTML = '';
    gutter1.querySelector('.gutter-toggle').append(icon(ui.treeOpen ? 'chevronLeft' : 'chevronRight'));
    requestAnimationFrame(() => editor?.view.requestMeasure());
  }

  function drag(gutter, onMove) {
    gutter.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.gutter-toggle')) return;
      e.preventDefault();
      gutter.setPointerCapture(e.pointerId);
      body.classList.add('dragging');
      const move = (ev) => onMove(ev);
      const up = () => { gutter.removeEventListener('pointermove', move); body.classList.remove('dragging'); saveUi(); editor.view.requestMeasure(); };
      gutter.addEventListener('pointermove', move);
      gutter.addEventListener('pointerup', up, { once: true });
      gutter.addEventListener('pointercancel', up, { once: true });
    });
  }
  drag(gutter1, (e) => {
    const x = e.clientX - body.getBoundingClientRect().left;
    if (x < 90) { ui.treeOpen = false; } else { ui.treeOpen = true; ui.treeW = Math.min(480, Math.max(150, x)); }
    applyLayout();
  });
  drag(gutter2, (e) => {
    const r = body.getBoundingClientRect();
    const left = ui.treeOpen && ui.layout !== 'pdf' ? ui.treeW + 7 : 7;
    const avail = r.width - left - 7;
    const x = e.clientX - r.left - left;
    ui.pdfRatio = Math.min(0.85, Math.max(0.15, 1 - x / avail));
    applyLayout();
  });

  function layoutMenu(anchor) {
    dropdown(anchor, [
      { heading: 'Layout' },
      { label: 'Editor & PDF', checked: ui.layout === 'split', onClick: () => { ui.layout = 'split'; saveUi(); applyLayout(); } },
      { label: 'Editor only', checked: ui.layout === 'editor', onClick: () => { ui.layout = 'editor'; saveUi(); applyLayout(); } },
      { label: 'PDF only', checked: ui.layout === 'pdf', onClick: () => { ui.layout = 'pdf'; saveUi(); applyLayout(); } },
      { divider: true },
      { label: ui.treeOpen ? 'Hide file tree' : 'Show file tree', onClick: () => { ui.treeOpen = !ui.treeOpen; saveUi(); applyLayout(); } },
    ], { align: 'right', width: 200 });
  }

  function setTab(t) {
    body.dataset.tab = t;
    tabs.querySelectorAll('.mtab').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    if (t === 'code') editor.view.requestMeasure();
  }

  /* ============================================================ editor instance */
  let outlineTimer;
  const editor = createEditor(editorHost, {
    options: edOpts,
    onSave: () => runCompile(true),
    onChange: (u) => {
      const hd = currentHeading(u.state);
      headingBtn.querySelector('.heading-label').textContent = HEADINGS.find(([k]) => k === hd)?.[1] || 'Normal text';
      if (u.docChanged) { clearTimeout(outlineTimer); outlineTimer = setTimeout(drawOutline, 300); }
      else markOutline();
    },
  });
  applyLayout();

  function headingMenu(anchor) {
    const cur = currentHeading(editor.view.state);
    dropdown(anchor, HEADINGS.map(([k, l]) => ({ label: l, checked: k === cur, onClick: () => editor.command('heading', k) })), { width: 180 });
  }

  function tableMenu(anchor) {
    const grid = h('div', { class: 'table-picker' });
    const label = h('div', { class: 'table-picker-label' }, 'Insert table');
    for (let r = 1; r <= 6; r++) for (let c = 1; c <= 6; c++) {
      grid.append(h('button', { class: 'tp-cell', 'data-r': r, 'data-c': c, 'aria-label': `${r} by ${c} table`,
        onmouseenter: () => {
          label.textContent = `${r} × ${c}`;
          grid.querySelectorAll('.tp-cell').forEach((x) => x.classList.toggle('on', +x.dataset.r <= r && +x.dataset.c <= c));
        },
        onclick: () => { close(); editor.command('table', [r, c]); } }));
    }
    const close = dropdown(anchor, [{ node: h('div', { class: 'table-picker-wrap' }, label, grid) }]);
  }

  /* ============================================================ files & folders */
  const mainFile = () => settings.get('main') || 'main.tex';
  const allFolders = () => {
    const s = new Set(folders.keys());
    for (const p of [...files.keys(), ...assets.keys()]) {
      const parts = p.split('/');
      for (let i = 1; i < parts.length; i++) s.add(parts.slice(0, i).join('/'));
    }
    return s;
  };
  const isFolder = (p) => p != null && !files.has(p) && !assets.has(p) && allFolders().has(p);
  const targetFolder = () => (!selected ? '' : isFolder(selected) ? selected : selected.includes('/') ? selected.slice(0, selected.lastIndexOf('/')) : '');
  const cleanPath = (p) => p.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/').replace(/[#$[\]]/g, '_');

  function drawTree() {
    const fset = allFolders();
    const entries = [...files.keys(), ...assets.keys()];
    const node = (dir, depth) => {
      const subdirs = [...fset].filter((f) => (dir ? f.startsWith(dir + '/') : true) && f.slice(dir ? dir.length + 1 : 0).split('/').length === 1 && f !== dir).sort();
      const leafs = entries.filter((p) => (dir ? p.startsWith(dir + '/') : true) && p.slice(dir ? dir.length + 1 : 0).split('/').length === 1).sort();
      const out = [];
      for (const d of subdirs) {
        const open = !collapsed.has(d);
        out.push(row(d, d.split('/').pop(), depth, { folder: true, open }));
        if (open) out.push(...node(d, depth + 1));
      }
      for (const p of leafs) out.push(row(p, p.split('/').pop(), depth, {}));
      return out;
    };
    tree.replaceChildren(...node('', 0));
    renameBtn.disabled = deleteBtn.disabled = !selected;
  }

  function row(path, name, depth, { folder, open }) {
    const isAsset = assets.has(path);
    const ic = folder ? (open ? 'chevronDown' : 'chevronRight') : null;
    const el = h('div', {
      class: `tree-row${path === selected ? ' selected' : ''}${path === current ? ' open-file' : ''}`, role: 'treeitem',
      'aria-expanded': folder ? String(open) : null, 'aria-selected': String(path === selected),
      style: { paddingLeft: 6 + depth * 14 + 'px' },
      onclick: () => {
        selected = path;
        if (folder) { open ? collapsed.add(path) : collapsed.delete(path); LS.set(`kagoj-collapsed-${pid}`, JSON.stringify([...collapsed])); drawTree(); }
        else { openFile(path); if (isMobile()) setTab('code'); }
      },
      oncontextmenu: (e) => { e.preventDefault(); selected = path; drawTree(); nodeMenu(path, e); },
    },
    h('span', { class: 'tree-caret' }, ic ? icon(ic) : null),
    icon(folder ? 'folder' : isAsset ? (IMG.test(path) ? 'image' : 'file') : 'file'),
    h('span', { class: 'tree-name' }, name),
    path === mainFile() ? h('span', { class: 'badge', title: 'Main document' }, 'main') : null,
    h('button', { class: 'tree-more', 'aria-label': `Options for ${name}`, onclick: (e) => { e.stopPropagation(); selected = path; drawTree(); nodeMenu(path, e); } }, icon('more')));
    return el;
  }

  function nodeMenu(path, e) {
    const folder = isFolder(path);
    const anchor = e.currentTarget instanceof Element && e.type !== 'contextmenu' ? e.currentTarget : fakeAnchor(e.clientX, e.clientY);
    dropdown(anchor, [
      !folder && path.endsWith('.tex') && files.has(path) && path !== mainFile() ? { label: 'Set as main document', icon: 'star', onClick: () => settings.set('main', path) } : null,
      { label: 'Rename', icon: 'pencil', onClick: () => renameNode(path) },
      !folder ? { label: 'Download', icon: 'download', onClick: () => downloadFile(path) } : null,
      folder ? { label: 'New file', icon: 'filePlus', onClick: () => newFile(path) } : null,
      folder ? { label: 'New folder', icon: 'folderPlus', onClick: () => newFolder(path) } : null,
      folder ? { label: 'Upload', icon: 'upload', onClick: () => uploadFiles(path) } : null,
      { divider: true },
      { label: 'Delete', icon: 'trash', danger: true, onClick: () => deleteNode(path) },
    ], { width: 200 });
  }
  const fakeAnchor = (x, y) => {
    const a = h('span', { style: { position: 'fixed', left: x + 'px', top: y + 'px', width: '1px', height: '1px' } });
    document.body.append(a); setTimeout(() => a.remove(), 0);
    return a;
  };

  async function openFile(p) {
    if (p == null || (!files.has(p) && !assets.has(p))) p = files.has(mainFile()) ? mainFile() : [...files.keys()][0];
    current = p || null;
    if (current) selected = current;
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    if (current && files.has(current)) {
      assetView.hidden = true; editorHost.hidden = false; edToolbar.classList.remove('disabled');
      editor.setFile(files.get(current), awareness);
    } else if (current) {
      editor.setFile(null);
      editorHost.hidden = true; assetView.hidden = false; edToolbar.classList.add('disabled');
      const a = assets.get(current);
      assetView.replaceChildren(h('div', { class: 'muted' }, 'Loading…'));
      const bytes = await session.blobs.get(a.id);
      if (current !== p) return;
      if (bytes && IMG.test(p)) {
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: /\.svg$/i.test(p) ? 'image/svg+xml' : '' }));
        assetView.replaceChildren(h('img', { src: objectUrl, alt: p }), h('p', { class: 'muted' }, `${p} · ${(a.size / 1024).toFixed(0)} KB`));
      } else {
        assetView.replaceChildren(h('p', { class: 'muted' }, `${p} · ${((a?.size || 0) / 1024).toFixed(0)} KB — used when compiling.`));
      }
    } else {
      editor.setFile(null);
    }
    drawTree();
    drawOutline();
  }

  async function newFile(dir = targetFolder()) {
    let name = await prompt('New file', { label: 'File name', value: 'name.tex', okLabel: 'Create' });
    if (!name) return;
    name = cleanPath(name);
    if (!/\.[a-z0-9]+$/i.test(name)) name += '.tex';
    const p = dir ? `${dir}/${name}` : name;
    if (files.has(p) || assets.has(p)) return toast('A file with that name already exists', 'warn');
    if (!isText(p)) return toast('Only text files can be created here. Use Upload for images and PDFs.', 'warn');
    files.set(p, new Y.Text(''));
    if (dir) collapsed.delete(dir);
    openFile(p);
  }

  async function newFolder(dir = targetFolder()) {
    let name = await prompt('New folder', { label: 'Folder name', placeholder: 'figures', okLabel: 'Create' });
    if (!name) return;
    const p = cleanPath(dir ? `${dir}/${name}` : name);
    if (allFolders().has(p)) return toast('That folder already exists', 'warn');
    folders.set(p, true);
    selected = p;
    drawTree();
  }

  function uploadFiles(dir = targetFolder()) {
    const input = h('input', { type: 'file', multiple: true });
    input.onchange = async () => {
      for (const f of input.files) {
        const p = cleanPath(dir ? `${dir}/${f.name}` : f.name);
        try {
          if (isText(p)) {
            const text = await f.text();
            doc.transact(() => { files.delete(p); files.set(p, new Y.Text(text)); });
          } else {
            if (f.size > 4 * 1024 * 1024) { toast(`${f.name} is over 4 MB — please compress it`, 'warn'); continue; }
            const bytes = new Uint8Array(await f.arrayBuffer());
            const id = randomId();
            await session.blobs.put(id, bytes);
            const old = assets.get(p);
            assets.set(p, { id, size: bytes.length, type: f.type || '' });
            if (old) session.blobs.del(old.id).catch(() => {});
          }
          toast(`Uploaded ${p}`, 'ok', 1800);
        } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); }
      }
    };
    input.click();
  }

  async function downloadFile(p) {
    if (files.has(p)) downloadBlob(new Blob([files.get(p).toString()], { type: 'text/plain' }), p.split('/').pop());
    else if (assets.has(p)) downloadBlob(new Blob([await session.blobs.get(assets.get(p).id)]), p.split('/').pop());
  }

  async function renameNode(p) {
    const folder = isFolder(p);
    const base = p.split('/').pop();
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
    let name = await prompt(folder ? 'Rename folder' : 'Rename file', { value: base, okLabel: 'Rename' });
    if (!name || name === base) return;
    const np = cleanPath(dir ? `${dir}/${name}` : name);
    if (files.has(np) || assets.has(np) || allFolders().has(np)) return toast('That name is already used', 'warn');
    const moves = folder
      ? [...files.keys(), ...assets.keys()].filter((x) => x.startsWith(p + '/')).map((x) => [x, np + x.slice(p.length)])
      : [[p, np]];
    doc.transact(() => {
      for (const [a, b] of moves) {
        if (files.has(a)) { const t = files.get(a).toString(); files.delete(a); files.set(b, new Y.Text(t)); }
        else if (assets.has(a)) { const v = assets.get(a); assets.delete(a); assets.set(b, v); }
        if (mainFile() === a) settings.set('main', b);
      }
      if (folder) for (const f of [...folders.keys()]) if (f === p || f.startsWith(p + '/')) { folders.delete(f); folders.set(np + f.slice(p.length), true); }
    });
    const mv = moves.find(([a]) => a === current);
    selected = folder ? np : np;
    if (mv) openFile(mv[1]); else drawTree();
  }

  async function deleteNode(p) {
    const folder = isFolder(p);
    const victims = folder ? [...files.keys(), ...assets.keys()].filter((x) => x.startsWith(p + '/')) : [p];
    const what = folder ? `the folder "${p}" and ${victims.length} file${victims.length === 1 ? '' : 's'} in it` : `"${p}"`;
    if (!(await confirmBox(folder ? 'Delete folder?' : 'Delete file?', `This deletes ${what} for everyone in this project.`))) return;
    const blobs = victims.map((v) => assets.get(v)).filter(Boolean);
    doc.transact(() => {
      for (const v of victims) { files.delete(v); assets.delete(v); }
      if (folder) for (const f of [...folders.keys()]) if (f === p || f.startsWith(p + '/')) folders.delete(f);
    });
    blobs.forEach((a) => session.blobs.del(a.id).catch(() => {}));
    selected = null;
    drawTree();
  }

  const onFilesChange = () => {
    if (current && !files.has(current) && !assets.has(current)) openFile(null);
    else drawTree();
  };
  files.observe(onFilesChange);
  assets.observe(onFilesChange);
  folders.observe(drawTree);
  settings.observe(drawTree);

  /* ============================================================ outline */
  let outlineItems = [];
  function drawOutline() {
    outlineItems = current && files.has(current) ? outline(files.get(current).toString()) : [];
    const minLevel = Math.min(...outlineItems.map((o) => o.level), 9);
    outlineList.replaceChildren(...(outlineItems.length
      ? outlineItems.map((o) => h('button', { class: 'outline-item', 'data-line': o.line, style: { paddingLeft: 22 + (o.level - minLevel) * 14 + 'px' }, onclick: () => { editor.goto(o.line); if (isMobile()) setTab('code'); } }, o.title))
      : [h('div', { class: 'outline-empty' }, 'No sections in this file')]));
    markOutline();
  }
  function markOutline() {
    if (!outlineItems.length) return;
    const line = editor.view.state.doc.lineAt(editor.view.state.selection.main.head).number;
    let cur = null;
    for (const o of outlineItems) if (o.line <= line) cur = o.line;
    outlineList.querySelectorAll('.outline-item').forEach((b) => b.classList.toggle('on', +b.dataset.line === cur));
  }

  /* ============================================================ presence */
  function drawPeople() {
    const seen = new Map();
    awareness.getStates().forEach((s, id) => {
      if (id === doc.clientID || !s.user) return;
      seen.set(s.user.uid || id, s.user);
    });
    people.replaceChildren(...[...seen.values()].slice(0, 5).map((u) => {
      const a = avatar({ name: u.name, photo: u.photo }, 26);
      a.style.boxShadow = `0 0 0 2px ${u.color}`;
      return a;
    }));
  }
  awareness.on('change', drawPeople);
  session.onStatus((online) => {
    statusDot.classList.toggle('on', online);
    statusDot.title = online ? 'All changes saved' : 'Offline — changes will sync when you reconnect';
  });

  /* ============================================================ compile */
  async function gatherFiles() {
    const out = [];
    files.forEach((t, path) => out.push({ path, text: t.toString() }));
    for (const [path, a] of assets.entries()) {
      const bytes = await session.blobs.get(a.id);
      if (bytes) out.push({ path, bytes });
    }
    return out;
  }

  async function runCompile(manual = false) {
    if (compiling) { queued = true; return; }
    const main = mainFile();
    if (!files.has(main)) { toast(`Main document "${main}" not found. Choose one in Menu → Settings.`, 'error'); return; }
    compiling = true;
    root.classList.add('compiling');
    const label = recompileBtn.querySelector('.recompile-label');
    label.textContent = 'Compiling…';
    try {
      const res = await compile({
        engine, files: await gatherFiles(), main, compiler: settings.get('compiler') || 'pdflatex',
        onProgress: (p) => { label.textContent = p.total ? `Engine ${Math.round(p.percent)}%` : 'Loading…'; },
      });
      if (res.fallback) toast(`"${res.fallback}" is not in the offline package set, so this compile ran in the cloud.`, 'info', 5000);
      lastErrors = res.errors; lastLog = res.log;
      if (res.ok && res.pdf) {
        lastPdf = res.pdf;
        if (!pdfView) {
          const { PdfView } = await import('./pdfview.js');
          pdfHost.replaceChildren();
          pdfView = new PdfView(pdfHost, {
            onPage: (n, total) => { pageInfo.textContent = `${n} / ${total}`; },
            onZoom: (pct, mode) => { zoomBtn.querySelector('.zoom-label').textContent = mode === 'width' ? 'Fit width' : mode === 'height' ? 'Fit height' : `${pct}%`; },
          });
        }
        await pdfView.show(res.pdf);
        pageInfo.textContent = `${pdfView._lastPage || 1} / ${pdfView.numPages}`;
      }
      drawLogs(!res.ok);
      if (!res.ok) showLogs(true);
      else if (!logsView.hidden && !lastErrors.some((e) => e.level === 'error')) showLogs(false);
      if (manual && isMobile()) setTab('pdf');
    } catch (e) {
      if (e.name !== 'AbortError') toast('Compile failed: ' + e.message, 'error');
    } finally {
      compiling = false;
      root.classList.remove('compiling');
      label.textContent = 'Recompile';
      if (queued) { queued = false; runCompile(); }
    }
  }

  function compileMenu(anchor) {
    dropdown(anchor, [
      { heading: 'Auto compile' },
      { label: 'On', checked: autoCompile, onClick: () => { autoCompile = true; LS.set('kagoj-auto', '1'); } },
      { label: 'Off', checked: !autoCompile, onClick: () => { autoCompile = false; LS.set('kagoj-auto', '0'); } },
      { divider: true },
      { heading: 'Compile on' },
      { label: 'Cloud', checked: engine === 'cloud', onClick: () => setEngine('cloud') },
      { label: 'This device (offline)', checked: engine === 'device', onClick: () => setEngine('device') },
      { divider: true },
      { label: 'Recompile from scratch', onClick: () => { lastPdf = null; pdfView?.clear(); pdfView = null; pdfHost.replaceChildren(); runCompile(true); } },
    ], { width: 230 });
  }
  function setEngine(v) {
    engine = v; LS.set('kagoj-engine', v);
    if (v === 'device') toast('First compile downloads the offline engine (~125 MB) once.', 'info', 4000);
  }

  function drawLogs(failed) {
    const errs = lastErrors.filter((e) => e.level === 'error');
    const warns = lastErrors.filter((e) => e.level === 'warning');
    const n = errs.length || (failed ? 1 : 0) || warns.length;
    logsBadge.hidden = !n;
    logsBadge.className = `logs-badge${errs.length || failed ? ' err' : ' warn'}`;
    logsBadge.textContent = n > 99 ? '99+' : String(n);
    const raw = h('pre', { class: 'log', hidden: true }, lastLog || 'No log output.');
    logsView.replaceChildren(
      h('div', { class: 'logs-head' },
        h('b', null, failed ? 'This project did not compile' : errs.length || warns.length ? 'Compiled with issues' : 'No problems found'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn small', onclick: () => { raw.hidden = !raw.hidden; } }, 'View raw logs'),
        h('button', { class: 'icon-btn small', 'aria-label': 'Close logs', onclick: () => showLogs(false) }, icon('x'))),
      ...lastErrors.map((e) => h('div', { class: `log-entry ${e.level}` },
        h('div', { class: 'log-entry-head' }, h('span', null, e.message.length > 90 ? e.message.slice(0, 90) + '…' : e.message),
          e.line && e.file ? h('button', { class: 'log-loc', onclick: () => {
            if (files.has(e.file)) { if (current !== e.file) openFile(e.file); setTimeout(() => editor.goto(e.line), 30); if (isMobile()) setTab('code'); }
          } }, `${e.file}, line ${e.line}`) : null),
        e.message.length > 90 ? h('div', { class: 'log-entry-body' }, e.message) : null)),
      raw);
  }
  function showLogs(on) { logsView.hidden = !on; pdfHost.hidden = on; logsBtn.classList.toggle('on', on); }
  const toggleLogs = () => { if (!logsView.childElementCount) drawLogs(false); showLogs(logsView.hidden); };

  function zoomMenu(anchor) {
    if (!pdfView) return;
    const z = pdfView.zoom;
    dropdown(anchor, [
      { label: 'Zoom in', hint: '+', onClick: () => pdfView.zoomBy(1) },
      { label: 'Zoom out', hint: '−', onClick: () => pdfView.zoomBy(-1) },
      { divider: true },
      { label: 'Fit to width', checked: z === 'width', onClick: () => pdfView.setZoom('width') },
      { label: 'Fit to height', checked: z === 'height', onClick: () => pdfView.setZoom('height') },
      { divider: true },
      ...[0.5, 0.75, 1, 1.5, 2, 4].map((v) => ({ label: `${v * 100}%`, checked: z === v, onClick: () => pdfView.setZoom(v) })),
    ], { align: 'right', width: 170 });
  }

  let autoTimer;
  const onDocUpdate = (_u, origin) => {
    if (session.isRemote(origin)) return;
    session.touch();
    if (autoCompile) { clearTimeout(autoTimer); autoTimer = setTimeout(() => runCompile(false), 2500); }
  };
  doc.on('update', onDocUpdate);

  const onKey = (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) { e.preventDefault(); runCompile(true); }
  };
  document.addEventListener('keydown', onKey);

  function downloadPdf() {
    if (!lastPdf) return toast('Recompile first to get a PDF', 'warn');
    downloadBlob(new Blob([lastPdf], { type: 'application/pdf' }), `${meta.name || 'document'}.pdf`);
  }
  async function downloadZip() {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    for (const f of await gatherFiles()) zip.file(f.path, f.text != null ? f.text : f.bytes);
    downloadBlob(await zip.generateAsync({ type: 'blob' }), `${meta.name || 'project'}.zip`);
  }

  /* ============================================================ menu drawer */
  async function openDrawer() {
    const close = () => { back.remove(); document.removeEventListener('keydown', onEsc); };
    const onEsc = (e) => { if (e.key === 'Escape') close(); };
    const sel = (label, value, options, onChange) => h('label', { class: 'setting' }, h('span', null, label),
      h('select', { class: 'input small', onchange: (e) => onChange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l))));
    const texFiles = [...files.keys()].filter((p) => p.endsWith('.tex'));
    const cached = await deviceEngineCached();
    const setOpt = (k, v) => { edOpts = { ...edOpts, [k]: v }; LS.set('kagoj-editor', JSON.stringify(edOpts)); editor.setOptions(edOpts); };
    const drawer = h('aside', { class: 'drawer', role: 'dialog', 'aria-label': 'Menu' },
      h('div', { class: 'drawer-head' }, h('b', null, 'Menu'), h('button', { class: 'icon-btn', 'aria-label': 'Close menu', onclick: close }, icon('x'))),
      h('h3', null, 'Download'),
      h('div', { class: 'drawer-tiles' },
        h('button', { class: 'tile', onclick: () => { close(); downloadZip(); } }, icon('folder'), 'Source'),
        h('button', { class: 'tile', onclick: () => { close(); downloadPdf(); } }, icon('pdf'), 'PDF')),
      h('h3', null, 'Actions'),
      h('button', { class: 'drawer-link', onclick: () => { close(); copyProject(); } }, icon('copy'), 'Copy project'),
      h('button', { class: 'drawer-link', onclick: () => { close(); wordCount(); } }, icon('list'), 'Word count'),
      h('h3', null, 'Settings'),
      sel('Compiler', settings.get('compiler') || 'pdflatex', [['pdflatex', 'pdfLaTeX'], ['xelatex', 'XeLaTeX'], ['lualatex', 'LuaLaTeX']], (v) => settings.set('compiler', v)),
      sel('Main document', mainFile(), texFiles.map((p) => [p, p]), (v) => settings.set('main', v)),
      sel('Compile on', engine, [['cloud', 'Cloud'], ['device', cached ? 'This device (ready)' : 'This device (~125 MB once)']], setEngine),
      sel('Auto compile', autoCompile ? 'on' : 'off', [['on', 'On'], ['off', 'Off']], (v) => { autoCompile = v === 'on'; LS.set('kagoj-auto', autoCompile ? '1' : '0'); }),
      sel('Auto-complete', edOpts.autocomplete ? 'on' : 'off', [['on', 'On'], ['off', 'Off']], (v) => setOpt('autocomplete', v === 'on')),
      sel('Auto-close brackets', edOpts.closeBrackets ? 'on' : 'off', [['on', 'On'], ['off', 'Off']], (v) => setOpt('closeBrackets', v === 'on')),
      sel('Font size', edOpts.fontSize, [10, 11, 12, 13, 14, 15, 16, 18, 20, 24].map((n) => [n, `${n}px`]), (v) => setOpt('fontSize', +v)),
      sel('Line height', edOpts.lineHeight, [['compact', 'Compact'], ['normal', 'Normal'], ['wide', 'Wide']], (v) => setOpt('lineHeight', v)),
      h('h3', null, 'Help'),
      h('button', { class: 'drawer-link', onclick: () => { close(); shortcuts(); } }, icon('help'), 'Keyboard shortcuts'));
    const back = h('div', { class: 'drawer-backdrop', onmousedown: (e) => { if (e.target === back) close(); } }, drawer);
    document.body.append(back);
    document.addEventListener('keydown', onEsc);
  }

  async function copyProject() {
    const name = await prompt('Copy project', { label: 'New project name', value: `Copy of ${meta.name}`, okLabel: 'Copy' });
    if (!name) return;
    try {
      const fl = {}; const as = {};
      files.forEach((t, p) => { fl[p] = t.toString(); });
      for (const [p, a] of assets.entries()) { const b = await session.blobs.get(a.id); if (b) as[p] = { bytes: b, type: a.type }; }
      const npid = await backend.createProject(name, fl, as);
      location.hash = `#/p/${npid}`;
    } catch (e) { toast(e.message, 'error'); }
  }

  function wordCount() {
    const main = files.get(mainFile())?.toString() || '';
    const included = new Set([mainFile()]);
    let text = main;
    text.replace(/\\(?:input|include)\{([^}]+)\}/g, (_, f) => {
      const p = f.endsWith('.tex') ? f : f + '.tex';
      if (files.has(p) && !included.has(p)) { included.add(p); text += '\n' + files.get(p).toString(); }
    });
    const bodyText = text.includes('\\begin{document}') ? text.slice(text.indexOf('\\begin{document}')) : text;
    const noComments = bodyText.replace(/(^|[^\\])%.*$/gm, '$1');
    const mathInline = (noComments.match(/\$[^$]+\$/g) || []).length;
    const mathDisplay = (noComments.match(/\\\[|\\begin\{(equation|align|gather|multline)\*?\}/g) || []).length;
    const headers = (noComments.match(/\\(?:part|chapter|section|subsection|subsubsection)\*?\{/g) || []).length;
    const words = noComments
      .replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$|\\\[[\s\S]*?\\\]/g, ' ')
      .replace(/\\begin\{(equation|align|gather|multline)\*?\}[\s\S]*?\\end\{\1\*?\}/g, ' ')
      .replace(/\\(?:begin|end|label|ref|cite\w*|includegraphics|usepackage|documentclass|bibliography\w*)(\[[^\]]*\])?\{[^}]*\}/g, ' ')
      .replace(/\\[a-zA-Z@]+\*?/g, ' ')
      .replace(/[{}[\]&~\\]/g, ' ')
      .split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    modal({ title: 'Word count', body: h('table', { class: 'wc' },
      h('tr', null, h('td', null, 'Words'), h('td', null, String(words))),
      h('tr', null, h('td', null, 'Headers'), h('td', null, String(headers))),
      h('tr', null, h('td', null, 'Math inline'), h('td', null, String(mathInline))),
      h('tr', null, h('td', null, 'Math display'), h('td', null, String(mathDisplay))),
      h('tr', null, h('td', { colspan: 2, class: 'muted' }, `Counted in: ${[...included].join(', ')}`))) });
  }

  function shortcuts() {
    const rows = [['Recompile', 'Ctrl + S  /  Ctrl + Enter'], ['Bold', 'Ctrl + B'], ['Italic', 'Ctrl + I'], ['Toggle comment', 'Ctrl + /'],
      ['Undo / Redo', 'Ctrl + Z  /  Ctrl + Y'], ['Find & replace', 'Ctrl + F'], ['Autocomplete', 'Ctrl + Space'], ['Indent', 'Tab']];
    modal({ title: 'Keyboard shortcuts', body: h('table', { class: 'wc' }, rows.map(([a, b]) => h('tr', null, h('td', null, a), h('td', null, h('kbd', null, b))))) });
  }

  /* ============================================================ project actions */
  async function renameProject() {
    if (!isOwner) return;
    const name = await prompt('Rename project', { value: meta.name, okLabel: 'Rename' });
    if (!name) return;
    try { await backend.renameProject(pid, name); meta.name = name; nameEl.textContent = name; } catch (e) { toast(e.message, 'error'); }
  }
  session.onMeta = (m) => { nameEl.textContent = m.name; };

  async function openShare() {
    if (backend.mode === 'local') {
      return modal({ title: 'Share project', body: h('p', null, 'Sharing needs Google sign-in. Add your Firebase settings (see SETUP.md) and redeploy — then you can invite people by email and edit together in real time.') });
    }
    const content = h('div', { class: 'share' }, h('p', { class: 'muted' }, 'Loading…'));
    const link = location.href.split('#')[0] + `#/p/${pid}`;
    const draw = async () => {
      const { members, invites } = await backend.getSharing(pid).catch(() => ({ members: [], invites: [] }));
      const email = h('input', { class: 'input', type: 'email', placeholder: 'Add people by email', 'aria-label': 'Email to invite' });
      const send = async () => {
        const v = email.value.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast('Enter a valid email', 'warn');
        if (members.some((m) => m.email === v)) return toast('Already a member', 'warn');
        try { await backend.invite(pid, v); toast(`Invited ${v}`, 'ok'); draw(); } catch (e) { toast(e.message, 'error'); }
      };
      email.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      content.replaceChildren(
        isOwner ? h('div', null,
          h('div', { class: 'inline' }, email, h('span', { class: 'role-pill' }, 'Can edit'), h('button', { class: 'btn primary', onclick: send }, 'Invite')),
          h('p', { class: 'hint' }, 'They sign in with this Google account and the invite appears on their projects page. No email is sent — share the link below with them.'))
          : h('p', { class: 'hint' }, 'Only the owner can invite people.'),
        h('label', { class: 'label' }, 'Project link'),
        h('div', { class: 'inline' }, h('input', { class: 'input', readOnly: true, value: link, 'aria-label': 'Project link' }),
          h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Link copied', 'ok', 1500); } catch { toast('Copy failed', 'error'); } } }, icon('link'), 'Copy')),
        h('label', { class: 'label' }, 'Who has access'),
        h('div', { class: 'members' },
          members.map((m) => h('div', { class: 'member' }, avatar(m, 30),
            h('span', { class: 'member-text' }, h('b', null, m.name + (m.uid === user.uid ? ' (you)' : '')), h('small', null, m.email)),
            h('span', { class: 'role' }, m.role === 'owner' ? 'Owner' : 'Can edit'),
            isOwner && m.role !== 'owner' ? h('button', { class: 'icon-btn small', 'aria-label': `Remove ${m.name}`, title: 'Remove access', onclick: async () => {
              if (await confirmBox('Remove access?', `${m.name} will lose access to this project.`, 'Remove')) { await backend.removeMember(pid, m.uid).catch((e) => toast(e.message, 'error')); draw(); }
            } }, icon('x')) : null)),
          invites.map((i) => h('div', { class: 'member pending' }, avatar({ name: i.email }, 30),
            h('span', { class: 'member-text' }, h('b', null, i.email), h('small', null, 'Invite not yet accepted')),
            isOwner ? h('button', { class: 'icon-btn small', 'aria-label': `Revoke invite for ${i.email}`, title: 'Revoke invite', onclick: async () => { await backend.cancelInvite(pid, i.key); draw(); } }, icon('x')) : null))));
    };
    draw();
    modal({ title: 'Share project', body: content, wide: true });
  }

  /* ============================================================ start */
  await openFile(mainFile());
  drawPeople();
  if (!isMobile()) runCompile(false);

  return {
    destroy() {
      clearTimeout(autoTimer); clearTimeout(outlineTimer);
      document.removeEventListener('keydown', onKey);
      document.querySelector('.dropdown')?._close?.();
      doc.off('update', onDocUpdate);
      files.unobserve(onFilesChange); assets.unobserve(onFilesChange); folders.unobserve(drawTree); settings.unobserve(drawTree);
      awareness.off('change', drawPeople);
      editor.destroy();
      pdfView?.clear();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      session.destroy();
    },
  };
}

function accessScreen(e, backend, pid) {
  if (e.message === 'invited' && e.invite) {
    return h('div', { class: 'center-card' },
      h('h2', null, 'You are invited'),
      h('p', null, h('b', null, e.invite.from || 'Someone'), ' invited you to ', h('b', null, e.invite.name || 'a project'), '.'),
      h('div', { class: 'row-actions' },
        h('a', { class: 'btn', href: '#/' }, 'Not now'),
        h('button', { class: 'btn primary', onclick: async () => {
          try { await backend.acceptInvite(pid); window.dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, 'error'); }
        } }, 'Accept and open')));
  }
  return h('div', { class: 'center-card' },
    h('h2', null, 'No access'),
    h('p', null, 'This project does not exist or you have not been invited. Ask the owner to invite your Google email.'),
    h('a', { class: 'btn primary', href: '#/' }, 'Back to projects'));
}
