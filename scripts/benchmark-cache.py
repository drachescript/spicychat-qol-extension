"""Measure cold and restored npm download cache without reusing packages or validators."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import zipfile

from release_version import validate_source
from build_extension import ROOT

WEB_EXT = "10.9.0"

def main(kind, state):
    cache = Path(os.environ["RUNNER_TEMP"]) / "qol-lab-lint-cache"
    downloads = cache / "_cacache"
    installed = cache / "_npx"
    if state == "cold":
        assert not cache.exists(), "Cold cache already exists"
    elif state == "restored":
        assert os.environ["CACHE_HIT"] == "true", "Not an exact cache hit"
        assert downloads.is_dir() and not installed.exists(), "Only download cache may be restored"
    elif state == "warm":
        assert downloads.is_dir() and installed.is_dir(), "Expected local npm cache"
    else:
        raise ValueError(state)
    env = dict(os.environ, npm_config_cache=str(cache))
    prefix = "dev" if kind == "dev" else f"v{validate_source()}"
    package = ROOT / "dist" / f"spicychat-qol-{prefix}-firefox.zip"
    with tempfile.TemporaryDirectory(prefix="qol-cache-lint-") as temp:
        with zipfile.ZipFile(package) as archive:
            archive.extractall(temp)
        start = time.perf_counter()
        with tempfile.TemporaryFile(mode="w+b") as output:
            subprocess.run(["npx", "--yes", "--prefer-offline", f"web-ext@{WEB_EXT}",
                            "lint", "--source-dir", temp, "--output", "json"],
                           env=env, stdout=output, check=True)
            output.seek(0)
            report = json.load(output)
        elapsed = time.perf_counter() - start
    assert report["summary"]["errors"] == 0, report
    for key in ("errors", "warnings", "notices"):
        assert len(report[key]) == report["summary"][key], report
    packages = sorted(installed.glob("*/node_modules/web-ext/package.json"))
    assert len(packages) == 1, packages
    assert json.loads(packages[0].read_text())["version"] == WEB_EXT
    size = sum(p.stat().st_size for p in downloads.rglob("*") if p.is_file())
    print(f"BENCHMARK cache state={state} kind={kind} web-ext={WEB_EXT} seconds={elapsed:.3f} cache_bytes={size} summary={json.dumps(report['summary'],sort_keys=True)}", flush=True)

if __name__ == "__main__":
    main(*sys.argv[1:])
