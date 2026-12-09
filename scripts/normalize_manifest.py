#!/usr/bin/env python3
"""Canonicalize valid manifest JSON without guessing or changing fields."""
import argparse
import codecs
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate manifest key: {key!r}")
        result[key] = value
    return result


def reject_constant(value):
    raise ValueError(f"Invalid JSON constant: {value}")


def canonical_bytes(raw):
    encoding = "utf-16" if raw.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)) else "utf-8-sig"
    data = json.loads(raw.decode(encoding), object_pairs_hook=unique_object,
                      parse_constant=reject_constant)
    if not isinstance(data, dict):
        raise ValueError("Manifest must be a JSON object")
    return (json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8")


def normalize(path, check=False):
    raw = path.read_bytes()
    canonical = canonical_bytes(raw)
    if raw == canonical:
        return False
    if check:
        raise ValueError("Manifest formatting is not canonical")
    path.write_bytes(canonical)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--path", type=Path, default=ROOT / "manifest.json")
    args = parser.parse_args()
    try:
        changed = normalize(args.path, args.check)
    except (ValueError, OSError, UnicodeError) as exc:
        parser.exit(1, f"Manifest normalization refused: {exc}\n")
    print("Normalized manifest formatting (no field changes)." if changed else "Manifest formatting already canonical.")


if __name__ == "__main__":
    main()
