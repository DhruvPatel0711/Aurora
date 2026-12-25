"""Give the app a database user that can read and write rows but not change or drop tables.

    uv run python scripts/limit_db_user.py [SUPERUSER]     # from backend/; default: postgres

Run it once, yourself: it asks for the superuser's password and does not keep it. The new user,
`tutor_app`, goes into `.env` as DATABASE_URL. The old one, which owns the tables, stays there as
DATABASE_OWNER_URL and is used only by `alembic`. Safe to run again: it makes a new password.
"""

import os
import re
import secrets
import sys
from getpass import getpass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # run from anywhere

import psycopg
from psycopg import sql
from sqlalchemy import make_url

from app.config import ROOT, settings

APP_USER = "tutor_app"
READ_ONLY = ("alembic_version", "checkpoint_migrations")  # only a migration writes these


def dsn(url: str) -> str:
    return url.replace("+asyncpg", "")


def limit(superuser: str, password: str, owner_url: str) -> str:
    """Create the user and its rights; returns the address the app should use from now on."""
    owner = make_url(owner_url)
    new = secrets.token_urlsafe(24)
    app = sql.Identifier(APP_USER)
    admin = owner.set(drivername="postgresql", username=superuser, password=password)
    with psycopg.connect(admin.render_as_string(hide_password=False)) as db:
        exists = db.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (APP_USER,)).fetchone()
        db.execute(
            sql.SQL("{} ROLE {} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD {}").format(
                sql.SQL("ALTER" if exists else "CREATE"), app, sql.Literal(new)
            )
        )
    with psycopg.connect(dsn(owner_url)) as db:  # the owner hands out rights to its own tables
        rows, numbers = "SELECT, INSERT, UPDATE, DELETE", "USAGE, SELECT"
        for statement in (
            f"GRANT {rows} ON ALL TABLES IN SCHEMA public TO {{}}",
            f"GRANT {numbers} ON ALL SEQUENCES IN SCHEMA public TO {{}}",
            # tables that later migrations add
            f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT {rows} ON TABLES TO {{}}",
            f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT {numbers} ON SEQUENCES TO {{}}",
            *(f"REVOKE INSERT, UPDATE, DELETE ON {table} FROM {{}}" for table in READ_ONLY),
        ):
            db.execute(sql.SQL(statement).format(app))
    url = owner.set(username=APP_USER, password=new).render_as_string(hide_password=False)
    with psycopg.connect(dsn(url)) as db:  # prove it before anything relies on it
        db.execute("SELECT count(*) FROM users")
        if db.execute("SELECT has_schema_privilege('public', 'CREATE')").fetchone()[0]:
            sys.exit("Stopped: this user could still create tables. .env was not changed.")
    return url


def save(env: Path, app_url: str, owner_url: str) -> None:
    text = env.read_text(encoding="utf-8")
    for name, value in (("DATABASE_URL", app_url), ("DATABASE_OWNER_URL", owner_url)):
        line = f"{name}={value}"
        text, found = re.subn(rf"^{name}=.*$", lambda _, line=line: line, text, flags=re.M)
        if not found:
            text = f"{text.rstrip()}\n{line}\n"
    draft = env.with_name(".env.new")  # swapped in whole, so a crash cannot leave half a file
    draft.write_text(text, encoding="utf-8")
    os.replace(draft, env)


if __name__ == "__main__":
    superuser = sys.argv[1] if len(sys.argv) > 1 else "postgres"
    owner_url = settings.database_owner_url or settings.database_url
    try:
        app_url = limit(
            superuser, getpass(f"Password of the database user {superuser}: "), owner_url
        )
    except psycopg.Error as e:
        sys.exit(f"Nothing was changed in .env. The database said: {e}")
    save(ROOT / ".env", app_url, owner_url)
    print(f"Done. The app now uses {APP_USER}. Restart Aurora.")
