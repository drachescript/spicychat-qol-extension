"""Compare canonical and deterministic packages; never upload extension archives."""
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
import zlib

import build_extension as builder
from release_version import validate_source

ROOT = builder.ROOT
DIST = ROOT / "dist"
ORIGINAL_PROFILE = builder.write_build_profile
ORIGINAL_ZIP = builder.make_zip

def digest(data):
    return hashlib.sha256(data).hexdigest()

def deterministic_profile(stage, profile):
    ORIGINAL_PROFILE(stage, profile)
    path = stage / "content/build-profile.js"
    path.write_bytes(path.read_bytes().replace(b"\r\n", b"\n"))

def deterministic_zip(stage, output):
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(stage.rglob("*"), key=lambda p: p.relative_to(stage).as_posix()):
            if path.is_file():
                entry = zipfile.ZipInfo(path.relative_to(stage).as_posix(), date_time=(1980,1,1,0,0,0))
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

def package_payload(path, normalize_profile=False):
    with zipfile.ZipFile(path) as archive:
        assert archive.testzip() is None
        assert len(archive.namelist()) == len(set(archive.namelist()))
        result = {}
        for name in sorted(archive.namelist()):
            data = archive.read(name)
            if normalize_profile and name == "content/build-profile.js":
                data = data.replace(b"\r\n", b"\n")
            result[name] = digest(data)
        return result

def py(*args):
    subprocess.run([sys.executable,*args],cwd=ROOT,check=True)

def build():
    version = validate_source()
    manifest, modules, profiles = builder.load_manifest(), builder.load_modules(), builder.load_profiles()
    builder.validate_build_metadata(manifest, modules, profiles)
    builder.verify_required_files()
    DIST.mkdir(exist_ok=True)
    return [builder.build(target,manifest,modules,profiles["full"],False,DIST) for target in ("chrome","firefox")]

def lint(path):
    with tempfile.TemporaryDirectory() as temp:
        with zipfile.ZipFile(path) as archive:
            archive.extractall(temp)
        command = "npx.cmd" if os.name == "nt" else "npx"
        subprocess.run([command,"--yes","web-ext@10.9.0","lint","--source-dir",temp],check=True)

def main():
    assert not DIST.exists()
    os.environ["SYNTAX_WORKERS"]="4"
    shared=runpy.run_path(str(ROOT/"scripts/benchmark-shared-build.py"))
    shared["prepare"]()
    reference = build()
    py("scripts/verify_release_packages.py",*(str(p) for p in reference))
    shared["verify"]("stable")
    payloads = [package_payload(p,True) for p in reference]
    print(f"BENCHMARK reproducibility toolchain python={sys.version.split()[0]} zlib={zlib.ZLIB_RUNTIME_VERSION} os={os.name}",flush=True)
    shutil.rmtree(DIST)
    builder.write_build_profile=deterministic_profile
    builder.make_zip=deterministic_zip
    try:
        first = None
        for trial in (1,2):
            start=time.perf_counter()
            paths=build()
            print(f"BENCHMARK reproducibility-build trial={trial} seconds={time.perf_counter()-start:.3f}",flush=True)
            py("scripts/verify_release_packages.py",*(str(p) for p in paths))
            hashes=[]
            for index,path in enumerate(paths):
                payload=package_payload(path)
                assert payload == payloads[index], (path,"canonical payload mismatch")
                manifest=builder.filter_manifest_for_profile(builder.load_manifest(),builder.load_modules(),builder.load_profiles()["full"])
                expected=(builder.chrome_manifest if index==0 else builder.firefox_manifest)(manifest,False,builder.load_profiles()["full"])
                with zipfile.ZipFile(path) as archive:
                    assert json.loads(archive.read("manifest.json")) == expected
                    assert b"\r\n" not in archive.read("content/build-profile.js")
                    assert all(info.date_time == (1980,1,1,0,0,0) for info in archive.infolist())
                sha=digest(path.read_bytes())
                hashes.append(sha)
                print(f"BENCHMARK deterministic trial={trial} package={path.name} bytes={path.stat().st_size} sha256={sha} payload_sha256={digest(json.dumps(payload,sort_keys=True).encode())}",flush=True)
            lint(paths[1])
            if first is None:
                first=hashes
                shutil.rmtree(DIST)
                time.sleep(2.1)
            else:
                assert hashes == first, "Repeated builds not byte-identical"
        print("BENCHMARK deterministic same-run byte parity PASS; cross-platform hashes require comparison",flush=True)
    finally:
        builder.write_build_profile=ORIGINAL_PROFILE
        builder.make_zip=ORIGINAL_ZIP

if __name__=="__main__":
    main()
