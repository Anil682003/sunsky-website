import Navbar from './Navbar/Navbar';
import Footer from './Footer/Footer';

/**
 * The shell every page in the site sits in.
 *
 * `footer` is opt-OUT rather than opt-in: a page without one is the exception, and the
 * exception should have to say so.
 *   true          the whole footer
 *   'commercial'  the commercial block only, no company or legal area. The hotel page is
 *                 the one page like this: it ends in its own booking decision, so the full
 *                 sitemap under it was dropped, but the approved V2.0 footer still asks for
 *                 the search links there.
 *   false         no footer at all
 *
 * `commercial` says whether this page is one a traveller is still choosing on, which is
 * where the commercial block belongs (handoff 06R.08.07.02 §05).
 */
export default function Layout({ children, footer = true, commercial = false }) {
  const commercialOnly = footer === 'commercial';
  const showFooter = footer !== false;

  return (
    <div style={{ display:'flex', flexDirection:'column', minHeight:'100vh' }}>
      <Navbar />
      <main style={{ flex:1 }}>{children}</main>
      {showFooter && (
        <Footer commercial={commercial || commercialOnly} legal={!commercialOnly} />
      )}
    </div>
  );
}
