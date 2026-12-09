"""Bounded read-only GitHub HTTP transport. No tokens in errors or redirects."""
import email.utils
import http.client
import os
import random
import socket
import time
import urllib.error
import urllib.parse
import urllib.request


class GitHubReadError(RuntimeError):
    def __init__(self, status):
        self.status = status
        super().__init__(f"Permanent GitHub read failure: HTTP {status}")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def delay_for(status, headers, message, attempt, now, jitter):
    if status in (429, 403):
        primary = headers.get("X-RateLimit-Remaining") == "0"
        secondary = "secondary rate limit" in message.lower() or "abuse detection" in message.lower()
        if status == 403 and not (primary or secondary):
            return None
        waits = [min(2 ** attempt, 30) + jitter]
        retry_after = headers.get("Retry-After")
        if retry_after:
            try:
                waits.append(max(0, float(retry_after)))
            except ValueError:
                try:
                    waits.append(max(0, email.utils.parsedate_to_datetime(retry_after).timestamp() - now))
                except (ValueError, TypeError, OverflowError):
                    return None
        if primary:
            try:
                waits.append(max(0, float(headers["X-RateLimit-Reset"]) - now) + 1)
            except (KeyError, ValueError, TypeError):
                return None
        elif not retry_after:
            waits.append(60)
        return max(waits)
    if status in (408, 500, 502, 503, 504, None):
        return min(2 ** attempt, 30) + jitter
    return None


def get(url, limit=20_000_000, *, attempts=4, budget=120, timeout=30,
        opener=None, sleep=time.sleep, monotonic=time.monotonic, wall=time.time,
        jitter=random.random):
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or parsed.netloc not in ("api.github.com", "github.com"):
        raise ValueError("Unexpected GitHub request host")
    headers = {"User-Agent": "DragonScript-GitHub-Read/1", "Accept": "application/vnd.github+json",
               "X-GitHub-Api-Version": "2022-11-28"}
    if parsed.netloc == "api.github.com":
        token = os.environ.get("GH_TOKEN")
        if not token:
            raise ValueError("GH_TOKEN required for GitHub API metadata")
        headers["Authorization"] = "Bearer " + token
        client = opener or urllib.request.build_opener(NoRedirect())
    else:
        # Public release asset downloads use no Authorization header.
        client = opener or urllib.request.build_opener()
    start = monotonic()
    for attempt in range(attempts):
        left = budget - (monotonic() - start)
        if left <= 0:
            raise RuntimeError("GitHub read retry budget exhausted")
        status = None
        response_headers = {}
        message = ""
        try:
            req = urllib.request.Request(url, headers=headers)
            with client.open(req, timeout=min(timeout, left)) as response:
                data = response.read(limit + 1)
            if len(data) > limit:
                raise ValueError("GitHub response exceeds size limit")
            return data
        except urllib.error.HTTPError as exc:
            status = exc.code
            response_headers = exc.headers
            message = exc.read(4096).decode("utf-8", "replace")
            exc.close()
        except (urllib.error.URLError, TimeoutError, ConnectionError, http.client.IncompleteRead) as exc:
            reason = getattr(exc, "reason", exc)
            # TLS certificate failures and permanent DNS name failures are not transient.
            import ssl
            if isinstance(reason, ssl.SSLCertVerificationError) or (
                isinstance(reason, socket.gaierror) and reason.errno == socket.EAI_NONAME
            ):
                raise RuntimeError("Permanent GitHub connection failure") from None
        wait = delay_for(status, response_headers, message, attempt, wall(), jitter())
        if wait is None:
            raise GitHubReadError(status) from None
        if attempt + 1 >= attempts or wait >= budget - (monotonic() - start):
            raise RuntimeError(f"GitHub read retry budget exhausted (HTTP {status})") from None
        print(f"Transient GitHub read failure (HTTP {status}); retry in {wait:.1f}s", flush=True)
        sleep(wait)
    raise RuntimeError("GitHub read retry budget exhausted")


def release_info(repo, tag, *, allow_missing=False):
    """Only a confirmed HTTP 404 is absence. All other failures propagate."""
    import json
    import re
    if not re.fullmatch(r"drachescript/[A-Za-z0-9_.-]+", repo) or not re.fullmatch(r"(?:v[0-9]+\.[0-9]+\.[0-9]+|dev-build)", tag):
        raise ValueError("Unexpected release repository or tag")
    try:
        result = json.loads(get(f"https://api.github.com/repos/{repo}/releases/tags/{tag}"))
    except GitHubReadError as exc:
        if allow_missing and exc.status == 404:
            return None
        raise
    if not isinstance(result, dict) or result.get("tag_name") != tag or type(result.get("id")) is not int:
        raise ValueError("Malformed release identity")
    if result.get("draft") is not False or result.get("prerelease") is not (tag == "dev-build"):
        raise ValueError("Unexpected release publication state")
    rows = result.get("assets")
    if not isinstance(rows, list) or any(not isinstance(a, dict) or not isinstance(a.get("name"), str) for a in rows):
        raise ValueError("Malformed release asset inventory")
    if len(rows) != len({a["name"] for a in rows}):
        raise ValueError("Duplicate release asset names")
    return result


def verify_published_assets(repo, tag, paths, *, sleep=time.sleep):
    from pathlib import Path
    import hashlib
    expected = {}
    for value in paths:
        p = Path(value)
        if not p.is_file() or p.stat().st_size <= 0 or p.name in expected:
            raise ValueError("Invalid publication input")
        expected[p.name] = (p.stat().st_size, "sha256:" + hashlib.sha256(p.read_bytes()).hexdigest())
    if not expected:
        raise ValueError("Missing expected assets")
    # Retry only successful but not yet consistent inventories here; transport
    # independently handles recoverable read failures, never permanent auth.
    for attempt in range(3):
        release = release_info(repo, tag)
        found = {a["name"]: a for a in release["assets"]}
        if all(name in found and found[name].get("size") == size and found[name].get("digest") == digest
               for name, (size, digest) in expected.items()):
            print(f"Verified published asset sizes and SHA-256 digests: {tag}", flush=True)
            return
        if attempt < 2:
            sleep(attempt + 1)
    raise RuntimeError("Published release asset digests did not match: " + tag)


def main():
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument("command", choices=["release-status", "verify-assets"])
    p.add_argument("repo")
    p.add_argument("tag")
    p.add_argument("paths", nargs="*")
    a = p.parse_args()
    if a.command == "release-status":
        print("exists" if release_info(a.repo, a.tag, allow_missing=True) is not None else "missing")
    else:
        verify_published_assets(a.repo, a.tag, a.paths)


if __name__ == "__main__":
    main()
