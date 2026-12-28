// SPDX-License-Identifier: GPL-3.0-only
import { LESSONS, CHALLENGES, barRight } from './lessons.js';
import { Panel } from './panel.js';
import { Session } from './session.js';
import { VirtualFm1 } from './virtual.js';

const $ = (id) => document.getElementById(id);
const TRACK = ['#2f80ff', '#19c274', '#f5bd16', '#ff6b1a'];
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('learn-sloop.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('learn-sloop.' + k, JSON.stringify(v)); return true; } catch { return false; } },          // (a private window, or no room left)
};
const bin = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} is missing`); return r.arrayBuffer(); };
const files = window.LEARN_SLOOP_FILES || { worklet: 'vendor/worklet.js', wasm: () => bin('vendor/fm1_web.wasm'), firmware: () => bin('firmware/sloop-2.8.5.fwsc'), clip: (n) => `clips/${n}.mp3` };
const b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

let stars = store.get('stars', {}), speak = store.get('speak', false);
let lesson = null, idx = 0, step = null, bag = {}, start = null, done = false, memo = {}, passed = new Set(), after = [];
let session = null, real = null, powering = null, backedUp = false, lastStepRead = 0, reading = false, pattern = null, changedAt = 0, shownAt = 0, slot = 'song', moving = false;          // slot: the song on the virtual FM-1 (the lessons share one, each challenge has its own)

/* ---------------------------------------------------------------- the virtual FM-1 */
const panel = new Panel($('device'), {
  key: (id, d) => vm.key(id, d), turn: (e, c) => vm.turn(e, c), pot: (v) => vm.pot(v),
  refused: () => (real ? toast('Do this one on your real FM-1. The picture shows you where.') : power()),
}, () => !!real || !vm.ready);
const vm = new VirtualFm1(files, {
  onMidi: (b) => { if (!real) session?.receive(b); },            // (each note is on its way within milliseconds of its key)
  onFrame: (m) => { if (real) return; if (m.lcd) panel.screen(m.lcd); panel.leds(m.leds); },
  onError: (e) => { console.error(e); vm.ready = false; toast(`The virtual FM-1 had a problem: ${e.message}. Press “Turn on” to restart it.`); powerUi(); },
  onSave: (sectors) => { if (moving) return; const ok = store.set(slot, { firmware: '2.8.5', sectors: b64(sectors) }); changedAt = 0; saveUi(ok); if (!ok) toast('This browser has no room to save your song.'); },
});
panel.slot.append($('power'));
function powerUi(text) {
  $('power').hidden = !!real || vm.ready;
  $('power').disabled = !!text; $('power').textContent = text || 'Turn on the FM-1';
}
async function power(quiet) {
  if (real || vm.ready) return;
  if (powering) return powering;
  powering = (async () => {
    powerUi('Starting…');
    try {
      const kept = store.get(slot, null), saved = kept?.firmware === '2.8.5' ? unb64(kept.sectors) : null, volume = store.get('volume', 0.6);
      try { await vm.start({ volume, saved }); }
      catch (e) { if (!saved) throw e; console.error(e); store.set(slot, null); await vm.start({ volume }); toast('Your saved song could not be read, so the virtual FM-1 starts empty.'); }
      changedAt = 0; saveUi(!!saved);
      session?.close(); session = new Session((b) => vm.send(b), onEvent); await session.open();
      powering = null; powerUi(); if (quiet !== true) restartStep();
    } catch (e) { console.error(e); vm.ready = false; powering = null; powerUi(); toast(`The virtual FM-1 did not start: ${e.message}`); }
  })();
  return powering;
}

function saveUi(kept) {                            // SLOOP saves by itself, but only while it is stopped
  $('saved').textContent = changedAt ? (session?.live?.playing ? 'Not saved yet: press PLAY to stop, and SLOOP saves your song.' : 'SLOOP is about to save your song…') : kept ? 'Your song is saved in this browser.' : '';
  $('forget').hidden = !store.get(slot, null);
}
// another song on the virtual FM-1: the one that is there is saved first (SLOOP does that by itself, once it is stopped)
const songOf = (l) => (l?.challenge ? `song.${l.id}` : 'song');
let wanted = null, queue = Promise.resolve();       // (one at a time, and only the last one asked for)
function use(l) { wanted = l; return queue = queue.catch(() => {}).then(() => (wanted === l ? change(l) : null)); }
async function change(l) {
  const to = songOf(l); if (to === slot || real) return;
  if (powering) await powering;
  if (vm.ready && changedAt) {
    moment('Putting your other song away safely. This can take half a minute…'); toast('Putting your other song away safely…');
    if (session?.live?.playing) { vm.key(12, true); await new Promise((r) => setTimeout(r, 80)); vm.key(12, false); }
    for (let i = 0; i < 180 && changedAt; i++) await new Promise((r) => setTimeout(r, 250));
    if (changedAt) toast('The last change to your other song could not be saved.');
  }
  if (l?.own === 'copy' && !store.get(to, null)) store.set(to, store.get('song', null));
  slot = to; if (!vm.ready) return saveUi(!!store.get(slot, null));
  moving = true; panel.releaseAll(); session?.close(); session = null; vm.ready = false;
  try { await power(true); } finally { moving = false; }
}
async function forget() {
  if (!confirm('Erase the song on the virtual FM-1 and start with an empty one? Your stars stay.')) return;
  store.set(slot, null); session?.close(); session = null; vm.ready = false; panel.releaseAll(); await power(true); toast('The virtual FM-1 is empty again.'); restartStep();
}

/* ---------------------------------------------------------------- the real FM-1 */
// the port names an FM-1 can have (the same list as SLOOP's own editor)
const PORT = /fm-1|felucca|sloop|clipper|ota|composite|sinco|usb-midi/i;
let access = null;
function ports() {
  const ok = (p) => p.state !== 'disconnected' && PORT.test(p.name || ''), rank = (n) => (/felucca|sloop/i.test(n) ? 0 : /fm-1/i.test(n) ? 1 : 2);
  const outs = [...access.outputs.values()].filter(ok);
  return [...access.inputs.values()].filter(ok).map((input) => ({ input, output: outs.find((o) => o.name === input.name) || (outs.length === 1 ? outs[0] : null) }))
    .filter((p) => p.output).sort((a, b) => rank(a.input.name) - rank(b.input.name));
}
const say = (html, kind = '') => { $('connStatus').className = `status ${kind}`; $('connStatus').textContent = html; };
async function connect() {
  if (real) return;
  if (!navigator.requestMIDIAccess) return say('This browser cannot talk to USB instruments. Please open this page in Chrome or Edge on a computer.', 'bad');
  $('connGo').disabled = true; say('Looking for your FM-1…');
  try {
    try { access ||= await navigator.requestMIDIAccess({ sysex: true }); }
    catch { return say('The browser was not allowed to use MIDI devices. Click the icon at the left of the address bar, allow MIDI, and try again.', 'bad'); }
    const list = ports();
    if (!list.length) return say('No FM-1 found. Check that it is switched on and that the cable is a USB data cable (some only charge), then try again.', 'bad');
    let old = null;
    for (const { input, output } of list) {
      const s = new Session((b) => output.send(b), (e) => { if (real?.session === s) onEvent(e); });
      input.onmidimessage = (e) => s.receive(e.data);
      try { await s.open(); }
      catch (e) { s.close(); input.onmidimessage = null; if (e.code === 'old') old = e.version; continue; }
      panel.releaseAll(); await vm.sleep(); session?.close();
      real = { session: s, input, output }; session = s; access.onstatechange = () => { if (real && input.state === 'disconnected') { session.close(); lost(); } };
      panel.leds(null); drawReal(); connUi(); powerUi(); restartStep();
      return;
    }
    say(old ? `Your FM-1 runs ${old}. These lessons need SLOOP 2.8. You can update it with SLOOP’s own installer.`
      : 'Something is connected, but it did not answer as SLOOP. Close the SLOOP editor and other music apps (only one can use the FM-1 at a time), then try again.', 'bad');
  } catch (e) { console.error(e); say(`That did not work: ${e.message}`, 'bad'); }
  finally { $('connGo').disabled = false; }
}
async function disconnect() {
  if (!real) return;
  real.session.close(); real.input.onmidimessage = null; real = null; session = null; backedUp = false;
  panel.cx.fillStyle = '#000'; panel.cx.fillRect(0, 0, 240, 240);
  connUi(); powerUi();
  if (vm.ready) { await vm.wake(); session = new Session((b) => vm.send(b), onEvent); await session.open().catch(() => {}); restartStep(); }
}
function lost() { toast('Your FM-1 was unplugged. You are back on the virtual one.'); disconnect(); }
function connUi() {
  $('connect').classList.toggle('on', !!real); $('connect').querySelector('span').textContent = real ? 'FM-1 connected' : 'Connect my FM-1';
  $('connOff').hidden = !!real; $('connOn').hidden = !real;
  $('device').classList.toggle('map', !!real); $('mapnote').hidden = !real;
  if (real) {
    const v = real.session.info.version.replace(/^FELUCCA /, '');
    say(`Connected: ${v}.` + (/2\.8/.test(v) ? '' : ' These lessons were written for SLOOP 2.8.5, so some screens may look different.'), 'good');
  } else say('');
}
async function doBackup() {
  const buttons = document.querySelectorAll('.backup'); buttons.forEach((b) => { b.disabled = true; });
  const bars = document.querySelectorAll('.bar'), msg = (t) => document.querySelectorAll('.bkmsg').forEach((m) => { m.textContent = t; });
  try {
    if (session.live?.playing) throw new Error('press PLAY on the FM-1 to stop it first');
    msg('Reading your FM-1. This can take a minute or two…'); bars.forEach((b) => { b.hidden = false; b.value = 0; });
    const f = await session.backup((p) => bars.forEach((b) => { b.value = p; }));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(f)], { type: 'application/json' }));
    a.download = `SLOOP-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    backedUp = true; msg(`Saved as ${a.download} in your downloads.`); return true;
  } catch (e) { console.error(e); msg(`No backup was made: ${e.message}.`); return false; }
  finally { buttons.forEach((b) => { b.disabled = false; }); bars.forEach((b) => { b.hidden = true; }); }
}
// with a real FM-1 its own screen is on the desk: this one shows what the page hears from it
function drawReal() {
  if (!real || !session.live) return;
  const c = panel.cx, l = session.live;
  c.fillStyle = '#05070a'; c.fillRect(0, 0, 240, 240); c.textBaseline = 'middle'; c.textAlign = 'left';
  c.fillStyle = '#fff'; c.font = '700 30px ui-monospace, Menlo, Consolas, monospace'; c.fillText(l.bpm, 8, 22);
  c.font = '600 11px ui-monospace, Menlo, Consolas, monospace'; c.fillStyle = '#8b97a6'; c.fillText('BPM', 66, 28);
  c.textAlign = 'right'; c.fillStyle = l.rec ? '#ff4242' : l.playing ? '#fff' : '#8b97a6';
  c.fillText(l.rec ? '● RECORDING' : l.armed ? '● READY' : l.playing ? '▶ PLAYING' : '■ STOPPED', 232, 15);
  c.fillStyle = '#8b97a6'; c.fillText(l.section >= 0 ? `SECTION ${'ABCD'[l.section]}` : 'YOUR FM-1', 232, 31);
  l.tracks.forEach((t, i) => {
    const y = 46 + i * 48, off = l.mutes >> i & 1 || (l.solos && !(l.solos >> i & 1));
    c.globalAlpha = off ? 0.35 : 1; c.fillStyle = TRACK[i]; if (l.sel === i) c.fillRect(0, y, 240, 44); else c.fillRect(0, y, 5, 44);
    c.textAlign = 'left'; c.fillStyle = l.sel === i ? '#0b0f14' : '#e8edf3'; c.font = '700 14px ui-monospace, Menlo, Consolas, monospace';
    c.fillText(`${i + 1} ${session.tracks[i]?.name || ''}`.slice(0, 20) + (off ? '  (off)' : ''), 12, y + 15);
    const n = Math.min(t.len, 64), w = 216 / n;
    for (let k = 0; k < n; k++) {
      const has = i === 3 ? session.drums[k] : session.synth[i][k]?.length;
      c.globalAlpha = (off ? 0.35 : 1) * (l.playing && t.step === k ? 1 : has ? 0.85 : 0.22);
      c.fillStyle = l.sel === i ? '#0b0f14' : l.playing && t.step === k ? '#fff' : TRACK[i]; c.fillRect(12 + k * w, y + 28, Math.max(1, w - 2), 9);
    }
    c.globalAlpha = 1;
  });
}

/* ---------------------------------------------------------------- the lesson engine */
function onEvent(ev) {
  if (ev.type === 'lost') { if (real) lost(); else { session = null; vm.ready = false; powerUi(); } return; }
  if (real) drawReal();
  if (ev.type === 'live' || ev.type === 'steps') { drawGrid(); drawBars(); }
  if (!real) { if (ev.type === 'param' || ev.type === 'sound' || ev.pushed) changedAt ||= Date.now(); if (ev.type === 'live' && changedAt) saveUi(); }
  if (ev.type === 'live') panel.drums(!real && ev.live.sel === 3);
  if (ev.type === 'note' && !real && ev.on) ev.key = panel.lastKey;
  if (done && ev.type === 'note') after.push(ev);
  check(ev);
}
function polled() { return Array.isArray(step.poll) ? step.poll : step.lane === undefined ? [0, 1, 2, 3] : [3]; }          // the tracks a step looks at
function ctx(ev) { return { ev, s: session, bag, start, memo, real: !!real, fresh: !!step.poll && polled().every((t) => session.readAt[t] >= shownAt) }; }
function check(ev) {
  if (!step || done || !session?.live) return;
  start ||= session.live;
  const now = performance.now();                  // steps that look at the pattern: read it again now and then too
  if (step.poll && !reading && now - lastStepRead > 1000) {
    reading = true; session.readSteps(polled()).catch(() => {}).finally(() => { reading = false; lastStepRead = performance.now(); });
  }
  if (!step.goal || step.manual) return;
  let r = step.goal(ctx(ev));
  if (Array.isArray(r)) { progress(r); r = r[0] >= r[1]; }
  if (r && (!step.poll || polled().every((t) => session.readAt[t] >= shownAt))) return complete();          // (never on what was read before this step)
  const t = step.tell?.(ctx(ev)); if (t) $('tell').textContent = t;
}
function progress([n, of]) {
  if (of < 2 || step.tasks) return;
  const p = $('pips'); if (p.childElementCount !== of) p.replaceChildren(...Array.from({ length: of }, () => document.createElement('i')));
  [...p.children].forEach((e, i) => e.classList.toggle('on', i < n)); p.setAttribute('aria-label', `${n} of ${of}`);
}
const CHEERS = ['Yes!', 'Got it!', 'Nice one!', 'That’s it!', 'Lovely!', 'Exactly!'];
function complete() {                              // (the learner turns the page: there may be more to read, or to play)
  done = true; after = []; passed.add(idx); panel.hint(); $('tell').textContent = ''; $('cheer').textContent = CHEERS[idx % CHEERS.length]; $('coach').classList.add('done'); nextUi();
}
function nextUi() {
  const ready = done || passed.has(idx) || (!step.game && !step.choices && (!step.goal || step.manual));
  $('next').textContent = !ready ? 'Skip' : idx === lesson.steps.length - 1 ? 'Finish' : 'Next'; $('next').classList.toggle('quiet', !ready);
}
// how to hold a button with one mouse pointer
const HELD = ['FX', 'SEL', 'EDIT', 'GLO', 'SAVE', 'ARP', 'SEQ'];
function howTo(at = step) {
  const b = real || at.noHow ? null : at.hi?.find((n) => HELD.includes(n) || (/^OCT/.test(n) && at.hi.includes('w3')));
  $('how').hidden = !b; if (b) $('how').textContent = `With a mouse: click the little lock under ${b} to keep it held.` + (step.grip ? ` Shift-click ${step.grip} to hold that too, and click it again to let go.` : '');
}
async function open(l, at) {
  const place = l.challenge ? store.get(`place.${l.id}`, null) : null; at ??= place?.idx || 0;          // (a challenge can take days: go on where you were)
  if (real && l.writes && !backedUp) { gate(l, at); return; }
  if (lesson !== l) { memo = place?.memo || {}; passed = new Set(); }
  lesson = l; idx = at; $('home').hidden = true; $('stage').hidden = false; $('coach').hidden = false; $('stage').classList.remove('free');
  document.body.dataset.track = l.color; $('ltitle').textContent = l.challenge ? `Challenge ${l.challenge}: ${l.title}` : l.title; scrollTo(0, 0);
  step = null; panel.hint(); moment();
  if (!real) { await use(l); moment(); await power(true); }
  if (lesson !== l) return;
  // what is in the loop decides which steps are needed: read it while the first step is on the page
  if (session?.live && l.writes) { const r = pattern = session.readSteps().catch(() => {}).finally(() => { if (pattern === r) pattern = null; }); if (at > 0) await r; }
  if (lesson === l) show();
}
function moment(text = 'One moment…') {                                // busy: nothing of an old step stays on the page
  $('coach').classList.remove('done'); $('say').textContent = text; $('cheer').textContent = $('tell').textContent = ''; $('how').hidden = true; $('pips').replaceChildren(); $('dots').replaceChildren();
  $('grid').hidden = $('bars').hidden = $('game').hidden = $('tasks').hidden = $('choices').hidden = $('more').hidden = $('manual').hidden = true; $('prev').disabled = $('next').disabled = true;
}
function show(back) {
  const early = after; after = []; done = false; shownAt = performance.now(); lastStepRead = 0; bag = {}; start = session?.live || null; step = { ...lesson.steps[idx] };
  if (!back && session?.live && step.skip?.(ctx(null)) && idx < lesson.steps.length - 1) { passed.add(idx); idx++; return show(); }
  if (lesson.challenge) store.set(`place.${lesson.id}`, { idx, memo });
  for (const k of ['say', 'hi', 'want', 'tasks']) if (typeof step[k] === 'function') step[k] = session?.live ? step[k](ctx(null)) : k === 'say' ? 'Turn on the FM-1 to go on.' : [];
  if (step.tasks) step.goal = tasksGoal();
  stopClip(); step.manual = !!step.manualIf && !!start && step.manualIf(ctx(null));
  panel.releaseLatches();
  $('coach').classList.remove('done'); $('cheer').textContent = $('tell').textContent = ''; $('pips').replaceChildren(); howTo();
  $('say').textContent = step.say; $('more').open = false; $('more').hidden = !step.more; $('moretext').textContent = step.more || '';
  $('manual').hidden = !step.manual;
  $('dots').replaceChildren(...lesson.steps.map((_, i) => { const d = document.createElement('i'); d.className = i < idx ? 'past' : i === idx ? 'now' : ''; return d; }));
  $('dots').setAttribute('aria-label', `Step ${idx + 1} of ${lesson.steps.length}`);
  $('prev').disabled = idx === 0; $('next').disabled = false; nextUi();
  panel.hint(step.hi); drawGrid(); drawBars(); drawGame(); drawTasks(); drawChoices(); if (speak) talk();
  if (step.carry && !back) early.forEach(check);
}
function restartStep() { if (lesson && !$('stage').hidden) { if (real && lesson.writes && !backedUp) return gate(lesson, idx); open(lesson, idx); } }
async function next() {
  if (!lesson || !step) return;
  if (idx < lesson.steps.length - 1) {
    if (pattern && lesson.steps[idx + 1].skip) { const s = step; $('next').disabled = true; $('next').textContent = 'One moment…'; await pattern; if (step !== s) return; }
    idx++; return show();
  }
  stars[lesson.id] = true; store.set('stars', stars); panel.hint(); panel.releaseLatches(); step = null;
  const n = PATH[PATH.indexOf(lesson) + 1]; if (lesson.challenge) store.set(`place.${lesson.id}`, null);
  $('partyTitle').textContent = lesson.challenge ? 'Challenge complete!' : 'Lesson complete!'; $('partyNext').textContent = n?.challenge ? 'Take the challenge' : 'Next lesson';
  $('partyText').textContent = n?.challenge ? `Now without step-by-step help: “${n.title}”. Or go on with the lessons, and come back to it later.` : n ? `Next up: lesson ${n.no}, ${n.title}.` : 'You have done everything here. Two songs, and both of them are yours. What will the third one be?';
  $('partyNext').hidden = !n; $('partyNext').onclick = () => { $('party').close(); open(n); };
  $('party').showModal();
}
function home() {
  stopClip(); lesson = null; step = null; panel.hint(); panel.releaseLatches(); speechSynthesis?.cancel();
  delete document.body.dataset.track; $('stage').hidden = true; $('home').hidden = false; cards();
}
async function freePlay() {
  stopClip(); lesson = null; step = null; panel.hint(); $('home').hidden = true; $('stage').hidden = false; $('coach').hidden = true; $('stage').classList.add('free');
  delete document.body.dataset.track; drawGrid(); if (!real) { await use(null); power(); }
}
function gate(l, at) {
  const d = $('gate'); $('gateText').textContent = l.warn || (l.sections ? 'This lesson changes the loop you are working on, and it replaces saved sections A and B.' : null) || 'This lesson changes the loop you are working on.';
  $('gateGo').onclick = () => { backedUp = true; d.close(); open(l, at); };
  $('gateBack').onclick = async () => { if (await doBackup()) { d.close(); toast('Your backup is saved. Off we go!'); open(l, at); } };
  document.querySelectorAll('.bkmsg').forEach((m) => { m.textContent = ''; }); if (!d.open) d.showModal();
}

/* ---------------------------------------------------------------- what is on the page */
const ROWS = [[0, 'Kick'], [2, 'Snare'], [4, 'Hat']];
function drawGrid() {
  const g = $('grid'), on = !!step?.grid; g.hidden = !on; if (!on) return;
  if (!g.childElementCount) for (const [, name] of ROWS) {
    const r = document.createElement('div'); r.className = 'row'; const n = document.createElement('span'); n.textContent = name; r.append(n);
    for (let i = 0; i < 16; i++) { const c = document.createElement('i'); c.textContent = i + 1; r.append(c); } g.append(r);
  }
  const l = session?.live;
  ROWS.forEach(([lane], r) => [...g.children[r].children].slice(1).forEach((c, i) => {
    c.classList.toggle('on', !!(session && session.drums[i] >> lane & 1)); c.classList.toggle('want', step.lane === lane && !!step.want?.includes(i + 1));
    const hit = session?.hits[i]; c.classList.toggle('soft', !!hit && [1, 2].includes(hit.level[lane])); c.classList.toggle('only', !!session && session.cond[i] === 1); c.classList.toggle('late', !!session && session.nudge[i] > 2);
    c.classList.toggle('play', !!(l?.playing && l.tracks[3].step === i));
  }));
}
// the four one-bar steps of a synth track, and the key that belongs in each
function drawBars() {
  const g = $('bars'), on = step?.bars !== undefined && !!session?.live; g.hidden = !on; if (!on) return;
  if (!g.childElementCount) for (let i = 0; i < 4; i++) { const d = document.createElement('div'), k = document.createElement('b'), n = document.createElement('span'); d.append(n, k); g.append(d); }
  const t = step.bars, l = session.live;
  [...g.children].forEach((d, i) => {
    const has = session.synth[t][i]?.length, right = barRight(ctx(null), t, i, step.want[i]);
    d.children[0].textContent = `Bar ${i + 1}`; d.children[1].textContent = `key ${step.want[i]}` + (session.repeats[t][i] > 1 && has ? ` ×${session.repeats[t][i]}` : '');
    d.classList.toggle('on', right); d.classList.toggle('off', !!has && !right); d.classList.toggle('sounding', l.playing && l.tracks[t].step === i && l.tracks[t].len === 4);
  });
}
/* a listening game: two clips, and one question */
/* a challenge: its list, and a hint for those who ask */
function tasksGoal() {
  const bags = step.tasks.map(() => ({})), got = step.tasks.map(() => false);
  return (c) => {
    step.tasks.forEach((t, i) => {
      if (t.keep && got[i]) return;
      let r = t.goal({ ...c, bag: bags[i] }), count = '';
      if (Array.isArray(r)) { if (r[1] > 1) count = `${r[0]} of ${r[1]}`; r = r[0] >= r[1]; }
      got[i] = !!r && (t.keep || c.fresh);          // (what the loop holds counts once it has been read)
      const li = $('tasks').children[i]; li.classList.toggle('on', got[i]); li.querySelector('.box').setAttribute('aria-label', got[i] ? 'Done' : 'Not yet'); li.querySelector('.count').textContent = got[i] ? '' : count;
    });
    return [got.filter(Boolean).length, got.length];
  };
}
function drawTasks() {
  const u = $('tasks'), list = Array.isArray(step?.tasks) ? step.tasks : null; u.hidden = !list; u.replaceChildren(); if (!list) return;
  u.append(...list.map((t) => {
    const li = document.createElement('li'); li.innerHTML = '<i class="box" role="img" aria-label="Not yet"></i><span><b></b> <em class="count"></em></span><button type="button" aria-expanded="false">Hint</button><p hidden></p>';
    li.querySelector('b').textContent = t.say; li.querySelector('p').textContent = t.hint;
    li.querySelector('button').onclick = (e) => {
      const open = li.querySelector('p').hidden; u.querySelectorAll('li').forEach((o) => { o.querySelector('p').hidden = true; o.querySelector('button').setAttribute('aria-expanded', false); });
      li.querySelector('p').hidden = !open; e.currentTarget.setAttribute('aria-expanded', open); panel.hint(open ? t.hi : []); howTo(open ? t : {});
    };
    return li;
  }));
}
function drawChoices() {
  const g = $('choices'); g.hidden = !step?.choices; g.replaceChildren(); if (!step?.choices) return;
  const s = step, press = () => [...g.children].forEach((b, i) => b.setAttribute('aria-pressed', memo[s.pick] === s.choices[i][0]));
  g.append(...s.choices.map(([id, name]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.onclick = () => { memo[s.pick] = id; passed.add(idx); press(); nextUi(); }; return b; }));
  if (memo[s.pick]) { passed.add(idx); nextUi(); } press();
}
const audio = new Audio(); let playing = -1;
function stopClip() { audio.pause(); playing = -1; vm.volume(+$('volume').value); document.querySelectorAll('#game .play').forEach((b) => b.setAttribute('aria-pressed', false)); }
async function playClip(i) {
  if (playing === i) return stopClip();
  stopClip(); speechSynthesis?.cancel(); playing = i; vm.volume(0);          // (the loop is silent meanwhile)
  document.querySelectorAll('#game .play')[i].setAttribute('aria-pressed', true); $('game').dataset.heard = ($('game').dataset.heard || '') + i;
  audio.src = files.clip(step.game.clips[i]); audio.volume = Math.min(1, +$('volume').value + 0.2);
  try { await audio.play(); } catch (e) { if (playing === i) { stopClip(); toast(`This sound could not be played: ${e.message}`); } }
}
audio.onended = stopClip;
function drawGame() {
  const g = $('game'); g.hidden = !step?.game; g.dataset.heard = ''; $('verdict').textContent = '';
  document.querySelectorAll('.choose').forEach((b) => { b.setAttribute('aria-pressed', false); });
}
function choose(i) {
  const g = step?.game; if (!g) return;
  if (!/0/.test($('game').dataset.heard) || !/1/.test($('game').dataset.heard)) { $('verdict').textContent = 'Listen to both first.'; return; }
  document.querySelectorAll('.choose').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  if (g.pick) memo[g.pick] = i;
  $('verdict').textContent = g.right === undefined || i === g.right ? g.yes : g.no;
  passed.add(idx); nextUi();
}
const PARTS = [['Your first loop', 1, 5], ['Make it feel good', 6, 9], ['Chords and tunes', 10, 16], ['Choose and shape sounds', 17, 19], ['From a loop to a song', 20, 24]];
const PATH = PARTS.flatMap(([, from, to]) => [...LESSONS.filter((l) => l.no >= from && l.no <= to), ...CHALLENGES.filter((x) => x.after === to)]);          // everything, in order
function cards() {
  const next = LESSONS.find((l) => !stars[l.id]) || LESSONS[0];
  $('cards').replaceChildren(...PARTS.flatMap(([name, from, to]) => {
    const h = document.createElement('h2'), of = LESSONS.filter((l) => l.no >= from && l.no <= to), last = of.at(-1)?.no; h.textContent = name;
    const row = document.createElement('div'); row.className = 'row5'; row.append(...of.map(card));
    if (last !== to) { const p = document.createElement('p'); p.className = 'soon'; p.textContent = `Lessons ${last ? last + 1 : from} to ${to} are on the way.` + (last ? '' : ' You can go straight on to lesson 10.'); if (last) row.append(p); else return [h, p]; }
    row.append(...CHALLENGES.filter((x) => x.after === to).map(dare));
    return [h, row];
  }));
  function dare(l) {
    const b = document.createElement('button'), begun = store.get(`place.${l.id}`, null)?.idx > 0; b.className = `card dare ${l.color}`; b.type = 'button';
    b.innerHTML = '<span class="n"></span><span><span class="t"></span><span class="s"></span></span><span class="star" aria-hidden="true">★</span>';
    b.querySelector('.n').textContent = `Challenge ${l.challenge}`; b.querySelector('.t').textContent = l.title; b.querySelector('.s').textContent = begun ? 'You have started this one. Go on where you were.' : l.sub;
    if (stars[l.id]) { b.classList.add('got'); b.setAttribute('aria-label', `Challenge ${l.challenge}: ${l.title}, finished`); }
    b.onclick = () => open(l); return b;
  }
  function card(l) {
    const i = l.no - 1, b = document.createElement('button'); b.className = `card ${l.color}`; b.type = 'button';
    b.innerHTML = '<span class="n"></span><span class="t"></span><span class="s"></span><span class="star" aria-hidden="true">★</span>';
    b.querySelector('.n').textContent = i + 1; b.querySelector('.t').textContent = l.title; b.querySelector('.s').textContent = l.sub;
    if (stars[l.id]) { b.classList.add('got'); b.setAttribute('aria-label', `Lesson ${i + 1}: ${l.title}, finished`); }
    b.onclick = () => open(l); return b;
  }
  const n = LESSONS.filter((l) => stars[l.id]).length; $('go').textContent = n && n < LESSONS.length ? `Carry on: ${next.title}` : n ? 'Play it again' : 'Start lesson 1'; $('go').onclick = () => open(next);
}
function talk() { if (!('speechSynthesis' in window) || !step) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance([step.say, ...(step.tasks || []).map((t) => t.say)].join(' ').replace(/OCT([+−])/g, (_, s) => (s === '+' ? 'octave plus' : 'octave minus'))); u.lang = 'en'; u.rate = 0.95; speechSynthesis.speak(u); }
let toastT; function toast(t) { $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('show'), 5000); }

$('logo').onclick = $('navLessons').onclick = home; $('navFree').onclick = freePlay; $('power').onclick = () => power();
$('prev').onclick = () => { if (idx > 0) { idx--; show(true); } };
$('next').onclick = next;
addEventListener('keydown', (e) => {               // Enter turns the page, once there is nothing left to do on it
  if (e.key !== 'Enter' || e.repeat || !step || $('next').disabled || $('next').classList.contains('quiet') || $('coach').hidden || document.querySelector('dialog[open]') || e.target.closest?.('button, a, summary, input, [role=slider]')) return;
  e.preventDefault(); next();
}); $('talk').onclick = talk;
$('speak').onclick = () => { speak = !speak; store.set('speak', speak); $('speak').setAttribute('aria-pressed', speak); speak ? talk() : speechSynthesis?.cancel(); };
$('speak').setAttribute('aria-pressed', speak);
$('volume').value = store.get('volume', 0.6); $('volume').oninput = (e) => { vm.volume(+e.target.value); store.set('volume', +e.target.value); };
$('connect').onclick = () => { connUi(); $('conn').showModal(); }; $('connGo').onclick = connect; $('connBye').onclick = () => { disconnect(); $('conn').close(); }; $('connBackup').onclick = doBackup;
$('partyHome').onclick = () => { $('party').close(); home(); }; $('party').addEventListener('cancel', () => home());
document.querySelectorAll('dialog .x').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) panel.releaseAll(); });
document.querySelectorAll('#game .play').forEach((b, i) => { b.onclick = () => playClip(i); }); document.querySelectorAll('.choose').forEach((b, i) => { b.onclick = () => choose(i); }); $('forget').onclick = forget;
cards(); connUi(); powerUi(); saveUi(!!store.get(slot, null));
