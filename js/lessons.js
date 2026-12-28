// SPDX-License-Identifier: GPL-3.0-only
// The lessons. A step: say (short, read aloud), more (extra detail), hi (controls to light up),
//   goal(c) -> true, or [done, of] for a progress count; no goal: the learner presses Next.
//   skip(c): true when it is already so (the step is passed over).  poll: read the steps again and again (true, or the tracks).
//   grid / lane / want: the beat grid; bars / want: the four bars of a synth track.  say, hi and want may be functions of c.
//   tell(c): something to say when the goal is not reached (null: nothing new).  carry: notes played before Next was pressed count.
//   grip: the key to hold together with a button (told to people who use a mouse).
//   game: two clips to compare: right (which one the question means), or pick (a choice, kept in memo under that name).
// c: { real (a real FM-1 is connected), memo (kept for the whole lesson), ev (the event, or null), s (session: live, drums, synth, tracks), bag (this step's own), start (live at its start) }
import { LANES, LANE_NOTE } from './session.js';

const L = (c) => c.s.live;
const noteOn = (c) => c.ev?.type === 'note' && c.ev.on;
const track = (n) => (c) => L(c).sel === n - 1;
const countNotes = (n, f = () => true) => (c) => { if (noteOn(c) && f(c)) c.bag.n = (c.bag.n || 0) + 1; return [Math.min(c.bag.n || 0, n), n]; };
const sound = (t) => `${t?.engine}/${t?.preset}`;
const newSound = (c) => {                 // (a changed step reports the track's sound too: only a different one counts)
  const now = sound(c.s.tracks[L(c).sel]), sel = L(c).sel;
  if (c.bag.of !== sel) { c.bag.of = sel; c.bag.was = c.ev?.type === 'sound' ? '' : now; }
  return now !== c.bag.was;
};
const drum = (lane) => (c) => noteOn(c) && L(c).sel === 3 && c.ev.note === LANE_NOTE[lane];
export const lit = (c, lane, steps) => steps.filter((s) => c.s.drums[s - 1] >> lane & 1).length;
const hit = (f) => (c) => noteOn(c) && L(c).sel === 3 && f(c.ev.vel);          // 42 with OCT− held, 127 with OCT+, else 100
const stepsOn = (lane, steps) => (c) => [lit(c, lane, steps), steps.length];
// The octave has moved, up (d 1) or down (-1). On the virtual FM-1 the page knows which key made each note, so any key will do.
// A real one only reports the notes: then a note one to three octaves from one heard before counts, whatever came between.
const octave = (d) => (c) => {
  if (!noteOn(c)) return false;
  const heard = c.memo.heard ||= [], { note, key } = c.ev, at = key === undefined ? null : note - key;
  const moved = at === null ? [12, 24, 36].some((n) => heard.some((h) => h.note === note - d * n)) : heard.length > 0 && (at - heard.at(-1).at) * d >= 8;
  if (moved) c.memo.heard = [];
  c.memo.heard.push({ note, at }); c.bag.n = (c.bag.n || 0) + 1;
  return moved;
};
const remember = (goal) => (c) => { if (noteOn(c)) (c.memo.heard ||= []).push({ note: c.ev.note, at: c.ev.key === undefined ? null : c.ev.note - c.ev.key }); return goal(c); };
const OCT_TELL = (name) => (c) => (noteOn(c) && c.bag.n > 1 ? `I hear your keys, but they have not moved yet. Press ${name} once, then play again. Still the same? Press OCT− and OCT+ together to go back to the middle, and try once more.` : null);
const HIT_TELL = (name) => (c) => (noteOn(c) && L(c).sel === 3 ? `That was a normal hit. Keep ${name} held down while you tap the drum.` : noteOn(c) ? 'You are not on the drums. Turn ALGORITHM to track 4.' : null);
const W = (...n) => n.map((k) => `w${k}`);
const ALLW = W(...Array.from({ length: 16 }, (_, i) => i + 1));

/* ------------------------------------------------ chords, scales and bars (lessons 10 to 13) */
// White key 5 is always home, the first note of the scale: key n plays its degree (n - 5) mod 7.
const SCALE = { 1: [0, 2, 4, 5, 7, 9, 11], 2: [0, 2, 3, 5, 7, 8, 10] };
const KEY_OF = [5, 6, 7, 8, 9, 10, 4];                                   // the white key that the lessons use for a degree
const key = (c) => { const { root, scale } = c.s.set[L(c).sel] || {}; return { root: root || 0, steps: SCALE[scale] || SCALE[1] }; };
const degree = (c, note, { root, steps } = key(c)) => steps.indexOf((note - root + 120) % 12);            // 0 to 6, or -1
export function chordDegree(c, notes) {                                    // the chord these notes make: 0 to 6, or null
  const k = key(c), have = new Set(notes.map((n) => degree(c, n, k)));
  if (have.size !== 3 || have.has(-1)) return null;
  for (let d = 0; d < 7; d++) if ([d, (d + 2) % 7, (d + 4) % 7].every((x) => have.has(x))) return d;
  return null;
}
// a chord that has just been pressed, or null (asked once per event)
const chordOn = (c) => { if (c.ev?.type !== 'note') return null; const d = chordDegree(c, [...c.s.held]), was = c.bag.chord; c.bag.chord = d; return d !== null && d !== was ? d : null; };
const stay = (d, ms = 900) => (c) => { if (chordDegree(c, [...c.s.held]) !== d) { c.bag.t = 0; return false; } c.bag.t ||= Date.now(); return Date.now() - c.bag.t >= ms; };
// three notes or more, and then this one
const walk = (d) => (c) => { c.bag.n ||= 0; if (!noteOn(c)) return false; if (degree(c, c.ev.note) === d && c.bag.n >= 3) return true; c.bag.n++; return false; };
const order = (c) => (c.memo.order === 1 ? [5, 10, 8, 9] : [5, 9, 10, 8]);
// the keys of the chords on track 2, which the bass follows (the lesson's own four when there are none)
export const follow = (c) => { const d = [0, 1, 2, 3].map((i) => chordDegree(c, c.s.synth[1][i] || [])); return d.includes(null) || L(c).tracks[1].len !== 4 ? [5, 9, 10, 8] : d.map((x) => KEY_OF[x]); };
const list = (k) => `${k.slice(0, 3).join(', ')} and ${k[3]}`;
export const barRight = (c, t, i, k) => { const n = c.s.synth[t][i] || [], d = (k + 2) % 7; return t === 1 ? chordDegree(c, n) === d : n.length === 1 && degree(c, n[0]) === d; };
const barsOn = (t, want, n) => (c) => { const w = want(c); let k = 0; for (let i = 0; i < n; i++) k += barRight(c, t, i, w[i]); return [k, n]; };
const empty = (c, t) => c.s.synth[t].every((n) => !n?.length);
const WRONG = `Wrong chord on a step? Hold SEQ and press that step to clear it. Then let go, play the right key, and put it in again.`;

// steps that several lessons share; most are passed over when it is already so
const STOP = { say: 'Press PLAY to stop your loop for now, so that you can hear better.', hi: ['PLAY'], goal: (c) => !L(c).playing, skip: (c) => !L(c).playing };
const HOME = { say: 'Look at the screen. Do you see your four tracks? If not, press HOME.', hi: ['HOME'], more: 'This matters: on some other screens, the keys write notes straight into your loop. If you get a light show, press HOME once more. Then press Next.' };
const MAJOR = (need = [0, 1, 2]) => ({ say: 'Hold SEL and turn KNOB 2 until it says MAJ.', hi: ['SEL', 'KNOB 2'], goal: (c) => need.every((t) => c.s.set[t].scale === 1), skip: (c) => need.every((t) => c.s.set[t].scale === 1),
  more: `This picks the family of notes for all three synth tracks. Already on MAJ? Turn one click away and back.` });
const NOCHORD = (t) => ({ say: 'Hold SEL and turn KNOB 1 until it says OFF. This track plays one note at a time.', hi: ['SEL', 'KNOB 1'], goal: (c) => c.s.set[t].chord === 0, skip: (c) => c.s.set[t].chord === 0 });
const TRIAD = { say: 'Hold SEL and turn KNOB 1 until it says TRIAD, so that one key plays a chord.', hi: ['SEL', 'KNOB 1'], goal: (c) => c.s.set[1].chord === 1, skip: (c) => c.s.set[1].chord === 1 };
const POLY = { say: 'The sound on this track can only play one note at a time. Turn PRESETS until the page says you got it.', hi: ['PRESETS'], goal: (c) => c.s.set[1].voice === 0, skip: (c) => c.s.set[1].voice === 0, more: 'RHODES is a good one to start with. Press HOME first if PRESETS does nothing.' };
const CLEAR = (t) => ({ hi: ['REC'], poll: [t], goal: (c) => empty(c, t), skip: (c) => empty(c, t), more: 'If you let go too early, nothing is lost: press REC again to switch recording off, and try once more.' });
const FOUR = (t) => ({ hi: ['SEQ', 'KNOB 4'], goal: (c) => L(c).tracks[t].len === 4, skip: (c) => L(c).tracks[t].len === 4 });
const SAVED = { say: 'Press PLAY to stop. SLOOP then saves your song by itself. Give it half a minute.', hi: ['PLAY'], goal: (c) => !L(c).playing, skip: (c) => !L(c).playing, more: 'It only saves while the song is stopped, so stop it before you switch off or close this page.' };

/* ------------------------------------------------ the feel of a beat (lessons 6 to 9) */
const BEAT = { hi: ['PLAY'], goal: (c) => L(c).playing, skip: (c) => L(c).playing, more: 'No beat yet? Do the lesson “Build a beat” first: this one starts from it.' };
const DRUMS = { say: 'Turn ALGORITHM to the drums: track 4.', hi: ['ALGORITHM'], goal: track(4), skip: track(4) };
const count = (c, lane) => c.s.drums.reduce((n, l) => n + (l >> lane & 1), 0);
const fewer = (lane) => (c) => { const n = count(c, lane); c.bag.was ??= n; c.bag.was = Math.max(c.bag.was, n); return n > 0 && n < c.bag.was; };
const level = (c, lane, i) => (lit(c, lane, [i]) ? c.s.hits[i - 1]?.level[lane] : null);
// a fill that key 9 started: not one that key 10 had asked for
const held = (c) => { const { fill, fillNext } = L(c); if (fillNext) c.bag.idle = false; else if (!fill) c.bag.idle = true; return fill && !!c.bag.idle; };
const song = (c) => JSON.stringify([c.s.drums, c.s.synth]);

/* ------------------------------------------------ a tune, and chords that move (lessons 14 to 16) */
const ARPOFF = { say: 'Tap ARP and turn KNOB 1 left until it says OFF, so that your chords sound together.', hi: ['ARP', 'KNOB 1'], noHow: true, goal: (c) => c.s.set[1].arp === 0, skip: (c) => c.s.set[1].arp === 0 };
// the notes of a synth track: where each starts, its pitch, how many steps it lasts, how hard it is
export function tune(c, t = 2) {
  const out = [], n = L(c).tracks[t].len;
  for (let i = 0; i < n; i++) {
    const s = c.s.steps[t][i]; if (!s) continue;
    if (s.time === 1 && out.length) out.at(-1).len++;
    else if (s.notes.length) out.push({ at: i, note: s.notes.at(-1), len: 1, level: s.accent ? 4 : s.level });
  }
  return out;
}
const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const five = (c) => { const n = [0, 2, 4, 7, 9].map((d) => NOTE[(d + (c.s.set[2].root || 0)) % 12]); return `${n.slice(0, 4).join(', ')} and ${n[4]}`; };
// the same three to eight notes, twice in a row
const twice = (c) => {
  const p = c.bag.p ||= []; if (noteOn(c)) p.push(c.ev.note);
  for (let n = 3; n <= 8; n++) if (p.length >= 2 * n && new Set(p.slice(-n)).size > 1 && p.slice(-n).join() === p.slice(-2 * n, -n).join()) return true;
  return false;
};
// the second half starts like the first, and ends somewhere else
const newEnding = (c) => {
  const h = L(c).tracks[2].len / 2, all = tune(c), a = all.filter((n) => n.at < h), b = all.filter((n) => n.at >= h);
  return a.length > 0 && b.length > 0 && a[0].at === b[0].at - h && a[0].note === b[0].note && a.at(-1).note !== b.at(-1).note;
};
// something about the tune is different from when the step began (f picks it: numbers, compared by g)
const changedTune = (f) => (c) => { const now = tune(c); c.bag.old ??= now; return f(c.bag.old, now); };
const longer = changedTune((a, b) => b.some((n) => a.some((o) => o.at === n.at && n.len > o.len)));
const force = changedTune((a, b) => b.some((n) => a.some((o) => o.at === n.at && n.level !== o.level)));
const breath = changedTune((a, b) => b.length > 0 && b.length < a.length);
const LEVELS = (name) => `Not on a note? Then the screen shows two dashes. Turn KNOB 1 a little further until the box sits on one of the coloured bars${name}.`;
const KEYSOFF = 'Keep your hands off the white keys on this screen: here they write notes into your tune. Did it happen? Hold EDIT and tap OCT− to undo.';
const NOTES = { say: 'Tap SEQ, a short press. This is your tune, drawn as a picture: high notes on top, long notes wide.', hi: ['SEQ'], noHow: true, more: KEYSOFF };
const HOMEPAGE = { say: 'Press HOME once to go back to the four tracks.', hi: ['HOME'], more: 'If you get a light show, press HOME once more to close it.' };

/* ------------------------------------------------ sounds, and whole songs (lessons 17 to 24) */
// a knob that the FM-1 reports: SLOOP's number for it, and which values count (scope 0: the selected track, 1: the whole loop)
const dial = (id, f, scope = 0) => (c) => c.ev?.type === 'param' && c.ev.scope === scope && c.ev.id === id && f(c.ev.value);
const synths = (c) => [0, 1, 2].filter((t) => !empty(c, t)).length;
const hasDrums = (c) => c.s.drums.some((l) => l);
const playing = (c) => [0, 1, 2, 3].filter((t) => !(L(c).mutes >> t & 1) && (t === 3 ? hasDrums(c) : !empty(c, t))).length;          // tracks that you can hear
const NEEDS = (f, say) => ({ say, skip: f });
const ALLON = { say: 'Is a track switched off? Hold GLO and press its key, 1 to 4, until all four are on.', hi: ['GLO', ...W(1, 2, 3, 4)], goal: (c) => !L(c).mutes && !L(c).solos, skip: (c) => !L(c).mutes && !L(c).solos, more: 'A bright tile is a track that you hear. Did you leave a solo on? Press its key, 5 to 8.' };
const LOOPMODE = { say: 'Hold SAVE and press key 13, to go back from your song to your loop.', hi: ['SAVE', 'w13'], goal: (c) => !L(c).song, skip: (c) => !L(c).song };
const SONGMODE = { say: 'Hold SAVE and press key 13. Now PLAY plays your whole song instead of the loop.', hi: ['SAVE', 'w13'], goal: (c) => L(c).song, skip: (c) => L(c).song };
const LISTEN = { hi: ['PLAY'], goal: (c) => { const l = L(c); if (l.songPlays) c.bag.saw = true; const over = c.bag.saw && !l.playing; return [over ? l.entries : Math.min(c.bag.saw ? l.entry : 0, l.entries - 1), l.entries]; }, more: 'It stops by itself at the end. Each dot on this page is one part of your song. Nothing happens when you press PLAY? Then one of the four sections is empty.' };
const UNLOCK = { hi: ['HOME'], skip: (c) => !c.real, more: 'Is the light show on? Press HOME once more to close it.' };
const saved = (n) => (c) => { const ok = L(c).section === n && !!(L(c).stored >> n & 1); if (ok && n === 2) c.memo.intro = L(c).mutes; return ok; };
const mean = (n) => n.reduce((s, x) => s + x.note, 0) / n.length;
const higher = changedTune((a, b) => a.length > 0 && a.length === b.length && mean(b) - mean(a) >= 11);
// how often a track was switched off or on
const changes = (n) => (c) => { const m = L(c).mutes; if (c.bag.m !== undefined && c.bag.m !== m) c.bag.n = (c.bag.n || 0) + 1; c.bag.m = m; return [Math.min(c.bag.n || 0, n), n]; };
// the same, but only close to the first beat of a bar (the drums count sixteen steps a bar)
const onOne = (c) => {
  const { mutes: m, tracks, playing: on } = L(c), at = tracks[3].step % 16;
  if (on && c.bag.m !== undefined && c.bag.m !== m) {
    if (at <= 3 || at >= 14) { c.bag.n = (c.bag.n || 0) + 1; c.bag.late = c.bag.n < 3 ? 'Right on the “one”! Once more.' : ''; } else c.bag.late = `That was near beat ${Math.floor(at / 4) + 1}. Count along, and wait for the “one”.`;
  }
  c.bag.m = m; return [Math.min(c.bag.n || 0, 3), 3];
};
const BUILD = ['First: hold GLO and press keys 1 and 4.', 'Good. It floats. Now hold FX and one of the white keys, for example key 10.', 'And now everything back: hold GLO and press keys 1 and 4 again.'];
const build = (c) => { const i = c.bag.i ||= 0, l = L(c); if ((i === 0 && (l.mutes & 9) === 9) || (i === 1 && l.punch) || (i === 2 && !(l.mutes & 9) && !l.punch)) c.bag.i++; return [c.bag.i, 3]; };
const ORDER = [0, 1, 0, 1, 3], PART = ['the verse, key 1', 'the chorus, key 2', 'the intro, key 3', 'the ending, key 4'];
const playNext = (c) => (!L(c).playing ? 'Press PLAY to begin.' : L(c).nextSection === ORDER[c.bag.i] ? 'Good. It starts on the next bar.' : `Next: ${PART[ORDER[c.bag.i]]}. Take your time, and let go of SAVE after the key.`);
// a performance: a new section, a track off or on, an effect, and then the end
const show = (c) => {
  const b = c.bag, l = L(c); b.sec ??= l.section; b.m ??= l.mutes;
  if (l.playing) { b.section ||= l.section !== b.sec; b.mute ||= l.section === b.sec && l.mutes !== b.m; b.fx ||= !!l.punch; b.on = true; b.sec = l.section; b.m = l.mutes; }
  const n = !!b.section + !!b.mute + !!b.fx; return [n + (n === 3 && b.on && !l.playing ? 1 : 0), 4];
};
const showLeft = (c) => { const b = c.bag, left = [!b.section && 'another section', !b.mute && 'a track off or on', !b.fx && 'an effect'].filter(Boolean); return !L(c).playing && !b.on ? 'Press PLAY to begin.' : left.length ? `Still to come: ${left.join(', ')}.` : 'You did it all. Find a good moment to end, and press PLAY.'; };

export const LESSONS = [
  { id: 'hello', no: 1, title: 'Hello, SLOOP!', sub: 'Keys, octaves and sounds', color: 'blue', steps: [
    { say: 'This is the FM-1. SLOOP turns it into a little band: three synths and a drum machine. Let’s make some noise!',
      more: 'Everything here is the real SLOOP firmware, so what you learn works the same on a real FM-1.' },
    { say: 'Turn the ALGORITHM knob until track 1, the blue one, lights up.', hi: ['ALGORITHM'], goal: track(1), skip: track(1),
      more: 'ALGORITHM always picks the track you play: 1 blue, 2 green, 3 yellow, 4 orange.' },
    { say: 'Tap a key. Any key!', hi: ALLW, goal: countNotes(1),
      more: 'On a computer keyboard: A S D F G H J K L are white keys, and W E T Y U O P are black ones.' },
    { say: 'Great! Now find five different notes.', hi: ALLW,
      goal: remember((c) => { c.bag.set ||= new Set(); if (noteOn(c)) c.bag.set.add(c.ev.note); return [Math.min(c.bag.set.size, 5), 5]; }),
      more: 'Low notes are on the left and high notes on the right. Track 1 starts with a deep bass called 808 BOOM. Small laptop speakers may struggle with it, so try headphones.' },
    { say: 'Play a key. Press OCT+ once and let go. Then play again. Hear it jump up?', hi: ['OCT+'], goal: octave(1), tell: OCT_TELL('OCT+'),
      more: 'An octave is the same note, only higher. You can go up more than once. This is what OCT+ and OCT− do on the three synth tracks. On the drum track they do something else: lesson 2 shows you.' },
    { say: 'Now the other way: press OCT− once, let go, and play again.', hi: ['OCT−'], goal: octave(-1), tell: OCT_TELL('OCT−'),
      more: 'Press OCT− and OCT+ together to come back to the middle.' },
    { say: 'Turn PRESETS to try a different sound.', hi: ['PRESETS'], goal: newSound,
      more: 'There are 153 sounds. Changing the sound never changes the notes you have recorded.' },
    { say: 'Play your new sound. Four notes, please!', hi: ALLW, goal: countNotes(4) },
    { say: 'MASTER is the volume. Turn it to where it feels nice. You did it!', hi: ['MASTER'],
      more: 'MASTER is the only knob SLOOP does not report over USB, so press Next when you are happy.' },
  ] },

  { id: 'tracks', no: 2, title: 'Meet the band', sub: 'Four tracks and a drum kit', color: 'green', steps: [
    { say: 'SLOOP has four tracks, like four friends in a band. Turn ALGORITHM to number 2, the green one.', hi: ['ALGORITHM'], goal: track(2),
      more: 'The screen takes the colour of the track you are on.' },
    { say: 'Say hello to track 2. Play three notes.', hi: ALLW, goal: countNotes(3) },
    { say: 'Now track 3, the yellow one.', hi: ['ALGORITHM'], goal: track(3) },
    { say: 'Three notes on this one too.', hi: ALLW, goal: countNotes(3),
      more: 'Tracks 1, 2 and 3 are all synths. Any of them can be the bass, the chords or the tune.' },
    { say: 'And now track 4, the orange one. This is the drummer!', hi: ['ALGORITHM'], goal: track(4) },
    { say: 'Each white key is a different drum. The first white key is the kick. Boom!', hi: ['w1'], goal: drum(0) },
    { say: 'The third white key is the snare.', hi: ['w3'], goal: drum(2) },
    { say: 'The fifth white key is the hi-hat. Tss!', hi: ['w5'], goal: drum(4),
      more: `All sixteen, from left to right: ${LANES.join(', ').toLowerCase()}.` },
    { say: 'On the drums, the OCT buttons change how hard you hit. Hold OCT− and tap the snare. So soft!', hi: ['OCT−', 'w3'], goal: hit((v) => v < 100), tell: HIT_TELL('OCT−'),
      more: `Drummers call this a ghost note. The keys cannot feel how hard you press, so you hold OCT− instead.` },
    { say: 'Now hold OCT+ and tap the snare. Bang!', hi: ['OCT+', 'w3'], goal: hit((v) => v > 100), tell: HIT_TELL('OCT+'),
      more: `That is a hard hit. Let go and your hits are normal again. On tracks 1, 2 and 3, the same buttons change the octave.` },
    { say: 'Play this: kick, hat, snare, hat. Take your time.', hi: W(1, 5, 3),
      goal: (c) => {
        const want = [0, 4, 2, 4].map((l) => LANE_NOTE[l]);
        c.bag.i ??= 0;
        if (noteOn(c)) c.bag.i = c.ev.note === want[c.bag.i] ? c.bag.i + 1 : c.ev.note === want[0] ? 1 : 0;
        return [c.bag.i, 4];
      }, more: 'White keys 1, 5, 3, 5. That is the heart of thousands of songs.' },
    { say: 'Turn PRESETS to swap the whole drum kit.', hi: ['PRESETS'], goal: newSound,
      more: 'There are kits for house, techno, trap, lo-fi, jazz and more.' },
    { say: 'Play the new kit. Six hits!', hi: ALLW, goal: countNotes(6) },
  ] },

  { id: 'beat', no: 3, title: 'Build a beat', sub: 'Place drums on 16 steps', color: 'orange', writes: true, steps: [
    { say: 'A beat is a row of 16 little boxes. The FM-1 runs along them, round and round. Let’s fill some in!', grid: true,
      more: 'Each box is called a step. Four steps make one beat, and all 16 make one bar.' },
    { say: 'First, a clean page. Press ENV, then press SAVE until the bottom of the screen says TOOLS. Turn KNOB 4 one click right, then one more.',
      hi: ['ENV', 'SAVE', 'KNOB 4'], poll: true, goal: (c) => (c.memo.cleaned = c.s.stepsRead && c.s.isEmpty() && L(c).tracks[3].len === 16), skip: (c) => c.s.isEmpty() && L(c).tracks[3].len === 16,
      more: 'This is called NEW. Look at the bottom of the screen before you turn: on the page called SECTION, the same knob saves over a section instead. The first click arms it and the second one does it, so be quick: you have about a second and a half. It empties the loop you are working on, but not your saved sections A to D. To keep your loop, press Skip instead, but then the next steps may look different.' },
    { say: 'All clean! Press HOME once to go back to the four tracks.', hi: ['HOME'], skip: (c) => !c.memo.cleaned,
      more: 'If you press it again you get a light show. Press HOME once more to close it.' },
    { say: 'Turn ALGORITHM to the drums: track 4.', hi: ['ALGORITHM'], goal: track(4), skip: track(4) },
    { say: 'Tap the kick, so SLOOP knows which drum you want.', hi: ['w1'], goal: drum(0) },
    { say: 'Hold SEQ. The 16 white keys turn into the 16 steps! While you hold it, press keys 1, 5, 9 and 13.', hi: ['SEQ', ...W(1, 5, 9, 13)], grid: true, lane: 0, want: [1, 5, 9, 13], poll: true,
      goal: stepsOn(0, [1, 5, 9, 13]), more: `Pressed the wrong one? Press it again to clear it.` },
    { say: 'Let go of SEQ and press PLAY.', hi: ['PLAY'], grid: true, goal: (c) => L(c).playing, more: 'Four kicks, one on every beat. This is called “four on the floor”.' },
    { say: 'Now the snare. Tap white key 3 to choose it.', hi: ['w3'], goal: drum(2), more: 'You can leave the beat playing.' },
    { say: 'Hold SEQ and press keys 5 and 13.', hi: ['SEQ', ...W(5, 13)], grid: true, lane: 2, want: [5, 13], poll: true, goal: stepsOn(2, [5, 13]),
      more: `The snare answers the kick on beats 2 and 4.` },
    { say: 'Last one: let go of SEQ and tap the hi-hat, white key 5.', hi: ['w5'], goal: drum(4) },
    { say: 'Hold SEQ and press keys 3, 7, 11 and 15.', hi: ['SEQ', ...W(3, 7, 11, 15)], grid: true, lane: 4, want: [3, 7, 11, 15], poll: true, goal: stepsOn(4, [3, 7, 11, 15]),
      more: 'These fall exactly between the kicks. That is what makes people bounce.' },
    { say: 'Faster or slower? Let go of SEQ and turn SELECT to change the speed by at least five.', hi: ['SELECT'], grid: true,
      goal: (c) => [Math.min(Math.abs(L(c).bpm - c.start.bpm), 5), 5], more: 'The big number on the screen is the speed, in beats per minute. Hip-hop is often around 90, house around 120.' },
    { say: 'That is a real beat, and you made it! Keep it for the next lesson.', grid: true,
      more: 'SLOOP saves your loop by itself a few seconds after you stop playing.' },
  ] },

  { id: 'bass', no: 4, title: 'Record a bass line', sub: 'REC, layer and undo', color: 'blue', writes: true, steps: [
    { say: 'Time to play along with your beat! Press PLAY if it is not playing yet.', hi: ['PLAY'], goal: (c) => L(c).playing, skip: (c) => L(c).playing,
      more: 'No beat yet? Do the lesson “Build a beat” first. It is more fun with drums.' },
    { say: 'Turn ALGORITHM to track 1, the blue one.', hi: ['ALGORITHM'], goal: track(1), skip: track(1) },
    { say: 'Just practise first. Play one low note on each beat. Nothing is recorded yet.', hi: W(1, 2, 3, 4, 5), goal: countNotes(6),
      more: 'The PLAY light flashes on every beat. Try to press together with it.' },
    { say: 'Ready? Press REC. The red light means it is listening.', hi: ['REC'], goal: (c) => !!(L(c).rec & 1),
      more: 'Just a tap! Holding REC for two seconds clears the track.' },
    { say: 'Play four notes. They come back when the loop goes round!', hi: W(1, 2, 3, 4, 5), carry: true, goal: countNotes(4, (c) => !!(L(c).rec & 1)),
      more: 'A little early or late is fine. SLOOP moves each note onto the nearest step.' },
    { say: 'Press REC again to stop recording.', hi: ['REC'], goal: (c) => !(L(c).rec & 1), skip: (c) => !(L(c).rec & 1), more: 'Now listen. The FM-1 plays your notes by itself.' },
    { say: 'Oops button! Hold EDIT and tap OCT− to undo what you recorded.', hi: ['EDIT', 'OCT−'], goal: (c) => L(c).canRedo && !L(c).canUndo,
      more: `Undo remembers one thing: the last recording or the last change.` },
    { say: 'Bring it back: hold EDIT and tap OCT+.', hi: ['EDIT', 'OCT+'], goal: (c) => L(c).canUndo && !L(c).canRedo },
    { say: 'Now track 2. Let go of EDIT and turn ALGORITHM to the green one.', hi: ['ALGORITHM'], goal: track(2) },
    { say: 'Press REC, play three notes or more, then press REC again.', hi: ['REC', ...ALLW],
      goal: (c) => { const on = !!(L(c).rec & 2); if (noteOn(c) && on) c.bag.n = (c.bag.n || 0) + 1; return [Math.min(c.bag.n || 0, 3) + (c.bag.n >= 3 && !on ? 1 : 0), 4]; },
      more: 'You can press several keys at the same time for a chord. If you don’t like it, undo and try again.' },
    { say: 'Drums, bass and a tune: your first song. Take a bow!', more: 'You can record as many layers as you like: press REC while it plays and add more.' },
  ] },

  { id: 'mix', no: 5, title: 'Mix and switch', sub: 'Mute, solo and sections', color: 'yellow', writes: true, sections: true, steps: [
    { say: 'Now you are the DJ. Press PLAY to start your loop.', hi: ['PLAY'], goal: (c) => L(c).playing, skip: (c) => L(c).playing,
      more: 'This lesson works best after “Build a beat” and “Record a bass line”.' },
    { say: 'Hold GLO and press white key 1. The bass goes quiet!', hi: ['GLO', 'w1'], goal: (c) => !!(L(c).mutes & 1),
      more: `This is called mute. Keys 1 to 4 mute tracks 1 to 4.` },
    { say: 'Press GLO and key 1 again to bring it back.', hi: ['GLO', 'w1'], goal: (c) => !(L(c).mutes & 1) },
    { say: 'Hold GLO and press key 8. Only the drums are left!', hi: ['GLO', 'w8'], goal: (c) => !!(L(c).solos & 8),
      more: 'This is called solo. Keys 5 to 8 solo tracks 1 to 4.' },
    { say: 'Press GLO and key 8 again, and everyone is back.', hi: ['GLO', 'w8'], goal: (c) => !L(c).solos },
    { say: 'Let’s save this loop. Let go of GLO and press PLAY to stop.', hi: ['PLAY'], goal: (c) => !L(c).playing },
    { say: 'Hold SAVE and press key 5. Your loop is now saved as section A.', hi: ['SAVE', 'w5'], goal: (c) => L(c).section === 0 && !!(L(c).stored & 1), manualIf: (c) => c.start.section === 0 && !!(c.start.stored & 1),
      more: 'If something was saved there already, SLOOP asks you to press the key again. That replaces the old section A.' },
    { say: 'Now make a change. Let go of SAVE, go to track 4 and turn PRESETS to another drum kit.', hi: ['ALGORITHM', 'PRESETS'],
      goal: (c) => { const k = c.s.tracks[3]?.preset; c.bag.kit ??= k; return L(c).sel === 3 && k !== c.bag.kit; } },
    { say: 'Hold SAVE and press key 6. That is section B.', hi: ['SAVE', 'w6'], goal: (c) => L(c).section === 1 && !!(L(c).stored & 2), more: 'If SLOOP asks, press the key again to replace the old section B.' },
    { say: 'Let go of SAVE and press PLAY.', hi: ['PLAY'], goal: (c) => L(c).playing },
    { say: 'Hold SAVE, press key 1 for section A, and let go. It waits for the next bar, so it is always in time.', hi: ['SAVE', 'w1'], goal: (c) => L(c).playing && L(c).section === 0 },
    { say: 'Now hold SAVE again, press key 2 for section B, and let go!', hi: ['SAVE', 'w2'], goal: (c) => L(c).playing && L(c).section === 1,
      more: 'If you keep SAVE held and press both keys, SLOOP plays A and B in turn. That is called a chain. Press one section by itself to stop it.' },
    { say: 'Verse and chorus, just like that. You can play SLOOP!',
      more: 'Keep going: save sections C and D with keys 7 and 8. Hold SAVE and tap several of keys 1 to 4 to make a chain.' },
  ] },

  { id: 'groove', no: 6, title: 'Give it groove', sub: 'Late, quiet and alive', color: 'orange', writes: true, warn: 'This lesson changes the beat on track 4. Your other tracks stay.', steps: [
    { say: 'The same beat, twice. Which one makes you want to move?', game: { clips: ['stiff', 'groove'], right: 1,
      yes: 'You feel it too! Let’s find out what changed.', no: 'Many people pick the second one, but there is no wrong answer. Listen to the hi-hats: in one, some come a little late.' },
      more: 'Both beats use the same drums on the same steps at the same speed. Only the timing and the loudness are different.' },
    HOME, DRUMS,
    { ...BEAT, say: 'Press PLAY to start your beat.' },
    { say: 'First, more hi-hats. Tap the hi-hat, white key 5.', hi: ['w5'], goal: drum(4) },
    { say: 'Hold SEQ and press keys 4, 8, 12 and 16.', hi: ['SEQ', ...W(4, 8, 12, 16)], grid: true, lane: 4, want: [4, 8, 12, 16], poll: [3], goal: stepsOn(4, [4, 8, 12, 16]), more: 'Pressed the wrong one? Press it again to clear it.' },
    { say: 'Let go of SEQ. You see your four tracks again. Now turn KNOB 1 slowly to the right, to 50 or so. Hear the hats lean back?', hi: ['KNOB 1'], goal: (c) => c.s.swing >= 40,
      more: 'The screen shows this as SWING. If it says something else, press HOME until you see the four tracks. Every second step now comes a little late, and the later it comes, the more it bounces.' },
    { say: 'Play with it. Go all the way to 100, then back to 0. Stop where your head starts to nod.', hi: ['KNOB 1'], grid: true, more: 'Between 20 and 60 is a good place to look. Press Next when you like it.' },
    { say: 'Next, a very quiet drum. Tap the snare, white key 3.', hi: ['w3'], goal: drum(2) },
    { say: 'Hold SEQ, then hold key 8 and turn KNOB 2 left until it says GHOST. A tiny snare, just before the beat.', hi: ['SEQ', 'w8', 'KNOB 2'], grip: 'key 8', grid: true, lane: 2, want: [8], poll: [3],
      goal: (c) => level(c, 2, 8) === 1, more: 'KNOB 2 goes through GHOST, SOFT, NORM and HARD. Tapping key 8 by itself switches the snare on that step on and off.' },
    { say: 'You choose: where else would a ghost snare feel good? Try step 10 or step 15.', hi: ['SEQ', ...W(10, 15), 'KNOB 2'], grip: 'the key of the step', grid: true, lane: 2, poll: [3],
      more: 'You should miss it when it is gone, but hardly notice it when it is there. Press Next when you like it.' },
    { say: 'Last trick: a lazy snare. Hold SEQ, hold key 13 and turn KNOB 4 right, to about 12.', hi: ['SEQ', 'w13', 'KNOB 4'], grip: 'key 13', grid: true, poll: [3],
      goal: (c) => c.s.nudge[12] >= 8, more: 'This moves everything on step 13 a tiny bit late. Turn it back to 0 if you like it better without.' },
    { say: 'Let go of everything and listen to a few rounds. Does it feel different from the beat you started with?', hi: [], grid: true, more: 'To compare, turn KNOB 1 to 0, and then back to your number.' },
    SAVED,
    { say: 'That feeling is called groove. Swing makes every second step late, and the quiet hits are called ghost notes.', more: 'Real drummers do all of this without thinking. That is why a perfect beat can sound like a machine.' },
  ] },

  { id: 'room', no: 7, title: 'Leave some room', sub: 'Silence is part of the beat', color: 'orange', writes: true, warn: 'This lesson takes drums away from the beat on track 4. Your other tracks stay.', steps: [
    { say: 'Two beats. In which one can you hear every drum clearly?', game: { clips: ['full', 'room'], right: 1,
      yes: 'Yes. It has fewer drums, and each one counts more.', no: 'Try again and listen to the kick. In the first one it is hard to find.' }, more: 'The second one has about half as many hits as the first.' },
    HOME, DRUMS,
    { ...BEAT, say: 'Press PLAY to start your beat.' },
    { say: 'Let’s take something away. Hold EDIT, then hold white key 5 while the loop goes round once. Bye-bye, hi-hats!', hi: ['EDIT', 'w5'], grid: true, poll: [3], goal: (c) => c.s.stepsRead && count(c, 4) === 0,
      more: 'While you hold them, SLOOP erases that drum from every step it passes. Changed your mind? Hold EDIT and tap OCT− to undo.' },
    { say: 'Let go of EDIT and listen to two rounds. What do you hear now that you did not hear before?', hi: [], grid: true, more: 'Maybe the kick sounds bigger. Maybe you can hear the bass better. Press Next when you have listened.' },
    { say: 'Now bring back only a few hats. Tap white key 5 to choose the hi-hat.', hi: ['w5'], goal: drum(4) },
    { say: 'You choose: hold SEQ and put hats on two to four steps. Anywhere you like!', hi: ['SEQ', ...ALLW], grid: true, poll: [3], goal: (c) => { const n = count(c, 4); return n > 4 ? false : [Math.min(n, 2), 2]; },
      more: 'Not sure? Try 7 and 15, or 3, 11 and 15. More than four is too many this time: press a step again to clear it.' },
    { say: 'Now the kick. Let go of SEQ and tap white key 1.', hi: ['w1'], goal: drum(0) },
    { say: 'Hold SEQ and take away one kick. Which one can you do without?', hi: ['SEQ'], grid: true, poll: [3], goal: fewer(0), more: 'The bright keys are the kicks. Press one to clear it, and press it again to bring it back. Most people keep the one on step 1.' },
    { say: 'The biggest trick of all: silence. Let go of SEQ, hold GLO and press key 4. The drums are gone!', hi: ['GLO', 'w4'], goal: (c) => !!(L(c).mutes & 8), skip: (c) => !!(L(c).mutes & 8), more: 'If track 4 is the only track you have, everything is silent now. That is fine.' },
    { say: 'Count to four, slowly. Then press key 4 again, right on a “one”. Boom!', hi: ['GLO', 'w4'], goal: (c) => !(L(c).mutes & 8), more: 'The PLAY light flashes on every beat. Dance music does this all the time: take the beat away, wait, and bring it back.' },
    { say: 'Try it a few more times. How long can you wait before it gets boring?', hi: ['GLO', 'w4'], more: 'Two beats is a hiccup. Four is a surprise. Sixteen is a whole new part. Leave the drums on, and press Next.' },
    SAVED,
    { say: 'A silent step is called a rest. It is not nothing: it is the room that the other sounds need.', more: 'When a song feels crowded, take something away before you add something new.' },
  ] },

  { id: 'fill', no: 8, title: 'Something is coming', sub: 'Rolls and fills', color: 'orange', writes: true, warn: 'This lesson adds drums to the beat on track 4. Your other tracks stay.', steps: [
    { say: 'In both of these, the bass comes in halfway. In which one do you feel it coming?', game: { clips: ['fill-no', 'fill-yes'], right: 1,
      yes: 'Yes! The drums told you.', no: 'Listen to the drums right before the bass comes in. In the second one, they do something.' }, more: 'The bass comes in at the same moment in both.' },
    HOME, DRUMS,
    { ...BEAT, say: 'Press PLAY to start your beat.' },
    { say: 'Hold ARP, then hold white key 3. Rrrrr! The snare repeats by itself, always in time.', hi: ['ARP', 'w3'], more: 'The page can’t see this one, so press Next when you have heard it.' },
    { say: 'Keep holding ARP and turn KNOB 1. That is the speed of the roll. Try them all!', hi: ['ARP', 'w3', 'KNOB 1'], grip: 'key 3', goal: (c) => c.ev?.type === 'param' && c.ev.scope === 1 && c.ev.id === 30, more: 'Slow rolls build up. Fast ones buzz. Try it on the hi-hat too, white key 5.' },
    { say: 'Now let’s build a roll that waits for you. Let go of ARP and tap the snare, white key 3.', hi: ['w3'], goal: drum(2) },
    { say: 'Hold SEQ and press keys 14 and 16. Two more snares, at the very end of the loop.', hi: ['SEQ', ...W(14, 16)], grid: true, lane: 2, want: [14, 16], poll: [3], goal: stepsOn(2, [14, 16]) },
    { say: 'Keep holding SEQ. Hold key 16 too, and turn KNOB 3 right until it says x4. That snare now plays four times.', hi: ['SEQ', 'w16', 'KNOB 3'], grip: 'key 16', grid: true, poll: [3], goal: (c) => (lit(c, 2, [16]) ? [c.s.hits[15].repeat[2], 4] : false),
      more: 'If the wrong drum rolls, turn KNOB 1 until the screen says SNARE, and then turn KNOB 3.' },
    { say: 'Nice, but not every time, please! Hold SEQ, hold key 16 and press OCT+ once. The screen says FILL ONLY.', hi: ['SEQ', 'w16', 'OCT+'], grip: 'key 16', grid: true, poll: [3], goal: (c) => c.s.cond[15] === 1,
      more: 'Now everything on step 16 waits until you ask for it. Pressed OCT+ too often? Keep pressing: it goes round in a circle.' },
    { say: 'The same for step 14: hold SEQ, hold key 14 and press OCT+ once.', hi: ['SEQ', 'w14', 'OCT+'], grip: 'key 14', grid: true, poll: [3], goal: (c) => c.s.cond[13] === 1 },
    { say: 'Let go of everything. The roll is hiding. Now hold GLO and press key 10: the next round brings it out!', hi: ['GLO', 'w10'], grid: true, goal: (c) => L(c).fill || L(c).fillNext, more: 'It waits for the next “one”, plays for a whole round, and then hides again.' },
    { say: 'Now like a real song: count three rounds of the loop, press key 10 during the third, and hear it on the fourth.', hi: ['GLO', 'w10'], grid: true, more: 'Most songs move in groups of four. That is why a fill feels right at the end of the fourth. Press Next when it worked.' },
    { say: 'You choose: hold GLO and press key 9. The roll plays only while you hold it. Which way do you like more?', hi: ['GLO', 'w9'], grid: true, goal: held, more: 'Key 10 is safer, because it is always in time. Key 9 is more fun. Hold it near the end of the round, or you will miss the roll.' },
    SAVED,
    { say: 'That is called a fill. It tells everybody: something new is coming.', more: 'After a fill, change something: bring in the bass, take away the hats, or go to another section.' },
  ] },

  { id: 'free', no: 9, title: 'Your own timing', sub: 'Play first, let the FM-1 follow', color: 'orange', writes: true, warn: 'This lesson saves your loop as section C, replacing what is there. Then it empties the loop, and brings it back at the end.', steps: [
    { say: 'One of these was played by a machine, and one by a hand. Which one is the hand?', game: { clips: ['machine', 'hand'], right: 1,
      yes: 'Yes! A little early, a little late, some louder, some softer.', no: 'It is the second one. Listen for hits that come a tiny bit early or late.' }, more: 'Neither is better. Machines are great for dancing, and hands are great for feeling.' },
    STOP, HOME,
    { say: 'Your song is safe first. Hold SAVE and press key 7. That keeps it as section C.', hi: ['SAVE', 'w7'], goal: (c) => { const ok = L(c).section === 2 && !!(L(c).stored & 4); if (ok) c.memo.song = song(c); return ok; },
      manualIf: (c) => L(c).section === 2 && !!(L(c).stored & 4), more: 'If something was saved there already, SLOOP asks you to press the key again. Don’t skip this step: the next one empties the loop.' },
    { say: 'Now an empty page. Let go of SAVE and press ENV. Then press SAVE until the bottom of the screen says TOOLS. Turn KNOB 4 one click right, then one more.',
      hi: ['ENV', 'SAVE', 'KNOB 4'], poll: true, goal: (c) => (c.memo.cleaned = c.s.stepsRead && c.s.isEmpty()), skip: (c) => { c.memo.song ??= song(c); return c.s.isEmpty(); }, noHow: true,
      more: 'Look at the bottom of the screen before you turn: on the page called SECTION, the same knob saves over a section instead. The first click arms it and the second one does it, so be quick: you have about a second and a half. Your sections stay. If you did not save your song yet, go Back first.' },
    { say: 'All clean! Press HOME once to go back to the four tracks.', hi: ['HOME'], skip: (c) => !c.memo.cleaned },
    DRUMS,
    { say: 'Practise first: kick, snare, kick, snare. White keys 1 and 3. Any speed that feels good.', hi: W(1, 3), goal: countNotes(8), more: 'Tap your foot. The kick is the step, and the snare is the answer.' },
    { say: 'Press REC. The screen says PLAY FREELY. Nothing happens until your first note.', hi: ['REC'], goal: (c) => L(c).armed || L(c).freeTake, more: 'Under KNOB 1 it should say FREE. If it says TEMPO, turn KNOB 1 left.' },
    { say: 'Turn KNOB 4 left, so that QUANT says OFF. Now SLOOP keeps your timing exactly as you play it.', hi: ['KNOB 4'], more: 'With QUANT on, SLOOP moves every note onto the nearest step. That is neat, but it is not you. Press Next when it says OFF.' },
    { say: 'Play kick, snare, kick, snare, and go round twice. Then, where the next kick would come, press REC instead!', hi: [...W(1, 3), 'REC'], poll: [3], goal: (c) => L(c).playing && !L(c).armed && !L(c).freeTake && c.s.drums.some((l) => l),
      more: 'The loop starts by itself the moment you press REC. If you lose your way, press PLAY to drop it, press REC, and start again.' },
    { say: (c) => `Listen: that is you! SLOOP found your speed: ${L(c).bpm} beats per minute.`, hi: [], grid: true, more: 'Does it stumble where it goes round? Then REC came a little early or late. That happens to everybody.' },
    { say: 'Want another try? Press PLAY to stop, hold REC until the ring is full, and then press REC and play again.', hi: ['PLAY', 'REC'], grid: true, more: 'Two or three tries is normal. Press Next when you are happy with it.' },
    { say: 'Do you want to keep it? Press PLAY to stop, then hold SAVE and press key 8. That is section D. Or press Next to let it go.', hi: ['PLAY', 'SAVE', 'w8'], more: 'If something was saved in D already, SLOOP asks you to press the key again. That replaces it.' },
    { ...STOP, say: 'Press PLAY to stop.' },
    { say: 'Now your song again. Hold SAVE and press key 3.', hi: ['SAVE', 'w3'], poll: true, goal: (c) => !!c.memo.song && song(c) === c.memo.song && !L(c).playing, more: 'Keys 1 to 4 bring back sections A to D. While the loop is stopped, it happens at once.' },
    { say: 'Last, tidy up. Let go of SAVE, press REC, turn KNOB 4 right so that QUANT says ON, and press REC again.', hi: ['REC', 'KNOB 4'], goal: (c) => { if (L(c).armed) c.bag.on = true; return !!c.bag.on && !L(c).armed; }, more: 'The FM-1 remembers this setting. With it on, the notes you record later land neatly on the steps.' },
    { say: 'You played, and the machine followed you. Next, let’s find the notes that belong together!', more: 'The free take works on any track, as long as the loop is empty. It is a great way to catch an idea before it is gone.' },
  ] },

  { id: 'key', no: 10, title: 'Home', sub: 'The notes that fit together', color: 'yellow', writes: true, warn: 'This lesson changes the key settings of your three synth tracks. The notes you have recorded stay.', steps: [
    { say: 'You know more about music than you think. Listen to these two little tunes. Which one sounds finished?', game: { clips: ['home-away', 'home-home'], right: 1,
      yes: 'Yes! It came home. Nobody had to teach you that.', no: 'Most people hear it in the second one. Listen to the very last note of each.' },
      more: 'Both tunes are the same until the last note. The second one ends on a note that feels like home.' },
    STOP,
    { say: 'Let’s find home on the FM-1. Turn ALGORITHM to track 3, the yellow one.', hi: ['ALGORITHM'], goal: track(3), skip: track(3) },
    { ...MAJOR(), say: 'Hold SEL and turn KNOB 2 until the screen says MAJ.' },
    { say: 'Still holding SEL, turn KNOB 3 until it says WHITE.', hi: ['SEL', 'KNOB 3'], goal: (c) => c.s.set[2].keys === 2, skip: (c) => c.s.set[2].keys === 2,
      more: `Now the white keys play only notes that fit together, and the black keys are silent.` },
    { ...NOCHORD(2), say: 'One more thing: hold SEL and turn KNOB 1 until it says OFF.' },
    { say: 'Let go of SEL and play any white keys you like. Eight notes. Nothing can sound wrong!', hi: ALLW, goal: countNotes(8) },
    { say: 'White key 5 is home. Play it three times and remember it.', hi: ['w5'], goal: countNotes(3, (c) => degree(c, c.ev.note) === 0) },
    { say: 'Now go for a walk: play a few white keys, then come back to key 5.', hi: ALLW, goal: walk(0), more: 'Any keys, any order. Three or more, and then key 5.' },
    { say: 'Walk again, but this time stop on key 4, right next to home.', hi: ALLW, goal: walk(6), more: 'Three keys or more, and then key 4. Leave it hanging there.' },
    { say: 'It wants to go somewhere, doesn’t it? Play key 5.', hi: ['w5'], goal: (c) => noteOn(c) && degree(c, c.ev.note) === 0 },
    { say: 'Now change the mood. Hold SEL and turn KNOB 2 one click right, to MIN.', hi: ['SEL', 'KNOB 2'], goal: (c) => c.s.set[2].scale === 2 },
    { say: 'Let go of SEL and walk home again. Does it feel different?', hi: ALLW, goal: walk(0), more: 'Many people call this one darker or sadder. There is no right answer: it is what you hear.' },
    { ...MAJOR(), say: 'For this song, let’s take the bright one. Hold SEL and turn KNOB 2 back to MAJ.' },
    { say: 'Notes that fit together are called a scale. MAJ is short for major, and MIN for minor. And every scale has a home.',
      more: 'You can move home to another note: hold SEL and press a key. Key 5 is always home, wherever you put it.' },
  ] },

  { id: 'chords', no: 11, title: 'Home and away', sub: 'Chords that rest and chords that move', color: 'green', writes: true, warn: 'This lesson changes the key and chord settings of your synth tracks. The notes you have recorded stay.', steps: [
    { say: 'Listen to these two. Which one is still waiting for something?', game: { clips: ['chords-home', 'chords-away'], right: 1,
      yes: 'Yes! The second one stops in mid-air.', no: 'Most people feel it in the second one. Listen to how each one ends.' },
      more: 'The first one ends on the home chord. The second one stops on a chord that wants to go home.' },
    STOP,
    { say: 'Turn ALGORITHM to track 2, the green one.', hi: ['ALGORITHM'], goal: track(2), skip: track(2) },
    ARPOFF, MAJOR([1]), POLY,
    { ...TRIAD, say: 'Hold SEL and turn KNOB 1 until the screen says TRIAD. One finger now plays three notes.' },
    { say: 'Let go of SEL. Press white key 5 and hold it. This is home. Listen to it for a moment.', hi: ['w5'], goal: stay(0) },
    { say: 'Now hold key 9. Does it feel like the end, or like a question?', hi: ['w9'], goal: stay(4) },
    { say: 'Go back to key 5. Ahh.', hi: ['w5'], goal: stay(0), more: 'That feeling has a name: tension and release. Nearly all music plays with it.' },
    { say: 'Key 10 is a sadder kind of home. Key 8 is on the way. Try them both.', hi: W(8, 10),
      goal: (c) => { const d = chordOn(c); if (d === 5 || d === 3) (c.bag.seen ||= new Set()).add(d); return [c.bag.seen?.size || 0, 2]; } },
    { say: 'You choose! Play four chords. Start on key 5, and then go anywhere.', hi: W(5, 8, 9, 10),
      goal: (c) => { const d = chordOn(c); c.bag.n ||= 0; if (d !== null && (c.bag.n || d === 0)) c.bag.n++; return [Math.min(c.bag.n, 4), 4]; }, more: 'All the white keys work. Keys 5, 8, 9 and 10 are the ones you will hear most in songs.' },
    { say: 'Play your chords again and stop on key 9. Then once more, and stop on key 5. Which ending do you like more?', hi: W(5, 9),
      more: 'There is no right answer. A chorus often ends at home. A verse often stops before it, so that you want to hear what comes next. Press Next when you are ready.' },
    { say: 'Three or more notes played together are called a chord. You know four of them now, and that is enough for thousands of songs.' },
  ] },

  { id: 'four', no: 12, title: 'Four chords', sub: 'A round of chords for your song', color: 'green', writes: true, warn: 'This lesson replaces what is recorded on track 2. Your beat stays.', steps: [
    { say: 'The same four chords, in a different order. Which one do you want in your song?', game: { clips: ['four-a', 'four-b'], pick: 'order', yes: 'Good choice. Let’s build it!' },
      more: 'Both are used in lots of famous songs. Pick the one that you want to hear again.' },
    STOP, HOME,
    { say: 'Turn ALGORITHM to track 2, the green one.', hi: ['ALGORITHM'], goal: track(2), skip: track(2) },
    { ...CLEAR(1), say: 'Make room for the chords: hold REC until the ring is full, about two seconds. That empties track 2.' },
    ARPOFF, MAJOR([1]), POLY, TRIAD,
    { say: 'Now slow this track down. Hold SEQ and turn KNOB 2 until it says 1BAR. Each step lasts a whole bar.', hi: ['SEQ', 'KNOB 2'], goal: (c) => c.s.set[1].div === 7, skip: (c) => c.s.set[1].div === 7,
      more: `A bar is once around your 16-step beat.` },
    { ...FOUR(1), say: 'Hold SEQ and turn KNOB 4 left until it says 4. Four steps, for four chords.' },
    { say: (c) => `Let go of SEQ and play key ${order(c)[0]}. Then hold SEQ and press key 1. That puts your chord in the first bar.`, hi: (c) => ['SEQ', `w${order(c)[0]}`, 'w1'], bars: 1, want: order, poll: [1], goal: barsOn(1, order, 1),
      more: `SLOOP puts the last chord you played on the step you press.` },
    { say: (c) => `Let go of SEQ and play key ${order(c)[1]}. Then hold SEQ and press key 2, for the second bar.`, hi: (c) => ['SEQ', `w${order(c)[1]}`, 'w2'], bars: 1, want: order, poll: [1], goal: barsOn(1, order, 2), more: WRONG },
    { say: (c) => `Now the last two on your own: key ${order(c)[2]} on step 3, and key ${order(c)[3]} on step 4.`, hi: ['SEQ'], bars: 1, want: order, poll: [1], goal: barsOn(1, order, 4), more: WRONG },
    { say: 'Let go of SEQ and press PLAY. Listen until it has gone round twice.', hi: ['PLAY'], bars: 1, want: order, goal: (c) => L(c).playing,
      more: 'No drums? Do the lesson “Build a beat” first. Your chords will wait for you.' },
    { say: 'You choose the sound. Turn PRESETS and stop when you like it.', hi: ['PRESETS'], goal: newSound,
      more: 'Nothing happens? Press HOME first. Look for the kinds called keys, organ and pad. If you hear only one note at a time, that sound cannot play chords: turn on to the next one.' },
    { say: 'Too loud, or too quiet? Hold GLO and turn KNOB 2 until the chords sit nicely behind the beat.', hi: ['GLO', 'KNOB 2'], more: `KNOB 2 with GLO is the volume of track 2. Press Next when you are happy.` },
    SAVED,
    { say: 'A round of chords like this is called a chord progression. Nobody owns them, so borrow the ones you like from your favourite songs.' },
  ] },

  { id: 'follow', no: 13, title: 'The bass follows', sub: 'Why some bass notes just work', color: 'blue', writes: true, warn: 'This lesson replaces what is recorded on track 1. Your beat and your chords stay.', steps: [
    { say: 'Listen to the bass. In which one does it belong to the chords?', game: { clips: ['bass-lost', 'bass-right'], right: 1,
      yes: 'Yes! In the first one, the bass is lost.', no: 'Listen again to the low notes. In the first one they rub against the chords.' },
      more: 'If you cannot hear the bass well, try headphones. Laptop speakers are too small for low notes.' },
    STOP, HOME,
    { say: 'Turn ALGORITHM to track 1, the blue one.', hi: ['ALGORITHM'], goal: track(1), skip: track(1) },
    { ...CLEAR(0), say: 'Your first bass line was good practice. Now hold REC until the ring is full, to make room for a new one.' },
    MAJOR([0, 1]), NOCHORD(0),
    { say: 'Hold SEL and turn KNOB 3 until it says WHITE.', hi: ['SEL', 'KNOB 3'], goal: (c) => c.s.set[0].keys === 2, skip: (c) => c.s.set[0].keys === 2, more: `The white keys of the bass now match the white keys of your chords.` },
    { say: 'Hold SEQ and turn KNOB 2 until it says 1BAR, as you did for the chords.', hi: ['SEQ', 'KNOB 2'], goal: (c) => c.s.set[0].div === 7, skip: (c) => c.s.set[0].div === 7 },
    { ...FOUR(0), say: 'Hold SEQ and turn KNOB 4 left until it says 4.' },
    { say: (c) => `Here is the secret: the bass plays the same keys as the chords. Yours are ${list(follow(c))}. Let go of SEQ, play key ${follow(c)[0]}, then hold SEQ and press key 1.`, hi: (c) => ['SEQ', `w${follow(c)[0]}`, 'w1'],
      bars: 0, want: follow, poll: [0, 1], goal: barsOn(0, follow, 1), more: `The bass plays only the main note of each chord.` },
    { say: (c) => `Now the other three: key ${follow(c)[1]} on step 2, key ${follow(c)[2]} on step 3 and key ${follow(c)[3]} on step 4.`, hi: ['SEQ'], bars: 0, want: follow, poll: [0, 1], goal: barsOn(0, follow, 4), more: WRONG },
    { say: 'Let go of SEQ and press PLAY. Hear how they lean on each other?', hi: ['PLAY'], bars: 0, want: follow, goal: (c) => L(c).playing, more: 'Small speakers? Use headphones. Or move the bass up: press OCT+, hold SEQ and press keys 1 to 4 to clear them, and put the four notes in again.' },
    { say: 'Now make it move. Hold SEQ and key 1 together, and turn KNOB 3 right until it says x4.', hi: ['SEQ', 'w1', 'KNOB 3'], bars: 0, want: follow, poll: [0], goal: (c) => [Math.min(c.s.repeats[0][0], 4), 4],
      more: 'The first bass note now plays four times, once on each beat.', grip: 'key 1' },
    { say: 'You choose: which bars should move, and which should stay long and calm? Try it on steps 2, 3 and 4.', hi: ['SEQ', ...W(2, 3, 4), 'KNOB 3'], bars: 0, want: follow, poll: [0], more: 'Moving everywhere can be tiring. One calm bar makes the others feel stronger. Press Next when you like it.' },
    { say: 'Hold GLO. KNOB 1 is the bass, KNOB 2 the chords, KNOB 4 the drums. Find a balance you like.', hi: ['GLO', 'KNOB 1', 'KNOB 2', 'KNOB 4'], more: `Turn one all the way down and slowly bring it back. Stop when you just notice it.` },
    SAVED,
    { say: 'Beat, chords and bass that belong together. That is the ground every song stands on, and you built it!', more: 'The main note of a chord is called its root. When you are not sure what the bass should do, play the root.' },
  ] },

  { id: 'tune', no: 14, title: 'A tune you can hum', sub: 'Say it, say it again, change the ending', color: 'yellow', writes: true, warn: 'This lesson replaces what is recorded on track 3. Your beat, your bass and your chords stay.', steps: [
    { say: 'Two tunes over the same song. Which one could you hum after hearing it once?', game: { clips: ['tune-lost', 'tune-hum'], right: 1,
      yes: 'Yes! It says something, and then it says it again.', no: 'Listen for something that comes back. In the second one, you hear the same few notes again.' }, more: 'Both tunes use the same five notes, and about as many of them.' },
    STOP, HOME,
    { say: 'Turn ALGORITHM to track 3, the yellow one.', hi: ['ALGORITHM'], goal: track(3), skip: track(3) },
    { ...CLEAR(2), say: 'Make room for a tune: hold REC until the ring is full, about two seconds. That empties track 3.' },
    { say: 'Hold SEQ and turn KNOB 4 until it says 16. That is one bar.', hi: ['SEQ', 'KNOB 4'], goal: (c) => L(c).tracks[2].len === 16, skip: (c) => L(c).tracks[2].len === 16 },
    MAJOR([0, 1]), NOCHORD(2),
    { say: 'Hold SEL and turn KNOB 3 until it says WHITE.', hi: ['SEL', 'KNOB 3'], goal: (c) => c.s.set[2].keys === 2, skip: (c) => c.s.set[2].keys === 2 },
    { say: 'Now a little magic. Let go of SEL and tap it once, a short press. Turn KNOB 2 until SCL says PEN.', hi: ['SEL', 'KNOB 2'], noHow: true, goal: (c) => c.s.set[2].scale === 5, skip: (c) => c.s.set[2].scale === 5,
      more: 'PEN leaves only five notes on the white keys, the five that always get along. Tapping SEL changes this track only. Holding it would change your chords and your bass too.' },
    { say: 'Press HOME, and then play around on white keys 5 to 12. Wrong notes are gone!', hi: W(5, 6, 7, 8, 9, 10, 11, 12), goal: countNotes(8), more: 'Children’s songs, blues and pop all over the world use these five notes.' },
    { say: 'Think of something short, like a question: three to five notes. Hum it first! Then play it twice, exactly the same.', hi: W(5, 6, 7, 8, 9, 10, 11, 12), goal: twice, more: 'No idea? Try keys 7, 8, 9 and then 7. Or say your name out loud and copy how it goes up and down.' },
    { ...BEAT, say: 'Press PLAY and play your little tune along with your song.', goal: (c) => L(c).playing, skip: undefined, more: 'Leave a gap after it, as if you wait for an answer. No beat, bass or chords yet? The tune works by itself too.' },
    { say: 'Press REC, play your tune once, and press REC again.', hi: ['REC'], poll: [2], goal: (c) => { const n = tune(c).length, off = !(L(c).rec & 4); return [Math.min(n, 3) + (n >= 3 && off ? 1 : 0), 4]; },
      more: 'It goes round every bar. Not happy? Hold EDIT and tap OCT− to undo, and try again. Take as many tries as you like.' },
    { say: 'Say it again: hold EDIT and turn KNOB 2 one click right. Now your tune is there twice.', hi: ['EDIT', 'KNOB 2'], goal: (c) => L(c).tracks[2].len === 32, more: 'You can’t hear a difference yet, because both halves are the same. One click too many? Turn it back one.' },
    { ...NOTES, say: 'Let go of EDIT and tap SEQ, a short press. This is your tune, drawn as a picture: high notes on top.' },
    { say: 'Turn KNOB 1 slowly to the left. The box jumps to the end of the second half. Stop on the very last note of your tune.', hi: ['KNOB 1'], more: `The top of the screen shows the step, from 1 to 32. ${LEVELS('')} ${KEYSOFF}` },
    { say: (c) => `Now turn KNOB 2 to give that note a new pitch. ${five(c)} fit your song. Keep the one you like!`, hi: ['KNOB 2'], poll: [2], goal: newEnding,
      more: 'KNOB 2 goes through all the notes, also the ones that do not fit, so look at the name. The first note of your scale sounds most like coming home. Nothing happens on the page? Then the box is in the first half: turn KNOB 1 further left or right.' },
    HOMEPAGE,
    { say: 'Listen to four bars. A question, and then an answer. Can you hum it?', hi: [], more: 'If you can hum it, other people can too. If not, make it shorter: that nearly always helps.' },
    SAVED,
    { say: 'That is called a melody. Say it, say it again, and change the ending: thousands of songs do exactly this.', more: 'The little idea you started with is called a motif. A whole song can grow out of four notes.' },
  ] },

  { id: 'better', no: 15, title: 'Make it better', sub: 'Long, short, loud and soft', color: 'yellow', writes: true, warn: 'This lesson changes the tune on track 3. Your other tracks stay.', steps: [
    { say: 'The same notes in the same order. Which one sounds more like somebody singing?', game: { clips: ['tune-flat', 'tune-breathe'], right: 1,
      yes: 'Yes! It breathes.', no: 'Listen to the second one again: some notes are long, some are soft, and there are gaps.' }, more: 'The first one plays every note equally long and equally loud, without a break.' },
    HOME,
    { say: 'Turn ALGORITHM to track 3, the yellow one.', hi: ['ALGORITHM'], goal: track(3), skip: track(3) },
    { say: 'There is no tune here yet. Do the lesson “A tune you can hum” first, and then come back.', skip: (c) => tune(c).length >= 3, more: 'This lesson needs a tune of at least three notes on track 3.' },
    { ...BEAT, say: 'Press PLAY and listen to your tune.', more: 'Leave it playing. You will hear every change at once.' },
    NOTES,
    { say: 'Give one note more time. Turn KNOB 1 until the box sits on a note, and then turn KNOB 3 right to make it longer.', hi: ['KNOB 1', 'KNOB 3'], poll: [2], goal: longer,
      more: `The last note is a good one to start with. A note can only grow until the next one begins. ${LEVELS('')}` },
    { say: 'Now make one note softer or stronger. Pick another one with KNOB 1, and turn KNOB 4.', hi: ['KNOB 1', 'KNOB 4'], poll: [2], goal: force, more: `The screen calls this FORCE: GHOST, SOFT, NORM, HARD and ACC, from the quietest to the strongest. Say a sentence out loud: some words are stronger too. ${LEVELS('')}` },
    { say: 'The hardest part: take one note away. Pick it with KNOB 1, and tap EDIT, a short press.', hi: ['KNOB 1', 'EDIT'], noHow: true, poll: [2], goal: breath, more: 'Singers have to breathe, and listeners like it too. Changed your mind? Hold EDIT and tap OCT− to bring it back.' },
    { say: 'Was it better before? Hold EDIT and tap OCT− to bring the note back, or leave it out. You decide.', hi: ['EDIT', 'OCT−'], more: 'Undo remembers one change, the last one. Press Next when you like it.' },
    { say: 'One more trick: the same tune, but it starts later. Hold EDIT and turn KNOB 1 two clicks right.', hi: ['EDIT', 'KNOB 1'], more: 'This moves every note a little later in the loop. Two clicks left brings it back. Sometimes a tune sounds twice as good when it does not start on the “one”.' },
    { say: 'You choose: where should your tune start? Try a few places, and stop when it feels right.', hi: ['EDIT', 'KNOB 1'], more: 'Press Next when you like it.' },
    { ...HOMEPAGE, say: 'Let go of EDIT and look at the screen. Press HOME until you see your four tracks.' },
    { say: 'Is the tune too loud, or lost behind the chords? Hold GLO and turn KNOB 3.', hi: ['GLO', 'KNOB 3'], more: 'The tune is what people will sing, so it may be a little louder than the rest. Press Next when it sits well.' },
    SAVED,
    { say: 'Long and short, loud and soft, and room to breathe. Musicians call this phrasing. It is what turns notes into a voice.', more: 'You can do the same to your bass line on track 1. Start with one long note.' },
  ] },

  { id: 'dance', no: 16, title: 'Chords that dance', sub: 'One note after the other', color: 'green', writes: true, warn: 'This lesson saves your song as section A and a new version as section B, replacing what is there. It then changes the chords on track 2.', steps: [
    { say: 'The same four chords, twice. Which one makes you want to move?', game: { clips: ['chords-long', 'chords-dance'], right: 1,
      yes: 'It moves by itself, doesn’t it?', no: 'There is no wrong answer: calm can be just right. You are going to have both.' }, more: 'In the second one, the notes of each chord come one after the other.' },
    STOP, HOME,
    { say: 'There is no song here yet. Do the lesson “Build a beat” first, and then come back.', skip: (c) => c.s.drums.some((l) => l) || !empty(c, 0) || !empty(c, 2), more: 'This lesson needs at least one track besides the chords. A beat, a bass and a tune make it even better.' },
    { say: 'Keep your song as it is now. Hold SAVE and press key 5. That is section A, the calm one.', hi: ['SAVE', 'w5'], goal: (c) => { const ok = L(c).section === 0 && !!(L(c).stored & 1); if (ok) c.memo.keys = follow(c); return ok; },
      manualIf: (c) => L(c).section === 0 && !!(L(c).stored & 1), more: 'If something was saved there already, SLOOP asks you to press the key again. That replaces the old section A.' },
    { say: 'Let go of SAVE and turn ALGORITHM to track 2, the green one.', hi: ['ALGORITHM'], goal: track(2), skip: (c) => { c.memo.keys ??= follow(c); return L(c).sel === 1; } },
    MAJOR([1]), POLY, TRIAD,
    { say: 'First, like a guitar. Tap SEL until you see STRUM on the screen. Turn KNOB 2 right, to about 40.', hi: ['SEL', 'KNOB 2'], noHow: true, goal: (c) => Math.abs(c.s.set[1].strum) >= 25, more: 'Short presses, please. If you hold SEL, KNOB 2 changes the scale instead.' },
    { say: 'Play a few chords with white keys 5, 8, 9 and 10. Do you hear the strings?', hi: W(5, 8, 9, 10), goal: (c) => { if (chordOn(c) !== null) c.bag.n = (c.bag.n || 0) + 1; return [Math.min(c.bag.n || 0, 4), 4]; }, more: 'Turn KNOB 2 left of the middle, and it strums from the top down.' },
    { say: 'Now let them dance. Tap ARP, and turn KNOB 1 one click right. It says UP.', hi: ['ARP', 'KNOB 1'], noHow: true, goal: (c) => c.s.set[1].arp > 0, skip: (c) => c.s.set[1].arp > 0 },
    { say: 'Hold white key 5, and keep holding. One finger, and it plays by itself!', hi: ['w5'], goal: stay(0, 1500), more: 'It goes through the notes of the chord from low to high, again and again, in time with your song.' },
    { say: 'You choose: hold a key and turn KNOB 2 for the speed. Then try other patterns with KNOB 1.', hi: ['KNOB 1', 'KNOB 2', 'w5'], more: 'UP, DN and UPDN go up, down, or both ways. RND picks by chance. For the speed, 1/16 is lively and 1/8 is calm. KNOB 3 lets it climb higher. Press Next when you like it.' },
    { ...CLEAR(1), say: 'Make room for the dancing chords: hold REC until the ring is full. Your calm ones are safe in section A.' },
    { say: 'Hold SEQ and turn KNOB 2 left until it says 1/16. Dancing needs small steps.', hi: ['SEQ', 'KNOB 2'], goal: (c) => c.s.set[1].div === 2, skip: (c) => c.s.set[1].div === 2 },
    { say: 'Let go of SEQ and press REC. Turn KNOB 2 until LENGTH says 4 BARS. Nothing starts until you play.', hi: ['REC', 'KNOB 2'], noHow: true, goal: (c) => L(c).armed && L(c).tracks[1].len === 64, more: 'If your song is playing, press PLAY to stop it first, and then press REC.' },
    { say: (c) => `Hold key ${c.memo.keys[0]} for four beats, then ${c.memo.keys[1]}, then ${c.memo.keys[2]}, then ${c.memo.keys[3]}. The song starts with your first key. After the last one, press REC.`, hi: (c) => ['PLAY', 'REC', ...W(...c.memo.keys)], poll: [1], goal: (c) => { const n = tune(c, 1).length, off = !(L(c).rec & 2) && !L(c).armed; return [Math.min(Math.floor(n / 8), 3) + (n >= 24 && off ? 1 : 0), 4]; },
      more: 'The PLAY light flashes on every beat: change keys on every fourth flash. A little late is fine, because the pattern stays in time by itself. To try again, press PLAY to stop, hold REC until the ring is full, and then press REC and start over.' },
    { say: 'Listen to all four bars. Your tune, your bass and your beat are still there underneath.', hi: [], more: 'Too busy? Hold GLO and turn KNOB 2 left to make the chords quieter. Dancing chords can sit far back.' },
    { say: 'Hold SAVE and press key 6. That is section B, the dancing one.', hi: ['SAVE', 'w6'], goal: (c) => L(c).section === 1 && !!(L(c).stored & 2), manualIf: (c) => L(c).section === 1 && !!(L(c).stored & 2), more: 'If SLOOP asks, press the key again to replace the old section B.' },
    { ...BEAT, say: 'Let go of SAVE and press PLAY.', more: 'You are listening to section B.' },
    { say: 'Now the calm one: hold SAVE, press key 1, and let go. It waits for the next bar.', hi: ['SAVE', 'w1'], goal: (c) => L(c).playing && L(c).section === 0 },
    { say: 'And dance! Hold SAVE, press key 2, and let go. Same chords, same tune, and a whole new feeling.', hi: ['SAVE', 'w2'], goal: (c) => L(c).playing && L(c).section === 1 },
    SAVED,
    { say: 'A chord played one note after the other is called an arpeggio. You now have a beat, a bass, chords and a tune: that is a song!', more: 'Many songs use calm chords in the verse, and dancing ones in the chorus. You can already switch between them.' },
  ] },
  { id: 'room', no: 17, title: 'Room for everyone', sub: 'Low, middle and high', color: 'blue', writes: true, warn: 'This lesson moves the tune on track 3 and changes how loud your tracks are, and where they sit.', steps: [
    { say: 'The same song twice. In which one can you hear the bass, the chords and the tune, each by itself?', game: { clips: ['room-crowd', 'room-space'], right: 1,
      yes: 'Yes! Everybody has a place.', no: 'Listen again. In the first one, they all push into the same small space.' }, more: 'The first one is not wrong, only crowded: every part plays in the middle, at the same height.' },
    HOME, NEEDS((c) => synths(c) >= 2, 'This lesson needs at least two of these: a bass, chords and a tune. Do the lessons “Four chords”, “The bass follows” or “A tune you can hum” first, and then come back.'), ALLON,
    { ...BEAT, say: 'Press PLAY and listen to your whole song.' },
    { say: 'Who lives downstairs? Hold GLO and press key 5. Now you hear track 1 alone: the bass.', hi: ['GLO', 'w5'], goal: (c) => L(c).solos === 1, more: 'This is called solo. The other tracks keep going, but you don’t hear them. Low notes need the most room.' },
    { say: 'Press key 5 again to let the others back in. Then press key 6, to hear only the chords.', hi: ['GLO', 'w5', 'w6'], goal: (c) => L(c).solos === 2, more: 'Chords live in the middle. That is where most things happen, so it fills up quickly.' },
    { say: 'Press key 6 again, and then key 7. That is your tune. Is it higher than the chords, or in the middle of them?', hi: ['GLO', 'w6', 'w7'], goal: (c) => L(c).solos === 4, more: 'Not sure? Listen to both again: key 6 and key 7 switch the chords and the tune on and off.' },
    { say: 'Press key 7 again, so that you hear everyone.', hi: ['GLO', 'w7'], goal: (c) => L(c).solos === 0, skip: (c) => L(c).solos === 0 },
    { say: 'Let go of GLO and turn ALGORITHM to track 3, the yellow one.', hi: ['ALGORITHM'], goal: track(3), skip: track(3) },
    { say: 'Send the tune upstairs. Hold EDIT and turn KNOB 3 twelve clicks right.', hi: ['EDIT', 'KNOB 3'], poll: [2], goal: higher, skip: (c) => empty(c, 2), more: 'Twelve clicks is one octave: the same notes, but higher. Now the tune is above the chords, and nobody has to shout.' },
    { say: 'You choose: do you like it up there? If not, turn KNOB 3 back, twelve clicks left.', hi: ['EDIT', 'KNOB 3'], skip: (c) => empty(c, 2), more: 'If the tune already was above the chords, it may be too high now. Trust your ears, and press Next when you like it.' },
    { say: 'Now left and right. Let go of EDIT, and press HOME until you see your four tracks. Turn KNOB 4 to the right, to about 20.', hi: ['HOME', 'KNOB 4'], goal: dial(39, (v) => v >= 12), more: 'This is called PAN. The tune now sits a little to the right. You hear it best with headphones.' },
    { say: 'Turn ALGORITHM to track 2 and move the chords a little to the left, to about -20.', hi: ['ALGORITHM', 'KNOB 4'], goal: (c) => L(c).sel === 1 && dial(39, (v) => v <= -12)(c), more: 'The bass and the kick stay in the middle. They carry the song, like the legs of a table.' },
    { say: 'Last one: how loud? Hold GLO. Turn all four knobs down a bit, and then bring up the most important track first.', hi: ['GLO', 'KNOB 1', 'KNOB 2', 'KNOB 3', 'KNOB 4'], more: 'Each knob has the colour of its track. Many people start with the drums, then the bass, then the tune, and the chords last. Press Next when it sits well.' },
    { say: 'Now listen to the whole song. Can you follow each part from start to end?', hi: [], more: 'Try to hear only the bass, then only the tune. If one keeps getting lost, turn another one down instead of turning that one up.' },
    SAVED,
    { say: 'Low, middle, high. Left and right. Loud and soft. This is called mixing: making room, so that everyone can be heard.', more: 'When two parts fight, ask three questions. Can one of them move up or down? Can one of them play less? Can one of them be quieter?' },
  ] },

  { id: 'shape', no: 18, title: 'Short or long, dark or bright', sub: 'The same notes, another feeling', color: 'green', writes: true, warn: 'This lesson changes the sound of the chords on track 2. The notes stay the same.', steps: [
    { say: 'The same chords twice. To which one would you rather fall asleep?', game: { clips: ['shape-short', 'shape-long'], right: 1,
      yes: 'It comes slowly and leaves slowly, like breathing.', no: 'Some people can sleep anywhere! Most would pick the second one: it starts and ends softly.' }, more: 'The notes are exactly the same. Only the way they begin and end is different.' },
    HOME, NEEDS((c) => !empty(c, 1), 'There are no chords here yet. Do the lesson “Four chords” first, and then come back.'),
    { ...BEAT, say: 'Press PLAY, so that your chords go round.' },
    { say: 'Turn ALGORITHM to track 2, the green one.', hi: ['ALGORITHM'], goal: track(2), skip: track(2) },
    { say: 'Tap ENV, a short press. This picture shows the life of one note: how it starts, how it stays, and how it ends.', hi: ['ENV'], noHow: true, more: 'Four knobs: ATK is the start, DEC and SUS are the middle, and REL is the end, after you let go. Is there a different picture? Press ENV again until you see ATK.' },
    { say: 'A soft start: turn KNOB 1 right until ATK says 80 MS or more. The chords no longer hit, they arrive.', hi: ['KNOB 1'], goal: dial(1, (v) => v >= 60), more: 'MS means milliseconds. A thousand of them are one second. Can you hardly hear your chords now? Then they are very short notes: a soft start needs time.' },
    { say: 'A long goodbye: turn KNOB 4 right until REL says about one second.', hi: ['KNOB 4'], goal: dial(4, (v) => v >= 90), more: 'Now every chord hangs in the air a little after it ends. One second is about 1000 MS.' },
    { say: 'And now the opposite. Turn KNOB 1 all the way left, then KNOB 3 all the way left. Short, like a drop of water.', hi: ['KNOB 1', 'KNOB 3'], goal: dial(3, (v) => v <= 5), more: 'KNOB 2 makes the drop shorter or longer. Is SUS at 0 already? Turn it up and down again.' },
    { say: 'You choose: a hug or a tap? Turn all four knobs until the chords feel right for your song.', hi: ['KNOB 1', 'KNOB 2', 'KNOB 3', 'KNOB 4'], more: 'Lost it? Press HOME, and turn PRESETS one click away and one click back: that gives you the first sound again.' },
    { say: 'Now the light. Hold FX and turn KNOB 4 left, until the bottom right of the screen says LP and about 30.', hi: ['FX', 'KNOB 4'], goal: dial(50, (v) => v <= -17), more: 'Dark, as if the music plays in the room next door. This is called a filter: it takes away the high, bright part of the sound.' },
    { say: 'Now turn KNOB 4 right, past OFF, until it says HP and about 30. Thin and light, like an old telephone.', hi: ['FX', 'KNOB 4'], goal: dial(50, (v) => v >= 17), more: 'To the right it takes away the low part instead. That is useful too: it leaves room for the bass.' },
    { say: 'You choose: dark, bright, or OFF in the middle?', hi: ['FX', 'KNOB 4'], more: 'A dark, soft sound sits at the back. A bright, short one comes to the front. Press Next when you like it.' },
    { say: 'Do you love this sound? You can keep it. Press PLAY to stop first.', hi: ['PLAY'], goal: (c) => !L(c).playing, skip: (c) => !L(c).playing, more: 'Your song keeps the sound anyway. The next steps also put it on a shelf, so that you can use it in other songs.' },
    { say: 'Press ENV, and then tap SAVE until the bottom of the screen says USER. This is your shelf, with 32 places.', hi: ['ENV', 'SAVE'], noHow: true, more: 'Don’t want to keep the sound? Press Next until the shelf is behind you.' },
    { say: 'Turn KNOB 1 to a place that says EMPTY. Then turn KNOB 4 right: it asks AGAIN. Quickly turn one more click.', hi: ['KNOB 1', 'KNOB 4'], more: 'To use it in another song, come back to this page, pick it with KNOB 1, and turn KNOB 2 right, two clicks. If keeping it does not work, check that your song is not playing.' },
    { ...HOMEPAGE, say: 'Press HOME until you see your four tracks.' },
    { say: 'Same notes, new feeling. The shape and the light of a sound are called its timbre. You say it like “tamber”.', more: 'Try the same on your bass and your tune one day: short bass and long chords, or the other way round.' },
  ] },

  { id: 'far', no: 19, title: 'Near and far', sub: 'Echo, big rooms and old records', color: 'yellow', writes: true, warn: 'This lesson changes the effects on your tune and on your whole loop. The notes stay the same.', steps: [
    { say: 'The same tune twice. Which one is played at the far end of a big church?', game: { clips: ['far-near', 'far-away'], right: 1,
      yes: 'Yes! You can hear the walls.', no: 'Listen to what comes after each note. In a big room, the sound comes back to you.' }, more: 'You can hear with closed eyes how big a room is. Music plays with that.' },
    HOME, NEEDS((c) => !empty(c, 2), 'There is no tune here yet. Do the lesson “A tune you can hum” first, and then come back.'),
    { ...BEAT, say: 'Press PLAY and listen to your tune.' },
    { say: 'Turn ALGORITHM to track 3, the yellow one.', hi: ['ALGORITHM'], goal: track(3), skip: track(3) },
    { say: 'Tap FX, a short press. Turn KNOB 4 right until REV says 60 or more. Your tune walks away from you.', hi: ['FX', 'KNOB 4'], noHow: true, goal: dial(36, (v) => v >= 75), more: 'REV is short for reverb: the sound of a room. No REV on the screen? Press FX again until you see it.' },
    { say: 'Now turn KNOB 4 left until it says 10 or less. Hello, it is right in front of you!', hi: ['KNOB 4'], goal: dial(36, (v) => v <= 14), more: 'Dry sounds are close. That is why a singer often has less reverb than the chords behind.' },
    { say: 'An echo: turn KNOB 3 right until DLY says 30 or more.', hi: ['KNOB 3'], goal: dial(35, (v) => v >= 37), more: 'DLY is short for delay. SLOOP keeps the echo in time with your song, so it always fits. Your tune answers itself in the gaps you left.' },
    { say: 'You choose: how near, and how much echo? Turn KNOB 3 and KNOB 4 until it feels right.', hi: ['KNOB 3', 'KNOB 4'], more: 'A good trick: turn it up until you clearly hear it, and then back a little. Press Next when you like it.' },
    { ...HOMEPAGE, say: 'Press HOME until you see your four tracks.' },
    { say: 'Now throw it! Hold FX. Then hold OCT− for a moment and let go. The whole song flies into a huge room.', hi: ['FX', 'OCT−'], goal: (c) => !!(L(c).throws & 1), more: 'It only lasts as long as you hold it. Try it on the last beat before something new starts.' },
    { say: 'The same with OCT+: now the echo takes over.', hi: ['FX', 'OCT+'], goal: (c) => !!(L(c).throws & 2), more: 'Hold it for just one drum hit, and hear that hit run away.' },
    { say: 'Old record time: keep holding FX and turn KNOB 2 right, to about 30. Hear the dust?', hi: ['FX', 'KNOB 2'], goal: dial(27, (v) => v >= 30, 1), more: 'DUST makes the whole song sound warm and worn, like a record from a flea market. Lofi music lives on this.' },
    { say: 'One more: turn KNOB 3 right, to about 40. Now everything ducks when the kick comes.', hi: ['FX', 'KNOB 3'], goal: dial(28, (v) => v >= 40, 1), more: 'DUCK makes the other tracks quieter for a moment on every kick. It sounds like the song is pumping. Most dance music does this. No kick in your beat? Then nothing happens.' },
    { say: 'You choose: how much DUST, how much DUCK? Zero is a good answer too.', hi: ['FX', 'KNOB 2', 'KNOB 3'], more: 'Effects are like salt: you miss them when they are gone, but you should not taste only them.' },
    SAVED,
    { say: 'Near and far, clean and dusty. Your song now has a place where it happens. Close your eyes: where is it?', more: 'A rule that nearly always works: keep the bass and the kick dry and close, and let the higher sounds go further away.' },
  ] },

  { id: 'drop', no: 20, title: 'Build and drop', sub: 'Make them wait', color: 'orange', writes: true, warn: 'In this lesson you switch tracks off and on, and play with effects. The notes and the beat stay the same.', steps: [
    { say: 'The same song twice. Which one gives you goosebumps in the middle?', game: { clips: ['drop-no', 'drop-yes'], right: 1,
      yes: 'It takes something away, and then gives it back.', no: 'Fair enough! Listen once more to the second one: what happens when the drums come back?' }, more: 'Nothing new is played in the second one. It only makes you wait.' },
    HOME, NEEDS((c) => hasDrums(c) && synths(c) >= 1, 'This lesson needs a beat and at least one other track. Do the first three parts, or at least “Build a beat” and “Record a bass line”, and then come back.'), LOOPMODE, ALLON,
    { ...BEAT, say: 'Press PLAY to start your song.' },
    { say: 'Take the floor away: hold GLO and press key 1 and key 4. The bass and the drums are gone.', hi: ['GLO', 'w1', 'w4'], goal: (c) => (L(c).mutes & 9) === 9, more: 'What is left floats. In a song this is called the break.' },
    { say: 'Feel how you want them back? Count to four, four times. Then press key 1 and key 4 again, right on the “one”.', hi: ['GLO', 'w1', 'w4'], goal: (c) => (L(c).mutes & 9) === 0, more: 'That moment is called the drop. It is not loud because it is louder. It is loud because it was quiet before.' },
    { say: 'Now some tension. Hold FX and turn KNOB 1 slowly to the right, until it says HP and about 40.', hi: ['FX', 'KNOB 1'], goal: dial(29, (v) => v >= 22, 1), more: 'The low part of the whole song slips away, as if it takes off from the ground.' },
    { say: 'And land: turn KNOB 1 back left until it says OFF.', hi: ['FX', 'KNOB 1'], goal: dial(29, (v) => v === 0, 1), more: 'Did you go too far? Then it says LP. One or two clicks to the right, and it says OFF.' },
    { say: 'Keep holding FX and hold a white key: every key does something wild. Try four different ones.', hi: ['FX', ...ALLW], goal: (c) => { const s = c.bag.p ||= new Set(); if (L(c).punch) s.add(L(c).punch); return [Math.min(s.size, 4), 4]; }, more: 'They only last while you hold the key. Key 5 stutters, key 6 plays backwards, key 7 stops the tape, and key 8 plays at half speed.' },
    { say: 'Which one is your favourite? For a build, try key 10 for the thin sound, or key 3 for a fast loop.', hi: ['FX', 'w3', 'w10'], more: 'Hold it for one bar, and let go exactly on the “one”. Do it a few times, until it feels easy.' },
    { say: 'Now the whole thing. First take away the bass and the drums with GLO. Then hold an effect with FX. Then bring everything back.', hi: ['GLO', 'FX', 'w1', 'w4', 'w10'], noHow: true, goal: build, tell: (c) => BUILD[c.bag.i || 0], more: 'Take your time: four bars without the drums is normal. With a mouse, click the little locks to hold GLO and FX. Click a lock again to let go.' },
    { say: 'Again, but better: this time count your bars. Four bars quiet, the last one with an effect, and then everything on the “one”.', hi: ['GLO', 'FX'], noHow: true, more: 'Want more? Hold GLO and press key 10 during the last bar: then your fill plays too. Press Next when you have had your fun.' },
    ALLON, SAVED,
    { say: 'Take away, make them wait, give it back. Musicians call it tension and release, and now you can play it with four fingers.', more: 'You already know it from chords: key 9 wants to go home to key 5. This is the same feeling, only bigger.' },
  ] },

  { id: 'verse', no: 21, title: 'Verse and chorus', sub: 'A small part and a big part', color: 'blue', writes: true, warn: 'This lesson makes a verse and a chorus from the loop you have now. It saves them as sections A and B, replacing what is there.', steps: [
    { say: 'Two songs with the same notes. In which one does the second half open up?', game: { clips: ['song-flat', 'song-lift'], right: 1,
      yes: 'Yes! It starts small, so that it can become big.', no: 'Listen again to how the second one begins: something is missing, and then it arrives.' }, more: 'The first one gives you everything at once. After that, there is nowhere left to go.' },
    STOP, HOME, NEEDS((c) => hasDrums(c) && synths(c) >= 2, 'This lesson needs a beat and at least two other tracks. Do the first three parts, and then come back.'), LOOPMODE, ALLON,
    { ...BEAT, say: 'Press PLAY. This is everything you have.' },
    { say: 'The verse tells the story, so it is small. Hold GLO and press key 3: the tune takes a break.', hi: ['GLO', 'w3'], goal: (c) => !!(L(c).mutes & 4), more: 'No tune yet? Then press key 2 as well, or another track that you can do without.' },
    { say: 'You choose: take one more track away, or keep it like this. A good verse feels a little too empty.', hi: ['GLO', ...W(1, 2, 4)], more: 'Without the chords it feels bare. Without the bass it floats. Without the drums it feels far away. At least one track has to stay!' },
    { say: 'Hold SAVE and press key 5. If the screen asks, press key 5 once more. That is your verse, section A.', hi: ['SAVE', 'w5'], goal: saved(0), manualIf: saved(0), more: 'SLOOP asks before it replaces an old section. A section also remembers which tracks are off: that makes all of this so easy.' },
    { ...ALLON, say: 'Now the chorus: everybody sings. Hold GLO and press the dark tracks, until all four play again.' },
    { say: 'Make it bigger. Let go of GLO, turn ALGORITHM to track 4, and tap key 6. That is the open hi-hat: tsss!', hi: ['ALGORITHM', 'w6'], goal: drum(5), more: 'It rings longer than the closed one on key 5. It makes a chorus shine.' },
    { say: 'Hold SEQ and press keys 3, 7, 11 and 15.', hi: ['SEQ', ...W(3, 7, 11, 15)], poll: [3], goal: stepsOn(5, [3, 7, 11, 15]), more: 'Right between the beats. Is it too much? You can take some away again: hold SEQ and press them once more.' },
    { say: 'Let go of SEQ. Hold SAVE and press key 6, and once more if the screen asks. That is your chorus, section B.', hi: ['SAVE', 'w6'], goal: saved(1), manualIf: saved(1) },
    { say: 'Hold SAVE, press key 1, and let go. On the next bar, your verse begins.', hi: ['SAVE', 'w1'], goal: (c) => L(c).playing && L(c).section === 0, more: 'Nothing happens? Check that your song is playing.' },
    { say: 'Listen for a while. Then hold SAVE, press key 2, and let go: here comes the chorus! Do you feel it open up?', hi: ['SAVE', 'w2'], goal: (c) => L(c).playing && L(c).section === 1, more: 'If it hardly changes, your verse is too full. Go back a few steps and take one more track away.' },
    { say: 'Let SLOOP do it for you: keep SAVE held, press key 1, 1, 2 and 2, and then let go.', hi: ['SAVE', 'w1', 'w2'], goal: (c) => L(c).chain >= 2, more: 'This is called a chain: verse, verse, chorus, chorus, and round again. It starts on the next bar. Pressing a single section key stops it.' },
    { say: 'Now just listen. Verse, verse, chorus, chorus. This could already be on the radio.', hi: [], more: 'Notice how you wait for the chorus when you know that it is coming.' },
    SAVED,
    { say: 'The verse tells the story, and the chorus is what people sing in the shower. Small and big need each other.', more: 'Listen to a song you love, and count how many things are new when the chorus starts. Usually it is more than one.' },
  ] },

  { id: 'song', no: 22, title: 'Start, middle, end', sub: 'From a loop to a whole song', color: 'green', writes: true, warn: 'This lesson makes an intro and an ending, and saves them as sections C and D, replacing what is there. It also records a new song.', steps: [
    { say: 'Two endings. After which one would you clap?', game: { clips: ['end-cut', 'end-soft'], right: 1,
      yes: 'Yes! It says goodbye.', no: 'It is a surprise, and that can be fun. Most songs say goodbye first, like the second one.' }, more: 'A loop never ends. A song does, and that is what makes it a song.' },
    STOP, HOME, NEEDS((c) => (L(c).stored & 3) === 3, 'There is no verse and no chorus yet. Do the lesson “Verse and chorus” first, and then come back.'), LOOPMODE,
    { say: 'We start with your chorus. Hold SAVE and press key 2.', hi: ['SAVE', 'w2'], goal: (c) => L(c).section === 1, skip: (c) => L(c).section === 1 && !L(c).mutes },
    { ...BEAT, say: 'Let go of SAVE and press PLAY.' },
    { say: 'An intro opens the door slowly. Hold GLO and switch tracks off with keys 1 to 4, until only one or two are left.', hi: ['GLO', ...W(1, 2, 3, 4)], goal: (c) => { const n = playing(c); return n === 1 || n === 2; }, more: 'Only the chords? Only the drums? Both are good. The best intro makes you curious.' },
    { say: 'Hold SAVE and press key 7, and once more if the screen asks. That is your intro, section C.', hi: ['SAVE', 'w7'], goal: saved(2), manualIf: saved(2) },
    { say: 'Now the ending: the drums go home first. Use GLO again, so that track 4 is off and at least one other track plays.', hi: ['GLO', ...W(1, 2, 3, 4)], goal: (c) => !!(L(c).mutes & 8) && playing(c) >= 1 && L(c).mutes !== c.memo.intro, more: 'Try the tune and the chords, without drums and bass. It should be a little different from your intro.' },
    { say: 'Hold SAVE and press key 8, and once more if the screen asks. That is your ending, section D.', hi: ['SAVE', 'w8'], goal: saved(3), manualIf: saved(3) },
    { say: 'You have four parts: verse, chorus, intro and ending. Now you play them, and SLOOP writes it down. Press PLAY to stop.', hi: ['PLAY'], goal: (c) => !L(c).playing, skip: (c) => !L(c).playing },
    { say: 'Hold SAVE and press key 3, so that you begin with the intro.', hi: ['SAVE', 'w3'], goal: (c) => L(c).section === 2 },
    { say: 'Keep holding SAVE and press key 14. The tile says REC: SLOOP is ready to write down your song.', hi: ['SAVE', 'w14'], goal: (c) => L(c).songRec, more: 'Nothing is written until you press PLAY.' },
    { say: 'Press PLAY and play your song: verse 1, chorus 2, verse 1, chorus 2, ending 4. For each part, hold SAVE, press its key, and let go.', hi: ['PLAY', 'SAVE', ...W(1, 2, 4)], goal: (c) => { const w = ORDER, i = c.bag.i ||= 0; if (L(c).playing && L(c).section === w[i]) c.bag.i++; return [c.bag.i, w.length]; }, tell: playNext,
      more: 'Letting go matters: as long as you hold SAVE, the next part waits. Stay in each part as long as you like: four bars is a good start. Every change waits for the next bar, so it is always in time. Made a mistake? Go on: you can play it again as often as you want.' },
    { say: 'Let the ending play for a few bars. Then press PLAY to stop. Your song is written.', hi: ['PLAY'], goal: (c) => !L(c).playing && !L(c).songRec },
    { ...SONGMODE },
    { ...LISTEN, say: 'Let go of SAVE. Press PLAY, and take your hands away. This is your song, from the first bar to the last.' },
    { ...LOOPMODE, say: 'What a moment! Hold SAVE and press key 13 again, to go back to your loop.', skip: undefined },
    { say: 'A start, a middle and an end. You made a loop into a song!', more: 'Do you want to change the order by hand? Tap SAVE on the screen with the four tracks: there is your song, part by part. KNOB 1 picks a part, KNOB 2 changes its section, and KNOB 3 sets how many bars it plays. Your song has to be stopped. Tap SAVE again to keep it.' },
  ] },

  { id: 'perform', no: 23, title: 'Play it your way', sub: 'Your song, live', color: 'yellow', writes: true, warn: 'In this lesson you play your sections live. Your saved sections stay as they are, but the loop you are working on is replaced by them.', steps: [
    { say: 'The same song twice. In which one is somebody playing it right now?', game: { clips: ['live-no', 'live-yes'], right: 1,
      yes: 'Yes! Somebody is making choices.', no: 'Listen for surprises: something stops, something stutters, something comes back.' }, more: 'You don’t need more notes to perform. You need moments.' },
    STOP, HOME, NEEDS((c) => (L(c).stored & 3) === 3, 'This lesson needs a verse and a chorus. Do the lesson “Verse and chorus” first, and then come back.'), LOOPMODE,
    { say: 'Hold SAVE and press key 2, to start from your chorus.', hi: ['SAVE', 'w2'], goal: (c) => L(c).section === 1, skip: (c) => L(c).section === 1 && !L(c).mutes },
    { ...BEAT, say: 'Let go of SAVE and press PLAY.' },
    { say: (c) => (c.real ? 'Free your hands: hold GLO, tap HOME, and let go of both. The screen says LOCK. Now switch tracks off and on with keys 1 to 4, four times.' : 'Free your hands: click the little lock under GLO. Now switch tracks off and on with keys 1 to 4, four times.'), hi: ['GLO', 'HOME', ...W(1, 2, 3, 4)], noHow: true, goal: changes(4), more: 'On a real FM-1 you lock a button like this: hold it, tap HOME, and let go of both. The button blinks. It works with FX, SEQ, SAVE and the others too.' },
    { say: (c) => `${c.real ? '' : 'Lock GLO again. '}Now with good timing: count one, two, three, four, and press a key exactly on “one”. Three times.`, hi: ['GLO', ...W(1, 2, 3, 4)], noHow: true, goal: onOne, tell: (c) => c.bag.late || null, more: 'A little early is better than a little late. Watch the four small lights next to PLAY on the screen, or listen for the first kick.' },
    { ...UNLOCK, say: 'Tap GLO to unlock it. Then press HOME until you see your four tracks.' },
    { say: (c) => (c.real ? 'Now lock the effects: hold FX, tap HOME, and let go of both. One hand plays the keys, the other turns KNOB 1. Try three effects.' : 'Now lock the effects: click the little lock under FX. Hold a few keys, and turn KNOB 1 in between. Try three effects.'), hi: ['FX', 'HOME', 'KNOB 1', ...ALLW], noHow: true, goal: (c) => { const s = c.bag.p ||= new Set(); if (L(c).punch) s.add(L(c).punch); return [Math.min(s.size, 3), 3]; }, more: 'Turn KNOB 1 back until it says OFF when you are done.' },
    { ...UNLOCK, say: 'Tap FX to unlock it. Then press HOME until you see your four tracks.' },
    { say: 'Make a small plan. How do you start? Where is the break? Where is the big moment? How do you end?', hi: [], more: 'An example: start with the verse. After four bars, the chorus. Then take the drums away, use one effect, bring everything back, and stop.' },
    { say: 'Your stage! Play for a minute: change the section, switch a track off or on, and use an effect. Press PLAY when you are done.', hi: ['SAVE', 'GLO', 'FX', 'PLAY'], noHow: true, goal: show, tell: showLeft, more: 'Let go of each button before you hold the next one. Nobody hears it, so anything goes. Something went wrong? Do it again, and it is on purpose.' },
    { ...BEAT, say: 'Good musicians do it twice. Press PLAY, and try the same plan again, a little better.', skip: undefined, more: 'Is somebody around? Play it to them. That changes everything.' },
    { say: 'Play as long as you like. Press Next when you are done.', hi: ['SAVE', 'GLO', 'FX'], noHow: true, more: 'Do you want to keep a performance? Hold SAVE and press key 14 before you start. SLOOP writes down which sections you play, and for how long. Effects and switched tracks are not written down.' },
    { say: 'Press PLAY to stop.', hi: ['PLAY'], goal: (c) => !L(c).playing, skip: (c) => !L(c).playing },
    { ...ALLON, say: 'Tidy up: hold GLO and press the dark tracks, until all four are on again.' },
    { say: 'That was a performance. You chose the moments, and nobody else would have played it like that.', more: 'This is all that a DJ or a live act does: a few good parts, and the right moment for each.' },
  ] },

  { id: 'finish', no: 24, title: 'Finish it', sub: 'Your first finished song', color: 'orange', writes: true, warn: 'In this lesson you make small changes to your saved sections, and finish your song.', steps: [
    { say: 'Today you finish a song. Not a perfect one: a finished one. That is what most people never do.', more: 'Every musician has a drawer full of loops. You learn more from one finished song than from ten great beginnings.' },
    STOP, HOME, NEEDS((c) => L(c).stored === 15, 'Your song needs four parts: a verse, a chorus, an intro and an ending. Do the lesson “Start, middle, end” first, and then come back.'),
    SONGMODE,
    { ...LISTEN, say: 'Let go of SAVE and press PLAY. Listen to the end, and touch nothing. Pretend that somebody else made it.' },
    { say: 'What stood out? Write down three small things that you want to change. Only three!', hi: [], more: 'For example: the tune is too quiet. The verse is too long. The beat is boring. The ending comes too suddenly. Something is too loud. If you can’t think of three, two is fine.' },
    LOOPMODE,
    { say: 'The first one. In which part did you hear it? Hold SAVE and press its key: 1 verse, 2 chorus, 3 intro, 4 ending.', hi: ['SAVE', ...W(1, 2, 3, 4)], more: 'Now that part is your loop, and you can work on it. Press PLAY to hear it.' },
    { say: 'Change that one thing, and nothing else. Open “Tell me more” if you forgot how.', hi: [], more: 'Too loud or too quiet: hold GLO and turn the knob of that track. A track too many: hold GLO and press its key. Boring beat: hold SEQ and change a step. Wrong note: tap SEQ, find it with KNOB 1, and turn KNOB 2. Dull sound: hold FX and turn KNOB 4. Too close: tap FX and turn KNOB 4. A part is too long: that is on the song page. Tap SAVE on the screen with the four tracks, pick the part with KNOB 1, turn KNOB 3, and tap SAVE again.' },
    { say: 'Better? Keep it: hold SAVE and press the key below, twice. That is 5 for the verse, 6 chorus, 7 intro, 8 ending.', hi: ['SAVE', ...W(5, 6, 7, 8)], more: 'Not better? Then load the part again, and the old one is back. Be careful to press the right key: it replaces that section.' },
    { say: 'Do the same for the other two: load the part, change one thing, keep it. Then stop. Really!', hi: ['SAVE'], noHow: true, more: 'Load with SAVE and keys 1 to 4. Keep with SAVE and keys 5 to 8, twice. You will hear more things you could change. Write them down for your next song.' },
    { ...STOP, say: 'Press PLAY to stop your loop.' },
    SONGMODE,
    { ...LISTEN, say: 'Now the final version. Let go of SAVE, press PLAY, and enjoy it to the end.' },
    { ...LOOPMODE, say: 'Hold SAVE and press key 13, to go back to your loop.' },
    { say: 'Your song needs a name. The first one that comes to your mind is usually right. Say it out loud!', hi: [], more: 'No idea? Take the weather, the day, or what you had for breakfast. Many famous songs got their names like that.' },
    { say: (c) => (c.real ? 'Keep it safe: click “FM-1 connected” at the top of this page, and then “Save a backup”. That file is your song.' : 'Your song is saved in this browser, on this computer. It stays there until you erase it, or clear your browser’s data.'), hi: [], more: 'An FM-1 holds one song with four sections. To start a new one without losing this one, make a backup of your real FM-1 first. SLOOP’s own editor can put it back.' },
    { say: 'One last thing: play it to somebody. Today, not when it is better.', hi: [], more: 'You may hear every little mistake. They will hear a song that you made.' },
    { say: 'You started with a single key. Now you have a beat, a bass, chords, a tune, a verse, a chorus, and a finished song. You are a musician.', more: 'What now? Make a second song, and make it different: faster or slower, sad instead of happy, or without any drums. It will take you half the time.' },
  ] },
];

/* ------------------------------------------------ challenges: a goal and a list, no steps */
// A step with tasks: { say, hint, hi, goal(c), keep }. Each task has its own c.bag. keep: once done, it stays done; the others
// show how things are now. c.fresh: the loop has been read since the step began. choices: buttons, kept in memo under `pick`.
const upTo = (n, of) => [Math.min(n, of), of];
const lanes = (c) => Array.from({ length: 16 }, (_, l) => l).filter((l) => c.s.drums.some((d) => d >> l & 1)).length;
const hits = (c, f) => c.s.drums.reduce((n, d, i) => n + Array.from({ length: 16 }, (_, l) => l).filter((l) => d >> l & 1 && c.s.hits[i] && f(c.s.hits[i], l, i)).length, 0);
const chordSteps = (c) => c.s.synth[1].slice(0, L(c).tracks[1].len).filter((n) => n?.length >= 3);
const firstChord = (c) => { const f = chordSteps(c)[0]; return f ? chordDegree(c, f) : null; };
const sounds = (c) => c.s.tracks.map(sound);
const picked = (n) => (c) => { const now = sounds(c), was = c.bag.was ||= now; return upTo(now.filter((x, i) => x !== was[i]).length, n); };
const vanish = (c) => { if (L(c).playing && L(c).mutes) c.bag.off = true; return !!c.bag.off && L(c).playing && !L(c).mutes; };
const any = (...f) => (c) => f.some((g) => g(c));
const DARK = any(dial(50, (v) => v <= -17), dial(29, (v) => v <= -12, 1)), FAR = any(dial(36, (v) => v >= 75), dial(35, (v) => v >= 50));
const written = (c) => JSON.stringify([c.s.drums, c.s.steps.map((t) => t.map((s) => [s?.notes, s?.time]))]);
const sameNotes = (c) => { if (!c.fresh) return false; const now = written(c); c.bag.was ??= now; return now === c.bag.was; };
const PLAYS = { say: 'Your loop is playing.', hint: 'Press PLAY.', hi: ['PLAY'], goal: (c) => L(c).playing };
const HEAR = 'Hear it all once more. Press Next when you are happy with it, or change what you like.';
// what comes before a challenge, and after it. The virtual FM-1 has a song of its own for each challenge: only a real one needs these.
const KEEP = { skip: (c) => !c.real || c.s.isEmpty(), hi: ['SAVE'], noHow: true, say: (c) => { const free = [0, 1, 2, 3].find((n) => !(L(c).stored >> n & 1)); return free === undefined
  ? 'Do you want to keep the loop you have now? All your sections are full, so save a backup first: click “FM-1 connected” at the top of this page.' : `Do you want to keep the loop you have now? Hold SAVE and press key ${free + 5}. That section is still free.`; }, more: 'Your FM-1 holds one loop and four sections. If your loop is the same as one of your sections, it is safe already. Then just press Next.' };
const FRESH = { say: 'Start with an empty page. Press ENV, then press SAVE until the bottom of the screen says TOOLS. Turn KNOB 4 one click right, then one more.', hi: ['ENV', 'SAVE', 'KNOB 4'], noHow: true, poll: true,
  goal: (c) => { const ok = c.s.isEmpty(); if (ok) c.memo.cleaned = true; return ok; }, skip: (c) => c.s.isEmpty(), more: 'This empties the loop, not your sections. The song has to be stopped. Look at the bottom of the screen before you turn: on the page called SECTION, the same knob saves over a section instead. Do you want to go on with what is there? Then press Skip. On the virtual FM-1, “Start with an empty FM-1” below the picture does the same.' };
const CLEANED = { say: 'All clean! Press HOME once to go back to the four tracks.', hi: ['HOME'], skip: (c) => !c.memo.cleaned };
const BACK = { skip: (c) => !c.real, hi: ['SAVE'], noHow: true, say: 'Do you want your own song back? Hold SAVE and press the key of its section, 1 to 4.', more: 'That replaces the loop you just made. Do you like it? Save it first: hold SAVE and press a key from 5 to 8 whose section is free.' };
const APART = 'On the virtual FM-1, this challenge has its own song. The one from your lessons is put away safely, and it is back as soon as you open a lesson.';

const STYLE = {
  lofi: { name: 'Lo-fi', tempo: 80, kit: 'LO-FI', use: 'UP BASS for the bass, DUSTY PNO for the chords, LOFI FLUTE for the tune', trick: { say: 'The trick: some DUST, like an old record.', hint: 'Hold FX and turn KNOB 2 right, to about 20 or more. A little swing helps too: KNOB 1 on the four tracks.', hi: ['FX', 'KNOB 2'], goal: dial(27, (v) => v >= 22, 1) } },
  house: { name: 'House', tempo: 122, kit: 'HOUSE', use: 'MONO BASS for the bass, HOUSE ORGN for the chords, MIN7 STAB for short hits', trick: { say: 'The trick: a kick on every beat.', hint: 'Tap key 1, then hold SEQ and press keys 1, 5, 9 and 13. Then hold FX and turn KNOB 3 right: everything ducks under the kick.', hi: ['SEQ', ...W(1, 5, 9, 13)], goal: stepsOn(0, [1, 5, 9, 13]), keep: false } },
  trap: { name: 'Trap', tempo: 140, kit: 'TRAP', use: '808 BOOM for the bass, DARK STR for the chords, TRAP BELL for the tune', trick: { say: 'The trick: a rolling hi-hat.', hint: 'Tap key 5 and put it on a step. Hold SEQ and that step, and turn KNOB 3 to x3 or x4.', hi: ['SEQ', 'KNOB 3'], goal: (c) => hits(c, (h, l) => l === 4 && h.repeat[l] >= 3) > 0, keep: false } },
  boombap: { name: 'Boom bap', tempo: 90, kit: 'BOOMBAP', use: 'BASS GTR for the bass, RHODES for the chords, HORN STAB for the tune', trick: { say: 'The trick: at least two quiet ghost hits.', hint: 'Tap the snare, key 3, and put it on two more steps. Hold SEQ and one of those steps, and turn KNOB 2 left until it says GHOST.', hi: ['SEQ', 'KNOB 2'], goal: (c) => upTo(hits(c, (h, l) => h.level[l] === 1), 2), keep: false } },
  ambient: { name: 'Ambient', tempo: 70, kit: 'AMBIENT', use: 'CHOIR AAH for the low part, SHIMMER for the chords, KALIMBA for the tune', trick: { say: 'The trick: a huge room around one of your sounds.', hint: 'Pick a track, tap FX, and turn KNOB 4 right until REV says 60 or more.', hi: ['FX', 'KNOB 4'], goal: dial(36, (v) => v >= 75) } },
};
const style = (c) => STYLE[c.memo.style];
const part = (n, letter, name) => ({ say: `${name}, in section ${letter}.`, hint: `When the loop sounds like ${/^A/.test(name) ? name.replace('A', 'a') : name}, hold SAVE and press key ${n + 5}, and once more if the screen asks. GLO and keys 1 to 4 switch tracks off and on: a section remembers that.`, hi: ['SAVE', `w${n + 5}`], keep: true, goal: (c) => (c.real ? saved(n)(c) : !!(L(c).stored >> n & 1)) });

export const CHALLENGES = [
  { id: 'c1', challenge: 1, after: 5, title: 'Your own loop', sub: 'Three drums, a bass line, and a small surprise', color: 'blue', writes: true, warn: 'This challenge starts with an empty loop. Your sections stay.', steps: [
    { say: 'No steps this time! Make a loop that is all yours. There is no wrong way to do it.', more: `The page shows you a short list. It ticks things off by itself, in any order. If you are stuck, press Hint. ${APART}` },
    KEEP, FRESH, CLEANED,
    { say: 'Make your own loop.', poll: true, tasks: [
      { say: 'Three different drums in your beat.', hint: 'Turn ALGORITHM to track 4. Tap a drum, then hold SEQ and press the steps where it should play. Do that with three different drums.', hi: ['ALGORITHM', 'SEQ'], goal: (c) => upTo(lanes(c), 3) },
      { say: 'A bass line on track 1: four notes or more.', hint: 'Turn ALGORITHM to track 1 and press PLAY. Press REC, play four notes, and press REC again. Or tap a key, hold SEQ, and press a step.', hi: ['ALGORITHM', 'PLAY', 'REC'], goal: (c) => upTo(tune(c, 0).length, 4) },
      { say: 'A new sound or drum kit that you like.', hint: 'Pick a track with ALGORITHM and turn PRESETS. Nothing happens? Press HOME first.', hi: ['PRESETS'], keep: true, goal: picked(1) },
      { say: 'While it plays, make one part disappear, and bring it back.', hint: 'Press PLAY. Hold GLO and press key 1 or key 4. Press the same key again to bring it back.', hi: ['GLO', 'w1', 'w4'], keep: true, goal: vanish },
    ] },
    { say: 'You made this, without any instructions. Listen to it for a while!', more: HEAR }, SAVED, BACK,
    { say: 'A beat, a bass, and a moment where something is missing: a lot of music is made of just that.', more: 'You can open this challenge again and make another one.' },
  ] },
  { id: 'c2', challenge: 2, after: 9, title: 'Make people nod', sub: 'Turn a stiff beat into one that grooves', color: 'orange', writes: true, warn: 'This challenge starts with an empty loop. Your sections stay.', steps: [
    { say: 'First you build a beat that is as stiff as a robot. Then you bring it to life.', more: `You need everything from lessons 6 to 9: swing, soft hits, empty steps and small surprises. ${APART}` },
    KEEP, FRESH, CLEANED,
    { say: 'Build the robot.', poll: [3], grid: true, tasks: [
      { say: 'The kick on 1, 5, 9 and 13.', hint: 'Turn ALGORITHM to track 4. Tap key 1, then hold SEQ and press keys 1, 5, 9 and 13.', hi: ['SEQ', ...W(1, 5, 9, 13)], goal: stepsOn(0, [1, 5, 9, 13]) },
      { say: 'The snare on 5 and 13.', hint: 'Tap key 3, then hold SEQ and press keys 5 and 13.', hi: ['SEQ', ...W(5, 13)], goal: stepsOn(2, [5, 13]) },
      { say: 'The hi-hat on all 16 steps.', hint: 'Tap key 5, then hold SEQ and press every white key.', hi: ['SEQ', ...ALLW], goal: stepsOn(4, Array.from({ length: 16 }, (_, i) => i + 1)) },
    ] },
    { say: 'Now make it human. Change what you like, until people nod.', poll: [3], grid: true, tasks: [
      { say: 'Something comes a little late.', hint: 'On the four tracks, turn KNOB 1 right for swing, to 20 or more. Or hold SEQ and one step, and turn KNOB 4.', hi: ['KNOB 1'], goal: (c) => c.s.swing >= 15 || hits(c, (h, l, i) => Math.abs(c.s.nudge[i]) >= 3) > 0 },
      { say: 'At least two soft hits.', hint: 'Tap the drum. Hold SEQ and one of its steps, and turn KNOB 2 left until it says SOFT or GHOST.', hi: ['SEQ', 'KNOB 2'], goal: (c) => upTo(hits(c, (h, l) => h.level[l] === 1 || h.level[l] === 2), 2) },
      { say: 'At least four completely empty steps.', hint: 'Take hits away: tap the drum, hold SEQ, and press a step that is lit. The hi-hat is the best place to start.', hi: ['SEQ'], goal: (c) => upTo(hasDrums(c) ? c.s.drums.slice(0, 16).filter((d) => !d).length : 0, 4) },
      { say: 'One small surprise: a roll, or a hit that only plays in a fill.', hint: 'Hold SEQ and a step, and turn KNOB 3 to x2 or more. Or hold SEQ and a step, and tap OCT+ until it says FILL ONLY.', hi: ['SEQ', 'KNOB 3', 'OCT+'], goal: (c) => hits(c, (h, l, i) => h.repeat[l] > 1 || c.s.cond[i] === 1) > 0 },
      PLAYS,
    ] },
    { say: 'The real test: close your eyes and listen to four rounds. Does your head move by itself?', more: 'Not yet? Take one more thing away, or make the swing a little stronger or weaker. Tiny changes matter here.' }, SAVED, BACK,
    { say: 'The robot is gone. You did that with timing, loudness and silence, and hardly any new notes.', more: 'Play it to somebody and watch their head, not their face.' },
  ] },
  { id: 'c3', challenge: 3, after: 16, title: 'Happy, then sad', sub: 'One song, two moods', color: 'green', writes: true, warn: 'This challenge starts with an empty loop. Your sections stay.', steps: [
    { say: 'Make a small, happy song. Then make it sad, without starting again.', more: `You need chords and a tune, as in lessons 11 to 14. ${APART}` },
    KEEP, FRESH, CLEANED,
    { say: 'First, something happy.', poll: [1, 2], tasks: [
      { say: 'Four chords on track 2, one for each bar.', hint: 'Track 2. Hold SEL: KNOB 2 to MAJ, KNOB 1 to TRIAD. Hold SEQ: KNOB 2 to 1BAR, KNOB 4 to 4. Then tap a key, hold SEQ, press key 1. Go on with the next key and step.', hi: ['SEL', 'SEQ', 'KNOB 1', 'KNOB 2', 'KNOB 4'], goal: (c) => upTo(chordSteps(c).length, 4) },
      { say: 'The first one is home: key 5.', hint: 'Not sure which four to take? Keys 5, 9, 10 and 8 always work. Wrong chord? Hold SEQ and press its step to clear it.', hi: W(5, 8, 9, 10), goal: (c) => firstChord(c) === 0 },
      { say: 'A tune on track 3, with four notes or more.', hint: 'Track 3. Tap SEL and turn KNOB 2 to PEN, and set KNOB 3 to WHITE: then every white key fits. Press PLAY, press REC, play, and press REC again.', hi: ['SEL', 'PLAY', 'REC'], goal: (c) => upTo(tune(c).length, 4) },
      { ...PLAYS, say: 'It is playing.' },
    ] },
    { say: 'Listen to it. Bright and friendly! Now somebody has to leave. How would the same song sound then?', more: 'Think about it before you go on. What would you change?' },
    { say: 'Now make it sad. Don’t start again!', poll: [1, 2], tasks: [
      { say: 'The same chords, but the sad one comes first: key 10.', hint: 'Did you play 5, 9, 10, 8? Then hold EDIT on track 2 and turn KNOB 1 two clicks left. Every chord moves two bars earlier: 10, 8, 5, 9.', hi: ['EDIT', 'KNOB 1'], goal: (c) => chordSteps(c).length >= 4 && firstChord(c) === 5 },
      { say: 'Clearly slower.', hint: 'Turn SELECT left on the four tracks: ten clicks or more.', hi: ['SELECT'], goal: (c) => !!c.start && L(c).bpm <= c.start.bpm - 8 },
      { say: 'One sound that is darker, further away, or completely different.', hint: 'Darker: hold FX and turn KNOB 4 left, to about LP 30. Further away: tap FX and turn KNOB 4 right, past 60. Different: turn PRESETS.', hi: ['FX', 'KNOB 4', 'PRESETS'], keep: true, goal: (c) => DARK(c) || FAR(c) || picked(1)(c)[0] > 0 },
      { ...PLAYS, say: 'It is playing.' },
    ] },
    { say: 'The same four chords, and nearly the same tune. Why does it feel so different?', more: 'Your ear takes the first chord as home. Start on key 10, and home is a sadder place. Changing the scale with SEL would not have done this: it only changes what you play next, not what is recorded already.' }, SAVED, BACK,
    { say: 'You can now give a song a mood. Many famous songs use exactly these four chords, some happy and some sad.', more: 'Try the other ones first, too: starting on key 8 feels like dreaming.' },
  ] },
  { id: 'c4', challenge: 4, after: 19, title: 'Same notes, new song', sub: 'From day to night', color: 'yellow', own: 'copy', writes: true, warn: 'This challenge changes the sounds of the loop you have now. The notes stay the same.', steps: [
    { say: 'Take the song you have, and make it feel like night instead of day. One rule: you may not change a single note.', more: 'You need the sounds from lessons 17 to 19. On the virtual FM-1, you work on a copy: the song from your lessons stays as it is.' },
    KEEP, STOP, HOME, NEEDS((c) => synths(c) + hasDrums(c) >= 2, 'This challenge needs a song with at least two tracks. Do the first lessons, up to “Record a bass line”, and then come back.'),
    { ...BEAT, say: 'Press PLAY, and listen to the day once more.' },
    { say: 'Turn day into night.', poll: true, tasks: [
      { say: 'All the notes are still the same.', hint: 'Did a note change by accident? Hold EDIT and tap OCT− to undo it.', hi: ['EDIT', 'OCT−'], goal: sameNotes },
      { say: 'Another speed: at least 8 slower or faster.', hint: 'Turn SELECT on the four tracks. Night can be slow, or it can be a night out!', hi: ['SELECT'], goal: (c) => !!c.start && Math.abs(L(c).bpm - c.start.bpm) >= 8 },
      { say: 'New sounds on two tracks.', hint: 'Press HOME, pick a track with ALGORITHM, and turn PRESETS. On track 4 you get another drum kit.', hi: ['ALGORITHM', 'PRESETS'], keep: true, goal: picked(2) },
      { say: 'Something dark.', hint: 'Hold FX and turn KNOB 4 left for one track, or KNOB 1 left for the whole song, until it says LP and about 30.', hi: ['FX', 'KNOB 1', 'KNOB 4'], keep: true, goal: DARK },
      { say: 'Something far away.', hint: 'Pick a track, tap FX, and turn KNOB 4 right until REV says 60 or more. Or turn KNOB 3 for echo.', hi: ['FX', 'KNOB 3', 'KNOB 4'], keep: true, goal: FAR },
    ] },
    { say: 'Close your eyes. Where are you? In a car, in a city, in a forest?', more: HEAR }, SAVED,
    { ...BACK, say: 'Do you want the day back? Hold SAVE and press the key of its section, 1 to 4.' },
    { say: 'Same notes, new song. This is what people mean when they talk about production.', more: 'Do this with any song that bores you. Often the notes are fine, and only the light is wrong.' },
  ] },
  { id: 'c5', challenge: 5, after: 24, title: 'Your second song', sub: 'From nothing to finished, on your own', color: 'orange', writes: true, warn: 'This challenge starts with an empty loop and replaces all four sections. Save a backup first if you want to keep your first song!', steps: [
    { say: 'You have finished one song. Now make another one, from nothing, on your own.', more: `Take your time: this does not have to happen in one day. The page remembers where you were. ${APART}` },
    { skip: (c) => !c.real || !L(c).stored, say: 'Careful: this challenge uses all four sections, so your first song would be replaced. Save a backup now: click “FM-1 connected” at the top of this page.', more: 'The backup is a file with everything on your FM-1. SLOOP’s own editor can put it back.' },
    FRESH, CLEANED,
    { say: 'What kind of song will it be?', pick: 'style', choices: [...Object.entries(STYLE).map(([id, s]) => [id, s.name]), ['own', 'My own idea']], more: 'Each style gives you a speed, some sounds and one trick to start with. They are ideas, not rules. Not sure? Lo-fi is a friendly one.' },
    { say: (c) => (style(c) ? `${style(c).name}: around ${style(c).tempo} BPM, with the drum kit ${style(c).kit}. Try ${style(c).use}.` : 'Your own idea! Hum it, tap it on the table, or just start with one sound that you love.'), hi: ['SELECT', 'PRESETS'],
      more: 'Turn PRESETS on each track to find the sounds. They come in groups: bass, keys, organ, pads, leads, plucks and bells, stabs, and effects. Anything else that you like is fine too.' },
    { say: 'Part one: the loop.', poll: true, tasks: (c) => [
      ...(style(c) ? [{ say: `The speed: around ${style(c).tempo}.`, hint: 'Turn SELECT on the four tracks.', hi: ['SELECT'], goal: (x) => Math.abs(L(x).bpm - style(x).tempo) <= 10 }] : []),
      { say: 'A beat with three different drums.', hint: 'Track 4. Tap a drum, hold SEQ, and press the steps.', hi: ['ALGORITHM', 'SEQ'], goal: (x) => upTo(lanes(x), 3) },
      { say: 'A low part on track 1: three notes or more.', hint: 'Think of lesson 13: one note for each bar, following the chords, is enough.', hi: ['ALGORITHM', 'SEQ'], goal: (x) => upTo(tune(x, 0).length, 3) },
      { say: 'Chords on track 2: two or more.', hint: 'Think of lesson 12: hold SEL and set KNOB 1 to TRIAD. Hold SEQ, set KNOB 2 to 1BAR and KNOB 4 to 4. Then tap a key, hold SEQ, and press a step.', hi: ['SEL', 'SEQ'], goal: (x) => upTo(chordSteps(x).length, 2) },
      { say: 'A tune on track 3: three notes or more.', hint: 'Think of lesson 14: tap SEL and pick PEN, set KNOB 3 to WHITE, and record something that you can hum.', hi: ['SEL', 'REC'], goal: (x) => upTo(tune(x).length, 3) },
      ...(style(c) ? [{ keep: true, ...style(c).trick }] : []),
    ] },
    { say: 'Part two: the song. You already know how, from lessons 21 and 22.', poll: [3], tasks: [
      part(0, 'A', 'A verse'), part(1, 'B', 'A chorus'), part(2, 'C', 'An intro'), part(3, 'D', 'An ending'),
      { say: 'The order: play your sections, and let SLOOP write it down.', hint: 'Stop. Hold SAVE: key 3 for the intro, then key 14 for REC. Let go and press PLAY. Then hold SAVE, press the next section, and let go, again and again. Press PLAY after the ending.', hi: ['SAVE', 'PLAY', 'w14'], keep: true, goal: (c) => { if (L(c).songRec) c.bag.on = true; return !!c.bag.on && !L(c).songRec && !L(c).playing; } },
      { say: 'Listen to it, from the first bar to the last.', hint: 'Hold SAVE and press key 13 for song mode, and then press PLAY. Hands off!', hi: ['SAVE', 'w13', 'PLAY'], keep: true, goal: (c) => { if (L(c).songPlays) c.bag.on = true; return !!c.bag.on && !L(c).playing && L(c).entry >= L(c).entries; } },
    ] },
    { say: 'Change three small things at most. Then stop, and give it a name.', more: 'Finished is better than perfect. You know that already!' },
    { ...LOOPMODE, more: 'Your song stays as it is. Hold SAVE and press key 13 again whenever you want to hear it.' },
    { say: (c) => (c.real ? 'Keep it safe: click “FM-1 connected” at the top of this page, and then “Save a backup”.' : 'Your second song is saved in this browser. Open this challenge again whenever you want to hear it.'), more: 'With one backup file for each song, a real FM-1 can hold as many songs as you like, one at a time.' },
    { say: 'Your second song! The first one had a teacher. This one had only you.', more: 'The third one will be easier again. That is the whole secret.' },
  ] },
];
