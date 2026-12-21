# Motion Data and Extraction

All runtime motion banks live in `data/` as paired `.bin` (raw little-endian `Float32Array`) and `.json` (metadata and frame ranges) files:

- `data/poses.bin` / `data/poses.json`: locomotion, turns, idle weight shifts, and armed locomotion takes.
- `data/crouch.bin` / `data/crouch.json`: crouched standing and crouched locomotion takes.
- `data/weapons.bin` / `data/weapons.json`: rifle and pistol draw, stow, aim, lower, and reload gestures.
- `data/actions.bin` / `data/actions.json`: one-shot action takes (jumps, evades, slide, obstacle vault).

## Frame layout

The binary format is defined in `src/motion/format.js` at 60 Hz (`hz = 60`). Each row has 84 `Float32` values (`width = 84`):

1. **19 local bone quaternions** (`x, y, z, w`, 76 floats):
   - Trunk and head: `Hips`, `Spine`, `Chest`, `Neck`, `Head`.
   - Left and right limbs (`L` then `R`): `Thigh`, `Shin`, `Foot`, `Clavicle`, `UpperArm`, `Forearm`, `Hand`.
   - `UpperArm` is stored relative to `Chest` so arm direction is independent of clavicle motion.
2. **Root and contact channels** (8 floats):
   - Pelvis position `(x, y, z)` in the moving floor frame (3 floats).
   - Floor velocity `(vx, vz)` in m/s (2 floats).
   - Yaw rate in rad/s (1 float).
   - Left and right foot contact flags (`0` or `1`, 2 floats).

Each `.json` file lists `ranges` as `[name, startFrame, endFrame, period]`, where `period` is the cycle length in frames for looped takes and `0` for non-looped takes.

## How takes are extracted

Offline extraction is handled by two scripts in `tools/`:

### 1. Converting generated `.npz` takes (`tools/kimodo.py`)

Generated takes stored as `.npz` files (SOMA skeleton with `posed_joints` and `global_rot_mats` at 30 Hz) are converted into a single JSON file before running the main extractor:

```sh
python3 tools/kimodo.py <dir-with-npz> <motion_codec/config.json>
```

The script:

- Maps SOMA joint names to the joint names expected by `tools/extract.mjs` (`Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Neck1`, `Head`, and left/right leg and arm chains).
- Extracts the neutral rest pose from `motion_codec/config.json`.
- Converts 3x3 global rotation matrices to unit quaternions.
- For files ending in `_loop.npz`, finds the lowest-difference stride period (12 to 23 frames) and unwraps three consecutive laps so the downstream extractor can detect a full stride.
- Writes `<dir-with-npz>/kimodo.json`.

### 2. Retargeting and packing banks (`tools/extract.mjs`)

`tools/extract.mjs` reads BVH captures and `kimodo.json`, calibrates each performer, retargets every frame to Nara's skeleton (`src/body/rig.js`), filters noise, mirrors eligible takes, and writes the `.bin` and `.json` outputs:

```sh
node tools/extract.mjs <poses|crouch|weapons> <captures folder> [output folder]
```

Expected subfolders inside the captures folder:

- `cmu/` for CMU BVH files (scaled from CMU units, `0.056444` m, `ZYX` Euler order).
- `Male1/`, `Male2/`, `Female1/` for ACCAD BVH files (centimetres to metres, `ZXY` Euler order).
- `100style/` for `Neutral_ID.bvh`, `Neutral_SW.bvh` and `Neutral_SR.bvh` of 100STYLE (centimetres to metres, `YXZ` Euler order).
- `kimodo/kimodo.json` for takes produced by `tools/kimodo.py`.

The first argument picks the bank:

- `poses`: locomotion, idle and steady gaits, from all the sources above, into `poses.bin` and `poses.json`.
- `crouch`: the takes listed in `tools/crouch-takes.json`, from `cmu/`, into `crouch.bin` and `crouch.json`.
- `weapons`: weapon gestures from `kimodo/kimodo.json`, not mirrored, into `weapons.bin` and `weapons.json`.

The output goes to `data/` unless another folder is given. The banks in this repository also hold loops and turns generated with MotionBricks and the one-shot actions, which were prepared separately, so running the tool again does not rebuild them exactly. Write to another folder first and compare.

Processing pipeline inside `tools/extract.mjs`:

1. **Resampling**: Brings every source to 60 Hz using cubic interpolation for joint positions and slerp for orientations.
2. **Per-performer calibration**: Uses each performer's neutral standing take (or rest frame) to measure leg length, ankle height, upright pelvis and chest pitch, head orientation, knee-angle zero offset, and clavicle/arm/hand rest frames.
3. **Contact detection and foot pinning**: Detects planted feet from toe height and speed, removes brief contact glitches, and holds the ball of a planted foot steady during mid-stance to suppress foot sliding.
4. **Retargeting**: Scales travel and pelvis height to Nara's leg length, solves leg angles from hip-to-foot distance and knee pole direction, derives upper-arm/forearm/clavicle orientations, eases wrist and collarbone angles into anatomical ranges (`src/motion/limits.js`), and filters high-frequency marker noise while leaving contact flags untouched.
5. **Looping, chaining, and mirroring**:
   - Steady-gait takes are either closed into a repeating cycle (`cycle`) or chained landing-to-landing across multiple takes of the same performer (`chain`) so cruising does not repeat a single stride.
   - Locomotion and crouch takes are stored twice: original and mirrored left-to-right. Weapon takes are not mirrored because rifle and pistol handling is right-handed.

## How to add a new take

1. **Verify the licence**: Confirm the motion source has a licence that allows redistribution in this repository.
2. **Prepare the source file**:
   - For BVH mocap: place the `.bvh` file in the performer's folder under `<input-dir>` (for example `<input-dir>/cmu/` or `<input-dir>/Male1/`).
   - For generated `.npz` motion: run `python3 tools/kimodo.py <npz-dir> <motion_codec/config.json>` and place the resulting `kimodo.json` in `<input-dir>/kimodo/`.
3. **Register the take**:
   - For locomotion or idle takes, add the take to the relevant list in `tools/extract.mjs` (such as `gaits`, `waits`, `whole`, or `plain`).
   - For crouched takes, add an entry `[name, takeId, startSec, endSec]` (with optional `way` angle and `longer` stride scale) to `tools/crouch-takes.json`.
   - For weapon gestures, add the take to `<input-dir>/kimodo/kimodo.json` and run with the `armas` mode.
4. **Run the extractor and copy outputs**:
   Run `node tools/extract.mjs <input-dir>` (with the appropriate mode if needed) and copy the resulting `.bin` and `.json` files into `data/`.
5. **Validate**:
   - Run `npm test` to verify all automated checks.
   - Run `node tools/range-of-motion.mjs` to check joint angles across the 42 routes.
   - If the change is not meant to alter existing routes, verify with `node tools/motion-check.mjs`.
6. **Document attribution**:
   Add the dataset source, licence terms, and preprocessing summary to `NOTICE` and `data/README.md`.
