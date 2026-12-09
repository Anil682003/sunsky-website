/**
 * The SEO page's Main Content (CMS → SEO Pages) as headings and paragraphs.
 *
 * The field is plain text and nothing is ever set as HTML. A blank line starts a new block; a
 * line that starts with "## " is a heading (H2), "### " a sub-heading (H3). Everything else is
 * a paragraph.
 */
export function contentBlocks(text) {
  const out = [];
  const blocks = String(text || '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    let para = [];
    const flush = () => {
      const t = para.join('\n').trim();
      if (t) out.push({ type: 'p', text: t });
      para = [];
    };
    for (const line of block.split('\n')) {
      const m = /^(#{2,3})\s+(.+)$/.exec(line.trim());
      if (m) {
        flush();
        out.push({ type: m[1].length === 2 ? 'h2' : 'h3', text: m[2].trim() });
      } else {
        para.push(line);
      }
    }
    flush();
  }
  return out;
}
