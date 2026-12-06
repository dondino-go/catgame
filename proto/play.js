/*
 * PURR & GULP -- the page for the pivot prototype: drawing and input for
 * proto/rules.js. Deliberately plain shapes. What is being judged here is the
 * loop (hold, listen, let go), not the look, and everything the loop needs to
 * say is said on the street itself: the noise ring, the window's warning, the
 * light it throws on the bowls it can see.
 *
 * Address flags: any TUNE name overrides it (?telegraph=1.2&food=16,
 * ?gap=4,9, ?innocent=tap2), ?seed=x fixes the round, ?debug shows the
 * numbers in force and exposes window.__pp, ?manual stops the timer so a
 * test steps frames itself with __pp.advance(seconds).
 *
 * The sizing (fit) and the sound synth are copied from src/game.js rather
 * than shared with it: this page may be thrown away, and the live game's
 * screenshots are not worth risking for a prototype.
 */
(function () {
'use strict';
const C = window.BowlCore, R = window.PurrRules;
const cv = document.getElementById('c'), ctx = cv.getContext('2d'), stage = document.getElementById('stage');
const Q = new URLSearchParams(location.search);
const DEBUG = Q.has('debug'), MANUAL = Q.has('manual');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FONT = "'Baloo 2', 'Trebuchet MS', system-ui, sans-serif";

/* ---------- tuning from the address ---------- */
const tune = {};
for (const k of Object.keys(R.TUNE)) {
  if (!Q.has(k)) continue;
  const v = Q.get(k), d = R.TUNE[k];
  tune[k] = Array.isArray(d) ? v.split(',').map(Number) : typeof d === 'number' ? Number(v) : v;
}

/* ---------- sound ---------- */
const Sfx = {
  ac: null,
  boot() {
    if (!this.ac) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ac = new AC(); }
    if (this.ac && this.ac.state === 'suspended') this.ac.resume();
  },
  tone(freq, dur, type, vol, slideTo, delay) {
    if (!this.ac) return;
    const t = this.ac.currentTime + (delay || 0);
    const o = this.ac.createOscillator(), gn = this.ac.createGain();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.012);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); gn.connect(this.ac.destination);
    o.start(t); o.stop(t + dur + 0.02);
  },
  crunch(m) { this.tone(520 + 140 * m + Math.random() * 80, 0.07, 'triangle', 0.05 + 0.04 * m, 900); },
  stir()    { [420, 560].forEach((f, i) => this.tone(f, 0.09, 'sine', 0.12, f * 1.2, i * 0.1)); },
  look()    { this.tone(700, 0.12, 'square', 0.07, 760); },
  caught()  { this.tone(300, 0.5, 'square', 0.14, 90); },
  fooled()  { [660, 880].forEach((f, i) => this.tone(f, 0.14, 'sine', 0.13, null, i * 0.09)); },
  clear()   { [660, 880, 1100].forEach((f, i) => this.tone(f, 0.13, 'triangle', 0.16, null, i * 0.07)); },
  call()    { [523, 392].forEach((f, i) => this.tone(f, 0.4, 'sine', 0.13, null, i * 0.34)); },
  sweep()   { [660, 880, 1100, 1320].forEach((f, i) => this.tone(f, 0.17, 'triangle', 0.15, null, i * 0.1)); },
};

/* ---------- state ---------- */
const DW = 720;
let DH = 1280;
const L = {};
let g, started = false, overAt = 0, now = 0;
let floaters = [], crunchT = 0, shake = 0, lastUp = -9;
let press = null;            // a finger down off any bowl: a tap to walk, or a hold to eat
let blame = null;            // the last catch: who saw, and whose bowl went, for a second or so
let best = 0;
try { best = Number(localStorage.getItem('bbproto.best')) || 0; } catch (e) {}
let newBest = false;

function newRound() {
  g = R.create({ tune, rng: Q.has('seed') ? R.seeded(Q.get('seed')) : Math.random, xRows: DW / L.rowH });
  started = false; floaters = []; newBest = false; blame = null;
}

/* ---------- layout ---------- */
function layout() {
  const st = R.BLOCK3;
  L.hud = 150; L.footer = 96;
  L.rowH = Math.min((DH - L.hud - L.footer) / st.rows, 330);
  L.top = L.hud + (DH - L.hud - L.footer - L.rowH * st.rows) / 2;
  L.roadHalf = C.roadHalfOf(st) * DW;
  L.pave = C.PAVE_W * DW;
  L.roadX = st.roadX * DW;
}
/* Copied from src/game.js: the stage carries the safe-area insets as padding
   and getBoundingClientRect() includes it, so measure the content box. */
function fit() {
  const cs = getComputedStyle(stage);
  const pad = side => parseFloat(cs.getPropertyValue('padding-' + side)) || 0;
  const box = stage.getBoundingClientRect();
  const vw = Math.max(1, box.width - pad('left') - pad('right'));
  const vh = Math.max(1, box.height - pad('top') - pad('bottom'));
  const ar = clamp(vw / vh, 0.42, 0.64);
  DH = Math.round(DW / ar);
  let cssW = vw, cssH = vh;
  if (vw / vh > ar) cssW = vh * ar; else cssH = vw / ar;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
  cv.width = Math.round(DW * dpr); cv.height = Math.round(DH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  layout();
  if (g) g.xRows = DW / L.rowH;
}
const sx = wx => wx * DW, sy = wy => L.top + wy * L.rowH;

/* Where a house stands and where its window is, in design units. */
function houseBox(h) {
  const edge = L.roadX + h.side * (L.roadHalf + L.pave + 26);
  const w = 150, x = h.side < 0 ? edge - w : edge;
  return { x, y: sy(h.row) + 34, w, h: L.rowH - 68 };
}
function windowBox(h) {
  const b = houseBox(h), w = 62, hh = 84;
  return { x: h.side < 0 ? b.x + b.w - w - 16 : b.x + 16, y: b.y + b.h / 2 - hh / 2, w, h: hh };
}
/* The finger's target for a bowl: generous, and reaching back over the
   garden, because the thumb covers what it is pressing. */
function bowlHit(h) {
  const bx = sx(h.bowlAt.x), by = sy(h.bowlAt.y);
  return { x: bx - 92, y: by - 100, w: 184, h: 200 };
}
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/* ---------- drawing helpers ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(s, x, y, size, col, align, weight) {
  ctx.font = (weight || 700) + ' ' + size + 'px ' + FONT;
  ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = col; ctx.fillText(s, x, y);
}

function drawStreet() {
  ctx.fillStyle = '#1b2a2a'; ctx.fillRect(0, 0, DW, DH);                      // gardens at night
  const top = sy(0) - 40, bot = sy(R.BLOCK3.rows) + 40;
  ctx.fillStyle = '#4a4458'; ctx.fillRect(L.roadX - L.roadHalf - L.pave, top, 2 * (L.roadHalf + L.pave), bot - top);
  ctx.fillStyle = '#2b2838'; ctx.fillRect(L.roadX - L.roadHalf, top, 2 * L.roadHalf, bot - top);
  ctx.strokeStyle = 'rgba(255,233,201,.18)'; ctx.lineWidth = 4; ctx.setLineDash([26, 30]);
  ctx.beginPath(); ctx.moveTo(L.roadX, top); ctx.lineTo(L.roadX, bot); ctx.stroke(); ctx.setLineDash([]);
}

/* The light a window throws on the bowls it can see: dim as a warning, full
   when someone is looking. This is the sight line, drawn. */
function drawSight(h) {
  if (h.state !== 'stir' && h.state !== 'watch') return;
  const w = windowBox(h), wx = w.x + w.w / 2, wy = w.y + w.h / 2;
  const k = h.state === 'watch' ? 1 : 0.35 + 0.2 * Math.sin(now * 18);
  /* Only on the bowl the cat is at or making for, when there is one: every
     sight line of every window at once was a screen full of triangles. */
  const c = g.cat, aim = c.at !== null ? c.at : c.target ? c.target.house : null;
  for (const o of g.houses) {
    if (!R.sees(h, o) || !R.open(o)) continue;
    if (aim !== null && R.open(g.houses[aim]) && o.id !== aim) continue;
    const bx = sx(o.bowlAt.x), by = sy(o.bowlAt.y);
    const a = Math.atan2(by - wy, bx - wx), spread = 46;
    const hot = g.cat.at === o.id;
    ctx.fillStyle = h.state === 'watch' && hot && R.guilty(g) ? 'rgba(255,90,70,.34)'
      : 'rgba(255,214,120,' + (0.10 + 0.16 * k) * (hot ? 1.3 : 0.7) + ')';
    ctx.beginPath(); ctx.moveTo(wx, wy);
    ctx.lineTo(bx + Math.cos(a + Math.PI / 2) * spread, by + Math.sin(a + Math.PI / 2) * spread);
    ctx.lineTo(bx + Math.cos(a) * spread, by + Math.sin(a) * spread);
    ctx.lineTo(bx - Math.cos(a + Math.PI / 2) * spread, by - Math.sin(a + Math.PI / 2) * spread);
    ctx.closePath(); ctx.fill();
  }
}

function drawHouse(h) {
  const b = houseBox(h), w = windowBox(h);
  ctx.fillStyle = ['#7a5a6e', '#5f6f8a', '#6d7a5c'][h.id % 3];
  rr(b.x, b.y, b.w, b.h, 14); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.22)';                                          // roof ridge
  ctx.fillRect(h.side < 0 ? b.x : b.x + b.w - 54, b.y, 54, b.h);
  text(h.name, b.x + b.w / 2 - h.side * 20, b.y + b.h - 24, 22, 'rgba(255,233,201,.75)');

  /* the window */
  const stir = h.state === 'stir', watch = h.state === 'watch';
  const left = stir ? clamp(h.t / g.tune.telegraph, 0, 1) : 0;
  ctx.fillStyle = watch ? '#ffe08a' : stir ? '#b98a3c' : '#231d33';
  rr(w.x, w.y, w.w, w.h, 8); ctx.fill();
  /* curtains: shut when idle, twitching through the warning, wide open for the look */
  const openness = watch ? 1 : stir ? 0.25 + 0.45 * (1 - left) + 0.06 * Math.sin(now * 30) : 0;
  const cw = (w.w / 2) * (1 - openness * 0.85);
  ctx.fillStyle = '#8c3f52';
  ctx.fillRect(w.x, w.y, cw, w.h); ctx.fillRect(w.x + w.w - cw, w.y, cw, w.h);
  ctx.strokeStyle = '#120d1c'; ctx.lineWidth = 5; rr(w.x, w.y, w.w, w.h, 8); ctx.stroke();
  if (watch) {                                                                // a face at the window
    ctx.fillStyle = '#3a2a2a'; ctx.beginPath(); ctx.arc(w.x + w.w / 2, w.y + w.h / 2 + 4, 15, 0, 7); ctx.fill();
  }
  /* the warning, counted down round the window: how long until the look */
  const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
  if (stir) {
    ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, 66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); ctx.stroke();
    text('?', cx, cy - 98, 54, '#ffd36b', 'center', 800);
  } else if (watch) {
    text('!', cx, cy - 98, 60, '#ff8a6b', 'center', 800);
  } else if (h.smile > 0) {
    text('♥', cx, cy - 92 - (1.2 - h.smile) * 20, 46, 'rgba(255,150,170,' + clamp(h.smile, 0, 1) + ')');
  }
}

function drawBowl(h) {
  const x = sx(h.bowlAt.x), y = sy(h.bowlAt.y);
  if (h.gone) {
    ctx.strokeStyle = 'rgba(255,120,100,.6)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 16, y - 16); ctx.lineTo(x + 16, y + 16); ctx.moveTo(x + 16, y - 16); ctx.lineTo(x - 16, y + 16); ctx.stroke();
    /* how far this neighbour is from coming round: one heart a charm */
    for (let i = 0; i < g.tune.forgive; i++)
      text('\u2665', x + (i - (g.tune.forgive - 1) / 2) * 30, y + 46, 28, i < h.charm ? '#ff9ab0' : 'rgba(255,233,201,.22)');
    return;
  }
  ctx.fillStyle = '#d9d2e6'; ctx.beginPath(); ctx.ellipse(x, y, 30, 22, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#3a2f4a'; ctx.beginPath(); ctx.ellipse(x, y, 23, 16, 0, 0, 7); ctx.fill();
  const f = h.food / g.tune.food;
  if (f > 0) { ctx.fillStyle = '#c9803a'; ctx.beginPath(); ctx.ellipse(x, y, 23 * Math.sqrt(f), 16 * Math.sqrt(f), 0, 0, 7); ctx.fill(); }
  /* how much is left, as a ring: the one number the player plans by */
  if (!h.cleared) {
    ctx.strokeStyle = 'rgba(255,233,201,.85)'; ctx.lineWidth = 6; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(x, y, 40, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); ctx.stroke();
  } else text('✓', x, y - 2, 30, '#9be08a', 'center', 800);
}

/* Whose bowl is on the line. A neighbour who sees the cat eating takes their
   OWN bowl in, so while their window is coming open the bowl to worry about
   is across the street from the cat, which nobody would guess: ring it. */
function drawStake() {
  const c = g.cat;
  if (c.at !== null && R.open(g.houses[c.at])) {
    const bowl = g.houses[c.at];
    const marked = new Set();
    for (const h of g.houses) {
      if ((h.state !== 'stir' && h.state !== 'watch') || !R.sees(h, bowl)) continue;
      marked.add(R.open(h) ? h.id : bowl.id);
    }
    for (const id of marked) {
      const o = g.houses[id], x = sx(o.bowlAt.x), y = sy(o.bowlAt.y);
      const k = 0.5 + 0.5 * Math.sin(now * 12);
      ctx.strokeStyle = 'rgba(255,110,90,' + (0.55 + 0.45 * k) + ')'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(x, y, 52 + 5 * k, 0, 7); ctx.stroke();
      text('AT RISK', x, y + 76, 20, '#ff9a85', 'center', 800);
    }
  }
  /* and after a catch, the line from the window that saw to the bowl that went */
  if (blame) {
    const w = windowBox(g.houses[blame.by]), o = g.houses[blame.lost];
    ctx.strokeStyle = 'rgba(255,110,90,' + clamp(1.4 - blame.t, 0, 1) + ')'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(w.x + w.w / 2, w.y + w.h / 2); ctx.lineTo(sx(o.bowlAt.x), sy(o.bowlAt.y)); ctx.stroke();
  }
}

function drawRing() {
  if (g.ring <= 0.01) return;
  const x = sx(g.cat.x), y = sy(g.cat.y), r = g.ring * L.rowH;
  ctx.fillStyle = 'rgba(255,170,90,.07)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,170,90,.75)'; ctx.lineWidth = 5; ctx.setLineDash([14, 12]); ctx.lineDashOffset = -now * 40;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  /* ripples travelling out to the edge, so it reads as sound and not a wall */
  for (let i = 0; i < 2; i++) {
    const k = (now * 0.9 + i * 0.5) % 1;
    ctx.strokeStyle = 'rgba(255,170,90,' + 0.3 * (1 - k) + ')'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r * k, 0, 7); ctx.stroke();
  }
}

function drawCat() {
  const c = g.cat, x = sx(c.x), y = sy(c.y);
  const posed = c.at !== null && (c.mode === 'idle' || c.mode === 'flop') && c.stun <= 0;
  const eating = c.mode === 'eat';
  /* At a bowl the cat stands on the road side of it, facing it, so the bowl
     and how much is left in it stay in view. */
  const side = c.at !== null ? g.houses[c.at].side : 0;
  ctx.save(); ctx.translate(x - side * 46, y + (side ? 4 : 30));
  if (c.stun > 0) ctx.translate(Math.sin(now * 60) * 4, 0);
  ctx.scale(side || c.face, 1);
  ctx.fillStyle = '#1a1420'; ctx.strokeStyle = '#f1a94e'; ctx.lineWidth = 4;
  if (posed) {
    /* flopped on its side, one paw in the air: nothing to see here */
    const k = c.mode === 'flop' ? 1 - clamp(c.flopT / g.tune.flop, 0, 1) : 1;
    ctx.rotate(-0.25 * k);
    ctx.beginPath(); ctx.ellipse(0, 6, 34, 17 + 3 * k, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(30, -4, 15, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(22, -16); ctx.lineTo(25, -28); ctx.lineTo(32, -18); ctx.moveTo(34, -18); ctx.lineTo(41, -27); ctx.lineTo(42, -13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(10, -24 - 4 * Math.sin(now * 5) * k); ctx.stroke();           // the paw
    ctx.beginPath(); ctx.moveTo(-32, 6); ctx.quadraticCurveTo(-52, 0, -48, -16 + 5 * Math.sin(now * 3)); ctx.stroke();
  } else {
    const bob = eating ? Math.sin(now * (14 + 8 * R.mult(g))) * 4 : c.mode === 'walk' ? Math.sin(now * 16) * 2 : 0;
    ctx.beginPath(); ctx.ellipse(0, 0, 24, 19, 0, 0, 7); ctx.fill(); ctx.stroke();
    const hx = eating ? 20 : 14, hy = eating ? -2 + bob : -22 + bob;
    ctx.beginPath(); ctx.arc(hx, hy, 15, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - 12, hy - 9); ctx.lineTo(hx - 9, hy - 23); ctx.lineTo(hx - 2, hy - 13); ctx.moveTo(hx + 2, hy - 13); ctx.lineTo(hx + 9, hy - 23); ctx.lineTo(hx + 12, hy - 9); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-22, 2); ctx.quadraticCurveTo(-44, -4, -38, -26 + (c.stun > 0 ? -8 : 0)); ctx.stroke();
  }
  ctx.restore();
  /* Guilty or innocent, said outright beside the cat: the pose alone was too
     easy to miss under a thumb. Red while it could be caught, an amber ring
     filling while it flops (still guilty), green with a halo once it is safe. */
  if (c.at !== null && c.stun <= 0 && R.open(g.houses[c.at])) {
    const bx = x - side * 104, by = y - 40;
    const flop = c.mode === 'flop', bad = R.guilty(g);
    ctx.fillStyle = bad ? (flop ? '#7a5a1e' : '#b8402f') : '#2f8a4a';
    ctx.strokeStyle = '#120d1c'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(bx, by, 26, 0, 7); ctx.fill(); ctx.stroke();
    if (flop) {
      ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(bx, by, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - clamp(c.flopT / g.tune.flop, 0, 1))); ctx.stroke();
    }
    if (bad) text('!', bx, by + 2, 36, '#ffe9c9', 'center', 800);
    else {
      /* a halo */
      ctx.strokeStyle = '#ffe9a0'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(bx, by - 2, 14, 6, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = '#ffe9c9'; ctx.beginPath(); ctx.arc(bx, by + 12, 4, 0, 7); ctx.fill();
    }
    text(bad ? (flop ? '' : 'GUILTY') : 'INNOCENT', bx, by + 44, 18, bad ? '#ff9a85' : '#9be08a', 'center', 800);
  }
  if (eating) {
    const m = R.mult(g);
    text('×' + m.toFixed(1), x, y - 34, 30 + 6 * m, m > 2.4 ? '#ff9a5a' : '#ffe08a', 'center', 800);
  }
}

function drawHud() {
  const T = g.tune, frac = clamp(g.clock / T.clock, 0, 1), low = g.clock < 10;
  text('HOME IN', DW / 2, 34, 22, 'rgba(255,233,201,.6)');
  text(Math.ceil(g.clock) + 's', DW / 2, 78, 58, low ? '#ff8a6b' : '#ffe9c9', 'center', 800);
  ctx.fillStyle = 'rgba(255,233,201,.12)'; rr(60, 118, DW - 120, 12, 6); ctx.fill();
  ctx.fillStyle = low ? '#ff8a6b' : '#ffd36b'; rr(60, 118, Math.max(12, (DW - 120) * frac), 12, 6); ctx.fill();
  text(String(Math.round(g.score)), 40, 60, 44, '#ffe9c9', 'left', 800);
  const bowls = g.houses.filter(h => h.bowlAt);
  bowls.forEach((h, i) => {
    const x = DW - 44 - (bowls.length - 1 - i) * 40;
    ctx.fillStyle = h.cleared ? '#9be08a' : h.gone ? '#ff8a6b' : 'rgba(255,233,201,.25)';
    ctx.beginPath(); ctx.arc(x, 60, 13, 0, 7); ctx.fill();
  });
  /* the one instruction, until it has plainly been understood */
  const y = DH - L.footer / 2;
  text('TAP a bowl to go there  \u00b7  HOLD anywhere to eat', DW / 2, y - 18, 25, 'rgba(255,233,201,.7)');
  text(g.tune.innocent === 'tap2' ? 'DOUBLE TAP to act innocent' : 'LET GO to act innocent', DW / 2, y + 18, 25, 'rgba(255,233,201,.7)');
}

function drawFloaters() {
  for (const f of floaters) {
    const k = f.t / f.life;
    ctx.globalAlpha = clamp(1.6 - 1.6 * k, 0, 1);
    text(f.s, f.x, f.y - 50 * k, f.size, f.col, 'center', 800);
  }
  ctx.globalAlpha = 1;
}

function card(lines) {
  ctx.fillStyle = 'rgba(13,9,24,.78)'; ctx.fillRect(0, 0, DW, DH);
  let y = DH / 2 - (lines.length - 1) * 34;
  for (const [s, size, col] of lines) { text(s, DW / 2, y, size, col, 'center', 800); y += size + 26; }
}

function draw() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * 16 * shake, (Math.random() - 0.5) * 16 * shake);
  drawStreet();
  g.houses.forEach(drawSight);
  g.houses.forEach(drawHouse);
  drawRing();
  g.houses.forEach(h => h.bowlAt && drawBowl(h));
  drawStake();
  drawCat();
  drawFloaters();
  ctx.restore();
  drawHud();
  if (!started) {
    card([['PURR & GULP', 64, '#ffd36b'], ['a prototype', 26, 'rgba(255,233,201,.6)'],
      ['Tap a bowl to go to it.', 32, '#ffe9c9'], ['Then hold anywhere to eat.', 32, '#ffe9c9'], ['The longer you hold, the faster', 28, 'rgba(255,233,201,.8)'],
      ['and the louder.', 28, 'rgba(255,233,201,.8)'],
      [g.tune.innocent === 'tap2' ? 'Window stirs? Double tap: act innocent.' : 'Window stirs? Let go: act innocent.', 30, '#ffe9c9'],
      ['Seen eating next door? That neighbour', 26, 'rgba(255,233,201,.8)'], ['stops feeding you. Charm them ' + g.tune.forgive + ' times', 26, 'rgba(255,233,201,.8)'], ['and the bowl comes back.', 26, 'rgba(255,233,201,.8)'],
      ['TAP TO START', 40, '#ffd36b']]);
  } else if (g.scene === 'over') {
    const got = g.houses.filter(h => h.cleared).length, n = g.houses.filter(h => h.bowlAt).length;
    const head = g.ending === 'cleared' ? 'CLEAN SWEEP' : g.ending === 'done' ? 'STREET’S DONE' : 'CALLED HOME';
    card([[head, 62, '#ffd36b'], [String(g.score), 96, '#ffe9c9'],
      [newBest ? 'NEW BEST' : 'best ' + best, 28, newBest ? '#9be08a' : 'rgba(255,233,201,.6)'],
      [got + ' of ' + n + ' bowls  ·  fooled ' + g.fooled + '  ·  caught ' + g.caught, 28, 'rgba(255,233,201,.85)'],
      [g.timeBonus ? '+' + g.timeBonus + ' for the time left' : ' ', 26, 'rgba(255,233,201,.6)'],
      ['TAP TO GO AGAIN', 38, '#ffd36b']]);
  }
  if (DEBUG) {
    ctx.textAlign = 'left'; ctx.font = '500 18px monospace'; ctx.fillStyle = 'rgba(160,255,200,.85)';
    const T = g.tune;
    [`clock ${T.clock} food ${T.food} ramp ${T.ramp} max ${T.maxMult}`,
     `ring +${T.ringGrow}/s max ${T.ringMax}  telegraph ${T.telegraph} look ${T.look}`,
     `flop ${T.flop} calm ${T.calm} gap ${T.gap} innocent ${T.innocent}`,
     `cat ${g.cat.mode} at ${g.cat.at} ring ${g.ring.toFixed(2)}  ` + g.houses.map(h => h.state[0] + h.t.toFixed(1)).join(' ')]
      .forEach((s, i) => ctx.fillText(s, 12, DH - 190 + i * 22));
  }
}

/* ---------- events ---------- */
function float(s, wx, wy, col, size) { floaters.push({ s, x: sx(wx), y: sy(wy) - 60, col, size: size || 34, t: 0, life: 1.3 }); }
function handleEvents() {
  for (const e of R.drainEvents(g)) {
    const h = e.h != null ? g.houses[e.h] : null;
    if (e.type === 'stir') Sfx.stir();
    else if (e.type === 'look') Sfx.look();
    else if (e.type === 'caught') {
      /* h is the bowl that was lost: the witness's own, unless they had
         none left and told the owner. Say which, where it happened. */
      Sfx.caught(); shake = 1;
      float(e.told ? 'THEY TOLD ON YOU!' : 'NO MORE FOR YOU!', h.bowlAt.x, h.bowlAt.y, '#ff8a6b', 38);
      blame = { by: e.by, lost: e.h, t: 0 };
    }
    else if (e.type === 'fooled') { Sfx.fooled(); const b = g.houses[e.bowl]; float('FOOLED +' + g.tune.fooledBonus + (g.tune.fooledTime ? '  +' + g.tune.fooledTime + 's' : ''), b.bowlAt.x, b.bowlAt.y, '#9be08a'); }
    else if (e.type === 'charm') float('\u2665 ' + e.n + ' of ' + g.tune.forgive, h.bowlAt.x, h.bowlAt.y, '#ff9ab0');
    else if (e.type === 'forgiven') { Sfx.clear(); float('BOWL\u2019S BACK OUT!', h.bowlAt.x, h.bowlAt.y, '#9be08a', 38); }
    else if (e.type === 'clear') { Sfx.clear(); float('ALL GONE +' + g.tune.clearBonus, h.bowlAt.x, h.bowlAt.y, '#ffd36b'); }
    else if (e.type === 'over') {
      overAt = now;
      if (e.ending === 'cleared') Sfx.sweep(); else Sfx.call();
      if (g.score > best) { best = g.score; newBest = true; try { localStorage.setItem('bbproto.best', String(best)); } catch (err) {} }
    }
  }
}

/* ---------- the loop ---------- */
const STEP = 1 / 120;
function tick(dt) {
  now += dt;
  if (started) R.update(g, dt);
  handleEvents();
  for (const f of floaters) f.t += dt;
  floaters = floaters.filter(f => f.t < f.life);
  shake = Math.max(0, shake - dt * 3);
  if (blame && (blame.t += dt) > 1.4) blame = null;
  if (g.cat.mode === 'eat') {
    crunchT -= dt;
    if (crunchT <= 0) { Sfx.crunch(R.mult(g)); crunchT = 0.28 / R.mult(g); }
  }
}
function advance(secs) { for (let i = 0, n = Math.round(secs / STEP); i < n; i++) tick(STEP); draw(); }
let last = 0, acc = 0;
function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000 || 0); last = t; acc += dt;
  while (acc >= STEP) { tick(STEP); acc -= STEP; }
  draw();
  requestAnimationFrame(frame);
}

/* ---------- input ---------- */
function toDesign(ev) {
  const r = cv.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / r.width * DW, y: (ev.clientY - r.top) / r.height * DH };
}
function onDown(ev) {
  ev.preventDefault(); Sfx.boot();
  try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
  if (!started) { started = true; return; }
  if (g.scene === 'over') { if (now - overAt > 0.8) { newRound(); started = true; } return; }
  /* The second tap of a double tap is the pose, wherever it lands. */
  if (g.tune.innocent === 'tap2' && now - lastUp < 0.3 && (g.cat.mode === 'guilty' || g.cat.mode === 'eat')) { R.actInnocent(g); return; }
  const p = toDesign(ev);
  const h = g.houses.find(h => h.bowlAt && inside(p, bowlHit(h)));
  /* The first phone playtest: a thumb held on the bowl covers the bowl, the
     cat and the badge. So the bowl is only where you TAP to send the cat;
     once it is at a bowl, or on its way to one, a hold ANYWHERE eats there,
     and the thumb can rest at the bottom of the screen. */
  const c = g.cat;
  let dest = c.at !== null ? c.at : c.target ? c.target.house : null;
  if (dest !== null && !R.open(g.houses[dest])) dest = null;
  press = null;
  if (h && h.id !== dest) R.holdStart(g, h.id);
  else if (dest !== null) {
    R.holdStart(g, dest);
    /* ...which leaves a quick tap on the road meaning what it always did:
       walk there. Told apart when the finger comes up. */
    if (!h) press = { t: now, x: p.x / DW, y: (p.y - L.top) / L.rowH };
  } else R.tapRoad(g, p.x / DW, (p.y - L.top) / L.rowH);
}
const TAP = 0.22;             // a press shorter than this was a tap, not a hold
function onUp(ev) {
  ev.preventDefault(); lastUp = now;
  if (!started || g.scene !== 'play') return;
  R.holdEnd(g);
  if (press && now - press.t < TAP) R.tapRoad(g, press.x, press.y);
  press = null;
}
cv.addEventListener('pointerdown', onDown);
cv.addEventListener('pointerup', onUp);
cv.addEventListener('pointercancel', onUp);
cv.addEventListener('contextmenu', ev => ev.preventDefault());
/* Resizing the canvas wipes it. With the timer running the next frame paints
   it again; under ?manual nothing would, and the page sat blank. */
window.addEventListener('resize', () => { fit(); if (MANUAL) draw(); });

fit(); newRound();
if (DEBUG) window.__pp = { get g() { return g; }, R, L, advance, bowlHit, start() { started = true; } };
if (MANUAL) draw(); else requestAnimationFrame(frame);
})();
