// Markdown for task notes: what the Mac app formats (headings, lists, `- [ ]` checklists, quotes,
// fenced and inline code, rules, bold, italic, strikethrough, links), rendered to safe HTML.
// Every piece of text is escaped first; only the tags made here reach the page.

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);

// Emphasis is matched with lazy patterns, slow on very long runs of * and _: a longer piece of a
// line shows as plain text instead.
const MAX_FORMATTED = 4000;
// Quotes nest by recursion; deeper ones show as text.
const MAX_QUOTE_DEPTH = 8;

function inline(text) {
  if (text.length > MAX_FORMATTED) return escapeHtml(text);
  return text
    .split(/(`[^`]+`)/)
    .map((part) => {
      if (part.length > 1 && part.startsWith("`") && part.endsWith("`")) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      let html = escapeHtml(part);
      const links = [];
      const keep = (anchor) => `\u0000${links.push(anchor) - 1}\u0000`;
      // Only web and mail links become links; anything else (javascript:, file:) stays text.
      html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label, url) =>
        /^(https?:\/\/|mailto:)/i.test(url) ? keep(`<a href="${url}" data-link>${label}</a>`) : whole,
      );
      html = html.replace(/(^|[\s(])((?:https?:\/\/|mailto:)[^\s<)]+)/g, (_, before, url) =>
        before + keep(`<a href="${url}" data-link>${url}</a>`),
      );
      html = html
        .replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`)
        .replace(/~~(.+?)~~/g, "<del>$1</del>")
        .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, "$1<em>$2</em>")
        .replace(/(^|[^_\w])_(?!\s)(.+?)_(?!\w)/g, "$1<em>$2</em>");
      return html.replace(/\u0000(\d+)\u0000/g, (_, index) => links[Number(index)]);
    })
    .join("");
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(?:\[( |x|X)\]\s+)?(.*)$/;

/** Renders `markdown` to HTML. Checkboxes carry `data-line`, the line to toggle with `toggleCheck`. */
export function renderMarkdown(markdown, depth = 0) {
  const lines = String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let paragraph = [];
  const flush = () => {
    if (paragraph.length) out.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^\s*```\s*([\w+#.-]*)\s*$/);
    if (fence) {
      flush();
      const code = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) code.push(lines[i]);
      const language = fence[1] ? `<span class="code-lang">${escapeHtml(fence[1])}</span>` : "";
      out.push(`<pre class="code">${language}<button class="code-copy" data-copy title="Copy">Copy</button><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flush();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      out.push("<hr>");
      continue;
    }
    if (/^\s*>/.test(line) && depth < MAX_QUOTE_DEPTH) {
      flush();
      const quote = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ""));
      i--;
      out.push(`<blockquote>${renderMarkdown(quote.join("\n"), depth + 1)}</blockquote>`);
      continue;
    }
    if (LIST_ITEM.test(line)) {
      flush();
      const ordered = /^\s*\d/.test(line);
      const items = [];
      for (; i < lines.length && LIST_ITEM.test(lines[i]); i++) {
        const [, indent, , check, text] = lines[i].match(LIST_ITEM);
        const depth = Math.floor(indent.replace(/\t/g, "    ").length / 2);
        const style = depth ? ` style="margin-left:${depth * 1.25}em"` : "";
        if (check !== undefined) {
          const done = check !== " ";
          items.push(
            `<li class="check${done ? " done" : ""}"${style}><input type="checkbox" data-line="${i}"${done ? " checked" : ""}><span>${inline(text)}</span></li>`,
          );
        } else {
          items.push(`<li${style}>${inline(text)}</li>`);
        }
      }
      i--;
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return out.join("");
}

/** The notes with the checkbox on line `index` ticked or cleared. */
export function toggleCheck(markdown, index) {
  const lines = String(markdown).replace(/\r\n?/g, "\n").split("\n");
  const line = lines[index];
  if (line === undefined) return markdown;
  lines[index] = line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[( |x|X)\]/, (_, bullet, mark) => `${bullet}[${mark === " " ? "x" : " "}]`);
  return lines.join("\n");
}
