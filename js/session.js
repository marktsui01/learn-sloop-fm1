// SPDX-License-Identifier: GPL-3.0-only
// What an FM-1 running SLOOP is doing right now, over any MIDI pipe: the virtual one in the page and the real
// one on USB are followed by this same code. Emits: 'live', 'note', 'sound', 'param', 'steps', 'lost'.
import { CMD, Link, parse, v14, unpack7, backup } from './protocol.js';

export const LANES = ['Kick', 'Kick 2', 'Snare', 'Clap', 'Hat', 'Open hat', 'Pedal hat', 'Rim', 'Snare 2', 'Low tom', 'Hi tom', 'Crash', 'Ride', 'Shaker', 'Conga', 'Cowbell'];
export const LANE_NOTE = [36, 35, 38, 39, 42, 46, 44, 37, 40, 43, 48, 49, 51, 70, 63, 56];

// what a synth track is set to, by SLOOP's parameter numbers (firmware core.h)
const PAR = { root: 25, scale: 26, keys: 27, div: 30, voice: 37, chord: 49, strum: 51, arp: 17, rate: 18 };

export class Session {
  constructor(send, onEvent, { pollMs = 120 } = {}) {
    this.link = new Link(send, { onPush: (c, a) => this.push(c, a) });
    this.emit = onEvent; this.pollMs = pollMs; this.live = null; this.info = null;
    this.tracks = []; this.names = []; this.kits = []; this.drums = new Array(64).fill(0); this.hits = []; this.nudge = new Array(64).fill(0); this.cond = new Array(64).fill(0); this.swing = 0; this.synth = [0, 1, 2].map(() => new Array(64).fill(null)); this.repeats = [0, 1, 2].map(() => new Array(64).fill(1));
    // steps: all of each step; readAt: when the last complete reading of each track began
    this.set = [{}, {}, {}]; this.steps = [[], [], []]; this.readAt = [0, 0, 0, 0]; this.held = new Set();
    this.misses = 0; this.paused = false; this.stepsRead = false;
  }
  // rejects when nothing that speaks SLOOP's protocol answers
  async open() {
    this.info = parse.info(await this.link.request(CMD.INFO, [], { timeout: 500, retries: 3 }));
    if (this.info.protocol < 12) throw Object.assign(new Error('old firmware'), { code: 'old', version: this.info.version });
    await this.link.request(CMD.WATCH, [3]);
    await this.readTracks();
    await this.readSettings();
    await this.poll();
    this.loop();
    return this.info;
  }
  close() { clearTimeout(this.timer); this.link.close(); this.closed = true; }
  loop() {
    this.timer = setTimeout(async () => {
      if (!this.paused) {
        try { await this.poll(); this.misses = 0; }
        catch (e) { if (this.closed) return; if (++this.misses >= 4) { this.close(); this.emit({ type: 'lost' }); return; } }
        // following ends by itself 3 s after the last request (a sleeping laptop): ask again now and then
        if (!this.closed && Date.now() - (this.watched || 0) > 5000) { this.watched = Date.now(); this.link.request(CMD.WATCH, [3]).catch(() => {}); }
      }
      if (!this.closed) this.loop();
    }, this.pollMs);
  }
  async poll() {
    const l = parse.live(await this.link.request(CMD.LIVE, [0]));
    if (!l) return;
    const was = this.live; this.live = l;
    if (was && was.sel !== l.sel) await this.readTracks();
    // a loop that grew or shrank: read it again, at its new length
    if (was) l.tracks.forEach((t, i) => { if (t.len !== was.tracks[i].len) this.refreshSteps(i); });
    this.emit({ type: 'live', live: l, was });
  }
  async readTracks() {
    const t = parse.track(await this.link.request(CMD.TRACK));
    for (const [i, k] of t.tracks.entries()) {
      if (i === 3) {
        if (!this.kits.length || this.kitDirty) {
          this.kitDirty = false;
          const e0 = this.info.pE0;
          if (!this.kits.length && t.sel === 3) this.kits = parse.desc(await this.link.request(CMD.DESC, [0, e0])).names;
          k.preset = v14(await this.link.request(CMD.TRACK_PARAM, [3, e0]), 2);
        } else k.preset = this.tracks[3]?.preset ?? 0;
        k.name = this.kits[k.preset] || 'Drums';
      } else {
        this.names[k.engine] ||= parse.names(await this.link.request(CMD.NAMES, [k.engine])).names;
        k.name = this.names[k.engine][k.preset] || this.info.names[k.engine] || `Sound ${k.preset + 1}`;
      }
    }
    this.tracks = t.tracks;
  }
  // key, scale, chord mode and so on of the three synth tracks -> set[track]
  async readSettings() {
    this.swing = v14(await this.link.request(CMD.GET, [1, 1]), 2);
    for (const t of [0, 1, 2]) for (const [name, id] of Object.entries(PAR)) this.set[t][name] = v14(await this.link.request(CMD.TRACK_PARAM, [t, id], { match: (a) => a[0] === t && a[1] === id }), 2);
  }
  refreshSettings() {                       // (one turn of a knob can change all three tracks)
    clearTimeout(this.setTimer);
    this.setTimer = setTimeout(async () => {
      if (this.setting) return this.refreshSettings();
      this.setting = true;
      try { await this.readSettings(); this.emit({ type: 'settings' }); } catch { /* closed, or asked again at the next change */ } finally { this.setting = false; }
    }, 60);
  }
  // which steps play: all four tracks, up to each one's length
  async readSteps(which = [0, 1, 2, 3], pushed = false) {
    for (const t of which) {
      const began = performance.now();
      const len = this.live?.tracks[t].len || 16;
      for (let i = 0; i < len; i++) {
        if (t === 3) { this.hits[i] = parse.drumStep(await this.link.request(CMD.DRUM_STEP, [i], { match: (a) => a[0] === i })); this.drums[i] = this.hits[i].lanes; }
        else {
          const s = parse.trackStep(await this.link.request(CMD.TRACK_STEP, [t, i], { match: (a) => a[0] === t && a[1] === i }));
          this.steps[t][i] = s; this.synth[t][i] = s.notes; this.repeats[t][i] = s.repeat;
        }
      }
      if (t === 3) {                        // each step's nudge (-32 to 31), and when it plays: 0 always, 1 only in a fill, 2 not in a fill
        this.nudge = (await this.link.request(CMD.MICRO_GET, [3])).slice(1).map((n) => n - 64);
        const f = unpack7((await this.link.request(CMD.FILL_GET, [3])).slice(1)); this.cond = this.nudge.map((_, i) => f[i >> 2] >> 2 * (i & 3) & 3);
      }
      (t === 3 ? this.drums : this.synth[t]).fill(t === 3 ? 0 : null, len); if (t < 3) this.steps[t].length = len;
      this.readAt[t] = began;
    }
    if (which.length === 4) this.stepsRead = true;
    this.emit({ type: 'steps', pushed });
  }
  isEmpty() { return this.drums.every((l) => !l) && this.synth.every((t) => t.every((s) => !s?.length)); }
  refreshSteps(t = this.live?.sel) {        // (many pushes in a row: one read, and one more after it if they go on)
    if (t === undefined) return;
    clearTimeout(this.stepTimer); (this.dirty ||= new Set()).add(t);
    this.stepTimer = setTimeout(async () => {
      if (this.refreshing || !this.dirty.size) return;
      const which = [...this.dirty]; this.dirty.clear(); this.refreshing = true;
      try { await this.readSteps(which, true); } catch { /* closed, or asked again at the next change */ } finally { this.refreshing = false; }
      if (this.dirty.size && !this.closed) this.refreshSteps([...this.dirty][0]);
    }, 60);
  }
  push(cmd, a) {
    if (cmd === CMD.STEP_CHANGED) this.refreshSteps();
    else if (cmd === CMD.RELOAD) {
      this.kitDirty = true;
      this.readTracks().then(() => this.emit({ type: 'sound', engine: a[0], preset: a[1], track: a[2] })).catch(() => {});
      this.refreshSteps(); this.refreshSettings();
    } else if (cmd === CMD.CHANGED) {
      const kit = a[0] === 0 && a[1] === this.info?.pE0 && this.live?.sel === 3;
      if (kit) { this.kitDirty = true; this.readTracks().then(() => this.emit({ type: 'sound', track: 3, preset: v14(a, 2) })).catch(() => {}); }
      else {
        if (a[0] === 1 && a[1] === 1) this.swing = v14(a, 2);
        this.emit({ type: 'param', scope: a[0], id: a[1], value: v14(a, 2) });
        if (a[0] === 0 && Object.values(PAR).includes(a[1])) this.refreshSettings();
      }
    }
  }
  // every MIDI message from the FM-1
  receive(d) {
    if (d[0] === 0xF0) this.link.receive(d);
    else if ((d[0] & 0xF0) === 0x90 || (d[0] & 0xF0) === 0x80) {
      (d[0] & 0xF0) === 0x90 && d[2] ? this.held.add(d[1]) : this.held.delete(d[1]);
      this.emit({ type: 'note', on: (d[0] & 0xF0) === 0x90 && d[2] > 0, note: d[1], vel: d[2], channel: (d[0] & 15) + 1 });
    }
  }
  async backup(progress) {
    this.paused = true;                     // (nothing else on the wire: the quickest, and the snapshot stays valid)
    try { return await backup(this.link, this.info.version, progress); } finally { this.paused = false; this.misses = 0; }
  }
}
