// What notes-editor.js takes from CodeMirror. The Markdown language is made from @lezer/markdown
// directly, not @codemirror/lang-markdown, which would pull in HTML, CSS, and JavaScript support.
export { EditorState, EditorSelection, RangeSetBuilder } from "@codemirror/state";
export { EditorView, Decoration, ViewPlugin, WidgetType, keymap, placeholder, drawSelection } from "@codemirror/view";
export { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
export { Language, LanguageSupport, defineLanguageFacet, syntaxTree, ensureSyntaxTree } from "@codemirror/language";
export { parser as markdownParser, GFM } from "@lezer/markdown";
