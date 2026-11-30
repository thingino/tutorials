// Plays a tutorial scene on live pages instead of recorded clips: each step loads a page
// (a real page of ours, with a stand-in for the hardware behind it) into a frame and works
// it: a drawn pointer glides to each control and clicks, types or chooses, and captions say
// what is going on. A scene page holds #stage and calls LIVE.scene({ title, sub, steps }).
//
// A step: { frame: 'screen' | 'phone', src, actions }. Actions run in order:
//   { caption: [title, sub], focus?: [x, y, w, h] }   the caption from here on (numbered);
//                                                  focus: the part of the page to show on a phone
//   { wait: ms }
//   { look: [x, y, w, h] | null }                 on a phone: show that part of the page (null:
//                                                  all of it), as after a click that opens something
//   { click: css, text? }  { hover: css, text? }  text picks the element with that label
//   { type: css, value }   { choose: css, value }
//   { file: css of the label around a file input, name, size }
//   { waitFor: css, match?, timeout? }            until it exists (and its text matches)
//   { call: name, arg?, est? }                    a function of the page, awaited; a seek
//                                                  into it passes the ms to start from
// Seeking reloads the step's page and runs its actions without their waits up to the time
// asked for; pages that wait on their own (sim/) skip theirs while window.SIM_FAST is set.
// While paused, the page in the frame is the viewer's to click around in.
//
// On a phone held upright the frame cannot show a whole page legibly, so it shows part:
// what a caption's focus names, a window around the pointer, or what the page asks for in
// window.FOCUS ([x, y, w, h] in its own pixels). The caption is then text under the frame.
const LIVE = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const FRAMES = {
    screen: { x: 116, y: 14, w: 1688, h: 949, pw: 1280, ph: 720, r: 10 },
    phone: { x: 735, y: 34, w: 450, h: 900, pw: 390, ph: 780, r: 30 },
  };
  const C = { accent: '#ff8c00', green: '#199e70', bg: '#0d1210' };
  const TITLE = 2200, POINT = 550;
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent?.append(e);
    return e;
  };
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
  class Cancel extends Error {}

  function scene(def) {
    const stage = document.getElementById('stage');
    const svg = el('svg', { id: 'overlay', viewBox: '0 0 1920 1080' }, null);
    stage.append(svg);
    let view = null, shown = null, frame = FRAMES.screen;
    let run = 0, playing = false, cur = -1, elapsed = 0, ended = false;
    let skipUntil = 0;                       // a seek: the step's time to hurry to
    const fast = () => elapsed < skipUntil;
    let target = null;                       // a seek under way: the bar shows where it is going
    const pointer = { x: 960, y: 600 };

    // ---------- the overlay: phone body, pointer, captions, title card ----------
    const phone = el('g', { opacity: 0 }, svg);
    const P = FRAMES.phone;
    el('rect', { x: P.x - 11, y: P.y - 13, width: P.w + 22, height: P.h + 26, rx: 42, fill: 'none', stroke: '#1c2120', 'stroke-width': 22 }, phone);
    el('rect', { x: P.x - 22, y: P.y - 24, width: P.w + 44, height: P.h + 48, rx: 52, fill: 'none', stroke: '#3a4a40', 'stroke-width': 3 }, phone);
    const ripple = el('circle', { r: 0, fill: 'none', stroke: C.accent, 'stroke-width': 4, opacity: 0 }, svg);
    const finger = el('circle', { r: 20, fill: '#fff', 'fill-opacity': 0.35, stroke: '#fff', 'stroke-width': 3, opacity: 0 }, svg);
    const arrow = el('path', { d: 'M0,0 L0,34 L9,26 L15,40 L21,37 L15,24 L27,24 Z', fill: '#fff', stroke: '#111', 'stroke-width': 2, 'stroke-linejoin': 'round', opacity: 0 }, svg);
    const cap = el('g', { opacity: 0 }, svg);
    el('rect', { x: 0, y: 968, width: 1920, height: 112, fill: C.bg }, cap);
    el('circle', { cx: 120, cy: 1022, r: 32, fill: C.green }, cap);
    const capNum = el('text', { x: 120, y: 1034, 'text-anchor': 'middle', fill: C.bg, 'font-size': 32, 'font-weight': 600 }, cap);
    const capText = el('text', { x: 178, y: 1012, fill: '#f3f5f1', 'font-size': 32, 'font-weight': 600 }, cap);
    const capSub = el('text', { x: 178, y: 1052, fill: '#aeb8b0', 'font-size': 23, 'font-weight': 400 }, cap);
    const SUB_WIDTH = 1650;
    function caption(a) {
      capNum.textContent = a.n;
      capText.textContent = a.caption[0];
      const words = (a.caption[1] || '').split(' ');
      capSub.textContent = words.join(' ');
      let cut = words.length;
      if (capSub.getComputedTextLength() > SUB_WIDTH) {
        for (cut = 1; cut < words.length; cut++) {
          capSub.textContent = words.slice(0, cut + 1).join(' ');
          if (capSub.getComputedTextLength() > SUB_WIDTH) break;
        }
      }
      const two = cut < words.length;
      capSub.textContent = '';
      el('tspan', { x: 178, y: two ? 1040 : 1052 }, capSub).textContent = words.slice(0, cut).join(' ');
      if (two) el('tspan', { x: 178, y: 1068 }, capSub).textContent = words.slice(cut).join(' ');
      capText.setAttribute('y', two ? 1004 : 1012);
      cap.setAttribute('opacity', 1);
      says.children[0].textContent = a.n;
      says.children[1].textContent = a.caption[0];
      says.children[2].textContent = a.caption[1] || '';
      says.style.visibility = 'visible';
      // On a phone: the part of the page this caption is about, if it names one.
      // Without one, what the page itself asks for (see draw) or the whole of it.
      want = a.focus ? toStage(a.focus) : null;
      draw.asked = null;
      fit();
    }
    const card = el('g', {}, svg);
    el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: C.bg }, card);
    el('text', { x: 960, y: 520, 'text-anchor': 'middle', fill: '#f3f5f1', 'font-size': 64, 'font-weight': 600 }, card).textContent = def.title;
    el('text', { x: 960, y: 590, 'text-anchor': 'middle', fill: '#8f9a92', 'font-size': 28, 'font-weight': 400 }, card).textContent = def.sub || '';
    [phone, ripple, finger, arrow, cap, card].forEach((g) => { g.style.transition = 'opacity .3s'; });

    // Captions are numbered through the scene; a step's length is estimated from its
    // actions, for the progress bar.
    let n = 0;
    for (const s of def.steps) {
      s.est = 600;
      for (const a of s.actions) {
        if (a.caption) { a.n = ++n; a.at = s.est; }
        s.est += a.wait ?? (a.caption || 'look' in a ? 0 : a.call ? (a.est ?? 2000) : a.waitFor ? (a.est ?? 1200) : POINT + 350 + (a.type ? a.value.length * 70 : 0));
      }
    }
    const starts = [];
    let total = TITLE;
    for (const s of def.steps) { starts.push(total); total += s.est; }

    // ---------- the bar ----------
    document.head.insertAdjacentHTML('beforeend', `<style>
      html, body { height: 100%; margin: 0; background: ${C.bg}; color: #f3f5f1; }
      body { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; box-sizing: border-box; min-height: 100%;
        padding-block: 16px; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
      .frame { width: min(100%, calc((100vh - 110px) * 16 / 9)); aspect-ratio: 16 / 9; position: relative; overflow: hidden; border-radius: 10px; }
      #stage { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; overflow: hidden; background: ${C.bg}; font-family: Montserrat, sans-serif; }
      #stage iframe { position: absolute; border: 0; transform-origin: 0 0; background: #0b0f0d; }
      #overlay { position: absolute; inset: 0; width: 1920px; height: 1080px; pointer-events: none; }
      .bar { width: min(100%, calc((100vh - 110px) * 16 / 9)); display: flex; align-items: center; gap: 12px; color: #d8dcd4; font: 600 15px Montserrat, sans-serif; }
      .bar button:focus-visible, .track .step:focus-visible { outline: 2px solid #f3f5f1; outline-offset: 2px; }
      .bar button { background: ${C.green}; color: ${C.bg}; border: 0; border-radius: 8px; font: 600 15px Montserrat, sans-serif; padding: 9px 16px; cursor: pointer; min-width: 84px; }
      .track { position: relative; flex: 1; height: 28px; cursor: pointer; touch-action: none; }
      .track .rail { position: absolute; left: 0; right: 0; top: 12px; height: 4px; background: #2a322d; border-radius: 2px; }
      .track .fill { position: absolute; left: 0; top: 12px; height: 4px; background: ${C.green}; border-radius: 2px; }
      .track .step { position: absolute; top: 3px; width: 22px; height: 22px; margin-left: -11px; border-radius: 50%; background: #141816; border: 2px solid #3a4a40; color: #aeb8b0; font-size: 11px; display: grid; place-items: center; }
      .track .step.on { border-color: ${C.green}; color: #f3f5f1; }
      .time { min-width: 92px; text-align: right; color: #8f9a92; font-variant-numeric: tabular-nums; }
      .hint { color: #8f9a92; font: 400 13px Montserrat, sans-serif; min-height: 1.2em; }
      .says { display: none; }
      /* A phone held upright: the frame shows the part of the picture that matters, and
         the caption is text of its own under it. */
      body.narrow { justify-content: flex-start; gap: 10px; padding: 44px 10px 14px; }
      body.narrow .frame { width: 100%; aspect-ratio: 4 / 3; }
      body.narrow #stage { transition: transform .55s ease; }
      body.narrow .says { display: grid; grid-template-columns: 34px 1fr; gap: 2px 10px; width: 100%; min-height: 8.2em; align-content: start; font-family: Montserrat, sans-serif; }
      body.narrow .says b { grid-row: span 2; width: 34px; height: 34px; border-radius: 50%; background: ${C.green}; color: ${C.bg}; display: grid; place-items: center; font-weight: 600; font-size: 16px; }
      body.narrow .says h2 { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.3; }
      body.narrow .says p { margin: 0; font-size: 14.5px; line-height: 1.45; color: #aeb8b0; }
      body.narrow .bar { width: 100%; gap: 8px; font-size: 13px; }
      body.narrow .bar button { min-width: 70px; padding: 11px 12px; }
      body.narrow .track { height: 40px; }
      body.narrow .track .rail, body.narrow .track .fill { top: 18px; }
      body.narrow .track .step { top: 12px; width: 12px; height: 12px; margin-left: -8px; font-size: 0; border-width: 2px; }
      body.narrow .time { min-width: 74px; }
      body.narrow .hint { font-size: 12px; }
    </style>`);
    const box = document.createElement('div');
    box.className = 'frame';
    stage.replaceWith(box);
    box.append(stage);
    // The camera: the part of the stage the frame shows. All of it on a wide screen; on a
    // phone held upright, the page's frame, or closer still, where the action is (`want`,
    // a rectangle of the stage: set by a caption's focus, by the pointer, or by the page).
    const narrowMQ = matchMedia('(max-width: 720px) and (orientation: portrait)');
    let narrow = narrowMQ.matches, want = null;
    const whole = () => (frame === FRAMES.phone
      ? { x: frame.x - 26, y: frame.y - 28, w: frame.w + 52, h: frame.h + 56 }
      : { x: frame.x, y: frame.y, w: frame.w, h: frame.h });
    const toStage = ([x, y, w, h]) => { const k = frame.w / frame.pw; return { x: frame.x + x * k, y: frame.y + y * k, w: w * k, h: h * k }; };
    function fit() {
      const W = box.clientWidth, H = box.clientHeight;
      const f = narrow ? (want || whole()) : { x: 0, y: 0, w: 1920, h: 1080 };
      const k = Math.min(W / f.w, H / f.h);
      stage.style.transform = `translate(${(W - f.w * k) / 2 - f.x * k}px,${(H - f.h * k) / 2 - f.y * k}px) scale(${k})`;
    }
    const setNarrow = () => {
      narrow = narrowMQ.matches;
      document.body.classList.toggle('narrow', narrow);
      cap.style.display = narrow ? 'none' : '';
      fit();
    };
    narrowMQ.addEventListener('change', setNarrow);
    new ResizeObserver(fit).observe(box);
    const says = document.createElement('div');
    says.className = 'says';
    says.innerHTML = '<b></b><h2></h2><p></p>';
    box.after(says);
    setNarrow();
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.innerHTML = '<button>Play</button><div class="track"><div class="rail"></div><div class="fill"></div></div><span class="time"></span>';
    const hint = document.createElement('div');
    hint.className = 'hint';
    document.body.append(bar, hint);
    const [button, track, time] = bar.children;
    const fill = track.querySelector('.fill');
    const marks = [];
    def.steps.forEach((s, i) => s.actions.filter((a) => a.caption).forEach((a) => {
      const m = document.createElement('div');
      m.className = 'step';
      m.textContent = a.n;
      m.title = a.caption[0];
      m.at = starts[i] + a.at;
      m.style.left = (100 * m.at / total) + '%';
      track.append(m);
      marks.push(m);
    }));
    const fmt = (ms) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
    function draw() {
      if (drag) return;
      const at = target !== null ? target : ended ? total : cur < 0 ? Math.min(elapsed, TITLE) : starts[cur] + Math.min(elapsed, def.steps[cur].est);
      fill.style.width = (100 * at / total) + '%';
      time.textContent = fmt(at) + ' / ' + fmt(total);
      marks.forEach((m) => m.classList.toggle('on', ended || at >= m.at));
      button.textContent = ended ? 'Replay' : playing ? 'Pause' : 'Play';
      hint.textContent = !playing && !ended && cur >= 0 ? 'Paused: the page in the frame is live. Click around in it.' : '';
      if (view) view.style.pointerEvents = playing ? 'none' : 'auto';
      if (narrow) {
        let asks = null;
        try { asks = (shown || view)?.contentWindow?.FOCUS; } catch (e) { /* not loaded yet */ }
        if (asks && asks.join() !== draw.asked) { draw.asked = asks.join(); want = toStage(asks); fit(); }
      }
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
        if (playing) { left -= now - last; elapsed += now - last; draw(); }
        last = now;
      }
    }

    // ---------- the frame ----------
    async function load(step, id) {
      frame = FRAMES[step.frame || 'screen'];
      // The page on show stays until the new one is ready (reveal), so a seek never
      // blanks the frame; one left hidden by a seek that was overtaken goes now.
      if (view && view !== shown) view.remove();
      view = document.createElement('iframe');
      view.phone = step.frame === 'phone';
      Object.assign(view.style, { left: frame.x + 'px', top: frame.y + 'px', width: frame.pw + 'px', height: frame.ph + 'px',
        transform: `scale(${frame.w / frame.pw})`, borderRadius: frame.r / (frame.w / frame.pw) + 'px', opacity: 0, transition: shown ? 'none' : 'opacity .3s' });
      view.title = 'Simulated page';
      stage.insertBefore(view, svg);
      const loaded = new Promise((r) => { view.onload = r; });
      view.src = step.src;
      await loaded;
      if (id !== run) throw new Cancel();
      view.contentWindow.SIM_FAST = fast();
      if (!fast()) reveal();
      draw();
    }
    // Puts the loaded page on show in place of the one before it.
    function reveal() {
      if (!view || view === shown) return;
      view.style.opacity = 1;
      shown?.remove();
      shown = view;
      phone.setAttribute('opacity', view.phone ? 1 : 0);
      want = null;
      draw.asked = null;
      fit();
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
    function place() {
      const onPhone = frame === FRAMES.phone;
      arrow.setAttribute('transform', `translate(${pointer.x - 2},${pointer.y - 2})`);
      finger.setAttribute('cx', pointer.x);
      finger.setAttribute('cy', pointer.y);
      return onPhone;
    }
    // Glides the pointer to an element of the page, scrolled into view first.
    async function point(e, id) {
      const r0 = e.getBoundingClientRect();
      if (r0.top < 0 || r0.bottom > frame.ph) { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); await sleep(450, id); }
      const r = e.getBoundingClientRect(), k = frame.w / frame.pw;
      const to = { x: frame.x + (r.left + r.width / 2) * k, y: frame.y + (r.top + r.height / 2) * k };
      if (narrow) {
        // A window on the page around the control, kept inside the page.
        const all = whole(), w = Math.min(all.w, frame === FRAMES.phone ? all.w : frame.w * 0.4), h = Math.min(all.h, w * 0.75);
        want = { x: Math.max(all.x, Math.min(all.x + all.w - w, to.x - w / 2)), y: Math.max(all.y, Math.min(all.y + all.h - h, to.y - h / 2)), w, h };
        fit();
      }
      const from = { ...pointer }, t0 = elapsed;
      const onPhone = place();
      (onPhone ? finger : arrow).setAttribute('opacity', 1);
      (onPhone ? arrow : finger).setAttribute('opacity', 0);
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
      ripple.setAttribute('cx', pointer.x);
      ripple.setAttribute('cy', pointer.y);
      ripple.animate([{ r: '10px', opacity: 1 }, { r: '44px', opacity: 0 }], { duration: 600, easing: 'ease-out' });
    }
    const fire = (e, type) => e.dispatchEvent(new (view.contentWindow.Event)(type, { bubbles: true }));

    async function act(a, id) {
      if (a.caption) {
        caption(a);
      } else if ('look' in a) {
        want = a.look ? toStage(a.look) : null;
        fit();
      } else if (a.wait) await sleep(a.wait, id);
      else if (a.call) {
        // The page runs on its own clock; the scene's clock keeps counting beside it.
        let done = false;
        const est = a.est ?? 2000, into = skipUntil - elapsed;
        // A seek that lands inside this call starts it from there (a page that can takes
        // the time as its second argument); one that goes past it has it done at once.
        const inside = fast() && into < est && view.contentWindow.SEEKS === true;
        const hurried = fast() && !inside;
        view.contentWindow.SIM_FAST = hurried;
        Promise.resolve(view.contentWindow[a.call](a.arg, inside ? into : 0)).finally(() => { done = true; });
        if (inside) await sleep(into, id);
        while (!done) await real(100, id);
        if (hurried) await sleep(est, id);
      }
      else if (a.waitFor) {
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
        if (a.hover) return;
        tap();
        if (a.click) { e.focus?.(); e.click(); }
        if (a.choose) { e.value = a.value; fire(e, 'input'); fire(e, 'change'); }
        if (a.type) {
          e.focus();
          for (const ch of a.value) { e.value += ch; fire(e, 'input'); await sleep(70, id); }
          fire(e, 'change');
        }
        if (a.file) {
          const w = view.contentWindow, input = e.querySelector('input[type=file]') || e;
          const dt = new w.DataTransfer();
          dt.items.add(new w.File([new Uint8Array(a.size || 1024)], a.name, { type: 'application/octet-stream' }));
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
          card.setAttribute('opacity', 1);
          cap.setAttribute('opacity', 0);
          says.style.visibility = 'hidden';
          want = { x: 0, y: 330, w: 1920, h: 380 };
          fit();
          await sleep(TITLE, id);
          from = 0;
        }
        for (let i = from; i < def.steps.length; i++) {
          const step = def.steps[i];
          cur = i; elapsed = 0;
          if (i > from) skipUntil = 0;
          if (!fast()) cap.setAttribute('opacity', 0);
          arrow.setAttribute('opacity', 0); finger.setAttribute('opacity', 0);
          await load(step, id);
          card.setAttribute('opacity', 0);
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
        arrow.setAttribute('opacity', 0); finger.setAttribute('opacity', 0);
        draw();
      } catch (e) {
        if (!(e instanceof Cancel)) { console.error(e); hint.textContent = String(e.message || e); }
      }
    }
    function start(i, into = 0, keep = false) {
      run++; ended = false;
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
    });
    window.LIVE_STATE = () => ({ cur, elapsed, playing, ended, total });
    draw();
  }
  return { scene };
})();
