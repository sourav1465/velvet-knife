# VELVET KNIFE — verification

The log of the pass actually run for version 2.0.0, on 6 December 2026. Not a plan: every row
below was executed against the build in this repository.

## Environment

- Chrome stable, headless (`/usr/bin/google-chrome`), SwiftShader — no GPU. Driven with
  `puppeteer-core`.
- Desktop viewport 1280×720. Phone viewport 844×390 at 2× DPR, touch and mobile emulation.
- URL: `http://127.0.0.1:8766/velvet-knife/index.html` — a static server run from the parent
  directory, so the game lives under a subpath exactly as GitHub Pages serves it.
- Also loaded from `file:///…/velvet-knife/index.html`, and reloaded with the browser offline
  after one online visit.
- Geometry: `node tools/check-levels.js` (all seven plans), plus a spawn check for every alarm
  responder.

## Flow — all seven jobs

| Check | Result |
|---|---|
| Title → job I | Title tap and Enter both start job I; the end card continues to job II |
| Job I The Gilded Hour, start → end card | Done; rank ghost/messy depending on the run; no errors |
| Job II The Service Stair, start → end card | Done; no errors |
| Job III Table for Two, start → end card | Done; no errors |
| Job IV Backstage, start → end card | Done; no errors |
| Job V The Fifth Balcony, start → end card | Done; no errors |
| Job VI The Dressing Room, start → end card | Done; no errors |
| Job VII Curtain Call, start → end card | Done; no errors |
| Same seven on the 844×390 touch viewport | All seven done by tapping the target and reaching the exit; no console or page errors |
| End card confirm | Enter / tap starts the next job directly; job VII returns to the title ledger |
| Death → retry | `R` or a tap: state was `dead`, then `play` in **79 ms**, elapsed 0.05 s, `catches` reset to 0 |
| Pause / resume / settings from pause / back | World preserved through pause → settings → pause → play (elapsed 0.75 s, same world object) |
| Focused keyboard menu | Arrow keys + Enter open How to play; Escape returns; no stuck focus |
| Ledger unlock | A fresh profile shows six `SEALED` rows and begins at job I; clearing a job unlocks the next |

Each scripted flow run positions the player for the strike and for the exit; the strike, the
kill, the alarm, the rank and every screen transition run through the real rules. As a second
check, a keyboard-driving bot with no teleports finished all seven across runs: best times
28.6 s (I), 27.6 s (II), 28.5 s (III), 41.7 s (IV), 29.6 s (V), 41.2 s (VI), 45.9 s (VII).
Those are optimal routes; a first run that reads the room and hides a body runs into the
45–90 s target.

## Mechanics, measured

| Check | Result |
|---|---|
| Dash coil and release | Preview object present at coil 0.23 s; travelled 52.2 px; 0.9 s cooldown; silent (no footstep noise) |
| Dash preview honesty | Landing ring is red when the landing point is inside a cone with line of sight, gold when clear; a wall between player and landing sets `blocked` |
| Garrote | Behind an unaware man, `E` starts a 0.22 s wind-up; he dies at 0.22 s; no noise; body created |
| Scuffle | Starting a strike while the guard turns: phase becomes `scuffle`; three `E` presses resolve it; losing it throws the player off and starts a call |
| Escort rule | Strike on a target with a living elite within 170 px is refused with `HIS MAN IS WATCHING`; a dashed tether is drawn; killing the escort clears it |
| Coin | 2 → 1 coin, projectile lands, 300 px noise; one guard enters `investigate` |
| Coin versus a wall | A coin stops at the first wall on its line; it cannot land through geometry |
| Body hide | A body at a curtain recess plus 1.35 s of held `E`: `hidden=true`, kind `curtain`, hold ring completes at 1.1 s |
| Body drag | Speed ×0.55 and 150 px of step noise while dragging; dropping and re-grabbing works |
| Call | From first visibility to `call` 1.15 s; call completes 1.22 s later and raises the alarm |
| Call cut by a wall | At `call` 0.25 s, breaking line of sight: state falls to `investigate`, `callT` −0.01, `alarm=false` |
| Call cut by the knife | Striking the caller becomes a scuffle; winning it kills him with `alarm=false` |
| Alarm | Two responders enter from the service doors, every guard turns to the last seen point, target runs; end card rank `messy`, cost “The alarm went up.”; job still finishes |
| First catch | `catch` starts, `catches=1`, 0.9 s struggle, player alive and free, guard stunned 1.5 s left, cannot re-grab for 2.2 s |
| Second catch | Player dies; `CAUGHT` card with the guard's name; one key restarts |
| Rank / cost | Ghost for a clean target-only run; messy when a body is found or the alarm goes up; the second line names the cause |
| Trap | Ring is only armed within 56 px of the fixture and when a guard is beneath; dropping it kills through an escort, 520 px noise, one use |

## Phone

| Check | Result |
|---|---|
| Layout at 844×390 | Stick at the lower left; action, dash, crouch and coin plates inside the right edge; pause at the top right; no overlap |
| Stick | Touch drag moved the player 55.3 px; the plate does not fire while a menu is open |
| Crouch plate | Toggles `player.crouch` and lights the plate |
| Dash plate | Hold 0.22 s: coil 0.23 and a preview; release: travelled 57.2 px |
| Tap a guard in reach | Killed the target with one tap (screen-to-world coordinates, settled camera) |
| Tap the action plate | Killed the target when the knife mark was up |
| Completion | All seven jobs reached the end card on the phone viewport; no errors |
| Portrait | “Turn the device” overlay covers the screen when held in portrait |
| Help / settings | Both fit the 390 px height with back buttons reachable; settings laid out in two columns |

## Stability, save and hosting

| Check | Result |
|---|---|
| Console and page errors | Zero across every run above (desktop, phone, offline, file://, long run) |
| Failed asset loads | None observed; the service worker was active on the nested scope |
| Service worker | Registered and active at `/velvet-knife/`; cache `velvet-knife-v4` |
| Offline reload after one visit | Boots to the title, `VK.Game.started` true, and a job runs to the end card offline |
| `file://` | Boots, fonts check true, starts a job, and completes it |
| Save reload | A recorded rank and time survive a page reload and appear in the title ledger |
| Corrupted save (`{not json`) | Healed to defaults, `Save.corrupt` true, still playable |
| Settings persistence | Master 0.4 and high contrast survived a reload |
| Resize 844×390 → 1920×1080 → 1280×720 | No errors; game state preserved; canvas and HUD re-laid out |
| Long run, 30 s hidden in a curtain, patrols live | 1,099 rAF callbacks (~36 fps in SwiftShader), heap 4.21 → 4.42 MB, no errors, player alive |
| Geometry | `node tools/check-levels.js` → all seven plans pass; every alarm spawn starts on walkable ground |

## Live deployment

After `main` was pushed at 18:59 UTC on 6 December 2026, the published build was checked at
`https://sourav1465.github.io/velvet-knife/` in a fresh headless Chrome profile:

| Check | Result |
|---|---|
| Live version | `VK.VERSION` is `2.0.0`; README on the site starts “Version 2.0” |
| Live boot | Title, ledger with seven rows, Playfair font check true |
| Live job | Enter starts job I: 4 guards, dash object, 2 coins, state `play` |
| Live completion | Target strike and exit reach the end card (`ghost` on the run checked) |
| Live phone | 844×390 touch viewport: `Input.isTouch` true, Begin tap starts job I |
| Live offline | After one visit, offline reload boots with `Game.started` true |
| Live errors | No console errors, no page errors, no failed requests |

## Screenshots

Taken from the running build: `title` (with the ledger), `gilded-hour`, `ivory-club`,
`winter-palace`, `kill`, `alarm`, `dead`, `results`, `pause`, `settings`, `how-to-play`,
`phone`.

## Known limitations

- No mid-job save; a job is one sitting, deliberately.
- Guards do not use vents, so a vent is a guaranteed quiet route once found.
- The alarm has no quiet resolution; it stays up for the rest of the job.
- The end card reports the first cause in its list (alarm, then body, then extra bodies, then
  noise, then detection), not a full post-mortem.
