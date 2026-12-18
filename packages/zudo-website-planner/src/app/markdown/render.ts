/** Renders untrusted Markdown to safe HTML (task E). Placeholder: escaped text only. */
export function renderMarkdown(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
