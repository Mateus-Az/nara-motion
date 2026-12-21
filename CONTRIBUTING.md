# Contributing

Requires Node.js 22 or newer.

## Running tests

Run the full test suite with Node's built-in test runner:

```sh
npm test
```

You can also run a single test file while iterating:

```sh
node --test test/ground.test.mjs
```

## Verifying that a refactor did not change movement

`tools/motion-check.mjs` records every frame at 60 Hz across all 42 test routes (root position and heading, shots, aim, and every bone's local position and quaternion) and compares a branch against that reference with a `1e-5` tolerance.

1. On `main`, record a reference folder (outside git tracking, for example `.tmp-golden`):

   ```sh
   node tools/motion-check.mjs record .tmp-golden
   ```

2. On your branch, compare against the recorded reference:

   ```sh
   node tools/motion-check.mjs compare .tmp-golden
   ```

You can pass an optional regular expression as the third argument to check a subset of routes while iterating, for example:

```sh
node tools/motion-check.mjs compare .tmp-golden '^(walk|jog|sprint)$'
```

Before opening a pull request for a refactor, run the comparison across all 42 routes and remove any temporary reference folder.

## Code style

- Plain ES modules (`"type": "module"`), no build step, no framework, and no new dependencies.
- Keep the existing compact formatting: two-space indentation, no semicolons, break lines over about 140 characters, and split functions that do several unrelated jobs.
- Write identifiers, comments, and documentation in English. Comments should explain why, not restate what the code does.
- Do not introduce abstractions without at least two callers. Delete dead code rather than commenting it out.

## Joint limits

Anatomical joint ranges are enforced in `src/motion/limits.js` and measured across all routes by `tools/range-of-motion.mjs` and the test suite. Do not loosen a joint limit, widen a tolerance, or drop a check to make a test pass; fix the underlying pose, transition, or solver instead.

## Motion data and licences

Any new motion data contributed to `data/` must come from a source whose licence allows redistribution in this repository. Document the source, licence terms, and any modifications in `NOTICE` and `data/README.md`. See [docs/DATA.md](docs/DATA.md) for how takes are extracted and added.

## Debugging in the browser

Open the page with `?debug` and the running stage is available in the console as `window.nara`: `nara.advance(1/60)` steps the motion, `nara.draw()` draws a frame, and `nara.matcher.state` shows the current take. `?route=walk&camera=side` opens a route directly.
