"""Integrated branch-only candidate with actual fallback and independent audits."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import time
import zipfile

import build_extension as builder
from release_version import validate_source, changelog_section

ROOT = builder.ROOT
DIST = ROOT / "dist"
CACHE = Path(os.environ["RUNNER_TEMP"]) / "qol-integrated-npm"
shared = runpy.run_path(str(ROOT/"scripts/benchmark-shared-build.py"))
combined = runpy.run_path(str(ROOT/"scripts/benchmark-combined-build.py"))
validation = runpy.run_path(str(ROOT/"scripts/benchmark-validation.py"))
packaging = runpy.run_path(str(ROOT/"scripts/benchmark-packaging.py"))
repro = runpy.run_path(str(ROOT/"scripts/benchmark-reproducibility.py"))
paths = shared["PACKAGE_PATHS"]
VERSION = "10.9.0"

def hash_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def fingerprint():
    # Use the builder's own root sets, rather than duplicating the allowlist.
    tracked = subprocess.check_output(["git","ls-files","-z"],cwd=ROOT)
    names = {os.fsdecode(name) for name in tracked.split(b"\0") if name}
    names.update(builder.PACKAGE_ROOT_FILES)
    for name in builder.PACKAGE_RUNTIME_DIRECTORIES:
        names.update(p.relative_to(ROOT).as_posix() for p in (ROOT/name).rglob("*")
                     if builder.allowed_package_relative_path(p.relative_to(ROOT)))
    entries={}
    for name in sorted(names):
        path=ROOT/name
        if path.is_symlink():
            entries[name]=["symlink",os.readlink(path),hash_file(path) if path.is_file() else None]
        elif path.is_file():
            entries[name]=["file",hash_file(path)]
        elif path.exists():
            entries[name]=["directory"]
        else:
            entries[name]=["missing"]
    return hashlib.sha256(json.dumps(entries,sort_keys=True).encode()).hexdigest()

def fresh(expected):
    if fingerprint()!=expected:
        raise RuntimeError("Source changed after preparation")

def deterministic_zip(stage,output):
    with zipfile.ZipFile(output,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
        for path in sorted(stage.rglob("*"),key=lambda p:p.relative_to(stage).as_posix()):
            if path.is_file():
                info=zipfile.ZipInfo(path.relative_to(stage).as_posix(),date_time=(1980,1,1,0,0,0))
                info.create_system=3
                info.external_attr=0o100644<<16
                archive.writestr(info,path.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=6)

def build(kind):
    manifest,modules,profiles=builder.load_manifest(),builder.load_modules(),builder.load_profiles()
    builder.validate_build_metadata(manifest,modules,profiles)
    builder.verify_required_files()
    assert profiles["full"]["buildable"]
    DIST.mkdir(exist_ok=True)
    old=(builder.make_zip,builder.copy_source,builder.write_build_profile)
    builder.make_zip=deterministic_zip
    builder.copy_source=packaging["pruned_copy"]
    builder.write_build_profile=repro["deterministic_profile"]
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(lambda target:builder.build(target,manifest,modules,profiles["full"],kind=="dev",DIST),("chrome","firefox")))
    finally:
        builder.make_zip,builder.copy_source,builder.write_build_profile=old

def tool_identity():
    node=subprocess.check_output(["node","--version"],text=True).strip()
    assert node.startswith("v22."),node
    npm=subprocess.check_output(["npm","--version"],text=True).strip()
    return {"node":node,"npm":npm,"web-ext":VERSION}

def lint_evidence(kind,source):
    fresh(source)
    path=paths(kind)[1]
    sha=hash_file(path)
    report=combined["lint"](kind,CACHE,True)
    fresh(source)
    assert hash_file(path)==sha
    return {"source":source,"sha256":sha,"tool":tool_identity(),"report":report}

def check_evidence(path,source,evidence):
    fresh(source)
    if evidence["source"]!=source or evidence["sha256"]!=hash_file(path) or evidence["tool"]!=tool_identity():
        raise RuntimeError("Validation evidence does not match exact source, package and toolchain")
    if evidence["report"]["summary"]["errors"]!=0:
        raise RuntimeError("Validation did not pass")

def check_outputs(hashes,source):
    fresh(source)
    for path,expected in hashes.items():
        if not path.is_file() or hash_file(path)!=expected:
            raise RuntimeError(f"Package changed: {path}")

def reject(action,label):
    try:
        action()
    except RuntimeError:
        print(f"BENCHMARK candidate-negative {label} PASS",flush=True)
    else:
        raise AssertionError(f"Unexpected acceptance: {label}")

def candidate(case):
    assert not DIST.exists()
    start=time.perf_counter()
    shared["prepare"]()
    source=fingerprint()
    build("dev")
    dev_inventory=shared["verify"]("dev")
    dev_hashes={p:hash_file(p) for p in paths("dev")}
    evidence=lint_evidence("dev",source)
    check_outputs(dev_hashes,source)
    equal=shared["manifests_equal"]()
    if equal:
        for src,dst in zip(paths("dev"),paths("stable")):
            assert not dst.exists()
            shutil.copyfile(src,dst)
        print("BENCHMARK candidate stable-build=reuse",flush=True)
    else:
        build("stable")
        print("BENCHMARK candidate stable-build=fresh",flush=True)
    stable_inventory=shared["verify"]("stable")
    stable_hashes={p:hash_file(p) for p in paths("stable")}
    if equal and case!="independent-lint":
        check_evidence(paths("stable")[1],source,evidence)
        stable_evidence=evidence
        print("BENCHMARK candidate stable-lint=reuse",flush=True)
    else:
        stable_evidence=lint_evidence("stable",source)
        print("BENCHMARK candidate stable-lint=fresh",flush=True)
    assert equal == (case!="divergent-manifest")
    assert (dev_inventory==stable_inventory)==equal
    check_evidence(paths("stable")[1],source,stable_evidence)
    check_outputs(dev_hashes|stable_hashes,source)
    combined["checksums"]()
    version=validate_source()
    (DIST/"RELEASE-NOTES.md").write_text(changelog_section((ROOT/"CHANGELOG.md").read_text(encoding="utf-8"),version)+"\n",encoding="utf-8")
    print(f"BENCHMARK candidate case={case} processing_seconds={time.perf_counter()-start:.3f}",flush=True)
    # No publication; audit every candidate with a separate actual stable lint.
    audit=lint_evidence("stable",source)
    assert audit["report"]==stable_evidence["report"]
    print("BENCHMARK candidate independent lint audit PASS",flush=True)
    with tempfile.TemporaryDirectory() as temp:
        saved=Path(temp)
        for path in paths("stable"):
            shutil.move(path,saved/path.name)
        shared["build"]("stable")
        reference=shared["verify"]("stable")
        assert reference==stable_inventory
        for path in paths("stable"):
            path.unlink()
            shutil.move(saved/path.name,path)
    check_outputs(dev_hashes|stable_hashes,source)
    stable=paths("stable")[1]
    reject(lambda:check_evidence(paths("stable")[0],source,stable_evidence),"wrong-browser")
    wrong=dict(stable_evidence,tool=dict(stable_evidence["tool"],node="v0.0.0"))
    reject(lambda:check_evidence(stable,source,wrong),"wrong-toolchain")
    original=stable.read_bytes()
    try:
        stable.write_bytes(original+b"tampered")
        reject(lambda:check_evidence(stable,source,stable_evidence),"tampered-package")
    finally:
        stable.write_bytes(original)
    runtime=ROOT/"content/benchmark-integrated-fixture.js"
    assert not runtime.exists()
    try:
        runtime.write_text("// isolated freshness fixture\n",encoding="utf-8")
        reject(lambda:check_evidence(stable,source,stable_evidence),"new-runtime-file")
    finally:
        runtime.unlink()
    check_outputs(dev_hashes|stable_hashes,source)
    for line in (DIST/"SHA256SUMS.txt").read_text().splitlines():
        sha,name=line.split("  ",1)
        assert hash_file(DIST/name)==sha
    print("BENCHMARK integrated candidate and canonical rebuild audit PASS",flush=True)

def main():
    case=os.environ["CANDIDATE_CASE"]
    profile=ROOT/"build/profiles/full.json"
    original=profile.read_bytes()
    try:
        if case=="divergent-manifest":
            data=json.loads(original)
            data["devExtensionName"]=data["extensionName"]+" lab fixture"
            profile.write_text(json.dumps(data,indent=2)+"\n",encoding="utf-8")
        candidate(case)
    finally:
        profile.write_bytes(original)

if __name__=="__main__":
    main()
