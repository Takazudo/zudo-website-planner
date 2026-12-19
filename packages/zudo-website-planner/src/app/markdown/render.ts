import { Marked, type Tokens } from "marked";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

const ALLOWED_SCHEMES = new Set(["http", "https", "mailto"]);

export interface SafeLink {
  href: string;
  external: boolean;
}

/**
 * Accepts http, https and mailto URLs and scheme-less relative or hash links.
 * Browsers drop ASCII whitespace and control characters while parsing a URL,
 * so they are removed before the scheme is checked ("java\tscript:" is javascript:).
 */
export function safeLink(raw: string | null | undefined): SafeLink | null {
  if (typeof raw !== "string") return null;
  const href = raw.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (!href) return null;
  // A backslash is a path separator in URL parsing ("/\evil.test" is protocol-relative).
  if (href.includes("\\")) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href);
  if (scheme) {
    const name = scheme[1]!.toLowerCase();
    if (!ALLOWED_SCHEMES.has(name)) return null;
    return { href, external: true };
  }
  // A colon before the first path, query or fragment delimiter is a scheme some parser may honor;
  // an "&" there is a character reference that could spell one ("javascript&#58;").
  const head = href.split(/[/?#]/, 1)[0]!;
  if (head.includes(":") || head.includes("&")) return null;
  return { href, external: href.startsWith("//") };
}

function renderLink(this: { parser: { parseInline(tokens: Tokens.Generic[]): string } }, token: Tokens.Link): string {
  const label = token.tokens?.length ? this.parser.parseInline(token.tokens) : escapeHtml(token.text);
  const link = safeLink(token.href);
  if (!link) return label;
  const title = token.title ? ' title="' + escapeHtml(token.title) + '"' : "";
  const target = link.external && !/^mailto:/i.test(link.href) ? ' target="_blank" rel="noopener noreferrer"' : "";
  return '<a href="' + escapeHtml(link.href) + '"' + title + target + ">" + label + "</a>";
}

const marked = new Marked({
  gfm: true,
  breaks: false,
  async: false,
  renderer: {
    // Raw HTML in a note is shown as text, never interpreted.
    html: ({ text }) => escapeHtml(text),
    link: renderLink,
    // Images are never fetched: only their alternative text is shown.
    image: ({ text }) => escapeHtml(text),
    checkbox: ({ checked }) => '<input type="checkbox" disabled=""' + (checked ? ' checked=""' : "") + "> ",
  },
});

/** Renders untrusted Markdown to an HTML string that is safe to insert into the page. */
export function renderMarkdown(text: string | null | undefined): string {
  if (!text) return "";
  return marked.parse(text, { async: false }) as string;
}
