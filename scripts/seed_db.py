"""Initialise the operational database: films, genres, MovieLens profiles (TRAIN ratings only) and 3 demo accounts.

    python scripts/seed_db.py [--reset]

Demo-account passwords are NOT in the code: if KNN_SEED_*_PASSWORD is empty, the script generates random ones and writes them to
.env (git-ignored). The script prints only usernames, never passwords: open .env to read them.
"""

import argparse
import re
import secrets
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.stdout.reconfigure(encoding="utf-8")

import pandas as pd  # noqa: E402

ENV = ROOT / ".env"
SEED_KEYS = ["KNN_SEED_ADMIN_PASSWORD", "KNN_SEED_DS_PASSWORD", "KNN_SEED_USER_PASSWORD"]
PLACEHOLDERS = {"", "change-me-to-a-long-random-string", "dev-only-change-me"}


def ensure_env() -> list[str]:
    """Make sure .env has a real JWT secret and demo passwords; return the keys that were just generated."""
    if not ENV.exists():
        shutil.copy(ROOT / ".env.example", ENV)
    text = ENV.read_text(encoding="utf-8")
    generated = []
    for key in ["KNN_JWT_SECRET", *SEED_KEYS]:
        m = re.search(rf"^{key}=(.*)$", text, re.M)
        value = m.group(1).strip() if m else ""
        if value in PLACEHOLDERS:
            new = f"{key}={secrets.token_urlsafe(32 if key == 'KNN_JWT_SECRET' else 12)}"
            text = re.sub(rf"^{key}=.*$", new, text, flags=re.M) if m else text.rstrip("\n") + f"\n{new}\n"
            generated.append(key)
    ENV.write_text(text, encoding="utf-8")
    return generated


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true", help="drop every table and recreate it")
    args = ap.parse_args()

    generated = ensure_env()
    from backend.app.config import get_settings

    get_settings.cache_clear()
    s = get_settings()

    from sqlalchemy import select, text
    from sqlalchemy.orm import sessionmaker

    from backend.app.db import Base, make_engine
    from backend.app.models import Genre, Movie, Rating, User
    from backend.app.security import hash_password

    processed = s.path(s.processed_dir)
    for f in ("movies.csv", "train.csv"):
        if not (processed / f).exists():
            print(f"Missing {processed / f}. Run scripts/prepare_data.py first.", file=sys.stderr)
            return 1
    engine = make_engine(s.database_url)
    if args.reset:
        Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    Session = sessionmaker(engine, expire_on_commit=False)

    movies = pd.read_csv(processed / "movies.csv")
    train = pd.read_csv(processed / "train.csv")
    with Session() as db:
        if db.scalar(select(Movie.id).limit(1)) is not None:
            print("The database already has data: skipping films/ratings (use --reset to recreate).")
        else:
            names = sorted({g for gs in movies["genres"].fillna("") for g in gs.split("|") if g})
            genre_rows = {n: Genre(name=n) for n in names}
            db.add_all(genre_rows.values())
            for r in movies.itertuples():
                db.add(Movie(
                    id=int(r.movie_id), title=r.title, year=None if pd.isna(r.year) else int(r.year),
                    release_date=None if pd.isna(r.release_date) else r.release_date,
                    imdb_url=None if pd.isna(r.imdb_url) else r.imdb_url,
                    genres=[genre_rows[g] for g in (r.genres.split("|") if isinstance(r.genres, str) else [])],
                ))
            # MovieLens profiles: id = ml_user_id (1-943), so new app users always get id >= 944 (FR02). They cannot sign in.
            db.add_all(User(id=int(u), kind="movielens", ml_user_id=int(u), role="user", is_active=False) for u in sorted(train["user_id"].unique()))
            db.flush()
            db.execute(Rating.__table__.insert(), [
                {"user_id": int(r.user_id), "movie_id": int(r.movie_id), "rating": int(r.rating), "source": "movielens"}
                for r in train.itertuples()
            ])
            db.commit()
            print(f"Loaded {len(movies)} films, {len(names)} genres, {train['user_id'].nunique()} MovieLens profiles, {len(train)} ratings (train).")

        for role, uname, pwd in (
            ("admin", s.seed_admin_username, s.seed_admin_password),
            ("data_scientist", s.seed_ds_username, s.seed_ds_password),
            ("user", s.seed_user_username, s.seed_user_password),
        ):
            u = db.scalar(select(User).where(User.username == uname))
            if u is None:
                db.add(User(username=uname, password_hash=hash_password(pwd), role=role, kind="app"))
                print(f"Created demo account: {uname} (role {role})")
            else:
                print(f"Account {uname} already exists: left unchanged.")
        db.commit()
    if generated:
        print(f"Generated {len(generated)} new secret values in {ENV.name} (not shown). Open the file to read the demo passwords.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
