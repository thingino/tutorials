// A stand-in for the setup portal's API, with made-up networks, so the real portal page runs
// with no device.
(() => {
  const networks = [
    { ssid: 'MyHomeWiFi', bssid: '02:00:00:00:00:01', signal: -48, security: 'WPA2' },
    { ssid: 'Neighbors-5G', bssid: '02:00:00:00:00:02', signal: -71, security: 'WPA2' },
    { ssid: 'CoffeeShop', bssid: '02:00:00:00:00:03', signal: -83, security: 'open' },
  ];
  const json = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  window.fetch = async (input) => {
    const action = new URL(input, location.href).searchParams.get('action');
    await new Promise((r) => setTimeout(r, action === 'save' ? 700 : 80));
    if (action === 'get_info') return json({ hostname: 'thingino-backpack-1a2b', image_id: 'thingino-backpack', build_id: 'v0.5.0', wlan_mac: '02:00:00:00:1a:2b', features: ['wlan_psk', 'rootpass_hash', 'wifi_only'] });
    if (action === 'save') return json({ success: true });
    if (action === 'scan_start') return json({ scanning: true });
    return json({ networks });
  };
})();
