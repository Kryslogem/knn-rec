"""Training pipeline shared by the CLI (scripts/train.py) and the backend (background job).

run_training(cfg, ...) fits on TRAIN -> evaluates on VALIDATION -> saves a versioned artifact.
It does NOT read the test split. If test metrics of exactly this configuration/split already exist (from scripts/evaluate.py),
pass them as `test_metrics` to store them; a model trained on other data must pass None.
"""

from __future__ import annotations

import hashlib
import json
import platform
import time
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

from ml.eval.evaluate import evaluate_model
from ml.models.artifact import save_artifact, unique_version
from ml.models.knn import KNNModel
from ml.models.popular import PopularModel


def knn_from_config(cfg: dict) -> KNNModel:
    b, s, k = cfg["baseline"], cfg["similarity"], cfg["knn"]
    return KNNModel(
        "baseline", k=k["k"], min_k=k["min_k"], shrinkage=s["shrinkage"], min_support=s["min_support"],
        n_epochs=b["n_epochs"], reg_u=b["reg_u"], reg_i=b["reg_i"],
    )


def config_hash(cfg: dict) -> str:
    keys = ("baseline", "similarity", "knn", "serving")
    return hashlib.sha256(json.dumps({k: cfg[k] for k in keys}, sort_keys=True).encode()).hexdigest()


def run_training(
    cfg: dict,
    processed_dir: str | Path,
    models_dir: str | Path,
    test_metrics: dict | None = None,
    log=print,
    full_data: bool = False,
) -> dict:
    """full_data=True trains on train + validation + test together: the final model for serving.

    It is saved as its own version with NO validation or test metrics (the model has seen every rating, so any such
    number would be meaningless); only an in-sample fit is recorded, clearly labelled. Choose hyperparameters first
    with a normal run.
    """
    processed_dir, models_dir = Path(processed_dir), Path(models_dir)
    train = pd.read_csv(processed_dir / "train.csv")
    val = pd.read_csv(processed_dir / "validation.csv")  # the test split is only opened in full-data mode
    if full_data:
        train = pd.concat([train, val, pd.read_csv(processed_dir / "test.csv")], ignore_index=True)
    catalog = np.array(sorted(pd.read_csv(processed_dir / "movies.csv")["movie_id"]))
    manifest = json.loads((processed_dir / "split_manifest.json").read_text(encoding="utf-8"))
    serving = cfg["serving"]

    scope = "ALL" if full_data else "the train split:"
    log(f"[1/3] Training KNNBaseline (ALS + Pearson-baseline + shrinkage) on {scope} {len(train):,} ratings")
    t0 = time.time()
    knn = knn_from_config(cfg).fit(train)
    popular = PopularModel(serving["popular_bayes_m"]).fit(train)
    fit_seconds = time.time() - t0

    if full_data:
        log("[2/3] Skipping validation and test: the model has seen every rating")
        val_metrics = None
        fit_rmse = float(np.sqrt(((knn.predict_frame(train)["est"] - train["rating"]) ** 2).mean()))
    else:
        log("[2/3] Evaluating on the validation split")
        val_metrics, _ = evaluate_model(knn, val, train, catalog, min_item_ratings=int(serving["min_item_ratings"]))

    chash = config_hash(cfg)
    version = unique_version(models_dir, f"knnbaseline-{'full-' if full_data else ''}{datetime.now():%Y%m%d-%H%M%S}-{chash[:8]}")
    meta = {
        "version": version,
        "algorithm": "knn_baseline",
        "params": {
            "mode": "baseline", "k": knn.k, "min_k": knn.min_k, "shrinkage": knn.shrinkage,
            "min_support": knn.min_support, "n_epochs": knn.n_epochs, "reg_u": knn.reg_u, "reg_i": knn.reg_i,
        },
        "serving": dict(serving),
        "config_hash": chash,
        "data_hash": manifest["u_data_sha256"],
        "split_hash": manifest["split_hash"],
        "trained_on": "train + validation + test (all ratings)" if full_data else "train",
        "trained_on_full_data": full_data,
        "n_ratings": int(len(train)),
        "includes_app_ratings": False,
        "n_users": int(knn.rm.shape[0]),
        "n_items": int(knn.rm.shape[1]),
        "fit_seconds": round(fit_seconds, 3),
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "environment": {"python": platform.python_version(), "numpy": np.__version__, "pandas": pd.__version__},
    }
    metrics = {
        "validation": val_metrics,
        "test": None if full_data else test_metrics,
        "note": "Test metrics are present only when the configuration and split match the official evaluation (scripts/evaluate.py).",
    }
    if full_data:
        metrics["training_fit"] = {
            "rmse_in_sample": fit_rmse, "n_ratings": int(len(train)),
            "note": "Error on ratings the model was trained on. It is NOT an estimate of accuracy on new ratings.",
        }
        metrics["note"] = ("Trained on every rating, so this version has no held-out metrics. Expected accuracy is the one reported "
                           "for the same configuration trained on the train split.")
    log("[3/3] Saving the artifact")
    path = save_artifact(models_dir / version, knn, popular, meta, metrics)
    return {"version": version, "path": path, "meta": meta, "metrics": metrics}
