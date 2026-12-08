"""Branch-only build benchmarks. Never publishes packages, releases or tags."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import zipfile

from release_version import validate_source
from build_extension import (ROOT, load_manifest, load_modules, load_profiles,
                             manifest_runtime_files, selected_runtime_files,
                             should_include, chrome_manifest, firefox_manifest,
                             filter_manifest_for_profile, write_build_profile)

def packages(kind):
    prefix = "dev" if kind == "dev" else f"v{validate_source()}"
    return [ROOT / "dist" / f"spicychat-qol-{prefix}-{target}.zip"
            for target in ("chrome", "firefox")]

def lint(kind, cache_state):
    cache = Path(os.environ["RUNNER_TEMP"]) / "qol-benchmark-npm"
    if cache_state == "cold":
        assert not cache.exists(), "Expected unused cache for cold benchmark"
    else:
        assert cache.exists(), "Cold lint did not populate cache"
    env = dict(os.environ, npm_config_cache=str(cache))
    npx = "npx.cmd" if os.name == "nt" else "npx"
    with tempfile.TemporaryDirectory(prefix="qol-lint-") as tmp:
        with zipfile.ZipFile(packages(kind)[1]) as archive:
            archive.extractall(tmp)
        start = time.perf_counter()
        subprocess.run([npx, "--yes", "web-ext", "lint", "--source-dir", tmp],
                       env=env, check=True)
        print(f"BENCHMARK lint kind={kind} cache={cache_state} seconds={time.perf_counter()-start:.3f}", flush=True)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def inventory(path, kind, target):
    source = load_manifest()
    modules = load_modules()
    profile = load_profiles()["full"]
    expected = {p.relative_to(ROOT).as_posix() for p in ROOT.rglob("*")
                if should_include(p, set(manifest_runtime_files(source)), selected_runtime_files(modules, profile))}
    expected.add("content/build-profile.js")
    with zipfile.ZipFile(path) as archive:
        assert archive.testzip() is None, path
        names = archive.namelist()
        assert len(names) == len(set(names)), path
        assert set(names) == expected, (path, expected-set(names), set(names)-expected)
        filtered = filter_manifest_for_profile(source, modules, profile)
        manifest = (chrome_manifest if target == "chrome" else firefox_manifest)(filtered, kind == "dev", profile)
        expected_manifest = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
        assert archive.read("manifest.json") == expected_manifest, (path, "manifest bytes")
        with tempfile.TemporaryDirectory(prefix="qol-profile-reference-") as tmp:
            write_build_profile(Path(tmp), profile)
            assert archive.read("content/build-profile.js") == (Path(tmp) / "content/build-profile.js").read_bytes(), (path, "generated profile")
        result = {}
        for name in sorted(names):
            data = archive.read(name)
            if name not in ("manifest.json", "content/build-profile.js"):
                assert data == (ROOT / name).read_bytes(), (path, name)
            result[name] = digest(data)
        print(f"BENCHMARK package {path.name} bytes={path.stat().st_size} entries={len(names)} sha256={digest(path.read_bytes())} payload_sha256={digest(json.dumps(result,sort_keys=True).encode())}")
        return result

def compare():
    for target, dev, stable in zip(("chrome", "firefox"), packages("dev"), packages("stable")):
        a = inventory(dev, "dev", target)
        b = inventory(stable, "stable", target)
        assert {k:v for k,v in a.items() if k != "manifest.json"} == {k:v for k,v in b.items() if k != "manifest.json"}, target
        # The Full profile can intentionally use the same DEV and stable name.
        # Each archive already passed exact independently generated manifest checks.
        profile = load_profiles()["full"]
        source = filter_manifest_for_profile(load_manifest(), load_modules(), profile)
        generate = chrome_manifest if target == "chrome" else firefox_manifest
        expected_equal = generate(source, True, profile) == generate(source, False, profile)
        assert (a["manifest.json"] == b["manifest.json"]) == expected_equal, (target, "manifest parity")
        print(f"BENCHMARK manifest target={target} equal={expected_equal}")
    print("BENCHMARK payload parity PASS (browser identity and DEV/stable manifest checked separately)")

if __name__ == "__main__":
    command = sys.argv[1]
    if command == "lint":
        lint(*sys.argv[2:])
    elif command == "version":
        with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as f:
            f.write(f"LAB_VERSION={validate_source()}\n")
    elif command == "compare":
        compare()
    else:
        raise SystemExit("Unknown benchmark command")
