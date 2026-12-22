# Neon Surge

An original 3D arcade combat racer for the browser, built with Next.js and Three.js.

Race seven AI rivals over three laps. Grab weapons from the track, drift through
corners for mini-boosts, chain style combos and unleash Overdrive.

Live: <https://neon-surge-racer.vercel.app>

## What's in v1.0

- **Next.js app** — React menu, results and pause screens; Three.js engine in `lib/game`
- **3 tracks** — Midnight Harbor (rain, raised bridge), Skyline Loop (figure-eight
  with a flyover crossing), Toxic Canyon (hills and chicanes)
- **3 cars** — Comet (balanced), Rampart (heavy armor), Wisp (fast, fragile)
- **3 rival levels** — Rookie, Pro, Elite
- **Driving model** — corner forces, shorter inside lines, slopes, handbrake drift
  with three boost tiers, perfect-launch start
- **8 weapons** with forward and rear fire
- **Style + combo + Overdrive** — hits, wrecks, drifts, close passes and dodges
- Detailed menu cards: track maps, length, corners, elevation, your records,
  car stats and weapon details
- Bloom, GPU particles, procedural music and engine audio, gamepad and touch controls

## Weapons

| Weapon | Forward (F) | Backward (G) |
| --- | --- | --- |
| Volt Darts | Three rapid darts | One heavy rear dart |
| Seeker | Homing lock-on shot | Short-range rear homing shot |
| Pulse Ring | Shockwave around you | Same |
| Spike Trap | Lobbed ahead | Dropped behind |
| Surge | Long speed boost | Ram boost that wrecks on contact |
| Aegis | Shield (2 hits / 7 s) | Same |
| Patch Kit | Restore 50% armor | Same |
| Storm Call | Lightning on up to 3 rivals ahead — change lanes to dodge | Same |

## Controls

| Key | Action |
| --- | --- |
| `WASD` / arrows | Drive |
| `Space` + steer | Drift (release for boost) |
| `F` / `G` | Fire forward / backward |
| `Q` | Cycle weapons |
| `E` | Overdrive (when meter is full) |
| `C` / `X` | Camera / look back |
| `R` | Reset car |
| `Esc` / `P` | Pause |
| `M` / `N` | Mute / music |

Gamepad: RT/LT throttle/brake, A drift, X fire, B fire back, Y Overdrive, LB/RB cycle.

## Run locally

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

## Deploy

Vercel detects Next.js automatically. If the project was created with the
"Other" framework preset, switch it to **Next.js** in Project Settings → Build.

## Project layout

```
app/            Next.js layout, page and global styles
components/     Game (engine host + overlays), Menu (cards), Hud
lib/game/       engine, world/track builder, driving + AI, combat, HUD, audio, particles
```
