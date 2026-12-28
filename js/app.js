// SPDX-License-Identifier: GPL-3.0-only
import { LESSONS } from './lessons.js';
import { Panel } from './panel.js';
import { Session } from './session.js';
import { VirtualFm1 } from './virtual.js';

const $ = (id) => document.getElementById(id);
const TRACK = ['#2f80ff', '#19c274', '#f5bd16', '#ff6b1a'];
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('learn-sloop.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('learn-sloop.' + k, JSON.stringify(v)); } catch { /* private window: nothing kept */ } },
};
const bin = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} is missing`); return r.arrayBuffer(); };
const files = window.LEARN_SLOOP_FILES || { worklet: 'vendor/worklet.js', wasm: () => bin('vendor/fm1_web.wasm'), firmware: () => bin('firmware/sloop-2.8.5.fwsc') };

let stars = store.get('stars', {}), speak = store.get('speak', false);
let lesson = null, idx = 0, step = null, bag = {}, start = null, done = false, advance = 0, memo = {};
let session = null, real = null, powering = null, backedUp = false, lastStepRead = 0, reading = false, pattern = null;

/* ---------------------------------------------------------------- the virtual FM-1 */
const panel = new Panel($('device'), {
  key: (id, d) => vm.key(id, d), turn: (e, c) => vm.turn(e, c), pot: (v) => vm.pot(v),
  refused: () => (real ? toast('Do this one on your real FM-1. The picture shows you where.') : power()),
}, () => !!real || !vm.ready);
const vm = new VirtualFm1(files, {
  onMidi: (b) => { if (!real) session?.receive(b); },
  onFrame: (m) => { if (real) return; if (m.lcd) panel.screen(m.lcd); panel.leds(m.leds); },
  onError: (e) => { console.error(e); vm.ready = false; toast(`The virtual FM-1 had a problem: ${e.message}. Press “Turn on” to restart it.`); powerUi(); },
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
      await vm.start({ volume: store.get('volume', 0.6) });
      session?.close(); session = new Session((b) => vm.send(b), onEvent); await session.open();
      powering = null; powerUi(); if (quiet !== true) restartStep();
    } catch (e) { console.error(e); vm.ready = false; powering = null; powerUi(); toast(`The virtual FM-1 did not start: ${e.message}`); }
  })();
  return powering;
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
  if (ev.type === 'live' || ev.type === 'steps') drawGrid();
  check(ev);
}
function ctx(ev) { return { ev, s: session, bag, start, memo }; }
function check(ev) {
  if (!step || done || !session?.live) return;
  start ||= session.live;
  const now = performance.now();                  // steps that look at the pattern: read it again now and then too
  if (step.poll && !reading && now - lastStepRead > 1000) {
    reading = true; session.readSteps(step.lane === undefined ? undefined : [3]).catch(() => {}).finally(() => { reading = false; lastStepRead = performance.now(); });
  }
  if (!step.goal || step.manual) return;
  let r = step.goal(ctx(ev));
  if (Array.isArray(r)) { progress(r); r = r[0] >= r[1]; }
  if (r) complete();
}
function progress([n, of]) {
  if (of < 2) return;
  const p = $('pips'); if (p.childElementCount !== of) p.replaceChildren(...Array.from({ length: of }, () => document.createElement('i')));
  [...p.children].forEach((e, i) => e.classList.toggle('on', i < n)); p.setAttribute('aria-label', `${n} of ${of}`);
}
const CHEERS = ['Yes!', 'Got it!', 'Nice one!', 'That’s it!', 'Lovely!', 'Exactly!'];
function complete() {
  done = true; panel.hint(); $('cheer').textContent = CHEERS[idx % CHEERS.length]; $('coach').classList.add('done'); $('next').textContent = 'Next';
  clearTimeout(advance); advance = setTimeout(next, 1300);
}
async function open(l, at = 0) {
  if (real && l.writes && !backedUp) { gate(l, at); return; }
  if (lesson !== l) memo = {};
  lesson = l; idx = at; $('home').hidden = true; $('stage').hidden = false; $('coach').hidden = false; $('stage').classList.remove('free');
  document.body.dataset.track = l.color; $('ltitle').textContent = l.title; scrollTo(0, 0);
  clearTimeout(advance); step = null; panel.hint(); moment();
  if (!real) await power(true);
  if (lesson !== l) return;
  // what is in the loop decides which steps are needed: read it while the first step is on the page
  if (session?.live && l.writes) { const r = pattern = session.readSteps().catch(() => {}).finally(() => { if (pattern === r) pattern = null; }); if (at > 0) await r; }
  if (lesson === l) show();
}
function moment() {                                // busy: nothing of an old step stays on the page
  $('coach').classList.remove('done'); $('say').textContent = 'One moment…'; $('cheer').textContent = ''; $('pips').replaceChildren(); $('dots').replaceChildren();
  $('grid').hidden = $('more').hidden = $('manual').hidden = true; $('prev').disabled = $('next').disabled = true;
}
function show(back) {
  clearTimeout(advance); done = false; bag = {}; start = session?.live || null; step = { ...lesson.steps[idx] };
  if (!back && session?.live && step.skip?.(ctx(null)) && idx < lesson.steps.length - 1) { idx++; return show(); }
  step.manual = !!step.manualIf && !!start && step.manualIf(ctx(null));
  panel.releaseLatches();
  $('coach').classList.remove('done'); $('cheer').textContent = ''; $('pips').replaceChildren();
  $('say').textContent = step.say; $('more').open = false; $('more').hidden = !step.more; $('moretext').textContent = step.more || '';
  $('manual').hidden = !step.manual;
  $('dots').replaceChildren(...lesson.steps.map((_, i) => { const d = document.createElement('i'); d.className = i < idx ? 'past' : i === idx ? 'now' : ''; return d; }));
  $('dots').setAttribute('aria-label', `Step ${idx + 1} of ${lesson.steps.length}`);
  $('prev').disabled = idx === 0; $('next').disabled = false; $('next').textContent = !step.goal || step.manual ? (idx === lesson.steps.length - 1 ? 'Finish' : 'Next') : 'Skip';
  $('next').classList.toggle('quiet', !!step.goal && !step.manual);
  panel.hint(step.hi); drawGrid(); if (speak) talk();
}
function restartStep() { if (lesson && !$('stage').hidden) { if (real && lesson.writes && !backedUp) return gate(lesson, idx); open(lesson, idx); } }
async function next() {
  clearTimeout(advance);
  if (!lesson || !step) return;
  if (idx < lesson.steps.length - 1) {
    if (pattern && lesson.steps[idx + 1].skip) { const s = step; $('next').disabled = true; $('next').textContent = 'One moment…'; await pattern; if (step !== s) return; }
    idx++; return show();
  }
  stars[lesson.id] = true; store.set('stars', stars); panel.hint(); panel.releaseLatches(); step = null;
  const n = LESSONS[LESSONS.indexOf(lesson) + 1];
  $('partyText').textContent = n ? `Next up: ${n.title}.` : 'You have finished all five lessons. Your FM-1 is waiting for your own ideas.';
  $('partyNext').hidden = !n; $('partyNext').onclick = () => { $('party').close(); open(n); };
  $('party').showModal();
}
function home() {
  clearTimeout(advance); lesson = null; step = null; panel.hint(); panel.releaseLatches(); speechSynthesis?.cancel();
  delete document.body.dataset.track; $('stage').hidden = true; $('home').hidden = false; cards();
}
function freePlay() {
  clearTimeout(advance); lesson = null; step = null; panel.hint(); $('home').hidden = true; $('stage').hidden = false; $('coach').hidden = true; $('stage').classList.add('free');
  delete document.body.dataset.track; drawGrid(); if (!real) power();
}
function gate(l, at) {
  const d = $('gate'); $('gateText').textContent = l.sections ? 'This lesson changes the loop you are working on, and it replaces saved sections A and B.' : 'This lesson changes the loop you are working on.';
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
    c.classList.toggle('on', !!(session && session.drums[i] >> lane & 1)); c.classList.toggle('want', step.lane === lane && step.want.includes(i + 1));
    c.classList.toggle('play', !!(l?.playing && l.tracks[3].step === i));
  }));
}
function cards() {
  const next = LESSONS.find((l) => !stars[l.id]) || LESSONS[0];
  $('cards').replaceChildren(...LESSONS.map((l, i) => {
    const b = document.createElement('button'); b.className = `card ${l.color}`; b.type = 'button';
    b.innerHTML = '<span class="n"></span><span class="t"></span><span class="s"></span><span class="star" aria-hidden="true">★</span>';
    b.querySelector('.n').textContent = i + 1; b.querySelector('.t').textContent = l.title; b.querySelector('.s').textContent = l.sub;
    if (stars[l.id]) { b.classList.add('got'); b.setAttribute('aria-label', `Lesson ${i + 1}: ${l.title}, finished`); }
    b.onclick = () => open(l); return b;
  }));
  const n = Object.keys(stars).length; $('go').textContent = n && n < 5 ? `Carry on: ${next.title}` : n ? 'Play it again' : 'Start lesson 1'; $('go').onclick = () => open(next);
}
function talk() { if (!('speechSynthesis' in window) || !step) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(step.say.replace(/OCT([+−])/g, (_, s) => (s === '+' ? 'octave plus' : 'octave minus'))); u.lang = 'en'; u.rate = 0.95; speechSynthesis.speak(u); }
let toastT; function toast(t) { $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('show'), 5000); }

$('logo').onclick = $('navLessons').onclick = home; $('navFree').onclick = freePlay; $('power').onclick = () => power();
$('prev').onclick = () => { if (idx > 0) { idx--; show(true); } };
$('next').onclick = next; $('talk').onclick = talk;
$('speak').onclick = () => { speak = !speak; store.set('speak', speak); $('speak').setAttribute('aria-pressed', speak); speak ? talk() : speechSynthesis?.cancel(); };
$('speak').setAttribute('aria-pressed', speak);
$('volume').value = store.get('volume', 0.6); $('volume').oninput = (e) => { vm.volume(+e.target.value); store.set('volume', +e.target.value); };
$('connect').onclick = () => { connUi(); $('conn').showModal(); }; $('connGo').onclick = connect; $('connBye').onclick = () => { disconnect(); $('conn').close(); }; $('connBackup').onclick = doBackup;
$('partyHome').onclick = () => { $('party').close(); home(); }; $('party').addEventListener('cancel', () => home());
document.querySelectorAll('dialog .x').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) panel.releaseAll(); });
cards(); connUi(); powerUi();
