// SPDX-License-Identifier: GPL-3.0-only
// The virtual FM-1: the real SLOOP firmware on an emulated FM-1 (fm1-emu) in the audio thread.
// Its flash memory, where SLOOP saves the song, is handed to onSave as the 4 KiB sectors that differ from the
// firmware file (each after its offset, 4 bytes, little-endian) and given back to start() as `saved`.
const SECTOR = 4096;
function changed(base, flash) {
  const out = [];
  for (let o = 0; o < flash.length; o += SECTOR) {
    let same = true; for (let i = o; i < o + SECTOR && same; i++) same = base[i] === flash[i];
    if (!same) { const r = new Uint8Array(4 + SECTOR); new DataView(r.buffer).setUint32(0, o, true); r.set(flash.subarray(o, o + SECTOR), 4); out.push(r); }
  }
  const all = new Uint8Array(out.length * (4 + SECTOR)); out.forEach((r, i) => all.set(r, i * (4 + SECTOR))); return all;
}
export class VirtualFm1 {
  constructor(files, { onMidi, onFrame, onError, onSave }) { Object.assign(this, { files, onMidi, onFrame, onError, onSave }); this.seq = 0; this.ready = false; }
  async start({ mhz = 100, volume = 0.6, saved = null } = {}) {
    if (!this.ac) {
      const ac = new AudioContext({ sampleRate: 44100, latencyHint: 'interactive' });
      if (ac.sampleRate !== 44100) throw new Error('this browser cannot play at 44.1 kHz');
      if (!ac.audioWorklet) throw new Error('this browser has no AudioWorklet (use Chrome or Edge)');
      await ac.audioWorklet.addModule(this.files.worklet);
      this.node = new AudioWorkletNode(ac, 'fm1', { numberOfInputs: 0, outputChannelCount: [2] });
      this.gain = ac.createGain(); this.node.connect(this.gain).connect(ac.destination);
      this.node.port.onmessage = (e) => this.message(e.data);
      this.ac = ac;
    }
    this.volume(volume);
    this.ac.resume();
    const [wasm, pkg] = await Promise.all([this.files.wasm(), this.files.firmware()]);
    this.ready = false; const seq = ++this.seq;
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('the virtual FM-1 did not start')), 30000);
      this.booted = (e) => { clearTimeout(t); this.booted = null; e ? reject(e) : resolve(); };
      this.node.port.postMessage({ type: 'boot', seq, wasm, package: pkg, mhz, jit: true, ahead: 512, sectors: saved });
    });
  }
  message(m) {
    if (m.seq !== undefined && m.seq !== this.seq) return;
    if (m.type === 'error') { const e = new Error(m.message); this.booted ? this.booted(e) : this.onError(e); }
    else if (m.type === 'booted') { this.base = m.base; this.pot(900); }
    else if (m.type === 'snapshot') { if (m.flash && this.base) this.onSave(changed(this.base, m.flash)); }          // (sent by itself after SLOOP has saved)
    else if (m.type === 'usb') this.onMidi(m.bytes);
    else if (m.type === 'frame') {
      if (m.halted) this.onError(new Error('the virtual FM-1 stopped'));
      if (m.ms > 1700 && !this.ready) { this.ready = true; this.booted?.(); }
      this.onFrame(m);
    }
  }
  post(m) { this.node?.port.postMessage(m); }
  send(bytes) { this.post({ type: 'usb', bytes }); }
  key(id, down) { this.post({ type: 'key', id, down }); }
  turn(enc, clicks) { this.post({ type: 'enc', enc, clicks }); }
  pot(value) { this.post({ type: 'pot', value }); }
  volume(v) { if (this.gain) this.gain.gain.value = v; }
  sleep() { return this.ac?.suspend(); }
  wake() { return this.ac?.resume(); }
}
