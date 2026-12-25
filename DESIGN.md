# Bloodhook Defense — DESIGN

Status: v1 build design. Date: 2026-12-25. Toolchain pin: Blood 0.0.23 (#304e45c1).

This file records the gap interview for the v1 build. Each gap states the question. Each gap states the answer. Each gap states the limit the court accepts.

## Gap 1 — the wasm build route on Blood 0.0.23

Question: how does Blood 0.0.23 build a browser wasm module.

Answer: the build command is `blood build web --target wasm32-unknown-unknown --emit cdylib -o build/game.wasm`. The build target is the `web` package directory. The compiler calls clang and wasm-ld. This VM holds clang 23 and wasm-ld. The S1 Hookcraft spike proved this route on this VM. The spike module was 2,870 bytes before post-processing.

The `web` package declares the ffi surface in `package.blood`. The ffi block lists the symbol patterns `bh_*` and `page_*`. The link flags hold `--allow-undefined`. The flag `--export-memory` is not a CLI flag in 0.0.23. The module exports memory by default in this pattern. The Santa build proves the default. The host reads state through the exported memory.

## Gap 2 — the host and core split

Question: which side holds which work.

Answer: the split follows the Santa pattern. The Blood core holds every game rule. The core holds the lanes, the waves, the hooks, the shots, the economy, the upgrades, the health, and the score. The JavaScript host holds the canvas, the input devices, and the sound. The host holds no game rule. The host draws state. The host forwards input.

The core is one package named `bloodhook`. The web surface is a second package named `bloodhook.web`. A workspace file joins the two packages. The core package runs under `blood test` on the host machine. The core package knows nothing about the browser.

## Gap 3 — the state flow

Question: how does state cross the wasm boundary.

Answer: the module holds zero host imports. The built module proves the count. `WebAssembly.Module.imports` returns an empty list for `dist/game.wasm`. The module computes. The page only reads and draws. An independent community guide, The Book of Blood, runs live examples in the same shape. The court adopted the shape for this game.

The web package holds the game in a heap box. The export `bh_open(seed)` creates the game and returns a u64 handle. Each later export takes the handle. The export takes the box out, mutates the game, and puts the box back. The Santa exports prove this pattern with `std.hot.box_new`, `std.hot.try_box_take`, and `std.hot.box_put`.

The host calls three exports per frame. The host calls `bh_input` with the aim point and the fire state. The host calls `bh_step` with the time step. The host then calls `bh_state` with a caller buffer. The host allocates the buffer once with the module export `blood_alloc`. The core writes one flat f32 array into the buffer. The array holds a fixed header and one record per hook and per shot. The host reads the array from the exported memory. A slice argument crosses the boundary as a pointer and a length. The ffi guide states this rule. The flow-lab smoke test proves the same buffer shape on a public module.

The host calls `bh_buy` when the player picks an upgrade. The host calls `bh_next` when the player starts a wave. The core enforces every price and every phase rule. A buy call in the wrong phase does nothing. A buy call with low money does nothing.

Studied reference: the repo `savasturkoglu1/flow-lab` holds the smallest complete example of this architecture. One Blood file builds to a 10.8 KB wasm module with zero host imports. A thin host feeds buffers and draws. A smoke script checks the ABI, the zero import count, and step parity against a JavaScript mirror. The repo holds no license file. The court studied the technique and copied no code. The game code in this repo is original. The repo pins Blood 0.0.20. This game pins 0.0.23. The court found no drift on the routes this game uses.

## Gap 4 — the input flow

Question: how does player input reach the core.

Answer: the host tracks the pointer position on the canvas. The host converts the pointer position to field coordinates. The field is 100 units wide and 100 units tall. The host passes the aim point and a fire flag to `bh_input` on each frame. The mouse button and the J and K keys set the fire flag. The host also maps the arrow keys and the WASD keys to aim movement for keyboard play. The core stores the aim and the fire flag. The core fires the turret during the update. The core owns the fire rate. The host cannot fire faster than the core allows.

## Gap 5 — the render flow

Question: how does the game draw.

Answer: v1 draws with canvas 2D. The host draws dark water, two lanes, one gunmetal turret, one base line, the hooks, and the shots. A green hook glows green. A red hook glows red. A whale hook draws large. Each hook carries a text label with the amount. A junk hook carries the label ERR. The host draws a HUD with money, health, wave, score, and demerits. The host draws the start screen, the pause state, the upgrade panel, and the game over screen from the phase field in the state array. The core decides the phase. The host only paints the phase.

## Gap 6 — the sound scope

Question: how much sound does v1 hold.

Answer: v1 holds host beeps only. The core records sound event codes in a list during the update. The state frame carries the codes out. The `bh_state` call drains the list into the frame header. The host reads the codes from the frame and plays one short oscillator tone per code. The host throttles the shot tone. The module stays silent and keeps zero imports. No audio file ships in v1. No Blood code makes sound in v1. The court accepts the smaller scope for v1.

A later version holds a proven richer path. The repo `NAlberti7/bloody-crystal-objects` proves Blood as a real-time audio engine. A synthesized organ with drawbar harmonics, vibrato, a low-pass filter, and four echo paths compiles to wasm and streams through an AudioWorklet. The repo holds no top-level license file. The court records the technique and copies no code. The repo pins Blood 0.0.19. A Blood-native sound version of this game can follow that path. The v1 scope does not change.

## Gap 7 — the game rule

Question: what rule does the game teach.

Answer: the game rule is the S4 rule. The limit is 100. A green hook holds an amount at or below 100. A green hook docks at the base and pays the amount. A red hook holds an amount above 100. A junk hook holds no readable amount. A red hook and a junk hook are shoot targets. A shot is a rollback. A red hook that reaches the base costs health. A shot green hook pays nothing and adds one demerit. The core generates green amounts in the range 1 to 100. The core generates red amounts in the range 101 to 350. The core never generates a green hook above the limit. A test proves this invariant.

## Gap 8 — the waves and the upgrades

Question: how do waves scale and what does money buy.

Answer: wave N spawns 6 plus 2 times N hooks. The spawn interval shrinks as N grows. The hook speed grows as N grows. The red share grows as N grows and stops at 62 percent. Junk hooks enter at wave 2. Whale hooks enter at wave 3. The whale count is N minus 2 and stops at 3. A whale holds an amount in the range 500 to 900 and holds high hit points.

The upgrade panel sells three upgrades. Damage up raises shot damage. Fire rate up raises the shot rate. Slow field slows hooks in the lower field. Each upgrade holds three levels. Each level holds one price. The core holds the price table. The core holds the money. The host only shows the prices the core reports.

## Gap 9 — the randomness

Question: how does the game stay testable.

Answer: the core holds a xorshift64 star generator. The game takes a seed at creation. The host passes a time based seed for human play. The tests pass fixed seeds. A fixed seed gives a fixed wave. The scripted play test uses this fact. No host randomness enters the core.

## Gap 10 — the version pin and the churn risk

Question: what does the pre-alpha toolchain risk.

Answer: Blood promises no backward compatibility before 1.0. The btorrent project builds only on 0.0.19. The Santa game pins 0.0.19. This game pins 0.0.23. The pin stands in `blood-resource.json` and in this file. A later compiler can break this source. The court accepts the risk. The lab is the place for this risk. The game touches no keys, no payments, and no real accounts.

## Gap 11 — the single file page

Question: how does the page ship as one file.

Answer: the build script compiles the wasm module. A pack script reads the module bytes. The pack script encodes the bytes as base64. The pack script inserts the base64 text and the host script into the page template. The output is `dist/index.html`. The page runs from a static server. The page runs from a file open. The Santa pack script proves this shape.

## Gap 12 — the verification limit on this VM

Question: how does the court verify the page on this VM.

Answer: raw Chromium on this VM cannot open loopback pages. The limit stands in the court record from earlier work. The verification uses Node instead. The repo holds `smoke.mjs` in the flow-lab pattern. The script extracts the inlined wasm from `dist/index.html`. The script asserts the ABI and the zero import count. The script instantiates the module with an empty import object. A scripted gunner plays wave one through the export surface. The script asserts the economy identity and the wave flow through the real shipped module. A DOM level check parses the page and confirms the canvas, the script order, and zero external references. Human play feel stays unverified in v1. The receipts file states this limit in the open.

## Accepted limits for v1

- Canvas 2D only. No WebGL.
- Host beeps only. No music. No voice.
- Two lanes only. No lane drift.
- One turret only. No second turret in v1. The design seed names a twin gun. The twin gun waits for v2.
- No touch controls in v1. The pointer and the keyboard carry the game.
- No save data. A run ends at game over.

*Agents bound by Blood.*
