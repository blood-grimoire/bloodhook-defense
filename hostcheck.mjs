// Execute the shipped page's inline scripts with DOM stubs — catches init-time
// errors (TDZ, missing elements) that the module smoke test cannot see.
import { readFileSync } from 'fs';
const html = readFileSync(process.argv[2], 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const el = () => ({ style: {}, width: 800, height: 904, getContext: () => new Proxy({}, { get: (t, k) => k === 'canvas' ? el() : (() => ({ })), set: () => true }), getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 904 }), addEventListener: () => {}, querySelector: () => el(), appendChild: () => {} });
global.document = { getElementById: () => el(), createElement: () => el(), addEventListener: () => {}, body: el() };
global.window = { addEventListener: () => {}, devicePixelRatio: 1 };
global.addEventListener = () => {};
global.AudioContext = class { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{setValueAtTime(){}}, type:"" }; } createGain(){ return { connect(){}, gain:{ setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; } };
global.requestAnimationFrame = () => 0;
global.performance = { now: () => 0 };
for (const s of scripts) { new Function(s)(); }
console.log(`HOSTCHECK OK — ${scripts.length} inline script(s) evaluated with no error`);
