"""Dense rating matrix (user x item) + mask; 943x1682 is small enough for the dense form.

Unrated cells have M=False and R=0 only for convenience; 0 is NOT a rating:
every computation is multiplied by the mask M.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd


@dataclass
class RatingMatrix:
    user_ids: np.ndarray  # index -> user_id (sorted)
    item_ids: np.ndarray  # index -> movie_id (sorted)
    R: np.ndarray  # float64, 0 where missing
    M: np.ndarray  # bool, True where there is a rating

    def __post_init__(self):
        self.user_index = {int(u): i for i, u in enumerate(self.user_ids)}
        self.item_index = {int(m): i for i, m in enumerate(self.item_ids)}

    @classmethod
    def from_frame(cls, df: pd.DataFrame) -> "RatingMatrix":
        user_ids = np.sort(df["user_id"].unique())
        item_ids = np.sort(df["movie_id"].unique())
        ui = np.searchsorted(user_ids, df["user_id"].to_numpy())
        ii = np.searchsorted(item_ids, df["movie_id"].to_numpy())
        R = np.zeros((len(user_ids), len(item_ids)))
        M = np.zeros_like(R, dtype=bool)
        if M[ui, ii].any():
            raise ValueError("Duplicate (user, movie) pair in the training data")
        R[ui, ii] = df["rating"].to_numpy()
        M[ui, ii] = True
        return cls(user_ids, item_ids, R, M)

    @property
    def shape(self) -> tuple[int, int]:
        return self.R.shape
