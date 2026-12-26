// Bloodhook Defense — the SanguineOS embed host. A hosting variant of
// web/host.js: same game, same rules, same numbers. The Blood module holds
// every rule; this file only draws state, forwards input, and plays beeps.
// The differences are hosting only, and they are all at the seams:
//   - everything is scoped to the OS window element SanguineOS hands over,
//   - the canvas is found inside that window, not by page id,
//   - the keyboard answers only while the game window is the active window,
//   - the frame loop idles while the window is minimized and stops for good
//     when the window closes (the global listeners come off too),
//   - the wasm payload arrives as a global BH_WASM base64 const, defined by
//     the page ahead of this file (the same slot pack.py fills for the
//     standalone page, under an embed name so the two never collide).
// SanguineOS registers the app with mount:function(win){ mountBloodhook(win); }.
function mountBloodhook(win) {
// Bloodhook Defense — the browser host. The Blood module holds every rule.
// This file only draws state, forwards input, and plays beeps.
// State frame layout (flat f32 array, 376 floats):
//   0 phase (0 title, 1 play, 2 shop, 3 over)   1 wave        2 pay (money)
//   3 score        4 health      5 full health  6 demerits    7 limit
//   8 dmg level    9 rate level 10 slow level  11..13 prices (dmg, rate, slow)
//  14 event code  15 event seq  16 aim x       17 aim y
//  18 greens docked 19 greens shot 20 reds killed 21 reds leaked
//  22 total earned  23 total spent 24 damage   25 fire rate  26 slow percent
//  27 to spawn    28 wave total 29 shots out   30 sfx count  31 hooks out
//  32..39 sfx codes
//  40.. hooks, 6 each, max 40: x, y, kind (0 green, 1 red, 2 whale), amount, junk, hp frac
//  280.. shots, 2 each, max 48: x, y
const canvas = win.querySelector("canvas");
const ctx = canvas.getContext("2d");
const FRAME = 376;
const HUD = 13; // virtual units of HUD above the field; field y + HUD = virtual y
const VH = 113; // total virtual height: HUD + the 100-unit field
// The SanguineOS palette and type: oxblood, cardinal, gunmetal, gold, cream.
const GOLD = "#c9a86a", CREAM = "#f5f0e6", CARDINAL = "#c1272d", BRIGHTRED = "#e83a4e";
const GREEN = "#37e08b", AMBER = "#ffd75e", MUTED = "#9b8f8b", PANEL = "#191c20";
const MONO = 'Consolas, "Courier New", monospace';
const SERIF = 'Georgia, "Times New Roman", serif';
let X = null, H = 0n, bufPtr = 0, resPtr = 0, frame = new Float32Array(FRAME);
// The run seed is captured once at mount: it opens the game and it is the
// seed a claim carries, so the house can re-simulate the exact run.
const SEED = (Date.now() & 0xffffff) >>> 0;
let aimX = 50, aimY = 30, firing = false, paused = false;
let kbdAim = false, kbdX = 50, kbdY = 30;
const keys = new Set();
let lastSeq = -1, quip = "", quipUntil = 0, overAt = 0, lastPhase = 0;
let muzzle = 0, lastShotBeep = 0, shake = 0;

// ---- the Major --------------------------------------------------------------
const QUIPS = {
  green_shot: [
    "You shot a GREEN hook. That was pay, soldier. Our pay.",
    "Green means DOCK IT. The Major did not stutter.",
    "That hook was under the limit and under your sights. One of those was the problem.",
    "A demerit, recorded in triplicate. The Major keeps receipts.",
    "The limit is one hundred. The green ones are under it. This is not advanced study.",
    "Somewhere, an accountant just felt a disturbance. That was you.",
    "Rollback is for the RED ones. The Major will draw you a chart.",
  ],
  leak: [
    "A red hook just docked itself in our base. Uninvited.",
    "Over the limit AND through the gate. The Major is writing this down.",
    "The base took that one on the chin. See that it does not happen again.",
    "That is what the boom booms are FOR, soldier.",
    "Hull integrity is not a suggestion.",
  ],
  clean: [
    "A clean wave. Not one leak, not one demerit. The Major almost smiled.",
    "Textbook. The Major will allow the textbook to remain open at this page.",
    "Every green docked, every red rolled back. Parade standard.",
    "The limit held because YOU held it. Dismissed — to the shop.",
  ],
  messy: [
    "The wave is cleared. The Major has notes. So many notes.",
    "Victory, of a sort. The sort with paperwork.",
    "We held the line. The line has opinions about how.",
    "Spend the pay. Then we discuss your aim.",
  ],
  whale: [
    "THE WHALE IS DOWN. Extra rum ration. The Major insists.",
    "Nine hundred of over-limit nonsense, rolled back to the deep. Well shot.",
    "That one had its own weather system. Gone now.",
  ],
  over: [
    "The base has fallen. The Major salutes the wreckage and demands a rematch.",
    "Defeat, recorded. The Major does not accept it as a habit.",
  ],
  shop: [
    "Spend it like you earned it. You did.",
    "Upgrades, soldier. The red ones are not getting slower.",
    "Damage. Rate. Slow field. Choose like a commander.",
    "The pay is warm. The shop is open. The Major approves of one of those facts.",
  ],
};
const quipIdx = {};
function pickQuip(kind) {
  const list = QUIPS[kind];
  const i = (quipIdx[kind] = (quipIdx[kind] || 0) + 1) % list.length;
  return list[(i + list.length - 1) % list.length];
}
const EVENT_QUIP = { 1: "green_shot", 2: "leak", 3: "clean", 4: "messy", 5: "over", 6: "whale" };

// ---- sound: host beeps only ---------------------------------------------------
let ac = null;
function wakeAudio() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } }
  if (ac && ac.state === "suspended") ac.resume();
}
function tone(f0, f1, dur, type, vol, when = 0) {
  if (!ac) return;
  const t = ac.currentTime + when;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function beep(id) {
  if (!ac) return;
  const now = performance.now();
  if (id === 1) { if (now - lastShotBeep < 50) return; lastShotBeep = now; tone(840, 620, 0.04, "square", 0.05); muzzle = 3; }
  else if (id === 2) tone(240, 90, 0.14, "sawtooth", 0.12);
  else if (id === 3) { tone(660, 660, 0.06, "sine", 0.12); tone(990, 990, 0.08, "sine", 0.12, 0.06); }
  else if (id === 4) { tone(170, 120, 0.28, "sawtooth", 0.16); shake = 6; }
  else if (id === 5) tone(320, 130, 0.32, "triangle", 0.16);
  else if (id === 6) { tone(520, 520, 0.06, "sine", 0.12); tone(780, 780, 0.09, "sine", 0.12, 0.06); }
  else if (id === 7) { tone(523, 523, 0.09, "sine", 0.12); tone(659, 659, 0.09, "sine", 0.12, 0.09); tone(784, 784, 0.14, "sine", 0.12, 0.18); }
  else if (id === 8) tone(420, 55, 0.85, "sawtooth", 0.16);
  else if (id === 9) { tone(95, 45, 0.45, "sawtooth", 0.2); shake = 8; }
}

// ---- geometry -----------------------------------------------------------------
const S = () => canvas.width / 100; // px per virtual unit; canvas is 100 x 113 units
const px = (x) => x * S();
const vy = (y) => (y + HUD) * S(); // core y -> canvas px

function wrapText(text, x, y, maxW, lh) {
  const words = text.split(" ");
  let line = "", yy = y;
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, yy); line = w; yy += lh; }
    else line = t;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

// ---- drawing ------------------------------------------------------------------
// A beveled gunmetal box: light edge top-left, dark edge bottom-right,
// in the SanguineOS window manner.
function bevel(x, y, w, h, fill) {
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(230, 225, 210, 0.20)"; ctx.fillRect(x, y, w, Math.max(1, S() * 0.22)); ctx.fillRect(x, y, Math.max(1, S() * 0.22), h);
  ctx.fillStyle = "rgba(0, 0, 0, 0.5)"; ctx.fillRect(x, y + h - Math.max(1, S() * 0.22), w, Math.max(1, S() * 0.22)); ctx.fillRect(x + w - Math.max(1, S() * 0.22), y, Math.max(1, S() * 0.22), h);
}

// Scanline veil over the field, pre-rendered once: the retro tube feel.
let scanPat = null;
function scanlines() {
  if (!scanPat) {
    const c = document.createElement("canvas"); c.width = 1; c.height = 4;
    const g = c.getContext("2d");
    g.fillStyle = "rgba(0,0,0,0.13)"; g.fillRect(0, 3, 1, 1);
    scanPat = ctx.createPattern(c, "repeat");
  }
  ctx.fillStyle = scanPat; ctx.fillRect(0, HUD * S(), canvas.width, canvas.height - HUD * S());
}

function draw(now) {
  const f = frame, phase = f[0];
  const w = canvas.width, h = canvas.height;
  ctx.save();
  if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.85; if (shake < 0.4) shake = 0; }
  // deep water over oxblood
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#20060c"); grad.addColorStop(0.55, "#12060a"); grad.addColorStop(1, "#0a0d16");
  ctx.fillStyle = grad; ctx.fillRect(-10, -10, w + 20, h + 20);
  // lanes: oxblood water with a gunmetal rim and a gold dash spine
  for (const lx of [30, 70]) {
    ctx.fillStyle = "rgba(139, 18, 32, 0.30)";
    ctx.beginPath(); ctx.roundRect(px(lx - 10), vy(-6), px(20), vy(102) - vy(-6), px(4)); ctx.fill();
    ctx.strokeStyle = "rgba(60, 65, 73, 0.9)"; ctx.lineWidth = Math.max(1, S() * 0.3);
    ctx.beginPath(); ctx.roundRect(px(lx - 10), vy(-6), px(20), vy(102) - vy(-6), px(4)); ctx.stroke();
    ctx.strokeStyle = "rgba(201, 168, 106, 0.30)"; ctx.lineWidth = Math.max(1, S() * 0.22);
    ctx.setLineDash([S() * 1.6, S() * 2.2]); ctx.lineDashOffset = (now / 40) % (S() * 3.8);
    ctx.beginPath(); ctx.moveTo(px(lx), vy(-6)); ctx.lineTo(px(lx), vy(100)); ctx.stroke();
    ctx.setLineDash([]);
  }
  // slow field band
  if (f[10] > 0) {
    ctx.fillStyle = "rgba(120, 60, 200, 0.10)";
    ctx.fillRect(0, vy(55), w, vy(94) - vy(55));
    ctx.fillStyle = "rgba(170, 130, 255, 0.55)"; ctx.font = `${S() * 2.1}px ${MONO}`;
    ctx.fillText("SLOW FIELD", px(2), vy(57.5));
  }
  // base dock: a gunmetal plate. The slogan sits low in the plate, clear of
  // the turret, which owns the plate's top-center.
  bevel(0, vy(94), w, h - vy(94), "#2e3238");
  ctx.fillStyle = GOLD; ctx.fillRect(0, vy(94), w, Math.max(2, S() * 0.45));
  ctx.fillStyle = "#8d7f7c"; ctx.font = `${S() * 2.15}px ${MONO}`; ctx.textAlign = "center";
  ctx.fillText("— THE BASE · DOCK THE GREEN · ROLL BACK THE RED —", w / 2, vy(106.5));
  ctx.textAlign = "left";
  // shots
  ctx.fillStyle = AMBER;
  const sn = Math.min(f[29], 48);
  for (let i = 0; i < sn; i++) {
    const sx = frame[280 + i * 2], sy = frame[281 + i * 2];
    ctx.beginPath(); ctx.arc(px(sx), vy(sy), Math.max(1.5, S() * 0.55), 0, 7); ctx.fill();
  }
  // hooks, then their amount labels on plates above them
  const hn = Math.min(f[31], 40);
  const labels = [];
  for (let i = 0; i < hn; i++) {
    const o = 40 + i * 6;
    const hx = frame[o], hy = frame[o + 1], kind = frame[o + 2], amount = frame[o + 3], junk = frame[o + 4], hpf = frame[o + 5];
    const r = kind === 2 ? 6.5 : kind === 1 ? 3.6 : 3.2;
    const col = kind === 0 ? GREEN : kind === 2 ? "#ff2233" : BRIGHTRED;
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = S() * 2.4;
    ctx.fillStyle = kind === 0 ? "rgba(18, 74, 46, 0.92)" : "rgba(96, 14, 26, 0.92)";
    ctx.beginPath(); ctx.arc(px(hx), vy(hy), S() * r, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, S() * 0.45);
    ctx.beginPath(); ctx.arc(px(hx), vy(hy), S() * r, 0, 7); ctx.stroke();
    // the hook curve, kept below the label plate
    ctx.beginPath(); ctx.arc(px(hx), vy(hy) - S() * r * 1.02, S() * r * 0.38, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke();
    ctx.restore();
    if (hpf < 1 && hpf > 0) {
      ctx.strokeStyle = AMBER; ctx.lineWidth = Math.max(1.5, S() * 0.5);
      ctx.beginPath(); ctx.arc(px(hx), vy(hy), S() * (r + 1.1), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpf); ctx.stroke();
    }
    labels.push({ hx, hy, r, kind, text: junk ? "ERR" : String(Math.round(amount)), col });
  }
  drawLabels(labels);
  // turret
  const tx = px(50), ty = vy(96);
  const ang = Math.atan2(vy(aimY) - ty, px(aimX) - tx);
  ctx.save(); ctx.translate(tx, ty); ctx.rotate(ang);
  ctx.fillStyle = "#3a3f47"; ctx.fillRect(0, -S() * 0.9, S() * 6.4, S() * 1.8);
  ctx.fillStyle = "#565d66"; ctx.fillRect(S() * 4.6, -S() * 0.55, S() * 2.2, S() * 1.1);
  if (muzzle > 0) { ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(S() * 7.4, 0, S() * (0.8 + muzzle * 0.25), 0, 7); ctx.fill(); muzzle--; }
  ctx.restore();
  ctx.fillStyle = "#23262c"; ctx.beginPath(); ctx.arc(tx, ty, S() * 3.4, 0, 7); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = Math.max(1.5, S() * 0.4); ctx.beginPath(); ctx.arc(tx, ty, S() * 3.4, 0, 7); ctx.stroke();
  // aim sight
  if (phase === 1) {
    ctx.strokeStyle = "rgba(255, 215, 94, 0.65)"; ctx.lineWidth = Math.max(1, S() * 0.22);
    ctx.beginPath(); ctx.arc(px(aimX), vy(aimY), S() * 1.7, 0, 7); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px(aimX) - S() * 2.6, vy(aimY)); ctx.lineTo(px(aimX) - S() * 0.9, vy(aimY));
    ctx.moveTo(px(aimX) + S() * 0.9, vy(aimY)); ctx.lineTo(px(aimX) + S() * 2.6, vy(aimY));
    ctx.stroke();
  }
  scanlines();
  drawHud(now);
  if (phase === 0) drawTitle();
  else if (phase === 2) drawShop();
  else if (phase === 3) drawOver();
  if (paused && phase === 1) {
    ctx.fillStyle = "rgba(5, 4, 8, 0.72)"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e8dcc0"; ctx.font = `bold ${S() * 6}px ${SERIF}`; ctx.textAlign = "center";
    ctx.fillText("PAUSED", w / 2, h / 2); ctx.textAlign = "left";
  }
  ctx.restore();
}

// Amount labels ride on dark plates above each hook. When two plates would
// share space, the later one steps to the side of its hook, then below it.
// A plate never shares a row with another plate.
function drawLabels(labels) {
  const placed = [];
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const L of labels) {
    const fs = L.kind === 2 ? 3.1 : 2.5;
    ctx.font = `bold ${S() * fs}px ${MONO}`;
    const tw = ctx.measureText(L.text).width / S();
    const pw = tw + 2.2, ph = fs + 1.1;
    const spots = [
      { x: L.hx - pw / 2, y: L.hy - L.r - 3.6 - ph / 2 },          // above
      { x: L.hx + L.r + 1.4, y: L.hy - ph / 2 },                    // right
      { x: L.hx - L.r - 1.4 - pw, y: L.hy - ph / 2 },               // left
      { x: L.hx - pw / 2, y: L.hy + L.r + 3.6 - ph / 2 },           // below
    ];
    let spot = spots[0];
    for (const s of spots) {
      const hit = placed.some(p => s.x < p.x + p.w + 0.7 && s.x + pw > p.x - 0.7 && s.y < p.y + p.h + 0.7 && s.y + ph > p.y - 0.7);
      if (!hit) { spot = s; break; }
    }
    placed.push({ x: spot.x, y: spot.y, w: pw, h: ph });
    bevel(px(spot.x), vy(spot.y), px(pw), ph * S(), "rgba(12, 7, 10, 0.88)");
    ctx.strokeStyle = L.col; ctx.lineWidth = Math.max(1, S() * 0.22);
    ctx.strokeRect(px(spot.x), vy(spot.y), px(pw), ph * S());
    ctx.fillStyle = CREAM;
    ctx.fillText(L.text, px(spot.x + pw / 2), vy(spot.y + ph / 2) + 1);
  }
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
}


function drawHud(now) {
  const f = frame;
  // the HUD is a gunmetal instrument panel with three clean rows:
  // tallies, the base bar with the rule, and the run record. No row shares
  // space with another, and every line is sized to the canvas.
  bevel(0, 0, canvas.width, HUD * S(), PANEL);
  ctx.fillStyle = GOLD; ctx.fillRect(0, HUD * S() - Math.max(2, S() * 0.4), canvas.width, Math.max(2, S() * 0.4));
  ctx.textBaseline = "alphabetic";
  // row 1: the tallies
  const y1 = S() * 4.3;
  ctx.font = `bold ${S() * 3.2}px ${MONO}`;
  ctx.fillStyle = CREAM;
  ctx.fillText(`WAVE ${Math.max(f[1], 1)}`, px(2), y1);
  ctx.fillStyle = GREEN; ctx.fillText(`PAY ${Math.round(f[2])}`, px(23), y1);
  ctx.fillStyle = AMBER; ctx.fillText(`SCORE ${Math.round(f[3])}`, px(45), y1);
  ctx.fillStyle = f[6] > 0 ? BRIGHTRED : MUTED; ctx.textAlign = "right";
  ctx.fillText(`DEMERITS ${Math.round(f[6])}`, px(98), y1);
  ctx.textAlign = "left";
  // row 2: the base bar, its number, and the rule — the rule owns the middle
  const by = S() * 6.6, bh = S() * 2.3;
  ctx.fillStyle = "#3a2027"; ctx.fillRect(px(2), by, px(29), bh);
  const frac = Math.max(f[4], 0) / Math.max(f[5], 1);
  ctx.fillStyle = frac > 0.5 ? GREEN : frac > 0.25 ? AMBER : BRIGHTRED;
  ctx.fillRect(px(2), by, px(29) * frac, bh);
  ctx.strokeStyle = "rgba(0,0,0,0.55)"; ctx.lineWidth = 1; ctx.strokeRect(px(2), by, px(29), bh);
  ctx.fillStyle = CREAM; ctx.font = `bold ${S() * 2.5}px ${MONO}`;
  ctx.fillText(`BASE ${Math.ceil(Math.max(f[4], 0))}`, px(33), by + bh - S() * 0.35);
  ctx.fillStyle = MUTED; ctx.font = `${S() * 2.05}px ${MONO}`;
  ctx.fillText(`dock ≤ ${Math.round(f[7])} pays · over ${Math.round(f[7])} rolls back`, px(49), by + bh - S() * 0.35);
  // row 3: the run record, left; the inbound count, right
  const y3 = S() * 11.9;
  ctx.fillStyle = MUTED; ctx.font = `${S() * 2.3}px ${MONO}`;
  ctx.fillText(`docked ${Math.round(f[18])} · down ${Math.round(f[20])} · leaked ${Math.round(f[21])} · greens shot ${Math.round(f[19])}`, px(2), y3);
  ctx.fillStyle = GOLD; ctx.textAlign = "right";
  ctx.fillText(`INBOUND ${Math.round(f[27] + f[31])}`, px(98), y3);
  ctx.textAlign = "left";
  // the Major's line rides on its own plate above the base, never in the HUD
  if (quip && now < quipUntil && f[0] === 1) {
    ctx.font = `italic ${S() * 2.6}px ${SERIF}`;
    const text = `MAJOR BLOOD: “${quip}”`;
    const words = text.split(" ");
    const lines = []; let line = "";
    for (const wd of words) {
      const t = line ? line + " " + wd : wd;
      if (ctx.measureText(t).width > px(90) && line) { lines.push(line); line = wd; } else line = t;
    }
    if (line) lines.push(line);
    const shown = lines.slice(0, 2);
    const ph = shown.length * S() * 3.3 + S() * 2.0;
    const py = vy(93.5) - ph;
    bevel(px(3), py, px(94), ph, "rgba(69, 10, 18, 0.92)");
    ctx.strokeStyle = GOLD; ctx.lineWidth = Math.max(1, S() * 0.25); ctx.strokeRect(px(3), py, px(94), ph);
    ctx.fillStyle = AMBER; ctx.textAlign = "center";
    shown.forEach((ln, i) => ctx.fillText(ln, canvas.width / 2, py + S() * 3.1 + i * S() * 3.3));
    ctx.textAlign = "left";
  }
}


function panel(y0, y1) {
  bevel(px(4), y0 * S(), px(92), (y1 - y0) * S(), "rgba(25, 28, 32, 0.94)");
  ctx.strokeStyle = GOLD; ctx.lineWidth = Math.max(1, S() * 0.28);
  ctx.strokeRect(px(4.7), (y0 + 0.7) * S(), px(90.6), (y1 - y0 - 1.4) * S());
}

function drawCap(cx, cy, sc) {
  // the Major's peaked cap, drawn plain: band, crown, brim, gold trim
  ctx.save(); ctx.translate(px(cx), (cy + HUD) * S()); ctx.scale(S() * sc, S() * sc);
  ctx.fillStyle = "#8b1220";
  ctx.beginPath(); ctx.moveTo(-3.4, 0); ctx.quadraticCurveTo(0, -2.6, 3.4, 0); ctx.lineTo(3.0, 0.4); ctx.lineTo(-3.0, 0.4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#23262c"; ctx.fillRect(-3.2, 0.4, 6.4, 0.9);
  ctx.fillStyle = GOLD; ctx.fillRect(-3.2, 0.28, 6.4, 0.22);
  ctx.beginPath(); ctx.ellipse(0, 1.55, 3.9, 0.55, 0, 0, 7); ctx.fillStyle = "#14161a"; ctx.fill();
  ctx.restore();
}
function drawTitle() {
  panel(16, 92);
  drawCap(50, 14, 1.5);
  ctx.textAlign = "center";
  ctx.fillStyle = BRIGHTRED; ctx.font = `bold ${S() * 7.2}px ${SERIF}`;
  ctx.fillText("BLOODHOOK DEFENSE", canvas.width / 2, (HUD + 30) * S());
  ctx.fillStyle = CREAM; ctx.font = `${S() * 3.2}px ${SERIF}`;
  ctx.fillText("A lane-defense game in Blood. The rule is the S4 rule.", canvas.width / 2, (HUD + 37) * S());
  ctx.font = `${S() * 3}px ${MONO}`; ctx.fillStyle = "#c9bda9";
  ctx.textAlign = "left";
  wrapText("Hooks descend in two lanes. GREEN hooks carry pay at or under the limit of 100 — hold your fire and let them dock. RED hooks are over the limit or unreadable — shoot them down. A red that reaches the base costs hull. A green shot down costs a demerit, and the Major's regard.", px(14), (HUD + 45) * S(), px(72), S() * 4.4);
  ctx.textAlign = "center";
  ctx.fillStyle = GREEN; ctx.font = `bold ${S() * 3.4}px ${MONO}`;
  ctx.fillText("AIM with the mouse · FIRE with click / hold, J, K, or Space · WASD/arrows move the sight", canvas.width / 2, (HUD + 66) * S());
  ctx.fillStyle = AMBER; ctx.font = `bold ${S() * 4.6}px ${SERIF}`;
  ctx.fillText("— CLICK TO TAKE THE WALL —", canvas.width / 2, (HUD + 76) * S());
  ctx.textAlign = "left";
}
// shop button rects in virtual units
const CARDS = [ { which: 0, x: 6 }, { which: 1, x: 36 }, { which: 2, x: 66 } ];
const CARD_Y = 62, CARD_H = 19, NEXT = { x: 31, y: 84.5, w: 38, h: 7 };
const UPG = [
  { name: "ROLLBACK CANNON", desc: "Damage per shot", lvl: (f) => f[8], price: (f) => f[11] },
  { name: "TWIN TEMPO", desc: "Shots per second", lvl: (f) => f[9], price: (f) => f[12] },
  { name: "SURGE FIELD", desc: "Slow field, lower lanes", lvl: (f) => f[10], price: (f) => f[13] },
];
function drawShop() {
  const f = frame;
  panel(22, 108);
  ctx.textAlign = "center";
  ctx.fillStyle = CREAM; ctx.font = `bold ${S() * 5}px ${SERIF}`;
  ctx.fillText(`WAVE ${Math.round(f[1])} HELD`, canvas.width / 2, (HUD + 32) * S());
  ctx.fillStyle = AMBER; ctx.font = `italic ${S() * 2.9}px ${SERIF}`;
  ctx.textAlign = "left";
  wrapText(`“${quip || pickQuip("shop")}” — MAJOR BLOOD`, px(10), (HUD + 39) * S(), px(80), S() * 3.8);
  ctx.textAlign = "center";
  ctx.font = `bold ${S() * 3.2}px ${MONO}`; ctx.fillStyle = GREEN;
  ctx.fillText(`PAY IN HAND: ${Math.round(f[2])}`, canvas.width / 2, (HUD + 52) * S());
  for (const c of CARDS) {
    const u = UPG[c.which], lvl = Math.round(u.lvl(f)), price = u.price(f);
    const afford = price > 0 && f[2] >= price;
    ctx.fillStyle = afford ? "rgba(46, 54, 64, 0.95)" : "rgba(30, 32, 38, 0.95)";
    ctx.beginPath(); ctx.roundRect(px(c.x), (HUD + CARD_Y) * S(), px(28), CARD_H * S(), px(1.6)); ctx.fill();
    ctx.strokeStyle = afford ? "#c9a227" : "#4a4f58"; ctx.lineWidth = Math.max(1, S() * 0.3); ctx.stroke();
    ctx.fillStyle = CREAM; ctx.font = `bold ${S() * 2.9}px ${MONO}`;
    ctx.fillText(u.name, px(c.x + 14), (HUD + CARD_Y + 4.6) * S());
    ctx.fillStyle = MUTED; ctx.font = `${S() * 2.4}px ${MONO}`;
    ctx.fillText(u.desc, px(c.x + 14), (HUD + CARD_Y + 8.4) * S());
    ctx.fillStyle = AMBER; ctx.font = `bold ${S() * 2.8}px ${MONO}`;
    ctx.fillText("●".repeat(lvl) + "○".repeat(3 - lvl), px(c.x + 14), (HUD + CARD_Y + 12.6) * S());
    ctx.fillStyle = price === 0 ? "#8b93a0" : afford ? "#37e08b" : "#e83a4e";
    ctx.font = `bold ${S() * 3}px ${MONO}`;
    ctx.fillText(price === 0 ? "MAXED" : `BUY · ${Math.round(price)}`, px(c.x + 14), (HUD + CARD_Y + 16.8) * S());
  }
  ctx.fillStyle = "#8b1220";
  ctx.beginPath(); ctx.roundRect(px(NEXT.x), (HUD + NEXT.y) * S(), px(NEXT.w), NEXT.h * S(), px(1.6)); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.stroke();
  ctx.fillStyle = CREAM; ctx.font = `bold ${S() * 3.6}px ${SERIF}`;
  ctx.fillText(`WAVE ${Math.round(f[1]) + 1} →`, canvas.width / 2, (HUD + NEXT.y + 4.9) * S());
  ctx.textAlign = "left";
}
function drawOver() {
  const f = frame;
  panel(20, 90);
  ctx.textAlign = "center";
  drawCap(50, 20, 1.3);
  ctx.fillStyle = BRIGHTRED; ctx.font = `bold ${S() * 6.4}px ${SERIF}`;
  ctx.fillText("THE BASE HAS FALLEN", canvas.width / 2, (HUD + 38) * S());
  ctx.fillStyle = CREAM; ctx.font = `${S() * 3.2}px ${MONO}`;
  ctx.fillText(`Waves held: ${Math.round(f[1])} · Score ${Math.round(f[3])} · Pay earned ${Math.round(f[22])}`, canvas.width / 2, (HUD + 47) * S());
  ctx.fillText(`Greens docked ${Math.round(f[18])} · Reds down ${Math.round(f[20])} · Leaked ${Math.round(f[21])} · Greens shot ${Math.round(f[19])}`, canvas.width / 2, (HUD + 53) * S());
  ctx.fillStyle = AMBER; ctx.font = `italic ${S() * 3}px ${SERIF}`;
  ctx.textAlign = "left";
  wrapText(`“${quip || QUIPS.over[0]}”`, px(14), (HUD + 61) * S(), px(72), S() * 4.2);
  ctx.textAlign = "center";
  ctx.font = `bold ${S() * 4.2}px ${SERIF}`; ctx.fillStyle = GREEN;
  ctx.fillText("— CLICK TO MAN THE WALL AGAIN —", canvas.width / 2, (HUD + 74) * S());
  ctx.textAlign = "left";
}

// ---- the character session, the input log, and the claim ----------------------
// SanguineOS may hand the game a session sheet on window.__sosSession:
// {address, name, class, xp, level, ability, stats:{STR,DEX,VIT,INT,WIS,LUK},
// events}. With a sheet, the core runs the character (FORMAT A4); without
// one, the game is the vanilla game and no claim is built. Every core verb
// the player fires is logged, so a finished run can be handed to the house
// as a claim (FORMAT A5) and re-simulated exactly. The retire verb ("r")
// ends a run on purpose into the same claim. And when the loader's
// front-door proof stands on window.__sosHouseSession for the same
// address, the claim panel offers to carry the claim to the house
// itself — the house still re-simulates before anything is written.
let claimLog = [], runActive = false, lastClaim = null;
let appliedConfig = null, appliedKey = null, bannerEl = null, claimEl = null;
// The trail height (the sheet's events count) the applied config was
// derived at. A claim carries it as its height (FORMAT D), so the
// house verifies the config against the trail prefix of that height
// instead of the trail as it stands at claim time — a sheet read
// while a previous claim's entries were still landing is a prefix
// sheet, and its config is honest at its own height.
let appliedHeight = null;

function readResult() {
  const n = X.bh_result(H, resPtr, 15);
  return new Float32Array(X.memory.buffer, resPtr, Math.min(n, 15));
}

function showBanner(s, abilityName) {
  const host = win.querySelector(".blood-game");
  if (!host) return;
  if (!bannerEl) {
    bannerEl = document.createElement("div");
    bannerEl.style.cssText = "background:#191c20;color:#c9a86a;font-family:Consolas,'Courier New',monospace;font-size:12px;padding:6px 8px;text-align:center;letter-spacing:0.04em;border-bottom:1px solid #c9a86a;";
    host.insertBefore(bannerEl, host.firstChild || null);
  }
  bannerEl.textContent = s.name + " — " + s.class + " · Level " + s.level + " · " + abilityName + (appliedConfig && appliedConfig.ability === "Shadowstep" ? " · SHIFT dashes" : "");
  bannerEl.style.display = "";
}
function hideBanner() { if (bannerEl) bannerEl.style.display = "none"; }

// Apply the session sheet to the core when it differs from what is applied.
// Runs once after init and again at every run start.
function applySession() {
  const s = window.__sosSession;
  if (s && s.stats) {
    const abilityId = { Bulwark: 1, Shadowstep: 2, Ember: 3, Mend: 4 }[s.ability] || { Knight: 1, Rogue: 2, Mage: 3, Cleric: 4 }[s.class] || 0;
    const abilityName = s.ability || { Knight: "Bulwark", Rogue: "Shadowstep", Mage: "Ember", Cleric: "Mend" }[s.class] || "None";
    const key = JSON.stringify({ stats: s.stats, level: s.level, abilityId });
    if (key !== appliedKey) {
      X.bh_config(H, BigInt(s.stats.STR), BigInt(s.stats.DEX), BigInt(s.stats.VIT), BigInt(s.stats.INT), BigInt(s.stats.WIS), BigInt(s.stats.LUK), BigInt(s.level), abilityId);
      appliedKey = key;
      appliedConfig = { class: s.class, ability: abilityName, level: s.level, STR: s.stats.STR, DEX: s.stats.DEX, VIT: s.stats.VIT, INT: s.stats.INT, WIS: s.stats.WIS, LUK: s.stats.LUK };
    }
    // The freshest sheet carrying this same config also carries the
    // height the config verifies at: track it even when the config
    // itself did not change (an xp_gain that crosses no level line
    // moves the height, not the config).
    if (appliedConfig && Number.isFinite(Number(s.events))) appliedHeight = Number(s.events);
    showBanner(s, abilityName);
  } else {
    if (appliedConfig) { X.bh_config_off(H); appliedConfig = null; appliedKey = null; appliedHeight = null; }
    hideBanner();
  }
}

function showClaimPanel(claim) {
  const host = win.querySelector(".blood-game");
  if (!host) return;
  if (claimEl) { claimEl.remove(); claimEl = null; }
  claimEl = document.createElement("div");
  claimEl.style.cssText = "background:#191c20;color:#c9a86a;font-family:Consolas,'Courier New',monospace;font-size:12px;padding:8px;";
  const status = document.createElement("div");
  status.textContent = "Run complete — this claim is ready for the house.";
  status.style.cssText = "text-align:center;padding-bottom:6px;";
  const ta = document.createElement("textarea");
  ta.readOnly = true; ta.rows = 5; ta.style.width = "100%";
  ta.value = JSON.stringify(claim);
  const btn = document.createElement("button");
  btn.textContent = "Select claim";
  btn.addEventListener("click", () => ta.select());
  claimEl.appendChild(status); claimEl.appendChild(ta); claimEl.appendChild(btn);
  // With a live house session for this claim's own address (the
  // loader's front-door proof, handed over in page memory), the run
  // can be claimed right here. The house still re-simulates; the
  // button only saves the copy-paste trip to the Cartridge Loader.
  const hs = houseSessionFor(claim);
  if (hs) {
    const row = document.createElement("div");
    row.style.cssText = "text-align:center;padding-top:8px;";
    const cbtn = document.createElement("button");
    cbtn.textContent = "Claim XP from the house";
    cbtn.style.cssText = "background:#450a12;color:#f5f0e6;border:1px solid #c9a86a;font-family:Consolas,'Courier New',monospace;font-size:12px;padding:5px 12px;cursor:pointer;letter-spacing:0.04em;";
    const cstat = document.createElement("div");
    cstat.style.cssText = "padding-top:6px;text-align:center;";
    cbtn.addEventListener("click", () => submitHouseClaim(cbtn, cstat));
    row.appendChild(cbtn);
    claimEl.appendChild(row);
    claimEl.appendChild(cstat);
  }
  const help = host.querySelector(".bg-help");
  if (help && help.parentNode) help.parentNode.insertBefore(claimEl, help.nextSibling || null);
  else host.appendChild(claimEl);
}
function hideClaimPanel() { if (claimEl) { claimEl.remove(); claimEl = null; } }

// ---- the house session hand-off -------------------------------------------------
// After a front-door proof, the Cartridge Loader publishes the house
// session on window.__sosHouseSession: {token, address, network}.
// Page memory only: this host reads it at panel build and again at
// click time, never copies it anywhere, never stores it; it dies with
// the page, exactly as it does in the loader. It is read only inside
// the SanguineOS desktop — a standalone page has no loader and no
// hand-off, and its claim path stays the copy-paste one.
const HOUSE_BASE = "https://house.bloodgrimoire.com";
function houseSessionFor(claim) {
  const hs = window.__sosHouseSession;
  if (!hs || !hs.token || !hs.address || !claim) return null;
  if (hs.address !== claim.player) return null;
  return hs;
}

function submitHouseClaim(cbtn, cstat) {
  const hs = houseSessionFor(lastClaim);
  if (!hs) {
    cstat.textContent = "The house session is gone — prove the wallet in the Cartridge Loader again, then claim from the Loader.";
    cbtn.disabled = true;
    return;
  }
  cbtn.disabled = true;
  cstat.textContent = "Asking the house to verify the run…";
  const xpBefore = (window.__sosSession && Number(window.__sosSession.xp)) || 0;
  const eventsBefore = (window.__sosSession && Number(window.__sosSession.events)) || 0;
  const body = Object.assign({}, lastClaim, { session: hs.token, network: hs.network });
  fetch(HOUSE_BASE + "/claim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) => r.json()).then((res) => {
    // The refresh target, from the claim response's own numbers:
    // the XP the sheet must reach, and the trail height the issued
    // entries bring it to (FORMAT D convergence).
    const issuedEntries = (res && Array.isArray(res.issued)) ? res.issued : [];
    const issuedXp = issuedEntries.reduce((a, i) => a + (Number(i && i.xp) || 0), 0);
    const targetFor = (xpAfter) => ({
      xp: (xpAfter != null ? xpAfter
        : ((res && res.xp_before != null ? res.xp_before : xpBefore) + issuedXp)),
      events: eventsBefore + issuedEntries.length,
    });
    if (res && res.verdict === "issued") {
      cstat.textContent = "Reward written to the ledger: XP " + res.xp_before + " → " + res.xp_after + " (level " + res.level_after + ").";
      refreshSheet(hs, targetFor(res.xp_after), cstat);
      return;
    }
    if (res && res.verdict === "verified-no-rewards") {
      cstat.textContent = "The house verified the run — it earned no reward entries.";
      return;
    }
    if (res && res.verdict === "pending") {
      // A queued reward is not a refusal and must not be submitted
      // again. The button stays down; the sheet is polled until the
      // validated entries land in it — all of them, not just the
      // first (the xp_gain validates before its boss_kill entries).
      cstat.textContent = "The house has sent the reward to the ledger, and the ledger has queued it. That is not a refusal — do not submit this claim again. Your sheet refreshes here as soon as the ledger validates it.";
      refreshSheet(hs, targetFor(null), cstat);
      return;
    }
    // A refusal wrote nothing, so the claim may be tried again.
    cbtn.disabled = false;
    cstat.textContent = "The house refused: " + ((res && res.reason) || "the claim could not be verified") + ".";
  }).catch(() => {
    cbtn.disabled = false;
    cstat.textContent = "The house did not answer. The claim above still stands — try again, or copy it to the Cartridge Loader.";
  });
}

// Refresh the shared session sheet from the house after a claim, so
// the next run starts from the sheet as it now stands (a level gained
// changes the config the next claim is checked against). The refresh
// CONVERGES (FORMAT D): with a target it polls until the sheet's XP
// and event count reach the claim response's own totals — never a
// single read, and never stopping at the first XP movement, either
// of which can catch the trail mid-landing, when the xp_gain has
// validated but its boss_kill entries are still landing one by one.
// (The prefix gate at the house now forgives such a sheet, but the
// sheet the game publishes should be the settled one.) Each read
// installs only if it is no older than the sheet already held; on
// timeout the best (fullest) read stands installed and the status
// says the sheet may still be catching up. Without a target,
// refresh once.
function refreshSheet(hs, target, statusEl) {
  const read = () => fetch(HOUSE_BASE + "/sheet?address=" + encodeURIComponent(hs.address) +
      "&network=" + encodeURIComponent(hs.network || "mainnet"))
    .then((r) => r.json())
    .then((res) => {
      if (!res || res.verdict !== "ok" || !res.sheet) return null;
      const sh = res.sheet;
      const sheet = { address: hs.address, name: sh.name, class: sh.class,
        xp: Number(sh.xp), level: Number(sh.level), stats: sh.stats,
        ability: sh.ability || "", events: Number(sh.events) };
      const cur = window.__sosSession;
      if (!cur || sheet.events >= (Number(cur.events) || 0)) {
        window.__sosSession = sheet;
        applySession();
      }
      return sheet;
    }).catch(() => null);
  if (!target) { read(); return; }
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    read().then((sheet) => {
      if (sheet && sheet.xp >= target.xp && sheet.events >= target.events) {
        clearInterval(timer);
        return;
      }
      if (tries >= 40) {
        clearInterval(timer);
        if (statusEl) statusEl.textContent += " The sheet may still be catching up with the ledger — it settles on its own; the Cartridge Loader shows the final sheet.";
      }
    });
  }, 3000);
  read();
}

// At run end: read the result values and build the claim (FORMAT A5).
// No character applied, no claim — the vanilla game stays vanilla.
function buildClaim() {
  if (!appliedConfig) { lastClaim = null; return; }
  const r = readResult();
  const s = window.__sosSession || {};
  lastClaim = {
    v: 1, kind: "majorblood-claim", player: s.address, seed: SEED,
    config: appliedConfig, height: appliedHeight, steps: claimLog,
    result: { score: Math.round(r[1]), waves_cleared: Math.round(r[3]), greens_docked: Math.round(r[4]), reds_killed: Math.round(r[5]), whales_killed: Math.round(r[6]) },
  };
  showClaimPanel(lastClaim);
}

// The logged verbs. Every bh_next / bh_buy call site goes through these.
function logNext() {
  const ph = frame[0];
  if (ph === 0 || ph === 3) {
    applySession();
    claimLog = [];
    runActive = true;
    lastClaim = null;
    hideClaimPanel();
    claimLog.push("n");
  } else if (ph === 2) {
    claimLog.push("n");
  }
  X.bh_next(H);
}
function logBuy(which) {
  claimLog.push(["b", which]);
  X.bh_buy(H, which);
}
function logDash() {
  if (runActive) claimLog.push("d");
  X.bh_dash(H);
}
// Retire ends the run on purpose, from play or the shop. It is a core
// verb and a log entry ("r"), never a host-side truncation: the house
// replay applies the same verb at the same point in the log and lands
// on the same tallies. The claim is built by the usual phase-3 path.
function logRetire() {
  if (!runActive) return;
  const ph = frame[0];
  if (ph !== 1 && ph !== 2) return;
  if (paused) paused = false;
  claimLog.push("r");
  X.bh_retire(H);
}

// ---- the retire bar -------------------------------------------------------------
// A visible control during a character run, in play and in the shop.
// Characterless runs never see it: with no character there is no claim
// to bank, and the vanilla game stays exactly the vanilla game.
let retireEl = null;
function ensureRetireBar() {
  if (retireEl) return;
  const host = win.querySelector(".blood-game");
  if (!host) return;
  retireEl = document.createElement("div");
  retireEl.style.cssText = "display:none;background:#191c20;padding:6px 8px;text-align:center;border-bottom:1px solid #4a4f58;";
  const btn = document.createElement("button");
  btn.textContent = "Retire run — end here and claim this run";
  btn.style.cssText = "background:#450a12;color:#f5f0e6;border:1px solid #c9a86a;font-family:Consolas,'Courier New',monospace;font-size:12px;padding:5px 12px;cursor:pointer;letter-spacing:0.04em;";
  btn.addEventListener("click", () => logRetire());
  retireEl.appendChild(btn);
  const stage = host.querySelector(".bg-stage");
  if (stage && stage.parentNode === host) host.insertBefore(retireEl, stage);
  else if (host.firstChild) host.insertBefore(retireEl, host.firstChild.nextSibling || null);
  else host.appendChild(retireEl);
}
function syncRetireBar() {
  ensureRetireBar();
  if (!retireEl) return;
  const show = runActive && !!appliedConfig && (frame[0] === 1 || frame[0] === 2);
  retireEl.style.display = show ? "" : "none";
}

// ---- input ----------------------------------------------------------------------
function toVirtual(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * VH };
}
function setAim(vx, vyCore) {
  aimX = Math.max(0, Math.min(100, vx));
  aimY = Math.max(-4, Math.min(95, vyCore));
}
canvas.addEventListener("pointermove", (e) => {
  const v = toVirtual(e); kbdAim = false; setAim(v.x, v.y - HUD);
});
canvas.addEventListener("pointerdown", (e) => {
  wakeAudio();
  const v = toVirtual(e); kbdAim = false; setAim(v.x, v.y - HUD);
  const phase = frame[0];
  if (phase === 0) { logNext(); return; }
  if (phase === 3) { if (performance.now() - overAt > 700) logNext(); return; }
  if (phase === 2) {
    const cy = v.y - HUD;
    for (const c of CARDS) {
      if (v.x >= c.x && v.x <= c.x + 28 && cy >= CARD_Y && cy <= CARD_Y + CARD_H) { logBuy(c.which); return; }
    }
    if (v.x >= NEXT.x && v.x <= NEXT.x + NEXT.w && cy >= NEXT.y && cy <= NEXT.y + NEXT.h) { logNext(); return; }
    return;
  }
  firing = true;
  canvas.setPointerCapture(e.pointerId);
});
// Embed hosting: the global listeners are named so teardown can remove them,
// and the keyboard belongs to the game only while its window is the active one.
function onPointerUp() { firing = false; }
function onKeyDown(e) {
  if (!win.classList.contains("active")) return;
  if (e.code === "KeyP" || e.code === "Escape") { paused = !paused; return; }
  keys.add(e.code);
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") logDash();
  if (e.code === "Enter") {
    const phase = frame[0];
    if (phase === 0 || phase === 2) logNext();
    else if (phase === 3 && performance.now() - overAt > 700) logNext();
  }
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
}
function onKeyUp(e) { keys.delete(e.code); }
function onBlur() { keys.clear(); firing = false; if (frame[0] === 1) paused = true; }
window.addEventListener("pointerup", onPointerUp);
window.addEventListener("keydown", onKeyDown);
window.addEventListener("keyup", onKeyUp);
window.addEventListener("blur", onBlur);

// ---- the loop -------------------------------------------------------------------
let prev = 0, rafId = 0, stopped = false;
function teardown() {
  stopped = true;
  cancelAnimationFrame(rafId);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("keydown", onKeyDown);
  window.removeEventListener("keyup", onKeyUp);
  window.removeEventListener("blur", onBlur);
}
function tick(now) {
  if (stopped) return;
  if (!win.isConnected) { teardown(); return; } // window closed: stop for good
  rafId = requestAnimationFrame(tick);
  if (win.style.display === "none") { prev = now; return; } // minimized: idle
  if (!win.classList.contains("active")) { keys.clear(); firing = false; }
  const ms = now - prev; prev = now;
  if (!X) return;
  const dt = Math.min(ms / 1000, 0.05);
  // keyboard aim and fire; DEX speeds the sight while a character is applied
  const spd = 62 * dt * (appliedConfig ? (0.85 + 0.025 * appliedConfig.DEX) : 1);
  let used = false;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) { kbdX -= spd; used = true; }
  if (keys.has("ArrowRight") || keys.has("KeyD")) { kbdX += spd; used = true; }
  if (keys.has("ArrowUp") || keys.has("KeyW")) { kbdY -= spd; used = true; }
  if (keys.has("ArrowDown") || keys.has("KeyS")) { kbdY += spd; used = true; }
  if (used) { kbdAim = true; kbdX = Math.max(0, Math.min(100, kbdX)); kbdY = Math.max(-4, Math.min(95, kbdY)); }
  if (kbdAim) setAim(kbdX, kbdY);
  const keyFire = keys.has("KeyJ") || keys.has("KeyK") || keys.has("Space");
  if (!paused) {
    // bh_result does not drain anything, so it gives the true phase the
    // core is in before this step — the frame still shows last tick's.
    const phaseBefore = readResult()[0];
    X.bh_input(H, aimX, aimY, firing || keyFire ? 1 : 0);
    X.bh_step(H, dt);
    if (runActive && (phaseBefore === 1 || phaseBefore === 2)) {
      claimLog.push(["s", Math.fround(dt), Math.fround(aimX), Math.fround(aimY), (firing || keyFire) ? 1 : 0]);
    }
    const n = X.bh_state(H, bufPtr, FRAME);
    frame = new Float32Array(X.memory.buffer, bufPtr, Math.min(n, FRAME));
    if (runActive && frame[0] === 3) { runActive = false; buildClaim(); }
    syncRetireBar();
    // sound codes ride in the frame
    const sc = Math.min(frame[30], 8);
    for (let i = 0; i < sc; i++) beep(frame[32 + i]);
    // the Major speaks on events
    const seq = frame[15];
    if (seq !== lastSeq) {
      lastSeq = seq;
      const kind = EVENT_QUIP[frame[14]];
      if (kind) { quip = pickQuip(kind); quipUntil = now + 4600; }
      if (frame[14] === 5) overAt = now;
    }
    if (frame[0] === 2 && lastPhase !== 2 && frame[14] !== 3 && frame[14] !== 4) quip = pickQuip("shop");
    if (frame[0] !== 2 && lastPhase === 2) quip = "";
    lastPhase = frame[0];
  }
  draw(now);
}

(async () => {
  try {
    const bytes = Uint8Array.from(atob(BH_WASM), (c) => c.charCodeAt(0));
    const { instance } = await WebAssembly.instantiate(bytes, {});
    X = instance.exports;
    X.__wasm_call_ctors && X.__wasm_call_ctors();
    H = X.bh_open(BigInt(SEED));
    bufPtr = X.blood_alloc(FRAME * 4, 4) >>> 0;
    resPtr = X.blood_alloc(15 * 4, 4) >>> 0;
    applySession();
    win._bloodhook = { X, H, frame: () => frame, stop: teardown, claim: () => lastClaim, result: () => Array.from(readResult()), appliedConfig: () => appliedConfig, seed: SEED, retire: () => logRetire(), claimPanel: () => claimEl };
    requestAnimationFrame((t) => { prev = t; tick(t); });
  } catch (e) {
    ctx.fillStyle = BRIGHTRED; ctx.font = "bold 20px Consolas, monospace";
    ctx.fillText("It broke: " + e.message, 24, 48);
    console.error(e);
  }
})();
}
