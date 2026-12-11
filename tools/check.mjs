// Checks the built site the way a viewer sees it: node tools/check.mjs [--quick] [scene…]
//
// Run it after python3 build.py and before a push. It serves _site, opens every scene in
// Chromium at a few window sizes and on a phone, and fails on what would show up broken:
//   - an error on the page, or an alert;
//   - a page that scrolls, or a frame smaller than the window allows (FRAME below);
//   - a language whose caption, title or direction does not switch;
//   - without --quick, playing every scene through: a narration line cut short, or a scene
//     that does not reach its end.
// Screenshots go to _check/ to look over. Scenes are named like backpack/clip; none = all.
// Needs: npm install && npx playwright install chromium (CHROME=<path> to use another).
import { chromium, devices } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SITE = path.join(ROOT, '_site'), OUT = path.join(ROOT, '_check');
const args = process.argv.slice(2), quick = args.includes('--quick'), only = args.filter((a) => !a.startsWith('--'));
// Windows to lay out in, and the least of the window the frame may take (with subtitles
// off): a wide window gives the frame most of its height, a phone most of its width.
const WINDOWS = [
  { name: 'laptop', viewport: { width: 1366, height: 657 }, frame: { h: 0.64 } },
  { name: 'desktop', viewport: { width: 1440, height: 790 }, frame: { h: 0.7 } },
  { name: 'wide', viewport: { width: 2000, height: 1015 }, frame: { h: 0.75 } },
  { name: 'tall', viewport: { width: 1280, height: 1024 }, frame: { w: 0.9 } },
  { name: 'phone', device: 'Pixel 7', frame: { w: 0.9, h: 0.5 } },
];

if (!fs.existsSync(SITE)) { console.error('no _site: run python3 build.py first'); process.exit(2); }
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);

// A static server that answers range requests, as GitHub Pages does: audio seeks need it.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => {
  let f = path.join(SITE, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(SITE)) { r.writeHead(403); return r.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  const size = fs.statSync(f).size, type = TYPES[path.extname(f)] || 'application/octet-stream';
  const m = /bytes=(\d*)-(\d*)/.exec(q.headers.range || '');
  if (m) {
    const a = +m[1] || 0, b = m[2] ? +m[2] : size - 1;
    r.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
    fs.createReadStream(f, { start: a, end: b }).pipe(r);
  } else {
    r.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${server.address().port}/`;

// The scenes: every page of a set that plays one, with its definition.
const scenes = [];
for (const set of fs.readdirSync(SITE)) {
  const dir = path.join(SITE, set);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
    const m = /LIVE\.scene\((.*)\);<\/script>/s.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
    const id = `${set}/${f.slice(0, -5)}`;
    if (m && (!only.length || only.includes(id))) scenes.push({ id, def: JSON.parse(m[1].replace(/<\\\//g, '</')) });
  }
}
if (!scenes.length) { console.error('no scenes found'); process.exit(2); }

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
const failures = [];
const fail = (what) => { failures.push(what); console.log('  FAIL ' + what); };
const pass = (what) => console.log('  ok   ' + what);

async function open(scene, win, sound = false) {
  const ctx = await browser.newContext(win.device ? { ...devices[win.device] } : { viewport: win.viewport, locale: win.locale || 'en-US' });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  // A page reports some failures in an alert: one is a failure here too.
  page.on('dialog', (d) => { page.errors.push(d.type() + ': ' + d.message()); d.dismiss().catch(() => {}); });
  if (sound) await page.addInitScript(() => {
    // Keeps how far each line got, whatever it is called.
    window.__heard = {};
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const a = this;
      a.ontimeupdate ??= () => { const k = a.getAttribute('src'); window.__heard[k] = Math.max(window.__heard[k] || 0, a.currentTime); };
      return play.call(a);
    };
  });
  await page.goto(BASE + scene.id + '.html');
  return { ctx, page };
}
const measure = (page) => page.evaluate(() => {
  const s = document.getElementById('stage').getBoundingClientRect();
  return { w: s.width, h: s.height, vw: innerWidth, vh: innerHeight,
    scrolls: document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1 };
});

// ---------- layout ----------
for (const scene of scenes) {
  console.log(`\n${scene.id}: layout`);
  for (const win of WINDOWS) {
    const { ctx, page } = await open(scene, win);
    await page.click('.bar button.play');
    await page.waitForTimeout(3500);
    const m = await measure(page);
    const small = (win.frame.h && m.h < win.frame.h * m.vh) || (win.frame.w && m.w < win.frame.w * m.vw);
    const tag = `${win.name} ${m.vw}x${m.vh}: frame ${Math.round(m.w)}x${Math.round(m.h)}`;
    if (m.scrolls) fail(`${scene.id} ${tag}: the page scrolls`);
    else if (small) fail(`${scene.id} ${tag}: frame smaller than ${JSON.stringify(win.frame)} of the window`);
    else pass(tag);
    await page.screenshot({ path: path.join(OUT, `${scene.id.replace('/', '-')}-${win.name}.png`) });
    if (scene.def.i18n) {
      await page.selectOption('.bar select.lang', 'en');
      await page.waitForTimeout(400);
      const s = await measure(page);
      if (s.scrolls) fail(`${scene.id} ${win.name}: the page scrolls with subtitles on`);
    }
    if (page.errors.length) fail(`${scene.id} ${win.name}: page errors: ${page.errors.join(' | ')}`);
    await ctx.close();
  }
}

// ---------- languages ----------
for (const scene of scenes.filter((s) => s.def.i18n)) {
  console.log(`\n${scene.id}: languages`);
  const { ctx, page } = await open(scene, WINDOWS[1]);
  await page.click('.bar button.play');
  await page.waitForFunction(() => document.querySelector('.says b').textContent !== '', null, { timeout: 15000 }).catch(() => {});
  const bad = [];
  for (const [code, t] of Object.entries(scene.def.i18n.text)) {
    await page.selectOption('.bar select.lang', code);
    await page.waitForTimeout(150);
    const got = await page.evaluate(() => ({ cap: document.querySelector('.says h2').textContent, n: +document.querySelector('.says b').textContent,
      title: document.querySelector('.card h1').textContent, dir: document.querySelector('.says').dir, lang: document.documentElement.lang }));
    const want = t.captions[got.n - 1]?.[0];
    const title = scene.def.i18n.ui[code]?.titles?.[scene.def.id]?.[0];
    if (got.cap !== want) bad.push(`${code}: caption "${got.cap}" is not "${want}"`);
    if (title && got.title !== title) bad.push(`${code}: title "${got.title}" is not "${title}"`);
    if (got.dir !== (code === 'ar' ? 'rtl' : 'ltr')) bad.push(`${code}: direction ${got.dir}`);
    if (got.lang !== code) bad.push(`${code}: page language ${got.lang}`);
  }
  const missing = Object.keys(scene.def.i18n.ui).length < Object.keys(scene.def.i18n.text).length;
  if (bad.length) bad.forEach((b) => fail(`${scene.id} ${b}`));
  else pass(`${Object.keys(scene.def.i18n.text).length} languages switch captions, title and direction${missing ? ' (some without player words)' : ''}`);
  if (page.errors.length) fail(`${scene.id} languages: page errors: ${page.errors.join(' | ')}`);
  await ctx.close();
}

// ---------- playing through ----------
if (!quick) {
  console.log('\nplaying every scene through (as long as the longest scene)…');
  await Promise.all(scenes.map(async (scene) => {
    // In a French browser: a framed page that follows the browser's language must not
    // leave the scene looking for English labels it no longer shows.
    const { ctx, page } = await open(scene, { ...WINDOWS[1], locale: 'fr-FR' }, true);
    await page.click('.bar button.play');
    const total = await page.evaluate(() => LIVE_STATE().total);
    const t0 = Date.now();
    let ended = false;
    while (Date.now() - t0 < total + 60000) {
      await page.waitForTimeout(500);
      if ((ended = await page.evaluate(() => LIVE_STATE().ended))) break;
    }
    const heard = await page.evaluate(() => window.__heard);
    const lines = scene.def.narration || [];
    const short = lines.map((l, i) => ({ i: i + 1, got: heard[l.file] || 0, want: l.seconds })).filter((x) => x.got < x.want - 0.6);
    const took = ((Date.now() - t0) / 1000).toFixed(0);
    if (!ended) fail(`${scene.id}: did not reach its end in ${took} s`);
    for (const s of short) fail(`${scene.id}: line ${s.i} played ${s.got.toFixed(1)} of ${s.want} s`);
    if (page.errors.length) fail(`${scene.id} playing: page errors: ${page.errors.join(' | ')}`);
    if (ended && !short.length && !page.errors.length) pass(`${scene.id}: played through in ${took} s, ${lines.length} narration lines in full`);
    await ctx.close();
  }));
}

await browser.close();
server.close();
console.log(failures.length ? `\n${failures.length} problem(s). Screenshots: _check/` : `\nall good. Screenshots: _check/`);
process.exit(failures.length ? 1 : 0);
