// SPDX-License-Identifier: GPL-3.0-only
// node build.mjs -> dist/learn-sloop.html: the whole site in one file that opens with a double-click.
import fs from 'node:fs';
const rd = (f) => fs.readFileSync(new URL(f, import.meta.url)), txt = (f) => rd(f).toString();
const js = ['protocol', 'session', 'lessons', 'panel', 'virtual', 'app'].map((n) => {
  const src = txt(`js/${n}.js`).replace(/^import .*$/gm, '').replace(/^export /gm, '');
  if (n === 'app') return src;
  const names = [...txt(`js/${n}.js`).matchAll(/^export (?:async )?(?:const|class|function) (\w+)/gm)].map((m) => m[1]);
  return `const { ${names.join(', ')} } = (() => {\n${src}\nreturn { ${names.join(', ')} };\n})();`;      // (each module keeps its own names)
}).join('\n');
const files = `<script>
(() => {
  const un = (id) => { const s = atob(document.getElementById(id).textContent), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer; };
  window.LEARN_SLOOP_FILES = { worklet: 'data:text/javascript;base64,' + document.getElementById('f-worklet').textContent, wasm: async () => un('f-wasm'), firmware: async () => un('f-firmware'), clip: (n) => JSON.parse(document.getElementById('f-clips').textContent)[n] };
})();
</script>`;
const blob = (id, f) => `<script type="application/octet-stream" id="${id}">${rd(f).toString('base64')}</script>`;
const clips = fs.readdirSync(new URL('clips/', import.meta.url)).filter((f) => f.endsWith('.mp3')).map((f) => [f.slice(0, -4), `data:audio/mpeg;base64,${rd(`clips/${f}`).toString('base64')}`]);
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');
let html = txt('index.html');
const put = (a, b) => { if (!html.includes(a)) throw new Error(`not in index.html: ${a}`); html = html.replace(a, () => b); };
put('<link rel="stylesheet" href="css/style.css">', `<style>\n${txt('css/style.css')}</style>`);
put('<script type="module" src="js/app.js"></script>', [blob('f-worklet', 'vendor/worklet.js'), blob('f-wasm', 'vendor/fm1_web.wasm'), blob('f-firmware', 'firmware/sloop-2.8.5.fwsc'), `<script type="application/json" id="f-clips">${JSON.stringify(Object.fromEntries(clips))}</script>`, files, `<script type="module">\n${safe(js)}\n</script>`].join('\n'));
fs.mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('dist/learn-sloop.html', import.meta.url), html);
console.log(`dist/learn-sloop.html ${(html.length / 1e6).toFixed(1)} MB`);
