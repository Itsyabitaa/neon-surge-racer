# Neon Surge

A Blur-inspired 3D arcade combat racer that runs in Chrome.

Race seven AI rivals over three laps on a neon city circuit. Pick up known
power-ups from the track, carry up to three, and fire them forward or backward.

> This is an original fan-inspired prototype. It does not use Blur assets,
> branding, cars, or tracks.

## Play

**Status: in progress — live on Vercel**

Play it here: <https://neon-surge-racer.vercel.app>

Every push to `main` deploys automatically through Vercel's Git integration.

## What's in v0.2

- Detailed neon city: gradient night sky, moon, mountains, rain, billboards,
  rooftop trim, antennas, water towers and trackside lighting
- Track detail: curbs, glowing guard rails, checkered start line, grid slots,
  chevron signs, holo rings, cones and a lit start gantry
- Detailed cars: splitters, fenders, mirrors, roof fins, wheel spokes,
  headlight beams, exhaust flames, brake lights and racer name labels
- Richer HUD: race clock, standings, race progress, armor value and speed bar
- Power-up pads with light beams and glowing bases

## Power-ups

- **Bolt** — three fast energy shots
- **Shunt** — homing missile that spins rivals out
- **Barge** — radial blast that shoves nearby cars away
- **Mine** — drop it behind you or throw it forward
- **Nitro** — speed boost, or reverse-fire it as an air brake
- **Shield** — temporary protection from attacks and damage
- **Repair** — restore armor
- **Shock** — lightning domes ahead of the race leader

## Controls

| Key | Action |
| --- | --- |
| `WASD` / arrow keys | Drive |
| `F` | Fire selected power-up forward |
| `G` | Fire selected power-up backward |
| `Q` | Cycle power-up inventory |
| `Space` | Handbrake |
| `R` | Reset car to the racing line |
| `P` / `Esc` | Pause |
| `M` | Mute |

## Run locally

The game uses an ES module and Three.js from a CDN, so serve the folder over
HTTP instead of opening the file directly:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000> in Chrome.

## Tech

- Three.js / WebGL
- Vanilla JavaScript ES modules
- HTML + CSS HUD and minimap
- Web Audio engine and effects sounds
- No build step

## Roadmap

- Online multiplayer lobby and race rooms
- More tracks and car classes
- Drift scoring and fan challenges
- Gamepad support
- Replay / photo mode
