import unittest
import numpy as np
from bench.metrics import T, crest, score


class DetectorTests(unittest.TestCase):
    def test_spike_and_larger_second_wave(self):
        a = np.zeros_like(T)
        a[215] = 99
        a[240:251] = 10-np.abs(np.arange(-5,6))
        a[265:281] = 15
        self.assertEqual(crest(a), dict(t=12.25, mm=10, flag=""))
        self.assertNotEqual(T[a.argmax()], crest(a)['t'])

    def test_flat_top_gap_and_dry(self):
        a = np.zeros_like(T)
        a[220:238] = 8
        a[235] = np.nan
        self.assertEqual(crest(a)['t'], 11)
        self.assertEqual(set(crest(a)['flag'].split(', ')), {"gap", "multiple", "edge"})
        self.assertEqual(score(a, a)['n'], 450)
        a[:] = np.nan
        self.assertIsNone(score(a, a)['rmse_mm'])
        self.assertIsNone(crest(a)['t'])

    def test_no_shifting(self):
        a = np.zeros_like(T)
        a[240:251] = 10-np.abs(np.arange(-5,6))
        b = np.roll(a, 3)
        r = score(b, a)
        self.assertEqual(r["error_s"], .15)
        self.assertGreater(r["rmse_mm"], 0)


if __name__ == "__main__":
    unittest.main()
