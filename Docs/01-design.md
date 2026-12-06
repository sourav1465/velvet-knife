# VELVET KNIFE — design, second cut

## The pitch

A top-down stealth assassination game in one web page. Seven jobs in three houses, 1927. You
carry a knife and two coins; the house carries lamps, doors, and men who look where they are
going. The player is not a soldier. There is no shoot-out to win and no gun to win it with. A
guard who sees you starts a call, and a call that completes brings the house down on your head.
The only reliable victory is the one nobody watches.

Version 2 rebuilds the mechanics and the flow around that idea: a job is a short room with five
decisions in it, not a long walk with one.

## Pillars

1. **Light is the enemy.** Every room is a negotiation between a lamp, a shadow and a guard's
   cone. Crouching, furniture and dark corners are the real armour.
2. **Noise travels.** A step, a dash, a door, a coin, a dragged body — each has a radius, and a
   guard who hears one leaves his post to find it.
3. **A body is evidence.** Killing is easy. Killing and leaving nothing to find is the game.
4. **The house reacts.** A ring becomes a call; a call becomes the alarm. The alarm is a worse
   job, not a lost one: responders arrive, the target runs, the rank is gone, and the job can
   still be finished.
5. **Restraint is scored.** The ledger remembers a ghost, not a body count.

## The loop

```
title + ledger ──▶ job (one floor, one target, one way out)
                      ├─ seen ──▶ a call (1.3 s, interruptible) ──▶ the alarm
                      ├─ caught once ──▶ struggle free, then a chase you can break
                      ├─ caught twice ─▶ CAUGHT ──▶ R / tap ──▶ the same job in under a second
                      └─ target down ─▶ the exit ─▶ two lines ─▶ the next job
```

- One floor, one target, two routes, one exit. 26×18 tiles, three to five men including the
  target, a route of 500–800 px. A competent first run is 45–90 seconds.
- The ledger lives on the title screen. There is no briefing screen and no level-select screen.
  The objective is one HUD line; the job card is 1.8 seconds and you can move during it.
- The end card is two lines: rank and time, then the one thing that cost the rank. Confirm goes
  straight on to the next job.
- Death restarts the same job on `R` or a tap, with no menu and no reload.

## The seven jobs

| # | Job | House | Target | The decision the floor asks |
|---|---|---|---|---|
| I | The Gilded Hour | Marlowe Estate | Lord Ambrose Vane | Hall cone or service corridor; the first garrote behind a turning man; hide the body or run |
| II | The Service Stair | Marlowe Estate | Doctor Edmund Rusk | Coin the landing watch off the stair, or dash the gap; front suite door or the vent behind |
| III | Table for Two | Ivory Club | Silas Crane | Low tables break crouched sight; the bodyguard's tether means the room first, the man second |
| IV | Backstage | Ivory Club | Mister Fenn | Two men face one door; the coin turns one, the vent avoids both, the rig is the loud answer |
| V | The Fifth Balcony | Winter Palace | Countess Ilse Varga | One long cone on a narrow walk; pillar-to-pillar dashes; the target behind an escort |
| VI | The Dressing Room | Winter Palace | Baron Otto Hess | A dark room with two men on the only door; the crawl comes up behind them |
| VII | Curtain Call | Winter Palace | The Impresario | Five men, two lamps, responders; every verb at once, and the alarm is survivable |

Every plan keeps the same two-route promise: a lit front and a dark service side. The final
house is deliberately unfair about sightlines; patience is the only strategy that survives it.

## Systems

### Vision and the room

A guard sees along a cone (1.05–1.2 rad, 230–380 px) clipped by walls, closed doors and tall
furniture. Low furniture blocks a crouched silhouette, not a standing one. A body is visible in
light from across the room; in shadow a guard has to walk over it.

Four things decide whether a guard registers you:

- **Light on the player.** Lamps put out a pool that falls off with distance and is cut by the
  same geometry. Dark tiles, vents and curtain recesses are near-black.
- **Posture.** Crouching cuts exposure by 45% and spoils his view of you.
- **Movement.** Walking is 10% more visible than standing still; a dash is 12% and cannot be steered.
- **Distance and the edge of the cone.** The far end is much weaker than the near end.

Suspicion is not binary. A guard's ring fills while he sees you: at 0.34 he investigates, at 1.0
he stops and starts a 1.3 s call. Break the line and it drains; a call that loses sight loses
its progress. Kill the caller or put a wall between you, and it is cut; let it finish and the
alarm goes up.

### Noise

Every noise is a point and a radius. Guards inside it turn and investigate; a coin pulls a man
further than a footstep. A door is quiet to open and loud to slam. A body dragged across marble
is louder than a body carried. Your current noise radius is drawn as a dashed ring on the floor.

### The alarm and the chase

The alarm brings two or three responders through the service doors, turns every guard to your
last seen point, and sends the target to his safe corner. It is a worse job, not a lost one: the
target still dies, the exit still works, and the run can still be salvaged as `MESSY`.

An alerted man closes and grabs. The first grab is a 0.9 s struggle; win it and he is stunned
for 1.8 s while you break away. The second grab in a job is death. There are no bullets.

### The knife and the other tools

- **Strike** — `E` or a tap on a man in reach. From behind and unaware it is a 0.22 s garrote,
  silent. From the front or side it is a 0.42 s blade making 140 px of noise. An elite escort
  takes 0.62 s and makes 200 px. You are rooted for the wind-up; if he turns enough to see you
  during it, the strike becomes a one-second scuffle won by three presses, and losing it means a
  call and a chase.
- **Dash** — hold `Shift` to coil (0.45 s max), release to travel 64 px in 0.16 s. Silent, but
  committed; a red landing ring means a cone or a lamp would see you there. 0.9 s cooldown.
- **Coin** — two per job. 300 px of noise where it lands; the nearest guard investigates for
  six seconds and leaves his line. The bill is the coin, the noise and the guard it pulls.
- **The room** — one chandelier per job (two in Curtain Call) can be dropped on a man beneath it.
  520 px of noise, kills through an escort, one use.
- **The body** — drag at 55% speed with 150 px of step noise. Stand in a curtain recess, vent or
  dark corner and hold `E` for 1.1 s to hide it.
- **No pistol, no smoke.** The shoot-out is not a thing you can win, so it is not a thing you can
  start.

### Ranks

- **Ghost** — the target only, nothing found, no noise, no alarm, nobody got a look at you.
- **Silent** — the target only, nothing found, no alarm, at most two noises.
- **Messy** — the job is done.

Hard mode, unlocked when all seven are closed, removes the exposure meter and the guard marks
and widens every cone by 10%.

## Art and type

The palette, the two self-hosted faces, the 4 px spacing scale and the rules for panels,
strokes and glow live in [00-art-direction.md](00-art-direction.md). The short version: ink and
ivory, brass hairlines, cut-crystal light, wine only where it means blood, and no rounded
sticker anywhere. Version 2 keeps the palette and moves contrast into the floor: shadow is the
darkest plane, walls a dark mass with a cool top face, floor between them, and every cone gets
a hard 1 px edge.

## Tuning log (v2)

| Change | Setting | Why |
|---|---|---|
| Floor size | 26×18 tiles | A route of 500–800 px: 45–90 s with one detour |
| Walk / crouch / dash | 92 / 52 / 400 px/s | Crouch costs 45% of your time; the dash crosses a sweep |
| Suspicion fill | `0.32 + 0.9 × v` per s | A near cone fills in about 0.8 s; the far edge takes three |
| Suspicion decay | 0.9 / s after 0.9 s | Breaking the line is a real answer |
| Call wind-up | 1.3 s, only while seen | Interruptible by a knife or a wall |
| Strike wind-up | 0.22 / 0.42 / 0.62 s | The player can lose the timing |
| Scuffle | 1.0 s, three presses | Losing it is a chase, not a death |
| First catch | 0.9 s struggle, 1.8 s stun | The escape window is the chase |
| Coin noise | 300 px, two per job | One decision, twice |
| Cone edge | 1.3 px at 55% | Read a room in one look |

## Known limitations

- There is no save mid-job; a job is one sitting, which is the point of a 45–90 second floor.
- Guards do not use the vents, so a vent is a guaranteed quiet route once you find it.
- The alarm has no quiet resolution; it stays up for the rest of the job.
- Bodies can be hidden only in curtain recesses, vents and dark corners.
