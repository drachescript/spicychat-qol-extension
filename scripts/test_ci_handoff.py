#!/usr/bin/env python3
"""Read-only production handoff and independent validation audit; no publication."""
import copy
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

import ci_build as ci

def canonical(report):
    result = copy.deepcopy(report)
    ci.report_ok(result)
    for key in ("errors", "warnings", "notices"):
        result[key].sort(key=lambda value: json.dumps(value, sort_keys=True))
    metadata = result.get("metadata", {})
    if "unknownMinifiedFiles" in metadata:
        metadata["unknownMinifiedFiles"].sort()
    return result

def reject(action, label):
    try:
        action()
    except (RuntimeError, subprocess.CalledProcessError, zipfile.BadZipFile):
        print(f"CI_TEST rejected {label}", flush=True)
    else:
        raise AssertionError(f"Unexpected success: {label}")

def main():
    evidence = ci.verify("dev")
    assert evidence == ci.verify("stable")
    source = evidence["source"]
    same = ci.manifests_equal()
    assert ("reused_from" in evidence["lint"]["stable"]) == same
    print(f"CI_TEST committed lock sha256={ci.lock_identity()['lock_sha256']}", flush=True)
    with tempfile.TemporaryDirectory(prefix="qol-independent-audit-") as tmp:
        validator = ci.Validator(Path(tmp))
        actual = validator.lint("stable", source)
        assert canonical(actual["report"]) == canonical(evidence["lint"]["stable"]["report"])
    print("CI_TEST independent stable lint report parity PASS", flush=True)
    # Simulate the production artifact's stable-only content without uploading
    # any experimental extension packages to GitHub.
    stable_names = [path.name for path in ci.package_paths("stable").values()]
    stable_names += ["SHA256SUMS.txt", "RELEASE-NOTES.md", "build-evidence.json"]
    with tempfile.TemporaryDirectory(prefix="qol-handoff-") as tmp:
        saved = Path(tmp)/"original-dist"
        shutil.move(ci.DIST, saved)
        try:
            ci.DIST.mkdir()
            for name in stable_names:
                shutil.copyfile(saved/name, ci.DIST/name)
            assert ci.verify("stable", refresh_metadata=True) == evidence
            print("CI_TEST stable-only handoff PASS", flush=True)
            bad = copy.deepcopy(evidence)
            bad["producer"]["run_id"] += "-wrong"
            ci.EVIDENCE.write_bytes(ci.json_bytes(bad))
            reject(lambda: ci.verify("stable"), "wrong workflow producer")
            ci.EVIDENCE.write_bytes(ci.json_bytes(evidence))
            bad = copy.deepcopy(evidence)
            bad["lint"]["stable"]["tool"]["lock_sha256"] = "wrong"
            ci.EVIDENCE.write_bytes(ci.json_bytes(bad))
            reject(lambda: ci.verify("stable"), "wrong validator lock")
            ci.EVIDENCE.write_bytes(ci.json_bytes(evidence))
            path = ci.package_paths("stable")["firefox"]
            path.write_bytes(path.read_bytes()+b"tampered")
            reject(lambda: ci.verify("stable"), "tampered archive")
            shutil.copyfile(saved/path.name,path)
            notes = ci.DIST/"RELEASE-NOTES.md"
            notes.write_bytes(notes.read_bytes()+b"tampered")
            reject(lambda: ci.verify("stable"), "tampered release notes")
            shutil.copyfile(saved/notes.name,notes)
            assert ci.verify("stable") == evidence
        finally:
            shutil.rmtree(ci.DIST)
            shutil.move(saved, ci.DIST)
    print("CI_TEST production candidate handoff and fault checks PASS", flush=True)

if __name__=="__main__":
    main()
