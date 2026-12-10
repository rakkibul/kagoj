import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { h } from './util.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const CSS_UNITS = 96 / 72;

/**
 * Renders a PDF into a scrollable container, pages drawn lazily.
 * zoom: 'width' (fit to width), 'height' (fit page height) or a number (1 = 100% actual size).
 */
export class PdfView {
  constructor(container, { onPage, onZoom } = {}) {
    this.el = container;
    this.zoom = 'width';
    this.scale = 1;
    this.pdf = null;
    this.pages = [];
    this.holders = [];
    this.onPage = onPage || (() => {});
    this.onZoom = onZoom || (() => {});
    this.io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) this._render(e.target);
    }, { root: this.el, rootMargin: '800px 0px' });
    let w = 0, hgt = 0;
    new ResizeObserver(() => {
      const nw = this.el.clientWidth, nh = this.el.clientHeight;
      const changed = (this.zoom === 'width' && Math.abs(nw - w) > 8) || (this.zoom === 'height' && Math.abs(nh - hgt) > 8);
      w = nw; hgt = nh;
      if (this.pdf && changed) this._relayoutKeepingPosition();
    }).observe(this.el);
    this.el.addEventListener('scroll', () => this._trackPage(), { passive: true });
  }

  get numPages() { return this.pages.length; }

  async show(bytes) {
    const pos = this._position();
    const task = pdfjs.getDocument({ data: bytes.slice() });
    const pdf = await task.promise;
    const oldTask = this.task;
    this.task = task;
    this.pdf = pdf;
    this.pages = [];
    for (let i = 1; i <= pdf.numPages; i++) this.pages.push(await pdf.getPage(i));
    this._layout();
    this._restore(pos);
    oldTask?.destroy().catch?.(() => {});
    this._trackPage();
  }

  setZoom(z) {
    const pos = this._position();
    this.zoom = z;
    this._layout();
    this._restore(pos);
  }

  zoomBy(dir) {
    const steps = [0.25, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
    const cur = this.scale / CSS_UNITS;
    const next = dir > 0 ? steps.find((s) => s > cur + 0.01) ?? 4 : [...steps].reverse().find((s) => s < cur - 0.01) ?? 0.25;
    this.setZoom(next);
  }

  goToPage(n) {
    const el = this.holders[n - 1];
    if (el) this.el.scrollTop = el.offsetTop - 12;
  }

  _scaleFor(page) {
    const vp1 = page.getViewport({ scale: 1 });
    if (this.zoom === 'width') return Math.max(0.2, (this.el.clientWidth - 24) / vp1.width);
    if (this.zoom === 'height') return Math.max(0.2, (this.el.clientHeight - 24) / vp1.height);
    return this.zoom * CSS_UNITS;
  }

  _layout() {
    this.io.disconnect();
    this.el.replaceChildren();
    this.holders = [];
    if (!this.pages.length) return;
    this.scale = this._scaleFor(this.pages[0]);
    for (const page of this.pages) {
      const vp = page.getViewport({ scale: this.scale });
      const holder = h('div', { class: 'pdf-page', style: { width: vp.width + 'px', height: vp.height + 'px' } });
      holder._page = page; holder._vp = vp;
      this.el.append(holder);
      this.holders.push(holder);
      this.io.observe(holder);
    }
    this.onZoom(Math.round((this.scale / CSS_UNITS) * 100), this.zoom);
  }

  _relayoutKeepingPosition() { const pos = this._position(); this._layout(); this._restore(pos); }

  _position() {
    if (!this.holders.length) return null;
    const top = this.el.scrollTop;
    const i = Math.max(0, this.holders.findIndex((hd) => hd.offsetTop + hd.offsetHeight > top));
    const hd = this.holders[i];
    return { i, frac: hd ? (top - hd.offsetTop) / hd.offsetHeight : 0, left: this.el.scrollWidth > this.el.clientWidth ? this.el.scrollLeft / (this.el.scrollWidth - this.el.clientWidth) : 0 };
  }

  _restore(pos) {
    if (!pos) return;
    const hd = this.holders[Math.min(pos.i, this.holders.length - 1)];
    if (hd) this.el.scrollTop = hd.offsetTop + pos.frac * hd.offsetHeight;
    if (this.el.scrollWidth > this.el.clientWidth) this.el.scrollLeft = pos.left * (this.el.scrollWidth - this.el.clientWidth);
  }

  _trackPage() {
    if (!this.holders.length) return;
    const mid = this.el.scrollTop + this.el.clientHeight / 3;
    let n = 1;
    for (let i = 0; i < this.holders.length; i++) if (this.holders[i].offsetTop <= mid) n = i + 1;
    if (n !== this._lastPage) { this._lastPage = n; this.onPage(n, this.holders.length); }
  }

  async _render(holder) {
    if (holder._done) return;
    holder._done = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const vp = holder._vp;
    const canvas = h('canvas', { width: Math.floor(vp.width * dpr), height: Math.floor(vp.height * dpr) });
    canvas.style.width = vp.width + 'px';
    canvas.style.height = vp.height + 'px';
    holder.append(canvas);
    try {
      await holder._page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    } catch (e) {
      if (e?.name !== 'RenderingCancelledException') console.warn(e);
    }
  }

  clear() { this.io.disconnect(); this.el.replaceChildren(); try { this.task?.destroy(); } catch { /* ignore */ } this.task = null; this.pdf = null; this.pages = []; this.holders = []; }
}
