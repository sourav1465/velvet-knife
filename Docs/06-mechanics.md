# VELVET KNIFE — mechanics, second cut

Version 2 rebuilds the verb set and the flow. The art direction, the houses and the seven names
are unchanged. This sheet is the rulebook the code now implements.

## What the first cut got wrong

1. **A job was a walk with one verb.** You waited for a cone, walked behind a man, clicked
   once, and he died. The only skill was patience; the only risk was being bored into a
   mistake.
2. **The interesting decisions were travel.** Locked doors and keys turned jobs into
   fetch quests across a 40×26 floor. Three to four minutes of walking sat between the two
   moments that mattered.
3. **Failure was expensive and boring.** A death dumped you to a briefing menu; the alarm was
   effectively a loss; the ledger interrupted every job.
4. **The screen withheld information.** Thin low-alpha cones, small figures and dark floors
   made rooms guesswork. Reading a room is supposed to be the skill, so the room must be
   readable.
5. **The knife had no weight.** The click-kill could not fail, so there was nothing to time.

## The loop

```
title + ledger ──▶ job (one floor, one target, one way out)
                      │
                      ├─ caught once ──▶ chase ──▶ break it and carry on
                      ├─ caught twice ─▶ CAUGHT ──▶ R / tap ──▶ same job, under a second
                      └─ target down ──▶ exit ──▶ two-line card ──▶ next job
```

- A job is one floor, one target and one exit. Contract: **45–90 s** for a competent first run.
  Floors are 26×18 tiles, three to five men including the target, and a route of 500–800 px.
- The ledger lives on the title screen. There is no briefing screen and no level-select screen.
  The objective is one line in the HUD; the job name and place are a 1.2 s card that fades while
  you can already move.
- Death restarts the **same job** on one key or one tap, with no menu and no reload. The world is
  rebuilt in place; the fade is 0.25 s.
- The end card is two lines: the rank and time, then the one thing that cost the rank. Confirm
  continues straight into the next job.

## Verbs

Movement is not a verb; it is the floor. The verbs are the five decisions.

### 1. Crouch — held

Silent, slow (52 px/s against 92), and low furniture breaks sight. Crouching cuts exposure by
45%. It costs time, which is the currency the clock measures. The HUD shows the noise radius
you are making as a dashed ring on the floor, so the trade is visible rather than guessed.

### 2. Dash — a committed 0.16 s burst

Hold the dash key to **coil** for up to 0.45 s: a dotted line and a landing ring appear on the
floor, gold where the landing is unseen and blood-red where a cone or a lamp would have you.
Release to travel 64 px in 0.16 s with a 0.9 s cooldown. The dash itself makes no footstep
noise and crosses the gap in a cone's sweep, but you cannot steer it, you are exposed at the
landing, and a dash that ends in a cone is a dash into a call. This is the crossing verb.

On a phone, hold the same plate to coil and release to dash.

### 3. Strike — a wind-up you can lose

Press the action key beside a man, or tap him on a phone.

| Situation | Wind-up | Noise | Result if it completes |
|---|---|---|---|
| Behind, unaware (garrote) | 0.22 s | 0 px | silent kill |
| Front or side, unaware (blade) | 0.42 s | 140 px | kill, a short wet sound |
| Elite escort (either side) | 0.62 s | 200 px | kill, a heavy fall |

The player is rooted for the wind-up and the guard's suspicion keeps filling. If he turns
enough to see you during it (`awareness ≥ 0.45` and you are within his cone), the strike
becomes a **scuffle**: a one-second struggle won by three action presses. Win it and he dies
loudly (240 px); lose it and he throws you off, you are staggered, and he starts a call. The
gold ring around a reachable man closes over the wind-up, so the risk is on screen before you
commit.

An escort within 170 px of the target refuses the strike with `his man is watching`; a dashed
tether is drawn between them while it is true. The room must be split before the target falls.

### 4. Body — drag it into shadow, and pay for it

A body in light is seen and starts a call. Drag with the action key: speed falls to 55% and
every step makes 150 px of noise instead of your own. Standing in a shadow tile (curtain
recess, dark corner, vent mouth) with a body and holding the action key for 1.1 s hides it; a
ring shows the hold. Hiding is a risk taken in the open, not a menu command.

Dragging a body is the second decision after a kill: leave it (a time bomb), or spend seconds
and noise moving it somewhere dark.

### 5. Coin — one distraction with a bill

Two coins per job. Throw toward the cursor (last movement direction on a phone). It travels up
to 260 px, lands in 0.35 s and makes **300 px of noise**. The nearest guard walks to it and
looks for 6 s, leaving his line. The bill: it is one of two, the landing point is chosen for
you by geometry, and a guard who finds nothing turns away more suspicious (+0.12 awareness).
It buys a gap; it does not delete a man.

### The room

One chandelier per floor (two in Curtain Call) can be dropped on a man standing under it.
Hold the action key near the ring; it kills through an escort, makes 520 px of noise and is
spent. The ring on the floor and the shadow of the fixture show where it will land.

No pistol. No smoke. The knife, the coin, the room and your feet are the whole kit: the
shoot-out is not a thing you can win, so it is not a thing you can start.

## Escalation

The house reacts in three steps, and only the last one can kill you quickly.

1. **Suspicion.** A guard who can see you fills his ring. Falloff by distance and light means a
   far edge is survivable; the near end of a cone is not. Break the line and it drains in about
   a second.
2. **The call.** A full ring makes him stop, point and reach for the radio: a 1.3 s wind-up
   drawn as a red arc over him. The call only advances while he can see you. Kill him, or put a
   wall between you for long enough, and it is interrupted — he searches instead of calling.
   Complete it and the alarm goes up.
3. **The alarm.** Not a loss. Two responders enter from the service doors, every guard converges,
   the target runs for his safe corner, and the rank is gone. The job is still winnable: the
   target still dies, the exit still works, and a good run can still be salvaged as `MESSY`.

**The chase is the fail-forward.** An alerted guard closes and grabs rather than shoots.
- First grab: a 0.9 s struggle; win it and you break free (he is stunned, you are shoved clear,
  the alarm is already up). Rank is gone; the job is not.
- Second grab in the same job: death. The overlay says `CAUGHT`, and one key or tap restarts the
  job in under a second.

Alarm responders are slower than you; a chase is broken by putting a wall or a door between you
for 3.5 s. There are no bullets in the game, on either side.

## Legibility

Same palette, same type, more information:

- **Value ladder.** Shadow tiles are the darkest plane; walls are a dark mass with a cool top
  face and a brass bottom edge; floor sits between them. Carpet is a value step, not a colour
  step alone. Rooms are readable in one look before any cone is drawn.
- **Cones.** A hard 1.3 px edge at 55% opacity, a near-to-far fill falloff (bright at the boot,
  gone at the tip), and a dashed outer arc. Patrol red; suspicion gold; alarm blood. A guard's
  facing is a shoulder wedge, a gaze tick and a tick at the cone's origin.
- **Footstep radius.** A dashed ring around you shows the exact noise radius of your current
  state (crouch 34, walk 118, dragging 150, dash 0). It pulses on each step.
- **Dash preview.** The coil draws the committed path and the landing ring, red where you would
  be seen. You see the consequence before you commit.
- **Exposure.** The left instrument names the state (`IN SHADOW`, `IN LIGHT`, `SEEN`) and the
  cone that is filling it; the ring over the guard and the edge of his cone are the same fact at
  two distances.

## Phone

Landscape only, 844×390 baseline. Left thumb owns the stick. The right side is one large action
plate (strike / drag / hide / exit / drop the lamp) plus three smaller plates: dash, crouch and
coin. A tap on a guard in reach strikes him. Every prompt names the touch verb (`Tap`, `Hold`),
never a key. A job must be completable with the stick and the action plate alone; the other
plates are the same verbs, not extra ones.

## The seven jobs, second cut

All seven keep their house, target and name. Floors are one storey, no keys, no locked doors;
the two routes in each plan are a lit front and a dark service side.

| # | Job | Decision the floor asks |
|---|---|---|
| I | The Gilded Hour | Hall cone vs. service corridor; first garrote behind a turning man; hide the body or run |
| II | The Service Stair | Coin the landing guard off the stair, or dash the gap; front suite door vs. back landing door |
| III | Table for Two | Low tables break crouched sight; the escort's tether means the room first, the man second |
| IV | Backstage | Two men face one door; the coin turns one, the vent avoids both; the chandelier is the loud answer |
| V | The Fifth Balcony | Long cones on a narrow walk; pillar-to-pillar dashes; the target is behind an escort |
| VI | The Dressing Room | A dark room with two men on the only door; drag the body into the curtain between patrols |
| VII | Curtain Call | Five men, two lamps, responders; every verb at once, and the alarm is survivable |

## Tuning table (v2)

| Value | Setting | Why |
|---|---|---|
| Floor size | 26×18 tiles | 45–90 s at 100 px/s with one detour |
| Walk / crouch / dash | 92 / 52 / 400 px/s | Crouch costs 45% time; dash crosses a sweep |
| Dash | 0.16 s, 64 px, 0.9 s cooldown | Clears a cone gap, cannot cross a room |
| Suspicion fill | `0.32 + 0.9 × visibility` per s | A near cone fills in ~0.8 s; the far edge in ~3 s |
| Suspicion decay | 0.9 / s after 0.9 s | Breaking the line is a real answer |
| Call wind-up | 1.3 s, only while seen | Interruptible by a kill or a wall |
| Wind-up (strike) | 0.22 / 0.42 / 0.62 s | The player can lose the timing |
| Scuffle | 1.0 s, three presses | Losing it is a chase, not a death |
| Grab range / first catch | 24 px / 0.9 s struggle | The chase is breakable |
| Coin noise | 300 px, two per job | One decision, twice |
| Body seen | 90–260 px by light | Hiding is worth the seconds |
| Cone edge | 1.3 px at 55%, facing tick | Read in one look |

## What is deliberately gone

Locked doors and keys, the pistol, smoke, the briefing sheet, the level-select screen, the
mid-job ledger, three-hit health and the guard's gun. The seven names, the houses, the palette,
the two typefaces and the no-shoot-out promise stay.
