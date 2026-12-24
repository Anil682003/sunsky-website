// Opens the connection to our own admin and cache servers while the page is still loading its
// scripts, so the first calls do not wait for it. The addresses come from the build's own
// environment (they differ per server), never from index.html.

/** PURE. The preconnect tags for the API base URLs; relative, local or broken ones give none. */
export function preconnectTags(urls) {
  const origins = new Set();
  for (const u of urls) {
    try {
      const { protocol, origin } = new URL(u);
      if (protocol === 'https:') origins.add(origin);
    } catch { /* unset or relative (/__admin/api): nothing to connect to */ }
  }
  // crossorigin: the calls are CORS calls without cookies, which use their own connection.
  return [...origins].map((href) => ({ tag: 'link', attrs: { rel: 'preconnect', href, crossorigin: '' }, injectTo: 'head-prepend' }));
}

/** Vite plugin: adds the tags to index.html at build time. */
export function preconnectApis() {
  let env = {};
  return {
    name: 'sunsky-preconnect-apis',
    configResolved(config) { env = config.env; },
    transformIndexHtml: () => preconnectTags([env.VITE_API_URL, env.VITE_CACHE_API_URL || 'https://cache.holidaybooking.be']),
  };
}
