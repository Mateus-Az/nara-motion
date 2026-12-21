# Motion data

`*.bin` holds float32 rows at 60 Hz, `*.json` lists the takes as `[name, first row, end row, loops]`. The row format is described in `src/motion/format.js`.

| Take prefix | Source | Terms |
| --- | --- | --- |
| `CMU` | CMU Graphics Lab Motion Capture Database | Free to use and to include in products. The data itself must not be resold, even converted. |
| `Male1`, `Male2`, `Female1` | Open Motion Project, ACCAD, The Ohio State University | CC BY 3.0 |
| `100STYLE` | The 100STYLE Dataset, Mason, Starke and Komura, 2022 | CC BY 4.0 |
| `Kimodo`, and all of `weapons` | Generated with NVIDIA Kimodo or MotionBricks | NVIDIA claims no ownership of the outputs |
| `MB` | Generated with NVIDIA MotionBricks | NVIDIA claims no ownership of the outputs |

Because of the CMU terms this folder is free to use and share, but it is not "open data" in the strict sense: do not sell it on its own. Credits are in [NOTICE](../NOTICE); keep them when you redistribute.
