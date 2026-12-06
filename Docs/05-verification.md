# VELVET KNIFE — verification

This is the log of the pass that was actually run, not a plan. Every item below was executed in
headless Chrome against the game served from a nested path, which is how GitHub Pages serves a
project site.

## Environment

- Chrome (headless, SwiftShader — no GPU), driven by Playwright.
- Desktop viewport 1280×720; phone viewport 844×390 at 2× DPR with touch emulation.
- URL: `http://127.0.0.1:8766/velvet-knife/index.html` — a static server run from the parent
  directory, so the game lives under a subpath exactly as it will on Pages.
- Also loaded from `file:///…/velvet-knife/index.html`.

## Results

| Check | Result |
|---|---|
| First load, nested path | No console errors, no warnings, no failed requests |
| Fonts (Playfair Display, IBM Plex Sans/Mono) | `document.fonts.check` true for display, italic, UI and mono faces |
| Manifest | `manifest.webmanifest` 200; icons 192/512/maskable present |
| Service worker | Registered at `/velvet-knife/sw.js`, controller on the same scope |
| Title, ledger, brief, settings, how-to-play | All render; screenshots captured |
| All seven jobs, start → mission complete | Completed; ranks ghost ×6, messy ×1 (the scripted run stood beside a bodyguard) |
| Death | Three hits; dead screen with the guard's name as the cause |
| Pause / resume / settings from pause / back | State returns correctly; world preserved |
| Settings persisted | Master volume change survived a reload |
| Window resize 844×390 → 1920×1080 → 1280×720 | No errors, canvas and HUD re-laid out |
| Save reload | Recorded time survived; ledger rank shown |
| Corrupted save (`{not json`) | Healed to defaults, `Save.corrupt` true, game playable |
| Offline reload after one visit | Boots to title, `started` true, no network |
| Touch | Pointer stick moved the player 89 px; crouch plate toggled; plates inside the viewport |
| Keyboard focus | 12 × ArrowDown + Enter still opens a brief; no stuck focus |
| Long run (60 s, alarm up, responders) | No errors; JS heap 2.73 → 2.52 → 2.30 MB (no growth); audio context running |
| `file://` load | Boots, fonts load, a job starts |

Screenshots for each screen are in `Shots/`: `title`, `ledger`, `brief`, `gilded-hour`,
`kill`, `alarm`, `ivory-club`, `winter-palace`, `results`, `settings`, `how-to-play`,
`pause`, `dead`, `phone`.


## Click-kill and detection pass — 6 December 2026

Re-run after the control change: the kill is a left click, the cones are red, and a guard who
catches you gets a short grace before the alarm.

| Check | Result |
|---|---|
| Click a guard in reach and unaware | Dies; a 0.2 s lunge, one blade flash, body drops, score counts one kill |
| Click a guard out of reach | No kill, no noise; the click answers `OUT OF REACH` |
| Target in all seven jobs | Each target dies to a single click from 40 px behind, once his escort is out of the room; all seven checked |
| Target with his escort alive | Click refused with `KILL HIS ESCORT FIRST`; no damage, no body |
| Heavy escort (elite) | Takes a 0.45 s strike and makes 210 px of noise; dies to one click when isolated |
| Chandelier | One click drops it on a guard beneath: body, 520 px of noise, the fixture is spent |
| Spotted grace | At 0.25 s the guard is `spotted`, alarm still false. Break the line: state falls to `investigate` at 0.61 awareness, no alarm. Stay in the cone: `alert` at 1.4 s, radio, alarm |
| Touch | The knife plate kills the marked guard in reach; a tap on a guard in the right/centre of the screen kills; the left stick does not |
| Red cones and marks | Patrol cones red at low alpha; suspicion adds a filling ring and `?`; spotted/alert show the hard `!` |
| Console | No page errors, no console errors during the above runs |
| Geometry | `node tools/check-levels.js` → all seven plans pass after the new traps and escorts |

Honest limit: each target was reached by teleporting into his room for this test. The route into
every room is covered by the geometry check and the earlier scripted completions, but a fresh
human playthrough of all seven under click-kill rules was not recorded in this pass.

## Live deployment

After the push, the same checks were run against the real Pages URL,
`https://sourav1465.github.io/velvet-knife/`, served from the `/velvet-knife/` subpath:

| Check | Result |
|---|---|
| HTTP status and boot | 200; title screen, `started` true |
| Console | No errors, no warnings, no failed requests |
| Start a job on the live URL | Play state, level I loaded |
| Click-kill on the live URL | A guard 40 px away, unaware: one click, dead, one kill counted; no console errors |
| Click copy on the deployed build | `js/ui.js` carries "Kill a guard in reach and unaware"; README carries "Left click" and version 1.3 |
| Shell version | `sw.js` served with `velvet-knife-v2` and the page controlled by it |
| Service worker | Active at `https://sourav1465.github.io/velvet-knife/sw.js`, controlling the page |
| Manifest and icons | 200 for manifest, icon-192, icon-512, icon-maskable-512 |
| Fonts | Display face loaded on the deployed origin |
| Offline reload after one visit | Boots to the title with the network off |
| Repository | Public, default branch `main`, local HEAD equals `git ls-remote origin refs/heads/main` |

## Bugs found and fixed in this pass

1. **Rooms were black because lamps stood inside furniture.** The dining-room lamp, three box
   lamps and the club chandelier sat on tables; the shadow polygon collapsed at the first ray
   and cut no light at all. Lamps were moved and a build check now reports any light on a
   blocking tile.
2. **Multi-tile tables rendered with a black square behind them.** Each tile of a 2×2 table
   redrew its floor after the table had been painted, cutting the table in half. Furniture now
   paints from its top-left tile over the whole block.
3. **A runtime `ReferenceError: view is not defined`** in the key-pickup loop, from a culling
   guard applied to the wrong loop. Fixed, and the pick-up path re-tested.
4. **Point-blank shots missed.** A guard 13 px away fired and the round tunnelled through the
   player at 15 px per frame. Bullets now use a swept segment test. Measured before: player HP
   100 after four seconds of fire; after: 66 after the first round.
5. **Guards could not follow a patrol through a closed door** (movement blocked, path expected
   it open). Guards now push doors open with a noise event.
6. **Five level plans had a door joining a wall or an unreachable target** in the first draft.
   A geometry check now validates every plan: spawn, target and exit reachable; every door
   joins two walkable sides; no guard or key inside furniture.
7. **Level select, how-to-play and the title footer overflowed a 720 px viewport.** All three
   were rebuilt on measured row heights; the screens fit 390 px of height too.
8. **The alarm caption carried into the next mission.** Captions are cleared on job start.
9. **The first capture of the foyer was a black box** — the light cutout was too small and the
   lamp radius too low for the room. Radii and pools were raised and the room fill separated
   from shadow-casting lamps so furniture no longer throws spikes across the floor.

## Balance changes made after measurement

See the tuning table in [01-design.md](01-design.md). The measured detection time at 120 px in
a lit cone is now 1.1 s to suspicion and 2.1 s to the spotted `!`.

## Known limitations

- Hard mode hides the meter, guard marks and the objective chevron, but suspicion itself works
  the same way — it is a UI/awareness handicap, not a different AI.
- Guards cannot pass locked doors; every key is on the guards' side of its door.
- Bodies can be hidden in curtain recesses only.
- The alarm cannot be stood down; it lasts for the rest of the job.
- Frame rate was measured in headless Chrome, where the browser caps rAF near 29 fps; the game
  ran within 0.3 fps of an empty page, so frame cost is low, but 60 fps on a physical mid-range
  phone was not directly measured in this environment.
