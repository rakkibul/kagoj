// "Install app": lets people add Kagoj to their phone's home screen (or as a
// desktop app) so it opens full screen like a normal app.
import { h, modal } from './util.js';

let deferred = null;
const listeners = new Set();

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e;
  listeners.forEach((fn) => fn());
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  listeners.forEach((fn) => fn());
});

export function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export function onInstallChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function installApp() {
  if (deferred) {
    const e = deferred;
    deferred = null;
    await e.prompt();
    await e.userChoice.catch(() => null);
    return;
  }
  const steps = isIOS()
    ? [
        ['Open Kagoj in ', h('b', null, 'Safari'), '.'],
        ['Tap the ', h('b', null, 'Share'), ' button (the square with an arrow).'],
        ['Choose ', h('b', null, 'Add to Home Screen'), ', then ', h('b', null, 'Add'), '.'],
      ]
    : [
        ['Open the browser menu (', h('b', null, '⋮'), ' in Chrome).'],
        ['Tap ', h('b', null, 'Install app'), ' or ', h('b', null, 'Add to Home screen'), '.'],
        ['Kagoj now opens from its own icon, full screen.'],
      ];
  await modal({
    title: 'Install Kagoj',
    body: h('div', { class: 'install-help' },
      h('img', { src: './icon-192.png', alt: '', width: 56, height: 56 }),
      h('ol', null, steps.map((s) => h('li', null, s)))),
  });
}
