"""Optional GPU acceleration (CuPy) for the dense matrix products behind the similarity step.

The model is the same on CPU and GPU: only the products E@E.T, M@M.T, ... run on the GPU, in float64, so results
agree with NumPy to about 1e-16. Nothing changes if CuPy or a CUDA GPU is missing: everything falls back to NumPy.

    KNN_DEVICE=auto   (default) use the GPU when CuPy and a CUDA device work, otherwise the CPU
    KNN_DEVICE=cpu    never use the GPU
    KNN_DEVICE=gpu    same as auto, but print a warning if the GPU cannot be used

Install (NVIDIA GPU, CUDA 12/13 driver):  python -m pip install "cupy-cuda13x[ctk]"   (use cupy-cuda12x[ctk] for CUDA 12)
"""

from __future__ import annotations

import os
import sys
from collections import OrderedDict

import numpy as np

_state: dict = {"checked": False, "cp": None, "name": "cpu"}
_cache: "OrderedDict[tuple, tuple]" = OrderedDict()  # keeps the source arrays alive so id() is never reused
_CACHE_SIZE = 4


def _probe():
    mode = os.environ.get("KNN_DEVICE", "auto").strip().lower()
    _state["checked"] = True
    if mode == "cpu":
        return
    try:
        import cupy as cp

        if cp.cuda.runtime.getDeviceCount() < 1:
            raise RuntimeError("no CUDA device")
        a = cp.asarray(np.eye(4))
        if float((a @ a).sum()) != 4.0:  # also forces the CUDA libraries to load
            raise RuntimeError("GPU self-test failed")
        _state["cp"] = cp
        _state["name"] = "gpu: " + cp.cuda.runtime.getDeviceProperties(0)["name"].decode()
    except Exception as exc:  # noqa: BLE001 - any failure means "use the CPU"
        if mode == "gpu":
            print(f"[accel] GPU requested but not usable ({exc}); using the CPU", file=sys.stderr)


def cupy():
    """The CuPy module when the GPU is usable, else None."""
    if not _state["checked"]:
        _probe()
    return _state["cp"]


def device_name() -> str:
    cupy()
    return _state["name"]


def disable(reason: str = "") -> None:
    _state["cp"], _state["name"] = None, "cpu" + (f" ({reason})" if reason else "")
    _cache.clear()


def _gpu_arrays(E: np.ndarray, M: np.ndarray, cp):
    """Device copies of E, M (float64) and E*E, cached per matrix pair (they are large and reused on every request)."""
    key = (id(E), id(M), E.shape)
    hit = _cache.get(key)
    if hit is not None:
        _cache.move_to_end(key)
        return hit[2]
    Eg = cp.asarray(E, dtype=cp.float64)
    Mg = cp.asarray(M, dtype=cp.float64)
    arrays = (Eg, Mg, Eg * Eg)
    _cache[key] = (E, M, arrays)
    while len(_cache) > _CACHE_SIZE:
        _cache.popitem(last=False)
    return arrays


def gram_baseline(E: np.ndarray, M: np.ndarray):
    """(E@E.T, M@M.T, (E*E)@M.T) as NumPy arrays, or None to tell the caller to use NumPy."""
    cp = cupy()
    if cp is None:
        return None
    try:
        Eg, Mg, E2 = _gpu_arrays(E, M, cp)
        return cp.asnumpy(Eg @ Eg.T), cp.asnumpy(Mg @ Mg.T), cp.asnumpy(E2 @ Mg.T)
    except Exception as exc:  # noqa: BLE001
        disable(str(exc)[:60])
        return None


def gram_pearson(R: np.ndarray, M: np.ndarray):
    """(M@M.T, Rm@M.T, Rm@Rm.T, (Rm*Rm)@M.T) with Rm = R*M, or None."""
    cp = cupy()
    if cp is None:
        return None
    try:
        Rg = cp.asarray(R, dtype=cp.float64)
        Mg = cp.asarray(M, dtype=cp.float64)
        Rm = Rg * Mg
        return tuple(cp.asnumpy(x) for x in (Mg @ Mg.T, Rm @ Mg.T, Rm @ Rm.T, (Rm * Rm) @ Mg.T))
    except Exception as exc:  # noqa: BLE001
        disable(str(exc)[:60])
        return None


def profile_terms(E: np.ndarray, M: np.ndarray, e_q: np.ndarray, m_q: np.ndarray):
    """(E@e_q, M@m_q, (E*E)@m_q, M@(e_q*e_q)) for one query profile, or None."""
    cp = cupy()
    if cp is None:
        return None
    try:
        Eg, Mg, E2 = _gpu_arrays(E, M, cp)
        e = cp.asarray(e_q, dtype=cp.float64)
        m = cp.asarray(m_q, dtype=cp.float64)
        return tuple(cp.asnumpy(x) for x in (Eg @ e, Mg @ m, E2 @ m, Mg @ (e * e)))
    except Exception as exc:  # noqa: BLE001
        disable(str(exc)[:60])
        return None
