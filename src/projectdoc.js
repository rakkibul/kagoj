import * as Y from 'yjs';

/*
 A project is one Y.Doc:
   files    : Y.Map<path, Y.Text>                    text files (.tex, .bib, ...)
   assets   : Y.Map<path, {id, size, type}>          binary files; bytes are stored separately by the backend
   settings : Y.Map  { main, compiler }
*/

export function buildDoc(files = {}, settings = {}) {
  const doc = new Y.Doc();
  doc.transact(() => {
    const map = doc.getMap('files');
    for (const [path, text] of Object.entries(files)) map.set(path, new Y.Text(text));
    const s = doc.getMap('settings');
    const tex = Object.keys(files).filter((p) => p.endsWith('.tex'));
    const main = settings.main
      || (files['main.tex'] != null && /\\documentclass/.test(files['main.tex']) ? 'main.tex' : null)
      || tex.find((p) => /\\documentclass/.test(files[p]))
      || tex[0] || 'main.tex';
    s.set('main', main);
    s.set('compiler', settings.compiler || guessCompiler(files));
  });
  return doc;
}

export function guessCompiler(files) {
  const all = Object.values(files).join('\n');
  return /\\usepackage(\[[^\]]*\])?\{(fontspec|polyglossia|unicode-math)\}/.test(all) ? 'xelatex' : 'pdflatex';
}

export const filesMap = (doc) => doc.getMap('files');
export const assetsMap = (doc) => doc.getMap('assets');
export const settingsMap = (doc) => doc.getMap('settings');

export function listPaths(doc) {
  return [...filesMap(doc).keys(), ...assetsMap(doc).keys()].sort((a, b) => {
    const da = a.includes('/'), db = b.includes('/');
    if (da !== db) return da ? 1 : -1;
    return a.localeCompare(b);
  });
}

export const randomId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
