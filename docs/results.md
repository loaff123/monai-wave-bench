# What the tank reproduced

G7's predicted and observed crests share a 17.00 s timestamp. The lab stays at 38.95 mm for another sample at 17.05 s. With a 0.05 s sampling interval, agreement means the two selected samples coincide. Timing to finer precision is unknown.

## Where it missed

The largest **whole-trace RMSE** is 4.47 mm at G9. The model puts the crest 0.05 s late and 0.04 mm low. At 17.10 s it still predicts 44.99 mm, while the lab has fallen to 33.05 mm. A good crest height alone says little about the width of that peak. The largest **single discrepancy** across all gauges is at G5 at 14.60 s, with −9.23 mm predicted against +5.04 mm recorded. This difference precedes the main rise. The records carry their original offsets. No shift or correction was made.

G5 deserves particular care. Its first sustained crossing occurs at 14.60 s in the lab. Its 2.50 s search window therefore ends at 17.10 s. The measured level is 13.04 mm at every sample from 16.65 through 17.10 s. The rule reports the earliest tied value and flags multiple candidates. There is no resolved local maximum at 16.65 s. On the altered bed, the G5 window ends while the signal is still rising. Its 17.55 s pick is also flagged. Neither should be treated as a well-determined arrival. Missing and dry readings would be gaps. Each baseline trace in this run has 451 valid samples.

Plausible contributors include diffusion from first-order fluxes, an approximate incoming characteristic, unresolved shore geometry and omitted friction or dispersion. The comparisons below isolate some numerical effects but cannot allocate the discrepancy to one physical cause. Hydrostatic depth averaging represents a breaking front as a jump in mean depth and discharge. It has no vertical velocity profile, overturned free surface, bubble phase or spray trajectories. These results describe this flume only.

## Sensitivity

[Per-channel scores including flags](../results/scores.csv). Entries below are G5 / G7 / G9 in that order. All runs keep the incident boundary identical.

| Case | First picks (s) | RMSE (mm) |
|---|---|---|
| 80 × 50 | 17.40* / 17.45 / 17.40 | 4.20 / 4.27 / 4.42 |
| 160 × 100 | 17.40* / 17.15 / 17.10 | 4.27 / 3.99 / 4.40 |
| 320 × 200 | 16.85 / 17.00 / 16.90 | 4.34 / 3.94 / 4.47 |
| 160 × 100, half CFL | 17.40* / 17.15 / 17.10 | 4.24 / 3.98 / 4.39 |
| 160 × 100, nearest bed | 17.40* / 17.15 / 17.10 | 4.27 / 3.98 / 4.44 |

\* Last sample in the search window. Halving the CFL number increased steps from 3,496 to 6,989 and changed no selected timestamp at 20 Hz. Nearest-cell terrain sampling kept the same picks but increased G9 RMSE by 0.041 mm compared with bilinear interpolation. Refinement reduced the G7 timing error by 0.45 s overall. G9 RMSE did not decrease monotonically. Refining the grid changes the discrete topography as well as the flux calculation. These data do not demonstrate an order of convergence.

Keeping the same input and adding a Gaussian at (3.05, 1.40) m changes the G7 pick from 17.00 s and 41.51 mm to 17.05 s and 41.07 mm. A separate 30 mm amplitude run gave 17.05 s and 41.56 mm. The timing change is only one sample, smaller than the change between medium and fine grids. The 45 mm amplitude is an assumption. There is no corresponding experiment.

## Checks and timing

- [Numerical gates](../solver/ACCEPTANCE.md) and [metrics](../solver/checks.csv) cover submerged rest, a flat-bed Riemann problem, a stationary shoreline, a closed pulse, an open inlet/outlet and an empty tank, each run serially and with four threads. All 12 passed. Maximum reported level drift for the two rest states was zero. The dam-break RMS depth error was 0.01275 m. The largest volume residual across the seven Monai runs was 3.61 × 10⁻¹⁵ m³ after net boundary flux. Minimum depth was zero, with no clips, water added or non-finite states.
- [Serial vs four workers](../results/parity.csv) on 160 × 100 gave max depth and velocity differences of zero in the first 0.1 s output and across all 226 binary32 snapshots. No wet/dry labels differed. All 1,353 binary64 gauge values agreed exactly. A fixed row order and barriers between face fluxes and cell updates make this possible with the same arithmetic and compiler.
- [Run diagnostics](../results/runs.csv) on a Ryzen 5 5600GT, Windows 11, GCC 16.1.0. For 22.5 s of simulated time, serial 160 × 100 took 1.549 s (14.52 simulated seconds per second), versus 0.724 s (31.10) for OpenMP, about 2.14× faster. The 320 × 200 reference took 4.944 s (4.55) on four threads. Timers enclose solver steps including reductions. Full process times with output were 1.643, 0.817 and 5.189 s, respectively. These are individual runs, with no claim about other hardware.
- Chrome 159.0.8154.108, WebGPU disabled, angled view, 30 forced cached redraws with changing time. Mean JavaScript and Canvas submission time was 8.24 ms at 1440 × 900 and 5.69 ms at 390 × 844 in one local run. This excludes solve, network, decompression and display scanout. The mobile check is a touch viewport on the same PC. It does not measure a phone's processor.
- [Field interpolation](../solver/field_check.py) rederived 1,356 elevations from binary32 fields and the original bed. [Independent audit](../tests/audit.py) recomputed the 20 Hz traces, scores and all nine picks from the raw records and solver CSVs. It injected +3 mm into observations on a second set of 80 × 50 solves. Scores changed and eight output files had identical hashes across both sets.

## Replay format

The two .bin assets contain gzip-compressed, little-endian planes. First comes one signed 16-bit bed, then 226 signed 16-bit elevation fields, 226 signed 8-bit x velocity fields and 226 signed 8-bit y velocity fields. Each plane is 160 × 100 with x fastest. Keep fine-grid indices 1, 3, 5, … on each axis. Heights are in 0.01 mm steps. −32768 indicates dry surface. Velocity increments are 0.01 m/s. Frames use the nearest 0.10 s and the nearest reduced row for sections. The depth probe samples a nearby displayed vertex. In angled view a steep face can hide cells, so use overhead for precise positioning. Arrow lengths are qualitative and scaled to fit the viewport. The elevation colour ramp is common to both beds with lighting for relief. The cutaway colours distinguish materials. The separate JSON and aligned CSV preserve all 20 Hz values without visual scaling.

## Short build log

1. Checked the empty public repository, validated coordinates and signs against the original data and committed the [protocol](protocol.md) and tolerances before solving.
2. Passed the analytical and conservation tests. Ran the frozen model and sensitivity cases. Recomputed with a 30 mm modification and rebuilt the default from scratch. Both default replay files reproduced byte for byte.
3. Fixed a keyboard stepping syntax error, moved overlapping overhead gauge labels and reduced tick density on narrow sections. An expanded download test caught a local server pattern that rejected the second dot in Apache-2.0.txt. Reran syntax tests, both browser sizes and all linked downloads.
4. Reviewed the raw G5 plateau and clarified its ambiguity without changing the detector. Added a browser assertion for that warning. Physical phone hardware, other browser engines and an independent altered-bed experiment remain unverified.
