import { toBase64, fromBase64 } from 'lib0/buffer';

export const toB64 = (u8) => toBase64(u8);
export const fromB64 = (s) => fromBase64(s);

export const $ = (sel, root = document) => root.querySelector(sel);

/** Tiny DOM builder: h('div', {class:'x', onclick: fn}, 'text', child) */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const icon = (name) => h('span', { class: 'ic', 'aria-hidden': 'true', html: ICONS[name] || '' });

const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICONS = {
  play: svg('<polygon points="6 4 20 12 6 20 6 4"/>'),
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  upload: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>'),
  download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'),
  share: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  file: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>'),
  folder: svg('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'),
  more: svg('<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>'),
  x: svg('<path d="M18 6L6 18M6 6l12 12"/>'),
  zoomIn: svg('<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35M11 8v6M8 11h6"/>'),
  zoomOut: svg('<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35M8 11h6"/>'),
  code: svg('<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>'),
  pdf: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>'),
  alert: svg('<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>'),
  logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  star: svg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'),
  menu: svg('<path d="M3 6h18M3 12h18M3 18h18"/>'),
  home: svg('<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  bold: svg('<path d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z"/>'),
  italic: svg('<path d="M19 4h-9M14 20H5M15 4L9 20"/>'),
  math: svg('<path d="M18 4H6l6 8-6 8h12"/>'),
  ref: svg('<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><path d="M7 7h.01"/>'),
  cite: svg('<path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/>'),
  table: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>'),
  list: svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  listOl: svg('<path d="M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>'),
  search: svg('<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>'),
  chevronDown: svg('<path d="M6 9l6 6 6-6"/>'),
  chevronRight: svg('<path d="M9 18l6-6-6-6"/>'),
  chevronLeft: svg('<path d="M15 18l-6-6 6-6"/>'),
  filePlus: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15h6"/>'),
  folderPlus: svg('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><path d="M12 11v6M9 14h6"/>'),
  pencil: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  trash: svg('<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>'),
  logs: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>'),
  layout: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18"/>'),
  copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
  comment: svg('<path d="M4 4h16v12H8l-4 4z"/>'),
  check: svg('<path d="M20 6L9 17l-5-5"/>'),
  help: svg('<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>'),
};

/**
 * Dropdown menu anchored to an element.
 * items: [{label, onClick, icon, checked, danger, disabled} | {divider:true} | {heading:'Text'}]
 */
export function dropdown(anchor, items, { align = 'left', width } = {}) {
  document.querySelector('.dropdown')?._close?.();
  const close = () => { menu.remove(); document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey); anchor.setAttribute('aria-expanded', 'false'); };
  const onDown = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') { close(); anchor.focus(); } };
  const menu = h('div', { class: 'dropdown', role: 'menu', style: width ? { minWidth: width + 'px' } : null },
    items.filter(Boolean).map((it) => {
      if (it.divider) return h('div', { class: 'dd-divider' });
      if (it.heading) return h('div', { class: 'dd-heading' }, it.heading);
      if (it.node) return it.node;
      return h('button', { class: `dd-item${it.danger ? ' danger' : ''}`, role: it.checked != null ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': it.checked != null ? String(!!it.checked) : null, disabled: it.disabled,
        onclick: () => { close(); it.onClick?.(); } },
      h('span', { class: 'dd-check' }, it.checked ? icon('check') : it.icon ? icon(it.icon) : null),
      h('span', { class: 'dd-label' }, it.label),
      it.hint ? h('span', { class: 'dd-hint' }, it.hint) : null);
    }));
  menu._close = close;
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = align === 'right' ? r.right - mw : r.left;
  left = Math.max(8, Math.min(left, innerWidth - mw - 8));
  let top = r.bottom + 4;
  if (top + mh > innerHeight - 8) top = Math.max(8, r.top - mh - 4);
  Object.assign(menu.style, { left: left + 'px', top: top + 'px' });
  anchor.setAttribute('aria-expanded', 'true');
  setTimeout(() => document.addEventListener('pointerdown', onDown, true));
  document.addEventListener('keydown', onKey);
  menu.querySelector('.dd-item:not([disabled])')?.focus();
  return close;
}

export function toast(msg, kind = 'info', ms = 3500) {
  let box = $('#toasts');
  if (!box) document.body.append((box = h('div', { id: 'toasts', 'aria-live': 'polite' })));
  const t = h('div', { class: `toast ${kind}` }, msg);
  box.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

/** Modal dialog. actions: [{label, value, primary, danger}]. Resolves with the clicked value (or null). */
export function modal({ title, body, actions = [{ label: 'Close', value: null }], wide = false, onOpen }) {
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    const dialog = h('div', { class: `dialog${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'dialog-head' }, h('h2', null, title), h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => close(null) }, icon('x'))),
      h('div', { class: 'dialog-body' }, body),
      actions.length ? h('div', { class: 'dialog-actions' }, actions.map((a) =>
        h('button', { class: `btn${a.primary ? ' primary' : ''}${a.danger ? ' danger' : ''}`, onclick: async () => {
          if (a.validate && !(await a.validate())) return;
          close(typeof a.value === 'function' ? a.value() : a.value);
        } }, a.label))) : null);
    const back = h('div', { class: 'backdrop', onmousedown: (e) => { if (e.target === back) close(null); } }, dialog);
    document.body.append(back);
    document.addEventListener('keydown', onKey);
    const first = dialog.querySelector('input, textarea, select');
    (first || dialog.querySelector('.btn.primary'))?.focus();
    onOpen?.(dialog, close);
  });
}

export async function prompt(title, { label = '', value = '', placeholder = '', okLabel = 'OK' } = {}) {
  const input = h('input', { class: 'input', value, placeholder, 'aria-label': label || title });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.closest('.dialog').querySelector('.btn.primary').click(); });
  const r = await modal({
    title,
    body: h('div', null, label ? h('label', { class: 'label' }, label) : null, input),
    actions: [{ label: 'Cancel', value: null }, { label: okLabel, primary: true, value: () => input.value.trim() }],
  });
  return r || null;
}

export const confirmBox = (title, text, okLabel = 'Delete') =>
  modal({ title, body: h('p', null, text), actions: [{ label: 'Cancel', value: false }, { label: okLabel, danger: true, primary: true, value: true }] });

/** Firebase keys can't hold "." — encode emails for use as keys (must match database.rules.json). */
export const emailKey = (e) => e.trim().toLowerCase().replace(/\./g, ',');

export const TEXT_EXT = /\.(tex|bib|sty|cls|bst|bbx|cbx|lbx|txt|md|csv|dat|dtx|ins|cfg|def|clo|tikz|pgf|lua|json|ist)$/i;
export const isText = (name) => TEXT_EXT.test(name);

const PALETTE = ['#2563eb', '#db2777', '#ea580c', '#16a34a', '#9333ea', '#0891b2', '#ca8a04', '#dc2626'];
export function colorFor(s = '') {
  let x = 0;
  for (const c of s) x = (x * 31 + c.charCodeAt(0)) | 0;
  return PALETTE[Math.abs(x) % PALETTE.length];
}

export function timeAgo(ts) {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const hr = Math.round(m / 60); if (hr < 24) return `${hr} h ago`;
  const d = Math.round(hr / 24); if (d < 30) return `${d} d ago`;
  return new Date(ts).toLocaleDateString();
}

export function avatar(user, size = 28) {
  const name = user?.name || user?.email || '?';
  if (user?.photo) return h('img', { class: 'avatar', src: user.photo, alt: name, title: name, referrerpolicy: 'no-referrer', width: size, height: size });
  return h('span', { class: 'avatar', title: name, style: { background: colorFor(name), width: size + 'px', height: size + 'px' } }, name.trim()[0]?.toUpperCase() || '?');
}

export function downloadBlob(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export const isMobile = () => matchMedia('(max-width: 820px)').matches;

/** Minimal IndexedDB key-value store (used for local mode and caches). */
export function idb(dbName = 'kagoj', store = 'kv') {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(store);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  let dbp;
  const tx = async (mode, fn) => {
    dbp ||= open();
    const db = await dbp;
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req?.result);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    get: (k) => tx('readonly', (s) => s.get(k)),
    set: (k, v) => tx('readwrite', (s) => s.put(v, k)),
    del: (k) => tx('readwrite', (s) => s.delete(k)),
    keys: () => tx('readonly', (s) => s.getAllKeys()),
  };
}
