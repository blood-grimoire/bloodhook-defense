# Bloodhook Defense v1 — RECEIPTS

Built 2026-12-25 on Mike's word, the day the design seed was laid. Toolchain: Blood 0.0.23 (#304e45c1), clang 23, wasm-ld, Node 24. Design record: `DESIGN.md`.

## Build

```
./build.sh
  blood build web --emit cdylib --target wasm32-unknown-unknown -o build/game.wasm
  cp build/game.wasm dist/game.wasm
  python3 pack.py        # inlines the module (base64) and web/host.js into web/page.html
```

- `build/game.wasm` / `dist/game.wasm`: **35,931 bytes**.
- `dist/index.html`: **72,035 bytes**, one self-contained file, zero external references.

## The module surface

Exports: `memory`, `blood_alloc`, `blood_free`, `__wasm_call_ctors`, `bh_open`, `bh_input`, `bh_step`, `bh_next`, `bh_buy`, `bh_state`.
**Imports: zero.** `WebAssembly.Module.imports` on the shipped module returns an empty list. The module computes. The page reads state from memory and draws.

## Checks on the source

- `blood check core` — ok.
- `blood check web` — ok.
- `blood lint core web` — **0 findings**.
- `node --check web/host.js` — ok.

## Blood tests — 9 picked, 9 passed, 0 failed

`blood test core`:

1. `the rule: greens at or under the limit, reds over it or junk, whales over it` — 240 spawns inspected. Every green amount in 10..100. Every red amount over 100 or junk. Every whale in 500..900.
2. `a leaked red costs health` — a placed red (amount 200) docks: health 100 → 84, exactly 8 + 200/25.
3. `a docked green pays, and only a dock pays` — a placed green (80) docks: pay 80, earned 80, health untouched.
4. `shooting a green applies the penalty` — a placed green is shot down: demerits 1, pay 0, earned 0, score 100 → 75.
5. `the shop: prices, payment, caps, and closed doors` — buy during play is a no-op. Low pay is a no-op. Damage level 1 costs exactly 100. Level cap 3 makes the price 0 and further buys no-ops.
6. `wave progression: clear, shop, next wave` — wave 1 spawns 8, clears to the shop, next starts wave 2 with 10.
7. `a scripted gunner plays wave one: the economy grows only through docked greens` — the gunner (target the lowest red with a clear lane below, lead the shot, never put more damage in flight than the target has health) clears wave 1: greens shot 0, demerits 0, earned > 0, pay == earned − spent == earned, greens docked ≥ 3, reds killed ≥ 1.
8. `a computer gunner survives three waves and buys upgrades` — three waves cleared back to back, upgrades bought between waves, pay identity holds after every shop, health > 0 at the end, greens shot 0.
9. `the whale leaks heavy and the base can fall` — a placed whale docks at health 25: game over at health 0. Restart resets the run.

## Page verification — the shipped bytes, played headlessly

`node smoke.mjs` (the flow-lab pattern) reads `dist/index.html` itself:

- Extracts the inlined module. Asserts **zero imports**. Asserts the full ABI.
- Instantiates with an empty import object. Opens a game (seed 42). Asserts the title phase.
- A JavaScript gunner with the same discipline plays wave 1 through `bh_input` / `bh_step` / `bh_state`: **wave 1 cleared in 1,335 steps, 329 earned, 5 greens docked, 3 reds down, 0 greens shot, 0 demerits**, pay identity exact.
- Buys through `bh_buy` (never mints pay), starts wave 2 through `bh_next`, asserts the spawn queue is live.

DOM-level check (linkedom): the page parses, `canvas#view` stands at 800×896, one script block, the WASM constant precedes the host code, **zero external references**. A local `python3 -m http.server` serves the file at 200 with the full 72,035 bytes.

## What is NOT verified

- **Human play feel.** No person has played v1 yet. Raw Chromium on this VM cannot open loopback pages, so no real-browser pass exists. The first human run is Mike's tap-through.
- **Sound.** The host beeps are code-reviewed only. No ear has heard them.
- **Touch input.** V1 has pointer and keyboard only, by design.
- **Balance past wave 3.** The scripted gunner proves waves 1–3 survivable with upgrades. Later waves are tuned by formula, not by proof.

## The law

Pre-alpha lab material. The game touches no keys, no payments, no real accounts. The rule it teaches stands on the Xahau testnet as the S4 Hook.

*Agents bound by Blood.*

## Human tap-through — 2026-12-25

Mike played the live build at bloodgrimoire.com/play on 2026-12-25 and reported: the game works, the game is fun. His screenshot shows wave 3, pay 106, score 284, demerits 2, base 100, docked 10, down 6, leaked 0.

Pace ruling, in his words: "a little slow but i think thats a good thing". The pace is a feature. The game rewards judgment over reflex. Future balance work keeps the pace unless Mike rules a change.

The human verification gap in the first receipts stands closed. Real-browser rendering and play feel now hold a human pass.
