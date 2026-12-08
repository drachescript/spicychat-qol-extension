"""Balanced within-runner comparison; all configurations build and validate locally."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
TEMP = Path(os.environ["RUNNER_TEMP"])
CACHE = TEMP / "qol-combined-npm"
SEED = TEMP / "qol-paired-seed"
ORDERS = {
    "forward": ("baseline", "optimized-cold", "optimized-restored"),
    "reverse": ("optimized-restored", "baseline", "optimized-cold"),
    "rotated": ("optimized-cold", "optimized-restored", "baseline"),
}

def inventory():
    result = {}
    for path in sorted(DIST.glob("spicychat-qol-*.zip")):
        with zipfile.ZipFile(path) as archive:
            assert archive.testzip() is None
            assert len(archive.namelist()) == len(set(archive.namelist()))
            result[path.name] = {name: hashlib.sha256(archive.read(name)).hexdigest()
                                 for name in sorted(archive.namelist())}
    assert len(result) == 4, result.keys()
    return result

def main():
    assert os.environ["CACHE_HIT"] == "true"
    assert (CACHE / "_cacache").is_dir() and not (CACHE / "_npx").exists()
    assert not SEED.exists() and not DIST.exists()
    CACHE.rename(SEED)
    results = {}
    for mode in ORDERS[os.environ["BENCHMARK_ORDER"]]:
        assert not CACHE.exists() and not DIST.exists()
        start = time.perf_counter()
        if mode == "optimized-restored":
            shutil.copytree(SEED / "_cacache", CACHE / "_cacache")
        restore = time.perf_counter() - start
        print(f"BENCHMARK paired-start mode={mode} local_cache_copy_seconds={restore:.3f}", flush=True)
        env = dict(os.environ, BENCHMARK_MODE=mode)
        subprocess.run([sys.executable, "scripts/benchmark-combined-build.py", "compare"],
                       cwd=ROOT, env=env, check=True)
        results[mode] = inventory()
        print(f"BENCHMARK paired-complete mode={mode} seconds={time.perf_counter()-start:.3f}", flush=True)
        shutil.rmtree(CACHE)
        stable_cold = CACHE.with_name("qol-combined-stable-cold")
        if stable_cold.exists():
            shutil.rmtree(stable_cold)
        if mode != ORDERS[os.environ["BENCHMARK_ORDER"]][-1]:
            shutil.rmtree(DIST)
    assert results["baseline"] == results["optimized-cold"] == results["optimized-restored"]
    print("BENCHMARK paired cross-mode payload parity PASS", flush=True)

if __name__ == "__main__":
    main()
