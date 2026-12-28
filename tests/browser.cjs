// SPDX-License-Identifier: GPL-3.0-only
// Plays the lessons in Chromium with the page's own controls. node tests/browser.cjs [a|b|c|d|e|f|g|h|i|real|real2|real3|real4] [a page.html, or the address of a published site]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), part = process.argv[2] || 'a', file = process.argv[3], shots = process.env.SHOTS;
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const f = path.join(root, path.normalize(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(c ? '  ok  ' : '  FAIL', t); };

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const b = await chromium.launch(/^https:/.test(file) && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}), cx = await b.newContext({ viewport: { width: 1360, height: 860 }, acceptDownloads: true }), p = await cx.newPage();
  p.on('pageerror', (e) => { bad++; console.log('  PAGE ERROR', e.message); }); p.on('console', (m) => m.type() === 'error' && console.log('  console:', m.text()));
  let sim = null;
  if (part.startsWith('real')) {               // a "real" FM-1: the firmware in Node, behind a stand-in for Web MIDI
    const { Sim } = await import('./sim.mjs'); sim = new Sim();
    await p.exposeFunction('toFm1', (d) => { setTimeout(() => sim.send(d), 25); });     // (a slow cable: reading the loop takes seconds)
    sim.onmidi = (d) => { const a = [...d]; p.evaluate((x) => window.__in.onmidimessage?.({ data: Uint8Array.from(x) }), a).catch(() => {}); };
    await p.addInitScript(() => {
      window.__in = { id: 'i', name: 'Felucca', state: 'connected', onmidimessage: null };
      navigator.requestMIDIAccess = async (o) => { window.__sysex = o?.sysex; return window.__acc = { inputs: new Map([['i', window.__in]]), outputs: new Map([['o', { id: 'o', name: 'Felucca', state: 'connected', send: (d) => { window.toFm1([...d]); } }]]) }; };
    });
    const t = Date.now(), m = sim.ms; sim.clock = setInterval(() => { const due = m + Date.now() - t - sim.ms; if (due > 0) sim.run(Math.min(due, 60)); }, 10);
  }
  await p.goto(/^https?:/.test(file) ? file : file ? 'file://' + path.resolve(file) : `http://127.0.0.1:${srv.address().port}/`);
  const wait = (ms) => p.waitForTimeout(ms), say = () => p.textContent('#say');
  const el = (n) => /^w\d+$/.test(n) ? p.locator('.key.white').nth(+n.slice(1) - 1) : p.locator('.btn', { hasText: new RegExp(`^${n.replace('+', '\\+')}$`) });
  // the learner's hands: on the page, or on the "real" FM-1
  const ID = { 'OCT−': 0, 'OCT+': 1, FX: 2, SEL: 3, ENV: 4, LFO: 5, EDIT: 6, GLO: 7, HOME: 8, SAVE: 9, ARP: 10, SEQ: 11, PLAY: 12, REC: 13 }, WK = [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23, 24, 26], ENC = { SELECT: 0, ALGORITHM: 1, 'KNOB 1': 2, 'KNOB 2': 3, 'KNOB 3': 4, 'KNOB 4': 5, PRESETS: 6 };
  const id = (n) => (n[0] === 'w' ? 14 + WK[n.slice(1) - 1] : ID[n]);
  const tap = async (n) => { if (sim) { sim.key(id(n), 1); await wait(90); sim.key(id(n), 0); } else { const x = await el(n).boundingBox(); await p.mouse.move(x.x + x.width / 2, x.y + x.height / 2); await p.mouse.down(); await wait(90); await p.mouse.up(); } await wait(130); };
  const turn = async (n, k) => { for (let i = 0; i < Math.abs(k); i++) { if (sim) sim.x.fm1_enc(ENC[n], Math.sign(k)); else await p.click(`[aria-label="${n} ${k > 0 ? 'right' : 'left'}"]`); await wait(100); } };
  const hold = async (n, ...keys) => { if (sim) sim.key(id(n), 1); else if (await p.getAttribute(`[aria-label="Keep ${n} held down"]`, 'aria-pressed') !== 'true') await p.click(`[aria-label="Keep ${n} held down"]`); await wait(450); for (const k of keys) await tap(k); if (sim) { sim.key(id(n), 0); await wait(150); } };
  // one step: its text, that it does not complete by itself, the hands, and that it then completes
  let turned = false;
  const step = async (text, act, { limit = 7000, stay = false } = {}) => {
    await p.waitForFunction((t) => document.getElementById('say').textContent.includes(t), text, { timeout: 12000 }).catch(() => {});
    const s = await say(); if (!s.includes(text)) { ok(false, `expected "${text}", the page says "${s}"`); throw new Error('lost the thread'); }
    if (!act) { await p.click('#next'); await p.waitForFunction((t) => document.getElementById('say').textContent !== t || document.getElementById('party').open, s, { timeout: 15000 }); return ok(true, text); }     // (Next waits for the loop to be read)
    await wait(350); const early = await p.evaluate(() => document.getElementById('coach').classList.contains('done')); ok(!early, `waits: ${text}`);
    await act();
    try { await p.waitForFunction(() => document.getElementById('coach').classList.contains('done'), null, { timeout: limit }); ok(true, `done:  ${text}`); }
    catch { ok(false, `did not complete: ${text}`); if (shots) await p.screenshot({ path: `${shots}/fail.png` }); throw new Error('stuck'); }
    if (stay) return;
    if (!turned) { turned = true; await wait(2500); ok(await say() === s, 'the page does not turn by itself'); }
    await p.click('#next'); await p.waitForFunction((t) => document.getElementById('say').textContent !== t || document.getElementById('party').open, s, { timeout: 15000 });
  };
  const finish = async (n) => { await p.waitForSelector('#party[open]', { timeout: 5000 }); ok(true, `lesson ${n} finished`); await p.click('#partyHome'); await wait(200); ok(await p.locator('.card', { has: p.locator('.n', { hasText: new RegExp(`^${n}$`) }) }).evaluate((e) => e.classList.contains('got')), `lesson ${n} has its star`); };
  const lesson = async (n) => { console.log(`lesson ${n}`); await p.locator('.card', { has: p.locator('.n', { hasText: new RegExp(`^${n}$`) }) }).click(); };
  const shot = (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
  const ready = async () => { if (!sim) await p.waitForSelector('#power', { state: 'hidden', timeout: 30000 }); await p.waitForFunction(() => document.getElementById('say').textContent !== 'One moment…'); await wait(300); };
  const L = {
    1: async () => { await lesson(1); await ready(); await step('This is the FM-1'); await shot('lesson1');
      await step('Tap a key', () => tap('w3')); await step('five different', async () => { for (const k of [1, 2, 3, 4, 5]) await tap('w' + k); });
      await step('Press OCT+', async () => { await tap('w2'); await tap('w6'); await wait(300); ok((await p.textContent('#tell')).includes('have not moved'), 'says why nothing happens yet'); await tap('OCT+'); await tap('OCT+'); await tap(sim ? 'w6' : 'w9'); }, { stay: true });
      await p.click('#more summary'); await wait(1500); ok(await p.isVisible('#moretext') && (await say()).includes('OCT+'), 'time to read more after the goal'); await p.click('#prev'); await wait(1800); ok((await say()).includes('five different'), 'Back stays where it is'); ok(await p.textContent('#next') === 'Next', 'a finished step is not called Skip'); await p.click('#next'); await wait(200); await p.click('#next'); await wait(200);
      await step('press OCT−', async () => { await tap('OCT−'); await tap(sim ? 'w6' : 'w3'); });
      await step('Turn PRESETS', () => turn('PRESETS', 1)); await step('Four notes', async () => { for (const k of [1, 3, 5, 8]) await tap('w' + k); }); await step('MASTER'); await finish(1); },
    2: async () => { await lesson(2); await ready(); await step('number 2', () => turn('ALGORITHM', 1)); const three = async () => { for (const k of [4, 6, 8]) await tap('w' + k); };
      await step('hello to track 2', three); await step('track 3', () => turn('ALGORITHM', 1)); await step('Three notes', three); await step('track 4', () => turn('ALGORITHM', 1));
      await step('kick', async () => { await tap('w2'); await tap('w1'); }); await step('snare', () => tap('w3')); await step('hi-hat', () => tap('w5'));
      const oct = async (n, code) => { if (sim) sim.key(id(n), 1); else await p.keyboard.down(code); await wait(200); await tap('w3'); if (sim) sim.key(id(n), 0); else await p.keyboard.up(code); await wait(100); };
      await tap('w3'); await step('Hold OCT−', async () => { await tap('w3'); await wait(200); ok((await p.textContent('#tell')).includes('normal hit'), 'says that the hit was normal'); if (sim) await oct('OCT−', 'z'); else await hold('OCT−', 'w3'); }); await tap('w3'); await step('hold OCT+', () => oct('OCT+', 'x')); await step('kick, hat, snare, hat', async () => { for (const k of [1, 5, 1, 5, 3, 5]) await tap('w' + k); });
      await step('swap the whole', () => turn('PRESETS', 1)); await step('Six hits', async () => { for (const k of [1, 3, 5, 1, 3, 5]) await tap('w' + k); }); await finish(2); },
    3: async (dirty, asked) => { await lesson(3); if (sim && !asked) { await p.waitForSelector('#gate[open]'); ok(true, 'asks about a backup first'); if (await p.isVisible('#gateGo')) await p.click('#gateGo'); } await ready(); await step('16 little boxes');
      if (dirty) await step('clean page', async () => { await tap('ENV'); for (let i = 0; i < 4; i++) await tap('SAVE'); await turn('KNOB 4', 2); });
      if (dirty) { await tap('HOME'); await step('All clean'); }
      if ((await say()).includes('ALGORITHM')) await step('Turn ALGORITHM', () => turn('ALGORITHM', 3));
      await step('Tap the kick', () => tap('w1')); await step('Hold SEQ. The 16', async () => { await hold('SEQ', 'w1', 'w5', 'w9'); await wait(900); await shot('lesson3'); await hold('SEQ', 'w13'); });
      await step('press PLAY', () => tap('PLAY')); await step('Now the snare', () => tap('w3')); await step('keys 5 and 13', () => hold('SEQ', 'w5', 'w13')); await step('tap the hi-hat', () => tap('w5'));
      await step('3, 7, 11 and 15', () => hold('SEQ', 'w3', 'w7', 'w11', 'w15')); await step('Faster or slower', async () => { await turn('SELECT', 6); }); await shot('beat'); await step('That is a real beat'); await finish(3); },
    4: async () => { await lesson(4); await ready(); if ((await say()).includes('Press PLAY')) await step('Press PLAY', () => tap('PLAY')); if ((await say()).includes('track 1')) await step('track 1', () => turn('ALGORITHM', -3)); const play = async (n) => { for (let i = 0; i < n; i++) await tap('w' + (1 + i % 3)); };
      await step('Just practise', () => play(6)); await step('Press REC', () => tap('REC')); await step('Play four notes', () => play(4)); await step('stop recording', () => tap('REC'));
      await step('Oops', () => hold('EDIT', 'OCT−')); await step('Bring it back', () => hold('EDIT', 'OCT+')); await step('Now track 2', () => turn('ALGORITHM', 1));
      await step('three notes or more', async () => { await tap('REC'); await play(4); await tap('REC'); }); await shot('lesson4'); await step('your first song'); await finish(4); },
    5: async () => { await lesson(5); await ready(); if ((await say()).includes('press PLAY to start') || (await say()).includes('Press PLAY to start')) await step('Press PLAY', () => tap('PLAY')); await step('white key 1', () => hold('GLO', 'w1')); await step('key 1 again', () => hold('GLO', 'w1')); await step('press key 8', () => hold('GLO', 'w8')); await step('key 8 again', () => hold('GLO', 'w8'));
      await step('PLAY to stop', () => tap('PLAY')); await step('section A', () => hold('SAVE', 'w5')); await step('make a change', async () => { await turn('ALGORITHM', 2); await wait(400); await turn('PRESETS', 1); }); await step('section B', () => hold('SAVE', 'w6'));
      await step('press PLAY', () => tap('PLAY')); await step('key 1 for section A', () => hold('SAVE', 'w1')); await step('key 2 for section B', () => hold('SAVE', 'w2')); await step('Verse and chorus'); await finish(5); },
  };
  // turning a knob while a button is held, and the parts that lessons 10 to 13 share
  const holdTurn = async (n, knob, k) => { if (!sim) await hold(n); if (sim) { sim.key(id(n), 1); await wait(450); } await turn(knob, k); if (sim) { sim.key(id(n), 0); await wait(200); } };
  const free = async (n) => { if (!sim && await p.getAttribute(`[aria-label="Keep ${n} held down"]`, 'aria-pressed') === 'true') await p.click(`[aria-label="Keep ${n} held down"]`); await wait(200); };
  const long = async (n, ms) => { if (sim) { sim.key(id(n), 1); await wait(ms); sim.key(id(n), 0); } else { const x = await el(n).boundingBox(); await p.mouse.move(x.x + x.width / 2, x.y + x.height / 2); await p.mouse.down(); await wait(ms); await p.mouse.up(); } await wait(150); };
  const has = async (t) => (await say()).includes(t);
  const game = async (text, i, verdict) => {
    await p.waitForFunction((t) => document.getElementById('say').textContent.includes(t), text, { timeout: 12000 });
    await p.locator('.choose').nth(i).click(); ok((await p.textContent('#verdict')).includes('Listen to both'), 'the game asks to listen first');
    for (const k of [0, 1]) { await p.locator('#game .play').nth(k).click(); await wait(500); ok(await p.locator('#game .play').nth(k).getAttribute('aria-pressed') === 'true', `clip ${k + 1} plays`); }
    await p.locator('.choose').nth(i).click(); ok((await p.textContent('#verdict')).includes(verdict), `answer: ${verdict}`); await shot('game'); await p.click('#next'); await p.waitForFunction((t) => !document.getElementById('say').textContent.includes(t), text);
  };
  const put = async (k, i) => { await free('SEQ'); await tap('w' + k); await hold('SEQ', 'w' + i); };
  Object.assign(L, {
    10: async () => { await lesson(10); await ready(); await game('Which one sounds finished', 1, 'came home'); if (await has('Press PLAY to stop')) await step('Press PLAY', () => tap('PLAY')); if (await has('track 3')) await step('track 3', () => turn('ALGORITHM', 2));
      await step('says MAJ', () => holdTurn('SEL', 'KNOB 2', 1)); await step('says WHITE', () => holdTurn('SEL', 'KNOB 3', 2)); await step('Eight notes', async () => { for (const k of [5, 6, 7, 8, 9, 8, 7, 6]) await tap('w' + k); });
      await step('is home. Play it three', async () => { await tap('w6'); for (let i = 0; i < 3; i++) await tap('w5'); }); await step('go for a walk', async () => { for (const k of [5, 7, 8, 9, 5]) await tap('w' + k); });
      await step('stop on key 4', async () => { for (const k of [6, 7, 8, 4]) await tap('w' + k); }); await step('go somewhere', () => tap('w5')); await step('to MIN', () => holdTurn('SEL', 'KNOB 2', 1)); await shot('lesson10');
      await step('walk home again', async () => { for (const k of [7, 6, 9, 5]) await tap('w' + k); }); await step('back to MAJ', () => holdTurn('SEL', 'KNOB 2', -1)); await step('called a scale'); await finish(10); },
    11: async () => { await lesson(11); await ready(); await game('still waiting', 0, 'Most people'); if (await has('track 2')) await step('track 2', () => turn('ALGORITHM', sim ? 1 : -1)); if (await has('MAJ')) await step('MAJ', () => holdTurn('SEL', 'KNOB 2', 1));
      await step('TRIAD', () => holdTurn('SEL', 'KNOB 1', 1)); await step('This is home', async () => { await long('w5', 300); await long('w5', 1400); }); await step('hold key 9', () => long('w9', 1400)); await shot('lesson11'); await step('Ahh', () => long('w5', 1400));
      await step('sadder', async () => { await tap('w10'); await tap('w8'); }); await step('Play four chords', async () => { for (const k of [9, 5, 10, 8, 9]) await tap('w' + k); }); await step('Which ending'); await step('called a chord'); await finish(11); },
    12: async (pick = 1) => { const o = pick ? [5, 10, 8, 9] : [5, 9, 10, 8]; await lesson(12); if (sim && await p.locator('#gate[open]').count()) { ok((await p.textContent('#gateText')).includes('track 2'), 'says what it replaces'); await p.click('#gateGo'); } await ready(); await game('different order', pick, 'Good choice'); if (await has('to stop')) await step('to stop', () => tap('PLAY')); await step('four tracks');
      if (await has('track 2, the')) await step('track 2', () => turn('ALGORITHM', 1)); if (await has('Make room')) await step('Make room', () => long('REC', 2600)); if (await has('MAJ')) await step('MAJ', () => holdTurn('SEL', 'KNOB 2', 1)); if (await has('TRIAD')) await step('TRIAD', () => holdTurn('SEL', 'KNOB 1', 1));
      await step('1BAR', () => holdTurn('SEQ', 'KNOB 2', 5)); await step('until it says 4', () => holdTurn('SEQ', 'KNOB 4', -12)); await step(`play key ${o[0]}`, () => put(o[0], 1));
      await step(`play key ${o[1]}`, async () => { await put(6, 2); ok(await p.waitForSelector('#bars .off', { timeout: 8000 }).then(() => true, () => false), 'a wrong chord is marked'); await hold('SEQ', 'w2'); await put(o[1], 2); });
      await step('the last two', async () => { await put(o[2], 3); await put(o[3], 4); }); await shot('lesson12'); await free('SEQ'); await step('gone round twice', () => tap('PLAY')); await step('You choose the sound', () => turn('PRESETS', 1)); await step('Too loud'); await step('Press PLAY to stop', () => tap('PLAY')); await step('progression'); await finish(12); },
    13: async (pick = 1) => { const o = pick ? [5, 10, 8, 9] : [5, 9, 10, 8]; await lesson(13); await ready(); await game('does it belong', 1, 'the bass is lost'); await step('four tracks'); if (await has('track 1, the')) await step('track 1', () => turn('ALGORITHM', -3)); if (await has('good practice')) await step('good practice', () => long('REC', 2600));
      await step('WHITE', () => holdTurn('SEL', 'KNOB 3', 2)); await step('1BAR', () => holdTurn('SEQ', 'KNOB 2', 5)); await step('until it says 4', () => holdTurn('SEQ', 'KNOB 4', -12)); ok(await has(`Yours are ${o.slice(0, 3).join(', ')} and ${o[3]}`), 'the bass follows the chords that were chosen');
      await step('Here is the secret', () => put(o[0], 1)); await step('other three', async () => { for (const i of [1, 2, 3]) await put(o[i], i + 1); }); await free('SEQ'); await step('lean on', () => tap('PLAY'));
      await step('until it says x4', async () => { if (sim) { sim.key(11, 1); await wait(450); sim.key(14, 1); await wait(200); await turn('KNOB 3', 3); sim.key(14, 0); sim.key(11, 0); } else { await p.click('[aria-label="Keep SEQ held down"]'); await wait(450); await el('w1').click({ modifiers: ['Shift'] }); await wait(200); await turn('KNOB 3', 3); } }); await shot('lesson13');
      await step('You choose'); await step('balance'); await step('Press PLAY to stop', () => tap('PLAY')); await step('ground every song'); await finish(13); },
  });
  // hold two buttons, and turn a knob or tap a third
  const grip = async (layer, key, f) => { if (sim) { sim.key(id(layer), 1); await wait(450); sim.key(id(key), 1); await wait(200); await f(); sim.key(id(key), 0); await wait(100); sim.key(id(layer), 0); await wait(200); } else { if (await p.getAttribute(`[aria-label="Keep ${layer} held down"]`, 'aria-pressed') !== 'true') await p.click(`[aria-label="Keep ${layer} held down"]`); await wait(450); await el(key).click({ modifiers: ['Shift'] }); await wait(200); await f(); await el(key).click(); await wait(150); } };
  const begin = async (n, text, right) => { await lesson(n); if (sim && await p.locator('#gate[open]').count()) await p.click('#gateGo'); await ready(); await game(text, 1, right); if (await has('to stop your loop')) await step('to stop', () => tap('PLAY')); await step('four tracks'); };
  const beat = async () => { if (await has('track 4')) await step('track 4', () => turn('ALGORITHM', 3)); if (await has('start your beat')) await step('start your beat', () => tap('PLAY')); };
  Object.assign(L, {
    6: async () => { await begin(6, 'makes you want to move', 'feel it too'); await beat(); await step('more hi-hats', () => tap('w5')); await step('4, 8, 12 and 16', () => hold('SEQ', 'w4', 'w8', 'w12', 'w16')); await free('SEQ'); await step('KNOB 1 slowly', () => turn('KNOB 1', 44)); await step('head starts to nod'); await step('Tap the snare', () => tap('w3'));
      if (!sim) ok((await p.textContent('#how')).includes('Shift-click key 8'), 'tells how to hold two things with a mouse'); await step('GHOST', () => grip('SEQ', 'w8', () => turn('KNOB 2', -2))); await shot('lesson6'); await step('where else'); await step('lazy snare', () => grip('SEQ', 'w13', () => turn('KNOB 4', 12))); await step('a few rounds'); await step('Press PLAY to stop', () => tap('PLAY')); await step('called groove'); await finish(6); },
    7: async () => { await begin(7, 'every drum clearly', 'fewer drums'); await beat(); await step('Bye-bye', async () => { if (sim) { sim.key(6, 1); await wait(400); sim.key(id('w5'), 1); await wait(3200); sim.key(id('w5'), 0); sim.key(6, 0); } else { await hold('EDIT'); await long('w5', 3200); } }); await step('two rounds'); await step('only a few hats', () => tap('w5'));
      await step('two to four steps', () => hold('SEQ', 'w7', 'w15')); await free('SEQ'); await step('Now the kick', () => tap('w1')); await step('take away one kick', () => hold('SEQ', 'w9')); await shot('lesson7'); await free('SEQ'); await step('drums are gone', () => hold('GLO', 'w4')); await step('Count to four', () => hold('GLO', 'w4')); await step('few more times'); await step('Press PLAY to stop', () => tap('PLAY')); await step('called a rest'); await finish(7); },
    8: async () => { await begin(8, 'feel it coming', 'told you'); await beat(); await step('Rrrrr'); await step('speed of the roll', () => holdTurn('ARP', 'KNOB 1', 1)); await free('ARP'); await step('tap the snare', () => tap('w3')); await step('keys 14 and 16', () => hold('SEQ', 'w14', 'w16')); await step('says x4', () => grip('SEQ', 'w16', () => turn('KNOB 3', 3)));
      const oct = async () => { if (sim) await tap('OCT+'); else await tap('OCT+'); }; await step('FILL ONLY', () => grip('SEQ', 'w16', oct)); await step('same for step 14', () => grip('SEQ', 'w14', oct)); await shot('lesson8'); await free('SEQ'); await step('press key 10: the next', () => hold('GLO', 'w10')); await step('count three rounds'); await wait(7000);
      await step('press key 9', async () => { if (sim) { sim.key(7, 1); await wait(400); sim.key(id('w9'), 1); await wait(700); sim.key(id('w9'), 0); sim.key(7, 0); } else { await hold('GLO'); await long('w9', 700); } }); await free('GLO'); await step('Press PLAY to stop', () => tap('PLAY')); await step('called a fill'); await finish(8); },
    9: async () => { const take = async () => { for (const [k, g] of [['w1', 330], ['w3', 400], ['w1', 350], ['w3', 380], ['w1', 360], ['w3', 370], ['w1', 340], ['w3', 390]]) { await tap(k); await wait(g); } await tap('REC'); };
      await begin(9, 'Which one is the hand', 'A little early'); await step('section C', () => hold('SAVE', 'w7')); await free('SAVE'); await step('empty page', async () => { await tap('ENV'); for (let i = 0; i < 4; i++) await tap('SAVE'); await turn('KNOB 4', 2); }, { limit: 12000 }); await tap('HOME'); await step('All clean');
      if (await has('track 4')) await step('track 4', () => turn('ALGORITHM', 3)); await step('Practise first', async () => { for (let i = 0; i < 4; i++) { await tap('w1'); await tap('w3'); } }); await step('PLAY FREELY', () => tap('REC')); await turn('KNOB 4', -1); await step('QUANT says OFF'); await step('go round twice', take); await shot('lesson9'); ok(/speed: \d+ beats/.test(await say()), await say()); await step('that is you');
      await step('another try'); await step('keep it'); await step('Press PLAY to stop', () => tap('PLAY')); await step('your song again', () => hold('SAVE', 'w3'), { limit: 12000 }); await free('SAVE'); await step('tidy up', async () => { await tap('REC'); await wait(300); await turn('KNOB 4', 1); await tap('REC'); }); await step('machine followed'); await finish(9);
    },
  });
  Object.assign(L, {
    14: async () => { await begin(14, 'hum after hearing it once', 'says it again'); if (await has('track 3')) await step('track 3', () => turn('ALGORITHM', 2)); if (await has('Make room')) await step('Make room', () => long('REC', 2600)); if (await has('says 16')) await step('says 16', () => holdTurn('SEQ', 'KNOB 4', -16)); if (await has('MAJ')) await step('MAJ', () => holdTurn('SEL', 'KNOB 2', 1)); await step('says WHITE', () => holdTurn('SEL', 'KNOB 3', 2));
      await free('SEL'); await step('says PEN', async () => { await tap('SEL'); await turn('KNOB 2', 4); }); await tap('HOME'); await step('Wrong notes are gone', async () => { for (const k of [5, 6, 7, 8, 9, 10, 11, 12]) await tap('w' + k); }); const motif = async () => { for (const k of [7, 8, 9, 8]) await tap('w' + k); };
      await step('exactly the same', async () => { await motif(); await tap('w12'); await motif(); await motif(); }); await step('along with your song', () => tap('PLAY')); await step('play your tune once', async () => { await tap('REC'); await wait(500); await motif(); await tap('REC'); }); await step('Say it again', () => holdTurn('EDIT', 'KNOB 2', 1)); await free('EDIT');
      await tap('SEQ'); await step('tap SEQ'); await step('jumps to the end', null);
      await step('a new pitch', async () => { for (let i = 0; i < 32; i++) { await turn('KNOB 1', -1); await turn('KNOB 2', 1); await wait(1300); if (await p.evaluate(() => document.getElementById('coach').classList.contains('done'))) break; await tap('EDIT'); await wait(100); } }, { limit: 3000 }); await shot('lesson14'); await tap('HOME'); await step('Press HOME once'); await step('A question, and then'); await step('Press PLAY to stop', () => tap('PLAY')); await step('called a melody'); await finish(14); },
    15: async () => { await begin(15, 'somebody singing', 'It breathes'); if (await has('track 3')) await step('track 3', () => turn('ALGORITHM', 2)); if (await has('listen to your tune')) await step('listen to your tune', () => tap('PLAY')); await tap('SEQ'); await step('Tap SEQ');
      const find = async (f) => { for (let i = 0; i < 32; i++) { await f(); await wait(1200); if (await p.evaluate(() => document.getElementById('coach').classList.contains('done'))) return; await turn('KNOB 1', 1); } };
      await step('more time', () => find(() => turn('KNOB 3', 1)), { limit: 3000 }); await shot('lesson15'); await step('softer or stronger', () => find(() => turn('KNOB 4', -1)), { limit: 3000 }); await step('take one note away', () => find(() => tap('EDIT')), { limit: 3000 }); await step('Was it better before'); await holdTurn('EDIT', 'KNOB 1', 2); await step('it starts later'); await step('where should your tune start'); await free('EDIT'); await tap('HOME'); await step('look at the screen'); await step('Hold GLO'); await step('Press PLAY to stop', () => tap('PLAY')); await step('phrasing'); await finish(15); },
    16: async () => { await begin(16, 'makes you want to move', 'moves by itself'); await step('section A', () => hold('SAVE', 'w5')); await free('SAVE'); if (await has('track 2')) await step('track 2', async () => { await turn('ALGORITHM', -3); await turn('ALGORITHM', 1); }); if (await has('MAJ')) await step('MAJ', () => holdTurn('SEL', 'KNOB 2', 1)); if (await has('TRIAD')) await step('TRIAD', () => holdTurn('SEL', 'KNOB 1', 1)); await free('SEL');
      await step('like a guitar', async () => { await tap('SEL'); await tap('SEL'); await turn('KNOB 2', 28); }, { limit: 9000 }); await step('hear the strings', async () => { for (const k of [5, 8, 9, 10]) await tap('w' + k); }); await step('let them dance', async () => { await tap('ARP'); await turn('KNOB 1', 1); }); await step('plays by itself', () => long('w5', 2200)); await step('for the speed'); if (await has('Make room')) await step('Make room', () => long('REC', 2600));
      if (await has('small steps')) await step('small steps', () => holdTurn('SEQ', 'KNOB 2', -5)); await free('SEQ'); await step('4 BARS', async () => { await tap('REC'); await wait(300); await turn('KNOB 2', 2); }); await shot('lesson16rec'); await step('Hold key 5 for four beats', async () => { for (const k of [5, 9, 10, 8]) await long('w' + k, 2450); await tap('REC'); }); await shot('lesson16'); await step('all four bars');
      await step('section B', () => hold('SAVE', 'w6')); await free('SAVE'); if (await has('press PLAY')) await step('press PLAY', () => tap('PLAY')); await step('the calm one', () => hold('SAVE', 'w1').then(() => free('SAVE')), { limit: 14000 }); await step('And dance', () => hold('SAVE', 'w2').then(() => free('SAVE')), { limit: 14000 }); await step('Press PLAY to stop', () => tap('PLAY')); await step('arpeggio'); await finish(16); },
  });
  try {
    await shot('home');
    if (part === 'a') { await L[1](); await L[2](); }
    if (part === 'c') { await L[4](); await L[5](); }
    if (part === 'b') await L[3]();
    if (part === 'f') { await L[3](); await L[6](); await L[7](); }
    if (part === 'g') { await L[3](); await L[8](); await L[9](); }
    if (part === 'real3') { await p.click('#connect'); await p.click('#connGo'); await p.waitForSelector('#connOn:not([hidden])', { timeout: 8000 }); await p.click('#connOn .x'); await L[1](); await L[6](); await shot('real3'); }
    if (part === 'h') { await L[14](); await L[15](); }
    if (part === 'i') { await begin(16, 'makes you want to move', 'moves by itself'); ok(await has('no song here yet'), 'an empty FM-1: says what is needed first'); await p.click('#navLessons'); await L[3](); await L[16](); }
    if (part === 'real4') { await p.click('#connect'); await p.click('#connGo'); await p.waitForSelector('#connOn:not([hidden])', { timeout: 8000 }); await p.click('#connOn .x'); await L[14](); await L[16](); await shot('real4'); }
    if (part === 'd') { await L[10](); await L[11](); }
    if (part === 'e') {
      await L[12](); await L[13](); await p.waitForFunction(() => document.getElementById('saved').textContent.includes('is saved'), null, { timeout: 40000 }).catch(() => {}); ok((await p.textContent('#saved')).includes('is saved'), 'says that the song is saved');
      await p.reload(); await lesson(13); await ready(); await p.click('#next'); await step('four tracks'); ok(await has('good practice'), 'after a reload the bass line is still there: the lesson offers to make room');
      await p.click('#next'); await p.waitForFunction(() => document.getElementById('say').textContent.includes('Here is the secret') || document.getElementById('say').textContent.includes('other three'), null, { timeout: 6000 }).catch(() => {}); ok(await has('Here is the secret') || await has('other three'), 'key, scale, 1BAR and 4 steps came back too'); await wait(300);
      ok(await p.locator('#bars .on').count() === 4, 'all four bass notes are back');
    }
    if (part === 'real2') { await p.click('#connect'); await p.click('#connGo'); await p.waitForSelector('#connOn:not([hidden])', { timeout: 8000 }); await p.click('#connOn .x'); await L[12](0); await L[13](0); await shot('real2'); }
    if (part === 'real') {
      await p.click('#connect'); await shot('connect'); await p.click('#connGo'); await p.waitForSelector('#connOn:not([hidden])', { timeout: 8000 });
      ok((await p.textContent('#connStatus')).includes('SLOOP 2.8.5'), 'connected: ' + await p.textContent('#connStatus')); ok(await p.evaluate(() => window.__sysex), 'asked for SysEx');
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#connBackup')]); const f = JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
      ok(f.format === 'sloop-backup' && f.objects.some((o) => o.id === 0 && o.len > 1000) && f.objects.some((o) => o.id === 1), `backup: ${d.suggestedFilename()}, ${f.objects.map((o) => `${o.id}:${o.len}`).join(' ')}`);
      await p.waitForFunction(() => document.querySelector('.bkmsg').textContent.startsWith('Saved')); await p.click('#connOn .x');
      sim.key(ID.SEQ, 1); await wait(400); await tap('w2'); sim.key(ID.SEQ, 0); await wait(300);       // something in the loop
      await lesson(3); await ready(); ok(!await p.locator('#gate[open]').count(), 'no second question after a backup'); await p.click('#logo');
      await L[3](true, true); await shot('real');
      await p.evaluate(() => { window.__in.state = 'disconnected'; window.__acc.onstatechange(); }); await wait(400); ok(!await p.locator('#connect.on').count(), 'unplugging goes back to the virtual FM-1');
    }
  } catch (e) { bad++; console.log('  STOPPED', e.message.split('\n').slice(0, 14).join('\n    ')); if (shots) await p.screenshot({ path: `${shots}/fail.png` }); }
  clearInterval(sim?.clock); await b.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : 'all good'); process.exit(bad ? 1 : 0);
})();
