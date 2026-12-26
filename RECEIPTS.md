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

## Polish pass — 2026-12-25 (visual and layout only)

Mike's word: "fix text overlaps and lets give it that sanguineOS retro feel". No balance number moved: speeds, spawn intervals, amounts, prices, and wave counts are untouched. Mike's pace ruling stands.

### What overlapped, from Mike's wave-3 screenshot

- The rule line ("dock ≤ 100 pays · over 100 rolls back") shared its row with the BASE readout and sat on the health bar's row space.
- The run stats at the right of that row clipped off the canvas edge.
- The base slogan ("— THE BASE · DOCK THE GREEN · ROLL BACK THE RED —") ran across the turret graphic in the base plate.
- Hook amount labels sat inside the hook circles; two hooks stacked in a lane merged their labels into one unreadable blob.

### The fixes

- **The HUD owns three clean rows now** (the band grew from 12 to 13 virtual units; the canvas is 800×904). Row 1: WAVE · PAY · SCORE · DEMERITS (right-aligned, inside the edge). Row 2: the base health bar, the BASE number, and the rule line in the middle with room of its own. Row 3: the run record (docked · down · leaked · greens shot) left, the INBOUND count right. No row shares space with another.
- **The slogan moved low in the base plate**, clear of the turret, which owns the plate's top-center alone.
- **The Major's line left the HUD.** A quip now rides on its own gold-trimmed oxblood plate above the base, word-wrapped to two lines, and never covers the tallies.
- **Amount labels ride on dark plates above their hooks**, edged in the hook's color. When two plates would share space, the later one steps to the side of its hook, then below it. A plate never shares a row with another plate.
- **Spawn separation in the core** (the one core change): a spawn steers to the lane with clear water at the gate; when both lanes hold a hook high (y < 6), the spawn holds a beat and the queue keeps the count — a held spawn is delayed, never dropped. Amounts, speeds, intervals, and prices are unchanged, and the RNG call order on the unblocked path is identical to v1: the smoke run below reproduces v1's exact numbers.
- Found on the way: the title, shop, and game-over panels wrapped their body copy with center alignment set, which pushed wrapped lines off-center. The wraps are left-aligned now, and the shop panel grew to contain its NEXT WAVE button, which v1 drew below the panel's edge.

### The SanguineOS skin

- The page is a window now: gunmetal frame with the classic bevel (light edge top-left, dark edge bottom-right), an oxblood-to-cardinal gradient title bar reading BLOODHOOK DEFENSE with decorative _ ▢ ✕ glyph boxes, and a menu strip under it. The page background carries a deep oxblood radial glow with a fine scanline and dither grain.
- The canvas chrome follows: HUD and panels are beveled gunmetal with gold trim, the base is a beveled gunmetal plate with a gold rule, the lanes are oxblood water with gunmetal rims and gold dash spines, and a subtle scanline veil lies over the field.
- Type follows the OS: Consolas/Courier for instruments and labels, Georgia for the Major and the headings, Tahoma on the page. No external fonts or assets: the file stays one self-contained page with zero external references.
- The palette is the castle's own, taken from the SanguineOS build: gold `#c9a86a`, cardinal `#c1272d`, oxblood `#8b1220` / `#450a12`, cream `#f5f0e6`, gunmetal `#2e3238` / `#191c20`. Gameplay colors (green dock, red rollback, amber) keep their v1 meanings.

### Receipts for the pass

- `blood check core` and `blood check web` — ok. `blood lint core web` — **0 findings**.
- `blood test core` — **10 picked, 10 passed**: the nine v1 tests plus the new `spawn separation: a hook enters only into clear water at the gate` (both lanes blocked: 2 seconds of spawn ticks enter nothing and the queue keeps all 8; gate cleared: the next hook enters with the hook ahead of it at least the minimum separation below).
- `node smoke.mjs` on the shipped page — **PASS**: zero imports, ABI complete, wave 1 cleared in **1,335 steps, 329 earned, 5 docked, 3 reds down, pay identity exact** — v1's numbers to the digit.
- DOM check on `dist/index.html`: canvas stands at 800×904, one script block, **zero external references**.
- Sizes: wasm **36,091 bytes**; `dist/index.html` **78,617 bytes** (v1 was 72,035).
- Not verified: the skin by a human eye. The VM browser limit stands; the first look at the new chrome is Mike's tap-through. The deploy is Alfred's step, after review.

## Hotfix — 2026-12-25, the BRIGHTRED bug (found by Mike's tap-through)

The polished build shipped a dead page. The console error, from Mike's screenshot: "Cannot access 'BRIGHTRED' before initialization". The cause stands in the open: the skin pass wrote three self-referential palette constants — `BRIGHTRED = BRIGHTRED`, `GREEN = GREEN`, `AMBER = AMBER` — a botched rename that left the names pointing at themselves. The script died at evaluation. The window chrome is plain HTML, so the page framed an empty box.

The module smoke test did not catch the bug. The smoke test plays the wasm core and never evaluates the page script. The DOM check read the script without running the script. The harness gap is named here so the fix covers the gap, not only the bug.

Fix: the three constants now hold the v1 hex values — BRIGHTRED #e83a4e, GREEN #37e08b, AMBER #ffd75e. A new permanent check, hostcheck.mjs, evaluates the shipped page inline scripts in Node with DOM stubs. The check fails on the broken build and passes on the fixed build. Full battery after the fix: blood check ok, lint 0, tests 10/10, smoke PASS with the same 1,335 steps and 329 earned, hostcheck OK.

## Polish tap-through — 2026-12-25

Mike played the fixed polished build at bloodgrimoire.com/play on 2026-12-25 and ruled: "Play works and looks good." The SanguineOS skin and the three-row HUD hold a human pass. The overlap fixes hold a human pass. The verification record for the polish pass stands closed.

## SanguineOS embed tap-through — 2026-12-25

The game inside the castle passed a human pass. Mike opened the Major Blood icon in SanguineOS at bloodgrimoire.com on 2026-12-25 and ruled the tap-through "glowing green". The embed verification record stands closed: the real zero-import core, byte-identical to the standalone build, plays inside the OS window.

## Session claim pass — 2026-12-26 (retire verb, retire bar, in-game house claim)

Mike's ruling (2026-12-26 13:16 PT): session hand-off + claim button first, balance pass second. Three bolt-ons, no redesign, no upgrade/balance change.

- **Core**: `Game.retire()` — from play or the shop, the run moves to its over phase with tallies standing; no randomness consumed, no tally moves; a call at the title or after the run is over does nothing. New export `bh_retire`. Two new core tests (retire in play; retire at title + in shop).
- **Embed host**: the retire bar ("Retire run — end here and claim this run") shows during a character run in play and shop — never for characterless runs; retire is logged as the claim step `"r"`, a core verb in the stream, never a host-side truncation. The claim panel gains "Claim XP from the house" when `window.__sosHouseSession` holds a house session for the claim's own address: it posts the claim to the house `/claim` with the session, shows the verdict (issued / verified-no-rewards / pending with the do-not-resubmit note / refused with its reason; the button re-enables only when nothing was written), and refreshes the shared sheet from `/sheet` afterwards. Without a house session the panel is exactly the copy-paste panel of the First Build.
- **Standalone page**: `web/host.js` untouched; the shipped page is byte-identical to the previous build apart from the wasm payload.

### Receipts for the pass

- `blood check core` and `blood check web` — ok. `blood lint core web` — **0 findings**.
- `blood test core` — **20 picked, 20 passed** (the 18 before, plus the two retire tests).
- `node smoke.mjs` — **PASS**: zero imports, wave 1 cleared in 1,335 steps, 329 earned, 5 docked, 3 reds down — the standing numbers to the digit. `node hostcheck.mjs dist/index.html` — OK. `node embedcheck.mjs` — **EMBED HARNESS PASS**.
- **Determinism, old core vs new core**: blind identical input scripts (steps, buys, dashes, nexts; retire never called), every state frame compared byte-for-byte — **54,184 operations across five scenarios** (two characterless, Ember Mage lvl 5, Bulwark Knight lvl 3, Shadowstep Rogue lvl 4): **all frames byte-identical, all results identical**.
- Sizes: wasm **48,027 bytes** (was 46,269), sha256 `a9a436339387f80584d8661c7f231ffa1e3f62c87e083c4968e1b539194af251`; `dist/index.html` **94,537 bytes**.
- The live rehearsal of the full loop (testnet) stands in the cartridge repo's house-worker TEST-RECEIPTS.md and the Grimoire build record of the same date: a retired run claimed through the in-game button, paid on the testnet trail.

## Config-gate fix pass — 2026-12-26 (claim heights, converging refresh)

Mike's approval (2026-12-26 13:57 PT): prefix-verified configs, refresh convergence, refusal logging. The house half stands in the cartridge repo (FORMAT D amendment; house TEST-RECEIPTS). The game half is host-only — **the core did not change**: `dist/game.wasm` stands at 48,027 bytes, sha256 `a9a436339387f80584d8661c7f231ffa1e3f62c87e083c4968e1b539194af251`, and `web/host.js` (the standalone page) is untouched, so `dist/index.html` and the live /play page are byte-identical to the session-claim build.

- **Embed host**: the applied config now tracks the trail height it was derived at (`appliedHeight` — stamped from the session sheet's `events` on every sheet carrying the applied config, cleared when the config comes off), and `buildClaim` carries it as the claim's `height` (FORMAT D2). After a house claim, `refreshSheet` CONVERGES: it polls until the sheet's XP and event count reach the claim response's own totals (`xp_after`, and the trail height the issued entries bring it to) instead of a single read or stopping at the first XP movement — the two reads that produced the prefix sheet behind the config-gate refusal. Reads install only when no older than the sheet already held; on timeout (40 × 3 s) the best read stands and the claim status says the sheet may still be catching up.
- **Receipts**: `node --check web/host-embed.js` ok; `node embedcheck.mjs` — **EMBED HARNESS PASS** on the edited host. The desktop's inlined embed claim section is byte-identical to this file's (verified against the export after the artifact edit). The full-loop proof stands on the house side: three testnet claims issued under the new gate (stamped-current, stamped-stale, height-less), one bogus config refused and logged — cartridge TEST-RECEIPTS, "Config-gate fix", 2026-12-26.
