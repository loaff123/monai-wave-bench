"""Recompute from pinned inputs. Run from the repository root."""
import argparse
import csv
import gzip
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
import time

import numpy as np

from . import inputs
from .metrics import T, CHANNELS, crest, score

WORK = Path("work")
SITE = Path("site")
OUT = Path("results")
EXE = WORK / ("wave.exe" if sys.platform == "win32" else "wave")
CASES = {
    "medium": (160, .45, 1),
    "parallel": (160, .45, 4),
    "coarse": (80, .45, 4),
    "shortstep": (160, .225, 4),
    "nearest": (160, .45, 4),
    "base": (320, .45, 4),
    "changed": (320, .45, 4),
}


def csvfile(path, records):
    with open(path, "w", newline="") as fp:
        writer = csv.DictWriter(fp, fieldnames=list(records[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(records)


def grid(name, nx, ny, raise_mm):
    x = (np.arange(nx)+.5) * inputs.LX/nx
    y = (np.arange(ny)+.5)[:, None] * inputs.LY/ny
    if name == "nearest":
        X, Y, Z = inputs.terrain()
        ix = abs(x[:, None]-X).argmin(axis=1)
        iy = abs(y-Y).argmin(axis=1)
        return Z[np.ix_(iy, ix)]
    z = inputs.bed(nx, ny)
    if name == "changed":
        z = z + raise_mm * .001 * np.exp(-.5*(((x-3.05)/.36)**2 + ((y-1.4)/.4)**2))
    return z


def solve(name, raise_mm, resume):
    nx, cfl, threads = CASES[name]
    ny = nx*5//8
    z = grid(name, nx, ny, raise_mm)
    z.astype('<f8').tofile(WORK/f"{name}.bed")
    args = list(map(str, [EXE, nx, ny, inputs.LX, inputs.LY, 22.5, cfl, threads,
                          WORK/f"{name}.bed", WORK/"wave.csv", WORK/name]))
    stamp = WORK/f"{name}.json"
    digest = sha256(str(args).encode() + EXE.read_bytes() + z.tobytes() + (WORK/"wave.csv").read_bytes()).hexdigest()
    previous = json.loads(stamp.read_text()) if stamp.exists() else {}
    if resume and previous.get("digest") == digest and all((WORK/f"{name}.{ext}").exists()
                                                           for ext in ("bin", "csv", "diag.csv")):
        elapsed = previous["elapsed"]
    else:
        print(f"Running {name} ({nx} × {ny}, {threads} threads)", flush=True)
        stamp.unlink(missing_ok=True)
        begin = time.perf_counter()
        subprocess.run(args, check=True)
        elapsed = time.perf_counter()-begin
        stamp.write_text(json.dumps(dict(digest=digest, elapsed=elapsed)))
    a = np.loadtxt(WORK/f"{name}.csv", delimiter=",", skiprows=1)
    np.testing.assert_allclose(a[:, 0], T, atol=1e-10, rtol=0)
    fields = np.memmap(WORK/f"{name}.bin", dtype="<f4", mode="r").reshape(226, 3, ny, nx)
    d = np.genfromtxt(WORK/f"{name}.diag.csv", names=True, delimiter=",")
    last = d[-1]
    elapsed_s = float(last["solve_s"])
    row = dict(run=name, nx=nx, ny=ny, cfl=cfl, threads=threads, steps=int(last["step"]),
               solve_s=elapsed_s, simulated_s_per_s=22.5/elapsed_s, process_s=elapsed,
               volume_m3=last["volume_m3"], net_in_m3=last["net_in_m3"],
               final_imbalance_m3=last["imbalance_m3"], max_abs_imbalance_m3=max(abs(d["imbalance_m3"])),
               min_h_m=min(d["min_h_m"]), clips=int(last["clips"]),
               added_m3=last["added_m3"], nonfinite=int(last["nonfinite"]))
    assert np.isfinite(fields).all() and fields[:, 0].min() >= 0
    assert row["min_h_m"] >= 0 and row["max_abs_imbalance_m3"] < 1e-9
    assert not (row["nonfinite"] or row["clips"] or row["added_m3"])
    print(row, flush=True)
    return dict(row=row, bed=z, gauges=a[:, 1:].T*1000, fields=fields)


def compare(serial, parallel):
    a, b = serial["gauges"], parallel["gauges"]
    assert np.array_equal(np.isfinite(a), np.isfinite(b))
    delta = np.nanmax(abs(a-b)) / 1000
    assert delta <= 1e-9
    records = []
    for j, (u, v) in enumerate(zip(serial["fields"], parallel["fields"])):
        h, vx, vy = np.max(abs(u-v), axis=(1, 2))
        flips = np.count_nonzero((u[0] > 1.e-6) != (v[0] > 1.e-6))
        assert flips == 0 and max(h, vx, vy) <= 1.e-6
        records.append(dict(t_s=j/10, max_dh_m=h, max_du_ms=vx, max_dv_ms=vy,
                            wet_cells=int((u[0] > 1.e-6).sum()), wet_disagreements=flips,
                            full_trace_max_diff_m=delta))
    csvfile(OUT/"parity.csv", records)


def pack(name, case):
    # One actual cell per 2 × 2 block. Preserve the common origin in the renderer.
    z = case["bed"][1::2, 1::2]
    h, u, v = case["fields"][:, :, 1::2, 1::2].transpose(1, 0, 2, 3)
    wet = h > 1.e-6
    eta = np.where(wet, np.rint((h+z)*100000), -32768)
    assert eta[wet].min() > -32768 and eta.max() < 32768
    payload = np.rint(z*100000).astype("<i2").tobytes() + eta.astype("<i2").tobytes()
    for field in (u, v):
        values = np.rint(field*100)
        assert abs(values).max() <= 127, "Increase velocity range before packing"
        payload += values.astype("i1").tobytes()
    (SITE/f"{name}.bin").write_bytes(gzip.compress(payload, compresslevel=6, mtime=0))


def as_arrays(a):
    return [[float(x) if np.isfinite(x) else None for x in row] for row in a]


def export(runs, lab, raise_mm):
    scores = []
    for key, case in runs.items():
        if key != "changed":
            for i, ch in enumerate(CHANNELS):
                scores.append(dict(run=key, channel=ch, **score(case["gauges"][i], lab[i])))
    csvfile(OUT/"scores.csv", scores)
    csvfile(OUT/"runs.csv", [r["row"] for r in runs.values()])
    traces = dict(base=runs["base"]["gauges"], lab=lab, changed=runs["changed"]["gauges"])
    peaks = {k: list(map(crest, v)) for k, v in traces.items()}
    print(json.dumps(peaks, indent=2))
    data = dict(t=T.tolist(), peaks=peaks, raiseMm=raise_mm,
                scores=[r for r in scores if r["run"] == "base"],
                **{k: as_arrays(v) for k, v in traces.items()})
    (SITE/"data.json").write_text(json.dumps(data, separators=(",", ":"), allow_nan=False))
    csvfile(SITE/"aligned.csv", [dict(t_s=t, **{
        f"{run}_ch{ch}_mm": data[run][i][j] for run in traces for i, ch in enumerate(CHANNELS)
    }) for j, t in enumerate(T)])
    for key in ("base", "changed"):
        pack(key, runs[key])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--raise-mm", type=float, default=45)
    p.add_argument("--resume", action="store_true", help="Reuse completed runs with unchanged solver, bed and forcing")
    args = p.parse_args()
    if not 0 <= args.raise_mm <= 80:
        p.error("select a shoal height from 0 to 80 mm")
    WORK.mkdir(exist_ok=True)
    OUT.mkdir(exist_ok=True)
    np.savetxt(WORK/"wave.csv", inputs.incident(), delimiter=",", fmt="%.17g")
    runs = {name: solve(name, args.raise_mm, args.resume) for name in CASES}
    compare(runs["medium"], runs["parallel"])
    # The only dependency on observations occurs after all solver calls.
    obs = inputs.observations()[:len(T)]
    np.testing.assert_allclose(obs[:, 0], T, atol=1.e-10, rtol=0)
    export(runs, obs[:, 1:].T*1000, args.raise_mm)


if __name__ == "__main__":
    main()
