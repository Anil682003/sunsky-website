/**
 * The SEO page's Main Content (CMS → SEO Pages) as headings, paragraphs and bullet lists.
 *
 * The field is plain text and nothing is ever set as HTML. A blank line starts a new block; a
 * line that starts with "## " is a heading (H2), "### " a sub-heading (H3), "- " or "* " a bullet
 * (consecutive bullets are one list). Everything else is a paragraph.
 *
 * Inside any of them `[text](/path)` is a link (inlineParts, Levent 16 Dec 2026).
 */
export function contentBlocks(text) {
  const out = [];
  const blocks = String(text || '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    let para = [];
    let list = null;
    const flush = () => {
      const t = para.join('\n').trim();
      if (t) out.push({ type: 'p', text: t });
      para = [];
      if (list?.length) out.push({ type: 'ul', items: list });
      list = null;
    };
    for (const line of block.split('\n')) {
      const trimmed = line.trim();
      const h = /^(#{2,3})\s+(.+)$/.exec(trimmed);
      const li = /^[-*]\s+(.+)$/.exec(trimmed);
      if (h) {
        flush();
        out.push({ type: h[1].length === 2 ? 'h2' : 'h3', text: h[2].trim() });
      } else if (li) {
        // A bullet ends the paragraph before it; the list runs until a line that is not one.
        if (para.length) flush();
        if (!list) list = [];
        list.push(li[1].trim());
      } else {
        if (list) flush();
        para.push(line);
      }
    }
    flush();
  }
  return out;
}

const LINK_RE = /\[([^\]\n]+)\]\(([^()\s]+)\)/g;

/**
 * Where a link may point: a path on this site ("/all-inclusive/turkije", never "//host", which a
 * browser reads as another site) or a full http(s) address. Anything else (javascript:, data:,
 * mailto:, a bare word) is not a link: the text stays as the author typed it.
 * @returns {{ href: string, external: boolean } | null}
 */
export function safeHref(raw) {
  const href = String(raw || '').trim();
  if (/^\/(?!\/)/.test(href) && !/[\\]/.test(href)) return { href, external: false };
  if (/^https?:\/\/[^\s/]+/i.test(href)) return { href, external: true };
  return null;
}

/**
 * PURE. One line of text as plain parts and links: `Zie [Antalya](/zonvakanties/turkije/antalya).`
 * → [{ text: 'Zie ' }, { text: 'Antalya', href: '/zonvakanties/turkije/antalya', external: false }, { text: '.' }]
 */
export function inlineParts(text) {
  const s = String(text ?? '');
  const parts = [];
  let last = 0;
  for (const m of s.matchAll(LINK_RE)) {
    const target = safeHref(m[2]);
    if (!target) continue;                       // not a safe link: left in the text as typed
    if (m.index > last) parts.push({ text: s.slice(last, m.index) });
    parts.push({ text: m[1], ...target });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last) });
  return parts.length ? parts : [{ text: s }];
}
