import { useHomepageConfig } from '../../api';
import Hero from './sections/Hero';
import Marquee from './sections/Marquee';
import Categories from './sections/Categories';
import Destinations from './sections/Destinations';
import Stats from './sections/Stats';
import VacationTypes from './sections/VacationTypes';
import Hotels from './sections/Hotels';
import PopularDest from './sections/PopularDest';
import TrustBar from './sections/TrustBar';
import Trust from './sections/Trust';
import Newsletter from './sections/Newsletter';
import HomeSkeleton from './sections/HomeSkeleton';

export default function Home() {
  const { data: cms } = useHomepageConfig();
  const v = cms?.sectionVisibility || {};
  const on = (key) => v[key] !== false;

  // Only published content: until the CMS answers (or while it cannot be reached) the page is the
  // hero's search and neutral blocks. Which sections are on is itself a CMS answer.
  return (
    <>
      {(!cms || on('hero')) && <Hero />}
      {!cms ? <HomeSkeleton /> : (
        <>
          {on('marquee') && <Marquee cms={cms} />}
          {on('trustBar') && <TrustBar />}
          {on('categories') && <Categories cms={cms} />}
          {on('destinations') && <Destinations cms={cms} />}
          {on('stats') && <Stats cms={cms} />}
          {on('vacationTypes') && <VacationTypes cms={cms} />}
          {on('hotels') && <Hotels cms={cms} />}
          {on('popularDest') && <PopularDest cms={cms} />}
          {on('trust') && <Trust cms={cms} />}
          {on('newsletter') && <Newsletter cms={cms} />}
        </>
      )}
    </>
  );
}
