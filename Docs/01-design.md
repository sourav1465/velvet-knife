# VELVET KNIFE — design

## The pitch

A top-down stealth assassination game in one web page. Seven jobs in three houses, 1927. You
carry a knife and very little else; the house carries lamps, locked doors, and men who look
where they are going.

The player is not a soldier. There is no shoot-out to win. A guard who sees you for two
seconds will call the house down on your head, and three of his friends will put you on the
carpet. The only reliable victory is the one nobody watches.

## Pillars

1. **Light is the enemy.** Every room is a negotiation between a lamp, a shadow and a guard's
   cone. Crouching, furniture and dark corners are the real armour.
2. **Noise travels.** A run, a door, a shard of glass, a dragged body — each has a radius, and
   a guard who hears one will leave his post to find it.
3. **A body is evidence.** Killing is easy. Killing and leaving nothing to find is the game.
4. **The house reacts.** Alarm is not a fail state; it is a worse level. Men arrive, the target
   runs, the music tightens, the red comes up. You can still finish it.
5. **Restraint is scored.** The ledger remembers a ghost, not a body count.

## The loop

Title → ledger (level select) → brief → the job → rank → next job.

A job has one target and one exit. Kill the target silently, hide what you can, and leave by
the door you came in. If the alarm goes up, the target flees to his safe corner and the floor
fills with responders; the job is still completable, but the rank is gone.

## The seven jobs

| # | Job | House | Target | Teaches |
|---|---|---|---|---|
| I | The Gilded Hour | Marlowe Estate | Lord Ambrose Vane | crouching, cones, the takedown, hiding a body |
| II | The Service Stair | Marlowe Estate | Doctor Edmund Rusk | keys, locked doors, vents, a patrolled landing |
| III | Table for Two | The Ivory Club | Silas Crane | crowds of furniture, noise as a tool, a guarded office |
| IV | Backstage | The Ivory Club | Mister Fenn | two men on one door, smoke, the crawl, the alarm |
| V | The Fifth Balcony | Winter Palace | Countess Ilse Varga | long sightlines, an exposed stair, a cold light |
| VI | The Dressing Room | Winter Palace | Baron Otto Hess | a locked room with no window, a vent behind the guards |
| VII | Curtain Call | Winter Palace | The Impresario | everything, at once, with responders on the way |

Each plan has at least two approaches: a main door and a service route, a vent, a locked
shortcut or a crawl. The final house is deliberately unfair about sightlines; patience is the
only strategy that survives it.

## Systems

### Vision and light

A guard sees along a cone (51–69°, 280–330 px) that is clipped by walls, closed doors, tall
furniture and — if the player is crouched — low furniture. A body is visible at 250 px in the
same cone, but only where there is some light on it.

Four things decide whether a guard registers you:

- **Light on the player.** Lamps put out a pool that falls off with distance and is cut by the
  same geometry. Dark tiles, vents and curtain recesses are near-black.
- **Posture.** Crouching cuts exposure by 45% and movement noise by 70%.
- **Movement.** Walking is 18% more visible than standing still; running is louder still.
- **Distance and the edge of the cone.** The far end of a cone is much weaker than the near end.

Exposure is not binary. A guard's suspicion fills from 0 to 1 while he can see you: he mutters
and walks over at 0.3, and calls it in at 1.0. Out of sight, it drains at 0.5 per second after a
1.15-second memory. A full cone at 120 px fills to suspicion in about 1.1 s and to an alert in about 2.1 s
(measured in the headless run); the far edge of the cone takes four or five. That is the
window you have to break the line.

### Noise

Every noise is a point and a radius. Guards inside it turn and investigate; a shard of glass
pulls them from further than a footstep. A door is quiet to open and loud to slam. A body
dragged across marble is louder than a body carried.

### Alarm

At full suspicion a guard shouts and reaches for his radio. 1.3 seconds later the house is
alert: every guard converges on your last known position, two or three responders enter from
the service doors, the score drops a semitone, the screen goes red at the edges, and the target
runs. The alarm never turns itself off. It can be prevented by killing the man before he
finishes the call — or by never being seen.

### The knife and the other tools

- **Takedown** — from behind, within a step, silent. Non-target kills count against the rank.
- **Coin** — three per job. A shard of glass thrown to a point; 340 px of noise where it lands.
- **Smoke** — two per job. A 108 px cloud for eight seconds that guards cannot see through.
- **Pistol** — two rounds. It kills at range, and it tells the whole floor where you are.

### Ranks

- **Ghost** — one body, no alarm, nothing found, no one saw you.
- **Silent** — one body, nothing found, no alarm, at most two sightings.
- **Messy** — the job is done.

Hard mode is unlocked when all seven are closed. It removes the detection meter, the guard
state marks and the objective chevron, widens every cone by 10% and fills suspicion 35% faster.

## Art and type

The palette, the two self-hosted faces, the 4 px spacing scale and the rules for panels,
strokes and glow live in [00-art-direction.md](00-art-direction.md). The short version: ink and
ivory, brass hairlines, cut-crystal light, wine only where it means blood, and no rounded
sticker anywhere.

## Tuning log

These are the values that were changed after the first playable pass, and why.

| Change | Before | After | Why |
|---|---|---|---|
| Suspicion gain | `0.22 + 0.95×v` | `0.18 + 0.85×v` | The scripted stare at 120 px measured 1.9 s from patrol to alert. That left no room to break the line from the edge of a cone; the same test now measures 2.1 s. |
| Suspicion decay | 0.42/s | 0.50/s | Waiting behind a column left a guard suspicious for too long; the meter has to fall visibly while you wait. |
| Guard shot windup | 0.55 s | 0.60 s | Set with the cooldown below so that a sprint across a lit doorway has a 0.6 s reaction window rather than none. |
| Guard shot cooldown | 1.05 s | 1.15 s | Same pass. Three hits kill a 100 HP player, so the gap between them is the whole escape window. |
| Guard bullet test | point per frame | swept segment | Measured bug: a guard 13 px away fired and the round tunnelled through the player at 15 px per frame. The player took no damage and could not tell he had been shot at. |
| Player walk | 88 px/s | 94 px/s | The first walk-through of level I spent too long crossing the empty hall; the patrol turned twice before the player reached the rug. |
| Crouch | 52 px/s | 58 px/s | Crouch-only approaches to the study were tedious rather than tense. |
| Foyer and hall lamps | 240/320 px | 300/400 px | The first capture showed the foyer as a black box; the pools now describe the two routes through it. |

## Known limitations

- Guards do not open locked doors; the key is always reachable from their side of the house.
- Bodies can be hidden only in curtain recesses, not in wardrobes or under beds.
- The alarm has no quiet resolution; it stays up for the rest of the job.
- There is no save-mid-job; a job is one sitting, which is deliberate for a 3–6 minute level.
