// SPDX-License-Identifier: GPL-3.0-only
// Makes the examples of the listening games (clips/*.mp3) by playing the real SLOOP firmware. Needs ffmpeg.
// node tools/clips.mjs [name]
import { execFileSync } from 'node:child_process';
import { Sim } from '../tests/sim.mjs';
const WK = [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23, 24, 26], k = (n) => 14 + WK[n - 1];
const SEL = 3, SEQ = 11, PLAY = 12, OCTUP = 1, KNOB = [0, 2, 3, 4, 5];
class Player extends Sim {
  hold(btn, f) { this.key(btn, 1); this.run(450); f(); this.key(btn, 0); this.run(250); }
  track(n) { this.enc(1, -3); this.enc(1, n - 1); this.run(150); }
  scale() { this.hold(SEL, () => this.enc(KNOB[2], 1)); }
  play(keys) { for (const [n, on, off = 30] of keys) { this.key(k(n), 1); this.run(on); this.key(k(n), 0); this.run(off); } }
  bars(keys, extra) {                         // one key a bar, as lessons 12 and 13 teach it
    this.hold(SEQ, () => { this.enc(KNOB[2], 5); this.enc(KNOB[4], -12); });
    keys.forEach((n, i) => { this.tap(typeof n === 'number' ? k(n) : 14 + n.any, 200, 200); this.hold(SEQ, () => { this.key(k(i + 1), 1); this.run(150); if (extra) this.enc(KNOB[3], extra); this.key(k(i + 1), 0); this.run(100); }); });
  }
  drums() { this.track(4); for (const [key, steps] of [[1, [1, 9, 11]], [3, [5, 13]], [5, [1, 3, 5, 7, 9, 11, 13, 15]]]) { this.tap(k(key), 80, 150); this.hold(SEQ, () => steps.forEach((s) => this.tap(k(s)))); } }
  chords(order) { this.track(2); this.hold(SEL, () => this.enc(KNOB[1], 1)); this.bars(order); }
  bass(keys) { this.track(1); if (keys.every(Number)) this.hold(SEL, () => this.enc(KNOB[3], 2)); this.tap(OCTUP); this.bars(keys, 3); }
  record(f) { this.run(1500); this.tape = []; f(); const t = this.tape; this.tape = null; return t; }
  // drums = [[key, steps], ...]; ghost and late change a step afterwards
  beat(drums) { this.track(4); for (const [key, steps] of drums) { this.tap(k(key), 80, 150); this.hold(SEQ, () => steps.forEach((s) => this.tap(k(s)))); } }
  change(key, s, f) { this.tap(k(key), 80, 150); this.hold(SEQ, () => { this.key(k(s), 1); this.run(200); f(); this.run(80); this.key(k(s), 0); this.run(80); }); }
  ghost(key, s, n = -2) { this.change(key, s, () => { for (let i = 0; i < -n; i++) { this.enc(KNOB[2], -1); this.run(60); } }); }
  late(key, s, n) { this.change(key, s, () => { for (let i = 0; i < Math.abs(n); i++) { this.enc(KNOB[4], Math.sign(n)); this.run(60); } }); }
  loop(bars = 4, bpm = 110, during = null) { return this.record(() => { this.key(PLAY, 1); this.run(60); this.key(PLAY, 0); if (during) during(240000 / bpm); else this.run(bars * 240000 / bpm - 60); this.tap(PLAY, 60, 900); }); }
}
const start = () => { const p = new Player(); p.scale(); return p; };
const tune = (...end) => { const p = start(); p.track(3); return p.record(() => { p.play([[5, 330], [6, 330], [7, 330], [9, 690], [8, 330], [7, 330], ...end]); p.run(900); }); };
const chords = (...keys) => { const p = start(); p.track(2); p.hold(SEL, () => p.enc(KNOB[1], 1)); return p.record(() => { p.play(keys.map((n, i) => [n, i === keys.length - 1 ? 2300 : 900, 60])); p.run(700); }); };
const band = (order, bass) => { const p = start(); p.enc(0, 20); p.drums(); p.chords(order); if (bass) p.bass(bass); p.tap(8, 60, 300); return p.loop(); };
const BASIC = [[1, [1, 5, 9, 13]], [3, [5, 13]], [5, [3, 4, 7, 8, 11, 12, 15, 16]]];
const drums = (parts, f = () => {}) => { const p = new Player(); p.beat(parts); f(p); p.tap(8, 60, 300); return p; };
const swing = (p, n) => { for (let i = 0; i < n; i++) { p.enc(KNOB[1], 1); p.run(80); } };
// two rounds of drums, then the bass joins; with a roll at the end of the second round, or without
const entry = (fill) => { const p = new Player(); p.enc(0, 20); p.beat([[1, [1, 5, 9, 13]], [3, [5, 13]], [5, [3, 7, 11, 15]]]);
  if (fill) { p.tap(k(3), 80, 150); p.hold(SEQ, () => { for (const s of [14, 15, 16]) p.tap(k(s)); }); for (const [s, n] of [[15, 1], [16, 3]]) p.change(3, s, () => p.enc(KNOB[3], n)); for (const s of [14, 15, 16]) p.change(3, s, () => p.tap(OCTUP)); }
  p.track(1); p.tap(OCTUP); p.tap(k(5), 90, 200); p.hold(SEQ, () => { for (const s of [1, 4, 7, 9, 12, 15]) p.tap(k(s)); }); p.tap(8, 60, 300);
  p.key(7, 1); p.run(450); p.tap(k(1), 80, 100); p.key(7, 0); p.run(300);
  return p.loop(4, 110, (bar) => { p.key(7, 1); p.run(bar - 200); if (fill) p.tap(k(10), 80, 0); else p.run(80); p.run(bar + 120 - 20 - 60); p.key(k(1), 1); p.run(80); p.key(k(1), 0); p.key(7, 0); p.run(2 * bar - 60); }); };
const CLIPS = {
  stiff: () => drums(BASIC).loop(2, 90),
  groove: () => drums(BASIC, (p) => { p.beat([[3, [8, 10]]]); p.ghost(3, 8); p.ghost(3, 10); p.late(3, 13, 10); swing(p, 55); }).loop(2, 90),
  full: () => drums([[1, [1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15]], [3, [5, 8, 13, 16]], [5, Array.from({ length: 16 }, (_, i) => i + 1)], [6, [2, 6, 10, 14]], [14, [1, 2, 4, 6, 7, 9, 10, 12, 14, 15]]]).loop(2, 90),
  room: () => drums([[1, [1, 8, 11]], [3, [5, 13]], [5, [3, 7, 11, 15]]]).loop(2, 90),
  'fill-no': () => entry(false),
  'fill-yes': () => entry(true),
  machine: () => drums([[1, [1, 7, 9]], [3, [5, 13]], [5, [1, 3, 5, 7, 9, 11, 13, 15]]]).loop(2, 90),
  hand: () => drums([[1, [1, 7, 9]], [3, [5, 13]], [5, [1, 3, 5, 7, 9, 11, 13, 15]]], (p) => { for (const [s, n] of [[3, 9], [5, 7], [7, -10], [9, 5], [11, 12], [13, 10], [15, -8]]) p.late(5, s, n); for (const s of [3, 7, 11, 15]) p.ghost(5, s, s === 7 ? -1 : -2); }).loop(2, 90),
  'home-away': () => tune([6, 330], [4, 1600]),            // stops one note before home
  'home-home': () => tune([6, 330], [5, 1600]),
  'chords-home': () => chords(5, 8, 9, 5),
  'chords-away': () => chords(5, 10, 8, 9),
  'four-a': () => band([5, 9, 10, 8]),
  'four-b': () => band([5, 10, 8, 9]),
  'bass-lost': () => band([5, 9, 10, 8], [{ any: 8 }, { any: 13 }, { any: 5 }, { any: 13 }]),   // black keys: C#, F#, A#, F#
  'bass-right': () => band([5, 9, 10, 8], [5, 9, 10, 8]),
};
for (const [name, make] of Object.entries(CLIPS)) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  const t = make(), n = t.length / 2 * 128, pcm = new Float32Array(2 * n);
  for (let i = 0; i < t.length / 2; i++) for (let j = 0; j < 128; j++) { pcm[2 * (i * 128 + j)] = t[2 * i][j]; pcm[2 * (i * 128 + j) + 1] = t[2 * i + 1][j]; }
  const len = n / 44100;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', '-', '-af', `loudnorm=I=-16:TP=-1.5,afade=t=out:st=${(len - 0.5).toFixed(2)}:d=0.5`, '-ar', '44100', '-ac', '1', '-b:a', '64k', '-map_metadata', '-1', new URL(`../clips/${name}.mp3`, import.meta.url).pathname], { input: Buffer.from(pcm.buffer), maxBuffer: 1e9 });
  console.log(name, len.toFixed(1), 's');
}
