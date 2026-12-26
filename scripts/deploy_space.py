"""Validate a release offline by default. Only the production CI job publishes."""
import argparse
import os
import time
from pathlib import Path

from huggingface_hub import CommitOperationAdd, HfApi

ROOT = Path(__file__).resolve().parents[1]
FILES = (
    "README.md", "Dockerfile", ".dockerignore", "requirements.lock", "app.py",
    "frontend/package.json", "frontend/package-lock.json", "frontend/index.html",
    "frontend/tsconfig.json", "frontend/tsconfig.node.json", "frontend/vite.config.ts",
    "frontend/tailwind.config.js", "frontend/postcss.config.js",
)
TREES = {
    "backend": {".py", ".sql"},
    "frontend/src": {".ts", ".tsx", ".css"},
    "frontend/public": {".svg", ".png", ".jpg", ".ico", ".webp", ".mp4"},
}


def release_files(root=ROOT):
    paths = [root / name for name in FILES]
    for folder, extensions in TREES.items():
        for path in (root / folder).rglob("*"):
            if path.is_file() and path.suffix in extensions:
                paths.append(path)
    for path in paths:
        if not path.is_file() or path.resolve() != path:
            raise ValueError(f"Missing or linked release file: {path}")
    return sorted(path.relative_to(root).as_posix() for path in paths)


def publish(api, space, revision, files):
    previous = api.space_info(space)
    if previous.sdk != "docker" or not previous.sha:
        raise RuntimeError("Expected an existing Docker Space")
    ops = [CommitOperationAdd(path_in_repo=name, path_or_fileobj=ROOT / name) for name in files]
    commit = api.create_commit(repo_id=space, repo_type="space", operations=ops,
                               parent_commit=previous.sha, commit_message=f"Deploy {revision}")
    print(f"Space revision {commit.oid}, previous revision {previous.sha}", flush=True)
    for _ in range(80):
        info = api.space_info(space, timeout=15)
        if info.sha != commit.oid:
            raise RuntimeError("Space revision changed during rollout")
        runtime = info.runtime
        if runtime and runtime.raw.get("sha") == commit.oid:
            if runtime.stage == "RUNNING":
                return
            if runtime.stage in {"BUILD_ERROR", "RUNTIME_ERROR", "CONFIG_ERROR"}:
                raise RuntimeError(f"Space failed: {runtime.stage}")
        time.sleep(15)
    raise TimeoutError("Could not confirm running Space revision")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    files = release_files()
    print(f"Validated {len(files)} deployment files")
    if not args.publish:
        return
    if os.getenv("GITHUB_EVENT_NAME") != "workflow_dispatch" or os.getenv("GITHUB_REF") != "refs/heads/main":
        raise RuntimeError("Use the manual main deployment workflow")
    if not os.getenv("HF_TOKEN") or not os.getenv("HF_SPACE_ID"):
        raise RuntimeError("Configure HF_TOKEN and HF_SPACE_ID in the production environment")
    publish(HfApi(token=os.environ["HF_TOKEN"]), os.environ["HF_SPACE_ID"], os.environ["GITHUB_SHA"], files)


if __name__ == "__main__":
    main()
