"""Acquire and check the Monai benchmark. Only observations() reads a lab trace."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

import numpy as np

LX, LY = 5.448, 3.402
GAUGES = {5: (4.521, 1.196), 7: (4.521, 1.696), 9: (4.521, 2.196)}
REV = "44ed9a1ff7c676de0d52c6cce72ab6e35a031245"
URL = f"https://raw.githubusercontent.com/anuga-community/anuga_core/{REV}/examples/data/okushiri/"
CACHE = Path(__file__).resolve().parents[1] / "work" / "raw"
DEM = "Benchmark_2_Bathymetry.xya"
WAVE = "Benchmark_2_input.txt"
LAB = "output_ch5-7-9.txt"
SHA256 = {
    DEM: "ef6a55de2ad477306688a9646a96ea854249b7d7b3966537e628da697936197b",
    WAVE: "395352d8d0ee6d7b327035ca26deabd5d3d245967db71872497858bb470f835f",
    LAB: "5c7730fcb354a1fac4e0a2041ab4a3d7608d34ea04686e27e712e942dbd5c476",
}


def _check(condition, reason):
    if not condition:
        raise ValueError(reason)


def _read(name, header, shape):
    path = CACHE / name
    if path.is_file():
        raw = path.read_bytes()
    else:
        with urlopen(URL + name, timeout=60) as response:
            raw = response.read()
    _check(sha256(raw).hexdigest() == SHA256[name], f"SHA-256 mismatch for {name}")
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    lines = BytesIO(raw)
    _check(lines.readline().decode("ascii").split() == header.split(), f"{name} metadata")
    a = np.loadtxt(lines, delimiter="," if name == DEM else None)
    _check(a.shape == shape and np.isfinite(a).all(), f"{name} shape or missing values")
    return a


def _close(actual, expected, reason):
    _check(np.allclose(actual, expected, rtol=0, atol=1e-12), reason)


def terrain():
    """Return increasing x, y vectors and bed elevation z[y,x] in metres."""
    a = _read(DEM, "x(m),y(m),z(m)", (393 * 244, 3))
    xx, yy, z = a.reshape(393, 244, 3).transpose(2, 1, 0)
    _close(xx, np.arange(393)[None, :] * 0.014, "x order/spacing")
    _close(yy, np.arange(244)[:, None] * 0.014, "y order/spacing")
    _close(z[:, 0], -0.13535, "offshore sign or datum")
    _close(z.max(), 0.125, "onshore elevation")
    return xx[0].copy(), yy[:, 0].copy(), z.copy()


def bed(nx, ny):
    """Bilinear sample on the computational domain. No scaling or extrapolation."""
    _check(nx > 0 and ny > 0, "empty grid")
    x, y, z = terrain()
    xc = (np.arange(nx) + 0.5) * LX / nx
    yc = (np.arange(ny) + 0.5) * LY / ny
    along_x = np.array([np.interp(xc, x, row) for row in z])
    return np.array([np.interp(yc, y, col) for col in along_x.T]).T.copy()


def incident():
    """Columns are time in seconds and incident water level in metres."""
    a = _read(WAVE, "time(s) water surface(m)", (451, 2))
    _close(a[:, 0], np.arange(451) / 20, "incident time base")
    _close([a[:, 1].min(), a[:, 1].max()], [-0.0115097, 0.0161886], "incident units")
    return a


def _verify_lab(a):
    # Post-conversion anchors from the independently checked NOAA workbook.
    _close(a[:, 0], np.arange(3992) / 20, "measurement time base")
    _close(a[0, 1:], [0.00234, -0.00115, 0.00045], "channel order or units")
    _close(a[:, 1:].max(axis=0), [0.03694, 0.03895, 0.04535], "channel order or units")


def observations():
    """Time in seconds, then ch5, ch7, ch9 elevations converted from cm to m."""
    a = _read(LAB, "time ch5(cm) ch7(cm) ch9(cm)", (3992, 4))
    a[:, 1:] /= 100
    _verify_lab(a)
    return a


def load():
    """Return x, y, z, forcing and lab for audits. Solves need only bed and incident."""
    return *terrain(), incident(), observations()


def self_test():
    x, y, z, wave, lab = load()
    print(f"Bed (m) {z.shape}, x 0..{x[-1]}, y 0..{y[-1]}, z {z.min()}..{z.max()}")
    for ch, (gx, gy) in GAUGES.items():
        level = np.interp(gy, y, [np.interp(gx, x, row) for row in z])
        print(f"Ch{ch} at ({gx}, {gy}) bed {level:.8f} m")
    for label, a in (("Incident", wave), ("Measured", lab)):
        print(label, a.shape, "min, max (s/m)", a.min(axis=0), a.max(axis=0))

    # Independent direct four-corner check of an asymmetric point near the shore.
    sampled = bed(160, 100)
    i, j = 132, 35
    qx, qy = (i + 0.5) * LX / 160 / 0.014, (j + 0.5) * LY / 100 / 0.014
    ix, iy = int(qx), int(qy)
    dx, dy = qx - ix, qy - iy
    reference = np.array([1 - dy, dy]) @ z[iy:iy+2, ix:ix+2] @ np.array([1 - dx, dx])
    _close(sampled[j, i], reference, "interpolation and axis orientation")
    for label, invalid in (("swap ch5/ch9", lab[:, [0, 3, 2, 1]]),
                           ("cm as m", lab * [1, 100, 100, 100]),
                           ("cm as mm", lab * [1, 0.1, 0.1, 0.1]),
                           ("time shifted", lab + [0.05, 0, 0, 0])):
        try:
            _verify_lab(invalid)
        except ValueError as exc:
            print(f"Rejected {label} ({exc})")
        else:
            raise AssertionError(f"Invalid observations accepted: {label}")
    print("Input checks passed.")


if __name__ == "__main__":
    self_test()
