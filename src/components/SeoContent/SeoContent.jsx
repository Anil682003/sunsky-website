import { contentBlocks } from '../../utils/seoContent';

/** The SEO page's Main Content: "## " lines as headings, the rest as paragraphs (plain text). */
export default function SeoContent({ text, className }) {
  const blocks = contentBlocks(text);
  if (!blocks.length) return null;
  return (
    <article className={className}>
      {blocks.map((b, i) => {
        if (b.type === 'h2') return <h2 key={i}>{b.text}</h2>;
        if (b.type === 'h3') return <h3 key={i}>{b.text}</h3>;
        return <p key={i}>{b.text}</p>;
      })}
    </article>
  );
}
