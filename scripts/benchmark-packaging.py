"""Measure packaging variants in disposable local directories."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import os
from pathlib import Path
import runpy
import shutil
import tempfile
import time
import zipfile
import build_extension as builder

shared = runpy.run_path(str(builder.ROOT / "scripts/benchmark-shared-build.py"))
prepare, verify, lint = (shared[k] for k in ("prepare", "verify", "lint"))
dist = builder.ROOT / "dist"
original_zip = builder.make_zip
original_copy = builder.copy_source

def zip_level(level):
    def make_zip(stage, output):
        with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=level) as z:
            for path in sorted(stage.rglob("*")):
                if path.is_file():
                    z.write(path, path.relative_to(stage).as_posix())
    return make_zip

def pruned_copy(stage, tracked_runtime, selected_runtime):
    # Traverse only the builder's existing allowlisted roots, and retain its
    # exact inclusion predicate for every file.
    paths = [builder.ROOT / name for name in builder.PACKAGE_ROOT_FILES]
    for name in builder.PACKAGE_RUNTIME_DIRECTORIES:
        root = builder.ROOT / name
        if root.is_dir():
            paths.extend(root.rglob("*"))
    for path in paths:
        if builder.should_include(path, tracked_runtime, selected_runtime):
            destination = stage / path.relative_to(builder.ROOT)
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, destination)

def build_pair(level, parallel=False, prune=False, kind="stable"):
    manifest = builder.load_manifest()
    modules = builder.load_modules()
    profiles = builder.load_profiles()
    builder.validate_build_metadata(manifest, modules, profiles)
    builder.verify_required_files()
    profile = profiles["full"]
    assert profile["buildable"]
    dist.mkdir()
    builder.make_zip = original_zip if level == 9 else zip_level(level)
    builder.copy_source = pruned_copy if prune else original_copy
    def task(target):
        return builder.build(target, manifest, modules, profile, kind == "dev", dist)
    try:
        start = time.perf_counter()
        if parallel:
            with ThreadPoolExecutor(max_workers=2) as pool:
                paths = list(pool.map(task, ("chrome", "firefox")))
        else:
            paths = [task(target) for target in ("chrome", "firefox")]
        elapsed = time.perf_counter() - start
    finally:
        builder.make_zip = original_zip
        builder.copy_source = original_copy
    size = sum(p.stat().st_size for p in paths)
    result = verify(kind)
    lint(kind)
    return elapsed, size, result

def main():
    prepare()
    assert not dist.exists()
    reference_time, reference_size, reference = build_pair(9)
    print(f"BENCHMARK packaging mode=baseline seconds={reference_time:.4f} bytes={reference_size}", flush=True)
    shutil.rmtree(dist)
    variants = [("level-1",1,False,False),("level-3",3,False,False),("level-6",6,False,False),("parallel",9,True,False),("pruned",9,False,True),("combined",6,True,True)]
    if os.environ["BENCHMARK_ORDER"] == "reverse":
        variants.reverse()
    for name, level, parallel, prune in variants:
        seconds, size, result = build_pair(level, parallel, prune)
        assert result == reference, (name, "payload mismatch")
        print(f"BENCHMARK packaging mode={name} seconds={seconds:.4f} bytes={size} size_change={(size/reference_size-1)*100:.3f}% parity=PASS", flush=True)
        shutil.rmtree(dist)
    # Leave canonical stable outputs for the existing Custom/Core regression step.
    _, _, result = build_pair(9)
    assert result == reference
    print("BENCHMARK packaging all variants PASS", flush=True)

if __name__ == "__main__":
    main()
