# Solver and numerical checks

[Predeclared tolerances](ACCEPTANCE.md) · [Recorded checks](checks.csv) · [Experiment protocol](../docs/protocol.md)

## Build and verify

From the repository root in PowerShell with g++ and its OpenMP runtime
on PATH. Tested with GCC 16.1.0, x86-64, C++20.

~~~powershell
New-Item -ItemType Directory -Force work | Out-Null
g++ -std=c++20 -O3 -fopenmp -ffp-contract=off solver/main.cpp -o work/wave.exe
g++ -std=c++20 -O3 -fopenmp -ffp-contract=off solver/verify.cpp -o work/verify.exe
work/verify.exe
~~~

The verifier prints CSV and exits nonzero on a failed gate. No tank files are
needed for these checks. The [project README](../README.md) covers the full
experiment. Once the Python driver has prepared the inputs, one run can be
repeated separately with

~~~powershell
work/wave.exe 160 100 5.448 3.402 22.5 0.45 4 work/medium.bed work/wave.csv work/repeat
~~~

The positional arguments are nx, ny, length, width, duration, CFL number,
worker count, bed file, incident wave file and output prefix. Use worker count
1 for the serial reference. The solver has no argument for measured outputs.

## Discretization

The cell averages are depth h and the two depth-integrated discharges hu, hv.
In each direction rotate into normal and tangential components. For normal
velocity u and tangential velocity v the homogeneous flux is
(h u, h u² + p(h), h u v), with p(h) = g h² / 2 and g = 9.81 m/s².
The momentum source is −g h ∇z for bed elevation z, positive upwards.
We assume no friction, imposed wind stress, Coriolis force or dispersion.
This is a first-order finite-volume method with an unsplit forward Euler
step. Numerical diffusion can broaden the front and reduce the crest.

At each face, raise both reconstructed beds to the higher adjacent bed b.
Use H = max(0, h + z − b) on each side, retaining its velocity. The HLL flux
uses speeds bounding zero and both u ± √(g H). At a wet/dry interface use
the vacuum front u ± 2√(g H) toward the dry side. Two dry reconstructed
states have zero homogeneous flux. For each neighbouring cell separately add
p(h) − p(H) to the normal momentum flux. This yields p(h) on both its faces
at rest, including a still shoreline. Mass always uses one shared face flux.
See [Audusse et al., 2004](https://doi.org/10.1137/S1064827503431090)
for hydrostatic reconstruction.

Choose the next step as CFL / (max |sx| / dx + max |sy| / dy), where the
maxima span the directional HLL bounds including ghost states. Limit it to
the remaining simulation time. A quiescent, completely dry domain can advance
directly to the end. CFL is at most 0.5. Momentum is zeroed at h ≤ 1 µm,
while positive water depth is retained. A defensive correction clamps any
negative depth to zero, counting cells and added volume separately. The
acceptance tests require no such corrections. A non-finite update stops
the run.

## Physical assumptions at the edges

Initial water is still with h = max(0, −z). The Monai run reflects the
normal component and keeps tangential velocity at the y walls and far x wall.
The submerged x = 0 face also allows waves to exit. A normally incident
simple wave gives the incoming invariant

~~~text
R+ = 4 sqrt(g (eta_incident − z)) − 2 sqrt(g (−z))
R− = u_interior − 2 sqrt(g h_interior)
u_ghost = (R+ + R−) / 2
h_ghost = (max(0, R+ − R−) / 4)² / g
~~~

This assumes a subcritical, locally one-dimensional boundary. Reflected
and oblique waves can produce errors. The input fixes the incoming wave,
so outgoing waves can change the total elevation at that boundary.
Tangential velocity is zero on inflow and copied on outflow. The separate
open test also transmits through the far x boundary by copying the last
interior state. This simple outlet can partly reflect a wave. For the
invariants and the independent dam-break solution, see the
[Clawpack Riemann book](https://www.clawpack.org/riemann_book/html/Shallow_water.html).

## Time, outputs and audit trail

- Bed file is raw little-endian float64 metres, one sample per cell centre,
  increasing x fastest and then increasing y. The wave is a two-column CSV
  without a header, strictly increasing seconds and incident elevation in
  metres. Piecewise linear interpolation evaluates it at each step start.
- Gauge and field output times are independent of the adaptive step and
  wave knots. Interpolate the two bracketing conserved states in time.
  The prefix plus `.csv` gives t, ch5, ch7, ch9 each 0.05 s including zero.
  Bilinearly interpolate free surface at x = 4.521 m and y = 1.196, 1.696,
  2.196 m, respectively. Any contributing dry cell yields NaN.
- The `.bin` output is little-endian float32, shaped [frame, 3, ny, nx].
  Frames every 0.1 s from zero store depth in metres and both velocity
  components in m/s. No float32 value feeds back into the solution or gauges.
- The `.diag.csv` log includes every step. Volume is sum(h dx dy). Integrate
  the same inward boundary mass flux used for the update, multiplied by
  face length and step duration. Residual is current volume minus initial
  volume minus accumulated inflow (signed). This includes any added water.
  Minima and correction counts are cumulative. Solve time is accumulated
  steady-clock seconds in the time-step kernel, including diagnostics
  arithmetic, excluding setup, output interpolation and file writes.

## Parallel backend

The serial loops and OpenMP CPU backend use the same binary64 arithmetic.
The OpenMP path assigns rows statically across workers. Each face is written
once. A barrier precedes the speed reduction and time-step selection.
Rows of the next state are then updated independently into a second buffer.
After the barrier, row statistics are summed in fixed y order and the buffers
are swapped. The CLI verifies the requested team size. The comparison in
[parity.csv](../results/parity.csv) checks output fields at float32 precision,
wet classifications and the full double-precision gauge records. This tests
the scheduling and storage paths. A shared flux bug could affect both paths,
which is why the analytical tests are separate.

## Recorded verification

All six cases passed in both serial and four-worker mode. We also checked
forcing between irregular knots and rejection of duplicate timestamps.
Across the recorded checks, the minimum depth was zero, the largest absolute
volume residual was about 2.22 × 10⁻¹⁵ m³, and there were no non-finite
states, clips or added water. Both still-water surfaces remained unchanged.
The closed pulse produced 69 wet/dry transitions. In the open case, 0.001359 m³
entered on the left and 0.001351 m³ exited on the right, leaving a net gain
of 7.923 × 10⁻⁶ m³.

In the dam-break test a left rarefaction meets a constant intermediate state
and a right shock. Bisection matches their velocities using the rarefaction
invariant and shock jump relations. At 0.6 s the mean absolute, RMS and
maximum depth errors at cell centres were 0.00439, 0.01275 and 0.13531 m.
These are the L1, L2 and Linf columns in the CSV. In all other rows the
same norms compare final and initial depths. The max_change column tracks
the largest departure from the initial depth at any step. For a fixed bed
this also measures free-surface drift where wet. Transients have real motion,
so their change from initial conditions should not be interpreted as error.

## Field-to-gauge audit

After the experiment, run `python solver/field_check.py -v` with the project
environment. For both 320 × 200 runs the script interpolates the four raw
field cells surrounding each gauge at all 226 saved times. The resulting
1,356 surface estimates agree with the gauge export within 1e−8 m.
At Ch7 in frame 170 (17.00 s) it recovered
41.5071536 mm. The small difference from the binary64 prediction
(41.5071550 mm) is consistent with exporting depth as binary32. In the
raw ANUGA lab file, data row 341 (line 342 with header) gives 3.895 cm
in the ch7 column, or 38.95 mm. The model overpredicted the crest by 2.56 mm relative
to that measurement. Both picked times were 17.00 s.

The second test uses a synthetic shelf under Ch5 and the same triangular
wave on two different input schedules. The exposed gauge returns NaN,
and the 81 Ch7 outputs at 0.05 s spacing agree between schedules within
1e−12 m. These are fixture results, separate from Monai scores.
