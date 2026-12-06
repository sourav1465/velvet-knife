# VELVET KNIFE — art direction and type system

Written before the interface was built, and the only sheet any screen is allowed to follow.

## The idea

A 1927 assassination picture, seen from above. Not neon, not cyberpunk: black wool, ivory
paper, cut-crystal light, brass fittings, and blood only where it means something. The screen
should feel like a lit window at night — most of it is dark, and the light has a source you can
point at.

The camera is the accomplice. HUD language is a hotel ledger: thin rules, small capitals,
numbers set in a monospace face, everything left-aligned to a grid. No badges, no chips, no
rounded cards floating on gradients.

## Palette

These exact values live in `js/theme.js` and no screen may invent another colour.

| Token | Hex | Used for |
|---|---|---|
| `ink` | `#0B0C10` | page and world background, modal scrim base |
| `coal` | `#12141A` | panels, menu plate, HUD plate |
| `slate` | `#1B1E26` | raised rows, hover fill, input wells |
| `wire` | `#2A2E38` | dividers, inactive strokes |
| `ivory` | `#EDE6D6` | primary type, the knife glint |
| `parchment` | `#B7AD9A` | body copy, secondary type |
| `ash` | `#7C7768` | tertiary type, disabled, locked |
| `brass` | `#A98442` | structural strokes, rules, focus |
| `gold` | `#D6B26A` | selection, active rank, the one live accent |
| `blood` | `#9E2530` | alarm, death, exposed detection |
| `wine` | `#43151D` | alarm fill, danger plate |
| `steel` | `#7F93A8` | cold light, neutral information |
| `sage` | `#8FA383` | confirmation, silent rank |

Environment art is the only place the palette shifts, and only in floors, walls and carpets:

| Environment | Floor | Wall | Carpet | Trim | Lamp light |
|---|---|---|---|---|---|
| Marlowe Estate | `#2C2119` | `#171820` | `#4A1820` | `#B08C3C` | `#FFCF8A` |
| The Ivory Club | `#25161B` | `#120F15` | `#571225` | `#B9924A` | `#FFB074` |
| Winter Palace | `#1C212C` | `#10141D` | `#2B2544` | `#C6B98C` | `#A9C4E6` |

Guard light is a separate, slightly colder wash so a cone never reads as decoration.
No purple. No cyan. No gradient that does not start at a light source.

## Type

Two families, both self-hosted in `assets/fonts/` under the SIL Open Font License. No CDN at
runtime. `@font-face` is declared in `css/game.css`; the canvas waits for `document.fonts.ready`
before its first frame so no screen ever flashes a fallback face.

- **Display — Playfair Display 700** (and 400 italic for one pull quote per briefing). Level
  names, rank words, the wordmark, chapter numbers. Tracking `-0.01em` at display sizes,
  uppercase only for single words.
- **UI — IBM Plex Sans 400 / 500 / 600**. Body copy 15px/1.55, labels 11px uppercase with
  `0.16em` tracking at weight 500, actions 12px uppercase at 600.
- **Data — IBM Plex Mono 500**. Timers, counts, detection percentage, rank tables, the gear
  strip. Always tabular, always small.

Sizes step 11 / 12 / 15 / 18 / 24 / 34 / 52 / 96. Nothing in between.

## Spacing and geometry

- 4px base. Allowed steps: 4, 8, 12, 16, 24, 32, 48, 64, 96. Padding, gaps and offsets are
  always one of these. Nothing is nudged by eye.
- 12-column layout on anything wider than 900px, with 64px margins and a 24px gutter.
  Content is left-aligned to column 1. A centred block is only allowed for the pause plate and
  the two end-of-mission stamps.
- **Radius 0** for panels, buttons and inputs. The only circles in the game are in-world lights,
  the detection meter, the in-world lamps and the touch stick. No pills, no stickers.
- Stroke weights: 1px `brass` at 35% for a panel edge, 1px `wire` for a divider, 2px `gold` for
  the focused row (drawn as a left bar, not a glow). Nothing else.

## When a panel, stroke or glow is allowed

- **Panel**: only when content floats over the world (pause, briefing sheet, results). Fill
  `coal`, 1px brass edge, 24px inner padding, no shadow, no blur. At most one modal panel on
  screen.
- **Stroke**: a rule separates sections; it never decorates. Two rules on a screen maximum,
  plus panel edges.
- **Glow**: in-world light only — lamps, vision cones, the knife glint, muzzle flash, the
detection meter at 80% and above. The UI itself never glows. No text-shadow on body copy.

## Voice

Copy is written, not generated. Short sentences, concrete nouns, no exclamation marks, no
adjectives doing the work of facts.

- Title: `VELVET KNIFE`, underneath: `Seven houses. One knife.` — not a welcome message.
- Buttons name the action: `Begin the first job`, `Return to the floor`, `Try again`,
  `Set it down`. Not `Start`, not `Continue`, not `OK`.
- A locked level says why: `Finish The Gilded Hour first.` Not `Locked`.
- Rank words: `GHOST`, `SILENT`, `MESSY`. A rank line explains itself in one clause:
  `No one saw you. No one was found.`
- No lorem, no placeholder names: every target has a name, a title, and a reason.

## Icons

Drawn in code at 16px on a 1.5px stroke, geometric, never emoji. The set is fixed: knife,
coin, smoke, pistol, key, door, vent, eye, body, exit. If a screen needs a symbol that is not
in the set, it uses a word instead.

## Motion

- Camera: damped follow, `lambda 7`, clamped to the level. Never snaps except on respawn.
- Screens: opacity and a 12px rise, 220ms `outCubic`. No bounce. No scale.
- World transitions: a 400ms fade through `ink`, never a wipe.
- Reduced motion: no shake, no grain, no parallax, fades at 100ms. The detection ring still
  fills — it is information, not decoration.
