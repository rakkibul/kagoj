import * as Y from 'yjs';
import { EditorState, Compartment, EditorSelection } from '@codemirror/state';
import {
  EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars, drawSelection, dropCursor,
  rectangularSelection, crosshairCursor, highlightActiveLine,
} from '@codemirror/view';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { StreamLanguage, HighlightStyle, syntaxHighlighting, indentOnInput, bracketMatching, foldGutter, foldKeymap } from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap, snippetCompletion } from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';

const COMMANDS = [
  'section', 'subsection', 'subsubsection', 'paragraph', 'chapter', 'part', 'textbf', 'textit', 'emph', 'underline',
  'texttt', 'textsc', 'cite', 'citep', 'citet', 'ref', 'eqref', 'label', 'caption', 'includegraphics', 'usepackage',
  'documentclass', 'item', 'frac', 'sqrt', 'sum', 'int', 'prod', 'lim', 'infty', 'alpha', 'beta', 'gamma', 'delta',
  'epsilon', 'theta', 'lambda', 'mu', 'pi', 'sigma', 'phi', 'omega', 'partial', 'nabla', 'cdot', 'times', 'leq', 'geq',
  'neq', 'approx', 'mathbb', 'mathcal', 'mathrm', 'mathbf', 'left', 'right', 'hline', 'toprule', 'midrule', 'bottomrule',
  'maketitle', 'tableofcontents', 'title', 'author', 'date', 'today', 'footnote', 'url', 'href', 'newcommand',
  'renewcommand', 'input', 'include', 'bibliography', 'bibliographystyle', 'printbibliography', 'centering', 'vspace',
  'hspace', 'newpage', 'clearpage', 'noindent', 'small', 'large', 'Large', 'LARGE', 'huge', 'Huge', 'textwidth', 'linewidth',
];
const ENVS = ['itemize', 'enumerate', 'description', 'equation', 'equation*', 'align', 'align*', 'figure', 'table', 'tabular',
  'center', 'abstract', 'document', 'frame', 'proof', 'theorem', 'lemma', 'verbatim', 'minipage', 'quote', 'cases', 'matrix', 'pmatrix', 'bmatrix'];

function latexCompletions(ctx) {
  const w = ctx.matchBefore(/\\[a-zA-Z]*/);
  if (!w || (w.from === w.to && !ctx.explicit)) return null;
  const opts = [
    ...ENVS.map((e) => snippetCompletion(`\\begin{${e}}\n\t\${}\n\\end{${e}}`, { label: `\\begin{${e}}`, type: 'keyword' })),
    snippetCompletion('\\begin{${env}}\n\t${}\n\\end{${env}}', { label: '\\begin', type: 'keyword' }),
    snippetCompletion('\\frac{${num}}{${den}}', { label: '\\frac', type: 'function' }),
    snippetCompletion('\\includegraphics[width=${0.8}\\linewidth]{${file}}', { label: '\\includegraphics', type: 'function' }),
    ...COMMANDS.filter((c) => c !== 'frac' && c !== 'includegraphics').map((c) => ({ label: '\\' + c, type: 'function' })),
  ];
  return { from: w.from, options: opts, validFor: /^\\[a-zA-Z{}*]*$/ };
}

// Colours come from CSS variables so light and dark mode both read well.
const highlight = HighlightStyle.define([
  { tag: [t.tagName, t.keyword], color: 'var(--hl-cmd)' },
  { tag: [t.bracket], color: 'var(--hl-bracket)' },
  { tag: [t.atom, t.number], color: 'var(--hl-math)' },
  { tag: [t.variableName, t.string], color: 'var(--hl-arg)' },
  { tag: [t.comment], color: 'var(--hl-comment)', fontStyle: 'italic' },
  { tag: [t.heading, t.strong], fontWeight: '700' },
  { tag: [t.invalid], color: 'var(--danger)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--editor-bg)', color: 'var(--text)' },
  '.cm-scroller': { fontFamily: 'ui-monospace, "Cascadia Code", "JetBrains Mono", Menlo, Consolas, monospace' },
  '.cm-gutters': { backgroundColor: 'var(--editor-gutter)', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'var(--editor-active)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--editor-active)' },
  '.cm-content': { caretColor: 'var(--accent)' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '.cm-ySelectionInfo': { fontFamily: 'system-ui, sans-serif', fontSize: '11px', opacity: 1, padding: '1px 4px', borderRadius: '3px 3px 3px 0', top: '-1.2em' },
  '.cm-panels': { backgroundColor: 'var(--surface-2)', color: 'var(--text)' },
  '.cm-panels input, .cm-panels button': { fontSize: '13px' },
});

export const DEFAULT_OPTIONS = { fontSize: 14, lineHeight: 'normal', autocomplete: true, closeBrackets: true };
const LINE_HEIGHT = { compact: '1.35', normal: '1.55', wide: '1.8' };

function optionExtensions(o) {
  return [
    EditorView.theme({ '&': { fontSize: o.fontSize + 'px' }, '.cm-scroller': { lineHeight: LINE_HEIGHT[o.lineHeight] || '1.55' } }),
    o.autocomplete ? autocompletion({ override: [latexCompletions] }) : [],
    o.closeBrackets ? closeBrackets() : [],
  ];
}

/** The code editor. setFile(ytext|null, awareness) switches the shown file; edits sync through Yjs. */
export function createEditor(parent, { onSave, options = DEFAULT_OPTIONS, onChange }) {
  const collab = new Compartment();
  const opts = new Compartment();
  const editable = new Compartment();
  let current = { ...DEFAULT_OPTIONS, ...options };
  const base = () => [
    lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), foldGutter(), drawSelection(), dropCursor(),
    EditorState.allowMultipleSelections.of(true), indentOnInput(), bracketMatching(), rectangularSelection(), crosshairCursor(),
    highlightActiveLine(), highlightSelectionMatches(),
    StreamLanguage.define(stex), syntaxHighlighting(highlight), EditorView.lineWrapping,
    keymap.of([
      { key: 'Mod-s', preventDefault: true, run: () => { onSave?.(); return true; } },
      { key: 'Mod-Enter', preventDefault: true, run: () => { onSave?.(); return true; } },
      { key: 'Mod-b', run: (v) => wrap(v, '\\textbf{', '}') },
      { key: 'Mod-i', run: (v) => wrap(v, '\\textit{', '}') },
      ...yUndoManagerKeymap, ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...foldKeymap, ...completionKeymap, indentWithTab,
    ]),
    theme,
    EditorView.updateListener.of((u) => { if (u.docChanged || u.selectionSet) onChange?.(u); }),
  ];
  const view = new EditorView({ parent, state: EditorState.create({ doc: '', extensions: [...base(), opts.of(optionExtensions(current)), collab.of([]), editable.of(EditorState.readOnly.of(true))] }) });
  let undo = null;

  return {
    view,
    get undoManager() { return undo; },
    setFile(ytext, awareness) {
      undo?.destroy();
      undo = ytext ? new Y.UndoManager(ytext) : null;
      view.setState(EditorState.create({
        doc: ytext ? ytext.toString() : '',
        extensions: [...base(), opts.of(optionExtensions(current)), collab.of(ytext ? yCollab(ytext, awareness, { undoManager: undo }) : []), editable.of(EditorState.readOnly.of(!ytext))],
      }));
    },
    setOptions(o) {
      current = { ...current, ...o };
      view.dispatch({ effects: opts.reconfigure(optionExtensions(current)) });
    },
    goto(line) {
      const doc = view.state.doc;
      const l = doc.line(Math.min(Math.max(1, line), doc.lines));
      view.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) });
      view.focus();
    },
    command(name, arg) { return COMMANDS_TOOLBAR[name]?.(view, arg, undo); },
    destroy() { undo?.destroy(); view.destroy(); },
  };
}

/* ---------------- toolbar commands */

function wrap(view, before, after) {
  const changes = view.state.changeByRange((r) => ({
    changes: [{ from: r.from, insert: before }, { from: r.to, insert: after }],
    range: r.empty ? EditorSelection.cursor(r.from + before.length) : EditorSelection.range(r.from + before.length, r.to + before.length),
  }));
  view.dispatch(changes, { scrollIntoView: true, userEvent: 'input' });
  view.focus();
  return true;
}

function insertBlock(view, text, cursorMarker = '|') {
  const { from } = view.state.selection.main;
  const line = view.state.doc.lineAt(from);
  const atStart = from === line.from && !line.text.trim();
  const pre = atStart ? '' : '\n';
  const at = text.indexOf(cursorMarker);
  const clean = text.replace(cursorMarker, '');
  const insertAt = atStart ? line.from : line.to;
  view.dispatch({ changes: { from: insertAt, insert: pre + clean + '\n' }, selection: { anchor: insertAt + pre.length + (at < 0 ? clean.length : at) }, scrollIntoView: true, userEvent: 'input' });
  view.focus();
  return true;
}

const SECTION_CMDS = ['section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph', 'chapter', 'part'];

function setHeading(view, level) {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  let text = line.text;
  const m = text.match(new RegExp(`^(\\s*)\\\\(${SECTION_CMDS.join('|')})\\*?\\{(.*)\\}\\s*$`));
  const indent = m ? m[1] : text.match(/^\s*/)[0];
  const inner = m ? m[3] : text.trim();
  const next = level === 'normal' ? indent + inner : `${indent}\\${level}{${inner}}`;
  view.dispatch({ changes: { from: line.from, to: line.to, insert: next }, selection: { anchor: line.from + next.length - (level === 'normal' ? 0 : 1) }, userEvent: 'input' });
  view.focus();
  return true;
}

export function currentHeading(state) {
  const line = state.doc.lineAt(state.selection.main.head).text;
  const m = line.match(new RegExp(`^\\s*\\\\(${SECTION_CMDS.join('|')})\\*?\\{`));
  return m ? m[1] : 'normal';
}

const COMMANDS_TOOLBAR = {
  undo: (_v, _a, undo) => { undo?.undo(); return true; },
  redo: (_v, _a, undo) => { undo?.redo(); return true; },
  heading: (v, level) => setHeading(v, level),
  bold: (v) => wrap(v, '\\textbf{', '}'),
  italic: (v) => wrap(v, '\\textit{', '}'),
  math: (v) => wrap(v, '$', '$'),
  displayMath: (v) => insertBlock(v, '\\[\n\t|\n\\]'),
  link: (v) => wrap(v, '\\href{https://}{', '}'),
  ref: (v) => wrap(v, '\\ref{', '}'),
  cite: (v) => wrap(v, '\\cite{', '}'),
  figure: (v) => insertBlock(v, '\\begin{figure}[h]\n\t\\centering\n\t\\includegraphics[width=0.8\\linewidth]{|}\n\t\\caption{Caption}\n\t\\label{fig:label}\n\\end{figure}'),
  table: (v, size = [3, 3]) => {
    const [rows, cols] = size;
    const row = Array(cols).fill('').map((_, i) => (i === 0 ? '|' : '')).join(' & ');
    const body = Array(rows).fill(0).map((_, r) => '\t\t' + (r === 0 ? row : Array(cols).fill('').join(' & ')) + ' \\\\').join('\n');
    return insertBlock(v, `\\begin{table}[h]\n\t\\centering\n\t\\begin{tabular}{${'c'.repeat(cols)}}\n${body}\n\t\\end{tabular}\n\t\\caption{Caption}\n\t\\label{tab:label}\n\\end{table}`);
  },
  bullets: (v) => insertBlock(v, '\\begin{itemize}\n\t\\item |\n\\end{itemize}'),
  numbered: (v) => insertBlock(v, '\\begin{enumerate}\n\t\\item |\n\\end{enumerate}'),
  comment: (v) => {
    const { state } = v;
    const lines = new Set();
    for (const r of state.selection.ranges) for (let p = state.doc.lineAt(r.from).number; p <= state.doc.lineAt(r.to).number; p++) lines.add(p);
    const ls = [...lines].map((n) => state.doc.line(n));
    const allCommented = ls.every((l) => /^\s*%/.test(l.text) || !l.text.trim());
    v.dispatch({ changes: ls.map((l) => {
      if (allCommented) { const i = l.text.indexOf('%'); return i < 0 ? [] : { from: l.from + i, to: l.from + i + (l.text[i + 1] === ' ' ? 2 : 1) }; }
      return { from: l.from, insert: '% ' };
    }).flat(), userEvent: 'input' });
    v.focus();
    return true;
  },
  search: (v) => { openSearchPanel(v); return true; },
};

/** Section outline of a LaTeX source: [{level, title, line}] */
export function outline(text) {
  const levels = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, subparagraph: 6 };
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^[^%]*?\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\*?(?:\[[^\]]*\])?\{([^}]*)\}/);
    if (m) out.push({ level: levels[m[1]], title: m[2].trim() || '(untitled)', line: i + 1 });
  }
  return out;
}
