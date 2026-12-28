// SPDX-License-Identifier: GPL-3.0-only
// The lessons. A step: say (short, read aloud), more (extra detail), hi (controls to light up),
//   goal(c) -> true, or [done, of] for a progress count; no goal: the learner presses Next.
//   skip(c): true when it is already so (the step is passed over).  steps: 'kick' .. shows that row of the beat grid.
// c: { memo (kept for the whole lesson), ev (the event, or null), s (session: live, drums, synth, tracks), bag (this step's own), start (live at its start) }
import { LANES, LANE_NOTE } from './session.js';

const L = (c) => c.s.live;
const noteOn = (c) => c.ev?.type === 'note' && c.ev.on;
const track = (n) => (c) => L(c).sel === n - 1;
const countNotes = (n, f = () => true) => (c) => { if (noteOn(c) && f(c)) c.bag.n = (c.bag.n || 0) + 1; return [Math.min(c.bag.n || 0, n), n]; };
const newSound = (c) => {
  if (c.ev?.type === 'sound' && c.ev.track === L(c).sel) c.bag.sound = true;
  return !!c.bag.sound;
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

export const LESSONS = [
  { id: 'hello', title: 'Hello, SLOOP!', sub: 'Keys, octaves and sounds', color: 'blue', steps: [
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

  { id: 'tracks', title: 'Meet the band', sub: 'Four tracks and a drum kit', color: 'green', steps: [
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

  { id: 'beat', title: 'Build a beat', sub: 'Place drums on 16 steps', color: 'orange', writes: true, steps: [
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

  { id: 'bass', title: 'Record a bass line', sub: 'REC, layer and undo', color: 'blue', writes: true, steps: [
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

  { id: 'mix', title: 'Mix and switch', sub: 'Mute, solo and sections', color: 'yellow', writes: true, sections: true, steps: [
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
];
