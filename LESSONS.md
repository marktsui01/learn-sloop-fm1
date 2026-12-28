# Lesson plan

Lessons 1 to 5 are on the site. Lessons 6 to 20 are an outline, not built yet. Everything is for SLOOP 2.8.5, and section
numbers (§) point to its [guide](https://github.com/isod89/sloop-fm1/blob/v2.8.5/GUIDE.md).

Every lesson is about ten short steps, uses one or two new controls, and ends with something you can hear.
**Changes your loop** means that the page offers a backup first when a real FM-1 is connected.

## Part 1: First song (built)

| # | Lesson | You learn | Changes your loop |
| --- | --- | --- | --- |
| 1 | Hello, SLOOP! | keys, OCT− / OCT+ as octaves, PRESETS | no |
| 2 | Meet the band | the four tracks, the drums, OCT− / OCT+ as soft and hard hits | no |
| 3 | Build a beat | steps with SEQ, tempo | yes |
| 4 | Record a bass line | REC, layering, undo | yes |
| 5 | Mix and switch | mute, solo, sections A and B | yes, and sections A and B |

## Part 2: Better beats

| # | Lesson | You learn | At the end you have | Guide |
| --- | --- | --- | --- | --- |
| 6 | Give it groove | swing; soft and hard steps (SEQ + step + KNOB 2); nudge (SEQ + step + KNOB 4) | the beat from lesson 3, but it swings | §8, §10 |
| 7 | Rolls and fills | rolls (ARP + key); ratchets (SEQ + step + KNOB 3); fill-only steps (SEQ + step + OCT+); calling a fill (GLO + keys 9 and 10) | a beat with a fill on demand | §9, §10 |
| 8 | Fix it, flip it | erase one sound (EDIT + key); shift; double the length; transpose; clear a track | a two-bar loop with a variation | §9, §13 |
| 9 | Your own tempo | the free take: REC, play, REC on the "1"; count-in; QUANT on and off | a loop that follows your timing | §8 |

## Part 3: Notes and chords

| # | Lesson | You learn | At the end you have | Guide |
| --- | --- | --- | --- | --- |
| 10 | No wrong notes | the song's key (SEL + key); scales; KEYS on WHITE | a tune where every key fits | §11 |
| 11 | One-finger chords | CHORD (SEL + KNOB 1); black keys that change the chord; STRUM and VLEAD | a four-chord loop | §11 |
| 12 | Let it run | the arpeggiator: MODE, RATE, OCT, HOLD | a moving pattern from one held chord | §16 |
| 13 | Draw your notes | the NOTES page: pitch, length, force, slide | an edited bass line | §10 |

## Part 4: Your own sound

| # | Lesson | You learn | At the end you have | Guide |
| --- | --- | --- | --- | --- |
| 14 | Shape a sound | ENV: attack to release; EDIT: the sound's own knobs; the track filter | a pluck turned into a pad | §16, §17 |
| 15 | Make it move | LFO: vibrato, wobble, sync to the tempo; a parameter lock on one step | a wobbling bass | §10, §16 |
| 16 | Space and dirt | drive, chorus, delay and reverb; DUST and DUCK; favourites and saving your sound | your own saved sound | §13, §18 |

## Part 5: Perform and finish

| # | Lesson | You learn | At the end you have | Guide |
| --- | --- | --- | --- | --- |
| 17 | Punch it in | effects held with FX + key; FX + knobs; reverb and echo throws (FX + OCT− / OCT+) | a drop | §9, §18 |
| 18 | Build a song | sections C and D; a quick chain (SAVE + several keys); SONG REC; song mode | an intro, verse, chorus and ending | §14 |
| 19 | Play it live | locked layers (hold a button and tap HOME); mutes, fills, effects and sections together | a two-minute performance | §3, §9, §12 |
| 20 | From nothing to a song | one song from an empty loop, in a style you choose: lo-fi, house or trap | a finished song | all |

Lessons 6 to 9, 11 to 13, 15 and 18 to 20 change your loop. Lessons 18 and 20 also replace saved sections. Lessons 10,
14, 16 and 17 mostly change settings, but still get the backup prompt, because SLOOP saves by itself.

## Later, perhaps

Your own samples and drum kits; the FM-1 with a DAW or a MIDI keyboard; SLOOP's web editor; the visualiser and HOME menu.

## What the page can check by itself

SLOOP reports these over USB, so the steps can tick themselves off (tried on the 2.8.5 firmware): notes and drum hits with
their force, steps, ratchets, levels, nudges, fill conditions, length, swing, tempo, key, scale, chord mode, arpeggiator,
envelope, LFO, sends, the filter, white-key punch-in effects, fills, chains, SONG REC and song mode.

These need a "Next" button instead:

- MASTER, which page is on the screen, and a locked layer: SLOOP does not report them.
- Reverb and echo throws, the visualiser and the HOME menu: not tried yet, and not in the protocol's documentation.

## The OCT buttons, because they do several things

| Where | OCT− / OCT+ |
| --- | --- |
| Tracks 1 to 3 | octave down / up; it stays until you change it (both together: back to 0) |
| Track 4, the drums | soft (ghost) / hard hits, only while held |
| EDIT held | undo / redo |
| SEQ held | the previous / next 16 steps |
| SEQ and a step held | clear the step's nudge, locks and fill condition / change its fill condition |
| FX held | reverb throw / echo throw |
