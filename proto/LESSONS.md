# What Bowl Bandit taught us

Written on 6 December 2026, when the game was restarted as "Purr & Gulp" in
`dondino-go/papaya-hub`. This is the short version of what a few months on
`dondino-go/catgame` cost to learn, kept so the restart does not pay for it
twice. The long version, with the history behind each point, is that repo's
`CLAUDE.md` and its closed issues. The repo stays as the archive.

## The game being built now

A cat raids the food bowls on a street of neighbours who each think they are
the one feeding it.

- **Tap a bowl** to walk to it. **Hold anywhere** to eat. The longer the
  unbroken hold, the faster the eating (up to x3) and the wider the noise ring.
- The ring wakes the neighbours **who can see that bowl**. A window warns for
  a fixed 1.5s, then looks for about 1.2s.
- **Let go** to act innocent. The cat takes 0.35s to flop. Posed when the
  look lands: fooled (+points, +2s on the clock). Still chewing or mid-flop:
  caught.
- Caught means **the neighbour who saw you takes their own bowl in**, not the
  one you were eating. A neighbour with no bowl left tells the owner, and the
  bowl under your nose goes instead.
- A neighbour who took their bowl in puts it back, as full as it went, after
  being **fooled three times**.
- **One clock** (60s). It ends the round. Emptying every bowl ends it early.

Ideas agreed but not built: the street **grows** as neighbours are charmed
(new houses put bowls out, the view zooms out), fooling gets **harder per
neighbour** the more often they have been fooled, then the fox, the dog,
"chonk" (the cat gets rounder and slower), a seeded daily street, and a
paper-cutout look.

## Design lessons

- **Keep the player's eyes on the street.** The old game cut to a separate
  timing screen to eat. It was polished and it was the problem: the tension
  is on the street, and the eating took you off it.
- **Stealth needs something to do, not just something to avoid.** Running
  away and waiting was passive. Acting innocent on a deadline is a move.
- **Say state outright.** The innocent pose alone was missed; a red/green
  badge beside the cat made the game readable at once. The same went for
  whose bowl is at risk (ring it) and who took it (draw the line from window
  to bowl). "Zero clutter" is a goal for the HUD, not a ban on markers.
- **Cause and effect must be in the same place, or be drawn.** A window
  across the road taking a bowl somewhere else is unreadable unless the game
  points at both ends.
- **A clock is only fair if the fast way is a skill.** The first clock
  punished careful play and lost a playtest to an attention meter. Here the
  clock works because greed (holding longer) is how you beat it, and the
  skilful act (fooling) buys time back.
- **One fail state.** Meter plus strikes plus lost houses was three things
  to track. One clock and "that bowl is gone" is enough.
- **A mistake should cost tempo, not the round.** And give a way back:
  being able to charm a neighbour round was the most-liked addition.
- **A choice needs different outcomes.** A "leave early" button nobody used
  taught this: every ending paid the same, so there was nothing to decide.
- **Do not announce difficulty.** Waves were cards; nobody needed them. The
  street getting busier is already on screen.
- **The endgame drags if the last bowls mean waiting.** With one or two
  bowls left there is nowhere else to be. Shorten the waits or give the
  player something to do (here: charming).
- **A test street must be a fair specimen.** A two-road street was judged
  "slow" when the real fault was its layout: walks between bowls four times
  longer than the street it was compared with. Measure before believing a
  playtest verdict on an idea.
- **A world drawn smaller must be walked faster,** or a bigger place reads
  as a slower game. Scale everything on foot together.

## Phone lessons

- **A thumb covers what it presses.** Never make the player hold on the
  thing they need to watch. Tap to choose, hold anywhere to act.
- **Vertical swipes belong to the phone** (home gesture, closing a sheet).
  Only sideways gestures are safe.
- **Safe areas do not look after themselves.** Measure the content box, not
  the border box, or the canvas slides under the Dynamic Island. Test it.
- **Resizing a canvas wipes it.** Redraw after every resize.
- **Installed apps are resumed, not restarted.** Check for a new build on
  resume, reload only on a quiet screen, and give every network wait a
  timeout: a stalled request once left phones a build behind for days.
- **An iPhone remembers the address it was installed from for ever.** Never
  move or rename an installed page.
- **A mouse cannot judge a touch game.** The first thirty seconds on a real
  phone found what an evening in a browser pane did not.

## Process lessons

- **Render the options, then decide.** Five minutes of drawing settled
  arguments that would have taken an evening.
- **Prototype on a separate page.** The pivot was playable in an evening
  because it did not have to keep the old game's tests and saved state alive.
- **Rules with no canvas, tested in Node.** Every rule change tonight was
  safe to make because the rules were a plain file with fast tests.
- **Put the bug back.** A test that passes without the fix proves nothing,
  and several did.
- **Tune with bots, decide on the phone.** Bots see every window at once
  and react on the exact frame. They say whether a round is possible, not
  whether it is fun.
- **Every tuning number in one table, overridable from the address bar,**
  so a tuning session is a reload.
- **One branch that is live, one where work happens.** Six retired branches
  later, this is the rule that should have been there from the start.
- **Ship experiments where testers will not trip over them,** and show them
  one new thing at a time.

## What was left behind, on purpose

The night game (attention meter, strikes, waves, score ladders), its golden
playthroughs and screenshot references, THE LAB, Marrow Street, Terrace Row,
Lamplighter Block and the two-road walking routes, and the original desktop
game. Worth going back for when the growing street needs them: the street
description and its checker (`validateStreet` in `src/core.js`), the walking
routes, and the seeded street generator in `tools/street-gen.js`.
