// Stands in for what webflash talks to, so its real page runs with no camera and no
// WebAssembly: the flashing library (createTdfuModule, in place of /wasm/tdfu.js), the
// browser's WebUSB with its device picker, and the release list and image downloads.
//
// The camera is a T31X in its bootrom ("Ingenic USB Boot Device", a108:c309). Bootstrap
// turns it into U-Boot's "USB download gadget" (a108:4d44), which has to be picked once
// by hand, as in a real first visit. The logs are the library's own messages.
//   ?known      the gadget was picked on an earlier visit: it reconnects by itself
//   ?set=a,b    settings already on (releases, inject, advanced, verify, reboot, help)
//   ?windows    the page runs "on Windows"
// A backpack's daemon answers the page's remote mode (any POST of a TDFU frame).
// window.SIM_FAST (the tutorial player is seeking): everything happens at once.
(() => {
  const q = new URLSearchParams(location.search);
  const KNOWN = q.has('known');
  const SIZE = 16 << 20;                       // the camera's 16 MB flash
  // ?windows: the page believes it runs on Windows, and offers its driver help.
  if (q.has('windows')) Object.defineProperty(navigator, 'userAgentData', { value: { platform: 'Windows' }, configurable: true });

  // A fresh visit each time, with the settings a scene asks for.
  for (const k of Object.keys(localStorage)) if (k.startsWith('tdfu_')) localStorage.removeItem(k);
  // The page in English, as the captions describe it, whatever the browser's language.
  localStorage.setItem('lang', 'en');
  for (const s of (q.get('set') || '').split(',').filter(Boolean)) localStorage.setItem('tdfu_' + s, '1');

  const fast = () => !!window.SIM_FAST;
  const sleep = (ms) => new Promise((r) => setTimeout(r, fast() ? 0 : ms));

  // ---------- the browser's download bar, drawn ----------
  function downloaded(name) {
    let bar = document.getElementById('sim-download');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'sim-download';
      bar.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:3000;display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:10px;background:#2b3035;color:#f1f3f5;box-shadow:0 6px 24px rgba(0,0,0,.5);font:14px Montserrat,system-ui,sans-serif;max-width:calc(100% - 32px)';
      bar.innerHTML = '<i class="bi bi-file-earmark-arrow-down" style="font-size:22px;color:#ff8c00"></i><div style="min-width:0"><div class="sim-name" style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div><div style="color:#adb5bd;font-size:12px">16.0 MB · Download complete</div></div>';
      document.body.append(bar);
    }
    bar.querySelector('.sim-name').textContent = name;
  }
  // A backup is saved through a link's click: no file leaves the page here.
  const aclick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download')) return downloaded(this.download);
    return aclick.call(this);
  };
  // A file chooser cannot be drawn into: the scene hands the page its file instead.
  const iclick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type !== 'file') iclick.call(this); };

  // ---------- WebUSB and its device picker ----------
  const dfuIface = [{ interfaces: [{ alternates: [{ interfaceClass: 0xFE, interfaceSubclass: 0x01 }] }] }];
  const device = (vid, pid, name, cfgs) => ({ vendorId: vid, productId: pid, productName: name, manufacturerName: 'Ingenic',
    serialNumber: '', configurations: cfgs, configuration: null, opened: false,
    open: async () => {}, close: async () => {}, selectConfiguration: async () => {}, claimInterface: async () => {}, releaseInterface: async () => {} });
  const BOOTROM = device(0xA108, 0xC309, 'Ingenic USB Boot Device', []);
  const GADGET = device(0xA108, 0x4D44, 'USB download gadget', dfuIface);
  let present = [BOOTROM];
  const granted = new Set();
  const usb = new EventTarget();
  const event = (type, d) => { const e = new Event(type); e.device = d; usb.dispatchEvent(e); };
  usb.getDevices = async () => present.filter((d) => granted.has(d));
  usb.requestDevice = ({ filters = [] } = {}) => new Promise((resolve, reject) => {
    const match = present.filter((d) => !filters.length || filters.some((f) => f.vendorId === d.vendorId && (f.productId == null || f.productId === d.productId)));
    const box = document.createElement('div');
    box.id = 'usb-chooser';
    box.style.cssText = 'position:fixed;left:50%;top:12px;translate:-50% 0;z-index:3000;width:min(440px,calc(100% - 24px));box-sizing:border-box;background:#fff;color:#1f1f1f;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.45);font:14px system-ui,sans-serif;padding:18px 18px 14px';
    box.innerHTML = '<div style="font-size:15px;margin-bottom:12px">webflash.thingino.com wants to connect</div>' +
      '<div class="usb-list" style="border:1px solid #dadce0;border-radius:8px;min-height:120px;max-height:180px;overflow:auto"></div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">' +
      '<button id="usb-cancel" style="border:1px solid #dadce0;background:#fff;color:#0b57d0;border-radius:18px;padding:7px 16px;font:500 14px system-ui">Cancel</button>' +
      '<button id="usb-connect" disabled style="border:0;background:#0b57d0;color:#fff;border-radius:18px;padding:7px 16px;font:500 14px system-ui;opacity:.45">Connect</button></div>';
    const list = box.querySelector('.usb-list');
    if (!match.length) list.innerHTML = '<div style="padding:14px;color:#5f6368">No compatible devices found.</div>';
    let picked = null;
    match.forEach((d) => {
      const row = document.createElement('div');
      row.className = 'usb-dev';
      row.dataset.pid = d.productId.toString(16);
      row.textContent = d.productName;
      row.style.cssText = 'padding:10px 14px;cursor:pointer';
      row.onclick = () => {
        picked = d;
        list.querySelectorAll('.usb-dev').forEach((r) => { r.style.background = r === row ? '#d3e3fd' : ''; });
        const c = box.querySelector('#usb-connect'); c.disabled = false; c.style.opacity = 1;
      };
      list.append(row);
    });
    const done = (d) => { box.remove(); if (d) { granted.add(d); resolve(d); } else reject(new DOMException('No device selected.', 'NotFoundError')); };
    box.querySelector('#usb-connect').onclick = () => done(picked);
    box.querySelector('#usb-cancel').onclick = () => done(null);
    document.body.append(box);
  });
  Object.defineProperty(navigator, 'usb', { value: usb, configurable: true });

  // The camera leaves the bus and comes back as something else.
  async function reenumerate(from, to) {
    present = present.filter((d) => d !== from);
    event('disconnect', from);
    if (!to) return;
    await sleep(1400);
    present.push(to);
    if (KNOWN) { granted.add(to); event('connect', to); }
  }

  // ---------- the flashing library ----------
  const VARIANTS = ['t10', 't20', 't21', 't23', 't30', 't31', 't31x', 't31zx', 't31al', 't32', 't33', 't40', 't41', 'a1'];
  window.createTdfuModule = async () => {
    const heap = new ArrayBuffer(1 << 20);
    const strings = new Map();
    let top = 1024;
    const M = {
      HEAPU8: new Uint8Array(heap), HEAPU32: new Uint32Array(heap), onLibLog: null,
      _malloc(n) { const p = top; top += (n + 7) & ~7; return p; },
      _free() {},
      UTF8ToString: (p) => strings.get(p) || '',
    };
    const str = (s) => { const p = M._malloc(s.length + 1); strings.set(p, s); return p; };
    const lib = (text) => M.onLibLog && M.onLibLog(text);
    const files = new Map();
    M.FS = {
      mkdir() {}, writeFile: (p, d) => files.set(p, d instanceof Uint8Array ? d : new Uint8Array(d)),
      readFile(p) { if (!files.has(p)) throw new Error('ENOENT: ' + p); return files.get(p); },
      unlink: (p) => files.delete(p),
    };
    // Moves len bytes in about ms, as the library reports a transfer: "\r  N/M bytes (P%)".
    async function transfer(len, ms, line) {
      const steps = fast() ? 1 : Math.max(1, Math.round(ms / 120));
      for (let i = 1; i <= steps; i++) {
        await sleep(ms / steps);
        const n = Math.round(len * i / steps);
        lib('\r' + line(n, Math.floor(n * 100 / len)));
      }
    }
    const impl = {
      tdfu_init: async () => 0,
      tdfu_get_version: () => str('1.5.43'),
      tdfu_web_set_debug: () => {},
      tdfu_discover_devices: async (listPtr) => {
        const dev = present.find((d) => granted.has(d) && d === BOOTROM);
        const u8 = M.HEAPU8, u32 = M.HEAPU32;
        if (!dev) { u32[listPtr >> 2] = 0; u32[(listPtr + 4) >> 2] = 0; return 0; }
        const base = M._malloc(16);
        u8[base] = 1; u8[base + 1] = 4;
        u8[base + 2] = 0x08; u8[base + 3] = 0xA1; u8[base + 4] = 0x09; u8[base + 5] = 0xC3;
        u32[(base + 8) >> 2] = 0;                              // stage: bootrom
        u32[(base + 12) >> 2] = VARIANTS.indexOf('t31');       // the bootrom reports "T31V"
        u32[listPtr >> 2] = base; u32[(listPtr + 4) >> 2] = 1;
        return 0;
      },
      tdfu_free_device_list: () => {},
      tdfu_variant_to_string: (v) => str(VARIANTS[v] || 'unknown'),
      tdfu_variant_from_string: async (s) => VARIANTS.indexOf(s),
      tdfu_web_detect_soc: async () => { await sleep(500); return 't31x'; },
      tdfu_web_dfu_dir: (name) => name,
      tdfu_web_dfu_bootstrap: async () => {
        await sleep(1800);
        lib('U-Boot starting; device will re-enumerate in DFU mode\n');
        await sleep(400);
        reenumerate(BOOTROM, GADGET);
        return 0;
      },
      tdfu_web_dfu_bootstrap_files: async () => impl.tdfu_web_dfu_bootstrap(),
      tdfu_web_dfu_upload: async (alt, name, path) => {
        lib('DFU upload: alt 0 -> ' + path + '\n');
        await transfer(SIZE, 6500, (n) => '  ' + n + ' bytes');
        files.set(path, new Uint8Array(SIZE).fill(0xff));
        lib('DFU upload complete: ' + SIZE + ' bytes\n');
        return 0;
      },
      tdfu_web_dfu_download: async (alt, name, path) => {
        const len = (files.get(path) || []).length;
        await transfer(len, 8000, (n, p) => '  ' + n + '/' + len + ' bytes (' + p + '%)');
        lib('DFU download complete\n');
        return 0;
      },
      tdfu_web_dfu_verify: async (alt, name, path) => {
        const len = (files.get(path) || []).length;
        lib('DFU verify: alt 0 vs ' + path + ' (' + len + ' bytes, 4096-byte blocks)\n');
        await transfer(len, 5000, (n, p) => '  ' + n + '/' + len + ' bytes (' + p + '%)');
        lib('Verify OK: ' + len + ' bytes match\n');
        return 0;
      },
      tdfu_web_reboot: async () => {
        lib('Rebooting the device (alt 0)...\n');
        await sleep(600);
        lib('Reboot triggered\n');
        reenumerate(GADGET, null);
        return 0;
      },
      tdfu_web_diag: async () => 'Diag failed — not part of this tutorial.',
    };
    M.ccall = (name, rt, types, args) => {
      if (!impl[name]) throw new Error('flasher-shim: no ' + name);
      return impl[name](...(args || []));
    };
    return M;
  };

  // ---------- what the page fetches ----------
  // The loaders the bootstrap sends (stand-ins: the library here does not read them),
  // thingino's release list (a snapshot, sim/releases.json via releases.js), and the
  // images with their published sha256sums, through the firmware proxy.
  // An image: blank, but for its name and, where the real one has it, its flash layout,
  // which Pre-configure reads to find the overlay it writes into.
  const LAYOUT = 'mtdparts=jz_sfc:320k(boot),64k(env),64k(backup),1600k(kernel),5888k(rootfs),8448k(data),16384k@0(all)';
  const image = (name) => {
    const d = new Uint8Array(SIZE).fill(0xff);
    for (let i = 0; i < name.length; i++) d[i] = name.charCodeAt(i);
    for (let i = 0; i < LAYOUT.length; i++) d[0x5053b + i] = LAYOUT.charCodeAt(i);
    d[0x5053b + LAYOUT.length] = 0;
    return d;
  };
  const hex = async (d) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', d))].map((b) => b.toString(16).padStart(2, '0')).join('');

  // ---------- a backpack: its dfu-remote daemon, over HTTP ----------
  // The same frames and messages the daemon (tdfu-daemon) sends: progress as percent
  // and a "N/M bytes" line, notes as log lines, then OK or ERROR. The camera on its USB
  // port is a bootrom, then the download gadget once bootstrapped, then gone (rebooted).
  const MAGIC = 0x54444655, enc = new TextEncoder();
  let onPort = 'bootrom';
  const frame = (status, body) => {
    const f = new Uint8Array(10 + body.length), v = new DataView(f.buffer);
    v.setUint32(0, MAGIC); f[4] = 1; f[5] = status; v.setUint32(6, body.length); f.set(body, 10);
    return f;
  };
  const note = (s) => frame(3, enc.encode(s));
  const progress = (pct, msg) => {
    const m = enc.encode(msg), b = new Uint8Array(4 + m.length);
    b[0] = pct; b[2] = m.length >> 8; b[3] = m.length & 255; b.set(m, 4);
    return frame(2, b);
  };
  const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc32 = (d) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (~c) >>> 0; };
  async function* moved(len, ms, known) {
    const steps = fast() ? 1 : Math.max(1, Math.round(ms / 150));
    for (let i = 1; i <= steps; i++) {
      await sleep(ms / steps);
      const n = Math.round(len * i / steps);
      yield known ? progress(Math.floor(n * 100 / len), n + '/' + len + ' bytes') : progress(0, n + ' bytes');
    }
  }
  async function* daemon(cmd, body) {
    if (cmd === 0x01) {                                        // discover
      if (onPort === 'none') return yield frame(0, new Uint8Array(0));
      const d = new Uint8Array(8), v = new DataView(d.buffer), dfu = onPort === 'gadget';
      d[0] = 1; d[1] = dfu ? 4 : 3; v.setUint16(2, 0xA108); v.setUint16(4, dfu ? 0x4D44 : 0xC309);
      d[6] = dfu ? 2 : 0; d[7] = VARIANTS.indexOf('t31x');
      return yield frame(0, d);
    }
    if (cmd === 0x02) {                                        // bootstrap
      yield progress(0, 'stage1'); yield* moved(13312, 500, true);
      yield progress(0, 'u-boot'); yield* moved(393216, 1500, true);
      yield note('U-Boot starting; the device will re-enumerate in DFU mode\n');
      setTimeout(() => { onPort = 'gadget'; }, fast() ? 0 : 1600);
      return yield frame(0, new Uint8Array(0));
    }
    if (cmd === 0x04) {                                        // read
      yield progress(0, 'reading'); yield* moved(SIZE, 7000, false);
      const data = new Uint8Array(SIZE + 4).fill(0xff);
      new DataView(data.buffer).setUint32(SIZE, crc32(data.subarray(0, SIZE)));
      yield note('Read complete: ' + SIZE + ' bytes\n');
      return yield frame(0, data);
    }
    if (cmd === 0x03) {                                        // write [idx][vlen][variant][alen][alt][len][image][crc][verify?]
      let o = 2 + body[1]; o += 1 + body[o];
      const len = new DataView(body.buffer, body.byteOffset).getUint32(o), verify = body[o + 4 + len + 4] === 1;
      yield progress(0, 'writing'); yield* moved(len, 9000, true);
      yield note('Write complete\n');
      if (verify) { yield progress(0, 'verifying'); yield* moved(len, 5000, true); yield note('Verify OK: ' + len + ' bytes match\n'); }
      return yield frame(0, new Uint8Array(0));
    }
    if (cmd === 0x08) { await sleep(600); onPort = 'none'; yield note('Reboot triggered\n'); return yield frame(0, new Uint8Array(0)); }
    yield frame(1, enc.encode('not part of this tutorial'));
  }
  const daemonReply = (cmd, body) => {
    const it = daemon(cmd, body);
    return new Response(new ReadableStream({
      async pull(c) { const r = await it.next(); if (r.done) c.close(); else c.enqueue(r.value); },
    }), { headers: { 'content-type': 'application/octet-stream' } });
  };

  const fetch0 = window.fetch.bind(window);
  window.fetch = async (url, opts) => {
    const b = opts && opts.body;
    if (opts && opts.method === 'POST' && b instanceof Uint8Array && b.length >= 10 && new DataView(b.buffer, b.byteOffset).getUint32(0) === MAGIC) {
      await sleep(250);
      return daemonReply(b[5], b.subarray(10));
    }
    const u = new URL(url, location.href);
    const loader = /\/firmware\/dfu\/[^/]+\/(tpl|spl|uboot)\.bin$/.exec(u.pathname);
    if (loader) return loader[1] === 'tpl' ? new Response('', { status: 404 }) : new Response(new Uint8Array(4096));
    if (u.hostname === 'api.github.com' && u.pathname.endsWith('/releases')) {
      await sleep(400);
      return new Response(JSON.stringify(window.WEBFLASH_RELEASES), { headers: { 'content-type': 'application/json' } });
    }
    if (u.hostname.endsWith('.workers.dev') && u.searchParams.get('name')) {
      const name = u.searchParams.get('name');
      if (name.endsWith('.sha256sum')) {
        const bin = name.slice(0, -'.sha256sum'.length);
        return new Response('# thingino firmware\n' + await hex(image(bin)) + '  ' + bin + '\n');
      }
      const data = image(name), steps = fast() ? 1 : 24;
      let i = 0;
      const body = new ReadableStream({
        async pull(c) {
          if (i === steps) return c.close();
          await sleep(110);
          c.enqueue(data.subarray(Math.floor(SIZE * i / steps), Math.floor(SIZE * ++i / steps)));
        },
      });
      return new Response(body, { headers: { 'content-length': String(SIZE) } });
    }
    return fetch0(url, opts);
  };
})();
