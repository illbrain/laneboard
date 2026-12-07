// The notes editor (#3): Markdown edited in place, like Obsidian's Live Preview. Lines with the
// cursor show their Markdown; every other line shows formatted, with the marks (#, **, `, the
// link's address) hidden, bullets drawn, and checkboxes that tick with a click. Without focus the
// whole note shows formatted. Built on CodeMirror (desktop/ui/vendor/codemirror.js), which gives
// typing, undo, paste, and IME input their normal behavior.
//
// The editor only shows the text differently: what is saved is the plain Markdown, as before.

import {
  Decoration,
  EditorSelection,
  EditorState,
  EditorView,
  GFM,
  Language,
  LanguageSupport,
  ViewPlugin,
  WidgetType,
  defaultKeymap,
  defineLanguageFacet,
  history,
  historyKeymap,
  indentWithTab,
  keymap,
  markdownParser,
  placeholder,
  syntaxTree,
} from "./vendor/codemirror.js";

const markdown = new LanguageSupport(new Language(defineLanguageFacet(), markdownParser.configure(GFM), [], "markdown"));

// Only web and mail links open, as in markdown.js.
const OPENS = /^(https?:\/\/|mailto:)/i;

class Bullet extends WidgetType {
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-bullet";
    span.textContent = "•";
    return span;
  }
  eq() {
    return true;
  }
}

class Checkbox extends WidgetType {
  constructor(checked) {
    super();
    this.checked = checked;
  }
  eq(other) {
    return other.checked === this.checked;
  }
  toDOM() {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-check";
    box.checked = this.checked;
    box.tabIndex = -1;
    return box;
  }
  ignoreEvent() {
    return false;
  }
}

class CodeHead extends WidgetType {
  constructor(language, code) {
    super();
    this.language = language;
    this.code = code;
  }
  eq(other) {
    return other.language === this.language && other.code === this.code;
  }
  toDOM() {
    const head = document.createElement("span");
    head.className = "cm-code-head";
    const language = document.createElement("span");
    language.className = "cm-code-lang";
    language.textContent = this.language;
    const copy = document.createElement("button");
    copy.className = "cm-code-copy";
    copy.textContent = "Copy";
    copy.title = "Copy";
    copy.dataset.code = this.code;
    head.append(language, copy);
    return head;
  }
  ignoreEvent() {
    return false;
  }
}

const hide = Decoration.replace({});
const mark = (className, attributes) => Decoration.mark({ class: className, attributes });
const line = (className) => Decoration.line({ class: className });

/** The line numbers the cursor or selection touches, while the editor has focus. */
function activeLines(view) {
  const lines = new Set();
  if (!view.hasFocus) return lines;
  for (const range of view.state.selection.ranges) {
    const first = view.state.doc.lineAt(range.from).number;
    const last = view.state.doc.lineAt(range.to).number;
    for (let n = first; n <= last; n++) lines.add(n);
  }
  return lines;
}

function decorations(view) {
  const { state } = view;
  const doc = state.doc;
  const active = activeLines(view);
  const isActive = (from, to = from) => {
    const first = doc.lineAt(from).number;
    const last = doc.lineAt(to).number;
    for (let n = first; n <= last; n++) if (active.has(n)) return true;
    return false;
  };
  const out = [];
  const lineClass = (from, to, className) => {
    for (let pos = from; pos <= to; ) {
      const l = doc.lineAt(pos);
      out.push(line(className).range(l.from));
      pos = l.to + 1;
    }
  };

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const name = node.name;
        const heading = /^ATXHeading(\d)$/.exec(name);
        if (heading) {
          lineClass(node.from, node.from, `cm-h${heading[1]}`);
          return;
        }
        switch (name) {
          case "HeaderMark": {
            if (!isActive(node.from)) {
              // The mark and the space after it.
              const end = doc.sliceString(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
              if (node.node.parent?.name.startsWith("ATXHeading")) out.push(hide.range(node.from, end));
            }
            return;
          }
          case "StrongEmphasis":
            out.push(mark("cm-strong").range(node.from, node.to));
            return;
          case "Emphasis":
            out.push(mark("cm-em").range(node.from, node.to));
            return;
          case "Strikethrough":
            out.push(mark("cm-del").range(node.from, node.to));
            return;
          case "InlineCode":
            out.push(mark("cm-inline-code").range(node.from, node.to));
            return;
          case "EmphasisMark":
          case "StrikethroughMark":
            if (!isActive(node.from)) out.push(hide.range(node.from, node.to));
            return;
          case "CodeMark":
            if (node.node.parent?.name === "InlineCode" && !isActive(node.from)) out.push(hide.range(node.from, node.to));
            return;
          case "Link":
          case "Autolink": {
            const url = node.node.getChild("URL");
            const href = url ? doc.sliceString(url.from, url.to) : "";
            if (!OPENS.test(href)) return;
            const marks = node.node.getChildren("LinkMark");
            if (isActive(node.from, node.to) || !marks.length) {
              out.push(mark("cm-link-source").range(node.from, node.to));
              return false;
            }
            if (name === "Autolink") {
              out.push(hide.range(node.from, node.from + 1), hide.range(node.to - 1, node.to));
              out.push(mark("cm-link", { "data-href": href }).range(node.from + 1, node.to - 1));
              return false;
            }
            // [label](address): the label shows as the link, the rest hides.
            const close = marks.find((m) => doc.sliceString(m.from, m.to) === "]");
            if (!close) return;
            out.push(hide.range(node.from, node.from + 1));
            out.push(mark("cm-link", { "data-href": href }).range(node.from + 1, close.from));
            out.push(hide.range(close.from, node.to));
            return false;
          }
          case "URL": {
            // A bare address in the text.
            const parent = node.node.parent?.name;
            if (parent === "Link" || parent === "Autolink" || parent === "Image") return;
            const href = doc.sliceString(node.from, node.to);
            if (OPENS.test(href)) {
              out.push((isActive(node.from) ? mark("cm-link-source") : mark("cm-link", { "data-href": href })).range(node.from, node.to));
            }
            return;
          }
          case "Blockquote":
            lineClass(node.from, node.to, "cm-quote");
            return;
          case "QuoteMark":
            if (!isActive(node.from)) {
              const end = doc.sliceString(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
              out.push(hide.range(node.from, end));
            }
            return;
          case "HorizontalRule":
            if (!isActive(node.from)) {
              lineClass(node.from, node.from, "cm-hr");
              out.push(hide.range(node.from, node.to));
            }
            return;
          case "FencedCode": {
            const first = doc.lineAt(node.from);
            const last = doc.lineAt(node.to);
            lineClass(node.from, node.to, "cm-code-block");
            out.push(line("cm-code-first").range(first.from), line("cm-code-last").range(last.from));
            if (!isActive(node.from, node.to)) {
              const info = node.node.getChild("CodeInfo");
              const language = info ? doc.sliceString(info.from, info.to) : "";
              const text = node.node.getChild("CodeText");
              const code = text ? doc.sliceString(text.from, text.to) : "";
              out.push(Decoration.replace({ widget: new CodeHead(language, code) }).range(first.from, first.to));
              const closing = node.node.lastChild;
              if (last.number !== first.number && closing?.name === "CodeMark") out.push(hide.range(last.from, last.to));
            }
            return false;
          }
          case "ListItem": {
            const listMark = node.node.getChild("ListMark");
            if (!listMark || isActive(node.from)) return;
            const task = node.node.getChild("Task");
            const marker = task?.getChild("TaskMarker");
            if (marker) {
              const checked = /x/i.test(doc.sliceString(marker.from, marker.to));
              out.push(Decoration.replace({ widget: new Checkbox(checked) }).range(listMark.from, marker.to));
              const text = marker.to + (doc.sliceString(marker.to, task.to).length - doc.sliceString(marker.to, task.to).trimStart().length);
              if (checked && text < task.to) out.push(mark("cm-done").range(text, task.to));
            } else if (node.node.parent?.name === "BulletList") {
              out.push(Decoration.replace({ widget: new Bullet() }).range(listMark.from, listMark.to));
            }
            return;
          }
        }
      },
    });
  }
  return Decoration.set(out, true);
}

const livePreview = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = decorations(view);
    }
    update(update) {
      if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged) {
        this.decorations = decorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/** Puts `before` and `after` around the selection (Ctrl+B, Ctrl+I). */
function wrap(before, after = before) {
  return (view) => {
    view.dispatch(
      view.state.changeByRange((range) => ({
        changes: [
          { from: range.from, insert: before },
          { from: range.to, insert: after },
        ],
        range: EditorSelection.range(range.from + before.length, range.to + before.length),
      })),
    );
    view.focus();
    return true;
  };
}

// What a line starts with: indent, then a heading mark, a checklist item, a bullet, or a number.
const PREFIX = /^(\s*)(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;

/**
 * Starts every line the selection touches with `mark` ("## ", "- ", "- [ ] "), replacing a
 * heading, bullet, number, or checkbox it had; when all of them already have it, takes it off.
 */
function linePrefix(mark, kind) {
  return (view) => {
    const { state } = view;
    const lines = [];
    for (const range of state.selection.ranges) {
      for (let pos = range.from; pos <= range.to; ) {
        const l = state.doc.lineAt(pos);
        if (!lines.some((seen) => seen.from === l.from)) lines.push(l);
        pos = l.to + 1;
      }
    }
    const has = (text) => kind.test(text.slice(PREFIX.exec(text)[1].length));
    const off = lines.every((l) => has(l.text));
    const changes = lines.map((l) => {
      const [whole, indent] = PREFIX.exec(l.text);
      // Blank lines in a selection of several stay blank.
      if (!off && lines.length > 1 && !l.text.trim()) return { from: l.from, insert: "" };
      return { from: l.from + indent.length, to: l.from + whole.length, insert: off ? "" : mark };
    });
    view.dispatch(state.update({ changes, scrollIntoView: true }));
    view.focus();
    return true;
  };
}

/** The editor's formatting commands, for the bar above it and its keys. */
export const format = {
  heading: linePrefix("## ", /^#{1,6}\s/),
  bold: wrap("**"),
  italic: wrap("*"),
  code: wrap("`"),
  list: linePrefix("- ", /^[-*+]\s+(?!\[[ xX]\])/),
  checklist: linePrefix("- [ ] ", /^[-*+]\s+\[[ xX]\]/),
  link: (view) => {
    // [selection](https://), with the address selected to type over.
    const range = view.state.selection.main;
    const label = view.state.sliceDoc(range.from, range.to) || "link";
    const insert = `[${label}](https://)`;
    const start = range.from + label.length + 3;
    view.dispatch({ changes: { from: range.from, to: range.to, insert }, selection: { anchor: start, head: start + 8 } });
    view.focus();
    return true;
  },
};

const LIST_LINE = /^(\s*)([-*+]|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?(.*)$/;

/** Return in a list item starts the next item; in an empty one it ends the list. */
function continueList(view) {
  const { state } = view;
  const range = state.selection.main;
  if (!range.empty) return false;
  const current = state.doc.lineAt(range.head);
  const match = LIST_LINE.exec(current.text);
  if (!match || range.head < current.from + current.text.length - match[7].length) return false;
  const [, indent, bullet, number, delimiter, space, task, text] = match;
  if (!text.trim()) {
    view.dispatch({ changes: { from: current.from, to: current.to, insert: "" } });
    return true;
  }
  const next = number ? `${Number(number) + 1}${delimiter}` : bullet;
  const insert = `\n${indent}${next}${space}${task ? "[ ] " : ""}`;
  view.dispatch({ changes: { from: range.head, insert }, selection: { anchor: range.head + insert.length }, scrollIntoView: true });
  return true;
}

/** Ticks or clears the checkbox at `pos` (the replaced range starts at the list mark). */
function toggleTaskAt(view, pos) {
  const l = view.state.doc.lineAt(pos);
  const match = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])\]/.exec(l.text);
  if (!match) return;
  const at = l.from + match[1].length;
  view.dispatch({ changes: { from: at, to: at + 1, insert: match[2] === " " ? "x" : " " } });
}

/**
 * An editor in `parent` holding `text`. `onChange(text)` after every edit, `onBlur()` when focus
 * leaves, `openLink(url)` for a clicked link, `copy(text)` for a code block's Copy button.
 */
export function notesEditor(parent, text, { onChange, onBlur, openLink, copy, label = "Notes" }) {
  // Escape is the app's: it leaves the editor (see the keydown handler in app.js).
  return new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [
        history(),
        keymap.of([
          { key: "Mod-b", run: format.bold },
          { key: "Mod-i", run: format.italic },
          { key: "Mod-Shift-8", run: format.list },
          { key: "Mod-Shift-9", run: format.checklist },
          { key: "Enter", run: continueList },
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        markdown,
        livePreview,
        placeholder("Add notes…"),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: "true", "aria-label": label }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange(update.state.doc.toString());
          if (update.focusChanged && !update.view.hasFocus) onBlur?.();
        }),
        EditorView.domEventHandlers({
          mousedown(event, view) {
            const target = event.target;
            if (target.matches?.("input.cm-check")) {
              event.preventDefault();
              toggleTaskAt(view, view.posAtDOM(target));
              return true;
            }
            if (target.matches?.("button.cm-code-copy")) {
              event.preventDefault();
              copy(target.dataset.code);
              return true;
            }
            const link = target.closest?.("[data-href]");
            if (link && !event.shiftKey) {
              event.preventDefault();
              openLink(link.dataset.href);
              return true;
            }
            return false;
          },
        }),
      ],
    }),
  });
}
