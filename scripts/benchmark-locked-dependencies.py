"""Temporary dependency resolution and fail-closed cache/lock tests; no publication."""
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
VERSION="10.9.0"
shared=runpy.run_path(str(ROOT/"scripts/benchmark-shared-build.py"))
validation=runpy.run_path(str(ROOT/"scripts/benchmark-validation.py"))

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def npm(work,cache,*args,success=True):
    env=dict(os.environ,npm_config_cache=str(cache),npm_config_registry="https://registry.npmjs.org/",npm_config_audit="false",npm_config_fund="false")
    start=time.perf_counter()
    result=subprocess.run(["npm",*args],cwd=work,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    elapsed=time.perf_counter()-start
    print(f"BENCHMARK npm command={args[0]} seconds={elapsed:.3f} exit={result.returncode}",flush=True)
    if (result.returncode==0)!=success:
        print(result.stdout[-6000:],flush=True)
        raise AssertionError((args,result.returncode,success))
    return result.stdout,elapsed

def inspect_lock(path):
    lock=json.loads(path.read_text())
    assert lock["lockfileVersion"]==3
    assert lock["packages"][""]["devDependencies"]=={"web-ext":VERSION}
    packages=lock["packages"]
    assert packages["node_modules/web-ext"]["version"]==VERSION
    for name,entry in packages.items():
        if not name:
            continue
        assert not entry.get("link"),name
        assert entry["resolved"].startswith("https://registry.npmjs.org/"),(name,entry)
        assert entry["integrity"].startswith(("sha512-","sha1-")),(name,entry)
    print(f"BENCHMARK lock entries={len(packages)-1} sha256={digest(path)}",flush=True)
    return lock

def project(path):
    path.mkdir()
    (path/"package.json").write_text(json.dumps({"name":"qol-validation-lab","version":"1.0.0","private":True,"devDependencies":{"web-ext":VERSION}},indent=2)+"\n",encoding="utf-8")

def installed(work):
    values={}
    for path in sorted((work/"node_modules").rglob("package.json")):
        if path.parent.parent.name=="node_modules" or (path.parent.parent.name.startswith("@") and path.parent.parent.parent.name=="node_modules"):
            metadata=json.loads(path.read_text())
            values[path.relative_to(work).as_posix()]=[metadata.get("name"),metadata.get("version")]
    assert values["node_modules/web-ext/package.json"]==["web-ext",VERSION]
    return values

def lint(work,cache,source,ok=True):
    package=json.loads((work/"node_modules/web-ext/package.json").read_text())
    binary=work/"node_modules/web-ext"/package["bin"]["web-ext"]
    assert binary.is_file()
    env=dict(os.environ,npm_config_cache=str(cache))
    start=time.perf_counter()
    report=validation["run_lint"](["node",str(binary)],source,env,ok)
    print(f"BENCHMARK locked-lint success={ok} seconds={time.perf_counter()-start:.3f}",flush=True)
    return validation["canonical_report"](report)

def main():
    shared["prepare"]()
    shared["build"]("dev")
    shared["verify"]("dev")
    with tempfile.TemporaryDirectory(prefix="qol-lock-lab-") as tmp:
        root=Path(tmp)
        a,b,c=(root/n for n in ("resolve","independent","restore"))
        for work in (a,b,c):
            project(work)
        ca,cb,cc=(root/n for n in ("cache-a","cache-b","cache-c"))
        npm(a,ca,"install","--package-lock-only","--ignore-scripts","--no-audit","--no-fund")
        lockfile=a/"package-lock.json"
        lock=inspect_lock(lockfile)
        npm(b,cb,"install","--package-lock-only","--ignore-scripts","--no-audit","--no-fund")
        second=inspect_lock(b/"package-lock.json")
        print(f"BENCHMARK independent-resolution exact={lock==second}",flush=True)
        # The actual candidate uses the same exact lock, regardless of whether
        # two independent registry resolutions happen to agree today.
        for work in (b,c):
            shutil.copyfile(lockfile,work/"package-lock.json")
        baseline_hash=digest(lockfile)
        _,cold=npm(a,ca,"ci","--ignore-scripts","--no-audit","--no-fund")
        _,independent=npm(b,cb,"ci","--ignore-scripts","--no-audit","--no-fund")
        shutil.copytree(ca/"_cacache",cc/"_cacache")
        assert not (cc/"_npx").exists()
        _,restored=npm(c,cc,"ci","--offline","--ignore-scripts","--no-audit","--no-fund")
        assert all(digest(w/"package-lock.json")==baseline_hash for w in (a,b,c))
        assert installed(a)==installed(b)==installed(c)
        print(f"BENCHMARK locked-install parity PASS cold={cold:.3f} independent={independent:.3f} restored={restored:.3f}",flush=True)
        with tempfile.TemporaryDirectory() as source:
            with zipfile.ZipFile(shared["PACKAGE_PATHS"]("dev")[1]) as archive:
                archive.extractall(source)
            # Compare the entire diagnostic reports against the established
            # npx validator, not just the exit status.
            reference=validation["canonical_report"](validation["run_lint"](["npx","--yes",f"web-ext@{VERSION}"],source,dict(os.environ,npm_config_cache=str(root/"reference-cache")),True))
            for work,cache in ((a,ca),(b,cb),(c,cc)):
                assert lint(work,cache,source)==reference
            manifest=Path(source)/"manifest.json"
            original=manifest.read_bytes()
            try:
                manifest.write_text("{invalid json",encoding="utf-8")
                negatives=[lint(work,cache,source,False) for work,cache in ((a,ca),(b,cb),(c,cc))]
                assert negatives[0]==negatives[1]==negatives[2]
            finally:
                manifest.write_bytes(original)
            print("BENCHMARK locked validator positive/negative parity PASS",flush=True)
        # A lock mismatch must fail, and an empty offline cache must never
        # silently fetch or skip the validation dependency.
        mismatch=root/"mismatch"
        project(mismatch)
        shutil.copyfile(lockfile,mismatch/"package-lock.json")
        data=json.loads((mismatch/"package.json").read_text())
        data["devDependencies"]["web-ext"]="1.0.0"
        (mismatch/"package.json").write_text(json.dumps(data))
        npm(mismatch,cc,"ci","--offline","--ignore-scripts","--no-audit","--no-fund",success=False)
        print("BENCHMARK lock mismatch rejection PASS",flush=True)
        missing=root/"missing-cache"
        project(missing)
        shutil.copyfile(lockfile,missing/"package-lock.json")
        npm(missing,root/"empty-cache","ci","--offline","--ignore-scripts","--no-audit","--no-fund",success=False)
        assert digest(missing/"package-lock.json")==baseline_hash
        print("BENCHMARK empty offline cache rejection PASS",flush=True)
        npm(missing,root/"empty-cache","ci","--prefer-offline","--ignore-scripts","--no-audit","--no-fund")
        assert installed(missing)==installed(a)
        print("BENCHMARK cold fallback dependency parity PASS",flush=True)
        print("BENCHMARK temporary lock validated; no permanent lockfile generated in repository",flush=True)

if __name__=="__main__":
    main()
