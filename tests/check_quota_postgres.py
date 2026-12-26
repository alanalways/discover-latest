"""Run with Python after installing pgserver and psycopg[binary].

Uses only a fresh temporary PostgreSQL cluster, never the application's database.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

import pgserver
import psycopg

MIGRATIONS = Path(__file__).resolve().parents[1] / "backend" / "migrations"


def check_writes(conn, uri):
    for role in ("anon", "authenticated"):
        for signature in ("replace_portfolio(text,jsonb)", "review_upgrade(uuid,text)",
                          "set_subscription(text,text,timestamptz)", "expire_subscription(text)"):
            assert not conn.execute(
                "SELECT has_function_privilege(%s, %s, 'EXECUTE')", (role, signature)
            ).fetchone()[0]

    replace = "SELECT replace_portfolio('u', %s)"
    row = '{"symbol":"A","shares":1,"avg_cost":2}'
    conn.execute(replace, ('[{"symbol":"OLD","shares":3,"avg_cost":4}]',))
    try:
        conn.execute(replace, (f'[{row},{row}]',))
        raise AssertionError("duplicate symbol accepted")
    except psycopg.errors.UniqueViolation:
        pass
    assert conn.execute("SELECT symbol,shares,avg_price FROM portfolios").fetchall() == [("OLD", 3, 4)]
    assert conn.execute(replace, ("[]",)).fetchone()[0]
    assert not conn.execute("SELECT * FROM portfolios").fetchall()

    request = conn.execute(
        "INSERT INTO pending_upgrades(user_id,plan) VALUES ('u','pro') RETURNING id"
    ).fetchone()[0]
    conn.execute("ALTER TABLE pending_upgrades ADD CONSTRAINT fail_review CHECK(status='pending')")
    try:
        conn.execute("SELECT review_upgrade(%s,'approve')", (request,))
        raise AssertionError("expected failed status update")
    except psycopg.errors.CheckViolation:
        pass
    assert not conn.execute("SELECT * FROM user_subscriptions").fetchall()
    conn.execute("ALTER TABLE pending_upgrades DROP CONSTRAINT fail_review")

    def review(action):
        with psycopg.connect(uri) as worker:
            worker.execute("SET ROLE service_role")
            return worker.execute("SELECT review_upgrade(%s,%s)", (request, action)).fetchone()[0]["status"]

    with ThreadPoolExecutor(2) as pool:
        for actions in (["approve", "reject"], ["approve", "approve"]):
            conn.execute("DELETE FROM user_subscriptions")
            conn.execute("UPDATE pending_upgrades SET status='pending'")
            results = list(pool.map(review, actions))
            status = conn.execute("SELECT status FROM pending_upgrades").fetchone()[0]
            assert status in ("approved", "rejected")
            assert sorted(results) == sorted([status, "conflict"])
            assert review("reject") == "conflict"
            assert conn.execute("SELECT tier FROM user_subscriptions").fetchall() == (
                [("pro",)] if status == "approved" else []
            )
    assert not conn.execute("SELECT expire_subscription('u')").fetchone()[0]
    conn.execute("UPDATE user_subscriptions SET expires_at = now() - interval '1 day'")
    assert conn.execute("SELECT expire_subscription('u')").fetchone()[0]
    assert conn.execute("SELECT tier FROM user_subscriptions").fetchone()[0] == "free"
    print("Atomic replacements, rollback, concurrent reviews and RPC permissions verified")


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

        check_writes(conn, uri)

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
