"""Blind first-excursion scoring. Elevations passed to this module are mm."""
import numpy as np

T = np.arange(451) / 20
CHANNELS = (5, 7, 9)


def crest(a):
    a = np.asarray(a, float)
    if a.shape != T.shape:
        raise ValueError("Expected full 20 Hz trace through 22.5 seconds")
    start = next((i for i in range(200, len(a)-4)
                  if (a[i:i+5] >= 5).all() and np.isfinite(a[i:i+5]).all()), None)
    if start is None:
        return dict(t=None, mm=None, flag="missing")
    end = min(start + 51, len(a))
    flags = []
    for j in range(start, end):
        if not np.isfinite(a[j]):
            end = j
            flags.append("gap")
            break
        if j+5 <= len(a) and (a[j:j+5] < 5).all():
            end = j
            break
    if end == len(a):
        flags.append("truncated")
    i = int(start + np.argmax(a[start:end]))
    if i in (start, end-1):
        flags.append("edge")
    if any(abs(k-i) >= 5 and a[k] >= a[i]-.5 and a[k-1] <= a[k] >= a[k+1]
           for k in range(start+1, end-1)):
        flags.append("multiple")
    return dict(t=float(T[i]), mm=float(a[i]), flag=", ".join(flags))


def score(model, obs):
    p, q = crest(model), crest(obs)
    ok = np.isfinite(model) & np.isfinite(obs)
    valid = p["t"] is not None and q["t"] is not None
    return dict(n=int(ok.sum()), rmse_mm=float(np.sqrt(np.mean((model[ok]-obs[ok])**2))) if ok.any() else None,
                model_s=p["t"], lab_s=q["t"], model_mm=p["mm"], lab_mm=q["mm"],
                error_s=round(p["t"]-q["t"], 2) if valid else None,
                error_mm=p["mm"]-q["mm"] if valid else None,
                model_flag=p["flag"], lab_flag=q["flag"])
