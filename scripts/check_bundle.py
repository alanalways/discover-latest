"""Cap the combined compressed size of initial scripts and preloaded modules."""
from gzip import compress
from html.parser import HTMLParser
from pathlib import Path


class EntryAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        src = attr.get("src") if tag == "script" else None
        if tag == "link" and attr.get("rel") == "modulepreload":
            src = attr.get("href")
        if src and src.startswith("/assets/"):
            self.paths.add(src.lstrip("/"))


def check(dist, limit=80_000):
    parser = EntryAssets()
    parser.feed((dist / "index.html").read_text())
    if not parser.paths:
        raise ValueError("Missing entry assets")
    size = sum(len(compress((dist / path).read_bytes(), compresslevel=6)) for path in parser.paths)
    print(f"Initial JS: {size:,} gzip bytes, limit {limit:,}")
    if size > limit:
        raise ValueError("Initial JS exceeded its performance budget")


if __name__ == "__main__":
    check(Path("frontend/dist"))
