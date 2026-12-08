"""Combined no-publication benchmark. Every real package remains local to its runner."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
import build_extension as builder

ROOT = builder.ROOT
DIST = ROOT / "dist"
CACHE = Path(os.environ["RUNNER_TEMP"]) / "qol-combined-npm"
shared = runpy.run_path(str(ROOT / "scripts/benchmark-shared-build.py"))
validation = runpy.run_path(str(ROOT / "scripts/benchmark-validation.py"))
package_variants = runpy.run_path(str(ROOT / "scripts/benchmark-packaging.py"))
prepare, verify = shared["prepare"], shared["verify"]
paths = shared["PACKAGE_PATHS"]

def log(stage, start):
    elapsed = time.perf_counter()-start
    print(f"BENCHMARK combined-stage stage={stage} seconds={elapsed:.3f}", flush=True)
    return elapsed

def timed(stage, action):
    start = time.perf_counter()
    value = action()
    log(stage, start)
    return value

def hash_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def lint(kind, cache, optimized):
    env = dict(os.environ, npm_config_cache=str(cache))
    cmd = ["npx", "--yes"]
    if optimized:
        cmd += ["--prefer-offline"]
    cmd += ["web-ext@10.9.0"]
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(paths(kind)[1]) as archive:
            archive.extractall(tmp)
        report = validation["run_lint"](cmd, tmp, env, True)
    installed = list(cache.glob("_npx/*/node_modules/web-ext/package.json"))
    assert len(installed) == 1
    import json
    assert json.loads(installed[0].read_text())["version"] == "10.9.0"
    return validation["canonical_report"](report)

def fast_build(kind):
    manifest, modules, profiles = builder.load_manifest(), builder.load_modules(), builder.load_profiles()
    builder.validate_build_metadata(manifest, modules, profiles)
    builder.verify_required_files()
    profile = profiles["full"]
    assert profile["buildable"]
    DIST.mkdir(exist_ok=True)
    original_zip, original_copy = builder.make_zip, builder.copy_source
    builder.make_zip = package_variants["zip_level"](6)
    builder.copy_source = package_variants["pruned_copy"]
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(lambda target: builder.build(target,manifest,modules,profile,kind=="dev",DIST),("chrome","firefox")))
    finally:
        builder.make_zip, builder.copy_source = original_zip, original_copy

def checksums():
    with (DIST / "SHA256SUMS.txt").open("w", encoding="utf-8") as output:
        for path in paths("stable"):
            output.write(f"{hash_file(path)}  {path.name}\n")

def seed():
    assert not CACHE.exists()
    os.environ["SYNTAX_WORKERS"]="4"
    prepare()
    shared["build"]("dev")
    verify("dev")
    lint("dev",CACHE,True)
    assert (CACHE/"_cacache").is_dir()
    shutil.rmtree(DIST)

def compare():
    mode = os.environ["BENCHMARK_MODE"]
    optimized = mode != "baseline"
    os.environ["SYNTAX_WORKERS"] = "4" if optimized else "1"
    if mode == "optimized-restored":
        assert os.environ["CACHE_HIT"] == "true"
        assert (CACHE/"_cacache").is_dir() and not (CACHE/"_npx").exists()
    else:
        assert not CACHE.exists()
    assert not DIST.exists()
    start = time.perf_counter()
    timed("prepare-dev",prepare)
    expected = shared["fingerprint"]()
    timed("build-dev",lambda: fast_build("dev") if optimized else shared["build"]("dev"))
    dev_inventory = timed("verify-dev",lambda: verify("dev"))
    hashes = {p:hash_file(p) for p in paths("dev")}
    dev_report = timed("lint-dev",lambda:lint("dev",CACHE,optimized))
    shared["require_fresh"](expected)
    if not optimized:
        timed("prepare-stable",prepare)
        shared["require_fresh"](expected)
        timed("build-stable",lambda:shared["build"]("stable"))
    else:
        assert timed("reuse-stable",lambda:shared["reuse"](expected,hashes))
    stable_inventory = timed("verify-stable",lambda:verify("stable"))
    assert stable_inventory == dev_inventory
    shared["require_fresh"](expected)
    if optimized:
        # The candidate evidence is bound to exact source, bytes and pinned validator.
        assert hash_file(paths("stable")[1]) == hashes[paths("dev")[1]]
        timed("checksums",checksums)
        candidate = time.perf_counter()-start
        print(f"BENCHMARK combined-candidate mode={mode} seconds={candidate:.3f} excludes=independent-lint-audit",flush=True)
    stable_cache = CACHE if optimized else CACHE.with_name("qol-combined-stable-cold")
    stable_report = timed("lint-stable-audit" if optimized else "lint-stable",lambda:lint("stable",stable_cache,optimized))
    assert stable_report == dev_report
    shared["require_fresh"](expected)
    if not optimized:
        timed("checksums",checksums)
    total = time.perf_counter()-start
    print(f"BENCHMARK combined-total mode={mode} seconds={total:.3f} all-lints=PASS",flush=True)
    if optimized:
        # Independently rebuild the optimized package pair with the canonical builder,
        # compare every payload byte, and restore the original verified outputs.
        with tempfile.TemporaryDirectory() as tmp:
            saved = Path(tmp)
            for path in paths("stable"):
                shutil.move(path,saved/path.name)
            shared["build"]("stable")
            reference = verify("stable")
            assert reference == stable_inventory
            for path in paths("stable"):
                path.unlink()
                shutil.move(saved/path.name,path)
        shared["require_fresh"](expected)
        print("BENCHMARK canonical rebuild parity PASS",flush=True)
    # The measured path does not publish; checksums must still match final outputs.
    for line in (DIST/"SHA256SUMS.txt").read_text().splitlines():
        digest,name=line.split("  ",1)
        assert hash_file(DIST/name)==digest
    print("BENCHMARK combined all checks PASS",flush=True)

if __name__ == "__main__":
    {"seed":seed,"compare":compare}[sys.argv[1]]()
