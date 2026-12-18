import { Link } from 'react-router-dom';
import { contentBlocks, inlineParts } from '../../utils/seoContent';

/** A line of SEO text with its links: a path on this site in the same tab, another site in a new one. */
function Inline({ text }) {
  return inlineParts(text).map((p, i) => {
    if (!p.href) return p.text;
    return p.external
      ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a>
      : <Link key={i} to={p.href}>{p.text}</Link>;
  });
}

/**
 * The SEO page's Main Content: "## " lines as headings, "- " lines as bullet lists, the rest as
 * paragraphs, with [text](/path) links in any of them. Plain text: nothing is set as HTML.
 */
export default function SeoContent({ text, className }) {
  const blocks = contentBlocks(text);
  if (!blocks.length) return null;
  return (
    <article className={className}>
      {blocks.map((b, i) => {
        if (b.type === 'h2') return <h2 key={i}><Inline text={b.text} /></h2>;
        if (b.type === 'h3') return <h3 key={i}><Inline text={b.text} /></h3>;
        if (b.type === 'ul') {
          return (
            <ul key={i}>
              {b.items.map((it, j) => <li key={j}><Inline text={it} /></li>)}
            </ul>
          );
        }
        return <p key={i}><Inline text={b.text} /></p>;
      })}
    </article>
  );
}
