// Plays a tutorial scene on live pages instead of recorded clips: each step loads a page
// (a real page of ours with a stand-in for the hardware behind it, or a drawn animation)
// into a frame and works it: a drawn pointer glides to each control and clicks, types or
// chooses, and a caption under the frame says what is going on. A scene page holds #stage
// and calls LIVE.scene({ title, sub, steps }).
//
// The layout is an ordinary responsive page, not a fixed canvas: the frame takes the width
// there is, the page in it is loaded at that size and lays itself out for it (a phone gets
// the page's own narrow layout), and the caption and the bar are text of the page.
//
// A step: { src, actions, frame?: 'phone', minWidth? }. frame 'phone': a page meant for a
// phone, shown phone-sized on a wide screen. minWidth: a page that does not fit a narrow
// frame is laid out that wide and scaled down. Actions run in order:
//   { caption: [title, sub] }                     the caption from here on (numbered)
//   { wait: ms }
//   { click: css, text? }  { hover: css, text? }  text picks the element with that label
//   { type: css, value }   { choose: css, value }
//   { file: css of the label around a file input, name, size | url, mime? }
//   { waitFor: css, match?, timeout? }            until it exists (and its text matches)
//   { call: name, arg?, est?, stretch? }          a function of the page, awaited; a seek
//                                                  into it passes the ms to start from.
//                                                  stretch: an animation that slows to last
//                                                  as long as its caption's line, which it is
//                                                  told as a third argument (ms)
// Narration: def.narration, one { file, seconds } a caption, in order. A caption's line
// starts as it shows, and its part of the scene lasts until the line has been said.
// Languages: def.i18n = { names: { code: name }, text: { code: { captions, lines } }, ui:
// { code: { play, … } } }. The viewer picks one: the captions, the player's words and
// subtitles of the voice (which stays English) are then in it. English means subtitles alone.
// def.subtitles 'on' (a set's set.json): subtitles start on, in the viewer's language.
// Seeking reloads the step's page and runs its actions without their waits up to the time
// asked for; pages that wait on their own (sim/) skip theirs while window.SIM_FAST is set.
// While paused, the page in the frame is the viewer's to click around in.
// Speed (0.5x to 4x, kept in the browser) runs the scene's clock, the narration and the
// pages' own animations (window.SIM_SPEED) that much faster. def.prev and def.next (build.py,
// from the set's order) are the neighbouring tutorials: buttons in the bar, and the next one
// offered when this one ends.
const LIVE = (() => {
  const C = { accent: '#ff8c00', green: '#199e70', bg: '#0d1210' };
  const TITLE = 2200, POINT = 550;
  const LEAD = 300, TAIL = 700;              // quiet before and after a line
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
  class Cancel extends Error {}

  function scene(def) {
    const stage = document.getElementById('stage');
    let view = null, shown = null;
    let run = 0, playing = false, cur = -1, elapsed = 0, ended = false;
    let skipUntil = 0;                       // a seek: the step's time to hurry to
    const fast = () => elapsed < skipUntil;
    let target = null;                       // a seek under way: the bar shows where it is going
    const lines = def.narration || [];
    const audio = new Audio();
    audio.preload = 'auto';
    let voice = null;                        // the line of the caption on show: { line, start, step }
    let muted = false;
    const SPEEDS = [0.5, 1, 1.5, 2, 4];
    let rate = 1;
    try { rate = SPEEDS.includes(+localStorage.getItem('tutorials-speed')) ? +localStorage.getItem('tutorials-speed') : 1; } catch (e) { /* private window */ }
    const pointer = { x: 0, y: 0 };
    let hovered = null;                      // the element the pointer is over, for its mouseout

    document.head.insertAdjacentHTML('beforeend', `<style>
      html, body { margin: 0; background: ${C.bg}; color: #f3f5f1; }
      body { font-family: Montserrat, system-ui, sans-serif; }
      .tut { box-sizing: border-box; max-width: calc((100vh - 200px - var(--subh)) * 16 / 9); min-width: min(100%, 560px); margin: 0 auto; padding: 34px 16px 12px; display: grid; gap: 10px; }
      #stage { position: relative; width: 100%; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 10px; background: #0b0f0d; }
      #stage iframe { position: absolute; left: 0; top: 0; border: 0; background: #0b0f0d; transform-origin: 0 0; }
      #stage iframe.phone { box-sizing: content-box; border: 10px solid #1c2120; border-radius: 34px; outline: 2px solid #3a4a40; }
      .card { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; gap: .5rem; background: ${C.bg}; transition: opacity .3s; padding: 1rem; }
      .card h1 { margin: 0; font-size: clamp(1.5rem, 4.4vw, 3rem); font-weight: 600; }
      .card p { margin: 0; color: #8f9a92; font-size: clamp(.95rem, 2vw, 1.4rem); }
      .arrow, .finger, .ripple { position: absolute; left: 0; top: 0; pointer-events: none; opacity: 0; transition: opacity .25s; }
      .arrow { width: 28px; height: 42px; }
      .finger { width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%; background: rgba(255,255,255,.35); border: 3px solid #fff; box-sizing: border-box; }
      .ripple { width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; border: 4px solid ${C.accent}; box-sizing: border-box; transition: none; }
      .says { display: grid; grid-template-columns: auto 1fr; gap: 2px 14px; align-content: start; min-height: 6.2em; visibility: hidden; }
      .says b { grid-row: span 2; width: 2.5em; height: 2.5em; border-radius: 50%; background: ${C.green}; color: ${C.bg}; display: grid; place-items: center; font-weight: 600; }
      .says h2 { margin: 0; font-size: clamp(1.05rem, min(1.9vw, 3.3vh), 2.1rem); font-weight: 600; line-height: 1.3; }
      .says p { margin: 0; font-size: clamp(.9rem, min(1.35vw, 2.3vh), 1.5rem); line-height: 1.5; color: #aeb8b0; }
      .bar { display: flex; align-items: center; gap: 12px; color: #d8dcd4; font-size: 15px; font-weight: 600; }
      .bar button:focus-visible { outline: 2px solid #f3f5f1; outline-offset: 2px; }
      .bar button { background: ${C.green}; color: ${C.bg}; border: 0; border-radius: 8px; font: 600 15px Montserrat, sans-serif; padding: 10px 16px; cursor: pointer; min-width: 84px; }
      .track { position: relative; flex: 1; height: 36px; cursor: pointer; touch-action: none; }
      .track .rail { position: absolute; left: 0; right: 0; top: 16px; height: 4px; background: #2a322d; border-radius: 2px; }
      .track .fill { position: absolute; left: 0; top: 16px; height: 4px; background: ${C.green}; border-radius: 2px; }
      .track .step { position: absolute; top: 7px; width: 22px; height: 22px; margin-left: -11px; box-sizing: border-box; border-radius: 50%; background: #141816; border: 2px solid #3a4a40; color: #aeb8b0; font-size: 11px; display: grid; place-items: center; }
      .track .step.on { border-color: ${C.green}; color: #f3f5f1; }
      .bar .mute { background: #2a322d; color: #d8dcd4; min-width: 0; }
      .bar .nav { background: #2a322d; color: #d8dcd4; min-width: 0; padding: 10px 11px; display: grid; place-items: center; }
      .bar .nav svg { width: 16px; height: 16px; fill: currentColor; }
      .bar .nav[hidden] { display: none; }
      .card .next { display: none; justify-self: center; margin-top: .6rem; background: ${C.green}; color: ${C.bg}; border: 0; border-radius: 8px; font: 600 16px Montserrat, sans-serif; padding: 11px 20px; cursor: pointer; text-decoration: none; }
      .card.end .next { display: inline-block; }
      .card .up { order: -1; display: none; color: #8f9a92; font-size: clamp(.85rem, 1.6vw, 1.1rem); text-transform: uppercase; letter-spacing: .08em; }
      .card.end .up { display: block; }
      .bar select { background: #2a322d; color: #d8dcd4; border: 0; border-radius: 8px; font: 600 15px Montserrat, sans-serif; padding: 10px 8px; max-width: 9.5em; }
      /* Subtitles: a line of the page above the bar, never over the frame. It takes room
         only while they are on (--subh), and the frame gives that room up. */
      .tut { --subh: 0px; }
      .tut.subs { --subh: calc(2.9em + 14px); }
      .sub { display: none; min-height: 2.9em; font-size: clamp(.95rem, min(1.35vw, 2.4vh), 1.5rem); line-height: 1.45; text-align: center; color: #f3f5f1; transition: opacity .15s; }
      .tut.subs .sub { display: block; }
      .time { min-width: 92px; text-align: right; color: #8f9a92; font-variant-numeric: tabular-nums; }
      /* Over the frame's top edge, only while paused. */
      .hint { position: absolute; left: 50%; top: 10px; translate: -50% 0; max-width: 90%; box-sizing: border-box; padding: 5px 12px; border-radius: 99px; background: rgba(13,18,16,.88); color: #d8dcd4; font-size: 13px; text-align: center; pointer-events: none; z-index: 3; }
      .hint:empty { display: none; }
      /* A narrow screen: a taller frame, since pages stack what they would set side by side,
         and markers too close together for their numbers. */
      @media (max-width: 720px) {
        .tut { padding: 34px 10px 10px; gap: 8px; min-width: 0; max-width: none; }
        #stage { aspect-ratio: auto; height: clamp(300px, calc(58vh - var(--subh)), 640px); }
        #stage iframe.phone { border: 0; border-radius: 0; outline: 0; }
        .says { min-height: 8.6em; }
        .says b { width: 2.1em; height: 2.1em; }
        .bar { gap: 8px; font-size: 13px; flex-wrap: wrap; }
        .track { flex-basis: 100%; order: -1; }
        .time { margin-right: auto; text-align: left; }
        .bar select { font-size: 13px; padding: 11px 6px; }
        .bar button { min-width: 70px; padding: 11px 12px; }
        .bar .nav { padding: 11px 9px; }
        .track .step { top: 12px; width: 12px; height: 12px; margin-left: -6px; font-size: 0; }
        .time { min-width: 74px; }
      }
    </style>`);
    const tut = document.createElement('div');
    tut.className = 'tut';
    stage.replaceWith(tut);
    tut.append(stage);
    stage.insertAdjacentHTML('beforeend', `<div class="card"><h1></h1><p></p><span class="up"></span><a class="next"></a></div>
      <div class="ripple"></div><div class="finger"></div>
      <svg class="arrow" viewBox="-2 -2 32 46"><path d="M0,0 L0,34 L9,26 L15,40 L21,37 L15,24 L27,24 Z" fill="#fff" stroke="#111" stroke-width="2" stroke-linejoin="round"/></svg>`);
    const [card, ripple, finger, arrow] = stage.children;
    card.children[0].textContent = def.title;
    card.children[1].textContent = def.sub || '';
    tut.insertAdjacentHTML('beforeend', `<div class="says"><b></b><h2></h2><p></p></div>
      <div class="bar"><button class="nav prev" hidden><svg viewBox="0 0 16 16"><path d="M3 2h2v12H3zM14 2v12L6 8z"/></svg></button><button class="play">Play</button><button class="nav next" hidden><svg viewBox="0 0 16 16"><path d="M11 2h2v12h-2zM2 2v12l8-6z"/></svg></button><div class="track"><div class="rail"></div><div class="fill"></div></div><span class="time"></span></div>
      `);
    const [, says, bar] = tut.children;
    stage.insertAdjacentHTML('beforeend', '<div class="hint"></div>');
    const hint = stage.lastElementChild;
    bar.insertAdjacentHTML('beforebegin', '<div class="sub"></div>');
    const sub = bar.previousElementSibling;
    const [prevButton, button, nextButton, track, time] = bar.children;
    const [, , upNext, nextLink] = card.children;
    // The neighbouring tutorials: their titles in the viewer's language where the set has them.
    const named = (o) => { const t = (lang !== 'off' && I?.ui[lang]?.titles?.[o.id]) || I?.ui.en?.titles?.[o.id]; return t ? t[0] : o.title; };
    if (def.prev) { prevButton.hidden = false; prevButton.onclick = () => { location.href = def.prev.href; }; }
    if (def.next) { nextButton.hidden = false; nextButton.onclick = () => { location.href = def.next.href; }; nextLink.href = def.next.href; }
    bar.insertAdjacentHTML('beforeend', '<select class="speed"></select>');
    const speedPick = bar.lastElementChild;
    speedPick.innerHTML = SPEEDS.map((k) => `<option value="${k}">${k}×</option>`).join('');
    speedPick.value = String(rate);
    function setSpeed(k) {
      rate = k;
      speedPick.value = String(k);
      try { localStorage.setItem('tutorials-speed', String(k)); } catch (e) { /* private window */ }
      audio.playbackRate = k;
      try { if (view) view.contentWindow.SIM_SPEED = k; } catch (e) { /* not loaded yet */ }
    }
    speedPick.onchange = () => setSpeed(+speedPick.value);
    let mute = null;
    if (lines.length) {
      bar.insertAdjacentHTML('beforeend', '<button class="mute" aria-pressed="false"></button>');
      mute = bar.lastElementChild;
      mute.onclick = () => { muted = !muted; audio.muted = muted; mute.setAttribute('aria-pressed', muted); words(); };
    }

    // ---------- languages ----------
    const I = def.i18n;
    let lang = 'off', shownCaption = null;
    const ui = (k) => (I?.ui[lang] || I?.ui.en || {})[k] ?? { play: 'Play', pause: 'Pause', replay: 'Replay', mute: 'Mute', unmute: 'Unmute', previous: 'Previous', next: 'Next', speed: 'Speed' }[k];
    const RTL = ['ar'];
    if (I) {
      try { lang = localStorage.getItem('tutorials-lang') || ''; } catch (e) { lang = ''; }
      if (!(lang in I.text) && lang !== 'off') {
        // The browser's language, when there is a translation for it; English needs none.
        const want = (navigator.languages || [navigator.language]).map((l) => l.toLowerCase());
        const have = Object.keys(I.text);
        lang = want.map((w) => have.find((h) => h.toLowerCase() === w) || have.find((h) => h.split('-')[0] === w.split('-')[0])).find(Boolean) || 'off';
        // English needs no subtitles, unless the set asks for them on by default (def.subtitles).
        if (lang === 'en' && def.subtitles !== 'on') lang = 'off';
        if (lang === 'off' && def.subtitles === 'on') lang = 'en';
      }
      // A silent scene has no subtitles to switch off: the menu is the captions' language.
      if (!lines.length && lang === 'off') lang = 'en';
      bar.insertAdjacentHTML('beforeend', '<select class="lang"></select>');
      const pick = bar.lastElementChild;
      pick.innerHTML = (lines.length ? '<option value="off"></option>' : '') + Object.entries(I.names).map(([c, n]) => `<option value="${c}" lang="${c}">${n}</option>`).join('');
      pick.value = lang;
      pick.onchange = () => {
        lang = pick.value;
        try { localStorage.setItem('tutorials-lang', lang); } catch (e) { /* private window */ }
        words();
        if (shownCaption) caption(shownCaption);
        draw();
      };
    }
    // The player's own words, and the title card, in the chosen language.
    function words() {
      const t = lang !== 'off' && I?.ui[lang] ? lang : 'en';
      const pick = bar.querySelector('select.lang');
      if (pick && lines.length) { pick.options[0].textContent = ui('subtitles') + ': ' + ui('off'); pick.setAttribute('aria-label', ui('subtitles')); }
      else if (pick) pick.setAttribute('aria-label', 'Language');
      if (mute) mute.textContent = ui(muted ? 'unmute' : 'mute');
      speedPick.setAttribute('aria-label', ui('speed'));
      speedPick.title = ui('speed');
      if (def.prev) { prevButton.title = ui('previous') + ': ' + named(def.prev); prevButton.setAttribute('aria-label', prevButton.title); }
      if (def.next) { nextButton.title = ui('next') + ': ' + named(def.next); nextButton.setAttribute('aria-label', nextButton.title); nextLink.textContent = ui('next') + ' ▶'; upNext.textContent = ui('next'); }
      const title = I?.ui[t]?.titles?.[def.id];
      if (card.classList.contains('end') && def.next) {
        const up = I?.ui[t]?.titles?.[def.next.id];
        card.children[0].textContent = up ? up[0] : def.next.title;
        card.children[1].textContent = up ? up[1] : '';
      } else {
        card.children[0].textContent = title ? title[0] : def.title;
        card.children[1].textContent = title ? title[1] : def.sub || '';
      }
      card.dir = says.dir = sub.dir = RTL.includes(lang) ? 'rtl' : 'ltr';
      tut.classList.toggle('subs', lang !== 'off' && lines.length > 0);
      fit();
      document.documentElement.lang = lang === 'off' ? 'en' : lang;
      const back = document.querySelector('.back');
      if (back && I?.ui[t]?.back) back.textContent = '← ' + I.ui[t].back;
      draw();
    }
    // A line as subtitles: its sentences, a long one cut at a comma near its middle, each on
    // screen for its share of the line's time.
    const pieces = {};
    function chunks(n) {
      const key = lang + n;
      if (pieces[key]) return pieces[key];
      const text = I.text[lang]?.lines[n - 1] || '';
      const wide = /[\u3000-\u9fff\uac00-\ud7af]/.test(text), most = wide ? 42 : 95;
      const cut = (t) => {
        if (t.length <= most) return [t];
        const mid = t.length / 2;
        let best = -1;
        for (const m of t.matchAll(/[,:;，、：；]\s*/g)) {
          const at = m.index + m[0].length;
          if (at > 8 && at < t.length - 8 && (best < 0 || Math.abs(at - mid) < Math.abs(best - mid))) best = at;
        }
        return best < 0 ? [t] : [...cut(t.slice(0, best).trim()), ...cut(t.slice(best).trim())];
      };
      const list = text.split(/(?<=[.!?…]["'”’»)]*)\s+|(?<=[。！？؟])/).map((x) => x.trim()).filter(Boolean).flatMap(cut);
      const total = list.reduce((k, x) => k + x.length, 0) || 1;
      let from = 0;
      return (pieces[key] = list.map((x) => { const p = { text: x, from }; from += x.length / total; return p; }));
    }
    function subtitle() {
      let text = '';
      const v = voice;
      if (I && lang !== 'off' && v && cur === v.step && !fast()) {
        const at = (elapsed - v.start - LEAD) / 1000;
        if (at > -0.25 && at < v.line.seconds + 0.5) {
          const share = Math.max(0, Math.min(0.999, at / v.line.seconds));
          text = chunks(v.n).filter((p) => p.from <= share).pop()?.text || '';
        }
      }
      if (sub.textContent !== text) sub.textContent = text;
      sub.style.opacity = text ? 1 : 0;
    }
    const fill = track.querySelector('.fill');

    // Captions are numbered through the scene; a step's length is estimated from its
    // actions, for the progress bar.
    // A narrated caption's part ends with a hold, until its line has been said: estimated
    // here as what the line is longer than the actions, and timed for real as it plays.
    let n = 0;
    for (const s of def.steps) {
      s.est = 600;
      const acts = [];
      let open = null;
      const close = () => {
        if (!open?.line) return;
        const est = Math.max(0, open.line.ms - (s.est - open.at));
        acts.push({ hold: open, est });
        s.est += est;
      };
      for (const a of s.actions) {
        if (a.caption) {
          close();
          a.n = ++n; a.at = s.est; open = a;
          const l = lines[a.n - 1];
          if (l) a.line = { ...l, ms: LEAD + l.seconds * 1000 + TAIL };
        }
        // An animation stretched to its line takes all of the line's time but what came before it.
        if (a.stretch && open?.line) a.est = Math.max(a.est ?? 2000, open.line.ms - (s.est - open.at));
        acts.push(a);
        s.est += a.wait ?? (a.caption || 'look' in a ? 0 : a.call ? (a.est ?? 2000) : a.waitFor ? (a.est ?? 1200) : POINT + 350 + (a.type ? a.value.length * 70 : 0));
      }
      close();
      s.actions = acts;
    }
    if (lines.length && lines.length !== n) console.warn(`live: ${lines.length} narration lines for ${n} captions`);
    const starts = [];
    let total = TITLE;
    for (const s of def.steps) { starts.push(total); total += s.est; }
    const marks = [];
    def.steps.forEach((s, i) => s.actions.filter((a) => a.caption).forEach((a) => {
      const m = document.createElement('div');
      m.className = 'step';
      m.textContent = a.n;
      m.title = a.caption[0];
      m.n = a.n;
      m.at = starts[i] + a.at;
      m.style.left = (100 * m.at / total) + '%';
      track.append(m);
      marks.push(m);
    }));
    function caption(a) {
      shownCaption = a;
      const c = (lang !== 'off' && I?.text[lang]?.captions[a.n - 1]) || a.caption;
      says.children[0].textContent = a.n;
      says.children[1].textContent = c[0];
      says.children[2].textContent = c[1] || '';
      says.style.visibility = 'visible';
    }
    const fmt = (ms) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
    // The line follows the scene's clock: it plays while the scene does, from where the
    // clock says it is, so a pause, a seek or a scrub take it along.
    function speak() {
      const v = voice, at = v ? (elapsed - v.start - LEAD) / 1000 : -1;
      const want = v && playing && !fast() && !drag && cur === v.step && at >= 0 && at < v.line.seconds;
      if (!want) { if (!audio.paused) audio.pause(); return; }
      if (audio.getAttribute('src') !== v.line.file) audio.src = v.line.file;
      if (audio.playbackRate !== rate) audio.playbackRate = rate;
      if (audio.paused) { audio.currentTime = at; audio.play().catch(() => {}); }
      else if (!audio.seeking && Math.abs(audio.currentTime - at) > 0.35) audio.currentTime = at;
    }
    function draw() {
      speak();
      subtitle();
      if (drag) return;
      const at = target !== null ? target : ended ? total : cur < 0 ? Math.min(elapsed, TITLE) : starts[cur] + Math.min(elapsed, def.steps[cur].est);
      fill.style.width = (100 * at / total) + '%';
      time.textContent = fmt(at) + ' / ' + fmt(total);
      marks.forEach((m) => m.classList.toggle('on', ended || at >= m.at));
      button.textContent = ui(ended ? 'replay' : playing ? 'pause' : 'play');
      hint.textContent = !playing && !ended && cur >= 0 ? ui('hint') ?? 'Paused: the page in the frame is live. Try it yourself.' : '';
      if (view) view.style.pointerEvents = playing ? 'none' : 'auto';
      // A page with a clock of its own (an animation) holds still while paused.
      try { view?.contentWindow?.setPaused?.(!playing && !fast()); } catch (e) { /* not loaded yet */ }
    }

    // ---------- time ----------
    // Counts only while playing; a newer run (a jump, a replay) cancels this one.
    async function sleep(ms, id) {
      let left = ms;
      if (fast()) {
        const jump = Math.min(left, skipUntil - elapsed);
        elapsed += jump; left -= jump;
        if (!fast()) { if (view) view.contentWindow.SIM_FAST = false; target = null; reveal(); draw(); }
        // Let the page take a breath, and a newer run cancel this one.
        if ((sleep.n = (sleep.n || 0) + 1) % 20 === 0) await new Promise((r) => setTimeout(r, 0));
        if (id !== run) throw new Cancel();
      }
      let last = performance.now();
      while (left > 0) {
        await new Promise((r) => setTimeout(r, Math.min(left, 40)));
        if (id !== run) throw new Cancel();
        const now = performance.now();
        if (playing) { const d = (now - last) * rate; left -= d; elapsed += d; draw(); }
        last = now;
      }
    }
    // Real time, whatever the scene's clock is doing: for what the page itself has to do.
    async function real(ms, id) {
      if (!fast()) return sleep(ms, id);
      await new Promise((r) => setTimeout(r, Math.min(ms, 30)));
      if (id !== run) throw new Cancel();
    }
    async function pause(ms, id) {
      await new Promise((r) => setTimeout(r, ms));
      if (id !== run) throw new Cancel();
    }

    // ---------- the frame ----------
    // A page fills the frame at its real size. A phone page is phone-sized and centred on a
    // wide frame. A page with a minimum width is laid out that wide and scaled to fit.
    function size(v) {
      const W = stage.clientWidth, H = stage.clientHeight, step = v.step;
      let w = W, h = H, k = 1, x = 0, y = 0;
      if (step.frame === 'phone' && W > 520) {
        h = H - 36; w = Math.min(390, Math.round(h * 0.52)); x = (W - w) / 2 - 10; y = 8;
      } else if (step.minWidth && W < step.minWidth) {
        k = W / step.minWidth; w = step.minWidth; h = H / k;
      }
      v.k = k;
      Object.assign(v.style, { width: w + 'px', height: h + 'px', left: x + 'px', top: y + 'px', transform: k === 1 ? 'none' : `scale(${k})` });
    }
    new ResizeObserver(() => { for (const v of stage.querySelectorAll('iframe')) size(v); }).observe(stage);
    // The frame takes the height the caption, subtitles and bar leave, measured rather than
    // guessed, at 16:9. A narrow screen has a frame of set height instead (see the CSS).
    function fit() {
      if (innerWidth <= 720) { tut.style.maxWidth = ''; return; }
      const around = tut.offsetHeight - stage.offsetHeight;
      tut.style.maxWidth = Math.max(560, Math.floor((innerHeight - around) * 16 / 9)) + 'px';
    }
    addEventListener('resize', fit);
    document.fonts?.ready.then(fit);
    async function load(step, id) {
      // The page on show stays until the new one is ready (reveal), so a seek never
      // blanks the frame; one left hidden by a seek that was overtaken goes now.
      if (view && view !== shown) view.remove();
      view = document.createElement('iframe');
      view.step = step;
      if (step.frame === 'phone') view.className = 'phone';
      view.style.opacity = 0;
      view.style.transition = shown ? 'none' : 'opacity .3s';
      view.title = 'Simulated page';
      size(view);
      stage.insertBefore(view, card);
      const loaded = new Promise((r) => { view.onload = r; });
      view.src = step.src;
      await loaded;
      if (id !== run) throw new Cancel();
      view.contentWindow.SIM_FAST = fast();
      view.contentWindow.SIM_SPEED = rate;
      if (!fast()) reveal();
      draw();
    }
    // Puts the loaded page on show in place of the one before it.
    function reveal() {
      if (!view || view === shown) return;
      view.style.opacity = 1;
      shown?.remove();
      shown = view;
    }
    const doc = () => view.contentDocument;
    function find(a, sel) {
      const all = [...doc().querySelectorAll(sel)];
      return a.text ? all.find((e) => e.textContent.trim() === a.text) : all[0];
    }
    async function need(a, sel, id, timeout = 8000) {
      for (let waited = 0; ; waited += 100) {
        const e = find(a, sel);
        if (e) return e;
        if (waited >= timeout) throw new Error('live: nothing matches ' + sel + (a.text ? ' "' + a.text + '"' : ''));
        await real(100, id);
      }
    }
    const tip = () => (view.step.frame === 'phone' ? finger : arrow);
    function place() {
      // As `translate`, not `transform`: the ripple's growth must not scale where it is.
      for (const e of [arrow, finger, ripple]) e.style.translate = `${pointer.x}px ${pointer.y}px`;
    }
    // Glides the pointer to an element of the page, scrolled into view first.
    async function point(e, id) {
      const w = view.contentWindow, r0 = e.getBoundingClientRect();
      // A control that is not on show (a page cropped for the tutorial) is worked unseen.
      if (!r0.width && !r0.height) return;
      if (r0.top < 0 || r0.bottom > w.innerHeight || r0.left < 0 || r0.right > w.innerWidth) {
        e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: fast() ? 'auto' : 'smooth' });
        await sleep(450, id);
      }
      const r = e.getBoundingClientRect(), k = view.k, edge = view.clientLeft || 0;
      const to = { x: view.offsetLeft + edge + (r.left + r.width / 2) * k, y: view.offsetTop + edge + (r.top + r.height / 2) * k };
      const from = { ...pointer }, t0 = elapsed;
      place();
      tip().style.opacity = 1;
      (tip() === arrow ? finger : arrow).style.opacity = 0;
      while (elapsed - t0 < POINT) {
        const q = ease((elapsed - t0) / POINT);
        pointer.x = from.x + (to.x - from.x) * q;
        pointer.y = from.y + (to.y - from.y) * q;
        place();
        await sleep(16, id);
      }
      Object.assign(pointer, to);
      place();
      await sleep(200, id);
    }
    function tap() {
      ripple.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 4 }], { duration: 600, easing: 'ease-out' });
    }
    const fire = (e, type) => e.dispatchEvent(new (view.contentWindow.Event)(type, { bubbles: true }));

    async function act(a, id) {
      if (a.caption) { caption(a); voice = a.line ? { line: a.line, start: elapsed, step: cur, n: a.n } : null; draw(); }
      else if (a.hold) { if (voice?.line === a.hold.line) await sleep(Math.max(0, voice.start + a.hold.line.ms - elapsed), id); }
      else if ('look' in a) { /* from the fixed-canvas player: nothing to do now */ }
      else if (a.wait) await sleep(a.wait, id);
      else if (a.call) {
        // The page runs on its own clock; the scene's clock keeps counting beside it.
        let done = false;
        const est = a.est ?? 2000, into = skipUntil - elapsed;
        // A seek that lands inside this call starts it from there (a page that can takes
        // the time as its second argument); one that goes past it has it done at once.
        const inside = fast() && into < est && view.contentWindow.SEEKS === true;
        const hurried = fast() && !inside;
        view.contentWindow.SIM_FAST = hurried;
        Promise.resolve(view.contentWindow[a.call](a.arg, inside ? into : 0, a.stretch ? est : 0)).finally(() => { done = true; });
        if (inside) await sleep(into, id);
        while (!done) await real(100, id);
        if (hurried) await sleep(est, id);
      } else if (a.waitFor) {
        const re = a.match ? new RegExp(a.match) : null;
        const hurried = fast();
        for (let waited = 0; waited < (a.timeout ?? 20000); waited += 100) {
          const e = find(a, a.waitFor);
          if (e && (!re || re.test(e.textContent))) break;
          await real(100, id);
        }
        if (hurried) await sleep(a.est ?? 1200, id);
      } else {
        const sel = a.click ?? a.hover ?? a.type ?? a.choose ?? a.file;
        const e = await need(a, sel, id);
        await point(e, id);
        // As a mouse would: pages that react to hovering (tips, balloons) see the pointer
        // arrive, and see it leave when it moves on.
        const M = view.contentWindow.MouseEvent, r = e.getBoundingClientRect();
        const at = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: view.contentWindow };
        if (hovered && hovered !== e && hovered.isConnected) for (const type of ['mouseout', 'mouseleave']) hovered.dispatchEvent(new M(type, at));
        hovered = e;
        for (const type of ['mouseover', 'mouseenter', 'mousemove']) e.dispatchEvent(new M(type, at));
        if (a.hover) return;
        if (e.getBoundingClientRect().width) tap();
        if (a.click) { e.focus?.({ preventScroll: true }); e.click(); }
        if (a.choose) { e.value = a.value; fire(e, 'input'); fire(e, 'change'); }
        if (a.type) {
          e.focus({ preventScroll: true });
          for (const ch of a.value) { e.value += ch; fire(e, 'input'); await sleep(70, id); }
          fire(e, 'change');
        }
        if (a.file) {
          const w = view.contentWindow, input = e.querySelector('input[type=file]') || e;
          const dt = new w.DataTransfer();
          // A real file's bytes, from a URL beside the page, or a blank one of a.size.
          const bytes = a.url ? new Uint8Array(await (await fetch(new URL(a.url, w.location.href))).arrayBuffer()) : new Uint8Array(a.size || 1024);
          dt.items.add(new w.File([bytes], a.name, { type: a.mime || 'application/octet-stream' }));
          input.files = dt.files;
          fire(input, 'change');
        }
        if (fast()) await pause(40, id);
        await sleep(150, id);
      }
    }

    // ---------- playing ----------
    async function play(from, id, into = 0) {
      try {
        skipUntil = into;
        if (from < 0) {
          cur = -1; elapsed = 0;
          card.style.opacity = 1;
          says.style.visibility = 'hidden';
          await sleep(TITLE, id);
          from = 0;
        }
        for (let i = from; i < def.steps.length; i++) {
          const step = def.steps[i];
          cur = i; elapsed = 0; voice = null;
          if (i > from) skipUntil = 0;
          arrow.style.opacity = 0; finger.style.opacity = 0;
          await load(step, id);
          card.style.opacity = 0;
          // A seek hurries the scene's clock, but the page still needs real time to load
          // its data, and after each action to act on it.
          if (fast()) await pause(350, id);
          await sleep(500, id);
          for (const a of step.actions) await act(a, id);
          skipUntil = 0;
          target = null;
          reveal();
          await sleep(300, id);
        }
        ended = true; playing = false;
        arrow.style.opacity = 0; finger.style.opacity = 0;
        if (def.next) { card.classList.add('end'); words(); card.style.opacity = 1; }
        draw();
      } catch (e) {
        if (!(e instanceof Cancel)) { console.error(e); hint.textContent = String(e.message || e); }
      }
    }
    function start(i, into = 0, keep = false) {
      run++; ended = false;
      if (card.classList.contains('end')) { card.classList.remove('end'); words(); if (i >= 0) card.style.opacity = 0; }
      if (!keep) playing = true;
      play(i, run, into);
      draw();
    }
    // To a time on the bar: the step it falls in, hurried to that point. Paused stays paused.
    function seek(at) {
      at = Math.max(0, Math.min(total - 1, at));
      let i = -1;
      starts.forEach((s, k) => { if (at >= s) i = k; });
      target = i < 0 ? null : at;
      start(i, i < 0 ? 0 : at - starts[i], cur >= 0 || playing);
    }
    const now = () => (cur < 0 ? Math.min(elapsed, TITLE) : starts[cur] + Math.min(elapsed, def.steps[cur].est));
    button.onclick = () => {
      // A phone lets a page play sound only once it has been started from a tap.
      if (lines.length && !audio.dataset.unlocked) {
        audio.dataset.unlocked = 1;
        audio.src = lines[0].file;
        audio.play().then(() => audio.pause()).catch(() => {});
      }
      if (ended || (cur < 0 && elapsed === 0 && !playing)) return start(-1);
      playing = !playing;
      draw();
    };
    // Scrubbing: the bar follows the pointer, and the scene catches up a few times a
    // second while it is dragged, then lands where it is let go.
    let drag = null;
    const timeAt = (e) => { const r = track.getBoundingClientRect(); return total * Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
    track.onpointerdown = (e) => {
      track.setPointerCapture(e.pointerId);
      // A press on a caption's marker that does not move goes to that caption's start.
      drag = { at: timeAt(e), sought: 0, x: e.clientX, snap: e.target.classList.contains('step') ? e.target.at : null };
      if (drag.snap === null) scrub();
    };
    track.onpointermove = (e) => {
      if (!drag || (drag.snap !== null && Math.abs(e.clientX - drag.x) < 4)) return;
      drag.snap = null; drag.at = timeAt(e); scrub();
    };
    track.onpointerup = track.onpointercancel = () => { if (drag) { const at = drag.snap ?? drag.at; drag = null; seek(at); } };
    function scrub() {
      fill.style.width = (100 * drag.at / total) + '%';
      time.textContent = fmt(drag.at) + ' / ' + fmt(total);
      if (performance.now() - drag.sought > 250) { drag.sought = performance.now(); seek(drag.at); }
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === ' ' && e.target === document.body) { e.preventDefault(); button.click(); }
      if (e.key === 'ArrowRight') seek(now() + 5000);
      if (e.key === 'ArrowLeft') seek(now() - 5000);
      if (e.target.closest?.('select, input, textarea')) return;
      const k = SPEEDS.indexOf(rate);
      if (e.key === '>' && k < SPEEDS.length - 1) setSpeed(SPEEDS[k + 1]);
      if (e.key === '<' && k > 0) setSpeed(SPEEDS[k - 1]);
      if (e.key === 'N' && e.shiftKey && def.next) location.href = def.next.href;
      if (e.key === 'P' && e.shiftKey && def.prev) location.href = def.prev.href;
    });
    window.LIVE_STATE = () => ({ cur, elapsed, playing, ended, total, lang, rate });
    words();
  }
  return { scene };
})();
