"""Hyperparameter grid search on VALIDATION (the test split is never touched).

Optimisation: refit only when (reg_u, reg_i, n_epochs, shrinkage, min_support) change; k and min_k change on a fitted model.
Selection rule: lowest validation RMSE (rounded to 4 digits); ties -> higher NDCG@10.
NDCG is computed only for the `ndcg_top` configurations with the best RMSE, because full-catalogue ranking is slow.
"""

from __future__ import annotations

import itertools

import numpy as np
import pandas as pd

from ml.eval.evaluate import _items_by_user, allowed_mask, evaluate_model, rank_from_scores, ranking_block, relevant_items
from ml.eval.metrics import rmse
from ml.models.knn import KNNModel


def run_grid(train: pd.DataFrame, val: pd.DataFrame, grid: dict, log=print) -> pd.DataFrame:
    rows = []
    fits = list(itertools.product(grid["reg"], grid["n_epochs"], grid["shrinkage"], grid["min_support"]))
    for n, ((reg_u, reg_i), n_epochs, shrinkage, min_support) in enumerate(fits, 1):
        model = KNNModel(
            "baseline", k=grid["k"][0], min_k=1, shrinkage=shrinkage, min_support=min_support,
            n_epochs=n_epochs, reg_u=reg_u, reg_i=reg_i,
        ).fit(train)
        for min_k, k in itertools.product(grid["min_k"], grid["k"]):
            model.k, model.min_k = k, min_k
            out = model.predict_frame(val)
            rows.append(
                {
                    "reg_u": reg_u, "reg_i": reg_i, "n_epochs": n_epochs, "shrinkage": shrinkage,
                    "min_support": min_support, "min_k": min_k, "k": k,
                    "val_rmse": rmse(val["rating"], out["est"]),
                    "val_mae": float((out["est"] - val["rating"]).abs().mean()),
                    "val_knn_coverage": float((out["source"] == "knn").mean()),
                }
            )
        log(f"  fit {n}/{len(fits)} xong")
    return pd.DataFrame(rows)


def select_best(results: pd.DataFrame, train, val, catalog_ids, ndcg_top: int = 3, log=print) -> tuple[dict, pd.DataFrame]:
    """Pick the best configuration; add a val_ndcg@10 column for the top `ndcg_top` candidates."""
    results = results.sort_values("val_rmse").reset_index(drop=True)
    results["val_ndcg@10"] = float("nan")
    for i in range(ndcg_top):
        r = results.loc[i]
        model = KNNModel(
            "baseline", k=int(r.k), min_k=int(r.min_k), shrinkage=r.shrinkage, min_support=int(r.min_support),
            n_epochs=int(r.n_epochs), reg_u=r.reg_u, reg_i=r.reg_i,
        ).fit(train)
        m, _ = evaluate_model(model, val, train, catalog_ids)
        results.loc[i, "val_ndcg@10"] = m["ndcg@10"]
        log(f"  top{i + 1}: rmse={r.val_rmse:.4f} ndcg@10={m['ndcg@10']:.4f}")
    top = results.head(ndcg_top).copy()
    top["rmse_r4"] = top["val_rmse"].round(4)
    best = top.sort_values(["rmse_r4", "val_ndcg@10"], ascending=[True, False]).iloc[0]
    keys = ["reg_u", "reg_i", "n_epochs", "shrinkage", "min_support", "min_k", "k"]
    cfg = {key: (float(best[key]) if key in ("reg_u", "reg_i", "shrinkage") else int(best[key])) for key in keys}
    return cfg, results


def choose_item_threshold(
    model, val, train, catalog_ids, grid: list[int], k: int = 10, min_candidate_share: float = 0.25, log=print
) -> tuple[int, pd.DataFrame]:
    """Choose the minimum number of ratings a film needs to be ranked, by NDCG@10 on VALIDATION,
    subject to keeping >= `min_candidate_share` of the catalogue as candidates.

    `model` is fitted on train. Scores are computed once; ties -> the smaller threshold.
    """
    catalog_ids = np.asarray(catalog_ids)
    relevant = relevant_items(val)
    users = sorted(relevant)
    exclude = _items_by_user(train)
    est, _ = model.score_matrix(users, catalog_ids)
    counts = train.groupby("movie_id").size()
    rows = []
    for t in sorted(grid):
        tops = rank_from_scores(est, users, catalog_ids, exclude, k, allowed_mask(catalog_ids, counts, t))
        m = ranking_block(tops, relevant, len(catalog_ids), k)
        n_ok = int(allowed_mask(catalog_ids, counts, t).sum())
        rows.append({"min_item_ratings": t, "n_candidate_items": n_ok, **{f"val_{a}": b for a, b in m.items()}})
        log(f"  threshold {t:>3}: {n_ok:>4} eligible films, NDCG@10={m[f'ndcg@{k}']:.4f}, Recall@10={m[f'recall@{k}']:.4f}")
    table = pd.DataFrame(rows)
    table["share_of_catalog"] = table["n_candidate_items"] / len(catalog_ids)
    # NDCG increases monotonically with the threshold, so choosing by NDCG alone would shrink the list to the few hundred most popular films;
    # constraint: keep at least `min_candidate_share` of the catalogue as candidates.
    ok = table[table["share_of_catalog"] >= min_candidate_share]
    best = ok.sort_values([f"val_ndcg@{k}", "min_item_ratings"], ascending=[False, True]).iloc[0]
    return int(best["min_item_ratings"]), table


def tune_k_for_competitor(mode: str, cfg: dict, train, val, k_grid: list[int], shrinkage: float) -> tuple[int, list[dict]]:
    """Choose k for the baselines (KNNBasic / KNNBaseline without shrinkage); everything else stays as in the frozen configuration."""
    model = KNNModel(
        mode, k=k_grid[0], min_k=cfg["min_k"], shrinkage=shrinkage, min_support=cfg["min_support"],
        n_epochs=cfg["n_epochs"], reg_u=cfg["reg_u"], reg_i=cfg["reg_i"],
    ).fit(train)
    curve = []
    for k in k_grid:
        model.k = k
        curve.append({"k": k, "val_rmse": rmse(val["rating"], model.predict_frame(val)["est"])})
    best = min(curve, key=lambda r: (round(r["val_rmse"], 4), r["k"]))
    return best["k"], curve
