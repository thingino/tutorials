// Stands in for buildscope's release proxy, so the viewer's own page opens thingino's
// releases with no network: the release list and each release's fleet snapshot come from
// sim/fleet/<tag>/ (made by make-snapshot.py). Everything else, the analysis included, is
// the viewer's own, running in the browser as on buildscope.thingino.com.
(() => {
  // The page in English, as the captions describe it, whatever the browser's language.
  localStorage.setItem('lang', 'en');
  const PROXY = 'https://buildscope-fleet.thingino.workers.dev/fleet';
  const fetch0 = window.fetch.bind(window);
  window.fetch = async (url, opts) => {
    const s = typeof url === 'string' ? url : url.url;
    // The viewer asks whether the buildscope CLI is serving it; on a static site, as on
    // buildscope.thingino.com, nothing answers.
    if (/\/api\/index$/.test(new URL(s, location.href).pathname)) return new Response('', { status: 404 });
    if (!s.startsWith(PROXY)) return fetch0(url, opts);
    const u = new URL(s);
    if (u.pathname.endsWith('/releases'))
      return new Response(JSON.stringify({ tags: window.BUILDSCOPE_TAGS }), { headers: { 'content-type': 'application/json' } });
    const tag = u.searchParams.get('tag'), name = u.searchParams.get('name');
    if (!window.BUILDSCOPE_TAGS.includes(tag)) return new Response('not in this tutorial', { status: 404 });
    return fetch0(new URL(`../fleet/${tag}/${name}`, location.href));
  };
})();
