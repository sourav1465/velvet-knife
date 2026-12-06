# VELVET KNIFE

**A stealth assassination game in one web page.** Seven jobs, three houses, one knife. No
engine, no asset files: every wall, every light and every sound is generated in code.

**Play: <https://sourav1465.github.io/velvet-knife/>**

Version 1.3 — click to kill, explicit red cones, the spotted grace and environmental kills.

![VELVET KNIFE](Shots/title.png)

It is 1927. You are the Velvet Knife, and you have been given seven names. Each job is one
floor plan: a target, a way in, a way out, and a house full of men who would rather you were
not there. You have a knife, three coins, two smoke bombs and two rounds you would rather not
use. A guard who sees you for two seconds will call the whole house down; three of his friends
will finish you in the corridor. The only clean win is the one nobody watches.

Each plan has more than one route — a main door and a service door, a vent, a locked shortcut,
a crawl. The first job teaches you to crouch; the last one assumes you already know how to
disappear.

| The Gilded Hour | The Ivory Club |
|---|---|
| ![The Gilded Hour](Shots/gilded-hour.png) | ![The Ivory Club](Shots/ivory-club.png) |

| The Winter Palace | On a phone |
|---|---|
| ![The Winter Palace](Shots/winter-palace.png) | ![Landscape phone](Shots/phone.png) |

## Controls

| Desktop | Action |
|---|---|
| `W A S D` / arrows | Move |
| Mouse | Aim |
| Left click | Kill a guard in reach and unaware; drop a lamp on one beneath |
| `Shift` | Run — loud |
| `C` or `Ctrl` | Crouch — silent, harder to see · hold still to watch |
| `Q` | Throw a coin |
| `X` | Drop smoke |
| `Z` | Fire the pistol |
| `Esc` | Pause |

On a phone in landscape the left thumb is a stick and a tap on a guard kills him. The plates
at the bottom right are the contextual action, crouch, coin, smoke and pistol. The full table, including menu keys and settings,
is in [Docs/02-controls.md](Docs/02-controls.md).

## The seven jobs

1. **The Gilded Hour** — the Marlowe Estate. Lord Ambrose Vane, alone in his study.
2. **The Service Stair** — the same house, one floor up. Doctor Edmund Rusk, behind a locked door.
3. **Table for Two** — the Ivory Club. Silas Crane holds court in a locked office.
4. **Backstage** — below the stage. Mister Fenn, with two men on his door.
5. **The Fifth Balcony** — the Winter Palace. Countess Ilse Varga watches the second act.
6. **The Dressing Room** — the star's room, no window, two guards facing the only door.
7. **Curtain Call** — the manager's floor. The Impresario knows you are coming.

Each job is ranked **ghost**, **silent** or **messy**. Ranks and best times are kept in the
ledger; closing all seven opens hard mode, which removes the detection meter, the guard marks
and the objective chevron.

## What it is under the hood

The whole game is HTML, CSS and plain JavaScript loaded as classic scripts on one global — no
build step, no modules, no dependencies. Open `index.html` from disk or serve the folder, and it
runs. It installs as an app and plays offline after the first visit, because every file it needs
is in the repository: the two typefaces are self-hosted woff2 files, the icons are PNGs drawn
from a vector, and the art and audio are made at runtime.

Levels are hand-set floor plans, not generated: rooms, corridors, furniture, doors and lamps
are described in `js/levels.js` and turned into tiles by a small builder that walls every edge.
Guard sight, the light map and the cones you see on screen all come from the same ray caster,
so what looks like shadow is shadow.

```
index.html            one page, script order
css/game.css          shell and self-hosted faces
js/                   core, engine, theme, save, audio, input, sight, levels,
                      entities, ai, ui, game
Docs/                 design, controls, architecture, verification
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

- [Design](Docs/01-design.md) — the loop, the systems, the seven jobs, the tuning log
- [Controls](Docs/02-controls.md) — desktop and touch, and the settings
- [Architecture](Docs/03-architecture.md) — modules, the loop, sight, AI, save, PWA
- [Verification](Docs/05-verification.md) — what was run, what broke, what was fixed
- [Art direction](Docs/00-art-direction.md) — palette, type, spacing and the rules

## Licence

MIT. The typefaces are under the SIL Open Font License; their licences are in
`assets/fonts/`.
