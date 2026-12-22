# Neon Surge

A Blur-inspired 3D arcade combat racer that runs in Chrome.

Race seven AI rivals over three laps on a neon city circuit. Pick up known
power-ups from the track, carry up to three, and fire them forward or backward.

> This is an original fan-inspired prototype. It does not use Blur assets,
> branding, cars, or tracks.

## Play

**Status: in progress — deployment setup**

Once GitHub Pages is enabled for this repository, the game will be playable at:

<https://itsyabitaa.github.io/neon-surge-racer/>

Every push to `main` deploys automatically through the
`Deploy to GitHub Pages` GitHub Actions workflow.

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
