// SPDX-License-Identifier: GPL-3.0-only
// The lessons. A step: say (short, read aloud), more (extra detail), hi (controls to light up),
//   goal(c) -> true, or [done, of] for a progress count; no goal: the learner presses Next.
//   skip(c): true when it is already so (the step is passed over).  poll: read the steps again and again (true, or the tracks).
//   grid / lane / want: the beat grid; bars / want: the four bars of a synth track.  say, hi and want may be functions of c.
//   game: two clips to compare: right (which one the question means), or pick (a choice, kept in memo under that name).
// c: { memo (kept for the whole lesson), ev (the event, or null), s (session: live, drums, synth, tracks), bag (this step's own), start (live at its start) }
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
const octave = (d) => (c) => {
  if (!noteOn(c)) return false;
  const hit = c.bag.last !== undefined && c.ev.note === c.bag.last + 12 * d;
  c.bag.last = c.ev.note;
  return hit;
};
const W = (...n) => n.map((k) => `w${k}`);
const ALLW = W(...Array.from({ length: 16 }, (_, i) => i + 1));

const HOLD = 'On the virtual FM-1, press the little lock under a button to keep it held down. Shift-click works too.';
const HOLD_OCT = 'On the virtual FM-1, hold Z for OCT− or X for OCT+ on your computer keyboard while you click the key. Shift-click works too.';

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
const WRONG = `Wrong chord on a step? Hold SEQ and press that step to clear it. Then let go, play the right key, and put it in again. ${HOLD}`;

// steps that several lessons share; most are passed over when it is already so
const STOP = { say: 'Press PLAY to stop your loop for now, so that you can hear better.', hi: ['PLAY'], goal: (c) => !L(c).playing, skip: (c) => !L(c).playing };
const HOME = { say: 'Look at the screen. Do you see your four tracks? If not, press HOME.', hi: ['HOME'], more: 'This matters: on some other screens, the keys write notes straight into your loop. If you get a light show, press HOME once more. Then press Next.' };
const MAJOR = () => ({ say: 'Hold SEL and turn KNOB 2 until it says MAJ.', hi: ['SEL', 'KNOB 2'], goal: (c) => c.s.set.every((t) => t.scale === 1), skip: (c) => c.s.set.every((t) => t.scale === 1),
  more: `This picks the family of notes for all three synth tracks. Already on MAJ? Turn one click away and back. ${HOLD}` });
const NOCHORD = (t) => ({ say: 'Hold SEL and turn KNOB 1 until it says OFF. This track plays one note at a time.', hi: ['SEL', 'KNOB 1'], goal: (c) => c.s.set[t].chord === 0, skip: (c) => c.s.set[t].chord === 0, more: HOLD });
const TRIAD = { say: 'Hold SEL and turn KNOB 1 until it says TRIAD, so that one key plays a chord.', hi: ['SEL', 'KNOB 1'], goal: (c) => c.s.set[1].chord === 1, skip: (c) => c.s.set[1].chord === 1, more: HOLD };
const POLY = { say: 'The sound on this track can only play one note at a time. Turn PRESETS until this step ticks itself off.', hi: ['PRESETS'], goal: (c) => c.s.set[1].voice === 0, skip: (c) => c.s.set[1].voice === 0, more: 'RHODES is a good one to start with. Press HOME first if PRESETS does nothing.' };
const CLEAR = (t) => ({ hi: ['REC'], poll: [t], goal: (c) => empty(c, t), skip: (c) => empty(c, t), more: 'If you let go too early, nothing is lost: press REC again to switch recording off, and try once more.' });
const FOUR = (t) => ({ hi: ['SEQ', 'KNOB 4'], goal: (c) => L(c).tracks[t].len === 4, skip: (c) => L(c).tracks[t].len === 4, more: HOLD });
const SAVED = { say: 'Press PLAY to stop. SLOOP then saves your song by itself. Give it half a minute.', hi: ['PLAY'], goal: (c) => !L(c).playing, skip: (c) => !L(c).playing, more: 'It only saves while the song is stopped, so stop it before you switch off or close this page.' };

export const LESSONS = [
  { id: 'hello', no: 1, title: 'Hello, SLOOP!', sub: 'Keys, octaves and sounds', color: 'blue', steps: [
    { say: 'This is the FM-1. SLOOP turns it into a little band: three synths and a drum machine. Let’s make some noise!',
      more: 'Everything here is the real SLOOP firmware, so what you learn works the same on a real FM-1.' },
    { say: 'Turn the ALGORITHM knob until track 1, the blue one, lights up.', hi: ['ALGORITHM'], goal: track(1), skip: track(1),
      more: 'ALGORITHM always picks the track you play: 1 blue, 2 green, 3 yellow, 4 orange.' },
    { say: 'Tap a key. Any key!', hi: ALLW, goal: countNotes(1),
      more: 'On a computer keyboard: A S D F G H J K L are white keys, and W E T Y U O P are black ones.' },
    { say: 'Great! Now find five different notes.', hi: ALLW,
      goal: (c) => { c.bag.set ||= new Set(); if (noteOn(c)) c.bag.set.add(c.ev.note); return [Math.min(c.bag.set.size, 5), 5]; },
      more: 'Low notes are on the left and high notes on the right. Track 1 starts with a deep bass called 808 BOOM. Small laptop speakers may struggle with it, so try headphones.' },
    { say: 'Play a key, press OCT+, then play the same key again. Hear it jump up?', hi: ['OCT+'], goal: octave(1),
      more: 'An octave is the same note, only higher. You can go up more than once. This is what OCT+ and OCT− do on the three synth tracks. On the drum track they do something else: lesson 2 shows you.' },
    { say: 'Now the other way: play a key, press OCT−, and play it again.', hi: ['OCT−'], goal: octave(-1),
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
    { say: 'On the drums, the OCT buttons change how hard you hit. Hold OCT− and tap the snare. So soft!', hi: ['OCT−', 'w3'], goal: hit((v) => v < 100),
      more: `Drummers call this a ghost note. The keys cannot feel how hard you press, so you hold OCT− instead. ${HOLD_OCT}` },
    { say: 'Now hold OCT+ and tap the snare. Bang!', hi: ['OCT+', 'w3'], goal: hit((v) => v > 100),
      more: `That is a hard hit. Let go and your hits are normal again. On tracks 1, 2 and 3, the same buttons change the octave. ${HOLD_OCT}` },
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
      more: 'This is called NEW. The first click arms it and the second one does it, so be quick: you have about a second and a half. It empties the loop you are working on, but not your saved sections A to D. To keep your loop, press Skip instead, but then the next steps may look different.' },
    { say: 'All clean! Press HOME once to go back to the four tracks.', hi: ['HOME'], skip: (c) => !c.memo.cleaned,
      more: 'If you press it again you get a light show. Press HOME once more to close it.' },
    { say: 'Turn ALGORITHM to the drums: track 4.', hi: ['ALGORITHM'], goal: track(4), skip: track(4) },
    { say: 'Tap the kick, so SLOOP knows which drum you want.', hi: ['w1'], goal: drum(0) },
    { say: 'Hold SEQ. The 16 white keys turn into the 16 steps! While you hold it, press keys 1, 5, 9 and 13.', hi: ['SEQ', ...W(1, 5, 9, 13)], grid: true, lane: 0, want: [1, 5, 9, 13], poll: true,
      goal: stepsOn(0, [1, 5, 9, 13]), more: `Pressed the wrong one? Press it again to clear it. ${HOLD}` },
    { say: 'Let go of SEQ and press PLAY.', hi: ['PLAY'], grid: true, goal: (c) => L(c).playing, more: 'Four kicks, one on every beat. This is called “four on the floor”.' },
    { say: 'Now the snare. Tap white key 3 to choose it.', hi: ['w3'], goal: drum(2), more: 'You can leave the beat playing.' },
    { say: 'Hold SEQ and press keys 5 and 13.', hi: ['SEQ', ...W(5, 13)], grid: true, lane: 2, want: [5, 13], poll: true, goal: stepsOn(2, [5, 13]),
      more: `The snare answers the kick on beats 2 and 4. ${HOLD}` },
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
    { say: 'Play four notes. They come back when the loop goes round!', hi: W(1, 2, 3, 4, 5), goal: countNotes(4, (c) => !!(L(c).rec & 1)),
      more: 'A little early or late is fine. SLOOP moves each note onto the nearest step.' },
    { say: 'Press REC again to stop recording.', hi: ['REC'], goal: (c) => !(L(c).rec & 1), skip: (c) => !(L(c).rec & 1), more: 'Now listen. The FM-1 plays your notes by itself.' },
    { say: 'Oops button! Hold EDIT and tap OCT− to undo what you recorded.', hi: ['EDIT', 'OCT−'], goal: (c) => L(c).canRedo && !L(c).canUndo,
      more: `Undo remembers one thing: the last recording or the last change. ${HOLD}` },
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
      more: `This is called mute. Keys 1 to 4 mute tracks 1 to 4. ${HOLD}` },
    { say: 'Press GLO and key 1 again to bring it back.', hi: ['GLO', 'w1'], goal: (c) => !(L(c).mutes & 1) },
    { say: 'Hold GLO and press key 8. Only the drums are left!', hi: ['GLO', 'w8'], goal: (c) => !!(L(c).solos & 8),
      more: 'This is called solo. Keys 5 to 8 solo tracks 1 to 4.' },
    { say: 'Press GLO and key 8 again, and everyone is back.', hi: ['GLO', 'w8'], goal: (c) => !L(c).solos },
    { say: 'Let’s save this loop. Let go of GLO and press PLAY to stop.', hi: ['PLAY'], goal: (c) => !L(c).playing },
    { say: 'Hold SAVE and press key 5. Your loop is now saved as section A.', hi: ['SAVE', 'w5'], goal: (c) => L(c).section === 0 && !!(L(c).stored & 1), manualIf: (c) => c.start.section === 0 && !!(c.start.stored & 1),
      more: 'If something was saved there already, SLOOP asks you to press the key again. That replaces the old section A.' },
    { say: 'Now make a change. Let go of SAVE, go to track 4 and turn PRESETS to another drum kit.', hi: ['ALGORITHM', 'PRESETS'],
      goal: (c) => { if (c.ev?.type === 'sound' && c.ev.track === 3 && L(c).sel === 3 && c.bag.at4) c.bag.kit = true; if (L(c).sel === 3) c.bag.at4 = true; return !!c.bag.kit; } },
    { say: 'Hold SAVE and press key 6. That is section B.', hi: ['SAVE', 'w6'], goal: (c) => L(c).section === 1 && !!(L(c).stored & 2), more: 'If SLOOP asks, press the key again to replace the old section B.' },
    { say: 'Let go of SAVE and press PLAY.', hi: ['PLAY'], goal: (c) => L(c).playing },
    { say: 'Hold SAVE, press key 1 for section A, and let go. It waits for the next bar, so it is always in time.', hi: ['SAVE', 'w1'], goal: (c) => L(c).playing && L(c).section === 0 },
    { say: 'Now hold SAVE again, press key 2 for section B, and let go!', hi: ['SAVE', 'w2'], goal: (c) => L(c).playing && L(c).section === 1,
      more: 'If you keep SAVE held and press both keys, SLOOP plays A and B in turn. That is called a chain. Press one section by itself to stop it.' },
    { say: 'Verse and chorus, just like that. You can play SLOOP!',
      more: 'Keep going: save sections C and D with keys 7 and 8. Hold SAVE and tap several of keys 1 to 4 to make a chain.' },
  ] },

  { id: 'key', no: 10, title: 'Home', sub: 'The notes that fit together', color: 'yellow', writes: true, warn: 'This lesson changes the key settings of your three synth tracks. The notes you have recorded stay.', steps: [
    { say: 'You know more about music than you think. Listen to these two little tunes. Which one sounds finished?', game: { clips: ['home-away', 'home-home'], right: 1,
      yes: 'Yes! It came home. Nobody had to teach you that.', no: 'Most people hear it in the second one. Listen to the very last note of each.' },
      more: 'Both tunes are the same until the last note. The second one ends on a note that feels like home.' },
    STOP,
    { say: 'Let’s find home on the FM-1. Turn ALGORITHM to track 3, the yellow one.', hi: ['ALGORITHM'], goal: track(3), skip: track(3) },
    { ...MAJOR(), say: 'Hold SEL and turn KNOB 2 until the screen says MAJ.' },
    { say: 'Still holding SEL, turn KNOB 3 until it says WHITE.', hi: ['SEL', 'KNOB 3'], goal: (c) => c.s.set[2].keys === 2, skip: (c) => c.s.set[2].keys === 2,
      more: `Now the white keys play only notes that fit together, and the black keys are silent. ${HOLD}` },
    { ...NOCHORD(2), say: 'One more thing: hold SEL and turn KNOB 1 until it says OFF.' },
    { say: 'Let go of SEL and play any white keys you like. Eight notes. Nothing can sound wrong!', hi: ALLW, goal: countNotes(8) },
    { say: 'White key 5 is home. Play it three times and remember it.', hi: ['w5'], goal: countNotes(3, (c) => degree(c, c.ev.note) === 0) },
    { say: 'Now go for a walk: play a few white keys, then come back to key 5.', hi: ALLW, goal: walk(0), more: 'Any keys, any order. Three or more, and then key 5.' },
    { say: 'Walk again, but this time stop on key 4, right next to home.', hi: ALLW, goal: walk(6), more: 'Three keys or more, and then key 4. Leave it hanging there.' },
    { say: 'It wants to go somewhere, doesn’t it? Play key 5.', hi: ['w5'], goal: (c) => noteOn(c) && degree(c, c.ev.note) === 0 },
    { say: 'Now change the mood. Hold SEL and turn KNOB 2 one click right, to MIN.', hi: ['SEL', 'KNOB 2'], goal: (c) => c.s.set[2].scale === 2, more: HOLD },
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
    MAJOR(), POLY,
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
    MAJOR(), POLY, TRIAD,
    { say: 'Now slow this track down. Hold SEQ and turn KNOB 2 until it says 1BAR. Each step lasts a whole bar.', hi: ['SEQ', 'KNOB 2'], goal: (c) => c.s.set[1].div === 7, skip: (c) => c.s.set[1].div === 7,
      more: `A bar is once around your 16-step beat. ${HOLD}` },
    { ...FOUR(1), say: 'Hold SEQ and turn KNOB 4 left until it says 4. Four steps, for four chords.' },
    { say: (c) => `Let go of SEQ and play key ${order(c)[0]}. Then hold SEQ and press key 1. That puts your chord in the first bar.`, hi: (c) => ['SEQ', `w${order(c)[0]}`, 'w1'], bars: 1, want: order, poll: [1], goal: barsOn(1, order, 1),
      more: `SLOOP puts the last chord you played on the step you press. ${HOLD}` },
    { say: (c) => `Let go of SEQ and play key ${order(c)[1]}. Then hold SEQ and press key 2, for the second bar.`, hi: (c) => ['SEQ', `w${order(c)[1]}`, 'w2'], bars: 1, want: order, poll: [1], goal: barsOn(1, order, 2), more: WRONG },
    { say: (c) => `Now the last two on your own: key ${order(c)[2]} on step 3, and key ${order(c)[3]} on step 4.`, hi: ['SEQ'], bars: 1, want: order, poll: [1], goal: barsOn(1, order, 4), more: WRONG },
    { say: 'Let go of SEQ and press PLAY. Listen until it has gone round twice.', hi: ['PLAY'], bars: 1, want: order, goal: (c) => L(c).playing,
      more: 'No drums? Do the lesson “Build a beat” first. Your chords will wait for you.' },
    { say: 'You choose the sound. Turn PRESETS and stop when you like it.', hi: ['PRESETS'], goal: newSound,
      more: 'Nothing happens? Press HOME first. Look for the kinds called keys, organ and pad. If you hear only one note at a time, that sound cannot play chords: turn on to the next one.' },
    { say: 'Too loud, or too quiet? Hold GLO and turn KNOB 2 until the chords sit nicely behind the beat.', hi: ['GLO', 'KNOB 2'], more: `KNOB 2 with GLO is the volume of track 2. Press Next when you are happy. ${HOLD}` },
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
    MAJOR(), NOCHORD(0),
    { say: 'Hold SEL and turn KNOB 3 until it says WHITE.', hi: ['SEL', 'KNOB 3'], goal: (c) => c.s.set[0].keys === 2, skip: (c) => c.s.set[0].keys === 2, more: `The white keys of the bass now match the white keys of your chords. ${HOLD}` },
    { say: 'Hold SEQ and turn KNOB 2 until it says 1BAR, as you did for the chords.', hi: ['SEQ', 'KNOB 2'], goal: (c) => c.s.set[0].div === 7, skip: (c) => c.s.set[0].div === 7, more: HOLD },
    { ...FOUR(0), say: 'Hold SEQ and turn KNOB 4 left until it says 4.' },
    { say: (c) => `Here is the secret: the bass plays the same keys as the chords. Yours are ${list(follow(c))}. Let go of SEQ, play key ${follow(c)[0]}, then hold SEQ and press key 1.`, hi: (c) => ['SEQ', `w${follow(c)[0]}`, 'w1'],
      bars: 0, want: follow, poll: [0, 1], goal: barsOn(0, follow, 1), more: `The bass plays only the main note of each chord. ${HOLD}` },
    { say: (c) => `Now the other three: key ${follow(c)[1]} on step 2, key ${follow(c)[2]} on step 3 and key ${follow(c)[3]} on step 4.`, hi: ['SEQ'], bars: 0, want: follow, poll: [0, 1], goal: barsOn(0, follow, 4), more: WRONG },
    { say: 'Let go of SEQ and press PLAY. Hear how they lean on each other?', hi: ['PLAY'], bars: 0, want: follow, goal: (c) => L(c).playing, more: 'Small speakers? Use headphones. Or move the bass up: press OCT+, hold SEQ and press keys 1 to 4 to clear them, and put the four notes in again.' },
    { say: 'Now make it move. Hold SEQ and key 1 together, and turn KNOB 3 right until it says x4.', hi: ['SEQ', 'w1', 'KNOB 3'], bars: 0, want: follow, poll: [0], goal: (c) => [Math.min(c.s.repeats[0][0], 4), 4],
      more: 'The first bass note now plays four times, once on each beat. On the virtual FM-1, press the lock under SEQ, Shift-click key 1, and then turn KNOB 3.' },
    { say: 'You choose: which bars should move, and which should stay long and calm? Try it on steps 2, 3 and 4.', hi: ['SEQ', ...W(2, 3, 4), 'KNOB 3'], bars: 0, want: follow, poll: [0], more: 'Moving everywhere can be tiring. One calm bar makes the others feel stronger. Press Next when you like it.' },
    { say: 'Hold GLO. KNOB 1 is the bass, KNOB 2 the chords, KNOB 4 the drums. Find a balance you like.', hi: ['GLO', 'KNOB 1', 'KNOB 2', 'KNOB 4'], more: `Turn one all the way down and slowly bring it back. Stop when you just notice it. ${HOLD}` },
    SAVED,
    { say: 'Beat, chords and bass that belong together. That is the ground every song stands on, and you built it!', more: 'The main note of a chord is called its root. When you are not sure what the bass should do, play the root.' },
  ] },
];
