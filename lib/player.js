// Plays a scene live in the browser: open a scene with ?play, or load this script with
// data-play (a published page). With out/<scene>.timing.json and out/<scene>.mp3 next to
// this script's lib/ folder, the narration is the clock and the steps take its lengths, as
// render.mjs gives them; without, the scene plays on a clock of its own. The scene is named
// by data-scene or the page's file name. Without ?play or data-play, the page stays a still
// for render.mjs. data-silent: no narration, nothing fetched for it.
//
// A scene that loads its own data first sets window.sceneAsync and calls
// window.sceneReady() once window.DURATION is set. The scene sees window.PLAYER.playing.
const playerScript = document.currentScript;
(async () => {
  if (!new URLSearchParams(location.search).has('play') && !('play' in playerScript.dataset)) return;
  const LEAD = 0.3, TAIL = 0.7;
  const name = playerScript.dataset.scene || location.pathname.split('/').pop().replace(/\.html$/, '');
  const base = new URL('../out/', playerScript.src);
  if (window.sceneAsync && !window.sceneIsReady) await new Promise((r) => { window.sceneReady = r; });

  // The clock: the narration, or a silent one.
  let clock;
  const timing = 'silent' in playerScript.dataset ? null
    : await fetch(new URL(name + '.timing.json', base)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  let starts;
  if (timing && window.setTiming) {
    starts = window.setTiming(timing.clips.map((c) => c.seconds + LEAD + TAIL));
    // Loaded whole: a server without range requests leaves a streamed MP3 unseekable.
    clock = new Audio(URL.createObjectURL(await (await fetch(new URL(name + '.mp3', base))).blob()));
    clock.preload = 'auto';
  } else {
    starts = window.STEP_STARTS ?? [0];
    let at = 0, since = null;
    const listeners = {};
    const fire = (e) => listeners[e]?.();
    clock = {
      get currentTime() { return since === null ? at : Math.min(window.DURATION, at + (performance.now() - since) / 1000); },
      set currentTime(t) { at = t; if (since !== null) since = performance.now(); },
      get paused() { return since === null; },
      play() { if (since === null) { since = performance.now(); fire('play'); } return Promise.resolve(); },
      pause() { if (since !== null) { at = this.currentTime; since = null; fire('pause'); } },
      set onplay(f) { listeners.play = f; }, set onpause(f) { listeners.pause = f; }, set onended(f) { listeners.ended = f; },
      ended() { this.pause(); fire('ended'); },
    };
  }
  window.PLAYER = { playing: false };

  const stage = document.getElementById('stage');
  document.head.insertAdjacentHTML('beforeend', `<style>
    html, body { height: 100%; }
    body { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; box-sizing: border-box; min-height: 100%;
      padding-block: 16px; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
    body > svg { width: min(100%, calc((100vh - 110px) * 16 / 9)) !important; height: auto !important; border-radius: 10px; }
    .frame { width: min(100%, calc((100vh - 110px) * 16 / 9)); aspect-ratio: 16 / 9; position: relative; overflow: hidden; border-radius: 10px; }
    .frame > #stage { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
    .bar { width: min(100%, calc((100vh - 110px) * 16 / 9)); display: flex; align-items: center; gap: 12px; color: #d8dcd4; font: 600 15px Montserrat, sans-serif; }
    .bar button:focus-visible, .track .step:focus-visible { outline: 2px solid #f3f5f1; outline-offset: 2px; }
    .bar button { background: #199e70; color: #0d1210; border: 0; border-radius: 8px; font: 700 15px Montserrat, sans-serif; padding: 9px 16px; cursor: pointer; min-width: 84px; }
    .track { position: relative; flex: 1; height: 28px; cursor: pointer; }
    .track .rail { position: absolute; left: 0; right: 0; top: 12px; height: 4px; background: #2a322d; border-radius: 2px; }
    .track .fill { position: absolute; left: 0; top: 12px; height: 4px; background: #199e70; border-radius: 2px; }
    .track .step { position: absolute; top: 3px; width: 22px; height: 22px; margin-left: -11px; border-radius: 50%; background: #141816; border: 2px solid #3a4a40; color: #aeb8b0; font-size: 11px; display: grid; place-items: center; }
    .track .step.on { border-color: #199e70; color: #f3f5f1; }
    .time { min-width: 92px; text-align: right; color: #8f9a92; font-variant-numeric: tabular-nums; }
  </style>`);
  // A fixed 1920 x 1080 stage scales to the frame it sits in.
  if (stage) {
    const frame = document.createElement('div');
    frame.className = 'frame';
    stage.replaceWith(frame);
    frame.append(stage);
    const fit = () => { stage.style.transform = `scale(${frame.clientWidth / 1920})`; };
    new ResizeObserver(fit).observe(frame);
    fit();
  }
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.innerHTML = '<button>Play</button><div class="track"><div class="rail"></div><div class="fill"></div></div><span class="time"></span>';
  document.body.append(bar);
  const [button, track, time] = [bar.children[0], bar.children[1], bar.children[2]];
  const fill = track.querySelector('.fill');
  const total = window.DURATION;
  const marks = starts.slice(0, -1).map((at, i) => {
    const m = document.createElement('div');
    m.className = 'step';
    m.textContent = i === 0 ? '▶' : i;
    m.title = 'Step ' + i;
    m.style.left = (100 * at / total) + '%';
    m.onclick = (e) => { e.stopPropagation(); seek(at); };
    track.append(m);
    return m;
  });

  const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function draw() {
    const t = Math.min(clock.currentTime, total);
    window.PLAYER.playing = !clock.paused;
    window.render(t);
    fill.style.width = (100 * t / total) + '%';
    time.textContent = fmt(t) + ' / ' + fmt(total);
    marks.forEach((m, i) => m.classList.toggle('on', t >= starts[i]));
    if (!clock.paused && t >= total && clock.ended) clock.ended();
  }
  function seek(t) { clock.currentTime = Math.max(0, Math.min(total, t)); draw(); }
  function loop() { draw(); if (!clock.paused) requestAnimationFrame(loop); }

  button.onclick = () => { if (clock.paused) { if (clock.currentTime >= total) seek(0); clock.play(); } else clock.pause(); };
  clock.onplay = () => { button.textContent = 'Pause'; loop(); };
  clock.onpause = () => { button.textContent = 'Play'; draw(); };
  clock.onended = () => { button.textContent = 'Replay'; draw(); };
  track.onclick = (e) => { const r = track.getBoundingClientRect(); seek(total * (e.clientX - r.left) / r.width); };
  document.addEventListener('keydown', (e) => {
    if (e.key === ' ') { e.preventDefault(); button.click(); }
    if (e.key === 'ArrowRight') seek(clock.currentTime + 5);
    if (e.key === 'ArrowLeft') seek(clock.currentTime - 5);
  });
  draw();
})();
