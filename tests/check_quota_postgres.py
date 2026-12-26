"""Run with Python after installing pgserver and psycopg[binary].

Uses only a fresh temporary PostgreSQL cluster, never the application's database.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

import pgserver
import psycopg

MIGRATIONS = Path(__file__).resolve().parents[1] / "backend" / "migrations"


def check_quota(uri):
    with psycopg.connect(uri, autocommit=True) as conn:
        conn.execute("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role")
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            sql = migration.read_text()
            # The embedded server has gen_random_uuid but lacks uuid-ossp.
            sql = sql.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', '')
            conn.execute(sql.replace("uuid_generate_v4()", "gen_random_uuid()"))
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            if migration.name >= "004":
                conn.execute(migration.read_text())
        for role in ("anon", "authenticated"):
            assert not conn.execute(
                "SELECT has_function_privilege(%s, 'public.consume_analysis_quota(text,integer,integer)', 'EXECUTE')",
                (role,),
            ).fetchone()[0]

        def charge(user):
            with psycopg.connect(uri) as worker:
                worker.execute("SET ROLE service_role")
                return worker.execute(
                    "SELECT public.consume_analysis_quota(%s, 5, %s)",
                    (user, 2 if user == "minute" else 10),
                ).fetchone()[0]

        with ThreadPoolExecutor(10) as pool:
            results = list(pool.map(charge, ["daily", "minute"] * 40))
        assert results[::2].count("accepted") == 5
        assert results[::2].count("daily") == 35
        assert results[1::2].count("accepted") == 2
        assert results[1::2].count("minute") == 38
        assert dict(conn.execute("SELECT user_id, count FROM ai_usage")) == {"daily": 5, "minute": 2}
        assert dict(conn.execute("SELECT user_id, cardinality(accepted_at) FROM ai_request_windows")) == {
            "daily": 5, "minute": 2,
        }
        conn.execute("UPDATE ai_request_windows SET accepted_at = ARRAY[now() - interval '61 seconds']")
        assert charge("minute") == "accepted"
        assert charge("daily") == "daily"
        print("80 attempts across two accounts, 7 accepted, rolling expiry verified")


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        server = pgserver.get_server(directory)
        try:
            check_quota(server.get_uri())
        finally:
            server.cleanup()
