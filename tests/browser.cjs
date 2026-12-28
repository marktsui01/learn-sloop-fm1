// SPDX-License-Identifier: GPL-3.0-only
// Plays the lessons in Chromium with the page's own controls. node tests/browser.cjs [a|b|c|real] [a page.html, or the address of a published site]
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
  if (part === 'real') {                       // a "real" FM-1: the firmware in Node, behind a stand-in for Web MIDI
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
  const ID = { 'OCT−': 0, 'OCT+': 1, FX: 2, SEL: 3, ENV: 4, LFO: 5, EDIT: 6, GLO: 7, HOME: 8, SAVE: 9, ARP: 10, SEQ: 11, PLAY: 12, REC: 13 }, WK = [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23, 24, 26], ENC = { SELECT: 0, ALGORITHM: 1, 'KNOB 4': 5, PRESETS: 6 };
  const id = (n) => (n[0] === 'w' ? 14 + WK[n.slice(1) - 1] : ID[n]);
  const tap = async (n) => { if (sim) { sim.key(id(n), 1); await wait(90); sim.key(id(n), 0); } else { const x = await el(n).boundingBox(); await p.mouse.move(x.x + x.width / 2, x.y + x.height / 2); await p.mouse.down(); await wait(90); await p.mouse.up(); } await wait(130); };
  const turn = async (n, k) => { for (let i = 0; i < Math.abs(k); i++) { if (sim) sim.x.fm1_enc(ENC[n], Math.sign(k)); else await p.click(`[aria-label="${n} ${k > 0 ? 'right' : 'left'}"]`); await wait(100); } };
  const hold = async (n, ...keys) => { if (sim) sim.key(id(n), 1); else if (await p.getAttribute(`[aria-label="Keep ${n} held down"]`, 'aria-pressed') !== 'true') await p.click(`[aria-label="Keep ${n} held down"]`); await wait(450); for (const k of keys) await tap(k); if (sim) { sim.key(id(n), 0); await wait(150); } };
  // one step: its text, that it does not complete by itself, the hands, and that it then completes
  const step = async (text, act, { limit = 7000 } = {}) => {
    await p.waitForFunction((t) => document.getElementById('say').textContent.includes(t), text, { timeout: 12000 }).catch(() => {});
    const s = await say(); if (!s.includes(text)) { ok(false, `expected "${text}", the page says "${s}"`); throw new Error('lost the thread'); }
    if (!act) { await p.click('#next'); await p.waitForFunction((t) => document.getElementById('say').textContent !== t || document.getElementById('party').open, s, { timeout: 15000 }); return ok(true, text); }     // (Next waits for the loop to be read)
    await wait(350); const early = await p.evaluate(() => document.getElementById('coach').classList.contains('done')); ok(!early, `waits: ${text}`);
    await act();
    try { await p.waitForFunction((t) => document.getElementById('coach').classList.contains('done') || document.getElementById('say').textContent !== t, s, { timeout: limit }); await p.waitForFunction((t) => document.getElementById('say').textContent !== t || document.getElementById('party').open, s, { timeout: 4000 }); ok(true, `done:  ${text}`); }
    catch { ok(false, `did not complete: ${text}`); if (shots) await p.screenshot({ path: `${shots}/fail.png` }); throw new Error('stuck'); }
  };
  const finish = async (n) => { await p.waitForSelector('#party[open]', { timeout: 5000 }); ok(true, `lesson ${n} finished`); await p.click('#partyHome'); await wait(200); ok(await p.locator('.card').nth(n - 1).evaluate((e) => e.classList.contains('got')), `lesson ${n} has its star`); };
  const lesson = async (n) => { console.log(`lesson ${n}`); await p.locator('.card').nth(n - 1).click(); };
  const shot = (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
  const ready = async () => { if (!sim) await p.waitForSelector('#power', { state: 'hidden', timeout: 30000 }); await p.waitForFunction(() => document.getElementById('say').textContent !== 'One moment…'); await wait(300); };
  const L = {
    1: async () => { await lesson(1); await ready(); await step('This is the FM-1'); await shot('lesson1');
      await step('Tap a key', () => tap('w3')); await step('five different', async () => { for (const k of [1, 2, 3, 4, 5]) await tap('w' + k); });
      await step('press OCT+', async () => { await tap('w4'); await tap('OCT+'); await tap('w4'); }); await step('OCT−', async () => { await tap('w4'); await tap('OCT−'); await tap('w4'); });
      await step('Turn PRESETS', () => turn('PRESETS', 1)); await step('Four notes', async () => { for (const k of [1, 3, 5, 8]) await tap('w' + k); }); await step('MASTER'); await finish(1); },
    2: async () => { await lesson(2); await ready(); await step('number 2', () => turn('ALGORITHM', 1)); const three = async () => { for (const k of [4, 6, 8]) await tap('w' + k); };
      await step('hello to track 2', three); await step('track 3', () => turn('ALGORITHM', 1)); await step('Three notes', three); await step('track 4', () => turn('ALGORITHM', 1));
      await step('kick', async () => { await tap('w2'); await tap('w1'); }); await step('snare', () => tap('w3')); await step('hi-hat', () => tap('w5'));
      const oct = async (n, code) => { if (sim) sim.key(id(n), 1); else await p.keyboard.down(code); await wait(200); await tap('w3'); if (sim) sim.key(id(n), 0); else await p.keyboard.up(code); await wait(100); };
      await tap('w3'); await step('Hold OCT−', () => oct('OCT−', 'z')); await tap('w3'); await step('hold OCT+', () => oct('OCT+', 'x')); await step('kick, hat, snare, hat', async () => { for (const k of [1, 5, 1, 5, 3, 5]) await tap('w' + k); });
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
  try {
    await shot('home');
    if (part === 'a') { await L[1](); await L[2](); }
    if (part === 'c') { await L[4](); await L[5](); }
    if (part === 'b') await L[3]();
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
  } catch (e) { bad++; console.log('  STOPPED', e.message.split('\n')[0]); if (shots) await p.screenshot({ path: `${shots}/fail.png` }); }
  clearInterval(sim?.clock); await b.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : 'all good'); process.exit(bad ? 1 : 0);
})();
