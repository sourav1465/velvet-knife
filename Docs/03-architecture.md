# VELVET KNIFE — architecture

## Constraints

- One static page, no build step, no dependencies, no runtime package manager.
- Canvas 2D only; every mark and every sound is generated in code.
- Classic scripts on one global (`window.VK`), loaded in dependency order, because ES modules do
  not run from `file://` and would break the "open it and play" promise.
- 60 fps target on a mid-range phone; a fixed 60 Hz simulation.
- Must work from a static server at a subpath (`/velvet-knife/`) as well as from the domain root.

## Module map

Load order is the dependency order in `index.html`.

| File | Lines | Responsibility |
|---|---|---|
| `js/core.js` | ~80 | Math, easing, seeded RNG, storage wrapper, version |
| `js/engine.js` | ~230 | Canvas sizing, DPR, camera, shake/flash, vignette, grain, text and panel primitives |
| `js/theme.js` | ~230 | The palette and type system, the environment value ladder, hit-free UI primitives |
| `js/save.js` | ~195 | Versioned profile, migration, sanitising a corrupt save, ranks |
| `js/audio.js` | ~495 | WebAudio graph, synthesized SFX, generative score, alarm colour |
| `js/input.js` | ~260 | Keyboard, mouse, thumbstick, plates, step-latched presses |
| `js/sight.js` | ~420 | Tiles, line of sight, light map, cone polygons, A* navigation |
| `js/levels.js` | ~1120 | Seven 26×18 plans, the tile builder, the static painter, the minimap |
| `js/entities.js` | ~970 | Player, guards, bodies, coins, particles, collision, all entity drawing |
| `js/ai.js` | ~380 | Senses, patrol, investigation, the call, the alarm, the chase and the grab |
| `js/ui.js` | ~930 | Title and ledger, HUD, end card, death card, pause, settings, help, touch |
| `js/game.js` | ~1620 | State machine, world, the five verbs, fixed-step loop, world render pass |

## The loop

```
requestAnimationFrame
  ├─ dt = min(now - last, 0.25 s)
  ├─ accumulate; while acc ≥ 1/60 and steps < 4:
  │     Input.beginStep()      // snapshot presses for exactly this step
  │     update(1/60)
  ├─ render(dt)
  └─ Input.endFrame()
```

`Input.beginStep` moves the live press sets into a step snapshot and empties the live sets.
A press that arrives between frames is seen by the next simulation step; a press is never
consumed twice by two steps in one frame, and never dropped by a frame with no step.

Update order inside a job:

```
pause → zoom → dash intent → player movement → actions/strike/catch → coin
      → guard senses and states → coins → particles → prompts → house search
      → tutorial → camera → completion
```

## Rendering

The world pass, in order:

1. Static level canvas, clipped to the camera view.
2. Doors and the exit pad.
3. `darkMap` — a world-size plate of near-black with every lamp cut out of it
   (`destination-out`), so light is real shadow-cast light, not a tint.
4. `glowMap` — the colour of the same lamps, added back at low alpha.
5. `edgeCanvas` — wall hairlines and floor-facing brass trim.
6. A cold top-down wash, the counterweight to the warm lamps.
7. Trap rings, the footstep-radius ring, the escort tether.
8. Guard cones: a hard 1 px boundary, a near-to-far fill falloff and a facing tick.
9. Coins, bodies, guards, the strike affordance, the player, the dash preview, particles.
10. Objective pips, vignette, alarm tint, grain, HUD.

Each level's static canvas, `darkMap`, `glowMap` and `edgeCanvas` are built once on load and
kept only for the current level. `Levels.clearExcept(i)` drops the rest when a job starts.

## Sight

`Sight.segment()` walks a ray between two points in tiles of 34% and asks each tile whether it
blocks. Walls and tall furniture always block; a closed door blocks; low furniture blocks only
when the target is crouched. Guard cones and light polygons use the same `ray()` primitive, so
what you see is what the AI tests. `Sight.lightAt()` sums the falloff of every lamp with a clear
line to the point. `Sight.Nav` is an 8-connected A* on the tile grid with line smoothing; vents
and hide spots are excluded from the guard grid, which is what makes a vent a quiet route.

## Guard state machine

| State | Entered when | Behaviour |
|---|---|---|
| `patrol` | default | Walks the waypoint loop; opens closed doors it meets |
| `wait` | waypoint reached | Stops and sweeps the lamp across an arc |
| `static` | no path and no speed | Holds a post and sweeps slowly |
| `investigate` | noise heard, or suspicion ≥ 0.34 | Walks to the point, looks around, returns |
| `call` | suspicion reaches 1.0 | Stops, faces you, points: a 1.3 s radio call that advances only while he sees you |
| `alert` | the call completes, or the alarm is up | Chases the last seen point, grabs at 24 px, re-searches after 3.5 s lost |
| `search` | lost the player during alert | Picks points around the last sighting for 5.5 s |
| `return` | nothing found | Walks the first waypoint down, suspicion falls |
| `flee` | the target, when the alarm is up | Runs from the player toward his safe corner |

The player's first grab starts a 0.9 s `catch` object; the guard is stunned 1.8 s and cannot
grab again for 2.2 s. The second grab ends the job. `world.strike` is a small state machine of
its own: `windup` (0.22–0.62 s) → `scuffle` (1.0 s, three presses) → kill or throw-off.

## Save

One key, `velvetknife.profile`, version 2:

```js
{
  version: 2,
  progress: { "0": { rank: "ghost", time: 58, detections: 0, alarms: 0, kills: 1, ... } },
  unlocked: 3,
  hardUnlocked: false,
  settings: { master: 0.85, music: 0.5, sfx: 0.8, shake: true, reducedMotion: false, ... },
  stats: { missions, ghost, silent, messy, kills, time, alarms },
  flags: { seenIntro: false, seenBrief: {}, seenTips: {} }
}
```

A missing, foreign, older or unparseable profile is healed to defaults; a v1 profile is
migrated. Every write is wrapped: private mode or a full quota cannot throw into the loop.

## PWA and hosting

- `manifest.webmanifest` uses relative `start_url` and `scope`, so it works under a subpath.
- `sw.js` caches only same-origin shell URLs, listed relative to its own location; the
  `velvet-knife-v4` cache is replaced wholesale on activate. Registration uses a relative
  `register('sw.js')`, and is skipped on `file://`.
- Fonts are self-hosted woff2 files under `assets/fonts/`; no CDN request at runtime.
- GitHub Pages workflow uploads the repository root as the artifact. There is no build step.

## Performance

The simulation is O(guards × rays) for cones and O(1) otherwise; particles are capped at 240.
Rendering clips every static plate to the camera view and skips guards, doors and traps outside
it. In headless Chrome (SwiftShader, no GPU) the page runs at the environment's rAF cap within
0.3 fps of an empty page: the frame cost is in the compositor, not the game. No per-frame
allocation takes place in the hot loop apart from short-lived strings in text drawing.
