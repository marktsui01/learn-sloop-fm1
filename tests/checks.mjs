// SPDX-License-Identifier: GPL-3.0-only
// Without a browser: sound comes out, the connection only reads, and following an FM-1 changes nothing on it.
import assert from 'node:assert/strict';
import { Sim } from './sim.mjs';
import { Session } from '../js/session.js';
import { crc32 } from '../js/protocol.js';
const sim = new Sim(), sent = new Set(), events = [];
sim.peak = 0; sim.run(300); const quiet = sim.peak;
sim.tap(14 + 14, 300, 100); assert(sim.peak > 0.02 && sim.peak > quiet * 4, `a key makes sound (${quiet} -> ${sim.peak})`); console.log('ok   a key makes sound, peak', sim.peak.toFixed(3));
const s = new Session((b) => { sent.add(b[4] + (b.length > 6 && [27, 77].includes(b[4]) ? `(${b.slice(5, -1)})` : '')); if (b[4] === 31) assert.equal(b.length, 8, 'TRACK_PARAM only reads'); if (b[4] === 30) assert.equal(b.length, 8); if (b[4] === 33) assert.equal(b.length, 7); sim.send(b); }, (e) => events.push(e));
sim.onmidi = (b) => s.receive(b); const clock = setInterval(() => sim.run(20), 5);
try {
  await s.open(); await s.readSteps(); assert(s.isEmpty()); assert.deepEqual(s.tracks.map((t) => t.name).slice(0, 3), ['808 BOOM', 'RHODES', 'LOFI FLUTE']); console.log('ok   reads the tracks:', s.tracks.map((t) => t.name).join(', '));
  const one = await s.backup(), two = await s.backup(); assert.equal(JSON.stringify(one.objects), JSON.stringify(two.objects)); console.log('ok   two backups are the same: following and backing up change nothing');
  for (const o of one.objects) assert.equal(crc32(Buffer.from(o.data, 'base64')), o.crc);
  const reads = ['1', '2', '39', '41', '5', '10', '22', '27', '30', '31', '33', '34', '35', '77(0)']; for (const c of sent) assert(reads.includes(c), `command ${c} is not a read`); console.log('ok   only reading commands were sent:', [...sent].join(' '));
} finally { clearInterval(clock); s.close(); }
