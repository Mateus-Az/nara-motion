# How the movement works

The body is driven by motion matching: a library of captured takes is searched for
the moment that best fits the pose now and the path the player asks for, and the
take then plays, pose and travel together. Everything after that is correction:
feet locked to the floor, weight, lean, head, and hands on a weapon.

All of it is in `src/motion`. `character.js` in `src/body` builds the body and the
matcher; `src/weapons` adds the arms on top.

```js
const library=createLibrary(data,ranges,rig)
const matcher=createMatcher(library,model,rig)
matcher.reset()
matcher.step(dt,x,z,facing)   // velocity asked for in m/s; facing in radians, or undefined to face the way she goes
```

`matcher.low` asks for a crouch, `matcher.wall` is an obstacle in the way, and
`matcher.arms`, when set, is the weapon layer. `matcher.state` says where the body
is and what it does. Units are metres, seconds and radians; +Y is up, and at yaw 0
she faces +Z with her left towards +X.

## One frame

`step` in `matcher.js` is the table of contents. In order:

1. **Hand over.** An event that reached its exit mark ends. `turning.js` decides
   whether a turn is under way; if not, `root.js` pulls the body over its planted foot.
2. **Command** (`command.js`). The command becomes something a body can do: a heading
   that turns no faster than feet can, a speed a bend allows, a reversal as one event.
   `sim`, a point on springs, shows where the command alone would lead.
3. **Choice** (`choice.js`). Mostly the reasons to stay in the take that plays. When
   there is none, it builds a query and asks `search.js` for a row, or for the special
   cases: a landing in a straight run, the next long stretch, the frame to enter a reversal.
4. **Playback** (`playback.js`). A cut keeps the difference to the old pose and lets it
   fade, so nothing jumps. The cursor moves on and the pose is written to the bones.
5. **Root** (`root.js`). The velocity of the take moves the body, held to the braking
   ramp of `braking.js`, with a small pull towards `sim`. The chest turns to the sight.
6. **Trunk and arms.** `weight.js` swings trunk and arms as masses, `transfer.js` moves
   the weight from leg to leg, the weapon layer poses the arms, `head.js` carries the
   head, and `free-arms.js` keeps free arms within their range.
7. **Feet** (`plant`). `feet.js` locks and frees the feet and lowers the pelvis to
   them, `lean.js` tips the body into the curve, `braking.js` and `crouch.js` move the
   ankle goals they own, and `legs.js` solves both legs. A turn on the spot places
   its own steps instead (`turning.js`), and `kneeling.js` takes the legs when she kneels to aim.
8. **Grip.** The weapon layer fits the hands to what the body ended up doing.
   `matcher.step`, as wrapped in `character.js`, then plants a hand during a vault and drives the
   twist bones and fingers.

The order matters. The pelvis moves only before the legs are solved, a foot is
locked before anything is added to it, and hands come last.

## Who owns what

| Module | Owns |
| --- | --- |
| `format.js` | the layout of a data row and of a search feature |
| `takes.js` | every pattern looked for in the name of a take |
| `library.js` | tables per row, worked out at load: features, contacts, usual speed, what a take is for |
| `search.js` | the weighted distance and the searches that use it |
| `command.js` | the command, `sim`, reversals, and the predicted path |
| `choice.js` | when to change take, and the playback rate |
| `playback.js` | the cursor, cuts and their fading, the pose |
| `root.js` | position and yaw of the body, and the sight |
| `feet.js` | foot locks, closing steps, foot clearance, the drop of the pelvis |
| `legs.js` | boot roll, knee direction, the solve of a leg |
| `lean.js` | the lean into a curve |
| `turning.js` | steps on the spot, and running bends |
| `braking.js`, `weight.js` | starts, stops, reversals; the swing of trunk and arms |
| `transfer.js`, `breath.js`, `head.js` | weight between legs, life at rest, the head |
| `crouch.js`, `low-support.js`, `kneeling.js` | the crouch, its steps, one knee down |
| `actions.js`, `action-bank.js`, `preparation.js`, `obstacle.js` | events, their data, their clean-up, the wall |
| `stance.js` | where the feet stand to shoot |
| `ranges.js`, `body-limits.js`, `free-arms.js`, `arm-solver.js` | what joints can do; `limits.js` re-exports them |
| `maths.js`, `joints.js`, `pace.js` | shared helpers and speeds |

Modules are closures: `createX({...})` takes what it reads and returns what others
may call. Their own state stays inside, and a `reset` clears it.

## Knocked down

`matcher.ragdoll`, from `src/ragdoll`, takes the skeleton over when `hit({point, impulse})`,
`knock()` or `fall()` is called, and gives it back once she stands. Until then `matcher.step`
runs the ragdoll and none of the steps above, and every other action is refused. `phase` says where she is:

1. **falling.** `body.js` cuts her into 16 rigid segments with human masses, spheres of flesh and
   the joint ranges; `solver.js` moves them with XPBD at 600 steps a second. They start with the
   pose and the speed of the last two frames. For a third of a second her muscles hold, then only
   the arms and the neck do, reaching for the floor. A weapon in her hands stays in the firing one.
2. **down.** She moved less than 5 cm/s for a fifth of a second. The pose is frozen, so nothing trembles.
3. **gathering.** `rise.js` picks the captured take that begins nearest to how she lies, and her
   muscles draw the same body towards its first frame.
4. **rising.** The take plays at 1.3 times its speed, on the floor she lies on. The matcher
   already runs unseen where the take ends, out of the walls. In the last second the pose blends
   into that of the matcher while the feet get there in two steps, so she is let go without a jump.

| Module | Owns |
| --- | --- |
| `solver.js` | segments, joints, contacts, friction; knows nothing of a skeleton |
| `body.js` | masses, spheres, joint ranges, what the muscles ask on the way down |
| `pose.js` | reading and writing a whole pose |
| `rise.js`, `getup-bank.js` | the choice of a take, its playback, the hand over |
| `ragdoll.js` | the phases, what hangs on her, keeping her out of the floor |

## The data

Each bank in `data/` is a pair. `name.bin` is a `Float32Array` of rows, one per frame
at 60 Hz. `name.json` has `ranges`, one entry per take:

```
[name, first row, row after the last, period]    period: rows in one cycle, 0 when it does not loop
```

A row is `width` (84) numbers:

| Columns | Meaning |
| --- | --- |
| 0-75 | local quaternion, x y z w, of each of the 19 bones in `format.js` |
| 76-78 | pelvis position in a floor frame that moves and turns with the body (m) |
| 79-80 | velocity of that frame, to the left and ahead (m/s) |
| 81 | its yaw rate (rad/s) |
| 82-83 | 1 while the left and the right foot bear weight |

`poses` holds locomotion, `crouch` crouched takes, `actions` events, and `weapons`
the gestures of the arms, which the search never sees. `getup` is not in the search either:
its takes stay in one floor frame, the place where she ends up standing, and columns 79-81 are 0.

## Adding a take

1. Retarget it to the skeleton and write rows as above; `tools/extract.mjs` does it
   for BVH files. Contacts matter most: a wrong one shows as a sliding or stuck foot.
2. Append the rows and a range. Add its mirror as well, with the same name and
   ` mirrored` after it, or she will only do it to one side.
3. Name it so that `takes.js` recognises its use: ` idle_...` waits, ` action_<kind>_<kind>`
   is an event, `crouch` is crouched, and so on. A name without a pattern is searched as ordinary locomotion.
4. For an event, `marksOf` in `actions.js` finds the push, the contact and the exit.
   Set a window there if the marks are not close enough, and call it from `fire`.
5. Run `node tools/motion-check.mjs compare <folder>` against a recording made before.
   New takes change which row wins, so expect differences, and look at them.

`node tools/motion-check.mjs record <folder>` makes that recording: every route, every
bone, every frame. A refactor must come back as `same` on all of them.
