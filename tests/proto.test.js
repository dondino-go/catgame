/*
 * The pivot prototype's rules (proto/rules.js): hold to eat, the noise ring,
 * the fixed telegraph, acting innocent, and the one clock. Nothing here
 * touches the live game.
 *
 * `node tests/proto.test.js --bots` also prints what three kinds of player
 * get out of a round. Those numbers set starting values only: a bot reads
 * every window at once and lets go on the exact frame, so it says whether a
 * round is possible, not whether it is fun.
 */
require('./harness');
const P = require('../proto/rules.js');

const DT = 1 / 120;
const step = (g, secs) => { for (let i = 0, n = Math.round(secs / DT); i < n; i++) P.update(g, DT); };
/* A street where nothing happens unless the test makes it: no house stirs
   of its own accord for an hour. */
const quiet = tune => P.create({ rng: P.seeded('quiet'), tune: Object.assign({ gap: [3600, 3600] }, tune) });
/* Walk to bowl 0 and stand there. */
const atBowl = (g, id) => { P.tapHouse(g, id); for (let i = 0; i < 2000 && g.cat.at !== id; i++) P.update(g, DT); };
const types = g => P.drainEvents(g).map(e => e.type);

console.log('walking and holding');
{
  const g = quiet();
  atBowl(g, 0);
  ok(g.cat.at === 0 && g.cat.mode === 'idle', 'a tap on a bowl walks the cat to it and it only stands there');
  const food = g.houses[0].food;
  step(g, 1);
  ok(g.houses[0].food === food && g.score === 0, 'standing at a bowl eats nothing');
  P.holdStart(g, 0);
  ok(g.cat.mode === 'eat', 'a hold on the bowl the cat is at starts it eating');
  step(g, 0.5);
  ok(g.houses[0].food < food && g.score > 0, 'holding eats and scores');
}
{
  const g = quiet();
  P.holdStart(g, 2);
  ok(g.cat.mode === 'walk', 'a hold on a far bowl walks there first');
  for (let i = 0; i < 2000 && g.cat.at !== 2; i++) P.update(g, DT);
  ok(g.cat.mode === 'eat', 'and eats on arrival if the finger is still down');
  const h = quiet();
  P.holdStart(h, 2); step(h, 0.1); P.holdEnd(h);
  for (let i = 0; i < 2000 && h.cat.at !== 2; i++) P.update(h, DT);
  ok(h.cat.mode === 'idle', 'but only stands there if the finger came up on the way');
}

console.log('\ngreed: the multiplier and the ring');
{
  const g = quiet({ food: 1000 });
  atBowl(g, 0); P.holdStart(g, 0);
  step(g, 0.2); const m1 = P.mult(g), r1 = g.ring;
  step(g, 2);   const m2 = P.mult(g), r2 = g.ring;
  ok(m2 > m1 && r2 > r1, 'the longer the hold, the faster the eating and the wider the noise');
  const q = quiet({ food: 1000, ringMax: 0.5 });   // too quiet to wake anyone
  atBowl(q, 0); P.holdStart(q, 0); step(q, 10);
  ok(Math.abs(P.mult(q) - q.tune.maxMult) < 1e-9 && q.ring === q.tune.ringMax, 'both stop at their caps');
  ok(q.houses.every(h => h.state === 'idle'), 'a ring that reaches no window wakes nobody');
  P.holdEnd(g);
  ok(P.mult(g) === 1, 'letting go throws the multiplier away');
  step(g, 2);
  ok(g.ring === 0, 'and the noise dies down');
}

console.log('\nthe telegraph');
{
  /* Stand the neighbours off so far apart in hearing that only the ring
     decides: house 1 is one row from bowl 0. */
  const g = quiet({ food: 1000 });
  atBowl(g, 0); P.holdStart(g, 0);
  P.drainEvents(g);
  let stirAt = null, lookAt = null, who = null;
  for (let i = 0; i < 120 * 20 && lookAt === null; i++) {
    P.update(g, DT);
    for (const e of P.drainEvents(g)) {
      if (e.type === 'stir' && stirAt === null) { stirAt = g.elapsed; who = e.h; ok(e.heard, 'a house the ring reaches stirs, and says it heard'); }
      if (e.type === 'look' && e.h === who) lookAt = g.elapsed;
      if (e.type === 'stir' && stirAt !== null && e.h === who) {
        ok(Math.abs(g.ring - P.earDist(g, g.houses[who])) < 0.02, 'it stirs as the ring arrives, not before');
      }
    }
    if (stirAt !== null && lookAt === null && g.cat.mode === 'eat') P.holdEnd(g);
  }
  ok(lookAt !== null && Math.abs(lookAt - stirAt - g.tune.telegraph) < 2 * DT,
     'the look comes exactly TUNE.telegraph after the warning (' + (lookAt - stirAt).toFixed(3) + 's)');
}

console.log('\nacting innocent');
/* Bring house 1 to the brink: eating at bowl 0 until it stirs. */
const untilStir = (g) => {
  atBowl(g, 0); P.holdStart(g, 0); P.drainEvents(g);
  for (let i = 0; i < 120 * 30; i++) {
    P.update(g, DT);
    const e = P.drainEvents(g).find(e => e.type === 'stir');
    if (e) return e.h;
  }
  return null;
};
{
  const g = quiet({ food: 1000 });
  const w = untilStir(g);
  step(g, g.tune.telegraph - 0.6);
  P.holdEnd(g);                                   // 0.6s to spare, flop is 0.35
  step(g, 0.6 + g.tune.look + 0.1);
  const ev = types(g);
  ok(ev.includes('fooled') && !ev.includes('caught'), 'let go in time: the neighbour is fooled');
  ok(g.fooled === 1 && !g.houses[0].gone && g.houses[0].food > 0, 'and the bowl is still there');
  ok(g.houses[w].state === 'calm' && g.houses[w].t > g.tune.rest, 'a fooled neighbour stays reassured for a while');
  const g2 = quiet({ food: 1000, fooledTime: 0 }), g3 = quiet({ food: 1000, fooledTime: 4 });
  for (const q of [g2, g3]) { untilStir(q); step(q, q.tune.telegraph - 0.6); P.holdEnd(q); step(q, 0.6 + q.tune.look + 0.1); }
  ok(g3.fooled > 0 && Math.abs((g3.clock - g2.clock) - 4 * g3.fooled) < 1e-6, 'and each one fooled buys TUNE.fooledTime on the clock');
  const full = quiet({ food: 1000, fooledTime: 500 });
  untilStir(full); step(full, full.tune.telegraph - 0.6); P.holdEnd(full); step(full, 0.6 + full.tune.look + 0.1);
  ok(full.clock <= full.tune.clock, 'but never past the clock it started with');
}
{
  const g = quiet({ food: 1000 });
  const w = untilStir(g);
  step(g, g.tune.telegraph - 0.1);
  P.holdEnd(g);                                   // 0.1s to spare: still on the way down
  step(g, 0.3);
  ok(types(g).includes('caught') && g.houses[w].gone, 'let go too late, mid-flop: caught, and the neighbour who saw takes their own bowl in');
  ok(!g.houses[0].gone && g.houses[0].food > 0, 'the bowl the cat was eating from stays out');
}
{
  const g = quiet({ food: 1000 });
  const w = untilStir(g);
  step(g, g.tune.telegraph + 0.1);
  ok(g.houses[w].gone && g.caught === 1, 'never let go: caught');
  ok(g.cat.stun > 0, 'and the cat is frozen for the beat');
  step(g, g.tune.stun + 0.1);
  const s = g.score;
  P.holdStart(g, w); step(g, 4);
  ok(g.cat.at === w && g.score === s, 'a bowl that went indoors feeds nobody');
  ok(!g.houses[0].gone && !g.houses[3 - w].gone && g.houses[3 - w].food === g.tune.food, 'being caught costs the witness\'s bowl and no other');
  ok(g.scene === 'play', 'and does not end the round');
}
{
  const g = quiet({ food: 1000 });
  const w = untilStir(g);
  step(g, g.tune.telegraph - 0.6);
  P.holdEnd(g);
  step(g, 0.6 + 0.2);                             // posed, the look has begun
  P.holdStart(g, 0);
  step(g, 0.05);
  ok(g.houses[w].gone, 'going back to the bowl while the window is still open is caught');
}
{
  /* A witness with nothing left to withhold tells the owner instead. */
  const g = quiet({ food: 1000 });
  g.houses[1].cleared = true; g.houses[2].gone = true;
  untilStir(g);
  step(g, g.tune.telegraph + 0.1);
  const e = P.drainEvents(g).find(e => e.type === 'caught');
  ok(g.houses[0].gone && e && e.told, 'seen by a neighbour with no bowl left: they tell, and the bowl being eaten goes');
  ok(g.cat.mode === 'idle', 'and the eating stops');
}
{
  /* Sitting by a bowl nobody caught you at earns nothing. */
  const g = P.create({ rng: P.seeded('sit'), tune: { gap: [1, 2], grace: 0 } });
  atBowl(g, 0);
  step(g, 20);
  ok(g.fooled === 0 && g.score === 0, 'a cat that never ate cannot farm the fooled bonus by sitting there');
}
{
  const g = quiet({ food: 1000, innocent: 'tap2' });
  untilStir(g);
  P.holdEnd(g);
  ok(g.cat.mode === 'guilty', 'tap2: letting go only stops the eating');
  const h = quiet({ food: 1000, innocent: 'tap2' });
  untilStir(h);
  P.holdEnd(h); step(h, h.tune.telegraph + 0.1);
  ok(h.caught === 1, 'tap2: a cat stood over the bowl is caught');
  const k = quiet({ food: 1000, innocent: 'tap2' });
  untilStir(k);
  P.holdEnd(k); P.actInnocent(k); step(k, k.tune.telegraph + k.tune.look + 0.1);
  ok(k.caught === 0 && k.fooled === 1, 'tap2: the pose, asked for in time, fools them');
}

console.log('\nwinning a neighbour back');
{
  /* Caught by w, then fooled by w again and again while eating at bowl 0. */
  const g = quiet({ food: 1000 });
  const w = untilStir(g);
  step(g, g.tune.telegraph + 0.1);
  const left = g.houses[w].food;
  ok(g.houses[w].gone && left === g.tune.food, 'a bowl taken in keeps what was in it');
  const foolOnce = () => {
    for (let i = 0; i < 120 * 60; i++) {
      if (g.cat.stun <= 0 && g.cat.mode === 'idle' && !g.houses.some(h => h.state === 'stir' || h.state === 'watch')) P.holdStart(g, 0);
      P.update(g, DT);
      for (const e of P.drainEvents(g)) {
        if (e.type === 'stir') P.holdEnd(g);
        if (e.type === 'fooled' && e.h === w) return;
      }
    }
  };
  foolOnce();
  ok(g.houses[w].gone && g.houses[w].charm === 1, 'fooling the neighbour who took it in counts once');
  foolOnce();
  ok(g.houses[w].gone && g.houses[w].charm === 2, 'and twice');
  foolOnce();
  ok(!g.houses[w].gone && g.houses[w].food === left && g.forgiven === 1, 'the third time the bowl is back out, as full as it went in');
  ok(g.caught === 1, 'and none of that was being caught again');
  const never = quiet({ food: 1000, forgive: 0 });
  ok(never.tune.forgive === 0, 'forgive 0 turns it off');
}

console.log('\nthe clock and the endings');
{
  const g = quiet({ clock: 5 });
  step(g, 5.1);
  ok(g.scene === 'over' && g.ending === 'owner', 'the clock running out ends the round');
  ok(g.timeBonus === 0, 'with no time bonus');
}
{
  const g = quiet({ food: 0.5, ringGrow: 0 });
  for (const id of [0, 1, 2]) { P.holdStart(g, id); for (let i = 0; i < 4000 && !g.houses[id].cleared; i++) P.update(g, DT); P.holdEnd(g); }
  step(g, 0.1);
  ok(g.scene === 'over' && g.ending === 'cleared', 'every bowl eaten ends it early as cleared');
  ok(g.timeBonus > 0 && g.score >= g.timeBonus, 'and the time left is paid as a bonus');
}
{
  const g = quiet({ food: 0.5, ringGrow: 0 });
  for (const id of [1, 2]) { P.holdStart(g, id); for (let i = 0; i < 4000 && !g.houses[id].cleared; i++) P.update(g, DT); P.holdEnd(g); }
  g.houses[0].gone = true;
  step(g, 1);
  ok(g.ending === 'done', 'every bowl settled but one lost ends it as done');
}

console.log('\nreplay');
{
  const run = seed => {
    const g = P.create({ rng: P.seeded(seed) });
    const log = [];
    P.holdStart(g, 0);
    for (let i = 0; i < 120 * 30; i++) {
      P.update(g, DT);
      for (const e of P.drainEvents(g)) {
        log.push(g.elapsed.toFixed(4) + ' ' + e.type + ' ' + e.h);
        if (e.type === 'stir') P.holdEnd(g);
        if (e.type === 'fooled') P.holdStart(g, 0);
      }
    }
    return log.join('\n') + '\n' + g.score;
  };
  ok(run('a') === run('a'), 'the same seed plays the same round');
  ok(run('a') !== run('b'), 'and a different seed a different one');
}

/* --- bots ---------------------------------------------------------------
   careful: lets go the moment any window that can see its bowl stirs, waits
   for every such window to shut, then eats again.
   greedy:  lets go only with `late` seconds of warning left.
   glutton: never lets go. */
function bot(kind, seed, tune) {
  const g = P.create({ rng: P.seeded(seed), tune });
  const late = kind === 'greedy' ? g.tune.flop + 0.15 : Infinity;
  while (g.scene === 'play') {
    const c = g.cat;
    const next = g.houses.find(P.open);
    if (next && c.stun <= 0) {
      if (c.at !== next.id && c.mode !== 'walk') P.tapHouse(g, next.id);
      if (c.at === next.id) {
        const eyes = g.houses.filter(w => P.sees(w, next));
        const danger = kind !== 'glutton' && eyes.some(w => w.state === 'watch' || (w.state === 'stir' && w.t <= late));
        if (c.mode === 'eat' && danger) P.holdEnd(g);
        else if (c.mode === 'idle' && !eyes.some(w => w.state === 'watch' || w.state === 'stir')) P.holdStart(g, next.id);
      }
    }
    P.update(g, 1 / 60);
  }
  return g;
}

if (process.argv.includes('--bots')) {
  const N = 200;
  console.log('\nbots, ' + N + ' rounds each (clock ' + P.TUNE.clock + 's, ' + P.BLOCK3.houses.length + ' bowls)');
  for (const kind of ['careful', 'greedy', 'glutton']) {
    let score = 0, got = 0, lost = 0, secs = 0, cleared = 0, fooled = 0;
    for (let i = 0; i < N; i++) {
      const g = bot(kind, kind + i);
      score += g.score; secs += g.elapsed; fooled += g.fooled;
      got += g.houses.filter(h => h.cleared).length; lost += g.houses.filter(h => h.gone).length;
      if (g.ending === 'cleared') cleared++;
    }
    console.log('  ' + kind.padEnd(8) + ' score ' + String(Math.round(score / N)).padStart(4) + '  bowls ' + (got / N).toFixed(2)
      + '  lost ' + (lost / N).toFixed(2) + '  fooled ' + (fooled / N).toFixed(1) + '  secs ' + (secs / N).toFixed(0)
      + '  cleared ' + Math.round(100 * cleared / N) + '%');
  }
}

report();
