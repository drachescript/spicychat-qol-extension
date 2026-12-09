#!/usr/bin/env python3
"""Shared production build and exact-package validation; never publishes anything."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

import build_extension as builder
from release_version import validate_source, changelog_section

ROOT = builder.ROOT
DIST = ROOT / "dist"
LOCK_DIR = ROOT / "build/validation"
EVIDENCE = DIST / "build-evidence.json"
TARGETS = ("chrome", "firefox")
WEB_EXT = "10.9.0"
FORMAT = "qol-ci-build-evidence-v1"

def require(condition, message):
    if not condition:
        raise RuntimeError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def file_hash(path):
    return sha(path.read_bytes())

def json_bytes(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, indent=2) + "\n").encode("utf-8")

def command(*args, **kwargs):
    return subprocess.run(args, cwd=kwargs.pop("cwd", ROOT), check=True, **kwargs)

def py(*args):
    return command(sys.executable, *args)

def timed(label, action):
    start = time.perf_counter()
    result = action()
    print(f"CI_TIMING stage={label} seconds={time.perf_counter()-start:.3f}", flush=True)
    return result

def source_identity():
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    if os.environ.get("GITHUB_SHA"):
        expected = subprocess.check_output(["git", "rev-parse", os.environ["GITHUB_SHA"] + "^{commit}"], cwd=ROOT, text=True).strip()
        require(head == expected, "Checkout does not match the requested GitHub SHA")
    return {"commit": head, "run_id": os.environ.get("GITHUB_RUN_ID", ""),
            "run_attempt": os.environ.get("GITHUB_RUN_ATTEMPT", "")}

def fingerprint():
    # Every tracked input plus every allowlisted source candidate. No build
    # output or restored dependency installation is trusted as source.
    raw = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    names = {os.fsdecode(item) for item in raw.split(b"\0") if item}
    names.update(builder.PACKAGE_ROOT_FILES)
    names.update(p.relative_to(ROOT).as_posix() for p in builder.package_candidates()
                 if builder.allowed_package_relative_path(p.relative_to(ROOT)))
    names.update(builder.PACKAGE_RUNTIME_DIRECTORIES)
    files = {}
    for name in sorted(names):
        path = ROOT / name
        if path.is_symlink():
            files[name] = ["symlink", os.readlink(path), file_hash(path) if path.is_file() else None]
        elif path.is_file():
            files[name] = ["file", file_hash(path)]
        elif path.exists():
            files[name] = ["directory"]
        else:
            files[name] = ["missing"]
    return sha(json_bytes(files))

def fresh(expected):
    require(fingerprint() == expected, "Build source changed after validation")

def metadata():
    py("scripts/normalize_manifest.py")
    py("scripts/normalize_manifest.py", "--check")
    validate_source()
    py("build/sync-feature-asset-ownership.py")
    py("scripts/build_extension.py", "--profile", "full", "--verify-only")
    py("build/verify_runtime.py")

def syntax():
    manifest = builder.load_manifest()
    modules = builder.load_modules()
    files = {"background-entry.js", "background.js", "options.js", "popup.js",
             "shared/sync-service.js", "popup/popup-version.js"}
    for section in ("background", "options"):
        files.update(rel for rel in modules.get("runtimeAssets", {}).get(section, {}).get("required", [])
                     if rel.endswith(".js"))
    for entry in manifest.get("content_scripts", []):
        files.update(entry.get("js", []))
    for entry in manifest.get("web_accessible_resources", []):
        files.update(rel for rel in entry.get("resources", []) if rel.endswith(".js") and "*" not in rel)
    missing = [rel for rel in sorted(files) if not (ROOT / rel).is_file()]
    require(not missing, "Runtime JS files missing: " + ", ".join(missing))
    def check(rel):
        command("node", "--check", rel)
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(check, sorted(files)))
    print(f"JavaScript syntax OK: {len(files)} runtime files (4 workers)", flush=True)

def prepare():
    for path in ("scripts/test_normalize_manifest.py", "scripts/test_release_version.py",
                 "scripts/test_build_package_selection.py", "scripts/test_github_read.py", "build/test_background_imports.py",
                 "build/test_sync_feature_asset_ownership.py", "scripts/test_ci_pipeline.py"):
        py(path)
    metadata()
    timed("syntax", syntax)

def package_paths(kind):
    version = validate_source()
    prefix = "dev" if kind == "dev" else f"v{version}"
    return {target: DIST / f"spicychat-qol-{prefix}-{target}.zip" for target in TARGETS}

def manifest_for(kind, target):
    profile = builder.load_profiles()["full"]
    filtered = builder.filter_manifest_for_profile(builder.load_manifest(), builder.load_modules(), profile)
    make = builder.chrome_manifest if target == "chrome" else builder.firefox_manifest
    return make(filtered, kind == "dev", profile)

def manifests_equal():
    return all(manifest_for("dev", target) == manifest_for("stable", target) for target in TARGETS)

def build_packages(kind):
    py("scripts/build_extension.py", "--profile", "full", "--workers", "2",
       *(("--dev",) if kind == "dev" else ()))

def inventory(kind, target, path):
    source, modules, profile = builder.load_manifest(), builder.load_modules(), builder.load_profiles()["full"]
    tracked = set(builder.manifest_runtime_files(source))
    selected = builder.selected_runtime_files(modules, profile)
    # Use the original full-tree selection for independent exact inventory
    # verification, rather than relying on the optimized traversal.
    expected = {p.relative_to(ROOT).as_posix() for p in ROOT.rglob("*")
                if builder.should_include(p, tracked, selected)}
    expected.add("content/build-profile.js")
    require(path.is_file() and path.stat().st_size > 0, f"Missing or empty package {path}")
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        require(len(names) == len(set(names)), f"Duplicate ZIP entries: {path}")
        require(set(names) == expected, f"Package inventory differs: {path}; missing={expected-set(names)} extra={set(names)-expected}")
        require(archive.testzip() is None, f"Corrupt ZIP: {path}")
        expected_manifest = (json.dumps(manifest_for(kind, target), indent=2, ensure_ascii=False) + "\n").encode("utf-8")
        require(archive.read("manifest.json") == expected_manifest, f"Wrong manifest: {path}")
        with tempfile.TemporaryDirectory(prefix="qol-profile-verify-") as tmp:
            builder.write_build_profile(Path(tmp), profile)
            generated = (Path(tmp) / "content/build-profile.js").read_bytes()
        require(archive.read("content/build-profile.js") == generated, f"Wrong generated profile: {path}")
        for name in names:
            if name not in ("manifest.json", "content/build-profile.js"):
                require(archive.read(name) == (ROOT / name).read_bytes(), f"Package/source mismatch: {path}: {name}")
    result = {"name": path.name, "sha256": file_hash(path), "bytes": path.stat().st_size, "entries": len(names)}
    print(f"Validated {kind}/{target}: {result}", flush=True)
    return result

def verify_packages(kind):
    paths = package_paths(kind)
    py("scripts/verify_release_packages.py", *(str(paths[t]) for t in TARGETS))
    # Exact generated manifests, full member equality and original runtime
    # closure subsume the inline development/stable structure checks.
    return {target: inventory(kind, target, path) for target, path in paths.items()}

def lock_identity():
    package = json.loads((LOCK_DIR / "package.json").read_text(encoding="utf-8"))
    lock = json.loads((LOCK_DIR / "package-lock.json").read_text(encoding="utf-8"))
    require(lock.get("lockfileVersion") == 3, "Unsupported dependency lock format")
    require(package.get("private") is True and package.get("devDependencies") == {"web-ext": WEB_EXT}, "Validator manifest mismatch")
    require(lock["packages"][""]["devDependencies"] == package["devDependencies"], "Lock does not match validator manifest")
    require(lock["packages"]["node_modules/web-ext"]["version"] == WEB_EXT, "Locked validator version mismatch")
    for name, item in lock["packages"].items():
        if name:
            require(not item.get("link") and item.get("resolved", "").startswith("https://registry.npmjs.org/")
                    and item.get("integrity", "").startswith(("sha512-", "sha1-")), f"Unsafe or unpinned dependency: {name}")
    return {"lock_sha256": file_hash(LOCK_DIR / "package-lock.json"),
            "manifest_sha256": file_hash(LOCK_DIR / "package.json"), "web_ext": WEB_EXT}

def report_ok(report):
    require(isinstance(report, dict) and isinstance(report.get("summary"), dict), "Invalid lint report")
    counts = report["summary"]
    for key in ("errors", "warnings", "notices"):
        require(isinstance(report.get(key), list) and type(counts.get(key)) is int and counts[key] == len(report[key]), "Invalid lint diagnostic count")
    require(counts["errors"] == 0 and report.get("count") == sum(counts[key] for key in ("errors", "warnings", "notices")),
            "Firefox lint failed or returned inconsistent diagnostics")

class Validator:
    def __init__(self, directory):
        self.directory = directory
        self.identity = lock_identity()
        self.identity["node"] = subprocess.check_output(["node", "--version"], text=True).strip()
        self.identity["npm"] = subprocess.check_output(["npm", "--version"], text=True).strip()
        require(self.identity["node"].startswith("v22."), "CI requires Node 22")
        for name in ("package.json", "package-lock.json"):
            shutil.copyfile(LOCK_DIR / name, directory / name)
        cache = Path(os.environ.get("RUNNER_TEMP", tempfile.gettempdir())) / "qol-validation-npm"
        self.env = dict(os.environ, npm_config_cache=str(cache), npm_config_registry="https://registry.npmjs.org/",
                        npm_config_audit="false", npm_config_fund="false", npm_config_ignore_scripts="true")
        timed("locked-install", lambda: command("npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund",
                                               "--prefer-offline", cwd=directory, env=self.env))
        require(file_hash(directory / "package-lock.json") == self.identity["lock_sha256"], "Install modified dependency lock")
        module = directory / "node_modules/web-ext"
        package = json.loads((module / "package.json").read_text(encoding="utf-8"))
        require(package["version"] == WEB_EXT, "Installed validator version mismatch")
        self.binary = module / package["bin"]["web-ext"]
        require(self.binary.is_file(), "Validator binary missing")

    def lint(self, kind, source):
        fresh(source)
        path = package_paths(kind)["firefox"]
        before = file_hash(path)
        with tempfile.TemporaryDirectory(prefix="qol-firefox-lint-") as tmp:
            with zipfile.ZipFile(path) as archive:
                archive.extractall(tmp)
            # Regular file preserves complete JSON even when Node exits on error.
            with tempfile.TemporaryFile(mode="w+b") as output:
                result = subprocess.run(["node", str(self.binary), "lint", "--source-dir", tmp, "--output", "json"],
                                        cwd=ROOT, env=self.env, stdout=output, stderr=subprocess.PIPE)
                output.seek(0)
                report = json.load(output)
            require(result.returncode == 0, f"Firefox lint failed: {report.get('summary')}; {result.stderr[-2000:]!r}")
        report_ok(report)
        fresh(source)
        require(file_hash(path) == before, "Firefox archive changed during lint")
        print(f"Firefox lint {kind}: {report['summary']}", flush=True)
        return {"source": source, "sha256": before, "tool": dict(self.identity), "report": report}

def evidence_ok(kind, records, evidence, source):
    item = evidence["lint"][kind]
    require(item["source"] == source and item["sha256"] == records["firefox"]["sha256"], "Lint evidence does not match Firefox package/source")
    identity = lock_identity()
    require(all(item["tool"].get(k) == v for k, v in identity.items()), "Lint evidence uses a different dependency lock")
    require(item["tool"].get("node", "").startswith("v22.") and bool(item["tool"].get("npm")), "Incorrect validator toolchain")
    report_ok(item["report"])
    if item.get("reused_from"):
        require(kind == "stable" and item["reused_from"] == "dev", "Invalid lint reuse origin")
        dev = evidence["lint"]["dev"]
        require(all(item[k] == dev[k] for k in ("source", "sha256", "tool", "report")), "Reused lint evidence differs")
        require(evidence["packages"]["dev"]["firefox"]["sha256"] == item["sha256"], "DEV/stable lint archive differs")

def release_files(records):
    checksum = "".join(f"{records[t]['sha256']}  {records[t]['name']}\n" for t in TARGETS).encode("utf-8")
    notes = (changelog_section((ROOT / "CHANGELOG.md").read_text(encoding="utf-8"), validate_source()) + "\n").encode("utf-8")
    return {"SHA256SUMS.txt": checksum, "RELEASE-NOTES.md": notes}

def verify(kind, *, refresh_metadata=False):
    if refresh_metadata:
        metadata()
    evidence = json.loads(EVIDENCE.read_text(encoding="utf-8"))
    require(evidence.get("format") == FORMAT and evidence["producer"] == source_identity(), "Wrong build evidence producer or workflow attempt")
    require(evidence["version"] == validate_source(), "Wrong build evidence version")
    source = evidence["source"]
    fresh(source)
    records = verify_packages(kind)
    require(records == evidence["packages"][kind], "Package differs from validated build evidence")
    evidence_ok(kind, records, evidence, source)
    if kind == "stable":
        for name, data in release_files(records).items():
            require((DIST / name).read_bytes() == data, f"Incorrect release file: {name}")
    fresh(source)
    return evidence

def build(kind, independent_lint=False):
    require(not DIST.exists(), "CI requires a clean dist directory")
    start = time.perf_counter()
    timed("prepare", prepare)
    source = fingerprint()
    producer = source_identity()
    evidence = {"format": FORMAT, "producer": producer, "version": validate_source(),
                "source": source, "packages": {}, "lint": {}}
    first = "stable" if kind == "stable" else "dev"
    timed(f"build-{first}", lambda: build_packages(first))
    evidence["packages"][first] = timed(f"verify-{first}", lambda: verify_packages(first))
    with tempfile.TemporaryDirectory(prefix="qol-locked-validator-") as tmp:
        validator = Validator(Path(tmp))
        evidence["lint"][first] = timed(f"lint-{first}", lambda: validator.lint(first, source))
        if kind == "both":
            fresh(source)
            if manifests_equal():
                for target in TARGETS:
                    original, destination = package_paths("dev")[target], package_paths("stable")[target]
                    require(file_hash(original) == evidence["packages"]["dev"][target]["sha256"], "DEV archive changed before reuse")
                    require(not destination.exists(), "Unexpected stable output")
                    shutil.copyfile(original, destination)
                print("Stable packages: reused exact DEV bytes", flush=True)
            else:
                timed("build-stable-fallback", lambda: build_packages("stable"))
                print("Stable packages: fresh build (manifest divergence)", flush=True)
            evidence["packages"]["stable"] = timed("verify-stable", lambda: verify_packages("stable"))
            if not independent_lint and evidence["packages"]["stable"]["firefox"]["sha256"] == evidence["lint"]["dev"]["sha256"]:
                evidence["lint"]["stable"] = dict(evidence["lint"]["dev"], reused_from="dev")
                print("Stable lint: reused exact Firefox validation", flush=True)
            else:
                evidence["lint"]["stable"] = timed("lint-stable", lambda: validator.lint("stable", source))
                print("Stable lint: independently executed", flush=True)
        fresh(source)
        for current, records in evidence["packages"].items():
            evidence_ok(current, records, evidence, source)
            for target, path in package_paths(current).items():
                require(file_hash(path) == records[target]["sha256"], "Package changed after validation")
    if "stable" in evidence["packages"]:
        for name, data in release_files(evidence["packages"]["stable"]).items():
            (DIST / name).write_bytes(data)
    EVIDENCE.write_bytes(json_bytes(evidence))
    print(f"CI_TIMING stage=build-processing seconds={time.perf_counter()-start:.3f}", flush=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("build")
    p.add_argument("--kind", choices=("dev", "stable", "both"), required=True)
    p.add_argument("--independent-lint", action="store_true")
    p = sub.add_parser("verify")
    p.add_argument("--kind", choices=("dev", "stable"), required=True)
    p.add_argument("--refresh-metadata", action="store_true")
    args = parser.parse_args()
    if args.command == "build":
        build(args.kind, args.independent_lint)
    else:
        timed(f"final-verify-{args.kind}", lambda: verify(args.kind, refresh_metadata=args.refresh_metadata))

if __name__ == "__main__":
    main()
