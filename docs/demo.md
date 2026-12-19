# Wave tank in 45 seconds

| Time | Silent capture | On-screen point |
|---|---|---|
| 0–6 s | Open the angled view. Let the disturbance pass the offshore outcrop. | Three gauges share the same x coordinate. |
| 6–12 s | Select G7 and reveal the measurement. Hold on the two peaks. | Both clocks read 17.00 s. The model is 2.56 mm high. |
| 12–18 s | Select G5 and jump to its first crest. | A flat lab plateau makes the pick ambiguous. |
| 18–24 s | Select G9. Jump to the crest and step to 17.10 s. | Close peak heights can hide a slower fall. |
| 24–30 s | Switch overhead, tap the shoreline, then switch to the section. | The wet edge and depth come from the simulated field. |
| 30–39 s | Select G7, choose Change the seabed and return to the angled view. | One shoal rises by 45 mm. Same incident wave. No second measurement. |
| 39–45 s | Pause, show both peak readouts and end on the comparison label. | The modified G7 peak is 0.05 s later and 0.44 mm lower. |

## Reproducible scenarios

1. **Normal** — Reset, reveal G7, then switch language. Both peaks stay at 17.00 s. The measured 38.95 mm remains below the predicted 41.51 mm. Reset again to clear the overlay.
2. **Edge** — Select G5 and reveal. The measured pick at 16.65 s is flagged for a sustained tie. Change the bed. The modified G5 pick hits the search-window edge and the lab disappears. To exercise an actually dry instrument run `python solver/field_check.py -v` after rebuilding. The synthetic shelf exposes G5 and the trace reports NaN.
3. **Failure** — Run `python -m bench.inputs` in the project environment. After validating the source digests the test swaps G5 and G9, treats centimetres as metres and millimetres, and shifts the clock. Every invalid array must be rejected. A test that accepts any one fails the command.

**Counterexample.** In `python -m unittest bench.test_metrics`, a one-sample 99 mm spike precedes a 10 mm crest at 12.25 s and a later 15 mm plateau. A global maximum chooses the spike, while the sustained-excursion rule recovers the first crest. This is a fixture. It is separate from the measurements.

## CV

- Built and verified a double-precision C++/OpenMP shallow-water solver and bilingual browser replay, reproducing the first-crest time at one Monai Valley gauge to the 0.05 s sampling interval and measuring 3.94–4.47 mm RMSE across three untuned gauges.
