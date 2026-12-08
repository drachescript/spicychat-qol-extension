"""Test exact integrated compression settings and real fail-closed source paths."""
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

ROOT=builder.ROOT
DIST=ROOT/"dist"
candidate=runpy.run_path(str(ROOT/"scripts/benchmark-integrated-candidate.py"))
shared=candidate["shared"]

def deterministic():
    repro=runpy.run_path(str(ROOT/"scripts/benchmark-reproducibility.py"))
    # Reuse the successful cross-platform audit, replacing just the compressor
    # with the exact integrated level-six deterministic implementation.
    repro["main"].__globals__["deterministic_zip"]=candidate["deterministic_zip"]
    repro["main"]()

def expect_failure(action,label,exceptions):
    try:
        action()
    except exceptions as exc:
        print(f"BENCHMARK integrated-failure {label} rejected={type(exc).__name__} PASS",flush=True)
    else:
        raise AssertionError(f"Unexpected success: {label}")
    assert not (DIST/"SHA256SUMS.txt").exists(),label
    assert not (DIST/"RELEASE-NOTES.md").exists(),label

def negative():
    assert not DIST.exists()
    shared["prepare"]()
    # Test the actual four-worker source syntax check against an existing
    # required runtime script, not a detached fixture.
    path=ROOT/"background-entry.js"
    original=path.read_bytes()
    try:
        path.write_bytes(original+b"\nconst = ;\n")
        expect_failure(lambda:shared["py"]("-c",shared["SYNTAX"]),"invalid-required-js",(subprocess.CalledProcessError,))
        path.unlink()
        expect_failure(lambda:shared["py"]("-c",shared["SYNTAX"]),"missing-required-js",(subprocess.CalledProcessError,))
    finally:
        path.write_bytes(original)
    assert not DIST.exists()
    candidate["build"]("dev")
    shared["verify"]("dev")
    dev=shared["PACKAGE_PATHS"]("dev")[1]
    original=dev.read_bytes()
    try:
        with zipfile.ZipFile(dev,"a") as archive:
            archive.writestr("scripts/forbidden-fixture.py","not a package member")
        expect_failure(lambda:shared["verify"]("dev"),"forbidden-package-member",(subprocess.CalledProcessError,AssertionError))
        dev.write_bytes(original)
        with zipfile.ZipFile(dev,"a") as archive:
            archive.writestr("manifest.json","{}")
        expect_failure(lambda:shared["verify"]("dev"),"duplicate-manifest",(subprocess.CalledProcessError,AssertionError))
        dev.write_bytes(original)
        dev.write_bytes(original[:len(original)//2])
        expect_failure(lambda:shared["verify"]("dev"),"truncated-archive",(subprocess.CalledProcessError,AssertionError,zipfile.BadZipFile))
    finally:
        dev.write_bytes(original)
    shared["verify"]("dev")
    # Validate the actual candidate source guard against deletion and mutation
    # of tracked metadata and newly added allowlisted files.
    source=candidate["fingerprint"]()
    for rel in ("manifest.json","build/modules.json","build/profiles/full.json","CHANGELOG.md"):
        path=ROOT/rel
        original=path.read_bytes()
        try:
            path.write_bytes(original+b"\n")
            expect_failure(lambda:candidate["fresh"](source),"changed-"+rel,(RuntimeError,))
            path.unlink()
            expect_failure(lambda:candidate["fresh"](source),"deleted-"+rel,(RuntimeError,))
        finally:
            path.write_bytes(original)
        candidate["fresh"](source)
    fixture=ROOT/"content/benchmark-regression-fixture.js"
    assert not fixture.exists()
    try:
        fixture.write_text("// temporary fixture\n",encoding="utf-8")
        expect_failure(lambda:candidate["fresh"](source),"added-runtime",(RuntimeError,))
    finally:
        fixture.unlink()
    candidate["fresh"](source)
    assert not any(p.exists() for p in shared["PACKAGE_PATHS"]("stable"))
    print("BENCHMARK candidate real source/package fault tests PASS; no release outputs created",flush=True)

if __name__=="__main__":
    {"deterministic":deterministic,"negative":negative}[sys.argv[1]]()
