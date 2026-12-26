from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from scripts import deploy_space
from scripts.check_bundle import check


def test_manifest_and_dry_run(monkeypatch):
    files = deploy_space.release_files()
    assert {"Dockerfile", "requirements.lock", "frontend/package-lock.json", "backend/main.py"} <= set(files)
    assert not any(path.startswith(("tests/", "_legacy/", "frontend/dist/", ".github/"))
                   or ".env" in path for path in files)
    monkeypatch.setattr("sys.argv", ["deploy_space.py"])
    api = Mock()
    monkeypatch.setattr(deploy_space, "HfApi", api)
    deploy_space.main()
    api.assert_not_called()


def test_publish_requires_manual_main(monkeypatch):
    monkeypatch.setattr("sys.argv", ["deploy_space.py", "--publish"])
    monkeypatch.setenv("GITHUB_EVENT_NAME", "pull_request")
    with pytest.raises(RuntimeError, match="manual"):
        deploy_space.main()


@pytest.mark.parametrize("stage", ["RUNNING", "BUILD_ERROR"])
def test_deploy_waits_for_new_commit(monkeypatch, stage):
    api = Mock()
    before = SimpleNamespace(sha="old", sdk="docker")
    starting = SimpleNamespace(sha="new", runtime=SimpleNamespace(stage="RUNNING", raw={"sha": "old"}))
    final = SimpleNamespace(sha="new", runtime=SimpleNamespace(stage=stage, raw={"sha": "new"}))
    api.space_info.side_effect = [before, starting, final]
    api.create_commit.return_value.oid = "new"
    monkeypatch.setattr(deploy_space.time, "sleep", Mock())
    if stage == "RUNNING":
        deploy_space.publish(api, "owner/space", "source", ["Dockerfile"])
    else:
        with pytest.raises(RuntimeError, match="BUILD_ERROR"):
            deploy_space.publish(api, "owner/space", "source", ["Dockerfile"])
    assert api.create_commit.call_args.kwargs["parent_commit"] == "old"
    assert api.space_info.call_count == 3


def test_budget_counts_modulepreload(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text(
        '<script src="/assets/a.js"></script><link rel="modulepreload" href="/assets/b.js">')
    for name in ("a", "b"):
        (tmp_path / f"assets/{name}.js").write_text("hello")
    with pytest.raises(ValueError, match="budget"):
        check(tmp_path, 40)
