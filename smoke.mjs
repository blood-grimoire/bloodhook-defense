// Browserless smoke test for the shipped page: ABI, zero imports, and a
// scripted run played through the export surface of the module inlined in
// dist/index.html. The gunner mirrors the Blood test gunner: it targets the
// lowest red with a clear lane below, leads the target, and never puts more
// damage in flight than the target has health.
// Run: node smoke.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const dir = dirname(fileURLToPath(import.meta.url))
const html = readFileSync(join(dir, 'dist/index.html'), 'utf8')
const m = html.match(/const WASM = "([A-Za-z0-9+/=]+)"/)
assert.ok(m, 'no inlined WASM in dist/index.html')
const bytes = Buffer.from(m[1], 'base64')
const mod = new WebAssembly.Module(bytes)
assert.deepEqual(WebAssembly.Module.imports(mod), [], 'game module must have zero host imports')
const X = new WebAssembly.Instance(mod, {}).exports
for (const name of ['memory', 'blood_alloc', 'bh_open', 'bh_input', 'bh_step', 'bh_next', 'bh_buy', 'bh_state'])
  assert.ok(X[name], `missing export ${name}`)
X.__wasm_call_ctors && X.__wasm_call_ctors()

const FRAME = 376
const ptr = X.blood_alloc(FRAME * 4, 4) >>> 0
assert.ok(ptr > 0, 'blood_alloc failed')
const H = X.bh_open(42n)
const read = () => { const n = X.bh_state(H, ptr, FRAME); return new Float32Array(X.memory.buffer, ptr, n) }

let f = read()
assert.equal(f[0], 0, 'a fresh game waits at the title')
X.bh_next(H)
f = read()
assert.equal(f[0], 1, 'next starts play')
assert.equal(f[1], 1, 'wave one')

const fullHp = (kind, amount, junk, wave) => kind === 0 ? 1 : kind === 2 ? 12 + wave : junk ? 1 : 1 + Math.floor(amount / 100)
function gunnerStep() {
  f = read()
  const hn = Math.min(f[31], 40), sn = Math.min(f[29], 48)
  const hooks = []
  for (let i = 0; i < hn; i++) {
    const o = 40 + i * 6
    hooks.push({ x: f[o], y: f[o + 1], kind: f[o + 2], amount: f[o + 3], junk: f[o + 4], hp: f[o + 5] * fullHp(f[o + 2], f[o + 3], f[o + 4], f[1]) })
  }
  let best = null
  for (const hk of hooks) {
    if (hk.kind === 0) continue
    if (hooks.some(o => o.kind === 0 && (o.x < 50) === (hk.x < 50) && o.y > hk.y)) continue
    let bound = 0
    for (let i = 0; i < sn; i++) {
      const sx = f[280 + i * 2], sy = f[281 + i * 2]
      if (sy > hk.y && (sx - 50) * (hk.x - 50) > 0) bound += f[24]
    }
    if (bound >= hk.hp) continue
    if (!best || hk.y > best.y) best = hk
  }
  if (best) {
    const speed = 6 + 0.8 * f[1]
    X.bh_input(H, best.x, best.y + speed * (96 - best.y) / 95, 1)
  } else {
    X.bh_input(H, 50, 30, 0)
  }
  X.bh_step(H, 1 / 60)
}

// Wave one, played by the gunner.
let steps = 0
while (read()[0] === 1 && steps < 60 * 240) { gunnerStep(); steps++ }
f = read()
assert.equal(f[0], 2, `wave one ends at the shop (phase ${f[0]} after ${steps} steps)`)
assert.equal(f[19], 0, 'the gunner shot no green')
assert.equal(f[6], 0, 'no demerits')
assert.ok(f[22] > 0, 'greens docked and paid')
assert.equal(f[2], f[22] - f[23], 'pay in hand equals earned minus spent')
assert.ok(f[18] >= 3, `at least three greens docked, got ${f[18]}`)
assert.ok(f[20] >= 1, 'at least one red rolled back')

// The shop through the module surface: force funds are impossible here, so
// buy only what the run earned; a buy with a price of 0 or low pay is a no-op
// the core enforces. Then start wave two.
const payBefore = f[2]
X.bh_buy(H, 0)
f = read()
assert.ok(f[2] <= payBefore, 'a buy never mints pay')
X.bh_next(H)
f = read()
assert.equal(f[0], 1, 'wave two plays')
assert.equal(f[1], 2, 'wave two')
assert.ok(f[27] > 0, 'wave two has a spawn queue')

console.log(`PASS: zero imports, ABI complete, wave 1 cleared in ${steps} steps, earned ${f[22]}, docked ${f[18]}, reds down ${f[20]}, pay identity holds, wave 2 started`)
