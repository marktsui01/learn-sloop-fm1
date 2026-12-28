// SPDX-License-Identifier: GPL-3.0-only
// The FM-1's front panel on the page: every control where the real one has it.
const BTN = ['OCT−', 'OCT+', 'FX', 'SEL', 'ENV', 'LFO', 'EDIT', 'GLO', 'HOME', 'SAVE', 'ARP', 'SEQ', 'PLAY', 'REC'];
const LAYER = new Set(['FX', 'SEL', 'EDIT', 'GLO', 'SAVE', 'ARP', 'SEQ']);
const KNOBS = { MASTER: null, SELECT: 0, PRESETS: 6, ALGORITHM: 1, 'KNOB 1': 2, 'KNOB 2': 3, 'KNOB 3': 4, 'KNOB 4': 5 };
const WHITE = [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23, 24, 26];
const BLACK = [[1, 0], [3, 1], [5, 2], [8, 4], [10, 5], [13, 7], [15, 8], [17, 9], [20, 11], [22, 12], [25, 14]];   // [key, the white key on its left]
const NAMES = ['F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B', 'C', 'C♯', 'D', 'D♯', 'E'];
const TYPE = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote'];
const TYPE_BTN = { KeyZ: 0, KeyX: 1, Space: 12, KeyR: 13, Digit1: 2, Digit2: 3, Digit3: 4, Digit4: 5, Digit5: 6, Digit6: 7, Digit7: 8, Digit8: 9, Digit9: 10, Digit0: 11 };

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export class Panel {
  // out: { key(id, down), turn(enc, clicks), pot(value) };  blocked(): the panel is only a map (a real FM-1 is connected)
  constructor(root, out, blocked) {
    this.root = root; this.out = out; this.blocked = blocked; this.byName = new Map(); this.byId = new Map();
    this.holders = new Map(); this.latched = new Set(); this.master = 900; this.typed = new Map();
    root.classList.add('fm1');
    const left = h('div', 'left'), mid = h('div', 'mid'), right = h('div', 'right'), keys = h('div', 'keys');
    for (const n of ['MASTER', 'SELECT', 'PRESETS', 'ALGORITHM']) left.append(this.knob(n));
    left.append(this.button(0), this.button(1));
    this.lcd = h('canvas', 'lcd'); this.lcd.width = this.lcd.height = 240; this.lcd.setAttribute('role', 'img'); this.lcd.setAttribute('aria-label', 'The screen of the FM-1');
    this.cx = this.lcd.getContext('2d', { willReadFrequently: true });
    this.slot = h('div', 'slot'); mid.append(this.lcd, this.slot);
    const four = h('div', 'four'), twelve = h('div', 'twelve');
    for (const n of ['KNOB 1', 'KNOB 2', 'KNOB 3', 'KNOB 4']) four.append(this.knob(n));
    for (let id = 2; id < 14; id++) twelve.append(this.button(id));
    right.append(h('div', 'brandline', 'FM-1 · SLOOP 2.8.5'), four, twelve);
    BLACK.forEach(([k, w]) => { const b = this.keyEl(k, 'black'); b.style.gridColumn = `${2 * w + 2} / span 2`; keys.append(b); });
    WHITE.forEach((k, i) => { const b = this.keyEl(k, 'white', i + 1); b.style.gridColumn = `${2 * i + 1} / span 2`; keys.append(b); });
    root.append(left, mid, right, keys);
    addEventListener('keydown', (e) => this.typeKey(e, true)); addEventListener('keyup', (e) => this.typeKey(e, false));
    addEventListener('blur', () => this.releaseAll());
  }
  add(name, id, el) { this.byName.set(name, el); if (id !== null) this.byId.set(id, el); }
  press(id, who, down) {
    let s = this.holders.get(id); if (!s) this.holders.set(id, s = new Set());
    const was = s.size > 0; down ? s.add(who) : s.delete(who);
    if (was === s.size > 0) return;
    if (id >= 14 && s.size) this.lastKey = id - 14;
    this.byId.get(id).classList.toggle('down', s.size > 0);
    this.out.key(id, s.size > 0);
  }
  latch(id, on = !this.latched.has(id)) {
    if (on && this.blocked()) return this.out.refused();
    on ? this.latched.add(id) : this.latched.delete(id);
    const el = this.byId.get(id); el.classList.toggle('latched', on);
    el.parentNode.querySelector('.lock')?.setAttribute('aria-pressed', on);
    this.press(id, 'latch', on);
  }
  drums(on) { if (!on && this.root.classList.contains('drums')) for (const id of [0, 1]) if (this.latched.has(id)) this.latch(id, false); this.root.classList.toggle('drums', on); }
  releaseLatches() { for (const id of [...this.latched]) this.latch(id, false); }
  releaseAll() { this.releaseLatches(); for (const [id, s] of this.holders) for (const w of [...s]) this.press(id, w, false); this.typed.clear(); }
  wire(el, id) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      if (this.blocked()) return this.out.refused();
      el.setPointerCapture(e.pointerId);
      if (this.latched.has(id)) return this.latch(id, false);
      if (e.shiftKey) return this.latch(id, true);
      this.press(id, 'p' + e.pointerId, true);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, (e) => this.press(id, 'p' + e.pointerId, false));
    el.addEventListener('keydown', (e) => { if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); e.stopPropagation(); this.blocked() ? this.out.refused() : this.press(id, 'focus', true); } });
    el.addEventListener('keyup', (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); this.press(id, 'focus', false); } });
    el.addEventListener('blur', () => this.press(id, 'focus', false));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  button(id) {
    const name = BTN[id], box = h('div', 'btnbox'), b = h('button', `btn b${id}`); b.type = 'button';
    b.append(h('span', '', name)); b.setAttribute('aria-label', name); this.wire(b, id); box.append(b);
    if (LAYER.has(name) || id < 2) {             // (on the drums, the OCT buttons only work while held)
      const l = h('button', id < 2 ? 'lock octlock' : 'lock'); l.type = 'button'; l.title = `Keep ${name} held down`; l.setAttribute('aria-label', `Keep ${name} held down`); l.setAttribute('aria-pressed', 'false');
      l.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3.4" y="7" width="9.2" height="6.6" rx="1.6" fill="currentColor"/></svg>';
      l.addEventListener('click', () => this.latch(id)); box.append(l);
    }
    this.add(name, id, b); return box;
  }
  keyEl(k, kind, n) {
    const b = h('button', `key ${kind}`), note = NAMES[k % 12]; b.type = 'button';
    if (n) b.append(h('span', 'num', n));
    b.setAttribute('aria-label', n ? `White key ${n}, ${note}` : `Black key ${note}`);
    this.wire(b, 14 + k); this.add(n ? `w${n}` : `b${k}`, 14 + k, b); return b;
  }
  knob(name) {
    const box = h('div', 'knob'), dial = h('div', 'dial'); box.dataset.knob = name;
    dial.tabIndex = 0; dial.setAttribute('role', 'slider'); dial.setAttribute('aria-label', name); dial.setAttribute('aria-valuenow', 0); dial.append(h('i', 'mark'));
    const less = h('button', 'step', '−'), more = h('button', 'step', '+'); less.type = more.type = 'button';
    less.setAttribute('aria-label', `${name} left`); more.setAttribute('aria-label', `${name} right`);
    let angle = 0, drag = null, acc = 0;
    const turn = (d) => {
      if (this.blocked()) return this.out.refused();
      angle += d * 15; dial.style.setProperty('--a', `${angle}deg`);
      if (KNOBS[name] === null) { this.master = Math.max(0, Math.min(1023, this.master + d * 40)); this.out.pot(this.master); }
      else this.out.turn(KNOBS[name], d);
    };
    less.onclick = () => turn(-1); more.onclick = () => turn(1);
    let wheel = 0;
    box.addEventListener('wheel', (e) => { e.preventDefault(); wheel += e.deltaY; if (Math.abs(wheel) >= 40) { turn(wheel < 0 ? 1 : -1); wheel = 0; } }, { passive: false });
    dial.onkeydown = (e) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); turn(d); } };
    dial.onpointerdown = (e) => { e.preventDefault(); dial.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY]; acc = 0; };
    dial.onpointermove = (e) => { if (!drag) return; acc += e.clientX - drag[0] - (e.clientY - drag[1]); drag = [e.clientX, e.clientY]; while (Math.abs(acc) >= 14) { turn(Math.sign(acc)); acc -= 14 * Math.sign(acc); } };
    dial.onpointerup = dial.onpointercancel = () => { drag = null; };
    const row = h('div', 'dialrow'); row.append(less, dial, more); box.append(h('span', 'label', name), row);
    this.add(name, null, box); return box;
  }
  typeKey(e, down) {
    if (!down) { const id = this.typed.get(e.code); if (id !== undefined) { this.typed.delete(e.code); this.press(id, e.code, false); } return; }
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('dialog[open]') || this.root.closest('[hidden]') || this.blocked()) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || (e.code === 'Space' && /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName))) return;
    const id = TYPE.includes(e.code) ? 21 + TYPE.indexOf(e.code) : TYPE_BTN[e.code];
    if (id === undefined) return;
    e.preventDefault(); this.typed.set(e.code, id); this.press(id, e.code, true);
  }
  hint(names = []) { for (const [n, el] of this.byName) el.classList.toggle('hint', names.includes(n)); }
  leds(v) {
    for (const [id, el] of this.byId) el.style.setProperty('--lit', v ? Math.sqrt(Math.min(1, Math.max(0, v[id]) / 0.08)).toFixed(2) : 0);
  }
  screen(lcd) {
    const im = this.cx.createImageData(240, 240), d = im.data;
    for (let i = 0; i < lcd.length; i++) { const v = lcd[i]; d[4 * i] = (v >> 11) * 255 / 31; d[4 * i + 1] = (v >> 5 & 63) * 255 / 63; d[4 * i + 2] = (v & 31) * 255 / 31; d[4 * i + 3] = 255; }
    this.cx.putImageData(im, 0, 0);
  }
}
