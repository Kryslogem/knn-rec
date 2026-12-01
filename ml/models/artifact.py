"""Save / load versioned model artifacts: artifacts/models/<version>/{model.npz, meta.json, metrics.json}.

model.npz: mu, b_u, b_i, the training rating matrix (R; mask M = R > 0 because ratings are 1..5), user/film mappings,
the user-user similarity matrix, the popularity table. Residuals and the baseline are re-derived on load.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from ml.models.baseline import BiasParams
from ml.models.knn import KNNModel
from ml.models.matrix import RatingMatrix
from ml.models.popular import PopularModel

ARTIFACT_FORMAT = 1


@dataclass
class Bundle:
    knn: KNNModel
    popular: PopularModel
    meta: dict
    metrics: dict
    path: Path

    @property
    def version(self) -> str:
        return self.meta["version"]

    @property
    def min_item_ratings(self) -> int:
        return int(self.meta["serving"].get("min_item_ratings", 0))


def _json_default(o):
    if isinstance(o, (np.floating, np.integer)):
        return o.item()
    raise TypeError(f"Cannot serialize {type(o)}")


def file_sha256(path: str | Path, chunk: int = 1 << 22) -> str:
    import hashlib

    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(chunk), b""):
            h.update(block)
    return h.hexdigest()


def write_parameters(out_dir: Path, meta: dict, mu: float, b_u: np.ndarray, b_i: np.ndarray, user_ids, item_ids) -> None:
    """parameters.json: the learned parameters in readable form (the full arrays are in model.npz)."""

    def stats(a):
        return {"count": int(len(a)), "min": float(a.min()), "max": float(a.max()), "mean": float(a.mean()), "std": float(a.std())}

    top, bottom = np.argsort(-b_i)[:5], np.argsort(b_i)[:5]
    doc = {
        "version": meta["version"], "engine": meta.get("engine", "dense"), "trained_on": meta.get("trained_on"),
        "hyperparameters": meta["params"], "serving": meta["serving"],
        "learned": {
            "mu_global_mean_rating": float(mu), "user_bias": stats(b_u), "film_bias": stats(b_i),
            "films_with_highest_bias": [{"movie_id": int(item_ids[j]), "bias": round(float(b_i[j]), 4)} for j in top],
            "films_with_lowest_bias": [{"movie_id": int(item_ids[j]), "bias": round(float(b_i[j]), 4)} for j in bottom],
            "formula": "baseline = mu + user_bias + film_bias; neighbours then adjust it (every value is in model.npz)",
        },
        "integrity": {"model_npz_sha256": meta.get("model_sha256"), "data_hash": meta.get("data_hash"),
                      "split_hash": meta.get("split_hash"), "config_hash": meta.get("config_hash")},
    }
    (out_dir / "parameters.json").write_text(json.dumps(doc, indent=2, ensure_ascii=False, default=_json_default), encoding="utf-8")


def save_artifact(out_dir: str | Path, knn: KNNModel, popular: PopularModel, meta: dict, metrics: dict) -> Path:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=False)  # versions are immutable: never overwritten
    rm = knn.rm
    arrays = dict(
        mu=np.array(knn.mu),
        user_ids=rm.user_ids,
        item_ids=rm.item_ids,
        R=rm.R,
        sim=knn.sim,
        pop_score=popular.score.reindex(rm.item_ids).to_numpy(),
        pop_count=popular.count.reindex(rm.item_ids).fillna(0).to_numpy(),
        pop_mu=np.array(popular.mu),
    )
    if knn.bias is not None:
        arrays.update(b_u=knn.bias.b_u, b_i=knn.bias.b_i, objective_history=np.array(knn.bias.objective_history))
    np.savez_compressed(out_dir / "model.npz", **arrays)
    meta = {**meta, "artifact_format": ARTIFACT_FORMAT, "model_sha256": file_sha256(out_dir / "model.npz")}
    if knn.bias is not None:
        write_parameters(out_dir, meta, knn.mu, knn.bias.b_u, knn.bias.b_i, rm.user_ids, rm.item_ids)
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False, default=_json_default), encoding="utf-8")
    (out_dir / "metrics.json").write_text(json.dumps(metrics, indent=2, ensure_ascii=False, default=_json_default), encoding="utf-8")
    return out_dir


def unique_version(models_dir: str | Path, base: str) -> str:
    """base, or base-2, base-3, ... so two runs in the same second (same configuration) never collide."""
    n, name = 1, base
    while (Path(models_dir) / name).exists():
        n += 1
        name = f"{base}-{n}"
    return name


def load_artifact(path: str | Path) -> Bundle:
    path = Path(path)
    meta = json.loads((path / "meta.json").read_text(encoding="utf-8"))
    if meta.get("artifact_format") != ARTIFACT_FORMAT:
        raise ValueError(f"Unsupported artifact format: {meta.get('artifact_format')}")
    metrics = json.loads((path / "metrics.json").read_text(encoding="utf-8"))
    with np.load(path / "model.npz") as z:
        d = {k: z[k] for k in z.files}

    p = meta["params"]
    knn = KNNModel(
        mode=p["mode"], k=p["k"], min_k=p["min_k"], shrinkage=p["shrinkage"], min_support=p["min_support"],
        n_epochs=p["n_epochs"], reg_u=p["reg_u"], reg_i=p["reg_i"],
    )
    R = d["R"]
    rm = RatingMatrix(d["user_ids"], d["item_ids"], R, R > 0)
    bias = (
        BiasParams(float(d["mu"]), d["b_u"], d["b_i"], d["objective_history"].tolist()) if "b_u" in d else None
    )
    knn.set_state(rm, float(d["mu"]), bias, d["sim"])

    pop = PopularModel(meta["serving"].get("popular_bayes_m", 20.0))
    pop.mu = float(d["pop_mu"])
    pop.score = pd.Series(d["pop_score"], index=d["item_ids"])
    pop.count = pd.Series(d["pop_count"], index=d["item_ids"])
    return Bundle(knn, pop, meta, metrics, path)
