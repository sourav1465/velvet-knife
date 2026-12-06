# VELVET KNIFE

**A stealth assassination game in one web page.** Seven jobs, three houses, one knife. No
engine, no asset files: every wall, every light and every sound is generated in code.

**Play: <https://sourav1465.github.io/velvet-knife/>**

Version 2.0 — the mechanics and the flow, rebuilt: short floors, five verbs, a call you can
cut, and a retry that costs one key.

![VELVET KNIFE](Shots/title.png)

It is 1927. You are the Velvet Knife, and you have been given seven names. Each job is one
small floor: a target, two ways through, and three to five men who would rather you were not
there. You have a knife and two coins. A guard who sees you starts a call; a call that lands
brings the house down, and the job gets worse rather than lost. The only clean win is the one
nobody watches.

A job runs 45–90 seconds when you know the room. Death restarts it on one key, and the end card
is two lines: what you earned, and the one thing that cost you above it.

| The Gilded Hour | The Ivory Club |
|---|---|
| ![The Gilded Hour](Shots/gilded-hour.png) | ![The Ivory Club](Shots/ivory-club.png) |

| The Winter Palace | On a phone |
|---|---|
| ![The Winter Palace](Shots/winter-palace.png) | ![Landscape phone](Shots/phone.png) |

## The loop

```
title + ledger  →  job (one floor, one target, one way out)
                     ├─ seen → a call → cut it, or the alarm
                     ├─ caught once → a chase you break
                     ├─ caught twice → CAUGHT → R / tap → the same job
                     └─ target down → the door → two lines → the next job
```

The ledger lives on the title screen. There is no briefing sheet and no level select: the
objective is one line in the HUD, and the first job teaches each verb the first time it is
usable.

## Controls

| Desktop | Action |
|---|---|
| `W A S D` / arrows | Move |
| Mouse | Aim |
| `Shift` | Dash. Hold to coil and see the landing; release to cross. Red ring means seen |
| `C` or `Ctrl` | Crouch — silent, slow, low cover hides you |
| `E` | Strike / drag a body / open a door / drop a lamp / leave. Hold to hide a body |
| `Q` | Throw a coin (two per job) |
| `Esc` | Pause |

On a phone in landscape the left thumb is the stick; the right hand has one large action
plate, plus dash, crouch and coin. Tap a guard in reach to strike him. A job is completable
with the stick and the action plate. The full table is in
[Docs/02-controls.md](Docs/02-controls.md).

## The seven jobs

1. **The Gilded Hour** — the Marlowe Estate. Lord Ambrose Vane, alone in his study.
2. **The Service Stair** — the same house, one floor up. Doctor Edmund Rusk, behind a watch.
3. **Table for Two** — the Ivory Club. Silas Crane holds court behind his bodyguard.
4. **Backstage** — below the stage. Mister Fenn, with two men on his door.
5. **The Fifth Balcony** — the Winter Palace. Countess Ilse Varga watches the second act.
6. **The Dressing Room** — the star's room, two men facing the only door.
7. **Curtain Call** — the manager's floor. The Impresario knows you are coming.

Each job is ranked **ghost**, **silent** or **messy**. The rank and best time are kept in the
ledger; closing all seven opens hard mode, which removes the exposure meter and the guard marks.

## What it is under the hood

The whole game is HTML, CSS and plain JavaScript loaded as classic scripts on one global — no
build step, no modules, no dependencies. Open `index.html` from disk or serve the folder, and it
runs. It installs as an app and plays offline after the first visit, because every file it needs
is in the repository: the two typefaces are self-hosted woff2 files, the icons are PNGs drawn
from a vector, and the art and audio are made at runtime.

Levels are hand-set floor plans, not generated: rooms, furniture, doors and lamps are described
in `js/levels.js` and turned into tiles by a small builder that walls every edge. Guard sight,
the light map and the cones you see on screen all come from the same ray caster, so what looks
like shadow is shadow.

```
index.html            one page, script order
css/game.css          shell and self-hosted faces
js/                   core, engine, theme, save, audio, input, sight, levels,
                      entities, ai, ui, game
Docs/                 design, controls, architecture, mechanics, verification
Shots/                screenshots taken from the running game
tools/check-levels.js geometry check for all seven plans
```

## Run it locally

No build step:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

To match how Pages serves it, run the server one directory up and open
`http://localhost:8000/velvet-knife/`.

## Docs

- [Design](Docs/01-design.md) — the loop, the seven jobs, rank and the house
- [Controls](Docs/02-controls.md) — desktop and touch, and the settings
- [Architecture](Docs/03-architecture.md) — modules, the loop, sight, AI, save, PWA
- [Mechanics](Docs/06-mechanics.md) — the second-cut rulebook, with numbers
- [Verification](Docs/05-verification.md) — the pass that was actually run
- [Art direction](Docs/00-art-direction.md) — palette, type, spacing and the rules

## Licence

MIT. The typefaces are under the SIL Open Font License; their licences are in
`assets/fonts/`.
