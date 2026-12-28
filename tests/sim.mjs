// SPDX-License-Identifier: GPL-3.0-only
// Runs the real SLOOP firmware in Node (no browser, no audio device): the tests press its keys, turn its
// knobs and talk to it over the emulated USB cable, exactly as the page does.
import fs from 'node:fs';
import zlib from 'node:zlib';
const root = new URL('../', import.meta.url);
const wasm = new WebAssembly.Module(fs.readFileSync(new URL('vendor/fm1_web.wasm', root)));
const pkg = fs.readFileSync(new URL('firmware/sloop-2.8.5.fwsc', root));

export class Sim {
  constructor({ mhz = 100 } = {}) {
    let x, next;
    const env = { fm1_jit_compile(ptr, len, r, w, o) {
      try {
        const t = x.__indirect_function_table;
        const run = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(x.memory.buffer, ptr, len).slice()),
          { env: { memory: x.memory, h_read: t.get(r), h_write: t.get(w), h_op: t.get(o) } }).exports.run;
        if (next === undefined || next >= t.length) { next = t.length; t.grow(256); }
        t.set(next, run); return next++;
      } catch { return 0; }
    } };
    x = this.x = new WebAssembly.Instance(wasm, { env }).exports;
    x.fm1_jit(1, 0); x.fm1_ahead(1024);
    if (x.fm1_boot_fwsc(this.copy(pkg), pkg.length, 0, 0, mhz)) throw new Error('boot failed');
    x.fm1_usb_plug(); x.fm1_pot(900);
    this.onmidi = null; this.peak = 0;
    this.run(2500);
  }
  copy(b) { const p = this.x.fm1_alloc(b.length); new Uint8Array(this.x.memory.buffer, p, b.length).set(b); return p; }
  get ms() { return this.x.fm1_ms(); }
  run(ms) {
    const end = this.ms + ms;
    while (this.ms < end) {
      if (this.x.fm1_halted()) throw new Error('CPU halted');
      this.x.fm1_render(128, 2e6);
      const l = new Float32Array(this.x.memory.buffer, this.x.fm1_out_l(), 128); for (const v of l) this.peak = Math.max(this.peak, Math.abs(v));
      this.tape?.push(l.slice(), new Float32Array(this.x.memory.buffer, this.x.fm1_out_r(), 128).slice());
      this.poll();
    }
  }
  poll() {
    const n = this.x.fm1_usb_poll(); if (!n) return;
    const b = new Uint8Array(this.x.memory.buffer, this.x.fm1_usb_rx(), n).slice();
    for (let i = 0; i < n;) { const l = b[i] | b[i + 1] << 8; this.onmidi?.(b.subarray(i + 2, i + 2 + l)); i += 2 + l; }
  }
  send(b) { this.x.fm1_usb_send(this.copy(Uint8Array.from(b)), b.length); }
  key(id, down) { this.x.fm1_key(id, down ? 1 : 0); }
  tap(id, ms = 80, after = 120) { this.key(id, 1); this.run(ms); this.key(id, 0); this.run(after); }
  enc(e, n) { for (let i = 0; i < Math.abs(n); i++) { this.x.fm1_enc(e, Math.sign(n)); this.run(60); } }
  get leds() { return new Float32Array(this.x.memory.buffer, this.x.fm1_leds(), 41).slice(); }
  shot(file) {
    const lcd = new Uint16Array(this.x.memory.buffer, this.x.fm1_lcd(), 57600), raw = Buffer.alloc(240 * 721);
    for (let y = 0; y < 240; y++) for (let x = 0; x < 240; x++) {
      const v = lcd[y * 240 + x], o = y * 721 + 1 + x * 3;
      raw[o] = (v >> 11) * 255 / 31; raw[o + 1] = (v >> 5 & 63) * 255 / 63; raw[o + 2] = (v & 31) * 255 / 31;
    }
    const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([l, b, c]); };
    const h = Buffer.alloc(13); h.writeUInt32BE(240, 0); h.writeUInt32BE(240, 4); h[8] = 8; h[9] = 2;
    fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  }
}
