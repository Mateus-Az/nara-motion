# Nara Motion

[Português (Brasil)](README.pt-BR.md)

Nara Motion is a motion-matched third-person character movement system for the browser, built on three.js with no build step. It runs directly as ES modules, combines captured locomotion, crouch, action, and weapon takes at 60 Hz, and includes a browser viewer with 44 scripted test routes alongside interactive keyboard and mouse control.

![Nara Motion viewer](docs/viewer.jpg)

## Quick start

Requires Node.js 22 or newer.

```sh
git clone <repository-url>
cd nara-motion
npm install
npm start
```

Open `http://127.0.0.1:8737` in a desktop browser. Use the sidebar to play any of the 44 test routes or click the control button to drive the character directly.

## Controls

In interactive control mode:

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` (or arrow keys) | Move |
| `Shift` | Run |
| `Alt` | Toggle walk or jog |
| `C` | Toggle crouch |
| `Space` | Jump, or vault near the obstacle |
| `Q` / `E` | Evade left / right |
| `S` + `Q` or `E` | Evade back |
| `V` | Slide while running |
| `H` | Knock her over |
| `1` | Draw or stow rifle |
| `2` | Draw or stow pistol |
| Right mouse | Aim (draws rifle if unarmed) |
| Right + left mouse | Fire |
| `R` | Reload |
| Mouse drag / wheel | Orbit camera / zoom |
| `Esc` | Leave control mode |

## What is inside

- **Motion matching**: Searches 60 Hz pose banks by foot positions, foot velocities, pelvis velocity, and future trajectory, selecting frames that match the requested direction and speed.
- **Inertialised transitions**: When the matcher switches takes or enters and leaves an action, pose offsets and angular velocities decay continuously to zero instead of cross-fading two clips.
- **Foot locking**: Contact flags in each frame lock planted feet to the floor and solve leg lengths so feet stay in place during stance and release when lifting off.
- **Joint limits**: Arms, wrists, shoulders, and head are constrained to anatomical ranges, with easing near the ends of each range.
- **Weapon handling**: Rifle and pistol draw, stow, aim, fire, reload, wall-clearance pullback, and two-handed grip solving layered on top of locomotion and crouching.
- **44 test routes**: Scripted movement sequences covering gaits, directions, turns, crouching, jumps, evades, slides, vaulting, falls, and weapons, used both in the viewer and by the automated test suite.

## Using it in your own three.js scene

`loadBuilt()` in `src/body/character.js` loads the binary banks from `data/` using `fetch`, builds the skeleton, base mannequin, suit, matcher, actions, and weapon handler, and returns an object whose `actor` is a `THREE.Group`.

```js
import * as THREE from 'three'
import { loadBuilt } from './src/body/character.js'

const scene = new THREE.Scene()
const character = await loadBuilt()
scene.add(character.actor)

// false shows the base mannequin; true shows the suit
character.wear(false)

// Step once per frame with delta time in seconds and target world velocity (vx, vz) in m/s.
// Pass a fourth argument (facing angle in radians) to strafe while looking in a direction.
function animate(dt) {
  character.matcher.step(dt, 0, 2.4)
}
```

Optional controls exposed on `character.matcher`:

- `character.matcher.low = true` to crouch.
- `character.matcher.actions.fire('jump')` (also `'slide'`, `'evade'`, `'vault'`, `'knockdown'`).
- `character.matcher.arms.fire('rifle')` (also `'pistol'`, `'aim'`, `'fire'`, `'lower'`, `'reload'`, `'stow'`).
- `character.matcher.ragdoll.hit({point, impulse})` to knock her down with a blow of your own, in world metres and N s. She falls, lies still and gets up by herself.
- `character.matcher.reset()` to return to the origin and neutral state.

Because `loadBuilt()` resolves `data/*.bin` and `data/*.json` relative to `src/body/character.js` via `fetch`, serve the repository files over HTTP (or pass preloaded `Float32Array` banks directly to `createBuilt(data, ranges)` in Node.js).

## Project layout

```text
index.html          Browser viewer entry page
server.mjs          Local static HTTP server (defaults to 127.0.0.1:8737)
src/
  app/              Viewer loop, keyboard/mouse input, camera, scene, interface, and 44 routes
  body/             Skeleton rig, mannequin, procedural bones, and character loader
  motion/           Motion matcher, pose format, inertialisation, foot locking, joint limits, actions
  ragdoll/          Falling with weight, coming to rest, and getting up
  suit/             Procedural suit, helmet, and pack geometry
  weapons/          Rifle and pistol geometry, weapon state machine, and hand solving
data/               60 Hz binary pose banks (.bin) and metadata (.json)
test/               Node test runner suites (node --test)
tools/              Offline take extraction, Kimodo conversion, range-of-motion, and regression tools
docs/               Architecture and data pipeline documentation
```

## Limits

- Experimental; APIs and internal formats are subject to change.
- Single character per matcher instance.
- Flat ground plane only (no slopes, stairs, or uneven terrain).
- Interactive control is intended for a desktop browser with a GPU.

## Documentation

- [Embedding guide](docs/EMBEDDING.md) and [minimal playable example](examples/minimal/)
- [Architecture](docs/ARCHITECTURE.md)
- [Motion data and extraction](docs/DATA.md)
- [Contributing](CONTRIBUTING.md)

## Licence

Source code is licensed under the Apache License 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE).

The motion data in `data/` is not covered by the Apache 2.0 licence. Each dataset keeps its own terms, described in [data/README.md](data/README.md) and [NOTICE](NOTICE).
