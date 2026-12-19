"""From the checkout root, after python -m bench.run, run python tests/audit.py."""
import csv
from contextlib import redirect_stdout
from hashlib import sha256
from io import StringIO
import json
from math import fsum, sqrt
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch

import numpy as np


def first_peak(y):
    """Independent rolling-window implementation of the frozen candidate rule."""
    windows = np.lib.stride_tricks.sliding_window_view(y, 5)
    starts = np.flatnonzero(np.min(windows[200:], axis=1) >= 5)
    assert len(starts), "Missing expected first excursion"
    first = 200 + starts[0]
    falls = np.flatnonzero(np.max(windows[first:], axis=1) < 5)
    gaps = np.flatnonzero(~np.isfinite(y[first:]))
    stop = first + min(51, *falls, *gaps, len(y) - first)
    return max(range(first, stop), key=y.__getitem__)


def audit_replay():
    """Read raw cm and solver m directly, without bench.inputs or bench.metrics."""
    page = json.loads(Path("site/data.json").read_text())
    aligned = np.genfromtxt("site/aligned.csv", names=True, delimiter=",")
    with open("results/scores.csv", newline="") as f:
        rows = list(csv.DictReader(f))
    assert "changed" not in {r["run"] for r in rows}
    t = np.arange(451) / 20
    def close(a, b):
        np.testing.assert_allclose(a, b, rtol=0, atol=1e-10, equal_nan=True)

    close(page["t"], t)
    close(aligned["t_s"], t)
    raw = np.loadtxt("work/raw/output_ch5-7-9.txt", skiprows=1, max_rows=451)
    close(raw[:, 0], t)
    mm = {"lab": raw[:, 1:] * 10}
    for name in ("base", "changed"):
        a = np.loadtxt(f"work/{name}.csv", delimiter=",", skiprows=1)
        close(a[:, 0], t)
        mm[name] = a[:, 1:] * 1000

    for name, trace in mm.items():
        close(np.array(page[name], dtype=float).T, trace)
        for i, ch in enumerate([5, 7, 9]):
            close(aligned[f"{name}_ch{ch}_mm"], trace[:, i])
            p = page["peaks"][name][i]
            index = first_peak(trace[:, i])
            close(p["t"], t[index])
            close(p["mm"], trace[index, i])
        # Independent visual-window check for Ch7, not a replacement scoring rule.
        k = max(range(320, 361), key=lambda j: trace[j, 1])  # 16–18 seconds
        close(page["peaks"][name][1]["t"], t[k])
        print(f"Ch7 {name}: row {k+2} including header, {t[k]:.2f} s, {trace[k, 1]:.8f} mm")

    for i, ch in enumerate([5, 7, 9]):
        error = mm["base"][:, i] - mm["lab"][:, i]
        assert np.isfinite(error).all()
        rmse = sqrt(fsum(x*x for x in error) / len(t))
        csv_row, = [r for r in rows if r["run"] == "base" and int(r["channel"]) == ch]
        web_row, = [r for r in page["scores"] if r["channel"] == ch]
        top = page["peaks"]
        for row in (csv_row, web_row):
            assert int(row["n"]) == len(t)
            close(float(row["rmse_mm"]), rmse)
            for field, key in (("t", "s"), ("mm", "mm")):
                pred = top["base"][i][field]
                obs = top["lab"][i][field]
                close(float(row["model_"+key]), pred)
                close(float(row["lab_"+key]), obs)
                close(float(row["error_"+key]), pred - obs)
        print(f"Ch{ch} RMSE {rmse:.8f} mm over {len(t)} samples")

    # Regression on the frozen experiment, computed before formatting.
    heights = [mm[key][340, 1] for key in ("base", "lab")]
    assert raw[340, 2] == 3.895
    assert [f"{x:.2f}" for x in heights] == ["41.51", "38.95"]
    assert f"{heights[0]-heights[1]:+.2f}" == "+2.56"


def audit_isolation():
    """Run the real pipeline twice on small grids with different observations."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from bench import run

    # Run every stage, including serial/parallel and both beds, on 80 × 50 cells.
    cases = {key: (80, .45, threads)
             for key, threads in (("medium", 1), ("parallel", 4), ("base", 4), ("changed", 4))}
    lab = run.inputs.observations()
    scratch = Path("work/audit")
    scratch.mkdir(exist_ok=True)

    def experiment(offset):
        with TemporaryDirectory(dir=scratch) as tmp:
            w = Path(tmp)
            site = w / "site"
            site.mkdir()

            def observe():
                # Even the first access must come after every solve.
                assert all((w / f"{key}.csv").exists() for key in cases)
                return lab + np.array([0., offset, offset, offset])

            with patch.multiple(run, WORK=w, OUT=w, SITE=site, CASES=cases), \
                    patch.object(run.inputs, "observations", side_effect=observe) as spy, \
                    patch.object(sys, "argv", ["bench.run"]), redirect_stdout(StringIO()):
                run.main()  # fresh temp directory and no --resume
                spy.assert_called_once()
            hashes = {f"{name}.{ext}": sha256((w / f"{name}.{ext}").read_bytes()).hexdigest()
                      for name in cases for ext in ("csv", "bin")}
            return hashes, json.loads((site / "data.json").read_text())

    hashes_a, original = experiment(0.)
    hashes_b, perturbed = experiment(.003)
    assert hashes_a == hashes_b
    for name in ("base", "changed"):
        assert original[name] == perturbed[name]
        assert original["peaks"][name] == perturbed["peaks"][name]
    np.testing.assert_allclose(np.subtract(perturbed["lab"], original["lab"]), 3, atol=1e-12, rtol=0)
    assert original["scores"] != perturbed["scores"]
    print("Lab +3 mm changed the scores. All 8 solver trace and field files remained byte-identical.")


if __name__ == "__main__":
    audit_replay()
    audit_isolation()
