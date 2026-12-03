// Stands in for the image builder's API, so its real page runs with no server behind it:
// a build waits in the queue, builds, and is ready to download, faster than in life.
//   ?fail   the first build fails, as one does when its run on GitHub fails
//   ?speed=N  build time passes N times faster than real time (default 60)
// window.SIM_FAST (the tutorial player is seeking): a build in progress ends at once.
// The camera lists are the live service's (defconfigs.json), loaded by builder-data.js.
(() => {
  const q = new URLSearchParams(location.search);
  const SPEED = +q.get('speed') || 60, FAIL = q.has('fail');
  const COMMITS = { master: 'af8c212317b5f4f53e72b774771295936d4e5ddb', ciao: '73561ca13146e5c0f4b04d62e23aca4b0efb31f7' };
  const QUEUED = 150, BUILD = 1260;              // seconds, in the builder's time

  // A fresh visit each time: nothing left from an earlier run of a scene.
  for (const k of Object.keys(localStorage)) if (k.startsWith('thingino_')) localStorage.removeItem(k);
  // The page in English, as the captions describe it, whatever the browser's language.
  localStorage.setItem('lang', 'en');

  // The page's clock runs fast, so the build timer moves; its polls come every second.
  const realNow = Date.now.bind(Date), t0 = realNow();
  Date.now = () => t0 + (realNow() - t0) * SPEED;
  const setInterval0 = window.setInterval;
  window.setInterval = (fn, ms, ...a) => setInterval0(fn, ms === 5000 ? 1000 : ms, ...a);

  let builds = [], n = 0;
  const now = () => Date.now() / 1000;
  function stateOf(b) {
    if (b.cancelled) return { state: 'cancelled', position: 0, elapsed: 0 };
    if (window.SIM_FAST && !b.end) b.end = true;
    const t = b.end ? QUEUED + BUILD : now() - b.at;
    if (t < QUEUED) return { state: 'queued', position: t < QUEUED / 2 ? 2 : 1, elapsed: 0 };
    if (t < QUEUED + BUILD) return { state: 'running', position: 0, elapsed: Math.floor(t - QUEUED) };
    return { state: b.fails ? 'failed' : 'done', position: 0, elapsed: BUILD };
  }
  function status(b) {
    const s = stateOf(b);
    return { build_id: b.id, defconfig: b.defconfig, state: s.state, position: s.position, elapsed_secs: s.elapsed,
      download_url: s.state === 'done' ? 'download/' + b.id + '.bin' : null, deduped: false };
  }
  const reply = (body, code = 200) => Promise.resolve(new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json' } }));

  window.fetch = async (url, opts = {}) => {
    const u = new URL(url, location.href), p = u.pathname.replace(/^.*\/api\//, '/api/');
    const ref = u.searchParams.get('ref') || 'master';
    const data = window.BUILDER_DATA;
    if (p === '/api/defconfigs') return reply(data.lists[ref] || data.lists[data.branch_default]);
    if (p === '/api/stats') {
      const active = builds.filter((b) => ['queued', 'running'].includes(stateOf(b).state));
      const mine = u.searchParams.get('my');
      const body = { running: 2 + active.filter((b) => stateOf(b).state === 'running').length,
        queued: active.filter((b) => stateOf(b).state === 'queued').length + (active.length ? 1 : 0),
        max_concurrent: 6, user_hourly: 2, retention_secs: 3600, avg_build_secs: BUILD, builds_enabled: true, notice: null,
        commit: COMMITS[ref] || COMMITS.master, branches: data.branches, branch_default: data.branch_default,
        version: 'v0.5.0-70938b9', uid: 'tutorial-viewer' };
      if (mine) body.my_build = (b => b ? status(b) : null)(builds.find((b) => b.id === mine));
      return reply(body);
    }
    if (p === '/api/build') {
      const { defconfig } = JSON.parse(opts.body || '{}');
      const b = { id: crypto.randomUUID(), defconfig, at: now(), fails: FAIL && ++n === 1 };
      builds.push(b);
      return reply({ ...status(b), status_url: '/api/status/' + b.id });
    }
    const st = /^\/api\/status\/(.+)$/.exec(p);
    if (st) { const b = builds.find((x) => x.id === st[1]); return b ? reply(status(b)) : reply({ error: 'not found' }, 404); }
    const ca = /^\/api\/cancel\/(.+)$/.exec(p);
    if (ca) { const b = builds.find((x) => x.id === ca[1]); if (b) b.cancelled = true; return reply({ state: 'cancelled' }); }
    return reply({ error: 'not found' }, 404);
  };

  // Download: the browser's download notice, drawn, since there is no file to fetch. The
// real image is named after its build, <build id>.bin.
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[download]');
    if (!a) return;
    e.preventDefault();
    let bar = document.getElementById('sim-download');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'sim-download';
      bar.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2000;display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:10px;background:#2b3035;color:#f1f3f5;box-shadow:0 6px 24px rgba(0,0,0,.5);font:14px Montserrat,system-ui,sans-serif;max-width:calc(100% - 32px)';
      document.body.append(bar);
    }
    bar.innerHTML = '<i class="bi bi-file-earmark-arrow-down" style="font-size:22px;color:#ff8c00"></i><div style="min-width:0"><div class="sim-name" style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div><div style="color:#adb5bd;font-size:12px">Download complete</div></div>';
    bar.querySelector('.sim-name').textContent = a.getAttribute('href').split('/').pop();
  }, true);
})();
