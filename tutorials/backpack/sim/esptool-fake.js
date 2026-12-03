// Stands in for esptool-js in a staged take of a web flasher: the same two classes the
// page imports, printing what esptool-js prints for an ESP32-S3, with no device behind it.
// window.SIM_FAST: the player is seeking, so nothing waits.
const sleep = (ms) => new Promise((r) => setTimeout(r, window.SIM_FAST ? 0 : ms));
export class Transport {
  constructor(device) { this.device = device; }
  async connect() {} async disconnect() {} async waitForUnlock() {}
}
export class ESPLoader {
  constructor(o) { this.t = o.terminal; this.baud = o.baudrate; }
  async main() {
    const t = this.t;
    t.writeLine('esptool.js'); await sleep(250);
    t.writeLine('Serial port WebSerial VendorID 0x303a ProductID 0x1001'); await sleep(350);
    t.write('Connecting...'); for (let i = 0; i < 4; i++) { await sleep(280); t.write('.'); }
    t.writeLine(''); await sleep(250);
    t.writeLine('Detecting chip type... ESP32-S3'); await sleep(200);
    t.writeLine('Chip is ESP32-S3 (QFN56) (revision v0.2)');
    t.writeLine('Features: Wi-Fi,BLE,Embedded Flash 4MB (XMC)');
    t.writeLine('Crystal is 40MHz');
    t.writeLine('MAC: 02:00:00:00:1a:2b'); await sleep(300);
    t.writeLine('Uploading stub...'); await sleep(500);
    t.writeLine('Running stub...'); await sleep(350);
    t.writeLine('Stub running...'); await sleep(200);
    if (this.baud !== 115200) { t.writeLine('Changing baudrate to ' + this.baud); await sleep(250); t.writeLine('Changed'); }
    return 'ESP32-S3';
  }
  async writeFlash(o) {
    const t = this.t;
    for (const [i, f] of o.fileArray.entries()) {
      const total = f.data.length, packed = Math.round(total * 0.607);
      t.writeLine(`Compressed ${total} bytes to ${packed}...`);
      const blocks = 24;
      for (let k = 1; k <= blocks; k++) {
        await sleep(330);
        const at = f.address + Math.floor(total * (k - 1) / blocks / 0x4000) * 0x4000;
        t.writeLine(`Writing at 0x${at.toString(16)}... (${Math.round(100 * k / blocks)}%)`);
        o.reportProgress(i, Math.round(packed * k / blocks), packed);
      }
      t.writeLine(`Wrote ${total} bytes (${packed} compressed) at 0x${f.address.toString(16)} in 8.1 seconds.`);
      await sleep(400);
      t.writeLine('Hash of data verified.');
    }
    await sleep(300);
    t.writeLine('Leaving...');
  }
  async eraseFlash() {} async after() {} async hardReset() {}
}
