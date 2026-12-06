# VELVET KNIFE — architecture

## Constraints

- One static page, no build step, no dependencies, no runtime package manager.
- Canvas 2D only; every mark and every sound is generated in code.
- Classic scripts on one global (`window.VK`), loaded in dependency order, because ES modules
  do not run from `file://` and would break the "open it and play" promise.
- 60 fps target on a mid-range phone; a fixed 60 Hz simulation.
- Must work from a static server at a subpath (`/velvet-knife/`) as well as from the domain root.

## Module map

Load order is the dependency order in `index.html`.

| File | Lines | Responsibility |
|---|---|---|
| `js/core.js` | ~150 | Math, easing, seeded RNG, storage wrapper |
| `js/engine.js` | ~320 | Canvas sizing, DPR, camera, shake/flash, vignette, grain, text and panel primitives |
| `js/theme.js` | ~330 | The palette and type system, hit-free UI primitives, the 16 px icon set |
| `js/save.js` | ~200 | Versioned profile, migration, sanitising a corrupt save, ranks |
| `js/audio.js` | ~440 | WebAudio graph, synthesized SFX, generative score, alarm colour |
| `js/input.js` | ~300 | Keyboard, mouse, thumbstick, contextual action latches |
| `js/sight.js` | ~430 | Tiles, line of sight, light map, cone polygons, A* navigation |
| `js/levels.js` | ~1100 | Seven plans, the tile builder, the static level painter, minimap |
| `js/entities.js` | ~650 | Player, guards, bodies, projectiles, smoke, particles, all entity drawing |
| `js/ai.js` | ~330 | Senses, patrol, investigation, radio, alarm and search |
| `js/ui.js` | ~900 | Every screen and the HUD, registering hit regions as it draws |
| `js/game.js` | ~800 | State machine, world, interactions, fixed-step loop, world render pass |

## The loop

```
requestAnimationFrame
  ├─ dt = min(now - last, 0.25 s)
  ├─ accumulate; while acc ≥ 1/60 and steps < 4: update(1/60)
  ├─ render(dt)
  └─ Input.endFrame()          // latched presses die here
```

The simulation is fixed-step; rendering reads the world and never writes to it. Frame work is
capped at four substeps so a background tab cannot fast-forward the house when it returns.

Update order inside a job:

```
pause → camera zoom → player intent → player movement → interactions
     → guard senses and states → coins → smoke → bullets → particles → popups
     → prompt → camera follow → mission completion
```

## Rendering

The world pass, in order:

1. Static level canvas, clipped to the camera view.
2. Dynamic props: doors, keys, the exit pad, bodies.
3. `darkMap` — a world-size plate of near-black with every lamp cut out of it
   (`destination-out`), so light is real shadow-cast light, not a tint.
4. `glowMap` — the colour of the same lamps, added back at low alpha.
5. `edgeCanvas` — wall hairlines and floor-facing gold trim, added over the dark so geometry
   keeps an edge instead of dissolving.
6. A cold top-down wash, the counterweight to the warm lamps.
7. Guard cones as clipped gradient polygons, then guards, the player, bullets, smoke,
   particles and captions.
8. Vignette, alarm tint, grain, flash, HUD.

Each level's static canvas, `darkMap`, `glowMap` and `edgeCanvas` are built once on load and
kept only for the current level. `Levels.clearExcept(i)` drops the rest when a job starts, so
the tab never holds seven full-size canvases.

## Sight

`Sight.segment()` walks a ray between two points in tiles of 34% and asks each tile whether it
blocks. Walls and tall furniture always block; a closed door blocks; low furniture blocks only
when the target is crouched; glass, windows and open doors never block. Smoke is tested as a
segment–circle intersection after the tile walk. Guard cones and light polygons are built from
the same `ray()` primitive, so what you see is exactly what the AI tests.

`Sight.lightAt()` sums the falloff of every lamp that has a clear line to the point, plus the
level's ambient. It is called for the player every frame and for bodies occasionally.

`Sight.Nav` is an 8-connected A* on the tile grid with a binary heap, no corner cutting, and a
line-of-sight smoothing pass. Guards path around walls and through doors; vents and hide spots
are excluded from their grid. The player moves with circle-vs-tile collision and vents require
crouch.

## Guard state machine

| State | Entered when | Behaviour |
|---|---|---|
| `patrol` | default | Walks the waypoint loop; opens closed doors it meets |
| `wait` | waypoint reached | Stops and sweeps the lamp across a 0.7 rad arc |
| `static` | no path and no speed | Holds a post and sweeps slowly |
| `investigate` | noise heard, or suspicion ≥ 0.30 | Walks to the point, looks around 3.2 s, returns |
| `alert` | suspicion reaches 1.0 | Shouts, radios after 1.3 s, chases the last seen point, fires |
| `search` | lost the player for 6.5 s | Picks points around the last sighting for 7 s |
| `return` | nothing found | Walks the first waypoint down, suspicion falls to 0 |
| `flee` | the target, when the alarm is up | Runs from the player toward the last waypoint |

## Save

One key, `velvetknife.profile`, version 2:

```js
{
  version: 2,
  progress: { "0": { rank: "ghost", time: 132, detections: 0, alarms: 0, kills: 1, ... } },
  unlocked: 3,
  hardUnlocked: false,
  settings: { master: 0.85, music: 0.5, sfx: 0.8, shake: true, reducedMotion: false, ... },
  stats: { missions, ghost, silent, messy, kills, time, alarms },
  flags: { seenIntro: false, seenBrief: {}, seenTips: {} }
}
```

A missing, foreign, older or unparseable profile is healed to defaults; a v1 profile (rank
strings and best times) is migrated. Every write is wrapped: private mode or a full quota
cannot throw into the loop.

## PWA and hosting

- `manifest.webmanifest` uses relative `start_url` and `scope`, so it works under a subpath.
- `sw.js` caches only same-origin shell URLs, listed relative to its own location; the
  `velvet-knife-v3` cache is replaced wholesale on activate. Registration uses a relative
  `register('sw.js')`, and is skipped on `file://`.
- Fonts are self-hosted woff2 files under `assets/fonts/`; no CDN request at runtime.
- GitHub Pages workflow uploads the repository root as the artifact. There is no build step.

## Performance

The simulation is O(guards × rays) for cones and O(1) otherwise; particles are capped at 240.
Rendering clips every static plate to the camera view and skips guards, doors and keys outside
it. In headless Chrome (SwiftShader, no GPU) the page runs at the environment's rAF cap
(~29 fps) within 0.3 fps of an empty page, which is the useful result: the frame cost is in the
compositor, not in the game. No per-frame allocation takes place in the hot loop apart from
short-lived strings in text drawing.
