# Embedding Nara Motion

Use Nara Motion inside any three.js scene with ES modules and an import map for `three`. See [examples/minimal/](../examples/minimal/) for a complete playable page.

## Load and step

Serve the repository over HTTP so `loadBuilt()` can `fetch` the banks in `data/` (for Node.js or preloaded `Float32Array` buffers, call `createBuilt(...joined(poses, crouch))` from `src/body/character.js` and attach `createArms(rig, actor, ...weapons)` from `src/weapons/handling.js`).

```js
import * as THREE from 'three'
import { loadBuilt } from './src/body/character.js'

const scene = new THREE.Scene()
const character = await loadBuilt()
scene.add(character.actor)
character.matcher.reset() // call once before stepping; accepts (x, z, yaw)

// dt in seconds (clamp <= 0.1), target world velocity (vx, vz) in m/s.
// Pass a 4th argument (facing radians) to strafe while looking that way; omit to face travel.
character.matcher.step(1 / 60, 0, 2.9)
```

Units are metres, seconds, and radians: `+Y` is up, yaw `0` faces `+Z`, and her left is `+X`.

## Read state and feed input

- `matcher.state`: `{ x, z, yaw, speed, vx, vz, contact: { left, right }, clip, turning, kneel }`.
- `matcher.acting`: `null` or the active event `{ name, kind, mirror, ... }`.
- `matcher.arms.state`: `{ kind, phase, aim, guard, solo, kick, flash, shots, error }` (`phase` is `'away' | 'draw' | 'ready' | 'stow'`; watch `shots` increase to spawn tracers).

```js
import { steer, follow } from './src/app/input.js'

const { matcher } = character
const { state, actions, arms } = matcher
const held = new Set(['KeyW', 'ShiftLeft'])
const wish = steer(held, Math.PI, { low: false, aiming: false })
matcher.low = false
matcher.step(1 / 60, wish.x, wish.z, wish.facing)
const camYaw = follow(Math.PI, state.yaw, state.speed, 1 / 60)

actions.fire('jump') // 'jump' | 'slide' (>2.5 m/s) | 'evade' ('left'|'right'|'back') | 'vault'
arms.fire('rifle')   // 'rifle' | 'pistol' | 'aim' | 'fire' | 'lower' | 'reload' | 'stow'
arms.tilt(0)         // vertical aim pitch in radians (positive looks down)
```

## Add walls and obstacles

Boxes use `{ x, z, width, depth, height, base }` in world metres (`x, z` centre, `base` bottom `y`). Use `brake` before `step` so she decelerates cleanly, `push` after `step` to enforce the `0.5 m` body clearance, `arms.walls` for muzzle pullback, and `matcher.wall` for one Z-aligned vault barrier (~0.86 m tall).

```js
import { brake, push } from './src/app/collision.js'
import { ahead, barrier } from './src/motion/obstacle.js'

const wall = { x: -4, z: 4, width: 0.3, depth: 8, height: 2.6, base: 0 }
const vaultBox = { ...barrier, x: 0, z: 4 }
matcher.wall = vaultBox
arms.walls.push(wall)

const go = brake(wish, state, [wall])
matcher.step(1 / 60, go.x, go.z, go.facing)
const d = push(state, [wall])
state.x += d.x; state.z += d.z
character.actor.position.x += d.x; character.actor.position.z += d.z
if (ahead(state, vaultBox)) actions.fire('vault', vaultBox)
```

## Change the look (mannequin or suit)

```js
character.wear(false) // procedural mannequin (default)
character.wear(true)  // procedural suit, helmet, pack, and suit-fitted holsters
```

The rifle, pistol, and thigh holster are children of `character.actor` and stay visible in both modes (hide them on `character.actor` or use `createBuilt()` without `createArms()` if you want no weapons).

## Custom GLB or VRM skin

```js
character.wear(false)
character.rig.model.traverse(o => { if (o.isMesh) o.visible = false })
const { skeleton, bones } = character.rig
const hipsBind = skeleton.boneInverses[skeleton.bones.indexOf(bones.Hips)].clone().invert()
const hipsNow = bones.Hips.getWorldQuaternion(new THREE.Quaternion())
```

**Skeleton (93 bones in `rig.bones` / `rig.skeleton.bones`):**

- **Core (21):** `Hips`, `Spine`, `Chest`, `Neck`, `Head`; left/right (`L`/`R`): `Thigh`, `Shin`, `Foot`, `Toe`, `Clavicle`, `UpperArm`, `Forearm`, `Hand`.
- **Fingers (30, `L`/`R`):** `Index01`–`03`, `Middle01`–`03`, `Ring01`–`03`, `Little01`–`03`, `Thumb01`–`03`.
- **Procedural helpers (42, optional for custom skins):** `Lumbar01`, `Lumbar02`, `Thorax01`, `Thorax02`, `Neck01`, `Neck02`; `L`/`R`: `ArmRoll01`–`02`, `ForearmRoll01`–`03`, `ThighRoll01`–`02`, `ShinRoll01`–`02`, `Armpit`, `Deltoid`, `Elbow`, `ElbowPit`, `Wrist`, `Glute`, `Groin`, `Kneecap`, `KneePit`.

**Bind pose:** Standing **A-pose**, 1.75 m tall, soles at `y = 0` in `actor` space (`rig.model.position.y = 1.633`), facing `+Z`, `+Y` up, left `+X`. Key floor-space positions: `Hips (0, 0.935, -0.019)`, `Spine (0, 1.113, -0.014)`, `Chest (0, 1.288, -0.021)`, `Neck (0, 1.459, -0.022)`, `Head (0, 1.534, -0.022)`, `ClavicleL/R (±0.030, 1.393, 0.007)`, `UpperArmL/R (±0.180, 1.413, -0.023)` angled ~32° out to `ForearmL/R (±0.345, 1.150, -0.048)` and `HandL/R (±0.451, 0.916, 0.010)`, `ThighL/R (±0.093, 0.925, -0.020)`, `ShinL/R (±0.111, 0.509, 0.016)`, `FootL/R (±0.123, 0.116, -0.037)`, `ToeL/R (±0.123, 0.020, 0.089)`. Long limb bones point down along local `+Y` with local `+Z` forward; trunk, clavicles, and feet have identity bind rotation.

**What is not done for you:**

- **Loading and retargeting:** No GLB/VRM loader or runtime retargeter is included. Unless your mesh is authored directly on Nara's A-pose skeleton and bound with `skinnedMesh.bind(rig.skeleton, new THREE.Matrix4())`, you must map bone names, align VRM/Mixamo T-poses (and VRM 0.x `-Z` facing) to Nara's A-pose, and apply bind-pose delta rotations each frame after `matcher.step()`.
- **Proportions and clearance:** Foot locking, leg IK, arm-body clearance (`clearance.js`), vault hand plant, and weapon grips are calibrated to Nara's 1.75 m proportions. Different limb lengths or bulkier bodies will float, sink, or clip unless scaled or retargeted.
- **Skinning shader and extras:** The built-in mannequin uses custom 8-weight dual-quaternion skinning; standard `SkinnedMesh` uses 4-weight linear blend skinning. Blendshapes/expressions, VRM spring-bone physics, custom weapon grip offsets, and non-flat terrain (slopes/stairs) are not provided.

## Cost per frame

Measured in Node.js 22 across all banks (172,812 rows at 60 Hz):

- **Load:** ~56 MB in `data/` (`poses` 48 MB, `crouch` 5.9 MB, `actions` 1.5 MB, `weapons` 0.2 MB); ~2–3 s one-time CPU init to build the mannequin and search tables.
- **CPU (`matcher.step`):** ~0.45–0.50 ms mean/frame for idle, locomotion, and crouch; ~0.75 ms mean/frame armed/aiming; occasional 2–5 ms spikes on frames that run a linear motion-matching search.
- **GPU:** Mannequin is 1 `SkinnedMesh` (~62.5k tris; ~117k tris with stowed weapons); suit is 17 meshes (~160.6k tris; ~215k tris with weapons), all with `frustumCulled = false`.
