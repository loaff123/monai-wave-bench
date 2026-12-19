"""Independent field-to-gauge audit and synthetic CLI checks, after bench.run."""
import csv
import math
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest

WORK = Path("work")
EXE = WORK / ("wave.exe" if sys.platform == "win32" else "wave")


class SolverAudit(unittest.TestCase):
    def test_all_gauges_from_fields(self):
        # Reconstruct gauge elevations independently from h and z at every
        # saved field time. Full gauge output is available twice as often.
        nx, ny = 320, 200
        x = 4.521 * nx / 5.448 - 0.5
        for case in ("base", "changed"):
            with (WORK / f"{case}.csv").open() as fp:
                trace = list(csv.DictReader(fp))
            with (WORK / f"{case}.bin").open("rb") as fields, (WORK / f"{case}.bed").open("rb") as bed:
                for frame in range(226):
                    sample = trace[2 * frame]
                    self.assertEqual(float(sample["t"]), frame / 10)
                    for ch, y_m in (("ch5", 1.196), ("ch7", 1.696), ("ch9", 2.196)):
                        y = y_m * ny / 3.402 - 0.5
                        surface_m = 0.
                        for j in (int(y), int(y) + 1):
                            for i in (int(x), int(x) + 1):
                                cell = j * nx + i
                                fields.seek(4 * (frame * 3 * nx * ny + cell))
                                bed.seek(8 * cell)
                                h, = struct.unpack("<f", fields.read(4))
                                z, = struct.unpack("<d", bed.read(8))
                                self.assertGreater(h, 1e-6)
                                surface_m += (1 - abs(x - i)) * (1 - abs(y - j)) * (h + z)
                        # Field depths are binary32. Gauges stay binary64.
                        self.assertAlmostEqual(surface_m, float(sample[ch]), delta=1e-8)
                        if frame == 170 and ch == "ch7":
                            print(f"{case} Ch7 from field at 17 s: {surface_m*1000:.7f} mm")

    def test_dry_gauge_and_irregular_knots(self):
        # Synthetic flat tank with one high shelf. A wet gauge must see the
        # same pulse on both input schedules, while exposed Ch5 stays missing.
        nx, ny = 48, 30
        with tempfile.TemporaryDirectory(dir=WORK) as temporary:
            d = Path(temporary)
            bed = [0.2 if i >= 36 and j < 13 else -0.5 for j in range(ny) for i in range(nx)]
            (d / "z").write_bytes(struct.pack(f"<{nx*ny}d", *bed))
            traces = []
            for knots in ([0, 1, 2, 4], [0, .25, .375, .8125, 1, 1.125, 1.5, 2, 4]):
                (d / "in").write_text("".join(f"{t},{max(0, 1-abs(t-1))/128}\n" for t in knots))
                subprocess.run([EXE, str(nx), str(ny), "5.448", "3.402", "4", ".45", "1",
                                d / "z", d / "in", d / "out"], check=True)
                with (d / "out.csv").open() as fp:
                    rows = list(csv.DictReader(fp))
                self.assertEqual([float(row["t"]) for row in rows], [i / 20 for i in range(81)])
                self.assertTrue(all(math.isnan(float(row["ch5"])) for row in rows))
                traces.append([float(row["ch7"]) for row in rows])
            self.assertGreater(max(traces[0]), .001)
            for a, b in zip(*traces):
                self.assertAlmostEqual(a, b, delta=1e-12)


if __name__ == "__main__":
    unittest.main()
