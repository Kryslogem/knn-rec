"""Evaluation metrics. Relevant film = held-out rating >= 4.

Conventions (stated in the report):
- Precision@K always divides by K, even when fewer than K films are returned.
- Precision/Recall/NDCG are computed only over users with >= 1 relevant film ("eligible" users).
- NDCG uses binary gain: DCG = sum_{rank r=1..K} rel_r / log2(r+1); IDCG puts min(|rel|, K) relevant films first.
"""

from __future__ import annotations

import math
from typing import Iterable

import numpy as np

RELEVANCE_THRESHOLD = 4


def rmse(y_true, y_pred) -> float:
    d = np.asarray(y_pred, dtype=float) - np.asarray(y_true, dtype=float)
    return float(np.sqrt((d**2).mean()))


def mae(y_true, y_pred) -> float:
    d = np.asarray(y_pred, dtype=float) - np.asarray(y_true, dtype=float)
    return float(np.abs(d).mean())


def ranking_metrics_for_user(ranked: Iterable[int], relevant: set[int], k: int = 10) -> tuple[float, float, float]:
    """Returns (precision@k, recall@k, ndcg@k) for one user; `relevant` must be non-empty."""
    if not relevant:
        raise ValueError("relevant is empty: the user is not eligible")
    top = list(ranked)[:k]
    hits = [1 if m in relevant else 0 for m in top]
    dcg = sum(h / math.log2(i + 2) for i, h in enumerate(hits))
    idcg = sum(1 / math.log2(i + 2) for i in range(min(len(relevant), k)))
    return sum(hits) / k, sum(hits) / len(relevant), dcg / idcg
