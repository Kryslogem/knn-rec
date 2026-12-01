"""User-user similarity, vectorised with matrix products.

With E (residuals, 0 where missing) and M (mask), over the common films I_uv:
    numerator    = (E @ E.T)[u,v]
    |I_uv|       = (M @ M.T)[u,v]
    sum e_u^2    = ((E*E) @ M.T)[u,v]        (summed only over films v also rated)
Pearson-baseline:  rho = numerator / sqrt(sum e_u^2 * sum e_v^2)
Shrinkage:         s = (|I_uv|-1) / (|I_uv|-1+shrinkage) * rho
Convention: needs |I_uv| >= max(min_support, 2); otherwise s = 0. Zero denominator -> s = 0. Diagonal = 0.
"""

from __future__ import annotations

import numpy as np

from ml import accel


def _shrink(rho: np.ndarray, n_common: np.ndarray, shrinkage: float, min_support: int) -> np.ndarray:
    """Apply shrinkage and the common-film threshold; used for matrices and for vectors (profiles outside the training split)."""
    denom = n_common - 1 + shrinkage
    with np.errstate(divide="ignore", invalid="ignore"):
        factor = np.where(denom > 0, (n_common - 1) / denom, 0.0)
    sim = np.where(n_common < max(min_support, 2), 0.0, rho * factor)
    return np.clip(sim, -1.0, 1.0)  # guard against rounding error


def _finish(rho: np.ndarray, n_common: np.ndarray, shrinkage: float, min_support: int) -> np.ndarray:
    sim = _shrink(rho, n_common, shrinkage, min_support)
    np.fill_diagonal(sim, 0.0)
    return sim


def profile_similarity_baseline(
    E: np.ndarray, M: np.ndarray, e_q: np.ndarray, m_q: np.ndarray, shrinkage: float, min_support: int
) -> np.ndarray:
    """Pearson-baseline similarity between ONE query profile (residual e_q, mask m_q) and every training user.

    Same formula as `pearson_baseline` but for a single row: used for users outside the training split (fold-in).
    """
    gpu = accel.profile_terms(E, M, e_q, m_q)  # None when no usable GPU: same maths with NumPy below
    if gpu is not None:
        num, n, sq_v, sq_q = gpu
    else:
        Mf, mq = M.astype(float), m_q.astype(float)
        num = E @ e_q
        n = Mf @ mq
        sq_v, sq_q = (E * E) @ mq, Mf @ (e_q * e_q)
    den = np.sqrt(sq_v * sq_q)
    with np.errstate(divide="ignore", invalid="ignore"):
        rho = np.where(den > 0, num / den, 0.0)
    return _shrink(rho, n, shrinkage, min_support)


def profile_similarity_pearson(
    R: np.ndarray, M: np.ndarray, r_q: np.ndarray, m_q: np.ndarray, shrinkage: float, min_support: int
) -> np.ndarray:
    """One row of `pearson` (KNNBasic) for a query profile."""
    Mf, mq = M.astype(float), m_q.astype(float)
    Rm, rq = R * M, r_q * m_q
    n = Mf @ mq
    S_v, S_q = Rm @ mq, Mf @ rq
    with np.errstate(divide="ignore", invalid="ignore"):
        num = Rm @ rq - S_v * S_q / n
        den = np.sqrt(((Rm * Rm) @ mq - S_v**2 / n) * (Mf @ (rq * rq) - S_q**2 / n))
        rho = np.where((n > 0) & (den > 1e-12), num / den, 0.0)
    return _shrink(rho, n, shrinkage, min_support)


def pearson_baseline(E: np.ndarray, M: np.ndarray, shrinkage: float = 100.0, min_support: int = 1) -> np.ndarray:
    """Pearson on residuals from the baseline. E must be 0 where missing."""
    gpu = accel.gram_baseline(E, M)
    if gpu is not None:
        num, n_common, sq = gpu
    else:
        Mf = M.astype(float)
        num = E @ E.T
        n_common = Mf @ Mf.T
        sq = (E * E) @ Mf.T  # sq[u,v] = sum_{i in I_uv} e_ui^2
    den = np.sqrt(sq * sq.T)
    with np.errstate(divide="ignore", invalid="ignore"):
        rho = np.where(den > 0, num / den, 0.0)
    return _finish(rho, n_common, shrinkage, min_support)


def pearson(R: np.ndarray, M: np.ndarray, shrinkage: float = 0.0, min_support: int = 1) -> np.ndarray:
    """Plain Pearson (for KNNBasic): centre by each user's mean OVER THE COMMON films."""
    gpu = accel.gram_pearson(R, M)
    if gpu is not None:
        n, S, cross, sq = gpu
    else:
        Rm = R * M
        Mf = M.astype(float)
        n = Mf @ Mf.T
        S = Rm @ Mf.T  # S[u,v] = sum_{i in I_uv} r_ui
        cross = Rm @ Rm.T  # sum r_ui r_vi
        sq = (Rm * Rm) @ Mf.T  # sum_{i in I_uv} r_ui^2
    with np.errstate(divide="ignore", invalid="ignore"):
        num = cross - S * S.T / n
        var_u = sq - S * S / n
        den = np.sqrt(var_u * var_u.T)
        rho = np.where((n > 0) & (den > 1e-12), num / den, 0.0)
    return _finish(rho, n, shrinkage, min_support)
