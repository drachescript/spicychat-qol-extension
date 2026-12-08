"""Compare isolated full build paths; never publish or cache source outputs."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

from build_extension import (ROOT, load_manifest, load_modules, load_profiles,
                             filter_manifest_for_profile, chrome_manifest, firefox_manifest,
                             allowed_package_relative_path)
from release_version import validate_source

DIST = ROOT / "dist"
TOOLS = runpy.run_path(str(ROOT / "scripts/benchmark-build.py"))
INVENTORY = TOOLS["inventory"]
PACKAGE_PATHS = TOOLS["packages"]
SYNTAX = "import json\nimport os\nimport subprocess\nimport time\nfrom concurrent.futures import ThreadPoolExecutor\nfrom pathlib import Path\n\nmanifest = json.loads(Path(\"manifest.json\").read_text(encoding=\"utf-8\"))\nmodules = json.loads(Path(\"build/modules.json\").read_text(encoding=\"utf-8\"))\nfiles = {\"background-entry.js\", \"background.js\", \"options.js\", \"popup.js\", \"shared/sync-service.js\", \"popup/popup-version.js\"}\nfor section in (\"background\", \"options\"):\n    files.update(rel for rel in modules.get(\"runtimeAssets\", {}).get(section, {}).get(\"required\", []) if rel.endswith(\".js\"))\n\nfor content_script in manifest.get(\"content_scripts\", []):\n    files.update(content_script.get(\"js\", []))\n\nfor entry in manifest.get(\"web_accessible_resources\", []):\n    for rel in entry.get(\"resources\", []):\n        if rel.endswith(\".js\") and \"*\" not in rel:\n            files.add(rel)\n\nmissing = [rel for rel in sorted(files) if not Path(rel).is_file()]\nif missing:\n    raise SystemExit(\"Runtime JS files are missing:\\n  \" + \"\\n  \".join(missing))\n\nworkers = int(os.environ[\"SYNTAX_WORKERS\"])\nstart = time.perf_counter()\ndef check(rel):\n    subprocess.run([\"node\", \"--check\", rel], check=True)\nif workers == 1:\n    for rel in sorted(files):\n        check(rel)\nelse:\n    with ThreadPoolExecutor(max_workers=workers) as pool:\n        list(pool.map(check, sorted(files)))\nelapsed = time.perf_counter() - start\nprint(f\"BENCHMARK syntax workers={workers} files={len(files)} seconds={elapsed:.3f}\")\n\nprint(f\"JavaScript syntax OK: {len(files)} runtime files\")"
STRUCTURE = {"dev": "import json\nimport zipfile\nfrom pathlib import Path\n\nexpected = json.loads(Path(\"manifest.json\").read_text(encoding=\"utf-8\"))[\"version\"]\n\npackages = {\n    \"chrome\": Path(\"dist/spicychat-qol-dev-chrome.zip\"),\n    \"firefox\": Path(\"dist/spicychat-qol-dev-firefox.zip\"),\n}\n\nfor target, path in packages.items():\n    if not path.is_file() or path.stat().st_size == 0:\n        raise SystemExit(f\"Missing/empty {target} package: {path}\")\n\n    with zipfile.ZipFile(path) as zf:\n        names = zf.namelist()\n        if len(names) != len(set(names)):\n            raise SystemExit(f\"{path}: duplicate ZIP entries detected\")\n        if \"manifest.json\" not in names:\n            raise SystemExit(f\"{path}: manifest.json is missing\")\n\n        manifest = json.loads(zf.read(\"manifest.json\"))\n        if manifest.get(\"version\") != expected:\n            raise SystemExit(\n                f\"{path}: manifest version {manifest.get('version')} != {expected}\"\n            )\n\n        required = {\"background.js\", \"options.html\", \"options.js\", \"popup.html\", \"popup.js\"}\n        missing = sorted(required - set(names))\n        if missing:\n            raise SystemExit(f\"{path}: missing required files: {', '.join(missing)}\")\n\n        for content_script in manifest.get(\"content_scripts\", []):\n            for rel in content_script.get(\"js\", []) + content_script.get(\"css\", []):\n                if rel not in names:\n                    raise SystemExit(f\"{path}: manifest references missing file {rel}\")\n\n        if target == \"chrome\":\n            if manifest.get(\"background\", {}).get(\"service_worker\") != \"background-entry.js\":\n                raise SystemExit(f\"{path}: Chrome service worker is not background-entry.js\")\n            if manifest.get(\"browser_specific_settings\"):\n                raise SystemExit(f\"{path}: Chrome package unexpectedly contains browser_specific_settings\")\n        else:\n            if \"background.js\" not in manifest.get(\"background\", {}).get(\"scripts\", []):\n                raise SystemExit(f\"{path}: Firefox background scripts do not include background.js\")\n            gecko = manifest.get(\"browser_specific_settings\", {}).get(\"gecko\", {})\n            if not gecko.get(\"id\"):\n                raise SystemExit(f\"{path}: Firefox gecko extension id is missing\")\n\n    print(f\"{target.capitalize()} package structure OK: {path}\")", "stable": "import json\nimport os\nimport zipfile\nfrom pathlib import Path\n\nfrom scripts.release_version import validate_source\nversion = validate_source()\npackages = {\n    \"chrome\": Path(f\"dist/spicychat-qol-v{version}-chrome.zip\"),\n    \"firefox\": Path(f\"dist/spicychat-qol-v{version}-firefox.zip\"),\n}\n\nfor target, path in packages.items():\n    if not path.is_file() or path.stat().st_size == 0:\n        raise SystemExit(f\"Missing/empty {target} package: {path}\")\n\n    with zipfile.ZipFile(path) as zf:\n        names = zf.namelist()\n        if len(names) != len(set(names)):\n            raise SystemExit(f\"{path}: duplicate ZIP entries detected\")\n        if \"manifest.json\" not in names:\n            raise SystemExit(f\"{path}: manifest.json is missing\")\n\n        manifest = json.loads(zf.read(\"manifest.json\"))\n        if manifest.get(\"version\") != version or \"version_name\" in manifest:\n            raise SystemExit(\n                f\"{path}: manifest version {manifest.get('version')} != {version}\"\n            )\n\n        required = {\"background.js\", \"options.html\", \"options.js\", \"popup.html\", \"popup.js\"}\n        missing = sorted(required - set(names))\n        if missing:\n            raise SystemExit(f\"{path}: missing required files: {', '.join(missing)}\")\n\n        for content_script in manifest.get(\"content_scripts\", []):\n            for rel in content_script.get(\"js\", []) + content_script.get(\"css\", []):\n                if rel not in names:\n                    raise SystemExit(f\"{path}: manifest references missing file {rel}\")\n\n        if target == \"chrome\":\n            if manifest.get(\"background\", {}).get(\"service_worker\") != \"background-entry.js\":\n                raise SystemExit(f\"{path}: Chrome service worker is not background-entry.js\")\n            if manifest.get(\"browser_specific_settings\"):\n                raise SystemExit(f\"{path}: Chrome package unexpectedly contains browser_specific_settings\")\n        else:\n            if \"background.js\" not in manifest.get(\"background\", {}).get(\"scripts\", []):\n                raise SystemExit(f\"{path}: Firefox background scripts do not include background.js\")\n            gecko = manifest.get(\"browser_specific_settings\", {}).get(\"gecko\", {})\n            if not gecko.get(\"id\"):\n                raise SystemExit(f\"{path}: Firefox gecko extension id is missing\")\n\n    print(f\"{target.capitalize()} package structure OK: {path}\")"}
CACHE = Path(os.environ["RUNNER_TEMP"]) / "qol-shared-lint-npm"
MODES = ("independent", "shared-preparation", "shared-packages")

def command(*args, env=None):
    subprocess.run(args, cwd=ROOT, env=env, check=True)

def py(*args):
    command(sys.executable, *args)

def stage(mode, name, action):
    start = time.perf_counter()
    result = action()
    print(f"BENCHMARK shared-stage mode={mode} stage={name} seconds={time.perf_counter()-start:.3f}", flush=True)
    return result

def prepare():
    for args in (
        ("scripts/test_normalize_manifest.py",),
        ("scripts/normalize_manifest.py",),
        ("scripts/normalize_manifest.py", "--check"),
        ("scripts/release_version.py",),
        ("scripts/test_build_package_selection.py",),
        ("scripts/test_release_version.py",),
        ("build/test_background_imports.py",),
        ("build/test_sync_feature_asset_ownership.py",),
        ("build/sync-feature-asset-ownership.py",),
        ("scripts/build_extension.py", "--profile", "full", "--verify-only"),
        ("build/verify_runtime.py",),
    ):
        py(*args)
    py("-c", SYNTAX)

def fingerprint():
    # All tracked source/build/version inputs, plus untracked allowlisted
    # runtime files that the existing packager would otherwise be able to ship.
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    paths = {os.fsdecode(p) for p in tracked.split(b"\0") if p}
    for path in ROOT.iterdir():
        if path.is_file() and allowed_package_relative_path(path.relative_to(ROOT)):
            paths.add(path.relative_to(ROOT).as_posix())
        elif path.is_dir() and not path.is_symlink() and path.name in ("background", "content", "custom", "icons", "popup", "settings", "shared"):
            for member in path.rglob("*"):
                if member.is_file() and allowed_package_relative_path(member.relative_to(ROOT)):
                    paths.add(member.relative_to(ROOT).as_posix())
    hashes = {}
    for rel in sorted(paths):
        path = ROOT / rel
        if path.is_symlink():
            hashes[rel] = ["symlink", os.readlink(path), hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None]
        elif path.is_file():
            hashes[rel] = ["file", hashlib.sha256(path.read_bytes()).hexdigest()]
        else:
            hashes[rel] = ["missing"]
    return hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()

def require_fresh(expected):
    if fingerprint() != expected:
        raise RuntimeError("Source changed after validation; refuse reuse")

def manifests_equal():
    profile = load_profiles()["full"]
    source = filter_manifest_for_profile(load_manifest(), load_modules(), profile)
    return all(make(source, True, profile) == make(source, False, profile)
               for make in (chrome_manifest, firefox_manifest))

def build(kind):
    py("scripts/build_extension.py", "--profile", "full", *(("--dev",) if kind == "dev" else ()))

def verify(kind):
    paths = PACKAGE_PATHS(kind)
    py("scripts/verify_release_packages.py", *(str(p) for p in paths))
    py("-c", STRUCTURE[kind])
    return {target: INVENTORY(path, kind, target)
            for target, path in zip(("chrome", "firefox"), paths)}

def lint(kind):
    path = PACKAGE_PATHS(kind)[1]
    with tempfile.TemporaryDirectory() as temp:
        with zipfile.ZipFile(path) as archive:
            archive.extractall(temp)
        env = dict(os.environ, npm_config_cache=str(CACHE))
        command("npx", "--yes", "--prefer-offline", "web-ext@10.9.0",
                "lint", "--source-dir", temp, env=env)

def reuse(expected, dev_hashes):
    require_fresh(expected)
    if not manifests_equal():
        print("BENCHMARK reuse fallback=manifest-difference", flush=True)
        build("stable")
        return False
    for source, dest in zip(PACKAGE_PATHS("dev"), PACKAGE_PATHS("stable")):
        assert hashlib.sha256(source.read_bytes()).hexdigest() == dev_hashes[source], source
        assert not dest.exists(), dest
        shutil.copyfile(source, dest)
        assert hashlib.sha256(dest.read_bytes()).hexdigest() == dev_hashes[source], dest
    require_fresh(expected)
    return True

def negative_cases():
    expected = fingerprint()
    for rel in ("content.css", "manifest.json", "CHANGELOG.md", "build/profiles/full.json"):
        path = ROOT / rel
        original = path.read_bytes()
        try:
            path.write_bytes(original + b"\n")
            try:
                require_fresh(expected)
            except RuntimeError:
                print(f"BENCHMARK freshness-negative path={rel} PASS", flush=True)
            else:
                raise AssertionError(f"Freshness guard missed {rel}")
        finally:
            path.write_bytes(original)
        require_fresh(expected)
    # New runtime files must also invalidate an existing validated input set.
    path = ROOT / "content/benchmark-freshness-fixture.js"
    assert not path.exists()
    try:
        path.write_text("// isolated benchmark fixture\n", encoding="utf-8")
        try:
            require_fresh(expected)
        except RuntimeError:
            print("BENCHMARK freshness-negative new-runtime-file PASS", flush=True)
        else:
            raise AssertionError("New runtime file did not invalidate")
    finally:
        path.unlink()
    require_fresh(expected)
    path = ROOT / "build/profiles/full.json"
    original = path.read_bytes()
    try:
        profile = json.loads(original)
        profile["devExtensionName"] = profile["extensionName"] + " benchmark fixture"
        path.write_text(json.dumps(profile), encoding="utf-8")
        assert not manifests_equal(), "Different names must block package reuse"
        print("BENCHMARK manifest-divergence guard PASS", flush=True)
    finally:
        path.write_bytes(original)
    require_fresh(expected)

def experiment(mode):
    assert not DIST.exists()
    start = time.perf_counter()
    stage(mode, "prepare-dev", prepare)
    source = fingerprint()
    stage(mode, "build-dev", lambda: build("dev"))
    dev = stage(mode, "verify-dev", lambda: verify("dev"))
    hashes = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in PACKAGE_PATHS("dev")}
    stage(mode, "lint-dev", lambda: lint("dev"))
    require_fresh(source)
    if mode == "independent":
        stage(mode, "prepare-stable", prepare)
        require_fresh(source)
    if mode == "shared-packages":
        reused = stage(mode, "build-stable-reuse", lambda: reuse(source, hashes))
        assert reused, "Current Full profile expected to permit reuse"
    else:
        stage(mode, "build-stable", lambda: build("stable"))
    stable = stage(mode, "verify-stable", lambda: verify("stable"))
    stage(mode, "lint-stable", lambda: lint("stable"))
    require_fresh(source)
    assert dev == stable, "Current Full payloads should match"
    print(f"BENCHMARK shared-total mode={mode} seconds={time.perf_counter()-start:.3f}", flush=True)
    return {"dev": dev, "stable": stable}

def main():
    assert Path.cwd() == ROOT
    assert not DIST.exists(), "Require a clean checkout without dist"
    # Untimed warm-up keeps dependency download differences out of the comparison.
    prepare()
    build("dev")
    lint("dev")
    shutil.rmtree(DIST)
    negative_cases()
    modes = list(MODES)
    if os.environ["BENCHMARK_ORDER"] == "reverse":
        modes.reverse()
    results = {}
    for index, mode in enumerate(modes):
        results[mode] = experiment(mode)
        if index != len(modes) - 1:
            shutil.rmtree(DIST)
    assert results[MODES[0]] == results[MODES[1]] == results[MODES[2]], "Independent and shared packages differ"
    print("BENCHMARK independent/shared package parity PASS", flush=True)

if __name__ == "__main__":
    main()
