// A stand-in for the backpack's firmware, so its real page runs with no device: answers the
// page's /api calls from a small state machine and plays a captured camera boot into the
// terminal. Loaded ahead of the page's own script. ?boot in the page's address makes the
// terminal replay the whole boot on connect; ?bootlog gives the Boot log tab a capture.
(() => {
  const Q = new URLSearchParams(location.search);
  const S = {
    info: { name: 'thingino-backpack', chip: 'esp32s3', board: 'devkitc', version: 'v0.5.0', reset: 'power on', panic: null, temp_c: 48.2, wifi: true,
      ports: { dfu: 5050, console: 3000, rfc2217: 2217, serprog: 8888 }, endpoints: [],
      pins: { power: 4, boot: 9, bootsel: 6, tx: 1, rx: 2, usb_dm: 19, usb_dp: 20, usb: 'GPIO19, GPIO20', clip: { cs: 5, miso: 8, clk: 7, mosi: 9, vcc: 3, hold: 44 } } },
    camera: { power: 'on', boot_pin: 'released', usb_devices: 0, usb: [], stuck_s: null, recoveries: 0, flash_lent: false, bootsel: 'low', usb_port: 'on',
      startup: 'normal', early_hold: true, bootlog: null, bootlog_s: 60 },
    wifi: { tx_dbm: 13, brownout: false, rssi: -48, ssid: 'MyHomeWiFi', channel: 6 },
    uarts: { uarts: [{ on: true, name: 'Camera SoC', baud: 115200, tx: 1, rx: 2, port: 3000 }, { on: false, name: 'UART 2', baud: 115200, tx: 5, rx: 8, port: 3001 },
      { on: false, name: 'UART 3', baud: 115200, tx: 7, rx: 3, port: 3002 }] },
    flash: { vcc: 'driven', hold: 'driven' },
    ota: { version: 'v0.5.0', slot: 'ota_0', state: 'valid', bootloader: 3 },
  };
  const BOOT = window.SIM_BOOT || [];           // [[ms since the last chunk, text], ...]
  const bootText = BOOT.map((c) => c[1]).join('');
  const bootBytes = new TextEncoder().encode(bootText);
  if (Q.has('bootlog')) S.camera.bootlog = { id: 1, recording: false, stopped: 'time', bytes: bootBytes.length, limit: 32768, window_s: 60, age_s: 180,
    stopped_after_s: 60, reason: 'the camera was switched on', after_power_on_ms: 3 };
  const setUsb = (list) => { S.camera.usb = list; S.camera.usb_devices = list.length; };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const ok = (message) => json(message ? { ok: true, message } : { ok: true });

  function camera(p) {
    const a = p.get('action');
    if (a === 'power-off') { S.camera.power = 'off'; setUsb([]); return ok('Camera off'); }
    if (a === 'power-on') { S.camera.power = 'on'; return ok('Camera on'); }
    if (a === 'boot-hold') { S.camera.boot_pin = 'held'; return ok('Boot pin held'); }
    if (a === 'boot-release') { S.camera.boot_pin = 'released'; return ok('Boot pin released'); }
    if (a === 'power-cycle') { S.camera.power = 'off'; setUsb([]); setTimeout(() => { S.camera.power = 'on'; }, 1200); return ok('Power cycled'); }
    if (a === 'bootrom') {
      // Power off, boot pin held, power on: the bootrom enumerates, the pin is let go.
      S.camera.power = 'off'; S.camera.boot_pin = 'held'; setUsb([]);
      const k = window.SIM_FAST ? 0 : 1;   // the player is seeking: at once
      setTimeout(() => { S.camera.power = 'on'; }, 900 * k);
      setTimeout(() => { setUsb(['a108:c309']); S.camera.boot_pin = 'released'; }, 2300 * k);
      return ok('Entering bootrom');
    }
    for (const k of ['bootsel', 'usb_port', 'startup']) if (p.has(k)) S.camera[k] = p.get(k);
    if (p.has('bootlog_s')) S.camera.bootlog_s = +p.get('bootlog_s');
    return ok('Saved');
  }
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const u = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (!u.pathname.startsWith('/api/')) return realFetch(input, init);
    const name = u.pathname.slice(5), p = u.searchParams, post = (init.method || 'GET') === 'POST';
    await new Promise((r) => setTimeout(r, 60));
    if (name === 'bootlog') {
      if (!S.camera.bootlog) return new Response('no boot log yet: one is recorded when the camera powers on\n', { status: 404 });
      const from = +p.get('from') || 0;
      return new Response(bootBytes.slice(from), { headers: { 'X-Bootlog-Id': '1', 'X-Bootlog-From': String(from) } });
    }
    if (!post) return S[name] ? json(S[name]) : json({ ok: false, error: 'Not found' }, 404);
    if (name === 'camera') return camera(p);
    if (name === 'flash') { for (const [k, v] of p) S.flash[k] = v; return ok('Saved'); }
    if (name === 'board') { S.info.board = p.get('board'); return ok('Board set'); }
    if (name === 'wifi') { if (p.has('tx_dbm')) S.wifi.tx_dbm = +p.get('tx_dbm'); return ok('TX power set'); }
    if (name === 'uarts') {
      const u1 = S.uarts.uarts[+p.get('uart') - 1] || S.uarts.uarts[+p.get('uart')];
      if (u1) { if (p.has('name')) u1.name = p.get('name'); if (p.has('baud')) u1.baud = +p.get('baud'); if (p.has('on')) u1.on = p.get('on') === '1'; }
      return ok('Saved');
    }
    return json({ ok: false, error: 'Not available in this demo' });
  };

  // The console: `open` starts it. With ?boot the camera boots from power-on, at the
  // captured pace sped up; otherwise it is sitting at its login prompt.
  const SPEED = +Q.get('speed') || 6;
  class SimSocket {
    constructor() { this.readyState = 0; this.timers = []; setTimeout(() => { this.readyState = 1; this.onopen?.({}); }, 250); }
    emit(text) { if (this.readyState === 1) this.onmessage?.({ data: new TextEncoder().encode(text).buffer }); }
    send(data) {
      if (data === 'open') {
        if (!Q.has('boot')) { this.emit('\r\nWelcome to Thingino!\r\nthingino login: '); return; }
        let at = 0;
        for (const [dt, text] of BOOT) { at += Math.min(dt, 1500) / SPEED; this.timers.push(setTimeout(() => this.emit(text), at)); }
      } else if (typeof data !== 'string') this.emit(new TextDecoder().decode(data).replace(/\r/g, '\r\n'));
    }
    close() { this.timers.forEach(clearTimeout); if (this.readyState !== 3) { this.readyState = 3; setTimeout(() => this.onclose?.({}), 0); } }
  }
  // Copy buttons work, but a demo page does not touch the viewer's clipboard.
  try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true }); } catch (e) { /* keep the real one */ }
  window.WebSocket = SimSocket;
  window.SIM = S;
})();
