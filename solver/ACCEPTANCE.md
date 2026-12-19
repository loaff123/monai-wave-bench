# Numerical acceptance criteria

These gates were set before running the cases. They apply to the serial and
four-thread runs independently. They test the discretization on manufactured
and analytical cases, without using Monai measurements. Units are SI.

All cases must finish with zero non-finite state entries, **no depth clipping
and no added water**, minimum depth ≥ 0 and maximum absolute cumulative volume
residual ≤ 1e−10 m³ at every accepted step. Residual is V(t) − V(0) −
integral(net inward flux). Added water is reported separately and never
subtracted to pass this gate. Grid spacings are uniform. CFL is 0.45.

| Case | Setup | Additional pass conditions |
| --- | --- | --- |
| Rest | 80 × 40 cells, 4 × 2 m, 2 s. Zero surface over a wavy submerged bed with a ledge. | Max surface drift ≤ 1e−11 m and speed ≤ 1e−10 m/s over every step. |
| Dam | 400 × 8 cells, 10 × 0.2 m, 0.6 s. Flat bed, depth 1 m left and 0.25 m right, initially still, jump at 5 m. | Final cell-centre depth versus exact Riemann solution, mean absolute error ≤ 0.015 m, RMS ≤ 0.045 m, max ≤ 0.31 m. |
| Shore | 80 × 40 cells, 4 × 2 m, 2 s. Zero wet surface on a sloping, laterally uneven beach that crosses still water. | As Rest, plus no wet/dry transitions. Compare dry cells against initial zero depth. |
| Closed | 80 × 40 cells, 4 × 2 m, 2 s. Off-axis Gaussian free-surface bulge with a partially dry sloping shore and reflecting walls. | Net boundary volume ≤ 1e−12 m³ in magnitude, peak surface change > 0.01 m and at least one wet/dry transition. |
| Open | 100 × 10 cells, 2 × 0.2 m, 1.3 s. Depth 0.5 m, triangular 0.02 m incident pulse at the left boundary, copy-out right boundary. | Integrated left inflow and right outflow both > 0.0005 m³. Max net volume gain > 0.0005 m³. |

For the closed and open transients the depth-change norms describe motion,
not error against a known solution. A separate edge test checks a completely
dry tank (stationary, no division by zero), and detector tests exercise input
interpolation between irregular knots and invalid forcing.
