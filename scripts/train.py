"""Stage 4: train + save a versioned artifact.

    python scripts/train.py --config configs/model.yaml [--activate]
--activate writes artifacts/models/active.json (the backend uses it as the startup model).
"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.stdout.reconfigure(encoding="utf-8")

from ml.data.load import load_yaml  # noqa: E402
from ml.pipeline import config_hash, run_training  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="configs/model.yaml")
    ap.add_argument("--activate", action="store_true")
    ap.add_argument("--full-data", action="store_true",
                    help="train on ALL ratings (train + validation + test) for the final model; no held-out metrics are recorded")
    ap.add_argument("--processed-dir", help="split folder to train on (default: the one in configs/data.yaml)")
    ap.add_argument("--models-dir", help="where to write the model version (default: artifacts/models)")
    args = ap.parse_args()

    cfg = load_yaml(ROOT / args.config)
    data_cfg = load_yaml(ROOT / "configs/data.yaml")
    processed = ROOT / (args.processed_dir or data_cfg["paths"]["processed_dir"])
    reports = ROOT / data_cfg["paths"]["report_dir"]
    models_dir = ROOT / (args.models_dir or "artifacts/models")

    manifest = json.loads((processed / "split_manifest.json").read_text(encoding="utf-8"))
    if cfg.get("split_hash") != manifest["split_hash"]:
        print("The configuration was chosen on a different split than this one. Re-run the tuning script for this data.", file=sys.stderr)
        return 1

    # Attach test metrics ONLY if comparison.json belongs to exactly this configuration (the test split is not re-run here).
    test_metrics = None
    cmp_path = reports / "comparison.json"
    if cmp_path.exists():
        cmp = json.loads(cmp_path.read_text(encoding="utf-8"))
        if config_hash(cmp["config"]) == config_hash(cfg) and cmp["split_hash"] == manifest["split_hash"]:
            test_metrics = next(r for r in cmp["rows"] if r["model"] == "knn_baseline" and r["split"] == "test")

    res = run_training(cfg, processed, models_dir, None if args.full_data else test_metrics, full_data=args.full_data)
    print(f"Version: {res['version']}  ({res['path'].relative_to(ROOT).as_posix()})")
    v = res["metrics"]["validation"]
    thr = cfg["serving"]["min_item_ratings"]
    if v is not None:
        print(f"  validation: RMSE={v['rmse']:.4f} NDCG@10(filtered)={v.get(f'ndcg@10_min{thr}', float('nan')):.4f}")
    else:
        fit_rmse = res["metrics"]["training_fit"]["rmse_in_sample"]
        print(f"  trained on ALL {res['meta']['n_ratings']:,} ratings; in-sample RMSE {fit_rmse:.4f} (not an accuracy estimate); no held-out metrics")
    if not args.full_data:
        print("  test metrics:", "attached from the official evaluation" if test_metrics else "none (this configuration has not been run through evaluate.py)")
    saved = json.loads((res["path"] / "meta.json").read_text(encoding="utf-8"))
    print(f"  integrity: model.npz sha256 {saved['model_sha256'][:16]}...  | readable parameters: parameters.json")
    if args.activate:
        (models_dir / "active.json").write_text(json.dumps({"version": res["version"]}), encoding="utf-8")
        print("  activated: artifacts/models/active.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
