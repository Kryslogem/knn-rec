"""ModelRegistry: keeps the serving model in RAM, hot-swaps safely and syncs versions into the DB."""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from backend.app.models import ModelVersion
from ml.models.artifact import Bundle, load_artifact


class ModelRegistry:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._bundle: Bundle | None = None
        self._stats: dict[int, tuple[float, int]] = {}
        self.loaded_at: datetime | None = None

    def get(self) -> Bundle | None:
        return self._bundle  # reading a reference is atomic; hot-swap replaces the whole reference

    def swap(self, bundle: Bundle) -> None:
        """Replace the serving model. The bundle is loaded and validated before this call, so there is never a moment without a model."""
        item_ids, counts, sums = bundle.knn.item_stats()
        means = np.divide(sums, counts, out=np.zeros(len(counts)), where=counts > 0)
        stats = {int(m): (float(a), int(c)) for m, a, c in zip(item_ids, means, counts)}
        with self._lock:
            self._bundle, self._stats, self.loaded_at = bundle, stats, datetime.now(timezone.utc).replace(tzinfo=None)

    def movie_stats(self, movie_id: int) -> tuple[float | None, int]:
        """(mean rating, rating count) computed from the TRAIN split of the running model; (None, 0) if the film is not in train."""
        a, c = self._stats.get(movie_id, (None, 0))
        return (round(a, 3) if c else None), c


def _rel(path: Path, base: Path) -> str:
    try:
        return path.resolve().relative_to(base.resolve()).as_posix()
    except ValueError:
        return path.resolve().as_posix()


def register_bundle(db: Session, bundle: Bundle, base: Path) -> ModelVersion:
    """Add the version to the DB if it is missing (idempotent)."""
    row = db.scalar(select(ModelVersion).where(ModelVersion.version == bundle.version))
    if row:
        return row
    row = ModelVersion(
        version=bundle.version,
        algorithm=bundle.meta["algorithm"],
        config={"params": bundle.meta["params"], "serving": bundle.meta["serving"]},
        data_hash=bundle.meta.get("data_hash"),
        split_hash=bundle.meta.get("split_hash"),
        artifact_path=_rel(bundle.path, base),
        metrics_val=bundle.metrics.get("validation"),
        metrics_test=bundle.metrics.get("test"),
        includes_app_ratings=bool(bundle.meta.get("includes_app_ratings")),
    )
    db.add(row)
    db.commit()
    return row


def sync_artifacts(db: Session, models_dir: Path, base: Path) -> int:
    """Register every artifact folder not yet in the DB (e.g. models trained from the CLI). Returns the number of new versions."""
    n = 0
    if not models_dir.exists():
        return 0
    known = set(db.scalars(select(ModelVersion.version)))
    for d in sorted(p for p in models_dir.iterdir() if (p / "meta.json").exists()):
        try:
            version = json.loads((d / "meta.json").read_text(encoding="utf-8"))["version"]
            if version not in known:
                register_bundle(db, load_artifact(d), base)
                n += 1
        except Exception:  # a broken artifact must not crash startup
            continue
    return n


def set_active(db: Session, row: ModelVersion) -> None:
    """Exactly ONE version is is_active, changed in a single transaction."""
    db.execute(update(ModelVersion).values(is_active=False))
    row.is_active = True
    db.commit()
