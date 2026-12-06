/*
 * PURR & GULP -- the rules of the pivot prototype. Not the live game: nothing
 * in src/ loads this, and it loads only src/core.js, for the things a street
 * already is (its description, its checks, its walkable ground).
 *
 * What it is trying out, from the pivot plan:
 *   - eating happens on the street, by HOLDING a finger on the bowl. The
 *     longer the unbroken hold the faster the cat eats and the further the
 *     noise of it carries (g.ring).
 *   - a window warns for a fixed TUNE.telegraph before anyone looks out.
 *   - "act innocent": a cat that is flopped by the bowl when the look lands
 *     fools the neighbour. One still chewing, or still on its way down into
 *     the pose (TUNE.flop), is caught and the neighbour who saw it takes
 *     their own bowl indoors.
 *   - one clock. Being seen eating costs one bowl -- the witness's own --
 *     and nothing else.
 *
 * Like src/core.js this has no canvas, DOM, audio or timers: the page drives
 * it with update(g, dt) and the tap/hold calls, reads state to draw, and
 * drains g.events for sound.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../src/core.js'));
  else root.PurrRules = factory(root.BowlCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
'use strict';

/* Every number worth arguing about, in one place, so the page can override
   any of them from the address bar and a tuning session is a reload. */
const TUNE = {
  clock: 60,         // seconds until the owner calls the cat home
  food: 20,          // what one bowl holds
  eatRate: 1,        // food a second at 1x
  maxMult: 3,        // how fast a long unbroken hold gets
  ramp: 4,           // seconds of holding to reach it
  ringGrow: 0.5,     // rows a second the noise spreads while holding
  ringMax: 2.6,      // rows
  ringFade: 3,       // rows a second it dies away once the cat stops
  telegraph: 1.5,    // seconds a window warns before the look
  look: 1.2,         // seconds a neighbour looks out for
  flop: 0.35,        // seconds from letting go to looking innocent
  calm: 5,           // seconds a fooled neighbour stays reassured
  rest: 1.5,         // seconds any neighbour is deaf after a look
  gap: [5, 11],      // seconds between a house stirring of its own accord
  grace: 3,          // nobody stirs unprompted in the first seconds
  stun: 0.7,         // seconds the cat is frozen after being caught
  perFood: 10,       // points for a unit of food, times the multiplier
  clearBonus: 25,
  fooledBonus: 15,
  /* Seconds a fooled neighbour buys. The first phone playtest ran out of
     clock with bowls still out, and fooling is the one thing in the round
     that takes timing -- so it is what pays for more round. Never past the
     clock's starting length, or the bar stops meaning anything. */
  fooledTime: 2,
  forgive: 3,        // times a neighbour must be charmed to put their bowl back out (0: never)
  timeBonus: 5,      // points per second left when the street is emptied
  /* 'release': letting go of the bowl is acting innocent.
     'tap2': letting go only stops the eating -- a cat stood over a bowl with
     its face wet is still guilty -- and the pose needs actInnocent(). */
  innocent: 'release',
};

/* The block the loop is first tried on: three houses that can all see each
   other, so every bowl has two windows on it and there is nowhere to learn
   the wrong lesson. A normal street description -- validateStreet passes it
   and the generator in tools/street-gen.js makes the same shape. The dog and
   the fox are there because a street must say where they go; this prototype
   has neither. */
const BLOCK3 = {
  name: 'Three Doors', rows: 2, roadX: 0.5,
  walk: { x: [0.29, 0.71], y: [0.2, 1.8] }, catStart: { x: 0.5, y: 1 },
  houses: [
    { name: 'Mrs Pym',   col: 0, row: 0, side: -1, bowl: { x: 0.29, y: 0.5 }, neighbours: [1, 2] },
    { name: 'The Okos',  col: 0, row: 1, side: -1, bowl: { x: 0.29, y: 1.5 }, neighbours: [0, 2] },
    { name: 'Mr Finch',  col: 1, row: 0, side: 1,  bowl: { x: 0.71, y: 0.5 }, neighbours: [0, 1] },
  ],
  dog: { x: 0.5, ends: [-0.6, 2.6], overrun: 0.2 },
  fox: { x: 0.5, ends: [-0.6, 2.6], patrol: { y: [0.3, 1.7], speed: 0.3 } },
};

const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const rand = (g, a, b) => a + g.rng() * (b - a);
const emit = (g, type, data) => g.events.push(Object.assign({ type }, data));

/* opts: street (default BLOCK3), rng (seeded in tests), tune (overrides),
   xRows -- how many rows wide the street is drawn, so that the ring the
   rules measure is the circle the page paints. */
function create(opts) {
  opts = opts || {};
  const street = opts.street || BLOCK3;
  const bad = C.validateStreet(street);
  if (bad.length) throw new Error('invalid street: ' + bad.join('; '));
  const tune = Object.assign({}, TUNE, opts.tune);
  const g = {
    street, tune, rng: opts.rng || Math.random,
    routes: C.buildRoutes(street),
    xRows: opts.xRows || 2.2,
    scene: 'play', ending: null,
    clock: tune.clock, elapsed: 0, score: 0, timeBonus: 0,
    fooled: 0, caught: 0, forgiven: 0,
    ring: 0, events: [],
    /* mode: walk | idle | eat | flop | guilty. `at` is the house whose bowl
       the cat is standing at, or null. `want` is a bowl the finger is still
       held on while the cat walks to it: it starts eating as it arrives. */
    cat: { x: street.catStart.x, y: street.catStart.y, face: 1, target: null,
           mode: 'idle', at: null, want: null, hold: 0, flopT: 0, stun: 0 },
    houses: [],
  };
  g.houses = street.houses.map((d, id) => ({
    id, name: d.name, side: d.side, row: d.row,
    neighbours: d.neighbours.slice(),
    bowlAt: d.bowl ? { x: d.bowl.x, y: d.bowl.y } : null,
    /* Where the noise has to reach: the front of the house, a little back
       from its bowl. */
    ear: d.bowl ? { x: d.bowl.x + d.side * 0.1, y: d.row + 0.5 } : null,
    food: d.bowl ? tune.food : 0,
    gone: false,             // caught here: the bowl went indoors
    cleared: false,          // eaten to the bottom
    /* idle -> stir (the warning) -> watch -> calm (deaf) -> idle */
    state: 'idle', t: tune.grace + rand(g, tune.gap[0], tune.gap[1]),
    heard: false,            // this stir was the cat's own noise
    sawEating: false,        // the cat was at it during this stir or look
    smile: 0,
    charm: 0,                // times fooled since taking the bowl in
  }));
  return g;
}

const open = h => !!h.bowlAt && !h.gone && !h.cleared;
const mult = g => g.cat.mode === 'eat'
  ? 1 + (g.tune.maxMult - 1) * Math.min(1, g.cat.hold / g.tune.ramp) : 1;
/* Can house w see the bowl at house h? The street's own sight lines. */
const sees = (w, h) => h.neighbours.includes(w.id);
/* Is the cat doing something it should not be seen doing? */
const guilty = g => g.cat.at !== null && (g.cat.mode === 'eat' || g.cat.mode === 'flop' || g.cat.mode === 'guilty');

function stopEating(g) {
  const c = g.cat;
  if (c.mode === 'eat' || c.mode === 'flop' || c.mode === 'guilty') c.mode = 'idle';
  c.hold = 0; c.want = null;
}

function walkTo(g, x, y, house) {
  const c = g.cat;
  if (g.scene !== 'play' || c.stun > 0) return;
  stopEating(g);
  c.at = null; c.mode = 'walk';
  c.target = { x, y, house };
}

function tapHouse(g, id) {
  const h = g.houses[id];
  if (!h || !h.bowlAt) return;
  if (g.cat.at === id) return;             // already there: a tap is not a bite
  walkTo(g, h.bowlAt.x, h.bowlAt.y, id);
}

function tapRoad(g, x, y) {
  const p = C.clampToPaths(g.routes, x, y);
  walkTo(g, p.x, p.y, null);
}

function beginEating(g, h) {
  const c = g.cat;
  if (!open(h)) return;
  c.mode = 'eat'; c.hold = 0;
  emit(g, 'eat', { h: h.id });
}

/* A finger went down on a bowl. At that bowl: eat. Anywhere else: walk
   there, and eat on arrival if the finger is still down. */
function holdStart(g, id) {
  const c = g.cat, h = g.houses[id];
  if (g.scene !== 'play' || c.stun > 0 || !h || !h.bowlAt) return;
  if (c.at === id) { if (c.mode !== 'eat') beginEating(g, h); return; }
  tapHouse(g, id);
  c.want = id;
}

function holdEnd(g) {
  const c = g.cat;
  c.want = null;
  if (c.mode !== 'eat') return;
  c.hold = 0;
  if (g.tune.innocent === 'tap2') { c.mode = 'guilty'; return; }
  c.mode = 'flop'; c.flopT = g.tune.flop;
}

/* The pose as a move of its own (TUNE.innocent 'tap2'). Harmless otherwise. */
function actInnocent(g) {
  const c = g.cat;
  if (c.mode === 'eat' || c.mode === 'guilty') { c.hold = 0; c.mode = 'flop'; c.flopT = g.tune.flop; }
}

function updateCat(g, dt) {
  const c = g.cat;
  if (c.stun > 0) { c.stun = Math.max(0, c.stun - dt); return; }
  if (c.mode === 'flop') {
    c.flopT -= dt;
    if (c.flopT <= 0) { c.mode = 'idle'; emit(g, 'pose', { h: c.at }); }
  }
  if (!c.target) return;
  const wp = C.routeNext(g.routes, c.x, c.y, c.target.x, c.target.y);
  const tx = wp ? wp.x : c.target.x, ty = wp ? wp.y : c.target.y;
  const d = dist(c.x, c.y, tx, ty);
  const step = C.CAT_SPEED * (g.street.pace || 1) * dt;
  if (Math.abs(tx - c.x) > 0.01) c.face = tx > c.x ? 1 : -1;
  if (d > step) { c.x += (tx - c.x) / d * step; c.y += (ty - c.y) / d * step; return; }
  c.x = tx; c.y = ty;
  if (wp) return;
  const hid = c.target.house;
  c.target = null; c.mode = 'idle'; c.at = hid;
  if (hid !== null && c.want === hid) beginEating(g, g.houses[hid]);
  c.want = null;
}

function updateEating(g, dt) {
  const c = g.cat, T = g.tune;
  if (c.mode !== 'eat') { g.ring = Math.max(0, g.ring - T.ringFade * dt); return; }
  const h = g.houses[c.at];
  const m = mult(g);
  const bite = Math.min(h.food, T.eatRate * m * dt);
  h.food -= bite;
  g.score += bite * T.perFood * m;
  c.hold += dt;
  g.ring = Math.min(T.ringMax, g.ring + T.ringGrow * dt);
  if (h.food <= 1e-9) {
    h.food = 0; h.cleared = true;
    g.score += T.clearBonus;
    emit(g, 'clear', { h: h.id });
    c.mode = 'idle'; c.hold = 0;
  }
}

/* How far the cat's noise has to carry to reach a house, in rows. */
function earDist(g, h) {
  return Math.hypot((h.ear.x - g.cat.x) * g.xRows, h.ear.y - g.cat.y);
}

/* Every neighbour thinks they are the one feeding this cat. The one who sees
   it eating at somebody else's door is the one who stops putting food out:
   the WITNESS takes their own bowl in, not the bowl being eaten. A witness
   with no bowl left to withhold (eaten already, or taken in) tells the owner
   instead, and then it is the bowl under the cat's nose that goes -- without
   that, the last bowl on the street could be eaten in full view. */
function getCaught(g, by) {
  const c = g.cat, at = g.houses[c.at];
  const h = open(by) ? by : at;
  /* What was left in it is kept: a neighbour who comes round puts the same
     bowl back out. */
  h.gone = true; h.charm = 0;
  g.caught++;
  c.mode = 'idle'; c.hold = 0; c.want = null; c.stun = g.tune.stun;
  g.ring = 0;
  for (const w of g.houses) w.sawEating = false;
  emit(g, 'caught', { h: h.id, by: by.id, at: at.id, told: h !== by });
}

function updateHouses(g, dt) {
  const T = g.tune, c = g.cat;
  const bowl = c.at !== null ? g.houses[c.at] : null;
  for (const h of g.houses) {
    if (!h.ear) continue;
    h.smile = Math.max(0, h.smile - dt);
    const watching = bowl && sees(h, bowl);
    if (h.state === 'idle') {
      h.t -= dt;
      /* Only a house that can see the bowl is woken by the eating at it. The
         bowl's own house is nearest and would always stir first, and a window
         that lights up and cannot catch you teaches the wrong thing. */
      const hears = c.mode === 'eat' && watching && g.ring >= earDist(g, h);
      if (hears || h.t <= 0) {
        h.state = 'stir'; h.t = T.telegraph;
        h.heard = hears; h.sawEating = false;
        emit(g, 'stir', { h: h.id, heard: hears });
      }
    } else if (h.state === 'stir') {
      if (watching && guilty(g)) h.sawEating = true;
      h.t -= dt;
      if (h.t <= 0) { h.state = 'watch'; h.t = T.look; emit(g, 'look', { h: h.id }); }
    } else if (h.state === 'calm') {
      h.t -= dt;
      if (h.t <= 0) { h.state = 'idle'; h.t = rand(g, T.gap[0], T.gap[1]); }
    }
    /* Not an else: a look that begins this tick sees this tick. */
    if (h.state === 'watch') {
      if (watching && guilty(g) && c.stun <= 0) {
        getCaught(g, h);
        h.state = 'calm'; h.t = T.rest;
        continue;
      }
      h.t -= dt;
      if (h.t <= 0) {
        /* Fooled only counts if there was something to be fooled about: a
           cat that was at the bowl while this window was coming open, and is
           lying beside it now. Otherwise sitting by a bowl would farm it. */
        const fooledNow = h.sawEating && watching && open(bowl);
        if (fooledNow) {
          g.fooled++; g.score += T.fooledBonus; h.smile = 1.2;
          g.clock = Math.min(T.clock, g.clock + T.fooledTime);
          emit(g, 'fooled', { h: h.id, bowl: c.at });
          /* A neighbour who took their bowl in can be won back: every time
             they look out and find the cat being adorable instead of eating
             next door counts, and at TUNE.forgive the bowl comes out again. */
          if (h.gone && T.forgive > 0) {
            h.charm++;
            if (h.charm >= T.forgive) { h.gone = false; h.charm = 0; g.forgiven++; emit(g, 'forgiven', { h: h.id }); }
            else emit(g, 'charm', { h: h.id, n: h.charm });
          }
        }
        h.state = 'calm'; h.t = fooledNow ? T.calm : T.rest;
      }
    }
  }
}

function endRound(g, ending) {
  g.scene = 'over'; g.ending = ending;
  stopEating(g); g.cat.target = null; g.ring = 0;
  if (ending !== 'owner') {
    g.timeBonus = Math.round(g.clock * g.tune.timeBonus);
    g.score += g.timeBonus;
  }
  g.score = Math.round(g.score);
  emit(g, 'over', { ending });
}

function update(g, dt) {
  if (g.scene !== 'play') return;
  g.elapsed += dt;
  g.clock -= dt;
  updateCat(g, dt);
  updateEating(g, dt);
  updateHouses(g, dt);
  const bowls = g.houses.filter(h => h.bowlAt);
  if (bowls.every(h => h.gone || h.cleared)) {
    /* Wait out the stun so the last catch gets its beat before the card. */
    if (g.cat.stun <= 0) endRound(g, bowls.some(h => h.gone) ? 'done' : 'cleared');
  } else if (g.clock <= 0) { g.clock = 0; endRound(g, 'owner'); }
}

function drainEvents(g) { const e = g.events; g.events = []; return e; }

/* A seeded generator, the same one tools/street-gen.js uses, so a test or a
   daily seed replays a round exactly. */
const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const mulberry = a => () => {
  a |= 0; a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const seeded = seed => mulberry(hash(seed));

return {
  TUNE, BLOCK3, create, update, drainEvents,
  tapHouse, tapRoad, holdStart, holdEnd, actInnocent,
  mult, sees, guilty, open, earDist, seeded,
};
});
