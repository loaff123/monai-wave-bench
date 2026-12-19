# Monai Valley input audit

[NOAA’s benchmark description and figures 1–4](https://nctr.pmel.noaa.gov/benchmark/Laboratory/Laboratory_MonaiValley/) describe a 1:400 experiment at CRIEPI in Abiko, Japan. These are laboratory distances, seconds and water levels. The 1993 tsunami motivated the experiment. Nothing here converts an arrival time to a real coastline.

## Sources and orientation

The loader pins [ANUGA’s three example files at 44ed9a1](https://github.com/anuga-community/anuga_core/tree/44ed9a1ff7c676de0d52c6cce72ab6e35a031245/examples/data/okushiri). SHA-256 digests cover the exact bytes, including headers and line endings. Counts exclude the header.

| File | Bytes | Rows | Validated range | SHA-256 |
|---|---:|---:|---|---|
| [Benchmark_2_Bathymetry.xya](https://raw.githubusercontent.com/anuga-community/anuga_core/44ed9a1ff7c676de0d52c6cce72ab6e35a031245/examples/data/okushiri/Benchmark_2_Bathymetry.xya) | 2,744,852 | 95,892 | z from −0.13535 to +0.125 m | `ef6a55de2ad477306688a9646a96ea854249b7d7b3966537e628da697936197b` |
| [Benchmark_2_input.txt](https://raw.githubusercontent.com/anuga-community/anuga_core/44ed9a1ff7c676de0d52c6cce72ab6e35a031245/examples/data/okushiri/Benchmark_2_input.txt) | 11,534 | 451 | 0–22.50 s, −0.0115097 to +0.0161886 m | `395352d8d0ee6d7b327035ca26deabd5d3d245967db71872497858bb470f835f` |
| [output_ch5-7-9.txt](https://raw.githubusercontent.com/anuga-community/anuga_core/44ed9a1ff7c676de0d52c6cce72ab6e35a031245/examples/data/okushiri/output_ch5-7-9.txt) | 104,381 | 3,992 | 0–199.55 s, centimetres by channel below | `5c7730fcb354a1fac4e0a2041ab4a3d7608d34ea04686e27e712e942dbd5c476` |

Both time series start at zero and advance by 0.05 s. Only 451 samples overlap. The [ANUGA example](https://anuga.readthedocs.io/en/stable/examples/notebook_tsunami_benchmark.html) specifies metres for the incident wave, centimetres for observed stage, the numerical bounds and a zero initial stage. The grid starts at the lower left. Waves enter from x = 0 and travel towards increasing x. Positive y runs from the lower to the upper wall.

The 393 x positions run from 0 to **5.488 m** and the 244 y positions run from 0 to 3.402 m, both spaced by 0.014 m. In the file, y changes fastest. Reshape to (393, 244, 3), take the z column and transpose to rows of increasing y and columns of increasing x. The flip in ANUGA’s raster example suits its raster convention. A second flip here would mirror the gauges relative to the bed.

Use the published computational bounds **5.448 × 3.402 m**. NOAA distinguishes this area from the nominal 3.5 m flume width. Bilinear interpolation at cell centres leaves a 40 mm strip outside the right boundary. There is no stretch to fit the longer file and no extrapolation. The left edge is uniformly −0.13535 m in the ANUGA elevation convention. Set still water to zero and initialise depth as max(0, −z). The common zero follows the benchmark convention. An independent vertical survey or sensor offset calibration was unavailable. The first observed values are +2.34, −1.15 and +0.45 mm. Keep these offsets in the observations.

## Which channel is which?

NOAA figure 4 gives the coordinates in gauge order. The ANUGA example explicitly associates these points with Ch5, Ch7 and Ch9 in that order. The text file header independently specifies the column names and centimetres. Divide only the three height columns by 100 for SI. Bed values below are bilinear samples of the original elevation data at the physical points, before resampling the solver grid.

| NOAA gauge | ANUGA channel | x (m) | y (m) | Bed (mm) | Full measured range (cm) |
|---:|---:|---:|---:|---:|---:|
| 1 | 5 | 4.521 | 1.196 | −11.64163 | −1.216 to +3.694 |
| 2 | 7 | 4.521 | 1.696 | −2.69829 | −0.855 to +3.895 |
| 3 | 9 | 4.521 | 2.196 | −5.98092 | −0.525 to +4.535 |

**Independent source comparison, 19 December 2026.** Parsed all numeric rows of the original files linked by NOAA. The [incident samples](https://nctr.pmel.noaa.gov/benchmark/Laboratory/Laboratory_MonaiValley/MonaiValley_InputWave.txt) match exactly. In the [bathymetry](https://nctr.pmel.noaa.gov/benchmark/Laboratory/Laboratory_MonaiValley/MonaiValley_Bathymetry.txt), every x and y matches and every NOAA z equals the **negative** of the ANUGA z. The NOAA file is positive down. Do not negate ANUGA again. The [workbook](https://nctr.pmel.noaa.gov/benchmark/Laboratory/Laboratory_MonaiValley/MonaiValley_WaveGages.xls) names gauges 1, 2 and 3 in centimetres. Reading cells A2:D3993 of sheet `output_ch5-7-9.csv` in Excel and comparing to the ANUGA text before conversion gave zero maximum absolute difference across all 15,968 values, including time. This cross-check was a one-time audit. Excel is unnecessary for reproduction.

## Rerun the checks

From the project root with the Python environment active, run `python -m bench.inputs`. The loader fetches missing inputs to `work/raw/`, rejects digest mismatches and checks headers, finite values, shape, every coordinate and timestamp, sign and scale. An independent four-corner interpolation checks an asymmetric nearshore cell. The test deliberately corrupts the decoded arrays after the hash check. It rejected a Ch5/Ch9 swap, treating cm as m, treating cm as mm and a 0.05 s timestamp shift, both on a fresh download and using the cache. The anchors are specific to these records. They cannot identify unknown instruments.

## Credit and reuse

CRIEPI conducted the experiment. NOAA’s Center for Tsunami Research hosts the benchmark. ANUGA distributes text equivalents under a repository with an [Apache 2.0 license notice](https://github.com/anuga-community/anuga_core/blob/44ed9a1ff7c676de0d52c6cce72ab6e35a031245/LICENSE.txt), copyright 2004–2015 Australian National University and Geoscience Australia. The example folder carries no separate license notice. No raw source files, figures or videos are included here. The demo uses resampled terrain, unit-converted measurements within the common window and independent simulations. This project claims no ownership of the underlying measurements or endorsement from any of those organisations.
