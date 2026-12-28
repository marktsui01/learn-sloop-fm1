// SPDX-License-Identifier: GPL-3.0-only
// SLOOP's editor protocol (SysEx over USB-MIDI; upstream web/EDITOR_PROTOCOL.md). This page only ever READS:
// the commands it sends are the ones in CMD, and none of them changes the music, the sounds or the settings.
export const CMD = { INFO: 1, GET: 2, MICRO_GET: 39, FILL_GET: 41, NAMES: 10, WATCH: 22, CHANGED: 23, RELOAD: 24, PING: 25, STEP_CHANGED: 26,
  TRACK: 27, TRACK_STEP: 30, TRACK_PARAM: 31, TRACK_CHANGED: 32, DRUM_STEP: 33, BK_LIST: 34, BK_GET: 35, DESC: 5, LIVE: 77 };
const PUSH = new Set([CMD.CHANGED, CMD.RELOAD, CMD.STEP_CHANGED, CMD.TRACK_CHANGED]);
export const HEAD = [0xF0, 0x7D, 0x46, 0x4C];
export const frame = (cmd, args = []) => [...HEAD, cmd, ...args, 0xF7];
export const v14 = (a, i) => (a[i] | a[i + 1] << 7) - 8192;

export function unpack7(a) {
  const out = [];
  for (let i = 0; i < a.length; i += 8) for (let j = 0; j < 7 && i + 1 + j < a.length; j++) out.push(a[i + 1 + j] | (a[i] >> j & 1) << 7);
  return Uint8Array.from(out);
}
const u35 = (n) => [0, 1, 2, 3, 4].map((k) => Math.floor(n / 2 ** (7 * k)) % 128);
const unu35 = (a, i) => [0, 1, 2, 3, 4].reduce((s, k) => s + a[i + k] * 2 ** (7 * k), 0);
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
export function crc32(b) { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; }

class Reader {
  constructor(a) { this.a = a; this.i = 0; }
  b() { return this.a[this.i++] ?? 0; }
  s() { let t = ''; for (let c; (c = this.b());) t += String.fromCharCode(c); return t; }
}
export const parse = {
  info(a) {
    const r = new Reader(a), o = { version: r.s(), engines: r.b(), params: r.b(), globals: r.b(), steps: r.b(), pE0: r.b(), names: [] };
    for (let i = 0; i < o.engines; i++) o.names.push(r.s());
    o.tracks = r.b(); o.protocol = r.b();
    return o;
  },
  // the editor's LIVE state: 1 op byte, then 50 bytes
  live(a) {
    if (a.length < 32) return null;
    const f = a[1], g = a[2];
    return { playing: !!(f & 1), song: !!(f & 4), armed: !!(g & 1), canUndo: !!(g & 2), canRedo: !!(g & 4), freeTake: !!(g & 8), fill: !!(f & 16), fillNext: !!(f & 32),
      bpm: v14(a, 3), section: a[5] - 1, nextSection: a[6] - 1, mutes: a[9], solos: a[10], rec: a[11], sel: a[12], stored: a[19],
      songPlays: !!(f & 8), songRec: !!(f & 64), chain: a[7], punch: a[13], entry: a[15], entries: a[16], throws: a[33] || 0,
      tracks: [0, 1, 2, 3].map((t) => ({ step: a[20 + 3 * t], len: a[21 + 3 * t], meter: a[22 + 3 * t] })) };
  },
  track(a) {
    return { sel: a[0], tracks: Array.from({ length: a[1] }, (_, t) => ({ engine: a[2 + 6 * t], preset: a[3 + 6 * t] })) };
  },
  // -> the notes (synth tracks) of a step; time: 0 a note, 1 a tie (the note before goes on), 2 a rest; level: 0 normal, 1 ghost, 2 soft, 3 hard
  trackStep: (a) => ({ track: a[0], index: a[1], notes: Array.from(a.slice(3, 3 + a[2])), time: a[7], accent: !!(a[8] & 1), level: a[10] || 0, repeat: (a[12] || 0) + 1 }),
  // level of each drum sound of the step: 0 normal, 1 ghost, 2 soft, 3 hard; repeat: x1 to x4
  drumStep(a) {
    const bit = (i, b) => a[i + Math.floor(b / 7)] >> b % 7 & 1, two = (i, l) => bit(i, 2 * l) | bit(i, 2 * l + 1) << 1;
    const all = Array.from({ length: 16 }, (_, l) => l);
    return { index: a[0], lanes: a[1] | a[2] << 7 | a[3] << 14, level: all.map((l) => two(4, l)), repeat: all.map((l) => two(9, l) + 1) };
  },
  names(a) { const r = new Reader(a), o = { engine: r.b(), names: [] }; for (let n = r.b(); n > 0; n--) o.names.push(r.s()); return o; },
  desc(a) {
    const r = new Reader(a), o = { scope: r.b(), id: r.b(), fmt: r.b() }; r.i += 6; o.label = r.s(); o.unit = r.s(); o.names = [];
    while (r.i < a.length) o.names.push(r.s());
    return o;
  },
};

// One request at a time (the FM-1 holds a single incoming SysEx), each matched to its reply; pushes at any moment.
export class Link {
  constructor(send, { onPush = () => {}, timeout = 400 } = {}) {
    this.rawSend = send; this.onPush = onPush; this.timeout = timeout; this.queue = []; this.cur = null; this.closed = false;
  }
  request(cmd, args = [], { timeout = this.timeout, retries = 2, match = null } = {}) {
    if (this.closed) return Promise.reject(new Error('closed'));
    return new Promise((resolve, reject) => { this.queue.push({ cmd, args, timeout, retries, match, resolve, reject }); this.next(); });
  }
  next() {
    if (this.cur || this.closed || !this.queue.length) return;
    this.cur = this.queue.shift(); this.attempt();
  }
  attempt() {
    const q = this.cur;
    q.timer = setTimeout(() => {
      if (q.retries-- > 0) return this.attempt();
      this.cur = null; q.reject(new Error(`timeout: command ${q.cmd}`)); this.next();
    }, q.timeout);
    try { this.rawSend(frame(q.cmd, q.args)); }
    catch (e) { clearTimeout(q.timer); this.cur = null; q.reject(e); this.next(); }
  }
  // a complete SysEx message
  receive(d) {
    if (this.closed || d.length < 6 || HEAD.some((h, i) => d[i] !== h) || d[d.length - 1] !== 0xF7) return;
    const cmd = d[4], a = Array.from(d.slice(5, -1));
    if (PUSH.has(cmd)) return this.onPush(cmd, a);
    const q = this.cur;
    if (!q || q.cmd !== cmd || (q.match && !q.match(a))) return;
    clearTimeout(q.timer); this.cur = null; q.resolve(a); this.next();
  }
  close() {
    this.closed = true;
    if (this.cur) clearTimeout(this.cur.timer);
    for (const q of [this.cur, ...this.queue]) q?.reject(new Error('closed'));
    this.cur = null; this.queue = [];
  }
}

const b64 = (d) => { let s = ''; for (const x of d) s += String.fromCharCode(x); return btoa(s); };
// Everything on the FM-1 in one file, in the format of SLOOP's own editor, which can restore it. Reads only.
export async function backup(link, version, progress = () => {}) {
  const l = await link.request(CMD.BK_LIST, [], { timeout: 5000, retries: 0 });
  if (l[0]) throw new Error(`the FM-1 refused the backup (code ${l[0]})`);
  const items = Array.from({ length: l[1] }, (_, k) => ({ id: l[2 + 11 * k], len: unu35(l, 3 + 11 * k), crc: unu35(l, 8 + 11 * k) }));
  const total = items.reduce((s, o) => s + o.len, 0) || 1, objects = [];
  let done = 0;
  for (const o of items) {
    const data = new Uint8Array(o.len);
    for (let off = 0; off < o.len; off += 256) {
      const n = Math.min(256, o.len - off), args = [o.id, ...u35(off), n & 127, n >> 7];
      const g = await link.request(CMD.BK_GET, args, { timeout: 1500, retries: 2, match: (a) => a[0] === o.id && (a[1] || unu35(a, 2) === off) });
      const d = unpack7(g.slice(9));
      if (g[1] || d.length !== n) throw new Error(g[1] === 5 ? 'the music changed during the backup: stop playing and try again' : 'a part of the backup could not be read');
      data.set(d, off); done += n; progress(done / total);
    }
    if (crc32(data) !== o.crc) throw new Error('a part of the backup did not match its checksum: try again');
    objects.push({ id: o.id, len: o.len, crc: o.crc, data: b64(data) });
  }
  return { format: 'sloop-backup', version: 1, firmware: version, date: new Date().toISOString(), objects };
}
