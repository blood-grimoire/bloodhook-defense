# bloodhook-defense

<p align="center"><img src="assets/logo.png" width="280"></p>

**Status: 🎮 V1 BUILT** — 2026-12-25, the same day the seed was laid. Mike gave the word and the court built it. Play it live: https://bloodgrimoire.com/play — or open `dist/index.html` in a browser, or run `./build.sh` and serve `dist/`. Design record: `DESIGN.md`. Build and test receipts: `RECEIPTS.md`. Headless verification: `node smoke.mjs`.

The core is Blood 0.0.23 compiled to WebAssembly with **zero host imports**. The module computes. The page only draws, forwards input, and beeps. The host holds no game rule.

**This is a court project, not a spell.** The game holds no capability claim. The game signs nothing and moves no money. The game teaches the court law by play.

## The seed, in the words of Mike

"Bloodhook Defense — like a horde wave game that has left and right lanes and we have to shoot the red hooks but let the green hooks give us money to upgrade our boom booms."

## The shape

- Two lanes. Hooks descend in waves.
- A red hook is a bad execution: over the limit, wrong shape, junk amount. The player shoots the red hook. A shot is a rollback.
- A green hook is a valid execution inside the limit. The player holds fire. The green hook docks and pays.
- The pay funds upgrades between waves. The upgrade tree is the spell book in uniform: a wider rollback cannon, a surge slow-field from Vampiric Blood, a twin gun from Dancing Rune Weapon that fires twice and compares the shots.
- A red hook that reaches the base costs the base. A green hook shot down costs the player twice: the pay is lost and the Major notes the error.
- Waves escalate. Early waves hold honest traffic and a few whales. Later waves hold shapes that look green until the amount resolves, and burst waves that test the rate limit. The final boss is The Whale: one enormous red hook.
- Major Blood commands between waves. The Major awards medals and promotions. The Major expresses withering disappointment at a shot green hook. The Major is the capability law with a mustache.

## The rule under the game

The game rule is the S4 rule. The S4 Hook stands on the Xahau testnet today. The Hook accepts an incoming payment at or below 100 XAH. The Hook rejects a payment above the limit with the text "over the blood limit". The game makes the rule playable. A player who masters the game holds the stance in the hands, not only in the head.

## The build shape, when the day comes

- Blood compiles to WebAssembly and holds the lanes, the waves, the economy, and the hit rules.
- A thin JavaScript host holds the drawing, the sound, and the input. The split matches the public Blood games of December 2026.
- Models and art rise from code shapes. No asset pipeline.
- A Blood test plays a whole run. The test proves the balance, in the manner of the Santa game test.
- The game pins one Blood version. The pin stands in blood-resource.json when the build starts.

## The law

Blood is an early pre-alpha language. Nothing in this org touches keys, payments, or production systems. A game is a game: the court claims fun, and proves the rest.

*Agents bound by Blood.*
