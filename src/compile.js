import { toB64 } from './util.js';

/*
 Two ways to compile:
  cloud   — free public LaTeX-on-HTTP service (latex.ytotech.com). Full TeX Live, nothing to download.
  device  — BusyTeX (TeX Live 2026 as WebAssembly) runs inside the browser. One-time ~125 MB download,
            then works offline with no limits.
 files: [{path, text?|bytes?}]
 Result: {ok, pdf?: Uint8Array, log, errors:[{file,line,message,level}]}
*/

const CLOUD_URL = 'https://latex.ytotech.com/builds/sync';
const CLOUD_COMPILER = { pdflatex: 'pdflatex', xelatex: 'xelatex', lualatex: 'lualatex' };

export async function compile({ engine, files, main, compiler, onProgress, signal }) {
  let res;
  if (engine === 'device') {
    res = await compileDevice({ files, main, compiler, onProgress });
    // The offline engine carries the basic package set. If a package is missing, use the cloud instead.
    const missing = !res.ok && (res.log || '').match(/File `([^']+\.(?:sty|cls))' not found/);
    if (missing && navigator.onLine !== false) {
      res = await compileCloud({ files, main, compiler, signal });
      res.fallback = missing[1];
    }
  } else {
    res = await compileCloud({ files, main, compiler, signal });
  }
  res.errors = parseLog(res.log || '', main);
  if (!res.ok && !res.errors.some((e) => e.level === 'error') && res.log) res.errors.unshift({ level: 'error', file: main, line: null, message: firstErrorLine(res.log) });
  return res;
}

async function compileCloud({ files, main, compiler, signal }) {
  const resources = files.map((f) => {
    const r = { path: f.path };
    if (f.path === main) r.main = true;
    if (f.text != null) r.content = f.text; else r.file = toB64(f.bytes);
    return r;
  });
  const body = {
    compiler: CLOUD_COMPILER[compiler] || 'pdflatex',
    resources,
    options: { compiler: { halt_on_error: true }, response: { log_files_on_failure: true } },
  };
  let resp;
  try {
    resp = await fetch(CLOUD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    return { ok: false, log: `Could not reach the cloud compiler (${e.message}).\nCheck your internet connection, or switch to "On this device" in Settings.` };
  }
  const type = resp.headers.get('content-type') || '';
  if (resp.ok && type.includes('pdf')) return { ok: true, pdf: new Uint8Array(await resp.arrayBuffer()), log: '' };
  let data = null;
  try { data = await resp.json(); } catch { /* not json */ }
  if (resp.status === 429) return { ok: false, log: 'The cloud compiler is busy (too many requests). Wait a moment and compile again, or switch to "On this device" in Settings.' };
  const log = data?.log_files ? Object.values(data.log_files).join('\n') : (data?.error ? `${data.error}: ${data.message || ''}` : `Compile failed (HTTP ${resp.status}).`);
  return { ok: false, log: log.replaceAll('__main_document__.tex', main).replaceAll('__main_document__', main.replace(/\.tex$/, '')) };
}

/* ------------------------------------------------------------ on-device engine */

let runnerPromise = null;
const BASE = new URL('./busytex', document.baseURI).href.replace(/\/$/, '');

export async function deviceEngineCached() {
  try {
    const { isPackageCached } = await import('texlyre-busytex');
    return await isPackageCached(`${BASE}/texlive-basic.js`);
  } catch { return false; }
}

function getRunner(onProgress) {
  if (!runnerPromise) {
    runnerPromise = (async () => {
      const { BusyTexRunner } = await import('texlyre-busytex');
      const runner = new BusyTexRunner({
        busytexBasePath: BASE,
        preloadDataPackages: [`${BASE}/texlive-basic.js`],
        catalogDataPackages: [`${BASE}/texlive-basic.js`],
        engineMode: 'combined',
        onDownloadProgress: (p) => onProgress?.(p),
      });
      await runner.initialize(true);
      return runner;
    })().catch((e) => { runnerPromise = null; throw e; });
  }
  return runnerPromise;
}

async function compileDevice({ files, main, compiler, onProgress }) {
  let runner;
  try {
    runner = await getRunner(onProgress);
  } catch (e) {
    return { ok: false, log: `The on-device engine could not start: ${e.message}` };
  }
  const mod = await import('texlyre-busytex');
  const Tool = compiler === 'xelatex' ? mod.XeLatex : compiler === 'lualatex' ? mod.LuaLatex : mod.PdfLatex;
  const mainFile = files.find((f) => f.path === main);
  const others = files.filter((f) => f.path !== main).map((f) => ({ path: f.path, content: f.text != null ? f.text : f.bytes }));
  const allText = files.filter((f) => f.text != null).map((f) => f.text).join('\n');
  const result = await new Tool(runner).compile({
    input: mainFile?.text || '',
    mainTexPath: main,
    additionalFiles: others,
    bibtex: /\\bibliography\{/.test(allText) && files.some((f) => f.path.endsWith('.bib')),
    makeindex: /\\makeindex/.test(allText),
    rerun: true,
  });
  const log = (result.logs?.length ? result.logs.map((l) => l.log || l.stdout || '').join('\n') : '') || result.log || '';
  return { ok: !!(result.success && result.pdf), pdf: result.pdf, log };
}

/* ------------------------------------------------------------ log parsing */

export function parseLog(log, main) {
  const out = [];
  const seen = new Set();
  const add = (e) => { const k = `${e.level}|${e.file}|${e.line}|${e.message}`; if (!seen.has(k)) { seen.add(k); out.push(e); } };
  const lines = log.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m = l.match(/^(?:\.\/)?([^\s:()]+\.(?:tex|sty|cls|bib|ltx)):(\d+):\s*(.*)$/);
    if (m) {
      let msg = m[3];
      if (lines[i + 1]?.startsWith('l.')) msg += ' — ' + lines[i + 1].replace(/^l\.\d+\s*/, '').trim();
      add({ level: 'error', file: m[1].replace('__main_document__.tex', main), line: +m[2], message: msg.trim() });
      continue;
    }
    if (l.startsWith('! ')) {
      const near = lines.slice(i + 1, i + 8).find((x) => /^l\.\d+/.test(x));
      add({ level: 'error', file: main, line: near ? +near.match(/^l\.(\d+)/)[1] : null, message: l.slice(2).trim() });
      continue;
    }
    m = l.match(/^(?:LaTeX|Package \w+) Warning: (.*?)(?: on input line (\d+))?\.?$/);
    if (m) add({ level: 'warning', file: main, line: m[2] ? +m[2] : null, message: m[1] });
  }
  const noise = /Fatal error occurred|no output PDF file produced|Shell escape feature is not enabled|Emergency stop/i;
  const clean = out.filter((e) => !noise.test(e.message));
  return clean.filter((e) => e.level === 'error').concat(clean.filter((e) => e.level === 'warning').slice(0, 30));
}

const firstErrorLine = (log) => log.split('\n').find((l) => /error|failed|could not/i.test(l))?.trim() || log.trim().split('\n')[0];
