"""Compare locked and npx validators on the same runners; no publication."""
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

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/"dist"
candidate=runpy.run_path(str(ROOT/"scripts/benchmark-integrated-candidate.py"))
locked=runpy.run_path(str(ROOT/"scripts/benchmark-locked-dependencies.py"))
combined=candidate["combined"]
validation=candidate["validation"]
CACHE=candidate["CACHE"]
EXPECTED_LOCK="e10b3da30a23e2027f7c660987c48507502a12338d803a1a9bfee5ecc4210594"

def inventory():
    return {p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(DIST.iterdir()) if p.is_file()}

def main():
    assert not DIST.exists() and not CACHE.exists()
    with tempfile.TemporaryDirectory(prefix="qol-locked-integration-") as tmp:
        root=Path(tmp)
        resolution=root/"resolution"
        locked["project"](resolution)
        locked["npm"](resolution,root/"resolution-cache","install","--package-lock-only","--ignore-scripts","--no-audit","--no-fund")
        lockfile=resolution/"package-lock.json"
        locked["inspect_lock"](lockfile)
        assert locked["digest"](lockfile)==EXPECTED_LOCK, "Registry resolution drifted: do not substitute a new lock silently"
        results={}
        reports={}
        original=combined["lint"]
        for mode in (["npx","locked"] if os.environ["BENCHMARK_ORDER"]=="forward" else ["locked","npx"]):
            assert not DIST.exists() and not CACHE.exists()
            work=root/mode
            if mode=="locked":
                locked["project"](work)
                shutil.copyfile(lockfile,work/"package-lock.json")
            called=0
            elapsed_install=0.0
            def audit_lint(kind,cache,optimized):
                nonlocal called,elapsed_install
                called+=1
                if mode=="npx":
                    start=time.perf_counter()
                    report=original(kind,cache,optimized)
                else:
                    if called==1:
                        _,elapsed_install=locked["npm"](work,cache,"ci","--ignore-scripts","--no-audit","--no-fund")
                        assert locked["digest"](work/"package-lock.json")==EXPECTED_LOCK
                    start=time.perf_counter()
                    with tempfile.TemporaryDirectory() as source:
                        with zipfile.ZipFile(candidate["paths"](kind)[1]) as archive:
                            archive.extractall(source)
                        report=locked["lint"](work,cache,source)
                print(f"BENCHMARK locked-integration mode={mode} lint_call={called} seconds={time.perf_counter()-start:.3f} install_seconds={elapsed_install:.3f}",flush=True)
                reports.setdefault(mode,[]).append(report)
                return report
            combined["lint"]=audit_lint
            start=time.perf_counter()
            try:
                candidate["candidate"]("normal")
            finally:
                combined["lint"]=original
            assert called==2, (mode,called)
            results[mode]=inventory()
            print(f"BENCHMARK locked-integration mode={mode} complete_audited_seconds={time.perf_counter()-start:.3f}",flush=True)
            shutil.rmtree(DIST)
            shutil.rmtree(CACHE)
        assert results["npx"]==results["locked"], "Final release candidate bytes differ"
        assert reports["npx"]==reports["locked"], "Complete lint report content differs"
        print("BENCHMARK locked-integration exact output and report parity PASS",flush=True)

if __name__=="__main__":
    main()
