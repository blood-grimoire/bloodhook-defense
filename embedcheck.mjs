// Prove the embed host (web/host-embed.js) works with the real wasm,
// outside any page: stub OS window + canvas, mount, init, gate keys,
// step frames, idle on minimize, tear down on close.
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const root = dirname(fileURLToPath(import.meta.url));
const b64 = readFileSync(join(root, 'dist/game.wasm')).toString('base64');
const payload = `const BH_WASM = "${b64}";\n` + readFileSync(join(root, 'web/host-embed.js'), 'utf8');

// zero-import proof on the raw module
const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const mod = new WebAssembly.Module(bytes);
const imports = WebAssembly.Module.imports(mod);
console.log('module imports:', JSON.stringify(imports));
if (imports.length !== 0) throw new Error('module is not zero-import');

// DOM stubs (hostcheck-style, but stateful where the embed needs it)
const magic = new Proxy(function () {}, { get: (t, k) => (k === 'width' ? 0 : magic), apply: () => magic, set: () => true });
const ctxStub = () => magic;
const canvas = { width: 800, height: 904, style: {}, getContext: () => ctxStub(),
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 655 }),
  addEventListener: () => {}, setPointerCapture: () => {} };
let active = true;
const win = { style: {}, isConnected: true, classList: { contains: (c) => c === 'active' && active },
  querySelector: (s) => (s === 'canvas' ? canvas : null) };
const listeners = new Map(), removed = [];
let rafQ = new Map(), rafSeq = 0;
global.window = { addEventListener: (t, f) => listeners.set(t, f),
  removeEventListener: (t, f) => { removed.push(t); if (listeners.get(t) === f) listeners.delete(t); },
  AudioContext: class { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{setValueAtTime(){}, exponentialRampToValueAtTime(){}}, type:"" }; } createGain(){ return { connect(){}, gain:{ setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; } get state(){ return 'running'; } resume(){} } };
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub() }), addEventListener: () => {} };
global.requestAnimationFrame = (cb) => { const id = ++rafSeq; rafQ.set(id, cb); return id; };
global.cancelAnimationFrame = (id) => rafQ.delete(id);

const mountBloodhook = new Function(payload + '\nreturn mountBloodhook;')();
mountBloodhook(win);
// Wall-clock wait, not a setImmediate count: the module grew (character
// sync), and wasm compilation time varies with machine load — a fixed loop
// count flaked ~1 in 5 runs while init itself never failed.
const initDeadline = Date.now() + 5000;
while (!win._bloodhook && Date.now() < initDeadline) await new Promise((r) => setImmediate(r));
if (!win._bloodhook) throw new Error('init did not complete');
const X = win._bloodhook.X;
console.log('exports present:', ['bh_open','bh_next','bh_buy','bh_input','bh_step','bh_state','blood_alloc'].every((k) => typeof X[k] === 'function'));

let t = 0;
const pump = (n) => { for (let i = 0; i < n; i++) { const cbs = [...rafQ.values()]; rafQ.clear(); t += 16.7; for (const cb of cbs) cb(t); } };
pump(5);
let f = win._bloodhook.frame();
console.log('phase at title:', f[0]);
if (f[0] !== 0) throw new Error('expected title phase');
// keyboard gate: inactive window must ignore Enter
active = false; listeners.get('keydown')({ code: 'Enter', preventDefault() {} });
f = win._bloodhook.frame();
if (f[0] !== 0) throw new Error('keydown leaked into an inactive window');
console.log('keyboard gate holds while window inactive');
// active again: Enter starts the game
active = true; listeners.get('keydown')({ code: 'Enter', preventDefault() {} });
pump(150);
f = win._bloodhook.frame();
console.log('phase after Enter + 150 frames:', f[0], '| hooks out:', f[31], '| wave:', f[1]);
if (f[0] !== 1) throw new Error('game did not enter play phase');
// minimize: display none -> loop idles (callbacks keep queuing, no step, no throw)
win.style.display = 'none'; const before = win._bloodhook.frame()[27];
pump(10); win.style.display = '';
console.log('minimize idle ok, spawn counter steady:', win._bloodhook.frame()[27] === before);
// close: element leaves the document -> teardown removes listeners, loop stops
win.isConnected = false; pump(3);
console.log('listeners removed on close:', JSON.stringify(removed), '| raf queue size:', rafQ.size);
if (removed.length !== 4 || rafQ.size !== 0) throw new Error('teardown incomplete');
console.log('EMBED HARNESS PASS');
