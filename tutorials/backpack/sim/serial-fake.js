// A drawn copy of Chrome's serial-port chooser, which a headless browser cannot show:
// navigator.serial.requestPort() opens it and resolves when its Connect is clicked.
(() => {
  const requestPort = () => new Promise((resolve) => {
    const d = document.createElement('div');
    d.id = 'fake-chooser';
    d.style.cssText = 'position:fixed;left:max(4vw, min(90px, 50vw - 220px));top:8px;box-sizing:border-box;width:min(440px, 92vw);background:#fff;color:#1f1f1f;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.35);font:14px system-ui,sans-serif;z-index:99999;padding:18px 0 14px';
    d.innerHTML = '<div style="padding:0 20px 12px;font-size:15px">' + location.host + ' wants to connect to a serial port</div>'
      + '<div style="border:1px solid #dadce0;margin:0 20px;height:150px;border-radius:4px"><div id="fake-port" style="padding:9px 12px;cursor:pointer">USB JTAG/serial debug unit (ttyACM0)</div></div>'
      + '<div style="display:flex;justify-content:flex-end;gap:8px;padding:14px 20px 0"><button id="fake-cancel" style="padding:7px 16px;border-radius:16px;border:1px solid #dadce0;background:#fff;color:#0b57d0">Cancel</button>'
      + '<button id="fake-connect" disabled style="padding:7px 16px;border-radius:16px;border:0;background:#e0e0e0;color:#888">Connect</button></div>';
    document.body.append(d);
    const port = d.querySelector('#fake-port'), ok = d.querySelector('#fake-connect');
    port.onclick = () => { port.style.background = '#d3e3fd'; ok.disabled = false; ok.style.background = '#0b57d0'; ok.style.color = '#fff'; };
    ok.onclick = () => { d.remove(); resolve({ close: async () => {} }); };
  });
  Object.defineProperty(navigator, 'serial', { value: { requestPort, getPorts: async () => [], addEventListener() {} }, configurable: true });
})();
