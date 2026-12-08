"""Local disposable repositories only: test real tag leases without GitHub writes."""
import os
from pathlib import Path
import subprocess
import tempfile

TAG="refs/tags/v0.0.1"
MAIN="refs/heads/main"

def main():
    with tempfile.TemporaryDirectory(prefix="qol-local-git-fixture-") as tmp:
        root=Path(tmp).resolve()
        bare=root/"fixture.git"
        first=root/"first"
        second=root/"second"
        def git(cwd,*args,ok=True):
            cwd=Path(cwd).resolve()
            assert cwd==root or root in cwd.parents
            env=dict(os.environ,GIT_CONFIG_NOSYSTEM="1",GIT_CONFIG_GLOBAL=os.devnull,GIT_ALLOW_PROTOCOL="file")
            result=subprocess.run(["git","-c","user.name=Local Fixture","-c","user.email=fixture@example.invalid",*args],cwd=cwd,env=env,text=True,capture_output=True)
            assert (result.returncode==0)==ok,(args,result.stdout,result.stderr)
            return result.stdout.strip()
        git(root,"init","--bare","--initial-branch=main",str(bare))
        git(root,"clone",str(bare),str(first))
        def commit(work,text):
            (work/"fixture.txt").write_text(text)
            git(work,"add","fixture.txt")
            git(work,"commit","-m",text)
            return git(work,"rev-parse","HEAD")
        def remote_ref(ref):
            return git(bare,"rev-parse",ref)
        a=commit(first,"A")
        git(first,"push","origin","HEAD:"+MAIN)
        b=commit(first,"B")
        git(first,"push","origin","HEAD:"+MAIN)
        git(root,"clone",str(bare),str(second))
        c=commit(second,"C")
        git(second,"push","origin","HEAD:"+MAIN)
        # Compare-and-swap creation refuses an unexpectedly existing tag.
        git(first,"push","--force-with-lease="+TAG+":","origin",a+":"+TAG)
        assert remote_ref(TAG)==a
        git(second,"push","--force-with-lease="+TAG+":","origin",c+":"+TAG,ok=False)
        assert remote_ref(TAG)==a
        print("BENCHMARK local-git create-only lease PASS",flush=True)
        # Only the expected old reference may be replaced.
        git(first,"push","--force-with-lease="+TAG+":"+a,"origin",b+":"+TAG)
        assert remote_ref(TAG)==b
        git(second,"push","--force-with-lease="+TAG+":"+a,"origin",c+":"+TAG,ok=False)
        assert remote_ref(TAG)==b
        print("BENCHMARK local-git stale tag lease rejection PASS",flush=True)
        # Annotated tags require the raw reference object ID, not the peeled commit.
        git(second,"tag","-a","-m","local fixture","v0.0.1",c)
        git(second,"push","--force-with-lease="+TAG+":"+b,"origin",TAG+":"+TAG)
        raw=remote_ref(TAG)
        assert raw!=c and remote_ref(TAG+"^{commit}")==c
        git(first,"push","--force-with-lease="+TAG+":"+c,"origin",b+":"+TAG,ok=False)
        git(first,"push","--force-with-lease="+TAG+":"+raw,"origin",b+":"+TAG)
        assert remote_ref(TAG)==b
        print("BENCHMARK local-git annotated raw-reference lease PASS",flush=True)
        # Deletion after a read must not accidentally recreate the tag.
        git(second,"push","--force-with-lease="+TAG+":"+b,"origin",":"+TAG)
        git(first,"push","--force-with-lease="+TAG+":"+b,"origin",a+":"+TAG,ok=False)
        git(first,"push","--force-with-lease="+TAG+":","origin",a+":"+TAG)
        print("BENCHMARK local-git deleted tag rejection PASS",flush=True)
        # A tag-only lease does not cover main: verify the limitation explicitly.
        assert remote_ref(MAIN)==c
        d=commit(second,"D")
        git(second,"push","origin","HEAD:"+MAIN)
        git(first,"push","--force-with-lease="+TAG+":"+a,"origin",b+":"+TAG)
        assert remote_ref(MAIN)==d and remote_ref(TAG)==b
        print("BENCHMARK local-git tag-only lease does not lock main PASS (known limitation)",flush=True)
        print("BENCHMARK local-git safety tests PASS; no network or GitHub tag writes",flush=True)

if __name__=="__main__":
    main()
